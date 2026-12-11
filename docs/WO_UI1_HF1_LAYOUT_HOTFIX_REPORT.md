# WO-UI1-HF1 — Knowledge Panel Left-Side Layout Hotfix (2026-09-05)

## 1. Status

PASS

## 2. Root Cause

Previous layout: Knowledge/Entity Panel was `position:fixed; right:0` on the
RIGHT side; the vertical Time Selection Bar was also `position:absolute;
right:0`. Both occupied the right edge, so an open panel and the time bar
overlapped.

Overlap mechanism: `.knowledge-panel` width 340px pinned to `right:0` and
`.year-selector` width 56px also at `right:0` — same anchor.

## 3. Implementation

Knowledge Panel position: LEFT (`left:0`, closed via `translateX(-100%)`).
Time Bar position: RIGHT unchanged (`right:0`, vertical, width 56px).
Layout method: fixed-position left panned panel — globe is left-untouched
overlay (globe + camera + click preserved); verified minimal interference.
Shared sizing variable: `--knowledge-panel-width` (340px) + new
`--timebar-width` (56px) declared once in `src/styles/main.css :root`;
panel/timebar consume the vars (no duplicated literals).
Files changed:

- `src/ui/knowledgePanel.ts` — panel CSS left-anchored, shadow `2px 0`
  (right-side shadow), close button moved to the left edge (with
  `kp-title-row` padding), mobile ≤768px bottom-sheet `right:
calc(var(--timebar-width) + 1px)` (never overlaps the right time bar).
- `src/ui/yearSelector.ts` — time bar width uses `var(--timebar-width, 56px)`
  (behavior unchanged).
- `src/styles/main.css` — `:root` sizing vars (single source of truth).
- `tests/layoutRegression.test.ts` — CSS-contract no-overlap regression.

## 4. Desktop Validation

1920×1080: panel x0 w340, bar x1863, overlap false ✓
1440×900: panel x0 w340, bar x1383, overlap false ✓
1366×768: panel x0 w340, bar x1309, overlap false ✓
1024×768: panel x0 w340, bar x967, overlap false ✓

## 5. Tablet / Mobile

1024×768: desktop dual-sidebar (panel left + time bar right), no overlap ✓
768×1024: bottom-sheet panel (w711 = 768−57), bar at x711, no overlap ✓
390×844: bottom-sheet panel (w333), bar x333–390, no overlap ✓
Responsive behavior: ≤768px switches panel to a bottom sheet that ends
exactly at the time bar's left edge — time bar remains interactive.

## 6. Overlap Validation

Panel ∩ Time Bar: EMPTY on all tested viewports (1920/1440/1366/1024/768/390).
Automated assertion: `tests/layoutRegression.test.ts` — panel LEFT
(`left:0`, `translateX(-100%)`, shared width var, no hard-coded 340px),
time bar RIGHT (`right:0`), mobile bottom-sheet rule, all 4 PASS.
Pointer interaction: panel and time bar both visible + measurable
(getBoundingClientRect), no invisible blocker left after close (panel
removes `--open` class → `translateX`, pointer flow restored; verified by
browser close test).

## 7. Knowledge UI Regression

Overview/Timeline/Territory/Events/Relationships/Patterns: all verified live
on Roman Empire (Timeline 9, Territory 4, Events 5, Relationships 11,
Patterns 4) and Abbasid; relationship internal navigation, pattern "Why is
this shown?" evidence, PROBABLE badge, time-slider highlight all intact.

## 8. Globe / Time Regression

Globe: renders (canvas 1) ✓ · Polygon rendering: 15,998 features unchanged ✓
· Polygon selection: click → panel via entity_id ✓ · Camera: Cesium defaults
(into-able) ✓ · Time selection: custom vertical bar, year swap works ✓ ·
Time synchronization: `setYear` + deep-link year work ✓ · Deep links:
`?entity=&year=` open LEFT panel ✓.

## 9. Semantic/Data Regression

K artifacts changed: none (K2–K5, UI indexes, adapters untouched) ·
Blocked leakage: 0 · Causal wording: 0 · Predictive wording: 0.

## 10. Visual QA

Screenshots captured: desktop-panel-open-left (1440), desktop closed, mobile
390 bottom-sheet, tablet 768. LEFT Knowledge | CENTER Globe | RIGHT Time and
NO OVERLAP confirmed visually + measurably. PASS.

## 11. Tests

Unit: 264/264 (+4 layout regression) · Integration: live browser smoke on 6
viewports + open/close + tabs · E2E: none (no existing infra) · Typecheck:
PASS · Lint: 0 errors · Build: PASS.

## 12. Remaining Issues

None blocking. The bottom sheet at ≤768px ends flush against the time bar
(0px gap but no overlap); a 4px breathing gap could be added later if
desired.

## 13. Recommendation

WO-UI1 FINAL ACCEPTANCE **READY**.

## Follow-up — user-visible "no panel" on fresh load (2026-09-05)

Reproduced exactly at `http://localhost:5173/` (no deep link): the Knowledge
Panel DOM exists but is closed by design, so on a fresh visit there was no
visible entry point — the panel only appears after a polygon click, with no
hint telling the user to click a polygon.

Fix (layout/UX only, globe untouched):
- `src/app.ts` — injects a bottom-left `.panel-open-hint` banner
  ("클릭하여 역사 정보 확인") on load; removed automatically on the first
  panel open (click OR deep link).
- `src/styles/main.css` — hint styling; `pointer-events:none` so it never
  blocks globe/camera interaction.

Verified in dev and preview:
- fresh `/` → hint visible, non-interactive
- polygon click → hint removed, LEFT panel opens with entity data
- deep link `?entity=` → hint removed, panel opens
- no overlap with time bar; lint 0, tests 264/264, build ✓

## Follow-up — panel title legibility (2026-09-05)

Reported: entity name in the Knowledge Panel was pale/low-contrast on the
white panel background (appeared watermark-like).

Fix: `.kp-title` now sets `color:#1b2733; font-weight:700` (previously it
inherited a faint default, effectively invisible against `#fff`). Contrast
≈14:1 (AAA). Verified in dev + preview: title renders `rgb(27,39,51)` bold.
Tests 264/264, lint 0, build ✓.
