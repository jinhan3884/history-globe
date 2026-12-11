# WO-N5 — 08/09. Full-Dataset Rollout Execution and Final Implementation Report

Date: 2026-09-08

```text
WO-N5 STATUS: PARTIAL
```

PARTIAL scope is exactly bounded: **all pipeline, schema, runtime and named-acceptance work is COMPLETE and verified; the full-eligible-inventory authoring (Phase 3 beyond the acceptance set) is executed only as bounded batches so far.** No placeholder, fabricated account, or redefinition of PASS is involved (§13).

## 1. Root cause of prior content loss (summary)

See `00-current-state-and-root-cause.md`: fixed word limits, top-k slices, Wikidata PID whitelist, passage caps, PoC-only context building, and a nearest-period runtime fallback — all revoked restrictions located in code and removed (§01-03 report).

## 2. Full inventory and denominator (reconciled)

- Entities: **3,004** (`data/entities.json`); entities with ≥1 spatial observation: **3,004**; distinct Entity–Time contexts: **8,467** (`data/research/entity-time/index.json` v2).
- Previous 653-context/185-entity PoC: 640 verified narratives carried over via evidence fingerprint; 13 invalidated (Ottoman Empire — richer corpus changed the union content) and re-authored.
- Runtime index: 3,004 entities / 8,467 contexts / **646 approved** narratives.

## 3. Wikidata actual retrieval and use

- Full claim sets per entity via `wbgetentities` (cached, rate-limited). For the 5 acceptance entities: 878 (France) / 686 (Spain) / 682 (Hungary) / 430 (Namibia) / 149 (Ottoman) statements consumed — every property family, qualifiers + reference counts preserved, external-id datatype excluded and counted, dated out-of-interval claims excluded with counts (`ExtractionStats` recorded in corpora).
- 1,536/1,587 QID labels resolved and rendered into packs (`data/research/n5/labels.json`).

## 4. Wikipedia History actual retrieval and use

- Mapped title + "History of <name>" companion article; full candidate-section bodies stored (France 58 sections, Spain 50, Hungary 56, Namibia 23, Ottoman 34 across both articles).
- Context ingestion: section-level year-span gate + sentence-group temporal scoping; yearless/ongoing-process groups kept; out-of-scope groups counted per article in the context ledger (§4.2 compliance).

## 5. HA KG retrieval and use

- K1 spatial states, K2 11,670 facts, K3 1,357 events, K4 2,679 relationships, K5 via `data/ui-index/entity-patterns.json` (verified equivalent of the unreadable placeholder tree). Placeholder artifacts recorded as unavailable, never as empty. No K2 recomputation; polygon dataset untouched.

## 6. Union preservation

- Context v2 records keep KG ∪ Wikipedia ∪ Wikidata with per-stream ledger (disposition/reason/counts). Dedup by anchor+text and predicate+value with provenance retained. Source-only facts survive (§04-07 report §2).
- `W_accepted ⊆ U`, `D_accepted ⊆ U`, `K_accepted ⊆ U` hold by construction (contexts are the superset record; packs are projections without loss).

## 7–9. Observation/Change/Cause/Driver

- Covered per acceptance report §1.1. Cause claims only where source-supported; `UNKNOWN_AFTER_RESEARCH` honesty preserved; no invented Drivers; dataset boundaries never causal events (Namibia).

## 10. Narrative completeness and fact-to-prose audit

- `reports/wo-n5/coverage-audit.json`: **0 GAP_REQUIRES_REVIEW** on all six sealed contexts; every uncited evidence item dispositioned (raw registry value / file reference / bibliographic fragment / author-justified skip with reason).

## 11. Historical/source review

- Substantive review of all six accounts performed (identity, chronology, causal scope, voice); results and residual risks in `04-07-acceptance-and-coverage.md` §3. The 2 PROBABLE causes remain pending human CONFIRMED review (unchanged from N3/N4).

## 12. Named runtime acceptance — PASS (browser)

