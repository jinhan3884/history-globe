# PROJECT ALEXANDRIA
## WORK ORDER — STEP 07 TEMPORAL NORMALIZATION
### Revised: OMP Orchestration + Local Qwen3-8B Fallback

## 0. 핵심 운영 원칙

이번 작업에서는 **Local Qwen3-8B를 OMP의 주 Agent 모델로 사용하지 않는다.**

```text
User
  ↓
OMP + 기존 외부 고성능 모델
  ├─ repository 확인
  ├─ Step 06 산출물 분석
  ├─ Python 코드 작성/수정
  ├─ deterministic normalization 실행
  ├─ 검증 및 보고
  │
  └─ Python script가 필요한 경우에만
             ↓
       Local llama.cpp API
             ↓
        Qwen3-8B Q4_K_M
             ↓
    짧고 제한된 자연어 해석
```

Local Qwen은 보조 NLP 엔진이다. Repository 전체 분석, coding agent 역할, 긴 작업지시서 처리에는 사용하지 않는다.

## 1. 현재 상태

- 03a Wikipedia collection: CLOSED
- 03b Wikidata collection: CLOSED
- 03c OHM collection: CLOSED
- 04 Raw Source Store: COMPLETE
- 05 Entity Resolution: COMPLETE
- 06a Wikidata normalization: COMPLETE
- 06b OHM normalization: COMPLETE
- 06c Wikipedia fact extraction: COMPLETE
- Step 06 total normalized facts: 178,934
- Step 06 failures: 0

이번 작업은 **Step 07 Temporal Normalization만 수행**한다.

### 범위 제한

- Step 06의 기존 데이터와 스크립트는 수정하지 않는다.
- Step 08 이후 단계는 시작하지 않는다.
- 정상 동작 중인 기존 스크립트를 불필요하게 리팩터링하지 않는다.
- 실제 repository 구조와 실제 Step 06 schema를 우선한다.

## 2. Local Qwen 서버 조건

Local Qwen은 별도 PowerShell에서 `llama-server`로 실행되어 있다고 가정한다.

```text
Server: http://127.0.0.1:8080
API:    http://127.0.0.1:8080/v1/chat/completions
Health: http://127.0.0.1:8080/health
Model:  Qwen3-8B Q4_K_M
```

Local Qwen 요청에는 `/no_think`를 사용하여 불필요한 reasoning 출력을 억제한다.

Local Qwen에는 다음을 보내지 않는다.

- repository 전체
- 전체 데이터셋
- OMP system prompt
- OMP tool definitions
- 긴 작업지시서
- 긴 대화 history

Local Qwen에는 한 번에 하나의 unresolved expression 또는 매우 작은 batch와 최소 문맥만 전달한다.

## 3. 작업 목적

Step 06에서 생성된 normalized facts의 시간 정보를 공통 temporal representation으로 정규화한다.

```text
Deterministic first
        ↓
해결되지 않은 경우만
        ↓
Local Qwen fallback
        ↓
Python validation
        ↓
확정 또는 unresolved 유지
```

LLM 결과를 무조건 정답으로 채택하지 않는다.

## 4. INPUT INSPECTION

먼저 Step 06 최종 산출물과 관련 script를 직접 확인한다.

다음을 실제 schema에서 파악한다.

- fact ID
- subject/entity ID
- predicate
- object/value
- source
- raw date/time value
- raw temporal expression
- precision
- qualifiers
- provenance 관련 필드

본 문서의 예시 필드명을 그대로 강제하지 않는다. 실제 repository와 Step 06 schema가 다르면 실제 구조를 우선한다.

## 5. TEMPORAL NORMALIZATION REPRESENTATION

기존 schema와 호환되는 방식으로 다음 의미를 보존한다.

```json
{
  "raw_text": null,
  "start": null,
  "end": null,
  "precision": null,
  "certainty": null,
  "calendar": null,
  "normalization_method": null
}
```

예시:

```text
1066
→ start=1066-01-01
→ end=1066-12-31
→ precision=year

11th century
→ start=1001-01-01
→ end=1100-12-31
→ precision=century

1066-1087
→ start=1066-01-01
→ end=1087-12-31
→ precision=range
```

