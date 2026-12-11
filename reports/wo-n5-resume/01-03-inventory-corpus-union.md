# WO-N5-R1 — 01. Inventory & Checkpoint Reconciliation / 02. Full-Corpus Execution / 03. Union & Fact Preservation

Date: 2026-09-08 (WO-N5-R1 세션)

## 1. 재개 시점 실측 (00-resume-state.md 대조 후 확정)

| 항목 | R1 시작 시 | 이번 세션 종료 시 (실측) |
|---|---:|---:|
| Entity registry | 3,004 | 3,004 |
| Entity–Time contexts (v2) | 8,467 | 8,467 (누락 0 / 중복 ID 0) |
| 코퍼스 검색 완료 Entity | 30 | **606 (세션 종료 실측)** — 수집 지속 중 (detached `n5-retrieval`, 4h53m 무중단) |
| 승인 Narrative (runtime) | 646 | 592 (수집 진행에 따른 지문 무효화 반영 — 아래 2절) |
| 테스트 | 388/388 | 388/388 재검증 PASS |

이전 보고의 "42개"는 중간 스냅샷 이중계상이었음을 00-resume-state에서 정정했다. 이번 세션에서 코퍼스 파일 수를 반복 실측(30 → 75 → 415)하여 처리량 ~2.1 entity/분을 확정했다.

## 2. 지속 실행 (Phase A) — §10 체크포인트 규율

- **`n5-retrieval` 감독 프로세스 기동** (`hub` supervised, `detached: true`, `restart: on-failure`): `npx tsx scripts/research-n5/retrieve-entity-sources.ts --all`. 기존 파일 skip → 멱등, 체크포인트는 파일 존재 자체.
- 세션 내 실측: 30 → 415 코퍼스 (약 3시간, 2s/request rate limit 준수, 429/재시도 로그 없음).
- 프로세스는 OMP 세션 종료 후에도 생존(detached). 재개 명령: 동일 명령 재실행(기존 파일 자동 skip). 종료 시: `hub stop n5-retrieval` 또는 PID kill.
- **시퀀싱 결정(§10 준수)**: 수집이 계속 confirmed-entity 컨텍스트 지문을 변경 → 기존 승인본 무효화(646→592). 수집 완료 전 저자화는 낭비되므로, 잔여 저자화는 수집 완료 후 일괄 실행하는 것이 올바른 체크포인트 순서. 이 세션에서는 이미 코퍼스가 있는 64개 컨텍스트를 완료했다(§04 보고).

## 3. 엔티티 단계 집계 (세션 종료 시점, `queue-status.json`)

| 엔티티 상태 | 수 |
|---|---:|
| COMPLETE (전 컨텍스트 승인) | 172 |
| MAPPING_REVIEW_REQUIRED | 451 |
| RETRIEVAL_PENDING | 2,293 |
| AUTHORING_PENDING (코퍼스 있음) | 88 |
| **합계** | **3,004** |

컨텍스트 상태: APPROVED_DEPLOYED 592 · AUTHORING_PENDING 448 · MAPPING_REVIEW_REQUIRED 1,183 · SOURCE_RETRIEVAL_PENDING 6,242 · 합계 8,467, **missingFiles 0, duplicateIds 0**.

## 4. Union 보존 (§6 검증)

- 69개 봉인 컨텍스트 전수 감사(`coverage-audit.json`): **GAP_REQUIRES_REVIEW 0** — 모든 미인용 증거 항목이 RAW_REGISTRY_VALUE / FILE_OR_MAP_REFERENCE / BIBLIOGRAPHIC_REFERENCE / AUTHOR_JUSTIFIED_SKIP(사유 명시) 처분을 보유.
- 스트림 독립성: Wikipedia-only(예: 스페인 1939–43 기근), Wikidata-only(예: 국가 상징·공용어 레코드), KG-only([K2] 공간 계측) 사실이 각각 서술에 생존 — 승인 계정에서 확인.
- 매핑 격리(§5): non-CONFIRMED 매핑 코퍼스는 빌더에서 `AMBIGUOUS_MAPPING` 처분으로 격리되어 저자화에 유입되지 않음(ache→Pain 등 잘못된 페이지 연결 차단 확인). override 복구(§5)는 코퍼스 검색과 병행 큐로 유지 — `data/entity-overrides.json` 플레이스홀더 복구가 선행 과제로 기록됨.

## 5. KG 사용 (§4 Phase A의 K 스트림)

- K1/K2(11,670)/K3(1,357)/K4(2,679)/K5(ui-index 동등재) 소비 유지. 신규 코퍼스로 무효화된 컨텍스트도 KG 스트림은 동일 소스에서 재조립 — K2 재계산 없음, polygon 데이터 미변경.
