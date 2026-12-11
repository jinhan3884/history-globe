# Project Alexandria / History Atlas
## OMP 상세 작업지시서 — Source QA Remediation v0.1

### 0. 현재 Baseline
Source Data Validation & Quality Gate v0.1은 PASS했다.

- Polygon: 53 slices, 15,998 features
- Entity Registry: 3,004 entities
- Wikidata mapping: confirmed 428 / probable 898 / ambiguous 618 / unmatched 1,060
- Wikidata knowledge: 1,326
- Wikipedia summaries: 1,159
- Polygon: VALID 12,896 / WARNING 3,102 / INVALID 0
- possible_self_intersection: 3,096 / sliver_area: 4 / geometry_op_failed: 2
- Temporal: PASS 2,884 / CONFLICT 120
- Cross-source: VALIDATED 903 / PROBABLE 423 / UNKNOWN 1,678
- Derivation eligibility: Allowed 187 / Allowed-with-warning 857 / Blocked 1,960
- Manual review queue: 4,371
- Existing KG: 14,957 nodes / 35,433 edges, validation PASS

기존 KG는 **PRE-QA / PROVISIONAL KG v0.1**로 보존한다. 이번 작업에서 KG를 재구축하거나 확장하지 않는다.

### 1. 목표
1. QA false-positive warning과 실제 source defect를 구분한다.
2. 120 temporal conflicts를 전수 분류한다.
3. entity resolution을 보수적으로 개선한다.
4. Wikipedia missing은 entity resolution 개선 결과에 따라 후속 처리한다.
5. validator 자체의 정확도를 sampling으로 확인한다.
6. blocked/uncertain source가 Derived Knowledge에 들어가지 않도록 gate를 강화한다.
7. QA 전체를 재실행하여 BEFORE/AFTER baseline을 만든다.
8. KG 재개 readiness만 판정하고 자동 재개하지 않는다.

**목표는 100% Wikidata 매칭이나 역사적 절대진실 판정이 아니다. 정확도 > coverage이다.**

### 2. 절대 원칙
- `data/world_*.geojson`, raw Wikidata/Wikipedia cache, 원본 Entity Registry를 자동 overwrite하지 않는다.
- geometry 자동 repair 금지.
- ambiguous/unmatched를 coverage 향상을 위해 강제 확정하지 않는다.
- Wikidata를 절대적 정답으로 취급하지 않는다.
- Wikipedia prose에서 새 graph fact를 추출하지 않는다.
- 기존 KG code/artifacts는 삭제하지 않는다.
- Derived Knowledge는 이번 작업에서 생성하지 않는다.

## Gate R1 — Baseline Freeze
현재 validation artifacts와 통계를 재현 가능하게 보존한다. BEFORE baseline을 별도 snapshot 또는 명확한 versioned artifact로 남긴다.

## Gate R2 — Polygon Warning Triage
현재 3,096 possible_self_intersection은 `union vertex-delta` heuristic 경고이므로 전수 수동검토하지 않는다.

현재 stack에서 사용할 수 있는 신뢰도 높은 topology validity 검사로 재분류한다:
- FALSE_POSITIVE_HEURISTIC
- BENIGN_GEOMETRY_QUIRK
- CONFIRMED_TOPOLOGY_DEFECT
- NEEDS_MANUAL_REVIEW
- VALIDATOR_FAILURE

검사 가능한 경우:
- self/ring intersection
- ring closure
- duplicate consecutive vertices
- degenerate ring
- too few distinct points
- nested shell/hole
- topology validity

반드시:
- sliver_area 4건 전부 조사
- geometry_op_failed 2건 전부 조사
- self-intersection random 100
- suspicion 상위 50
을 manual/visual review sample로 만든다.

원본 polygon은 수정하지 않는다.

## Gate R3 — Temporal Conflict 120건 전수 Triage
각 건에 다음을 기록:
- entity_id/name/QID
- polygon earliest/latest year
- Wikidata inception/dissolution
- 차이
- mapping status

분류:
- A_MAPPING_ERROR
- B_WIKIDATA_DATE_LIMITATION
- C_HISTORICAL_DEFINITION_DIFFERENCE
- D_DATASET_TIME_SEMANTICS
- E_POLYGON_SOURCE_ERROR_SUSPECTED
- F_UNRESOLVED

