/**
 * Source Data Validation v0.1 — unit tests (offline fixtures only).
 */
import { describe, expect, it } from 'vitest';
import { validateWikidata } from '../src/validation/wikidata';
import { validateWikipedia } from '../src/validation/wikipedia';
import { validateSlices, validateTemporal } from '../src/validation/temporal';
import { validateCrossSource } from '../src/validation/crossSource';
import {
  buildEntityRecord,
  derivationEligibility,
  parseEraYear,
} from '../src/validation/types';
import type {
  EntityRegistry,
  HistoryEntity,
  KnowledgeRegistry,
} from '../src/knowledge/types';
import type { PolygonFeatureCheck } from '../src/validation/polygons';
import { featureStatus } from '../src/validation/polygons';

function entity(overrides: Partial<HistoryEntity>): HistoryEntity {
  return {
    entityId: 'ha:polity:test',
    type: 'polity',
    name: 'Test Polity',
    aliases: [],
    wikidataId: 'Q1',
    matchStatus: 'confirmed',
    matchConfidence: 0.95,
    matchMethod: 'name+alias+type+temporal',
    matchedLabel: 'Test Polity',
    candidates: [],
    sourceFeatureNames: ['Test Polity'],
    firstYear: 100,
    lastYear: 200,
    featureCount: 1,
    ...overrides,
  };
}

const emptyKnowledge: KnowledgeRegistry = {
  version: 1,
  generatedAt: '2026-01-01T00:00:00.000Z',
  knowledge: {},
};

describe('status model', () => {
  it('assigns derivation eligibility per the policy table', () => {
    expect(derivationEligibility('VALIDATED')).toBe('ALLOWED');
    expect(derivationEligibility('PROBABLE')).toBe('ALLOWED_WITH_WARNING');
    expect(derivationEligibility('AMBIGUOUS')).toBe('BLOCKED');
    expect(derivationEligibility('CONFLICT')).toBe('BLOCKED');
    expect(derivationEligibility('INVALID')).toBe('BLOCKED');
    expect(derivationEligibility('UNMATCHED')).toBe('BLOCKED');
    expect(derivationEligibility('UNKNOWN')).toBe('BLOCKED');
  });

  it('propagates the minimum source confidence and worst status', () => {
    const record = buildEntityRecord('ha:polity:test', {
      wikidata: { status: 'VALIDATED', confidence: 0.95, issues: [] },
      wikipedia: { status: 'INVALID', confidence: 0.1, issues: [] },
      polygon: { status: 'VALIDATED', confidence: 0.9, issues: [] },
      temporal: { status: 'VALIDATED', confidence: 1, issues: [] },
      cross_source: { status: 'VALIDATED', confidence: 0.8, issues: [] },
    });
    expect(record.overallStatus).toBe('INVALID');
    expect(record.propagatedConfidence).toBe(0.1);
    expect(record.eligibility).toBe('BLOCKED');
  });

  it('parses Wikidata era strings', () => {
    expect(parseEraYear('330 CE')).toBe(330);
    expect(parseEraYear('1453 CE')).toBe(1453);
    expect(parseEraYear('500 BC')).toBe(-500);
    expect(parseEraYear(null)).toBeNull();
    expect(parseEraYear('not a date')).toBeNull();
  });
});

