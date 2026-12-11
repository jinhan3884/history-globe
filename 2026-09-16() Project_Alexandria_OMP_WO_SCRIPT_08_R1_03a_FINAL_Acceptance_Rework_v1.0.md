# Project Alexandria / History Atlas
## OMP WO-SCRIPT-08-R1 — REWORK FINAL ACCEPTANCE GATE for `03a_collect_wikipedia.ts`

**Priority:** CRITICAL  
**Type:** REWORK OF WO-SCRIPT-08 — NOT A NEW FEATURE WO  
**Target:** `03a_collect_wikipedia.ts`  
**Scope:** 03a ONLY  
**Goal:** Correct the acceptance gate, repair the actual failed output, and close 03a only when all acceptance conditions are truly satisfied.  
**No PARTIAL PASS allowed.**  
**Do NOT run the full 3,004-entity batch.**

---

# 0. Why this is a REWORK

WO-SCRIPT-08 was NOT completed correctly.

The latest real output:

```text
South_Korea(5).json
```

contains contradictory evidence:

```text
duplicateMetadataCountAfterRepair = 5
acceptancePassed = true
```

This is invalid.

The acceptance contract requires:

```text
duplicateMetadataCountAfterRepair = 0
```

before PASS.

Therefore the current acceptance gate is defective.

This WO does NOT add a new capability.

It requires OMP to FINISH the existing WO-SCRIPT-08 correctly.

---

# 1. FAILURE EVIDENCE — South_Korea(5).json

Use the latest generated file as the primary regression artifact:

```text
South_Korea(5).json
```

Confirmed failures:

## 1.1 Acceptance contradiction

Current output reports:

```text
serializationResidueCountAfterRepair = 0
duplicateMetadataCountAfterRepair = 5
nonProseDetectedCount = 0
acceptancePassed = true
```

This MUST be impossible.

The acceptance gate is wrong.

---

## 1.2 Administrative divisions remains contaminated

Current stored extraction-eligible paragraph still contains content similar to:

```text
a Revised Romanisation;
b See Names of Seoul;
c ...
d Areas that belong...
e Partially controlled by North Korea."}},"i":0
a Revised Romanisation ...
b See Names of Seoul ...
...
```

This is:

```text
sectionRole = CONTENT
includeInHistoricalExtraction = true
```

but it contains:

- duplicated table/footnote metadata;
- serialization residue;
- non-prose note content.

This paragraph must NOT remain extraction-eligible.

Preferred resolution:

```text
REJECTED_NON_PROSE
```

and remove it from final extraction-eligible paragraphs.

---

## 1.3 Etymology still contains cleanup artifact

Current output includes:

```text
literal translationlit. 'Great Han Empire'
literal translationlit. 'Great Han'
literal translationlit. 'Great Han Republic'
```

This is not raw markup, but it is a parser-cleanup artifact.

It should be normalized safely to readable output such as:

```text
lit. 'Great Han Empire'
lit. 'Great Han'
lit. 'Great Han Republic'
```

without deleting the visible historical meaning.

---

## 1.4 Required recursive metrics are missing

WO-SCRIPT-08 required explicit metrics such as:

```text
totalRecursiveSectionCount
totalRecursiveParagraphCount
eligibleRecursiveParagraphCount
excludedRecursiveParagraphCount
```

These must be present in the final output/report.

Do not silently omit them.

---

# 2. Scope

Modify only:

```text
03a_collect_wikipedia.ts
```

and minimal 03a-specific test/helper/type code if strictly required.

Do NOT modify:

```text
03b_collect_wikidata.ts
03c_collect_ohm.ts
04_store_raw_sources.ts
05_resolve_entities.ts
06–21
Cesium
KG
polygons
database architecture
```

Do NOT redesign the Wikipedia collector.

Do NOT replace the working DOM/paragraph extraction architecture.

---

# 3. FIRST PRIORITY — FIX THE ACCEPTANCE GATE

The acceptance gate must be a strict conjunction.

Conceptually:

```text
acceptancePassed =
    failedResidualParagraphCount == 0
AND residualMarkupMatchCountAfterRepair == 0
AND serializationResidueCountAfterRepair == 0
AND duplicateMetadataCountAfterRepair == 0
AND eligibleRecursiveParagraphCount == eligibleParagraphCount
AND bodyConsistencyPassed == true
AND liveAcceptanceSetPassed == true
```

If ANY condition fails:

```text
acceptancePassed = false
```

No exceptions.

No "warning-only" override.

No "core parser passed" override.

No "acceptable residual" override.

---

# 4. HARD ASSERTION

Add an explicit hard assertion/test:

```text
if duplicateMetadataCountAfterRepair > 0
then acceptancePassed MUST be false
```

Also:

```text
if serializationResidueCountAfterRepair > 0
then acceptancePassed MUST be false
```

Also:

```text
if failedResidualParagraphCount > 0
then acceptancePassed MUST be false
```

Also:

```text
if eligibleRecursiveParagraphCount != eligibleParagraphCount
then acceptancePassed MUST be false
```

