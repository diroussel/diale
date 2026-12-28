import { simplify, squareOff } from '../geometry.ts';
import type { Box, Point, Port, Router, Side } from '../types.ts';
import { clearBorders } from './borders.ts';
import { ROUTE_SPACING, titleBox } from './model.ts';
import type { LayoutModel } from './model.ts';
import type { LinkEnds } from './ports.ts';

/** A connector goes straight for this far from the edge of a group before it may turn. */
const STUB = 8;

const OUTWARD: Record<Side, Point> = {
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
  top: { x: 0, y: -1 },
  bottom: { x: 0, y: 1 },
};

export function routeLinks(
  model: LayoutModel,
  boxes: Map<string, Box>,
  ends: LinkEnds[],
  router: Router,
): Point[][] {
  const obstacles = new Map<string, Box>();
  for (const item of model.items.values()) {
    if (!item.open) obstacles.set(item.id, boxes.get(item.id)!);
  }
  for (const item of model.items.values()) {
    if (!item.open) continue;
    const title = titleBox(item, boxes.get(item.id)!);
    // A title right above the start of a line would shut the line in, so let that line through.
    const shutsIn = ends.some(({ from, to }, i) =>
      [[from, model.links[i].from] as const, [to, model.links[i].to] as const].some(
        ([port, owner]) =>
          port.side === 'top' &&
          port.x > title.x - STUB &&
          port.x < title.x + title.width + STUB &&
          port.y >= title.y - 10 &&
          port.y < title.y + 80 &&
          (owner === item || owner.parent === item.id),
      ),
    );
    if (!shutsIn) obstacles.set(`title:${item.id}`, title);
  }

  const free = (port: Port): Port => {
    const { x, y } = OUTWARD[port.side];
    return { side: port.side, x: port.x + x * STUB, y: port.y + y * STUB };
  };
  const routes = router.route({
    obstacles,
    spacing: ROUTE_SPACING,
    connections: model.links.map((link, i) => ({
      id: link.flow.id,
      fromBox: link.from.open ? undefined : link.from.id,
      toBox: link.to.open ? undefined : link.to.id,
      from: link.from.open ? free(ends[i].from) : ends[i].from,
      to: link.to.open ? free(ends[i].to) : ends[i].to,
    })),
  });
  const squared = routes.map((points, i) => {
    const { from, to } = ends[i];
    const inner = points.length > 1 ? points : [from, to];
    const startsAcross = from.side === 'left' || from.side === 'right';
    return simplify(squareOff([from, ...inner, to], startsAcross));
  });
  const groups = [...model.items.values()].filter((item) => item.open);
  return clearBorders(
    squared,
    groups.map((group) => boxes.get(group.id)!),
    [...obstacles.values()],
    ROUTE_SPACING,
  );
}
