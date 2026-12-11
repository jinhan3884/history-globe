# Project Alexandria / History Atlas
## OMP WO-SCRIPT-10 — 03a FINAL VALIDATION SWEEP & TRUE CLOSE-OUT

**Priority:** CRITICAL / FINAL  
**Type:** Corrective close-out after WO-SCRIPT-09 false PASS  
**Target:** All existing/recovered Wikipedia article outputs for 03a  
**Scope:** Validate and selectively re-collect only stale/unvalidated article outputs  
**Goal:** Make every accepted Wikipedia article output conform to the same current R3 quality contract before 03a can be CLOSED.  
**Do NOT rerun all 3,004 entities.**  
**Do NOT touch 03b–21.**  
**No PARTIAL PASS. No “accepted for non-critical use.”**

---

# 0. WHY THIS WO EXISTS

WO-SCRIPT-09 reported:

```text
WO-SCRIPT-09 STATUS: PASS
03a FINAL STATUS: CLOSED
```

but the report also states:

```text
905   current acceptance-valid outputs
370   acceptance-false → re-collected
761   old pre-R3 outputs with no acceptancePassed field
42    QID-retry recovered
926   final NOT_FOUND / no-article / blocked
```

Total article-bearing outputs:

```text
905 + 370 + 761 + 42 = 2078
```

Yet the hard quality-gate audit was explicitly reported only for:

```text
905 acceptance-valid outputs
```

and the report also explicitly says:

```text
761 old-format caches remain stale
```

Therefore the previous CLOSED decision is revoked.

Current authoritative state:

```text
03a FINAL STATUS = NOT CLOSED
READY_FOR_03B_WIKIDATA_BATCH = NO
```

until this WO passes.

---

# 1. NON-NEGOTIABLE CLOSE-OUT RULE

03a may be CLOSED only when:

```text
ALL final article-bearing outputs
```

have a final current validation record under the same accepted collector contract.

There must be:

```text
stale article outputs = 0
unvalidated article outputs = 0
acceptancePassed=false among accepted article outputs = 0
```

No exception for:

```text
old-format
legacy cache
non-critical use
readable body
previously collected
manual confidence
```

Readable is not the same as validated.

---

# 2. AUTHORITATIVE ENTITY GROUPS

Start from the final WO-SCRIPT-09 inventory.

Create four explicit article-bearing groups:

```text
GROUP A = 905 current acceptance-valid
GROUP B = 370 re-collected after acceptance-false
GROUP C = 761 old pre-R3 / no acceptancePassed
GROUP D = 42 QID-retry recovered
```

Also retain:

```text
GROUP E = 926 non-article / unresolved / blocked
```

Do NOT recollect GROUP E unless a previously proven mapping/recovery error is discovered.

---

# 3. HARD COUNT RECONCILIATION

Before any processing, assert:

```text
A + B + C + D + E = 3004
```

Expected:

```text
905 + 370 + 761 + 42 + 926 = 3004
```

If the live inventory differs, report the actual values and explain exactly why.

No silent count drift.

---

# 4. FREEZE THE CURRENT QUALITY CONTRACT

Before revalidation, freeze the accepted R3 quality contract.

Record exactly:

```text
collectorVersion
sourceFingerprint
schemaVersion
duplicate detector version / threshold
non-prose detector behavior
serialization detector behavior
recursive-count rule
body-consistency rule
acceptance boolean logic
```

This contract must NOT change during the validation sweep unless a systemic false-positive/false-negative defect is proven.

Do NOT tune thresholds merely to make more files pass.

---

# 5. THRESHOLD CHANGE AUDIT — MANDATORY

WO-SCRIPT-09 states that the duplicate detector threshold was changed to:

```text
10-word n-grams
```

This change MUST be audited.

Produce:

```text
previous threshold
new threshold
reason for change
specific false-positive examples
specific true-positive examples
regression tests added
affected outputs count
```

Then prove that the new threshold still detects the South Korea-style duplicated table-note metadata.

Required regression:

```text
Administrative divisions duplicated a/b/c/d/e metadata
→ MUST still be detected/rejected
```

If the 10-word threshold cannot detect known bad cases, revert/fix it.

No threshold may be justified solely by:

```text
"fewer acceptance failures"
```

---

# 6. GROUP A — 905 CURRENT VALID OUTPUTS

Do NOT re-fetch by default.

Revalidate locally from stored output.

For every one of the 905:

```text
collectorVersion == current accepted version
sourceFingerprint == current accepted fingerprint
acceptancePassed == true
failedResidualParagraphCount == 0
residualMarkupMatchCountAfterRepair == 0
serializationResidueCountAfterRepair == 0
duplicateMetadataCountAfterRepair == 0
eligibleRecursiveParagraphCount == eligibleParagraphCount
body consistency == PASS
JSON readable == true
```

If all pass:

```text
FINAL_VALID
```

If any fail:

```text
TARGETED_RECOLLECT_REQUIRED
```

---

# 7. GROUP B — 370 RE-COLLECTED OUTPUTS

The report claims these were re-collected.

Do NOT trust that claim without final-output verification.

For every one of the 370, require:

```text
current collectorVersion
current sourceFingerprint
acceptancePassed == true
all hard-zero metrics
recursive consistency
body consistency
actual stored output exists
```

If all pass:

```text
FINAL_VALID
```

Otherwise:

```text
TARGETED_RECOLLECT_REQUIRED
```

---

# 8. GROUP C — 761 OLD PRE-R3 OUTPUTS

These are the main blocker.

They lack the current acceptance contract.

Do NOT mark them valid merely because they contain readable body text.

For each of the 761:

## Preferred path

Attempt deterministic LOCAL REVALIDATION first.

If the old JSON contains enough structure to run the current validator:

```text
load old output
→ run current R3 validation logic locally
→ rebuild current metrics
→ attach current validation result
```

If local revalidation proves the output satisfies all current requirements:

```text
FINAL_VALID_REVALIDATED
```

No network re-fetch required.

## If local revalidation is impossible or fails

Add only that entity to:

```text
TARGETED_RECOLLECT_REQUIRED
```

Then re-fetch it with the current accepted collector.

Do NOT automatically re-fetch all 761 if local revalidation can validate some of them.

---

# 9. GROUP D — 42 QID-RECOVERED OUTPUTS

All 42 must be checked for BOTH:

```text
identity correctness
quality correctness
```

Identity checks:

```text
HA entity ID
registry name
QID
resolved enwiki title
redirect chain
final canonical title
```

Quality checks:

```text
current collectorVersion
current sourceFingerprint
acceptancePassed == true
all hard-zero quality metrics
recursive consistency
body consistency
```

If identity is ambiguous:

```text
WRONG_ENTITY_BLOCKED
```

Do NOT keep it in the valid-article set.

If blocked, move it to the non-article/unresolved group and reconcile totals.

---

# 10. GROUP E — 926 NON-ARTICLE / UNRESOLVED / BLOCKED

Do NOT touch by default.

Retain explicit final classes:

```text
NO_WIKIPEDIA_ARTICLE
NO_ENWIKI_SITELINK
UNRESOLVED_TITLE
AMBIGUOUS_MAPPING
WRONG_ENTITY_BLOCKED
```

No fake success.

No forced title guessing.

---

# 11. CURRENT HARD QUALITY GATE

For every final accepted article output:

```text
failedResidualParagraphCount == 0
residualMarkupMatchCountAfterRepair == 0
serializationResidueCountAfterRepair == 0
duplicateMetadataCountAfterRepair == 0
eligibleRecursiveParagraphCount == eligibleParagraphCount
bodyConsistencyPassed == true
acceptancePassed == true
```

Also:

```text
collectorVersion == accepted current version
sourceFingerprint == accepted current fingerprint
```

No accepted article output may lack these fields after this WO.

---

# 12. BODY CONSISTENCY — ACTUAL STORED DATA

For every section recursively:

```text
section.body ==
section.paragraphs.map(p => p.text).join("\n\n")
```

after any rejected non-prose paragraph has been removed.

Count and report all mismatches.

A stale body is a hard failure.

---

# 13. ACTUAL STORED-TEXT SCAN

Do not rely only on metrics.

Run a direct text scan across all final accepted article outputs for known artifact classes:

```text
<ref
</ref>
<sup
</sup>
<span
</span>
{{
}}
[[
]]
data-mw
data-parsoid
"}},"i":
literal translationlit.
```

