# Project Alexandria / History Atlas
## OMP WO-N5-R2 — Progress Audit, Agent Explosion RCA, Controlled Resume & Full Completion v1.0
### 현재까지의 작업 확인 → 51-Agent 원인 규명 → 재발 방지 → N5 원래 목표 완수

**Priority:** CRITICAL  
**Execution agent:** OMP (Oh My Pi)  
**Project:** History Atlas / historyatlas.net  
**Parent scope:** WO-N5 Complete Union Historical Narrative & Full-Coverage Delivery  
**Nature of this WO:** 기존 작업을 폐기하거나 새 PoC를 만드는 작업이 아니라, **현재 상태를 정확히 감사하고, 51개 agent 생성의 실제 원인을 규명·수정한 뒤, 마지막 정상 체크포인트에서 N5 전체 작업을 안전하게 계속하여 완수하는 작업**이다.

> **Do not restart blindly. Do not spawn a swarm. Audit first, fix concurrency, resume from the last valid checkpoint, and finish the authorized full scope.**

---

# 0. 이번 작업의 목적

최근 WO-N5 계열 작업 중 OpenRouter에서 다음 오류가 발생했다.

```text
402 This request would exceed your available credits given your current in-flight requests.
Retry after in-flight requests settle, or add credits.
retry-after-ms=120000
```

화면에는 약 **51 agents**가 표시되었다.

사용자는 51개 agent를 지시한 적이 없다. 사용자는 하나의 작업지시서만 OMP에 전달했다.

따라서 이번 작업은 다음 네 가지를 반드시 순서대로 수행한다.

1. **지금까지 실제로 무엇이 완료되었는지 확인**
2. **왜 51개 agent가 생성되었는지 실제 task/agent 로그와 설정으로 원인 규명**
3. **동일한 agent explosion / in-flight request 폭주가 다시 발생하지 않도록 구조적 재발방지**
4. **기존 완료 결과와 체크포인트를 보존하면서 원래 N5 전체 목표를 끝까지 실행**

추측으로 “병렬화 때문”이라고 결론내리지 말고 실제 호출 계보와 설정을 조사한다.

---

# 1. 가장 먼저 할 일 — 새로운 agent 생성 금지 상태에서 감사

**Phase 0 감사가 끝날 때까지 새로운 subagent를 생성하지 말 것.**

메인 OMP agent 하나만 사용하여 현재 상태를 조사한다.

감사 중 허용:
- 파일 읽기
- 로그 읽기
- 체크포인트 확인
- 현재 프로세스 조회
- 설정 조회
- 작업 큐/agent hub 상태 조회
- 기존 report/ledger/cache 검증

감사 중 금지:
- 새로운 subagent/task batch 생성
- 새로운 전체 corpus crawl 시작
- 새로운 Narrative authoring batch 시작
- 대규모 retry
- 기존 정상 결과 삭제/재생성

---

# 2. 현재까지 진행된 작업의 실제 상태 확인

최근 보고 수치만 믿지 말고 디스크, ledger, checkpoint, runtime index를 직접 교차검증한다.

최근 보고의 참고값:

```text
Entity total                     3,004
Entity–Time context total        8,467
Corpus-researched entities       42
Runtime deployed narratives      646
Remaining corpus entities        ~2,962
Remaining contexts to author     7,821
```

이 값이 현재도 맞는지 실제 파일로 재계산한다.

최소한 다음을 확인한다.

## 2.1 전체 inventory

```text
current entity count
entities with observations
current entity-time context count
contexts by status
```

## 2.2 Corpus retrieval

```text
Wikipedia corpus complete entities
Wikidata corpus complete entities
HA KG loaded entities
partially retrieved entities
mapping-failed entities
retrieval-failed entities
not-started entities
```

## 2.3 Union

```text
union-built contexts
union-pending contexts
W-only facts
D-only facts
K-only facts
shared facts
conflicts
incomplete union contexts
```

## 2.4 Narrative

```text
authored contexts
verified contexts
approved contexts
deployed contexts
invalidated contexts
pending contexts
manual-review contexts
```

## 2.5 Runtime

현재 runtime index가 실제로 어떤 context IDs를 포함하는지 확인한다.

`Narrative file exists`와 `runtime deployed`를 같은 것으로 집계하지 말 것.

## 2.6 기존 acceptance cases

실제 artifact와 runtime index에서 다음 상태를 확인한다.

- France 1945
- Spain 1938
- Spain 1920
- Hungary 1700–1800 / 1750
- Namibia 1945
- Ottoman Empire 1700
- no-K2-change case

---

# 3. 51개 agent 생성 원인 — 반드시 실제 call graph로 규명

