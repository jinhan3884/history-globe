/**
 * Post-QA Knowledge Graph v0.1 — source policy + build (Gates K2–K8).
 *
 * Policy frozen here, consumed by scripts/kg-rebuild-post-qa.ts:
 *   K2 entity resolution — CONFIRMED/PROBABLE may carry asserted external
 *     relations; AMBIGUOUS/UNMATCHED keep only the internal polity node.
 *   K3 temporal — CONFLICT entities keep nodes/metadata but are blocked from
 *     temporal derivation.
 *   K5 SpatialState — per-feature geometry status from the repair ledger.
 *   K6 — asserted relations only (no NEXT_SPATIAL_STATE in POST-QA).
 */
import type {
  EntityRegistry,
  KnowledgeRegistry,
  HistoryEntity,
} from '../knowledge/types';
import type { Feature, FeatureCollection } from '../geojson/types';
import { nameKey } from '../knowledge/slug';
import {
  buildEntityLookup,
  entityToPolityNode,
} from '../kg/transforms/entities';
import { analyzeRingTopology } from './topology';
import { parseEraYear, TEMPORAL_TOLERANCE_YEARS } from './types';
import type { KGEdge, KGNode } from '../kg/types';
import { edgeId, spatialStateId } from '../kg/ontology';

export type SourceStatus = 'CONFIRMED' | 'PROBABLE' | 'AMBIGUOUS' | 'UNMATCHED';
export type ReviewStatus =
  'HUMAN_REVIEWED' | 'MACHINE_UNREVIEWED' | 'MACHINE_ACCEPTED';

// ---------------------------------------------------------------------------
// K1 — geometry reconciliation
// ---------------------------------------------------------------------------

export interface GeoStatus {
  geometryStatus:
    'VALIDATED_AFTER_REPAIR' | 'CONFIRMED_TOPOLOGY_DEFECT' | 'VALIDATED';
  quarantineStatus: 'RELEASED' | 'QUARANTINED' | 'NONE';
  derivationAllowed: boolean;
  repairStatus: string;
  repairVersion: string | null;
}

function polygonsOf(geometry: {
  type: string;
  coordinates: unknown;
}): number[][][][] {
  return geometry.type === 'MultiPolygon'
    ? (geometry.coordinates as number[][][][])
    : [geometry.coordinates as number[][][]];
}

export function featureDefective(geometry: {
  type: string;
  coordinates: unknown;
}): boolean {
  for (const polygon of polygonsOf(geometry)) {
    for (const ring of polygon) {
      if (analyzeRingTopology(ring).selfIntersects) return true;
    }
  }
  return false;
}

export interface GeoReconciliation {
  statuses: Map<string, GeoStatus>;
  releasedIds: Set<string>;
  counts: {
    totalFeatures: number;
    confirmedDefects: number;
    quarantined: number;
    releasedStillValid: number;
    clean: number;
  };
  invariantViolations: string[];
}

/**
 * Authoritative geometry accounting. Reads the current production slices AND
 * the pre-repair backup so every repaired/defective feature is classified by
 * its actual current geometry, not by stale lists.
 */
export interface ReconciliationInputs {
  released: string[];
  remaining: Array<{ feature_id: string; status: string }>;
  acceptedMethodByFeature: Map<string, string>;
  /** current production geometry per file */
  current: Map<string, FeatureCollection>;
  /** pre-repair backup geometry per file */
  backup: Map<string, FeatureCollection>;
}

