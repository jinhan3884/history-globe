# Project Alexandria / History Atlas
## OMP WO-N6 — Temporal Alignment → Union Evidence → Observation/Change/Cause/Driver → Narrative Full Rebuild v1.0

**Priority:** CRITICAL — Narrative pipeline correction and full production completion  
**Execution agent:** OMP (Oh My Pi)  
**Product:** History Atlas / historyatlas.net  
**Authority:** This work order supersedes the Narrative-generation logic of WO-N5/N5-R1/N5-R2 wherever they conflict with the temporal-alignment architecture defined here. Reuse all valid source caches, KG artifacts, mappings, approved facts, UI work, tests and checkpoints. Do not discard valid work merely because this WO corrects the pipeline order.

> **History Atlas의 시간축이 기준이다. 먼저 한 Entity의 전체 역사 코퍼스를 수집·구조화하고, 그 역사정보를 History Atlas의 polygon/time-bar 구간에 맞게 시간적으로 분할한 다음, 해당 구간의 History Atlas 데이터와 합집합을 만들고, 그 합집합을 Observation → Change → Cause → Driver로 해석하여 Narrative를 작성하라. Narrative를 먼저 만들지 말 것.**

---

# 0. Why this work order exists

현재 런타임에서 다음과 같은 실패가 확인되었다.

```text
United Kingdom of Great Britain and Ireland
Observed in atlas: 1815 CE – 1930 CE
Selected year: 1914 CE
Narrative: No historical account covers 1914 for this entity.
```

이 상태는 제품 요구사항상 허용되지 않는다.

1914년 영국의 역사가 존재하지 않는 것이 아니라, **History Atlas의 공간·시간 구간과 Wikipedia/Wikidata의 연속적인 역사정보 사이의 temporal alignment/slicing이 완성되지 않은 것**이다.

기존 파이프라인은 일부 경우 다음과 같이 동작했다.

```text
Entity + selected year
→ 해당 context에 준비된 Narrative가 있는지 조회
→ 없으면 pending / no-account
```

또는 interval별로 외부자료를 검색하고 바로 Narrative를 생성하려 했다.

이 방식은 폐기한다.

새로운 정식 파이프라인은 반드시 다음 순서다.

```text
1. History Atlas Spatial-Time Frame
2. Entity Historical Corpus
3. Temporal Normalization
4. Temporal Alignment / Slicing
5. Interval Union Evidence Package
6. Observation → Change → Cause → Driver
7. Historical Narrative
8. Runtime deployment
```

---

# 1. Canonical architecture

## 1.1 History Atlas time axis is the canonical partition

History Atlas에는 이미 polygon과 그 polygon에 대응하는 시간 정보가 있다. 오른쪽 Time Bar가 제품의 canonical temporal frame이다.

각 Entity에 대해 실제 현재 데이터에서 polygon observation/slice를 읽고, 그 Entity가 어느 기간에 어떤 spatial state를 갖는지 결정한다.

예:

```text
Entity: United Kingdom of Great Britain and Ireland
HA observations: 1815 CE, 1930 CE, ...
selected year: 1914 CE
```

현재 HA interval convention에 따라 1914가 1815–1930 spatial context에 속한다면:

```text
EntityTimeContext = UK_GBI + [1815,1930) + selected_year=1914
```

로 해결해야 한다.

**Wikipedia section의 연대구분이나 Wikidata event period가 History Atlas의 기본 interval을 정의하지 않는다.** 외부 역사정보가 History Atlas interval에 투영된다.

### Required first action

현재 repository의 실제 time resolver와 polygon temporal semantics를 검사하고 다음을 문서화하라.

- observation time의 의미
- interval start/end 규칙
- half-open/closed endpoint 규칙
- final interval 처리
- BCE/CE 처리
- irregular time slices
- entity appearance/end semantics
- selected year → one default EntityTimeContext mapping rule

추측으로 100년 간격을 만들지 말 것. 실제 History Atlas 데이터가 기준이다.

---

# 2. Entity Historical Corpus — interval별 재검색이 아니라 Entity 전체 역사 코퍼스

각 Entity마다 외부 역사정보를 먼저 하나의 재사용 가능한 corpus로 구축한다.

