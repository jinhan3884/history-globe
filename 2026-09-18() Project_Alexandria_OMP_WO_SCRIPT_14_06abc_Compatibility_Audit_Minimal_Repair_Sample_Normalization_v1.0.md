# Project Alexandria / History Atlas
## OMP WO-SCRIPT-14 — 06a/06b/06c COMPATIBILITY AUDIT + MINIMAL REPAIR + SAMPLE NORMALIZATION

**Priority:** HIGH  
**Type:** Existing-script compatibility audit and minimal repair  
**Targets:** `06a_normalize_wikidata.ts`, `06b_normalize_ohm.ts`, `06c_extract_wikipedia_facts.ts`  
**Goal:** Make the existing 06 source-normalization scripts compatible with the FINAL 03a–05 outputs, prove them on real samples, and stop before full normalization.  
**Do NOT rewrite 06 from scratch.**  
**Do NOT run the full 06 normalization batch in this WO.**  
**Do NOT start 07 or later stages.**

---

# 0. AUTHORITATIVE PIPELINE POSITION

The current pipeline is:

```text
03a Wikipedia collection     CLOSED
03b Wikidata collection      CLOSED
03c OHM collection           CLOSED
04 Raw Source Store          READY
05 Entity Resolution         READY

NEXT:
06a normalize Wikidata
06b normalize OHM
06c extract Wikipedia facts

THEN:
07 normalize temporal
08 build historical timeline
09 slice to HA intervals
10 build interval package
11 build interval union
12 build Observation
13 detect Change
14 research Cause
15 research Driver
16 author Narrative
```

This work order covers **ONLY 06a/06b/06c readiness and sample execution**.

---

# 1. CORE PRINCIPLE

The existing 06 scripts already exist.

Therefore:

```text
DO NOT redesign first.
DO NOT rewrite first.
DO NOT replace with a new architecture.
```

Instead:

```text
1. inspect actual current code
2. inspect actual current upstream data
3. compare schemas
4. run real samples
5. patch only proven mismatches
6. re-run samples
7. declare READY or FAIL
```

---

# 2. STRICT SCOPE

Allowed:

```text
06a_normalize_wikidata.ts
06b_normalize_ohm.ts
06c_extract_wikipedia_facts.ts
06-specific helpers
06-specific schemas/types
06-specific tests
sample output files
compatibility/readiness report
```

Allowed upstream changes:

```text
NONE unless an actual malformed upstream record is discovered.
```

Forbidden:

```text
03a redesign
03b redesign
03c redesign
04 redesign
05 redesign
07–21 changes
Cesium changes
DB migration
KG redesign
full historical narrative generation
Observation/Change/Cause/Driver logic
```

---

# 3. DO NOT CHANGE THE ROLE OF STAGE 06

Stage 06 is SOURCE NORMALIZATION / EXTRACTION.

It is NOT:

```text
Observation generation
Change detection
Cause research
Driver research
HA interval slicing
Narrative authoring
final historical synthesis
```

The purpose is to convert source-specific raw material into reusable historical records.

---

# 4. COMMON NORMALIZED CONCEPT

06 outputs must preserve source facts without forcing all sources into identical semantics.

A normalized record should be able to represent:

```text
recordId
haEntityId
sourceType
sourceRecordId / sourceEntityKey
recordKind
subject
predicate / relation / factType
object / value
timeExpression / sourceTime
place / spatialReference
sourceEvidence
sourceProvenance
sourceConfidence / extraction metadata
rawReference
```

Actual repository field names may differ.

Do NOT rename working fields just to match this example.

Use the current project schema where already defined.

---

# 5. HISTORICAL RECORD KINDS

Stage 06 should be able to preserve source material that later becomes:

```text
POINT_EVENT
DURATION_EVENT
STATE
PROCESS
UNDATED_CONTEXT
RELATIONSHIP
SPATIAL_FACT
ATTRIBUTE_FACT
```

Do NOT force all records into one kind.

If the existing schema has different names, preserve the existing schema and document the mapping.

---

# 6. TASK A — AUDIT 06a_normalize_wikidata.ts

Inspect actual current `06a_normalize_wikidata.ts`.

Verify input assumptions against FINAL Wikidata data.

Check:

```text
input directory/path
raw JSON structure
haEntityId field location
QID location
claims structure
qualifiers
references
labels/aliases
time datatypes
coordinate datatypes
entity-object claims
quantity/string/monolingual values
unknown/unsupported datatype handling
```

---

# 7. 06a MUST PRESERVE WIKIDATA PROVENANCE

For each normalized Wikidata fact, preserve enough provenance to reconstruct:

```text
HA entity
QID
property ID
statement/claim identity if available
value
qualifiers
reference/source metadata if available
rank if available
raw source pointer
```

Do NOT flatten away useful source evidence.

---

# 8. 06a DO NOT USE PROPERTY WHITELIST AS AN ADMISSION GATE

There must be no arbitrary rule such as:

```text
only PID X/Y/Z are allowed
everything else discarded
```

A mapping table for known properties is acceptable.

Unknown-but-valid statements should be preservable as generic facts if technically feasible.

Do not discard historical facts merely because a property is not recognized by a hard-coded preferred list.

---

# 9. 06a SAMPLE RUN

Use at least 3 actual collected Wikidata entities:

```text
1. France / Q142 or equivalent modern polity
2. one historical polity/empire
3. one edge-case entity with qualifiers or unusual claim structure
```

For each show:

```text
input file
haEntityId
qid
number of raw claims/statements
number of normalized records
sample normalized records
provenance preserved
parse failures
unsupported values
```

---

# 10. TASK B — AUDIT 06b_normalize_ohm.ts

This is the highest-risk compatibility check because 03c changed substantially.

Inspect actual current `06b_normalize_ohm.ts`.

Verify it reads the FINAL OHM structure including, where present:

```text
haEntityId
queryId
queryStrategy
querySignature
bbox
endpoint
resultCount
OHM raw elements
type
id
version
timestamp
changeset
tags
geometry
nodes
members
bounds
center
```

---

# 11. 06b MUST NOT REQUIRE QID

Hard rule:

```text
OHM record admission MUST NOT depend on Wikidata/QID.
```

Both must work:

```text
QID_NAME_BBOX
NAME_ALIAS_BBOX
```

A valid OHM source record with:

```text
qid = null
```

must still be normalized.

---

# 12. 06b SPATIAL/TEMPORAL PRESERVATION

Preserve OHM-specific historical/spatial evidence.

Where present, keep:

```text
OHM object type/id
version
timestamp
geometry/bounds
historical tags
start_date
end_date
opening_date
closing_date
name variants
boundary/admin tags
wikidata/wikipedia tags
source tags
```

Do NOT interpret these yet as final HA interval truth.

That belongs to later temporal alignment.

---

# 13. 06b ZERO-RESULT HANDLING

For:

```text
COMPLETE_NO_DATA
```

do not fabricate historical facts.

Represent source coverage/result metadata appropriately, or produce zero normalized facts while preserving the collection outcome according to the existing architecture.

Required distinction:

```text
valid query + zero result
≠
failed source
```

---

# 14. 06b SAMPLE RUN

Use at least 4 actual OHM cases:

```text
1. QID_NAME_BBOX with data
2. another QID_NAME_BBOX with data
3. NAME_ALIAS_BBOX with COMPLETE_NO_DATA
4. another non-QID NAME_ALIAS_BBOX case
```

For each show:

```text
haEntityId
qid
queryStrategy
querySignature
bbox
resultCount
normalized record count
sample normalized record
provenance
```

---

# 15. TASK C — AUDIT 06c_extract_wikipedia_facts.ts

Inspect actual current `06c_extract_wikipedia_facts.ts`.

Verify compatibility with FINAL 03a Wikipedia outputs and 04/05 structured identity.

Check:

```text
haEntityId
Wikipedia title
collectorVersion
article/section structure
paragraph structure
links if used
revision metadata
source URL/title metadata
quality flags
WIKIPEDIA_QUALITY_EXCEPTION handling
```

---

# 16. 06c FULL-CORPUS PRINCIPLE

Wikipedia extraction must not reduce the article to:

```text
top-k facts
fixed number of sentences
fixed word count
"important facts only"
```

The historical corpus is intended for later temporal slicing.

Preserve all useful historical content.

Partition/chunk if needed.

Do not silently discard content due to output-size convenience.

---

# 17. 06c YEARLESS CONTEXT

Do not discard paragraphs solely because they contain no explicit year.

Potentially useful material includes:

```text
long-duration institutional descriptions
political structures
social/economic context
religious/cultural conditions
relationships
ongoing processes
background context
```

Temporal normalization happens later in 07.

---

# 18. 06c QUALITY EXCEPTION POLICY

Current Wikipedia collection operational policy includes:

```text
WIKIPEDIA_VALID records
WIKIPEDIA_QUALITY_EXCEPTION records
NO/UNRESOLVED Wikipedia
```

Verify 06c behavior.

Required:

```text
quality exception does not silently become trusted-normal
quality exception does not automatically disappear
```

Preserve an explicit quality/provenance marker so downstream stages can decide how to use it.

No need to recollect Wikipedia.

---

# 19. 06c SAMPLE RUN

