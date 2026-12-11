# Project Alexandria / History Atlas

## OMP 상세 작업지시서

### 327 Polygon Defects Root Cause Analysis & Repair Plan v0.1

## 0. 목적

Source QA Remediation v0.1에서 `CONFIRMED_TOPOLOGY_DEFECT`로 판정된 327개 polygon의 실제 결함 유형과 원인을 분석하고, 안전한 수정 방안을 설계한다.

이번 작업의 목표는 실제 production polygon을 즉시 수정하는 것이 아니다.

핵심 목표:

1. 327개 defect를 유형별로 분류
2. raw source 자체 문제인지, prepare-data / transformation pipeline에서 생성된 문제인지 판별
3. 반복 pattern/cluster 확인
4. 유형별 repair 방법 평가
5. safe auto-repair / semi-auto / manual / pipeline-fix / quarantine로 분리
6. repair 전후 검증 기준 정의
7. 실제 repair 실행 전에 승인 가능한 Repair Plan 작성

이번 작업에서 원본 polygon은 파괴적으로 수정하지 않는다.

---

## 1. 절대 원칙

### 1.1 Root Cause Before Repair

반드시 다음 순서를 지킨다.

```text
Defect detection
→ Classification
→ Root cause
→ Repair candidate
→ Validation criteria
→ Repair Plan
```

`MakeValid`, `buffer(0)`, ring cleanup 등을 무조건 실행하지 않는다.

### 1.2 Raw Source vs Pipeline 구분

가장 중요한 분기:

```text
Case A
raw historical polygon itself invalid
→ source-level repair candidate

Case B
raw source valid
but transformed/generated polygon invalid
→ fix prepare-data pipeline
→ regenerate affected slices
```

Case B면 327개를 하나씩 고치는 것보다 pipeline correction이 우선이다.

### 1.3 원본 source untouched

직접 수정 금지:

- `data/world_*.geojson`
- raw source files
- upstream archival source
- current production polygon assets

대신 diagnostics / candidate / report artifact만 생성한다.

### 1.4 Topology validity ≠ Historical correctness

수정 후보는 다음을 반드시 비교한다.

- topology validity
- area difference
- part-count difference
- centroid shift
- bbox shift
- visual shape
- component/island preservation

---

# Gate P1 — Defect Inventory Freeze

327개 전부 inventory를 만든다.

최소 필드:

```text
feature_id
source_file
year/time_slice
entity_id if available
NAME
geometry_type
part_count
vertex_count
bbox
centroid
area
topology_reason
topology_location if available
qa_status
```

권장 출력:
`data/validation/polygon-defects/defect-inventory.json`

현재 327건이 정확히 재현되는지 확인한다.

---

# Gate P2 — Exact Defect Classification

다음 유형으로 가능한 한 정밀 분류한다.

```text
SELF_INTERSECTION
RING_SELF_INTERSECTION
SELF_TOUCH
CROSSING_SEGMENTS
DUPLICATE_VERTEX_DEGENERACY
DEGENERATE_RING
TOO_FEW_DISTINCT_POINTS
INVALID_HOLE_SHELL_RELATION
NESTED_SHELL
OVERLAPPING_MULTIPOLYGON_PARTS
ORIENTATION_ONLY
TRIANGLE_ARTIFACT_SUSPECTED
TRANSFORMATION_ARTIFACT_SUSPECTED
OTHER
UNKNOWN
```

가능하면 exact reason 및 defect coordinate를 저장한다.

예:

```json
{
  "defect_type": "SELF_INTERSECTION",
  "reason": "Ring Self-intersection",
  "location": [0, 0],
  "classification_confidence": 0.98
}
```

---

# Gate P3 — Pattern / Cluster Analysis

327개를 개별 사건으로만 보지 말고 반복 원인을 찾는다.

클러스터 기준:

- 동일 time slice
- 동일 polity/entity
- 동일 defect reason
- 동일 geometry type
- 유사한 vertex pattern
- 유사한 spatial pattern
- 동일 raw source lineage
- 동일 transformation step 흔적

반드시 다음 형태로 보고:

```text
Cluster ID
Count
Representative cases
Pattern
Likely shared cause
```

한두 개 upstream 원인이 수십~수백 건을 설명하는지 확인한다.

---

# Gate P4 — Raw vs Current Comparison

가능한 경우 affected feature의 upstream/raw geometry와 current geometry를 비교한다.

검사:

```text
Raw geometry valid?
Current geometry valid?
Vertex count changed?
Coordinate order changed?
Parts merged/split?
Ring orientation changed?
Simplification applied?
Clipping applied?
Dissolve/union applied?
Projection/reprojection applied?
Precision reduction applied?
```

분류:

```text
RAW_SOURCE_DEFECT
PIPELINE_INTRODUCED_DEFECT
PIPELINE_AMPLIFIED_DEFECT
SOURCE_AND_PIPELINE_UNCLEAR
NO_RAW_COMPARISON_AVAILABLE
```

기존 History Atlas에서 관찰된 triangle artifact와 관련되는지 명시적으로 조사한다.