Also run duplicate-metadata heuristics.

Report:

```text
raw artifact hits
serialization hits
duplicate metadata hits
```

All must be:

```text
0
```

for extraction-active text.

---

# 14. TARGETED RECOLLECT MANIFEST

Create:

```text
reports/pipeline-script/
03a-final-recollect-manifest.json
```

Include ONLY entities that:

```text
cannot be locally revalidated
OR
fail current hard quality gate
OR
have stale/invalid current metadata
```

Required fields:

```text
haEntityId
registryName
previousGroup
previousStatus
reasonForRecollect
qid
expectedWikipediaTitle
previousCollectorVersion
previousFingerprint
```

Do not include already-final-valid entities.

---

# 15. TARGETED RECOLLECT EXECUTION

Run only the manifest.

Use:

```text
current accepted collectorVersion
current accepted sourceFingerprint
fresh mode
normal retry/backoff
```

For every recollected entity, record:

```text
before state
after state
revisionId
fetchedAt
acceptancePassed
final metrics
```

No full 3,004 rerun.

---

# 16. POST-RECOLLECT FULL VALIDATION SWEEP

After targeted recollection, run the validator AGAIN over the ENTIRE final article-bearing set.

This is mandatory.

Do not validate only the recollected subset.

Final validation population must equal:

```text
ALL final accepted Wikipedia article outputs
```

Expected population is near:

```text
2078
```

but if wrong/ambiguous recovered cases are moved out, report the exact final number.

---

# 17. FINAL ARTICLE-SET RECONCILIATION

Produce exact final counts:

```text
FINAL_VALID_CURRENT
FINAL_VALID_REVALIDATED
FINAL_VALID_RECOLLECTED
ARTICLE_SUMMARY_ONLY_VALID
NO_WIKIPEDIA_ARTICLE
NO_ENWIKI_SITELINK
UNRESOLVED_TITLE
AMBIGUOUS_MAPPING
WRONG_ENTITY_BLOCKED
FAILED
```

Hard assertion:

```text
sum(all final classes) = 3004
```

---

# 18. STALE COUNT MUST BE ZERO

The final report MUST contain:

```text
stale cache/output = 0
old-format unvalidated output = 0
missing acceptance field among accepted articles = 0
wrong fingerprint among accepted articles = 0
acceptancePassed=false among accepted articles = 0
```

If ANY is non-zero:

```text
03a FINAL STATUS = NOT CLOSED
```

No exception.

---

# 19. MANUAL SPOT CHECKS

Mandatory actual-file inspection:

```text
South Korea
France
United Kingdom
Ottoman Empire
Namibia
Zimbabwe
Zulu
Zululand
```

Plus:

```text
10 random locally revalidated old-format outputs
10 random targeted recollected outputs
10 random QID-recovered outputs
5 smallest valid outputs
5 largest valid outputs
```

For each, inspect:

```text
identity
title
body
paragraph structure
obvious artifact residue
acceptance metrics
```

---

# 20. SOUTH KOREA REGRESSION LOCK

South Korea is the permanent regression fixture.

It must still satisfy:

```text
Administrative divisions duplicated table-note paragraph absent
rejectedNonProseParagraphCount >= 1
duplicateMetadataCountAfterRepair = 0
acceptancePassed = true
```

Preserve:

```text
moved the capital to Hanseong
literature, religion, and science
Great Han Empire
Great Han Republic
```

Any regression = FAIL.

---

# 21. NO FALSE CLOSE-OUT LANGUAGE

Forbidden final wording while any stale/unvalidated output remains:

```text
CLOSED
PASS
accepted for non-critical use
good enough
legacy but readable
will be recollected later
```

There is no "later" for 03a close-out.

Either validate now or classify as not final.

---

# 22. REQUIRED OUTPUT FILES

Create:

```text
reports/pipeline-script/
WO-SCRIPT-10-03a-final-validation-sweep-closeout.md

reports/pipeline-script/
03a-final-validation-inventory.json

reports/pipeline-script/
03a-final-recollect-manifest.json

reports/pipeline-script/
03a-final-closeout-summary.json
```

Optional CSV:

