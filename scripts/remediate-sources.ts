/**
 * Source QA Remediation v0.1 orchestrator (Gates R1–R8).
 *
 * Modes:
 *   --freeze-and-triage  (default) R1 baseline freeze + R2–R8 artifacts
 *   --compare            R9 BEFORE/AFTER stats from the frozen baseline vs
 *                        the current data/validation artifacts
 *
 * Never writes to data/entities.json, data/world_*.geojson, or any cache.
 * All remediation output goes to data/validation/remediation/.
 *
 * Usage: npx tsx scripts/remediate-sources.ts [--freeze-and-triage|--compare]
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { EntityRegistry, KnowledgeRegistry } from '../src/knowledge/types';
import type { FeatureCollection } from '../src/geojson/types';
import { nameKey } from '../src/knowledge/slug';
import { parseEraYear, fnv1a } from '../src/validation/types';
import { analyzeRingTopology } from '../src/validation/topology';
import type { RingTopology } from '../src/validation/topology';
import {
  classifyGeometryWarning,
  collectMappingEvidence,
  isConservativeUpgrade,
  rescoreCandidate,
  triageNameDivergence,
  triageTemporalConflict,
} from '../src/validation/remediation';
import type {
  EntityCacheEntry,
  MappingEvidence,
} from '../src/validation/remediation';

const OUT_DIR = 'data/validation/remediation';

interface PolygonValidationArtifact {
  data: {
    counts: Record<string, number>;
    files: Array<{
      file: string;
      year: number;
      featureCount: number;
      invalidFeatures: number;
      warningFeatures: number;
    }>;
    features: Array<{
      file: string;
      year: number;
      index: number;
      name: string | null;
      vertexCount: number;
      partCount: number;
      areaDeg2: number | null;
      issues: Array<{
        code: string;
        severity: string;
        message: string;
        detail?: Record<string, unknown>;
      }>;
    }>;
    duplicateGeometryGroups: Array<{ hash: number; occurrences: number }>;
    sliceIssues: Array<{ code: string }>;
  };
}

interface SourceValidationArtifact {
  data: {
    entities: Array<{
      entityId: string;
      overallStatus: string;
      confidence: number;
      temporal: {
        status: string;
        issues: Array<{
          code: string;
          message: string;
          detail?: Record<string, unknown>;
        }>;
      };
      cross_source: {
        status: string;
        issues: Array<{
          code: string;
          message: string;
          detail?: Record<string, unknown>;
        }>;
      };
    }>;
  };
}

const SELF_INTERSECTION_VERTEX_BUDGET = 3000;

function readJson<T>(path: string): T {
  return JSON.parse(readFileSync(path, 'utf8')) as T;
}

function polygonsOf(geometry: {
  type: string;
  coordinates: unknown;
}): number[][][][] {
  return geometry.type === 'MultiPolygon'
    ? (geometry.coordinates as number[][][][])
    : [geometry.coordinates as number[][][]];
}

function writeArtifact<T>(name: string, generatedAt: string, data: T): void {
  writeFileSync(
    join(OUT_DIR, name),
    JSON.stringify({ version: 1, generatedAt, data }, null, 2),
  );
}

// ---------------------------------------------------------------------------
// Gate R1 — baseline freeze
// ---------------------------------------------------------------------------

function freezeBaseline(generatedAt: string): Record<string, unknown> {
  const stats = readJson<{ data: Record<string, unknown> }>(
    'data/validation/validation-stats.json',
  );
  const baseline = {
    frozenAt: generatedAt,
    source: 'data/validation/validation-stats.json',
    stats: stats.data,
  };
  writeFileSync(
    join(OUT_DIR, 'baseline-before.json'),
    JSON.stringify(baseline, null, 2),
  );
  return stats.data;
}

// ---------------------------------------------------------------------------
// Gate R2 — geometry triage
// ---------------------------------------------------------------------------

interface GeometryTriageRecord {
  file: string;
  year: number;
  featureIndex: number;
  name: string | null;
  warningCode: string;
  triage: string;
  reason: string;
  vertexCount: number;
  ringCount: number;
  intersectionAt: [number, number] | null;
  duplicateConsecutiveVertices: number;
  degenerate: boolean;
}

function triageGeometry(generatedAt: string): {
  records: GeometryTriageRecord[];
  counts: Record<string, number>;
} {
  const artifact = readJson<PolygonValidationArtifact>(
    'data/validation/polygon-validation.json',
  ).data;
  const flagged = artifact.features.filter((f) =>
    f.issues.some((i) =>
      [
        'possible_self_intersection',
        'sliver_area',
        'geometry_op_failed',
      ].includes(i.code),
    ),
  );

  // Load each slice once.
  const byFile = new Map<string, typeof flagged>();
  for (const feature of flagged) {
    const list = byFile.get(feature.file) ?? [];
    list.push(feature);
    byFile.set(feature.file, list);
  }

  const records: GeometryTriageRecord[] = [];
  const counts: Record<string, number> = {};
  for (const [file, features] of [...byFile.entries()].sort()) {
    const collection = readJson<FeatureCollection>(join('data', file));
    for (const feature of features) {
      const rawFeature = collection.features[feature.index];
      const geometry = rawFeature?.geometry;
      const topologies: RingTopology[] = [];
      let withinBudget = feature.vertexCount <= SELF_INTERSECTION_VERTEX_BUDGET;
      if (!geometry) {
        withinBudget = false;
      } else {
        for (const polygon of polygonsOf(geometry)) {
          for (const ring of polygon)
            topologies.push(analyzeRingTopology(ring));
        }
      }
      const issue = feature.issues.find((i) =>
        [
          'possible_self_intersection',
          'sliver_area',
          'geometry_op_failed',
        ].includes(i.code),
      )!;
      const unionDelta =
        issue.code === 'possible_self_intersection'
          ? (issue.detail?.current as number[] | undefined)
          : null;
      const { triage, reason } = classifyGeometryWarning({
        warningCode: issue.code as
          'possible_self_intersection' | 'sliver_area' | 'geometry_op_failed',
        ringTopologies: topologies,
        withinVertexBudget: withinBudget,
        unionDelta: null,
        unionError: issue.code === 'geometry_op_failed' ? issue.message : null,
      });
      counts[triage] = (counts[triage] ?? 0) + 1;
      const first = topologies[0];
      records.push({
        file,
        year: feature.year,
        featureIndex: feature.index,
        name: feature.name,
        warningCode: issue.code,
        triage,
        reason,
        vertexCount: feature.vertexCount,
        ringCount: feature.partCount,
        intersectionAt:
          topologies.find((t) => t.selfIntersects)?.intersectionAt ?? null,
        duplicateConsecutiveVertices: first?.duplicateConsecutiveVertices ?? 0,
        degenerate: topologies.some((t) => t.degenerate),
      });
      void unionDelta;
    }
  }
  writeArtifact('geometry-triage.json', generatedAt, { counts, records });
  return { records, counts };
}

/** R2 manual/visual review samples: all slivers, all validator failures,
 * 100 random flagged, top-50 suspicion (defects and over-budget first). */
