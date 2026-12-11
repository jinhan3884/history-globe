# WO-N5-R1 wave-2 authoring contract (shared, from agent V03)

Repo root: D:/Qnap/Project Alexandria. Work ONLY inside your assigned context
directory `scripts/research-n5/chunks/<ctx>/` plus a temp checker script.
Do not touch other context dirs, do not run formatters/linters/test suites.

## Task
For EACH `chunkN.prompt.txt` (N = 1..M) in your assigned dir:
1. READ it fully (see reading mechanics). It contains authoring rules, an entity
   header (ENTITY/INTERVAL/CLASSIFICATION/SPATIAL CHANGE [K2]), WIKIDATA
   STATEMENTS [S#], and WIKIPEDIA HISTORY PASSAGES [P#]. `chunkN.meta.json`
   lists the exact passage/statement ids belonging to the chunk.
2. WRITE `chunkN.draft.txt` — ONLY flowing historical prose: no headings, no
   bullet lists, no preamble, no meta-commentary, no intro or conclusion
   (each chunk says "part N of M"; start directly with the history).
3. WRITE `chunkN.skip.json` — a JSON array `[{"id": "...", "reason": "..."}]`.

## Reading mechanics (important)
- The `read` tool truncates any line longer than 768 chars. Read the prompt in
  line-range segments covering the WHOLE file. Any line that looks cut off
  (ends mid-word or with "…" / "… l jurisdiction ...") must be re-read with the
  `:raw` selector (e.g. `<path>:215:raw` or whole-file `<path>:raw`) which
  returns full text. NEVER cite evidence you have not actually read.
- Cite ids exactly as printed: [P1], [P54], [S4], [K2].

## Draft rules (machine-verified — violations fail the seal)
- ONLY the prompt's evidence. No outside facts, no padding. If evidence does
  not establish a direct cause, say the direct cause remains unresolved; never
  invent an event. Thin evidence → state what remains unresolved.
- Every claim needs an inline citation [P#]/[S#]. Cite [K2] exactly once per
  chunk (the SPATIAL CHANGE line), describing the boundary/spatial change in
  plain historical language.
- Keep dates exactly as given in the evidence.
- Every 3-4-digit number you write MUST appear in the prompt text (the
  verifier regex-matches all 3-4 digit numbers). Copy numbers in the prompt's
  exact form. Spatial/area figures COMMA-FREE (e.g. 28748). Percent figures in
  WORDS ("seventy per cent"). Spell any other small number as a word rather
  than introducing a digit not in the evidence.
- Forbidden phrases (never write): "the atlas", "History Atlas", "the
  dataset", "the database", "the polygon", "the map shows", "recorded slice",
  "the pipeline", "this narrative", "research product", "dataset boundary".
- Historical actors are the subjects; neutral researcher voice.
- Plain paragraphs in chronological order.

## skip.json rules
Include an entry ONLY for these four categories; EVERY other [P#]/[S#] in the
prompt MUST appear as an inline citation in the draft:
1. raw JSON registry values: coordinates, quantities/census counts, ISO and
   other codes, Q-id references, flag emoji, demonym translations in foreign
   languages (P1549), timezone/currency codes.
2. file/image/map/audio/category references: filenames, ".svg" entries,
   category/main-category refs (P373, P910), locator-map images.
3. bibliographic fragments: passages that are only an ISBN, page number,
   reference/citation remainder, or "Archived from... Retrieved..." scrap.
4. out-of-interval passages: the passage's content lies entirely outside the
   chunk's interval. The reason MUST be dated, e.g. "content describes
   1468-1479, outside the 1914-1920 interval".
Rules: a skipped id must NOT appear in the draft; a cited id must NOT appear
in skip.json. If a passage is background that still bears directly on the
interval (state of the country at the interval's start, actors active within
the interval), CITE it rather than skipping it; summarize it in one or two
sentences anchored in the interval. When in doubt, cite. Bibliographic-only
and registry-only ids are always safe skips. If a statement is skipped, do not
assert its information (e.g. a date) in prose without a different citation.

## Completeness
Weave EVERY usable [P#] into the narrative; adjacent same-topic passages can
support one sentence with multiple citations. Never omit documented in-interval
evidence because the account gets long; never pad with invented material.

## Self-verification (REQUIRED, per chunk, fix until clean)
Model a small temp checker on `scripts/research-n5/chunks/verify_ctx_france_1960-1994.py`
(read it). Per chunk check:
- draft.txt and skip.json exist; skip.json parses as JSON
- every non-skip id cited; every skip id uncited; no citation ids unknown to
  the prompt (prompt ids = regex \[([SP]\d+)\] over prompt + "K2")
- every 3-4-digit number in draft appears in prompt
- forbidden phrases absent; no stray bracketed text
Print per-chunk OK/PROBLEMS; fix the draft/skip until all OK. Delete your temp
checker file(s) when your dir is fully clean (never delete the France/Ottoman
checker scripts or other dirs' files).

## Report
Return: {ctx, chunks: [{n, words, cited, skipped}], problems: []} where
problems lists anything you could not resolve.
