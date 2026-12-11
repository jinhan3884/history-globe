# Project Alexandria / History Atlas
## OMP 상세 작업지시서
### WO-K2 — Temporal Change Engine v0.1

---

# 0. 작업 목적

Post-QA Knowledge Graph v0.1 Rebuild가 완료되었고, 다음 단계는 History Atlas가 **자체적으로 Derived Knowledge를 생성하기 시작하는 첫 엔진**을 구현하는 것이다.

이번 작업의 목적은 각 polity의 시간순 `SpatialState`를 비교하여, 두 시점 사이의 공간 변화에서 다음과 같은 파생 지식을 생성하는 것이다.

- APPEARANCE
- DISAPPEARANCE
- EXPANSION
- CONTRACTION
- STABLE
- MIXED_CHANGE
- ADDED_AREA
- LOST_AREA
- INTERSECTION / RETAINED_AREA

중요:
이번 엔진은 **공간적 변화 사실을 계산하는 엔진**이다.
정치적·역사적 원인, 전쟁, 조약, 정복, 독립 등의 인과관계를 추론하지 않는다.

즉:

```text
SpatialState(t1)
        +
SpatialState(t2)
        ↓
geometric comparison
        ↓
Derived Temporal Change Fact
```

까지만 수행한다.

---

# 1. 현재 기준 상태

Post-QA KG v0.1:
- Nodes: 14,957
- Edges: 28,538
- SpatialState nodes: 9,899
- asserted-only graph
- provenance coverage: 100%
- factType=derived: 0
- quarantined SpatialStates: 116
- derivation-eligible SpatialStates: 9,783
- temporal conflicts: 120 entities, derivation blocked
- repaired geometry provenance available
- `derivationAllowed`, `geometryStatus`, `temporalStatus`가 1급 필드로 존재

필수 입력 filter:

```text
derivationAllowed == true
AND temporalStatus != CONFLICT
AND geometryStatus != CONFIRMED_TOPOLOGY_DEFECT
```

이 조건을 만족하지 않는 SpatialState는 Temporal Change 계산 입력으로 사용하지 않는다.

---

# 2. 핵심 원칙

## 2.1 Snapshot comparison이지 역사적 인과 추론이 아니다

예:

```text
1200 → 1250 면적 증가
```

라고 계산되어도 엔진은 다음을 말할 수 있다.

```text
EXPANSION
added_area = ...
lost_area = ...
```

그러나 다음을 말하면 안 된다.

```text
"전쟁 때문에 영토가 확대되었다"
"왕조 교체로 국경이 바뀌었다"
```

그런 설명은 이후 Event Layer / Relationship Layer / Wisdom Layer의 일이다.

## 2.2 Temporal adjacency는 “다음 관측 상태” 의미로만 사용

`NEXT_SPATIAL_STATE`를 생성한다면 의미는:

```text
the next eligible observed spatial state in chronological order
```

이다.

정치적·법적·국가 정체성의 연속성을 의미하지 않는다.

## 2.3 Source Fact / Derived Fact를 명확히 분리

이번 엔진에서 생성하는 모든 결과:

```text
factType = derived
```

이어야 한다.

그리고 다음 provenance를 가져야 한다.

```text
derivedFrom = [stateA, stateB]
method = temporal_geometry_comparison_v0.1
```

## 2.4 안전한 subset만 사용

결함 geometry, temporal conflict, derivation blocked state는 계산 금지.

Fail closed 원칙:

```text
status unknown → derive하지 않음
```

---

# 3. 데이터 모델

## 3.1 Temporal pair

각 polity별 eligible SpatialState를 시간순으로 정렬한 후 인접 pair를 생성한다.

```ts
interface TemporalPair {
  polityId: string;
  fromStateId: string;
  toStateId: string;
  fromTime: number | string;
  toTime: number | string;
  gap: number | null;
}
```

## 3.2 Derived change record