Wikidata 날짜와 다르다는 이유만으로 polygon을 수정하지 않는다. unresolved는 derivation blocked 상태로 유지한다.

## Gate R4 — Entity Resolution Remediation
### R4.1 기존 mapping 정확도 우선 확인
coverage 확대 전에 false positive를 검사한다.
- confirmed random 100
- probable random 100
- critical/high-importance 100

검토 evidence:
name/aliases + entity type + historical period + geographic context(있을 때) + description + lifespan + Wikipedia sitelink/title.

### R4.2 Ambiguous 618
후보가 있으면 후보별 evidence를 구조화한다. 충분한 근거가 있을 때만 AMBIGUOUS→PROBABLE/CONFIRMED override candidate를 만든다.

### R4.3 Unmatched 1,060
normalized/historical names, aliases, period, type, 실제 존재하는 geographic evidence를 이용해 보수적으로 후보를 찾는다.
결과:
- RESOLVED_CONFIRMED
- RESOLVED_PROBABLE
- AMBIGUOUS
- REMAIN_UNMATCHED

fuzzy name score만으로 확정 금지.

### R4.4 Override
원본 registry를 직접 덮지 말고 `data/validation/remediation/entity-resolution-overrides.json` 같은 explicit override artifact를 사용한다.
old/new status, old/new QID, evidence, method, reviewer status, timestamp를 남긴다.

## Gate R5 — Wikipedia Remediation
1,845 missing을 독립적으로 brute-force하지 않는다.
Entity Resolution 개선으로 새 QID/sitelink가 확보된 entity를 우선한다.
가능한 경우 canonical page, redirect, language, disambiguation suspicion, summary availability를 검증한다.
Wikipedia는 narrative/context source로 유지한다.

## Gate R6 — Name/Label Divergence
heuristic divergence를 다음으로 분류:
- NORMAL_ALIAS
- LANGUAGE_VARIANT
- HISTORICAL_NAME_VARIANT
- ABBREVIATION
- POSSIBLE_WRONG_ENTITY
- UNKNOWN

문자열 similarity만으로 entity를 확정/거부하지 않는다.

## Gate R7 — Sampling QA
기존 random/critical/flagged sample을 활용한다.
실제 review evidence가 있는 범위에서:
- confirmed false-positive rate
- probable false-positive rate
- geometry-warning false-positive rate
- flag precision
을 보고한다.

사람이 확인하지 않은 것을 `manual validated`라고 표시하지 않는다.

## Gate R8 — Derivation Gate Hardening
기본 정책:
- VALIDATED → allowed
- PROBABLE → allowed_with_warning
- AMBIGUOUS → blocked
- CONFLICT → blocked
- INVALID → blocked
- UNMATCHED → external-source derivation blocked
- UNKNOWN → blocked unless explicitly supported

테스트:
- blocked source에서 derived fact 생성 불가
- override 후 eligibility 재계산
- source status 변경에 따른 downstream invalidation 가능
- derived confidence ≤ 필요한 source들의 minimum confidence

이번 단계에서 실제 derived fact는 생성하지 않는다.

## Gate R9 — Full QA Re-run
remediation/override 적용 후 Source QA 전체 재실행.

반드시 BEFORE/AFTER 비교:
- Confirmed / Probable / Ambiguous / Unmatched
- Geometry warnings / false positives / confirmed defects
- Temporal conflicts resolved/unresolved
- Wikipedia available/missing
- Allowed / Allowed-with-warning / Blocked

숫자를 좋게 보이게 만드는 것이 목표가 아니다.

## Gate R10 — KG Resume Readiness
KG는 재빌드하지 않는다. 다음 중 하나만 판정:
- READY
- CONDITIONALLY_READY
- NOT_READY

READY 최소조건:
- confirmed/probable sample에서 심각한 systematic mapping error 없음
- 실제 invalid geometry는 derivation 차단
- temporal 120건 전수 triage 완료
- unresolved conflict 모두 blocked
- QA gate downstream 강제
- provenance 유지
- tests/build/regression PASS

다음 작업은 별도 승인 후 **Post-QA KG v0.1 rebuild**이다.

