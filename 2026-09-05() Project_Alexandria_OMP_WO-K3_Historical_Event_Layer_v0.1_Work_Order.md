# Project Alexandria / History Atlas
## OMP 상세 작업지시서
### WO-K3 — Historical Event Layer v0.1

## 0. 작업 목적
WO-K2 Temporal Change Engine v0.1이 완료되었다. 이번 단계는 source-grounded Historical Event를 정규화하고, 이를 History Atlas의 polity/place/time/TemporalChange와 연결하는 작업이다.

핵심 원칙:
`Temporal co-occurrence ≠ causation`

이번 단계는 event와 temporal change를 **연결**하지만, event가 territorial change를 **원인으로 발생시켰다**고 추론하지 않는다.

## 1. 현재 기준선
Post-QA KG v0.1:
- nodes 14,957
- edges 28,538
- asserted-only
- provenance 100%
- SpatialState 9,899
- derivation-eligible 9,783

WO-K2:
- eligible states 8,845
- processed pairs 5,928
- TemporalChange report count 11,673
- NEXT_SPATIAL_STATE 5,928
- HAS_TEMPORAL_CHANGE 5,928
- leakage 0

### K2 close-out 필수
보고서 수치:
5,928 pair + 2,871 APPEARANCE + 2,871 OBSERVATION_END = 11,670
그런데 report는 11,673.
WO-K3 시작 전 actual JSON count를 재집계하고 3건 차이를 설명한다.

생성:
`data/knowledge/events/k2-closeout.json`

## 2. Event 범위
v0.1 categories:
- WAR
- BATTLE
- TREATY
- ANNEXATION
- INDEPENDENCE
- SECESSION
- UNIFICATION
- DISSOLUTION
- SUCCESSION
- CAPITAL_CHANGE
- FOUNDATION
- CONQUEST
- REVOLT
- MIGRATION
- ADMINISTRATIVE_CHANGE
- OTHER

이 taxonomy는 normalization용이며 causality를 의미하지 않는다.

## 3. Source 우선순위
1. 기존 Wikidata-derived facts
2. 기존 Wikipedia-linked metadata
3. inception / dissolution / predecessor / successor / capital facts
4. History Atlas entity registry / knowledge artifacts
5. 필요 시 제한적 Wikidata event-like extension

금지:
- broad web scraping
- LLM-generated event
- unsourced historical claim

## 4. Event Data Model
```ts
interface HistoricalEvent {
  id: string; // ha:event:...
  label: string;
  eventType: EventType;
  startTime?: string | number | null;
  endTime?: string | number | null;
  temporalPrecision?: "DAY"|"MONTH"|"YEAR"|"DECADE"|"CENTURY"|"UNKNOWN";
  involvedEntities: string[];
  involvedPlaces?: string[];
  sourceStatus: "VALIDATED"|"PROBABLE"|"AMBIGUOUS"|"UNKNOWN";
  reviewStatus?: string;
  confidence: number;
  factType: "asserted";
  provenance: Provenance[];
  sourceIds?: { wikidata?: string[]; wikipedia?: string[] };
  warnings?: string[];
}
```

## 5. 허용 관계
- INVOLVES_ENTITY
- OCCURS_AT
- OVERLAPS_TEMPORAL_CHANGE
- ASSOCIATED_WITH_TEMPORAL_CHANGE

금지:
- CAUSES
- CAUSED_BY
- RESULTED_IN
- LED_TO
- TRIGGERED
- EXPLAINS

## 6. Gate E0 — K2 Reconciliation
실제 artifact count 재집계:
- pair facts
- appearance facts
- observation_end facts
- 기타 facts
- total

discrepancy 미설명 시 중단.

## 7. Gate E1 — Event Candidate Extraction
기존 source layer에서 후보 추출:
- inception
- dissolution
- predecessor/successor 관련 dated source
- capital changes
- Wikidata event-like records
- Wikipedia-linked dated facts

출력:
`event-candidates.json`

모든 후보는 source/date/entity/provenance를 가져야 한다.

## 8. Gate E2 — Normalization
동일 사건 merge 기준:
- 동일 Wikidata QID → 동일 event
- 동일/호환 label + 시간 + participant + source support → merge 가능
- name similarity만으로 merge 금지

deterministic merge 필수.

## 9. Gate E3 — Event Identity
History Atlas internal ID 사용:
`ha:event:...`

Wikidata QID는 external ID일 뿐 primary key 금지.

## 10. Gate E4 — Temporal Precision
정확도 보존:
- DAY
- MONTH
- YEAR
- DECADE
- CENTURY
- UNKNOWN

불확실한 날짜를 임의 exact date로 바꾸지 않는다.

