# WO-N5-R1 — 00. Resume State (실제 중단 원인·체크포인트 대조)

Date: 2026-09-08 (재개 세션 시작 시 실측)

## 1. 재지시 이후 실제 실행 이력

- WO-N5 최초 세션(2026-09-07~08)의 배치 실행은 세션 내 백그라운드 잡으로 수행되었고, 세션 종료와 함께 프로세스도 종료되었다. 잡 로그(세션 기록) 기준:
  - 수락 엔티티 5개(france, spain, hungary, namibia, ottoman_empire) 수동 검색 완료 — 잡 bg_4, 소요 약 21분, exit 0.
  - 전체 큐 배치 1차(bg_6, `--all --limit 25`) — 3600s 타임아웃 클램프 후 정상 종료 로그 `retrieved 25, skipped(existing/offset) 0`, exit 0. 종료 사유: 잡 타임아웃(세션 정책), 체크포인트 손실 없음.
- **세션 종료 후 살아남은 프로세스 없음.** 현재 실행 중인 node 프로세스 2개는 모두 preview 서버(`npm run preview -- --port 5437`, PID 7528/12080)로 N5 파이프라인과 무관 — 사용자/타 세션 기원으로 보이며 **보존함**(재시작하지 않음, port 4173의 이전 서버는 종료됨).
- 토큰 부족 자체는 세션 로그상 이전 세션 종료 사유로 기록되어 있으나, 배치 잡 자체는 exit 0으로 체크포인트 완료 상태로 끝났다. 프로세스 강제 종료 흔적·레이트리밋 429 기록 없음(로그에 재시도 없음).

## 2. 디스크 실측 vs 최근 보고 (재산정)

| 항목 | 최근 보고 | 디스크 실측 (이 세션) | 비고 |
|---|---:|---:|---|
| Entity registry | 3,004 | 3,004 | 일치 |
| Entity–Time contexts (v2) | 8,467 | 8,467 | 일치 |
| 코퍼스 검색 완료 Entity | 42 | **30** | **이전 보고 과대계상 정정**: 17(=5 수락+12 배치 중간 스냅샷)에 배치 25를 더해 42로 표기했으나, 17이 이미 bg_6 진행분을 포함한 스냅샷이었다. 실제 최종 30개 (`data/research/n5/sources/` 파일 수) |
| 승인 Narrative (runtime) | 646 | 646 | 일치 (context 검증 필드 기준 집계) |
| 잔여 저자화 | 7,821 | 7,821 | 8,467 − 646 |
| PROBABLE Cause 인간검토 대기 | 2 | 2 | N3/N4 계속 |
| 매핑 이슈 | 54건 보고 | 미재집계 | 배치 1차에서 잘못된 페이지 매핑 다수 라이브 적발(ache→Pain 등) → non-CONFIRMED 코퍼스 레저 격리 게이트 이미 적용 |
| 테스트 | 388/388 | 미재실행(이 세션에서 재검증 예정) | |

## 3. 체크포인트 일관성

- 소스 코퍼스 30개 모두 파싱 가능(version 1 schema), 수락 5개 + 배치 25개(a_* ~ achires).
- entity-time 컨텍스트 v2 지문(fingerprint) 이월 규칙 정상 — 코퍼스 추가로 무효화된 컨텍스트만 재저자화 대상이 됨.
- 런타임 인덱스: 3,004 entities / 8,467 contexts / 646 approved — 컨텍스트 파일과 대조 일치.
- 실행 잠금(lock) 없음 — 동시 writer 충돌 위험 없음.

## 4. 재개 방법 (확정된 명령)

```bash
# 코퍼스 수집 (재개 가능, 기존 파일 skip)
npx tsx scripts/research-n5/retrieve-entity-sources.ts --all --limit <N>
# 합집합 재구축 + 무효화 이월
npx tsx scripts/research-n5/build-contexts.ts
# 런타임 인덱스 배포
npx tsx scripts/research-n4/build-runtime-index.ts
# 저자화: union-authoring build → 청크 → draft → seal (chunk-authoring.ts)
```

## 5. UNKNOWN 항목

- preview 5437 서버의 기원(사용자 직접 실행으로 추정) — 세션 로그 밖이라 UNKNOWN. 정상 응답(200) 확인, 보존.
- 이전 세션 종료 시점의 정확한 토큰 계측값 — 세션 로그 밖, UNKNOWN (파이프라인 상태에는 영향 없음).
