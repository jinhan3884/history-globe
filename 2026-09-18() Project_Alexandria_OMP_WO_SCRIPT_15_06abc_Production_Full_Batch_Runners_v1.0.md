# Project Alexandria / History Atlas
## OMP WO-SCRIPT-15 — ADD PRODUCTION FULL-BATCH RUNNERS FOR 06a / 06b / 06c

**Priority:** HIGH  
**Type:** Execution-layer implementation only  
**Targets:** `06a_normalize_wikidata.ts`, `06b_normalize_ohm.ts`, `06c_extract_wikipedia_facts.ts`

**Goal:** Turn the already-validated 06 normalization functions into actually runnable production batch commands.

**DO NOT redesign normalization logic.**  
**DO NOT change HistoricalFact semantics.**  
**DO NOT start 07+.**  
**DO NOT run the full production 06 batch inside this WO.**

---

# 0. CURRENT VERIFIED STATE

WO-SCRIPT-14 already established:

```text
06a normalization logic: READY
06b normalization logic: READY
06c extraction logic: READY
REAL SAMPLE NORMALIZATION: 11 / 11 PASS
```

However, direct execution currently does not perform the batch.

Example from `06a --help`:

```text
Usage (future):
  npx tsx scripts/history-pipeline/06a_normalize_wikidata.ts \
    --source-dir data/sources/wikidata \
    [--output data/normalized/wikidata-facts.json]

This script is authored in WO-SCRIPT-01. Do NOT execute normalization.
```

Therefore the missing component is:

```text
PRODUCTION BATCH RUNNER
```

not normalization logic.

---

# 1. STRICT SCOPE

Implement batch execution only.

Allowed:

```text
CLI parsing
source-directory enumeration
batch iteration
calling existing normalizer/extractor functions
checkpoint/resume
progress display
output writing
atomic finalization
summary/reporting
small runner-specific helpers
runner-specific tests
```

Forbidden:

```text
rewrite normalizeEntityClaims()
rewrite normalizeOhmFeature()
rewrite extractFactsDeterministic()
change fact semantics
change source-admission rules
change temporal interpretation
change 03a/03b/03c/04/05
run 07+
DB migration
Cesium changes
new architecture
LLM extraction redesign
```

---

# 2. FUNDAMENTAL RULE

The runner must call the already-tested functions.

Conceptually:

```text
06a:
Wikidata source files
→ existing Wikidata normalizer
→ HistoricalFact records

06b:
OHM active cache files
→ existing OHM normalizer
→ HistoricalFact records

06c:
Wikipedia source files
→ existing deterministic extractor
→ HistoricalFact records
```

Do not duplicate normalization code inside the runner.

---

# 3. REMOVE "FUTURE / DO NOT EXECUTE" BEHAVIOR

After this WO:

```text
--help
```

must describe a real executable CLI.

Remove or replace messages like:

```text
Usage (future)
Do NOT execute normalization
```

with actual usage.

Direct execution without `--help` must run the batch.

Module import must still NOT auto-run CLI behavior.

---

# 4. COMMON CLI REQUIREMENTS

All 3 scripts must support the common controls where applicable:

```text
--source-dir <path>
--output <path>
--checkpoint <path>
--resume
--limit <n>
--offset <n>
--dry-run
--progress-every <n>
--help
```

If an equivalent option already exists, preserve its current name.

Do not create duplicate aliases unnecessarily.

---

# 5. COMMON RUNNER BEHAVIOR

Each runner must:

```text
1. validate source directory
2. enumerate eligible source files deterministically
3. sort deterministically
4. apply offset/limit
5. load each source file
6. extract authoritative haEntityId from structured metadata
7. call the existing normalizer/extractor
8. collect/write normalized records
9. update checkpoint
10. display progress
11. reconcile totals
12. atomically finalize output
13. print final summary
```

---

# 6. AUTHORITATIVE IDENTITY

Use:

```text
haEntityId
```

from structured metadata / current resolved mapping.

Do NOT silently derive authoritative HA identity from filename.

External source identity remains separate:

```text
Wikidata QID
Wikipedia title
OHM queryId/object identity
```

---

# 7. FILE ENUMERATION

Do not accidentally process:

```text
checkpoint files
summary files
temporary files
archive files
manifest files
non-source JSON
```

Use actual source-folder conventions.

Report:

```text
discovered source files
eligible files
skipped non-source files
```

---

# 8. DETERMINISTIC ORDER

Batch order must be stable across runs.

Use a deterministic key such as:

```text
haEntityId
or canonical source key
or normalized source path
```

Do not depend on filesystem enumeration order.

This is necessary for reproducible checkpoint/resume behavior.

---

# 9. CHECKPOINT / RESUME

