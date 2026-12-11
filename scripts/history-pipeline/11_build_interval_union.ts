/**
 * Project Alexandria — No.11 Build Interval Union
 *
 * Construct U = Wikipedia ∪ Wikidata ∪ OHM ∪ HA KG
 *
 * Rules:
 *   - Source-only facts survive (no intersection requirement)
 *   - No K2 admission gate
 *   - No Cause admission gate
 *   - Semantic duplicate merge only
 *   - All provenance retained
 *   - Conflicts retained
 *   - No top-k/salience pruning
 *
 * Output: normalized accepted fact set + disposition ledger.
 *
 * Reuses:
 *   - scripts/research-n4/union-authoring.ts (EvidencePack pattern)
 *
 * Usage (future):
 *   npx tsx scripts/history-pipeline/11_build_interval_union.ts
 *     [--packages data/interval-packages] [--output <path>] [--help]
 *
 * This WO authors the script only. Do NOT execute.
 */

import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type {
  HistoricalFact,
  HistoricalIntervalPackage,
  UnionDispositionLedger,
  UnionFact,
} from './pipeline-types';

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const DEFAULT_PACKAGES_DIR = 'data/interval-packages';
const DEFAULT_OUTPUT = 'data/union';

// ---------------------------------------------------------------------------
// Semantic duplicate detection
// ---------------------------------------------------------------------------

/**
 * Compute a semantic key for duplicate detection.
 * Two facts with the same key are considered semantic duplicates.
 */
function semanticKey(fact: HistoricalFact): string {
  return `${fact.subjectEntityId}|${fact.property}|${fact.value}|${fact.validFrom}|${fact.validTo}`;
}

/**
 * Check if two facts are semantic duplicates.
 */
export function isSemanticDuplicate(
  a: HistoricalFact,
  b: HistoricalFact,
): boolean {
  return semanticKey(a) === semanticKey(b);
}

// ---------------------------------------------------------------------------
// Union builder
// ---------------------------------------------------------------------------

/**
 * Build the union of all facts for one interval package.
 */
export function buildPackageUnion(
  pkg: HistoricalIntervalPackage,
): UnionDispositionLedger {
  const accepted: UnionFact[] = [];
  const rejected: UnionFact[] = [];
  const merged: UnionFact[] = [];
  const seen = new Map<string, UnionFact>();

  // Helper to add facts from a source
  function addFacts(
    facts: HistoricalFact[],
    source: UnionFact['source'],
  ): void {
    for (const fact of facts) {
      const key = semanticKey(fact);
      const existing = seen.get(key);

      if (existing) {
        // Semantic duplicate — merge
        merged.push({
          factId: fact.factId,
          source,
          fact,
          mergedWith: [existing.factId],
          disposition: `Merged: ${existing.source} + ${source}`,
        });
        // Merge references and qualifiers
        existing.fact.references = [
          ...new Set([...existing.fact.references, ...fact.references]),
        ];
        existing.fact.qualifiers = [
          ...new Set([...existing.fact.qualifiers, ...fact.qualifiers]),
        ];
      } else {
        const unionFact: UnionFact = {
          factId: fact.factId,
          source,
          fact,
          mergedWith: [],
          disposition: `Accepted from ${source}`,
        };
        accepted.push(unionFact);
        seen.set(key, unionFact);
      }
    }
  }

  addFacts(pkg.wikipediaFacts, 'wikipedia');
  addFacts(pkg.wikidataFacts, 'wikidata');
  addFacts(pkg.ohmFacts, 'ohm');
  addFacts(pkg.haKgFacts, 'ha_kg');

  return { accepted, rejected, merged };
}

/**
 * Build the union for all packages of one entity.
 */
export function buildEntityUnion(
  packages: HistoricalIntervalPackage[],
): UnionDispositionLedger[] {
  return packages.map(buildPackageUnion);
}

/**
 * Build the union for all entities.
 */
export function buildAllUnions(
  packagesDir: string,
): {
  entities: Array<{ entityId: string; ledgers: UnionDispositionLedger[] }>;
  stats: {
    totalAccepted: number;
    totalMerged: number;
    totalRejected: number;
  };
} {
  const entities: Array<{
    entityId: string;
    ledgers: UnionDispositionLedger[];
  }> = [];

  if (!existsSync(packagesDir)) {
    return { entities, stats: { totalAccepted: 0, totalMerged: 0, totalRejected: 0 } };
  }

  const files = readdirSync(packagesDir).filter(
    (f) => f.endsWith('.json') && f !== 'index.json',
  );

  let totalAccepted = 0;
  let totalMerged = 0;
  let totalRejected = 0;

  for (const file of files) {
    try {
      const packages = JSON.parse(
        readFileSync(join(packagesDir, file), 'utf8'),
      ) as HistoricalIntervalPackage[];

      const entityId = packages[0]?.entityId ?? file.replace('.json', '');
      const ledgers = buildEntityUnion(packages);

      for (const ledger of ledgers) {
        totalAccepted += ledger.accepted.length;
        totalMerged += ledger.merged.length;
        totalRejected += ledger.rejected.length;
      }

      entities.push({ entityId, ledgers });
    } catch {
      // Skip unparseable files
    }
  }

  return {
    entities,
    stats: { totalAccepted, totalMerged, totalRejected },
  };
}

export interface UnionBuildResult {
  entities: Array<{ entityId: string; ledgers: UnionDispositionLedger[] }>;
  stats: {
    totalAccepted: number;
    totalMerged: number;
    totalRejected: number;
  };
}

/**
 * Write union results to disk.
 */
export function writeUnions(
  result: UnionBuildResult,
  outputDir: string = DEFAULT_OUTPUT,
): void {
  if (!existsSync(outputDir)) {
    const { mkdirSync } = require('node:fs');
    mkdirSync(outputDir, { recursive: true });
  }

  for (const entity of result.entities) {
    const slug = entity.entityId.replace(/[^a-zA-Z0-9_-]/g, '_');
    const path = join(outputDir, `${slug}.json`);
    writeFileSync(path, JSON.stringify(entity.ledgers, null, 2));
  }

  writeFileSync(
    join(outputDir, 'stats.json'),
    JSON.stringify(
      {
        generatedAt: new Date().toISOString(),
        ...result.stats,
        entityCount: result.entities.length,
      },
      null,
      2,
    ),
  );
}

// ---------------------------------------------------------------------------
// CLI entry point
// ---------------------------------------------------------------------------

function showHelp(): void {
  console.log(`
11_build_interval_union.ts — Build Interval Union (No.11)

Construct U = Wikipedia ∪ Wikidata ∪ OHM ∪ HA KG.
No intersection/cause/K2 gates. Semantic duplicate merge only.

Usage (future):
  npx tsx scripts/history-pipeline/11_build_interval_union.ts \\
    --packages data/interval-packages [--output data/union]

Options:
  --packages <dir>  Interval packages directory (default: data/interval-packages)
  --output <dir>    Output directory (default: data/union)
  --help            Show this help

This script is authored in WO-SCRIPT-01. Do NOT execute.
`);
}

if (process.argv.includes('--help') || process.argv.length < 3) {
  showHelp();
}