export function reconcileGeometry(
  files: string[],
  inputs: ReconciliationInputs,
  write: (name: string, data: unknown) => void,
): GeoReconciliation {
  const statuses = new Map<string, GeoStatus>();
  const records: Array<Record<string, unknown>> = [];
  const invariantViolations: string[] = [];
  const releasedIds = new Set<string>(inputs.released);

  let defects = 0;
  let quarantined = 0;
  let clean = 0;

  for (const file of files) {
    const current = inputs.current.get(file)!;
    const backup = inputs.backup.get(file)!;
    current.features.forEach((feature: Feature, index: number) => {
      const featureId = `${file}#features[${index}]`;
      const currentDefective = featureDefective(feature.geometry);
      const backupDefective = featureDefective(
        backup.features[index]!.geometry,
      );
      const released = releasedIds.has(featureId);

      let status: GeoStatus;
      if (!currentDefective && released) {
        status = {
          geometryStatus: 'VALIDATED_AFTER_REPAIR',
          quarantineStatus: 'RELEASED',
          derivationAllowed: true,
          repairStatus:
            inputs.acceptedMethodByFeature.get(featureId) ?? 'REPAIR_APPLIED',
          repairVersion: '0.1',
        };
      } else if (currentDefective) {
        status = {
          geometryStatus: 'CONFIRMED_TOPOLOGY_DEFECT',
          quarantineStatus: 'QUARANTINED',
          derivationAllowed: false,
          repairStatus: 'NOT_REPAIRED',
          repairVersion: null,
        };
        defects += 1;
        quarantined += 1;
        records.push({
          feature_id: featureId,
          source_file: file,
          geometry_status: status.geometryStatus,
          quarantine_status: status.quarantineStatus,
          derivation_allowed: status.derivationAllowed,
          repair_status: status.repairStatus,
          reason:
            'confirmed topology defect — geometry-derived derivation blocked',
        });
        if (released) {
          // The release list was produced before the final regeneration;
          // current geometry is the truth.
          releasedIds.delete(featureId);
          records.push({
            feature_id: featureId,
            note: 'listed as released but still defective — re-quarantined by reconciliation',
          });
        }
      } else {
        status = {
          geometryStatus: 'VALIDATED',
          quarantineStatus: 'NONE',
          derivationAllowed: true,
          repairStatus: backupDefective ? 'REPAIR_APPLIED' : 'CLEAN',
          repairVersion: backupDefective ? '0.1' : null,
        };
        clean += 1;
      }
      statuses.set(featureId, status);
    });
  }

  // Invariant enforcement: defects are always blocked.
  for (const [featureId, status] of statuses) {
    if (
      status.geometryStatus === 'CONFIRMED_TOPOLOGY_DEFECT' &&
      status.derivationAllowed
    ) {
      invariantViolations.push(
        `${featureId}: defect with derivationAllowed=true`,
      );
    }
  }

  const payload = {
    confirmedDefects: defects,
    quarantined: quarantined,
    releasedValidated: [...statuses.values()].filter(
      (s) => s.geometryStatus === 'VALIDATED_AFTER_REPAIR',
    ).length,
    clean: clean,
    invariantViolations,
    accounting: {
      note: '258 (quarantine-release remaining) covered the original 327-set; 19 heuristic-missed pre-existing defects outside that set are quarantined by the same invariant, and one feature may carry several defective rings (counted once). Defect counts are therefore feature-level, not ring-level, and need not sum exactly.',
      preRepairDefects: 327,
      repairedReleased: releasedIds.size,
      finalConfirmedDefects: defects,
    },
    records: records.slice(0, 500),
    recordCount: records.length,
  };
  write('geometry-reconciliation.json', payload);
  console.log(
    `K1 geometry: defects ${defects}, quarantined ${quarantined}, released ${releasedIds.size}, violations ${invariantViolations.length}`,
  );
  return {
    statuses,
    releasedIds,
    counts: {
      totalFeatures: defects + quarantined + clean,
      confirmedDefects: defects,
      quarantined,
      releasedStillValid: releasedIds.size,
      clean,
    },
    invariantViolations,
  };
}

// ---------------------------------------------------------------------------
// K2 — entity resolution policy
// ---------------------------------------------------------------------------

export interface EntityPolicy {
  sourceStatus: SourceStatus;
  reviewStatus: 'HUMAN_REVIEWED' | 'MACHINE_UNREVIEWED';
  externalRelationsAllowed: boolean;
  sourceConfidence: number;
}

export function externalAllowed(status: SourceStatus): boolean {
  return status === 'CONFIRMED' || status === 'PROBABLE';
}

