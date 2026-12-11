# Project Alexandria / History Atlas
## OMP WO-SCRIPT-05 — Fix `03a_collect_wikipedia.ts` DOM-Based Prose & Paragraph Extraction v1.0

**Priority:** HIGH  
**Execution agent:** OMP / OpenCode  
**Project:** History Atlas / Project Alexandria  
**Target script:** `03a_collect_wikipedia.ts`  
**Scope:** THIS SCRIPT ONLY  
**Mode:** SCRIPT MODIFICATION + LOCAL/MOCK TESTS + ONE LIVE VERIFICATION  
**Do not run the full 3,004-entity batch in this WO.**

---

# 0. Purpose

The Wikipedia collector now succeeds at full-body retrieval, canonical section hierarchy, cache versioning, utility-section classification, and source identity preservation.

However, the latest real `South_Korea.json` still shows two remaining defects:

1. normal prose still contains MediaWiki/Parsoid/template/infobox serialization garbage;
2. paragraph structure is artificial: almost every section is stored as exactly one paragraph.

This WO fixes **only those two parser/output defects**.

Do NOT redesign the collector.

Do NOT change the successful full-body retrieval path unless strictly required to extract clean DOM content correctly.

---

# 1. Current defects

## 1.1 Lead still contains serialized non-prose

The current lead includes fragments such as:

```text
"},"":{"wt":"Flag of South Korea.svg"}
...
"government..."
...
"}}]}'>
```

These are not human-readable Wikipedia prose.

They originate from template/infobox/Parsoid serialization leaking into text extraction.

The downstream historical pipeline must not receive this material as prose.

---

## 1.2 Section bodies still contain parser residue

Examples include malformed remnants such as:

```text
literal translation \"}]]}'>lit.
```

The collector therefore still performs cleanup too late or at the wrong representation level.

---

## 1.3 Paragraph structure is fake

Latest metrics show approximately:

```text
sectionCount = 46
sectionParagraphCount = 46
```

This means the current implementation is effectively doing:

```text
one section
→ one large body string
→ one paragraph object
```

instead of preserving the real HTML paragraph structure.

That is NOT acceptable.

---

# 2. Core requirement

The collector must extract readable prose **from the parsed document structure**, not by flattening a whole section and trying to repair the resulting string with regex.

Required architecture:

```text
Wikipedia HTML / Parsoid document
        ↓
DOM parse
        ↓
remove non-prose DOM nodes
        ↓
identify section boundaries
        ↓
extract direct paragraphs / meaningful lists
        ↓
clean visible text
        ↓
store paragraphs[]
        ↓
derive body from paragraphs[]
```

The DOM structure must be the primary source of paragraph boundaries.

---

# 3. Scope restrictions

Modify only:

```text
03a_collect_wikipedia.ts
```

Minimal helper/type edits are allowed only when required by this script.

Do NOT modify:

```text
03b_collect_wikidata.ts
03c_collect_ohm.ts
04_store_raw_sources.ts
05_resolve_entities.ts
06–21
Cesium
KG/K2/K3/K4/K5
polygon data
database architecture
```

Do not create a second collector.

Do not run the full Wikipedia batch.

---

# 4. Preserve all already-working behavior

The following must remain unchanged and working:

```text
full Wikipedia body retrieval
History section bodies
canonical section tree
no duplicated subsection nodes
schemaVersion
collectorVersion
entity identity chain
pageId
revisionId
canonicalUrl
utility-section roles
includeInHistoricalExtraction
cache-first
retry/backoff
Retry-After
rate limiting
checkpoint/restart
single-worker execution
```

This WO is a parser refinement only.

---

# 5. Required Fix A — DOM-first cleanup

Before extracting prose, remove or exclude DOM nodes representing non-prose structures.

At minimum inspect and appropriately exclude:

```text
infobox tables
navigation boxes
metadata wrappers
template serialization containers
script
style
noscript
edit controls
hidden elements
authority-control blocks
coordinate/navigation widgets
table-of-contents UI
references list containers
maintenance boxes
sister-project/navigation boxes
```

Do this structurally when possible.

Do NOT depend primarily on regex after text has already been flattened.

Regex may be used only as a final lightweight cleanup stage.

---

# 6. Required Fix B — Lead extraction

The lead must contain actual article introduction prose.

Do not include:
- infobox serialized fields;
- image metadata;
- template internals;
- authority control;
- navigation boxes;
- hidden parser fragments.

Preferred lead logic:

```text
article root
→ paragraphs before first H2
→ substantive visible <p> elements
→ optional meaningful list items
→ clean text
```

