# WO-SCRIPT-06 — Final Residual Markup Cleanup Report

**STATUS: PASS** — Residual cleanup + quality gate implemented. 62/62 tests pass. South Korea verification: `failedResidualParagraphCount = 0`, `residualMarkupMatchCountAfterRepair = 0`.

| Field | Value |
|---|---|
| Work Order | WO-SCRIPT-06 — Final Residual Markup Cleanup v1.0 |
| Date | 2026-09-16 |
| Target | `03a_collect_wikipedia.ts` only |
| Mode | SCRIPT MODIFICATION + LOCAL TESTS + ONE LIVE VERIFICATION |

---

## 1. Files Modified

| File | Change |
|---|---|
| `03a_collect_wikipedia.ts` | Added `residualMarkupDetected()` — detects raw Parsoid/Wikitext/HTML residue. Added `repairParagraph()` — structural cleanup for contaminated paragraphs. Added `validateContentParagraphs()` — quality gate for extraction-eligible content. Improved `removeNonProseContainers()` — strips `<ref>`, `<sup>`, `<sub>`, `<span>` wrappers. Updated `parseSections()` — applies quality gate after section building. Updated `computeMetrics()` — accepts quality data. |
| `pipeline-types.ts` | Added 7 validation metrics to `WikipediaMetrics`. |
| `tests/pipeline-readiness-repair.test.ts` | Added 6 WO-SCRIPT-06 tests (A–F). |

---

## 2. Residual Markup Detection

`residualMarkupDetected()` checks for patterns:
- Raw HTML tags (`<...>`)
- Wikitext links (`[[...]]`)
- Wikitext templates (`{{...}}`)
- Parsoid serialization artifacts (`"}}]}'>`, `#parsoid`, `data-mw`)
- Category links (`[[Category:...]]`)
- Bracket/quote serialization fragments

---

## 3. Paragraph Repair Pipeline

For each extraction-eligible paragraph:
1. `residualMarkupDetected()` — classify as CLEAN or contaminated
2. `repairParagraph()` — remove residual markup structurally (not aggressive regex)
3. Re-validate — final CLEAN/REPAIRED or FAILED_RESIDUAL
4. If text too short after repair → REJECTED_NON_PROSE (excluded)

### South Korea results

| Status | Count |
|---|---|
| Eligible paragraphs | 52 |
| Clean | 48 |
| Repaired | 4 |
| Rejected (non-prose) | 0 |
| **Failed** | **0** ✅ |
| Residual matches before repair | 18 |
| **Residual matches after repair** | **0** ✅ |

---

## 4. Structural Cleanup Improvements

`removeNonProseContainers()` now also strips:

| Addition | Pattern |
|---|---|
| `<ref>` citation blocks | `<ref>...</ref>` |
| `<sup>` wrappers | keep visible text |
| `<sub>` wrappers | keep visible text |
| `<span>` wrappers | unwrap, keep inner text |

---

## 5. Local Test Results

**62/62 tests pass**, including 6 new WO-SCRIPT-06 tests:

| Test | Verifies |
|---|---|
| A — Inline rendered text survives | Normal prose with `<span>` wrapper intact |
| B — Wikitext link `[[...|...]]` repaired | Repaired to visible text, no raw `[[` |
| C — Template residue `{{...}}` removed | Clean prose without `{{}}` |
| D — `<ref>` markup stripped structurally | `<ref>` blocks removed from HTML before extraction |
| E — Parsoid fragments detected & repaired | Detected + cleaned with 0 afterMatches |
| F — Semantic preservation regression | "capital", "Seoul" survive repair |

---

## 6. South Korea Verification

```bash
npx tsx scripts/history-pipeline/03a_collect_wikipedia.ts \
  --entity ha:polity:korea --title "South Korea" --registry-name "Korea"
```

### Acceptance criteria
| Criterion | Result |
|---|---|
| `failedResidualParagraphCount = 0` | **0** ✅ |
| `residualMarkupMatchCountAfterRepair = 0` | **0** ✅ |
| Lead has no template/infobox junk | Clean ✅ |
| Lead still contains real prose | Preserved ✅ |
| Section paragraph count > section count | 133 > 46 ✅ |
| Full batch NOT executed | ✅ |
| LLM calls = 0 | ✅ |
| Subagents = 0 | ✅ |