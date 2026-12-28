import type { ResolvedView, VisibleEntry, VisibleFlow } from '../view.ts';
import type { Box, Direction, Range } from '../types.ts';
import { textWidth, wrapText } from '../text.ts';

/** All sizes and gaps are multiples of this, so rounding to it never breaks an alignment. */
export const GRID = 4;
export const PADDING = 24;
export const HEADER = 40;
export const TITLE_SIZE = 15;
export const LABEL_SIZE = 13;
export const DETAIL_SIZE = 11;
export const LABEL_LINE = 16;
export const DETAIL_LINE = 14;
export const CYLINDER_CAP = 12;
export const FLOW_LABEL_SIZE = 11;
/** Space along the side of a box for each connector that meets it. */
export const PORT_PITCH = 20;
export const ROUTE_SPACING = 12;

export type Axis = 'x' | 'y';

/** How a flow runs: with the main flow, across it, or out along it and in across it. */
export type FlowShape = 'along' | 'across' | 'corner';

export interface Item {
  id: string;
  parent: string | null;
  entry: VisibleEntry;
  /** True when other items are drawn inside this one. */
  open: boolean;
  /** Undefined for items that form a band running along the flow. */
  stage?: Range;
  lane: Range;
  rank: number;
  /** Position in the diagram file, which settles anything still undecided. */
  index: number;
  width: number;
  height: number;
  /** Stretch along the flow to fill the group. */
  fill: boolean;
  label: string[];
  description: string[];
}

export interface Link {
  flow: VisibleFlow;
  from: Item;
  to: Item;
  /** The ancestors of each end that are neighbours in the same group. */
  fromSibling: Item;
  toSibling: Item;
  shape: FlowShape;
}

/** Items in the same place within a group, in drawing order. */
export type Cell = Item[];

export interface LayoutModel {
  direction: Direction;
  /** The axis that the main flow runs along, and whether stages increase along it. */
  flowAxis: Axis;
  forward: boolean;
  items: Map<string, Item>;
  children: Map<string | null, Item[]>;
  cells: Cell[];
  cellOf: Map<Item, Cell>;
  links: Link[];
}

export const crossAxis = (axis: Axis): Axis => (axis === 'x' ? 'y' : 'x');
/** The space taken by the title of an open group. */
export function titleBox(item: Item, box: Box): Box {
  const width = textWidth(item.entry.source.label, TITLE_SIZE, true);
  return { x: box.x + 12, y: box.y + 10, width: Math.ceil(width) + 8, height: 18 };
}

export const roundUp = (value: number, unit = GRID * 2) => Math.ceil(value / unit) * unit;
export const apart = (a: Range, b: Range) => a[1] < b[0] || b[1] < a[0];

export function buildModel(view: ResolvedView): LayoutModel {
  const { direction } = view;
  const flowAxis: Axis = direction === 'right' || direction === 'left' ? 'x' : 'y';
  const items = new Map<string, Item>();
  const children = new Map<string | null, Item[]>([[null, []]]);
  for (const entry of view.entries.values()) if (entry.open) children.set(entry.id, []);
  for (const entry of view.entries.values()) {
    const item: Item = {
      id: entry.id,
      parent: entry.parent,
      entry,
      open: entry.open,
      stage: entry.stage,
      lane: entry.lane ?? [0, 0],
      rank: entry.rank ?? Number.POSITIVE_INFINITY,
      index: items.size,
      fill: false,
      ...measure(entry),
    };
    items.set(item.id, item);
    children.get(item.parent)?.push(item);
  }
  // A group left with nothing to draw inside it is drawn as an ordinary box.
  for (const item of items.values()) {
    if (item.open && children.get(item.id)?.length === 0) {
      item.open = false;
      children.delete(item.id);
    }
  }

  const path = (item: Item): Item[] => {
    const parent = item.parent === null ? undefined : items.get(item.parent);
    return parent ? [...path(parent), item] : [item];
  };
  const links = view.flows.map((flow): Link => {
    const from = items.get(flow.from)!;
    const to = items.get(flow.to)!;
    const fromPath = path(from);
    const toPath = path(to);
    let depth = 0;
    while (fromPath[depth] === toPath[depth]) depth += 1;
    return {
      flow,
      from,
      to,
      fromSibling: fromPath[depth],
      toSibling: toPath[depth],
      shape: 'along',
    };
  });

  for (const siblings of children.values()) inferStages(siblings, items, links);
  for (const link of links) link.shape = shapeOf(link);

  const cells: Cell[] = [];
  const cellOf = new Map<Item, Cell>();
  for (const siblings of children.values()) {
    const places = Map.groupBy(siblings, (item) => `${item.stage ?? 'band'}/${item.lane}`);
    for (const cell of places.values()) {
      cell.sort((a, b) => compareRank(a, b) || a.index - b.index);
      cells.push(cell);
      for (const item of cell) cellOf.set(item, cell);
      const [only] = cell;
      only.fill = cell.length === 1 && !only.stage && only.parent !== null && siblings.length > 1;
    }
  }

  const model: LayoutModel = {
    direction,
    flowAxis,
    forward: direction === 'right' || direction === 'down',
    items,
    children,
    cells,
    cellOf,
    links,
  };
  makeRoomForConnectors(model);
  evenOutSizes(model);
  return model;
}