Use at least 4 real Wikipedia entities:

```text
1. normal modern polity
2. historical polity/empire
3. article with long historical sections
4. one WIKIPEDIA_QUALITY_EXCEPTION if available
```

For each show:

```text
haEntityId
title
input section/paragraph counts
extracted record/fact count
record kinds
time expressions preserved
yearless context preserved
source evidence preserved
quality flag preserved
```

---

# 20. SOURCE UNION PRINCIPLE

Stage 06 must remain compatible with:

```text
Wikipedia ∪ Wikidata ∪ HA KG ∪ OHM
```

This is a UNION.

Do NOT introduce:

```text
second-source requirement
source intersection requirement
QID admission gate
Wikipedia admission gate
OHM admission gate
```

A source-only fact may survive.

---

# 21. HA ENTITY ID

Use:

```text
haEntityId
```

as the authoritative internal entity identity where already resolved.

Preserve source-native identities separately:

```text
Wikipedia title
Wikidata QID
OHM query/object identity
```

Do not replace HA identity with external identity.

---

# 22. TEMPORAL NORMALIZATION BOUNDARY

Stage 06 may extract/preserve source time expressions.

Stage 06 must NOT finalize:

```text
EXACT
APPROXIMATE
INFERRED_FROM_SECTION
INFERRED_FROM_CONTEXT
UNKNOWN
```

unless the current existing schema already assigns provisional source-level precision.

Final temporal normalization belongs to:

```text
07_normalize_temporal.ts
```

Do not move 07 logic into 06.

---

# 23. NO HA INTERVAL SLICING IN 06

Do NOT slice normalized facts to:

```text
HA SpatialState intervals
time-bar years
polygon years
adjacent K2 change pairs
```

That belongs later.

Stage 06 creates entity-level historical records.

---

# 24. COMPATIBILITY MATRIX — REQUIRED

Create a matrix:

```text
Script
Current Input Expected
Actual Final Upstream Input
Compatible?
Mismatch
Repair
Sample Result
```

Rows:

```text
06a Wikidata
06b OHM
06c Wikipedia
```

No generic statements.

Use actual files and actual field names.

---

# 25. MINIMAL REPAIR RULE

If schema mismatch is found:

```text
patch the smallest interface layer possible
```

Prefer:

```text
adapter
field lookup compatibility
schema parser update
path update
```

over rewriting the normalization algorithm.

Do not make speculative enhancements.

---

# 26. REAL SAMPLE INPUTS ONLY

Primary proof must use actual collected current data.

Synthetic fixtures may supplement tests but cannot replace real sample execution.

Minimum real sample counts:

```text
Wikidata:   3
OHM:        4
Wikipedia:  4
----------------
Total:     11
```

---

# 27. SAMPLE OUTPUT LOCATION

Write sample outputs to a QA/test location.

Do NOT mix sample outputs with the future full production normalization output.

Suggested:

```text
reports/pipeline-script/06-sample-output/
```

or repository-equivalent QA directory.

---

# 28. VALIDATION CHECKS

For every sample ensure:

```text
haEntityId preserved
sourceType correct
source-native identity preserved
source provenance preserved
no invented fact
no cross-source merge in stage 06
no interval slicing
no Observation/Change/Cause/Driver generation
```

---

# 29. TESTS

Required targeted tests should include, where applicable:

```text
06a:
- QID preserved
- claim/qualifier provenance preserved
- time value parsing
- entity-valued claim
- unknown property does not crash/disappear silently

06b:
- QID OHM record
- non-QID OHM record
- bbox/querySignature preserved
- zero-result handling
- geometry/tag preservation

06c:
- structured haEntityId/title
- multi-section article
- yearless context preservation
- source evidence preservation
- quality exception marker preservation
```

Then run all existing repository tests.

Report separately:

```text
06 targeted tests: X/X PASS
all repository tests: Y/Y PASS
```

---

# 30. DO NOT RUN FULL NORMALIZATION

Hard prohibition in this WO:

```text
NO full 06a run
NO full 06b run
NO full 06c run
```

This work order ends after:

```text
compatibility audit
minimal repair
real sample verification
READY decision
```

---

# 31. REQUIRED OUTPUT FILES

Create:

```text
reports/pipeline-script/
WO-SCRIPT-14-06abc-compatibility-audit-minimal-repair-sample-normalization.md

reports/pipeline-script/
06-compatibility-matrix.json

reports/pipeline-script/
06a-wikidata-sample-results.json

reports/pipeline-script/
06b-ohm-sample-results.json

reports/pipeline-script/
06c-wikipedia-sample-results.json
```

If code changes occur, report exact changed files.

---