```text
Entity Historical Corpus
  ├─ Wikipedia historical corpus
  ├─ Wikidata structured corpus
  ├─ History Atlas KG corpus
  └─ supplemental web research, only where needed
```

이 corpus는 특정 한 interval의 Narrative가 아니다. **해당 Entity의 지원 역사기간 전체를 다루는 source-backed temporal knowledge base**다.

## 2.1 Wikipedia corpus

각 Entity에 대해 적절한 역사적 polity article, history-of article, modern-country history article 및 필요한 linked historical/event articles를 식별한다.

반드시 실제 내용을 읽는다.

- History section hierarchy
- subsection titles/anchors
- full relevant body text
- linked event/treaty/war/reform articles when needed
- page/revision/source metadata
- paragraphs without explicit year but with temporal meaning
- ongoing processes spanning boundaries

Wikipedia intro, QID, URL, section title만 확보하고 `retrieved`로 처리하지 않는다.

### Wikipedia corpus output

문단/사건/과정 단위로 다음을 저장한다.

```text
WikipediaEvidence {
  evidence_id
  entity_id
  page_id
  revision_id
  section_path
  paragraph_or_passage_ref
  source_url
  raw_or_cached_text_ref
  extracted_historical_facts[]
  temporal_hints[]
  retrieval_status
}
```

## 2.2 Wikidata corpus

Wikidata는 identity lookup이 아니라 structured historical source다.

다음을 실제로 사용한다.

- statements
- values
- qualifiers
- references
- ranks
- start/end/point-in-time
- predecessor/successor
- political/governmental status
- capitals
- rulers/offices where relevant
- wars/treaties/events/participants
- linked historical entities/events
- other historically relevant properties

짧은 PID whitelist로 제한하지 않는다. 그러나 무제한 graph crawl도 하지 않는다. 관련 historical relationship을 bounded/resumable queue로 탐색한다.

### Wikidata corpus output

```text
WikidataEvidence {
  evidence_id
  entity_id
  qid
  property_id
  statement_value
  qualifiers
  references
  rank
  linked_entity_ids[]
  normalized_temporal_hints[]
  extracted_historical_facts[]
}
```

## 2.3 History Atlas KG corpus

기존 History Atlas 자산을 모두 재사용한다.

- Entity registry / identity
- SpatialStates
- K2 TemporalChanges
- K3 Events
- K4 Relationships
- K5 Patterns/Sequences
- provenance/confidence/quality status
- geometry/temporal quarantine status

HA KG는 외부자료의 admission gate가 아니다. 외부자료와 동등한 하나의 source stream이다.

---

# 3. Temporal Normalization Engine

외부자료를 Narrative로 바로 보내지 않는다. 먼저 역사적 사실·사건·상태·과정을 시간적으로 정규화한다.

최소 canonical record:

```text
HistoricalTemporalFact {
  fact_id
  entity_id
  fact_type
  subject
  predicate
  value

  temporal_kind
  event_date
  valid_from
  valid_to
  date_precision
  temporal_confidence

  source_stream
  source_evidence_ids[]
  source_text_ref

  historical_role_candidates[]
  conflict_group_id
  verification_status
}
```

## 3.1 Required temporal kinds

최소 다음 네 가지를 구분한다.

### A. POINT_EVENT

특정 날짜/연도에 발생한 사건.

```text
start = end = event date
```

### B. DURATION_EVENT

전쟁, 통치, 운동, 제도, 협상, 개혁 등 일정 기간 지속된 사건/상태.

```text
valid_from <= t < valid_to
```

### C. HISTORICAL_STATE

정치체제, 수도, 행정상태, sovereign status, institutional state처럼 일정 기간 유지되는 상태.

### D. CONTEXT_PROCESS

산업화, 민족운동, 제국경쟁, 사회변동, 장기 외교긴장 등 날짜 하나로 환원하기 어려운 역사과정.

이 유형은 문단/section/linked-source context를 이용해 가능한 temporal range와 confidence를 부여한다.

---

# 4. Temporal interpretation rules

## 4.1 Explicit dates

문장·statement에 날짜가 명확하면 우선 사용한다.

## 4.2 Section-date inheritance

