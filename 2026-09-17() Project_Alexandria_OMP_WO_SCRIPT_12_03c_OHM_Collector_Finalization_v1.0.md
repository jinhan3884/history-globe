# Project Alexandria / History Atlas
## OMP WO-SCRIPT-12 — 03c OHM COLLECTOR FINALIZATION FOR LAPTOP BATCH EXECUTION

**Priority:** HIGH  
**Type:** Script audit / repair / readiness only  
**Target:** `03c_collect_ohm.ts`  
**Execution model:** OMP writes/tests the script; the HUMAN runs the real OHM batch later on the laptop.  
**Do NOT run the full live OHM batch in this WO.**  
**Do NOT use LLM/OpenRouter.**

---

# 0. PURPOSE

03b Wikidata collection is complete:

```text
Registry accounted:          3,004 / 3,004
Wikidata-bearing entities:   1,326
No trusted QID:              1,678
FAILED:                          0
03b FINAL STATUS: CLOSED
```

The next source-collection step is:

```text
03c_collect_ohm.ts
```

OHM = OpenHistoricalMap.

OHM is an independent source in the History Atlas source union:

```text
Wikipedia
∪ Wikidata
∪ History Atlas KG
∪ OHM
```

Important:

```text
OHM is NOT an admission gate.
No OHM result is a legitimate source outcome.
OHM-only historical facts must survive downstream.
```

This WO prepares 03c only.

The full live batch will be run manually on the user's laptop.

---

# 1. CRITICAL KNOWN DEFECT FROM PRIOR AUDIT

The earlier pipeline audit found:

```text
03c collector logic exists
QID/name/bbox/time logic exists
BUT default endpoint points to general OSM Overpass
NOT OpenHistoricalMap
OHM_API constant/config exists but is unused
retry/delay behavior is incomplete or absent
```

This is the main defect to repair.

03c must never silently collect modern/general OSM data while labeling it as OHM.

---

# 2. STRICT SCOPE

Primary file:

```text
scripts/history-pipeline/03c_collect_ohm.ts
```

Allowed supporting files ONLY if needed:

```text
03c-specific helper
03c-specific types
03c-specific tests
03c-specific checkpoint schema
03c-specific manifest/schema
package.json script entry
```

Do NOT modify:

```text
03a_collect_wikipedia.ts
03b_collect_wikidata.ts
04_store_raw_sources.ts
05_resolve_entities.ts
06–21
Cesium
KG/K2/K3/K4/K5
database architecture
polygon geometry
```

---

# 3. FIRST STEP — AUDIT EXISTING 03c

Do NOT rewrite blindly.

Inspect and report the current implementation:

```text
runtime entry path
exports
CLI arguments
registry input
spatial-state input
entity mapping input
current endpoint(s)
OHM_API usage
Overpass query builder
name/QID matching logic
bbox logic
time logic
cache path
checkpoint path
retry logic
backoff logic
request pacing
resume behavior
output schema
```

If a working behavior is already correct:

```text
KEEP IT
```

Patch only what is required.

---

# 4. OHM SOURCE AUTHENTICITY — HARD REQUIREMENT

03c output may be labeled `source = OHM` only when it was retrieved from a verified OpenHistoricalMap endpoint or a verified OHM bulk/source interface.

General OpenStreetMap endpoints are NOT acceptable as an OHM source.

Forbidden silent default:

```text
https://overpass-api.de/...
```

or any general OSM Overpass endpoint presented as OHM.

Required:

```text
verified OHM endpoint
OR
explicit environment/config value for verified OHM endpoint
```

The report must state exactly:

```text
endpoint used
how it was verified as OHM
configuration/env variable name
fallback behavior
```

---

# 5. NO SILENT OSM FALLBACK

If OHM endpoint configuration is missing or unavailable:

```text
FAIL clearly
```

Do NOT silently fall back to normal OSM.

Allowed behavior:

```text
OHM endpoint unavailable
→ status FAILED / SOURCE_UNAVAILABLE
→ preserve checkpoint
→ operator retries later
```

