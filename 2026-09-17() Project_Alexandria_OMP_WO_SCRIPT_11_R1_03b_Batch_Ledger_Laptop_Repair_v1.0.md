# Project Alexandria / History Atlas
## OMP WO-SCRIPT-11-R1 — 03b BATCH LEDGER & LAPTOP EXECUTION REPAIR

**Priority:** HIGH  
**Type:** Small corrective repair to WO-SCRIPT-11  
**Target:** `03b_collect_wikidata.ts` and minimum 03b-only helpers/tests  
**Execution model:** OMP edits/tests only. The real Wikidata batch will be run later on the user's laptop.  
**Do NOT run the full live Wikidata batch in this WO.**  
**Do NOT delete existing cache/checkpoint.**  
**Do NOT modify 03a or 03c–21.**

---

# 0. WHY THIS REWORK EXISTS

WO-SCRIPT-11 successfully added important 03b readiness features, but the final report still had four operational gaps:

```text
1. Batch denominator was effectively ~1,326 QID-bearing entities,
   not the full 3,004 HA registry entities.

2. Status model lacked:
   UNMATCHED
   AMBIGUOUS
   WRONG_ENTITY

3. Laptop instructions told the operator to delete checkpoint/cache,
   which defeats cache-first and resume behavior.

4. Missing practical batch controls/commands for:
   10-entity smoke test
   resume
   failed-only retry
   manifest/subset execution
```

This WO repairs only those gaps.

---

# 1. NON-NEGOTIABLE ARCHITECTURE

The authoritative batch denominator is:

```text
3,004 History Atlas registry entities
```

The number of actual Wikidata API calls may be smaller because many entities do not have a trustworthy QID.

That is expected.

The 03b ledger must still contain one final status for EVERY HA entity.

Therefore:

```text
3,004 registry entities
↓
entities with valid QID → may call Wikidata API
entities without valid QID → UNMATCHED
ambiguous mappings → AMBIGUOUS
known wrong mapping → WRONG_ENTITY
```

The ledger denominator and API-call denominator are NOT the same thing.

---

# 2. STRICT SCOPE

Primary file:

```text
scripts/history-pipeline/03b_collect_wikidata.ts
```

Allowed only if necessary:

```text
03b-specific helper
03b-specific types
03b-specific tests
03b-specific checkpoint schema
package.json script entry
```

Do NOT modify:

```text
03a_collect_wikipedia.ts
03c_collect_ohm.ts
04_store_raw_sources.ts
05_resolve_entities.ts
06–21
Cesium
KG
DB architecture
polygon data
```

---

# 3. KEEP WORKING WO-SCRIPT-11 FEATURES

Do NOT rewrite these if already correct:

```text
schemaVersion = 2
collectorVersion = 03b-v1.0
User-Agent
cache version validation
revision-aware cache
retry/backoff
Retry-After support
checkpoint/resume
request pacing
all Wikidata claims preserved
HA entity ID remains authoritative
491/491 existing tests
```

Patch only the missing operational behavior.

---

# 4. FULL 3,004-ENTITY LEDGER

When `--registry` is used, load the full authoritative registry.

Required:

```text
ledger row count = 3004
```

Every registry entity must produce exactly one final row.

Required ledger fields:

```text
haEntityId
registryName
qid
resolutionStatus
collectionStatus
finalStatus
attemptCount
lastAttemptAt
outputPath
errorCode
errorMessage
```

Optional:

```text
resolvedTitle
wikidataRevisionId
cacheDecision
```

Hard assertions:

```text
duplicate haEntityId = 0
missing registry entity = 0
ledger total = 3004
```

---

# 5. FINAL STATUS MODEL

Use the following final statuses:

```text
COMPLETE
UNMATCHED
AMBIGUOUS
WRONG_ENTITY
FAILED
SKIPPED_CACHE_VALID
```

Meaning:

```text
COMPLETE
= trustworthy QID + Wikidata entity successfully collected

UNMATCHED
= no trustworthy QID available

AMBIGUOUS
= multiple/conflicting identity candidates; do not fetch speculatively

WRONG_ENTITY
= known mapping is incorrect; do not fetch/accept wrong entity

FAILED
= trustworthy QID exists but API/network/processing failed after bounded retries

SKIPPED_CACHE_VALID
= valid current cache reused
```

Do NOT use `FAILED` for entities that simply lack a QID.

Do NOT collapse `UNMATCHED`, `AMBIGUOUS`, and `WRONG_ENTITY`.

---

# 6. EXISTING QID RESOLUTION SOURCE

Use existing project resolution evidence.

Preferred order:

```text
CONFIRMED QID
→ PROBABLE QID if repository policy already allows it
→ otherwise no speculative mapping
```

If existing resolution data explicitly says:

```text
AMBIGUOUS
```

then final 03b status must remain:

```text
AMBIGUOUS
```

If resolution data says:

```text
WRONG_ENTITY
```

then final status must remain:

```text
WRONG_ENTITY
```

03b must not perform broad fuzzy QID discovery.

---

# 7. CACHE / CHECKPOINT POLICY

IMPORTANT:

Do NOT delete cache or checkpoint before a normal batch.

Forbidden laptop instructions:

```text
del data\checkpoint\wikidata-collection.json
del /s data\sources\wikidata\*.json
```

Normal execution must be:

```text
load registry
load checkpoint
inspect cache
reuse valid current cache
retry invalid/stale/failed items only
continue remaining entities
```

Valid cache requirements remain:

```text
schemaVersion current
collectorVersion current
QID matches
JSON readable
revision/cache contract satisfied
```

Invalid cache must be recollected automatically.

---

# 8. RESUME BEHAVIOR

If the laptop run stops at any point:

```text
restart same full-batch command
```

must:

```text
SKIP valid current cache
KEEP completed ledger rows
CONTINUE remaining entities
RETRY failed items only according to policy
```

No manual cleanup should be required.

---

# 9. REQUIRED CLI CONTROLS

Implement or verify real working controls for:

```text
--limit <n>
--offset <n>
--manifest <path>
--retry-failed
--dry-run
```

Equivalent repository-standard names are acceptable if clearly documented.

Required use cases:

```text
single entity
first 10 registry entities
arbitrary manifest subset
full registry batch
resume interrupted batch
retry FAILED only
dry-run without network
```

---

# 10. SINGLE-ENTITY MODE

Support either existing:

```text
--qid Q142 --entity ha:...
```

or a registry-based selector.

The command must not mutate unrelated entities.

---

# 11. TEN-ENTITY SMOKE MODE

Provide a command that processes only 10 registry rows.

Example semantics:

```text
--registry --limit 10
```

This is the required laptop smoke test before the full run.

---

# 12. MANIFEST MODE

`--manifest <path>` must allow a targeted subset.

Manifest format should use HA entity identity, e.g.:

```json
[
  {
    "haEntityId": "ha:...",
    "qid": "Q..."
  }
]
```

or the existing project equivalent.

The manifest must not require the operator to edit source code.

---

# 13. FAILED-ONLY RETRY

Implement:

```text
--retry-failed
```

or equivalent.

Behavior:

```text
read checkpoint
select only FAILED rows
retry those entities
leave COMPLETE / UNMATCHED / AMBIGUOUS / WRONG_ENTITY untouched
```

---

# 14. DRY-RUN REQUIREMENTS

`--dry-run` must perform NO network calls.

It should print/report:

```text
registry total
QID-present count
UNMATCHED count
AMBIGUOUS count
WRONG_ENTITY count
valid-cache count
stale-cache count
planned API calls
planned skips
```

For `--registry --dry-run`, denominator must be 3,004.

---

# 15. PROGRESS OUTPUT

For full registry mode, display progress against 3,004:

```text
[125/3004] France — COMPLETE
[126/3004] Example — UNMATCHED
[127/3004] Example — SKIPPED_CACHE_VALID
```

Periodic summary:

```text
complete
unmatched
ambiguous
wrong_entity
failed
skipped_cache_valid
processed
remaining
elapsed
```

Do not show progress only against QID-bearing entities.

---

# 16. FINAL MACHINE-READABLE SUMMARY

After a batch run, write:

```text
reports/pipeline-script/
03b-wikidata-batch-summary.json
```

Required:

```text
totalRegistryEntities
complete
unmatched
ambiguous
wrongEntity
failed
skippedCacheValid
apiCallsAttempted
cacheHits
elapsedSeconds
```

Hard assertion:

```text
complete
+ unmatched
+ ambiguous
+ wrongEntity
+ failed
+ skippedCacheValid
= 3004
```

Be careful:

If `SKIPPED_CACHE_VALID` represents a completed entity, do not double-count it separately as COMPLETE in the same reconciliation.

Use one mutually exclusive final status per entity.

---

# 17. LAPTOP COMMANDS — MANDATORY

The final report MUST provide actual repository-valid commands for all of these:

```text
A. one-entity smoke
B. first-10 smoke
C. dry-run of full 3,004 registry
D. full batch
E. resume interrupted full batch
F. retry FAILED only
G. manifest subset run
```

Do not invent CLI flags that were not implemented and tested.

---

# 18. EXPECTED FULL-BATCH SEMANTICS

The laptop full batch should conceptually behave as:

```text
for each of 3004 HA entities:

    if resolution = WRONG_ENTITY:
        finalStatus = WRONG_ENTITY

    elif resolution = AMBIGUOUS:
        finalStatus = AMBIGUOUS

    elif no trustworthy QID:
        finalStatus = UNMATCHED

    elif valid current cache:
        finalStatus = SKIPPED_CACHE_VALID

    else:
        fetch Wikidata
        if success:
            finalStatus = COMPLETE
        else after bounded retries:
            finalStatus = FAILED
```

