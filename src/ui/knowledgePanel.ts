/**
 * WO-UI2 — Knowledge Entity Panel: continuous Narrative → Data → Sources.
 *
 * Rewritten from the WO-UI1 tabbed panel into ONE continuous scroll body
 * with a sticky section navigator (no tab swapping, no page navigation).
 *
 * Semantic safety contract (enforced by tests):
 *  - Observed range is a dataset observation, never foundation/dissolution.
 *  - APPEARANCE / OBSERVATION_END are dataset boundaries, never causal
 *    events; they never receive cause wording.
 *  - Overlap is displayed as a measured field, never labeled a cause.
 *  - UNKNOWN causes render explicitly; missing research renders neutral
 *    copy, never invented causes.
 *  - Narrative text is rendered word-for-word from the WO-C1 bundle
 *    records — no client-side causal generation.
 *  - Every Wikipedia/Wikidata entry opens the INTERNAL source viewer
 *    (src/ui/sourceViewer.ts) via a button; the panel never navigates.
 *
 * Reads only pre-built artifacts (ui-index + change-cause bundle) — no
 * runtime scan, no K2–K5 recomputation.
 */

import {
  loadUiBundle,
  getChangeRecord,
  getNarrativeForChange,
} from '../changeCause/service';
import type {
  UiBundle,
  UiChangeRecord,
  NarrativeRecord,
  SourceType,
  VerificationStatus,
} from '../changeCause/types';
import {
  createEmptyEntityTimeIndex,
  loadEntityTimeIndex,
  resolveContextForYear,
  hasApprovedNarrative,
} from '../changeCause/entityTime';
import {
  CAUSAL_STATUS_LABEL,
  CAUSE_TYPE_LABEL,
  DRIVER_STATUS_LABEL,
  DRIVER_TYPE_LABEL,
  MECHANISM_LABEL,
  RESEARCH_STATUS_LABEL,
} from '../changeCause/types';
import {
  formatYear,
  getEntityOverview,
  getTerritoryChanges,
  loadEntityIndex,
  loadKnowledge,
  loadRegistry,
  resolveFeatureToEntity,
  type ChangeItemVM,
  type EntityOverviewVM,
} from '../knowledge/adapters/uiIndexService';
import type { EntityKnowledge } from '../knowledge/types';
import { loadKoreaPilot, pilotSupportsEntity } from '../history/koreaPilot';
import { createRegionHistory } from './regionHistory';
import { openSourceViewer } from './sourceViewer';

export type KnowledgePanelController = EntityPanelController;

export interface EntityPanelController {
  openForEntity(entityId: string): void;
  openForName(name: string | null): void;
  setYear(year: number): void;
  close(): void;
}

const PANEL_VISIBLE_CLASS = 'knowledge-panel--open';

const el = (tag: string, className?: string): HTMLElement => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  return node;
};

function emptyEl(text: string): HTMLElement {
  const p = el('p', 'kp-empty');
  p.textContent = text;
  return p;
}

