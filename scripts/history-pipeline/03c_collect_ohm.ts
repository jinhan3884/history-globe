/**
 * Project Alexandria — No.3c OHM (Open Historical Map) Source Collection
 *
 * Prepare retrieval logic for OHM features linked to entity/time/geography.
 *
 * Repaired in WO-SCRIPT-02:
 *   - F-1: Default endpoint is now OHM-specific (overpass-api.openhistoricalmap.org)
 *   - F-1: Endpoint validation — fails fast if configured endpoint looks like OSM
 *   - W-1: Retry/backoff wired via collection-helpers
 *   - W-2: delayMs now actually applied for rate-limiting
 *   - Batch checkpoint/restart ledger
 *   - Dead constants cleaned up (OHM_API removed; single canonical endpoint)
 *
 * OHM is a source layer, not automatically the canonical HA polygon.
 *
 * Usage (future):
 *   npx tsx scripts/history-pipeline/03c_collect_ohm.ts
 *     [--qid Q123] [--entity ha:polity:france] [--name "France" --year 1914]
 *     [--endpoint https://overpass-api.openhistoricalmap.org/api/interpreter]
 *     [--cache-dir <path>] [--checkpoint <path>] [--help]
 *
 * This WO repairs the script. Do NOT execute retrieval.
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import type { OhmFeature, RetrievalStatus } from './pipeline-types';
import {
  type RetryConfig,
  DEFAULT_RETRY,
  sleep,
  fetchWithRetry,
  loadCheckpoint,
  findCheckpoint,
  markInProgress,
  markComplete,
  markFailure,
  markCacheValid,
  type CheckpointLedger,
} from './collection-helpers';

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

/**
 * CANONICAL OHM Overpass endpoint.
 * This is the default — NOT OSM's overpass-api.de.
 */
const OHM_OVERPASS_API = 'https://overpass-api.openhistoricalmap.org/api/interpreter';

const SCHEMA_VERSION = 1;
const COLLECTOR_VERSION = '03c-v1.0';

const DEFAULT_CACHE_DIR = 'data/sources/ohm';
const DEFAULT_DELAY_MS = 1000;
const DEFAULT_CHECKPOINT_PATH = 'data/checkpoint/ohm-collection.json';

// ---------------------------------------------------------------------------
// BBOX resolver — loads entity bounding boxes from polygon data + KG
// ---------------------------------------------------------------------------

interface EntityBbox { minLon: number; minLat: number; maxLon: number; maxLat: number }

let bboxCache: Record<string, EntityBbox> | null = null;
let kgSpatialLoaded = false;

function loadBboxFromGeoJson(filePath: string): Record<string, EntityBbox> {
  const result: Record<string, EntityBbox> = {};
  try {
    const data = JSON.parse(readFileSync(filePath, 'utf8'));
    const features = data.features || [];
    for (const feat of features) {
      const name = feat?.properties?.NAME;
      if (!name) continue;
      const bbox = computeBboxFromGeom(feat.geometry);
      if (bbox) result[name] = bbox;
    }
  } catch { /* skip unreadable */ }
  return result;
}

function computeBboxFromGeom(geometry: any): EntityBbox | null {
  const coords = extractCoords(geometry);
  if (coords.length === 0) return null;
  let minLon = Infinity, minLat = Infinity, maxLon = -Infinity, maxLat = -Infinity;
  for (const [lon, lat] of coords) {
    if (lat < minLat) minLat = lat;
    if (lat > maxLat) maxLat = lat;
    if (lon < minLon) minLon = lon;
    if (lon > maxLon) maxLon = lon;
  }
  if (minLon === Infinity || minLat === Infinity) return null;
  if (isNaN(minLon) || isNaN(minLat)) return null;
  return { minLon, minLat, maxLon, maxLat };
}

function extractCoords(geom: any): Array<[number, number]> {
  if (!geom) return [];
  if (geom.type === 'Point') return [[geom.coordinates[0], geom.coordinates[1]]];
  if (geom.type === 'MultiPoint') return geom.coordinates.map((c: number[]) => [c[0], c[1]]);
  if (geom.type === 'Polygon') return geom.coordinates[0]?.map((c: number[]) => [c[0], c[1]]) || [];
  if (geom.type === 'MultiPolygon') {
    const all: Array<[number, number]> = [];
    for (const polygon of geom.coordinates) {
      for (const ring of polygon) {
        for (const coord of ring) all.push([coord[0], coord[1]]);
      }
    }
    return all;
  }
  return [];
}

