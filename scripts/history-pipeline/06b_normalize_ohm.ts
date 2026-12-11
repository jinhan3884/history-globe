/**
 * Project Alexandria — No.6b Normalize OHM
 *
 * Convert OHM feature records into structured historical spatial facts.
 *
 * Preserves:
 *   - OHM object ID/type
 *   - geometry reference
 *   - tags (name, type, boundary, admin_level, etc.)
 *   - start/end dates
 *   - date precision
 *   - feature class
 *   - boundary/admin semantics
 *   - Wikidata/Wikipedia links
 *   - source metadata
 *   - uncertainty
 *
 * Important: Do not convert every OHM administrative boundary into a
 * sovereign-state polygon. OHM is a source layer, not automatically the
 * canonical HA polygon.
 *
 * Usage (future):
 *   npx tsx scripts/history-pipeline/06b_normalize_ohm.ts
 *     [--source-dir data/sources/ohm] [--output <path>] [--help]
 *
 * This WO authors the script only. Do NOT execute normalization.
 */

import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { HistoricalFact, OhmFeature } from './pipeline-types';

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const DEFAULT_SOURCE_DIR = 'data/sources/ohm';
const DEFAULT_OUTPUT = 'data/normalized/ohm-facts.json';

/**
 * OHM tag keys that indicate sovereign/administrative boundaries.
 * Only features with these boundary tags may map to HA polity polygons.
 */
const SOVEREIGN_BOUNDARY_TAGS: Record<string, true> = {
  'boundary=administrative': true,
  'boundary=national': true,
  'boundary=maritime': true,
  'boundary=disputed': true,
  'admin_level=2': true,
};

/**
 * OHM tag keys that indicate non-sovereign features.
 * These are preserved as contextual facts but not promoted to polity polygons.
 */
const NON_SOVEREIGN_TAGS: Record<string, true> = {
  'boundary=religious': true,
  'boundary=linguistic': true,
  'boundary=cultural': true,
  'boundary=region': true,
  'boundary=protected_area': true,
  'boundary=settlement': true,
  'boundary=civil': true,
  'admin_level=3': true,
  'admin_level=4': true,
  'admin_level=5': true,
  'admin_level=6': true,
  'admin_level=7': true,
  'admin_level=8': true,
  'admin_level=9': true,
  'admin_level=10': true,
};

// ---------------------------------------------------------------------------
// OHM → HistoricalFact converter
// ---------------------------------------------------------------------------

/**
 * Determine the fact type from OHM tags.
 */
export function classifyOhmFeature(
  tags: Record<string, string>,
): { factType: HistoricalFact['factType']; property: string } {
  const boundary = tags.boundary;
  const adminLevel = tags.admin_level;
  const tagKey = `boundary=${boundary}`;
  const adminKey = `admin_level=${adminLevel}`;

  if (SOVEREIGN_BOUNDARY_TAGS[tagKey] || SOVEREIGN_BOUNDARY_TAGS[adminKey]) {
    return { factType: 'HISTORICAL_STATE', property: 'spatial_boundary' };
  }

  if (tags.place === 'country' || tags.place === 'state') {
    return { factType: 'HISTORICAL_STATE', property: 'spatial_boundary' };
  }

  if (
    NON_SOVEREIGN_TAGS[tagKey] ||
    NON_SOVEREIGN_TAGS[adminKey]
  ) {
    return { factType: 'HISTORICAL_FACT', property: 'subnational_boundary' };
  }

  if (tags.place) {
    return { factType: 'HISTORICAL_FACT', property: `place_${tags.place}` };
  }

  return { factType: 'HISTORICAL_FACT', property: 'ohm_feature' };
}

/**
 * Parse OHM date strings (start_date, end_date) into astronomical years.
 * Handles formats: "YYYY", "YYYY-MM-DD", "circa YYYY", "~YYYY".
 */
export function parseOhmDate(dateStr: string | null): {
  year: number | null;
  precision: string;
} {
  if (!dateStr) return { year: null, precision: 'unknown' };

  // Remove common prefixes
  const cleaned = dateStr
    .replace(/^circa\s+/i, '')
    .replace(/^~\s*/, '')
    .replace(/^c\.?\s*/i, '')
    .trim();

  const m = cleaned.match(/^(-?\d{1,6})(?:-(\d{2}))?(?:-(\d{2}))?$/);
  if (!m) return { year: null, precision: 'unknown' };

  const year = parseInt(m[1]!, 10);

  if (m[3]) return { year, precision: 'day' };
  if (m[2]) return { year, precision: 'month' };

  return { year, precision: 'year' };
}

