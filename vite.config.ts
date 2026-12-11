import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import { viteStaticCopy } from 'vite-plugin-static-copy';

// Base URL where Cesium's own static assets (Assets, Widgets, Workers, ThirdParty)
// are served at runtime. The plugin below copies these from
// `node_modules/cesium/Build/Cesium` into `dist/cesium` for production builds.
const CESIUM_BASE_URL = '/cesium/';

// Number of leading directory segments to strip from each matched glob path so
// that only the meaningful tail is preserved under `dest`.
//
//   node_modules / cesium / Build / Cesium / Assets /  app/...   =>  strip 4
//   data         / historical-basemaps / world_100.geojson       =>  strip 2
const CESIUM_STRIP_BASE = 4;
const DATA_STRIP_BASE = 2;

export default defineConfig({
  define: {
    CESIUM_BASE_URL: JSON.stringify(CESIUM_BASE_URL),
  },
  resolve: {
    alias: {
      // Cesium 1.114's KML data sources import `@zip.js/zip.js/lib/zip-no-worker.js`,
      // a subpath that newer `@zip.js/zip.js` versions no longer export. We do not
      // use KML export in the MVP, so stub the import with an empty module.
      '@zip.js/zip.js/lib/zip-no-worker.js': fileURLToPath(
        new URL('./shims/zip-no-worker.js', import.meta.url),
      ),
    },
  },
  plugins: [
    viteStaticCopy({
      targets: [
        {
          src: 'node_modules/cesium/Build/Cesium/{Assets,Widgets,Workers,ThirdParty}/**/*',
          dest: 'cesium',
          rename: { stripBase: CESIUM_STRIP_BASE },
        },
        {
          src: 'data/*.geojson',
          dest: 'data',
          rename: { stripBase: DATA_STRIP_BASE },
        },
        {
          src: 'data/years.json',
          dest: 'data',
          rename: { stripBase: DATA_STRIP_BASE },
        },
        {
          src: 'data/entities.json',
          dest: 'data',
          rename: { stripBase: DATA_STRIP_BASE },
        },
        {
          src: 'data/knowledge/entities-knowledge.json',
          dest: 'data/knowledge',
          rename: { stripBase: DATA_STRIP_BASE },
        },
        {
          src: 'data/ui-index/*.json',
          dest: 'data/ui-index',
          rename: { stripBase: 4 },
        },
        {
          src: 'data/change-cause/ui-bundle.json',
          dest: 'data/change-cause',
          rename: { stripBase: 3 },
        },
        {
          src: 'data/change-cause/narratives/*.json',
          dest: 'data/change-cause/narratives',
          rename: { stripBase: 4 },
        },
        {
          src: 'data/research/entity-time/*/index.json',
          dest: 'data/research/entity-time',
          rename: { stripBase: 3 },
        },
        {
          // WO Korea-1500: the pilot panel payload (published rows only).
          // stripBase 2 keeps the `pilot-korea-1500/` segment, so the file
          // lands at /data/research/pilot-korea-1500/payload.json.
          src: 'data/research/pilot-korea-1500/payload.json',
          dest: 'data/research',
          rename: { stripBase: 2 },
        },
      ],
    }),
  ],
  build: {
    target: 'es2023',
    sourcemap: true,
  },
});