Not allowed:

```text
OHM endpoint unavailable
→ use OSM instead
→ mark result as OHM
```

---

# 6. CONFIGURABLE ENDPOINT

Prefer explicit configuration such as:

```text
OHM_OVERPASS_URL
```

or the repository's existing equivalent.

Rules:

```text
1. repository/config default must be a verified OHM endpoint
2. CLI/env override allowed
3. selected endpoint printed at startup
4. selected endpoint stored in output metadata
5. endpoint identity included in cache-validity contract
```

Do NOT invent multiple hidden fallbacks.

---

# 7. COLLECTION SEMANTICS

03c is a RAW SOURCE COLLECTION step.

It should collect OHM source records broadly enough for later processing.

Do NOT perform:

```text
historical narrative selection
Observation/Change/Cause/Driver reasoning
top-k fact selection
importance filtering
PID filtering
K2 Change gating
```

OHM records are raw spatial-historical evidence.

Later steps perform normalization and temporal slicing.

---

# 8. AUTHORITATIVE INTERNAL KEY

The History Atlas entity remains authoritative.

Every ledger/output record must preserve:

```text
haEntityId
registryName
```

External OHM/OSM-style object IDs are source references only.

Do NOT replace HA entity identity with an OHM object identity.

---

# 9. FULL 3,004-ENTITY LEDGER

`--registry` mode must account for all:

```text
3,004 HA registry entities
```

Every entity gets one final collection status even if OHM returns no result.

Required final statuses:

```text
COMPLETE_WITH_DATA
COMPLETE_NO_DATA
AMBIGUOUS_QUERY
FAILED
SKIPPED_CACHE_VALID
```

Optional internal state:

```text
RETRY_PENDING
```

but it must not remain after final batch completion.

Important:

```text
COMPLETE_NO_DATA ≠ FAILED
```

OHM may legitimately have no record for many entities.

---

# 10. QUERY INPUTS

Use existing deterministic project evidence where available:

```text
HA entity ID
registry name
known aliases
QID if available
HA spatial-state geometry/bbox
HA observed time interval
```

Do NOT require QID.

OHM-only entities must remain possible.

---

# 11. QUERY STRATEGY — ENTITY + SPATIAL/TEMPORAL CONTEXT

Do not search only by entity name.

Construct queries using the strongest available combination:

```text
name / known alias
+
spatial envelope/bbox from HA
+
temporal context where supported
+
QID/source tag where available
```

The exact query syntax must follow the verified OHM API/interface.

Do not invent unsupported query operators.

---

# 12. COLLECT ONCE, REUSE LATER

Do NOT issue one OHM query per UI year.

Preferred architecture:

```text
Entity
→ collect relevant OHM source corpus once
→ store raw results
→ normalize once
→ temporal slicing happens later
```

If an entity has a very long HA interval or large spatial footprint, deterministic chunking is allowed for API practicality.

Chunking must be:

```text
bounded
resumable
lossless
deduplicated on merge
```

Do not drop records merely to keep requests small.

---

# 13. LARGE QUERY / CHUNK POLICY

If the OHM endpoint has practical request limits:

```text
split query by deterministic spatial or temporal chunks
```

Examples of acceptable strategy:

```text
bbox tiles
or
time-window chunks
```

ONLY if required by the actual interface.

Each chunk must preserve:

```text
chunkId
entityId
query parameters
request time
result count
```

Merged entity output must deduplicate identical OHM object/version records without dropping distinct historical versions.

---

# 14. RAW SOURCE PRESERVATION

For every returned OHM object/version, preserve all source fields needed later.

At minimum, where present:

```text
object type
object ID
version
timestamp
changeset
user/uid if present
tags
geometry/nodes/members
bounds/center
historical start/end tags
name tags
source tags
wikidata/wikipedia tags
raw source payload
```

Do NOT flatten away version or temporal information.

---

# 15. TEMPORAL DATA PRESERVATION