Store:

```text
leadParagraphs[]
lead
```

where:

```text
lead = join(leadParagraphs[].text)
```

The lead should begin with normal prose, e.g. article introduction, not template metadata.

---

# 7. Required Fix C — Real paragraph extraction per section

For each canonical section:

```text
section start heading
→ content until next heading of same or higher level
```

Within that section boundary, extract actual prose blocks in document order.

Primary paragraph units:

```text
<p>
```

Meaningful list items may be represented separately or converted into paragraph-like blocks if substantive.

Do not create a paragraph merely because a section has a body string.

---

# 8. Paragraph schema

Use stable paragraph records.

Recommended structure:

```json
{
  "paragraphId": "wiki:27019#Korean_War:p0",
  "sourceOrder": 0,
  "text": "..."
}
```

If the section has 4 actual paragraphs:

```text
p0
p1
p2
p3
```

must exist.

Stable ID rule:

```text
wiki:<pageId>#<anchor>:p<ordinal>
```

Do not use random UUIDs.

---

# 9. Body derivation rule

`body` may remain for compatibility.

But it must be derived from paragraph records.

Conceptually:

```text
body = paragraphs.map(p => p.text).join("\n\n")
```

Do not separately parse `body` and `paragraphs` through different pipelines.

This avoids divergence.

---

# 10. Parent/child section rule

Keep existing canonical hierarchy.

For a parent section such as:

```text
History
```

store only its direct prose paragraphs before/between child subsections.

Do not copy child subsection paragraphs into the parent.

Example:

```text
History
  direct paragraphs only

  Ancient Korea
    its own paragraphs

  Korean War
    its own paragraphs
```

This prevents double counting.

---

# 11. Captions and other visible text

Image captions can be useful historical evidence but must not be glued to the first paragraph.

If preserved, store them separately or mark them explicitly.

Preferred:

```json
"captions": [
  {
    "sourceOrder": 0,
    "text": "..."
  }
]
```

Do NOT prepend:

```text
War Memorial of Korea
```

directly to the first Korean War paragraph unless the source truly presents it as prose.

Likewise, "Main article:", "See also:" links should not be merged into the first prose sentence.

If useful, store separately:

```text
hatnotes[]
mainArticleLinks[]
seeAlsoLinks[]
captions[]
```

Minimal implementation is acceptable if consistent with current types.

---

# 12. Final lightweight text cleanup

After DOM extraction, normalize only residual display noise.

Examples:

```text
excess whitespace
non-breaking space normalization
duplicate spaces
stray empty punctuation
broken entity escapes
isolated parser markers
```

Do not remove legitimate words merely because they originated near templates.

Avoid aggressive regex that damages prose such as:

```text
"moved the capital to Hanseong"
→ "moved the to Hanseong"
```

or:

```text
"literature, religion, and science"
→ "literature, , and science"
```

The latest output shows this kind of over-cleaning risk.

The revised parser must minimize semantic deletion.

---

# 13. Paragraph metrics

Recalculate metrics from real paragraph arrays.

Required:

```text
leadParagraphCount
sectionParagraphCount
totalParagraphCount
```

Also preserve existing character metrics.

The following condition must NOT occur for a normal large article:

```text
sectionParagraphCount == sectionCount
```

unless that is genuinely what the source DOM contains.

For South Korea, the expected paragraph count should be substantially greater than 46.

Do not hardcode a minimum number, but report it for review.

---

# 14. History subtree metrics

Clarify current metric semantics.

Keep or rename:

```text
historyDirectBodyCharacterCount
historyDirectParagraphCount
```

Add:

```text
historySubtreeCharacterCount
historySubtreeParagraphCount
```

where subtree includes:

```text
History direct content
+
all descendant History subsections
```

Do not double-count.

---

# 15. Local/mock tests

Use deterministic HTML fixtures.

## Test 1 — Lead cleanup

Fixture contains:

```html
infobox/template wrapper
<p>First real lead paragraph.</p>
<p>Second real lead paragraph.</p>
<h2>History</h2>
```

Expected:

```text
leadParagraphCount = 2
```

No infobox/template text in lead.

---

## Test 2 — Multi-paragraph section

Fixture:

```html
<h2>History</h2>
<p>A...</p>
<p>B...</p>
<p>C...</p>
<h3>War</h3>
<p>D...</p>
<p>E...</p>
```

Expected:

```text
History.paragraphs = 3
War.paragraphs = 2
```

No child text duplicated into parent.

---

## Test 3 — Caption separation

Fixture contains figure/caption plus paragraph.