```ts
type TemporalChangeType =
  | "APPEARANCE"
  | "DISAPPEARANCE"
  | "EXPANSION"
  | "CONTRACTION"
  | "STABLE"
  | "MIXED_CHANGE";

interface TemporalChangeRecord {
  id: string;
  polityId: string;

  fromStateId?: string;
  toStateId?: string;

  fromTime?: number | string;
  toTime?: number | string;

  changeType: TemporalChangeType;

  areaBeforeKm2?: number;
  areaAfterKm2?: number;

  retainedAreaKm2?: number;
  addedAreaKm2?: number;
  lostAreaKm2?: number;

  netAreaChangeKm2?: number;
  netAreaChangePct?: number;

  addedRatio?: number;
  lostRatio?: number;
  retainedRatio?: number;

  geometryMetrics?: {
    centroidShiftKm?: number;
    hausdorffKm?: number;
    overlapRatio?: number;
  };

  sourceStatus: string;
  confidence: number;

  factType: "derived";
  derivationMethod: "temporal_geometry_comparison_v0.1";

  derivedFrom: string[];
  provenance: Provenance[];

  warnings?: string[];
}
```

---

# 4. Gate T0 — Baseline Freeze

작업 전 다음을 freeze:

```text
data/kg/post-qa/nodes.json
data/kg/post-qa/edges.json
data/kg/post-qa/stats.json
data/kg/post-qa/source-policy.json
data/kg/post-qa/geometry-reconciliation.json
```

생성:

```text
data/knowledge/temporal-change/preflight.json
```

포함:
- eligible SpatialState count
- quarantined count
- temporal conflict count
- polity count
- source artifact hashes
- KG version
- engine version

---

# 5. Gate T1 — Eligible SpatialState Extraction

다음 filter를 코드 수준 hard gate로 적용:

```text
derivationAllowed === true
AND temporalStatus !== "CONFLICT"
AND geometryStatus !== "CONFIRMED_TOPOLOGY_DEFECT"
```

추가:
- geometry_ref 존재
- geometry parse 성공
- time value 존재
- polity/entity link 존재

누락 시:
```text
TEMPORAL_INPUT_BLOCKED
```
로 기록하고 계산하지 않는다.

출력:

```text
eligible-states.json
blocked-states.json
```

---

# 6. Gate T2 — Temporal Ordering

각 polity별 eligible states를 시간순으로 정렬.

주의:
- 동일 시점 다중 state 가능성 확인
- year/time semantics가 불명확하면 강제 순서 생성 금지
- duplicate timestamps는 deterministic tie-break 필요
- tie-break는 entity ID나 파일명 기준이 아니라 source semantics 기반으로 결정 가능할 때만 사용

불명확하면:

```text
TEMPORAL_ORDER_AMBIGUOUS
```

로 해당 pair 생성 차단.

---

# 7. Gate T3 — Pair Generation

각 polity에 대해 인접 eligible state pair 생성.

예:

```text
1000 → 1100
1100 → 1200
1200 → 1250
```

주의:
quarantined state를 건너뛴 경우 다음처럼 표시:

```text
from = 1000
to = 1200
skippedBlockedStates = 1
```

이 경우 pair 자체는 계산할 수 있지만 반드시 warning:

```text
NON_CONTIGUOUS_OBSERVATION
```

을 붙인다.

---

# 8. Gate T4 — Geometry Preparation

각 pair에서 geometry를 비교하기 전:

- exact topology validity
- MultiPolygon normalization
- CRS/coordinate assumptions
- empty geometry 여부
- component count
- geometry hash

확인.

입력 geometry를 destructive하게 수정하지 않는다.

필요한 경우 computation-only normalization은 가능하나:

```text
raw geometry hash
normalized computation geometry hash
method
```

기록.

---

# 9. Gate T5 — Core Geometry Metrics

각 pair에 대해 최소 다음 계산:

```text
A = geometry at t1
B = geometry at t2

area_before
area_after

intersection = A ∩ B
added = B − A
lost = A − B

retained_area = area(intersection)
added_area = area(added)
lost_area = area(lost)

net_change = area_after - area_before
```

권장 metric:

```text
netAreaChangePct
addedRatio = added_area / area_before
lostRatio = lost_area / area_before
retainedRatio = retained_area / area_before
overlapRatio
centroidShiftKm
HausdorffKm
```

면적은 geodesic/equal-area 방식 우선.

---

# 10. Gate T6 — Change Classification

단순 `area_after > area_before`만으로 classification하지 않는다.

기본 분류 원칙:

## APPEARANCE
이전 eligible state가 없고 새 state가 등장.

## DISAPPEARANCE
이후 eligible state가 없고 해당 polity의 공간 상태가 종료.

단:
dataset coverage 종료와 실제 역사적 소멸을 혼동하지 않는다.

따라서 다음 flag 필수:

```text
terminalReason:
  DATASET_BOUNDARY
  ENTITY_END
  UNKNOWN
```

실제 DISAPPEARANCE asserted를 하려면 ENTITY_END 또는 명확한 source support 필요.
그 외는 `OBSERVATION_END`.

## EXPANSION
- added area meaningful
- lost area negligible

## CONTRACTION
- lost area meaningful
- added area negligible

## MIXED_CHANGE
- added와 lost 모두 meaningful

## STABLE
- added/lost 모두 tolerance 이하

---

# 11. Gate T7 — Noise / Threshold Policy

소규모 경계 digitization 차이를 역사적 변화로 오판하지 않도록 threshold 필요.

초기 v0.1에서는 fixed threshold 하나만 쓰지 말고 최소 두 기준 병행 권장:

```text
absolute_area_threshold_km2
relative_area_threshold_pct
```

예시 초기 설정은 실제 데이터 분포를 분석한 후 결정.

절대 금지:
근거 없이 0.1%, 1%, 10km² 같은 임의 threshold를 production에 고정.

반드시:
1. 전체 pair metric distribution 계산
2. p50/p75/p90/p95/p99 확인
3. known-small-change / known-large-change sample 비교
4. threshold 후보 제시
5. threshold 선택 근거 문서화

Threshold는 config로 분리:

```text
config/temporal-change.json
```

---

# 12. Gate T8 — Confidence Model

Derived confidence는 source보다 높을 수 없다.

기본 규칙:

```text
derivedConfidence
<= min(confidence(fromState), confidence(toState))
```

추가 penalty 가능:
- NON_CONTIGUOUS_OBSERVATION
- PROBABLE source
- large time gap
- computation warning

예:

```text
confidence =
min(sourceConfidences)
× gapPenalty
× warningPenalty
```

복잡한 Bayesian model은 이번 버전에서 필요 없음.

---

# 13. Gate T9 — Derived Geometry Artifacts

가능하면 각 pair에 대해 다음 geometry artifact를 저장:

```text
added geometry
lost geometry
intersection geometry
```

단, 전체 저장으로 파일이 과도하게 커지면:
- metrics는 전수 저장
- geometry는 significant change / debug / representative subset만 저장 가능

권장 경로:

```text
data/knowledge/temporal-change/geometries/
```

모든 derived geometry는 source geometry와 구분되는 명확한 ID를 사용.

---

# 14. Gate T10 — Derived KG Integration

이번 단계에서 derived relation을 별도 output으로 생성.

권장 edge:

```text
NEXT_SPATIAL_STATE
HAS_TEMPORAL_CHANGE
```

또는 existing ontology가 이를 지원하지 않으면 최소 extension.

중요:

```text
NEXT_SPATIAL_STATE
factType = derived
method = chronological_eligible_state_ordering
```

Temporal change fact node를 만들 경우:

```text
SpatialState A
   ↓
HAS_TEMPORAL_CHANGE
   ↓
TemporalChange
   ↓
TO_STATE
SpatialState B
```

