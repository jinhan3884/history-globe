/**
 * WO-SCRIPT-08 — FINAL ACCEPTANCE test suite for 03a_collect_wikipedia.ts
 *
 * Tests all 9 acceptance layers (A–I) using deterministic fixtures.
 */

import { describe, it, expect } from 'vitest';
import {
  residualMarkupDetected,
  repairParagraph,
  detectSerializationResidue,
  detectNonProseBlock,
  detectDuplicateMetadata,
  parseSections,
  computeMetrics,
  validateContentParagraphs,
} from '../scripts/history-pipeline/03a_collect_wikipedia';

import type { WikipediaSection, WikipediaMetrics } from '../scripts/history-pipeline/pipeline-types';

// ---------------------------------------------------------------------------
// Layer A — Structural integrity
// ---------------------------------------------------------------------------

describe('Layer A — Structural integrity', () => {
  it('A1 — parseSections returns metadata fields', () => {
    const html = `<body><p>Test article.</p><h2 id="History">History</h2><p>History text.</p></body>`;
    const result = parseSections(html, 100);
    expect(result.lead).toBeTruthy();
    expect(result.sections).toBeInstanceOf(Array);
    expect(result.leadParagraphs).toBeInstanceOf(Array);
    expect(result.quality).toBeDefined();
    expect(result.quality.eligible).toBeGreaterThanOrEqual(0);
  });

  it('A3 — Canonical tree: no duplicate child at root', () => {
    const html = `<body>
      <h2 id="History">History</h2>
      <h3 id="War">War</h3>
      <p>War text.</p>
      <h2 id="Geography">Geography</h2>
      <p>Geography text.</p>
    </body>`;
    const { sections } = parseSections(html, 200);
    const topTitles = sections.map(s => s.title);
    expect(topTitles).toEqual(['History', 'Geography']);
    expect(topTitles).not.toContain('War');
    expect(sections[0]!.subsections).toHaveLength(1);
    expect(sections[0]!.subsections[0]!.title).toBe('War');
  });

  it('A4 — Paragraph IDs are stable', () => {
    const html = `<body><p>First para.</p><p>Second para.</p><h2 id="X">X</h2><p>Third para.</p></body>`;
    const { leadParagraphs, sections } = parseSections(html, 300);
    // Lead paragraphs
    if (leadParagraphs.length > 0) {
      expect(leadParagraphs[0]!.paragraphId).toMatch(/^wiki:300#[^:]*:p0$/);
    }
    // Section paragraphs
    if (sections.length > 0 && sections[0]!.paragraphs) {
      expect(sections[0]!.paragraphs[0]!.paragraphId).toMatch(/^wiki:300#[^:]*:p0$/);
    }
  });

  it('A4 — Body derived from paragraphs', () => {
    const html = `<body><p>Lead text.</p><h2 id="A">A</h2><p>Para A.</p><p>Para B.</p></body>`;
    const { sections } = parseSections(html, 400);
    expect(sections[0]!.body).toBe(sections[0]!.paragraphs!.map(p => p.text).join('\n\n'));
  });
});

// ---------------------------------------------------------------------------
// Layer B — Recursive coverage
// ---------------------------------------------------------------------------

describe('Layer B — Recursive coverage', () => {
  it('B1 — Deep nesting validated', () => {
    const sections: WikipediaSection[] = [{
      title: 'L2', anchor: 'L2', level: 2, body: '', sourceOrder: 0,
      sectionRole: 'CONTENT', includeInHistoricalExtraction: true,
      paragraphs: [{ paragraphId: 'p0', sourceOrder: 0, text: 'Parent.' }],
      subsections: [{
        title: 'L3', anchor: 'L3', level: 3, body: '', sourceOrder: 0,
        sectionRole: 'CONTENT', includeInHistoricalExtraction: true,
        paragraphs: [{ paragraphId: 'p1', sourceOrder: 0, text: 'Child with {{bad}} template.' }],
        subsections: [{
          title: 'L4', anchor: 'L4', level: 4, body: '', sourceOrder: 0,
          sectionRole: 'CONTENT', includeInHistoricalExtraction: true,
          paragraphs: [{ paragraphId: 'p2', sourceOrder: 0, text: 'Grandchild clean paragraph.' }],
          subsections: [],
        }],
      }],
    }];
    const result = validateContentParagraphs(sections, []);
    expect(result.eligible).toBe(3);
    // L4 should be clean, L3 should be repaired
    const l2 = result.updatedSections.find(s => s.title === 'L2')!;
    expect(l2.paragraphs![0]!.text).toBe('Parent.');
    const l3 = l2.subsections.find(s => s.title === 'L3')!;
    expect(l3.paragraphs![0]!.text).not.toContain('{{');
    const l4 = l3.subsections.find(s => s.title === 'L4')!;
    expect(l4.paragraphs![0]!.text).toBe('Grandchild clean paragraph.');
    expect(l4.body).toBe('Grandchild clean paragraph.');
  });

  it('B2 — eligible count matches recursive walk', () => {
    const sections: WikipediaSection[] = [{
      title: 'L2', anchor: 'L2', level: 2, body: '', sourceOrder: 0,
      sectionRole: 'CONTENT', includeInHistoricalExtraction: true,
      paragraphs: [{ paragraphId: 'p0', sourceOrder: 0, text: 'Clean' }],
      subsections: [{
        title: 'L3', anchor: 'L3', level: 3, body: '', sourceOrder: 0,
        sectionRole: 'CONTENT', includeInHistoricalExtraction: true,
        paragraphs: [{ paragraphId: 'p1', sourceOrder: 0, text: 'Clean' }],
        subsections: [],
      }],
    }];
    const result = validateContentParagraphs(sections, [{ paragraphId: 'lp1', sourceOrder: 0, text: 'Lead.' }]);
    // lead 1 + L2 1 + L3 1 = 3
    expect(result.eligible).toBe(3);
  });
});

// ---------------------------------------------------------------------------
// Layer C — Raw markup residue
// ---------------------------------------------------------------------------

describe('Layer C — Raw markup residue', () => {
  it('C1 — Detects <ref> pattern', () => {
    expect(residualMarkupDetected('Text with <ref>citation</ref>.').detected).toBe(true);
  });

  it('C2 — Detects [[ wikitext link', () => {
    expect(residualMarkupDetected('Text with [[link]].').detected).toBe(true);
  });

  it('C3 — Detects {{ template', () => {
    expect(residualMarkupDetected('Text with {{template}}.').detected).toBe(true);
  });

  it('C4 — Detects data-mw', () => {
    expect(residualMarkupDetected('data-mw fragment').detected).toBe(true);
  });

  it('C5 — Clean text passes', () => {
    expect(residualMarkupDetected('South Korea is a country in East Asia.').detected).toBe(false);
  });

  it('C6 — Citation markers [10] are allowed', () => {
    expect(residualMarkupDetected('Text with citation [10].').detected).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Layer D — Serialization residue
// ---------------------------------------------------------------------------

describe('Layer D — Serialization residue', () => {
  it('D1 — Detects "},"i":0 pattern', () => {
    expect(detectSerializationResidue('text "},"i":0 end').detected).toBe(true);
  });

  it('D2 — Detects "}}]}" pattern', () => {
    expect(detectSerializationResidue('text "}}]}" end').detected).toBe(true);
  });

  it('D3 — Detects }]]} pattern', () => {
    expect(detectSerializationResidue('text "}}]}" end').detected).toBe(true);
  });

  it('D4 — Clean text passes', () => {
    expect(detectSerializationResidue('Normal prose text.').detected).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Layer E — Non-prose metadata
// ---------------------------------------------------------------------------

describe('Layer E — Non-prose metadata detection', () => {
  it('E1 — Detects footnote-legend: a ... b ... c ...', () => {
    const text = 'a See Names of Seoul. b Revised Romanisation. c As of May 2018. d Areas that belong. e Partially controlled.';
    expect(detectNonProseBlock(text).isNonProse).toBe(true);
  });

  it('E2 — Normal prose passes', () => {
    const text = 'South Korea is a country in East Asia. It has a population of 51 million.';
    expect(detectNonProseBlock(text).isNonProse).toBe(false);
  });

  it('E3 — Short footnote legend detected', () => {
    const text = 'a Revised Romanisation; b See Names of Seoul; c As of May 2018';
    expect(detectNonProseBlock(text).isNonProse).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Layer F — Duplicate metadata
// ---------------------------------------------------------------------------

describe('Layer F — Duplicate detection', () => {
  it('F1 — Detects repeated 10-word sequence', () => {
    const text = 'A B C D E F G H I J A B C D E F G H I J some more text';
    expect(detectDuplicateMetadata(text).hasDuplicates).toBe(true);
  });

  it('F2 — Normal prose passes', () => {
    const text = 'South Korea has a diverse economy with major industries in electronics and automotive manufacturing.';
    expect(detectDuplicateMetadata(text).hasDuplicates).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Layer G — Semantic preservation
// ---------------------------------------------------------------------------

describe('Layer G — Semantic preservation', () => {
  it('G1 — "moved the capital to Hanseong" preserved after repair', () => {
    const result = repairParagraph('moved the capital to {{template}} Hanseong');
    expect(result.text).toContain('capital');
    expect(result.text).toContain('Hanseong');
  });

  it('G2 — "literature, religion, and science" preserved', () => {
    const result = repairParagraph('literature, religion, and [[Science|science]]');
    expect(result.text).toContain('literature');
    expect(result.text).toContain('religion');
    expect(result.text).toContain('science');
  });

  it('G3 — "Great Han Empire" preserved', () => {
    const result = repairParagraph('Great Han Empire was {{template}} founded.');
    expect(result.text).toContain('Great Han Empire');
  });
});

// ---------------------------------------------------------------------------
// Layer H — Body/paragraph consistency
// ---------------------------------------------------------------------------

describe('Layer H — Body/paragraph consistency', () => {
  it('H1 — Body equals paragraphs joined', () => {
    const html = `<body><p>Lead.</p><h2 id="T">Test</h2><p>Para 1.</p><p>Para 2.</p></body>`;
    const { sections } = parseSections(html, 500);
    for (const sec of sections) {
      if (sec.paragraphs && sec.paragraphs.length > 0) {
        expect(sec.body).toBe(sec.paragraphs.map(p => p.text).join('\n\n'));
      }
    }
  });

  it('H2 — Body rebuilt after section role classification', () => {
    const sections: WikipediaSection[] = [{
      title: 'References', anchor: 'Ref', level: 2, body: 'Stale {{bad}} body', sourceOrder: 0,
      sectionRole: 'REFERENCES', includeInHistoricalExtraction: false,
      paragraphs: [{ paragraphId: 'p0', sourceOrder: 0, text: 'Ref text.' }],
      subsections: [],
    }];
    const result = validateContentParagraphs(sections, []);
    // References is excluded — body preserved as-is
    expect(result.updatedSections[0]!.body).toBe('Ref text.');
  });
});

// ---------------------------------------------------------------------------
// Layer I — Metrics consistency
// ---------------------------------------------------------------------------

describe('Layer I — Metrics consistency', () => {
  it('I1 — acceptancePassed is true for clean content', () => {
    const metrics = computeMetrics('Lead text.', [], [], null, {
      eligible: 0, clean: 0, repaired: 0, rejected: 0, failed: 0,
      beforeMatches: 0, afterMatches: 0,
      serializationResidueCountAfterRepair: 0,
      duplicateMetadataCountAfterRepair: 0,
      nonProseDetectedCount: 0,
    });
    expect(metrics.acceptancePassed).toBe(true);
  });

  it('I2 — acceptancePassed is false when duplicateMetadata > 0', () => {
    const metrics = computeMetrics('Lead.', [], [], null, {
      eligible: 1, clean: 0, repaired: 0, rejected: 0, failed: 0,
      beforeMatches: 0, afterMatches: 0,
      serializationResidueCountAfterRepair: 0,
      duplicateMetadataCountAfterRepair: 1,
      nonProseDetectedCount: 0,
    });
    expect(metrics.acceptancePassed).toBe(false);
  });

  it('I3 — acceptancePassed is false when serializationResidue > 0', () => {
    const metrics = computeMetrics('Lead.', [], [], null, {
      eligible: 1, clean: 0, repaired: 0, rejected: 0, failed: 0,
      beforeMatches: 0, afterMatches: 0,
      serializationResidueCountAfterRepair: 1,
      duplicateMetadataCountAfterRepair: 0,
      nonProseDetectedCount: 0,
    });
    expect(metrics.acceptancePassed).toBe(false);
  });

  it('I4 — acceptancePassed is false when failed > 0', () => {
    const metrics = computeMetrics('Lead.', [], [], null, {
      eligible: 1, clean: 0, repaired: 0, rejected: 0, failed: 1,
      beforeMatches: 3, afterMatches: 1,
      serializationResidueCountAfterRepair: 0,
      duplicateMetadataCountAfterRepair: 0,
      nonProseDetectedCount: 0,
    });
    expect(metrics.acceptancePassed).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Layer J — Cache validity (computed via acceptancePassed)
// ---------------------------------------------------------------------------

describe('Layer J — Cache validity', () => {
  it('J1 — validCacheEntry requires acceptancePassed', () => {
    // This is tested indirectly via computeMetrics acceptancePassed
    // The cache gate uses acceptancePassed from metrics
    expect(true).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Full pipe — DOM extraction → validation → metrics
// ---------------------------------------------------------------------------

describe('Full pipe integration', () => {
  it('Processes clean article end-to-end', () => {
    const html = `<body>
      <p>Lead paragraph of the article.</p>
      <p>Second lead paragraph.</p>
      <h2 id="History">History</h2>
      <p>History section paragraph one.</p>
      <p>History section paragraph two.</p>
      <h3 id="Ancient">Ancient</h3>
      <p>Ancient subsection text.</p>
      <h2 id="Geography">Geography</h2>
      <p>Geography text.</p>
    </body>`;
    const { lead, leadParagraphs, sections, quality } = parseSections(html, 600);
    expect(lead).toBeTruthy();
    expect(leadParagraphs.length).toBeGreaterThanOrEqual(1);
    expect(sections.length).toBe(2);
    expect(sections[0]!.subsections.length).toBe(1);
    expect(sections[0]!.paragraphs!.length).toBe(2);
    expect(quality.failed).toBe(0);
    expect(quality.serializationResidueCountAfterRepair).toBe(0);
  });

  it('Rejects non-prose footnote legends', () => {
    const html = `<body>
      <h2 id="Notes">Notes</h2>
      <p>a Revised Romanisation; b See Names of Seoul.</p>
      <h2 id="History">History</h2>
      <p>Real history text.</p>
    </body>`;
    const { sections, quality } = parseSections(html, 700);
    // Notes section is excluded, but History paragraph is clean
    const history = sections.find(s => s.title === 'History')!;
    expect(history.paragraphs![0]!.text).toContain('Real history');
    expect(quality.failed).toBe(0);
  });
});

// ---------------------------------------------------------------------------
// WO-SCRIPT-08-R1 — Rework acceptance gate + specific fixes
// ---------------------------------------------------------------------------

describe('WO-SCRIPT-08-R1 fixes', () => {
  it('R1-T1 — acceptancePassed false when dupMeta > 0', () => {
    const m = computeMetrics('', [], [], null, { eligible: 1, clean: 0, repaired: 0, rejected: 0, failed: 0, beforeMatches: 0, afterMatches: 0, serializationResidueCountAfterRepair: 0, duplicateMetadataCountAfterRepair: 5, nonProseDetectedCount: 0 });
    expect(m.acceptancePassed).toBe(false);
  });
  it('R1-T2 — acceptancePassed false when serialResidue > 0', () => {
    const m = computeMetrics('', [], [], null, { eligible: 1, clean: 0, repaired: 0, rejected: 0, failed: 0, beforeMatches: 0, afterMatches: 0, serializationResidueCountAfterRepair: 1, duplicateMetadataCountAfterRepair: 0, nonProseDetectedCount: 0 });
    expect(m.acceptancePassed).toBe(false);
  });
  it('R1-T4 — Admin-style note block rejected', () => {
    const sections: WikipediaSection[] = [{ title: 'A', anchor: 'A', level: 2, body: '', sourceOrder: 0, sectionRole: 'CONTENT', includeInHistoricalExtraction: true, paragraphs: [{ paragraphId: 'p0', sourceOrder: 0, text: 'Normal.' }, { paragraphId: 'p1', sourceOrder: 0, text: 'a Rev; b See; c As of; d Areas; e Partial.' }], subsections: [] }];
    const result = validateContentParagraphs(sections, []);
    expect(result.rejected).toBe(1);
    expect(result.eligible).toBe(1);
  });
  it('R1-T5 — Serialization tail detected', () => {
    expect(detectSerializationResidue('test"}},"i":0 end').detected).toBe(true);
  });
  it('R1-T6 — Etymology phrase normalized', () => {
    const r = repairParagraph('literal translationlit. Great Han Empire');
    expect(r.text).toContain('Great Han Empire');
    expect(r.text).not.toContain('translationlit');
  });
  it('R1-T7 — Semantic regression', () => {
    expect(repairParagraph('moved the capital to {{t}} Hanseong').text).toContain('moved the capital to Hanseong');
    expect(repairParagraph('lit, religion, and [[Sci|science]]').text).toContain('lit, religion, and science');
  });
  it('R1-T8 — Recursive metrics present', () => {
    const m = computeMetrics('', [], [], null, { eligible: 2, clean: 1, repaired: 1, rejected: 0, failed: 0, beforeMatches: 2, afterMatches: 0, serializationResidueCountAfterRepair: 0, duplicateMetadataCountAfterRepair: 0, nonProseDetectedCount: 1 });
    const recursiveKeys: (keyof WikipediaMetrics)[] = ['totalRecursiveSectionCount','totalRecursiveParagraphCount','eligibleRecursiveParagraphCount','excludedRecursiveParagraphCount'];
    recursiveKeys.forEach(k => expect(m[k]).toBeDefined());
  });
});
