/**
 * Knowledge Graph v0.1 validator + query helper tests (Gates 7 and 9).
 */
import { describe, expect, it } from 'vitest';
import { validateGraph } from '../src/kg/validators';
import {
  buildGraphIndex,
  getCapital,
  getIncomingEdges,
  getNextSpatialState,
  getNode,
  getOutgoingEdges,
  getPolitiesWithCapital,
  getPredecessors,
  getSpatialStatesForEntity,
  getSuccessors,
} from '../src/kg/query';
import type { KGEdge, KGNode } from '../src/kg/types';

const node = (overrides: Partial<KGNode>): KGNode => ({
  id: 'ha:polity:a',
  type: 'polity',
  label: 'A',
  ...overrides,
});

const edge = (overrides: Partial<KGEdge>): KGEdge => ({
  id: 'e1',
  from: 'ha:polity:a',
  to: 'ha:polity:b',
  type: 'SUCCESSOR_OF',
  factType: 'asserted',
  provenance: [{ source: 'wikidata', sourceId: 'Q1' }],
  ...overrides,
});

describe('KG validators (Gate 7)', () => {
  it('passes a well-formed graph', () => {
    const result = validateGraph({
      nodes: [node({}), node({ id: 'ha:polity:b', label: 'B' })],
      edges: [edge({})],
    });
    expect(result.ok).toBe(true);
    expect(result.errors).toHaveLength(0);
  });

  it('rejects duplicate node ids', () => {
    const result = validateGraph({ nodes: [node({}), node({})], edges: [] });
    expect(result.ok).toBe(false);
    expect(result.errors[0]!.code).toBe('duplicate_node_id');
  });

  it('rejects empty labels and invalid node types', () => {
    const result = validateGraph({
      nodes: [
        node({ label: '   ' }),
        node({ id: 'x', type: 'galaxy' as never }),
      ],
      edges: [],
    });
    const codes = result.errors.map((e) => e.code);
    expect(codes).toContain('empty_label');
    expect(codes).toContain('invalid_node_type');
  });

  it('rejects edges whose endpoints are missing nodes', () => {
    const result = validateGraph({ nodes: [node({})], edges: [edge({})] });
    const codes = result.errors.map((e) => e.code);
    expect(codes).toContain('missing_endpoint');
  });

  it('rejects invalid edge types and fact types', () => {
    const nodes = [node({}), node({ id: 'ha:polity:b', label: 'B' })];
    const badType = validateGraph({
      nodes,
      edges: [edge({ type: 'CAUSES' as never })],
    });
    expect(badType.errors.map((e) => e.code)).toContain('invalid_edge_type');
    const badFact = validateGraph({
      nodes,
      edges: [edge({ factType: 'inferred' as never })],
    });
    expect(badFact.errors.map((e) => e.code)).toContain('invalid_fact_type');
  });

  it('rejects invalid time ranges (validFrom > validTo)', () => {
    const result = validateGraph({
      nodes: [
        node({}),
        node({
          id: 'ha:spatial:a:200',
          type: 'spatial_state',
          label: 'A @ 200',
        }),
      ],
      edges: [
        edge({
          type: 'NEXT_SPATIAL_STATE',
          from: 'ha:polity:a',
          to: 'ha:spatial:a:200',
          validFrom: 200,
          validTo: 100,
        }),
      ],
    });
    expect(result.errors.map((e) => e.code)).toContain('invalid_time_range');
  });

  it('rejects duplicate edges with the same (type, from, to)', () => {
    const result = validateGraph({
      nodes: [node({}), node({ id: 'ha:polity:b', label: 'B' })],
      edges: [edge({}), edge({ id: 'e2' })],
    });
    expect(result.errors.map((e) => e.code)).toContain('duplicate_edge');
  });

  it('rejects edges without provenance and warns on self-loops', () => {
    const noProv = validateGraph({
      nodes: [node({}), node({ id: 'ha:polity:b', label: 'B' })],
      edges: [edge({ provenance: [] })],
    });
    expect(noProv.errors.map((e) => e.code)).toContain('missing_provenance');
    const loop = validateGraph({
      nodes: [node({})],
      edges: [edge({ to: 'ha:polity:a' })],
    });
    expect(loop.warnings.map((w) => w.code)).toContain('self_loop');
  });
});

