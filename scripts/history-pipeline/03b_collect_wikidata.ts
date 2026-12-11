/**
 * Project Alexandria — No.3b Wikidata Source Collection
 *
 * Prepare cache-first, resumable Wikidata entity retrieval for the
 * historical-data pipeline.
 *
 * Repaired in WO-SCRIPT-02:
 *   - W-1: Retry/backoff wired via collection-helpers fetchWithRetry
 *   - W-2: delayMs now actually applied for rate-limiting
 *   - Batch checkpoint/restart ledger
 *   - Existing cache-first + revision-dedup preserved
 *   - No PID whitelist for historical content
 *
 * Usage (future):
 *   npx tsx scripts/history-pipeline/03b_collect_wikidata.ts
 *     [--qid Q123] [--entity ha:polity:france] [--cache-dir <path>]
 *     [--checkpoint <path>] [--max-retries 3] [--request-delay 200] [--help]
 *
 * This WO repairs the script. Do NOT execute retrieval.
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
const SCRIPT_PATH = fileURLToPath(import.meta.url);
import type { RetrievalStatus, WikidataEntitySnapshot } from './pipeline-types';
import {
  type RetryConfig,
  DEFAULT_RETRY,
  fetchWithRetry,
  sleep,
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

const DEFAULT_CACHE_DIR = 'data/sources/wikidata';
const WIKIDATA_API = 'https://www.wikidata.org/w/api.php';
const WIKIDATA_ENTITY_API = 'https://www.wikidata.org/wiki/Special:EntityData';
const DEFAULT_DELAY_MS = 200;
const DEFAULT_CHECKPOINT_PATH = 'data/checkpoint/wikidata-collection.json';

const SCHEMA_VERSION = 2;
const COLLECTOR_VERSION = '03b-v1.0';
const UA = 'HistoryAtlas/1.0 (research pipeline; https://historyatlas.net)';

// ---------------------------------------------------------------------------
// Retrieval state (per entity / QID)
// ---------------------------------------------------------------------------

export interface WikidataRetrievalState {
  qid: string;
  entityId: string | null;
  status: RetrievalStatus;
  cachedRevision: string | null;
  retrievedAt: string | null;
  snapshot: WikidataEntitySnapshot | null;
}

// ---------------------------------------------------------------------------
// Fetch function type (injectable for testing / mock)
// ---------------------------------------------------------------------------

export type FetchFn = (
  url: string,
  options?: RequestInit,
) => Promise<Response>;

// ---------------------------------------------------------------------------
// Wikidata API helpers
// ---------------------------------------------------------------------------

/**
 * Fetch a Wikidata entity document via the wbgetentities API.
 * Returns null when the QID does not exist.
 */
export async function fetchWikidataEntity(
  qid: string,
  retryCfg: RetryConfig = DEFAULT_RETRY,
  fetchFn: FetchFn = globalThis.fetch,
): Promise<Record<string, unknown> | null> {
  const url = `${WIKIDATA_API}?action=wbgetentities&ids=${qid}&format=json&props=claims|labels|descriptions|sitelinks&languages=en`;
  const res = await fetchWithRetry(url, retryCfg, fetchFn, { headers: { 'User-Agent': UA } });
  if (!res) return null;
  const data = (await res.json()) as {
    entities?: Record<string, unknown>;
  };
  const entity = data.entities?.[qid];
  if (!entity) return null;
  return entity as Record<string, unknown>;
}

/**
 * Fetch a Wikidata entity in JSON format via the Special:EntityData endpoint.
 */
export async function fetchEntityData(
  qid: string,
  format: string = 'json',
  retryCfg: RetryConfig = DEFAULT_RETRY,
  fetchFn: FetchFn = globalThis.fetch,
): Promise<Record<string, unknown> | null> {
  const url = `${WIKIDATA_ENTITY_API}/${qid}.${format}`;
  const res = await fetchWithRetry(url, retryCfg, fetchFn, { headers: { 'User-Agent': UA } });
  if (!res) return null;
  return (await res.json()) as Record<string, unknown>;
}

/**
 * Extract revision/version info from a wbgetentities response.
 */
