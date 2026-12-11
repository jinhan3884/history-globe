/**
 * WO Korea-1500 — step 2 "착수 및 공간 확정": resolve the research polygon.
 *
 * Reproduces the runtime click path for the 1500 CE slice without a browser:
 *   1. load `data/world_1500.geojson` exactly as `loadYear()` would serve it,
 *   2. test the Hanyang (Seoul) coordinate against the real polygon rings
 *      (`src/geojson/containment.ts`),
 *   3. take the feature NAME a Cesium pick would return,
 *   4. resolve that name through the SAME runtime function the knowledge
 *      panel uses (`resolveFeatureToEntity`, name-key equality) and read the
 *      matched polity + Wikidata/Wikipedia identity from the knowledge layer.
 *
 * Also records neighbour slices (1400/1492/1530/1600) so the reader can see
 * whether the polygon is a 1500-specific boundary or a reused one, and
 * checks what the atlas maps for modern-Korea names.
 *
 * Usage: npx tsx scripts/pilot-korea-1500/resolve-scope.ts
 * Reads:  data/world_1500.geojson, data/entities.json,
 *         data/knowledge/entities-knowledge.json
 * Writes: data/research/pilot-korea-1500/scope.json,
 *         reports/pilot-korea-1500/01-spatial-scope.md
 */

import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import {
  boundsOfGeometry,
  featuresContainingPoint,
  polygonsOfGeometry,
} from '../../src/geojson/containment';
import type { Bounds } from '../../src/geojson/containment';
import type {
  Feature,
  FeatureCollection,
  Position,
} from '../../src/geojson/types';
import { resolveFeatureToEntity } from '../../src/knowledge/adapters/knowledgeUi';
import type {
  EntityKnowledge,
  EntityRegistry,
  HistoryEntity,
  KnowledgeRegistry,
} from '../../src/knowledge/types';

const SLICE_YEAR = 1500;
const SLICE_FILE = 'data/world_1500.geojson';
const NEIGHBOUR_YEARS = [1400, 1492, 1530, 1600];
const OUT_JSON = 'data/research/pilot-korea-1500/scope.json';
const OUT_REPORT = 'reports/pilot-korea-1500/01-spatial-scope.md';

/** Hanyang (Seoul) city centre: the click proxy for the Korean peninsula. */
const PROBE: { label: string; point: Position; note: string } = {
  label: 'Hanyang (Seoul)',
  point: [126.9779, 37.5663],
  note: 'Modern Seoul city centre, used as the click coordinate proxy.',
};

/** Extra probe points: context for the polygon, and two clear negatives. */
const CONTROL_POINTS: { label: string; point: Position; expect: string }[] = [
  { label: 'Busan', point: [129.0756, 35.1796], expect: 'inside' },
  { label: 'Pyongyang', point: [125.7382, 39.0192], expect: 'inside' },
  { label: 'Yellow Sea (west of Korea)', point: [124.0, 36.0], expect: 'outside' },
  { label: 'Beijing', point: [116.4074, 39.9042], expect: 'outside' },
  { label: 'Tokyo', point: [139.6917, 35.6895], expect: 'outside' },
];

interface FeatureSummary {
  featureIndex: number;
  name: string | null;
  abbreviation: string | null;
  subjecto: string | null;
  plainName: string | null;
  borderPrecision: unknown;
  partOf: unknown;
  bounds: Bounds | null;
  ringCount: number;
  vertexCount: number;
  geometrySha256: string;
}

interface NeighbourRow {
  year: number;
  file: string;
  sliceSha256: string;
  featureCount: number;
  containsProbe: boolean;
  hits: FeatureSummary[];
}

interface ControlRow {
  label: string;
  expect: string;
  point: Position;
  hitNames: (string | null)[];
}

interface IdentityRow {
  entityId: string;
  name: string;
  wikidataId: string | null;
  matchStatus: string;
  matchedLabel: string | null;
  sourceFeatureNames: string[];
  firstYear: number;
  lastYear: number;
  featureCount: number;
  knowledgeLabel: string | null;
  knowledgeDescription: string | null;
  inception: string | null;
  dissolution: string | null;
  wikipediaTitle: string | null;
  wikipediaUrl: string | null;
}

interface ScopeReportInput {
  probe: typeof PROBE;
  featuresInSlice: number;
  sliceSha256: string;
  clicked: FeatureSummary;
  hits: FeatureSummary[];
  clickHazard: {
    topmostFeatureIndex: number;
    topmostName: string | null;
    pickedLabel: string;
    consequence: string;
    unnamedOverlay: FeatureSummary;
  } | null;
  demoClickPoints: { lon: number; lat: number; distanceDeg: number }[];
  entity: HistoryEntity | null;
  knowledge: EntityKnowledge | null;
  neighbours: NeighbourRow[];
  controls: ControlRow[];
  identityRows: IdentityRow[];
}

