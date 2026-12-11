/**
 * WO-N5 — chunked composition authoring for large union packs (§8.1).
 *
 * A full union pack (all in-scope Wikipedia paragraphs + all in-scope
 * statements) can exceed a single authoring prompt. This script splits the
 * pack into citation-consistent chunks (passage/statement ids stay GLOBAL,
 * so chunk drafts can be composed and verified against the whole pack):
 *
 *   chunk:  npx tsx scripts/research-n5/chunk-authoring.ts chunk <packName>
 *           → scripts/research-n5/chunks/<packName>/chunkN.prompt.txt
 *             + chunkN.meta.json (evidence ids covered)
 *
 *   seal:   npx tsx scripts/research-n5/chunk-authoring.ts seal <packName>
 *           → composes scripts/research-n5/chunks/<packName>/chunkN.draft.txt
 *             in numeric order, re-runs verifyDraft against the FULL pack
 *             (hard gate, never relaxed), writes
 *             data/research/authored-n5/<packName>.json on pass and updates
 *             the context file (narrative_text/headline/verification).
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildAuthorPrompt, verifyDraft } from '../../src/research/prompt';
import type { EvidencePack } from '../../src/research/workspace';

const PACKS_DIR = 'data/research/entity-time/packs';
const CHUNKS_DIR = 'scripts/research-n5/chunks';
const DRAFTS_DIR = 'scripts/research-n5/drafts';
const AUTHORED_DIR = 'data/research/authored-n5';
const ET_DIR = 'data/research/entity-time';

/** Soft per-chunk evidence budget (characters of passage text). */
const CHUNK_CHAR_BUDGET = 45_000;

function safe(name: string): string {
  return name.replace(/[^a-zA-Z0-9_-]/g, '_');
}

function loadPack(packName: string): EvidencePack {
  const path = join(PACKS_DIR, `${packName}.json`);
  if (!existsSync(path)) throw new Error(`pack not found: ${path}`);
  return JSON.parse(readFileSync(path, 'utf8')) as EvidencePack;
}

function chunkPack(pack: EvidencePack): Array<{ passages: EvidencePack['passages']; statements: EvidencePack['statements']; includeK2: boolean }> {
  const chunks: Array<{ passages: EvidencePack['passages']; statements: EvidencePack['statements']; includeK2: boolean }> = [];
  let curPassages: EvidencePack['passages'] = [];
  let chars = 0;
  for (const passage of pack.passages) {
    if (chars > 0 && chars + passage.text.length > CHUNK_CHAR_BUDGET) {
      chunks.push({ passages: curPassages, statements: [], includeK2: false });
      curPassages = [];
      chars = 0;
    }
    curPassages.push(passage);
    chars += passage.text.length;
  }
  if (curPassages.length > 0 || chunks.length === 0) {
    chunks.push({ passages: curPassages, statements: [], includeK2: false });
  }
  // Distribute statements round-robin across chunks so every chunk keeps its
  // share of the structured stream without dropping any.
  pack.statements.forEach((s, i) => chunks[i % chunks.length]!.statements.push(s));
  chunks[0]!.includeK2 = true;
  return chunks;
}

function chunkPrompt(pack: EvidencePack, chunk: { passages: EvidencePack['passages']; statements: EvidencePack['statements']; includeK2: boolean }, part: number, total: number): string {
  const subPack: EvidencePack = {
    ...pack,
    passages: chunk.passages,
    statements: chunk.statements,
  };
  const base = buildAuthorPrompt(subPack);
  const composition =
    `\n\nCOMPOSITION: This is part ${part} of ${total} of a longer account. ` +
    `Write ONLY the portion of the account supported by the evidence in THIS part; ` +
    `do not summarize other parts, do not write an introduction or conclusion. ` +
    `Citations use the global evidence ids shown here. Start directly with the history.`;
  return base + composition;
}

function doChunk(packName: string): void {
  const pack = loadPack(packName);
  const chunks = chunkPack(pack);
  const outDir = join(CHUNKS_DIR, packName);
  mkdirSync(outDir, { recursive: true });
  chunks.forEach((chunk, i) => {
    const prompt = chunkPrompt(pack, chunk, i + 1, chunks.length);
    writeFileSync(join(outDir, `chunk${i + 1}.prompt.txt`), prompt);
    writeFileSync(
      join(outDir, `chunk${i + 1}.meta.json`),
      JSON.stringify({
        passages: chunk.passages.map((p) => p.passage_id),
        statements: chunk.statements.map((s) => s.fact_id),
        includeK2: chunk.includeK2,
      }),
    );
  });
  console.log(`chunks: ${chunks.length} for ${packName}`);
}

function headlineFor(pack: EvidencePack): string {
  const from = pack.interval.from ?? '?';
  const to = pack.interval.to ?? '?';
  return `${pack.entityName}, ${from}–${to}`;
}

/**
 * Chunk prompts renumber evidence per chunk (buildAuthorPrompt indexes the
 * sub-pack). The verifier and the audit resolve citations against the FULL
 * pack, so at seal time every [P#]/[S#] (and skip-file id) must be mapped
 * from chunk-display space back to global pack space:
 *   passages:  chunk c covers a contiguous global slice starting at offset_c;
 *   statements: round-robin — display i (1-based) of chunk c (0-based) is
 *              global c + (i-1)*chunkCount + 1.
 * Range citations are expanded before mapping and re-compressed after.
 */
