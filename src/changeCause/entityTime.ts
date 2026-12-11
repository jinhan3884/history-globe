/**
 * WO-N4 — Entity + Year runtime service.
 *
 * The primary narrative context is Entity + Year (a historical interval),
 * not a selected K2 change. This service loads the per-entity context index
 * (data/research/entity-time/<slug>/index.json), resolves the context whose
 * interval brackets a selected year, and exposes the approved narrative.
 *
 * Fallback tiers (never a bare empty state for a valid entity):
 *   1. approved context narrative (verification passed)
 *   2. unverified/preliminary context narrative (labelled)
 *   3. deterministic change-level narrative (existing N2 layer)
 *   4. research-pending state
 */

export interface EntityTimeContextSummary {
  context_id: string;
  from: number;
  to: number;
  classification: 'HISTORICAL_TRANSITION' | 'DATASET_BOUNDARY';
  headline: string | null;
  narrative_text: string | null;
  data_note: string | null;
  verification_passed: boolean;
  completion_status: string | null;
}

export interface EntityTimeIndex {
  version: number;
  entity_id: string;
  entity_name: string;
  contexts: EntityTimeContextSummary[];
}

export interface EmptyEntityTimeIndex {
  version: 0;
  entity_id: string;
  entity_name: string;
  contexts: [];
}

const indexCache = new Map<string, Promise<EntityTimeIndex | EmptyEntityTimeIndex>>();

export function entitySlug(entityId: string): string {
  return entityId.replace(/^ha:polity:/, '');
}

export function createEmptyEntityTimeIndex(
  entityId: string,
): EmptyEntityTimeIndex {
  return { version: 0, entity_id: entityId, entity_name: '', contexts: [] };
}

function isValidIndex(value: unknown): value is EntityTimeIndex {
  if (typeof value !== 'object' || value === null) return false;
  const candidate = value as Partial<EntityTimeIndex>;
  return typeof candidate.entity_id === 'string' && Array.isArray(candidate.contexts);
}

/**
 * Per-entity context index, cached per entity. Failed fetches are evicted
 * so a retry can succeed; missing index → empty index (never throws).
 */
export function loadEntityTimeIndex(
  entityId: string,
): Promise<EntityTimeIndex | EmptyEntityTimeIndex> {
  const cached = indexCache.get(entityId);
  if (cached) return cached;
  const promise = fetch(
    `/data/research/entity-time/${encodeURIComponent(entitySlug(entityId))}/index.json`,
  )
    .then(async (response): Promise<EntityTimeIndex | EmptyEntityTimeIndex> => {
      if (!response.ok) return createEmptyEntityTimeIndex(entityId);
      const parsed: unknown = await response.json();
      return isValidIndex(parsed) ? parsed : createEmptyEntityTimeIndex(entityId);
    })
    .catch((): EmptyEntityTimeIndex => {
      indexCache.delete(entityId);
      return createEmptyEntityTimeIndex(entityId);
    });
  indexCache.set(entityId, promise);
  return promise;
}

/**
 * Resolves the context owning the year under the published half-open
 * convention: interior observation years belong to the segment STARTING
 * there ([from, to)), and only the final context is closed at `to` —
 * mirroring scripts/research-n4/build-contexts.ts exactly (WO-N5 §2.1).
 * A year outside the recorded span resolves to null (the caller shows an
 * honest out-of-span state; no nearest-period substitution). No contexts →
 * null.
 */
export function resolveContextForYear(
  index: EntityTimeIndex | EmptyEntityTimeIndex,
  year: number | null,
): EntityTimeContextSummary | null {
  const contexts = index.contexts;
  if (contexts.length === 0) return null;
  if (year === null) return contexts[contexts.length - 1]!;
  for (let i = 0; i < contexts.length; i++) {
    const context = contexts[i]!;
    const isLast = i === contexts.length - 1;
    if (year >= context.from && (year < context.to || (isLast && year <= context.to))) {
      return context;
    }
  }
  return null;
}

/** True when the context carries an approved (verification-passed) account. */
export function hasApprovedNarrative(
  context: EntityTimeContextSummary | null,
): boolean {
  return !!context?.narrative_text && context.verification_passed === true;
}
