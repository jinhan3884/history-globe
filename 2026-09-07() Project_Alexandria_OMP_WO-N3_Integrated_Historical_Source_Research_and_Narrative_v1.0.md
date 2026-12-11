# Project Alexandria / History Atlas
## OMP WO-N3 — Integrated Historical Source Research & Narrative v1.0
### Wikidata + Wikipedia History + Temporal Polygons + K2 Changes → Observation → Change → Cause → Driver → Narrative

**Priority:** CRITICAL — corrective implementation and research work order  
**Execution agent:** OMP (Oh My Pi)  
**Project:** History Atlas, historyatlas.net  
**Status:** Authoritative replacement for the previous Narrative implementation instructions.

> **Write history, not the database. Use all four source streams, not just the polygon data.**

## 0. Why this work order is necessary

The previous WO-C1, C1-HF1, N1 and N2 instructions failed to establish a compulsory, verifiable research pipeline. They permitted implementations that read the existing spatial/Change database, found no Cause, and generated generic prose or a placeholder. Merely changing the narrator from “the atlas” to passive voice does not repair this failure. Neither does inserting Wikipedia/Wikidata links without reading their actual contents.

The correct task is to **research the history represented by the selected entity and time interval, reconcile that history with the observed spatial changes, and then write a source-grounded historical explanation**.

This document supersedes the earlier Narrative-source, generation, completion, and research-gate instructions wherever they conflict. Preserve existing validated data, semantic safety rules and UI functionality. Do not run the older contradictory work orders again.

### The four compulsory input streams

| Stream | What must actually be consumed | Primary contribution |
|---|---|---|
| **A. History Atlas temporal polygons** | Before/after spatial states, time interval, entity identity, geometry and approved metrics | Observation: the represented historical states |
| **B. History Atlas K2 Changes** | Existing validated transition records, added/lost geometry and change metrics | Change: what changed between observations |
| **C. Wikidata** | Actual statements, qualifiers, references, linked entities/events, dates and relevant sitelinks | Structured historical facts, relationships and event discovery |
| **D. Wikipedia** | Actual article content, especially the entity's History chapter and the subsections overlapping the interval; relevant event articles | Historical context, chronology, Cause and Driver evidence |

**All four streams must be inspected and accounted for for each research candidate.** This does not mean inventing content when a source is unavailable or forcing every source to support every claim. It means performing real retrieval, recording the outcome, and using every relevant, reliable fact. Other reliable historical sources are used when the four streams do not sufficiently establish the history.

A stored QID, Wikipedia URL, source-availability flag, entity label or generic article description is **not evidence that the historical source has been read**.

---

## 1. First inspect the actual repository and current results

Before implementing, inspect the repository and report the actual state. Do not assume the counts in previous WO reports still describe the current build.

Locate the existing:

- entity registry and entity_id ↔ Wikidata QID/Wikipedia mappings;
- polygon source files, temporal SpatialStates and geometry/temporal QA gates;
- K2 Temporal Change outputs and stable Change identifiers;
- K3/K4 events, relationships and source provenance;
- WO-C1 Cause/Driver/Evidence/Narrative schema and generated records;
- existing 200-record PoC selection and results;
- Wikipedia/Wikidata ingestion/cache/extraction code, if any;
- current Narrative generator, templates/prompts, completion gates and source adapters;
- left panel and internal Source Viewer implementation.

Produce `reports/wo-n3/00-current-state.md` with real file paths, counts and a dependency diagram. Determine which external-source content has actually been fetched versus which records contain only IDs, links or placeholders.

### Reconcile source-count claims

The user has observed that Wikidata contains substantially more data than Wikipedia. Do not assume the meaning of “twice as much.” Report comparable units separately:

```text
Wikidata mapped entities
Wikidata retrieved entity documents
Wikidata relevant statements
Wikidata relevant referenced statements
Wikidata linked event/entity candidates
Wikipedia mapped entities
Wikipedia fetched articles
Wikipedia fetched History chapters/subsections
Wikipedia relevant passages/events
```

A QID count, article count, statement count and Narrative count are not interchangeable. Show how much of each source is **actually consumed by the research pipeline**, not merely stored.

---

## 2. Authoritative research and Narrative model

