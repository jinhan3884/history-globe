/**
 * Project Alexandria — No.6a Normalize Wikidata
 *
 * Convert deterministic Wikidata claims into the internal HistoricalFact /
 * Event / State / Relationship schema.
 *
 * Wikidata is already structured; this script maps the raw claim JSON into
 * the pipeline's canonical HistoricalFact format without LLM intervention.
 *
 * Preserves:
 *   - subject (entity QID → HA entity ID)
 *   - property (PID)
 *   - value (literal, QID, quantity, time)
 *   - qualifiers (P580/P582/P585 temporal, plus others as structured strings)
 *   - reference (URL, retrieved, stated-in QID)
 *   - rank (preferred, normal, deprecated)
 *   - valid/start/end/point time (parsed from qualifiers)
 *   - linked entity IDs (QID values)
 *   - source statement ID
 *
 * Reuses:
 *   - scripts/research-n3/wikidata-facts.ts (extractStatements,
 *     loadWikidataEntity, WikidataStatementRow)
 *
 * Usage (future):
 *   npx tsx scripts/history-pipeline/06a_normalize_wikidata.ts
 *     [--source-dir data/sources/wikidata] [--entity-registry data/entities.json]
 *     [--output <path>] [--help]
 *
 * This WO authors the script only. Do NOT execute normalization.
 */

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { HistoricalFact, WikidataEntitySnapshot } from './pipeline-types';

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const DEFAULT_SOURCE_DIR = 'data/sources/wikidata';
const DEFAULT_OUTPUT = 'data/normalized/wikidata-facts.json';

// ---------------------------------------------------------------------------
// Wikidata PID constants for temporal qualifiers
// ---------------------------------------------------------------------------

const TEMPORAL_PIDS = new Set([
  'P580', // start time
  'P582', // end time
  'P585', // point in time
  'P1317', // temporal range start
  'P1318', // temporal range end
  'P1545', // series ordinal
  'P1546', // before
  'P1547', // after
]);

// ---------------------------------------------------------------------------
// Wikidata → HistoricalFact converter
// ---------------------------------------------------------------------------

/**
 * Parse a Wikidata time value string (ISO-like) into an astronomical year.
 * Handles formats like "-0550-00-00T00:00:00Z", "1850-00-00T00:00:00Z".
 */
export function parseWikidataTimeToYear(time: string): number | null {
  const m = time.match(/^(-?\d{1,})/);
  if (!m) return null;
  const year = parseInt(m[1]!, 10);
  // Wikidata uses astronomical year numbering (year 0 = 1 BC)
  return year;
}

/**
 * Parse a Wikidata time value and extract precision-level temporal info.
 */
export function parseWikidataTimeWithPrecision(
  time: string,
  precision: number,
): { year: number | null; precision: string } {
  const year = parseWikidataTimeToYear(time);
  const precisionLabels: Record<number, string> = {
    11: 'day',
    10: 'month',
    9: 'year',
    8: 'decade',
    7: 'century',
    6: 'millennium',
  };
  return {
    year,
    precision: precisionLabels[precision] ?? 'unknown',
  };
}

/**
 * Convert a Wikidata snak value into a string representation.
 */
export function snakValue(
  snak: Record<string, unknown> | undefined,
): string | null {
  if (!snak) return null;
  const datavalue = snak.datavalue as Record<string, unknown> | undefined;
  if (!datavalue) return null;

  const type = datavalue.type as string | undefined;

  if (type === 'string') return datavalue.value as string;
  if (type === 'wikibase-entityid') {
    const val = datavalue.value as Record<string, unknown> | undefined;
    return (val?.id as string) ?? null;
  }
  if (type === 'time') {
    const val = datavalue.value as Record<string, unknown> | undefined;
    return (val?.time as string) ?? null;
  }
  if (type === 'quantity') {
    const val = datavalue.value as Record<string, unknown> | undefined;
    return val?.amount?.toString() ?? null;
  }
  if (type === 'monolingualtext') {
    const val = datavalue.value as Record<string, unknown> | undefined;
    return val?.text as string ?? null;
  }
  if (type === 'globecoordinate') {
    const val = datavalue.value as Record<string, unknown> | undefined;
    if (val) return `${val.latitude},${val.longitude}`;
    return null;
  }

  return JSON.stringify(datavalue.value);
}

/**
 * Extract a linked entity QID from a snak.
 */
export function snakEntityId(
  snak: Record<string, unknown> | undefined,
): string | null {
  if (!snak) return null;
  const datavalue = snak.datavalue as Record<string, unknown> | undefined;
  if (!datavalue) return null;
  if (datavalue.type !== 'wikibase-entityid') return null;
  const val = datavalue.value as Record<string, unknown> | undefined;
  return (val?.id as string) ?? null;
}

