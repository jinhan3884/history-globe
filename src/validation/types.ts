/**
 * Source Data Validation & Quality Gate v0.1 — status model.
 *
 * Statuses classify data QUALITY and MATCHING reliability, never the
 * probability of historical truth (Work Order §4/§5):
 *
 *   VALIDATED  passes every automated check
 *   PROBABLE   core checks pass, residual uncertainty (e.g. `probable` match)
 *   AMBIGUOUS  more than one entity/source interpretation is possible
 *   CONFLICT   two sources contradict each other
 *   INVALID    hard format/geometry/time error
 *   UNMATCHED  no external entity/source match exists
 *   UNKNOWN    not enough information to judge
 *
 * Derivation eligibility (Work Order §13) and confidence propagation
 * (Work Order §14) live here so every validator shares one policy.
 */

export type ValidationStatus =
  | 'VALIDATED'
  | 'PROBABLE'
  | 'AMBIGUOUS'
  | 'CONFLICT'
  | 'INVALID'
  | 'UNMATCHED'
  | 'UNKNOWN';

export type DerivationEligibility =
  'ALLOWED' | 'ALLOWED_WITH_WARNING' | 'BLOCKED';

export type SourceName =
  'wikidata' | 'wikipedia' | 'polygon' | 'temporal' | 'cross_source';

export interface ValidationIssue {
  code: string;
  severity: 'info' | 'warning' | 'error';
  message: string;
  /** Machine-readable detail for review tooling (current vs conflicting value). */
  detail?: Record<string, unknown>;
}

export interface SourceValidation {
  status: ValidationStatus;
  /** 0–1 data-quality/matching confidence; not a probability of truth. */
  confidence: number;
  issues: ValidationIssue[];
}

export interface EntityValidationRecord {
  entityId: string;
  overallStatus: ValidationStatus;
  confidence: number;
  wikidata: SourceValidation;
  wikipedia: SourceValidation;
  polygon: SourceValidation;
  temporal: SourceValidation;
  cross_source: SourceValidation;
  eligibility: DerivationEligibility;
  /** Minimum confidence of the sources a derivation would consume. */
  propagatedConfidence: number;
}

/** Per-axis status combination: the worst axis wins, with precedence so a
 * single hard error (INVALID) is never masked by mere ambiguity. */
const STATUS_SEVERITY: Record<ValidationStatus, number> = {
  VALIDATED: 0,
  PROBABLE: 1,
  UNKNOWN: 2,
  UNMATCHED: 3,
  AMBIGUOUS: 4,
  CONFLICT: 5,
  INVALID: 6,
};

export function combineStatuses(
  statuses: ValidationStatus[],
): ValidationStatus {
  return statuses.reduce(
    (worst, status) =>
      STATUS_SEVERITY[status] > STATUS_SEVERITY[worst] ? status : worst,
    'VALIDATED' as ValidationStatus,
  );
}

export function combineConfidences(confidences: number[]): number {
  if (confidences.length === 0) return 0;
  return Math.min(...confidences);
}

/** Work Order §13 — derivation eligibility gate. */
export function derivationEligibility(
  status: ValidationStatus,
): DerivationEligibility {
  switch (status) {
    case 'VALIDATED':
      return 'ALLOWED';
    case 'PROBABLE':
      return 'ALLOWED_WITH_WARNING';
    default:
      // AMBIGUOUS / CONFLICT / INVALID blocked; UNMATCHED blocked for
      // external-source derivation; UNKNOWN blocked unless explicitly
      // supported (which v0.1 never asserts).
      return 'BLOCKED';
  }
}

/** Derives the overall record from the per-source results. */
export function buildEntityRecord(
  entityId: string,
  sources: {
    wikidata: SourceValidation;
    wikipedia: SourceValidation;
    polygon: SourceValidation;
    temporal: SourceValidation;
    cross_source: SourceValidation;
  },
): EntityValidationRecord {
  const all = [
    sources.wikidata,
    sources.wikipedia,
    sources.polygon,
    sources.temporal,
    sources.cross_source,
  ];
  const overallStatus = combineStatuses(all.map((s) => s.status));
  const propagatedConfidence = combineConfidences(all.map((s) => s.confidence));
  return {
    entityId,
    overallStatus,
    confidence: propagatedConfidence,
    ...sources,
    eligibility: derivationEligibility(overallStatus),
    propagatedConfidence,
  };
}

/** True when downstream derived knowledge may consume this record. */
export function isDerivationAllowed(record: EntityValidationRecord): boolean {
  return record.eligibility !== 'BLOCKED';
}

/** Human-readable reason a record is blocked; null when allowed. */
export function derivationBlockReason(
  record: EntityValidationRecord,
): string | null {
  if (record.eligibility !== 'BLOCKED') return null;
  switch (record.overallStatus) {
    case 'AMBIGUOUS':
      return 'AMBIGUOUS entity interpretation — resolve via overrides before deriving';
    case 'CONFLICT':
      return 'unresolved cross-source CONFLICT';
    case 'INVALID':
      return 'source record is INVALID';
    case 'UNMATCHED':
      return 'UNMATCHED — external-source derivation requires a resolved entity';
    default:
      return 'UNKNOWN — derivation blocked unless explicitly supported';
  }
}

/**
 * Gate R8 — hard guard for derived-fact creation. Throws instead of
 * returning so a caller cannot silently ignore a blocked source.
 */
export function assertDerivationAllowed(record: EntityValidationRecord): void {
  const reason = derivationBlockReason(record);
  if (reason) {
    throw new Error(
      `Derivation blocked for ${record.entityId} (${record.overallStatus}): ${reason}`,
    );
  }
}

/** Shared temporal tolerance (matches matchScore.ts TEMPORAL_TOLERANCE_YEARS). */
export const TEMPORAL_TOLERANCE_YEARS = 150;

/** Parses Wikidata-era strings produced by build-knowledge.ts ('NNN BC'/'NNN CE'). */
export function parseEraYear(value: string | null): number | null {
  if (value === null) return null;
  const m = value.trim().match(/^(\d+)\s*(BC|CE|AD)?$/i);
  if (!m) return null;
  const n = parseInt(m[1]!, 10);
  if (!Number.isFinite(n)) return null;
  const era = m[2]?.toUpperCase();
  return era === 'BC' ? -n : n;
}

/** Deterministic 32-bit hash over a string (FNV-1a) for dedup/QA sampling. */
export function fnv1a(input: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash >>> 0;
}