function sha256(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

function summarize(feature: Feature, featureIndex: number): FeatureSummary {
  const properties = feature.properties;
  const polygons = polygonsOfGeometry(feature.geometry);
  let ringCount = 0;
  let vertexCount = 0;
  for (const polygon of polygons) {
    for (const ring of polygon) {
      ringCount += 1;
      vertexCount += ring.length;
    }
  }
  return {
    featureIndex,
    name: typeof properties.NAME === 'string' ? properties.NAME : null,
    abbreviation:
      typeof properties.ABBREVN === 'string' ? properties.ABBREVN : null,
    subjecto: typeof properties.SUBJECTO === 'string' ? properties.SUBJECTO : null,
    plainName:
      typeof properties.PLAINNAME === 'string' ? properties.PLAINNAME : null,
    borderPrecision: properties.BORDERPRECISION ?? null,
    partOf: properties.PARTOF ?? null,
    bounds: boundsOfGeometry(feature.geometry),
    ringCount,
    vertexCount,
    geometrySha256: sha256(JSON.stringify(feature.geometry)),
  };
}

function loadCollection(path: string): FeatureCollection {
  return JSON.parse(readFileSync(path, 'utf8')) as FeatureCollection;
}

function featuresAt(
  collection: FeatureCollection,
  point: Position,
): FeatureSummary[] {
  return featuresContainingPoint(collection, point).map((feature) =>
    summarize(feature, collection.features.indexOf(feature)),
  );
}

/**
 * Grid-scan the research polygon for coordinates where the named feature is
 * the ONLY containing feature, so a demo click cannot land on an unnamed
 * overlay. Returns the points nearest to the probe first.
 */
function findDemoPoints(
  collection: FeatureCollection,
  research: FeatureSummary,
  probe: Position,
  limit: number,
): { lon: number; lat: number; distanceDeg: number }[] {
  const bounds = research.bounds;
  if (bounds === null) return [];
  const step = 0.25;
  const found: { lon: number; lat: number; distanceDeg: number }[] = [];
  for (let lat = bounds.minLat; lat <= bounds.maxLat; lat += step) {
    for (let lon = bounds.minLon; lon <= bounds.maxLon; lon += step) {
      const point: Position = [Number(lon.toFixed(4)), Number(lat.toFixed(4))];
      const pointHits = featuresContainingPoint(collection, point);
      if (pointHits.length !== 1) continue;
      if (collection.features.indexOf(pointHits[0]!) !== research.featureIndex) {
        continue;
      }
      found.push({
        lon: point[0],
        lat: point[1],
        distanceDeg: Math.hypot(point[0] - probe[0], point[1] - probe[1]),
      });
    }
  }
  return found.sort((a, b) => a.distanceDeg - b.distanceDeg).slice(0, limit);
}

function buildIdentityRows(
  registry: EntityRegistry,
  knowledge: KnowledgeRegistry,
): IdentityRow[] {
  return registry.entities
    .filter((candidate) => {
      const haystack = [
        candidate.name,
        candidate.matchedLabel ?? '',
        candidate.sourceFeatureNames.join(' '),
      ].join(' ');
      return /korea|coree|joseon|choson/i.test(haystack);
    })
    .map((candidate) => {
      const entry = knowledge.knowledge[candidate.entityId] ?? null;
      return {
        entityId: candidate.entityId,
        name: candidate.name,
        wikidataId: candidate.wikidataId,
        matchStatus: candidate.matchStatus,
        matchedLabel: candidate.matchedLabel,
        sourceFeatureNames: candidate.sourceFeatureNames,
        firstYear: candidate.firstYear,
        lastYear: candidate.lastYear,
        featureCount: candidate.featureCount,
        knowledgeLabel: entry?.label ?? null,
        knowledgeDescription: entry?.description ?? null,
        inception: entry?.inception ?? null,
        dissolution: entry?.dissolution ?? null,
        wikipediaTitle: entry?.wikipedia?.title ?? null,
        wikipediaUrl: entry?.wikipedia?.url ?? null,
      };
    });
}

function renderFeatureTable(rows: FeatureSummary[]): string {
  const lines = [
    '| feature # | NAME | ABBREVN | SUBJECTO | BORDERPRECISION | bbox (minLon, minLat, maxLon, maxLat) | rings | vertices | geometry sha256 (first 16) |',
    '|---:|---|---|---|---|---|---:|---:|---|',
  ];
  for (const row of rows) {
    const b = row.bounds;
    lines.push(
      `| ${row.featureIndex} | ${row.name ?? '—'} | ${row.abbreviation ?? '—'} | ${row.subjecto ?? '—'} | ${String(row.borderPrecision)} | ${
        b === null
          ? '—'
          : `${b.minLon.toFixed(4)}, ${b.minLat.toFixed(4)}, ${b.maxLon.toFixed(4)}, ${b.maxLat.toFixed(4)}`
      } | ${row.ringCount} | ${row.vertexCount} | ${row.geometrySha256.slice(0, 16)} |`,
    );
  }
  return lines.join('\n');
}

function renderReport(input: ScopeReportInput): string {
  const {
    clicked,
    entity,
    knowledge,
    neighbours,
    controls,
    identityRows,
    clickHazard,
    demoClickPoints,
  } = input;
  const bounds = clicked.bounds;
  return `# Korea 1500 CE — spatial scope resolution (WO §2)

Generated ${new Date().toISOString()} by \`npx tsx scripts/pilot-korea-1500/resolve-scope.ts\`.

## Probe

- Point: \`${input.probe.point[0]}, ${input.probe.point[1]}\` — ${input.probe.label}. ${input.probe.note}
- Slice file: \`${SLICE_FILE}\` (${input.featuresInSlice} features, sha256 \`${input.sliceSha256.slice(0, 16)}…\`)
- Boundary source year: **${SLICE_YEAR}** (the slice carries its own date; no interpolation from a neighbour slice is used).

## Click path reproduced

${['Cesium pick (LEFT_CLICK) → picked.id.name  [src/cesium/interaction.ts]', 'entity.name ← feature NAME property  [src/cesium/renderGeoJson.ts]', 'knowledgePanel.openForName(name)  [src/ui/knowledgePanel.ts]', 'resolveFeatureToEntity(registry, name) by nameKey  [src/knowledge/adapters/knowledgeUi.ts]']
  .map((step, index) => `${index + 1}. ${step}`)
  .join('\n')}

## Features containing the probe

${renderFeatureTable(input.hits)}

A pick returns the LAST containing feature (later features draw on top):
**research polygon NAME = \`${clicked.name}\`** (feature #${clicked.featureIndex}).

${
  clickHazard === null
    ? 'The topmost containing feature is the named research polygon: a click at the probe point resolves to it directly.\n'
    : `### Click hazard at the probe point

The topmost containing feature is **unnamed** (feature #${clickHazard.topmostFeatureIndex}, drawn after the named polygon, geometry \`${clickHazard.unnamedOverlay.geometrySha256.slice(0, 16)}…\`, ${clickHazard.unnamedOverlay.ringCount} rings, ${clickHazard.unnamedOverlay.vertexCount} vertices, bbox ${clickHazard.unnamedOverlay.bounds === null ? '—' : `${clickHazard.unnamedOverlay.bounds.minLon.toFixed(3)}…${clickHazard.unnamedOverlay.bounds.maxLon.toFixed(3)} / ${clickHazard.unnamedOverlay.bounds.minLat.toFixed(3)}…${clickHazard.unnamedOverlay.bounds.maxLat.toFixed(3)}`}).
Because it draws after the named polygon, a Cesium pick there returns \`${clickHazard.pickedLabel}\`.
${clickHazard.consequence}

Recorded, not hidden: the 1500 slice carries both a named \`Korea\` polygon and this unnamed polygon over the same ground (source file \`data/raw/world_1500.geojson\` already has features with \`NAME: null\`), so the dataset is untouched here. A dataset-level merge is a separate, reportable repair.

### Coordinates that select the research polygon alone

Grid-scan (0.25°) of the research polygon, keeping coordinates where the named polygon is the only containing feature — these are safe demo click targets (nearest to the probe first):

${
  demoClickPoints.length === 0
    ? '- none found'
    : demoClickPoints
        .map(
          (point) =>
            `- \`${point.lon}, ${point.lat}\` (${point.distanceDeg.toFixed(2)}° from the probe)`,
        )
        .join('\n')
}
`
}
## Resolved identity

| field | value |
|---|---|
| clicked NAME | ${clicked.name ?? '—'} |
| registry entity id | ${entity?.entityId ?? '—'} |
| matched polity (knowledge label) | ${knowledge?.label ?? '—'} |
| Wikidata QID | ${entity?.wikidataId ?? '—'} |
| match status | ${entity?.matchStatus ?? '—'} (${entity?.matchConfidence ?? '—'}) |
| inception / dissolution | ${knowledge?.inception ?? '—'} / ${knowledge?.dissolution ?? '—'} |
| Wikipedia article | ${knowledge?.wikipedia ? `${knowledge.wikipedia.title} — ${knowledge.wikipedia.url}` : '—'} |
| geometry bbox | ${bounds === null ? '—' : `${bounds.minLon.toFixed(4)}, ${bounds.minLat.toFixed(4)}, ${bounds.maxLon.toFixed(4)}, ${bounds.maxLat.toFixed(4)}`} |
| geometry sha256 | \`${clicked.geometrySha256}\` |
| vertices | ${clicked.vertexCount} in ${clicked.ringCount} ring(s) |

## Neighbour slices at the same probe point

${neighbours
  .map(
    (row) =>
      `- **${row.year}** (\`${row.file}\`, ${row.featureCount} features): ${
        row.containsProbe
          ? row.hits
              .map(
                (hit) =>
                  `\`${hit.name}\` bbox ${hit.bounds === null ? '—' : `${hit.bounds.minLon.toFixed(3)}…${hit.bounds.maxLon.toFixed(3)} / ${hit.bounds.minLat.toFixed(3)}…${hit.bounds.maxLat.toFixed(3)}`}, geometry ${hit.geometrySha256.slice(0, 16)}…`,
              )
              .join('; ')
          : 'no feature covers the probe'
      }`,
  )
  .join('\n')}

## Control points on the ${SLICE_YEAR} slice

${controls
  .map(
    (row) =>
      `- ${row.label} [expect ${row.expect}] → ${row.hitNames.map((name) => `\`${name ?? '(unnamed)'}\``).join(', ') || '(no feature)'}`,
  )
  .join('\n')}

## Joseon vs modern Korea — registry identity check

| entity | name | QID | status | matched label | source names | years | knowledge label | Wikipedia |
|---|---|---|---|---|---|---|---|---|
${identityRows
  .map(
    (row) =>
      `| \`${row.entityId}\` | ${row.name} | ${row.wikidataId ?? '—'} | ${row.matchStatus} | ${row.matchedLabel ?? '—'} | ${row.sourceFeatureNames.join(', ')} | ${row.firstYear}…${row.lastYear} | ${row.knowledgeLabel ?? '—'} | ${row.wikipediaTitle ?? '—'} |`,
  )
  .join('\n')}