```text
ENTITY + TIME INTERVAL
        │
        ├── A. Temporal polygons → OBSERVATION
        │
        ├── B. K2 Changes → CHANGE
        │
        ├── C. Wikidata → structured facts, events, relations, dates
        │
        └── D. Wikipedia History → interval historical context
                                      │
                          Unified historical evidence workspace
                                      │
                          Event/territory/time reconciliation
                                      │
                          Specific event articles / other sources
                                      │
                         CAUSE research + DRIVER research
                                      │
                         Evidence-backed Narrative authoring
                                      │
                    Narrative → Data → Sources (left panel)
```

The required conceptual chain is:

**OBSERVATION → CHANGE → CAUSE → DRIVER → NARRATIVE**

Observation, Change and a **researched Cause result** are mandatory for a genuine historical transition. Driver is researched/checked and included when supported; it may remain UNKNOWN. An authentic historical Cause may remain unknown after genuine research. No historical fact may be fabricated to satisfy a completeness metric.

The four source streams are complementary, not competing. Wikidata must not be reduced to a QID lookup, Wikipedia must not be reduced to a link or introductory summary, and K2 must not be reduced to a decorative area number.

---

## 3. Source A — temporal polygons / Observation

Load the actual before/after states associated with each selected Change. Preserve original `entity_id`, stable state identifiers, source identifiers and approved geometry/temporal quality flags.

Minimum research payload:

```text
entity_id
historical_entity_name
entity_identity_status
observation_before_id
observation_after_id
observation_before_date
observation_after_date
geometry_refs
area_before_km2
area_after_km2
approved_spatial_metrics
geometry_status
temporal_status
source/provenance refs
```

Verify what political entity each polygon actually represents. A present-day country label must not automatically be treated as the name or sovereign status of the historical polity at an earlier date. Resolve predecessor/successor or territorial identity questions through the external sources; preserve ambiguity rather than silently equating modern and historical states.

**Observation dates are not automatically event dates.** A first available polygon does not establish a founding date, and a last available polygon does not establish dissolution.

---

## 4. Source B — K2 Change / spatial analysis

Reuse the validated K2 Change records; do not recompute or alter their semantics casually. Inspect the actual record and its before/after state links. Preserve the existing derivation gate and geometry quarantine.

Relevant fields include:

```text
change_id
entity_id
from_state_id
to_state_id
change_type
area_added_km2
area_lost_km2
net_area_change_km2
relative_change
centroid_shift_km
overlap/retained-area metrics
added_geometry_ref
lost_geometry_ref
change_confidence
source/provenance refs
```

If added/lost geometry is available, use it to identify the affected territory and to test whether proposed historical events concern the correct region. Do not invent a place label from centroid direction alone. Use reliable place/territory matching or retain an unlabelled spatial description.

### Distinguish spatial change from political explanation

`EXPANSION` does not imply conquest; `CONTRACTION` does not imply defeat. `APPEARANCE` does not imply foundation; `OBSERVATION_END` does not imply dissolution. K2 is the measured/derived outcome, not the historical Cause.

The existing K2 dataset contains ordinary adjacent-state changes as well as boundary/appearance/end records. Inspect current outputs to determine the exact eligible count. Previous reports mentioned 5,928 processed adjacent pairs and 11,670 total TemporalChange facts; these are historical handover figures, **not automatically the current research denominator**. Reconcile actual counts before reporting coverage.

---

## 5. Source C — Wikidata must be genuinely exploited

### 5.1 Fetch actual structured content

For the selected entity and interval, retrieve the authoritative Wikidata item and relevant linked items through existing or suitable Wikimedia APIs/SPARQL facilities. Prefer existing cache where fresh and complete enough. Do not fetch only the label, description and QID.

Inspect relevant statements with their:

```text
subject QID
property PID
value / linked QID
qualifiers
start/end/point-in-time
references
rank / relevant statement metadata
source revision/retrieval metadata
```

Candidate property families include, where actually present and semantically applicable:

- inception, dissolution and relevant dates;
- replaces/replaced by, predecessor/successor and relevant political relationships;
- significant events and related conflicts/treaties;
- capital and capital changes;
- rulers, offices, political status and administrative relationships;
- territorial/administrative relationships and relevant historical entities;
- associated events, participants and time-qualified relationships;
- Wikipedia sitelinks and source references.

