# Campus wayfinding: knowing where to go, and getting there on time

**Priority:** high (Álvaro, 2026-12-20)
**Gate:** none
**Next:** Álvaro tries steps 1–8 on the campus. Step 8 is built (routes guide every walk to a room, no corner-cutting step; `pnpm sim arrivals <run>`); live 2026-12-20, Qwen walking with the presentation day, 3 days: classroom 1 27/27, hall 27/27, library 27/27, canteen 22/27 (7 and 6 of 9 at two lunches: agents talking just outside it and leaving early for the hall, no walk to it failed). Before step 8: 24, 23, 15 and 13 of 27. Left: a person can still climb onto the stair counter on floor 2 (schematic x 54 z 13) and get stuck; the canteen's misses are the agents' choices, not the walking.

**Goal.** A person and the agents on the campus know where things are and reach each period's room on time,
while the walk between rooms stays part of daily life. Álvaro tried the student kit on 2026-12-20: "as a human i
was not able to arrive to the proper places on time". The agents were late too. Run
20261220-111842-campus-life-openai-s0-c1c5 (Qwen, Paper, 3 days, a test, not an experiment) shows how many of
the 9 agents reached each room: classroom-1 23/27, canteen 22/27, hall 17/27, library 10/27. Periods start the
moment the last one ends, with no time to move.

Álvaro's picks, 2026-12-20 ("go"):
- What changes and what he needs now is on screen, not in an item: "i dont want to use an object to check my money".
- Teleport only as a setting that applies to everyone, never for humans alone.
- A presentation day, as a university has one.

## Steps

1. **The screen.** Right side (the sidebar): the person's profile, with coins, role and where they are now.
   Left side: the day's schedule, with each period and its room, the current period highlighted, and the
   countdown to the next. A server resource pack draws the left panel, using the font trick big servers use; the
   plugin serves the pack, and the client asks once to accept it. `/hud` and a button in the book hide or show
   the overlay. The book keeps only actions: pay, shop, where is…, help. Short replies ("Paid Tomas 3") go to
   the action bar; chat stays for people talking.
2. **The passing bell.** A scenario setting `passing` (seconds, campus-life 25). Before a period ends, a bell
   and a title announce the next one ("Next: Library in 0:25"). The next room opens, and both rooms stay open
   until the change. Agents get the same announcement in their observation.
3. **The way there.** While the compass is held, a particle trail on the floor shows the path to its target,
   from the same pathfinding the agents' bodies use. Signs at corridor junctions name the way to the daily
   rooms ("← Library, upstairs"), placed with the build and undone with it. Campus-life's daily rooms move
   closer together where the rooms map allows: the canteen is the far one.
4. **Teleport as a setting, off by default.** `travel: "walk" | "teleport"` for everyone in a run: in teleport
   mode, `go_to_room` and the book's "Where is…" move a body to the room's door at once. The campus keeps
   `walk`.
5. **Presentation day.** An optional day 0 (`days.presentation: true` in campus-life). Tomas leads everyone room
   by room along the daily rooms; at each, a title for people and a line for agents name it, with its floor and
   what it is next to ("The library, floor 3, above the hall"). The agents' memory (`docs/memory.md`) keeps the
   tour.
6. **Check.** Unit tests for each setting. A live e2e test of the bell and the trail. A scripted campus day and
   a Qwen campus day with the presentation day: at least 8 of 9 agents in every period's room, against the
   numbers above. Tests only: no record, no finding.
7. **Docs.** `docs/playing-the-features.md` (the screen, `/hud`, the trail, the bell, day 0), and the settings in
   the docs that describe days and institutions.
8. **Routes worked out before the run.** The campus does not change during a run, so the walking routes between
   named rooms, dorms included, are computed once after the build (the same movement rules the bodies use) and
   cached by the build's sha256 in `SIM_HOME`. A body follows the cached route, searching only for the last
   stretch or around another body in its way; the trail uses the same routes. Fixes the stuck agent outside
   dorm 4. Check: Qwen walking, with the presentation day, at least 8 of 9 in every period's room, the hall and
   the library included (Álvaro's pick 2026-12-20: walking, not teleport, on the campus).
9. **What Álvaro asked for while playing, 2026-12-21** (run 20261220-235… with the project). Built in one PR
   (docs/playing-the-features.md, "The kit"); waits for him to try it. His words on step 1's screen: "the left
   details in the schedule should be moved more to the left and up, not that much of a center of the screen",
   "same for my profile, should be top right corner".
   - The schedule panel in the top-left corner and the profile in the top-right one, drawn like the schedule because
     the vanilla sidebar cannot move. `/hud left|right <px>` is remembered per person across runs.
   - Chat coloured by who speaks: teacher gold `[Teacher]`, team green `[Team]`, other students white, whispers to
     you purple, World yellow, refusals red, your own lines gray.
   - The teacher dressed as one (jacket, trousers, shoes; a per-role outfit), shown as gold "Prof. Tomas" to people.
     A real skin needs a download and waits for his pick.
   - Chat without what the screen already shows: no period announcements or briefs, no tour lines, no project page
     each period, a one-line welcome; refusals, "your team is done" and replies he asked for stay. Without the pack,
     the old chat comes back.
   - Talking to one person from the book: right-click a person for Talk / Pay / Give; "Talk to Ana" sends what he
     types as whispers until he stops, walks away or types `/all`; "Talking to: Ana" on the profile.
   - A refused public line is shown to nobody, and the profile shows the period's talk rule ("Talk: teacher only").
     The speech rules themselves stay (his pick a, 2026-12-21); loosening class to whispers between students is
     the next thing to try if they still bother him.
   - The compass out of the book: right-click the compass opens "Where is…", with "Back to my period".
   - Every kit menu packed from the top-left in reading order: My project, Talk to…, Pay, Shop, money and role,
     Help, Hide screen.
   - Fixed already (#73): a person's inventory read slot by slot, so giving pieces and showing the pickaxe work.
