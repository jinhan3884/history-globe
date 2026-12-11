/**
 * Gate 4 + Gate 8 — Polygon/time slices → SpatialState nodes.
 *
 * Each named feature in a normalized year slice resolves to a registry entity
 * (same nameKey merge rule the registry builder used). All features of one
 * entity within one slice share a single SpatialState node holding every
 * geometry ref — no feature is discarded. Original GeoJSON files are never
 * modified; nodes only reference them via `geometry_ref`.
 *
 * Gate 8: consecutive states of one polity (ascending year) are chained with
 * derived NEXT_SPATIAL_STATE edges (method: temporal_ordering).
 */
import type { KGEdge, KGNode } from '../types';
import { datasetProvenance, geometryRef, spatialStateId } from '../ontology';
import { nameKey } from '../../knowledge/slug';

/** Minimal feature descriptor — the builder never loads full geometries. */
export interface SliceFeatureRef {
  /** 0-based index into the slice's FeatureCollection (deterministic). */
  index: number;
  name: string | null;
  geometryType: string;
}

export interface SliceInput {
  /** Astronomical year (BC negative), from data/years.json. */
  year: number;
  file: string;
  features: SliceFeatureRef[];
}

export interface SpatialStateBuildResult {
  states: KGNode[];
  hasSpatialStateEdges: KGEdge[];
  nextSpatialStateEdges: KGEdge[];
  /** Features with no usable NAME (same skip rule as the registry). */
  unnamedFeatures: number;
  /** Named features whose nameKey is not in the registry (expected 0). */
  unresolvedNames: number;
}

interface StateAccumulator {
  entityId: string;
  year: number;
  label: string;
  geometryRefs: string[];
  geometryTypes: Set<string>;
  files: Set<string>;
  featureCount: number;
}

export function buildSpatialStates(
  slices: SliceInput[],
  entityByFeatureName: Map<string, { entityId: string; name: string }>,
): SpatialStateBuildResult {
  // (entityId, year) → accumulator; insertion order is deterministic because
  // slices are processed in years.json order and features in file order.
  const groups = new Map<string, StateAccumulator>();
  const yearsByEntity = new Map<string, Set<number>>();
  let unnamedFeatures = 0;
  let unresolvedNames = 0;

  for (const slice of slices) {
    for (const feature of slice.features) {
      if (
        typeof feature.name !== 'string' ||
        feature.name.trim().length === 0
      ) {
        unnamedFeatures += 1;
        continue;
      }
      // Same skip rule as the registry builder: a NAME whose ASCII slug is
      // empty (e.g. "?") cannot identify an entity.
      const featureKey = nameKey(feature.name);
      if (featureKey.length === 0) {
        unnamedFeatures += 1;
        continue;
      }
      const entity = entityByFeatureName.get(featureKey);
      if (!entity) {
        unresolvedNames += 1;
        continue;
      }
      const key = `${entity.entityId}|${slice.year}`;
      let acc = groups.get(key);
      if (!acc) {
        acc = {
          entityId: entity.entityId,
          year: slice.year,
          label: entity.name,
          geometryRefs: [],
          geometryTypes: new Set(),
          files: new Set(),
          featureCount: 0,
        };
        groups.set(key, acc);
      }
      acc.geometryRefs.push(geometryRef(slice.file, feature.index));
      acc.geometryTypes.add(feature.geometryType);
      acc.files.add(slice.file);
      acc.featureCount += 1;
      const years = yearsByEntity.get(entity.entityId) ?? new Set<number>();
      years.add(slice.year);
      yearsByEntity.set(entity.entityId, years);
    }
  }

  const states: KGNode[] = [];
  const hasSpatialStateEdges: KGEdge[] = [];
  for (const acc of groups.values()) {
    const sortedFiles = [...acc.files].toSorted();
    const state: KGNode = {
      id: spatialStateId(acc.entityId, acc.year),
      type: 'spatial_state',
      label: `${acc.label} @ ${acc.year}`,
      properties: {
        year: acc.year,
        entityId: acc.entityId,
        geometryRefs: acc.geometryRefs,
        geometryType:
          acc.geometryTypes.size === 1 ? [...acc.geometryTypes][0]! : 'mixed',
        sourceFiles: sortedFiles,
        featureCount: acc.featureCount,
      },
      provenance: [datasetProvenance(sortedFiles.join(','), 'dataset_slice')],
    };
    states.push(state);
    hasSpatialStateEdges.push({
      id: `has_spatial_state:${state.id}`,
      from: acc.entityId,
      to: state.id,
      type: 'HAS_SPATIAL_STATE',
      validAt: acc.year,
      factType: 'asserted',
      provenance: [datasetProvenance(sortedFiles.join(','), 'dataset_slice')],
    });
  }

  // Gate 8 — derived temporal ordering per entity.
  const nextSpatialStateEdges: KGEdge[] = [];
  for (const [entityId, years] of yearsByEntity) {
    const ordered = [...years].toSorted((a, b) => a - b);
    for (let i = 0; i < ordered.length - 1; i += 1) {
      const fromYear = ordered[i]!;
      const toYear = ordered[i + 1]!;
      nextSpatialStateEdges.push({
        id: `next_spatial_state:${spatialStateId(entityId, fromYear)}`,
        from: spatialStateId(entityId, fromYear),
        to: spatialStateId(entityId, toYear),
        type: 'NEXT_SPATIAL_STATE',
        validFrom: fromYear,
        validTo: toYear,
        factType: 'derived',
        provenance: [datasetProvenance(null, 'temporal_ordering')],
      });
    }
  }

  return {
    states,
    hasSpatialStateEdges,
    nextSpatialStateEdges,
    unnamedFeatures,
    unresolvedNames,
  };
}
