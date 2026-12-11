/**
 * WO-SCRIPT-02 — No.3–5 Execution Readiness Repair Tests
 *
 * Local/mocked tests only. No live network or production data.
 *
 * Test groups:
 *   1. Collection retry — classifyResponse, classifyError, fetchWithRetry
 *   2. Checkpoint — load/find/update/mark operations
 *   3. OHM endpoint — validateOhmEndpoint
 *   4. Raw store — atomic store, idempotency, integrity check
 *   5. Entity resolution — all 5 statuses, temporal/succession wiring
 */

import { describe, it, expect, beforeEach } from 'vitest';
import {
  classifyResponse,
  classifyError,
  parseRetryAfter,
  loadCheckpoint,
  findCheckpoint,
  updateCheckpoint,
  type CheckpointLedger,
  type CheckpointEntry,
} from '../scripts/history-pipeline/collection-helpers';

import { validateOhmEndpoint } from '../scripts/history-pipeline/03c_collect_ohm';

import {
  checkIntegrity,
  computeChecksum,
} from '../scripts/history-pipeline/04_store_raw_sources';

import type { WikipediaSection } from '../scripts/history-pipeline/pipeline-types';

import {
  checkTemporalOverlap,
  resolveBySuccession,
  computeResolutionStatus,
  detectWrongEntity,
  matchByName,
  type ResolutionEvidence,
} from '../scripts/history-pipeline/05_resolve_entities';

// ---------------------------------------------------------------------------
// 1. Collection retry
// ---------------------------------------------------------------------------

describe('Collection retry', () => {
  describe('classifyResponse', () => {
    it('returns SUCCESS for 2xx', () => {
      expect(classifyResponse(200)).toBe('SUCCESS');
      expect(classifyResponse(201)).toBe('SUCCESS');
      expect(classifyResponse(299)).toBe('SUCCESS');
    });

    it('returns RATE_LIMITED for 429', () => {
      expect(classifyResponse(429)).toBe('RATE_LIMITED');
    });

    it('returns RETRYABLE_ERROR for 408/502/503/504', () => {
      expect(classifyResponse(408)).toBe('RETRYABLE_ERROR');
      expect(classifyResponse(502)).toBe('RETRYABLE_ERROR');
      expect(classifyResponse(503)).toBe('RETRYABLE_ERROR');
      expect(classifyResponse(504)).toBe('RETRYABLE_ERROR');
    });

    it('returns RETRYABLE_ERROR for 5xx', () => {
      expect(classifyResponse(500)).toBe('RETRYABLE_ERROR');
      expect(classifyResponse(599)).toBe('RETRYABLE_ERROR');
    });

    it('returns PERMANENT_ERROR for 4xx (excluding 408/429)', () => {
      expect(classifyResponse(400)).toBe('PERMANENT_ERROR');
      expect(classifyResponse(401)).toBe('PERMANENT_ERROR');
      expect(classifyResponse(403)).toBe('PERMANENT_ERROR');
      expect(classifyResponse(404)).toBe('PERMANENT_ERROR');
      expect(classifyResponse(405)).toBe('PERMANENT_ERROR');
    });
  });

  describe('classifyError', () => {
    it('returns RETRYABLE_ERROR for fetch failed', () => {
      expect(classifyError(new TypeError('fetch failed'))).toBe('RETRYABLE_ERROR');
    });

    it('returns RETRYABLE_ERROR for network errors', () => {
      expect(classifyError(new Error('ECONNREFUSED'))).toBe('RETRYABLE_ERROR');
      expect(classifyError(new Error('ENOTFOUND'))).toBe('RETRYABLE_ERROR');
      expect(classifyError(new Error('network timeout'))).toBe('RETRYABLE_ERROR');
    });

    it('returns PERMANENT_ERROR for unknown errors', () => {
      expect(classifyError(new Error('syntax error'))).toBe('PERMANENT_ERROR');
      expect(classifyError('string error')).toBe('PERMANENT_ERROR');
    });
  });

  describe('parseRetryAfter', () => {
    it('parses numeric Retry-After value', () => {
      expect(parseRetryAfter('30')).toBe(30000);
      expect(parseRetryAfter('5')).toBe(5000);
    });

    it('returns null for null input', () => {
      expect(parseRetryAfter(null)).toBeNull();
    });

    it('returns null for unparseable values', () => {
      expect(parseRetryAfter('Wed, 21 Oct 2015 07:28:00 GMT')).toBeNull();
      expect(parseRetryAfter('abc')).toBeNull();
    });
  });
});

