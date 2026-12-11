# Project Alexandria / History Atlas
## OMP WO-SCRIPT-13-R1 — FIX CACHE IDENTITY + SOURCE METADATA IMPORT + WRONG-QID REGRESSION

**Priority:** HIGH / FINAL PRE-06 REPAIR  
**Type:** Minimal corrective repair before source normalization  
**Targets:** 03c cache identity, 04 raw-source import metadata, 05 wrong-entity regression  
**Execution model:** Audit → minimal repair → targeted verification  
**Do NOT rerun the 3,004-entity OHM batch.**  
**Do NOT start 06a/06b/06c.**  
**Do NOT redesign the pipeline.**  
**Do NOT use LLM/OpenRouter.**

---

# 0. PURPOSE

WO-SCRIPT-13 showed that the 03c batch itself completed successfully:

```text
Total entities:          3,004
COMPLETE_WITH_DATA:      1,326
COMPLETE_NO_DATA:        1,678
FAILED:                  0
```

But three concrete issues remain before 06:

```text
1. At least one apparent wrong QID mapping:
   Rajputana → Q83891 → Persia/Sasanian-related OHM object

2. 3,004 HA entities but 2,979 OHM cache files:
   23 same-QID groups + 2 name-slug collisions

3. 04 --import-dir currently relies on filename/sourceId
   instead of authoritative structured source metadata
```

This WO fixes only those three issues.

---

# 1. STRICT SCOPE

Allowed:

```text
03c cache key / cache filename logic
03c cache migration or reindex helper
03c cache/entity inventory
04_store_raw_sources.ts
05_resolve_entities.ts
05-specific regression tests
registry/QID mapping correction only if evidence proves it wrong
```

Forbidden:

```text
full OHM recollection
Wikipedia recollection
Wikidata recollection
06–21 execution
Cesium changes
KG redesign
SpatialState redesign
DB migration
pipeline architecture redesign
```

---

# 2. TASK A — WRONG-QID VALIDATION

Investigate the Rajputana case from the actual local project data.

Verify:

```text
HA entity: Rajputana
current QID
registry source of that QID
Wikidata cache record if present
Wikipedia mapping if present
OHM returned object
```

Determine whether the QID is:

```text
CORRECT
WRONG_ENTITY
AMBIGUOUS
```

Do not infer from labels alone.

Use actual stored source metadata.

---

# 3. WRONG-QID REPAIR

If Rajputana's current QID is proven wrong:

```text
mark the mapping as WRONG_ENTITY
```

Then either:

```text
A. replace it with a verified correct QID
or
B. set QID to null/untrusted if no verified replacement exists
```

Do NOT invent a QID.

Preserve provenance explaining:

```text
old QID
reason rejected
replacement QID if any
evidence source
```

---

# 4. WRONG-QID REGISTRY SCAN

Do a lightweight registry-wide consistency scan for the same defect class.

Check all entities with trusted QIDs for obvious contradictions between:

```text
registryName
stored Wikidata label/aliases
Wikipedia title if available
OHM wikidata tag / object name if available
```

This is NOT a full semantic remapping project.

Only identify:

```text
obvious high-confidence wrong mappings
```

Output:

```text
CONFIRMED_OK
WRONG_ENTITY
NEEDS_MANUAL_REVIEW
```

Do not mass-change uncertain mappings.

---

# 5. TASK B — CACHE IDENTITY RULE

Current physical cache identity must NOT depend only on:

```text
QID
or
name slug
```

because different HA entities can share:

```text
same QID
same/similar slug
different bbox
different querySignature
```

The physical cache key must be unique per actual query contract.

Preferred identity:

```text
haEntityId + querySignature
```

or:

```text
querySignature alone
```

if guaranteed unique and traceable.

---

# 6. REQUIRED CACHE KEY CONTRACT

A cache filename/key must uniquely reflect the actual query identity.

Required uniqueness inputs already represented in querySignature:

```text
haEntityId
qid if present
normalized name
query strategy
bbox
endpoint
query strategy version
```

Hard rule:

```text
different querySignature
→ different physical cache file
```

No exceptions.

---

# 7. CACHE COLLISION REPAIR

Audit all 3,004 entity rows.

Identify:

```text
same-QID groups
name-slug collisions
same physical path used by different querySignature
```

For each collision:

```text
create unique cache destination
preserve existing payload if valid
do not call OHM again unless the existing payload is insufficient
```

Prefer local migration/reindexing.

---

# 8. NO FULL OHM RECOLLECTION

Hard rule:

```text
OHM full API rerun = FORBIDDEN
```

Allowed only if one specific entity lacks a recoverable valid payload:

```text
targeted single-entity recollection
```

If such a case exists, report it explicitly.

Maximum targeted recollections:

```text
5 entities
```

Default expected:

```text
0
```

---

# 9. REQUIRED POST-REPAIR CACHE INVENTORY

Build a fresh inventory for all 3,004 HA entities:

```text
haEntityId
registryName
qid
queryStrategy
querySignature
cachePath
cacheExists
cacheFileHash
resultCount
finalStatus
```

Required assertions:

```text
rows = 3004
duplicate haEntityId = 0
unresolved cachePath = 0
different querySignature sharing one physical cache = 0
```

---

# 10. PHYSICAL CACHE FILE COUNT

Do NOT require:

```text
cache files = 3004
```

if multiple HA entities genuinely have identical querySignature and intentionally share an immutable identical payload.

Instead require:

```text
unique querySignature count
=
unique physical cache identity count
```

and:

```text
no collision between different query signatures
```

If all 3,004 query signatures are unique, then cache file count must be 3,004.

Report the actual number.

---

# 11. TASK C — 04 STRUCTURED METADATA IMPORT

Audit and patch:

```text
04_store_raw_sources.ts
```

Current production import must NOT rely on filename as the authoritative source identity.

For each imported JSON, read structured metadata from inside the file.

---

# 12. REQUIRED IMPORTED METADATA

Preserve, where available:

```text
haEntityId
sourceType
sourceEntityKey
qid
wikipediaTitle
queryStrategy
querySignature
endpoint/source URL
fetchedAt
revision/version
checksum
original file path
```

Source-specific fields may be null where not applicable.

---

# 13. SOURCE TYPES

04 must correctly ingest:

```text
Wikipedia
Wikidata
OHM
```

and preserve their identities independently.

No assumption that:

```text
Wikidata exists
QID exists
Wikipedia exists
```

for every HA entity.

---

# 14. AUTHORITATIVE ENTITY ID

For project linkage:

```text
HA haEntityId is authoritative
```

The filename is only a storage artifact.

Do not use filename as entity identity when internal structured metadata exists.

---

# 15. IMPORT FALLBACK RULE

If a legacy file lacks structured metadata:

```text
do NOT silently guess haEntityId from filename
```

Instead classify:

```text
LEGACY_METADATA_MISSING
```

or use a deterministic explicitly documented legacy mapping only if already defined by the project.

No fuzzy matching.

---

# 16. 04 MANIFEST REQUIREMENT

After import, manifest must contain:

```text
haEntityId
sourceType
sourceEntityKey
checksum
raw file path
source provenance
```

and source-specific identity fields where available.

---

# 17. 04 IDEMPOTENCE

Re-importing the same file must be deterministic.

Required:

```text
same source identity + same checksum
→ no duplicate manifest row
```

If payload changes:

```text
archive/version according to current 04 behavior
```

Do not redesign archive semantics.

---

# 18. 04 SAMPLE IMPORT VERIFICATION

Run sample imports only:

```text
3 Wikipedia files
3 Wikidata files
3 OHM files
```

For each verify:

```text
correct haEntityId
correct sourceType
correct external identity
checksum
manifest row
raw path
```

No full production import in this WO unless it is purely local and trivial.

---

# 19. TASK D — 05 WRONG_ENTITY REGRESSION

Ensure 05 can consume the repaired Rajputana case.

Add or verify a regression test:

```text
wrong external identity
→ WRONG_ENTITY
```

The test must prove that a source record whose QID clearly belongs to another historical entity is not promoted to:

```text
CONFIRMED
PROBABLE
```

---

# 20. 05 SOURCE-UNION PRESERVATION

Reconfirm:

```text
Wikipedia-only
Wikidata-only
OHM-only
HA-KG-only
multi-source
```

remain representable.

No second-source requirement.

No intersection gate.

No QID requirement for OHM.

---

# 21. TESTS

Required targeted tests:

```text
A. different querySignature → different cache path
B. same QID + different bbox → different cache path
C. same/similar name slug + different entity → different cache path
D. legacy no-signature cache migration
E. cache inventory reconciliation
F. Wikipedia structured metadata import
G. Wikidata structured metadata import
H. OHM structured metadata import
I. import idempotence
J. manifest preserves haEntityId
K. WRONG_ENTITY regression
L. source-only entity preservation
```

Then run all repository tests.

Report:

```text
targeted tests: X/X PASS
all tests: Y/Y PASS
```

---

# 22. REQUIRED OUTPUT FILES

Create:

```text
reports/pipeline-script/
WO-SCRIPT-13-R1-cache-identity-source-metadata-wrong-qid.md

reports/pipeline-script/
03c-cache-inventory-after-r1.json

reports/pipeline-script/
03c-cache-collision-reconciliation.json

reports/pipeline-script/
wrong-qid-review.json

reports/pipeline-script/
04-structured-import-sample-results.json

reports/pipeline-script/
05-wrong-entity-regression-results.json
```

---

# 23. REQUIRED REPORT STRUCTURE

The report must include:

```text
1. Rajputana QID investigation
2. Any other high-confidence wrong-QID findings
3. Cache identity root cause
4. Cache-key repair
5. Collision migration results
6. 3,004-row cache inventory
7. Unique querySignature vs physical cache count
8. 04 structured metadata import repair
9. Wikipedia/Wikidata/OHM sample imports
10. 04 manifest validation
11. 05 WRONG_ENTITY regression
12. Source-union regression
13. Targeted tests
14. All tests
15. OHM full rerun = NO
16. 06 execution = NO
17. LLM/OpenRouter = 0
18. FINAL READINESS
```

---

# 24. PASS CONDITIONS — WRONG QID

Required:

```text
Rajputana mapping disposition explicitly resolved
no known wrong QID left silently trusted
wrong mappings marked WRONG_ENTITY or replaced with verified mapping
uncertain cases isolated as NEEDS_MANUAL_REVIEW
```

---

# 25. PASS CONDITIONS — CACHE IDENTITY

Required:

```text
3004 inventory rows
0 missing entity rows
0 different-querySignature physical collisions
cache identity traceable to HA entity/query
existing valid cache reused where possible
no full OHM rerun
```

---

# 26. PASS CONDITIONS — 04

Required:

```text
filename no longer authoritative identity
structured haEntityId preserved
Wikipedia sample import PASS
Wikidata sample import PASS
OHM sample import PASS
manifest metadata complete
idempotence PASS
```

---

# 27. PASS CONDITIONS — 05

Required:

```text
WRONG_ENTITY regression PASS
source-only preservation PASS
no second-source gate
no QID requirement for OHM
```

---

# 28. FINAL SUCCESS STATE

Only if all pass:

```text
WO-SCRIPT-13-R1 STATUS: PASS
WRONG-QID HANDLING: PASS
03c CACHE IDENTITY: PASS
03c FINAL STATUS: CLOSED
04 STRUCTURED IMPORT: PASS
04 SCRIPT STATUS: READY
05 WRONG_ENTITY REGRESSION: PASS
05 SCRIPT STATUS: READY
OHM FULL RERUN EXECUTED: NO
READY_FOR_SOURCE_NORMALIZATION_06A_06B_06C: YES
```

---

# 29. FAIL CONDITIONS

Fail if any remain:

```text
different querySignature still shares same cache file
name slug still controls authoritative cache identity
same QID still causes unintended overwrite
04 still derives entity identity from filename when metadata exists
Rajputana wrong-QID case remains unresolved
05 promotes known wrong external identity to CONFIRMED/PROBABLE
```

Then report:

```text
WO-SCRIPT-13-R1 STATUS: FAIL
READY_FOR_SOURCE_NORMALIZATION_06A_06B_06C: NO
```

Do not broaden scope.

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

Perform one final narrow repair before source normalization.

Do NOT rerun the full OHM batch.

Fix only these three areas:

```text
1. Validate and resolve the Rajputana wrong-QID case.
   Scan only for other obvious high-confidence wrong-QID mappings.

2. Replace unsafe 03c physical cache identity.
   Different querySignature must never share one physical cache file.
   Migrate/reindex existing valid cache locally where possible.
   Do not recollect OHM unless a specific payload is unrecoverable.

3. Fix 04 import so internal structured metadata is authoritative.
   Preserve haEntityId and source-specific identity for Wikipedia, Wikidata, OHM.
   Filename is not authoritative identity.
```

Then verify 05 with a WRONG_ENTITY regression.

Do not start 06.

Do not redesign anything else.

Successful completion requires exactly:

```text
WO-SCRIPT-13-R1 STATUS: PASS
WRONG-QID HANDLING: PASS
03c CACHE IDENTITY: PASS
03c FINAL STATUS: CLOSED
04 STRUCTURED IMPORT: PASS
04 SCRIPT STATUS: READY
05 WRONG_ENTITY REGRESSION: PASS
05 SCRIPT STATUS: READY
OHM FULL RERUN EXECUTED: NO
READY_FOR_SOURCE_NORMALIZATION_06A_06B_06C: YES
```

**FIX IDENTITY, NOT COLLECTION. PRESERVE SOURCE METADATA. VERIFY WRONG_ENTITY. THEN MOVE TO 06.**
