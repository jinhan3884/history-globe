/**
 * Knowledge Graph v0.1 data model (Work Order: KG v0.1, §4).
 *
 * The graph is a logical model: TypeScript types + generated JSON artifacts
 * (`data/kg/*.json`). No graph database is introduced — the model stays clean
 * so it can be moved to Neo4j/PostgreSQL/RDF later without schema rewrites.
 *
 * Invariants carried over from the Knowledge Layer (src/knowledge/types.ts):
 *   - History Atlas IDs (`ha:polity:*`, `ha:spatial:*`) are the primary keys.
 *     The Wikidata QID is an external identifier only.
 *   - Polities and their geometries are separate nodes: one polity owns many
 *     SpatialState nodes (one per dataset time slice).
 *   - Every fact keeps provenance and is either `asserted` (came from a
 *     source: dataset or Wikidata) or `derived` (computed by History Atlas).
 *   - Nothing is fabricated: absent facts produce no edges.
 */

export type NodeType = 'polity' | 'place' | 'spatial_state' | 'source';

export type EdgeType =
  | 'HAS_SPATIAL_STATE'
  | 'CAPITAL_OF'
  | 'PREDECESSOR_OF'
  | 'SUCCESSOR_OF'
  | 'HAS_EXTERNAL_ID'
  | 'HAS_SOURCE'
  | 'PART_OF'
  | 'LOCATED_IN'
  | 'NEXT_SPATIAL_STATE';

export type FactType = 'asserted' | 'derived';

/** Where a fact came from. `inferred` is reserved for a future reasoning layer. */
export type ProvenanceSource = 'historyatlas' | 'wikidata' | 'wikipedia';

export interface Provenance {
  source: ProvenanceSource;
  /** Dataset file, QID, or registry identifier the fact came from. */
  sourceId?: string | null;
  sourceUrl?: string | null;
  /** ISO timestamp of the fetch/build run that produced the fact. */
  retrievedAt?: string | null;
  /** How the fact was obtained, e.g. 'P36', 'temporal_ordering'. */
  method?: string | null;
}

/**
 * Year or ISO string. The dataset uses astronomical years (BC negative);
 * Wikidata-derived temporal facts currently arrive as formatted strings.
 */
export type TemporalValue = number | string;

export interface KGNode {
  id: string;
  type: NodeType;
  label: string;
  properties?: Record<string, unknown>;
  externalIds?: { wikidata?: string };
  provenance?: Provenance[];
  /** Post-QA v0.1 — entity-resolution status of this node's mapping. */
  sourceStatus?: 'CONFIRMED' | 'PROBABLE' | 'AMBIGUOUS' | 'UNMATCHED' | string;
  sourceConfidence?: number;
  reviewStatus?: 'HUMAN_REVIEWED' | 'MACHINE_UNREVIEWED' | 'MACHINE_ACCEPTED';
  geometryStatus?:
    'VALIDATED_AFTER_REPAIR' | 'CONFIRMED_TOPOLOGY_DEFECT' | 'VALIDATED';
  temporalStatus?: 'PASS' | 'WARNING' | 'CONFLICT';
  /** False blocks every geometry-derived / external-derived use downstream. */
  derivationAllowed?: boolean;
}

export interface KGEdge {
  id: string;
  from: string;
  to: string;
  type: EdgeType;
  validAt?: TemporalValue | null;
  validFrom?: TemporalValue | null;
  validTo?: TemporalValue | null;
  factType: FactType;
  /** Post-QA v0.1 — status/confidence inherited from the source record. */
  sourceStatus?: 'CONFIRMED' | 'PROBABLE' | 'AMBIGUOUS' | 'UNMATCHED';
  sourceConfidence?: number;
  reviewStatus?: 'HUMAN_REVIEWED' | 'MACHINE_UNREVIEWED' | 'MACHINE_ACCEPTED';
  derivationAllowed?: boolean;
  provenance: Provenance[];
}

export interface KnowledgeGraph {
  nodes: KGNode[];
  edges: KGEdge[];
}

export interface KGStats {
  generatedAt: string;
  totalNodes: number;
  nodesByType: Record<NodeType, number>;
  totalEdges: number;
  edgesByType: Record<string, number>;
  assertedEdges: number;
  derivedEdges: number;
  edgesWithProvenance: number;
  edgesWithoutProvenance: number;
  /** Entities whose referenced fact targets stayed outside the registry. */
  externalNodes: number;
  validationErrors: number;
  validationWarnings: number;
}