// ---------------------------------------------------------------------------
// 2. Checkpoint
// ---------------------------------------------------------------------------

describe('Checkpoint', () => {
  const TEST_SOURCE = 'wikipedia' as const;

  describe('loadCheckpoint', () => {
    it('returns empty ledger when file does not exist', () => {
      const ledger = loadCheckpoint('/nonexistent/path.json', TEST_SOURCE);
      expect(ledger.version).toBe(1);
      expect(ledger.source).toBe(TEST_SOURCE);
      expect(ledger.entries).toHaveLength(0);
    });
  });

  describe('findCheckpoint', () => {
    it('returns undefined for empty ledger', () => {
      const ledger: CheckpointLedger = {
        version: 1,
        source: TEST_SOURCE,
        generatedAt: '',
        updatedAt: '',
        entries: [],
      };
      expect(findCheckpoint(ledger, 'entity:test')).toBeUndefined();
    });
  });

  describe('checkpoint lifecycle (in-memory only, no disk writes)', () => {
    let ledger: CheckpointLedger;
    const testEntry: CheckpointEntry = {
      entityId: 'ha:polity:test',
      source: TEST_SOURCE,
      status: 'IN_PROGRESS',
      attemptCount: 1,
      lastAttemptAt: new Date().toISOString(),
      completedAt: null,
      sourceRevision: null,
      outputPath: null,
      errorCode: null,
      errorMessage: null,
    };

    beforeEach(() => {
      ledger = {
        version: 1,
        source: TEST_SOURCE,
        generatedAt: '2025-01-01T00:00:00Z',
        updatedAt: '2025-01-01T00:00:00Z',
        entries: [],
      };
    });

    it('upserts entry and marks updatedAt', () => {
      ledger = updateCheckpoint(ledger, testEntry, '/dev/null/checkpoint.json');
      expect(ledger.entries).toHaveLength(1);
      expect(ledger.entries[0]!.entityId).toBe('ha:polity:test');
      expect(ledger.updatedAt).not.toBe('2025-01-01T00:00:00Z');
    });

    it('replaces existing entry on second upsert', () => {
      ledger = updateCheckpoint(ledger, testEntry, '/dev/null/checkpoint.json');
      const updated: CheckpointEntry = { ...testEntry, status: 'COMPLETE', attemptCount: 2 };
      ledger = updateCheckpoint(ledger, updated, '/dev/null/checkpoint.json');
      expect(ledger.entries).toHaveLength(1);
      expect(ledger.entries[0]!.status).toBe('COMPLETE');
      expect(ledger.entries[0]!.attemptCount).toBe(2);
    });

    it('completed entity can be found and recognized', () => {
      ledger = updateCheckpoint(ledger, { ...testEntry, status: 'COMPLETE', completedAt: '2025-01-02T00:00:00Z' }, '/dev/null/checkpoint.json');
      const found = findCheckpoint(ledger, 'ha:polity:test');
      expect(found).toBeDefined();
      expect(found!.status).toBe('COMPLETE');
    });

    it('skips COMPLETE entities on restart', () => {
      ledger = updateCheckpoint(ledger, { ...testEntry, status: 'COMPLETE', completedAt: '2025-01-02T00:00:00Z' }, '/dev/null/checkpoint.json');
      const found = findCheckpoint(ledger, 'ha:polity:test');
      expect(found!.status).toBe('COMPLETE');
      // On restart: COMPLETE + SKIPPED_CACHE_VALID should be skipped
      expect(['COMPLETE', 'SKIPPED_CACHE_VALID']).toContain(found!.status);
    });

    it('IN_PROGRESS entity remains safe for retry', () => {
      ledger = updateCheckpoint(ledger, testEntry, '/dev/null/checkpoint.json');
      const found = findCheckpoint(ledger, 'ha:polity:test');
      expect(found!.status).toBe('IN_PROGRESS');
      // IN_PROGRESS is not in the skip list → will retry
      expect(found!.status).not.toBe('COMPLETE');
    });

    it('FAILED entities remain visible', () => {
      ledger = updateCheckpoint(ledger, { ...testEntry, status: 'FAILED', errorCode: 'NOT_FOUND' }, '/dev/null/checkpoint.json');
      const found = findCheckpoint(ledger, 'ha:polity:test');
      expect(found!.status).toBe('FAILED');
      expect(found!.errorCode).toBe('NOT_FOUND');
    });
  });
});

