# Project Alexandria — Execution Plan

Status legend: `[ ]` not started, `[~]` active, `[x]` completed, `[!]` blocked.

## North-star goal

Publish a usable first version of **History Atlas** at `historyatlas.net` as quickly as possible, then improve it using real traffic and feedback.

## Scope boundary

This plan is for the first public History Globe MVP. It is not the full History Data Hub or History Operating System.

---

## Milestone 0 — Repository bootstrap

Target: 2–3 hours

- [x] Initialize Git repository.
- [x] Create Vite + TypeScript project without destroying `legacy/`.
- [x] Add scripts for dev, build, preview, test, typecheck, and format.
- [x] Add `.gitignore` and `.env.example`.
- [x] Move Cesium token handling to environment configuration.
- [x] Document local startup.
- [x] Confirm the legacy viewer still works as a reference.

Exit criteria:

- Fresh clone can install and start. (**Verified:** `npm install` + `npm run build` succeed, including with no `.env` present.)
- No credential is required in committed code. (**Verified:** token string absent from the entire working tree outside the gitignored `.env.local`; not present in any prior commit blob reachable from all refs.)
- Baseline screenshot or written smoke-test record exists. (**Written record:** see `docs/DAILY_LOG.md` — Milestone 0 entry.)

**Re-executed 2026-08-23** per CEO instruction (prior in-progress work
ignored, overwrite as needed): bootstrap files independently re-verified;
README local-dev quickstart added; experiment debris removed; Cesium pinned
to the legacy version 1.114.0 with a zip.js shim; browser smoke tests of
dev, preview and token-less builds all pass. See DAILY_LOG re-execution day
entry and D-031.

---

## Milestone 1 — Minimal application shell

Target: 2–3 hours

- [x] Create full-screen Cesium viewer.
- [x] Load `world_100.geojson`.
- [x] Add loading and error states.
- [x] Recreate hover tooltip and click selection.
- [x] Use safe property lookup for `NAME`.
- [x] Add minimal branding:
  - History Atlas
  - History has coordinates.
- [x] Add source/attribution placeholder.

Exit criteria:

- Current proof-of-concept behavior is preserved in the new app. (**Verified:** `npm run build` succeeds; preview serves `/`, dataset (1.76 MB, 200), Cesium Workers, and the JS bundle; dev-mode `console.info` is dev-only.)
- No geometry repair is added yet except basic parse validation. (**Confirmed:** `loadGeoJson` performs only structural validation; no coordinate mutation. Coordinate-level diagnostics deferred to M2.)

---

## Milestone 2 — Geometry diagnostics first

Target: 3–4 hours

Create a deterministic diagnostic pipeline before attempting automatic repair.

- [x] Validate top-level GeoJSON structure.
- [x] Count feature and geometry types.
- [x] Validate coordinate finiteness and longitude/latitude ranges.
- [x] Check ring closure.
- [x] Detect consecutive duplicate points.
- [x] Calculate ring signed area/winding.
- [x] Flag suspicious longitude jumps, especially crossings near ±180°.
- [x] Produce a per-feature diagnostic report keyed by feature index and display name.
- [x] Add development-only console summary.

Exit criteria:

- The exact feature(s) associated with visual artifacts can be isolated or narrowed down. (**Verified:** diagnostics run on `world_100.geojson`; 435/440 features flagged, dominated by `winding-cw-outer` (794 occurrences). This is the principal correlate of the known artifact and the leading hypothesis for M3 normalization.)
- No feature is silently altered. (**Confirmed:** `diagnostics.ts` is pure; it returns a `DiagnosticsReport`. No function mutates the input `FeatureCollection`.)

---

## Milestone 3 — Conservative geometry normalization

Target: 4–6 hours

Implement safe transformations only:

- [x] Remove non-finite coordinates.
- [x] Normalize longitude only where the intended behavior is unambiguous.
- [x] Remove consecutive duplicates.
- [x] Ensure ring closure.
- [x] Remove degenerate rings below the minimum vertex count.
- [x] Normalize winding order consistently.
- [x] Preserve holes and properties.
- [x] Record every transformation in a repair report.
- [x] Add unit tests for each transformation.

