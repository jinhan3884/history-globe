# Project Alexandria / History Atlas
## OMP WO-SCRIPT-01 — Historical Data Pipeline Script-Only Implementation v1.0
### No.3–No.21 Script Authoring Only

**Priority:** HIGH  
**Execution agent:** OMP / OpenCode  
**Project:** History Atlas / Project Alexandria  
**Scope:** SCRIPT AUTHORING ONLY  
**Do not execute the pipeline. Do not collect data. Do not call external APIs. Do not call runtime LLMs. Do not generate Narratives. Do not modify production data.**

---

# 0. Purpose

Implement only the scripts required for the agreed History Atlas historical-data pipeline.

The pipeline is organized into five categories:

- A. 기준축 및 원천데이터 구축
- B. 역사정보 정형화 및 시간축 정렬
- C. 데이터 합집합 및 역사적 추론
- D. Narrative 및 서비스 데이터 생성
- E. History Atlas 서비스 및 유지관리

The detailed pipeline has No.1–No.21.

**No.1 and No.2 are already substantially implemented and MUST NOT be recreated in this work order.**

Existing project work already includes:
- baseline freeze/checksum and preservation of original polygon sources;
- Entity registry and historical polygon dataset;
- SpatialState / K2 temporal ordering and adjacent temporal states;
- Cesium right-side Time Bar;
- Entity + Year/Interval resolution work from later Narrative iterations.

Therefore this work order starts at **No.3**.

Before creating a new script, inspect the existing repository read-only and reuse or extend an existing script/module where it already performs the required responsibility.

Do not create duplicate pipelines merely because the proposed filename differs from an existing filename.

---

# 1. Non-negotiable execution restrictions

This WO is **code authoring only**.

Allowed:
- read repository files;
- inspect existing script/module architecture;
- create new TypeScript scripts;
- refactor or extend an existing script when required;
- add types/interfaces/helpers required by the new scripts;
- add comments and CLI help text inside the scripts;
- write unit-test source files only when necessary to make script contracts clear.

Not allowed:
- run Wikipedia/Wikidata/OHM downloads;
- run SPARQL or Overpass queries;
- call OpenRouter or any other cloud LLM;
- run local Qwen inference;
- produce historical facts;
- generate or rewrite Narratives;
- mutate current production data;
- rebuild KG/K2;
- modify historical polygons;
- change Cesium UI behavior;
- migrate to PostgreSQL;
- deploy anything;
- start subagents or task batches;
- create parallel writers;
- execute full tests/builds unless explicitly requested in a later WO.

**Use one coding agent / one writer only. No subagents.**

---

# 2. Script naming rule

Every pipeline script MUST begin with its pipeline number.

Canonical pattern:

```text
NN_short_descriptive_name.ts
```

For one numbered stage with multiple source-specific scripts:

```text
06a_normalize_wikidata.ts
06b_normalize_ohm.ts
06c_extract_wikipedia_facts.ts
```

Place the scripts under one coherent directory, preferably:

```text
scripts/history-pipeline/
```

If the repository already has a more appropriate established directory, reuse it rather than creating a competing structure.

Existing scripts that already implement the required function do not need to be renamed destructively. Instead:
- reuse them;
- optionally add a thin numbered wrapper only if needed for a clear pipeline entry point;
- document the reused implementation in code comments / manifest source.

Do not break imports merely to satisfy naming aesthetics.

---

# 3. Category A — 기준축 및 원천데이터 구축

## No.1 — Baseline Freeze
**STATUS: ALREADY IMPLEMENTED — DO NOT RECREATE**

Existing baseline/checksum/freeze logic is authoritative.

No new script required unless repository audit proves the required capability is absent.

---

## No.2 — HA Spatial-Time Axis
**STATUS: ALREADY SUBSTANTIALLY IMPLEMENTED — DO NOT RECREATE**

Reuse existing:
- Entity registry;
- polygon time slices;
- SpatialState;
- K2 temporal ordering;
- Entity + Year/Interval resolver;
- Time Bar semantics.

No new No.2 script in this WO.

---

## No.3 — Source Collection

Required numbered entry scripts:

```text
03a_collect_wikipedia.ts
03b_collect_wikidata.ts
03c_collect_ohm.ts
```

Responsibilities:

### 03a_collect_wikipedia.ts
Prepare retrieval logic for:
- entity article;
- historical-polity article;
- History / history-of article;
- section hierarchy;
- paragraph/body content;
- revision ID;
- page ID;
- canonical URL;
- language;
- source metadata.

Must support:
- cache-first behavior;
- resumable pagination/retrieval;
- per-entity retrieval status;
- rate-limit/backoff hooks;
- no duplicate fetch for unchanged revision.

### 03b_collect_wikidata.ts
Prepare retrieval logic for:
- entity item;
- full relevant claims;
- qualifiers;
- references;
- ranks;
- linked entities/events;
- temporal qualifiers;
- sitelinks.

Do not implement an arbitrary PID whitelist as the historical-content boundary.

### 03c_collect_ohm.ts
Prepare retrieval logic for:
- OHM features linked to entity/time/geography;
- geometry;
- tags;
- start_date/end_date;
- source tags;
- Wikidata/Wikipedia tags;
- chronology relations where available.

OHM is a source layer, not automatically the canonical HA polygon.

**This WO writes these scripts only. Do not perform retrieval.**

---

## No.4 — Raw Source Store

Required script:

```text
04_store_raw_sources.ts
```

Responsibilities:
- immutable/raw source snapshot storage contract;
- source type;
- entity mapping candidate;
- source ID;
- URL;
- revision/version;
- retrieved_at;
- raw body/payload path;
- checksum/fingerprint;
- language;
- metadata;
- retrieval status.

The raw source must remain reproducible and separable from normalized facts.

Do not overwrite old source revisions silently.

---

## No.5 — Entity Resolution

Required script:

```text
05_resolve_entities.ts
```

Responsibilities:

```text
HA Entity
  ↔ Wikipedia page(s)
  ↔ Wikidata QID(s)
  ↔ OHM object(s)
```

Use deterministic evidence first:
- existing HA registry;
- known QIDs;
- sitelinks;
- aliases;
- historical names;
- predecessor/successor relations;
- OHM wikidata/wikipedia tags;
- temporal overlap.

Output must support:

```text
CONFIRMED
PROBABLE
AMBIGUOUS
UNMATCHED
WRONG_ENTITY
```

The script may define an escalation hook for later LLM/manual review, but **must not call an LLM in this WO**.

---

# 4. Category B — 역사정보 정형화 및 시간축 정렬

## No.6 — Source Normalization / Historical Fact Extraction

Required scripts:

```text
06a_normalize_wikidata.ts
06b_normalize_ohm.ts
06c_extract_wikipedia_facts.ts
```

### 06a_normalize_wikidata.ts

Wikidata is already structured.

Convert deterministic claims into the internal HistoricalFact/Event/State/Relationship schema.

Preserve:
- subject;
- property;
- value;
- qualifier;
- reference;
- rank;
- valid/start/end/point time;
- linked entity IDs;
- source statement ID.

No LLM required.

### 06b_normalize_ohm.ts

Convert OHM feature records into structured historical spatial facts.

Preserve:
- OHM object ID/type;
- geometry reference;
- tags;
- start/end dates;
- date precision;
- feature class;
- boundary/admin semantics;
- wikidata/wikipedia links;
- source metadata;
- uncertainty.

Do not convert every OHM administrative boundary into a sovereign-state polygon.

### 06c_extract_wikipedia_facts.ts

Build the LLM-extraction orchestration script, but do NOT execute an LLM.

Input:
- article;
- History section hierarchy;
- paragraphs;
- local context.

Output schema must support:

```text
HistoricalFact
HistoricalEvent
HistoricalState
HistoricalProcess
```

Every extracted item must carry:
- source passage ID(s);
- article/section/subsection;
- evidence text locator;
- entity;
- dates or temporal hints;
- extraction confidence;
- unresolved fields.

The script must be model-provider agnostic so a local Qwen model can later be plugged in.

---

## No.7 — Temporal Normalization

Required script:

```text
07_normalize_temporal.ts
```

Normalize historical items into temporal semantics such as:

```text
POINT_EVENT
DURATION_EVENT
STATE
PROCESS
UNDATED_CONTEXT
```

Required fields include:

```text
valid_from
valid_to
event_date
temporal_precision
temporal_certainty
temporal_source
```

Support certainty classes such as:

```text
EXACT
APPROXIMATE
INFERRED_FROM_SECTION
INFERRED_FROM_CONTEXT
UNKNOWN
```

