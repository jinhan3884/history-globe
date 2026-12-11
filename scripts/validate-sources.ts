/**
 * Source Data Validation & Quality Gate v0.1 — orchestrator.
 *
 * Runs every validator offline against the existing artifacts and writes
 * data/validation/*.json. Original source data is never modified.
 *
 * Usage: npm run validate:sources
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { EntityRegistry, KnowledgeRegistry } from '../src/knowledge/types';
import type { FeatureCollection } from '../src/geojson/types';
import { nameKey } from '../src/knowledge/slug';
import type {
  EntityValidationRecord,
  ValidationIssue,
} from '../src/validation/types';
import { buildEntityRecord, fnv1a } from '../src/validation/types';
import { validateWikipedia } from '../src/validation/wikipedia';
import { validateWikidata } from '../src/validation/wikidata';
import {
  summarizeFeatures,
  validatePolygonCollection,
} from '../src/validation/polygons';
import type { PolygonFeatureCheck } from '../src/validation/polygons';
import { validateSlices, validateTemporal } from '../src/validation/temporal';
import type { YearEntry } from '../src/validation/temporal';
import { validateCrossSource } from '../src/validation/crossSource';

const OUT_DIR = 'data/validation';

interface GraphArtifact<T> {
  version: 1;
  generatedAt: string;
  data: T;
}

function readJson<T>(path: string): T {
  return JSON.parse(readFileSync(path, 'utf8')) as T;
}

function writeArtifact<T>(name: string, generatedAt: string, data: T): void {
  writeFileSync(
    join(OUT_DIR, name),
    JSON.stringify(
      { version: 1, generatedAt, data } satisfies GraphArtifact<T>,
      null,
      2,
    ),
  );
}

/** Suggested review action per issue code family. */
function suggestedAction(code: string): string {
  if (code.includes('qid') || code.includes('match') || code.includes('label'))
    return 'review-match';
  if (
    code.includes('temporal') ||
    code.includes('inception') ||
    code.includes('dissolution') ||
    code.includes('date') ||
    code.includes('year')
  )
    return 'review-dates';
  if (
    code.includes('geometry') ||
    code.includes('ring') ||
    code.includes('coordinate') ||
    code.includes('sliver') ||
    code.includes('intersection')
  )
    return 'review-geometry';
  if (
    code.includes('wiki') ||
    code.includes('summary') ||
    code.includes('sitelink')
  )
    return 'review-wikipedia';
  return 'manual-review';
}

