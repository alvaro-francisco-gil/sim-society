# Learning games: people and agents play together, and each is tested alone

**Priority:** medium
**Gate:** Álvaro picks the first game and says go; people's data needs his decision first
**Next:** Álvaro tries the detective puzzle by hand, to feel whether it is fun

From a talk with Álvaro, 2026-12-28. His idea: "create a server to play minigames with ais so we can gather data", with games
"also enjoyable for the players", on education and learning. Nothing here is approved.

**The question.** Which rules of a game make people teach each other, and what can each player still do alone afterwards?

## The first game: the bomb with a secret rule (Álvaro: "i like the bomb idea")

Keep Talking and Nobody Explodes, crossed with the battery's `detective` (`src/battery/alone.ts`). One player sees the bomb and
tries colours; the other sees the clues, not the bomb; the clock runs. The rule is new every game, so no answer can be looked up. At
the end each defuses one alone: did both understand, or did one follow orders?

Other games the battery already holds: secret market (`market`), impostor builders (`liar`: the impostor learns by watching),
broken telephone (`night-shift`, `turnover`), blind architect (`architect`), keep or give (`bridge`).

## What makes people teach in games people already play

1. **I cannot win unless you understand:** Keep Talking, Hanabi.
2. **Finding out a secret is the fun:** Eleusis (1956), Zendo, El Impostor.
3. **We each know something else, so we trade:** Eco.
4. **Teaching makes me someone:** EVE University, Journey.

In the first three, teaching is part of playing; no good game says "now teach". Álvaro learnt his games from videos, to make progress,
and recalls none that invited him to explain. So: get the player stuck, with a friend holding what they need.

## Proposed, not decided

- **A web page of our own, not Minecraft,** for 5 to 10 minute games: a link on a phone, no account, rules quick to change, no skill at
  Minecraft mixed into the measure. Minecraft stays for the campus. Rules live apart from the screen, as in `src/battery/`.
- **Order:** agents only; then one evening with a few adult friends, nothing saved, asking "again?"; a second game only if they want one.
  Later: real content in place of colours, a test days after, the academy, classrooms.
- **Players always know there are agents.**
- **People's data:** today's rule is none (`docs/knowledge/README.md`). Saving moves or chat needs Álvaro's decision, consent and nicknames;
  children also need their parents and an ethics process.
- **The academy stays the research direction;** the games would find which rules are worth testing there.

## Who is near (searched 2026-12-28, mostly summaries, so a first map)

- **Crowded:** agents in Mafia, Among Us, Avalon, scored on how well they play ([AmongAgents](https://arxiv.org/abs/2407.16521),
  [AvalonBench](https://arxiv.org/abs/2310.05036)); one student with one agent ([teachable agent](https://dl.acm.org/doi/10.1145/3706598.3713644)).
- **Nearest:** people learning from each other in Minecraft, no agents seen ([Nature Communications 2025](https://doaj.org/article/d22766621650479298a089855993f2c6));
  mixed groups agreeing on words ([2609.02122](https://arxiv.org/abs/2609.02122)); a platform where people and agents chat and trade
  ([2509.18008](https://arxiv.org/abs/2509.18008)); agent study companions in classrooms ([OnlineMate](https://arxiv.org/abs/2509.14803)).
- **Not found:** mixed groups, the game's rules varied, and each person then tested alone. Read the nearest four before claiming it.

## Risks

- It is not fun: Minecraft already is, ours has to earn it.
- Players learn the game and nothing they can use elsewhere: hence the test alone, on something new.
- The agents are slow or dull: Qwen3-8B found no rule in four games of `detective`.
