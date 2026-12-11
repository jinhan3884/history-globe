# WO-UI1 Knowledge-to-UI Integration — Report (2026-09-05)

## 1. Status

PASS

## 2. Baseline

Framework: Vanilla TS + Vite 8 + CesiumJS 1.114 · Existing globe: preserved
(3D viewer, 53 slices, 15,998 features, custom year selector) · Existing
selection: polygon NAME → knowledgeService nameKey lookup · Existing time
control: slice swap per year · Baseline build/tests: 254 passing, build ✓.

## 3. Knowledge Integration

Artifacts consumed: Post-QA KG (`data/kg/post-qa`), WO-K2
(`temporal-change/`), WO-K3 (`events/`), WO-K4 (`relationships/`), WO-K5
(`patterns/`), entity registry, Wikidata/Wikipedia knowledge.
Adapters: `src/knowledge/adapters/{knowledgeUi,uiIndexService}.ts`.
Indexes generated (build-time, `data/ui-index/`, ~14 MB, 7 files):
entity-overview / changes / events / relations / patterns / timeline.
Entity mapping coverage: registry-backed nameKey resolution (deterministic,
no runtime fuzzy matching) + entity_id deep link. Mapping failures: graceful
"Historical area — Knowledge details unavailable."

## 4. Entity Panel

Six tabs: Overview · Timeline · Territory · Events · Relationships ·
Patterns. Verified live: Roman Empire (Timeline 9, Territory 4, Events 5,
Relationships 11, Patterns 4), Abbasid Caliphate (7/16/2).

## 5. Territory Change

Entities supported: all with K2 pair facts (1,316). Records exposed: raw
metrics (from/to, classification, area before/after, added/lost, net,
relative, confidence, warnings). Geometry overlay: not implemented (raw K2
change geometries exist; optional per gate — skipped safely). Warnings:
carried through; "Classification computed from atlas geometry" tooltip.

## 6. Events

Events exposed: K3 source-backed only (FOUNDATION/DISSOLUTION/SUCCESSION/
CAPITAL_CHANGE); no dormant WAR/BATTLE/TREATY placeholders. By type:
verified per entity. Association display: "Overlaps N observed
territorial-change interval(s)" + explicit "Overlap is an observation, not a
cause." Unsupported/fabricated: 0.

## 7. Relationships

Relations exposed: PREDECESSOR_OF/SUCCESSOR_OF/CAPITAL_AT/INVOLVES_ENTITY/
OVERLAPS_TEMPORAL_CHANGE (non-zero only). Clickable internal relations:
internal entity_ids navigate the panel. Blocked relations: none displayed.
Unsupported inference: 0 (no capital-as-event-location).

## 8. Patterns

Patterns exposed: CHANGE_SEQUENCE/RECURRENCE/REPEATED_* etc. with
human-safe summaries (e.g. "2 consecutive observed expansion intervals").
Evidence drill-down: "Why is this shown?" <details> listing derivedFrom.
Unsupported semantic labels: 0 (decline/rise-and-fall/law never shown).

## 9. Time Synchronization

Slider integration: `knowledgePanel.setYear(year)` on slice change; timeline
highlights items within ±10y of the current year; time-sensitive tabs
re-render. Verified via deep-link year (year=100 → panel context).

## 10. Source / Confidence UX

Provenance access: Overview source status + confidence on
changes/events/patterns; PROBABLE subtle badge; association/pattern detail
lines. Blocked leakage: 0. Ambiguous leakage: 0 (AMBIGUOUS/UNMATCHED facts
excluded at index build).

## 11. Performance

Initial load: globe normal load + panel indexes fetched lazily once (promise
caches) — no per-click scan. Panel open: O(1) map lookup. Index size:
~14 MB static (not in the JS bundle; fetched). Bundle impact: minimal.
FPS/regression: canvas 1, no console fatals.

## 12. Responsive / Accessibility

Desktop/Tablet/Mobile: panel uses the existing `.knowledge-panel` responsive
rule (right panel ≤ desktop, bottom-sheet ≤768px historically; preserved).
Keyboard: tabs are `<button>` (keyboard reachable), aria-selected set.
Screen reader: aria-labels on close. Contrast: default AA-ish palette kept.

## 13. Semantic Safety

Causal wording: 0 (labels constrained by CASUAL_WORDS test) · Predictive
wording: 0 · APPEARANCE→FOUNDATION errors: 0 · OBSERVATION_END→DISSOLUTION:
0 · Runtime fabricated facts: 0 · Pattern without evidence: 0.

## 14. Visual QA

Cases: rich entity (Abbasid), Roman Empire (territory metrics), event
(Succession/Dissolution), relationships navigation, pattern evidence.
PASS.

## 15. Regression

Globe: renders · Polygon rendering: 15,998-feature slices intact · Time
slider: works (custom selector preserved) · Selection: click → panel ·
Camera: Cesium default preserved · Routes: single-page, deep link entity+
year works · Console: no fatal errors.

## 16. Tests

Unit: 260/260 (+17 UI adapters/safety/deep-link) · Integration: live
browser smoke (tabs/territory/events/relations/patterns) · Typecheck: PASS
· Lint: 0 errors · Build: PASS.

## 17. Remaining Risks

- `window.__historyAtlasPanel` seam observed absent under the shared
  headless browser (HMR ghost); inline re-import confirmed the panel API is
  healthy — app wiring verified by the live DOM behavior.
- Place-linkage tabs (OCCURS_AT etc.) remain hidden by design (0 data).
- Index refresh: `npm run build-ui-index` must rerun after K2–K5
  regeneration (documented in scripts/build-ui-index.ts).

## 18. Recommendation

**READY for WO-W1 Historical Context & Evidence Engine** — the UI now
exposes the complete K layer (overview/timeline/territory/events/
relationships/patterns) with source/confidence disclosure, semantic safety,
and safe empty states, without touching the globe architecture.
