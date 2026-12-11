# Project Alexandria / History Atlas
## OMP WO-SCRIPT-08-R2 — FINAL ACTION & CLOSE-OUT for `03a_collect_wikipedia.ts`

**Priority:** CRITICAL / FINAL CLOSE-OUT  
**Type:** REWORK OF WO-SCRIPT-08-R1 — NOT A NEW FEATURE  
**Target:** `03a_collect_wikipedia.ts`  
**Scope:** 03a ONLY  
**Goal:** Apply already-detected non-prose/duplicate findings to the actual stored output, recompute everything, and CLOSE 03a.  
**No PARTIAL PASS. No further follow-up WO should be needed.**  
**Do NOT run the full 3,004-entity batch.**

---

# 0. FINAL DIRECTIVE

The remaining defect is now precise.

The latest `South_Korea(6).json` correctly reports:

```text
duplicateMetadataCountAfterRepair = 5
acceptancePassed = false
```

So detection and hard-gating now work.

However, the detected duplicate/non-prose content is still present in:

```text
Administrative divisions:p1
```

and:

```text
rejectedNonProseParagraphCount = 0
nonProseDetectedCount = 0
```

Therefore the missing step is:

```text
DETECT
↓
CLASSIFY
↓
ACTUALLY REMOVE / REJECT FROM EXTRACTION PARAGRAPHS
↓
REBUILD BODY
↓
RECOMPUTE METRICS
↓
RE-RUN ACCEPTANCE
```

This WO must implement that ACTION path and finish 03a completely.

Do not add another detector and stop.

Do not stop after reporting the defect.

Do not return PARTIAL PASS.

---

# 1. Current known failure artifact

Use:

```text
South_Korea(6).json
```

as the mandatory regression artifact.

Confirmed current state:

```text
failedResidualParagraphCount = 0
residualMarkupMatchCountAfterRepair = 0
serializationResidueCountAfterRepair = 0
duplicateMetadataCountAfterRepair = 5
nonProseDetectedCount = 0
acceptancePassed = false
```

Known contaminated paragraph:

```text
wiki:27019#Administrative_divisions:p1
```

It contains duplicated table/footnote note sequences like:

```text
a Revised Romanisation;
b See Names of Seoul;
c ...
d Areas that belong...
e Partially controlled...

a Revised Romanisation;
b See Names of Seoul;
c As of May 2018...
...
```

This is not historical prose.

---

# 2. Scope

Modify only:

```text
03a_collect_wikipedia.ts
```

and only minimal 03a-specific helpers/tests/types as needed.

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

Do NOT redesign DOM extraction.

Do NOT redesign paragraph extraction.

Do NOT add a second Wikipedia collector.

---

# 3. REQUIRED FINAL PIPELINE

The actual production flow must become:

```text
DOM extraction
↓
paragraph extraction
↓
raw-markup cleanup
↓
recursive validation
↓
serialization detection
↓
duplicate/non-prose detection
↓
ACTION:
  CLEAN            → keep
  REPAIRED         → keep repaired text
  REJECTED_NON_PROSE → remove from extraction paragraphs
  FAILED           → acceptance fail
↓
rebuild section.body from retained paragraphs
↓
recompute all metrics FROM FINAL STORED TREE
↓
hard acceptance gate
↓
write cache only with truthful acceptance status
```

The key missing element is ACTION.

---

# 4. Non-prose action rule

If a paragraph is classified as:

```text
REJECTED_NON_PROSE
```

then it must NOT remain inside the final extraction-eligible:

```text
section.paragraphs[]
```

for downstream historical extraction.

Preferred implementation:

```text
section.paragraphs = retainedProseParagraphs
```

Optional provenance preservation is allowed in a separate field such as:

```text
rejectedParagraphs[]
```

with:

```text
paragraphId
reason
originalText or checksum/reference
```

but this is optional.

Do NOT keep rejected metadata inside the normal extraction paragraph array.

---

# 5. Administrative divisions mandatory behavior

For South Korea:

```text
Administrative divisions:p1
```

must be classified as non-prose metadata.

Expected final result:

```text
Administrative divisions.paragraphs.length = 1
```

with only the real prose paragraph:

```text
The major administrative divisions in South Korea are ...
```

The duplicated a/b/c/d/e note block must not remain in:

```text
paragraphs[]
body
```

After rejection, rebuild:

```text
Administrative divisions.body
```

from retained paragraphs.

---

# 6. Do NOT delete legitimate prose

The action logic must be conservative.

Do NOT reject a paragraph merely because it:

- contains semicolons;
- contains citations;
- contains letters a/b/c naturally;
- has a short sentence;
- contains parenthetical notes.

