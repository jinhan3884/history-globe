/**
 * WO-C1 — Change–Cause relational DB build.
 *
 * Formalizes the Observation / Change / Cause model as deterministic JSON
 * tables under data/change-cause/:
 *
 *   entities      ← data/entities.json + entities-knowledge.json
 *   observations  ← data/kg/nodes.json spatial states (+ areas from K2,
 *                    centroids/areas computed from the slice GeoJSON)

 *   changes       ← K2 temporal-change facts (reused verbatim where valid)
 *   events        ← K3 event layer records
 *   change_causes ← (empty here; populated by scripts/enrich-causes.ts —
 *                    a cause row only exists once researched, and UNKNOWN
 *                    is a valid completed result)
 *   source_evidence / narratives ← (populated by the enrichment/narrative
 *                    builders; never fabricated)
 *
 * No geometry is repaired here; derivation_allowed follows the existing
 * validation derivation-eligibility gate. No causal inference happens in
 * this script — temporal overlap is never treated as cause.
 *
 * Usage: npx tsx scripts/build-change-cause-db.ts
 */
import { regionOf } from '../src/changeCause/region';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import type {
  ChangeCauseDbManifest,
  ChangeRecord,
  DbTable,
  EntityRecord,
  EventRecord,
  ObservationRecord,
  SourceStatus,
} from '../src/changeCause/types';

const OUT = 'data/change-cause';
const VERSION = 1;

interface RegistryEntity {
  entityId: string;
  type: string;
  name: string;
  wikidataId: string | null;
  matchStatus: string;
  firstYear: number | null;
  lastYear: number | null;
  featureCount: number;
}
interface Registry {
  entities: RegistryEntity[];
}
interface KnowledgeEntry {
  entityId: string;
  wikidataId: string | null;
  label: string;
  wikipedia?: { title?: string; language?: string } | null;
}
interface KnowledgeRegistry {
  knowledge: Record<string, KnowledgeEntry>;
}
interface SpatialNode {
  id: string;
  type: string;
  properties: {
    year: number;
    entityId: string;
    geometryRefs: string[];
    geometryType?: string;
  };
}
interface KgNodes {
  nodes: SpatialNode[];
}
interface K2Fact {
  id: string;
  polityId: string;
  fromStateId: string | null;
  toStateId: string | null;
  fromTime: number | null;
  toTime: number | null;
  changeType: string;
  areaBeforeKm2: number | null;
  areaAfterKm2: number | null;
  addedAreaKm2: number;
  lostAreaKm2: number;
  netAreaChangeKm2: number;
  netAreaChangePct: number;
  geometryMetrics: { centroidShiftKm: number | null; overlapRatio: number | null };
  sourceStatus: string;
  confidence: number;
  warnings: string[];
}
interface K3Event {
  id: string;
  label: string;
  eventType: string;
  startTime: number | null;
  endTime: number | null;
  temporalPrecision: string;
  sourceStatus: string;
  confidence: number;
  sourceIds?: Record<string, string[]>;
}
interface EligibilityEntity {
  entity_id: string;
  eligibility: string;
}
interface Eligibility {
  data: { entities: EligibilityEntity[] };
}

function readJson<T>(path: string): T {
  return JSON.parse(readFileSync(path, 'utf8')) as T;
}

function sha256File(path: string): string {
  return createHash('sha256').update(readFileSync(path)).digest('hex');
}

function table<T>(generatedAt: string, rows: T[]): DbTable<T> {
  return { version: VERSION, generatedAt, table: rows };
}

// ---------------------------------------------------------------------------
// Slice geometry access (centroid + fallback area, approximation for display)
// ---------------------------------------------------------------------------

const geometryCache = new Map<string, unknown[]>();

/** Loads one slice file's feature geometry array, cached. */
function sliceFeatures(file: string): unknown[] {
  const cached = geometryCache.get(file);
  if (cached) return cached;
  const path = join('data', file);
  if (!existsSync(path)) {
    geometryCache.set(file, []);
    return [];
  }
  const fc = readJson<{ features?: unknown[] }>(path);
  const features = fc.features ?? [];
  geometryCache.set(file, features);
  return features;
}

type Ring = number[][];

