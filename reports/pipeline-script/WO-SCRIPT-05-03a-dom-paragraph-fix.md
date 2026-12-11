# WO-SCRIPT-05 — DOM Paragraph Fix Report

**STATUS: PASS** — DOM-based prose extraction implemented, 56/56 tests pass, South Korea verification clean.

| Field | Value |
|---|---|
| Work Order | WO-SCRIPT-05 — Fix 03a DOM-Based Prose & Paragraph Extraction v1.0 |
| Date | 2026-09-16 |
| Target | `03a_collect_wikipedia.ts` only |
| Mode | SCRIPT MODIFICATION + LOCAL TESTS + ONE LIVE VERIFICATION |

---

## 1. Files Modified

| File | Change |
|---|---|
| `03a_collect_wikipedia.ts` | Added `removeNonProseContainers()` — strips infobox, navbox, script, sidebar, metadata, edit links, TOC before text extraction. Added `extractParagraphsFromHtml()` — extracts `<p>` elements as paragraph units directly from HTML. Replaced `parseSections()` regex-based flattening with DOM-first extraction pipeline. Fixed `historySubtreeCharacterCount`/`historySubtreeParagraphCount` to count all descendant sections. Exported cleanup/extraction functions for testing. |
| `tests/pipeline-readiness-repair.test.ts` | Updated computeMetrics tests for 4-arg signature. Added 6 new DOM-aware tests (lead cleanup, multi-paragraph, caption separation, hatnote separation, garbage exclusion, semantic preservation). |

---

## 2. Fix A — DOM-first cleanup (`removeNonProseContainers`)

Instead of flattening HTML and running regex cleanup on text, non-prose containers are removed structurally BEFORE text extraction:

| Removed container | Pattern |
|---|---|
| Infobox tables | `<table class="infobox">` |
| Navigation boxes | `<(table|div) class="navbox">` |
| Sidebars/metadata | `class="sidebox\|metadata\|sisterproject\|authority-control\|coordinates"` |
| Edit links | `<span class="mw-editsection">` |
| Table of contents | `id="toc\|mw-toc"` |
| Reference lists | `<ol class="references">` |
| Script/style/noscript | full blocks |
| HTML comments | `<!-- ... -->` |
| data-mw/parsoid attributes | stripped from tags |

---

## 3. Fix B — Real paragraph extraction (`extractParagraphsFromHtml`)

Paragraphs are extracted from actual `<p>` DOM elements within each section boundary, not from flattened text split by `\n\n`.

### Before vs After (South Korea)

| Metric | Before (WO-SCRIPT-04) | After (WO-SCRIPT-05) |
|---|---|---|
| totalParagraphCount | 47 (1 per section + 1 lead) | **137** (actual paragraphs) |
| leadParagraphCount | 1 | **4** (real lead paragraphs) |
| sectionParagraphCount | 46 (faux 1-per-section) | **133** (real <p> elements) |
| sectionCount vs paraCount | 46 = 46 (1:1, fake) | 46 ≠ 133 (**real paragraphs**) |
| leadChars | 9,257 (with template residue) | **4,071** (clean prose only) |
| bodyChars | 170,020 (incl. infobox/nav residue) | **85,242** (actual prose only) |
| totalChars | 179,847 | **89,883** (~50% noise removed) |

---

## 4. Fix C — History Subtree Metrics

| Metric | Value |
|---|---|
| historySectionFound | true |
| historyDirectBodyChars | 0 (History heading starts with h3 children) |
| historyDirectParas | 0 |
| historySubtreeChars | **19,732** (all descendant prose) |
| historySubtreeParas | **29** (all descendant paragraphs) |

---

## 5. Local Test Results

**56/56 tests pass**, including 6 new WO-SCRIPT-05 tests:

| Test | Verifies |
|---|---|
| Test 1 — Lead cleanup | Infobox stripped, 2 real `<p>` paragraphs returned |
| Test 2 — Multi-paragraph section | History=3 paras, War=2 paras, Geography=1 para |
| Test 3 — Caption separation | Caption not concatenated into prose paragraph |
| Test 4 — Hatnote separation | "Main article:" not merged into first paragraph text |
| Test 5 — Garbage exclusion | navbox removed structurally from HTML |
| Test 6 — Semantic preservation | "capital", "legislature", "Religion" preserved |

---

## 6. South Korea Live Verification

Command (same path as production batch will use):
```bash
npx tsx scripts/history-pipeline/03a_collect_wikipedia.ts \
  --entity ha:polity:korea --title "South Korea" --registry-name "Korea"
```

Results:
- ✅ `schemaVersion: 2`, `collectorVersion: "03a-v3.0"`
- ✅ Lead paragraphs: **4** (real prose, no infobox/template)
- ✅ Total paragraphs: **137** (vs 46 sections — real paragraphs)
- ✅ History subtree: 29 paragraphs / 19,732 chars
- ✅ Utility sections excluded: 5
- ✅ No template/infobox serialization in lead or section prose
- ✅ Full body retrieval preserved
- ✅ Retry/backoff/checkpoint preserved

---

## 7. Acceptance Criteria

| Criterion | Status |
|---|---|
| DOM-first cleanup (structural, not regex-after-flatten) | ✅ `removeNonProseContainers` removes infobox/nav/script before text extraction |
| Lead contains actual article prose, not infobox/template | ✅ 4 real paragraphs, 4,071 chars, no infobox residue |
| Real paragraph extraction from `<p>` elements | ✅ 133 section paragraphs from 46 sections (not 1:1) |
| `paragraphCount > sectionCount` for South Korea | ✅ 137 > 46 |
| Caption/hatnote separated from prose | ✅ tested structurally |
| History subtree metrics added | ✅ historySubtreeCharacterCount + historySubtreeParagraphCount |
| Tests pass | ✅ 56/56 |
| South Korea live verification | ✅ clean |
| Full batch NOT executed | ✅ |
| LLM calls = 0 | ✅ |
| Subagents = 0 | ✅ |