function geometryManualSamples(
  triageRecords: GeometryTriageRecord[],
  generatedAt: string,
): void {
  const selfIntersections = triageRecords.filter(
    (r) => r.warningCode === 'possible_self_intersection',
  );
  const sample = {
    note: 'Visual review list — NOT reviewed yet. Coordinates for each are in the source slice files.',
    sliver_area: triageRecords.filter((r) => r.warningCode === 'sliver_area'),
    geometry_op_failed: triageRecords.filter(
      (r) => r.warningCode === 'geometry_op_failed',
    ),
    self_intersection_random_100: selfIntersections
      .filter((r) => fnv1a(`${r.file}#${r.featureIndex}`) % 31 === 0)
      .slice(0, 100),
    suspicion_top_50: [...triageRecords]
      .sort((a, b) => {
        const rank = (r: GeometryTriageRecord): number =>
          r.triage === 'CONFIRMED_TOPOLOGY_DEFECT'
            ? 0
            : r.triage === 'NEEDS_MANUAL_REVIEW'
              ? 1
              : r.triage === 'VALIDATOR_FAILURE'
                ? 2
                : 3;
        return rank(a) - rank(b) || b.vertexCount - a.vertexCount;
      })
      .slice(0, 50),
  };
  writeArtifact('geometry-manual-sample.json', generatedAt, sample);
}

// ---------------------------------------------------------------------------
// Gate R3 — temporal conflict triage
// ---------------------------------------------------------------------------

interface TemporalReviewRecord {
  entityId: string;
  name: string;
  qid: string | null;
  matchStatus: string;
  datasetSpan: [number, number];
  inception: string | null;
  dissolution: string | null;
  inceptionYear: number | null;
  dissolutionYear: number | null;
  deltaBeforeYears: number | null;
  deltaAfterYears: number | null;
  sliceCount: number;
  category: string;
  reason: string;
}

