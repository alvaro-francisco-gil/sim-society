# Zones and room tags

**Priority:** medium
**Gate:** none
**Next:** named zones in the scenario, and the zone of each agent at each observation

**Goal.** Engine addition 5 (approved 2026-12-04). Named areas (a course room, a common room, the grove) with
bounds; the log records each agent's zone and the judge reports time per zone and who was with whom where. The shape
matches proximity-sensor data (pairwise contacts with time and place), so analysis written for real sensor data
could run on a simulated run with known ground truth.

- Contacts: pairs within the co-presence distance, with start, end and zone.
- Zones can carry rules later (who may enter, when): the academy's structures.
