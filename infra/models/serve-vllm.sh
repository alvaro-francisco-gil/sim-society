#!/bin/sh
# Serves the open model the agents think with, on an OpenAI-compatible API at
# http://127.0.0.1:8000/v1 (LLM_BASE_URL). Runs in the foreground; stop with Ctrl+C.
#
# Sized for one RTX 4070 SUPER (12 GB) that also drives the desktop (~2.5 GB):
# a 4-bit 4B model (~3 GB) leaves ~5 GB of KV cache, about ten agents thinking at once.
# An 8B model fits but leaves room for only ~3 agents at a time (measured 2026-12-02).
# On a bigger server, raise --gpu-memory-utilization and --max-num-seqs, or pick a larger model.
set -eu
MODEL="${LLM_MODEL:-Qwen/Qwen3-4B-AWQ}"
exec vllm serve "$MODEL" \
  --host 127.0.0.1 --port 8000 \
  --gpu-memory-utilization "${VLLM_GPU_UTIL:-0.77}" \
  --max-model-len "${VLLM_MAX_LEN:-6144}" \
  --max-num-seqs "${VLLM_MAX_SEQS:-16}" \
  --seed 0 \
  --generation-config vllm
