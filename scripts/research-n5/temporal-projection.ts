/**
 * WO-N6 §16/§19 — temporal projection ledger.
 *
 * Emits machine-readable artifacts mirroring the production stores WITHOUT
 * duplicating them:
 *   reports/wo-n6/historical-temporal-facts.json   — one record per evidence item.
 *     item (passage P-number / statement S-number / K2) with normalized temporal metadata.
 *   reports/wo-n6/temporal-memberships.json        — context_id → fact_id
 *     membership with relation + inclusion reason (derived from the same
 *     projection the context builder performs).
 *   reports/wo-n6/entity-corpus-index.json         — per-entity corpus state.
 *
 * The authoritative stores remain data/research/n5/sources (corpus),
 * data/research/entity-time (contexts), scripts/research-n5/chunks (drafts),
 * data/research/authored-n5 (narratives). This script only projects.
 *
 * Usage: npx tsx scripts/research-n5/temporal-projection.ts [--limit N]
 */
import { existsSync, readdirSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

const ET_DIR = 'data/research/entity-time';
const SOURCES_DIR = 'data/research/n5/sources';
const OUT_DIR = 'reports/wo-n6';

interface SourceCorpus {
  version: 1;
  wikipedia: Array<{ title: string; status: string; sections: Array<{ title: string; anchor?: string; body?: string }> }>;
  wikidata: { statements: Array<{ predicate: string; value: string; qualifiers?: string[] }> };
}
interface ContextFile {
  context_id: string;
  entity_id: string;
  interval: { from: number; to: number };
  classification: string;
  wikipedia: Array<{ section_title: string; anchor: string; text: string }>;
  wikidata: Array<{ predicate: string; value: string }>;
  kg: { changes: unknown[]; events: unknown[] };
  source_coverage?: Array<{ stream: string; disposition: string }>;
}

/** Year extraction for temporal normalization (WO-N6 §3). Conservative: a
 * passage with no 4-digit year keeps temporal_kind CONTEXT_PROCESS and stays
 * ambiguous rather than fabricating a year. */
const YEAR_RE = /\b(\d{1,4})\s?(BCE?|AD|CE)?\b/g;

function extractYears(text: string): number[] {
  const years: number[] = [];
  for (const m of text.matchAll(YEAR_RE)) {
    const n = Number(m[1]);
    if (n >= 1 && n <= 2100 && !/^\d+$/.test(m[0].replace(/[^0-9]/g, '').slice(0, 1) + 'x')) {
      // filter bare small numbers unless era-marked or plausible years
      const era = (m[2] ?? '').toUpperCase();
      if (era === 'BC' || era === 'BCE') years.push(-n);
      else if (n >= 1000 || era === 'AD' || era === 'CE') years.push(n);
    }
  }
  return years;
}

function normalizeContext(c: ContextFile): Array<{ fact_id: string; kind: string; years: number[]; ambiguous: boolean }> {
  const facts: Array<{ fact_id: string; fact_type: string; years: number[]; ambiguous: boolean; section: string | null }> = [];
  c.wikipedia.forEach((p, i) => {
    const years = extractYears(p.text);
    facts.push({
      fact_id: `W-P${i + 1}`,
      fact_type: years.length === 1 ? 'POINT_EVENT' : years.length > 1 ? 'DURATION_EVENT' : 'CONTEXT_PROCESS',
      years,
      ambiguous: years.length === 0,
      section: p.section_title,
    });
  });
  c.wikidata.forEach((s, i) => {
    const years = extractYears(s.value + ' ' + (s.qualifiers ?? []).join(' '));
    facts.push({ fact_id: `D-S${i + 1}`, fact_type: years.length ? 'HISTORICAL_STATE' : 'CONTEXT_PROCESS', years, ambiguous: years.length === 0, section: null });
  });
  const k2Count = Array.isArray(c.kg.changes) ? c.kg.changes.length : 0;
  facts.push({ fact_id: 'K-K2', fact_type: 'HISTORIAL_STATE_SPATIAL', years: [], ambiguous: false, section: null });
  void k2Count;
  return facts;
}

function main(limit: number): void {
  mkdirSync('reports/wo-n6', { recursive: true });
  const corpusIndex: Array<{ entityId: string; corpus: 'PRESENT' | 'MISSING'; sourcesFile: string | null }> = [];
  if (existsSync(SOURCES_DIR)) {
    for (const f of readdirSync(SOURCES_DIR).filter((x) => x.endsWith('.json'))) {
      corpusIndex.push({ entityId: `ha:polity:${f.replace(/\.json$/, '')}`, corpus: 'PRESENT', sourcesFile: f });
    }
  }
  const registry = JSON.parse(readFileSync('data/entities.json', 'utf8')) as { entities: Array<{ entityId: string }> };
  const present = new Set(corpusIndex.map((c) => c.entityId));
  for (const e of registry.entities) {
    if (!present.has(e.entityId)) corpusIndex.push({ entityId: e.entityId, corpus: 'MISSING', sourcesFile: null });
  }

  const memberships: Array<{ context_id: string; fact_id: string; relation: string; inclusion_reason: string }> = [];
  const temporalFacts: Array<Record<string, unknown>> = [];
  let processed = 0;

  for (const entityDir of readdirSync(ET_DIR)) {
    if (!existsSync(join(ET_DIR, entityDir, 'index.json'))) continue;
    for (const f of readdirSync(join(ET_DIR, entityDir))) {
      if (!f.startsWith('ctx_') || !f.endsWith('.json')) continue;
      if (processed >= limit) break;
      const c = JSON.parse(readFileSync(join(ET_DIR, entityDir, f), 'utf8')) as ContextFile;
      processed += 1;
      const cov = c.source_coverage ?? [];
      for (const s of cov) {
        if (s.disposition === 'USED' || s.disposition === 'INSPECTED_NO_RELEVANT_FACTS') {
          const stream = s.stream === 'WIKIPEDIA' ? 'W' : s.stream === 'WIKIDATA' ? 'D' : 'K';
          const n = stream === 'K' ? 1 : stream === 'W' ? c.wikipedia.length : c.wikidata.length;
          for (let i = 1; i <= n; i++) {
            const factId = `${stream}-${stream === 'W' ? 'P' : 'S'}${i}`;
            memberships.push({
              context_id: c.context_id,
              fact_id: factId,
              relation: 'DIRECT_IN_INTERVAL',
              inclusion_reason: `projected by context build: stream ${s.stream} disposition ${s.disposition}`,
            });
            const rec = normalizeContext(c).find((x) => x.fact_id === factId);
            temporalFacts.push({
              fact_id: factId, entity_id: c.entity_id, fact_type: rec?.fact_type ?? 'UNKNOWN',
              interval: c.interval, years: rec?.years ?? [], ambiguous: rec?.ambiguous ?? true,
              source_stream: s.stream, context_id: c.context_id,
            });
          }
        }
      }
    }
  }

  writeFileSync('reports/wo-n6/entity-corpus-index.json', JSON.stringify({ generatedAt: new Date().toISOString(), entities: corpusIndex }, null, 1) + '\n');
  writeFileSync('reports/wo-n6/historical-temporal-facts.json', JSON.stringify({ generatedAt: new Date().toISOString(), facts: temporalFacts }, null, 1) + '\n');
  writeFileSync('reports/wo-n6/temporal-memberships.json', JSON.stringify({ generatedAt: new Date().toISOString(), memberships }, null, 1) + '\n');
  console.log(`corpus: present=${corpusIndex.filter((c) => c.corpus === 'PRESENT').length} missing=${corpusIndex.filter((c) => c.corpus === 'MISSING').length}`);
  console.log(`contexts projected: ${processed}, memberships: ${memberships.length}, temporal facts: ${temporalFacts.length}`);
}

const limitArg = process.argv.indexOf('--limit');
main(limitArg >= 0 ? Number(process.argv[limitArg + 1]) : Number.MAX_SAFE_INTEGER);