`;
}

function main(): void {
  const sliceRaw = readFileSync(SLICE_FILE, 'utf8');
  const collection = JSON.parse(sliceRaw) as FeatureCollection;
  const registry = JSON.parse(
    readFileSync('data/entities.json', 'utf8'),
  ) as EntityRegistry;
  const knowledgeRegistry = JSON.parse(
    readFileSync('data/knowledge/entities-knowledge.json', 'utf8'),
  ) as KnowledgeRegistry;

  const hits = featuresAt(collection, PROBE.point);

  // A real pick returns the topmost (last drawn) containing feature. When
  // that feature is unnamed the app shows its neutral unmatched panel, so
  // the research polygon is the topmost containing feature that carries a
  // NAME — the only one the identity path can resolve.
  const topmost = hits[hits.length - 1];
  if (topmost === undefined) {
    throw new Error(`No feature in ${SLICE_FILE} contains the probe point`);
  }
  const namedHits = hits.filter((hit) => hit.name !== null && hit.name !== '');
  const clicked = namedHits[namedHits.length - 1];
  if (clicked === undefined || clicked.name === null) {
    throw new Error(
      `No containing feature carries a NAME (topmost index ${topmost.featureIndex})`,
    );
  }
  const clickHazard =
    topmost.featureIndex === clicked.featureIndex
      ? null
      : {
          topmostFeatureIndex: topmost.featureIndex,
          topmostName: topmost.name,
          pickedLabel: 'Unknown / Unrecorded territory (UNNAMED_LABEL)',
          consequence:
            'A click exactly at this coordinate resolves to the unnamed feature and the panel shows its neutral unmatched state.',
          unnamedOverlay: topmost,
        };

  const entity = resolveFeatureToEntity(registry, clicked.name);
  const knowledge =
    entity === null
      ? null
      : (knowledgeRegistry.knowledge[entity.entityId] ?? null);

  const neighbours: NeighbourRow[] = NEIGHBOUR_YEARS.map((year) => {
    const file = `data/world_${year}.geojson`;
    const neighbourCollection = loadCollection(file);
    const neighbourHits = featuresAt(neighbourCollection, PROBE.point);
    return {
      year,
      file,
      sliceSha256: sha256(readFileSync(file, 'utf8')),
      featureCount: neighbourCollection.features.length,
      containsProbe: neighbourHits.length > 0,
      hits: neighbourHits,
    };
  });

  const controls: ControlRow[] = CONTROL_POINTS.map((control) => ({
    label: control.label,
    expect: control.expect,
    point: control.point,
    hitNames: featuresAt(collection, control.point).map((hit) => hit.name),
  }));

  const identityRows = buildIdentityRows(registry, knowledgeRegistry);
  const demoClickPoints = findDemoPoints(collection, clicked, PROBE.point, 8);

  const scope = {
    pilot: 'korea-1500',
    generatedAt: new Date().toISOString(),
    queryWindows: {
      year: { label: '1500', from: 1500, toExclusive: 1501 },
      century: { label: '1500–1599', from: 1500, toExclusive: 1600 },
    },
    probe: PROBE,
    slice: {
      year: SLICE_YEAR,
      file: SLICE_FILE,
      boundsSourceYear: SLICE_YEAR,
      featureCount: collection.features.length,
      sliceSha256: sha256(sliceRaw),
      label: '1,500 CE',
    },
    clickPath: [
      'Cesium pick (LEFT_CLICK) → picked.id.name  [src/cesium/interaction.ts]',
      'entity.name comes from the feature NAME property  [src/cesium/renderGeoJson.ts]',
      'knowledgePanel.openForName(name)  [src/ui/knowledgePanel.ts]',
      'resolveFeatureToEntity(registry, name) by nameKey  [src/knowledge/adapters/knowledgeUi.ts]',
    ],
    clickedFeatureName: clicked.name,
    hits,
    clickHazard,
    demoClickPoints,
    resolution: {
      entityId: entity?.entityId ?? null,
      entity,
      knowledge,
      matchedPolityName: knowledge?.label ?? null,
      wikidataId: entity?.wikidataId ?? null,
      wikipediaTitle: knowledge?.wikipedia?.title ?? null,
    },
    neighbours,
    controlPoints: controls,
    identityCheck: identityRows,
  };

  mkdirSync(dirname(OUT_JSON), { recursive: true });
  mkdirSync(dirname(OUT_REPORT), { recursive: true });
  writeFileSync(OUT_JSON, `${JSON.stringify(scope, null, 2)}\n`, 'utf8');
  writeFileSync(
    OUT_REPORT,
    renderReport({
      probe: PROBE,
      featuresInSlice: collection.features.length,
      sliceSha256: scope.slice.sliceSha256,
      clicked,
      hits,
      clickHazard,
      demoClickPoints,
      entity,
      knowledge,
      neighbours,
      controls,
      identityRows,
    }),
    'utf8',
  );

  console.info(`probe ${PROBE.label} ${PROBE.point.join(', ')}`);
  console.info(`slice ${SLICE_FILE}: ${collection.features.length} features`);
  console.info(
    `research polygon NAME: ${clicked.name} (feature #${clicked.featureIndex}) rings=${clicked.ringCount} vertices=${clicked.vertexCount} borderPrecision=${String(clicked.borderPrecision)}`,
  );
  console.info(
    `clickHazard: ${clickHazard === null ? 'none (topmost feature is the named polygon)' : `topmost feature #${clickHazard.topmostFeatureIndex} is unnamed → pick returns UNNAMED_LABEL`}`,
  );
  console.info(
    `safe demo click points near the probe: ${demoClickPoints.map((p) => `${p.lon},${p.lat}`).join(' | ') || '(none)'}`,
  );
  console.info(
    `bounds: ${clicked.bounds === null ? '—' : `${clicked.bounds.minLon.toFixed(4)}, ${clicked.bounds.minLat.toFixed(4)}, ${clicked.bounds.maxLon.toFixed(4)}, ${clicked.bounds.maxLat.toFixed(4)}`}`,
  );
  console.info(`resolved entity: ${entity?.entityId ?? '(none)'}`);
  console.info(
    `polity label: ${knowledge?.label ?? '(none)'} / ${entity?.wikidataId ?? '—'}`,
  );
  for (const control of controls) {
    console.info(
      `control ${control.label} [${control.expect}] → ${control.hitNames.join(' | ') || '(no feature)'}`,
    );
  }
  for (const neighbour of neighbours) {
    console.info(
      `neighbour ${neighbour.year}: ${neighbour.containsProbe ? neighbour.hits.map((hit) => hit.name).join(' | ') : '(no feature at probe)'}`,
    );
  }
  console.info(`wrote ${OUT_JSON} and ${OUT_REPORT}`);
}

main();
