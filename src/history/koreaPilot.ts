/**
 * WO Korea-1500 — runtime access to the pilot payload.
 *
 * The panel reads ONE pre-built artefact (`/data/research/pilot-korea-1500/
 * payload.json`, copied at build time) and never recomputes research: the
 * window filter here is the same pure function the audit and the regression
 * tests use, so what the tests prove is what the panel shows.
 *
 * A region without a payload is not an error: the loader resolves to `null`
 * and the panel simply renders no regional section (other regions keep the
 * pre-pilot behaviour).
 */

import { CENTURY_1500_1599, YEAR_1500, queryWindow } from './window';
import type { QueryWindow, WindowMatch, WindowResult } from './window';
import type {
  EventRecord,
  KoreaPilotPayload,
  NarrativeDoc,
  SourceEntry,
} from './ledger';

const PAYLOAD_URL = '/data/research/pilot-korea-1500/payload.json';

let cached: Promise<KoreaPilotPayload | null> | null = null;

/** Loads the pilot payload once per session; `null` when absent (HTTP 404). */
export function loadKoreaPilot(): Promise<KoreaPilotPayload | null> {
  if (cached !== null) return cached;
  const promise = fetch(PAYLOAD_URL, { cache: 'no-cache' })
    .then(async (response) => {
      if (response.status === 404) return null;
      if (!response.ok) {
        throw new Error(`Pilot payload unavailable (HTTP ${response.status})`);
      }
      return (await response.json()) as KoreaPilotPayload;
    })
    .catch((error: unknown) => {
      cached = null; // allow a retry after a transient failure
      throw error;
    });
  cached = promise;
  return promise;
}

/** Test seam: drop the module-level payload cache. */
export function resetKoreaPilotCache(): void {
  cached = null;
}

/** True when the payload describes the entity the user clicked. */
export function pilotSupportsEntity(
  payload: KoreaPilotPayload | null,
  entityId: string,
): boolean {
  return payload !== null && payload.region.entityId === entityId;
}

export function pilotWindows(payload: KoreaPilotPayload): QueryWindow[] {
  if (payload.region.windows.length === 0) return [YEAR_1500, CENTURY_1500_1599];
  return payload.region.windows.map((window) => ({
    from: window.from,
    toExclusive: window.toExclusive,
  }));
}

/** Rows in a window, with role, precision flags and the reason per row. */
export function pilotRows(
  payload: KoreaPilotPayload,
  window: QueryWindow,
): WindowResult<EventRecord> {
  return queryWindow(payload.records, window);
}

export function pilotNarrative(
  payload: KoreaPilotPayload,
  windowLabel: string,
): NarrativeDoc | null {
  return payload.narratives.find((doc) => doc.window === windowLabel) ?? null;
}

export function pilotSource(
  payload: KoreaPilotPayload,
  sourceId: string,
): SourceEntry | null {
  return payload.sources.find((source) => source.sourceId === sourceId) ?? null;
}

export interface YearGroup {
  year: number;
  rows: WindowMatch<EventRecord>[];
}

/** Rows grouped by the year the window shows them under, oldest first. */
export function groupRowsByYear(matches: WindowMatch<EventRecord>[]): YearGroup[] {
  const groups = new Map<number, WindowMatch<EventRecord>[]>();
  for (const match of matches) {
    const year = match.record.startYear ?? 0;
    const bucket = groups.get(year);
    if (bucket === undefined) groups.set(year, [match]);
    else bucket.push(match);
  }
  return [...groups.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([year, rows]) => ({ year, rows }));
}

/**
 * How the row's date should be read. Coarse and open-ended dates say so
 * explicitly — the panel never presents them as a precise year.
 */
export function dateQualifier(match: WindowMatch<EventRecord>): string | null {
  const record = match.record;
  if (record.precision === 'UNKNOWN') return 'undated';
  if (match.openEnd) return 'no end date stated';
  if (record.precision === 'CENTURY' || record.precision === 'APPROX_YEAR') {
    return `coarse date (${record.precision.toLowerCase().replace('_', ' ')})`;
  }
  if (match.approximate) return 'approximate';
  return null;
}

/** Human label for the two faces of a record (§4: 발생 / 지속). */
export function roleLabel(match: WindowMatch<EventRecord>): string {
  return match.role === 'OCCURRENCE' ? 'Happened' : 'In force';
}
