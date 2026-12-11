# Step 08 — Historical Timeline Execution Report

**Date:** 2026-09-30
**Script:** `scripts/history-pipeline/08_build_historical_timeline.py`
**Output:** `data/normalized/historical-timeline.json`

## Summary

| Metric | Value |
|---|---|
| Total Step 07 records | 178,934 |
| Normalized temporal | 52,217 |
| Unresolved temporal | 126,717 |
| Step 06 facts loaded | 178,934 |
| Entities with timelines | 1,573 |
| Entities with only unresolved | 227 |
| Total timeline items | 52,217 |
| Duplicate candidates | 0 |
| Validation failures | 0 |

## Temporal Type Breakdown

| Type | Count |
|---|---|
| POINT | 45,854 |
| RANGE | 5,673 |
| APPROXIMATE | 674 |
| OPEN_END | 14 |
| OPEN_START | 2 |
| UNKNOWN | 0 |

## Overlap/Conflict Analysis

| Metric | Count |
|---|---|
| Overlap pairs detected | 204,016 |
| Conflict candidates | 35,774 |
| Entities with overlaps | See per-entity stats |
| Entities with conflicts | See per-entity stats |

## Files Created

1. `scripts/history-pipeline/08_build_historical_timeline.py` — Main timeline builder
2. `data/normalized/historical-timeline.json` (55.7 MB) — 1,573 entity timelines
3. `data/normalized/timeline-conflicts.json` (55.6 MB) — 35,774 conflict candidates
4. `data/normalized/timeline-overlaps.json` (8.4 MB) — 204,016 overlap pairs

## Files Verified Unchanged

| File | Status |
|---|---|
| `data/normalized/wikipedia-facts.json` | Unchanged |
| `data/normalized/ohm-facts.json` | Unchanged |
| `data/normalized/wikidata-facts.json` | Unchanged |
| `data/normalized/temporal-normalization.json` | Unchanged |
| `data/normalized/temporal-unresolved.json` | Unchanged |

## Validation Status

- entity ID vs items: ✓ (all match)
- start <= end: ✓ (0 issues)
- sort order: ✓ (all correctly ordered)
- stats consistency: ✓ (normalized counts match items length)
- unresolved facts not on timeline: ✓ (fact ID match verified)

## Design Decisions

1. **Entity grouping key**: Wikidata QIDs mapped to HA entity IDs via registry. Wikipedia already HA-prefixed. OHM uses raw ID.
2. **Entity names**: Registry lookup for HA entities; QID→name lookup for Wikidata; raw ID fallback.
3. **Temporal type**: Derived from existing Step 07 fields (precision, certainty, start/end). No new inference.
4. **Overlap detection**: Temporal adjacency check — pairs of items with overlapping time spans.
5. **Conflict detection**: Same property + overlapping time + different value. Not adjudicated.
6. **Duplicate detection**: Same factId appearing twice. 0 found.
7. **Unresolved handling**: Counted per entity, NOT placed on timeline. 120,611 unresolved tracked.
8. **No Step 09 work started**: Only pre-existing `09_slice_to_atlas_intervals.ts` present.