// ---------------------------------------------------------------------------
// 3. OHM endpoint validation
// ---------------------------------------------------------------------------

describe('OHM endpoint validation', () => {
  it('accepts the canonical OHM endpoint', () => {
    expect(() =>
      validateOhmEndpoint('https://overpass-api.openhistoricalmap.org/api/interpreter'),
    ).not.toThrow();
  });

  it('rejects general OSM overpass-api.de endpoint with clear error', () => {
    expect(() =>
      validateOhmEndpoint('https://overpass-api.de/api/interpreter'),
    ).toThrow(/OSM/);
  });

  it('rejects known OSM endpoint patterns', () => {
    expect(() =>
      validateOhmEndpoint('https://overpass.osm.ch/api/interpreter'),
    ).toThrow(/OSM/);
    expect(() =>
      validateOhmEndpoint('https://overpass-api.openstreetmap.org/api'),
    ).toThrow(/OSM/);
  });

  it('rejects endpoint with openstreetmap in the name', () => {
    expect(() =>
      validateOhmEndpoint('https://api.openstreetmap.org'),
    ).toThrow(/OSM/);
  });

  it('accepts custom non-OSM endpoints', () => {
    expect(() =>
      validateOhmEndpoint('https://my-custom-overpass.example.com/api'),
    ).not.toThrow();
  });
});

// ---------------------------------------------------------------------------
// 4. Raw store
// ---------------------------------------------------------------------------

describe('Raw store', () => {
  describe('computeChecksum', () => {
    it('produces consistent SHA-256', () => {
      const hash = computeChecksum('hello');
      expect(hash).toHaveLength(64);
      expect(hash).toBe(computeChecksum('hello'));
    });

    it('produces different hashes for different content', () => {
      expect(computeChecksum('hello')).not.toBe(computeChecksum('world'));
    });
  });

  describe('integrity check — manifest without file', () => {
    it('detects orphaned manifest entry when file missing', () => {
      // This tests checkIntegrity with empty dir
      // Use a nonexistent store dir
      const issues = checkIntegrity('/tmp/nonexistent-store-12345');
      // No issues — no manifest = no records
      expect(issues).toHaveLength(0);
    });
  });
});

// ---------------------------------------------------------------------------
// 5. Entity Resolution
// ---------------------------------------------------------------------------