원본 precision과 원문 표현은 반드시 보존한다.

## 6. PHASE A — DETERMINISTIC NORMALIZATION

LLM을 먼저 사용하지 않는다. Python deterministic parser로 우선 처리한다.

최소 대상:

- YYYY
- YYYY-MM
- YYYY-MM-DD
- explicit date
- year range
- century
- decade
- circa / c.
- before
- after
- BCE / BC
- CE / AD
- 이미 구조화된 Wikidata temporal value

가능하면 구조화된 source value를 자연어보다 우선한다.

### 요구사항

- 같은 입력 → 항상 같은 출력
- source value 보존
- parsing rule 기록
- 실패하면 임의 추정하지 말고 unresolved로 이동

## 7. PHASE B — UNRESOLVED EXTRACTION

Deterministic parser로 처리하지 못한 항목만 별도로 추출한다.

예:

```text
shortly after the Norman conquest
during the latter part of Henry II's reign
around the beginning of the 12th century
```

각 unresolved record에는 최소 다음을 유지한다.

- fact ID
- entity ID
- original expression
- source
- 최소한의 필요한 문맥
- deterministic failure reason

전체 article이나 repository context를 Local Qwen에 전달하지 않는다.

## 8. PHASE C — LOCAL QWEN FALLBACK

Python에서 llama.cpp의 API를 직접 호출한다.

```text
POST http://127.0.0.1:8080/v1/chat/completions
```

### Local Qwen 역할

- 애매한 시간표현 해석
- temporal type 분류
- approximate range 제안
- certainty 분류
- 짧은 자연어 → 구조화 JSON 변환

### Local Qwen에게 맡기지 않는 것

- Project Alexandria architecture 결정
- repository 탐색
- 코드 작성
- 파일 수정
- batch orchestration
- DB migration
- 검증의 최종 판단

위 항목은 OMP + 외부 주 모델 + Python이 담당한다.

## 9. LOCAL QWEN REQUEST 규칙

각 요청은 짧게 유지한다.

예시:

```json
{
  "messages": [
    {
      "role": "system",
      "content": "Normalize one historical temporal expression. Return JSON only. Do not invent unsupported dates. /no_think"
    },
    {
      "role": "user",
      "content": "Expression: late 11th century"
    }
  ]
}
```

출력 예:

```json
{
  "start": "1075-01-01",
  "end": "1100-12-31",
  "precision": "approximate_period",
  "certainty": "approximate",
  "confidence": 0.85
}
```

### 필수 규칙

1. `/no_think` 사용
2. JSON-only 요청
3. 짧은 prompt 사용
4. max output을 작게 제한
5. 실패 시 retry 횟수 제한
6. JSON parse 실패 시 unresolved 유지
7. 동일 expression은 cache하여 중복 호출 금지
8. CPU 환경이므로 동시 요청은 기본 1개로 시작
9. 결과를 원본 fact에 바로 overwrite하지 않음

## 10. LOCAL QWEN CLIENT 구현 요구사항

Step 07 Python 코드에 Local Qwen client를 별도 함수/모듈로 구현한다.

최소 기능:

- `/health` 확인
- server unavailable 처리
- request timeout
- limited retry
- JSON parsing
- raw response logging
- duplicate-expression cache
- processing statistics
- failure isolation

Local Qwen 서버가 꺼져 있어도 deterministic phase까지는 정상 실행되어야 한다. Local Qwen은 optional fallback dependency로 구현한다.

## 11. VALIDATION

Deterministic 결과와 LLM-assisted 결과 모두 Python에서 검증한다.

최소 검증:

- `start <= end`
- 유효하지 않은 월/일 없음
- BCE/CE 처리 확인
- century boundary 확인
- range inversion 없음
- null 처리
- original value 보존
- source provenance 보존
- deterministic repeatability
- LLM JSON schema validation

LLM 결과가 검증을 통과하지 못하면 자동 수정하지 말고 unresolved로 남긴다.

## 12. PROVENANCE

원문 정보를 삭제하지 않는다.

