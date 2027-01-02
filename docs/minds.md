# Minds after the brain

A sub-line of `minds` ([knowledge/goals.md](knowledge/goals.md)): shape what surrounds the language model after what
neuroscience knows, one mechanism at a time, each a tool that is off by default (Álvaro, 2026-12-29: "make the mind of the
agent the closer that we can to what we have learnt from neuroscience"). Direction:
[D-minds](knowledge/directions.md). What comes next: [plans/ongoing/minds-after-the-brain.md](plans/ongoing/minds-after-the-brain.md).

**What closeness means here.** The model's inside is not ours to rearrange. A tool copies what a mechanism does (what is
stored, brought back, lost, attended to), not its anatomy, and nothing found with it is a fact about brains. The weights
can change only by training (`docs/generations.md`).

## The map

| In the brain | What it does | Here | Digests |
|---|---|---|---|
| Working memory | Holds the moment | `mind.memorySteps` (docs/memory.md) | |
| Hippocampus | Stores episodes fast | `mind.stream` (docs/memory.md) | [mcclelland-1995](knowledge/papers/mcclelland-1995-complementary-learning-systems.md) |
| Neocortex | Learns slowly from many episodes | generations: weights trained on a run (docs/generations.md) | [mcclelland-1995](knowledge/papers/mcclelland-1995-complementary-learning-systems.md) |
| Habits | What worked, without thinking | `mind.skills` (docs/memory.md) | |
| Replay in sleep | Brings the useful past back | `mind.sleep`: `replay`, `episodes`, `older` | [mattar-2018](knowledge/papers/mattar-2018-prioritized-replay.md) |
| Dreaming | Recombines; what for is disputed | `mind.sleep`: `scenes`, `strangeness`, `keep` | [hoel-2021](knowledge/papers/hoel-2021-overfitted-brain.md), [lewis-2018](knowledge/papers/lewis-2018-replay-creativity.md), [wamsley-2010](knowledge/papers/wamsley-2010-dreaming-learning-task.md) |
| Synaptic downscaling | Weakens what was not used | `mind.sleep`: `fade`, `strengthen` | [tononi-2014](knowledge/papers/tononi-2014-price-of-plasticity.md) |
| Prediction error | What was not foreseen is kept better | `mind.stream`: `surprise` | [rouhani-2018](knowledge/papers/rouhani-2018-surprising-rewards.md), [song-2026](knowledge/papers/song-2026-d-mem.md) |
| Habituation | The same again counts for less | `mind.stream`: `repeats` | [xiong-2026](knowledge/papers/xiong-2026-experience-following.md) |
| Source monitoring | Told, seen, or only my idea? | `mind.stream`: `sources` | [xiong-2026](knowledge/papers/xiong-2026-experience-following.md) |
| Forgetting | What is not used goes, and what comes back after a while stays longer | `mind.stream`: `forget` | |
| Gist | What several moments share is brought back once, not each of them | `mind.stream`: `echoes` | |
| Holding a goal in mind | What one is to do now wins over what one usually does | `mind.stream`: `instructions`; `mind.briefs` | |
| Reconsolidation, mind-wandering, emotion on memory | | not built | |

## Surprise, repeats and sources

    "mind": { "stream": { "surprise": 3, "repeats": "once", "sources": "told" } }

Three levers of the memory stream, each off by default and apart from the others; none costs a model call.

| Lever | Default | |
|---|---|---|
| `surprise` | 0 | importance a moment gains when nothing foretold it, and loses when all of it was foreseen. Foretold by words: how like the likest moment remembered, its words two by two. Foretold by result: how far from how that kind of action has been ending (a Rescorla-Wagner expectation). The larger of the two counts |
| `repeats` | `"kept"` | `"once"`: a moment lived again word for word is one memory that says how many times. It never weighs less for it: what is said again is not to be lost |
| `sources` | `"plain"` | `"told"`: what one laid, wrote or said oneself comes back saying that nobody has confirmed it |

Shown working in `docs/test-log.md`. Where a wrong guess came before the lesson (30 Dec, the old guess) surprise with sources did best
on both models, and repeats did nothing. Where there was no guess to put down and little room (1 Jan, 90 tokens) it harmed Qwen3-8B:
`sources` adds words to each memory, and may cast doubt on a right note.

Code: `src/agent/memory-stream.ts`; tests: `tests/memory-stream.test.ts`. Surprise is worked out, not asked for: an agent that
says what it expects before each act would cost tokens every turn. Sleep brings back by importance, so what surprised comes back first.

## Instructions against habit

    "mind": { "stream": { "instructions": "stored" }, "briefs": "after" }

What an agent remembers doing can win over what its instructions say now. Two levers, both as before by default:

| Lever | Default | |
|---|---|---|
| `stream.instructions` | `"apart"` | `"stored"`: each sentence of a phase's instructions is also a memory, "I was told: …"; the same sentence again is one memory, fresh once more |
| `briefs` | `"before"` | where the instructions stand in the prompt: before the notebook and memories, `"after"` them, or `"both"` |

Shown working in `docs/test-log.md` (30 Dec, instructions remembered as told): stored helped both models, after did as well
on Qwen3-8B only. Part of what storing does is to take the room of old memories, so its worth depends on `promptTokens`.