export function freezeEntityPolicy(
  registry: EntityRegistry,
  machineOverrideIds: string[],
): {
  policyByEntity: Map<string, EntityPolicy>;
  counts: Record<string, number>;
  policyArtifact: unknown;
} {
  const machineOverrides = new Set(machineOverrideIds);
  const policyByEntity = new Map<string, EntityPolicy>();
  const statuses: string[] = [];
  const reviews: string[] = [];
  for (const entity of registry.entities) {
    let sourceStatus: SourceStatus;
    let reviewStatus: 'HUMAN_REVIEWED' | 'MACHINE_UNREVIEWED';
    if (entity.matchMethod === 'remediation-override') {
      // 25 machine-unreviewed override candidates (remediation R4.4).
      sourceStatus = 'PROBABLE';
      reviewStatus = 'MACHINE_UNREVIEWED';
    } else {
      sourceStatus = entity.matchStatus.toUpperCase() as SourceStatus;
      reviewStatus = 'HUMAN_REVIEWED';
    }
    policyByEntity.set(entity.entityId, {
      sourceStatus,
      reviewStatus,
      externalRelationsAllowed: externalAllowed(sourceStatus),
      sourceConfidence:
        entity.matchConfidence ??
        (sourceStatus === 'CONFIRMED'
          ? 1
          : sourceStatus === 'PROBABLE'
            ? 0.65
            : 0),
    });
    statuses.push(sourceStatus);
    reviews.push(reviewStatus);
  }
  const counts = countByValue(statuses);
  const policyArtifact = {
    rules: {
      CONFIRMED: 'asserted external relations allowed',
      PROBABLE: 'allowed with sourceStatus=PROBABLE + provenance/confidence',
      AMBIGUOUS: 'external asserted relations forbidden; internal node kept',
      UNMATCHED: 'external asserted relations forbidden; internal node kept',
    },
    counts,
    reviewStatusCounts: countByValue(reviews),
    machineUnreviewedOverrides: machineOverrides.size,
  };
  return { policyByEntity, counts, policyArtifact };
}

// ---------------------------------------------------------------------------
// K3 — temporal policy
// ---------------------------------------------------------------------------

export interface TemporalPolicy {
  temporalStatus: 'PASS' | 'WARNING' | 'CONFLICT';
  derivationAllowed: boolean;
  conflictClass: string | null;
}

export function freezeTemporalPolicy(
  registry: EntityRegistry,
  conflictsByEntity: Map<string, string>,
  knowledge: KnowledgeRegistry,
): {
  policyByEntity: Map<string, TemporalPolicy>;
  counts: Record<string, number>;
  policyArtifact: unknown;
} {
  const conflicts = conflictsByEntity;
  const policyByEntity = new Map<string, TemporalPolicy>();
  const statuses: string[] = [];
  for (const entity of registry.entities) {
    const conflictClass = conflicts.get(entity.entityId) ?? null;
    const entry = knowledge.knowledge[entity.entityId] ?? null;
    const inception = entry ? parseEraYear(entry.inception) : null;
    const dissolution = entry ? parseEraYear(entry.dissolution) : null;
    let temporalStatus: TemporalPolicy['temporalStatus'] = 'PASS';
    if (conflictClass !== null) {
      temporalStatus = 'CONFLICT';
    } else if (
      (inception !== null &&
        entity.firstYear < inception - TEMPORAL_TOLERANCE_YEARS) ||
      (dissolution !== null &&
        entity.lastYear > dissolution + TEMPORAL_TOLERANCE_YEARS)
    ) {
      temporalStatus = 'WARNING';
    }
    policyByEntity.set(entity.entityId, {
      temporalStatus,
      derivationAllowed: temporalStatus !== 'CONFLICT',
      conflictClass,
    });
    statuses.push(temporalStatus);
  }
  return {
    policyByEntity,
    counts: countByValue(statuses),
    policyArtifact: {
      rules: {
        PASS: 'temporal derivation allowed (future engines)',
        WARNING: 'tolerance-edge case; allowed with provenance',
        CONFLICT: 'temporal derivation blocked; node/metadata retained',
      },
      counts: countByValue(statuses),
      conflictsByClass: countByValue([...conflicts.values()]),
    },
  };
}

// ---------------------------------------------------------------------------
// K5/K6 — SpatialState + asserted relationships
// ---------------------------------------------------------------------------

export interface SpatialStateRecord {
  entityId: string;
  year: number;
  file: string;
  index: number;
  name: string;
  geometryType: string;
  status: GeoStatus;
}