OHM historical records may express time using several source fields/tags.

At collection time:

```text
preserve raw values exactly
```

Do NOT decide historical interpretation yet.

Later:

```text
06b_normalize_ohm.ts
07_normalize_temporal.ts
```

will normalize them.

---

# 16. PROVENANCE

Every stored result must include collection provenance:

```text
schemaVersion
collectorVersion
haEntityId
registryName
source = OHM
endpoint
query
queryStrategy
fetchedAt
response metadata
```

For each raw object preserve enough identity to trace back to OHM.

---

# 17. OUTPUT ORGANIZATION

Use a deterministic per-entity raw/cache structure.

Follow existing repository conventions if already defined.

Example:

```text
data/sources/ohm/<HA_ENTITY_ID_SAFE>.json
```

or existing equivalent.

Do NOT invent a conflicting storage layout if one already exists.

---

# 18. CACHE VALIDITY CONTRACT

Cache validity must include at least:

```text
schemaVersion
collectorVersion
haEntityId
source = OHM
endpoint identity
query strategy version
readable JSON
collection-complete marker
```

If any changes:

```text
cache becomes stale
```

Valid current cache:

```text
SKIPPED_CACHE_VALID
```

Invalid/stale cache:

```text
recollect automatically
```

No blanket cache deletion.

---

# 19. CHECKPOINT / RESUME

The laptop batch may run for a long time.

After every entity or query chunk, checkpoint safely.

Required fields:

```text
haEntityId
registryName
status
attemptCount
lastAttemptAt
chunkProgress if applicable
outputPath
resultCount
errorCode
errorMessage
```

If interrupted:

```text
rerun same command
→ valid completed entries skipped
→ partial/incomplete entries resumed/retried
```

No full restart requirement.

---

# 20. RETRY / BACKOFF

Implement real bounded retry behavior.

Retry transient conditions:

```text
HTTP 429
HTTP 5xx
timeout
connection reset
temporary network failure
```

Honor:

```text
Retry-After
```

when provided.

Do NOT retry indefinitely.

Permanent query errors must become explicit:

```text
FAILED
```

with preserved error details.

---

# 21. REQUEST PACING

Provide configurable pacing, e.g.:

```text
--request-delay <ms>
```

or existing equivalent.

Use a conservative default appropriate for OHM.

Do not hammer the service.

---

# 22. TIMEOUT

Provide an explicit configurable request timeout.

Example semantics:

```text
--timeout-ms <n>
```

Large OHM/Overpass queries can run long.

Timeout failure must be:

```text
retryable according to bounded policy
```

---

# 23. SUBSET / LAPTOP CONTROLS

Implement or verify:

```text
--limit <n>
--offset <n>
--manifest <path>
--retry-failed
--dry-run
```

Equivalent existing names are acceptable if documented.

Required use cases:

```text
single entity
10-entity smoke
full 3,004 dry-run
full batch
resume
FAILED-only retry
manifest subset
```

---

# 24. DRY-RUN

`--dry-run` must make ZERO network calls.

It should report:

```text
registry total
entities with spatial context
entities with temporal context
entities with QID
entities queryable
valid cache
stale cache
planned requests
planned chunks
selected OHM endpoint
```

For full registry:

```text
denominator = 3,004
```

---

# 25. QUERY PREVIEW

Add a safe preview option or dry-run detail for at least one entity.

It must show:

```text
HA entity
selected bbox
selected interval
name/QID evidence
generated OHM query
endpoint
```

without executing the query.

This is critical before the user runs a full batch.

---

# 26. LIVE SMOKE TEST POLICY

OMP may perform at most a VERY SMALL live smoke test if necessary:

```text
1 entity
or
at most 3 entities
```

Only after endpoint authenticity is verified.

Do NOT run:

```text
3,004 live batch
large-scale live scrape
```

If no live test is necessary, mock/fixture testing is preferred.

---

# 27. RESULT CLASSIFICATION

Per entity:

```text
if current valid cache:
    SKIPPED_CACHE_VALID

elif query cannot be safely constructed because identity/spatial evidence conflicts:
    AMBIGUOUS_QUERY

elif OHM request succeeds and returns one or more records:
    COMPLETE_WITH_DATA

elif OHM request succeeds and returns zero records:
    COMPLETE_NO_DATA

else after bounded retries:
    FAILED
```

Do NOT convert zero results to failure.

---

# 28. ENTITY RESULT COUNT ≠ QUALITY SCORE

Do not interpret:

```text
many OHM records = good entity
few OHM records = poor entity
zero OHM records = invalid entity
```

03c only records source availability.

---

# 29. DUPLICATE HANDLING

When multiple queries/chunks return the same OHM object/version:

```text
deduplicate exact source duplicates
```

But preserve:

```text
different versions
different time states
different geometries
different tags
```

Do not collapse historical versions into one modern record.

---

# 30. NO MODERN OSM CONTAMINATION

Add a test/guard proving that:

```text
configured endpoint is not the known generic OSM Overpass default
```

unless explicitly running a non-OHM diagnostic mode.

There must be no path where production 03c silently writes generic OSM data into:

```text
data/sources/ohm/
```

---

# 31. MACHINE-READABLE SUMMARY

The runtime batch should eventually write:

```text
reports/pipeline-script/
03c-ohm-batch-summary.json
```

Required fields:

```text
totalRegistryEntities
completeWithData
completeNoData
ambiguousQuery
failed
skippedCacheValid
apiRequestsAttempted
cacheHits
chunksAttempted
rawObjectsCollected
elapsedSeconds
endpoint
collectorVersion
```

Hard reconciliation:

```text
completeWithData
+ completeNoData
+ ambiguousQuery
+ failed
+ skippedCacheValid
= 3004
```

for full registry mode.

---

# 32. PROGRESS OUTPUT

During laptop batch:

```text
[125/3004] France — COMPLETE_WITH_DATA (N objects)
[126/3004] Example — COMPLETE_NO_DATA
[127/3004] Example — SKIPPED_CACHE_VALID
```

Periodic counts:

```text
complete_with_data
complete_no_data
ambiguous_query
failed
skipped_cache_valid
processed
remaining
requests
elapsed
```

---

# 33. TESTS REQUIRED

Add/verify tests for:

```text
verified OHM endpoint selected
generic OSM endpoint not used as production default
missing OHM endpoint → explicit failure, no silent OSM fallback
3,004-wide ledger behavior
valid cache → SKIPPED_CACHE_VALID
stale endpoint/query-version cache → recollect
successful non-empty response → COMPLETE_WITH_DATA
successful zero response → COMPLETE_NO_DATA
ambiguous/conflicting query evidence → AMBIGUOUS_QUERY
429 → Retry-After / retry
5xx → retry
timeout → bounded retry
permanent error → FAILED
chunk merge deduplicates exact duplicates only
historical versions preserved
--limit
--offset
--manifest
--retry-failed
--dry-run makes no network calls
resume from checkpoint
summary reconciliation
```

All existing repository tests must remain green.

---

# 34. NO LLM

03c requires:

```text
LLM calls = 0
OpenRouter calls = 0
```

This is deterministic source collection.

---

# 35. LAPTOP COMMANDS — MANDATORY OUTPUT

Final report must provide exact repository-valid commands for:

```text
A. one-entity query preview/dry-run
B. one-entity live smoke
C. first-10 dry-run
D. first-10 live smoke
E. full 3,004 dry-run
F. full live batch
G. resume interrupted batch
H. retry FAILED only
I. manifest subset
```

Do not invent unsupported flags.

---

# 36. REQUIRED REPORT

Create:

```text
reports/pipeline-script/
WO-SCRIPT-12-03c-ohm-collector-finalization.md
```

Required sections:

```text
1. Existing 03c audit
2. Files changed
3. OHM endpoint verification
4. OSM-contamination guard
5. Query strategy
6. Raw output schema/provenance
7. 3,004 ledger/status model
8. Cache validity
9. Checkpoint/resume
10. Retry/backoff/timeout/pacing
11. Chunking/deduplication if used
12. CLI controls
13. Dry-run/query preview
14. Tests
15. Exact laptop commands
16. Live full batch executed = NO
17. LLM/OpenRouter calls = 0
18. FINAL READINESS DECISION
```

---

# 37. SUCCESS CONDITIONS

This WO succeeds only if:

```text
production endpoint is verified OHM
generic OSM is not silently used
full registry denominator = 3004
COMPLETE_WITH_DATA supported
COMPLETE_NO_DATA supported
AMBIGUOUS_QUERY supported
FAILED supported
SKIPPED_CACHE_VALID supported
raw OHM temporal/version data preserved
cache validation includes endpoint/query strategy
checkpoint/resume works
retry/backoff works
Retry-After works
request pacing works
timeout works
dry-run has zero network
subset controls work
exact laptop commands documented
all tests pass
full live batch NOT executed
LLM/OpenRouter = 0
```

Then report exactly:

```text
WO-SCRIPT-12 STATUS: PASS
03c SCRIPT STATUS: READY
LIVE OHM FULL BATCH EXECUTED: NO
READY_FOR_LAPTOP_03C_BATCH: YES
```

---

# 38. FAIL CONDITIONS

If production 03c still points to generic OSM,
or OHM endpoint authenticity is not verified,
or zero results are treated as failure,
or resume/cache behavior is unsafe:

```text
WO-SCRIPT-12 STATUS: FAIL
03c SCRIPT STATUS: NOT READY
READY_FOR_LAPTOP_03C_BATCH: NO
```

No PARTIAL PASS.

---

# 39. STRICT AGENT CONSTRAINTS

```text
ONE coding agent
ONE writer
NO subagents
NO recursive spawning
NO parallel writers
NO LLM
NO OpenRouter
NO full live OHM batch
NO 03a changes
NO 03b changes
NO 04–21 changes
NO DB migration
NO Cesium changes
```

---

# 40. OMP EXECUTION PROMPT

Prepare `03c_collect_ohm.ts` for manual laptop batch execution.

This is SCRIPT AUTHORING / READINESS ONLY.

First audit the current 03c. Keep correct code and patch only the gaps.

The most important requirement is source authenticity:

```text
03c = OpenHistoricalMap
NOT generic OpenStreetMap
```

The previous audit found that the default endpoint was generic OSM Overpass and the OHM-specific configuration was not actually used.

Fix that.

Use a verified OHM endpoint/configuration, print/store the endpoint identity, and NEVER silently fall back to general OSM.

The full registry ledger must account for all 3,004 HA entities.

Use final statuses:

```text
COMPLETE_WITH_DATA
COMPLETE_NO_DATA
AMBIGUOUS_QUERY
FAILED
SKIPPED_CACHE_VALID
```

Preserve raw OHM historical/version/temporal information.

Do not perform narrative filtering or downstream reasoning.

Implement/verify:

```text
cache validity
checkpoint/resume
bounded retry/backoff
Retry-After
request timeout
request pacing
--limit
--offset
--manifest
--retry-failed
--dry-run
query preview
```

Provide exact tested laptop commands for:

```text
one entity preview
one entity live smoke
10 dry-run
10 live
full dry-run
full batch
resume
FAILED-only retry
manifest subset
```

Do not run the full live OHM batch.

Do not modify 03a, 03b, or 04–21.

Do not use LLM/OpenRouter.

Successful completion requires exactly:

```text
WO-SCRIPT-12 STATUS: PASS
03c SCRIPT STATUS: READY
LIVE OHM FULL BATCH EXECUTED: NO
READY_FOR_LAPTOP_03C_BATCH: YES
```

**MAKE 03c A REAL OHM COLLECTOR, NOT AN OSM COLLECTOR WITH AN OHM NAME. PREPARE IT FOR SAFE LAPTOP EXECUTION, THEN STOP.**