이번 RCA의 핵심이다.

다음 질문에 로그 기반으로 답한다.

## 3.1 최초 생성점

- 51개 중 최초 subagent/task를 생성한 것은 누구인가?
- main agent가 한 번에 batch로 생성했는가?
- 여러 번에 나누어 생성했는가?
- child agent가 다시 child agent를 생성했는가?
- recursive delegation이 있었는가?

## 3.2 Task lineage

가능하면 다음 형태의 실제 계보를 생성한다.

```text
MAIN
 ├─ task A
 │   ├─ child A1
 │   └─ child A2
 ├─ task B
 ├─ task C
 ...
```

각 agent/task에 대해:

```text
agent/task id
parent id
creation timestamp
creator
assignment
status
LLM/provider/model
started/finished
number of API calls
whether it spawned children
```

## 3.3 Agent Hub 숫자의 의미

`51 agents`가 다음 중 무엇인지 구분한다.

```text
active
waiting
retrying
queued
completed but still listed
cancelled
```

**51 registered agents ≠ 51 simultaneous API calls**일 수 있으므로 실제 in-flight request 수를 별도로 확인한다.

## 3.4 실제 API 동시성

OpenRouter/provider 측으로 같은 시점에 실제 몇 개의 LLM 요청이 in-flight였는지 가능한 로그로 계산한다.

보고:

```text
peak live agents
peak queued agents
peak in-flight LLM requests
peak retrying requests
```

## 3.5 어떤 지시/설정이 원인이었는가

다음을 조사한다.

- WO-N5 / N5-R1 문구 중 대량 병렬화를 유도한 부분
- OMP 기본 delegation 정책
- task batch 기능
- agent concurrency 기본값
- provider/API concurrency 설정
- child-agent recursion 허용 여부
- retry 정책
- failed request가 새로운 agent/task로 복제되었는지
- retry가 synchronized retry storm을 만들었는지

**실제 설치된 OMP 버전의 지원 설정을 확인하라. 설정 이름을 추측하지 말 것.**

---

# 4. OpenRouter 402의 실제 원인 확인

다음 오류를 일반 rate-limit이라고 임의로 429와 동일시하지 말 것.

```text
402 ... available credits given your current in-flight requests
```

확인 가능한 범위에서 다음을 구분한다.

```text
actual credit balance issue
per-key spend limit
in-flight reserved-cost / credit exposure
ordinary request rate limit
provider-specific concurrency
OMP internal concurrency
retry storm
```

가능하다면 OpenRouter response headers/body, OMP provider logs, key/budget settings을 확인한다.

민감한 API key 자체를 report에 출력하지 말 것.

`retry-after-ms=120000`은 실제 응답에 포함된 재시도 힌트로 기록한다.

---

# 5. 재발방지 — 강제 concurrency policy

RCA 후 실제 OMP 버전에 맞는 방식으로 동시성을 제한한다.

## 5.1 절대 규칙

### A. Recursive agent spawning 금지

**Subagent는 다른 subagent를 생성할 수 없다.**

구현 가능한 공식 설정/정책이 있으면 그것을 사용한다.

없다면 task 설계 자체에서 child agents에 delegation/tool spawning 권한을 주지 않는다.

### B. Live subagent hard cap

한 시점에 **최대 4개의 live subagents**만 허용한다.

초기 재개 시에는 더 보수적으로:

```text
Phase 1 restart:
max live subagents = 2
```

안정성이 확인된 뒤에만 최대 4까지 늘릴 수 있다.

4를 초과하는 병렬 agent를 생성하지 않는다.

### C. LLM in-flight hard cap

OpenRouter로 향하는 **동시 LLM 요청은 최대 2개**로 시작한다.

실제 OMP/provider 설정이 이를 직접 지원하면 그 기능을 사용한다.

직접 지원하지 않는다면 저장소/런타임에 적합한 중앙 semaphore/queue를 사용하되, 대규모 unrelated rewrite는 하지 않는다.

안정성·오류율·credit exposure를 확인한 후에만 최대 3 또는 4까지 점진적으로 올릴 수 있다.

**무조건 빠르게 하기 위해 10/20/50으로 올리지 말 것.**

### D. Queue ≠ agent

미처리 Entity/Context가 수천 개여도 수천 개 agent를 만들지 않는다.

작업 큐는 데이터 구조로 유지하고 소수 worker가 반복 소비한다.

정상 구조:

```text
8,000 pending contexts
        ↓
persistent queue/checkpoint
        ↓
2 controlled workers
        ↓
process one job
        ↓
checkpoint
        ↓
next job
```

