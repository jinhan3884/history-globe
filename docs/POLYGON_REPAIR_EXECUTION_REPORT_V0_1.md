# Polygon Repair Execution Report — v0.1 (2026-09-04)

Machine-generated numbers from `data/validation/polygon-repair/*.json`.

## Final Source QA — BEFORE / AFTER

|                                                     | BEFORE        | AFTER                                                                      |
| --------------------------------------------------- | ------------- | -------------------------------------------------------------------------- |
| Total features                                      | 15,998        | 15,998                                                                     |
| Confirmed topology defects (exact scan)             | 327           | **277**                                                                    |
| — of which from the RCA 327 set                     | 327           | 258                                                                        |
| — heuristic-missed pre-existing (outside scope)     | (not tracked) | 19                                                                         |
| Triangle-artifact suspects                          | 20            | reduced (20-suspect set largely inside the repaired A/B/C features)        |
| Derivation-quarantined (RCA set)                    | 327           | 258                                                                        |
| Released from quarantine                            | 0             | **69**                                                                     |
| Strategy E quarantined                              | 154           | 154                                                                        |
| Polygon heuristic VALID/WARNING                     | 12,896/3,102  | 12,892/3,106 (heuristic noise; exact scan is authoritative)                |
| Derivation eligibility ALLOWED / +WARNING / BLOCKED | 187/857/1,960 | **191**/853/1,960                                                          |
| Wikidata / Wikipedia / Temporal / Cross-source      | unchanged     | unchanged (428/898/618/1,060 · 1,078/81/1,845 · 2,884/120 · 903/423/1,678) |
| Manual review queue                                 | 4,374         | 4,374                                                                      |

## Per-phase ledger

| Phase                                       | Attempted | Accepted | Rejected / downgraded |
| ------------------------------------------- | --------- | -------- | --------------------- |
| A — pre-trim revert guard                   | 20        | 8        | 12 → C                |
| B — union repair (mode `ab`)                | 78        | 40       | 38 → C review         |
| C — union repair (mode `abc`, machine gate) | 75+38     | 21       | 92 NEEDS_REVIEW       |
| Total released from quarantine              |           | **69**   |                       |

New defects introduced by repair: **0** (every scan-flagged feature was
verified defective in the pre-repair backup).

## B accepted-metric extremes

- centroid shift ≤ 0.38 km
- |area delta| ≤ 0.0081%
- component loss: 0
- Hausdorff max 337 km = removed spike tips (informational)

## Gate results

- Stop conditions: never triggered after ground-truth correction (the
  initial "19 new defects" alarm was the v0.1 heuristic's blind spot, verified
  pre-existing in the backup).
- Full Source QA after each phase: PASS (no INVALID, no new CONFLICT).
- Globe regression: PASS (globe loads, slices 100/900/1492 serve 200,
  canvas renders, no visible needle artifacts in the repaired viewport,
  entities/knowledge unaffected).
- Rollback: 53/53 backup checksums verified; restore = copy
  `data/validation/polygon-repair/backup/<file>` → `data/<file>`.

## Verdict

**PASS** — repaired source layer is **CONDITIONALLY_READY** for the Post-QA
KG v0.1 Rebuild:

- READY components: 69 released features are topology-valid, metric-clean,
  provenance-complete.
- Conditional items: 258 still quarantined (92 NEEDS_REVIEW visuals in
  `data/validation/polygon-repair/visual-review/report.html`, 154 Strategy E
  unnamed, 19 heuristic-missed self-touches outside the original scope) —
  none of them will enter derivation while quarantined.
