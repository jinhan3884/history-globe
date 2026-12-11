# Project Alexandria / History Atlas
## OMP WO-SCRIPT-08-R3 — EXECUTION-PATH AUDIT + FINAL 03a REPAIR & CLOSE-OUT

**Priority:** CRITICAL  
**Type:** Execution-path audit + repair of WO-SCRIPT-08-R2  
**Target:** `03a_collect_wikipedia.ts` and ONLY the minimum 03a runtime/build/cache wiring needed to prove which code executes  
**Goal:** Prove the actual execution path, eliminate stale/wrong-code execution, make the R2 action stage execute in the real runtime, and close 03a.  
**No PARTIAL PASS.**  
**Do NOT run the full 3,004-entity batch.**

---

# 0. Why this WO exists

`South_Korea(6).json` and `South_Korea(7).json` are effectively identical except for `fetchedAt`.

The latest output still reports:

```text
rejectedNonProseParagraphCount = 0
duplicateMetadataCountAfterRepair = 5
nonProseDetectedCount = 0
acceptancePassed = false
```

and still contains the same `Administrative divisions:p1` duplicated table/footnote metadata.

Therefore the most likely remaining problem is NOT requirement definition.

We must now verify:

```text
Which source file was edited?
Which file was actually executed?
Was TypeScript transpiled?
Was an old JS/dist build executed?
Was a stale cache reused?
Was a different output path inspected?
Was the intended R2 action code actually present at runtime?
```

This WO must answer those questions with evidence and then repair the real execution path.

---

# 1. Operating rule

Do NOT begin by writing another cleanup heuristic.

First:

```text
AUDIT THE EXECUTION PATH
```

Then:

```text
PROVE THE ACTIVE CODE
```

Then:

```text
APPLY / REPAIR R2 ACTION LOGIC IN THE ACTIVE CODE PATH
```

Then:

```text
FORCE A FRESH SOUTH KOREA RUN
```

Then:

```text
VERIFY THE ACTUAL STORED JSON
```

Then:

```text
RUN THE 5-ENTITY ACCEPTANCE SET
```

Do not declare PASS based on source inspection alone.

---

# 2. Scope

Primary allowed file:

```text
03a_collect_wikipedia.ts
```

Also allowed ONLY if required to trace the real execution path:

```text
package.json
tsconfig*.json
Vite/Node/tsx/ts-node build config
03a-specific CLI wrapper
03a-specific generated JS/dist entry
03a-specific cache/checkpoint helper
03a-specific test files
```

Do NOT modify unrelated scripts.

Do NOT modify:

```text
03b_collect_wikidata.ts
03c_collect_ohm.ts
04_store_raw_sources.ts
05_resolve_entities.ts
06–21
Cesium
KG
database schema
polygon data
```

---

# 3. Phase A — Inventory every possible 03a implementation

Search the repository for ALL possible copies/variants of the Wikipedia collector.

Report absolute or repo-relative paths for:

```text
03a_collect_wikipedia.ts
03a_collect_wikipedia.js
dist/**/03a*
build/**/03a*
scripts/**/03a*
src/**/03a*
generated/**/03a*
```

Also search by exported function names and collector version strings.

Required result:

```text
CANONICAL SOURCE FILE = ...
ACTUAL EXECUTED ENTRY = ...
COMPILED OUTPUT, if any = ...
```

If multiple copies exist, identify which is authoritative and which are stale.

Do not delete anything yet.

---

# 4. Phase B — Trace the exact command chain

Identify the exact command used for the live South Korea collection.

Trace:

```text
shell command
↓
npm/pnpm/yarn script, if any
↓
Node/tsx/ts-node entry
↓
imported module
↓
actual source/compiled file
↓
cache path
↓
output JSON path
```

Report this complete chain.

Example format:

```text
npm run xyz
→ package.json script
→ tsx scripts/03a_collect_wikipedia.ts
→ cache/foo
→ output/bar/South_Korea.json
```

