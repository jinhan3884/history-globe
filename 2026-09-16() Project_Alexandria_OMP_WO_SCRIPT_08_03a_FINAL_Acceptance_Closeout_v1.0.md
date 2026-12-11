# Project Alexandria / History Atlas
## OMP WO-SCRIPT-08 — FINAL ACCEPTANCE & CLOSE-OUT for `03a_collect_wikipedia.ts` v1.0

**Priority:** CRITICAL / FINAL  
**Execution agent:** OMP / OpenCode  
**Project:** History Atlas / Project Alexandria  
**Target:** `03a_collect_wikipedia.ts`  
**Scope:** 03a ONLY  
**Goal:** COMPLETE AND CLOSE No.3a Wikipedia Collector  
**Mode:** TEST-FIRST → FIX → RE-RUN → VERIFY → CLOSE  
**No PARTIAL PASS allowed.**  
**Do NOT run the full 3,004-entity batch in this WO.**

---

# 0. FINAL OPERATING RULE

This is the FINAL repair/acceptance WO for `03a_collect_wikipedia.ts`.

Do NOT stop after fixing one symptom.

Do NOT return PARTIAL PASS because one known issue was fixed.

Do NOT wait for another WO for the next parser defect.

Within THIS SAME WO:

```text
build acceptance suite
↓
run it
↓
inspect actual output
↓
fix failures
↓
re-run all tests
↓
repeat
↓
STOP only when every acceptance criterion passes
```

If a genuine external blocker makes completion impossible:

```text
STATUS = BLOCKED
```

with exact evidence.

Otherwise the only successful final state is:

```text
STATUS = PASS
03a = CLOSED
```

---

# 1. Why this WO exists

The collector has already progressed through several repairs.

The current collector successfully performs:

```text
Wikipedia article resolution
full article body retrieval
DOM-based extraction
canonical section hierarchy
real paragraph extraction
nested subsection preservation
schemaVersion / collectorVersion
HA entity identity chain
section-role classification
includeInHistoricalExtraction
History subtree metrics
retry / backoff / rate limiting
cache / checkpoint
```

However, successive live South Korea tests revealed that isolated fixes were not enough.

The latest output demonstrates:

- recursive coverage improved;
- raw HTML/Wikitext tokens are mostly removed;
- but some extraction-eligible paragraphs still contain post-cleanup serialization residue and duplicated table/footnote metadata.

Example remaining defect pattern:

```text
a Revised Romanisation...
...
Partially controlled by North Korea."}},"i":0
a Revised Romanisation ...
```

This is not useful historical prose even if `<ref>`, `{{`, and `[[` have been removed.

Therefore the FINAL acceptance must validate semantic output quality, not only markup-token absence.

---

# 2. Scope boundary

Only modify:

```text
03a_collect_wikipedia.ts
```

Minimal helper/type/test fixture changes are allowed only when required for 03a.

Do NOT modify:

```text
03b_collect_wikidata.ts
03c_collect_ohm.ts
04_store_raw_sources.ts
05_resolve_entities.ts
06–21 pipeline scripts
Cesium UI
KG/K2/K3/K4/K5
polygon data
database architecture
```

Do not create another Wikipedia collector.

Do not redesign the pipeline.

---

# 3. Preserve all working behavior

The final fix MUST preserve:

```text
full body collection
canonical section hierarchy
real <p>-based paragraph structure
leadParagraphs
section paragraphs
nested subsections
body derived from paragraphs[]
schemaVersion
collectorVersion
pageId
revisionId
canonical URL
HA entity identity
registry name
requested title
resolved title
canonical title
sectionRole
includeInHistoricalExtraction
History subtree metrics
retry/backoff
Retry-After
rate limiting
cache-first
checkpoint/restart
single-worker behavior
```

No regression is acceptable.

---

# 4. FIRST TASK — Build the FINAL automated acceptance suite

Before changing parser logic again, implement an automated acceptance suite for 03a.

The suite must validate the actual final JSON output, not internal variables only.

Required test entry point:

```text
one explicit 03a acceptance command or test target
```

Use the repository's existing test/CLI conventions.

Do not invent unnecessary new infrastructure.

The acceptance suite must be runnable repeatedly after every repair.

---

# 5. Acceptance Layer A — Structural integrity

For every test article:

## A1. Metadata

Required:

```text
schemaVersion
collectorVersion
pageId
revisionId
canonicalUrl
language
sourceMetadata
```

## A2. Identity chain

Required and distinct:

```text
haEntityId
registryName
requestedTitle
resolvedTitle
canonicalTitle
```

Do not overwrite HA identity with Wikipedia canonical title.

## A3. Canonical section tree

Verify:

```text
each section node appears once
child sections are nested under their parent
no duplicate child node at root
```

