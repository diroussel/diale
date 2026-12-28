import type { Box, Port, Side } from '../types.ts';
import { crossAxis, HEADER, titleBox } from './model.ts';
import type { Axis, Item, LayoutModel, Link } from './model.ts';

export interface LinkEnds {
  from: Port;
  to: Port;
}

/** A connector does not meet a box closer to its corner than this. */
const CORNER = 10;

const middle = (box: Box, axis: Axis) =>
  axis === 'x' ? box.x + box.width / 2 : box.y + box.height / 2;
const sideOn = (axis: Axis, forward: boolean): Side =>
  axis === 'x' ? (forward ? 'right' : 'left') : forward ? 'bottom' : 'top';
const axisOf = (side: Side): Axis => (side === 'left' || side === 'right' ? 'x' : 'y');

/** Decides which side of each box a connector uses, and spreads the connectors along that side. */
export function choosePorts(model: LayoutModel, boxes: Map<string, Box>): LinkEnds[] {
  interface End {
    link: number;
    end: 'from' | 'to';
    item: Item;
    other: Item;
    side: Side;
  }
  const bySide = new Map<string, End[]>();
  model.links.forEach((link, i) => {
    const sides = chooseSides(model, boxes, link);
    for (const end of ['from', 'to'] as const) {
      const item = link[end];
      const entry = {
        link: i,
        end,
        item,
        other: end === 'from' ? link.to : link.from,
        side: sides[end],
      };
      const key = `${item.id}/${entry.side}`;
      const list = bySide.get(key);
      if (list) list.push(entry);
      else bySide.set(key, [entry]);
    }
  });

  const ends = model.links.map((): Partial<LinkEnds> => ({}));
  /** Ports that have a side to themselves, with the stretch they can slide along. */
  const alone = new Map<Port, [number, number]>();
  for (const list of bySide.values()) {
    const { item, side } = list[0];
    const box = boxes.get(item.id)!;
    const along = crossAxis(axisOf(side));
    // Sorting by the far end keeps connectors from crossing right next to the box.
    list.sort(
      (a, b) =>
        middle(boxes.get(a.other.id)!, along) - middle(boxes.get(b.other.id)!, along) ||
        a.link - b.link,
    );
    const size = along === 'x' ? box.width : box.height;
    let lead = item.open && along === 'y' ? HEADER : 0;
    if (side === 'top') lead = clearOfTitle(model, boxes, item, list.length);
    const length = size - lead;
    list.forEach(({ link, end }, i) => {
      const offset = lead + (length * (i + 1)) / (list.length + 1);
      const port: Port =
        along === 'y'
          ? { side, x: side === 'left' ? box.x : box.x + box.width, y: box.y + offset }
          : { side, x: box.x + offset, y: side === 'top' ? box.y : box.y + box.height };
      ends[link][end] = port;
      if (list.length === 1) {
        alone.set(port, [box[along] + Math.max(lead, CORNER), box[along] + size - CORNER]);
      }
    });
  }

  const complete = ends as LinkEnds[];
  complete.forEach(({ from, to }) => {
    const axis = crossAxis(axisOf(from.side));
    if (axisOf(to.side) !== axisOf(from.side)) return;
    if (!straighten(from, to, axis, alone.get(from))) straighten(to, from, axis, alone.get(to));
  });
  return complete;
}

/** Slides a port that has its side to itself so that it faces the other end. */
function straighten(port: Port, target: Port, axis: Axis, reach?: [number, number]): boolean {
  if (!reach || target[axis] < reach[0] || target[axis] > reach[1]) return false;
  port[axis] = target[axis];
  return true;
}

/** How far along the top of a box to start, so that lines miss the title of its group. */
function clearOfTitle(
  model: LayoutModel,
  boxes: Map<string, Box>,
  item: Item,
  count: number,
): number {
  if (item.parent === null) return 0;
  const box = boxes.get(item.id)!;
  const outer = boxes.get(item.parent)!;
  if (box.y > outer.y + HEADER + 8) return 0;
  const title = titleBox(model.items.get(item.parent)!, outer);
  const lead = title.x + title.width - box.x;
  // Without enough room beside the title, spread the lines evenly and let them pass behind it.
  return lead > 0 && box.width - lead >= (count + 1) * 12 ? lead : 0;
}

function chooseSides(model: LayoutModel, boxes: Map<string, Box>, link: Link) {
  const { flowAxis } = model;
  const across = crossAxis(flowAxis);
  const from = boxes.get(link.from.id)!;
  const to = boxes.get(link.to.id)!;
  const towards = (axis: Axis, a: Box, b: Box) => sideOn(axis, middle(a, axis) <= middle(b, axis));
  const facing = (axis: Axis) => {
    const forward = middle(from, axis) <= middle(to, axis);
    return { from: sideOn(axis, forward), to: sideOn(axis, !forward) };
  };
  if (link.shape === 'along') return facing(flowAxis);
  if (link.shape === 'corner') return { from: facing(flowAxis).from, to: facing(across).to };

  // When a neighbour in the same stack is in the way, leave by the side instead.
  const sides = facing(across);
  const blocked = (item: Item, other: Item, side: Side) => {
    const cell = model.cellOf.get(item)!;
    if (!item.stage || cell.includes(other)) return false;
    const own = middle(boxes.get(item.id)!, across);
    const later = side === 'right' || side === 'bottom';
    return cell.some(
      (peer) => peer !== item && middle(boxes.get(peer.id)!, across) > own === later,
    );
  };
  if (blocked(link.from, link.to, sides.from)) sides.from = towards(flowAxis, from, to);
  if (blocked(link.to, link.from, sides.to)) sides.to = towards(flowAxis, to, from);
  return sides;
}
