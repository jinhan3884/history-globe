# Project Alexandria / History Atlas
## OMP Work Order — WO-C1 Change–Cause Database + Narrative Panel v0.1

### 0. Purpose

Build the next History Atlas data/UI layer around a simple three-stage historical model:

1. **Observation** — what polity existed, where, and when?
2. **Change** — what changed between observed states?
3. **Cause** — what directly caused the observed change?

Do **not** add a separate Driver/Theory layer in this work order.

The product goal is to answer two user questions clearly:

- **WHAT changed?**
- **WHY did it change?**

The underlying database should be concise, structured, machine-readable, and source-grounded. The UI should present a richer human-readable narrative first, then the structured data, then the supporting sources in one vertically scrollable left panel.

---

## 1. Product Decisions — Fixed

### 1.1 Core historical data model

Use only:

- **Observation**
- **Change**
- **Cause**

Do not implement:

- underlying drivers
- historical theory models
- causal prediction
- Bayesian theory comparison
- LLM-generated causal interpretation beyond source-supported direct causes

### 1.2 Narrative + Data + Sources UI

The left panel must be one vertically scrollable panel with sections in this order:

1. **Narrative**
2. **Data**
3. **Sources**

Use one continuous scroll container. Do not split these into separate browser pages.

A small sticky section navigator is allowed:

`Narrative · Data · Sources`

Clicking a label should scroll to that section within the same panel.

### 1.3 History Atlas must remain the primary navigation context

Wikipedia and Wikidata references must appear as hyperlinks, but clicking them must **not navigate the current History Atlas page away from historyatlas.net**.

Default behavior:

- click Wikipedia/Wikidata link
- open an internal History Atlas source viewer/modal/drawer
- keep Cesium globe, selected entity/change, selected year, and panel state intact
- do not replace the main History Atlas route with wikipedia.org or wikidata.org

The source viewer may include:

- source title
- source type
- canonical URL
- relevant excerpt/summary/metadata
- “View original on Wikipedia/Wikidata ↗” as a secondary action opening a new browser tab

Do not rely on a raw external-site iframe as the primary implementation. Prefer API/content retrieval or already cached source content rendered inside History Atlas.

---

# 2. Scope

## 2.1 In scope

### Data

- Formalize Observation / Change / Cause relational schema
- Reuse the current entity registry and K2 temporal changes where valid
- Create source evidence/provenance structure
- Allow `UNKNOWN` cause as a valid completed research state
- Build a Cause enrichment PoC on a representative subset before scaling to all changes
- Generate source-grounded narrative summaries from structured records
- Keep direct factual source support for each Cause

### UI

- Replace/rework the current left Knowledge Panel content into the new continuous order:
  - Narrative
  - Data
  - Sources
- Preserve the panel on the **LEFT**
- Preserve the vertical Time Selection Bar on the **RIGHT**
- Preserve Cesium globe in the center
- Add internal Wikipedia/Wikidata source viewer
- Add source links in Narrative and Sources where appropriate
- Add status/confidence labels

### QA

- Validate no unsupported causal claims
- Validate the panel and Time Bar never overlap
- Validate source links remain inside History Atlas by default
- Validate no loss of current Cesium/time-selection behavior

---

## 2.2 Out of scope

Do not implement in this work order:

- Driver layer
- Theory layer
- Tilly/Turchin/Ibn Khaldun model testing
- causal inference from spatial overlap alone
- prediction/forecasting
- RAG chatbot
- Ask History Atlas
- graph database migration
- Neo4j
- PostGIS migration unless already required by current architecture
- polygon repair unrelated to the records used here
- complete worldwide Cause enrichment in one pass
- unsupported WAR/BATTLE/TREATY fabrication
- auto-causal inference based only on chronology

---

# 3. Data Model

Use the existing `entity_id` as the authoritative History Atlas entity key.

A relational implementation is preferred.

Minimum logical tables:

1. `entities`
2. `observations`
3. `changes`
4. `events`
5. `change_causes`
6. `source_evidence`
7. `narratives`

Existing K2/K3/K4/K5 artifacts may be reused as input where semantically compatible, but do not force the old KG structure into the new DB.

---

## 3.1 Observation

Observation answers:

> What polity is observed, where, and when?

Minimum fields:

```text
observation_id
entity_id
valid_from
valid_to
geometry_ref
area_km2
centroid_lon
centroid_lat
source_status
confidence
derivation_allowed
```

Rules:

- Prefer reuse of current validated SpatialState/geometry records.
- Preserve geometry quarantine and temporal conflict policies.
- A geometry blocked from derivation must remain blocked from Change computation where applicable.
- Do not upgrade uncertain geometry simply to fill the database.

---

## 3.2 Change

Change answers:

> What changed between two observations?

Minimum fields:

```text
change_id
entity_id
from_observation_id
to_observation_id
change_type
area_before_km2
area_after_km2
area_added_km2
area_lost_km2
net_area_change_km2
relative_area_change
centroid_shift_km
overlap_ratio
affected_region_label
change_status
confidence
```

Preferred controlled taxonomy:

```text
APPEARANCE
EXPANSION
CONTRACTION
MIXED_CHANGE
FRAGMENTATION
MERGER
DISSOLUTION
OBSERVATION_END
STABLE
OTHER
```

Reuse the existing K2 results wherever valid.

Important:

- Do not equate `APPEARANCE` with FOUNDATION.
- Do not equate `OBSERVATION_END` with DISSOLUTION.
- Do not infer cause from spatial change alone.

---

## 3.3 Event

Event is a historical occurrence that may explain one or more changes.

Minimum fields:

```text
event_id
event_name
event_type
start_date
end_date
date_precision
description_short
wikidata_id
wikipedia_title
source_status
confidence
```

Examples of event types:

```text
WAR
BATTLE
CONQUEST
TREATY
ANNEXATION
SUCCESSION
DYNASTIC_UNION
SECESSION
INDEPENDENCE
CIVIL_WAR
REVOLUTION
COLONIZATION
DECOLONIZATION
FEDERATION
UNIFICATION
PARTITION
DISSOLUTION
OTHER
```

---

## 3.4 ChangeCause

ChangeCause answers:

> What directly caused this observed change?

Minimum fields:

```text
change_cause_id
change_id
event_id
cause_type
mechanism
causal_status
confidence
research_status
notes_short
```

Controlled `cause_type`:

```text
WAR_CONQUEST
TREATY_CESSION
ANNEXATION
SUCCESSION
DYNASTIC_UNION
SECESSION
INDEPENDENCE
CIVIL_WAR
REVOLUTION
COLONIZATION
DECOLONIZATION
FEDERATION
UNIFICATION
PARTITION
DISSOLUTION
OTHER
UNKNOWN
```

Controlled `mechanism` examples:

```text
TERRITORIAL_ACQUISITION
TERRITORIAL_CESSION
MILITARY_OCCUPATION
POLITICAL_INCORPORATION
STATE_SPLIT
STATE_MERGER
INHERITANCE
INDEPENDENCE
STATE_DISSOLUTION
BOUNDARY_SETTLEMENT
OTHER
UNKNOWN
```

Controlled `causal_status`:

```text
CONFIRMED
PROBABLE
DISPUTED
UNKNOWN
```

Controlled `research_status`:

```text
NOT_RESEARCHED
SEARCHED_SOURCE_FOUND
SEARCHED_MULTIPLE_SOURCES
SEARCHED_NO_RELIABLE_CAUSE_FOUND
REQUIRES_MANUAL_REVIEW
```

Important:

`UNKNOWN` is a valid completed result. Never invent a cause just to avoid blanks.

---

## 3.5 SourceEvidence

All source-supported Cause records must have evidence.

Minimum fields:

```text
evidence_id
linked_record_type
linked_record_id
source_type
source_title
source_url
source_id
evidence_role
evidence_text
retrieved_at
verification_status
confidence
```

Controlled `source_type`:

```text
WIKIDATA
WIKIPEDIA
ENCYCLOPEDIA
ACADEMIC_PAPER
BOOK
ARCHIVE
OFFICIAL_SOURCE
OTHER
```

Controlled `evidence_role`:

```text
SUPPORTS_OBSERVATION
SUPPORTS_CHANGE
SUPPORTS_EVENT
SUPPORTS_CAUSE
CONTRADICTS_CAUSE
BACKGROUND_ONLY
```

Controlled `verification_status`:

```text
VERIFIED
PROBABLE
DISPUTED
UNVERIFIED
```

Evidence text may be longer than the structured DB fields.

Guiding rule:

> **Facts short, evidence detailed.**

---

# 4. Cause-Enrichment Pipeline

Do not attempt all changes immediately.

Start with a representative PoC sample.

## 4.1 PoC sample

Select **200 Change records** across:

- ancient
- medieval
- early modern
- modern

and across multiple world regions.

The sample must include:

- expansions
- contractions
- mixed changes
- state appearances/disappearances where source-supported interpretation is possible
- both famous and obscure entities

Record the sampling method.

---

## 4.2 Research order

For each Change:

```text
History Atlas Change
        ↓
1. Existing K3/K4 event links
        ↓
2. Wikidata candidate event/entity search
        ↓
3. Wikipedia article(s)
        ↓
4. Other reliable sources if needed
        ↓
5. Candidate direct cause
        ↓
6. Evidence verification
        ↓
7. CONFIRMED / PROBABLE / DISPUTED / UNKNOWN
```

Wikidata is primarily a structured lookup/index source.

