# Project Alexandria / History Atlas
## OMP WO-N5 — Complete Union Historical Narrative & Full-Coverage Delivery v1.0
### Wikidata ∪ Wikipedia ∪ History Atlas Knowledge Graph → Observation → Change → Cause → Driver → Narrative

**Priority:** CRITICAL — corrective implementation and full product delivery  
**Execution agent:** OMP (Oh My Pi)  
**Product:** History Atlas, historyatlas.net  
**Authority:** This work order supersedes the conflicting Narrative selection, source-filtering, length, completeness, rollout and acceptance instructions in WO-C1, C1-HF1, N1, N2, N3 and N4. Reuse their valid code, source caches, research evidence, KG artifacts, tests and UI components. Do not rerun obsolete work orders or discard useful research.

> **The user's requirement is the UNION of the three sources, not a summary selected by the developer, not an intersection, and not a Cause-filtered subset. Collect and preserve all relevant historical content in the selected Entity–Time scope, then write the complete historical account using Observation → Change → Cause → Driver. Deliver the account in the running product.**

---

## 0. The precise error to correct

The user repeatedly requested that the contents of Wikidata, Wikipedia and the History Atlas Knowledge Graph be combined. Previous instructions introduced unauthorized restrictions such as “select important facts,” arbitrary Narrative word limits, Change-keyed research cases, limited property lists, and a 200-case demonstration being treated as the completion target. Those restrictions allowed the system to omit relevant historical information and publish generic KG-only descriptions even when Wikipedia/Wikidata contained extensive history.

The reported N4 result was 653 contexts for 185 entities, with 73 contexts receiving three streams, 34 receiving two, and 546 KG-only. France 1945 remained research-pending, despite being an explicit acceptance case. These are reported handover figures, not independently verified repository facts. Inspect the actual artifacts and reconcile them before modifying the system.

**Do not solve this by changing the wording of the placeholder, by making a longer generic paragraph, or by merely adding source links. The actual historical content must be retrieved, integrated, authored and rendered.**

### 0.1 Explicitly revoked instructions

The following are not authorized product requirements and must not be used to exclude material:

- “Select only important facts.”
- “Use only the most significant three/five events.”
- “Keep the Narrative to 70–120, 120–250, or any other fixed number of words.”
- “Use Wikipedia only to verify the Cause of a K2 Change.”
- “Use Wikidata only for QID, label, description, sitelink or a few fixed properties.”
- “Require an external fact to have a matching KG/K2 record before including it.”
- “Require a fact to appear in two or three sources before including it.”
- “Do not write a Narrative when no territorial Change is indexed.”
- “Treat completion of the old 200-change PoC as completion of the product's historical coverage.”
- “Treat a resolvable citation or a passing draft validator as proof of historical completeness.”

Do not reintroduce equivalent restrictions under different names such as salience ranking, top-k fact selection, token-budget pruning, significance thresholds, or a fixed maximum number of paragraphs/events.

---

## 1. Authoritative scope and the meaning of UNION

For a selected entity and historical time context, define:

```text
W = all relevant historical facts extracted from Wikipedia content
D = all relevant historical facts extracted from Wikidata content
K = all relevant knowledge obtained from the existing History Atlas KG

U = W ∪ D ∪ K
```

The union is a union of **historical information**, not merely a list of URLs, QIDs or article titles. Each source is an independent contributor. A Wikipedia-only fact, a Wikidata-only fact and an HA-only fact must all survive. Absence from another source is not a reason for deletion. A contradiction is preserved as a conflict, not silently converted into a consensus.

The three sets must be compared at the same semantic fact grain. A QID, an article, a statement, a passage and a historical fact are not interchangeable counting units. Duplicate representations of the same fact may be merged only with their source evidence retained. The normalized union must contain every accepted distinct fact from each of its three inputs.

### 1.1 Information preservation is mandatory

For every context, construct a complete, queryable union evidence set first. Do not discard source facts because they are not needed to explain a territorial Change, because another source does not mention them, or because the proposed prose is becoming long.

The final Narrative must faithfully incorporate the historical information in that union within the selected Entity–Time scope. Organize, deduplicate and paraphrase the information, but do not independently decide to omit source-supported history as “less important.” A long interval may require a long account, multiple paragraphs, chronological subsections and an expandable continuation. Use those presentation mechanisms instead of dropping content.

This is not a requirement to reproduce entire Wikipedia articles verbatim, to include unrelated material outside the selected context, or to invent information that is unavailable. It is a requirement to preserve and express the relevant historical facts. Original source text and provenance remain available in the evidence store and Source Viewer; public prose must be an original, accurately attributed synthesis that respects source licenses and copyright.

### 1.2 What is allowed to be excluded or deferred?

Only an explicitly recorded, justified disposition may remove a candidate from the accepted context:

- genuinely outside the requested entity/time scope and its necessary historical context;
- exact duplicate, merged without loss of information or provenance;
- demonstrably wrong entity/identity mapping;
- invalid or unsupported factual assertion, with the reason and evidence retained;
- genuinely unavailable material after documented retrieval attempts;
- unresolved ambiguity/conflict, which remains visible as uncertainty rather than being silently discarded.

A fact's lack of a K2 Cause link, lack of a second source, rarity, small historical scale, or lack of a high salience score is **not** an exclusion reason. Do not silently prune evidence to fit an LLM context window. Use chunked, resumable extraction and composition with a completeness ledger instead.

---

## 2. Primary user input: Entity + Year / historical interval

The default Narrative is a period account, not a Change detail.

```text
HistoricalContext {
  context_id
  entity_id
  selected_year
  interval_start
  interval_end
  language
  optional_focus
}
```

`entity_id` is the internal HA identity. A selected `change_id` is optional and must never be required to display the default account. Clicking an entity on the globe at 1945 must resolve an appropriate historical interval containing 1945 and load its account immediately when available.

### 2.1 Correct interval semantics

Inspect and correct the existing Entity–Time resolver. Preserve irregular time slices, BCE/CE dates, historical entity validity and source chronology. A selected year must belong to exactly one default context under the published interval convention, unless an explicitly documented overlapping-context view is offered. Do not accidentally map year 1945 to a period that excludes 1945, or attach a 1700 selection to a context ending at 1700 when that endpoint is exclusive.

Observation dates and historical event dates remain distinct. Do not assume a 100-year interval always exists or that a first/last polygon is a foundation/dissolution. A broad historical interval must accommodate relevant events spanning its boundaries and necessary preceding context.

### 2.2 No-Change behavior

No indexed K2 territorial Change does not mean no history. The default period account must still contain Wikipedia/Wikidata historical information and other relevant KG knowledge. A focused Change view is optional and returns to the period account without destroying it.

---

## 3. Source A — Wikidata: consume the actual structured information

Do not treat Wikidata as an identity lookup. For every Entity–Time context, retrieve the relevant item's actual statements, statement values, property IDs, qualifiers, temporal validity, ranks, references, linked entities/events and relevant sitelinks. Reuse valid cached source content; inspect whether the cache is complete and current enough for the requested research.

Use actual property semantics rather than a fixed short property whitelist. Investigate relevant available families such as historical identity, inception/dissolution, predecessor/successor, government and political status, administrative relationships, rulers/offices, capitals, events, wars, treaties, participants, places, territorial relationships, dates and other historical facts present in the item or appropriately linked items. Do not invent property meanings or assume that an ordinary relationship proves causation.

Use bounded, resumable discovery by relevant entity relationships, aliases, event/property families and temporal scope. Bounds are operational safeguards, not permission to silently discard relevant facts. If a batch, page, graph traversal or API result is truncated, continue through checkpoints or report the source as incomplete. Record discovered, retrieved, inspected, relevant, used and unresolved statement counts separately. Preserve qualifier/reference details, not just predicate/value.

A Wikidata-only fact must remain eligible for the Narrative without a matching Wikipedia or KG fact. Its evidence and uncertainty must be retained. Wikidata statements can contribute Observation, Change, Event, Relationship and, when adequately supported, Cause/Driver information; do not confine them to event discovery only.

---

## 4. Source B — Wikipedia: read the actual History, not the introduction

Resolve the appropriate historical polity article, history-of article and, where useful, the modern country History article. Do not blindly equate a present-day country with a historical sovereign state. Preserve mapping confidence and the distinction between historical identities.

### 4.1 Required retrieval

Retrieve the actual History chapter, its complete subsection hierarchy and the relevant body text. Use supported Wikimedia content APIs or compliant cached content. Preserve page identity, revision, section titles/anchors, source URL, retrieval time and citation references. Do not count a title, QID, URL, introductory extract or section heading as having read the History.

If the appropriate article has no suitable History section, inspect relevant historical polity/history-of articles, supported language alternatives and other reliable sources. Do not fabricate a section or claim retrieval success when the content is unavailable.

### 4.2 Read the selected time interval completely

For Hungary 1700–1800, for example:

```text
Hungary + 1700–1800
  → appropriate Wikipedia article(s)
  → History hierarchy
  → section(s) covering/overlapping the interval, e.g. 1699–1918
  → actual body text, not just the heading
  → all relevant passages, events and ongoing processes for 1700–1800
  → relevant linked event/history articles
  → normalized historical facts with source locations
```

Do not copy an entire 1699–1918 section into a 1700–1800 account merely because its heading overlaps. Equally, do not discard relevant paragraphs because they lack a four-digit year, concern an ongoing reign/process, or cross the interval boundary. Resolve temporal meaning from the actual text and its section/paragraph context. Preserve uncertain dates.

