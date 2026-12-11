/**
 * WO-UI2 — Change-cause bundle loader for the left Knowledge Panel.
 *
 * Loads the pre-built browser payload `/data/change-cause/ui-bundle.json`
 * (shape: `UiBundle` from ./types). The bundle is built by the WO-C1
 * enrichment pipeline; the panel treats it as optional context — a missing
 * or broken artifact degrades to an empty bundle, never an error.
 */

import type { EntityNarrativeChunk, NarrativeRecord, UiBundle, UiChangeRecord } from './types';

const BUNDLE_URL = '/data/change-cause/ui-bundle.json';

let bundlePromise: Promise<UiBundle> | null = null;

/** Valid, empty bundle — the graceful fallback state. */
export function createEmptyUiBundle(): UiBundle {
  return { version: 0, generatedAt: '', changesById: {}, entityChangeIds: {} };
}

function isValidBundle(value: unknown): value is UiBundle {
  if (typeof value !== 'object' || value === null) return false;
  const candidate = value as Partial<UiBundle>;
  return (
    typeof candidate.changesById === 'object' &&
    candidate.changesById !== null &&
    typeof candidate.entityChangeIds === 'object' &&
    candidate.entityChangeIds !== null
  );
}

/**
 * Browser loader for the UI bundle. Cached module-level promise (one fetch
 * per page load). On fetch/parse failure returns an empty bundle — never
 * throws, so the panel can still render Data/Sources from the ui-index.
 */
export function loadUiBundle(): Promise<UiBundle> {
  bundlePromise ??= fetch(BUNDLE_URL)
    .then(async (response): Promise<UiBundle> => {
      if (!response.ok) return createEmptyUiBundle();
      const parsed: unknown = await response.json();
      return isValidBundle(parsed) ? parsed : createEmptyUiBundle();
    })
    .catch((): UiBundle => createEmptyUiBundle());
  return bundlePromise;
}

/** Record for a change id, or null when the change is not enriched. */
export function getChangeRecord(
  bundle: UiBundle,
  changeId: string,
): UiChangeRecord | null {
  return bundle.changesById[changeId] ?? null;
}

/** Ordered (by fromTime) enriched change ids for an entity; empty if none. */
export function getEntityChangeIds(
  bundle: UiBundle,
  entityId: string,
): string[] {
  return bundle.entityChangeIds[entityId] ?? [];
}

// ---------------------------------------------------------------------------
// Per-entity narrative chunks (WO-C1-HF1) — every displayable change has a
// narrative record; chunks are fetched lazily per entity and cached.
// ---------------------------------------------------------------------------

const chunkCache = new Map<string, Promise<EntityNarrativeChunk | null>>();

function entitySlug(entityId: string): string {
  return entityId.replace(/^ha:polity:/, '');
}

function isValidChunk(value: unknown): value is EntityNarrativeChunk {
  if (typeof value !== 'object' || value === null) return false;
  const candidate = value as Partial<EntityNarrativeChunk>;
  return (
    typeof candidate.entityId === 'string' && Array.isArray(candidate.narratives)
  );
}

/**
 * Narrative chunk for one entity, or null on any failure. Cached per entity;
 * failed fetches are evicted so a retry can succeed.
 */
export function loadEntityNarrativeChunk(
  entityId: string,
): Promise<EntityNarrativeChunk | null> {
  const cached = chunkCache.get(entityId);
  if (cached) return cached;
  const promise = fetch(
    `/data/change-cause/narratives/${encodeURIComponent(entitySlug(entityId))}.json`,
  )
    .then(async (response): Promise<EntityNarrativeChunk | null> => {
      if (!response.ok) return null;
      const parsed: unknown = await response.json();
      return isValidChunk(parsed) ? parsed : null;
    })
    .catch((): EntityNarrativeChunk | null => {
      chunkCache.delete(entityId);
      return null;
    });
  chunkCache.set(entityId, promise);
  return promise;
}

/** Narrative record for a change; bundle first, then the entity chunk. */
export async function getNarrativeForChange(
  bundle: UiBundle,
  entityId: string,
  changeId: string,
): Promise<NarrativeRecord | null> {
  const bundled = bundle.changesById[changeId]?.narrative;
  if (bundled) {
    return {
      narrative_id: bundled.narrativeId,
      change_id: changeId,
      narrative_mode: bundled.narrativeMode,
      classification: bundled.classification,
      headline: bundled.headline,
      summary_text: bundled.summaryText,
      data_note: bundled.dataNote,
      generated_from_record_ids: [],
      source_evidence_ids: bundle.changesById[changeId]?.sources.map(
        (source) => source.evidenceId,
      ) ?? [],
      cause_status: bundled.causeStatus,
      research_status: bundled.researchStatus,
      driver_status:
        bundle.changesById[changeId]?.driver?.driverStatus ?? null,
      verification_status: bundled.verificationStatus,
      word_count: bundled.wordCount,
    };
  }
  const chunk = await loadEntityNarrativeChunk(entityId);
  return (
    chunk?.narratives.find((record) => record.change_id === changeId) ?? null
  );
}
