# Project Alexandria / History Atlas
## OMP WO-SCRIPT-07 — Fix Recursive Residual Validation Gate in `03a_collect_wikipedia.ts` v1.0

**Priority:** CRITICAL  
**Execution agent:** OMP / OpenCode  
**Project:** History Atlas / Project Alexandria  
**Target script:** `03a_collect_wikipedia.ts`  
**Scope:** THIS SCRIPT ONLY  
**Mode:** SCRIPT MODIFICATION + LOCAL/MOCK TESTS + ONE LIVE SOUTH KOREA VERIFICATION  
**Do not run the full 3,004-entity batch in this WO.**

---

# 0. Purpose

The current Wikipedia collector is now functionally close to complete.

Already working and MUST NOT be redesigned:

- full article body collection;
- DOM-based prose extraction;
- real paragraph extraction;
- canonical section hierarchy;
- History subtree;
- `schemaVersion`;
- `collectorVersion`;
- entity identity chain;
- section roles;
- `includeInHistoricalExtraction`;
- utility-section exclusion;
- retry/backoff;
- rate limiting;
- cache/checkpoint;
- single-worker execution.

The remaining problem is NOT the parser.

The remaining problem is that the **residual-markup validator/repair does not appear to traverse the entire nested section tree recursively**.

The latest `South_Korea(3).json` reports:

```text
sectionParagraphCount = 133
eligibleParagraphCount = 52
failedResidualParagraphCount = 0
residualMarkupMatchCountAfterRepair = 0
```

but a nested extraction-eligible subsection, `Administrative divisions`, still contains raw:

```text
</sup>
[[...]]
<sup>
{{As of|...}}
<ref>...
"}}]}'>
```

This means the reported global validation result is false or incomplete.

This WO fixes ONLY the recursive traversal / validation coverage problem.

---

# 1. Confirmed defect

The section tree contains nested structures such as:

```text
Government and politics
  └─ Administrative divisions
```

`Administrative divisions` is:

```text
sectionRole = CONTENT
includeInHistoricalExtraction = true
```

but one of its paragraphs still contains raw Wikitext/HTML/Parsoid residue.

At the same time, metrics report:

```text
failedResidualParagraphCount = 0
residualMarkupMatchCountAfterRepair = 0
```

Therefore the validator is not covering the complete eligible paragraph set.

---

# 2. Scope

Modify only:

```text
03a_collect_wikipedia.ts
```

Minimal shared helper/type changes are allowed only if strictly required.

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

Do not redesign the DOM parser.

Do not redesign paragraph extraction.

Do not run the full batch.

---

# 3. Core requirement

Implement one authoritative recursive traversal over the entire section tree.

Conceptually:

```text
article.sections[]
    ↓ recursive
section
    ↓
section.paragraphs[]
section.subsections[]
    ↓ recursive
all descendants
```

Every paragraph belonging to a section where:

```text
includeInHistoricalExtraction == true
```

must pass through:

```text
residual validation
→ repair if needed
→ revalidation
→ final status
```

No nested subsection may be skipped.

---

# 4. One canonical traversal function

Create or refactor to one reusable traversal helper.

Recommended logical form:

```ts
walkSectionsRecursive(
  sections,
  visitor
)
```

or equivalent.

Do NOT maintain separate inconsistent traversal logic for:

- metrics;
- validation;
- body rebuild;
- reporting.

Where practical, reuse the same recursive traversal primitive.

---

# 5. Eligible paragraph definition

A paragraph is validation-eligible when its owning section has:

```text
includeInHistoricalExtraction === true
```

This includes:

- root content sections;
- nested subsections;
- deeply nested descendants.

It excludes sections explicitly marked:

```text
includeInHistoricalExtraction === false
```

such as:

```text
References
Further reading
External links
See also
Notes
```

---

# 6. Recursive validation flow

For every eligible paragraph:

```text
1. inspect original paragraph text
2. count residual matches before repair
3. if clean → CLEAN
4. if contaminated → repair using existing WO-SCRIPT-06 logic
5. re-run validator
6. if clean → REPAIRED
7. if non-prose metadata → REJECTED_NON_PROSE
8. if residue remains → FAILED_RESIDUAL
```

Do not bypass repair for nested sections.

---

# 7. Body rebuild after paragraph repair

If any paragraph inside any nested section is:

```text
REPAIRED
or
REJECTED_NON_PROSE
```

rebuild that section's:

```text
body
```

from the final:

```text
paragraphs[].text
```

Do not leave stale contaminated text in `body`.

The recursive repair must keep:

```text
body == join(final paragraphs)
```

for every section.

---

# 8. Metrics must be derived from the same recursive traversal

The following must be computed from the complete tree:

```text
eligibleParagraphCount
cleanParagraphCount
repairedParagraphCount
rejectedNonProseParagraphCount
failedResidualParagraphCount
residualMarkupMatchCountBeforeRepair
residualMarkupMatchCountAfterRepair
```

Do not compute metrics from a partial flat collection if validation uses another structure.

---

# 9. Coverage consistency checks

Add explicit assertions/checks.

At minimum:

```text
eligibleParagraphCount
==
count of all paragraphs under all recursively traversed sections
where includeInHistoricalExtraction == true
```

Also report:

```text
totalRecursiveSectionCount
totalRecursiveParagraphCount
eligibleRecursiveParagraphCount
```

These must be internally consistent with article metrics.

---

# 10. Required hard gate

Before cache is marked valid/complete:

```text
failedResidualParagraphCount == 0
AND
residualMarkupMatchCountAfterRepair == 0
```

must be true across the ENTIRE recursive eligible tree.

If not:

```text
status = CONTENT_RESIDUAL_FAILED
```

or equivalent existing failure state.

Do not mark as COMPLETE.

---

# 11. Specific live regression target — Administrative divisions

After the fix, inspect:

```text
Government and politics
  └─ Administrative divisions
```

The previous contaminated paragraph included:

```text
</sup>
[[Revised Romanisation of Korean|...]]
<sup>
{{As of|May 2018}}
<ref>...
"}}]}'>
```

After repair, NONE of the following may remain in extraction-eligible paragraphs:

```text
</sup>
<sup>
<ref
</ref>
{{
}}
[[
]]
"}}]}'>
data-mw
data-parsoid
#parsoid
\u0000fragment
```

If the paragraph is non-prose footnote/table metadata, exclude it as:

```text
REJECTED_NON_PROSE
```

rather than force-cleaning it into fake prose.

---

# 12. Specific live regression target — Etymology

`Etymology` is mostly clean now.

Preserve visible text such as:

```text
Great Han Empire
Great Han Republic
```

If the remaining text:

```text
literal translationlit.
```

can be normalized safely to:

```text
lit.
```

without semantic deletion, do so.

But do not expand this WO into a general prose-style cleaner.

The primary acceptance criterion remains recursive validation completeness.

---

# 13. Semantic preservation regression

The fix must preserve these exact meaningful phrases:

```text
moved the capital to Hanseong
literature, religion, and science
```

Do not regress to earlier destructive cleanup.

---

# 14. Required local/mock tests

## Test A — Root section

```text
Section A
  paragraph clean
```

Expected:
- visited once;
- counted once.

---

## Test B — One nested subsection

```text
Section A
  └─ Section B
       contaminated paragraph
```

Expected:
- Section B paragraph is validated;
- repaired/rejected/failed status recorded;
- metrics include it.

---

## Test C — Deep nesting

Use at least 3 levels:

```text
L2
  └─ L3
       └─ L4
            contaminated paragraph
```

Expected:
- deepest paragraph is validated.

---

## Test D — Utility-section exclusion

Nested or root:

```text
includeInHistoricalExtraction = false
```

Expected:
- not included in eligible count;
- no requirement to clean for historical extraction.

---

## Test E — Body rebuild

If nested paragraph is repaired:

```text
paragraphs[]
```

and:

```text
body
```

must contain the same repaired text.

---

## Test F — Coverage count

Fixture:

```text
3 eligible root paragraphs
4 eligible nested paragraphs
2 excluded utility paragraphs
```

Expected:

```text
eligibleParagraphCount = 7
```

not 3.

---

# 15. One live South Korea verification only

After local tests pass, run exactly ONE live South Korea collection through the normal production entity path.

Do not use a special manual-only code path.

Do not run all entities.

---

# 16. Required South Korea report

Report:

```text
totalRecursiveSectionCount
totalRecursiveParagraphCount
eligibleRecursiveParagraphCount

eligibleParagraphCount
cleanParagraphCount
repairedParagraphCount
rejectedNonProseParagraphCount
failedResidualParagraphCount

residualMarkupMatchCountBeforeRepair
residualMarkupMatchCountAfterRepair
```

Also confirm:

```text
eligibleRecursiveParagraphCount == eligibleParagraphCount
```

