# Project Alexandria / History Atlas
## OMP WO-SCRIPT-12-R3 — APPLY REAL BBOX, ADD QUERY SIGNATURE, CLOSE 03c

**Priority:** HIGH / FINAL REPAIR  
**Type:** Minimal corrective repair after WO-SCRIPT-12-R2  
**Target:** `03c_collect_ohm.ts` + minimum 03c-specific tests/helpers  
**Execution model:** OMP patches and verifies only. The full 3,004-entity OHM batch will still be run later on the user's laptop.  
**Do NOT redesign 03c.**  
**Do NOT run the full OHM batch.**  
**Do NOT modify 03a, 03b, or 04–21.**  
**Do NOT use LLM/OpenRouter.**

---

# 0. WHY THIS R3 EXISTS

WO-SCRIPT-12-R2 proved that:

```text
OHM endpoint = correct
QID gate = removed
3,004 dry-run = reconciled
QID live route = works
non-QID live route = works
```

However, the non-QID preview reported:

```text
queryStrategy = NAME_ALIAS_BBOX
```

while the actual query was effectively:

```text
nwr["name"~"Ainu"];
out geom;
```

The bbox was NOT visible in the generated query.

Therefore the current strategy name and actual query behavior are inconsistent.

This is a data-quality issue because 1,678 non-QID entities may otherwise perform broad/global name searches.

WO-SCRIPT-12-R2 also did not prove:

```text
querySignature stored in cache
querySignature used by cache validation
new 03c-specific tests actually exist
```

R3 fixes only those items.

---

# 1. STRICT SCOPE

Primary file:

```text
scripts/history-pipeline/03c_collect_ohm.ts
```

Allowed only if needed:

```text
03c-specific query helper
03c-specific cache helper
03c-specific test file
03c-specific fixture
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

# 2. VERIFICATION-FIRST

Before editing, trace the current runtime path for:

```text
non-QID entity
→ registry entity
→ HA spatial context
→ bbox extraction
→ query builder
→ generated Overpass query
```

Document exactly where bbox is lost.

Do not guess.

Patch only the actual defect.

---

# 3. REAL BBOX MUST APPEAR IN THE OVERPASS QUERY

For any strategy named:

```text
NAME_ALIAS_BBOX
QID_NAME_BBOX
NAME_ALIAS_BBOX_TIME
QID_NAME_BBOX_TIME
```

the final generated OHM query MUST contain the actual bbox constraint.

Example conceptually:

```text
nwr["name"~"..."](south,west,north,east);
```

or equivalent valid OHM Overpass syntax.

Do not merely store bbox as metadata.

Do not call a strategy `*_BBOX` unless bbox is present in the actual executable query.

---

# 4. BBOX SOURCE

Use authoritative HA spatial context already available in the project.

Preferred:

```text
HA SpatialState / polygon envelope
```

For entities with multiple spatial states:

```text
use a deterministic entity-level envelope
OR
use an already-defined bounded strategy
```

Do NOT query per UI year.

Do NOT create a new spatial model.

---

# 5. BBOX VALIDATION

Before building the query, validate:

```text
south < north
west < east
latitude within [-90, 90]
longitude within [-180, 180]
```

If bbox is missing or invalid:

```text
do not falsely report NAME_ALIAS_BBOX
```

Fallback may be:

```text
NAME_ONLY_SAFE
```

only if the name is sufficiently safe.

Otherwise:

```text
AMBIGUOUS_QUERY
```

---

# 6. PREVIEW MUST SHOW BBOX

`--preview` must show:

```text
haEntityId
registryName
qid
queryStrategy
bbox:
  south
  west
  north
  east
