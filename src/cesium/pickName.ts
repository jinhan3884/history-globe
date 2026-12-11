/**
 * Click/hover name resolution, with the unnamed-overlay fallback (D-072).
 *
 * The dataset contains polygons without a usable `NAME` (1500 CE Korea is one:
 * an unnamed southern polygon draws above the named one). Cesium's `pick`
 * returns the topmost object, so those pixels used to resolve to
 * `UNKNOWN / Unrecorded territory` and the panel could not identify anything.
 *
 * Rule: take the topmost picked object; when it cannot be named, ask the same
 * scene for everything under the pointer (`drillPick`, draw order) and take the
 * HIGHEST NAMED object. Measured surface of this rule across all 53 slices:
 * 75 of 30,023 interior samples (0.25 %) are shadowed by an unnamed overlay and
 * every one of them has exactly one named object underneath (no ambiguity) —
 * see `reports/pilot-korea-1500/04-drillpick-review.md`.
 *
 * This module deliberately depends on a structural interface rather than on
 * Cesium, so the decision is unit-tested without a WebGL context.
 */

import { UNNAMED_LABEL } from '../geojson/types';

/** How many objects Cesium should report under the pointer. */
export const DRILL_LIMIT = 8;

/** The slice of Cesium's `Scene` this resolver needs. */
export interface PickSurface {
  pick(position: unknown): unknown;
  drillPick(position: unknown, limit?: number): unknown[];
}

export interface ResolvedPick {
  /** Usable display name, or the unnamed/empty top object's name, or null. */
  name: string | null;
  /** True when the name came from a lower object because the top one was unnamed. */
  usedFallback: boolean;
}

function nameOfEntity(value: unknown): string | null {
  if (typeof value !== 'object' || value === null) return null;
  if (!('id' in value)) return null;
  const id = value.id;
  if (typeof id !== 'object' || id === null) return null;
  if (!('name' in id)) return null;
  const name = id.name;
  return typeof name === 'string' && name.length > 0 ? name : null;
}

function isUsableName(name: string | null): name is string {
  return name !== null && name !== UNNAMED_LABEL;
}

/**
 * Resolve the name for one pointer position.
 *
 * - Nothing picked → `null` (no drill: ocean clicks stay as cheap as before).
 * - Topmost object has a usable name → returned directly (no `drillPick`).
 * - Topmost object cannot be named → the highest named object below it. When
 *   none exists, the unnamed top is kept, so the panel still shows its neutral
 *   “details unavailable” state.
 */
export function resolvePickName(surface: PickSurface, position: unknown): ResolvedPick {
  const picked = surface.pick(position);
  if (picked === undefined || picked === null) {
    return { name: null, usedFallback: false };
  }
  const top = nameOfEntity(picked);
  if (isUsableName(top)) return { name: top, usedFallback: false };

  for (const candidate of surface.drillPick(position, DRILL_LIMIT)) {
    const name = nameOfEntity(candidate);
    if (isUsableName(name)) return { name, usedFallback: true };
  }
  return { name: top, usedFallback: false };
}
