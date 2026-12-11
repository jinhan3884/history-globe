# Project Alexandria / History Atlas
## OMP 상세 작업지시서
### WO-UI1 — Knowledge-to-UI Integration v0.1

---

# 0. 작업 목적

Project Alexandria의 Knowledge Layer v0.1 구축은 완료되었다.

현재 History Atlas는 다음 Knowledge 자산을 보유한다.

```text
KG v0.1
├─ Entity
├─ Place
├─ SpatialState
└─ asserted relations

WO-K2
└─ Temporal Change

WO-K3
└─ Historical Event

WO-K4
└─ Historical Relationship

WO-K5
└─ Historical Pattern & Sequence
```

이번 작업의 목적은 새로운 Knowledge를 생성하는 것이 아니다.

목적은:

> **완료된 K layer를 현재 History Globe UI에 실제 사용자 기능으로 연결한다.**

즉:

```text
Knowledge artifacts
        ↓
UI adapter / selector
        ↓
Entity Panel
Timeline
Territory Change
Events
Relationships
Patterns
        ↓
History Globe
```

이번 작업은 W(Wisdom), LLM, RAG 작업이 아니다.

---

# 1. 절대 원칙

## 1.1 기존 Globe를 깨지 않는다

현재 완성된:
- Cesium globe
- historical polygon rendering
- time control
- polygon selection

을 유지한다.

기존 rendering architecture를 대규모 rewrite하지 않는다.

## 1.2 K 산출물을 다시 계산하지 않는다

UI에서:
- polygon difference 재계산
- event inference
- pattern mining
- relationship inference

금지.

기존 K2–K5 artifact를 읽어서 표시한다.

## 1.3 UI는 Knowledge의 의미를 과장하지 않는다

예:

```text
OVERLAPS_TEMPORAL_CHANGE
```

를:

```text
caused territorial change
```

로 표시 금지.

```text
REPEATED_CONTRACTION
```

을:

```text
decline of empire
```

로 표시 금지.

## 1.4 Source / confidence를 버리지 않는다

사용자 화면은 단순하게 만들되, 각 fact에는 필요할 때:
- source
- source status
- confidence
- warning

을 확인할 수 있어야 한다.

---

# 2. 목표 UI

Desktop 기준 기본 구조:

```text
┌─────────────────────────────────────────────────────────────┐
│                         History Atlas                       │
├──────────────────────────────────────────────┬──────────────┤
│                                              │ Entity Panel │
│                                              │              │
│                  GLOBE                       │ Overview     │
│                                              │ Timeline     │
│                                              │ Changes      │
│                                              │ Events       │
│                                              │ Relations    │
│                                              │ Patterns     │
│                                              │              │
├──────────────────────────────────────────────┴──────────────┤
│                     Time Controller                         │
└─────────────────────────────────────────────────────────────┘
```

현재 UI 구조가 다르면 기존 디자인을 우선하고, 위 구조를 강제로 재작성하지 않는다.

---

# 3. MVP 사용자 흐름

최소 사용자 흐름:

```text
1. 사용자가 globe에서 historical polygon 클릭
2. polygon → entity_id resolve
3. Entity Panel open
4. Overview 표시
5. 선택된 entity/time에 맞는 Timeline/Changes/Events 표시
6. Relationships 클릭 → 관련 entity로 이동
7. Patterns 확인
8. time slider 변경
9. panel의 time-sensitive 정보 갱신
```

---

# 4. Gate UI0 — Preflight / Baseline Freeze

작업 시작 전:

- 현재 production UI 구조 파악
- framework / build system 확인
- globe component 위치 확인
- polygon click handler 확인
- time state 위치 확인
- entity mapping 방식 확인
- existing Knowledge Panel 존재 여부 확인

기존 production baseline:
- tests
- lint
- typecheck
- build
- screenshot

실행 후 기록.

출력:

```text
docs/ui-integration/
├── PRE_UI_BASELINE.md
└── architecture-before.md
```

대규모 refactor 금지.

---

# 5. Gate UI1 — Knowledge Artifact Inventory

실제 repository를 기준으로 K artifact 위치와 schema를 확인한다.

최소 대상:

```text
Post-QA KG
WO-K2 Temporal Change
WO-K3 Historical Events
WO-K4 Relationships
WO-K5 Patterns
Entity Registry
Wikipedia/Wikidata knowledge cache
```

각 artifact에 대해 기록:

```text
path
version
record count
primary ID
entity linking field
time fields
source fields
confidence fields
warnings
```

추측하지 말고 실제 파일을 inspect한다.

