# Project Alexandria / History Atlas
## OMP WO-N4 — Union-Based Historical Narrative & Entity–Time Integration v1.0
### Wikidata ∪ Wikipedia ∪ History Atlas Knowledge Graph → Observation → Change → Cause → Driver → Narrative

**Priority:** CRITICAL — product-correctness repair and end-to-end delivery  
**Execution agent:** OMP (Oh My Pi)  
**Product:** History Atlas, historyatlas.net  
**Authority:** This WO replaces the conflicting Narrative selection, source-integration, authoring and completion requirements of WO-C1, C1-HF1, N1, N2 and N3. Preserve valid source-retrieval code, research evidence, K1–K5 data, geometry/identity safeguards, and UI functionality. Do not rerun obsolete WOs or discard successful N3 work.

> **The source operation is UNION, not INTERSECTION. The product starts with Entity + Time, not a selected polygon Change. Write history, not the database.**

---

## 0. The error this WO must correct

The user has repeatedly specified that the historical Narrative must be built from the union of Wikidata, Wikipedia and History Atlas's own Knowledge Graph. Previous implementations instead made a selected K2 territorial Change the effective primary key and treated external historical material principally as evidence for that Change's Cause. This incorrectly discarded or suppressed valid historical facts that were not related to the particular polygon difference. It also allowed an Entity + Year selection to display `No territorial change selected` instead of a historical Narrative.

N3 made genuine progress in reading Wikipedia History and Wikidata statements, but its research cases and runtime contract remain too Change-centric. The reported N3 outcome was PARTIAL: 200 research cases, 160 automatically verified drafts, 40 requiring review, and no replacement of the old runtime Narrative. Those figures are a handover report, not independently verified repository facts. Inspect the actual files and reconcile the current state before changing anything.

**This WO is not another placeholder-removal exercise and not a cosmetic rewrite. It changes the primary data-selection and authoring contract and delivers that contract to the running product.**

### Non-negotiable meaning of UNION

For a selected historical entity and time context:

```text
Wikidata relevant facts
          ∪
Wikipedia relevant historical content
          ∪
History Atlas KG relevant facts and derived knowledge
          ↓
Unified Historical Evidence Set
          ↓
Observation → Change → Cause → Driver
          ↓
Historical Narrative
```

A fact does **not** need to appear in all three sources, nor be connected to a K2 territorial Change, to be eligible for the Narrative. A Wikipedia-only political event, a Wikidata-only relevant relationship, and a History Atlas-only derived territorial change can all contribute. Preserve their independent provenance. Deduplicate facts representing the same historical occurrence; do not discard distinct facts. Resolve contradictions or disclose uncertainty rather than inventing a consensus.

**Union is a retrieval and inclusion principle, not a requirement to dump every retrieved statement into the final prose.** Select historically relevant, reliable facts; organize them coherently; preserve important independent information. Cause verification applies to claims that one event caused another change, not to the admission of all historical facts into the evidence set.

---

## 1. Authoritative primary key and user journey

### 1.1 Primary Narrative context

The primary input is:

```text
HistoricalContext = {
  entity_id,
  selected_year,
  interval_start,
  interval_end,
  language,
  optional_focus
}
```

The actual `entity_id` is the internal History Atlas identity, never merely a modern country name or Wikidata QID. A user selects a historical polygon or navigates to an entity/year. Resolve the entity identity and an appropriate historical interval using existing available observations, source chronology and product time-selection behavior. Do not assume every interval is exactly 100 years. Preserve irregular dates, BCE/CE conventions and the distinction between observed years and event dates. Document the chosen interval and its derivation in Data.

**A selected `change_id` is optional, never required to display the default Narrative.**

```text
Entity + Year
     ↓
Resolve historical identity + time context
     ↓
Retrieve union evidence
     ↓
Construct historical account
     ↓
Display Narrative immediately when an approved account exists
```

Selecting a particular Change may open or focus a detailed explanation of that Change, but must not replace the entity-period historical account with an empty state. Returning from Change detail restores the Entity + Year account.

### 1.2 Required runtime behavior

- Selecting France at 1945 must display a historical account for France in the relevant period, not `No territorial change selected`.
- A valid entity with no indexed K2 territorial Change must still use Wikipedia, Wikidata and any other relevant KG knowledge.
- A pure dataset-boundary observation must not be presented as an actual foundation or dissolution.
- If an approved Narrative does not yet exist, show a clearly labelled preliminary historical context or honest research-pending state. Do not present stale, generic or unverified prose as completed history.
- Never make the user click an Event, Territory or Change tab as a prerequisite for the default Narrative.

