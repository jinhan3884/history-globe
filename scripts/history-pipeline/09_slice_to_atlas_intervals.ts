/**
 * Project Alexandria — No.9 Slice to Atlas Intervals
 *
 * Assign historical facts/events/states/processes to the correct HA
 * (History Atlas) time intervals.
 *
 * Input:
 *   EntityHistoricalTimeline
 *   + existing Atlas/Spatial time intervals (from data/years.json + GeoJSON slices)
 *
 * Output:
 *   interval_fact_assignments — facts mapped to intervals with temporal
 *   relationship labels
 *
 * Temporal relationships:
 *   WITHIN, OVERLAPS, STARTS_IN, ENDS_IN, SPANS, CONTEXT_FOR
 *
 * Important:
 *   - Do not use a simple four-digit-year filter only
 *   - Preserve boundary-spanning processes
 *   - Preserve yearless context when supported by section/paragraph context
 *   - Do not force exact dates where source precision is low
 *
 * This script must make cases such as UK + selected year 1914 resolvable
 * through the corresponding HA interval when that interval contains 1914.
 *
 * Usage (future):
 *   npx tsx scripts/history-pipeline/09_slice_to_atlas_intervals.ts
 *     [--timelines data/timelines] [--years data/years.json]
 *     [--output <path>] [--help]
 *
 * This WO authors the script only. Do NOT execute.
 */

import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type {
  EntityHistoricalTimeline,
  HistoricalFact,
  IntervalFactAssignment,
  TemporalRelationship,
  TemporalCertainty,
} from './pipeline-types';

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const DEFAULT_YEARS_PATH = 'data/years.json';
const DEFAULT_TIMELINES_DIR = 'data/timelines';
const DEFAULT_OUTPUT = 'data/interval-assignments.json';

// ---------------------------------------------------------------------------
// Atlas interval types
// ---------------------------------------------------------------------------

export interface AtlasInterval {
  start: number;
  end: number;
  label: string;
  file: string;
}

/**
 * Load atlas intervals from data/years.json.
 * Each entry has { year, file, label } where year is the slice year.
 * Intervals are between consecutive slice years.
 */
export function loadAtlasIntervals(path: string = DEFAULT_YEARS_PATH): AtlasInterval[] {
  if (!existsSync(path)) return [];

  const years: Array<{ year: number; file: string; label: string }> =
    JSON.parse(readFileSync(path, 'utf8'));

  const intervals: AtlasInterval[] = [];
  for (let i = 0; i < years.length - 1; i++) {
    intervals.push({
      start: years[i]!.year,
      end: years[i + 1]!.year,
      label: `${years[i]!.label}–${years[i + 1]!.label}`,
      file: years[i]!.file,
    });
  }

  return intervals;
}

// ---------------------------------------------------------------------------
// Temporal relationship computation
// ---------------------------------------------------------------------------

/**
 * Determine the temporal relationship between a fact and an interval.
 */
export function computeTemporalRelationship(
  fact: HistoricalFact,
  interval: AtlasInterval,
): {
  relationship: TemporalRelationship;
  confidence: TemporalCertainty;
} {
  const factFrom = fact.validFrom;
  const factTo = fact.validTo;
  const factPoint = fact.eventDate;

  // Point event
  if (factPoint !== null) {
    if (factPoint >= interval.start && factPoint <= interval.end) {
      return { relationship: 'WITHIN', confidence: 'CERTAIN' };
    }
    // Could be context for the interval if close
    const margin = (interval.end - interval.start) * 0.5;
    if (factPoint >= interval.start - margin && factPoint <= interval.end + margin) {
      return { relationship: 'CONTEXT_FOR', confidence: 'PROBABLE' };
    }
    return { relationship: 'CONTEXT_FOR', confidence: 'AMBIGUOUS' };
  }

  // Undated fact
  if (factFrom === null && factTo === null) {
    // Yearless context: assign as context if the fact has some temporal hint
    if (fact.temporalHint) {
      return { relationship: 'CONTEXT_FOR', confidence: 'AMBIGUOUS' };
    }
    return { relationship: 'CONTEXT_FOR', confidence: 'UNKNOWN' };
  }

  // Durational fact
  const f = factFrom ?? -Infinity;
  const t = factTo ?? Infinity;

  // WITHIN: fact fully inside interval
  if (f >= interval.start && t <= interval.end) {
    return { relationship: 'WITHIN', confidence: 'CERTAIN' };
  }

  // SPANS: fact covers the entire interval
  if (f <= interval.start && t >= interval.end) {
    return { relationship: 'SPANS', confidence: 'CERTAIN' };
  }

  // STARTS_IN: fact starts within the interval but ends after
  if (f >= interval.start && f <= interval.end && t > interval.end) {
    return { relationship: 'STARTS_IN', confidence: 'CERTAIN' };
  }

  // ENDS_IN: fact starts before the interval but ends within
  if (f < interval.start && t >= interval.start && t <= interval.end) {
    return { relationship: 'ENDS_IN', confidence: 'CERTAIN' };
  }

  // OVERLAPS: partial overlap
  if (f <= interval.end && t >= interval.start) {
    return { relationship: 'OVERLAPS', confidence: 'PROBABLE' };
  }

  // CONTEXT_FOR: close but not overlapping
  const margin = (interval.end - interval.start) * 0.3;
  if (
    (t >= interval.start - margin && t < interval.start) ||
    (f <= interval.end + margin && f > interval.end)
  ) {
    return { relationship: 'CONTEXT_FOR', confidence: 'PROBABLE' };
  }

  return { relationship: 'CONTEXT_FOR', confidence: 'AMBIGUOUS' };
}