**Do not assume every property exists or that its meaning establishes causation.** Inspect the repository's actual property mappings and Wikidata's property semantics. Use explicit property IDs in implementation documentation; do not invent property names or silently reinterpret statements.

### 5.2 Interval-based discovery

Build a bounded relevant-entity/event discovery process around the entity and its historical aliases/predecessors/successors. Include candidates whose event periods overlap the interval, events spanning an interval boundary, and time-qualified relationships whose validity overlaps it.

Do not use an uncontrolled global graph crawl. Bound traversal depth, candidate count and query cost; retain relevance reasons and rejected-candidate records. When a broad query is needed, query a defined event/property family and date range, not an arbitrary unlimited Wikidata neighborhood.

### 5.3 Use the information, not just the link

Convert relevant statements into a common historical-fact representation. Wikidata may contribute:

- an actual event date;
- a named war or treaty;
- a ruler or succession;
- a political-status relationship;
- an entity relationship;
- a linked historical territory;
- a reference to a source that warrants further reading.

Each fact must retain QID/PID, qualifiers, references and provenance. A Wikidata statement can be useful as a discovery candidate without being sufficient proof of a direct Cause.

---

## 6. Source D — Wikipedia History is a compulsory contextual input

### 6.1 Fetch the entity's actual historical article content

Resolve the appropriate Wikipedia article for the historical entity, not blindly the present-day country page. Inspect the available entity mapping, relevant historical polity page and, when necessary, the modern country page's history as context. Preserve mapping confidence and distinguish these identities.

Retrieve the **History chapter, its hierarchy of subsections and the actual text content** using suitable Wikimedia content APIs or existing compliant cached content. Preserve section titles/anchors and source revision metadata.

Do not stop at:

```text
article title
Wikidata QID
Wikipedia URL
introductory extract
```

Those are not sufficient for interval Narrative research.

### 6.2 Match the History chapter to the selected interval

For an interval `[t0,t1]`, identify all History subsections relevant to the period. Include broad sections that contain it and events that span its boundaries. A heading's date range is a clue, not a replacement for reading its text.

Example:

```text
Hungary: 1700 → 1800
        ↓
Wikipedia Hungary → History
        ↓
Relevant broad section (e.g. 1699–1918)
        ↓
Read actual subsection text and relevant linked articles
        ↓
Extract events/processes relevant to 1700–1800
        ↓
Separate broad historical context from events directly
responsible for the particular mapped territorial change
```

A section covering 1699–1918 must not be copied wholesale into a 1700–1800 Narrative. Conversely, an event beginning before 1700 or ending after 1800 must not be automatically discarded if it is relevant to the interval. Extract temporal claims at the passage/event level, account for reigns and ongoing processes, and retain uncertain dates.

### 6.3 Use specific event articles when needed

Follow relevant article links to wars, treaties, annexations, independence movements, successions and other events. Read the relevant sections, including background/causes, chronology, outcome/aftermath and territorial/political consequences.

The entity History chapter is the **contextual backbone**. Specific event articles and other reliable sources establish the detailed Cause and Driver relationship. Wikipedia prose must not be treated as proof merely because an event and a polygon change share a century.

### 6.4 If the article is insufficient

Record missing/poor coverage and try the appropriate historical polity article, language alternatives when useful and supported, and other reliable historical sources. Do not fabricate a History section. Do not treat an unavailable article as a successful retrieval.

---

## 7. Other reliable sources and source handling

When Wikipedia/Wikidata do not sufficiently establish the history, use appropriate encyclopedic, academic, book, archival, museum, university or official historical sources. Save provenance, relevant evidence and the relationship supported. Do not silently substitute model knowledge for source evidence.

Respect source licensing, attribution and applicable Wikimedia API/content-use requirements. Retain canonical URLs, page/revision IDs where available, retrieval timestamps, and source attribution. Cache retrieved material responsibly, use bounded concurrency/rate limits/retries, and do not bypass access restrictions. Public Narrative must be original source-grounded synthesis, not a wholesale reproduction of Wikipedia or another copyrighted text.

---

## 8. Build a unified historical evidence workspace

The four streams must converge before Narrative writing. Do not pass four unrelated text blobs directly into a generic template.

