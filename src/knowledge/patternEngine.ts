/**
 * WO-K5 — Historical Pattern & Sequence Engine v0.1 core.
 *
 * Descriptive sequence/pattern detection over the validated K layers.
 * Core rules:
 *   Pattern ≠ causation · Sequence ≠ historical law ·
 *   Transition frequency ≠ prediction.
 *
 * Only pair-derived TemporalChange facts are used for territorial sequences
 * (APPEARANCE / OBSERVATION_END are boundary facts, not transitions).
 * Same-time events are kept as unordered buckets unless source semantics
 * define an order. Pattern confidence never exceeds the weakest required
 * input confidence; support is stored separately from confidence.
 *
 * Browser-pure: no file IO.
 */
import type { Provenance } from '../kg/types';

export const CHANGE_SEQUENCE_METHOD = 'change_sequence_v0.1';
export const RUN_DETECTION_METHOD = 'run_detection_v0.1';
export const TRANSITION_FREQUENCY_METHOD = 'transition_frequency_v0.1';
export const EVENT_SEQUENCE_METHOD = 'event_sequence_v0.1';
export const RECURRENCE_METHOD = 'recurrence_v0.1';
export const RELATION_CHAIN_METHOD = 'relation_chain_v0.1';

export type PatternType =
  | 'CHANGE_SEQUENCE'
  | 'EVENT_SEQUENCE'
  | 'RELATION_CHAIN'
  | 'CONSECUTIVE_RUN'
  | 'RECURRENCE'
  | 'TRANSITION_FREQUENCY'
  | 'LONG_STABILITY'
  | 'REPEATED_EXPANSION'
  | 'REPEATED_CONTRACTION'
  | 'MIXED_TRANSITION';

export interface HistoricalPattern {
  id: string;
  patternType: PatternType;
  entityIds: string[];
  eventIds?: string[];
  temporalChangeIds?: string[];
  relationshipIds?: string[];
  startTime?: number | string | null;
  endTime?: number | string | null;
  sequence?: string[];
  sequenceLength?: number;
  occurrenceCount?: number;
  runLength?: number;
  metrics?: Record<string, number>;
  factType: 'derived';
  derivationMethod: string;
  confirmation: number;
  confidence: number;
  derivedFrom: string[];
  provenance: Provenance[];
  warnings?: string[];
}

export interface TemporalChangeFact {
  id: string;
  polityId: string;
  fromTime: number;
  toTime: number;
  changeType: string;
  confidence: number;
  continuity: 'CONTIGUOUS' | 'NON_CONTIGUOUS';
}

export interface EventRecord {
  id: string;
  polityId: string;
  startTime: number | null;
  endTime: number | null;
  eventType: string;
  confidence: number;
  sourceStatus: string;
}

export interface RelationshipRecord {
  id: string;
  fromId: string;
  toId: string;
  relationType: string;
  factType: string;
  confidence: number;
}

// ---------------------------------------------------------------------------
// P2 — deterministic same-time-safe ordering
// ---------------------------------------------------------------------------

/** Orders facts by time; equal-time items stay in a same-time bucket
 * (no arbitrary A→B). Returns buckets: array of arrays. */
export function bucketByTime<T>(
  items: T[],
  timeOf: (item: T) => number,
): T[][] {
  const sorted = items.toSorted((a, b) => timeOf(a) - timeOf(b));
  const buckets: T[][] = [];
  let current: T[] = [];
  let currentTime: number | null = null;
  for (const item of sorted) {
    const time = timeOf(item);
    if (currentTime !== null && time !== currentTime) {
      buckets.push(current);
      current = [];
    }
    current.push(item);
    currentTime = time;
  }
  if (current.length > 0) buckets.push(current);
  return buckets;
}

// ---------------------------------------------------------------------------
// P3 — territorial change sequences (pair facts only, per polity)
// ---------------------------------------------------------------------------

export interface ChangeSequence {
  polityId: string;
  sequence: string[];
  items: Array<{
    temporalChangeId: string;
    fromTime: number;
    toTime: number;
    confidence: number;
    nonContiguous: boolean;
  }>;
  confidence: number;
  derivedFrom: string[];
}