Do not yet attempt aggressive self-intersection repair or arbitrary polygon splitting unless diagnostics prove it is necessary.

Exit criteria:

- Dataset renders with no regression in feature count unless a skipped feature is explicitly reported. (**Re-verified 2026-08-23:** after the zero-area/polar degeneracy rules, 417/440 features kept; 23 features consisting solely of collinear or polar sliver rings dropped — every drop reported in the repair report.)
- Known artifact is re-tested. (**Verified at pipeline level:** post-normalisation diagnostics clean; `winding-cw-outer: 794 → 0`. **Visually verified 2026-08-23:** headless-browser smoke test — globe renders full-screen with no render-loop crash and a clean Antarctica.)
- Transformations are covered by tests. (**Verified:** 33 total tests pass, incl. zero-area ring drop, tiny-real-island keep, reported full-feature drop, polar clamp.)

---

## Milestone 4 — Artifact-specific fallback

Target: 3–5 hours

Only if Milestone 3 does not remove the artifact:

- [x] Identify the offending feature and polygon/ring.
- [x] Test hypotheses separately:
  - dateline crossing, — absent from dataset (M2)
  - winding/hole classification, — normalized in M3
  - self-intersection, — **tested 2026-08-23**: proper segment crossings = 0 in the whole dataset; NOT the cause
  - disconnected parts encoded in one ring, — **confirmed 2026-08-23**: 297/741 rings self-touch (revisit a vertex; out-and-back spikes) — the wedge/streak artifact class
  - Cesium triangulation limitation. — **confirmed 2026-08-23**: polar-touching segments crash `EllipsoidRhumbLine` in outline workers; zero-area rings crash triangulation.
- [~] Select the least destructive fallback:
  1. render offending feature as split entities,
  2. use a trusted geometry library for that class of error,
  3. skip only the irreparable polygon part and report it, — **done for degenerate slivers and pole vertices** (23 features dropped with report; pole vertices clamped)
  4. pre-process the source dataset offline.
- [x] Document why the fallback is safe. (D-027, D-028: clamp ≈11 cm; threshold inside the measured noise/genuine-area gap.)
- [ ] Save a repaired derivative with provenance if offline preprocessing is used.

**Visual review 2026-08-23 (blocked on repair choice):** global, Antarctic
and Pacific views are clean; the Mediterranean close-up still shows wedge +
streak artifacts over the Alps/Adriatic. Root cause class identified as
self-touching retracing rings (297 rings, e.g. `f41` Greenland islets,
`f75` South America coastal spikes). `ring-self-intersection` diagnostic
added (proper crossings only — 0 hits, kept as regression guard). Repair
strategy for retracing rings needs CEO review before implementation:
(a) split retracing rings into simple parts, (b) drop self-touching rings
with report, (c) offline preprocessing with provenance.

Exit criteria:

- Artifact no longer appears in the tested dataset.
- The solution does not falsely promise universal repair.
- The original file remains unchanged and traceable.

---

## Milestone 5 — Public MVP polish

Target: 3–4 hours

- [x] Responsive desktop/mobile layout. (<=640px media query; verified 375x667)
- [x] Accessible tooltip or selection panel. (role=tooltip + aria-live=polite)
- [x] Loading indicator. (M1)
- [x] Friendly error message. (M1)
- [x] Basic “About / Data source” panel. (About button + panel; license line pending CEO confirmation)
- [x] Social sharing metadata. (OG + twitter:card)
- [x] Favicon and minimal visual identity. (public/favicon.svg)
- [x] Confirm page title and description. (index.html)
- [x] Add privacy-friendly analytics placeholder, disabled by default. (VITE_ANALYTICS_ID flag, no provider wired)

Exit criteria:

- A first-time visitor understands the site within 10 seconds.
- No developer-only controls are visible in production.

---

## Milestone 6 — Deployment

Target: 2–3 hours

