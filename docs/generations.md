# Generations: learning in the weights

An agent's mind does not change inside a run: what it "learns" there is only what is in its prompt and
notebook. Generations add learning in the weights. A generation of agents lives through runs; from their
logs a training set is made; a LoRA adapter is trained on the open model; the next generation thinks
with that adapter. Every run's manifest names the adapter its agents thought with, and every adapter
names the runs it was trained on, so a lineage can be followed back to the base model.

    pnpm gen data g1.json                 # the training set: SIM_HOME/generations/g1/dataset.jsonl
    pnpm gen train g1.json                # the adapter: SIM_HOME/generations/g1/adapter/ (GPU lock)
    VLLM_LORA="g1=$HOME/.cache/sim-society/generations/g1/adapter" pnpm model:serve
    pnpm sim run scenarios/teach-skill-v2.json --setting text --adapter g1
    pnpm sim run ... --agent-adapter Ana=g1            # one agent of the new generation among the old
    pnpm gen lineage <run-id|adapter>     # the generations behind a run

Code: `src/generations/` (data, lineage, the CLI), `train/lora.py` (the trainer), `--adapter` in
`src/sim/cli.ts`. Tests: `tests/generations.test.ts`. Plan: `docs/plans/ongoing/generations.md`.

## A generation file

    {
      "name": "g1",
      "runs": ["20261208-091405-teach-skill-v2-paid-text-openai-s0-a1d5"],
      "steps": "succeeded",
      "agents": { "top": 2, "by": "judge:teaching.students.{agent}.post.score" },
      "train": { "steps": 200, "gradAccum": 4 }
    }