/**
 * Determine if an OHM feature represents a sovereign (polity-level) spatial
 * state, as opposed to a subnational or non-sovereign boundary.
 */
export function isSovereignFeature(tags: Record<string, string>): boolean {
  const boundary = tags.boundary;
  const adminLevel = tags.admin_level;
  const tagKey = `boundary=${boundary}`;
  const adminKey = `admin_level=${adminLevel}`;

  return (
    SOVEREIGN_BOUNDARY_TAGS[tagKey] ||
    SOVEREIGN_BOUNDARY_TAGS[adminKey] ||
    tags.place === 'country'
  );
}

/**
 * Convert a single OHM feature into one or more HistoricalFact records.
 */
export function normalizeOhmFeature(
  feature: OhmFeature,
  entityId: string | null,
): HistoricalFact[] {
  const facts: HistoricalFact[] = [];
  const { factType, property } = classifyOhmFeature(feature.tags);
  const startParsed = parseOhmDate(feature.startDate);
  const endParsed = parseOhmDate(feature.endDate);

  // Determine temporal certainty from date precision
  const temporalCertainty: HistoricalFact['temporalCertainty'] =
    startParsed.precision === 'unknown' && endParsed.precision === 'unknown'
      ? 'UNKNOWN'
      : startParsed.precision === 'day' || endParsed.precision === 'day'
        ? 'CERTAIN'
        : startParsed.precision === 'year' || endParsed.precision === 'year'
          ? 'PROBABLE'
          : 'AMBIGUOUS';

  const factId = `ohm:${feature.id}:${property}`;

  // Build evidence locator
  const name = feature.tags.name ?? feature.tags['name:en'] ?? `OHM ${feature.type} ${feature.id}`;
  const evidenceLocator = `ohm:${feature.type}/${feature.id}`;

  const fact: HistoricalFact = {
    factId,
    factType,
    subjectEntityId: entityId ?? evidenceLocator,
    property,
    value: name,
    propertyId: null,
    sourcePassageIds: [evidenceLocator],
    articleTitle: null,
    sectionTitle: null,
    subsectionTitle: null,
    evidenceLocator,
    temporalHint: feature.startDate && feature.endDate
      ? `${feature.startDate} – ${feature.endDate}`
      : feature.startDate
        ? `start: ${feature.startDate}`
        : feature.endDate
          ? `end: ${feature.endDate}`
          : null,
    validFrom: startParsed.year,
    validTo: endParsed.year,
    eventDate: null,
    temporalPrecision: startParsed.precision === 'unknown'
      ? 'UNKNOWN'
      : startParsed.precision === 'day'
        ? 'EXACT'
        : 'APPROXIMATE',
    temporalCertainty,
    temporalSource: 'ohm',
    extractionConfidence: startParsed.precision === 'unknown' ? 'LOW' : 'HIGH',
    unresolvedFields: feature.startDate === null ? ['start_date'] : [],
    sourceStatementId: feature.id.toString(),
    qualifiers: feature.sourceTags,
    references: feature.sourceTags,
    rank: isSovereignFeature(feature.tags) ? 'preferred' : 'normal',
    linkedEntityIds: feature.wikidataId ? [feature.wikidataId] : [],
  };

  facts.push(fact);

  // Add a separate fact for Wikidata/Wikipedia links
  if (feature.wikidataId) {
    facts.push({
      ...fact,
      factId: `ohm:${feature.id}:wikidata`,
      property: 'wikidata_id',
      value: feature.wikidataId,
      propertyId: null,
      sourcePassageIds: [evidenceLocator],
      evidenceLocator,
      linkedEntityIds: [feature.wikidataId],
    });
  }

  if (feature.wikipediaTitle) {
    facts.push({
      ...fact,
      factId: `ohm:${feature.id}:wikipedia`,
      property: 'wikipedia_title',
      value: feature.wikipediaTitle,
      propertyId: null,
      sourcePassageIds: [evidenceLocator],
      evidenceLocator,
      linkedEntityIds: [],
    });
  }

  return facts;
}

/**
 * Normalize all OHM features from a source directory.
 */
