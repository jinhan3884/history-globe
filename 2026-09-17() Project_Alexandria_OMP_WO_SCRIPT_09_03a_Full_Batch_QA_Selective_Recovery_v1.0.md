# Project Alexandria / History Atlas
## OMP WO-SCRIPT-09 — 03a FULL BATCH QA + SELECTIVE RECOVERY + FINAL CLOSE-OUT

**Priority:** CRITICAL  
**Target:** Completed 03a Wikipedia full-batch outputs  
**Scope:** QA + classification + selective recovery ONLY  
**Goal:** Audit the completed 3,004-entity Wikipedia batch, identify true gaps vs legitimate no-article cases, selectively retry only recoverable cases, and make the final 03a close-out decision.  
**Do NOT rerun the full 3,004 batch.**  
**Do NOT redesign `03a_collect_wikipedia.ts` unless a systemic defect is proven.**

---

# 0. Authoritative batch result

The completed 03a batch reported:

```text
Batch complete:
fetched   = 1686
not-found = 968
failed    = 0
skipped   = 350
total     = 3004
time      = 22652.8 sec
```

Approximate runtime:

```text
6 h 17 min
```

Observed end-of-batch examples included:

```text
Zimbabwe       → ARTICLE_WITH_SECTION_BODY
Ziobain Siona  → ARTICLE_NOT_FOUND
Zo'e           → ARTICLE_NOT_FOUND
Zoro Pangyjej  → ARTICLE_NOT_FOUND
Zulu           → ARTICLE_SUMMARY_ONLY
Zululand       → ARTICLE_SUMMARY_ONLY
Zuimi          → ARTICLE_SUMMARY_ONLY
```

The batch completed without runtime failure:

```text
failed = 0
```

This WO starts from the existing batch output.

---

# 1. Final operating rule

DO NOT immediately recollect all 3,004 entities.

The required flow is:

```text
existing 3,004 outputs
↓
inventory
↓
aggregate QA
↓
status classification
↓
quality-gate verification
↓
NOT_FOUND root-cause classification
↓
SUMMARY_ONLY root-cause classification
↓
selective retry ONLY where recoverable
↓
recompute aggregate QA
↓
final 03a close-out decision
```

If systemic defects are discovered:

```text
repair the smallest responsible 03a component
↓
retry affected subset only
```

Do NOT restart the entire batch unless a systemic bug proves that the majority of outputs are invalid.

---

# 2. Strict scope

Allowed:

```text
read current 03a batch outputs
read registry/entity-resolution data needed for classification
read current 03a cache/checkpoint/status files
write QA reports
write selective-retry lists/manifests
run targeted Wikipedia API retries for selected entities
make minimal 03a repair ONLY if a systemic defect is proven
```

Do NOT modify:

```text
03b_collect_wikidata.ts
03c_collect_ohm.ts
04_store_raw_sources.ts
05_resolve_entities.ts
06–21
Cesium UI
KG/K2/K3/K4/K5
database architecture
polygon data
```

No LLM/OpenRouter.

---

# 3. Phase A — Build the authoritative 3,004-entity inventory

Create one inventory row for every registry entity.

Required fields:

```text
haEntityId
registryName
qid if available
resolvedWikipediaTitle if available
status
outputPath
collectorVersion
sourceFingerprint
revisionId
fetchedAt
cacheMode
acceptancePassed
leadParagraphCount
sectionCount
eligibleParagraphCount
rejectedNonProseParagraphCount
residualMarkupMatchCountAfterRepair
serializationResidueCountAfterRepair
duplicateMetadataCountAfterRepair
```

Status must normalize to one of:

```text
ARTICLE_WITH_SECTION_BODY
ARTICLE_SUMMARY_ONLY
ARTICLE_NOT_FOUND
FAILED
SKIPPED_VALID_CACHE
OTHER
```

If current artifacts use different internal labels, map them explicitly and document the mapping.

Hard requirement:

```text
inventory rows = 3004
```

No duplicate HA entity IDs.

No missing registry entities.

---

# 4. Phase B — Verify the 350 skipped entities

The batch reported:

```text
skipped = 350
```

Do NOT assume they are valid.

For every skipped entity verify that the reused artifact satisfies:

```text
collectorVersion == current accepted 03a version
sourceFingerprint == current accepted fingerprint
acceptancePassed == true
```

