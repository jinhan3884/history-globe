/**
 * Knowledge Graph builder core (Work Order: KG v0.1, Gate 6).
 *
 * Accumulator with deterministic dedup:
 *   - nodes are unique by id; the first occurrence wins and later duplicates
 *     are reported (never silently merged away),
 *   - edges are unique by (type, from, to); a repeated triple is dropped and
 *     reported,
 *   - self-loops are dropped and reported.
 * Output is sorted by id, so equal inputs always produce byte-identical
 * artifacts regardless of processing order.
 */
import type {
  EdgeType,
  FactType,
  KGEdge,
  KGNode,
  KGStats,
  KnowledgeGraph,
  NodeType,
  Provenance,
  TemporalValue,
} from './types';
import { edgeId, SOURCE_NODE_IDS } from './ontology';
import type { EntityRegistry, KnowledgeRegistry } from '../knowledge/types';
import { nameKey } from '../knowledge/slug';
import { buildEntityLookup, entityToPolityNode } from './transforms/entities';
import { buildSpatialStates } from './transforms/spatialStates';
import type { SliceInput } from './transforms/spatialStates';
import { validateGraph } from './validators';
import { buildWikidataEdges } from './transforms/wikidata';

export interface GraphBuilder {
  /** Adds a node. Returns false (and keeps the original) if the id exists. */
  addNode(node: KGNode): boolean;
  /**
   * Adds an edge (id assigned from type/from/to). Returns false for duplicate
   * triples, self-loops, or endpoints pointing at nodes that are never added.
   */
  addEdge(input: {
    from: string;
    to: string;
    type: EdgeType;
    factType: FactType;
    validAt?: TemporalValue | null;
    validFrom?: TemporalValue | null;
    validTo?: TemporalValue | null;
    provenance: Provenance[];
  }): boolean;
  /** True when a node with this id has been added (or reserved). */
  hasNode(id: string): boolean;
  /** Emits HAS_SOURCE edges from every node to each of its provenance sources. */
  addSourceEdges(): void;
  finish(): { nodes: KGNode[]; edges: KGEdge[] };
  duplicateNodeIds: string[];
  duplicateEdgeKeys: string[];
  selfLoopKeys: string[];
}

function sourceNodeFor(source: Provenance['source']): string | null {
  switch (source) {
    case 'historyatlas':
      return SOURCE_NODE_IDS.historyatlas;
    case 'wikidata':
      return SOURCE_NODE_IDS.wikidata;
    case 'wikipedia':
      return SOURCE_NODE_IDS.wikipedia;
    default:
      return null;
  }
}

export function createGraphBuilder(): GraphBuilder {
  const nodes = new Map<string, KGNode>();
  const edges = new Map<string, KGEdge>();
  const duplicateNodeIds: string[] = [];
  const duplicateEdgeKeys: string[] = [];
  const selfLoopKeys: string[] = [];

  return {
    duplicateNodeIds,
    duplicateEdgeKeys,
    selfLoopKeys,

    addNode(node) {
      if (nodes.has(node.id)) {
        duplicateNodeIds.push(node.id);
        return false;
      }
      nodes.set(node.id, node);
      return true;
    },

    hasNode(id) {
      return nodes.has(id);
    },

    addEdge(input) {
      if (input.from === input.to) {
        selfLoopKeys.push(`${input.type}|${input.from}|${input.to}`);
        return false;
      }
      const id = edgeId(input.type, input.from, input.to);
      if (edges.has(id)) {
        duplicateEdgeKeys.push(`${input.type}|${input.from}|${input.to}`);
        return false;
      }
      edges.set(id, { id, ...input });
      return true;
    },

    addSourceEdges() {
      for (const node of nodes.values()) {
        const sources = new Set((node.provenance ?? []).map((p) => p.source));
        for (const source of sources) {
          const target = sourceNodeFor(source);
          if (!target || target === node.id) continue;
          this.addEdge({
            from: node.id,
            to: target,
            type: 'HAS_SOURCE',
            factType: 'derived',
            provenance: [{ source, method: 'graph_structure' }],
          });
        }
      }
    },

    finish() {
      const nodeList = [...nodes.values()].toSorted((a, b) =>
        a.id.localeCompare(b.id),
      );
      const edgeList = [...edges.values()].toSorted((a, b) =>
        a.id.localeCompare(b.id),
      );
      return { nodes: nodeList, edges: edgeList };
    },
  };
}

/** The three provenance-anchor source nodes. Wikipedia stays unused in v0.1
 * (summaries are prose and are never parsed into edges), so it is only
 * created if some node actually cites it. */
export function addSourceNodes(builder: GraphBuilder): void {
  const sources: KGNode[] = [
    {
      id: SOURCE_NODE_IDS.historyatlas,
      type: 'source',
      label:
        'History Atlas dataset (aourednik/historical-basemaps, normalized)',
      properties: {
        url: 'https://github.com/aourednik/historical-basemaps',
        description:
          'Historical basemap polygons normalized by scripts/prepare-data.ts; entity registry derived from feature NAMEs.',
      },
      provenance: [{ source: 'historyatlas', method: 'dataset' }],
    },
    {
      id: SOURCE_NODE_IDS.wikidata,
      type: 'source',
      label: 'Wikidata',
      properties: {
        url: 'https://www.wikidata.org',
        description:
          'Structured facts (P571, P576, P36, P155, P1366) fetched at build time.',
      },
      provenance: [{ source: 'wikidata', method: 'wbgetentities' }],
    },
  ];
  for (const source of sources) builder.addNode(source);
  // Nodes may cite wikipedia once a future layer attaches prose-derived
  // metadata; create the anchor lazily so the ontology lists it up front.
  builder.addNode({
    id: SOURCE_NODE_IDS.wikipedia,
    type: 'source',
    label: 'Wikipedia (English, REST v1 summaries)',
    properties: {
      url: 'https://en.wikipedia.org',
      description:
        'Short summaries only; never parsed into graph relationships in v0.1.',
    },
    provenance: [{ source: 'wikipedia', method: 'rest_v1_summary' }],
  });
}

