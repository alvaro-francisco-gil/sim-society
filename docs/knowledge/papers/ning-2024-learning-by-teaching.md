# Can LLMs Learn by Teaching for Better Reasoning? A Preliminary Study (Ning, 2024)
- **Link:** https://arxiv.org/abs/2406.14629 | **Read:** abstract only | **Date read:** 2026-12-04
- **Licences:** paper arXiv
- **Task:** teach-skill (does teaching change the teacher), academy (peer teaching)

## What they compute (in our terms, not theirs)
Whether an LLM improves by teaching others (learning by teaching, LbT), at three levels: observing students' feedback,
learning from that feedback, and learning iteratively; used both at inference time and in fine-tuning, on reasoning
tasks.

## Data and protocol
Not read beyond the abstract.

## Reported numbers (selected)
Abstract claims: material that students learn from more easily has clearer, more accurate logic (with in-context
learning as the student's learning); teaching weak models may improve strong ones; teaching several diverse
students may beat teaching one.

## Discrepancies
Not checked.

## What it means for us
- Measure the **teacher's** post-test too: in the academy, peer teaching may raise the teacher's own skill.
- "Teachability" of an explanation is a property we can read from student outcomes, giving a world-graded measure of
  explanation quality.
- Diverse students beating one student supports varying student profiles rather than cloning one.
