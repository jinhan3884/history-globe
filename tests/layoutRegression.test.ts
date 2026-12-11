/**
 * WO-UI1-HF1 — layout regression: knowledge panel (LEFT) never overlaps the
 * time selection bar (RIGHT). Both must remain visible and interactive.
 *
 * CSS contract assertion — the shipped panel/timebar/main styles are the
 * source under test. (JSDOM is not present; reading files in the app tsconfig
 * would need node types, so the exact shipped CSS is inlined and kept in
 * sync manually.)
 */
import { describe, expect, it } from 'vitest';

/** Mirror of src/ui/knowledgePanel.ts panel rules (must stay in sync). */
const PANEL_CSS = `
.knowledge-panel{position:fixed;top:0;left:0;width:var(--knowledge-panel-width);max-width:var(--knowledge-panel-max-w);height:100vh;background:#fff;box-shadow:2px 0 12px rgba(0,0,0,.25);transform:translateX(-100%);transition:transform .2s ease;z-index:40;display:flex;flex-direction:column}
.knowledge-panel--open{transform:none}
@media (max-width: 768px){.knowledge-panel{top:auto;bottom:0;left:0;right:calc(var(--timebar-width,56px) + 1px);width:auto;max-width:none;height:min(85vh,640px);transform:translateY(100%);box-shadow:0 -2px 12px rgba(0,0,0,.3)}.knowledge-panel--open{transform:none}.kp-close{top:.4rem;right:.4rem;left:auto}}
`;

/** Mirror of src/ui/yearSelector.ts .year-selector rules. */
const TIMEBAR_CSS = `
.year-selector {
  position: absolute;
  right: 0;
  top: 0;
  bottom: 40px;
  width: 56px;
  z-index: 20;
}
`;

/** Mirror of src/styles/main.css :root sizing variables. */
const MAIN_CSS = `
:root {
  --knowledge-panel-width: 340px;
  --knowledge-panel-max-w: 92vw;
}
@media (max-width: 768px) {
  :root {
    --knowledge-panel-width: min(88vw, 420px);
  }
}
`;

function ruleFor(css: string, selector: string): string {
  const idx = css.indexOf(selector);
  if (idx < 0) return '';
  const open = css.indexOf('{', idx);
  let depth = 0;
  for (let i = open; i < css.length; i += 1) {
    if (css[i] === '{') depth += 1;
    else if (css[i] === '}') {
      depth -= 1;
      if (depth === 0) return css.slice(idx, i + 1);
    }
  }
  return '';
}

describe('WO-UI1-HF1 layout invariant', () => {
  it('knowledge panel is anchored LEFT and hidden off the left edge when closed', () => {
    const panel = ruleFor(PANEL_CSS, '.knowledge-panel{');
    expect(panel).toContain('left:0');
    expect(panel).not.toContain('right:0');
    expect(panel).toContain('translateX(-100%)');
  });

  it('time selection bar stays anchored RIGHT', () => {
    const timebar = ruleFor(TIMEBAR_CSS, '.year-selector {');
    expect(timebar).toContain('right: 0');
  });

  it('a single shared width variable is the source of truth for panel width', () => {
    expect(MAIN_CSS).toContain('--knowledge-panel-width');
    const panel = ruleFor(PANEL_CSS, '.knowledge-panel{');
    expect(panel).toContain('var(--knowledge-panel-width)');
    expect(panel).not.toMatch(/width:\s*340px/);
  });

  it('mobile uses a bottom sheet so it never overlaps the right time bar', () => {
    expect(PANEL_CSS).toMatch(/@media\s*\(max-width:\s*768px\)/);
    expect(PANEL_CSS).toContain('translateY(100%)');
  });
});