describe('Wikidata validation', () => {
  const registry = (entities: HistoryEntity[]): EntityRegistry => ({
    version: 1,
    generatedAt: '2026-01-01T00:00:00.000Z',
    entities,
  });

  it('rejects malformed QIDs as INVALID', () => {
    const result = validateWikidata(
      registry([entity({ wikidataId: 'q12x' })]),
      emptyKnowledge,
    );
    expect(result.records['ha:polity:test']!.status).toBe('INVALID');
    expect(result.counts.INVALID).toBe(1);
  });

  it('blocks name-only confirmations lacking a type signal', () => {
    const result = validateWikidata(
      registry([entity({ matchMethod: 'name-only' })]),
      emptyKnowledge,
    );
    expect(result.records['ha:polity:test']!.status).toBe('INVALID');
  });

  it('allows human overrides without an automatic type signal', () => {
    const result = validateWikidata(
      registry([entity({ matchMethod: 'manual-override' })]),
      emptyKnowledge,
    );
    expect(result.records['ha:polity:test']!.status).toBe('VALIDATED');
  });

  it('flags inception after dissolution as CONFLICT', () => {
    const knowledge: KnowledgeRegistry = {
      version: 1,
      generatedAt: '2026-01-01T00:00:00.000Z',
      knowledge: {
        'ha:polity:test': {
          entityId: 'ha:polity:test',
          wikidataId: 'Q1',
          label: 'Test Polity',
          description: null,
          inception: '1453 CE',
          dissolution: '330 CE',
          capitals: [],
          predecessors: [],
          successors: [],
          wikipedia: null,
          provenance: { wikidataFetchedAt: null, wikipediaFetchedAt: null },
        },
      },
    };
    const result = validateWikidata(registry([entity({})]), knowledge);
    expect(result.records['ha:polity:test']!.status).toBe('CONFLICT');
    expect(result.counts.CONFLICT).toBe(1);
  });

  it('maps registry ambiguous entities to AMBIGUOUS and QID-less to UNMATCHED', () => {
    const result = validateWikidata(
      registry([
        entity({
          entityId: 'ha:polity:amb',
          matchStatus: 'ambiguous',
          wikidataId: null,
          matchConfidence: 0.5,
        }),
        entity({
          entityId: 'ha:polity:unm',
          matchStatus: 'unmatched',
          wikidataId: null,
          matchConfidence: null,
        }),
      ]),
      emptyKnowledge,
    );
    expect(result.records['ha:polity:amb']!.status).toBe('AMBIGUOUS');
    expect(result.records['ha:polity:unm']!.status).toBe('UNMATCHED');
  });

  it('flags self-referencing predecessor claims as CONFLICT', () => {
    const knowledge: KnowledgeRegistry = {
      version: 1,
      generatedAt: '2026-01-01T00:00:00.000Z',
      knowledge: {
        'ha:polity:test': {
          entityId: 'ha:polity:test',
          wikidataId: 'Q1',
          label: 'Test Polity',
          description: null,
          inception: null,
          dissolution: null,
          capitals: [],
          predecessors: [{ label: 'Test Polity', wikidataId: 'Q1' }],
          successors: [],
          wikipedia: null,
          provenance: { wikidataFetchedAt: null, wikipediaFetchedAt: null },
        },
      },
    };
    const result = validateWikidata(registry([entity({})]), knowledge);
    expect(result.records['ha:polity:test']!.status).toBe('CONFLICT');
  });
});

describe('Wikipedia validation', () => {
  const registry: EntityRegistry = {
    version: 1,
    generatedAt: '2026-01-01T00:00:00.000Z',
    entities: [entity({})],
  };

  const knowledgeWith = (
    wikipedia: {
      language: string;
      title: string;
      summary: string;
      url: string;
      thumbnailUrl: string | null;
    } | null,
  ): KnowledgeRegistry => ({
    version: 1,
    generatedAt: '2026-01-01T00:00:00.000Z',
    knowledge: {
      'ha:polity:test': {
        entityId: 'ha:polity:test',
        wikidataId: 'Q1',
        label: 'Test Polity',
        description: null,
        inception: null,
        dissolution: null,
        capitals: [],
        predecessors: [],
        successors: [],
        wikipedia,
        provenance: { wikidataFetchedAt: null, wikipediaFetchedAt: null },
      },
    },
  });

  it('reports MISSING when no summary and no sitelink', () => {
    const result = validateWikipedia(registry, emptyKnowledge);
    expect(result.records['ha:polity:test']!.status).toBe('UNMATCHED');
    expect(result.counts.MISSING).toBe(1);
  });

  it('validates a clean summary as VALIDATED', () => {
    const result = validateWikipedia(
      registry,
      knowledgeWith({
        language: 'en',
        title: 'Test Polity',
        summary: 'A test polity.',
        url: 'https://en.wikipedia.org/wiki/Test_Polity',
        thumbnailUrl: null,
      }),
    );
    expect(result.records['ha:polity:test']!.status).toBe('VALIDATED');
  });

  it('flags empty summaries and title/URL mismatch as INVALID', () => {
    const result = validateWikipedia(
      registry,
      knowledgeWith({
        language: 'en',
        title: 'Test Polity',
        summary: '',
        url: 'https://en.wikipedia.org/wiki/Something_Else',
        thumbnailUrl: null,
      }),
    );
    const record = result.records['ha:polity:test']!;
    expect(record.status).toBe('INVALID');
    expect(record.issues.map((i) => i.code)).toContain('summary_empty');
  });

  it('warns on disambiguation-looking titles', () => {
    const result = validateWikipedia(
      registry,
      knowledgeWith({
        language: 'en',
        title: 'Test Polity (disambiguation)',
        summary: 'May refer to many polities.',
        url: 'https://en.wikipedia.org/wiki/Test_Polity_(disambiguation)',
        thumbnailUrl: null,
      }),
    );
    expect(result.records['ha:polity:test']!.status).toBe('PROBABLE');
    expect(
      result.records['ha:polity:test']!.issues.map((i) => i.code),
    ).toContain('possible_disambiguation');
  });
});