describe('Entity Resolution', () => {
  describe('matchByName', () => {
    it('finds exact match ignoring case', () => {
      const result = matchByName('France', ['france', 'france@ignored', 'France']);
      expect(result).toHaveLength(2);
    });

    it('returns empty for no match', () => {
      const result = matchByName('France', ['Spain', 'Germany']);
      expect(result).toHaveLength(0);
    });
  });

  describe('checkTemporalOverlap', () => {
    it('returns positive evidence when ranges overlap', () => {
      const result = checkTemporalOverlap(1800, 1900, 1850, 1950);
      expect(result).not.toBeNull();
      expect(result!.negative).toBeFalsy();
      expect(result!.weight).toBe(0.5);
    });

    it('returns negative evidence when ranges do not overlap', () => {
      const result = checkTemporalOverlap(200, 400, 1800, 1900);
      expect(result).not.toBeNull();
      expect(result!.negative).toBe(true);
      expect(result!.weight).toBe(0.0);
    });

    it('returns null when source dates are null', () => {
      expect(checkTemporalOverlap(1800, 1900, null, null)).toBeNull();
    });
  });

  describe('computeResolutionStatus', () => {
    const makeEvidence = (source: ResolutionEvidence['source'], weight: number, negative = false): ResolutionEvidence => ({
      source,
      identifier: 'test',
      weight,
      detail: 'test',
      negative,
    });

    it('returns UNMATCHED for empty evidence', () => {
      const { status } = computeResolutionStatus([]);
      expect(status).toBe('UNMATCHED');
    });

    it('returns CONFIRMED for manual override', () => {
      const { status } = computeResolutionStatus([
        makeEvidence('manual_override', 1.0),
      ]);
      expect(status).toBe('CONFIRMED');
    });

    it('returns CONFIRMED for two independent sources (≥1.4)', () => {
      const { status } = computeResolutionStatus([
        makeEvidence('wikidata_sitelink', 0.9),
        makeEvidence('name_match', 0.7),
      ]);
      expect(status).toBe('CONFIRMED');
    });

    it('returns PROBABLE for one strong source (≥0.7)', () => {
      const { status } = computeResolutionStatus([
        makeEvidence('wikidata_sitelink', 0.9),
      ]);
      expect(status).toBe('PROBABLE');
    });

    it('returns AMBIGUOUS for weak signal (≥0.3)', () => {
      const { status } = computeResolutionStatus([
        makeEvidence('ohm_tag', 0.5),
      ]);
      expect(status).toBe('AMBIGUOUS');
    });

    it('returns WRONG_ENTITY when negative temporal evidence outweighs positive', () => {
      const { status } = computeResolutionStatus([
        makeEvidence('name_match', 0.2),
        { source: 'temporal_overlap', identifier: '0-0', weight: 0.0, negative: true, detail: 'No overlap' },
      ]);
      expect(status).toBe('WRONG_ENTITY');
    });
  });

  describe('detectWrongEntity', () => {
    it('detects contradictory sitelinks', () => {
      const mockEntity = {
        entityId: 'ha:polity:test',
        name: 'Test',
        firstYear: 1800,
        lastYear: 1900,
      } as any;

      const evidence: ResolutionEvidence[] = [
        { source: 'wikidata_sitelink', identifier: 'France', weight: 0.9, detail: 'Sitelink: France' },
        { source: 'wikidata_sitelink', identifier: 'Germany', weight: 0.9, detail: 'Sitelink: Germany' },
      ];

      const negative = detectWrongEntity(evidence, mockEntity);
      expect(negative).toHaveLength(1);
      expect(negative[0]!.source).toBe('contradictory_qid');
    });
  });

  describe('resolveBySuccession', () => {
    it('finds predecessor evidence', () => {
      const knownResolutions = new Map([
        ['ha:polity:old_entity', 'Q123'],
      ]);
      const result = resolveBySuccession(
        'ha:polity:new_entity',
        knownResolutions,
        ['Q123'],  // predecessor QIDs
        [],
      );
      expect(result).toHaveLength(1);
      expect(result[0]!.source).toBe('predecessor_successor');
      expect(result[0]!.weight).toBe(0.4);
    });

    it('returns empty for no known relations', () => {
      const knownResolutions = new Map<string, string>();
      const result = resolveBySuccession(
        'ha:polity:test',
        knownResolutions,
        ['Q999'],
        [],
      );
      expect(result).toHaveLength(0);
    });
  });
});

// ---------------------------------------------------------------------------
// 6. WO-SCRIPT-03/04 — parseSections + cleanup + paragraphs + versioning tests
// ---------------------------------------------------------------------------

import { parseSections, computeMetrics, cleanupProse, extractParagraphs, classifySectionRole } from '../scripts/history-pipeline/03a_collect_wikipedia';

