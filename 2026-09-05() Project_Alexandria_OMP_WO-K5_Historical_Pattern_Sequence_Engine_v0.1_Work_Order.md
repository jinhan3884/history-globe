# Project Alexandria / History Atlas
## OMP 상세 작업지시서
### WO-K5 — Historical Pattern & Sequence Engine v0.1

---

# 0. 작업 목적

WO-K4 Historical Relationship Layer v0.1까지 완료되었고, 현재 History Atlas는 다음의 검증된 K layer를 보유한다.

```text
Asserted Knowledge
├─ Polity
├─ Place
├─ SpatialState
├─ HistoricalEvent
├─ PREDECESSOR_OF / SUCCESSOR_OF
├─ CAPITAL_AT
└─ INVOLVES_ENTITY

Derived Knowledge
├─ TemporalChange
│  ├─ EXPANSION
│  ├─ CONTRACTION
│  ├─ MIXED_CHANGE
│  └─ STABLE
└─ Event ↔ TemporalChange
   └─ OVERLAPS_TEMPORAL_CHANGE
```

이번 WO-K5의 목적은 개별 fact와 relation을 넘어, **여러 시점에 걸쳐 반복되거나 연속적으로 나타나는 역사적 시퀀스와 패턴을 탐지**하는 것이다.

핵심 원칙:

```text
Pattern ≠ Cause
Sequence ≠ Law
Correlation ≠ Historical Explanation
```

이번 단계는 다음만 수행한다.

```text
observed facts / relations
        ↓
ordered sequences
        ↓
repeated transitions / recurring structures
        ↓
Pattern Facts
```

하지 않는 것:

```text
"왜 이런 패턴이 생겼는가"
"이 패턴 때문에 제국이 붕괴했다"
"이 시퀀스는 역사 법칙이다"
```

이는 이후 Wisdom / Explanation Layer의 별도 문제다.

---

# 1. 현재 기준선

## Post-QA KG v0.1
- Nodes: 14,957
- Edges: 28,538
- provenance: 100%
- asserted-only source graph

## WO-K2 Temporal Change Engine
Authoritative:
- processed pairs: 5,928
- TemporalChange facts: 11,670
- pair-derived facts: 5,928
- APPEARANCE: 2,871
- OBSERVATION_END: 2,871
- blocked/conflict/defect leakage: 0

## WO-K3 Historical Event Layer
- Normalized events: 1,357
- FOUNDATION: 546
- DISSOLUTION: 276
- SUCCESSION: 310
- CAPITAL_CHANGE: 225
- Event-change associations: 318
- causal edges: 0

## WO-K4 Historical Relationship Layer
- Relationships: 2,679
- Asserted: 2,361
- Derived: 318
- PREDECESSOR_OF: 178
- SUCCESSOR_OF: 243
- CAPITAL_AT: 583
- INVOLVES_ENTITY: 1,357
- OVERLAPS_TEMPORAL_CHANGE: 318
- provenance: 100%
- causal edges: 0

현재 Place 474개는 좌표가 없으므로, WO-K5 v0.1에서는 **spatial-distance pattern**을 만들지 않는다.

---

# 2. WO-K5 핵심 범위

v0.1에서 생성할 패턴은 다음 4종으로 제한한다.

## 2.1 Territorial Change Sequences

예:

```text
EXPANSION → EXPANSION → CONTRACTION
STABLE → STABLE → EXPANSION
MIXED_CHANGE → CONTRACTION → CONTRACTION
```

## 2.2 Event Sequences

예:

```text
FOUNDATION → SUCCESSION → CAPITAL_CHANGE
SUCCESSION → SUCCESSION → DISSOLUTION
```

단:
event가 sparse하므로 존재하는 데이터만 사용한다.

## 2.3 Relationship Sequences

예:

```text
Polity A PREDECESSOR_OF Polity B
Polity B PREDECESSOR_OF Polity C
```

에서 lineage-style chain 탐지 가능.

하지만:
```text
A → B → C
```
를 정치적 동일성/국가 연속성으로 자동 해석하지 않는다.

## 2.4 Recurrence / Run Patterns

예:

```text
3 consecutive EXPANSION
5 consecutive STABLE
repeated CAPITAL_CHANGE
repeated SUCCESSION
```

---

# 3. Pattern Taxonomy v0.1

허용 pattern types:

```text
CHANGE_SEQUENCE
EVENT_SEQUENCE
RELATION_CHAIN
CONSECUTIVE_RUN
RECURRENCE
TRANSITION_FREQUENCY
LONG_STABILITY
REPEATED_EXPANSION
REPEATED_CONTRACTION
MIXED_TRANSITION
```

이번 버전에서 금지:

```text
RISE_AND_FALL
IMPERIAL_CYCLE
COLLAPSE_PATTERN
CONQUEST_CYCLE
REVOLUTIONARY_CYCLE
GOLDEN_AGE
DECLINE_PHASE
```

위 표현은 강한 역사 해석을 포함하므로 v0.1에서는 생성하지 않는다.

---

# 4. Pattern Data Model

권장:

```ts
type PatternType =
  | "CHANGE_SEQUENCE"
  | "EVENT_SEQUENCE"
  | "RELATION_CHAIN"
  | "CONSECUTIVE_RUN"
  | "RECURRENCE"
  | "TRANSITION_FREQUENCY"
  | "LONG_STABILITY"
  | "REPEATED_EXPANSION"
  | "REPEATED_CONTRACTION"
  | "MIXED_TRANSITION";

interface HistoricalPattern {
  id: string; // ha:pattern:...
  patternType: PatternType;

  entityIds: string[];
  eventIds?: string[];
  temporalChangeIds?: string[];
  relationshipIds?: string[];

  startTime?: number | string | null;
  endTime?: number | string | null;

  sequence?: string[];
  sequenceLength?: number;

  occurrenceCount?: number;
  runLength?: number;

  metrics?: Record<string, number>;

  factType: "derived";
  derivationMethod: string;

  confidence: number;
  derivedFrom: string[];
  provenance: Provenance[];

  warnings?: string[];
}
```

---

# 5. Gate P0 — Baseline Freeze

Freeze:

```text
data/kg/post-qa/*
data/knowledge/temporal-change/*
data/knowledge/events/*
data/knowledge/relationships/*
```

생성:

```text
data/knowledge/patterns/preflight.json
```

기록:
- source artifact hashes
- version
- counts
- eligible polity count
- temporal change count
- event count
- relationship count
- blocked source count
- causality firewall version

---

# 6. Gate P1 — Eligible Input Filter

Pattern Engine에 들어오는 모든 입력은 기존 gate를 다시 적용한다.

## TemporalChange
허용:
- provenance complete
- factType=derived
- source states derivationAllowed=true
- no conflict
- no defective geometry input

## Event
허용:
- sourceStatus VALIDATED or PROBABLE
- provenance complete
- not blocked

## Relationship
허용:
- asserted/derived distinction valid
- provenance complete
- no causal relation
- endpoints valid

Fail closed.

출력:

```text
eligible-inputs.json
blocked-inputs.json
```

---

# 7. Gate P2 — Canonical Time Ordering

모든 sequence는 deterministic chronological order를 사용한다.

동일 time:
- source semantics가 순서를 정의할 수 있을 때만 ordered
- 그렇지 않으면 same-time bucket 처리
- arbitrary ID ordering으로 역사적 sequence를 만들지 않는다

예:

```text
1453 event A
1453 event B
```

순서 근거가 없으면:

```text
[ A, B ] same-time set
```

로 처리하고 A→B 또는 B→A sequence를 생성하지 않는다.

---

# 8. Gate P3 — Territorial Change Sequence Builder

각 polity의 pair-based TemporalChange만 사용.

중요:
APPEARANCE / OBSERVATION_END는 기본 territorial transition sequence에서 제외.

기본 sequence 예:

```text
EXPANSION
EXPANSION
CONTRACTION
STABLE
```

각 item에 반드시:
- temporalChangeId
- fromTime
- toTime
- confidence
- nonContiguous warning 여부
- raw metrics link

보존.

---

# 9. Gate P4 — Run Detection

연속 동일 change type 탐지.

예:

```text
EXPANSION × 3
STABLE × 5
CONTRACTION × 2
```

초기 규칙:

```text
runLength >= 2
```

면 pattern candidate.

단, production label은 의미를 과장하지 않는다.

허용:
```text
REPEATED_EXPANSION
LONG_STABILITY
REPEATED_CONTRACTION
```

금지:
```text
imperial rise
decline
collapse
```

LONG_STABILITY threshold는 데이터 분포 분석 후 설정.

---

# 10. Gate P5 — Transition Frequency Matrix

전체/개별 polity 기준으로 transition count 계산.

예:

```text
EXPANSION → EXPANSION
EXPANSION → CONTRACTION
STABLE → EXPANSION
...
```