Implement or adapt a minimal repository-compatible representation (JSON/SQLite/current data layer; no graph-DB migration required):

```text
ResearchCase
  case_id
  entity_id
  interval
  change_id(s)
  case_kind
  source_coverage
  observation_refs
  change_refs
  historical_facts[]
  event_candidates[]
  reconciled_events[]
  cause_links[]
  driver_claims[]
  research_log
  unresolved_issues[]
  narrative
  data_note
```

### 8.1 HistoricalFact

```text
fact_id
subject_entity_id
predicate / fact_type
value / linked_entity_id
event_id (when applicable)
valid_from / valid_to / date_precision
geographic_scope (when supported)
source_evidence_ids[]
source_status
confidence / dispute status
```

### 8.2 SourceEvidence

```text
evidence_id
source_type
source_title
canonical_url
source_item_id / QID / PID / page_revision / section_anchor
retrieved_at
relevant_excerpt_or_evidence_note
linked_fact_or_claim_id
evidence_role
verification_status
```

Store appropriate source references and bounded excerpts/notes. Do not copy entire external articles into public output. Source evidence should be detailed enough to permit verification of the claim.

### 8.3 SourceCoverage — mandatory for each stream

```text
case_id
source_stream
attempted_at
retrieval_status
resolved_source_ids[]
content_fetched
relevant_items_found
items_used_in_research[]
items_used_in_narrative[]
reason_if_no_relevant_content
errors / retry_history
```

Allowed dispositions should distinguish:

```text
USED
INSPECTED_NO_RELEVANT_FACTS
UNAVAILABLE_AFTER_ATTEMPT
AMBIGUOUS_MAPPING
RETRIEVAL_FAILED
NOT_ATTEMPTED
```

`NOT_ATTEMPTED` or an unexamined source ID must not pass the corresponding source-inspection gate. `RETRIEVAL_FAILED` must not be misreported as a successful search that found no historical cause. A genuinely unavailable source may be documented, but other sources should be pursued where necessary.

### 8.4 Reconcile duplicate and conflicting facts

Wikidata and Wikipedia may describe the same event. Merge candidates by historical identity, not just identical strings or dates. Preserve distinct sources and their provenance. A Wikidata statement and a Wikipedia article that derive from the same underlying source are not automatically two independent confirmations.

Conflicting dates, territorial definitions, political identities or interpretations must be flagged for review, not silently resolved in favor of whichever source was retrieved first.

---

## 9. Research the actual historical Cause

For each genuine historical transition, identify the documented event/process that produced the relevant Change. Use the unified workspace to generate candidates, then verify:

**time compatibility + entity compatibility + geographic compatibility + source-supported territorial/political outcome.**

The source must support the connection between the event/process and the change, not merely mention both separately.

Possible types include war/conquest, treaty/cession, annexation, succession, dynastic union, secession, independence, revolution, colonization/decolonization, federation/unification, partition and dissolution. Preserve the existing taxonomy where compatible.

### 9.1 Multiple events and compound intervals

One 100-year polygon transition may aggregate several historical changes. Support:

```text
one Change → multiple Cause/Event links
one Event → multiple polity Changes
WAR → TREATY → CESSION
```

When evidence permits, decompose the mapped difference into meaningful territorial components and link the corresponding events. Preserve the parent K2 Change ID; do not replace the validated geometry. A broad interval may need several Causes and a chronological explanation rather than one invented “main cause.”

If only part of the spatial change is explained, record that explicitly. A confirmed Cause for one component must not be presented as explaining the entire polygon difference.

### 9.2 Cause status

```text
CONFIRMED
PROBABLE
DISPUTED
UNKNOWN_AFTER_RESEARCH
NOT_RESEARCHED
```

`NOT_RESEARCHED` is not a completed result for a genuine transition. `UNKNOWN_AFTER_RESEARCH` requires a real research log and an explanation of what remains unresolved. Research failure due to an unavailable network/source is not automatically the same as historically unknown Cause.

---

## 10. Research Driver when possible

Driver answers why the causal event/process occurred, one level deeper than the direct Cause. Use relevant History background and specific event background/causes sections, plus other reliable sources as needed.

