/**
 * Project Alexandria — No.10 Build Interval Package
 *
 * Create the reusable pre-Narrative HistoricalIntervalPackage:
 *   entity_id, interval_start, interval_end, spatial_state,
 *   wikipedia_facts[], wikidata_facts[], ohm_facts[], ha_kg_facts[],
 *   temporal_assignments[], conflicts[], uncertainties[], source_evidence[]
 *
 * This is the input to the narrative authoring pipeline.
 * No Narrative writing here.
 *
 * Usage (future):
 *   npx tsx scripts/history-pipeline/10_build_interval_package.ts
 *     [--assignments data/interval-assignments.json]
 *     [--facts data/normalized/*.json] [--kg data/kg/*.json]
 *     [--output <dir>] [--help]
 *
 * This WO authors the script only. Do NOT execute.
 */

import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type {
  HistoricalFact,
  HistoricalIntervalPackage,
  IntervalFactAssignment,
  AtlasInterval,
} from './pipeline-types';

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const DEFAULT_OUTPUT = 'data/interval-packages';

// ---------------------------------------------------------------------------
// Package builder
// ---------------------------------------------------------------------------

/**
 * Build a HistoricalIntervalPackage for one entity at one atlas interval.
 */
export function buildIntervalPackage(
  entityId: string,
  interval: AtlasInterval,
  assignments: IntervalFactAssignment[],
  facts: Map<string, HistoricalFact>,
  kgFacts: HistoricalFact[],
): HistoricalIntervalPackage {
  // Get assignments for this entity and interval
  const entityAssignments = assignments.filter(
    (a) =>
      a.entityId === entityId &&
      a.intervalStart === interval.start &&
      a.intervalEnd === interval.end,
  );

  // Resolve assigned facts
  const assignedFactIds = new Set(entityAssignments.map((a) => a.factId));
  const assignedFacts: HistoricalFact[] = [];
  for (const factId of assignedFactIds) {
    const fact = facts.get(factId);
    if (fact) assignedFacts.push(fact);
  }

  // Split facts by source
  const wikipediaFacts = assignedFacts.filter(
    (f) => f.sourceStatementId === null && !f.factId.startsWith('ohm:'),
  );
  const wikidataFacts = assignedFacts.filter(
    (f) => f.temporalSource === 'wikidata',
  );
  const ohmFacts = assignedFacts.filter((f) => f.factId.startsWith('ohm:'));

  // Find conflicts (same property, different values in same interval)
  const conflicts: string[] = [];
  const byProperty = new Map<string, Set<string>>();
  for (const fact of assignedFacts) {
    const existing = byProperty.get(fact.property);
    if (existing) {
      existing.add(String(fact.value));
      if (existing.size > 1) {
        conflicts.push(
          `Conflicting values for "${fact.property}": ${[...existing].join(' vs ')}`,
        );
      }
    } else {
      byProperty.set(fact.property, new Set([String(fact.value)]));
    }
  }

  // Find uncertainties (low confidence assignments)
  const uncertainties: string[] = entityAssignments
    .filter((a) => a.assignmentConfidence === 'UNKNOWN' || a.assignmentConfidence === 'AMBIGUOUS')
    .map(
      (a) =>
        `Uncertain assignment: fact ${a.factId} (${a.temporalRelationship}, ${a.assignmentConfidence})`,
    );

  // Source evidence list
  const sourceEvidence = [
    ...new Set(assignedFacts.map((f) => f.evidenceLocator).filter((e): e is string => e !== null)),
  ];

  // KG facts relevant to this entity
  const entityKgFacts = kgFacts.filter(
    (f) => f.subjectEntityId === entityId,
  );

  return {
    entityId,
    intervalStart: interval.start,
    intervalEnd: interval.end,
    spatialState: null, // Populated from K2 when available
    wikipediaFacts,
    wikidataFacts,
    ohmFacts,
    haKgFacts: entityKgFacts,
    temporalAssignments: entityAssignments,
    conflicts: [...new Set(conflicts)],
    uncertainties,
    sourceEvidence,
  };
}

// ---------------------------------------------------------------------------
// Batch package builder
// ---------------------------------------------------------------------------

export interface BuildAllPackagesOptions {
  intervals: AtlasInterval[];
  assignments: IntervalFactAssignment[];
  facts: Map<string, HistoricalFact>;
  kgFacts: HistoricalFact[];
  outputDir: string;
}

/**
 * Build interval packages for all entities across all intervals.
 */
export function buildAllPackages(
  options: BuildAllPackagesOptions,
): Map<string, HistoricalIntervalPackage[]> {
  const { intervals, assignments, facts, kgFacts, outputDir } = options;

  // Group assignments by entity
  const entityIds = new Set(assignments.map((a) => a.entityId));
  const packagesByEntity = new Map<string, HistoricalIntervalPackage[]>();

  for (const entityId of entityIds) {
    const packages: HistoricalIntervalPackage[] = [];

    for (const interval of intervals) {
      const pkg = buildIntervalPackage(
        entityId,
        interval,
        assignments,
        facts,
        kgFacts,
      );

      // Only include packages with at least one fact
      if (
        pkg.wikipediaFacts.length > 0 ||
        pkg.wikidataFacts.length > 0 ||
        pkg.ohmFacts.length > 0 ||
        pkg.haKgFacts.length > 0
      ) {
        packages.push(pkg);
      }
    }

    if (packages.length > 0) {
      packagesByEntity.set(entityId, packages);
    }
  }

  return packagesByEntity;
}

/**
 * Write interval packages to disk.
 */
export function writePackages(
  packagesByEntity: Map<string, HistoricalIntervalPackage[]>,
  outputDir: string = DEFAULT_OUTPUT,
): void {
  if (!existsSync(outputDir)) {
    const { mkdirSync } = require('node:fs');
    mkdirSync(outputDir, { recursive: true });
  }

  const index: Array<{
    entityId: string;
    packageCount: number;
    intervals: Array<{ start: number; end: number }>;
  }> = [];

  for (const [entityId, packages] of packagesByEntity) {
    const slug = entityId.replace(/[^a-zA-Z0-9_-]/g, '_');
    const path = join(outputDir, `${slug}.json`);
    writeFileSync(path, JSON.stringify(packages, null, 2));

    index.push({
      entityId,
      packageCount: packages.length,
      intervals: packages.map((p) => ({
        start: p.intervalStart,
        end: p.intervalEnd,
      })),
    });
  }

  // Write index
  writeFileSync(
    join(outputDir, 'index.json'),
    JSON.stringify(
      {
        generatedAt: new Date().toISOString(),
        totalEntities: packagesByEntity.size,
        totalPackages: [...packagesByEntity.values()].reduce(
          (sum, pkgs) => sum + pkgs.length,
          0,
        ),
        entities: index,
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
10_build_interval_package.ts — Build Interval Package (No.10)

Create reusable HistoricalIntervalPackage for narrative authoring.

Usage (future):
  npx tsx scripts/history-pipeline/10_build_interval_package.ts \\
    --assignments data/interval-assignments.json \\
    --facts data/normalized/wikidata-facts.json \\
    --kg data/kg/nodes.json [--output data/interval-packages]

Options:
  --assignments <path>  Interval assignments JSON
  --facts <paths>       Comma-separated normalized fact JSONs
  --kg <path>           KG facts JSON (optional)
  --intervals <path>    Atlas intervals JSON (optional)
  --output <dir>        Output directory (default: data/interval-packages)
  --help                Show this help

This script is authored in WO-SCRIPT-01. Do NOT execute.
`);
}

if (process.argv.includes('--help') || process.argv.length < 3) {
  showHelp();
}
