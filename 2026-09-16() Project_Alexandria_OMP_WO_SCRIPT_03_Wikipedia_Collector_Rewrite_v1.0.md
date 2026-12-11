# Project Alexandria / History Atlas
## OMP WO-SCRIPT-03 — Rewrite `03a_collect_wikipedia.ts` v1.0
### Full Wikipedia Article Body Collection + Canonical Section Hierarchy

**Priority:** CRITICAL  
**Execution agent:** OMP / OpenCode  
**Project:** History Atlas / Project Alexandria  
**Scope:** REWRITE `03a_collect_wikipedia.ts` ONLY  
**Mode:** SCRIPT REWRITE + LOCAL/MOCK VALIDATION ONLY  
**Do not run the full 3,004-entity collection in this WO.**

---

# 0. Why this rewrite is required

The current `03a_collect_wikipedia.ts` does not satisfy the purpose of No.3a.

A collected example for:

```text
HA Entity: Korea, Republic of
Wikipedia canonical title: South Korea
```

shows that pageId, revisionId, canonical URL, language, summary, and section headings are present, but the actual section bodies are empty.

Examples include:

```text
History
Ancient Korea
Three Kingdoms of Korea
Japanese occupation and World War II
Division of Korea
Korean War
Miracle on the Han River
Democracy
Contemporary history
```

All have:

```text
body = ""
```

The same issue affects other useful sections such as Government and politics, Administrative divisions, Foreign relations, Military, Economy, Demographics, and Culture.

The current output also duplicates subsections: once under their parent and again as top-level entries.

Therefore the current collector has captured section metadata, not the actual Wikipedia source corpus required by later No.6C historical fact extraction.

This script must be rewritten.

---

# 1. Objective

Rewrite:

```text
03a_collect_wikipedia.ts
```

so that it collects the actual textual content of the Wikipedia article and stores it in a canonical hierarchical structure suitable for later historical fact extraction.

The collector must preserve:

```text
HA Entity
→ resolved Wikipedia article
→ exact revision
→ lead text
→ complete section/subsection text
→ source metadata
```

No historical interpretation is performed in No.3a.

No fact extraction is performed in No.3a.

No LLM is used.

---

# 2. Strict scope

## Modify

Primary file:

```text
03a_collect_wikipedia.ts
```

Minimal shared helper/type changes are permitted only if required for this script.

## Do NOT modify

```text
03b_collect_wikidata.ts
03c_collect_ohm.ts
04_store_raw_sources.ts
05_resolve_entities.ts
06a–21
Cesium UI
KG
K2
database architecture
```

Do not redesign the pipeline.

---

# 3. Core collection rule

## No arbitrary content pruning in No.3a

No.3a is a **source collection layer**.

Therefore collect the entire meaningful article text.

Do NOT collect only `History`.

Do NOT impose:
- top-k sections;
- historical-section whitelist;
- arbitrary paragraph cap;
- arbitrary character cap;
- arbitrary word cap.

The raw/source cache must preserve enough of the source article that later stages can decide what is historically relevant.

Useful material may exist in:

```text
History
Government and politics
Administrative divisions
Foreign relations
Military
Economy
Demographics
Religion
Culture
Geography
```

No.3a must not decide in advance that these are irrelevant.

---

# 4. Required output model

The rewritten collector should produce a canonical structure equivalent to:

```ts
interface WikipediaArticle {
  pageId: number;
  revisionId: number;
  title: string;
  canonicalUrl: string;
  language: string;

  lead: string;

  sections: WikipediaSection[];

  summary?: string;

  entityIds: string[];

  fetchedAt: string;

  sourceMetadata: {
    requestedTitle?: string;
    canonicalTitle: string;
    redirectFrom?: string;
    revisionId: number;
    pageId: number;
  };
}

interface WikipediaSection {
  id?: string;
  title: string;
  anchor: string;
  level: number;

  body: string;

  subsections: WikipediaSection[];

  sourceOrder: number;
}
```

Existing repository type names may be reused.

Do not create duplicate incompatible types if compatible types already exist.

---

# 5. Actual section body is mandatory

Every section object must contain the actual plain-text body belonging to that section.

Example target:

```json
{
  "title": "Korean War",
  "anchor": "Korean_War",
  "level": 3,
  "body": "Actual Wikipedia prose from this section ...",
  "subsections": []
}
```

NOT:

```json
{
  "title": "Korean War",
  "body": ""
}
```

For sections that genuinely contain no direct text before their first subsection, an empty direct body may be valid.

However, the collector must distinguish:

```text
genuinely empty direct section body
```

from:

```text
collector failed to retrieve body
```

Do not report a section as successfully collected merely because its title exists.

---

# 6. Lead section

Wikipedia prose before the first heading must be preserved separately as:

```text
lead
```

Do not collapse it into `summary`.

`summary` may remain as metadata/overview if already used elsewhere, but:

```text
lead != summary
```

The actual lead article prose must be retained.

---

# 7. Canonical hierarchy — remove duplicate subsection records

