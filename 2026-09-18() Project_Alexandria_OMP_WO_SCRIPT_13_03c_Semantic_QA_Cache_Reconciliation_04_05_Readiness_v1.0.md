# Project Alexandria / History Atlas
## OMP WO-SCRIPT-13 — 03c SEMANTIC QA + CACHE RECONCILIATION + 04/05 READINESS CHECK

**Priority:** HIGH  
**Type:** Post-batch QA + downstream readiness audit  
**Primary targets:** 03c OHM outputs, 04 Raw Source Store, 05 Entity Resolution  
**Execution model:** Audit and minimal repair only.  
**Do NOT rerun the 3,004-entity OHM batch.**  
**Do NOT start 06a/06b/06c normalization in this WO.**  
**Do NOT use LLM/OpenRouter.**

---

# 0. CURRENT VERIFIED STATE

03c full OHM batch report states:

```text
Total Registry Entities   3,004
COMPLETE_WITH_DATA        1,326
COMPLETE_NO_DATA          1,678
AMBIGUOUS_QUERY               0
FAILED                        0
SKIPPED_CACHE_VALID            0
API Calls Attempted        3,004
Cache Files               2,979
```

Query routing:

```text
QID_NAME_BBOX            1,326 → COMPLETE_WITH_DATA
NAME_ALIAS_BBOX          1,678 → COMPLETE_NO_DATA
```

Reconciliation:

```text
1,326 + 1,678 = 3,004
```

This is operationally successful, but two items require verification before 03c is fully closed:

```text
A. 100% of QID-bearing entities returned data
B. 100% of non-QID entities returned zero data
```

and:

```text
3,004 processed entities
vs
2,979 OHM cache files
= difference of 25
```

This WO verifies those facts and checks whether 04 and 05 are ready for the next pipeline stage.

---

# 1. STRICT SCOPE

Audit:

```text
03c OHM cache/output
03c checkpoint
03c batch summary
04_store_raw_sources.ts
05_resolve_entities.ts
```

Allowed minimal repairs only if a concrete defect is found.

Do NOT modify:

```text
03a
03b
06–21
Cesium
KG/K2/K3/K4/K5
DB architecture
polygon source data
```

---

# 2. NO FULL 03c RERUN

Forbidden:

```text
full 3,004 OHM rerun
bulk recollect
blanket cache deletion
checkpoint deletion
```

Allowed:

```text
local file inspection
targeted single-entity verification if absolutely necessary
small deterministic diagnostics
```

Default is NO network.

---

# 3. 10-SAMPLE SEMANTIC QA

Inspect ACTUAL stored OHM cache/output files.

Select:

```text
5 QID-bearing entities from COMPLETE_WITH_DATA
5 non-QID entities from COMPLETE_NO_DATA
```

Do not rely on report summaries alone.

Use deterministic selection and document the selected entities.

---

# 4. QID-BEARING SAMPLE — 5 ENTITIES

Choose a mix:

```text
1. France or another major modern polity
2. one historical empire/kingdom
3. one dynasty/state
4. one medium/small polity
5. one unusual or edge-case entity
```

For each inspect:

```text
haEntityId
registryName
qid
queryStrategy
bbox
querySignature
OHM endpoint
raw returned element count
first few returned OHM object IDs/types
tags
wikidata tag if present
name tag if present
geometry/bounds presence
source provenance
```

Most important:

```text
Does the returned OHM object actually correspond to the intended HA entity?
```

Classify:

```text
SEMANTIC_MATCH
SEMANTIC_PARTIAL
SEMANTIC_MISMATCH
INSUFFICIENT_EVIDENCE
```

No narrative judgment; just source/query identity QA.

---

# 5. NON-QID SAMPLE — 5 ENTITIES

Choose 5 actual non-QID entities from COMPLETE_NO_DATA.

For each inspect the actual stored response/cache:

```text
haEntityId
registryName
qid = null
queryStrategy = NAME_ALIAS_BBOX
bbox
querySignature
HTTP/request success marker
raw element count
stored raw response
```

Verify:

```text
elements = []
```

or equivalent true zero-result source response.

