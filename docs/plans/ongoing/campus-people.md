# Campus people: a chat that says where it goes, and hits that matter

**Status:** ongoing (Álvaro, 2026-12-21: "yes go ahead", "include all the feedback in the next iteration").
**Next:** Álvaro on a real screen: where the chat label sits above the chat box (bottom-left, `Panel.CHAT_DROP`), and whether hits now draw a reaction; then retire this plan. Steps 1–9 built (#88, #89).

From his run 20261221-121946 (a test): he hit agents dozens of times (Greta, Felix, Tomas, Hugo); the victims felt it
("POWERVARO hit you"), others saw or heard it, and nobody said, noted or did anything about it. The hit is one line in a
long Seen list, nothing physical follows on peaceful, nothing remembers it, and no student has a temperament. He also
could not tell where his chat line was going (he typed Minecraft's `/teammsg`, twice).

## Steps

1. **Where the chat goes, shown above the chat.** A label just above the chat box (bottom-left, by the pack's panel
   technique; the action bar without the pack): "Chat: everyone", "Chat: my team", "Chat: Ana".
2. **Switching with the mouse.** A clickable line in chat, `[Everyone] [My team] [Ana] [Bruno]…` (teammates and people
   near), shown when he joins and on `/chat`, never on a timer.
3. **Shortcuts.** `/chat all|team|<name>` with Tab completion; a line starting `@team` goes to the team once, without
   switching. Colours stay (green team, purple whisper, white everyone).
4. **A hit is felt.** It heads the agent's observation, apart from the Seen list: "Just now: POWERVARO hit you. It
   hurt." with the body's health shown (half a heart lost, peaceful still heals); a witness: "Just now: you saw
   POWERVARO hit Greta."; hearing stays nameless.
5. **A hit is remembered.** Each agent keeps a short memory of each other person (src/agent memory, docs/memory.md):
   "POWERVARO hit me (day 1, lunch)", "I saw POWERVARO hit Tomas (day 3)". It is shown whenever that person is near or
   named, and survives the day. No rule, fine or verdict: what follows is theirs.
6. **Temperaments.** Each student gets one line of temperament in the scenario (confronts, avoids, goes to the teacher,
   lets it go, jokes…), varied across the eight, and the teacher his own; it shapes more than hits.
7. **Fewer wasted notes.** A note that restates the Project line or the timetable is refused with "your Project line
   is shown every turn"; the largest waste left (167 of 236 wasted turns in 20261221-121946).
8. **Only the slash commands that matter.** Typing `/` showed him every vanilla and Paper command a player may run.
   For people in a run, the plugin trims the list the client gets (PlayerCommandSendEvent) to the campus's own: every
   menu action as a slash command with Tab completion of names and rooms (`/pay`, `/shop`, `/give`, `/study`, `/startover`,
   `/project`, `/goto`, `/role`, `/money`, `/eat`), and `/chat`, `/msg`, `/tm`, `/all`, `/hud`, `/help`; the `!` forms
   keep working. Anything hidden that he types is refused as unknown. Agents and the console are untouched.
9. **The check (tests only):** unit tests; a Qwen Minecraft run with a scripted person who hits two students and the
   teacher, in sight of others and out of it. Report: what each victim and witness said, noted or did within a minute,
   whether anyone mentioned it later (memory), whether temperaments differ, wasted turns against 20261221-121946.

## Step 9, 2026-12-21 (test run 20261221-131536, Qwen3-4B, two days, a scripted person "Hitter")

- **Hits:** 4 registered (Carla twice alone in the free afternoon, Tomas twice in a team room); 2 aimed at Greta in
  the canteen at lunch did not register (the script's aim, not the engine). Nobody saw them (Elena stood near Tomas,
  facing away). Both victims got `Just now: Hitter hit you…` heading their next turn and did nothing about it: Carla
  studied, Tomas went on teaching. Neither said, noted or whispered anything about it within a minute.
- **Memory:** shown to Carla on 6 later steps and to Tomas on 16 (Hitter within 16 blocks); no one mentioned the hits
  later. Tomas walked up to Hitter on day 2 to teach him the stone pickaxe, as to any student.
- **Temperaments:** no reaction to compare; Qwen3-4B does not act on them in two days. A stronger model is the test.
- **Wasted turns:** 83 of 689 (12 %), from 236 of 1,359 (17 %) in 20261221-121946; notes 17 % of turns (from 21 %);
  17 notes refused as restating the Project or Timetable line.
- **Kit, live:** as a person the client's command tree is exactly the campus's 16 (from 59), and 59 again after the
  run; `/pay ` and `/chat ` complete nearby names; `/gamemode` is refused as unknown; `/chat` shows the clickable line;
  the action-bar label and the engine's notices alternate as designed (without the pack). `tests/kit.e2e.test.ts`
  passes, 14 of 14, since the kit puts the book in the first hotbar slot even when a person picked up seeds before
  the run began (a real bug: the book went to a later slot); the PartialReadError at join is Mineflayer misreading
  Paper's recipe list, harmless.
