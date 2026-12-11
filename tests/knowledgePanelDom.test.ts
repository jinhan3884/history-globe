/**
 * WO-UI2 — Knowledge Panel behavior (DOM stub level).
 *
 * Verifies the continuous Narrative → Data → Sources panel: section order,
 * sticky navigator, change selector, semantic-safety copy in the real
 * render path, and the hard rule that NO source link navigates the page —
 * every Wikipedia/Wikidata entry is a button that opens the internal
 * source viewer overlay.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { installDomStub, asDom, FakeElement } from './helpers/domStub';
import type { HistoryEntity } from '../src/knowledge/types';
import type { ChangeItemVM } from '../src/knowledge/adapters/uiIndexService';
import type { EntityKnowledge } from '../src/knowledge/types';
import type { EntityNarrativeChunk, UiBundle } from '../src/changeCause/types';
import { FORBIDDEN_PLACEHOLDERS } from './helpers/forbiddenPlaceholders';

const ENTITY_ID = 'ha:polity:test';

const ENTITY: HistoryEntity = {
  entityId: ENTITY_ID,
  type: 'polity',
  name: 'Test Polity',
  aliases: [],
  wikidataId: 'Q42',
  matchStatus: 'probable',
  matchConfidence: 0.9,
  matchMethod: 'name',
  matchedLabel: 'Test Polity',
  candidates: [],
  sourceFeatureNames: ['Test Polity'],
  firstYear: 100,
  lastYear: 400,
  featureCount: 3,
};

const ENTRY: EntityKnowledge = {
  entityId: ENTITY_ID,
  wikidataId: 'Q42',
  label: 'Test Polity',
  description: 'A test polity.',
  inception: null,
  dissolution: null,
  capitals: [],
  predecessors: [],
  successors: [],
  wikipedia: {
    language: 'en',
    title: 'Test Polity',
    summary: 'Entity summary from Wikipedia.',
    url: 'https://en.wikipedia.org/wiki/Test_Polity',
    thumbnailUrl: null,
  },
  provenance: { wikidataFetchedAt: null, wikipediaFetchedAt: null },
};

const change = (overrides: Partial<ChangeItemVM>): ChangeItemVM => ({
  id: 'chg-x',
  fromTime: 100,
  toTime: 150,
  changeType: 'EXPANSION',
  changeTypeLabel: 'Expansion',
  areaBeforeKm2: 1000,
  areaAfterKm2: 1600,
  addedAreaKm2: 700,
  lostAreaKm2: 100,
  netAreaChangeKm2: 600,
  netAreaChangePct: 60,
  confidence: 0.8,
  warnings: [],
  sourceStatus: 'CONFIRMED',
  nonContiguous: false,
  ...overrides,
});

const CHANGES: ChangeItemVM[] = [
  change({ id: 'chg-1', changeType: 'APPEARANCE', changeTypeLabel: 'Appearance' }),
  change({ id: 'chg-2', fromTime: 150, toTime: 200 }),
];

/** Fresh bundle per test — tests may mutate their own copy. */
const bundleFixture = (): UiBundle => ({
  version: 1,
  generatedAt: '2026-09-01T00:00:00Z',
  changesById: {
    'chg-2': {
      changeId: 'chg-2',
      entityId: ENTITY_ID,
      entityName: 'Test Polity',
      fromTime: 150,
      toTime: 200,
      changeType: 'EXPANSION',
      changeTypeLabel: 'Expansion',
      areaBeforeKm2: 1000,
      areaAfterKm2: 1600,
      areaAddedKm2: 700,
      areaLostKm2: 100,
      netAreaChangeKm2: 600,
      netAreaChangePct: 60,
      centroidShiftKm: 5,
      overlapRatio: 0.3,
      changeStatus: 'CONFIRMED',
      confidence: 0.8,
      warnings: [],
      narrative: {
        narrativeId: 'n-2',
        narrativeMode: 'CAUSE_SUPPORTED',
        classification: 'HISTORICAL_TRANSITION',
        dataNote: 'Territorial figures derive from a comparison of the 150 CE and 200 CE spatial observations. Measurement confidence for this comparison: 0.80.',
        headline: 'Border moved after a treaty',
        summaryText: 'The bundle says the border moved after a treaty.',
        wordCount: 12,
        verificationStatus: 'VERIFIED',
        causeStatus: 'PROBABLE',
        researchStatus: 'SEARCHED_SOURCE_FOUND',
      },
      driver: null,
      cause: {
        causeType: 'WAR_CONQUEST',
        mechanism: 'TERRITORIAL_ACQUISITION',
        causalStatus: 'PROBABLE',
        confidence: 0.7,
        researchStatus: 'SEARCHED_SOURCE_FOUND',
        eventId: null,
        eventName: 'Test War',
        notesShort: null,
      },
      sources: [
        {
          evidenceId: 'ev-1',
          sourceType: 'WIKIPEDIA',
          sourceTitle: 'Test War',
          sourceUrl: null,
          sourceId: null,
          evidenceRole: 'SUPPORTS_CAUSE',
          verificationStatus: 'VERIFIED',
        },
      ],
    },
  },
  entityChangeIds: { [ENTITY_ID]: ['chg-1', 'chg-2'] },
});

