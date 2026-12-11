# WO-N5-R2 — 03. Resume Checkpoint & Queue

Date: 2026-09-11.

## 1. 사용 체크포인트

- 코퍼스: 파일 존재 자체가 체크포인트 (version 1 schema, 기존 파일 skip). 재개 명령 `npx tsx scripts/research-n5/retrieve-entity-sources.ts --all` — 기존 1,050개 skip 후 신규만 수집. 멱등 확인: 재시작 시 `[1] israel ... FETCHED`부터 이어서 처리.
- 컨텍스트: 8,467 전수 accounted (missing 0, duplicate 0). 승인 683 유지.
- 저자화: 청크 존재 = AUTHORING_IN_PROGRESS (622개 컨텍스트, 프롬프트 1,544 중 draft 340). 신규 저자화는 기존 청크/스킵 존중(재작성 없이 미작성 청크만).

## 2. 실제 큐 (`remaining-queue.json`, 2026-09-11 실측)

```text
Entity corpus retrieval-pending:   1,954  (기존 파일 skip, ~2.1/min → 약 15h, LLM 불사용)
Entity corpus mapping-review:        855  (corpus 있으나 매핑 미확정 — 격리, override 복구 선행)
Context AUTHORING_PENDING:           136  (pack 없음 — union-authoring build 후 chunk)
Context AUTHORING_IN_PROGRESS:       622  (pack+chunk 있음 — draft 1,204 잔여)
Context MAPPING_REVIEW_REQUIRED:   2,090  (매핑 격리 게이트 유지)
Context SOURCE_RETRIEVAL_PENDING:  4,936  (상위 엔티티 수집 완료로 자동 해소)
APPROVED_DEPLOYED:                   683
```

- `entityRetrievalPending`(1,954)은 corpus 미보유 엔티티 전체. status.ts의 엔티티 단계값 RETRIEVAL_PENDING 1,845 + AUTHORING_PENDING(엔티티) 161 = 동일 모집단의 stage 구분 차이.

## 3. 실행 중인 감독 프로세스

- `n5-retrieval`: hub supervised, detached, restart on-failure. 2s/request rate limit 준수. 세션 종료 후에도 생존.

## 4. 순서 결정 (무효화 방지)

컨텍스트는 엔티티 단위이므로, **이미 코퍼스가 있는 엔티티의 622+136 컨텍스트 저자화는 수집 진행과 무관하게 안정** (다른 엔티티의 코퍼스 추가는 이들 컨텍스트 fingerprint를 바꾸지 않음). 따라서 R1의 "수집 완료 후 일괄 저자화" 순서를 완화하여, 저자화(worker 2)와 수집(detached, LLM 불사용)을 병행한다. 컨텍스트 무효화는 해당 엔티티의 코퍼스가 새로 도착하는 시점에만 발생하며, 그 경우 레저 규칙에 따라 재저자화 대상으로 이월된다.
