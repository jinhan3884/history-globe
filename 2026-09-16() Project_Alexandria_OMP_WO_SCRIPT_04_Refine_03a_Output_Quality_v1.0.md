# Project Alexandria / History Atlas
## OMP WO-SCRIPT-04 — Refine `03a_collect_wikipedia.ts` Output Quality v1.0
### Cleanup · Paragraph Preservation · Cache Versioning · Entity Identity Preservation

**Priority:** HIGH  
**Execution agent:** OMP / OpenCode  
**Project:** History Atlas / Project Alexandria  
**Target script:** `03a_collect_wikipedia.ts`  
**Scope:** THIS SCRIPT ONLY  
**Mode:** SCRIPT MODIFICATION + LOCAL TESTS + ONE LIVE SOUTH KOREA VERIFICATION  
**Do not run the full 3,004-entity batch in this WO.**

---

# 0. Background

WO-SCRIPT-03 successfully fixed the critical failure where Wikipedia section bodies were empty.

A real `South_Korea.json` now shows:
- full article prose is being collected;
- 46 sections exist;
- all 46 sections have non-empty bodies;
- section body text totals about 171k characters;
- full collected text totals about 187k characters;
- History and its subsections contain real source prose.

Therefore **full-body collection is now working**.

Do NOT redesign the Wikipedia collector.

This WO performs only the final output-quality corrections required before the full 3,004-entity recollection.

---

# 1. Problems to fix

The current `South_Korea.json` reveals four remaining issues.

## Problem A — Parsoid/template/HTML garbage remains in prose

The lead contains large amounts of non-prose material such as:

```text
{{Ko-translit...
image_flag
alt_flag
government_type
leader_name...
<span ...>
"}}]}'>
```

Similar residue appears in some section bodies.

This wastes downstream LLM tokens and damages fact extraction quality.

---

## Problem B — Paragraph structure is lost

The collected article contains ~187k characters but reports:

```text
paragraphCount = 1
```

The article has effectively been flattened into large strings.

Later No.6C must be able to trace:

```text
HistoricalFact
→ source passage
→ paragraph
→ section
→ article revision
```

Therefore paragraph boundaries must be preserved.

---

## Problem C — Cache schema/collector version is missing

The new output does not clearly expose:

```text
schemaVersion
collectorVersion
```

This is required to distinguish:

```text
old empty-body cache
vs
new full-body cache
```

even when Wikipedia revisionId is identical.

---

## Problem D — Source identity chain must remain explicit

The output must preserve:

```text
HA entity ID
requested registry title
requested Wikipedia title
resolved/redirected title
canonical Wikipedia title
pageId
revisionId
```

Do not silently replace an HA entity identity with a Wikipedia title.

---

# 2. Scope restrictions

Modify only:

```text
03a_collect_wikipedia.ts
```

Minimal shared type/helper changes are allowed only if strictly required.

Do NOT modify:

```text
03b_collect_wikidata.ts
03c_collect_ohm.ts
04_store_raw_sources.ts
05_resolve_entities.ts
No.6–21
Cesium
KG
polygons
database architecture
```

Do not create a second collector.

Do not redesign full-body retrieval.

The existing successful retrieval path must be preserved.

---

# 3. Required Fix A — Clean readable prose

The stored prose must be suitable for downstream historical fact extraction.

## 3.1 Remove parser/template residue

Remove or exclude non-prose artifacts such as:

```text
MediaWiki template serialization
Parsoid metadata fragments
infobox field serialization
HTML comments
HTML tags
edit controls
navigation chrome
data-mw/data-parsoid artifacts
script/style content
template JSON fragments
authority-control/navigation boxes
```

Examples that must not remain in normal prose:

```text
{{Ko-translit...
image_flag
alt_flag
government_type
"}}]}'>
<span class=...
```

---

## 3.2 Preserve actual visible prose

Do NOT remove valid source text.

Preserve:
- sentences;
- paragraph order;
- dates;
- names;
- place names;
- lists containing substantive prose;
- captions when historically meaningful;
- inline citation markers if useful for evidence tracing.

Do not summarize or paraphrase.

No LLM.

---

## 3.3 Infobox handling

Do NOT inject serialized infobox internals into `lead.body`.

If infobox content is useful, store it separately as structured metadata or exclude it from prose.

Preferred:

```text
article.lead.paragraphs
article.infobox?   // optional separate structure
```

Do not concatenate raw template structures into lead text.

---

# 4. Required Fix B — Preserve paragraph boundaries

Every substantive section must preserve paragraph-level source structure.

Recommended logical schema:

```json
{
  "id": "wiki:27019#Korean_War",
  "title": "Korean War",
  "level": 3,
  "paragraphs": [
    {
      "paragraphId": "wiki:27019#Korean_War:p1",
      "sourceOrder": 0,
      "text": "..."
    },
    {
      "paragraphId": "wiki:27019#Korean_War:p2",
      "sourceOrder": 1,
      "text": "..."
    }
  ],
  "body": "...",
  "subsections": []
}
```

The exact field names may follow project conventions.

---

## 4.1 Body remains allowed

Keep `body` for backward compatibility if useful.

But `body` should be derived from:

```text
paragraphs[].text
```

rather than being the only representation.

---

## 4.2 Paragraph IDs

Paragraph IDs must be stable within a given revision.

A suitable pattern is:

```text
wiki:<pageId>#<anchor>:p<ordinal>
```

Do not depend on random UUIDs.

---

## 4.3 Lead paragraphs

The article lead must also preserve paragraphs.

Preferred:

```text
lead.paragraphs[]
lead.body
```

---

## 4.4 Metrics

Replace the incorrect:

```text
paragraphCount = 1
```

with the actual number of stored substantive paragraphs.

Report at minimum:

```text
leadParagraphCount
sectionParagraphCount
totalParagraphCount
```

---

# 5. Required Fix C — Cache schema and collector versioning

Add explicit top-level or source-level version fields.

At minimum:

```text
schemaVersion
collectorVersion
```

Example:

```json
{
  "schemaVersion": 2,
  "collectorVersion": "03a-v2.1"
}
```

The exact version string may differ, but it must be explicit and machine-readable.

---

## 5.1 Cache validity rules

A cache is valid only when all required conditions pass:

```text
supported schemaVersion
supported collectorVersion
valid pageId
valid revisionId
canonical title present
body extraction completed
paragraph extraction completed
content metrics present
```

Old files with empty bodies must remain invalid.

Also invalidate files created by the previous full-body collector version if they do not contain paragraph structure required by this WO.

---

## 5.2 Do not invalidate unnecessarily

Do not refetch only because formatting differs if the cached raw source can be safely reprocessed locally.

If the current stored source contains enough raw/rendered content to regenerate cleaned paragraph-aware output without another network request, prefer local reprocessing.

If not, refetch is allowed later during the authorized full batch.

This WO itself must not run the full batch.

---

# 6. Required Fix D — Preserve entity identity chain

The collector output must clearly distinguish the following:

```text
haEntityId
registryName
requestedTitle
resolvedTitle
canonicalTitle
pageId
revisionId
```

Example:

```json
{
  "sourceMetadata": {
    "haEntityId": "ha:polity:...",
    "registryName": "...",
    "requestedTitle": "...",
    "resolvedTitle": "...",
    "canonicalTitle": "South Korea",
    "pageId": 27019,
    "revisionId": 1374524138
  }
}
```

Do not infer that Wikipedia canonical title is the HA entity ID.

Do not silently rewrite the HA entity identity.

---

# 7. Section filtering policy

The raw/cache source should preserve substantive article sections.

However, distinguish substantive prose from non-substantive reference/navigation sections.

Classify section type where useful:

```text
CONTENT
REFERENCES
FURTHER_READING
EXTERNAL_LINKS
SEE_ALSO
NAVIGATION
OTHER
```

Do not delete raw source provenance.

But downstream extraction should be able to exclude:

```text
References
Further reading
External links
navigation/template content
```

without reparsing titles manually.

---

# 8. References / External Links handling

Current output includes very large References/External Links text.

That content may be preserved for provenance, but it should not be treated as ordinary historical narrative prose.

Add an explicit field such as:

```text
sectionRole
includeInHistoricalExtraction
```

Example:

```text
References
  sectionRole = REFERENCES
  includeInHistoricalExtraction = false

External links
  sectionRole = EXTERNAL_LINKS
  includeInHistoricalExtraction = false

History
  sectionRole = CONTENT
  includeInHistoricalExtraction = true
```

Do not introduce arbitrary importance filtering among normal CONTENT sections.

---

# 9. Content metrics

Add accurate metrics.

Required:

```text
sectionCount
nonEmptyBodySectionCount
contentSectionCount
excludedUtilitySectionCount

leadCharacterCount
sectionBodyCharacterCount
contentBodyCharacterCount
totalTextCharacterCount

leadParagraphCount
sectionParagraphCount
totalParagraphCount

historySectionFound
historyBodyCharacterCount
historyParagraphCount

cleanupRemovedCharacterCount or equivalent diagnostic
```

Metrics must describe the stored output, not an intermediate representation.

---

# 10. Preserve existing successful behavior

Do not regress any of the following:

```text
actual full Wikipedia body collection
History subsection bodies
canonical section hierarchy
no duplicate subsection nodes
revision metadata
canonical URL
cache-first behavior
retry/backoff
Retry-After
rate limiting
checkpoint/restart
single worker
```

---

# 11. Tests required

Use local/mock tests first.

Required tests:

## 11.1 Template garbage cleanup

Input contains:

```text
{{template}}
data-mw fragments
<span>
infobox serialization
normal prose sentence
```

Output retains normal prose and removes serialization noise.

---

## 11.2 Paragraph preservation

Input has three paragraphs.

Output must have:

```text
paragraphs.length == 3
```

with stable IDs and correct order.

---

## 11.3 Section hierarchy regression

History children must remain nested only once.

No duplicate child nodes at root.

---

## 11.4 Cache versioning

Previous full-body cache without paragraph structure must not be incorrectly marked valid for the new collector version.

---

## 11.5 Entity identity

Verify that:

```text
haEntityId
registryName
requestedTitle
canonicalTitle
```

remain distinct fields.

---

## 11.6 Utility-section classification

Verify:

```text
History -> includeInHistoricalExtraction = true
References -> false
Further reading -> false
External links -> false
```

---

# 12. One live verification only

After local tests pass, run exactly one live verification:

```text
South Korea
```

Use the same entity input path that the actual batch will use.

Do not manually replace the HA entity ID or registry name for convenience.

The verification must prove that the real entity mapping chain is preserved.

---

# 13. Verification checks

The South Korea output must show:

```text
schemaVersion
collectorVersion

haEntityId
registryName
requestedTitle
resolvedTitle/canonicalTitle
pageId
revisionId

lead paragraphs > 1 where source has multiple lead paragraphs
totalParagraphCount > 1

History body non-empty
Korean War body non-empty
Democracy body non-empty

no template serialization in the first lead paragraphs
no obvious data-mw / Parsoid serialization in normal prose

References classified as excluded from historical extraction
External links classified as excluded from historical extraction
```

---

# 14. Manual quality report

Create:

```text
reports/pipeline-script/
WO-SCRIPT-04-03a-output-quality.md
```

Include:

```text
1. Files modified
2. Cleanup method
3. Paragraph extraction method
4. Cache version change
5. Entity identity preservation
6. Section role classification
7. Local test results
8. South Korea live verification

Before vs After:
- lead char count
- total char count
- paragraph count
- History char count
- References char count
- External Links char count
- removed parser-noise chars

9. External API calls
10. LLM calls = 0
11. Full batch executed = NO
12. Remaining blockers
```

---

# 15. Acceptance criteria

PASS only if:

```text
actual Wikipedia prose remains intact
template/Parsoid/HTML serialization noise is removed from normal prose
paragraph boundaries are preserved
paragraphCount is real, not 1
schemaVersion exists
collectorVersion exists
cache validity uses the new version/paragraph requirements
HA entity identity is not overwritten by Wikipedia canonical title
requested/resolved/canonical titles remain distinguishable
References/Further reading/External links are classified separately
History remains extraction-eligible
full body retrieval still works
retry/checkpoint behavior still works
one South Korea verification passes
full 3,004 batch NOT executed
LLM calls = 0
subagents = 0
```

---

# 16. OMP EXECUTION PROMPT

Modify only the existing `03a_collect_wikipedia.ts`.

Full Wikipedia body collection is already working. Do NOT redesign or replace the retrieval architecture.

Fix only these four remaining issues:

1. Clean MediaWiki/Parsoid/template/HTML serialization garbage from normal prose, especially the lead.
2. Preserve real paragraph boundaries and stable paragraph IDs instead of flattening the article into one paragraph.
3. Add explicit `schemaVersion` and `collectorVersion`, and update cache validity so older empty-body or non-paragraph caches are not treated as fully valid.
4. Preserve the complete source identity chain:
   `haEntityId → registryName → requestedTitle → resolved/canonical Wikipedia title → pageId → revisionId`.

Also classify utility sections such as References, Further reading, and External links so later historical extraction can exclude them without discarding provenance.

Preserve:
- full body collection;
- History bodies;
- canonical section hierarchy;
- no duplicate section nodes;
- retry/backoff;
- rate limiting;
- checkpoint/restart;
- cache-first behavior.

Run local/mock tests, then exactly ONE live South Korea verification through the same entity input path used by the real batch.

Do NOT run all 3,004 entities.

Do NOT modify 03b–21.

Do NOT call an LLM.

Use one coding agent / one writer / no subagents.

**REFINE THE EXISTING 03a COLLECTOR. DO NOT REDESIGN IT.**