Deterministic date parsing first.

Provide an escalation interface for later local/cloud LLM use when textual temporal meaning is ambiguous.

Do not call the model now.

---

## No.8 — Entity Historical Timeline

Required script:

```text
08_build_historical_timeline.ts
```

Responsibilities:
- merge normalized historical items for one HA Entity;
- preserve source provenance;
- sort by temporal semantics;
- retain overlaps;
- retain uncertainty;
- avoid false ordering of imprecise dates;
- preserve conflicting dates/interpretations.

Output:

```text
EntityHistoricalTimeline
```

This is the entity-level historical corpus transformed into a temporal knowledge stream.

---

## No.9 — Temporal Slicing / Alignment

Required script:

```text
09_slice_to_atlas_intervals.ts
```

This is a core History Atlas engine.

Input:

```text
EntityHistoricalTimeline
+
existing Atlas/Spatial time intervals
```

Output:

```text
interval_fact_assignments
```

Assign historical facts/events/states/processes to the correct HA intervals.

Support temporal relationships such as:

```text
WITHIN
OVERLAPS
STARTS_IN
ENDS_IN
SPANS
CONTEXT_FOR
```

Important:
- do not use a simple four-digit-year filter only;
- preserve boundary-spanning processes;
- preserve yearless context when supported by section/paragraph context;
- do not force exact dates where source precision is low.

This script must make cases such as UK + selected year 1914 resolvable through the corresponding HA interval when that interval contains 1914.

---

## No.10 — Historical Interval Package

Required script:

```text
10_build_interval_package.ts
```

Create the reusable pre-Narrative package:

```text
HistoricalIntervalPackage {
  entity_id
  interval_start
  interval_end
  spatial_state
  wikipedia_facts[]
  wikidata_facts[]
  ohm_facts[]
  ha_kg_facts[]
  temporal_assignments[]
  conflicts[]
  uncertainties[]
  source_evidence[]
}
```

No Narrative writing here.

---

# 5. Category C — 데이터 합집합 및 역사적 추론

## No.11 — Interval Union

Required script:

```text
11_build_interval_union.ts
```

Construct:

```text
U = Wikipedia ∪ Wikidata ∪ OHM ∪ HA KG
```

Rules:
- source-only facts survive;
- no intersection requirement;
- no K2 admission gate;
- no Cause admission gate;
- semantic duplicate merge only;
- all provenance retained;
- conflicts retained;
- no top-k/salience pruning.

Output normalized accepted fact set + disposition ledger.

---

## No.12 — Observation

Required script:

```text
12_build_observation.ts
```

Construct structured Observation records from the interval union:
- historical entity/status;
- territory/spatial state;
- government/institution;
- administrative status;
- relevant political/social/economic state;
- relevant relationships.

Do not fabricate foundation/dissolution from first/last dataset observation.

---

## No.13 — Change

Required script:

```text
13_detect_changes.ts
```

Build structured Change candidates from:
- before/after states;
- K2 territorial changes;
- political changes;
- constitutional changes;
- governmental changes;
- administrative changes;
- diplomatic changes;
- military developments;
- social/economic developments where supported.

This script may prepare evidence bundles for later LLM review but must not run a cloud LLM now.

---

## No.14 — Cause Research Orchestrator

Required script:

```text
14_research_causes.ts
```

This is an orchestration/research-queue script.

It must:
- identify Changes requiring Cause research;
- assemble existing evidence;
- generate source-research tasks;
- distinguish researched vs not researched;
- support multiple causes;
- support partial causal explanation;
- support `UNKNOWN_AFTER_RESEARCH`;
- keep retrieval failure distinct from historical uncertainty.

No external research or LLM call in this WO.

---

## No.15 — Driver + Evidence Verification

Required scripts:

```text
15a_research_drivers.ts
15b_verify_evidence.ts
```

### 15a_research_drivers.ts
Prepare driver-research tasks for:
- political;
- strategic/security;
- economic;
- social;
- religious;
- dynastic;
- colonial;
- institutional;
- other source-supported contexts.

Do not infer motive automatically from expansion, war, or contraction.

### 15b_verify_evidence.ts
Prepare deterministic verification framework for:
- claim → source evidence;
- date;
- identity;
- geography;
- numerical quantities;
- causal-scope support;
- temporal consistency.

