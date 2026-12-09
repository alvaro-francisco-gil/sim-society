# AGENTS.md — sim-society

Societies of LLM agents living in Minecraft, run on self-hosted open models, studied the way
a careful research group would: experiments planned, run and judged by coding agents. The
research question is education: how a setting fosters learning, with learning graded by what
an agent can do in the world afterwards.

## The three layers

1. **Method**: the [agent-research](https://github.com/alvaro-francisco-gil/agent-research)
   plugin (pre-registered records, ledger, skeptic check, frozen judge, knowledge files,
   orchestrator). Installed, never copied. The research layer was bootstrapped with its
   `bootstrapping-a-research-repo` skill on 2026-12-04, in an interview with Álvaro.
2. **Engine** (this repo, `src/`): worlds, bodies, minds, model backends, the runner, logs.
3. **Research** (this repo, `docs/experiments/`, `docs/knowledge/`): the question is how a setting fosters
   learning; start at `docs/knowledge/README.md`.

Why the layers and what was decided: `docs/decisions/`. Where the engine is going:
`docs/plans/ongoing/engine.md`.

## Layout

| Path | What |
|---|---|
| `src/llm/` | Model backends behind one interface: `openai-compatible` (vLLM, self-hosted), `claude-cli` (the Claude subscription, plumbing tests only), `scripted` (tests and controls) |
| `src/agent/` | The mind: observation → prompt → one JSON action, validated (`actions.ts`), with a retry and bounded memory; what it keeps beyond that: `docs/memory.md` |
| `src/world/minecraft/` | The body (Mineflayer: perceive, act) and the server control (Docker, RCON) |
| `src/world/text/` | The text twin: the same scenarios with no body, on a virtual clock (`pnpm sim run <scenario> --setting text`; `docs/text-twin.md`) |
| `src/world/beacons.ts` | Digital beacons: simulated proximity name tags and room tags, with the ground truth they stand for (`beacons*.csv`, `beacons.log` per run) |
| `src/world/buildings.ts` | Parametric buildings on zones (the variable of D-place) and the `Place:` line telling an agent where it is; built and undone in Minecraft by `src/world/minecraft/buildings.ts` (`docs/buildings.md`) |
| `src/judge/` | **The frozen judge**: every reported number, computed from a run's log alone (`judge.json` per run, `pnpm sim judge <run>`) |
| `src/generations/` | Learning in the weights: a generation's runs → a training set (replayed prompts, a selection rule) → a LoRA adapter the next generation thinks with; lineage in every manifest (`pnpm gen`, `docs/generations.md`) |
| `train/` | The LoRA trainer (Python, uv): QLoRA on the base model, under the GPU lock (`pnpm gen train`) |
| `src/sim/` | Scenario schema, the runner (one loop per agent, budgets), the Minecraft run and staging, the run log, run comparison, the CLI; people in a run (`humans.ts` records them, `people.ts` holds them to the bank and rules: `docs/playing-the-features.md`) |
| `scenarios/` | Scenario files. `hello-world.json`, `grove-commons.json` (GovSim's regrowing commons as a grove of trees), `teach-skill.json` (a teacher, three students, a dev skill) and `place-field`/`place-shed`/`place-hall`/`place-none.json` (one society in three buildings, and told nothing) are plumbing checks until an experiment record names them |
| `infra/minecraft/compose.yml` | The vanilla server, localhost only |
| `infra/minecraft/play.compose.yml` | The play world for Álvaro and friends: online mode, allow-list, playit.gg tunnel (`pnpm play:up`, `docs/playing.md`) |
| `infra/models/serve-vllm.sh` | The model server; `VLLM_LORA` serves generations' adapters beside the base model |
| `docs/knowledge/` | What the research believes and why: findings, directions, assumptions, the research map, the bibliography (`papers/`, `sota/`) |
| `docs/experiments/` | One record per experiment and the ledger |
| `tests/` | Unit tests (`pnpm test`); `*.e2e.test.ts` run real agents in Minecraft from snapshot `base`, one file at a time (`pnpm test:e2e`, needs Docker) |

Runs, the world, snapshots and job state live in `SIM_HOME` (default `~/.cache/sim-society`), never in
the repo and never in `/tmp`: `runs/<run-id>/manifest.json` (code commit, scenario hash,
backend, seed, world), `events.jsonl` (every observation, model call, action and result),
`summary.json`; and `lives/<id>/<name>/`, an agent's life across runs (`docs/memory.md`).
A generation's data set and adapter live in `generations/<name>/`.

## Sharing the machine

Several agents share this PC's GPU, Minecraft server and RAM. Two `flock` locks in `SIM_HOME` say who has what;
every agent takes them, and `pnpm gpu:status` shows who holds or waits for each, what is on the GPU, which
models vLLM serves and the RAM free.

- **`gpu.lock`**: anything that loads a model on the GPU (vLLM, a training or fine-tuning job). Hold it for the
  whole job: `flock ~/.cache/sim-society/gpu.lock <command>`. `pnpm model:serve` takes it itself and holds it
  while it serves, even detached, so call it bare; under a flock of yours it serves under yours, and a second
  model family beside the first is `SIM_GPU_LOCK_HELD=1 ... pnpm model:serve` (`infra/models/serve-vllm.sh`,
  Álvaro 2026-12-09). Runs that only call a server already up do not take it.
- **`server.lock`**: the Minecraft research server (runs, staging, resets, snapshots, `pnpm test:e2e`), one
  user at a time: `flock ~/.cache/sim-society/server.lock <command>`. `pnpm probe` takes it for Minecraft cells.
- RAM is often short (other projects can leave under 6 GB free): each text-twin run is a Node process of about
  150 MB, and `pnpm probe` runs fewer at once when RAM is low.

## Hard stops

- **No recorded experiment until a stronger model is in place.** The research is decided (D-academy, Álvaro 2026-12-09, "go"); recorded experiments wait for a stronger open model: access to the lab server is pending (Álvaro, 2026-12-09: "for 2 we need to wait"). Before that (2026-12-05): "yes, feel free to make experiments in this gpu but now only testing, not real experiments cause we havent still decided what we want to do".
  On this machine's GPU agents may run tests: plumbing checks, engine tests, probes that a
  piece works. They write no experiment record, draw no finding and spend no direction's budget.
  Earlier: 2026-12-02, "we don't run any big experiment until I say so".
- **Experiments never change `src/judge/`.** Changing it is its own reviewed PR that bumps
  `JUDGE_VERSION`, and numbers from different versions are never compared as equals.
- **The Claude backend is for checking that pieces fit, never for results.** It bills
  Álvaro's subscription, ignores seed and temperature, and is not an open model.
- **The research server stays on localhost.** Agents join in offline mode, so anyone who
  reaches the port can join as anyone. The play world (`infra/minecraft/play.compose.yml`) is
  the only server that faces the internet, through playit.gg: it checks real Minecraft accounts
  and admits only `PLAY_PLAYERS`, and no agent joins it (Álvaro, 2026-12-08).
- `MINECRAFT_EULA=TRUE` is Álvaro's acceptance (2026-12-02); it lives in his `.env`, which
  is never committed and which agents do not read.

## Research: experiments and knowledge

Before any research work, read `docs/knowledge/README.md` and follow its reading order. Method: the
agent-research skills (`running-experiments`, `keeping-research-knowledge`, `digesting-papers`).

- Every experiment has a record and a ledger row in `docs/experiments/` (rules in its README), with map tags in
  the same commit, pushed before any run starts. `pnpm research:ledger` and `pnpm research:map --check` run in CI.
- Results become findings in `docs/knowledge/findings.md`, with the experiments as evidence.
- Experiments never change the judge (`src/judge/`, a task's skill family). Iterate on dev skills (seeds below
  1000); sealed skills and the sealed model family are read only by pre-registered confirmation runs, at most 3
  per direction.
- No data about real people, and no field study, lab or institution named in this public repo until Álvaro says
  so (2026-12-04).

| Runs on its own | Stops for Álvaro (batched) |
|---|---|
| Tests on this machine's GPU (open model or scripted): plumbing, engine tests, probes; no records or findings | Any recorded experiment, until a stronger model is in place (2026-12-09) |
| | Any run on the Claude subscription beyond a plumbing check |
| Code for approved plans, merged by the PR rule | Servers other than this machine; any spend; any login |
| Records, ledger, knowledge, papers, plans | Changing a judge or a task version; opening a held-out read beyond the budget |
| | Opening, dropping or re-ranking a direction; changing the Phase |
| | Anything public that names the research's partners |

Approved by Álvaro 2026-12-04 ("i love everything u propose"); narrowed 2026-12-05 to tests only: "yes, feel free to make experiments in this gpu but now only testing, not real experiments cause we havent still decided what we want to do".

## Approval

A plan in `docs/plans/ready/` or `docs/plans/ongoing/` is approved for what it states. "The PR
rule" above: an agent builds it in a worktree, opens a pull request with `Plan: <slug>` in its
body, and **merges that pull request itself once CI is green** (`gh pr merge <n> --merge
--delete-branch`), without waiting for Álvaro (Álvaro, 2026-12-09). The hard stops and the
"Stops for Álvaro" column still hold: a green PR does not make a recorded experiment, a judge
change or a run on the Claude subscription beyond a plumbing check approved.

Still his, every time: ideas in `docs/plans/ideas/` (not pre-approved), servers other than this
machine, any spend or login, and anything sent to or shared with another person.

## Branches and commits

Markdown-only changes go straight to `main`. Code goes through a pull request (workspace
standard). Stage explicit paths only.

## Setup

    mise install
    pnpm install --frozen-lockfile
    cp .env.example .env          # set MINECRAFT_EULA=TRUE if you accept the Minecraft EULA
    pnpm typecheck && pnpm test

The world and the model, when you want a live run:

    pnpm mc:up                    # vanilla server in Docker on 127.0.0.1:25565; first start downloads it
    uv tool install --python 3.12 vllm    # once per machine (homelab records it)
    pnpm model:serve              # in its own terminal: Qwen3-4B AWQ on the GPU, port 8000; takes gpu.lock itself
    pnpm sim run scenarios/hello-world.json --backend openai
    pnpm sim run scenarios/hello-world.json --backend claude     # plumbing via the subscription
    pnpm sim run scenarios/hello-world.json --backend scripted   # no model at all
    pnpm mc:reset                 # fresh world, same seed
    pnpm mc:snapshot base         # save the world as it is (no players)
    pnpm sim stage scenarios/hello-world.json hello-world --world base   # place agents once, save
    pnpm sim run scenarios/hello-world.json --backend scripted --world hello-world  # identical start
    pnpm sim compare <run-id> <run-id>   # where two runs part
    pnpm sim run scenarios/teach-skill-v2.json --setting text --backend scripted   # no server: the text twin
    pnpm probe grid.json          # a grid of test runs in one table (format: top of scripts/probe.ts)
    pnpm probe grid.json --parallel 3   # text runs 3 at a time (default 6, fewer when RAM is short)
    pnpm gpu:status               # who holds gpu.lock and server.lock, the GPU, vLLM, free RAM
    (cd train && uv sync)         # once per machine: the LoRA trainer's Python (torch, CUDA wheels)
    pnpm gen data g1.json         # a generation's training set from its runs (docs/generations.md)
    pnpm gen train g1.json        # its LoRA adapter, under the GPU lock (no vLLM meanwhile)
    VLLM_LORA="g1=$HOME/.cache/sim-society/generations/g1/adapter" pnpm model:serve
    pnpm sim run scenarios/teach-skill-v2.json --setting text --adapter g1   # the next generation
    pnpm sim view last            # replay a run in the browser: map, talk, actions, beacons, scores,
                                  # and how the population developed (money, tests, contact, mood, per day)
    pnpm sim runs diffusion-12    # every run on one page; names given (scenario, lives, run ids) open a series
                                  # watching live and recording: docs/watching.md

Playing with friends, apart from the research: `pnpm play:up` / `play:down` / `play:status` (`docs/playing.md`).
Playing the research's features yourself, among agents: `pnpm sim run scenarios/play-features.json` (`docs/playing-the-features.md`).

## Long-term repo health
<!-- base:health -->
Every change must leave the repo **cheaper to navigate and modify next time**. This goal outranks every other rule below. If anything here conflicts with repo cleanliness, flag it.

In practice: delete rather than deprecate, consolidate duplicates when you spot them, fix stale docs the moment you see them, and leave every file you touch a little better.
<!-- /base:health -->

## Don't
<!-- base:dont -->
- Don't bypass hooks (`--no-verify`) or amend commits unless asked.
- Don't leave half-finished states. If a change can't land cleanly in this session, revert it — a repo in a transitional shape confuses every future agent.
<!-- /base:dont -->
<!-- base:dont-code -->
- Don't add comments that restate what the code does. No "added for X" / "used by Y" notes.
- Don't keep dead code "just in case" or mark it `// TODO unused`. Delete it; git remembers.
<!-- /base:dont-code -->

## Be proactive
<!-- base:proactive -->
You're expected to **propose improvements, not just execute tasks**. End your response with a one-line suggestion (or inline diff if the change is under ~10 lines) when you notice:

- **Repeated manual ops (2+ times)** → a script or task-runner target.
- **Encodable workflow** (a release, a debug recipe, a verification loop) → skill under `.agents/skills/<name>/SKILL.md`.
- **Convention used in 3+ places but undocumented** → addition to the `AGENTS.md` for that tree, or a new deeper one so agents working there don't load the whole root file.
- **Single source of truth violated** (a duplicated constant, path, id or enum) → consolidate in the same PR if small, propose a follow-up if not.
- **Docs contradicting code** → fix or delete the doc; don't work around it.
- **Shipped plan still in `docs/plans/ongoing/`** → retire it as the `managing-plans-lifecycle` skill says: delete by default, keep only rationale nobody could re-derive.
- **Code touched without tests** → propose adding the missing coverage.
- **Friction with tooling** (slow command, repeated permission prompts, missing alias) → propose the fix.
- **The same correction a second time** → propose the script, lint or check that makes the mistake impossible, before another written rule. Nothing fails when an agent skips a sentence.

Soft proposals are the default — the user accepts or declines. Don't pre-implement large refactors uninvited; surface, then wait.
<!-- /base:proactive -->

## Shared agent setup
<!-- base:setup -->
`AGENTS.md` is the shared instruction entry point. Project skills live in
`.agents/skills/`; `.claude/skills` points to that directory. See
[`.agents/README.md`](.agents/README.md) for discovery requirements and dependencies.

Text between `<!-- base:… -->` markers in this file is a copy of a section of
[agent-skills `base/`](https://github.com/ghostaff-ai/agent-skills/tree/main/base).
Change it there, never here: the next sync overwrites a local edit.
<!-- /base:setup -->
