# WO-UI1 — Pre-UI Baseline (Gate UI0)

Frozen 2026-09-05 before Knowledge-to-UI integration.

## Framework / build

- Vanilla TypeScript + Vite 8 (rolldown) + CesiumJS 1.114; vitest; oxlint;
  prettier. ESM, no framework.
- `index.html` → `src/main.ts` → `mountApp(root)` (`src/app.ts`).
- Production build copies `data/entities.json`, `data/knowledge/
entities-knowledge.json`, `data/world_*.geojson`, `data/years.json`, and
  (new) `data/ui-index/*.json` into `dist/data/`.

## Existing globe

- `src/cesium/createViewer.ts` (Cesium viewer + token-free defaults),
  `renderGeoJson.ts` (GeoJSON → Cesium data source; NAME property consumed),
  `interaction.ts` (`scene.pick` → `entity.name` = feature NAME string;
  `onClick`/`onHoverName` callbacks).
- `src/geojson/` — load/normalize/trim/report; runtime normalizes the
  dataset (normalize → trimThinOverlaps) before drawing.
- 53 historical slices, 15,998 features.

## Selection + time control (before WO-UI1)

- Polygon click → `onClick(name)` (raw NAME string) →
  `knowledgePanel.openForName(name)` → `knowledgeService.lookupFeatureName`
  (nameKey lookup over `data/entities.json`).
- Time control: `createYearSelector(root, { onYearChange })` swaps the Cesium
  data source per slice (year ↔ file from `data/years.json`).

## Knowledge Panel (before)

- Single tab-less panel: loading / matched / unmatched / error states;
  matched shows label, period, description, capital, predecessors,
  successors, aliases, Read more + Wikidata/Wikipedia attribution.
- Panel controller exposed on `window.__historyAtlasPanel` (DevTools seam).

## Baseline verification (pre-change)

- `npm test`: 254 passing · `npm run typecheck`: clean · `npm run lint`:
  0 errors · `npm run build`: ✓.
- Browser smoke (dev): globe renders, year slider swaps slices, click opens
  the (old) knowledge panel.

## Architecture before (one-paragraph)

Single-page: root owns a Cesium canvas + overlay UI (loading, error, about,
tooltip, year selector, knowledge panel). Runtime knowledge path is
name-string → registry → Wikidata/Wikipedia knowledge JSON; all K2–K5
artifacts existed on disk (`data/knowledge/{events,temporal-change,
relationships,patterns}`) but were not consumed by the UI.