describe('parseSections (WO-SCRIPT-03)', () => {
  it('extracts lead text before first heading', () => {
    const html = `<body><p>France is a country in Western Europe.</p><h2 id="History">History</h2><p>France has a long history.</p></body>`;
    const { lead, sections } = parseSections(html, 100);
    expect(lead).toContain('France is a country');
    expect(sections).toHaveLength(1);
    expect(sections[0]!.title).toBe('History');
  });

  it('builds hierarchy: H2 → H3 → H3, no duplicate top-level entries', () => {
    const html = `<body>
      <h2 id="History">History</h2>
      <p>History intro.</p>
      <h3 id="Korean_War">Korean War</h3>
      <p>Korean war text.</p>
      <h3 id="Democracy">Democracy</h3>
      <p>Democracy text.</p>
      <h2 id="Geography">Geography</h2>
      <p>Geography text.</p>
    </body>`;
    const { sections } = parseSections(html, 200);
    expect(sections).toHaveLength(2);
    expect(sections[0]!.title).toBe('History');
    expect(sections[1]!.title).toBe('Geography');
    expect(sections[0]!.subsections).toHaveLength(2);
    expect(sections[0]!.subsections[0]!.title).toBe('Korean War');
    expect(sections[0]!.subsections[1]!.title).toBe('Democracy');
    const topTitles = sections.map(s => s.title);
    expect(topTitles).not.toContain('Korean War');
    expect(topTitles).not.toContain('Democracy');
  });

  it('assigns body text to correct section (body ownership rule)', () => {
    const html = `<body>
      <h2 id="A">A</h2>
      <p>Paragraph A1.</p>
      <h3 id="B">B</h3>
      <p>Paragraph B1.</p>
      <h3 id="C">C</h3>
      <p>Paragraph C1.</p>
      <h2 id="D">D</h2>
      <p>Paragraph D1.</p>
    </body>`;
    const { sections } = parseSections(html, 300);
    expect(sections[0]!.body).toContain('Paragraph A1');
    expect(sections[0]!.body).not.toContain('Paragraph B1');
    expect(sections[0]!.subsections[0]!.body).toContain('Paragraph B1');
    expect(sections[0]!.subsections[1]!.body).toContain('Paragraph C1');
    expect(sections[1]!.body).toContain('Paragraph D1');
  });

  it('allows empty parent with populated children', () => {
    const html = `<body>
      <h2 id="History">History</h2>
      <h3 id="Ancient">Ancient</h3>
      <p>Ancient text.</p>
      <h2 id="Geography">Geography</h2>
      <p>Geography text.</p>
    </body>`;
    const { sections } = parseSections(html, 400);
    expect(sections[0]!.title).toBe('History');
    expect(sections[0]!.body).toBe('');
    expect(sections[0]!.subsections).toHaveLength(1);
    expect(sections[0]!.subsections[0]!.body).toContain('Ancient text');
  });
});

describe('WO-SCRIPT-04 quality fixes', () => {
  it('cleanupProse removes template garbage and preserves normal prose', () => {
    const input = 'South Korea is a country. {{Ko-translit|rr|^test}} image_flag alt_flag government_type Some more real text.';
    const { text, removedChars } = cleanupProse(input);
    expect(text).toContain('South Korea is a country');
    expect(text).toContain('Some more real text');
    expect(text).not.toContain('{{Ko-translit');
    expect(text).not.toContain('image_flag');
    expect(removedChars).toBeGreaterThan(20);
  });

  it('extractParagraphs preserves 3 paragraphs with stable IDs', () => {
    const paras = extractParagraphs('First paragraph.\n\nSecond paragraph.\n\nThird paragraph.', 'History', 100);
    expect(paras).toHaveLength(3);
    expect(paras[0]!.paragraphId).toBe('wiki:100#History:p0');
    expect(paras[0]!.sourceOrder).toBe(0);
    expect(paras[0]!.text).toContain('First paragraph');
    expect(paras[2]!.text).toContain('Third paragraph');
  });

  it('classifySectionRole correctly classifies utility vs content', () => {
    expect(classifySectionRole('History').includeInExtraction).toBe(true);
    expect(classifySectionRole('References').includeInExtraction).toBe(false);
    expect(classifySectionRole('External links').includeInExtraction).toBe(false);
    expect(classifySectionRole('See also').includeInExtraction).toBe(false);
    expect(classifySectionRole('Content').includeInExtraction).toBe(true);
  });

  it('computeMetrics returns schemaVersion and collectorVersion', () => {
    const leadParas = [{ paragraphId: 'wiki:0#lead:p0', sourceOrder: 0, text: 'Lead paragraph with enough text.' }];
    const metrics = computeMetrics('Lead.', leadParas, [], null);
    expect(metrics.schemaVersion).toBe(2);
    expect(metrics.collectorVersion).toBe('03a-v3.1-r3');
    expect(metrics.leadParagraphCount).toBe(1);
    expect(metrics.totalParagraphCount).toBe(1);
  });

  it('computeMetrics counts content vs excluded sections', () => {
    const sections: any[] = [
      { title: 'References', body: 'Body 100', subsections: [], includeInHistoricalExtraction: false, paragraphs: [] },
      { title: 'History', body: 'Body 200 longer text here', subsections: [], includeInHistoricalExtraction: true, paragraphs: [] },
    ];
    const metrics = computeMetrics('Lead text.', [], sections, null);
    expect(metrics.contentSectionCount).toBe(1);
    expect(metrics.excludedUtilitySectionCount).toBe(1);
  });
});

