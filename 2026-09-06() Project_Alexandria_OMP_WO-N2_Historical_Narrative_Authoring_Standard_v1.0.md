# Project Alexandria / History Atlas
## OMP WO-N2 — Historical Narrative Authoring Standard & Research Gate v1.0
### WRITE HISTORY, NOT THE DATABASE

**CRITICAL corrective WO. Supersedes prior Narrative rules where conflicting.**

## 1. Core requirement
Public Narrative must be written as a **neutral historical researcher explaining history**, not as History Atlas/database/map/polygon describing itself.

Research chain:
**OBSERVATION → CHANGE → CAUSE → DRIVER → NARRATIVE**

For every genuine `HISTORICAL_TRANSITION`:
- Observation REQUIRED
- Change REQUIRED
- Cause REQUIRED and actually researched
- Driver MUST be checked/researched; may remain UNKNOWN if evidence is insufficient
- asserted Cause/Driver claims require SourceEvidence

`Cause=NOT_RESEARCHED` cannot be COMPLETE.

## 2. Narrator — HARD RULE
Preferred subjects are historical actors/processes:
`The Roman Empire... / Namibia... / South Africa... / The treaty... / The war... / The kingdom... / The colonial administration...`

Never use these as narrator:
`History Atlas / the atlas / dataset / database / map / polygon / pipeline / system / UI`.

Forbidden public-Narrative patterns include:
- The atlas observes / first observes...
- History Atlas records/shows...
- The dataset shows/records...
- The map shows / therefore shows...
- The polygon shows / polygon transition...
- first/later recorded slice...
- This is a dataset boundary...
- This narrative is a research product...
- change-cause pipeline...
- measurement/change confidence...
- sources listed below...
- we found / our database indicates...

Do not merely replace these with passive voice. Rewrite historically.

## 3. Dataset/method information → DATA NOTE
Dataset limitations do not belong in historical Narrative. Put them in a separate `DATA NOTE` under Data.

Example:
`Data note: 1945 is the first available spatial observation for this entity in the current dataset; it is not a founding date.`

Data Note may contain first/last observation, irregular slice intervals, geometry/mapping uncertainty, dataset coverage, confidence, observation-date vs event-date clarification.

## 4. Observation — historical, mandatory
Observation means the historical state represented before/after, NOT “what the atlas saw.”

BAD: `The atlas first observes Namibia in 1945.`
GOOD form: `In 1945, the territory corresponding to present-day Namibia was [historically verified political status].`

Use entity, before/after date, territorial/political status, relevant region. Source historical claims.

## 5. Change — historical, mandatory
Explain what changed historically/spatially, not merely `Change type=EXPANSION`.

BAD: `The later polygon is larger.`
GOOD form: `[Entity]'s territory expanded into [region]...`

Use area added/lost, net change, centroid shift only when useful to the historical explanation.

## 6. Cause — mandatory research
Cause asks: **What documented event/process directly produced the change?**

Taxonomy may include:
`WAR_CONQUEST, TREATY_CESSION, ANNEXATION, SUCCESSION, DYNASTIC_UNION, SECESSION, INDEPENDENCE, CIVIL_WAR, REVOLUTION, COLONIZATION, DECOLONIZATION, FEDERATION, UNIFICATION, PARTITION, DISSOLUTION, OTHER, UNKNOWN_AFTER_RESEARCH`.

If Cause is missing/null/UNKNOWN/NOT_RESEARCHED:
1. existing History Atlas evidence/K3/K4
2. Wikidata for structured discovery
3. Wikipedia relevant articles/sections
4. other reliable encyclopedia/academic/book/archive/official historical sources as necessary
5. cross-check
6. store evidence
7. determine Cause

Only genuine failed research may yield `UNKNOWN_AFTER_RESEARCH`.
`NOT_RESEARCHED` is never a completed Cause for a genuine transition.

## 7. Driver — check/research, never invent
Driver asks: **Why did the causal event/process occur?**

Possible types:
`STRATEGIC_SECURITY, POLITICAL, DYNASTIC, ECONOMIC, RELIGIOUS, ETHNIC_NATIONAL, COLONIAL, INTERNAL_INSTABILITY, EXTERNAL_PRESSURE, RESOURCE, OTHER, UNKNOWN`.

Driver may be SUPPORTED/PROBABLE/DISPUTED/UNKNOWN. Never infer `expansion→imperial ambition`, `war→resource motive`, `contraction→internal weakness` without evidence.

## 8. Research gate BEFORE writing
Per transition:
A identify before/after states
B verify Observation
C verify Change
D research direct Cause
E verify Cause date/entity/geography/outcome
F research/check Driver
G collect SourceEvidence
H distinguish observation dates from actual event dates
I resolve conflicts or mark disputed
J only then write Narrative