Possible categories include strategic/security, political, dynastic, economic, religious, colonial, internal instability, external pressure and other source-supported factors. Multiple Drivers and disputed interpretations are allowed.

Do not infer `war → resources`, `expansion → imperial ambition`, or `contraction → internal weakness` without evidence. Driver may remain UNKNOWN after a documented check. Do not introduce a separate historical Theory/prediction engine.

---

## 11. Classify dataset boundaries correctly

Before Cause research, distinguish:

```text
HISTORICAL_TRANSITION
DATASET_BOUNDARY
```

A first/last available polygon is not automatically a historical foundation/dissolution. For a pure DATASET_BOUNDARY, there is no artificial event for which a Cause must be invented.

Use:

```text
cause_status = NOT_APPLICABLE_DATASET_BOUNDARY
```

Research and write the actual historical political/territorial context around that date. Put the dataset limitation in a separate Data Note. Do not count this exception as a failure to research a genuine transition.

### Namibia 1945 regression case

If the Namibia 1945 record is merely the first available spatial observation, research the actual political status of the territory around 1945, including its historical relationship with South African administration where supported. Do not invent Namibian foundation in 1945 or treat the modern country name as proof of sovereignty at that date. Explain real historical context and any genuine relevant change; put “first available dataset observation” in Data Note. Actual facts and dates must be verified from retrieved sources before publication.

---

## 12. Narrative authoring — neutral historical researcher

**History Atlas is the delivery medium, not the narrator.** The Narrative must be about the historical polity, territory, people, institutions, events and processes.

### Required content for genuine transitions

1. **Observation:** historical state before and after.
2. **Change:** what spatial/political change occurred.
3. **Cause:** researched direct event/process or an honest `UNKNOWN_AFTER_RESEARCH` conclusion.
4. **Driver:** source-supported explanation of why the event/process occurred, when available.
5. **Historical context/consequence:** explain the relevant interval and the resulting historical situation.

Wikipedia History provides the interval's contextual backbone. Wikidata contributes structured facts and events. K2 identifies what needs explaining. The final prose synthesizes them, not merely lists them.

### Length and style

Default 120–250 English words; longer complex 100-year intervals may use approximately 300–400 words where necessary. Use meaningful paragraphs and enough detail to explain multiple important events. Do not pad to a target length. The user-facing language should follow the app's selected language; preserve original names and appropriate historical terminology.

Use a neutral, accurate, readable historian's voice. Distinguish established facts, probable interpretations and disputes. Do not introduce unsupported details from the LLM's general knowledge. Do not invent a Cause/Driver to create a smooth story.

### Forbidden public Narrative language

```text
The atlas first observes...
History Atlas records/shows...
The dataset shows...
The polygon shows...
The map therefore shows...
This narrative is a research product...
The change-cause pipeline...
In the first recorded slice...
measurement confidence...
dataset boundary...
```

Do not merely replace these phrases with passive voice. Rewrite the passage as historical prose. Dataset/method/research-status statements belong in Data/Data Note, not in the historical Narrative.

### Titles

Use historical titles, not database labels. For example, `Namibia under South African administration, 1945` is a suitable form if source verification supports it; `Namibia: first observed (dataset boundary) 1945 CE` is not.

### Source-bounded drafting

Use the available LLM authoring capability if helpful to synthesize the verified evidence into fluent prose. Do not build a new chatbot, RAG product or separate inference service solely for this WO. The authoring input must be a bounded evidence pack, and the output must pass factual/claim-level verification. Deterministic code should manage extraction, structure, coverage, validation and rendering; it should not substitute generic templates for historical research.

A complete Narrative is not achieved merely by changing a template or removing placeholder words.

---

## 13. Claim-level verification and completion gates

Every asserted Cause and Driver claim must have evidence. Historical context claims must also be traceable to an appropriate source; quantitative spatial claims must reference the approved Observation/Change records.

Create an audit containing:

```text
case_id / change_id
case_kind
observation_verified
change_verified
wikidata_inspected
wikipedia_history_inspected
source_coverage_dispositions
interval_facts_extracted
cause_researched
cause_status
cause_links[]
cause_geographic_match_checked
driver_checked
driver_status
narrative_present
narrative_claim_evidence_coverage
unexplained_change_components[]
unsupported_claim_count
meta_narrator_hit_count
completion_status
```