/** Pair-derived changes sorted by fromTime; APPEARANCE/OBSERVATION_END are
 * excluded by the caller. */
export function buildChangeSequences(
  byPolity: Map<string, TemporalChangeFact[]>,
): ChangeSequence[] {
  const sequences: ChangeSequence[] = [];
  for (const [polityId, facts] of [...byPolity.entries()].sort()) {
    const ordered = facts.toSorted((a, b) => a.fromTime - b.fromTime);
    sequences.push({
      polityId,
      sequence: ordered.map((fact) => fact.changeType),
      items: ordered.map((fact) => ({
        temporalChangeId: fact.id,
        fromTime: fact.fromTime,
        toTime: fact.toTime,
        confidence: fact.confidence,
        nonContiguous: fact.continuity === 'NON_CONTIGUOUS',
      })),
      confidence: Math.min(...ordered.map((fact) => fact.confidence)),
      derivedFrom: ordered.map((fact) => fact.id),
    });
  }
  return sequences;
}

// ---------------------------------------------------------------------------
// P4 — run detection (consecutive same-type) with thresholds
// ---------------------------------------------------------------------------

export function detectRuns(
  sequences: ChangeSequence[],
  runThreshold: number,
): HistoricalPattern[] {
  const patterns: HistoricalPattern[] = [];
  for (const sequence of sequences) {
    let runStart = 0;
    for (let i = 1; i <= sequence.sequence.length; i += 1) {
      const isEnd = i === sequence.sequence.length;
      if (!isEnd && sequence.sequence[i] === sequence.sequence[runStart])
        continue;
      const runLength = i - runStart;
      if (runLength >= runThreshold) {
        const type = sequence.sequence[runStart]!;
        const typeLabel =
          type === 'EXPANSION'
            ? 'REPEATED_EXPANSION'
            : type === 'CONTRACTION'
              ? 'REPEATED_CONTRACTION'
              : type === 'STABLE'
                ? 'LONG_STABILITY'
                : 'CONSECUTIVE_RUN';
        const runFacts = sequence.items.slice(runStart, i);
        patterns.push({
          id: `ha:pattern:${hash(`${typeLabel}|${sequence.polityId}|${runStart}|${runLength}`).slice(0, 10)}`,
          patternType: typeLabel as PatternType,
          entityIds: [sequence.polityId],
          temporalChangeIds: runFacts.map((item) => item.temporalChangeId),
          startTime: runFacts[0]!.fromTime,
          endTime: runFacts[runFacts.length - 1]!.toTime,
          sequence: runFacts.map(() => `${type}`),
          sequenceLength: runLength,
          runLength,
          metrics: { support: 1, runCount: runLength },
          factType: 'derived',
          derivationMethod: RUN_DETECTION_METHOD,
          confirmation: 0, // support metric, separate from confidence (placeholder, set by caller)
          confidence: Math.min(...runFacts.map((item) => item.confidence)),
          derivedFrom: runFacts.map((item) => item.temporalChangeId),
          provenance: [],
          warnings: [],
        });
      }
      runStart = i;
    }
  }
  return patterns;
}

// ---------------------------------------------------------------------------
// P5 — transition frequency matrix
// ---------------------------------------------------------------------------

export function transitionMatrix(sequences: ChangeSequence[]): Array<{
  fromType: string;
  toType: string;
  count: number;
  support: number;
  polityCount: number;
  averageConfidence: number;
}> {
  const stats = new Map<
    string,
    { count: number; polities: Set<string>; confidences: number[] }
  >();
  for (const sequence of sequences) {
    for (let i = 0; i < sequence.sequence.length - 1; i += 1) {
      const fromType = sequence.sequence[i]!;
      const toType = sequence.sequence[i + 1]!;
      const key = `${fromType}->${toType}`;
      const entry = stats.get(key) ?? {
        count: 0,
        polities: new Set<string>(),
        confidences: [],
      };
      entry.count += 1;
      entry.polities.add(sequence.polityId);
      entry.confidences.push(sequence.items[i + 1]?.confidence ?? 0);
      stats.set(key, entry);
    }
  }
  const total = [...stats.values()].reduce(
    (sum, entry) => sum + entry.count,
    0,
  );
  return [...stats.entries()]
    .map(([key, entry]) => {
      const [fromType, toType] = key.split('->') as [string, string];
      return {
        fromType,
        toType,
        count: entry.count,
        support: total > 0 ? entry.count / total : 0,
        polityCount: entry.polities.size,
        averageConfidence:
          entry.confidences.length > 0
            ? entry.confidences.reduce((sum, c) => sum + c, 0) /
              entry.confidences.length
            : 0,
      };
    })
    .sort((a, b) => b.count - a.count);
}