---

## 2. The three compulsory source streams

All three streams must be independently inspected/accounted for in each research context. A genuinely unavailable, ambiguous or irrelevant source is recorded honestly; the remaining sources are still used. A missing source must not erase facts obtained from another source.

### A. Wikidata — structured historical facts

Use actual statements and relevant linked entities, not only QID, label, description or Wikipedia sitelink. Inspect statement values, properties, qualifiers, time validity, references, ranks and source revisions where applicable. Include historically relevant entity identity, inception/dissolution, predecessor/successor, political status and administration, rulers/offices, capital, significant events, conflicts, treaties, participants, relationships, places and other relevant structured facts actually present.

Do not limit retrieval to the few property IDs used in N3's initial implementation if other relevant facts exist. Inspect property semantics and discover bounded related items by relevant event/property families, aliases, entity relationships and time. Do not invent Wikidata properties or use an unbounded graph crawl. Preserve disputed/ambiguous mappings. A Wikidata statement is not automatically a causal claim.

### B. Wikipedia — historical narrative and context

Resolve the correct historical polity/article, not blindly a present-day national page. The modern country History article may be valuable context, but distinguish it from the historical entity's own identity.

Retrieve the actual **History chapter, its section/subsection hierarchy and body text**. For the selected interval, read the relevant subsections and passages, including broad sections that contain the interval and events/processes spanning its boundaries. Section-heading years are clues, not substitutes for reading the body. Follow relevant links to specific historical entity, war, treaty, revolution, succession, independence, government and other event articles as needed. Use relevant background/causes, chronology, outcome/aftermath and territorial/political consequences.

Wikipedia History is a contextual backbone, not merely a lookup for a Cause of K2. Its relevant political, diplomatic, military, institutional, social, economic and other historical information may contribute even when there is no territorial change. Preserve the distinction between historical facts, source interpretations and disputed claims. Do not wholesale-copy article sections into the Narrative.

If the main article lacks a suitable History section, inspect a relevant historical polity/history-of article, supported language alternatives, and other reliable historical sources. Record actual retrieval outcomes rather than pretending a section exists.

### C. History Atlas Knowledge Graph — ALL relevant knowledge

Use the existing validated KG, not merely polygon geometry and K2. Inspect its actual schema and include all relevant available knowledge categories, including:

```text
Entities / historical identities
SpatialStates / temporal polygons
K2 TemporalChanges and approved spatial metrics
K3 Events
K4 Relationships
K5 Patterns / Sequences
Sources / provenance / confidence / quality status
Other existing relevant validated KG artifacts
```

K5 patterns are derived observations, not automatically historical Causes, Drivers, laws or predictions. A pattern may inform the description of a sequence only when its meaning and evidence justify that use. Keep provenance, uncertainty, temporal and geometry quarantine rules intact. Do not change the FE/geometry computation or invent new KG data to fill a Narrative.

**The KG is one of the three equal source streams, not the gatekeeper that determines whether Wikipedia or Wikidata facts may be used.**

---

## 3. Source ingestion: retrieve, read, normalize, preserve

Reuse N3's functioning retrieval/cache code wherever possible. Inspect actual implementation before changing it. The report says N3 used MediaWiki `action=parse` section-level retrieval and full Wikidata statement consumption; verify this in the repository rather than accepting the report as proof.

For Wikipedia, an acceptable implementation may obtain section metadata and body content through supported Wikimedia APIs, parse the section hierarchy, retain headings/anchors, strip presentation HTML safely while preserving textual meaning, and keep source page/revision identifiers. For Wikidata, retrieve actual structured entity/statement data and bounded relevant linked items. Respect API access rules, attribution/licensing, responsible caching, rate limits and retry policies.

### 3.1 Read the body, not just the heading

For `Hungary, 1700–1800`:

```text
Resolve appropriate historical entity/articles
       ↓
Wikipedia Hungary / relevant historical polity History
       ↓
Read broad and overlapping subsections, e.g. 1699–1918
       ↓
Extract relevant 1700–1800 passages, events and processes
       ↓
Follow significant linked articles when necessary
       ↓
Combine with Wikidata interval facts and relevant HA KG
```

Do not copy the entire 1699–1918 section. Do not reject an ongoing event simply because its beginning or end is outside 1700–1800. Do not select only sentences containing a four-digit year; paragraphs, reigns and processes may inherit time from context. Preserve ambiguous dates. Store the relevant text/span and section context needed for an auditor to verify the extraction.

### 3.2 Every source has an independent outcome

Use a ledger with explicit outcomes such as:

