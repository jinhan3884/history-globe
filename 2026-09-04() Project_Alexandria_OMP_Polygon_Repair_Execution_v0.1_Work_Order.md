# Project Alexandria / History Atlas
## OMP 상세 작업지시서
### Polygon Repair Execution v0.1

## 0. 작업 목적

327 Polygon Defects RCA는 완료되었다. 이번 작업은 RCA를 반복하지 않고, 승인된 repair strategy 중 **A → B → C**를 실제로 실행하여 안전하게 production polygon을 수정하는 단계다.

현재 기준:
- Total defects: 327
- SELF_TOUCH: 326
- CROSSING_SEGMENTS: 1
- Repair Strategy:
  - A = 20 — pipeline fix + regenerate
  - B = 78 — safe automatic repair
  - C = 75 — semi-automatic repair + review gate
  - D = 0
  - E = 154 — unnamed / unresolved, quarantine 유지
- 현재 327건 모두 `derivation-quarantined`

목표:
1. Strategy A의 upstream/pipeline 원인을 먼저 수정하고 재생성
2. Strategy B의 안전 repair를 적용
3. Strategy C는 repair candidate를 생성하고 엄격한 acceptance gate를 통과한 것만 반영
4. 각 단계 후 Source QA를 재실행
5. 실제로 정상화된 feature만 derivation quarantine 해제
6. Strategy E 154건은 그대로 quarantine 유지
7. 모든 변경은 rollback 가능하고 provenance가 남도록 한다

---

# 1. 절대 원칙

## 1.1 실행 순서 고정

```text
A: Pipeline Fix
      ↓
Regenerate
      ↓
QA
      ↓
B: Safe Auto Repair
      ↓
QA
      ↓
C: Semi-auto Candidate
      ↓
Review / Acceptance Gate
      ↓
Apply accepted only
      ↓
Final QA
```

B/C를 A보다 먼저 production에 적용하지 않는다.

## 1.2 정상화 확인 전 quarantine 해제 금지

repair를 실행했다는 이유만으로 quarantine을 해제하지 않는다.

반드시:

```text
repair applied
→ exact topology validation PASS
→ preservation metrics PASS
→ Source QA PASS
→ derivation quarantine release
```

순서를 지킨다.

## 1.3 Strategy E 154건은 이번 작업에서 수정하지 않는다

```text
Strategy E = 154
display_allowed = true
derivation_allowed = false
```

유지.

## 1.4 destructive overwrite 전에 backup/snapshot

production polygon 수정 전:
- affected source/output 목록 기록
- baseline checksum 또는 equivalent snapshot
- rollback 가능한 backup/commit point 확보

---

# 2. Gate R0 — Baseline Freeze & Accounting

실행 직전 baseline을 고정한다.

반드시 확인:
```text
Total defect set = 327
A = 20
B = 78
C = 75
E = 154
A+B+C+E = 327
```

각 feature는 정확히 하나의 repair strategy만 가져야 한다.

출력:
`data/validation/polygon-repair/baseline.json`

기록:
- feature ID
- file/slice
- entity/name
- defect type
- strategy
- original geometry hash/checksum
- original area
- centroid
- bbox
- part count
- vertex count
- quarantine state

---

# 3. Gate R1 — Strategy A: Pipeline Fix

대상: 20건.

RCA에서 확인된 pipeline-introduced defects를 먼저 수정한다.

특히:
- trim/difference 단계
- `trimThinOverlaps` 관련 로직
- normalization 이후 geometry validity
- triangle/needle artifact 생성 가능성

을 점검한다.

원칙:
- 결과 GeoJSON 20건을 손으로 patch하지 않는다.
- upstream pipeline 원인을 수정한다.
- affected slices를 정상 pipeline으로 regenerate한다.
- 가능하면 전체 dataset에 동일 fix가 부작용을 만들지 않는지 검사한다.

### R1 validation

재생성 후:
```text
previous A defects remaining
new topology defects introduced
geometry count changes
area changes
part-count changes
unexpected missing features
unexpected overlaps/gaps
triangle artifacts
```

를 검사한다.

A 대상 중 정상화된 feature만 `A_REPAIRED_VALIDATED`.

실패:
`A_REPAIR_FAILED` 또는 `A_MANUAL_REVIEW`.

---

# 4. Gate R2 — QA After Strategy A

Strategy A 직후 전체 Source QA를 재실행한다.

반드시 BEFORE/AFTER 비교:

```text
confirmed topology defects
new defects
triangle artifacts
polygon feature count
temporal validation
cross-source validation
derivation eligibility
```

중요:
**새로운 defect가 발생하면 B 단계로 진행하지 말고 중단한다.**

Stop condition:
```text
new systematic topology defect > 0
unexpected feature loss
unexpected large geometry drift
build/regression failure
```

---

# 5. Gate R3 — Strategy B: Safe Automatic Repair

대상: 78건.

RCA에서 `SAFE_AUTO_REPAIR`로 승인된 대상만 사용한다.