출력:

```text
transition-matrix.json
```

반드시:
- count
- support
- polity count
- average confidence
- source coverage
포함.

중요:
transition probability가 높더라도 causal/predictive law라고 해석 금지.

---

# 11. Gate P6 — Event Sequence Builder

Event를 polity별로 시간순 정렬.

현재 event categories:

```text
FOUNDATION
DISSOLUTION
SUCCESSION
CAPITAL_CHANGE
```

가능한 sequence 예:

```text
FOUNDATION → SUCCESSION
SUCCESSION → CAPITAL_CHANGE
CAPITAL_CHANGE → DISSOLUTION
```

단:
- 동일 연도 unordered event는 directed sequence 금지
- sparse sequence는 그대로 sparse임을 표시
- missing event categories를 보간하지 않는다

---

# 12. Gate P7 — Event Recurrence

같은 polity에서 반복 event 탐지.

예:

```text
SUCCESSION × N
CAPITAL_CHANGE × N
```

생성 가능:

```text
RECURRENCE
```

필드:
- eventType
- occurrenceCount
- start/end
- average interval where meaningful

주의:
“정치적 불안정” 같은 해석 label 금지.

---

# 13. Gate P8 — Relationship Chain Detection

우선 다음만:

```text
PREDECESSOR_OF
SUCCESSOR_OF
```

에서 directed chain 탐지.

예:

```text
A PREDECESSOR_OF B
B PREDECESSOR_OF C
```

→ chain:

```text
A → B → C
```

하지만 semantics:

```text
source-linked predecessor chain
```

일 뿐:

```text
continuous same state
direct national identity
legal succession
```

를 의미하지 않는다.

---

# 14. Gate P9 — Chain Safety

검출 필수:
- cycles
- branching
- multiple predecessors
- multiple successors
- disconnected chains

예:

```text
A → B
A → C
```

를 하나의 linear sequence로 강제하지 않는다.

branching structure는:
```text
RELATION_CHAIN
structureType = BRANCHED
```

가능.

cycle 발견 시:
- 기록
- validation warning/error classification
- 자동 history narrative 금지

---

# 15. Gate P10 — Mixed Cross-Layer Pattern

v0.1에서는 제한적으로만 허용.

예:

```text
TemporalChange EXPANSION
+
same interval Event SUCCESSION
```

를 sequence evidence bundle로 묶을 수는 있음.

하지만 새로운 semantic label:

```text
SUCCESSION_EXPANSION_PATTERN
```

같은 것은 만들지 않는다.

허용 output:
```text
MIXED_TRANSITION
```

그리고 raw linked fact IDs만 제공.

---

# 16. Gate P11 — Pattern Support

각 pattern은 최소 support를 가져야 한다.

예:

```text
occurrenceCount
entityCount
sequenceCount
```

단일 사례는 global pattern으로 부르지 않는다.

권장 구분:

```text
INSTANCE
RECURRENT_PATTERN
```

예:
- 한 polity 안에서 run 1회 → INSTANCE
- 여러 polity에서 동일 sequence 반복 → RECURRENT_PATTERN

threshold는 config로 분리.

---

# 17. Gate P12 — Confidence Policy

Pattern confidence는 입력보다 높을 수 없다.

기본:

```text
patternConfidence
<= min(required input confidences)
```

반복 패턴이라도 confidence 상승 금지.

support count는 confidence가 아니라 별도 metric.

즉:

```text
high support ≠ high source certainty
```

---

# 18. Gate P13 — Provenance

모든 pattern:

```text
factType = derived
derivedFrom = [...]
derivationMethod = ...
provenance = traceable to all required inputs
```

예:

```text
derivationMethod =
  change_sequence_v0.1
  run_detection_v0.1
  event_sequence_v0.1
  relation_chain_v0.1
  transition_frequency_v0.1
```

provenance coverage 100% 필수.

---

# 19. Gate P14 — Causality / Law Firewall

금지 표현/field/edge:

```text
CAUSES
EXPLAINS
LEADS_TO
PREDICTS
RESULTS_IN
INEVITABLY_FOLLOWS
HISTORICAL_LAW
DECLINE
RISE_AND_FALL
COLLAPSE_CAUSE
```

validator에서 금지 semantic 발견 시 FAIL.

---

# 20. Gate P15 — Prediction Firewall

이번 엔진은 pattern mining이지 forecasting model이 아니다.

금지:

```text
next likely state
future polity outcome
probability of collapse
expected conquest
```

