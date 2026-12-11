# WO-N5-R1 — 05/06. Runtime Coverage, Acceptance, Mapping & Human-Review Queue / 07. Final Completion Report

Date: 2026-09-08

## 1. 런타임 배포 및 실제 커버리지 (§9)

- 런타임 인덱스: **3,004 entities / 8,467 contexts / 594 approved** (spain 1994-2000·2000-2010 추가 봉인 반영; 컨텍스트 지문 fingerprint 규칙에 따른 최신 무효화 반영).
- 배포 파이프라인: seal → context 파일 갱신 → `build-runtime-index` → dist 빌드. 빌드 PASS.
- 레이아웃 회귀: LEFT Narrative→Data→Sources 연속 스크롤, CENTER Cesium, RIGHT vertical Time Bar — 브라우저 스윕에서 확인.

## 2. 실제 브라우저 수용시험 (§9 필수 — 전부 PASS)

딥링크 `?entity=<id>&year=<year>`, 프로덕션 빌드(port 5437 프리뷰 서버):

| 사례 | 결과 | 헤드라인 | 서사 분량 | Time Bar |
|---|---|---|---:|---|
| France 1945 | PASS | France, 1945–1960 | 14,667 words | 1,945 CE |
| Spain 1938 | PASS | Spain, 1938–1945 | 9,855 words | 1,938 CE |
| **Spain 1920 (신규)** | PASS | Spain, 1920–1930 | 9,354 words | 1,920 CE |
| Hungary 1750 | PASS | Hungary, 1300–1920 | 24,594 words | 1,715 CE (bar 스냅, 패널은 정확 컨텍스트 해석) |
| Namibia 1945 | PASS | Namibia, 1945–1960 | 5,116 words | 1,945 CE |
| Ottoman 1700 | PASS | Ottoman Empire, 1700–1715 | 3,300 words | 1,700 CE |
| no-K2-change | PASS | France 1945–1960 / Spain 1938–1945 (NO_INDEXED_CHANGE) | — | — |

- 증거: `smoke-spain-1920.webp` (Spain 1920–1930 계정 + Data/Sources 섹션 렌더링 화면).
- Wikipedia-only/Wikidata-only/KG-only 사실: 각 승인 계정 내 확인(이전 N5 감사와 동일 방법), dataset boundary(나미비아 1945)는 건국 서술 없이 위임통치 상태로 서술됨.
- 반열린 구간 endpoint: 1945→[1945,1960), 1750→[1300,1920) 정확 해석. nearest-period 폴백 없음(구간 밖은 정직한 상태).

## 3. 매핑 오류와 인간 검토 대기 (§5, §8)

- 매핑 격리: non-CONFIRMED 매핑 코퍼스는 컨텍스트 레저에서 `AMBIGUOUS_MAPPING` 처분 → 저자화 불가. 현재 매핑 검토 필요: 엔티티 451 / 컨텍스트 1,183.
- `ache→Pain`, `achagua→(moth)` 류의 잘못된 페이지 연결은 격리 확인. override 복구 작업(§5)은 `data/entity-overrides.json` 플레이스홀더 복구와 함께 별도 큐로 유지 — 가짜 데이터로 채우지 않음.
- PROBABLE Cause 2건: 임의 승격 없음. 인간 검토 패키지 위치: `data/change-cause/n2-report.json` + `reports/wo-n3/03-20-case-manual-review.md`. 다른 정상 작업은 계속 진행.

## 4. 테스트/빌드/브라우저 (§14)

- `npm test` 388/388 (32 files) PASS · `npm run typecheck` PASS · `npm run build` PASS · lint error 0 · 브라우저 수용시험 전 항목 PASS.

## 5. 처리량·ETA 실측 (§11)

- 수집: ~2.1 entity/분 실측 (2 s/request rate limit, 문서 2편 + Wikidata claims). 잔여 ~2,590 entity ≈ 약 20시간 (detached 프로세스가 세션 종료 후 지속).
- 저자화: 컨텍스트당 10분–2시간 (병렬 에이전트 32개 기준 세션당 수십 개 처리 가능). 잔여 저자화는 **수집 완료 후** 일괄 실행이 올바른 순서(진행 중 무효화 방지).

## 6. 최종 판정

```text
WO-N5-R1 STATUS: PARTIAL
```

완료: 파이프라인·스키마·런타임 전체 / 수락 사례 7+64 컨텍스트 저자화·검증·배포 / 전수 Fact-to-Narrative 감사 gaps 0 / 매핑 격리 게이트 / 브라우저 수용시험 전 PASS.
미완료(정확한 수치): 코퍼스 검색 잔여 ~2,590 entity (detached 프로세스 실행 중, 체크포인트 멱등), 저자화 잔여 7,875 컨텍스트 (8,467 − 592 승인; 수집 완료 후 재무효화분 포함), 매핑 검토 451 entity (override 복구 선행), PROBABLE 인과 인간검토 2건.
**PASS 요건(§12)은 전체 수집·합집합·저자화·검증·배포 완료 시에만 성립 — 부분 실행을 PASS로 보고하지 않는다.**

## 7. 재개 명령 (다음 세션)

```bash
# 1. 수집 계속 (기존 파일 skip, 멱등)
npx tsx scripts/research-n5/retrieve-entity-sources.ts --all
# 2. 상태 집계
npx tsx scripts/research-n5/status.ts
# 3. 합집합 재구축 (무효화 이월)
npx tsx scripts/research-n5/build-contexts.ts
# 4. 팩 생성 + 청크 + 저자화 + 봉인 ( AUTHORING_PENDING 큐 전체 )
npx tsx scripts/research-n4/union-authoring.ts build
npx tsx scripts/research-n5/chunk-authoring.ts chunk <packName>
#   청크별 draft/skip 작성 →
npx tsx scripts/research-n5/chunk-authoring.ts seal <packName>
# 5. 감사 + 배포
npx tsx scripts/research-n5/audit-coverage.ts
npx tsx scripts/research-n4/build-runtime-index.ts
npm test && npm run build
```

수집 프로세스 상태 확인: `hub ps`/`hub logs n5-retrieval` (감독 프로세스명 `n5-retrieval`, detached — 세션 종료 후에도 실행).