```text
USED
INSPECTED_NO_RELEVANT_FACTS
UNAVAILABLE_AFTER_ATTEMPT
AMBIGUOUS_MAPPING
RETRIEVAL_FAILED
NOT_ATTEMPTED
```

These are source dispositions, not historical truth statuses. `NOT_ATTEMPTED` must not pass the corresponding inspection gate; retrieval failure is not equivalent to a successful search that found no historical evidence. Record attempts, relevant retrieved content, used facts and reasons for exclusion. Do not conflate mapped entities, retrieved documents, statements, sections, passages and Narrative records in coverage statistics.

---

## 4. Unified Historical Evidence Set — the actual union

Build one research workspace per Entity + Time context. Do not pass three unrelated strings to a generic template and do not build the union by intersecting the source IDs or matching every fact to a K2 Change.

A minimal logical representation (adapt to the existing JSON/SQLite/current data layer) is:

```text
HistoricalContext
  context_id
  entity_id
  selected_year
  interval_start / interval_end
  language
  identity_resolution
  source_coverage_ledger
  fact_ids[]
  event_ids[]
  observation_ids[]
  change_ids[]
  relationship_ids[]
  pattern_ids[]
  narrative_id
  research/completion_status

HistoricalFact
  fact_id
  subject_entity_id
  predicate / fact_type
  value / linked_entity_id
  valid_from / valid_to / date_precision
  historical_region / place_refs
  source_evidence_ids[]
  source_streams[]
  confidence / verification_status
  relevance_reason
  conflict_group_id (optional)

HistoricalEvent
  event_id
  event_type
  name
  dates / date_precision
  participants / places / regions
  source_evidence_ids[]
  source-backed relationships

ChangeCause
  change_id
  event_id / process_id
  cause_type / mechanism
  explained_component_refs[]
  causal_status
  source_evidence_ids[]

Driver
  cause_or_event_id
  driver_type
  explanation
  status / confidence
  source_evidence_ids[]

Narrative
  context_id
  headline
  body
  narrative_mode / completion_status
  source_evidence_ids[]
  claim_evidence_map
  data_note
  authoring_version / input_fingerprint
```

Reuse existing stable IDs and schemas rather than creating duplicate entities, a new graph database or a separate platform unnecessarily. This is a logical model, not a mandate to replace current storage.

### 4.1 Union and deduplication rules

- Preserve Wikipedia-only, Wikidata-only and KG-only facts when relevant and supported.
- Merge duplicate descriptions of the same historical fact/event while retaining all source references; do not confuse a common underlying source with independent corroboration.
- Do not merge different entities because names or dates match.
- Do not silently reconcile conflicting dates, identities, territorial definitions or interpretations.
- Keep context facts even if they have no linked K2 Change.
- Preserve distinct source evidence and the difference between asserted source facts, derived KG facts and interpretations.
- Select important facts for readable prose after union construction, not before, and record relevance/exclusion reasons.

### 4.2 Coverage audit

For every research context report whether each of the three streams was inspected, which source documents/records were retrieved, how many relevant facts were extracted, how many were actually used, and why relevant-looking candidates were rejected or unresolved. A QID/URL/availability flag alone never counts as content consumption.

---

## 5. The four historical components — THIS is how Narrative is made

The union evidence is organized into four explanatory components. These are not four independent data sources and not a requirement that every fact be a territorial-change Cause.

### ① OBSERVATION — What existed?

Describe the historically relevant state of the entity at the selected time or across the interval. Include, as supported and relevant:

- historical polity/entity identity, political status and administration;
- territory and spatial extent from approved HA observations;
- rulers/government/institutions or other relevant historical state;
- diplomatic, social, economic or other contextual conditions supplied by the union;
- the appropriate historical before/after states when discussing a transition.

Observation is broader than polygon area. Do not assume a modern country name implies that the modern sovereign state already existed. Observation dates are not automatically event dates.

### ② CHANGE — What changed?

Describe the important historical changes within the selected interval, using the union:

- territorial expansion, contraction, transfer, fragmentation, merger or other spatial change from K2;
- political/constitutional/governmental or administrative change;
- independence, succession, union, annexation, colonization/decolonization;
- war, diplomacy, institutional, social or economic changes when historically relevant and supported;
- relevant Events, Relationships and temporal sequences from the KG and external sources.

**Change is not limited to K2.** K2's quantitative spatial changes must be used where relevant, but a period with no indexed territorial change can still have substantial historical changes. Do not invent a change merely to populate the component. A long interval may contain many important changes; organize them chronologically or thematically rather than forcing one dominant event.

### ③ CAUSE — What directly caused the changes?