export function extractRevision(
  entity: Record<string, unknown>,
): string | null {
  if ('lastrevid' in entity && typeof entity.lastrevid === 'number') {
    return entity.lastrevid.toString();
  }
  return null;
}

/**
 * Extract labels from a Wikidata entity document.
 */
export function extractLabels(
  entity: Record<string, unknown>,
  _lang: string = 'en',
): Record<string, { value: string }> {
  if ('labels' in entity && typeof entity.labels === 'object' && entity.labels !== null) {
    return entity.labels as Record<string, { value: string }>;
  }
  return {};
}

/**
 * Extract descriptions from a Wikidata entity document.
 */
export function extractDescriptions(
  entity: Record<string, unknown>,
  _lang: string = 'en',
): Record<string, { value: string }> {
  if ('descriptions' in entity && typeof entity.descriptions === 'object' && entity.descriptions !== null) {
    return entity.descriptions as Record<string, { value: string }>;
  }
  return {};
}

/**
 * Extract claims from a Wikidata entity document.
 */
export function extractClaims(
  entity: Record<string, unknown>,
): Record<string, unknown[]> {
  if ('claims' in entity && typeof entity.claims === 'object' && entity.claims !== null) {
    return entity.claims as Record<string, unknown[]>;
  }
  return {};
}

/**
 * Extract sitelinks from a Wikidata entity document.
 */
export function extractSitelinks(
  entity: Record<string, unknown>,
): Record<string, { site: string; title: string }> {
  if ('sitelinks' in entity && typeof entity.sitelinks === 'object' && entity.sitelinks !== null) {
    return entity.sitelinks as Record<string, { site: string; title: string }>;
  }
  return {};
}

/**
 * Parse temporal qualifiers from a claim.
 * Handles P580 (start time), P582 (end time), P585 (point in time).
 */
export function parseTemporalQualifiers(
  qualifiers: Record<string, unknown[]> | undefined,
): {
  startTime: string | null;
  endTime: string | null;
  pointInTime: string | null;
} {
  const result = {
    startTime: null as string | null,
    endTime: null as string | null,
    pointInTime: null as string | null,
  };

  if (!qualifiers) return result;

  const startSnaks = qualifiers['P580'] as
    | Array<{ datavalue?: { value?: { time?: string } } }>
    | undefined;
  if (startSnaks?.[0]?.datavalue?.value?.time) {
    result.startTime = startSnaks[0].datavalue.value.time;
  }

  const endSnaks = qualifiers['P582'] as
    | Array<{ datavalue?: { value?: { time?: string } } }>
    | undefined;
  if (endSnaks?.[0]?.datavalue?.value?.time) {
    result.endTime = endSnaks[0].datavalue.value.time;
  }

  const pointSnaks = qualifiers['P585'] as
    | Array<{ datavalue?: { value?: { time?: string } } }>
    | undefined;
  if (pointSnaks?.[0]?.datavalue?.value?.time) {
    result.pointInTime = pointSnaks[0].datavalue.value.time;
  }

  return result;
}

/**
 * Extract linked entity QIDs from a claim value.
 */
export function extractLinkedEntities(
  claim: Record<string, unknown>,
): string[] {
  const mainsnak = claim.mainsnak;
  if (!mainsnak || typeof mainsnak !== 'object') return [];
  const dv = (mainsnak as Record<string, unknown>).datavalue;
  if (!dv || typeof dv !== 'object') return [];
  const dvRecord = dv as Record<string, unknown>;
  if (dvRecord.type !== 'wikibase-entityid') return [];
  const val = dvRecord.value;
  if (!val || typeof val !== 'object') return [];
  const id = (val as Record<string, unknown>).id;
  return typeof id === 'string' ? [id] : [];
}

// ---------------------------------------------------------------------------
// Cache helpers
// ---------------------------------------------------------------------------

interface CacheEntry {
  schemaVersion: number;
  collectorVersion: string;
  revision: string | null;
  fetchedAt: string;
  snapshot: WikidataEntitySnapshot;
}

function cachePath(cacheDir: string, qid: string): string {
  return join(cacheDir, `${qid}.json`);
}

