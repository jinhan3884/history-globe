/**
 * WO-N5 §9.2 — fact-to-Narrative completeness audit for sealed contexts.
 *
 * For each pack: every passage [P#] and statement [S#] must be represented
 * in the sealed narrative (cited), or carry an explicit justified
 * disposition. Uncited raw-registry values (JSON coordinates/quantities),
 * bibliographic fragments and file references are dispositioned
 * RAW_REGISTRY_VALUE; anything else is reported as a gap.
 *
 * Usage: npx tsx scripts/research-n5/audit-coverage.ts
 * Output: reports/wo-n5/coverage-audit.json + console summary.
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const PACKS_DIR = 'data/research/entity-time/packs';
const AUTHORED_DIR = 'data/research/authored-n5';

interface Pack {
  case_id: string;
  passages: Array<{ passage_id: string; text: string }>;
  statements: Array<{ fact_id: string; value: string }>;
}

const RAW_VALUE_RE = /^\s*\{["'].{0,4}(?:latitude|longitude|amount|time|"entity)/i;

function isBibliographic(text: string): boolean {
  return (
    /ISBN|doi\.org|archive\.org|Archiv|Verlag|bibliograph|ISBN\s|pp\.\s?\d|OCLC/i.test(text) ||
    // Citation-metadata fragments: "Author (year). "Title". Journal ..."
    /\(\d{4}\)[.)]?\s*["“]/.test(text)
  );
}

function isFileReference(text: string): boolean {
  return /\.(svg|jpg|png|webp|geojson|json)\b|WikiProject|locator map|relief map|category:/i.test(text);
}
const CHUNKS_DIR = 'scripts/research-n5/chunks';

function loadSkipReasons(packName: string): Map<string, string> {
  const reasons = new Map<string, string>();
  // Sealed global-space dispositions are authoritative (chunk files are in
  // display space and translated at seal time).
  const sealedPath = join(AUTHORED_DIR, `${packName}.skips.json`);
  if (existsSync(sealedPath)) {
    try {
      const rows = JSON.parse(readFileSync(sealedPath, 'utf8')) as Array<{ id: string; reason: string }>;
      for (const row of rows) reasons.set(row.id, row.reason);
    } catch {
      // malformed: fall through to chunk-level and gap classification
    }
  }
  return reasons;
}

function audit(packName: string): unknown {
  const packPath = join(PACKS_DIR, `${packName}.json`);
  const authoredPath = join(AUTHORED_DIR, `${packName}.json`);
  if (!existsSync(packPath) || !existsSync(authoredPath)) {
    return { pack: packName, error: 'pack or sealed narrative missing' };
  }
  const pack = JSON.parse(readFileSync(packPath, 'utf8')) as Pack;
  const authored = JSON.parse(readFileSync(authoredPath, 'utf8')) as { draft: string };
  const cited = new Set<string>();
  const draft = authored.draft
    // Expand range citations like [P1]-[P82] / [S1]–[S74] before counting.
    .replace(
      /\[([PS])(\d+)\]\s*[-–—]\s*(?:\[\1)?(\d+)\]?/g,
      (_m, kind: string, from: string, to: string) => {
        const ids: string[] = [];
        for (let i = Number(from); i <= Number(to); i++) ids.push(`[${kind}${i}]`);
        return ids.join(' ');
      },
    );
  for (const m of draft.matchAll(/\[([PSK])(\d*)\]/g)) {
    if (m[1] === 'K') continue;
    cited.add(`${m[1]}${m[2]}`);
  }
  const uncitedPassages = pack.passages
    .map((p, i) => ({ id: `P${i + 1}`, text: p.text }))
    .filter((p) => !cited.has(p.id));
  const uncitedStatements = pack.statements
    .map((s, i) => ({ id: `S${i + 1}`, value: s.value }))
    .filter((s) => !cited.has(s.id));
  const dispositionBy = (text: string): string => {
    if (RAW_VALUE_RE.test(text)) return 'RAW_REGISTRY_VALUE';
    if (isFileReference(text)) return 'FILE_OR_MAP_REFERENCE';
    if (isBibliographic(text)) return 'BIBLIOGRAPHIC_REFERENCE';
    return 'GAP_REQUIRES_REVIEW';
  };
  const skipReasons = loadSkipReasons(packName);
  const dispositioned = [
    ...uncitedPassages.map((p) => ({ id: p.id, text: p.text })),
    ...uncitedStatements.map((s) => ({ id: s.id, text: s.value })),
  ].map((item) => {
    const skipReason = skipReasons.get(item.id);
    const disposition = skipReason
      ? 'AUTHOR_JUSTIFIED_SKIP'
      : dispositionBy(item.text);
    return { id: item.id, disposition, reason: skipReason ?? null, excerpt: item.text.slice(0, 120) };
  });
  const gaps = dispositioned.filter((d) => d.disposition === 'GAP_REQUIRES_REVIEW');
  return {
    pack: packName,
    case_id: pack.case_id,
    passagesTotal: pack.passages.length,
    statementsTotal: pack.statements.length,
    citedTotal: cited.size,
    uncitedPassages: uncitedPassages.length,
    uncitedStatements: uncitedStatements.length,
    dispositions: {
      RAW_REGISTRY_VALUE: dispositioned.filter((d) => d.disposition === 'RAW_REGISTRY_VALUE').length,
      FILE_OR_MAP_REFERENCE: dispositioned.filter((d) => d.disposition === 'FILE_OR_MAP_REFERENCE').length,
      BIBLIOGRAPHIC_REFERENCE: dispositioned.filter((d) => d.disposition === 'BIBLIOGRAPHIC_REFERENCE').length,
      GAP_REQUIRES_REVIEW: gaps.length,
    },
    gapDetails: gaps,
  };
}

// WO-N5-R1: audit EVERY sealed narrative, not a fixed acceptance list.
const packs = existsSync(AUTHORED_DIR)
  ? readdirSync(AUTHORED_DIR)
      .filter((f) => f.endsWith('.json') && !f.endsWith('.skips.json'))
      .map((f) => f.replace(/\.json$/, ''))
      .sort()
  : [];
mkdirSync('reports/wo-n5', { recursive: true });
mkdirSync('reports/wo-n5-resume', { recursive: true });
const results = packs.map(audit);
writeFileSync('reports/wo-n5-resume/coverage-audit.json', JSON.stringify(results, null, 1) + '\n');
for (const r of results as Array<Record<string, unknown>>) {
  if (r.error) {
    console.log(`${r.pack}: ERROR ${r.error}`);
    continue;
  }
  console.log(
    `${r.pack}: P ${r.uncitedPassages}/${r.passagesTotal} uncited, S ${r.uncitedStatements}/${r.statementsTotal} uncited, gaps ${r.gapDetails && (r.gapDetails as unknown[]).length}`,
  );
}
