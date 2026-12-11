/**
 * WO-UI2 — narrative/data semantic safety for the continuous Knowledge
 * Panel. Pure-function level: the panel must render bundle text word-for-
 * word, must never invent causes, must keep dataset boundaries free of
 * causal wording, and must show overlap as a measured field only.
 */
import { describe, expect, it } from 'vitest';
import type { NarrativeRecord, UiChangeRecord } from '../src/changeCause/types';
import { FORBIDDEN_PLACEHOLDERS } from './helpers/forbiddenPlaceholders';
import {
  buildNarrativeView,
  causeRows,
  driverRows,
  changeRows,
  datasetBoundaryLabel,
  measuredChangeSentence,
  selectChangeForYear,
  wikidataRequestFromEvidence,
  type DataRow,
} from '../src/ui/knowledgePanel';
import type { ChangeItemVM } from '../src/knowledge/adapters/uiIndexService';

const CAUSAL_WORDS = [
  'caused',
  'cause:',
  'led to',
  'resulted in',
  'triggered',
  'explains',
  'because',
  'due to',
  'collapse',
  'decline',
];

const hasCausalWording = (text: string): boolean =>
  CAUSAL_WORDS.some((word) => text.toLowerCase().includes(word));

const changeVm = (overrides: Partial<ChangeItemVM> = {}): ChangeItemVM => ({
  id: 'chg-1',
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

const record = (overrides: Partial<UiChangeRecord> = {}): UiChangeRecord => ({
  changeId: 'chg-1',
  entityId: 'ha:polity:test',
  entityName: 'Test Polity',
  fromTime: 100,
  toTime: 150,
  changeType: 'EXPANSION',
  changeTypeLabel: 'Expansion',
  areaBeforeKm2: 1000,
  areaAfterKm2: 1600,
  areaAddedKm2: 700,
  areaLostKm2: 100,
  netAreaChangeKm2: 600,
  netAreaChangePct: 60,
  centroidShiftKm: 12.5,
  overlapRatio: 0.42,
  changeStatus: 'CONFIRMED',
  confidence: 0.8,
  warnings: [],
  narrative: {
    narrativeId: 'n-1',
    narrativeMode: 'CAUSE_SUPPORTED',
    headline: 'Border moved after a treaty',
    summaryText: 'The bundle says the border moved after a treaty.',
    wordCount: 12,
    classification: 'HISTORICAL_TRANSITION',
    dataNote: 'Territorial figures derive from a comparison of the 100 CE and 150 CE spatial observations.',
    verificationStatus: 'VERIFIED',
    causeStatus: 'PROBABLE',
    researchStatus: 'SEARCHED_SOURCE_FOUND',
  },
  cause: {
    causeType: 'TREATY_CESSION',
    mechanism: 'BOUNDARY_SETTLEMENT',
    causalStatus: 'PROBABLE',
    confidence: 0.7,
    researchStatus: 'SEARCHED_SOURCE_FOUND',
    eventId: null,
    eventName: null,
    notesShort: null,
  },
  driver: null,
  sources: [],
  ...overrides,
});

const narrativeRecord = (
  overrides: Partial<NarrativeRecord> = {},
): NarrativeRecord => ({
  narrative_id: 'n-1',
  change_id: 'chg-1',
  narrative_mode: 'CHANGE_ONLY',
  headline: 'Test Polity: expansion 100 CE → 150 CE',
  summary_text:
    'Between 100 CE and 150 CE, Test Polity expanded. The atlas measures territory added and lost, and the map reflects this documented transition.',
  generated_from_record_ids: ['chg-1'],
  source_evidence_ids: [],
  cause_status: null,
  research_status: 'NOT_RESEARCHED',
  driver_status: null,
  classification: 'DATASET_BOUNDARY',
  data_note: '',
  verification_status: 'VERIFIED',
  word_count: 30,
  ...overrides,
});

describe('driver rows (WO-N1 §10/§13)', () => {
  it('renders an absent driver as explicitly checked-unknown, never a bare blank', () => {
    const rows = driverRows(record({ driver: null }));
    expect(rows.map((row) => row.value)).toEqual([
      'Unknown',
      'Unknown',
      'Driver checked at research time; no source-supported context found.',
    ]);
  });

  it('renders a source-supported driver from the record', () => {
    const rows = driverRows(
      record({
        driver: {
          driverId: 'driver:d1',
          driverType: 'STRATEGIC_SECURITY',
          driverSummary: 'frontier defense',
          driverStatus: 'SUPPORTED',
          confidence: 0.6,
        },
      }),
    );
    expect(rows.map((row) => row.value)).toEqual([
      'Strategic / security',
      'Source-supported',
      'frontier defense',
      '0.60',
    ]);
  });
});

describe('narrative section (word-for-word from narrative records)', () => {
  it('passes record headline and summary through untouched', () => {
    const view = buildNarrativeView(
      narrativeRecord(),
      record(),
      changeVm(),
    );
    expect(view.headline).toBe('Test Polity: expansion 100 CE → 150 CE');
    expect(view.summary).toBe(narrativeRecord().summary_text);
  });

  it('renders a researched cause as type · status from the label maps', () => {
    const view = buildNarrativeView(narrativeRecord(), record(), changeVm());
    expect(view.causeLine).toBe('Cause: Treaty cession · Probable');
  });

  it('renders an UNKNOWN cause explicitly, never blank or invented', () => {
    const view = buildNarrativeView(
      narrativeRecord(),
      record({ cause: { ...record().cause!, causeType: 'UNKNOWN', causalStatus: 'UNKNOWN' } }),
      changeVm(),
    );
    expect(view.causeLine).toBe(
      'Cause: Unknown — no reliable direct cause found yet.',
    );
  });

  it('renders nothing as a cause when the record has no cause object', () => {
    const view = buildNarrativeView(
      narrativeRecord(),
      record({ cause: null }),
      changeVm(),
    );
    expect(view.causeLine).toBeNull();
    expect(view.headline).not.toBeNull();
  });

  it('suppresses any cause data on APPEARANCE (dataset boundary)', () => {
    const view = buildNarrativeView(
      narrativeRecord(),
      record({ changeType: 'APPEARANCE' }),
      changeVm({ changeType: 'APPEARANCE', changeTypeLabel: 'Appearance' }),
    );
    expect(view.causeLine).toBe('Dataset boundary (appearance)');
    expect(view.causeLine).not.toContain('Cause');
  });

  it('suppresses any cause data on OBSERVATION_END (dataset boundary)', () => {
    const view = buildNarrativeView(
      narrativeRecord(),
      record({ changeType: 'OBSERVATION_END' }),
      changeVm({
        changeType: 'OBSERVATION_END',
        changeTypeLabel: 'End of observation',
      }),
    );
    expect(view.causeLine).toBe('Dataset boundary (observation end)');
  });

  it('never emits a placeholder: missing narrative record falls back to the measured sentence', () => {
    const view = buildNarrativeView(null, null, changeVm());
    expect(view.headline).toBeNull();
    expect(view.summary).toBe(measuredChangeSentence(changeVm()));
    expect(view.summary).toContain('Measured change');
    for (const forbidden of FORBIDDEN_PLACEHOLDERS) {
      expect(view.summary).not.toContain(forbidden);
    }
    expect(hasCausalWording(view.summary ?? '')).toBe(false);
  });

  it('shows the researched-unknown cause line only after a search', () => {
    const view = buildNarrativeView(
      narrativeRecord({ research_status: 'SEARCHED_NO_RELIABLE_CAUSE_FOUND' }),
      record({ cause: null }),
      changeVm(),
    );
    expect(view.causeLine).toBe(
      'Cause: Unknown — no reliable direct cause found yet.',
    );
    const unresearched = buildNarrativeView(
      narrativeRecord({ research_status: 'NOT_RESEARCHED' }),
      record({ cause: null }),
      changeVm(),
    );
    expect(unresearched.causeLine).toBeNull();
  });

  it('boundary + missing record still shows only the boundary label', () => {
    const view = buildNarrativeView(
      null,
      null,
      changeVm({ changeType: 'APPEARANCE', changeTypeLabel: 'Appearance' }),
    );
    expect(view.causeLine).toBe('Dataset boundary (appearance)');
    expect(hasCausalWording(view.summary ?? '')).toBe(false);
  });
});

describe('data section rows', () => {
  it('exposes overlap as a measured field, never labeled cause', () => {
    const rows: DataRow[] = changeRows(record(), changeVm());
    const overlap = rows.find((row) => row.label === 'Overlap ratio');
    expect(overlap).toBeDefined();
    expect(overlap!.value).toBe('0.42');
    expect(overlap!.label.toLowerCase()).not.toContain('cause');
  });

  it('falls back to the ui-index VM when no bundle record exists', () => {
    const rows = changeRows(null, changeVm());
    expect(rows.find((row) => row.label === 'Area added')!.value).toBe(
      '700.0 km²',
    );
    expect(rows.find((row) => row.label === 'Centroid shift')!.value).toBe('—');
    expect(rows.find((row) => row.label === 'Overlap ratio')!.value).toBe('—');
  });

  it('renders cause rows from the record; absent cause → explicit UNKNOWN rows (WO-C1-HF1 §8)', () => {
    expect(causeRows(record(), changeVm()).map((row) => row.label)).toEqual([
      'Type',
      'Event',
      'Mechanism',
      'Status',
      'Confidence',
      'Research status',
      'Notes',
    ]);
    const unresearched = causeRows(null, changeVm());
    expect(unresearched.map((row) => row.value)).toEqual([
      'Unknown',
      'Unknown',
      'Not researched',
    ]);
  });

  it('boundary changes never surface bundle cause rows', () => {
    const rows = causeRows(
      record(),
      changeVm({ changeType: 'OBSERVATION_END' }),
    );
    expect(rows).toEqual([
      {
        label: 'Type',
        value: 'Dataset boundary (observation end)',
      },
    ]);
  });
});

describe('boundary label helper', () => {
  it('labels only the two dataset boundaries', () => {
    expect(datasetBoundaryLabel('APPEARANCE')).toBe(
      'Dataset boundary (appearance)',
    );
    expect(datasetBoundaryLabel('OBSERVATION_END')).toBe(
      'Dataset boundary (observation end)',
    );
    expect(datasetBoundaryLabel('DISSOLUTION')).toBeNull();
    expect(datasetBoundaryLabel('EXPANSION')).toBeNull();
  });
});

describe('change selection', () => {
  const changes = [
    changeVm({ id: 'a', fromTime: 100, toTime: 150 }),
    changeVm({ id: 'b', fromTime: 150, toTime: 200 }),
    changeVm({ id: 'c', fromTime: 200, toTime: 300 }),
  ];

  it('defaults to the first change without a year', () => {
    expect(selectChangeForYear(changes, null)!.id).toBe('a');
    expect(selectChangeForYear([], null)).toBeNull();
  });

  it('picks the last change starting at or before the year', () => {
    expect(selectChangeForYear(changes, 175)!.id).toBe('b');
    expect(selectChangeForYear(changes, 500)!.id).toBe('c');
    expect(selectChangeForYear(changes, 50)!.id).toBe('a');
  });
});

describe('wikidata evidence viewer requests', () => {
  it('prefers the structured source id, else a QID-shaped title', () => {
    expect(wikidataRequestFromEvidence('Q90', 'Some title')).toEqual({
      kind: 'wikidata',
      qid: 'Q90',
    });
    expect(wikidataRequestFromEvidence(null, 'Q90')).toEqual({
      kind: 'wikidata',
      qid: 'Q90',
    });
  });

  it('returns null when no QID is available (no invented viewer target)', () => {
    expect(wikidataRequestFromEvidence(null, 'Some title')).toBeNull();
    expect(wikidataRequestFromEvidence(null, '')).toBeNull();
  });
});
