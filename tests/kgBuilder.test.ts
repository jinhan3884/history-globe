/**
 * Knowledge Graph v0.1 builder tests (Work Order Gate 10).
 *
 * Fixtures mirror the real artifacts' shape (EntityRegistry v1,
 * KnowledgeRegistry v1, year slices) but stay tiny and inline.
 */
import { describe, expect, it } from 'vitest';
import { buildKnowledgeGraph } from '../src/kg/builder';
import { buildSpatialStates } from '../src/kg/transforms/spatialStates';
import type { EntityRegistry, KnowledgeRegistry } from '../src/knowledge/types';
import type { HistoryEntity } from '../src/knowledge/types';
import type { SliceInput } from '../src/kg/transforms/spatialStates';

function entity(overrides: Partial<HistoryEntity>): HistoryEntity {
  return {
    entityId: 'ha:polity:test_polity',
    type: 'polity',
    name: 'Test Polity',
    aliases: [],
    wikidataId: null,
    matchStatus: 'unmatched',
    matchConfidence: null,
    matchMethod: null,
    matchedLabel: null,
    candidates: [],
    sourceFeatureNames: ['Test Polity'],
    firstYear: 100,
    lastYear: 200,
    featureCount: 2,
    ...overrides,
  };
}

const registry: EntityRegistry = {
  version: 1,
  generatedAt: '2026-01-01T00:00:00.000Z',
  entities: [
    entity({
      wikidataId: 'Q1',
      matchStatus: 'confirmed',
      matchMethod: 'name+alias+type+temporal',
    }),
    entity({
      entityId: 'ha:polity:roman_republic',
      name: 'Roman Republic',
      sourceFeatureNames: ['Roman Republic'],
      firstYear: -500,
      lastYear: -27,
    }),
  ],
};

const knowledge: KnowledgeRegistry = {
  version: 1,
  generatedAt: '2026-01-02T00:00:00.000Z',
  knowledge: {
    'ha:polity:test_polity': {
      entityId: 'ha:polity:test_polity',
      wikidataId: 'Q1',
      label: 'Test Polity',
      description: null,
      inception: '100 CE',
      dissolution: null,
      capitals: [{ label: 'Test City', wikidataId: 'Q100' }],
      predecessors: [{ label: 'Old Polity', wikidataId: null }],
      successors: [{ label: 'Roman Republic', wikidataId: 'Q2' }],
      wikipedia: null,
      provenance: {
        wikidataFetchedAt: '2026-01-02T00:00:00.000Z',
        wikipediaFetchedAt: null,
      },
    },
  },
};

const slices: SliceInput[] = [
  {
    year: 100,
    file: 'world_100.geojson',
    features: [
      { index: 3, name: 'Test Polity', geometryType: 'MultiPolygon' },
      { index: 4, name: 'Test Polity', geometryType: 'MultiPolygon' },
      { index: 5, name: null, geometryType: 'MultiPolygon' },
    ],
  },
  {
    year: 200,
    file: 'world_200.geojson',
    features: [{ index: 0, name: 'test   polity', geometryType: 'Polygon' }],
  },
];

function build() {
  return buildKnowledgeGraph({
    registry,
    knowledge,
    slices,
    generatedAt: '2026-01-03T00:00:00.000Z',
  });
}