function readCache(cacheDir: string, qid: string): CacheEntry | null {
  const path = cachePath(cacheDir, qid);
  if (!existsSync(path)) return null;
  try {
    return JSON.parse(readFileSync(path, 'utf8')) as CacheEntry;
  } catch {
    return null;
  }
}

function validCacheEntry(entry: CacheEntry): boolean {
  if (!entry.snapshot) return false;
  if (entry.schemaVersion !== SCHEMA_VERSION) return false;
  if (entry.collectorVersion !== COLLECTOR_VERSION) return false;
  return true;
}

function writeCache(cacheDir: string, qid: string, entry: CacheEntry): void {
  if (!existsSync(cacheDir)) mkdirSync(cacheDir, { recursive: true });
  writeFileSync(cachePath(cacheDir, qid), JSON.stringify({
    schemaVersion: SCHEMA_VERSION,
    collectorVersion: COLLECTOR_VERSION,
    revision: entry.revision,
    fetchedAt: entry.fetchedAt,
    snapshot: entry.snapshot,
  }, null, 2));
}

// ---------------------------------------------------------------------------
// Main retrieval orchestration
// ---------------------------------------------------------------------------

export interface CollectWikidataOptions {
  qid: string;
  entityId: string | null;
  cacheDir?: string;
  delayMs?: number;
  retryCfg?: RetryConfig;
  fetchFn?: FetchFn;
  checkpointPath?: string;
  ledger?: CheckpointLedger;
}

/**
 * Prepare Wikidata retrieval for one QID.
 *
 * Cache-first + revision-dedup; checkpoint-aware.
 * delayMs now actually applied for pacing.
 */
export async function collectWikidata(
  options: CollectWikidataOptions,
): Promise<WikidataRetrievalState> {
  const {
    qid,
    entityId,
    cacheDir = DEFAULT_CACHE_DIR,
    delayMs = DEFAULT_DELAY_MS,
    retryCfg = DEFAULT_RETRY,
    fetchFn = globalThis.fetch,
    checkpointPath,
    ledger,
  } = options;

  // Checkpoint: skip if COMPLETE or SKIPPED_CACHE_VALID
  if (checkpointPath && ledger) {
    const ckKey = entityId ?? qid;
    const existing = findCheckpoint(ledger, ckKey);
    if (existing && (existing.status === 'COMPLETE' || existing.status === 'SKIPPED_CACHE_VALID')) {
      return {
        qid,
        entityId,
        status: 'FETCHED',
        cachedRevision: existing.sourceRevision,
        retrievedAt: existing.completedAt,
        snapshot: null,
      };
    }
    markInProgress(ledger, ckKey, checkpointPath, (existing?.attemptCount ?? 0) + 1);
  }

  const state: WikidataRetrievalState = {
    qid,
    entityId,
    status: 'NOT_ATTEMPTED',
    cachedRevision: null,
    retrievedAt: null,
    snapshot: null,
  };

  try {
    // Check cache
const cached = readCache(cacheDir, qid);

    // Fetch fresh with pacing
    await sleep(delayMs);
    const entity = await fetchWikidataEntity(qid, retryCfg, fetchFn);
    if (!entity) {
      state.status = 'UNAVAILABLE_AFTER_ATTEMPT';
      const ckKey = entityId ?? qid;
      if (checkpointPath && ledger) {
        markFailure(ledger, ckKey, checkpointPath, 'QID_NOT_FOUND', `QID ${qid} not found in Wikidata`);
      }
      return state;
    }

    const currentRevision = extractRevision(entity);

    if (cached && validCacheEntry(cached) && currentRevision !== null && cached.revision === currentRevision) {
      state.status = 'FETCHED';
      state.cachedRevision = currentRevision;
      state.retrievedAt = cached.fetchedAt;
      state.snapshot = cached.snapshot;
      const ckKey2 = entityId ?? qid;
      if (checkpointPath && ledger) {
        markCacheValid(ledger, ckKey2, checkpointPath);
      }
      return state;
    }

    // Build snapshot
    const snapshot: WikidataEntitySnapshot = {
      qid,
      labels: extractLabels(entity),
      descriptions: extractDescriptions(entity),
      claims: extractClaims(entity),
      sitelinks: extractSitelinks(entity),
      retrievedAt: new Date().toISOString(),
    };

    // Write cache with current version
    writeCache(cacheDir, qid, {
      schemaVersion: SCHEMA_VERSION,
      collectorVersion: COLLECTOR_VERSION,
      revision: currentRevision,
      fetchedAt: snapshot.retrievedAt,
      snapshot,
    });

    state.status = 'FETCHED';
    state.cachedRevision = currentRevision;
    state.retrievedAt = snapshot.retrievedAt;
    state.snapshot = snapshot;

    if (checkpointPath && ledger) {
      const ckKey3 = entityId ?? qid;
      const revisionStr = currentRevision ?? undefined;
      markComplete(ledger, ckKey3, checkpointPath, currentRevision, cachePath(cacheDir, qid));
    }
  } catch (err) {
    state.status = 'RETRIEVAL_FAILED';
    if (checkpointPath && ledger) {
      const ckKey4 = entityId ?? qid;
      markFailure(
        ledger,
        ckKey4,
        checkpointPath,
        err instanceof Error ? err.name : 'UNKNOWN',
        err instanceof Error ? err.message : String(err),
      );
    }
  }

  return state;
}

