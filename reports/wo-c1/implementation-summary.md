# WO-C1 Implementation Summary — Change–Cause Database + Narrative Panel v0.1

Date: 2026-09-06 · Work order: `2026-09-06() Project_Alexandria_OMP_WO-C1_Change-Cause_DB_Narrative_Panel_v0.1.md`

**WO-C1 STATUS: PARTIAL** (all infrastructure + UI delivered; cause coverage is honest-but-low — see Recommendation)

## 1. Architecture changes

- New data layer `src/changeCause/`: `types.ts` (7-table schema, controlled vocabularies, runtime bundle contract), `narrative.ts` (pure narrative generator), `service.ts` (browser bundle loader).
- New build pipeline (`npm run build:wo-c1`): `build-change-cause-db.ts` → `sample-poc-changes.ts` → `enrich-causes.ts` → `build-narratives.ts` → `build-ui-bundle.ts`. Deterministic and idempotent (seeded PRNG, cached Wikidata responses).
- Left panel reworked from tabbed (Overview/Timeline/Territory/Events/Relationships/Patterns) to one continuous scroll: **Narrative → Data → Sources** with sticky anchor navigator. Cesium architecture untouched; controller API (`openForEntity/openForName/setYear/close`) unchanged.
- `vite.config.ts`: `data/change-cause/ui-bundle.json` added to the production static copy.
- `package.json`: new scripts; `tsx` declared as devDependency (was previously an implicit npx dependency).

## 2. DB schema created (`data/change-cause/`)

| Table | Rows | Source |
|---|---|---|
| entities.json | 3,004 | entities registry + knowledge (QID, Wikipedia title) |
| observations.json | 9,899 | KG spatial states; area from K2 pair facts (fallback: slice geometry), centroids computed from slices, `derivation_allowed` from the validation eligibility gate |
| changes.json | 11,670 | K2 temporal-change facts, ids preserved verbatim |
| events.json | 1,357 | K3 event layer |
| change-causes.json | 160 | enrichment (researched changes only) |
| source-evidence.json | 18 | enrichment evidence |
| narratives.json | 160 | generated from structured records only |
| ui-bundle.json | 200 changes / 185 entities | runtime payload |
| poc-sample.json, poc-coverage.json | 200 | sampling method + metrics |

Implementation note: tables are deterministic JSON with single primary keys and explicit FKs rather than SQLite — consistent with the repo's artifact architecture (see DECISION_LOG D-0xx). No old KG structure was forced into the new model.

## 3. Existing data reused

- Entity registry (3,004) with existing `ha:polity:*` ids — unchanged.
- K2 Temporal Change facts (11,670) reused verbatim, including confidence/sourceStatus/metrics; APPEARANCE and OBSERVATION_END kept as dataset boundaries.
- K3 events (1,357) reused; their temporal-overlap associations were **not** used as cause evidence (hard rule).
- Validation artifacts: derivation-eligibility gate drives `derivation_allowed`.
- Legacy panel views: replaced in the main flow (documented in migration-notes.md).

## 4. PoC sampling method

Stratified change_type × era, proportional allocation (min 2/cell) to exactly 200, mulberry32 seed 20260906 over change_id-sorted candidates; universe = non-STABLE changes (6,741), researchability constraint = entity has Wikidata QID. Full method recorded in `poc-sample.json` and `poc-cause-coverage.md`.

## 5. Cause coverage results (exact)

```text
sample 200 · cause rows 160 (80.0%) · all UNKNOWN
PROBABLE 0 · DISPUTED 0 · CONFIRMED 0
no cause row 40 (EXPANSION/CONTRACTION/MIXED_CHANGE — needs event-level research)
unresearchable 0
```

Rule breakdown: A (OBSERVATION_END + P576 year match → DISSOLUTION/PROBABLE) = 0 — atlas slice years and Wikidata dissolution dates never coincided exactly; B (no match → UNKNOWN) = 79; C (succession claims → REQUIRES_MANUAL_REVIEW + evidence) = 18; D (no links → UNKNOWN) = 63; E (not claim-researchable) = 40.

## 6. Narrative coverage/results

160/200 (80.0%) generated, avg 83.1 words, 160/160 within the 70–150 target; word-for-word generated from linked Observation/Change/Cause/Event/SourceEvidence records only; UNKNOWN causes use the explicit WO §5.2 unknown pattern. No hallucinated content: every sentence traces to a record field (verified by unit tests).

## 7. Source evidence/provenance results

18 evidence rows (11.3% of sample): all Wikidata claim captures with source_url, source_id (QID), retrieved_at, verification_status, evidence_role (SUPPORTS_CAUSE 0 / BACKGROUND_ONLY 18). Raw API responses cached at `data/change-cause/cache/wikidata/` (295 QIDs) for reproducibility. Facts short, evidence detailed.

## 8. Left panel implementation

