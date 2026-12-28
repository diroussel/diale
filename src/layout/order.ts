import type { Box, Point } from '../types.ts';
import { compareRank, crossAxis } from './model.ts';
import type { Cell, Item, LayoutModel } from './model.ts';
import { place } from './place.ts';
import { choosePorts } from './ports.ts';

const CROSSING_COST = 1000;
const SWEEPS = 6;
/** Limits the work on large diagrams. It is a count, not a time, so results stay repeatable. */
const MAX_TRIALS = 600;

interface Trial {
  cost: number;
  boxes: Map<string, Box>;
}

/** Puts items of equal rank in the order that gives the fewest crossings, then short lines. */
export function solveOrder(model: LayoutModel): void {
  const open = model.cells.filter((cell) =>
    cell.some((item, i) => i > 0 && compareRank(cell[i - 1], item) === 0),
  );
  if (open.length === 0) return;

  let best = attempt(model);
  let trials = 1;
  let bestOrder = open.map((cell) => [...cell]);

  // First move whole groups of items towards what they connect to...
  let current = best;
  for (let sweep = 0; sweep < SWEEPS; sweep += 1) {
    for (const cell of open) {
      if (trials >= MAX_TRIALS) break;
      sortByNeighbours(model, cell, current.boxes);
      current = attempt(model);
      trials += 1;
      if (current.cost < best.cost - 1) {
        best = current;
        bestOrder = open.map((each) => [...each]);
      }
    }
  }
  open.forEach((cell, i) => cell.splice(0, cell.length, ...bestOrder[i]));

  // ...then try swapping pairs until nothing helps.
  for (let improved = true; improved;) {
    improved = false;
    for (const cell of open) {
      for (let i = 0; i < cell.length; i += 1) {
        for (let j = i + 1; j < cell.length && trials < MAX_TRIALS; j += 1) {
          if (compareRank(cell[i], cell[j]) !== 0) continue;
          [cell[i], cell[j]] = [cell[j], cell[i]];
          const swapped = attempt(model);
          trials += 1;
          if (swapped.cost < best.cost - 1) {
            best = swapped;
            improved = true;
          } else {
            [cell[i], cell[j]] = [cell[j], cell[i]];
          }
        }
      }
    }
  }
}

function sortByNeighbours(model: LayoutModel, cell: Cell, boxes: Map<string, Box>): void {
  const stacked = cell[0].stage !== undefined;
  const axis = stacked ? crossAxis(model.flowAxis) : model.flowAxis;
  const centre = (item: Item) => {
    const box = boxes.get(item.id)!;
    return axis === 'x' ? box.x + box.width / 2 : box.y + box.height / 2;
  };
  const within = (item: Item, group: Item): boolean => {
    if (item === group) return true;
    const parent = item.parent === null ? undefined : model.items.get(item.parent);
    return parent !== undefined && within(parent, group);
  };
  const target = new Map(
    cell.map((item) => {
      const others = model.links.flatMap(({ from, to }) => {
        const inside = within(from, item);
        if (inside === within(to, item)) return [];
        return [centre(inside ? to : from)];
      });
      // Items without connections go last, so they never sit between ones that have them.
      const mean = others.reduce((sum, value) => sum + value, 0) / others.length;
      return [item, others.length > 0 ? mean : Number.MAX_VALUE];
    }),
  );
  cell.sort((a, b) => compareRank(a, b) || target.get(a)! - target.get(b)! || a.index - b.index);
}

function attempt(model: LayoutModel): Trial {
  const boxes = place(model, { rounds: 5, snap: false });
  const lines = choosePorts(model, boxes);
  let cost = 0;
  lines.forEach((a, i) => {
    cost += Math.abs(a.from.x - a.to.x) + Math.abs(a.from.y - a.to.y);
    for (let j = i + 1; j < lines.length; j += 1) {
      if (cross(a.from, a.to, lines[j].from, lines[j].to)) cost += CROSSING_COST;
    }
  });
  return { cost, boxes };
}

function cross(a: Point, b: Point, c: Point, d: Point): boolean {
  const turn = (p: Point, q: Point, r: Point) =>
    (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x);
  return turn(a, b, c) * turn(a, b, d) < -1e-6 && turn(c, d, a) * turn(c, d, b) < -1e-6;
}