### Completion states

Use at least:

```text
COMPLETE_SOURCE_GROUNDED
COMPLETE_WITH_RESEARCHED_UNCERTAINTY
INCOMPLETE_RESEARCH
INCOMPLETE_SOURCE_RETRIEVAL
REQUIRES_MANUAL_REVIEW
NOT_APPLICABLE_DATASET_BOUNDARY (Cause disposition only)
```

A genuine transition may be complete with researched uncertainty, but must not be called a confirmed causal explanation. A partially explained multi-event interval must disclose its unresolved components. If source access fails or the evidence is insufficient to establish essential historical claims, retain an incomplete/review state rather than publish invented prose or claim success.

**Do not confuse “Narrative text exists” with “historical research is complete.”** The UI may offer an explicitly labelled preliminary historical context for incomplete cases, but must not present it as a completed causal Narrative. Never use `Narrative for the change is not researched.` as the entire public explanation.

---

## 14. User interface — preserve the approved layout

```text
LEFT: one continuous vertical scroll panel
  NARRATIVE
  ↓
  DATA
  ↓
  SOURCES

CENTER: Cesium Globe
RIGHT: vertical Time Selection Bar
```

The Narrative is the human-facing historical explanation. Data contains structured Observation, Change, Cause, Driver, research/completion status and a visually secondary Data Note. Sources contains the actual relevant source references and claim/evidence links.

Keep the existing internal Wikipedia/Wikidata Source Viewer. Default source-link click must not navigate the current historyatlas.net page away. Preserve globe camera, selected entity/change, year and panel state. An explicit `View original ↗` action inside the viewer may open the canonical source in a new browser tab. Do not rely on a raw external-site iframe as the primary viewer.

Do not redesign Cesium or move the left panel/right Time Bar. Preserve existing valid UI features unless a specific migration is necessary and documented.

---

## 15. Execution plan — prove real source use before mass rollout

### Phase 0 — Inventory and root-cause audit

Inspect current code, schemas, source payloads and actual generated results. Report exactly why the current generator did not consume Wikipedia History and Wikidata sufficiently. Identify stale/cached/generated placeholder data and the code paths that produced it.

### Phase 1 — 20 end-to-end research cases

Select 20 representative records from the existing PoC, including Hungary 1700–1800 where an actual compatible record exists, Namibia 1945 if present, a Roman/Dacia example if present, and additional difficult/ordinary cases across eras, regions and change types. Do not fabricate a sample record merely to include an example; use explicit test fixtures if needed.

For each, prove all four streams were inspected, actual content was retrieved, facts were extracted, Cause/Driver were researched, and a source-grounded Narrative was written. Include a source-to-claim audit and full Narrative in the manual-review package. Do not hide difficult cases behind famous examples.

### Phase 2 — Reprocess the existing 200-record PoC

After the Phase 1 pipeline works, apply it to all existing 200 PoC records. Reuse validated data/evidence but **rewrite Narratives from the corrected research workspace**, not by cosmetic replacement of old prose. Perform actual missing-source research and retain failure/review states honestly.

The target is 200/200 research cases with recorded source dispositions and historically appropriate Narrative outcomes. Do not claim all Causes are confirmed or all sources exist. A genuine transition with `NOT_RESEARCHED` is unfinished, and a retrieval failure must be reported rather than disguised as UNKNOWN_AFTER_RESEARCH.

### Phase 3 — Prepare full-dataset rollout

After the 200-record quality report is reviewed, provide an executable rollout plan for all validated eligible Change records, including dataset boundaries handled separately. Use bounded batches, resumable checkpoints, caching, deduplication, retry limits and incremental updates. Maintain a coverage dashboard and prioritize missing Cause/evidence. Do not launch an unbounded worldwide research crawl before the quality gate is accepted.

The product goal remains comprehensive coverage of the History Atlas temporal dataset, not a permanent 200-record demonstration.

---

## 16. Required research-usage report

For the 20-case proof and 200-case PoC, report exact counts, not a blanket PASS:

```text
cases total
HISTORICAL_TRANSITION / DATASET_BOUNDARY
Observation loaded / verified
K2 Change loaded / verified
Wikidata attempted / fetched / relevant facts / used facts
Wikipedia attempted / fetched / History sections read / relevant passages / used passages
specific event articles fetched / used
other reliable sources fetched / used
Cause CONFIRMED / PROBABLE / DISPUTED / UNKNOWN_AFTER_RESEARCH / NOT_RESEARCHED
Driver SUPPORTED / PROBABLE / DISPUTED / UNKNOWN
multi-Cause cases / partially explained cases
COMPLETE_SOURCE_GROUNDED
COMPLETE_WITH_RESEARCHED_UNCERTAINTY
INCOMPLETE_RESEARCH
INCOMPLETE_SOURCE_RETRIEVAL
REQUIRES_MANUAL_REVIEW
unsupported claim count
meta-narrator hit count
```

Report source coverage by era, region and change type. Distinguish statements discovered from statements actually used and cited. Provide actual failed queries/retrieval reasons and unresolved mapping cases. Do not manufacture percentages to satisfy the work order.

---

## 17. Mandatory tests

Add unit/integration/data-quality tests for at least:

1. All four source streams are represented in each ResearchCase's coverage ledger.
2. QID/URL availability alone does not satisfy Wikidata/Wikipedia content inspection.
3. Actual Wikidata statements, qualifiers and references are retained.
4. Actual Wikipedia History section text is retrieved and interval-relevant passages are extracted.
5. Broad date-range sections are not copied wholesale or excluded merely because headings extend outside the interval.
6. Events spanning interval boundaries are handled correctly.
7. Historical entity identity is not silently equated with the modern country name.
8. Duplicate Wikidata/Wikipedia event candidates are reconciled without pretending source independence.
9. Cause requires temporal, entity, geographic and source-supported outcome matching.
10. An unrelated same-period war cannot become Cause.
11. Multiple Causes may explain one Change; partial explanation is not presented as complete.
12. APPEARANCE does not automatically become FOUNDATION.
13. OBSERVATION_END does not automatically become DISSOLUTION.
14. Dataset boundaries cannot acquire fabricated historical Causes.
15. UNKNOWN_AFTER_RESEARCH requires an actual research log; retrieval failure is distinguishable.
16. Cause/Driver assertions require evidence; context claims and spatial metrics retain source links.
17. `NOT_RESEARCHED` genuine transitions cannot be marked COMPLETE.
18. Narrative text existence alone cannot satisfy the research-completion gate.
19. Forbidden atlas/dataset/pipeline narrator phrases are flagged (with only justified, explicit exceptions).
20. Narrative contains historical Observation, Change and researched Cause result for genuine transitions.
21. Source claims do not overstate the spatial area/territory actually explained.
22. Data Note retains dataset limitations outside historical prose.
23. Narrative → Data → Sources scroll order remains intact.
24. Internal Wikipedia/Wikidata viewer preserves History Atlas context.
25. Existing geometry/temporal quarantine and provenance gates remain intact.
26. Rebuilds invalidate stale Narrative/cache artifacts when source content, evidence or linked Change changes.

Run existing tests, typecheck, lint, build and browser/visual smoke. No fatal console errors. Provide actual test counts and failures.

---

## 18. Deliverables

Use repository-compatible paths; suggested organization:

```text
reports/wo-n3/
  00-current-state.md
  01-source-inventory-and-coverage.md
  02-ingestion-and-research-architecture.md
  03-20-case-manual-review.md
  04-200-case-results.md
  05-semantic-and-claim-audit.md
  06-ui-regression.md
  07-full-rollout-plan.md
  08-implementation-summary.md

data/research/ (or existing equivalent)
  source snapshots/cache metadata
  unified historical facts
  research-case/source-coverage records
  event/cause/driver links
  evidence and narrative records
```

Provide actual implementation files, schema migrations/adapters if needed, tests, source/research logs, 20 full examples, 200-case machine-readable audit, coverage dashboard/report, screenshots and exact changed-file list. Preserve stable IDs and existing validated data. Do not introduce Neo4j, a new database platform or a large unrelated architectural rewrite merely to implement this.

---

## 19. Acceptance criteria

A PASS requires demonstrated real research, not just code compilation or placeholder elimination.