---

# Gate P5 — Pipeline Root Cause Audit

실제 repository를 조사해 polygon preparation pipeline을 추적한다.

예상 가능한 단계:

```text
raw import
→ normalize
→ projection/reprojection
→ simplification
→ clipping
→ union/dissolve
→ ring conversion
→ MultiPolygon assembly
→ serialization
→ GeoJSON output
```

단, 실제 repo에 존재하는 단계만 사용한다.

대표 defect 10~20건을 대상으로 stage-by-stage validity를 검사하여 invalid가 처음 발생하는 지점을 찾는다.

보고:

```text
Defect first appears at:
- raw import
- after simplify
- after union
- after ring reconstruction
...
```

---

# Gate P6 — Representative Visual Review Pack

327개 전체 이미지를 만들 필요는 없다.

각 defect cluster에서 대표 3~10건을 선택한다.

최소 포함:

- largest area defects
- smallest area defects
- strongest crossings
- suspected triangle artifacts
- recurring cluster examples
- MultiPolygon anomalies

가능하면 각 case마다:

```text
A. current polygon
B. defect location highlighted
C. repair candidate overlay
```

repair candidate가 없으면 A+B만 제공한다.

권장 위치:
`data/validation/polygon-defects/visual-review/`

HTML report도 허용.

---

# Gate P7 — Repair Candidate Evaluation

유형별로 적절한 repair 후보를 평가한다.

가능한 candidate:

```text
GEOS MakeValid
ring re-noding
duplicate vertex cleanup
ring reconstruction
polygonize
split-at-intersections
remove zero-length segments
MultiPolygon part cleanup
```

`buffer(0)`는 fallback 비교용으로만 사용하고 기본 방법으로 쓰지 않는다.

각 candidate에 대해 측정:

```text
topology_valid_after
area_before
area_after
area_delta_pct
part_count_before
part_count_after
centroid_shift
bbox_change
vertex_count_change
```

분류:

```text
SAFE_AUTO_REPAIR_CANDIDATE
SEMI_AUTOMATIC_REPAIR
MANUAL_REVIEW_REQUIRED
UPSTREAM_PIPELINE_FIX_REQUIRED
DO_NOT_REPAIR_AUTOMATICALLY
```

---

# Gate P8 — Repair Acceptance Thresholds

자동 repair 허용 기준을 제안한다.

최소 원칙:

```text
topology valid after repair = required
area delta small
centroid shift negligible
bbox change negligible
no unexplained component loss
no unexpected part-count explosion
historical visual shape preserved
```

threshold 숫자는 임의로 정하지 말고 실제 327개 repair metric의 분포를 보고 제안한다.

---

# Gate P9 — Historical Shape Preservation Check

대표 repair candidate에 대해 다음을 확인:

- major protrusion/indentation 변화 없음
- island/fragment 누락 없음
- narrow corridor 유실 없음
- neighboring polity와 비정상 overlap/gap 생성 여부
- 전체 shape가 source와 시각적으로 유지되는지

목적은 새 역사적 사실을 판정하는 것이 아니라, repair가 기존 source 형상을 훼손하지 않는지 확인하는 것이다.

---

# Gate P10 — Repair Strategy by Root Cause

각 defect를 다음 전략 중 하나로 배정한다.

```text
STRATEGY_A_PIPELINE_FIX_AND_REGENERATE
STRATEGY_B_SAFE_AUTOMATIC_REPAIR
STRATEGY_C_SEMI_AUTOMATIC_PLUS_REVIEW
STRATEGY_D_MANUAL_SOURCE_REPAIR
STRATEGY_E_KEEP_QUARANTINED
```

예:

```text
pipeline-introduced triangle artifact
→ STRATEGY_A

simple crossing + negligible MakeValid delta
→ STRATEGY_B

complex MultiPolygon reconstruction
→ STRATEGY_C

raw source historically unclear
→ STRATEGY_D or E
```

---

# Gate P11 — Repair Plan, NOT Repair Execution

이번 작업의 최종 산출물은 수정된 production polygon이 아니라 Repair Plan이다.

반드시 요약:

```text
327 total

By defect type:
...

By root cause:
...

By repair strategy:
A:
B:
C:
D:
E:

Estimated number fixable by one pipeline correction:
...

Estimated safe auto-repair candidates:
...

Manual review required:
...

Remain quarantined:
...
```

---

# 13. Derivation Quarantine 유지

작업 종료 시점까지 327건은 계속:

```text
display_allowed = true   (현재 UI 정책에 따라)
derivation_allowed = false
reason = CONFIRMED_TOPOLOGY_DEFECT
```

이번 작업은 quarantine 해제 작업이 아니다.

---

# 14. 권장 산출물

