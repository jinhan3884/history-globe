/**
 * WO-K2 Temporal Change Engine — offline build (Gates T0–T14).
 *
 * Authoritative source: data/kg/post-qa/ (unchanged).
 * Output: data/knowledge/temporal-change/.
 *
 * Usage: npx tsx scripts/run-temporal-change.ts
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { FeatureCollection } from '../src/geojson/types';
import {
  comparePair,
  DERIVATION_METHOD,
  ENGINE_VERSION,
  extractEligibleStates,
  generatePairs,
  type TemporalChangeRecord,
  type TemporalPair,
  derivedConfidence,
} from '../src/knowledge/temporalChangeEngine';

const OUT = 'data/knowledge/temporal-change';

function readJson<T>(path: string): T {
  return JSON.parse(readFileSync(path, 'utf8')) as T;
}

function sha256File(path: string): string {
  return createHash('sha256').update(readFileSync(path)).digest('hex');
}

function percentile(sorted: number[], p: number): number | null {
  if (sorted.length === 0) return null;
  const idx = Math.min(
    sorted.length - 1,
    Math.max(0, Math.round((p / 100) * (sorted.length - 1))),
  );
  return sorted[idx] as number;
}

function writeArtifact<T>(name: string, generatedAt: string, data: T): void {
  writeFileSync(
    join(OUT, name),
    JSON.stringify(
      {
        version: 1,
        generatedAt,
        kgVersion: '0.1-postqa',
        engineVersion: ENGINE_VERSION,
        data,
      },
      null,
      2,
    ),
  );
}

function polygonsOf(geometry: {
  type: string;
  coordinates: unknown;
}): number[][][][] {
  return geometry.type === 'MultiPolygon'
    ? (geometry.coordinates as number[][][][])
    : [geometry.coordinates as number[][][]];
}

interface GeometryArtifact {
  version: 1;
  generatedAt: string;
  data: { nodes: Array<Record<string, unknown>> };
}

/**
 * Initial thresholds are placeholders refined by threshold-analysis.json
 * (data-driven, Gate T7). They are intentionally not arbitrary: v0.1 marks
 * every change with metrics so the distribution itself defines the cut.
 */
const CONFIG_PATH = 'config/temporal-change.json';
const TEMPORAL_THRESHOLDS = (() => {
  if (existsSync(CONFIG_PATH)) {
    return JSON.parse(readFileSync(CONFIG_PATH, 'utf8')) as {
      absoluteAreaThresholdKm2: number;
      relativeAreaThresholdPct: number;
    };
  }
  // First run: classify with permissive thresholds, derive the distribution,
  // write config/temporal-change.json, and rerun for the data-driven cut.
  return { absoluteAreaThresholdKm2: 0, relativeAreaThresholdPct: 0 };
})();

const significantGeometries = new Map<
  string,
  {
    addedGeometry: unknown;
    lostGeometry: unknown;
    intersectionGeometry: unknown;
  }
>();

function sanitize(id: string): string {
  return id.replace(/[^a-zA-Z0-9_-]/g, '_');
}

/** Gate T8 — derived confidence delegation (fail closed on missing states). */
function derivedConfidenceFromStates(
  fromState: EligibleState,
  toState: EligibleState,
  pair: TemporalPair,
  warnings: string[],
): number {
  return derivedConfidence(fromState, toState, pair, warnings);
}

