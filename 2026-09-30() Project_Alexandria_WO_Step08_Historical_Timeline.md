# PROJECT ALEXANDRIA
## WORK ORDER — STEP 08 HISTORICAL TIMELINE

---

## 0. 목적

Step 07에서 생성된 temporal normalization 결과를 이용하여,
각 entity별 historical facts를 시간축 순서로 재구성한 Historical Timeline dataset을 생성한다.

이번 단계의 목표는 entity별로 시간정보가 있는 fact를 그룹화하고 정렬하여
후속 temporal slicing 단계가 사용할 수 있는 timeline 구조를 만드는 것이다.

---

## 1. 현재 상태

완료된 단계:

- Step 03a Wikipedia collection: CLOSED
- Step 03b Wikidata collection: CLOSED
- Step 03c OHM collection: CLOSED
- Step 04 Raw Source Store: COMPLETE
- Step 05 Entity Resolution: COMPLETE
- Step 06 Source Normalization / Fact Extraction: COMPLETE
- Step 07 Temporal Normalization: COMPLETE

Step 07 주요 결과:

- Total facts: 178,934
- Deterministically normalized: 52,217
- Unresolved: 126,717
- Failures: 0
- Validation issues: 0

Step 07 산출물 예:

```text
data/normalized/temporal-normalization.json
data/normalized/temporal-unresolved.json
reports/wo-n7/execution-summary.md
```

실제 repository 경로와 파일명을 먼저 확인하고,
본 문서의 예시는 실제 구조와 다를 경우 repository를 우선한다.

---

## 2. 작업 범위

이번 Step 08에서는 다음만 수행한다.

1. Step 07 normalized temporal data 읽기
2. entity별 fact grouping
3. temporal ordering
4. point/range/open-ended temporal fact 구분
5. 동일 시점 또는 겹치는 기간의 fact 보존
6. provenance 보존
7. entity별 historical timeline 생성
8. validation 및 summary 작성

### 하지 말 것

- Step 06 파일 수정 금지
- Step 07 파일 수정 금지
- unresolved fact에 임의 날짜 부여 금지
- Local Qwen을 사용한 시간 추정 금지
- Step 09 temporal slicing 시작 금지
- 후속 interval package 생성 금지
- narrative 생성 금지

---

## 3. INPUT INSPECTION

실행 전에 Step 07 실제 schema를 조사한다.

최소 확인 항목:

- fact ID
- entity/subject ID
- predicate
- object/value
- source
- normalized start
- normalized end
- temporal precision
- certainty
- normalization method
- provenance
- qualifiers

필드명은 추측하지 않는다.

실제 `temporal-normalization.json`의 schema와
Step 07 script를 확인하여 정확한 입력 구조를 파악한다.

---

## 4. TIMELINE 기본 구조

각 entity에 대해 시간정보가 있는 fact를 모아서
시간순으로 정렬한다.

개념 예:

```json
{
  "entity_id": "ENTITY_001",
  "timeline": [
    {
      "fact_id": "F001",
      "start": "1066-01-01",
      "end": "1066-12-31",
      "precision": "year",
      "predicate": "founded",
      "value": "...",
      "source": "...",
      "provenance": {}
    },
    {
      "fact_id": "F002",
      "start": "1100-01-01",
      "end": "1135-12-31",
      "precision": "range",
      "predicate": "ruler",
      "value": "...",
      "source": "...",
      "provenance": {}
    }
  ]
}
```

단, 실제 schema는 기존 Project Alexandria 구조와 호환되게 설계한다.

---

## 5. TEMPORAL ORDERING RULES

기본 정렬 규칙:

1. `start` 오름차순
2. 같은 `start`인 경우 `end` 오름차순
3. 같은 기간이면 stable ordering 유지
4. 동일 시점의 여러 fact를 하나로 합치지 않는다
5. overlapping interval도 삭제하거나 강제로 병합하지 않는다

즉 Step 08의 목적은 timeline 구성이지
충돌 해결이나 역사적 진실 판정이 아니다.

---

## 6. TEMPORAL FACT TYPE

가능하면 각 temporal fact를 다음 유형 중 하나로 구분한다.

```text
POINT
RANGE
OPEN_START
OPEN_END
APPROXIMATE
```

예:

```text
1066-10-14
→ POINT

1066-1087
→ RANGE

before 1200
→ OPEN_START 또는 기존 Step 07 표현에 맞는 타입

after 1200
→ OPEN_END 또는 기존 Step 07 표현에 맞는 타입

c. 1250
→ APPROXIMATE
```

기존 Step 07에 이미 equivalent type 또는 precision field가 있으면
중복 schema를 만들지 말고 기존 정보를 사용한다.

---

## 7. UNRESOLVED DATA 처리

`temporal-unresolved.json`의 fact는
Step 08 timeline에 임의로 끼워 넣지 않는다.

원칙:

```text
normalized temporal fact
→ timeline 대상

unresolved temporal fact
→ 별도 보존
```

단, entity별 timeline metadata에 다음과 같은 count는 기록할 수 있다.

```text
normalized_fact_count
unresolved_fact_count
```

이 count는 coverage 파악용이며,
unresolved fact를 시간축에 배치했다는 의미가 아니다.

---

## 8. PROVENANCE 보존

각 timeline item은 원본 fact와 추적 가능해야 한다.

최소 유지:

- fact ID
- entity ID
- source
- source record reference
- original temporal expression/value
- normalized temporal value
- normalization method
- certainty
- qualifiers