For each significant change that requires explanation, identify the source-supported direct event/process and mechanism. Examples include conquest, treaty/cession, annexation, succession, independence, revolution, partition, political reform or other documented processes. The taxonomy must accommodate non-territorial changes rather than forcing every Cause into a territorial category.

Use the union to discover candidates, then verify the specific causal relationship. A claim that event A caused change B requires appropriate historical evidence; mere temporal proximity, a shared entity or a polygon overlap is insufficient. For territorial change also check the geographic/territorial outcome. Allow multiple Causes per change and multiple changes per event, including war → treaty → cession chains. A Cause explaining one component must not be claimed to explain an entire century's aggregate territorial difference.

Where genuine research cannot establish a direct Cause, preserve `UNKNOWN_AFTER_RESEARCH` with the actual research record. `NOT_RESEARCHED` is not a completed Cause result for a genuine historical transition. Source retrieval failure is distinct from researched historical uncertainty. A pure dataset boundary has no artificial historical Cause and uses `NOT_APPLICABLE_DATASET_BOUNDARY`.

**This causal verification is not a filter that excludes unrelated but relevant historical facts from the Narrative.**

### ④ DRIVER — Why did the causal event/process occur?

Where supported, explain the deeper political, strategic/security, dynastic, economic, social, religious, colonial, institutional or other context behind a Cause. Use Wikipedia History/background, relevant event articles, Wikidata facts and other reliable sources as appropriate. Multiple Drivers and disputed interpretations are allowed. Do not infer motives from expansion, war or contraction alone. Driver may remain UNKNOWN when evidence is absent or insufficient. Do not introduce a separate historical Theory/prediction engine.

### 5.1 What a completed period account means

A completed historical account contains meaningful Observation and Change discussion, researches the Causes of the significant changes it explains, and includes supported Drivers when available. It need not invent a Cause for an unchanged condition, background fact or artificial dataset boundary. It must not call a genuine Cause `CONFIRMED` merely to meet a numerical completion target.

---

## 6. Authoring the actual Narrative

Use a source-bounded LLM authoring step to synthesize the union evidence, with deterministic code handling retrieval, normalization, identity/time matching, coverage, validation and rendering. Reuse N3 authoring infrastructure after verifying its inputs; do not introduce a new chatbot/RAG product or unconstrained model-memory research. The LLM is a writer working from evidence, not the authority that supplies missing facts.

### 6.1 Mandatory authoring sequence

```text
Entity + Time
   ↓
Independent retrieval of Wikidata, Wikipedia, HA KG
   ↓
Union + deduplication + conflict preservation
   ↓
Historical Observation
   ↓
Important Changes (spatial AND non-spatial)
   ↓
Research direct Causes of significant changes
   ↓
Research Drivers where possible
   ↓
Chronological/thematic historical outline
   ↓
Source-bounded Narrative draft
   ↓
Claim-level historical verification
   ↓
Approved Narrative / explicit preliminary status
```

Do not make an LLM search for only the Cause of a selected K2 record and then manufacture a generic paragraph. Do not require all relevant Wikipedia/Wikidata events to be linked to the KG before using them. Do not silently discard information because K3 lacks a corresponding Event type.

### 6.2 Narrative voice

The narrator is a neutral historical researcher. The grammatical and conceptual subjects should be historical entities, people, institutions, events and processes, not the application or its database.

Forbidden public prose patterns include:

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

Do not merely replace these with passive voice. Rewrite as history. Dataset coverage, observation boundaries, methodology, confidence and research status belong in Data/Data Note.

### 6.3 Narrative organization and length

The prose should naturally explain the historical state, the significant changes, their documented Causes, supported Drivers, and the resulting historical situation. Do not mechanically print four database labels inside the prose. Multiple important events in a 100-year interval should be organized coherently; do not reduce a century to one polygon-change sentence.

Use roughly 120–250 English words as a normal starting range, with approximately 300–400 where a complex long interval genuinely needs it. Length is not a quality gate or a reason to add filler. Preserve important source-supported facts and use the app's selected language. If necessary, use multiple paragraphs or a concise overview with further detail rather than omitting essential history to meet a word count.

### 6.4 Example of the required reasoning (not a prewritten historical answer)

For France + 1945, the authoring input must contain the relevant Wikipedia History content, Wikidata historical facts and HA KG knowledge. The outline should identify France's actual historical/political state around 1945, important developments in the selected period, documented direct Causes and any supported Drivers. It must not depend on a K2 Change being selected. The final prose is written only after actual source retrieval and verification. Do not copy generic historical facts from this WO as if they had been researched.

