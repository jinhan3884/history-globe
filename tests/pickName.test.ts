/**
 * Pick-name resolution: the topmost object wins, and an unnamed overlay falls
 * back to the highest named object underneath it (D-072).
 */
import { describe, expect, it, vi } from 'vitest';
import {
  DRILL_LIMIT,
  resolvePickName,
  type PickSurface,
} from '../src/cesium/pickName';
import { UNNAMED_LABEL } from '../src/geojson/types';

const entity = (name: string): unknown => ({ id: { name } });
const named = entity('Named Polity');
const unnamed = entity(UNNAMED_LABEL);

function surface(picked: unknown, drilled: unknown[]): PickSurface & {
  pick: ReturnType<typeof vi.fn>;
  drillPick: ReturnType<typeof vi.fn>;
} {
  return {
    pick: vi.fn(() => picked),
    drillPick: vi.fn(() => drilled),
  };
}

describe('resolvePickName', () => {
  it('returns the topmost name directly and never drills', () => {
    const scene = surface(named, []);
    expect(resolvePickName(scene, { x: 1, y: 1 })).toEqual({
      name: 'Named Polity',
      usedFallback: false,
    });
    expect(scene.drillPick).not.toHaveBeenCalled();
  });

  it('falls back to the highest named object under an unnamed overlay', () => {
    const middle = entity('Middle Polity');
    const scene = surface(unnamed, [unnamed, middle, named]);
    expect(resolvePickName(scene, { x: 0, y: 0 })).toEqual({
      name: 'Middle Polity',
      usedFallback: true,
    });
    expect(scene.drillPick).toHaveBeenCalledWith({ x: 0, y: 0 }, DRILL_LIMIT);
  });

  it('keeps the unnamed label when nothing named lies underneath', () => {
    const scene = surface(unnamed, [unnamed, unnamed]);
    expect(resolvePickName(scene, { x: 0, y: 0 })).toEqual({
      name: UNNAMED_LABEL,
      usedFallback: false,
    });
  });

  it('returns null for empty space without drilling', () => {
    const scene = surface(undefined, [named]);
    expect(resolvePickName(scene, { x: 0, y: 0 })).toEqual({
      name: null,
      usedFallback: false,
    });
    expect(scene.drillPick).not.toHaveBeenCalled();
  });

  it('drills for an unnameable top object instead of giving up', () => {
    // An entity that carries no usable name is exactly what the fallback is
    // for; only a pick that returns nothing at all ends as null.
    expect(
      resolvePickName(surface({ id: {} }, [{ id: { name: '' } }, named]), {
        x: 0,
        y: 0,
      }),
    ).toEqual({ name: 'Named Polity', usedFallback: true });
    expect(resolvePickName(surface({}, [named]), { x: 0, y: 0 })).toEqual({
      name: 'Named Polity',
      usedFallback: true,
    });
  });
});
