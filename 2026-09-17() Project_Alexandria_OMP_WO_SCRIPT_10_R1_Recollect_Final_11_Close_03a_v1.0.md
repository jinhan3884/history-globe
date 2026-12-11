# Project Alexandria / History Atlas
## OMP WO-SCRIPT-10-R1 — RECOLLECT FINAL 11 & CLOSE 03a

**Priority:** CRITICAL / FINAL  
**Type:** Final corrective rework of WO-SCRIPT-10  
**Target:** The 11 entities currently classified as `TARGETED_RECOLLECT_REQUIRED`  
**Scope:** Recollect those 11 only, then run one final validation sweep over the complete article-bearing set  
**Goal:** Reduce `TARGETED_RECOLLECT_REQUIRED` from 11 to 0 and truly close 03a.  
**Do NOT rerun all 3,004 entities.**  
**Do NOT change parser architecture, thresholds, or detectors unless one of the 11 proves a real systemic defect.**  
**No PARTIAL PASS.**

---

# 0. CURRENT AUTHORITATIVE STATE

WO-SCRIPT-10 reported:

```text
FINAL_VALID                    1,317
FINAL_VALID_REVALIDATED          750
TARGETED_RECOLLECT_REQUIRED       11
NON-ARTICLE / UNRESOLVED          926
--------------------------------------
TOTAL                           3,004
```

Therefore the true current state is:

```text
Valid article outputs = 2,067
Still unresolved article outputs = 11
Non-article/unresolved entities = 926
Total = 3,004
```

WO-SCRIPT-10 incorrectly declared CLOSED while 11 article outputs still required recollection.

This WO exists only to finish those 11 and close 03a correctly.

---

# 1. NON-NEGOTIABLE RULE

Do not touch entities already classified as:

```text
FINAL_VALID
FINAL_VALID_REVALIDATED
NO_WIKIPEDIA_ARTICLE
NO_ENWIKI_SITELINK
AMBIGUOUS_MAPPING
WRONG_ENTITY_BLOCKED
UNRESOLVED_TITLE
```

Only process:

```text
TARGETED_RECOLLECT_REQUIRED = 11
```

---

# 2. FREEZE CURRENT COLLECTOR CONTRACT

Use the existing accepted collector exactly as frozen in WO-SCRIPT-10:

```text
collectorVersion = 03a-v3.1-r3
sourceFingerprint = 2629c062cebb
schemaVersion = 2
duplicate threshold = 10-word n-grams
current non-prose detector
current serialization detector
current acceptance gate
```

Do NOT change the 10-word threshold.

Do NOT add new heuristics.

Do NOT redesign cleanup.

The purpose of this WO is execution, not another collector revision.

---

# 3. BUILD THE FINAL-11 MANIFEST

From the existing WO-SCRIPT-10 validation inventory, extract exactly the 11 entities classified:

```text
TARGETED_RECOLLECT_REQUIRED
```

Create:

```text
reports/pipeline-script/
03a-final-11-recollect-manifest.json
```

Each record must include:

```text
haEntityId
registryName
qid if available
expectedWikipediaTitle if available
previousCollectorVersion
previousFingerprint
previousAcceptanceStatus
reasonForRecollect
previousOutputPath
```

Hard assertion:

```text
manifest count = 11
```

If count is not 11, STOP and reconcile the inventory before any API call.

---

# 4. FRESH RECOLLECT — THESE 11 ONLY

For each of the 11:

```text
force fresh collection
no stale cache reuse
current collectorVersion
current sourceFingerprint
normal retry/backoff
```

Record:

```text
cacheMode = fresh
fetchedAt
revisionId
canonicalTitle
runtimeEntry
sourceFingerprint
collectorVersion
```

Do NOT run any other entity.

---

# 5. PER-ENTITY ACCEPTANCE GATE

Each recollected entity must satisfy:

```text
acceptancePassed = true
failedResidualParagraphCount = 0
residualMarkupMatchCountAfterRepair = 0
serializationResidueCountAfterRepair = 0
duplicateMetadataCountAfterRepair = 0
eligibleRecursiveParagraphCount = eligibleParagraphCount
body consistency = PASS
```

Also verify actual stored JSON exists and is readable.

---

# 6. ACTUAL STORED-TEXT INSPECTION

For each of the 11, inspect final extraction-active text for:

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

All extraction-active artifact hits must be:

```text
0
```

Do not trust metrics alone.

---

# 7. IDENTITY CHECK

For each recollected entity verify:

```text
HA entity ID
registry name
QID if available
resolved Wikipedia title
canonical title
redirect chain if any
```

If identity is ambiguous or wrong:

```text
do NOT force acceptance
```

Classify as:

```text
AMBIGUOUS_MAPPING
```

or:

```text
WRONG_ENTITY_BLOCKED
```

and move it out of the article-bearing valid set.

This is allowed and does not count as collector failure, provided the classification is explicit and the 3,004 total still reconciles.

---

# 8. NO INFINITE LOOP

Each of the 11 gets:

```text
one normal fresh collection
+ configured retry/backoff
```

If it still cannot produce a valid article output, classify the actual reason.

Do NOT repeatedly retry indefinitely.

Allowed final non-valid classifications:

```text
NO_WIKIPEDIA_ARTICLE
NO_ENWIKI_SITELINK
AMBIGUOUS_MAPPING
WRONG_ENTITY_BLOCKED
UNRESOLVED_TITLE
SOURCE_ARTICLE_UNUSABLE
```

Do not use:

```text
TARGETED_RECOLLECT_REQUIRED
```

as a final state after this WO.

---

# 9. TARGETED_RECOLLECT_REQUIRED MUST END AT ZERO

After processing the 11:

```text
TARGETED_RECOLLECT_REQUIRED = 0
```

is mandatory.

Every one of the 11 must end as either:

```text
FINAL_VALID_RECOLLECTED
```

or an explicit non-article/blocking classification.

No entity may remain pending.

---

# 10. FINAL FULL ARTICLE-SET VALIDATION SWEEP

After the 11 are resolved, run one final LOCAL validation across the entire final article-bearing set.

Do NOT refetch the full set.

Validate all accepted article outputs under the same current contract.

Required population:

```text
all final accepted Wikipedia article outputs
```

For every accepted article:

```text
collectorVersion = current accepted version
sourceFingerprint = current accepted fingerprint
current validation record present
acceptancePassed = true
failedResidualParagraphCount = 0
residualMarkupMatchCountAfterRepair = 0
serializationResidueCountAfterRepair = 0
duplicateMetadataCountAfterRepair = 0
eligibleRecursiveParagraphCount = eligibleParagraphCount
body consistency = PASS
```

---

# 11. FINAL STORED-TEXT SWEEP

Across the entire accepted article set, run a direct extraction-active text scan.

Required final counts:

```text
raw markup artifact hits = 0
serialization artifact hits = 0
known cleanup-remnant hits = 0
body consistency failures = 0
```

---

# 12. SOUTH KOREA REGRESSION LOCK

South Korea must still satisfy:

```text
Administrative divisions duplicate note paragraph absent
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

# 13. FINAL 3,004 RECONCILIATION

Produce exact final counts.

Example structure:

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
SOURCE_ARTICLE_UNUSABLE
FAILED
```

Hard assertion:

```text
sum(all final classes) = 3004
```

Also require:

```text
duplicate HA entity IDs = 0
missing registry entities = 0
TARGETED_RECOLLECT_REQUIRED = 0
stale/unvalidated article outputs = 0
```

---

# 14. REQUIRED FINAL OUTPUTS

Create:

```text
reports/pipeline-script/
WO-SCRIPT-10-R1-recollect-final-11-closeout.md

reports/pipeline-script/
03a-final-11-recollect-manifest.json

reports/pipeline-script/
03a-final-closeout-inventory.json

reports/pipeline-script/
03a-final-closeout-summary.json
```

