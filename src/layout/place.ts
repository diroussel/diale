import { Constraint, Solver, Variable } from 'webcola/dist/src/vpsc.js';
import type { Box } from '../types.ts';
import { textWidth } from '../text.ts';
import {
  apart,
  crossAxis,
  FLOW_LABEL_SIZE,
  GRID,
  HEADER,
  PADDING,
  ROUTE_SPACING,
  roundUp,
  TITLE_SIZE,
} from './model.ts';
import type { Axis, Cell, Item, LayoutModel } from './model.ts';

/** `after` is at least (or, when exact, precisely) `gap` beyond `before`. */
interface Rule {
  before: number;
  after: number;
  gap: number;
  exact?: boolean;
}

type Rules = Record<Axis, Rule[]>;
/** The start and end of every item along each axis, at 2n and 2n + 1. */
type Edges = Record<Axis, number[]>;

const NEIGHBOUR_GAP = 24;
const STAGE_GAP = { top: 72, nested: 48 };
const LANE_GAP = { top: 64, nested: 40 };
/** Boxes this close to being level are made exactly level. */
const SNAP = 18;

export interface PlaceOptions {
  /** How often to pull connected boxes towards each other. */
  rounds: number;
  /** Line up boxes that are almost level, and round positions to the grid. */
  snap: boolean;
}

/**
 * Finds a position for everything. Stages, lanes and order are fixed rules; within them, connected
 * boxes are pulled level with each other so that connectors come out straight.
 */
export function place(model: LayoutModel, options: PlaceOptions): Map<string, Box> {
  const items = [...model.items.values()];
  const number = new Map(items.map((item, i) => [item, i * 2]));
  const rules = buildRules(model, number);
  const packed: Edges = { x: pack(rules.x, items.length), y: pack(rules.y, items.length) };
  const edges: Edges = { x: [...packed.x], y: [...packed.y] };

  const settle = (axis: Axis, extra: Rule[] = []) =>
    solve([...rules[axis], ...extra], wishes(model, number, axis, edges, packed));
  for (let round = 0; round < options.rounds; round += 1) {
    edges.x = settle('x').edges;
    edges.y = settle('y').edges;
  }
  if (options.snap) {
    for (const axis of ['x', 'y'] as const) {
      const level = levelRules(model, number, axis, edges[axis]);
      let kept = level;
      let result = settle(axis, kept);
      if (!result.valid) {
        // Some of them clash, so keep only those that fit with the ones before.
        kept = [];
        result = settle(axis);
        for (const rule of level) {
          const attempt = settle(axis, [...kept, rule]);
          if (!attempt.valid) continue;
          kept.push(rule);
          result = attempt;
        }
      }
      edges[axis] = result.edges;
      // Let the groups close up around the boxes that have just moved.
      for (let round = 0; round < 4; round += 1) {
        const next = settle(axis, kept);
        if (!next.valid) break;
        edges[axis] = next.edges;
      }
    }
  }

  const offset = { x: Math.min(...edges.x), y: Math.min(...edges.y) };
  const at = (axis: Axis, i: number) => {
    const value = edges[axis][i] - offset[axis];
    // The small nudge keeps values that differ only by rounding error on the same side.
    return options.snap ? Math.round(value / GRID + 1e-6) * GRID : value;
  };
  return new Map(
    items.map((item, i) => {
      const x = at('x', i * 2);
      const y = at('y', i * 2);
      return [item.id, { x, y, width: at('x', i * 2 + 1) - x, height: at('y', i * 2 + 1) - y }];
    }),
  );
}

