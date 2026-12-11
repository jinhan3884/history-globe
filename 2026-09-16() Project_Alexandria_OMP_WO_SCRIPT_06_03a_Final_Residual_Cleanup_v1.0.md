# Project Alexandria / History Atlas
## OMP WO-SCRIPT-06 — Final Residual Markup Cleanup for `03a_collect_wikipedia.ts` v1.0
### Extraction-Eligible CONTENT Only · Post-Validation Gate · One Live Verification

**Priority:** HIGH  
**Execution agent:** OMP / OpenCode  
**Project:** History Atlas / Project Alexandria  
**Target script:** `03a_collect_wikipedia.ts`  
**Scope:** THIS SCRIPT ONLY  
**Mode:** SCRIPT MODIFICATION + LOCAL/MOCK TESTS + ONE LIVE SOUTH KOREA VERIFICATION  
**Do not run the full 3,004-entity batch in this WO.**

---

# 0. Purpose

The current Wikipedia collector is now substantially correct.

Already working and MUST be preserved:

- full Wikipedia article body collection;
- DOM-based prose extraction;
- real paragraph preservation;
- canonical section hierarchy;
- no duplicated child sections at root;
- lead paragraph extraction;
- `schemaVersion`;
- `collectorVersion`;
- HA entity / registry / requested / resolved / canonical title identity chain;
- section roles;
- `includeInHistoricalExtraction`;
- History subtree metrics;
- retry/backoff/rate limit/checkpoint/cache behavior.

The latest `South_Korea(2).json` confirms that paragraph extraction is now working:

```text
leadParagraphCount = 4
sectionParagraphCount = 133
totalParagraphCount = 137
historySubtreeParagraphCount = 29
```

However, a small amount of residual markup still remains inside some paragraphs that are marked:

```text
sectionRole = CONTENT
includeInHistoricalExtraction = true
```

This WO fixes ONLY that final residual-cleanup problem.

---

# 1. Confirmed remaining defects

## 1.1 Etymology residual

The live output still contains fragments such as:

```text
literal translation</span>"}]]}'>lit.
```

inside `Etymology`, which is extraction-eligible CONTENT.

This must not reach No.6C.

---

## 1.2 Administrative divisions residual

The live output contains a paragraph with raw fragments such as:

```text
</sup>
[[Revised Romanisation of Korean|...]]
<sup>
{{As of|May 2018}}
<ref>{{cite web ...
...
"}}]}'>
```

inside:

```text
sectionRole = CONTENT
includeInHistoricalExtraction = true
```

This paragraph is not clean historical prose.

---

## 1.3 Utility sections are not the target

Residual markup may remain in:

```text
References
Further reading
External links
See also
Notes
```

when:

```text
includeInHistoricalExtraction = false
```

This WO does NOT need to make those source-preservation sections perfectly clean.

The critical rule is:

> No paragraph eligible for historical extraction may contain raw Parsoid/Wikitext/HTML serialization residue.

---

# 2. Scope

Modify only:

```text
03a_collect_wikipedia.ts
```

Minimal helper/type changes are allowed only when strictly required.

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

Do not create a second collector.

Do not redesign DOM extraction.

Do not run the full batch.

---

# 3. Core implementation rule

Add a final quality gate for every paragraph belonging to:

```text
includeInHistoricalExtraction = true
```

Processing should be:

```text
DOM extraction
↓
structural exclusion
↓
paragraph extraction
↓
light text normalization
↓
RESIDUAL MARKUP VALIDATION
↓
clean paragraph accepted
OR
paragraph re-extracted / cleaned structurally
OR
non-prose contaminated block excluded
↓
final paragraphs[]
↓
body derived from paragraphs[]
```

Do not silently accept contaminated extraction-eligible prose.

---

# 4. Residual patterns to detect

The validation gate must detect suspicious raw serialization patterns such as:

