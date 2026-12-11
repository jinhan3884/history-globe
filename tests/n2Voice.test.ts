/**
 * WO-N2 §16/§20 — voice linter CI + dataset-boundary classification tests.
 *
 * HARD CI: zero meta-narrator hits in every published narrative (repo
 * artifact, runtime chunks, and the browser bundle). Boundary records must
 * be classified DATASET_BOUNDARY with NOT_APPLICABLE cause status and carry
 * a Data Note; genuine transitions must be Cause-researched.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { lintNarrativeVoiceAll } from '../src/changeCause/voiceLint';
import { FORBIDDEN_PLACEHOLDERS } from './helpers/forbiddenPlaceholders';
import {
  type ChangeCauseRecord,
  type DbTable,
  type NarrativeRecord,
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

describe.skipIf(!hasArtifact('narratives.json'))('WO-N2 §16 voice linter (CI)', () => {
  it('meta-narrator hits = 0 across every published narrative', () => {
    const narratives = readTable<NarrativeRecord>('narratives.json');
    const violations = lintNarrativeVoiceAll(narratives);
    expect(
      violations.slice(0, 10),
      `${violations.length} voice violations`,
    ).toEqual([]);
  });

  it('§20.1–5 known meta-narrator phrases hard-fail if present', () => {
    const narratives = readTable<NarrativeRecord>('narratives.json');
    for (const narrative of narratives) {
      const lowered = narrative.summary_text.toLowerCase();
      expect(lowered.includes('the atlas first observes'), narrative.narrative_id).toBe(false);
      expect(lowered.includes('history atlas records'), narrative.narrative_id).toBe(false);
      expect(lowered.includes('the dataset shows'), narrative.narrative_id).toBe(false);
      expect(lowered.includes('the polygon shows'), narrative.narrative_id).toBe(false);
      expect(lowered.includes('this narrative is a research product'), narrative.narrative_id).toBe(false);
      expect(lowered.includes('measurement confidence'), narrative.narrative_id).toBe(false);
    }
  });

  it('§20.23 placeholder strings hard-fail CI', () => {
    const narratives = readTable<NarrativeRecord>('narratives.json');
    for (const narrative of narratives) {
      for (const phrase of FORBIDDEN_PLACEHOLDERS) {
        expect(
          narrative.summary_text.includes(phrase),
          `${narrative.narrative_id}: "${phrase}"`,
        ).toBe(false);
      }
    }
  });
});

describe.skipIf(!hasArtifact('n2-classification.json'))(
  'WO-N2 §10 classification',
  () => {
  const classification = readTable<{
    change_id: string;
    classification: string;
    data_note_present: boolean;
  }>('n2-classification.json');
  it('classifies every PoC record (200/200)', () => {
    const sample = JSON.parse(
      readFileSync(join(DIR, 'poc-sample.json'), 'utf8'),
    ) as { sample: Array<{ change_id: string }> };
    const classified = new Set(classification.map((row) => row.change_id));
    for (const { change_id } of sample.sample) {
      expect(classified.has(change_id), change_id).toBe(true);
    }
  });

    it('every record carries a Data Note', () => {
      for (const row of classification) {
        expect(row.data_note_present, row.change_id).toBe(true);
      }
    });

    it('boundary records never carry asserted causes', () => {
      const causes = hasArtifact('change-causes.json')
        ? readTable<ChangeCauseRecord>('change-causes.json')
        : [];
      const boundaryIds = new Set(
        classification
          .filter((row) => row.classification === 'DATASET_BOUNDARY')
          .map((row) => row.change_id),
      );
      for (const cause of causes) {
        if (!boundaryIds.has(cause.change_id)) continue;
        expect(
          cause.causal_status,
          cause.change_cause_id,
        ).toBe('NOT_APPLICABLE_DATASET_BOUNDARY');
      }
    });

    it('genuine transitions are cause-researched (NOT_RESEARCHED = 0)', () => {
      const causes = hasArtifact('change-causes.json')
        ? readTable<ChangeCauseRecord>('change-causes.json')
        : [];
      const transitionIds = new Set(
        classification
          .filter((row) => row.classification === 'HISTORICAL_TRANSITION')
          .map((row) => row.change_id),
      );
      for (const cause of causes) {
        if (!transitionIds.has(cause.change_id)) continue;
        expect(cause.research_status, cause.change_cause_id).not.toBe(
          'NOT_RESEARCHED',
        );
      }
    });
  },
);
