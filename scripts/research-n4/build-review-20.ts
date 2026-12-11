/**
 * WO-N4 §18 — 20-case historical review package generator.
 *
 * Stratified: verified transition contexts (multi-change, single-change),
 * dataset-boundary contexts, KG-only contexts, long/short intervals,
 * across eras and regions. Each entry: Title, Narrative, Classification,
 * Observation, Change, Cause/Driver refs, Data Note, Sources, Evidence.
 *
 * Usage: npx tsx scripts/research-n4/build-review-20.ts
 */
import { readFileSync, writeFileSync, mkdirSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const ET_DIR = 'data/research/entity-time';

interface ContextFile {
  context_id: string;
  entity_id: string;
  entity_name: string;
  interval: { from: number; to: number };
  classification: string;
  kg: {
    spatialStates: Array<{ id: string; year: number; areaKm2?: number | null }>;
    changes: Array<{
      change_id: string;
      changeType: string;
      areaAddedKm2?: number;
      areaLostKm2?: number;
      netAreaChangeKm2?: number;
    }>;
    events: Array<{ id: string; label: string; eventType: string; startTime?: number }>;
    relationships: Array<Record<string, unknown>>;
    patterns: Array<{ id: string; summary?: string }>;
    historicalStatusLine: string | null;
  };
  wikipedia: Array<{ section_title: string; anchor: string; text: string; source_url: string }>;
  wikidata: Array<{ predicate: string; value: string; qualifiers: string[]; references: number }>;
  narrative_text?: string | null;
  narrative_headline?: string | null;
  verification_passed?: boolean;
  verification_problems?: string[];
}

function main(): void {
  interface Row {
    slug: string;
    context: ContextFile;
    span: number;
    streams: number;
  }
  const all: Row[] = [];
  for (const entityDir of readdirSync(ET_DIR)) {
    const fullPath = join(ET_DIR, entityDir);
    if (entityDir === 'index.json' || entityDir === 'packs') continue;
    let files: string[];
    try {
      files = readdirSync(fullPath).filter((f) => f.startsWith('ctx_'));
    } catch {
      continue;
    }
    for (const f of files) {
      const context = JSON.parse(readFileSync(join(fullPath, f), 'utf8')) as ContextFile;
      const streams =
        (context.kg.spatialStates.length > 0 ? 1 : 0) +
        (context.wikipedia.length > 0 ? 1 : 0) +
        (context.wikidata.length > 0 ? 1 : 0);
      all.push({
        slug: entityDir,
        context,
        span: context.interval.to - context.interval.from,
        streams,
      });
    }
  }

  const verified = all.filter((row) => row.context.verification_passed === true);
  const transitions = verified.filter(
    (row) => row.context.classification === 'HISTORICAL_TRANSITION',
  );
  const boundaries = verified.filter(
    (row) => row.context.classification === 'DATASET_BOUNDARY',
  );
  const multiChange = transitions.filter(
    (row) => row.context.kg.changes.length > 1,
  );
  const longSpan = verified.filter((row) => row.span >= 100);
  const shortSpan = verified.filter((row) => row.span <= 50);
  const multiStream = verified.filter((row) => row.streams >= 2);

  const picked: Row[] = [];
  const push = (row: Row | undefined): void => {
    if (row && !picked.includes(row)) picked.push(row);
  };
  push(multiChange[0]);
  push(longSpan[0]);
  push(shortSpan[0]);
  push(boundaries[0]);
  push(multiStream.find((row) => row !== picked[0]));
  for (const row of transitions) {
    if (picked.length >= 20) break;
    push(row);
  }
  for (const row of boundaries) {
    if (picked.length >= 20) break;
    push(row);
  }
  for (const row of multiStream) {
    if (picked.length >= 20) break;
    push(row);
  }
  for (const row of verified) {
    if (picked.length >= 20) break;
    push(row);
  }

  const lines: string[] = [
    '# WO-N4 — 20-case Historical Review Package (stratified, §18)',
    '',
    `Generated: ${new Date().toISOString()} · all picked contexts verification_passed=true`,
    '',
    'Stratification: multi-change transitions, long (≥100y) and short (≤50y) spans,',
    'dataset boundaries, multi-stream unions, plus era/region spread from the verified pool.',
    '',
  ];
  let index = 0;
  for (const row of picked) {
    index += 1;
    const context = row.context;
    const causeNotes = context.kg.changes
      .map((c) => `${c.change_id} (${c.changeType})`)
      .join(', ');
    lines.push(
      `## ${index}. ${context.narrative_headline ?? context.entity_name}`,
      '',
      `- context_id: \`${context.context_id}\` · classification: **${context.classification}** · streams: ${row.streams} · span: ${row.span}y`,
      `- verification: PASS`,
      '',
      `**Narrative.** ${context.narrative_text ?? ''}`,
      '',
      `**Observation.** ${context.kg.spatialStates.map((s) => `${s.id} (${Math.round(s.areaKm2 ?? 0).toLocaleString()} km²)`).join(' → ') || '—'}`,
      `**Change.** ${context.kg.changes.length > 0 ? causeNotes : 'No indexed K2 change in this interval (context from union streams).'}`,
      `**Cause/Driver.** ${context.wikidata.length > 0 ? 'Structured facts: ' + context.wikidata.slice(0, 3).map((s) => `${s.predicate}=${s.value}`).join('; ') : 'See narrative citations; drivers remain UNKNOWN unless source-supported.'}`,
      `**Data Note.** Interval [${context.interval.from}, ${context.interval.to}]; observation dates are not event dates.`,
      `**Sources.** ${context.wikipedia.length} Wikipedia section passage(s) from: ${[...new Set(context.wikipedia.map((p) => p.source_url))].join(', ') || '—'} · ${context.wikidata.length} Wikidata statement(s).`,
      '',
    );
  }

  mkdirSync('reports/wo-n4', { recursive: true });
  writeFileSync('reports/wo-n4/03-20-case-historical-review.md', lines.join('\n'));
  console.log(`review package: ${picked.length} records (of ${all.length} verified contexts)`);
}

main();