May expose an LLM review hook, but must not invoke it now.

---

# 6. Category D — Narrative 및 서비스 데이터 생성

## No.16 — Narrative Authoring Orchestrator

Required script:

```text
16_author_narrative.ts
```

Input must be the structured interval package and verified reasoning records, NOT the entire raw source corpus by default.

Authoring structure:

```text
Observation
→ Change
→ Cause
→ Driver
→ coherent historical prose
```

Requirements:
- provider/model agnostic;
- local/cloud model adapter interface;
- chunked authoring support;
- no fixed output word limit;
- no top-k fact deletion;
- claim IDs attached to output sections;
- source-bounded prompt construction.

Do not execute Narrative generation in this WO.

---

## No.17 — Narrative Completeness Audit

Required script:

```text
17_audit_narrative_completeness.ts
```

For every accepted union fact:

```text
represented in narrative
OR
explicit justified disposition
```

Detect:
- missing Wikipedia facts;
- lost Wikidata-only facts;
- lost OHM-only facts;
- lost KG-only facts;
- truncation;
- unsupported claims;
- unsupported Cause/Driver;
- source mismatch.

---

## No.18 — Runtime Data / DB Export

Required scripts:

```text
18a_build_runtime_index.ts
18b_export_structured_data.ts
```

### 18a_build_runtime_index.ts
Prepare deployable runtime index:

```text
Entity + Year
→ AtlasInterval
→ HistoricalIntervalPackage
→ Narrative/Data/Sources
```

### 18b_export_structured_data.ts
Prepare database-neutral structured export.

Do not migrate to PostgreSQL now.

Design the output so PostgreSQL/JSONB can be adopted later without rewriting the historical pipeline.

---

# 7. Category E — History Atlas 서비스 및 유지관리

## No.19 — Cesium Integration Adapter

Required script/module:

```text
19_history_runtime_adapter.ts
```

Purpose:
connect the existing Cesium/UI layer to the future runtime index.

Contract:

```text
entity_id + selected_year
→ resolved interval
→ historical account
→ data
→ sources
```

Do not change the current UI in this WO.

Only implement/adapt the data-access interface.

---

## No.20 — QA / Regression Script

Required script:

```text
20_qa_historical_pipeline.ts
```

Prepare QA definitions for future execution.

Required fixture/scenario support:
- UK 1914;
- France 1945;
- Spain 1938;
- Spain 1920;
- Hungary 1750 / 1700–1800;
- Namibia 1945;
- Ottoman Empire 1700;
- no-K2-change case;
- Wikipedia-only fact;
- Wikidata-only fact;
- OHM-only fact;
- KG-only fact;
- dataset boundary case.

Do not execute QA in this WO.

---

## No.21 — Incremental Update

Required script:

```text
21_update_incremental.ts
```

Purpose:
avoid rebuilding the entire corpus when one source changes.

Use fingerprints/checksums and dependency invalidation.

Conceptual dependency chain:

```text
raw source revision changed
    ↓
affected normalized facts only
    ↓
affected timeline only
    ↓
affected interval packages only
    ↓
affected union/reasoning only
    ↓
affected narrative only
    ↓
affected runtime index entries only
```

Must support:
- Wikipedia revision changes;
- Wikidata statement changes;
- OHM changes;
- HA KG changes;
- Entity mapping changes;
- temporal-assignment changes.

---

# 8. Common schemas/interfaces to author

Scripts should share stable types rather than inventing incompatible JSON structures.

At minimum inspect/reuse existing types or define equivalents for:

```text
SourceDocument
SourcePassage
SourceEvidence
EntityMapping
HistoricalFact
HistoricalEvent
HistoricalState
HistoricalProcess
TemporalRange
TemporalAssignment
EntityHistoricalTimeline
HistoricalIntervalPackage
UnionFact
Observation
HistoricalChange
ChangeCause
Driver
HistoricalClaim
NarrativeArtifact
CoverageDisposition
RuntimeHistoricalRecord
```

Reuse existing KG/Narrative types where compatible.

Do not create duplicate type systems if an existing type can be safely extended.

---

# 9. Engineering rules