generated query
endpoint
querySignature
```

For a `*_BBOX` strategy, the bbox values shown in metadata must also appear in the actual generated query.

---

# 7. NON-QID PREVIEW ACCEPTANCE

Use one real non-QID entity with valid HA spatial context.

Required proof:

```text
qid = null
queryStrategy = NAME_ALIAS_BBOX
bbox != null
generated query includes that bbox
endpoint = OHM
networkCalls = 0
```

The report must paste the actual query excerpt showing the bbox.

---

# 8. QUERY SIGNATURE — MANDATORY

Add:

```text
querySignature
```

to each cache/output record.

Use a stable deterministic hash.

The signature must depend on:

```text
haEntityId
qid if present
normalized registryName
aliases actually used
bbox actually used
interval metadata if used
endpoint
queryStrategy
queryStrategyVersion
```

If any material query input changes:

```text
querySignature must change
```

---

# 9. CACHE VALIDITY CONTRACT

`validCacheEntry()` or equivalent must validate:

```text
schemaVersion
collectorVersion
source = OHM
haEntityId
endpoint
queryStrategyVersion
querySignature
readable JSON
terminal collection state
```

Current cache must be invalidated if:

```text
endpoint changes
query strategy version changes
name/alias inputs change
bbox changes
interval changes
QID changes
query strategy changes
```

No blanket cache deletion.

---

# 10. QUERY STRATEGY VERSION

If current routing behavior changes due to real bbox enforcement, bump:

```text
queryStrategyVersion
```

for example:

```text
v1 → v2
```

Do NOT bump collectorVersion unless repository conventions require it.

The goal is to invalidate old caches created under the old query contract.

---

# 11. OLD CACHE HANDLING

Do NOT delete all OHM cache files manually.

Expected behavior:

```text
old cache
→ querySignature/queryStrategyVersion mismatch
→ stale
→ recollect when needed
```

This must happen automatically.

---

# 12. 03c-SPECIFIC TEST FILES — REQUIRED

Create actual dedicated tests.

Suggested file:

```text
tests/history-pipeline/03c_collect_ohm.test.ts
```

or existing repository-equivalent location.

Minimum new tests:

```text
1. non-QID + valid bbox → NAME_ALIAS_BBOX

2. generated query actually contains bbox

3. QID + valid bbox → QID_NAME_BBOX and query contains bbox

4. invalid bbox is rejected

5. missing bbox does not falsely claim *_BBOX strategy

6. querySignature deterministic for same inputs

7. bbox change changes querySignature

8. name/alias change changes querySignature

9. QID change changes querySignature

10. endpoint change changes querySignature

11. queryStrategyVersion change changes querySignature

12. valid cache accepted only when signature matches

13. old cache without querySignature is stale

14. generic OSM endpoint rejected

15. OHM endpoint accepted
```

---

# 13. TEST REPORTING

The final report must show BOTH:

```text
03c-specific tests: X/X PASS
all repository tests: Y/Y PASS
```

Do not report only the old 491 test total.

The new test count must visibly increase if new tests are added to the main suite.

---

# 14. FULL 3,004 DRY-RUN AFTER PATCH

Run again:

```text
npx tsx scripts/history-pipeline/03c_collect_ohm.ts --registry --dry-run
```

Required:

```text
totalRegistryEntities = 3004
AMBIGUOUS_QUERY count reported
nonQidSpatialQueryCount reported
reconciliation = 3004
network calls = 0
```

Also report:

```text
entities using *_BBOX strategy
entities using NAME_ONLY_SAFE
entities ambiguous
```

---

# 15. DRY-RUN SANITY CHECK

For entities counted as `nonQidSpatialQueryCount`:

```text
their generated strategy must actually use bbox
```

Do not count non-QID global name-only queries as spatial queries.

---

# 16. ONE NON-QID LIVE SMOKE ONLY

After patching, run exactly ONE non-QID live smoke test.

Use the same entity used in preview if suitable.

Required:

```text
qid = null
bbox present
query contains bbox
endpoint = OHM
status = COMPLETE_WITH_DATA or COMPLETE_NO_DATA
```

Record:

```text
entity
bbox
queryStrategy
resultCount
elapsed
output path
```

No additional live QID smoke is required; QID live path was already proven in R2.

---

# 17. HARD LIVE LIMIT

Maximum live entities in R3:

```text
1
```

Do NOT run:

```text
10 live entities
100 live entities
full 3,004 live batch
```

The user will run the full batch later on the laptop.

---

# 18. RAW OUTPUT INSPECTION

Inspect the actual cache/output from the one live non-QID run.

It must include:

```text
schemaVersion
collectorVersion
source = OHM
haEntityId
endpoint
queryStrategy
queryStrategyVersion
querySignature
bbox used
fetchedAt
result count
terminal collection state
```

If records are returned, preserve raw OHM fields as already required.

---

# 19. NO CHANGE TO STATUS SEMANTICS

Keep:

```text
COMPLETE_WITH_DATA
COMPLETE_NO_DATA
AMBIGUOUS_QUERY
FAILED
SKIPPED_CACHE_VALID
```

Meanings remain:

```text
COMPLETE_WITH_DATA
= valid query succeeded and records returned

COMPLETE_NO_DATA
= valid query succeeded and zero records returned

AMBIGUOUS_QUERY
= safe query could not be constructed

FAILED
= valid query failed after bounded retries