```text
</span>
<span
</sup>
<sup
<ref
</ref>
{{...
}}
[[...
]]
data-mw
data-parsoid
#parsoid
\u0000fragment
"}}]}'>
"wt":
class=\"
style=\"
Category:
```

Do not rely on this literal list alone.

Implement a maintainable validator for classes of raw markup residue.

---

# 5. Do NOT solve by aggressive global regex deletion

This is critical.

Do not simply delete arbitrary text between:

```text
{{ }}
[[ ]]
< >
```

from already flattened prose.

That approach previously caused semantic damage such as:

```text
moved the capital to Hanseong
→ moved the to Hanseong
```

and:

```text
literature, religion, and science
→ literature, , and science
```

The latest collector successfully restored those words.

Do NOT regress this.

---

# 6. Preferred cleanup strategy

Use structural / DOM-aware cleanup whenever possible.

Preferred order:

## 6.1 Remove non-prose DOM descendants before text extraction

For extraction-eligible content, exclude or unwrap as appropriate:

```text
reference markup
citation wrappers
template metadata wrappers
Parsoid encapsulation artifacts
superscript footnote structures
hidden spans
navigation/template fragments
non-visible metadata nodes
table/infobox fragments accidentally entering paragraph scope
```

## 6.2 Preserve visible text of legitimate inline content

Examples:

```text
capital
religion
legislature
Great Han Empire
Great Han Republic
```

must remain when visible to the reader.

If a template renders meaningful visible text, preserve the rendered visible text rather than the template syntax.

## 6.3 Final text cleanup

Only after DOM extraction:
- normalize whitespace;
- normalize punctuation spacing;
- remove isolated residual parser tokens;
- decode harmless entities.

Do not delete unknown words.

---

# 7. Paragraph-level validation result

For each extraction-eligible paragraph, classify internally as:

```text
CLEAN
REPAIRED
REJECTED_NON_PROSE
FAILED_RESIDUAL
```

This status does not have to become permanent production schema if unnecessary, but the validation logic must be testable and reportable.

Rules:

### CLEAN
No suspicious markup remains.

### REPAIRED
Residual detected, structurally re-extracted/cleaned, final text passes validator.

### REJECTED_NON_PROSE
The block is not actual prose and should not enter historical extraction.

### FAILED_RESIDUAL
Residual still remains after attempted repair.

A `FAILED_RESIDUAL` paragraph must cause the one-entity verification to fail.

---

# 8. Extraction-eligible content gate

Before writing the final cache file, verify:

```text
for every paragraph
where includeInHistoricalExtraction == true:

    residualMarkupDetected(paragraph.text) == false
```

If any extraction-eligible paragraph still contains forbidden residual markup:

```text
collection status != COMPLETE
```

Use an explicit quality status such as:

```text
CONTENT_RESIDUAL_FAILED
```

or equivalent existing status mechanism.

Do not mark cache fully valid.

---

# 9. Body consistency

After paragraph repair/exclusion:

```text
section.body
```

must still be derived from:

```text
section.paragraphs[].text
```

Do not separately clean `body` using another algorithm.

This guarantees:

```text
body == paragraph content
```

and avoids divergence.

---

# 10. Citation markers

Normal rendered citation markers such as:

```text
[10]
[24]
[107]
```

may remain if useful for provenance.

They are NOT considered parser residue by themselves.

Do not remove them merely to make text cosmetically cleaner.

---

# 11. Wikitext links

Raw syntax such as:

```text
[[South Korea|Korea]]
```

must not remain in extraction-eligible final prose.

Expected rendered form:

```text
Korea
```

Likewise:

```text
{{As of|May 2018}}
```

must not remain as template syntax.

If meaningful rendered text can be obtained structurally, use that.

---

# 12. HTML residue

Raw fragments such as:

```text
<span ...>
</span>
<sup>
</sup>
<ref>
</ref>
```

must not remain in extraction-eligible final prose.

Rendered visible content may remain where meaningful.