## A4. Paragraph structure

Verify:

```text
leadParagraphs[] exists
section paragraphs[] exist
body is derived from paragraphs[].text
paragraph IDs are stable
```

---

# 6. Acceptance Layer B — Recursive coverage

Use ONE authoritative recursive section walker.

For the complete tree, compute:

```text
totalRecursiveSectionCount
totalRecursiveParagraphCount
eligibleRecursiveParagraphCount
excludedRecursiveParagraphCount
```

Every paragraph whose owning section has:

```text
includeInHistoricalExtraction == true
```

must be visited.

Hard assertion:

```text
eligibleRecursiveParagraphCount
==
eligibleParagraphCount
```

No nested subsection may escape validation.

---

# 7. Acceptance Layer C — Raw markup residue

Every extraction-eligible paragraph must contain NONE of the following raw forms:

```text
<ref
</ref>
<span
</span>
<sup
</sup>
{{ 
}}
[[ 
]]
data-mw
data-parsoid
#parsoid
\u0000fragment
"}}]}'>
"wt":
class=\"
style=\"
```

Normal visible citation markers such as:

```text
[10]
[157]
```

are allowed.

---

# 8. Acceptance Layer D — Post-cleanup serialization residue

Markup removal alone is insufficient.

Detect likely post-cleanup serialization tails or parser debris, including patterns similar to:

```text
"}},"i":0
"},"i":
"}}]}
"]}}'
\"," 
or other JSON/Parsoid serialization remnants
```

Implement this as a maintainable quality detector.

Do not key the entire system only to one South Korea literal.

The detector should identify classes of serialization residue.

---

# 9. Acceptance Layer E — Non-prose metadata rejection

The collector must reject obvious non-prose blocks from extraction-eligible paragraphs.

Examples:

```text
table footnotes
legend-only text
reference-note blocks
column labels
lettered table notes
navigation metadata
template-generated note bundles
duplicated footnote metadata
```

A paragraph such as:

```text
a Revised Romanisation;
b See Names of Seoul;
c As of May 2018...
d Areas that belong...
e Partially controlled...
```

is not normal historical prose.

It should normally become:

```text
REJECTED_NON_PROSE
```

and be excluded from:

```text
includeInHistoricalExtraction content paragraphs
```

Do NOT force-clean such blocks into fake prose.

---

# 10. Acceptance Layer F — Duplicate-content detection

Detect suspicious duplication caused by template/table cleanup.

For each extraction-eligible paragraph, check for obvious repeated spans or duplicated note sequences.

Examples:

```text
A B C D E ... A B C D E ...
```

or high-overlap repeated text inside the same paragraph.

Do not reject legitimate rhetorical repetition.

Use conservative heuristics.

Goal:

```text
no obvious parser-induced duplicate metadata
```

---

# 11. Acceptance Layer G — Semantic preservation

The cleanup must NOT delete legitimate words.

Regression phrases that MUST survive South Korea:

```text
moved the capital to Hanseong
literature, religion, and science
```

Also preserve visible historical content such as:

```text
Great Han Empire
Great Han Republic
```

Do not restore destructive global-regex cleanup.

---

# 12. Acceptance Layer H — Body/paragraph consistency

For EVERY section, recursively:

```text
body == paragraphs[].text joined with the canonical separator
```

after:

```text
repair
rejection
cleanup
```

No stale pre-cleanup `body` is allowed.

If a paragraph is rejected, rebuild body immediately.

---

# 13. Acceptance Layer I — Metrics must match actual output

Metrics must be calculated FROM the final stored tree.

Required:

```text
sectionCount
contentSectionCount
excludedUtilitySectionCount

leadParagraphCount
sectionParagraphCount
totalParagraphCount

totalRecursiveSectionCount
totalRecursiveParagraphCount
eligibleRecursiveParagraphCount
excludedRecursiveParagraphCount

eligibleParagraphCount
cleanParagraphCount
repairedParagraphCount
rejectedNonProseParagraphCount
failedResidualParagraphCount

residualMarkupMatchCountBeforeRepair
residualMarkupMatchCountAfterRepair

nonProseDetectedCount
serializationResidueCountAfterRepair
duplicateMetadataCountAfterRepair

historySubtreeCharacterCount
historySubtreeParagraphCount
```

Hard requirements:

```text
failedResidualParagraphCount = 0
residualMarkupMatchCountAfterRepair = 0
serializationResidueCountAfterRepair = 0
duplicateMetadataCountAfterRepair = 0
eligibleRecursiveParagraphCount = eligibleParagraphCount
```

---

# 14. Acceptance Layer J — Cache validity

A cache is VALID only if all final acceptance quality conditions pass.