- [x] Production build succeeds.
- [x] Add Cloudflare Pages deployment instructions. (docs/DEPLOYMENT.md)
- [ ] Configure `historyatlas.net`. (CEO action: DNS + Pages custom domain)
- [ ] Verify HTTPS. (follows domain attach)
- [x] Verify asset paths and GeoJSON caching. (public/_headers: /cesium/* immutable, /data/* 1h; all endpoints 200)
- [x] Run desktop/mobile smoke tests. (production preview, 1440x900 + 375x667)
- [x] Record release as `v0.1.0`.

Exit criteria:

- Public URL works.
- No token or secret appears in built assets.
- Rollback instructions exist.

---

## Milestone 7 — Knowledge Layer (Wikidata + Wikipedia)

Target: 1–2 days

Work order: `2026-09-01() Project_Alexandria_OMP_Knowledge_Layer_Work_Order.md`

- [x] Entity extraction from all 53 polygon files → Entity Registry (`data/entities.json`). (3,004 entities; dedup across time slices + case/whitespace/diacritics variants)
- [x] Internal `ha:polity:*` entity IDs; Wikidata QID kept as external link only.
- [x] Wikidata entity resolution (name/alias + polity-type closure + temporal plausibility), statuses confirmed/probable/ambiguous/unmatched, cached + deterministic. (`scripts/match-wikidata.ts`)
- [x] Manual override file (`data/entity-overrides.json`) — beats automatic matching.
- [x] Wikidata facts + Wikipedia summary pre-build (`scripts/build-knowledge.ts` → `data/knowledge/entities-knowledge.json`).
- [x] Knowledge Panel UI on polygon click (right-side desktop / bottom sheet mobile), unmatched + loading + error states. (`src/ui/knowledgePanel.ts`)
- [x] Unit tests for extraction, matching, overrides, Wikipedia fallback, runtime lookup. (tests/entityRegistry, matching, wikipedia, knowledgeService)

Exit criteria:

- Polygon click shows a knowledge panel; unmatched polygons show a neutral message without errors.
- Knowledge/API failure never breaks globe rendering (runtime uses only pre-generated static JSON).
- Attribution to Wikidata/Wikipedia visible with a "Read more" link.

---

## Milestone 8 — Source Data Validation & Quality Gate v0.1

Target: 1 day

Work order: `Project_Alexandria_OMP_Source_Data_Validation_Quality_Gate_v0.1_Work_Order.md`.
Supersedes (pauses) Knowledge Graph v0.1 until the gate passes.

- [x] Repository audit; KG v0.1 changes classified KEEP / PAUSE / REMOVE-CANDIDATE (none removed — KG was never in the production bundle).
- [x] Offline validation pipeline `npm run validate:sources` → `data/validation/*.json` (9 artifacts).
- [x] Validators: Wikidata (QID/label/type-signal/temporal/claims), Wikipedia (summary/URL/sitelink/disambiguation), polygons (structure, ranges, ring closure, slivers, jumps, duplicates, bounded self-intersection detection), temporal (slices, span vs lifespan ±150 y), cross-source (name/title/sitelink consistency).
- [x] Status model + confidence + derivation-eligibility gate + confidence propagation (`src/validation/types.ts`).
- [x] Manual review queue (4,371 items) + deterministic sampling QA lists.
- [x] Docs: `SOURCE_DATA_VALIDATION_V0_1.md`, `SOURCE_QA_POLICY_V0_1.md`, `MANUAL_REVIEW_GUIDE_V0_1.md`.

Exit criteria:

- Original source data untouched; globe + Knowledge Panel regression pass; production build passes; validation artifacts reproducible via one command.

---


## Milestone 9 — WO-C1 Change–Cause DB + Narrative Panel v0.1

Work order: `2026-09-06() Project_Alexandria_OMP_WO-C1_Change-Cause_DB_Narrative_Panel_v0.1.md`

- [x] Relational Observation/Change/Cause tables (`data/change-cause/`, deterministic JSON + FK integrity tests).
- [x] 200-change PoC sample (stratified, seeded, method recorded).
- [x] Wikidata claims enrichment with evidence capture (160 UNKNOWN causes, 18 manual-review evidence rows — honest coverage).
- [x] Narrative records (160/160 in 70–150 words, generated only from linked records).
- [x] Left panel: continuous Narrative → Data → Sources + sticky anchors + change selector.
- [x] Internal Wikipedia/Wikidata source viewer (no page navigation).
- [x] Tests (326 PASS), typecheck, lint 0, build, 6-viewport visual QA.
- [x] Reports: `reports/wo-c1/*`; logs updated.
- [ ] Full-scale cause enrichment (deferred — requires event-level/manual research; see `reports/wo-c1/implementation-summary.md` §15).
- [x] HF1: placeholder narratives eliminated — 100% coverage (11,670/11,670), modes (CAUSE_SUPPORTED/CHANGE_ONLY/DISPUTED_CAUSE), research status in DATA only (`reports/wo-c1/hf1-narrative-enrichment.md`).
- [x] N1: real Cause/Driver research on the 200-change PoC (SPARQL+extract pipeline, QA demotion gates), Narrative v2 (120–220 words), DRIVER data group (`reports/wo-c1/n1-cause-driver-report.md`); scaling beyond PoC gated on review.
- [x] N2: historical-researcher voice (meta-narrator CI linter, 0 hits), HISTORICAL_TRANSITION/DATASET_BOUNDARY classification, Data Note group (`reports/wo-c1/n2-report.md`).
- [x] N3: four-stream research workspace (Wikidata statements + Wikipedia History sections genuinely consumed), bounded LLM authoring with claim-level verification, honest 200-case dispositions (160 verified / 40 withheld) (`reports/wo-n3/08-implementation-summary.md`); runtime wiring gated on manual review.
- [x] N4: Entity+Year primary narrative (union of Wikidata/Wikipedia/HA-KG), 653 contexts / 185 entities authored+verified, runtime integration with fallback tiers (`reports/wo-n4/08-implementation-summary.md`); full-dataset rollout gated on review.


## Milestone 10 — WO-N5 Complete Union Historical Narrative

Work order: `2026-09-07() Project_Alexandria_OMP_WO-N5_Complete_Union_Historical_Narrative_v1.0.md`

- [x] Phase 0 audit: handover figures reconciled against disk; restrictions and placeholders located (`reports/wo-n5/00-current-state-and-root-cause.md`).
- [x] Word limits, top-k pruning, Wikidata PID whitelist and passage caps removed (union contract enforced).
- [x] N5 entity-source corpus retrieval (Wikipedia + History-of articles, full sections; all Wikidata claims; QID labels resolved).
- [x] Full Entity–Time inventory: 3,004 entities / 8,467 contexts (v2 coverage ledgers, sentence-group temporal scoping, fingerprint carry-over).
- [x] Chunked composition authoring + §9.2 coverage audit tooling (0 unexplained gaps on sealed cases).
- [x] Acceptance cases authored, sealed and browser-verified: France 1945, Spain 1938, Hungary (1700–1800 inside 1300–1920), Namibia 1945, Ottoman 1700, no-K2-change cases. Runtime 646 approved narratives.
- [x] Deep links (?entity&year) functional; year/entity load race fixed; honest out-of-span state.
- [x] Tests 388/388, typecheck, build, browser smoke (`reports/wo-n5/`).
- [ ] Full-dataset external-source retrieval + authoring for the remaining contexts (retrieval running as detached supervised process `n5-retrieval`, ~415+/3,004 corpora at R1 checkpoint; authoring completes after retrieval per fingerprint sequencing — see `reports/wo-n5-resume/`).
Exit criteria (M9):

- MVP pipeline reproducible via `npm run build:wo-c1`; panel preserves left/globe/right layout; no unsupported causal claims (test-enforced).

Exit criteria (M10):

- All eligible Entity–Time contexts have a ledgered three-stream attempt and either an approved union account or an honest incomplete state; coverage audit shows 0 unexplained gaps on sealed cases; runtime serves approved accounts for every authored context.

## Milestone 7 — Temporal normalization (Step 07)

Target: 1 day

- [x] Inspect Step 06 outputs and schema
- [x] Create Python deterministic temporal parser
- [x] Create Local Qwen fallback client
- [x] Process all 178,934 Step 06 facts
- [x] Output normalized temporal data
- [x] Final validation (0 issues)

Exit criteria:

- 52,217 facts deterministically normalized (29.2%)
- 126,717 unresolved (documented, no fabricated data)
- Step 06 files unchanged
- Deterministic parser handles: year ranges, BCE/BC/CE/AD, centuries, decades, circa, before/after
- Local Qwen available but results validated before acceptance
- Output compatible with existing TemporalNormalization schema

## Milestone 8 — Historical Timeline (Step 08)

Target: 1 day

- [x] Inspect Step 07 schema
- [x] Create Python timeline builder script
- [x] Build entity-level timelines (1,573 entities)
- [x] Full run on all 178,934 facts
- [x] Final validation (0 issues)

Exit criteria:

- 52,217 timeline items across 1,573 entities
- Temporal type classification: POINT 45,854 / RANGE 5,673 / APPROXIMATE 674
- Overlap (204,016) and conflict (35,774) information preserved
- Unresolved facts counted per entity, NOT placed on timeline
- Provenance preserved (factId, source, method trackable)
- Step 06/07 files unchanged
- Step 09 not started

## Milestone 11 — Korea 1500 CE regional-history pilot

Work order: `2026-12-11() OMP_HistoryAtlas_Korea_1500CE.md` (one region, two
windows: the year 1500 and the century 1500–1599).

- [x] Spatial scope resolved through the real click path: 1500 slice feature `NAME="Korea"` containing Hanyang → `ha:polity:korea` → Joseon (`Q28179`); geometry bbox + sha256 + neighbour slices recorded (`reports/pilot-korea-1500/01-spatial-scope.md`).
- [x] Wikipedia/Wikidata baseline with revision ids (8 wiki sources, 6 wikidata snapshots, 5 wikitext pins).
- [x] Independent web discovery (1500 and 1500–1599) with a 62-entry search log and per-hit adopt/reject reasons.
- [x] Per-event enrichment from 실록 / 한국민족문화대백과사전 / 국사편찬위원회 pages (39 pinned snapshots).
- [x] Merge into one ledger: 85 unique records from 102 raw research rows, 14 merged clusters, every evidence excerpt verified against a pinned snapshot (0 FAIL).
- [x] Pure query-window filter (`src/history/window.ts`): occurrence vs ongoing state, precision preserved, open ends kept open.
- [x] Fixed comparison table regression: 1500 → 2 cases, 1500–1599 → 5 cases, 1636–1637 excluded (audit + vitest).
- [x] Panel section with the 1500 / 1500–1599 toggle, evidence-linked narrative sentences, and per-row source buttons.
- [x] Tests, typecheck of touched files, `vite build`, browser smoke of the panel and window switch.
- [x] Click path caveat resolved twice over: the unnamed-overlay fallback (D-072) and, for the pilot
  slice, the dataset repair itself (D-076) - 1500 loses its unnamed Korea fragment (227 -> 225 features,
  Seoul/Busan/Jeju each resolve to a single named feature), with the merge rule, thresholds, provenance
  and a dataset-wide dry run (28 candidates in 21 slices) reported in
  `reports/pilot-korea-1500/06-fragment-merge.md`. The remaining 26 candidates await review.
- [x] The last unpublished-with-a-reason row (`kv:evt:gim-yeongjeong-ming-envoy`) is published from the
  pinned primary source (실록 kja_10603014_002) instead of the encyclopedia's paraphrase (D-077).

Exit criteria:

- Region + windows resolve deterministically and reproducibly (`resolve-scope.ts`).
- Published rows: 78 of 85 (every published row is adopted, evidence-backed and inside a window).
- Narrative sentences: 16 of 16 carry at least one resolvable evidence link.
- No inferred dates: 64 of the 100 years carry no dated event and are reported as gaps.
- Not in scope (follow-up decisions): global rollout, dataset-level polygon merge, drill-pick fallback for unnamed overlays.

## Post-launch backlog

Prioritize using real feedback:

1. Multiple years / simple year selector.
2. Dataset registry and provenance UI.
3. Search.
4. PNG export for creators.
5. Shareable camera/year URLs.
6. Creator presets.
7. Download/API.
8. AI explanation grounded in sources.
9. More robust geometry preprocessing.
10. Full temporal knowledge graph.

## Estimated elapsed time

At four focused hours per day, the MVP can plausibly be deployed in **4–7 working days**, because the current viewer and initial dataset already exist. This is an execution estimate, not a guarantee; the largest uncertainty is the polygon artifact and the deployment/token configuration.