Each runner must persist enough checkpoint information to resume after interruption.

Minimum checkpoint data:

```text
schemaVersion
script
runId or deterministic run descriptor
sourceDir
outputPath
inputFingerprint / source-set fingerprint
processed source keys
failed source keys
lastUpdated
counts
```

Resume must:

```text
skip successfully completed items
retry only unfinished/failed items as appropriate
not duplicate normalized output
```

---

# 10. CHECKPOINT SAFETY

Do not resume a stale checkpoint against materially different input.

At minimum compare:

```text
script version
source directory
source-set/input fingerprint
output target
```

If incompatible:

```text
refuse resume with a clear message
```

Do not silently merge incompatible runs.

---

# 11. OUTPUT SAFETY

Do not write production output directly in a way that leaves a corrupt final file after interruption.

Use:

```text
temporary/partial output
→ successful completion
→ atomic rename/finalization
```

or an equivalent safe existing repository pattern.

---

# 12. OUTPUT FORMAT

Preserve the existing expected normalized schema.

Do NOT invent a new HistoricalFact schema.

If the existing script already defines:

```text
HistoricalFact[]
```

preserve that structure.

If production-scale output would be unsafe as one in-memory array, add an execution-safe writer while preserving the public/consumer-compatible output contract.

Do not change downstream semantics merely for convenience.

---

# 13. MEMORY SAFETY

Do not require all source files and all normalized facts to reside in RAM simultaneously if avoidable.

Preferred pattern:

```text
read one source
normalize
write/append safely
release
continue
```

If current output contract requires one JSON array, implement a safe streamed/temporary-array writer or equivalent.

Document the chosen method.

---

# 14. PROGRESS DISPLAY

Show visible progress during full runs.

Minimum format:

```text
[06a] 100 / 1326 | facts=... | failed=0 | elapsed=...
```

Equivalent accepted.

Required values:

```text
processed
total
normalized record count
failed count
elapsed time
```

Default progress interval:

```text
every 50 or 100 records
```

or a repository-consistent value.

Support:

```text
--progress-every
```

---

# 15. ERROR HANDLING

One malformed source file must not destroy the whole run unless the error is structurally fatal.

Track:

```text
SUCCESS
ZERO_FACTS
FAILED_PARSE
FAILED_NORMALIZE
SKIPPED_CHECKPOINT
```

or equivalent runner statuses.

At end print failed source keys.

Exit code must be non-zero if unrecovered failures remain.

---

# 16. ZERO FACTS IS NOT AUTOMATIC FAILURE

Important especially for:

```text
06b COMPLETE_NO_DATA
06c pages with no extractable historical facts
```

A valid source may produce:

```text
0 normalized facts
```

without being a runner failure.

Keep this distinct from parse/normalization failure.

---

# 17. 06a — PRODUCTION RUNNER

Input default:

```text
data/sources/wikidata
```

Output default:

```text
data/normalized/wikidata-facts.json
```

Checkpoint suggested:

```text
data/checkpoint/06a-wikidata-normalization.json
```

Use actual repository conventions if different.

---

# 18. 06a IDENTITY RULE

For each Wikidata source:

```text
haEntityId
qid
```

must be preserved.

Prefer structured `haEntityId`.

If an entity map is still required for legacy inputs, existing:

```text
--entity-map
```

may remain supported.

Do not overwrite a valid internal haEntityId with filename inference.

---

# 19. 06a SUMMARY

Final summary must include:

```text
source files discovered
entities processed
entities skipped by resume
raw statements/claims processed
normalized facts generated
zero-fact entities
failed entities
output path
checkpoint path
elapsed time
```

---

# 20. 06b — PRODUCTION RUNNER

Input must use the FINAL active OHM cache, not stale old-format collision files.

Determine and document the actual active source path used by the current repository.

Do NOT process legacy duplicate/old-format cache as additional entities.

---

# 21. 06b FINAL OHM FORMAT

The runner must preserve the already-verified support for:

```text
haEntityId
queryId
queryStrategy
querySignature
bbox
endpoint
status/resultCount
raw features
```

Both must work:

```text
QID_NAME_BBOX
NAME_ALIAS_BBOX
```

No QID admission gate.

---

# 22. 06b ZERO-RESULT ENTITIES

For:

```text
COMPLETE_NO_DATA
```

runner behavior must be:

```text
source processed successfully
normalized facts = 0
NOT failed
```

These entities must still appear in runner accounting/checkpoint.

---

# 23. 06b OUTPUT / CHECKPOINT

Default output:

```text
data/normalized/ohm-facts.json
```

Suggested checkpoint:

```text
data/checkpoint/06b-ohm-normalization.json
```