---

# 13. Metrics to add or refine

Add validation metrics to the article/report level.

At minimum:

```text
eligibleParagraphCount
cleanParagraphCount
repairedParagraphCount
rejectedNonProseParagraphCount
failedResidualParagraphCount
residualMarkupMatchCountBeforeRepair
residualMarkupMatchCountAfterRepair
```

Acceptance target for live South Korea verification:

```text
failedResidualParagraphCount = 0
residualMarkupMatchCountAfterRepair = 0
```

for extraction-eligible paragraphs.

---

# 14. Existing metrics to preserve

Do not regress:

```text
sectionCount
contentSectionCount
excludedUtilitySectionCount
leadCharacterCount
sectionBodyCharacterCount
contentBodyCharacterCount
totalTextCharacterCount
leadParagraphCount
sectionParagraphCount
totalParagraphCount
historySubtreeCharacterCount
historySubtreeParagraphCount
```

---

# 15. Required local/mock tests

Use deterministic HTML fixtures.

## Test A — Inline rendered text survives

Input contains an inline wrapper/template around:

```text
Great Han Empire
```

Expected final prose still contains:

```text
Great Han Empire
```

No raw wrapper syntax remains.

---

## Test B — Wikitext link residue

Input or simulated residue:

```text
[[Revised Romanisation of Korean|Revised Romanisation]]
```

Expected:

```text
Revised Romanisation
```

or, if the block is non-prose metadata, exclude the block.

Raw `[[` / `]]` must not remain in extraction-eligible prose.

---

## Test C — Template residue

Input:

```text
{{As of|May 2018}}
```

Expected:
- meaningful rendered text if available;
- otherwise safe structural handling.

Raw `{{` / `}}` must not remain.

---

## Test D — Ref markup

Input:

```text
<ref>{{cite web ...}}</ref>
```

Expected:
- citation prose metadata does not leak into article paragraph;
- ordinary surrounding sentence remains intact.

---

## Test E — Parsoid fragment

Input contains:

```text
#parsoid
data-parsoid
\u0000fragment
"}}]}'>
```

Expected:

```text
residualMarkupDetected == false
```

after repair.

---

## Test F — Semantic preservation regression

Verify exact preservation of meaningful phrases:

```text
moved the capital to Hanseong
literature, religion, and science
unitary presidential republic
```

Do not permit word deletion.

---

# 16. One live South Korea verification only

After local tests pass, perform exactly ONE live collection:

```text
South Korea
```

through the same production entity input path.

Do not create a special manual parser path.

Do not run the full entity inventory.

---

# 17. Mandatory South Korea checks

Specifically inspect:

## 17.1 Etymology

Confirm these raw patterns are absent:

```text
</span>
"}}]}'>
[[...
{{...
<ref
```

Confirm meaningful visible text such as:

```text
Great Han Empire
Great Han Republic
```

is preserved.

---

## 17.2 Administrative divisions

Confirm the previous contaminated paragraph no longer contains:

```text
</sup>
<sup>
{{As of
<ref>
[[...
"}}]}'>
```

If that paragraph is fundamentally footnote/table metadata rather than prose, it should be excluded from extraction-eligible paragraph content instead of force-cleaned into fake prose.

---

## 17.3 Unified dynasties regression

Confirm exact meaningful phrases still survive:

```text
literature, religion, and science
moved the capital to Hanseong
```

---

## 17.4 Global eligible-content scan

Scan ALL paragraphs where:

```text
includeInHistoricalExtraction == true
```

and report:

```text
eligibleParagraphCount
residual matches before repair
repaired count
rejected non-prose count
failed residual count
residual matches after repair
```

Required:

```text
failed residual count = 0
residual matches after repair = 0
```

---

# 18. Utility-section behavior

Do not spend time making `External links`, `References`, `Further reading`, `Notes`, and `See also` perfectly clean if they are already:

