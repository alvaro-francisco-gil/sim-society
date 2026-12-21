# Campus people: a chat that says where it goes, and hits that matter

**Status:** ongoing (Álvaro, 2026-12-21: "yes go ahead", "include all the feedback in the next iteration").
**Next:** step 9, the live check (steps 1–8 built in the PR "campus people"). Runs beside `campus-grounds` (gathering, quest restart, blackboard), which edits the same kit files.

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