---

# 19. DO NOT CLEAR OLD WIKIDATA CACHE

The project already has prior Wikidata cache.

Use it.

The purpose of `collectorVersion` and `validCacheEntry()` is to determine what can be reused.

Old incompatible caches should be invalidated automatically.

Current valid caches should be reused automatically.

No blanket deletion.

---

# 20. TESTS REQUIRED

Add/adjust tests for:

```text
registry mode produces one ledger row per registry entity
missing QID → UNMATCHED
ambiguous resolution → AMBIGUOUS
wrong resolution → WRONG_ENTITY
valid QID + fetch success → COMPLETE
valid cache → SKIPPED_CACHE_VALID
FAILED retry subset
--limit
--offset
--manifest
--dry-run no network
resume retains completed rows
final status counts reconcile to registry count
```

All existing tests must still pass.

---

# 21. NO LIVE FULL BATCH

Allowed:

```text
typecheck
unit tests
fixture tests
mock network tests
CLI help
dry-run
small no-network smoke
```

Do NOT perform:

```text
live 3,004 registry batch
live 1,326-QID batch
long live API run
```

The user will run the real batch on the laptop.

---

# 22. REQUIRED REPORT

Create:

```text
reports/pipeline-script/
WO-SCRIPT-11-R1-03b-batch-ledger-laptop-repair.md
```

Required sections:

```text
1. Gap summary from WO-SCRIPT-11
2. Files changed
3. 3,004 ledger implementation
4. Final status model
5. Resolution behavior
6. Cache/checkpoint behavior
7. Resume behavior
8. CLI controls
9. Dry-run behavior
10. Progress/summary behavior
11. Tests
12. Exact laptop commands
13. Full live batch executed = NO
14. LLM/OpenRouter calls = 0
15. FINAL READINESS DECISION
```

---

# 23. SUCCESS CONDITIONS

This WO succeeds only if:

```text
full registry denominator = 3004
one mutually exclusive final status per entity
UNMATCHED supported
AMBIGUOUS supported
WRONG_ENTITY supported
cache deletion instructions removed
valid cache reused
checkpoint resume works
--limit works
--manifest works
--retry-failed works
--dry-run works without network
exact laptop commands documented
all tests pass
full live batch NOT executed
```

Then report exactly:

```text
WO-SCRIPT-11-R1 STATUS: PASS
03b SCRIPT STATUS: READY
LIVE WIKIDATA BATCH EXECUTED: NO
READY_FOR_LAPTOP_03B_BATCH: YES
```

---

# 24. FAIL CONDITIONS

If the ledger still only covers QID-bearing entities,
or if resume requires deleting cache/checkpoint,
or if FAILED-only retry/subset execution is missing:

```text
WO-SCRIPT-11-R1 STATUS: FAIL
03b SCRIPT STATUS: NOT READY
READY_FOR_LAPTOP_03B_BATCH: NO
```

No PARTIAL PASS.

---

# 25. STRICT AGENT CONSTRAINTS

```text
ONE coding agent
ONE writer
NO subagents
NO recursive task spawning
NO parallel writers
NO LLM
NO OpenRouter
NO full live Wikidata batch
NO cache deletion
NO 03a changes
NO 03c–21 changes
NO DB migration
NO Cesium changes
```

---

# 26. OMP EXECUTION PROMPT

Repair WO-SCRIPT-11 with the minimum changes required for true laptop batch readiness.

The final 03b registry ledger must cover all 3,004 HA entities, even though only the QID-bearing subset makes Wikidata API calls.

Add/verify these final statuses:

```text
COMPLETE
UNMATCHED
AMBIGUOUS
WRONG_ENTITY
FAILED
SKIPPED_CACHE_VALID
```

Do not delete existing cache/checkpoint.

Normal rerun must resume automatically and reuse valid current cache.

Implement/verify actual working CLI controls for:

```text
--limit
--offset
--manifest
--retry-failed
--dry-run
```

Provide exact tested laptop commands for:

```text
one entity
first 10
full dry-run
full batch
resume
FAILED-only retry
manifest subset
```

Do not run the full live batch in OMP.

Do not modify 03a or 03c–21.

Do not use LLM/OpenRouter.

Successful completion requires exactly:

```text
WO-SCRIPT-11-R1 STATUS: PASS
03b SCRIPT STATUS: READY
LIVE WIKIDATA BATCH EXECUTED: NO
READY_FOR_LAPTOP_03B_BATCH: YES
```

**MAKE THE LEDGER 3,004-WIDE, KEEP CACHE/RESUME INTACT, ADD PRACTICAL SUBSET/RETRY CONTROLS, THEN STOP.**
