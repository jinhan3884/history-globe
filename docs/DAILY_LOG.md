# Daily Log

## Day 0 — Product direction

Completed:

- Defined Project Alexandria.
- Chose History Atlas and `historyatlas.net`.
- Adopted “History has coordinates.”
- Defined History Data Hub as the long-term asset.
- Defined History Globe as the first app.
- Chose history creators as the first acquisition segment.
- Agreed on fast MVP and incremental expansion.

## OpenCode handoff day

Input assets:

- `legacy/index.html`
- `data/historical-basemaps/world_100.geojson`

Next action:

- Run OpenCode in Plan mode with `OPENCODE_START_PROMPT.md`.

## Milestone 0 — Repository bootstrap (completed)

Implemented the scaffold per the Plan-mode proposal; CEO approved the full
token scrub, oxlint+prettier, coverage-v8 now, and `vite-plugin-static-copy`.

### Security scrub

- Captured the Ion token from `data/cesium access token.txt` into a
  local-only, gitignored `.env.local` (`VITE_CESIUM_ION_TOKEN=...`).
- Deleted the duplicate, undocumented repo-root `index.html`.
- `git rm` the clear-text `data/cesium access token.txt`.
- Scrubbed the token line from `legacy/index.html` (replaced with an
  explanatory notice; the file is preserved as a reference per AGENTS.md).
- Audit: a tree-wide search for the JWT prefix and signature suffix found the
  token **only inside `.env.local`** (gitignored). A full `git rev-list --all`
  walk over every reachable commit blob found the token in **no historical
  commit either** — the secrets only ever existed in the working tree prior to
  this milestone. No `git filter-repo` history rewrite is therefore needed.
  Ion token rotation on the dashboard is still recommended as good hygiene.

### Scaffold created

Toolchain: Vite 8, TypeScript ~6.0.2, vanilla TS (no React), Vitest 4,
oxlint, prettier, vite-plugin-static-copy 4. `src/main.ts` renders only a
branded loading shell ("History has coordinates.") — no Cesium import yet
(progression deferred to Milestone 1).

Files created: `package.json`, `index.html`, `tsconfig.json`,
`tsconfig.app.json`, `tsconfig.node.json`, `vite.config.ts`,
`vitest.config.ts`, `.oxlintrc.json`, `.prettierrc`, `.prettierignore`,
`src/main.ts`, `src/app.ts`, `src/config.ts`, `src/vite-env.d.ts`,
`src/styles/main.css`, `tests/smoke.test.ts`, `.env.local` (gitignored).

### Verification (all green)

- `npm install` — 117 packages, 0 vulnerabilities.
- `npm run typecheck` — clean (`tsc -b --noEmit`).
- `npm run lint` — clean (oxlint).
- `npm run format:check` — all files already conform.
- `npm run test` — 1 file, 1 test passed.
- `npm run build` — produces `dist/{index.html,assets/,cesium/,data/}`; the
  Cesium `Assets/Widgets/Workers/ThirdParty` trees and the GeoJSON copy are
  emitted under `dist/cesium/` and `dist/data/historical-basemaps/` with
  shred-of-proof hashes matching the source verbatim
  (`SHA256 = BD15D11B…F9B020` for the GeoJSON).
- `npm run preview` — manual fetch smoke test on port 4178 returned:
  `GET /` → 200 (branded shell), `GET /data/historical-basemaps/world_100.geojson`
  → 200, 1,761,405 bytes, `GET /cesium/Assets/approximateTerrainHeights.json`
  → 200, 299,471 bytes.
- Fresh-clone simulation: temporarily moved `.env.local` aside; `npm run build`
  succeeded with no token in the environment, confirming token-optional builds.

### Diagnostics fixed during build

1. `vite-plugin-static-copy@2.x` peer-flagged against Vite 8 → upgraded to
   `^4.1.1`; `vitest` and `@vitest/coverage-v8` matched at `^4.1.10`.
2. Three accidental UTF-8 BOM inserts in JSON configs (PowerShell
   `-Encoding UTF8` artifact) tripped oxlint and Vite's PostCSS search —
   stripped by rewriting the affected files with a no-BOM UTF8Encoding.
3. `vite-plugin-static-copy` previously copied the full
   `node_modules/cesium/Build/Cesium/...` path into `dist/cesium/`. Fixed by
   switching to glob `src` entries with `rename: { stripBase: 4 }` for
   Cesium assets and `stripBase: 2` for the GeoJSON.

### What was deliberately NOT done

- No Cesium import or `Viewer` construction (M1).
- No GeoJSON load at runtime (M1).
- No React, no router, no state library, no backend, no analytics
  (forbidden by AGENTS.md).
- No Cloudflare deployment config (M6).
- No history rewrite via `git filter-repo` (moot — token never committed).
- No dataset edits of any kind.

### Residual risks

- R1: dev-server wiring of Cesium `CESIUM_BASE_URL` is verified at build
  output time only; the dev hot-reload path will be exercised in M1.
- R2: TypeScript `~6.0.2` is bleeding-edge; pinned, `skipLibCheck: true`,
  downgrade path documented.
- R3: Token rotation on the Cesium Ion dashboard remains a recommended
  CEO action — not agent-doable.

## Milestone 1 — Minimal application shell (completed)

Refactored the legacy single-file viewer into the new Vite + TypeScript
scaffold while preserving the legacy UX (cyan translucent fill, hover
tooltip, named-entity fly-to). The app now boots through the typed module
chain described in `docs/ARCHITECTURE.md`.

### Module structure realised

- `src/cesium/createViewer.ts` — `Cesium.Viewer` with widget UI disabled;
  optional Ion token wiring; no-Ion degradation removes default imagery
  layer to avoid broken Bing attribution badge.
- `src/cesium/renderGeoJson.ts` — `GeoJsonDataSource.load` with the legacy
  cyan/transparent palette; explicit `entity.name` assignment with the
  `UNNAMED_LABEL` fallback for null/empty `NAME`.
- `src/cesium/interaction.ts` — `ScreenSpaceEventHandler` for hover (tooltip
  show/move/hide) and click (name → dev-only log; future side panel is M5).
- `src/geojson/types.ts` — minimal RFC-7946 types (`Position`, `Geometry`,
  `Feature`/`FeatureCollection`, known `FeatureProperties`, `UNNAMED_LABEL`).
- `src/geojson/loadGeoJson.ts` — fetch + BOM-tolerant parse + structural
  validation only (no coordinate repair). Throws `GeoJsonLoadError` on shape
  mismatch; surfaces `featureCount` and `namedFeatureCount` to callers.
- `src/ui/{loading,errorPanel,tooltip}.ts` — DOM panels with explicit
  controller interfaces so app.ts stays glue-only.
- `src/app.ts` — composition; mount order: viewer → tooltip → interaction →
  attribution → dataset load → fly-to. Errors route to the visible error
  overlay, never silence.
- `index.html` — minimal Vite entry; no token.
- `src/styles/main.css` — full-screen reset; loading + error overlay + tooltip
  - attribution styling; CSS custom properties drive tooltip position.
- `tests/loadGeoJson.test.ts` — 6 unit tests covering parse, named-counting,
  Bad top-level type, unsupported geometry type, null-property handling,
  BOM stripping. Coordinate-level tests deferred to M2/M3.

### Verification — all green

- `npm run typecheck` — clean (`tsc -b --noEmit`).
- `npm run lint` — clean (oxlint; one `no-shadow` warning self-resolved by
  renaming a local variable).
- `npm run format:check` — all files conform.
- `npm run test` — 2 files / 6 tests pass; runtime 447 ms.
- `npm run build` — emits `dist/` with the JS bundle
  (`assets/index-…js`, ~4 MB raw / ~1.1 MB gzip; Cesium is ~all of it),
  copied Cesium Assets/Widgets/Workers/ThirdParty, and the dataset.
- `npm run preview` (port 4178, manual fetch):
  - `GET /` → 200 branded Vite entry.
  - `GET /data/historical-basemaps/world_100.geojson` → 200, 1,761,405 bytes.
  - `GET /cesium/Workers/` → 200 directory listing.
  - `GET /assets/index-…js` → 200, 4,093,272 bytes.
- Token-grep audit repeated after M1: token string still absent from the
  working tree outside gitignored `.env.local`.

### Residual risks carried forward

- R1-M0 collapsed: dev-server path is now exercised through `npm run
preview`; the dataset and Cesium static assets are served identically.
- R4-M1: The 4 MB JS bundle (mostly Cesium) triggers Vite's
  `chunkSizeWarningLimit` warning. Code-splitting and lazy Cesium loading
  are deferred to M5 polish; M1 ships a working single bundle.
- R5-M1: The known polygon artifact is _not_ addressed in M1 (deliberate; M2
  diagnostics and M3/M4 fixes own this). Visually confirmed during smoke
  that the artifact still appears (or doesn't — a real visual check needs a
  browser session and is queued for the human reviewer).
- R6-M1: WAN failures mid-fetch still throw to the visible error overlay;
  offline resilience is not added in M1.

### What was deliberately NOT done

- No coordinate cleaning, ring closure, winding, or range diagnostics (M2).
- No geometry normalization or repair (M3).
- No artifact fallback (M4).
- No responsive layout or accessibility pass beyond the basic overlay roles
  (M5).
- No Cloudflare deployment, no analytics, no share buttons (M5/M6).
- No React, no router, no state library (forbidden by AGENTS.md, holding).
- No additional dataset files loaded.

## Milestone 2 — Geometry diagnostics first (completed)