// ---------------------------------------------------------------------------
// CLI entry point
// ---------------------------------------------------------------------------

function showHelp(): void {
  console.log(`
03b_collect_wikidata.ts — Wikidata Source Collection (No.3b)

Repaired in WO-SCRIPT-02: retry/backoff + delayMs + batch checkpoint/restart.

Usage:
  npx tsx scripts/history-pipeline/03b_collect_wikidata.ts \\
    --qid Q123 [--entity ha:polity:france] \\
    [--cache-dir data/sources/wikidata] [--checkpoint data/checkpoint/wikidata-collection.json] \\
    [--max-retries 3] [--request-delay 200] [--dry-run]

  Batch mode (reads data/entities.json, collects all with wikidataId):
  npx tsx scripts/history-pipeline/03b_collect_wikidata.ts --registry [--checkpoint <path>] [--dry-run]

Options:
  --qid <id>            Wikidata QID to collect
  --entity <id>         HA entity ID (optional mapping)
  --cache-dir <path>    Cache directory (default: data/sources/wikidata)
  --checkpoint <path>   Checkpoint ledger path (default: data/checkpoint/…)
  --max-retries <n>     Max retry attempts (default: 3)
  --request-delay <ms>  Delay between requests (default: 200)
  --dry-run             Validate and simulate without live API calls
  --help                Show this help
`);
}

function getOptArg(args: string[], flag: string, fallback: string): string {
  const idx = args.indexOf(flag);
  return idx >= 0 && idx + 1 < args.length ? args[idx + 1] : fallback;
}

function getOptInt(args: string[], flag: string, fallback: number): number {
  const idx = args.indexOf(flag);
  if (idx < 0 || idx + 1 >= args.length) return fallback;
  const val = parseInt(args[idx + 1], 10);
  return isNaN(val) ? fallback : val;
}