Code: `src/agent/memory-stream.ts`, `src/agent/mind.ts`; tests: `tests/memory-stream.test.ts`.

## Echoes

    "mind": { "stream": { "echoes": 0.5 } }

`echoes` (1 by default: nothing is left out; down to 0.2): a memory stays behind when more than this share of it, by what was
said or done and three words at a time, is in one that already comes back. The room goes to the next memory. Nothing is merged
or lost: in real streams two *different* patterns are 0.7 to 0.8 alike by their words and the same one in other words about
0.4, so merging what looks alike would mix a corrected rule into the wrong one. Words in order, so the same colours in another
order are something new; the same thought in quite other words still comes back twice.

Shown working in `docs/test-log.md` (30 Dec, echoes): it does thin the old guess out, but the score rose clearly in one case only,
Qwen3-4B after a lesson, where the taught rule had seldom come back.

Code: `src/agent/memory-stream.ts`; tests: `tests/memory-stream.test.ts`.

## Forgetting

    "mind": { "stream": { "forget": 40 } }

Off by default (0): the stream then loses nothing by disuse, only the least important once it is full, and an old memory is just harder to bring back. With `forget`, a memory that has not come back for
that many steps is gone for good: 40 steps for one of importance 5, in proportion for others (something heard, 4, lasts 32). Each time it comes back after being away it will last twice as long, so that what is met again
after a while is kept longer than what is met many times in a row (Ebbinghaus; the same rule in spaced-repetition cards). A memory that stays in the prompt turn after turn does not count as coming back. What a
night makes fresh starts its time anew. Code: `fade` in `src/agent/memory-stream.ts`; tests: `tests/memory-stream.test.ts`.

## Sleep

    "mind": { "stream": {}, "sleep": {} }

Off by default; it works on the memory stream, and needs nights: `days`, a battery test with a `night`, or the open world, where it follows a `sleep` that
lasted until morning. Code: `src/agent/sleep.ts`; tests: `tests/sleep.test.ts`. In one night, for each agent:

1. **The day comes back.** Up to `episodes` moments heard, seen or done since the last night, the same words once. Salient
   first: importance, more for a failure, more for words rare that day, less for a moment like one already back. With
   them `older` moments of earlier days, at random.
2. **Scenes.** `scenes` times, three fragments run together into a short scene that never happened, one model call each.
3. **Morning.** One more call asks for at most `insights` insights, true of what was lived. They are stored as a
   reflection's are.
4. **Weights.** What came back gains `strengthen` and counts as fresh, as if just recalled (`freshen`); every other lived moment loses `fade`.
   Insights never fade.

| Lever | Default | |
|---|---|---|
| `replay` | `"salient"` | or `"recent"`, `"random"` (the control) |
| `episodes`, `older` | 12, 3 | how many come back; 0 of both: none |
| `scenes` | 2 | 0: replay alone |
| `strangeness` | 0.5 | how likely a further fragment is any moment ever lived, rather than the one most like the first |
| `keep` | `"faint"` | a scene stays as the weakest memory, saying it never happened; or `"nothing"` |
| `insights` | 3 | 0: none, and no call |
| `strengthen`, `fade` | 1, 0.5 | importance, which runs from 1 to 10 |
| `freshen` | `"returned"` | which count as just recalled: what came back; or `"random"`, as many others (the control for which); or `"none"` |

- **The questions carry no word of the theory** (no "dream", no "memory"): models have read it. A test holds this.
- **Its controls**: `days.reflectionPasses: 3`, the notebook rewritten with as many calls as a default night; and
  `episodes: 0, older: 0, scenes: 0`, the morning's insights asked for with nothing brought back, which parts what replay does from
  what a few short insights do. Use the second where little can be recalled (`promptTokens`): there, being short is a help by itself.
- `days.reflection` is separate and on by default: set it to `false` to have sleep alone.
- **Logged** as `memory` events with `part: "sleep"`: each `scene`, the `morning`, and the `night` (what came back, how
  many memories got stronger and fainter). The replay page shows them.
- A rerun with the same seed draws the same moments.

### What the first test showed

On Qwen3-4B a night of sleep before the test did slightly better than an empty night, and no better than replay without
scenes (`docs/test-log.md`, "a night between lesson and test"). With the notebook emptied at night (1 Jan) it showed no gain on
either model; replay did give insights that held the rule, which insights asked for with nothing brought back seldom did. With four
rules to keep apart (`streets`, 2 Jan) sleep helped Qwen3-8B clearly, and only by making what came back fresh: with `freshen: "none"` the gain was gone. The log shows it (`mind.stream.trace`): the older rules did not come back at the test without sleep, and did with it. Set `teach.preTest: false` with teach-skill: the stream
brings pre-test guesses back, and they win over the lesson.

### What the reading says against it

Expect little from scenes until shown. The nearest test, on an assistant with text memory, found no gain from distorted
nights, and false details kept as facts ([zou-2026](knowledge/papers/zou-2026-can-an-llm-dream.md)); ours are marked as
not having happened, and the lived moments are left as they were. In people the evidence that dreaming, apart from
replay, helps learning is mixed (wamsley-2010). Tononi and Cirelli hold that sleep protects and does not
strengthen: that is `strengthen: 0`. Lessons rewritten in place get worse with time
([zhang-2026](knowledge/papers/zhang-2026-faulty-memories.md)), which is why insights are only added.
