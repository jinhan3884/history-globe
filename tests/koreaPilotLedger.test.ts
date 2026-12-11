/**
 * WO Korea-1500 — ledger integrity, checked against the artefacts on disk.
 *
 * These assertions are the contract the panel relies on: unique ids, every
 * citation resolvable, only verified rows published, and no future event
 * leaking into the 1500 window of the real data set.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { queryWindow, YEAR_1500 } from '../src/history/window';
import type { KoreaPilotLedger, KoreaPilotPayload } from '../src/history/ledger';

const read = <T>(path: string): T => JSON.parse(readFileSync(path, 'utf8')) as T;

const ledger = read<KoreaPilotLedger>('data/research/pilot-korea-1500/ledger.json');
const payload = read<KoreaPilotPayload>('data/research/pilot-korea-1500/payload.json');
const published = ledger.records.filter((record) => record.published);

describe('pilot region', () => {
  it('is the 1500 Joseon polygon resolved by the click path', () => {
    expect(ledger.region.entityId).toBe('ha:polity:korea');
    expect(ledger.region.wikidataId).toBe('Q28179');
    expect(ledger.region.clickedFeatureName).toBe('Korea');
    expect(ledger.region.sourceBoundaryYear).toBe(1500);
    expect(ledger.region.geometrySha256).toMatch(/^[0-9a-f]{64}$/);
    expect(ledger.region.windows.map((window) => window.label)).toEqual([
      '1500',
      '1500–1599',
    ]);
  });
});

describe('records', () => {
  it('have unique ids', () => {
    const ids = ledger.records.map((record) => record.recordId);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('resolve every evidence id', () => {
    const sourceIds = new Set(ledger.sources.map((source) => source.sourceId));
    const dangling: string[] = [];
    for (const record of ledger.records) {
      for (const id of record.evidenceIds) {
        if (!sourceIds.has(id)) dangling.push(`${record.recordId}→${id}`);
      }
    }
    expect(dangling).toEqual([]);
  });

  it('publish only adopted rows that carry evidence and fall in a window', () => {
    for (const record of published) {
      expect(record.reviewStatus, record.recordId).toBe('ADOPTED');
      expect(record.evidenceIds.length, record.recordId).toBeGreaterThan(0);
      const inYear = queryWindow([record], YEAR_1500).matches.length > 0;
      const inCentury =
        queryWindow([record], { from: 1500, toExclusive: 1600 }).matches.length > 0;
      expect(inYear || inCentury, record.recordId).toBe(true);
    }
  });

  it('keep records without evidence out of the payload', () => {
    const payloadIds = new Set(payload.records.map((record) => record.recordId));
    for (const record of ledger.records) {
      if (record.evidenceIds.length === 0) {
        expect(payloadIds.has(record.recordId), record.recordId).toBe(false);
      }
    }
  });

  it('show no future event inside the 1500 window', () => {
    const yearRows = queryWindow(payload.records, YEAR_1500).matches;
    expect(yearRows.length).toBeGreaterThan(0);
    for (const match of yearRows) {
      const record = match.record;
      if (record.kind === 'OCCURRENCE') {
        expect(record.startYear, record.recordId).toBe(1500);
      } else {
        expect(record.startYear, record.recordId).toBeLessThanOrEqual(1500);
      }
    }
  });

  it('give every source a usable URL and title', () => {
    for (const source of payload.sources) {
      expect(source.url.length, source.sourceId).toBeGreaterThan(0);
      expect(source.docTitle.length + source.publisher.length).toBeGreaterThan(0);
    }
  });
});

describe('payload', () => {
  it('ships exactly the published records', () => {
    expect(payload.records.map((record) => record.recordId).sort()).toEqual(
      published.map((record) => record.recordId).sort(),
    );
    expect(payload.region.entityId).toBe(ledger.region.entityId);
  });

  it('ships a source for every citation of a published row', () => {
    const shipped = new Set(payload.sources.map((source) => source.sourceId));
    for (const record of payload.records) {
      for (const id of record.evidenceIds) {
        expect(shipped.has(id), `${record.recordId}→${id}`).toBe(true);
      }
    }
  });

  it('keeps the payload smaller than the ledger', () => {
    expect(payload.records.length).toBeLessThanOrEqual(ledger.records.length);
    expect(JSON.stringify(payload).length).toBeLessThan(
      JSON.stringify(ledger).length,
    );
  });
});

describe('narratives', () => {
  it('resolves every cited claim and source', () => {
    const recordIds = new Set(ledger.records.map((record) => record.recordId));
    const sourceIds = new Set(ledger.sources.map((source) => source.sourceId));
    for (const narrative of ledger.narratives) {
      expect(narrative.sentences.length, narrative.narrativeId).toBeGreaterThan(0);
      for (const sentence of narrative.sentences) {
        expect(sentence.claimIds.length, sentence.text).toBeGreaterThan(0);
        for (const id of sentence.claimIds) {
          expect(recordIds.has(id), `${narrative.narrativeId} claim ${id}`).toBe(true);
        }
        for (const id of sentence.evidenceIds) {
          expect(sourceIds.has(id), `${narrative.narrativeId} source ${id}`).toBe(true);
        }
      }
    }
  });

  it('covers both windows with the labels the region declares', () => {
    expect(ledger.narratives.map((narrative) => narrative.window).sort()).toEqual(
      ['1500', '1500–1599'].sort(),
    );
    for (const narrative of ledger.narratives) {
      expect(narrative.verified, narrative.narrativeId).toBe(true);
      expect(narrative.coverageNote.length, narrative.narrativeId).toBeGreaterThan(40);
    }
  });
});

describe('holds', () => {
  it('records why each candidate was not published', () => {
    expect(ledger.holds.length).toBeGreaterThan(0);
    for (const hold of ledger.holds) {
      expect(hold.candidateLabel.length, hold.holdId).toBeGreaterThan(0);
      expect(hold.whyHeld.length, hold.holdId).toBeGreaterThan(10);
    }
  });
});
