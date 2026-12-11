# Project Alexandria / History Atlas
## OMP WO-SCRIPT-12-R3-1 — BBOX WIRING DIAGNOSTIC & REPAIR

**Priority:** HIGH / NARROW FIX  
**Type:** Diagnostic + minimal repair  
**Target:** HA spatial context → bbox extraction → 03c OHM query builder wiring  
**Primary file:** `scripts/history-pipeline/03c_collect_ohm.ts`  
**Execution model:** OMP diagnoses and patches only.  
**Do NOT run the full 3,004-entity OHM batch.**  
**Do NOT redesign query routing.**  
**Do NOT modify 03a, 03b, or 04–21.**  
**Do NOT use LLM/OpenRouter.**

---

# 0. CURRENT VERIFIED STATE

The following parts are already working and must NOT be redesigned:

```text
OHM endpoint = correct
QID gate = removed
non-QID routing = enabled
querySignature = generated
3,004 registry iteration = implemented
status model = implemented
```

The remaining defect is:

```text
HA entity
→ spatial context
→ bbox extraction
→ 03c query builder
```

is not producing bbox values.

Observed current output:

```text
bbox: null
queryStrategy: NAME_ONLY_SAFE
```

for multiple entities.

This WO fixes only that wiring.

---

# 1. CORE QUESTION

Find the exact reason why:

```text
HA entity with historical geometry/spatial state
```

results in:

```text
bbox = null
```

inside `03c_collect_ohm.ts`.

Do not guess.

Trace the runtime data path.

---

# 2. STRICT SCOPE

Allowed:

```text
03c_collect_ohm.ts
03c-specific spatial helper
03c-specific tests
03c-specific fixture
```

Only if necessary.

Forbidden:

```text
03a changes
03b changes
04–21 changes
polygon source edits
registry redesign
SpatialState redesign
DB migration
Cesium changes
query-status redesign
endpoint changes
LLM/OpenRouter
```

---

# 3. USE A KNOWN ENTITY WITH REAL SPATIAL DATA

Choose one entity that is known to exist in the HA spatial dataset.

Preferred diagnostic entity:

```text
Ainu
```

If Ainu cannot be matched to actual HA spatial data, choose another entity with:

```text
known haEntityId
known polygon/spatial state
known registry entry
```

The report must state which entity was used and why it is suitable.

---

# 4. TRACE THE COMPLETE DATA PATH

For the diagnostic entity, log and verify these steps in order:

```text
1. registry entity loaded
2. haEntityId
3. spatial-state dataset loaded
4. matching SpatialState count
5. matched SpatialState identifiers
6. geometry/polygon source path
7. geometry count
8. coordinate count
9. bbox calculated
10. bbox validated
11. bbox passed into query builder
12. queryStrategy selected
13. final OHM query generated
```

Do not skip any stage.

---

# 5. REQUIRED DIAGNOSTIC OUTPUT

For the chosen entity, produce a structured diagnostic like:

```json
{
  "haEntityId": "...",
  "registryName": "...",
  "qid": null,
  "spatialStateCount": 3,
  "spatialStateIds": ["...", "...", "..."],
  "geometryFound": true,
  "bboxCalculated": true,
  "bbox": {
    "south": 0,
    "west": 0,
    "north": 0,
    "east": 0
  },
  "queryStrategy": "NAME_ALIAS_BBOX",
  "queryContainsBBox": true
}
```

Actual values required.

No placeholders in the final report.

---

# 6. FIND THE ROOT CAUSE

Classify the root cause explicitly.

Examples:

```text
A. wrong file path
B. wrong entity ID join key
C. registry ID != SpatialState entity ID
D. spatial-state file not loaded in 03c runtime
E. geometry stored under unexpected field
F. geometry contains nested structure not handled
G. bbox helper never called
H. bbox computed but dropped before query builder
I. bbox computed but query builder ignores it
J. other — explain exactly
```

The report must name the actual cause.

---

# 7. ENTITY-ID JOIN VERIFICATION

Verify the exact join key between:

```text
registry entity
and
HA SpatialState / polygon data
```

Required:

```text
registry haEntityId
spatial-state entity reference
normalization/transformation if any
```

If IDs differ:

```text
document the mapping rule
```

Do NOT introduce fuzzy matching.

---

# 8. SPATIAL SOURCE PATH VERIFICATION

