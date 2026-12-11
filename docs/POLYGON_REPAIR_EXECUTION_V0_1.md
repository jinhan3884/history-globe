# Polygon Repair Execution v0.1

Status: EXECUTED (A → QA → B → QA → C machine-accepted → Final QA). Work
order: `2026-09-04() Project_Alexandria_OMP_Polygon_Repair_Execution_v0.1_Work_Order.md`.
Companion analysis: `POLYGON_DEFECT_ROOT_CAUSE_ANALYSIS_V0_1.md`.

## Pipeline change (the durable fix)

`scripts/prepare-data.ts` now supports `--repair=none|a|ab|abc` (default
`none` keeps the historical pipeline byte-compatible):

- **Strategy A guard** (`src/geojson/repair.ts`
  `applyPostPipelineRepairs`): after `trimThinOverlaps`, every feature is
  re-checked with exact ring topology. A feature that trim made defective
  while its pre-trim geometry was clean is **reverted to the pre-trim
  geometry** and logged (`reverted-defective-trim`).
- **Strategy B** (mode ≥ `ab`): still-defective features in the RCA
  STRATEGY_B allowlist are union-normalized (MakeValid proxy) and kept only
  when the acceptance gate passes.
- **Strategy C** (mode `abc`): RCA STRATEGY_C features go through the
  identical gate; passing ones are `MACHINE_ACCEPTED` (reviewer = machine —
  never labeled human-reviewed), failing ones stay defective for review.

Raw archival sources (`data/raw/`) are never written.

## Acceptance gate

```text
topology valid after repair        (required)
|area delta|        ≤ 0.01 %       (RCA P8 measured)
centroid shift      ≤ 1.2 km       (≈ 0.01°)
bbox change         ≤ 0.063°       (RCA P8 measured p75)
islands lost        = 0
part-count explosion = false       (split 1→2 from resolving a crossing is allowed)
```

Metrics are geodesic where meaningful: spherical area (km²), haversine
centroid shift (km), symmetric discrete Hausdorff (km, informational), plus
the RCA degree metrics for regression comparability. For self-crossing rings
the pre-repair shoelace area cancels to ~0, so the area-delta criterion is
N/A there (Hausdorff/bbox/centroid still bound the change).

## Results

| Phase              | Attempted | Accepted | Rejected/downgraded              | New defects |
| ------------------ | --------- | -------- | -------------------------------- | ----------- |
| A guard            | 20        | 8        | 12 (pre-trim also defective → C) | 0           |
| B union repair     | 78        | 40       | 38 (gate failures → C review)    | 0           |
| C machine-accepted | 75+38     | 21       | 92 NEEDS_REVIEW                  | 0           |
| **Total released** |           | **69**   |                                  |             |

- Final exact-topology scan: **277 defective features** (was 327), feature
  count unchanged (15,998), 0 genuinely new defects (every flagged feature
  was verified defective in the pre-repair backup — the v0.1 union heuristic
  had missed 19 pre-existing self-touches outside the 327 set; they are
  outside this work order's scope and stay unquarantined-as-before).
- B accepted metrics: max centroid shift 0.38 km, max |Δarea| 0.008%,
  component loss 0. Max Hausdorff 337 km reflects removed spike tips
  (informational; mean ≈ 0 for touch-defects).
- Derivation eligibility: ALLOWED 187 → 191, BLOCKED unchanged (1,960).

## Quarantine (Gate R8)

- Released: **69** (A 8 + B 40 + C 21) — each required repair applied +
  exact topology PASS + preservation metrics PASS + Source QA PASS +
  provenance complete. `derivation_allowed = true`,
  `geometry_status = VALIDATED_AFTER_REPAIR` (`quarantine-release.json`).
- Remaining quarantined: 258 (C_NEEDS_REVIEW + rejected + unresolved).
- Strategy E: **154 — still quarantined**, untouched as required.

## Rollback (Gate R11)

- Pre-repair snapshot: `data/validation/polygon-repair/backup/` (53 files,
  SHA-256 recorded in `baseline.json`, verified 53/53 after execution).
- Restore: copy `backup/<file>` over `data/<file>`, then re-run
  `prepare-data.ts --repair=none` if the old pipeline output is desired, and
  re-run Source QA. Verified feasible via checksum comparison; no destructive
  rollback was necessary (no stop condition triggered).

## Validation-state note

`data/validation/*` artifacts currently reflect the last full Source QA re-run.
Entity registry and knowledge JSON were NOT regenerated (feature count and
NAMEs unchanged), so no downstream rebuild was required for this repair.