For Hungary + 1700–1800, the History subsection(s) covering the period must contribute the broader historical context; Wikidata contributes its relevant structured facts; HA KG contributes relevant observations, changes, events, relationships and patterns. The account may discuss multiple important events and processes. Only those actually shown to cause a particular territorial or political change may be labelled as that Change's Cause.

---

## 7. Research and verification safeguards

### 7.1 Claim-level evidence

Every material historical assertion must be traceable to appropriate evidence. Spatial/quantitative claims reference approved HA source/derived records. Historical claims reference retrieved source facts/passages. Cause and Driver claims require evidence supporting the relationship or interpretation, not merely the existence of an event or a reference number.

The evidence workspace must allow an auditor to inspect:

```text
Narrative claim
→ normalized historical fact / causal link
→ actual source statement or passage / approved KG record
→ source identity, location, revision and retrieval metadata
```

Do not treat a syntactically resolvable citation as proof that the source entails the claim. Use automated checks for citation resolution, dates, consistency and unsupported language, plus source-level factual review for causal/geographic interpretation. Preserve ambiguity and conflicting interpretations. No unsupported LLM knowledge may be promoted to a verified historical fact.

### 7.2 Distinct dates, identities and geography

Distinguish observation years from historical event dates; modern geographical labels from historical political entities; event participation from causal responsibility; and a broad polygon interval from specific territorial transfers. A modern country's territory in 1945 is not automatically evidence of a modern sovereign state in 1945. An event occurring in the same century need not explain the mapped difference. Do not invent place labels from centroid direction.

### 7.3 Dataset boundaries

A first/last available polygon is not automatically foundation/dissolution. If a record is purely a dataset boundary, write the actual historical state/context for that period, move the boundary explanation to Data Note, and do not fabricate a Cause for the dataset artifact. If a genuine historical event also occurred around the boundary, it may be included with proper evidence and correct dating.

### 7.4 Completion states

Use or adapt:

```text
COMPLETE_SOURCE_GROUNDED
COMPLETE_WITH_RESEARCHED_UNCERTAINTY
INCOMPLETE_RESEARCH
INCOMPLETE_SOURCE_RETRIEVAL
REQUIRES_MANUAL_REVIEW
```

`UNKNOWN_AFTER_RESEARCH` is a researched conclusion, not a substitute for failed retrieval or an unattempted search. A preliminary context may be displayed honestly, but must not be labelled as a complete verified causal account. No fabricated Cause/Driver, fake corroboration or artificial 100% historical-certainty claim is allowed.

---

## 8. Runtime/UI implementation — required in this WO

This is not a research-only WO. Implement the approved Narrative in the actual running application and demonstrate it in browser tests. Do not defer runtime integration merely because source research artifacts exist.

### 8.1 Layout

Preserve:

```text
LEFT: one continuous scroll panel
  NARRATIVE
      ↓
  DATA
      ↓
  SOURCES

CENTER: Cesium globe
RIGHT: vertical Time Selection Bar
```

The default Narrative is the **Entity + Year/Interval historical account**. The Data section may contain Observation, Change, Cause, Driver, related facts, completion status and Data Note. Sources exposes the actual relevant references and evidence. A selected Change may offer additional focused detail, but must not be a prerequisite to the default historical account.

### 8.2 Selection and state synchronization

On entity/year selection, resolve the historical context and load its approved Narrative. Changing year must update the context and relevant account. Deep links, internal entity navigation, back/forward behavior, camera state, panel scrolling, time synchronization and existing Cesium interaction must remain functional. Avoid stale responses overwriting a newer selection; use the current request identity/version or equivalent safe state management.

If an approved account is not yet present for a requested context, use the existing retrieval/research architecture where feasible or an explicit pending/preliminary state. Do not silently invent a full historical narrative at runtime from model memory. Precomputed, versioned narratives and source caches are preferred for reproducibility; use a sensible shared cache/index so the same entity-period is not researched separately for every user click.

### 8.3 Source Viewer

Wikipedia/Wikidata references remain hyperlinks opening the internal History Atlas Source Viewer by default. The current historyatlas.net page must not navigate away. Preserve selected entity/year/change and globe/panel state. The viewer should display relevant source material/metadata and may provide an explicit `View original ↗` action opening a new tab. Do not rely on raw external-site iframe embedding as the primary implementation. Preserve attribution/licensing requirements.

### 8.4 Old Narrative migration