Reject only when the detector has strong evidence that the block is table/legend/footnote/template metadata rather than prose.

---

# 7. Duplicate handling rule

If duplicate metadata is detected:

```text
duplicateMetadataCountBeforeAction > 0
```

the system must either:

```text
A. remove the duplicate metadata safely
```

or:

```text
B. reject the entire non-prose paragraph
```

After action:

```text
duplicateMetadataCountAfterRepair = 0
```

is mandatory.

Counting duplicates without acting on them is NOT completion.

---

# 8. Metrics must be computed AFTER action

This is critical.

Do NOT calculate final metrics before rejected paragraphs are removed.

Final metrics must reflect the FINAL stored tree.

Recompute:

```text
sectionParagraphCount
totalParagraphCount
totalRecursiveParagraphCount
eligibleRecursiveParagraphCount

eligibleParagraphCount
cleanParagraphCount
repairedParagraphCount
rejectedNonProseParagraphCount
failedResidualParagraphCount

residualMarkupMatchCountAfterRepair
serializationResidueCountAfterRepair
duplicateMetadataCountAfterRepair
nonProseDetectedCount
acceptancePassed
```

If a paragraph is rejected:

```text
rejectedNonProseParagraphCount >= 1
```

for South Korea is expected.

---

# 9. Recursive-count consistency

After rejection/removal, ensure recursive counts are recalculated.

Hard consistency checks:

```text
eligibleRecursiveParagraphCount == eligibleParagraphCount
```

and all reported paragraph counts must reflect the final tree.

Do NOT leave pre-action counts in metrics.

---

# 10. Body consistency

For every section recursively:

```text
section.body
==
section.paragraphs.map(p => p.text).join("\n\n")
```

after all repair/rejection actions.

No stale text is allowed.

For South Korea `Administrative divisions`, the rejected p1 content must not remain in `body`.

---

# 11. Etymology regression

The previous defect:

```text
literal translationlit.
```

is already fixed.

Preserve the corrected form:

```text
lit. 'Great Han Empire'
lit. 'Great Han'
lit. 'Great Han Republic'
```

Do not regress it.

---

# 12. Semantic regression

Preserve exactly:

```text
moved the capital to Hanseong
literature, religion, and science
Great Han Empire
Great Han Republic
```

Do not reintroduce destructive cleanup.

---

# 13. Hard acceptance logic

`acceptancePassed = true` ONLY if ALL are true:

```text
failedResidualParagraphCount == 0
AND residualMarkupMatchCountAfterRepair == 0
AND serializationResidueCountAfterRepair == 0
AND duplicateMetadataCountAfterRepair == 0
AND eligibleRecursiveParagraphCount == eligibleParagraphCount
AND allBodyConsistencyChecksPassed == true
AND allLiveAcceptanceCasesPassed == true
```

No warnings may override this.

---

# 14. Required local tests

Before live tests, add/confirm tests for:

## Test A — Detection → action

Input:
- duplicate/non-prose paragraph detected.

Expected:
- paragraph classified `REJECTED_NON_PROSE`;
- removed from extraction `paragraphs[]`.

## Test B — Body rebuild

Input:
- section with prose p0 + rejected p1.

Expected:

```text
paragraphs = [p0]
body = p0.text
```

No p1 text remains.

## Test C — Metrics after rejection

Expected:

```text
rejectedNonProseParagraphCount = 1
duplicateMetadataCountAfterRepair = 0
```

## Test D — False acceptance prevention

If any duplicate remains:

```text
acceptancePassed = false
```

## Test E — Recursive count recomputation

Counts must reflect the final retained tree.

## Test F — Semantic preservation

Required phrases remain unchanged.

---

# 15. LIVE ACCEPTANCE SET — SAME TASK, ALL REQUIRED

Use the same 5 real registry entities:

```text
South Korea
France
United Kingdom
Ottoman Empire
Namibia
```

Use actual HA entity IDs and normal production path.

No invented IDs.

No manual shortcut.

Do NOT run the full 3,004.

---

# 16. Per-article PASS conditions

For EACH of the 5 articles:

```text
failedResidualParagraphCount = 0
residualMarkupMatchCountAfterRepair = 0
serializationResidueCountAfterRepair = 0
duplicateMetadataCountAfterRepair = 0
eligibleRecursiveParagraphCount = eligibleParagraphCount
allBodyConsistencyChecksPassed = true
acceptancePassed = true
```

If one fails:

```text
fix it within THIS SAME WO
then rerun ALL 5
```

Do not stop after only South Korea passes.

---

# 17. Mandatory direct stored-output inspection

Automated metrics are not sufficient.

For South Korea, inspect actual final JSON.

## 17.1 Administrative divisions

Final expected structure:

```text
paragraphs:
  p0 = legitimate prose
  no p1 table-note metadata
```

Required absence from both `body` and `paragraphs[]`:

```text
a Revised Romanisation;
b See Names of Seoul;
c As of May 2018...
d Areas that belong...
e Partially controlled...
```

when these appear as the duplicated metadata block.

## 17.2 Etymology

Must contain readable `lit.` form.

Must not contain:

```text
literal translationlit.
```

## 17.3 Unified dynasties

Must retain:

```text
moved the capital to Hanseong
literature, religion, and science
```

---

# 18. Mandatory 5-article evidence table

The final report must include one row for each live article:

```text
entity
haEntityId
canonicalTitle
revisionId
eligibleRecursiveParagraphCount
eligibleParagraphCount
rejectedNonProseParagraphCount
failedResidualParagraphCount
residualMarkupMatchCountAfterRepair
serializationResidueCountAfterRepair
duplicateMetadataCountAfterRepair
bodyConsistencyPassed
acceptancePassed
```

All 5 rows must PASS.

---

# 19. SAME-WO REPAIR LOOP

This instruction is mandatory:

```text
run local tests
↓
run 5 live cases
↓
inspect actual stored output
↓
if ANY failure:
    fix code
    rerun local tests
    rerun ALL 5 live cases
    reinspect
↓
repeat until all PASS
```

Do not exit after discovering another defect.

Do not request another WO.

---

# 20. No cosmetic scope expansion

Do NOT spend time polishing:

- general Wikipedia style;
- harmless citation spacing;
- utility sections excluded from extraction;
- typography unrelated to historical extraction.

Finish only what blocks 03a close-out.

---

# 21. SUCCESS STATE

The ONLY successful result is:

```text
WO-SCRIPT-08-R2 STATUS: PASS
03a FINAL STATUS: CLOSED
READY_FOR_FULL_03A_BATCH
```

This requires all 5 live cases to satisfy every hard condition.

---

# 22. FAILURE / BLOCKED state

If any condition remains unmet after attempted repair:

```text
WO-SCRIPT-08-R2 STATUS: FAIL
03a FINAL STATUS: NOT CLOSED
READY_FOR_FULL_03A_BATCH: NO
```

If an actual external dependency prevents execution:

```text
STATUS: BLOCKED
```

with exact evidence.

No PARTIAL PASS.

---

# 23. Required final report

Create:

```text
reports/pipeline-script/
WO-SCRIPT-08-R2-03a-final-action-closeout.md
```

Required sections:

```text
1. Root cause of missing action stage
2. Files modified
3. Detection → classification → action implementation
4. Rejected paragraph handling
5. Body rebuild implementation
6. Post-action metric recomputation
7. Recursive count consistency
8. Local tests
9. Five live acceptance results
10. South Korea direct stored-output inspection
11. Semantic regression checks
12. External API calls
13. LLM calls = 0
14. Full 3,004 batch executed = NO
15. Final decision
```

---

# 24. Strict execution constraints

```text
ONE coding agent
ONE writer
NO subagents
NO recursive task spawning
NO parallel writers
NO LLM
NO OpenRouter
NO DB migration
NO 03b–21 changes
NO Cesium changes
NO full 3,004 batch
```

---

# 25. OMP EXECUTION PROMPT

Finish WO-SCRIPT-08 completely.

The latest `South_Korea(6).json` already detects duplicate metadata and correctly sets `acceptancePassed=false`.

The remaining bug is that detection is not being converted into an action.

Implement the missing action stage:

```text
detect duplicate/non-prose
→ classify
→ remove/reject from extraction paragraphs
→ rebuild body
→ recompute all metrics from final stored tree
→ rerun hard acceptance
```

For South Korea, `Administrative divisions:p1` is table/footnote metadata and must not remain in extraction `paragraphs[]` or `body`.

Do not just count it.

Do not create another detector and stop.

Do not redesign the parser.

Preserve the already-fixed Etymology output and semantic phrases.

Run local tests, then ALL 5 live cases:

```text
South Korea
France
United Kingdom
Ottoman Empire
Namibia
```

If ANY case fails, fix it within THIS SAME task and rerun ALL 5.

Do not return PARTIAL PASS.

Do not ask for another work order.

Do not run all 3,004 entities.

Do not modify 03b–21.

Do not use an LLM.

Successful completion requires exactly:

```text
WO-SCRIPT-08-R2 STATUS: PASS
03a FINAL STATUS: CLOSED
READY_FOR_FULL_03A_BATCH
```

Otherwise report FAIL or BLOCKED with exact evidence.

**APPLY THE DETECTION RESULT TO THE ACTUAL OUTPUT, REBUILD, RECOMPUTE, AND CLOSE 03a.**