| Field | What |
|---|---|
| `name` | The generation: its folder under `SIM_HOME/generations` and the adapter's name on the server |
| `runs` | The runs the generation lived: text-twin run ids (or folders) |
| `steps` | `succeeded` (default): steps whose action succeeded; `decided`: every step that ended in a valid action |
| `agents` | `"all"` (default); `{ "names": [...] }`; or `{ "top": N, "by": "<file>:<path>" }`, the N best of each run by an outcome read from the run's `judge.json` or `analysis.json`, `{agent}` standing for each agent's name. Agents with no number there (a teacher, in a students' score) are left out |
| `train` | `base` (`Qwen/Qwen3-4B`), `rank` 16, `alpha` 32, `steps` 200, `lr` 2e-4, `gradAccum` 4, `maxLen` 4096 (longer examples are left out, not cut), `seed` 0 |

**The defaults are test settings.** Who a generation learns from (the `agents` rule, which runs) and the
training defaults are decided with the research (Álvaro, 2026-12-09); until then they only make the
pipeline run.

## The data: replayed prompts

A training pair is the prompt the agent saw (system prompt and messages, exactly as sent) and the reply it
gave. The log does not hold prompts, only their hashes (`replies.jsonl`), so `pnpm gen data` **replays**
each run with its recorded replies, as a branch does (`docs/branches.md`), and rebuilds every prompt. A
prompt is kept only if its hash is the recorded one: if the code that builds prompts has changed since the
run, the calls that no longer match are left out and counted ("N prompts differ from the run's"). For a
pair, the attempt that gave the valid action is taken (a retry's prompt includes the unusable reply and
the error). Calls out of turn (a survey question, a night's notebook) are not steps and are never taken.

What is never training data:

- **People.** Anyone marked `human: true` in a run's log.
- **The Claude subscription.** A run that thought with `claude-cli` is refused whole: it is not an open
  model, and its replies are for plumbing only.
- **Minecraft runs**, for now: they cannot be replayed, so their prompts cannot be rebuilt. Training data
  comes from text-twin runs only (Álvaro, 2026-12-09). Recording prompts at run time would open Minecraft
  runs, at about 7 KB per call; built when a question needs it.

`dataset.json` records the rule, per run the agents taken and the calls replayed, mismatched and selected,
the number of examples, and a sha256 of `dataset.jsonl`.

## Training: QLoRA on the unquantised base

vLLM serves `Qwen/Qwen3-4B-AWQ`, a 4-bit AWQ quantisation of `Qwen/Qwen3-4B`. The adapter is trained on the
unquantised `Qwen/Qwen3-4B`, loaded in 4-bit NF4 (bitsandbytes, bf16 compute, gradient checkpointing), and
served on the AWQ model:

- PEFT does not train through AWQ kernels reliably, and the bf16 base (8 GB of weights) leaves no room
  for activations on a 12 GB card that also drives the desktop.
- A LoRA adapter touches only the projections (`q, k, v, o, gate, up, down`), whose names and shapes are
  the same in both checkpoints, so vLLM applies it to the AWQ base. The base it was trained on and the base
  it runs on are two quantisations of the same weights: a small mismatch, the usual price of QLoRA.
- The loss is on the reply only. Logits are computed for the reply's positions only (`logits_to_keep`):
  the vocabulary is 151k wide, and logits over a whole 4k-token prompt would take 2.5 GB.
- The prompt is rendered by the model's own chat template with thinking off, as vLLM renders it for the
  agents (`enable_thinking: false`).

`train/` is a uv project (`train/pyproject.toml`, `train/uv.lock`); `pnpm gen train` runs `uv run python
train/lora.py` under `flock SIM_HOME/gpu.lock`, so it waits for the GPU and vLLM cannot be running on it
meanwhile. The adapter's folder holds `adapter_model.safetensors`, `adapter_config.json`, `train.json`
(losses, peak GPU memory, time, versions) and `generation.json`: the base, the adapter's sha256, the data
set's sha256 and runs and rule, the parent adapters (those the training runs thought with), the training
settings.

## Serving and lineage

`VLLM_LORA` takes vLLM's `name=path` list; with it `serve-vllm.sh` adds `--enable-lora`, `--max-lora-rank`
(`VLLM_MAX_LORA_RANK`, 16) and `--max-loras` (`VLLM_MAX_LORAS`, 2: adapters in one batch). The base model is
still served under its own name, so one server holds the old generation and the new.

`--adapter g1` makes every agent think with the adapter (the request's `model` is `g1`), and
`--agent-adapter Ana=g1` one agent. The run checks the server lists the adapter before it starts, and the
adapter's weights against its `generation.json`. The manifest's `backend` is `openai:g1`, and its `adapters`
gives, per agent, the adapter's name, sha256, base, data set hash, the runs it was trained on and its
parents. `pnpm gen lineage` walks that chain back.

## Checked

- `tests/generations.test.ts` (unit, CI): every prompt of a scripted text run rebuilt and matching its
  recorded hash, the pairs exactly the steps that succeeded (or that decided), no unusable reply taken; a
  call whose hash no longer matches left out; a Claude run refused; agents ranked by an outcome, people
  never taken; an adapter named by its weights and a changed one refused; the server asked for the adapter
  by name; each agent's adapter in the manifest.
- The plumbing test on the GPU (2026-12-09, a test, not an experiment): a 10-step adapter (`steps: 10,
  gradAccum: 2`) on the two best students of `20261208-091405-teach-skill-v2-paid-text-openai-s0-a1d5`, 71
  examples (402 of 402 calls replayed, none mismatched). Training took 54 s (47 s of steps), peak GPU memory
  5.8 GiB allocated by torch (6.9 GB on the card), about 2.2 GB of RAM for the trainer and 5 GB less RAM
  available while it loaded. vLLM served it beside the base (`--enable-lora`; 9.2 GB on the card at
  `VLLM_GPU_UTIL` 0.77, 6.1 GiB of KV cache), and a told text run with `--adapter plumbing-g1`
  (`20261209-100525-teach-skill-v2-text-openai-s0-151e`, 186 calls in 41 s) recorded the adapter in its
  manifest; `pnpm gen lineage` walks it back to the training run.