Expected:
- caption not concatenated into prose;
- paragraph starts with actual article sentence.

---

## Test 4 — Hatnote separation

Fixture contains:

```text
Main article:
See also:
```

Expected:
- not concatenated into prose paragraph;
- preserved separately if supported.

---

## Test 5 — Garbage exclusion

Fixture contains representative:

```text
data-mw
data-parsoid
template serialization
navigation box
authority control
```

Expected:
- not present in prose.

---

## Test 6 — Semantic preservation

Fixture must verify cleanup does NOT delete valid words around links/templates.

Examples:

```text
capital
religion
legislature
```

must remain when they are normal visible prose.

---

# 16. One live South Korea verification

After local tests pass, run exactly one live collection using the same actual entity path used by the production batch.

Do NOT manually construct a special South Korea-only parsing path.

Do NOT run all entities.

---

# 17. South Korea acceptance checks

The live output must show:

### Lead

- lead begins with readable article prose;
- no `wt` serialization;
- no `data-mw`;
- no `data-parsoid`;
- no `"}}]}'>` type fragments;
- more than one lead paragraph if the live DOM contains multiple lead `<p>` elements.

### Sections

For at least:

```text
Etymology
Ancient Korea
Unified dynasties
Korean War
Miracle on the Han River
Democracy
Contemporary history
```

report:

```text
paragraph count
character count
first ~150 characters of paragraph 1
```

Do not paste large source passages.

### Structural check

Confirm:

```text
totalParagraphCount > sectionCount
```

for this live article unless the live source DOM genuinely contradicts it.

If not, investigate before PASS.

---

# 18. Do not full-batch recollect

Even if the South Korea test passes:

```text
STOP
```

Do NOT run all 3,004 entities.

The next WO will authorize the full 03a recollection.

---

# 19. Required report

Create:

```text
reports/pipeline-script/
WO-SCRIPT-05-03a-dom-paragraph-fix.md
```

Required format:

```text
WO-SCRIPT-05 STATUS: PASS / PARTIAL / FAIL

1. Root cause of serialized garbage
2. Root cause of one-paragraph-per-section behavior
3. Files modified
4. DOM nodes excluded
5. Lead extraction method
6. Section paragraph extraction method
7. Caption/hatnote handling
8. Body derivation rule
9. History subtree metric implementation
10. Local/mock tests
11. South Korea live verification
12. Before vs After:
    - leadParagraphCount
    - sectionParagraphCount
    - totalParagraphCount
    - leadCharacterCount
    - totalTextCharacterCount
    - cleanupRemovedCharacterCount
13. Remaining parser residue found
14. External API calls
15. LLM calls = 0
16. Full batch executed = NO
```

---

# 20. Acceptance criteria

PASS only if all are true:

```text
lead prose is clean
Parsoid/template serialization is absent from normal prose
paragraphs come from real DOM paragraph structure
South Korea totalParagraphCount is no longer effectively one per section
captions are not glued into prose
hatnotes are not glued into prose
body is derived from paragraph arrays
parent sections do not duplicate child paragraphs
valid words are not deleted by cleanup
History subtree metrics exist
existing full-body retrieval still works
existing hierarchy/versioning/identity/checkpoint behavior remains intact
one South Korea verification passes
full batch NOT executed
LLM calls = 0
subagents = 0
```

---

# 21. OMP EXECUTION PROMPT

Modify only `03a_collect_wikipedia.ts`.

Do not redesign the collector. Full-body collection, canonical section hierarchy, versioning, identity-chain preservation, utility-section classification, retry/backoff, rate limiting, cache, and checkpoint behavior are already working.

Fix only the remaining parser defects:

1. Extract prose from the HTML/Parsoid DOM structurally rather than flattening the entire section and cleaning it afterward.
2. Exclude infobox/template/navigation/metadata DOM before prose extraction.
3. Preserve the real `<p>` paragraph structure for the lead and each section.
4. Derive `body` from `paragraphs[]`.
5. Do not duplicate child subsection paragraphs into parent sections.
6. Separate captions and Main article / See also hatnotes from ordinary prose.
7. Use only light final text cleanup so legitimate words are not deleted.
8. Add History subtree paragraph/character metrics.

Run local/mock tests, then exactly ONE live South Korea verification through the production entity path.

Do NOT run all 3,004 entities.

Do NOT modify 03b–21.

Do NOT use an LLM.

Use one coding agent / one writer / no subagents.

**FIX DOM PROSE EXTRACTION AND REAL PARAGRAPH PRESERVATION ONLY.**
