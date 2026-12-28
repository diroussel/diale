/** The way the main flow runs across the page. */
export type Direction = 'right' | 'left' | 'down' | 'up';

export type PropValue = string | number | boolean;
export type Props = Record<string, PropValue>;

/** An inclusive range of stages or lanes. A single number `n` is held as `[n, n]`. */
export type Range = readonly [number, number];

/** Conditions on properties. All must hold; a list matches any of its values. */
export type Where = Record<string, PropValue | PropValue[]>;

export interface Entry {
  id: string;
  label: string;
  /** The group this entry sits in, or null at the top level. */
  parent: string | null;
  /** Position along the flow. */
  stage?: Range;
  /** Band across the flow: 0 is the main band, negative comes before it, positive after. */
  lane?: Range;
  /** Order among neighbours in the same place. Ties are solved for the fewest crossings. */
  rank?: number;
  props: Props;
}

export interface Group extends Entry {
  type: 'group';
}

export interface System extends Entry {
  type: 'system';
  description: string[];
  badge?: string;
  shape: 'box' | 'cylinder';
}

export interface Flow {
  id: string;
  from: string;
  to: string;
  kind: string;
  label?: string;
  bidirectional: boolean;
  /** The end that starts the conversation, when that differs from the direction of the data. */
  initiator?: string;
  props: Props;
}

export interface PlaceRule {
  where: Where;
  stage?: Range;
  lane?: Range;
  rank?: number;
}

export interface Style {
  /** A palette name such as `blue`, or a hex colour. */
  color?: string;
  dashed?: boolean;
}

export interface StyleRule extends Style {
  where: Where;
  /** When set, the rule appears in the key under the diagram with this text. */
  legend?: string;
}

export interface View {
  direction: Direction;
  place: PlaceRule[];
  style: StyleRule[];
  /** Show only systems that match one of these. */
  include?: Where[];
  /** Hide systems that match one of these. */
  exclude?: Where[];
  /** Show only these kinds of flow. */
  kinds?: string[];
  /** Groups to draw as a single box. */
  collapse: string[];
  /** Point arrows along the data, or from whoever starts the conversation. */
  arrows: 'data' | 'initiator';
}

export interface Diagram {
  title: string;
  subtitle?: string;
  groups: Map<string, Group>;
  systems: Map<string, System>;
  flows: Flow[];
  views: Map<string, View>;
}

export interface Point {
  x: number;
  y: number;
}

export interface Box extends Point {
  width: number;
  height: number;
}

export type Side = 'left' | 'right' | 'top' | 'bottom';

/** Where a connector meets a box, and the side of the box that it uses. */
export interface Port extends Point {
  side: Side;
}

export interface RouteRequest {
  /** Boxes that connectors must go around. Keys are ids. */
  obstacles: Map<string, Box>;
  connections: {
    id: string;
    /** The obstacle each end is attached to, or undefined for a free point. */
    fromBox?: string;
    toBox?: string;
    from: Port;
    to: Port;
  }[];
  /** Preferred distance between parallel connectors. */
  spacing: number;
}

/** Turns a routing request into one list of points per connection, in the same order. */
export interface Router {
  readonly name: string;
  route(request: RouteRequest): Point[][];
}

export interface PlacedSystem extends Box {
  id: string;
  label: string[];
  description: string[];
  badge?: string;
  shape: 'box' | 'cylinder';
  /** True when this box stands for a group that has been collapsed. */
  collapsed: boolean;
  parent: string | null;
  style: Style;
}

export interface PlacedGroup extends Box {
  id: string;
  label: string;
  parent: string | null;
  depth: number;
  style: Style;
}

export interface PlacedFlow {
  id: string;
  from: string;
  to: string;
  kind: string;
  points: Point[];
  arrowStart: boolean;
  arrowEnd: boolean;
  label?: { text: string; box: Box };
  /** How many flows of the model this line stands for. */
  count: number;
  style: Style;
}

export interface LegendEntry extends Style {
  text: string;
  /** Whether the entry explains boxes or lines. */
  mark: 'box' | 'line';
}

export interface Layout {
  title: string;
  subtitle?: string;
  direction: Direction;
  width: number;
  height: number;
  groups: PlacedGroup[];
  systems: PlacedSystem[];
  flows: PlacedFlow[];
  legend: LegendEntry[];
}
