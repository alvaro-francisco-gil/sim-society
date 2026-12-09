"""A LoRA adapter for the next generation of agents, trained on a generation's steps (docs/generations.md).

QLoRA: the unquantised base loaded in 4-bit NF4, bf16 compute, gradient checkpointing; one example at a
time, the loss on the reply only, and logits computed for the reply's positions only (the vocabulary is
151k wide: logits over a 4k-token prompt alone would take 2.5 GB). The prompt is rendered by the model's
own chat template with thinking off, as vLLM renders it for the agents. Run by `pnpm gen train`, under
the GPU lock.
"""

import argparse
import json
import math
import random
import time
from pathlib import Path

import peft
import torch
import transformers
from huggingface_hub import try_to_load_from_cache
from peft import LoraConfig, get_peft_model, prepare_model_for_kbit_training
from transformers import AutoModelForCausalLM, AutoTokenizer, BitsAndBytesConfig

TARGETS = ["q_proj", "k_proj", "v_proj", "o_proj", "gate_proj", "up_proj", "down_proj"]
END = "<|im_end|>"


def encode(tok, example, max_len):
    """Prompt and reply as one row of token ids, and the reply's length; None when longer than max_len."""
    prompt = tok.apply_chat_template(example["messages"], add_generation_prompt=True, enable_thinking=False, tokenize=False)
    p = tok(prompt, add_special_tokens=False)["input_ids"]
    c = tok(example["completion"] + END, add_special_tokens=False)["input_ids"]
    if len(p) + len(c) > max_len:
        return None
    return torch.tensor([p + c]), len(c)


def base_revision(base):
    """The Hub commit of the base's weights in the local cache (transformers 5 no longer sets config._commit_hash)."""
    cached = try_to_load_from_cache(base, "config.json")
    return Path(cached).parent.name if isinstance(cached, str) else None


def reply_loss(model, ids, k):
    """Cross-entropy on the last k tokens, from the logits of the k positions before each."""
    logits = model(input_ids=ids, logits_to_keep=k + 1).logits[:, :-1]
    return torch.nn.functional.cross_entropy(logits.float().reshape(-1, logits.shape[-1]), ids[:, -k:].reshape(-1))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--data", required=True)
    ap.add_argument("--out", required=True)
    ap.add_argument("--base", default="Qwen/Qwen3-4B")
    ap.add_argument("--rank", type=int, default=16)
    ap.add_argument("--alpha", type=float, default=32)
    ap.add_argument("--steps", type=int, default=200)
    ap.add_argument("--lr", type=float, default=2e-4)
    ap.add_argument("--grad-accum", type=int, default=4)
    ap.add_argument("--max-len", type=int, default=4096)
    ap.add_argument("--seed", type=int, default=0)
    a = ap.parse_args()

    random.seed(a.seed)
    torch.manual_seed(a.seed)
    t0 = time.time()
    tok = AutoTokenizer.from_pretrained(a.base)
    lines = [json.loads(line) for line in Path(a.data).read_text().splitlines() if line]
    examples = [e for e in (encode(tok, x, a.max_len) for x in lines) if e is not None]
    if not examples:
        raise SystemExit(f"every example is longer than {a.max_len} tokens")
    print(f"{len(examples)} examples ({len(lines) - len(examples)} longer than {a.max_len} tokens left out)", flush=True)

    model = AutoModelForCausalLM.from_pretrained(
        a.base,
        quantization_config=BitsAndBytesConfig(
            load_in_4bit=True, bnb_4bit_quant_type="nf4", bnb_4bit_use_double_quant=True, bnb_4bit_compute_dtype=torch.bfloat16
        ),
        dtype=torch.bfloat16,
        device_map={"": 0},
        # transformers 5 otherwise fetches compiled kernels from the Hub at load time: a network
        # dependency, code that is not in uv.lock, and a failure offline.
        use_kernels=False,
    )
    model = prepare_model_for_kbit_training(model, use_gradient_checkpointing=True)
    model = get_peft_model(
        model, LoraConfig(r=a.rank, lora_alpha=a.alpha, lora_dropout=0.05, target_modules=TARGETS, task_type="CAUSAL_LM")
    )
    params = [p for p in model.parameters() if p.requires_grad]
    opt = torch.optim.AdamW(params, lr=a.lr, weight_decay=0.0)
    warmup = max(1, a.steps // 10)
    sched = torch.optim.lr_scheduler.LambdaLR(
        opt, lambda s: min(1.0, (s + 1) / warmup) * max(0.0, 1 - max(0, s - warmup) / max(1, a.steps - warmup))
    )
    print(f"loaded in {time.time() - t0:.0f} s; {sum(p.numel() for p in params):,} trainable parameters", flush=True)

    order, pos = [], 0

    def next_example():
        nonlocal order, pos
        if pos >= len(order):
            order, pos = random.sample(range(len(examples)), len(examples)), 0
        pos += 1
        return examples[order[pos - 1]]

    model.train()
    losses, tokens, t1 = [], 0, time.time()
    for step in range(a.steps):
        total = 0.0
        for _ in range(a.grad_accum):
            ids, k = next_example()
            loss = reply_loss(model, ids.to(0), k) / a.grad_accum
            loss.backward()
            total += loss.item()
            tokens += ids.shape[1]
        torch.nn.utils.clip_grad_norm_(params, 1.0)
        opt.step()
        sched.step()
        opt.zero_grad(set_to_none=True)
        losses.append(round(total, 4))
        print(f"step {step + 1}/{a.steps} loss {total:.4f}", flush=True)

    if not all(math.isfinite(x) for x in losses):
        raise SystemExit("a loss was not finite: no adapter written")
    out = Path(a.out)
    model.save_pretrained(out)
    (out / "README.md").unlink(missing_ok=True)
    last = losses[-min(10, len(losses)):]
    metrics = {
        "examples": len(examples),
        "tooLong": len(lines) - len(examples),
        "steps": a.steps,
        "tokensSeen": tokens,
        "epochs": round(a.steps * a.grad_accum / len(examples), 3),
        "lossFirst": losses[0],
        "lossLast10": round(sum(last) / len(last), 4),
        "losses": losses,
        "peakGpuMemoryGiB": round(torch.cuda.max_memory_allocated() / 2**30, 2),
        "trainSeconds": round(time.time() - t1, 1),
        "totalSeconds": round(time.time() - t0, 1),
        "baseRevision": base_revision(a.base),
        "versions": {"torch": torch.__version__, "transformers": transformers.__version__, "peft": peft.__version__},
    }
    (out / "train.json").write_text(json.dumps(metrics, indent=2) + "\n")
    print(json.dumps({k: v for k, v in metrics.items() if k != "losses"}), flush=True)


if __name__ == "__main__":
    main()