허용된 repair method는 RCA 결과를 기준으로 한다.
임의로 새로운 aggressive method를 적용하지 않는다.

각 feature에 대해 repair 전후 측정:

```text
valid_before
valid_after
area_before
area_after
area_delta_pct
centroid_shift
bbox/shape shift
part_count_before
part_count_after
island/component loss
vertex_count change
```

### Metric 단위 개선

가능하면 경위도 degree만 사용하지 말고:

- area → geodesic/equal-area metric
- centroid shift → meters/km
- shape displacement → Hausdorff distance 또는 적절한 geodesic metric

을 함께 계산한다.

기존 RCA degree metrics도 regression 비교를 위해 보존 가능하다.

### B acceptance

최소 조건:
```text
valid_after = true
|area_delta| within approved threshold
centroid shift within threshold
shape/bbox displacement within threshold
island loss = 0
unexpected component loss = 0
part-count explosion = false
```

하나라도 실패하면 production 반영하지 않고 C/manual review 쪽으로 downgrade한다.

---

# 6. Gate R4 — QA After Strategy B

B 적용 후 전체 topology/Source QA 재실행.

보고:
```text
B attempted
B accepted
B rejected/downgraded
remaining confirmed defects
new defects introduced
```

B가 예상치 못한 systemic geometry change를 만들면 rollback 후 중단한다.

---

# 7. Gate R5 — Strategy C: Semi-Automatic Repair

대상: 75건 + B에서 downgrade된 대상이 있다면 해당 대상.

C는 자동으로 production에 일괄 반영하지 않는다.

먼저 repair candidate를 별도 생성한다.

각 candidate에 대해:
- original
- repaired candidate
- defect point
- overlay
- area delta
- centroid shift
- shape/Hausdorff displacement
- part count
- island/component preservation
- validity

를 review pack에 포함한다.

권장:
`data/validation/polygon-repair/visual-review/report.html`

---

# 8. Gate R6 — C Acceptance / Human Review Gate

C는 다음 상태를 가진다.

```text
C_ACCEPTED
C_REJECTED
C_NEEDS_REVIEW
C_KEEP_QUARANTINED
```

실제 human sign-off가 없는 경우 `human-reviewed`라고 기록하지 않는다.

기계적으로 모든 acceptance metric을 명백하게 통과하고 기존 정책이 허용하는 경우 별도 machine-accepted 상태를 사용할 수 있으나, human review와 혼동하지 않는다.

예:
```text
review_status = MACHINE_ACCEPTED
reviewer = machine
```

사용자가 명시적으로 human review를 요구한 case는 승인 전 production 반영 금지.

---

# 9. Gate R7 — Production Apply

A/B 및 승인된 C만 production dataset에 반영한다.

모든 변경에 provenance 기록:

```text
feature_id
original_hash
repaired_hash
repair_strategy
repair_method
repair_version
source_defect
metrics_before
metrics_after
validation_status
review_status
timestamp
```

권장:
`data/validation/polygon-repair/repair-ledger.json`

raw archival source를 덮어쓰지 않는다.

현재 production GeoJSON을 regenerate하는 방식이 가능하면 patch보다 regeneration을 우선한다.

---

# 10. Gate R8 — Quarantine Release

quarantine 해제는 feature별로 한다.

해제 조건:

```text
topology VALID
repair acceptance PASS
Source QA PASS
no component loss
provenance complete
```

해제된 feature:
```text
derivation_allowed = true
geometry_status = VALIDATED_AFTER_REPAIR
```

실패/미검토:
```text
derivation_allowed = false
```

Strategy E 154:
```text
KEEP_QUARANTINED
```

---

# 11. Gate R9 — Final Full Source QA

모든 repair 후 전체 Source QA를 처음부터 재실행한다.

반드시 BEFORE / AFTER 표를 만든다.

예:

```text
                              BEFORE     AFTER
Total features                15,998     ...
Confirmed topology defects       327     ...
Triangle artifacts                20     ...
Derivation-quarantined           327     ...
Released from quarantine           0     ...
Remaining quarantine             327     ...
```

또한:
- entity mapping
- temporal conflicts
- cross-source status
- derivation eligibility

가 geometry repair 때문에 의도치 않게 악화되지 않았는지 확인한다.

---

# 12. Gate R10 — Globe Regression

실제 History Globe에서 regression 확인.

최소:
- globe loads
- all time slices load
- repaired polygons render
- no missing polity caused by repair
- no new long triangle/needle artifacts
- no catastrophic polygon fill
- no unexpected holes/islands
- polygon click/knowledge panel unaffected

대표 repaired features는 repair 전/후 screenshot 또는 visual evidence를 남긴다.

---

# 13. Gate R11 — Rollback Test

repair가 production data를 변경하므로 rollback 가능성을 확인한다.

최소:
- baseline → repaired
- repaired → baseline recovery path
- regeneration reproducibility

를 문서화한다.

실제 destructive rollback을 production에 수행할 필요는 없으나, restore 절차가 실행 가능한지 확인한다.

