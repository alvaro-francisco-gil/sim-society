# Generative agent-based modeling with actions grounded in physical, social, or digital space using Concordia (Vezhnevets, 2023)
- **Link:** https://arxiv.org/abs/2312.03664 | **Read:** abstract only | **Date read:** 2026-12-04
- **Licences:** paper arXiv; Concordia library open source (Apache-2.0 per its repo; not re-checked)
- **Task:** academy (the text-only twin)

## What they compute (in our terms, not theirs)
A library for generative agent-based models. Agents act by describing what they want in natural language; a special
**Game Master** agent (an LLM, after tabletop role-playing) decides what happens: it checks physical plausibility,
describes the effects and keeps the world state.

## Data and protocol
A framework paper with example simulations.

## Reported numbers (selected)
None recorded.

## Discrepancies
Not checked.

## What it means for us
- This is the canonical **text-only** way to run a society, and the natural form of our text twin. Its key property is
  the one our Minecraft design removes: in Concordia an **LLM decides whether an action succeeded**; in Minecraft the
  game does. Comparing the same scenario under both answers "what do we gain from Minecraft" directly: does a model
  game master let a student "succeed" at a procedure it has not actually learned?
