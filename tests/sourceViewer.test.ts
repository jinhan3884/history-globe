/**
 * WO-UI2 — internal source viewer behavior. The viewer must be a pure
 * overlay (page content untouched, panel scroll state preserved), closable
 * via Escape / backdrop / close button, focused on open, fetch-cached, and
 * it must offer the canonical URL as an external target=_blank link —
 * the viewer itself never navigates the current page.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  installDomStub,
  stubState,
  asDom,
  FakeElement,
  type DomStub,
} from './helpers/domStub';
const WIKIPEDIA_SUMMARY_URL =
  'https://en.wikipedia.org/api/rest_v1/page/summary/Test%20Polity';
const WIKIDATA_URL =
  'https://www.wikidata.org/wiki/Special:EntityData/Q42.json';

let doc: DomStub['document'];
let container: FakeElement;

beforeEach(() => {
  vi.resetModules();
  vi.unstubAllGlobals();
  const stub = installDomStub();
  doc = stub.document;
  container = stub.root;
});

const importViewer = () => import('../src/ui/sourceViewer');

const jsonResult =
  (body: unknown) =>
  async (): Promise<unknown> =>
    body;

const overlayIn = (root: FakeElement): FakeElement | undefined =>
  root.children.find((node) => node.className === 'source-viewer-overlay');

const dialogIn = (overlay: FakeElement): FakeElement | undefined =>
  overlay.children.find((node) => node.className === 'source-viewer');

const externalLink = (overlay: FakeElement): FakeElement | undefined =>
  overlay
    .queryAll((node) => node.tagName === 'A')
    .find((node) => node.className === 'source-viewer__external');

const stubFetch = (
  impl: (url: string) => Promise<{ ok: boolean; json: () => Promise<unknown> }>,
): ReturnType<typeof vi.fn> => {
  const fetchMock = vi.fn((input: unknown) => impl(String(input)));
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
};

describe('source viewer overlay behavior', () => {
  it('appends an overlay to the container; existing content is untouched', async () => {
    const { openSourceViewer } = await importViewer();
    const sentinel = new FakeElement('p');
    sentinel.textContent = 'panel content';
    container.append(sentinel);

    openSourceViewer(asDom(container), { kind: 'wikipedia', title: 'Test Polity' });

    const overlay = overlayIn(container);
    expect(overlay).toBeDefined();
    // Page content is NOT replaced — the sentinel is still intact.
    expect(container.children).toContain(sentinel);
    expect(sentinel.textContent).toBe('panel content');
  });

  it('dialog is role=dialog aria-modal, focused on open, with attribution', async () => {
    const { openSourceViewer } = await importViewer();
    openSourceViewer(asDom(container), {
      kind: 'wikipedia',
      title: 'Test Polity',
      displayName: 'Test Polity (atlas)',
    });
    const dialog = dialogIn(overlayIn(container)!)!;
    expect(dialog.getAttribute('role')).toBe('dialog');
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    expect(dialog.getAttribute('aria-label')).toBe('Test Polity (atlas)');
    expect(stubState.lastFocused).toBe(dialog);
    expect(container.textContent).toContain(
      'Content from Wikipedia/Wikidata, CC BY-SA.',
    );
  });

  it('shows a loading state, then the fetched Wikipedia extract', async () => {
    const fetchMock = stubFetch((url) => {
      expect(url).toBe(WIKIPEDIA_SUMMARY_URL);
      return Promise.resolve({
        ok: true,
        json: jsonResult({ title: 'Test Polity', extract: 'A test polity.' }),
      });
    });
    const { openSourceViewer } = await importViewer();
    openSourceViewer(asDom(container), { kind: 'wikipedia', title: 'Test Polity' });
    expect(container.textContent).toContain('Loading source…');
    await vi.waitFor(() => {
      expect(container.textContent).toContain('A test polity.');
    });
    expect(container.textContent).toContain('Wikipedia article');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('renders QID, English label and description for Wikidata sources', async () => {
    stubFetch((url) => {
      expect(url).toBe(WIKIDATA_URL);
      return Promise.resolve({
        ok: true,
        json: jsonResult({
          entities: {
            Q42: {
              labels: { en: { value: 'Test item' } },
              descriptions: { en: { value: 'A described item' } },
            },
          },
        }),
      });
    });
    const { openSourceViewer } = await importViewer();
    openSourceViewer(asDom(container), { kind: 'wikidata', qid: 'Q42' });
    await vi.waitFor(() => {
      expect(container.textContent).toContain('Test item');
    });
    expect(container.textContent).toContain('A described item');
    expect(container.textContent).toContain('Wikidata item');
  });

  it('caches fetches per source (no refetch on second open)', async () => {
    const fetchMock = stubFetch(() =>
      Promise.resolve({
        ok: true,
        json: jsonResult({ title: 'Test Polity', extract: 'A test polity.' }),
      }),
    );
    const { openSourceViewer, closeSourceViewer } = await importViewer();
    openSourceViewer(asDom(container), { kind: 'wikipedia', title: 'Test Polity' });
    await vi.waitFor(() => {
      expect(container.textContent).toContain('A test polity.');
    });
    closeSourceViewer();
    openSourceViewer(asDom(container), { kind: 'wikipedia', title: 'Test Polity' });
    await vi.waitFor(() => {
      expect(container.textContent).toContain('A test polity.');
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('closes via the close button', async () => {
    const { openSourceViewer, isSourceViewerOpen } = await importViewer();
    openSourceViewer(asDom(container), { kind: 'wikipedia', title: 'Test Polity' });
    const closeBtn = overlayIn(container)!
      .queryAll((node) => node.tagName === 'BUTTON')
      .find(
        (node) => node.getAttribute('aria-label') === 'Close source viewer',
      );
    expect(closeBtn).toBeDefined();
    closeBtn!.dispatch('click');
    expect(isSourceViewerOpen()).toBe(false);
    expect(overlayIn(container)).toBeUndefined();
  });

  it('closes via Escape (document keydown) and removes the overlay', async () => {
    const { openSourceViewer, isSourceViewerOpen } = await importViewer();
    openSourceViewer(asDom(container), { kind: 'wikipedia', title: 'Test Polity' });
    doc.dispatch('keydown', { key: 'Escape' });
    expect(isSourceViewerOpen()).toBe(false);
    expect(overlayIn(container)).toBeUndefined();
  });

  it('closes on backdrop click but not on clicks inside the dialog', async () => {
    const { openSourceViewer, isSourceViewerOpen } = await importViewer();
    openSourceViewer(asDom(container), { kind: 'wikipedia', title: 'Test Polity' });
    const overlay = overlayIn(container)!;
    const dialog = dialogIn(overlay)!;
    overlay.dispatch('click', { target: dialog });
    expect(isSourceViewerOpen()).toBe(true);
    overlay.dispatch('click', { target: overlay });
    expect(isSourceViewerOpen()).toBe(false);
  });

  it('always offers the canonical URL as an external _blank link', async () => {
    stubFetch(() => Promise.reject(new Error('network down')));
    const { openSourceViewer } = await importViewer();
    openSourceViewer(asDom(container), { kind: 'wikipedia', title: 'Test Polity' });
    let link = externalLink(overlayIn(container)!)!;
    expect(link.getAttribute('target')).toBe('_blank');
    expect(link.getAttribute('rel')).toBe('noopener noreferrer');
    expect(link.getAttribute('href')).toBe(
      'https://en.wikipedia.org/wiki/Test_Polity',
    );
    expect(link.textContent).toContain('View original on Wikipedia');
    await vi.waitFor(() => {
      expect(container.textContent).toContain(
        'Source content could not be loaded.',
      );
    });
    // Error state still exposes the canonical URL as a link.
    link = externalLink(overlayIn(container)!)!;
    expect(link.getAttribute('href')).toBe(
      'https://en.wikipedia.org/wiki/Test_Polity',
    );
  });

  it('Wikidata external link points at the canonical entity page', async () => {
    stubFetch(() => Promise.reject(new Error('network down')));
    const { openSourceViewer } = await importViewer();
    openSourceViewer(asDom(container), { kind: 'wikidata', qid: 'Q42' });
    const link = externalLink(overlayIn(container)!)!;
    expect(link.textContent).toContain('View original on Wikidata');
    expect(link.getAttribute('href')).toBe(
      'https://www.wikidata.org/wiki/Q42',
    );
  });

  it('replaces an already-open viewer instead of stacking overlays', async () => {
    stubFetch(() =>
      Promise.resolve({
        ok: true,
        json: jsonResult({ title: 'X', extract: 'x' }),
      }),
    );
    const { openSourceViewer } = await importViewer();
    openSourceViewer(asDom(container), { kind: 'wikipedia', title: 'Test Polity' });
    openSourceViewer(asDom(container), { kind: 'wikipedia', title: 'Test Polity' });
    const overlays = container.children.filter(
      (node) => node.className === 'source-viewer-overlay',
    );
    expect(overlays).toHaveLength(1);
  });
});