Identify all old Change-only and generic Narrative paths. Do not leave `No territorial change selected` as the default Entity + Year Narrative. Remove or demote the old path as appropriate, preserving useful focused Change detail. Use approved N3 evidence/drafts only after checking that they meet the new Entity–Time union contract. Do not call the previous 160 automatically verified drafts historically approved without review. The 40 held drafts must remain held until corrected. Invalidate stale Narrative artifacts when source content, linked KG records, context definition, evidence or authoring rules change.

---

## 9. Execution phases and deliverables

### Phase 0 — actual-state audit and migration design

Inspect the repository, current runtime, N3 reports, source caches, source-use ledger, 200-case audit, 160/40 draft dispositions and existing KG/UI adapters. Reconcile counts and identify the exact code path producing `No territorial change selected`. Determine which N3 assets can be reused and which Change-centric assumptions must be removed. Do not claim to have inspected files that are unavailable.

Deliver a concise current-state report and a migration plan identifying files, data dependencies and compatibility risks.

### Phase 1 — prove the union on representative Entity–Time contexts

Use at least 20 representative real contexts, spanning eras, regions, long/short intervals, substantial and absent territorial changes, historical-polity identity ambiguity, genuine transitions, dataset boundaries, researched unknowns and multiple-event periods. Include the following acceptance scenarios where the actual source/geometry data support them:

- **France + 1945:** selecting the entity/year produces a historical account without selecting a Change.
- **Hungary + 1700–1800:** inspect actual overlapping Wikipedia History text, relevant Wikidata facts and HA KG; produce a coherent interval account with multiple relevant historical developments.
- **Namibia + 1945:** do not treat first polygon availability as modern sovereign state formation; distinguish historical context from Data Note.
- **No territorial Change:** an entity-period with relevant Wikipedia/Wikidata history still produces a useful Narrative.
- **KG-only relevant fact:** a valid derived/structured HA fact is retained without requiring an external duplicate.
- **Wikipedia-only and Wikidata-only relevant facts:** each is retained without requiring another source to contain the same fact.

Do not invent production records to meet these examples. Use explicit test fixtures where a real record does not exist. If a named context cannot be reproduced in the current data, report why and supply an equivalent real context plus the corresponding fixture.

For every case provide the full source-use ledger, evidence set, four-component outline, full Narrative, claim-to-evidence mapping and actual UI result where applicable. At least 20 must receive meaningful source-level historical review; automatic verification alone is insufficient.

### Phase 2 — reprocess and reconcile the existing N3 200-case PoC

Preserve stable IDs and research evidence. Migrate from Change-only cases to Entity–Time contexts, allowing multiple old Changes to contribute to one period account and one historical fact/event to contribute to multiple contexts. Report the actual number of unique contexts resulting from the migration; do not assume 200 Changes = 200 distinct period Narratives.

Reuse the N3 source retrieval and validated facts. Re-author where the old draft is Change-centric, omits relevant union facts, has inappropriate meta-narrator language, or lacks a historically coherent 1→2→3→4 structure. Resolve the previously reported 40 review cases by root cause; do not merely relax the verification gate. Keep unresolved cases explicitly incomplete. Review and qualify the previously reported 160 drafts before production promotion.

Report historical accuracy, source use, Cause/Driver coverage, source/identity mapping and completeness separately. No false all-confirmed claim, no forced pass count and no unbounded re-crawl.

### Phase 3 — runtime integration and acceptance

Connect approved Entity–Time narratives to the actual left panel. Execute browser tests, inspect the rendered text, confirm no stale Change-only empty state remains, and demonstrate France 1945 and the other representative contexts. Show the actual source links and internal Viewer behavior. Capture screenshots and provide a manual acceptance procedure using the real local dev/preview URL (do not assume a fixed port).

A research pipeline passing tests without this runtime integration is PARTIAL, not PASS.

### Phase 4 — full-data rollout plan

After the representative and migrated PoC quality gate is accepted, prepare a resumable, bounded rollout across all eligible Entity–Time contexts in the current temporal dataset. Reconcile the real denominator, unique context count and reused source coverage. Use source caching, deduplication, checkpoints, retry limits and incremental rebuilds. The product goal is comprehensive historical coverage, not a permanent 200-case demo.

Do not automatically start a worldwide unbounded crawl in this WO. If approval for batch execution is already available, follow existing resource limits; otherwise provide a concrete scale-up plan and report what remains. Separate data/source gaps from software failures and historical uncertainty.

---

## 10. Required tests and quality gates

### Union/data tests