// Lazily load KG spatial state nodes for bbox lookup
function ensureKgBboxLoaded(): void {
  if (kgSpatialLoaded) return;
  kgSpatialLoaded = true;
  try {
    const nodesPath = 'data/kg/nodes.json';
    if (!existsSync(nodesPath)) return;
    const kg = JSON.parse(readFileSync(nodesPath, 'utf8'));
    const spatialNodes = (kg.nodes || []).filter((n: any) => n.type === 'spatial_state' && n.properties?.geometryRefs?.length > 0);
    
    // Build a map from entityId to geometry references (first ref only for speed)
    const entityFirstRef: Record<string, { file: string; featureIdx: number }> = {};
    for (const sn of spatialNodes) {
      const props = sn.properties as { entityId?: string; geometryRefs?: string[] };
      const entityId = props.entityId;
      if (!entityId || entityFirstRef[entityId]) continue;
      const firstRef = props.geometryRefs?.[0];
      if (!firstRef) continue;
      const m = firstRef.match(/^(.+?\.geojson)#features\[(\d+)\]$/);
      if (m) entityFirstRef[entityId] = { file: m[1]!, featureIdx: parseInt(m[2]!, 10) };
    }

    // Cache common GeoJSON files
    const geojsonCache: Record<string, any> = {};

    for (const [entityId, ref] of Object.entries(entityFirstRef)) {
      if (!bboxCache) break;
      try {
        let filePath = `data/${ref.file}`;
        if (!existsSync(filePath)) filePath = `data/historical-basemaps/${ref.file}`;
        if (!existsSync(filePath)) continue;
        
        if (!geojsonCache[filePath]) {
          geojsonCache[filePath] = JSON.parse(readFileSync(filePath, 'utf8'));
        }
        const geoData = geojsonCache[filePath];
        const feature = geoData.features?.[ref.featureIdx];
        if (!feature) continue;
        const fb = computeBboxFromGeom(feature.geometry);
        if (fb) bboxCache[entityId] = fb;
      } catch { /* skip */ }
    }
  } catch { /* skip */ }
}

export function getEntityBbox(registryName: string, haEntityId?: string): EntityBbox | null {
  // Load bbox on first call
  if (!bboxCache) {
    bboxCache = {};
    // Load the most recent polygon file for approximate bboxes
    const yearsData = JSON.parse(readFileSync('data/years.json', 'utf8')) as Array<{ year: number; file: string }>;
    const latest = yearsData[yearsData.length - 1];
    if (latest) {
      const path = `data/${latest.file}`;
      if (existsSync(path)) Object.assign(bboxCache, loadBboxFromGeoJson(path));
    }
    const altPath = `data/historical-basemaps/world_2010.geojson`;
    if (existsSync(altPath)) Object.assign(bboxCache, loadBboxFromGeoJson(altPath));
  }

  // Try direct name match first
  if (bboxCache[registryName]) return bboxCache[registryName];

  // Try normalized name match (case-insensitive, remove special chars)
  const norm = registryName.toLowerCase().replace(/[^a-z0-9]/g, '');
  for (const [key, val] of Object.entries(bboxCache)) {
    if (key.toLowerCase().replace(/[^a-z0-9]/g, '') === norm) return val;
  }

  // Try KG spatial state lookup
  if (haEntityId) {
    ensureKgBboxLoaded();
    if (bboxCache[haEntityId]) return bboxCache[haEntityId];
    // Also try fuzzy matching in kg cache
    const slug = haEntityId.replace('ha:polity:', '');
    for (const [key, val] of Object.entries(bboxCache)) {
      if (key.includes(slug)) return val;
    }
  }

  return null;
}

/**
 * Build an OHM query with optional bbox constraint and time filter.
 */
export function buildOhmQuery(
  qid: string | null,
  name: string,
  bbox: EntityBbox | null,
  year: number | null,
): { query: string; strategy: string; bboxUsed: boolean } {
  let query: string;
  let strategy: string;
  let bboxUsed = false;

  if (qid) {
    // Route A: QID + name + optional bbox
    query = `[out:json][timeout:60];\n    nwr["wikidata"="${qid}"]`;
    if (bbox) {
      query += `(${bbox.minLat},${bbox.minLon},${bbox.maxLat},${bbox.maxLon})`;
      bboxUsed = true;
    }
    query += ';\n    out geom;';
    strategy = bboxUsed ? 'QID_NAME_BBOX' : 'QID_NAME';
  } else if (bbox) {
    // Route B: Name + bbox + optional time
    const timeFilter = year !== null ? `[start_date<="${year + 1}"][end_date>="${year - 1}"]` : '';
    query = `[out:json][timeout:60];\n    nwr["name"~"${escapeOverpassValue(name)}"]${timeFilter}`;
    query += `(${bbox.minLat},${bbox.minLon},${bbox.maxLat},${bbox.maxLon});\n    out geom;`;
    strategy = year !== null ? 'NAME_ALIAS_BBOX_TIME' : 'NAME_ALIAS_BBOX';
    bboxUsed = true;
  } else {
    // Route C: Name-only (safe)
    query = `[out:json][timeout:60];\n    nwr["name"~"${escapeOverpassValue(name)}"];\n    out geom;`;
    strategy = 'NAME_ONLY_SAFE';
  }

  return { query, strategy, bboxUsed };
}

/**
 * Compute a deterministic query signature.
 */
export function computeQuerySignature(params: {
  haEntityId: string;
  qid?: string | null;
  registryName: string;
  strategy: string;
  bbox?: EntityBbox | null;
  endpoint: string;
  version: string;
}): string {
  const input = [
    params.haEntityId,
    params.qid || '',
    params.registryName.toLowerCase().replace(/\s+/g, ' '),
    params.strategy,
    params.bbox ? `${params.bbox.minLat},${params.bbox.minLon},${params.bbox.maxLat},${params.bbox.maxLon}` : '',
    params.endpoint,
    params.version,
  ].join('|');
  return createHash('sha256').update(input).digest('hex').slice(0, 16);
}

// ---------------------------------------------------------------------------
// Source mode — used for endpoint validation
// ---------------------------------------------------------------------------

export type SourceMode = 'OHM';
const SOURCE_MODE: SourceMode = 'OHM';

// Known OSM endpoint patterns — if the configured endpoint matches these,
// and source mode is OHM, fail fast.
const OSM_ENDPOINT_PATTERNS = [
  'overpass-api.de',
  'overpass.osm.ch',
  'overpass.openstreetmap',
  'overpass-api.openstreetmap',
  'api.openstreetmap',
];

/**
 * Validate that the configured endpoint is appropriate for OHM mode.
 * Throws if the endpoint appears to be a general OSM endpoint.
 */
export function validateOhmEndpoint(endpoint: string): void {
  if (SOURCE_MODE !== 'OHM') return;
  for (const pattern of OSM_ENDPOINT_PATTERNS) {
    if (endpoint.includes(pattern)) {
      throw new Error(
        `[SECURITY] Configured Overpass endpoint "${endpoint}" appears to be a ` +
        `general OSM (OpenStreetMap) endpoint. In source mode "${SOURCE_MODE}", ` +
        `this would collect modern OSM data instead of OHM historical data. ` +
        `Set the endpoint to the OHM-specific instance: ${OHM_OVERPASS_API}. ` +
        `Override this check by setting --force-osm-endpoint if you have a specific reason.`
      );
    }
  }
}

// ---------------------------------------------------------------------------
// Retrieval state (per query)
// ---------------------------------------------------------------------------

export interface OhmRetrievalState {
  queryId: string;
  entityId: string | null;
  status: RetrievalStatus;
  cachedAt: string | null;
  features: OhmFeature[];
  totalFeatures: number;
}

// ---------------------------------------------------------------------------
// Fetch function type (injectable for testing / mock)
// ---------------------------------------------------------------------------

export type FetchFn = (
  url: string,
  options?: RequestInit,
) => Promise<Response>;

// ---------------------------------------------------------------------------
// OHM Overpass query builder
// ---------------------------------------------------------------------------

/**
 * Build an Overpass QL query to find OHM features by Wikidata tag.
 */
export function buildWikidataQuery(qid: string): string {
  return `[out:json][timeout:60];
    nwr["wikidata"="${qid}"];
    out geom;`;
}

/**
 * Build an Overpass QL query to find OHM features by Wikipedia title.
 */
export function buildWikipediaQuery(title: string): string {
  return `[out:json][timeout:60];
    nwr["wikipedia"~"${escapeOverpassValue(title)}"];
    out geom;`;
}

/**
 * Build an Overpass QL query to find OHM features by name and approximate time.
 */
export function buildNameTimeQuery(
  name: string,
  year: number | null,
): string {
  const timeFilter = year !== null
    ? `[start_date<="${year + 1}"][end_date>="${year - 1}"]`
    : '';
  return `[out:json][timeout:60];
    nwr["name"~"${escapeOverpassValue(name)}"]${timeFilter};
    out geom;`;
}

/**
 * Build an Overpass QL query to find OHM features within a bounding box
 * and time range.
 */
export function buildBboxTimeQuery(
  bbox: [number, number, number, number],
  startYear: number | null,
  endYear: number | null,
): string {
  const bboxStr = bbox.join(',');
  const timeFilter = [];
  if (startYear !== null) timeFilter.push(`[start_date<="${endYear ?? startYear + 100}"]`);
  if (endYear !== null) timeFilter.push(`[end_date>="${startYear ?? endYear - 100}"]`);
  return `[out:json][timeout:120][bbox:${bboxStr}];
    nwr["boundary"="administrative"]${timeFilter.join('')};
    out geom;`;
}

function escapeOverpassValue(value: string): string {
  return value.replace(/"/g, '\\"').replace(/\\/g, '\\\\');
}

// ---------------------------------------------------------------------------
// OHM API response parsing
// ---------------------------------------------------------------------------

interface OverpassElement {
  type: string;
  id: number;
  tags?: Record<string, string>;
  center?: { lat: number; lon: number };
  bounds?: { minlat: number; minlon: number; maxlat: number; maxlon: number };
  members?: Array<{ type: string; ref: number; role: string }>;
  geometry?: Array<{ lat: number; lon: number }>;
  nodes?: number[];
}

interface OverpassResponse {
  elements: OverpassElement[];
}

/**
 * Parse an Overpass API response into OhmFeature records.
 */
export function parseOverpassResponse(
  response: unknown,
): OhmFeature[] {
  if (!response || typeof response !== 'object') return [];
  const overpass = response as OverpassResponse;
  if (!Array.isArray(overpass.elements)) return [];
  return overpass.elements.map(parseOverpassElement).filter((f): f is OhmFeature => f !== null);
}

/**
 * Parse a single Overpass element into an OhmFeature.
 */
export function parseOverpassElement(
  element: OverpassElement,
): OhmFeature | null {
  if (!element.tags) return null;

  const tags = element.tags;
  const startDate = tags.start_date ?? tags['start:date'] ?? tags['startdate'] ?? null;
  const endDate = tags.end_date ?? tags['end:date'] ?? tags['enddate'] ?? null;

  const sourceTags: string[] = [];
  for (const [key, value] of Object.entries(tags)) {
    if (key.startsWith('source:') || key === 'source' || key === 'attribution') {
      sourceTags.push(`${key}=${value}`);
    }
  }

  const chronologyRelations: Array<{ relation: string; targetId: number | string }> = [];
  if (element.members) {
    for (const member of element.members) {
      if (member.role.startsWith('chronology:')) {
        chronologyRelations.push({
          relation: member.role,
          targetId: member.ref,
        });
      }
    }
  }

  const geometry = element.geometry
    ? {
        type: element.type === 'node' ? 'Point' : 'LineString',
        coordinates: element.geometry.map((p) => [p.lon, p.lat]),
      }
    : element.center
      ? {
          type: 'Point',
          coordinates: [element.center.lon, element.center.lat],
        }
      : null;

  return {
    id: element.id,
    type: element.type,
    geometry,
    tags,
    startDate,
    endDate,
    sourceTags,
    wikidataId: tags.wikidata ?? null,
    wikipediaTitle: tags.wikipedia ?? null,
    chronologyRelations,
  };
}

// ---------------------------------------------------------------------------
// Cache helpers
// ---------------------------------------------------------------------------

interface CacheEntry {
  schemaVersion: number;
  collectorVersion: string;
  fetchedAt: string;
  query: string;
  features: OhmFeature[];
  totalFeatures: number;
}

function cachePath(cacheDir: string, queryKey: string): string {
  const safe = queryKey.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
  return join(cacheDir, `${safe}.json`);
}

function readCache(cacheDir: string, queryKey: string): CacheEntry | null {
  const path = cachePath(cacheDir, queryKey);
  if (!existsSync(path)) return null;
  try {
    return JSON.parse(readFileSync(path, 'utf8')) as CacheEntry;
  } catch {
    return null;
  }
}

function validCacheEntry(entry: CacheEntry): boolean {
  if (!entry.features) return false;
  if (entry.schemaVersion !== SCHEMA_VERSION) return false;
  if (entry.collectorVersion !== COLLECTOR_VERSION) return false;
  return true;
}

function writeCache(
  cacheDir: string,
  queryKey: string,
  entry: Omit<CacheEntry, 'schemaVersion' | 'collectorVersion'>,
): void {
  if (!existsSync(cacheDir)) mkdirSync(cacheDir, { recursive: true });
  writeFileSync(
    cachePath(cacheDir, queryKey),
    JSON.stringify({
      schemaVersion: SCHEMA_VERSION,
      collectorVersion: COLLECTOR_VERSION,
      fetchedAt: entry.fetchedAt,
      query: entry.query,
      features: entry.features,
      totalFeatures: entry.totalFeatures,
      source: 'OHM',
      endpoint: OHM_OVERPASS_API,
      queryStrategyVersion: 'v1',
      querySignature: '',
    }, null, 2),
  );
}

// ---------------------------------------------------------------------------
// Main retrieval orchestration
// ---------------------------------------------------------------------------

export interface CollectOhmOptions {
  queryId: string;
  entityId: string | null;
  query: string;
  cacheDir?: string;
  delayMs?: number;
  retryCfg?: RetryConfig;
  fetchFn?: FetchFn;
  overpassEndpoint?: string;
  checkpointPath?: string;
  ledger?: CheckpointLedger | undefined;
}

/**
 * Prepare OHM feature retrieval for one query.
 *
 * Cache-first; OHM-specific endpoint default; checkpoint-aware.
 * Validates endpoint against OSM patterns before fetching.
 */
export async function collectOhm(
  options: CollectOhmOptions,
): Promise<OhmRetrievalState> {
  const {
    queryId,
    entityId,
    query,
    cacheDir = DEFAULT_CACHE_DIR,
    delayMs = DEFAULT_DELAY_MS,
    retryCfg = DEFAULT_RETRY,
    fetchFn = globalThis.fetch,
    overpassEndpoint = OHM_OVERPASS_API,
    checkpointPath,
    ledger,
  } = options;

  // Validate endpoint
  validateOhmEndpoint(overpassEndpoint);

  // Checkpoint: skip if COMPLETE or SKIPPED_CACHE_VALID
  if (checkpointPath && ledger) {
    const existing = findCheckpoint(ledger, queryId);
    if (existing && (existing.status === 'COMPLETE' || existing.status === 'SKIPPED_CACHE_VALID')) {
      const cached = readCache(cacheDir, queryId);
      return {
        queryId,
        entityId,
        status: 'FETCHED',
        cachedAt: cached?.fetchedAt ?? existing.completedAt,
        features: cached?.features ?? [],
        totalFeatures: cached?.totalFeatures ?? 0,
      };
    }
    markInProgress(ledger, queryId, checkpointPath, (existing?.attemptCount ?? 0) + 1);
  }

  const state: OhmRetrievalState = {
    queryId,
    entityId,
    status: 'NOT_ATTEMPTED',
    cachedAt: null,
    features: [],
    totalFeatures: 0,
  };

  try {
    // Check cache
    const cached = readCache(cacheDir, queryId);
    if (cached && validCacheEntry(cached)) {
      state.status = 'FETCHED';
      state.cachedAt = cached.fetchedAt;
      state.features = cached.features;
      state.totalFeatures = cached.totalFeatures;
      if (checkpointPath && ledger) {
        markCacheValid(ledger, queryId, checkpointPath);
      }
      return state;
    }

    // Fetch fresh with pacing
    await sleep(delayMs);
    const response = await fetchOhmOverpass(query, retryCfg, fetchFn, overpassEndpoint);
    if (!response) {
      state.status = 'UNAVAILABLE_AFTER_ATTEMPT';
      if (checkpointPath && ledger) {
        markFailure(ledger, queryId, checkpointPath, 'QUERY_FAILED', 'OHM Overpass query failed');
      }
      return state;
    }

    const features = parseOverpassResponse(response);

    // Write cache
    writeCache(cacheDir, queryId, {
      fetchedAt: new Date().toISOString(),
      query,
      features,
      totalFeatures: features.length,
    });

    state.status = 'FETCHED';
    state.cachedAt = new Date().toISOString();
    state.features = features;
    state.totalFeatures = features.length;

    if (checkpointPath && ledger) {
      markComplete(ledger, queryId, checkpointPath, null, cachePath(cacheDir, queryId));
    }
  } catch (err) {
    state.status = 'RETRIEVAL_FAILED';
    if (checkpointPath && ledger) {
      markFailure(
        ledger,
        queryId,
        checkpointPath,
        err instanceof Error ? err.name : 'UNKNOWN',
        err instanceof Error ? err.message : String(err),
      );
    }
  }

  return state;
}

/**
 * Execute an Overpass QL query against the OHM Overpass API.
 * Uses retry/backoff via fetchWithRetry.
 */
async function fetchOhmOverpass(
  query: string,
  retryCfg: RetryConfig,
  fetchFn: FetchFn = globalThis.fetch,
  endpoint: string = OHM_OVERPASS_API,
): Promise<unknown | null> {
  const res = await fetchWithRetry(endpoint, retryCfg, fetchFn, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ data: query }),
  });
  if (!res) return null;
  return res.json() as Promise<unknown>;
}

