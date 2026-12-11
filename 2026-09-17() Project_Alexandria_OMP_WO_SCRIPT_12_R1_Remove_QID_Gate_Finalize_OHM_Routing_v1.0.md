# Project Alexandria / History Atlas
## OMP WO-SCRIPT-12-R1 — REMOVE QID GATE & FINALIZE OHM QUERY ROUTING

**Priority:** HIGH  
**Type:** Small corrective repair to WO-SCRIPT-12  
**Target:** `03c_collect_ohm.ts` and minimum 03c-only helpers/tests  
**Execution model:** OMP edits/tests only. The full live OHM batch will be run later on the user's laptop.  
**Do NOT run the full 3,004-entity OHM batch in this WO.**  
**Do NOT modify 03a, 03b, or 04–21.**  
**Do NOT use LLM/OpenRouter.**

---

# 0. WHY THIS R1 EXISTS

WO-SCRIPT-12 correctly fixed the source endpoint to OpenHistoricalMap and added batch infrastructure, but the reported status semantics still create an incorrect QID gate.

Current report behavior:

```text
COMPLETE_WITH_DATA = OHM features found
COMPLETE_NO_DATA = QID query succeeded but no features returned
AMBIGUOUS_QUERY = No QID available for entity
```

This is wrong for Project Alexandria.

OHM is an independent source:

```text
Wikipedia
∪ Wikidata
∪ History Atlas KG
∪ OHM
```

QID is OPTIONAL evidence.

QID must never be required to query OHM.

The current 03b result includes:

```text
3,004 HA entities
1,326 Wikidata-bearing entities
1,678 entities without trusted QID
```

Those 1,678 entities must NOT automatically become `AMBIGUOUS_QUERY` in 03c.

This R1 removes that gate.

---

# 1. NON-NEGOTIABLE SOURCE PRINCIPLE

03c must support OHM collection for an entity even when:

```text
qid = null
```

using available deterministic HA evidence such as:

```text
registryName
known aliases
HA polygon / bbox
HA observed interval
```

Therefore:

```text
NO QID ≠ AMBIGUOUS_QUERY
NO QID ≠ NO OHM QUERY
```

---

# 2. STRICT SCOPE

Primary file:

```text
scripts/history-pipeline/03c_collect_ohm.ts
```

Allowed supporting files only if needed:

```text
03c-specific query helper
03c-specific types
03c-specific tests
03c-specific cache/checkpoint schema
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
polygon source data
```

---

# 3. FIRST STEP — AUDIT ACTUAL QUERY ROUTING

Before changing code, inspect the live runtime path and document:

```text
where --registry enters
how entity query mode is selected
where QID is checked
what happens when QID is absent
which builder is called:
  QID builder
  name builder
  bbox builder
  bbox+time builder
whether alias support exists
whether spatial-state input is actually loaded
whether temporal interval is actually loaded
```

Do not rely on comments or dead helper functions.

Trace the actual execution path.

---

# 4. REMOVE THE QID ADMISSION GATE

Current bad behavior to remove:

```text
if no QID:
    AMBIGUOUS_QUERY
    stop
```

Required behavior:

```text
if trustworthy QID exists:
    use QID as strong identity evidence
else:
    continue with non-QID routing
```

The absence of a QID must not block OHM collection.

---

# 5. FINAL QUERY ROUTING POLICY

Implement deterministic routing in this order.

## Route A — QID-supported query

When QID exists:

```text
QID
+ registry name / aliases
+ HA bbox if available
+ HA temporal interval if supported
```

Use QID as strong disambiguation evidence.

## Route B — Name/Alias + Spatial query

When QID does not exist but spatial context exists:

```text
registryName / known aliases
+ HA bbox
+ HA temporal interval if supported
```

This is the normal fallback.

## Route C — Name/Alias-only query

Use only if OHM interface supports it safely and the entity name is sufficiently specific.

Do NOT run broad unsafe searches for generic names.

## Route D — AMBIGUOUS_QUERY

Use only when a safe query cannot be constructed, for example:

```text
generic/ambiguous entity name
AND
no useful bbox/spatial evidence
AND
no trustworthy QID
AND
no safe alias disambiguation
```

`AMBIGUOUS_QUERY` must describe a real query-construction ambiguity, not missing Wikidata.

---