잘못된 구조:

```text
8,000 contexts
        ↓
8,000 agents
```

---

# 6. Retry storm 방지

402 / 429 / timeout / transient network error는 새로운 agent 생성으로 대응하지 않는다.

기존 worker 내부에서 retry한다.

## Required retry policy

- provider `Retry-After` 또는 equivalent hint 우선
- exponential backoff + jitter
- 동일 오류가 동시에 난 worker들이 같은 순간 재시도하지 않도록 jitter
- bounded retry
- retry exhaustion 시 해당 item을 retry queue로 이동
- 다른 정상 item 진행 가능
- retry 자체가 새로운 subagent/task를 생성해서는 안 됨

402 in-flight-credit 오류 발생 시:

1. 새 LLM request 제출 즉시 중지
2. 기존 in-flight가 settle될 때까지 대기
3. provider hint를 존중
4. concurrency를 자동/수동으로 한 단계 낮춤
5. 같은 checkpoint에서 재개

**402가 반복되는 상태에서 51개 agent가 동시에 재시도하는 상황을 다시 만들지 말 것.**

---

# 7. Circuit Breaker

다음 중 하나가 발생하면 새로운 LLM call 생성 일시 중단:

```text
402 in-flight credit error >= 2 within 10 minutes
429 rate errors above configured safe threshold
provider error ratio > 10% over recent jobs
live agents > configured hard cap
in-flight requests > configured hard cap
checkpoint write failures
evidence/union corruption detected
```

중단 후:
- 진행 중 요청 settle
- 상태 저장
- 원인 확인
- concurrency 감소
- 안전하게 재개

전체 작업을 폐기하지 않는다.

---

# 8. Progress checkpoint 설계

각 작업은 stable ID 기반으로 멱등적으로 처리한다.

최소 상태:

```text
entity corpus:
NOT_STARTED
IN_PROGRESS
COMPLETE
RETRY
MAPPING_REVIEW
BLOCKED

context:
UNION_PENDING
UNION_COMPLETE
AUTHORING_PENDING
AUTHORING_COMPLETE
VERIFY_PENDING
APPROVED
DEPLOYED
REVIEW_REQUIRED
BLOCKED
```

각 job 완료 직후 checkpoint를 기록한다.

프로세스가 죽어도:
- 완료 job 재처리 없음
- partially written artifact를 COMPLETE로 읽지 않음
- 마지막 consistent checkpoint부터 재개

원자적 write/temporary file + rename 등 기존 안전한 pattern이 있으면 사용한다.

---

# 9. 이제 원래 N5 목표를 계속 수행

RCA와 concurrency repair가 완료된 뒤, **새 PoC를 시작하지 말고 기존 N5 전체 큐를 재개한다.**

최상위 역사자료 원칙:

```text
Wikidata ∪ Wikipedia ∪ History Atlas Knowledge Graph
```

이 원칙은 절대 변경하지 않는다.

## Wikipedia

- actual History chapter
- complete relevant subsection bodies
- relevant linked historical/event pages
- yearless contextual paragraphs
- boundary-spanning processes
- correct historical entity mapping

## Wikidata

- actual statements
- qualifiers
- references
- relevant linked entities/events
- no arbitrary PID whitelist
- correct semantics

## HA KG

- K1 entities/identity
- SpatialStates
- K2 changes
- K3 events
- K4 relationships
- K5 patterns/sequences
- provenance/confidence/QA

## Union

```text
U = W ∪ D ∪ K
```

Wikipedia-only / Wikidata-only / KG-only facts survive.

다시 금지:

```text
top-k
fixed word count
salience pruning
“important facts only”
K2-only inclusion
Cause-only inclusion
second-source requirement
token-budget deletion
PoC-only completion
```

정보가 많으면 chunking과 persisted completeness ledger를 사용한다.

---

# 10. Narrative는 사용자의 1 → 2 → 3 → 4로 작성

합집합을 다음 구조로 조직한다.

## ① Observation

그 시대에 무엇이 존재했는가?

- polity/entity identity
- territorial state
- government / administration
- institutions
- relevant political/social/economic state
- other source-supported context

## ② Change

그 시대에 무엇이 변했는가?

영토뿐만 아니라:

- political
- constitutional
- administrative
- diplomatic
- military
- social
- economic
- cultural
- institutional

등 관련 역사적 변화를 모두 포함한다.

## ③ Cause

각 주요 변화의 직접적 원인/사건/process를 실제 출처로 연구한다.

Temporal coincidence만으로 Cause를 만들지 않는다.

## ④ Driver