출력:

```text
knowledge-artifact-inventory.json
```

---

# 6. Gate UI2 — UI Data Adapter Layer

UI component가 K2/K3/K4/K5 raw JSON schema를 직접 각각 해석하지 않도록 한다.

다음 adapter/selector 계층을 만든다.

예:

```ts
getEntityOverview(entityId)
getEntityTimeline(entityId)
getTerritoryChanges(entityId, time?)
getHistoricalEvents(entityId, timeRange?)
getRelationships(entityId, relationType?)
getPatterns(entityId)
getKnowledgeSources(recordId)
```

권장 구조:

```text
src/
└── knowledge/
    ├── adapter/
    ├── selectors/
    ├── types/
    └── formatters/
```

실제 repository 구조에 맞게 조정 가능.

목적:

```text
K artifact schema
      ↓
Knowledge UI Adapter
      ↓
stable UI view model
```

---

# 7. Gate UI3 — Entity Selection Integration

현재 polygon selection을 internal History Atlas `entity_id`와 연결한다.

흐름:

```text
Polygon Feature
    ↓
SpatialRecord / mapping
    ↓
entity_id
    ↓
Entity Panel
```

절대:
- polygon name fuzzy matching을 runtime primary resolution으로 사용하지 않는다.
- Wikidata QID를 primary UI entity key로 사용하지 않는다.

History Atlas internal ID가 primary key다.

Mapping 실패 시:

```text
Historical area
Knowledge details unavailable
```

처럼 graceful fallback.

---

# 8. Gate UI4 — Entity Panel Shell

Entity Panel에 다음 탭/section을 구현한다.

```text
Overview
Timeline
Territory
Events
Relationships
Patterns
```

모바일에서는 tabs/accordion 등 현재 UI에 맞게 조정.

초기에는 화려한 디자인보다:
- 빠름
- 읽기 쉬움
- 정보 구조 명확
를 우선.

---

# 9. Gate UI5 — Overview

최소 표시:

```text
Entity name
Description
Observed time range
Capital(s), if supported
Wikidata/Wikipedia availability
Source status
```

주의:

`Observed time range`와 역사적 foundation/dissolution을 구분한다.

예:

```text
Observed in atlas: 100–400 CE
```

를:

```text
Founded 100 / Dissolved 400
```

으로 잘못 표시하지 않는다.

Foundation/Dissolution은 K3 source-backed event가 있을 때만 표시.

---

# 10. Gate UI6 — Timeline

Timeline에는 서로 다른 record type을 시간순으로 통합 표시한다.

가능한 항목:

```text
Spatial observation
Territorial change
Historical event
Capital change
Succession
```

각 item은 type badge를 가진다.

예:

```text
27 BCE     FOUNDATION
100 CE     SPATIAL OBSERVATION
100→200    EXPANSION
330 CE     CAPITAL CHANGE
```

동일 시점 event의 ordering이 K5에서 ambiguous이면 UI도 임의 순서를 역사적 sequence처럼 표현하지 않는다.

---

# 11. Gate UI7 — Territory Change View

K2 raw metrics를 표시한다.

최소:

```text
From
To
Classification
Area before
Area after
Added area
Lost area
Net change
Relative change
Confidence
Warnings
```

Classification:

```text
EXPANSION
CONTRACTION
MIXED_CHANGE
STABLE
```

중요:
raw metrics를 authoritative display data로 유지.

K2 classification threshold가 heuristic이므로 필요 시:

```text
Classification: EXPANSION
Calculated from atlas geometry
```

tooltip/help 제공.

---

# 12. Gate UI8 — Optional Change Geometry Overlay

K2가 저장한 change geometry artifact를 현재 globe에서 안전하게 표시할 수 있다면 구현.

예:

```text
Added territory
Lost territory
Retained territory
```

단:
- 기존 polygon rendering을 깨지 않을 것
- geometry를 UI runtime에서 재계산하지 않을 것
- artifact가 없거나 불완전하면 이 gate는 graceful skip 가능

색상은 기존 History Atlas design system을 따른다.

새 임의 palette를 도입하지 않는다.

---

# 13. Gate UI9 — Events View

K3 events 표시.

현재 source-backed types:

```text
FOUNDATION
DISSOLUTION
SUCCESSION
CAPITAL_CHANGE
```

각 event:

```text
label
year / time range
event type
source status
confidence
source link/details
```

WAR/BATTLE/TREATY 등이 0이라고 placeholder event를 생성하지 않는다.

---

# 14. Gate UI10 — Event ↔ Change Association