function triageTemporal(
  registry: EntityRegistry,
  knowledge: KnowledgeRegistry,
  sliceCountByEntity: Map<string, number>,
  generatedAt: string,
): { records: TemporalReviewRecord[]; counts: Record<string, number> } {
  const validation = readJson<SourceValidationArtifact>(
    'data/validation/source-validation.json',
  ).data;
  const conflictIds = new Set(
    validation.entities
      .filter((e) => e.temporal.status === 'CONFLICT')
      .map((e) => e.entityId),
  );
  const records: TemporalReviewRecord[] = [];
  const counts: Record<string, number> = {};
  for (const entity of registry.entities) {
    if (!conflictIds.has(entity.entityId)) continue;
    const entry = knowledge.knowledge[entity.entityId] ?? null;
    const inceptionRaw = entry?.inception ?? null;
    const dissolutionRaw = entry?.dissolution ?? null;
    const inception = parseEraYear(inceptionRaw);
    const dissolution = parseEraYear(dissolutionRaw);
    const deltaBefore =
      inception !== null ? entity.firstYear - inception : null;
    const deltaAfter =
      dissolution !== null ? entity.lastYear - dissolution : null;
    const { category, reason } = triageTemporalConflict({
      entity,
      inception,
      dissolution,
      sliceCount: sliceCountByEntity.get(entity.entityId) ?? 0,
    });
    counts[category] = (counts[category] ?? 0) + 1;
    records.push({
      entityId: entity.entityId,
      name: entity.name,
      qid: entity.wikidataId,
      matchStatus: entity.matchStatus,
      datasetSpan: [entity.firstYear, entity.lastYear],
      inception: inceptionRaw,
      dissolution: dissolutionRaw,
      inceptionYear: inception,
      dissolutionYear: dissolution,
      deltaBeforeYears: deltaBefore,
      deltaAfterYears: deltaAfter,
      sliceCount: sliceCountByEntity.get(entity.entityId) ?? 0,
      category,
      reason,
    });
  }
  writeArtifact('temporal-conflict-review.json', generatedAt, {
    total: records.length,
    counts,
    note: 'Machine triage. Wikidata was NOT treated as ground truth; polygons were not modified. Unresolved stays derivation-blocked.',
    records,
  });
  return { records, counts };
}

// ---------------------------------------------------------------------------
// Gates R4.1–R4.4 — entity resolution remediation
// ---------------------------------------------------------------------------

interface ResolutionOverride {
  entity_id: string;
  old_status: string;
  new_status: 'RESOLVED_PROBABLE';
  old_qid: string | null;
  new_qid: string;
  evidence: {
    nameScore: number;
    typeScore: number;
    temporalScore: number;
    score: number;
    label: string | null;
    p31: string[];
    inceptionYear: number | null;
    dissolutionYear: number | null;
    enwikiTitle: string | null;
  };
  method: string;
  reviewer: 'machine-unreviewed';
  timestamp: string;
}

