# Project Alexandria / History Atlas
## OMP Work Order — WO-C1-HF1 Narrative Enrichment & Placeholder Elimination v0.1

### 0. 목적
WO-C1 결과에서 다수 Narrative가 `Narrative for the change is not researched.`라는 placeholder로 표시되는 문제를 수정한다.

History Atlas의 Narrative는 별도의 “조사 완료 여부” 필드가 아니다. 다음 자료를 사람이 읽기 쉬운 역사 설명으로 조합한 결과다.

**Observation + Change + (검증된 Cause/Event) + Source Evidence → Narrative**

Cause가 아직 조사되지 않았더라도 Narrative는 반드시 존재해야 한다.

---

## 1. 고정 원칙

모든 displayable valid Change에 대해 **user-facing Narrative coverage = 100%**가 되어야 한다.

다음 문자열은 최종 Narrative로 금지한다.

- Narrative for the change is not researched.
- Narrative not researched.
- Not researched.
- No narrative available.
- N/A / TBD

`NOT_RESEARCHED` 등은 DATA의 research status로만 표시한다.

---

## 2. Narrative의 재료와 우선순위

### Level A — valid Change이면 항상 사용
- entity/polity name
- observation interval
- change type
- area before/after
- area added/lost/net change
- centroid shift
- 신뢰성 있게 계산 가능한 affected region/direction
- 지도에서 실제 관측되는 변화

이 정보만으로도 **Change-only Narrative**를 생성한다.

### Level B — 존재하고 검증된 경우 추가
- linked Event
- event name/date
- direct Cause
- mechanism
- cause status/confidence

### Level C — 존재하는 경우 추가
- History Atlas SourceEvidence
- Wikidata 구조화 사실
- Wikipedia 역사 설명
- Cause pipeline에서 확보한 기타 신뢰 가능한 역사자료

외부 source 문장을 그대로 복사하지 말고 History Atlas용 설명으로 구성한다.

---

## 3. Narrative Mode

### A. CAUSE_SUPPORTED
Cause가 CONFIRMED 또는 충분한 근거를 가진 PROBABLE인 경우.

순서:
1. 무엇이 변했는가
2. 언제 변했는가
3. 어떤 사건/직접 원인이 있었는가
4. 그 사건이 어떤 mechanism으로 변화로 이어졌는가
5. 지도상의 변화가 무엇을 의미하는가

목표 길이: 일반적으로 70–120 words, 중요한 사건은 약 150 words까지.

CONFIRMED는 사실형 문장 가능. PROBABLE은 `available evidence indicates`, `probably associated with` 등 불확실성을 명시한다.

### B. CHANGE_ONLY
Cause가 UNKNOWN, NOT_RESEARCHED, 또는 신뢰할 원인이 없는 경우.

그래도 반드시 Observation + Change를 설명한다.

예:
> Between 200 and 250 CE, the observed territory of the Roman Empire is smaller than in the preceding History Atlas state. The spatial comparison records a territorial contraction of approximately [X km²], with [reliable spatial detail if available]. History Atlas therefore records this transition as a territorial contraction. The direct historical cause of this mapped transition has not yet been established.

research status에 따라 마지막 표현을 구분한다.

- `NOT_RESEARCHED`: “The direct cause of this transition has not yet been researched.”
- `SEARCHED_NO_RELIABLE_CAUSE_FOUND`: “The available research has not yet established a reliable direct cause for this transition.”

### C. DISPUTED_CAUSE
상충하는 사료/해석이 있는 경우 특정 원인을 사실로 확정하지 않는다. 관측 Change를 먼저 설명하고, 직접 원인에 대한 source disagreement를 명시한다.

---

## 4. 인식론적 안전장치

다음을 절대 자동 등치하지 않는다.

- temporal overlap ≠ causation
- nearby war ≠ cause
- expansion ≠ conquest
- contraction ≠ military defeat
- APPEARANCE ≠ FOUNDATION
- OBSERVATION_END ≠ DISSOLUTION

직접 Cause는 source evidence가 있을 때만 Narrative에 역사적 원인으로 서술한다.