# 6. QID MUST REMAIN OPTIONAL

Preferred conceptual signature:

```text
buildOhmQuery({
  haEntityId,
  registryName,
  aliases,
  qid?,          // optional
  bbox?,
  interval?
})
```

Do not create a required `qid: string` dependency for batch mode.

---

# 7. USE HA SPATIAL CONTEXT

Verify that the actual batch route can access HA spatial context.

At minimum, support:

```text
bbox from HA spatial state / polygon envelope
```

If multiple spatial states exist:

```text
use a deterministic entity-level collection envelope
OR
use bounded chunking over relevant HA spatial states
```

Do not query per UI year.

Do not discard entities only because their historical geometry changes over time.

---

# 8. USE TEMPORAL CONTEXT WHERE THE OHM INTERFACE ACTUALLY SUPPORTS IT

Do not invent unsupported temporal query syntax.

If OHM Overpass supports relevant date/version/tag filtering:

```text
use it
```

If not:

```text
preserve the HA interval as query metadata
collect the OHM corpus
perform temporal normalization later
```

The important rule:

```text
collection-time temporal metadata preserved
temporal interpretation deferred
```

---

# 9. FIX STATUS SEMANTICS

Final statuses remain:

```text
COMPLETE_WITH_DATA
COMPLETE_NO_DATA
AMBIGUOUS_QUERY
FAILED
SKIPPED_CACHE_VALID
```

But definitions must be corrected.

## COMPLETE_WITH_DATA

```text
A valid OHM query executed successfully
AND
one or more OHM records returned
```

## COMPLETE_NO_DATA

```text
A valid OHM query executed successfully
AND
zero OHM records returned
```

This applies regardless of whether the query used QID or name/alias + bbox/time.

## AMBIGUOUS_QUERY

```text
No sufficiently safe deterministic query could be constructed
```

NOT:

```text
No QID
```

## FAILED

```text
A valid query was constructed
but API/network/processing failed after bounded retries
```

## SKIPPED_CACHE_VALID

```text
Current valid cache reused
```

---

# 10. QUERY STRATEGY METADATA

Every entity output/cache must store:

```text
queryStrategy
```

Allowed examples:

```text
QID_NAME_BBOX_TIME
QID_NAME_BBOX
NAME_ALIAS_BBOX_TIME
NAME_ALIAS_BBOX
NAME_ONLY_SAFE
```

If ambiguous, store the reason.

---

# 11. CACHE VALIDITY MUST INCLUDE QUERY STRATEGY

Cache validity must include:

```text
schemaVersion
collectorVersion
source = OHM
endpoint
queryStrategyVersion
querySignature
haEntityId
readable JSON
collectionComplete = true
```

If routing logic changes:

```text
old cache becomes stale automatically
```

No blanket cache deletion.

---

# 12. QUERY SIGNATURE

Create a deterministic query signature from relevant inputs:

```text
haEntityId
qid if any
normalized registryName
aliases used
bbox
interval
endpoint
queryStrategyVersion
```

Use a stable hash.

Store:

```text
querySignature
```

in cache metadata.

---

# 13. ENDPOINT AUTHENTICITY

Preserve the current OHM-specific endpoint behavior.

Expected host:

```text
overpass-api.openhistoricalmap.org
```

or verified equivalent configured by the project.

Keep the guard that rejects generic OSM endpoints.

Production 03c must not silently use:

```text
overpass-api.de
```

or another generic OSM Overpass instance.

---

# 14. STORE FULL ENDPOINT METADATA

Each output/cache should include:

```text
endpoint
source = OHM
collectorVersion
schemaVersion
queryStrategyVersion
querySignature
```

The final report must show one actual example.

---

# 15. QUERY PREVIEW — REQUIRED

Add or verify a query preview mode.

Preferred:

```text
--preview
```

or equivalent.

Required output for one entity:

```text
haEntityId
registryName
qid or null
aliases used
bbox
interval
queryStrategy
endpoint
generated OHM query
```

NO network call.

---

# 16. DRY-RUN MUST SHOW ROUTING COUNTS

For full `--registry --dry-run`, report:

```text
totalRegistryEntities = 3004

qidSupportedQueryCount
nonQidSpatialQueryCount
nameOnlySafeQueryCount
ambiguousQueryCount

validCacheCount
staleCacheCount
plannedApiRequests
selectedEndpoint
```