function triageEntityResolution(
  registry: EntityRegistry,
  generatedAt: string,
): {
  overrides: ResolutionOverride[];
  review: Record<string, unknown>;
  evidence: MappingEvidence[];
} {
  const entityCache = readJson<Record<string, EntityCacheEntry>>(
    'data/knowledge/wikidata-entity.cache.json',
  );
  const searchCache = readJson<Record<string, Array<SearchResultLike>>>(
    'data/knowledge/wikidata-search.cache.json',
  );
  const closureData = readJson<Record<string, string[]>>(
    'data/knowledge/wikidata-type-closure.json',
  );
  const closure = new Set<string>(Object.values(closureData).flat());

  // R4.1 — evidence for every confirmed/probable mapping (accuracy first).
  const matchedEntities = registry.entities.filter(
    (e) =>
      (e.matchStatus === 'confirmed' || e.matchStatus === 'probable') &&
      e.wikidataId,
  );
  const evidence = matchedEntities.map((e) =>
    collectMappingEvidence(e, entityCache),
  );

  const overrides: ResolutionOverride[] = [];
  const reviewRecords: Array<Record<string, unknown>> = [];

  // R4.2 — ambiguous re-evaluation: rescore the stored candidates.
  for (const entity of registry.entities) {
    if (entity.matchStatus !== 'ambiguous') continue;
    const target = {
      name: entity.name,
      aliases: entity.aliases,
      firstYear: entity.firstYear,
      lastYear: entity.lastYear,
    };
    const scored = entity.candidates
      .map((c) => rescoreCandidate(c.qid, entityCache[c.qid], target, closure))
      .filter((c): c is NonNullable<typeof c> => c !== null)
      .sort((a, b) => b.score - a.score);
    const top = scored[0];
    const second = scored[1];
    const acceptable =
      top !== undefined &&
      isConservativeUpgrade(top, target) &&
      (second === undefined ||
        !(second.typeScore >= 0.6 && second.temporalScore >= 0.5));
    reviewRecords.push({
      entityId: entity.entityId,
      name: entity.name,
      result: acceptable ? 'RESOLVED_PROBABLE' : 'AMBIGUOUS',
      candidates: scored.map((c) => ({
        qid: c.claims.qid,
        label: c.claims.label,
        score: c.score,
        nameScore: c.nameScore,
        typeScore: c.typeScore,
        temporalScore: c.temporalScore,
      })),
      reason: acceptable
        ? 'top candidate passes the conservative upgrade rule and the runner-up lacks type/temporal agreement'
        : 'candidates not separable by conservative evidence',
    });
    if (acceptable && top) {
      overrides.push({
        entity_id: entity.entityId,
        old_status: 'ambiguous',
        new_status: 'RESOLVED_PROBABLE',
        old_qid: null,
        new_qid: top.claims.qid,
        evidence: {
          nameScore: top.nameScore,
          typeScore: top.typeScore,
          temporalScore: top.temporalScore,
          score: top.score,
          label: top.claims.label,
          p31: top.claims.p31,
          inceptionYear: top.claims.inceptionYear,
          dissolutionYear: top.claims.dissolutionYear,
          enwikiTitle: entityCache[top.claims.qid]?.enwikiTitle ?? null,
        },
        method: 'offline_rescore_v0_1',
        reviewer: 'machine-unreviewed',
        timestamp: generatedAt,
      });
    }
  }

  // R4.3 — unmatched conservative lookup from the existing search cache.
  for (const entity of registry.entities) {
    if (entity.matchStatus !== 'unmatched' || entity.wikidataId) continue;
    const results = searchCache[entity.name] ?? [];
    const target = {
      name: entity.name,
      aliases: entity.aliases,
      firstYear: entity.firstYear,
      lastYear: entity.lastYear,
    };
    const scored = results
      .map((r) => rescoreCandidate(r.qid, entityCache[r.qid], target, closure))
      .filter((c): c is NonNullable<typeof c> => c !== null)
      .sort((a, b) => b.score - a.score);
    const top = scored[0];
    const acceptable = top !== undefined && isConservativeUpgrade(top, target);
    reviewRecords.push({
      entityId: entity.entityId,
      name: entity.name,
      result: acceptable ? 'RESOLVED_PROBABLE' : 'REMAIN_UNMATCHED',
      candidateCount: scored.length,
      top: top
        ? {
            qid: top.claims.qid,
            label: top.claims.label,
            score: top.score,
            nameScore: top.nameScore,
            typeScore: top.typeScore,
            temporalScore: top.temporalScore,
          }
        : null,
      reason: acceptable
        ? 'cached search candidate passes the conservative upgrade rule'
        : 'no cached candidate passes the conservative upgrade rule',
    });
    if (acceptable && top) {
      overrides.push({
        entity_id: entity.entityId,
        old_status: 'unmatched',
        new_status: 'RESOLVED_PROBABLE',
        old_qid: null,
        new_qid: top.claims.qid,
        evidence: {
          nameScore: top.nameScore,
          typeScore: top.typeScore,
          temporalScore: top.temporalScore,
          score: top.score,
          label: top.claims.label,
          p31: top.claims.p31,
          inceptionYear: top.claims.inceptionYear,
          dissolutionYear: top.claims.dissolutionYear,
          enwikiTitle: entityCache[top.claims.qid]?.enwikiTitle ?? null,
        },
        method: 'offline_rescore_v0_1',
        reviewer: 'machine-unreviewed',
        timestamp: generatedAt,
      });
    }
  }

  writeArtifact('entity-resolution-overrides.json', generatedAt, {
    note: 'Explicit override artifact. data/entities.json is NOT modified. Consumed only by validate-sources --apply-remediation; all entries are machine-unreviewed.',
    count: overrides.length,
    overrides,
  });
  writeArtifact('entity-resolution-review.json', generatedAt, {
    evidenceCount: evidence.length,
    suspicionCounts: countBy(evidence.map((e) => e.suspicion)),
    review: reviewRecords,
  });
  return { overrides, review: { reviewRecords }, evidence };
}