Transition frequency는 descriptive statistics일 뿐 예측으로 노출하지 않는다.

---

# 21. Gate P16 — Threshold Analysis

다음 threshold는 데이터 분포 기반으로 결정:

- LONG_STABILITY minimum run length
- RECURRENCE minimum occurrence count
- global sequence minimum support
- relation chain minimum length

과정:
1. full distribution
2. p50 / p75 / p90 / p95
3. candidate thresholds
4. impact comparison
5. config 기록

금지:
근거 없는 hard-coded threshold.

출력:

```text
threshold-analysis.json
config/pattern-engine.json
```

---

# 22. Gate P17 — Output

권장:

```text
data/knowledge/patterns/
├── preflight.json
├── eligible-inputs.json
├── blocked-inputs.json
├── change-sequences.json
├── event-sequences.json
├── relation-chains.json
├── run-patterns.json
├── recurrence-patterns.json
├── transition-matrix.json
├── mixed-patterns.json
├── patterns.json
├── stats.json
├── threshold-analysis.json
├── confidence-policy.json
├── validation-report.json
└── visual-review/
    └── report.html

docs/
├── HISTORICAL_PATTERN_SEQUENCE_ENGINE_V0_1.md
└── HISTORICAL_PATTERN_SEQUENCE_ENGINE_V0_1_REPORT.md
```

---

# 23. Gate P18 — Query Layer

최소 query:

```text
getPatternsForEntity(entityId)
getChangeSequence(polityId)
getEventSequence(polityId)
getRelationChain(entityId)
getRuns(polityId, changeType?)
getRecurrences(polityId, eventType?)
getTransitionCounts(fromType, toType)
getPatternsByType(patternType)
getPatternProvenance(patternId)
```

---

# 24. Gate P19 — Visual QA

대표 사례:

- repeated expansion
- repeated contraction
- long stability
- mixed change sequence
- event sequence
- event recurrence
- linear predecessor chain
- branched predecessor/successor graph
- non-contiguous observation warning
- same-year unordered event
- low-confidence input pattern
- causal interpretation rejected

HTML:

```text
data/knowledge/patterns/visual-review/report.html
```

---

# 25. Gate P20 — Validation Invariants

반드시 PASS:

```text
No blocked input used
No source conflict leakage
No defective geometry leakage
No unsupported event used
No causal semantic generated
No predictive semantic generated
No pattern confidence > input confidence
No same-time arbitrary ordering
No fabricated missing event
No forced linearization of branching relation chains
No pattern without provenance
No pattern without derivedFrom
```

---

# 26. Gate P21 — Statistics

최소:

```text
eligible polities
change sequences
event sequences
relation chains
run patterns
recurrences
global recurrent patterns
transition counts
branched chains
cycles
same-time ambiguous buckets
blocked candidates
confidence distribution
support distribution
```

---

# 27. Gate P22 — Performance

기록:

```text
runtime
peak memory if feasible
sequence count
pattern count
throughput
output size
```

offline build 허용.

---

# 28. Scope Exclusions

하지 말 것:

- causal inference
- forecasting
- collapse prediction
- rise/decline phase labeling
- historical law generation
- LLM interpretation
- narrative generation
- RAG
- graph centrality ranking
- influence network
- alliance/enemy inference
- person/dynasty layer
- place-distance pattern
- spatial clustering requiring coordinates
- Neo4j/PostGIS
- broad web scraping
- source enrichment
- polygon repair
- human review backlog 처리

---

# 29. Acceptance Criteria

```text
[ ] baseline frozen
[ ] eligible input gate enforced
[ ] deterministic temporal ordering
[ ] same-time ambiguity handled safely
[ ] territorial change sequences generated
[ ] run detection implemented
[ ] transition matrix generated
[ ] event sequences generated
[ ] event recurrence generated
[ ] predecessor/successor chains generated
[ ] branching/cycles handled
[ ] mixed cross-layer pattern limited safely
[ ] support metric separated from confidence
[ ] threshold analysis data-driven
[ ] confidence bounded
[ ] provenance 100%
[ ] no causal semantics
[ ] no predictive semantics
[ ] query smoke tests PASS
[ ] visual QA PASS
[ ] unit/integration PASS
[ ] typecheck/lint/build PASS
```

---

# 30. 최종 보고 형식

