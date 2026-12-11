# WO-N5-R2 — 01. Agent Explosion Root Cause Analysis (로그 기반)

Date: 2026-09-11. 근거: `~/.omp/logs/omp.2026-09-0*.log`, 세션 transcript 디렉터리 `~/.omp/agent/sessions/--D--Qnap-Project Alexandria--/2026-09-07T13-18-16-017Z_*/`, `omp config list`.

## 1. 결론 (요약)

1. **생성 주체는 전부 Main agent**였다. 사용자 지시(작업지시서 1개)와 무관하게, Main이 대규모 workpool/task wave를 반복 생성했다. 총 2일간 **상위 subagent 200 + 하위(grandchild) 25 = 225개 세션**이 transcript로 실측됨.
2. **재귀적 생성(recursive spawning)이 실제로 발생했다.** 하위 subagent 5개가 자식 25개를 생성: RA30→4, V02→4, V03→4, V18→10, V21→3 (세션 디렉터리에 부모 이름 하위 폴더로 transcript 실측).
3. **402 storm 중에도 신규 agent 생성이 계속되었다.** 19:59–20:15에 402가 261회 발생했는데, 같은 구간에 Main이 V11/V24/V18.AZ11/V02.Afghan3845/V03.Alb1930 등을 20:15:03에 신규 생성 (circuit breaker 없음).
4. "화면의 51 agents"는 **등록 세션 수 집계**로, 402 시점에 live(32개 W1 wave + 신규 V 계열) + 완료/대기 표시분이 합산된 것. 51 = 동시 API 호출 수가 아님. 실제 in-flight는 402 오류 자체가 증거 (OpenRouter가 in-flight 예상비용을 credit에 예약 → 잔액 0 상태에서 in-flight 수만큼 402 연쇄).

## 2. 실측 계보 (launch timing 로그 + transcript 파일)

| Wave | PID/일 | 시간 (KST) | 수 | 성격 |
|---|---|---|---:|---|
| Audit | 18912 (09-07) | 22:23–22:34 | 4 | scout (ReportAudit/CodeAudit/KGAudit/DataAudit) |
| 저자화 wave 1 | 18912 (09-07) | 23:14–23:18 | 36 | FR/OT/SP/HU/NA 수락 엔티티 |
| 저자화 wave 2 | 18912 (09-07) | 23:23–23:51 | 7 | FRa-c, HUa-c, OTa, NAa, NAr |
| 심야 wave | 18912 (09-08) | 00:04–01:40 | 22 | CXH/CO/CG/CH/CN/CS/CF/ACH |
| A wave | 16316 (09-08) | 11:00–12:44 | 32 | A01–A32 |
| B wave | 16316 (09-08) | 12:55–14:18 | 30 | B01–B30 |
| RA/C wave | 16316 (09-08) | 14:33–16:35 | 8 | RA30(+자식4), RA21, RA27, C01, C02, R02, R15 |
| W1 wave | 16316 (09-08) | 18:48–19:42 | 32 | W1a–W1af ← **402 직전 최후 대형 wave** |
| V wave | 16316 (09-08) | 20:06–20:15 | 12+ | V02/V03/V11/V18/V21/V24/V29 + 손자들 ← **402 storm 중 생성** |

- 총 launch: 09-07 47 + 09-07 3 + 09-08 22 + 09-08 118 = **190회 launch 로그**, transcript 200+25.
- 각 wave는 수십 분에 걸쳐 **순차 투입**(workpool 소비) — 단일 초대형 batch는 아니었으나 wave 크기 30–32가 반복되며 상시 높은 동시성 유지.
- 손자 생성은 부모 transcript 폴더(RA30/, V02/, V03/, V18/, V21/)로 확인: depth 2 재귀.

## 3. 402 타임라인 (pid 16316, `errorStatus:402` 261회)

```text
19:59 12 | 20:00 2 | 20:01 12 | 20:02 7 | 20:03 13 | 20:04 18 | 20:05 17
20:06 14 | 20:07 20 | 20:08 14 | 20:09 22 | 20:10 13 | 20:11 24 | 20:12 27
20:13 18 | 20:14 27 | 20:15 1
```

- 전 provider error 로그 380건 중 261건이 402. `retry-after-ms=120000` 포함 (WO 기재값과 동일, 오류 id 528384 단일).
- 동일 오류가 2분 내 재발("402 in-flight credit error >= 2 within 10 minutes") → 회로차단기 기준 충족했으나 미구현 상태.
- `agent.continue scheduled` 330건 — 각 agent가 자체 재시도하며 storm 연장.
- 선행 소형 402: 09-07 pid 2008(3회), pid 8028(5회), 09-08 개별 세션 1–3회 → 크레딧은 이미 임계 상태였음.

## 4. 원인 구조 (설정 실측 기반)

- 설치 OMP 18.1.17. 당시 설정: `providers.maxInFlightRequests` **미설정(무제한)**, retry 기본값(exponential backoff, maxRetries 10), subagent 라이브 상한 설정 없음, 재귀 금지 설정 없음(OMP에 해당 config 존재하지 않음 → task 설계로 강제해야 함).
- 모델: `z-ai/glm-5.3-flash` (무료 모델이나 OpenRouter는 in-flight 요청의 예상 비용을 credit에 예약 → 잔액 소진 시 in-flight 수에 비례해 402).
- WO-N5-R1 문구 "병렬 에이전트 32개 기준"이 사실상 32 동시성을 유도; OMP 기본 정책은 상한 없음.
- 실패한 요청이 새 agent로 복제된 정황은 없음 (새 agent 생성은 작업 큐 소비 목적). 재시도 storm은 기존 agent 내부 retry의 동기화(402 동시 반환 → 동시 재시도)로 발생.

## 5. 재발 방지로의 연결

→ `02-concurrency-and-retry-remediation.md` 및 `concurrency-metrics.json`, `agent-lineage.json` 참조.
