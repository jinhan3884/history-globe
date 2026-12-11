# WO-N3 — 04. 200-Case Results (Phase 2)

Generated: 2026-09-07 · Machine-readable audit: `data/research/n3-200-case-audit.json`

## Source-coverage ledger (800 dispositions = 4 streams × 200)

```text
USED                        586
INSPECTED_NO_RELEVANT_FACTS 160
UNAVAILABLE_AFTER_ATTEMPT    29
AMBIGUOUS_MAPPING            25
RETRIEVAL_FAILED              0
NOT_ATTEMPTED                 0
```

Per stream: A_POLYGONS 200/200 USED (240/240 observation refs) · B_K2
200/200 USED · C_WIKIDATA 89 USED / 111 INSPECTED_NO_RELEVANT_FACTS (cached
docs genuinely lack all family PIDs) · D_WIKIPEDIA 97 USED / 49 INSPECTED /
29 UNAVAILABLE (no title mapping) / 25 AMBIGUOUS_MAPPING (polity↔language
pages) / 0 RETRIEVAL_FAILED.

## Actual consumption (not merely stored)

```text
Wikidata statements extracted        399  (qualifiers retained on 97,
                                           reference counts on 114)
Wikipedia sections fetched           885  (157 unique pages)
Relevant sections selected           363
Passages used in research packs    1,848  (all ≥200 chars, year-tokened)
```

## Verification outcomes

```text
Research cases                       200/200 authored
verifyDraft PASS                     160 (80.0%)
REQUIRES_MANUAL_REVIEW                40 (20.0%)  — two re-author rounds;
                                        remaining problems: ungrounded years
                                        (LLM year invention), citation drift
COMPLETE_WITH_RESEARCHED_UNCERTAINTY 160
COMPLETE_SOURCE_GROUNDED               0 (no CONFIRMED cause exists — honest)
INCOMPLETE_RESEARCH / INCOMPLETE_SOURCE_RETRIEVAL
                                       0 (all retrieval succeeded or was
                                        honestly dispositioned)
```

## By era / region / change type (pass | review)

```json
```

See `data/research/n3-200-case-audit.json` (`byEra`, `byRegion`,
`byChangeType`) for the exact stratified tables.

## Honest reading

1. The workspace now demonstrably consumes Wikipedia History sections (1,848
   interval-relevant passages) and Wikidata statements (399, with
   qualifiers/references) — the Phase-0 gap is closed at the pipeline level.
2. The authoring LLM invents years in ~20% of long-interval drafts even with
   grounding instructions; those drafts are kept unpublished
   (REQUIRES_MANUAL_REVIEW) rather than relaxed — the deterministic N2
   narrative remains the published text for those 40 cases until manual
   review or a stricter constrained-decoding authoring pass.
3. COMPLETE_WITH_RESEARCHED_UNCERTAINTY (160) reflects the honest cause
   state: UNKNOWN_AFTER_RESEARCH dominates the dataset, as in N1.
