# How Memory Management Impacts LLM Agents: An Empirical Study of Experience-Following Behavior (Xiong, 2026)
- **Link:** https://arxiv.org/abs/2505.16067 (v2, 10 October 2025; ACL 2026, doi 10.18653/v1/2026.acl-long.27) | **Read:** full text and appendices of the arXiv v2, curves by their captions and text; not compared with the ACL version | **Date read:** 2026-12-30
- **Licences:** paper CC BY 4.0; code github.com/yuplin2333/agent_memory_manage (GitHub shows no licence)
- **Task:** minds (why an agent repeats its own past, and what to store or drop)

## What they compute (in our terms, not theirs)
An agent keeps its past tasks with what it did, and sees the most similar ones as examples. They measure how far a present task's likeness to a
recalled one goes with likeness of the answers ("experience-following"), then change which episodes are stored and which are deleted.

## Data and protocol
Four agents: a toy one guessing a linear function (4,000 tasks), hospital-record queries (2,392), driving plans (2,000) and network-traffic
labels (1,000). GPT-4o-mini mostly; GPT-4o and DeepSeek-V3 on driving. One to six episodes recalled, by input likeness. Storing is
decided by nobody (all), by a model judging the result (coarse), or by the true answer (strict, which stands in for a person).

## Reported numbers (selected)
- Toy agent, with a growing memory: likeness of input and of output correlate at r ≈ 1. With a small fixed memory both stay low.
- Success, store all / fixed good memory / strict: toy 55 / 68 / 71%, hospital 13 / 17 / 39%, driving 32 / 40 / 51%, traffic 60 / 72 / 85%. Storing everything loses to never storing, in all four.
- Dropping episodes whose *later uses* went badly, on top of strict: hospital 38.7 to 42.1%, traffic 85.4 to 89.6%, driving 51.0 to 51.8%, toy 71.0 to 69.8%. Judged by the untuned model it helps hospital and harms driving (36.9 to 34.0%).
- Dropping also what is hardly recalled, strict: 248 episodes instead of 1,012 on hospital, at 42.3%.

## Discrepancies
- The same runs differ slightly between tables 1 and 2 (hospital, coarse 26.19 and 25.91; strict 38.50 and 38.67). No repeats or intervals are given, so gains of a point or two say nothing.
- Traffic's first memory is 50 episodes in table 1, 100 in the appendix.
- "Following" is a correlation: similar tasks have similar right answers anyway. The toy prompt also tells the model to keep to the demonstrations' content and format.

## What it means for us
- **Supports the diagnosis.** A test like an earlier one brings the earlier answer back, and the answer is repeated, wrong or not. It is not
  only a small model's fault. It does not show our exact case: no agent there had the rule stated in its prompt beside the bad memory, and none was a Qwen.
- **Speaks against surprise as the cure.** What helps is knowing whether an episode was *right*, or served well later. Surprise says only that it was
  new. A first wrong guess is new, so it gains weight. Our pre-test holds its verdict back, so nothing marks the guess as wrong.
- **Likeness drives following, and surprise only moves importance** (weight 1, against 2 for relevance). In the same test the old guess is still
  the most relevant memory. Expect a small effect; look at whether the guess is still recalled, not only at the score.
- **Storing repeats once: indirect support.** Fewer copies leave fewer to follow, and their much smaller memories cost little (at most 4.6 points, strict). But they drop by use and
  outcome, never by sameness, and one copy is enough to be followed (driving recalls a single episode).
- **Nearer remedies:** say in the memory that a guess was never confirmed (`sources: "told"`; not tested here), or let the outcome, once known, lower it.
- **Cannot tell us** about novelty scores, heard or seen moments, recency and importance in recall, or talk between agents.
