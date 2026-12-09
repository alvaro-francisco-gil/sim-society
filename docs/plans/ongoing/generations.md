# Generations: learning in the weights, between generations

**Priority:** high (approved by Álvaro, 2026-12-09)
**Gate:** none for the pipeline and its plumbing test; any recorded experiment waits for the research to be decided (2026-12-05)
**Next:** a first generation, when the research asks for one (the plumbing test passed, 2026-12-09: docs/generations.md, Checked)

**Goal.** Today an agent never changes: what it "learns" is only what is in its prompt and notebook.
A generation of agents lives through runs; from their logs a training set is made; a LoRA adapter is
trained on the open model; the next generation thinks with that adapter. A lineage of generations can
be followed from any run's manifest back to the runs its weights were trained on.

## Design

1. **Data** (`src/generations/`, `pnpm gen data <config.json>`). SFT pairs, prompt the agent saw →
   its reply, for the steps a rule selects. The prompt is not in the log (only its hash, in
   `replies.jsonl`), so the data set is built by **replaying** each text run with its recorded
   replies, as a branch does (`docs/branches.md`): every prompt is rebuilt exactly and checked
   against its recorded hash; a call whose hash does not match (the code changed since the run) is
   dropped and counted. The rule is a config: which runs, which steps (`decided`: every step with a
   valid action; `succeeded`: only those whose action succeeded), and which agents (all, named, or
   the top N by an outcome read from `judge.json` or `analysis.json`, e.g. a test score or a gain).
   Only agents' calls: anyone marked `human: true` is never training data. The data set records the
   runs, the rule, counts and a sha256 of its lines.
2. **Training** (`train/`, a uv project, `uv run` under the GPU lock). QLoRA on the unquantised
   `Qwen/Qwen3-4B` (4-bit NF4 with bitsandbytes, bf16 compute, gradient checkpointing), loss on the
   reply only, the prompt rendered by the model's own chat template with thinking off, as vLLM
   renders it. Why not the AWQ checkpoint vLLM serves: PEFT cannot train through AWQ kernels
   reliably, and the bf16 base (8 GB of weights) leaves no room for activations on a 12 GB card that
   also drives the desktop. A QLoRA adapter has the same module names and shapes as the AWQ model's
   layers, so vLLM applies it to the AWQ base; the small quantisation mismatch is the usual price.
   The adapter's folder holds `generation.json`: base model, data set hash, runs, rule,
   hyperparameters, its own sha256.
3. **Serving and lineage.** `serve-vllm.sh` gains `VLLM_LORA` (adds `--enable-lora` and the
   adapters as `--lora-modules name=path`). A run picks an adapter for every agent
   (`--adapter name`) or one agent (`--agent-adapter Name=name`): the request's `model` is the
   adapter's name. The manifest records each adapter: name, sha256, its generation file (parent
   runs, data hash).
4. **Plumbing test** (a test, not an experiment): a few training steps on one existing text run,
   then a short text-twin run with the adapter; the vLLM log and the manifest show it was loaded and
   used.
5. **Docs:** `docs/generations.md`, AGENTS.md layout and setup lines.

## Not in this plan

- Minecraft runs as training data: they cannot be replayed, so their prompts would have to be
  recorded at run time. Built when a question needs it.
- Choosing what a generation should learn, how many generations, or any comparison of them: that is
  research, and waits for Álvaro.
