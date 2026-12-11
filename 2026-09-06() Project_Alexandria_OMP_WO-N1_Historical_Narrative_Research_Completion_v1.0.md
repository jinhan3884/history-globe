# Project Alexandria / History Atlas
## OMP WO-N1 — Historical Narrative Research & Completion v1.0
### OBSERVATION → CHANGE → CAUSE → DRIVER → NARRATIVE

**This WO supersedes WO-C1/HF1 Narrative rules where they conflict.**

## 0. 문제와 목표
현재 `Narrative for the change is not researched.` 같은 결과는 실패다. Narrative는 단순 polygon 설명이나 research-status 출력이 아니라, 역사적 변화 하나를 다음 순서로 설명하는 **research product**다.

**OBSERVATION → CHANGE → CAUSE → DRIVER → NARRATIVE**

**Observation, Change, Cause는 모든 완성 Narrative의 필수요소다.** Driver도 반드시 조사/check하되, 신뢰할 근거가 없으면 UNKNOWN일 수 있다. `Cause=NOT_RESEARCHED`인 레코드는 완료로 인정하지 않는다.

## 1. OBSERVATION — 필수
질문: **무엇이 존재했는가?**

실제 History Atlas before/after polygon과 entity/time을 사용한다:
- entity
- observation_before / observation_after
- observation interval
- area before/after
- 신뢰 가능한 spatial extent/region

Observation은 측정값이다. 원인을 여기서 추론하지 않는다.

## 2. CHANGE — 필수
질문: **무엇이 변했는가?**

검증된 K2/History Atlas transition을 사용:
- EXPANSION
- CONTRACTION
- MIXED_CHANGE
- FRAGMENTATION
- MERGER
- APPEARANCE
- DISSOLUTION(역사자료로 확인될 때)
- OBSERVATION_END
- STABLE

가능하면 area added/lost/net, relative change, centroid shift, affected region을 포함한다.

## 3. CAUSE — 필수이며 반드시 조사
질문: **그 변화의 직접적인 역사적 원인은 무엇인가?**

예:
- WAR_CONQUEST
- TREATY_CESSION
- ANNEXATION
- SUCCESSION
- DYNASTIC_UNION
- SECESSION / INDEPENDENCE
- CIVIL_WAR / REVOLUTION
- COLONIZATION / DECOLONIZATION
- FEDERATION / UNIFICATION
- PARTITION / DISSOLUTION
- OTHER
- UNKNOWN_AFTER_RESEARCH

현재 Cause가 `NOT_RESEARCHED`, `UNKNOWN`, null, missing이면 그대로 Narrative를 만들지 말고 **실제 source research를 수행**한다.

연구 순서:
1. 기존 History Atlas evidence/K3/K4
2. Wikidata — entity/event/date/relationship discovery
3. Wikipedia — history/war/treaty/conquest/annexation/independence/aftermath 등 관련 문서
4. 필요시 Britannica, academic paper/book, university/reference DB, archive/official historical source
5. cross-check
6. Cause 결정 및 evidence 저장

실제 조사 후에도 직접 원인을 신뢰성 있게 특정하지 못한 경우에만:
`UNKNOWN_AFTER_RESEARCH + SEARCHED_NO_RELIABLE_CAUSE_FOUND`

**NOT_RESEARCHED는 published/complete Narrative에서 0개여야 한다.**

## 4. DRIVER — 조사/check, 근거 있을 때 Narrative에 포함
질문: **그 Cause/Event는 왜 발생했는가?**

Cause보다 한 단계 깊은 맥락:
- STRATEGIC_SECURITY
- POLITICAL
- DYNASTIC
- ECONOMIC
- RELIGIOUS
- ETHNIC_NATIONAL
- COLONIAL
- INTERNAL_INSTABILITY
- EXTERNAL_PRESSURE
- RESOURCE
- OTHER
- UNKNOWN

Driver는 source-grounded이어야 한다. `war → resource`, `expansion → imperial ambition`, `contraction → weakness` 같은 자동추론 금지.

Driver status:
`SUPPORTED / PROBABLE / DISPUTED / UNKNOWN`

Driver는 200개 모두 조사/check하되, 근거가 없으면 UNKNOWN 가능하다.

## 5. Narrative 작성 workflow
각 Change마다 반드시:
A. selected polygon transition 확인  
B. Observation 확인  
C. Change 정량/분류 확인  
D. **Cause research 수행**  
E. Driver/context research 수행  
F. Evidence/citation 저장  
G. polygon observation interval과 실제 historical event date 구분  
H. spatial/geographic compatibility 검증  
I. Narrative 작성  
J. 모든 역사 주장 source 검증

단순 template filler로 끝내지 않는다.

## 6. 시간과 공간 매칭
Polygon은 discrete observation이다. 사건은 그 사이 특정 연도에 발생할 수 있다.

예:
`Observation 100 CE → 150 CE`, event `106 CE`