단순 edge property로 표현해도 되지만,
향후 Event/Pattern Layer 연결을 고려하면 `TemporalChange` node 방식이 권장됨.

새 node type 추가 시 최소 변경으로 구현.

---

# 15. Gate T11 — Provenance

모든 derived fact:

```text
factType = derived
derivedFrom = [fromStateId, toStateId]
derivationMethod = temporal_geometry_comparison_v0.1
engineVersion = 0.1
source KG version = 0.1-postqa
```

포함.

그리고 각 source state provenance까지 trace 가능해야 한다.

---

# 16. Gate T12 — Validation

필수 invariant:

```text
No blocked state used as input
No temporal conflict used
No confirmed defective geometry used
No derived confidence > source confidence
No derived fact without provenance
No pair with invalid ordering
No self-pair
No reversed time pair
```

추가 consistency:

```text
area_after ≈ retained + added
area_before ≈ retained + lost
net_change ≈ added - lost
```

허용 오차는 floating-point tolerance로 명시.

---

# 17. Gate T13 — QA Sample Review

대표 sample 최소:
- stable
- expansion
- contraction
- mixed change
- large centroid shift
- large Hausdorff
- non-contiguous observation
- repaired geometry 포함 pair

visual report 생성:

```text
data/knowledge/temporal-change/visual-review/report.html
```

각 sample:
- t1 geometry
- t2 geometry
- overlay
- added
- lost
- retained
- metrics
- classification
- confidence
- provenance

---

# 18. Gate T14 — Performance

전체 eligible pair 전수 계산 시간 측정.

기록:
- total states
- total pairs
- processed
- skipped
- failed
- runtime
- peak memory
- output size

MVP에서는 실시간 계산이 아니라 offline build 허용.

---

# 19. Gate T15 — Output

권장:

```text
data/knowledge/temporal-change/
├── preflight.json
├── eligible-states.json
├── blocked-states.json
├── temporal-pairs.json
├── temporal-change-facts.json
├── temporal-change-edges.json
├── stats.json
├── validation-report.json
├── threshold-analysis.json
├── confidence-policy.json
├── geometries/
└── visual-review/
    └── report.html

docs/
├── TEMPORAL_CHANGE_ENGINE_V0_1.md
└── TEMPORAL_CHANGE_ENGINE_V0_1_REPORT.md
```

---

# 20. Scope Exclusions

이번 작업에서 하지 말 것:

- historical causality
- war/treaty/conquest attribution
- event matching
- person/dynasty inference
- predecessor/successor 재해석
- political continuity inference
- border dispute interpretation
- ideology/religion/economic explanation
- pattern mining
- graph centrality
- Neo4j
- PostGIS
- RAG
- LLM narrative
- Wisdom Layer
- human review 92건
- polygon repair 추가 실행
- ambiguous entity 강제 매칭

---

# 21. Acceptance Criteria

```text
[ ] eligible-state hard gate implemented
[ ] temporal ordering deterministic
[ ] ambiguous ordering blocked
[ ] pair generation PASS
[ ] geometry metrics PASS
[ ] added/lost/retained computation PASS
[ ] threshold policy data-driven
[ ] change classification implemented
[ ] confidence rule enforced
[ ] no blocked/defective/conflict state used
[ ] derived provenance 100%
[ ] factType=derived 100%
[ ] confidence never exceeds source confidence
[ ] metric consistency checks PASS
[ ] visual QA report generated
[ ] tests/typecheck/lint/build PASS
[ ] performance report generated
[ ] source KG unchanged
```

---

# 22. 최종 보고 형식

