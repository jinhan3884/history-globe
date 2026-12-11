# Project Alexandria / History Atlas
## OMP WO-SCRIPT-12-R2 — 03c FINAL VERIFICATION BEFORE LAPTOP FULL BATCH

**Priority:** HIGH / FINAL VERIFICATION  
**Type:** Verification-first closeout of WO-SCRIPT-12-R1  
**Target:** `03c_collect_ohm.ts`, its tests, cache metadata, and dry-run/live-smoke behavior  
**Execution model:** OMP verifies readiness only. The full 3,004-entity OHM batch will be run later on the user's laptop.  
**Do NOT run the full OHM batch in this WO.**  
**Do NOT redesign 03c unless verification proves a specific defect.**  
**Do NOT modify 03a, 03b, or 04–21.**  
**Do NOT use LLM/OpenRouter.**

---

# 0. WHY THIS R2 EXISTS

WO-SCRIPT-12-R1 successfully removed the QID admission gate.

Confirmed from the previous report:

```text
QID gate removed
Non-QID routed: 1,678 / 1,678
AMBIGUOUS_QUERY(no QID): 0
```

and a non-QID entity successfully generated:

```text
queryStrategy = NAME_ALIAS_BBOX
endpoint = https://overpass-api.openhistoricalmap.org/api/interpreter
```

However, the previous report did not yet prove all final readiness requirements.

Still to verify:

```text
1. Full 3,004 dry-run routing counts
2. One QID live OHM smoke test
3. One non-QID live OHM smoke test
4. Cache metadata includes endpoint + queryStrategyVersion + querySignature
5. 03c-specific tests actually exist and pass
```

This R2 is verification-first.

---

# 1. STRICT SCOPE

Primary:

```text
scripts/history-pipeline/03c_collect_ohm.ts
```

Allowed only if a verified defect requires a minimal patch:

```text
03c-specific helper
03c-specific tests
03c-specific cache/checkpoint schema
package.json test/script entry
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
DB architecture
polygon source data
```

---

# 2. VERIFICATION-FIRST RULE

Do NOT start by editing code.

First:

```text
inspect
run dry-run
run preview
run tests
run maximum two live smoke tests
inspect actual cache JSON
```

Only if one of those proves a defect may you make the smallest necessary repair.

After any repair:

```text
repeat the failed verification
```

No speculative redesign.

---

# 3. FULL 3,004 DRY-RUN — MANDATORY

Run:

```text
npx tsx scripts/history-pipeline/03c_collect_ohm.ts --registry --dry-run
```

This must make ZERO network calls.

Record exact counts:

```text
totalRegistryEntities
qidSupportedQueryCount
nonQidSpatialQueryCount
nameOnlySafeQueryCount
ambiguousQueryCount
validCacheCount
staleCacheCount
plannedApiRequests
selectedEndpoint
```

Required:

```text
totalRegistryEntities = 3004
```

and:

```text
nonQidSpatialQueryCount > 0
```

The 1,678 no-QID entities must not all fall into `AMBIGUOUS_QUERY`.

---

# 4. FULL DRY-RUN RECONCILIATION

The report must reconcile the entire 3,004 population.

Use the actual current routing model.

At minimum:

```text
qidSupportedQueryCount
+ nonQidSpatialQueryCount
+ nameOnlySafeQueryCount
+ ambiguousQueryCount
+ validCacheCount as appropriate
= 3004
```

Do not double-count entities.

Explain the reconciliation formula actually used by the script.

---

# 5. QID ENTITY PREVIEW

Use a known QID entity such as France/Q142.

Run the actual implemented preview command.

Required evidence:

```text
haEntityId
registryName
qid
queryStrategy
bbox if used
interval if used
endpoint
generated OHM query
networkCalls = 0
```

Expected route:

```text
QID-supported strategy
```

---

# 6. NON-QID ENTITY PREVIEW

Select one actual registry entity satisfying:

```text
qid = null
AND
usable HA spatial context exists
```

Run preview.

Required evidence:

```text
haEntityId
registryName
qid = null
queryStrategy = NAME_ALIAS_BBOX...
bbox
interval metadata if available
endpoint
generated OHM query
networkCalls = 0
```

This is mandatory proof that OHM is independent of Wikidata.

---

# 7. QID LIVE OHM SMOKE TEST — MAX 1

Run exactly one live QID-supported OHM query.

Use a bounded command with current:

```text
request delay
timeout
max retries
```

Verify:

```text
endpoint is OpenHistoricalMap
HTTP request succeeds
response parses successfully
final status = COMPLETE_WITH_DATA or COMPLETE_NO_DATA
output/cache file exists
source = OHM
```