export const compareRank = (a: Item, b: Item) => (a.rank === b.rank ? 0 : a.rank - b.rank);

function measure(entry: VisibleEntry) {
  const { source } = entry;
  if (entry.open) return { width: 0, height: 0, label: [source.label], description: [] };
  const details = source.type === 'system' ? source.description : [];
  const label = wrapText(source.label, 136, LABEL_SIZE, true);
  const description = details.flatMap((line) => wrapText(line, 152, DETAIL_SIZE));
  const cap = source.type === 'system' && source.shape === 'cylinder' ? CYLINDER_CAP : 0;
  const text = Math.max(
    ...label.map((line) => textWidth(line, LABEL_SIZE, true)),
    ...description.map((line) => textWidth(line, DETAIL_SIZE)),
  );
  const lines = label.length * LABEL_LINE + description.length * DETAIL_LINE;
  return {
    width: roundUp(Math.max(88, text + 24)),
    height: roundUp(Math.max(40, lines + (description.length > 0 ? 24 : 20)) + cap),
    label,
    description,
  };
}

/** Fills in missing stages from the flows between neighbours: each one goes after its sources. */
function inferStages(siblings: Item[], items: Map<string, Item>, links: Link[]): void {
  if (siblings.length === 0) return;
  const parent = siblings[0].parent === null ? undefined : items.get(siblings[0].parent);
  const inBand = parent !== undefined && !parent.stage;
  const missing = new Set(
    siblings.filter((item) => !item.stage && item.entry.lane === undefined && !inBand),
  );
  if (missing.size === 0) return;

  const before = new Map<Item, Set<Item>>(siblings.map((item) => [item, new Set()]));
  const leadsTo = (from: Item, to: Item): boolean =>
    from === to || [...before.get(to)!].some((source) => leadsTo(from, source));
  for (const { fromSibling: from, toSibling: to } of links) {
    // Where flows form a loop, the ones listed first in the file set the order.
    if (before.has(from) && before.has(to) && !leadsTo(to, from)) before.get(to)!.add(from);
  }

  // List every item after all of its sources.
  const order = new Set<Item>();
  const visit = (item: Item) => {
    if (order.has(item)) return;
    before.get(item)!.forEach(visit);
    order.add(item);
  };
  siblings.forEach(visit);

  const declared = siblings.flatMap((item) => item.stage?.[0] ?? []);
  const first = declared.length > 0 ? Math.min(...declared) : 1;
  for (const item of order) {
    if (!missing.has(item)) continue;
    const sources = [...before.get(item)!].flatMap((source) => source.stage?.[1] ?? []);
    const stage = sources.length > 0 ? Math.max(...sources) + 1 : first;
    item.stage = [stage, stage];
  }
}

function shapeOf({ fromSibling: a, toSibling: b }: Link): FlowShape {
  const laneApart = apart(a.lane, b.lane);
  if (!a.stage && !b.stage) return laneApart ? 'across' : 'along';
  if (!a.stage || !b.stage || !apart(a.stage, b.stage)) return 'across';
  // At the top level a change of stage always reads as the main flow.
  return laneApart && a.parent !== null ? 'corner' : 'along';
}

/** Makes busy boxes long enough for every connector to have its own place to arrive. */
function makeRoomForConnectors(model: LayoutModel): void {
  const { flowAxis, items, links } = model;
  for (const item of items.values()) {
    if (item.open) continue;
    const counts = { alongIn: 0, alongOut: 0, across: 0 };
    for (const { from, to, shape } of links) {
      if (from === item) counts[shape === 'across' ? 'across' : 'alongOut'] += 1;
      if (to === item) counts[shape === 'along' ? 'alongIn' : 'across'] += 1;
    }
    const alongSide = (Math.max(counts.alongIn, counts.alongOut) + 1) * PORT_PITCH;
    const acrossSide = (counts.across + 1) * PORT_PITCH;
    const [height, width] = flowAxis === 'x' ? [alongSide, acrossSide] : [acrossSide, alongSide];
    item.height = roundUp(Math.max(item.height, height));
    item.width = roundUp(Math.max(item.width, width));
  }
}

/** Gives boxes in the same row or column the same height or width. */
function evenOutSizes({ cells, flowAxis }: LayoutModel): void {
  for (const cell of cells) {
    const boxes = cell.filter((item) => !item.open);
    const shared = (cell[0].stage !== undefined) === (flowAxis === 'x') ? 'width' : 'height';
    const size = Math.max(0, ...boxes.map((item) => item[shared]));
    for (const item of boxes) item[shared] = size;
  }
}
