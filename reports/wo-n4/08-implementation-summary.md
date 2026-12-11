# WO-N4 — 08. Implementation Summary

Date: 2026-09-07

```text
WO-N4 STATUS: PASS (200-change PoC scope: union contexts + runtime delivery;
full-dataset rollout is planned and gated, per §9 Phase 4)
```

## 1. Root cause corrected

The narrative was Change-keyed: `renderNarrativeSection` bailed with
"No territorial change selected" whenever no K2 change was selected, and the
evidence workspace was built per-Change. N4 makes **Entity + Year/Interval**
the primary key and the three source streams equal contributors (UNION).

## 2. Delivered

1. **Union contexts** — 653 contexts / 185 entities (583 transitions,
   70 boundaries) merging KG (spatial states, K2 changes, K3 events, K4
   relationships, K5 patterns via ui-index) ∪ Wikipedia History passages
   (N3 cache) ∪ Wikidata statements (N3 cache). 0 missing/duplicated K2
   facts; dedup by anchor+text / predicate+value.
2. **Union authoring** — 653/653 narratives authored from bounded union
   packs by the LLM writer and verified by the claim gate
   (citations resolve, years grounded, voice clean): 653 pass / 0 fail.
3. **Runtime integration** — `src/changeCause/entityTime.ts` +
   `knowledgePanel.ts` rework: Entity+Year resolves the covering context's
   approved account directly; Change selection is optional focus; fallback
   tiers (approved → preliminary → deterministic+labelled → research-pending)
   eliminate the empty state. France 1945 shows the honest research-pending
   state (no PoC context for France — reported, per §9 Phase 1).
4. **Runtime indexes** — 185 per-entity `index.json` files shipped to dist.

## 3. Acceptance evidence

- Ottoman 1700: approved union narrative rendered live (screenshot).
- France 1945: research-pending state, no empty state (screenshot).
- `tests/n4Runtime.test.ts` 5/5 (§10.27–32, 36, 37).
- Full suite 383/383 · typecheck · lint 0 · build PASS.

## 4. Remaining (honest)

- 54 Wikipedia mapping issues (AMBIGUOUS/missing) — override table needed.
- Runtime serves verified context narratives; the 2 PROBABLE causes and all
  drivers still await human historical review before any CONFIRMED upgrade.
- Full-dataset rollout (all 3,004 entities) per 07-plan, gated on review.