```text
includeInHistoricalExtraction = false
```

They may remain as source-preservation material.

Do not let this WO expand into a general Wikipedia archive cleaner.

---

# 19. Full batch is NOT authorized

Even after successful South Korea verification:

```text
STOP
```

Do NOT recollect all 3,004 entities.

Report the result.

The next WO will authorize the full No.3a batch refresh if this validation passes.

---

# 20. Required final report

Create:

```text
reports/pipeline-script/
WO-SCRIPT-06-03a-final-residual-cleanup.md
```

Required structure:

```text
WO-SCRIPT-06 STATUS: PASS / PARTIAL / FAIL

1. Files modified
2. Residual detection rules
3. DOM repair strategy
4. Paragraph rejection policy
5. Body re-derivation confirmation
6. Local/mock test results
7. South Korea live verification
8. Etymology before/after
9. Administrative divisions before/after
10. Unified dynasties semantic-regression check
11. Eligible-content global scan:
    - eligibleParagraphCount
    - cleanParagraphCount
    - repairedParagraphCount
    - rejectedNonProseParagraphCount
    - failedResidualParagraphCount
    - residualMarkupMatchCountBeforeRepair
    - residualMarkupMatchCountAfterRepair
12. Existing paragraph/History metrics regression check
13. External API calls
14. LLM calls = 0
15. Full batch executed = NO
16. Remaining blockers before full 03a batch
```

Do not paste large Wikipedia passages.

---

# 21. Acceptance criteria

PASS only if all are true:

```text
Etymology extraction-eligible prose contains no raw Parsoid/Wikitext/HTML residue
Administrative divisions extraction-eligible prose contains no raw Parsoid/Wikitext/HTML residue
all extraction-eligible paragraphs pass residual validator
failedResidualParagraphCount = 0
residualMarkupMatchCountAfterRepair = 0
meaningful visible text is preserved
"moved the capital to Hanseong" remains intact
"literature, religion, and science" remains intact
paragraph structure remains real
History subtree metrics remain correct
body remains derived from paragraphs[]
versioning remains intact
identity chain remains intact
utility-section classification remains intact
retry/cache/checkpoint behavior remains intact
one South Korea live verification passes
full 3,004 batch NOT executed
LLM calls = 0
subagents = 0
```

---

# 22. OMP EXECUTION PROMPT

Modify only `03a_collect_wikipedia.ts`.

Do NOT redesign the Wikipedia collector. Full-body retrieval, DOM paragraph extraction, section hierarchy, versioning, identity preservation, utility-section classification, retry/backoff, cache, and checkpoint behavior are already working.

Fix only the final residual-markup problem in paragraphs where:

`includeInHistoricalExtraction == true`.

Requirements:

1. Add a residual-markup validator for extraction-eligible paragraphs.
2. Detect raw Parsoid/Wikitext/HTML serialization such as span/sup/ref/template/link/Parsoid fragments.
3. Repair structurally from DOM where possible.
4. If a contaminated block is actually footnote/table/template metadata rather than prose, exclude it from extraction-eligible paragraphs.
5. Do NOT use aggressive global regex deletion that can remove legitimate words.
6. Preserve meaningful rendered text.
7. Keep `body` derived from `paragraphs[]`.
8. Add validation metrics.
9. Run local/mock tests.
10. Run exactly ONE live South Korea verification.
11. Specifically verify Etymology and Administrative divisions.
12. Globally scan every extraction-eligible paragraph and require zero residual matches after repair.
13. Preserve the phrases:
   - `moved the capital to Hanseong`
   - `literature, religion, and science`

Do NOT run all 3,004 entities.

Do NOT modify 03b–21.

Do NOT use an LLM.

Use one coding agent / one writer / no subagents.

**REMOVE RESIDUAL MARKUP FROM EXTRACTION-ELIGIBLE CONTENT ONLY. DO NOT REDESIGN ANYTHING ELSE.**
