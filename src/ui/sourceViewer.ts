/**
 * WO-UI2 — internal Wikipedia/Wikidata source viewer.
 *
 * A fixed overlay (role=dialog, aria-modal) appended to the panel root.
 * It NEVER replaces page content and never touches the Cesium globe: the
 * knowledge panel and its scroll state stay intact underneath. Closing is
 * via Escape, the close button, or a backdrop click.
 *
 * Fetches are cached module-level (per title/QID) to avoid refetching.
 * On fetch failure a neutral error state is shown; the canonical URL is
 * always offered as an external link (target=_blank, so the current page
 * never navigates away).
 */

export type SourceOpenRequest =
  | {
      kind: 'wikipedia';
      /** Wikipedia article title. */
      title: string;
      /** Optional human-facing display name (entity label). */
      displayName?: string;
    }
  | {
      kind: 'wikidata';
      /** Wikidata QID, e.g. 'Q90'. */
      qid: string;
      displayName?: string;
    }
  | {
      /** Any other source (reference work, dynastic record, dataset file). */
      kind: 'external';
      url: string;
      title: string;
      publisher?: string;
      /** Retrieval / verification note shown above the link. */
      note?: string;
    };

interface ViewerContent {
  heading: string;
  typeLabel: string;
  extract: string;
}

const WIKIPEDIA_SUMMARY_API =
  'https://en.wikipedia.org/api/rest_v1/page/summary/';
const WIKIDATA_ENTITY_API = 'https://www.wikidata.org/wiki/Special:EntityData/';
const ATTRIBUTION_TEXT = 'Content from Wikipedia/Wikidata, CC BY-SA.';

const el = (tag: string, className?: string): HTMLElement => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  return node;
};

const wikipediaCanonicalUrl = (title: string): string =>
  `https://en.wikipedia.org/wiki/${encodeURIComponent(
    title.replace(/ /g, '_'),
  )}`;

async function fetchWikipediaContent(title: string): Promise<ViewerContent> {
  const response = await fetch(
    `${WIKIPEDIA_SUMMARY_API}${encodeURIComponent(title)}`,
  );
  if (!response.ok) {
    throw new Error(`Wikipedia summary unavailable (HTTP ${response.status})`);
  }
  const data = (await response.json()) as {
    title?: string;
    extract?: string;
  };
  return {
    heading: data.title ?? title,
    typeLabel: 'Wikipedia article',
    extract: data.extract ?? '',
  };
}

async function fetchWikidataContent(qid: string): Promise<ViewerContent> {
  const response = await fetch(`${WIKIDATA_ENTITY_API}${qid}.json`);
  if (!response.ok) {
    throw new Error(`Wikidata entity unavailable (HTTP ${response.status})`);
  }
  const data = (await response.json()) as {
    entities?: Record<
      string,
      {
        labels?: Record<string, { value?: string }>;
        descriptions?: Record<string, { value?: string }>;
      }
    >;
  };
  const entity = data.entities?.[qid];
  return {
    heading: entity?.labels?.en?.value ?? qid,
    typeLabel: 'Wikidata item',
    extract: entity?.descriptions?.en?.value ?? '',
  };
}

const cacheKey = (request: SourceOpenRequest): string => {
  if (request.kind === 'wikipedia') return `wikipedia:${request.title}`;
  if (request.kind === 'wikidata') return `wikidata:${request.qid}`;
  return `external:${request.url}`;
};

/** Module-level fetch cache — one network fetch per title/QID per session. */
const fetchCache = new Map<string, Promise<ViewerContent>>();

function loadContent(request: SourceOpenRequest): Promise<ViewerContent> {
  if (request.kind === 'external') {
    // No fetch: these sources are not CORS-friendly and the valuable part
    // (the quoted excerpt) is already pinned in the repository.
    return Promise.resolve({
      heading: request.title,
      typeLabel: request.publisher ?? 'External source',
      extract: request.note ?? '',
    });
  }
  const key = cacheKey(request);
  const cached = fetchCache.get(key);
  if (cached) return cached;
  const promise =
    request.kind === 'wikipedia'
      ? fetchWikipediaContent(request.title)
      : fetchWikidataContent(request.qid);
  promise.catch(() => {
    fetchCache.delete(key); // allow retry after a transient failure
  });
  fetchCache.set(key, promise);
  return promise;
}

