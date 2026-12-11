/**
 * WO-UI1 — Knowledge UI adapter + deep-link + time sync tests.
 */
import { describe, expect, it } from 'vitest';
import {
  formatYear,
  getEntityOverview,
  getEntityTimeline,
  getHistoricalEvents,
  getPatterns,
  getRelationships,
  getTerritoryChanges,
  resolveFeatureToEntity,
  type UiIndex,
} from '../src/knowledge/adapters/knowledgeUi';
import type { EntityRegistry, HistoryEntity } from '../src/knowledge/types';

const entity: HistoryEntity = {
  entityId: 'ha:polity:roman_empire',
  type: 'polity',
  name: 'Roman Empire',
  aliases: [],
  wikidataId: 'Q2277',
  matchStatus: 'confirmed',
  matchConfidence: 1,
  matchMethod: 'name+alias+type+temporal',
  matchedLabel: 'Roman Empire',
  candidates: [],
  sourceFeatureNames: ['Roman Empire'],
  firstYear: -1,
  lastYear: 200,
  featureCount: 3,
};

const registry: EntityRegistry = {
  version: 1,
  generatedAt: '2026-01-01T00:00:00.000Z',
  entities: [entity],
};

const knowledge = {
  version: 1,
  generatedAt: '',
  knowledge: {
    'ha:polity:roman_empire': {
      entityId: 'ha:polity:roman_empire',
      wikidataId: 'Q2277',
      label: 'Roman Empire',
      description: 'a historical state',
      inception: '-27 CE' as string,
      dissolution: '476 CE',
      capitals: [{ label: 'Rome', wikidataId: 'Q220' }],
      predecessors: [],
      successors: [],
      wikipedia: { language: 'en', title: 'Roman Empire', summary: 's', url: 'u', thumbnailUrl: null },
      provenance: { wikidataFetchedAt: null, wikipediaFetchedAt: null },
    } as never,
  },
};

const index: UiIndex = {
  changesByEntity: {
    'ha:polity:roman_empire': [
      {
        id: 'c1', fromTime: 100, toTime: 200, changeType: 'EXPANSION', changeTypeLabel: 'Expansion',
        areaBeforeKm2: 1000, areaAfterKm2: 1200, addedAreaKm2: 200, lostAreaKm2: 0,
        netAreaChangeKm2: 200, netAreaChangePct: 20, confidence: 0.8, warnings: [], sourceStatus: 'CONFIRMED', nonContiguous: false,
      },
    ],
  },
  eventsByEntity: {
    'ha:polity:roman_empire': [
      { id: 'e1', eventType: 'SUCCESSION', eventTypeLabel: 'Succession', label: 'Succession of X', year: 150, sourceStatus: 'VALIDATED', confidence: 0.9, associations: [] },
    ],
  },
  relationsByEntity: {
    'ha:polity:roman_empire': [
      { id: 'r1', relationType: 'SUCCESSOR_OF', relationTypeLabel: 'Successor', fromId: 'ha:polity:roman_empire', toId: 'ha:polity:byzantine_empire', direction: 'outgoing', confidence: 0.9, factType: 'asserted', navigateTo: 'ha:polity:byzantine_empire' },
    ],
  },
  patternsByEntity: {
    'ha:polity:roman_empire': [
      { id: 'p1', patternType: 'REPEATED_EXPANSION', startTime: 100, endTime: 300, sequence: ['EXPANSION', 'EXPANSION'], sequenceLength: 2, confidence: 0.7, derivedFrom: ['c1', 'c2'], summary: '2 consecutive observed expansion intervals' },
    ],
  },
  entityTimeline: {
    'ha:polity:roman_empire': [
      { id: 'c1', kind: 'change', year: 100, label: 'Expansion 100–200' },
      { id: 'e1', kind: 'event', year: 150, label: 'Succession' },
    ],
  },
};

describe('UI2 selectors', () => {
  it('resolves feature name to entity deterministically (no fuzzy runtime matching)', () => {
    const resolved = resolveFeatureToEntity(registry, 'roman EMPIRE');
    expect(resolved?.entityId).toBe('ha:polity:roman_empire');
  });

  it('builds an overview that keeps dataset range distinct from foundation/dissolution', () => {
    const overview = getEntityOverview(registry, knowledge, 'ha:polity:roman_empire')!;
    expect(overview.observedFrom).toBe(-1);
    expect(overview.observedTo).toBe(200);
    expect(overview.foundationYear).toBeDefined();
    expect(overview.dissolutionYear).toBe(476);
    expect(overview.capitals).toEqual(['Rome']);
    expect(overview.wikidataAvailable).toBe(true);
    expect(overview.wikipediaAvailable).toBe(true);
    expect(overview.sourceStatus).toBe('VALIDATED');
  });

  it('looks up changes, events, relations, patterns from indexes (no scan)', () => {
    expect(getTerritoryChanges(index, 'ha:polity:roman_empire')).toHaveLength(1);
    expect(getHistoricalEvents(index, 'ha:polity:roman_empire')).toHaveLength(1);
    expect(getRelationships(index, 'ha:polity:roman_empire')).toHaveLength(1);
    expect(getPatterns(index, 'ha:polity:roman_empire')).toHaveLength(1);
    expect(getEntityTimeline(index, 'ha:polity:roman_empire')).toHaveLength(2);
  });

  it('time-filtered change lookup respects the window', () => {
    const at150 = getTerritoryChanges(index, 'ha:polity:roman_empire', 150);
    expect(at150).toHaveLength(1);
    const at250 = getTerritoryChanges(index, 'ha:polity:roman_empire', 250);
    expect(at250).toHaveLength(0);
  });

  it('returns empty arrays for entities with no data (safe empty states)', () => {
    expect(getTerritoryChanges(index, 'ha:polity:missing')).toEqual([]);
    expect(getPatterns(index, 'ha:polity:missing')).toEqual([]);
    expect(getEntityOverview(registry, knowledge, 'ha:polity:missing')).toBeNull();
  });

  it('formats years in BCE/CE without inventing precision', () => {
    expect(formatYear(-27)).toBe('27 BC');
    expect(formatYear(100)).toBe('100 CE');
    expect(formatYear(0)).toBe('1 BC');
  });
});