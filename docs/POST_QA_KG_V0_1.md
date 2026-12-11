# Post-QA Knowledge Graph v0.1

Status: v0.1-postqa. Work order:
`2026-09-05() Project_Alexandria_OMP_Post_QA_KG_v0.1_Rebuild_Work_Order.md`.
Built by `scripts/kg-rebuild-post-qa.ts` from the existing KG implementation
(`src/kg/*` — ontology, types, transforms, validators, query preserved).
No new KG system, no graph database, no derived facts.

## What changed vs PRE-QA

The PRE-QA graph (`data/kg/*.json`, 14,957 nodes / 35,433 edges) is preserved
untouched as archive. The POST-QA graph lives in `data/kg/post-qa/`.

|                                            | PRE-QA      | POST-QA     | DELTA                                                    |
| ------------------------------------------ | ----------- | ----------- | -------------------------------------------------------- |
| Nodes                                      | 14,957      | 14,957      | 0                                                        |
| Edges                                      | 35,433      | 28,538      | −6,895                                                   |
| HAS_SPATIAL_STATE / spatial_state          | 9,899       | 9,899       | 0 (per-feature merge, per-state QA status)               |
| CAPITAL_OF / PREDECESSOR_OF / SUCCESSOR_OF | 613/178/243 | 613/178/243 | 0                                                        |
| HAS_EXTERNAL_ID                            | 1,326       | 1,326       | 0 (AMBIGUOUS/UNMATCHED blocked, CONFIRMED/PROBABLE kept) |
| HAS_SOURCE                                 | 16,279      | 16,279      | 0                                                        |
| NEXT_SPATIAL_STATE (derived)               | 6,895       | **0**       | −6,895 (derived facts excluded by policy)                |

## Policy applied (Gates K2/K3/K5)

- **Entity resolution**: CONFIRMED → asserted external relations; PROBABLE →
  allowed with explicit `sourceStatus=PROBABLE` + confidence + provenance;
  AMBIGUOUS/UNMATCHED → internal polity node only, no external asserted edge
  (blocked count recorded per rebuild in `stats.json`).
- **25 machine-unreviewed overrides**: `sourceStatus=PROBABLE`,
  `reviewStatus=MACHINE_UNREVIEWED` — never labeled human-reviewed.
- **Temporal**: 120 CONFLICT entities keep nodes/metadata with
  `temporalStatus=CONFLICT`, `derivationAllowed=false`, and
  `conflictClass` from the triage (e.g. `B_WIKIDATA_DATE_LIMITATION`).
- **SpatialState**: per-feature geometry status
  (`geometryStatus` / `quarantineStatus` / `derivationAllowed` /
  `repairStatus` / `repairVersion` / `source_file` / `geometry_ref`).
  Repaired 69 → `VALIDATED_AFTER_REPAIR`, `derivationAllowed=true`,
  `repairVersion=0.1`. Defective → `CONFIRMED_TOPOLOGY_DEFECT`,
  `derivationAllowed=false`. A state with any defective feature stays blocked
  (quarantine dominates the merge).

## Invariants (Gate K7, tested in tests/kgPostQa.test.ts)

```text
AMBIGUOUS / UNMATCHED            → no asserted external edge
QUARANTINED geometry             → derivationAllowed=false (state + edge)
temporal CONFLICT                → temporal derivation blocked
factType=derived                 → absent from POST-QA (asserted-only rebuild)
every asserted edge              → provenance + sourceStatus present
```

## Reconciliation (Gate K1)

277 final defects vs 258 quarantined — fully explained: 277 = 327 original −
69 repaired/released + 19 heuristic-missed pre-existing defects (outside the
RCA set). The 19 are quarantined by the same invariant and tracked
separately. Feature-level statuses in `geometry-reconciliation.json`;
invariant violations: 0.

## Artifacts

```text
data/kg/post-qa/
├── preflight.json               K0 freeze (PRE-QA hashes + QA stats)
├── geometry-reconciliation.json K1 feature-level accounting
├── source-policy.json           K2/K3 entity + temporal + SpatialState rules
├── nodes.json / edges.json      K8 POST-QA graph (asserted only)
├── stats.json                   build + QA filtering statistics
├── diff-vs-preqa.json           K9 quantitative comparison
├── query-smoke.json             K11 results
└── validation-report.json       K10 provenance audit (PASS)
```

## Versions

```text
kgVersion            = 0.1-postqa
sourceQaVersion      = 0.1
polygonRepairVersion = 0.1
```

PRE-QA archive remains at `data/kg/{nodes,edges,stats}.json`; rollback =
restore those files (they were never modified).

## Limitations

- 116 spatial states remain `derivationAllowed=false` (one quarantined
  feature blocks its entity-year state); they stay in the graph for display.
- The 92 C_NEEDS_REVIEW human reviews were not performed (out of scope), so
  those features remain quarantined.
- Temporal conflict metadata is preserved but no temporal derived relation
  exists in this graph by design.