function main(): void {
  const generatedAt = new Date().toISOString();
  const applyRemediation = process.argv.includes('--apply-remediation');
  const registry = readJson<EntityRegistry>('data/entities.json');

  // Remediation overrides (Gate R4.4/R9) — applied in-memory only; the
  // registry file on disk is never modified.
  let remediationApplied = 0;
  if (applyRemediation) {
    const overridePath =
      'data/validation/remediation/entity-resolution-overrides.json';
    try {
      const overrides = readJson<{
        data: {
          overrides: Array<{
            entity_id: string;
            new_qid: string;
            new_status: string;
            evidence: { score: number };
          }>;
        };
      }>(overridePath).data.overrides;
      const byId = new Map(registry.entities.map((e) => [e.entityId, e]));
      for (const override of overrides) {
        const entity = byId.get(override.entity_id);
        if (!entity) continue;
        // The knowledge JSON has no entry for newly resolved QIDs; the
        // validators will correctly treat them as probable-but-unknown.
        entity.wikidataId = override.new_qid;
        entity.matchStatus = 'probable';
        entity.matchMethod = 'remediation-override';
        entity.matchConfidence = override.evidence.score;
        remediationApplied += 1;
      }
    } catch {
      console.warn(
        'No remediation overrides found; running on the unmodified registry.',
      );
    }
  }

  const knowledge = readJson<KnowledgeRegistry>(
    'data/knowledge/entities-knowledge.json',
  );
  const years = readJson<YearEntry[]>('data/years.json');

  // --- Polygon validation (per slice; releases each collection after use).
  const polygonFeatures: PolygonFeatureCheck[] = [];
  const polygonFiles = [];
  const yearsByEntity = new Map<string, number[]>();
  const nameKeyToEntity = new Map<string, string>();
  for (const entity of registry.entities) {
    nameKeyToEntity.set(nameKey(entity.name), entity.entityId);
    for (const spelling of entity.sourceFeatureNames) {
      if (!nameKeyToEntity.has(nameKey(spelling)))
        nameKeyToEntity.set(nameKey(spelling), entity.entityId);
    }
  }
  const entityFeatures = new Map<string, PolygonFeatureCheck[]>();
  const duplicateGeometryGroups: Array<{
    file: string;
    hash: number;
    occurrences: number;
  }> = [];
  for (const { year, file } of years) {
    const collection = readJson<FeatureCollection>(join('data', file));
    const { features, fileCheck, duplicateGroups } = validatePolygonCollection(
      file,
      year,
      collection,
    );
    polygonFeatures.push(...features);
    polygonFiles.push(fileCheck);
    for (const group of duplicateGroups) {
      duplicateGeometryGroups.push({
        file,
        hash: group.hash,
        occurrences: group.occurrences,
      });
    }
    for (const feature of features) {
      if (feature.name === null) continue;
      const entityId = nameKeyToEntity.get(nameKey(feature.name));
      if (!entityId) continue;
      const yearList = yearsByEntity.get(entityId) ?? [];
      yearList.push(year);
      yearsByEntity.set(entityId, yearList);
      const featureList = entityFeatures.get(entityId) ?? [];
      featureList.push(feature);
      entityFeatures.set(entityId, featureList);
    }
  }
  const polygonCounts = summarizeFeatures(polygonFeatures);

  // --- Per-source validations.
  const sliceIssues = validateSlices(years);
  const wikidata = validateWikidata(registry, knowledge);
  const wikipedia = validateWikipedia(registry, knowledge);
  const temporal = validateTemporal(registry, knowledge, yearsByEntity);
  const crossSource = validateCrossSource(registry, knowledge);

  // --- Per-entity combined records (Work Order §12).
  const entityIds = registry.entities.map((e) => e.entityId).toSorted();
  const finalRecords: EntityValidationRecord[] = entityIds.map((entityId) => {
    const features = entityFeatures.get(entityId) ?? [];
    const polygonIssues: ValidationIssue[] = features.flatMap((f) => f.issues);
    const invalidFeatures = features.filter((f) =>
      f.issues.some((i) => i.severity === 'error'),
    ).length;
    const warningFeatures = features.filter((f) =>
      f.issues.some((i) => i.severity === 'warning'),
    ).length;
    const polygonStatus =
      invalidFeatures > 0
        ? 'INVALID'
        : warningFeatures > 0
          ? 'PROBABLE'
          : 'VALIDATED';
    const polygonConfidence =
      invalidFeatures > 0
        ? 0.1
        : warningFeatures > 0
          ? 0.7
          : features.length > 0
            ? 0.95
            : 0.5;
    return buildEntityRecord(entityId, {
      wikidata: wikidata.records[entityId]!,
      wikipedia: wikipedia.records[entityId]!,
      polygon: {
        status: polygonStatus,
        confidence: polygonConfidence,
        // Cap embedded issues; the full list lives in polygon-validation.json.
        issues: polygonIssues.slice(0, 20),
      },
      temporal: temporal.records[entityId]!,
      cross_source: crossSource.records[entityId]!,
    });
  });

  // --- Manual review queue (Work Order §16).
  const reviewQueue = finalRecords
    .filter(
      (r) =>
        ['AMBIGUOUS', 'CONFLICT', 'INVALID', 'UNMATCHED'].includes(
          r.overallStatus,
        ) ||
        (r.overallStatus === 'PROBABLE' && r.confidence < 0.7),
    )
    .flatMap((record) => {
      const axes = [
        'wikidata',
        'wikipedia',
        'polygon',
        'temporal',
        'cross_source',
      ] as const;
      return axes.flatMap((axis) =>
        record[axis].issues
          .filter(
            (issue) =>
              issue.severity !== 'info' || record.overallStatus === 'UNMATCHED',
          )
          .map((issue) => ({
            entity_id: record.entityId,
            source: axis,
            issue_type: issue.code,
            current_value: (issue.detail?.current ?? null) as unknown,
            conflicting_value: (issue.detail?.conflicting ?? null) as unknown,
            reason: issue.message,
            suggested_review_action: suggestedAction(issue.code),
          })),
      );
    });

  // --- Sampling QA (Work Order §17) — deterministic, not "manual-verified".
  const byFeatureCount = registry.entities.toSorted(
    (a, b) => b.featureCount - a.featureCount,
  );
  const flaggedEntityIds = new Set(
    finalRecords
      .filter((r) => r.overallStatus !== 'VALIDATED')
      .map((r) => r.entityId),
  );
  const sampling = {
    note: 'Automatically selected samples for human review. Manual validation has NOT been performed.',
    random: entityIds.filter((id) => fnv1a(id) % 61 === 0).slice(0, 100),
    critical: byFeatureCount.slice(0, 100).map((e) => e.entityId),
    flagged: [...flaggedEntityIds].toSorted().slice(0, 100),
  };

  // --- Stats (Work Order §18).
  const eligibilityCounts = { ALLOWED: 0, ALLOWED_WITH_WARNING: 0, BLOCKED: 0 };
  for (const record of finalRecords) eligibilityCounts[record.eligibility] += 1;
  const overallCounts: Record<string, number> = {};
  for (const record of finalRecords)
    overallCounts[record.overallStatus] =
      (overallCounts[record.overallStatus] ?? 0) + 1;

  mkdirSync(OUT_DIR, { recursive: true });
  writeArtifact('source-validation.json', generatedAt, {
    entities: finalRecords,
  });
  writeArtifact('wikidata-validation.json', generatedAt, {
    counts: wikidata.counts,
    records: wikidata.records,
  });
  writeArtifact('wikipedia-validation.json', generatedAt, {
    counts: wikipedia.counts,
    records: wikipedia.records,
  });
  writeArtifact('polygon-validation.json', generatedAt, {
    counts: polygonCounts,
    files: polygonFiles,
    features: polygonFeatures,

    sliceIssues,
    duplicateGeometryGroups,
  });
  writeArtifact('cross-source-validation.json', generatedAt, {
    counts: crossSource.counts,
    records: crossSource.records,
  });
  writeArtifact('derivation-eligibility.json', generatedAt, {
    policy: {
      VALIDATED: 'ALLOWED',
      PROBABLE: 'ALLOWED_WITH_WARNING',
      CONFLICT: 'BLOCKED',
      INVALID: 'BLOCKED',
      UNMATCHED: 'BLOCKED (external-source derivation)',
      UNKNOWN: 'BLOCKED unless explicitly supported',
    },
    confidencePropagation:
      'derived confidence <= minimum confidence of required source records',
    counts: eligibilityCounts,
    entities: finalRecords.map((r) => ({
      entity_id: r.entityId,
      eligibility: r.eligibility,
      propagated_confidence: r.propagatedConfidence,
    })),
  });
  writeArtifact('manual-review-queue.json', generatedAt, {
    count: reviewQueue.length,
    items: reviewQueue,
  });
  writeArtifact('sampling-qa.json', generatedAt, sampling);
  writeArtifact('validation-stats.json', generatedAt, {
    entities: registry.entities.length,
    spatialStates: [...yearsByEntity.values()].reduce(
      (sum, list) => sum + new Set(list).size,
      0,
    ),
    polygonFeatures: polygonFeatures.length,
    wikidata: wikidata.counts,
    wikipedia: wikipedia.counts,
    polygon: polygonCounts,
    temporal: temporal.counts,
    crossSource: crossSource.counts,
    overall: overallCounts,
    derivationEligibility: eligibilityCounts,
    manualReviewQueue: reviewQueue.length,
    matchStatusCounts: countByValue(
      registry.entities.map((e) => e.matchStatus),
    ),
    remediationApplied,
  });

  // CLI summary.
  console.log('SOURCE DATA QUALITY REPORT');
  console.log(
    `Entities: ${registry.entities.length}, Polygon features: ${polygonFeatures.length}`,
  );
  console.log('Wikidata:', JSON.stringify(wikidata.counts));
  console.log('Wikipedia:', JSON.stringify(wikipedia.counts));
  console.log('Polygon:', JSON.stringify(polygonCounts));
  console.log('Temporal:', JSON.stringify(temporal.counts));
  console.log('Cross-source:', JSON.stringify(crossSource.counts));
  console.log('Derivation eligibility:', JSON.stringify(eligibilityCounts));
  console.log(`Manual review queue: ${reviewQueue.length} items`);
  if (applyRemediation)
    console.log(
      `Remediation overrides applied (in-memory): ${remediationApplied}`,
    );
}

function countByValue<T extends string>(values: T[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const value of values) counts[value] = (counts[value] ?? 0) + 1;
  return counts;
}

main();