If not, FAIL.

---

# 17. Mandatory direct-content checks

Manually inspect and report:

## Administrative divisions

```text
paragraph count
final paragraph texts
residual scan result
includeInHistoricalExtraction
```

Required:

```text
residual = 0
```

for eligible paragraphs.

## Etymology

Confirm no raw:

```text
</span>
<sup>
<ref>
{{
[[
"}}]}'>
```

in eligible paragraphs.

## Unified dynasties

Confirm:

```text
moved the capital to Hanseong
literature, religion, and science
```

remain intact.

---

# 18. Do not trust metrics alone

The report must include BOTH:

```text
metric result
AND
direct spot-check of actual stored paragraph text
```

Do not declare PASS only because:

```text
residualMarkupMatchCountAfterRepair = 0
```

The latest output demonstrated that metric-only validation can be misleading.

---

# 19. Full batch is NOT authorized

Even if South Korea passes:

```text
STOP
```

Do NOT run all 3,004 entities.

This WO ends after the one-entity validation report.

---

# 20. Required final report

Create:

```text
reports/pipeline-script/
WO-SCRIPT-07-03a-recursive-validation-gate.md
```

Required structure:

```text
WO-SCRIPT-07 STATUS: PASS / PARTIAL / FAIL

1. Root cause of incomplete validation coverage
2. Files modified
3. Recursive traversal implementation
4. Eligible paragraph definition
5. Repair/revalidation flow
6. Body rebuild logic
7. Metric derivation logic
8. Coverage consistency checks
9. Local/mock tests
10. South Korea live verification
11. Recursive counts
12. Eligible count equality check
13. Administrative divisions direct inspection
14. Etymology direct inspection
15. Unified dynasties semantic-regression check
16. Residual counts before/after
17. Failed residual count
18. LLM calls = 0
19. Full batch executed = NO
20. Remaining blocker before full 03a batch
```

---

# 21. Acceptance criteria

PASS only if ALL are true:

```text
recursive traversal covers all section descendants
all extraction-eligible paragraphs are validated
eligibleRecursiveParagraphCount == eligibleParagraphCount
Administrative divisions is actually clean in stored output
Etymology has no raw parser markup
failedResidualParagraphCount = 0
residualMarkupMatchCountAfterRepair = 0
body is rebuilt from repaired paragraphs
no stale contaminated body remains
nested sections are included in metrics
utility sections remain excluded
"moved the capital to Hanseong" remains intact
"literature, religion, and science" remains intact
paragraph structure remains intact
History subtree metrics remain intact
versioning remains intact
identity chain remains intact
retry/cache/checkpoint behavior remains intact
one South Korea verification passes
full 3,004 batch NOT executed
LLM calls = 0
subagents = 0
```

---

# 22. OMP EXECUTION PROMPT

Modify only `03a_collect_wikipedia.ts`.

Do NOT redesign the parser.

The current problem is that the residual-markup validator is not validating the complete nested section tree. The latest South Korea output reports zero residual matches after repair, but the nested `Administrative divisions` subsection still contains raw `</sup>`, `[[...]]`, `{{...}}`, `<ref>...`, and Parsoid-style residue while `includeInHistoricalExtraction=true`.

Fix ONLY the recursive validation coverage.

Requirements:

1. Traverse the entire section/subsection tree recursively.
2. Validate every paragraph whose owning section has `includeInHistoricalExtraction=true`.
3. Apply the existing repair logic to nested paragraphs too.
4. Revalidate repaired paragraphs.
5. Rebuild section body from final paragraph texts after repair/rejection.
6. Compute validation metrics from the same recursive traversal.
7. Add recursive coverage counts and equality assertions.
8. Require:
   - `eligibleRecursiveParagraphCount == eligibleParagraphCount`
   - `failedResidualParagraphCount == 0`
   - `residualMarkupMatchCountAfterRepair == 0`
9. Directly inspect stored `Administrative divisions` output; do not trust metrics alone.
10. Preserve:
   - `moved the capital to Hanseong`
   - `literature, religion, and science`
11. Run local/mock tests.
12. Run exactly ONE live South Korea verification.
13. Do NOT run the full 3,004 entities.
14. Do NOT modify 03b–21.
15. Do NOT use an LLM.
16. Use one coding agent / one writer / no subagents.

**FIX RECURSIVE VALIDATION COVERAGE ONLY. DO NOT REDESIGN ANYTHING ELSE.**