Wikipedia is useful for narrative/event/cause support, but do not blindly treat unsourced prose as final authority.

Other sources may be used for verification when Wikipedia/Wikidata are insufficient.

---

## 4.3 Causal safety rules

Hard rules:

```text
temporal overlap != causation
territorial gain/loss != proof of war
neighbor gain/loss != proof of transfer
APPEARANCE != FOUNDATION
OBSERVATION_END != DISSOLUTION
```

A Cause may be `CONFIRMED` only if the source directly supports the relationship between the event/mechanism and the territorial/political change.

Example acceptable evidence:

> A treaty explicitly ceded territory X from polity A to polity B.

Example not sufficient:

> A war occurred around the same time as the border changed.

---

# 5. Narrative Layer

Narrative is the human-readable layer.

It is **not** a new source of historical interpretation.

It must be generated only from:

- Observation
- Change
- Cause
- Event
- SourceEvidence

Narrative must not introduce a Driver layer by accident.

---

## 5.1 Narrative length

Target:

- normal: **70–120 words**
- major event: up to about **150 words**

Avoid one-line summaries.

---

## 5.2 Narrative structure

Preferred structure:

1. What changed
2. Which event/direct cause is documented
3. How the event produced the territorial/political change
4. What the user is seeing on the map

Example pattern:

```text
Between [date A] and [date B], [entity] [expanded/contracted/etc.].
The change is associated with [event], in which [source-supported mechanism].
As a result, [territory/state relationship changed].
The map therefore reflects [documented direct change], rather than a gradual or inferred shift.
```

If the Cause is unknown:

```text
Between [date A] and [date B], [entity] expanded by ...
History Atlas records this as a verified spatial change.
No reliable source has yet been found that establishes a direct cause for this transition.
The Cause field therefore remains UNKNOWN pending further evidence.
```

Do not hallucinate.

---

## 5.3 Narrative record

Minimum fields:

```text
narrative_id
change_id
headline
summary_text
generated_from_record_ids
source_evidence_ids
verification_status
word_count
```

`verification_status`:

```text
VERIFIED
REQUIRES_REVIEW
```

---

# 6. Left Panel UI

## 6.1 Desktop layout

Fixed:

```text
LEFT: Narrative/Data/Sources panel
CENTER: Cesium globe
RIGHT: vertical Time Selection Bar
```

Do not move the Time Selection Bar to the left or bottom.

Do not create overlap between the left panel and right Time Bar.

---

## 6.2 Left panel content order

One continuous vertical scroll container:

```text
[header/entity/change title]

[NARRATIVE]
headline
70–120 word summary
key event/cause label
cause status/confidence if relevant

[DATA]
Observation
Change
Cause

[SOURCES]
Wikipedia
Wikidata
other sources
evidence/verification status
```

Preferred sticky internal section navigator near panel top:

```text
Narrative · Data · Sources
```

This is anchor scrolling, not tab swapping.

---

## 6.3 Data section

The Data section should be compact and technical.

Example:

```text
OBSERVATION
Entity              Ottoman Empire
Period              1440 → 1455
Area before         ...
Area after          ...

CHANGE
Type                EXPANSION
Area added          ...
Area lost           ...
Centroid shift      ...

CAUSE
Type                WAR_CONQUEST
Event               Fall of Constantinople
Mechanism           TERRITORIAL_ACQUISITION
Status              CONFIRMED
Confidence          HIGH
```

Do not clutter the Narrative section with IDs.

Internal IDs may appear only in Data details/developer mode if useful.

---

# 7. Wikipedia / Wikidata Internal Viewer

## 7.1 Required behavior

Links to Wikipedia/Wikidata must behave as History Atlas internal source links.

Example UI:

```text
Wikipedia ↗
Wikidata ↗
```

Click:

```text
History Atlas Source Viewer
```

not current-page navigation to the external site.

---

## 7.2 Source Viewer content

For Wikipedia:

```text
source type
article title
intro/selected relevant content
canonical source URL
retrieval/source metadata
```

For Wikidata:

```text
QID
label
description
selected relevant properties
canonical source URL
```

The source viewer must preserve:

- current Cesium camera
- selected entity/change
- current year
- left panel scroll state where feasible
- current History Atlas URL/state

Close returns the user to the exact History Atlas context.

---

## 7.3 External original link

Inside the Source Viewer, provide:

```text
View original on Wikipedia ↗
View original on Wikidata ↗
```

This may open a new browser tab.

The **default source-click behavior must remain inside historyatlas.net**.

---

# 8. Reuse Existing Work

Preserve and reuse where semantically correct:

- entity registry
- validated entity mappings
- K2 Temporal Change outputs
- existing Event records from K3
- existing relationship/source provenance where helpful
- source status/confidence semantics
- geometry derivation gate
- temporal conflict gate

Do not rewrite the Cesium architecture.