Do not assume.

Prove from repository configuration.

---

# 5. Phase C — Source/build fingerprint proof

Add a machine-readable execution fingerprint to the collector output.

This is REQUIRED for the audit.

Recommended fields:

```json
"executionMetadata": {
  "collectorVersion": "03a-v3.1-r3",
  "sourceFingerprint": "<sha256 or deterministic short hash>",
  "runtimeEntry": "<actual entry path>",
  "buildTimestamp": "<if compiled>",
  "executionMode": "source|compiled",
  "cacheMode": "fresh|cache-hit"
}
```

The fingerprint must change when the active 03a implementation changes.

Do not hard-code a fake hash.

Use a real source/build fingerprint.

If computing a source hash at runtime is awkward, use a generated build fingerprint from the actual active file plus git commit/working-tree state.

The purpose is simple:

> We must be able to prove that the JSON came from the code that was just edited.

---

# 6. Phase D — Bump collector version

The latest outputs still show:

```text
collectorVersion = 03a-v3.0
```

For this final repaired implementation, bump to:

```text
03a-v3.1-r3
```

or an equivalent explicit new version.

This is mandatory.

Do not leave the version unchanged after substantive collector behavior changes.

---

# 7. Phase E — Audit cache behavior

Identify exactly how cache validity is determined.

Report:

```text
cache path
cache key
revision check
schemaVersion check
collectorVersion check
acceptancePassed check
quality-gate check
```

A cache produced by an older collector version MUST NOT be reused as valid for this R3 run.

A cache with:

```text
acceptancePassed = false
```

MUST NOT be treated as a valid final cache.

For the South Korea verification run, force a genuine fresh collection.

Use the existing supported mechanism if available.

If not available, add the minimum 03a-only force-refresh/no-cache mechanism.

Do NOT delete the entire project cache.

Only invalidate/bypass the targeted live-test entities.

---

# 8. Phase F — Prove cache miss/fresh run

For South Korea, the report must explicitly show:

```text
cacheMode = fresh
network/API request actually executed = YES
new fetchedAt = ...
collectorVersion = 03a-v3.1-r3
sourceFingerprint = ...
runtimeEntry = ...
```

A changed `fetchedAt` alone is NOT sufficient proof.

---

# 9. Phase G — Verify R2 action code exists in the ACTIVE runtime

Before executing, inspect the active code path and prove the following behavior exists:

```text
duplicate/non-prose detection
→ classification
→ REJECTED_NON_PROSE action
→ removal from extraction paragraphs[]
→ section.body rebuild
→ post-action metric recomputation
→ hard acceptance gate
```

If the active runtime lacks any of those steps:

```text
implement them in the actual executed path
```

Do not modify an unused copy.

---

# 10. Mandatory South Korea action behavior

In the active runtime, this paragraph:

```text
wiki:27019#Administrative_divisions:p1
```

must be treated as table/footnote metadata.

Expected final stored result:

```text
Administrative divisions.paragraphs.length = 1
```

The retained paragraph must be the legitimate prose paragraph beginning:

```text
The major administrative divisions in South Korea are ...
```

The duplicate a/b/c/d/e metadata block must NOT remain in:

```text
paragraphs[]
body
```

If provenance is desired, place rejected material only in a separate non-extraction field.

Do NOT leave it in the normal paragraph array.

---

# 11. Rebuild body after action

After any rejection:

```text
section.body =
section.paragraphs.map(p => p.text).join("\n\n")
```

The actual stored body must match the retained paragraph array.

No stale pre-action body is allowed.

---

# 12. Metrics must be computed from FINAL stored state

Do not compute final metrics before rejection/removal.

Required final South Korea values/conditions:

```text
failedResidualParagraphCount = 0
residualMarkupMatchCountAfterRepair = 0
serializationResidueCountAfterRepair = 0
duplicateMetadataCountAfterRepair = 0
acceptancePassed = true
```

