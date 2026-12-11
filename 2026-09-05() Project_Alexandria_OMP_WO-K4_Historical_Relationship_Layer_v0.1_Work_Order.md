# Project Alexandria / History Atlas
## OMP 상세 작업지시서
### WO-K4 — Historical Relationship Layer v0.1

---

# 0. 작업 목적

WO-K3 Historical Event Layer v0.1이 완료되었고, 현재 History Atlas는 다음을 보유한다.

```text
Asserted Knowledge
├─ Polity
├─ Place
├─ SpatialState
├─ Capital
├─ Predecessor / Successor
└─ HistoricalEvent
   ├─ FOUNDATION
   ├─ DISSOLUTION
   ├─ SUCCESSION
   └─ CAPITAL_CHANGE

Derived Knowledge
├─ TemporalChange
│  ├─ EXPANSION
│  ├─ CONTRACTION
│  ├─ MIXED_CHANGE
│  └─ STABLE
└─ Event ↔ TemporalChange
   └─ OVERLAPS_TEMPORAL_CHANGE
```

이번 WO-K4의 목적은 이 개체들을 **명시적인 관계망으로 연결**하여 History Atlas의 K layer를 확장하는 것이다.

핵심 목표:

1. source-backed 관계를 표준화
2. polity ↔ polity, polity ↔ place, polity ↔ event, event ↔ place 관계 생성
3. 시간 범위를 가진 관계를 지원
4. 관계의 provenance / sourceStatus / confidence를 보존
5. asserted relation과 derived relation을 엄격히 구분
6. place linkage를 처음으로 정식 relationship layer에 포함
7. 관계를 인과관계로 과잉해석하지 않도록 firewall 유지
8. 다음 단계인 WO-K5 Historical Pattern & Sequence Engine에서 사용할 수 있는 관계 그래프를 준비

---

# 1. 현재 기준선

## Post-QA KG v0.1
- Nodes: 14,957
- Edges: 28,538
- asserted-only
- provenance coverage: 100%

## WO-K2 Temporal Change Engine
- authoritative TemporalChange facts: 11,670
- processed temporal pairs: 5,928
- derived provenance: 100%
- blocked/conflict/defect leakage: 0

## WO-K3 Historical Event Layer
- Event candidates: 1,423
- Normalized events: 1,357
- Duplicates merged: 66
- Blocked: 211
- Event types:
  - FOUNDATION 546
  - DISSOLUTION 276
  - SUCCESSION 310
  - CAPITAL_CHANGE 225
- Event-change associations: 318
- causal edges: 0
- provenance: 100%
- place linkage: not implemented in v0.1

WO-K4는 이 기존 산출물을 authoritative input으로 사용한다.

---

# 2. 가장 중요한 원칙

## 2.1 Relation ≠ Causation

다음과 같은 관계는 허용된다.

```text
Polity A PREDECESSOR_OF Polity B
Polity A CAPITAL_AT Place X
Event E INVOLVES_ENTITY Polity A
Event E OCCURS_AT Place X
Event E OVERLAPS_TEMPORAL_CHANGE Change C
```

그러나 다음은 이번 버전에서 생성 금지:

```text
Polity A CAUSED_COLLAPSE_OF Polity B
Event E CAUSED_EXPANSION_OF Polity A
Treaty T RESULTED_IN_BORDER_CHANGE
Battle B LED_TO_DISSOLUTION
```

Relationship Layer는 **관계 사실과 관계 맥락을 조직하는 단계**이지 causal inference 단계가 아니다.

## 2.2 Source-backed 우선

관계는 다음 중 하나여야 한다.

```text
ASSERTED
→ source가 직접 지원

DERIVED
→ 이미 검증된 asserted/derived fact에서
   명시적 규칙으로 생성 가능
```

근거 없는 관계 생성 금지.

## 2.3 관계는 시간에 따라 변할 수 있음

예:

```text
CAPITAL_AT
PART_OF
LOCATED_IN
INVOLVED_IN_EVENT
```

등은 temporal validity를 가질 수 있다.

따라서 관계 모델은 `validFrom`, `validTo`, `validAt`을 지원해야 한다.

---

# 3. 관계 Taxonomy v0.1

## 3.1 Polity ↔ Polity

허용:

```text
PREDECESSOR_OF
SUCCESSOR_OF
PART_OF
HAS_PART
```

조건:
- PREDECESSOR/SUCCESSOR는 기존 asserted source를 그대로 사용
- PART_OF/HAS_PART는 source support가 있을 때만 생성
- alliance, rival, enemy, vassal, tributary 등은 이번 v0.1에서 source coverage 부족 시 생성하지 않는다