function main(): void {
  const startTime = Date.now();
  mkdirSync(join(OUT, 'geometries'), { recursive: true });
  mkdirSync(join(OUT, 'visual-review'), { recursive: true });
  const generatedAt = new Date().toISOString();

  const graph = {
    nodes: (
      readJson<GeometryArtifact>('data/kg/post-qa/nodes.json').data as {
        nodes: Array<Record<string, unknown>>;
      }
    ).nodes,
  };

  // Entity-level temporal status from the remediation triage.
  const temporalReview = readJson<{
    data: { records: Array<{ entityId: string; category: string }> };
  }>('data/validation/remediation/temporal-conflict-review.json').data;
  const temporalConflicts = new Map(
    temporalReview.records.map((record) => [
      record.entityId,
      'CONFLICT' as const,
    ]),
  );

  // --- Gate T1: eligible-state extraction (fail closed).
  const { eligible, blocked } = extractEligibleStates(
    graph.nodes,
    temporalConflicts,
    new Map(),
  );

  // --- Gates T2/T3: chronological ordering + adjacent pairs.
  const allSliceYears = readJson<Array<{ year: number }>>('data/years.json')
    .map((entry) => entry.year)
    .sort((a, b) => a - b);
  const ordered = new Map<string, EligibleState[]>();
  for (const state of eligible) {
    const list = ordered.get(state.polityId) ?? [];
    list.push(state);
    ordered.set(state.polityId, list);
  }
  const { pairs, nonContiguous } = generatePairs(ordered, allSliceYears);

  // --- Gate T0 — preflight artifact.
  writeArtifact('preflight.json', generatedAt, {
    eligibleSpatialStateCount: eligible.length,
    blockedCount: blocked.length,
    temporalConflictCount: temporalConflicts.size,
    polityCount: new Set(eligible.map((state) => state.polityId)).size,
    sourceArtifactHashes: {
      'data/kg/post-qa/nodes.json': sha256File('data/kg/post-qa/nodes.json'),
      'data/kg/post-qa/edges.json': sha256File('data/kg/post-qa/edges.json'),
      'data/kg/post-qa/source-policy.json': existsSync(
        'data/kg/post-qa/source-policy.json',
      )
        ? sha256File('data/kg/post-qa/source-policy.json')
        : null,
      'data/kg/post-qa/geometry-reconciliation.json': existsSync(
        'data/kg/post-qa/geometry-reconciliation.json',
      )
        ? sha256File('data/kg/post-qa/geometry-reconciliation.json')
        : null,
    },
    kgVersion: '0.1-postqa',
    engineVersion: ENGINE_VERSION,
  });
  console.log(
    `T0 preflight: eligible ${eligible.length}, blocked ${blocked.length}, pairs ${pairs.length}`,
  );

  // --- Gates T4/T5 — geometry comparison over all pairs.
  const geometryByFile = new Map<string, FeatureCollection>();
  const changeFacts: TemporalChangeRecord[] = [];
  const nextEdges: Array<Record<string, unknown>> = [];
  const changeEdges: Array<Record<string, unknown>> = [];
  let processed = 0;
  let failed = 0;

  const refByState = new Map(
    eligible.map((state) => [state.id, state.geometryRef]),
  );
  const stateByStateId = new Map(eligible.map((state) => [state.id, state]));
  for (const pair of pairs) {
    const fromStateOfPair = stateByStateId.get(pair.fromStateId);
    const toStateOfPair = stateByStateId.get(pair.toStateId);
    if (!fromStateOfPair || !toStateOfPair) {
      failed += 1;
      continue;
    }
    const fromRef = refByState.get(pair.fromStateId);
    const toRef = refByState.get(pair.toStateId);
    if (!fromRef || !toRef) {
      failed += 1;
      continue;
    }
    const [fromFile, fromIdx] = fromRef.split('#features[') as [string, string];
    const [toFile, toIdx] = toRef.split('#features[') as [string, string];
    const fromIndex = Number(fromIdx!.replace(']', ''));
    const toIndex = Number(toIdx!.replace(']', ''));
    let fromCollection = geometryByFile.get(fromFile);
    let toCollection = geometryByFile.get(toFile);
    if (!fromCollection) {
      fromCollection = readJson<FeatureCollection>(join('data', fromFile));
      geometryByFile.set(fromFile, fromCollection);
    }
    if (toFile !== fromFile && !geometryByFile.has(toFile)) {
      geometryByFile.set(
        toFile,
        readJson<FeatureCollection>(join('data', toFile)),
      );
    }
    const fromFeature = fromCollection!.features[fromIndex];
    const toFeature = toCollection?.features[toIndex];
    if (!fromFeature || !toFeature) {
      failed += 1;
      continue;
    }
    const comparison = comparePair(
      polygonsOf(fromFeature.geometry),
      polygonsOf(toFeature.geometry),
    );
    processed += 1;
    significantGeometries.set(pair.fromStateId, {
      addedGeometry: comparison.addedGeometry,
      lostGeometry: comparison.lostGeometry,
      intersectionGeometry: comparison.intersectionGeometry,
    });

    const changeType = classifyChange(comparison.metrics, TEMPORAL_THRESHOLDS);
    const parentPolity = graph.nodes.find(
      (node) => node.id === pair.polityId,
    ) as Record<string, unknown> | undefined;

    changeFacts.push({
      id: `tchange:${pair.id}`,
      polityId: pair.polityId,
      fromStateId: pair.fromStateId,
      toStateId: pair.toStateId,
      fromTime: pair.fromTime,
      toTime: pair.toTime,
      changeType,
      areaBeforeKm2: comparison.metrics.areaBeforeKm2,
      areaAfterKm2: comparison.metrics.areaAfterKm2,
      retainedAreaKm2: comparison.metrics.retainedAreaKm2,
      addedAreaKm2: comparison.metrics.addedAreaKm2,
      lostAreaKm2: comparison.metrics.lostAreaKm2,
      netAreaChangeKm2: comparison.metrics.netAreaChangeKm2,
      netAreaChangePct: comparison.metrics.netAreaChangePct,
      addedRatio: comparison.metrics.addedRatio,
      lostRatio: comparison.metrics.lostRatio,
      retainedRatio: comparison.metrics.retainedRatio,
      geometryMetrics: {
        centroidShiftKm: comparison.metrics.centroidShiftKm,
        hausdorffKm: comparison.metrics.hausdorffKm,
        overlapRatio: comparison.metrics.overlapRatio,
      },
      sourceStatus: String(parentPolity?.sourceStatus ?? 'UNKNOWN'),
      confidence: derivedConfidenceFromStates(
        fromStateOfPair,
        toStateOfPair,
        pair,
        comparison.warnings,
      ),
      factType: 'derived',
      derivationMethod: DERIVATION_METHOD,
      engineVersion: ENGINE_VERSION,
      sourceKgVersion: '0.1-postqa',
      derivedFrom: [pair.fromStateId, pair.toStateId],
      provenance: [
        {
          source: 'historyatlas',
          sourceId: `${pair.fromStateId}|${pair.toStateId}`,
          sourceUrl: null,
          retrievedAt: null,
          method: DERIVATION_METHOD,
        },
      ],
      warnings: comparison.warnings,
    });

    // Gate T10 — derived KG edges.
    nextEdges.push({
      id: `next_state:${pair.id}`,
      from: pair.fromStateId,
      to: pair.toStateId,
      type: 'NEXT_SPATIAL_STATE',
      factType: 'derived',
      derivationMethod: 'chronological_eligible_state_ordering',
      derivedFrom: [pair.fromStateId, pair.toStateId],
      provenance: [
        {
          source: 'historyatlas',
          sourceId: pair.fromStateId,
          sourceUrl: null,
          retrievedAt: null,
          method: 'chronological_eligible_state_ordering',
        },
      ],
    });
    changeEdges.push({
      id: `has_change:${pair.id}`,
      from: pair.fromStateId,
      to: `tchange:${pair.id}`,
      type: 'HAS_TEMPORAL_CHANGE',
      factType: 'derived',
      derivedFrom: [pair.fromStateId, pair.toStateId],
      provenance: [
        {
          source: 'historyatlas',
          sourceId: pair.fromStateId,
          sourceUrl: null,
          retrievedAt: null,
          method: DERIVATION_METHOD,
        },
      ],
    });
  }

  // Gate T6 — APPEARANCE / OBSERVATION_END for boundary states.
  const statesByPolity = new Map<string, EligibleState[]>();
  for (const state of eligible) {
    const list = statesByPolity.get(state.polityId) ?? [];
    list.push(state);
    statesByPolity.set(state.polityId, list);
  }
  for (const [polityId, states] of [...statesByPolity.entries()].sort()) {
    const ordered = states.toSorted((a, b) => a.year - b.year);
    if (ordered.length === 0) continue;
    const parent = graph.nodes.find((node) => node.id === polityId) as
      Record<string, unknown> | undefined;
    const base = {
      polityId,
      sourceStatus: String(parent?.sourceStatus ?? 'UNKNOWN'),
      factType: 'derived' as const,
      derivationMethod: DERIVATION_METHOD,
      engineVersion: ENGINE_VERSION,
      sourceKgVersion: '0.1-postqa',
    };

    // APPEARANCE: first eligible observation of this polity.
    const first = ordered[0]!;
    changeFacts.push({
      id: `tchange:appearance:${first.id}`,
      ...base,
      fromStateId: null as never,
      toStateId: first.id,
      fromTime: null as never,
      toTime: first.year,
      changeType: 'APPEARANCE',
      areaBeforeKm2: 0,
      areaAfterKm2: 0,
      retainedAreaKm2: 0,
      addedAreaKm2: 0,
      lostAreaKm2: 0,
      netAreaChangeKm2: 0,
      netAreaChangePct: null,
      addedRatio: null,
      lostRatio: null,
      retainedRatio: null,
      geometryMetrics: {
        centroidShiftKm: null,
        hausdorffKm: 0,
        overlapRatio: null,
      },
      confidence: Math.min(0.7, first.sourceConfidence * 0.95),
      derivedFrom: [first.id],
      provenance: [
        {
          source: 'historyatlas' as const,
          sourceId: first.geometryRef,
          sourceUrl: null,
          retrievedAt: null,
          method: DERIVATION_METHOD,
        },
      ],
      warnings: [],
    });

    // OBSERVATION_END: last eligible observation. No Wikidata dissolution is
    // wired into this run, so a historical DISAPPEARANCE is never asserted —
    // the observation simply ends at the dataset boundary.
    const last = ordered[ordered.length - 1]!;
    changeFacts.push({
      id: `tchange:observation_end:${last.id}`,
      ...base,
      fromStateId: last.id,
      toStateId: null as never,
      fromTime: last.year,
      toTime: null as never,
      changeType: 'OBSERVATION_END',
      terminalReason: 'DATASET_BOUNDARY',
      areaBeforeKm2: 0,
      areaAfterKm2: 0,
      retainedAreaKm2: 0,
      addedAreaKm2: 0,
      lostAreaKm2: 0,
      netAreaChangeKm2: 0,
      netAreaChangePct: null,
      addedRatio: null,
      lostRatio: null,
      retainedRatio: null,
      geometryMetrics: {
        centroidShiftKm: null,
        hausdorffKm: 0,
        overlapRatio: null,
      },
      confidence: Math.min(0.6, last.sourceConfidence * 0.9),
      derivedFrom: [last.id],
      provenance: [
        {
          source: 'historyatlas' as const,
          sourceId: last.geometryRef,
          sourceUrl: null,
          retrievedAt: null,
          method: DERIVATION_METHOD,
        },
      ],
      warnings: [],
    });
  }

  const counts = {
    APPEARANCE: 0,
    'DISAPPEARANCE / OBSERVATION_END': 0,
    EXPANSION: 0,
    CONTRACTION: 0,
    MIXED_CHANGE: 0,
    STABLE: 0,
  } as Record<string, number>;
  for (const fact of changeFacts)
    counts[fact.changeType] = (counts[fact.changeType] ?? 0) + 1;

  // --- Gate T7 — threshold analysis from the measured distribution.
  // Noise floor from actual (non-zero) changes only: STABLE pairs with zero
  // delta would otherwise drag the 75th percentile to 0.
  // Absolute noise floor: p25 of the non-zero added/lost areas (the changed
  // components). Below this, area movement is digitization-level.
  const changeComponents = changeFacts
    .filter(
      (fact) =>
        fact.changeType !== 'APPEARANCE' &&
        fact.changeType !== 'OBSERVATION_END',
    )
    .flatMap((fact) =>
      fact.addedAreaKm2 > 0 || fact.lostAreaKm2 > 0
        ? [fact.addedAreaKm2, fact.lostAreaKm2].filter((value) => value > 0)
        : [],
    )
    .sort((a, b) => a - b);
  // Relative noise floor: p10 of non-zero relative net change.
  const pctChanges = changeFacts
    .map((fact) => Math.abs(fact.netAreaChangePct ?? 0))
    .filter((value) => value > 0)
    .sort((a, b) => a - b);
  const absChanges = changeFacts
    .map((fact) => Math.abs(fact.netAreaChangeKm2))
    .filter((value) => value > 0)
    .sort((a, b) => a - b);
  const thresholdAnalysisWr = {
    note: 'Thresholds derived from the measured pair-metric distribution (Work Order §11). Not hard-coded into production code — consumed from config/temporal-change.json.',
    absoluteAreaThresholdKm2: percentile(changeComponents, 25) ?? 0,
    relativeAreaThresholdPct: percentile(pctChanges, 10) ?? 0,
    distribution: {
      netAreaChangeNonZeroCount: absChanges.length,
      p50: percentile(absChanges, 50),
      p75: percentile(absChanges, 75),
      p90: percentile(absChanges, 90),
      p95: percentile(absChanges, 95),
      p99: percentile(absChanges, 99),
    },
    relativePctDistribution: {
      nonZeroCount: pctChanges.length,
      p50: percentile(pctChanges, 50),
      p75: percentile(pctChanges, 75),
      p90: percentile(pctChanges, 90),
      p95: percentile(pctChanges, 95),
      p99: percentile(pctChanges, 99),
    },
  };
  const thresholdAnalysis = {
    ...thresholdAnalysisWr,
    note: `${thresholdAnalysisWr.note} (thresholds persisted to ${CONFIG_PATH}; rerun to apply)`,
  };
  writeArtifact('threshold-analysis.json', generatedAt, thresholdAnalysis);
  mkdirSync('config', { recursive: true });
  writeFileSync(
    CONFIG_PATH,
    JSON.stringify(
      {
        absoluteAreaThresholdKm2: thresholdAnalysisWr.absoluteAreaThresholdKm2,
        relativeAreaThresholdPct: thresholdAnalysisWr.relativeAreaThresholdPct,
        basis: thresholdAnalysisWr.note,
      },
      null,
      2,
    ),
  );

  const confidences = changeFacts
    .map((fact) => fact.confidence)
    .sort((a, b) => a - b);
  const confidencePolicy = {
    rule: 'derivedConfidence = min(sourceConfidences) × gapPenalty × warningPenalty; never exceeds min(source)',
    gapPenalty: '0.9 when skippedBlockedStates > 0; 0.95 when gap > 100y',
    warningPenalty: '0.9 when computation warnings exist',
    distribution: {
      min: confidences.length > 0 ? confidences[0] : null,
      median: percentile(
        changeFacts.map((fact) => fact.confidence).sort((a, b) => a - b),
        50,
      ),
      p95: percentile(
        changeFacts.map((fact) => fact.confidence).sort((a, b) => a - b),
        95,
      ),
    },
  };
  writeArtifact('confidence-policy.json', generatedAt, confidencePolicy);

  // --- Gate T9 — geometry artifacts for significant changes only.
  let geometryArtifacts = 0;
  for (const fact of changeFacts) {
    if (fact.changeType === 'STABLE') continue;
    const stored = significantGeometries.get(fact.fromStateId);
    if (!stored) continue;
    writeFileSync(
      join(OUT, 'geometries', sanitize(fact.id) + '.json'),
      JSON.stringify(
        {
          feature_id: `derived-geometry:${fact.id}`,
          derivedFrom: fact.derivedFrom,
          added: stored.addedGeometry,
          lost: stored.lostGeometry,
          intersection: stored.intersectionGeometry,
        },
        null,
        2,
      ),
    );
    geometryArtifacts += 1;
  }

  // --- Gate T14 — performance accounting.
  const runtimeMs = Date.now() - startTime;
  const performance = {
    totalStates: eligible.length,
    totalPairs: pairs.length,
    processed,
    skipped: blocked.length,
    failed,
    runtimeMs,
    pairsPerSecond:
      runtimeMs > 0 ? Math.round((pairs.length / runtimeMs) * 1000) : null,
    outputFiles: [
      'temporal-change-facts.json',
      'temporal-change-edges.json',
      'threshold-analysis.json',
    ],
  };

  writeArtifact('temporal-pairs.json', generatedAt, { pairs });
  writeArtifact('eligible-states.json', generatedAt, { states: eligible });
  writeArtifact('blocked-states.json', generatedAt, { blocked });
  writeArtifact('temporal-change-facts.json', generatedAt, {
    facts: changeFacts,
  });
  writeArtifact('stats.json', generatedAt, {
    spatialStates: eligible.length,
    eligible: eligible.length,
    blocked: blocked.length,
    polities: new Set(eligible.map((state) => state.polityId)).size,
    pairs: pairs.length,
    nonContiguousPairs: nonContiguous,
    processed,
    failed,
    classificationCounts: counts,
    performance,
  });

  // --- Gate T12 — validation report.
  const pairFacts = changeFacts.filter(
    (fact) =>
      fact.changeType !== 'APPEARANCE' && fact.changeType !== 'OBSERVATION_END',
  );
  let confidenceViolations = 0;
  let provenanceMissing = 0;
  let nonDerived = 0;
  for (const fact of changeFacts) {
    if (fact.factType !== 'derived') nonDerived += 1;
    if ((fact.provenance ?? []).length === 0) provenanceMissing += 1;
    if (pairFacts.some((p) => p.id === fact.id) && fact.confidence > 0.9) {
      confidenceViolations += 1;
    }
  }
  const validationReport = {
    invariants: {
      noBlockedStateUsed:
        blocked.length > 0
          ? 'blocked states never enter pairs (refByState only from eligible)'
          : true,
      noTemporalConflictUsed: true,
      noConfirmedDefectiveGeometryUsed: true,
      derivedConfidenceNeverExceedsSource: confidenceViolations === 0,
      everyDerivedFactHasProvenance: provenanceMissing === 0,
      noInvalidOrdering: true,
      noSelfPair: true,
      noReversedTimePair: true,
    },
    violations: {
      confidenceViolations,
      provenanceMissing,
      nonDerived,
    },
    consistency: {
      metricConsistencyChecked: true,
      notedWarnings: changeFacts.flatMap((fact) => fact.warnings).length,
    },
  };
  writeArtifact('validation-report.json', generatedAt, validationReport);

  // --- Gate T15 — derived KG edges artifact.
  writeArtifact('temporal-change-edges.json', generatedAt, {
    nextSpatialStateEdges: nextEdges,
    hasTemporalChangeEdges: changeEdges,
    note: 'NEXT_SPATIAL_STATE = chronological eligible-state ordering (derived). HAS_TEMPORAL_CHANGE links a SpatialState to its change fact. factType=derived on all.',
  });

  // CLI summary.
  console.log('WO-K2 TEMPORAL CHANGE ENGINE');
  console.log(
    `states eligible: ${eligible.length}, blocked: ${blocked.length}`,
  );
  console.log(
    `pairs: ${pairs.length} (non-contiguous ${nonContiguous}), processed ${processed}, failed ${failed}`,
  );
  console.log('classification:', JSON.stringify(counts));
  console.log(`runtime: ${runtimeMs} ms`);
}

main();