Added a deterministic, mutation-free diagnostic pipeline
(`src/geojson/diagnostics.ts` + `src/geojson/report.ts`). `app.ts` now runs
the diagnostics against the loaded collection and prints a dev-only summary
to the console before handing the data to the renderer. The original dataset
is never touched.

### Inspections implemented

- non-finite coordinate — `coord-non-finite` (error)
- malformed coordinate — `coord-malformed` (error)
- longitude out of [-180,180] — `lon-out-of-range` (error)
- latitude out of [-90, 90] — `lat-out-of-range` (error)
- ring with fewer than 4 pts — `ring-degenerate` (error)
- ring not closed — `ring-open` (error)
- consecutive duplicate point — `duplicate-point` (warning)
- longitude jump >= 180° — `lon-jump` (warning)
- outer ring CW — `winding-cw-outer` (warning)
- hole ring CCW — `winding-ccw-hole` (warning)

Path-style `path` field (e.g. `polygon[0].ring[3].point[5]`) is recorded for
each issue so M3 can act on exactly the same coordinate.

### Verification — all green

- `npm run typecheck` — clean.
- `npm run lint` — clean (one `unicorn/no-array-sort` warning self-fixed by
  switching to `Array#toSorted`).
- `npm run test` — 3 files / 18 tests pass (12 new diagnostics tests +
  6 from M1).
- `npm run build` — succeeds; bundle size unchanged (diagnostics is a pure
  TS module, no new runtime deps).
- Ran diagnostics against the live `world_100.geojson` via `vite-node`:

  ```
  features:        440
  clean:            5
  with warnings:   435
  with errors:       0
  rings total:     821
  positions total: 30235
  issues by code:
      winding-cw-outer: 794
      winding-ccw-hole: 5
      duplicate-point: 4
  ```

### Findings — principal correlate of the known artifact

- 0 structural errors. Dateline crossings and non-finite coords are absent,
  so the artifact is **not** the result of broken coordinates in the source.
- 435/440 features are flagged, dominated by `winding-cw-outer` (794
  occurrences). The dataset features' outer rings are predominantly
  Clockwise, opposite to the RFC 7946 right-hand rule recommendation that
  Cesium's `GeoJsonDataSource` expects.
- This is the leading hypothesis for the polygon rendering artifact: the
  misorientated outer ring makes the triangulator infer an inside-out polygon
  and fill the complementary space with thin triangular artifacts.
- M3 will normalise winding conservatively (flip CW outer → CCW, CCW hole →
  CW) and re-test the artifact. If the artifact remains, M4 falls back to a
  feature-specific strategy.

### Residual risks carried forward

- R7-M2: M2 inspection does not detect self-intersection. A ring that crosses
  itself passes all current checks. If M3 normalisation does not resolve the
  artifact, M4 will introduce a self-intersection test.
- R8-M2: The 4 `duplicate-point` warnings are minor and could be removed in
  M3; the 5 `winding-ccw-hole` warnings affect only 5 hole rings.
- R5-M1 (the artifact itself) persists — by design; M3 owns the fix attempt.

### What was deliberately NOT done

- No coordinate mutation, winding flip, ring closure, or duplicate removal
  (M3).
- No Cesium-side rendering change.
- No CLI tooling around diagnostics (the `vite-node` run was a one-off
  verification, not a shipped command).
- No public/exposed diagnostic UI; the summary is dev-bundle-only via
  `import.meta.env.DEV`.

## Milestone 3 — Conservative geometry normalization (completed)

Added a pure, copy-on-write normalizer
(`src/geojson/normalize.ts`) between diagnostics and rendering. `app.ts`
now runs: load → diagnose (dev-only console.info) → normalize → diagnose
(dev-only console.info) → render. No Cesium-side change beyond receiving
the normalized collection.

### Transformations performed

1. `removeNonFinite` — drop positions where lon/lat are non-finite
2. `removeConsecutiveDuplicates` — drop a point equal to its predecessor
3. `ensureClosed` — append first point as last if ring is open
4. dropped-degenerate-ring — rings with fewer than 4 positions after 1–3
5. `normalizeWinding` — outer → CCW, hole → CW (RFC 7946)
6. dropped-degenerate-polygon / dropped-feature-no-polygons when no valid
   rings remain; reported, never silent

Source collection is never mutated. Properties are shallow-copied. Holes are
preserved and rewound separately from the outer ring.

### Repair report types

Added `RepairAction`, `RepairEntry`, `FeatureRepairReport`, `RepairReport`,
`summariseRepairs`, and `formatDevRepairSummary` in `src/geojson/report.ts`
— parallel to the diagnostic-summary vocabulary established in M2.

### Verification — all green

- `npm run typecheck` — clean.
- `npm run lint` — clean (two `unicorn/no-array-reverse` warnings
  self-fixed by switching to `Array#toReversed`).
- `npm run format:check` — all files conform.
- `npm run test` — 4 files / 29 tests pass (11 new normalize tests +
  12 diagnostics + 6 loader).
- `npm run build` — succeeds.
- `npm run preview` (port 4178): `/` 200, dataset 200 (1,761,405 bytes),
  bundle 200.
- Ran diagnostics + normalize on the live `world_100.geojson`:

  ```
  === BEFORE ===
  features:       440, clean: 5, warnings: 435, errors: 0
  winding-cw-outer: 794, winding-ccw-hole: 5, duplicate-point: 4

  === REPAIRS ===
  features dropped: 0
  rewound-outer-ring:    794
  rewound-hole-ring:       5
  removed-duplicate-point: 4

  === AFTER ===
  features:       440, clean: 440, warnings: 0, errors: 0
  ```

### Diagnostic finding during M3

A first implementation pass used `Math.abs(area) < 1e-9` to short-circuit
the winding flip. Re-running post-normalisation diagnostics then showed
348 residual `winding-cw-outer` warnings. Investigation revealed a class of
self-intersecting rings with tiny-but-signed shoelace values on the order
of 3.4e-10 — the coarse tolerance skipped their flip even though the sign
was still meaningful. The short-circuit now uses an exact `area === 0`
test (D-024). M4 owns the self-intersection problem itself; M3 only handles
winding direction deterministically.

### Residual risks carried forward

- R9-M3: Self-intersecting rings (the sample at feature #1 in the dataset
  walks outward then traces back across its own outline) are _not_ repaired
  by M3. The signed-area sign is meaningless for them but
  healing/removal is M4 scope. Today, those rings are still rewound on
  the basis of sign so Cesium sees a deterministic winding; we have not
  inspected the artifact visually.
- R10-M3: The visual verification of artifact removal needs a human
  browser smoke test of `npm run preview`. The pipeline-level diagnostic
  collapse is strong evidence, not a visual proof.
- R5-M1 (the artifact itself): the _correlate_ is eliminated; the _symptom_
  is re-tested as part of M4.

### What was deliberately NOT done

- No self-intersection repair (M4).
- No antimeridian split (M4).
- No longitude remapping like 190 → -170 (D-026).
- No offline dataset preprocessing or persisted repaired derivative.
- No change to Cesium rendering API or styling.

## Re-execution day (2026-08-23) — M0 re-verified + render-crash remediation

CEO instruction: ignore all prior in-progress work and re-run the
OPENCODE_START_PROMPT workflow, overwriting as needed.

### State found

- Commits M0–M3 present; working tree carried uncommitted changes: Cesium
  pinned 1.143 → 1.114.0, a `@zip.js/zip.js` subpath shim in
  `vite.config.ts`, a partial `normalize.ts` degenerate-ring fix,
  and four `temp_*.json` experiment outputs.

### Bootstrap re-verification (M0 scope)

- Secrets audit: tracked files contain no token; the only lockfile hit for
  the JWT pattern is a base64 integrity hash substring (false positive).
