# WO-N5-R2 — 00. Current Progress Audit (재개 시점 실측)

Date: 2026-09-11 (Phase A — subagent 0 생성 상태에서 실측)

## 1. 디스크/런타임 실측 (`scripts/research-n5/status.ts` 재실행, 2026-09-11)

| 항목 | WO 참고값 | R1 종료 보고 | **이번 실측** |
|---|---:|---:|---:|
| Entity registry | 3,004 | 3,004 | 3,004 |
| Entity–Time contexts | 8,467 | 8,467 | **8,467 (accounted 8,467, missingFiles 0, duplicateIds 0)** |
| 코퍼스 완료 Entity | 42 (과대) | 606 | **1,050** (`data/research/n5/sources/*.json` 재귀 실측) |
| APPROVED_DEPLOYED contexts | 646 | 594 | **683** |
| AUTHORING_IN_PROGRESS | — | — | 622 |
| AUTHORING_PENDING | 7,821 | 7,875 | **136** |
| MAPPING_REVIEW_REQUIRED contexts | — | 1,183 | **2,090** |
| SOURCE_RETRIEVAL_PENDING contexts | — | 6,242 | **4,936** |
| Entity RETRIEVAL_PENDING | ~2,962 | ~2,590 | **1,845** |
| Entity MAPPING_REVIEW_REQUIRED | — | 451 | 809 |
| Entity COMPLETE | — | 172 | 189 |

- WO 참고값(42 corpus / ~2,962 remaining)은 과거 스냅샷·이중계상 — 실제 큐는 위 실측을 사용.
- R1 이후 09-08 심야~09-09 세션에서 추가 저자화가 진행된 흔적(622 AUTHORING_IN_PROGRESS). 세션 로그상 09-08 21:45 종료. 대규모 authoring wave가 중단된 상태로 in-progress 레저에 남아 있음 → Phase D에서 재검증/재개.
- 402 사건 세션(pid 16316, session W1r 계열)의 배치 파이프라인 잡(exit 0)과 별개로, LLM 저자화 wave는 credit 소진으로 중단됨.

## 2. 런타임·프로세스 상태

- 현재 live agents: **Main 1개뿐** (hub list 실측). 좀비 subagent 없음.
- 감독 프로세스: `n5-retrieval` **failed exit=1** (uptime 9h37m 후 사망 — 마지막 로그 줄은 Windows 콘솔 인코딩 깨짐 + Y/N 프롬프트; 로그 [1020]까지 정상 진행, `islamic_states`까지 완료). 재개 시 동일 명령(기존 파일 skip, 멱등).
- preview 서버: 사용자 기원 추정, 보존.

## 3. 체크포인트 일관성

- contexts 8,467 전수 accounted, 누락/중복 0 → 체크포인트 무손상.
- 코퍼스 1,050개는 version 1 schema (이전 감사와 동일 규칙, skip 기반 멱등 재개).
- lock 없음.

## 4. 잔여 큐 (실측, §12 Phase C/D 입력)

```text
Entity corpus retrieval:   1,845 pending (+809 mapping-review 별도)
Context union/authoring:   136 AUTHORING_PENDING + 622 AUTHORING_IN_PROGRESS(재검증)
Mapping review 격리분:     2,090 contexts / 809 entities
Source retrieval pending:  4,936 contexts (상위 엔티티 수집 완료 시 자동 해소)
```

재개 명령은 R1 보고 §7과 동일 (멱등): `retrieve-entity-sources.ts --all` → `status.ts` → `build-contexts.ts` → union-authoring/chunk-authoring → `audit-coverage.ts` → `build-runtime-index.ts`.
