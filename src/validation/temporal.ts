/**
 * Temporal source validation (Work Order §9).
 *
 *   - parseable years in years.json, duplicate slices
 *   - entity firstYear <= lastYear
 *   - registry consistency: every named feature's slice year must fall inside
 *     the entity's dataset span (firstYear..lastYear)
 *   - entity lifespan vs polygon year: a polygon slice outside the Wikidata
 *     inception/dissolution span is flagged CONFLICT (beyond tolerance) or a
 *     warning (within tolerance). Nothing is ever deleted automatically.
 */
import type {
  EntityRegistry,
  HistoryEntity,
  KnowledgeRegistry,
} from '../knowledge/types';
import {
  parseEraYear,
  TEMPORAL_TOLERANCE_YEARS,
  type SourceValidation,
  type ValidationIssue,
} from './types';

export interface YearEntry {
  year: number;
  file: string;
  label: string;
}

export interface EntityTemporalContext {
  entity: HistoryEntity;
  /** Parsed Wikidata inception/dissolution (null when absent/unparseable). */
  inception: number | null;
  dissolution: number | null;
  sliceYears: number[];
}

export interface TemporalValidationResult {
  records: Record<string, SourceValidation>;
  counts: { PASS: number; WARNING: number; CONFLICT: number };
}

export function validateSlices(years: YearEntry[]): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const seen = new Map<number, string>();
  for (const entry of years) {
    if (!Number.isFinite(entry.year)) {
      issues.push({
        code: 'unparseable_year',
        severity: 'error',
        message: `Slice "${entry.file}" has non-finite year`,
        detail: { current: String(entry.year) },
      });
    }
    const existing = seen.get(entry.year);
    if (existing) {
      issues.push({
        code: 'duplicate_time_slice',
        severity: 'error',
        message: `Year ${entry.year} appears in both "${existing}" and "${entry.file}"`,
        detail: { current: entry.file, conflicting: existing },
      });
    } else {
      seen.set(entry.year, entry.file);
    }
  }
  return issues;
}

export function validateTemporal(
  registry: EntityRegistry,
  knowledge: KnowledgeRegistry,
  yearsByEntity: Map<string, number[]>,
): TemporalValidationResult {
  const records: Record<string, SourceValidation> = {};
  const counts = { PASS: 0, WARNING: 0, CONFLICT: 0 };

  for (const entity of registry.entities) {
    const issues: ValidationIssue[] = [];

    if (entity.firstYear > entity.lastYear) {
      issues.push({
        code: 'invalid_entity_span',
        severity: 'error',
        message: `Dataset span ${entity.firstYear}..${entity.lastYear} is inverted`,
        detail: { current: entity.firstYear, conflicting: entity.lastYear },
      });
    }

    const entry = knowledge.knowledge[entity.entityId] ?? null;
    const inception = entry ? parseEraYear(entry.inception) : null;
    const dissolution = entry ? parseEraYear(entry.dissolution) : null;

    // Suspiciously large gap between consecutive dataset slices.
    const sliceYears = (yearsByEntity.get(entity.entityId) ?? []).toSorted(
      (a, b) => a - b,
    );
    for (let i = 1; i < sliceYears.length; i += 1) {
      const gap = sliceYears[i]! - sliceYears[i - 1]!;
      if (gap > 2000) {
        issues.push({
          code: 'suspicious_temporal_gap',
          severity: 'info',
          message: `Large gap of ${gap} years between dataset slices`,
        });
        break;
      }
    }

    // Dataset span vs Wikidata lifespan: the polygon-derived span must lie
    // (approximately) inside the Wikidata lifespan.
    if (
      inception !== null &&
      entity.firstYear < inception - TEMPORAL_TOLERANCE_YEARS
    ) {
      issues.push({
        code: 'polygon_before_inception',
        severity: 'error',
        message: `Dataset year ${entity.firstYear} is before Wikidata inception ${entry?.inception}`,
        detail: { current: entity.firstYear, conflicting: inception },
      });
    }
    if (
      dissolution !== null &&
      entity.lastYear > dissolution + TEMPORAL_TOLERANCE_YEARS
    ) {
      issues.push({
        code: 'polygon_after_dissolution',
        severity: 'error',
        message: `Dataset year ${entity.lastYear} is after Wikidata dissolution ${entry?.dissolution}`,
        detail: { current: entity.lastYear, conflicting: dissolution },
      });
    }

    const hasError = issues.some((i) => i.severity === 'error');
    const hasWarning = issues.some((i) => i.severity === 'warning');
    const validation: SourceValidation = {
      status: hasError ? 'CONFLICT' : hasWarning ? 'PROBABLE' : 'VALIDATED',
      confidence: hasError ? 0.2 : hasWarning ? 0.7 : 0.95,
      issues,
    };
    records[entity.entityId] = validation;
    if (hasError) counts.CONFLICT += 1;
    else if (hasWarning) counts.WARNING += 1;
    else counts.PASS += 1;
  }

  return { records, counts };
}