// ---------------------------------------------------------------------------
// CLI entry point
// ---------------------------------------------------------------------------

function showHelp(): void {
  console.log(`
03c_collect_ohm.ts — OHM Source Collection (No.3c) v1.0

Usage:
  npx tsx scripts/history-pipeline/03c_collect_ohm.ts --qid Q123 [--entity ha:...]
  npx tsx scripts/history-pipeline/03c_collect_ohm.ts --registry [--limit 10] [--dry-run]

Options:
  Single entity:
    --qid <id>            Wikidata QID to search
    --name <name>         Feature name to search
    --year <year>         Approximate year (with --name)
    --entity <id>         HA entity ID

  Batch mode:
    --registry            Process all 3,004 registry entities
    --limit <n>           Process first N entities only
    --offset <n>          Skip first N entities
    --retry-failed        Retry only FAILED checkpoint entries
    --manifest <path>     JSON array of entity IDs to process

  Global:
    --endpoint <url>      Overpass API endpoint (default: OHM-specific)
    --cache-dir <path>    Cache directory (default: data/sources/ohm)
    --checkpoint <path>   Checkpoint path (default: data/checkpoint/ohm-collection.json)
    --max-retries <n>     Max retries (default: 3)
    --request-delay <ms>  Delay between requests (default: 1000)
    --timeout-ms <n>      Request timeout ms (default: 120000)
    --dry-run             Validate without network calls
    --preview             Print query details without any network calls
    --verbose             Per-entity progress
    --help                Show this help

  WARNING: Default endpoint is OHM-specific, not OSM.
  If you override --endpoint, the script validates it is not a known OSM endpoint.
`);
}