본문에 개별 연도가 없더라도 section/subsection이 시기를 명확히 한정하고 내용이 그 시기에 속하면 section temporal context를 보조 근거로 사용할 수 있다.

단, section 제목만으로 모든 문장을 동일한 날짜에 강제로 배치하지 않는다.

## 4.3 Ongoing process

구간 전부터 시작되어 구간 안에서 계속되거나, 구간 안에서 시작되어 이후까지 이어지는 과정은 overlap을 기록한다.

## 4.4 Ambiguous date

정확한 범위를 확정할 수 없으면:

```text
TEMPORAL_AMBIGUOUS
```

상태를 유지하고 가능한 범위와 근거를 저장한다. 임의의 정확한 연도를 만들어내지 않는다.

## 4.5 State carry-forward

정부형태·수도·sovereign status 등 상태는 start/end 근거가 있을 경우 그 유효기간에 걸쳐 carry-forward할 수 있다.

단, 최초 관측을 foundation으로, 마지막 관측을 dissolution으로 자동 변환하지 않는다.

---

# 5. Temporal Alignment / Slicing Engine — 이번 WO의 핵심

Temporal Normalization이 끝난 후 모든 historical fact/event/state/process를 History Atlas의 EntityTimeContext에 투영한다.

각 fact와 interval의 관계를 최소 다음처럼 분류한다.

```text
DIRECT_IN_INTERVAL
SPANS_INTERVAL
INHERITED_STATE
PRECEDING_CONTEXT
CONSEQUENCE_IN_INTERVAL
FOLLOWING_CONTEXT
OUTSIDE_INTERVAL
TEMPORAL_AMBIGUOUS
```

## 5.1 기본 inclusion

Narrative union의 primary evidence는 다음을 포함한다.

- interval 내부의 direct event/fact
- interval과 overlap하는 duration event/process
- interval에 유효한 historical state
- interval의 change/cause/driver를 이해하는 데 실제 필요한 preceding context
- interval 내 event의 직접 consequence

필요 맥락이라고 해서 수백 년 밖의 내용을 무제한 포함하지 않는다. inclusion reason을 기록한다.

## 5.2 Slicing is evidence-preserving, not summarization

Temporal slicing은 source content를 중요도 기준으로 줄이는 작업이 아니다.

목표는:

```text
Entity 전체 역사정보
      ↓
각 History Atlas interval에 관계되는 역사정보 집합
```

으로 재배치하는 것이다.

## 5.3 Shared facts across intervals

오래 지속되는 state/process는 여러 interval에 reference될 수 있다. 원문/사실을 복제 저장하지 말고 stable fact ID를 공유하고 interval membership만 별도로 저장한다.

```text
TemporalMembership {
  context_id
  fact_id
  relation
  inclusion_reason
  confidence
}
```

---

# 6. Historical Interval Package — Narrative의 실제 입력

각 EntityTimeContext마다 다음 패키지를 만든다.

```text
HistoricalIntervalPackage {
  context_id
  entity_id
  interval_start
  interval_end
  selected_year

  spatial_observation_ids[]
  temporal_change_ids[]
  kg_event_ids[]
  kg_relationship_ids[]
  kg_pattern_ids[]

  wikipedia_fact_ids[]
  wikidata_fact_ids[]
  supplemental_research_fact_ids[]

  union_fact_ids[]
  conflicts[]
  temporal_ambiguities[]
  source_coverage_ledger
}
```

이 package가 완성되지 않은 상태에서 production Narrative를 생성하지 않는다.

---

# 7. UNION — three source streams plus necessary supplemental research

기본 합집합:

```text
W = temporally aligned Wikipedia facts
D = temporally aligned Wikidata facts
K = temporally aligned History Atlas KG facts

U = W ∪ D ∪ K
```

필요한 Cause/Driver 또는 temporal disambiguation을 세 자료원만으로 해결할 수 없을 때 검증 가능한 외부 web research를 추가할 수 있다.

```text
U' = U ∪ R
```

여기서 R은 보조 research이며, 기존 세 자료원을 대체하지 않는다.

### Mandatory preservation

- Wikipedia-only fact survives
- Wikidata-only fact survives
- KG-only fact survives
- no second-source requirement
- no K2-link requirement
- no Cause-link requirement for general history
- no salience/top-k filter
- no fixed Narrative word limit