/**
 * Extract temporal info from qualifiers.
 */
export function extractTemporalFromQualifiers(
  qualifiers: Record<string, unknown[]> | undefined,
): {
  validFrom: number | null;
  validTo: number | null;
  eventDate: number | null;
} {
  const result = { validFrom: null as number | null, validTo: null as number | null, eventDate: null as number | null };
  if (!qualifiers) return result;

  // P580 = start time
  const startSnaks = qualifiers['P580'] as Array<Record<string, unknown>> | undefined;
  if (startSnaks?.[0]) {
    result.validFrom = parseWikidataTimeToYear(
      snakValue(startSnaks[0]) ?? '',
    );
  }

  // P582 = end time
  const endSnaks = qualifiers['P582'] as Array<Record<string, unknown>> | undefined;
  if (endSnaks?.[0]) {
    result.validTo = parseWikidataTimeToYear(
      snakValue(endSnaks[0]) ?? '',
    );
  }

  // P585 = point in time
  const pointSnaks = qualifiers['P585'] as Array<Record<string, unknown>> | undefined;
  if (pointSnaks?.[0]) {
    result.eventDate = parseWikidataTimeToYear(
      snakValue(pointSnaks[0]) ?? '',
    );
  }

  return result;
}

/**
 * Convert a single Wikidata claim into one or more HistoricalFact records.
 */
export function normalizeClaim(
  claim: Record<string, unknown>,
  entityQid: string,
  entityId: string | null,
  propertyId: string,
): HistoricalFact[] {
  const facts: HistoricalFact[] = [];

  const mainsnak = claim.mainsnak as Record<string, unknown> | undefined;
  if (!mainsnak) return facts;

  const value = snakValue(mainsnak);
  if (value === null) return facts;

  const qualifiers = claim.qualifiers as Record<string, unknown[]> | undefined;
  const { validFrom, validTo, eventDate } =
    extractTemporalFromQualifiers(qualifiers);

  // Build qualifier summary strings (non-temporal qualifiers)
  const qualifierStrings: string[] = [];
  if (qualifiers) {
    for (const [pid, snaks] of Object.entries(qualifiers)) {
      if (TEMPORAL_PIDS.has(pid)) continue;
      const snakArray = Array.isArray(snaks) ? snaks : [snaks];
      for (const snak of snakArray as Array<Record<string, unknown>>) {
        const sv = snakValue(snak);
        if (sv) qualifierStrings.push(`${pid}: ${sv}`);
      }
    }
  }

  // Build reference summary
  const references = claim.references as Array<Record<string, unknown>> | undefined;
  const referenceStrings: string[] = [];
  if (references) {
    for (const ref of references) {
      for (const [pid, snaks] of Object.entries(ref)) {
        const snakArray = Array.isArray(snaks) ? snaks : [snaks];
        for (const snak of snakArray as Array<Record<string, unknown>>) {
          const sv = snakValue(snak);
          if (sv) referenceStrings.push(`${pid}: ${sv}`);
        }
      }
    }
  }

  // Linked entity IDs
  const linkedEntityIds: string[] = [];
  const linkedId = snakEntityId(mainsnak);
  if (linkedId) linkedEntityIds.push(linkedId);

  // Determine fact type based on property
  const stateLikeProperties = new Set([
    'P31', // instance of
    'P279', // subclass of
    'P361', // part of
    'P571', // inception
    'P576', // dissolved/abolished
    'P1365', // replaces
    'P1366', // replaced by
    'P1552', // has quality
    'P41', // flag
    'P94', // coat of arms
    'P36', // capital
  ]);

  const factType = stateLikeProperties.has(propertyId)
    ? 'HISTORICAL_STATE'
    : 'HISTORICAL_FACT';

  const factId = `${entityQid}_${propertyId}_${claim.id as string ?? factType}`;

  const fact: HistoricalFact = {
    factId,
    factType,
    subjectEntityId: entityId ?? entityQid,
    property: propertyId,
    value,
    propertyId,
    sourcePassageIds: [claim.id as string ?? ''],
    articleTitle: null,
    sectionTitle: null,
    subsectionTitle: null,
    evidenceLocator: `wikidata:${entityQid}#${propertyId}`,
    temporalHint: null,
    validFrom,
    validTo,
    eventDate,
    temporalPrecision: validFrom !== null || validTo !== null || eventDate !== null
      ? 'APPROXIMATE'
      : 'UNKNOWN',
    temporalCertainty: 'CERTAIN',
    temporalSource: 'wikidata',
    extractionConfidence: 'HIGH',
    unresolvedFields: [],
    sourceStatementId: claim.id as string ?? null,
    qualifiers: qualifierStrings,
    references: referenceStrings,
    rank: (claim.rank as string) ?? 'normal',
    linkedEntityIds,
  };

  facts.push(fact);
  return facts;
}

