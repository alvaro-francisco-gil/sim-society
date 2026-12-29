---
name: research
description: Use when Álvaro says to research, to keep researching, or to spend spare Claude use on sim-society with no task named (/research, /research keep going). One unattended session of the research factory - it draws what to work on, builds one tool an experiment can plug in, shows it working and reports.
---

# /research: one session of the research factory

The method is agent-research's `building-research-tools` skill: load it and follow it. If it is not in your skill list,
the plugin is not installed on this machine: `claude plugin install agent-research@agent-research`, and say so in the
report. This page only says where this repo keeps each piece.

| Piece | Here |
|---|---|
| Goals, lines and the dial | `docs/knowledge/goals.md` (only Álvaro changes it) |
| Knowledge, in its reading order | `docs/knowledge/README.md` |
| Toolbox, and what a tool is | `docs/toolbox.md`, checked by `pnpm research:toolbox` |
| Roll | `pnpm research:roll`: the mode, the lines open to you, which of your best three to take |
| Trace | a `Research: <mode> <line>` trailer on the commit that lands the tool (`-` for no line) |
| Where a demonstration is written up | `docs/test-log.md`, at the end |
| Where a failed wild card leaves its three lines | `docs/plans/ideas/` |
| Spend check, before each further round | `pnpm research:pace`: exit 1 means stop |

## What a session may do here

`AGENTS.md` decides: its "Hard stops" and the two columns under "Research". In short: tests only, no experiment record
and no finding; a model on this machine's GPU under `gpu.lock`, or Claude Haiku when the spare-use check lets the run
start, capped, each number naming the model; the judge untouched. A tool within the toolbox's definition needs no plan
and no yes; you merge its pull request yourself once CI is green.

## The cheapest place first

Build and demonstrate in the text twin with the scripted backend, then a model; Minecraft only when the tool is about
the body or the land, and then under `server.lock`. `pnpm gpu:status` before anything that needs the GPU or the server:
other sessions share them, and a session that finds them taken works on something that needs neither.

## Keep going

`/research keep going`: after each round, `pnpm research:pace`. Go on only on exit 0; stop after two rounds in a row
that merged nothing. One line per round in your final report.

## The report

Plain words, for someone who does not read code: what was rolled, the three candidates and the one drawn, what was
built and which question of the goals it serves, what the demonstration showed (with the model's name), what you would
do next, and what is Álvaro's to decide. No finding is claimed.
