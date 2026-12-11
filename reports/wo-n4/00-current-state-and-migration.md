# WO-N4 Phase 0 — Current State & Migration Plan

Generated: 2026-09-07 · All counts re-verified against files this session.

## 1. Actual state

### Data
- `data/change-cause/narratives.json` — 11,670 N2 deterministic narratives
  (Change-keyed; served to the runtime panel via
  `data/change-cause/ui-bundle.json` + per-entity chunks
  `data/change-cause/narratives/<slug>.json`).
- `data/research/cases/*.json` — 200 N3 ResearchCases keyed by
  **change_id** (Change-centric), each with four-stream coverage ledgers
  (USED 586 / INSPECTED 160 / UNAVAILABLE 29 / AMBIGUOUS 25 / FAILED 0 /
  NOT_ATTEMPTED 0), evidence rows (Wikipedia History passages with section
  anchors; Wikidata statements with qualifiers/references) and 160 verified /
  40 withheld authored drafts (`data/research/authored/*.json`).
- Caches: `data/research/cache/wikipedia/` (section+text per title),
  `data/change-cause/cache/wikidata/` (295 entity docs), `cache/n1/` (525).
- KG streams available but NOT part of the narrative path:
  `data/knowledge/events/events.json` (1,357 K3 events),
  `data/knowledge/relationships/relationships.json` (2,679 K4),
  `data/knowledge/patterns/patterns.json` (K5), `data/kg/nodes.json`
  (9,899 spatial states), `data/ui-index/entity-*.json` (runtime indexes).

### Code path producing the wrong default
`src/ui/knowledgePanel.ts → renderNarrativeSection()`:
`if (!change) { content.append(emptyEl('No territorial change selected.')) }`
— the narrative section is keyed on the selected **change**; entities without
changes (or before a selection) render the empty state. The narrative
resolution itself is `getNarrativeForChange(bundle, entityId, changeId)`
(Change-keyed).

## 2. Migration plan

1. **Union contexts** (`scripts/research-n4/build-contexts.ts`): for each
   entity in the PoC, one HistoricalContext per observation-interval segment
   (interval = [observationYear_i, observationYear_{i+1}] of that entity;
   boundary records fold into their interval). Context merges:
   - KG stream: K2 changes inside the interval, K3 events with
     involvedEntities∋entity and year inside, K4 relationships with the
     entity as endpoint and year inside, K5 pattern summaries for the entity,
     spatial states (areas).
   - Wikipedia stream: passages from the N3 caches (already interval-matched)
     for the entity's title.
   - Wikidata stream: cached entity statements (qualifiers/references).
   Output: `data/research/entity-time/<slug>/<safe-context>.json` + index.
2. **Authoring**: union packs → LLM (bounded) → verifyDraft (N3 gate) →
   approved / preliminary statuses. Prior 160 verified N3 drafts are inputs,
   not auto-promotions; the 40 held drafts stay held.
3. **Runtime**: `src/changeCause/entityTime.ts` service — per-entity index of
   approved context narratives; panel resolves Entity+Year → context covering
   the year; no-Change entities still load; change selector becomes a focused
   detail view, never a prerequisite. Stale-response guard already present
   (`seq`).
4. **Fallbacks**: approved N3/N2 narrative → labelled preliminary context →
   research-pending state. Never a bare empty state for a valid entity.

## 3. Compatibility risks

- Context count ≠ 200: entities have irregular slice years; unique
  (entity, interval) contexts are computed at build time and reported.
- UI selector semantics change (change → focused detail); tests
  (`knowledgePanelDom`) assert the selector — updated with the runtime work.
- N2 artifact tests remain valid for the deterministic fallback layer.