```text
Project Alexandria — WO-K2 Temporal Change Engine v0.1 Work Report

1. Status
PASS / PARTIAL / BLOCKED

2. Input Baseline
SpatialStates:
Eligible:
Blocked:
Temporal-conflict excluded:
Geometry-defect excluded:
Polities processed:

3. Temporal Ordering
Ordered polity sets:
Ambiguous:
Duplicate-time cases:
Blocked orderings:

4. Temporal Pairs
Total pairs:
Non-contiguous pairs:
Skipped:
Failed:

5. Geometry Metrics
Processed:
Intersection failures:
Difference failures:
Metric consistency violations:

6. Threshold Analysis
Absolute threshold:
Relative threshold:
Selection evidence:
Sensitivity:

7. Change Classification
APPEARANCE:
DISAPPEARANCE / OBSERVATION_END:
EXPANSION:
CONTRACTION:
MIXED_CHANGE:
STABLE:

8. Derived Knowledge
TemporalChange facts:
NEXT_SPATIAL_STATE edges:
HAS_TEMPORAL_CHANGE edges:
factType=derived:
Provenance coverage:

9. Confidence
Min:
Median:
P95:
Violations:
Warnings:

10. QA / Visual Review
Samples:
Stable:
Expansion:
Contraction:
Mixed:
Non-contiguous:
Repaired-input case:

11. Validation
Invariant violations:
Blocked-state leakage:
Conflict leakage:
Defective-geometry leakage:
Provenance missing:
Confidence violations:

12. Performance
Pairs/sec:
Runtime:
Peak memory:
Output size:

13. Tests
Unit:
Integration:
Typecheck:
Lint:
Build:

14. Remaining Risks

15. Recommendation
READY / CONDITIONALLY_READY / NOT_READY
for WO-K3 Historical Event Layer
```

---

# 23. OMP 실행용 PROMPT

## PROMPT START

You are the lead engineer for History Atlas / Project Alexandria.

Post-QA Knowledge Graph v0.1 is complete and has status:

**READY_FOR_TEMPORAL_CHANGE_ENGINE**

Your task is:

> **WO-K2 — Temporal Change Engine v0.1**

This is the first History Atlas engine that creates derived knowledge from its own spatial-temporal data.

Use Post-QA KG v0.1 as the authoritative source.

Hard input gate:

```text
derivationAllowed == true
AND temporalStatus != CONFLICT
AND geometryStatus != CONFIRMED_TOPOLOGY_DEFECT
```

Fail closed.

For each polity:
1. retrieve eligible SpatialStates
2. sort chronologically
3. generate adjacent eligible state pairs
4. compare geometry
5. compute:
   - area before/after
   - intersection/retained area
   - added area
   - lost area
   - net area change
   - relative change
   - overlap ratio
   - centroid shift
   - Hausdorff distance where feasible
6. classify:
   - APPEARANCE
   - EXPANSION
   - CONTRACTION
   - MIXED_CHANGE
   - STABLE
   - DISAPPEARANCE only when source semantics support it; otherwise OBSERVATION_END
7. calculate derived confidence
8. generate derived provenance

Do not infer historical causes.

Do not claim war, conquest, treaty, independence, collapse, or any event caused a change.

`NEXT_SPATIAL_STATE` means only:
> next eligible observed spatial state in chronological order

It does not assert political continuity.

All generated knowledge must have:

```text
factType = derived
derivationMethod = temporal_geometry_comparison_v0.1
derivedFrom = [fromStateId, toStateId]
```

Derived confidence must never exceed the minimum source confidence.

Do not use arbitrary thresholds.
First analyze pair metric distributions and document the basis for:
- absolute area threshold
- relative area threshold

Use configuration rather than hard-coded unexplained constants.

Persist metrics and change facts in a separate temporal-change dataset.
Preserve the Post-QA source KG unchanged.

Generate a visual QA report with representative:
- stable
- expansion
- contraction
- mixed
- non-contiguous
- repaired-input
cases.

Run complete validation and tests.

Stop after WO-K2 Temporal Change Engine v0.1.

Do not begin:
- Event Layer
- Relationship Layer
- Pattern Engine
- causal inference
- Wisdom/LLM layer

Finally report readiness for:

> **WO-K3 — Historical Event Layer**

Use the exact report structure defined in this work order.

## PROMPT END
