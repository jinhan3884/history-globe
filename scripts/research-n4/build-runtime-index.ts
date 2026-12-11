/**
 * WO-N4 — builds the per-entity runtime index from verified Entity–Time
 * contexts (consumed by src/changeCause/entityTime.ts).
 *
 * Usage: npx tsx scripts/research-n4/build-runtime-index.ts
 */
import {
  readFileSync,
  writeFileSync,
  mkdirSync,
  readdirSync,
} from 'node:fs';
import { join } from 'node:path';

const ET_DIR = 'data/research/entity-time';

interface ContextFile {
  context_id: string;
  entity_id: string;
  entity_name: string;
  interval: { from: number; to: number };
  classification: string;
  change_ids: string[];
  kg: {
    spatialStates: Array<{ id: string; year: number; areaKm2?: number | null }>;
    changes: Array<{
      change_id: string;
      changeType: string;
      areaAddedKm2?: number;
      areaLostKm2?: number;
      netAreaChangeKm2?: number;
    }>;
    historicalStatusLine: string | null;
  };
  narrative_text?: string | null;
  narrative_headline?: string | null;
  verification_passed?: boolean;
  completion_status?: string;
  source_coverage?: Array<{
    stream: string;
    disposition: string;
    counts: Record<string, number>;
  }>;
}


/**
 * WO-N5 §8.2: method/coverage information belongs in Data Note, built from
 * the context's ACTUAL coverage ledger — never from synthesized metrics.
 */
function dataNoteFor(context: ContextFile): string {
  const parts: string[] = [];
  const changes = context.kg.changes.length;
  if (changes > 0) {
    const added = context.kg.changes.reduce((acc, c) => acc + (c.areaAddedKm2 ?? 0), 0);
    const lost = context.kg.changes.reduce((acc, c) => acc + (c.areaLostKm2 ?? 0), 0);
    parts.push(
      `${changes} indexed territorial ${changes === 1 ? 'change' : 'changes'} (net ${(added - lost).toFixed(0)} km²) from comparisons of dated spatial observations`,
    );
  } else {
    parts.push('no indexed territorial change in this interval');
  }
  for (const stream of context.source_coverage ?? []) {
    const counts = Object.entries(stream.counts)
      .map(([k, v]) => `${v} ${k}`)
      .join(', ');
    parts.push(`${stream.stream}: ${stream.disposition}${counts ? ` (${counts})` : ''}`);
  }
  if (!context.source_coverage) {
    parts.push(
      `coverage ledger: KG ${context.kg.spatialStates.length} spatial states, ${changes} changes`,
    );
  }
  return `Data basis for ${context.interval.from}–${context.interval.to}: ${parts.join('; ')}.`;
}

function main(): void {
  let entities = 0;
  let contextsTotal = 0;
  let approved = 0;
  for (const entityDir of readdirSync(ET_DIR)) {
    const fullPath = join(ET_DIR, entityDir);
    if (entityDir === 'index.json' || entityDir === 'packs') continue;
    let stat;
    try {
      stat = readdirSync(fullPath);
    } catch {
      continue; // not a directory (root index.json)
    }
    const contextIds = stat.filter((f) => f.startsWith('ctx_'));
    if (contextIds.length === 0) continue;
    const runtimeContexts: Array<Record<string, unknown>> = [];
    let entityId = '';
    let entityName = '';
    for (const contextFile of contextIds) {
      const context = JSON.parse(
        readFileSync(join(fullPath, contextFile), 'utf8'),
      ) as ContextFile;
      entityId = context.entity_id;
      entityName = context.entity_name;
      const verified = context.verification_passed === true;
      contextsTotal += 1;
      if (verified) approved += 1;
      runtimeContexts.push({
        context_id: context.context_id,
        from: context.interval.from,
        to: context.interval.to,
        classification: context.classification,
        headline: context.narrative_headline ?? null,
        narrative_text: context.narrative_text ?? null,
        data_note: dataNoteFor(context),
        verification_passed: verified,
        // WO-N5 §9.3: honest completion states. A recorded context status is
        // authoritative; legacy contexts without one fall back to the honest
        // derived value instead of an invented blanket COMPLETE_* label.
        completion_status:
          context.completion_status ??
          (verified
            ? context.classification === 'DATASET_BOUNDARY'
              ? 'COMPLETE_SOURCE_GROUNDED'
              : 'COMPLETE_WITH_RESEARCHED_UNCERTAINTY'
            : 'PRELIMINARY_UNVERIFIED'),
      });
    }
    runtimeContexts.sort((a, b) => (a.from as number) - (b.from as number));
    const index = {
      version: 1,
      entity_id: entityId,
      entity_name: entityName,
      contexts: runtimeContexts,
    };
    writeFileSync(join(fullPath, 'index.json'), JSON.stringify(index, null, 2));
    entities += 1;
  }
  console.log(
    `runtime indexes: ${entities} entities, ${contextsTotal} contexts (${approved} approved narratives)`,
  );
}

main();