Driver/Theory(경제·종교·전략적 동기·제국의 야망 등)를 이번 WO에서 도입하지 않는다.

---

## 5. Narrative Record

최소 필드:

```text
narrative_id
change_id
narrative_mode
headline
summary_text
generated_from_record_ids
source_evidence_ids
cause_status
research_status
verification_status
word_count
```

`narrative_mode`:
- CAUSE_SUPPORTED
- CHANGE_ONLY
- DISPUTED_CAUSE

`verification_status`:
- VERIFIED
- REQUIRES_REVIEW

Narrative가 어떤 Observation/Change/Cause/Event/Evidence에서 생성되었는지 추적 가능해야 한다.

---

## 6. 200-Change PoC 보강

기존 WO-C1의 200-change Cause research 결과를 버리지 않는다.

200개 모두 다시 Narrative를 생성한다.

- Cause/Event/Evidence가 있는 record → CAUSE_SUPPORTED
- Cause가 미확인/미조사 → CHANGE_ONLY
- 상충 → DISPUTED_CAUSE

필수 결과:
`placeholder narratives = 0`
`Narrative coverage = 100%`

보고:
- PoC total
- CAUSE_SUPPORTED count
- CHANGE_ONLY count
- DISPUTED_CAUSE count
- source-evidence-backed count
- REQUIRES_REVIEW count
- placeholder count

---

## 7. 전체 displayable Change에도 적용

200개 PoC에만 적용하지 않는다.

현재 displayable valid Change 전체에 fallback Narrative를 생성한다.

```text
all displayable Changes
 ├─ Cause supported → richer source-grounded Narrative
 └─ Cause unavailable/unresearched → Observation/Change Narrative + explicit uncertainty
```

Cause DB가 아직 미완성이어도 사용자에게 보이는 Narrative는 빈칸/placeholder가 없어야 한다.

단, 이번 hotfix에서 전체 Change에 대해 새롭게 웹 Cause research를 수행하라는 뜻은 아니다. 기존 정보가 없는 record는 CHANGE_ONLY로 처리한다.

---

## 8. UI

현재 승인된 구조를 유지한다.

```text
LEFT scroll panel
  NARRATIVE
  ↓
  DATA
  ↓
  SOURCES

CENTER
  Cesium Globe

RIGHT
  Vertical Time Selection Bar
```

Narrative가 가장 먼저 보인다.

DATA에는 research 상태를 명시한다.

예:
```text
CAUSE
Type             UNKNOWN
Status           UNKNOWN
Research status  NOT_RESEARCHED
```

Narrative 본문에는 DB 내부 ID, geometry_ref, K2, derivation_allowed 같은 기계 필드를 노출하지 않는다.

---

## 9. Sources

기존 WO-C1 정책 유지:

- Wikipedia/Wikidata는 hyperlink
- 기본 클릭은 History Atlas 내부 Source Viewer
- 현재 historyatlas.net 화면을 외부 사이트로 전환하지 않음
- globe/year/entity/change/panel context 유지
- Viewer 내부에서만 `View original ... ↗`를 제공하고 새 탭으로 열 수 있음

CHANGE_ONLY Narrative에서는 Observation/Entity source가 있으면 Sources에 표시할 수 있다.

단, entity-level Wikipedia 링크가 Cause를 증명하는 것처럼 표시하지 않는다.

---

## 10. 구현 방식

가능한 한 deterministic/source-bounded composition을 사용한다.

```text
Change ID
 → Observation
 → Change
 → Cause/Event (if supported)
 → SourceEvidence (if available)
 → Narrative payload
 → Narrative renderer
```

WO-C1에 LLM이 없다면 이 hotfix 때문에 LLM/RAG를 새로 도입하지 않는다.

없는 역사 사실을 생성하지 않는다.

---

## 11. Headline

가능한 factual headline:
- Territorial expansion, 101–106 CE
- Territorial contraction, 200–250 CE
- Partition of [Entity], [year]
- Territorial change following [Event]

근거 없는 해석형 headline 금지:
- The Fall of an Empire
- The Beginning of Decline
- Imperial Ambition
- A Turning Point in History