Do not write first and research afterward.

## 9. Observation date ≠ event date
If observations are 100 and 150 CE and conquest occurred in 106 CE, write about the historical event in 106 CE. Never imply the conquest continuously occurred 100–150 because those are polygon dates.

Cause requires:
**time compatibility + entity compatibility + geographic compatibility + source-supported historical outcome.**

Same-period unrelated war is not Cause.

Multiple Causes/Events per Change are allowed, including `WAR → TREATY → CESSION`.

## 10. Critical classification: HISTORICAL_TRANSITION vs DATASET_BOUNDARY
First/last polygon may be a dataset artifact rather than a historical event. Explicitly classify every PoC record:

`HISTORICAL_TRANSITION` or `DATASET_BOUNDARY`.

For DATASET_BOUNDARY:
- do NOT fabricate foundation/dissolution/Cause
- `cause_status=NOT_APPLICABLE_DATASET_BOUNDARY`
- Narrative describes the actual historical state/context at that date
- dataset limitation goes to Data Note
- headline must not say `first observed (dataset boundary)`

This is the only exception to mandatory Cause research because there is no genuine transition to explain.

Example Namibia: if 1945 is merely first available polygon, research Namibia's actual political status around 1945 and narrate that history. Put “first available dataset observation” only in Data Note.

## 11. Narrative composition
Every genuine historical-transition Narrative naturally contains:
1. OBSERVATION — historical before/after state
2. CHANGE — what changed
3. CAUSE — documented direct event/process
4. DRIVER — source-supported deeper context when available
5. CONSEQUENCE/CONNECTION — historical result/significance of the transition

Do not put literal database headings inside prose unless UI separately needs them.

Default 120–220 English words; complex transitions up to ~300. Neutral, specific, accessible, no database jargon, no promotional/dramatic language, no fake certainty.

The Narrative ends with history, NOT with pipeline/method commentary.

## 12. Headlines
Forbidden:
`first observed (dataset boundary) / first polygon / dataset appearance / last slice / change record #...`

Preferred:
`Namibia under South African administration, 1945`
`Roman conquest of Dacia, 106 CE`
`Territorial settlement after the Treaty of X`
`Independence of X, YEAR`
or neutral `[Entity] in YEAR` where no singular event applies.

## 13. Evidence
Every asserted Cause/Driver claim stores:
`evidence_id, linked_record_id, source_type, source_title, source_url, evidence_role, evidence_note, verification_status, confidence`.

Roles:
`SUPPORTS_OBSERVATION, SUPPORTS_CHANGE, SUPPORTS_EVENT, SUPPORTS_CAUSE, SUPPORTS_DRIVER, CONTRADICTS_CAUSE, CONTRADICTS_DRIVER, BACKGROUND_ONLY`.

Principle: **Facts short. Evidence detailed. Narrative readable.**

## 14. UI contract
Preserve:
`LEFT continuous scroll: NARRATIVE → DATA → SOURCES | CENTER Cesium | RIGHT vertical Time Bar`.

DATA displays:
`OBSERVATION → CHANGE → CAUSE → DRIVER → DATA NOTE`.
Data Note is visually secondary.

Wikipedia/Wikidata links open History Atlas internal Source Viewer by default; do not navigate the current historyatlas.net page away. `View original ↗` may open new tab from viewer. Preserve globe/year/entity/change/panel state.

## 15. Immediate repair: existing 200 PoC
Reprocess all 200 at research/Narrative layer **from scratch**; do not patch old prose.

For each:
1 classify HISTORICAL_TRANSITION/DATASET_BOUNDARY
2 verify Observation historically
3 verify Change
4 research Cause for genuine transition
5 research/check Driver
6 store evidence
7 distinguish observation/event dates
8 verify geographic matching
9 write new researcher-voice Narrative
10 move dataset/method limitations to Data Note
11 run semantic + voice audit

Do NOT scale beyond 200 until reviewed.

## 16. Voice linter — HARD CI
Case-insensitive public-Narrative linter must flag:
`the atlas, history atlas, the dataset, the database, the polygon, the map shows, the map therefore, recorded slice, the pipeline, this narrative, research product, measurement confidence, dataset boundary`.

Exceptions require explicit allowlist + justification.
Target: `forbidden meta-narrator hits = 0`.

## 17. Completeness gate
For HISTORICAL_TRANSITION COMPLETE:
`observation_verified=true AND change_verified=true AND cause_researched=true AND cause_status!=NOT_RESEARCHED AND narrative_present=true AND every asserted Cause has evidence AND driver_checked=true AND every asserted Driver has evidence`.

For DATASET_BOUNDARY COMPLETE:
`observation_verified=true AND boundary_classified=true AND cause_status=NOT_APPLICABLE_DATASET_BOUNDARY AND historical_context_narrative_present=true AND data_note_present=true`.