/** Per-entity narrative chunk (WO-C1-HF1): narratives for every change. */
const chunkFixture = (): EntityNarrativeChunk => ({
  version: 1,
  generatedAt: '2026-09-01T00:00:00Z',
  entityId: ENTITY_ID,
  narratives: [
    {
      narrative_id: 'n-1',
      change_id: 'chg-1',
      narrative_mode: 'CHANGE_ONLY',
      headline: 'Test Polity: first observed (dataset boundary) 100 CE',
      summary_text:
        'The atlas first observes Test Polity in 100 CE; this is a dataset boundary, not necessarily a founding date. The direct cause of this transition has not yet been researched.',
      generated_from_record_ids: ['chg-1'],
      source_evidence_ids: [],
      cause_status: null,
      research_status: 'NOT_RESEARCHED',
      classification: 'DATASET_BOUNDARY',
      data_note: '3000 BCE is the last available spatial observation for this entity in the current dataset; it is not a dissolution date.',
      verification_status: 'VERIFIED',
      driver_status: null,
      word_count: 40,
    },
    {
      narrative_id: 'n-2-chunk',
      change_id: 'chg-2',
      narrative_mode: 'CHANGE_ONLY',
      headline: 'Test Polity: expansion 150 CE → 200 CE',
      summary_text:
        'Between 150 CE and 200 CE, Test Polity expanded. The available research has not yet established a reliable direct cause for this transition.',
      generated_from_record_ids: ['chg-2'],
      source_evidence_ids: [],
      cause_status: null,
      research_status: 'SEARCHED_NO_RELIABLE_CAUSE_FOUND',
      classification: 'HISTORICAL_TRANSITION',
      data_note: 'Territorial figures derive from a comparison of the 150 CE and 200 CE spatial observations.',
      verification_status: 'VERIFIED',
      driver_status: null,
      word_count: 28,
    },
  ],
});

let container: FakeElement;
let fixtures: Record<string, unknown>;

