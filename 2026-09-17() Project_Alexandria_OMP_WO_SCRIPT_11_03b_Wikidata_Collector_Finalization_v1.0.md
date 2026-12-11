# Project Alexandria / History Atlas
## OMP WO-SCRIPT-11 — 03b WIKIDATA COLLECTOR FINALIZATION FOR LAPTOP BATCH EXECUTION

**Priority:** HIGH  
**Type:** Script authoring / readiness only  
**Target:** `03b_collect_wikidata.ts`  
**Execution model:** OMP writes/tests the script; the HUMAN runs the real batch later on the laptop.  
**Do NOT run the full Wikidata batch in this WO.**  
**Do NOT use LLM/OpenRouter.**

---

# 0. PURPOSE

03a Wikipedia collection is operationally complete.

Current Wikipedia handling:

```text
WIKIPEDIA_VALID              2,067
WIKIPEDIA_QUALITY_EXCEPTION     11
NO/UNRESOLVED_WIKIPEDIA        926
TOTAL                         3,004
```

The 11 quality-exception entities must not block the next source collection stage.

Wikidata is an independent source in the History Atlas source union:

```text
Wikipedia
∪ Wikidata
∪ History Atlas KG
∪ OHM
```

Therefore 03b must collect Wikidata independently for all 3,004 registry entities where deterministic Wikidata resolution is possible.

This WO prepares the 03b script only.

The actual batch will be run manually on the user's laptop.

---

# 1. STRICT SCOPE

Primary file:

```text
scripts/history-pipeline/03b_collect_wikidata.ts
```

Allowed supporting files ONLY if needed:

```text
03b-specific helper
03b-specific types
03b-specific tests
03b-specific CLI wrapper
03b-specific checkpoint/status schema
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
KG/K2/K3/K4/K5
database architecture
polygon data
```

---

# 2. IMPORTANT: SCRIPT AUTHORING ONLY

This WO must NOT execute the real 3,004-entity batch.

Allowed execution inside OMP:

```text
TypeScript compile/typecheck
unit tests
fixture-based tests
small local mock tests
CLI --help
dry-run
no-network validation
```

Not allowed:

```text
full Wikidata API collection
3,004-entity live run
long-running live batch
OpenRouter
LLM extraction
```

The human will execute the real command later on the laptop.

---

# 3. FIRST STEP — AUDIT EXISTING 03b

Do NOT rewrite blindly.

Inspect the existing implementation and report:

```text
current entry path
current exported functions
current CLI arguments
input registry path
cache path
checkpoint path
output path
Wikidata API endpoint
QID lookup flow
cache validity logic
retry logic
backoff logic
pacing/delay logic
resume behavior
status values
```

Known earlier implementation characteristics included:

```text
wbgetentities
cache-first
revision-aware behavior
```

But the current repository is authoritative.

If an item is already correctly implemented:

```text
KEEP IT
```

Do not rewrite working code unnecessarily.

---

# 4. SOURCE SEMANTICS

03b is a RAW WIKIDATA COLLECTION STEP.

It must preserve source content broadly enough for later normalization.

Do NOT apply downstream historical relevance filtering here.

03b should collect source records; later steps decide historical relevance.

No arbitrary PID whitelist may act as an admission gate.

If a bounded property subset is required for API mechanics, the script must clearly distinguish:

```text
core entity metadata
claims
labels/descriptions/aliases
sitelinks
```

and must not silently discard source data needed by later stages.

Preferred policy:

```text
fetch complete entity JSON from Wikidata wbgetentities
and store the raw relevant entity payload
```

where practical.

---

# 5. AUTHORITATIVE INPUT

Primary batch denominator:

```text
3,004 History Atlas registry entities
```

Use existing HA entity IDs as the authoritative internal entity key.

QID is an external reference.

Never replace HA entity identity with Wikidata identity.

Each output/status record must preserve:

```text
haEntityId
registryName
qid if available
```

---

# 6. ENTITY RESOLUTION POLICY

Use deterministic identity evidence only.

Preferred order:

```text
existing confirmed/probable QID mapping
→ registry-linked QID
→ previously resolved external reference
```

Do NOT invent a QID through broad fuzzy matching inside 03b.

If no trustworthy QID exists:

```text
UNMATCHED
```

If identity is ambiguous:

```text
AMBIGUOUS
```

If a known mapping is explicitly wrong:

```text
WRONG_ENTITY
```

03b is collection, not speculative entity matching.

---

# 7. REQUIRED FINAL STATUS MODEL

Normalize batch status to:

```text
COMPLETE
UNMATCHED
AMBIGUOUS
WRONG_ENTITY
FAILED
SKIPPED_CACHE_VALID
```

Optional internal retry state:

```text
RETRY_PENDING
```

but final checkpoint must resolve it before batch completion.

Do NOT silently count unmatched entities as failures.

---

# 8. REQUIRED OUTPUT PER ENTITY

For a successful Wikidata entity, store at minimum:

```text
schemaVersion
collectorVersion
haEntityId
registryName
qid
fetchedAt
wikidataRevisionId / lastrevid if available
entity:
  id
  type
  labels
  descriptions
  aliases
  claims
  sitelinks
```

Preserve enough raw data for later scripts:

```text
06a_normalize_wikidata.ts
07_normalize_temporal.ts
08_build_historical_timeline.ts
09_slice_to_atlas_intervals.ts
```

Do NOT flatten away qualifiers/references needed downstream.

---

# 9. CLAIM PRESERVATION

For each Wikidata claim, preserve the raw structure needed for:

```text
main snak
property ID
datatype
datavalue
rank
qualifiers
qualifier order if present
references
statement ID
```

Do not reduce a statement to:

```text
property → scalar value
```

at collection time.

That belongs in normalization.

---

# 10. CACHE VALIDITY

A cache may be skipped only when it is valid under the current collector contract.

At minimum check:

```text
schemaVersion
collectorVersion
qid identity
readable JSON
collection-complete marker/status
```

If revision checking is implemented, use it consistently.

Do NOT silently accept:

```text
partial files
invalid JSON
wrong QID
old incompatible schema
FAILED output
```

as valid cache.

---

# 11. CHECKPOINT / RESUME

The laptop batch may run for hours.

The script MUST be safely resumable.

After each entity, write/update checkpoint status.

Required checkpoint fields:

```text
haEntityId
registryName
qid
status
attemptCount
lastAttemptAt
outputPath
errorCode if any
errorMessage if any
```

If the process is interrupted at entity N:

```text
restart
→ skip valid COMPLETE cache
→ continue remaining entities
```

No full restart requirement.

---

# 12. RETRY / BACKOFF

Implement actual retry behavior.

Do not leave dead constants such as unused:

```text
MAX_RETRIES
delayMs
```

Retry transient conditions such as:

```text
HTTP 429
HTTP 5xx
network timeout
connection reset
temporary DNS/network failure
```

Do NOT endlessly retry permanent failures.

Recommended bounded behavior:

```text
attempt 1
retry with backoff
retry with backoff
final failure → FAILED
continue next entity
```

Use `Retry-After` when the API returns it.

---

# 13. REQUEST PACING

Do not hammer Wikidata.

Provide configurable pacing, e.g.:

```text
--delay-ms
```

with a conservative default.

If batching multiple QIDs in one `wbgetentities` request is already safely implemented, it may be retained.

If batching is introduced, it must still preserve:

```text
per-entity output
per-entity checkpoint
per-entity status
resume safety
```

Do not optimize throughput at the expense of recoverability.

---

# 14. BATCH SIZE / OPTIONAL RANGE CONTROL

The laptop operator must be able to run subsets.

Provide one or more of:

```text
--limit
--offset
--start-id
--only
--manifest
```

Exact naming may follow repository conventions.

Required use cases:

```text
single entity test
first 10 entities
resume full batch
retry FAILED only
run manifest subset
```

---

# 15. DRY-RUN MODE

Provide a no-network dry-run mode.

Example semantics:

```text
--dry-run
```

It should validate:

```text
registry loading
entity count
QID availability
output paths
checkpoint paths
cache decisions
planned status/action
```

without calling Wikidata.

---

# 16. LAPTOP EXECUTION COMMAND

At the end of this WO, provide the exact command the human should run later.

The report must include:

```text
A. one-entity smoke command
B. 10-entity smoke command
C. full 3,004 batch command
D. resume command
E. failed-only retry command
```

Use actual repository package/CLI syntax.

Do not invent commands unsupported by the implemented CLI.

---

# 17. PROGRESS DISPLAY

During the laptop run, print compact progress such as:

```text
[125/3004] France — COMPLETE
[126/3004] ... — UNMATCHED
```

At intervals, print aggregate counts:

```text
complete
unmatched
ambiguous
wrong_entity
failed
skipped_cache_valid
elapsed
```

Do not flood the terminal with full JSON.

---

# 18. FINAL BATCH SUMMARY

When the human eventually runs the full batch, the script should produce an aggregate summary like:

```text
total
complete
unmatched
ambiguous
wrong_entity
failed
skipped_cache_valid
elapsed_seconds
```