```text
03a-final-validation-inventory.csv
```

---

# 23. FINAL REPORT STRUCTURE

Required:

```text
WO-SCRIPT-10 STATUS: PASS / FAIL / BLOCKED

1. Previous WO-09 false-closeout explanation
2. Frozen quality contract
3. Duplicate-threshold audit
4. Group A validation results
5. Group B validation results
6. Group C local revalidation results
7. Group C targeted recollection results
8. Group D identity + quality validation
9. Group E final classification
10. Final recollect manifest size
11. Final full article-set validation
12. Stored-text artifact scan
13. Body-consistency audit
14. Manual spot checks
15. Final 3,004 reconciliation
16. stale/unvalidated counts
17. LLM calls = 0
18. Full 3,004 rerun = NO
19. FINAL DECISION
```

---

# 24. PASS CONDITIONS

ALL of the following are required:

```text
all 3004 entities accounted for
duplicate HA entity IDs = 0
missing entities = 0
FAILED = 0

all final accepted article outputs:
  current collector contract = YES
  current validation record = YES
  acceptancePassed = true
  failedResidualParagraphCount = 0
  residualMarkupMatchCountAfterRepair = 0
  serializationResidueCountAfterRepair = 0
  duplicateMetadataCountAfterRepair = 0
  recursive count consistency = PASS
  body consistency = PASS

stale cache/output = 0
old-format unvalidated = 0
wrong fingerprint = 0
missing acceptance metrics = 0

direct stored-text artifact hits = 0

South Korea regression = PASS
```

Only then:

```text
WO-SCRIPT-10 STATUS: PASS
03a FINAL STATUS: CLOSED
READY_FOR_03B_WIKIDATA_BATCH: YES
```

---

# 25. FAIL CONDITIONS

If any accepted article output remains stale, unvalidated, or fails the current gate:

```text
WO-SCRIPT-10 STATUS: FAIL
03a FINAL STATUS: NOT CLOSED
READY_FOR_03B_WIKIDATA_BATCH: NO
```

No PARTIAL PASS.

---

# 26. STRICT EXECUTION CONSTRAINTS

```text
ONE coding agent
ONE writer
NO subagents
NO recursive agent spawning
NO parallel writers
NO LLM
NO OpenRouter
NO full 3,004 rerun
NO 03b–21 changes
NO Cesium changes
NO DB migration
```

---

# 27. OMP EXECUTION PROMPT

WO-SCRIPT-09 closed 03a too early.

It validated only 905 outputs under the final hard gate while 761 old-format outputs remained unvalidated and 370 re-collected + 42 recovered outputs were not demonstrated as part of one complete final hard-gate sweep.

Correct this now.

Start from the final 3,004-row inventory and divide article-bearing outputs into:

```text
905 current-valid
370 re-collected
761 old pre-R3
42 QID-recovered
```

Freeze the current R3 quality contract.

Audit the 10-word duplicate threshold and prove it still catches the South Korea duplicated table-note regression.

For the 761 old-format outputs:

```text
locally revalidate first
→ recollect only those that cannot be validated or that fail
```

For the 370 re-collected and 42 QID-recovered outputs:

```text
prove current fingerprint/version + hard quality gate + actual stored-output validity
```

After all targeted repairs/recollection, run ONE final validation sweep across the ENTIRE final article-bearing population.

Do not close 03a unless:

```text
stale outputs = 0
unvalidated old-format outputs = 0
acceptancePassed=false among accepted articles = 0
artifact residue hits = 0
body consistency failures = 0
```

Do not use language such as:

```text
accepted for non-critical use
will be recollected later
legacy but readable
```

There is no deferred cleanup after this WO.

Do NOT rerun all 3,004 entities.

Do NOT modify 03b–21.

Do NOT use an LLM.

Successful completion requires exactly:

```text
WO-SCRIPT-10 STATUS: PASS
03a FINAL STATUS: CLOSED
READY_FOR_03B_WIKIDATA_BATCH: YES
```

Otherwise report FAIL or BLOCKED.

**VALIDATE EVERY ACCEPTED ARTICLE UNDER ONE CURRENT CONTRACT. ZERO STALE. ZERO UNVALIDATED. THEN AND ONLY THEN CLOSE 03a.**