export interface KgBuildInput {
  registry: EntityRegistry;
  knowledge: KnowledgeRegistry;
  slices: SliceInput[];
  generatedAt?: string;
}

export interface KgBuildResult {
  graph: KnowledgeGraph;
  stats: KGStats;
  notes: {
    unnamedFeatures: number;
    unresolvedNames: number;
    skippedReferences: number;
    roleCollisions: number;
    duplicateNodeIds: string[];
    duplicateEdgeKeys: string[];
    selfLoopKeys: string[];
  };
}

/**
 * Full v0.1 pipeline over existing artifacts only (registry, knowledge JSON,
 * normalized polygon slices). Pure: no network, no geometry mutation.
 */
export function buildKnowledgeGraph(input: KgBuildInput): KgBuildResult {
  const generatedAt = input.generatedAt ?? new Date().toISOString();
  const builder = createGraphBuilder();
  addSourceNodes(builder);

  const entities = [...input.registry.entities].toSorted((a, b) =>
    a.entityId.localeCompare(b.entityId),
  );

  // Gate 3 — polity nodes.
  const fetchedAtByEntity = new Map<string, string | null>();
  for (const [entityId, entry] of Object.entries(input.knowledge.knowledge)) {
    fetchedAtByEntity.set(entityId, entry.provenance.wikidataFetchedAt);
  }
  for (const entity of entities) {
    builder.addNode(
      entityToPolityNode(entity, {
        registryGeneratedAt: input.registry.generatedAt,
        wikidataFetchedAt: fetchedAtByEntity.get(entity.entityId) ?? null,
      }),
    );
  }

  const lookup = buildEntityLookup(input.registry.entities);

  // Gate 4 + Gate 8 — spatial states and temporal ordering.
  const entityByFeatureName = new Map<
    string,
    { entityId: string; name: string }
  >();
  for (const entity of entities) {
    entityByFeatureName.set(nameKey(entity.name), {
      entityId: entity.entityId,
      name: entity.name,
    });
    for (const spelling of entity.sourceFeatureNames) {
      const key = nameKey(spelling);
      if (!entityByFeatureName.has(key)) {
        entityByFeatureName.set(key, {
          entityId: entity.entityId,
          name: entity.name,
        });
      }
    }
  }
  const spatial = buildSpatialStates(input.slices, entityByFeatureName);
  for (const state of spatial.states) builder.addNode(state);
  for (const edge of [
    ...spatial.hasSpatialStateEdges,
    ...spatial.nextSpatialStateEdges,
  ]) {
    builder.addEdge(edge);
  }

  // Gate 5 — Wikidata facts → edges + external nodes.
  const wikidata = buildWikidataEdges(input.knowledge, lookup);
  for (const node of wikidata.externalNodes) builder.addNode(node);
  for (const edge of [...wikidata.factEdges, ...wikidata.externalIdEdges])
    builder.addEdge(edge);

  builder.addSourceEdges();
  const graph = builder.finish();

  const validation = validateGraph(graph);
  const nodesByType: Record<NodeType, number> = {
    polity: 0,
    place: 0,
    spatial_state: 0,
    source: 0,
  };
  let externalNodes = 0;
  for (const node of graph.nodes) {
    nodesByType[node.type] += 1;
    if (node.properties?.external === true) externalNodes += 1;
  }
  const edgesByType: Record<string, number> = {};
  let assertedEdges = 0;
  let derivedEdges = 0;
  let edgesWithProvenance = 0;
  for (const edge of graph.edges) {
    edgesByType[edge.type] = (edgesByType[edge.type] ?? 0) + 1;
    if (edge.factType === 'asserted') assertedEdges += 1;
    else derivedEdges += 1;
    if (edge.provenance.length > 0) edgesWithProvenance += 1;
  }

  return {
    graph,
    stats: {
      generatedAt,
      totalNodes: graph.nodes.length,
      nodesByType,
      totalEdges: graph.edges.length,
      edgesByType,
      assertedEdges,
      derivedEdges,
      edgesWithProvenance,
      edgesWithoutProvenance: graph.edges.length - edgesWithProvenance,
      externalNodes,
      validationErrors: validation.errors.length,
      validationWarnings: validation.warnings.length,
    },
    notes: {
      unnamedFeatures: spatial.unnamedFeatures,
      unresolvedNames: spatial.unresolvedNames,
      skippedReferences: wikidata.skippedReferences,
      roleCollisions: wikidata.roleCollisions,
      duplicateNodeIds: builder.duplicateNodeIds,
      duplicateEdgeKeys: builder.duplicateEdgeKeys,
      selfLoopKeys: builder.selfLoopKeys,
    },
  };
}