- Source inventory and current-state discrepancies documented.
- All four streams are actually inspected/accounted for in every processed case.
- Wikidata statements and Wikipedia History content are demonstrably consumed, not merely linked.
- 20 end-to-end cases have source-to-claim evidence and reviewed historical Narratives.
- Existing 200 PoC cases have honest research/source/completion dispositions.
- Every genuine transition marked COMPLETE has Observation, Change and a researched Cause result.
- Driver is checked; unsupported Driver claims are absent.
- Dataset boundaries are distinguished from historical events.
- Unsupported Cause/Driver claims = 0 in the accepted output.
- No generic “not researched” placeholder is presented as a completed Narrative.
- No atlas/dataset/pipeline narrator language in accepted historical Narrative.
- No false 100% Cause-identification claim; unknown, disputed and incomplete records remain explicit.
- Existing geometry/temporal/identity safety gates remain intact.
- UI and internal source-navigation regressions pass.
- Tests, typecheck, lint, build and browser smoke pass.

If real source retrieval cannot be performed, stop the affected research stage, report the blocker and leave records incomplete. Do not substitute fabricated results or declare research PASS.

---

## 20. Final OMP report format

```text
WO-N3 STATUS: PASS / PARTIAL / FAIL

1. Root cause of previous implementation failure
2. Actual repository/source inventory and reconciled counts
3. Wikidata ingestion and real usage results
4. Wikipedia History retrieval and interval extraction results
5. Polygon/Observation integration
6. K2 Change integration
7. Unified historical evidence workspace
8. Cause research and spatial/event matching
9. Driver research
10. Dataset-boundary handling
11. Narrative authoring and claim verification
12. 20-case manual-review package
13. 200-case quantitative results and incomplete cases
14. Source/provenance/semantic audit
15. UI and internal source-viewer regression
16. Tests/typecheck/lint/build/browser results
17. Files changed
18. Known limitations and unresolved research
19. Full-dataset rollout plan
```

All numerical claims must use actual generated reports. Include links/paths to the evidence and examples. Do not mark the work PASS merely because a generic Narrative exists for every row.

---

## 21. OMP EXECUTION PROMPT — copy this into OMP

Implement **WO-N3 Integrated Historical Source Research & Narrative v1.0** as the authoritative replacement for the previous Narrative-generation instructions.

The user requires ALL FOUR source streams to be used:

**(1) History Atlas temporal polygons, (2) validated K2 Changes, (3) Wikidata structured facts, and (4) Wikipedia History chapter/subsections and relevant historical articles.**

Do not treat Wikidata as only a QID lookup or Wikipedia as only a URL/intro summary. For every entity-time research case, retrieve and inspect the actual relevant content, record what was used, reconcile the historical facts and events with the spatial Change, then research direct Cause and source-supported Driver.

The compulsory historical chain is:

**OBSERVATION → CHANGE → CAUSE → DRIVER → NARRATIVE.**

Observation, Change and researched Cause are mandatory for genuine historical transitions. Driver is checked and included when supported. `NOT_RESEARCHED` cannot be a completed Cause. A genuine failed research attempt may result in UNKNOWN_AFTER_RESEARCH; never fabricate a Cause or Driver.

**Write history, not the database.** The narrator is a neutral historical researcher. Do not write “The atlas first observes,” “The dataset shows,” “The polygon shows,” or “This narrative is a research product.” Move dataset/method limitations to Data Note. Distinguish genuine historical transitions from dataset boundaries, and distinguish polygon observation dates from actual event dates. A 100-year interval may require multiple historical events and Causes.

First inspect the actual repository/source inventory. Prove the full pipeline on 20 representative cases, then reprocess the existing 200-case PoC with real source retrieval, evidence and honest completion statuses. Deliver the quantitative coverage report and full-dataset rollout plan. Do not start an unbounded mass crawl before the quality gate is accepted.

Preserve **LEFT Narrative → Data → Sources, CENTER Cesium, RIGHT vertical Time Bar**, and the internal Wikipedia/Wikidata Source Viewer that keeps the user on History Atlas by default.

**Do not report success on the basis of placeholder removal, generic template text, stored QIDs/URLs, or fabricated source coverage.** Every accepted historical claim must be traceable to actual source evidence or approved spatial data.

Think in decades. Build in days. History has coordinates.