SKIPPED_CACHE_VALID
= current valid cache reused
```

---

# 20. ENDPOINT GUARD

Preserve verified OHM endpoint:

```text
https://overpass-api.openhistoricalmap.org/api/interpreter
```

Preserve rejection of generic OSM endpoints.

No silent OSM fallback.

---

# 21. NO REDESIGN

Do NOT change:

```text
overall source architecture
3,004-wide ledger
status model
checkpoint model
retry/backoff model
CLI structure
OHM endpoint
03a/03b logic
downstream scripts
```

This R3 is a narrow correctness repair.

---

# 22. REQUIRED LAPTOP COMMANDS

Final report must provide exact current commands for:

```text
A. non-QID preview
B. first-10 dry-run
C. full 3,004 dry-run
D. one non-QID live smoke
E. full live batch
F. resume interrupted batch
G. retry FAILED only
H. manifest subset
```

Do not invent unsupported flags.

---

# 23. REQUIRED REPORT

Create:

```text
reports/pipeline-script/
WO-SCRIPT-12-R3-apply-real-bbox-query-signature-close-03c.md
```

Required sections:

```text
1. Root cause: why bbox was missing
2. Files changed
3. Real bbox application
4. Non-QID preview with actual bbox query
5. querySignature design
6. queryStrategyVersion
7. Cache validity contract
8. 03c-specific tests
9. All repository tests
10. Full 3,004 dry-run
11. One non-QID live smoke
12. Actual cache/output inspection
13. Endpoint guard
14. Exact laptop commands
15. Full live batch executed = NO
16. LLM/OpenRouter calls = 0
17. FINAL READINESS DECISION
```

---

# 24. PASS CONDITIONS

ALL must be true:

```text
NAME_ALIAS_BBOX query contains real bbox

QID_NAME_BBOX query contains real bbox

preview metadata bbox == query bbox

querySignature exists

querySignature deterministic

material input change → querySignature changes

cache validity checks:
  endpoint
  queryStrategyVersion
  querySignature

old cache without signature is stale

03c-specific tests exist
03c-specific tests all pass
all repository tests pass

full dry-run covers 3004
full dry-run network calls = 0

one non-QID live smoke succeeds
using real bbox

generic OSM fallback absent

full live 3004 batch NOT executed
LLM/OpenRouter = 0
```

Then report exactly:

```text
WO-SCRIPT-12-R3 STATUS: PASS
03c SCRIPT STATUS: READY
REAL BBOX QUERYING: PASS
QUERY SIGNATURE CACHE CONTRACT: PASS
03C-SPECIFIC TESTS: PASS
FULL DRY-RUN 3004: PASS
NON-QID LIVE BBOX SMOKE: PASS
LIVE OHM FULL BATCH EXECUTED: NO
READY_FOR_LAPTOP_03C_BATCH: YES
```

---

# 25. FAIL CONDITIONS

If any of the following remains:

```text
strategy says *_BBOX but query has no bbox
querySignature missing
cache ignores signature
no dedicated 03c tests
non-QID live query still global name-only
```

then:

```text
WO-SCRIPT-12-R3 STATUS: FAIL
03c SCRIPT STATUS: NOT READY
READY_FOR_LAPTOP_03C_BATCH: NO
```

No PARTIAL PASS.

---

# 26. STRICT AGENT CONSTRAINTS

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

# 27. OMP EXECUTION PROMPT

Fix only the remaining 03c correctness gap.

Current defect:

```text
queryStrategy = NAME_ALIAS_BBOX
but generated OHM query does not visibly contain bbox
```

Trace where bbox is lost.

Patch the query builder so every `*_BBOX` strategy contains the actual HA bbox in executable OHM Overpass syntax.

Add:

```text
querySignature
```

based on material query inputs, and use it in cache validation together with:

```text
endpoint
queryStrategyVersion
```

Old cache without the current query contract must become stale automatically.

Add dedicated 03c-specific tests.

Then:

```text
1. run full 3,004 dry-run
2. prove *_BBOX strategies actually contain bbox
3. run exactly one non-QID live smoke using real bbox
4. inspect resulting cache metadata
```

Do NOT run the full live OHM batch.

Do NOT redesign 03c.

Do NOT modify 03a, 03b, or 04–21.

Do NOT use LLM/OpenRouter.

Successful completion requires exactly:

```text
WO-SCRIPT-12-R3 STATUS: PASS
03c SCRIPT STATUS: READY
REAL BBOX QUERYING: PASS
QUERY SIGNATURE CACHE CONTRACT: PASS
03C-SPECIFIC TESTS: PASS
FULL DRY-RUN 3004: PASS
NON-QID LIVE BBOX SMOKE: PASS
LIVE OHM FULL BATCH EXECUTED: NO
READY_FOR_LAPTOP_03C_BATCH: YES
```

**MAKE THE BBOX REAL, MAKE THE CACHE CONTRACT QUERY-AWARE, TEST IT, VERIFY ONE NON-QID LIVE QUERY, THEN STOP.**