// ---------------------------------------------------------------------------
// P6/P7 — event sequences + recurrence (same-time-safe)
// ---------------------------------------------------------------------------

export function buildEventSequences(byPolity: Map<string, EventRecord[]>) {
  const sequences: Array<{
    polityId: string;
    buckets: string[][];
    items: EventRecord[];
    confidence: number;
  }> = [];
  for (const [polityId, events] of [...byPolity.entries()].sort()) {
    const sorted = events.toSorted(
      (a, b) =>
        (a.startTime ?? 0) - (b.startTime ?? 0) || a.id.localeCompare(b.id),
    );
    const buckets = bucketByTime(sorted, (event) => event.startTime ?? 0);
    sequences.push({
      polityId,
      buckets: buckets.map((bucket) => bucket.map((event) => event.eventType)),
      items: sorted,
      confidence: Math.min(...sorted.map((event) => event.confidence)),
    });
  }
  return sequences;
}

export function detectRecurrences(
  byPolity: Map<string, EventRecord[]>,
  recurrenceThreshold: number,
): HistoricalPattern[] {
  const patterns: HistoricalPattern[] = [];
  for (const [polityId, events] of [...byPolity.entries()].sort()) {
    const byType = new Map<string, EventRecord[]>();
    for (const event of events) {
      const list = byType.get(event.eventType) ?? [];
      list.push(event);
      byType.set(event.eventType, list);
    }
    for (const [eventType, list] of [...byType.entries()].sort()) {
      if (list.length >= recurrenceThreshold) {
        const ordered = list.toSorted(
          (a, b) => (a.startTime ?? 0) - (b.startTime ?? 0),
        );
        const intervals = ordered
          .slice(1)
          .map(
            (event, i) => (event.startTime ?? 0) - (ordered[i]!.startTime ?? 0),
          );
        patterns.push({
          id: `ha:pattern:${hash(`RECURRENCE|${polityId}|${eventType}`).slice(0, 10)}`,
          patternType: 'RECURRENCE',
          entityIds: [polityId],
          eventIds: ordered.map((event) => event.id),
          startTime: ordered[0]!.startTime,
          endTime: ordered[ordered.length - 1]!.endTime,
          sequence: ordered.map((event) => event.eventType),
          sequenceLength: ordered.length,
          occurrenceCount: ordered.length,
          metrics: {
            averageIntervalYears:
              intervals.length > 0
                ? intervals.reduce((sum, gap) => sum + gap, 0) /
                  intervals.length
                : 0,
          },
          factType: 'derived',
          derivationMethod: RECURRENCE_METHOD,
          confirmation: 0,
          confidence: Math.min(...ordered.map((event) => event.confidence)),
          derivedFrom: ordered.map((event) => event.id),
          provenance: [],
          warnings: [],
        });
      }
    }
  }
  return patterns;
}

// ---------------------------------------------------------------------------
// P8/P9 — predecessor/successor relation chains with branching/cycle safety
// ---------------------------------------------------------------------------

export interface RelationChainResult {
  chains: HistoricalPattern[];
  branched: HistoricalPattern[];
  cycles: string[][];
  cycleCount: number;
}

