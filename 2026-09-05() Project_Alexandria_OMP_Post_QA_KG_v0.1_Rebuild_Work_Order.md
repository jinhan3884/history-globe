# Project Alexandria / History Atlas
## OMP 상세 작업지시서
### Post-QA Knowledge Graph v0.1 Rebuild

## 0. 목적
기존 Knowledge Graph v0.1은 이미 구현/생성 완료되었고 현재는 **PRE-QA / PROVISIONAL KG v0.1** 상태다.

기존 기준:
- nodes: 14,957
- edges: 35,433
- ontology / types / query / transforms / tests / builder 보존
- Source QA, Remediation, Polygon Repair 이후 최신 QA 상태 존재

이번 작업은 새 KG 설계가 아니다. 기존 KG builder를 재사용해 최신 QA/repair/quarantine 정책을 반영한 **POST-QA KG v0.1**을 재생성하는 작업이다.

목표:
1. 최신 Source QA/repair artifacts를 KG builder에 반영
2. quarantined / blocked / ambiguous / unmatched / conflict source의 오염 차단
3. sourceStatus / sourceConfidence / reviewStatus / provenance 반영
4. PRE-QA vs POST-QA 정량 diff 생성
5. 공식 Post-QA KG v0.1 생성
6. 다음 단계인 WO-K2 Temporal Change Engine readiness 판정

이번 작업에서 Derived Knowledge는 생성하지 않는다.

---

# 1. 최신 기준선

Polygon:
- 53 production slices
- 15,998 features
- original confirmed defects: 327
- repaired/released: 69
- final confirmed defects: 277
- final quarantined: 258
- Strategy E: 154
- heuristic-missed pre-existing defects: 19

Entity Registry:
- total 3,004
- confirmed 428
- probable 923
- ambiguous 593
- unmatched 1,060
- 25 probable override는 machine-unreviewed 상태

Knowledge:
- Wikidata entries 1,326
- Wikipedia summaries 1,159
- Wikipedia VALIDATED 1,078 / PROBABLE 81

Temporal / Cross-source:
- Temporal PASS 2,884
- temporal conflicts 120, 모두 derivation blocked 유지
- Cross-source VALIDATED 903 / PROBABLE 423 / UNKNOWN 1,678

Derivation eligibility:
- 최신 validation artifact를 authoritative source로 사용
- 현재 알려진 ALLOWED = 191
- 나머지 allowed-with-warning / blocked는 실제 artifact에서 다시 읽어 freeze

---

# 2. 절대 원칙

1. 새 KG 시스템을 만들지 않는다.
2. 기존 `src/kg/*`, `scripts/build-kg.ts`, `scripts/validate-kg.ts`, `tests/kg*.test.ts`를 우선 재사용한다.
3. History Atlas internal `entity_id`가 primary key다. Wikidata QID는 external ID다.
4. Polygon과 Entity를 동일시하지 않는다. Polygon/time slice는 `SpatialState`.
5. 이번 rebuild는 **asserted facts only**.
6. expansion/contraction/territorial transfer/sequence/causal inference 생성 금지.
7. quarantined geometry는 KG에 SpatialState로 남을 수 있지만 `derivationAllowed=false`.
8. 모든 asserted edge에는 provenance가 있어야 한다.
9. PRE-QA KG를 덮어쓰기 전에 별도 POST-QA path에서 생성/검증한다.
10. KG rebuild 완료 후에도 Temporal Change Engine은 자동 시작하지 않는다.

---

# Gate K0 — Preflight Freeze

생성:
`data/kg/post-qa/preflight.json`

포함:
- preQaNodes / preQaEdges
- entityCount
- polygonFeatureCount
- confirmedTopologyDefects
- quarantineCount
- repairReleasedCount
- mappingStatusCounts
- temporalConflictCount
- crossSourceCounts
- derivationEligibilityCounts
- source artifact hashes
- pre-QA KG hashes
- KG builder version

---

# Gate K1 — 277 Defect / 258 Quarantine Reconciliation

반드시 feature-level reconciliation 수행.

현재:
- confirmed topology defects = 277
- quarantined = 258

생성:
`data/kg/post-qa/geometry-reconciliation.json`

각 confirmed defect:
- feature_id
- source_file
- entity_id
- geometry_status
- quarantine_status
- derivation_allowed
- repair_status
- reason

필수 invariant:

