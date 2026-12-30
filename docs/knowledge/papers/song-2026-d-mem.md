# D-MEM: Dopamine-Gated Agentic Memory via Reward Prediction Error Routing (Song, 2026)
- **Link:** https://arxiv.org/abs/2603.14597 (v1, 15 March 2026; preprint, "under review") | **Read:** full text with appendices | **Date read:** 2026-12-30
- **Licences:** paper CC BY 4.0; code github.com/london-and-tequila/dmem (GitHub shows no licence)
- **Task:** minds (surprise as the gate of an agent's memory)

## What they compute (in our terms, not theirs)
Each line of a long chat gets two scores. *Surprise*: how unlike its nearest stored memory it is, by embeddings, against the running average of such
likeness (no model call). *Utility*: how long it will matter, by a small model call. Their product, `utility x (surprise + 0.4)`, decides whether the line is
skipped, stored, or stored with old memories rewritten around it. Skipped lines go to a small raw buffer, read when recall is unsure.
No reward and no prediction is involved: "reward prediction error" is a name for novelty times usefulness.

## Data and protocol
LoCoMo, questions on long conversations (199 questions), GPT-4o-mini; clean, and with invented small talk mixed in. Against A-MEM, which processes every line in full.

## Reported numbers (selected; F1)
- Clean: overall 37.4 against 35.9% for A-MEM; questions joining several facts 42.7 against 27.0%; questions on one fact 21.6 against 44.7%.
- With noise: 0.369 against 0.336, with 319K tokens against 1,648K.
- Skipping is decided by utility, whatever the surprise. Real lines were skipped *more* than noise: 53.9 against 43.2%.
- Variants under noise: adding surprise and utility 0.334; multiplying them, final gate, 0.324; the same gate plus word search (BM25) and the raw buffer 0.369.

## Discrepancies
- "Strictly outperforming" does not hold: on clean data it loses on one-fact, time, open and adversarial questions, and on open ones under noise.
- The text says 75% of lines are noise; its figure counts 308 noise and 419 real, 42% (75% is noise over real).
- By that figure about 49% of lines are skipped; the ablation says 41.1%. The text calls storing the dominant route, but by those counts skipping is the commonest (storing about 44%).
- No variant without surprise, and no repeats or intervals. The final gate scores below the plain sum, and the gain came with search and buffer, not with the gate.
- "Useful but expected" lines are said to be stored; with their thresholds that needs utility of 0.75 or more.

## What it means for us
- **Supports the feasibility only**: surprise as distance to the nearest memory, with no model call, is what they do too. Nothing here shows that surprise improves an
  agent; the gate's work is done by utility, which we do not have.
- **Speaks against surprise alone.** They found odd but useless lines score high, and multiply by utility for it. Ours *adds* to an importance fixed by kind. Watch
  for small talk and first guesses that rise only for being new.
- **Plain facts suffer first.** The lines lost were short and simple, as a stated rule is. So weigh down, never discard: ours keeps the moment, unless
  the memory is full, when the least important goes first.
- **A contradiction can look expected.** They hope a contradicting line scores as surprising, but it shares most of its words with what it corrects. So ours
  compares words two by two: the same blocks in another order are new (`tests/memory-stream.test.ts`).
- **Scale and start.** They measure likeness against its running average, as raw values crowd together, and hold the gate back in the first turns, when all is new.
  Ours does neither: early moments, a pre-test guess among them, get the highest novelty.
- **Cannot tell us** about acting, following one's own guesses, small open models, or storing repeats once (untested there).
