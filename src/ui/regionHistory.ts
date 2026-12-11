/**
 * WO Korea-1500 — regional history section of the knowledge panel.
 *
 * Renders the pilot payload for one region: the two query windows, the
 * evidence-linked narrative for the selected window, and the timeline rows
 * (occurrence / in force) with a source button per row. Every row and every
 * narrative sentence links to the original document through the internal
 * source viewer — the panel itself contains no anchors.
 *
 * The module is a pure view: it receives the payload, it never fetches
 * research data, and it hides itself when the region has no payload.
 */

import type { EventRecord, KoreaPilotPayload, NarrativeDoc, SourceEntry } from '../history/ledger';
import type { QueryWindow, WindowMatch } from '../history/window';
import {
  dateQualifier,
  groupRowsByYear,
  pilotNarrative,
  pilotRows,
  pilotSource,
  pilotWindows,
  roleLabel,
} from '../history/koreaPilot';
import type { SourceOpenRequest } from './sourceViewer';

export interface RegionHistoryView {
  element: HTMLElement;
  /** Point the view at the clicked entity (null payload = no pilot here). */
  setEntity(entityId: string, payload: KoreaPilotPayload | null): void;
}

function el(tag: string, className?: string): HTMLElement {
  const node = document.createElement(tag);
  if (className) node.className = className;
  return node;
}

function sectionTitle(text: string): HTMLElement {
  const title = el('h2', 'kp-section-title');
  title.textContent = text;
  return title;
}

function windowLabel(window: QueryWindow, payload: KoreaPilotPayload): string {
  const declared = payload.region.windows.find(
    (entry) => entry.from === window.from && entry.toExclusive === window.toExclusive,
  );
  return declared?.label ?? String(window.from);
}

/**
 * The viewer request for one ledger source: Wikipedia/Wikidata go to their
 * dedicated viewers, everything else opens as an external source with the
 * pinned-snapshot note.
 */
export function sourceRequestFor(source: SourceEntry): SourceOpenRequest {
  const wikipedia = /^https?:\/\/en\.wikipedia\.org\/wiki\/(.+)$/.exec(source.url);
  if (wikipedia?.[1] !== undefined) {
    return {
      kind: 'wikipedia',
      title: decodeURIComponent(wikipedia[1].replace(/_/g, ' ')),
    };
  }
  const wikidata = /^https?:\/\/www\.wikidata\.org\/wiki\/(Q\d+)$/.exec(source.url);
  if (wikidata?.[1] !== undefined) return { kind: 'wikidata', qid: wikidata[1] };
  return {
    kind: 'external',
    url: source.url,
    title: source.docTitle === '' ? source.sourceId : source.docTitle,
    publisher: source.publisher,
    note:
      source.pinnedPath === null
        ? `Cited by the pilot from ${source.url}; no local snapshot is pinned for this URL.`
        : `Pinned snapshot ${source.pinnedPath}${source.revisionId === null ? '' : `, revision ${source.revisionId}`}; the quoted excerpt was checked against it.`,
  };
}