describe('KG query helpers (Gate 9)', () => {
  const graph = {
    nodes: [
      node({}),
      node({ id: 'ha:polity:b', label: 'B' }),
      node({ id: 'ha:polity:c', label: 'C' }),
      node({
        id: 'ha:spatial:a:100',
        type: 'spatial_state',
        label: 'A @ 100',
        properties: { year: 100 },
      }),
      node({
        id: 'ha:spatial:a:200',
        type: 'spatial_state',
        label: 'A @ 200',
        properties: { year: 200 },
      }),
      node({
        id: 'ha:ext:wikidata:Q9',
        type: 'place',
        label: 'Capital City',
        properties: { external: true },
      }),
      node({ id: 'ha:source:wikidata', type: 'source', label: 'Wikidata' }),
    ],
    edges: [
      edge({
        id: 'e-hss-100',
        from: 'ha:polity:a',
        to: 'ha:spatial:a:100',
        type: 'HAS_SPATIAL_STATE',
        validAt: 100,
      }),
      edge({
        id: 'e-hss-200',
        from: 'ha:polity:a',
        to: 'ha:spatial:a:200',
        type: 'HAS_SPATIAL_STATE',
        validAt: 200,
      }),
      edge({
        id: 'e-cap',
        from: 'ha:polity:a',
        to: 'ha:ext:wikidata:Q9',
        type: 'CAPITAL_OF',
      }),
      edge({
        id: 'e-pred',
        from: 'ha:polity:a',
        to: 'ha:polity:b',
        type: 'PREDECESSOR_OF',
      }),
      edge({
        id: 'e-succ',
        from: 'ha:polity:c',
        to: 'ha:polity:a',
        type: 'SUCCESSOR_OF',
      }),
      edge({
        id: 'e-next',
        from: 'ha:spatial:a:100',
        to: 'ha:spatial:a:200',
        type: 'NEXT_SPATIAL_STATE',
        factType: 'derived',
      }),
      edge({
        id: 'e-src',
        from: 'ha:polity:a',
        to: 'ha:source:wikidata',
        type: 'HAS_SOURCE',
        factType: 'derived',
      }),
    ],
  };
  const idx = buildGraphIndex(graph);

  it('getNode returns nodes by id', () => {
    expect(getNode(idx, 'ha:polity:a')!.label).toBe('A');
    expect(getNode(idx, 'missing')).toBeNull();
  });

  it('getOutgoingEdges / getIncomingEdges filter by type', () => {
    expect(getOutgoingEdges(idx, 'ha:polity:a')).toHaveLength(5);
    expect(
      getOutgoingEdges(idx, 'ha:polity:a', 'HAS_SPATIAL_STATE'),
    ).toHaveLength(2);
    expect(
      getIncomingEdges(idx, 'ha:ext:wikidata:Q9', 'CAPITAL_OF'),
    ).toHaveLength(1);
  });

  it('getSpatialStatesForEntity orders by year ascending', () => {
    expect(
      getSpatialStatesForEntity(idx, 'ha:polity:a').map((n) => n.id),
    ).toEqual(['ha:spatial:a:100', 'ha:spatial:a:200']);
  });

  it('getSuccessors / getPredecessors resolve the right direction', () => {
    expect(getPredecessors(idx, 'ha:polity:a').map((n) => n.id)).toEqual([
      'ha:polity:b',
    ]);
    expect(getSuccessors(idx, 'ha:polity:c').map((n) => n.id)).toEqual([
      'ha:polity:a',
    ]);
    expect(getSuccessors(idx, 'ha:polity:a')).toHaveLength(0);
  });

  it('getCapital and getPolitiesWithCapital work both directions', () => {
    expect(getCapital(idx, 'ha:polity:a').map((n) => n.id)).toEqual([
      'ha:ext:wikidata:Q9',
    ]);
    expect(
      getPolitiesWithCapital(idx, 'ha:ext:wikidata:Q9').map((n) => n.id),
    ).toEqual(['ha:polity:a']);
  });

  it('getNextSpatialState follows the derived chain', () => {
    expect(getNextSpatialState(idx, 'ha:spatial:a:100')!.id).toBe(
      'ha:spatial:a:200',
    );
    expect(getNextSpatialState(idx, 'ha:spatial:a:200')).toBeNull();
  });
});
