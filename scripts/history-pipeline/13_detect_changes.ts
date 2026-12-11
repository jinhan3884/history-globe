/**
 * Project Alexandria — No.13 Detect Changes
 *
 * Build structured Change candidates from:
 *   - before/after states (consecutive interval observations)
 *   - K2 territorial changes (from Knowledge Graph spatial state transitions)
 *   - political changes
 *   - constitutional changes
 *   - governmental changes
 *   - administrative changes
 *   - diplomatic changes
 *   - military developments
 *   - social/economic developments where supported
 *
 * This script may prepare evidence bundles for later LLM review but must
 * not run a cloud LLM now.
 *
 * Reuses:
 *   - src/changeCause/types.ts (ChangeRecord)
 *   - scripts/run-temporal-change.ts (K2 temporal change detection)
 *   - scripts/build-change-cause-db.ts (existing change generation)
 *
 * Usage (future):
 *   npx tsx scripts/history-pipeline/13_detect_changes.ts
 *     [--observations data/observations.json] [--output <path>] [--help]
 *
 * This WO authors the script only. Do NOT execute.
 */

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import type { ObservationRecord } from '../../src/changeCause/types';
import type { ChangeType } from '../../src/changeCause/types';

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const DEFAULT_OUTPUT = 'data/changes.json';

// ---------------------------------------------------------------------------
// Change detection
// ---------------------------------------------------------------------------

export interface DetectedChange {
  entityId: string;
  fromInterval: { start: number; end: number };
  toInterval: { start: number; end: number };
  changeType: ChangeType;
  description: string;
  evidence: string[];
  confidence: 'HIGH' | 'MEDIUM' | 'LOW';
}

/**
 * Detect territorial changes by comparing observations across intervals.
 */
export function detectTerritorialChange(
  before: ObservationRecord,
  after: ObservationRecord,
): DetectedChange | null {
  const beforeStatus = before.status;
  const afterStatus = after.status;

  if (beforeStatus !== afterStatus) {
    return {
      entityId: before.entityId,
      fromInterval: { start: 0, end: 0 }, // filled by caller
      toInterval: { start: 0, end: 0 },
      changeType: 'TERRITORIAL_CHANGE',
      description: `Status changed: ${beforeStatus ?? 'unknown'} → ${afterStatus ?? 'unknown'}`,
      evidence: [],
      confidence: 'HIGH',
    };
  }

  return null;
}

/**
 * Detect government/institutional changes.
 */
export function detectGovernmentChange(
  before: ObservationRecord,
  after: ObservationRecord,
): DetectedChange | null {
  const beforeGov = before.government;
  const afterGov = after.government;

  if (beforeGov !== afterGov) {
    return {
      entityId: before.entityId,
      fromInterval: { start: 0, end: 0 },
      toInterval: { start: 0, end: 0 },
      changeType: 'GOVERNMENT_CHANGE',
      description: `Government changed: ${beforeGov ?? 'unknown'} → ${afterGov ?? 'unknown'}`,
      evidence: [],
      confidence: 'MEDIUM',
    };
  }

  return null;
}

/**
 * Detect capital changes.
 */
export function detectCapitalChange(
  before: ObservationRecord,
  after: ObservationRecord,
): DetectedChange | null {
  if (before.capital !== after.capital) {
    return {
      entityId: before.entityId,
      fromInterval: { start: 0, end: 0 },
      toInterval: { start: 0, end: 0 },
      changeType: 'CAPITAL_CHANGE',
      description: `Capital changed: ${before.capital ?? 'none'} → ${after.capital ?? 'none'}`,
      evidence: [],
      confidence: 'HIGH',
    };
  }

  return null;
}

/**
 * Detect administrative status changes.
 */
export function detectAdminChange(
  before: ObservationRecord,
  after: ObservationRecord,
): DetectedChange | null {
  if (before.administrativeStatus !== after.administrativeStatus) {
    return {
      entityId: before.entityId,
      fromInterval: { start: 0, end: 0 },
      toInterval: { start: 0, end: 0 },
      changeType: 'ADMINISTRATIVE_CHANGE',
      description: `Admin status changed: ${before.administrativeStatus ?? 'unknown'} → ${after.administrativeStatus ?? 'unknown'}`,
      evidence: [],
      confidence: 'MEDIUM',
    };
  }

  return null;
}