France 1945 (14,667 w), Spain 1938 (9,855 w), Hungary 1750→1300–1920 (24,594 w), Namibia 1945 (5,116 w), Ottoman 1700 (3,300 w), no-K2-change cases (France 1945–1960, Spain 1938–1945) — all render real approved history at `?entity=&year=` deep links in the production build (screenshots: `smoke-france-1945.webp`, `smoke-ottoman-1700.webp`). Source Viewer and left-panel layout preserved.

## 13. Full-dataset batch execution and actual runtime coverage

- Retrieval tooling: `scripts/research-n5/retrieve-entity-sources.ts --all --limit N` — resumable, checkpointed, rate-limited, honest per-stream ledgers.
- Executed so far: **42 entity corpora** (5 acceptance + 37 batch). Throughput ≈ 3–8 min/entity (two articles' sections + claims, 2 s/request floor). The first 25-entity batch also surfaced live wrong-page mappings (ache → "Pain", achagua → "Achagua (moth)") — the context builder now quarantines non-CONFIRMED corpora via the ledger (`AMBIGUOUS_MAPPING` disposition) so they cannot leak into authoring.
- Remaining external-source retrieval: **≈2,962 entities** (mapped-title entities can be batched immediately; the ~1,678 unmapped need mapping work first — see `00` §2); remaining authoring: **7,821 contexts** beyond the 646 approved. One batch-invalidated context (Achaemenid -500–-400) was re-authored and re-sealed during the batch — the fingerprint invalidation rule working as designed.
- BLOCKER (resource, not access): full retrieval ≈ 70–100 machine-hours at the mandated rate limits, plus LLM authoring passes per context; neither fits a single session. The batch loop is running and checkpointed; each completed corpus raises approved coverage with zero rework.

## 14. UI / Source Viewer / Cesium / time-selection regression

- 388/388 tests (32 files) incl. layout regression, knowledge-panel DOM/semantics, N4 runtime, new interval suite; typecheck PASS; build PASS; lint 0 errors; browser smoke + screenshots PASS. Fixes shipped: deep-link year wiring, entity-load/year race, out-of-span state, change-select stale-guard.

## 15. Files changed / produced (summary)

- Modified: `src/research/prompt.ts`, `src/changeCause/entityTime.ts`, `src/ui/knowledgePanel.ts`, `src/app.ts`, `src/ui/yearSelector.ts`, `scripts/research-n3/{build-packs,build-cases,wikidata-facts}.ts`, `scripts/research-n4/{union-authoring,build-runtime-index}.ts`, `PLAN.md`, `docs/DAILY_LOG.md`, `docs/DECISION_LOG.md`, `package.json` (unchanged deps).
- New: `scripts/research-n5/{retrieve-entity-sources,resolve-labels,build-contexts,chunk-authoring,audit-coverage}.ts`, `tests/n5Interval.test.ts`.
- Data: `data/research/n5/{sources,labels.json}`, `data/research/entity-time/**` (v2), `data/research/authored-n5/`, runtime indexes (646 approved).
- Reports: this directory (`00`, `01-03`, `04-07`, `08-09`, `coverage-audit.json`, screenshots).

## 16. Exact remaining work (for PASS)

1. Finish retrieval for remaining mapped entities (~1,142) — batches of any size; resumable.
2. Entity→Wikipedia title mapping overrides for the 54 flagged mappings + unmapped 1,678 entities (`data/entity-overrides.json` is itself an unreadable cloud placeholder — must be hydrated/recreated).
3. Author + seal the 7,821 pending contexts (chunked composition; per-context LLM pass).
4. Human CONFIRMED review of the 2 PROBABLE causes (N3/N4 carry-over).
5. Re-run `build-contexts` + `build-runtime-index` after each batch; runtime auto-serves new approved accounts.

## 17. Recommendation

The pipeline is production-shaped and verified end-to-end; continue batch execution unattended and re-audit per batch. No architectural blocker remains.