export function detectRelationChains(
  relationships: RelationshipRecord[],
  chainLengthThreshold: number,
): RelationChainResult {
  // Directed adjacency on SUCCESSOR_OF (A→B means A SUCCESSOR_OF B).
  const successByFrom = new Map<string, string[]>();
  const predecessorByTo = new Map<string, string[]>();
  for (const rel of relationships) {
    if (rel.relationType !== 'SUCCESSOR_OF' || rel.factType !== 'asserted')
      continue;
    const list = successByFrom.get(rel.fromId) ?? [];
    list.push(rel.toId);
    successByFrom.set(rel.fromId, list);
    const preds = predecessorByTo.get(rel.toId) ?? [];
    preds.push(rel.fromId);
    predecessorByTo.set(rel.toId, preds);
  }
  const follows = (a: string, b: string): boolean =>
    (successByFrom.get(a) ?? []).includes(b) ||
    (predecessorByTo.get(b) ?? []).includes(a);

  const chains: HistoricalPattern[] = [];
  const branched: HistoricalPattern[] = [];
  const cycles: string[][] = [];
  const visited = new Set<string>();
  for (const start of successByFrom.keys()) {
    if (visited.has(start)) continue;
    // Walk a linear chain while each node has exactly one successor and one
    // predecessor strictly on the path.
    const chain: string[] = [start];
    let current = start;
    const seen = new Set([start]);
    let isCycle = false;
    while (true) {
      const nexts = successByFrom.get(current) ?? [];
      if (nexts.length === 0) break;
      if (nexts.length > 1) break; // branching — handled separately
      const next = nexts[0]!;
      if (seen.has(next)) {
        isCycle = true;
        break;
      }
      chain.push(next);
      seen.add(next);
      current = next;
    }
    for (const node of chain) visited.add(node);
    if (isCycle) {
      cycles.push(chain);
      continue;
    }
    if (chain.length >= chainLengthThreshold) {
      const chainRels = relationships.filter(
        (rel) =>
          rel.relationType === 'SUCCESSOR_OF' &&
          chain.includes(rel.fromId) &&
          chain.includes(rel.toId),
      );
      chains.push({
        id: `ha:pattern:${hash(`RELATION_CHAIN|${chain.join('>')}`).slice(0, 10)}`,
        patternType: 'RELATION_CHAIN',
        entityIds: chain,
        startTime: null,
        endTime: null,
        sequence: chain,
        sequenceLength: chain.length,
        relationshipIds: chainRels.map((rel) => rel.id),
        metrics: { depth: chain.length - 1 },
        factType: 'derived',
        derivationMethod: RELATION_CHAIN_METHOD,
        confirmation: 0,
        confidence: Math.min(...chainRels.map((rel) => rel.confidence)),
        derivedFrom: chainRels.map((rel) => rel.id),
        provenance: [],
        warnings: [
          'source-linked predecessor chain — not a claim of continuous state or legal succession',
        ],
      });
    }
  }

  // Branching nodes: predecessors/successors with multiple outgoing edges.
  for (const [node, nexts] of [...successByFrom.entries()].sort()) {
    if (nexts.length > 1) {
      branched.push({
        id: `ha:pattern:${hash(`RELATION_CHAIN_BRANCH|${node}`).slice(0, 10)}`,
        patternType: 'RELATION_CHAIN',
        entityIds: [node, ...nexts],
        relationshipIds: relationships
          .filter(
            (rel) => rel.fromId === node && rel.relationType === 'SUCCESSOR_OF',
          )
          .map((rel) => rel.id),
        sequence: [node, ...nexts],
        sequenceLength: nexts.length + 1,
        metrics: { branchCount: nexts.length },
        factType: 'derived',
        derivationMethod: RELATION_CHAIN_METHOD,
        confirmation: 0,
        confidence: Math.min(
          ...relationships
            .filter(
              (rel) =>
                rel.fromId === node && rel.relationType === 'SUCCESSOR_OF',
            )
            .map((rel) => rel.confidence),
        ),
        derivedFrom: relationships
          .filter(
            (rel) => rel.fromId === node && rel.relationType === 'SUCCESSOR_OF',
          )
          .map((rel) => rel.id),
        provenance: [],
        warnings: [
          'branched successor structure — not forced into a single linear sequence',
        ],
      });
    }
  }
  void follows;
  return { chains, branched, cycles, cycleCount: cycles.length };
}

function hash(input: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}

/** P12 — pattern confidence ≤ weakest required input confidence. */
export function boundedPatternConfidence(
  requiredConfidences: number[],
): number {
  return Math.min(...requiredConfidences.filter((c) => c >= 0));
}