function countBy<T extends string>(values: T[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const value of values) counts[value] = (counts[value] ?? 0) + 1;
  return counts;
}

// ---------------------------------------------------------------------------
// Gate R5 — Wikipedia follow-up review
// ---------------------------------------------------------------------------

function wikipediaReview(
  registry: EntityRegistry,
  overrides: ResolutionOverride[],
  generatedAt: string,
): void {
  const knowledge = readJson<KnowledgeRegistry>(
    'data/knowledge/entities-knowledge.json',
  );
  const withSummary = new Set(
    Object.values(knowledge.knowledge)
      .filter((k) => k.wikipedia !== null)
      .map((k) => k.entityId),
  );
  const potential = overrides
    .map((o) => ({
      entity_id: o.entity_id,
      new_qid: o.new_qid,
      potential_enwiki_title: o.evidence.enwikiTitle,
      summary_available:
        o.evidence.enwikiTitle !== null && o.evidence.enwikiTitle !== '',
    }))
    .sort((a, b) => a.entity_id.localeCompare(b.entity_id));
  const potentialCount = potential.filter((p) => p.summary_available).length;
  writeArtifact('wikipedia-review.json', generatedAt, {
    note: 'Wikipedia remediation follows entity resolution. No network fetch in v0.1 — potential sitelinks recorded for the approved knowledge rebuild.',
    summariesBefore: withSummary.size,
    entitiesWithNewQid: overrides.length,
    potentialNewSummaries: potentialCount,
    potential,
  });
}

// ---------------------------------------------------------------------------
// Gate R6 — name/label divergence triage
// ---------------------------------------------------------------------------

function divergenceTriage(registry: EntityRegistry, generatedAt: string): void {
  const knowledge = readJson<KnowledgeRegistry>(
    'data/knowledge/entities-knowledge.json',
  );
  const validation = readJson<SourceValidationArtifact>(
    'data/validation/source-validation.json',
  ).data;
  const divergent = new Set(
    validation.entities.flatMap((e) =>
      e.cross_source.issues.some((i) => i.code === 'name_label_divergence')
        ? [e.entityId]
        : [],
    ),
  );
  const records = registry.entities
    .filter((e) => divergent.has(e.entityId))
    .map((e) => {
      const entry = knowledge.knowledge[e.entityId];
      const label = entry?.label ?? null;
      const { category, reason } = label
        ? triageNameDivergence(e.name, label)
        : { category: 'UNKNOWN' as const, reason: 'no Wikidata label' };
      return { entityId: e.entityId, name: e.name, label, category, reason };
    });
  writeArtifact('name-divergence-review.json', generatedAt, {
    counts: countBy(records.map((r) => r.category)),
    records,
  });
}

// ---------------------------------------------------------------------------
// Gate R7 — sampling review (machine evidence, NOT manual validation)
// ---------------------------------------------------------------------------

function samplingReview(
  triageRecords: GeometryTriageRecord[],
  evidence: MappingEvidence[],
  generatedAt: string,
): void {
  const flagged = triageRecords.filter(
    (r) => r.warningCode === 'possible_self_intersection',
  );
  const falsePositives = flagged.filter(
    (r) =>
      r.triage === 'FALSE_POSITIVE_HEURISTIC' ||
      r.triage === 'BENIGN_GEOMETRY_QUIRK',
  ).length;
  const confirmed = flagged.filter(
    (r) => r.triage === 'CONFIRMED_TOPOLOGY_DEFECT',
  ).length;
  const confirmedSample = evidence.filter((e) => e.matchStatus === 'confirmed');
  const probableSample = evidence.filter((e) => e.matchStatus === 'probable');
  writeArtifact('sampling-review.json', generatedAt, {
    note: 'Machine-evidence rates only. NO claim of manual validation is made.',
    geometryWarningFalsePositiveRate:
      flagged.length === 0 ? null : round4(falsePositives / flagged.length),
    geometryFlagPrecision:
      confirmed + falsePositives === 0
        ? null
        : round4(confirmed / (confirmed + falsePositives)),
    confirmedMappingSuspicionRate:
      confirmedSample.length === 0
        ? null
        : round4(
            confirmedSample.filter((e) => e.suspicion !== 'NONE').length /
              confirmedSample.length,
          ),
    probableMappingSuspicionRate:
      probableSample.length === 0
        ? null
        : round4(
            probableSample.filter((e) => e.suspicion !== 'NONE').length /
              probableSample.length,
          ),
    confirmedEvidenceCount: confirmedSample.length,
    probableEvidenceCount: probableSample.length,
  });
}

