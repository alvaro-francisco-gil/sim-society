#!/bin/sh
# Serves the open model the agents think with, on an OpenAI-compatible API at
# http://127.0.0.1:8000/v1 (LLM_BASE_URL). Runs in the foreground; stop with Ctrl+C.
# Shared GPU: it takes $SIM_HOME/gpu.lock itself (SIM_HOME from the environment, default
# ~/.cache/sim-society) and holds it while it serves, waiting if another job has it (AGENTS.md,
# "Sharing the machine"; pnpm gpu:status shows who). Wrap it in no flock of your own: if one of its
# parent processes already holds the lock, it sees that and serves under it.
#
# Sized for one RTX 4070 SUPER (12 GB) that also drives the desktop (~2.5 GB):
# a 4-bit 4B model (~3 GB) leaves ~5 GB of KV cache, about ten agents thinking at once.
# An 8B model fits but leaves room for only ~3 agents at a time (measured 2026-12-02).
# On a bigger server, raise --gpu-memory-utilization and --max-num-seqs, or pick a larger model.
#
# Requests are answered in the order they come, but for a run with people in it, which asks to go first
# (src/llm/openai-compatible.ts, `first`): a person waits for each reply, a probe beside it does not.
#
# Two model families at once (a teacher of one, students of the other), each on its own port; the
# second serves under the first's lock (SIM_GPU_LOCK_HELD=1), so start it once the first is up:
#   VLLM_GPU_UTIL=0.36 pnpm model:serve
#   SIM_GPU_LOCK_HELD=1 LLM_MODEL=AMead10/Llama-3.2-3B-Instruct-AWQ VLLM_PORT=8001 VLLM_GPU_UTIL=0.36 pnpm model:serve
# then pnpm sim run ... --agent-model Tomas=AMead10/Llama-3.2-3B-Instruct-AWQ@http://127.0.0.1:8001/v1
set -eu

LOCK="${SIM_HOME:-$HOME/.cache/sim-society}/gpu.lock"
case "$LOCK" in "~/"*) LOCK="$HOME/${LOCK#\~/}" ;; esac
# True when a parent process of this one holds the lock: opening it again here would wait on it forever.
held_above() {
  [ -e "$LOCK" ] || return 1
  ino=$(stat -c %i "$LOCK")
  holders=$(awk -v ino="$ino" '$2 == "FLOCK" { n = split($6, a, ":"); if (a[n] == ino) print $5 }' /proc/locks)
  p=$PPID
  while [ "${p:-0}" -gt 1 ]; do
    for h in $holders; do [ "$h" = "$p" ] && return 0; done
    p=$(ps -o ppid= -p "$p" | tr -d ' ')
  done
  return 1
}
if [ -z "${SIM_GPU_LOCK_HELD:-}" ] && ! held_above; then
  mkdir -p "$(dirname "$LOCK")"
  flock -n "$LOCK" true || echo "gpu.lock is held: waiting for it (pnpm gpu:status shows who has it)" >&2
  SIM_GPU_LOCK_HELD=1 exec flock "$LOCK" sh "$0" "$@"
fi

MODEL="${LLM_MODEL:-Qwen/Qwen3-4B-AWQ}"
# LoRA adapters of agent generations, served beside the base model (docs/generations.md):
#   VLLM_LORA="g1=$HOME/.cache/sim-society/generations/g1/adapter" pnpm model:serve
if [ -n "${VLLM_LORA:-}" ]; then
  set -- --enable-lora --max-lora-rank "${VLLM_MAX_LORA_RANK:-16}" --max-loras "${VLLM_MAX_LORAS:-2}" --lora-modules $VLLM_LORA "$@"
fi
# On the shared PC, wait until it fits in RAM with room to spare (homelab's heavy-job); elsewhere, serve at once.
set -- --generation-config vllm "$@"
command -v heavy-job >/dev/null 2>&1 && WAIT_FOR_RAM="heavy-job --name vllm --mem ${VLLM_RAM_GB:-5} --max ${VLLM_RAM_MAX_GB:-10} --"
exec ${WAIT_FOR_RAM:-} vllm serve "$MODEL" \
  --host 127.0.0.1 --port "${VLLM_PORT:-8000}" \
  --gpu-memory-utilization "${VLLM_GPU_UTIL:-0.77}" \
  --max-model-len "${VLLM_MAX_LEN:-6144}" \
  --max-num-seqs "${VLLM_MAX_SEQS:-16}" \
  --seed 0 --scheduling-policy priority \
  "$@"