중복은 semantic identity를 확인한 뒤 통합하고 provenance를 모두 보존한다.

---

# 8. Observation → Change → Cause → Driver reasoning

Temporal slicing과 union이 끝난 후에만 이 단계를 수행한다.

## 8.1 OBSERVATION — what existed?

해당 interval/selected year에서 존재한 실제 상태를 서술·구조화한다.

- entity identity
- territorial/spatial state
- government/political status
- administrative/institutional state
- capital and relevant relationships
- relevant social/economic/diplomatic state
- other source-supported contextual conditions

## 8.2 CHANGE — what changed?

interval에 존재하는 모든 관련 변화 유형을 다룬다.

- territorial
- political
- constitutional
- administrative
- diplomatic
- military
- social
- economic
- institutional
- cultural, when relevant and sourced

K2 spatial change만 Change로 보지 않는다.

## 8.3 CAUSE — what directly caused the change?

각 Change에 대해 직접적인 사건/process/mechanism을 실제 근거로 연결한다.

```text
ChangeCause {
  change_id
  cause_event_or_process_id
  mechanism
  explained_components[]
  evidence_ids[]
  status
}
```

금지:

- temporal overlap = causation
- 한 전쟁이 100년간 모든 변화의 원인이라는 과잉설명
- source 없는 LLM causal inference

실제 조사 후 불명확하면:

```text
UNKNOWN_AFTER_RESEARCH
```

Dataset boundary라면:

```text
NOT_APPLICABLE_DATASET_BOUNDARY
```

## 8.4 DRIVER — why did the cause occur?

지원되는 경우 더 깊은 역사적 배경을 정리한다.

- political
- strategic/security
- economic
- social
- dynastic
- religious
- colonial
- institutional

지원되지 않으면 UNKNOWN. 동기를 발명하지 않는다.

---

# 9. Narrative authoring

Narrative는 위의 HistoricalIntervalPackage와 O/C/C/D records만을 source로 사용한다.

LLM의 역할은:

1. 이미 확보·구조화된 evidence를 읽고
2. chronology/theme을 정리하고
3. neutral historical prose로 표현하고
4. claim-to-evidence mapping을 남기는 것

이다.

LLM이 없는 사실을 기억으로 채우는 것은 금지한다.

## 9.1 Voice

역사를 직접 서술한다.

금지:

```text
The atlas observes...
The dataset shows...
The polygon records...
History Atlas first sees...
```

Data coverage와 연구상태는 Data Note에 둔다.

## 9.2 Long interval handling

긴 구간은 여러 subsection으로 작성한다.

고정 word count, top-k event, token-budget pruning 금지.

한 LLM request에 다 들어가지 않으면:

```text
outline
→ chunk authoring
→ persisted section drafts
→ final integration
→ completeness audit
```

로 처리한다.

---

# 10. Fact-to-Narrative completeness ledger

각 accepted union fact는 반드시 다음 중 하나를 가져야 한다.

```text
REPRESENTED_IN_NARRATIVE(section/claim id)
MERGED_DUPLICATE(with provenance retained)
OUTSIDE_CONTEXT(with reason)
WRONG_ENTITY_MAPPING
UNSUPPORTED_INVALID
UNAVAILABLE_AFTER_ATTEMPT
AMBIGUOUS_CONFLICT_RETAINED
```

금지 사유:

```text
NOT_IMPORTANT
TOO_LONG
LOW_SALIENCE
NO_K2_LINK
ONLY_ONE_SOURCE
TOKEN_LIMIT
```

---

# 11. UK 1914 is the mandatory regression case

이번 architecture repair의 첫 수용시험은 다음이다.

```text
Entity: United Kingdom of Great Britain and Ireland
Selected year: 1914 CE
Observed in atlas: 1815 CE – 1930 CE
```

시스템은:

1. 1914가 어떤 HA EntityTimeContext에 속하는지 resolve
2. UK entity historical corpus에서 1815–1930과 관련된 facts/events/states/processes를 temporal slice
3. HA spatial/KG facts와 union
4. selected year 1914에 직접 관련되는 상태·사건과 interval context를 조직
5. Observation → Change → Cause → Driver 작성
6. 실제 historical Narrative를 runtime에 표시

