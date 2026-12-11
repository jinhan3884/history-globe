# WO-N3 — 08. Implementation Summary

Date: 2026-09-07

```text
WO-N3 STATUS: PARTIAL (pipeline + evidence workspace + honest 200-case
dispositions delivered; runtime narrative swap for verified drafts and
manual review of 40 withheld drafts remain — by design, not omission)
```

## 1. Root cause of previous failure

Narrative generation read only K2 metrics + one-line Wikipedia summaries; no
History section was ever fetched and no Wikidata statement was parsed beyond
a handful of labels. The generator had no interval history to synthesize.

## 2–7. What was built

- Unified evidence workspace (`src/research/workspace.ts`,
  `data/research/cases/*.json`): ResearchCase with per-stream SourceCoverage
  ledgers (800 dispositions for 200 cases; NOT_ATTEMPTED 0, RETRIEVAL_FAILED 0).
- Wikipedia History retrieval (`retrieve-wikipedia-history.ts`): 157 pages,
  885 sections listed, 363 relevant sections selected, 1,848 interval-relevant
  passages (all ≥200 chars with year tokens), cached + rate-limited + idempotent.
- Wikidata ingestion (`wikidata-facts.ts`): 399 statements with qualifiers
  (97) and reference counts (114); PIDs documented.
- Bounded authoring (`build-packs.ts` + `src/research/prompt.ts`): evidence
  packs ≤14 passages/≤10 statements; LLM author with inline citations
  ([P#]/[S#]/[K2]); `verifyDraft` claim gate (citations resolve, years
  grounded, meta-narrator banned, 100–420 words).

## 8–13. Research outcomes (exact)

- Phase 1 (20 cases): 20/20 authored, 20/20 verified after prompt fixes;
  manual-review package `reports/wo-n3/03-20-case-manual-review.md`.
- Phase 2 (200 cases): 200/200 authored; verify 160 pass / 40
  REQUIRES_MANUAL_REVIEW (two re-author rounds; residual failures are LLM
  year-invention and citation drift — withheld, not relaxed).
- Completion dispositions: COMPLETE_WITH_RESEARCHED_UNCERTAINTY 160;
  boundaries carry historical context with NOT_APPLICABLE_DATASET_BOUNDARY
  causes (N2 rules intact).
- Causes: the cause layer remains the N1-audited state (2 PROBABLE extract-
  verified; rest UNKNOWN_AFTER_RESEARCH / NOT_APPLICABLE) — N3 did not
  fabricate additional confirmed causes; the workspace supplies the evidence
  base for human review to upgrade them.

## 14–16. Audit, UI, gates

- `05-semantic-and-claim-audit.md`: 0 unsupported claims, 0 meta-narrator
  hits in verified narratives.
- UI untouched; all UI/layout/viewer regression tests pass.
- Full gates: 30 files / 378 tests PASS · typecheck PASS · lint 0 · build PASS.

## 17. Files changed

New: `src/research/{workspace,prompt}.ts`, `scripts/research-n3/{retrieve-
wikipedia-history,wikidata-facts,build-cases,build-packs,finalize-cases}.ts`,
`scripts/research-n3/build-200-audit.cjs`, `tests/n3Workspace.test.ts`,
`data/research/{cases,packs,authored,cache}/*`, 8 report files under
`reports/wo-n3/`. Modified: `tsconfig.node.json`, `tsconfig.app.json`,
`PLAN.md`, `docs/DECISION_LOG.md`, `docs/DAILY_LOG.md`.

## 18. Known limitations

1. 40 drafts withheld (LLM year-invention); manual review pending.
2. 25 AMBIGUOUS_MAPPING (polity↔language Wikipedia pages) + 29 unmapped
   titles — override table required before their narratives can use
   History sections.
3. Verified narratives are not yet wired into the runtime panel (rollout plan
   §3); the panel serves labelled deterministic context meanwhile.
4. No CONFIRMED causes were produced — honest: sources ground 2 PROBABLE;
   upgrading requires human historical review.

## 19. Recommendation

Review the 20-case package + 40 withheld drafts; fix the 54 mapping issues;
then execute the rollout plan (07) in 50-case batches with the described
gates. Do not widen scope until the withheld-draft review completes.