Continuous scroll, sections Narrative → Data → Sources; sticky `Narrative · Data · Sources` anchor navigator (scrollIntoView, not tab swap); change `<select>` per entity; Data section = Observation/Change/Cause compact rows (ids only inside collapsed "Technical details"); UNKNOWN causes rendered explicitly ("Cause: Unknown — no reliable direct cause found yet."); unresearched changes show a neutral measured-change line with no causal wording; APPEARANCE/OBSERVATION_END labeled "Dataset boundary (…)". Panel LEFT, timebar RIGHT, mobile bottom sheet — verified non-overlapping in all 6 viewports.

## 9. Wikipedia/Wikidata internal viewer

In-place overlay (`role=dialog`, `aria-modal`, focus management, Escape/backdrop/close-button dismissal). Wikipedia REST summary + Wikidata Special:EntityData fetched at runtime with module-level cache; loading/error states; canonical URL always shown; "View original on Wikipedia/Wikidata ↗" is the only external link (`target=_blank rel="noopener noreferrer"`); CC BY-SA attribution line. Default source clicks never navigate historyatlas.net (verified: URL unchanged, zero `<a>` elements in the panel itself).

## 10. Semantic safety checks

- No CONFIRMED causes in the automated pass (test-enforced).
- No cause rows for EXPANSION/CONTRACTION/MIXED_CHANGE from claim lookups (test-enforced).
- Temporal overlap never presented as cause (K3 associations unused; panel renders overlap as a metric only).
- APPEARANCE ≠ FOUNDATION and OBSERVATION_END ≠ DISSOLUTION enforced in generator + panel + tests.
- UNKNOWN is a first-class completed state; no fabricated events (no WAR/BATTLE/TREATY invention).

## 11. Test results

`npm run typecheck` PASS · `npm run lint` 0 errors (2 warnings in test DOM stub) · `npm run test` 27 files / **326 tests PASS** (incl. 66 new WO-C1 tests across changeCause, changeCauseService, knowledgePanelSemantics, knowledgePanelDom, sourceViewer + updated layoutRegression) · `npm run build` PASS · browser smoke PASS.

Environment note: a corrupted `polygon-clipping` install in node_modules caused transient import hangs; fixed by clean `npm install` (not a code issue). `.gitignore`/dotfiles missing from this working copy were restored.

## 12. Visual QA

Desktop 1920×1080 + 1440×900 + 1366×768 + 1024×768: panel left (0–340px), timebar right, no overlap, sections ordered, anchors scroll. 768×1024 + 390×844: bottom sheet stops left of the timebar (right offset `calc(var(--timebar-width) + 1px)` restored). Source viewer verified on Wikipedia + Wikidata; URL never changes. Details: `ui-visual-qa.md`.

## 13. Known limitations

1. Cause coverage is dominated by UNKNOWN (honest; automated claims pass cannot prove war/treaty causation).
2. Rule A produced 0 matches: strict year-equality between P576 and observation-end years; looser matching would risk unsupported or contradictory claims.
3. Narratives for non-PoC changes show the neutral "not yet researched" state (no data invented to fill gaps).
4. Centroids/areas for observations without K2 pair facts are computed from slice geometry (documented approximation).
5. Wikipedia full-article retrieval is summary-level (REST summary); deeper excerpts need the WP API (future work).
6. Event-level enrichment (wars/treaties) requires manual or verified-LLM research outside this WO.

## 14. Files changed

New: `src/changeCause/{types,narrative,service}.ts`, `src/ui/sourceViewer.ts`, `scripts/{build-change-cause-db,sample-poc-changes,enrich-causes,build-narratives,build-ui-bundle}.ts`, `data/change-cause/*` (9 artifacts + cache), `tests/{changeCause,changeCauseService,knowledgePanelSemantics,knowledgePanelDom,sourceViewer}.test.ts`, `tests/helpers/domStub.ts`, `reports/wo-c1/*`.
Modified: `src/ui/knowledgePanel.ts` (rewrite), `src/styles/main.css`, `vite.config.ts`, `package.json`, `tsconfig.app.json`, `tsconfig.node.json`, `tests/layoutRegression.test.ts`, `.gitignore` (restored), `PLAN.md`, `docs/DECISION_LOG.md`, `docs/DAILY_LOG.md`.

## 15. Recommendation for full-scale rollout

**Not yet.** The pipeline, schema, and UI scale technically (deterministic, idempotent, cached), but 0 PROBABLE/CONFIRMED from automated claims means full-dataset enrichment would produce an all-UNKNOWN database. Recommended path: (1) human/verified-LLM review of the 18 captured succession-claim rows as the CONFIRMED/PROBABLE template; (2) event-level research (treaty/war Wikipedia items) for the EXPANSION/CONTRACTION/MIXED strata with the same evidence schema; (3) only then batch-run. Per WO §14, do not relax the year-equality or evidence rules to inflate coverage.