Distinguish:

```text
VALID_ZERO_RESULT
from
EMPTY_BECAUSE_PARSE_FAILED
EMPTY_BECAUSE_RESPONSE_MISSING
EMPTY_BECAUSE_QUERY_NOT_EXECUTED
```

All 5 should be explicit.

---

# 6. QID 100% HIT PATTERN — ROOT CHECK

Because all 1,326 QID-bearing entities reportedly returned OHM data, verify whether the query logic may be structurally guaranteed to match any OHM object carrying the Wikidata QID.

Determine:

```text
Is the query:
  nwr["wikidata"="<QID>"](...bbox...)
?
```

If yes, explain whether 100% hit rate is plausible from actual stored output.

Check the 5 samples for:

```text
returned object wikidata tag == requested QID
```

If not, investigate why COMPLETE_WITH_DATA was assigned.

---

# 7. NON-QID 100% ZERO PATTERN — ROOT CHECK

Because all 1,678 non-QID entities reportedly returned zero results, inspect whether:

```text
name regex
bbox
character escaping
Unicode normalization
alias handling
```

could be too restrictive.

For the 5 samples verify the generated query exactly.

If the query is syntactically valid and the live/cache response truly contains zero elements:

```text
VALID_ZERO_RESULT
```

Do NOT treat zero-result as a defect by itself.

---

# 8. CACHE COUNT RECONCILIATION — 3,004 VS 2,979

Explain the exact difference:

```text
3,004 processed
2,979 cache files
difference = 25
```

Build a deterministic reconciliation.

Possible causes to test:

```text
A. multiple HA entities share one cache key/query
B. multiple HA entities share one QID
C. cache file naming collisions
D. no-data entities do not write cache
E. overwritten duplicate filenames
F. checkpoint-only rows
G. invalid/missing files
H. other
```

Do not speculate in final report.

Find the actual cause(s).

---

# 9. REQUIRED CACHE INVENTORY

Create an inventory with one row per HA entity:

```text
haEntityId
registryName
qid
finalStatus
queryStrategy
querySignature
cachePath
cacheExists
cacheKey
sharedCacheGroup if any
resultCount
```

For all 3,004 entities.

Required assertions:

```text
inventory rows = 3004
duplicate haEntityId = 0
missing haEntityId = 0
```

---

# 10. CACHE FILE ↔ ENTITY MAPPING

For every cache file determine:

```text
which HA entity/entities reference it
```

Report:

```text
unique cache files
single-entity cache files
shared cache files
orphan cache files
entities without physical cache
```

Hard requirement:

```text
all 3,004 entities must be explainable
```

No unexplained 25-count gap.

---

# 11. 03c FINAL CLOSE CONDITIONS

03c may be marked CLOSED if:

```text
10-sample semantic QA shows no systemic misclassification
5 non-QID zero-results are real source zero-results
3,004 vs 2,979 cache difference fully explained
all 3,004 ledger rows trace to a valid final state
FAILED = 0
no missing entity output state
```

A small number of semantic exceptions may be isolated if explicitly documented.

No full rerun required unless a systemic collector bug is proven.

---

# 12. 04 RAW SOURCE STORE AUDIT

Audit:

```text
04_store_raw_sources.ts
```

Do not rewrite blindly.

Verify:

```text
current runtime entry
input source directories
Wikipedia input support
Wikidata input support
OHM input support
raw archive format
checksum behavior
manifest behavior
overwrite behavior
CLI support
batch mode
resume/idempotence
```

Known prior concern:

```text
storeRawSource() did not automatically update manifest
missing import-dir CLI
possible stale manifest risk
```

Check the CURRENT repository, not old assumptions.

---

# 13. 04 REQUIRED READINESS

04 must be able to ingest:

```text
03a Wikipedia raw outputs
03b Wikidata raw outputs
03c OHM raw outputs
```

without losing provenance.

Required source identity:

```text
sourceType
sourceEntityKey
haEntityId if available
source URL/endpoint
fetchedAt
revision/version if available
checksum
raw file path
```

No historical filtering.

---

# 14. 04 MANIFEST CONSISTENCY

