# Watching a run

## After the run: the replay

Every `pnpm sim run` ends by writing `view.html` into the run's folder and printing its address;
`pnpm sim view <run-id>` (or `last`) writes it again for any run. Open it in a browser, no server
needed. It shows:

- a top-down map of the agents over time, with a slider and a play button (1×, 4×, 10×), what each
  one just said beside it, and the grove or zones as dashed boxes. The map frames where the agents
  are: the run is cut into frames by where they stood (a village, then a far line of test pads, are
  two frames, eased between; *frame: the whole run* shows everything at once), with the outer 5% of
  a crowd left at the frame's edge. *Follow* picks one agent (or click its dot, or a line in the log).
  Past 16 agents the map shows agents on one spot as one dot with their count, an orange ring where
  someone just spoke, and names, trails and talk for the followed agent only; hover a dot for names;
- what happened, in order: talk, whispers, notes, actions with their results (failures in red),
  thoughts, world events, and what agents keep (`docs/memory.md`): insights from the memory stream's
  reflections, skills saved, waiting for their test, kept, refused and used, and each life's start and
  save; tick the kinds to show, click a line to jump the map there;
- what each agent keeps, with lives, a memory stream or skills: one row per agent (its life and age,
  whether the run was saved to it, its skills kept, waiting and refused, uses, insights); click a row,
  or follow an agent, for its life, every skill with its steps, verdict and grade (those its life
  brought from earlier runs included), and its insights in order;
- who was near whom: the beacons' contact network (line width = contact records), or the judge's
  co-presence for a run without beacons; past 16 agents names show on hover (which also lights that
  agent's links) and for the followed agent;
- the judge's numbers;
- how the population developed (below).

Everything comes from the run's own files (`events.jsonl`, `manifest.json`, `judge.json`,
`beacons.csv`), so a replay of an old run shows what it logged then.

## How a population developed

The replay's section *How the population developed* cuts the run into windows: its days when it has
nights, else about 20 equal spans of a round length (5 s, 30 s, 1 min…). For each window it draws one
small chart per measure, with dashed lines where phases start; hover for values, or open the table
under them:

- activity: agents acting, steps, failed actions;
- conversation and contact: messages, whispers, speakers, pairs who talked (a whisper, or a say the
  other heard; without hearing by distance a say reaches everyone), pairs who were near (within 5
  blocks, the judge's radius for co-presence);
- money, with an economy: the total and its Gini, earned, paid, bought;
- items held: the total and its Gini;
- knowledge: tests laid, their mean score (the judge's `scoreTest`) and exact ones; in a diffusion
  run, how many the rule had reached;
- each numeric probe's mean (mood and the rest), refusals by rule.

Under them, one per-agent measure (money, items, test score, reached, a probe, steps…) as a line per
agent, coloured up to 8 agents; with more, every agent in grey, their mean, and one agent you pick.
*Show* averages agents by group instead: their role (an institution) or a population trait. Last,
the two networks of a window (who talked, who was near), with a slider over the windows.

This is analysis (`src/analysis/development.ts`), not the judge: no experiment reports these numbers
until a judge version takes them in. `analysis.json` keeps the population-level part as
`development`.

## How an act spreads

    pnpm sim spread cook haiku-two-d few-2-teach-1     # an act, then villages (or run ids)

For each person, the first time they did it (`cook`, `plant`, `store`, `give`), how often before that they had seen another do it and
been told of it, and by whom. An act of your own is an entry in `ACTS` (`src/analysis/spread.ts`): what counts as doing it, how the
world shows it to others, and the words that speak of it.

In a small village everyone has soon seen everything, so having seen it first says little. Each first time is therefore set against the
others **still waiting at that moment**: of them, what share had seen it less often than the one who began? 50 % by chance; more is a sign of
copying. Given several villages it pools them, and counts once what copies lived before they parted.

- **A sign, never a proof.** Whoever lives beside the furnace both sees more cooking and cooks sooner.
- **It cries copying a little too often**: in made-up villages where people begin by themselves, p was under 0.05 in 7 to 9 % of 400 tries, as one who acts
  has just looked around. In villages that copy it saw it in 92 % of tries with three villages and in all with seven.
- Being told is any message with the words heard by them, whatever it says of the act. A `p` near 1 is the opposite: those who began had met it less.
- Runs with real people in them are refused.

## Whether an act lasts

    pnpm sim habit cook haiku-two-d few-2-teach-1      # an act, then villages (or run ids)

Who did it (`cook`, `plant`, `store`, `give`) on each day, and whether doing it one day makes the next likelier. What is done more the day after doing it
is not yet a habit: some people simply do it more, and some days ask it of everyone. So the days done straight after another are counted against the
same days **shuffled, with each person's total and each day's total left as they were**; more than those is a sign of habit. The days that copies of a village share are read
once, in the first one named. Code: `src/analysis/habit.ts`; tests: `tests/habit.test.ts`.

- **How sure**: in made-up villages of eight people and ten days where people and days only differ, p was under 0.05 in 2 to 6 % of 400 tries. Where doing it
  yesterday made today 75 % likely, against some 30 %, it saw it in 75 % of tries with one village and in 99 % with three; with three of five days, in 53 %.
- A need that lasts some days for one person alone (a store of meat of their own) looks like a habit. A weak habit in few days is missed.
- Runs with real people in them are refused.

## Who is followed

    pnpm sim lead give haiku-two-d few-2-teach-3       # an act, then villages (or run ids)

Whose doing (`cook`, `plant`, `store`, `give`) makes others do it. For each person: of the others who saw them do it, how many times they did it
themselves in the three minutes after, and in the three minutes before. Then the village as a whole: does following lean to some people more than chance would have it?
Code: `src/analysis/lead.ts`; tests: `tests/lead.test.ts`.

- **Why before as well**: counting only after makes a leader of whoever is most in sight (in made-up villages it named such a person in 51 % of tries with seven days).
  Being in sight raises before and after alike.
- **Why against the village's own share**: one who sees another at the chest is often there for having just used it, so before outweighs after for all.
- **Read the village's `p` first.** With eight people, one of them has a `p` under 0.05 in about a third of villages with no leader. A person's own `p` counts when that person was named
  beforehand, such as a teacher placed there.
- **How sure**: with nobody followed the village's `p` was under 0.05 in 5 to 6 % of 300 tries, also with one person most in sight or everyone at one chest. With one person whose act others
  took up 40 % more often, that person's `p` was under 0.05 in 70 to 79 % of tries over seven days and in 91 to 96 % over fifteen; the village's in 37 to 47 % and 66 to 73 %.
- It sees quick following only, not a habit taken up the next day. Copies' shared days are read once, and runs with real people in them are refused.

## On whom an act rests

    pnpm sim keepers store haiku-two-b haiku-3         # an act, then villages (or run ids)

After the truck factor of software teams: the fewest people who make up half of the days an act (`cook`, `plant`, `store`, `give`) was done. Few means that the village loses it if they leave or die, and, over
several acts, that people have taken up trades. It is set against the same days with the work of each falling to anyone who was there. Code: `src/analysis/keepers.ts`; tests: `tests/keepers.test.ts`.

- **How sure**: where each day's work falls to anyone, p was under 0.05 in 2 to 3 % of 400 made-up villages. Where two of eight did it on most days and the rest seldom, in 38 % with three days, 95 % with
  seven and all with fifteen.
- It counts days, not how much was done in one. Why it rests on them (skill, place, temperament, habit) it does not say: `habit` and `lead` look at two of these.
- The days copies of a village share are read once, and runs with real people in them are refused.

## Who is echoed

    pnpm sim echo haiku-two-d haiku-3                  # villages (or run ids)

After "Echoes of power" (Danescu-Niculescu-Mizil and others, 2012): people slip into the small words (the, but, we) of whom they answer, more so when that person has power over them. An answer is what someone
says on the turn in which they heard another. Of the small words heard, how many more come back than that person uses in their other answers? Then, do they come back more in answers to some people than to others?
Code: `src/analysis/echo.ts`; tests: `tests/echo.test.ts`.

- **Chance** pairs each answer with another message the same person answered that day, which keeps their way of speaking and the day's talk. Words in a run of four taken over from the message are left out, as quoting.
- **Read the village's `leaning` first.** With eight people, one of them has a `p` under 0.05 in a third or more of villages where nobody is echoed more. A person's own `p` counts when they were named beforehand.
- **How sure**, in 200 made-up villages of eight each: with no echo, `p` under 0.05 in 4 to 8 %, also when one person talks more and is answered more. Where one small word in twenty is taken over it is found in
  about 30 % with 100 answers, 73 % with 300 and 98 % with 800. Where one person is echoed three times as much as the rest, the lean is found in 7, 21 and 64 %, and by that person's own `p` in 19, 56 and 96 %.
- It cannot tell taking up someone's words from two people speaking of the same moment, which brings small words of its own. All the minds of a village are one model, which narrows how differently they speak.
- Copies' shared days are read once, and runs with real people in them are refused.

## Every run at once: the dashboard

`pnpm sim runs` writes `index.html` in the runs folder (`~/.cache/sim-society/runs/`) and prints
its address. One row per run, newest first, with its headline numbers; click a column to sort,
type in the box to filter, tick "hide e2e tests" to see only scenario runs. A run's id opens its
replay.

Its *Series* panel sets runs side by side: tick them in the ✓ column, or pick a scenario (or, once
runs have lives, a lives id) in the filters. It draws a measure at the end of each run, oldest first,
for the population or for one agent by name, and each run's curve over its own time (by day when every
run has days, else by share of the run). `pnpm sim runs <scenario | lives id | run id>...` writes the
page and prints its address with those runs already chosen.

## During the run: a spectator

The server is Minecraft 1.21.1 (Paper) on `127.0.0.1:25565`, offline mode, so a Minecraft Java
Edition client on this machine can join it (Multiplayer → Direct Connection → `localhost`).
You can join at any time: placement moves only the agents (they carry a tag), never you. Make
yourself invisible to them:

    docker exec sim-society-mc rcon-cli "gamemode spectator <your name>"

In spectator mode you fly through walls and can watch any agent; to see through an agent's eyes:

    docker exec sim-society-mc rcon-cli "spectate <agent> <your name>"
Agents do not see a spectator: it is left out of the players they observe and of the *Seen* line.

## Joining a run as a player

A person can live in a run instead of watching it: they are placed with the agents, the agents see
and hear them, and the log records them like an agent, marked `human: true`, so the judge grades
them too. Put their Minecraft name in the scenario:

    "humans": ["YourName"]

Then:

1. Open Minecraft Java Edition **1.21.1** on this machine (the server is offline mode on
   localhost, so any name works and no other machine can join).
2. Start the run (`pnpm sim run <scenario.json>`). It prints
   `waiting for YourName to join localhost:25565` and waits up to `humanJoinSeconds` (300 s).
3. Multiplayer → Direct Connection → `localhost` → Join Server, with the name in the scenario.
4. The run moves you to the agents, clears your inventory and puts you in survival. From there,
   play: talk in chat (`T`), whisper to an agent with `/msg <agent> <text>`, pick things up.

What is recorded about you: where you are and look every 2 s (while an agent can see you), what
you say and whisper to agents, what you pick up, your health, food and inventory. Not recorded:
whispers to another person, or items you give by dropping them. Not with `--world` (a staged
snapshot places agents only) or `--setting text`.

Under an economy or an institution, you have a balance, pay and buy, hold a role and are held to the
speech rules, zones and timetable as the agents are: docs/playing-the-features.md.

To get commands in game (`/gamemode`, `/tp`), make yourself an operator once:

    docker exec sim-society-mc rcon-cli "op YourName"

**Not built: a 3D view in the browser.** prismarine-viewer (MIT) supports 1.21.1, but its
viewer needs the native `canvas` package even in browser mode, and its install is about 900 MB
(textures for every Minecraft version). Not worth it while a client can spectate.

## Recording

The log always records every interaction: what each agent saw, said, thought and did, with times. Videos that tell an
experiment are drawn from it, so a text run needs nothing more: `docs/videos.md`. To see a Minecraft run itself as a film
afterwards, set `record` in its scenario (or `--set record=true`), then `pnpm film <run-id>`: `docs/videos.md`, "Footage".