This is critical.

The user must be able to see whether the 1,678 non-QID entities are actually being routed into OHM queries.

---

# 17. REQUIRED DRY-RUN ACCEPTANCE CHECK

The full 3,004 dry-run must prove:

```text
nonQidSpatialQueryCount > 0
```

unless the repository truly contains no spatial data for any non-QID entity.

If the result is:

```text
all non-QID → AMBIGUOUS_QUERY
```

this WO FAILS.

---

# 18. ONE-QID AND ONE-NON-QID PREVIEW

Provide preview evidence for:

```text
A. one entity with QID
B. one entity without QID but with usable HA spatial context
```

For B, show that:

```text
qid = null
```

but:

```text
queryStrategy = NAME_ALIAS_BBOX...
```

and a valid OHM query is generated.

This is mandatory.

---

# 19. LIVE SMOKE TEST — MAXIMUM TWO ENTITIES

After query routing is verified, OMP may perform at most:

```text
1 QID entity
1 non-QID entity
```

as live OHM smoke tests.

No more than 2 live entities.

For each live test verify:

```text
endpoint is OHM
HTTP success
response parsed
status is COMPLETE_WITH_DATA or COMPLETE_NO_DATA
raw source metadata stored
```

If live endpoint is temporarily unavailable, report that honestly and do not run a larger test.

---

# 20. TIMEOUT

Implement or verify explicit request timeout:

```text
--timeout-ms <n>
```

or repository-equivalent config.

Timeout must be treated as a bounded retryable failure.

The selected timeout must be documented.

---

# 21. RETRY / BACKOFF

Keep existing behavior if correct.

Must support:

```text
429 → Retry-After
5xx → bounded retry
timeout → bounded retry
network reset → bounded retry
permanent query error → FAILED
```

No infinite retries.

---

# 22. REQUEST PACING

Keep:

```text
--request-delay
```

or equivalent.

Document recommended laptop value.

---

# 23. RAW OHM DATA PRESERVATION

For returned OHM records preserve, where present:

```text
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
start_date / end_date or other historical tags
wikidata / wikipedia tags
raw payload
```

No downstream historical filtering here.

---

# 24. FULL 3,004 LEDGER

Keep the current 3,004-wide batch ledger.

For every entity exactly one final status:

```text
COMPLETE_WITH_DATA
COMPLETE_NO_DATA
AMBIGUOUS_QUERY
FAILED
SKIPPED_CACHE_VALID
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

---

# 25. SUBSET / RESUME CONTROLS

Keep/verify:

```text
--limit
--offset
--manifest
--retry-failed
--dry-run
```

Add/verify:

```text
--preview
--timeout-ms
```

Equivalent names are acceptable if documented.

---

# 26. TESTS — NEW 03c-SPECIFIC TESTS REQUIRED

Do not rely only on the existing 491 tests.

Add targeted 03c tests.

Minimum tests:

```text
1. QID entity routes to QID-supported query
2. no-QID + bbox entity routes to NAME_ALIAS_BBOX query
3. no-QID alone does NOT automatically become AMBIGUOUS_QUERY
4. genuinely unsafe/no-context entity → AMBIGUOUS_QUERY
5. valid query + 0 records → COMPLETE_NO_DATA
6. valid query + records → COMPLETE_WITH_DATA
7. generic OSM endpoint rejected
8. OHM endpoint accepted
9. query strategy/version change invalidates old cache
10. query input change invalidates old cache
11. endpoint change invalidates old cache
12. dry-run performs zero network calls
13. --preview performs zero network calls
14. timeout → bounded retry
15. Retry-After honored
16. full status reconciliation
```

All existing tests must also remain green.

---

# 27. NO FULL LIVE BATCH

Allowed:

```text
typecheck
unit tests
fixture/mock tests
full dry-run
query preview
maximum 2 live OHM smoke entities
```

Forbidden:

```text
3,004 live OHM batch
large-scale scrape
```

The user will run the real batch on the laptop later.

---

# 28. LAPTOP COMMANDS — REQUIRED

Final report must provide exact repository-valid commands for:

```text
A. QID entity preview
B. non-QID entity preview
C. QID entity live smoke
D. non-QID entity live smoke
E. first-10 dry-run
F. first-10 live
G. full 3,004 dry-run
H. full live batch
I. resume interrupted batch
J. retry FAILED only
K. manifest subset
```

Do not invent unsupported flags.

---

# 29. REQUIRED REPORT

Create:

```text
reports/pipeline-script/
WO-SCRIPT-12-R1-remove-qid-gate-finalize-ohm-routing.md
```

Required sections:

```text
1. Actual pre-repair query routing audit
2. Files changed
3. QID gate removal
4. Final query-routing policy
5. QID preview result
6. non-QID preview result
7. Full dry-run routing counts
8. Corrected status semantics
9. Cache validity contract
10. Query signature/version
11. Endpoint verification
12. Timeout/retry/pacing
13. Tests added
14. Existing test status
15. Live smoke results (max 2)
16. Exact laptop commands
17. Full live batch executed = NO
18. LLM/OpenRouter calls = 0
19. FINAL READINESS DECISION
```

---

# 30. SUCCESS CONDITIONS

ALL must be true:

```text
QID is optional
no-QID entity is not automatically AMBIGUOUS_QUERY

