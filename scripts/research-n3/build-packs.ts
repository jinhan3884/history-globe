/**
 * WO-N3 — builds bounded EvidencePacks from the ResearchCase JSONs produced
 * by scripts/research-n3/build-cases.ts.
 *
 * Usage: npx tsx scripts/research-n3/build-packs.ts [--limit N]
 * Output: data/research/packs/<safe case_id>.json
 */
import {
  existsSync,
  readFileSync,
  writeFileSync,
  mkdirSync,
  readdirSync,
} from 'node:fs';
import { join } from 'node:path';
import type { EvidencePack, ResearchCase } from '../../src/research/workspace';

const CASES_DIR = 'data/research/cases';
const PACKS_DIR = 'data/research/packs';

function safe(name: string): string {
  return name.replace(/[^a-zA-Z0-9_-]/g, '_');
}

interface ChangeRow {
  change_id: string;
  change_type: string;
  area_before_km2: number | null;
  area_after_km2: number | null;
  area_added_km2: number;
  area_lost_km2: number;
  net_area_change_km2: number;
  affected_region_label: string | null;
}

interface CauseRow {
  change_cause_id: string;
  change_id: string;
  cause_type: string;
  causal_status: string;
  research_status: string;
  notes_short: string | null;
}

function main(): void {
  const limitArg = process.argv.indexOf('--limit');
  const limit =
    limitArg >= 0 ? Number(process.argv[limitArg + 1]) : Number.MAX_SAFE_INTEGER;
  mkdirSync(PACKS_DIR, { recursive: true });

  const changes = (JSON.parse(
    readFileSync(join('data/change-cause/changes.json'), 'utf8'),
  ) as { table: ChangeRow[] }).table;
  const changeById = new Map(changes.map((c) => [c.change_id, c]));
  const causes = (JSON.parse(
    readFileSync(join('data/change-cause/change-causes.json'), 'utf8'),
  ) as { table: CauseRow[] }).table;
  const causeByChange = new Map<string, CauseRow>();
  const rank = (status: string): number =>
    status === 'CONFIRMED' ? 3 : status === 'PROBABLE' ? 2 : status === 'DISPUTED' ? 1 : 0;
  for (const c of [...causes].sort(
    (a, b) => rank(b.causal_status) - rank(a.causal_status) || b.confidence - a.confidence,
  )) {
    if (!causeByChange.has(c.change_id)) causeByChange.set(c.change_id, c);
  }

  // Classification authority: N2 classification artifact (appearance/
  // observation_end = DATASET_BOUNDARY), falling back to the case kind.
  const n2Classification = existsSync(
    join('data/change-cause/n2-classification.json'),
  )
    ? new Map(
        (
          JSON.parse(
            readFileSync(join('data/change-cause/n2-classification.json'), 'utf8'),
          ) as { table: Array<{ change_id: string; classification: string }> }
        ).table.map((row) => [row.change_id, row.classification]),
      )
    : new Map<string, string>();

  const knowledge = JSON.parse(
    readFileSync('data/knowledge/entities-knowledge.json', 'utf8'),
  ) as {
    knowledge: Record<
      string,
      { entityId: string; wikipedia?: { url?: string } | null }
    >;
  };

  const files = readdirSync(CASES_DIR).filter(
    (f) => f.endsWith('.json') && f !== 'index.json',
  );
  let built = 0;
  for (const file of files) {
    if (built >= limit) break;
    const researchCase = JSON.parse(
      readFileSync(join(CASES_DIR, file), 'utf8'),
    ) as ResearchCase & {
      evidence?: Array<{
        evidence_id: string;
        source_type: string;
        source_title: string;
        source_item_id: string | null;
        relevant_excerpt_or_evidence_note: string;
      }>;
    };
    const changeId = researchCase.change_ids[0] ?? '';
    const change = changeById.get(changeId);
    if (!change) continue;
    const classification =
      n2Classification.get(changeId) ??
      (researchCase.case_kind === 'HISTORICAL_TRANSITION'
        ? 'HISTORICAL_TRANSITION'
        : 'DATASET_BOUNDARY');

    // WO-N5 §8.1: no top-k pruning — every stream evidence item is included.
    const wikiEvidence = (researchCase.evidence ?? []).filter(
      (row) => row.source_type === 'WIKIPEDIA',
    );
    const passages = wikiEvidence.map((row, index) => ({
      passage_id: `P${index + 1}`,
      section_title:
        /anchor=([^;]+)/.exec(row.source_item_id ?? '')?.[1] ?? 'History',
      section_anchor: row.source_item_id ?? '',
      text: row.relevant_excerpt_or_evidence_note,
      source_url:
        row.canonical_url ?? `https://en.wikipedia.org/wiki/${row.source_title}`,
    }));

    // Wikidata statements with qualifiers + reference counts.
    const statements = researchCase.historical_facts
      .filter((fact) => fact.fact_type === 'WIKIDATA_STATEMENT')
      .map((fact, index) => ({
        fact_id: `S${index + 1}`,
        predicate: fact.predicate,
        value: fact.value,
        qualifiers:
          (fact as unknown as { qualifiers?: string[] }).qualifiers ?? [],
        references: (fact as unknown as { references?: number }).references ?? 0,
        source_url: null,
      }));

    const priorCause = causeByChange.get(changeId) ?? null;

    const pack: EvidencePack = {
      case_id: researchCase.case_id,
      entityName: researchCase.historical_entity_name,
      interval: researchCase.interval,
      classification:
        classification === 'HISTORICAL_TRANSITION'
          ? 'HISTORICAL_TRANSITION'
          : 'DATASET_BOUNDARY',
      changeSummary: {
        changeType: change.change_type,
        areaBeforeKm2: change.area_before_km2,
        areaAfterKm2: change.area_after_km2,
        areaAddedKm2: change.area_added_km2,
        areaLostKm2: change.area_lost_km2,
        netAreaChangeKm2: change.net_area_change_km2,
        regionLabel: change.affected_region_label,
      },
      historicalStatusLine: null,
      passages,
      statements,
      priorCause: priorCause
        ? {
            cause_type: priorCause.cause_type,
            causal_status: priorCause.causal_status,
            research_status: priorCause.research_status,
            notes_short: priorCause.notes_short,
          }
        : null,
    };
    writeFileSync(
      join(PACKS_DIR, `${safe(researchCase.case_id)}.json`),
      JSON.stringify(pack, null, 2),
    );
    built += 1;
  }
  console.log(`packs built: ${built}`);
}

main();