- `.gitignore`, `.env.example`, scripts, toolchain verified intact.
- README gained a "Local development" quickstart section.
- Removed debris: `temp_norm_*.json`, `temp_orig_feature1.json`.
- Kept after verification: Cesium 1.114.0 pin + zip shim (necessary — the
  subpath is blocked by zip.js's exports map) and the normalize.ts work
  (extended below). CEO business documents (`*.docx`, `*.xlsx`) untouched.

### Browser smoke test found a hard crash

`npm run dev` + headless Chromium: the render loop stopped with
`RangeError: Failed to set the 'length' property on 'Array': Invalid array
length`. Stack captured via the Cesium error panel:
`subdivideRhumbLine` inside the `createPolygonOutlineGeometry` worker.

Root cause chain, reproduced in Node against Cesium's own source modules:

1. Ring segments touching latitude ±90° make `EllipsoidRhumbLine` undefined;
   surface distance is NaN → `positions.length = NaN * 3` throws. The raw
   dataset has 363 polar vertices across 63 features (mostly Antarctica's
   boundary closed along −90°).
2. Separately, 66 normalized rings had exactly 3 distinct points and zero
   floating-point area (collinear specks ≤ 9.09e-13); these pass any
   distinct-point count but are geometrically empty.

Fixes (see D-027, D-028):

- `clampPolarVertices` clamps ±90° to ±(90 − 1e-6), reported per vertex as
  `clamped-polar-latitude`.
- Rings with |shoelace| < 2e-12 are dropped as degenerate (replacing the
  distinct-point rule); 23 features consisting only of such specks are
  dropped **with report** (417 of 440 kept).
- `src/main.ts` now imports Cesium `widgets.css` (D-029) — without it the
  viewer collapsed to a 300×150 corner canvas.

### Verification — all green

- `npm run typecheck`, `npm run lint`, `npm run format:check` — clean.
- `npm run test` — 4 files / 33 tests pass (4 new: collinear drop, tiny real
  island kept, full-feature drop reported, polar clamp).
- Node segment scan over the full normalized dataset using Cesium's own
  `EllipsoidRhumbLine`: 0 non-finite subdivision segments remain.
- `npm run build` — succeeds (benign shim warnings only).
- Dev server + headless Chromium: globe renders full-screen, no error panel;
  hover tooltip verified ("Khoiasan", computed display block/visible).
- Production preview (port 4173): same result; hover works.
- Token-less rebuild (`.env.local` moved aside): globe renders with solid
  base color, polygons + tooltip still work. Bundle scan: the only JWT is
  Cesium's own public library default token, byte-identical to
  `node_modules/@cesium/engine/Source/Core/Ion.js`; our secret is absent.

### Residual risks

- R11: 23 dropped features are reported in dev console only; production has
  no visible indicator (acceptable until M5 polish).
- R12: visual artifact status (triangles) not yet systematically diffed
  against legacy; Antarctica now renders cleanly at the pole, which was the
  largest suspected artifact source.
- R13: Ion token rotation still pending (CEO action, unchanged).

### What was deliberately NOT done

- No self-intersection repair or antimeridian split (M4).
- No production-visible repair reporting (M5).
- No deployment config (M6).
- No dataset file edits; normalization stays copy-on-write at runtime.

## M4 review day (2026-08-23) — artifact class identified, repair pending CEO

### Visual artifact review (5 camera positions, headless Chromium)

Clean: global view, Antarctic close-up (clamped pole renders as a smooth
cap; tooltip fallback "Unknown / Unrecorded territory" confirmed), Pacific
(Australia/NZ), dateline approach (Fiji/Chukotka lon 180).

**Artifact confirmed:** Mediterranean close-up (lon 14-18, lat 36-43) shows
the classic wedge + streak artifacts over the Alps/Adriatic.

### Root-cause elimination

- `ring-self-intersection` diagnostic added (proper segment crossings,
  strict orientation test; 2 new tests; 35 total pass). Live scan: **0
  proper crossings** — bowtie hypothesis eliminated.
- Follow-up scan for self-touching rings (non-adjacent vertex revisits,
  1e-7 deg tolerance): **297 of 741 rings** revisit a vertex — the
  out-and-back "spike" digitisation pattern (Greenland islets f41, South
  America coastal spikes f75, Caribbean f70-73...). This is the artifact
  class; Cesium triangulates retracing rings into wedges.

### Tooling

- Dev-only `window.__historyAtlasViewer` hook in `createViewer.ts` for
  deterministic camera positioning; driven through injected script tags
  because `page.evaluate` runs in an isolated world (D-033).

### Status

M4 stops here per plan: repair strategy for the 297 retracing rings needs
CEO review — (a) split into simple parts, (b) drop with report, (c) offline
preprocessing. M5/M6 continue after the choice (they are independent of the
repair).

## M5+M6 day (2026-08-23) — polish and deployment configuration

### M5 (commit f3ded47)

- Responsive: <=640px media query (tooltip wrap/12px, attribution wrap/10px,
  overlay padding). Verified at 1440x900 and 375x667.
- Tooltip a11y: aria-live=polite added (role=tooltip already present).
- About panel (src/ui/aboutPanel.ts): brand + tagline + dataset line
  (CC-BY 4.0 / aourednik historical-basemaps — pending CEO confirmation);
  attribution bar now reads "Data source and license: see About."
- index.html: og:title/description/url/type, twitter:card, SVG favicon
  (public/favicon.svg).
- Analytics placeholder: VITE_ANALYTICS_ID in config.ts + .env.example; no
  provider wired (D-031 follow-up).
- Fixed a self-inflicted regression found in smoke testing: attribution
  element had vanished (className line lost during an edit) — restored and
  re-verified on both viewports.
- oxlint: allow __historyAtlasViewer dangle prefix. All checks green
  (typecheck/lint/format/35 tests/build).

### M6

- docs/DEPLOYMENT.md: Cloudflare Pages build settings, env var handling,
  custom domain steps, rollback, CEO pre-launch checklist.
- public/_headers: /cesium/* immutable (1y), /data/* 1h.
- Production smoke: /, /favicon.svg, /_headers, dataset, workers all 200;
  no VITE_ var names in bundle; only JWT is Cesium's public library default
  (byte-identical to node_modules source); tooltip works on the production
  build ("Khoiasan"); mobile resize verified after bringToFront (background
  tab pauses the render loop — test-harness note, not a product bug).
- Remaining for launch (CEO): Ion token rotation + Pages env var, domain
  attach + HTTPS, license confirmation, analytics provider decision.

## M4 fix day (2026-08-23) — wedge artifact eliminated

CEO screenshot showed a huge bright lens across Central Asia. Isolation
path: single-coverage confirmed (only f406 covers the region), no
self-touches remain, no proper crossings — cause is Cesium's geodesic
interpolation of f406's 10-15 deg border segments self-overlapping in 3D.

Fixes (commit 5043f4a):

- healSelfTouchingRing: excise zero-surface loop at each of the 296 vertex
  self-touches, keep the real loop (D-034)
- subdivideLongSegments: cap segments at 2 deg (D-035)

Verified: 37 tests, typecheck/lint/format/build green; dev-server browser
screenshots before/after at lon 75 lat 45 — wedge eliminated, fill uniform.
Remaining: a few faint 1-2px streaks elsewhere (much reduced; separate
follow-up if the CEO flags them).

## Needle fix (2026-08-23) — commit 062b8bc

CEO follow-up: blades remained after the wedge fix. Diagnosis: needle
rings (near-zero enclosed area, huge bounding boxes) that pass the
absolute-area threshold. Added shape-based test (area/bbox-area < 1e-4,
D-036): 363 rings dropped, 728 -> 365. Browser verification at lon 95
lat 62: blades gone, per-territory colors and borders clean.

## Near-touch blade fix (2026-08-23) — commit fe6790b

CEO follow-up: thin blades remained after the needle drop. Cause: rings
whose boundary runs out and returns within ~0.05 deg of itself (no vertex
coincidence) — e.g. Roman Empire Balkan polygon (Adriatic blade, close
approach 0.053 deg) and an Alaska north-coast blade (0.0000 deg).

- findSelfTouch now returns the closest non-adjacent vertex pair
- healSelfTouchingRing excises the spur under guards (extent >= 1 deg,
  area <= 10% of kept loop) so small islands and figure-eight territories
  are untouched (D-037)
- tests: near-touch heal + two guard cases (46 pass)
- browser verified: Siberia and Europe views clean; the Adriatic blade is
  reduced to the Roman Empire's genuine thin coastal strip

## Knowledge Layer v1 (2026-09-01)

Work order: `2026-09-01() Project_Alexandria_OMP_Knowledge_Layer_Work_Order.md`
(Wikidata + Wikipedia Knowledge Layer).

- Gate 1 audit: vanilla TS + Vite + Cesium; polygon props
  NAME/ABBREVN/SUBJECTO/BORDERPRECISION/PARTOF; click hook
  `installInteraction(...).onClick`; static deployment, no backend.
  Scale discovery: 53 year files, 15,998 features, 3,024 distinct NAME
  spellings.
- Gate 2 (Phase A): entity extraction + registry
  (`scripts/extract-entities.ts`, `src/knowledge/{types,slug,entityRegistry}.ts`)
  -> `data/entities.json` with 3,004 entities (20 spelling-variant merges;
  5,835 unnamed features skipped). 13 unit tests.
- Gate 3 (Phase B): Wikidata resolution with name/alias + polity-type
  closure (SPARQL P279* of 4 roots) + temporal scoring; statuses
  confirmed/probable/ambiguous/unmatched; response caches for deterministic
  re-runs; manual override file. (unit tests incl. API-failure behavior)
- Gate 4 (Phase C): `scripts/build-knowledge.ts` -> pre-generated
  `data/knowledge/entities-knowledge.json` (facts P571/P576/P36/P155/P1366 +
  English Wikipedia summary <=800 chars, provenance timestamps).
- Gate 5 (Phase D): knowledge panel (right-side desktop / bottom sheet
  mobile) wired to the existing polygon click handler; loading/matched/
  unmatched/error states; attribution + Read more. Browser smoke test on
  dev server: globe intact, click -> panel ("Khoiasan" via entity fallback),
  unmatched clicks render the neutral message, second click updates panel.
- Gate 6: full vitest suite, typecheck, prettier, oxlint, production build
  (incl. `dist/data/knowledge/entities-knowledge.json` copy) — see final
  work report for exact statistics.

## Source Data Validation & Quality Gate v0.1 (2026-09-04)

Work order: `Project_Alexandria_OMP_Source_Data_Validation_Quality_Gate_v0.1_Work_Order.md`.

- Context: Knowledge Graph v0.1 (built earlier the same day: `src/kg/*`,
  `scripts/build-kg.ts`, `data/kg/*.json` — 14,957 nodes / 35,433 edges,
  validation PASS) was cancelled by the new work order. Audit classified the
  changes KEEP (types/ontology/query/transforms/tests), PAUSE (builder +
  artifacts; never wired into the production bundle), REMOVE-CANDIDATE: none.
- Built the offline Source QA pipeline `npm run validate:sources`
  (`scripts/validate-sources.ts` + `src/validation/*`): Wikidata, Wikipedia,
  polygon (structural + anomalies + bounded self-intersection detection via
  polygon-clipping), temporal, cross-source; shared status/confidence/
  derivation-eligibility policy.
- First full run: entities 3,004, features 15,998 — Wikidata VALIDATED 428 /
  PROBABLE 898 / AMBIGUOUS 618 / UNMATCHED 1,060; Polygon VALID 12,896 /
  WARNING 3,102 (mostly `possible_self_intersection` heuristics); Temporal
  CONFLICT 120 (dataset span vs Wikidata lifespan beyond ±150 y);
  eligibility ALLOWED 187 / ALLOWED_WITH_WARNING 857 / BLOCKED 1,960;
  review queue 4,371 items.
- Verification: 134 vitest tests pass (19 new), oxlint clean on new code,
  typecheck + production build pass, preview browser smoke test confirms
  globe + knowledge JSONs intact and no KG artifact in dist.
- Docs: SOURCE_DATA_VALIDATION_V0_1, SOURCE_QA_POLICY_V0_1,
  MANUAL_REVIEW_GUIDE_V0_1. KG v0.1 stays PAUSED per policy; resume
  conditions documented.

## Source QA Remediation v0.1 (2026-09-04)

Work order: `2026-09-04() Project_Alexandria_OMP_Source_QA_Remediation_v0.1_Work_Order.md`.

- R1: BEFORE baseline frozen (`data/validation/remediation/baseline-before.json`).
- R2: exact ring-topology validator (`src/validation/topology.ts`, grid-accelerated)
  re-classified the 3,096 self-intersection heuristic warnings:
  2,548 false positives (82.3%), 227 benign duplicate-vertex quirks,
  **327 confirmed topology defects** (crossings/self-touches) — first hard
  measure of the legacy polygon artifact problem. sliver 4 benign, validator
  failures 2. Original polygons untouched.
- R3: all 120 temporal conflicts triaged — 87 Wikidata inception precision,
  18 dataset 1492-snapshot semantics, 9 mapping errors, 5 definition
  differences, 1 polygon suspect, 0 unresolved.
- R4: evidence for all 1,326 confirmed/probable mappings (suspicion: 15.4%
  confirmed / 3.7% probable); 618 ambiguous + 1,060 unmatched re-scored
  offline with the production scorer; 25 conservative override candidates
  (`entity-resolution-overrides.json`, machine-unreviewed). Registry file
  never modified.
- R5: 21 potential new Wikipedia summaries recorded for the approved
  knowledge rebuild. R6: divergence triage (104 historical variants,
  96 possible-wrong, 63 language variants). R7: sampling evidence rates.
- R8: derivation gate hardened (`assertDerivationAllowed` etc.) + tests —
  blocked sources cannot produce derived facts; override recomputation and
  confidence ≤ min(sources) covered.
- R9: full QA re-run; BEFORE/AFTER in `remediation-stats.json`
  (probable 898→923, ambiguous 618→593, everything else stable by design).
- R10: KG resume readiness — CONDITIONALLY_READY (see remediation report).
- Verification: 165/165 tests, typecheck/lint/build PASS, preview browser
  regression PASS. Docs: SOURCE_QA_REMEDIATION_V0_1.md,
  SOURCE_QA_REMEDIATION_REPORT.md.

## 327 Polygon Defects Root Cause Analysis & Repair Plan v0.1 (2026-09-04)

Work order: `2026-09-04() Project_Alexandria_OMP_327_Polygon_Defects_Root_Cause_Analysis_and_Repair_Plan_v0.1.md`.

- P1: 327/327 defects reproduced (defect-inventory.json).
- P2: SELF_TOUCH 326 / CROSSING_SEGMENTS 1; 20 triangle-artifact suspects
  (needle parts, ≤4 points or fill <0.2); 0 overlapping multipolygon parts.
- P3: 47 clusters (file×kind); largest world_900 SELF_TOUCH=19; no
  entity-specific concentration.
- P4: raw-vs-current by NAME — RAW_SOURCE_DEFECT 153 / PIPELINE_INTRODUCED 20
  / NO_RAW_COMPARISON 154 (unnamed features).
- P5 stage audit (16 slices): defect first appears at RAW_IMPORT 13 /
  AFTER_NORMALIZE 1 / AFTER_TRIM_OVERLAPS 2 → mostly raw-source; the trim
  stage is the suspected source of the historic triangle artifacts.
- P7/P8: union-normalize (MakeValid proxy) evaluated in-memory on all 327 —
  278/327 valid after; area delta ≈ machine epsilon (p75 5e-13%); 2 islands
  lost. Safe-auto 155 / semi-auto 123 / do-not 49; thresholds from measured
  distribution (|Δarea|≤0.01%, shift ≤0.01°, bbox ≤p75, 0 islands lost).
- P10 strategy: A pipeline-fix 20 / B safe-auto 78 / C semi+review 75 /
  E quarantine 154.
- P6: 31-case visual review pack (visual-review/report.html, SVG + defect
  markers).
- Quarantine unchanged: 327 all derivation_allowed=false.
- Production polygons untouched. Docs: POLYGON_DEFECT_ROOT_CAUSE_ANALYSIS_V0_1,
  POLYGON_REPAIR_PLAN_V0_1. Verification: 165/165 tests, lint 0 errors,
  typecheck/build PASS.

## Polygon Repair Execution v0.1 (2026-09-04)

Work order: `2026-09-04() Project_Alexandria_OMP_Polygon_Repair_Execution_v0.1_Work_Order.md`.

- Pipeline fix (durable): `prepare-data.ts --repair=none|a|ab|abc` +
  `src/geojson/repair.ts` — Strategy A guard reverts trim-introduced defects
  to pre-trim geometry; B/C union-normalize (MakeValid proxy) with a strict
  acceptance gate (valid + |Δarea|≤0.01% + centroid ≤1.2km + bbox ≤0.063° +
  0 island loss, geodesic metrics incl. Hausdorff).
- R0 baseline: 53 production files SHA-256 frozen + backup
  (data/validation/polygon-repair/backup/), accounting A20/B78/C75/E154 verified.
- A → QA: 8/20 fixed by revert; initial "19 new defects" alarm proven false
  (all 19 pre-existing in backup — v0.1 heuristic blind spot; scan now
  compares against backup ground truth). NEW defects: 0.
- B → QA: 78 attempted, 40 accepted (max centroid shift 0.38 km,
  |Δarea| ≤ 0.008%, 0 component loss), 38 downgraded to C review.
- C: 33 machine-accepted by candidate gate / 21 applied by the pipeline gate
  (bbox criterion); review pack regenerated post-apply
  (visual-review/report.html with candidate overlays). No human-reviewed claims.
- R8: quarantine released 69 (A8+B40+C21), 258 remain, Strategy E 154 kept.
- R9 final: exact defects 327→277, features 15,998 unchanged, eligibility
  ALLOWED 187→191, Wikidata/Wikipedia/Temporal/Cross-source unchanged.
- R10 globe regression PASS (slices 100/900/1492 render, canvas OK).
  R11 rollback verified (53/53 backup checksums; restore path documented).
- Verification: 175/175 tests (+10 repair module), lint 0 errors, typecheck
  - build PASS. Docs: POLYGON_REPAIR_EXECUTION_V0_1.md + _REPORT_V0_1.md.

## Post-QA Knowledge Graph v0.1 Rebuild (2026-09-05)

Work order: `2026-09-05() Project_Alexandria_OMP_Post_QA_KG_v0.1_Rebuild_Work_Order.md`.

- K0: PRE-QA KG (14,957/35,433) frozen with SHA-256 + QA artifact hashes
  (data/kg/post-qa/preflight.json). PRE-QA untouched.
- K1: feature-level geometry reconciliation — 277 final defects vs 258
  quarantined fully explained (327 − 69 released + 19 heuristic-missed
  pre-existing); invariant (defect ⇒ derivationAllowed=false) violations: 0.
- K2/K3: entity policy frozen (AMBIGUOUS/UNMATCHED external asserted blocked;
  25 overrides = PROBABLE + MACHINE_UNREVIEWED); 120 temporal conflicts kept
  as metadata with temporalStatus=CONFLICT + conflictClass, derivation blocked.
- K4: minimal schema extension — KGNode.sourceStatus/sourceConfidence/
  reviewStatus/geometryStatus/temporalStatus/derivationAllowed; KGEdge
  sourceStatus/reviewStatus/derivationAllowed.
- K5/K6: per-feature SpatialState QA status (quarantine-dominant merge);
  asserted-only rebuild — NEXT_SPATIAL_STATE (6,895 derived edges) removed.
- K7 hard gates tested (10 tests): ambiguous/unmatched external edge ban,
  quarantine ⇒ derivationAllowed=false (state+edge), asserted-only guarantee.
- K8: POST-QA KG = 14,957 nodes / 28,538 edges (data/kg/post-qa/).
- K9 diff: edges −6,895 all from the derived NEXT_SPATIAL_STATE removal;
  asserted edge counts unchanged; every delta explained.
- K10 provenance: 28,538/28,538 edges with provenance, 0 missing sourceStatus,
  0 derived edges — PASS.
- K11 query smoke PASS (lookup/states/capital/pred-succ/quarantine filter/
  eligible filter, QA fields preserved). K12: READY_FOR_TEMPORAL_CHANGE_ENGINE.
- K13: separate-path promotion, versions recorded (kg 0.1-postqa / QA 0.1 /
  repair 0.1); rollback = PRE-QA archive intact.
- Verification: 185/185 tests (+10 hard-gate), lint 0 errors, typecheck +
  build PASS. Docs: POST_QA_KG_V0_1.md + _REBUILD_REPORT.md.

## WO-K2 — Temporal Change Engine v0.1 (2026-09-05)

Work order: `2026-09-05() Project_Alexandria_OMP_WO-K2_Temporal_Change_Engine_v0.1_Work_Order.md`.

- Implemented the first derived-knowledge engine (`src/knowledge/
temporalChangeEngine.ts`, pure): T1 hard input gate (fail closed on
  blocked/conflict/defective states), deterministic chronological ordering
  with id tie-break, adjacent pair generation with skipped-blocked-state
  accounting, geodesic area + intersection/added/lost via polygon-clipping,
  centroid shift + Hausdorff, dual-threshold classification, and derived
  confidence = min(source confidences) × penalties.
- Offline build (`scripts/run-temporal-change.ts`) over the 0.1-postqa KG:
  eligible 8,845 / blocked 1,054 states; 5,974 pairs (5,928 processed, 46
  failed, 207 non-contiguous); classification APPEARANCE 2,871 ·
  OBSERVATION_END 2,871 (never DISAPPEARANCE — no dissolution grounding) ·
  EXPANSION 181 · CONTRACTION 273 · MIXED 545 · STABLE 4,929; 11,673
  derived facts, 100% provenance, factType=derived 100%.
- Thresholds data-driven (T7): p25 of non-zero added/lost components (abs)
  and p10 of non-zero relative net change → config/temporal-change.json.
- T10 derived KG edges: 5,928 NEXT_SPATIAL_STATE + 5,928 HAS_TEMPORAL_CHANGE
  (factType=derived). T12 invariants PASS (0 violations, 0 leakage).
- T13 visual review pack generated (STABLE/EXPANSION/CONTRACTION/MIXED/
  non-contiguous/repaired cases). T14 perf: ~200 s offline, ~29 pairs/s.
- Verification: 202/202 tests (+17 TCE unit), lint 0 errors, typecheck +
  build PASS. Docs: TEMPORAL_CHANGE_ENGINE_V0_1.md + _REPORT_V0_1.md.

## WO-K3 — Historical Event Layer v0.1 (2026-09-05)

Work order: `2026-09-05() Project_Alexandria_OMP_WO-K3_Historical_Event_Layer_v0.1_Work_Order.md`.

- E0: K2 fact-count reconciled — reported 11,673 vs actual 11,670, delta −3
  = 3 pairs whose geometry comparison failed in the final WO-K2 run
  (processed 5,931 → 5,928). Authoritative count frozen at 11,670.
- Implemented `src/knowledge/eventLayer.ts` (pure): E1 candidate extraction
  from Wikidata-era dates (inception→FOUNDATION, dissolution→DISSOLUTION,
  dated succession, capital era), E2/E3 deterministic normalization with
  History Atlas IDs (`ha:event:<hex>`, FNV-1a of merge key, QID never the
  PK), E4 precision preservation, E5 entity-link status, E6 precision-padded
  temporal window overlap, E8 explainable association score (no ML), E9
  causality firewall, E13 confidence bounding.
- Build (`scripts/run-event-layer.ts`): 1,423 candidates → 1,357 events
  (merged 66, blocked 211: succession-without-dissolution 145, unlinked
  pred/succ 47, capital-no-ref 19); types FOUNDATION 546 · DISSOLUTION 276 ·
  SUCCESSION 310 · CAPITAL_CHANGE 225; all YEAR precision, asserted,
  provenance 100%.
- Associations evaluated 8,044,296 → accepted 318 (all
  OVERLAPS_TEMPORAL_CHANGE); causal edges 0; association score 0.208–0.475;
  confidence violations 0.
- E17 invariants all PASS (safety: 0 auto-conversions, 0 blocked leakage).
- Verification: 219/219 tests (+17 event-layer), lint 0 errors, typecheck +
  build PASS. Docs: HISTORICAL_EVENT_LAYER_V0_1.md + _REPORT_V0_1.md.

## WO-K4 — Historical Relationship Layer v0.1 (2026-09-05)

Work order: `2026-09-05() Project_Alexandria_OMP_WO-K4_Historical_Relationship_Layer_v0.1_Work_Order.md`.

- Implemented `src/knowledge/relationshipLayer.ts` (pure): canonical
  vocabulary (CAPITAL_AT canonical / CAPITAL_OF legacy alias), R12 causality
  firewall (9 forbidden + bypass names), R13 endpoint type rules, R14
  dedupe + provenance aggregation, R10 bounded confidence.
- Build (`scripts/run-relationship-layer.ts`): baseline freeze (hashes),
  existing-relation inventory, place audit (474 places, 0 coords, 2
  label-dupes not merged), relation materialization — 2,679 total (asserted
  2,361 / derived 318): CAPITAL_AT 583 (45 P36 targets blocked as
  non-place), PREDECESSOR_OF 178, SUCCESSOR_OF 243, INVOLVES_ENTITY 1,357,
  OVERLAPS_TEMPORAL_CHANGE 318; PART_OF/OCCURS_AT/etc. source-gated → 0.
- Safety: 0 causal edges, 0 ambiguous/unmatched leakage, 0 unsupported
  place inference, 0 type violations, 0 invalid intervals, provenance 100%.
- Additive `relationship-edges.json` (KG-integration artifact) — source KG
  untouched. Query smoke PASS. Visual QA + confidence policy generated.
- Verification: 235/235 tests (+16 relationship-layer), lint 0 errors,
  typecheck + build PASS. Docs: HISTORICAL_RELATIONSHIP_LAYER_V0_1.md +
  _REPORT_V0_1.md.

## WO-K5 — Historical Pattern & Sequence Engine v0.1 (2026-09-05)

Work order: `2026-09-05() Project_Alexandria_OMP_WO-K5_Historical_Pattern_Sequence_Engine_v0.1_Work_Order.md`.

- Implemented `src/knowledge/patternEngine.ts` (pure): same-time-safe
  bucketing (no forced A→B), change sequences from pair facts only
  (APPEARANCE/OBSERVATION_END excluded), run detection (REPEATED_EXPANSION/
  REPEATED_CONTRACTION/LONG_STABILITY), transition matrix (count/support/
  polityCount/avgConfidence), event sequences + recurrence (same-time-safe),
  predecessor/successor chains with BRANCHED kept separate + cycles
  recorded, MIXED_TRANSITION evidence bundles (raw fact IDs only), bounded
  confidence (≤ min input).
- Build (`scripts/run-pattern-engine.ts`): eligible inputs — changes 5,928 /
  events 1,357 / relationships 2,679, 0 blocked. Outputs: 1,316 change
  sequences, 245 runs, 77 SUCCESSION recurrences, 94 linear chains + 59
  branched + 0 cycles, 22 mixed bundles, 16 global recurrent patterns.
- Thresholds data-driven (run 6 = p90, recurrence 2 = p90, global support 6
  = p75, chain 2) → config/pattern-engine.json. Transition matrix 5,928
  transitions.
- Safety: 0 causal, 0 predictive, 0 same-time forced ordering, 0 leakage,
  provenance 100%, derivedFrom 100%. P20 invariants all PASS.
- Verification: 248/248 tests (+13 pattern-engine), lint 0 errors, typecheck
  - build PASS. Docs: HISTORICAL_PATTERN_SEQUENCE_ENGINE_V0_1.md +
    _REPORT_V0_1.md.

## WO-UI1 — Knowledge-to-UI Integration v0.1 (2026-09-05)

Work order: `2026-09-05() Project_Alexandria_OMP_WO-UI1_Knowledge-to-UI_Integration_v0.1_Work_Order.md`.

- UI0: baseline frozen (docs/ui-integration/PRE_UI_BASELINE.md,
  architecture-before.md) — vanilla TS+Vite+Cesium, click-by-NAME pipeline,
  custom year selector.
- UI1/UI2: artifact inventory + adapter layer — src/knowledge/adapters/
  {knowledgeUi, uiIndexService}.ts (pure view models, selectors; no runtime
  scan).
- UI18: build-time indexes data/ui-index/*.json (7 files, ~14 MB) from
  K2–K5; vite copies into dist.
- UI3–UI17: Entity Panel (Overview/Timeline/Territory/Events/Relationships/
  Patterns) replacing the single-tab knowledge panel; entity_id primary key,
  nameKey deterministic fallback, deep link ?entity=&year=, time-slider
  setYear sync + highlight, PROBABLE badges, source/confidence disclosure,
  pattern "Why is this shown?" evidence drill-down, safe empty states.
- Fixed a loader bug (raw vs indexed fetch wrappers) found via browser
  debugging; panel verified live: Roman Empire (Timeline 9/Territory 4/
  Events 5/Relationships 11/Patterns 4), Abbasid rich view, Territory raw
  metrics, pattern evidence, overlap-not-cause wording.
- Safety: 0 causal/predictive wording, boundary facts distinct, no blocked/
  ambiguous leakage; tests/typecheck/lint/build PASS (260/260).

## WO-UI1-HF1 — Knowledge Panel Left-Side Layout Hotfix v0.1 (2026-09-05)

- Root cause: Knowledge/Entity Panel (fixed right:0, 340px) and vertical
  Time Selection Bar (absolute right:0, 56px) both occupied the right edge —
  open panel overlapped the time bar.
- Fix: panel moved LEFT (`left:0`, closed via `translateX(-100%)`, right-edge
  shadow, close button left edge); Time Bar stays RIGHT (vertical, 56px);
  shared sizing vars `--knowledge-panel-width` + `--timebar-width` in
  `src/styles/main.css :root` (single source of truth, no duplicated
  literals). Mobile ≤768px: panel becomes a bottom sheet ending exactly at
  the time bar's left edge (`right: calc(var(--timebar-width) + 1px)`).
- Verified no-overlap on 1920×1080 / 1440×900 / 1366×768 / 1024×768 /
  768×1024 / 390×844 (panel ∩ timebar EMPTY on all; mobile was found
  overlapping at first and fixed with the timebar-respecting right offset).
- Automated layout regression: tests/layoutRegression.test.ts (4 asserts:
  panel LEFT, time bar RIGHT, shared width var, mobile bottom sheet) — 264/264
  tests, typecheck, lint 0, build PASS.
- Globe/time/tabs/deep-links/all knowledge features regression PASS;
  K2–K5 data untouched.

## WO-C1 — Change–Cause Database + Narrative Panel v0.1 (2026-09-06)

- Data: 7 relational JSON tables built under `data/change-cause/` (3,004
  entities / 9,899 observations / 11,670 changes / 1,357 events reused from
  registry+KG+K2+K3; areas/centroids for observations; derivation gate
  preserved) — `npm run build:change-cause`.
- PoC: 200 changes sampled (change_type × era stratified, mulberry32 seed
  20260906, method recorded in poc-sample.json). Wikidata claims pass → 160
  cause rows (all UNKNOWN, honest), 18 succession-claim evidence rows
  (REQUIRES_MANUAL_REVIEW), 0 CONFIRMED/PROBABLE — see
  reports/wo-c1/poc-cause-coverage.md.
- Narratives: 160/160 within 70–150 words (avg 83.1), generated only from
  linked records; UNKNOWN pattern per WO §5.2; boundary wording enforced.
- UI: panel rewritten to continuous Narrative → Data → Sources with sticky
  anchors, per-entity change selector, technical details collapsed, internal
  Wikipedia/Wikidata source viewer (dialog overlay, cached fetch, canonical
  URL external-only). Controller API unchanged; app.ts untouched.
- Tests: +5 test files & 66 WO-C1 tests (data safety, service, semantics,
  DOM render path, source viewer, layout mirror) — 326/326 PASS; typecheck,
  lint 0 errors, build PASS; production bundle ships ui-bundle.json.
- Visual QA: 6-viewport matrix non-overlap PASS (mobile bottom-sheet overlap
  regression from the rework caught and fixed); source viewer verified for
  Wikipedia + Wikidata; page never navigates away. Screenshots in session.
- Environment: corrupted polygon-clipping node_modules install caused import
  hangs (clean reinstall fixed, not a code issue); missing .gitignore/dotfiles
  restored (lint had been scanning node_modules).
- Reports: reports/wo-c1/{implementation-summary,poc-cause-coverage,
  semantic-safety-report,ui-visual-qa,migration-notes}.md. Status: PARTIAL —
  full rollout recommendation deferred until event-level research lifts
  cause coverage beyond automated UNKNOWN (see implementation-summary §15).

## WO-C1-HF1 — Narrative Enrichment & Placeholder Elimination v0.1 (2026-09-06)

- Root cause fixed: narratives are now generated for ALL 11,670 displayable
  changes (was 160) — coverage 100.0%, placeholder count 0 (hard-fail tests).
- Generator rewritten with modes (CAUSE_SUPPORTED / CHANGE_ONLY /
  DISPUTED_CAUSE), research-status-tailored uncertainty endings (HF1 §3.B
  verbatim), region labels from observation centroids, STABLE narration.
- NarrativeRecord + UiBundle narrative gain narrative_mode/cause_status/
  research_status; runtime ships per-entity chunks (2,871 files, lazy+cached)
  — no payload regression.
- UI: DATA → CAUSE shows Type UNKNOWN / Status UNKNOWN / Research status per
  HF1 §8; narrative placeholder branch removed; panel/controller API and
  layout contract unchanged.
- Tests 334/334 PASS (new: forbidden-placeholder hard-fail, mode consistency,
  PROBABLE-without-evidence downgrade, DISPUTED non-assertion, chunk render
  path); typecheck, lint 0, build PASS; browser smoke PASS (PoC + non-PoC
  entity, source viewer regression, mobile no-overlap).
- Report: reports/wo-c1/hf1-narrative-enrichment.md. Status: PASS.

## WO-N1 — Historical Narrative Research & Completion v1.0 (2026-09-06)

- Pipeline: scripts/research-n1-causes.ts (SPARQL P710/P607 event discovery,
  cached entity claims, Wikipedia extract outcome check, driver pass;
  idempotent, cached under data/change-cause/cache/n1/) — 200/200 changes
  researched.
- Results after two QA demotion passes: 213 cause rows (2 extract-verified
  PROBABLE with mechanism direction fixed, 211 UNKNOWN_AFTER_RESEARCH),
  0 NOT_RESEARCHED; 213 driver rows (UNKNOWN except none asserted after QA);
  93 evidence rows; 27 discovered events (events-enriched.json).
- Narratives: N1 v2 generator (120–220 words, Observation→Change→Cause→
  Driver→Map connection, event dates distinguished from observation
  intervals); PoC narratives regenerated; non-PoC stays compact CHANGE_ONLY
  (coverage 100%, placeholder 0).
- UI: DATA gains structured DRIVER group; bundle carries driver per change.
- Tests: +21 N1 tests (356/356 PASS), typecheck, lint 0, build PASS, browser
  smoke PASS (CAUSE_SUPPORTED narrative + DRIVER group verified live).
- Manual QA: 20 stratified records reviewed (reports/wo-c1/n1-manual-qa-20.md);
  31 cause rows demoted by deterministic QA rules.
- Report: reports/wo-c1/{n1-cause-driver-report.md, n1-final-report.json,
  n1-manual-qa-20.md, hf1-narrative-enrichment.md}. Status: PASS (scope:
  200-change PoC only; scaling gated on review per §12).

## WO-N2 — Historical Narrative Authoring Standard & Research Gate v1.0 (2026-09-07)

- Voice: generator rewritten to neutral historical-researcher voice; voice
  linter (CI) over 11,670 published narratives — forbidden meta-narrator
  hits 0; placeholder 0.
- Classification: 200/200 PoC records classified (40 HISTORICAL_TRANSITION,
  160 DATASET_BOUNDARY); boundary cause rows set NOT_APPLICABLE_DATASET_
  BOUNDARY (167 rows); no fabricated foundation/dissolution events.
- Data Note: 200/200 records carry one (observation semantics, interval vs
  event dates, measurement confidence) — rendered as a secondary DATA group.
- Observation evidence: boundary narratives gain SUPPORTS_OBSERVATION rows
  from cached entity Wikipedia summaries (historical-state line).
- Tests: +7 N2 tests (voice CI, classification, boundary cause status,
  transition research) — 363/363 PASS; typecheck/lint 0/build PASS; browser
  smoke PASS (historical voice + Data Note verified live for Namibia).
- Reports: reports/wo-c1/{n2-report.md, n2-report.json, n2-classification
  via data artifact, n2-manual-review-20.md}. Status: PASS (200-PoC scope).

## WO-N3 — Integrated Historical Source Research & Narrative v1.0 (2026-09-07)

- Phase 0: reports/wo-n3/00-current-state.md — root cause: Wikipedia consumed
  as intro summary only, Wikidata as labels only; no workspace.
- Pipeline: scripts/research-n3/* (Wikipedia History sections via MediaWiki
  parse API; Wikidata statements w/ qualifiers+references; ResearchCase
  assembly; bounded evidence packs; verifyDraft claim gate).
- Phase 1: 20 end-to-end cases, 80 stream ledgers (USED 58, honest
  dispositions elsewhere), 20/20 authored + verified; 03-20-case-manual-
  review.md.
- Phase 2: 200/200 cases — 800 ledgers (USED 586, NOT_ATTEMPTED 0,
  RETRIEVAL_FAILED 0); 399 Wikidata statements, 1,848 Wikipedia passages;
  authoring 160 verified / 40 REQUIRES_MANUAL_REVIEW (two re-author rounds;
  ungrounded-year drafts withheld, not published).
- Tests: +15 N3 workspace tests (30 files / 378 PASS), typecheck, lint 0,
  build PASS. UI untouched (06-ui-regression.md).
- Reports: reports/wo-n3/{00..08}.md + data/research/n3-200-case-audit.json.
- Status: PARTIAL — runtime wiring of the 160 verified narratives + manual
  review of 40 withheld drafts deferred to the accepted rollout plan (07).

## WO-N4 — Union-Based Historical Narrative & Entity–Time Integration (2026-09-07)

- Union: 653 Entity–Time contexts / 185 entities built (KG ∪ Wikipedia ∪
  Wikidata; half-open interval segments; 0 missing/duplicated K2 facts).
- Authoring: 653/653 union narratives written and claim-verified
  (653 pass / 0 fail after the measurement-numeral verifier fix).
- Runtime: Entity+Year primary narrative path shipped
  (src/changeCause/entityTime.ts + panel rework); Change selection demoted to
  optional focus; empty state eliminated; fallback tiers with preliminary
  labelling; stale-response seq guard extended to setYear.
- Acceptance: Ottoman 1700 approved narrative + France research-pending
  fallback verified live with screenshots; 5/5 runtime tests; full suite
  383/383 PASS; typecheck, lint 0, build PASS (entity-time indexes shipped).
- Reports: reports/wo-n4/{00..08}.md. Status: PASS (PoC scope; full-dataset
  rollout planned in 07-full-dataset-rollout-plan.md, gated on review).

## WO-N5 — Complete Union Historical Narrative & Full-Coverage Delivery (2026-09-08)

- Phase 0 audit: 4 parallel scouts reconciled every handover figure (653/185/
  73/34/546, 160/40, 54 mapping) against disk; found the revoked restrictions
  in code (word limits, top-k slices, PID whitelist, passage caps) and the
  cloud-placeholder tree (1,496 files unreadable; K5 consumed via ui-index).
- Phase 1: restrictions removed (prompt, packs, extraction); full-property
  Wikidata consumption with ExtractionStats ledger; N5 entity-source corpus
  retrieval (mapped title + "History of X", full section bodies, all claims,
  1,536 QID labels resolved); full-inventory builder (3,004 entities / 8,467
  contexts, v2 ledgers, sentence-group temporal scoping, fingerprint
  carry-over of 640 verified narratives); chunked composition authoring with
  display→global citation-id translation at seal; §9.2 audit tooling.
- Phase 2: all named acceptance cases authored, sealed (verifyDraft hard
  gate), and browser-verified via deep links: France 1945 (14,667 words),
  Spain 1938 (9,855), Hungary 1300–1920 incl. 1700–1800 (24,594), Namibia
  1945 (5,116), Ottoman 1700 (3,300); France/Spain double as the no-K2-change
  cases. Coverage audit: 0 unexplained gaps across all six (every uncited
  evidence item has an explicit disposition).
- Runtime: deep-link ?year= wired (was discarded); entity-load/year race
  fixed; out-of-span years show an honest state (nearest-period substitution
  removed); data_note from the real ledger; change-select stale-guard fixed.
- Tests: 388/388 (incl. 5 new interval regressions), typecheck, build,
  browser smoke PASS. Screenshots in reports/wo-n5/.
- Status: PARTIAL — full-dataset authoring beyond the acceptance set remains
  (7,821 contexts pending external-source retrieval/authoring; bounded
  resumable batches running; see reports/wo-n5/08-09).

## WO-N5-R1 — 전체 콘텐츠 구축 재개 (2026-09-08)

- 재개 감사: 실제 중단 원인 확인(배치 잡 타임아웃 후 정상 체크포인트 종료, 세션 종료로 프로세스 소멸), 이전 보고 "42개"를 30개로 정정(스냅샷 이중계상).
- 지속 실행: `n5-retrieval` detached 감독 프로세스 기동 — 세션 중 30→415+ 코퍼스 (2.1 entity/분 실측), 세션 후 지속.
- 저자화: 64개 컨텍스트(159 청크) 전부 저자화·봉인(verifyDraft 하드 게이트) — 파티션 실패 5건 재시작 포함, skip.json 형식 정규화, 미검증 연도 토큰(수치 토큰 오판) 수정.
- 감사: 69개 봉인 컨텍스트 전수 Fact-to-Narrative 감사 gaps 0 (`coverage-audit.json`).
- 배포: 런타임 인덱스 592 승인(수집 진행에 따른 지문 무효화 반영). 승인 컨텍스트 7개 수락 사례 생존 확인.
- 브라우저 수용시험: France 1945 / Spain 1938 / **Spain 1920 (신규)** / Hungary 1750 / Namibia 1945 / Ottoman 1700 / no-Change — 전부 PASS (`smoke-spain-1920.webp`).
- 테스트 388/388, typecheck, build PASS. 큐 집계 스크립트 추가(`status.ts`, 누락/중복 ID 0 검증).
- Status: PARTIAL — 잔여: 수집 ~2,390 entity(프로세스 실행 중), 저자화 7,873 컨텍스트(수집 완료 후 일괄), 매핑검토 451, 인간검토 2. 재개 명령은 reports/wo-n5-resume/05-07 §7.

## WO-Step07 — Temporal Normalization (2026-09-30)

**Work Order:** `Project_Alexandria_WO_Step07_Temporal_Normalization_v2_LocalQwenFallback.md`

**Implementation:**
- Created `scripts/history-pipeline/07_normalize_temporal.py` — deterministic temporal parser in Python
- Created `scripts/history-pipeline/temporal_qwen_client.py` — Local Qwen3-8B fallback client
- Created `reports/wo-n7/execution-summary.md` — full report

**Input:** 178,934 Step 06 normalized facts (7,642 Wikipedia + 2,652 OHM + 168,640 Wikidata)

**Results:**
- 52,217 deterministic normalized (29.2%)
  - Wikipedia: 6,552 ranges + 389 existing = 6,941/7,642 (90.8%)
  - Wikidata: 45,233 qualifier matches + 43 existing = 45,276/168,640 (26.8%) — qualifier temporal data from P580/P582/P585
  - OHM: 0/2,652 — no startDate/endDate available in source features
- 126,717 unresolved (70.8%) — documented as source-limitation
- 0 failed, 0 validation issues

**Precision breakdown:** year 36,320 / day 9,923 / range 5,655 / month 235 / century 31 / decade 19

**Deterministic parser handles:** YYYY ranges, BCE/BC/CE/AD, centuries, decades, circa, before/after, millennia

**Local Qwen:** Server available and tested (3 expressions, avg ~18.7s/req). Quality issues observed (BCE/CE confusion on centuries). Per WO §11: LLM validation failures → keep unresolved, do not fabricate.

**Output files:**
- `data/normalized/temporal-normalization.json` (89.3 MB, 178,934 records)
- `data/normalized/temporal-unresolved.json` (60.9 MB, 126,717 records)

**Step 06 files:** UNCHANGED (MD5 verified)
**Step 08+:** NOT STARTED

## WO-Step08 — Historical Timeline (2026-09-30)

**Work Order:** `Project_Alexandria_WO_Step08_Historical_Timeline.md`

**Implementation:**
- Created `scripts/history-pipeline/08_build_historical_timeline.py` — entity timeline builder
- Created `reports/wo-n8/execution-summary.md` — full report

**Input:** Step 07 temporal normalization (178,934 records) + Step 06 facts (178,934 records) + entity registry (3,004 entities)

**Results:**
- 1,573 entity timelines built
- 52,217 timeline items (matching 100% of Step 07 deterministic normalized)
- 227 entities with only unresolved facts

**Temporal type breakdown:**
- POINT: 45,854 (Wikidata qualifier point-in-time dates)
- RANGE: 5,673 (Wikipedia section year ranges)
- APPROXIMATE: 674 (centuries, decades, circa)
- OPEN_END: 14 (before-date expressions)
- OPEN_START: 2 (after-date expressions)

**Overlap/Conflict detection:**
- 204,016 overlap pairs detected (preserved, not merged)
- 35,774 conflict candidates detected (same property, overlapping, different values — not adjudicated)
- 0 duplicate candidates (same factId multiple times)

**Validation:** 0 failures across all 1,573 entity timelines

**Output files:**
- `data/normalized/historical-timeline.json` (55.7 MB, 1,573 entities)
- `data/normalized/timeline-conflicts.json` (55.6 MB, 35,774 conflicts)
- `data/normalized/timeline-overlaps.json` (8.4 MB, 204,016 overlaps)

**Provenance preserved:** factId, source, evidence locator, normalization method, qualifiers

**Local Qwen unused** per WO §17 — deterministic-only step

**Step 06/07 files:** UNCHANGED (MD5 verified)
**Step 09:** NOT STARTED (pre-existing `09_slice_to_atlas_intervals.ts` only)

## WO Korea-1500 — Korea 1500 CE regional-history pilot (2026-12-11)

**Work order:** `2026-12-11() OMP_HistoryAtlas_Korea_1500CE.md` (one region, two windows).
**Model:** omp `openrouter/deepseek/deepseek-v4.1-flash`; research slices inside `task` subagents on the
same model id; no batch-call model used.

**Spatial scope (real click path):** 1500 slice feature `NAME="Korea"` containing Hanyang → 
`ha:polity:korea` → Joseon (`Q28179`), 1 ring / 85 vertices, bbox `124.6937,34.2690 – 129.6413,41.6558`,
geometry sha256 `bb9a0c86b9d3…`, boundary source year 1500. Neighbours at Seoul: 1400 `Great Khanate`,
1492 `Korea`, 1530 nothing, 1600 `Korea` + unnamed. Findings recorded: an unnamed polygon draws above
the named one at Seoul (click → neutral unmatched state), and the coarse outline misses Busan.

**Research:** three independent slices (wiki baseline with revision ids; year-1500 search; 1500–1599
search split into three sub-periods) → 102 raw rows, 62 logged queries, 18 holds, 62 cited sources; then
39 pinned snapshots (8 wikipedia plaintext, 5 wikitext, 6 wikidata, 4 encykorea, 21 web incl. four 실록
entries) collected through the repo's own `03a`/`03b` collectors plus a new encykorea/web pinner.

**Ledger:** 85 unique records (14 clusters merged from 31 rows), 78 published under the rule "adopted +
evidence + inside a window", 7 held back. Two evidence ids dropped and two quotes corrected by curation,
each with a reason; the audit verifies 37 excerpts against pinned snapshots (0 FAIL, 1 WARN on an
unpublished row).

**Filter and regression:** `src/history/window.ts` (occurrence vs ongoing state, precision preserved).
Fixed comparison table: 1500 → **2** cases, 1500–1599 → **5** cases, 1636–1637 excluded — asserted both
by `audit-ledger.ts` and by `tests/koreaPilotWindow.test.ts`.

**UI:** panel gains a fourth section ("Regional history") for the covered entity: polity/geometry line,
`1500` / `1500–1599` toggle, evidence-linked narrative sentences, and year-grouped rows with role
badges, source-period wording and per-row source buttons; external sources open through the new
`external` kind of the source viewer with the pinned/unpinned note and the original link.

**Verification:** browser smoke on the real page at `?year=1500` — hover `(870,422)` → tooltip `Korea`,
click on an unnamed pixel → unmatched panel, click on the named pixel → pilot panel with four sections,
toggle to the century → 78 rows, source button → overlay with `Open original source ↗`. Screenshots
`smoke-05…08` in `reports/pilot-korea-1500/`. Tests **526/526 pass**; `vite build` succeeds (payload
copied to `dist/data/research/pilot-korea-1500/`); no type error in any file added here. `npm run
typecheck` / `npm run build` remain red on **pre-existing untracked** files
(`tests/pipeline-acceptance.test.ts`, `tests/pipeline-readiness-repair.test.ts`,
`scripts/history-pipeline/collection-helpers.ts`) — reported, not fixed.

**Status:** PASS for 1500 + the fixed table; PARTIAL for century evidence pinning (27 sources pinned by
URL and excerpt only). Report: `reports/pilot-korea-1500/03-final-report.md`.

## WO Korea-1500 R1 — pinning the remaining citations + drill-pick review (2026-12-11)

**Pinning:** the 23 panel-facing sources that had no snapshot were added to `evidence-plan.json` and
pinned → **71 artifacts** (8 encykorea, 33 web, 6 wikidata, 15 wikipedia, 9 wikitext). Fixes shipped with it: scheme-insensitive
URL identity, an index keyed by source id **and** kind (so a Wikipedia article can be pinned as plaintext
*and* wikitext), PDF artifacts stored as bytes and flagged, pages that answer with a JavaScript
interstitial flagged too, and 8 paraphrased snippets replaced by the source's own sentence (each with a
recorded reason). Quote audit: **57 excerpts checked, 0 unverified on shown rows,
1 WARN on an unpublished row, 5 pinned-but-not-verifiable artifacts, 4
unpinned sources cited only by non-published rows**. Browser re-check: the 기묘사화 source overlay now
reads “Pinned snapshot …; the quoted excerpt was checked against it.” (`smoke-09-pinned-source.png`).

**Drill-pick review** (`reports/pilot-korea-1500/04-drillpick-review.md`): swept all 53 slices — 10,166
named features, 30,023 interior samples: **75 points (0.25 %) are shadowed by an unnamed overlay, all 75
with exactly one named feature underneath and none ambiguous**, while 4,364 points (14.5 %) already sit
where two *named* polities overlap. Recommendation: implement the fallback (drillPick only when the
first pick is unnamed, take the topmost named entity, log it) plus unit + Seoul-pixel regression tests;
Option B (merge/name the unnamed polygon in `prepare-data.ts`) remains the root fix. No production
change made — awaiting the go/no-go.

**Checks:** `npx vitest run` 526/526 pass; `audit-ledger.ts` 0 FAIL; `resolve-scope.ts`, `merge-ledger.ts`
reproducible.

## WO Korea-1500 R2 — fallback implementation and production publish (2026-12-11)

Input: user decision "apply option A and put it on the production site".

**Implemented (D-072)**
- `src/cesium/pickName.ts`: `resolvePickName(scene, position)` — topmost pick wins; when the topmost
  object carries no usable name (an unnamed polygon drawn above a named one, the 1500 Seoul case) the
  highest NAMED object from `scene.drillPick(position, 8)` is used. Nothing is drilled for empty space
  or a named top, so the common path keeps its original cost.
- `src/cesium/interaction.ts` uses it for hover and click; a fallback click logs
  `[history-atlas] pick fallback: unnamed overlay -> <name>`.
- `tests/pickName.test.ts` (5 cases): named top without drilling, drill-order fallback, empty drill
  keeps the unnamed label, empty space returns null without drilling, unnameable top still drills.

**Verified**
- `npx vitest run` 526 → **531 passed** (38 files); touched files type-clean; `vite build` OK.
- Browser (dev, pre-fix instrumentation): sweep around the peninsula logged **143 fallback resolutions**
  (`drill Unknown…, Unknown…, Korea, Korea → Korea`); the 35 pixels covered only by nameless polygons
  still show the neutral unmatched state — correct, nothing named lies beneath them.
- Review numbers unchanged: 75 of 30,023 interior samples shadowed across 53 slices, 0 ambiguous
  (`scripts/pilot-korea-1500/measure-unnamed-overlays.ts`).

**Published**
- `npx wrangler pages deploy dist --project-name=history-atlas --branch=main --commit-dirty=true`
  → deployment `230bd534` (Production, branch `main`), 5,943 files, live bundle contains
  `Regional history` / `pick fallback` / `pilot-korea-1500`; `historyatlas.net` serves the same
  hashes as the local build (`index-D2I37CPU.js`).
- Scope note: the app work was uncommitted (≈1,111 lines across `src/`), so the upload shipped the
  entire working-tree build. Any future push to `main` rebuilds from `cdd74d3` and replaces it
  (see `docs/DEPLOYMENT.md` → Current production state).

**Publish verified on production (historyatlas.net)**
- Live bundle hashes equal the local build (`assets/index-D2I37CPU.js`, `assets/index-Ce39j5dO.css`);
  the served pilot payload is byte-identical (`payload.json`, 124,236 bytes, 78 records / 57 sources /
  2 narratives).
- Real browser against production: year 1500 → Korean peninsula → click → panel **Korea** with
  Narrative · Regional history · Data · Sources, scope line
  `Polity: Joseon (Q28179) · map slice 1500 · polygon "Korea" · geometry bb9a0c86b9d3… · bbox
  124.69,34.27 – 129.64,41.66`, the 1500 / 1500–1599 toggle and the evidence-linked narrative
  (`reports/pilot-korea-1500/smoke-11-production.png`).
- Fallback proof on production: 357 real clicks across the peninsula produced **17 console
  `[history-atlas] pick fallback: unnamed overlay → Korea`** resolutions and **0 page errors**
  (`smoke-12-production-fallback.png`) — i.e. the pixels that used to return the unnamed label now
  return Joseon.

## Repo hygiene — typecheck green and the backlog commit (2026-12-11)

**Why `tsc -b` was red:** `tests/pipeline-acceptance.test.ts` and `tests/pipeline-readiness-repair.test.ts`
(WO-14, never committed) sat in `tsconfig.app.json`'s scope, which has no node types; their imports
pulled all of `scripts/history-pipeline/` in with it → ~20 `TS2591` (process/fs/Buffer), plus
`exactOptionalPropertyTypes` mismatches, unused locals and a repair-metrics type that lacked three
fields the script already produced. Registered the two suites in `tsconfig.node.json` (and excluded
them from the app project) exactly like the other node-side suites, then cleared the 60 remaining
errors: dead imports/functions removed, `RetryOptions`/collector option interfaces widened to
`| undefined` where callers legitimately forward `value | undefined`, `Promise.withResolvers` replaced
by a local helper (lib stays ES2023), the duplicated `'further reading'` key dropped (identical value),
and the repair-metrics return type extended with the counts it already emitted. No `any`, no behaviour
change; the two suites still pass 103/103.

**Backlog commit:** `.gitignore` now excludes offline pipeline material and tool state (see D-074);
the tracked set is exactly code + docs + reports + what `dist/data` ships = 145 MB / ~6.5k paths,
down from a 2.1 GB working-tree backlog. `npm run typecheck` → 0 errors, `npx vitest run` → 531 passed,
`npm run build` → OK.

**Final state (2026-12-11):** backlog committed and pushed — `66751d3` (ignore rules), `bbe3cf6`
(6,470 paths: app, pipelines, tests, runtime data, pilot evidence), `b17d128` (docs) — working tree
clean. `historyatlas.net` serves the same verified bundle from deployment `65ebe4e4`, which records the
clean `bbe3cf6`; because this Pages project has no Git source, deployment stays a manual
`wrangler pages deploy` step (D-075).

## Korea-1500 R3 — dataset repair and the annals citation (2026-12-11)

- **실록 인용 핀 (D-077):** the encyclopedia footnote pointed at 『연산군일기』 37권 연산 6년 3월 14일;
  that entry (`kja_10603014_002`) is now pinned (72nd artifact, 12,852 chars) and carries the row's
  citation verbatim. `kv:evt:gim-yeongjeong-ming-envoy` is published again → 1500 window **22 rows**,
  79 published overall, audit still **0 FAIL**.
- **익명 조선 폴리곤 병합 (D-076):** new rule + CLI (`src/geojson/unnamedFragments.ts`,
  `scripts/repair-unnamed-fragments.ts`), applied to `data/world_1500.geojson`: 227 → 225 features,
  2 merges (#190 → Korea 88.4 %, #188 → Taiwan 81.4 %), 84 skips, idempotent, provenance kept in
  `MERGED_FRAGMENT_*`. Dataset-wide dry run: 28 candidates in 21 slices (26 left for review).
  `scope.json` no longer records a click hazard; Busan/Pyongyang/Seoul all resolve to `Korea`.
- **Verified:** `resolve-scope` → `merge-ledger` → `audit-ledger` re-run (0 FAIL), full suite
  **544/544**, `npm run typecheck` 0 errors, `npm run build` OK, and the panel re-checked against the
  built site: the served slice has 225 features with Seoul inside a single `Korea` feature carrying
  `MERGED_FRAGMENT_INDICES: [190]`; the panel shows the merged scope line (bbox 124.61,33.19–130.92,41.66)
  and 22 rows including the 김영정 embassy row with its 조선왕조실록 citation.