Also:

```text
rejectedNonProseParagraphCount >= 1
```

is expected for South Korea if the table-note paragraph is rejected.

And:

```text
eligibleRecursiveParagraphCount == eligibleParagraphCount
```

must remain true.

All paragraph counts must reflect the final retained tree.

---

# 13. Preserve already-fixed behavior

Do NOT regress:

```text
lit. 'Great Han Empire'
lit. 'Great Han'
lit. 'Great Han Republic'
```

Do NOT reintroduce:

```text
literal translationlit.
```

Preserve exactly:

```text
moved the capital to Hanseong
literature, religion, and science
Great Han Empire
Great Han Republic
```

---

# 14. Phase H — Automated execution-path self-check

Add a small 03a-specific self-check/test that fails if:

```text
expected collectorVersion != output collectorVersion
expected sourceFingerprint != output sourceFingerprint
runtimeEntry missing
cacheMode missing
```

This prevents future cases where an old compiled script silently runs.

---

# 15. Phase I — South Korea direct file verification

After a fresh run, open the ACTUAL generated South Korea JSON and inspect it.

Do NOT inspect only logs.

Do NOT inspect an in-memory object.

Do NOT trust metrics alone.

Mandatory checks:

```text
collectorVersion == new R3 version
sourceFingerprint present
runtimeEntry present
cacheMode == fresh
Administrative divisions has no p1 metadata block
Administrative divisions.body has no duplicated note block
Etymology is readable
Unified dynasties preserves regression phrases
duplicateMetadataCountAfterRepair == 0
acceptancePassed == true
```

If any fail:

```text
fix within THIS SAME WO
and rerun
```

---

# 16. Phase J — Five-entity live acceptance

Only AFTER South Korea truly passes, run:

```text
South Korea
France
United Kingdom
Ottoman Empire
Namibia
```

Use real registry IDs and the real production input path.

For each entity, use a targeted fresh run or guaranteed-current cache produced by the new R3 fingerprint/version.

Do not use stale pre-R3 cache as proof.

---

# 17. Per-entity PASS conditions

For every live case:

```text
collectorVersion == 03a-v3.1-r3 (or chosen R3 version)
sourceFingerprint present/current
failedResidualParagraphCount = 0
residualMarkupMatchCountAfterRepair = 0
serializationResidueCountAfterRepair = 0
duplicateMetadataCountAfterRepair = 0
eligibleRecursiveParagraphCount = eligibleParagraphCount
body consistency = PASS
acceptancePassed = true
```

If one case fails:

```text
repair within this SAME WO
rerun local tests
rerun ALL 5 live cases
```

---

# 18. Full batch is NOT authorized

Do NOT run all 3,004 entities.

This WO ends with proof that the final 03a implementation is actually executing and passes the 5-entity acceptance set.

---

# 19. Required audit evidence

Create a table in the final report:

| Item | Evidence |
|---|---|
| Canonical TS source | path |
| Actual runtime entry | path |
| Execution mode | source/compiled |
| Package command | exact command |
| Source fingerprint | value |
| Collector version | value |
| Cache path | path |
| Cache mode for South Korea | fresh |
| Output path | exact path |
| South Korea revision | value |
| South Korea fetchedAt | value |
| Acceptance | true/false |

If compiled output is used, also include:

```text
compiled file path
compiled file mtime
compiled fingerprint
source→compiled relationship
```

---

# 20. Detect stale-build problems explicitly

If the root cause is an old compiled JS file or stale build:

1. prove it;
2. fix the build/execution command;
3. regenerate the correct compiled output;
4. rerun;
5. verify fingerprint/version in JSON.

Do NOT merely say "stale build suspected".

---

# 21. Detect wrong-source problems explicitly

If multiple copies of `03a_collect_wikipedia.ts` exist and OMP edited the wrong one:

1. identify both;
2. state which one was edited;
3. state which one was executed;
4. repair the canonical runtime source;
5. prevent future ambiguity if possible with a minimal path assertion;
6. rerun.