Do not reduce the History section to a selected list of wars, treaties or “major” events. Preserve all relevant political, diplomatic, military, institutional, social, economic, cultural, administrative and other historical information present in the selected period. Follow relevant links where necessary to understand events, background, chronology, results and consequences. Other reliable sources may supplement missing or disputed information.

Wikipedia is an independent historical information stream, not merely a source used to validate KG Causes. Its relevant content must contribute even when the KG has no corresponding event or territorial Change.

---

## 5. Source C — History Atlas Knowledge Graph: use the whole relevant KG

Inspect the actual current KG schema and artifacts, then retrieve all relevant existing knowledge for the selected entity/time, including:

```text
K1 / Entities and historical identities
SpatialStates / temporal polygons
K2 TemporalChanges and approved spatial metrics
K3 Events
K4 Relationships
K5 Patterns and Sequences
Sources, provenance, confidence and quality status
Other existing relevant validated KG artifacts
```

Do not reduce the KG to polygon area or K2. Do not omit K3/K4/K5 because the selected entity has no K2 Change. Preserve all valid relevant source and derived knowledge; record unavailable or quarantined artifacts explicitly. If a K5 file is a cloud placeholder, recover the actual current artifact or use a verified equivalent without inventing data or silently reporting it as fully loaded.

KG-derived patterns are observations/derived knowledge, not automatically Causes, Drivers, historical laws or predictions. Preserve the existing identity, temporal, geometry quarantine, provenance and confidence safeguards. Do not alter the historical polygon dataset or recompute K2 merely to produce more Narrative content.

The HA KG is an equal contributor to the union, **not the gatekeeper for Wikipedia or Wikidata**.

---

## 6. Unified Historical Evidence Set — implementation contract

Construct one complete research workspace per Entity–Time context. Reuse the existing JSON/SQLite/data layer and stable IDs. Do not introduce a new graph database or unrelated platform rewrite.

Minimum logical records:

```text
HistoricalContext
  context_id, entity_id, selected_year, interval_start, interval_end
  language, identity_resolution, source_coverage_ledger
  fact_ids[], event_ids[], observation_ids[], change_ids[]
  relationship_ids[], pattern_ids[], narrative_id
  research_status, completion_status, input_fingerprint

HistoricalFact
  fact_id, subject_entity_id, predicate/fact_type, value
  valid_from, valid_to, date_precision, region/place_refs
  source_streams[], source_evidence_ids[]
  verification_status, confidence, conflict_group_id
  context_relevance_reason, disposition

HistoricalEvent
  event_id, name, event_type, dates, participants, places
  source_evidence_ids[], historical_relationships[]

ChangeCause
  change_or_event_id, cause_event_or_process_id
  cause_type, mechanism, explained_component_refs[]
  causal_status, source_evidence_ids[]

Driver
  cause_or_event_id, driver_type, explanation
  status, confidence, source_evidence_ids[]

Narrative
  context_id, headline, body/structured_sections[]
  completion_status, source_evidence_ids[], claim_evidence_map
  fact_coverage_map, data_note, authoring_version, input_fingerprint
```

### 6.1 Preserve the union at fact level

Merge duplicate facts only after verifying semantic identity. Retain every source reference and original source-specific value/qualifier. Do not merge different entities because names or dates match. Do not silently reconcile conflicting dates or interpretations. Preserve all independent facts, including facts unsupported by other streams and facts unrelated to K2.

### 6.2 Mandatory per-context coverage ledger

For each stream record:

```text
NOT_ATTEMPTED
FETCHED / INSPECTED
USED
INSPECTED_NO_RELEVANT_FACTS
UNAVAILABLE_AFTER_ATTEMPT
AMBIGUOUS_MAPPING
RETRIEVAL_FAILED
INCOMPLETE_RETRIEVAL
```

Record exact source identities, retrieval attempts, pages/sections/statements inspected, relevant facts extracted, facts in the union, duplicate merges, conflicts, and any justified exclusions. A source link is not content consumption. `NOT_ATTEMPTED` or `INCOMPLETE_RETRIEVAL` cannot be disguised as “no relevant facts.”

### 6.3 Mathematical completeness checks

Use comparable, normalized semantic fact sets. For each context:

```text
W_accepted ⊆ U
D_accepted ⊆ U
K_accepted ⊆ U

U = distinct(W_accepted ∪ D_accepted ∪ K_accepted)
```

Report source-only and shared facts, duplicate merges and conflicts. Do not compare raw QID counts with Wikipedia passage counts and call the result “twice as much.” If a fact appears in two sources, its content is represented once and both provenance references survive. If a fact appears in only one source, it survives unless there is an explicitly justified exclusion under §1.2.

The union's factual coverage must not be smaller than any accepted input. A smaller output proves a retrieval, mapping, filtering, normalization or completeness problem that must be diagnosed before publication.

---

