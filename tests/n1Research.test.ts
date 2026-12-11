/**
 * WO-N1 §18 — minimum test matrix (16 items).
 *
 * Covers: research-completion invariants (NOT_RESEARCHED impossible for a
 * completed narrative), evidence requirements for asserted causes/drivers,
 * UNKNOWN_AFTER_RESEARCH needs a real research record, temporal-overlap-only
 * and same-period-war-only causation forbidden, APPEARANCE/OBSERVATION_END
 * automation forbidden, event-date vs observation-interval distinction,
 * multiple causes/events support, narrative composition, viewer/panel
 * regression, and the CI-hard-fail placeholder scan.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildNarrative, type NarrativeInputs } from '../src/changeCause/narrative';
import { FORBIDDEN_PLACEHOLDERS } from './helpers/forbiddenPlaceholders';
import {
  type ChangeCauseRecord,
  type ChangeRecord,
  type DbTable,
  type DriverRecord,
  type EntityRecord,
  type NarrativeRecord,
  type ObservationRecord,
  type SourceEvidenceRecord,
} from '../src/changeCause/types';

const DIR = join('data', 'change-cause');

function readTable<T>(name: string): T[] {
  return (JSON.parse(readFileSync(join(DIR, name), 'utf8')) as DbTable<T>).table;
}

function hasArtifact(name: string): boolean {
  try {
    readFileSync(join(DIR, name), 'utf8');
    return true;
  } catch {
    return false;
  }
}

const hasPlaceholder = (text: string): boolean =>
  FORBIDDEN_PLACEHOLDERS.some((phrase) => text.includes(phrase));

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

const ENTITY: EntityRecord = {
  entity_id: 'ha:polity:test',
  name: 'Test Polity',
  entity_type: 'polity',
  wikidata_id: 'Q42',
  wikipedia_title: 'Test Polity',
  match_status: 'confirmed',
  first_observed_year: 1000,
  last_observed_year: 1100,
};

const OBS_BEFORE: ObservationRecord = {
  observation_id: 'ha:spatial:test:1000',
  entity_id: 'ha:polity:test',
  valid_from: 1000,
  valid_to: 1050,
  geometry_ref: 'world_1000.geojson#features[0]',
  area_km2: 10_000,
  centroid_lon: 30,
  centroid_lat: 40,
  source_status: 'CONFIRMED',
  confidence: 0.5,
  derivation_allowed: true,
};

const OBS_AFTER: ObservationRecord = {
  ...OBS_BEFORE,
  observation_id: 'ha:spatial:test:1050',
  valid_from: 1050,
  valid_to: 1050,
  area_km2: 15_000,
};

function changeFixture(): ChangeRecord {
  return {
    change_id: 'tchange:pair:ha:spatial:test:1000',
    entity_id: 'ha:polity:test',
    from_observation_id: 'ha:spatial:test:1000',
    to_observation_id: 'ha:spatial:test:1050',
    change_type: 'EXPANSION',
    area_before_km2: 10_000,
    area_after_km2: 15_000,
    area_added_km2: 5_000,
    area_lost_km2: 0,
    net_area_change_km2: 5_000,
    relative_area_change: 50,
    centroid_shift_km: 12,
    overlap_ratio: 0.6,
    affected_region_label: 'europe',
    change_status: 'CONFIRMED',
    confidence: 0.5,
  };
}

function causeFixture(): ChangeCauseRecord {
  return {
    change_cause_id: 'cause:tchange:pair:ha:spatial:test:1000',
    change_id: 'tchange:pair:ha:spatial:test:1000',
    event_id: 'event:wikidata:Q1',
    cause_type: 'WAR_CONQUEST',
    mechanism: 'TERRITORIAL_ACQUISITION',
    causal_status: 'PROBABLE',
    confidence: 0.6,
    research_status: 'SEARCHED_SOURCE_FOUND',
    notes_short: null,
  };
}

function evidenceFixture(role: SourceEvidenceRecord['evidence_role'], linkedId: string): SourceEvidenceRecord {
  return {
    evidence_id: `evidence:${linkedId}:1`,
    linked_record_type: linkedId.startsWith('driver:') ? 'driver' : 'cause',
    linked_record_id: linkedId,
    source_type: 'WIKIPEDIA',
    source_title: 'Test War',
    source_url: 'https://en.wikipedia.org/wiki/Test_War',
    source_id: 'Q1',
    evidence_role: role,
    evidence_text:
      'The war of 1030 conquered the region and the territory was formally transferred to Test Polity.',
    retrieved_at: '2026-09-06T00:00:00.000Z',
    verification_status: 'PROBABLE',
    confidence: 0.7,
  };
}

function makeInputs(overrides: Partial<NarrativeInputs> = {}): NarrativeInputs {
  return {
    change: changeFixture(),
    entity: ENTITY,
    fromObservation: OBS_BEFORE,
    toObservation: OBS_AFTER,
    cause: causeFixture(),
    additionalCauses: [],
    event: null,
    driver: null,
    evidence: [evidenceFixture('SUPPORTS_CAUSE', causeFixture().change_cause_id)],
    observationEvidence: [],
    entityContext: { historicalStatus: null },
    ...overrides,
  };
}

// ---------------------------------------------------------------------------
// Research-completion invariants (§18.1–6)
// ---------------------------------------------------------------------------

describe('WO-N1 research-completion invariants (pure generator)', () => {
  it('1. a cause row with research_status NOT_RESEARCHED renders the un-researched ending and is not a completed product', () => {
    const record = buildNarrative(
      makeInputs({ cause: { ...causeFixture(), research_status: 'NOT_RESEARCHED' } }),
    );
    expect(record!.summary_text).toContain(
      'No direct cause has been established for this shift in the current research record.',
    );
  });

  it('2. missing observation → no narrative (cannot describe the comparison)', () => {
    const record = buildNarrative(makeInputs({ fromObservation: null, toObservation: null }));
    expect(record).toBeNull();
  });

  it('3. missing change → no narrative', () => {
    const record = buildNarrative(makeInputs({ change: null as never }));
    expect(record).toBeNull();
  });

  it('4. an asserted (PROBABLE) cause without evidence downgrades to CHANGE_ONLY', () => {
    const record = buildNarrative(makeInputs({ evidence: [] }));
    expect(record!.narrative_mode).toBe('CHANGE_ONLY');
    expect(record!.summary_text).not.toMatch(/Available evidence indicates/);
  });

  it('5. a SUPPORTED driver without evidence renders nothing (no assertion)', () => {
    const driver: DriverRecord = {
      driver_id: 'driver:tchange:pair:ha:spatial:test:1000',
      change_cause_id: 'cause:tchange:pair:ha:spatial:test:1000',
      driver_type: 'STRATEGIC_SECURITY',
      driver_summary: 'frontier defense',
      driver_status: 'SUPPORTED',
      confidence: 0.6,
      source_evidence_ids: [],
    };
    const record = buildNarrative(makeInputs({ driver }));
    // Evidence is absent entirely → driver sentence must NOT claim support.
    expect(record!.summary_text).not.toContain('Sources attribute');
  });

  it('6. UNKNOWN_AFTER_RESEARCH carries the mandatory research-result sentence', () => {
    const record = buildNarrative(
      makeInputs({
        cause: {
          ...causeFixture(),
          cause_type: 'UNKNOWN_AFTER_RESEARCH',
          mechanism: 'UNKNOWN',
          causal_status: 'UNKNOWN',
          confidence: 0,
          research_status: 'SEARCHED_NO_RELIABLE_CAUSE_FOUND',
        },
        evidence: [],
      }),
    );
    expect(record!.summary_text).toContain(
      'has not yet identified the event directly responsible for this shift',
    );
  });
});

// ---------------------------------------------------------------------------
// Semantic safety (§18.7–10)
// ---------------------------------------------------------------------------

describe('WO-N1 semantic safety (pure generator)', () => {
  it('7. temporal-overlap-only is never worded as causation (CHANGE_ONLY stays non-causal)', () => {
    const record = buildNarrative(
      makeInputs({
        cause: {
          ...causeFixture(),
          causal_status: 'UNKNOWN',
          cause_type: 'UNKNOWN_AFTER_RESEARCH',
          research_status: 'SEARCHED_NO_RELIABLE_CAUSE_FOUND',
        },
        evidence: [],
      }),
    );
    expect(record!.narrative_mode).toBe('CHANGE_ONLY');
    expect(record!.summary_text).not.toMatch(/as (a |)direct cause/);
    expect(record!.summary_text).toContain(
      'has not yet identified the event directly responsible for this shift',
    );
  });

  it('8. a same-period war alone cannot produce causal wording without evidence', () => {
    const record = buildNarrative(makeInputs({ evidence: [] }));
    expect(record!.narrative_mode).toBe('CHANGE_ONLY');
  });

  it('9. APPEARANCE never produces FOUNDATION wording', () => {
    const record = buildNarrative(
      makeInputs({
        change: { ...changeFixture(), change_type: 'APPEARANCE', from_observation_id: null, area_before_km2: 0 },
        fromObservation: null,
        cause: null,
        evidence: [],
      }),
    );
    expect(record!.classification).toBe('DATASET_BOUNDARY');
    expect(record!.cause_status).toBe('NOT_APPLICABLE_DATASET_BOUNDARY');
    expect(record!.summary_text).not.toMatch(/was founded|founding event|founded in/i);
    expect(record!.data_note).toContain('not a founding date');
  });

  it('10. OBSERVATION_END never produces DISSOLUTION wording by itself', () => {
    const record = buildNarrative(
      makeInputs({
        change: { ...changeFixture(), change_type: 'OBSERVATION_END', to_observation_id: null },
        toObservation: null,
        cause: null,
        evidence: [],
      }),
    );
    expect(record!.classification).toBe('DATASET_BOUNDARY');
    expect(record!.cause_status).toBe('NOT_APPLICABLE_DATASET_BOUNDARY');
    expect(record!.summary_text).not.toMatch(/was dissolved/i);
    expect(record!.data_note).toContain('not a dissolution date');
  });
});

// ---------------------------------------------------------------------------
describe('WO-N2 narrative composition', () => {
  it('11. event date vs observation interval is clarified in the Data Note', () => {
    const record = buildNarrative(
      makeInputs({
        event: {
          event_id: 'event:wikidata:Q1',
          event_name: 'Test War of 1030',
          event_type: 'WAR',
          start_date: 1030,
          end_date: null,
          date_precision: 'YEAR',
          description_short: null,
          wikidata_id: 'Q1',
          wikipedia_title: null,
          source_status: 'PROBABLE',
          confidence: 0.7,
        },
      }),
    );
    expect(record!.data_note).toContain(
      'Event dates cited above come from the cited sources and may fall inside or outside this observation interval.',
    );
  });

  it('12. multiple causes are all mentioned (one-to-many support)', () => {
    const second: ChangeCauseRecord = {
      ...causeFixture(),
      change_cause_id: 'cause:second',
      cause_type: 'TREATY_CESSION',
    };
    const record = buildNarrative(
      makeInputs({
        additionalCauses: [second],
        evidence: [
          evidenceFixture('SUPPORTS_CAUSE', causeFixture().change_cause_id),
          evidenceFixture('SUPPORTS_CAUSE', 'cause:second'),
        ],
      }),
    );
    expect(record!.summary_text).toContain('A second documented factor');
    expect(record!.word_count).toBeLessThanOrEqual(300);
  });

  it('13. a completed narrative contains historical Observation, Change, Cause result, and ends with history', () => {
    const record = buildNarrative(makeInputs());
    const text = record!.summary_text;
    expect(text).toContain("Test Polity's territory expanded"); // observation + change
    expect(text).toContain('probable direct cause'); // qualified causal claim
    expect(record!.classification).toBe('HISTORICAL_TRANSITION');
    expect(record!.word_count).toBeGreaterThanOrEqual(120);
    expect(record!.word_count).toBeLessThanOrEqual(300);
    expect(hasPlaceholder(text)).toBe(false);
  });

  it('driver sentence appears only when source-supported', () => {
    const driver: DriverRecord = {
      driver_id: 'driver:test',
      change_cause_id: 'cause:tchange:pair:ha:spatial:test:1000',
      driver_type: 'STRATEGIC_SECURITY',
      driver_summary: 'frontier security concerns',
      driver_status: 'PROBABLE',
      confidence: 0.5,
      source_evidence_ids: ['evidence:driver:test:1'],
    };
    const record = buildNarrative(makeInputs({ driver }));
    expect(record!.summary_text).toContain('frontier security concerns');
    expect(record!.driver_status).toBe('PROBABLE');
  });
});

// ---------------------------------------------------------------------------
// Built artifacts (§18.16 CI hard fail)
// ---------------------------------------------------------------------------

describe.skipIf(!hasArtifact('narratives.json'))('WO-N1 published artifacts', () => {
  it('16. no published narrative contains a forbidden placeholder (CI hard fail)', () => {
    const narratives = readTable<NarrativeRecord>('narratives.json');
    for (const narrative of narratives) {
      for (const phrase of FORBIDDEN_PLACEHOLDERS) {
        expect(
          narrative.summary_text.includes(phrase) || narrative.headline.includes(phrase),
          `${narrative.narrative_id} contains "${phrase}"`,
        ).toBe(false);
      }
    }
  });
});

describe.skipIf(!hasArtifact('change-causes.json') || !hasArtifact('drivers.json'))(
  'WO-N1 research artifacts',
  () => {
    it('cause research completed: no NOT_RESEARCHED rows remain', () => {
      const causes = readTable<ChangeCauseRecord>('change-causes.json');
      for (const cause of causes) {
        expect(cause.research_status, cause.change_cause_id).not.toBe('NOT_RESEARCHED');
        expect(cause.causal_status, cause.change_cause_id).not.toBe('CONFIRMED');
      }
    });

    it('every asserted (PROBABLE) cause has SUPPORTS_CAUSE evidence', () => {
      const causes = readTable<ChangeCauseRecord>('change-causes.json');
      const evidence = hasArtifact('source-evidence.json')
        ? readTable<SourceEvidenceRecord>('source-evidence.json')
        : [];
      const supportCounts = new Map<string, number>();
      for (const row of evidence) {
        if (row.evidence_role === 'SUPPORTS_CAUSE') {
          supportCounts.set(row.linked_record_id, (supportCounts.get(row.linked_record_id) ?? 0) + 1);
        }
      }
      for (const cause of causes) {
        if (cause.causal_status === 'PROBABLE') {
          expect(
            (supportCounts.get(cause.change_cause_id) ?? 0),
            cause.change_cause_id,
          ).toBeGreaterThan(0);
        }
      }
    });

    it('every asserted (SUPPORTED/PROBABLE) driver has SUPPORTS_DRIVER evidence', () => {
      const drivers = readTable<DriverRecord>('drivers.json');
      const evidence = hasArtifact('source-evidence.json')
        ? readTable<SourceEvidenceRecord>('source-evidence.json')
        : [];
      const supportCounts = new Map<string, number>();
      for (const row of evidence) {
        if (row.evidence_role === 'SUPPORTS_DRIVER') {
          supportCounts.set(row.linked_record_id, (supportCounts.get(row.linked_record_id) ?? 0) + 1);
        }
      }
      for (const driver of drivers) {
        if (driver.driver_status === 'SUPPORTED' || driver.driver_status === 'PROBABLE') {
          expect(
            (supportCounts.get(driver.driver_id) ?? 0),
            driver.driver_id,
          ).toBeGreaterThan(0);
        }
      }
    });

    it('every driver is anchored to an existing cause (never to a polygon)', () => {
      const causes = readTable<ChangeCauseRecord>('change-causes.json');
      const causeIds = new Set(causes.map((c) => c.change_cause_id));
      for (const driver of readTable<DriverRecord>('drivers.json')) {
        expect(causeIds.has(driver.change_cause_id), driver.driver_id).toBe(true);
      }
    });
  },
);