---

# 14. Gate R12 — Final Decision

최종 상태:

```text
PASS
PARTIAL
ROLLBACK_REQUIRED
BLOCKED
```

PASS 조건:
- no newly introduced systematic topology defects
- A pipeline fix stable
- B accepted repairs pass metrics
- C only approved cases applied
- no island/component loss
- full Source QA PASS
- globe regression PASS
- provenance complete
- quarantine release correctly scoped
- E remains quarantined

---

# 15. 산출물

권장 구조:

```text
data/validation/polygon-repair/
├── baseline.json
├── strategy-a-results.json
├── strategy-b-results.json
├── strategy-c-candidates.json
├── strategy-c-review.json
├── repair-metrics.json
├── repair-ledger.json
├── quarantine-release.json
├── final-qa-comparison.json
└── stats.json

data/validation/polygon-repair/visual-review/
└── report.html

docs/
├── POLYGON_REPAIR_EXECUTION_V0_1.md
└── POLYGON_REPAIR_EXECUTION_REPORT_V0_1.md
```

---

# 16. 이번 작업에서 하지 말 것

- Strategy E 154 강제 수정
- fuzzy spatial matching으로 E를 억지 해제
- KG rebuild
- Derived Knowledge 생성
- Temporal Change Engine
- Event Layer
- Neo4j/PostGIS 도입
- Wikidata/Wikipedia 재수집
- unrelated refactor
- 역사적 국경 자체를 임의 재설계
- validation 실패 feature의 quarantine 해제

---

# 17. 최종 보고 형식

```text
Project Alexandria — Polygon Repair Execution v0.1 Work Report

1. Status
PASS / PARTIAL / ROLLBACK_REQUIRED / BLOCKED

2. Baseline
Total defects: 327
A: 20
B: 78
C: 75
E: 154

3. Strategy A — Pipeline Fix
Attempted:
Repaired:
Failed:
New defects introduced:
Slices regenerated:
Pipeline changes:

4. QA After A
Topology:
Feature count:
Triangle artifacts:
Regression:

5. Strategy B — Safe Automatic Repair
Attempted:
Accepted:
Rejected/Downgraded:
Area delta:
Centroid shift:
Shape displacement:
Component loss:

6. QA After B
Remaining defects:
New defects:

7. Strategy C — Semi-Automatic
Candidates:
Accepted:
Rejected:
Needs review:
Keep quarantined:

8. Production Apply
Features changed:
Files regenerated:
Raw source untouched:
Rollback available:

9. Quarantine
Released:
Remaining:
Strategy E remaining: 154

10. Final Source QA
                         BEFORE    AFTER
Confirmed defects:
Triangle artifacts:
Quarantined:
Derivation eligible:

11. Globe Regression
Render:
Time slices:
Artifacts:
Knowledge panel:

12. Files Changed

13. Tests
Unit:
Integration:
Typecheck:
Lint:
Build:
Browser regression:

14. Remaining Risks

15. Recommendation
READY / CONDITIONALLY_READY / NOT_READY for Post-QA KG v0.1 Rebuild
```

---

# 18. OMP 실행용 PROMPT

## PROMPT START

You are the lead engineer for History Atlas / Project Alexandria.

The 327 Polygon Defects Root Cause Analysis & Repair Plan v0.1 is complete and approved for repair execution.

Current strategy accounting is authoritative:

- A = 20 — pipeline fix + regenerate
- B = 78 — safe automatic repair
- C = 75 — semi-automatic repair
- E = 154 — keep quarantined
- Total = 327

Execute:

> **Polygon Repair Execution v0.1**

Follow the exact order:

```text
A → QA → B → QA → C candidates/review → approved apply → Final QA
```

Critical rules:

1. Fix Strategy A upstream before applying B/C.
2. Prefer regeneration over hand-patching generated GeoJSON.
3. Never release quarantine merely because a repair ran.
4. Release quarantine only after exact topology validation + preservation metrics + Source QA PASS.
5. Keep all Strategy E 154 features quarantined.
6. Do not force unresolved unnamed features into repair.
7. Preserve raw archival source and maintain rollback.
8. Record per-feature provenance in a repair ledger.
9. Detect component/island loss explicitly.
10. Where feasible, supplement degree-based metrics with geodesic area, metric centroid displacement, and shape/Hausdorff displacement.
11. If Strategy A introduces new systematic defects, STOP before B.
12. If Strategy B causes unexpected systemic drift, rollback and STOP.
13. C must not be silently labeled human-reviewed.
14. Do not rebuild the KG.
15. Do not generate Derived Knowledge.

Run the complete Source QA after each major repair phase and once again at the end.

The final decision must explicitly state whether the repaired source layer is:

- READY
- CONDITIONALLY_READY
- NOT_READY

for **Post-QA KG v0.1 Rebuild**.

Stop after Polygon Repair Execution and final QA.

Wait for explicit approval before starting KG rebuild or Derived Knowledge work.

## PROMPT END
