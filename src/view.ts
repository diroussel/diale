import { DiagramError } from './errors.ts';
import type {
  Diagram,
  Direction,
  Flow,
  Group,
  LegendEntry,
  Props,
  Range,
  Style,
  StyleRule,
  System,
  View,
  Where,
} from './types.ts';

/** Settings that adjust a view, for example from a dashboard. Each one replaces the view's own. */
export interface ViewOptions extends Partial<
  Pick<View, 'direction' | 'include' | 'exclude' | 'kinds' | 'arrows'>
> {
  /** The name of a view in the diagram. Defaults to the first one. */
  view?: string;
  /** Groups to draw as a single box. */
  collapse?: Iterable<string>;
}

/** An entry that will be drawn, after the view's rules have been applied. */
export interface VisibleEntry {
  id: string;
  parent: string | null;
  source: Group | System;
  /** True for a group whose members are drawn inside it. */
  open: boolean;
  stage?: Range;
  lane?: Range;
  rank?: number;
  style: Style;
}

export interface VisibleFlow {
  id: string;
  from: string;
  to: string;
  kind: string;
  label?: string;
  arrowStart: boolean;
  arrowEnd: boolean;
  count: number;
  style: Style;
}

export interface ResolvedView {
  direction: Direction;
  entries: Map<string, VisibleEntry>;
  flows: VisibleFlow[];
  legend: LegendEntry[];
}

const DEFAULT_VIEW: View = {
  direction: 'right',
  place: [],
  style: [],
  collapse: [],
  arrows: 'data',
};

function matches(props: Props, where: Where): boolean {
  return Object.entries(where).every(([key, wanted]) =>
    Array.isArray(wanted) ? wanted.includes(props[key]) : props[key] === wanted,
  );
}

function styleFor(props: Props, rules: readonly StyleRule[]): Style {
  const style: Style = {};
  for (const rule of rules) {
    if (!matches(props, rule.where)) continue;
    if (rule.color !== undefined) style.color = rule.color;
    if (rule.dashed !== undefined) style.dashed = rule.dashed;
  }
  return style;
}

/** Works out what to draw: applies filters, collapsed groups, placement rules and styles. */
export function resolveView(diagram: Diagram, options: ViewOptions = {}): ResolvedView {
  const { groups, systems } = diagram;
  if (options.view !== undefined && !diagram.views.has(options.view)) {
    throw new DiagramError([`there is no view called "${options.view}"`]);
  }
  const base =
    (options.view === undefined
      ? diagram.views.values().next().value
      : diagram.views.get(options.view)) ?? DEFAULT_VIEW;
  const view: View = {
    ...base,
    direction: options.direction ?? base.direction,
    include: options.include ?? base.include,
    exclude: options.exclude ?? base.exclude,
    kinds: options.kinds ?? base.kinds,
    arrows: options.arrows ?? base.arrows,
    collapse: options.collapse ? [...options.collapse] : base.collapse,
  };
  const collapsed = new Set(view.collapse);

  const ancestors = (id: string): Group[] => {
    const path: Group[] = [];
    let up = (groups.get(id) ?? systems.get(id))?.parent;
    while (up) {
      const group = groups.get(up);
      if (!group) break;
      path.unshift(group);
      up = group.parent;
    }
    return path;
  };

  // Filters see the properties of the enclosing groups too, so "all of primary care" just works.
  const allProps = (system: System): Props =>
    Object.assign({}, ...ancestors(system.id).map((group) => group.props), system.props);
  const kept = [...systems.values()].filter((system) => {
    const props = allProps(system);
    if (view.include && !view.include.some((where) => matches(props, where))) return false;
    return !view.exclude?.some((where) => matches(props, where));
  });

  const filled = new Set(kept.flatMap((system) => ancestors(system.id).map((group) => group.id)));
  const everFilled = new Set(
    [...systems.keys()].flatMap((id) => ancestors(id).map((group) => group.id)),
  );
  const keptGroups = [...groups.values()].filter(
    (group) => filled.has(group.id) || !everFilled.has(group.id),
  );

  /** The box that stands for an entry: itself, or the outermost collapsed group around it. */
  const standIn = (id: string) => ancestors(id).find((group) => collapsed.has(group.id))?.id ?? id;

  const entries = new Map<string, VisibleEntry>();
  for (const source of [...keptGroups, ...kept]) {
    if (standIn(source.id) !== source.id) continue;
    const rule = view.place.filter((place) => matches(source.props, place.where));
    const placed = {
      stage: source.stage ?? rule.find((place) => place.stage)?.stage,
      lane: source.lane ?? rule.find((place) => place.lane)?.lane,
      rank: source.rank ?? rule.find((place) => place.rank !== undefined)?.rank,
    };
    entries.set(source.id, {
      id: source.id,
      parent: source.parent,
      source,
      open: source.type === 'group' && !collapsed.has(source.id),
      ...placed,
      style: styleFor(source.props, view.style),
    });
  }

  const flows: VisibleFlow[] = [];
  const bundles = new Map<string, VisibleFlow>();
  for (const flow of diagram.flows) {
    if (view.kinds && !view.kinds.includes(flow.kind)) continue;
    const from = standIn(flow.from);
    const to = standIn(flow.to);
    if (from === to || !entries.has(from) || !entries.has(to)) continue;
    const drawn: VisibleFlow = {
      id: flow.id,
      from,
      to,
      kind: flow.kind,
      label: flow.label,
      ...arrowsFor(flow, view.arrows),
      count: 1,
      style: styleFor({ ...flow.props, kind: flow.kind }, view.style),
    };
    if (from === flow.from && to === flow.to) {
      flows.push(drawn);
      continue;
    }
    // Lines that only look the same because a group is collapsed are drawn once.
    const reversed = bundles.get(`${flow.kind}|${to}|${from}`);
    const existing = bundles.get(`${flow.kind}|${from}|${to}`) ?? reversed;
    if (!existing) {
      bundles.set(`${flow.kind}|${from}|${to}`, drawn);
      flows.push(drawn);
      continue;
    }
    existing.count += 1;
    existing.arrowEnd ||= reversed ? drawn.arrowStart : drawn.arrowEnd;
    existing.arrowStart ||= reversed ? drawn.arrowEnd : drawn.arrowStart;
    if (existing.label !== drawn.label) existing.label = undefined;
    if (!drawn.style.dashed) existing.style = { ...existing.style, dashed: false };
  }

  const legend = view.style.flatMap(({ legend: text, where, color, dashed }): LegendEntry[] =>
    text === undefined ? [] : [{ text, mark: 'kind' in where ? 'line' : 'box', color, dashed }],
  );
  return { direction: view.direction, entries, flows, legend };
}

function arrowsFor(flow: Flow, arrows: View['arrows']) {
  if (arrows === 'initiator' && flow.initiator !== undefined) {
    return { arrowStart: flow.initiator === flow.to, arrowEnd: flow.initiator === flow.from };
  }
  return { arrowStart: flow.bidirectional, arrowEnd: true };
}