## 7. How to write the Narrative: the user's 1 → 2 → 3 → 4

The union is the information base. The following four components organize that information into historical explanation. They are not independent source streams and must not be used as a filter to exclude unrelated but relevant history.

### ① OBSERVATION — What existed?

Describe the actual historical state of the entity at the selected time and across the interval: identity, territorial extent, political/administrative status, government/institutions, and other historically relevant conditions available from the union. Use HA spatial observations where relevant, supplemented by Wikipedia and Wikidata historical facts. Do not assume a modern country label implies contemporary sovereignty.

### ② CHANGE — What changed?

Describe all relevant historical changes in the interval represented by the union, not just the K2 territorial difference. Include territorial, political, constitutional, governmental, administrative, diplomatic, military, social, economic and other supported historical developments. Preserve multiple changes and their chronology. A period may have no indexed territorial Change yet contain extensive history. Do not invent a change merely to populate this component.

### ③ CAUSE — What directly caused the changes?

Research the direct documented event/process and mechanism behind each change that the account explains. Use the union and, where necessary, relevant event articles and other reliable historical sources. Examples include conquest, treaty/cession, annexation, succession, independence, revolution, reform, partition and other supported processes.

Verify actual causal relationships, not mere temporal coincidence. For territorial changes, check entity, time, geography and the documented territorial outcome. Allow multiple Causes per Change, multiple Changes per Event, and chains such as war → treaty → cession. Do not claim one event explains an entire century's aggregate difference when it explains only one component.

If genuine research cannot establish a Cause, record `UNKNOWN_AFTER_RESEARCH` with its research log. `NOT_RESEARCHED` cannot be a completed causal explanation. Retrieval failure is not researched uncertainty. A pure dataset boundary does not require an invented historical Cause and uses `NOT_APPLICABLE_DATASET_BOUNDARY`.

**Cause verification applies to causal claims, not to whether other historical facts may enter the union or Narrative.**

### ④ DRIVER — Why did the causal event/process occur?

Where supported, explain the deeper political, strategic/security, dynastic, economic, social, religious, colonial, institutional or other context behind the Cause. Use Wikipedia History/background, relevant event articles, Wikidata facts and other reliable sources. Multiple Drivers and disputed interpretations are allowed. Do not infer motives simply from war, expansion or contraction. If reliable evidence is unavailable, Driver may remain UNKNOWN. Do not introduce a separate historical Theory/prediction engine.

### 7.1 Historical account, not a four-row database report

Write coherent chronological or thematic historical prose that includes the four components naturally. Explain the historical state, developments, direct causes, supported drivers and resulting historical situation. A long interval may contain many changes and causal chains. Preserve all relevant union information instead of selecting one dominant event or reducing the period to a territorial-change sentence.

Do not make `Observation`, `Change`, `Cause`, `Driver` literal headings in every paragraph unless appropriate for the UI. The Data section separately exposes their structured records.

---

## 8. Authoring: complete information, no arbitrary summary limit

Use the existing source-bounded LLM authoring infrastructure after verifying its actual inputs. The LLM is a writer working from retrieved evidence, not an authority supplying missing historical facts. Deterministic code manages retrieval, normalization, union construction, provenance, validation and rendering. Do not add a new chatbot/RAG product merely for this WO.

Required sequence:

```text
Entity + Year / Interval
    ↓
Read actual Wikidata content
Read actual Wikipedia History and relevant linked content
Load all relevant HA KG knowledge
    ↓
Build complete union + provenance + conflict/coverage ledger
    ↓
Organize Observation → Change → Cause → Driver
    ↓
Research missing causal/driver relationships where necessary
    ↓
Construct a complete chronological/thematic historical outline
    ↓
Write source-bounded historical prose
    ↓
Verify claims AND information completeness
    ↓
Approved full Narrative → runtime
```

### 8.1 No silent content selection

Do not impose a fixed word count, maximum number of events, top-k facts, arbitrary salience threshold or token-budget deletion. If the evidence is large, process it in bounded chunks with persisted intermediate facts and a completeness ledger, then compose the full account. Use chronological subsections and expandable UI content for long accounts. Do not silently replace the full account with a short overview.

A short overview may be offered only as an additional navigation aid to the full account, not as a substitute that discards the remaining history. The full historical content must remain accessible in the Narrative experience. Do not invent extra prose to increase length; completeness means preserving relevant historical information, not padding.

### 8.2 Voice

Write as a neutral historical researcher. Describe historical entities, people, institutions, events and processes themselves. History Atlas is the delivery medium, not the narrator.

Forbidden ordinary public-Narrative patterns include:

```text
The atlas first observes...
History Atlas records/shows...
The dataset shows...
The polygon shows...
The map therefore shows...
In the first recorded slice...
This narrative is a research product...
The change-cause pipeline...
```

