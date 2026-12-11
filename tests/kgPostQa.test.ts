/**
 * Post-QA KG v0.1 — hard gate tests (Gate K7) + build policy tests.
 */
import { describe, expect, it } from 'vitest';
import {
  buildAssertedGraph,
  collectSpatialStates,
  externalAllowed,
  freezeEntityPolicy,
  reconcileGeometry,
  type EntityPolicy,
  type GeoStatus,
  type TemporalPolicy,
} from '../src/validation/kgPolicy';
import type { EntityRegistry, HistoryEntity } from '../src/knowledge/types';
import type { Feature, FeatureCollection } from '../src/geojson/types';

function entity(overrides: Partial<HistoryEntity>): HistoryEntity {
  return {
    entityId: 'ha:polity:a',
    type: 'polity',
    name: 'A',
    aliases: [],
    wikidataId: 'Q1',
    matchStatus: 'confirmed',
    matchConfidence: 1,
    matchMethod: 'name+alias+type+temporal',
    matchedLabel: 'A',
    candidates: [],
    sourceFeatureNames: ['A'],
    firstYear: 100,
    lastYear: 200,
    featureCount: 1,
    ...overrides,
  };
}

const registry: EntityRegistry = {
  version: 1,
  generatedAt: '2026-01-01T00:00:00.000Z',
  entities: [
    entity({}),
    entity({
      entityId: 'ha:polity:amb',
      name: 'Ambiguous',
      matchStatus: 'ambiguous',
      wikidataId: null,
      matchConfidence: 0.4,
    }),
    entity({
      entityId: 'ha:polity:unm',
      name: 'Unmatched',
      matchStatus: 'unmatched',
      wikidataId: null,
      matchConfidence: null,
    }),
    entity({
      entityId: 'ha:polity:mach',
      name: 'Machine Override',
      wikidataId: 'Q9',
      matchStatus: 'probable',
      matchConfidence: 0.8,
      matchMethod: 'remediation-override',
      matchedLabel: 'Machine',
    }),
  ],
};

function policyFor(sourceStatus: string): EntityPolicy {
  return {
    sourceStatus: sourceStatus as never,
    reviewStatus: 'HUMAN_REVIEWED',
    externalRelationsAllowed: externalAllowed(sourceStatus as never),
    sourceConfidence: sourceStatus === 'CONFIRMED' ? 1 : 0.65,
  };
}

const defectGeo: GeoStatus = {
  geometryStatus: 'CONFIRMED_TOPOLOGY_DEFECT',
  quarantineStatus: 'QUARANTINED',
  derivationAllowed: false,
  repairStatus: 'NOT_REPAIRED',
  repairVersion: null,
};

describe('K7 hard gate: entity resolution policy', () => {
  it('forbids external asserted relations for AMBIGUOUS/UNMATCHED', () => {
    expect(externalAllowed('AMBIGUOUS')).toBe(false);
    expect(externalAllowed('UNMATCHED')).toBe(false);
    expect(externalAllowed('CONFIRMED')).toBe(true);
    expect(externalAllowed('PROBABLE')).toBe(true);
  });

  it('freezes machine-unreviewed overrides as PROBABLE + MACHINE_UNREVIEWED', () => {
    const registry: EntityRegistry = {
      version: 1,
      generatedAt: '',
      entities: [
        entity({
          entityId: 'ha:polity:ovr',
          name: 'Override',
          wikidataId: 'Q9',
          matchStatus: 'probable',
          matchMethod: 'remediation-override',
          matchConfidence: 0.8,
        }),
      ],
    };
    const { policyByEntity, policyArtifact } = freezeEntityPolicy(registry, [
      'ha:polity:ovr',
    ]);
    const policy = policyByEntity.get('ha:polity:ovr')!;
    expect(policy.sourceStatus).toBe('PROBABLE');
    expect(policy.reviewStatus).toBe('MACHINE_UNREVIEWED');
    expect(
      (policyArtifact as { machineUnreviewedOverrides: number })
        .machineUnreviewedOverrides,
    ).toBe(1);
    expect(
      (policyArtifact as { reviewStatusCounts: Record<string, number> })
        .reviewStatusCounts.MACHINE_UNREVIEWED,
    ).toBe(1);
  });

  it('labels regular matches HUMAN_REVIEWED', () => {
    const { policyByEntity } = freezeEntityPolicy(
      { version: 1, generatedAt: '', entities: [entity({})] },
      [],
    );
    expect(policyByEntity.get('ha:polity:a')!.reviewStatus).toBe(
      'HUMAN_REVIEWED',
    );
  });
});