```text
data/validation/polygon-defects/
├── defect-inventory.json
├── defect-classification.json
├── defect-clusters.json
├── raw-vs-current-analysis.json
├── pipeline-root-cause.json
├── repair-candidates.json
├── repair-metrics.json
├── repair-strategy.json
├── manual-review-queue.json
└── stats.json

data/validation/polygon-defects/visual-review/
└── representative cases

docs/
├── POLYGON_DEFECT_ROOT_CAUSE_ANALYSIS_V0_1.md
└── POLYGON_REPAIR_PLAN_V0_1.md
```

---

# 15. Scope Exclusions

하지 말 것:

- production polygon overwrite
- bulk MakeValid apply
- bulk buffer(0)
- automatic quarantine release
- KG rebuild
- Temporal Change Engine
- Derived Knowledge generation
- Wikidata/Wikipedia remediation
- unrelated refactor
- speculative historical boundary correction

---

# 16. Acceptance Criteria

```text
[ ] 327 defects inventory complete
[ ] exact defect types classified
[ ] major clusters identified
[ ] raw-vs-current comparison performed where possible
[ ] pipeline stage where defects originate investigated
[ ] triangle artifact relationship explicitly assessed
[ ] representative visual review pack generated
[ ] repair candidates evaluated quantitatively
[ ] area/centroid/bbox/part-count deltas measured
[ ] safe-auto vs manual vs pipeline-fix separated
[ ] repair acceptance criteria proposed
[ ] no production source overwritten
[ ] all 327 remain derivation-quarantined
[ ] docs and final repair plan produced
[ ] tests/build/regression unaffected
```

---

# 17. 최종 보고 형식

```text
Project Alexandria — 327 Polygon Defects Root Cause Analysis & Repair Plan v0.1

1. Status
PASS / PARTIAL / BLOCKED

2. Defect Inventory
Total:
Reproduced:

3. Defect Classification
SELF_INTERSECTION:
SELF_TOUCH:
CROSSING_SEGMENTS:
DEGENERATE:
MULTIPOLYGON:
TRIANGLE_ARTIFACT:
OTHER:
UNKNOWN:

4. Root Cause
RAW_SOURCE_DEFECT:
PIPELINE_INTRODUCED:
PIPELINE_AMPLIFIED:
UNCLEAR:
NO_RAW_COMPARISON:

5. Major Clusters
Cluster:
Count:
Pattern:
Likely cause:

6. Pipeline Analysis
Defect first introduced at:
Evidence:

7. Repair Candidate Results
SAFE_AUTO_REPAIR:
SEMI_AUTOMATIC:
PIPELINE_FIX:
MANUAL_REVIEW:
KEEP_QUARANTINED:

8. Repair Impact Metrics
Area delta:
Centroid shift:
BBox change:
Part-count change:

9. Triangle Artifact Assessment

10. Visual Review Pack

11. Proposed Repair Strategy

12. Files Created/Changed

13. Tests

14. Remaining Risks

15. Recommendation
Proceed / Do Not Proceed with Repair Execution
```

---

# 18. OMP 실행 PROMPT

## PROMPT START

You are the lead engineer for History Atlas / Project Alexandria.

Source QA Remediation v0.1 identified exactly **327 CONFIRMED_TOPOLOGY_DEFECT polygon features**.

These are no longer heuristic warnings. They were confirmed using stronger topology validation.

Your task is:

> **327 Polygon Defects Root Cause Analysis & Repair Plan v0.1**

Do NOT repair production polygons yet.
Do NOT overwrite raw GeoJSON.
Do NOT rebuild the KG.
Do NOT generate Derived Knowledge.

The goal is to determine what the 327 defects actually are, why they exist, where they were introduced, and how they should be safely repaired later.

Mandatory principles:

1. Root cause before repair.
2. Distinguish raw-source defects from pipeline-introduced defects.
3. Preserve all current production data.
4. Keep all 327 features derivation-quarantined.
5. Mathematical validity alone is not enough; shape preservation must also be checked.
6. Avoid bulk `buffer(0)`.
7. Treat `MakeValid` and similar operations as repair candidates, not automatic truth.
8. If one upstream pipeline bug explains many defects, prefer fixing the pipeline and regenerating affected data rather than patching hundreds of outputs.

Execute Gates P1–P11 exactly as described in this work order.

Required outputs:

- exact defect inventory
- defect classification
- cluster analysis
- raw-vs-current comparison
- pipeline root-cause analysis
- representative visual review pack
- repair candidate metrics
- repair strategy
- manual review queue
- documentation

Final report format:

```text
Project Alexandria — 327 Polygon Defects Root Cause Analysis & Repair Plan v0.1

1. Status
PASS / PARTIAL / BLOCKED

2. Defect Inventory
Total:
Reproduced:

3. Defect Classification

4. Root Cause

5. Major Clusters

6. Pipeline Analysis

7. Repair Candidate Results

8. Repair Impact Metrics

9. Triangle Artifact Assessment

10. Visual Review Pack

11. Proposed Repair Strategy

12. Files Created/Changed

13. Tests

14. Remaining Risks

15. Recommendation
Proceed / Do Not Proceed with Repair Execution
```

Stop after the analysis and Repair Plan.

Wait for explicit approval before modifying production polygon data.

## PROMPT END