Do not merely replace them with passive voice. Rewrite historically. Dataset coverage, method, observation boundaries, research status and confidence belong in Data/Data Note, not in historical prose.

### 8.3 Original prose and attribution

Do not copy entire Wikipedia sections or long copyrighted passages into public Narrative. Preserve their factual content through original paraphrase and accurate synthesis, with appropriate citations/attribution and licensing compliance. The internal evidence store may retain source text and locations as permitted. Do not use copyright as an excuse to discard historical facts.

---

## 9. Claim verification AND completeness verification

A syntactically valid citation is not proof that the source supports the claim. A correctly written paragraph is not proof that the source content was fully used. Both tests are required.

### 9.1 Claim-level verification

Every material historical assertion must be traceable to an appropriate source fact/passage or approved KG record. Cause and Driver claims require evidence supporting the relationship or interpretation, not merely the existence of an event. Verify dates, identities, geography, numerical quantities and the scope of causal claims. Preserve source disagreement and uncertainty. Do not promote unsupported LLM knowledge to verified history.

### 9.2 Fact-to-Narrative completeness audit

For every accepted distinct fact in the union, record where its information is represented in the Narrative (paragraph/section/claim reference), or an explicit justified disposition under §1.2. A fact need not be repeated verbatim or in its own sentence; multiple compatible facts may be expressed in one accurate sentence. Nevertheless, the factual information must not vanish.

The audit must catch:

- Wikipedia History passages read but not represented;
- Wikidata-only statements lost during KG matching;
- KG Events/Relationships/Patterns omitted because there is no K2 Change;
- arbitrary top-k/salience/word-limit pruning;
- source facts missing after deduplication;
- source passages incorrectly excluded by heading-date filters;
- long intervals reduced to one selected event;
- unsupported Cause/Driver or invented historical detail.

A completion gate must distinguish retrieval completeness, union completeness, authoring completeness, claim support, historical review and deployment. **Do not call a case COMPLETE merely because `verifyDraft` returned PASS.**

### 9.3 Honest completion states

Use at least:

```text
COMPLETE_SOURCE_GROUNDED
COMPLETE_WITH_RESEARCHED_UNCERTAINTY
INCOMPLETE_RESEARCH
INCOMPLETE_SOURCE_RETRIEVAL
INCOMPLETE_UNION_COVERAGE
INCOMPLETE_NARRATIVE_COVERAGE
REQUIRES_MANUAL_REVIEW
```

A complete account may honestly describe an unknown historical Cause after genuine research. It may not be complete when relevant available source content was silently omitted or research was never attempted. An unavailable source is recorded honestly and does not erase facts available from the other sources.

---

## 10. Runtime/UI: deliver the actual historical account

This is a full implementation work order, not a research-only work order or a plan for later delivery.

Preserve the approved layout:

```text
LEFT — one continuous scroll panel
  NARRATIVE
  ↓
  DATA
  ↓
  SOURCES

CENTER — Cesium Globe
RIGHT — vertical Time Selection Bar
```

The default Narrative is the Entity + Year/Interval account. The Data section exposes Observation, Change, Cause, Driver, related facts, research/completion status and a secondary Data Note. Sources exposes relevant Wikipedia, Wikidata, KG and other evidence with claim links.

### 10.1 Selection behavior

Selecting an entity/year loads the correct approved period account without selecting a Change. Changing year resolves the correct context and updates the account. Preserve deep links, entity navigation, back/forward behavior, camera state, scroll state where feasible and time synchronization. Prevent stale asynchronous responses from overwriting a newer selection.

A no-K2-change context must still show its Wikipedia/Wikidata/KG history. A focused Change view may provide additional detail but must not replace the period account with a blank state.

### 10.2 Remove the old failure paths

Do not use the following as completed Narrative content:

```text
No territorial change selected.
No territorial changes indexed for this entity.
Narrative for the change is not researched.
Historical research for this entity and period is in progress.
```

A genuine incomplete record may show an honest status, but that is not a completed historical account and must not be counted as one. Do not claim that changing an empty-state message to “in progress” satisfies the user's historical Narrative requirement.

### 10.3 Source Viewer

Wikipedia/Wikidata links open the internal History Atlas Source Viewer by default, preserving the current History Atlas page, globe, entity/year and panel context. The viewer displays relevant source content/metadata and may provide `View original ↗` as a secondary new-tab action. Do not rely on raw external-site iframe embedding as the primary implementation. Preserve attribution and licensing requirements.

### 10.4 Versioning and deployment

Use reproducible, versioned research/authoring artifacts and a runtime index covering all required contexts. Invalidate stale Narratives when source content, entity mappings, KG data, context definitions, authoring requirements or evidence change. Never silently promote old N1/N2/N3/N4 drafts merely because they passed a previous weaker validator. Keep unresolved drafts separate from approved production content.

---

## 11. Required full-dataset execution — not another permanent PoC