## 18. Manual review: 20
Provide 20 stratified examples across ancient/medieval/early-modern/modern, regions, expansion/contraction/mixed, war/treaty/independence/etc., DATASET_BOUNDARY, CONFIRMED/PROBABLE/DISPUTED/UNKNOWN_AFTER_RESEARCH.

For each:
`Title, Narrative, Classification, Observation, Change, Cause, Driver, Data Note, Sources, Evidence mapping`.
Do not cherry-pick easy/famous cases.

## 19. Quantitative report
For 200:
- HISTORICAL_TRANSITION N
- DATASET_BOUNDARY N
- Observation verified N/200
- Change verified/applicable N/200
- Cause CONFIRMED/PROBABLE/DISPUTED/UNKNOWN_AFTER_RESEARCH counts
- Cause NOT_RESEARCHED = 0 among historical transitions
- Driver SUPPORTED/PROBABLE/DISPUTED/UNKNOWN
- Narrative complete = 200/200
- Placeholder = 0
- forbidden meta-narrator hits = 0
- unsupported Cause = 0
- unsupported Driver = 0
- source coverage by Wikipedia/Wikidata/other/multiple-source

## 20. Required tests
1 `The atlas first observes...` fails
2 `History Atlas records...` fails
3 `The dataset shows...` fails
4 `The polygon shows...` fails
5 `This narrative is a research product...` fails
6 genuine transition + NOT_RESEARCHED cannot COMPLETE
7 Cause assertion without evidence fails
8 Driver assertion without evidence fails
9 dataset boundary != FOUNDATION
10 dataset boundary does not get fabricated Cause
11 first observation != foundation
12 last observation != dissolution
13 observation interval != event date
14 same-period war alone != Cause
15 geographic mismatch rejects Cause
16 Narrative has historical Observation
17 Narrative explains Change
18 genuine transition Narrative contains researched Cause result
19 Driver uncertainty represented
20 method language goes to Data Note
21 Narrative→Data→Sources regression
22 internal Wiki/Wikidata viewer regression
23 placeholder strings hard-fail CI

## 21. PASS criteria
- 200/200 classified
- 200/200 Observation verified
- 200/200 historically appropriate Narrative
- HISTORICAL_TRANSITION Cause researched 100%
- Cause NOT_RESEARCHED = 0
- Driver checked 100%
- Placeholder = 0
- forbidden meta-narrator hits = 0
- unsupported Cause/Driver = 0
- dataset-boundary fake events = 0
- asserted Cause/Driver source traceability = 100%
- unit/integration/typecheck/lint/build/browser smoke PASS

## 22. OMP final report
`WO-N2 STATUS: PASS/FAIL/PARTIAL`
1 Root cause of bad Narrative voice
2 Transition vs dataset-boundary classification
3 Observation verification
4 Change verification
5 Cause research
6 Driver research
7 Narrative rewrite
8 Data Note migration
9 source/evidence coverage
10 meta-narrator audit
11 Cause/Driver semantic audit
12 event-date vs observation-date audit
13 geographic matching audit
14 20-record manual-review package
15 UI regression
16 tests/typecheck/lint/build
17 files changed
18 known limitations
19 recommendation before scale

## 23. EXECUTION PROMPT
Implement **WO-N2 Historical Narrative Authoring Standard & Research Gate v1.0**.

The existing Narrative voice is fundamentally wrong. **History Atlas is not the narrator. Write history, not the database.**

For each existing 200 PoC record:
- classify HISTORICAL_TRANSITION vs DATASET_BOUNDARY;
- verify historical Observation and actual Change;
- for genuine transitions actively research Cause using existing evidence → Wikidata → Wikipedia → other reliable sources as needed;
- research/check Driver and use only source-supported context;
- store evidence;
- distinguish observation dates from event dates;
- verify geographic compatibility;
- write the Narrative from scratch in neutral historical-researcher voice;
- move all dataset/method commentary to DATA NOTE;
- run voice and semantic completeness gates.

Never publish phrases such as `The atlas first observes`, `History Atlas records`, `The dataset shows`, `The polygon shows`, `The map therefore shows`, or `This narrative is a research product`.

For dataset boundaries, do not invent a historical event. Describe the real historical state and place the dataset limitation in Data Note.

Preserve `LEFT Narrative→Data→Sources | CENTER Cesium | RIGHT vertical Time Bar` and internal Wiki/Wikidata viewer.

Hard invariants: Narrative 200/200; genuine-transition Cause researched 100%; NOT_RESEARCHED 0; Driver checked 100%; placeholder 0; meta-narrator hits 0; unsupported Cause/Driver 0; fake dataset-boundary events 0.

**WRITE HISTORY, NOT THE DATABASE.**