1. TypeScript-first, consistent with current History Atlas stack.
2. Reuse existing scripts and modules aggressively.
3. No duplicate source fetchers if N3/N5 code already provides them.
4. No duplicate Entity + Time resolver if existing implementation is valid.
5. Separate deterministic data engineering from LLM adapters.
6. Every external/LLM operation must be injectable/mockable.
7. Every script should support safe CLI help such as `--help`.
8. Every script must default to non-destructive behavior.
9. Do not hide errors by silently dropping records.
10. Preserve provenance at every stage.
11. Avoid global mutable state.
12. One script must not assume another script has already run without explicit input/artifact validation.
13. Use stable IDs and fingerprints.
14. Do not embed API keys.
15. Do not implement arbitrary content caps.
16. Do not create subagents.

---

# 10. Required script inventory

Target inventory after repository reuse analysis:

```text
03a_collect_wikipedia.ts
03b_collect_wikidata.ts
03c_collect_ohm.ts

04_store_raw_sources.ts
05_resolve_entities.ts

06a_normalize_wikidata.ts
06b_normalize_ohm.ts
06c_extract_wikipedia_facts.ts

07_normalize_temporal.ts
08_build_historical_timeline.ts
09_slice_to_atlas_intervals.ts
10_build_interval_package.ts

11_build_interval_union.ts
12_build_observation.ts
13_detect_changes.ts
14_research_causes.ts

15a_research_drivers.ts
15b_verify_evidence.ts

16_author_narrative.ts
17_audit_narrative_completeness.ts

18a_build_runtime_index.ts
18b_export_structured_data.ts

19_history_runtime_adapter.ts
20_qa_historical_pipeline.ts
21_update_incremental.ts
```

This list is a functional target, not permission to duplicate existing code.

If an existing repository script already provides the capability:
- keep it;
- optionally add a numbered wrapper/import;
- do not fork another implementation.

---

# 11. What NOT to do

This is especially important.

DO NOT:
- run the scripts after writing them;
- start corpus retrieval;
- generate thousands of contexts;
- call Wikipedia/Wikidata/OHM live;
- call Qwen;
- call OpenRouter;
- generate Narratives;
- alter historical polygons;
- rebuild K1–K5;
- modify Time Bar;
- change UI;
- migrate DB;
- deploy;
- create new work plans;
- spawn subagents;
- use parallel file writers.

The only deliverable is **the code needed for the numbered scripts and any minimal shared types/helpers required for those scripts to compile structurally later.**

---

# 12. Final response required from OMP

Return a concise implementation summary only:

```text
SCRIPT-ONLY WO STATUS

A. Reused existing implementations
   No.1 ...
   No.2 ...
   No.3 ...
   ...

B. New/modified scripts
   No.3 -> path
   No.4 -> path
   ...

C. Shared types/helpers added
   ...

D. Existing code reused instead of duplicated
   ...

E. Scripts intentionally NOT executed
   External API calls: 0
   Runtime LLM calls: 0
   Narrative generations: 0
   Production data mutations: 0

F. Any script that could not be authored and exact reason
```

Do not label historical data coverage PASS/FAIL because this WO does not execute the historical pipeline.

---

# OMP EXECUTION PROMPT

Implement this work order as **SCRIPT AUTHORING ONLY**.

No.1 Baseline Freeze and No.2 HA Spatial-Time Axis are already substantially implemented. Do not recreate them.

Starting from No.3, inspect the existing History Atlas repository and author or adapt the numbered scripts required for the agreed pipeline. Every new pipeline entry script must include its pipeline No. in the filename, such as:

`03a_collect_wikipedia.ts`, `07_normalize_temporal.ts`, `09_slice_to_atlas_intervals.ts`, `16_author_narrative.ts`, `21_update_incremental.ts`.

Reuse existing N3/N5 retrieval code, KG code, temporal code, Entity+Time resolution, caches, schemas and adapters wherever possible. Do not create duplicate implementations just to satisfy a filename.

Do not run any of the scripts. Do not fetch external data. Do not call Wikipedia, Wikidata, OHM, Qwen, OpenRouter or any other LLM/API during pipeline execution. Do not generate historical facts or Narratives. Do not mutate production data, KG, polygons, Time Bar, UI or runtime indexes.

Use one coding agent only. Do not spawn subagents or task batches. Use one writer sequentially.

The objective is to leave the repository with a coherent, numbered, reusable script layer for No.3–No.21 so that subsequent work orders can execute and validate the pipeline category by category.

**WRITE THE PIPELINE CODE ONLY. DO NOT RUN THE PIPELINE.**
