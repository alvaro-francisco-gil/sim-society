# Decisions: one stale measurement

**Priority:** low — a number in a decision disagrees with the script it describes
**Gate:** none
**Next:** re-measure the two servers' split, then correct `0003-second-model-family`

**From** the first decisions audit (2026-12-13). Keep each decision's `**Summary:**` and
`**Binds:**` in step and run `node ~/githubs/agent-skills/scripts/decisions-index.js` after.

## Stale facts

- `0003-second-model-family` — gives Llama `VLLM_GPU_UTIL=0.34` and Qwen `0.44` (10.3 of 12.3 GB); the usage comment in `infra/models/serve-vllm.sh` (lines 16-17) now starts both at `0.36`. Record which split is current, with its KV-cache numbers.

## Rules with no check

- None worth one: `0002-engine-choices`'s version pin (`MINECRAFT_VERSION:-1.21.1` in `infra/minecraft/compose.yml`), the JSON-action contract (`src/agent/actions.ts`) and the tool-less Claude call (`src/llm/claude-cli.ts`) all match the code.
