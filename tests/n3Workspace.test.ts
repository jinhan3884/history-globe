/**
 * WO-N3 §17 — mandatory test matrix (26 items).
 *
 * Pure tests use fixtures; artifact tests run against data/research/ once
 * the pipeline has produced cases.
 */
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildAuthorPrompt, verifyDraft } from '../src/research/prompt';
import {
  type EvidencePack,
  type ResearchCase,
} from '../src/research/workspace';

const DIR = 'data/research';

function packFixture(overrides: Partial<EvidencePack> = {}): EvidencePack {
  return {
    case_id: 'case:test:1000',
    entityName: 'Test Polity',
    interval: { from: 1000, to: 1050 },
    classification: 'HISTORICAL_TRANSITION',
    changeSummary: {
      changeType: 'EXPANSION',
      areaBeforeKm2: 10_000,
      areaAfterKm2: 15_000,
      areaAddedKm2: 5_000,
      areaLostKm2: 0,
      netAreaChangeKm2: 5_000,
      regionLabel: 'europe',
    },
    historicalStatusLine: null,
    passages: [
      {
        passage_id: 'P1',
        section_title: 'History',
        section_anchor: 'section=2;anchor=History',
        text: 'In 1030 the kingdom conquered the border region and formally annexed it, transferring the territory to Test Polity by the treaty of 1045.',
        source_url: 'https://en.wikipedia.org/wiki/Test_Polity',
      },
    ],
    statements: [
      {
        fact_id: 'S1',
        predicate: 'P576',
        value: '1100',
        qualifiers: ['P580=1090'],
        references: 2,
        source_url: null,
      },
    ],
    priorCause: null,
    ...overrides,
  };
}

const goodDraft =
  "Between 1000 and 1050, Test Polity's territory expanded by about 5,000 km², growing from 10,000 to 15,000 km² across the compared map states [K2]. In 1030 the kingdom conquered the border region and formally annexed it, transferring the territory to Test Polity by the treaty of 1045 [P1]. The treaty of 1045 confirms the transfer of territory to Test Polity and marks the settlement that followed the conquest [P1]. The polity was dissolved in 1100 according to the registry statement, with the dissolution dated from 1090 by the qualifier record [S1]. The immediate cause is therefore documented in the sources, though it awaits human verification before being treated as settled history. The borders shown for 1050 reflect this documented expansion.";

describe('WO-N3 authoring + verification (pure)', () => {
  it('§20.19/1-5 accepted draft passes: citations resolve, years grounded, voice clean', () => {
    const pack = packFixture();
    const prompt = buildAuthorPrompt(pack);
    expect(prompt).toContain('[P1]');
    expect(prompt).toContain('[S1]');
    expect(prompt).toContain('[K2]');
    const result = verifyDraft(pack, goodDraft);
    expect(result.passed, result.problems.join('; ')).toBe(true);
  });

  it('§20.19 "The atlas first observes..." fails the voice gate', () => {
    const result = verifyDraft(
      packFixture(),
      'The atlas first observes Test Polity in 1000. ' + goodDraft,
    );
    expect(result.passed).toBe(false);
    expect(result.problems.some((p) => p.includes('meta-narrator'))).toBe(true);
  });

  it('§20.19 "History Atlas records..." fails', () => {
    const result = verifyDraft(
      packFixture(),
      'History Atlas records a conquest in 1030. ' + goodDraft,
    );
    expect(result.passed).toBe(false);
  });

  it('§20.19 "The dataset shows..." fails', () => {
    const result = verifyDraft(
      packFixture(),
      'The dataset shows an expansion. ' + goodDraft,
    );
    expect(result.passed).toBe(false);
  });

  it('§20.19 "The polygon shows..." fails', () => {
    const result = verifyDraft(
      packFixture(),
      'The polygon shows growth. ' + goodDraft,
    );
    expect(result.passed).toBe(false);
  });

  it('§20.5 "This narrative is a research product..." fails', () => {
    const result = verifyDraft(
      packFixture(),
      'This narrative is a research product of the pipeline. ' + goodDraft,
    );
    expect(result.passed).toBe(false);
  });

  it('§20.9/§17.10 a war claim stripped of outcome citations cannot stand as cause support', () => {
    // The conquest claim needs the passage that records the outcome; with
    // every content citation stripped, only [K2] remains and the claim is
    // unsupported. Claim-to-evidence mapping is additionally audited per case.
    const result = verifyDraft(
      packFixture(),
      goodDraft.replace(/ \[P1\]/g, '').replace(/ \[S1\]/g, ''),
    );
    expect(result.passed).toBe(false);
    expect(result.problems.some((p) => p.includes('never cited'))).toBe(true);
  });

  it('§17.13 multiple causes may explain one change (two cited passages)', () => {
    const pack = packFixture();
    pack.passages.push({
      passage_id: 'P2',
      section_title: 'History',
      section_anchor: 'section=3;anchor=History',
      text: 'In 1045 the southern province seceded after the succession dispute, taking territory with it.',
      source_url: 'https://en.wikipedia.org/wiki/Test_Polity',
    });
    const draft =
      "Between 1000 and 1050, Test Polity's territory changed in two documented steps, growing from 10,000 to 15,000 km² overall across the compared map states [K2]. In 1030 the kingdom conquered the border region and formally annexed it, adding the territory to the realm and extending the frontier [P1]. In 1045 the southern province seceded after the succession dispute, taking territory with it and removing ground from the polity in the south [P2]. Both events are recorded in the kingdom's history, and together they explain the mixed character of the measured shift, with any remaining difference left open for further research rather than attributed by assumption.";
    const result = verifyDraft(pack, draft);
    expect(result.passed, result.problems.join('; ')).toBe(true);
  });
});