Report the exact file(s) or data source used by 03c to obtain spatial context.

For example:

```text
data/.../spatial-states.json
data/.../entity-spatial-index.json
```

Use actual repository paths.

Confirm:

```text
file exists
runtime reads it
expected entity is present
```

---

# 9. GEOMETRY SHAPE VERIFICATION

Inspect the actual geometry structure.

Support whatever the HA source actually uses:

```text
Polygon
MultiPolygon
Feature
FeatureCollection
nested coordinates
```

Do NOT assume a format not present in the repository.

If multiple SpatialStates exist, aggregate deterministically.

---

# 10. BBOX CALCULATION

Implement or repair bbox calculation using actual HA geometry.

Required result:

```text
south = min latitude
west  = min longitude
north = max latitude
east  = max longitude
```

Validate:

```text
south < north
west < east
-90 <= south/north <= 90
-180 <= west/east <= 180
```

---

# 11. MULTIPLE SPATIAL STATES

If the entity has multiple SpatialStates:

Preferred behavior:

```text
build one deterministic collection envelope covering all relevant states
```

OR use an existing repository-defined spatial aggregation rule.

Do not query per UI year.

Report:

```text
number of states aggregated
resulting bbox
```

---

# 12. QUERY BUILDER WIRING

After bbox is calculated, prove it is passed into the query builder.

Required final query form:

```text
nwr["name"~"..."](south,west,north,east);
```

or equivalent valid OHM Overpass syntax.

The report must show the actual final query excerpt.

---

# 13. STRATEGY NAME MUST MATCH REAL QUERY

If bbox is present:

```text
queryStrategy = NAME_ALIAS_BBOX
```

or QID equivalent.

If bbox is absent:

```text
do NOT label it *_BBOX
```

No fake strategy names.

---

# 14. QUERY SIGNATURE MUST INCLUDE BBOX

Verify:

```text
querySignature
```

changes when bbox changes.

Required tests:

```text
same bbox → same signature
changed bbox → changed signature
```

No need to redesign signature logic beyond this.

---

# 15. CACHE CONTRACT

After bbox repair, old cache generated without real bbox must become stale automatically.

Use current:

```text
queryStrategyVersion
querySignature
```

mechanism.

If necessary:

```text
bump queryStrategyVersion
```

Do NOT delete cache manually.

---

# 16. DEDICATED TESTS

Add/verify tests for:

```text
1. known HA entity resolves to SpatialState(s)
2. SpatialState geometry produces non-null bbox
3. Polygon bbox correct
4. MultiPolygon bbox correct if applicable
5. multiple SpatialStates aggregate correctly
6. bbox reaches query builder
7. generated query contains actual bbox
8. *_BBOX strategy only used when bbox present
9. bbox change changes querySignature
10. old no-bbox cache becomes stale
```

Report separately:

```text
03c bbox-specific tests: X/X PASS
all repository tests: Y/Y PASS
```

---

# 17. PREVIEW AFTER REPAIR

Run preview for the same diagnostic entity.

Required output:

```text
haEntityId
registryName
qid
spatialStateCount
bbox
queryStrategy
querySignature
queryPreview
endpoint
```

Acceptance:

```text
bbox != null
queryStrategy contains BBOX
queryPreview contains same bbox values
```

---

# 18. ONE LIVE NON-QID SMOKE ONLY

After preview passes, run exactly ONE live non-QID OHM request.

Use the same entity if suitable.

Required:

```text
qid = null
bbox != null
queryStrategy = NAME_ALIAS_BBOX
OHM endpoint correct
status = COMPLETE_WITH_DATA or COMPLETE_NO_DATA
```

Record:

```text
resultCount
elapsed
output path
```

Maximum live entities in this WO:

```text
1
```

---

# 19. FULL 3,004 DRY-RUN AFTER FIX

Run:

```text
npx tsx scripts/history-pipeline/03c_collect_ohm.ts --registry --dry-run
```

Required summary:

```text
totalRegistryEntities = 3004
qidSupportedQueryCount
nonQidSpatialQueryCount
nameOnlySafeQueryCount
ambiguousQueryCount
networkCalls = 0
reconciliation = 3004
```

Important:

```text
nonQidSpatialQueryCount
```

must count only entities whose actual generated query uses a bbox.

---

# 20. SUCCESS CRITERIA FOR SPATIAL COVERAGE

