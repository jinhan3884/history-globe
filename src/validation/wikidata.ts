/**
 * Wikidata source validation (Work Order §6).
 *
 * Offline checks over data/entities.json + data/knowledge/entities-knowledge.json:
 *   - QID format, label presence
 *   - entity type plausibility via match metadata (never name-only:
 *     matchStatus already encodes name+type+temporal signals)
 *   - inception <= dissolution, malformed dates
 *   - duplicate/conflicting claims (self-reference, predecessor==successor,
 *     duplicate QIDs inside one claim list)
 *
 * Multiple capitals/predecessors/successors are NOT errors (Work Order §6.2).
 * Missing optional fields on probable matches are warnings, not failures.
 */
import type { EntityRegistry, KnowledgeRegistry } from '../knowledge/types';
import {
  parseEraYear,
  type SourceValidation,
  type ValidationIssue,
  type ValidationStatus,
} from './types';

const QID_PATTERN = /^Q\d+$/;

export interface WikidataValidationResult {
  records: Record<string, SourceValidation>;
  counts: Record<ValidationStatus, number>;
}

function statusWith(
  status: ValidationStatus,
  confidence: number,
  issues: ValidationIssue[],
): SourceValidation {
  return { status, confidence, issues };
}

export function validateWikidata(
  registry: EntityRegistry,
  knowledge: KnowledgeRegistry,
): WikidataValidationResult {
  const records: Record<string, SourceValidation> = {};
  const counts: Record<ValidationStatus, number> = {
    VALIDATED: 0,
    PROBABLE: 0,
    AMBIGUOUS: 0,
    CONFLICT: 0,
    INVALID: 0,
    UNMATCHED: 0,
    UNKNOWN: 0,
  };

  for (const entity of registry.entities) {
    const issues: ValidationIssue[] = [];
    const entry = knowledge.knowledge[entity.entityId] ?? null;

    // Identity — unmatched entities are a registry state, not an error.
    if (!entity.wikidataId) {
      const status: ValidationStatus =
        entity.matchStatus === 'ambiguous' ? 'AMBIGUOUS' : 'UNMATCHED';
      if (status === 'AMBIGUOUS') {
        issues.push({
          code: 'ambiguous_match',
          severity: 'warning',
          message: `Entity matched ${entity.candidates.length} candidate QIDs; nothing decided`,
        });
      }
      records[entity.entityId] = statusWith(
        status,
        entity.matchConfidence ?? 0,
        issues,
      );
      counts[status] += 1;
      continue;
    }

    // QID format.
    if (!QID_PATTERN.test(entity.wikidataId)) {
      issues.push({
        code: 'malformed_qid',
        severity: 'error',
        message: `Malformed QID "${entity.wikidataId}"`,
        detail: { current: entity.wikidataId },
      });
      records[entity.entityId] = statusWith('INVALID', 0, issues);
      counts.INVALID += 1;
      continue;
    }

    // Label presence.
    if (entry && !entry.label.trim()) {
      issues.push({
        code: 'missing_label',
        severity: 'error',
        message: 'Wikidata entry has no label',
      });
      records[entity.entityId] = statusWith('INVALID', 0, issues);
      counts.INVALID += 1;
      continue;
    }

    // Type plausibility: name-only auto confirmation is never accepted; a
    // confirmed match must carry a type signal or be a human override.
    const method = entity.matchMethod ?? '';
    if (
      entity.matchStatus === 'confirmed' &&
      !method.includes('type') &&
      method !== 'manual-override'
    ) {
      issues.push({
        code: 'confirmed_without_type_signal',
        severity: 'error',
        message:
          'Confirmed match lacks entity-type signal (name-only confirmation)',
        detail: { method: entity.matchMethod },
      });
      records[entity.entityId] = statusWith('INVALID', 0, issues);
      counts.INVALID += 1;
      continue;
    }

    // Temporal fields.
    const inception = entry ? parseEraYear(entry.inception) : null;
    const dissolution = entry ? parseEraYear(entry.dissolution) : null;
    if (entry && entry.inception !== null && inception === null) {
      issues.push({
        code: 'malformed_date',
        severity: 'warning',
        message: `Unparseable inception "${entry.inception}"`,
        detail: { current: entry.inception },
      });
    }
    if (entry && entry.dissolution !== null && dissolution === null) {
      issues.push({
        code: 'malformed_date',
        severity: 'warning',
        message: `Unparseable dissolution "${entry.dissolution}"`,
        detail: { current: entry.dissolution },
      });
    }
    if (inception !== null && dissolution !== null && inception > dissolution) {
      issues.push({
        code: 'inception_after_dissolution',
        severity: 'error',
        message: `Inception ${entry!.inception} after dissolution ${entry!.dissolution}`,
        detail: { current: entry!.inception, conflicting: entry!.dissolution },
      });
      records[entity.entityId] = statusWith('CONFLICT', 0.2, issues);
      counts.CONFLICT += 1;
      continue;
    }

    // Claim consistency (only when the knowledge entry exists).
    if (entry) {
      const claimLists: Array<[string, string]> = [
        ['capitals', 'P36'],
        ['predecessors', 'P155'],
        ['successors', 'P1366'],
      ];
      for (const [listName] of claimLists) {
        const refs = entry[listName as keyof typeof entry] as Array<{
          wikidataId: string | null;
        }>;
        const qids = refs
          .map((r) => r.wikidataId)
          .filter((q): q is string => q !== null);
        if (new Set(qids).size !== qids.length) {
          issues.push({
            code: 'duplicate_claims',
            severity: 'warning',
            message: `Duplicate QIDs inside ${listName}`,
          });
        }
      }
      if (entry.wikidataId) {
        const predQids = entry.predecessors.map((r) => r.wikidataId);
        const succQids = new Set(entry.successors.map((r) => r.wikidataId));
        if (
          predQids.includes(entry.wikidataId) ||
          succQids.has(entry.wikidataId)
        ) {
          issues.push({
            code: 'self_reference_claim',
            severity: 'error',
            message: 'Entity lists itself as predecessor or successor',
            detail: { current: entry.wikidataId },
          });
          records[entity.entityId] = statusWith('CONFLICT', 0.2, issues);
          counts.CONFLICT += 1;
          continue;
        }
        const overlap = predQids.filter((q) => q !== null && succQids.has(q));
        if (overlap.length > 0) {
          issues.push({
            code: 'pred_succ_overlap',
            severity: 'warning',
            message: 'Same QID claimed as both predecessor and successor',
            detail: { current: overlap },
          });
        }
      }
    }

    // Status assignment: registry match status carries through.
    let status: ValidationStatus;
    let confidence: number;
    if (entity.matchStatus === 'confirmed') {
      status = 'VALIDATED';
      confidence = Math.min(entity.matchConfidence ?? 1, 1);
      if (entry && entry.inception === null && entry.dissolution === null) {
        issues.push({
          code: 'missing_temporal_fields',
          severity: 'info',
          message:
            'Confirmed entity without inception/dissolution (warning only)',
        });
      }
    } else if (entity.matchStatus === 'probable') {
      status = 'PROBABLE';
      confidence = Math.min(entity.matchConfidence ?? 0.65, 1);
    } else if (entity.matchStatus === 'ambiguous') {
      status = 'AMBIGUOUS';
      confidence = entity.matchConfidence ?? 0.3;
      issues.push({
        code: 'ambiguous_match',
        severity: 'warning',
        message: 'Ambiguous match — both candidates kept, nothing decided',
      });
    } else {
      // matched QID but registry says unmatched — data inconsistency.
      status = 'UNKNOWN';
      confidence = 0.2;
      issues.push({
        code: 'status_qid_mismatch',
        severity: 'warning',
        message: 'Registry has a QID but match status is unmatched',
      });
    }
    records[entity.entityId] = statusWith(status, confidence, issues);
    counts[status] += 1;
  }

  return { records, counts };
}