---

## 12. 테스트

최소 자동 테스트:

1. valid Change + NOT_RESEARCHED → non-placeholder Narrative
2. valid Change + UNKNOWN → non-placeholder Narrative
3. SEARCHED_NO_RELIABLE_CAUSE_FOUND → non-placeholder Narrative
4. CONFIRMED Cause + evidence → CAUSE_SUPPORTED
5. PROBABLE → qualified wording
6. DISPUTED → definitive causal assertion 없음
7. Cause 없음 → invented event 없음
8. APPEARANCE만으로 FOUNDATION claim 없음
9. OBSERVATION_END만으로 DISSOLUTION claim 없음
10. temporal overlap만으로 causal wording 없음
11. source_evidence_ids traceability
12. Narrative → Data → Sources 순서 유지
13. Wikipedia/Wikidata internal viewer regression 없음
14. 금지 placeholder 문자열을 hard-fail하는 테스트

---

## 13. Acceptance Criteria

PASS 조건:

```text
user-facing placeholder Narrative count = 0
200-change PoC Narrative coverage = 100%
all displayable valid Change Narrative coverage = 100%
unsupported causal assertions = 0
cause uncertainty correctly represented = 100%

unit tests = PASS
integration tests = PASS
typecheck = PASS
lint = 0 errors
build = PASS
browser smoke = PASS
```

Visual QA는 최소 다음 사례를 실제 화면으로 확인:
- CONFIRMED
- PROBABLE
- UNKNOWN / NOT_RESEARCHED
- SEARCHED_NO_RELIABLE_CAUSE_FOUND
- DISPUTED (존재 시)

---

## 14. Regression / Scope Guard

하지 말 것:
- left panel 위치 변경
- right Time Bar 이동/수평화
- Cesium architecture rewrite
- polygon geometry 변경
- K2 Change semantics 변경
- derivation gate 완화
- Driver/Theory 추가
- W1 시작
- RAG/Ask History Atlas 시작
- 전체 Change의 신규 Cause web research

---

## 15. OMP 최종 보고 형식

```text
WO-C1-HF1 STATUS: PASS / FAIL / PARTIAL

1. Root cause of placeholder Narratives
2. Narrative architecture implemented
3. Total displayable Change count
4. Narrative coverage before → after
5. Narrative mode counts
6. 200-change PoC results
7. Cause-status wording validation
8. Unsupported-causality audit
9. Source/provenance traceability
10. UI regression results
11. Test/typecheck/lint/build results
12. Representative Narrative examples
13. Files changed
14. Known limitations
```

정확한 숫자를 제시한다.

대표 Narrative 예시:
- Cause-supported 1개 이상
- CHANGE_ONLY / NOT_RESEARCHED 1개 이상
- searched-but-UNKNOWN 1개 이상
- PROBABLE 또는 DISPUTED가 있으면 1개 이상

---

## 16. OMP Execution Prompt

Implement **WO-C1-HF1 Narrative Enrichment & Placeholder Elimination v0.1**.

The current implementation incorrectly uses `Narrative for the change is not researched.` as the user-facing Narrative for many records.

Correct the architecture.

Narrative is a human-readable rendering of the best currently available History Atlas knowledge:

**Observation + Change + Cause/Event when supported + SourceEvidence → Narrative**

Every displayable valid Change must have a useful Narrative.

If Cause is not researched or remains UNKNOWN, generate a truthful CHANGE_ONLY Narrative from Observation + Change and explicitly state the uncertainty. Never invent an event or cause.

Use the existing 200-change Cause PoC to create richer source-grounded Narratives where evidence exists.

Preserve:
- LEFT continuous scroll panel: Narrative → Data → Sources
- CENTER Cesium globe
- RIGHT vertical Time Selection Bar
- internal Wikipedia/Wikidata Source Viewer
- semantic/provenance/geometry safety gates

Do not add Driver, Theory, LLM, RAG, or W1.

**Required final invariant: user-facing placeholder Narrative count = 0.**

Think in decades. Build in days.
History has coordinates.