beforeEach(() => {
  vi.resetModules();
  vi.unstubAllGlobals();
  const stub = installDomStub();
  container = stub.root;
  fixtures = {
    '/data/entities.json': { version: 1, generatedAt: '', entities: [ENTITY] },
    '/data/knowledge/entities-knowledge.json': {
      version: 1,
      generatedAt: '',
      knowledge: { [ENTITY_ID]: ENTRY },
    },
    '/data/ui-index/entity-changes.json': {
      data: { byEntity: { [ENTITY_ID]: CHANGES } },
    },
    '/data/ui-index/entity-events.json': { data: { byEntity: {} } },
    '/data/ui-index/entity-relations.json': { data: { byEntity: {} } },
    '/data/ui-index/entity-patterns.json': { data: { byEntity: {} } },
    '/data/ui-index/entity-timeline.json': { data: { byEntity: {} } },
    '/data/change-cause/ui-bundle.json': bundleFixture(),
    '/data/change-cause/narratives/test.json': chunkFixture(),
  };
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: unknown) => {
      const url = String(input);
      if (
        url.startsWith('https://en.wikipedia.org/api/rest_v1/page/summary/')
      ) {
        return {
          ok: true,
          json: async () => ({
            title: 'Test Polity',
            extract: 'Entity summary from Wikipedia.',
          }),
        };
      }
      const body = fixtures[url];
      if (body === undefined) {
        return { ok: false, status: 404, json: async () => ({}) };
      }
      return { ok: true, json: async () => body };
    }),
  );
});

const importPanel = () => import('../src/ui/knowledgePanel');

const sectionsIn = (body: FakeElement): string[] =>
  body
    .queryAll((node) => node.dataset.section !== undefined)
    .map((node) => node.dataset.section!);

const changeSelectorIn = (body: FakeElement): FakeElement =>
  body.queryAll((node) => node.tagName === 'SELECT')[0]!;

async function openPanel() {
  const { createKnowledgePanel } = await importPanel();
  const controller = createKnowledgePanel(asDom(container));
  const panel = container.children[0]!;
  const body = panel.children[1]!;
  controller.openForEntity(ENTITY_ID);
  await vi.waitFor(() => {
    expect(body.textContent).toContain('Narrative');
  });
  return { controller, panel, body };
}

describe('continuous panel structure', () => {
  it('renders one continuous body with NARRATIVE → DATA → SOURCES in order', async () => {
    const { body } = await openPanel();
    expect(sectionsIn(body)).toEqual(['narrative', 'data', 'sources']);
    expect(body.textContent).toContain('Observed in atlas:');
    expect(body.textContent).toContain('Source status:');
    // Sticky navigator with the three section buttons.
    const nav = body.queryAll((node) => node.className === 'kp-nav')[0]!;
    const labels = nav.children.map((node) => node.textContent);
    expect(labels).toEqual(['Narrative', 'Data', 'Sources']);
  });

  it('navigator buttons scroll to the section anchors (no tab swap)', async () => {
    const { body } = await openPanel();
    const nav = body.queryAll((node) => node.className === 'kp-nav')[0]!;
    const sourcesSection = body.queryAll(
      (node) => node.dataset.section === 'sources',
    )[0]!;
    nav.children[2]!.dispatch('click');
    expect(sourcesSection.scrollIntoViewCalls).toHaveLength(1);
  });

  it('lists the entity changes in a selector with from → to · type labels', async () => {
    const { body } = await openPanel();
    const optionTexts = changeSelectorIn(body).children.map(
      (node) => node.textContent,
    );
    expect(optionTexts).toEqual([
      '100 CE → 150 CE · Appearance',
      '150 CE → 200 CE · Expansion',
    ]);
  });
});

