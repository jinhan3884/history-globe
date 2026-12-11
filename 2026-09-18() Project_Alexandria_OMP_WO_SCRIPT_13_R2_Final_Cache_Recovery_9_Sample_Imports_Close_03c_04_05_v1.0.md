# Project Alexandria / History Atlas
## OMP WO-SCRIPT-13-R2 — FINAL CACHE RECOVERY + 9 SAMPLE IMPORTS + CLOSE 03c/04/05

**Priority:** FINAL / BLOCKING BEFORE 06  
**Type:** Last bounded repair and verification  
**Targets:** 25 cache-collision recovery cases + 04 structured import sample QA  
**Execution model:** Repair only what is already identified, verify, close, stop.  
**This is the FINAL pre-06 work order.**  
**Do NOT broaden scope.**  
**Do NOT rerun the 3,004-entity OHM batch.**  
**Do NOT start 06a/06b/06c in this WO.**  
**Do NOT use LLM/OpenRouter.**

---

# 0. CURRENT STATE

Already accepted:

```text
Rajputana apparent wrong-QID issue = RESOLVED
Registry QID consistency scan = PASS
03c cache-key code = FIXED
03c query IDs = 3,004 unique
04 structured metadata import code = PATCHED
05 WRONG_ENTITY regression = PASS
```

Remaining work only:

```text
A. Recover the 25 historical cache-collision losses from the old 2,979-file batch
B. Run real structured-import QA:
   3 Wikipedia + 3 Wikidata + 3 OHM files
C. Close 03c / 04 / 05
```

Nothing else.

---

# 1. STRICT SCOPE

Allowed:

```text
03c active cache migration/recovery
03c collision inventory
up to 25 targeted OHM recollections ONLY if local recovery is impossible
04 sample import verification
small repair to 04 only if sample import proves a concrete defect
05 regression re-run only
reports/tests
```

Forbidden:

```text
full 3,004 OHM rerun
03a rerun
03b rerun
new semantic QA campaign
new registry-wide remapping
pipeline redesign
06–21 execution
Cesium changes
DB migration
KG redesign
new feature development
```

---

# 2. TASK A — IDENTIFY THE EXACT 25 COLLISION LOSSES

Using the old-format cache and the new unique queryId logic, generate the exact affected entity list.

For each affected HA entity record:

```text
haEntityId
registryName
qid
oldCacheKey
oldCachePath
newQueryId
newQuerySignature
newCachePath
collisionGroupId
collisionReason
```

Collision reasons may include:

```text
SHARED_QID_OLD_KEY
NAME_SLUG_COLLISION
```

Required:

```text
exact affected count = 25 lost cache identities
```

If the actual number differs, explain it deterministically.

Do NOT guess from summary counts.

---

# 3. LOCAL RECOVERY FIRST

For each affected entity:

First try to recover from existing local artifacts:

```text
old OHM cache
checkpoint
batch ledger
query metadata
saved raw response
prior temporary output
```

Local reuse is allowed ONLY if the payload can be proven to belong to the exact current query.

Required identity proof:

```text
haEntityId matches
querySignature matches current query
or
the exact old query inputs are provably identical to the current query
```

Do NOT copy one shared-QID payload to multiple entities merely because QID matches.

---

# 4. TARGETED RECOLLECTION ONLY WHEN NECESSARY

If local data cannot reconstruct the exact entity/query result:

```text
re-query ONLY that affected entity
```

Maximum:

```text
25 targeted entities
```

Expected:

```text
as few as necessary
```

Hard prohibition:

```text
NO full batch rerun
NO broad subset rerun
```

Use current safe settings:

```text
OHM endpoint
bbox
querySignature
timeout
retry
request delay
```

---

# 5. ACTIVE CACHE IDENTITY AFTER RECOVERY

Current active cache must satisfy:

```text
3,004 HA entities
3,004 unique queryIds
3,004 unique active cache paths
0 different-query collisions
0 missing active cache
```

Because current queryId includes HA entity identity, each entity must have its own active cache identity.

Legacy cache files may remain archived or untouched, but they must NOT be treated as current active cache.

---

# 6. CACHE INVENTORY — FINAL

Create a final 3,004-row inventory:

```text
haEntityId
registryName
qid
queryStrategy
querySignature
activeCachePath
activeCacheExists
cacheFileHash
resultCount
finalStatus
recoveryMethod
```

`recoveryMethod`:

```text
UNCHANGED_EXISTING
LOCAL_MIGRATION
TARGETED_RECOLLECT
```

Required:

```text
rows = 3004
activeCacheExists = true for all 3004
duplicate activeCachePath = 0
duplicate haEntityId = 0
different querySignature sharing one path = 0
```

---

# 7. 03c FINAL STATUS RECONCILIATION

Final status ledger must still reconcile:

```text
COMPLETE_WITH_DATA
+ COMPLETE_NO_DATA
+ AMBIGUOUS_QUERY
+ FAILED
+ SKIPPED_CACHE_VALID
= 3004
```

Required:

```text
FAILED = 0
```

Do not alter semantic status merely because a cache was migrated.

---

# 8. TASK B — 04 REAL SAMPLE IMPORT QA

Run exactly:

```text
3 Wikipedia files
3 Wikidata files
3 OHM files
```

Use actual collected source files.

Total:

```text
9 sample imports
```

Do NOT use synthetic-only fixtures as the primary proof.

Tests/fixtures may supplement, but actual collected files are mandatory.

---

# 9. SAMPLE SELECTION

Choose deterministic samples.

Prefer:

```text
Wikipedia:
- one normal mapped entity
- one entity with alternate/complex title
- one edge case

Wikidata:
- one normal QID
- one historical polity
- one edge case

OHM:
- one QID_NAME_BBOX result
- one NAME_ALIAS_BBOX zero-result
- one additional representative entity
```

Document exact files used.

---

# 10. IMPORT DESTINATION

Do NOT contaminate production raw-store state during QA.

Use:

```text
temporary QA destination
or
test-specific store/manifest
```

unless the existing 04 CLI has a safe dry-run/test mode.

The goal is to prove import behavior, not perform the full production import yet.

---

# 11. REQUIRED FIELDS — WIKIPEDIA SAMPLE

For each of 3 Wikipedia imports verify:

```text
haEntityId
sourceType = wikipedia
sourceEntityKey / title
fetchedAt
revision/version if present
checksum
raw path
collectorVersion if present
```

Critical:

```text
haEntityId comes from structured metadata
NOT from filename inference
```

---

# 12. REQUIRED FIELDS — WIKIDATA SAMPLE

For each of 3 Wikidata imports verify:

```text
haEntityId
sourceType = wikidata
sourceEntityKey = QID
qid
fetchedAt
revision/version if present
checksum
raw path
```

Critical:

```text
QID and haEntityId are preserved independently
```

---

# 13. REQUIRED FIELDS — OHM SAMPLE

For each of 3 OHM imports verify:

```text
haEntityId
sourceType = ohm
sourceEntityKey / queryId
queryStrategy
querySignature
endpoint
bbox if stored
fetchedAt
checksum
raw path
```

Critical:

```text
OHM import does NOT require QID
```

---

# 14. 04 MANIFEST VERIFICATION

After each sample import verify manifest row contains:

```text
haEntityId
sourceType
sourceEntityKey
checksum
rawPath
source provenance
```

plus source-specific identity.

No filename-derived authoritative identity when structured metadata exists.

---

# 15. 04 IDEMPOTENCE TEST

Re-import all 9 samples once.

Required:

```text
same source identity + same checksum
→ no duplicate manifest rows
→ no duplicate raw records
```

Report:

```text
9/9 idempotent
```

---

# 16. LEGACY METADATA BEHAVIOR

Perform ONE controlled negative test:

```text
structured haEntityId missing
```

Required behavior:

```text
LEGACY_METADATA_MISSING
or equivalent explicit rejection/legacy path
```

Do NOT silently infer authoritative HA identity from filename.

---

# 17. TASK C — 05 REGRESSION ONLY

Do NOT redesign 05.

Re-run only the relevant regression checks:

```text
WRONG_ENTITY can be emitted
OHM-only source can be represented without QID
source-only records are preserved
no second-source gate
```

Required:

```text
PASS
```

---

# 18. TARGETED TESTS

Required targeted tests:

```text
1. all 3004 active cache identities resolve
2. duplicate active cache path = 0
3. shared QID entities have different active cache paths
4. old name-slug collision entities have different active cache paths
5. targeted recovered cache matches its querySignature
6. Wikipedia structured import
7. Wikidata structured import
8. OHM structured import with QID
9. OHM structured import without QID
10. 9-sample idempotence
11. missing metadata does not silently infer HA ID
12. WRONG_ENTITY regression
13. source-only preservation
```

Then run all repository tests.

Report:

```text
targeted tests: X/X PASS
all repository tests: Y/Y PASS
```

---

# 19. REQUIRED OUTPUT FILES

Create:

```text
reports/pipeline-script/
WO-SCRIPT-13-R2-final-cache-recovery-9-sample-imports.md

reports/pipeline-script/
03c-collision-25-exact-list.json

reports/pipeline-script/
03c-final-active-cache-inventory.json

reports/pipeline-script/
03c-cache-recovery-summary.json

reports/pipeline-script/
04-nine-sample-import-results.json

reports/pipeline-script/
05-final-regression-results.json
```

---

# 20. REQUIRED REPORT STRUCTURE

Final report must contain:

```text
1. Exact affected collision list
2. Recovery method per affected entity
3. Targeted recollection count
4. Final 3,004 active cache inventory summary
5. Duplicate/collision checks
6. Final 03c ledger reconciliation
7. Wikipedia 3-sample import results
8. Wikidata 3-sample import results
9. OHM 3-sample import results
10. 9-sample idempotence result
11. Missing-metadata negative test
12. 05 regression results
13. Targeted tests
14. All repository tests
15. Full OHM rerun = NO
16. 06 execution = NO
17. LLM/OpenRouter = 0
18. FINAL CLOSURE
```

---

# 21. PASS CONDITIONS — 03c

ALL required:

```text
3004 entity inventory rows
3004 active cache identities
3004 active cache paths
0 missing active cache
0 duplicate active cache path
0 different-query collision
FAILED = 0
all 25 historical collision losses resolved
full OHM rerun = NO
```

Then:

```text
03c FINAL STATUS: CLOSED
```

---

# 22. PASS CONDITIONS — 04

ALL required:

```text
3/3 Wikipedia actual imports PASS
3/3 Wikidata actual imports PASS
3/3 OHM actual imports PASS
9/9 structured haEntityId/source identity preserved
9/9 idempotence PASS
filename not authoritative when metadata exists
missing structured metadata handled explicitly
```

Then:

```text
04 SCRIPT STATUS: READY
```

---

# 23. PASS CONDITIONS — 05

Required:

```text
WRONG_ENTITY regression PASS
OHM-without-QID preservation PASS
source-only preservation PASS
no second-source gate
```

Then:

```text
05 SCRIPT STATUS: READY
```

---

# 24. FINAL SUCCESS STATE

If all above pass, print EXACTLY:

```text
WO-SCRIPT-13-R2 STATUS: PASS
25 CACHE COLLISION LOSSES: RESOLVED
03c ACTIVE CACHE: 3004 / 3004
03c CACHE COLLISIONS: 0
03c FINAL STATUS: CLOSED
04 REAL SAMPLE IMPORTS: 9 / 9 PASS
04 IDEMPOTENCE: PASS
04 SCRIPT STATUS: READY
05 FINAL REGRESSION: PASS
05 SCRIPT STATUS: READY
OHM FULL RERUN EXECUTED: NO
06 PIPELINE EXECUTED: NO
READY_FOR_SOURCE_NORMALIZATION_06A_06B_06C: YES
```

At that point:

```text
STOP.
Do not create another repair task.
Do not continue auditing 03c/04/05.
The next work item is 06a/06b/06c.
```

---

# 25. FAIL CONDITIONS

Fail only if one of these concrete blockers remains:

```text
missing active cache for any HA entity
different query signatures share one active cache path
one of 9 real sample imports loses structured identity
04 silently uses filename as authoritative HA identity
05 WRONG_ENTITY/source-only regression fails
```

Then report ONLY the exact failing item(s).

Do NOT start another general audit.

Do NOT broaden scope.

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
NO full OHM rerun
MAX targeted OHM recollections = 25
NO 03a rerun
NO 03b rerun
NO 06–21 execution
NO DB migration
NO Cesium changes
NO architecture redesign
```

---

# 27. OMP EXECUTION PROMPT

This is the FINAL pre-06 repair.

Do only two operational tasks plus one regression check:

```text
A. Recover the exact 25 historical 03c cache-collision losses.
   Use local migration first.
   Targeted OHM recollection only when exact local recovery is impossible.
   Never rerun the full 3,004 batch.

B. Run 9 actual structured-import QA samples through 04:
   3 Wikipedia
   3 Wikidata
   3 OHM
   Verify structured haEntityId/source identity and idempotence.

C. Re-run 05 WRONG_ENTITY/source-only regressions.
```

Required final active-cache state:

```text
3004 entities
3004 unique active cache paths
0 missing
0 collisions
FAILED = 0
```

Do not start 06.

Do not redesign anything.

Do not use LLM/OpenRouter.

Successful completion requires exactly:

```text
WO-SCRIPT-13-R2 STATUS: PASS
25 CACHE COLLISION LOSSES: RESOLVED
03c ACTIVE CACHE: 3004 / 3004
03c CACHE COLLISIONS: 0
03c FINAL STATUS: CLOSED
04 REAL SAMPLE IMPORTS: 9 / 9 PASS
04 IDEMPOTENCE: PASS
04 SCRIPT STATUS: READY
05 FINAL REGRESSION: PASS
05 SCRIPT STATUS: READY
OHM FULL RERUN EXECUTED: NO
06 PIPELINE EXECUTED: NO
READY_FOR_SOURCE_NORMALIZATION_06A_06B_06C: YES
```

**THIS IS THE LAST PRE-06 TASK. RECOVER THE 25 CACHE IDENTITIES, PROVE 9 REAL IMPORTS, CLOSE 03c/04/05, AND STOP.**