최소 다음을 구분할 수 있어야 한다.

- original/raw temporal expression
- normalized temporal value
- source
- normalization method
- deterministic rule 또는 LLM
- certainty/confidence
- validation status

`normalization_method`는 최소 다음을 구분한다.

```text
deterministic
llm
unresolved
```

## 13. SAMPLE FIRST

Full run 전에 sample run을 수행한다.

Sample에는 가능한 한 다음 유형을 포함한다.

- exact year
- exact date
- year range
- century
- BCE
- circa
- before/after
- ambiguous natural-language temporal expression
- invalid/unresolved expression

Sample 결과를 검증한 후에만 full run을 수행한다.

## 14. FULL RUN

Sample validation 통과 후 Step 06 전체 산출물을 대상으로 실행한다.

```text
Step 06 facts
   ↓
temporal candidate detection
   ↓
deterministic parser
   ↓
resolved ─────────────→ validation
   ↓ unresolved
Local Qwen fallback
   ↓
validation
   ↓
normalized / unresolved
```

## 15. OUTPUT

기존 Project Alexandria naming convention을 따른다.

최소 산출물:

1. Step 07 temporal normalization script
2. Local Qwen client/helper script
3. normalized temporal dataset
4. deterministic unresolved dataset
5. LLM-assisted result dataset
6. final unresolved dataset
7. validation report
8. execution summary

## 16. EXECUTION SUMMARY

최소 다음 수치를 보고한다.

- total Step 06 facts
- facts containing temporal information
- deterministic normalized count / %
- sent to Local Qwen count
- Local Qwen success count
- Local Qwen validation failure count
- final unresolved count
- failed count
- duplicate Local Qwen calls avoided by cache
- Local Qwen average response time
- Local Qwen total processing time

## 17. 실행 순서

1. Repository 및 Step 06 실제 schema 조사
2. Step 07 output 위치 결정
3. Deterministic temporal parser 구현
4. Unit test
5. Sample deterministic run
6. Unresolved extraction 구현
7. Local Qwen `/health` 연결 확인
8. Local Qwen API client 구현
9. `/no_think` 기반 sample Qwen test
10. JSON validation 구현
11. Cache 및 retry 처리 구현
12. End-to-end sample run
13. Sample validation
14. Full Step 07 run
15. Final validation
16. Execution summary 작성
17. Step 07 완료 보고

## 18. 금지 사항

- OMP의 주 모델을 Local Qwen으로 변경하지 않는다.
- 178,934 facts 전체를 Local Qwen에 보내지 않는다.
- deterministic하게 해결 가능한 값을 LLM으로 처리하지 않는다.
- 긴 article 전체를 Local Qwen에 보내지 않는다.
- Local Qwen 결과로 원본 source value를 overwrite하지 않는다.
- 실패한 LLM 응답을 임의 보정하여 성공 처리하지 않는다.
- Step 06 파일을 수정하지 않는다.
- Step 08 이후 작업을 시작하지 않는다.

## 19. 완료 조건

다음을 모두 만족하면 Step 07을 완료 처리한다.

- Step 06 전체 대상 처리 완료
- deterministic parser 검증 완료
- unresolved 분리 완료
- 필요한 unresolved에 대해서만 Local Qwen 사용 완료
- Local Qwen 결과 validation 완료
- provenance 보존 확인
- final unresolved 명시
- execution summary 생성
- Step 06 원본 무변경 확인
- Step 08 미착수 확인

## 20. OMP 최종 실행 지시

질문하지 말고 repository와 Step 06 산출물을 직접 확인하여 위 순서대로 끝까지 수행한다.

본 문서의 예시보다 repository의 실제 schema와 naming convention을 우선한다.

다만 다음 원칙은 변경하지 않는다.

```text
OMP = 주 작업 감독 및 coding
Python = 대량 deterministic 처리
Local Qwen3-8B = unresolved 자연어의 제한적 fallback
```

**Local Qwen은 OMP agent가 아니다.**

Step 07 범위를 임의로 확장하지 않는다.
Step 06을 수정하지 않는다.
Step 08 이후는 시작하지 않는다.