## 3.2 Polity ↔ Place

허용:

```text
CAPITAL_AT
HAS_CAPITAL
LOCATED_AT
ASSOCIATED_WITH_PLACE
```

권장:
- `CAPITAL_AT` = polity → place
- `HAS_CAPITAL`는 역방향 query를 위해 실제 edge를 중복 생성하지 말고 query layer에서 inverse 처리 가능
- `LOCATED_AT`는 신중히 사용; polygon 전체를 특정 place 하나와 동일시하지 않는다
- 일반적인 geographic context는 `ASSOCIATED_WITH_PLACE` 사용 가능

## 3.3 Event ↔ Polity

허용:

```text
INVOLVES_ENTITY
ASSOCIATED_WITH_ENTITY
```

가능하면 `INVOLVES_ENTITY` 우선.
단순 시기/공간 중첩만으로 `INVOLVES_ENTITY` 생성 금지.

## 3.4 Event ↔ Place

허용:

```text
OCCURS_AT
ASSOCIATED_WITH_PLACE
```

`OCCURS_AT`는 source가 실제 장소를 지원할 때만.
불확실하면 `ASSOCIATED_WITH_PLACE`.

## 3.5 Event ↔ TemporalChange

기존 WO-K3 유지:

```text
OVERLAPS_TEMPORAL_CHANGE
ASSOCIATED_WITH_TEMPORAL_CHANGE
```

causal relation 금지.

## 3.6 Place ↔ Place

v0.1에서는 최소 범위로 제한:

```text
LOCATED_IN
PART_OF
```

source가 있을 때만.

도시 간 역사적 관계, route, proximity, influence는 이번 범위 제외.

---

# 4. Relation Data Model

권장:

```ts
type RelationshipFactType = "asserted" | "derived";

interface HistoricalRelationship {
  id: string;

  fromId: string;
  toId: string;

  relationType:
    | "PREDECESSOR_OF"
    | "SUCCESSOR_OF"
    | "PART_OF"
    | "HAS_PART"
    | "CAPITAL_AT"
    | "LOCATED_AT"
    | "ASSOCIATED_WITH_PLACE"
    | "INVOLVES_ENTITY"
    | "ASSOCIATED_WITH_ENTITY"
    | "OCCURS_AT"
    | "OVERLAPS_TEMPORAL_CHANGE"
    | "ASSOCIATED_WITH_TEMPORAL_CHANGE"
    | "LOCATED_IN";

  validAt?: number | string | null;
  validFrom?: number | string | null;
  validTo?: number | string | null;

  temporalPrecision?: "DAY"|"MONTH"|"YEAR"|"DECADE"|"CENTURY"|"UNKNOWN";

  factType: RelationshipFactType;

  sourceStatus: "VALIDATED"|"PROBABLE"|"AMBIGUOUS"|"UNKNOWN";
  confidence: number;
  reviewStatus?: string;

  derivationMethod?: string;
  derivedFrom?: string[];

  provenance: Provenance[];
  warnings?: string[];
}
```

---

# 5. Gate R0 — Baseline Freeze

작업 시작 전 freeze:

```text
data/kg/post-qa/*
data/knowledge/temporal-change/*
data/knowledge/events/*
```

생성:

```text
data/knowledge/relationships/preflight.json
```

기록:
- entity count
- place count
- event count
- temporal change count
- current asserted relationship count
- current derived association count
- source artifact hashes
- input versions

---

# 6. Gate R1 — Existing Relation Inventory

먼저 기존 KG와 Event Layer에 이미 존재하는 관계를 전수 인벤토리화.

예:
- PREDECESSOR_OF
- SUCCESSOR_OF
- CAPITAL_OF / CAPITAL_AT equivalent
- HAS_EXTERNAL_ID
- HAS_SOURCE
- INVOLVES_ENTITY
- OVERLAPS_TEMPORAL_CHANGE

출력:

```text
existing-relations.json
```

목적:
- 중복 관계 생성 방지
- ontology naming 통일
- inverse edge 중복 여부 확인
- source-backed vs derived 분리

---

# 7. Gate R2 — Canonical Relation Vocabulary

기존 ontology와 충돌하지 않도록 relation name을 canonicalize.

예:

```text
CAPITAL_OF (legacy)
vs
CAPITAL_AT (new)
```

둘 다 중복 생성하지 않는다.

원칙:
- 기존 production ontology를 우선
- 새 이름이 필요하면 migration 명확화
- inverse semantics는 query layer에서 처리 가능하면 edge duplication 금지

산출물:

```text
data/knowledge/relationships/relation-vocabulary.json
```

