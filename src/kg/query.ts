/**
 * Gate 9 — Query helpers over the generated graph JSON.
 *
 * No graph database: an in-memory index built once from nodes.json/edges.json.
 * All lookups are O(1) except ID sorting, which happens at index time.
 */
import type { EdgeType, KGEdge, KGNode } from './types';

export interface GraphIndex {
  nodes: Map<string, KGNode>;
  outgoing: Map<string, KGEdge[]>;
  incoming: Map<string, KGEdge[]>;
}

export function buildGraphIndex(graph: {
  nodes: KGNode[];
  edges: KGEdge[];
}): GraphIndex {
  const nodes = new Map<string, KGNode>();
  const outgoing = new Map<string, KGEdge[]>();
  const incoming = new Map<string, KGEdge[]>();
  for (const node of graph.nodes) nodes.set(node.id, node);
  for (const edge of [...graph.edges].toSorted((a, b) =>
    a.id.localeCompare(b.id),
  )) {
    if (!nodes.has(edge.from) || !nodes.has(edge.to)) continue;
    const out = outgoing.get(edge.from) ?? [];
    out.push(edge);
    outgoing.set(edge.from, out);
    const inc = incoming.get(edge.to) ?? [];
    inc.push(edge);
    incoming.set(edge.to, inc);
  }
  return { nodes, outgoing, incoming };
}

export function getNode(index: GraphIndex, id: string): KGNode | null {
  return index.nodes.get(id) ?? null;
}

export function getOutgoingEdges(
  index: GraphIndex,
  id: string,
  type?: EdgeType,
): KGEdge[] {
  const edges = index.outgoing.get(id) ?? [];
  return type ? edges.filter((edge) => edge.type === type) : edges;
}

export function getIncomingEdges(
  index: GraphIndex,
  id: string,
  type?: EdgeType,
): KGEdge[] {
  const edges = index.incoming.get(id) ?? [];
  return type ? edges.filter((edge) => edge.type === type) : edges;
}

function targets(index: GraphIndex, edges: KGEdge[]): KGNode[] {
  const result: KGNode[] = [];
  for (const edge of edges) {
    const node = index.nodes.get(edge.to);
    if (node) result.push(node);
  }
  return result;
}

function sources(index: GraphIndex, edges: KGEdge[]): KGNode[] {
  const result: KGNode[] = [];
  for (const edge of edges) {
    const node = index.nodes.get(edge.from);
    if (node) result.push(node);
  }
  return result;
}

/** All SpatialState nodes of a polity, ordered by year ascending. */
export function getSpatialStatesForEntity(
  index: GraphIndex,
  entityId: string,
): KGNode[] {
  const states = targets(
    index,
    getOutgoingEdges(index, entityId, 'HAS_SPATIAL_STATE'),
  );
  return states.toSorted(
    (a, b) => Number(a.properties?.year) - Number(b.properties?.year),
  );
}

/** Polities that came after this one (this → SUCCESSOR_OF → target). */
export function getSuccessors(index: GraphIndex, entityId: string): KGNode[] {
  return targets(index, getOutgoingEdges(index, entityId, 'SUCCESSOR_OF'));
}

/** Polities that came before this one (this → PREDECESSOR_OF → target). */
export function getPredecessors(index: GraphIndex, entityId: string): KGNode[] {
  return targets(index, getOutgoingEdges(index, entityId, 'PREDECESSOR_OF'));
}

/** Capital places of a polity (this → CAPITAL_OF → place). */
export function getCapital(index: GraphIndex, entityId: string): KGNode[] {
  return targets(index, getOutgoingEdges(index, entityId, 'CAPITAL_OF'));
}

/** Polities whose capital is this place (reverse lookup). */
export function getPolitiesWithCapital(
  index: GraphIndex,
  placeId: string,
): KGNode[] {
  return sources(index, getIncomingEdges(index, placeId, 'CAPITAL_OF'));
}

/** The next spatial state after the given one, if the temporal chain exists. */
export function getNextSpatialState(
  index: GraphIndex,
  stateId: string,
): KGNode | null {
  const next = targets(
    index,
    getOutgoingEdges(index, stateId, 'NEXT_SPATIAL_STATE'),
  );
  return next[0] ?? null;
}