1. Wikipedia-only relevant fact is retained and eligible for Narrative.
2. Wikidata-only relevant fact is retained and eligible.
3. HA KG-only relevant fact is retained and eligible.
4. Absence of a fact from another source does not erase it.
5. Duplicate facts merge without losing source provenance.
6. Conflicting sources are not silently turned into a consensus.
7. QID/URL/intro alone does not satisfy source-body inspection.
8. Actual Wikipedia History text and interval-relevant passages are consumed.
9. Wikidata statement values, relevant qualifiers and references are retained.
10. Relevant KG Events/Relationships/Patterns are not ignored merely because K2 has no Change.
11. A 100-year context may contain multiple events and Changes.
12. Source-use counts distinguish retrieved, inspected, relevant and actually used facts.

### Historical/semantic tests

13. Observation includes historically appropriate identity/status, not merely area.
14. Change supports non-territorial historical changes.
15. Cause is verified for the specific change; same-period occurrence alone is insufficient.
16. Multiple Causes and partial explanations are supported.
17. Driver assertions require evidence and uncertainty is preserved.
18. A genuine `NOT_RESEARCHED` Cause cannot be declared a researched conclusion.
19. Retrieval failure is not reclassified as UNKNOWN_AFTER_RESEARCH.
20. First/last observation does not automatically mean foundation/dissolution.
21. Observation interval and event date remain distinct.
22. Modern entity label does not automatically imply historical sovereignty.
23. Relevant context facts without a K2 causal link are still allowed in the Narrative.
24. Unsupported historical claims and fabricated causal/driver explanations are rejected.
25. Citation existence alone does not substitute for claim entailment review.
26. Meta-narrator phrases are rejected; Data Note retains dataset/method limitations.

### Runtime/UI tests

27. Entity + Year selection loads a historical Narrative without `change_id`.
28. France 1945 does not show `No territorial change selected` as its default Narrative.
29. A no-K2-change context with external historical facts still displays an account.
30. Focused Change detail does not destroy the default period account.
31. Year changes, entity changes and deep links resolve the correct context.
32. Stale async responses cannot overwrite newer selections.
33. Left panel order is Narrative → Data → Sources with continuous scrolling.
34. Right Time Bar remains vertical/right and panels do not overlap.
35. Wikipedia/Wikidata links open the internal Viewer and preserve History Atlas context.
36. Approved Narrative cache/version invalidation works.
37. Incomplete/unreviewed drafts are not silently promoted to verified production content.
38. Existing geometry, temporal, identity, provenance, Cesium and relevant KG regressions pass.

Run actual unit/integration tests, typecheck, lint, build, browser smoke and visual QA. Report exact counts, failures and screenshots; do not invent test results or silently skip unavailable tests.

---

## 11. Acceptance criteria — no more paper-only success

**N4 PASS requires all of the following to be demonstrated:**

- The primary Narrative selection is Entity + Year/Interval, with optional Change focus.
- Wikidata ∪ Wikipedia ∪ HA KG is implemented as a real union, not an intersection or K2-Cause filter.
- The actual content of all available relevant source streams is inspected/accounted for; source gaps are explicit.
- Relevant source-only facts survive independent of the other streams and can contribute to the account.
- Observation, Change, Cause and supported Driver are organized into coherent historical prose, with Cause research and uncertainty handled correctly.
- At least 20 representative end-to-end cases have meaningful historical/source review, including the specified union and no-Change cases.
- The N3 200-case migration is reconciled, with old 160/40 dispositions reviewed rather than blindly promoted.
- **Approved Entity–Time Narratives are connected to the actual runtime left panel.**
- France 1945 and a no-territorial-change scenario display historical content without selecting a Change.
- No known generic placeholder, meta-narrator or old Change-only empty state is presented as a completed historical Narrative.
- Unsupported Cause/Driver assertions and fabricated dataset-boundary events = 0 in accepted output.
- Source-to-claim provenance and relevant historical identity/time/geographic safeguards are preserved.
- Existing UI layout, internal source viewer, Cesium and time-selection regressions pass.
- All required available tests/typecheck/lint/build/browser checks pass, with actual results.

Do not force all historical facts or all Causes to be known. Honest unresolved cases remain incomplete or explicitly researched-uncertain. If critical source retrieval, historical verification or runtime integration is unfinished, report PARTIAL with exact remaining work. Do not redefine “PASS” as code compilation, 200 row dispositions, or the mere existence of Narrative text.

---

## 12. Required reports and artifacts

Use repository-compatible paths, for example:

```text
reports/wo-n4/
  00-current-state-and-migration.md
  01-union-source-coverage.md
  02-entity-time-research-architecture.md
  03-20-case-historical-review.md
  04-n3-200-case-migration-and-results.md
  05-claim-cause-driver-audit.md
  06-runtime-ui-acceptance.md
  07-full-dataset-rollout-plan.md
  08-implementation-summary.md

data/research/ (or existing equivalent)
  versioned source snapshots / normalized facts
  entity-time research cases / source ledgers
  causal and driver links / evidence records
  approved narratives / review dispositions
```