export function createRegionHistory(
  openSource: (request: SourceOpenRequest) => void,
): RegionHistoryView {
  const element = el('section', 'kp-section');
  element.dataset.section = 'regional';
  element.hidden = true;

  let payload: KoreaPilotPayload | null = null;
  let windowIndex = 0;

  function sourceButtons(sourceIds: string[]): HTMLElement {
    const row = el('div', 'kp-pilot-sources');
    const seen = new Set<string>();
    for (const sourceId of sourceIds) {
      if (seen.has(sourceId) || payload === null) continue;
      seen.add(sourceId);
      const source = pilotSource(payload, sourceId);
      const button = el('button', 'kp-source-btn');
      button.setAttribute('type', 'button');
      const title =
        source === null
          ? sourceId
          : source.docTitle === ''
            ? source.url
            : source.docTitle;
      button.textContent = title;
      if (source !== null) {
        const request = sourceRequestFor(source);
        button.addEventListener('click', () => {
          openSource(request);
        });
      }
      row.append(button);
    }
    return row;
  }

  function scopeLine(current: KoreaPilotPayload): HTMLElement {
    const scope = el('p', 'kp-pilot-scope');
    const region = current.region;
    const bounds = region.bounds;
    scope.textContent = [
      `Polity: ${region.polityLabel}${region.wikidataId === null ? '' : ` (${region.wikidataId})`}`,
      `map slice ${region.sourceBoundaryYear}`,
      `polygon "${region.clickedFeatureName}"`,
      `geometry ${region.geometrySha256.slice(0, 12)}…`,
      bounds === null
        ? 'bbox —'
        : `bbox ${bounds.minLon.toFixed(2)},${bounds.minLat.toFixed(2)} – ${bounds.maxLon.toFixed(2)},${bounds.maxLat.toFixed(2)}`,
    ].join(' · ');
    return scope;
  }

  function windowToggle(current: KoreaPilotPayload): HTMLElement {
    const windows = pilotWindows(current);
    const toggle = el('div', 'kp-pilot-windows');
    toggle.setAttribute('role', 'group');
    toggle.setAttribute('aria-label', 'Regional history window');
    windows.forEach((window, index) => {
      const button = el('button', 'kp-pilot-window-btn');
      button.setAttribute('type', 'button');
      button.setAttribute('aria-pressed', String(index === windowIndex));
      button.textContent = windowLabel(window, current);
      button.addEventListener('click', () => {
        windowIndex = index;
        render();
      });
      toggle.append(button);
    });
    return toggle;
  }

  function narrativeBlock(narrative: NarrativeDoc): HTMLElement {
    const block = el('div');
    const headline = el('h3', 'kp-narrative-headline');
    headline.textContent = narrative.headline;
    block.append(headline);
    for (const sentence of narrative.sentences) {
      const paragraph = el('p', 'kp-narrative-summary');
      paragraph.textContent = sentence.text;
      block.append(paragraph, sourceButtons(sentence.evidenceIds));
    }
    const note = el('p', 'kp-data-note');
    note.textContent = narrative.dataNote;
    block.append(note);
    const coverage = el('p', 'kp-data-note');
    coverage.textContent = narrative.coverageNote;
    block.append(coverage);
    return block;
  }

  function rowElement(match: WindowMatch<EventRecord>): HTMLElement {
    const row = el('li', 'kp-pilot-row');
    const head = el('div', 'kp-pilot-row-head');
    const role = el(
      'span',
      match.role === 'OCCURRENCE' ? 'kp-pilot-role' : 'kp-pilot-role kp-pilot-role--state',
    );
    role.textContent = roleLabel(match);
    const label = el('span', 'kp-pilot-label');
    label.textContent = match.record.label;
    head.append(role, label);
    if (match.record.labelEn !== null) {
      const labelEn = el('span', 'kp-pilot-label-en');
      labelEn.textContent = ` — ${match.record.labelEn}`;
      head.append(labelEn);
    }
    row.append(head);

    const period = el('p', 'kp-pilot-period');
    const parts = [match.record.sourcePeriodText];
    const qualifier = dateQualifier(match);
    if (qualifier !== null) parts.push(`(${qualifier})`);
    parts.push(`· ${match.reason}`);
    period.textContent = parts.join(' ');
    row.append(period);
    if (match.record.placeName !== null) {
      const place = el('p', 'kp-pilot-period');
      place.textContent = `Place: ${match.record.placeName} (${match.record.spatialRelation.toLowerCase().replace(/_/g, ' ')})`;
      row.append(place);
    }
    row.append(sourceButtons(match.record.evidenceIds));
    return row;
  }

  function render(): void {
    if (payload === null) {
      element.hidden = true;
      return;
    }
    const windows = pilotWindows(payload);
    const window = windows[windowIndex] ?? windows[0];
    if (window === undefined) {
      element.hidden = true;
      return;
    }
    element.hidden = false;
    const content = el('div');
    content.append(scopeLine(payload), windowToggle(payload));

    const label = windowLabel(window, payload);
    const narrative = pilotNarrative(payload, label);
    if (narrative === null) {
      const empty = el('p', 'kp-empty');
      empty.textContent = 'No account has been authored for this window yet.';
      content.append(empty);
    } else {
      content.append(narrativeBlock(narrative));
    }

    const result = pilotRows(payload, window);
    const list = el('ul', 'kp-pilot-list');
    for (const group of groupRowsByYear(result.matches)) {
      const year = el('p', 'kp-pilot-year');
      year.textContent = String(group.year);
      list.append(year);
      for (const match of group.rows) list.append(rowElement(match));
    }
    if (result.matches.length === 0) {
      const empty = el('p', 'kp-empty');
      empty.textContent = 'No dated record falls inside this window.';
      list.append(empty);
    }
    const counts = el('p', 'kp-data-note');
    counts.textContent = `${result.matches.length} rows shown from ${new Set(result.matches.map((match) => match.record.recordId)).size} records; ${result.excluded.length} records of this region fall outside the window.`;
    content.append(list, counts);

    element.replaceChildren(sectionTitle('Regional history'), content);
  }

  return {
    element,
    setEntity(entityId, nextPayload) {
      payload = nextPayload !== null && nextPayload.region.entityId === entityId ? nextPayload : null;
      windowIndex = 0;
      render();
    },
  };
}