function translateIds(
  text: string,
  kind: 'P' | 'S',
  displayToGlobal: (display: number) => number,
): string {
  const expanded = text.replace(
    new RegExp(`\\[${kind}(\\d+)\\]\\s*[-–—]\\s*(?:\\[${kind})?(\\d+)\\]?`, 'g'),
    (_m, from: string, to: string) => {
      const ids: string[] = [];
      for (let i = Number(from); i <= Number(to); i++) ids.push(`[${kind}${i}]`);
      return ids.join(' ');
    },
  );
  const mapped = expanded.replace(
    new RegExp(`\\[${kind}(\\d+)\\]`, 'g'),
    (_m, display: string) => `[${kind}${displayToGlobal(Number(display))}]`,
  );
  // Re-compress strictly increasing consecutive runs into ranges for prose brevity.
  const pattern = new RegExp(`\\[${kind}(\\d+)\\](?:\\s*[-–—]\\s*\\[${kind}\\d+\\])+`, 'g');
  return mapped.replace(pattern, (run) => {
    const ids = [...run.matchAll(new RegExp(`\\[${kind}(\\d+)\\]`, 'g'))].map((m) => Number(m[1]));
    const globals = ids.map(displayToGlobal);
    return `[${kind}${Math.min(...globals)}]-[${kind}${Math.max(...globals)}]`;
  });
}

function doSeal(packName: string): void {
  const pack = loadPack(packName);
  const chunkDir = join(CHUNKS_DIR, packName);
  const chunks = chunkPack(pack);
  const draftFiles = readdirSync(chunkDir)
    .filter((f) => /^chunk\d+\.draft\.txt$/.test(f))
    .sort((a, b) => Number(/chunk(\d+)/.exec(a)![1]) - Number(/chunk(\d+)/.exec(b)![1]));
  if (draftFiles.length === 0) throw new Error(`no chunk drafts for ${packName}`);
  const chunkCount = chunks.length;
  let passageOffset = 0;
  const translatedParts: string[] = [];
  let translatedSkips: Array<{ id: string; reason: string }> = [];
  chunks.forEach((chunk, c) => {
    const draftFile = draftFiles[c];
    if (!draftFile) return;
    const raw = readFileSync(join(chunkDir, draftFile), 'utf8');
    const pOffset = passageOffset;
    const translated = translateIds(
      translateIds(raw, 'P', (d) => pOffset + d),
      'S',
      (d) => c + (d - 1) * chunkCount + 1,
    );
    translatedParts.push(translated.trim());
    const skipFile = join(chunkDir, `chunk${c + 1}.skip.json`);
    if (existsSync(skipFile)) {
      const rows = JSON.parse(readFileSync(skipFile, 'utf8')) as Array<{ id: string; reason: string }>;
      for (const row of rows) {
        const kind = row.id[0] as 'P' | 'S';
        const display = Number(row.id.slice(1));
        const globalId = kind === 'P' ? `P${pOffset + display}` : `S${c + (display - 1) * chunkCount + 1}`;
        translatedSkips.push({ id: globalId, reason: row.reason });
      }
    }
    passageOffset += chunk.passages.length;
  });
  const composed = translatedParts.join('\n\n');
  const result = verifyDraft(pack, composed);
  if (!result.passed) {
    writeFileSync(join(chunkDir, 'verify-failures.json'), JSON.stringify(result, null, 2));
    console.error(`verify FAILED for ${packName}: ${result.problems.join('; ')}`);
    process.exitCode = 1;
    return;
  }
  mkdirSync(AUTHORED_DIR, { recursive: true });
  writeFileSync(
    join(AUTHORED_DIR, `${packName}.json`),
    JSON.stringify({ case_id: pack.case_id, draft: composed, model: 'N5-chunked-composition', headline: headlineFor(pack), wordCount: result.wordCount }, null, 1) + '\n',
  );
  writeFileSync(
    join(AUTHORED_DIR, `${packName}.skips.json`),
    JSON.stringify(translatedSkips, null, 1) + '\n',
  );
  // Update the context file so the runtime index picks the account up.
  const slug = pack.case_id.replace(/^ctx:/, '').replace(/:.*/,'');
  const ctxPath = join(ET_DIR, slug, `ctx_${safe(pack.case_id.replace(/^ctx:/, ''))}.json`);
  if (existsSync(ctxPath)) {
    const ctx = JSON.parse(readFileSync(ctxPath, 'utf8')) as Record<string, unknown>;
    ctx.narrative_text = composed;
    ctx.narrative_headline = headlineFor(pack);
    ctx.verification_passed = true;
    writeFileSync(ctxPath, JSON.stringify(ctx, null, 1) + '\n');
  } else {
    console.error(`context file not found for ${pack.case_id}: ${ctxPath}`);
  }
  console.log(`sealed ${packName}: ${result.wordCount} words, ${result.citations.length} citations`);
}

const mode = process.argv[2];
const packName = process.argv[3];
if (!packName) {
  console.error('usage: chunk-authoring.ts <chunk|seal> <packName>');
  process.exit(2);
}
if (mode === 'chunk') doChunk(packName);
else if (mode === 'seal') doSeal(packName);
else {
  console.error('unknown mode');
  process.exit(2);
}
