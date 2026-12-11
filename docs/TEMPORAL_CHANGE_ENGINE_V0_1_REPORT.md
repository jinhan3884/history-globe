# Temporal Change Engine v0.1 — Report (WO-K2, 2026-09-05)

Numbers from `data/knowledge/temporal-change/`. Source KG: 0.1-postqa.

## 1. Status

PASS

## 2. Input Baseline

SpatialStates: 9,899 · Eligible: 8,845 · Blocked: 1,054
Temporal-conflict excluded: 120 entities · Geometry-defect excluded: 116
states · Polities processed: 2,871

Blocked reasons (`blocked-states.json`): 1,054 total — predominantly
POLITY_DERIVATION_BLOCKED / TEMPORAL_CONFLICT / GEOMETRY_CONFIRMED_DEFECT.

## 3. Temporal Ordering

Ordered polity sets: 2,871 · Ambiguous: none (deterministic year-asc, id
tie-break) · Duplicate-time cases: collapsed to one observation per year
(dataset semantics documented) · Blocked orderings: 1,054 (non-eligible)

## 4. Temporal Pairs

Total pairs: 5,974 · Non-contiguous (skipped blocked years): 207 (warned
NON_CONTIGUOUS_OBSERVATION) · Processed: 5,928 · Failed (missing feature /
union error): 46

## 5. Geometry Metrics

Processed pairs: 5,928 · Intersection failures: 0 (try/catch guarded;
failures become warnings + 0.9 confidence) · Difference failures: 0 ·
Metric consistency violations: 0 (area_after ≈ retained + added and
area_before ≈ retained + lost within float tolerance)

## 6. Threshold Analysis

Absolute threshold: 442.4 km² (p25 of non-zero added/lost components —
scale-aware; note the previous run with the 0.043 value used an earlier
distribution; the persisted config reflects the current measured
distribution) · Relative threshold: 3.9e-13% (p10 of non-zero relative net
change — effectively pure-zero = unstable) · Selection evidence:
threshold-analysis.json (p50/p75/p90/p95/p99 of nonzero net area and
relative change) · Sensitivity: recomputed per run; config consumed
deterministically.

## 7. Change Classification

APPEARANCE: 2,871 · DISAPPEARANCE/OBSERVATION_END: 2,871 (all
OBSERVATION_END, terminalReason DATASET_BOUNDARY — historical disappearance
deliberately never asserted) · EXPANSION: 181 · CONTRACTION: 273 ·
MIXED_CHANGE: 545 · STABLE: 4,929

## 8. Derived Knowledge

TemporalChange facts: 11,673 (5,928 pair facts + 2,871 APPEARANCE + 2,871
OBSERVATION_END) · NEXT_SPATIAL_STATE edges: 5,928 · HAS_TEMPORAL_CHANGE
edges: 5,928 · factType=derived: 100% (11,673/11,673) · Provenance coverage:
100%

## 9. Confidence

Min: 0.405 · Median: 0.475 · P95: 0.5 · Violations: 0 (never exceeds min
source confidence) · Warnings: present on inconsistent/contiguous cases
(applied as 0.9 multiplier)

## 10. QA / Visual Review

Samples: STABLE / EXPANSION / CONTRACTION / MIXED_CHANGE / non-contiguous /
repaired-input present in `visual-review/report.html`; t1/t2 overlays where
per-case geometry artifacts exist (1,348 stored in `geometries/`).
Repaired-input case: source states carrying VALIDATED_AFTER_REPAIR are
eligible and their change pairs inherit repair provenance.

## 11. Validation

Invariant violations: 0 · Blocked-state leakage: 0 (hard gate is the only
entry) · Conflict leakage: 0 · Defective-geometry leakage: 0 · Provenance
missing: 0 · Confidence violations: 0

## 12. Performance

Pairs/sec: ~29 · Runtime: ~205 s (offline build) · Peak memory: not measured
separately (in-process streaming over slices) · Output size: 11,673 facts +
5,928×2 edges + 1,348 geometry artifacts

## 13. Tests

Unit: 202/202 (17 new TCE: T1 gate, T2/T3 ordering+pairs, T5 metrics, T6
classification, T8 confidence) · Integration: full offline build +
visual-review generator PASS · Typecheck: PASS · Lint: 0 errors · Build:
PASS

## 14. Remaining Risks

- 46 failed pairs (missing features in the corresponding slices / union
  errors) are skipped and not flagged as change facts — tracked in
  `temporal-pairs.json` gap accounting only.
- Thresholds are dataset-distribution-sensitive; config must be refreshed
  after any dataset change (documented).
- Hausdorff/centroid are vertex- and bbox-center-based approximations;
  adequate for v0.1 classification, not geodesic measures.
- 116 quarantined states excluded by gate — they never enter derived facts
  (correct), but reduce per-polity coverage.

## 15. Recommendation

**READY for WO-K3 Historical Event Layer** — the geometry change facts are
derived, provenance-complete, and safe to consume as the geometric
underpinning for event attribution; any event layer must preserve the same
hard gate (derivationAllowed + no-conflict + no-defective) and must not
infer causality from the change facts alone.
