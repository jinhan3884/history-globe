/**
 * WO-N3 §12 — source-bounded narrative authoring.
 *
 * Builds a bounded evidence pack prompt for the authoring LLM and verifies
 * the output at claim level. Rules:
 *  - The prompt contains ONLY the verified evidence (passages, statements,
 *    K2 metrics, prior research outcome) — no model general knowledge.
 *  - The draft must cite its evidence inline as [P#] (passage) / [S#]
 *    (statement) / [K2] (spatial metrics); every citation must resolve.
 *  - Every 3-4-digit year in the draft must appear in the pack (grounding).
 *  - Forbidden meta-narrator phrases are hard-failed (voiceLint).
 *  - Deterministic fallback: if verification fails, the caller keeps the
 *    N2 template narrative and marks the case REQUIRES_MANUAL_REVIEW.
 */
import type { EvidencePack } from './workspace';

export interface AuthoredDraft {
  case_id: string;
  prompt: string;
  draft: string;
  model: string;
}

export interface VerificationResult {
  passed: boolean;
  problems: string[];
  citations: string[];
  wordCount: number;
}

const SYSTEM_RULES = `You are a neutral historical researcher writing for History Atlas.
Write flowing historical prose that covers ALL of the evidence provided below —
every documented event, development, and condition relevant to the entity and
interval. There is no fixed length: a well-documented interval requires a long,
chronologically organized account across multiple paragraphs; a sparsely
documented one can be brief. Never omit documented evidence because the account
is getting long, and never pad with invented material.
Rules:
- Use ONLY the evidence provided below. Do not add facts from general knowledge.
- Cite the evidence you used inline: [P1]..[Pn] for passages, [S1]..[Sn] for statements, [K2] for the spatial measurements.
- Every claim needs a citation. Keep dates exactly as given in the evidence.
- Historical actors are the subjects; never mention the atlas, dataset, map, polygon, pipeline, database, or this narrative itself.
- If the evidence does not establish a direct cause, say the direct cause remains unresolved after research. Never invent an event.
- Plain paragraphs in chronological order; no headings, no bullet lists.`;

export function buildAuthorPrompt(pack: EvidencePack): string {
  const lines: string[] = [SYSTEM_RULES, '', `ENTITY: ${pack.entityName}`];
  if (pack.interval.from !== null || pack.interval.to !== null) {
    lines.push(
      `INTERVAL: ${pack.interval.from ?? '?'} to ${pack.interval.to ?? '?'}`,
    );
  }
  lines.push(`CLASSIFICATION: ${pack.classification}`);
  lines.push(
    `SPATIAL CHANGE [K2]: type=${pack.changeSummary.changeType}, area ${pack.changeSummary.areaBeforeKm2?.toFixed(0) ?? '?'} → ${pack.changeSummary.areaAfterKm2?.toFixed(0) ?? '?'} km², added ${pack.changeSummary.areaAddedKm2.toFixed(0)}, lost ${pack.changeSummary.areaLostKm2.toFixed(0)}, net ${pack.changeSummary.netAreaChangeKm2.toFixed(0)} km²${pack.changeSummary.regionLabel ? `, region: ${pack.changeSummary.regionLabel}` : ''}`,
  );
  if (pack.historicalStatusLine) {
    lines.push(`HISTORICAL STATUS LINE: ${pack.historicalStatusLine}`);
  }
  if (pack.statements.length > 0) {
    lines.push('', 'WIKIDATA STATEMENTS:');
    pack.statements.forEach((statement, index) => {
      lines.push(
        `[S${index + 1}] ${statement.predicate}: ${statement.value}` +
          (statement.qualifiers.length > 0
            ? ` (qualifiers: ${statement.qualifiers.join('; ')})`
            : '') +
          ` — references: ${statement.references}`,
      );
    });
  }
  if (pack.passages.length > 0) {
    lines.push('', 'WIKIPEDIA HISTORY PASSAGES:');
    pack.passages.forEach((passage, index) => {
      lines.push(
        `[P${index + 1}] (section "${passage.section_title}") ${passage.text}`,
      );
    });
  }
  if (pack.priorCause) {
    lines.push(
      '',
      `PRIOR RESEARCH OUTCOME: ${pack.priorCause.cause_type} / ${pack.priorCause.causal_status} / ${pack.priorCause.research_status}${pack.priorCause.notes_short ? ` — ${pack.priorCause.notes_short}` : ''}`,
    );
  }
  lines.push(
    '',
    pack.classification === 'DATASET_BOUNDARY'
      ? 'This record marks the first or last available dated observation: describe the historical state at that date; do not invent a founding or dissolution event. Do not use the words "dataset" or "boundary".'
      : pack.changeSummary.changeType === 'NO_INDEXED_CHANGE'
        ? 'No territorial change is indexed for this interval; that does not mean there was no history. Write the period account from the provided evidence. If evidence is insufficient, state what remains unresolved.'
        : 'Write the historical explanation of this period now, covering the documented state, all relevant changes, their direct causes where the evidence supports them, and the deeper drivers where supported. If evidence is insufficient, state what remains unresolved.',
  );
  if (pack.passages.length === 0 && pack.statements.length === 0) {
    lines.push(
      'No passage or statement evidence is available: do not use [P#] or [S#] citations; cite [K2] only, and keep the prose strictly factual.',
    );
  }
  return lines.join('\n');
}