// ---------------------------------------------------------------------------
// Assignment builder
// ---------------------------------------------------------------------------

/**
 * Assign a single fact to all intervals it has a relationship with.
 */
export function assignFactToIntervals(
  fact: HistoricalFact,
  intervals: AtlasInterval[],
): IntervalFactAssignment[] {
  const assignments: IntervalFactAssignment[] = [];

  for (const interval of intervals) {
    const { relationship, confidence } = computeTemporalRelationship(
      fact,
      interval,
    );

    // Skip CONTEXT_FOR with UNKNOWN confidence for undated facts
    // unless the fact has a section/paragraph context
    if (
      relationship === 'CONTEXT_FOR' &&
      confidence === 'UNKNOWN' &&
      !fact.sectionTitle
    ) {
      continue;
    }

    assignments.push({
      entityId: fact.subjectEntityId,
      intervalStart: interval.start,
      intervalEnd: interval.end,
      factId: fact.factId,
      temporalRelationship: relationship,
      assignmentConfidence: confidence,
    });
  }

  return assignments;
}

/**
 * Assign all facts from a timeline to atlas intervals.
 */
export function assignTimelineToIntervals(
  timeline: EntityHistoricalTimeline,
  intervals: AtlasInterval[],
): IntervalFactAssignment[] {
  const allAssignments: IntervalFactAssignment[] = [];

  for (const fact of timeline.items) {
    allAssignments.push(...assignFactToIntervals(fact, intervals));
  }

  return allAssignments;
}

// ---------------------------------------------------------------------------
// Batch assignment
// ---------------------------------------------------------------------------

/**
 * Assign all timelines to atlas intervals.
 */
export function assignAllTimelines(
  timelinesDir: string,
  intervals: AtlasInterval[],
): {
  assignments: IntervalFactAssignment[];
  stats: {
    totalFacts: number;
    totalAssignments: number;
    byRelationship: Record<string, number>;
  };
} {
  const allAssignments: IntervalFactAssignment[] = [];

  if (!existsSync(timelinesDir)) {
    return { assignments: [], stats: { totalFacts: 0, totalAssignments: 0, byRelationship: {} } };
  }

  const files = readdirSync(timelinesDir).filter((f) => f.endsWith('.json') && f !== 'index.json');

  for (const file of files) {
    try {
      const timeline: EntityHistoricalTimeline = JSON.parse(
        readFileSync(join(timelinesDir, file), 'utf8'),
      );
      allAssignments.push(...assignTimelineToIntervals(timeline, intervals));
    } catch {
      // Skip unparseable files
    }
  }

  const byRelationship: Record<string, number> = {};
  for (const a of allAssignments) {
    byRelationship[a.temporalRelationship] =
      (byRelationship[a.temporalRelationship] ?? 0) + 1;
  }

  return {
    assignments: allAssignments,
    stats: {
      totalFacts: new Set(allAssignments.map((a) => a.factId)).size,
      totalAssignments: allAssignments.length,
      byRelationship,
    },
  };
}

// ---------------------------------------------------------------------------
// Lookup helper: entity + year → resolved interval
// ---------------------------------------------------------------------------

/**
 * Resolve the atlas interval for an entity at a given year.
 */
export function resolveIntervalForYear(
  year: number,
  intervals: AtlasInterval[],
): AtlasInterval | null {
  return intervals.find(
    (i) => year >= i.start && year < i.end,
  ) ?? null;
}

// ---------------------------------------------------------------------------
// CLI entry point
// ---------------------------------------------------------------------------

function showHelp(): void {
  console.log(`
09_slice_to_atlas_intervals.ts — Slice to Atlas Intervals (No.9)

Assign historical facts to the correct HA time intervals.

Usage (future):
  npx tsx scripts/history-pipeline/09_slice_to_atlas_intervals.ts \\
    --timelines data/timelines --years data/years.json [--output <path>]

Options:
  --timelines <dir>  Timelines directory (default: data/timelines)
  --years <path>     Years JSON path (default: data/years.json)
  --output <path>    Output path (default: data/interval-assignments.json)
  --help             Show this help

This script is authored in WO-SCRIPT-01. Do NOT execute.
`);
}

if (process.argv.includes('--help') || process.argv.length < 3) {
  showHelp();
}