Narrative는 “100~150년에 계속 정복했다”고 쓰지 않는다. 대신:
“100과 150 CE의 관측 상태는 Dacia 방향의 확대를 보여주며, 역사자료는 106 CE Roman conquest of Dacia를 그 later-state territory의 직접 원인으로 연결한다.”

Cause candidate는 최소:
**time compatibility + entity compatibility + geographic compatibility + source-supported territorial/political outcome**
를 확인한다.

같은 시대에 전쟁이 있었다는 이유만으로 Cause로 연결하지 않는다.

## 7. 복수 Cause/Event 허용
`one Change → multiple Causes/Events`, `one Event → multiple entity changes`, `WAR → TREATY → CESSION`을 허용한다.

예:
`event=Dacian Wars / cause_type=WAR_CONQUEST / mechanism=TERRITORIAL_ACQUISITION`

긴 polygon interval에 여러 실제 사건이 있으면 Narrative가 이를 설명한다.

## 8. Narrative 필수 내용
완성 Narrative는 자연스러운 prose로 반드시 다음을 답한다.

1. **OBSERVATION:** 어떤 두 상태를 비교하는가?
2. **CHANGE:** 실제로 무엇이 변했는가?
3. **CAUSE:** 어떤 문서화된 사건/과정이 직접 변화를 만들었는가?
4. **DRIVER:** 왜 그 사건/과정이 발생했는가? — source-supported일 때
5. **MAP CONNECTION:** 사용자가 지도에서 보는 polygon 변화와 역사 설명을 연결

기본 길이 **120–220 words**, 복수 Cause/중요 사건은 약 300 words까지. 충분한 설명을 막는 기존 70–120 word 제한은 이 WO에서 폐기한다.

## 9. UNKNOWN 처리
금지:
`Cause=NOT_RESEARCHED` + placeholder Narrative.

실제 조사 후 Cause를 못 찾았을 때는 Narrative에도 1 Observation + 2 Change + 3 **“직접 Cause를 조사했으나 신뢰할 연결을 확정하지 못했다”**는 연구결과를 포함한다. 이것은 mandatory Cause component를 충족한다. 추측으로 빈칸을 채우지 않는다.

## 10. Driver data
최소:
```text
driver_id
change_cause_id
driver_type
driver_summary
driver_status
confidence
source_evidence_ids
```
Driver는 polygon에서 직접 추론하지 않고 Cause/Event에 연결한다.

## 11. Evidence
Cause/Driver의 모든 역사 주장은 provenance를 가진다:
```text
evidence_id
linked_record_type
linked_record_id
source_type
source_title
source_url
source_id
evidence_role
evidence_text_or_note
retrieved_at
verification_status
confidence
```
roles:
`SUPPORTS_OBSERVATION / SUPPORTS_CHANGE / SUPPORTS_EVENT / SUPPORTS_CAUSE / SUPPORTS_DRIVER / CONTRADICTS_CAUSE / CONTRADICTS_DRIVER / BACKGROUND_ONLY`

원칙: **Facts short. Evidence detailed. Narrative readable.**

## 12. 우선 실행범위 — 기존 200 Change PoC
이번 WO에서는 품질을 먼저 바로잡는다. 기존 200개 모두:
1. Observation 확인
2. Change 확인
3. Cause가 없으면 외부자료까지 실제 조사
4. Cause 확정 또는 UNKNOWN_AFTER_RESEARCH
5. Driver 조사/check
6. evidence 저장
7. Narrative 작성
8. source verification

필수:
- Observation 200/200
- Change 200/200
- **Cause researched 200/200**
- Narrative 200/200
- Cause NOT_RESEARCHED = 0
- placeholder Narrative = 0
- unsupported Cause = 0
- unsupported Driver = 0

**이번 WO에서는 200개 검증 전 전체 5,928개로 scale하지 않는다.**

## 13. UI 유지
승인 구조 유지:
`LEFT continuous scroll: NARRATIVE → DATA → SOURCES | CENTER Cesium | RIGHT vertical Time Bar`

DATA에는 `OBSERVATION → CHANGE → CAUSE → DRIVER`를 구조화해서 보여준다.

Wikipedia/Wikidata hyperlink 기본 클릭은 **History Atlas internal Source Viewer**. 현재 historyatlas.net page를 떠나지 않는다. Viewer 안에서만 `View original ... ↗`를 secondary new-tab action으로 제공한다. globe/year/entity/change/panel context 유지.

## 14. Semantic hard rules
절대 자동 등치 금지:
- temporal overlap ≠ causation
- nearby war ≠ cause
- expansion ≠ conquest
- contraction ≠ military defeat
- APPEARANCE ≠ FOUNDATION
- OBSERVATION_END ≠ DISSOLUTION
- source 없는 LLM knowledge ≠ evidence

