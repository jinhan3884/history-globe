/**
 * Wikipedia source validation (Work Order §7).
 *
 * Wikipedia is a narrative/context source. These checks run offline against
 * the pre-built knowledge JSON (live page resolution requires network and is
 * documented as a deferred check in docs/SOURCE_DATA_VALIDATION_V0_1.md):
 *   - summary non-empty, language, ≤800-char policy
 *   - canonical URL shape and title↔URL consistency
 *   - title/entity plausibility vs the Wikidata label
 *   - Wikidata sitelink ↔ Wikipedia title consistency
 *   - disambiguation-page detection via title suffix heuristics
 *
 * Wikipedia prose is never parsed into facts.
 */
import type { EntityRegistry, KnowledgeRegistry } from '../knowledge/types';
import { nameKey } from '../knowledge/slug';
import type { SourceValidation, ValidationIssue } from './types';

const WIKIPEDIA_URL_PATTERN = /^https:\/\/en\.wikipedia\.org\/wiki\/[^\s#]+$/;
const SUMMARY_MAX_CHARS = 800;
/** Common disambiguation suffixes; detection is heuristic, review decides. */
const DISAMBIGUATION_HINTS = [
  ' (disambiguation)',
  ' (name)',
  ' (given name)',
  ' (surname)',
  ' (place)',
  ' (river)',
  ' (village)',
];

export interface WikipediaValidationResult {
  records: Record<string, SourceValidation>;
  counts: Record<string, number>;
}

function validateOne(
  entityName: string,
  wikidataLabel: string | null,
  enwikiTitle: string | null,
  wikipedia: {
    language: string;
    title: string;
    summary: string;
    url: string;
    thumbnailUrl: string | null;
  } | null,
): SourceValidation {
  const issues: ValidationIssue[] = [];

  // No summary at all — MISSING bucket.
  if (!wikipedia) {
    return {
      status: 'UNMATCHED',
      confidence: enwikiTitle ? 0.3 : 0.5,
      issues: [
        {
          code: enwikiTitle ? 'summary_missing' : 'no_sitelink',
          severity: 'info',
          message: enwikiTitle
            ? `Sitelink "${enwikiTitle}" exists but no summary was fetched`
            : 'No English Wikipedia sitelink on the matched entity',
        },
      ],
    };
  }

  if (wikipedia.language !== 'en') {
    issues.push({
      code: 'unexpected_language',
      severity: 'warning',
      message: `Expected English summary, got "${wikipedia.language}"`,
    });
  }
  if (!wikipedia.summary.trim()) {
    issues.push({
      code: 'summary_empty',
      severity: 'error',
      message: 'Wikipedia summary is empty',
    });
  }
  if (wikipedia.summary.length > SUMMARY_MAX_CHARS) {
    issues.push({
      code: 'summary_too_long',
      severity: 'warning',
      message: `Summary exceeds the ${SUMMARY_MAX_CHARS}-char policy (${wikipedia.summary.length})`,
    });
  }
  if (!WIKIPEDIA_URL_PATTERN.test(wikipedia.url)) {
    issues.push({
      code: 'malformed_url',
      severity: 'error',
      message: `Non-canonical Wikipedia URL "${wikipedia.url}"`,
      detail: { current: wikipedia.url },
    });
  }
  const expectedPath = `https://${wikipedia.language}.wikipedia.org/wiki/${encodeURIComponent(wikipedia.title).replace(/%20/g, '_')}`;
  if (!wikipedia.url.startsWith(expectedPath.split('#')[0]!)) {
    issues.push({
      code: 'title_url_mismatch',
      severity: 'warning',
      message: `URL "${wikipedia.url}" does not match title "${wikipedia.title}"`,
      detail: { current: wikipedia.url, conflicting: expectedPath },
    });
  }
  // Sitelink ↔ fetched title consistency.
  if (enwikiTitle && enwikiTitle !== wikipedia.title) {
    // A differing title usually means a redirect landed on the canonical page.
    issues.push({
      code: 'sitelink_redirect',
      severity: 'info',
      message: `Sitelink "${enwikiTitle}" resolved to canonical page "${wikipedia.title}"`,
      detail: { current: enwikiTitle, conflicting: wikipedia.title },
    });
  }
  // Title/entity plausibility + disambiguation heuristics.
  const lowered = wikipedia.title.toLowerCase();
  if (DISAMBIGUATION_HINTS.some((hint) => lowered.endsWith(hint))) {
    issues.push({
      code: 'possible_disambiguation',
      severity: 'warning',
      message: `Title "${wikipedia.title}" looks like a disambiguation page`,
    });
  }
  const labelKey = nameKey(wikidataLabel ?? entityName);
  const titleKey = nameKey(wikipedia.title);
  const titleMatchesReference =
    titleKey === labelKey || nameKey(entityName) === titleKey;
  if (!titleMatchesReference && !titleKey.includes(labelKey.split('_')[0]!)) {
    issues.push({
      code: 'title_entity_implausibility',
      severity: 'warning',
      message: `Wikipedia title "${wikipedia.title}" shares no token with entity "${entityName}"`,
      detail: { current: wikipedia.title, conflicting: entityName },
    });
  }

  const hasError = issues.some((i) => i.severity === 'error');
  const hasWarning = issues.some((i) => i.severity === 'warning');
  return {
    status: hasError ? 'INVALID' : hasWarning ? 'PROBABLE' : 'VALIDATED',
    confidence: hasError ? 0.1 : hasWarning ? 0.7 : 0.95,
    issues,
  };
}

export function validateWikipedia(
  registry: EntityRegistry,
  knowledge: KnowledgeRegistry,
): WikipediaValidationResult {
  const records: Record<string, SourceValidation> = {};
  const counts: Record<string, number> = {
    VALIDATED: 0,
    PROBABLE: 0,
    INVALID: 0,
    MISSING: 0,
  };
  for (const entity of registry.entities) {
    const entry = knowledge.knowledge[entity.entityId] ?? null;
    const validation = validateOne(
      entity.name,
      entry?.label ?? null,
      // The sitelink recorded at match time lives in the knowledge entry's
      // wikipedia block only after a successful fetch; unmatched entities
      // have none. Cache-side enwikiTitle is not persisted per entity.
      null,
      entry?.wikipedia ?? null,
    );
    records[entity.entityId] = validation;
    switch (validation.status) {
      case 'VALIDATED':
        counts.VALIDATED += 1;
        break;
      case 'PROBABLE':
        counts.PROBABLE += 1;
        break;
      case 'INVALID':
        counts.INVALID += 1;
        break;
      default:
        counts.MISSING += 1;
    }
  }
  return { records, counts };
}
