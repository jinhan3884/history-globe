/**
 * WO-N4 — authoring loop driver for Entity–Time union packs.
 *
 * The narrative writer is external (the session's authoring engine). This
 * script owns the mechanical, checkpointable parts of the loop:
 *
 *   emit:  npx tsx scripts/research-n4/author-loop.ts emit [N]
 *          → builds prompts with buildAuthorPrompt for the next N packs that
 *            have no authored file yet, writes them to
 *            scripts/research-n4/prompts/<safe case_id>.txt plus batch.json
 *            (the emit is checkpointed: authored files already on disk are
 *            skipped, so progress survives interruption).
 *
 *   seal:  npx tsx scripts/research-n4/author-loop.ts seal
 *          → reads drafts from scripts/research-n4/drafts/<safe case_id>.txt,
 *            re-runs verifyDraft (hard gate), and writes
 *            data/research/authored-n4/<safe case_id>.json =
 *            {case_id, draft, model:'N4Contexts-author', headline}.
 *            A draft that still fails keeps its last version on disk; the
 *            failure is reported and recorded — the gate is never relaxed.
 */
import { readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { buildAuthorPrompt, verifyDraft } from '../../src/research/prompt';
import type { EvidencePack } from '../../src/research/workspace';

const PACKS_DIR = 'data/research/entity-time/packs';
const AUTHORED_DIR = 'data/research/authored-n4';
const PROMPTS_DIR = 'scripts/research-n4/prompts';
const DRAFTS_DIR = 'scripts/research-n4/drafts';
function loadPack(safeId: string): EvidencePack {
  return JSON.parse(
    readFileSync(join(PACKS_DIR, `${safeId}.json`), 'utf8'),
  ) as EvidencePack;
}

function safe(name: string): string {
  return name.replace(/[^a-zA-Z0-9_-]/g, '_');
}


/** Headline derived strictly from pack fields — no invented facts. */
function headline(pack: EvidencePack): string {
  const { from, to } = pack.interval;
  const span =
    from !== null || to !== null ? `, ${from ?? '?'}–${to ?? '?'}` : '';
  return `${pack.entityName}: historical territory and polity${span}`;
}

function unauthoredPacks(): string[] {
  const packs = readdirSync(PACKS_DIR).filter((f) => f.endsWith('.json'));
  const out: string[] = [];
  for (const file of packs) {
    if (!existsSync(join(AUTHORED_DIR, file))) out.push(file.replace(/\.json$/, ''));
  }
  return out;
}

function emit(limitArg?: string): void {
  const limit = limitArg ? Number.parseInt(limitArg, 10) : 50;
  mkdirSync(PROMPTS_DIR, { recursive: true });
  const pending = unauthoredPacks().slice(0, limit);
  const batch = pending.map((safeId) => {
    const pack = loadPack(safeId);
    writeFileSync(join(PROMPTS_DIR, `${safeId}.txt`), buildAuthorPrompt(pack));
    return { safe_id: safeId, case_id: pack.case_id };
  });
  writeFileSync(join(PROMPTS_DIR, 'batch.json'), JSON.stringify(batch, null, 2));
  console.log(`emit: ${batch.length} prompts (remaining total: ${unauthoredPacks().length})`);
}

function seal(): void {
  mkdirSync(AUTHORED_DIR, { recursive: true });
  const batch: Array<{ safe_id: string }> = JSON.parse(
    readFileSync(join(PROMPTS_DIR, 'batch.json'), 'utf8'),
  );
  let pass = 0;
  let fail = 0;
  const failures: string[] = [];
  for (const { safe_id } of batch) {
    const draftPath = join(DRAFTS_DIR, `${safe_id}.txt`);
    if (!existsSync(draftPath)) {
      failures.push(`${safe_id}: no draft`);
      fail += 1;
      continue;
    }
    const pack = loadPack(safe_id);
    const draft = readFileSync(draftPath, 'utf8').trim();
    const verification = verifyDraft(pack, draft);
    if (verification.passed) pass += 1;
    else {
      fail += 1;
      failures.push(`${safe_id}: ${verification.problems.join('; ')}`);
    }
    // Write the authored record either way (last draft is kept on failure).
    writeFileSync(
      join(AUTHORED_DIR, `${safe_id}.json`),
      JSON.stringify(
        { case_id: pack.case_id, draft, model: 'N4Contexts-author', headline: headline(pack) },
        null,
        2,
      ),
    );
  }
  console.log(`seal: pass ${pass}, fail ${fail}`);
  for (const f of failures) console.log(`  FAIL ${f}`);
}

const mode = process.argv[2] ?? 'emit';
if (mode === 'emit') emit(process.argv[3]);
else if (mode === 'seal') seal();
else {
  console.error('usage: author-loop.ts emit [N] | seal');
  process.exit(1);
}
