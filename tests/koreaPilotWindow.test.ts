/**
 * WO Korea-1500 — query-window regression (§5 of the work order).
 *
 * Reads the fixed comparison table from disk and runs the SAME filter the
 * panel uses. The work order's expectation is exact: the 1500 window selects
 * two cases, the 1500–1599 window selects five, and the 1636–1637 war stays
 * outside both.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  CENTURY_1500_1599,
  YEAR_1500,
  coverageOf,
  countWindow,
  queryWindow,
} from '../src/history/window';
import type { LedgerInterval, RecordKind } from '../src/history/window';

const FIXTURES_PATH = 'data/research/pilot-korea-1500/fixtures/fixed-sample.json';

interface FixtureEvent extends LedgerInterval {
  event_id: string;
  kind: RecordKind;
  label: string;
  start_year: number | null;
  end_year: number | null;
  precision: LedgerInterval['precision'];
  end_precision?: LedgerInterval['precision'] | null;
}

interface FixtureFile {
  events: FixtureEvent[];
  expectations: {
    case: string;
    record_ids: string[];
    year_1500: string;
    century: string;
  }[];
}

const fixtures = JSON.parse(readFileSync(FIXTURES_PATH, 'utf8')) as FixtureFile;

const windowRecords = fixtures.events.map((event) => ({
  recordId: event.event_id,
  kind: event.kind,
  startYear: event.start_year,
  endYear: event.end_year,
  precision: event.precision,
  endPrecision: event.end_precision ?? null,
}));

describe('fixed comparison table (work order §5)', () => {
  it('selects exactly two cases for the 1500 window', () => {
    const yearMatches = new Set(
      queryWindow(windowRecords, YEAR_1500).matches.map((match) => match.record.recordId),
    );
    const includedCases = fixtures.expectations.filter((expectation) =>
      expectation.record_ids.some((id) => yearMatches.has(id)),
    );
    expect(includedCases.map((entry) => entry.case).sort()).toEqual([
      'biyungsa-office',
      'yeonsangun-reign',
    ]);
  });

  it('selects exactly five cases for the 1500–1599 window', () => {
    const centuryMatches = new Set(
      queryWindow(windowRecords, CENTURY_1500_1599).matches.map(
        (match) => match.record.recordId,
      ),
    );
    const includedCases = fixtures.expectations.filter((expectation) =>
      expectation.record_ids.some((id) => centuryMatches.has(id)),
    );
    expect(includedCases.map((entry) => entry.case).sort()).toEqual([
      'biyungsa-office',
      'imjin-war-1592-1598',
      'jungjong-coup-1506',
      'sinjeung-donggukyeojiseungnam-1530',
      'yeonsangun-reign',
    ]);
  });

  it('honours every per-case expectation from the file', () => {
    const yearMatches = new Set(
      queryWindow(windowRecords, YEAR_1500).matches.map((match) => match.record.recordId),
    );
    const centuryMatches = new Set(
      queryWindow(windowRecords, CENTURY_1500_1599).matches.map(
        (match) => match.record.recordId,
      ),
    );
    for (const expectation of fixtures.expectations) {
      const expectedYear = expectation.year_1500 === 'included';
      const expectedCentury = expectation.century === 'included';
      expect(
        expectation.record_ids.some((id) => yearMatches.has(id)),
        `${expectation.case} in 1500`,
      ).toBe(expectedYear);
      expect(
        expectation.record_ids.some((id) => centuryMatches.has(id)),
        `${expectation.case} in 1500–1599`,
      ).toBe(expectedCentury);
    }
  });

  it('shows the institution as one installation row plus two further rows', () => {
    const century = queryWindow(windowRecords, CENTURY_1500_1599);
    const biyungsa = century.matches.filter((match) =>
      match.record.recordId.startsWith('kv:fix:biyungsa'),
    );
    expect(biyungsa.map((match) => match.role)).toEqual([
      'OCCURRENCE',
      'ONGOING_STATE',
      'OCCURRENCE',
    ]);
    // Display rows and unique families are reported separately (§4).
    const counts = countWindow(century, (record) =>
      record.recordId.startsWith('kv:fix:biyungsa') ? 'biyungsa' : record.recordId,
    );
    expect(counts.displayRows).toBe(century.matches.length);
    expect(counts.uniqueRecords).toBeLessThanOrEqual(counts.displayRows);
  });

  it('keeps the 1636–1637 war out of both windows', () => {
    const war = windowRecords.find((record) =>
      record.recordId.includes('manchu-invasion'),
    );
    expect(war).toBeDefined();
    expect(coverageOf(war!, 1500)).toBeNull();
    expect(coverageOf(war!, 1599)).toBeNull();
    expect(coverageOf(war!, 1636)).not.toBeNull();
  });
});

describe('window semantics (§4 of the work order)', () => {
  it('never promotes an undated record into a year', () => {
    expect(
      coverageOf(
        {
          recordId: 'undated',
          kind: 'OCCURRENCE',
          startYear: null,
          endYear: null,
          precision: 'UNKNOWN',
          endPrecision: null,
        },
        1500,
      ),
    ).toBeNull();
  });

  it('keeps an occurrence without an end year to its start year', () => {
    const record = {
      recordId: 'instant',
      kind: 'OCCURRENCE' as const,
      startYear: 1500,
      endYear: null,
      precision: 'YEAR' as const,
      endPrecision: null,
    };
    expect(coverageOf(record, 1500)).not.toBeNull();
    expect(coverageOf(record, 1501)).toBeNull();
  });

  it('leaves an ongoing state with no end date open and says so', () => {
    const record = {
      recordId: 'open',
      kind: 'ONGOING_STATE' as const,
      startYear: 1543,
      endYear: null,
      precision: 'YEAR' as const,
      endPrecision: null,
    };
    const coverage = coverageOf(record, 1599);
    expect(coverage?.openEnd).toBe(true);
    expect(coverage?.reason).toContain('no end date stated');
  });

  it('flags a century-precision row as approximate instead of fixing a year', () => {
    const record = {
      recordId: 'century',
      kind: 'ONGOING_STATE' as const,
      startYear: 1500,
      endYear: 1599,
      precision: 'CENTURY' as const,
      endPrecision: 'CENTURY' as const,
    };
    const coverage = coverageOf(record, 1530);
    expect(coverage?.approximate).toBe(true);
    expect(coverage?.reason).toContain('CENTURY');
  });

  it('lists excluded records with the reason the filter rejected them', () => {
    const result = queryWindow(
      [
        {
          recordId: 'future',
          kind: 'OCCURRENCE' as const,
          startYear: 1592,
          endYear: 1598,
          precision: 'RANGE' as const,
          endPrecision: 'RANGE' as const,
        },
      ],
      YEAR_1500,
    );
    expect(result.matches).toEqual([]);
    expect(result.excluded[0]?.reason).toContain('does not intersect');
  });
});