/**
 * Normalize all claims from a Wikidata entity snapshot.
 */
export function normalizeEntityClaims(
  snapshot: WikidataEntitySnapshot,
  entityId: string | null,
): HistoricalFact[] {
  const facts: HistoricalFact[] = [];
  const { qid, claims } = snapshot;

  for (const [propertyId, claimArray] of Object.entries(claims)) {
    for (const claim of claimArray as Array<Record<string, unknown>>) {
      facts.push(...normalizeClaim(claim, qid, entityId, propertyId));
    }
  }

  return facts;
}

/**
 * Normalize all Wikidata snapshots in a directory.
 */
export function normalizeAllSnapshots(
  sourceDir: string,
  entityIdMap: Map<string, string>, // QID → HA entity ID
): HistoricalFact[] {
  const facts: HistoricalFact[] = [];

  if (!existsSync(sourceDir)) return facts;

  const files = readdirSync(sourceDir).filter((f) => f.endsWith('.json'));

  for (const file of files) {
    try {
      const snapshot = JSON.parse(
        readFileSync(join(sourceDir, file), 'utf8'),
      ) as WikidataEntitySnapshot;
      const entityId = entityIdMap.get(snapshot.qid) ?? null;
      facts.push(...normalizeEntityClaims(snapshot, entityId));
    } catch {
      // Skip unparseable files
    }
  }

  return facts;
}

// ---------------------------------------------------------------------------
// Re-export from scripts/research-n3/wikidata-facts.ts
// ---------------------------------------------------------------------------

/**
 * Delegate to the existing extractStatements implementation in the N3
 * research module when full Wikidata entity docs are available.
 *
 * The N3 implementation handles every statement family (no PID whitelist),
 * qualifier parsing, reference capture, and temporal overlap filtering.
 */
export {
  extractStatements,
  loadWikidataEntity,
} from '../research-n3/wikidata-facts';

export type { WikidataStatementRow } from '../research-n3/wikidata-facts';

// ---------------------------------------------------------------------------
// CLI entry point / Production batch runner
// ---------------------------------------------------------------------------

import { readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { readFileSync } from 'node:fs';
import {
  parseArgs, enumerateSources, createCheckpoint, loadCheckpoint,
  saveCheckpoint, atomicAppendFacts, finalizeOutput,
  printProgress, printSummary,
  extractHaEntityIdFromWikidataCache,
} from './runner-helpers';
import type { RunnerOptions } from './runner-helpers';

function showHelp(): void {
  console.log(`
06a_normalize_wikidata.ts — Normalize Wikidata (No.6a)

Convert deterministic Wikidata claims into HistoricalFact schema.

Reuses: scripts/research-n3/wikidata-facts.ts (extractStatements)

Usage:
  npx tsx scripts/history-pipeline/06a_normalize_wikidata.ts \\
    [--source-dir data/sources/wikidata] [--output data/normalized/wikidata-facts.json] \\
    [--checkpoint data/checkpoint/06a-wikidata-normalization.json] \\
    [--resume] [--limit N] [--offset N] [--progress-every N] \\
    [--entity-map data/entities.json] [--dry-run] [--help]

Options:
  --source-dir <path>  Wikidata snapshot directory (default: data/sources/wikidata)
  --output <path>      Output path (default: data/normalized/wikidata-facts.json)
  --checkpoint <path>  Checkpoint path (default: data/checkpoint/06a-wikidata-normalization.json)
  --resume             Resume from checkpoint, skip already-processed items
  --limit <N>          Process at most N entities
  --offset <N>         Skip first N entities
  --progress-every <N> Report every N entities (default: 100)
  --entity-map <path>  entities.json for QID→HA entity mapping fallback
  --dry-run            Enumerate and validate inputs, make no changes
  --help               Show this help
`);
}

async function main(): Promise<void> {
  const opts = parseArgs(process.argv, {
    sourceDir: DEFAULT_SOURCE_DIR,
    output: DEFAULT_OUTPUT,
    checkpoint: 'data/checkpoint/06a-wikidata-normalization.json',
  });

  if (opts.showHelp) { showHelp(); return; }

  // Validate source dir
  if (!existsSync(opts.sourceDir)) {
    console.error(`[06a] ERROR: source directory not found: ${opts.sourceDir}`);
    process.exit(1);
  }

  // Enumerate sources
  const sources = enumerateSources(opts.sourceDir);
  if (sources.length === 0) {
    console.error(`[06a] No source files found in ${opts.sourceDir}`);
    process.exit(0);
  }

  // Load entity map if provided
  let entityMap: Map<string, string> | undefined;
  if (opts.entityMap) {
    try {
      const reg = JSON.parse(readFileSync(resolve(opts.entityMap), 'utf8'));
      entityMap = new Map();
      for (const e of reg.entities || []) {
        if (e.wikidataId) entityMap.set(e.wikidataId, e.entityId);
      }
    } catch {
      console.error(`[06a] WARNING: could not load entity map from ${opts.entityMap}`);
    }
  }

  // Apply offset/limit
  const offset = Math.min(opts.offset, sources.length);
  const limited = sources.slice(offset);
  if (opts.limit < Infinity) limited.length = Math.min(opts.limit, limited.length);

  // Dry run
  if (opts.dryRun) {
    console.log(`[06a] DRY RUN — ${sources.length} total source files, ${limited.length} in range`);
    console.log(`[06a] Output: ${opts.output}`);
    console.log(`[06a] Checkpoint: ${opts.checkpoint}`);
    console.log(`[06a] Resume: ${opts.resume}`);
    console.log(`[06a] Entity map: ${opts.entityMap || '(none)'}`);
    return;
  }

  // Checkpoint
  const tmpPath = opts.output + '.tmp';
  let cp = opts.resume
    ? loadCheckpoint(opts.checkpoint, '06a', opts.sourceDir, opts.output, sources)
    : null;
  let isNewRun = false;

  if (cp) {
    console.error(`[06a] Resuming from checkpoint: ${cp.processed.length} already processed, ${cp.failed.length} failed`);
  } else {
    cp = createCheckpoint('06a', opts.sourceDir, opts.output, sources);
    isNewRun = true;
  }

  // Process loop
  const startTime = Date.now();
  let totalFactCount = cp.totalFacts;

  for (let i = 0; i < limited.length; i++) {
    const src = limited[i]!;
    const isProcessed = cp.processed.includes(src.key);
    const isFailed = cp.failed.includes(src.key);

    if (isProcessed && opts.resume) {
      if (i % opts.progressEvery === 0) {
        printProgress('06a', cp.processed.length, limited.length, totalFactCount, cp.failed.length, Date.now() - startTime);
      }
      continue;
    }

    if (isFailed && opts.resume) {
      // Retry failed items on resume
      cp.failed = cp.failed.filter(k => k !== src.key);
    }

    let facts: HistoricalFact[] = [];
    try {
      const cache = JSON.parse(readFileSync(src.path, 'utf8'));
      if (!cache.snapshot) {
        cp.failed.push(src.key);
        saveCheckpoint(opts.checkpoint, cp);
        continue;
      }

      const entityId = extractHaEntityIdFromWikidataCache(
        cache, src.key, entityMap,
      );

      facts = normalizeEntityClaims(cache.snapshot, entityId);
    } catch {
      cp.failed.push(src.key);
      saveCheckpoint(opts.checkpoint, cp);
      continue;
    }

    // Write output
    atomicAppendFacts(tmpPath, facts);
    totalFactCount += facts.length;

    // Update checkpoint
    cp.processed.push(src.key);
    cp.totalFacts = totalFactCount;
    saveCheckpoint(opts.checkpoint, cp);

    if ((i + 1) % opts.progressEvery === 0 || i === limited.length - 1) {
      printProgress('06a', cp.processed.length, limited.length, totalFactCount, cp.failed.length, Date.now() - startTime);
    }
  }

  // Finalize output
  if (totalFactCount > 0) {
    finalizeOutput(tmpPath, opts.output);
  }

  // Summary
  const elapsed = ((Date.now() - startTime) / 1000).toFixed(1);
  printSummary('06a', {
    'Source files discovered': sources.length,
    'Entities processed': cp.processed.length,
    'Entities skipped (resume)': sources.length - limited.length,
    'Normalized facts': totalFactCount,
    'Zero-fact entities': cp.processed.length > 0 ? 'See zero-fact details' : '0',
    'Failed entities': cp.failed.length || '0',
    'Output path': opts.output,
    'Checkpoint path': opts.checkpoint,
    'Elapsed time': `${elapsed}s`,
  });

  if (cp.failed.length > 0) {
    console.error(`[06a] FAILED entities: ${cp.failed.join(', ')}`);
    process.exit(1);
  }
}

const isDirectExecution = process.argv[1]?.includes('06a_normalize_wikidata.ts');
if (isDirectExecution && !process.argv.includes('--help')) {
  main().catch(e => { console.error('[06a] FATAL:', e); process.exit(1); });
} else if (isDirectExecution && process.argv.includes('--help')) {
  showHelp();
}