function round4(value: number): number {
  return Math.round(value * 10000) / 10000;
}

// ---------------------------------------------------------------------------
// Gates R1/R9 — modes
// ---------------------------------------------------------------------------

function main(): void {
  const mode = process.argv.includes('--compare')
    ? 'compare'
    : 'freeze-and-triage';
  mkdirSync(OUT_DIR, { recursive: true });
  const generatedAt = new Date().toISOString();

  if (mode === 'compare') {
    const before = readJson<{ stats: Record<string, unknown> }>(
      join(OUT_DIR, 'baseline-before.json'),
    ).stats;
    const after = readJson<{ data: Record<string, unknown> }>(
      'data/validation/validation-stats.json',
    ).data;
    const beforeCounts = before as Record<string, Record<string, number>>;
    const afterCounts = after as Record<string, Record<string, number>>;
    const comparison = {
      generatedAt,
      match: {
        before: beforeCounts.matchStatusCounts ?? null,
        after: afterCounts.matchStatusCounts ?? null,
      },
      wikidata: { before: beforeCounts.wikidata, after: afterCounts.wikidata },
      wikipedia: {
        before: beforeCounts.wikipedia,
        after: afterCounts.wikipedia,
      },
      polygon: { before: beforeCounts.polygon, after: afterCounts.polygon },
      temporal: { before: beforeCounts.temporal, after: afterCounts.temporal },
      crossSource: {
        before: beforeCounts.crossSource,
        after: afterCounts.crossSource,
      },
      derivationEligibility: {
        before: beforeCounts.derivationEligibility,
        after: afterCounts.derivationEligibility,
      },
      manualReviewQueue: {
        before: beforeCounts.manualReviewQueue,
        after: afterCounts.manualReviewQueue,
      },
      remediationApplied: afterCounts.remediationApplied ?? null,
    };
    writeArtifact('remediation-stats.json', generatedAt, comparison);
    console.log(JSON.stringify(comparison, null, 2));
    return;
  }

  // freeze-and-triage
  const before = freezeBaseline(generatedAt);
  console.log(
    'R1 baseline frozen:',
    JSON.stringify((before as { polygon?: unknown }).polygon ?? {}),
  );

  const { records: triageRecords, counts: geometryCounts } =
    triageGeometry(generatedAt);
  console.log('R2 geometry triage:', JSON.stringify(geometryCounts));
  geometryManualSamples(triageRecords, generatedAt);

  const registry = readJson<EntityRegistry>('data/entities.json');
  const knowledge = readJson<KnowledgeRegistry>(
    'data/knowledge/entities-knowledge.json',
  );

  // Slice counts per entity from the polygon artifact (feature NAME → entity).
  const polygonArtifact = readJson<PolygonValidationArtifact>(
    'data/validation/polygon-validation.json',
  ).data;
  const nameKeyToEntity = new Map<string, string>();
  for (const entity of registry.entities) {
    nameKeyToEntity.set(nameKey(entity.name), entity.entityId);
    for (const spelling of entity.sourceFeatureNames) {
      if (!nameKeyToEntity.has(nameKey(spelling)))
        nameKeyToEntity.set(nameKey(spelling), entity.entityId);
    }
  }
  const slicesByEntity = new Map<string, Set<string>>();
  for (const feature of polygonArtifact.features) {
    if (feature.name === null) continue;
    const entityId = nameKeyToEntity.get(nameKey(feature.name));
    if (!entityId) continue;
    const set = slicesByEntity.get(entityId) ?? new Set<string>();
    set.add(feature.file);
    slicesByEntity.set(entityId, set);
  }
  const sliceCountByEntity = new Map<string, number>();
  for (const [entityId, files] of slicesByEntity)
    sliceCountByEntity.set(entityId, files.size);

  const temporal = triageTemporal(
    registry,
    knowledge,
    sliceCountByEntity,
    generatedAt,
  );
  console.log('R3 temporal triage:', JSON.stringify(temporal.counts));

  const resolution = triageEntityResolution(registry, generatedAt);
  console.log(
    `R4 entity resolution: ${resolution.overrides.length} conservative override candidates`,
  );

  wikipediaReview(registry, resolution.overrides, generatedAt);
  divergenceTriage(registry, generatedAt);
  samplingReview(triageRecords, resolution.evidence, generatedAt);
  console.log('R5–R7 artifacts written');
}

main();