## 11. Gate E5 — Entity Linking
- CONFIRMED → 허용
- PROBABLE → explicit status/confidence/provenance와 함께 허용
- AMBIGUOUS → external association 금지
- UNMATCHED → external association 금지
- MACHINE_UNREVIEWED status 유지

## 12. Gate E6 — Temporal Window Matching
Event와 TemporalChange interval overlap을 계산.

예:
change 1200→1250, event 1234 → overlap 가능.

temporal precision이 넓을수록 confidence penalty.

## 13. Gate E7 — Event ↔ Change Association
허용 relation:
- OVERLAPS_TEMPORAL_CHANGE
- ASSOCIATED_WITH_TEMPORAL_CHANGE

최소 조건:
1. temporal overlap 또는 설명 가능한 near-window
2. shared polity/entity
3. optional place overlap
4. source confidence 기준 통과

## 14. Gate E8 — Association Score
단순하고 설명 가능한 규칙 사용.

예:
```text
associationScore =
temporalScore
× entityOverlapScore
× placeOverlapScore
× sourceConfidence
```

ML 금지.

associationScore/associationConfidence는 weakest required input confidence를 초과할 수 없다.

## 15. Gate E9 — Causality Firewall
validator에서 forbidden causal relation 발견 시 FAIL.

Whitelist:
- OVERLAPS_TEMPORAL_CHANGE
- ASSOCIATED_WITH_TEMPORAL_CHANGE

## 16. Gate E10 — Association Record
```ts
interface EventChangeAssociation {
  id: string;
  eventId: string;
  temporalChangeId: string;
  relationType: "OVERLAPS_TEMPORAL_CHANGE"|"ASSOCIATED_WITH_TEMPORAL_CHANGE";
  temporalScore: number;
  entityScore: number;
  placeScore?: number;
  associationScore: number;
  factType: "derived";
  derivationMethod: "event_temporal_association_v0.1";
  derivedFrom: string[];
  provenance: Provenance[];
  warnings?: string[];
}
```

## 17. Gate E11 — Appearance / Observation End Safety
절대 자동 변환 금지:
- APPEARANCE != FOUNDATION
- OBSERVATION_END != DISSOLUTION

별도 source가 support할 때만 FOUNDATION/DISSOLUTION event 생성.

## 18. Gate E12 — Predecessor/Successor Safety
PREDECESSOR_OF / SUCCESSOR_OF만으로 SUCCESSION event 자동 생성 금지.
별도 source semantics가 충분할 때만 event 생성.

## 19. Gate E13 — Confidence
```text
eventConfidence <= sourceConfidence
associationConfidence <= min(eventConfidence, temporalChangeConfidence)
```

precision penalty는 config로 분리.

## 20. Gate E14 — Provenance
HistoricalEvent:
- factType=asserted
- provenance 100%

Association:
- factType=derived
- derivedFrom=[eventId, temporalChangeId]
- derivationMethod=event_temporal_association_v0.1

## 21. Gate E15 — Output
권장:
```text
data/knowledge/events/
├── k2-closeout.json
├── event-candidates.json
├── events.json
├── event-edges.json
├── event-change-associations.json
├── stats.json
├── validation-report.json
├── confidence-policy.json
├── blocked-events.json
└── visual-review/report.html

docs/
├── HISTORICAL_EVENT_LAYER_V0_1.md
└── HISTORICAL_EVENT_LAYER_V0_1_REPORT.md
```

## 22. Gate E16 — Visual QA
대표 사례:
- exact year event
- date range event
- decade precision
- event linked to expansion
- event linked to contraction
- event linked to mixed change
- event overlapping STABLE
- near but not associated
- ambiguous entity blocked
- observation_end not misread as dissolution

## 23. Gate E17 — Validation Invariants
```text
No causal edge exists
No ambiguous/unmatched external association
No blocked temporal change used
No association without temporal/entity evidence
No association confidence > input confidence
No event without provenance
No derived association without derivedFrom
No APPEARANCE→FOUNDATION auto-conversion
No OBSERVATION_END→DISSOLUTION auto-conversion
```

## 24. Gate E18 — Query Smoke Tests
- get events for polity
- get events in interval
- get events near place
- get changes associated with event
- get events associated with temporal change
- get provenance
- get association score
- filter probable/blocked events

## 25. Gate E19 — Performance
기록:
- event candidates
- normalized events
- blocked
- associations evaluated/accepted
- runtime
- memory
- output size

offline build 허용.

## 26. Scope Exclusions
금지:
- causal inference
- "war caused expansion" 자동 생성
- treaty caused border change 자동 판정
- LLM narrative
- RAG
- Pattern Engine
- Relationship Layer
- Person Layer
- dynasty inference
- ideology/economic/religious explanation
- Neo4j/PostGIS
- 추가 polygon repair
- human-review backlog 처리
- mass scraping
- fuzzy event fabrication