해야 한다.

다음은 FAIL이다.

```text
No historical account covers 1914 for this entity.
Historical research is in progress.
No territorial change selected.
```

단, 실제 identity/mapping/source blocker가 발견되면 그 blocker를 명확히 보고하고 수정해야 하며 빈 placeholder를 완료로 처리하지 않는다.

---

# 12. Additional mandatory regression cases

기존 실패/수용 사례를 temporal slicing 관점에서 재검증한다.

- France 1945
- Spain 1938
- Spain 1920
- Hungary 1750 / 1700–1800
- Namibia 1945
- Ottoman Empire 1700
- real no-K2-change context
- Wikipedia-only fact survival
- Wikidata-only fact survival
- KG-only fact survival
- dataset-boundary case
- long duration event spanning two or more HA intervals
- historical state carried across multiple HA intervals
- ambiguous-date paragraph requiring temporal interpretation

---

# 13. Full-dataset execution strategy

이 architecture는 일부 사례만 고치는 hotfix가 아니다. 전체 production dataset에 적용한다.

## Phase 0 — repository and runtime audit

현재까지 생성된:

- Entity historical corpus
- Wikipedia cache
- Wikidata cache
- KG artifacts
- old union ledgers
- old Narrative drafts
- approved Narratives
- runtime index
- mapping overrides
- checkpoints

를 검사한다.

유효한 source/evidence는 재사용한다.

## Phase 1 — build Entity Historical Corpus for all entities

현재 actual eligible Entity inventory 전체를 대상으로 corpus completeness를 확보한다.

같은 source를 interval마다 다시 fetch하지 않는다.

## Phase 2 — temporal normalization

모든 extracted historical information을 HistoricalTemporalFact로 구조화한다.

## Phase 3 — temporal alignment/slicing

각 fact를 HA EntityTimeContext inventory에 projection한다.

## Phase 4 — interval union package

각 context의 W ∪ D ∪ K (+ R if necessary)를 생성한다.

## Phase 5 — O/C/C/D

구조화된 historical reasoning records를 생성·검증한다.

## Phase 6 — full Narrative authoring

모든 eligible context에 Narrative를 작성한다.

## Phase 7 — verification and runtime deployment

approved Narrative를 runtime index에 반영하고 실제 브라우저 acceptance를 수행한다.

---

# 14. Existing Narrative migration

기존 Narrative 646개 또는 그 이후 추가된 결과를 무조건 폐기하지 않는다.

각 기존 Narrative에 대해 input fingerprint를 새 구조와 비교한다.

```text
OLD narrative
      ↓
Does it have complete temporal-aligned interval package?
      ├─ YES → verify and reuse
      └─ NO  → invalidate and regenerate
```

단순히 문장이 좋아 보인다고 재사용하지 않는다.

---

# 15. Runtime/UI contract

기존 UI 구조 유지:

```text
LEFT: Narrative → Data → Sources continuous scroll
CENTER: Cesium Globe
RIGHT: vertical Time Bar
```

## Narrative

해당 selected year를 포함하는 interval의 실제 historical account.

## Data

최소 다음을 보여줄 수 있어야 한다.

- Observation
- Change
- Cause
- Driver
- selected interval
- temporal membership/explanation
- confidence/research status
- Data Note

## Sources

- Wikipedia evidence
- Wikidata evidence
- HA KG provenance
- supplemental sources where used

Wikipedia/Wikidata 기본 링크는 internal Source Viewer를 유지한다.

---

# 16. Critical implementation rule: separate corpus, temporal facts, membership, narrative

다음 네 레이어를 물리적/논리적으로 구분한다.

```text
SOURCE CORPUS
    ↓
TEMPORAL FACT STORE
    ↓
INTERVAL MEMBERSHIP / UNION
    ↓
NARRATIVE
```

Narrative 파일을 사실 데이터베이스로 사용하지 않는다.

Wikipedia 원문을 context마다 복제 저장하지 않는다.

한 fact가 여러 interval에 걸치면 stable fact ID + membership으로 연결한다.

---

# 17. Operational safeguards — prevent another agent/writer failure

