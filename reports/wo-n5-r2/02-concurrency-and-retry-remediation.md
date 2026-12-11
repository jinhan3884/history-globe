# WO-N5-R2 — 02. Concurrency & Retry Remediation (실측된 OMP 18.1.17 기능만 사용)

Date: 2026-09-11. 설정 이름은 추측 없이 `omp config list` 실측값만 사용.

## 1. 적용된 설정 (전부 실측·적용 완료)

```yaml
# ~/.omp/agent/config.yml (omp config set으로 적용, 재시작 후에도 유지)
providers:
  maxInFlightRequests:
    openrouter: 2   # OpenRouter 동시 LLM 요청 하드 상한 = 2 (§5.1C)
```

- 확인: `omp config get providers.maxInFlightRequests` → `{"openrouter":2}`.
- retry는 OMP 내장 정책 유지: `retry.enabled=true`, `retry.baseDelayMs=500`, `retry.maxDelayMs=300000`(exponential backoff 내장), `retry.maxRetries=10`. provider `Retry-After`/usage 인지 폴백은 기본 on-path 동작.
- 회로차단기(§7)는 OMP config에 해당 기능이 없어 **실행 규율**로 강제: 10분 내 402 2회 이상 또는 in-flight 상한 도달 시 신규 agent 생성 즉시 중지, in-flight settle 대기 후 동일 checkpoint 재개. (retries가 새 agent를 만들지 않는 것은 OMP 내장 retry가 agent 내부에서 처리하므로 보장됨.)

## 2. 실행 규율 (config로 강제 불가한 항목 — task 설계로 강제)

OMP 18.1.17에는 "subagent의 자식 생성 금지"와 "live subagent 상한" config가 존재하지 않음을 실측했다. WO §5.1A가 허용한 방식대로 task 설계에서 강제한다:

1. **재귀 금지**: 모든 subagent task 지시문에 "subagent/task/agent 생성 금지. 작업은 본 세션에서 직접 수행" 명기. chunk 세분화가 필요하면 부모(Main)가 큐 항목으로 쪼개 직접 소수 worker에 투입한다 (RA30.Chunk* 패턴 금지).
2. **Live subagent 상한**: 재개 초기 최대 2 (Phase B), 안정 확인 후 최대 4. `tasks[]` 배치 크기 ≤ 4. workpool 사용 시 동시 소비 worker 2개로 제한.
3. **Queue ≠ agent**: 잔여 수천 개 항목은 영속 파일/레저(코퍼스 파일, context 레저, AUTHORING_PENDING 큐)가 큐이며, worker는 소수만 반복 소비. 코퍼스 수집은 LLM을 쓰지 않는 detached 스크립트(`retrieve-entity-sources.ts`)로 처리 — agent를 만들지 않음.
4. **402 대응 절차** (§6): (i) 신규 LLM call 중지 → (ii) in-flight settle 대기 (provider hint 120s 존중) → (iii) 동시성 1단계 낮춤(4→2→1) → (iv) checkpoint 재개. 402 반복 중 wave 추가 금지 — 이번 사건의 직접 원인이었던 행동.

## 3. 검증 계획 (Phase B)

소규모 실제 작업(2 live subagent, in-flight ≤ 2)으로 다음을 실측:
- live subagents ≤ 2 (hub list 실측)
- recursive spawn 0 (새 하위 디렉터리/transcript 부재 실측)
- 402 재발 0 또는 회로차단 작동 확인
- checkpoint 복구(재개 시 완료분 skip) 확인

결과는 `03-resume-checkpoint-and-queue.md`에 기록.