The user has already approved the product direction and repeatedly requested complete implementation. Do not redefine a 200-case PoC, 653 contexts, 185 entities or a rollout-plan document as completion of the historical coverage requirement.

### Phase 0 — actual repository audit and repair plan

Inspect the repository, current runtime, N3/N4 reports, source caches, mappings, union data, KG artifacts and authoring/verification code. Reconcile the actual number of entities, temporal states, unique Entity–Time contexts, mapped source entities, available History pages, retrieved statements, existing approved Narratives and missing accounts.

Explicitly diagnose the reported 546 KG-only contexts, 54 mapping issues, cloud-placeholder KG artifacts, old 160/40 research dispositions and current pending examples. Do not treat an ambiguous mapping, absent source page, failed retrieval and unattempted search as the same problem.

### Phase 1 — repair the source/union/authoring pipeline

Implement the complete union and completeness audit described above. Reuse valid N3/N4 work, but remove the unauthorized filters and narrow source assumptions. Correct entity mapping and interval handling. Verify the pipeline on real examples, including difficult cases and all source-only configurations. Do not fabricate source material or production records to satisfy a test.

### Phase 2 — complete the named acceptance cases in the running product

Before claiming the architecture is ready for scale, deliver actual historical Narratives for:

- **France + 1945:** actual period history from Wikipedia ∪ Wikidata ∪ HA KG, with no Change selection required;
- **Spain + 1938:** actual period history, including the relevant historical developments supported by the sources, without a research-pending placeholder;
- **Hungary + 1700–1800:** full relevant overlapping Wikipedia History content plus Wikidata and HA KG information, not just one territorial event;
- **Namibia + 1945:** actual historical status/context, without treating first dataset observation as independence/foundation;
- **Ottoman Empire + 1700:** correct Entity–Time interval and complete union account, not a generic territory-only paragraph;
- a real no-K2-change context with external historical content;
- real Wikipedia-only, Wikidata-only and KG-only fact-survival cases.

Use actual current source/geometry records. If an exact named context cannot be reproduced, explain the identity/interval issue and provide an equivalent real context plus an explicit regression fixture. Do not silently replace the named acceptance tests with easier examples. Verify the final rendered prose, not just API responses.

### Phase 3 — complete the actual eligible historical dataset

Determine the actual production denominator from the full current entity registry and temporal dataset. The previous registry contained 3,004 entities; verify the current count rather than assuming it. Build the complete Entity–Time context inventory for **all eligible entities and supported time intervals**, not only entities already represented in the 200-change PoC or 653 generated contexts.

Reuse common source snapshots, normalized facts and period histories across contexts. Do not fetch the same source separately for every click or duplicate the entire article for every interval. A shared source corpus and deterministic context index should permit efficient reuse without loss of information.

Execute bounded, resumable batches with checkpoints, deduplication, source caching, rate limits and retry limits. Batch size may be adjusted operationally; it is not a content or coverage limit. Continue through the full eligible inventory. Do not stop after an arbitrary number of successful examples. Do not require a new user approval merely to continue the already authorized work order's bounded full-dataset execution.

If an actual technical, access, safety or resource blocker prevents completion, stop the affected operation, preserve completed work, report the exact blocker and remaining inventory, and mark the WO PARTIAL. Do not fabricate completion or silently substitute a future plan for execution.

### Phase 4 — historical review and final runtime rollout

Review the full source-to-claim and fact-to-Narrative coverage for representative cases across eras, regions, source configurations and interval lengths. Include every previously held high-risk case requiring review, plus a stratified sample of at least 20 real completed accounts and additional sampling of each production batch. Automated citation checks do not replace substantive historical review of identity, chronology, Cause, Driver and completeness.

Correct identified errors in the source/evidence/authoring layer and regenerate affected accounts. Do not merely relax gates or cosmetically edit unsupported prose. Deploy approved accounts to the actual runtime index and verify that all required Entity–Time contexts resolve correctly. Report honest incomplete/unknown states separately from completed accounts.

---

## 12. Mandatory tests and invariants

### Union/content preservation

1. Wikipedia-only relevant facts survive and are represented in the Narrative.
2. Wikidata-only relevant facts survive and are represented.
3. HA KG-only relevant facts survive and are represented.
4. No source requires another source's duplicate for admission.
5. `W_accepted ⊆ U`, `D_accepted ⊆ U`, `K_accepted ⊆ U` hold for every context.
6. Duplicate merges preserve all source provenance and distinct information.
7. Conflicts and disputed facts remain explicit, not silently reconciled.
8. No top-k/salience/word-limit truncation removes relevant accepted facts.
9. Every accepted union fact has a Narrative coverage reference or justified disposition.
10. A source URL/QID/intro alone does not count as actual content inspection.
11. Wikipedia History body, subsection hierarchy and interval-relevant passages are actually read.
12. Relevant yearless paragraphs, ongoing processes and boundary-spanning events are not discarded by date-only filters.
13. Wikidata statements, qualifiers, references and relevant linked items are actually consumed.
14. K3/K4/K5 and other relevant KG knowledge are not discarded because K2 is empty.
15. Retrieval failures, unavailable sources, ambiguous mappings and unattempted searches remain distinct.
16. Incomplete pagination/traversal is not reported as complete source coverage.
17. Raw source counts and normalized fact counts are not conflated.

