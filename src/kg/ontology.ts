/**
 * Knowledge Graph v0.1 ontology (Work Order: KG v0.1, §3).
 *
 * Node types, edge types, temporal semantics, provenance semantics, and the
 * deterministic ID schemes shared by the transforms. Full prose spec:
 * docs/HISTORY_ATLAS_ONTOLOGY_V0_1.md.
 *
 * Extension rule: only relationships actually supported by current data are
 * emitted. PART_OF / LOCATED_IN are declared here but the current dataset
 * has no values for SUBJECTO/PARTOF, so the builder produces no such edges.
 */
import type { EdgeType, NodeType, Provenance } from './types';
import { slugifyName } from '../knowledge/slug';

export const NODE_TYPES: readonly NodeType[] = [
  'polity',
  'place',
  'spatial_state',
  'source',
];

export const EDGE_TYPES: readonly EdgeType[] = [
  'HAS_SPATIAL_STATE',
  'CAPITAL_OF',
  'PREDECESSOR_OF',
  'SUCCESSOR_OF',
  'HAS_EXTERNAL_ID',
  'HAS_SOURCE',
  'PART_OF',
  'LOCATED_IN',
  'NEXT_SPATIAL_STATE',
];

/** Prefix of History Atlas entity IDs (`ha:polity:<slug>`). */
const POLITY_ID_PREFIX = 'ha:polity:';

export const SOURCE_NODE_IDS = {
  historyatlas: 'ha:source:historyatlas',
  wikidata: 'ha:source:wikidata',
  wikipedia: 'ha:source:wikipedia',
} as const;

/** SpatialState node ID: `ha:spatial:<slug>:<astronomical year>`. */
export function spatialStateId(entityId: string, year: number): string {
  const slug = entityId.startsWith(POLITY_ID_PREFIX)
    ? entityId.slice(POLITY_ID_PREFIX.length)
    : entityId;
  return `ha:spatial:${slug}:${year}`;
}

/** External stub node for a Wikidata-referenced entity: `ha:ext:wikidata:Q…`. */
export function externalWikidataNodeId(qid: string): string {
  return `ha:ext:wikidata:${qid}`;
}

/**
 * External stub node for a Wikidata-referenced label with no QID.
 * `ha:ext:name:<slug>` — deliberately distinct from `ha:polity:*` so an
 * unresolved name can never silently alias a registry entity.
 */
export function externalNameId(label: string): string {
  return `ha:ext:name:${slugifyName(label)}`;
}
/**
 * Deterministic edge ID: 12 hex chars of an FNV-1a hash over `type|from|to`.
 * Stable across runs and runtimes; (from, to, type) uniqueness is enforced by
 * the builder, so equal triples (duplicate edges) hash identically and are
 * dropped. FNV-1a needs no node builtins, keeping src/ browser-safe.
 */
export function edgeId(type: EdgeType, from: string, to: string): string {
  const input = `${type}|${from}|${to}`;
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return `ha:edge:${hash.toString(16).padStart(8, '0')}`;
}

/** Stable reference into an untouched normalized GeoJSON slice. */
export function geometryRef(file: string, featureIndex: number): string {
  return `${file}#features[${featureIndex}]`;
}

/** Provenance for facts computed from the History Atlas dataset itself. */
export function datasetProvenance(
  sourceId: string | null = null,
  method: string | null = null,
): Provenance {
  return {
    source: 'historyatlas',
    sourceId,
    sourceUrl: null,
    retrievedAt: null,
    method,
  };
}

/** Provenance for facts fetched from Wikidata (property `prop` on QID `qid`). */
export function wikidataProvenance(
  qid: string | null,
  prop: string,
  retrievedAt: string | null = null,
): Provenance {
  return {
    source: 'wikidata',
    sourceId: qid,
    sourceUrl: qid ? `https://www.wikidata.org/wiki/${qid}` : null,
    retrievedAt,
    method: prop,
  };
}

/**
 * Node type for an external stub created from a Wikidata fact reference.
 * Capitals are places; predecessor/successor targets are polities. If the
 * same QID is referenced in several roles the first role wins (processing
 * order is fixed: capitals, predecessors, successors) and the collision is
 * reported as a warning.
 */
export function externalNodeType(
  role: 'capital' | 'predecessor' | 'successor',
): NodeType {
  return role === 'capital' ? 'place' : 'polity';
}