---

# 5. FIX Administrative divisions CORRECTLY

Do NOT try to polish the contaminated second paragraph into prose if it is actually table/footnote metadata.

For the current South Korea case:

```text
Administrative divisions:p1
```

should be evaluated as non-prose metadata.

If confirmed, classify:

```text
REJECTED_NON_PROSE
```

and exclude it from final extraction-eligible paragraph content.

After rejection:

```text
section.paragraphs[]
```

must contain only legitimate prose paragraphs.

Then rebuild:

```text
section.body
```

from the remaining final paragraphs.

The final stored `Administrative divisions` body must NOT contain:

```text
"}},"i":0
duplicated a/b/c/d/e note sequences
template/table note metadata
```

---

# 6. FIX serialization-residue detector

The current detector reports:

```text
serializationResidueCountAfterRepair = 0
```

despite visible:

```text
"}},"i":0
```

in stored output.

Therefore the detector is incomplete.

Fix it to detect classes of serialization debris such as:

```text
"}},"i":0
"},"i":
"}}]}
"]}}'
JSON-like parser tails
Parsoid serialization fragments
quoted key/value fragments left after cleanup
```

Do not detect only one literal string.

Use a conservative generalized detector.

---

# 7. FIX non-prose detector

The current output reports:

```text
nonProseDetectedCount = 0
```

despite obvious table-note metadata.

Improve the detector for blocks dominated by:

- lettered footnote sequences;
- legend/table note text;
- repeated metadata labels;
- semicolon-separated note bundles;
- duplicated note content;
- reference-only or annotation-only text.

Be conservative.

Do not reject legitimate historical prose.

---

# 8. FIX duplicate-metadata handling

The detector already reports:

```text
duplicateMetadataCountAfterRepair = 5
```

Therefore OMP already knows duplicate metadata exists.

Do not merely count it.

Either:

```text
repair
```

or:

```text
reject the non-prose block
```

Then require:

```text
duplicateMetadataCountAfterRepair = 0
```

before PASS.

---

# 9. Etymology cleanup

Safely normalize:

```text
literal translationlit.
```

to readable prose.

Do NOT use aggressive global regex.

Required preserved phrases:

```text
Great Han Empire
Great Han
Great Han Republic
```

---

# 10. REQUIRED RECURSIVE METRICS

The final JSON/report must explicitly contain:

```text
totalRecursiveSectionCount
totalRecursiveParagraphCount
eligibleRecursiveParagraphCount
excludedRecursiveParagraphCount
```

Also preserve:

```text
eligibleParagraphCount
cleanParagraphCount
repairedParagraphCount
rejectedNonProseParagraphCount
failedResidualParagraphCount
residualMarkupMatchCountBeforeRepair
residualMarkupMatchCountAfterRepair
serializationResidueCountAfterRepair
duplicateMetadataCountAfterRepair
nonProseDetectedCount
acceptancePassed
```

Hard equality:

```text
eligibleRecursiveParagraphCount == eligibleParagraphCount
```

---

# 11. FINAL JSON MUST BE SELF-CONSISTENT

The following contradiction must be impossible:

```text
duplicateMetadataCountAfterRepair > 0
acceptancePassed = true
```

Likewise:

```text
serializationResidueCountAfterRepair > 0
acceptancePassed = true
```

or:

```text
failedResidualParagraphCount > 0
acceptancePassed = true
```

These cases must fail unit tests.

---

# 12. BODY CONSISTENCY

For every section recursively:

```text
body == paragraphs[].text joined by canonical separator
```

after:

```text
repair
rejection
cleanup
```

No stale contaminated body may remain.

---

# 13. LOCAL TESTS — REQUIRED BEFORE LIVE TESTS

At minimum:

## Test 1 — Acceptance contradiction

Input metrics:

```text
duplicateMetadataCountAfterRepair = 5
```

Expected:

```text
acceptancePassed = false
```

## Test 2 — Serialization contradiction

Input:

```text
serializationResidueCountAfterRepair = 1
```

Expected:

```text
acceptancePassed = false
```

## Test 3 — Recursive count mismatch

Input:

```text
eligibleRecursiveParagraphCount = 100
eligibleParagraphCount = 99
```

Expected:

```text
acceptancePassed = false
```

## Test 4 — Administrative-style note block

Input resembles:

```text
a Revised Romanisation;
b See Names of Seoul;
c As of ...
d Areas that belong ...
e Partially controlled ...
```

Expected:

```text
REJECTED_NON_PROSE
```

## Test 5 — Serialization tail

Input contains:

```text
"}},"i":0
```

Expected:

```text
serialization residue detected
```

## Test 6 — Etymology phrase

Input:

```text
literal translationlit. 'Great Han Empire'
```

Expected readable normalized form, preserving:

```text
Great Han Empire
```

## Test 7 — Semantic regression

Preserve exactly:

```text
moved the capital to Hanseong
literature, religion, and science
```

---

# 14. LIVE ACCEPTANCE SET

Run the SAME live acceptance set required in WO-SCRIPT-08:

```text
South Korea
France
United Kingdom
Ottoman Empire
Namibia
```

Use real registry entities and real production input path.

Do not invent IDs.

If a named entity is absent, substitute one comparable existing registry entity and document why.

Do NOT expand beyond this small set.

Do NOT run all 3,004 entities.

---

# 15. PER-ARTICLE LIVE PASS CONDITIONS

For EACH live article:

```text
failedResidualParagraphCount = 0
residualMarkupMatchCountAfterRepair = 0
serializationResidueCountAfterRepair = 0
duplicateMetadataCountAfterRepair = 0
eligibleRecursiveParagraphCount = eligibleParagraphCount
bodyConsistencyPassed = true
acceptancePassed = true
```

If any one article fails:

```text
WO-SCRIPT-08-R1 STATUS = FAIL
03a FINAL STATUS = NOT CLOSED
```

unless fixed and rerun within THIS SAME WO.

---

# 16. SOUTH KOREA DIRECT INSPECTION — MANDATORY

Do not trust metrics alone.

Inspect the actual stored JSON.

## Administrative divisions

Final extraction-eligible paragraphs must NOT contain:

```text
"}},"i":0
duplicated a/b/c/d/e footnote block
raw table-note metadata
```

If the second paragraph is non-prose:

```text
it must be rejected
```

## Etymology

Must NOT contain:

```text
literal translationlit.
```

Required meaningful text must remain.

## Unified dynasties

Must still contain:

```text
moved the capital to Hanseong
literature, religion, and science
```

---

# 17. REPEAT UNTIL PASS

This is critical.

Within this SAME OMP task:

```text
run tests
↓
inspect failures
↓
fix
↓
rerun ALL tests
↓
rerun ALL 5 live acceptance cases
↓
inspect South Korea JSON directly
↓
repeat
```

Do not stop after one repair.

Do not return "PARTIAL".

Do not ask for another work order for the next defect.

---

# 18. SUCCESS CONDITION

The ONLY successful completion is:

```text
WO-SCRIPT-08-R1 STATUS: PASS
03a FINAL STATUS: CLOSED
READY_FOR_FULL_03A_BATCH
```

And only if ALL acceptance conditions are satisfied.

---

# 19. FAILURE CONDITION

If any acceptance condition remains unmet:

```text
WO-SCRIPT-08-R1 STATUS: FAIL
03a FINAL STATUS: NOT CLOSED
READY_FOR_FULL_03A_BATCH: NO
```

If an external dependency genuinely prevents testing:

```text
STATUS: BLOCKED
```

with exact evidence.

No PARTIAL PASS.

---

# 20. REQUIRED FINAL REPORT

Create:

```text
reports/pipeline-script/
WO-SCRIPT-08-R1-03a-final-acceptance-rework.md
```

Required contents:

```text
1. Root cause of false acceptance
2. Files modified
3. Acceptance boolean logic
4. Serialization detector fix
5. Non-prose detector fix
6. Duplicate-metadata handling
7. Recursive metric implementation
8. Body rebuild confirmation
9. Local tests
10. Live acceptance results:
    - South Korea
    - France
    - United Kingdom
    - Ottoman Empire
    - Namibia
11. South Korea direct JSON inspection
12. Final per-article metrics
13. LLM calls = 0
14. Full 3,004 batch executed = NO
15. FINAL STATUS
```

---

# 21. STRICT EXECUTION CONSTRAINTS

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

# 22. OMP EXECUTION PROMPT

Rework WO-SCRIPT-08. Do NOT treat this as a new feature task.

The latest `South_Korea(5).json` proves the final acceptance gate is incorrect because it reports:

`duplicateMetadataCountAfterRepair = 5`

while also reporting:

`acceptancePassed = true`.

Fix the acceptance gate so PASS is impossible unless ALL hard-zero conditions are satisfied.

Also fix the actual South Korea contamination:

- reject `Administrative divisions:p1` as non-prose if it is table/footnote metadata;
- eliminate `"}},"i":0` and equivalent serialization debris;
- remove duplicate metadata;
- normalize `literal translationlit.` safely;
- preserve legitimate historical text.

Add the required recursive metrics.

Then rerun ALL local acceptance tests and ALL five live acceptance entities:

South Korea, France, United Kingdom, Ottoman Empire, Namibia.

Within THIS SAME task, continue:

`test → inspect → fix → rerun`

until everything passes.

Do NOT return PARTIAL PASS.

Do NOT run the full 3,004-entity batch.

Do NOT modify 03b–21.

Do NOT use an LLM.

Successful completion requires exactly:

```text
WO-SCRIPT-08-R1 STATUS: PASS
03a FINAL STATUS: CLOSED
READY_FOR_FULL_03A_BATCH
```

Otherwise report FAIL or BLOCKED with exact evidence.

**FIX THE FALSE ACCEPTANCE GATE AND ACTUAL STORED OUTPUT. DO NOT STOP UNTIL WO-SCRIPT-08 IS TRULY COMPLETE.**
