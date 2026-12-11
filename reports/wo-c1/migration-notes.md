# WO-C1 Migration / Compatibility Notes

Date: 2026-09-06

## Legacy Knowledge Panel views — disposition

WO §9 required the primary left-panel presentation to become Narrative → Data → Sources.

| Legacy view | Disposition | Detail |
|---|---|---|
| Overview | **Replaced** | Header now carries name, "Observed in atlas" range, source status; per-change Observed period lives in Data → Observation. |
| Timeline | **Removed from main flow** | Data remains in `data/ui-index/entity-timeline.json` and the selectors; can be restored for a debug view without regeneration. |
| Territory | **Replaced** | Superseded by the change selector + Data → Change group (same ui-index data, now with richer fields when enriched). |
| Events | **Removed from main flow** | K3 events remain in `data/knowledge/events/` and the events table; the panel no longer lists overlap associations (overlap-as-context wording was a safety liability). |
| Relationships | **Removed from main flow** | `entity-relations.json` + K4 artifacts untouched; re-add later via a secondary/debug surface. |
| Patterns | **Removed from main flow** | K5 artifacts untouched. |

No data artifacts were deleted; only the presentation changed. Nothing in `data/ui-index/` was regenerated except by the pre-existing `build-ui-index.ts`.

## Data compatibility

- `data/entities.json`, KG, K2, K3, K4, K5 artifacts: **untouched**.
- New artifacts are additive under `data/change-cause/`; nothing existing was rewritten.
- K2 change ids are preserved verbatim as `change_id`, so any future tooling keyed on `tchange:pair:*` keeps working.

## Runtime/infra changes

- `src/app.ts`: **no changes needed** — the panel controller API (`openForEntity/openForName/setYear/close`) was preserved.
- `vite.config.ts`: one added static-copy entry for `data/change-cause/ui-bundle.json`.
- `package.json`: added `tsx` devDependency (previously implicit via npx) and 6 `build:*` scripts (`build:wo-c1` chains them).
- `tsconfig.app.json`: excludes `tests/changeCause.test.ts` (node-type imports; included in `tsconfig.node.json` instead — same pattern as `tests/layoutRegression.test.ts`).
- `.gitignore` and dotfiles were missing from this working copy (sync artifact loss); `.gitignore` was restored — this was required for lint to ignore `node_modules`.
- `src/ui/knowledgePanel.ts` internal CSS: mobile block restored to the WO-UI1-HF1 no-overlap contract; layoutRegression mirror updated.

## Rollback

Revert `src/ui/knowledgePanel.ts` + `src/styles/main.css` to restore the tabbed panel; delete `data/change-cause/`; the app runs without `ui-bundle.json` (loader degrades to an empty bundle and the panel shows neutral states).
