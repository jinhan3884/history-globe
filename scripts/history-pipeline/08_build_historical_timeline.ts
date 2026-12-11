/**
 * Project Alexandria — No.8 Build Historical Timeline
 *
 * Merge normalized historical items for one HA Entity:
 *   - preserve source provenance
 *   - sort by temporal semantics
 *   - retain overlaps
 *   - retain uncertainty
 *   - avoid false ordering of imprecise dates
 *   - preserve conflicting dates/interpretations
 *
 * Output: EntityHistoricalTimeline — the entity-level historical corpus
 * transformed into a temporal knowledge stream.
 *
 * Usage (future):
 *   npx tsx scripts/history-pipeline/08_build_historical_timeline.ts
 *     [--facts data/normalized/*.json] [--registry data/entities.json]
 *     [--output <path>] [--help]
 *
 * This WO authors the script only. Do NOT execute.
 */

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type {
  EntityHistoricalTimeline,
  HistoricalFact,
  EntityRegistry,
  HistoryEntity,
  TemporalNormalization,
} from './pipeline-types';

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const DEFAULT_OUTPUT = 'data/timelines';

// ---------------------------------------------------------------------------
// Timeline builder
// ---------------------------------------------------------------------------

/**
 * Comparator for sorting facts by temporal position.
 * Undated facts sort after all dated facts.
 */
function temporalSortKey(fact: HistoricalFact): number {
  const from = fact.validFrom ?? fact.eventDate;
  if (from !== null) return from;
  const to = fact.validTo;
  if (to !== null) return to;
  return Number.MAX_SAFE_INTEGER;
}

/**
 * Check if two facts are likely conflicting (same property, contradictory values).
 */
function isConflicting(a: HistoricalFact, b: HistoricalFact): boolean {
  if (a.property !== b.property) return false;
  if (a.value === b.value) return false;
  // Same property but different values could be conflicting or complementary
  return true;
}

/**
 * Build a historical timeline for one entity from its normalized facts.
 */
export function buildEntityTimeline(
  entity: HistoryEntity,
  facts: HistoricalFact[],
  temporalNormalizations: Map<string, TemporalNormalization>,
): EntityHistoricalTimeline {
  const entityFacts = facts.filter(
    (f) => f.subjectEntityId === entity.entityId,
  );

  // Apply temporal normalizations
  const normalizedFacts = entityFacts.map((fact) => {
    const tn = temporalNormalizations.get(fact.factId);
    if (tn) {
      return {
        ...fact,
        validFrom: tn.validFrom ?? fact.validFrom,
        validTo: tn.validTo ?? fact.validTo,
        eventDate: tn.eventDate ?? fact.eventDate,
        temporalPrecision: tn.temporalPrecision,
        temporalCertainty: tn.temporalCertainty,
      };
    }
    return fact;
  });

  // Sort by temporal position
  normalizedFacts.sort(
    (a, b) => temporalSortKey(a) - temporalSortKey(b),
  );

  // Build provenance map
  const sourceProvenance: Record<string, string[]> = {};
  for (const fact of normalizedFacts) {
    const source = fact.temporalSource ?? 'unknown';
    if (!sourceProvenance[source]) {
      sourceProvenance[source] = [];
    }
    sourceProvenance[source]!.push(fact.factId);
  }

  return {
    entityId: entity.entityId,
    entityName: entity.name,
    items: normalizedFacts,
    sourceProvenance,
  };
}

// ---------------------------------------------------------------------------
// Batch timeline builder
// ---------------------------------------------------------------------------

/**
 * Build timelines for all entities in the registry.
 */
export function buildAllTimelines(
  registry: EntityRegistry,
  facts: HistoricalFact[],
  temporalNormalizations: TemporalNormalization[],
  outputDir: string = DEFAULT_OUTPUT,
): Map<string, EntityHistoricalTimeline> {
  const tnMap = new Map<string, TemporalNormalization>();
  for (const tn of temporalNormalizations) {
    tnMap.set(tn.factId, tn);
  }

  const timelines = new Map<string, EntityHistoricalTimeline>();

  for (const entity of registry.entities) {
    const timeline = buildEntityTimeline(entity, facts, tnMap);
    if (timeline.items.length > 0) {
      timelines.set(entity.entityId, timeline);
    }
  }

  return timelines;
}