interface ActiveViewer {
  overlay: HTMLElement;
  onKeydown: (event: KeyboardEvent) => void;
}

let active: ActiveViewer | null = null;

/** Close the viewer if open (removes the overlay; page content untouched). */
export function closeSourceViewer(): void {
  if (!active) return;
  document.removeEventListener('keydown', active.onKeydown);
  active.overlay.remove();
  active = null;
}

function renderContentArea(
  area: HTMLElement,
  request: SourceOpenRequest,
  heading: HTMLElement,
): void {
  area.replaceChildren();
  const loading = el('p', 'source-viewer__status');
  loading.textContent = 'Loading source…';
  area.append(loading);
  void loadContent(request)
    .then((content) => {
      if (!area.isConnected) return;
      heading.textContent = content.heading;
      const type = el('p', 'source-viewer__type');
      type.textContent = content.typeLabel;
      const extract = el('p', 'source-viewer__extract');
      extract.textContent = content.extract;
      area.replaceChildren(type, extract);
    })
    .catch(() => {
      if (!area.isConnected) return;
      const error = el('p', 'source-viewer__error');
      error.textContent =
        'Source content could not be loaded. You can open the original below.';
      area.replaceChildren(error);
    });
}

function canonicalUrlFor(request: SourceOpenRequest): string {
  if (request.kind === 'wikipedia') return wikipediaCanonicalUrl(request.title);
  if (request.kind === 'wikidata') {
    return `https://www.wikidata.org/wiki/${request.qid}`;
  }
  return request.url;
}

function viewerLabel(request: SourceOpenRequest): string {
  if (request.kind === 'external') return request.title;
  if (request.kind === 'wikidata') return request.displayName ?? request.qid;
  return request.displayName ?? request.title;
}

function attributionText(request: SourceOpenRequest): string {
  if (request.kind === 'wikipedia' || request.kind === 'wikidata') {
    return ATTRIBUTION_TEXT;
  }
  return 'Externally hosted source. History Atlas quotes the pinned snapshot and links to the original.';
}

function externalAction(request: SourceOpenRequest): HTMLElement {
  const actions = el('div', 'source-viewer__actions');
  const link = document.createElement('a');
  link.className = 'source-viewer__external';
  link.href = canonicalUrlFor(request);
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  if (request.kind === 'wikipedia') {
    link.textContent = 'View original on Wikipedia ↗';
  } else if (request.kind === 'wikidata') {
    link.textContent = 'View original on Wikidata ↗';
  } else {
    link.textContent = 'Open original source ↗';
  }
  actions.append(link);
  return actions;
}

/**
 * Open the viewer for one source. Appends an overlay to `root` (does not
 * replace existing children) and focuses the dialog. Replaces any viewer
 * that is already open.
 */
export function openSourceViewer(
  root: HTMLElement,
  request: SourceOpenRequest,
): void {
  if (active) closeSourceViewer();

  const overlay = el('div', 'source-viewer-overlay');
  const dialog = el('div', 'source-viewer');
  dialog.setAttribute('role', 'dialog');
  dialog.setAttribute('aria-modal', 'true');
  dialog.setAttribute('aria-label', viewerLabel(request));
  dialog.setAttribute('tabindex', '-1');

  const closeBtn = el('button', 'source-viewer__close');
  closeBtn.setAttribute('type', 'button');
  closeBtn.setAttribute('aria-label', 'Close source viewer');
  closeBtn.textContent = '×';
  closeBtn.addEventListener('click', closeSourceViewer);

  const heading = el('h2', 'source-viewer__heading');
  heading.textContent = viewerLabel(request);

  const area = el('div', 'source-viewer__content');
  renderContentArea(area, request, heading);

  const attribution = el('p', 'source-viewer__attribution');
  attribution.textContent = attributionText(request);

  dialog.append(closeBtn, heading, area, externalAction(request), attribution);
  overlay.append(dialog);

  const onKeydown = (event: KeyboardEvent): void => {
    if (event.key === 'Escape') closeSourceViewer();
  };
  document.addEventListener('keydown', onKeydown);
  overlay.addEventListener('click', (event: Event) => {
    if (event.target === overlay) closeSourceViewer(); // backdrop click only
  });

  root.append(overlay);
  dialog.focus();
  active = { overlay, onKeydown };
}

/** Test seam: whether a viewer is currently open. */
export function isSourceViewerOpen(): boolean {
  return active !== null;
}
