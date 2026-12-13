# 0003 — The second model family: Llama 3.2 3B Instruct (AWQ)

**Summary:** The second model family is Llama 3.2 3B Instruct AWQ, served by vLLM on port 8001 beside Qwen3-4B AWQ on 8000.
**Binds:** infra/models/serve-vllm.sh
**Date:** 2026-12-05 · **Decided by:** an agent, under Álvaro's go on D-teach-skill ("ok, go ahead", 2026-12-05)

**Context.** EducationQ's best result is a model teaching a copy of itself; with a student of another family
the same teacher gained a third as much (docs/knowledge/papers/shi-2025-educationq.md). Teacher and student
must be able to come from different families, on one 12 GB GPU that also drives the desktop (~2.5 GB).

**Decision.** `AMead10/Llama-3.2-3B-Instruct-AWQ` (4-bit AWQ of Meta's Llama 3.2 3B Instruct), served by vLLM
on port 8001 beside Qwen3-4B AWQ on port 8000 (`infra/models/serve-vllm.sh`). Measured 2026-12-05: Llama at
`VLLM_GPU_UTIL=0.34` gets 11,264 tokens of KV cache; Qwen started after it at 0.44 gets 6,656; together 10.3 of
12.3 GB. Enough for one teacher of one family and three students of the other; requests queue when full.
An agent is given the other model with `--agent-model Name=model@http://127.0.0.1:8001/v1`. The second server
starts with `SIM_GPU_LOCK_HELD=1`, serving under the first's `gpu.lock` (since 2026-12-09 `serve-vllm.sh` takes
the lock itself).

**Why this one.** A different maker, data and tokenizer from Qwen; small enough to share the card; follows the
one-JSON-action format without help (checked by hand). Gemma 3 4B and Phi-4-mini were the alternatives: Gemma's
4-bit builds are less common for vLLM, Phi-4-mini has only small community quantisations.

**Licence.** Llama 3.2 Community License: research and commercial use allowed under its terms (acceptable-use
policy; attribution "Built with Llama" in anything distributed). The AWQ weights are a community quantisation of
those weights, under the same licence. Nothing of the weights enters the repo.