describe('panel semantic safety (render path)', () => {
  it('CHANGE_ONLY narrative renders for an unresearched APPEARANCE change (no placeholder)', async () => {
    const { body } = await openPanel();
    // Default selection is the first change (APPEARANCE, chunk narrative).
    await vi.waitFor(() => {
      expect(body.textContent).toContain('first observed (dataset boundary)');
    });
    expect(body.textContent).toContain('Dataset boundary (appearance)');
    expect(body.textContent).toContain('not necessarily a founding date');
    expect(body.textContent).not.toContain('Cause:');
    expect(body.textContent).not.toContain('Foundation');
    expect(body.textContent).not.toContain('Dissolution');
    for (const forbidden of FORBIDDEN_PLACEHOLDERS) {
      expect(body.textContent).not.toContain(forbidden);
    }
  });

  it('selecting an enriched change renders bundle text word-for-word', async () => {
    const { body } = await openPanel();
    const select = changeSelectorIn(body);
    select.value = 'chg-2';
    select.dispatch('change');
    await vi.waitFor(() => {
      expect(body.textContent).toContain('Border moved after a treaty');
    });
    expect(body.textContent).toContain(
      'The bundle says the border moved after a treaty.',
    );
    expect(body.textContent).toContain('Cause: War / conquest · Probable');
    expect(body.textContent).toContain('Overlap ratio');
  });

  it('UNKNOWN causes render the explicit unknown line', async () => {
    fixtures['/data/change-cause/ui-bundle.json'] = bundleFixture();
    const bundle = fixtures['/data/change-cause/ui-bundle.json'] as UiBundle;
    bundle.changesById['chg-2']!.cause = {
      causeType: 'UNKNOWN',
      mechanism: 'UNKNOWN',
      causalStatus: 'UNKNOWN',
      confidence: 0,
      researchStatus: 'SEARCHED_NO_RELIABLE_CAUSE_FOUND',
      eventId: null,
      eventName: null,
      notesShort: null,
    };
    const { body } = await openPanel();
    const select = changeSelectorIn(body);
    select.value = 'chg-2';
    select.dispatch('change');
    await vi.waitFor(() => {
      expect(body.textContent).toContain(
        'Cause: Unknown — no reliable direct cause found yet.',
      );
    });
  });

  it('missing bundle still resolves the chunk narrative; DATA shows research status', async () => {
    delete fixtures['/data/change-cause/ui-bundle.json'];
    const { body } = await openPanel();
    const select = changeSelectorIn(body);
    select.value = 'chg-2';
    select.dispatch('change');
    await vi.waitFor(() => {
      expect(body.textContent).toContain(
        'Test Polity: expansion 150 CE → 200 CE',
      );
    });
    expect(body.textContent).toContain(
      'The available research has not yet established a reliable direct cause',
    );
    expect(body.textContent).toContain('Area added');
    // Research status lives in DATA (allowed), never as a Narrative placeholder.
    expect(body.textContent).toContain('Research status');
    expect(body.textContent).toContain('Not researched');
  });

  it('unmatched name renders the neutral unavailable state', async () => {
    const { createKnowledgePanel } = await importPanel();
    const controller = createKnowledgePanel(asDom(container));
    controller.openForName(null);
    expect(container.textContent).toContain(
      'Historical area — Knowledge details unavailable.',
    );
  });
});

describe('sources never navigate the page', () => {
  it('renders source entries as buttons; the panel contains no anchors', async () => {
    const { body } = await openPanel();
    const select = changeSelectorIn(body);
    select.value = 'chg-2';
    select.dispatch('change');
    const anchors = body.queryAll((node) => node.tagName === 'A');
    expect(anchors).toHaveLength(0);
    const buttons = body.queryAll(
      (node) =>
        node.tagName === 'BUTTON' && node.className === 'kp-source-btn',
    );
    const texts = buttons.map((node) => node.textContent);
    expect(texts).toContain('Wikipedia — Test Polity');
    expect(texts).toContain('Wikipedia — Test War');
  });

  it('clicking a Wikipedia entry opens the internal viewer overlay in place', async () => {
    const { panel } = await openPanel();
    const fetchMock = vi.mocked(globalThis.fetch);
    const button = panel
      .queryAll(
        (node) =>
          node.tagName === 'BUTTON' && node.className === 'kp-source-btn',
      )
      .find((node) => node.textContent === 'Wikipedia — Test Polity')!;
    button.dispatch('click');
    const overlay = panel.children.find(
      (node) => node.className === 'source-viewer-overlay',
    );
    expect(overlay).toBeDefined();
    // Panel content is untouched underneath the overlay.
    expect(panel.className).toBe('knowledge-panel knowledge-panel--open');
    await vi.waitFor(() => {
      expect(overlay!.textContent).toContain('Entity summary from Wikipedia.');
    });
    const summaryCall = fetchMock.mock.calls
      .map((call) => String(call[0]))
      .find((url) =>
        url.startsWith('https://en.wikipedia.org/api/rest_v1/page/summary/'),
      );
    expect(summaryCall).toBeDefined();
  });
});

