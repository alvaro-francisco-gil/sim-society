# Why There Are Complementary Learning Systems in the Hippocampus and Neocortex (McClelland, 1995)
- **Link:** https://stanford.edu/~jlmcc/papers/McCMcNaughtonOReilly95.pdf (Psychological Review 102(3), 419-457; with McNaughton and O'Reilly) | **Read:** sections: the account of memory, interleaved against focused learning, the three principles, where reinstatements come from, the assumptions of the amnesia models; not the amnesia simulations' results nor the general discussion | **Date read:** 2026-12-29
- **Licences:** paper copyright American Psychological Association, author's copy; no code released with it
- **Task:** minds (why a night should mix the day with older memories)

## What they compute (in our terms, not theirs)
A theory plus small neural networks. One store takes in single events fast (hippocampus); another learns slowly what
many events share (neocortex). The fast store replays events to the slow one, a little each time, mixed with what it
already knows. The networks show why: a new fact taught alone overwrites its neighbours; the same fact mixed with the
old ones does not.

## Data and protocol
Simulation: a network that has learned facts about plants and animals (500 sweeps) is taught that penguins are birds that
swim and do not fly, either alone ("focused") or mixed with the old facts ("interleaved"), and is tested on both. The
biological side is a review of lesion studies in people, monkeys and rats.

## Reported numbers (selected)
- Focused teaching is faster on the new fact and damages the old ones, most of all what differs between penguins and other
  birds; interleaved teaching is slower and shows hardly any damage (curves of absolute error, no table).
- In some severe human cases the memories lost before a hippocampal lesion reach back 15 years or more: consolidation is slow.

## Discrepancies
- The hippocampus is a "black box" in their amnesia models: replay is assumed, not simulated.
- Direct evidence of replay reaching the neocortex was, in their words, "little"; what they had was replay in the rat
  hippocampus. That REM sleep mixes old and new is offered as a possibility ("Possibly, ...").
- A later review disputes the slow neocortex: new facts that fit what is known can settle fast
  ([tononi-2014](tononi-2014-price-of-plasticity.md) cites Tse et al. 2011 for it).
- The 2016 update (Kumaran, Hassabis and McClelland, doi 10.1016/j.tics.2016.05.004) was not reached in full text and is not used here.

## What it means for us
- **Supports two stores.** The day's episodes and the insights drawn from them stay apart, and an insight does not replace its episodes.
- **Asks for older memories in every night.** Their benefit comes from interleaving, not from replay as such. A night that
  replays only today's moments is their focused case. A share of older moments among those replayed is a setting to try, with none as the control.
- **Supports salience, as an assumption:** in their models stronger, more important events are stored more strongly and so
  replayed more often, and traces decay. It is put in, not found.
- **The mechanism does not carry over to a text memory.** Overwriting happens in shared weights; adding a line to a stream
  overwrites nothing. What can be damaged in ours is a notebook rewritten each night, and which memories get recalled.
  It applies as written to our generations, where weights are trained (`docs/generations.md`): mix old runs into each training set.
- Nothing here is about dreams.
