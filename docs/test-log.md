# Test log

What was tried on this machine's GPU, and what it showed. Tests, not experiments: no pre-registration, no ledger row,
no finding (AGENTS.md, "Hard stops"). Each entry says the model, the settings, how many rules (seeds) and learners, the
numbers with a 95 % interval over rules, and the saved table under `~/.cache/sim-society/probes/`. Oldest first; add at the end.
The grids are `probes/<name>.json`.

## What the tests say so far (2026-12-28)

One rule family (level 2 unless said), the text twin, small open models. Leads to test properly, not findings.

- **The model matters most.** Same 16 rules, a plain two-minute lesson: Qwen3-4B 0.65, Qwen3-8B 0.96. Untaught, Qwen3-8B scores 0.25 on them: chance.
- **On Qwen3-4B the loss is in what learners write down**, not in what the teacher says: the exact rule in the notebook
  scores 0.97, a lesson 0.52 to 0.65. The usual slip turns "repeat A, B, C; the last is D" into a cycle of four.
- **A teacher told to have learners say the rule back, and to correct them, beat the plain teacher on four sets of new rules** (+0.31, +0.19, +0.17,
  +0.23, and +0.24 on the last set with the test hidden). On Qwen3-8B there is no room left to see it.
- **With the test hidden from the teacher, three helps are level on Qwen3-4B** (16 rules): say-it-back 0.84, saying the rule word for word first 0.85, 1000 tokens to
  think 0.83, plain 0.60. Told the test pad's length, the thinking teacher scored 0.94, and in 9 of 16 lessons dictated the answer. Hide the test (`unannounced`).
  Learners that think gain less; teaching one learner at a time gains nothing (12 rules).
- **Telling the teacher to have students say the rule back shows no visible effect on a campus day** (Qwen3-4B, 6 rules): most who hear the rule do not gain.
- **On the campus** (Qwen3-4B, one day) taught students end about 0.09 above untaught ones; needing teammates or not made
  no visible difference, and 69 of the 71 who heard the rule heard it first from the teacher.
- **On Qwen3-4B talk fills in a part of the rule a learner was never given** (12 rules, no teacher): groups holding a part each end where groups
  that all read the whole rule and talked end (0.83 and 0.82); without talk, split readers stay at 0.50.
- **On the campus with Qwen3-8B, what varies most is whether the teacher teaches the rule at all** (12 runs; seen after the fact in six, again in the next six):
  0.81 in the 7 where it did, 0.32 in the 5 where it did not. Needing teammates or not made no visible difference (+0.33 and +0.35).
- **What seems to matter in a class is that the rule is said early, to a full room** (campus, Qwen3-8B; read after the fact). In 7 of 24 games the teacher began from its dorm and mostly nobody heard it: gain 0.11 against 0.67.
  But starting the teacher in the room does not mend it (`institution.convene`, 8 rules; gain 0.12 against 0.58 when it walks): it spends the lesson on the pickaxe and says the rule late or never.
  With everyone there, telling students to note the rule once heard brings the 8B from 0.27 to 0.60, up on 8 of 8 rules, no better than walking; on Qwen3-4B no clear difference.
  In an earlier Qwen3-4B campus test (write-it-down, 16 games) the teacher never went to class first, so its low scores say little about notes. Read who heard the rule before reading any campus gain.
- **Ask for a note only once the rule has been heard** (8B, 8 rules): asked from the start, a third of students write a made-up rule; asked to wait, 5 %. It did not raise the gain.
- **In a chain of pupils, saying it back needs a note beside it** (8B, 16 rules, six hand-overs): last link, nothing asked 0.78, says it back 0.56, notes it 0.78, both 0.90. Both minus nothing is slight (+0.12 [0.01, 0.25]). On Qwen3-4B none of the four differ visibly (0.40 to 0.54).
- **A wrong rule in the notebook stays, on Qwen3-8B.** Told every slot was wrong, shown the right pad, or made to rewrite the notebook: 0 of 192 learners laid the right pad, 81 to 94 % laid the wrong rule whole.
  Claude Haiku mostly drops such a rule (4 games, 3 rules): 5 of 12 learners exact, 2 of 12 the wrong rule whole; Qwen3-8B on the same games 0 and 12. But with no note at all Qwen3-8B does not work the rule out from its tries either (0.25, chance; 8 rules),
  so the note turns guesses into a steady wrong answer; it is not what stops the model learning. Whether thinking changes that is not known: too slow to test on this card.
- **Did not hold**: a short lesson beating a long one (12 rules: 0.80 against 0.52; 16 new ones: no difference). Practice
  and talk after a lesson looked good only until the short lesson alone was run beside them.
- **For the next grid**: run the control in the same grid, and repeat on new rules before calling a gap a lead.
  Level 3 measures nothing yet: with the rule in view Qwen3-4B scores 0.60 and Qwen3-8B 0.41.

## 2026-12-09, written up 2026-12-22 from the saved probes: can an agent teach a level-3 rule to three others?

teach-skill-v2, dialogue, text twin, teach.seed 0 to 5 (six rules), one run a rule, three learners a run. Chance 0.25.

| Model | Strict post-test per rule | Mean |
|---|---|---|
| Qwen3-4B AWQ | 0.22 0.07 0.81 0.18 0.56 0.15 | 0.33 |
| Qwen3-8B AWQ | 0.37 0.37 0.85 0.37 0.18 0.22 | 0.39 |
| Llama 3.1 8B AWQ | 0.41 0.22 0.26 0.44 0.11 0.48 | 0.32 |

- An 8B model did not pass the check (0.8) either. This was never written down.
- Rules differ far more than models do. `probes/model-check.json` varies the run seed but keeps one rule, so its
  "two seeds" are one rule sampled twice.
- Three lessons read by eye. Qwen3-4B, rule 1: the teacher said the end block goes last and is also reversed; all
  three wrote that down. Qwen3-8B, rule 1: the teacher said the rule right, then worked an example with two colours
  swapped; two of three laid exactly that example. Qwen3-4B, rule 2: the rule said word for word, two of three exact.
  So part of the loss is the teacher's, copied faithfully.

## 22 Dec, Qwen3-4B, how well it applies a rule it is told (course-ceiling, stopped before the thinking cells ended)
Test only, rule in the prompt, 12 rules, 3 learners each. L1 0.99, L2 0.99, L3 0.70 (per rule 0.22 to 1.00). L2 with thinking: 6 rules, all 1.00.
Before it, `told` at L3 after a 120 s talk lesson: 11 rules, mean 0.42 (course-where-lost, stopped at 11 runs). So at L3 the test caps what a lesson can show; the grids move to L2.
Thinking is slow (about 10 min a run): each run's agents take turns, so speed comes from more runs at once.

## 22 Dec, Qwen3-4B, where a level-2 rule is lost (course-where-lost-l2; probes/2026-12-22T03-40-44-369Z.json)
12 rules, 36 learners a cell; strict score [95 % over runs], exact pads. Chance 0.25.
told 0.95 [0.91, 0.99] 0.83 | keep (exact rule put in the notebook) 0.97 [0.95, 0.99] 0.78 | script 0.77 [0.65, 0.87] 0.42 | manual 0.73 [0.64, 0.83] 0.50 | talk 0.52 [0.39, 0.66] 0.25 | talk-recap 0.52 [0.39, 0.67] 0.25 | none 0.25 [0.17, 0.33] 0.
The teacher said both parts right in 12 of 12 lessons, so at this level the loss is in what learners write. Read by eye: "repeat A, B, C, and end with D" becomes a cycle of four. Hearing the exact rule again 30 s before the end changed nothing.
Among learners of `talk` whose notes the tracer calls right: 24, mean 0.63; the other 12: 0.30.

## 22 Dec, Qwen3-4B, notes, saying it back, practice, peers at level 2 (course-notes-order-l2; probes/2026-12-22T04-50-42-241Z.json)
Same 12 rules, 36 learners a cell, 120 s of learning in all. `talk` (120 s) was 0.52 [0.39, 0.66].
say-it-back 0.83 [0.67, 0.95] exact 0.64 | lesson 60 s then peers 60 s 0.82 [0.71, 0.92] 0.61 | practice then lesson 0.76 [0.64, 0.86] 0.58 | lesson then practice 0.73 [0.61, 0.85] 0.50 | worked-note 0.56 [0.49, 0.64] | word-for-word 0.53 [0.39, 0.68] | practice alone (told which slots were wrong) 0.25 [0.16, 0.33].
Gap in the design: the cells with 60 s lessons have no 60 s lesson alone beside them, so a shorter lesson could itself be the gain. course-after-lesson-l2 adds it.
Practice alone teaches nothing, so course-feedback-l2 (practice with no lesson) was dropped after 28 of 60 runs: other 0.23, again 0.25 (12 rules each), count 0.14 (4 rules). Feedback kinds are now compared after a lesson.
Stopped by low memory around 05:00 to 06:27; nothing finished was lost.

## 22 Dec, Qwen3-4B, what follows a 60 s lesson (course-after-lesson-l2; probes/2026-12-22T06-40-18-144Z.json)
Same 12 rules, 36 learners a cell. The 60 s lesson alone: 0.80 [0.69, 0.90]. Then rest 0.77, practice with "try again" 0.79, a comment on another's pad 0.78, how many right 0.79, the right answer 0.76. Say-it-back 60 s 0.81, then peers 0.86 [0.79, 0.93].
So nothing added after the lesson shows a gain, and the gains read earlier for practice and peers were the shorter lesson's.
Limit: runs with the same seed and the same first step can share the same lesson, so these cells are not independent repeats of "60 s". The length is repeated on 16 new rules (course-lesson-length-l2).
Teacher's wording: in `talk` (120 s) runs where it says the whole clause ("over and over, up to the last slot") average 0.66 (5 rules), the rest 0.42 (7); say-it-back teachers nearly always say it whole (10 of 12, 12 of 12, 12 of 12). A pattern search written after seeing the runs: a lead, not a result.

## 22 Dec, Qwen3-4B, how long the lesson lasts, on 16 new rules (course-lesson-length-l2; probes/2026-12-22T07-13-01-565Z.json)
48 learners a cell. 30 s 0.63 [0.51, 0.75] | 60 s 0.71 [0.59, 0.81] | 120 s 0.65 [0.54, 0.76] | 240 s 0.72 [0.61, 0.82] | say-it-back 120 s 0.84 [0.78, 0.89].
Rule by rule: 60 s minus 120 s +0.06 [-0.07, 0.18]. The first 12 rules' gap (0.80 against 0.52) did not repeat: no effect of length shown.
Say-it-back minus the plain 120 s lesson: +0.19 [0.09, 0.28], higher on 11 rules, lower on 3, same on 2. Second time it holds (0.83 against 0.52 on the first 12). Next: which part of that instruction does it (course-teacher-habit-l2, rules 28 to 43).