describe('time sync', () => {
  it('setYear re-selects the change in effect at that year', async () => {
    const { controller, body } = await openPanel();
    controller.setYear(160);
    await vi.waitFor(() => {
      expect(body.textContent).toContain('Border moved after a treaty');
    });
  });
});

/**
 * WO Korea-1500 — the regional-history section. The payload is injected per
 * test (never in the shared fixture map) so the pre-pilot panel behaviour
 * stays covered by the tests above.
 */
const pilotPayloadFixture = () => ({
  schemaVersion: 1,
  region: {
    pilot: 'korea-1500',
    entityId: ENTITY_ID,
    clickedFeatureName: 'Test Polity',
    polityLabel: 'Test Polity',
    wikidataId: 'Q42',
    sourceBoundaryYear: 1500,
    geometrySha256: 'a'.repeat(64),
    bounds: { minLon: 124.69, minLat: 34.26, maxLon: 129.64, maxLat: 41.65 },
    windows: [
      { label: '1500', from: 1500, toExclusive: 1501 },
      { label: '1500–1599', from: 1500, toExclusive: 1600 },
    ],
    notes: 'fixture',
  },
  records: [
    {
      recordId: 'kv:fix:armoury-established-1500',
      caseId: 'kv:fix:armoury-established-1500',
      label: 'Armoury established',
      labelEn: 'Office founded in 1500',
      type: 'OFFICE_FOUNDED',
      agent: 'court',
      kind: 'OCCURRENCE',
      startYear: 1500,
      endYear: null,
      precision: 'YEAR',
      endPrecision: null,
      sourcePeriodText: '1500년',
      placeName: null,
      spatialRelation: 'POLITY_LEVEL',
      evidenceIds: ['src:fixture'],
      discovery: 'FIXED_SAMPLE_REGRESSION',
      discoveryAll: ['FIXED_SAMPLE_REGRESSION'],
      producer: 'fixture',
      reviewStatus: 'ADOPTED',
      published: true,
      mergedFrom: [],
      clusterKey: 'fixture',
      notes: '',
    },
    {
      recordId: 'kv:fix:reign-1494-1506',
      caseId: 'kv:fix:reign-1494-1506',
      label: 'Reign of the king',
      labelEn: null,
      type: 'REIGN',
      agent: 'king',
      kind: 'ONGOING_STATE',
      startYear: 1494,
      endYear: 1506,
      precision: 'RANGE',
      endPrecision: 'RANGE',
      sourcePeriodText: '재위: 1494~1506',
      placeName: 'Capital',
      spatialRelation: 'POLITY_LEVEL',
      evidenceIds: ['src:fixture'],
      discovery: 'FIXED_SAMPLE_REGRESSION',
      discoveryAll: ['FIXED_SAMPLE_REGRESSION'],
      producer: 'fixture',
      reviewStatus: 'ADOPTED',
      published: true,
      mergedFrom: [],
      clusterKey: 'fixture',
      notes: '',
    },
  ],
  sources: [
    {
      sourceId: 'src:fixture',
      url: 'https://encykorea.aks.ac.kr/Article/E0025215',
      docTitle: 'encyclopedia entry',
      publisher: 'Academy of Korean Studies',
      lang: 'ko',
      revisionId: null,
      retrievedAt: '2026-12-11T00:00:00.000Z',
      pinnedPath: 'data/research/pilot-korea-1500/sources/encykorea/E0025215.txt',
      notes: '',
    },
  ],
  narratives: [
    {
      narrativeId: 'fixture:1500',
      window: '1500',
      headline: 'Fixture headline for 1500',
      sentences: [
        {
          text: 'Fixture sentence about the year.',
          claimIds: ['kv:fix:armoury-established-1500'],
          evidenceIds: ['src:fixture'],
        },
      ],
      dataNote: 'Fixture data note.',
      coverageNote: 'Fixture coverage note, long enough to be a sentence.',
      producedBy: 'fixture',
      verified: true,
    },
    {
      narrativeId: 'fixture:1500-1599',
      window: '1500–1599',
      headline: 'Fixture headline for the century',
      sentences: [
        {
          text: 'Fixture sentence about the century.',
          claimIds: ['kv:fix:reign-1494-1506'],
          evidenceIds: ['src:fixture'],
        },
      ],
      dataNote: 'Fixture century data note.',
      coverageNote: 'Fixture century coverage note, long enough.',
      producedBy: 'fixture',
      verified: true,
    },
  ],
});