describe('K7 — buildAssertedGraph policy enforcement', () => {
  const testRegistry: EntityRegistry = {
    version: 1 as const,
    generatedAt: '',
    entities: [
      entity({}),
      entity({
        entityId: 'ha:polity:amb',
        name: 'Ambiguous',
        matchStatus: 'ambiguous',
        wikidataId: null,
        matchConfidence: 0.4,
        matchedLabel: 'Ambiguous',
      }),
      entity({
        entityId: 'ha:polity:unm',
        name: 'Unmatched',
        matchStatus: 'unmatched',
        wikidataId: null,
        matchConfidence: null,
      }),
    ],
  };

  function policies(): Map<string, EntityPolicy> {
    const map = new Map<string, EntityPolicy>();
    for (const entity of testRegistry.entities) {
      map.set(entity.entityId, policyFor(entity.matchStatus.toUpperCase()));
    }
    return map;
  }

  function temporal(): Map<string, TemporalPolicy> {
    return new Map(
      testRegistry.entities.map((entity) => [
        entity.entityId,
        {
          temporalStatus: 'PASS',
          derivationAllowed: true,
          conflictClass: null,
        } as TemporalPolicy,
      ]),
    );
  }
  it('never emits Wikidata-derived asserted edges for AMBIGUOUS/UNMATCHED entities', () => {
    const knowledge = {
      version: 1 as const,
      generatedAt: '',
      knowledge: {
        'ha:polity:amb': {
          entityId: 'ha:polity:amb',
          wikidataId: 'Q9',
          label: 'Ambiguous',
          description: null,
          inception: null,
          dissolution: null,
          capitals: [{ label: 'Some City', wikidataId: 'Q100' }],
          predecessors: [],
          successors: [],
          wikipedia: null,
          provenance: { wikidataFetchedAt: null, wikipediaFetchedAt: null },
        },
      },
    };
    const result = buildAssertedGraph({
      registry: testRegistry,
      knowledge,
      spatialStates: [],
      entityPolicy: policies(),
      temporalPolicy: temporal(),
      geoStatuses: new Map(),
      generatedAt: '',
    });
    // The ambiguous entity's knowledge entry exists, but the K2 policy blocks
    // any asserted external edge from it.
    expect(
      result.edges.filter(
        (e) => e.type === 'CAPITAL_OF' && e.from === 'ha:polity:amb',
      ),
    ).toHaveLength(0);
    expect(
      result.edges.filter(
        (e) => e.type === 'HAS_EXTERNAL_ID' && e.from === 'ha:polity:amb',
      ),
    ).toHaveLength(0);
    expect(result.stats.externalRelationsBlocked).toBeGreaterThan(0);
  });

  it('allows asserted external edges for CONFIRMED entities only with QA status fields', () => {
    const knowledge = {
      version: 1 as const,
      generatedAt: '',
      knowledge: {
        'ha:polity:a': {
          entityId: 'ha:polity:a',
          wikidataId: 'Q1',
          label: 'A',
          description: null,
          inception: null,
          dissolution: null,
          capitals: [{ label: 'Capital City', wikidataId: 'Q5' }],
          predecessors: [],
          successors: [],
          wikipedia: null,
          provenance: {
            wikidataFetchedAt: '2026-01-01T00:00:00.000Z',
            wikipediaFetchedAt: null,
          },
        },
      },
    };
    const result = buildAssertedGraph({
      registry: testRegistry,
      knowledge,
      spatialStates: [],
      entityPolicy: policies(),
      temporalPolicy: temporal(),
      geoStatuses: new Map(),
      generatedAt: '',
    });
    const edge = result.edges.find(
      (e) => e.type === 'CAPITAL_OF' && e.from === 'ha:polity:a',
    );
    expect(edge).toBeDefined();
    expect(edge!.factType).toBe('asserted');
    expect(edge!.sourceStatus).toBe('CONFIRMED');
    expect(edge!.provenance.length).toBeGreaterThan(0);
  });

  it('emits asserted edges only (no derived factType anywhere)', () => {
    const result = buildAssertedGraph({
      registry: testRegistry,
      knowledge: { version: 1, generatedAt: '', knowledge: {} },
      spatialStates: [],
      entityPolicy: policies(),
      temporalPolicy: temporal(),
      geoStatuses: new Map(),
      generatedAt: '',
    });
    expect(result.edges.filter((e) => e.factType === 'derived')).toHaveLength(
      0,
    );
    expect(
      result.edges.filter((e) => e.type === 'NEXT_SPATIAL_STATE'),
    ).toHaveLength(0);
  });

  it('keeps quarantined spatial states with derivationAllowed=false', () => {
    const spatialStates = collectSpatialStates(
      [
        {
          file: 'world_100.geojson',
          year: 100,
          collection: {
            type: 'FeatureCollection',
            features: [defectFeature()],
          },
        },
      ],
      registry,
      new Map([['world_100.geojson#features[0]', defectGeo]]),
    );
    const result = buildAssertedGraph({
      registry: testRegistry,
      knowledge: { version: 1, generatedAt: '', knowledge: {} },
      spatialStates,
      entityPolicy: policies(),
      temporalPolicy: temporal(),
      geoStatuses: new Map(),
      generatedAt: '',
    });
    const state = result.nodes.find((n) => n.type === 'spatial_state');
    expect(state!.derivationAllowed).toBe(false);
    expect(state!.geometryStatus).toBe('CONFIRMED_TOPOLOGY_DEFECT');
    const edge = result.edges.find((e) => e.type === 'HAS_SPATIAL_STATE');
    expect(edge!.derivationAllowed).toBe(false);
    expect(result.stats.spatialStatesQuarantined).toBe(1);
  });

  it('marks repaired states VALIDATED_AFTER_REPAIR with derivationAllowed=true', () => {
    const repairedGeo: GeoStatus = {
      geometryStatus: 'VALIDATED_AFTER_REPAIR',
      quarantineStatus: 'RELEASED',
      derivationAllowed: true,
      repairStatus: 'UNION_NORMALIZE',
      repairVersion: '0.1',
    };
    const result = buildAssertedGraph({
      registry: testRegistry,
      knowledge: { version: 1, generatedAt: '', knowledge: {} },
      spatialStates: collectSpatialStates(
        [
          {
            file: 'world_100.geojson',
            year: 100,
            collection: {
              type: 'FeatureCollection',
              features: [defectFeature()],
            },
          },
        ],
        testRegistry,
        new Map([['world_100.geojson#features[0]', repairedGeo]]),
      ),
      entityPolicy: policies(),
      temporalPolicy: temporal(),
      geoStatuses: new Map([['world_100.geojson#features[0]', repairedGeo]]),
      generatedAt: '',
    });
    const state = result.nodes.find((n) => n.type === 'spatial_state')!;
    expect(state.geometryStatus).toBe('VALIDATED_AFTER_REPAIR');
    expect(state.derivationAllowed).toBe(true);
    expect(result.stats.spatialStatesReleased).toBe(1);
  });
});

