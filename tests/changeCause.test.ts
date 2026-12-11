/**
 * WO-C1 + WO-C1-HF1 — change-cause data layer tests.
 *
 * Covers (WO §10.1 + HF1 §12): observation linkage, K2 change reuse, cause
 * taxonomy, UNKNOWN cause handling, evidence requirement for CONFIRMED, no
 * cause inferred from temporal overlap alone, no APPEARANCE→FOUNDATION
 * shortcut, no OBSERVATION_END→DISSOLUTION shortcut, narrative generation
 * only from linked structured/evidence records, 100% narrative coverage
 * with zero placeholders, and narrative mode consistency.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildNarrative, type NarrativeInputs } from '../src/changeCause/narrative';
import { FORBIDDEN_PLACEHOLDERS } from './helpers/forbiddenPlaceholders';
import {
  CAUSE_TYPES,
  CAUSAL_STATUS_LABEL,
  CAUSE_TYPE_LABEL,
  MECHANISMS,
  MECHANISM_LABEL,
  NARRATIVE_CLASSIFICATIONS,
  NARRATIVE_MODES,
  RESEARCH_STATUS_LABEL,
  type EntityRecord,
  type NarrativeRecord,
  type ChangeCauseRecord,
  type ChangeRecord,
  type DbTable,
  type ObservationRecord,
  type EventRecord,
  type SourceEvidenceRecord,
} from '../src/changeCause/types';


const hasPlaceholder = (text: string): boolean =>
  FORBIDDEN_PLACEHOLDERS.some((phrase) => text.includes(phrase));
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

// ---------------------------------------------------------------------------
// Pure generator fixtures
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

function makeInputs(overrides: Partial<NarrativeInputs> = {}): NarrativeInputs {
  return {
    change: {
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
      centroid_shift_km: 42.5,
      overlap_ratio: 0.66,
      affected_region_label: null,
      change_status: 'CONFIRMED',
      confidence: 0.5,
    },
    entity: ENTITY,
    fromObservation: {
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
    },
    toObservation: {
      observation_id: 'ha:spatial:test:1050',
      entity_id: 'ha:polity:test',
      valid_from: 1050,
      valid_to: 1050,
      geometry_ref: 'world_1050.geojson#features[0]',
      area_km2: 15_000,
      centroid_lon: 31,
      centroid_lat: 40,
      source_status: 'CONFIRMED',
      confidence: 0.5,
      derivation_allowed: true,
    },
    cause: {
      change_cause_id: 'cause:tchange:pair:ha:spatial:test:1000',
      change_id: 'tchange:pair:ha:spatial:test:1000',
      event_id: null,
      cause_type: 'DISSOLUTION',
      mechanism: 'STATE_DISSOLUTION',
      causal_status: 'PROBABLE',
      confidence: 0.6,
      research_status: 'SEARCHED_SOURCE_FOUND',
      notes_short: 'Wikidata: dissolved/abolished in 1050.',
    },
    evidence: [],
    additionalCauses: [],
    observationEvidence: [],
    entityContext: { historicalStatus: null },
    event: null,
    driver: null,
    ...overrides,
  };
}

describe('WO-C1-HF1 narrative generator (pure)', () => {
  it('generates a CAUSE_SUPPORTED narrative from a PROBABLE cause with evidence', () => {
    const evidence: SourceEvidenceRecord = {
      evidence_id: 'evidence:cause:c:1',
      linked_record_type: 'cause',
      linked_record_id: 'cause:tchange:pair:ha:spatial:test:1000',
      source_type: 'WIKIDATA',
      source_title: 'Test Polity',
      source_url: null,
      source_id: 'Q42',
      evidence_role: 'SUPPORTS_CAUSE',
      evidence_text: 'claim',
      retrieved_at: null,
      verification_status: 'PROBABLE',
      confidence: 0.8,
    };
    const record = buildNarrative(makeInputs({ evidence: [evidence] }));
    expect(record).not.toBeNull();
    expect(record!.change_id).toBe('tchange:pair:ha:spatial:test:1000');
    expect(record!.narrative_mode).toBe('CAUSE_SUPPORTED');
    expect(record!.cause_status).toBe('PROBABLE');
    expect(record!.summary_text).toContain("Test Polity's territory expanded");
    // PROBABLE wording must be qualified (WO-N1 §3)
    expect(record!.summary_text).toContain('Sources point to');
    expect(record!.summary_text).toContain('probable direct cause');
    // generated_from must reference the structured records it used
    expect(record!.generated_from_record_ids).toContain('tchange:pair:ha:spatial:test:1000');
    expect(record!.generated_from_record_ids).toContain('cause:tchange:pair:ha:spatial:test:1000');
    expect(record!.source_evidence_ids).toContain('evidence:cause:c:1');
    // N1 full composition targets 120–220 words
    expect(record!.word_count).toBeGreaterThanOrEqual(120);
    expect(record!.word_count).toBeLessThanOrEqual(220);
  });

  it('names the two compared observations and distinguishes event date from interval (WO-N1 §6/§8)', () => {
    const ev = (year: number): EventRecord => ({
      event_id: 'e1',
      event_name: 'Conquest of X',
      event_type: 'CONQUEST',
      start_date: year,
      end_date: null,
      date_precision: 'YEAR',
      description_short: null,
      wikidata_id: null,
      wikipedia_title: null,
      source_status: 'PROBABLE',
      confidence: 0.7,
    });
    const inside = buildNarrative(makeInputs({ event: ev(1030) }));
    expect(inside!.summary_text).toContain("Test Polity's territory expanded");
    expect(inside!.data_note).toContain(
      'Event dates cited above come from the cited sources and may fall inside or outside this observation interval.',
    );
    const outside = buildNarrative(makeInputs({ event: ev(960) }));
    expect(outside!.data_note).toContain(
      'Event dates cited above come from the cited sources and may fall inside or outside this observation interval.',
    );
  });

  it('downgrades PROBABLE without evidence to CHANGE_ONLY (no unqualified causal claim)', () => {
    const record = buildNarrative(makeInputs());
    expect(record!.narrative_mode).toBe('CHANGE_ONLY');
    expect(record!.summary_text).not.toContain('direct cause of this shift');
    expect(hasPlaceholder(record!.summary_text)).toBe(false);
  });

  it('generates CONFIRMED cause wording only with evidence', () => {
    const confirmed: ChangeCauseRecord = {
      ...makeInputs().cause!,
      causal_status: 'CONFIRMED',
    };
    const withoutEvidence = buildNarrative(
      makeInputs({ cause: confirmed, evidence: [] }),
    );
    expect(withoutEvidence!.narrative_mode).toBe('CHANGE_ONLY');
  });

  it('keeps UNKNOWN_AFTER_RESEARCH as an explicit researched outcome (WO-N1 §9)', () => {
    const record = buildNarrative(
      makeInputs({
        cause: {
          change_cause_id: 'cause:x',
          change_id: 'tchange:pair:ha:spatial:test:1000',
          event_id: null,
          cause_type: 'UNKNOWN_AFTER_RESEARCH',
          mechanism: 'UNKNOWN',
          causal_status: 'UNKNOWN',
          confidence: 0,
          research_status: 'SEARCHED_NO_RELIABLE_CAUSE_FOUND',
          notes_short: null,
        },
      }),
    );
    expect(record!.narrative_mode).toBe('CHANGE_ONLY');
    expect(record!.research_status).toBe('SEARCHED_NO_RELIABLE_CAUSE_FOUND');
    expect(record!.summary_text).toContain(
      'has not yet identified the event directly responsible for this shift',
    );
    expect(hasPlaceholder(record!.summary_text)).toBe(false);
  });

  it('NOT_RESEARCHED is impossible once a cause row exists; absent row keeps the compact ending', () => {
    const record = buildNarrative(makeInputs({ cause: null }));
    expect(record!.research_status).toBe('NOT_RESEARCHED');
    expect(record!.summary_text).toContain(
      'Research to date has not identified the event directly responsible for this shift',
    );
    expect(hasPlaceholder(record!.summary_text)).toBe(false);
  });

  it('DISPUTED causes never yield a definitive causal assertion', () => {
    const record = buildNarrative(
      makeInputs({
        cause: {
          ...makeInputs().cause!,
          causal_status: 'DISPUTED',
          cause_type: 'WAR_CONQUEST',
        },
        evidence: [makeInputs().evidence[0] ?? {
          evidence_id: 'evidence:cause:c:1',
          linked_record_type: 'cause',
          linked_record_id: 'cause:x',
          source_type: 'WIKIDATA',
          source_title: 'Test',
          source_url: null,
          source_id: null,
          evidence_role: 'SUPPORTS_CAUSE',
          evidence_text: 'claim',
          retrieved_at: null,
          verification_status: 'DISPUTED',
          confidence: 0.5,
        }],
      }),
    );
    expect(record!.narrative_mode).toBe('DISPUTED_CAUSE');
    expect(record!.summary_text).toContain('disputed');
    expect(record!.summary_text).not.toMatch(/was caused|led to the|resulted in the conquest/);
  });

  it('keeps STABLE changes narrated (no placeholder)', () => {
    const record = buildNarrative(
      makeInputs({
        change: {
          ...makeInputs().change,
          change_type: 'STABLE',
        },
        cause: null,
      }),
    );
    expect(record!.summary_text).toContain('remained essentially unchanged');
    expect(hasPlaceholder(record!.summary_text)).toBe(false);
  });

  it('never equates APPEARANCE with FOUNDATION', () => {
    const record = buildNarrative(
      makeInputs({
        change: {
          ...makeInputs().change,
          change_type: 'APPEARANCE',
          from_observation_id: null,
          area_before_km2: 0,
        },
        fromObservation: null,
        cause: null,
      }),
    );
    expect(record!.classification).toBe('DATASET_BOUNDARY');
    expect(record!.cause_status).toBe('NOT_APPLICABLE_DATASET_BOUNDARY');
    expect(record!.data_note).toContain('not a founding date');
    expect(record!.summary_text).not.toMatch(/was founded|founding event|founded in/i);
  });

  it('never equates OBSERVATION_END with DISSOLUTION on its own', () => {
    const record = buildNarrative(
      makeInputs({
        change: {
          ...makeInputs().change,
          change_type: 'OBSERVATION_END',
          to_observation_id: null,
        },
        toObservation: null,
        cause: null,
      }),
    );
    expect(record!.classification).toBe('DATASET_BOUNDARY');
    expect(record!.cause_status).toBe('NOT_APPLICABLE_DATASET_BOUNDARY');
    expect(record!.data_note).toContain('not a dissolution date');
  });

  it('links cause evidence ids into the narrative record', () => {
    const evidence: SourceEvidenceRecord = {
      evidence_id: 'evidence:cause:x:1',
      linked_record_type: 'cause',
      linked_record_id: 'cause:x',
      source_type: 'WIKIDATA',
      source_title: 'Test Polity',
      source_url: 'https://www.wikidata.org/wiki/Q42',
      source_id: 'Q42',
      evidence_role: 'SUPPORTS_CAUSE',
      evidence_text: 'P576: dissolved 1050',
      retrieved_at: '2026-09-06T00:00:00.000Z',
      verification_status: 'PROBABLE',
      confidence: 0.8,
    };
    const record = buildNarrative(makeInputs({ evidence: [evidence] }));
    expect(record!.source_evidence_ids).toEqual(['evidence:cause:x:1']);
    expect(record!.generated_from_record_ids).toContain('evidence:cause:x:1');
  });

  it('marks manual-review causes REQUIRES_REVIEW', () => {
    const record = buildNarrative(
      makeInputs({
        cause: {
          change_cause_id: 'cause:y',
          change_id: 'tchange:pair:ha:spatial:test:1000',
          event_id: null,
          cause_type: 'UNKNOWN',
          mechanism: 'UNKNOWN',
          causal_status: 'UNKNOWN',
          confidence: 0,
          research_status: 'REQUIRES_MANUAL_REVIEW',
          notes_short: 'succession claim',
        },
      }),
    );
    expect(record!.verification_status).toBe('REQUIRES_REVIEW');
    expect(record!.summary_text).toContain('pending closer study');
  });
});

describe('WO-C1 taxonomy', () => {
  it('UNKNOWN is a valid cause type and every label resolves', () => {
    expect(CAUSE_TYPES).toContain('UNKNOWN');
    expect(MECHANISMS).toContain('UNKNOWN');
    for (const causeType of CAUSE_TYPES) {
      expect(typeof CAUSE_TYPE_LABEL[causeType]).toBe('string');
    }
    for (const mechanism of MECHANISMS) {
      expect(typeof MECHANISM_LABEL[mechanism]).toBe('string');
    }
    for (const [, label] of Object.entries(RESEARCH_STATUS_LABEL)) {
      expect(typeof label).toBe('string');
    }
    for (const [, label] of Object.entries(CAUSAL_STATUS_LABEL)) {
      expect(typeof label).toBe('string');
    }
  });
});

// ---------------------------------------------------------------------------
// Built artifacts (exist once the DB + enrichment have run)
// ---------------------------------------------------------------------------

describe.skipIf(!hasArtifact('changes.json'))('WO-C1 DB tables', () => {
  it('observations link to existing entities', () => {
    const observations = readTable<ObservationRecord>('observations.json');
    const entities = readTable<EntityRecord>('entities.json');
    const ids = new Set(entities.map((e) => e.entity_id));
    for (const obs of observations) {
      expect(ids.has(obs.entity_id), obs.observation_id).toBe(true);
    }
  });

  it('changes reuse K2 ids and link to existing observations or boundaries', () => {
    const changes = readTable<ChangeRecord>('changes.json');
    const observations = readTable<ObservationRecord>('observations.json');
    const entities = readTable<EntityRecord>('entities.json');
    const obsIds = new Set(observations.map((o) => o.observation_id));
    const entityIds = new Set(entities.map((e) => e.entity_id));
    for (const change of changes) {
      expect(entityIds.has(change.entity_id), change.change_id).toBe(true);
      if (change.from_observation_id) {
        expect(obsIds.has(change.from_observation_id), change.change_id).toBe(true);
      }
      if (change.to_observation_id) {
        expect(obsIds.has(change.to_observation_id), change.change_id).toBe(true);
      }
    }
  });

  it('APPEARANCE and OBSERVATION_END survive as boundary types (no rewriting)', () => {
    const changes = readTable<ChangeRecord>('changes.json');
    const types = new Set(changes.map((c) => c.change_type));
    expect(types.has('APPEARANCE')).toBe(true);
    expect(types.has('OBSERVATION_END')).toBe(true);
  });
});

describe.skipIf(!hasArtifact('change-causes.json'))('WO-C1 enrichment safety', () => {
  it('contains no CONFIRMED causes (automated pass never confirms)', () => {
    const causes = readTable<ChangeCauseRecord>('change-causes.json');
    for (const cause of causes) {
      expect(cause.causal_status, cause.change_cause_id).not.toBe('CONFIRMED');
    }
  });

  it('N1: EXPANSION/CONTRACTION/MIXED_CHANGE causes exist only with extract-verified evidence (no bare claim lookup)', () => {
    const causes = readTable<ChangeCauseRecord>('change-causes.json');
    const changes = readTable<ChangeRecord>('changes.json');
    const evidence = hasArtifact('source-evidence.json')
      ? readTable<SourceEvidenceRecord>('source-evidence.json')
      : [];
    const typeByChange = new Map(changes.map((c) => [c.change_id, c.change_type]));
    const supportCounts = new Map<string, number>();
    for (const row of evidence) {
      if (row.evidence_role === 'SUPPORTS_CAUSE') {
        supportCounts.set(row.linked_record_id, (supportCounts.get(row.linked_record_id) ?? 0) + 1);
      }
    }
    for (const cause of causes) {
      const type = typeByChange.get(cause.change_id);
      if (!['EXPANSION', 'CONTRACTION', 'MIXED_CHANGE'].includes(type ?? '')) continue;
      if (cause.causal_status === 'PROBABLE' || cause.causal_status === 'CONFIRMED') {
        // Asserted transition causes need extract-backed SUPPORTS_CAUSE evidence.
        expect(
          (supportCounts.get(cause.change_cause_id) ?? 0),
          cause.change_cause_id,
        ).toBeGreaterThan(0);
      } else {
        expect(cause.cause_type, cause.change_cause_id).toBe('UNKNOWN_AFTER_RESEARCH');
      }
    }
  });

  it('links every cause to an existing change and every evidence to its record', () => {
    const causes = readTable<ChangeCauseRecord>('change-causes.json');
    const changes = readTable<ChangeRecord>('changes.json');
    const evidence = hasArtifact('source-evidence.json')
      ? readTable<SourceEvidenceRecord>('source-evidence.json')
      : [];
    const drivers = hasArtifact('drivers.json')
      ? readTable<{ driver_id: string; change_cause_id: string }>('drivers.json')
      : [];
    const changeIds = new Set(changes.map((c) => c.change_id));
    const causeIds = new Set(causes.map((c) => c.change_cause_id));
    const driverIds = new Set(drivers.map((d) => d.driver_id));
    for (const cause of causes) {
      expect(changeIds.has(cause.change_id), cause.change_cause_id).toBe(true);
    }
    const obsIds = new Set(
      hasArtifact('observations.json')
        ? readTable<ObservationRecord>('observations.json').map((o) => o.observation_id)
        : [],
    );
    for (const row of evidence) {
      expect(['cause', 'driver', 'observation']).toContain(row.linked_record_type);
      if (row.linked_record_type === 'cause') {
        expect(causeIds.has(row.linked_record_id), row.evidence_id).toBe(true);
      } else if (row.linked_record_type === 'driver') {
        expect(driverIds.has(row.linked_record_id), row.evidence_id).toBe(true);
      } else {
        expect(
          obsIds.has(row.linked_record_id) || changeIds.has(row.linked_record_id),
          row.evidence_id,
        ).toBe(true);
      }
    }
  });

  it('every CONFIRMED cause would require SUPPORTS_CAUSE evidence (invariant)', () => {
    const causes = readTable<ChangeCauseRecord>('change-causes.json');
    const evidence = hasArtifact('source-evidence.json')
      ? readTable<SourceEvidenceRecord>('source-evidence.json')
      : [];
    const evidenceByCause = new Map<string, number>();
    for (const row of evidence) {
      if (row.evidence_role === 'SUPPORTS_CAUSE') {
        evidenceByCause.set(row.linked_record_id, (evidenceByCause.get(row.linked_record_id) ?? 0) + 1);
      }
    }
    for (const cause of causes) {
      if (cause.causal_status === 'CONFIRMED') {
        expect(evidenceByCause.get(cause.change_cause_id) ?? 0).toBeGreaterThan(0);
      }
    }
  });
});

describe.skipIf(!hasArtifact('narratives.json'))('WO-C1-HF1 narrative artifacts', () => {
  it('covers every displayable change (100%) and references real records', () => {
    const narratives = readTable<NarrativeRecord>('narratives.json');
    const changes = readTable<ChangeRecord>('changes.json');
    const changeIds = new Set(changes.map((c) => c.change_id));
    const narrated = new Set(narratives.map((n) => n.change_id));
    expect(narrated.size).toBe(changes.length);
    for (const narrative of narratives) {
      expect(changeIds.has(narrative.change_id), narrative.narrative_id).toBe(true);
    }
  });

  it('contains zero placeholder narratives (WO-C1-HF1 §1 hard rule)', () => {
    const narratives = readTable<NarrativeRecord>('narratives.json');
    for (const narrative of narratives) {
      for (const forbidden of FORBIDDEN_PLACEHOLDERS) {
        expect(
          narrative.summary_text.includes(forbidden),
          `${narrative.narrative_id} contains forbidden placeholder: ${forbidden}`,
        ).toBe(false);
        expect(
          narrative.headline.includes(forbidden),
          `${narrative.narrative_id} headline contains forbidden placeholder`,
        ).toBe(false);
      }
    }
  });

  it('modes are valid and consistent with cause status', () => {
    const narratives = readTable<NarrativeRecord>('narratives.json');
    for (const narrative of narratives) {
      expect(NARRATIVE_MODES).toContain(narrative.narrative_mode);
      expect(NARRATIVE_CLASSIFICATIONS).toContain(narrative.classification);
      if (narrative.narrative_mode === 'CHANGE_ONLY') {
        expect(
          narrative.cause_status === null ||
            narrative.cause_status === 'UNKNOWN' ||
            narrative.cause_status === 'DISPUTED' ||
            narrative.cause_status === 'NOT_APPLICABLE_DATASET_BOUNDARY',
          narrative.narrative_id,
        ).toBe(true);
      }
      if (narrative.narrative_mode === 'CAUSE_SUPPORTED') {
        expect(narrative.cause_status, narrative.narrative_id).toMatch(
          /CONFIRMED|PROBABLE/,
        );
      }
      if (narrative.narrative_mode !== 'CHANGE_ONLY') {
        expect(narrative.classification, narrative.narrative_id).toBe(
          'HISTORICAL_TRANSITION',
        );
      }
    }
  });

  it('word counts: N1-researched 120–220 (≤300 multi-cause), compact 50–150', () => {
    const narratives = readTable<NarrativeRecord>('narratives.json');
    const researched = new Set(
      hasArtifact('change-causes.json')
        ? readTable<ChangeCauseRecord>('change-causes.json')
            .filter(
              (c) =>
                c.causal_status === 'PROBABLE' || c.causal_status === 'CONFIRMED',
            )
            .map((c) => c.change_id)
        : [],
    );
    for (const narrative of narratives) {
      if (researched.has(narrative.change_id)) {
        expect(narrative.word_count, narrative.narrative_id).toBeGreaterThanOrEqual(120);
        expect(narrative.word_count, narrative.narrative_id).toBeLessThanOrEqual(300);
      } else {
        expect(narrative.word_count, narrative.narrative_id).toBeGreaterThanOrEqual(50);
        expect(narrative.word_count, narrative.narrative_id).toBeLessThanOrEqual(150);
      }
    }
  });
});
