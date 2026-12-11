/**
 * Project Alexandria — No.18a Build Runtime Index
 *
 * Prepare deployable runtime index:
 *   Entity + Year → AtlasInterval → HistoricalIntervalPackage → Narrative/Data/Sources
 *
 * Reuses:
 *   - scripts/build-ui-index.ts (existing UI index builder)
 *   - scripts/research-n4/build-runtime-index.ts (N4 runtime index)
 *   - scripts/build-ui-bundle.ts (UI bundle builder)
 *
 * Usage (future):
 *   npx tsx scripts/history-pipeline/18a_build_runtime_index.ts
 *     [--packages data/interval-packages] [--narratives data/narratives]
 *     [--sources data/sources/store/manifest.json] [--output <path>] [--help]
 *
 * This WO authors the script only. Do NOT execute.
 */

import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { RuntimeIndex, RuntimeIndexEntry } from './pipeline-types';

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const DEFAULT_PACKAGES_DIR = 'data/interval-packages';
const DEFAULT_NARRATIVES_DIR = 'data/narratives';
const DEFAULT_OUTPUT = 'data/runtime-index.json';

// ---------------------------------------------------------------------------
// Runtime index builder
// ---------------------------------------------------------------------------

/**
 * Resolve the path to an entity's package file.
 */
export function entityPackagePath(
  entityId: string,
  packagesDir: string,
): string {
  const slug = entityId.replace(/[^a-zA-Z0-9_-]/g, '_');
  return join(packagesDir, `${slug}.json`);
}

/**
 * Resolve the path to an entity's narrative chunk file.
 */
export function entityNarrativePath(
  chunkId: string,
  narrativesDir: string,
): string | null {
  if (!existsSync(narrativesDir)) return null;
  const slug = chunkId.replace(/[^a-zA-Z0-9_-]/g, '_');
  const path = join(narrativesDir, `${slug}.json`);
  return existsSync(path) ? path : null;
}

/**
 * Build the runtime index from interval packages.
 */
export function buildRuntimeIndex(
  packagesDir: string,
  narrativesDir: string,
): RuntimeIndex {
  const entries: RuntimeIndexEntry[] = [];

  if (!existsSync(packagesDir)) {
    return { entries, generatedAt: new Date().toISOString(), version: 1 };
  }

  const files = readdirSync(packagesDir).filter(
    (f) => f.endsWith('.json') && f !== 'index.json',
  );

  for (const file of files) {
    try {
      const packages = JSON.parse(
        readFileSync(join(packagesDir, file), 'utf8'),
      ) as Array<{
        entityId: string;
        intervalStart: number;
        intervalEnd: number;
      }>;

      const entityId = packages[0]?.entityId ?? file.replace('.json', '');

      for (const pkg of packages) {
        // One entry per year in the interval (inclusive of endpoints)
        for (let year = pkg.intervalStart; year <= pkg.intervalEnd; year++) {
          const chunkId = `${pkg.entityId}_${pkg.intervalStart}_${pkg.intervalEnd}`;
          entries.push({
            entityId,
            year,
            intervalStart: pkg.intervalStart,
            intervalEnd: pkg.intervalEnd,
            packagePath: entityPackagePath(entityId, packagesDir),
            narrativePath: entityNarrativePath(chunkId, narrativesDir),
            dataPath: entityPackagePath(entityId, packagesDir),
            sourcesPath: join('data/sources/store', 'manifest.json'),
          });
        }
      }
    } catch {
      // Skip unparseable files
    }
  }

  return {
    entries,
    generatedAt: new Date().toISOString(),
    version: 1,
  };
}

// ---------------------------------------------------------------------------
// Runtime lookup helper
// ---------------------------------------------------------------------------

/**
 * Look up the runtime index entry for an entity at a given year.
 */
export function lookupRuntimeEntry(
  index: RuntimeIndex,
  entityId: string,
  year: number,
): RuntimeIndexEntry | null {
  return (
    index.entries.find(
      (e) =>
        e.entityId === entityId &&
        year >= e.intervalStart &&
        year <= e.intervalEnd,
    ) ?? null
  );
}

/**
 * List all years available for an entity.
 */
export function entityAvailableYears(
  index: RuntimeIndex,
  entityId: string,
): number[] {
  const years = new Set<number>();
  for (const entry of index.entries) {
    if (entry.entityId === entityId) {
      for (let y = entry.intervalStart; y <= entry.intervalEnd; y++) {
        years.add(y);
      }
    }
  }
  return [...years].sort((a, b) => a - b);
}

// ---------------------------------------------------------------------------
// CLI entry point
// ---------------------------------------------------------------------------

function showHelp(): void {
  console.log(`
18a_build_runtime_index.ts — Build Runtime Index (No.18a)

Prepare deployable runtime index:
  Entity + Year → AtlasInterval → Package → Narrative/Data/Sources

Reuses: scripts/build-ui-index.ts, scripts/research-n4/build-runtime-index.ts

Usage (future):
  npx tsx scripts/history-pipeline/18a_build_runtime_index.ts \\
    --packages data/interval-packages --narratives data/narratives [--output <path>]

Options:
  --packages <dir>     Interval packages directory (default: data/interval-packages)
  --narratives <dir>   Narratives directory (default: data/narratives)
  --output <path>      Output path (default: data/runtime-index.json)
  --help               Show this help

This script is authored in WO-SCRIPT-01. Do NOT execute.
`);
}

if (process.argv.includes('--help') || process.argv.length < 3) {
  showHelp();
}