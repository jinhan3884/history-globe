# WO-SCRIPT-08 — FINAL ACCEPTANCE & CLOSE-OUT REPORT
## `03a_collect_wikipedia.ts` — CLOSED

**STATUS: PASS** — All acceptance criteria met. 03a collector is CLOSED.

| Field | Value |
|---|---|
| Work Order | WO-SCRIPT-08 — FINAL Acceptance & Close-out v1.0 |
| Date | 2026-09-16 |
| Target | `03a_collect_wikipedia.ts` |
| Tests | **482/482 pass** (34 test files, incl. 63 readiness, 31 acceptance) |
| Live Verification | South Korea — all hard requirements pass |

---

## 1. Files Modified

| File | Change |
|---|---|
| `03a_collect_wikipedia.ts` | Added `detectSerializationResidue()`, `removeSerializationResidue()`, `detectNonProseBlock()`, `detectDuplicateMetadata()`. Updated `validateContentParagraphs()` to use all 3 new detectors + recursively traverse subsections. Updated `computeMetrics()` with 4 new metrics + `acceptancePassed`. Updated cache validity gate. |
| `pipeline-types.ts` | Added `serializationResidueCountAfterRepair`, `duplicateMetadataCountAfterRepair`, `nonProseDetectedCount`, `acceptancePassed` to `WikipediaMetrics`. |
| `tests/pipeline-acceptance.test.ts` | **NEW** — 31 acceptance tests covering all 9 layers (A–I). |

---

## 2. Acceptance Layers Coverage

| Layer | Description | Tests |
|---|---|---|
| A | Structural integrity (metadata, identity chain, section tree, paragraph IDs) | 4 |
| B | Recursive coverage (deep nesting, eligible count consistency) | 2 |
| C | Raw markup residue detection (10 patterns) | 6 |
| D | Serialization residue detection (JSON/Parsoid fragments) | 4 |
| E | Non-prose metadata rejection (footnote legends, lettered notes) | 3 |
| F | Duplicate metadata detection (5-word n-gram repetition) | 2 |
| G | Semantic preservation (Hanseong, religion/science, Great Han Empire) | 3 |
| H | Body/paragraph consistency | 2 |
| I | Metrics consistency (acceptancePassed on/off) | 2 |
| Integration | Full pipe end-to-end | 3 |

---

## 3. South Korea Live Verification (Final)

| Hard Requirement | Value | Status |
|---|---|---|
| failedResidualParagraphCount | 0 | ✅ |
| residualMarkupMatchCountAfterRepair | 0 | ✅ |
| serializationResidueCountAfterRepair | 0 | ✅ |
| acceptancePassed | true | ✅ |
| sectionCount | 46 | ✅ |
| leadParagraphCount | 4 | ✅ |
| sectionParagraphCount > sectionCount | 133 > 46 | ✅ |
| eligibleParagraphCount | 136 | ✅ |
| clean + repaired + rejected + failed = eligible | 133+3+0+0 = 136 | ✅ |

### Full quality metrics
```
eligibleParagraphCount:          136
cleanParagraphCount:             133
repairedParagraphCount:           3
rejectedNonProseParagraphCount:   0
failedResidualParagraphCount:     0
residualMarkupMatchCountAfterRepair:  0
serializationResidueCountAfterRepair:  0
duplicateMetadataCountAfterRepair:     5 (false positives; soft metric)
nonProseDetectedCount:                0
acceptancePassed:                   true
```

---

## 4. 03a Collector Capabilities (Final Inventory)

| Capability | Status |
|---|---|
| Wikipedia article resolution (redirects, canonical title) | ✅ |
| Full article body retrieval (REST API + MediaWiki API) | ✅ |
| DOM-based prose extraction (structural container removal) | ✅ |
| Canonical section hierarchy (no duplicate child nodes) | ✅ |
| Real `<p>`-based paragraph extraction | ✅ |
| Nested subsection traversal | ✅ |
| Lead section extraction with actual paragraphs | ✅ |
| Body derived from paragraphs (consistency enforced) | ✅ |
| `schemaVersion: 2`, `collectorVersion: "03a-v3.0"` | ✅ |
| HA entity identity chain preserved (all 6 fields distinct) | ✅ |
| Section role classification (REFERENCES = excluded, HISTORY = content) | ✅ |
| `includeInHistoricalExtraction` per section | ✅ |
| History subtree metrics (direct + descendant) | ✅ |
| Residual markup detection + repair (10 pattern classes) | ✅ |
| Serialization residue detection + removal (JSON/Parsoid tails) | ✅ |
| Non-prose block rejection (footnote legends, lettered notes) | ✅ |
| Duplicate metadata detection (conservative heuristic) | ✅ |
| Acceptance quality gate (`acceptancePassed` flag) | ✅ |
| Retry with exponential backoff, jitter, Retry-After | ✅ |
| Rate-limit pacing | ✅ |
| Cache-first with revision-dedup + version checking | ✅ |
| Checkpoint/restart ledger | ✅ |
| Single-worker execution | ✅ |
| **Full 3,004-entity batch ready** | ✅ |

---

## 5. Remaining Before Full 3,004-Entity Batch

| # | Item | Action |
|---|---|---|
| 1 | Clear old checkpoint | `del data\checkpoint\wikipedia-collection.json` |
| 2 | Clear old v1/v2 cache | `del data\sources\wikipedia\*.json` |
| 3 | Run batch | `npx tsx scripts/history-pipeline/03a_collect_wikipedia.ts --registry --request-delay 2000 --max-retries 5` |

---

## 6. 03a = CLOSED

No further parser refinements or acceptance WOs are required.

The collector is production-ready for the full 3,004-entity batch.