```text
IF geometry_status == CONFIRMED_TOPOLOGY_DEFECT
THEN geometry-derived derivation must be blocked.
```

숫자가 반드시 같아야 한다는 뜻은 아니다.
그러나 277과 258의 차이는 모두 설명 가능해야 하며, status unknown 상태가 geometry-derived input으로 들어가면 안 된다.

이 Gate 실패 시 rebuild 중단.

---

# Gate K2 — Entity Resolution Policy Freeze

정책:

```text
CONFIRMED
→ asserted external relations 허용

PROBABLE
→ 포함 가능
→ sourceStatus=PROBABLE
→ provenance/confidence 필수

AMBIGUOUS
→ external asserted relation 생성 금지
→ internal History Atlas entity node 자체는 유지 가능

UNMATCHED
→ external relation 생성 금지
→ internal entity node 자체는 유지 가능
```

25 machine-unreviewed override는:
```text
sourceStatus = PROBABLE
reviewStatus = MACHINE_UNREVIEWED
```
로 보존하고 human-reviewed로 표기 금지.

---

# Gate K3 — Temporal Conflict Policy

120 temporal conflict는 모두 future temporal derivation에서 blocked 유지.

KG에서는:
- entity/node existence는 유지 가능
- conflict metadata/provenance 유지 가능
- temporal derived relation 생성 금지

예:
```json
{
  "temporalStatus": "CONFLICT",
  "derivationAllowed": false,
  "conflictClass": "B_WIKIDATA_DATE_LIMITATION"
}
```

---

# Gate K4 — Minimal Schema Extension

기존 schema를 최대한 유지한다. 필요한 경우에만 다음 필드를 추가:

Node:
```ts
sourceStatus?: string;
sourceConfidence?: number;
reviewStatus?: string;
geometryStatus?: string;
temporalStatus?: string;
derivationAllowed?: boolean;
provenance?: Provenance[];
```

Edge:
```ts
factType: "asserted" | "derived";
sourceStatus?: string;
sourceConfidence?: number;
reviewStatus?: string;
derivationAllowed?: boolean;
provenance: Provenance[];
```

이번 rebuild의 생성 edge는 원칙적으로:
```text
factType = asserted
```

---

# Gate K5 — SpatialState Policy

구조 유지:

```text
Polity
  └─ HAS_SPATIAL_STATE
       └─ SpatialState
```

SpatialState 최소 필드:
- feature_id
- time_slice/year
- geometry_ref
- geometry_status
- quarantine_status
- derivation_allowed
- repair_status
- repair_version
- source_file

Repaired 69:
```text
geometryStatus = VALIDATED_AFTER_REPAIR
derivationAllowed = true
repairVersion = v0.1
```

Quarantined:
```text
geometryStatus = CONFIRMED_TOPOLOGY_DEFECT
derivationAllowed = false
```

Clean:
```text
geometryStatus = VALIDATED/CLEAN
derivationAllowed = source policy에 따라
```

---

# Gate K6 — Asserted Relationship Build

기존 ontology의 관계를 우선 재사용:

- HAS_SPATIAL_STATE
- CAPITAL_OF
- PREDECESSOR_OF
- SUCCESSOR_OF
- HAS_EXTERNAL_ID
- HAS_SOURCE

새 edge type을 불필요하게 추가하지 않는다.

Source eligibility를 확인:
- ambiguous/unmatched mapping → Wikidata external relation 생성 금지
- probable → explicit status/provenance 포함
- temporal conflict → future derived temporal use blocked

---

# Gate K7 — Hard Gate Enforcement

테스트 invariant:

```text
AMBIGUOUS → asserted external edge 금지
UNMATCHED → Wikidata-derived relation 금지
QUARANTINED geometry → geometry-derived input 금지
CONFLICT temporal → temporal-derived input 금지
INVALID → derivation 금지
UNKNOWN → 명시적 허용 없으면 derivation 금지
```

이번 단계에서는 derived edge를 만들지 않는다.
다만 future engine이 안전하게 filtering할 수 있도록 `derivationAllowed`를 명시한다.

---

# Gate K8 — Build POST-QA KG

우선 별도 경로 생성:

```text
data/kg/post-qa/
├── nodes.json
├── edges.json
├── stats.json
├── geometry-reconciliation.json
├── source-policy.json
├── diff-vs-preqa.json
└── validation-report.json
```

PRE-QA 산출물은 보존한다.

---

# Gate K9 — PRE-QA vs POST-QA Diff