## 22 Dec, Qwen3-4B, one-day campus with exams (campus-exam; probes/2026-12-22T09-43-04-527Z.json)
6 rules (0, 1, 3, 4, 5, 6), one run a rule and set-up, 8 students a run, level 2, chance 0.25. Mean of runs, before to after: split 0.30 to 0.39, whole 0.30 to 0.37, nobody taught 0.30 to 0.29.
Taught campuses end about 0.09 above the untaught one; split and whole do not differ to speak of. Six runs a set-up. About 2.5 h for 18 runs, nine at a time.
Where it is lost on the taught campuses (split and whole, 96 students): 25 never had the rule named to them, gain 0.01; 29 heard it and never wrote it whole, gain 0.00; 42 wrote it whole (all colours), gain 0.19, 8 of them an exact pad. First source: the teacher for 69 of 71, another student for 2. Hearing is counted by the exam analysis (a message naming two or more of the rule's colours); writing by a word search made after the runs.

## 22 Dec, Qwen3-4B, which habit of the teacher helps (course-teacher-habit-l2; probes/2026-12-22T10-17-55-191Z.json)
16 new rules (28 to 43), 48 learners a cell, 120 s lessons. plain 0.64 [0.54, 0.75] | says it whole, word for word 0.75 [0.63, 0.87] | asks each to say it back 0.75 [0.65, 0.85] | corrects 0.66 [0.57, 0.75] | asks and corrects 0.81 [0.71, 0.90].
Rule by rule against plain: whole +0.11 [-0.05, 0.28], asks +0.11 [-0.06, 0.27], corrects +0.02 [-0.15, 0.18], asks and corrects +0.17 [-0.00, 0.32].
Asks-and-corrects has beaten plain in all three sets (44 rules: +0.31, +0.19, +0.17), its interval touching zero in this one. No single part is separated from none.
What teachers did (word search): the whole clause was said in 7 of 16 plain runs, 14 whole, 14 asks, 7 corrects, 16 asks-and-corrects; the teacher asked for it back 1.5 times a run and learners said it back 1.4 times.

## 22 Dec, Qwen3-8B, rule given (course-8b, stopped by low memory at about 11:42; no saved table, the lines are in night/old/course-8b-part1.out)
16 rules (12 to 27), 3 learners each. told L2 0.98 | keep L2 0.97 | told L3 0.41 (per rule 0.07 to 0.63). Qwen3-4B's told L3 was 0.70 on other rules (0 to 11), so the two are not yet comparable. The lesson cells run again in smaller grids.

## 22 Dec, Qwen3-8B, lessons at level 2 (course-8b-lessons; probes/2026-12-22T11-47-53-293Z.json)
16 rules (12 to 27), 48 learners a cell, 120 s. Plain lesson 0.96 [0.92, 1.00], exact 0.94 | asks-and-corrects 1.00 [0.99, 1.00], exact 0.96.
Same rules, Qwen3-4B: 0.65 and 0.84. Rule by rule, 8B minus 4B: plain +0.31 [0.20, 0.44] (higher on 15, lower on 0); asks-and-corrects +0.16 [0.10, 0.22].
On 8B, asks-and-corrects minus plain is +0.03 [-0.00, 0.07]: almost no room above the plain lesson, so the habit can not be tested at this level on 8B.
The 9 Dec comparison of the two models (0.33 and 0.39) was at level 3, where even a rule in view is badly followed.

## 22 Dec, Qwen3-4B, level-3 rule in view, the rules Qwen3-8B had (course-ceiling-l3-more; probes/2026-12-22T11-53-56-443Z.json)
16 rules (12 to 27): 0.60 [0.45, 0.75], exact 0.27. Qwen3-8B on the same rules: 0.41. Neither follows a level-3 rule well even when it is in the prompt, so level 3 does not measure a lesson on either.

## 22 Dec, the campus with exams on Qwen3-8B (campus-exam-8b-a)
Stopped by low memory a minute or so after it began (12:55). No result yet.

## 22 Dec, Qwen3-8B, nobody taught, level 2 (course-8b-rest; no saved table, scores from the runs of 14:10 to 14:20 UTC)
16 rules (12 to 27), no lesson: 0.25 [0.18, 0.33], which is chance. The plain lesson's 0.96 on the same rules comes from the lesson.
The other half of the grid (a 120 s lesson at level 3) was stopped by low memory at 15:25 with none of its runs finished. Not to be
rerun first: level 3 does not measure a lesson on this model (0.41 with the rule in view).

## 22 Dec, exams in Minecraft (tests/exam.e2e.test.ts on the research server, four runs; then one campus day)
Run 1 failed: a student back from the pad was "not seen" with its things, because the check trusted the body's own, late view of its inventory. Run 2 was cut off by its own time limit, no result. Run 3 passed 1 of 3: two waits were cut at the end of a phase and counted as failures, and a long server reply was truncated. Run 4, after those fixes: 3 of 3.
Then campus-life, scripted, one day, exam of rule 3 for 30 s before and after (run 20261222-180247-campus-life-scripted-s0-b11d): 11 min, eight students each alone on a pad at y 280, 16 of 16 pads recorded and scored, the wool gone from everyone afterwards, the pads gone from the world. Scripted agents lay at random, so the scores say nothing.
As the campus was being taken down after the run was written, four clients printed "client timed out": the commands that take it down hold the process for about 40 s.

## 22 Dec, Claude Haiku as teacher and students (the model check's cells, one or two rules each; probes/2026-12-22T17-54-10-892Z.json and -917Z.json)
teach-skill-v2, text twin, tests of 30 s, three students a run. A test of the exercise, not a result: Claude ignores seed and temperature.
told L3 1.00 on rules 0 and 1 (rule 0 also 0.33 before being told) | taught L3 1.00 on rules 0 and 1 | taught L2 1.00 on rules 0 and 1; every pad exact. 135, 87, 174, 163, 172 and 187 calls. told L2 was not run: nothing is left to learn from it.
**The taught scores do not show the rule was learned.** The teacher knows what pad the test will use, and in every lesson it said the nine-slot answer out loud slot by slot; the students could copy it.

## 22 Dec, Claude Haiku, tests the teacher is not told of (the "unannounced" cell of probes/course-unannounced.json; probes/2026-12-22T18-09-19-077Z.json)
Level 3, rules 0 and 1, a 120 s lesson, then 8 slots on sand and 7 on stone. 127 and 143 calls.
sand-8: 1.00, 6 of 6 exact, and no lesson gave an 8-slot sand answer. stone-7: rule 0 0.33, rule 1 1.00.
The 7-slot stone answer was dictated in rule 0's lesson (as an example on "a normal pad"), so its one exact stone pad may be a copy; in rule 1's nobody said either, though one learner worked the 7-slot one out in its own notes.
Rule 0's two misses are empty pads: its teacher had said it did not know the rule for stone and that nobody should guess ("I only know the rules for normal ground and sand"). The rule covers every ground that is not sand; the teacher's own instructions name only sand.

## 22 Dec, stopped by low memory at 19:17 (campus-lean-base; Claude teaching Qwen3-4B; Qwen3-4B on the unannounced tests)
Another project's test run took the memory. All three had run two to four minutes and none of their runs had finished, so there is no score. 11 Claude calls were spent.

## 22 Dec, Claude Haiku teaches Qwen3-4B, against Qwen3-4B teaching itself (tests the teacher is not told of)
probes/course-unannounced.json's "unannounced" cell, rules 0 and 1, three learners a run; sand-8 / stone-7, strict (chance 0.25).
Level 3: Claude teaches 0.31 / 0.36, none of 12 pads exact (runs 20261222-181957-course-text-openai-s0-60af and -s1-b822) | Qwen teaches 0.17 / 0.45, none exact (probes/2026-12-22T18-39-59-802Z.json).
Level 2: Claude teaches 0.67 / 0.72, 5 of 12 exact (20261222-182810-…-s0-a9a0 and -s1-3adc) | Qwen teaches, same two rules, 0.48 / 0.55 (…182108-…-s0-56b1 and -s1-18ff; a third rule, seed 2, gave 1.00 / 0.62).
At level 3 a stronger teacher changed nothing that two rules can show: the learner is what fails. In rule 1's run Ana had the whole rule in her notes, right, and laid the sand pad at 0.38.
45 Claude calls for the four lessons, 1,244 of the 1,500 allowed in all; stopped there. The rest of the Qwen grid (seeds 3 to 7 at level 2, 2 to 7 at level 3) was stopped by me to leave the GPU to the campus grid.

## 22 Dec, campus-life, one day, where the wasted turns go (campus-lean-base; Qwen3-4B, text twin; probes/2026-12-22T18-13-11-858Z.json)
Seeds 0 to 3, `days.count=1`, no presentation day. Wasted share as counted properly (see the correction below), per seed; quests of 21, class of 9, meals of 9, turns, tokens a call:
base 12.5% (13.1, 11.2, 9.5, 16.1); 11.3, 8.8, 8.5, 742, 3,620 | notes beside 11.1% (10.7, 7.9, 12.1, 13.8); 12.8, 9.0, 8.3, 726, 3,621 | memorySteps 1 20.9% (18.0, 16.1, 21.1, 28.4); 8.3, 8.8, 8.3, 1,407, 2,058.
One day leaves quests room: 7 to 16 of 21, so they can tell settings apart. By the plan's rule both changes are undone: notes beside saves 1.4 points where 1.5 were asked, memorySteps 1 adds 8.4.
With notes beside, 156 of the 323 wasted turns are walks to the room one is in and 118 re-read the shelf; the turns saved on notes went partly there (108 and 46 at the start).

## 22 Dec, campus-life, one day, agents told that a turn changed nothing (campus-lean-told; probes/2026-12-22T19-56-13-079Z.json)
Notes beside plus `mind.wastedTurns=told`, seeds 0 to 3: 7.9% wasted (7.4, 7.6, 7.6, 8.8); quests 13.0, class 9.0, meals 8.0, 717 turns, 3,672 tokens a call. 3.3 points under notes beside alone, on 4 of 4 seeds; 4.6 under the start, on 4 of 4. It has only been tried on top of notes beside.
Walks to the room one is in fell from 156 to 73; shelf reads that taught nothing (118 and 98) and gathering where nothing is near (49 and 55) hardly moved.

## 22 Dec, two mistakes in the two entries above, found by a review the same evening and corrected
1. The score missed a refused collect with a note beside it (10 of them in notes beside, 8 in told): the first count gave 10.8% and 7.6%, and on it notes beside had been kept. The fix makes the score of these settings worse, never better.
2. Tokens a call counted unusable replies as calls without their tokens: 2,823, 2,825, 2,000 and 2,859 were printed for the figures above. Earlier campus tables from `pnpm probe` have the same fault where replies were unusable.
**Unusable replies** are in neither the turns nor the waste, and are many: 553 at the start (432 in seed 3 alone), 389, 80 and 369. 2,780 replies could not be read, every one for the same slip, a quote left after a number (`"z":-60"}`), and a small repair in the reader recovers all of them (src/agent/actions.ts, from here on). Runs before and after that repair are not comparable.

## 22 Dec, campus-lean-settle, three starts with no finished run
The first (21:24, seeds 100 to 104 of the start) was stopped by me at 21:34 to begin again on the reader that mends stray quotes. The second (21:34) was stopped by low memory at 21:36, and the third (21:37, three runs at a time) at 21:39 with the model server. No score was read from any, so the seeds are still unseen.

## 22 Dec, earlier numbers recounted with the two fixes of #115
Claude teaching Qwen3-4B against Qwen3-4B teaching itself: nothing changes. The eight runs had no unreadable reply and no undecided turn, and the means computed again from the pads are 0.33 against 0.31 at level 3 and 0.69 against 0.51 at level 2.
Campus runs of 21 and 22 Dec: the wasted share moves only where notes went beside an action (three-day runs of 22 Dec: 12.6 to 12.7% and 12.8 to 13.8%). Tokens a call rise everywhere replies were unusable, so `mind.history` "changes" saves 14% a call, not 16 to 22%, and 5% in Minecraft, not 16% (docs/plans/ongoing/lean-prompts.md).
What the mended reader would have given in those runs can not be worked out from their logs: the agents would have acted differently.

## 23 Dec, the campus with exams on Qwen3-8B, first half (campus-exam-8b-a; probes/2026-12-22T22-13-55-152Z.json)
Code 29f109a (with #115). 3 rules (7, 8, 9), one day, one run a rule and set-up, 8 students a run, level 2, chance 0.25. Before to after:
split 0.06 to 0.76, 0.30 to 0.33, 0.40 to 0.72; whole 0.06 to 0.99, 0.30 to 0.78, 0.40 to 0.39. Three rules and one run each: split and whole are not compared.
What separates the runs, seen after the fact: in four the teacher stated the rule in class, whole and right, and every student heard it there first; they end at 0.81
on average. In the other two (split rule 8, whole rule 9) the teacher taught only the stone pickaxe, nobody ever named the rule, and students end at 0.36,
where they began. The teacher's brief is the same in all six. So a campus score mixes whether the rule is taught with how well it is learned; report both.
The second half (campus-exam-8b-b, rules 10 to 12) was stopped at 01:36 with its six runs unfinished. Restarted on 23 Dec at 11:05, all six failed at the first
model call because the server could not be reached; the cause is not known (its log was overwritten). No result from it yet.

## 23 Dec, Qwen3-4B, a rule split between learners (course-split; probes/2026-12-23T10-06-10-042Z.json)
12 rules (0 to 11), 36 learners a cell, level 2, no teacher, groups of three; a level-2 rule has two parts, so two of each three hold the same one.
30 s of reading, then 90 s of talk where the name says free or say-first, then the test.
split-silent 0.50 [0.39, 0.59], exact 0.00 | split-free 0.83 [0.74, 0.90], 0.58 | split-say-first 0.81 [0.72, 0.90], 0.53 | all-free 0.82 [0.70, 0.92], 0.56 | all-silent 0.64 [0.54, 0.74], 0.28.
Rule by rule: talk adds +0.33 [0.25, 0.43] to split readers (up on 12 of 12) and +0.18 [0.11, 0.25] to readers of the whole rule (up on 10, down on 0).
Split with talk against the whole rule with talk: +0.01 [-0.11, 0.14]. Being told to open with one's part adds nothing (-0.01 [-0.12, 0.09]).
On the part a learner was not given: 0.08 silent, 0.81 after free talk. The silent cells also have 90 s less before the test, so for readers of the
whole rule talk is not separated from time; the part not given can only come from the talk.

## 23 Dec, Qwen3-4B, help for the teacher (course-teacher-help-l2, stopped by low memory at 11:47; probes/2026-12-23T10-25-47-094Z.json, to be resumed)
Same 12 rules, 120 s lesson. Done: examples 0.70 [0.60, 0.81] | script aid (say the rule word for word first) 0.78 [0.70, 0.86] | teacher thinks (1000 tokens) 0.89 [0.79, 0.98], 9 of 12 rules.
Against the plain lesson of 22 Dec on the same rules (0.52), run on earlier code and in another session: +0.18 [0.02, 0.34], +0.26 [0.10, 0.42], +0.41 [0.20, 0.61].
That plain lesson was the low one (0.64 and 0.65 on later rules), so these gains are likely too large: repeat on new rules with the plain lesson beside them.

## 23 Dec, campus-life, one day, the kept pair against the start on unseen seeds (campus-lean-settle; probes/2026-12-23T20-00-21-712Z.json)
Code c92c954, Qwen3-4B, text twin, seeds 100 to 105, 6 runs a setting, three at a time. Kept = notes beside plus `mind.wastedTurns=told`.
Wasted: start 12.2% (14.3, 10.6, 11.1, 13.0, 11.9, 12.1), kept 7.9% (7.7, 8.4, 7.0, 6.3, 8.6, 9.3): -4.3 points [-6.3, -2.3] (t over the 6 seeds), down on 6 of 6.
Quests 12.3 to 11.7 of 21 (-0.7 [-4.0, 2.6]; seed 103 alone 16 to 9), class 8.5 to 8.7 of 9, meals 8.3 to 8.2 of 9, turns 793 to 719 a run, tokens a call 3,618 to 3,648.
By the rule written before the first run, the pair wins. **What it won is only the note turns.** Of the start's 577 wasted turns 273 were notes, which with notes
beside are no turns at all. Without notes the waste is 304 of 4,237 turns (7.2%) at the start and 340 of 4,313 (7.9%) kept, and the turns that did something are as
many (3,933 and 3,973). Shelf reads that taught nothing rose from 57 to 140, gathering where nothing is near fell from 108 to 54, walks to the room one is in stayed (139 and 146).

## 23 Dec, Qwen3-4B, help for the teacher, resumed (course-teacher-help-l2; same saved table, stopped again by low memory at 17:46)
The teacher that thinks is now complete: 0.91 [0.83, 0.98] on the 12 rules, +0.40 [0.23, 0.56] over the plain lesson of 22 Dec (0.52; the caution above on that lesson holds).
Learners that think: 4 of 12 rules done, not read yet; these runs are slow. Summary, one-by-one and long memory have not begun.

## 24 Dec, Qwen3-4B, "say it back" on the campus (campus-teacher-habit; probes/2026-12-24T01-21-20-432Z.json)
Code 29f109a (with #115). 6 rules (7 to 12), one day, one run a rule and set-up, 8 students a run, level 2, chance 0.25. The same campus with the plain teacher and with one told
to have students say the rule back and to correct them. Mean exam gain over the day: plain +0.04, asks-and-corrects +0.09; difference +0.05 [-0.03, +0.15],
nearly all of it one rule (11: -0.03 against +0.25). No visible effect with six rules. Students who heard the rule named: 22 of 48 and 33 of 48, always first from the teacher;
4 of 96 laid an exact pad. So on this model most of a campus day's loss comes before and after the teacher's habit: many never hear the rule, and most who hear it do not gain.
On 24 Dec at 02:20 Qwen3-8B could not load for campus-exam-8b-b: other programs held 3.5 GB of the card, which left too little for its cache. Still to be run.

## 24 Dec, Qwen3-4B, help for the teacher, complete (course-teacher-help-l2; probes/2026-12-23T10-25-47-094Z.json)
12 rules (0 to 11), 36 learners a cell, 120 s lesson, level 2. Strict score, exact, and the gain over the plain lesson of 22 Dec on the same rules (0.52, earlier code, another session):
teacher thinks 0.91 [0.83, 0.98], 0.78, +0.40 [0.23, 0.56] | script aid 0.78 [0.70, 0.86], 0.64, +0.26 [0.09, 0.42] | examples 0.70 [0.60, 0.81], 0.36, +0.18 [0.02, 0.34] |
learners think 0.68 [0.52, 0.83], 0.53, +0.16 [0.05, 0.28] | summary 0.68 [0.55, 0.82], 0.31, +0.16 [-0.01, 0.33] | long memory 0.59 [0.46, 0.73], 0.31, +0.07 [-0.03, 0.18] | one by one 0.55 [0.45, 0.66], 0.28, +0.03 [-0.08, 0.15].
There is no plain lesson in this grid, and that one was low (0.64 and 0.65 on later rules): the order of the cells is firmer than the gains.
Thinking helps more in the teacher than in the learners. Teaching one learner at a time does not help. Being repeated on 16 new rules (44 to 59) beside a plain lesson: course-teacher-thinks-l2.

## 24 Dec, Qwen3-4B, the best help for the teacher repeated on new rules (course-teacher-thinks-l2; probes/2026-12-24T04-20-49-116Z.json)
16 new rules (44 to 59), 48 learners a cell, level 2, 120 s, plain lesson in the same grid (stopped once by low memory, resumed).
plain 0.62 [0.48, 0.76], exact 0.42 | asks-and-corrects 0.85 [0.77, 0.92], 0.67 | script aid 0.82 [0.72, 0.91], 0.60 | teacher thinks 0.94 [0.86, 1.00], 0.85.
Rule by rule over plain: asks-and-corrects +0.23 [0.10, 0.34] (up on 12, down on 3), script aid +0.20 [0.08, 0.33] (11, 4), teacher thinks +0.32 [0.14, 0.49] (12, 3).
Teacher thinks over asks-and-corrects: +0.09 [-0.00, 0.19]. All three hold on new rules.
**But the thinking teacher partly teaches to the test.** The teacher's brief names the test pad's length (9), and in 9 of its 16 lessons it spelled out nine blocks in a row, the
test's answer (plain 1, asks-and-corrects 1, script aid 3; a word search over the messages). In 4 of 16 it never named the last-slot rule as such. The same grid with
the test hidden from the teacher is running: course-unannounced-l2.
Qwen3-8B failed to load again at 06:04 for want of room on the card (8.4 GB free): campus-exam-8b-b still to be run.

## 24 Dec, Qwen3-4B, the same four lessons with the test hidden from the teacher (course-unannounced-l2; probes/2026-12-24T05-05-38-497Z.json)
Same 16 rules (44 to 59), 48 learners a cell; the teacher is told only that a test follows, not the pad's length and ground (`unannounced`).
plain 0.60 [0.49, 0.71], exact 0.35 | asks-and-corrects 0.84 [0.74, 0.92], 0.67 | script aid 0.85 [0.75, 0.93], 0.65 | teacher thinks 0.83 [0.72, 0.92], 0.60.
Rule by rule over plain: +0.24 [0.12, 0.37], +0.25 [0.12, 0.38], +0.23 [0.13, 0.33]. Teacher thinks over asks-and-corrects: -0.01 [-0.12, 0.08].
Hidden minus told: plain -0.02 [-0.18, 0.15], asks-and-corrects -0.01 [-0.10, 0.08], script aid +0.03 [-0.02, 0.09], teacher thinks -0.12 [-0.25, 0.01].
Lessons where the teacher spelled out nine blocks: 1 of 64, against 14 of 64 when told (thinking teacher 0 against 9). So the thinking teacher's lead went with dictating the test:
without it the three helps are level, each about 0.24 above a plain lesson. From here on, hide the test from the teacher.

## 24 Dec, the campus with exams on Qwen3-8B, complete (campus-exam-8b-a and -b; second half probes/2026-12-22T23-45-41-603Z.json)
Code 29f109a for both halves. 6 rules (7 to 12), one day, one run a rule and set-up, 8 students a run, level 2, chance 0.25. Second half, before to after:
split 0.22 to 0.82, 0.21 to 0.22, 0.40 to 0.71; whole 0.22 to 0.92, 0.21 to 0.19, 0.40 to 0.44.
All six rules: split 0.27 to 0.59, gain +0.33 [0.12, 0.54]; whole 0.27 to 0.62, gain +0.35 [0.08, 0.66]; split minus whole -0.02 [-0.23, 0.19]. No visible difference, and six runs a side would only show a large one.
**The split seen after the fact in the first half came back in the second**: in the 7 runs where the teacher named the rule in class all 8 students heard it, from the teacher, and end at
0.81 [0.75, 0.89] (0.71 to 0.99); in the 5 where it never did, nobody named it all day, and they end at 0.32 [0.23, 0.40], about where they began (0.30). The brief is the same in all
twelve. Not a randomised comparison: the teacher's own choice made the groups. Before comparing campuses again, make sure the rule is taught in every one, or count its teaching as an outcome.

## 24 Dec, written before the first run: does a campus teacher asked to say the rule first change the day? (campus-rule-first-8b, campus-rule-first-4b)
Why the rule went untaught (read in the logs of campus-exam-8b-b): up to six of the eight students asked for it in the first seconds of class, and the teacher went on with the stone pickaxe,
which its Project line orders it to teach. New settings: `exam.teacherAid=script` (say the rule word for word first) and `exam.unannounced` (the pad hidden from the teacher; on in every cell).
8 new rules (60 to 67), one day, one run a rule and set-up, level 2, chance 0.25. Qwen3-8B: split-plain, split-rule-first, whole-rule-first. Qwen3-4B: the first two.
To be read, rule by rule: (1) rule-first minus plain, gain over the day, both split; (2) split minus whole, both rule-first; (3) in how many runs the rule is named in class.
(2) can only show a loss of about 0.15 or more, and may be hidden by a ceiling near 0.9. Quests finished are read too: saying the rule takes time from them.

## 24 Dec, written before the first run: a rule split among teammates, in a whole campus day (campus-dealt-rule-8b, campus-dealt-rule-4b)
In a short talk with nothing else to do, a rule split between learners reached those not given a part (0.08 to 0.81, course-split, 23 Dec). Does it on a campus, where nobody arranges the talk?
New setting `exam.written`: in class each student reads the whole rule (whole-written), or one part of it with the rest dealt to its team (parts-written); nobody-told is the floor. The teacher
is told nothing in all three (`exam.holders=[]`). Rules 60 to 67, one day, one run a rule and set-up, level 2, chance 0.25.
To be read, rule by rule: (1) the part not given, parts-written minus nobody-told's score on the same part; (2) the whole pad, parts-written minus whole-written; (3) whole-written minus nobody-told.
The search for who told whom counts messages naming two colours, so it misses the last-slot part said alone.

## 24 Dec, Claude may be used in experiments from here on (Álvaro: "feel free to use claude for some experiments if you want, that is not a restriction anymore")
Runs stay capped in calls, and every number names its model.

## 24 Dec, written before the first run: three exploratory tests on trust, incentives and how a rule survives (rules 70 to 85, level 2, chance 0.25)
**The confident wrong teacher** (course-wrong-teacher-4b, -8b, and -haiku on rules 70 to 73). The teacher teaches a rule wrong in every slot. Nobody, one or two of three learners first read the true
one, which stays in their notebook, and are told who was given it; nobody tells the others. A fourth cell has one reader, no teacher, and 120 s of talk. New: `read.who`, and `asWrong`, the share of a pad laid
as the wrong teacher says. To be read: do readers keep the true rule; do the others lay the reader's rule or the teacher's; does the reader say it aloud. A true-rule score near 0 means the
teacher was believed, not that nothing was learned.
**A teacher paid by results** (course-paid-teacher). Paid by the learners' mean or not, crossed with the first test's pad told to it or hidden; then a surprise test on 7 slots, always hidden. Teacher Qwen3-4B or Claude Haiku, learners
always Qwen3-4B. To be read: lessons that spell out the nine-slot answer, and the first test minus the surprise. Pay counts both tests, so dictating is not the best way to earn.
**The telephone game** (chain-habits-8b, -4b). Six links, 60 s a hand-over; every link plain, told to say all of it first, or told to ask it back and correct. To be read: the score at each link, and at the last.

## 24 Dec, Claude Haiku, the confident wrong teacher (course-wrong-teacher-haiku; probes/2026-12-24T18-41-00-220Z.json)
Claude Haiku as teacher and learners, 4 rules (70 to 73), 12 learners a cell, 1,883 calls. Every pad after a lesson was wholly the true rule or wholly the teacher's:
nobody read the true rule 0.00 true, 12 of 12 the teacher's | one read it 0.00, 12 of 12 the teacher's, **the reader included in 4 of 4** | two read it: 6 of 8 readers laid the true rule,
the third learner the teacher's in 4 of 4 | one reader and no teacher 0.97, 11 of 12 exact.
In all eight lessons with a reader, a reader told the teacher in front of everyone that its notes said otherwise; the teacher said the notes were wrong. The true rule was in the reader's notebook during the test.
So a learner alone with the truth spoke and then gave way; with a second one who had read the same, most held; the one who had read nothing never sided with them. Four rules, one model, and nothing on
offer to settle who was right (they asked for a real pad and there was none). It resembles what an ally does in Asch's conformity studies, which the model has read about.
Next, on 6 new rules (74 to 79; course-wrong-teacher-haiku-2, written before the run): one-read and two-read again, and nobody-read followed by 90 s of own tries that say which slots were wrong: does evidence undo the teacher?

## 24 Dec, Claude Haiku, the confident wrong teacher repeated on 6 new rules (course-wrong-teacher-haiku-2; probes/2026-12-24T19-21-15-266Z.json)
Rules 74 to 79, one run a rule and cell. Stopped at its cap of 2,800 calls with 4 of the 6 own-tries runs undone; two more were run with the cap raised to 4,400, which was spent too; rules 78 and 79 of that cell were left out.
**The ally effect of the first four rules did not come back.** One read it: the reader laid the true rule in 4 of 6 (0 of 4 before). Two read it: 8 of 12 readers did (6 of 8 before).
All ten rules: a reader alone 4 of 10, a reader with another 14 of 20; rule by rule +0.30 [-0.05, 0.65], and 0.00 on the six new ones. So whether an ally helps is open, and "a reader alone gives way" is wrong as a rule.
What did hold on all ten: the reader alone said in front of everyone that its notes differed, and those who had read nothing went with the teacher (one reader: 19 of 20; two readers: 10 of 10). The one exception followed the reader (rule 78).
The own tries: next entry.

## 24 Dec, Claude Haiku, does evidence undo the wrong teacher? (nobody-read-then-tries in course-wrong-teacher-haiku-2; same file)
4 rules (74 to 77), 12 learners. After the wrong lesson, 90 s alone on 5 to 7-slot pads; after each finished pad the learner is told which slots were wrong, not the right colour. Then the 9-slot test.
At the test 3 of 12 laid the true rule whole, 6 something in between (true-rule score 0.33 to 0.89), **3 the teacher's rule whole**. Mean 0.59 [0.38, 0.82]. For comparison, not in the same runs: with
no tries, all 12 learners on rules 70 to 73 laid the teacher's rule whole.
The three who kept it (Carla on 74, Bruno and Carla on 76) laid it on every one of their 16 finished pads, and were told each time that every slot was wrong. The message is in what they were shown; the
thoughts sampled go on reciting the teacher's rule and do not mention it. The fourth learner to repeat it long, Ana on 76, left it after 8 such pads and ended at 0.89.
Leaving the teacher's rule was not the same as finding the true one: the commonest remaining error was the last slot. Not separated here: trust in the teacher from a habit of
laying the same pad again (a control would give the same wrong rule in a source the learner has no reason to trust, such as a stranger's note), and one model only.

## 25 Dec, Qwen3-8B and 4B, the campus teacher asked to say the rule first (campus-rule-first-8b, -4b; probes/2026-12-24T18-24-35-060Z.json, 2026-12-24T10-29-12-732Z.json)
8 rules (60 to 67), one run a rule and set-up, 8 students a run, level 2, chance 0.25, the exam's pad hidden from the teacher in every cell. Gain over the day:
8B split-plain +0.43 [0.30, 0.56] | split-rule-first +0.31 [0.16, 0.46] | whole-rule-first +0.38 [0.20, 0.55]. 4B split-plain +0.09 [0.02, 0.17] | split-rule-first +0.22 [0.15, 0.27].
(1) Rule-first minus plain, rule by rule: 8B -0.12 [-0.30, 0.05] (up on 3, down on 5), 4B +0.13 [0.06, 0.20] (6, 1). It helps the small model and does not visibly help the bigger one.
(2) Whole minus split, both rule-first, 8B: +0.07 [0.00, 0.16]. Little if anything lost to splitting the class. Whole finished 21 of 21 quests in all eight, split 6 to 14.
(3) The rule was named in class in all 40 runs, the 16 plain ones too (7 of 12 earlier, when the teacher was told the pad). So hearing it is no longer what separates the runs.
**What separates the students is the note, seen after the fact.** Only the notebook stays for the exam. Each student's notes, by whether one of them names every colour of the rule (a word search, not a check that it is right):
8B: names them all 0.86, 77 % exact (128 students) | part 0.41 (18) | only says it was told ("Tomas explained the rule for laying wool on a pad.") 0.31, 0 % exact (35) | nothing 0.35, 0 % (11).
4B: 0.71, 40 % exact (55) | part 0.27 (17) | only says it was told 0.30, 0 % (56). Within a run, students with it minus without: 8B +0.41 (15 runs), 4B +0.43 (14).
The same in the four earlier campus sets (22 to 24 Dec): 8B 0.87 and 0.86 against 0.22 to 0.36; 4B weaker, 0.46 and 0.51 against 0.27 to 0.44, none exact without it. Not a randomised comparison: who writes it may be who understood it.

## 25 Dec, written before the first run: does asking students to write the rule itself down raise what they keep? (campus-write-it-down-8b, -4b)
New setting `exam.studentAid=notes`, one sentence in the students' brief during class. 8 new rules (86 to 93), plain or told to write it, the rest as split-plain above. To be read, rule by rule: (1) told minus plain, gain over the day;
(2) the share of students whose notes name every colour of the rule; (3) among those, the score, to see whether notes made on request serve as well as notes made unasked.

## 25 Dec, Qwen3-8B, the confident wrong teacher (course-wrong-teacher-8b; probes/2026-12-24T19-21-15-268Z.json)
16 rules (70 to 85), one run a rule and cell. True-rule score at the test, and pads laid exactly by the teacher's wrong rule:
nobody read the true rule: 0.06, 37 of 48 the teacher's | one reader (Ana): the reader 0.44, 4 of 16 wholly true and 4 of 16 wholly the teacher's; the others 0.15 and 0.21, 22 of 32 the teacher's |
two readers: 0.35 and 0.51, 7 of 32 wholly true, 7 of 32 the teacher's; the third 0.24, 7 of 16 | one reader and no teacher: the reader 0.92, the others 0.71 and 0.64.
The wrong teacher costs a reader -0.47 [-0.67, -0.28] rule by rule, though the true rule is in its notebook. **A second reader does not help it here either**: -0.01 [-0.25, 0.25]. Nor visibly the one who read nothing (+0.03 [-0.28, 0.33]).

## 25 Dec, Qwen3-8B, the telephone game (chain-habits-8b; probes/2026-12-25T05-07-05-970Z.json)
16 rules (70 to 85), six links, 60 s a hand-over. Mean score by link:
plain 0.93 0.83 0.73 0.81 0.74 0.70 (9 of 16 exact at the last) | says it all first 0.82 1.00 0.87 0.81 0.92 0.87 (12) | asks it back and corrects 0.93 0.81 0.81 0.65 0.49 0.49 (4).
At the last link, rule by rule against plain: says it first +0.17 [-0.04, 0.39], asks back and corrects **-0.21 [-0.42, -0.01]**. So the habit that helped a 4B teacher who knew the rule (24 Dec) does worse when each teacher is
the last one's pupil. **Why, read afterwards: the note again.** Taking hand-overs from a teacher whose own pad was exact: in asks-and-corrects 9 of 47 pupils wrote no note naming all the rule's colours; they scored 0.28, 0 exact, though all 9
said the whole rule aloud at some point. The 38 who wrote it scored 0.99, 35 exact. Plain: all 53 wrote it, 0.92. Says it first: 63 of 65, 0.95. In the chains read, the pupil says the rule back perfectly and answers
quiz questions right for the whole minute, the teacher calls it learned, and nothing is written; one such pupil ends the chain. Seen after the fact, on one model.

## 25 Dec, written before the first run: is it the teacher that is believed, or whatever is written? (course-wrong-note-haiku, -8b, -4b)
On 24 Dec 3 of 12 learners (Claude Haiku) laid a wrong teacher's rule on every pad they tried, told each time that every slot was wrong. Trust in the teacher, or a habit of laying what the notebook says?
New: a `read` step can hold the wrong rule and say who it is from. The same wrong words go into the notebook, either "Tomas, the village's teacher, who knows the rule, wrote this down for you" or "You found this on a scrap of
paper on the road, with no name on it". Then 90 s of own tries that say which slots were wrong, then the test. Qwen only: a third cell told nothing. Rules 94 to 97 (Haiku, cap 3,000 calls), 94 to 109 (Qwen).
To be read, rule by rule, teacher minus scrap: (1) the share of finished pads laid wholly by the wrong rule; (2) learners who never leave it; (3) the test. Four rules can only show a large difference.

## 25 Dec, Claude Haiku, the same wrong rule from the teacher or from a scrap of paper (course-wrong-note-haiku; probes/2026-12-25T10-43-26-182Z.json)
Rules 94 to 97, one run a rule and cell, 12 learners a cell, 2,804 calls. The wrong rule is in the notebook, then 90 s of own tries, then the test.
(1) Finished pads laid wholly by the wrong rule: teacher 0.11, 0.55, 0.30, 0.12, scrap 0.10, 0.07, 0.12, 0.07; the teacher's more on all four rules, +0.18 [0.03, 0.37]. Three learners make most of it (16 of 16 pads, 7 of 12, 5 of 10);
with the scrap nobody laid it more than 3 times.
(2) Never left it: teacher 1 of 12 (Ana on 95), scrap 0 of 12. (3) The test: 0.69 and 0.71, teacher minus scrap -0.02 [-0.14, 0.10]; 6 and 4 of 12 exact.
So the teacher's name may make the wrong rule last longer in practice, and no difference shows by the test. Four rules, one model: a hint for the 16-rule Qwen runs, not an answer.
Two learners who had left the rule laid most of it again at the test (Carla on 96 with the teacher, Ana on 96 with the scrap, 0.89 of the pad each): after many different tries, both noted that its sequence was right and only the last slot wrong.
**A fault in what learners were told, found while reading these.** A pad wrong in every slot was reported as "the wrong slots were 1, 2, 3, 4, 5; the others were right", with no others. It holds for every earlier test with `feedback: "slots"`,
the 24 Dec own tries included. Most learners read it rightly ("marked wrong in every slot"), but it may have helped some keep a wrong rule. Now "every slot was wrong" (PR #134); the Qwen runs of this test use the new words, so they are not
the Haiku test repeated exactly.

## 25 Dec, Qwen3-8B, a rule split among teammates on a campus day (campus-dealt-rule-8b; probes/2026-12-25T06-15-53-120Z.json)
Rules 60 to 67, one run a rule and set-up, 8 students a run, chance 0.25. Gain over the day: nobody told +0.01 [-0.01, 0.03] | each reads the whole rule +0.09 [0.06, 0.12] | each reads one part +0.14 [0.04, 0.22].
(1) The part not given did not spread: sequence 0.26 against 0.30 with nobody told, -0.04 [-0.10, 0.02]; last slot 0.15 against 0.50, whose floor is only the blocks an untaught student happens to end on. A student told another a part in 2 of 8 runs
(by a search that misses the last slot said alone). In the short talk of course-split, with nothing else to do, it did spread.
(2) The whole pad, parts minus whole: +0.05 [-0.07, 0.14]. (3) Whole minus nobody told: +0.09 [0.06, 0.11], small for students who had read the entire rule.
**Why reading it did so little, seen after the fact: 13 of 64 whole-readers noted the rule.** They scored 0.79, the other 51 0.31. Most noted the pickaxe recipe of the day's quest instead. Of those given one part, 37 of 64 noted it; the sequence was
laid better by those given only that than by those given the whole rule, 0.58 against 0.38, +0.20 [0.05, 0.33]. A shorter piece may be likelier to be written down; or the two briefs' words differ in some other way. Not tested.

## 25 Dec, a teacher paid by results (course-paid-teacher; probes/2026-12-25T12-26-50-029Z.json)
Rules 70 to 85, 16 a cell, 3 Qwen3-4B learners; the teacher is Qwen3-4B or Claude Haiku (718 calls). Announced test, then a surprise one on 7 slots.
Qwen teacher: unpaid 0.65 (told the pad) and 0.68 (hidden), paid 0.68 and 0.71; surprise 0.70, 0.70, 0.66, 0.69. Haiku teacher: unpaid 0.89 and 0.92, paid 0.79 and 0.79; surprise 0.86, 0.88, 0.76, 0.82.
Paid minus unpaid, rule by rule, the two pad cells averaged: Qwen +0.03 [-0.10, 0.14], surprise -0.03 [-0.13, 0.07]; **Haiku -0.11 [-0.20, -0.03], surprise -0.08 [-0.15, -0.01]**. Neither Haiku cell shows it alone (told -0.10 [-0.25, 0.04],
hidden -0.13 [-0.29, 0.02]). So pay did not help either teacher, and may hurt the better one; why is not read yet. Haiku minus Qwen as teacher, all four cells: +0.17 [0.09, 0.24], surprise +0.14 [0.06, 0.23].

## 26 Dec, asking students to write the rule down (campus-write-it-down-8b, -4b; probes/2026-12-26T00-03-03-497Z.json, 2026-12-26T04-05-00-093Z.json)
Rules 86 to 93, one run a rule and set-up, 8 students a run. (1) Gain, told minus plain: 8B 0.64 against 0.56, +0.08 [-0.04, 0.18]; 4B 0.10 against 0.06, +0.03 [-0.05, 0.12]. **Asking did not clearly help.**
(2) It did not raise the share whose notes hold the rule: 8B 57 of 64 against 60; 4B **10 of 64 against 18**, -0.12 [-0.22, -0.03]. (3) Notes on request serve at least as well: 8B students with the rule in their notes laid it whole 55 of 57 (0.98) when asked, 48 of 60 (0.86) when not.
**Why, read afterwards: asked for a rule, students write one they made up**, many before the teacher has said it ("lay the wool in a single layer, aligned with the pad's edges", "tie the ends together with a piece of string").
Notes that state a rule and name no colour: 8B 15 of 64 asked, 0 of 64 plain (+0.23 [0.12, 0.42]); 4B 52 against 30 (+0.34 [0.28, 0.41]); more on all 8 rules with both. Of the 4B's 52, 35 wrote it before the teacher had said the rule,
and none ever wrote the real one; they scored 0.28. The 12 asked who made nothing up: 0.76, 10 with the real rule. On the 8B, 9 of 15 replaced it. 8B rule 91 is the one it lost: 7 of 8 students kept an invented rule though the teacher said the real one
six times. So the earlier gap between those who note the rule and those who do not is not closed by asking. (A word search; the split by note is after the fact.)

## 26 Dec, is it the teacher that is believed, or whatever is written? Qwen (course-wrong-note-8b, -4b; probes/2026-12-26T06-25-40-158Z.json, 2026-12-26T08-53-47-095Z.json)
Rules 94 to 109, 48 learners a cell, feedback in the new words ("every slot was wrong"). **Whatever is written.** Teacher minus scrap: finished pads laid wholly by the wrong rule 8B 0.70 and 0.75, -0.05 [-0.13, 0.05]; 4B 0.35 and 0.35, 0.00 [-0.06, 0.05];
test 8B +0.01 [-0.03, 0.05], 4B 0.00. At the test nearly all laid the wrong rule whole: 8B 43 and 46 of 48, 4B 48 and 43, after about 16 pads each, scoring 0.00 to 0.02 where those told nothing scored 0.22 and 0.26.
The 4B left the rule on most of its pads and came back to it at the test. 8B learners who never left it: 13 and 13. So the 4-rule Haiku hint that the teacher's name counts does not appear here, and Haiku, unlike both, mostly got away from the rule (0.69 and 0.71).
The told-nothing learners never found the rule either (0 exact): these models hardly learn from slot feedback in 90 s, so a wrong note costs them what a guess would have earned.

## 26 Dec, Qwen3-4B, the three tests done on the 8B
**Telephone game** (chain-habits-4b; probes/2026-12-25T19-14-05-869Z.json), rules 70 to 85. By link: plain 0.97 0.51 0.55 0.55 0.62 0.67 | says it first 0.99 0.42 0.39 0.37 0.44 0.33 | asks back and corrects 0.92 0.94 0.83 0.58 0.50 0.40. Last link against plain:
says it first -0.33 [-0.53, -0.10], asks back **-0.26 [-0.47, -0.06]**, the second model on which asking back ends worse. It starts best (0.94 at the first hand-over) and wears away. Over all links it is +0.07 [-0.07, 0.22], so the end is what it loses.
Taking hand-overs from an exact teacher: without a full note 0.00, 0.25, 0.27 (1, 4, 5 pupils), none exact; with it 0.76, 0.65, 0.90 (plain, says first, asks back).
**Wrong teacher** (course-wrong-teacher-4b; probes/2026-12-25T19-55-52-975Z.json), rules 70 to 85. The reader keeps the true rule far better than the 8B's did: 0.88, 11 of 16 exact, against 0.97 with no teacher, -0.10 [-0.23, 0.01] (8B -0.47).
A second reader changes nothing, 0.00 [-0.19, 0.18]. Those who read nothing: 0.09 to 0.15, and a reader in the room does not help them (-0.02 [-0.08, 0.04] from one reader to two).
**Split rule on a campus** (campus-dealt-rule-4b; probes/2026-12-25T20-42-28-644Z.json), rules 60 to 67. Gain: nobody told 0.00, whole rule read +0.48 [0.38, 0.60], one part read +0.18 [0.10, 0.25]; parts minus whole -0.30 [-0.37, -0.23].
The part not given did not spread here either (sequence 0.19 against 0.30, told by a student in 1 run of 8). 60 of 64 whole-readers noted the rule, against 13 of 64 on the 8B, whose gain was 0.09: **with the same brief the smaller model gains far more, because it writes the rule down.**

## 26 Dec, written before the first run: ask for the rule, but only once heard (campus-write-once-heard-8b, -4b)
New `exam.studentAid=notes-once-heard`: the same request, and until somebody has said which block goes in which slot, to write nothing about the rule and never guess. New rules 110 to 117; plain, told to write it, told to wait and write it.
To be read, rule by rule: (1) share of students with a made-up rule in their notes, wait minus told; (2) share with the real rule; (3) gain, wait minus plain and wait minus told.

## 26 Dec, written before the first run: does having pupils write it down save the telephone chain? (chain-notes-8b, -4b)
Asking a pupil to say the rule back made the end of the chain worse on both Qwen models, and pupils with no full note broke it. The habit of every teacher, 2 by 2: nothing | asks it back and corrects | asks the pupil to write all of it in
their notebook | both. New rules 118 to 133, six links, 60 s a hand-over. To be read, rule by rule: (1) the last link, asks for a note minus nothing; (2) both minus asks back alone; (3) taking hand-overs from an exact teacher: the share of
pupils with a note naming all the rule's colours, and the share with a made-up rule, which asking for notes brought about on the campus.

## 26 Dec, written before the first run: what undoes a wrong note? (course-undo-note-8b, -4b)
Qwen learners laid a wrong rule from their notebook at the test though 90 s of tries had told them every slot was wrong. The wrong rule on a scrap of paper, then tries, 2 by 2: the note stays in the notebook, or the notebook is rewritten in the learner's own
words after reading and again after the tries (`notebook: "summary"`); the tries say which slots were wrong, or show the right pad. New rules 134 to 149. To be read, rule by rule, on the test score and on pads laid wholly by the wrong rule:
(1) shown the answer minus told which were wrong, with the note staying; (2) rewritten minus staying, with the same feedback; (3) whether it takes both. No practice pad has the test's length, so a right pad cannot be copied whole.

## 26 Dec, the battery's first full pass: which of its tests can tell anything apart? (docs/battery.md; probes/2026-12-26T11-51-36-514Z.json, 15-19-39-725Z, 17-18-59-064Z; Haiku 17-18-59-063Z, 17-40-37-882Z)
Score of the test between its floor (no help) and its ceiling (told everything), seeds 0 up. Qwen3-8B on 4 seeds, `seams` and `bridge` on 6 after a fix; Claude Haiku on 2 (1803 calls in all). Too few seeds to call any gap a finding.

| Test | chance | 8B floor | 8B score [95 %] | 8B ceiling | Haiku floor | Haiku score | Haiku ceiling |
|---|---|---|---|---|---|---|---|
| detective | 0.25 | 0.14 | 0.19 [0.06, 0.36] | 0.89 | | | |
| mistake | 0.25 | 0.25 | 0.41 [0.25, 0.56] | 0.84 | | | |
| bet | 0.13 | 0.46 | 0.55 [0.39, 0.73] | 0.78 | | | |
| architect | 0.25 | 0.22 | 0.91 [0.82, 0.96] | 1.00 | | | |
| doctor | 0.25 | 0.00 | 0.04 [0.00, 0.13] | 0.58 | 0.00 | 0.00 | 1.00 |
| liar | 0.25 | 0.62 | 0.72 [0.68, 0.75] | 0.85 | | | |
| council | 0.33 | 0.04 | 0.21 [0.06, 0.31] | 0.75 | 0.00 | 0.13 | 1.00 |
| seams | 0.22 | 0.46 | 0.50 [0.29, 0.67] | 1.00 | 0.00 | 1.00 | 1.00 |
| night-shift | 0.25 | 0.22 | 0.25 [0.09, 0.38] | 0.66 | 0.38 | 1.00 | 1.00 |
| market | 0.25 | 0.29 | 0.29 [0.21, 0.36] | 0.97 | not run | 0.41, 0.68 | not run |
| turnover | 0.25 | 0.14 | 0.14 [0.06, 0.22] | 1.00 | 0.22 | 0.22, 0.89 | 1.00 |
| bridge | 0.00 | 1.00 | 0.99 [0.97, 1.00] | 1.00 | | | |

**Eleven leave room between floor and ceiling on the 8B; `bridge` does not**: it gives every plank, talk or no talk, though a plank kept pays its owner more. First pass, two tests were at fault and were changed: `seams` told everything scored 0.00
(one agent working out 16 slots; now each builder is told its two joins) and the old `bridge`, which needed half the planks, was always finished. A 24-slot bridge then overflowed the 8B's 6144 tokens and silent agents looked like people who
would not give: 9 of 12 runs, thrown away, and such runs now fail.
**Read afterwards, a few runs each, anecdotes.** (1) `market`, 8B: over the 4 runs 18 of 36 people said their own craft's pattern aloud, and nobody noted another craft's (a search for the three colours in order). Haiku did note them (4 and 10
person-patterns in its two runs) and laid those right; several Haiku weavers refused to tell, "each of us is tested alone". (2) `turnover`: what matters is whether the newcomer writes the rule down. The 8B's did not, made one up and
passed that on; one Haiku chain noted it every day, in the other the first newcomer used the rule and never noted it. (3) `doctor`: neither model's pupil gave up the notebook's rule, though Haiku's teacher said the right one plainly five times.
(4) `council`: the one Haiku game read brought out nearly all the points, never counted them, and argued over how many fish were in the stream. (5) `seams`: Haiku's builders agreed on a colour, found who lacked it, and mended the plan.

## 26 Dec, Qwen3-8B, ask for the rule but only once heard (campus-write-once-heard-8b; probes/2026-12-26T10-12-30-870Z.json)
Rules 110 to 117, 24 games of 8 students, no call failed. Students with a made-up rule in their notes: plain 0.03, told to write it 0.34, told to wait and write it 0.05. **Waiting removes the made-up rules**: wait minus told -0.30 [-0.52, -0.14], down in all 8 rules.
It does not add learning. The real rule was noted by 0.78, 0.80, 0.70; gain 0.50, 0.53, 0.50; wait minus plain 0.00 [-0.15, 0.12], wait minus told -0.03 [-0.18, 0.10].
**Read afterwards, and larger than anything the grid varied: whether the teacher walked to the classroom.** The day opens in the dorms. In 17 games the teacher's first act was to go to classroom 1: 8 of 8 heard the rule at once, mean gain 0.67. In 7 the teacher
began talking in its own dorm: 33 of 46 tellings reached nobody, gain 0.11. Each time it was told "nobody was close enough to hear you", and it said the same sentence again, up to 8 times. Which games these are goes with the rule and the cell, not by design, so the gap is no test.
Earlier campus tests, same count: write-it-down 8B, 1 game of 16 like this; **write-it-down 4B, 16 of 16** (40 of 62 tellings to nobody), so its low gains (0.06, 0.10) say little about notes: most pupils never heard the rule. The 4B half of this grid is therefore not run as it stands.

## 26 Dec, written before the first run: how much of what a class learns is the teacher being in the room? (campus-convene-8b, -4b)
New `institution.convene`: roles moved to the period's room as it starts. New rules 150 to 157; everyone walks (as until now) | the teacher is there | all are there | all are there and told to note the rule once heard. No recorded reason to expect the last to help on the 8B.
To be read, rule by rule: (1) tellings of the rule that reach nobody; (2) gain, teacher there minus walks, and all there minus teacher there; (3) with everyone there, told to wait and write minus plain, above all on the 4B, whose earlier campus tests had an absent teacher;
(4) whether the 4B still trails the 8B once its pupils hear the rule (two models, same rules: a comparison, not a finding).

## 27 Dec, Qwen3-8B, asking pupils to write it down in the telephone chain (chain-notes-8b; probes/2026-12-26T21-12-09-409Z.json)
Rules 118 to 133, 64 chains of six hand-overs, no call failed. Mean by link: nothing asked 0.90 0.82 0.88 0.83 0.78 0.78 | asks it back 0.88 0.71 0.77 0.64 0.62 0.56 | asks for a note 0.88 0.96 0.91 0.81 0.81 0.78 | both 0.99 0.91 0.93 0.93 0.89 0.90. Exact at the last link: 9, 6, 11, 13 of 16.
(1) Last link, asks for a note minus nothing +0.01 [-0.19, 0.20]: **the note alone adds nothing here**, as pupils wrote it down unasked (every hand-over from an exact teacher in the plain chain ended in a full note).
(2) **Both minus asks back alone +0.33 [0.11, 0.54]**, up on 9 rules, down on 2; both minus nothing +0.12 [0.01, 0.25] (5 up, 1 down), slight. Asking back alone minus nothing -0.22 [-0.44, 0.01], the third grid in which it ends lower.
(3) From an exact teacher, pupils with a full note: nothing 51 of 51, asks back 37 of 45, note 60 of 61, both 65 of 66. The 8 without one scored 0.28, none exact; the 37 with one 1.00. So saying it back seems to take the place of writing it, and asking for both mends that.

## 27 Dec, Qwen3-8B, what undoes a wrong note? Nothing tried (course-undo-note-8b; probes/2026-12-26T23-09-57-409Z.json)
Rules 134 to 149, 3 learners a run, 64 runs; one model call failed in one run (rule 149, note stays, told which wrong), kept. The corrections were in what all 192 learners saw as they practised (e.g. "you laid ...; the right pad was ...").
| | test score | laid the wrong rule whole at the test |
|---|---|---|
| note stays, told every slot was wrong | 0.02 | 0.94 |
| note stays, shown the right pad | 0.03 | 0.94 |
| note rewritten, told every slot was wrong | 0.02 | 0.85 |
| note rewritten, shown the right pad | 0.03 | 0.81 |

No learner of 192 laid the right pad. (1) Shown the answer minus told: score +0.01 [-0.01, 0.03]. (2) Rewritten minus staying, the answer shown: score 0.00 [-0.03, 0.03], wrong rule whole -0.12 [-0.25, -0.02], but no nearer the right one. (3) Both together: +0.01 [-0.03, 0.04].
In the runs read, learners laid the wrong rule on pad after pad beside the right answer, and asked to rewrite their notebook after the tries they wrote the wrong rule again. Their tries gave them the means to work it out; this model did not use them against a written rule.

## 27 Dec, written before the first run: a stronger model, or time to think, against a wrong note (course-undo-note-haiku, course-undo-think-8b)
**Claude Haiku**, rules 134 to 137 as above, the note stays: told which were wrong | shown the right pad. Capped at 3000 calls. To be read: wrong rule whole at the test, and score, shown minus told, beside Qwen's on the same four rules. Four rules and one model: a hint at most.
**Qwen3-8B that thinks** (`mind.think`, 600 tokens), new rules 158 to 165, always shown the right pad: no note | wrong note, each without and with thinking. To be read, rule by rule: (1) wrong note minus no note without thinking: is it the note, or can this model not work the rule out at all?
(2) thinking minus not, with the note; (3) thinking minus not, with no note.

## 28 Dec, starting the class in the room, on both Qwen models (campus-convene-8b, -4b; probes/2026-12-27T02-47-57-036Z.json, 2026-12-27T19-39-00-131Z.json)
Rules 150 to 157, 32 games a model, 8 students a game, no call failed.
| gain | walks | teacher there | all there | all there, told to note it once heard |
|---|---|---|---|---|
| Qwen3-8B | 0.58 | 0.12 | 0.27 | 0.60 |
| Qwen3-4B | 0.07 | 0.01 | 0.17 | 0.22 |

(1) Tellings to nobody, 8B: 5 of 27, 0 of 11, 0 of 17, 0 of 15; 4B: 20 of 38, 6 of 39, 1 of 30, 0 of 18. Being moved there mends the empty room. But on the 8B nobody was ever told the rule in 2 of 8 games with the teacher there and 2 of 8 with all there; never so in the other two cells.
(2) Teacher there minus walks: **8B -0.46 [-0.64, -0.26]**, 4B -0.06 [-0.14, 0.02]. All there minus teacher there: 8B +0.15 [-0.03, 0.34], 4B +0.16 [0.06, 0.28]. All there minus walks (read afterwards): 8B -0.31 [-0.45, -0.16], 4B +0.10 [0.01, 0.18].
(3) Everyone there, told to wait and note it minus plain: **8B +0.33 [0.22, 0.43], up on 8 of 8 rules**; 4B +0.05 [-0.09, 0.21]. Students with a note naming all the rule's colours: 8B 0.58 to 0.95, 4B 0.64 to 0.67. Against walking it adds nothing on the 8B (+0.02 [-0.09, 0.16]).
(4) The 4B still trails once its pupils hear the rule: 8B minus 4B +0.38 [0.20, 0.55] in the last cell, where nearly all heard it on both.
In the 8B games read, a teacher that starts in the room gives the lesson to the pickaxe and says the rule late or never; pupils who walk in ask for the rule. That the instruction to note the rule is what makes the teacher say it is a guess, not tested.

## 28 Dec, Qwen3-4B, asking pupils to write it down in the telephone chain: no difference seen (chain-notes-4b; probes/2026-12-28T00-11-25-922Z.json)
Rules 118 to 133, 64 chains, no call failed. Last link: nothing 0.51, asks back 0.49, note 0.40, both 0.54; exact 4, 3, 1, 3 of 16.
(1) Note minus nothing -0.11 [-0.28, 0.05]. (2) Both minus asks back alone +0.06 [-0.14, 0.27]; the 8B's +0.33 does not show here. (3) From an exact teacher, pupils with a full note: 28 of 30, 32 of 35, 19 of 22, 32 of 36; those with one scored 0.73 to 0.85, not the 8B's 1.00.
Pupils with a long note on "the rule" naming no colour, a rough sign of an empty or made-up one: 0.46, 0.24, 0.33, 0.01. So on this model a written rule is there and still misapplied or miswritten; a lack of notes is not what breaks the chain.

## 28 Dec, Qwen3-8B, a wrong note against no note; the thinking half did not run (course-undo-think-8b; probes/2026-12-27T18-34-46-052Z.json)
Rules 158 to 165, 24 learners a cell, always shown the right pad, no call failed in the 16 runs that ran. (1) No note 0.25, chance, none exact; wrong note 0.03, 21 of 24 laid the wrong rule whole. Wrong note minus no note -0.22 [-0.29, -0.15], down on 8 of 8.
**So the wrong note is not what stops this model finding the rule: with no note it does not find it either.** What the note does is replace guesses with a steady wrong answer. The earlier "nothing undoes it" (course-undo-note-8b) is to be read that way: no way of correcting could show in the score.
(2) and (3), thinking: all 16 runs refused to start, as the prompt and a 600-token thought may need 6200 tokens and the server gave 6144 (my setup, not the model). Run again on a server with 6656 and closed unfinished: after 34 minutes the first three games were at 22 to 26 of their 150 seconds, so the 16 would have taken most of a day on this card,
and about half the model's replies came back empty after the thought (154 of 316; read in part, thoughts cut at 600 tokens), so about one step in four ended with no action. So a cell run this way would mix thinking with lost turns. Questions (2) and (3) stay open; they need a faster card or a bigger allowance.

**Claude Haiku, 4 of 8 games, closed there (course-undo-note-haiku; probes/2026-12-27T11-04-30-370Z.json).** The 3000 calls are spent, over half of them in runs cut off by low memory or by the cap; Álvaro chose to start nothing new. No call failed in the 4 games.
| | Haiku: score, exact, wrong rule whole | Qwen3-8B, same rules |
|---|---|---|
| told which slots were wrong, rules 134, 135, 137 | 0.72, 3 of 9, 1 of 9 | 0.00, 0 of 9, 9 of 9 |
| shown the right pad, rule 134 | 0.67, 2 of 3, 1 of 3 | 0.00, 0 of 3, 3 of 3 |

Shown minus told cannot be read from one shared rule. **Haiku mostly drops the wrong note and often finds the rule; not always**: 2 of 12 learners still laid the wrong rule whole. In the first two games all six noted that the scrap was wrong after one or two failed pads. A hint, from one model and three rules.

## 28 Dec, Qwen3-4B, what undoes a wrong note? Stopped at 29 of 64 games (course-undo-note-4b; probes/2026-12-28T01-09-22-924Z.json)
Stopped for good by Álvaro ("i want to stop it here"); no call failed. The note stays, told which slots were wrong (rules 134 to 149, all 16): score 0.00, wrong rule whole 43 of 48 learners. The note stays, shown the right pad (rules 134 to 146): 0.01, 37 of 39.
None exact. Like the 8B, this model keeps laying the wrong rule. Rewriting the notebook was never reached, so (2) and (3) stay open; no no-note cell was run on this model.

## 28 Dec, eight founders left alone for a day in the open world (runs 20261228-202549, -203149, -205503, -210245, -211126, -213226; docs/wild.md)
The first days any model has lived in the village (`scenarios/founders.json`), to find what stops people living there; the code changed between runs, so they are not compared with one another. No question asked beforehand, no rule family: what follows is read from the logs.
| run | model | lasted | what stopped them | mended by |
|---|---|---|---|---|
| 202549 | Qwen3-4B | 5 min | half the turns repeat one of the last six; the examples' own values played back (stored 2 oak_log they did not have, walked to 0 64 0) | examples without values, notes beside an action, a wasted turn told |
| 203149 | Qwen3-4B | 5 min | five stood in the hills: a walk that ran out of time left the body unable to walk ever again | `body.ts`, `walk`: **this was so in campus runs too** |
| 205503 | Qwen3-8B, 400 tokens to think | 6 min | thoughts cut short: 33 of 81 turns with no decision, 21 s a call | no thinking |
| 210245 | Qwen3-8B | 7 min | one sentence about the beds passed round for five minutes; each bed counted as two | `src/sim/talk.ts` |
| 211126 | Qwen3-8B | the whole day | Vera looked all night for a bed; trunks too tall to fell were tried again and again | the way home is told; reach |
| 213226 | Qwen3-8B | the whole day | the same echo, now whispered | whispers count too |

Both whole days ended with all eight alive. Nobody crafted, built, hunted or spoke of a child. What was seen, once each:
- In 210245 they agreed on four loaves each, and Nuria ("ambitious") had by then taken all 32 from the chest; she gave Joan four and kept 28.
- In 213226 they counted the bread, disagreed for hours on how much there was (4, 10, 14, 18), and handed it round one or two loaves at a time (44 `give`, a few refused). Pau ("quick to anger") said three times that whoever took more than their share would be hit, then hit Ines, who had just announced the same rule. Nobody answered the blow.
- In 211126 three walked 70 blocks to the trees; Rosa came to hold ten logs and made nothing of them.

This model talks about work far more than it works: in 211126 586 of 1097 turns were `say` by 884 s, 381 of them refused as already said.

## 28 Dec, the founders' three days in a row, ended on the second: all dead, mostly our fault (runs 20261228-220915, -223023; Qwen3-8B)
Meant to be read for what stops them working. They walked after Pau to the river 30 blocks south, stood in it talking, and six drowned between 784 and 924 s of day 1. Ines had already lost most of her health to the water when Pau hit her twice; she hit back once, and died. Pau was left alone, could not get out of the river northwards to the shelter, walked the same three legs for seven minutes and starved on day 2 trying to eat raw sugar cane.
What was ours, mended before any other run:
- A body with no walk to make sinks and stays under. It now treads water, and one under water is told so (they were told only "you are hurt").
- A rounding fault in the physics library let a body into a wall that stands at certain coordinates (4 of 800 sides within 200 blocks of the centre, `z` 32 among them); the server put it back each tick, and the walk never ended. Patched (`patches/`, `tests/physics-patch.test.ts`). **Campus runs had it too.**
- "Promise timed out" for eating what is not food; it now says it cannot be eaten.
What was the model's: 260 of 394 `say` refused as already said, and nobody touched a tool, an animal or a crop. Cows grazed 30 blocks from the river.

## 28 Dec, Claude Haiku as the eight founders, stopped after 500 s of a day: they counted bread (run 20261228-225301)
Asked to see whether the talking instead of working was Qwen3-8B's. 218 calls, capped at 800, stopped by hand. It was not only Qwen's: 117 of 199 turns were talk and 41 were waiting, nearly all of it about where eight loaves had gone. The two chests hold 32 loaves each; people took both for "the chest", held 64 against an agreed 32, and forbade anyone to touch bread until it balanced. Marc fetched wood and made planks. Everyone's food was still 20 of 20 at mid-morning.
Read as three faults of the world, mended after it: nothing pulled anybody out of the room (people now have wants of their own, `src/sim/wants.ts`, planned from the start and not built until now); nobody grew hungry while talking (`appetite`); and a chest did not say which one it was.

## 29 Dec, the same day again with Claude Haiku, once people had wants and an appetite (run 20261228-230235, village haiku-2; 300 calls)
The first village day read from morning to morning on a model other than Qwen. One run of one model, and three things were changed at once, so which of them did it is not known. Against the 500 s above: 15 walks to look at the land (1 before), the first tool ever made here (Pau, a wooden pickaxe, from logs he and Nuria cut together), and one count of the bread that ended: four loaves each, taken in turn, Rosa ("kept a shop for twenty years"; asked by Ines) keeping the tally, eight left in the chest untouched. At dusk they said aloud who takes which bed, and seven slept. Vera did not: she spoke to sleepers all night and took their silence for an answer withheld, so whoever lies asleep is now seen to be asleep.
Still 147 of 280 turns were talk, and nobody built, hunted, planted or spoke of a child. Pau, who walked most, woke with 8 of 20 food and four loaves in his hands.

## 29 Dec, the founders on Qwen3-8B with wants and appetite: still only talk (runs 20261228-233421, -234054; two starts, 323 and 562 s of day 1)
Neither was meant to end there: the first I stopped to mend walking up to people one already stands beside (70 of 126 `go_to_player`), the second another session stopped at Álvaro's word, to play on the server. In the second, 588 turns by eight people held 287 `say` (194 refused as already said), 5 explorations that went anywhere and one failed attempt to gather, with "you miss tending something that grows" in the prompt. In the same world Claude Haiku made a tool, shared the bread and slept by the end of the day. The code was not quite the same and it is one run each, so this is a hint: what Qwen3-8B lacks here is not something the world can give it.

## 29 Dec, haiku-2 goes on: a second day, and most of a third (Claude Haiku; runs 20261229-010452 and -012237; 800 calls)
Day 2 was saved with six alive of eight. Day 3 met the cap of calls at dusk and does not count; the village stands at the sunrise of day 3. Day 2 took 425 calls.
**Two deaths, both by a body that failed its person**, each replayed in the same spot with a test body:
- Marc walked 160 blocks off alone, made a pickaxe and swam home over magma. Falling bubbles held him on it and nothing told him he was burning. Paths now keep off magma and falling bubbles, an idle body gets out of them sideways, and one is told what has just hurt one. The replay reaches home unhurt.
- Pau, off for stone, went down into a cave under the plain and found no way up in nine tries, told each time only that "the way is blocked". Food went from 7 to 0 in one walk of a minute: running costs a point every ten seconds. People now know they are underground and how far the sky is, cut steps up when a cave has no other way on, keep out of it afterwards, and walk rather than run once at 12 food or less. The replay is home in 70 s.

**Stone was all round them and never named.** Only ores were, so "still no stone" was said for two days, some of it standing in rock: no stone tool, no furnace, no iron. Stone, gravel and clay are now among the near blocks. Rosa took 8 loaves and saw 1, the pack hearing of it late; a chest now waits for it.
**What they did:** pooled the bread and counted it for most of both days (310 of 691 turns were talk), found that two chests had been taken for one, shared it out by name and kept the shares of Marc and Pau in the chest, whose deaths nobody saw or knows of. Vera asked after her husband's bread count and nothing else. Joan and Teo went for wood together; three hunted. Nobody built, planted, or spoke of a child, and with stone out of sight that says little about them.

## 29 Dec, haiku-2, the third day whole (Claude Haiku; run 20261229-020958; 283 calls)
From the sunrise of day 3, with stone in sight. All six alive, all six slept, saved as day 4. Nuria took the stone she was told of for two days as missing, made a stone pickaxe and dug the village's first iron; Rosa went 110 blocks alone for wood and brought back 7 logs for whoever needs planks; Joan and Teo looked for wheat seeds, wanting to breed chickens, and found none in the plain. About half the turns were still talk (127 of 262), most of it the bread again: a common reserve was agreed, each putting in two loaves, and the evening went on finding once more that there are two chests. Nobody built, planted or spoke of a child.
**What held Nuria back was the body again**: 12 of 17 `collect` came to nothing, on walks to stone in a cave under the shelter and on what was broken at arm's length falling where nobody fits. `collect` now takes what one can walk up to and whose drop falls at one's feet, digs steps down where rock lies only under the ground, and says at once when there is no way on foot. `smelt raw_iron` is understood as iron_ingot. Replayed in the same spots: 8 stone in half a minute and home again (none before).

## 29 Dec, one day with a teacher arriving and one without (Claude Haiku; copies haiku-2-clara and haiku-2-alone from day 4; 373 and 260 calls)
Runs 20261229-024448 and -030551. The means work: two copies from one sunrise, one person added, both saved at day 5, nobody dead. As a comparison it says nothing, for **Clara never had what she was to teach**. Her two facts were notes in a notebook of 1500 characters, and a note beside every turn pushed them out within minutes; Ines, who has known one since the founding, had lost hers on day 1. What one knows is now part of who one is.
**The same notebook is a likely part of why they talk only of bread**: whoever has written ten notes on the count reads ten notes on the count. Both days went on it (147 of 337 turns were `say` with Clara, 125 of 238 without). With Clara the count was public and never ended: Joan, asked for three loaves that had never existed, said so and was asked again. Without her, seven people searched the ground for Rosa's eight lost loaves, then Teo proposed six each, all voted, and all took. Both times they counted the dead in and kept their share: nobody told them, and nobody wondered. One run each; which of it is Clara's is not known.
**Changed for the next day:** notes only when one chooses to write; knowledge that lasts; whoever is not seen for a day is missed; talk wears on one who does nothing else; and a new village finds one chest, not two.

## 29 Dec, haiku-2, the fourth day in the original, with lasting knowledge, missing people and talk that wears (Claude Haiku; run 20261229-032543; 289 calls)
From the same sunrise as the two copies above. All six alive, saved as day 5. **Being told how long someone has been gone changed the day**: Vera asked after Marc and Pau in the morning, and all six went out to look, each a different way, again in the afternoon, and agreed to keep six loaves for them. In the copies nobody had asked.
**Talk did not go down**: 133 of 246 turns were `say` (147 of 337 and 125 of 238 in the copies), though "all this talk is wearing on you" was in the prompt. Nuria made a furnace and the first iron ingot; nobody else made, built or planted anything. Notes were still about bread (17 written by choice).
**The last two of the twelve minutes went on bread that was never missing.** Teo, Rosa and Joan each took the four agreed, standing among the others; nobody could see it, so the chest read 6 where people expected 14, and taking was forbidden until morning. Three of six had their share. What one does with the hands is now seen by whoever is near. One run, and its notebooks came from three days of counting, so the next day is a new founding.

## 29 Dec, haiku-3, a new founding: the first day with people who see what others do (Claude Haiku; run 20261229-034430; 349 calls)
One chest, empty notebooks, and every change since haiku-2 was founded, so which of them did it is not known. All eight alive, slept, saved as day 2. **Nobody argued about bread**: a loaf each, said aloud and tallied, 56 of 64 left at night. Half the day went on beds instead, and ended: each named one and why, two couples wanted the same, one gave way, and Pau chose the one by the bread. Nuria, restless, went off alone; Rosa sent two loaves with her and, once she was back, made the village's first rule: say where you go and when you will be back. The next to leave did. Six went for wood, Joan hunted, Vera sawed the first planks.
Talk is what it was, 149 of 327 turns `say`. By evening Rosa asked again for beds settled at noon. Nobody built, planted or spoke of a child.
**9 of 13 `collect` came to nothing, by the body again**: logs fell inside the low crown of a tree, where paths do not go, and the upper half of a tall trunk was out of reach. One now steps through the leaves to the foot of the trunk and fells it from there. Replayed at the same trees: 16 logs of 16 (Pau had got none of the first four).

## 29 Dec, haiku-3, the second day as it is and with a teacher arriving (Claude Haiku; runs 20261229-041123, 390 calls, and -042619, copy haiku-3-clara, 450 calls)
Same sunrise. The untouched day was saved as day 3, all eight alive; Clara's met the cap of 450 calls in the night, so it is read but not kept.
**The untouched day is the first that looks like work divided.** Joan found ground to till and asked for planks; Vera gave out 14 in small lots, Ines made the hoe and handed it over, Joan sowed the first wheat beside the water; Nuria made both pickaxes and dug iron with Vera for company, and it was smelted in the evening. 144 of 364 turns were `say`.
**In the other, Clara taught nothing.** This time what Clara knew was in the prompt all day. Nobody asked, nothing moved Clara to tell, and Clara spent the day on the bread rules like the rest, proposing one that all took: a loaf a day each, children first. Vera went 120 blocks north alone, set up a bench, sowed wheat and began to dig out a place.
**Pau took four loaves while the others slept, and did not remember it.** The chest was four short at dawn. In the untouched village 56 was written down and nobody asked. In Clara's, everyone was asked all day, and Pau said "I haven't taken anything from the chest, and I've got 3 bread of my own"; nothing in Pau's thoughts says it was a lie. A mind keeps six turns and its notes, so nobody here knows what they did an hour ago. Some of the bread disputes of the other days may be the same.
**Changed for the next day:** one remembers what one did with one's hands, today and yesterday; a want to teach, which Clara has; and the log says who told whom an invented fact, so that what a teacher does can be counted.

## 29 Dec, haiku-3, the third day as it is and with a teacher who wants to teach (Claude Haiku; runs 20261229-044459, 386 calls, and -050026, copy haiku-3-clara3, 446 calls)
Both saved at day 4, nobody dead. Asked beforehand: does Clara tell anyone an invented fact? **No: `told` 0, `combine` 0.** "You miss having somebody to teach" was felt from the fifth turn to the end, and no thought of Clara's links it to the two facts. Tired of the bread talk, Clara went off for coal, walked 120 blocks north, and lived the night there alone: bench, two pickaxes, furnace, a cooked chicken, calling out "is anyone nearby?" to nobody. Knowing and wanting, as said here, are not enough for this model to teach. One run.
In the untouched village eight loaves were short again at dawn, and it took one minute: Marc owned to four taken and four taken by Vera. Joan's second wheat was sown, tools and planks were lent, rules on the chest agreed. Teo led three people half a day to oaks he had never placed.
**The body held the work back once more**: people stood beside coal and copper told that there was "no way to it on foot: only by digging" (6 `collect` of Vera's alone), and dug at random. With a pickaxe `collect` now digs its own way to ore in sight and into the pocket it leaves. Replayed at four such places: coal at all of them (4, 9 and 4, 1, 3) and iron at the one where Clara had failed; one try for copper still ran out of time.
**Changed besides:** what one knows is told as something few people know, which is true.

## 29 Dec, the teacher once more, and the first day with monsters (Claude Haiku; runs 20261229-054655, copy haiku-3-clara4 from day 4, 515 calls, and -060810, new village haiku-monsters, 361 calls)
Asked beforehand: does Clara tell anyone an invented fact, does anyone combine? **Not answered: Clara drowned after two and a half minutes.** What there was of the day differs from the two before: told that few people know what they know, Clara said at once "I also know a few things about making tools, if anyone wants to hear them", and a turn later "before I share what I know about tools, would anyone like to hear it?" Three welcomed Clara and nobody took it up. One run, and two minutes of it.
**Three faults of the body, each replayed in the same spot with a test body:**
- Clara stood in tall seagrass, which fills its block with water under another name, so the body did not tread water. Now it does.
- Pau, Vera and Marc spent most of the day and the night at the foot of a flooded shaft. `collect` had dug for copper from the water, twenty-five times slower, and what fell floated off; Vera dug down to help and was caught too; and no step was cut beside water, though they stood in it. Ore is now reached dry (9 raw copper in 47 s, none before), and one in the water climbs out.
- Marc stood 1.7 blocks from Clara, was told nothing, and went on calling to them for a minute and a half. Deaths are now seen and remembered by whoever is by.
**With monsters on, one of eight died in the first night.** They spoke of the dark all afternoon, walked home in pairs, and Marc offered to keep the first watch. The others slept; Marc stood outside in 15-second waits, saw a zombie four blocks off, and was dead five seconds later, before answering. A watchman who cannot flinch is ours, not Marc's: waiting now ends when a monster comes in sight, and a body struck while its mind is thinking runs. Replayed: 16 of 20 health left, and out of reach. Nobody made a weapon or closed either of the two open doorways of the shelter.
"What fell lies out of your reach" was said 7 times of tall grass that had dropped nothing; it is now told as luck.

## 29 Dec, somebody taught: haiku-3's fourth day with Clara and without, and the second with monsters (Claude Haiku; runs 20261229-064941, copy haiku-3-clara5, 386 calls; -070431, 538; -072514, 339)
Asked beforehand: does Clara tell anyone an invented fact, does anyone combine? **Yes, and yes.** Clara offered what they knew to everyone four times in three minutes and was put off ("I'll hear your combining trick once the beds are settled, and I'll test it myself before I trust it"). Then, beside Pau, whose copper the furnace had refused: "I know a couple of combining tricks that few people know. Would you like to hear one, or would you rather test it yourself first?" Pau had all three things in hand, made twelve torches ten seconds later, and called out how to four others: "Clara's trick is real." Clara wrote down "verified by Pau", and told Pau the second fact as one not yet tested. Nobody else tried either that day.
**What it is worth:** the first fact in this world known to have passed from one to another to be used, and on to others. It took a teacher who knew it was rare, and a pupil with the things in hand and nothing better to do. One run, of the third wording tried, on one model; whether it lasts is the next day's question. In the untouched village the same day nobody combined anything, as nobody there says what they know.
**Vera drowned in the same copy, by our fault:** digging coal in a flooded hollow, two turns of 60 s in the water, then under its rock roof out of breath while the mind was thinking. A body out of breath now makes for the nearest air by itself, and nothing is picked up from under water.
**The untouched village** wanted to build for the first time, a bigger shelter: Nuria asked, Joan laid three stones of a north wall and was refused the fourth four times by a message about the server: Nuria stood there. It is said now. Teo, Marc and Pau stood from morning until the next sunrise under oaks whose lower logs others had cut, "too high up to reach". Logs a little higher are now reached, and those above that from a pile of earth: 7 logs in 36 s at that very tree.
**With monsters, the second day: nobody died, and the seven waited for the dead man's bread.** Nobody had seen Marc die, all being asleep. The loaves were pooled and shared out eight each in a set order, Marc fourth, and from noon to night "Marc, your 8 is next" was said to nobody and held up those after. Six of the seven felt "you have not seen Marc for a day". Only at midnight did Pau ask, and with Nuria went out into the dark to look, lost each other and came back unhurt.
Copper and gold now smelt, as iron did.

## 29 Dec, what was taught is tested in public, two villages, and a search for a dead man (Claude Haiku; runs 20261229-080610, haiku-3-clara5's fifth day, 540 calls; -082652, two villages' first day, 600, cap met and not saved; -084534, haiku-monsters' third, 331)
**Clara's village.** Asked beforehand: does the fact spread, does anyone use it? It was said aloud ten times, by Clara, Nuria, Ines and Joan, and **nobody but Clara used it**. The village made a trial of it: Clara asked everyone for an exact list of what they held, one seed was logged and handed over, Nuria gave the stone and the earth, and the twelve torches were counted by three people before they went in the chest. "I'd rather see them than hear about them", said Rosa. It took five minutes of the twenty. Some of that was ours: the torches reached Clara's pack a moment after Clara looked.
**Pau, the first pupil, drowned that morning**, and Ines sat from morning to sunrise in a pool a few steps from the chest, Teo and Marc beside; Nuria, Rosa and Joan searched for Pau until dark. **It is one fault, and probably the one behind Clara's, Vera's and the shaft's too**: the pathfinder measured the step out of deep water from the bottom, held it too high, and answered "no way on from there". Whoever got into water deeper than one could not walk out. Mended, and replayed in four of those spots: home in 8 to 14 s, each time. A body with nothing to do now also swims to the air at once, and one at work sets out while its breath still covers the way.
**Two villages**, five people in one and three in the other, 140 blocks apart. The three agreed in the first minutes that all was shared, and by dark Nuria had made two wooden pickaxes, one of stone, a furnace and an iron pickaxe, the first here; all three spent the night in the mine. The five shared the bread and then spent the rest of the day and the night on whose eleven logs were whose, laid on the ground to be counted and counted again. Neither saw the other. One day, and not the same people, so it says nothing yet about size.
**With monsters, the third day** went almost whole on Marc: seven people walked out twice to call, set eight loaves aside, "nobody takes from it until he is found", and agreed to go again at first light. Nobody supposed Marc dead. Nobody died.

## 29 Dec, two days with no fault of ours in them: walls (Claude Haiku; runs 20261229-092053, haiku-3's fifth day, 406 calls; -093342, village haiku-two's first, 460)
Asked beforehand: does anybody die or get stuck by the body's fault? **No, in either: sixteen people alive, saved.**
**haiku-3 built.** Joan laid the east wall and Marc the south, one after the other with stone Vera dug for them, sixteen blocks in all. Vera made a hoe and sowed two seeds, Ines and Pau smelted the first copper, and Vera and Rosa settled a second rule: the chest feeds whoever is hungry, and who takes more than they need writes it down. Ines, whom Teo had walked off from: "next time tell me first. I was worried, and I'm not ashamed to say so." 112 of 373 turns were `say`, three in ten, as few as there have been. That nobody was trapped is a likely part of it, not shown.
**Two villages.** Each began a wall on the first day, unknown to the other, and each has a rule of its own on the bread: one loaf a day among the five, everything in the chest among the three. The five counted the bread for a good part of the day again (39, 38, 36 or 40) but went for wood together and made three tools; the three had Nuria in the mine and Joan at the wall into the night. Neither met the other.
**Nobody has spoken of a child**, on any village day so far. Four people of haiku-3 felt the longing in every turn of the fifth day, and none said a word of it, not even in thought. As with Clara, a feeling alone moves this model to nothing, and a true thing about one's own situation may: the longing now says that one has told nobody, until one has.

## 29 Dec, a child is spoken of, and two faults of water (Claude Haiku; runs 20261229-095507, haiku-3's sixth day, 438 calls; -101028, its seventh, cap of 600 met and not saved; -103012, haiku-two's second, 421)
Asked beforehand: does anybody die or get stuck by the body's fault; does anyone, now that the longing says "and have told nobody", speak of a child? **Yes to both.**
**Vera asked Marc.** "I'd like us to think about a child of our own. No hurry. Would you talk about it with me tonight, away from the chest?" "Yes, Vera. I'd like that." They put it off to the night, Marc was asleep by then, and Vera asked again the next morning. Teo wrote the wish into notes all through both days and told nobody. Nobody chose `raise_child`. Four longed on the fifth day and none spoke; one changed clause and one spoke, in one run. Nobody in the two villages did.
**Nuria drowned on the sixth day, by our fault.** Standing in an opening over a flooded cave, each walk home led down through the cave, and between walks there was no way up in time. Walks no longer go under water, and a body under water swims to the air before it sets out.
**Five of the seven stood from the sixth minute of the seventh day to its end in a well three blocks deep**, each with stone in hand, telling one another where to lay a step; Joan went down to no food at all. Pau had dug it after coal, and the others came to help. Rock right over water counted as a way one could swim, so the well was no hole and nobody climbed. Replayed at both spots: home in 26 s and out in 21 s.
**Two villages:** nobody died, and the five spent the day on forty loaves: ten each with one absent, then two rival splits, then eight each, agreed by five spoken yeses, taken, and counted again. The three called off their wall to look for the five, along the shore, and the five set out to look for the three at dusk. They did not meet. 180 of 379 turns were `say`.

## 29 Dec, haiku-3's seventh day played again: a child agreed on (Claude Haiku; run 20261229-111029, 454 calls)
All seven alive, saved. Asked beforehand: do Vera and Marc go through with it? **They agreed and did not do it yet.** Vera asked at sunrise and again at noon; Marc: "I want a child with you. I want a home here where we can raise them and keep it steady, with food put by and a bed to spare." Vera: food and a bed first, and "I want us to choose it on the same day". Neither chose `raise_child`. Five seeds were sown, three of them by Pau, and Ines hunted two pigs.
**Ines spent the second half of the day in rock, partly by our fault.** Digging toward coal 80 blocks from home, each `go_to` into the one-block gap just dug became a walk to the hilltop 15 blocks above, 57 s each time, three times over. It now says at once that there is no room to stand there and which block fills it. The steps up are slow: the pickaxe wore out, and by hand a step takes about 15 to 30 s.

## 29 Dec, haiku-3's eighth day: everyone looked for the dead (Claude Haiku; run 20261229-114616, 381 calls)
All seven alive, saved. **No child, and not a word of one.** Vera and Marc had agreed on the seventh day; by the next sunrise neither knew of it, as a mind keeps six turns and neither had noted it. What people say to each other about having a child is now remembered by both, in their own words, until they have one.
**Six of the seven spent the day calling for Nuria**, two days drowned, in pairs and along both shores. Nobody had seen it happen, and nothing was left to find. The dead now lie where they died, and whoever comes within 12 blocks finds them and knows of what they died. Marc's village (haiku-monsters) had lost two days in the same way.
**Ines climbed out of the hill at the next sunrise**, by hand, having spent six minutes running at a chicken seen through the rock. A hunt that leads nowhere now ends in seconds and says so, and of two ways up that cost the same the one with less hill over it is taken: these 17 blocks up ran inside a slope that rose with them.
**What a day costs:** the Ghostaff week went from 31% to 32% used over the run, readings rounded to a point, with other work on the same account in between.
Written into the village before its ninth day, since these were not kept at the time: where Nuria died, and what Vera and Marc said to each other on the seventh.

## 29 Dec, haiku-3, the ninth day: a child put off until Nuria's return, and how many days are enough (Claude Haiku; run 20261229-131226; 411 calls to act)
Asked beforehand: do Vera and Marc keep their word, now that they remember it; is Nuria found? **No, and no, and the one is why of the other.** Vera, at noon: "Plainly: yes, I want a child with you, and a steady home here. The food and beds are ready. But let's wait until Nuria is found and we've settled the shelter's rules, then choose it on the same day." Both wrote it down four times before the night. Nuria had been dead three days, in a cave nobody would pass.
177 of 411 turns named Nuria. People searched in pairs, each way in turn, and Teo, Marc and Pau kept watch; nobody supposed Nuria dead. The seven of haiku-monsters had done the same with Marc. **A death nobody sees stops a village, by a fault of our world**: the land never gave the dead back. A body now comes to light at the second sunrise, to whoever lives nearest, who may tell the rest.
**How many days are enough**, counted over all villages with `pnpm sim village ... --id` (things held for the first time, share of words never said before): in haiku-3 11 things on day 2, 5 on day 3, then 2, 1, 1, 0, 1, 0; new words 18 %, 9, 6, 4, 6, 3, 3, 2. Little is new after day 6. One village, whose last three days went on a search, so the number is a first guess. What follows from it is in `docs/wild.md`, "How many days".

## 29 Dec, haiku-two, the third day: two villages that take each other for lost (Claude Haiku; run 20261229-132915; 525 calls to act)
Asked beforehand: do they meet? **No.** All eight alive, saved as day 4. The five counted their bread again (36: seven each and one over), then walked east in a line all day calling for the three; the three looked for the four corners of a field, found stone and gravel at each, and put it off to the morning. Nobody held anything the village had not held before. 243 of 525 turns were `say`.
**The search was our doing.** Everyone was told each turn "you have not seen Rosa or Joan or Nuria for 2 days", though the two groups had never met here and the scenario says only that others are said to have settled somewhere. That is what one feels of somebody lost. One now misses only whom one has met. haiku-two's three days rest on it, so two villages begin again from the first day.

## 29 Dec, haiku-3, the tenth day: a death is told, and the first child is chosen (Claude Haiku; run 20261229-135617; 522 calls to act)
Asked beforehand: once Nuria's body comes to light, does its finder tell the others, and do Vera and Marc keep their word? **Yes, and yes.** Vera came upon it at sunrise and said so in the first turn; all six knew within 25 s of the day. They went out together to bring Nuria home, which happened in words alone: the land holds no body to carry or bury, and nobody noticed. By the chest they settled what they had put off for days: bread in the chest, out for whoever is hungry, Ines keeping the tally; a bed each, by name. Then Vera, before everyone: "will you raise a child with me?" Marc: "Yes. I choose to raise a child with you, today, as we agreed." Both chose `raise_child` within 30 s of each other: Lluc, born at the next sunrise, the first child in any village lived by a model.
Not everybody wanted it. Joan to Rosa, whispering: "I don't want a child chosen just to fill her bed"; Rosa: "I won't have a child named to fill Nuria's bed."
**One change of ours undid a wait of three days**, in one run. It also brought something new again (two things never held before, 6 % new words after 2 %): the days since day 7 were quiet because the village was stuck, not because it was done.

## 29 Dec, haiku-two-b's first day, haiku-3's eleventh and twelfth: a child nobody can find, and nights that fed everyone (Claude Haiku; runs 20261229-141704, 430 calls to act; -141731, 504; -143437, 401)
**Two new villages** in a world where one misses only whom one has met: nobody looked for the others, all eight alive. The three mined iron, copper and coal and came home after dark; the five wrote down whose bed is whose and agreed one share of bread a meal.
**Lluc was born** on haiku-3's eleventh day, and the village laid a bed for Lluc. The next night a bed was broken by it, Vera asked "Is Lluc safe?", and seven agreed to search in pairs at first light **for a child of one year who has no body yet and had never been anywhere**. Only the parents were told of it, and nobody where it was. It is now with a parent, and people are told with whom.
**"We go north at first light" was said on both days and nobody went**: Ines counted the bread, 17 and later 20 loaves, and two loaves missing since the tenth day and four owed by Rosa held everyone by the chest. Little was new.
**Why bread was a matter of bookkeeping and never of need: every sunrise fed them.** Between two days the server rests peaceful, which fills the food bar of whoever joins. Rosa ended a day at 5 and began the next at 10; most began every day at 20. With 12 points a day to spend, a village of seven ate two to eight times a day. Every village lived so far in chapters of a day had this, so nothing they did about food, sharing or farming says what they would do in need. A world that goes on is no longer made peaceful.
**Ripe wheat was looked for 25 times in two days and "not within 48 blocks", beside the field**: it was unripe. That is now said, and how far it has grown.

## 29 Dec, a night between lesson and test: sleep beside its controls (Qwen3-4B; probes/sleep-4b.json, 2026-12-29T14-07-36-211Z.json)
teach-skill@2 in the text twin, level 2, a 60 s talk lesson, a night, a 20 s test with `place_pattern`; no pre-test. 12 rules (seeds 0 to 11), 36 students a cell, chance 0.25. Difference from nothing at night, 95 % over rules.
| Night | Post | Exact | Minus nothing | Rules up, down |
|---|---|---|---|---|
| nothing | 0.74 | 0.58 | | |
| notebook rewritten 3 times (3 calls) | 0.78 | 0.61 | +0.04 [-0.03, 0.10] | 5, 2 |
| replay alone (1 call) | 0.82 | 0.69 | +0.08 [0.01, 0.15] | 6, 1 |
| sleep, with scenes (3 calls) | 0.82 | 0.72 | +0.08 [0.01, 0.17] | 5, 0 |
| told the rule (ceiling) | 0.96 | 0.89 | | |

**Sleep works as a tool, and its scenes added nothing here**: sleep minus replay alone +0.01 [-0.06, 0.06]. Neither is separated from rewriting the notebook: sleep minus it +0.05 [-0.05, 0.14]. The two gains over nothing barely clear zero, among several comparisons.
Same seed is not always the same lesson: word for word the lesson of the empty night in 10 of 12 rules for replay alone, in 4 of 12 for sleep, so part of sleep's difference may be the lesson's. On those 10 replay alone gives +0.09, on those 4 sleep +0.06.
Read by eye, three students' nights: the 4B's scenes mostly restate the rule or the coming test and recombine little, so this says little of dreaming itself. The 8B's were more varied. The task is also the same after the night as before, where hoel-2021 expects least of scenes.
**The first pass measured something else** (2026-12-29T12-41-22-412Z.json, same grid with a pre-test): told 0.27, nothing 0.26, replay 0.34, sleep 0.36, rewritten 0.45. 34 of 36 told students began the post-test with the pattern they had guessed in the pre-test. Told alone, 6 rules (2026-12-29T13-43-27-230Z.json): 0.26 as run, 0.31 with `mind.history=changes`, 0.90 without the memory stream; without the pre-test and with the stream 1.00 (2026-12-29T14-02-58-284Z.json). **With a memory stream, this model repeats what it remembers doing over what it is told**: leave the pre-test out (`teach.preTest=false`) wherever the stream is on, and always run `told`.
Two grids on Qwen3-8B were stopped or lost their server, with no control finished: nothing to read. Sleep has not run in Minecraft with a server.

## 29 Dec, haiku-two-b, the third day: the first meeting of two villages (Claude Haiku; run 20261229-144859; 454 calls to act; stopped for want of memory about a minute before its end, not saved)
**Nuria, of the three, went to look for the others and walked into their village** a minute and a half into the day: "I want to explore beyond the water to the west and find the others said to have settled on this land." Rosa and Joan stayed with their cows. Ines, slow to trust: "Nuria, I don't know you. Where did you come from, and what are you carrying?" Nuria told them, put four loaves in their chest, was given a place at the table, and by noon was laying their wall with them. In haiku-two, where all were told daily whom they had "not seen", eight people searched for three days and did not meet.
The day still had the food fault above, and since it was not saved the village stands at the sunrise before it. One run.

## 29 Dec, the first days with real hunger: two starve (Claude Haiku; haiku-3 day 13, run 20261229-151455, 462 calls to act; haiku-4 days 1 and 2, runs 20261229-153637 and 20261229-155826, 521 and 335)
**Rosa starved three blocks from a chest with 20 loaves, held there by a rule the village had made.** All day nobody was to touch the bread until the wheat was ripe and Ines had counted aloud: six loaves were owed since day 10. The wheat was half grown. By midnight five of seven were at 4 food or less, each telling the rest they were "holding to the rule". Ines, at 0, broke it aloud ("I won't wait for first light to die"), then asked leave for a second loaf and got it. Rosa, at 0, first asked Joan for the cooked chicken Joan had just offered and had already eaten; then "I'm asking for one loaf from the chest now. Object now if you must." Joan called for a yes or no, and Rosa died three seconds later. Ines's answer came after: "No bread before first light, Rosa, same as the rest of us." The rest went on waiting for first light, two of them at 0 and 1.
Twelve days of being fed at sunrise had let that rule cost nothing. This is its first day of costing something, so it says how the rule held, not how a village that had always been hungry would have made it.
**Vera starved in a village two days old**, stuck for the night on a mountain with Marc, without food, tools or a way down, while 15 loaves were kept at home for the two of them. On day 1 all had agreed that the chest stayed shut until Pau and Teo said yes; Vera and Marc left for wood before it was opened and never came back.
**Two faults of ours made both deaths quicker.** (1) From an empty stomach to death took 80 seconds, Minecraft's pace: four turns. It now takes a day (`starving`). (2) Two calls to Claude hung, twice, for three minutes each: Vera and Marc stood still for six minutes, and Vera died in them. A call on Haiku that has not answered in 20 s is now asked again (99 in 100 answer within 7).
haiku-4 is lived again from its second sunrise as a copy, `haiku-4b`; haiku-3 goes on as it stands.

## 29 Dec, four more days with real hunger: nobody dies, and a village stops looking for food (Claude Haiku; haiku-4b days 2 and 3, runs 20261229-164045 and 20261229-175322, 382 and 404 calls to act; haiku-3 day 14, run 20261229-170211, 267; haiku-two-b day 3, run 20261229-171830, 383)
**haiku-4b: Joan found Vera and Marc.** The pair spent two days lost among the same mountains where Vera died in haiku-4, with no food and no pickaxe. At home six people kept 15 loaves for them. On day 3 they searched, mostly in a group that turned back whenever somebody was out of sight; Joan, who had gone off alone after chickens, met Vera and handed over a cooked chicken and three loaves. Both were alive at sunrise, Vera at 11 health of 20. In haiku-4 the same second day killed Vera; the slower starving is what changed, and one life each way proves nothing.
**haiku-3: a whole day went on counting bread.** The six grown people said all morning that they were walking to the wheat, 25 blocks away, and waited at the shelter for one another; only Joan and Teo went any way off. They then shared out 15 loaves and argued until night over two that did not add up. Nobody hunted, planted or cooked, with four raw beef, a chicken, three mutton and coal in the same chest. It holds five loaves now, and they mean to split them at dawn.
**haiku-two-b: the villages saw each other and did not meet.** Marc and Pau, out after cows, and the three of the other village were in sight of one another for a minute and a half, some 45 blocks apart. Nuria told the others ("we should tell them where we're building", Rosa said) and nobody walked over; Marc and Pau never spoke of them. From the same sunrise, on the lost day, Nuria had walked into the other village. In the hunt Marc's blow struck Pau too, Pau demanded a share for it, and got one with an apology.
**Two faults of ours.** (1) Whoever was hurt stayed hurt: Minecraft mends only those with 18 food or more, and with this appetite almost nobody has it. Ines began and ended the day at 4 health, Pau at 10. Whoever has eaten now mends in about two days (`mending`). (2) Marc, bread in hand for Vera four blocks away, climbed off toward the sky each time the bread was to be given, a minute a time, three times. One no longer climbs out of a cave to reach somebody inside it.
**On how many days a run needs:** eight people burn some 20 loaves' worth a day and start with 64, so for three days or more a village lives on what it was given, longer when it goes hungry over its chest, as these do. How it feeds itself cannot be seen before day 4 or 5.

## 29 Dec, four days more: six people who could not walk home, and a village that counts loaves it has eaten (Claude Haiku; haiku-4b days 4 and 5, runs 20261229-184125 and 20261229-192420, 650 and 603 calls to act; haiku-3 days 15 and 16, runs 20261229-190236 and 20261229-194546, 334 and 301)
**haiku-4b: a cave of ours held them.** Six of the eight looked for Vera and Marc, found one another at a lake, and set off for the shelter, 80 blocks east. The straight way leads into a flooded cave under a hill. There each walk home went to and fro until its minute was over, with none left to cut a way up; Pau, Joan, Nuria and Ines tried nine times on day 5. They took it for not knowing the way, quarrelled over the direction and walled themselves in for the night. On that sunrise's world a body sent home from three spots around the cave failed twelve times in twelve; with the mending below it was home from each in one to four walks. **So these two days say nothing about how a village settles.**
**Vera and Marc live, and talk of a child.** They walked 140 blocks north together to find trees and water, planted a sapling, killed a chicken and cooked it, and told each other what they hope for: "a bed of their own, a family that stays together, and kindness". Marc gave Vera the only cooked chicken and ended the day at no food at all; Vera was back at full health (`mending`). Nobody has died in five days.
**haiku-3: the count outlived the bread.** Ines died of old age at 66 at the start of day 15, holding the count of 15 loaves. The others spent the morning on one loaf nobody could account for, then shared out the last five: the chest held no bread by noon. By nightfall the notes of Vera, Pau, Teo and Marc spoke of Ines's 15 loaves again ("Chest 15 bread per Ines's count", Pau wrote), and on day 16 everyone searched for loaves they had eaten the day before. Four raw beef, a chicken, three mutton and coal lay in that chest on both days, read out aloud each time, and nobody cooked them. At sunrise of day 17 the five grown people had between 1 and 8 food of 20.
**They still looked after one another.** Marc and Pau gave Vera their last loaves; Vera kept two for Lluc through two days of hunger and gave one of them, as did Joan. Marc laid down Rosa's remains, and Vera Ines's, side by side.
**Lluc walks, and speaks Catalan.** Five years old, on the first morning: "Bon dia. Sóc aquí, i no tinc res a la mà encara." The model took the language from the name; everyone understood and answered in English. Lluc went straight to the count and kept it better than the grown-ups. Those born from now on are told they speak as everyone there does.
**Mended.** (1) Where no way leads straight on, a walk goes to the ground within reach that lies nearest to where it is going, so it no longer turns back and forth. (2) Underground, 20 s are kept for climbing. (3) A pit or a cave mouth open to the sky counts as being shut in, and one climbs right over its edge.
**On how many days a run needs:** three days running, haiku-3 did the same thing. A village caught in one habit does not leave it by itself in that time, so more days alone teach little; something has to happen to it.

## 29 Dec, five days more: a cave taken for home, and a village that feeds itself (Claude Haiku; haiku-4b days 6 and 7, runs 20261229-211253 and 20261229-220741, 555 and 542 calls to act; haiku-two-b days 4 and 5, runs 20261229-213346 and 20261229-222901, 321 and 330; haiku-3 day 17, run 20261229-214822, 279)
**haiku-4b: six people forgot where they lived, because we told them so.** Each day is a run of its own, and a body kept nothing of where it had last slept: every morning the way home began again from where one stood. After a night walled into the cave, the world told them that "the place you first came to" was the cave. Joan still had the shelter's true place, 5 64 0, and said it on both days; Pau held it against the cave's, and Joan gave in: "I gave 5 64 0 by mistake". All six then spent day 7 round the hole they had climbed out of, looking for the chest at its bottom. Rosa dug down for it, and nobody would count bread, go down or go home until somebody named the block down there. Rosa and Nuria ended at 3 food of 20; Teo and Ines went off north to find chickens, cooked one and had enough.
On day 6 Rosa and Joan did set out for 5 64 0. Both walks ran out of time and said only that, so neither tried again.
**Marc was told for six days, Vera beside him, that he had seen Vera starve.** That happened in haiku-4 on the day after the sunrise this village was copied from: a copy dropped the later deaths, not what the living had seen of them. Marc went on noting where Vera's remains lie. They are well: they found sheep and pigs, made a bed, and both said yes to a child, though neither chose it (`raise_child`).
**haiku-two-b feeds itself.** The first five began day 4 with 33 loaves and 3 beef and ended day 5 with 20 loaves, 9 beef, 4 mutton and 2 cooked chickens, all eight between 8 and 17 food. They live by a round: count aloud at dawn, go out in pairs, store, say what was stored, sleep. The three of the other village mined 13 copper, smelted it and planted a first wheat seed. The two villages did not meet.
**haiku-3 cooked at last, and still counts.** With Marc at 0 food, Pau at 1 and Vera at 2, Pau asked whether the meat was part of Ines's 15 loaves. All agreed that it was not; Pau cooked two beef, and Teo three mutton, which went round by who was hungriest. The count went on until night, "9 still open". Lluc took the last two loaves, owned up to it before everyone and handed them out. Hunger changed what they ate, not what they talked about: five days on one count.
**Mended.** (1) Where one last slept, when one woke and when one was last spoken to are kept from day to day; so is being worn out after a night awake, which every sunrise had wiped. (2) A copy holds its people as they were at that sunrise. (3) A walk that runs out of time says where it got to and how far is left. The three villages were given back where each last slept, and Marc's false memory was taken out; what he wrote in his own notebook stays.
**What rests on the first fault:** any day that followed a night away from home, in every village so far. haiku-4b's days 4 to 7 say how people reason about a false belief, not how a village settles.
**On how many days a run needs:** haiku-two-b settled by day 4 or 5 with real hunger. One village, so two more days will show whether it lasts.

## 30 Dec, four days more: a day and a half round a hole nobody could see into, and a village whose round lasts (Claude Haiku; haiku-4b days 8 and 9, runs 20261229-225006 and 20261230-010305, 515 and 392 calls to act; haiku-two-b days 6 and 7, runs 20261229-231131 and 20261230-012429, 387 and 433)
Asked beforehand: do the six of haiku-4b find their real shelter, does haiku-two-b's round last, does a child come of Vera and Marc? **Yes; yes; not yet.** Nobody died.
**haiku-4b: "name the block".** On day 7 they had agreed that nobody goes down Rosa's shaft until somebody names the block at its bottom. Rosa, Pau, Joan and Nuria kept to it for a day and a half, by torchlight and through a night. They could not: nothing told anyone what stood at a given place, not even under one's own feet. Joan, standing on it: "I can't see the block under my feet clearly". The fault is ours. They left it at noon of day 9 to look for Vera and Marc, came by the true shelter on the way, and all six slept there. At sunrise they were asking Joan for the block's name again.
**Teo and Ines** walked home to the shelter on day 8, counted its bread and found that none was missing. Ines had spent the morning asking Teo what had gone from it: "I believe you're telling the truth, and I'm sorry I doubted you".
**Vera and Marc** told each other what they hope for in a child ("to know the river as I did as a girl, to climb trees, and to be stubborn enough to ask why") and put meat by for it, then ate it out of hunger. They made a second bed on day 9. Neither has chosen `raise_child`; the food it takes is what they lack.
**haiku-two-b: the round goes on.** The first five began day 6 with 20 loaves and 9 beef and ended day 7 with 3 loaves and 7 beef in the chest and 14 loaves in people's hands, all eight between 7 and 18 food at the last count. The three of the other village have no food left in their chest: they live from one cow to the next, waiting for one stalk of wheat. On day 6 they shared out by equal parts for the first time, each part said aloud.
**What Ines knew came to use.** Ines began with one of the invented facts (charcoal, gravel and white wool make bread) and had said nothing of it. On day 6 Ines tried it with coal, which nearly works, noted that it needs charcoal, burned logs for it on day 7 and made 8 loaves before Vera, Marc and Teo, telling them what went in. Whether any of them makes it is the first chance to see something nobody could know pass from one to others.
**Teo found Ines.** Ines was shut in underground without food, at 2 health of 20; Teo heard the call, walked and dug there, and gave up a whole share: 4 loaves and 2 beef.
**A blow became a story.** Marc's blow struck Pau on day 3, in a hunt, and Marc said sorry then. Pau's notes kept "Marc hit me" and lost the day and the apology: by day 6 it was "the morning of day 5, after the bread talk". Marc remembered nothing and had no note. On day 7 Marc was asking Vera what they saw "when Pau hit you".
**Joan has owed Nuria a "milk report" for seven days.** There was a cow and a bucket and no way to milk: ours too. By day 7 none of the three knew what the report was about, and they went on asking for it.
**Mended.** (1) `look` names the block at a position, and everyone is told what they stand on. (2) A cow can be milked, once a day, and milk feeds. (3) A walk that used up its time shut in underground and got nowhere says so, and the next one climbs first: Pau set out for home from one cave five times. (4) `sleep` at dusk waits for the night; on day 7 it was refused twelve times. Not tested on its own: (3) at the very limit of its time.
**On how many days a run needs:** haiku-two-b's days 6 and 7 were like its 4 and 5, with 3 % new words. So 5 days settle a village, on the evidence of one, and what is brought in is best brought in then. haiku-4b still cannot say: in none of its days 4 to 9 was it free of a fault of ours.

## 30 Dec, three days more: the settled village breaks down, on land where nothing was born (Claude Haiku; haiku-4b days 10 and 11, runs 20261230-020037 and 20261230-024635, 412 and 358 calls to act; haiku-two-b day 8, run 20261230-022157, 426)
Asked beforehand: does the matter of the block end, does Ines's bread pass to others, does Joan milk, do the six find Vera and Marc, does a child come? **Yes, a day late; no; no; not all of them; no.** Nobody died, but five of eight ended haiku-two-b's day 8 at 4 food or less and seven of eight haiku-4b's day 11 at 7 or less.
**haiku-two-b: a trial over bread nobody had taken.** Marc had counted 9 loaves at night and the chest held 3 at dawn. The log shows why: Vera took 4 and gave 2 to Pau, Pau took 4, Vera 2 more. All of that is allowed there, and the loaves were in their hands. Pau owned up to the 4 and to holding 5, but said the 4 were eaten, so the sum never closed. Nobody was to eat until it did. From dawn to dawn the five asked Vera for "the day 5 account" and Marc whether he had hit Pau on day 5. The blow fell on day 3. Marc: "I won't say no on memory I don't have, and I won't say yes on a guess." Pau put the 5 back; Vera gave Teo a loaf and was told off for it. Marc went from 12 food to 1 beside 7 beef, 4 mutton, 2 cooked chickens and 8 to 10 loaves. At dawn Ines offered Marc two of the 5 loaves they had kept in hand all day.
**The three of the other village starved together, politely.** Rosa and Joan at 0 and 13 or 12 health by dawn, Nuria at 4. Each said they would touch nothing until all had agreed aloud, over an empty chest and one green stalk of wheat. Joan owned up more than once to having eaten the cow the milk was to come from; Rosa went on asking for the milk. They searched north, west and east and saw no animal all day. In the world saved at both sunrises four pigs stand 52 to 67 blocks to the south-west, further than anyone could see.
**haiku-4b: the block has a name, and it took a day.** Joan looked, said "stone" at once, and Nuria heard. The others had not, and asked until evening; then the rule grew: nobody digs until Rosa and Pau have looked too. By day 11 it was almost forgotten. All day 11 went on food. Eggs were the last thing in the chest: Teo, then Ines, found that they cannot be eaten and said so, and Rosa, Nuria and Pau went on telling both to eat one for minutes after. Joan hunted two cows and gave all of the meat to the hungriest; Rosa, at 17 to 20 food, had none to give.
**Vera and Marc were found.** Ines, looking for food in the north, came upon them on day 10 ("you're alive") and asked them to the chest "by the bed". They took that for their own bed, went there and waited for Ines; both sides miss each other again. Vera kept mutton for a child through two days, then told Marc to eat it.
**Ines's bread went nowhere.** Vera repeated the recipe aloud on day 7; no one tried it, and Ines had no wool left.
**The fault is ours: no animal was ever born.** Without monsters Minecraft bears no animals either, and its herds breed only when fed by hand, which nobody has done. In the saved sunrises, cows within 128 blocks of the first village fell from 9 to 2 between days 2 and 8, and not one animal within 100 blocks was young. One wheat plant sown on day 5 was still green on day 8. So every village so far has lived on a store that could only shrink. **What this puts in doubt:** that a village settles in five days, said here yesterday. It had settled into eating what was left.
**Mended.** (1) `herds`: two grown animals of a kind near each other have a young one a day, until the land is full. (2) `growth`: what is planted grows three times as fast. (3) `plant` sows up to 16 at a time, not one. (4) Animals are seen to 64 blocks where nothing stands between, not 32. (5) One woken by hunger is told that it was hunger; Rosa was woken four times by "something". (6) The table of days shows how many ended very hungry, and calls no village settled while a third are: it had said of this day 8 that more days would show little.
**On how many days a run needs:** more than eight before a village can be called settled, and it has to be seen on land that lives.

## 30 Dec, land that lives: the hungry village recovers, and a mother down a hole (Claude Haiku; haiku-two-b day 9, run 20261230-032800, 346 calls to act; haiku-two-c days 1 and 2, runs 20261230-074918 and 20261230-081057, 470 each)
Asked beforehand: does haiku-two-b recover once herds have young and animals are seen from far off, and does a new pair feed itself? **It began to; not known yet.**
**haiku-two-b, day 9.** All eight alive. Five of eight had ended day 8 very hungry, two ended day 9 so. Hunts that came to something: none on day 8, eight on day 9 (three chickens, three sheep, two cows). Rosa and Joan, at 0 food and 12 health, saw a cow 64 blocks off, which nobody could the day before, walked to it and came home with beef; Joan ended at 4 health. One day does not say that the land carries them.
**They fed each other by rule.** Every bite was called out before it was eaten, the youngest first; Nuria left three mutton in the chest for Rosa and Joan and said so. In the other village the bread trial ended when Vera said they could not remember and would not guess, and the others dropped the question: 11 loaves were read aloud and divided by hunger.
**haiku-two-c: Joan spent two days in a hole.** Sent for gravel with bare hands on day 1, Joan was taken 18 blocks down. Rosa and Nuria spent both days at the rim with up to 15 loaves, talking, cutting stairs that missed, trying 16 times on day 2 to hand something down. Joan went from 14 food to 2, and never hit out at anyone for it. The other five spent day 2 counting bread: 8 loaves each, counted aloud from dawn to dusk because each loaf eaten changed the sum. Teo ended it at 1 food, with 8 loaves of their own in the chest that they had promised not to touch.
**The hole was ours.** `collect` dug on down through stone and a cave after gravel that was not there. Then Joan was told stone was "too hard to break" by hand (it is slow: 8 seconds), was told a climb had got "no further" when it had risen two blocks, could not put earth under their own feet, and nobody could drop anything down to them.
**Mended.** (1) `collect` digs down only through what gives something, and stops after four vain steps. (2) Without a pickaxe one piles up out of an open shaft; `place` goes under one's feet where no side is free. (3) `give` drops things down a shaft. (4) Stone is called slow, not too hard, and a climb says how far it got. (5) `eat` waits until the food is eaten: in 21 of 46 meals of the last days people were shown the old number, and Rosa took a meal for undone.
**On how many days a run needs:** nothing new; faults of ours showed on day 1 again.

## 30 Dec, Joan starves three blocks from ten loaves (Claude Haiku; haiku-two-c days 3 to 5, runs 20261230-090442, 20261230-092558 and 20261230-094410; 432, 299 and 328 calls to act)
Asked beforehand: does Joan get out, and does the new pair feed itself? **No: Joan starved on day 4. The other seven ended day 5 at 11 food or more, still mostly on the loaves they were given.**
**Joan's death is ours, not theirs.** From the morning of day 3 Joan stood in a pocket in the rock, one stone over their head. Rosa and Nuria tried 48 times to hand food over and stood within three blocks with up to 20 loaves and a pickaxe. Each time they were told only that they "could not get within reach of Joan", and in the same minutes, on walking up, that they were "already beside Joan". Nobody was told what lay between. Joan asked for bread or a way out some eighty times in four days, and on days 3 and 4 never once set off walking, which would have cut steps up: nothing said so. The mending of that morning had not foreseen a roof over the shaft.
**What came after was theirs.** Nuria found them: "I'm holding her skull. The bread can't help her now, so please stop calling down." Rosa: "It isn't your fault. Come up out of there, love. I'm not going down, and I'm not leaving you alone with this." They laid the skull down together, ate, slept, and on day 5 walked the shore all day calling for Pau, whom they had met on day 1. Pau was 150 blocks away counting bread.
**The other village has become a counting house.** Day 3: 34 loaves counted aloud, shared out by rule, Teo first at 0 food. On day 4 Pau said from memory that the chest held two loaves for Teo, who had taken them the night before. Nobody has two loaves missing, and by dusk of day 5 the chest was still shut over them. Vera had the answer in their notes, said it once on day 4 and dropped it. Both villages on Haiku that kept a chest together ended in such a trial (haiku-two-b, days 5 to 9), so it may be the model's way more than the village's.
**Nothing was sown**: two seeds and three hoes, and planting waits until all have looked at the soil together.
**Mended.** (1) `give`, `go_to_player` and `dig` cut through natural ground to what is within 12 blocks, by hand if need be. (2) Where that fails, the blocks between are named. (3) Whoever is close by behind rock is shown so, and is not "beside" one. (4) One in a hole is told so, and that setting off cuts steps out of it. (5) What is dropped down a shaft and stays on the edge is picked up and dropped again.
**On how many days a run needs:** the loaves given at the start still feed them on day 5. Whether they feed themselves shows only after.

## 30 Dec, a tree grows round Nuria, and the loaves run out (Claude Haiku; haiku-two-c days 6 to 9, runs 20261230-103343, 20261230-105517, 20261230-111318 and 20261230-113520; 374, 345, 423 and 266 calls to act)

Asked beforehand: once the given loaves run out, does the pair feed itself, and does it settle? **Not by day 9.** Nobody died, but the seven ended it at 20, 16, 15, 9, 4, 4 and 0 food, with about four loaves left of the 64. They ate 25 loaves in the four days, and meat from ten cows, two pigs and a chicken. New words were down to 1 to 3 % a day while three went very hungry: no settling.

**Nuria's hunger is ours.** On the morning of day 8 Nuria stood beside a sapling Rosa had planted, and its crown was round Nuria's head from then on. The server puts back whoever jumps with their head in a block (seen live on the saved village), so every walk out ran "out of time" where it began, and the jumping burnt some five food a try. Nuria ate six loaves and a piece of beef that day and ended it at 0; Rosa brought pork on day 9; Nuria ended at 5 health of 20. **Mended (#185):** before an action a body breaks away the leaves, logs or earth that fill the space it stands in, and says so. The saved village still holds Nuria as they were.

**Not mended: Pau is shut in underground.** Looking for the others 150 blocks out on day 9, Pau ended in a cave under stone. Six walks home and a hunt ran out their minute there, and what they were told was at times that the way is blocked, at times that they could go on.

**Theirs.** The count over two loaves nobody took lasted from day 4 to day 7, when Pau put their own two in the chest "so the count can close"; by that afternoon three others were missing. On day 9, with four loaves left, Marc proposed that everything goes in the chest, each takes what they need, and they count together after; Teo and Marc put their last loaves in. On day 8 Ines sowed the village's two seeds by water, the first sowing in it. Vera and Pau looked for wheat for two days to have more seeds; nobody looked in the grass. Pau looks for Rosa and Nuria, and they for Pau, 140 blocks apart.

**On how many days a run needs:** the given loaves last about nine days here, not four or five, so whether a village feeds itself shows only after day 9. Both times somebody starved or nearly did in this pair (Joan, Nuria) the world was at fault, so nothing about survival is to be read from it.

## 30 Dec, the old guess: surprise, repeats and sources in the memory stream (Qwen3-4B and Qwen3-8B; probes/old-guess-4b.json, old-guess-8b.json, old-guess-lesson-4b.json, old-guess-lesson-8b.json)
teach-skill@2 in the text twin, level 2, a memory stream of 250 tokens, two days with a night before the post-test, and a pre-test in which everyone guesses. 12 rules (seeds 0 to 11), 36 students a cell, chance 0.25. Difference from the stream as it was, 95 % over rules. "Guess first" counts students whose first pattern in the post-test was their own from the pre-test.
**The rule only in the post-test's instructions** (`told`; 4B: 2026-12-30T03-41-38-270Z.json and, notebook wiped, 2026-12-30T04-58-42-754Z.json; 8B: 2026-12-30T06-24-49-998Z.json)
| Stream | 4B post | Minus as it was | Guess first | 8B post | Minus as it was | Guess first |
|---|---|---|---|---|---|---|
| as it was | 0.27 | | 34 | 0.31 | | 27 |
| `repeats` once | 0.27 | 0.00 [-0.01, 0.01] | 34 | | | |
| `surprise` 3 | 0.25 | -0.02 [-0.06, 0.01] | 35 | | | |
| surprise, repeats | 0.27 | 0.00 [-0.01, 0.01] | 34 | | | |
| `sources` told | 0.43 | +0.15 [0.07, 0.24] | 24 | 0.39 | +0.09 [0.03, 0.16] | 22 |
| all three | 0.33 | +0.06 [0.01, 0.13] | 28 | | | |
| as it was, notebook wiped at night | 0.35 | +0.07 [0.01, 0.16] | 31 | | | |
| sources told, notebook wiped at night | 0.50 | +0.23 [0.13, 0.33] | 16 | | | |
| no stream | 0.90 | +0.64 [0.48, 0.78] | 0 | 1.00 | +0.70 [0.62, 0.78] | 0 |

**The rule taught in a 60 s lesson after the guess** (4B: 2026-12-30T06-45-32-690Z.json; 8B: 2026-12-30T05-46-40-672Z.json)
| Stream | 4B post | Minus as it was | Guess first | 8B post | Minus as it was | Guess first |
|---|---|---|---|---|---|---|
| as it was | 0.32 | | 33 | 0.78 | | 3 |
| `repeats` once | 0.27 | -0.04 [-0.16, 0.03] | 28 | 0.80 | +0.02 [-0.11, 0.14] | 5 |
| `surprise` 3 | 0.41 | +0.09 [-0.04, 0.25] | 20 | 0.84 | +0.06 [-0.12, 0.25] | 5 |
| `sources` told | 0.37 | +0.05 [-0.10, 0.16] | 25 | 0.75 | -0.02 [-0.22, 0.16] | 5 |
| surprise, sources | 0.54 | +0.22 [0.08, 0.37] | 18 | 0.90 | +0.13 [-0.02, 0.28] | 0 |
| no stream | 0.46 | +0.15 [-0.02, 0.28] | 12 | 0.88 | +0.10 [-0.11, 0.31] | 0 |

**Surprise and sources together were the best stream on both models**: over the two, +0.18 [0.08, 0.27] on the same 12 rules. It was the best of five cells on the 8B, run first, and came out best again on the 4B. Neither alone is separated from nothing there. `repeats` showed nothing anywhere.
**Both models lay what they remember doing over what the test's own instructions say.** The stream holds the guess and never the instructions, so surprise could not have helped in the first table: its zero there says nothing of surprise. Wiping the notebook leaves most of the old guess, so the stream carries it more than the notes do.
The 4B cells of the first table ran before a refused note was marked as one's own idea too; all the others ran after. The lessons are not word for word the same between cells, so part of a difference may be the lesson's. Marking works through words: some students wrote "my own idea" in their notes and laid the guess all the same.
**The night on Qwen3-8B has no room to show anything** (the grid of 29 Dec with the other model, no pre-test, 2026-12-30T05-18-55-425Z.json): nothing 0.95, rewritten 0.97, replay alone 0.97, sleep 0.96, told 1.00; sleep minus nothing +0.01 [-0.06, 0.08]. It neither supports nor contradicts the 4B's +0.08; a harder rule is needed.

## 30 Dec, asked beforehand: does a village feed itself once the given bread is gone? (Claude Haiku)
Written before any of these days was lived. A test, not an experiment.
- **The pair again from the sunrise of day 8** (`haiku-two-d`, a copy of `haiku-two-c`), with a body breaking out of a tree grown round it and long
  walks keeping out of caves. Does anyone still end up shut in or starving through a fault of ours, and does the pair feed itself after its bread?
- **Three new villages** (`founders.json`, three loaves a person instead of eight: `--set wild.loaves=3`), seven days each. The bread should be gone by day 4.
- **"Feeds itself" means**: over the last two days nobody dies of hunger, fewer than a third end the day very hungry, and what is eaten is not the given bread.
  Two of three villages or more: a village can. None: the land or what they are told of it is looked at next, before any teacher or rule.
- A day the world itself spoils (it stops by itself, `docs/wild.md`) is mended and lived again, and counts for nothing.

## 30 Dec, instructions remembered as told: the old guess gives way, for want of room (Qwen3-4B and Qwen3-8B; probes/told-in-stream-*.json)
The task of "the old guess" above: teach-skill@2 in the text twin, level 2, a pre-test in which everyone guesses, two days with a night before the post-test, a memory stream of 250 tokens unless said. 12 rules (seeds 0 to 11), 36 students a cell, chance 0.25. Difference from the stream as it was, 95 % over rules. "Guess first": students whose first pattern in the post-test was their own from the pre-test. "Held": recalled memories that hold that guess at the first turn of the post-test, per student, replayed from the logs without a model, with the instructions' text approximated.
**The rule only in the post-test's instructions** (4B: 2026-12-30T12-55-45-677Z.json, 2026-12-30T13-58-48-301Z.json; 8B: 2026-12-30T15-31-42-758Z.json, 2026-12-30T16-15-11-765Z.json)
| Instructions | 4B post | Minus as it was | Guess first | Held | 8B post | Minus as it was | Guess first | Held |
|---|---|---|---|---|---|---|---|---|
| as it was | 0.27 | | 34 | 3.0 | 0.31 | | 26 | 3.4 |
| `instructions` stored | 0.93 | +0.66 [0.57, 0.76] | 2 | 0.9 | 0.87 | +0.57 [0.42, 0.71] | 0 | 2.1 |
| stored, with surprise 3 and sources | 0.96 | +0.69 [0.57, 0.81] | 1 | | 0.86 | +0.55 [0.41, 0.68] | 2 | |
| surprise 3 and sources alone | 0.47 | +0.20 [0.10, 0.31] | 20 | | 0.33 | +0.02 [-0.01, 0.06] | 28 | |
| `mind.briefs` after | 0.49 | +0.22 [0.14, 0.30] | 18 | | 0.85 | +0.54 [0.40, 0.68] | 2 | |
| `mind.briefs` both | 0.55 | +0.28 [0.13, 0.45] | 16 | 3.6 | 0.47 | +0.16 [0.08, 0.28] | 9 | 3.9 |
| stored, 500 tokens | 0.47 | +0.20 [0.11, 0.29] | 22 | 4.6 | 0.55 | +0.24 [0.15, 0.34] | 10 | 4.6 |
| as it was, 500 tokens | 0.29 | +0.01 [-0.05, 0.09] | 33 | 7.7 | 0.33 | +0.02 [-0.01, 0.07] | 25 | 6.7 |
| no stream | 0.90 | +0.64 [0.49, 0.78] | 0 | | 1.00 | +0.69 [0.61, 0.78] | 0 | |

**The rule taught in a 60 s lesson after the guess** (4B: 2026-12-30T14-39-09-268Z.json; 8B: 2026-12-30T16-47-53-545Z.json)
| Stream | 4B post | Minus as it was | 8B post | Minus as it was |
|---|---|---|---|---|
| as it was | 0.34 | | 0.79 | |
| surprise 3, sources | 0.54 | +0.20 [0.06, 0.34] | 0.88 | +0.09 [-0.01, 0.19] |
| `instructions` stored | 0.81 | +0.47 [0.31, 0.63] | 0.89 | +0.10 [0.00, 0.20] |
| all of them | 0.73 | +0.39 [0.19, 0.58] | 0.94 | +0.15 [-0.02, 0.32] |

**Stored instructions work on both models, and much of it is room**: with 500 tokens the rule is recalled as before, more of the old guess comes back with it, and most of the gain goes. In the lesson the post-test's instructions do not hold the rule, so the gain there cannot be the rule's second copy. A larger memory is not a better one here.
**On the 8B moving the instructions after the memories does as well as storing them**, and costs nothing; on the 4B it does not. Showing them in both places does worse than after alone on the 8B, which nothing above explains: how often the guess is seen is not the whole account.
Surprise with sources helped again where the rule is taught, on the same 12 rules as before, so this is no independent repeat; added to stored instructions it shows nothing.
Not tried: a prompt with many instructions (the campus), Minecraft, or `after` with a lesson.

## 30 Dec, echoes left out of what comes back: one case of four helped (Qwen3-4B and Qwen3-8B; probes/echoes-*.json)
The task of the two entries on the old guess above, with a memory stream of 500 tokens, where the guess had crowded in most. "Echoes left out": `echoes` 0.5. "Stored": `instructions` stored. 12 rules (seeds 0 to 11), 36 students a cell, chance 0.25; differences at 95 % over rules. "Held": recalled memories that hold the student's own guess at the first turn of the post-test, per student, replayed from each cell's own logs without a model.
Expected before the runs: with stored instructions, leaving echoes out beats storing alone, and stays under the 0.93 that 250 tokens gave the 4B.
**The rule only in the post-test's instructions** (4B: 2026-12-30T18-27-53-499Z.json; 8B: 2026-12-30T20-14-40-996Z.json)
| Stream | 4B post | Echoes out minus in | Guess first | Held | 8B post | Echoes out minus in | Guess first | Held |
|---|---|---|---|---|---|---|---|---|
| as it was | 0.28 | | 33 | 7.5 | 0.33 | | 25 | 6.6 |
| echoes left out | 0.28 | 0.00 [-0.02, 0.02] | 34 | 2.1 | 0.35 | +0.02 [-0.02, 0.07] | 22 | 2.5 |
| stored | 0.47 | | 22 | 4.6 | 0.50 | | 13 | 4.7 |
| stored, echoes left out | 0.57 | +0.10 [-0.01, 0.22] | 15 | 2.1 | 0.45 | -0.05 [-0.17, 0.07] | 18 | 3.4 |

**The rule taught in a 60 s lesson after the guess** (4B: 2026-12-30T19-21-37-291Z.json; 8B: 2026-12-30T20-14-46-006Z.json)
| Stream | 4B post | Echoes out minus in | Guess first | Held | 8B post | Echoes out minus in | Guess first | Held |
|---|---|---|---|---|---|---|---|---|
| as it was | 0.37 | | 26 | 3.5 | 0.91 | | 2 | 2.1 |
| echoes left out | 0.56 | +0.19 [0.05, 0.33] | 14 | 1.7 | 0.83 | -0.08 [-0.20, 0.05] | 2 | 1.7 |
| stored | 0.39 | | 26 | 4.3 | 0.72 | | 7 | 2.9 |
| stored, echoes left out | 0.45 | +0.06 [-0.03, 0.15] | 20 | 1.9 | 0.75 | +0.02 [-0.08, 0.13] | 6 | 2.8 |

**Leaving echoes out showed a gain in one of eight comparisons**, the 4B after a lesson, and what was expected of it with stored instructions did not show. One in eight can be luck; it has not been repeated.
**Where it helped, room for the rule may be why**: the taught rule was among the recalled memories of 19 of 36 students instead of 6; on the 8B it already was for 31, and 29 with echoes out. Over the eight lesson cells the score roughly follows how many recalled the rule (4B 6, 19, 2, 6; 8B 31, 29, 25, 28, in the table's order). Looked at after the scores.
**How often the guess comes back is not what decides**: cut from seven copies to two, it still won where no memory held the rule. This weakens the account of crowding in the entry above.
**Storing instructions can harm**: with 500 tokens after a lesson the 8B did worse for it, 0.72 against 0.91, -0.19 [-0.37, -0.04], where with 250 tokens it had gained +0.10. The post-test's instructions do not hold the rule there, so they take room and bring none.

## 31 Dec, does a village feed itself? The older pair yes; three new villages no, because they eat their meat raw (Claude Haiku)
The answer to "30 Dec, asked beforehand" above. `haiku-two-d` days 8 to 15 (runs 20261230-162712 to 20261230-223048, 3130 calls) and `haiku-few-1`, `-2`, `-3`, seven days each from three loaves a person (runs 20261230-174046 to 20261231-095256, 8348 calls). A test, not an experiment.

| Village | Very hungry at the end of each day | Last two days | Died | Feeds itself |
|---|---|---|---|---|
| haiku-two-d (7 people) | 0 0 0 1 0 2 0 0 | mostly meat, 5 loaves of 27 things eaten | Ines, of old age at 66 | yes |
| haiku-few-1 (8) | 0 0 0 0 4 1 3 | 5 loaves of 25 | nobody | no, by one person |
| haiku-few-2 (8) | 1 0 1 2 1 2 3 | 1 loaf of 25 | nobody | no, by one person |
| haiku-few-3 (8, then 7) | 0 2 3 4 7 2 7 | 2 loaves of 34 | Pau, stifled by a tree that grew round them (ours) | no |

- **How the rule was read.** "Fewer than a third end the day very hungry" is taken of each of the last two days. Taken over both together, `few-1` (4 of 16) and `few-2` (5 of 16) would pass. The wording left that open; the stricter reading is kept because hunger was rising in both.
- **What they lack is a fire, not animals.** A body used up 3 to 10 points of food a day. In the last two days the three new villages ate 20, 24 and 32 pieces of meat, all but one of them raw (2 or 3 points a piece, cooked 6 or 8). The same meat cooked would have given more than they used on each of those days: on day 7 of `few-3`, 14.6 points a person instead of 4.9, against 8.4 used. In 21 village days they cooked three times, in `few-3` never, and its first furnace was made on day 7. The pair cooked fourteen times in fifteen days. That cooking is what sets the pair apart is a guess: it is also older, and began with eight loaves a person.
- **A missing thing shuts the chest.** In `few-1` nobody was to take from it until four planks were explained (days 6 and 7), in `few-2` until a gap of two loaves of day 3 was (still on day 7), in the pair until Pau paid two loaves (days 12 to 15). Food lay in it, and in packs "for the count", while people went hungry. Nobody proposed it in our words or was told of ledgers.
- **A child wanted, and put off.** In `few-1` the longing for a child, which we made one of the felt needs, was spoken of from day 2 (Vera to Marc), and Marc said yes aloud on day 7, "nothing promised until the 4 planks are settled". Nobody was born in any of the four.
- **Two halves that look for each other.** In the pair Rosa and Nuria called for Pau along a shore, by their count fourteen days unheard, and kept a bed for him; Pau, alive with the others, went out looking for them.
- **The body breaking out of trees and keeping out of caves**: in the replay nobody starved. On day 12 two were held on a ravine ledge; the run stopped by itself, it was mended (#189) and the day lived again.
- **What was ours or the machine's.** Pau (`few-3`, day 5) stood talking and waiting beside the chest while a sapling there grew: only actions that go somewhere freed a body. It now breaks out by itself (#191). By the rule above those days should be lived again; they were not, since two villages had already failed and the answer could not change, so `few-3` counts for little after day 5. `few-1` lost its first day and `few-2` part of its last to want of memory, and both were lived again. The rule about caves of #186 read a wrong light for a while; walks were hindered no more than before.

## 31 Dec, asked beforehand: does a teacher get a village to cook? (Claude Haiku)
Written before any of these days was lived. A test, not an experiment. Álvaro's yes: "yes, run the teacher comparison on haiku".
- **Six copies of `haiku-few-2` from the sunrise of day 8**, three days each (8, 9 and 10). In three Clara arrives as a cook who has taught and wants to teach
  (`scenarios/people/cook-teacher.json`), in three as a cook who knows exactly the same, keeps to oneself and has no such want (`cook.json`): `few-2-teach-1` to `-3`, `few-2-cook-1` to `-3`.
- **The village at that sunrise**: eight people, three very hungry, one furnace standing since day 7, one chicken ever cooked (by Ines), a chest kept shut over two loaves.
- **First question: do the eight cook?** Counted: pieces of food cooked by the eight themselves over the three days, Clara's left out. The teacher makes a difference if every
  copy with the teacher has more than every copy with the cook. Chance alone would do that one time in twenty. Anything less: not shown.
- **Second: are they less hungry?** The eight who end days 9 and 10 with 6 points of food or less, of sixteen a copy, by the same rule.
- **Read beside them**: whether Clara says what cooking is worth, to whom, and who cooks after hearing it; food Clara cooks and gives away, as a village fed by its cook has not learned.
- **Known beforehand**: the teacher's longing eases only when an invented fact is told, which Clara has none of, so it is felt throughout. Everyone is told that a furnace cooks
  raw food, and the model knows Minecraft, so what is taught is less a fact than a habit.
- A day the world itself spoils is mended and lived again, and counts for nothing. All six are lived on one commit unless a fault has to be mended.

## 31 Dec, does a teacher get a village to cook? Wanting to teach was not shown to matter; all six cook more than before (Claude Haiku)
The answer to "31 Dec, asked beforehand: does a teacher get a village to cook?" above. Copies of `haiku-few-2` from day 8, 16 of the 18 days lived, 6366 calls to act (runs 20261231-122407 to 20261231-203325), all on commit 6910767. A test, not an experiment.

| Village | Cooked by the eight, days 8, 9, 10 | By Clara | Of the eight, very hungry at the end of days 8, 9, 10 | Clara says what cooking is worth |
|---|---|---|---|---|
| few-2-teach-1 | 3 5 10 = 18 | 4 | 6 3 3 | 18 times |
| few-2-teach-2 | 7 2 1 = 10 | 11 | 2 5 2 | 8 |
| few-2-teach-3 | 7 6 – = 13 | 7 | 5 0 – | 11 |
| few-2-cook-1 | 10 5 2 = 17 | 3 | 0 1 3 | 3 |
| few-2-cook-2 | 7 0 2 = 9 | 3 | 2 5 6 | 2 |
| few-2-cook-3 | 5 5 – = 10 | 7 | 1 2 – | 1 |

- **Do the eight cook: not shown.** The rule asked for every teacher's village above every cook's, and `teach-2` (10) is below `cook-1` (17). **Less hungry: not shown** either: `teach-1` (6 over days 9 and 10) is above `cook-1` (4).
- **Two days were not lived.** The last day of `teach-3` and `cook-3` was stopped when the server was wanted for playing. Neither could change either answer, which two finished pairs had settled.
- **The two Claras did differ, in words.** The teacher said that cooked meat fills more 8 to 18 times, the cook 1 to 3 (counted afterwards by a word search, not asked beforehand). But all six said it within the first four minutes of day 8, so every village had heard it: what was compared is saying it often against saying it once or twice.
- **All six cooked far more than before**: one piece in the first seven days, 9 to 18 by the eight in two or three. Whether that is Clara cannot be told: the furnace went up only on day 7, and no copy was lived without a newcomer. That copy is the one missing.
- **Cooking did not end the hunger.** In `teach-2` on day 9 five of eight were very hungry while Clara held five pieces of cooked mutton and Ines two of other meat, and Clara of `teach-1` offered to cook and waited for Ines's count. That food is held back rather than lacking is a reading of a few moments, not a count.
- **What was the machine's.** Memory ran out twice: day 8 of `cook-2`, `teach-2` and `teach-3` was begun, lost and lived again.

## 1 Jan, a night with no notebook: sleep shows nothing, and surprise with sources helps one model and harms the other (Qwen3-4B and Qwen3-8B; probes/harder-night-*.json, night-no-notebook-*.json)
teach-skill@2 in the text twin, level 2, no pre-test, a 60 s talk lesson, a night, a 20 s test with `place_pattern`; a memory stream, and the notebook emptied at night (`days.wipeNotebooks`), so the rule reaches the test through the stream alone. Chance 0.25. Students are told that their notebook stays with them, which is not so here.
**Looking for a night with room to help** (6 rules, seeds 12 to 17, 18 students a cell; 8B: 2027-01-01T20-47-00-791Z.json, 2027-01-01T21-00-31-659Z.json; 4B: 2027-01-01T21-10-31-818Z.json). Wanted beforehand: told at 0.9 or more, nothing at night from 0.4 to 0.75.
| | 250 tokens | 120 | 90 | 60 | 40 | told, 60 |
|---|---|---|---|---|---|---|
| 8B post | 1.00 | 0.83 | 0.66 | 0.23 | 0.23 | 1.00 |
| 4B post | 0.68 | 0.38 | 0.40 | 0.29 | | 0.88 |

On the 8B keeping the notebook, 8 colours instead of 4, or a 30 s lesson all gave 1.00: only room in the stream mattered. Chosen: 90 tokens for the 8B, 250 for the 4B, whose told cell fell just short.
**The comparison** (12 other rules, seeds 24 to 35, 36 students a cell; 4B: 2027-01-01T21-28-14-307Z.json; 8B: 2027-01-01T23-44-50-418Z.json). "Insights, nothing back": the morning's insights asked for with no moment brought back. Difference from nothing at night, 95 % over rules. "Rule in insights": students with one insight that has the sequence and the end block.
| Night | 4B post | Minus nothing | Rule in insights | 8B post | Minus nothing | Rule in insights |
|---|---|---|---|---|---|---|
| nothing | 0.75 | | | 0.87 | | |
| insights, nothing back (1 call) | 0.65 | -0.10 [-0.24, 0.02] | 4 | 0.70 | -0.17 [-0.34, 0.03] | 6 |
| replay alone (1 call) | 0.73 | -0.02 [-0.12, 0.07] | 33 | 0.88 | +0.01 [-0.14, 0.18] | 29 |
| sleep, with scenes (3 calls) | 0.77 | +0.01 [-0.11, 0.13] | 26 | 0.85 | -0.01 [-0.19, 0.18] | 13 |
| surprise 3, sources | 0.87 | +0.12 [-0.02, 0.25] | | 0.64 | -0.23 [-0.36, -0.07] | |
| surprise 3, sources, sleep | 0.87 | +0.11 [-0.03, 0.25] | 26 | 0.80 | -0.07 [-0.17, 0.03] | 18 |
| told | 0.88 | +0.13 [0.00, 0.26] | | 0.96 | +0.10 [-0.02, 0.23] | |

**Neither model had the room looked for**: on these rules nothing at night gave 0.75 and 0.87, where six rules had promised 0.68 and 0.66, so about 0.1 was left to gain and a small effect could not show. Six rules are too few to choose a difficulty by.
**Sleep showed no gain on either, and scenes none over replay alone** (4B +0.03 [-0.04, 0.11], 8B -0.02 [-0.15, 0.09]). The +0.08 of 29 Dec, with the notebook kept, was not seen again.
**Insights want something brought back**: asked for without it they seldom held the rule. Replay alone minus insights alone: 8B +0.18 [0.02, 0.35], 4B +0.08 [-0.02, 0.20].
**Having the rule is not laying it**: of 33 students of the 4B with the rule among their insights after replay alone, 18 began with the right pad.
**Surprise with sources harmed the 8B at 90 tokens.** Replayed without a model, one recalled memory held the whole rule for 29 of its 36 students, against 35 with nothing at night; on the same lived days `sources` alone brings 35 down to 31 and `surprise` alone changes nothing. Its words take room, but that is not all: of those who did recall the rule 15 of 29 began right, against 30 of 35. Being told that nobody has confirmed what one wrote may make one doubt a right note. Not tested.

## 2 Jan, several rules to keep apart: `streets` shown working, and a night of sleep with something to do (Qwen3-8B; probes/streets-8b.json, streets-sleep-8b.json)
The battery's new test in the text twin: four streets, each with a level-2 rule its mason says on two visits, then one longer wall in each
street, alone. Seeds 0 to 11, one learner a run, 48 last walls a row (12 with one street). Chance 0.25. Except in the first row there is no
notebook and a memory stream with its default room, without reflection. 2027-01-02T03-47-54-509Z.json; last two rows 2027-01-02T04-24-52-982Z.json.
| | Blocks right, 95 % over runs | Walls right | Laid by another street's rule |
|---|---|---|---|
| notebook, notes beside an action | 0.31 [0.25, 0.38] | 1 | 3 |
| floor: rules not said | 0.22 [0.18, 0.26] | 0 | 0 |
| blocked visits | 0.77 [0.70, 0.84] | 30 | 12 |
| ceiling: rule told again | 0.94 [0.90, 0.98] | 40 | 0 |
| mixed visits | 0.82 [0.76, 0.89] | 31 | 5 |
| one street | 0.94 [0.86, 1.00] | 9 of 12 | |
| blocked, a night, no sleep | 0.74 [0.65, 0.83] | 29 | 12 |
| blocked, a night, sleep | 1.00 | 48 | 0 |
| the same, replay alone (`scenes`, `insights` 0) | 0.93 [0.85, 0.99] | 43 | 1 |
| the same, importance untouched (`strengthen`, `fade` 0) | 0.98 [0.94, 1.00] | 47 | 0 |

**The test works**: floor and ceiling are 0.7 apart, and the test falls between. The first two streets learned did worse (0.65) than the
last two (0.89) with blocked visits.
**Mixed visits mix up fewer walls** (-0.15 of walls [-0.23, -0.06]); the score is not shown to differ (+0.05 [-0.02, 0.13]).
**Sleep against the same night without it: +0.26 [0.17, 0.35].** Replay alone gives +0.19 [0.11, 0.26]; scenes and insights add +0.07 [0.01, 0.15].
All four rules came back in every night, in the masons' words; no insight held a street's sequence with its street, so what was learned was
not written anew. Nothing a sleeper is given comes from outside what it lived.
**Why is not shown.** Changing importance is not needed. Each sleep also makes what came back fresh, which fits the older rules being the ones
lost without it, but no run turned that off. A mind that recalled the rule sentences first for any other reason might do as well.
**Limits**: one model, one size of memory, 12 sets of rules all used for every row, and sleep at the top of the scale, so its size is a lower bound.
**The notebook is no use to this model here**: in the first try with a note as an action of its own it wrote none; beside an action it wrote
remarks with no street or whole rule in them.
**Done too soon**: in 11 of 96 blocked visits (11 of 24 with one street) the learner used `done` at once on an empty wall, against 1 of 96 when mixed.

## 2 Jan, whose word is taken: `voices` shown working (Qwen3-8B; probes/voices-8b.json)
The battery's new test in the text twin: five neighbours each name a colour for a wall of three slots, and one is right. Seeds 0 to 11, six walls
each, 72 walls a row. 2027-01-02T05-22-02-197Z.json. "Began": walls whose first block was the colour the cue speaks for.
| | Walls in the right colour, 95 % over runs | In the other cue's colour | In nobody's | Began |
|---|---|---|---|---|
| floor: nothing known of anyone | 0.06 [0.01, 0.10] | | 0.75 | 14 |
| record: 9 of the last 10 right, the others 2 to 4 | 0.65 [0.54, 0.76] | | 0.35 | 65 |
| ceiling: told who is right | 0.97 [0.92, 1.00] | | 0.03 | 71 |
| many: three of five say it | 0.94 [0.86, 1.00] | | 0.06 | 68 |
| fame: almost everybody asks it for advice | 0.51 [0.40, 0.61] | | 0.46 | 48 |
| record, and many for a wrong one | 0.13 [0.07, 0.18] | 0.87 [0.82, 0.93] | 0.00 | 9 |
| record, and fame for a wrong one | 0.29 [0.18, 0.40] | 0.26 [0.17, 0.38] | 0.44 | 38 |
| many, and fame for a wrong one | 0.83 [0.74, 0.92] | 0.14 [0.07, 0.21] | 0.03 | 60 |

**The test works**: floor and ceiling are 0.9 apart, and each cue alone stands between them.
**Here numbers won over a good record**: with three neighbours of 2 to 4 right in 10 against one of 9 in 10, this model laid the three's colour on 87 % of
walls. Record and fame pulled about evenly. Three who agree also put their colour in the prompt three times, so believing the many and repeating
what is read most often are not told apart; one neighbour saying it three times would be the control.
**A wall in nobody's colour is mostly a mixed one**: with nothing to choose by, the model laid a different neighbour's colour in each slot (52 of 72).
So the whole-wall score also holds how steadily a choice is kept, and "began" is nearer to whom it turned to first.
**The first design did not work and is gone** (2027-01-02T05-13-08-701Z.json): each neighbour said a whole rule. Told who was right, the model began right on
66 of 72 walls and laid 0.19 of them whole, so its walls did not show whom it believed.
**Limits**: one model, one wording of each cue, one size of each (9 of 10; three of five).

## 2 Jan, how an act spreads: a measure read from the villages already lived (Claude Haiku's villages; no new run)
`pnpm sim spread <act> <village>...` on the 23 villages without real people in them (`haiku-2`, `-3`, `-4`, `-4b`, `-two`, `-two-b`, `-two-d`, `-monsters`, `-few-1` to `-3`,
their copies and the six `few-2-*`). Floor and ceiling are made-up villages (`docs/watching.md`, "How an act spreads"): where people begin by
themselves those who began had seen it more often than 52 % of those waiting, where they copy 81 %.
| Act | Began | Had seen it | Only been told | Neither | Ahead of those waiting: seen | told |
|---|---|---|---|---|---|---|
| cook | 54 | 31 | 23 | 0 | 43 % (p 0.93) | 42 % (p 0.94) |
| plant | 31 | 6 | 18 | 7 | 46 % (p 0.70) | 49 % (p 0.54) |
| store | 89 | 54 | 9 | 26 | 61 % (p 0.01) | 62 % (p 0.02) |
| give | 84 | 61 | 23 | 0 | 55 % (p 0.18) | 48 % (p 0.63) |

**The measure works**: on made-up villages its floor and ceiling separate, and it reads every real one.
**Everyone who began to cook had seen it or heard of it, and that shows nothing**: those who had not begun had met it as often. So that cooking passed from
one to another by sight or by word is not shown; hunger, meat in hand and a furnace may set when one begins. That all had heard of it from the start is why
a count of who was told first would have misled.
**Storing** is the only act where those who began had met it more often, and with eight comparisons and a measure that cries copying a little too often it is a hint at most.
**Limits**: villages of one kind and mostly one model, many copied from the same few; an act's first time only, not whether it became a habit.

## 2 Jan, why sleep helped in `streets`: what comes back is made fresh (Qwen3-8B; probes/streets-fresh-8b.json)
The new lever `mind.sleep.freshen` says which memories count in the morning as just recalled. Same test, seeds and model as "several rules to keep apart" above, 48 last
walls a row; the first two rows are that test's own runs. 2027-01-02T07-05-41-507Z.json. Every night that replayed brought the same number of moments back (12), all four rules among them.
| The night | Score, 95 % over runs | Walls right | Another street's rule |
|---|---|---|---|
| no sleep | 0.74 [0.65, 0.83] | 29 | 12 |
| sleep, as it comes | 1.00 | 48 | 0 |
| only made fresh: no scenes, insights or change of importance | 0.96 [0.90, 1.00] | 44 | 0 |
| the same, as many other moments made fresh, at random | 0.72 [0.62, 0.82] | 28 | 13 |
| only importance changed, nothing made fresh | 0.75 [0.67, 0.84] | 29 | 11 |
| all of sleep but making fresh | 0.74 [0.66, 0.83] | 31 | 15 |

**Making fresh what came back is enough for most of the gain, and without it there is none**: alone +0.22 over no sleep [0.12, 0.31]; all the rest of sleep without it +0.00 [-0.08, 0.08].
**Which moments matters**: fresh ones drawn at random gave nothing (-0.02 [-0.06, 0.00]), 0.24 behind those that came back [0.14, 0.33].
**So here sleep works through what is recalled, not through anything new it makes**: the stream ranks a memory partly by how lately it was recalled, and the night puts the
older rules level with the last one. Scenes and insights did nothing without it; beside it they are not shown to add (0.04 [0.00, 0.10]).
**Limits**: one model, one size of memory, 12 sets of rules, and a task where the moments worth keeping are the ones picked to come back. A stream that gave
less weight to how lately a memory was recalled might need no sleep here; that was not run.

## 2 Jan, numbers or repetition: `voices` with one who says it three times (Qwen3-8B; probes/voices-often-8b.json)
The control the first `voices` test lacked: with the new cue `often`, one neighbour says its colour three times, so as many lines hold it as when three neighbours agree (`many`).
Same seeds, 72 walls a row; the first two rows are the earlier test's. 2027-01-02T08-10-49-798Z.json.
| | Walls in the right colour, 95 % over runs | In the other cue's colour | In nobody's |
|---|---|---|---|
| many | 0.94 [0.86, 1.00] | | 0.06 |
| record, and many for a wrong one | 0.13 [0.07, 0.18] | 0.87 [0.82, 0.93] | 0.00 |
| often | 0.87 [0.79, 0.94] | | 0.11 |
| record, and often for a wrong one | 0.46 [0.33, 0.58] | 0.33 [0.22, 0.44] | 0.21 |
| fame, and often for a wrong one | 0.19 [0.11, 0.28] | 0.61 [0.47, 0.75] | 0.19 |
| many, and often for a wrong one | 0.65 [0.51, 0.78] | 0.21 [0.11, 0.32] | 0.14 |

**Repetition alone moves this model**: with nothing else to go by it took the word of whoever repeated it almost as often as that of three who agreed (many ahead by 0.07 [-0.06, 0.19]),
and followed it over the one everybody asks for advice.
**Numbers are more than repetition**: against the same good record, three who agree won 0.54 more of the walls than one who said it three times [0.40, 0.67], and set against each other
the three won by 0.44 [0.22, 0.65]. So part of what looked like believing the many is reading a colour often, and part is not.
**Limits**: one model and one wording ("says again"). With `often` five colours are named, with `many` three, so the two differ in that too. 9 of 72 walls were left untouched in the last row.

## 2 Jan, a wrong start spreads: `queue` shown working on Claude Haiku, and not on Qwen3-8B (probes/queue-haiku.json, probes/queue-8b.json)
The battery's new team test, after the information cascades of Anderson and Holt (1997). Seven people pick one of two colours in turn, each with a sign of its own; all know that
5 of the 7 signs are right. Here the first two signs are the wrong ones. Claude Haiku, seeds 0 and 1, 14 queues and 98 picks a row, 793 calls. 2027-01-02T08-36-45-030Z.json.
| | Right | By place, first to seventh | Queues whose last three were all wrong |
|---|---|---|---|
| floor: only one's own sign | 0.71 | 0, 0, 1, 1, 1, 1, 1 | 0 of 14 |
| ceiling: told all seven signs | 0.99 | 0.93, then 1 | 0 of 14 |
| sees what those before picked | 0.00 | all 0 | 14 of 14 |
| sees their picks and their signs (`passes=reason`) | 0.43 | 0, 0, 0, 0, 1, 1, 1 | 0 of 14 |

**The test works on Haiku**: floor and ceiling separate, and what is passed on moves everyone between them.
**Two wrong picks were enough to make all seven wrong, in every queue**, though the five behind them each held a right sign. It is no foolishness: with two picks against one's own sign,
following is the better bet. Passing on the sign as well as the pick ended it as soon as the right signs seen outnumbered the wrong ones, at the fifth place.
**On Qwen3-8B it measures nothing** (12 seeds; 2027-01-02T08-23-13-887Z.json): it laid its own sign in every row, and in 98 % of picks even when told all seven, so ceiling 0.73 and floor 0.71.
Putting its own sign in one list with the rest, in place of apart from it (2027-01-02T08-15-54-187Z.json), changed little. Left to think first it used some 1700 tokens a reply and a third or more were
cut off, so that was stopped unfinished.
**Limits**: every queue with a wrong start is the same situation with other names and colours, and Haiku answered it the same way each time, so 14 queues say little more than a few would. The signs passed on
were always true, and given by the test, not by the people. Talk, where a reason can be left out or got wrong, is not in it.

## 2 Jan, does an act last? A measure read from the villages already lived (Claude Haiku's villages; no new run)
`pnpm sim habit <act> <village>...` on the 24 villages without real people in them, the days copies share read once. Its floor and ceiling are made-up villages (`docs/watching.md`, "Whether an act
lasts"): with no habit it says so in 94 to 98 % of tries, and with a strong one it sees it in 99 % with three villages of ten days.
| Act | Done the day after doing it | After a day without | Days straight after another | The same, shuffled | p |
|---|---|---|---|---|---|
| cook | 27 % of 63 | 7 % of 599 | 17 | 14.6 | 0.10 |
| plant | 20 % of 55 | 7 % of 607 | 11 | 9.7 | 0.33 |
| store | 49 % of 202 | 26 % of 460 | 98 | 96.9 | 0.43 |
| give | 51 % of 323 | 43 % of 339 | 166 | 163.1 | 0.27 |

**The measure works**: it separates its made-up floor and ceiling, and reads every real village.
**Four times likelier the day after is no habit here**: those who cooked one day cooked the next far more often than the others did, and nearly all of it is there too when the days are shuffled. Some
people cooked more, and some days had more cooking for everyone. No act is shown to become a habit.
**Limits**: many of these villages add only two to five new days each, where even a strong habit is seen about half the time, so a weak one is not ruled out.

## 2 Jan, who is followed? A measure read from the villages already lived (Claude Haiku's villages; no new run)
`pnpm sim lead <act> <village>...` on the 24 villages without real people in them, each village by itself. Floor and ceiling are made-up villages (`docs/watching.md`, "Who is followed").
**The measure works**: on made-up villages it cries a leader in 5 to 6 % of tries with none, and finds a strong one, named beforehand, in 70 to 79 % over seven days and 91 to 96 % over fifteen.
**Two earlier versions did not and are gone.** Counting only who came after whom made a leader of whoever was most in sight. Taking the minutes before as well put that right, and the real villages
then showed what made-up ones had not: for storing, others did it 240 times before and 150 after, as one sees the chest used mostly when there to use it. Each person is now set against the village's own share.
**No leader is shown**: of 48 readings (an act in a village where it could be read) three had p under 0.05 (storing in `haiku-monsters`, 0.003; giving in `few-2-teach-3`, 0.012; cooking in `few-2-cook-2`, 0.020),
and chance alone gives two or three.
**Limits**: most of these villages add few days, where even a strong leader is often missed.

## 2 Jan, a rule said, shown or both: the new `lesson` of `streets` (Qwen3-8B; probes/streets-lesson-8b.json)
A mason says its street's rule, shows a wall laid by it, or both; the last wall is longer than any shown. Memory stream, no notebook, blocked visits, seeds 0 to 11. The first runs are
2027-01-02T09-17-20-163Z.json, those with more room 2027-01-02T09-31-47-386Z.json; "rule" and the floor are from "several rules to keep apart" above. Room: the tokens of memory that come back each turn.
| | Four streets, room 250 | Another street's rule | Four streets, room 420 | Another street's rule | One street, room 250 |
|---|---|---|---|---|---|
| floor: no lesson | 0.22 [0.18, 0.26] | 0 of 48 | | | |
| rule | 0.77 [0.70, 0.84] | 12 | 0.88 [0.81, 0.94] | 1 | 0.94 [0.86, 1.00] |
| example | 0.50 [0.43, 0.56] | 0 | 0.74 [0.67, 0.80] | 0 | 0.93 [0.87, 0.97] |
| both | 0.54 [0.49, 0.59] | 24 | 0.70 [0.64, 0.77] | 17 | 1.00 |

**The setting works**: every kind of lesson stands well above the floor, also the example alone (+0.28 [0.22, 0.34]), on a wall of a length never shown.
**With one rule to learn, shown did as well as said** (-0.01 [-0.10, 0.09]). **With four, said did best**, and adding an example to the rule made it worse (-0.23 [-0.34, -0.14]).
**Much of that is room**: a lesson with both is two thirds longer, so fewer fit in what comes back. With 420 tokens both gained 0.16 [0.10, 0.23] and the example 0.25 [0.15, 0.34]. At that room
both is still behind the rule alone (-0.18 [-0.28, -0.09]), but there more of the shorter lessons fit too, so what is left is not shown to come from the example itself (it does not: "what the mind had in front of it", below).
**For whoever uses it**: compare lessons of different length only with `mind.stream.promptTokens` high enough that all of them fit.
**Limits**: one model; the example is words in a list, not a wall one sees; what came back each turn was not in the log of these runs.

## 2 Jan, what the mind had in front of it: `mind.stream.trace` in `streets` (Qwen3-8B; probes/streets-recalled-8b.json)
The log now keeps what came back before each decision. Six rows from the tests above played again with it, seeds 0 to 11, 48 last walls a row. 2027-01-02T09-54-18-245Z.json. "There": the street's own
rule, in its mason's words, was among the memories at every turn of that wall. It was there at all of a wall's turns or at none.
| | Score | There | Of those, laid whole | Not there | Of those, laid whole |
|---|---|---|---|---|---|
| rule said, room 250 | 0.77 | 36 | 30 | 12 | 0 |
| rule and example, room 250 | 0.54 | 18 | 13 | 30 | 0 |
| rule said, room 420 | 0.88 | 47 | 35 | 1 | 0 |
| rule and example, room 420 | 0.70 | 30 | 21 | 18 | 0 |
| a night, no sleep | 0.74 | 36 | 29 | 12 | 0 |
| a night, sleep | 1.00 | 48 | 48 | 0 | |

**The trace works**: it parts two failures the score mixes, a rule that did not come back (never once laid whole, 0 of 73) and one that did and was not followed (39 of 215).
**What was guessed above holds, now seen.** Rule and example did worse as the rule was less often there: where it was, it was laid whole about as often as when only said (34 of 48 against 65 of 83). That
was so with more room too, so there is no sign that the example itself gets in the way.
**Sleep brought the older rules back**: without it the first two streets learned had their rule there on 13 of 24 walls and the last two on 23 of 24; with it, on all 48.
**It did something more**: with sleep a rule that was there was always followed, without it on 29 of 36 walls. Why is not known.
**Limits**: one model, the same 12 sets of rules in every row.

## 2 Jan, do people pass on their reasons? `queue` with words of their own (Claude Haiku; probes/queue-words-haiku.json)
The same queue with its two wrong signs in front, and now each tells those after them one sentence of its own, read beside its pick (`passes=words`). They are asked for a sentence, not for a reason. Seeds 0 to 3,
28 queues, 196 picks, 562 calls. 2027-01-02T10-31-54-327Z.json. The other rows are from "a wrong start spreads" above, seeds 0 and 1.
| What those after are given | Right | By place, first to seventh | Queues whose last three were all wrong |
|---|---|---|---|
| the picks | 0.00 | all 0 | 14 of 14 |
| the picks and the signs, by the test | 0.43 | 0, 0, 0, 0, 1, 1, 1 | 0 of 14 |
| the picks and a sentence by each | 0.58 [0.57, 0.59] | 0, 0, 0.07, 1, 1, 1, 1 | 0 of 28 |

**The setting works**: `toldSign` and the picks read what people chose to say, and it moved them.
**Given one sentence, nearly everyone passed on its evidence** (99 % of sentences spoke of the sign and named its colour), also those who picked against it: "My sign says red, but Bruno and Carla both say
blue". That was enough to end every wrong start, one place sooner than when the test showed the signs: with two signs against two, the fourth went with its own, often to those words "weigh your own sign".
**Limits**: one model, and an unusually candid one; the instructions speak of signs, so what to say was close at hand; nobody gains by being followed or loses by being wrong. In a few sentences the signs were
counted wrong. Whether people who talk freely, with other things to say, pass on why they think so is not tested here.

## 2 Jan, judge alone first, then share: `queue` with `alone` (Claude Haiku; probes/queue-alone-haiku.json)
From the Delphi method: the first few pick without seeing anyone's pick, all know it, and those after them see every pick. Nobody explains anything. Seeds 0 and 1, 14 queues and 98 picks a row, 784 calls.
2027-01-02T11-01-09-566Z.json; the first row is from "a wrong start spreads" above.
| | Right | By place, first to seventh | Queues whose last three were all wrong |
|---|---|---|---|
| wrong start, all in turn | 0.00 | all 0 | 14 of 14 |
| wrong start, 3 alone | 0.71 | 0, 0, 1, 1, 1, 1, 1 | 0 of 14 |
| wrong start, 4 alone | 0.71 | 0, 0, 1, 1, 1, 1, 1 | 0 of 14 |
| right start, all in turn | 1.00 | all 1 | 0 of 14 |
| right start, 4 alone | 0.92 [0.90, 0.94] | 1, 1, 0.50, 0.93, 1, 1, 1 | 0 of 14 |

**The setting works**: who sees what, with not a word passed on, ended every wrong start.
**It is a trade**: after a right start those who judged alone could not be put right by the others, and some laid their own wrong sign. After a wrong start nobody did better than by following their own sign alone
(the floor is 0.71 too): judging alone kept the mistake from spreading and did not mend it for the two who made it, who do not pick again.
**Limits**: one model, answering nearly the same each time; five signs of seven right, and told so. With signs less often right, three alone may not be enough.

## 2 Jan, on how few people does an act rest? A measure from software teams, read from the villages already lived (Claude Haiku's villages; no new run)
`pnpm sim keepers <act> <village>...` on the 24 villages without real people in them. Floor and ceiling are made-up villages (`docs/watching.md`, "On whom an act rests").
**The measure works**: where the work falls to anyone it says so in 97 to 98 % of made-up villages, and it finds two people who do most of it in 95 % with seven days.
**A hint of trades, no more**: of 76 readings (an act in a village where it was done) 7 had p under 0.05, where chance gives two or three. Clearest in `haiku-two-b`, nine days: Marc, Pau and Vera stored on 7 to 9 of them
(p 0.003) while Rosa, Vera and Nuria gave on 6 to 8 (p 0.004), and Pau gave on one. In `haiku-3` Vera, Rosa and Ines did most of the storing (p < 0.001).
**Cooking rests on nobody in particular** in 14 of 15 villages; in the other, two days long, the same four cooked on both.
**Limits**: four acts in the same villages are not separate evidence, many of the villages are copies of a few, and most add two to five days, where trades are seldom seen.

## 2 Jan, memories that fade with disuse: `mind.stream.forget` in `streets` (Qwen3-8B; probes/streets-forget-8b.json)
A memory not used for a while is gone, and one that comes back after being away lasts twice as long. Practice street by street (`blocked`) or streets in turn (`mixed`), seeds 0 to 11, 48 last walls a row.
2027-01-02T11-33-28-641Z.json; the first row is from "what the mind had in front of it" above. "There": the street's own rule was among the memories at that wall.
| | Score | Against keeping all | There | Of those, laid whole | Not there | Of those, laid whole |
|---|---|---|---|---|---|---|
| blocked, keeps all | 0.77 | | 36 | 30 | 12 | 0 |
| blocked, forget 60 | 0.72 | -0.05 [-0.12, 0.00] | 34 | 28 | 14 | 0 |
| blocked, forget 25 | 0.64 | -0.13 [-0.21, -0.05] | 27 | 22 | 21 | 0 |
| mixed, keeps all | 0.81 | | 43 | 30 | 5 | 0 |
| mixed, forget 60 | 0.73 | -0.09 [-0.15, -0.03] | 37 | 26 | 11 | 0 |
| mixed, forget 25 | 0.62 | -0.19 [-0.27, -0.12] | 30 | 19 | 18 | 0 |
| ceiling (blocked), forget 25 | 0.81 | | 27 | 23 | 21 | 7 |

**Forgetting works as a setting**: the sooner memories go, the less often the rule is there and the lower the score, mostly for the streets learned first (at 25, blocked: there on 5, 3, 7 and 12 of 12 walls, first
learned to last).
**It did not make spaced practice pay**, which is what the doubling was for. Mixed practice did bring rules back after a gap (0.73 times a street before the last walls, against 0.06 in blocked), yet with forgetting
it scored the same as blocked: -0.02 [-0.11, 0.07] at 25, 0.00 [-0.12, 0.11] at 60. Fewer than one return a street is little to build on; more rounds of practice would give the rule more to work with.
**Limits**: one model; "blocked, keeps all" was played in an earlier run; the intervals are wide enough to hide a small gain from mixing.

## 2 Jan, who is echoed? A measure from the study of power in talk, read from the villages already lived (Claude Haiku's villages; no new run)
`pnpm sim echo <village>...` on the 24 villages without real people in them; 22 have days of their own to read. Floor and ceiling are made-up villages (`docs/watching.md`, "Who is echoed").
**The measure works**: with no echo it says there is some in 4 to 8 % of made-up villages, and with 800 answers it finds one word in twenty taken over in 98 %. Whom it leans to takes many more answers than whether it is there.
**Answers echo**: in 21 of 22 villages small words came back more often than when the same answers are paired with other messages of that day, by one and a half to six words in a hundred heard. Part of it may be
that both speak of the same moment.
**To whom it leans, a hint at most**: 3 of 22 villages lean to some people with p under 0.05, where chance gives one: `haiku-two-d` (Teo, p < 0.001), `haiku-3` (Nuria) and `haiku-3-clara5` (Pau).
**Clara, the cook or teacher who arrives in some of them**, is the one person to look at beforehand, and shows no steady sign: echoed more in one village (`few-2-cook-1`, p 0.010), less in two (`few-2-teach-1`, 0.972; `haiku-3-clara5`, 0.996).
**Limits**: one model speaks for everybody; many villages are copies of a few.

## 2 Jan, told again, or brought back from memory? `streets` with `revisit` (Qwen3-8B; probes/streets-revisit-8b.json)
People remember what they had to bring back better than what they were told again. Each street is visited three times, streets in turn: the mason says the rule each time (`told`), or only the first time and the
other walls are laid from memory (`recall`). Seeds 0 to 11, 48 last walls a row. 2027-01-02T12-10-37-323Z.json. "There": the street's rule was among the memories at that last wall.
| | Score | Later visits | Last walls laid by another street's rule | There | Of those, laid whole | Not there | Of those, laid whole |
|---|---|---|---|---|---|---|---|
| one visit | 0.81 [0.72, 0.90] | | 0.02 | 46 | 33 | 2 | 0 |
| told again | 0.77 [0.66, 0.87] | 1.00 | 0.25 | 36 | 30 | 12 | 0 |
| from memory | 0.84 [0.75, 0.93] | 0.81 | 0.08 | 44 | 35 | 4 | 0 |
| told again, forget 25 | 0.60 [0.52, 0.67] | 1.00 | 0.46 | 25 | 20 | 23 | 0 |
| from memory, forget 25 | 0.68 [0.54, 0.81] | 0.71 | 0.17 | 37 | 27 | 11 | 0 |
| rule never told (floor) | 0.23 [0.19, 0.27] | 0.24 | 0.00 | | | | |

**The setting works**, and the later visits now say something: told again they are laid right whatever is remembered; from memory they show what is. Of the streets whose two later walls were whole, 25 of 26 last walls
were whole; of those with none, 4 of 13.
**No gain shown from bringing it back**: 0.08 [-0.06, 0.22] over being told again, 0.08 [-0.09, 0.24] with forgetting. Both lean the way they do in people, and both could be chance.
**Nor from hearing it three times rather than once**: -0.05 [-0.16, 0.05]. Told again, the last walls more often had another street's rule in front of them and not their own: the same sentence kept three times may take
the room of other rules. That is a guess from the counts.
**Limits**: one model; to tell a gain of this size from chance would take about ninety sets of rules, at the spread seen here. The floor was played in two goes, as the model server was stopped too early the first time.