// ---------------------------------------------------------------------------
// Composite change detection
// ---------------------------------------------------------------------------

/**
 * Detect all changes between two consecutive observations.
 */
export function detectAllChanges(
  before: ObservationRecord & { intervalStart: number; intervalEnd: number },
  after: ObservationRecord & { intervalStart: number; intervalEnd: number },
): DetectedChange[] {
  const changes: DetectedChange[] = [];

  const territorial = detectTerritorialChange(before, after);
  if (territorial) {
    territorial.fromInterval = { start: before.intervalStart, end: before.intervalEnd };
    territorial.toInterval = { start: after.intervalStart, end: after.intervalEnd };
    changes.push(territorial);
  }

  const govChange = detectGovernmentChange(before, after);
  if (govChange) {
    govChange.fromInterval = { start: before.intervalStart, end: before.intervalEnd };
    govChange.toInterval = { start: after.intervalStart, end: after.intervalEnd };
    changes.push(govChange);
  }

  const capitalChange = detectCapitalChange(before, after);
  if (capitalChange) {
    capitalChange.fromInterval = { start: before.intervalStart, end: before.intervalEnd };
    capitalChange.toInterval = { start: after.intervalStart, end: after.intervalEnd };
    changes.push(capitalChange);
  }

  const adminChange = detectAdminChange(before, after);
  if (adminChange) {
    adminChange.fromInterval = { start: before.intervalStart, end: before.intervalEnd };
    adminChange.toInterval = { start: after.intervalStart, end: after.intervalEnd };
    changes.push(adminChange);
  }

  return changes;
}

// ---------------------------------------------------------------------------
// Batch change detection
// ---------------------------------------------------------------------------

export interface ObservationWithInterval {
  entityId: string;
  interval: { start: number; end: number };
  observation: ObservationRecord;
}

/**
 * Detect changes across all entity observations.
 */
export function detectAllEntityChanges(
  observations: ObservationWithInterval[],
): DetectedChange[] {
  const allChanges: DetectedChange[] = [];

  // Group by entity
  const byEntity = new Map<string, ObservationWithInterval[]>();
  for (const obs of observations) {
    const existing = byEntity.get(obs.entityId);
    if (existing) {
      existing.push(obs);
    } else {
      byEntity.set(obs.entityId, [obs]);
    }
  }

  // Sort each entity's observations by interval start
  for (const [, entityObs] of byEntity) {
    entityObs.sort((a, b) => a.interval.start - b.interval.start);

    // Detect changes between consecutive observations
    for (let i = 0; i < entityObs.length - 1; i++) {
      const before = entityObs[i]!;
      const after = entityObs[i + 1]!;
      allChanges.push(
        ...detectAllChanges(
          { ...before.observation, intervalStart: before.interval.start, intervalEnd: before.interval.end },
          { ...after.observation, intervalStart: after.interval.start, intervalEnd: after.interval.end },
        ),
      );
    }
  }

  return allChanges;
}

/**
 * Build evidence bundles for later LLM review.
 */
export function buildEvidenceBundle(
  change: DetectedChange,
  observations: ObservationWithInterval[],
): string[] {
  const evidence: string[] = [];

  for (const obs of observations) {
    if (
      obs.entityId === change.entityId &&
      (obs.interval.start === change.fromInterval.start ||
        obs.interval.start === change.toInterval.start)
    ) {
      if (obs.observation.sourceEvidence) {
        evidence.push(...obs.observation.sourceEvidence);
      }
    }
  }

  return evidence;
}

// ---------------------------------------------------------------------------
// CLI entry point
// ---------------------------------------------------------------------------

function showHelp(): void {
  console.log(`
13_detect_changes.ts — Detect Changes (No.13)

Build structured Change candidates from before/after state observations.

Reuses: src/changeCause/types.ts (ChangeRecord)

Usage (future):
  npx tsx scripts/history-pipeline/13_detect_changes.ts \\
    --observations data/observations.json [--output <path>]

Options:
  --observations <path>  Observations JSON
  --output <path>        Output path (default: data/changes.json)
  --help                 Show this help

This script is authored in WO-SCRIPT-01. Do NOT execute.
`);
}

if (process.argv.includes('--help') || process.argv.length < 3) {
  showHelp();
}
