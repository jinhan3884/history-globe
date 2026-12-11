/**
 * WO-C1-HF1 §1 — strings that must never appear as user-facing Narrative.
 * Any occurrence is a hard test failure.
 */
export const FORBIDDEN_PLACEHOLDERS = [
  'Narrative for the change is not researched.',
  'Narrative for this change is not yet researched.',
  'Narrative not researched.',
  'Not researched.',
  'No narrative available.',
  'N/A',
  'TBD',
] as const;