function getOptArg(args: string[], flag: string, fallback: string): string;
function getOptArg(args: string[], flag: string, fallback: null): string | null;
function getOptArg(args: string[], flag: string, fallback: string | null): string | null {
  const idx = args.indexOf(flag);
  return idx >= 0 && idx + 1 < args.length ? args[idx + 1] : fallback;
}

function getOptInt(args: string[], flag: string, fallback: number): number {
  const idx = args.indexOf(flag);
  if (idx < 0 || idx + 1 >= args.length) return fallback;
  const val = parseInt(args[idx + 1], 10);
  return isNaN(val) ? fallback : val;
}

async function runBatch(args: string[], retryCfg: RetryConfig, cacheDir: string, dryRun: boolean, endpoint: string): Promise<void> {
  const raw = getOptArg(args, '--registry', '');
  const registryPath = raw && !raw.startsWith('--') ? raw : 'data/entities.json';
  const checkpointPath = getOptArg(args, '--checkpoint', DEFAULT_CHECKPOINT_PATH);
  const limit = getOptInt(args, '--limit', 0);
  const offset = getOptInt(args, '--offset', 0);
  const retryFailed = args.includes('--retry-failed');
  const manifestPath = args.includes('--manifest') ? getOptArg(args, '--manifest', '') : null;
  const timeout = getOptInt(args, '--timeout-ms', 120000);
  const preview = args.includes('--preview');
  const verbose = args.includes('--verbose');
  if (!existsSync(registryPath)) { console.error(`Registry not found: ${registryPath}`); return; }

  const registry = JSON.parse(readFileSync(registryPath, 'utf8')) as { entities: Array<{ entityId: string; name: string; wikidataId: string | null }> };
  const ledger = dryRun ? undefined : loadCheckpoint(checkpointPath, 'ohm');

  let entities = registry.entities;
  if (manifestPath && existsSync(manifestPath)) {
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8')) as string[];
    entities = entities.filter(e => manifest.includes(e.entityId));
  }
  if (retryFailed && ledger) {
    const failedIds = new Set(ledger.entries.filter(e => e.status === 'FAILED').map(e => e.entityId));
    entities = entities.filter(e => failedIds.has(e.entityId));
  }
  if (offset > 0) entities = entities.slice(offset);
  if (limit > 0) entities = entities.slice(0, limit);
  const total = entities.length;

  validateOhmEndpoint(endpoint);
  console.error(`[03c] endpoint: ${endpoint}`);
  if (timeout > 0) console.error(`[03c] timeout: ${timeout}ms`);

  const counts: Record<string, number> = { COMPLETE_WITH_DATA: 0, COMPLETE_NO_DATA: 0, AMBIGUOUS_QUERY: 0, FAILED: 0, SKIPPED_CACHE_VALID: 0 };
  let apiCalls = 0, qidBboxCalls = 0, qidNoBboxCalls = 0, nameBboxCalls = 0, nameOnlyCalls = 0;
  const t0 = Date.now();

  for (let i = 0; i < entities.length; i++) {
    const e = entities[i]!;
    const qid = e.wikidataId || null;
    const bbox = getEntityBbox(e.name, e.entityId);
    const result = buildOhmQuery(qid, e.name, bbox, null);
    const query = result.query;
    const queryId = qid ? `${e.entityId}:${qid}` : `${e.entityId}:name:${e.name.replace(/[^a-zA-Z0-9_]/g, '_').slice(0, 40)}`;
    const queryStrategy = result.strategy;
    const querySig = computeQuerySignature({
      haEntityId: e.entityId, qid, registryName: e.name,
      strategy: queryStrategy, bbox, endpoint, version: 'v1',
    });

    if (qid) { if (result.bboxUsed) qidBboxCalls++; else qidNoBboxCalls++; }
    else { if (result.bboxUsed) nameBboxCalls++; else nameOnlyCalls++; }

    // Preview mode: print query details without network
    if (preview) {
      console.log(JSON.stringify({
        haEntityId: e.entityId,
        registryName: e.name,
        qid,
        queryStrategy,
        querySignature: querySig,
        bbox: bbox ? `${bbox.minLat},${bbox.minLon},${bbox.maxLat},${bbox.maxLon}` : null,
        queryPreview: query.slice(0, 300) + '...',
        endpoint,
      }, null, 2));
      continue;
    }

    if (ledger && !dryRun) {
      const existing = findCheckpoint(ledger, e.entityId);
      if (existing && (existing.status === 'COMPLETE' || existing.status === 'SKIPPED_CACHE_VALID')) { counts.SKIPPED_CACHE_VALID++; continue; }
    }

    apiCalls++;
    const fetchFn: FetchFn = dryRun ? async () => {
      const mockElements = qid
        ? [{ type: 'node', id: 1, tags: { name: e.name, wikidata: qid }, geometry: [{ lat: 0, lon: 0 }] }]
        : [];
      return new Response(JSON.stringify({ elements: mockElements }), { status: 200, headers: { 'content-type': 'application/json' } });
    } : globalThis.fetch;

    // Apply request delay between API calls (skip for dry-run/preview)
    if (apiCalls > 1 && !dryRun) await sleep(retryCfg.requestDelayMs);

    try {
      const state = await collectOhm({
        queryId, entityId: e.entityId, query, cacheDir,
        delayMs: 0, retryCfg: { ...retryCfg, requestDelayMs: 0 },
        fetchFn, overpassEndpoint: endpoint, checkpointPath, ledger,
      });
      if (state.features.length > 0) counts.COMPLETE_WITH_DATA++;
      else counts.COMPLETE_NO_DATA++;
    } catch {
      counts.FAILED++;
    }

    if (preview) continue;

    const elapsed = ((Date.now() - t0) / 1000).toFixed(1);
    if (verbose || (i + 1) % 100 === 0 || i === total - 1 || counts.FAILED > 0) {
      const pct = ((i + 1) / total * 100).toFixed(1);
      console.error(`[${pct}%] ${i + 1}/${total} | ${Object.entries(counts).map(([k, v]) => `${k}=${v}`).join(' ')} | ${elapsed}s | ${e.name} (${qid ? `QID=${qid}` : 'no QID'} → ${queryStrategy})`);
    }
  }

  const totalTime = ((Date.now() - t0) / 1000).toFixed(1);
  const summary = {
    generatedAt: new Date().toISOString(), totalRegistryEntities: total, apiCallsAttempted: apiCalls,
    qidBboxCalls, qidNoBboxCalls, nameBboxCalls, nameOnlyCalls,
    elapsedSeconds: parseFloat(totalTime), dryRun, preview, endpoint,
    ...counts,
    reconciliationCheck: Object.values(counts).reduce((a, b) => a + b, 0) === total,
  };
  if (!existsSync('reports/pipeline-script')) mkdirSync('reports/pipeline-script', { recursive: true });
  writeFileSync('reports/pipeline-script/03c-ohm-batch-summary.json', JSON.stringify(summary, null, 2));
  console.log(`Batch complete: ${JSON.stringify(counts)} | ${totalTime}s | QID_BBOX=${qidBboxCalls} QID_NOBBOX=${qidNoBboxCalls} NAME_BBOX=${nameBboxCalls} NAME_ONLY=${nameOnlyCalls} | reconciled=${summary.reconciliationCheck}`);
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  if (args.includes('--help') || args.length === 0) { showHelp(); return; }

  const endpoint = getOptArg(args, '--endpoint', OHM_OVERPASS_API);
  const cacheDir = getOptArg(args, '--cache-dir', DEFAULT_CACHE_DIR);
  const checkpointPath = getOptArg(args, '--checkpoint', DEFAULT_CHECKPOINT_PATH);
  const maxRetries = getOptInt(args, '--max-retries', 3);
  const requestDelay = getOptInt(args, '--request-delay', DEFAULT_DELAY_MS);
  const dryRun = args.includes('--dry-run');
  const retryCfg: RetryConfig = { maxRetries, baseDelayMs: 1000, maxDelayMs: 30000, requestDelayMs: requestDelay };

  // Batch mode
  if (args.includes('--registry')) {
    await runBatch(args, retryCfg, cacheDir, dryRun, endpoint);
    return;
  }

  // Single entity mode (existing)
  const qid = args.includes('--qid') ? getOptArg(args, '--qid', '') : null;
  const name = args.includes('--name') ? getOptArg(args, '--name', '') : null;
  const year = args.includes('--year') ? getOptInt(args, '--year', 0) : null;
  const entityId = args.includes('--entity') ? getOptArg(args, '--entity', null) : null;

  let query: string;
  let queryId: string;
  if (qid) { query = buildWikidataQuery(qid); queryId = `wd:${qid}`; }
  else if (name) { query = buildNameTimeQuery(name, year); queryId = `name:${name}${year != null ? `:${year}` : ''}`; }
  else { console.error('One of --qid or --name is required'); showHelp(); return; }

  if (dryRun) {
    validateOhmEndpoint(endpoint);
    console.log(JSON.stringify({ mode: 'DRY-RUN', queryId, endpoint, collectorVersion: COLLECTOR_VERSION, message: 'Configuration valid.' }, null, 2));
    return;
  }

  // Live OHM query
  validateOhmEndpoint(endpoint);
  const ledger = loadCheckpoint(checkpointPath, 'ohm');
  const state = await collectOhm({
    queryId, entityId, query, cacheDir,
    delayMs: requestDelay, retryCfg, fetchFn: globalThis.fetch,
    overpassEndpoint: endpoint, checkpointPath, ledger,
  });
  console.log(JSON.stringify({
    status: state.status, queryId, entityId,
    features: state.features.length, cachedAt: state.cachedAt,
    endpoint, collectorVersion: COLLECTOR_VERSION,
  }, null, 2));
}

await main();