# 32. REQUIRED REPORT STRUCTURE

Final report:

```text
1. Existing 06 architecture summary
2. Final upstream schemas actually inspected
3. 06a compatibility audit
4. 06a repairs if any
5. 06a real sample results
6. 06b compatibility audit
7. 06b repairs if any
8. 06b real sample results
9. 06c compatibility audit
10. 06c repairs if any
11. 06c real sample results
12. Source-union checks
13. Stage-boundary checks
14. Targeted tests
15. All repository tests
16. Full 06 batch executed = NO
17. 07+ executed = NO
18. FINAL READINESS
```

---

# 33. PASS CONDITIONS — 06a

Required:

```text
reads FINAL Wikidata format
haEntityId preserved
QID preserved
claims/statements normalized
qualifiers/provenance preserved
unsupported claim forms handled safely
3 real samples PASS
```

Then:

```text
06a STATUS: READY
```

---

# 34. PASS CONDITIONS — 06b

Required:

```text
reads FINAL OHM format
reads current active cache/query metadata
QID not required
NAME_ALIAS_BBOX supported
querySignature/bbox/source identity preserved
valid zero-result handled correctly
4 real samples PASS
```

Then:

```text
06b STATUS: READY
```

---

# 35. PASS CONDITIONS — 06c

Required:

```text
reads FINAL Wikipedia format
haEntityId/title preserved
full historical content not top-k truncated
yearless context can survive
source evidence preserved
quality-exception marker preserved
4 real samples PASS
```

Then:

```text
06c STATUS: READY
```

---

# 36. FINAL SUCCESS STATE

If all pass, print EXACTLY:

```text
WO-SCRIPT-14 STATUS: PASS
06a WIKIDATA NORMALIZER: READY
06b OHM NORMALIZER: READY
06c WIKIPEDIA FACT EXTRACTOR: READY
REAL SAMPLE NORMALIZATION: 11 / 11 PASS
FULL 06 NORMALIZATION EXECUTED: NO
07+ PIPELINE EXECUTED: NO
READY_FOR_FULL_06_NORMALIZATION: YES
```

Then STOP.

The next operational action is the full 06a/06b/06c normalization run.

---

# 37. FAIL CONDITIONS

Fail only for concrete incompatibility such as:

```text
latest source file cannot be parsed
haEntityId lost
source-native identity lost
06b requires QID
06b cannot read current OHM cache format
06c silently discards large portions of article
quality exception status lost
source provenance lost
stage 06 performs downstream reasoning/slicing
```

Then report only:

```text
exact blocker
exact file
exact minimal repair
```

Do not redesign the pipeline.

---

# 38. STRICT AGENT CONSTRAINTS

```text
ONE coding agent
ONE writer
NO subagents
NO recursive spawning
NO parallel writers
NO architecture redesign
NO 03a/03b/03c recollection
NO 04/05 redesign
NO full 06 batch
NO 07–21 execution
NO Cesium changes
NO DB migration
```

If 06c's CURRENT IMPLEMENTATION legitimately uses an external model/API for extraction:

```text
do not replace that design in this WO
do not run bulk extraction
use only the minimum real sample execution needed for compatibility QA
report external calls explicitly
```

---

# 39. OMP EXECUTION PROMPT

Audit the EXISTING 06a/06b/06c scripts against the FINAL upstream data.

Do not rewrite them from scratch.

Process:

```text
1. inspect actual 06a/06b/06c code
2. inspect actual latest Wikipedia/Wikidata/OHM files
3. build compatibility matrix
4. patch only proven schema/interface mismatches
5. run real samples:
   Wikidata 3
   OHM 4
   Wikipedia 4
6. run targeted tests
7. run repository tests
8. stop
```

Hard requirements:

```text
HA haEntityId remains authoritative
source identities preserved
source provenance preserved
OHM does not require QID
source union remains UNION, not intersection
no top-k fact admission gate
no HA interval slicing
no Observation/Change/Cause/Driver
no full 06 run
no 07+
```

Successful completion requires:

```text
WO-SCRIPT-14 STATUS: PASS
06a WIKIDATA NORMALIZER: READY
06b OHM NORMALIZER: READY
06c WIKIPEDIA FACT EXTRACTOR: READY
REAL SAMPLE NORMALIZATION: 11 / 11 PASS
FULL 06 NORMALIZATION EXECUTED: NO
07+ PIPELINE EXECUTED: NO
READY_FOR_FULL_06_NORMALIZATION: YES
```

**AUDIT THE EXISTING 06 SCRIPTS, PATCH ONLY REAL INTERFACE GAPS, PROVE THEM ON REAL CURRENT DATA, THEN STOP.**