export function normalizeAllOhm(
  sourceDir: string,
  entityIdMap: Map<string, string>,
): HistoricalFact[] {
  const facts: HistoricalFact[] = [];

  if (!existsSync(sourceDir)) return facts;

  const files = readdirSync(sourceDir).filter((f) => f.endsWith('.json'));

  for (const file of files) {
    try {
      const raw = JSON.parse(readFileSync(join(sourceDir, file), 'utf8'));

      // Handle both single feature and array of features
      const features: OhmFeature[] = Array.isArray(raw)
        ? (raw as OhmFeature[])
        : raw.features
          ? (raw.features as OhmFeature[])
          : [raw as OhmFeature];

      for (const feature of features) {
        let entityId: string | null = null;
        if (feature.wikidataId) {
          entityId = entityIdMap.get(feature.wikidataId) ?? null;
        }
        facts.push(...normalizeOhmFeature(feature, entityId));
      }
    } catch {
      // Skip unparseable files
    }
  }

  return facts;
}

// ---------------------------------------------------------------------------
// CLI entry point / Production batch runner
// ---------------------------------------------------------------------------

import { resolve } from 'node:path';
import {
  parseArgs, enumerateSources, createCheckpoint, loadCheckpoint,
  saveCheckpoint, atomicAppendFacts, finalizeOutput,
  printProgress, printSummary,
  extractHaEntityIdFromOhmCache,
} from './runner-helpers';

function showHelp(): void {
  console.log(`
06b_normalize_ohm.ts — Normalize OHM (No.6b)

Convert OHM feature records into structured historical spatial facts.

Usage:
  npx tsx scripts/history-pipeline/06b_normalize_ohm.ts \\
    [--source-dir data/sources/ohm] [--output data/normalized/ohm-facts.json] \\
    [--checkpoint data/checkpoint/06b-ohm-normalization.json] \\
    [--resume] [--limit N] [--offset N] [--progress-every N] \\
    [--entity-map data/entities.json] [--dry-run] [--help]

Options:
  --source-dir <path>  OHM cache directory (default: data/sources/ohm)
  --output <path>      Output path (default: data/normalized/ohm-facts.json)
  --checkpoint <path>  Checkpoint path (default: data/checkpoint/06b-ohm-normalization.json)
  --resume             Resume from checkpoint, skip already-processed items
  --limit <N>          Process at most N entities
  --offset <N>         Skip first N entities
  --progress-every <N> Report every N entities (default: 100)
  --entity-map <path>  entities.json for QID→HA entity mapping fallback
  --dry-run            Enumerate and validate inputs, make no changes
  --help               Show this help
`);
}

interface OhmRunStats {
  totalSources: number;
  processed: number;
  qidStrategy: number;
  nonQidStrategy: number;
  withData: number;
  noData: number;
  rawFeatures: number;
  facts: number;
  failed: number;
}

