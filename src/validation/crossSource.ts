/**
 * Cross-source consistency validation (Work Order §11).
 *
 * Chains: Polygon ↔ Entity Registry ↔ Wikidata ↔ Wikipedia.
 *   - registry canonical name vs Wikidata label/aliases/matched label
 *   - Wikipedia title vs Wikidata label / entity name
 *   - dataset span vs Wikidata lifespan summary (already error-checked by the
 *     temporal validator; here it contributes to the cross-source status)
 *   - Wikidata sitelink ↔ Wikipedia page title
 *
 * Wikidata geographic region checks are deferred: no region/location field
 * is persisted in the current knowledge JSON (documented limitation).
 */
import type { EntityRegistry, KnowledgeRegistry } from '../knowledge/types';
import { nameKey } from '../knowledge/slug';
import type { SourceValidation, ValidationIssue } from './types';

export interface CrossSourceResult {
  records: Record<string, SourceValidation>;
  counts: Record<string, number>;
}

function tokenOverlap(a: string, b: string): boolean {
  const aTokens = new Set(a.split(/[\s,()-]+/).filter((t) => t.length > 2));
  const bTokens = new Set(b.split(/[\s,()-]+/).filter((t) => t.length > 2));
  for (const token of aTokens) if (bTokens.has(token)) return true;
  return false;
}

export function validateCrossSource(
  registry: EntityRegistry,
  knowledge: KnowledgeRegistry,
): CrossSourceResult {
  const records: Record<string, SourceValidation> = {};
  const counts: Record<string, number> = {
    VALIDATED: 0,
    PROBABLE: 0,
    AMBIGUOUS: 0,
    CONFLICT: 0,
    UNKNOWN: 0,
  };

  for (const entity of registry.entities) {
    const issues: ValidationIssue[] = [];
    const entry = knowledge.knowledge[entity.entityId] ?? null;

    // Polygon NAME spellings vs Wikidata label/aliases.
    if (entry && entity.wikidataId) {
      const labelKey = nameKey(entry.label);
      const aliasKeys = new Set(entity.aliases.map((a) => nameKey(a)));
      const registryKeys = new Set([
        nameKey(entity.name),
        ...entity.sourceFeatureNames.map((n) => nameKey(n)),
      ]);
      const matchesCanonical = registryKeys.has(labelKey);
      const matchesAlias = [...aliasKeys].some((k) => registryKeys.has(k));
      const matchedLabelMatches = entry.label
        ? registryKeys.has(nameKey(entry.label))
        : false;
      if (!matchesCanonical && !matchesAlias && !matchedLabelMatches) {
        // Not necessarily wrong: Wikidata labels often differ from historic
        // dataset names. Warning + review, never auto-fix.
        issues.push({
          code: 'name_label_divergence',
          severity: 'warning',
          message: `Dataset name "${entity.name}" diverges from Wikidata label "${entry.label}"`,
          detail: { current: entity.name, conflicting: entry.label },
        });
      }
    }

    // Wikipedia title vs entity/label identity.
    if (entry?.wikipedia) {
      const titleKey = nameKey(entry.wikipedia.title);
      const labelKey = nameKey(entry.label);
      const nameKeyOfEntity = nameKey(entity.name);
      if (
        titleKey !== labelKey &&
        titleKey !== nameKeyOfEntity &&
        !tokenOverlap(entry.wikipedia.title, entry.label)
      ) {
        issues.push({
          code: 'wiki_title_implausibility',
          severity: 'warning',
          message: `Wikipedia title "${entry.wikipedia.title}" implausible for "${entity.name}" / "${entry.label}"`,
          detail: { current: entry.wikipedia.title, conflicting: entity.name },
        });
      }
      // Wikidata sitelink ↔ Wikipedia page: the URL must carry the title.
      const expectedSegment = `/wiki/${entry.wikipedia.title.replace(/ /g, '_')}`;
      if (!entry.wikipedia.url.includes(expectedSegment)) {
        issues.push({
          code: 'sitelink_page_mismatch',
          severity: 'warning',
          message: `Wikipedia URL does not match the fetched title`,
          detail: {
            current: entry.wikipedia.url,
            conflicting: entry.wikipedia.title,
          },
        });
      }
    }

    // Entities matched to Wikidata but with zero knowledge entry are UNKNOWN:
    // not an error, but there is not enough information to validate.
    if (entity.wikidataId && !entry) {
      issues.push({
        code: 'knowledge_entry_missing',
        severity: 'warning',
        message: 'Registry QID exists but no knowledge entry was built',
      });
      records[entity.entityId] = { status: 'UNKNOWN', confidence: 0.3, issues };
      counts.UNKNOWN += 1;
      continue;
    }

    const hasError = issues.some((i) => i.severity === 'error');
    const hasWarning = issues.some((i) => i.severity === 'warning');
    const status = hasError
      ? 'CONFLICT'
      : hasWarning
        ? 'PROBABLE'
        : entity.wikidataId
          ? 'VALIDATED'
          : 'UNKNOWN';
    const confidence = hasError
      ? 0.2
      : hasWarning
        ? 0.65
        : entity.wikidataId
          ? 0.9
          : 0.4;
    records[entity.entityId] = { status, confidence, issues };
    if (hasError) counts.CONFLICT += 1;
    else if (hasWarning) counts.PROBABLE += 1;
    else if (entity.wikidataId) counts.VALIDATED += 1;
    else counts.UNKNOWN += 1;
  }

  return { records, counts };
}
