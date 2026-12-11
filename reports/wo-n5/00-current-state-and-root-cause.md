# WO-N5 — 00. Current State and Root Cause

Date: 2026-09-07
Method: read-only audit by four parallel scouts (data artifacts, prior reports, pipeline code, KG artifacts), independently reconciled against the WO-N4 handover figures. All headline figures below were verified against on-disk artifacts, not copied from reports.

## 1. Reconciliation of reported figures (all CONFIRMED)

| Reported (handover) | Verified artifact | Verdict |
|---|---|---|
| 653 contexts / 185 entities | `data/research/entity-time/index.json` (pocEntityCount 185, contextCount 653) | CONFIRMED |
| 73 three-stream / 34 two-stream / 546 KG-only | `reports/wo-n4/01-union-source-coverage.md`, reproduced from context JSONs | CONFIRMED |
| 583 transitions + 70 boundaries | root index classification rows | CONFIRMED |
| N3: 200 cases, 160 verified / 40 withheld | `data/research/n3-200-case-audit.json` | CONFIRMED |
| N3 ledger: USED 586 / INSPECTED 160 / UNAVAILABLE 29 / AMBIGUOUS 25 / FAILED 0 / NOT_ATTEMPTED 0 | `data/research/cases/index.json` | CONFIRMED |
| 54 Wikipedia mapping issues | `reports/wo-n4/08-implementation-summary.md` §4 | CONFIRMED (2+4 flagged in 20-case subset; 54 total mapping flags) |
| France 1945 research-pending | France has ZERO contexts in entity-time; runtime falls back to research-pending state | CONFIRMED |
| Spain 1938 / Hungary 1700–1800 / Namibia 1945 zero coverage | registry-confirmed entities in `data/ui-index/entity-overview.json`, no contexts | CONFIRMED |
| Ottoman 1700 real 3-stream context | exists, approved, rendered in N4 acceptance | CONFIRMED |

## 2. Actual production denominator

- `data/entities.json`: **3,004 entities** (all `ha:polity:*`).
  - Wikidata match: confirmed 428, probable 898, ambiguous 618, unmatched 1,060. 1,326 with QID, 1,678 without.
  - `data/knowledge/entities-knowledge.json`: 1,326 QID mappings, 1,159 with a Wikipedia article, 167 without.
- K2 (`data/knowledge/temporal-change/temporal-change-facts.json`): **11,670 facts** (pair 5,928, appearance 2,871, observation_end 2,871) across 2,871 distinct polities. Keyed by `id` (narratives reference the same ids 1:1; there is no separate `change_id` field).
- K3: 1,357 events. K4: 2,679 relationships.
- K5: all 16 files in `data/knowledge/patterns/` are unreadable cloud placeholders; the actual consumed pattern source is `data/ui-index/entity-patterns.json` (1,538 entities with patterns) — a verified equivalent already used by `build-contexts.ts`.
- Cloud-placeholder tree: 1,496 of 5,221 target files unreadable locally (fs errno -4094), including `data/kg/edges.json`, all 8 `data/kg/post-qa/*`, all `data/knowledge/patterns/*`, 1,347/1,348 `data/knowledge/temporal-change/geometries/*`, and `data/entity-overrides.json`. Record counts for these are unverifiable until hydrated; none of them is required as the narrative's source of truth (K2 facts, K3, K4, ui-index patterns are all readable).

## 3. Root causes of prior content loss (code evidence)

1. **Fixed word limits** — `src/research/prompt.ts` L31–43 instructs 120–250 words; gate enforces 100/420 (L116–119). `src/changeCause/narrative.ts` has 120/220/50/300 floors plus max-word sentence pruning (L320–323).
2. **Top-k pruning** — `scripts/research-n3/build-packs.ts` slices passages to 14 and statements to 10; `scripts/research-n4/union-authoring.ts` repeats `slice(0,14)`/`slice(0,10)`.
3. **Wikidata property whitelist** — `scripts/research-n3/wikidata-facts.ts`: only P571/P576/P1365/P1366/P155/P156 + P36 (windowed); undated windowed facts dropped.
4. **Wikipedia passage caps and date filters** — `scripts/research-n3/build-cases.ts`: MAX_PASSAGES_PER_CASE=40, MIN_PASSAGE_CHARS=200, ±30y passage / ±20y section tolerances; keyword/year candidate-section filter in `retrieve-wikipedia-history.ts` discards yearless/ongoing-process passages.
5. **Change-keyed residue** — `src/changeCause/narrative.ts` cause-gated mode resolution; `src/ui/knowledgePanel.ts` L632 still contains "No territorial changes indexed" path; change-select handler (L724–727) lacks the seq stale-guard bump (real race).
6. **Coverage ledger too coarse** — N4 context ledgers record only USED or INSPECTED_NO_RELEVANT_FACTS; NOT_ATTEMPTED / FETCHED / INCOMPLETE_RETRIEVAL / RETRIEVAL_FAILED are indistinguishable.
7. **Endpoint mismatch** — builder (`scripts/research-n4/build-contexts.ts` L317–322) uses half-open `[from,to)` with closed last segment; runtime `src/changeCause/entityTime.ts` resolves with both ends inclusive + nearest fallback → a year equal to a context's exclusive end can attach to the wrong context.
8. **Synthetic data_note** — `scripts/research-n4/build-runtime-index.ts` synthesizes data_note text from derived metrics rather than the actual ledger.
9. **No per-context research execution** — N4 contexts for 546 KG-only cases were built by re-partitioning the 200-case N3 caches; Wikipedia/Wikidata were never attempted for entities outside the PoC. This is the direct cause of France/Spain/Hungary/Namibia having zero coverage.

## 4. Dispositions for Phase 1 (repair plan)

- Remove all word/top-k/property-whitelist/passage-cap restrictions; switch to full-evidence packs with chunked composition and a completeness ledger.
- Ledger statuses expanded to the WO §6.2 enum, per source stream, per context.
- Unify interval semantics to half-open `[from, to)` with a closed final segment, in both builder and runtime; delete the nearest fallback.
- Fix the change-select stale-guard; Entity+Year remains the only default key.
- data_note generated from the real ledger only.
- Wikipedia cache quality gate: detect wrong-page mappings (title mismatch vs entity), quarantine + re-map before authoring.
- K5 consumed from `data/ui-index/entity-patterns.json` (verified equivalent); placeholder artifacts recorded as UNAVAILABLE in the ledger, not silently treated as empty.

## 5. Prior-art to reuse

- N3 source caches: `data/research/cache/wikipedia/` (157 full-section caches, 2026-09-07) — reusable corpus base.
- N4 context schema, runtime index layout, `entityTime.ts` resolution, Source Viewer, left-panel layout — all kept; restrictions removed, not rewritten.
- KG artifacts K1/K2/K3/K4 + ui-index patterns are the K stream, consumed as-is (no K2 recomputation).