function fmtKm2(value: number): string {
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}M km²`;
  if (value >= 1_000) return `${(value / 1_000).toFixed(1)}k km²`;
  return `${value.toFixed(1)} km²`;
}

const SOURCE_TYPE_LABEL: Record<SourceType, string> = {
  WIKIDATA: 'Wikidata',
  WIKIPEDIA: 'Wikipedia',
  ENCYCLOPEDIA: 'Encyclopedia',
  ACADEMIC_PAPER: 'Academic paper',
  BOOK: 'Book',
  ARCHIVE: 'Archive',
  OFFICIAL_SOURCE: 'Official source',
  OTHER: 'Other',
};

const VERIFICATION_LABEL: Record<VerificationStatus, string> = {
  VERIFIED: 'Verified',
  PROBABLE: 'Probable',
  DISPUTED: 'Disputed',
  UNVERIFIED: 'Unverified',
};

/** Viewer request for an entity-level knowledge entry. */
export type KnowledgeSourceRequest =
  | { kind: 'wikipedia'; title: string; displayName: string }
  | { kind: 'wikidata'; qid: string; displayName: string };

/** Dataset boundaries are never causal events — fixed boundary copy. */
export function datasetBoundaryLabel(changeType: string): string | null {
  if (changeType === 'APPEARANCE') return 'Dataset boundary (appearance)';
  if (changeType === 'OBSERVATION_END') {
    return 'Dataset boundary (observation end)';
  }
  return null;
}

// ---------------------------------------------------------------------------
// Narrative view (pure — test seam, word-for-word from bundle records)
// ---------------------------------------------------------------------------

export interface NarrativeView {
  /** Word-for-word record headline. */
  headline: string | null;
  /** Word-for-word record summary, or the measured-change fallback. */
  summary: string | null;
  /** Cause badge line, boundary label, or null. */
  causeLine: string | null;
}

/** Null-safe year display: dataset boundaries have only one side. */
function formatYearOrNull(year: number | null | undefined): string {
  return year === null || year === undefined ? '—' : formatYear(year);
}

/**
 * One neutral sentence summarizing the MEASURED change (no causal wording).
 * Built only from Data fields; last-resort fallback when a narrative
 * record cannot be resolved (never a placeholder).
 */
export function measuredChangeSentence(change: ChangeItemVM): string {
  const part = (value: number | null, fallback: string): string =>
    value === null ? fallback : fmtKm2(value);
  return [
    'Measured change: ',
    part(change.addedAreaKm2, 'unknown area added'),
    ', ',
    part(change.lostAreaKm2, 'unknown area lost'),
    ' (net ',
    part(change.netAreaChangeKm2, 'unknown net'),
    ') between ',
    formatYearOrNull(change.fromTime),
    ' and ',
    formatYearOrNull(change.toTime),
    '.',
  ].join('');
}

/**
 * Narrative copy for one change (WO-C1-HF1): every displayable change has a
 * narrative record (bundle or entity chunk) rendered word-for-word. The
 * cause line is derived ONLY from label maps + boundary policy — never
 * invented client-side. There is no placeholder branch: when a narrative
 * record is unavailable (e.g. fetch failure) the measured-change sentence
 * stands in, and DATA carries the research status.
 */
export function buildNarrativeView(
  narrative: NarrativeRecord | null,
  record: UiChangeRecord | null,
  change: ChangeItemVM,
): NarrativeView {
  const boundary = datasetBoundaryLabel(change.changeType);
  let causeLine: string | null = null;
  if (boundary) {
    // Safety override: a dataset boundary never shows a cause, even if a
    // record (incorrectly) carried one.
    causeLine = boundary;
  } else if (record?.cause) {
    causeLine =
      record.cause.causeType === 'UNKNOWN'
        ? 'Cause: Unknown — no reliable direct cause found yet.'
        : `Cause: ${CAUSE_TYPE_LABEL[record.cause.causeType]} · ${
            CAUSAL_STATUS_LABEL[record.cause.causalStatus]
          }`;
  } else if (
    narrative?.research_status === 'SEARCHED_NO_RELIABLE_CAUSE_FOUND' ||
    narrative?.research_status === 'SEARCHED_MULTIPLE_SOURCES'
  ) {
    causeLine = 'Cause: Unknown — no reliable direct cause found yet.';
  }
  return {
    headline: narrative?.headline ?? null,
    summary: narrative?.summary_text ?? measuredChangeSentence(change),
    causeLine,
  };
}

// ---------------------------------------------------------------------------
// Data rows (pure — test seam)
// ---------------------------------------------------------------------------

export interface DataRow {
  label: string;
  value: string;
}

export function observationRows(
  overview: EntityOverviewVM,
  change: ChangeItemVM,
  record: UiChangeRecord | null = null,
): DataRow[] {
  const rows: DataRow[] = [
    { label: 'Entity', value: overview.name },
    {
      label: 'Period',
      value: `${formatYearOrNull(change.fromTime)} → ${formatYearOrNull(change.toTime)}`,
    },
  ];
  const before = record?.areaBeforeKm2 ?? change.areaBeforeKm2;
  const after = record?.areaAfterKm2 ?? change.areaAfterKm2;
  if (before !== null && before !== 0) {
    rows.push({ label: 'Area before', value: fmtKm2(before) });
  }
  if (after !== null && after !== 0) {
    rows.push({ label: 'Area after', value: fmtKm2(after) });
  }
  return rows;
}

export function changeRows(
  record: UiChangeRecord | null,
  change: ChangeItemVM,
): DataRow[] {
  const added = record?.areaAddedKm2 ?? change.addedAreaKm2;
  const lost = record?.areaLostKm2 ?? change.lostAreaKm2;
  const net = record?.netAreaChangeKm2 ?? change.netAreaChangeKm2;
  const pct = record?.netAreaChangePct ?? change.netAreaChangePct;
  const rows: DataRow[] = [{ label: 'Type', value: change.changeTypeLabel }];
  if (added !== null) rows.push({ label: 'Area added', value: fmtKm2(added) });
  if (lost !== null) rows.push({ label: 'Area lost', value: fmtKm2(lost) });
  if (net !== null) rows.push({ label: 'Net change', value: fmtKm2(net) });
  if (pct !== null) {
    rows.push({ label: 'Relative change', value: `${pct.toFixed(2)}%` });
  }
  // Overlap is a measured field, never a cause label.
  rows.push({
    label: 'Centroid shift',
    value:
      record?.centroidShiftKm == null
        ? '—'
        : `${record.centroidShiftKm.toFixed(1)} km`,
  });
  rows.push({
    label: 'Overlap ratio',
    value: record?.overlapRatio == null ? '—' : record.overlapRatio.toFixed(2),
  });
  rows.push({
    label: 'Confidence',
    value: (record?.confidence ?? change.confidence).toFixed(2),
  });
  rows.push({
    label: 'Status',
    value: record?.changeStatus ?? change.sourceStatus,
  });
  return rows;
}

/**
 * Cause rows for the CAUSE group (WO-C1-HF1 §8): an unresearched change
 * still shows Type UNKNOWN / Status UNKNOWN / its research status — never a
 * bare placeholder. Boundary changes return a single boundary row and never
 * surface cause data.
 */
export function causeRows(
  record: UiChangeRecord | null,
  change: ChangeItemVM,
): DataRow[] {
  const boundary = datasetBoundaryLabel(change.changeType);
  if (boundary) return [{ label: 'Type', value: boundary }];
  const cause = record?.cause ?? null;
  if (!cause) {
    return [
      { label: 'Type', value: CAUSE_TYPE_LABEL.UNKNOWN },
      { label: 'Status', value: CAUSAL_STATUS_LABEL.UNKNOWN },
      { label: 'Research status', value: RESEARCH_STATUS_LABEL.NOT_RESEARCHED },
    ];
  }
  return [
    { label: 'Type', value: CAUSE_TYPE_LABEL[cause.causeType] },
    { label: 'Event', value: cause.eventName ?? '—' },
    { label: 'Mechanism', value: MECHANISM_LABEL[cause.mechanism] },
    { label: 'Status', value: CAUSAL_STATUS_LABEL[cause.causalStatus] },
    { label: 'Confidence', value: cause.confidence.toFixed(2) },
    { label: 'Research status', value: RESEARCH_STATUS_LABEL[cause.researchStatus] },
    { label: 'Notes', value: cause.notesShort ?? '—' },
  ];
}

/**
 * Driver rows for the DRIVER group (WO-N1 §10/§13). An unchecked driver
 * still shows its research state; UNKNOWN is a valid completed check.
 */
export function driverRows(record: UiChangeRecord | null): DataRow[] {
  const driver = record?.driver ?? null;
  if (!driver) {
    return [
      { label: 'Type', value: DRIVER_TYPE_LABEL.UNKNOWN },
      { label: 'Status', value: DRIVER_STATUS_LABEL.UNKNOWN },
      { label: 'Note', value: 'Driver checked at research time; no source-supported context found.' },
    ];
  }
  return [
    { label: 'Type', value: DRIVER_TYPE_LABEL[driver.driverType] },
    { label: 'Status', value: DRIVER_STATUS_LABEL[driver.driverStatus] },
    { label: 'Summary', value: driver.driverSummary ?? '—' },
    { label: 'Confidence', value: driver.confidence.toFixed(2) },
  ];
}

/**
 * Change shown by default for a year: the last change whose start is at or
 * before the year, else the first (changes arrive ordered by fromTime).
 */
export function selectChangeForYear(
  changes: ChangeItemVM[],
  year: number | null,
): ChangeItemVM | null {
  if (changes.length === 0) return null;
  if (year === null) return changes[0]!;
  let selected = changes[0]!;
  for (const change of changes) {
    if (change.fromTime <= year) selected = change;
  }
  return selected;
}

/** Viewer request for a Wikidata evidence row, or null if not a QID. */
export function wikidataRequestFromEvidence(
  sourceId: string | null,
  sourceTitle: string,
): { kind: 'wikidata'; qid: string } | null {
  const qid = sourceId ?? (/^Q\d+$/.test(sourceTitle) ? sourceTitle : null);
  return qid ? { kind: 'wikidata', qid } : null;
}

// ---------------------------------------------------------------------------
// Panel
// ---------------------------------------------------------------------------

export function createKnowledgePanel(root: HTMLElement): EntityPanelController {
  try {
    return createKnowledgePanelInner(root);
  } catch (error) {
    // eslint-disable-next-line no-console
    console.error('[history-atlas] panel init error:', error);
    try {
      (
        globalThis as { __PANEL_INIT_ERROR?: string }
      ).__PANEL_INIT_ERROR = String(error);
    } catch {
      // ignore
    }
    throw error;
  }
}

function createKnowledgePanelInner(root: HTMLElement): EntityPanelController {
  const panel = el('div', 'knowledge-panel');
  const closeBtn = el('button', 'kp-close');
  const headerRow = el('div', 'kp-title-row');
  headerRow.append(closeBtn);
  const body = el('div', 'kp-body');
  panel.append(headerRow, body);
  root.append(panel);

  const style = el('style');
  style.textContent = `