async function runBatch(args: string[], retryCfg: RetryConfig, cacheDir: string, dryRun: boolean): Promise<void> {
  const raw = getOptArg(args, '--registry', '');
  const registryPath = raw && !raw.startsWith('--') ? raw : 'data/entities.json';
  const checkpointPath = getOptArg(args, '--checkpoint', DEFAULT_CHECKPOINT_PATH);
  const limit = getOptInt(args, '--limit', 0);
  const offset = getOptInt(args, '--offset', 0);
  const retryFailed = args.includes('--retry-failed');
  const manifestPath = args.includes('--manifest') ? getOptArg(args, '--manifest', '') : null;
  const verbose = args.includes('--verbose');
  if (!existsSync(registryPath)) { console.error(`Registry not found: ${registryPath}`); return; }

  const registry = JSON.parse(readFileSync(registryPath, 'utf8')) as { entities: Array<{ entityId: string; name: string; wikidataId: string | null; matchStatus?: string }> };
  const ledger = dryRun ? undefined : loadCheckpoint(checkpointPath, 'wikidata');

  // Handle manifest mode
  let entities = registry.entities;
  if (manifestPath && existsSync(manifestPath)) {
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8')) as string[];
    const manifestSet = new Set(manifest);
    entities = entities.filter(e => manifestSet.has(e.entityId));
  }

  // Handle retry-failed mode
  if (retryFailed && ledger) {
    const failedIds = new Set(ledger.entries.filter(e => e.status === 'FAILED').map(e => e.entityId));
    entities = entities.filter(e => failedIds.has(e.entityId));
    if (entities.length === 0) { console.log('No FAILED entities to retry.'); return; }
  }

  // Apply offset/limit
  if (offset > 0) entities = entities.slice(offset);
  if (limit > 0) entities = entities.slice(0, limit);

  const total = entities.length;
  const fetchFn: FetchFn = dryRun ? async (url) => {
    const fakeQid = url.match(/ids=([A-Z0-9]+)/)?.[1] ?? 'Q0';
    const fakeEntity: Record<string, unknown> = {
      lastrevid: 99999, labels: { en: { value: fakeQid } }, descriptions: { en: { value: 'Mock.' } }, claims: {}, sitelinks: {},
    };
    if (url.includes('wbgetentities')) return new Response(JSON.stringify({ entities: { [fakeQid]: fakeEntity } }), { status: 200, headers: { 'content-type': 'application/json' } });
    return new Response('{}', { status: 200, headers: { 'content-type': 'application/json' } });
  } : globalThis.fetch;

  // Status counters
  const counts: Record<string, number> = { COMPLETE: 0, UNMATCHED: 0, AMBIGUOUS: 0, WRONG_ENTITY: 0, FAILED: 0, SKIPPED_CACHE_VALID: 0 };
  let apiCalls = 0, cacheHits = 0;
  const t0 = Date.now();

  for (let i = 0; i < entities.length; i++) {
    const entity = entities[i]!;
    const eid = entity.entityId;
    const qid = entity.wikidataId ?? null;
    const rn = entity.name;
    
    // Determine resolution status
    if (!qid) {
      counts.UNMATCHED++;
      if (verbose || i % 100 === 0 || i === total - 1) {
        console.error(`[${i + 1}/${total}] ${rn} — UNMATCHED (no QID)`);
      }
      continue;
    }

    // Check for AMBIGUOUS / WRONG_ENTITY from registry
    const matchStatus = entity.matchStatus;
    if (matchStatus === 'ambiguous') { counts.AMBIGUOUS++; continue; }
    if (matchStatus === 'wrong_entity' || matchStatus === 'WRONG_ENTITY') { counts.WRONG_ENTITY++; continue; }

    // Checkpoint: skip if COMPLETE or SKIPPED_CACHE_VALID
    if (ledger && !dryRun) {
      const existing = findCheckpoint(ledger, eid);
      if (existing && (existing.status === 'COMPLETE' || existing.status === 'SKIPPED_CACHE_VALID')) {
        counts.SKIPPED_CACHE_VALID++;
        if (verbose && (i % 100 === 0 || i === total - 1)) {
          console.error(`[${i + 1}/${total}] ${rn} — SKIPPED_CACHE_VALID`);
        }
        continue;
      }
    }

    // Fetch
    apiCalls++;
    const state = await collectWikidata({
      qid, entityId: eid, cacheDir,
      delayMs: retryCfg.requestDelayMs, retryCfg, fetchFn, checkpointPath, ledger,
    });

    if (state.status === 'FETCHED') { counts.COMPLETE++; cacheHits++; }
    else if (state.status === 'UNAVAILABLE_AFTER_ATTEMPT') { counts.UNMATCHED++; }
    else { counts.FAILED++; }

    const elapsed = ((Date.now() - t0) / 1000).toFixed(1);
    const pct = ((i + 1) / total * 100).toFixed(1);
    if (verbose || (i + 1) % 100 === 0 || i === total - 1) {
      const eta = ((Date.now() - t0) / (i + 1) * (total - i - 1) / 1000).toFixed(0);
      console.error(`[${pct}%] ${i + 1}/${total} | ${Object.entries(counts).map(([k, v]) => `${k}=${v}`).join(' ')} | ${elapsed}s, ~${eta}s | ${rn}: ${state.status}`);
    }
  }

  const totalTime = ((Date.now() - t0) / 1000).toFixed(1);

  // Write batch summary
  const summary = {
    generatedAt: new Date().toISOString(),
    totalRegistryEntities: total,
    apiCallsAttempted: apiCalls,
    cacheHits,
    elapsedSeconds: parseFloat(totalTime),
    dryRun,
    ...counts,
    reconciliationCheck: Object.values(counts).reduce((a, b) => a + b, 0) === total,
  };
  summary.reconciliationCheck = Object.values(counts).reduce((a, b) => a + b, 0) === total;

  const outDir = 'reports/pipeline-script';
  if (!existsSync(outDir)) mkdirSync(outDir, { recursive: true });
  writeFileSync('reports/pipeline-script/03b-wikidata-batch-summary.json', JSON.stringify(summary, null, 2));

  console.log(`\nBatch complete: ${JSON.stringify(counts)} | ${totalTime}s | reconciled=${summary.reconciliationCheck}`);
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  if (args.includes('--help') || args.length === 0) { showHelp(); return; }

  const cacheDir = getOptArg(args, '--cache-dir', DEFAULT_CACHE_DIR);
  const checkpointPath = getOptArg(args, '--checkpoint', DEFAULT_CHECKPOINT_PATH);
  const maxRetries = getOptInt(args, '--max-retries', 3);
  const requestDelay = getOptInt(args, '--request-delay', DEFAULT_DELAY_MS);
  const dryRun = args.includes('--dry-run');
  const retryCfg: RetryConfig = { maxRetries, baseDelayMs: 1000, maxDelayMs: 30000, requestDelayMs: requestDelay };

  // Batch mode
  if (args.includes('--registry')) {
    await runBatch(args, retryCfg, cacheDir, dryRun);
    return;
  }

  // Single entity mode
  const qid = getOptArg(args, '--qid', '');
  const entityId = args.includes('--entity') ? getOptArg(args, '--entity', null) : null;
  if (!qid) { console.error('--qid or --registry is required'); showHelp(); return; }

  const fetchFn: FetchFn = dryRun ? async (url) => {
    const fakeEntity: Record<string, unknown> = {
      lastrevid: 99999,
      labels: { en: { value: 'Mock Entity' } },
      descriptions: { en: { value: 'Mock entity for dry-run test.' } },
      claims: { P31: [{ id: 'Q123$MOCK', mainsnak: { datavalue: { type: 'wikibase-entityid', value: { id: 'Q5' } } }, rank: 'normal' }] },
      sitelinks: { enwiki: { site: 'enwiki', title: 'Mock Entity' } },
    };
    if (url.includes('wbgetentities')) {
      return new Response(JSON.stringify({ entities: { [qid]: fakeEntity } }), { status: 200, headers: { 'content-type': 'application/json' } });
    }
    return new Response(JSON.stringify({}), { status: 200, headers: { 'content-type': 'application/json' } });
  } : globalThis.fetch;

  const ledger = dryRun ? undefined : loadCheckpoint(checkpointPath, 'wikidata');
  const state = await collectWikidata({
    qid,
    entityId,
    cacheDir,
    delayMs: requestDelay,
    retryCfg,
    fetchFn,
    checkpointPath,
    ledger,
  });

  console.log(JSON.stringify({
    status: state.status,
    qid: state.qid,
    entityId: state.entityId,
    cachedRevision: state.cachedRevision,
    retrievedAt: state.retrievedAt,
    snapshot: state.snapshot ? {
      labels: Object.keys(state.snapshot.labels),
      claims: Object.keys(state.snapshot.claims).length,
      sitelinks: Object.keys(state.snapshot.sitelinks),
    } : null,
    source: dryRun ? 'DRY-RUN (mock)' : 'live',
  }, null, 2));
}

await main();