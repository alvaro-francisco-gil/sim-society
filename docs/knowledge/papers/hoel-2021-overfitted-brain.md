# The overfitted brain: Dreams evolved to assist generalization (Hoel, 2021)
- **Link:** https://doi.org/10.1016/j.patter.2021.100244 (Patterns 2(5), 100244; open at PMC8134940; preprint arXiv 2007.09560) | **Read:** full text (journal version) | **Date read:** 2026-12-29
- **Licences:** paper CC BY-NC-ND 4.0; no code or data
- **Task:** minds (why recombined scenes, and not only replay)

## What they compute (in our terms, not theirs)
Nothing: it is a hypothesis paper with no experiment. The claim: a day is a small, repetitive sample, so a brain that learns
from it overfits; dreams are deliberately distorted input (sparse, strange, told as a story) that restores
generalisation, as noise and randomised data do in deep networks. The strangeness is the function, not a flaw.

## Data and protocol
A review of sleep and dream studies and of three deep-learning practices (dropout, domain randomisation, generated
training data), then predictions: losing dreams should hurt generalisation more than memorisation; over-repeating a task
should trigger dreams about it; artificial dream-like input should partly stand in for dreams.

## Reported numbers (selected, all cited from others)
- Under 1 to 2% of dream reports have to do with episodic memories: dreams are not replays of the day.
- 50 to 70% of sudden awakenings bring a dream report.

## Discrepancies
- The author grants that there is "no strong empirical evidence" that the content of dreams changes synapses and
  teaches as waking experience does. That is the link the hypothesis needs.
- Much of its human evidence is about sleep, not dreams (insight, word use in infants), and he criticises rival theories for the same.
- The hypothesis is broad: he calls it "an umbrella hypothesis", so few results would count against it.

## What it means for us
- **The source for `strangeness`**, and for grading a night by a *changed* task, not by recall. The prediction to test:
  scenes help on the task that differs and do little on the same task. If they help recall only, that is not this hypothesis.
- **Against scenes as rehearsal.** He argues it is unlikely that strategies which originate in dreams work in the real world.
  So an insight taken from a scene has no support here; the scene is meant to loosen, not to teach a fact.
- **Against replay as dreaming.** Replaying the day's episodes is a separate mechanism, and he argues dreams are not that. Our tool
  joins two theories that compete; `scenes: 0` (replay alone) and scenes with no replay-based weighting are different claims and need separate runs.
- **The analogy is weakest for us.** Noise regularises a learner whose weights are fitted to the day. Our agents' weights do not
  change at night; the scenes only pass through a prompt. The first test on such an agent found no benefit
  ([zou-2026](zou-2026-can-an-llm-dream.md)). The fair case is a generation trained on its days with and without
  dream-like variants (`docs/generations.md`).
- His cue for when to dream is repetition: a moment lived many times. Ours keeps repeated moments once and favours rare ones, which is the opposite choice.