## 15. Per-record audit
각 레코드:
```text
change_id
observation_present
change_present
cause_researched
cause_present_or_unknown_after_research
driver_checked
driver_present
narrative_present
cause_claim_has_evidence
driver_claim_has_evidence
map_event_time_distinguished
map_event_geography_checked
pass_fail
```

Record PASS:
`Observation present AND Change present AND Cause researched AND Narrative present AND every asserted Cause has evidence`.
Driver absence는 FAIL이 아니지만 `driver_checked=true`여야 한다.

## 16. 정량 보고
200개에 대해:
```text
Observation complete N/200
Change complete N/200
Cause: CONFIRMED N / PROBABLE N / DISPUTED N / UNKNOWN_AFTER_RESEARCH N / NOT_RESEARCHED N
Driver: SUPPORTED N / PROBABLE N / DISPUTED N / UNKNOWN N
Narrative complete N/200
Placeholder N
Wikipedia source N
Wikidata source N
Other reliable source N
Multiple-source verified N
```
Cause coverage를 era / region / change_type별로도 보고한다.

## 17. Manual QA 20개
easy/famous case만 고르지 말고 ancient/medieval/early-modern/modern, 여러 지역, expansion/contraction/mixed, confirmed/probable/disputed/unknown을 stratified sampling한다.

각 예:
`Narrative + Observation used + Change used + Cause + Driver + Sources + Evidence mapping`

## 18. Tests
최소:
1. Cause NOT_RESEARCHED이면 COMPLETE 불가
2. Observation 없으면 COMPLETE 불가
3. Change 없으면 COMPLETE 불가
4. Cause assertion에는 evidence 필수
5. Driver assertion에는 evidence 필수
6. UNKNOWN_AFTER_RESEARCH는 실제 research record 필수
7. temporal overlap alone → Cause 금지
8. same-period war alone → Cause 금지
9. APPEARANCE → FOUNDATION 자동화 금지
10. OBSERVATION_END → DISSOLUTION 자동화 금지
11. event date와 observation interval 구분
12. multiple causes/events 지원
13. Narrative가 Observation+Change+Cause-result 모두 포함
14. Wiki/Wikidata internal viewer regression
15. Narrative→Data→Sources 순서 regression
16. known placeholder string이 published Narrative에 있으면 CI hard fail

## 19. Scope guard
하지 말 것:
- Cause/Driver fabrication
- polygon overlap만으로 Cause 추론
- Cesium rewrite
- polygon geometry 변경
- left panel/right Time Bar 구조 변경
- RAG/Ask History Atlas 시작
- 200개 검증 전 mass scale

## 20. PASS 기준
```text
Observation = 200/200
Change = 200/200
Cause researched = 200/200
Driver checked = 200/200
Narrative = 200/200
Cause NOT_RESEARCHED = 0
Placeholder Narrative = 0
Unsupported Cause = 0
Unsupported Driver = 0
Asserted Cause/Driver provenance = 100%
unit/integration/typecheck/lint/build/browser smoke = PASS
```

## 21. OMP Final Report
```text
WO-N1 STATUS: PASS / FAIL / PARTIAL
1. Root cause of previous Narrative failure
2. Narrative research pipeline
3. Observation completeness
4. Change completeness
5. Cause research results
6. Driver research results
7. Narrative completeness
8. Source/evidence coverage
9. Cause semantic-safety audit
10. Driver semantic-safety audit
11. Map interval vs event-date audit
12. Geographic matching audit
13. 20-record manual-review set
14. UI regression
15. Tests/typecheck/lint/build
16. Files changed
17. Known limitations
18. Recommendation: scale / revise before scale
```

## 22. OMP EXECUTION PROMPT
Implement **WO-N1 Historical Narrative Research & Completion v1.0**.

The previous implementation misunderstood Narrative generation. For every existing 200 PoC Change record, build and verify:

**OBSERVATION → CHANGE → CAUSE → DRIVER → NARRATIVE**

**Observation, Change and Cause are mandatory.** Cause must be actively researched; if absent, search existing History Atlas evidence, Wikidata, Wikipedia, and where necessary other reliable historical sources. `NOT_RESEARCHED` is not an acceptable completed Cause. Only genuine failed research may result in `UNKNOWN_AFTER_RESEARCH`.

Driver must also be researched/checked and included when source-supported; otherwise it may remain UNKNOWN.

Every asserted Cause and Driver claim must have stored SourceEvidence. Distinguish polygon observation dates from actual historical event dates and verify geographic compatibility.

Preserve:
**LEFT Narrative→Data→Sources | CENTER Cesium | RIGHT vertical Time Bar**, plus the internal Wikipedia/Wikidata Source Viewer.

Do not scale beyond the 200 PoC until this quality gate is reviewed.

**Hard invariants: Observation 200/200; Change 200/200; Cause researched 200/200; Driver checked 200/200; Narrative 200/200; NOT_RESEARCHED Cause 0; placeholder 0; unsupported Cause/Driver 0.**

Think in decades. Build in days.
History has coordinates.
