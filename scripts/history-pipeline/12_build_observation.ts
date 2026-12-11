/**
 * Project Alexandria — No.12 Build Observation
 *
 * Construct structured Observation records from the interval union:
 *   - historical entity/status
 *   - territory/spatial state
 *   - government/institution
 *   - administrative status
 *   - relevant political/social/economic state
 *   - relevant relationships
 *
 * Important: Do not fabricate foundation/dissolution from first/last dataset
 * observation.
 *
 * Reuses:
 *   - src/changeCause/types.ts (ObservationRecord)
 *   - scripts/build-change-cause-db.ts (existing observation generation)
 *
 * Usage (future):
 *   npx tsx scripts/history-pipeline/12_build_observation.ts
 *     [--union data/union] [--output <path>] [--help]
 *
 * This WO authors the script only. Do NOT execute.
 */

import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type {
  HistoricalIntervalPackage,
  UnionDispositionLedger,
  UnionFact,
} from './pipeline-types';
import type { ObservationRecord } from '../../src/changeCause/types';

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const DEFAULT_UNION_DIR = 'data/union';
const DEFAULT_OUTPUT = 'data/observations.json';

// ---------------------------------------------------------------------------
// Observation builder
// ---------------------------------------------------------------------------

/**
 * Extract a display name from the union facts (prefer Wikipedia, fall back
 * to Wikidata or OHM).
 */
function extractEntityName(
  unionFacts: UnionFact[],
  defaultName: string,
): string {
  // Look for a name in Wikipedia facts first
  for (const uf of unionFacts) {
    if (
      uf.source === 'wikipedia' &&
      uf.fact.property === 'section_content' &&
      uf.fact.sectionTitle === null
    ) {
      return String(uf.fact.value);
    }
  }

  // Look for P31/P279 instance-of label
  for (const uf of unionFacts) {
    if (uf.source === 'wikidata' && uf.fact.property === 'P31') {
      return String(uf.fact.value);
    }
  }

  return defaultName;
}

/**
 * Determine the administrative/political status from union facts.
 */
function extractStatus(
  unionFacts: UnionFact[],
): string | null {
  for (const uf of unionFacts) {
    if (uf.fact.property === 'P31') {
      return `instance_of:${uf.fact.value}`;
    }
    if (uf.fact.property === 'spatial_boundary') {
      return 'sovereign_entity';
    }
  }
  return null;
}

/**
 * Extract capital from Wikidata facts (P36).
 */
function extractCapital(
  unionFacts: UnionFact[],
): string | null {
  for (const uf of unionFacts) {
    if (uf.fact.property === 'P36') {
      return String(uf.fact.value);
    }
  }
  return null;
}

/**
 * Build an ObservationRecord from an interval package and its union ledger.
 */
export function buildObservation(
  pkg: HistoricalIntervalPackage,
  ledger: UnionDispositionLedger,
): ObservationRecord {
  const allFacts = [
    ...ledger.accepted,
    ...ledger.merged,
  ];

  return {
    entityId: pkg.entityId,
    changeId: null,
    eventId: null,
    territory: null,
    capital: extractCapital(allFacts),
    status: extractStatus(allFacts),
    government: null,
    administrativeStatus: null,
    sourceStatus: 'CONFIRMED',
    sourceEvidence: pkg.sourceEvidence,
  } as ObservationRecord;
}

/**
 * Build observations for all entities.
 */
export function buildAllObservations(
  unionDir: string,
  packagesDir: string,
): {
  observations: Array<{ entityId: string; interval: { start: number; end: number }; observation: ObservationRecord }>;
  stats: { total: number };
} {
  const observations: Array<{
    entityId: string;
    interval: { start: number; end: number };
    observation: ObservationRecord;
  }> = [];

  if (!existsSync(unionDir)) {
    return { observations, stats: { total: 0 } };
  }

  const files = readdirSync(unionDir).filter(
    (f) => f.endsWith('.json') && f !== 'stats.json',
  );

  for (const file of files) {
    try {
      const ledgers = JSON.parse(
        readFileSync(join(unionDir, file), 'utf8'),
      ) as UnionDispositionLedger[];

      // Load corresponding packages
      const pkgFile = join(packagesDir, file);
      if (!existsSync(pkgFile)) continue;
      const packages = JSON.parse(
        readFileSync(pkgFile, 'utf8'),
      ) as HistoricalIntervalPackage[];

      for (let i = 0; i < Math.min(packages.length, ledgers.length); i++) {
        const obs = buildObservation(packages[i]!, ledgers[i]!);
        observations.push({
          entityId: packages[i]!.entityId,
          interval: {
            start: packages[i]!.intervalStart,
            end: packages[i]!.intervalEnd,
          },
          observation: obs,
        });
      }
    } catch {
      // Skip unparseable files
    }
  }

  return { observations, stats: { total: observations.length } };
}

// ---------------------------------------------------------------------------
// CLI entry point
// ---------------------------------------------------------------------------

function showHelp(): void {
  console.log(`
12_build_observation.ts — Build Observation (No.12)

Construct structured Observation records from the interval union.

Reuses: src/changeCause/types.ts (ObservationRecord)

Usage (future):
  npx tsx scripts/history-pipeline/12_build_observation.ts \\
    --union data/union --packages data/interval-packages [--output <path>]

Options:
  --union <dir>     Union directory (default: data/union)
  --packages <dir>  Interval packages directory (default: data/interval-packages)
  --output <path>   Output path (default: data/observations.json)
  --help            Show this help

This script is authored in WO-SCRIPT-01. Do NOT execute.
`);
}

if (process.argv.includes('--help') || process.argv.length < 3) {
  showHelp();
}
