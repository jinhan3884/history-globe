# WO-N3 — 07. Full-Dataset Rollout Plan

Status: PLAN (not started) — gated on review of the 200-case quality report.

## Scope

Eligible research population: K2 changes excluding STABLE pairs (11,670 total
facts; 6,741 measured transitions + 5,458 boundary records after N2
classification boundaries are counted separately). The 200-change PoC is the
quality gate.

## Batch design

1. **Batching**: 50 research cases per batch (≈ 40 entities × 4 streams).
   One batch ≈ 120–200 Wikipedia requests + ≤ 50 SPARQL/claim reads at
   1 req/2s ≈ 15–25 min network time. Batches run sequentially; each batch is
   a checkpoint.
2. **Resumability**: every retrieval is cached (Wikipedia per title,
   Wikidata per QID, SPARQL per query hash). A crashed batch re-runs from
   cache; build-cases is idempotent.
3. **Deduplication**: entity-level caches are shared across cases (one entity
   appears in multiple intervals — section fetch is done once per entity).
4. **Retry limits**: 1 automatic retry with backoff; 2nd failure →
   RETRIEVAL_FAILED disposition (honest, not UNKNOWN_AFTER_RESEARCH).
5. **Priority order**: (a) PoC records whose cause is
   REQUIRES_MANUAL_REVIEW (human closes them), (b) measured transitions with
   UNKNOWN_AFTER_RESEARCH, (c) boundary records needing context enrichment,
   (d) STABLE (cheapest, context-only).

## Quality gates between batches

- meta-narrator hits = 0 (voice lint, CI)
- placeholder = 0
- asserted Cause/Driver claims 100% evidence-backed
- verification pass-rate trend monitored per batch (Phase 1: 100%)
- INCOMPLETE_SOURCE_RETRIEVAL batch-failure rate > 10% → pause, investigate
  network/source availability before continuing

## Estimated effort

- 6,741 transitions + 5,458 boundaries ≈ 135 batches ≈ 34–56 h network +
  authoring time (LLM authoring ≈ 3–5 s/case; deterministic parts dominate).
- Storage: Wikipedia section caches ≈ 60–120 MB total (bounded by entity
  count, not case count — dedup keeps it near 3,000 titles).

## Open prerequisites before launch

1. AMBIGUOUS_MAPPING fixes (polity↔language pages: Apiaká, Ciguayo; missing
   mappings: aparai, chinese_warlords, coca, dhirari) — manual mapping table
   `data/research/entity-title-overrides.json`.
2. Reviewer pass on the 20-case package (reports/wo-n3/03-…).
3. Acceptance of this plan.