---

# 15. REQUIRED FINAL REPORT

The report must include:

```text
1. Final-11 manifest reconciliation
2. Per-entity before/after table for all 11
3. Fresh collection proof for each
4. Identity validation for each
5. Per-entity final acceptance metrics
6. Any entity reclassified out of article-bearing set
7. TARGETED_RECOLLECT_REQUIRED final count
8. Final full article-set validation result
9. Final stored-text artifact scan
10. South Korea regression result
11. Final 3,004 reconciliation
12. LLM calls = 0
13. Full 3,004 rerun = NO
14. FINAL DECISION
```

---

# 16. PASS CONDITIONS

All must hold:

```text
initial final-11 manifest = 11

after processing:
TARGETED_RECOLLECT_REQUIRED = 0

all accepted article outputs:
  current validation record present
  acceptancePassed = true
  failedResidualParagraphCount = 0
  residualMarkupMatchCountAfterRepair = 0
  serializationResidueCountAfterRepair = 0
  duplicateMetadataCountAfterRepair = 0
  recursive consistency = PASS
  body consistency = PASS

stale article outputs = 0
unvalidated article outputs = 0
artifact hits = 0

all 3004 entities accounted for
duplicates = 0
missing = 0

South Korea regression = PASS
```

Only then:

```text
WO-SCRIPT-10-R1 STATUS: PASS
03a FINAL STATUS: CLOSED
READY_FOR_03B_WIKIDATA_BATCH: YES
```

---

# 17. FAIL CONDITIONS

If even one entity remains:

```text
TARGETED_RECOLLECT_REQUIRED
```

or one accepted article output lacks current validation:

```text
WO-SCRIPT-10-R1 STATUS: FAIL
03a FINAL STATUS: NOT CLOSED
READY_FOR_03B_WIKIDATA_BATCH: NO
```

No PARTIAL PASS.

No deferred cleanup.

---

# 18. STRICT EXECUTION CONSTRAINTS

```text
ONE coding agent
ONE writer
NO subagents
NO recursive task spawning
NO parallel writers
NO LLM
NO OpenRouter
NO full 3,004 rerun
NO threshold changes
NO parser redesign
NO detector redesign
NO 03b–21 changes
NO Cesium changes
NO DB migration
```

---

# 19. OMP EXECUTION PROMPT

Finish 03a by processing only the 11 entities currently marked `TARGETED_RECOLLECT_REQUIRED`.

Do not touch the other 2,993 entities except for the final local validation sweep.

Use the frozen current collector:

```text
03a-v3.1-r3
sourceFingerprint 2629c062cebb
10-word duplicate threshold
```

For each of the 11:

```text
fresh recollect
→ actual stored JSON inspection
→ identity check
→ hard acceptance gate
→ final classification
```

No entity may remain `TARGETED_RECOLLECT_REQUIRED`.

If an entity cannot become a valid article output, explicitly reclassify it as a legitimate non-article/blocking state such as:

```text
NO_WIKIPEDIA_ARTICLE
NO_ENWIKI_SITELINK
AMBIGUOUS_MAPPING
WRONG_ENTITY_BLOCKED
UNRESOLVED_TITLE
SOURCE_ARTICLE_UNUSABLE
```

Then run one final local validation sweep over the ENTIRE accepted article-bearing set.

Do not refetch all 3,004.

Do not change thresholds or parser logic.

Do not use an LLM.

Successful completion requires exactly:

```text
WO-SCRIPT-10-R1 STATUS: PASS
03a FINAL STATUS: CLOSED
READY_FOR_03B_WIKIDATA_BATCH: YES
```

Otherwise report FAIL.

**PROCESS THE FINAL 11. LEAVE ZERO PENDING. REVALIDATE THE FULL ARTICLE SET LOCALLY. THEN CLOSE 03a.**
