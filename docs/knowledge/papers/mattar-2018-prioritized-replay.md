# Prioritized memory access explains planning and hippocampal replay (Mattar, 2018)
- **Link:** https://doi.org/10.1038/s41593-018-0232-z (Nature Neuroscience; with Daw; author manuscript at PMC6203620) | **Read:** full text of the author manuscript, not the supplement | **Date read:** 2026-12-29
- **Licences:** manuscript free to read and mine for research under the publisher's terms; code github.com/marcelomattar/PrioritizedReplay (licence not checked)
- **Task:** minds (which moments should come back)

## What they compute (in our terms, not theirs)
Which memory is worth bringing back now? The one that would add most future reward, which they show is a product:
**gain** (how much better one would choose in that situation after thinking it over) times **need** (how often one expects to be
in that situation again). If either is zero, so is the value. A simulated agent that replays in this order
reproduces, in kind, many patterns of replay recorded in rats.

## Data and protocol
Reinforcement learning in two small grid worlds: a linear track (two 1 x 10 segments) and a 6 x 9 field with walls, 50 episodes
each, 20 replay steps before and after each episode. Compared with an agent without replay and with one that replays at
random. For sleep, a T-maze with a reward in one arm and the agent absent; need is then the long-run share of time spent in each place.

## Reported numbers (selected)
- Prioritised replay learns faster than random replay, which they also plot against none (curves; no effect size in the text).
- In sleep, moments leading to the rewarded arm are replayed much more than those leading to the empty one, as in rats.
- A bad outcome is replayed when a better action exists (a shock to avoid), and *not* when nothing better can be done (a reward gone to zero).

## Discrepancies
- The fit to rat data is qualitative, with no parameter fitting: agreement in direction, not in size.
- The authors call the gain rule "admittedly unrealistic": it needs to know what a replay would change before doing it.
- Worlds are small, fixed and deterministic; uncertainty is left out. The simulated agent also starts with a full model of its world.

## What it means for us
- **Partly supports "failed ones first".** A failure is worth replaying when it can change what one does next. A failure with no
  better option (no wood anywhere) is not, and surprise alone is not enough: this is where they part from earlier rules that replay any large error.
- **Our salience has no need term.** Importance, failure and rarity all stand in for gain. A rare moment may be one that
  never comes back, which here has value near zero. A cheap stand-in to try: how often moments like it happen across the whole
  stream (BM25 against past days), or whether it touches a current goal, *multiplied* by salience, not added.
- **Supports `random` as the control** for `salient`: it is their own comparison. `recent` is a second one.
- **Supports joining fragments never lived together:** replay in the model chains separate experiences into a path not walked
  before. But each piece is a true transition with its true outcome. That is recombination, not invention: it backs low
  strangeness and says nothing for scenes where things "turn out as they did not".
- In ours, replay changes no values; it only feeds the insights and the weights of memories. The speed-up is not to be expected from their result.