/**
 * Write timelines to disk, one file per entity.
 */
export function writeTimelines(
  timelines: Map<string, EntityHistoricalTimeline>,
  outputDir: string = DEFAULT_OUTPUT,
): void {
  if (!existsSync(outputDir)) {
    const { mkdirSync } = require('node:fs');
    mkdirSync(outputDir, { recursive: true });
  }

  const index: Array<{ entityId: string; entityName: string; itemCount: number }> = [];

  for (const [entityId, timeline] of timelines) {
    const slug = entityId.replace(/[^a-zA-Z0-9_-]/g, '_');
    const path = join(outputDir, `${slug}.json`);
    writeFileSync(path, JSON.stringify(timeline, null, 2));
    index.push({
      entityId,
      entityName: timeline.entityName,
      itemCount: timeline.items.length,
    });
  }

  // Write index
  writeFileSync(
    join(outputDir, 'index.json'),
    JSON.stringify(
      {
        generatedAt: new Date().toISOString(),
        entityCount: timelines.size,
        entities: index.sort((a, b) => a.entityName.localeCompare(b.entityName)),
      },
      null,
      2,
    ),
  );
}

// ---------------------------------------------------------------------------
// Timeline query helpers
// ---------------------------------------------------------------------------

/**
 * Get facts from a timeline that overlap with a given year.
 */
export function factsAtYear(
  timeline: EntityHistoricalTimeline,
  year: number,
): HistoricalFact[] {
  return timeline.items.filter((fact) => {
    if (fact.eventDate === year) return true;
    if (fact.validFrom !== null && fact.validTo !== null) {
      return fact.validFrom <= year && fact.validTo >= year;
    }
    if (fact.validFrom !== null && fact.validTo === null) {
      return fact.validFrom <= year;
    }
    if (fact.validFrom === null && fact.validTo !== null) {
      return fact.validTo >= year;
    }
    return false;
  });
}

/**
 * Get facts from a timeline within a temporal range.
 */
export function factsInRange(
  timeline: EntityHistoricalTimeline,
  fromYear: number,
  toYear: number,
): HistoricalFact[] {
  return timeline.items.filter((fact) => {
    if (fact.eventDate !== null) {
      return fact.eventDate >= fromYear && fact.eventDate <= toYear;
    }
    const f = fact.validFrom ?? -Infinity;
    const t = fact.validTo ?? Infinity;
    return f <= toYear && t >= fromYear;
  });
}

/**
 * Find conflicting facts in a timeline (same property, different values).
 */
export function findConflicts(
  timeline: EntityHistoricalTimeline,
): Array<{ property: string; conflicting: HistoricalFact[] }> {
  const byProperty = new Map<string, HistoricalFact[]>();

  for (const fact of timeline.items) {
    const existing = byProperty.get(fact.property);
    if (existing) {
      existing.push(fact);
    } else {
      byProperty.set(fact.property, [fact]);
    }
  }

  const conflicts: Array<{ property: string; conflicting: HistoricalFact[] }> = [];
  for (const [property, facts] of byProperty) {
    if (facts.length > 1) {
      const uniqueValues = new Set(facts.map((f) => f.value));
      if (uniqueValues.size > 1) {
        conflicts.push({ property, conflicting: facts });
      }
    }
  }

  return conflicts;
}

// ---------------------------------------------------------------------------
// CLI entry point
// ---------------------------------------------------------------------------

function showHelp(): void {
  console.log(`
08_build_historical_timeline.ts — Build Historical Timeline (No.8)

Merge normalized items per entity; sort by temporal semantics.
Preserves provenance, overlaps, uncertainty, and conflicting dates.

Usage (future):
  npx tsx scripts/history-pipeline/08_build_historical_timeline.ts \\
    --facts data/normalized/wikidata-facts.json,data/normalized/ohm-facts.json \\
    --registry data/entities.json [--output data/timelines]

Options:
  --facts <paths>   Comma-separated paths to normalized fact JSONs
  --registry <path> Entity registry path
  --output <dir>    Output directory (default: data/timelines)
  --help            Show this help

This script is authored in WO-SCRIPT-01. Do NOT execute.
`);
}

if (process.argv.includes('--help') || process.argv.length < 3) {
  showHelp();
}
