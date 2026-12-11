# WO-N3 — 02. Ingestion & Research Architecture

## Components

```text
scripts/research-n3/
  retrieve-wikipedia-history.ts   MediaWiki action=parse: sections list →
                                  per-section text (HTML stripped). Cache:
                                  data/research/cache/wikipedia/<title>.json.
                                  1 req/2s limiter, UA header, retry-once with
                                  Retry-After on 429.
  wikidata-facts.ts               Statement extraction from cached
                                  wbgetentities docs: P571, P576, P1365, P1366,
                                  P155, P156 (always relevant) and P36 (windowed,
                                  dated overlap with [from-20, to+20]).
                                  Qualifiers P580/P582/P585 + reference counts
                                  retained per statement.
  build-cases.ts                  Orchestrator: assembles ResearchCase JSONs
                                  (data/research/cases/<safe_id>.json +
                                  index.json) with four-stream SourceCoverage.
  build-packs.ts                  Bounded EvidencePacks for authoring
                                  (≤14 passages, ≤10 statements per pack).
  finalize-cases.ts               verifyDraft claim gate → ResearchNarrative +
                                  completion_status; per-case audit rows.
src/research/
  workspace.ts                    ResearchCase/SourceCoverage/HistoricalFact/
                                  WorkspaceEvidence/ResearchNarrative types.
  prompt.ts                       buildAuthorPrompt (bounded pack) +
                                  verifyDraft (citations resolve, years
                                  grounded, meta-narrator banned, length
                                  bands 100–420).
```

## Authoring protocol (WO-N3 §12 "source-bounded drafting")

1. Deterministic code builds the EvidencePack (no free-form context).
2. The authoring LLM receives the pack + fixed rules: cite inline [P#]/[S#]/[K2],
   no facts beyond the pack, no meta-narrator vocabulary, historical actors as
   subjects, unresolved causes stated as unresolved.
3. `verifyDraft` gates the output: citation resolution, ≥1 content citation,
   year grounding against the pack, meta-narrator ban, 100–420 words.
4. Fail → REQUIRES_MANUAL_REVIEW with recorded problems (draft kept, marked
   unverified). Pass → completion_status assigned
   (COMPLETE_SOURCE_GROUNDED for CONFIRMED/boundary-with-context,
   COMPLETE_WITH_RESEARCHED_UNCERTAINTY for PROBABLE/UNKNOWN_AFTER_RESEARCH).

## Caching / cost control

- Wikipedia section+text fetches: cached per title (per-section granularity),
  stale failed fetches auto-retried after 1h; ~1 req/2s.
- Wikidata: first reads hit the C1 cache (data/change-cause/cache/wikidata/);
  wbgetentities fallback writes into the same cache.
- SPARQL (N1) responses cached under data/change-cause/cache/n1/.
- All runs idempotent: full 20-case re-run from warm cache < 1s.