포함:
- canonicalName
- legacyAlias
- direction
- source requirement
- fact type allowed
- temporal validity support
- inverse relation
- causality risk flag

---

# 8. Gate R3 — Place Entity Audit

WO-K3에서 place linkage가 미구현이므로 K4에서 우선 점검.

현재 Place nodes:
- Post-QA KG 기준 474

각 place:
- internal HA ID
- label
- Wikidata ID if available
- coordinates if available
- sourceStatus
- provenance

검증:
- duplicate place entities
- missing coordinates
- ambiguous place mapping
- incompatible historical/current place naming

ambiguous place를 강제 merge하지 않는다.

---

# 9. Gate R4 — Polity ↔ Place Relations

우선 관계:

```text
CAPITAL_AT
```

기존 capital facts에서 생성.

조건:
- polity link valid
- place link valid
- source provenance 존재
- date/time 존재 시 temporal validity 보존

예:

```text
Roman Empire
  ──CAPITAL_AT──> Rome
```

하지만 capital이 여러 시기 바뀔 수 있으므로:

```text
validFrom
validTo
```

가능하면 보존.

현재 source가 단일 capital fact만 제공하면 그 이상 추론하지 않는다.

---

# 10. Gate R5 — Event ↔ Place Relations

Event source에서 place가 명시적으로 존재하는 경우:

```text
OCCURS_AT
```

생성 가능.

장소가 직접 source에 없지만 polity capital 또는 polygon overlap만으로 유추되는 경우:

```text
OCCURS_AT
```

생성 금지.

필요하면:

```text
ASSOCIATED_WITH_PLACE
```

도 source/derived 규칙이 충분할 때만 생성.

단순히 “같은 polity”라는 이유만으로 capital을 event 장소로 자동 지정 금지.

---

# 11. Gate R6 — Event ↔ Polity Relations

HistoricalEvent의 `involvedEntities`를 relation으로 materialize:

```text
Event E
   ──INVOLVES_ENTITY──> Polity P
```

source-backed이면:

```text
factType = asserted
```

단순 temporal overlap으로 연결된 entity는 `INVOLVES_ENTITY`로 승격 금지.

---

# 12. Gate R7 — Polity ↔ Polity Relations

우선 기존 asserted:

```text
PREDECESSOR_OF
SUCCESSOR_OF
```

를 canonical relationship dataset에 통합.

가능한 경우에만:
```text
PART_OF
HAS_PART
```

추가.

금지:
- enemy_of
- ally_of
- rival_of
- conquered_by
- ruled_by
- influenced_by

현재 source layer가 직접 지원하지 않으면 생성하지 않는다.

---

# 13. Gate R8 — Temporal Validity

모든 관계에 대해 시간이 있는지 확인.

```text
validAt
validFrom
validTo
temporalPrecision
```

관계가 timeless라는 뜻과 time-unknown은 구분.

예:

```text
PREDECESSOR_OF
```

는 source semantics상 방향이 있지만 정확한 interval이 없을 수 있음.

이 경우:
```text
temporalPrecision = UNKNOWN
```

으로 보존.

---

# 14. Gate R9 — Derived Relationship Rules

이번 버전에서 derived relation은 매우 제한한다.

허용 후보:

```text
Event ↔ TemporalChange
```

기존 K3의 association만 재사용.

새 derived relation을 만들 경우 다음 조건 모두 필요:
1. 규칙이 deterministic
2. source/derived input이 모두 traceable
3. causality 없음
4. confidence upper bound 준수
5. validator test 존재

불필요하면 v0.1에서는 새 derived relation을 추가하지 않는다.

---

# 15. Gate R10 — Confidence Policy

Asserted:
```text
relationshipConfidence <= sourceConfidence
```

Derived:
```text
relationshipConfidence
<= min(required input confidences)
```

PROBABLE source는 명시적 status 유지.

MACHINE_UNREVIEWED는 human-reviewed로 바꾸지 않는다.

---

# 16. Gate R11 — Provenance

모든 relation에 최소:

```text
source
sourceId/ref
sourceStatus
factType
```

필수.

Derived relation:
```text
derivedFrom
derivationMethod
```

필수.

Provenance missing = FAIL.

---

# 17. Gate R12 — Causality Firewall

Forbidden relation type:

```text
CAUSES
CAUSED_BY
RESULTED_IN
LED_TO
TRIGGERED
EXPLAINS
RESPONSIBLE_FOR
```

또한 이름만 바꾼 causal semantics도 금지.

예:
```text
DIRECTLY_PRODUCED
HISTORICAL_REASON_FOR
```

같은 우회 표현 금지.