Do not remove current validated historical data simply because the new DB is relational.

---

# 9. Migration / Compatibility

The current Knowledge Panel has legacy concepts such as:

- Overview
- Timeline
- Territory
- Events
- Relationships
- Patterns

For this WO, the primary left panel presentation becomes:

```text
Narrative
Data
Sources
```

Do not delete old data artifacts unnecessarily.

Legacy views may be:

- hidden
- moved to secondary/debug access
- retained in code during migration

But the main user flow should reflect the new 1–3 model.

Document exactly what was retained, deprecated, or replaced.

---

# 10. Testing

## 10.1 Data tests

Add tests for:

- Observation linkage
- Change reuse from K2
- Cause taxonomy
- `UNKNOWN` cause handling
- evidence requirement for `CONFIRMED`
- no cause inferred from temporal overlap alone
- no APPEARANCE→FOUNDATION shortcut
- no OBSERVATION_END→DISSOLUTION shortcut
- narrative generated only from linked structured/evidence records

---

## 10.2 PoC metrics

For the 200-change PoC, report:

```text
sample size
CONFIRMED count
PROBABLE count
DISPUTED count
UNKNOWN count

cause coverage %
source coverage %
narrative coverage %

by era
by region
by change_type
```

Do not claim full-dataset feasibility without these numbers.

---

## 10.3 UI tests

Verify:

- left panel on LEFT
- Time Bar vertical on RIGHT
- no overlap
- continuous scroll works
- Narrative → Data → Sources order is correct
- sticky/jump anchors work if implemented
- source links open internal viewer
- current History Atlas page does not navigate away
- original external link opens new tab only from viewer
- source viewer close restores context
- Cesium interaction remains functional
- time selection remains functional
- deep links remain functional

Viewport matrix:

```text
1920×1080
1440×900
1366×768
1024×768
768×1024
390×844
```

For mobile, use a reasonable drawer/full-screen panel pattern; do not force the desktop two-side layout.

---

# 11. Quality Gates

Before PASS:

```text
unit tests          PASS
integration tests   PASS
typecheck           PASS
lint                0 errors
build               PASS
browser smoke       PASS
visual QA           PASS
```

No fatal console errors.

No change to source/knowledge semantics without documenting it.

No unsupported causal language.

---

# 12. Deliverables

Return:

1. schema/migration files
2. data adapters/services
3. 200-change Cause-enrichment PoC dataset
4. PoC coverage report
5. narrative records
6. left-panel UI implementation
7. internal Wikipedia/Wikidata source viewer
8. tests
9. screenshots
10. implementation report

Suggested report files:

```text
reports/wo-c1/
  implementation-summary.md
  poc-cause-coverage.md
  semantic-safety-report.md
  ui-visual-qa.md
  migration-notes.md
```

---

# 13. Final OMP Report Format

Use exactly this high-level structure:

```text
WO-C1 STATUS: PASS / FAIL / PARTIAL

1. Architecture changes
2. DB schema created
3. Existing data reused
4. 200-change PoC sampling method
5. Cause coverage results
6. Narrative coverage/results
7. Source evidence/provenance results
8. Left panel implementation
9. Wikipedia/Wikidata internal viewer
10. Semantic safety checks
11. Test results
12. Visual QA
13. Known limitations
14. Files changed
15. Recommendation for full-scale rollout
```

Include exact numerical counts.

---

# 14. Stop Conditions

Stop and report instead of guessing if:

- existing schema/data conflicts make migration unsafe
- current K2 Change identifiers cannot be reconciled reliably
- source extraction would require fabricating unsupported facts
- Wikipedia/Wikidata access method cannot support the internal viewer reliably
- external-source content licensing/attribution requirements are unclear in the current implementation
- Cause enrichment yields unexpectedly low source-grounded coverage

Do not silently relax semantic rules.

---

# 15. OMP Execution Prompt

Implement **WO-C1 Change–Cause Database + Narrative Panel v0.1** exactly as specified.

Primary goal:

> Turn the existing History Atlas spatial-temporal observations into a simple, source-grounded user model of **Observation → Change → Cause**, then present each selected historical change in a left-side continuous scroll panel ordered **Narrative → Data → Sources**.

Critical constraints:

- no Driver layer
- no Theory layer
- no causal inference from temporal overlap
- UNKNOWN cause is valid
- reuse validated K2/K3/K4 data where semantically correct
- Wikipedia/Wikidata source clicks must open an internal History Atlas viewer by default
- do not navigate the main History Atlas page away from historyatlas.net
- preserve left panel / center Cesium / right vertical Time Bar layout
- run a 200-change Cause-enrichment PoC before recommending full rollout
- report exact coverage and failure rates
- do not start W1 or any LLM/RAG work

Think in decades. Build in days.
History has coordinates.