const withPilot = (payload: unknown): void => {
  fixtures['/data/research/pilot-korea-1500/payload.json'] = payload;
};

const buttonWithText = (body: FakeElement, text: string): FakeElement =>
  body.queryAll((node) => node.tagName === 'BUTTON' && node.textContent === text)[0]!;

describe('regional history section', () => {
  it('is absent for a region without payload rows', async () => {
    const { body } = await openPanel();
    expect(sectionsIn(body)).toEqual(['narrative', 'data', 'sources']);
  });

  it('adds a fourth section for a covered region and lists both windows', async () => {
    withPilot(pilotPayloadFixture());
    const { body } = await openPanel();
    expect(sectionsIn(body)).toEqual([
      'narrative',
      'regional',
      'data',
      'sources',
    ]);
    const nav = body.queryAll((node) => node.className === 'kp-nav')[0]!;
    expect(nav.children.map((node) => node.textContent)).toEqual([
      'Narrative',
      'Regional history',
      'Data',
      'Sources',
    ]);
    expect(body.textContent).toContain('Fixture headline for 1500');
    expect(body.textContent).toContain('Polity: Test Polity (Q42)');
    expect(body.textContent).toContain('Armoury established');
    expect(body.textContent).toContain('Happened');
  });

  it('switches the account when the other window is chosen', async () => {
    withPilot(pilotPayloadFixture());
    const { body } = await openPanel();
    buttonWithText(body, '1500–1599').dispatch('click');
    expect(body.textContent).toContain('Fixture headline for the century');
    expect(body.textContent).toContain('In force');
    expect(body.textContent).not.toContain('Fixture headline for 1500');
  });

  it('opens an external source in the internal viewer, without navigating', async () => {
    withPilot(pilotPayloadFixture());
    const { panel, body } = await openPanel();
    const sourceButton = body
      .queryAll((node) => node.tagName === 'BUTTON' && node.className === 'kp-source-btn')
      .find((node) => node.textContent === 'encyclopedia entry')!;
    sourceButton.dispatch('click');
    const overlay = panel.children.find(
      (node) => node.className === 'source-viewer-overlay',
    );
    expect(overlay).toBeDefined();
    await vi.waitFor(() => {
      expect(overlay!.textContent).toContain('Pinned snapshot');
    });
    expect(overlay!.textContent).toContain('Open original source');
    expect(
      overlay!.queryAll((node) => node.tagName === 'A').length,
    ).toBeGreaterThan(0);
  });

  it('stays hidden when the payload belongs to a different region', async () => {
    const payload = pilotPayloadFixture();
    payload.region.entityId = 'ha:polity:somewhere-else';
    withPilot(payload);
    const { body } = await openPanel();
    expect(sectionsIn(body)).toEqual(['narrative', 'data', 'sources']);
  });
});
