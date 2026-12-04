# MineLand: Simulating Large-Scale Multi-Agent Interactions with Limited Multimodal Senses and Physical Needs (Yu, 2024)
- **Link:** https://arxiv.org/abs/2403.19267 | **Read:** abstract and introduction, method skimmed | **Date read:** 2026-12-04
- **Licences:** paper arXiv; code github.com/cocacola-lab/MineLand (licence not checked)
- **Task:** academy (engine design)

## What they compute (in our terms, not theirs)
A multi-agent Minecraft simulator (Mineflayer-based) for 64 or more agents, with **limited senses** (agents see and
hear only nearby, so they must communicate) and **physical needs** (food, resources), plus an agent framework (Alex)
for juggling several tasks. A benchmark of programmatic, creative and hybrid tasks.

## Data and protocol
Not read in depth.

## Reported numbers (selected)
None recorded here.

## Discrepancies
Not checked.

## What it means for us
- Limited hearing is a design choice we should copy for the academy: if every agent hears every chat line, rooms and
  co-presence mean nothing. Chat range by distance makes "who was in the room" decide who learned.
- Physical needs are what makes teaching cost something; peaceful mode currently keeps hunger full.