Also confirm the output exists and is readable.

Classify skipped artifacts as:

```text
SKIPPED_VALID_CACHE
SKIPPED_STALE_VERSION
SKIPPED_STALE_FINGERPRINT
SKIPPED_ACCEPTANCE_FALSE
SKIPPED_MISSING_OUTPUT
```

Only:

```text
SKIPPED_VALID_CACHE
```

counts as final-valid.

Any stale/invalid skipped artifact must be added to the selective-retry queue.

Do NOT rerun valid skipped outputs.

---

# 5. Phase C — Aggregate content-status QA

Compute exact counts for:

```text
ARTICLE_WITH_SECTION_BODY
ARTICLE_SUMMARY_ONLY
ARTICLE_NOT_FOUND
FAILED
SKIPPED_VALID_CACHE
OTHER
```

Also compute:

```text
acceptancePassed = true
acceptancePassed = false

collectorVersion counts
sourceFingerprint counts

zero-byte outputs
invalid JSON outputs
missing outputs
duplicate outputs
duplicate HA entity IDs
```

Reconcile the total exactly:

```text
sum(all normalized statuses) = 3004
```

---

# 6. Phase D — Quality-gate audit across all usable article outputs

For all:

```text
ARTICLE_WITH_SECTION_BODY
ARTICLE_SUMMARY_ONLY
SKIPPED_VALID_CACHE
```

verify:

```text
failedResidualParagraphCount == 0
residualMarkupMatchCountAfterRepair == 0
serializationResidueCountAfterRepair == 0
duplicateMetadataCountAfterRepair == 0
eligibleRecursiveParagraphCount == eligibleParagraphCount
acceptancePassed == true
```

Also verify:

```text
section.body == paragraphs[].text joined by canonical separator
```

where section paragraphs exist.

Report the number of violations by rule.

If any violation exists:

```text
DO NOT mark 03a closed.
```

Create a selective-repair list.

---

# 7. Phase E — Output-size anomaly audit

Compute:

```text
file size
lead character count
body character count
eligible paragraph count
section count
```

for all successful article outputs.

Flag anomalies such as:

```text
zero content
extremely small article body
summary-only with unexpectedly large source metadata
section-body article with zero eligible paragraphs
article output much smaller than neighboring distribution
```

Do NOT use an arbitrary top-k as an information gate.

This is QA anomaly detection only.

Produce:

```text
smallest 20 valid outputs
largest 20 valid outputs
all zero-content cases
all structurally inconsistent cases
```

---

# 8. Phase F — Classify all 968 ARTICLE_NOT_FOUND cases

Do NOT blindly retry all 968.

For each NOT_FOUND entity, classify the most likely reason.

Allowed root-cause classes:

```text
NO_WIKIPEDIA_ARTICLE
TITLE_VARIANT_NOT_RESOLVED
QID_AVAILABLE_BUT_TITLE_RESOLUTION_FAILED
REDIRECT_OR_DISAMBIGUATION_FAILURE
ENTITY_MAPPING_AMBIGUOUS
ENTITY_MAPPING_WRONG
REGISTRY_ENTITY_TOO_OBSCURE_OR_NON-WIKIPEDIA
TEMPORARY_API_FAILURE
UNKNOWN
```

Use deterministic available evidence first:

```text
registry name
QID
existing entity-resolution data
cached lookup metadata
Wikipedia API title/redirect/disambiguation lookup
```

No LLM.

---

# 9. NOT_FOUND recovery policy

Selective retry is allowed ONLY for cases classified as likely recoverable:

```text
TITLE_VARIANT_NOT_RESOLVED
QID_AVAILABLE_BUT_TITLE_RESOLUTION_FAILED
REDIRECT_OR_DISAMBIGUATION_FAILURE
TEMPORARY_API_FAILURE
```

Do NOT force-match:

```text
ENTITY_MAPPING_AMBIGUOUS
ENTITY_MAPPING_WRONG
```

Do NOT invent article titles.

Do NOT silently map one polity to another similarly named article.

If no valid article exists:

```text
NO_WIKIPEDIA_ARTICLE
```

is a legitimate final state.

---

# 10. QID-based recovery

Where a QID exists:

```text
QID
→ Wikidata sitelink/title resolution
→ canonical English Wikipedia title
→ Wikipedia article fetch
```

Use this deterministic path before fuzzy name search.