validator whitelist 방식 권장.

---

# 18. Gate R13 — Graph Consistency

검증:

```text
fromId exists
toId exists
no self-edge unless relation explicitly permits
direction valid
relation type compatible with node types
temporal interval valid
sourceStatus valid
confidence ∈ [0,1]
```

예:
```text
CAPITAL_AT
from must be Polity
to must be Place
```

```text
INVOLVES_ENTITY
from must be Event
to must be Polity/approved entity type
```

---

# 19. Gate R14 — Duplicate / Inverse Handling

중복 제거 key 예:

```text
fromId
relationType
toId
validFrom
validTo
source identity
```

동일 사실의 다중 source는 edge를 중복 생성하기보다 provenance를 aggregate하는 방향 권장.

inverse relation:
- PREDECESSOR_OF / SUCCESSOR_OF는 둘 다 source semantics가 있으면 유지 가능
- CAPITAL_AT / HAS_CAPITAL은 중복 materialization 지양
- query layer inverse 지원 권장

---

# 20. Gate R15 — Relationship Output

권장:

```text
data/knowledge/relationships/
├── preflight.json
├── existing-relations.json
├── relation-vocabulary.json
├── relationships.json
├── blocked-relations.json
├── duplicate-report.json
├── stats.json
├── validation-report.json
├── confidence-policy.json
└── visual-review/
    └── report.html

docs/
├── HISTORICAL_RELATIONSHIP_LAYER_V0_1.md
└── HISTORICAL_RELATIONSHIP_LAYER_V0_1_REPORT.md
```

---

# 21. Gate R16 — Relationship KG Integration

별도 relationship dataset에서 validation PASS 후 KG integration용 artifact 생성.

권장:
```text
relationship-edges.json
```

원칙:
- Post-QA asserted KG source artifact는 직접 변조하지 않는다
- relation layer output을 additive layer로 유지
- 필요 시 canonical KG build 시 merge 가능한 형태

---

# 22. Gate R17 — Query Layer

최소 query:

```text
getRelationships(entityId)
getOutgoingRelationships(entityId)
getIncomingRelationships(entityId)
getCapitals(polityId, time?)
getEventsForEntity(entityId)
getPlacesForEvent(eventId)
getPredecessors(polityId)
getSuccessors(polityId)
getRelationsAtTime(entityId, time)
getRelationsByType(type)
```

---

# 23. Gate R18 — Visual QA

대표 케이스:
- polity → capital
- polity → predecessor/successor
- event → polity
- event → place
- event → temporal change
- probable relation
- time-bounded relation
- blocked ambiguous relation
- duplicate merged relation
- causal relation rejected

`visual-review/report.html` 생성.

---

# 24. Gate R19 — Statistics

최소:

```text
total relationships
asserted relationships
derived relationships
by relation type
by node-type pair
by sourceStatus
by temporalPrecision
blocked
duplicates merged
provenance coverage
confidence distribution
```

---

# 25. Gate R20 — Performance

기록:
- candidate relations
- accepted
- blocked
- duplicates merged
- runtime
- peak memory if feasible
- output size

offline build 허용.

---

# 26. Scope Exclusions

이번 작업에서 하지 말 것:

- causal inference
- enemy/alliance/rival inference
- political influence inference
- conquest attribution
- treaty outcome attribution
- person layer
- dynasty network
- trade network
- migration route inference
- religion/ideology/economic relationship
- graph centrality/ranking
- pattern mining
- sequence mining
- LLM narrative
- RAG
- Neo4j
- PostGIS
- broad web scraping
- new polygon repair
- human QA backlog 처리
- dormant WAR/BATTLE/TREATY taxonomy 강제 채움

---

# 27. Acceptance Criteria

```text
[ ] baseline frozen
[ ] existing relations inventoried
[ ] canonical relation vocabulary defined
[ ] place entity audit complete
[ ] polity-place relation implemented
[ ] event-polity relation implemented
[ ] event-place relation source-gated
[ ] polity-polity relation canonicalized
[ ] temporal validity preserved
[ ] asserted/derived distinction correct
[ ] no causal relation
[ ] confidence bounded
[ ] provenance 100%
[ ] duplicate/inverse handling deterministic
[ ] graph type consistency PASS
[ ] query smoke tests PASS
[ ] visual QA PASS
[ ] unit/integration tests PASS
[ ] typecheck/lint/build PASS
```

---

# 28. 최종 보고 형식