Record:

```text
entity
qid
queryStrategy
HTTP/result status
resultCount
elapsed
output path
```

---

# 8. NON-QID LIVE OHM SMOKE TEST — MAX 1

Run exactly one live non-QID entity with usable HA spatial context.

Required:

```text
qid = null
queryStrategy = NAME_ALIAS_BBOX...
endpoint = OHM
query executes successfully
status = COMPLETE_WITH_DATA or COMPLETE_NO_DATA
```

This is the most important live proof.

If it fails due to transient OHM service availability:

```text
report the real failure
do not enlarge the test
do not run the full batch
```

---

# 9. HARD LIMIT ON LIVE REQUESTS

Maximum live smoke entities:

```text
2 total
```

One QID entity + one non-QID entity.

Do NOT run:

```text
10-entity live batch
100-entity batch
3,004 full batch
```

The user will run the full batch later on the laptop.

---

# 10. CACHE METADATA INSPECTION

Inspect the ACTUAL stored cache JSON generated by a current 03c run.

Do not rely on code comments.

The cache must contain:

```text
schemaVersion
collectorVersion
source = OHM
haEntityId
endpoint
queryStrategy
queryStrategyVersion
querySignature
fetchedAt
collectionComplete / equivalent terminal marker
```

If returned records exist, confirm raw source payload or equivalent preserved fields exist.

---

# 11. CACHE VALIDATION LOGIC — MANDATORY

Inspect `validCacheEntry()` or equivalent.

It must invalidate cache when any relevant query contract changes.

Required cache-validity inputs:

```text
schemaVersion
collectorVersion
endpoint
queryStrategyVersion
querySignature
haEntityId
readable JSON
terminal collection state
```

Required test cases:

```text
same signature → valid
changed endpoint → stale
changed queryStrategyVersion → stale
changed query input/signature → stale
corrupt JSON → stale
wrong entity → stale
```

No blanket cache deletion.

---

# 12. QUERY SIGNATURE VERIFICATION

Verify that `querySignature` is deterministic.

The signature must depend on relevant query inputs such as:

```text
haEntityId
qid if present
normalized name
aliases used
bbox
interval metadata
endpoint
queryStrategyVersion
```

Run the same preview twice.

Required:

```text
same inputs → same querySignature
```

Change one material input in a fixture/test.

Required:

```text
changed input → changed querySignature
```

---

# 13. 03c-SPECIFIC TESTS — MUST ACTUALLY EXIST

Do not claim success based only on the old generic 491 tests.

Locate and report the actual 03c-specific test file(s).

At minimum prove coverage for:

```text
QID routing
non-QID + bbox routing
no-QID does NOT imply ambiguous
true ambiguous case
COMPLETE_NO_DATA
COMPLETE_WITH_DATA
OHM endpoint accepted
generic OSM endpoint rejected
cache invalidation by endpoint
cache invalidation by queryStrategyVersion
cache invalidation by querySignature
dry-run zero network
preview zero network
timeout handling
Retry-After handling
status reconciliation
```

If these tests do not exist:

```text
add them
```

Then report:

```text
03c-specific tests: X/X pass
all repository tests: Y/Y pass
```

---

# 14. ENDPOINT AUTHENTICITY

Verify the actual production endpoint is:

```text
https://overpass-api.openhistoricalmap.org/api/interpreter
```

or another explicitly verified OHM endpoint.

Verify guard against generic OSM endpoints.

At minimum reject:

```text
overpass-api.de
```

Production 03c must never silently write generic OSM data as OHM.

---

# 15. TIMEOUT / RETRY / PACING VERIFICATION

Verify actual implemented values and CLI support:

```text
--timeout-ms
--request-delay
--max-retries
```

Document default/current recommended values.

Verify:

```text
timeout → bounded retry
429 → Retry-After honored
5xx → bounded retry
permanent error → FAILED
```

No infinite retry loop.

---

# 16. OUTPUT RAWNESS CHECK

For one live result with data, inspect actual saved output.