async function main(): Promise<void> {
  const opts = parseArgs(process.argv, {
    sourceDir: DEFAULT_SOURCE_DIR,
    output: DEFAULT_OUTPUT,
    checkpoint: 'data/checkpoint/06b-ohm-normalization.json',
  });

  if (opts.showHelp) { showHelp(); return; }

  // Validate source dir
  if (!existsSync(opts.sourceDir)) {
    console.error(`[06b] ERROR: source directory not found: ${opts.sourceDir}`);
    process.exit(1);
  }

  // Enumerate sources
  const sources = enumerateSources(opts.sourceDir);
  if (sources.length === 0) {
    console.error(`[06b] No source files found in ${opts.sourceDir}`);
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
      console.error(`[06b] WARNING: could not load entity map from ${opts.entityMap}`);
    }
  }

  // Apply offset/limit
  const offset = Math.min(opts.offset, sources.length);
  const limited = sources.slice(offset);
  if (opts.limit < Infinity) limited.length = Math.min(opts.limit, limited.length);

  // Dry run
  if (opts.dryRun) {
    console.log(`[06b] DRY RUN — ${sources.length} total cache files, ${limited.length} in range`);
    console.log(`[06b] Output: ${opts.output}`);
    console.log(`[06b] Checkpoint: ${opts.checkpoint}`);
    console.log(`[06b] Resume: ${opts.resume}`);
    return;
  }

  // Checkpoint
  const tmpPath = opts.output + '.tmp';
  let cp = opts.resume
    ? loadCheckpoint(opts.checkpoint, '06b', opts.sourceDir, opts.output, sources)
    : null;

  if (cp) {
    console.error(`[06b] Resuming from checkpoint: ${cp.processed.length} already processed, ${cp.failed.length} failed`);
  } else {
    cp = createCheckpoint('06b', opts.sourceDir, opts.output, sources);
  }

  // Process loop
  const startTime = Date.now();
  const stats: OhmRunStats = {
    totalSources: sources.length,
    processed: cp.processed.length,
    qidStrategy: 0,
    nonQidStrategy: 0,
    withData: 0,
    noData: 0,
    rawFeatures: 0,
    facts: cp.totalFacts,
    failed: cp.failed.length,
  };

  for (let i = 0; i < limited.length; i++) {
    const src = limited[i]!;
    const isProcessed = cp.processed.includes(src.key);
    const isFailed = cp.failed.includes(src.key);

    if (isProcessed && opts.resume) {
      continue;
    }

    if (isFailed && opts.resume) {
      cp.failed = cp.failed.filter(k => k !== src.key);
    }

    const cacheFacts: HistoricalFact[] = [];
    let hasData = false;
    try {
      const raw = JSON.parse(readFileSync(src.path, 'utf8'));
      const features: OhmFeature[] = Array.isArray(raw)
        ? (raw as OhmFeature[])
        : raw.features
          ? (raw.features as OhmFeature[])
          : [raw as OhmFeature];

      const entityId = extractHaEntityIdFromOhmCache(raw);

      // Track strategy
      const queryStrategy = (raw as any).queryStrategy || '';
      if (queryStrategy.includes('QID') || raw.queryId?.includes('Q')) {
        stats.qidStrategy++;
      } else {
        stats.nonQidStrategy++;
      }

      for (const feature of features) {
        let featEntityId = entityId;
        if (!featEntityId && feature.wikidataId && entityMap?.has(feature.wikidataId)) {
          featEntityId = entityMap.get(feature.wikidataId)!;
        }
        cacheFacts.push(...normalizeOhmFeature(feature, featEntityId));
        stats.rawFeatures++;
      }

      hasData = features.length > 0;
    } catch (e) {
      cp.failed.push(src.key);
      saveCheckpoint(opts.checkpoint, cp);
      stats.failed = cp.failed.length;
      continue;
    }

    // Write output
    atomicAppendFacts(tmpPath, cacheFacts);
    stats.facts += cacheFacts.length;

    // Update checkpoint
    cp.processed.push(src.key);
    cp.totalFacts = stats.facts;
    saveCheckpoint(opts.checkpoint, cp);

    if (hasData) stats.withData++;
    else stats.noData++;
    stats.processed = cp.processed.length;

    if ((i + 1) % opts.progressEvery === 0 || i === limited.length - 1) {
      printProgress('06b', cp.processed.length, limited.length, stats.facts, cp.failed.length, Date.now() - startTime);
    }
  }

  // Finalize output
  if (stats.facts > 0) {
    finalizeOutput(tmpPath, opts.output);
  }

  // Summary
  const elapsed = ((Date.now() - startTime) / 1000).toFixed(1);
  printSummary('06b', {
    'OHM cache records discovered': sources.length,
    'Entities processed': stats.processed,
    'QID strategy': stats.qidStrategy,
    'Non-QID strategy': stats.nonQidStrategy,
    'WITH_DATA count': stats.withData,
    'NO_DATA count': stats.noData,
    'Raw OHM features normalized': stats.rawFeatures,
    'Normalized facts generated': stats.facts,
    'Zero-fact entities': stats.noData,
    'Failed entities': stats.failed || '0',
    'Output path': opts.output,
    'Checkpoint path': opts.checkpoint,
    'Elapsed time': `${elapsed}s`,
  });

  if (stats.failed > 0) {
    console.error(`[06b] FAILED entities: ${cp.failed.join(', ')}`);
    process.exit(1);
  }
}

const isDirectExecution = process.argv[1]?.includes('06b_normalize_ohm.ts');
if (isDirectExecution && !process.argv.includes('--help')) {
  main().catch(e => { console.error('[06b] FATAL:', e); process.exit(1); });
} else if (isDirectExecution && process.argv.includes('--help')) {
  showHelp();
}