/**
 * Normalizes years found in text: returns the set of year tokens.
 * Numerals that are clearly measurements are NOT years and must not fail
 * year grounding: comma-grouped numbers (602,545), decimals (45.516),
 * and quantities followed by km/km²/%.
 */
function yearsIn(text: string): Set<string> {
  const years = new Set<string>();
  // Volume/edition/page numerals ("Vol. 255", "pp. 104") are never years.
  const stripped = text.replace(
    /\b(?:[Vv]ol(?:ume)?s?\.?|No\.|pp?\.|ISBN|ISSN|DOI)\s?[\d][\d.,]*/gi,
    ' ',
  );
  for (const match of stripped.matchAll(
    /(?<![\d.,])(\d{1,4})\s?(?:CE|BCE|BC|AD)?(?![.,]\d)(?!\d)(?!\s?(?:km|km²|%|k m|square|sq\b))/gi,
  )) {
    const raw = match[1]!;
    if (raw.length >= 3 && raw !== '000') years.add(raw);
  }
  return years;
}

export function verifyDraft(
  pack: EvidencePack,
  draft: string,
): VerificationResult {
  const problems: string[] = [];
  const wordCount = draft.trim().split(/\s+/).filter(Boolean).length;
  // WO-N5 §8.1: no fixed word count. The only length gate is an
  // anti-degeneracy floor: a near-empty draft is not a historical account.
  if (wordCount < 30) problems.push(`too short: ${wordCount} words`);

  // Citation integrity.
  const citations = [...draft.matchAll(/\[(P|S)(\d+)\]|\[K2\]/g)].map(
    (match) => (match[0] === '[K2]' ? 'K2' : `${match[1]}${match[2]}`),
  );
  if (citations.length === 0) problems.push('no inline citations');
  const validCitations = new Set<string>(['K2']);
  pack.passages.forEach((_, index) => validCitations.add(`P${index + 1}`));
  pack.statements.forEach((_, index) => validCitations.add(`S${index + 1}`));
  for (const citation of citations) {
    if (!validCitations.has(citation)) {
      problems.push(`citation ${citation} does not resolve`);
    }
  }
  if (pack.passages.length + pack.statements.length > 0) {
    const usedKinds = new Set(
      citations.filter((c) => c !== 'K2').map((c) => c[0]),
    );
    if (usedKinds.size === 0) {
      problems.push('passages/statements available but never cited');
    }
  }

  // Year grounding: every year must exist in the pack.
  const packYears = yearsIn(
    [
      pack.passages.map((p) => p.text).join(' '),
      pack.statements.map((s) => `${s.value} ${s.qualifiers.join(' ')}`).join(' '),
      String(pack.interval.from ?? ''),
      String(pack.interval.to ?? ''),
      pack.historicalStatusLine ?? '',
      pack.priorCause
        ? `${pack.priorCause.notes_short ?? ''} ${pack.priorCause.cause_type}`
        : '',
    ]
      .filter(Boolean)
      .join(' '),
  );
  // Citation indices ([S165], [P12], [K2]) are evidence ids, not years.
  const draftWithoutCitations = draft.replace(/\[(?:[PSK]\d*|K2)\]/gi, ' ');
  for (const year of yearsIn(draftWithoutCitations)) {
    if (!packYears.has(year)) {
      problems.push(`ungrounded year: ${year}`);
    }
  }

  // Meta-narrator phrases (WO-N2 §16 carry-over).
  const lowered = draft.toLowerCase();
  for (const phrase of [
    'the atlas',
    'history atlas',
    'the dataset',
    'the database',
    'the polygon',
    'the map shows',
    'recorded slice',
    'the pipeline',
    'this narrative',
    'research product',
    'dataset boundary',
  ]) {
    if (lowered.includes(phrase)) problems.push(`meta-narrator phrase: ${phrase}`);
  }

  return { passed: problems.length === 0, problems, citations, wordCount };
}