K3의:

```text
OVERLAPS_TEMPORAL_CHANGE
```

318 associations를 UI에서 표현할 수 있다.

표현 예:

```text
This event overlaps an observed territorial-change interval.
```

금지:

```text
This event caused the territorial change.
```

association confidence/source trace 접근 가능하게 한다.

---

# 15. Gate UI11 — Relationships View

K4 관계 표시.

현재 실제 non-zero 관계:

```text
PREDECESSOR_OF
SUCCESSOR_OF
CAPITAL_AT
INVOLVES_ENTITY
OVERLAPS_TEMPORAL_CHANGE
```

사용자 친화 label:

```text
Predecessor
Successor
Capital
Related events
Overlapping changes
```

빈 taxonomy type은 기본 UI에서 보여주지 않는다.

예:

```text
PART_OF: No data
LOCATED_IN: No data
```

를 수십 줄 표시하지 않는다.

---

# 16. Gate UI12 — Relationship Navigation

관련 entity가 internal HA entity ID를 가지고 있으면 clickable.

예:

```text
Roman Empire
   ↓ Successor
Entity B
```

클릭 시:
- globe selection 가능하면 해당 entity/time으로 이동
- 불가능하면 Entity Panel만 이동
- history/back navigation 지원 고려

external Wikidata page로 바로 보내는 것을 primary navigation으로 하지 않는다.

History Atlas 내부 탐색이 우선.

---

# 17. Gate UI13 — Patterns View

K5 pattern 표시.

현재 지원:

```text
CHANGE_SEQUENCE
CONSECUTIVE_RUN
RECURRENCE
RELATION_CHAIN
TRANSITION_FREQUENCY
LONG_STABILITY
REPEATED_EXPANSION
REPEATED_CONTRACTION
MIXED_TRANSITION
```

사용자에게는 기술적으로 너무 긴 raw JSON을 보여주지 않는다.

예:

```text
Observed pattern

Repeated expansion
3 consecutive observed expansion intervals
120–300 CE

Evidence
[Change 1] [Change 2] [Change 3]
```

금지 label:

```text
Rise of Empire
Decline
Collapse cycle
Historical law
Likely future contraction
```

---

# 18. Gate UI14 — Pattern Evidence Drill-down

Pattern은 반드시 evidence로 내려갈 수 있어야 한다.

```text
Pattern
  ↓
derivedFrom
  ↓
TemporalChanges / Events / Relationships
  ↓
Source provenance
```

UI에서 최소:

```text
Why is this shown?
```

또는 equivalent disclosure 제공.

목적은 explainability이지 AI explanation이 아니다.

---

# 19. Gate UI15 — Time Slider Synchronization

기존 time slider와 panel을 연결.

time 변경 시:

```text
selectedEntity remains
current SpatialState updates
relevant territorial change updates
nearby timeline items update/highlight
relevant events update/highlight
```

그러나 historical event를 현재 slider year에 정확히 맞지 않는다고 완전히 숨길 필요는 없다.

권장:
- 전체 entity timeline 유지
- current time 근처 item highlight

---

# 20. Gate UI16 — Source / Confidence UX

일반 사용자가 첫 화면부터 confidence 숫자를 잔뜩 보게 하지 않는다.

2-level UX 권장:

```text
Level 1
Fact / event / relationship

Level 2
Source details
├─ source
├─ status
├─ confidence
├─ derivation
└─ warnings
```

PROBABLE은 필요하면 subtle indicator.

AMBIGUOUS / blocked facts는 production fact로 노출하지 않는다.

---

# 21. Gate UI17 — Empty / Missing States

K v0.1에는 intentional zero-data가 많다.

예:
- WAR 0
- BATTLE 0
- TREATY 0
- OCCURS_AT 0
- place coordinates 없음
- PART_OF 0

따라서 UI는 빈 section을 오류처럼 보이지 않게 한다.

원칙:

```text
No supported data available
```

또는 section 자체 hide.

절대 source 없는 내용을 생성해서 빈 공간을 채우지 않는다.

---

# 22. Gate UI18 — Loading / Performance

15k+ KG node 및 여러 JSON artifact를 매 click마다 전체 scan하지 않는다.

필요하면 build-time index 생성.

예:

```text
entity → events[]
entity → changes[]
entity → relationships[]
entity → patterns[]
```

권장:

```text
data/ui-index/
├── entity-overview.json
├── entity-events.json
├── entity-changes.json
├── entity-relations.json
└── entity-patterns.json
```