```text
Project Alexandria — WO-K5 Historical Pattern & Sequence Engine v0.1 Work Report

1. Status
PASS / PARTIAL / BLOCKED

2. Input Baseline
Polities:
TemporalChanges:
Events:
Relationships:
Eligible inputs:
Blocked inputs:

3. Change Sequences
Polities with sequences:
Total transitions:
Average sequence length:
Max sequence length:
Non-contiguous warnings:

4. Change Run Patterns
REPEATED_EXPANSION:
REPEATED_CONTRACTION:
LONG_STABILITY:
Other runs:
Max run length:

5. Transition Matrix
Total transitions:
Top transitions:
Support distribution:
Confidence distribution:

6. Event Sequences
Polities with events:
Total event transitions:
Same-time ambiguous buckets:
Skipped orderings:

7. Event Recurrence
SUCCESSION recurrence:
CAPITAL_CHANGE recurrence:
FOUNDATION recurrence:
DISSOLUTION recurrence:
Other:

8. Relationship Chains
Linear chains:
Branched chains:
Cycles:
Max depth:
Blocked/incomplete:

9. Mixed Patterns
Candidates:
Accepted:
Rejected:
Causal semantic generated: 0 required

10. Threshold Policy
Run threshold:
Recurrence threshold:
Global support threshold:
Chain length threshold:
Evidence:

11. Confidence
Min:
Median:
P95:
Violations:

12. Provenance
Coverage:
Missing:
DerivedFrom coverage:

13. Safety
Blocked leakage:
Conflict leakage:
Defect leakage:
Unsupported-event leakage:
Same-time forced ordering:
Causal violations:
Predictive violations:

14. Query Tests
By entity:
Change sequence:
Event sequence:
Runs:
Recurrences:
Relation chain:
Transition counts:
Provenance trace:

15. Visual QA
Samples:
Pass/fail:

16. Performance
Runtime:
Peak memory:
Output size:

17. Tests
Unit:
Integration:
Typecheck:
Lint:
Build:

18. Remaining Risks

19. Recommendation
READY / CONDITIONALLY_READY / NOT_READY
for next Knowledge/Wisdom integration stage
```

---

# 31. OMP 실행용 PROMPT

## PROMPT START

You are the lead engineer for History Atlas / Project Alexandria.

WO-K4 Historical Relationship Layer v0.1 is complete.

Your task is:

> **WO-K5 — Historical Pattern & Sequence Engine v0.1**

The purpose is to detect descriptive historical sequences and recurring structures from the already validated knowledge layers.

Critical rules:

> **Pattern is not causation.**
> **Sequence is not a historical law.**
> **Transition frequency is not prediction.**

Use only validated/eligible inputs from:
- Post-QA KG
- WO-K2 Temporal Change Engine
- WO-K3 Historical Event Layer
- WO-K4 Historical Relationship Layer

Fail closed.

Build:

1. territorial change sequences
2. repeated change runs
3. transition frequency matrix
4. event sequences
5. event recurrence
6. predecessor/successor relation chains
7. limited mixed cross-layer pattern bundles

For territorial change sequences, use pair-derived TemporalChange facts only.
Do not treat APPEARANCE or OBSERVATION_END as ordinary territorial transitions.

For same-time events:
- do not impose arbitrary order
- keep them as same-time buckets unless source semantics define order

Detect:
- repeated EXPANSION
- repeated CONTRACTION
- long STABLE runs
- recurring SUCCESSION
- recurring CAPITAL_CHANGE
- predecessor/successor chains
- branching and cycles

Do not fabricate missing events.

Do not force branching predecessor/successor structures into linear historical succession.

All patterns must have:

```text
factType = derived
derivedFrom = [...]
derivationMethod = ...
provenance = ...
```

Pattern confidence must never exceed the weakest required input confidence.

Support/frequency must be stored separately from confidence.

Do not generate:
- CAUSES
- LEADS_TO
- PREDICTS
- COLLAPSE_PATTERN
- RISE_AND_FALL
- DECLINE
- HISTORICAL_LAW
- future outcome probabilities

Thresholds for:
- run length
- recurrence count
- global support
- chain length

must be based on actual dataset distributions and stored in configuration.

Generate:
- pattern artifacts
- transition matrix
- statistics
- validation report
- visual QA report
- query smoke tests

Run:
- unit tests
- integration tests
- typecheck
- lint
- build

Stop after WO-K5.

Do not start:
- causal inference
- forecasting
- Wisdom/LLM narrative
- RAG
- further source enrichment

Finally report readiness for the next Knowledge/Wisdom integration stage.

Use the exact final report format defined in this work order.

## PROMPT END