Use current repository conventions if already defined.

---

# 24. 06b SUMMARY

Print:

```text
OHM cache records discovered
entities processed
QID strategy count
non-QID strategy count
WITH_DATA count
NO_DATA count
raw OHM features normalized
normalized facts generated
zero-fact entities
failed entities
output path
elapsed time
```

---

# 25. 06c — PRODUCTION RUNNER

Input default:

```text
data/sources/wikipedia
```

Output default:

```text
data/normalized/wikipedia-facts.json
```

Suggested checkpoint:

```text
data/checkpoint/06c-wikipedia-extraction.json
```

Use current conventions if different.

---

# 26. 06c QUALITY FLAGS

Preserve:

```text
WIKIPEDIA_VALID
WIKIPEDIA_QUALITY_EXCEPTION
```

or current equivalent field/status.

Do NOT silently promote quality exceptions to ordinary trusted records.

Do NOT recollect Wikipedia.

---

# 27. 06c ZERO / NO-FACT ARTICLES

A valid parsed article may generate zero deterministic facts.

Treat separately from:

```text
parse failure
missing article
invalid source
```

Count explicitly in summary.

---

# 28. 06c SUMMARY

Print:

```text
Wikipedia files discovered
articles processed
quality-valid articles
quality-exception articles
zero-fact articles
sections/paragraphs processed
facts/context records generated
failed articles
output path
elapsed time
```

Use actual available metrics.

---

# 29. DRY-RUN

For all three scripts:

```text
--dry-run
```

must:

```text
enumerate and validate inputs
show planned counts
show output/checkpoint paths
make NO normalization output changes
make NO checkpoint progress changes
```

Network calls:

```text
0
```

Stage 06 is local processing.

---

# 30. LIMIT / OFFSET

Required for safe smoke testing:

```text
--limit 3
--offset 0
```

The result must use the exact same production runner path as full execution, only with a restricted input subset.

Do not create a separate fake test path.

---

# 31. RESUME TEST

For each script test:

```text
run limited batch
interrupt or stop after partial checkpoint
resume
```

Verify:

```text
no duplicated HistoricalFact records
no duplicated source processing
completed source keys skipped
remaining source keys processed
```

---

# 32. IDEMPOTENCE

A completed run repeated against the same inputs must not silently duplicate output.

Either:

```text
rebuild deterministically
```

or:

```text
resume/skip deterministically
```

according to the chosen CLI semantics.

Document it clearly.

---

# 33. NO CROSS-SOURCE MERGE

06a, 06b, 06c outputs remain separate.

Do NOT merge them in this WO.

The source union is later.

No:

```text
Wikipedia + Wikidata + OHM deduplication
cross-source conflict resolution
Observation generation
Change detection
Cause/Driver reasoning
```

---

# 34. SMOKE TESTS ONLY IN THIS WO

After implementation, execute only limited production-path smoke tests.

Required:

```text
06a --limit 3
06b --limit 4
06c --limit 4
```

Use temporary/QA output paths and QA checkpoint paths.

Do NOT overwrite future full-production outputs during smoke testing.

---

# 35. SMOKE TEST ACCEPTANCE

06a:

```text
3 source entities processed
facts produced where expected
0 runner failures
```

06b:

```text
include WITH_DATA and COMPLETE_NO_DATA if possible
0-data source treated as success
0 runner failures
```

06c:

```text
include VALID and QUALITY_EXCEPTION if possible
quality flag preserved
0 runner failures
```

---

# 36. RUNNER-SPECIFIC TESTS

Add tests for:

```text
CLI direct execution invokes batch
module import does not invoke batch
--help exits without batch
--dry-run writes nothing
deterministic enumeration
limit/offset
checkpoint write
resume skip
stale checkpoint rejection
atomic output finalization
zero-fact success
failure accounting
non-zero exit on unresolved failures
```

Also source-specific tests:

```text
06a structured haEntityId/QID
06b non-QID + zero-result
06c quality-exception preservation
```

---

# 37. REPOSITORY TESTS

After runner implementation:

```text
runner-specific tests: X/X PASS
all repository tests: Y/Y PASS
```

No regression accepted.

---

# 38. REQUIRED FINAL CLI COMMANDS

The report must give exact commands that the USER can run later.

At minimum:

```text
06a full
06a resume

06b full
06b resume

06c full
06c resume
```

Use only actually implemented options.

Do not invent flags.

---

# 39. EXPECTED USER FULL-RUN EXPERIENCE

The final commands should behave approximately like:

```text
npx tsx scripts/history-pipeline/06a_normalize_wikidata.ts ...
[06a] 100 / ...
...
[06a] COMPLETE
```

then:

```text
npx tsx scripts/history-pipeline/06b_normalize_ohm.ts ...
```

then:

```text
npx tsx scripts/history-pipeline/06c_extract_wikipedia_facts.ts ...
```

Each should visibly process and terminate with a summary.

---

# 40. REQUIRED OUTPUT REPORT

Create:

```text
reports/pipeline-script/
WO-SCRIPT-15-06abc-production-full-batch-runners.md
```

Required sections:

```text
1. Existing runner gap
2. Files changed
3. Common runner architecture
4. 06a runner
5. 06b runner
6. 06c runner
7. Checkpoint/resume behavior
8. Atomic output strategy
9. Progress behavior
10. Smoke test results
11. Runner-specific tests
12. Repository tests
13. Exact full-run commands
14. Exact resume commands
15. Full production 06 executed = NO
16. 07+ executed = NO
17. FINAL READINESS
```

---

# 41. PASS CONDITIONS — 06a

Required:

```text
direct CLI actually executes batch
--limit smoke PASS
progress visible
checkpoint written
resume works
output written safely
existing normalization logic reused
```

Then:

```text
06a BATCH RUNNER: READY
```

---

# 42. PASS CONDITIONS — 06b

Required:

```text
direct CLI actually executes batch
uses current active OHM cache
QID and non-QID supported
NO_DATA treated as success
progress visible
checkpoint/resume works
output safe
```

Then:

```text
06b BATCH RUNNER: READY
```

---

# 43. PASS CONDITIONS — 06c

Required:

```text
direct CLI actually executes batch
VALID + QUALITY_EXCEPTION supported
zero-fact article not auto-failure
progress visible
checkpoint/resume works
output safe
```

Then:

```text
06c BATCH RUNNER: READY
```

---

# 44. FINAL SUCCESS STATE

Print EXACTLY:

```text
WO-SCRIPT-15 STATUS: PASS
06a BATCH RUNNER: READY
06b BATCH RUNNER: READY
06c BATCH RUNNER: READY
06a SMOKE: PASS
06b SMOKE: PASS
06c SMOKE: PASS
CHECKPOINT/RESUME: PASS
ATOMIC OUTPUT: PASS
PROGRESS DISPLAY: PASS
FULL 06 PRODUCTION RUN EXECUTED: NO
07+ PIPELINE EXECUTED: NO
READY_FOR_USER_FULL_06_RUN: YES
```

Then STOP.

---

# 45. FAIL CONDITIONS

Fail only for concrete runner defects:

```text
direct execution still does nothing
CLI only prints help
source enumeration wrong
current source files cannot be loaded
checkpoint duplicates output
resume corrupts output
zero-result treated as failure
output can be left as corrupt final file
full-run command not actually executable
```

Report only the exact blocker and minimal repair.

Do not redesign normalization.

---

# 46. STRICT AGENT CONSTRAINTS

```text
ONE coding agent
ONE writer
NO subagents
NO recursive spawning
NO parallel writers
NO architecture redesign
NO source recollection
NO normalization semantic rewrite
NO full 06 production batch
NO 07–21 execution
NO DB migration
NO Cesium changes
```

---

# 47. OMP EXECUTION PROMPT

The 06 normalization functions are already validated.

The only missing capability is real production batch execution.

Implement production runners for:

```text
06a_normalize_wikidata.ts
06b_normalize_ohm.ts
06c_extract_wikipedia_facts.ts
```

Do NOT rewrite normalization logic.

Each runner must provide:

```text
real direct CLI execution
source-dir iteration
structured haEntityId handling
deterministic order
progress output
checkpoint/resume
limit/offset
dry-run
safe/atomic output
final reconciliation summary
non-zero exit on unresolved failures
```

Run only:

```text
06a limited smoke: 3
06b limited smoke: 4
06c limited smoke: 4
```

Do NOT run the full production batch.

Do NOT run 07+.

The final report must contain the exact full-run and resume commands for the user.

Successful completion requires exactly:

```text
WO-SCRIPT-15 STATUS: PASS
06a BATCH RUNNER: READY
06b BATCH RUNNER: READY
06c BATCH RUNNER: READY
06a SMOKE: PASS
06b SMOKE: PASS
06c SMOKE: PASS
CHECKPOINT/RESUME: PASS
ATOMIC OUTPUT: PASS
PROGRESS DISPLAY: PASS
FULL 06 PRODUCTION RUN EXECUTED: NO
07+ PIPELINE EXECUTED: NO
READY_FOR_USER_FULL_06_RUN: YES
```

**ADD THE RUNNERS. DO NOT TOUCH THE NORMALIZATION SEMANTICS. PROVE THE REAL CLI PATH WITH LIMITED SMOKE TESTS, THEN STOP.**