Verify that after importing/storing a raw source:

```text
manifest is updated
checksum is recorded
source file is discoverable
```

No state where:

```text
raw file exists
but manifest does not know it exists
```

If that defect still exists, patch minimally.

---

# 15. 04 BATCH IMPORT CONTROL

04 should support a deterministic batch/import mode for already-collected source folders.

Expected concept:

```text
Wikipedia folder
Wikidata folder
OHM folder
→ raw source store
```

If current CLI lacks import-directory support:

```text
add the minimum required CLI
```

Do not redesign storage architecture.

---

# 16. 04 IDEMPOTENCE

Running the same import twice must not silently duplicate source records.

Verify:

```text
same checksum/source identity
→ skip or update deterministically
```

Report actual behavior.

---

# 17. 05 ENTITY RESOLUTION AUDIT

Audit:

```text
05_resolve_entities.ts
```

Verify current behavior for:

```text
CONFIRMED
PROBABLE
AMBIGUOUS
UNMATCHED
WRONG_ENTITY
```

Known prior issue:

```text
WRONG_ENTITY type existed conceptually but was not emitted
temporal-overlap/succession helpers were unused
```

Check current implementation.

---

# 18. 05 READINESS PRINCIPLE

05 must resolve source records to:

```text
HA authoritative entity ID
```

while preserving external identities:

```text
Wikipedia title
Wikidata QID
OHM source object/query identity
```

OHM must NOT require QID.

---

# 19. 05 SOURCE-UNION COMPATIBILITY

Verify 05 can represent:

```text
Wikipedia-only
Wikidata-only
OHM-only
HA-KG-only
multi-source
```

without discarding unmatched source facts.

Important:

```text
No second-source requirement.
No intersection gate.
```

---

# 20. 05 WRONG_ENTITY SUPPORT

If a source mapping is known to be wrong:

```text
WRONG_ENTITY
```

must be representable and emitted.

Do not force it into:

```text
AMBIGUOUS
or
UNMATCHED
```

If current code cannot emit it, patch minimally.

---

# 21. 04/05 DO NOT RUN FULL DOWNSTREAM PIPELINE

This WO may perform:

```text
small fixture tests
small sample import
small sample resolution
dry-run
```

Do NOT execute:

```text
full 06 normalization
full 07 temporal normalization
full 08 timeline
full 09 slicing
full 10+ pipeline
```

---

# 22. TESTS REQUIRED

For 03c QA:

```text
cache inventory reconciles 3004
all cache-gap entities explained
sample outputs readable
sample QID returned objects carry expected identity evidence
sample non-QID zero results are real responses
```

For 04:

```text
Wikipedia raw import
Wikidata raw import
OHM raw import
manifest update
checksum record
idempotent re-import
invalid JSON handling
```

For 05:

```text
CONFIRMED
PROBABLE
AMBIGUOUS
UNMATCHED
WRONG_ENTITY
Wikipedia-only
Wikidata-only
OHM-only
multi-source
```

All existing tests must remain green.

---

# 23. REQUIRED OUTPUT FILES

Create:

```text
reports/pipeline-script/
WO-SCRIPT-13-03c-semantic-qa-cache-reconciliation-04-05-readiness.md

reports/pipeline-script/
03c-semantic-qa-samples.json

reports/pipeline-script/
03c-cache-entity-inventory.json

reports/pipeline-script/
03c-cache-reconciliation-summary.json

reports/pipeline-script/
04-raw-source-store-readiness.json

reports/pipeline-script/
05-entity-resolution-readiness.json
```

---

# 24. REQUIRED REPORT STRUCTURE

The report must include:

```text
1. 03c batch result recap
2. QID-bearing 5-sample QA
3. non-QID 5-sample zero-result QA
4. 100% QID hit-pattern analysis
5. 100% non-QID zero-pattern analysis
6. 3,004 vs 2,979 cache reconciliation
7. 03c final close decision
8. 04 current audit
9. 04 repairs if any
10. 04 readiness decision
11. 05 current audit
12. 05 repairs if any
13. 05 source-union compatibility
14. 05 readiness decision
15. Tests
16. Full 03c rerun = NO
17. 06 pipeline executed = NO
18. LLM/OpenRouter = 0
19. FINAL NEXT-STEP DECISION
```