Do NOT require all 1,678 non-QID entities to have bbox.

Some entities may legitimately lack usable spatial context.

Required:

```text
nonQidSpatialQueryCount > 0
```

and the count must be truthful.

Entities without bbox may become:

```text
NAME_ONLY_SAFE
```

or:

```text
AMBIGUOUS_QUERY
```

depending on safety.

---

# 21. NO OVER-REPAIR

Do not attempt to solve:

```text
missing geometry in source data
poor historical coverage
OHM data sparsity
entity resolution redesign
temporal normalization
```

This WO fixes wiring only.

---

# 22. REQUIRED REPORT

Create:

```text
reports/pipeline-script/
WO-SCRIPT-12-R3-1-bbox-wiring-diagnostic-repair.md
```

Required sections:

```text
1. Diagnostic entity
2. Runtime data-path trace
3. Actual root cause
4. Spatial source path
5. Entity-ID join rule
6. Geometry structure
7. Bbox calculation
8. Query-builder wiring repair
9. Preview before/after
10. Query-signature behavior
11. Cache invalidation
12. Bbox-specific tests
13. All repository tests
14. One live non-QID smoke
15. Full 3,004 dry-run
16. Exact laptop commands
17. Full live batch executed = NO
18. LLM/OpenRouter = 0
19. FINAL DECISION
```

---

# 23. PASS CONDITIONS

ALL must be true:

```text
known HA entity resolves to spatial state(s)

bbox computed from real HA geometry

bbox passed to query builder

actual query contains bbox

strategy name matches real query

querySignature changes when bbox changes

old no-bbox cache becomes stale

bbox-specific tests pass

all repository tests pass

one non-QID live bbox smoke succeeds

full 3,004 dry-run reconciles

full live OHM batch NOT executed
LLM/OpenRouter = 0
```

Then report exactly:

```text
WO-SCRIPT-12-R3-1 STATUS: PASS
BBOX WIRING: FIXED
REAL HA SPATIAL CONTEXT: CONNECTED
NON-QID BBOX QUERY: PASS
QUERY SIGNATURE WITH BBOX: PASS
03C BBOX TESTS: PASS
FULL DRY-RUN 3004: PASS
LIVE OHM FULL BATCH EXECUTED: NO
READY_FOR_LAPTOP_03C_BATCH: YES
```

---

# 24. FAIL CONDITIONS

If the diagnostic entity still shows:

```text
spatialStateCount = 0
bbox = null
```

without proving the source itself lacks geometry,

or if bbox is computed but missing from the query,

then:

```text
WO-SCRIPT-12-R3-1 STATUS: FAIL
BBOX WIRING: NOT FIXED
READY_FOR_LAPTOP_03C_BATCH: NO
```

No PARTIAL PASS.

---

# 25. STRICT AGENT CONSTRAINTS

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

# 26. OMP EXECUTION PROMPT

Diagnose and repair ONLY the HA spatial-context → bbox → OHM query wiring.

Current observed defect:

```text
bbox = null
queryStrategy = NAME_ONLY_SAFE
```

for entities expected to have HA spatial data.

Use one known entity such as Ainu and trace:

```text
registry
→ haEntityId
→ SpatialState match
→ geometry source
→ bbox calculation
→ query builder
→ final query
```

Find the exact break.

Patch only that break.

Then prove:

```text
real HA geometry
→ real bbox
→ bbox inside OHM Overpass query
→ querySignature includes bbox
```

Add bbox-specific tests.

Run:

```text
one preview
one non-QID live bbox smoke
one full 3,004 dry-run
```

Do NOT run the full live OHM batch.

Successful completion requires exactly:

```text
WO-SCRIPT-12-R3-1 STATUS: PASS
BBOX WIRING: FIXED
REAL HA SPATIAL CONTEXT: CONNECTED
NON-QID BBOX QUERY: PASS
QUERY SIGNATURE WITH BBOX: PASS
03C BBOX TESTS: PASS
FULL DRY-RUN 3004: PASS
LIVE OHM FULL BATCH EXECUTED: NO
READY_FOR_LAPTOP_03C_BATCH: YES
```

**TRACE THE WIRE. FIND WHERE BBOX BECOMES NULL. FIX ONLY THAT CONNECTION. PROVE REAL HA GEOMETRY REACHES THE FINAL OHM QUERY.**