/** Per-feature spatial state rows (one per named feature; merged per entity+year at build time). */
export function collectSpatialStates(
  slices: Array<{ file: string; year: number; collection: FeatureCollection }>,
  registry: EntityRegistry,
  geoStatuses: Map<string, GeoStatus>,
): SpatialStateRecord[] {
  const nameKeyToEntity = new Map<string, HistoryEntity>();
  for (const entity of registry.entities) {
    nameKeyToEntity.set(nameKey(entity.name), entity);
    for (const spelling of entity.sourceFeatureNames) {
      if (!nameKeyToEntity.has(nameKey(spelling)))
        nameKeyToEntity.set(nameKey(spelling), entity);
    }
  }
  const records: SpatialStateRecord[] = [];
  for (const { file, year, collection } of slices) {
    collection.features.forEach((feature, index) => {
      const name = feature.properties.NAME;
      if (typeof name !== 'string' || name.trim().length === 0) return;
      const entity = nameKeyToEntity.get(nameKey(name));
      if (!entity) return;
      records.push({
        entityId: entity.entityId,
        year,
        file,
        index,
        name: entity.name,
        geometryType: feature.geometry.type,
        status: geoStatuses.get(`${file}#features[${index}]`) ?? {
          geometryStatus: 'VALIDATED',
          quarantineStatus: 'NONE',
          derivationAllowed: true,
          repairStatus: 'CLEAN',
          repairVersion: null,
        },
      });
    });
  }
  return records;
}

export interface AssertedBuildInput {
  registry: EntityRegistry;
  knowledge: KnowledgeRegistry;
  spatialStates: SpatialStateRecord[];
  entityPolicy: Map<string, EntityPolicy>;
  temporalPolicy: Map<string, TemporalPolicy>;
  geoStatuses: Map<string, GeoStatus>;
  generatedAt: string;
}

export interface AssertedBuildResult {
  nodes: KGNode[];
  edges: KGEdge[];
  stats: {
    externalRelationsBlocked: number;
    spatialStatesQuarantined: number;
    spatialStatesReleased: number;
  };
}