기존 provenance 구조가 있다면 그대로 사용한다.

---

## 9. DUPLICATE 처리

중복처럼 보이는 fact를 자동 삭제하지 않는다.

다음과 같은 경우를 구분한다.

```text
same fact ID
→ 실제 중복 여부 확인

different fact IDs but same temporal value
→ 그대로 유지

different sources supporting same fact
→ provenance 차이를 유지
```

Step 08에서는 aggressive deduplication을 하지 않는다.

필요하면 duplicate candidate count만 별도 보고한다.

---

## 10. CONFLICT 처리

다음과 같은 temporal conflict가 있어도
Step 08에서 임의로 하나를 선택하지 않는다.

예:

```text
Source A: ruler = X, 1100-1120
Source B: ruler = Y, 1115-1130
```

처리 원칙:

```text
둘 다 timeline에 보존
conflict candidate 표시 가능
자동 winner 선택 금지
```

Step 08은 timeline construction 단계이며,
historical adjudication 단계가 아니다.

---

## 11. SCRIPT 구현

새 script를 작성한다.

권장 naming:

```text
scripts/history-pipeline/08_build_historical_timeline.py
```

단, repository의 기존 naming convention이 다르면
기존 규칙을 따른다.

스크립트 최소 기능:

- Step 07 normalized data load
- entity grouping
- temporal sorting
- unresolved count join
- provenance preservation
- validation
- output generation
- summary statistics
- deterministic repeatability

---

## 12. OUTPUT

기존 naming convention을 따른다.

최소 산출물:

1. Historical Timeline main dataset
2. Entity timeline summary
3. Validation report
4. Execution summary
5. 필요 시 conflict/duplicate candidate report

예시:

```text
data/normalized/historical-timeline.json
reports/wo-n8/execution-summary.md
reports/wo-n8/validation-report.md
```

실제 경로는 repository 구조에 맞춘다.

---

## 13. VALIDATION

최소 검증 항목:

- entity ID 누락 없음
- fact ID 추적 가능
- timeline item의 start/end 유효
- 정렬 순서 정상
- `start <= end`
- provenance 보존
- Step 07 normalized record count와 입력 집계 일치
- unresolved fact가 임의 배치되지 않았는지 확인
- 동일 입력 재실행 시 동일 결과
- Step 06/07 원본 파일 무변경 확인

---

## 14. SUMMARY METRICS

Execution summary에 최소 다음을 포함한다.

- total Step 07 records
- normalized temporal records
- unresolved temporal records
- entities with at least one normalized temporal fact
- entities with no normalized temporal fact
- total timeline items
- POINT count
- RANGE count
- OPEN_START count
- OPEN_END count
- APPROXIMATE count
- overlapping interval count
- duplicate candidate count
- conflict candidate count
- validation failures
- processing time

실제 schema상 계산 불가능한 항목은
억지로 만들지 말고 이유를 기록한다.

---

## 15. SAMPLE FIRST

Full run 전에 sample run을 수행한다.

샘플은 가능한 한 다음을 포함한다.

- single point fact
- year-level fact
- range fact
- approximate fact
- same-date multiple facts
- overlapping facts
- entity with normalized + unresolved facts
- entity with only unresolved facts

샘플 결과를 확인한 후 full run으로 진행한다.

---

## 16. FULL EXECUTION ORDER

다음 순서로 수행한다.

1. Repository 구조 확인
2. Step 07 schema 확인
3. Step 08 output schema 결정
4. `08_build_historical_timeline.py` 구현
5. Unit test
6. Sample run
7. Sample validation
8. Full run
9. Full validation
10. Execution summary 작성
11. PLAN.md / DAILY_LOG.md / DECISION_LOG.md는 기존 프로젝트 규칙에 따라 필요한 경우에만 업데이트
12. Step 08 완료 보고

---

## 17. LOCAL QWEN 사용 금지

Step 08에서는 Local Qwen3-8B를 기본적으로 사용하지 않는다.

이 단계는 이미 정규화된 temporal data를
grouping, sorting, preserving 하는 deterministic 작업이다.

따라서:

```text
OMP + primary external model
→ 코드 작성 및 실행 감독

Python
→ 실제 batch processing

Local Qwen
→ 사용하지 않음
```

Step 08에서 새로운 날짜를 추론하거나
unresolved temporal fact를 보정하지 않는다.

---

## 18. 완료 조건

다음을 모두 만족하면 Step 08을 완료 처리한다.

- Step 07 normalized temporal data 전체 처리
- entity별 timeline 생성 완료
- temporal ordering 검증 완료
- overlap/conflict 정보 손실 없음
- provenance 보존
- unresolved fact 임의 배치 없음
- validation failure 0 또는 모든 예외 명시
- execution summary 작성
- Step 06 원본 무변경
- Step 07 원본 무변경
- Step 09 미착수

---

## 19. OMP 최종 실행 지시

질문하지 말고 repository와 Step 07 실제 산출물을 직접 확인하여
위 순서대로 Step 08을 끝까지 수행한다.

본 문서의 예시 schema나 경로보다
repository의 실제 schema와 naming convention을 우선한다.

그러나 다음 원칙은 변경하지 않는다.

```text
Step 07 temporal data
        ↓
entity grouping
        ↓
temporal ordering
        ↓
historical timeline
```

이번 단계에서는 새로운 역사적 사실을 추론하지 않는다.
날짜가 없는 fact에 날짜를 만들지 않는다.
Local Qwen을 사용하지 않는다.
Step 09 이후 작업을 시작하지 않는다.