A file must NOT be considered valid merely because:

```text
revisionId matches
schemaVersion matches
collectorVersion matches
```

Also require final quality status:

```text
03aAcceptancePassed = true
```

or equivalent machine-readable quality flag.

If quality validation fails:

```text
CACHE_VALID = false
```

even if revision did not change.

---

# 15. Required repair loop

After implementing the acceptance suite:

```text
RUN ALL TESTS
```

If any failure occurs:

```text
fix within this WO
↓
rerun local tests
↓
rerun live validation
↓
rerun acceptance scan
```

Repeat until:

```text
ALL PASS
```

Do not stop at:

```text
mostly pass
partial pass
core pass
one remaining cosmetic issue
```

If the issue affects extraction-eligible content, it is not cosmetic.

---

# 16. Local deterministic fixtures

At minimum include fixtures for:

## Fixture 1 — Clean multi-paragraph article

Expected:
- PASS unchanged.

## Fixture 2 — Deep nested subsection

```text
L2
 └ L3
    └ L4
```

with contaminated paragraph.

Expected:
- recursively detected and repaired/rejected.

## Fixture 3 — Raw Wikitext/HTML

Contains:

```text
<ref>
{{template}}
[[link|label]]
<span>
<sup>
```

Expected:
- no raw markup in final eligible prose.

## Fixture 4 — Serialization tail

Contains:

```text
"}},"i":0
```

or equivalent parser residue.

Expected:
- detected;
- repaired or paragraph rejected.

## Fixture 5 — Table-note block

Contains:

```text
a Note A;
b Note B;
c Note C;
d Note D;
```

Expected:
- `REJECTED_NON_PROSE`.

## Fixture 6 — Duplicate metadata

Contains same note block twice.

Expected:
- rejected or deduplicated;
- final extraction prose has no parser-induced duplicate.

## Fixture 7 — Semantic preservation

Verify exact phrases remain:

```text
moved the capital to Hanseong
literature, religion, and science
Great Han Empire
Great Han Republic
```

---

# 17. LIVE ACCEPTANCE SET — NOT just South Korea

Do not validate only one article again.

Use a SMALL REPRESENTATIVE SET of existing registry entities.

Use exactly these named cases if they exist in the current registry:

```text
South Korea
France
United Kingdom
Ottoman Empire
Namibia
```

IMPORTANT:

- inspect the real entity registry;
- use the real HA entity ID and production input path;
- do not invent IDs;
- do not manually bypass entity resolution;
- if a named case is absent, substitute one comparable existing registry entity and document why.

Purpose:

```text
South Korea     → nested sections / table-note stress
France          → large modern-state article
United Kingdom  → large article / deep hierarchy
Ottoman Empire  → historical polity article
Namibia         → smaller modern-state article
```

This is still a small acceptance set.

Do NOT expand to the full 3,004 entities.

---

# 18. Live acceptance — exact rules

For EACH of the 5 live articles:

Run the full final acceptance suite.

Required per article:

```text
metadata PASS
identity PASS
canonical hierarchy PASS
paragraph structure PASS
recursive coverage PASS
raw markup residue = 0
serialization residue = 0
duplicate metadata = 0
failed residual = 0
body/paragraph consistency PASS
cache quality flag PASS
```

No article may be skipped silently.

---

# 19. Mandatory South Korea direct inspection

In addition to automated checks, directly inspect actual stored JSON.

## South Korea / Administrative divisions

The final stored extraction-eligible content must NOT contain:

```text
<sup>
</sup>
<ref>
{{
}}
[[
]]
"}},"i":0
duplicated a/b/c/d/e footnote block
```

If the second paragraph is table-footnote metadata:

```text
remove/reject it
```

Do NOT keep it as historical prose.

## South Korea / Etymology

No raw parser markup.

If safe, normalize:

```text
literal translationlit.
```

to readable text such as:

```text
lit.
```

without deleting:

```text
Great Han Empire
Great Han
Great Han Republic
```

## South Korea / Unified dynasties

Must still contain:

```text
moved the capital to Hanseong
literature, religion, and science
```

---

# 20. No false PASS

A PASS cannot be based only on internal metrics.

PASS requires BOTH:

```text
automated acceptance suite = PASS
AND
actual stored JSON spot-check = PASS
```

The latest iterations demonstrated that:

```text
metric = 0 residual
```

can still coexist with visibly contaminated output.

That must never happen again.

---

# 21. Final output artifact

Create:

```text
reports/pipeline-script/
WO-SCRIPT-08-03a-final-acceptance-closeout.md
```

Required structure:

```text
WO-SCRIPT-08 STATUS: PASS / BLOCKED / FAIL

03a FINAL STATUS:
CLOSED / NOT CLOSED

1. Root causes found
2. Files modified
3. Final acceptance-suite design
4. Recursive traversal implementation
5. Raw markup detector
6. Serialization-residue detector
7. Non-prose rejection logic
8. Duplicate-metadata detector
9. Body rebuild logic
10. Cache-quality gate
11. Local fixture results

12. Live acceptance set
    - South Korea
    - France
    - United Kingdom
    - Ottoman Empire
    - Namibia

For each:
    - HA entity ID
    - requested title
    - canonical title
    - revision
    - totalRecursiveSectionCount
    - totalRecursiveParagraphCount
    - eligibleRecursiveParagraphCount
    - rejectedNonProseParagraphCount
    - failedResidualParagraphCount
    - residualMarkupMatchCountAfterRepair
    - serializationResidueCountAfterRepair
    - duplicateMetadataCountAfterRepair
    - body consistency
    - final status

13. South Korea direct inspection
14. Semantic regression check
15. Cache validation check
16. External API calls
17. LLM calls = 0
18. Full 3,004 batch executed = NO
19. Remaining blockers, if any
20. FINAL DECISION:
    - READY_FOR_FULL_03A_BATCH
    OR
    - NOT_READY
```

---

# 22. PASS / CLOSE criteria

`03a` may be CLOSED only when:

```text
all local fixtures PASS

AND

all 5 live articles PASS

AND

for every live article:
failedResidualParagraphCount = 0
residualMarkupMatchCountAfterRepair = 0
serializationResidueCountAfterRepair = 0
duplicateMetadataCountAfterRepair = 0

AND

eligibleRecursiveParagraphCount = eligibleParagraphCount

AND

all bodies match final paragraph arrays

AND

South Korea Administrative divisions has no metadata garbage

AND

South Korea Etymology has no raw parser markup

AND

semantic regression phrases remain intact

AND

cache quality validation is enforced
```

Only then report:

```text
WO-SCRIPT-08 STATUS: PASS
03a FINAL STATUS: CLOSED
READY_FOR_FULL_03A_BATCH
```

---

# 23. FAIL / BLOCKED rules

Do NOT report PARTIAL PASS.

If code/test defect remains:

```text
STATUS = FAIL
03a FINAL STATUS = NOT CLOSED
```

If an external dependency prevents testing:

```text
STATUS = BLOCKED
03a FINAL STATUS = NOT CLOSED
```

Report exact blocker.

Do not disguise FAIL as "mostly complete".

---

# 24. Strict execution constraints

```text
ONE coding agent
ONE writer
NO subagents
NO recursive task spawning
NO parallel writers
NO LLM calls
NO OpenRouter calls
NO DB migration
NO No.3b–21 changes
NO Cesium changes
NO full 3,004 batch
```

API calls are permitted only for the 5 live Wikipedia acceptance cases.

---

# 25. OMP FINAL EXECUTION PROMPT

Finish `03a_collect_wikipedia.ts` completely in this one work order.

Do not make one more isolated patch and stop.

First build an automated FINAL acceptance suite that validates the actual stored JSON.

Then run:

```text
test → inspect → fix → rerun
```

inside this same task until every acceptance criterion passes.

The suite must recursively validate all extraction-eligible paragraphs and detect:

- raw HTML/Wikitext/Parsoid markup;
- post-cleanup serialization tails such as `"}},"i":0`;
- table/footnote-only metadata;
- parser-induced duplicated metadata;
- body/paragraph inconsistency;
- incomplete recursive coverage.

Do not use aggressive cleanup that deletes legitimate words.

Preserve:

```text
moved the capital to Hanseong
literature, religion, and science
Great Han Empire
Great Han Republic
```

Validate five live registry entities through the real production input path:

```text
South Korea
France
United Kingdom
Ottoman Empire
Namibia
```

Use actual registry IDs; do not invent them.

For South Korea, directly inspect the stored `Administrative divisions`, `Etymology`, and `Unified dynasties` output after the automated tests.

Do not trust metrics alone.

If any acceptance test fails, repair it within THIS SAME WO and rerun the entire suite.

Do not return PARTIAL PASS.

Successful completion requires:

```text
WO-SCRIPT-08 STATUS: PASS
03a FINAL STATUS: CLOSED
READY_FOR_FULL_03A_BATCH
```

If not fully complete, return FAIL or BLOCKED with exact evidence.

Do NOT run all 3,004 entities.

Do NOT modify 03b–21.

Do NOT use an LLM.

Use one coding agent / one writer / no subagents.

**THIS IS THE FINAL 03a ACCEPTANCE AND CLOSE-OUT. DO NOT STOP UNTIL THE ACCEPTANCE SUITE PASSES OR A REAL BLOCKER IS PROVEN.**
