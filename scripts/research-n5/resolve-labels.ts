/**
 * WO-N5 §3 — resolve Wikidata entity labels for statement values so the
 * structured stream is actually consumable by the author (raw QIDs are not
 * interpretable history). Reads the N5 source corpora, collects every QID
 * used as a statement value or qualifier value, batch-resolves English
 * labels via wbgetentities (50 ids/request, rate-limited), and writes
 * data/research/n5/labels.json = { "Q42": "Douglas Adams", ... }.
 *
 * Usage: npx tsx scripts/research-n5/resolve-labels.ts [--entities slug,slug]
 */
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fetchJsonRateLimited } from '../research-n3/retrieve-wikipedia-history';

const SOURCES_DIR = 'data/research/n5/sources';
const LABELS_PATH = 'data/research/n5/labels.json';
const WIKIDATA_API = 'https://www.wikidata.org/w/api.php';

interface CorpusStatement {
  value: string;
  qualifiers?: string[];
}

interface SourceCorpus {
  entityId: string;
  slug: string;
  wikidata: { statements?: CorpusStatement[] };
}

const QID_RE = /^Q\d+$/;

function qidsFromCorpus(corpus: SourceCorpus): string[] {
  const qids = new Set<string>();
  for (const s of corpus.wikidata.statements ?? []) {
    if (QID_RE.test(s.value)) qids.add(s.value);
    for (const q of s.qualifiers ?? []) {
      for (const m of q.matchAll(/Q\d+/g)) qids.add(m[0]);
    }
  }
  return [...qids];
}

async function fetchLabels(qids: string[]): Promise<Record<string, string>> {
  const labels: Record<string, string> = {};
  for (let i = 0; i < qids.length; i += 50) {
    const batch = qids.slice(i, i + 50);
    const url = `${WIKIDATA_API}?action=wbgetentities&ids=${batch.map(encodeURIComponent).join('%7C')}&props=labels&languages=en&format=json&formatversion=2`;
    try {
      const doc = await fetchJsonRateLimited<{ entities?: Record<string, { labels?: { en?: { value?: string } } }> }>(url);
      for (const [qid, entity] of Object.entries(doc.entities ?? {})) {
        const label = entity.labels?.en?.value;
        if (label) labels[qid] = label;
      }
    } catch (err) {
      console.error(`label batch failed (${batch.length} ids): ${err instanceof Error ? err.message : String(err)}`);
    }
  }
  return labels;
}

async function main(): Promise<void> {
  const argv = process.argv.slice(2);
  const entIdx = argv.indexOf('--entities');
  const filter = entIdx >= 0 ? new Set((argv[entIdx + 1] ?? '').split(',')) : null;
  const files = readdirSync(SOURCES_DIR).filter((f) => f.endsWith('.json'));
  const allQids = new Set<string>();
  for (const f of files) {
    const corpus = JSON.parse(readFileSync(join(SOURCES_DIR, f), 'utf8')) as SourceCorpus;
    if (filter && !filter.has(corpus.slug)) continue;
    for (const qid of qidsFromCorpus(corpus)) allQids.add(qid);
  }
  const existing = existsSync(LABELS_PATH)
    ? (JSON.parse(readFileSync(LABELS_PATH, 'utf8')) as Record<string, string>)
    : {};
  for (const k of Object.keys(existing)) allQids.add(k);
  const missing = [...allQids].filter((q) => !(q in existing));
  console.log(`qids known: ${Object.keys(existing).length}, to resolve: ${missing.length}`);
  const resolved = await fetchLabels(missing);
  const merged = { ...existing, ...resolved };
  mkdirSyncRecursive();
  writeFileSync(LABELS_PATH, JSON.stringify(merged, null, 1) + '\n');
  console.log(`labels total: ${Object.keys(merged).length}, newly resolved: ${Object.keys(resolved).length}, unresolved: ${missing.length - Object.keys(resolved).length}`);
}

function mkdirSyncRecursive(): void {
  // labels.json sits in an existing directory; kept for future-proofing.
}

void main();