function buildRules(model: LayoutModel, number: Map<Item, number>): Rules {
  const { flowAxis, forward } = model;
  const across = crossAxis(flowAxis);
  const rules: Rules = { x: [], y: [] };
  const start = (item: Item) => number.get(item)!;
  const end = (item: Item) => number.get(item)! + 1;
  const separate = (axis: Axis, first: Item, second: Item, gap: number) =>
    rules[axis].push({ before: end(first), after: start(second), gap });

  for (const item of model.items.values()) {
    const parent = item.parent === null ? undefined : model.items.get(item.parent);
    for (const axis of ['x', 'y'] as const) {
      const fill = item.fill && axis === flowAxis;
      const size = item.open ? 0 : axis === 'x' ? item.width : item.height;
      const title = roundUp(textWidth(item.entry.source.label, TITLE_SIZE, true) + 32);
      rules[axis].push({
        before: start(item),
        after: end(item),
        gap: item.open && axis === 'x' ? title : size,
        exact: !item.open && !fill,
      });
      if (!parent) continue;
      const lead = axis === 'y' ? HEADER : PADDING;
      rules[axis].push({ before: start(parent), after: start(item), gap: lead, exact: fill });
      rules[axis].push({ before: end(item), after: end(parent), gap: PADDING, exact: fill });
    }
  }

  for (const siblings of model.children.values()) {
    if (siblings.length === 0) continue;
    const depth = siblings[0].parent === null ? 'top' : 'nested';
    const stageGap = stageGaps(model, siblings, STAGE_GAP[depth]);
    const lifted = new Set<Item>();
    for (const a of siblings) {
      for (const b of siblings) {
        if (a === b) continue;
        const staged = a.stage && b.stage;
        if (a.stage && b.stage && a.stage[1] < b.stage[0]) {
          const [first, second] = forward ? [a, b] : [b, a];
          separate(flowAxis, first, second, stageGap(a.stage[1]));
        }
        if (a.lane[1] < b.lane[0]) separate(across, a, b, LANE_GAP[depth]);
        // Neighbours that overlap in both stage and lane, but not exactly, are stacked.
        const overlap =
          !(staged && apart(a.stage!, b.stage!)) &&
          !apart(a.lane, b.lane) &&
          model.cellOf.get(a) !== model.cellOf.get(b);
        if (overlap && comesFirst(model.cellOf.get(a)!, model.cellOf.get(b)!)) {
          separate(across, a, b, LANE_GAP[depth]);
          lifted.add(b);
        }
      }
    }
    // Groups that start in the same lane share a top edge (or left edge, when flowing down).
    const heads = siblings.filter(
      (item) => item.open && item.stage && model.cellOf.get(item)![0] === item && !lifted.has(item),
    );
    for (const row of Map.groupBy(heads, (item) => item.lane[0]).values()) {
      for (const item of row.slice(1)) {
        rules[across].push({ before: start(row[0]), after: start(item), gap: 0, exact: true });
      }
    }
  }

  for (const cell of model.cells) {
    const stacked = cell[0].stage !== undefined;
    const [along, level] = stacked ? [across, flowAxis] : [flowAxis, across];
    for (let i = 1; i < cell.length; i += 1) {
      const [a, b] = [cell[i - 1], cell[i]];
      separate(along, a, b, a.open || b.open ? 40 : NEIGHBOUR_GAP);
      if (a.open === b.open) {
        rules[level].push({ before: start(a), after: start(b), gap: 0, exact: true });
      }
    }
  }

  // Leave enough room between two neighbours for the text on the line that joins them.
  for (const { flow, fromSibling, toSibling, shape } of model.links) {
    if (flow.label === undefined || shape === 'corner') continue;
    const axis = shape === 'along' ? flowAxis : across;
    const gap = axis === 'x' ? roundUp(textWidth(flow.label, FLOW_LABEL_SIZE) + 48) : LANE_GAP.top;
    const order = orderAlong(model, axis, fromSibling, toSibling);
    if (order) separate(axis, order[0], order[1], gap);
  }
  return rules;
}

/** Which of two neighbours comes first on an axis, when the rules decide that. */
function orderAlong(model: LayoutModel, axis: Axis, a: Item, b: Item): [Item, Item] | undefined {
  const cell = model.cellOf.get(a)!;
  if (cell === model.cellOf.get(b)) {
    if ((a.stage !== undefined) === (axis === model.flowAxis)) return undefined;
    return cell.indexOf(a) < cell.indexOf(b) ? [a, b] : [b, a];
  }
  if (axis !== model.flowAxis) {
    if (!apart(a.lane, b.lane)) return undefined;
    return a.lane[1] < b.lane[0] ? [a, b] : [b, a];
  }
  if (!a.stage || !b.stage || !apart(a.stage, b.stage)) return undefined;
  return a.stage[1] < b.stage[0] === model.forward ? [a, b] : [b, a];
}

/** Widens the gap between two stages when many connectors have to turn there. */
function stageGaps(model: LayoutModel, siblings: Item[], base: number) {
  const inside = new Set(siblings);
  const flows = model.links.filter(
    (link) => inside.has(link.fromSibling) && link.shape === 'along',
  );
  return (stage: number) => {
    const busy = flows.filter(({ fromSibling: a, toSibling: b }) => {
      if (!a.stage || !b.stage) return false;
      return Math.min(a.stage[1], b.stage[1]) <= stage && Math.max(a.stage[0], b.stage[0]) > stage;
    }).length;
    return Math.max(base, roundUp((busy + 1) * ROUTE_SPACING));
  };
}

function comesFirst(a: Cell, b: Cell): boolean {
  const rank = (cell: Cell) => Math.min(...cell.map((item) => item.rank));
  const index = (cell: Cell) => Math.min(...cell.map((item) => item.index));
  return rank(a) === rank(b) ? index(a) < index(b) : rank(a) < rank(b);
}