at least one non-QID entity can generate:
  name/alias + bbox/time OHM query

COMPLETE_NO_DATA means:
  valid OHM query succeeded with zero results
  regardless of QID presence

AMBIGUOUS_QUERY means:
  safe query cannot be constructed

cache validity includes:
  endpoint
  queryStrategyVersion
  querySignature

OHM endpoint guard remains active

--preview works with zero network
--dry-run works with zero network
--timeout works
retry/backoff works

new 03c-specific tests added
all tests pass

full 3,004 live batch NOT executed
LLM/OpenRouter = 0
```

Then report exactly:

```text
WO-SCRIPT-12-R1 STATUS: PASS
03c SCRIPT STATUS: READY
QID GATE REMOVED: YES
NON-QID OHM ROUTING: ENABLED
LIVE OHM FULL BATCH EXECUTED: NO
READY_FOR_LAPTOP_03C_BATCH: YES
```

---

# 31. FAIL CONDITIONS

If any of the following remain:

```text
no QID → automatic AMBIGUOUS_QUERY
QID required to execute OHM query
cache ignores query strategy/signature
generic OSM fallback exists
no non-QID preview evidence
```

then:

```text
WO-SCRIPT-12-R1 STATUS: FAIL
03c SCRIPT STATUS: NOT READY
READY_FOR_LAPTOP_03C_BATCH: NO
```

No PARTIAL PASS.

---

# 32. STRICT AGENT CONSTRAINTS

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

# 33. OMP EXECUTION PROMPT

Repair `03c_collect_ohm.ts` with the minimum changes required to remove the QID admission gate.

Current incorrect behavior treats:

```text
no QID → AMBIGUOUS_QUERY
```

That is not allowed.

OHM is an independent source.

Required routing:

```text
QID present
→ QID + name/alias + bbox/time

QID absent but HA spatial context available
→ name/alias + bbox/time

only when no safe deterministic query can be built
→ AMBIGUOUS_QUERY
```

Correct the meaning of:

```text
COMPLETE_NO_DATA
```

to:

```text
a valid OHM query completed successfully with zero records
```

regardless of whether QID was used.

Add:

```text
queryStrategy
queryStrategyVersion
querySignature
endpoint
```

to output/cache metadata.

Cache validity must include endpoint + query strategy/version + signature.

Add/verify:

```text
--preview
--timeout-ms
```

Add real 03c-specific tests.

Show preview evidence for:

```text
one QID entity
one non-QID entity with HA spatial context
```

Then run a full 3,004 dry-run and report routing counts.

At most 2 live OHM smoke entities are allowed.

Do not run the full live batch.

Do not modify 03a, 03b, or 04–21.

Do not use LLM/OpenRouter.

Successful completion requires exactly:

```text
WO-SCRIPT-12-R1 STATUS: PASS
03c SCRIPT STATUS: READY
QID GATE REMOVED: YES
NON-QID OHM ROUTING: ENABLED
LIVE OHM FULL BATCH EXECUTED: NO
READY_FOR_LAPTOP_03C_BATCH: YES
```

**QID IS A HINT, NOT A GATE. ROUTE NON-QID ENTITIES THROUGH NAME/ALIAS + HA SPATIAL/TEMPORAL CONTEXT, VERIFY IT, THEN STOP.**