export function buildAssertedGraph(
  input: AssertedBuildInput,
): AssertedBuildResult {
  const nodes = new Map<string, KGNode>();
  const edges = new Map<string, KGEdge>();
  const addNode = (node: KGNode): void => {
    if (!nodes.has(node.id)) nodes.set(node.id, node);
  };
  const addEdge = (edge: KGEdge): void => {
    const id = edgeId(edge.type, edge.from, edge.to);
    if (!edges.has(id)) edges.set(id, { ...edge, id });
  };

  // Source anchors.
  addNode({
    id: 'ha:source:historyatlas',
    type: 'source',
    label: 'History Atlas dataset (aourednik/historical-basemaps, normalized)',
    properties: { url: 'https://github.com/aourednik/historical-basemaps' },
    provenance: [{ source: 'historyatlas', method: 'dataset' }],
  });
  addNode({
    id: 'ha:source:wikidata',
    type: 'source',
    label: 'Wikidata',
    properties: { url: 'https://www.wikidata.org' },
    provenance: [{ source: 'wikidata', method: 'wbgetentities' }],
  });
  addNode({
    id: 'ha:source:wikipedia',
    type: 'source',
    label: 'Wikipedia (English, REST v1 summaries)',
    properties: { url: 'https://en.wikipedia.org' },
    provenance: [{ source: 'wikipedia', method: 'rest_v1_summary' }],
  });

  // K2 — internal polity nodes for ALL entities; external edges only for
  // CONFIRMED/PROBABLE.
  const entities = [...input.registry.entities].sort((a, b) =>
    a.entityId.localeCompare(b.entityId),
  );
  let externalBlocked = 0;
  const eligibleExternalStubs = new Map<string, KGNode>();

  for (const entity of entities) {
    const policy = input.entityPolicy.get(entity.entityId)!;
    const temporal = input.temporalPolicy.get(entity.entityId)!;
    const entry = input.knowledge.knowledge[entity.entityId] ?? null;
    const node = entityToPolityNode(entity, {
      registryGeneratedAt: input.registry.generatedAt,
      wikidataFetchedAt: entry?.provenance.wikidataFetchedAt ?? null,
    });
    addNode({
      ...node,
      sourceStatus: policy.sourceStatus,
      sourceConfidence: policy.sourceConfidence,
      reviewStatus: policy.reviewStatus,
      temporalStatus: temporal.temporalStatus,
      derivationAllowed:
        policy.externalRelationsAllowed && temporal.derivationAllowed,
    });

    if (!policy.externalRelationsAllowed || !entry || !entity.wikidataId) {
      if (entity.wikidataId) externalBlocked += 1;
      continue;
    }
    const fetchedAt = entry.provenance.wikidataFetchedAt;

    // HAS_EXTERNAL_ID + QID stub.
    const stubId = `ha:ext:wikidata:${entity.wikidataId}`;
    eligibleExternalStubs.set(stubId, {
      id: stubId,
      type: 'polity',
      label: entry.label || entity.entityId,
      properties: { external: true },
      provenance: [
        {
          source: 'wikidata',
          sourceId: entity.wikidataId,
          sourceUrl: `https://www.wikidata.org/wiki/${entity.wikidataId}`,
          retrievedAt: fetchedAt,
          method: 'entity_id',
        },
      ],
    });
    edges.set(edgeId('HAS_EXTERNAL_ID', entity.entityId, stubId), {
      id: edgeId('HAS_EXTERNAL_ID', entity.entityId, stubId),
      from: entity.entityId,
      to: stubId,
      type: 'HAS_EXTERNAL_ID',
      factType: 'asserted',
      sourceStatus: policy.sourceStatus,
      sourceConfidence: policy.sourceConfidence,
      reviewStatus: policy.reviewStatus,
      derivationAllowed: true,
      provenance: [
        {
          source: 'wikidata',
          sourceId: entity.wikidataId,
          sourceUrl: `https://www.wikidata.org/wiki/${entity.wikidataId}`,
          retrievedAt: fetchedAt,
          method: 'wikidata_id',
        },
      ],
    });

    // CAPITAL_OF / PREDECESSOR_OF / SUCCESSOR_OF.
    const roles = [
      ['capitals', 'CAPITAL_OF', 'P36'],
      ['predecessors', 'PREDECESSOR_OF', 'P155'],
      ['successors', 'SUCCESSOR_OF', 'P1366'],
    ] as const;
    for (const [listName, edgeType, prop] of roles) {
      const refs = entry[listName as 'capitals'] ?? [];
      for (const ref of refs) {
        const resolved = resolveReferenceTarget(ref, input.registry.entities);
        if (!resolved) {
          externalBlocked += 1;
          continue;
        }
        if (resolved.target === entity.entityId) continue;
        if (resolved.external) {
          eligibleExternalStubs.set(resolved.target, {
            id: resolved.target,
            type: edgeType === 'CAPITAL_OF' ? 'place' : 'polity',
            label: ref.label ?? ref.wikidataId ?? resolved.target,
            properties: { external: true },
            provenance: [
              {
                source: 'wikidata',
                sourceId: ref.wikidataId,
                sourceUrl: ref.wikidataId
                  ? `https://www.wikidata.org/wiki/${ref.wikidataId}`
                  : null,
                retrievedAt: fetchedAt,
                method: prop,
              },
            ],
          });
        }
        addEdge({
          id: edgeId(edgeType, entity.entityId, resolved.target),
          from: entity.entityId,
          to: resolved.target,
          type: edgeType,
          factType: 'asserted',
          sourceStatus: policy.sourceStatus,
          sourceConfidence: policy.sourceConfidence,
          reviewStatus: policy.reviewStatus,
          derivationAllowed:
            temporal.derivationAllowed && externalAllowed(policy.sourceStatus),
          provenance: [
            {
              source: 'wikidata',
              sourceId: entity.wikidataId,
              sourceUrl: `https://www.wikidata.org/wiki/${entity.wikidataId}`,
              retrievedAt: fetchedAt,
              method: prop,
            },
          ],
        });
      }
    }
  }
  for (const stub of eligibleExternalStubs.values()) addNode(stub);

  // HAS_SPATIAL_STATE — merge per (entity, year); per-state QA status.
  const grouped = new Map<
    string,
    {
      entityId: string;
      year: number;
      label: string;
      refs: string[];
      files: Set<string>;
      status: GeoStatus;
    }
  >();
  for (const record of input.spatialStates) {
    const key = `${record.entityId}|${record.year}`;
    const existing = grouped.get(key);
    if (existing) {
      existing.refs.push(`${record.file}#features[${record.index}]`);
      existing.files.add(record.file);
      // Quarantine dominates: a single defective feature keeps the state blocked.
      if (!existing.status.derivationAllowed) continue;
      existing.status = record.status;
      continue;
    }
    grouped.set(key, {
      entityId: record.entityId,
      year: record.year,
      label: record.name,
      refs: [`${record.file}#features[${record.index}]`],
      files: new Set([record.file]),
      status: record.status,
    });
  }

  let spatialStatesQuarantined = 0;
  let spatialStatesReleased = 0;
  for (const group of grouped.values()) {
    const files = [...group.files].sort();
    const status = group.status;
    if (!status.derivationAllowed) spatialStatesQuarantined += 1;
    else if (status.geometryStatus === 'VALIDATED_AFTER_REPAIR')
      spatialStatesReleased += 1;
    const stateId = spatialStateId(group.entityId, group.year);
    addNode({
      id: stateId,
      type: 'spatial_state',
      label: `${group.label} @ ${group.year}`,
      properties: {
        year: group.year,
        entityId: group.entityId,
        geometryRefs: group.refs,
        geometryType: 'MultiPolygon',
        sourceFiles: files,
        featureCount: group.refs.length,
      },
      provenance: [
        {
          source: 'historyatlas',
          sourceId: files.join(','),
          sourceUrl: null,
          retrievedAt: null,
          method: 'dataset_slice',
        },
      ],
      geometryStatus: status.geometryStatus,
      derivationAllowed: status.derivationAllowed,
    });
    const policy = input.entityPolicy.get(group.entityId)!;
    edges.set(edgeId('HAS_SPATIAL_STATE', group.entityId, stateId), {
      id: edgeId('HAS_SPATIAL_STATE', group.entityId, stateId),
      from: group.entityId,
      to: stateId,
      type: 'HAS_SPATIAL_STATE',
      validAt: group.year,
      factType: 'asserted',
      sourceStatus: policy.sourceStatus,
      sourceConfidence: policy.sourceConfidence,
      reviewStatus: policy.reviewStatus,
      derivationAllowed: status.derivationAllowed,
      provenance: [
        {
          source: 'historyatlas',
          sourceId: files.join(','),
          sourceUrl: null,
          retrievedAt: null,
          method: 'dataset_slice',
        },
      ],
    });
  }

  // HAS_SOURCE edges from provenance.
  for (const node of nodes.values()) {
    const sources = new Set((node.provenance ?? []).map((p) => p.source));
    for (const source of sources) {
      const target = `ha:source:${source}`;
      if (!['historyatlas', 'wikidata', 'wikipedia'].includes(source)) continue;
      if (target === node.id) continue;
      const id = edgeId('HAS_SOURCE', node.id, target);
      if (!edges.has(id)) {
        edges.set(id, {
          id,
          from: node.id,
          to: target,
          type: 'HAS_SOURCE',
          factType: 'asserted',
          sourceStatus: 'CONFIRMED',
          derivationAllowed: true,
          provenance: [
            {
              source: source as 'historyatlas' | 'wikidata' | 'wikipedia',
              method: 'graph_structure',
            },
          ],
        });
      }
    }
  }

  return {
    nodes: [...nodes.values()].sort((a, b) => a.id.localeCompare(b.id)),
    edges: [...edges.values()].sort((a, b) => a.id.localeCompare(b.id)),
    stats: {
      externalRelationsBlocked: externalBlocked,
      spatialStatesQuarantined,
      spatialStatesReleased,
    },
  };
}