describe('temporal validation', () => {
  const registry: EntityRegistry = {
    version: 1,
    generatedAt: '2026-01-01T00:00:00.000Z',
    entities: [entity({})],
  };

  it('flags duplicate time slices', () => {
    const issues = validateSlices([
      { year: 100, file: 'a.geojson', label: '100' },
      { year: 100, file: 'b.geojson', label: '100' },
      { year: 200, file: 'c.geojson', label: '200' },
    ]);
    expect(issues.map((i) => i.code)).toContain('duplicate_time_slice');
  });

  it('marks CONFLICT when the dataset span exceeds the Wikidata lifespan beyond tolerance', () => {
    const knowledge: KnowledgeRegistry = {
      version: 1,
      generatedAt: '2026-01-01T00:00:00.000Z',
      knowledge: {
        'ha:polity:test': {
          entityId: 'ha:polity:test',
          wikidataId: 'Q1',
          label: 'Test Polity',
          description: null,
          inception: '330 CE',
          dissolution: '400 CE',
          capitals: [],
          predecessors: [],
          successors: [],
          wikipedia: null,
          provenance: { wikidataFetchedAt: null, wikipediaFetchedAt: null },
        },
      },
    };
    const result = validateTemporal(
      registry,
      knowledge,
      new Map([['ha:polity:test', [1492]]]),
    );
    expect(result.records['ha:polity:test']!.status).toBe('CONFLICT');
    expect(result.counts.CONFLICT).toBe(1);
  });

  it('passes when the polygon span sits inside the Wikidata lifespan', () => {
    const knowledge: KnowledgeRegistry = {
      version: 1,
      generatedAt: '2026-01-01T00:00:00.000Z',
      knowledge: {
        'ha:polity:test': {
          entityId: 'ha:polity:test',
          wikidataId: 'Q1',
          label: 'Test Polity',
          description: null,
          inception: '50 CE',
          dissolution: '300 CE',
          capitals: [],
          predecessors: [],
          successors: [],
          wikipedia: null,
          provenance: { wikidataFetchedAt: null, wikipediaFetchedAt: null },
        },
      },
    };
    const result = validateTemporal(
      registry,
      knowledge,
      new Map([['ha:polity:test', [100, 200]]]),
    );
    expect(result.records['ha:polity:test']!.status).toBe('VALIDATED');
  });
});

describe('cross-source validation', () => {
  it('warns when dataset name diverges from the Wikidata label with no alias bridge', () => {
    const registry: EntityRegistry = {
      version: 1,
      generatedAt: '2026-01-01T00:00:00.000Z',
      entities: [
        entity({
          name: 'Zarathustrian Empire',
          matchedLabel: 'Totally Different',
        }),
      ],
    };
    const knowledge: KnowledgeRegistry = {
      version: 1,
      generatedAt: '2026-01-01T00:00:00.000Z',
      knowledge: {
        'ha:polity:test': {
          entityId: 'ha:polity:test',
          wikidataId: 'Q1',
          label: 'Totally Different',
          description: null,
          inception: null,
          dissolution: null,
          capitals: [],
          predecessors: [],
          successors: [],
          wikipedia: null,
          provenance: { wikidataFetchedAt: null, wikipediaFetchedAt: null },
        },
      },
    };
    const result = validateCrossSource(registry, knowledge);
    const record = result.records['ha:polity:test']!;
    expect(record.status).toBe('PROBABLE');
    expect(record.issues.map((i) => i.code)).toContain('name_label_divergence');
  });

  it('marks QID-bearing entities without knowledge entries as UNKNOWN', () => {
    const registry: EntityRegistry = {
      version: 1,
      generatedAt: '2026-01-01T00:00:00.000Z',
      entities: [entity({})],
    };
    const result = validateCrossSource(registry, emptyKnowledge);
    expect(result.records['ha:polity:test']!.status).toBe('UNKNOWN');
  });
});

describe('polygon feature status rollup', () => {
  const check = (
    codes: Array<{ severity: 'error' | 'warning' | 'info' }>,
  ): PolygonFeatureCheck =>
    ({
      file: 'world_100.geojson',
      year: 100,
      index: 0,
      name: 'X',
      geometryType: 'MultiPolygon',
      vertexCount: 10,
      partCount: 1,
      bbox: null,
      areaDeg2: null,
      issues: codes as PolygonFeatureCheck['issues'],
    }) as PolygonFeatureCheck;

  it('rolls issues up to VALID / WARNING / INVALID', () => {
    expect(featureStatus(check([]))).toBe('VALID');
    expect(featureStatus(check([{ severity: 'warning' } as never]))).toBe(
      'WARNING',
    );
    expect(featureStatus(check([{ severity: 'error' } as never]))).toBe(
      'INVALID',
    );
  });
});