### 권장 산출물
```text
data/validation/remediation/
  geometry-triage.json
  geometry-manual-sample.json
  temporal-conflict-review.json
  entity-resolution-overrides.json
  entity-resolution-review.json
  wikipedia-review.json
  name-divergence-review.json
  sampling-review.json
  remediation-stats.json

docs/
  SOURCE_QA_REMEDIATION_V0_1.md
  SOURCE_QA_REMEDIATION_REPORT.md
```

### 범위 밖
- KG rebuild/expansion
- NEXT_SPATIAL_STATE
- Temporal Change Engine
- expansion/contraction derived facts
- Event/Relationship Layer
- Neo4j/PostGIS
- RAG/LLM reasoning
- automatic polygon repair
- destructive source overwrite
- Wikipedia prose fact extraction
- forced 100% entity matching

### Acceptance Criteria
- [ ] baseline frozen
- [ ] 3,096 self-intersection warnings stronger validation으로 triage
- [ ] sliver 4 + geometry_op_failed 2 조사
- [ ] temporal conflict 120 전수 분류
- [ ] confirmed/probable/critical mapping samples 검토
- [ ] ambiguous 후보 재평가
- [ ] unmatched 보수적 remediation 수행
- [ ] explicit override artifact 생성
- [ ] Wikipedia remediation이 entity resolution 결과를 따름
- [ ] name/label divergence triage
- [ ] derivation gate tests PASS
- [ ] full Source QA 재실행 PASS
- [ ] BEFORE/AFTER 통계 생성
- [ ] raw source untouched
- [ ] globe/Knowledge Panel regression PASS
- [ ] typecheck/build/lint/tests PASS
- [ ] KG Resume Readiness 보고

## OMP 실행 PROMPT

You are the lead engineer for History Atlas / Project Alexandria.

Source Data Validation & Quality Gate v0.1 has PASSed with the baseline documented above. The existing 14,957-node / 35,433-edge KG is PRE-QA / PROVISIONAL and must be preserved but NOT rebuilt or expanded in this task.

Execute **Source QA Remediation v0.1** gate-by-gate (R1–R10).

Your priorities are:
1. distinguish real geometry defects from the 3,096 heuristic self-intersection warnings;
2. triage all 120 temporal conflicts without assuming Wikidata is always correct;
3. validate existing confirmed/probable mappings before trying to increase coverage;
4. conservatively improve ambiguous/unmatched entity resolution without forced matching;
5. let Wikipedia remediation follow entity-resolution improvements rather than brute-forcing 1,845 missing pages;
6. evaluate validator quality with real sampling evidence;
7. harden derivation eligibility so ambiguous/conflicting/invalid/unresolved sources cannot enter Derived Knowledge;
8. re-run the complete Source QA and report BEFORE/AFTER results;
9. determine KG resume readiness only.

Never auto-repair or destructively overwrite raw source data. Use explicit remediation/override artifacts. Accuracy is more important than coverage. Do not create Derived Knowledge. Do not resume the KG automatically.

Final report format:

```text
Project Alexandria — Source QA Remediation v0.1 Work Report

1. Status
PASS / PARTIAL / BLOCKED

2. Baseline

3. Geometry Remediation
Heuristic warnings:
False positives:
Benign quirks:
Confirmed defects:
Manual review pending:

4. Temporal Conflict Review
Total: 120
Mapping error:
Wikidata limitation:
Historical definition difference:
Dataset time semantics:
Polygon source suspected:
Unresolved:

5. Entity Resolution
                    BEFORE    AFTER
Confirmed:
Probable:
Ambiguous:
Unmatched:

6. Wikipedia
Available before:
Available after:
Missing:
Issues:

7. Sampling QA
Confirmed false-positive:
Probable false-positive:
Geometry-warning false-positive:
Manual review pending:

8. Derivation Eligibility
                    BEFORE    AFTER
Allowed:
Allowed with warning:
Blocked:

9. Files Changed

10. Tests
Unit:
Integration:
Build:
Regression:

11. Remaining Risks

12. KG Resume Readiness
READY / CONDITIONALLY_READY / NOT_READY

13. Recommended Next Action
```

Stop after this report and wait for explicit approval before any KG rebuild or Derived Knowledge work.
