/**
 * WO-UI2 — change-cause bundle service: graceful loading, caching, and
 * lookup helpers. A missing/broken bundle must degrade to an empty bundle,
 * never throw.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { UiBundle } from '../src/changeCause/types';

const BUNDLE: UiBundle = {
  version: 1,
  generatedAt: '2026-09-01T00:00:00Z',
  changesById: {
    'chg-1': {
      changeId: 'chg-1',
      entityId: 'ha:polity:test',
      entityName: 'Test Polity',
      fromTime: 100,
      toTime: 150,
      changeType: 'EXPANSION',
      changeTypeLabel: 'Expansion',
      areaBeforeKm2: 1000,
      areaAfterKm2: 1600,
      areaAddedKm2: 700,
      areaLostKm2: 100,
      netAreaChangeKm2: 600,
      netAreaChangePct: 60,
      centroidShiftKm: null,
      overlapRatio: null,
      changeStatus: 'CONFIRMED',
      confidence: 0.8,
      warnings: [],
      narrative: null,
      cause: null,
      driver: null,
      sources: [],
    },
  },
  entityChangeIds: { 'ha:polity:test': ['chg-1'] },
};

const serviceModule = () => import('../src/changeCause/service');

afterEach(() => {
  vi.resetModules();
  vi.unstubAllGlobals();
});

describe('loadUiBundle', () => {
  it('returns the parsed bundle on HTTP success', async () => {
    const fetchMock = vi.fn(async (url: unknown) => {
      expect(url).toBe('/data/change-cause/ui-bundle.json');
      return { ok: true, json: async () => BUNDLE };
    });
    vi.stubGlobal('fetch', fetchMock);
    const { loadUiBundle } = await serviceModule();
    const bundle = await loadUiBundle();
    expect(bundle.changesById['chg-1']).toBeDefined();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('returns an empty bundle when the artifact is missing (HTTP 404)', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({ ok: false, status: 404, json: async () => ({}) })),
    );
    const { loadUiBundle } = await serviceModule();
    const bundle = await loadUiBundle();
    expect(bundle).toEqual({
      version: 0,
      generatedAt: '',
      changesById: {},
      entityChangeIds: {},
    });
  });

  it('returns an empty bundle when fetch rejects (offline)', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new Error('network down');
      }),
    );
    const { loadUiBundle } = await serviceModule();
    await expect(loadUiBundle()).resolves.toMatchObject({
      changesById: {},
      entityChangeIds: {},
    });
  });

  it('returns an empty bundle for malformed JSON payloads', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: true,
        json: async () => ({ unexpected: true }),
      })),
    );
    const { loadUiBundle } = await serviceModule();
    const bundle = await loadUiBundle();
    expect(bundle.changesById).toEqual({});
  });

  it('caches the module-level promise (single fetch per page load)', async () => {
    const fetchMock = vi.fn(async () => ({
      ok: true,
      json: async () => BUNDLE,
    }));
    vi.stubGlobal('fetch', fetchMock);
    const { loadUiBundle } = await serviceModule();
    await loadUiBundle();
    await loadUiBundle();
    await loadUiBundle();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe('lookup helpers', () => {
  it('getChangeRecord returns the record or null', async () => {
    const { getChangeRecord, createEmptyUiBundle } = await serviceModule();
    expect(getChangeRecord(BUNDLE, 'chg-1')!.entityId).toBe('ha:polity:test');
    expect(getChangeRecord(BUNDLE, 'missing')).toBeNull();
    expect(getChangeRecord(createEmptyUiBundle(), 'chg-1')).toBeNull();
  });

  it('getEntityChangeIds returns ordered ids or empty array', async () => {
    const { getEntityChangeIds, createEmptyUiBundle } = await serviceModule();
    expect(getEntityChangeIds(BUNDLE, 'ha:polity:test')).toEqual(['chg-1']);
    expect(getEntityChangeIds(BUNDLE, 'ha:polity:none')).toEqual([]);
    expect(getEntityChangeIds(createEmptyUiBundle(), 'ha:polity:test')).toEqual(
      [],
    );
  });
});