Provide actual code/schema/adapters, tests, full representative Narratives, source excerpts/statement references, machine-readable claim-to-evidence mappings, reconciled counts, screenshots, changed-file list and unresolved issues. Preserve stable IDs and avoid unrelated architecture rewrites.

### Final OMP report format

```text
WO-N4 STATUS: PASS / PARTIAL / FAIL

1. Root cause of Change-centric Narrative/empty-state behavior
2. Actual repository and N3 handover audit
3. Entity + Time primary-context implementation
4. Wikidata actual content retrieval/use
5. Wikipedia History actual content retrieval/use
6. History Atlas KG full relevant-knowledge integration
7. Union/deduplication/conflict handling
8. Observation and Change construction
9. Cause research and matching results
10. Driver research results
11. Narrative authoring and claim-level verification
12. 20-case historical/source review
13. N3 200-case migration and unique-context counts
14. Runtime connection and France 1945/no-Change acceptance
15. UI/Source Viewer/Cesium regression
16. Tests/typecheck/lint/build/browser results
17. Files changed and artifacts produced
18. Known limitations and unresolved cases
19. Full-dataset rollout plan and next approval gate
```

All numerical claims must come from actual generated files/results. Distinguish source retrieval success, research completion, automatic draft validation, human historical approval and runtime deployment.

---

## 13. OMP EXECUTION PROMPT — copy into OMP

Implement **WO-N4 Union-Based Historical Narrative & Entity–Time Integration v1.0** as the authoritative replacement for the prior Change-centric Narrative instructions.

The user has repeatedly specified the exact source operation:

**Wikidata ∪ Wikipedia ∪ History Atlas Knowledge Graph. UNION, NOT INTERSECTION.**

Do not make a selected K2 Change the primary Narrative key. The default product input is **Entity + Year/Interval**. All three source streams contribute their relevant historical facts independently. Wikipedia-only facts, Wikidata-only facts and HA KG-only facts must survive. Do not require an external fact to be linked to a territorial Change, present in multiple sources, or confirmed by KG before it can contribute to the historical account.

Retrieve and inspect the actual source content: Wikidata statements/qualifiers/references/relevant linked items; Wikipedia History chapter and overlapping subsection bodies plus relevant event articles; and all relevant existing HA KG knowledge, including Observation, K2 Changes, K3 Events, K4 Relationships and K5 Patterns/Sequences. Reuse valid N3 retrieval, caches and evidence. Deduplicate facts, preserve conflicts and provenance, and build a real unified evidence set.

Then organize that union into the user's four historical components:

**1. OBSERVATION — What historical state existed?**  
**2. CHANGE — What changed, spatially and otherwise?**  
**3. CAUSE — What documented event/process directly caused the significant changes?**  
**4. DRIVER — Why did the causal event/process occur, where evidence supports an explanation?**

Use these components to write a coherent historical Narrative in a neutral researcher's voice. Cause verification applies to causal claims, not to whether unrelated but relevant history may be included. Never fabricate Cause/Driver or treat dataset boundaries as historical events. Driver may remain unknown; genuine Cause uncertainty must be researched and recorded honestly.

**Implement the actual runtime integration.** Entity + Year must display the approved period Narrative without Change selection. France 1945 must not display `No territorial change selected` as the default Narrative. A period with no K2 territorial Change must still use Wikipedia/Wikidata/KG history. Preserve the LEFT Narrative → Data → Sources continuous scroll panel, CENTER Cesium globe, RIGHT vertical Time Bar, and internal Wikipedia/Wikidata Source Viewer.

Inspect and reconcile the N3 PARTIAL results, reuse evidence, reprocess the representative cases and migrate the existing 200-case PoC to Entity–Time contexts. Review the previously reported 160 automatic passes and 40 held drafts; do not blindly promote them or relax safety gates. Deliver meaningful historical/source review for at least 20 representative cases, runtime screenshots, exact numerical audit and an executable full-dataset rollout plan.

**Do not report PASS for a research-only pipeline, a generic Narrative, a citation that merely resolves, or a UI that still requires Change selection.** Report real unresolved source/research/verification cases honestly.

**UNION FIRST. HISTORICAL OBSERVATION → CHANGE → CAUSE → DRIVER. WRITE HISTORY. DELIVER IT IN THE RUNNING PRODUCT.**

Think in decades. Build in days.  
History has coordinates.
