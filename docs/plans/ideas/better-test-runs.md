# Better test runs: what 22 to 28 December taught

**Priority:** medium
**Gate:** Álvaro picks which
**Next:** 1, the one-game trial, before the next grid

Each comes from something that went wrong or slow in `docs/test-log.md`.

1. **A one-game trial of every cell before the grid.** `pnpm probe <grid> --trial`: one game a cell on the real model, then the time the whole grid would take, the share of empty replies and of
   steps with no action, and a stop if either is high. It would have caught, in minutes, the 16 thinking games that the server's context refused (56 tokens short) and that later proved to need most of a day with a quarter of the turns lost.
2. **Every grid carries its floor and its ceiling.** No help, and told everything, on the same rules. "Nothing undoes a wrong note" on Qwen3-8B read differently once the no-note cell showed it cannot find the rule at all (0.25, chance).
   A check in `scripts/probe.ts` can refuse a grid that names neither, unless it says why.
3. **Resume inside a game, or shorter games first.** Low memory cut runs off many times, and each cut loses the games under way: over half of Haiku's 3000 calls. Cheapest step: with a capped paid model, one game at a time, and stop starting games the calls left cannot finish.
4. **A shared queue for the graphics card and memory.** `gpu.lock` covers loading a model, not Blender or memory. Sessions agreed by message, by hand. One command that waits for a given amount of free card and memory, holds both, and says who is waiting, would do.
5. **The analysis scripts in the repo.** The planned comparisons (paired by rule, 95 % interval, who heard the rule, who noted it, made-up notes) were computed by throwaway scripts in `~/.cache/simtmp/`. As `pnpm probe compare <results> <cell> <cell>` they would be tested, and the next session would not rewrite them.
6. **Fewer questions, more rules, new rules to confirm.** Most grids had 8 rules and answered large effects only. What the log says it noticed afterwards (the rule said early to a full room; the note instruction making the teacher say it) deserves one grid each, planned for it.

Questions left open: does time to think, or a stronger open model, let a learner drop a wrong note; does Haiku gain from being shown the answer; why does a teacher who starts in the room not teach the rule.