The existing output duplicates level-3/4 subsections.

Wrong structure:

```text
History
  ├ Korean War
  └ Democracy

Korean War     ← duplicate top-level object
Democracy      ← duplicate top-level object
```

Required structure:

```text
History
  ├ Korean War
  └ Democracy
```

A subsection may appear once only in the canonical section tree.

If a flat index is useful for lookup, create a separate lightweight index referencing section IDs.

Do NOT duplicate the full section/content object.

---

# 8. Tree-building rules

Build the hierarchy from ordered Wikipedia headings.

Example:

```text
H2 History
H3 Ancient Korea
H3 Korean War
H4 Armistice
H2 Geography
```

must become:

```text
History
  ├ Ancient Korea
  └ Korean War
       └ Armistice

Geography
```

Requirements:
- preserve original source order;
- preserve heading levels;
- support H2/H3/H4 and deeper levels;
- handle skipped heading levels defensively;
- no duplicate nodes;
- no accidental reassignment of body text.

---

# 9. Body ownership rule

For:

```text
H2 A
paragraph A1
H3 B
paragraph B1
H3 C
paragraph C1
H2 D
paragraph D1
```

store:

```text
A.body = paragraph A1
B.body = paragraph B1
C.body = paragraph C1
D.body = paragraph D1
```

Do not redundantly include child prose inside the parent body when child section bodies are separately stored.

If an aggregated recursive text view is useful, expose it through a derived helper rather than duplicating text in storage.

---

# 10. Plain-text normalization

Store readable source text.

Remove presentation-only artifacts where appropriate, while preserving historical meaning.

May remove:
- HTML tags;
- edit controls;
- navigation boxes;
- citation superscript markers if not useful;
- template-only rendering artifacts;
- excessive whitespace.

Do NOT remove:
- dates;
- names;
- numbers;
- political/geographic terms;
- quoted historical names;
- paragraph boundaries useful for later evidence extraction.

Do not paraphrase source text.

No LLM rewriting.

---

# 11. Paragraph preservation

Do not flatten each section into one unreadable line.

Prefer preserving paragraph boundaries using:

```text
\n\n
```

Later No.6C must be able to create stable evidence passages from this text.

---

# 12. Source fidelity and revision consistency

The text, section hierarchy, page ID, and revision ID must correspond to the same Wikipedia revision as far as the API method allows.

Do not combine:

```text
section structure from revision A
+
body text from revision B
```

without detecting the mismatch.

Preserve revision metadata so a source snapshot can be reproduced later.

---

# 13. Redirect/canonical-title handling

Preserve:

```text
requested entity/title
resolved canonical title
redirect information
page ID
revision ID
canonical URL
```

Example:

```text
HA Entity:
Korea, Republic of

Wikipedia:
South Korea
```

is acceptable when correctly resolved.

The cache must make the requested-to-canonical mapping explicit.

---

# 14. Cache invalidation

Existing cache may contain invalid records where sections exist but all body fields are empty.

Do NOT treat these as valid merely because:
- file exists;
- revisionId exists;
- section count > 0.

Update cache validation.

At minimum record:

```text
sectionCount
nonEmptyBodySectionCount
bodyCharacterCount
leadCharacterCount
```

Cache validity must be based on actual retrieved text, not only section metadata.

---

# 15. Collection metrics

For every article, compute and store or report:

```text
pageId
revisionId
sectionCount
nonEmptyBodySectionCount
leadCharacterCount
sectionBodyCharacterCount
totalTextCharacterCount
```

Optionally:

```text
paragraphCount
```

A future batch report must not call heading-only data “section content”.

---

# 16. Batch-report semantics

Use precise categories such as:

```text
ARTICLE_RESOLVED
ARTICLE_WITH_LEAD_TEXT
ARTICLE_WITH_SECTION_BODY
ARTICLE_SUMMARY_ONLY
ARTICLE_NO_TEXT
ARTICLE_NOT_FOUND
ARTICLE_FETCH_ERROR
```

Categories must be clearly defined.

Avoid overlapping totals unless explicitly labeled.

---

# 17. Preserve existing retry/checkpoint behavior

Preserve the execution-readiness repairs already made in WO-SCRIPT-02:

- bounded retry;
- exponential backoff;
- jitter;
- Retry-After support;
- rate-limit pacing;
- cache-first execution;
- checkpoint/restart;
- failure ledger.

Do not regress these features while rewriting body extraction.

---

# 18. Wikipedia/API implementation requirement

Use the repository's existing official Wikipedia/MediaWiki API approach where possible.

The implementation must retrieve actual article text, not only:

```text
summary
section headings
metadata
```

If the current API call cannot provide section body text, replace or supplement that call with the appropriate MediaWiki content/parse retrieval.

Avoid browser scraping unless there is no official API route already compatible with the project.

No LLM API is involved.

---

# 19. Local/mock tests

Add/update local fixture/mock tests.

Required tests:

### Test A — hierarchy
Input:

```text
H2 History
H3 Korean War
H3 Democracy
H2 Geography
```

Expected:

```text
History
  Korean War
  Democracy

Geography
```

No duplicate `Korean War` or `Democracy` at top level.

### Test B — body assignment
Ensure text between headings is assigned to the correct section.

### Test C — lead extraction
Text before the first heading becomes `lead`.

### Test D — empty parent with populated children
Allow:

```text
History.body = ""
History.subsections[0].body != ""
```

when the source genuinely has no direct prose under H2 before H3.

### Test E — cache invalidation
Old cache with every:

```text
body = ""
```

must not be considered valid full-content cache.

### Test F — revision consistency
Detect inconsistent/missing revision metadata.

---

# 20. One-entity live validation after rewrite

After local tests pass, perform exactly one live validation entity:

```text
Korea, Republic of
```

using the exact HA registry ID already present in the repository.

Do NOT start the 3,004-entity batch.

Required validation report:

```text
HA entity
requested title
canonical Wikipedia title
pageId
revisionId

lead chars

section count
non-empty direct body section count
total section-body chars

History section:
  direct body chars

History subsections:
  Ancient Korea                    chars
  Three Kingdoms of Korea          chars
  Unified dynasties                chars
  Japanese occupation...           chars
  Division of Korea                chars
  Korean War                       chars
  Miracle on the Han River         chars
  Democracy                        chars
  Contemporary history             chars

duplicate section node count
```

Also include a short structural sample showing section titles and character counts.

Do not reproduce large Wikipedia text blocks in the report.

---

# 21. Acceptance criteria

PASS only if:

```text
[ ] actual article lead text is collected
[ ] actual section body text is collected
[ ] History subsection bodies are non-empty when source contains prose
[ ] paragraph boundaries are preserved
[ ] subsection duplication is removed
[ ] section hierarchy is canonical
[ ] pageId/revisionId/canonical URL remain preserved
[ ] requested → canonical title mapping remains visible
[ ] old heading-only cache is detected as incomplete
[ ] body-size metrics are implemented
[ ] retry/checkpoint behavior remains intact
[ ] local/mock tests pass
[ ] Korea single-entity live validation passes
[ ] full 3,004-entity batch is NOT run
```

---

# 22. Explicit non-goals

Do NOT:
- extract HistoricalFact/Event/State/Process;
- use Qwen;
- use OpenRouter;
- summarize Wikipedia;
- decide historical relevance;
- select “important” facts;
- perform temporal slicing;
- build Narrative;
- modify Wikidata/OHM collectors;
- modify Entity Resolution;
- change database architecture;
- run the full Wikipedia collection.

This WO is only about making the Wikipedia source collector correct.

---

# 23. Required output report

Create:

```text
reports/pipeline-script/WO-SCRIPT-03-wikipedia-collector-rewrite.md
```

Report:

```text
WO-SCRIPT-03 STATUS: PASS / PARTIAL / FAIL

1. Files modified
2. Old body-extraction failure root cause
3. New Wikipedia retrieval method
4. Section hierarchy implementation
5. Body assignment implementation
6. Cache validity change
7. Local/mock tests
8. Korea one-entity validation
9. Character-count metrics
10. Duplicate-node count
11. Retry/checkpoint regression status
12. Full batch executed: MUST BE NO
13. Remaining blocker before re-running all 3,004 entities
```

---

# 24. OMP EXECUTION PROMPT

Rewrite `03a_collect_wikipedia.ts`.

The current collector is not acceptable for Project Alexandria because it stores Wikipedia section titles and metadata but leaves the actual section `body` fields empty. The collected `Korea, Republic of → South Korea` example proves that History, Korean War, Division of Korea, Democracy, Government and politics, Economy, Culture, etc. all have `body: ""`.

The script also duplicates subsections by storing them both under their parent and again as top-level section objects.

Rewrite No.3a so that it:

1. retrieves the actual Wikipedia article prose;
2. preserves the lead text separately;
3. stores the actual direct body text for every section/subsection;
4. builds one canonical recursive section tree;
5. eliminates duplicate subsection objects;
6. preserves paragraph boundaries;
7. preserves pageId, revisionId, canonical URL, language, summary, and HA entity IDs;
8. explicitly preserves requested-title → canonical-title mapping;
9. invalidates old cache files that contain headings but no actual body text;
10. reports section/body character-count metrics;
11. preserves the retry/backoff/rate-limit/checkpoint logic already added in WO-SCRIPT-02.

Do not filter to History only. No.3a is a raw source collection stage, so collect the full meaningful article text. Historical relevance will be determined later.

Do not use an LLM.

Do not modify No.3b–No.21.

After local/mock tests pass, perform exactly ONE live validation using `Korea, Republic of`. Report body character counts for History and its historical subsections and verify duplicate-node count = 0.

DO NOT RUN THE FULL 3,004-ENTITY BATCH.

**REWRITE THE WIKIPEDIA COLLECTOR, NOT THE PIPELINE.**