### Historical reasoning

18. Observation uses historically correct identity/status and approved spatial data.
19. Change includes non-territorial historical developments and multiple events when present.
20. Cause requires an actually supported causal relationship, not temporal coincidence.
21. Multiple Causes, partial explanations and multi-event intervals are supported.
22. Driver claims require evidence and uncertainty is preserved.
23. Genuine `NOT_RESEARCHED` Cause cannot be presented as a researched conclusion.
24. Retrieval failure is not reclassified as UNKNOWN_AFTER_RESEARCH.
25. First/last polygon does not automatically become foundation/dissolution.
26. Observation dates and historical event dates remain distinct.
27. Modern entity labels do not automatically imply historical sovereignty.
28. Citation existence alone does not establish factual entailment.
29. Unsupported historical/Cause/Driver claims are rejected.
30. Atlas/dataset/pipeline narrator language is rejected; method information belongs in Data Note.
31. Long intervals cannot pass with source-backed historical content silently omitted.

### Runtime/product

32. Entity + Year loads a historical account without `change_id`.
33. France 1945 displays real historical content, not pending/empty text.
34. Spain 1938 displays real historical content, not pending/empty text.
35. Hungary 1700–1800 includes the relevant History content and independent source additions.
36. Namibia 1945 does not fabricate modern state foundation.
37. A no-K2-change context still displays external historical content.
38. Focused Change detail does not destroy the default period account.
39. Year/identity changes and deep links resolve the correct context, including interval endpoints.
40. Stale asynchronous renders cannot overwrite newer selections.
41. Narrative → Data → Sources remains one continuous left scroll panel.
42. Right Time Bar stays vertical/right; panels do not overlap.
43. Wikipedia/Wikidata links open the internal Viewer and preserve History Atlas context.
44. Source/evidence/authoring changes invalidate stale Narrative artifacts.
45. Unreviewed or incomplete drafts are not silently promoted to verified production content.
46. Full eligible entity/context inventory is accounted for; no unreported PoC-only scope restriction remains.
47. Existing KG, identity, geometry, temporal, provenance, Cesium and UI regressions pass.

Run actual unit/integration tests, typecheck, lint, build, browser smoke and visual QA. Report exact test counts and failures. Do not invent or silently skip unavailable test results.

---

## 13. Acceptance criteria — what PASS actually means

WO-N5 PASS requires demonstrated completion of the authorized full scope, not merely a functioning pipeline or a successful sample.

- The actual full eligible Entity–Time inventory and denominator are reconciled.
- All three source streams are independently attempted/inspected/accounted for in every eligible research context.
- All available relevant source content is incorporated into the union without unauthorized filtering.
- Source-only information survives, and the union preserves all accepted distinct facts and provenance.
- The full Narrative faithfully represents the accepted union information through Observation → Change → Cause → Driver, with no arbitrary length/importance restriction.
- All genuine causal claims are researched and supported or carry honest researched uncertainty; unsupported Drivers are not invented.
- Source retrieval, union completeness, Narrative completeness, historical review and deployment are reported separately.
- France 1945, Spain 1938, Hungary 1700–1800, Namibia 1945, Ottoman 1700 and no-Change/source-only acceptance scenarios pass in the actual browser.
- Approved accounts are connected to the runtime for the full eligible context inventory; missing/incomplete cases are explicitly accounted for rather than silently omitted.
- No known generic placeholder, stale Change-only empty state, meta-narrator or fabricated historical claim is presented as a completed account.
- All required available tests/typecheck/lint/build/browser checks pass.

Do not force unavailable historical facts or unknown Causes to become known. A genuine source gap may remain explicitly incomplete; researched uncertainty may be an honest completed conclusion. **However, neither a pending message, an unattempted external source, nor a 653-context/185-entity partial rollout may be called full product completion.** If required coverage, research, review or deployment remains unfinished, report PARTIAL with exact remaining work and no redefinition of PASS.

---

## 14. Required deliverables and reports

Use repository-compatible paths. Suggested organization:

```text
reports/wo-n5/
  00-current-state-and-root-cause.md
  01-full-source-inventory-and-mapping.md
  02-union-schema-and-preservation-audit.md
  03-wikipedia-history-and-wikidata-retrieval.md
  04-observation-change-cause-driver-coverage.md
  05-fact-to-narrative-completeness-audit.md
  06-representative-historical-review.md
  07-named-runtime-acceptance.md
  08-full-dataset-rollout-execution.md
  09-final-implementation-and-remaining-work.md

data/research/
  versioned source snapshots / normalized facts
  complete entity-time context inventory
  union evidence and provenance ledgers
  cause/driver research and evidence
  complete Narrative artifacts and coverage maps
  approved runtime indexes
```

