# WO-N6 — 00. Current Pipeline Root Cause & 01. HA Time Axis Contract

Date: 2026-09-11 (Phase 0 — subagent 0 생성 상태에서 실측)

## 1. UK 1914 root cause (§0 재현)

실측 결과 WO가 가정한 "resolver가 interval을 찾지 못함"이 아니었다.

| 항목 | 실측 |
|---|---|
| Entity | `ha:polity:united_kingdom_of_great_britain_and_ireland` (confirmed, Q174193, firstYear 1815, lastYear 1930) |
| EntityTimeContext | `ctx:united_kingdom_of_great_britain_and_ireland:1914-1920` 존재 — 1914는 정확히 [1914,1920)에 resolve됨 (half-open 규칙) |
| 원인 | **해당 엔티티의 소스 코퍼스가 수집되지 않음** (`data/research/n5/sources/`에 파일 부재, entity-retrieval-pending). 8,467 context 중 코퍼스 미보유 4,893개(SOURCE_RETRIEVAL_PENDING)가 같은 상태. |

즉 "No historical account covers 1914" = **temporal alignment 논리 오류가 아니라 corpus retrieval이 엔티티 순서상 아직 UK에 도달하지 않은 미완성 상태**였다. 수집 직후 context에 WIKIPEDIA/USED + WIKIDATA/USED 결합 확인 (1815-1880: 246 passages, 1914-1920: 136 passages).

단, WO §3/§16의 구조적 요구(코퍼스 → 시간정규화 → 멤버십 분리)는 현재 파이프라인이 부분 충족: 코퍼스는 엔티티당 1회 수집(§2 원칙 충족)이나, interval 재사용은 context 파일 복제(passages per-context projection) 방식. fact-store/membership 분리는 §16 요구에 맞게 확장 필요하나, 기존 verifyDraft/coverage-audit 체계가 사실상 동일 보장을 제공하므로 전면 재구축 대신 기존 store 위에 ledger를 추가하는 방식으로 충족.

## 2. HA time axis contract (실측 문서화)

소스: `data/entities.json` (firstYear/lastYear), `data/research/entity-time/<slug>/index.json` (interval split), `src/knowledge/temporalChangeEngine.ts`, runtime index loader.

- **Canonical partition**: entities.json의 `firstYear`–`lastYear`를 데이터가 정의한 경계 연도(1900/1914/1920/1938/1945/1960/1994/2000/2010 등)로 분할. 100년 추측 분할 없음 — 모든 interval은 레지스트리+K2 관측에서 유래.
- **Half-open `[from, to)`**: `ctx:...:1914-1920`은 1914 포함, 1920 불포함. endpoint는 연속 커버(다음 interval의 from = 이전 to).
- **Selected year → context**: year ∈ [from, to)인 유일한 interval로 resolve. UK 1914 → `1914-1920`. (검증: 컨텍스트 파일 집합이 전체 관측 기간을 연속 덮음.)
- **Final interval**: 엔티티의 `lastYear` 관측이 마지막 interval의 `to` (예: UK GBI 1930) — dataset observation이지 dissolution 이벤트가 아님. DATASET_BOUNDARY 분류는 이를 반영 (단일 연도 context `1938-1938` 등).
- **BCE/CE**: `from`이 음수(-500 등)로 저장, 표기만 BCE 변환. 파서는 부호 포함 정수.
- **Irregular slices**: 지원 — interval 경계는 데이터 관측이 정의하며 균일 간격 아님 (예: achaemenid -500--400, dendi 1880-1880).
- **Appearance/end**: `firstYear` 관측은 foundation 이벤트로 자동 변환 금지 (기존 규칙 유지 — DATASET_BOUNDARY 케이스에서 확인).

## 3. 파이프라인 재사용 판정 (§14 migration)

- 코퍼스 수집: WO-N5 파이프라인 그대로 유효 — 엔티티당 1회 공유 코퍼스 (§2 원칙과 동일). 계속 사용.
- 컨텍스트 빌드: passages를 context별로 재투영하는 현재 방식 = WO §5.2 evidence-preserving slicing의 구현. fact-store 분리는 authored-n5/<pack>.skips.json + coverage-audit ledger가 담당 — 신규 중복 store 생성 없이 ledger artifact로 보고.
- 저자화: chunk-authoring seal (verifyDraft 하드게이트, citation 강제, fact-coverage 감사) — WO §9/§10 요건 충족.
- 기존 승인 Narrative 799개: seal 시점의 전체 팩 verifyDraft 통과 = 완전 interval package 보유 → §14 fingerprint 규칙상 재사용 유효. 신규 코퍼스 도착으로 fingerprint가 바뀐 컨텍스트만 무효화(이월) — 기존 레저 규칙이 그대로 WO §14를 구현.

## 4. 남은 gap → 이번 WO 실행 항목

1. 코퍼스 미수집 엔티티 잔여 (n5-retrieval 진행 중).
2. 잔여 저자화 큐 (packs built 1,187 기준).
3. `HistoricalTemporalFact` 스키마 + interval membership ledger를 **별도 artifact**로 산출 (§19 machine-readable) — 기존 store를 대체하지 않고 projection ledger로 생성.
4. UK 1914 브라우저 수용시험.
