#!/bin/sh
# Serves the open model the agents think with, on an OpenAI-compatible API at
# http://127.0.0.1:8000/v1 (LLM_BASE_URL). Runs in the foreground; stop with Ctrl+C.
# Shared GPU: run it under the lock, flock ~/.cache/sim-society/gpu.lock pnpm model:serve (AGENTS.md).
#
# Sized for one RTX 4070 SUPER (12 GB) that also drives the desktop (~2.5 GB):
# a 4-bit 4B model (~3 GB) leaves ~5 GB of KV cache, about ten agents thinking at once.
# An 8B model fits but leaves room for only ~3 agents at a time (measured 2026-12-02).
# On a bigger server, raise --gpu-memory-utilization and --max-num-seqs, or pick a larger model.
#
# Two model families at once (a teacher of one, students of the other), each on its own port:
#   VLLM_GPU_UTIL=0.36 pnpm model:serve
#   LLM_MODEL=AMead10/Llama-3.2-3B-Instruct-AWQ VLLM_PORT=8001 VLLM_GPU_UTIL=0.36 pnpm model:serve
# then pnpm sim run ... --agent-model Tomas=AMead10/Llama-3.2-3B-Instruct-AWQ@http://127.0.0.1:8001/v1
set -eu
MODEL="${LLM_MODEL:-Qwen/Qwen3-4B-AWQ}"
exec vllm serve "$MODEL" \
  --host 127.0.0.1 --port "${VLLM_PORT:-8000}" \
  --gpu-memory-utilization "${VLLM_GPU_UTIL:-0.77}" \
  --max-model-len "${VLLM_MAX_LEN:-6144}" \
  --max-num-seqs "${VLLM_MAX_SEQS:-16}" \
  --seed 0 \
  --generation-config vllm