Also write a machine-readable summary JSON.

Suggested path:

```text
reports/pipeline-script/
03b-wikidata-batch-summary.json
```

The script may create this at runtime.

---

# 19. 03a QUALITY-EXCEPTION HANDOFF

Do NOT modify Wikipedia outputs.

Create or preserve a small static handoff manifest for the 11 Wikipedia exceptions if one does not already exist:

```text
reports/pipeline-script/
03a-wikipedia-quality-exceptions.json
```

Each record:

```text
haEntityId
registryName
wikipediaTitle
status = WIKIPEDIA_QUALITY_EXCEPTION
reason = duplicateMetadataCountAfterRepair > 0
```

This manifest is informational only.

It MUST NOT block Wikidata collection.

03b must still process those entities normally if they have valid QIDs.

---

# 20. TESTS REQUIRED

Add or update tests for:

```text
registry load = 3004 expected fixture/integration context
valid QID → COMPLETE
missing QID → UNMATCHED
ambiguous mapping → AMBIGUOUS
wrong mapping → WRONG_ENTITY
429 → retry
5xx → retry
permanent 4xx → bounded failure
Retry-After honored
cache valid → SKIPPED_CACHE_VALID
cache stale → recollect
interrupted checkpoint → resume
invalid JSON cache → recollect
wrong-QID cache → recollect
dry-run → no network
subset/manifest execution
```

Use mocks/fixtures.

No real full API batch.

---

# 21. DO NOT ADD LLM

03b has zero LLM requirement.

Required:

```text
LLM calls = 0
OpenRouter calls = 0
```

This is deterministic source collection.

---

# 22. REQUIRED REPORT

Create:

```text
reports/pipeline-script/
WO-SCRIPT-11-03b-wikidata-collector-finalization.md
```

Required sections:

```text
1. Existing 03b audit
2. Files changed
3. Collector behavior
4. Entity/QID resolution rules
5. Output schema
6. Cache validity
7. Checkpoint/resume behavior
8. Retry/backoff behavior
9. Request pacing
10. Dry-run/subset controls
11. Tests
12. 03a quality-exception handoff
13. Exact laptop commands
14. Full batch executed = NO
15. LLM calls = 0
16. FINAL READINESS DECISION
```

---

# 23. SUCCESS CONDITIONS

This WO succeeds only if:

```text
03b script typechecks
tests pass
retry/backoff is real
checkpoint/resume is real
cache validation is real
dry-run works
subset execution works
full-batch command is documented
no live 3004 batch was executed
no LLM/OpenRouter used
```

Then report:

```text
WO-SCRIPT-11 STATUS: PASS
03b SCRIPT STATUS: READY
LIVE WIKIDATA BATCH EXECUTED: NO
READY_FOR_LAPTOP_03B_BATCH: YES
```

---

# 24. FAIL CONDITIONS

If the script cannot safely resume, retry, or distinguish valid cache:

```text
WO-SCRIPT-11 STATUS: FAIL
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
NO recursive agent spawning
NO parallel writers
NO LLM
NO OpenRouter
NO full live Wikidata batch
NO 03a parser changes
NO 03c–21 changes
NO DB migration
NO Cesium changes
```

---

# 26. OMP EXECUTION PROMPT

Prepare `03b_collect_wikidata.ts` for manual laptop batch execution.

This is SCRIPT AUTHORING / READINESS ONLY.

Do not run the live 3,004-entity batch.

Audit the existing 03b first. Keep working behavior. Patch only what is needed for:

```text
deterministic QID collection
complete raw Wikidata entity preservation
cache validation
checkpoint/resume
real retry/backoff
Retry-After handling
request pacing
dry-run
subset execution
failed-only retry
progress and final summary
```

The 11 Wikipedia quality exceptions do not block Wikidata.

Create an informational `03a-wikipedia-quality-exceptions.json` handoff manifest if absent, but do not modify Wikipedia collection logic.

At the end, provide exact repository-valid laptop commands for:

```text
one entity
10 entities
full 3004 batch
resume
failed-only retry
```

Do not use LLM/OpenRouter.

Do not modify 03c–21.

Do not execute the full live batch.

Successful completion requires exactly:

```text
WO-SCRIPT-11 STATUS: PASS
03b SCRIPT STATUS: READY
LIVE WIKIDATA BATCH EXECUTED: NO
READY_FOR_LAPTOP_03B_BATCH: YES
```

**WRITE AND VERIFY THE SCRIPT HERE. RUN THE REAL BATCH LATER ON THE LAPTOP.**