가능하다면 Cause가 왜 일어났는지 정치·전략·경제·사회·종교·제도적 배경을 실제 근거로 설명한다.

근거가 없으면 UNKNOWN.

---

# 11. Narrative content preservation

사용자의 요구는 합집합이다.

각 Context의 accepted fact는 반드시:

```text
Narrative section/claim에 반영
OR
명시적이고 허용된 disposition
```

을 가져야 한다.

임의로 생략 금지.

Allowed disposition:
- exact duplicate
- truly outside context
- wrong mapping
- unsupported/invalid
- unavailable after real retrieval attempt
- unresolved conflict/ambiguity explicitly retained

금지된 disposition:
- “not important”
- “too long”
- “LLM context too large”
- “no K2 link”
- “only one source”
- “low salience”

---

# 12. Controlled Resume 실행순서

## Phase A — Audit only, 0 new subagents
현재 상태와 51-agent RCA 완료.

## Phase B — Concurrency fix test
소규모 실제 작업으로 다음을 검증:

```text
live subagents <= 2
LLM in-flight <= 2
recursive spawn = 0
402 storm = 0
checkpoint recovery works
```

이것은 새로운 historical PoC가 아니라 **운영 제어 검증**이다.

## Phase C — Full corpus resume

실제 최신 queue 기준으로 잔여 Entity corpus를 모두 처리.

과거 보고의 약 2,962는 참고값일 뿐 실제 큐를 사용한다.

## Phase D — Full union + authoring resume

실제 최신 queue 기준으로 모든 remaining Entity–Time context 처리.

과거 보고의 7,821은 참고값일 뿐 실제 큐를 사용한다.

## Phase E — Verification + deployment

승인된 모든 context를 runtime index에 배포.

최종 build/index regeneration 수행.

---

# 13. 실행 종료 조건

**다음 이유로 정상 종료하지 말 것:**

- “작업량이 많다”
- “70–100시간이 걸릴 것 같다”
- “파이프라인이 검증됐다”
- “50개 배치가 성공했다”
- “다음 단계 계획을 만들었다”
- “200/653/646개를 완료했다”

사용자는 이미 전체 작업을 승인했다.

실제 external blocker가 없으면 계속 처리한다.

### 실제 blocker가 발생한 경우

다음이 실제로 더 이상 진행 불가능한 경우에만 PARTIAL 보고:

- API/account resource가 실제로 부족하고 사용자 조치가 필요한 경우
- provider access가 장기적으로 차단
- corruption이 있어 계속하면 데이터가 손상
- 필요한 인간 검토 없이는 자동승인이 불가능한 항목

이 경우에도:
- 완료분 보존
- blocker 아닌 다른 작업 계속
- 정확한 remaining IDs/count
- 마지막 checkpoint
- 재개 명령
을 제공한다.

---

# 14. 필수 Runtime Acceptance

완료 과정에서 실제 브라우저로 반복 확인:

- France 1945
- Spain 1938
- Spain 1920
- Hungary 1750 / 1700–1800
- Namibia 1945
- Ottoman 1700
- no-K2-change period
- Wikipedia-only fact case
- Wikidata-only fact case
- KG-only fact case

Entity + Year만으로 Narrative가 나와야 한다.

다음은 완료 Narrative가 아님:

```text
No territorial change selected.
No territorial changes indexed for this entity.
Historical research ... is in progress.
No historical account covers ... for this entity.
```

---

# 15. 완료 기준

최종 PASS는 다음을 모두 충족해야 한다.

```text
Full eligible Entity inventory accounted for = 100%
Full eligible Entity–Time inventory accounted for = 100%

Unauthorized agent explosion = 0
Recursive agent spawn = 0
Peak live subagents <= configured cap
Peak in-flight LLM calls <= configured cap

All available source streams attempted/accounted for
Union preservation audit PASS
Accepted fact → Narrative/disposition coverage = 100%

Remaining source retrieval items = 0 except explicit blocked/review cases
Remaining normal authoring items = 0
Approved narratives deployed = all approved eligible contexts

Unsupported Cause/Driver = 0
Fake dataset-boundary historical events = 0

Named runtime acceptance = PASS
Unit/integration/typecheck/lint/build/browser = PASS
```

모든 Cause가 CONFIRMED일 필요는 없다.

실제 source gap / historical uncertainty / human review는 정직하게 남길 수 있다.

---

# 16. 필수 산출물

```text
reports/wo-n5-r2/
  00-current-progress-audit.md
  01-agent-51-root-cause-analysis.md
  02-concurrency-and-retry-remediation.md
  03-resume-checkpoint-and-queue.md
  04-full-corpus-execution.md
  05-full-union-and-authoring-execution.md
  06-source-mapping-and-review-issues.md
  07-runtime-coverage-and-acceptance.md
  08-final-completion-report.md
```