Deliver actual implementation files, source/research logs, exact source-use counts, full representative Narratives, claim-to-evidence and fact-to-Narrative mappings, full entity/context coverage audit, screenshots, tests, changed-file list and remaining-issue inventory. Do not deliver only a plan or a generic status summary.

### Final OMP report format

```text
WO-N5 STATUS: PASS / PARTIAL / FAIL

1. Root cause of prior content loss and unauthorized filtering
2. Full current entity/context inventory and denominator
3. Wikidata actual retrieval, statement/fact coverage and use
4. Wikipedia History actual retrieval, passage/fact coverage and use
5. Complete HA KG retrieval and use (K1–K5 and relevant artifacts)
6. Union preservation, deduplication, conflicts and source-only facts
7. Observation and Change coverage
8. Cause research and matching results
9. Driver research results
10. Narrative content completeness and fact-to-prose audit
11. Historical/source review results and unresolved cases
12. France 1945 / Spain 1938 / Hungary / Namibia / Ottoman / no-Change acceptance
13. Full-dataset batch execution and actual runtime coverage
14. UI, Source Viewer, Cesium and time-selection regression
15. Tests/typecheck/lint/build/browser results
16. Files changed and artifacts produced
17. Exact remaining source/research/review/deployment gaps
18. Final recommendation and any genuinely blocking issue
```

Report actual counts in comparable units. Do not claim content completeness based on the number of generated paragraphs, resolvable citations or successful automatic drafts.

---

## 15. OMP EXECUTION PROMPT — copy into OMP

Implement **WO-N5 Complete Union Historical Narrative & Full-Coverage Delivery v1.0** as the authoritative replacement for prior conflicting Narrative instructions.

The user requires the **UNION** of three historical information sources:

**Wikidata ∪ Wikipedia ∪ History Atlas Knowledge Graph.**

Do not reinterpret this as an intersection, a K2-Cause filter, or a developer-selected summary of “important facts.” Remove the unauthorized importance selection, fixed Narrative word limits, top-k fact/event pruning and PoC-only completion assumptions. Preserve all relevant source-supported historical information within the selected Entity–Time scope. Deduplicate without information loss, retain source-only facts and conflicts, and maintain full provenance.

Read actual Wikidata statements/qualifiers/references and relevant linked items; read actual Wikipedia History subsection bodies and relevant linked historical articles; load all relevant existing HA KG knowledge including spatial states, K2, K3, K4 and K5. Build a complete union evidence set and a fact-to-Narrative coverage ledger. Do not silently omit facts because of a token budget, missing K2 link, missing second source, or subjective importance ranking. Use chunking, chronological subsections and expandable full Narrative content instead of information deletion.

Write the historical account using the user's four components:

**1. OBSERVATION — what historical state existed?**  
**2. CHANGE — what changed, territorially and otherwise?**  
**3. CAUSE — what directly caused the changes?**  
**4. DRIVER — why did the causal event/process occur, where supported?**

Cause verification applies to causal claims, not to admission of unrelated but relevant historical facts. Research genuine unknown Causes, preserve uncertainty, never fabricate Cause/Driver, and never treat dataset boundaries as historical events. Write as a neutral historical researcher, not as the atlas/database/pipeline.

The default runtime key is **Entity + Year/Interval**, never a required Change selection. Deliver actual historical Narratives for France 1945, Spain 1938, Hungary 1700–1800, Namibia 1945, Ottoman 1700 and no-Change/source-only cases. Preserve LEFT Narrative→Data→Sources continuous scroll, CENTER Cesium, RIGHT vertical Time Bar, and internal Wikipedia/Wikidata Source Viewer.

Reuse valid N3/N4 code/evidence, repair the reported KG-only/source-mapping/coverage failures, and execute the complete current eligible entity/time inventory with bounded resumable batches. Do not stop at 200 Changes, 653 contexts or 185 entities and call the product finished. Do not defer the full execution to another plan merely because a batch pipeline exists. If genuinely blocked, report PARTIAL with exact remaining inventory and cause.

Hard acceptance: **complete source union, complete fact-to-Narrative coverage, source-grounded 1→2→3→4, real historical content in the named runtime cases, full eligible context inventory accounted for, no unauthorized filtering, no fabricated historical claims, and no pending/empty placeholder counted as a completed Narrative.**

**UNION FIRST. PRESERVE THE INFORMATION. WRITE THE HISTORY. DELIVER THE FULL PRODUCT.**

Think in decades. Build in days. History has coordinates.
