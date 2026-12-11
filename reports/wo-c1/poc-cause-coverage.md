# WO-C1 — 200-change Cause-Enrichment PoC Coverage Report

Generated: 2026-09-06 · Pipeline: `npm run build:wo-c1` (deterministic; sample seed 20260906)

## Sample method

- Universe: all `changes` rows with `change_type != STABLE` (6,741 of 11,670 K2 facts).
- Researchability constraint: entity carries a Wikidata QID in `data/entities.json`.
- Stratification: change_type × era (ancient <500, medieval 500–1499, early modern 1500–1799, modern ≥1800); allocation proportional with min 2 per non-empty cell, trimmed/topped-up to exactly 200.
- Selection: mulberry32 PRNG, seed 20260906, over candidates sorted by `change_id` (fully reproducible).
- Region labels: approximate centroid buckets, reporting only.

## Headline numbers (exact)

```text
sample size                  200
cause rows written           160  (cause coverage 80.0%)
  UNKNOWN                    160
  PROBABLE                     0
  DISPUTED                     0
  CONFIRMED                    0
no cause row (NOT_RESEARCHED) 40  (EXPANSION/CONTRACTION/MIXED_CHANGE — claim
                                  lookups cannot establish war/treaty causation)
unresearchable (no QID)        0
source evidence rows          18  (source coverage 11.3% of sample)
narrative records            160  (narrative coverage 80.0%; 100% within 70–150 words, avg 83.1)
```

## By research rule (automated Wikidata pass)

| Rule | Mapping | Count |
|---|---|---|
| A | OBSERVATION_END + Wikidata P576 dissolution year == observation end year → DISSOLUTION / PROBABLE | 0 |
| B | OBSERVATION_END, no matching P576 → UNKNOWN / SEARCHED_NO_RELIABLE_CAUSE_FOUND | 79 |
| C | APPEARANCE with state-succession claims (P1365/P1366) → UNKNOWN / REQUIRES_MANUAL_REVIEW + evidence | 18 |
| D | APPEARANCE without succession claims → UNKNOWN / SEARCHED_NO_RELIABLE_CAUSE_FOUND | 63 |
| E | EXPANSION / CONTRACTION / MIXED_CHANGE → no cause row (needs event-level research) | 40 |

## By era

| Era | Total | UNKNOWN | No cause row |
|---|---|---|---|
| ancient | 21 | 14 | 7 |
| medieval | 83 | 72 | 11 |
| early_modern | 37 | 29 | 8 |
| modern | 59 | 45 | 14 |

## By change_type (sample allocation)

| Type | Total |
|---|---|
| APPEARANCE | 81 |
| OBSERVATION_END | 79 |
| MIXED_CHANGE | 22 |
| CONTRACTION | 9 |
| EXPANSION | 9 |

## Interpretation

1. **Rule A produced zero matches.** Atlas observation-end years are slice years
   (e.g. 1960, 1994); Wikidata P576 dissolution dates rarely coincide exactly.
   A looser match would either (a) contradict the dataset (dissolution before
   the last observed slice) or (b) be an inference. The strict rule is
   intentional: no unsupported DISSOLUTION causes were created.
2. **All 160 automated causes are UNKNOWN.** This is the semantically safe
   outcome. CONFIRMED requires a source that directly ties an event to the
   territorial change (e.g. a treaty text); the automated pass never asserts
   that. The 18 REQUIRES_MANUAL_REVIEW rows carry captured succession claims
   (e.g. Almoravid dynasty → Almohad Caliphate, P1366) as BACKGROUND_ONLY
   evidence ready for human verification.
3. **The 40 EXPANSION/CONTRACTION/MIXED changes need event-level research**
   (Wikipedia articles on specific wars/treaties), which is manual or
   LLM-assisted-with-verification work outside this WO's automated scope.
4. Per WO §14: source-grounded coverage is low (11.3% with any evidence, 0%
   beyond PROBABLE). Full-dataset rollout is **not** recommended on this
   pipeline alone; see implementation-summary.md recommendation.

## Reproduce

```bash
npm run build:change-cause   # tables from K2/K3/KG
npm run sample:poc           # 200-change sample (seeded)
npm run enrich:causes        # Wikidata pass (cached in data/change-cause/cache/)
npm run build:narratives     # narrative records
npm run build:ui-bundle      # runtime bundle
```