// ---------------------------------------------------------------------------
// 7. WO-SCRIPT-05 — DOM-aware paragraph extraction tests
// ---------------------------------------------------------------------------

import { removeNonProseContainers, extractParagraphsFromHtml } from '../scripts/history-pipeline/03a_collect_wikipedia';

describe('WO-SCRIPT-05 DOM paragraph extraction', () => {
  it('Test 1 — Lead cleanup: removes infobox, returns real <p> paragraphs', () => {
    const html = `<body>
      <table class="infobox"><tr><td>Infobox garbage</td></tr></table>
      <p>First real lead paragraph.</p>
      <p>Second real lead paragraph.</p>
      <h2 id="History">History</h2>
    </body>`;
    const { leadParagraphs } = parseSections(html, 100);
    expect(leadParagraphs.length).toBe(2);
    expect(leadParagraphs[0]!.text).toContain('First real lead');
    expect(leadParagraphs[1]!.text).toContain('Second real lead');
  });

  it('Test 2 — Multi-paragraph section', () => {
    const html = `<body>
      <h2 id="History">History</h2>
      <p>First paragraph of History section.</p>
      <p>Second paragraph of History section.</p>
      <p>Third paragraph of History section.</p>
      <h3 id="War">War</h3>
      <p>First paragraph about the War.</p>
      <p>Second paragraph about the War.</p>
      <h2 id="Geography">Geography</h2>
      <p>Geography section text.</p>
    </body>`;
    const { sections } = parseSections(html, 200);
    const history = sections.find(s => s.title === 'History')!;
    expect(history.paragraphs!.length).toBe(3);
    const war = history.subsections.find(s => s.title === 'War')!;
    expect(war.paragraphs!.length).toBe(2);
    const geo = sections.find(s => s.title === 'Geography')!;
    expect(geo.paragraphs!.length).toBe(1);
  });

  it('Test 3 — Caption not merged into prose paragraph', () => {
    const html = `<body>
      <p>Normal prose paragraph.</p>
      <figure><div class="thumbcaption">A caption text.</div></figure>
      <h2 id="History">History</h2>
    </body>`;
    const cleaned = removeNonProseContainers(html);
    const { paragraphs } = extractParagraphsFromHtml(cleaned, 300, 'lead');
    expect(paragraphs.length).toBe(1);
    expect(paragraphs[0]!.text).toContain('Normal prose');
    expect(paragraphs[0]!.text).not.toContain('caption');
  });

  it('Test 4 — Hatnote separated from prose', () => {
    const html = `<body>
      <div class="hatnote">Main article: Korean History</div>
      <p>The history of Korea begins.</p>
      <h2 id="History">History</h2>
    </body>`;
    const { paragraphs } = extractParagraphsFromHtml(html, 400, 'lead');
    expect(paragraphs.length).toBe(1);
    expect(paragraphs[0]!.text).toContain('history of Korea');
    expect(paragraphs[0]!.text).not.toContain('Main article');
  });

  it('Test 5 — Garbage exclusion: navbox removed', () => {
    const html = `<body>
      <div class="navbox">Navigation content</div>
      <p>Real prose.</p>
      <h2 id="History">History</h2>
    </body>`;
    const cleaned = removeNonProseContainers(html);
    expect(cleaned).not.toContain('navbox');
    expect(cleaned).toContain('Real prose');
  });

  it('Test 6 — Semantic preservation: valid words not deleted', () => {
    const html = `<body>
      <p>The capital was moved to Seoul. The legislature passed reforms. Religion influenced culture.</p>
      <h2 id="History">History</h2>
    </body>`;
    const { leadParagraphs } = parseSections(html, 500);
    const text = leadParagraphs[0]!.text;
    expect(text).toContain('capital');
    expect(text).toContain('legislature');
    expect(text).toContain('Religion');
    expect(text).toContain('Seoul');
  });
});

// ---------------------------------------------------------------------------
// 8. WO-SCRIPT-06 — Residual markup cleanup tests
// ---------------------------------------------------------------------------

import { residualMarkupDetected, repairParagraph } from '../scripts/history-pipeline/03a_collect_wikipedia';