이 WO를 실행하면서 역사 pipeline 수정과 무관한 agent explosion을 다시 만들지 않는다.

## 17.1 Agent policy

- Phase 0 audit 동안 new subagent = 0
- recursive subagent spawning 금지
- live subagents initial cap = 2
- hard cap = 4 unless explicitly changed after verified stability
- thousands of jobs = persistent queue, not thousands of agents

## 17.2 LLM request concurrency

- start with 1 concurrent LLM request
- after verified stable operation, max 2 initially
- provider 402/429 발생 시 new submission 중지
- respect Retry-After
- bounded exponential backoff + jitter
- retry must not spawn new agents

## 17.3 Single-writer rule

같은 artifact/path를 둘 이상의 worker가 동시에 쓰지 않는다.

권장:

```text
parallel readers/researchers
       ↓
per-job immutable outputs
       ↓
single deterministic merger/writer
```

writer lock 또는 atomic temp-write + rename을 사용한다.

V20이 보고한 동일 파일 overwrite race가 실제로 있었는지 조사하고 재발방지 테스트를 추가한다.

## 17.4 Effective API max_tokens

모델 목록의 표시값만 믿지 말고 실제 provider request의 effective output limit을 확인한다.

작은 API smoke request가 정상 처리되기 전에는 대규모 authoring batch를 시작하지 않는다.

이것은 Narrative information limit가 아니다. 긴 Narrative는 chunked authoring으로 처리한다.

---

# 18. Tests and invariants

## Temporal resolver

1. selected year resolves to exactly one valid default EntityTimeContext.
2. UK 1914 resolves to the actual interval containing 1914.
3. endpoint semantics are correct.
4. BCE/CE and irregular slices work.
5. appearance/end dataset boundaries are not fabricated as political events.

## Temporal normalization

6. point event correctly normalized.
7. duration event correctly spans intervals.
8. historical state carries across valid intervals.
9. yearless contextual paragraph can retain temporal context.
10. ambiguous date remains ambiguous rather than fabricated.

## Slicing

11. direct facts enter the correct interval.
12. spanning facts may belong to multiple intervals through membership references.
13. relevant preceding context is retained with explicit relation.
14. outside-context facts are excluded with reason.
15. slicing does not apply top-k/salience pruning.

## Union

16. W-only survives.
17. D-only survives.
18. K-only survives.
19. duplicates preserve provenance.
20. conflicts remain explicit.

## Reasoning

21. Observation is historical state, not dataset narration.
22. Change includes non-spatial changes.
23. Cause requires causal evidence.
24. Driver requires source support.
25. UNKNOWN_AFTER_RESEARCH is distinct from retrieval failure.

## Narrative/runtime

26. UK 1914 shows real history.
27. France 1945 shows real history.
28. Spain 1938 shows real history.
29. Spain 1920 shows real history.
30. Hungary 1750 shows the correct interval account.
31. Namibia 1945 does not fabricate foundation.
32. Ottoman 1700 resolves correctly.
33. no-K2-change context still has historical Narrative.
34. Entity + Year works without change_id.
35. right vertical Time Bar remains unchanged.
36. Narrative/Data/Sources remain continuous left scroll.

## Concurrency/data integrity

37. recursive agent spawning = 0.
38. concurrent writers to same path = 0.
39. retries do not spawn agents.
40. checkpoint resume is idempotent.

Run unit/integration/typecheck/lint/build/browser smoke and visual QA.

---

# 19. Required reports/artifacts

Use repository-compatible paths. Suggested:

```text
reports/wo-n6/
  00-current-pipeline-root-cause.md
  01-history-atlas-time-axis-contract.md
  02-entity-historical-corpus-audit.md
  03-temporal-normalization-design-and-results.md
  04-temporal-alignment-slicing-audit.md
  05-interval-union-preservation-audit.md
  06-observation-change-cause-driver-audit.md
  07-existing-narrative-migration.md
  08-uk-1914-and-named-acceptance.md
  09-full-dataset-execution.md
  10-runtime-deployment-and-tests.md
  11-final-completion-report.md
```

Machine-readable artifacts, adapted to actual repo structure:

```text
entity-corpus-index.json
historical-temporal-facts.*
entity-time-contexts.*
temporal-memberships.*
interval-union-ledger.*
fact-to-narrative-coverage.*
runtime-narrative-index.*
```

