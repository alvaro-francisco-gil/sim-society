# 0001 — Three layers: method, engine, research

**Summary:** Three layers: agent-research is the installed method plugin; engine and research share this repo until a second project needs the engine.
**Date:** 2026-12-02 · **Decided by:** Álvaro

**Context.** The goal is autoresearch (Karpathy, March 2026) applied to sociology: agents
plan, run and judge experiments on societies of LLM agents in games. The method already
exists as the agent-research plugin, which by its plugin-directory rules can hold no code.

**Decision.**
1. *Method*: agent-research, installed as a plugin.
2. *Engine*: code in this repo: worlds, bodies, minds, backends, runner, logs, later the
   frozen judge.
3. *Research*: records, ledger and knowledge in this repo, bootstrapped by agent-research.

Engine and research share one repo; the engine moves out only when a second project needs
it. agent-research is used as it is and changed only from friction seen in real runs.

**Where it came from.** The literature map and reasoning are in the workspace plan
`llm-game-society-research` (`~/githubs/_workspace/docs/plans/ideas/`).
