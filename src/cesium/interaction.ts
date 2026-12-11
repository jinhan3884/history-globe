import * as Cesium from 'cesium';
import type { TooltipController } from '../ui/tooltip';
import { resolvePickName } from './pickName';

/**
 * Wires hover tooltip and click selection to `viewer`.
 *
 * `onClick` is the M1 click callback — receives the resolved entity name
 * (or `null` when the picked pixel has no entity). Caller chooses what to do
 * with it (currently logged to dev-only or surfaced in a future side panel).
 *
 * Name resolution lives in `./pickName`: the topmost object wins, and when it
 * cannot be named (an unnamed polygon drawing above a named one) the highest
 * named object underneath it is used instead (D-072).
 */
export interface InteractionHandlers {
  onHoverName?(name: string | null): void;
  onClick?(name: string | null): void;
}

export function installInteraction(
  viewer: Cesium.Viewer,
  tooltip: TooltipController,
  handlers?: InteractionHandlers,
): void {
  const handler = new Cesium.ScreenSpaceEventHandler(viewer.scene.canvas);

  handler.setInputAction((movement: { endPosition: Cesium.Cartesian2 }) => {
    const { name } = resolvePickName(viewer.scene, movement.endPosition);
    if (name !== null) {
      tooltip.show(name);
      tooltip.moveTo(movement.endPosition.x + 15, movement.endPosition.y + 15);
      handlers?.onHoverName?.(name);
    } else {
      tooltip.hide();
      handlers?.onHoverName?.(null);
    }
  }, Cesium.ScreenSpaceEventType.MOUSE_MOVE);

  handler.setInputAction((click: { position: Cesium.Cartesian2 }) => {
    const resolved = resolvePickName(viewer.scene, click.position);
    // Auditable: a name taken from under an unnamed overlay is never silent.
    if (resolved.usedFallback) {
      console.info(
        '[history-atlas] pick fallback: unnamed overlay →',
        resolved.name,
      );
    }
    handlers?.onClick?.(resolved.name);
  }, Cesium.ScreenSpaceEventType.LEFT_CLICK);
}
