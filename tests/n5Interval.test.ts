import { describe, expect, it } from 'vitest';
import { resolveContextForYear, type EntityTimeIndex } from '../src/changeCause/entityTime';

/**
 * WO-N5 §2.1 regression fixture — half-open interval ownership.
 * Interior observation years belong to the segment STARTING there; only the
 * final context is closed at `to`; out-of-span years resolve to null (no
 * nearest-period substitution).
 */
const INDEX: EntityTimeIndex = {
  version: 1,
  entity_id: 'ha:polity:test',
  entity_name: 'Test Polity',
  contexts: [
    { context_id: 'ctx:test:1000-1500', from: 1000, to: 1500, classification: 'HISTORICAL_TRANSITION', headline: null, narrative_text: null, data_note: null, verification_passed: false, completion_status: 'PRELIMINARY_UNVERIFIED' },
    { context_id: 'ctx:test:1500-1700', from: 1500, to: 1700, classification: 'HISTORICAL_TRANSITION', headline: null, narrative_text: null, data_note: null, verification_passed: false, completion_status: 'PRELIMINARY_UNVERIFIED' },
    { context_id: 'ctx:test:1700-1800', from: 1700, to: 1800, classification: 'HISTORICAL_TRANSITION', headline: null, narrative_text: null, data_note: null, verification_passed: false, completion_status: 'PRELIMINARY_UNVERIFIED' },
  ],
};

describe('WO-N5 §2.1 interval semantics (runtime resolver)', () => {
  it('an interior boundary year belongs to the segment starting there', () => {
    expect(resolveContextForYear(INDEX, 1500)?.context_id).toBe('ctx:test:1500-1700');
    expect(resolveContextForYear(INDEX, 1700)?.context_id).toBe('ctx:test:1700-1800');
  });

  it('the final context is closed at its end year', () => {
    expect(resolveContextForYear(INDEX, 1800)?.context_id).toBe('ctx:test:1700-1800');
  });

  it('every covered year resolves to exactly one context', () => {
    for (let year = 1000; year <= 1800; year++) {
      expect(resolveContextForYear(INDEX, year)).not.toBeNull();
    }
  });

  it('a year outside the recorded span resolves to null, not a nearest period', () => {
    expect(resolveContextForYear(INDEX, 999)).toBeNull();
    expect(resolveContextForYear(INDEX, 1801)).toBeNull();
  });

  it('a year strictly inside a segment stays in that segment', () => {
    expect(resolveContextForYear(INDEX, 1750)?.context_id).toBe('ctx:test:1700-1800');
    expect(resolveContextForYear(INDEX, 1499)?.context_id).toBe('ctx:test:1000-1500');
  });
});