---

# 25. PASS CONDITIONS — 03c

Required:

```text
10 samples inspected from actual files
no systemic semantic mismatch
5 non-QID zero results confirmed as true source zero-results
cache count gap fully explained
all 3004 entities accounted for
FAILED = 0
```

Then:

```text
03c FINAL STATUS: CLOSED
```

---

# 26. PASS CONDITIONS — 04

Required:

```text
Wikipedia input supported
Wikidata input supported
OHM input supported
manifest consistent
checksum recorded
idempotent import
raw provenance preserved
```

Then:

```text
04 SCRIPT STATUS: READY
```

---

# 27. PASS CONDITIONS — 05

Required:

```text
HA entity remains authoritative
Wikipedia identity supported
Wikidata identity supported
OHM identity supported
CONFIRMED supported
PROBABLE supported
AMBIGUOUS supported
UNMATCHED supported
WRONG_ENTITY supported
source-only records are not discarded
```

Then:

```text
05 SCRIPT STATUS: READY
```

---

# 28. FINAL SUCCESS STATE

Only if 03c, 04, and 05 all pass:

```text
WO-SCRIPT-13 STATUS: PASS
03c FINAL STATUS: CLOSED
04 SCRIPT STATUS: READY
05 SCRIPT STATUS: READY
READY_FOR_SOURCE_NORMALIZATION_06A_06B_06C: YES
```

---

# 29. FAIL CONDITIONS

If any of the following occurs:

```text
QID sample objects do not correspond to intended entities
non-QID zero-result cache is actually missing/failed response
25 cache-file difference unexplained
04 manifest can become stale
04 cannot ingest OHM
05 cannot represent WRONG_ENTITY
05 discards source-only records
```

then report:

```text
WO-SCRIPT-13 STATUS: FAIL
READY_FOR_SOURCE_NORMALIZATION_06A_06B_06C: NO
```

and identify the minimum repair needed.

No full rerun unless a systemic source collector defect is proven.

---

# 30. STRICT AGENT CONSTRAINTS

```text
ONE coding agent
ONE writer
NO subagents
NO recursive spawning
NO parallel writers
NO LLM
NO OpenRouter
NO full OHM rerun
NO 06–21 execution
NO DB migration
NO Cesium changes
```

---

# 31. OMP EXECUTION PROMPT

Perform post-batch QA and downstream readiness audit.

Do NOT rerun the 3,004 OHM batch.

First inspect 10 actual OHM cache outputs:

```text
5 QID-bearing COMPLETE_WITH_DATA
5 non-QID COMPLETE_NO_DATA
```

Verify that:

```text
QID samples actually correspond to the requested entity
non-QID zero-result samples are genuine successful zero-result OHM responses
```

Then reconcile:

```text
3004 processed entities
vs
2979 cache files
```

and explain every one of the 25-count difference.

Create a 3,004-row cache/entity inventory.

After 03c QA, audit:

```text
04_store_raw_sources.ts
05_resolve_entities.ts
```

Patch only proven gaps.

04 must safely ingest Wikipedia + Wikidata + OHM raw sources, update manifest/checksum consistently, and be idempotent.

05 must preserve HA IDs as authoritative, support source-only records, and explicitly support:

```text
CONFIRMED
PROBABLE
AMBIGUOUS
UNMATCHED
WRONG_ENTITY
```

Do NOT start 06 normalization.

Do NOT use LLM/OpenRouter.

Successful completion requires:

```text
WO-SCRIPT-13 STATUS: PASS
03c FINAL STATUS: CLOSED
04 SCRIPT STATUS: READY
05 SCRIPT STATUS: READY
READY_FOR_SOURCE_NORMALIZATION_06A_06B_06C: YES
```

**VERIFY THE ACTUAL OHM DATA, EXPLAIN THE 25-CACHE GAP, THEN MAKE SURE 04/05 CAN CARRY THE SOURCE UNION FORWARD.**