반드시 비교:

```text
                      PRE-QA   POST-QA   DELTA
Nodes
Edges
Polity nodes
SpatialState nodes
Place nodes
Source nodes

HAS_SPATIAL_STATE
CAPITAL_OF
PREDECESSOR_OF
SUCCESSOR_OF
HAS_EXTERNAL_ID
HAS_SOURCE
```

추가:
- nodes added/removed
- edges added/removed
- status changes
- quarantined spatial states
- repaired/released spatial states
- external relations blocked
- temporal conflict blocked
- ambiguous/unmatched blocked

Count 감소 자체는 실패가 아니다. 모든 차이가 설명 가능해야 한다.

---

# Gate K10 — Provenance Audit

전수검사 우선.

모든 asserted edge에 최소:
- source
- source id/ref
- sourceStatus
- factType

가능하면:
- retrievedAt
- validationStatus
- reviewStatus
- confidence

Fail 조건:
```text
edge without provenance
external fact without sourceStatus
factType=derived 존재
```

---

# Gate K11 — Query Smoke Tests

기존 query layer로 최소 실행:

- get polity by entity_id
- get all spatial states
- get capital
- get predecessor/successor
- get external ID
- get quarantined spatial states
- get derivation-allowed spatial states

SpatialState 응답에는:
- derivationAllowed
- geometryStatus
- sourceStatus
가 보존되어야 한다.

---

# Gate K12 — Temporal Change Engine Readiness

Temporal Change Engine은 아직 구현하지 않는다.

다음 질문을 YES/NO 판정:

1. polity별 spatial states를 시간순으로 조회 가능한가?
2. quarantined state를 확실히 제외 가능한가?
3. temporal conflict를 제외 가능한가?
4. repaired geometry provenance를 추적 가능한가?
5. asserted vs future derived fact를 구분 가능한가?
6. usable state가 source/provenance까지 trace 가능한가?

모두 YES면:
`READY_FOR_TEMPORAL_CHANGE_ENGINE`

---

# Gate K13 — Production Promotion

POST-QA KG validation PASS 후 canonical KG로 승격 가능.

조건:
- PRE-QA archive 보존
- rollback path 유지
- version 기록

예:
```text
kgVersion = 0.1-postqa
sourceQaVersion = 0.1
polygonRepairVersion = 0.1
```

---

# Scope Exclusions

하지 말 것:
- Temporal Change Engine
- expansion/contraction
- territorial transfer
- NEXT_SPATIAL_STATE derived edge
- Event/Person layer 확장
- Pattern Engine
- causal inference
- RAG/LLM reasoning
- Neo4j/PostGIS
- ontology redesign
- 추가 polygon repair
- 92 human-review 수행
- Wikidata/Wikipedia 대량 신규 fetch
- ambiguous/unmatched 강제 매칭

---

# Acceptance Criteria

```text
[ ] PRE-QA KG freeze
[ ] latest QA artifacts freeze
[ ] 277 defect / 258 quarantine reconciliation PASS
[ ] no defect geometry eligible for geometry-derived use
[ ] latest entity policy applied
[ ] machine-unreviewed overrides correctly labeled
[ ] 120 temporal conflict policy enforced
[ ] repaired 69 spatial states marked correctly
[ ] quarantined states marked derivationAllowed=false
[ ] asserted-only graph rebuild complete
[ ] provenance coverage PASS
[ ] PRE-QA vs POST-QA diff generated
[ ] no derived facts generated
[ ] KG validation PASS
[ ] query smoke PASS
[ ] tests/typecheck/lint/build PASS
[ ] globe regression unaffected
[ ] Temporal Change Engine readiness decided
```

---

# 권장 산출물

```text
data/kg/post-qa/
├── preflight.json
├── nodes.json
├── edges.json
├── stats.json
├── geometry-reconciliation.json
├── source-policy.json
├── diff-vs-preqa.json
└── validation-report.json

docs/
├── POST_QA_KG_V0_1.md
└── POST_QA_KG_V0_1_REBUILD_REPORT.md
```

---

# 최종 보고 형식