```text
Project Alexandria — WO-K4 Historical Relationship Layer v0.1 Work Report

1. Status
PASS / PARTIAL / BLOCKED

2. Input Baseline
Entities:
Places:
Events:
TemporalChanges:
Existing relations:

3. Relation Vocabulary
Canonical relation types:
Legacy aliases:
Deprecated aliases:

4. Place Audit
Places:
Confirmed:
Probable:
Ambiguous:
Missing coordinates:
Duplicates:

5. Relationships
Total:
Asserted:
Derived:
Blocked:
Duplicates merged:

6. By Relation Type
PREDECESSOR_OF:
SUCCESSOR_OF:
PART_OF:
HAS_PART:
CAPITAL_AT:
LOCATED_AT:
ASSOCIATED_WITH_PLACE:
INVOLVES_ENTITY:
ASSOCIATED_WITH_ENTITY:
OCCURS_AT:
OVERLAPS_TEMPORAL_CHANGE:
ASSOCIATED_WITH_TEMPORAL_CHANGE:
LOCATED_IN:

7. Temporal Validity
validAt:
validFrom/validTo:
UNKNOWN precision:
Invalid intervals:

8. Confidence
Min:
Median:
P95:
Violations:

9. Provenance
Coverage:
Missing:
Multi-source relations:
Machine-unreviewed:

10. Safety
Causal edges:
Ambiguous leakage:
Unmatched leakage:
Unsupported place inference:
Type violations:

11. Duplicate / Inverse Handling
Candidates:
Merged:
Inverse materialization:
Remaining duplicates:

12. Query Tests
By entity:
Capital:
Predecessor/successor:
Events:
Places:
Time-filtered:
Relation type filter:

13. Visual QA
Samples:
Pass/fail:

14. Performance
Runtime:
Peak memory:
Output size:

15. Tests
Unit:
Integration:
Typecheck:
Lint:
Build:

16. Remaining Risks

17. Recommendation
READY / CONDITIONALLY_READY / NOT_READY
for WO-K5 Historical Pattern & Sequence Engine
```

---

# 29. OMP 실행용 PROMPT

## PROMPT START

You are the lead engineer for History Atlas / Project Alexandria.

WO-K3 Historical Event Layer v0.1 is complete.

Your task is:

> **WO-K4 — Historical Relationship Layer v0.1**

The purpose is to create a clean, source-grounded relationship layer connecting:

- Polity
- Place
- HistoricalEvent
- TemporalChange
- existing History Atlas entities

Critical rule:

> **Relationship does not imply causation.**

Do not create causal historical relations.

Before building new relations:
1. freeze Post-QA KG, Temporal Change, and Event Layer inputs
2. inventory all existing relationship edges
3. define a canonical relationship vocabulary
4. prevent duplicate or alias relations

Prioritize these relation families:

```text
Polity ↔ Polity
PREDECESSOR_OF
SUCCESSOR_OF
PART_OF / HAS_PART only when source-backed

Polity ↔ Place
CAPITAL_AT
ASSOCIATED_WITH_PLACE only when justified

Event ↔ Polity
INVOLVES_ENTITY

Event ↔ Place
OCCURS_AT only when source-backed
ASSOCIATED_WITH_PLACE only when evidence supports it

Event ↔ TemporalChange
OVERLAPS_TEMPORAL_CHANGE
ASSOCIATED_WITH_TEMPORAL_CHANGE
```

Do not infer that an event occurred at a capital merely because the polity had that capital.

Do not infer enemy, ally, rival, conquest, influence, treaty outcome, or political control without explicit source support.

Use History Atlas internal IDs as primary IDs.

Preserve:
- sourceStatus
- confidence
- reviewStatus
- provenance
- validAt / validFrom / validTo
- temporalPrecision
- factType

All asserted relations must be source-backed.

All derived relations must:
- have deterministic derivation rules
- have derivedFrom
- have derivationMethod
- never exceed weakest input confidence
- never imply causality

Forbidden relation types include:

```text
CAUSES
CAUSED_BY
RESULTED_IN
LED_TO
TRIGGERED
EXPLAINS
RESPONSIBLE_FOR
```

Any causal relation must fail validation.

Perform:
- place audit
- canonical relation normalization
- duplicate/inverse handling
- graph type validation
- confidence validation
- provenance audit
- query smoke tests
- visual QA
- unit/integration tests
- typecheck
- lint
- build

Keep the Relationship Layer as a separate validated artifact first.
Do not mutate the Post-QA KG source artifacts destructively.

Stop after WO-K4.

Do not start:
- Pattern Engine
- Sequence Engine
- causal inference
- Wisdom/LLM layer

Finally report readiness for:

> **WO-K5 — Historical Pattern & Sequence Engine**

Use the exact final report format defined in this work order.

## PROMPT END