.knowledge-panel{position:fixed;top:0;left:0;width:var(--knowledge-panel-width);max-width:var(--knowledge-panel-max-w);height:100vh;background:#fff;box-shadow:2px 0 12px rgba(0,0,0,.25);transform:translateX(-100%);transition:transform .2s ease;z-index:40;display:flex;flex-direction:column}
.knowledge-panel--open{transform:none}
.kp-close{position:absolute;top:.4rem;left:.4rem;border:0;background:transparent;font-size:1.4rem;cursor:pointer;padding:.25rem .5rem;line-height:1}
.kp-title-row{padding-left:2.4rem}
@media (max-width: 768px){.knowledge-panel{top:auto;bottom:0;left:0;right:calc(var(--timebar-width,56px) + 1px);width:auto;max-width:none;height:min(85vh,640px);transform:translateY(100%);box-shadow:0 -2px 12px rgba(0,0,0,.3)}.knowledge-panel--open{transform:none}.kp-close{top:.4rem;right:.4rem;left:auto}}
.kp-body{overflow:auto;padding:1rem;flex:1}
.kp-title{font-size:1.25rem;margin:0 0 .25rem;color:#1b2733;font-weight:700}
.kp-period{color:#555;margin:0 0 .25rem}
.kp-sourcestatus{color:#555;font-size:.8rem;margin:0 0 .6rem}
.kp-select{margin:0 0 .6rem;padding:.3rem;font-size:.85rem;max-width:100%}
.kp-nav{position:sticky;top:0;background:#fff;z-index:2;display:flex;gap:.35rem;padding:.35rem 0;border-bottom:1px solid #ddd;margin-bottom:.6rem}
.kp-nav-btn{border:1px solid #ccc;background:#fff;padding:.25rem .6rem;cursor:pointer;font-size:.8rem;border-radius:.25rem}
.kp-nav-btn:hover{background:#eef4fa;border-color:#2c5d8f;color:#2c5d8f}
.kp-section{margin:0 0 1.1rem}
.kp-section-title{font-size:.78rem;text-transform:uppercase;letter-spacing:.04em;color:#777;margin:.2rem 0 .45rem;font-weight:700}
.kp-narrative-headline{font-size:1.02rem;margin:.2rem 0;color:#1b2733}
.kp-narrative-summary{margin:.25rem 0;font-size:.9rem;color:#222}
.kp-preliminary-label{font-size:.75rem;color:#8a6d00;background:#fff3db;display:inline-block;padding:.1rem .45rem;border-radius:.25rem;margin:.2rem 0}
.kp-cause-line--boundary{background:#f4f4f4;color:#555}
.kp-group-title{font-size:.72rem;color:#555;margin:.4rem 0 .2rem;font-weight:700;text-transform:uppercase;letter-spacing:.03em}
.kp-row{display:flex;gap:.5rem;font-size:.85rem;padding:.15rem 0;border-bottom:1px solid #f4f4f4}
.kp-row-label{color:#777;flex:0 0 45%}
.kp-row-value{color:#222;margin:0}
.kp-value{margin:.1rem 0;font-size:.9rem;color:#222}
.kp-group--note{margin:.5rem 0;padding:.4rem .55rem;background:#f7f7f7;border-left:3px solid #c8d4e0;border-radius:.25rem}
.kp-data-note{font-size:.78rem;line-height:1.45;color:#555}
.kp-evidence-row{font-size:.85rem;padding:.35rem 0;border-bottom:1px solid #f0f0f0}
.kp-evidence-status{color:#777;font-size:.75rem;margin-left:.4rem}
.kp-source-btn{background:none;border:0;color:#2c5d8f;cursor:pointer;padding:0;font-size:.85rem;text-align:left;text-decoration:underline}
.kp-details{margin:.5rem 0;font-size:.75rem;color:#777}
.kp-details summary{cursor:pointer}
.kp-empty{color:#777;font-size:.85rem;font-style:italic}
.kp-pilot-scope{font-size:.76rem;color:#555;margin:.15rem 0 .5rem;line-height:1.45}
.kp-pilot-windows{display:flex;gap:.35rem;margin:.3rem 0 .55rem;flex-wrap:wrap}
.kp-pilot-window-btn{border:1px solid #ccc;background:#fff;padding:.25rem .65rem;border-radius:.25rem;font-size:.8rem;cursor:pointer}
.kp-pilot-window-btn[aria-pressed="true"]{background:#2c5d8f;border-color:#2c5d8f;color:#fff}
.kp-pilot-year{font-size:.72rem;font-weight:700;color:#555;text-transform:uppercase;letter-spacing:.03em;margin:.55rem 0 .2rem}
.kp-pilot-row{border-bottom:1px solid #f0f0f0;padding:.3rem 0}
.kp-pilot-row-head{display:flex;gap:.4rem;align-items:baseline;flex-wrap:wrap}
.kp-pilot-role{font-size:.7rem;padding:.05rem .35rem;border-radius:.25rem;background:#eef4fa;color:#2c5d8f;white-space:nowrap}
.kp-pilot-role--state{background:#f3efe2;color:#7a5c00}
.kp-pilot-label{font-size:.9rem;color:#1b2733;font-weight:600}
.kp-pilot-label-en{font-size:.8rem;color:#666}
.kp-pilot-period{font-size:.78rem;color:#555;margin:.15rem 0}
.kp-pilot-sources{display:flex;flex-wrap:wrap;gap:.35rem .6rem;margin:.15rem 0 .1rem}
.kp-pilot-list{list-style:none;margin:0;padding:0}
.kp-status{color:#555;font-size:.9rem}
`;
  document.head.append(style);

  const regionHistory = createRegionHistory((request) => {
    openSourceViewer(panel, request);
  });

  let currentEntityId: string | null = null;
  let pendingEntityId: string | null = null;
  let currentYear: number | null = null;
  let seq = 0;

  let currentChanges: ChangeItemVM[] = [];
  let selectedChangeId: string | null = null;
  let currentOverview: EntityOverviewVM | null = null;
  let currentKnowledgeEntry: EntityKnowledge | null = null;
  let currentBundle: UiBundle | null = null;
  let currentNarrative: NarrativeRecord | null = null;

  /** Last resolved narrative for the selected change (render cache). */
  function selectedNarrative(): NarrativeRecord | null {
    return currentNarrative;
  }

  // Live element refs (rebuilt per entity render).
  let narrativeSection: HTMLElement | null = null;
  let dataSection: HTMLElement | null = null;
  let sourcesSection: HTMLElement | null = null;
  let changeSelect: HTMLSelectElement | null = null;

  function selectedRecord(): UiChangeRecord | null {
    if (!currentBundle || !selectedChangeId) return null;
    return getChangeRecord(currentBundle, selectedChangeId);
  }

  function selectedChange(): ChangeItemVM | null {
    return currentChanges.find((c) => c.id === selectedChangeId) ?? null;
  }

  function appendRows(parent: HTMLElement, rows: DataRow[]): void {
    for (const row of rows) {
      const rowEl = el('div', 'kp-row');
      const label = el('span', 'kp-row-label');
      label.textContent = row.label;
      const value = el('span', 'kp-row-value');
      value.textContent = row.value;
      rowEl.append(label, value);
      parent.append(rowEl);
    }
  }

  function sourceViewerRequestForEntry(
    entry: EntityKnowledge,
  ): KnowledgeSourceRequest | null {
    if (entry.wikipedia) {
      return {
        kind: 'wikipedia',
        title: entry.wikipedia.title,
        displayName: entry.label,
      };
    }
    if (entry.wikidataId) {
      return {
        kind: 'wikidata',
        qid: entry.wikidataId,
        displayName: entry.label,
      };
    }
    return null;
  }
  async function renderNarrativeSection(): Promise<void> {
    if (!narrativeSection) return;
    const seqHere = seq;
    const content = el('div');

    // WO-N4: the primary narrative context is Entity + Year, never a selected
    // K2 change. Resolve the entity-time context covering the current year.
    const entityIndex = currentEntityId
      ? await loadEntityTimeIndex(currentEntityId)
      : createEmptyEntityTimeIndex(currentEntityId ?? '');
    if (seqHere !== seq) return;
    const context = resolveContextForYear(entityIndex, currentYear);

    if (context && hasApprovedNarrative(context)) {
      // Approved Entity+Year account — the default narrative.
      const headline = el('h3', 'kp-narrative-headline');
      headline.textContent = context.headline ?? `${entityIndex?.entity_name ?? 'Entity'} — historical account`;
      content.append(headline);
      const summary = el('p', 'kp-narrative-summary');
      summary.textContent = context.narrative_text ?? '';
      content.append(summary);
      narrativeSection.replaceChildren(sectionTitle('Narrative'), content);
      return;
    }

    if (context && context.narrative_text) {
      // Preliminary (unverified) context — explicitly labelled, never
      // presented as completed history (WO-N4 §7.4).
      const label = el('p', 'kp-preliminary-label');
      label.textContent =
        'Preliminary historical context — awaiting verification.';
      const summary = el('p', 'kp-narrative-summary');
      summary.textContent = context.narrative_text;
      content.append(label, summary);
      narrativeSection.replaceChildren(sectionTitle('Narrative'), content);
      return;
    }

    if (currentYear !== null && entityIndex.contexts.length > 0) {
      // Year outside every recorded interval: honest out-of-span state —
      // never a nearest-period substitution (WO-N5 §2.1).
      const span = el('p', 'kp-preliminary-label');
      span.textContent = `No historical account covers ${currentYear} for this entity.`;
      content.append(span);
      narrativeSection.replaceChildren(sectionTitle('Narrative'), content);
      return;
    }

    // Focused change detail (optional) — deterministic change-level narrative.
    const change = selectedChange();
    if (!change) {
      content.append(
        emptyEl(
          'Historical research for this entity and period is in progress. Structured data is available under Data.',
        ),
      );
      narrativeSection.replaceChildren(sectionTitle('Narrative'), content);
      return;
    }
    const preliminary = el('p', 'kp-preliminary-label');
    preliminary.textContent =
      'Preliminary measured account — full historical research pending.';
    content.append(preliminary);
    const record = selectedRecord();
    const narrative =
      currentEntityId && currentBundle
        ? await getNarrativeForChange(currentBundle, currentEntityId, change.id)
        : null;
    if (seqHere !== seq) return;
    currentNarrative = narrative;
    const view = buildNarrativeView(narrative, record, change);
    renderDataSection();
    if (view.headline !== null) {
      const headline = el('h3', 'kp-narrative-headline');
      headline.textContent = view.headline;
      content.append(headline);
    }
    if (view.summary !== null) {
      const summary = el('p', 'kp-narrative-summary');
      summary.textContent = view.summary;
      content.append(summary);
    }
    if (view.causeLine !== null) {
      const cause = el('p', 'kp-cause-line');
      const isBoundary = datasetBoundaryLabel(change.changeType) !== null;
      if (isBoundary) cause.classList.add('kp-cause-line--boundary');
      cause.textContent = view.causeLine;
      content.append(cause);
    }
    narrativeSection.replaceChildren(sectionTitle('Narrative'), content);
  }

  function sectionTitle(text: string): HTMLElement {
    const title = el('h2', 'kp-section-title');
    title.textContent = text;
    return title;
  }

  function renderDataSection(): void {
    if (!dataSection) return;
    const change = selectedChange();
    const content = el('div');
    if (change) {
      const record = selectedRecord();

      const obsGroup = el('div', 'kp-group');
      obsGroup.append(sectionTitle('Observation'));
      if (currentOverview) {
        appendRows(obsGroup, observationRows(currentOverview, change, record));
      }
      content.append(obsGroup);

      const changeGroup = el('div', 'kp-group');
      changeGroup.append(sectionTitle('Change'));
      appendRows(changeGroup, changeRows(record, change));
      content.append(changeGroup);

      const causeGroup = el('div', 'kp-group');
      causeGroup.append(sectionTitle('Cause'));
      appendRows(causeGroup, causeRows(record, change));
      content.append(causeGroup);

      // WO-N1 §13: DRIVER is a structured DATA group (cause-anchored).
      const driverGroup = el('div', 'kp-group');
      driverGroup.append(sectionTitle('Driver'));
      appendRows(driverGroup, driverRows(record));
      content.append(driverGroup);

      // WO-N2 §3/§14: dataset/method commentary lives in a secondary
      // DATA NOTE, visually distinct from the structured groups.
      const narrative = selectedNarrative();
      if (narrative && narrative.data_note.length > 0) {
        const noteGroup = el('div', 'kp-group kp-group--note');
        noteGroup.append(sectionTitle('Data note'));
        const noteText = el('p', 'kp-value kp-data-note');
        noteText.textContent = narrative.data_note;
        noteGroup.append(noteText);
        content.append(noteGroup);
      }

      // Internal ids are technical — collapsed by default.
      const details = el('details', 'kp-details');
      const summary = document.createElement('summary');
      summary.textContent = 'Technical details';
      const idList = el('ul');
      for (const id of [change.id, currentEntityId]) {
        if (id === null) continue;
        const li = el('li');
        li.textContent = id;
        idList.append(li);
      }
      const recordSources = record?.sources ?? [];
      for (const source of recordSources) {
        const li = el('li');
        li.textContent = source.evidenceId;
        idList.append(li);
      }
      details.append(summary, idList);
      content.append(details);
    } else {
      content.append(emptyEl('No territorial changes indexed for this entity.'));
    }
    dataSection.replaceChildren(sectionTitle('Data'), content);
  }

  function renderSourcesSection(): void {
    if (!sourcesSection) return;
    const content = el('div');
    let entryRequest: KnowledgeSourceRequest | null = null;
    if (currentKnowledgeEntry) {
      entryRequest = sourceViewerRequestForEntry(currentKnowledgeEntry);
    }

    if (entryRequest) {
      const entryRow = el('div', 'kp-evidence-row');
      const btn = el('button', 'kp-source-btn');
      btn.setAttribute('type', 'button');
      btn.textContent =
        entryRequest.kind === 'wikipedia'
          ? `Wikipedia — ${entryRequest.title}`
          : `Wikidata — ${entryRequest.qid}`;
      btn.addEventListener('click', () => {
        openSourceViewer(panel, entryRequest!);
      });
      entryRow.append(btn);
      content.append(entryRow);
    }

    const record = selectedRecord();
    let evidenceCount = 0;
    for (const source of record?.sources ?? []) {
      evidenceCount += 1;
      const row = el('div', 'kp-evidence-row');
      const name = el('span', 'kp-source-name');
      name.textContent = `${SOURCE_TYPE_LABEL[source.sourceType]} — ${source.sourceTitle}`;
      if (
        source.sourceType === 'WIKIPEDIA' ||
        (source.sourceType === 'WIKIDATA' &&
          wikidataRequestFromEvidence(source.sourceId, source.sourceTitle))
      ) {
        const btn = el('button', 'kp-source-btn');
        btn.setAttribute('type', 'button');
        btn.textContent = name.textContent;
        btn.addEventListener('click', () => {
          if (source.sourceType === 'WIKIPEDIA') {
            openSourceViewer(panel, {
              kind: 'wikipedia',
              title: source.sourceTitle,
            });
          } else {
            const request = wikidataRequestFromEvidence(
              source.sourceId,
              source.sourceTitle,
            );
            if (request) openSourceViewer(panel, request);
          }
        });
        row.append(btn);
      } else {
        row.append(name);
      }
      const status = el('span', 'kp-evidence-status');
      status.textContent = VERIFICATION_LABEL[source.verificationStatus];
      row.append(status);
      content.append(row);
    }

    if (!entryRequest && evidenceCount === 0) {
      content.append(emptyEl('No linked sources yet for this entity or change.'));
    }
    sourcesSection.replaceChildren(sectionTitle('Sources'), content);
  }

  function renderChangeSections(): void {
    void renderNarrativeSection();
    renderDataSection();
    renderSourcesSection();
  }

  function buildChangeSelector(changes: ChangeItemVM[]): HTMLSelectElement {
    const select = document.createElement('select');
    select.className = 'kp-select';
    select.setAttribute('aria-label', 'Territorial change');
    for (const change of changes) {
      const option = document.createElement('option');
      option.value = change.id;
      option.textContent = `${formatYearOrNull(change.fromTime)} → ${formatYearOrNull(
        change.toTime,
      )} · ${change.changeTypeLabel}`;
      select.append(option);
    }
    select.value = selectedChangeId ?? '';
    select.addEventListener('change', () => {
      selectedChangeId = select.value;
      // Bump the stale guard: an in-flight narrative render for an older
      // selection must not overwrite this focused view (WO-N5 §10.1).
      seq += 1;
      void renderChangeSections();
    });
    return select;
  }

  /**
   * Section navigator. The regional-history section exists only for a region
   * the pilot covers (today: the 1500 Joseon polygon), so other regions keep
   * the pre-pilot three-section panel.
   */
  function buildNavigator(hasRegional: boolean): {
    nav: HTMLElement;
    sections: Record<'narrative' | 'regional' | 'data' | 'sources', HTMLElement>;
  } {
    const sections = {
      narrative: el('section', 'kp-section'),
      regional: regionHistory.element,
      data: el('section', 'kp-section'),
      sources: el('section', 'kp-section'),
    };
    sections.narrative.dataset.section = 'narrative';
    sections.data.dataset.section = 'data';
    sections.sources.dataset.section = 'sources';

    const nav = el('nav', 'kp-nav');
    nav.setAttribute('aria-label', 'Panel sections');
    const entries: Array<['narrative' | 'regional' | 'data' | 'sources', string]> = [
      ['narrative', 'Narrative'],
    ];
    if (hasRegional) entries.push(['regional', 'Regional history']);
    entries.push(['data', 'Data'], ['sources', 'Sources']);
    for (const [id, label] of entries) {
      const btn = el('button', 'kp-nav-btn');
      btn.setAttribute('type', 'button');
      btn.textContent = label;
      btn.addEventListener('click', () => {
        sections[id].scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
      nav.append(btn);
    }
    return { nav, sections };
  }

  function renderLoading(): void {
    body.replaceChildren();
    const status = el('p', 'kp-status');
    status.textContent = 'Loading entity…';
    body.append(status);
  }

  function renderUnmatched(): void {
    body.replaceChildren();
    const status = el('p', 'kp-status');
    status.textContent = 'Historical area — Knowledge details unavailable.';
    body.append(status);
  }

  function renderError(): void {
    body.replaceChildren();
    const status = el('p', 'kp-status');
    status.textContent = 'Historical information is temporarily unavailable.';
    body.append(status);
  }

  async function renderEntity(entityId: string): Promise<void> {
    renderLoading();
    const seqHere = seq;
    try {
      const [registry, knowledge, index, bundle, pilot] = await Promise.all([
        loadRegistry(),
        loadKnowledge(),
        loadEntityIndex(),
        loadUiBundle(),
        // The pilot payload is optional: `null` means this region has none.
        loadKoreaPilot().catch(() => null),
      ]);
      // A year change during the load must not discard the entity render
      // (WO-N5 §10.1 deep links). Abort only when a DIFFERENT entity was
      // requested meanwhile.
      if (seqHere !== seq && pendingEntityId !== entityId) return;
      const overview = getEntityOverview(registry, knowledge, entityId);
      if (!overview) {
        console.warn('[history-atlas] overview null for', entityId, 'registry len', registry.entities.length);
        renderUnmatched();
        return;
      }
      const changes = getTerritoryChanges(index, entityId);
      const entry = knowledge.knowledge[entityId] ?? null;

      currentEntityId = entityId;
      currentKnowledgeEntry = entry;
      currentOverview = overview;
      currentBundle = bundle;
      currentChanges = changes;
      selectedChangeId = selectChangeForYear(changes, currentYear)?.id ?? null;

      body.replaceChildren();
      const title = el('h2', 'kp-title');
      title.textContent = overview.name;
      // Dataset observation range — never a foundation/dissolution claim.
      const observed = el('p', 'kp-period');
      observed.textContent = `Observed in atlas: ${formatYear(
        overview.observedFrom,
      )} – ${formatYear(overview.observedTo)}`;
      const statusLine = el('p', 'kp-sourcestatus');
      statusLine.textContent =
        overview.sourceStatus === 'PROBABLE'
          ? 'Source status: Probable (auto-match)'
          : `Source status: ${overview.sourceStatus}`;
      body.append(title, observed, statusLine);

      if (changes.length > 0) {
        changeSelect = buildChangeSelector(changes);
        body.append(changeSelect);
      } else {
        changeSelect = null;
      }

      const hasRegional = pilotSupportsEntity(pilot, entityId);
      regionHistory.setEntity(entityId, hasRegional ? pilot : null);
      const { nav, sections } = buildNavigator(hasRegional);
      body.append(nav, sections.narrative);
      if (hasRegional) body.append(sections.regional);
      body.append(sections.data, sections.sources);
      narrativeSection = sections.narrative;
      dataSection = sections.data;
      sourcesSection = sections.sources;
      renderChangeSections();
    } catch {
      if (seqHere !== seq) return;
      renderError();
    }
  }
  function openForEntity(entityId: string): void {
    console.info('[history-atlas] openForEntity:', entityId, 'current:', currentEntityId);
    panel.classList.add(PANEL_VISIBLE_CLASS);
    if (entityId === currentEntityId) return;
    seq += 1;
    pendingEntityId = entityId;
    void renderEntity(entityId);
  }
  function openForName(name: string | null): void {
    if (name === null) {
      seq += 1;
      currentEntityId = null;
      renderUnmatched();
      return;
    }
    const seqHere = ++seq;
    panel.classList.add(PANEL_VISIBLE_CLASS);
    void loadRegistry()
      .then((registry) => {
        if (seqHere !== seq) return;
        const entity = resolveFeatureToEntity(registry, name);
        if (!entity) {
          currentEntityId = null;
          renderUnmatched();
        } else {
          openForEntity(entity.entityId);
        }
      })
      .catch(() => {
        if (seqHere !== seq) return;
        renderError();
      });
  }

  function setYear(year: number): void {
    currentYear = year;
    // WO-N4: the Entity+Year narrative may change with the year even when
    // the selected change does not; re-render with a fresh stale guard.
    seq += 1;
    void renderNarrativeSection();
    if (currentChanges.length === 0) return;
    const best = selectChangeForYear(currentChanges, year);
    if (best && best.id !== selectedChangeId) {
      selectedChangeId = best.id;
      if (changeSelect) changeSelect.value = best.id;
      renderDataSection();
      renderSourcesSection();
    }
  }

  function close(): void {
    currentEntityId = null;
    seq += 1;
    panel.classList.remove(PANEL_VISIBLE_CLASS);
  }

  closeBtn.addEventListener('click', close);

  console.info('[history-atlas] panel-created');
  return { openForEntity, openForName, setYear, close };
}