/** Pushes everything as far towards the start as the rules allow. */
function pack(rules: Rule[], count: number): number[] {
  const edges = Array.from({ length: count * 2 }, () => 0);
  // The number of passes is limited in case the rules contradict each other.
  for (let pass = 0; pass <= count * 2; pass += 1) {
    let moved = false;
    for (const { before, after, gap, exact } of rules) {
      if (edges[before] + gap > edges[after] + 0.01) {
        edges[after] = edges[before] + gap;
        moved = true;
      } else if (exact && edges[after] - gap > edges[before] + 0.01) {
        edges[before] = edges[after] - gap;
        moved = true;
      }
    }
    if (!moved) break;
  }
  return edges;
}

interface Wish {
  position: number;
  weight: number;
}

/** Where each edge would like to be: near what it connects to, and otherwise tightly packed. */
function wishes(
  model: LayoutModel,
  number: Map<Item, number>,
  axis: Axis,
  edges: Edges,
  packed: Edges,
): Wish[] {
  const now = edges[axis];
  const centre = (item: Item) => (now[number.get(item)!] + now[number.get(item)! + 1]) / 2;
  const pulls = new Map<Item, Wish[]>();
  const pull = (item: Item, towards: Item, weight: number) => {
    const list = pulls.get(item);
    const wish = { position: centre(towards), weight };
    if (list) list.push(wish);
    else pulls.set(item, [wish]);
  };
  for (const { from, to, shape } of model.links) {
    if (shape === 'corner' || (shape === 'along') === (axis === model.flowAxis)) continue;
    const weight = from.open || to.open ? 0.2 : 1;
    if (!from.open || !from.stage) pull(from, to, weight);
    if (!to.open || !to.stage) pull(to, from, weight);
  }

  return [...model.items.values()].flatMap((item) => {
    const i = number.get(item)!;
    const members = item.open
      ? model.children.get(item.id)!.filter((child) => !(child.fill && axis === model.flowAxis))
      : [];
    if (members.length > 0) {
      const lead = axis === 'y' ? HEADER : PADDING;
      const from = Math.min(...members.map((child) => now[number.get(child)!])) - lead;
      const to = Math.max(...members.map((child) => now[number.get(child)! + 1])) + PADDING;
      const target = pulls.get(item);
      if (!target)
        return [
          { position: from, weight: 0.1 },
          { position: to, weight: 0.1 },
        ];
      const middle = average(target) - (from + to) / 2;
      return [
        { position: from + middle, weight: 0.3 },
        { position: to + middle, weight: 0.3 },
      ];
    }
    const half = (now[i + 1] - now[i]) / 2;
    const home = { position: (packed[axis][i] + packed[axis][i + 1]) / 2, weight: 0.25 };
    const all = [...(pulls.get(item) ?? []), home];
    const weight = all.reduce((sum, wish) => sum + wish.weight, 0) / 2;
    return [
      { position: average(all) - half, weight },
      { position: average(all) + half, weight },
    ];
  });
}

function average(targets: Wish[]): number {
  const weight = targets.reduce((sum, wish) => sum + wish.weight, 0);
  return targets.reduce((sum, wish) => sum + wish.position * wish.weight, 0) / weight;
}

/** Moves every edge as close as possible to its wish without breaking a rule. */
function solve(rules: Rule[], wanted: Wish[]): { edges: number[]; valid: boolean } {
  const variables = wanted.map((wish) => new Variable(wish.position, wish.weight));
  const constraints = rules.map(
    ({ before, after, gap, exact }) =>
      new Constraint(variables[before], variables[after], gap, exact ?? false),
  );
  new Solver(variables, constraints).solve();
  const edges = variables.map((variable) => variable.position());
  const valid = rules.every(({ before, after, gap, exact }) => {
    const slack = edges[after] - edges[before] - gap;
    return slack > -0.5 && (!exact || slack < 0.5);
  });
  return { edges, valid };
}

/** Rules that make connected boxes exactly level where they already nearly are. */
function levelRules(
  model: LayoutModel,
  number: Map<Item, number>,
  axis: Axis,
  edges: number[],
): Rule[] {
  const rules: Rule[] = [];
  for (const { from, to, shape } of model.links) {
    if (shape === 'corner' || (shape === 'along') === (axis === model.flowAxis)) continue;
    if (from.open || to.open || from.fill || to.fill) continue;
    const a = number.get(from)!;
    const b = number.get(to)!;
    const sizes = [edges[a + 1] - edges[a], edges[b + 1] - edges[b]];
    const difference = edges[a] + sizes[0] / 2 - (edges[b] + sizes[1] / 2);
    if (Math.abs(difference) > SNAP) continue;
    const gap = Math.round((sizes[0] - sizes[1]) / 2 / GRID) * GRID;
    rules.push({ before: a, after: b, gap, exact: true });
  }
  return rules;
}