/** Signed planar ring centroid + area (shoelace; holes subtract via winding). */
function ringCentroidArea(ring: Ring): { cx: number; cy: number; a: number } {
  let a = 0;
  let cx = 0;
  let cy = 0;
  const n = ring.length;
  for (let i = 0; i < n - 1; i += 1) {
    const [x0, y0] = ring[i] as [number, number];
    const [x1, y1] = ring[i + 1] as [number, number];
    const cross = x0 * y1 - x1 * y0;
    a += cross;
    cx += (x0 + x1) * cross;
    cy += (y0 + y1) * cross;
  }
  a /= 2;
  if (a === 0) return { cx: 0, cy: 0, a: 0 };
  return { cx: cx / (6 * a), cy: cy / (6 * a), a };
}

/**
 * Area-weighted centroid and approximate km² area of a feature's geometry.
 * Planar lon/lat computation scaled by cos(mean lat) — display-level
 * approximation only (the authoritative K2 areas win where available).
 */
function featureCentroidArea(
  geometry: unknown,
): { lon: number; lat: number; areaKm2: number } | null {
  const geom = geometry as {
    type?: string;
    coordinates?: number[][][] | number[][][][];
  } | null;
  if (!geom?.type || !geom.coordinates) return null;
  let polygons: number[][][][];
  if (geom.type === 'Polygon') polygons = [geom.coordinates as number[][][]];
  else if (geom.type === 'MultiPolygon')
    polygons = geom.coordinates as number[][][][];
  else return null;

  let totalA = 0;
  let sumX = 0;
  let sumY = 0;
  let sumAbsA = 0;
  for (const poly of polygons) {
    if (!poly.length) continue;
    let polyA = 0;
    for (const ring of poly) {
      if (ring.length < 4) continue;
      polyA += ringCentroidArea(ring).a;
    }
    if (polyA === 0) continue;
    // Ring-level centroid accumulation with signed area (holes subtract).
    for (const ring of poly) {
      if (ring.length < 4) continue;
      const { cx, cy, a } = ringCentroidArea(ring);
      totalA += a;
      sumX += cx * a;
      sumY += cy * a;
      sumAbsA += Math.abs(a);
    }
  }
  if (totalA === 0 || sumAbsA === 0) return null;
  const lon = sumX / totalA;
  const lat = sumY / totalA;
  const meanLatRad = ((lat * Math.PI) / 180);
  const kmPerDeg = 111.32;
  const areaKm2 = Math.abs(sumAbsA) * kmPerDeg * kmPerDeg * Math.cos(meanLatRad);
  return { lon, lat, areaKm2 };
}

interface RefTarget {
  file: string;
  index: number;
}

/** Parses "world_1492.geojson#features[960]" into its parts. */
function parseGeometryRef(ref: string): RefTarget | null {
  const match = /^([\w.-]+\.geojson)#features\[(\d+)\]$/.exec(ref);
  if (!match) return null;
  return { file: match[1] as string, index: Number(match[2]) };
}

function observationGeometryStats(
  geometryRefs: string[],
): { lon: number | null; lat: number | null; areaKm2: number | null } {
  let sumX = 0;
  let sumY = 0;
  let totalA = 0;
  let sumArea = 0;
  for (const ref of geometryRefs) {
    const target = parseGeometryRef(ref);
    if (!target) continue;
    const features = sliceFeatures(target.file);
    const feature = features[target.index] as
      | { geometry?: unknown }
      | undefined;
    if (!feature) continue;
    const stats = featureCentroidArea(feature.geometry);
    if (!stats) continue;
    sumX += stats.lon * stats.areaKm2;
    sumY += stats.lat * stats.areaKm2;
    totalA += stats.areaKm2;
    sumArea += stats.areaKm2;
  }
  if (totalA === 0) return { lon: null, lat: null, areaKm2: null };
  return {
    lon: sumX / totalA,
    lat: sumY / totalA,
    areaKm2: sumArea,
  };
}

// ---------------------------------------------------------------------------

