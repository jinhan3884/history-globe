# Polygon Repair Plan v0.1 (327 CONFIRMED_TOPOLOGY_DEFECT)

Status: PLAN ONLY — no production polygon has been modified. Requires
explicit approval before execution. Companion to
`POLYGON_DEFECT_ROOT_CAUSE_ANALYSIS_V0_1.md`.

## Summary

```text
327 total

By defect type:
  SELF_TOUCH:                 326
  CROSSING_SEGMENTS:            1
  TRIANGLE_ARTIFACT_SUSPECTED: 20 (subset of the above)

By root cause:
  RAW_SOURCE_DEFECT:            153
  PIPELINE_INTRODUCED:           20
  NO_RAW_COMPARISON (unnamed):  154

By repair strategy:
  A (pipeline fix + regenerate):  20
  B (safe automatic repair):      78
  C (semi-automatic + review):    75
  D (manual source repair):        0
  E (keep quarantined):          154

Estimated fixable by one pipeline correction:  20 (STRATEGY_A slice)
Estimated safe auto-repair candidates:         78 (STRATEGY_B slice)
Manual review required:                        75 (STRATEGY_C slice)
Remain quarantined:                           154 (STRATEGY_E slice)
```

## Execution order (when approved)

1. **STRATEGY_A first (20 defects, 2 slices audited).** Add a
   self-intersection guard to the prepare pipeline — after
   `trimThinOverlaps`, re-run the exact ring-topology check; when a feature
   comes out defective but its raw input was clean, fall back to the
   pre-trim geometry for that feature (and log a repair entry). Then
   regenerate the affected slices and re-derive entities/knowledge for them.
2. **STRATEGY_B (78 defects).** Deterministic in-pipeline repair step:
   `polygon-clipping union` (MakeValid proxy) with the acceptance gate below,
   applied during `prepare-data.ts` so outputs stay reproducible. Record a
   `RepairEntry` per repaired feature (the pipeline already reports repairs).
3. **STRATEGY_C (75 defects).** Same repair but gated on per-feature human
   sign-off driven by `visual-review/report.html` + the metrics table;
   anything approved joins B's pipeline step.
4. **STRATEGY_E (154 unnamed).** Add bbox/centroid spatial matching against
   raw features in a follow-up analysis to upgrade them to A/B/C; until then
   they stay quarantined.

## Acceptance thresholds (P8, measured — not invented)

A repair is auto-acceptable only when ALL hold:

```text
topology valid after repair            (required)
|area delta|           ≤ 0.01 %        (measured p75 ≈ 5e-13 %)
centroid shift         ≤ 0.01°         (measured p75 ≈ 5e-13°)
bbox change            ≤ 0.063°        (measured p75)
islands lost           = 0
part-count after       ≤ part-count before
```

Measured on the 327 candidates: 278/327 produce valid topology; only 2 lose
a component; area movement is at machine epsilon because self-touch spikes
enclose near-zero area. Anything failing the gate goes to STRATEGY_C/E.

## Shape-preservation check (P9)

Per-candidate metrics cover protrusion/indentation change (area + bbox +
centroid), island loss (part-count), corridor loss (visual pack). The
31-case visual review pack (`visual-review/report.html`) renders current
geometry with the exact defect coordinate marked; repair overlays are added
at execution time (candidate geometries are not persisted in v0.1).

## Quarantine policy

Unchanged during and after this plan until each repaired feature passes the
acceptance gate AND a full Source QA re-run:

```text
display_allowed     = true
derivation_allowed  = false
reason              = CONFIRMED_TOPOLOGY_DEFECT
```

## Verification plan for execution

- Re-run `scripts/polygon-defects-analysis.ts`: CONFIRMED count must drop to
  the quarantined remainder.
- Re-run `npm run validate:sources` (both modes): no new INVALID/CONFLICT.
- Entity registry + knowledge rebuild for regenerated slices
  (extract-entities → match-wikidata → build-knowledge).
- Full vitest suite, typecheck, lint, production build.
- Browser regression on the globe (defect-free slices must render
  identically; repaired features render without artifacts).