---

# 22. Detect wrong-output-path problems explicitly

If the collector wrote a new file but inspection used an old file:

1. identify both paths;
2. prove which output belongs to the new run;
3. ensure final report references the correct generated file;
4. do not overwrite evidence silently.

---

# 23. Required final report

Create:

```text
reports/pipeline-script/
WO-SCRIPT-08-R3-03a-execution-path-audit-final-closeout.md
```

Required sections:

```text
1. Root cause
2. Canonical source inventory
3. Actual execution chain
4. Build/transpile path
5. Cache path and cache-validity logic
6. Output path
7. Runtime fingerprint implementation
8. Collector version bump
9. R2 action-stage verification/repair
10. South Korea fresh-run evidence
11. South Korea direct JSON inspection
12. Local/self-check test results
13. Five-entity live acceptance table
14. LLM calls = 0
15. Full 3,004 batch executed = NO
16. FINAL DECISION
```

---

# 24. No false close-out

Do NOT report CLOSED unless the actual stored JSON proves it.

Successful completion requires:

```text
South Korea actual JSON clean
AND
all 5 live cases pass
AND
runtime fingerprint proves new code executed
AND
no stale cache/build ambiguity remains
```

---

# 25. Success state

The ONLY successful completion is:

```text
WO-SCRIPT-08-R3 STATUS: PASS
03a FINAL STATUS: CLOSED
READY_FOR_FULL_03A_BATCH
```

---

# 26. Failure/block state

If anything remains unresolved:

```text
WO-SCRIPT-08-R3 STATUS: FAIL
03a FINAL STATUS: NOT CLOSED
READY_FOR_FULL_03A_BATCH: NO
```

If an actual external dependency prevents completion:

```text
STATUS: BLOCKED
```

with exact evidence.

No PARTIAL PASS.

---

# 27. Strict execution constraints

```text
ONE coding agent
ONE writer
NO subagents
NO recursive agent spawning
NO parallel writers
NO LLM
NO OpenRouter
NO DB migration
NO 03b–21 changes
NO Cesium changes
NO full 3,004 batch
```

---

# 28. OMP EXECUTION PROMPT

Do not write another parser patch first.

Audit the actual execution path of `03a_collect_wikipedia.ts`.

The last two South Korea outputs were effectively unchanged except for `fetchedAt`, which strongly suggests the intended R2 action logic did not reach the actual executed output.

First prove:

```text
canonical source
actual runtime entry
source vs compiled execution
build path
cache path
output path
source/build fingerprint
collector version
```

Then make the active runtime contain and execute the R2 action flow:

```text
detect
→ classify
→ reject/remove non-prose
→ rebuild body
→ recompute metrics
→ hard acceptance
```

Force a genuine fresh South Korea run using the new collector version/fingerprint.

Inspect the ACTUAL stored JSON.

South Korea must end with:

```text
Administrative divisions.p1 removed from extraction paragraphs
duplicateMetadataCountAfterRepair = 0
failedResidualParagraphCount = 0
residualMarkupMatchCountAfterRepair = 0
serializationResidueCountAfterRepair = 0
acceptancePassed = true
```

Then run the full 5-entity acceptance set:

```text
South Korea
France
United Kingdom
Ottoman Empire
Namibia
```

If ANY case fails, fix it within THIS SAME task and rerun ALL 5.

Do not ask for another WO.

Do not return PARTIAL PASS.

Do not run all 3,004 entities.

Do not modify 03b–21.

Do not use an LLM.

Successful completion requires exactly:

```text
WO-SCRIPT-08-R3 STATUS: PASS
03a FINAL STATUS: CLOSED
READY_FOR_FULL_03A_BATCH
```

**PROVE WHICH CODE EXECUTES. FIX THAT CODE. FORCE A FRESH RUN. VERIFY THE ACTUAL FILE. CLOSE 03a.**