If no English Wikipedia sitelink exists:

```text
NO_ENWIKI_SITELINK
```

record it as supporting evidence.

Do NOT use Wikidata content as a replacement for Wikipedia in this 03a step.

---

# 11. Name-based recovery

Only when no useful QID resolution exists, try conservative title variants.

Allowed:

```text
normalized punctuation
spacing normalization
known redirect resolution
parenthetical disambiguation already supported by API
```

Avoid broad fuzzy matching that can cause wrong-entity mapping.

Every recovered entity must record:

```text
original registryName
resolved title
resolution method
confidence/evidence
```

---

# 12. Phase G — Classify ARTICLE_SUMMARY_ONLY cases

For every summary-only output, determine why section body is absent.

Classify as:

```text
TRUE_SHORT_ARTICLE
LEAD_ONLY_ARTICLE
PARSE_BODY_EMPTY
SECTION_EXTRACTION_FAILED
UTILITY_ONLY_AFTER_FILTERING
REDIRECT_TARGET_SUMMARY_ONLY
OTHER
```

A summary-only result is NOT automatically an error.

---

# 13. SUMMARY_ONLY recovery policy

Selective retry/fix only when:

```text
PARSE_BODY_EMPTY
SECTION_EXTRACTION_FAILED
```

or another proven collector defect exists.

If the source article genuinely has no useful section body:

```text
TRUE_SHORT_ARTICLE
LEAD_ONLY_ARTICLE
```

may remain valid final states.

Do NOT fabricate section content.

---

# 14. Phase H — Selective retry manifest

Create:

```text
reports/pipeline-script/
03a-selective-retry-manifest.json
```

Each entry must include:

```text
haEntityId
registryName
previousStatus
retryReason
resolutionMethod
expectedWikipediaTitle if known
qid if available
```

Only recoverable items belong in the retry manifest.

Do NOT include legitimate `NO_WIKIPEDIA_ARTICLE` cases.

---

# 15. Selective retry execution

Run ONLY the retry manifest.

Use:

```text
current accepted collectorVersion
current accepted sourceFingerprint
targeted fresh mode
normal retry/backoff/rate limiting
```

Do not run all 3,004.

For every retry, record:

```text
before status
after status
resolved title
revisionId
acceptancePassed
```

---

# 16. Retry stop rule

Do NOT repeatedly hammer unresolved entities.

Maximum controlled attempts:

```text
normal request
+ configured retries/backoff
+ one final selective recovery path if evidence supports it
```

After that, classify final state.

Examples:

```text
NO_WIKIPEDIA_ARTICLE
UNRESOLVED_TITLE
AMBIGUOUS_MAPPING
```

No infinite retry loops.

---

# 17. Phase I — Recompute final aggregate QA

After selective recovery, rebuild the full 3,004-row inventory.

Final counts must include:

```text
ARTICLE_WITH_SECTION_BODY
ARTICLE_SUMMARY_ONLY
NO_WIKIPEDIA_ARTICLE
UNRESOLVED_TITLE
AMBIGUOUS_MAPPING
WRONG_ENTITY_BLOCKED
FAILED
SKIPPED_VALID_CACHE
OTHER
```

Also report:

```text
recovered from NOT_FOUND
recovered from SUMMARY_ONLY
still unresolved
legitimate no-article
```

---

# 18. Final integrity conditions

Before closing 03a:

```text
inventory total = 3004
duplicate HA entity IDs = 0
missing registry entities = 0
invalid JSON = 0
FAILED = 0
stale accepted cache = 0
acceptancePassed=false among valid article outputs = 0
raw markup residual violations = 0
serialization residual violations = 0
duplicate metadata residual violations = 0
body consistency violations = 0
```

Legitimate:

```text
NO_WIKIPEDIA_ARTICLE
UNRESOLVED_TITLE
AMBIGUOUS_MAPPING
```

may remain, provided they are explicitly classified and not silently treated as success.

---

# 19. Mandatory manual spot-check set

Directly inspect actual stored outputs for:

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

Also inspect:

```text
5 random ARTICLE_WITH_SECTION_BODY
5 random ARTICLE_SUMMARY_ONLY
5 random recovered NOT_FOUND
5 random final NO_WIKIPEDIA_ARTICLE
5 smallest valid outputs
```

Do not rely on aggregate metrics only.

