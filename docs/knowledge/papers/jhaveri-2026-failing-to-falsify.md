# Failing to Falsify: Evaluating and Mitigating Confirmation Bias in Language Models (Jhaveri, 2026)
- **Link:** https://arxiv.org/abs/2604.02485 (v2, listed as the NeurIPS 2026 camera-ready) | **Read:** main text to section 7; appendices not read | **Date read:** 2026-12-22
- **Licences:** paper CC BY 4.0; code not checked
- **Task:** teach-skill (finding a rule by trying, with right/wrong feedback)

## What they compute (in our terms, not theirs)
Whether a model finds a hidden rule by itself. It sees one example that fits, then for 45 turns guesses the rule in
words, tries a new example and is told only whether that fits. They count how often it tries examples its own guess
says should **fail**, against ones it expects to fit.

## Data and protocol
Rules over three integers, each starting example fitting four candidate rules; 80 test games a model. Eleven
model settings (Qwen3 8B, 14B and 32B with and without thinking, and others). A model judges whether a guess matches
the rule.
Two prompts from human studies: "try the opposite of your last example", and holding two complementary rules.

## Reported numbers (selected)
- Rule found within 45 turns, no special prompt: **Qwen3-8B without thinking 6%**, with thinking 21%; Qwen3-32B 33%
  and 41%; the best model 73%.
- The abstract's rise "from 42% to 56% on average" with the prompts.
- Trying examples expected to fail goes with finding the rule, across models.

## Discrepancies
- The 42% to 56% matches the **thinking** rows only (our average of their table: 42% with no prompt, 55% and 57% with
  the two prompts). Without thinking, our averages are 19%, 25% and 13%, and the text calls those results mixed. The
  abstract does not say so.
- Success counts any correct guess in 45 turns, graded by a model: generous compared with one test.

## What it means for us
- Our agents run Qwen3 with thinking **off** (`src/sim/cli.ts`) and at 4B, below the smallest model here. Expect
  practice with right/wrong marks alone to stay near the floor: a check on the setup, not a promising condition.
- Practice should add most when the rule has already been told or shown, so tries correct a nearly right idea.
- "Try something you think is wrong" is a cheap prompt to test, but its evidence is for thinking models.
- Their rules are familiar properties of numbers; ours is an arbitrary sequence, where one full example shows most
  of the rule. Difficulty does not transfer directly.
