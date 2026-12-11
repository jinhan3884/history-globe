/**
 * WO-N3 Phase 1/2 — verify authored drafts, finalize ResearchCases, and emit
 * the manual-review package.
 *
 * Usage: npx tsx scripts/research-n3/finalize-cases.ts [--limit N]
 */
import { readFileSync, writeFileSync, existsSync, readdirSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { verifyDraft } from '../../src/research/prompt';
import { buildDataNote } from '../../src/changeCause/narrative';
import type {
  EvidencePack,
  ResearchCase,
  ResearchNarrative,
  SourceCoverage,
} from '../../src/research/workspace';
import type {
  ChangeCauseRecord,
  ChangeRecord,
  DbTable,
} from '../../src/changeCause/types';

const CASES_DIR = 'data/research/cases';
const PACKS_DIR = 'data/research/packs';
const AUTHORED_DIR = 'data/research/authored';

function safe(name: string): string {
  return name.replace(/[^a-zA-Z0-9_-]/g, '_');
}

function main(): void {
  const limitArg = process.argv.indexOf('--limit');
  const limit =
    limitArg >= 0 ? Number(process.argv[limitArg + 1]) : Number.MAX_SAFE_INTEGER;

  const changes = (JSON.parse(
    readFileSync('data/change-cause/changes.json', 'utf8'),
  ) as { table: ChangeRecord[] }).table;
  const changeById = new Map(changes.map((c) => [c.change_id, c]));
  const causes = (JSON.parse(
    readFileSync(join('data/change-cause/change-causes.json'), 'utf8'),
  ) as { table: ChangeCauseRecord[] }).table;
  const causeByChange = new Map<string, ChangeCauseRecord[]>();
  for (const c of causes) {
    const list = causeByChange.get(c.change_id) ?? [];
    list.push(c);
    causeByChange.set(c.change_id, list);
  }

  const authoredFiles = readdirSync(AUTHORED_DIR).filter((f) =>
    f.endsWith('.json'),
  );
  let finalized = 0;
  let passed = 0;
  let failed = 0;
  const summary: Array<{
    case_id: string;
    classification: string;
    passed: boolean;
    words: number;
    completion: string;
    problems: string[];
  }> = [];

  for (const file of authoredFiles.slice(0, limit)) {
    const authored = JSON.parse(
      readFileSync(join(AUTHORED_DIR, file), 'utf8'),
    ) as { case_id: string; prompt: string; draft: string; model: string };
    const caseFile = join(CASES_DIR, `${safe(authored.case_id)}.json`);
    if (!existsSync(caseFile)) continue;
    const researchCase = JSON.parse(readFileSync(caseFile, 'utf8')) as ResearchCase & {
      evidence?: Array<Record<string, unknown>>;
    };
    const packFile = join(PACKS_DIR, `${safe(authored.case_id)}.json`);
    if (!existsSync(packFile)) continue;
    const pack = JSON.parse(readFileSync(packFile, 'utf8')) as EvidencePack;

    const verification = verifyDraft(pack, authored.draft);
    const change = changeById.get(researchCase.change_ids[0] ?? '');
    const dataNote = change
      ? buildDataNote(
          change,
          researchCase.interval.from,
          researchCase.interval.to,
          null,
        )
      : '';

    let completionStatus: ResearchCase['completion_status'];
    if (!verification.passed) {
      completionStatus = 'REQUIRES_MANUAL_REVIEW';
      failed += 1;
    } else if (researchCase.case_kind === 'DATASET_BOUNDARY') {
      completionStatus = 'COMPLETE_SOURCE_GROUNDED';
      passed += 1;
    } else {
      const statuses = (causeByChange.get(researchCase.change_ids[0] ?? '') ?? []).map(
        (c) => c.causal_status,
      );
      completionStatus =
        statuses.includes('CONFIRMED')
          ? 'COMPLETE_SOURCE_GROUNDED'
          : 'COMPLETE_WITH_RESEARCHED_UNCERTAINTY';
      passed += 1;
    }

    const narrative: ResearchNarrative = {
      text: authored.draft,
      word_count: verification.wordCount,
      citations: verification.citations,
      verification_passed: verification.passed,
      verification_problems: verification.problems,
      model: authored.model,
      classification:
        researchCase.case_kind === 'HISTORICAL_TRANSITION'
          ? 'HISTORICAL_TRANSITION'
          : 'DATASET_BOUNDARY',
      data_note: dataNote,
      verification_status: verification.passed ? 'VERIFIED' : 'UNVERIFIED',
    };
    researchCase.narrative = narrative;
    researchCase.completion_status = completionStatus;

    // Mark which evidence items the narrative actually cited.
    for (const coverage of researchCase.source_coverage as SourceCoverage[]) {
      coverage.items_used_in_narrative = verification.citations.filter(
        (c) =>
          (coverage.source_stream === 'D_WIKIPEDIA' && c.startsWith('P')) ||
          (coverage.source_stream === 'C_WIKIDATA' && c.startsWith('S')) ||
          (coverage.source_stream === 'B_K2' && c === 'K2'),
      );
      if (coverage.retrieval_status === 'USED' && coverage.items_used_in_narrative.length > 0) {
        coverage.items_used_in_narrative = coverage.items_used_in_narrative.map(
          (c) => `${coverage.source_stream}:${c}`,
        );
      }
    }

    writeFileSync(caseFile, JSON.stringify(researchCase, null, 2));
    finalized += 1;
    summary.push({
      case_id: authored.case_id,
      classification: narrative.classification,
      passed: verification.passed,
      words: verification.wordCount,
      completion: completionStatus ?? 'REQUIRES_MANUAL_REVIEW',
      problems: verification.problems,
    });
  }

  // Manual-review package (§18-style, N3 fields) — written from the summary
  // plus the authored prose after finalization.
  const reviewLines: string[] = [
    '# WO-N3 — 20-case Manual Review Package (Phase 1 proof)',
    '',
    `Finalized: ${new Date().toISOString()} · verified drafts: ${passed}, needs manual review: ${failed}`,
    '',
  ];
  for (const row of summary) {
    const authored = JSON.parse(
      readFileSync(join(AUTHORED_DIR, `${safe(row.case_id)}.json`), 'utf8'),
    ) as { draft: string };
    reviewLines.push(
      `## ${row.case_id}`,
      '',
      `- classification: ${row.classification} · words: ${row.words} · verification: ${row.passed ? 'PASS' : 'FAIL ' + row.problems.join('; ')} · completion: **${row.completion}**`,
      '',
      `**Narrative.** ${authored.draft}`,
      '',
    );
  }
  mkdirSync('reports/wo-n3', { recursive: true });
  writeFileSync('reports/wo-n3/03-20-case-manual-review.md', reviewLines.join('\n'));

  console.log(
    `finalized: ${finalized} (pass ${passed}, manual-review ${failed})`,
  );
  writeFileSync(
    'data/research/n3-finalize-summary.json',
    JSON.stringify({ generatedAt: new Date().toISOString(), summary }, null, 2),
  );
}

main();
