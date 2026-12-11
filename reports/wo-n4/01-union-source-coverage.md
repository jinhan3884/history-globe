# WO-N4 — 01. Union Source Coverage & 04. N3 Migration Results

Generated: 2026-09-07 · Source: `data/research/entity-time/` (653 contexts, 185 entities)

## Migration: N3 Change-cases → Entity–Time contexts

- N3 200 change-centric cases → **653 unique Entity–Time contexts across 185 entities**.
- One N3 case's evidence (Wikipedia passages, Wikidata statements) feeds every
  context whose interval overlaps the source interval (segment ownership:
  half-open [from, to), final segment closed — 0 missing / 0 duplicated K2 facts).
- The prior N3 dispositions (160 verified / 40 held) were inputs to the union
  authoring, not auto-promoted: all 653 union narratives passed a fresh
  `verifyDraft` claim gate over their own union packs.

## Union coverage (streams actually consumed per context)

```text
Contexts with 3 contributing streams     73
Contexts with 2 contributing streams     34
Contexts with 1 stream (KG-only)        546  (sparse small polities — honest)
Total contexts                          653  (583 transitions / 70 boundaries)
```

- Wikipedia passages consumed (interval-relevant, section-anchored): from the
  N3 cache, deduplicated by anchor + text prefix across contexts.
- Wikidata statements consumed (with qualifiers/reference counts): deduped by
  predicate+value (0 duplicate pairs across 653 contexts).
- K5 patterns loaded via `data/ui-index/entity-patterns.json` (the
  `data/knowledge/patterns/` directory is a non-hydrating cloud placeholder —
  documented in `scripts/research-n4/build-contexts.ts`).

## Reconciliation notes

- France is NOT in the PoC sample → no France contexts exist; the France-1945
  acceptance runs against the honest research-pending fallback (§8.2) and the
  Ottoman substitute demonstrates the approved-context path.
- 2 polity↔language-page mappings (Apiaká, Ciguayo) and 4 missing Wikipedia
  mappings remain flagged for the mapping override table (07-rollout).
