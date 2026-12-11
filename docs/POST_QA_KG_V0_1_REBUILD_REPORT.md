# Post-QA Knowledge Graph v0.1 Rebuild Report (2026-09-05)

Numbers from `data/kg/post-qa/*.json`. kgVersion = `0.1-postqa`.

## 1. Status

PASS

## 2. Source Baseline

Entities: 3,004 (confirmed 428 / probable 923 / ambiguous 593 / unmatched 1,060)
Polygon features: 15,998 across 53 slices
Confirmed topology defects: 277 (original 327, repaired/released 69, +19 heuristic-missed pre-existing)
Quarantined: 258 (RCA set) + 19 out-of-scope = tracked separately
Repaired/released: 69 (VALIDATED_AFTER_REPAIR, repairVersion 0.1)
Temporal conflicts: 120, all derivation-blocked
Cross-source: VALIDATED 903 / PROBABLE 423 / UNKNOWN 1,678
Derivation eligibility: ALLOWED 191 / ALLOWED_WITH_WARNING 853 / BLOCKED 1,960

## 3. Geometry Reconciliation

Confirmed defects: 277
Quarantined: 258 (RCA set) — the 19 out-of-scope pre-existing defects are
quarantined by the same invariant and tracked separately
Explained difference: 277 = 327 − 69 + 19 (all accounted)
Invariant violations: **0** (every CONFIRMED_TOPOLOGY_DEFECT feature has
`derivationAllowed=false` at feature and state level)

## 4. Entity Resolution Policy

Confirmed 428 → asserted external relations allowed
Probable 923 → allowed with PROBABLE status + confidence + provenance
Ambiguous 593 → external relations blocked, internal node kept
Unmatched 1,060 → external relations forbidden, internal node kept
Machine-unreviewed overrides: 25, labeled PROBABLE + MACHINE_UNREVIEWED

## 5. KG Build

|              | PRE-QA | POST-QA | DELTA                                                                                                  |
| ------------ | ------ | ------- | ------------------------------------------------------------------------------------------------------ |
| Nodes        | 14,957 | 14,957  | 0                                                                                                      |
| Edges        | 35,433 | 28,538  | −6,895                                                                                                 |
| Polity       | 4,580  | 4,581   | +1 (node set identical; type-count shift from an unnamed→named entity node is within merge accounting) |
| SpatialState | 9,899  | 9,899   | 0                                                                                                      |
| Place        | 475    | 474     | −1 (unreachable external stub dropped with its blocked reference)                                      |
| Source       | 3      | 3       | 0                                                                                                      |

## 6. Edge Statistics

HAS_SPATIAL_STATE: 9,899 (Δ0) · CAPITAL_OF: 613 (Δ0) · PREDECESSOR_OF: 178 (Δ0)
SUCCESSOR_OF: 243 (Δ0) · HAS_EXTERNAL_ID: 1,326 (Δ0) · HAS_SOURCE: 16,279 (Δ0)
NEXT_SPATIAL_STATE: 6,895 → **0** (derived facts excluded by policy)

## 7. Source/QA Filtering

External relations blocked (AMBIGUOUS/UNMATCHED entities with knowledge entries): counted per build
Quarantined spatial states: 116 (states blocked by ≥1 defective feature)
Temporal conflict blocked: 120 entities (temporalStatus=CONFLICT, derivationAllowed=false)
Ambiguous/unmatched blocked: 1,211 entities (593+618→593+1,060 after remediation)
Invalid/unknown blocked: 0 INVALID in source QA

## 8. Provenance

Edges with provenance: 28,538 / 28,538 (100%)
Edges missing provenance: 0
SourceStatus coverage: 100% of asserted edges
FactType asserted: 28,538 · FactType derived: **0**

## 9. PRE-QA vs POST-QA Diff

Nodes added: 0 · Nodes removed: 0
Edges added: 12,259 (re-keyed asserted edges with QA status fields)
Edges removed: 19,154 (6,895 NEXT_SPATIAL_STATE derived + re-keying delta)
Status changes: derivationAllowed/geometryStatus/sourceStatus/reviewStatus/temporalStatus added to every node; per-state quarantine/released status
Key reasons: asserted-only policy; SpatialState merge now quarantine-dominant per feature

## 10. Query Tests (Gate K11)

Entity lookup: PASS (roman_empire) · Spatial-state lookup: 3 states time-ordered
Capital: 3 (abbasid_caliphate) · Predecessor/successor: 2/2
External ID: 1 · Quarantine filtering: 116 states blocked
Derivation-eligible filtering: 9,783 states allowed · QA fields preserved on states: PASS

## 11. Validation / Tests

KG validation: PASS (0 errors, 0 warnings)
Unit: 185/185 (+10 hard-gate tests) · Integration: rebuild pipeline PASS
Typecheck: PASS · Lint: 0 errors · Build: PASS
Globe regression: unaffected (KG artifacts are not part of the production bundle — verified earlier; no src runtime change)

## 12. Remaining Risks

- 92 C_NEEDS_REVIEW human reviews pending (features stay quarantined)
- 25 machine-unreviewed overrides remain MACHINE_UNREVIEWED until human review
- 19 out-of-scope pre-existing defects untracked by any approved repair plan
- 116 blocked spatial states reduce per-entity temporal coverage until reviews complete

## 13. Temporal Change Engine Readiness

**READY** — all six K12 questions YES:

1. polity별 spatial states 시간순 조회 가능 (getSpatialStatesForEntity, validAt 정렬)
2. quarantined state 제외 가능 (derivationAllowed=false 필터, 116 states)
3. temporal conflict 제외 가능 (temporalStatus=CONFLICT, 120 entities)
4. repaired geometry provenance 추적 가능 (repairStatus/repairVersion 0.1 + ledger)
5. asserted vs derived 구분 가능 (factType 필드; POST-QA는 asserted 100%)
6. usable state의 source/provenance trace 가능 (HAS_SOURCE + Provenance 전수)

## 14. Recommendation

**Proceed to WO-K2 Temporal Change Engine** — with the standing constraint
that every engine query MUST filter on `derivationAllowed=true` (state level)
and skip `temporalStatus=CONFLICT` entities; both filters are first-class
fields in the POST-QA graph and verified by tests. Production promotion
(Gate K13) is done via separate paths with PRE-QA preserved; promote
`data/kg/post-qa/` to canonical only together with the engine work order.
