# 0002 — Engine choices: Minecraft first, own thin layer on Mineflayer, actions as JSON text

**Summary:** Minecraft 1.21.1 first (a Paper server since 0004), our own thin mind on Mineflayer (not Mindcraft), actions as one validated JSON object, self-hosted vLLM; Claude on the subscription as a second, capped backend (widened 2026-12-24: AGENTS.md, "Hard stops").
**Binds:** infra/minecraft/compose.yml, src/agent/actions.ts, src/llm/**, package.json
**Date:** 2026-12-02 · **Decided by:** Álvaro (Minecraft first, vLLM, Claude for plumbing);
the agent (the rest, open to change)

- **Minecraft first** (Álvaro), Java Edition **1.21.1** in Docker (`itzg/minecraft-server`), the
  version Mindcraft/MineCollab use, so results can be set beside theirs. The server is Paper, not
  vanilla, since 2026-12-19, for the people's kit (0004-paper-server.md).
- **Own thin layer on Mineflayer, not Mindcraft.** Mindcraft gives agents many skills, but
  its loop, prompts and logging are its own. Research needs every observation, prompt and
  action logged, a small action set we can reason about, and no model-written code running
  on the machine. Mineflayer + pathfinder give the body (collectblock was dropped on 2026-12-02: its pickup paths stalled under a cut trunk); the mind is ours.
  Mindcraft remains the reference to borrow skills from.
- **Actions are one JSON object in the reply**, validated by a schema with one retry, not
  native tool calling. Every backend (vLLM, Claude, a script) is then interchangeable, and
  an unusable reply is itself a logged, countable event.
- **Self-hosted vLLM** (Álvaro) serving Qwen3-4B AWQ on the RTX 4070 SUPER for now (an 8B
  model fits but leaves KV cache for only ~3 agents at once, measured 2026-12-02);
  a bigger server later. vLLM over Ollama for batching many agents at once.
- **Claude via the logged-in Claude Code CLI** (Álvaro: test with the subscription "just to
  make sure the pieces fit"): `claude -p` with no tools, no settings, no MCP and an empty
  working directory. Never for results (AGENTS.md, hard stops).
- **TypeScript on Node 24** for the engine, because Mineflayer is JavaScript. Analysis and
  the agent-research checks may be Python later.