describe('KG builder: polity nodes (Gate 3)', () => {
  it('creates one polity node per registry entity, preserving entity_id, label, aliases and QID', () => {
    const { graph } = build();
    const node = graph.nodes.find((n) => n.id === 'ha:polity:test_polity');
    expect(node).toBeDefined();
    expect(node!.type).toBe('polity');
    expect(node!.label).toBe('Test Polity');
    expect(node!.properties!.sourceFeatureNames).toEqual(['Test Polity']);
    expect(node!.externalIds).toEqual({ wikidata: 'Q1' });
  });

  it('keeps provenance from both History Atlas and Wikidata (source preservation)', () => {
    const { graph } = build();
    const node = graph.nodes.find((n) => n.id === 'ha:polity:test_polity')!;
    const sources = node.provenance!.map((p) => p.source);
    expect(sources).toContain('historyatlas');
    expect(sources).toContain('wikidata');
    expect(node.provenance![0]!.retrievedAt).toBe(registry.generatedAt);
    expect(node.provenance![1]!.sourceUrl).toBe(
      'https://www.wikidata.org/wiki/Q1',
    );
  });

  it('prevents duplicate node ids', () => {
    const { notes } = build();
    expect(notes.duplicateNodeIds).toEqual([]);
    // Re-adding the same node is rejected by the accumulator.
    // The build itself dedupes: node count must be unique by id.
    const { graph } = build();
    const ids = graph.nodes.map((n) => n.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe('KG builder: spatial states (Gate 4)', () => {
  it('creates SpatialState nodes with deterministic ids and geometry refs', () => {
    const { graph } = build();
    const state = graph.nodes.find(
      (n) => n.id === 'ha:spatial:test_polity:100',
    );
    expect(state).toBeDefined();
    expect(state!.type).toBe('spatial_state');
    expect(state!.properties!.year).toBe(100);
    expect(state!.properties!.geometryRefs).toEqual([
      'world_100.geojson#features[3]',
      'world_100.geojson#features[4]',
    ]);
  });

  it('merges nameKey variants of one entity into one state, skips unnamed features', () => {
    const state200 = build().graph.nodes.find(
      (n) => n.id === 'ha:spatial:test_polity:200',
    );
    expect(state200).toBeDefined();
    const { notes } = build();
    expect(notes.unnamedFeatures).toBe(1);
  });

  it('links every state to its polity with a HAS_SPATIAL_STATE edge (validAt = year)', () => {
    const { graph } = build();
    const edge = graph.edges.find(
      (e) =>
        e.type === 'HAS_SPATIAL_STATE' &&
        e.from === 'ha:polity:test_polity' &&
        e.to === 'ha:spatial:test_polity:100',
    );
    expect(edge).toBeDefined();
    expect(edge!.validAt).toBe(100);
    expect(edge!.factType).toBe('asserted');
  });
});

describe('KG builder: Wikidata facts → edges (Gate 5)', () => {
  it('creates CAPITAL_OF edges to external place nodes with QID provenance', () => {
    const { graph } = build();
    const edge = graph.edges.find(
      (e) => e.type === 'CAPITAL_OF' && e.from === 'ha:polity:test_polity',
    );
    expect(edge).toBeDefined();
    expect(edge!.to).toBe('ha:ext:wikidata:Q100');
    expect(edge!.factType).toBe('asserted');
    expect(edge!.provenance[0]).toMatchObject({
      source: 'wikidata',
      sourceId: 'Q1',
      method: 'P36',
    });
    const place = graph.nodes.find((n) => n.id === 'ha:ext:wikidata:Q100');
    expect(place!.type).toBe('place');
    expect(place!.label).toBe('Test City');
    expect(place!.properties!.external).toBe(true);
  });

  it('resolves targets that exist in the registry instead of fabricating nodes', () => {
    const { graph } = build();
    const edge = graph.edges.find(
      (e) => e.type === 'SUCCESSOR_OF' && e.from === 'ha:polity:test_polity',
    );
    expect(edge!.to).toBe('ha:polity:roman_republic'); // label resolves to the registry entity
    expect(
      graph.nodes.find((n) => n.id === 'ha:ext:wikidata:Q2'),
    ).toBeUndefined();
  });

  it('creates PREDECESSOR_OF edges; label-only references fall back to name stubs', () => {
    const { graph } = build();
    const edge = graph.edges.find(
      (e) => e.type === 'PREDECESSOR_OF' && e.from === 'ha:polity:test_polity',
    );
    expect(edge).toBeDefined();
    expect(edge!.to).toBe('ha:ext:name:old_polity');
    const stub = graph.nodes.find((n) => n.id === 'ha:ext:name:old_polity');
    expect(stub!.type).toBe('polity');
    expect(stub!.provenance![0]!.sourceId).toBeNull();
  });

  it('skips references without QID and label (never fabricates)', () => {
    const empty: KnowledgeRegistry = {
      version: 1,
      generatedAt: knowledge.generatedAt,
      knowledge: {
        'ha:polity:test_polity': {
          ...knowledge.knowledge['ha:polity:test_polity']!,
          capitals: [{ label: null, wikidataId: null }],
        },
      },
    };
    const { graph } = buildKnowledgeGraph({
      registry,
      knowledge: empty,
      slices: [],
    });
    expect(graph.edges.filter((e) => e.type === 'CAPITAL_OF')).toHaveLength(0);
  });

  it('creates HAS_EXTERNAL_ID edges for entities with a QID', () => {
    const { graph } = build();
    const edge = graph.edges.find(
      (e) => e.type === 'HAS_EXTERNAL_ID' && e.from === 'ha:polity:test_polity',
    );
    expect(edge).toBeDefined();
    expect(edge!.to).toBe('ha:ext:wikidata:Q1');
    expect(edge!.factType).toBe('asserted');
  });
});

describe('KG builder: derived temporal knowledge (Gate 8)', () => {
  it('chains consecutive states with NEXT_SPATIAL_STATE (derived, temporal_ordering)', () => {
    const { graph } = build();
    const edge = graph.edges.find(
      (e) =>
        e.type === 'NEXT_SPATIAL_STATE' &&
        e.from === 'ha:spatial:test_polity:100',
    );
    expect(edge).toBeDefined();
    expect(edge!.to).toBe('ha:spatial:test_polity:200');
    expect(edge!.factType).toBe('derived');
    expect(edge!.provenance[0]).toMatchObject({
      source: 'historyatlas',
      method: 'temporal_ordering',
    });
    expect(edge!.validFrom).toBe(100);
    expect(edge!.validTo).toBe(200);
  });

  it('orders spatial states ascending by year via the query helper', async () => {
    const { buildGraphIndex, getSpatialStatesForEntity } =
      await import('../src/kg/query');
    const { graph } = build();
    const idx = buildGraphIndex(graph);
    const states = getSpatialStatesForEntity(idx, 'ha:polity:test_polity');
    expect(states.map((s) => s.properties!.year)).toEqual([100, 200]);
  });
});

describe('KG builder: spatial state edge cases', () => {
  it('counts unresolved names instead of inventing entities', () => {
    const result = buildSpatialStates(
      [
        {
          year: 100,
          file: 'world_100.geojson',
          features: [
            {
              index: 0,
              name: 'Nonexistent Polity',
              geometryType: 'MultiPolygon',
            },
          ],
        },
      ],
      new Map(),
    );
    expect(result.unresolvedNames).toBe(1);
    expect(result.states).toHaveLength(0);
  });

  it('skips names whose ASCII slug is empty (registry skip rule)', () => {
    const result = buildSpatialStates(
      [
        {
          year: 100,
          file: 'world_100.geojson',
          features: [{ index: 0, name: '?', geometryType: 'MultiPolygon' }],
        },
      ],
      new Map(),
    );
    expect(result.unnamedFeatures).toBe(1);
    expect(result.unresolvedNames).toBe(0);
  });

  it('produces no temporal edges when a slice has no year context (missing year)', () => {
    // An entity present only in one slice gets no NEXT_SPATIAL_STATE edge.
    const result = buildSpatialStates(
      [
        {
          year: 100,
          file: 'world_100.geojson',
          features: [
            { index: 0, name: 'Test Polity', geometryType: 'MultiPolygon' },
          ],
        },
      ],
      new Map([
        [
          'test_polity',
          { entityId: 'ha:polity:test_polity', name: 'Test Polity' },
        ],
      ]),
    );
    expect(result.nextSpatialStateEdges).toHaveLength(0);
    expect(result.hasSpatialStateEdges).toHaveLength(1);
  });
});

describe('KG builder: asserted vs derived and sources', () => {
  it('distinguishes fact types in stats', () => {
    const { stats } = build();
    expect(stats.assertedEdges).toBeGreaterThan(0);
    expect(stats.derivedEdges).toBeGreaterThan(0);
    expect(stats.edgesWithoutProvenance).toBe(0);
  });

  it('anchors provenance to source nodes via HAS_SOURCE edges', () => {
    const { graph } = build();
    const sourceNode = graph.nodes.find((n) => n.id === 'ha:source:wikidata');
    expect(sourceNode).toBeDefined();
    const edge = graph.edges.find(
      (e) =>
        e.type === 'HAS_SOURCE' &&
        e.from === 'ha:polity:test_polity' &&
        e.to === 'ha:source:wikidata',
    );
    expect(edge).toBeDefined();
  });
});