추가 machine-readable artifact:

```text
agent-lineage.json
concurrency-metrics.json
resume-inventory.json
remaining-queue.json
```

기존 repository 구조에 동등한 artifact가 있으면 기존 구조를 우선 사용한다.

---

# 17. 중간 진행 보고

장시간 실행 중 중간 보고는 허용한다.

중간 보고에는 반드시:

```text
현재 실행 중인가? YES/NO
main PID/job ID if applicable
live agents
in-flight LLM requests
completed entities / total
completed contexts / total
approved/deployed
retry queue
mapping/review queue
last checkpoint
error counts
```

를 포함한다.

그러나 **중간 보고를 최종 완료보고로 사용하지 않는다.**

---

# 18. 최종 OMP 보고 형식

```text
WO-N5-R2 STATUS: PASS / PARTIAL / FAIL

1. Current-state audit at resume
2. Why 51 agents were created
3. Agent creation lineage and recursion findings
4. Peak actual LLM in-flight requests
5. OpenRouter 402 root cause
6. Concurrency/retry/circuit-breaker remediation
7. Proof that agent explosion cannot recur under the new limits
8. Checkpoint used for resume
9. Entity corpus execution results
10. Wikipedia retrieval/use results
11. Wikidata retrieval/use results
12. HA KG retrieval/use results
13. Union preservation audit
14. Observation/Change/Cause/Driver authoring results
15. Narrative/fact coverage results
16. Mapping and human-review issues
17. Full runtime deployment coverage
18. Named browser acceptance cases
19. Tests/typecheck/lint/build/browser results
20. Exact remaining items, if any
21. Final completion decision
```

모든 수치는 실제 artifact/log에서 산출한다.

---

# 19. OMP EXECUTION PROMPT

Implement **WO-N5-R2 Progress Audit, Agent Explosion RCA, Controlled Resume & Full Completion v1.0**.

The user gave ONE work order and did not request 51 agents. During the previous execution, approximately 51 agents appeared and OpenRouter returned:

`402 This request would exceed your available credits given your current in-flight requests... retry-after-ms=120000`

First, with **NO new subagents**, audit the current project state and reconstruct the actual agent/task lineage that created the 51 agents. Determine whether they were active, queued, completed, retrying, or recursively spawned. Measure the actual peak LLM in-flight requests and identify the concrete OMP configuration/task behavior/retry behavior that caused the swarm. Do not guess.

Then implement a hard recurrence-prevention policy using features supported by the installed OMP version:

- no recursive subagent spawning;
- start with max 2 live subagents;
- start with max 2 concurrent OpenRouter LLM requests;
- never exceed 4 live subagents without demonstrated stability;
- represent thousands of pending jobs as a persistent queue consumed by a few workers, not thousands of agents;
- use provider Retry-After, exponential backoff with jitter, bounded retries, and a circuit breaker;
- a 402 in-flight-credit error must stop submission of new LLM calls until existing requests settle;
- retries must not create new agents.

Preserve all valid completed N5 artifacts and resume from the last consistent checkpoint. Do NOT restart the full project and do NOT create another historical PoC.

Then continue the originally authorized full scope to completion:

**Wikidata ∪ Wikipedia ∪ History Atlas Knowledge Graph**

Preserve all relevant historical information at fact level, then author:

**1. Observation → 2. Change → 3. Cause → 4. Driver → Narrative**

Do not reintroduce top-k, fixed word limits, salience pruning, PID whitelists, passage caps, K2-only filters, Cause-only filters, second-source requirements, or token-budget deletion.

Continue the remaining full Entity corpus retrieval, full Entity–Time union construction, full authoring, verification, approval, runtime-index deployment, and browser acceptance. The old reported numbers (3,004 entities / 8,467 contexts / 42 corpus-complete / 646 deployed / ~2,962 and 7,821 remaining) are only a starting snapshot; recompute the actual current queue before resuming.

The user has already authorized the full completion. Do not stop merely because execution is long. Stop only for a genuine blocker requiring external/user action, preserve the checkpoint, and report the exact remaining IDs/counts and restart state.

Required browser acceptance includes France 1945, Spain 1938, Spain 1920, Hungary 1750/1700–1800, Namibia 1945, Ottoman 1700, and no-K2-change/source-only cases.

**AUDIT FIRST. STOP THE SWARM. CONTROL CONCURRENCY. RESUME THE CHECKPOINT. PRESERVE THE UNION. COMPLETE THE FULL PRODUCT.**
