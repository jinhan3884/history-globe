/**
 * WO-N2 §16 — public-narrative voice linter (HARD CI).
 *
 * Case-insensitive scan of published narrative prose. Any hit is a CI
 * failure; exceptions require an explicit allowlist + justification.
 */
import type { NarrativeRecord } from './types';

/** Meta-narrator / method phrases that must never appear in prose. */
export const FORBIDDEN_META_NARRATOR = [
  'the atlas',
  'history atlas',
  'the dataset',
  'the database',
  'the polygon',
  'the map shows',
  'the map therefore',
  'recorded slice',
  'the pipeline',
  'this narrative',
  'research product',
  'measurement confidence',
  'dataset boundary',
  'first observed',
  'later recorded slice',
  'change–cause pipeline',
  'change-cause pipeline',
  'we found',
  'our database',
  'spatial observation for this entity',
] as const;

export interface VoiceViolation {
  narrative_id: string;
  phrase: string;
}

/** Scans prose (summary) and headline; returns every violation. */
export function lintNarrativeVoice(narrative: NarrativeRecord): VoiceViolation[] {
  const violations: VoiceViolation[] = [];
  const haystacks: Array<{ field: string; text: string }> = [
    { field: 'summary_text', text: narrative.summary_text },
    { field: 'headline', text: narrative.headline },
  ];
  for (const { text } of haystacks) {
    const lowered = text.toLowerCase();
    for (const phrase of FORBIDDEN_META_NARRATOR) {
      if (lowered.includes(phrase)) {
        violations.push({ narrative_id: narrative.narrative_id, phrase });
      }
    }
  }
  return violations;
}

export function lintNarrativeVoiceAll(narratives: NarrativeRecord[]): VoiceViolation[] {
  return narratives.flatMap(lintNarrativeVoice);
}