function defectFeature(): Feature {
  return {
    type: 'Feature',
    geometry: {
      type: 'MultiPolygon',
      coordinates: [
        [
          [
            [0, 0],
            [2, 2],
            [2, 0],
            [0, 2],
            [0, 0],
          ],
        ],
      ] as never,
    },
    properties: { NAME: 'A' },
  };
}

// ---------------------------------------------------------------------------
// K1 — reconciliation invariant
// ---------------------------------------------------------------------------

describe('geometry reconciliation invariant (Gate K1)', () => {
  const file = 'world_100.geojson';
  const current = {
    type: 'FeatureCollection',
    features: [defectFeature(), cleanFeature(1)],
  };

  it('blocks every CONFIRMED_TOPOLOGY_DEFECT feature and keeps released clean ones released', () => {
    const written: Record<string, unknown> = {};
    const { statuses, invariantViolations } = reconcileGeometry(
      [file],
      {
        released: ['world_100.geojson#features[1]'],
        remaining: [
          {
            feature_id: 'world_100.geojson#features[0]',
            status: 'NOT_REPAIRED',
          },
        ],
        acceptedMethodByFeature: new Map([
          ['world_100.geojson#features[1]', 'UNION_NORMALIZE'],
        ]),
        current: new Map([[file, current as unknown as FeatureCollection]]),
        backup: new Map([[file, current as unknown as FeatureCollection]]),
      },
      (name, data) => {
        written[name] = data;
      },
    );
    expect(invariantViolations).toHaveLength(0);
    expect(
      statuses.get('world_100.geojson#features[0]')!.derivationAllowed,
    ).toBe(false);
    expect(
      statuses.get('world_100.geojson#features[1]')!.derivationAllowed,
    ).toBe(true);
    const payload = written['geometry-reconciliation.json'] as {
      confirmedDefects: number;
    };
    expect(payload.confirmedDefects).toBe(1);
  });

  it('re-quarantines features listed as released but still defective', () => {
    const written: Record<string, unknown> = {};
    const { statuses } = reconcileGeometry(
      [file],
      {
        released: ['world_100.geojson#features[0]'],
        remaining: [],
        acceptedMethodByFeature: new Map(),
        current: new Map([[file, current as unknown as FeatureCollection]]),
        backup: new Map([[file, current as unknown as FeatureCollection]]),
      },
      (name, data) => {
        written[name] = data;
      },
    );
    expect(
      statuses.get('world_100.geojson#features[0]')!.derivationAllowed,
    ).toBe(false);
    const payload = written['geometry-reconciliation.json'] as {
      invariantViolations: string[];
    };
    expect(payload.invariantViolations).toHaveLength(0);
  });
});

function cleanFeature(index: number): Feature {
  return {
    type: 'Feature',
    geometry: {
      type: 'MultiPolygon',
      coordinates: [
        [
          [
            [index, 0],
            [index + 1, 0],
            [index + 1, 1],
            [index, 1],
            [index, 0],
          ],
        ],
      ] as never,
    },
    properties: { NAME: `P${index}` },
  };
}
