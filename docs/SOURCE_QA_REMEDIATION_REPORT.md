# Source QA Remediation Report — v0.1 (2026-09-04)

Machine-generated from `data/validation/remediation/remediation-stats.json`
and the per-gate artifacts. All rates are machine evidence, not human
verdicts.

## BEFORE / AFTER

| Axis                            | BEFORE         | AFTER (overrides applied in-memory)                                                     |
| ------------------------------- | -------------- | --------------------------------------------------------------------------------------- |
| Confirmed                       | 428            | 428                                                                                     |
| Probable                        | 898            | 923 (+25 conservative upgrades)                                                         |
| Ambiguous                       | 618            | 593 (−25)                                                                               |
| Unmatched                       | 1,060          | 1,060                                                                                   |
| Geometry VALID/WARNING/INVALID  | 12,896/3,102/0 | unchanged (detection only)                                                              |
| Temporal PASS/CONFLICT          | 2,884/120      | unchanged (triage only)                                                                 |
| Wikipedia available/missing     | 1,159/1,845    | +21 potential (pending rebuild)                                                         |
| Allowed/Allowed+warning/Blocked | 187/857/1,960  | unchanged — blocked stays blocked                                                       |
| Manual review queue             | 4,371          | 4,396 (25 upgraded entities add cross-source UNKNOWN items until the knowledge rebuild) |

## Geometry triage (3,096 heuristic warnings + slivers + failures)

- FALSE_POSITIVE_HEURISTIC: 2,548 (82.3%)
- BENIGN_GEOMETRY_QUIRK: 227
- CONFIRMED_TOPOLOGY_DEFECT: 327 (10.6% — exact crossings/self-touches)
- VALIDATOR_FAILURE: 2 · sliver_area 4 (topologically valid, benign)
- Warning false-positive rate: 89.5% · flag precision: 10.5%

## Temporal conflicts (120, all classified)

- B_WIKIDATA_DATE_LIMITATION: 87 (inception-side overflow)
- D_DATASET_TIME_SEMANTICS: 18 (1492 snapshot slice)
- A_MAPPING_ERROR: 9 · C_HISTORICAL_DEFINITION_DIFFERENCE: 5
- E_POLYGON_SOURCE_ERROR_SUSPECTED: 1 · F_UNRESOLVED: 0

## Entity resolution evidence

- Confirmed mappings with machine suspicion: 15.4% (66/428)
- Probable mappings with machine suspicion: 3.7% (33/898)
- Conservative override candidates accepted: 25 (exact/alias name + polity
  type + temporal agreement; runner-up without agreement)
- Name divergence: HISTORICAL_NAME_VARIANT 104 · POSSIBLE_WRONG_ENTITY 96 ·
  LANGUAGE_VARIANT 63