## 27. Acceptance Criteria
```text
[ ] K2 count discrepancy reconciled
[ ] event candidates source-grounded
[ ] deterministic normalization
[ ] HA internal event IDs used
[ ] temporal precision preserved
[ ] ambiguous/unmatched blocked
[ ] event-change association requires temporal/entity evidence
[ ] no causal edges
[ ] appearance/end safety enforced
[ ] confidence bounded correctly
[ ] provenance 100%
[ ] asserted/derived distinction correct
[ ] visual QA generated
[ ] query tests PASS
[ ] validation PASS
[ ] tests/typecheck/lint/build PASS
```

## 28. 최종 보고 형식
```text
Project Alexandria — WO-K3 Historical Event Layer v0.1 Work Report

1. Status
PASS / PARTIAL / BLOCKED

2. K2 Close-out
Reported fact count:
Actual fact count:
Discrepancy:
Resolution:

3. Event Candidates
Candidates:
Normalized:
Duplicates merged:
Blocked:
Unknown:

4. Event Types
WAR:
BATTLE:
TREATY:
ANNEXATION:
INDEPENDENCE:
SECESSION:
UNIFICATION:
DISSOLUTION:
SUCCESSION:
CAPITAL_CHANGE:
FOUNDATION:
CONQUEST:
REVOLT:
MIGRATION:
ADMINISTRATIVE_CHANGE:
OTHER:

5. Temporal Precision
DAY:
MONTH:
YEAR:
DECADE:
CENTURY:
UNKNOWN:

6. Entity Linking
Confirmed:
Probable:
Ambiguous blocked:
Unmatched blocked:
Machine-unreviewed:

7. Event-Change Associations
Evaluated:
Accepted:
Rejected:
OVERLAPS_TEMPORAL_CHANGE:
ASSOCIATED_WITH_TEMPORAL_CHANGE:
Causal edges: 0 required

8. Confidence
Event min/median/p95:
Association min/median/p95:
Violations:

9. Provenance
Events with provenance:
Associations with provenance:
Missing:
FactType asserted:
FactType derived:

10. Safety
APPEARANCE→FOUNDATION auto-conversions:
OBSERVATION_END→DISSOLUTION auto-conversions:
Causal violations:
Blocked-source leakage:

11. Query Tests
By polity:
By interval:
By place:
By temporal change:
Provenance trace:
Confidence filtering:

12. Visual QA
Samples:
Pass/fail:

13. Performance
Runtime:
Peak memory:
Output size:

14. Tests
Unit:
Integration:
Typecheck:
Lint:
Build:

15. Remaining Risks

16. Recommendation
READY / CONDITIONALLY_READY / NOT_READY
for WO-K4 Historical Relationship Layer
```

## 29. OMP 실행용 PROMPT

### PROMPT START

You are the lead engineer for History Atlas / Project Alexandria.

WO-K2 Temporal Change Engine v0.1 is complete.

Your task is:

**WO-K3 — Historical Event Layer v0.1**

Critical rule:

**Temporal co-occurrence is not causation.**

Before beginning, reconcile the WO-K2 fact-count discrepancy:
5,928 pair facts + 2,871 APPEARANCE + 2,871 OBSERVATION_END = 11,670,
while the report stated 11,673.

Read the actual artifact, explain the difference, and freeze the authoritative count.

Use the existing source layer first:
- Wikidata facts
- Wikipedia-linked metadata
- inception/dissolution
- predecessor/successor
- capital facts
- History Atlas entity registry

Do not invent events.
Do not perform broad web scraping.

HistoricalEvent records must use History Atlas internal IDs, not Wikidata QIDs as primary IDs.

Preserve temporal precision.

Allowed event-change relations:
- OVERLAPS_TEMPORAL_CHANGE
- ASSOCIATED_WITH_TEMPORAL_CHANGE

Forbidden:
- CAUSES
- CAUSED_BY
- RESULTED_IN
- LED_TO
- TRIGGERED
- EXPLAINS

Any forbidden causal edge must fail validation.

Association requires:
- temporal evidence
- entity overlap
- optional place overlap
- sufficient source confidence

Use a simple, explainable score. No ML.

Important:
APPEARANCE != FOUNDATION
OBSERVATION_END != DISSOLUTION

Only create FOUNDATION or DISSOLUTION when an independent source supports it.

All source events:
factType = asserted

All event-change associations:
factType = derived
derivationMethod = event_temporal_association_v0.1
derivedFrom = [...]

Provenance coverage must be 100%.

Run validation, query smoke tests, visual QA, unit/integration tests, typecheck, lint, and build.

Stop after WO-K3.

Do not start Historical Relationship Layer, Pattern Engine, causal inference, or Wisdom/LLM layer.

Finally report readiness for:

**WO-K4 — Historical Relationship Layer**

Use the exact report format defined in this work order.

### PROMPT END