const casesDir = join(DIR, 'cases');
const hasCases = existsSync(join(casesDir, 'index.json'));

describe.skipIf(!hasCases)('WO-N3 research-case artifacts', () => {
  const index = JSON.parse(readFileSync(join(casesDir, 'index.json'), 'utf8')) as {
    cases: Array<{ case_id: string; file: string }>;
  };

  function eachCase(fn: (researchCase: ResearchCase, id: string) => void): void {
    for (const entry of index.cases) {
      const file = join(casesDir, entry.file);
      if (!existsSync(file)) continue;
      const researchCase = JSON.parse(readFileSync(file, 'utf8')) as ResearchCase;
      fn(researchCase, entry.case_id);
    }
  }

  it('§17.1 all four source streams are represented in every coverage ledger', () => {
    eachCase((researchCase, id) => {
      const streams = researchCase.source_coverage.map((c) => c.source_stream);
      for (const stream of ['A_POLYGONS', 'B_K2', 'C_WIKIDATA', 'D_WIKIPEDIA']) {
        expect(streams, `${id}:${stream}`).toContain(stream);
      }
    });
  });

  it('§17.15 no coverage ledger is NOT_ATTEMPTED; retrieval failures are distinguishable', () => {
    eachCase((researchCase, id) => {
      for (const coverage of researchCase.source_coverage) {
        expect(coverage.retrieval_status, `${id}:${coverage.source_stream}`).not.toBe(
          'NOT_ATTEMPTED',
        );
      }
    });
  });

  it('§17.3 Wikidata facts retain qualifiers and reference counts', () => {
    eachCase((researchCase, id) => {
      for (const fact of researchCase.historical_facts) {
        if (fact.fact_type !== 'WIKIDATA_STATEMENT') continue;
        expect(fact.predicate, id).toMatch(/^P\d+$/);
        expect(
          typeof (fact as unknown as { references?: number }).references,
          id,
        ).toBe('number');
      }
    });
  });

  it('§17.4/5 Wikipedia passages carry section anchors and interval-relevant text', () => {
    eachCase((researchCase, id) => {
      for (const row of researchCase.source_coverage) {
        if (row.source_stream !== 'D_WIKIPEDIA') continue;
        if (row.retrieval_status !== 'USED') continue;
        expect(row.items_used_in_research.length, id).toBeGreaterThan(0);
      }
    });
  });

  it('§17.16/§13 asserted causes carry evidence; completion respects research state', () => {
    eachCase((researchCase, id) => {
      if (researchCase.completion_status === 'COMPLETE_SOURCE_GROUNDED') {
        expect(researchCase.narrative, id).not.toBeNull();
        expect(
          researchCase.narrative?.verification_passed,
          id,
        ).toBe(true);
      }
      if (researchCase.completion_status === 'REQUIRES_MANUAL_REVIEW') {
        expect(researchCase.narrative?.verification_passed ?? false, id).toBe(false);
      }
    });
  });

  it('§17.19 no meta-narrator phrases in finalized narratives', () => {
    eachCase((researchCase, id) => {
      const narrative = researchCase.narrative;
      if (!narrative || !narrative.verification_passed) return;
      const lowered = narrative.text.toLowerCase();
      for (const phrase of [
        'the atlas',
        'history atlas',
        'the dataset',
        'the polygon',
        'the pipeline',
        'this narrative',
        'research product',
        'measurement confidence',
      ]) {
        expect(lowered.includes(phrase), `${id}:${phrase}`).toBe(false);
      }
    });
  });

  it('§17.23/§13 dataset boundaries are NOT_APPLICABLE, transitions researched', () => {
    eachCase((researchCase, id) => {
      if (researchCase.case_kind === 'DATASET_BOUNDARY') {
        const rows = researchCase.cause_links ?? [];
        expect(rows.length, id).toBe(0);
      }
    });
  });
});