// ---------------------------------------------------------------------------
// Reference resolution (same precedence as the PRE-QA builder)
// ---------------------------------------------------------------------------

let lookupCache: {
  byQid: Map<string, string>;
  byNameKey: Map<string, string>;
} | null = null;
export function entityLookupMemo(entities: HistoryEntity[]): {
  byQid: Map<string, string>;
  byNameKey: Map<string, string>;
} {
  if (!lookupCache) lookupCache = buildEntityLookup(entities);
  return lookupCache;
}

/** Resolves a Wikidata fact reference: registry QID → registry label → external stub id. */
export function resolveReferenceTarget(
  ref: { label: string | null; wikidataId: string | null },
  entities: HistoryEntity[],
): { target: string; external: boolean } | null {
  const lookup = entityLookupMemo(entities);
  if (ref.wikidataId) {
    const registryId = lookup.byQid.get(ref.wikidataId);
    if (registryId) return { target: registryId, external: false };
  }
  if (ref.label) {
    const registryId = lookup.byNameKey.get(nameKey(ref.label));
    if (registryId) return { target: registryId, external: false };
  }
  if (ref.wikidataId)
    return { target: `ha:ext:wikidata:${ref.wikidataId}`, external: true };
  if (ref.label)
    return { target: `ha:ext:name:${nameKey(ref.label)}`, external: true };
  return null;
}

export function countByValue(values: string[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const value of values) counts[value] = (counts[value] ?? 0) + 1;
  return counts;
}