---

# 20. Wrong-entity protection

For every selectively recovered article, verify entity identity.

At minimum:

```text
registryName
haEntityId
qid if available
resolved Wikipedia title
redirect chain
```

must not contradict one another.

If identity remains ambiguous:

```text
DO NOT accept the article.
```

Classify:

```text
AMBIGUOUS_MAPPING
```

or:

```text
WRONG_ENTITY_BLOCKED
```

---

# 21. Final outputs

Create:

```text
reports/pipeline-script/
WO-SCRIPT-09-03a-full-batch-qa-selective-recovery.md

reports/pipeline-script/
03a-full-batch-inventory.json

reports/pipeline-script/
03a-selective-retry-manifest.json

reports/pipeline-script/
03a-final-status-summary.json
```

Optional CSV export is allowed for human review.

---

# 22. Required final report structure

The report must contain:

```text
WO-SCRIPT-09 STATUS: PASS / FAIL / BLOCKED

1. Original batch summary
2. 3,004-row inventory reconciliation
3. Skipped-cache validation
4. Article-status counts
5. Collector-version/fingerprint audit
6. Quality-gate audit
7. Output-size anomaly audit
8. NOT_FOUND root-cause breakdown
9. SUMMARY_ONLY root-cause breakdown
10. Selective retry manifest size
11. Selective retry results
12. Recovered cases
13. Final unresolved cases
14. Wrong/ambiguous entity cases
15. Manual spot-check results
16. Final 3,004-row reconciliation
17. LLM calls = 0
18. Full 3,004 rerun = NO
19. FINAL 03a DECISION
```

---

# 23. Final status semantics

PASS does NOT mean:

```text
all 3004 have a Wikipedia article
```

That is not realistic.

PASS means:

```text
all 3004 registry entities are accounted for
AND
all existing/recovered Wikipedia outputs are quality-valid
AND
all not-found cases are classified
AND
recoverable cases were selectively retried
AND
ambiguous/wrong mappings were blocked
AND
no stale invalid cache remains
```

---

# 24. Success condition

Only then report:

```text
WO-SCRIPT-09 STATUS: PASS
03a FINAL STATUS: CLOSED
READY_FOR_03B_WIKIDATA_BATCH
```

---

# 25. Failure condition

If systemic unresolved issues remain:

```text
WO-SCRIPT-09 STATUS: FAIL
03a FINAL STATUS: NOT CLOSED
READY_FOR_03B_WIKIDATA_BATCH: NO
```

If an external dependency prevents completion:

```text
STATUS: BLOCKED
```

with exact evidence.

No PARTIAL PASS.

---

# 26. Strict execution constraints

```text
ONE coding agent
ONE writer
NO subagents
NO recursive task spawning
NO parallel writers
NO LLM
NO OpenRouter
NO full 3,004 rerun
NO DB migration
NO 03b–21 changes
NO Cesium changes
```

---

# 27. OMP EXECUTION PROMPT

The 03a Wikipedia full batch has already completed:

```text
1686 fetched
968 not-found
0 failed
350 skipped
3004 total
22652.8 sec
```

Do NOT rerun all 3,004.

Audit the existing outputs.

Build an authoritative 3,004-row inventory.

Validate the 350 skipped caches against current collectorVersion, sourceFingerprint, and acceptancePassed.

Audit all usable article outputs for:

```text
failed residual = 0
raw markup residual = 0
serialization residual = 0
duplicate metadata residual = 0
recursive-count consistency
body/paragraph consistency
acceptancePassed = true
```

Classify all 968 NOT_FOUND cases by root cause.

Use QID-based deterministic title resolution first.

Only selectively retry recoverable cases.

Classify SUMMARY_ONLY cases and retry only proven parser/extraction failures.

Do not force-match ambiguous entities.

Do not invent Wikipedia titles.

After selective recovery, rebuild the final 3,004-row inventory and perform manual spot checks.

Do not return PARTIAL PASS.

Successful completion requires:

```text
WO-SCRIPT-09 STATUS: PASS
03a FINAL STATUS: CLOSED
READY_FOR_03B_WIKIDATA_BATCH
```

**AUDIT THE COMPLETED BATCH, RECOVER ONLY WHAT IS RECOVERABLE, ACCOUNT FOR ALL 3,004 ENTITIES, AND CLOSE 03a.**