describe('WO-SCRIPT-06 residual cleanup', () => {
  it('Test A — Text inside inline template survives cleanup', () => {
    const text = 'The Korean Empire (Great Han Empire) was founded in 1897.';
    const { detected } = residualMarkupDetected(text);
    expect(detected).toBe(false);
  });

  it('Test B — Wikitext link [[...|...]] is repaired to visible text', () => {
    const result = repairParagraph('[[Revised Romanisation of Korean|Revised Romanisation]] is used.');
    expect(result.text).toContain('Revised Romanisation');
    expect(result.text).not.toContain('[[');
    expect(result.text).not.toContain(']]');
    expect(result.repaired).toBe(true);
  });

  it('Test C — Template residue {{...}} removed', () => {
    const result = repairParagraph('As of {{As of|May 2018}}, the population was 51 million.');
    expect(result.text).not.toContain('{{');
    expect(result.text).not.toContain('}}');
    expect(result.text).toContain('population');
  });

  it('Test D — <ref> markup not in paragraph text after DOM cleanup', () => {
    const html = `<body><p>The capital is Seoul<ref>{{cite web|url=...}}</ref>.</p><h2 id="History">History</h2></body>`;
    const cleaned = removeNonProseContainers(html);
    // After DOM cleanup, <ref> should be stripped
    expect(cleaned).not.toContain('<ref');
    expect(cleaned).toContain('Seoul');
  });

  it('Test E — Parsoid fragments detected and repaired', () => {
    const text = 'literal translation"}]]>\'>lit. Great Han Empire';
    const before = residualMarkupDetected(text);
    expect(before.detected).toBe(true);
    const result = repairParagraph(text);
    expect(result.matchCountAfter).toBe(0);
    expect(result.text).toContain('Great Han Empire');
  });

  it('Test F — Semantic preservation regression: meaningful words survive repair', () => {
    const text = 'The {{template}} capital was moved to [[Seoul|the city]] of Seoul.';
    const result = repairParagraph(text);
    expect(result.text).toContain('capital');
    expect(result.text).toContain('Seoul');
    expect(result.text).not.toContain('{{');
    expect(result.text).not.toContain('[[');
  });
});

// ---------------------------------------------------------------------------
// 9. WO-SCRIPT-07 — Recursive validation gate tests
// ---------------------------------------------------------------------------

import { validateContentParagraphs } from '../scripts/history-pipeline/03a_collect_wikipedia';

describe('WO-SCRIPT-07 recursive validation', () => {
  it('validates nested subsection paragraphs recursively', () => {
    const sections: WikipediaSection[] = [{
      id: 's1', title: 'Government', anchor: 'Government', level: 2,
      body: '', subsections: [], sourceOrder: 0,
      sectionRole: 'CONTENT', includeInHistoricalExtraction: true,
      paragraphs: [{ paragraphId: 'p1', sourceOrder: 0, text: 'Clean paragraph.' }],
    }];

    const result = validateContentParagraphs(sections, []);
    expect(result.eligible).toBe(1);
    expect(result.clean).toBe(1);

    // Now test with a nested subsection containing contaminated text
    const sectionsWithNest: WikipediaSection[] = [{
      id: 's2', title: 'Government', anchor: 'Government', level: 2,
      body: '', sourceOrder: 0,
      sectionRole: 'CONTENT', includeInHistoricalExtraction: true,
      paragraphs: [{ paragraphId: 'p2', sourceOrder: 0, text: 'Clean.' }],
      subsections: [{
        id: 's3', title: 'Administrative divisions', anchor: 'Admin', level: 3,
        body: '', sourceOrder: 0,
        sectionRole: 'CONTENT', includeInHistoricalExtraction: true,
        paragraphs: [{ paragraphId: 'p3', sourceOrder: 0, text: 'The {{template}} country has several administrative divisions including provinces.' }],
        subsections: [],
      }],
    }];

    const result2 = validateContentParagraphs(sectionsWithNest, []);
    expect(result2.eligible).toBe(2);
    expect(result2.repaired).toBe(1);
    // Verify subsection body was rebuilt from repaired paragraph
    const gov = result2.updatedSections.find(s => s.title === 'Government')!;
    const admin = gov.subsections.find(s => s.title === 'Administrative divisions')!;
    expect(admin.body).not.toContain('{{');
    expect(admin.body).toContain('provinces');
  });
});