function main(): void {
  mkdirSync(OUT, { recursive: true });
  const generatedAt = new Date().toISOString();

  const registry = readJson<Registry>('data/entities.json');
  const knowledge = readJson<KnowledgeRegistry>(
    'data/knowledge/entities-knowledge.json',
  ).knowledge;
  const kg = readJson<KgNodes>('data/kg/nodes.json');
  const k2Facts = readJson<{ data: { facts: K2Fact[] } }>(
    'data/knowledge/temporal-change/temporal-change-facts.json',
  ).data.facts;
  const k3Events = readJson<{ data: { events: K3Event[] } }>(
    'data/knowledge/events/events.json',
  ).data.events;
  const eligibility = readJson<Eligibility>(
    'data/validation/derivation-eligibility.json',
  ).data.entities;

  // --- entities -------------------------------------------------------------
  const entities: EntityRecord[] = registry.entities.map((entity) => {
    const know = knowledge[entity.entityId];
    return {
      entity_id: entity.entityId,
      name: entity.name,
      entity_type: entity.type,
      wikidata_id: entity.wikidataId ?? know?.wikidataId ?? null,
      wikipedia_title: know?.wikipedia?.title ?? null,
      match_status: entity.matchStatus,
      first_observed_year: entity.firstYear,
      last_observed_year: entity.lastYear,
    };
  });

  // --- observations ---------------------------------------------------------
  const eligibilityByEntity = new Map(eligibility.map((e) => [e.entity_id, e]));
  // Areas recovered from K2 pair facts (authoritative); boundary facts carry
  // zeros and are skipped.
  const areaByState = new Map<string, number>();
  const pairByEntity = new Map<string, K2Fact[]>();
  for (const fact of k2Facts) {
    if (fact.fromStateId && fact.areaBeforeKm2 && fact.areaBeforeKm2 > 0)
      areaByState.set(fact.fromStateId, fact.areaBeforeKm2);
    if (fact.toStateId && fact.areaAfterKm2 && fact.areaAfterKm2 > 0)
      areaByState.set(fact.toStateId, fact.areaAfterKm2);
    if (
      fact.fromStateId &&
      fact.toStateId &&
      fact.fromTime !== null &&
      fact.toTime !== null
    ) {
      const list = pairByEntity.get(fact.polityId) ?? [];
      list.push(fact);
      pairByEntity.set(fact.polityId, list);
    }
  }
  // Per-state confidence/source status from the adjacent pair fact.
  const confByState = new Map<string, { confidence: number; status: SourceStatus }>();
  const entityMatchToStatus = (match: string): SourceStatus => {
    const upper = match.toUpperCase();
    if (upper === 'CONFIRMED') return 'CONFIRMED';
    if (upper === 'PROBABLE') return 'PROBABLE';
    if (upper === 'UNMATCHED') return 'UNMATCHED';
    return 'AMBIGUOUS';
  };
  for (const fact of k2Facts) {
    const payload = {
      confidence: fact.confidence,
      status: fact.sourceStatus as SourceStatus,
    };
    if (fact.fromStateId) confByState.set(fact.fromStateId, payload);
    if (fact.toStateId) confByState.set(fact.toStateId, payload);
  }

  // valid_to = the entity's next slice year (display interval), terminal = from.
  const yearsByEntity = new Map<string, number[]>();
  for (const node of kg.nodes) {
    if (node.type !== 'spatial_state') continue;
    const list = yearsByEntity.get(node.properties.entityId) ?? [];
    list.push(node.properties.year);
    yearsByEntity.set(node.properties.entityId, list);
  }
  for (const years of yearsByEntity.values()) years.sort((a, b) => a - b);
  const nextYearOf = (entityId: string, year: number): number => {
    const years = yearsByEntity.get(entityId) ?? [];
    const next = years.find((y) => y > year);
    return next ?? year;
  };

  const observations: ObservationRecord[] = [];
  for (const node of kg.nodes) {
    if (node.type !== 'spatial_state') continue;
    const year = node.properties.year;
    const entityId = node.properties.entityId;
    const entity = registry.entities.find((e) => e.entityId === entityId);
    const eligible = eligibilityByEntity.get(entityId);
    const known = confByState.get(node.id);
    const geometryRefs = node.properties.geometryRefs;
    const computed = observationGeometryStats(geometryRefs);
    const area = areaByState.get(node.id) ?? computed.areaKm2;
    observations.push({
      observation_id: node.id,
      entity_id: entityId,
      valid_from: year,
      valid_to: nextYearOf(entityId, year),
      geometry_ref: geometryRefs[0] ?? '',
      area_km2: area ?? null,
      centroid_lon: computed.lon !== null ? Number(computed.lon.toFixed(6)) : null,
      centroid_lat: computed.lat !== null ? Number(computed.lat.toFixed(6)) : null,
      source_status:
        known?.status ?? entityMatchToStatus(entity?.matchStatus ?? 'AMBIGUOUS'),
      confidence: known?.confidence ?? 0,
      derivation_allowed: eligible ? eligible.eligibility !== 'BLOCKED' : false,
    });
  }

  // --- changes (K2 reuse, verbatim metrics) ---------------------------------
  const obsById = new Map(observations.map((o) => [o.observation_id, o]));
  const regionOfChange = (fact: K2Fact): string | null => {
    const lons: number[] = [];
    const lats: number[] = [];
    for (const id of [fact.fromStateId, fact.toStateId]) {
      const obs = id ? obsById.get(id) : undefined;
      if (obs?.centroid_lon !== null && obs?.centroid_lon !== undefined)
        lons.push(obs.centroid_lon);
      if (obs?.centroid_lat !== null && obs?.centroid_lat !== undefined)
        lats.push(obs.centroid_lat);
    }
    if (lons.length === 0 || lats.length === 0) return null;
    const lon = lons.reduce((a, b) => a + b, 0) / lons.length;
    const lat = lats.reduce((a, b) => a + b, 0) / lats.length;
    const bucket = regionOf(lon, lat);
    return bucket === 'unclassified' ? null : bucket;
  };
  const changes: ChangeRecord[] = k2Facts.map((fact) => ({
    change_id: fact.id,
    entity_id: fact.polityId,
    from_observation_id: fact.fromStateId,
    to_observation_id: fact.toStateId,
    change_type: fact.changeType as ChangeRecord['change_type'],
    area_before_km2: fact.areaBeforeKm2,
    area_after_km2: fact.areaAfterKm2,
    area_added_km2: fact.addedAreaKm2,
    area_lost_km2: fact.lostAreaKm2,
    net_area_change_km2: fact.netAreaChangeKm2,
    relative_area_change: fact.netAreaChangePct,
    centroid_shift_km: fact.geometryMetrics.centroidShiftKm,
    overlap_ratio: fact.geometryMetrics.overlapRatio,
    affected_region_label: regionOfChange(fact),
    change_status: fact.sourceStatus as SourceStatus,
    confidence: fact.confidence,
  }));

  // --- events (K3 reuse) ----------------------------------------------------
  const events: EventRecord[] = k3Events.map((event) => ({
    event_id: event.id,
    event_name: event.label,
    event_type: event.eventType,
    start_date: event.startTime,
    end_date: event.endTime,
    date_precision: event.temporalPrecision,
    description_short: null,
    wikidata_id: event.sourceIds?.wikidata?.[0] ?? null,
    wikipedia_title: null,
    source_status: event.sourceStatus,
    confidence: event.confidence,
  }));

  // --- write ----------------------------------------------------------------
  const write = (name: string, value: unknown): void => {
    writeFileSync(join(OUT, name), JSON.stringify(value, null, 2));
  };
  write('entities.json', table(generatedAt, entities));
  write('observations.json', table(generatedAt, observations));
  write('changes.json', table(generatedAt, changes));
  write('events.json', table(generatedAt, events));

  const manifest: ChangeCauseDbManifest = {
    version: VERSION,
    generatedAt,
    sourceHashes: {
      'data/entities.json': sha256File('data/entities.json'),
      'data/kg/nodes.json': sha256File('data/kg/nodes.json'),
      'data/knowledge/temporal-change/temporal-change-facts.json':
        sha256File('data/knowledge/temporal-change/temporal-change-facts.json'),
      'data/knowledge/events/events.json': sha256File(
        'data/knowledge/events/events.json',
      ),
      'data/validation/derivation-eligibility.json': sha256File(
        'data/validation/derivation-eligibility.json',
      ),
    },
    counts: {
      entities: entities.length,
      observations: observations.length,
      changes: changes.length,
      events: events.length,
      change_causes: 0,
      source_evidence: 0,
      narratives: 0,
    },
    notes: [
      'changes reuse K2 temporal-change facts verbatim (ids preserved).',
      'observations: valid_to is the entity display interval (next slice year); terminal observation has valid_to = valid_from.',
      'area_km2 prefers the authoritative K2 pair-fact areas; fallback computed from slice geometry (planar cos(lat) approximation).',
      'centroid_lon/lat are area-weighted planar approximations from slice geometry (display-level only).',
      'derivation_allowed follows data/validation/derivation-eligibility.json (BLOCKED → false).',
      'change_causes/source_evidence/narratives are populated by the enrichment and narrative builders only; never fabricated here.',
    ],
  };
  write('manifest.json', manifest);

  console.log(
    `change-cause DB: ${entities.length} entities, ${observations.length} observations, ${changes.length} changes, ${events.length} events`,
  );
}

main();
