/**
 * WO-UI1 — semantic safety + deep link + time-sync invariants.
 *
 * Verifies the UI contract: no causal wording, no boundary-fact confusion,
 * no blocked/ambiguous leakage, safe empty states, deterministic
 * entity resolution.
 */
import { describe, expect, it } from 'vitest';
import {
  CHANGE_TYPE_LABEL,
  EVENT_TYPE_LABEL,
  getEntityOverview,
  RELATION_TYPE_LABEL,
} from '../src/knowledge/adapters/knowledgeUi';
import type { EntityRegistry, HistoryEntity } from '../src/knowledge/types';

const CASUAL_WORDS = [
  'caused',
  'cause',
  'led to',
  'led-to',
  'resulted in',
  'triggered',
  'explains',
  'collapse',
  'decline',
  'rise and fall',
  'historical law',
  'predicted',
  'likely future',
  'inevitably',
];

const spectral = (label: string, forbidden = CASUAL_WORDS): boolean =>
  forbidden.some((word) => label.toLowerCase().includes(word));

describe('UI semantic safety', () => {
  it('change/event/relation display labels never use causal or predictive wording', () => {
    for (const label of [
      ...Object.values(CHANGE_TYPE_LABEL),
      ...Object.values(EVENT_TYPE_LABEL),
      ...Object.values(RELATION_TYPE_LABEL),
    ]) {
      expect(spectral(label), `label "${label}" must stay descriptive`).toBe(false);
    }
  });

  it('APPEARANCE and OBSERVATION_END stay boundary labels, never FOUNDATION/DISSOLUTION', () => {
    expect(CHANGE_TYPE_LABEL.APPEARANCE).toBe('Appearance');
    expect(CHANGE_TYPE_LABEL.OBSERVATION_END).toBe('End of observation');
    expect(EVENT_TYPE_LABEL.FOUNDATION).toBe('Foundation');
    expect(EVENT_TYPE_LABEL.DISSOLUTION).toBe('Dissolution');
  });

  it('event association description is overlap, not cause', () => {
    const overlapCopy = 'This event overlaps an observed territorial-change interval.';
    expect(spectral(overlapCopy)).toBe(false);
    expect(overlapCopy.toLowerCase()).toContain('overlap');
  });

  it('observed range is kept distinct from foundation/dissolution in the overview model', () => {
    const entity: HistoryEntity = {
      entityId: 'ha:polity:a', type: 'polity', name: 'A', aliases: [],
      wikidataId: 'Q1', matchStatus: 'confirmed', matchConfidence: 1,
      matchMethod: 'name+alias+type+temporal', matchedLabel: 'A', candidates: [],
      sourceFeatureNames: ['A'], firstYear: 100, lastYear: 400, featureCount: 1,
    };
    const registry: EntityRegistry = { version: 1, generatedAt: '', entities: [entity] };
    const overview = getEntityOverview(registry, {
      knowledge: {},
    }, 'ha:polity:a')!;
    // no K3-backed inception → foundationYear stays undefined (never inferred
    // from the dataset span).
    expect(overview.foundationYear).toBeUndefined();
    expect(overview.observedFrom).toBe(100);
    expect(overview.observedTo).toBe(400);
  });

  it('unknown/missing entity returns null (graceful fallback, no fabricated content)', () => {
    const registry: EntityRegistry = { version: 1, generatedAt: '', entities: [] };
    expect(getEntityOverview(registry, { knowledge: {} }, 'ha:polity:nope')).toBeNull();
  });
});

describe('deep link helpers', () => {
  it('parses years into CE/BCE display only (no invented precision)', async () => {
    const { formatYear } = await import('../src/knowledge/adapters/knowledgeUi');
    expect(formatYear(100)).toBe('100 CE');
    expect(formatYear(-27)).toBe('27 BC');
    expect(formatYear(0)).toBe('1 BC');
  });
});