Do not invent duplicate stores if equivalent production stores already exist; extend/reuse them where appropriate.

---

# 20. Acceptance criteria

WO-N6 PASS requires:

- History Atlas time axis is the canonical interval partition.
- Every eligible Entity has an accounted-for historical corpus state.
- External historical content is temporally normalized before Narrative generation.
- Historical facts/events/states/processes are projected to HA intervals through explicit membership records.
- Every eligible EntityTimeContext has an accounted-for interval package.
- W ∪ D ∪ K union preservation is verified.
- Observation/Change/Cause/Driver is derived only after the union is built.
- Cause/Driver claims are source-grounded or honestly uncertain.
- Existing valid Narratives are reused only if compatible with the new evidence fingerprint.
- UK 1914 and all named regression cases show actual runtime historical accounts.
- `No historical account covers 1914 for this entity` cannot occur for a context whose relevant historical corpus has been successfully retrieved and temporally aligned.
- Full eligible inventory is processed, not another permanent PoC.
- agent explosion, retry storm and multi-writer collision do not recur.
- required tests/build/browser checks pass.

If actual source/mapping/review blockers remain, report exact IDs/counts and status. Do not redefine a technical placeholder as successful Narrative coverage.

---

# 21. OMP EXECUTION PROMPT — copy this block into OMP

Implement **WO-N6 Temporal Alignment → Union Evidence → Observation/Change/Cause/Driver → Narrative Full Rebuild v1.0**.

The current Narrative pipeline is logically wrong when it can show:

`United Kingdom of Great Britain and Ireland / selected year 1914 / observed 1815–1930 / No historical account covers 1914 for this entity.`

Do not fix this by adding another placeholder, nearest-period fallback, one-off UK text, or another Narrative PoC.

The canonical architecture is:

```text
1. History Atlas polygon/time-bar defines the Entity–Time intervals.
2. Build one reusable full historical corpus per Entity from Wikipedia + Wikidata + HA KG.
3. Normalize that corpus into dated/temporal facts, events, states and processes.
4. Project those facts onto the History Atlas Entity–Time intervals with explicit temporal membership.
5. For each interval build the complete union: Wikipedia ∪ Wikidata ∪ HA KG, with supplemental research only when needed for temporal disambiguation or Cause/Driver.
6. Only then derive Observation → Change → Cause → Driver.
7. Only then author the historical Narrative.
8. Verify fact-to-Narrative completeness and deploy to runtime.
```

History Atlas time intervals are the canonical partition. Wikipedia/Wikidata chronology must be sliced to those intervals; external section dates do not redefine the product time axis.

Do not use fixed word counts, top-k facts, salience pruning, PID whitelists, passage caps, K2-only admission, Cause-only admission, second-source requirements or token-budget deletion. Long evidence must be processed by chunking and persisted fact/membership ledgers.

Reuse all valid existing source caches, KG artifacts, mappings and Narratives. Do not restart blindly. Existing Narratives may be reused only if they are supported by a complete temporally aligned interval package under the new pipeline; otherwise invalidate and regenerate them.

Mandatory first regression case: **United Kingdom of Great Britain and Ireland + 1914 CE**. Resolve 1914 to the actual HA interval, temporally slice the UK historical corpus, build the union, generate source-grounded Observation/Change/Cause/Driver and render a real historical account in the browser. Then repeat for France 1945, Spain 1938, Spain 1920, Hungary 1750, Namibia 1945, Ottoman 1700 and no-K2/source-only cases.

After the architecture is proven on these real regression cases, continue through the **entire current eligible Entity and Entity–Time inventory**. This is not a new permanent PoC. Finish the full production rollout.

Operationally, prevent the previous failures: no recursive subagents, no agent swarm, persistent queue with only a few workers, start with one LLM request at a time, single writer per artifact, atomic/checkpointed writes, provider Retry-After/backoff, and verify the actual provider request token limit before large batches.

**TIME AXIS FIRST. CORPUS ONCE. NORMALIZE TIME. SLICE TO HA INTERVALS. BUILD THE UNION. REASON 1→2→3→4. THEN WRITE THE HISTORY.**