실제 bundle size를 측정한 뒤:
- static import
- lazy load
- chunking
중 적절한 방식 선택.

과도한 backend 도입 금지.

---

# 23. Gate UI19 — URL / Deep Link

가능하면 selected entity와 time을 URL state로 표현.

예:

```text
?entity=ha:polity:roman_empire&year=200
```

또는 현재 router convention에 맞춤.

목적:
- 공유 가능
- browser back/forward
- creator linking
- 향후 검색엔진 landing page 확장

기존 routing과 충돌하면 최소 구현으로 제한.

---

# 24. Gate UI20 — Responsive UX

검증:

```text
Desktop
Tablet
Mobile
```

Desktop:
- globe + side panel

Mobile:
- globe + bottom sheet / full panel

현재 프로젝트 design system 우선.

---

# 25. Gate UI21 — Accessibility

최소:
- keyboard reachable tabs/buttons
- semantic labels
- contrast
- focus state
- screen-reader labels
- chart/geometry-only 정보는 text equivalent 제공

---

# 26. Gate UI22 — Safety / Semantic Invariants

반드시 PASS:

```text
No causal wording generated from overlap
No predictive wording
No APPEARANCE shown as FOUNDATION
No OBSERVATION_END shown as DISSOLUTION
No blocked fact displayed
No ambiguous/unmatched external fact leakage
No runtime fuzzy entity resolution as primary mapping
No K2-K5 recomputation in UI
No fabricated empty-section content
No pattern shown without evidence trace
```

---

# 27. Gate UI23 — Visual QA

최소 대표 entity를 선택해 screenshot/report 작성.

샘플:
1. rich entity
2. sparse entity
3. entity with territorial changes
4. entity with event
5. entity with predecessor/successor
6. entity with pattern
7. probable-source item
8. no-knowledge mapping
9. mobile
10. desktop

출력:

```text
data/ui-validation/visual-review/report.html
```

---

# 28. Gate UI24 — Regression

반드시 기존 기능 regression 확인:

```text
Globe loads
Historical polygons render
Time slider works
Polygon selection works
Camera interaction works
No major FPS regression
No console fatal errors
Existing routes work
```

---

# 29. Gate UI25 — Tests

추가 테스트:

```text
polygon → entity resolution
entity → overview
entity → events
entity → changes
entity → relationships
entity → patterns
time synchronization
blocked data filtering
causal wording firewall
pattern evidence trace
empty states
deep link
```

실행:

```text
unit
integration
typecheck
lint
build
```

가능하면 E2E smoke test 포함.

---

# 30. Scope Exclusions

이번 WO에서 하지 말 것:

```text
LLM
RAG
Ask History Atlas
chat UI
AI narrative
causal inference
forecasting
new Knowledge generation
new source enrichment
Wikidata mass fetch
Wikipedia mass fetch
place coordinate enrichment
WAR/BATTLE/TREATY ingestion
person layer
dynasty layer
Neo4j
PostGIS
polygon repair
K2-K5 recalculation
major globe rewrite
```

---

# 31. 완료 후 사이트 상태

목표:

```text
History Globe
     │
     └─ click polity
          ↓
     Entity Panel
          ├─ Overview
          ├─ Timeline
          ├─ Territory
          ├─ Events
          ├─ Relationships
          └─ Patterns
```

이 상태가 되면 사용자는 처음으로 K layer를 실제 제품 기능으로 체감할 수 있어야 한다.

---

# 32. Acceptance Criteria

```text
[ ] existing globe preserved
[ ] K artifact inventory complete
[ ] UI adapter layer created
[ ] polygon → entity_id stable
[ ] Entity Panel implemented
[ ] Overview implemented
[ ] Timeline implemented
[ ] Territory Change implemented
[ ] Events implemented
[ ] Relationships implemented
[ ] relationship navigation implemented
[ ] Patterns implemented
[ ] pattern evidence drill-down implemented
[ ] time slider synchronized
[ ] source/confidence disclosure implemented
[ ] empty states safe
[ ] performance acceptable
[ ] responsive layout PASS
[ ] accessibility basic PASS
[ ] semantic safety invariants PASS
[ ] visual QA PASS
[ ] globe regression PASS
[ ] tests/typecheck/lint/build PASS
```

---

# 33. 최종 보고 형식