Confirm it preserves, where present:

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
historical tags
wikidata/wikipedia tags
raw payload or equivalent source-preserving structure
```

Do NOT perform downstream normalization here.

---

# 17. FINAL 3,004 STATUS MODEL

The full future laptop batch must use:

```text
COMPLETE_WITH_DATA
COMPLETE_NO_DATA
AMBIGUOUS_QUERY
FAILED
SKIPPED_CACHE_VALID
```

Hard future reconciliation:

```text
completeWithData
+ completeNoData
+ ambiguousQuery
+ failed
+ skippedCacheValid
= 3004
```

This R2 need not execute the live full batch.

It must only prove the script is ready to do so.

---

# 18. REQUIRED LAPTOP COMMANDS

The final report must provide exact current repository-valid commands for:

```text
A. QID preview
B. non-QID preview
C. QID live smoke
D. non-QID live smoke
E. first-10 dry-run
F. first-10 live
G. full 3,004 dry-run
H. full live batch
I. resume interrupted full batch
J. retry FAILED only
K. manifest subset
```

Do not list flags that are not actually implemented.

---

# 19. REQUIRED REPORT

Create:

```text
reports/pipeline-script/
WO-SCRIPT-12-R2-03c-final-verification-before-laptop-batch.md
```

Required sections:

```text
1. Verification scope
2. Full 3,004 dry-run result
3. Dry-run routing reconciliation
4. QID preview
5. non-QID preview
6. QID live smoke
7. non-QID live smoke
8. Cache metadata inspection
9. Cache validity logic
10. Query signature determinism
11. 03c-specific tests
12. All repository tests
13. Endpoint authenticity
14. Timeout/retry/pacing verification
15. Raw output inspection
16. Exact laptop commands
17. Full live batch executed = NO
18. LLM/OpenRouter calls = 0
19. FINAL READINESS DECISION
```

---

# 20. PASS CONDITIONS

ALL must be true:

```text
full dry-run denominator = 3004
full dry-run reconciles exactly

non-QID routing count > 0
no-QID is not an admission failure

QID preview valid
non-QID preview valid

QID live smoke succeeds
non-QID live smoke succeeds
or, if OHM service is temporarily unavailable,
the failure is clearly external and no larger run is attempted

cache metadata includes:
  endpoint
  queryStrategy
  queryStrategyVersion
  querySignature

cache validity checks those fields

querySignature deterministic

03c-specific tests actually exist
03c-specific tests all pass
all repository tests pass

generic OSM endpoint rejected
OHM endpoint accepted

timeout/retry/pacing verified

full live 3004 batch NOT executed
LLM/OpenRouter = 0
```

Then report exactly:

```text
WO-SCRIPT-12-R2 STATUS: PASS
03c SCRIPT STATUS: READY
FULL DRY-RUN 3004: PASS
QID LIVE SMOKE: PASS
NON-QID LIVE SMOKE: PASS
CACHE CONTRACT: PASS
03C-SPECIFIC TESTS: PASS
LIVE OHM FULL BATCH EXECUTED: NO
READY_FOR_LAPTOP_03C_BATCH: YES
```

---

# 21. FAIL CONDITIONS

If any of the following occurs:

```text
full dry-run does not cover 3004
non-QID route collapses to AMBIGUOUS_QUERY
cache lacks endpoint/query strategy/signature
no 03c-specific tests
generic OSM endpoint can be used silently
live non-QID query path is broken
```

then:

```text
WO-SCRIPT-12-R2 STATUS: FAIL
03c SCRIPT STATUS: NOT READY
READY_FOR_LAPTOP_03C_BATCH: NO
```

No PARTIAL PASS.

---

# 22. STRICT AGENT CONSTRAINTS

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

# 23. OMP EXECUTION PROMPT

Verify 03c readiness before the user runs the full OHM batch on the laptop.

Do not redesign first.

First verify the actual current implementation.

Mandatory checks:

```text
1. full 3,004 --dry-run
2. one QID preview
3. one non-QID preview
4. one QID live OHM smoke
5. one non-QID live OHM smoke
6. inspect actual cache metadata
7. verify endpoint/queryStrategyVersion/querySignature cache contract
8. verify querySignature determinism
9. verify real 03c-specific tests exist and pass
10. verify all repository tests still pass
```

Maximum live smoke entities:

```text
2
```

Do NOT run the full live OHM batch.

Only make minimal code changes if a verification step proves a specific defect.

The final report must include exact laptop commands for the user's later full batch.

Successful completion requires exactly:

```text
WO-SCRIPT-12-R2 STATUS: PASS
03c SCRIPT STATUS: READY
FULL DRY-RUN 3004: PASS
QID LIVE SMOKE: PASS
NON-QID LIVE SMOKE: PASS
CACHE CONTRACT: PASS
03C-SPECIFIC TESTS: PASS
LIVE OHM FULL BATCH EXECUTED: NO
READY_FOR_LAPTOP_03C_BATCH: YES
```

**VERIFY, DO NOT REDESIGN. PROVE THE FULL 3,004 ROUTING, PROVE BOTH QID AND NON-QID LIVE PATHS, PROVE THE CACHE CONTRACT, THEN STOP.**
