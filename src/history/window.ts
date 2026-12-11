/**
 * WO Korea-1500 — query-window semantics (§4 of the work order).
 *
 * The pilot answers three questions about one region:
 *   ① what happened in the year 1500,
 *   ② what was in force during 1500,
 *   ③ what happened across 1500–1599.
 *
 * Those are two half-open windows — `[1500, 1501)` and `[1500, 1600)` —
 * evaluated against ledger records that already carry the date wording of
 * their source. This module is pure: it decides *membership*, never rewrites
 * a date, never guesses a missing one, and never promotes a coarse
 * expression (century, "around 1500") into a precise year.
 *
 * Vocabulary (work order §4):
 *   OCCURRENCE      an event that happened (installation, battle, purge…)
 *   ONGOING_STATE   something in force across time (a reign, a working office)
 * One institution can appear as both; the counts report unique records and
 * display rows separately.
 */

/** Precision of a date as the source states it. Never upgraded by this code. */
export type TemporalPrecision =
  | 'DAY'
  | 'MONTH'
  | 'YEAR'
  | 'RANGE'
  | 'APPROX_YEAR'
  | 'CENTURY'
  | 'UNKNOWN';

export type RecordKind = 'OCCURRENCE' | 'ONGOING_STATE';

/** The interval fields every window query needs. */
export interface LedgerInterval {
  /** First year covered (inclusive). `null` when the source gives no year. */
  startYear: number | null;
  /** Last year covered (inclusive). `null` means "not stated". */
  endYear: number | null;
  /** Precision of `startYear`. */
  precision: TemporalPrecision;
  /** Precision of `endYear`; `null` when there is no end date. */
  endPrecision: TemporalPrecision | null;
}

export interface WindowableRecord extends LedgerInterval {
  recordId: string;
  kind: RecordKind;
}

/** Half-open query window: `[from, toExclusive)`. */
export interface QueryWindow {
  from: number;
  toExclusive: number;
}

export const YEAR_1500: QueryWindow = { from: 1500, toExclusive: 1501 };
export const CENTURY_1500_1599: QueryWindow = {
  from: 1500,
  toExclusive: 1600,
};

export interface WindowMatch<R extends WindowableRecord> {
  record: R;
  /** Which face of the record the window shows. */
  role: RecordKind;
  /** True when the matching date is coarse (century / around). */
  approximate: boolean;
  /** True when an ongoing state has no stated end. */
  openEnd: boolean;
  /** Human-readable justification, shown in the panel's evidence tooltip. */
  reason: string;
}

export interface WindowResult<R extends WindowableRecord> {
  window: QueryWindow;
  matches: WindowMatch<R>[];
  excluded: { record: R; reason: string }[];
}

/** Last year inside the window (windows are half-open). */
export function lastYearOf(window: QueryWindow): number {
  return window.toExclusive - 1;
}

function isCoarse(precision: TemporalPrecision): boolean {
  return precision === 'APPROX_YEAR' || precision === 'CENTURY';
}

/**
 * Does the record cover `year`, and as which face?
 *
 * - Undated records are never matched, in any window (work order §4:
 *   "연도가 불명확한 사건을 1500년 발생으로 넣지 않는다").
 * - An occurrence without an end year covers exactly its start year.
 * - An ongoing state without an end year stays open — precision preserved,
 *   never closed with an invented date.
 */
export function coverageOf(
  record: WindowableRecord,
  year: number,
): Omit<WindowMatch<WindowableRecord>, 'record'> | null {
  const start = record.startYear;
  if (start === null || record.precision === 'UNKNOWN') return null;

  const coarseStart = isCoarse(record.precision);
  if (record.kind === 'ONGOING_STATE') {
    const end = record.endYear;
    if (year < start) return null;
    if (end === null) {
      return {
        role: 'ONGOING_STATE',
        approximate: coarseStart,
        openEnd: true,
        reason: `In force from ${start}; no end date stated (${record.precision}).`,
      };
    }
    if (year > end) return null;
    return {
      role: 'ONGOING_STATE',
      approximate: coarseStart || isCoarse(record.endPrecision ?? 'UNKNOWN'),
      openEnd: false,
      reason: `In force ${start}–${end} (${record.precision}).`,
    };
  }

  const end = record.endYear ?? start;
  if (year < start || year > end) return null;
  return {
    role: 'OCCURRENCE',
    approximate: coarseStart || isCoarse(record.endPrecision ?? 'UNKNOWN'),
    openEnd: false,
    reason:
      end === start
        ? `Dated to ${start} (${record.precision}).`
        : `Spans ${start}–${end} (${record.precision}).`,
  };
}

/**
 * Last year the record can cover, for window intersection. An occurrence
 * without an end year covers only its start year; an ongoing state without
 * an end year is open-ended.
 */
function spanEnd(record: WindowableRecord): number {
  if (record.endYear !== null) return record.endYear;
  return record.kind === 'ONGOING_STATE' ? Infinity : (record.startYear ?? -Infinity);
}

/** Every record intersecting the window, with its role in that window. */
export function queryWindow<R extends WindowableRecord>(
  records: readonly R[],
  window: QueryWindow,
): WindowResult<R> {
  const last = lastYearOf(window);
  const matches: WindowMatch<R>[] = [];
  const excluded: { record: R; reason: string }[] = [];

  for (const record of records) {
    if (record.startYear === null || record.precision === 'UNKNOWN') {
      excluded.push({ record, reason: 'No dated interval in the source.' });
      continue;
    }
    const start = Math.max(window.from, record.startYear);
    const end = Math.min(last, spanEnd(record));
    if (start > end) {
      excluded.push({
        record,
        reason: `Interval ${record.startYear}${
          record.endYear === null ? '' : `–${record.endYear}`
        } does not intersect [${window.from}, ${window.toExclusive}).`,
      });
      continue;
    }
    const coverage = coverageOf(record, start);
    if (coverage === null) {
      excluded.push({ record, reason: 'No dated interval in the source.' });
      continue;
    }
    matches.push({ record, ...coverage });
  }

  return { window, matches, excluded };
}

/**
 * Unique-record and display-row counts (work order §6). Callers group
 * matches by family (e.g. an institution's installation + operation +
 * abolition rows) and pass `familyOf` to collapse them.
 */
export function countWindow<R extends WindowableRecord>(
  result: WindowResult<R>,
  familyOf: (record: R) => string,
): { displayRows: number; uniqueFamilies: number; uniqueRecords: number } {
  const families = new Set<string>();
  const records = new Set<string>();
  for (const match of result.matches) {
    families.add(familyOf(match.record));
    records.add(match.record.recordId);
  }
  return {
    displayRows: result.matches.length,
    uniqueFamilies: families.size,
    uniqueRecords: records.size,
  };
}