```text
Project Alexandria — WO-UI1 Knowledge-to-UI Integration v0.1 Work Report

1. Status
PASS / PARTIAL / BLOCKED

2. Baseline
Framework:
Existing globe:
Polygon count/slices:
Existing selection:
Existing time control:
Baseline build/tests:

3. Knowledge Integration
Artifacts consumed:
Adapters:
Indexes generated:
Entity mapping coverage:
Mapping failures:

4. Entity Panel
Overview:
Timeline:
Territory:
Events:
Relationships:
Patterns:

5. Territory Change
Entities supported:
Change records exposed:
Geometry overlay:
Raw metrics:
Warnings:

6. Events
Events exposed:
By type:
Association display:
Unsupported/fabricated: 0 required

7. Relationships
Relations exposed:
Clickable internal relations:
Blocked relations:
Unsupported inference: 0 required

8. Patterns
Patterns exposed:
Evidence drill-down:
Unsupported semantic labels: 0 required

9. Time Synchronization
Slider integration:
Current state:
Timeline highlight:
Issues:

10. Source / Confidence UX
Provenance access:
Probable indicator:
Blocked leakage:
Ambiguous leakage:

11. Performance
Initial load:
Panel open:
Index size:
Bundle impact:
FPS/regression:

12. Responsive / Accessibility
Desktop:
Tablet:
Mobile:
Keyboard:
Screen reader:
Contrast:

13. Semantic Safety
Causal wording:
Predictive wording:
Appearance→Foundation errors:
ObservationEnd→Dissolution errors:
Runtime fabricated facts:
Pattern without evidence:

14. Visual QA
Cases:
PASS/FAIL:

15. Regression
Globe:
Polygon rendering:
Time slider:
Selection:
Camera:
Routes:
Console:

16. Tests
Unit:
Integration:
E2E:
Typecheck:
Lint:
Build:

17. Remaining Risks

18. Recommendation
READY / CONDITIONALLY_READY / NOT_READY
for WO-W1 Historical Context & Evidence Engine
```

---

# 34. OMP 실행용 PROMPT

## PROMPT START

You are the lead product engineer for History Atlas / Project Alexandria.

The Knowledge Layer v0.1 is complete through:
- KG v0.1
- WO-K2 Temporal Change
- WO-K3 Historical Events
- WO-K4 Historical Relationships
- WO-K5 Historical Pattern & Sequence Engine

Your task is:

> **WO-UI1 — Knowledge-to-UI Integration v0.1**

This is a product integration task.

Do NOT generate new historical knowledge.

Do NOT start the Wisdom/LLM/RAG layer.

First inspect the actual repository and preserve the existing History Globe architecture.

Do not rewrite the working Cesium globe unless strictly necessary.

Build a stable UI adapter/selector layer over the existing K artifacts.

The primary user flow must become:

```text
click historical polygon
→ resolve History Atlas internal entity_id
→ open Entity Panel
→ Overview
→ Timeline
→ Territory Change
→ Events
→ Relationships
→ Patterns
```

Use the History Atlas internal entity ID as the primary key.

Do not use runtime fuzzy name matching as the primary resolver.

Integrate the existing time slider with the selected entity.

For Territory Change:
- use existing K2 outputs
- expose raw metrics
- do not recompute geometry at runtime
- optional added/lost overlay only if existing artifacts safely support it

For Events:
- use K3 source-backed events only
- do not fabricate dormant WAR/BATTLE/TREATY categories

For Relationships:
- use K4 validated relations
- support internal navigation where possible
- never infer event location from a polity capital

For Patterns:
- use K5 outputs
- provide evidence drill-down through derivedFrom
- do not display interpretive labels such as decline, rise-and-fall, collapse cycle, or historical law

Critical semantic rules:

```text
OVERLAPS != CAUSES
Pattern != Cause
Transition frequency != Prediction
APPEARANCE != FOUNDATION
OBSERVATION_END != DISSOLUTION
```

Blocked/ambiguous/unmatched facts must not leak into production UI.

Provide source/provenance/confidence disclosure without cluttering the primary interface.

Optimize data access so the entire K dataset is not repeatedly scanned on every click. Generate static entity indexes if appropriate.

Implement safe empty states.

Validate desktop/tablet/mobile and basic accessibility.

Run regression tests on:
- globe
- polygon rendering
- time slider
- polygon selection
- camera
- routes

Run:
- unit tests
- integration tests
- E2E smoke if feasible
- typecheck
- lint
- build

Generate visual QA.

Stop after WO-UI1.

Do not start:
- WO-W1
- LLM
- RAG
- Ask History Atlas
- causal inference
- forecasting
- source enrichment
- place-coordinate enrichment

Finally report readiness for:

> **WO-W1 — Historical Context & Evidence Engine v0.1**

Use the exact final report format defined in this work order.

## PROMPT END
