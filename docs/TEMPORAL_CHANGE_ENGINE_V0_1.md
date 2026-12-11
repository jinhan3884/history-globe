# Temporal Change Engine v0.1 (WO-K2)

Status: v0.1. Work order:
`2026-09-05() Project_Alexandria_OMP_WO-K2_Temporal_Change_Engine_v0.1_Work_Order.md`.
Engine code: `src/knowledge/temporalChangeEngine.ts` (pure, browser-safe).
Offline build: `scripts/run-temporal-change.ts` →
`data/knowledge/temporal-change/`. Visual QA: `scripts/tce-visual-review.ts`.

## Purpose

First History Atlas engine that produces **derived** knowledge from its own
spatial-temporal data: for each polity, consecutive eligible SpatialStates
are compared and geometric change facts (APPEARANCE, EXPANSION,
CONTRACTION, MIXED_CHANGE, STABLE, OBSERVATION_END) are computed.
**Snapshot comparison only** — no war/treaty/causality attribution, no
political continuity claims.

## Hard input gate (T1, fail closed)

```text
derivationAllowed === true
AND temporalStatus !== CONFLICT
AND geometryStatus !== CONFIRMED_TOPOLOGY_DEFECT
AND geometry_ref present AND time present AND polity link present
```

Blocked reasons recorded in `blocked-states.json` (STATES_DERIVATION_BLOCKED,
GEOMETRY_CONFIRMED_DEFECT, TEMPORAL_CONFLICT, MISSING_TIME_VALUE,
MISSING_GEOMETRY_REF, MISSING_POLITY_LINK, POLITY_DERIVATION_BLOCKED).

## Pipeline

```text
eligible states → chronological ordering (per polity, year asc,
  id tie-break) → adjacent pairs → pair geometry comparison
  (intersection/added/lost via polygon-clipping, geodesic area km²,
  centroid shift, Hausdorff) → classification (dual threshold) →
  confidence (≤ min(source confidence) × penalties) → derived facts
```

## Thresholds (T7, data-driven)

- `absoluteAreaThresholdKm2` = p25 of non-zero added/lost components
  (~0.043 km² for the current dataset)
- `relativeAreaThresholdPct` = p10 of non-zero relative net change
- Persisted in `config/temporal-change.json`; consumed by the build.
  Re-run analysis first, then apply.

## Derived fact model (T15)

```text
factType                     = derived
derivationMethod             = temporal_geometry_comparison_v0.1
engineVersion                = 0.1
sourceKgVersion              = 0.1-postqa
derivedFrom                  = [fromStateId, toStateId]
provenance                   = always present
confidence                   = min(source confidences) × penalties
```

Edges: `NEXT_SPATIAL_STATE` (chronological eligible ordering, derived) and
`HAS_TEMPORAL_CHANGE` (SpatialState → change fact node).

## Classification semantics

| Type            | Rule                                                                                 |
| --------------- | ------------------------------------------------------------------------------------ |
| APPEARANCE      | first eligible observation of a polity                                               |
| EXPANSION       | added meaningful, lost negligible                                                    |
| CONTRACTION     | lost meaningful, added negligible                                                    |
| MIXED_CHANGE    | both added and lost meaningful                                                       |
| STABLE          | both below both thresholds                                                           |
| OBSERVATION_END | last eligible observation; terminalReason DATASET_BOUNDARY (no dissolution asserted) |

DISAPPEARANCE/ENTITY_END is deliberately never asserted in v0.1: the engine
cannot distinguish dataset-coverage end from historical disappearance
without Wikidata dissolution grounding, which this work order leaves to the
Event Layer.

## Validation (T12)

Invariants enforced and verified in `validation-report.json`:

- no blocked/defective/conflict state used as input
- derived confidence never exceeds source confidence
- every derived fact has provenance
- no invalid/reversed/self pairs
- metric consistency (area_after ≈ retained + added, area_before ≈
  retained + lost) within float tolerance; inconsistencies yield warnings
  on the fact and a ≥0.9 confidence multiplier.

## Usage

```bash
npx tsx scripts/run-temporal-change.ts   # full offline build (~3.5 min)
npx tsx scripts/tce-visual-review.ts     # regenerate the visual QA report
```

## Outputs

```text
data/knowledge/temporal-change/
├── preflight.json              T0 baseline + hashes
├── eligible-states.json        T1 gate-passed states
├── blocked-states.json         T1 blocked states + reasons
├── temporal-pairs.json         T3 adjacent pairs (+ skipped counts)
├── temporal-change-facts.json  T6/T8 derived change facts
├── temporal-change-edges.json  T10/T15 derived KG edges
├── threshold-analysis.json     T7 metric distribution
├── confidence-policy.json      T8 policy + distribution
├── validation-report.json      T12 invariant report
├── stats.json                  T14 performance + classification counts
├── geometries/                 T9 added/lost/intersection per significant change
└── visual-review/report.html   T13 representative cases
```