```text
Project Alexandria — Post-QA Knowledge Graph v0.1 Rebuild Work Report

1. Status
PASS / PARTIAL / BLOCKED

2. Source Baseline
Entities:
Polygon features:
Confirmed topology defects:
Quarantined:
Repaired/released:
Temporal conflicts:
Cross-source:
Derivation eligibility:

3. Geometry Reconciliation
Confirmed defects:
Quarantined:
Explained difference:
Invariant violations:

4. Entity Resolution Policy
Confirmed:
Probable:
Ambiguous:
Unmatched:
Machine-unreviewed overrides:

5. KG Build
                    PRE-QA   POST-QA   DELTA
Nodes:
Edges:
Polity:
SpatialState:
Place:
Source:

6. Edge Statistics
HAS_SPATIAL_STATE:
CAPITAL_OF:
PREDECESSOR_OF:
SUCCESSOR_OF:
HAS_EXTERNAL_ID:
HAS_SOURCE:

7. Source/QA Filtering
External relations blocked:
Quarantined spatial states:
Temporal conflict blocked:
Ambiguous/unmatched blocked:
Invalid/unknown blocked:

8. Provenance
Edges with provenance:
Edges missing provenance:
SourceStatus coverage:
FactType asserted:
FactType derived:

9. PRE-QA vs POST-QA Diff
Nodes added:
Nodes removed:
Edges added:
Edges removed:
Status changes:
Key reasons:

10. Query Tests
Entity lookup:
Spatial-state lookup:
Capital:
Predecessor/successor:
Quarantine filtering:
Derivation-eligible filtering:

11. Validation / Tests
KG validation:
Unit:
Integration:
Typecheck:
Lint:
Build:
Globe regression:

12. Remaining Risks

13. Temporal Change Engine Readiness
READY / CONDITIONALLY_READY / NOT_READY

14. Recommendation
Proceed / Do Not Proceed to WO-K2 Temporal Change Engine
```

---

# OMP 실행용 PROMPT

## PROMPT START

You are the lead engineer for History Atlas / Project Alexandria.

The Source QA, Source QA Remediation, 327 Polygon Defects RCA, and Polygon Repair Execution v0.1 are complete.

The existing Knowledge Graph v0.1 implementation already exists and must be preserved.

The existing graph is:

**PRE-QA / PROVISIONAL KG v0.1**

Your task is:

**Post-QA Knowledge Graph v0.1 Rebuild**

Do NOT redesign the ontology.
Do NOT build a new KG system.
Do NOT implement the Temporal Change Engine.
Do NOT generate Derived Knowledge.
Do NOT use Neo4j or PostGIS.

Rebuild the existing KG using the latest validated source layer and QA policies.

Authoritative geometry accounting:
- original defects: 327
- repaired/released: 69
- final confirmed defects: 277
- final quarantined: 258
- Strategy E: 154
- additional pre-existing heuristic-missed defects: 19

First perform a feature-level reconciliation of final confirmed defects vs quarantine state.

Mandatory invariant:

```text
Any feature with CONFIRMED_TOPOLOGY_DEFECT
must not be eligible for geometry-derived knowledge.
```

The numeric counts do not need to match if policy explains the difference, but every difference must be accounted for.

Use the latest:
- entity registry
- Wikidata knowledge
- Wikipedia metadata
- source-validation artifacts
- remediation artifacts
- polygon repair ledger
- quarantine-release artifact
- temporal conflict review
- derivation eligibility

Preserve:
- History Atlas internal entity IDs
- SpatialState separate from Polity
- provenance
- source status
- confidence where available
- review status
- geometry status
- derivation eligibility

Policy:
- CONFIRMED mapping → asserted external relations allowed
- PROBABLE → allowed only with explicit PROBABLE status and provenance
- AMBIGUOUS/UNMATCHED → no external asserted relation
- machine-unreviewed overrides must remain machine-unreviewed
- quarantined geometry may remain as SpatialState but `derivationAllowed=false`
- temporal conflicts may remain represented but must be blocked from future temporal derivation

This rebuild must contain **asserted facts only**.

No expansion, contraction, territorial transfer, sequence inference, event causality, or other derived historical facts.

Generate POST-QA KG in a separate path first.
Compare PRE-QA and POST-QA quantitatively.
Every asserted edge must have provenance.
No `factType=derived` edge is allowed.

Run:
- KG validation
- unit/integration tests
- typecheck
- lint
- build
- query smoke tests
- regression checks

Finally determine:
- READY
- CONDITIONALLY_READY
- NOT_READY

for **WO-K2 — Temporal Change Engine**.

Stop after Post-QA KG v0.1 rebuild.
Wait for explicit approval before starting Temporal Change Engine or any Derived Knowledge work.

## PROMPT END
