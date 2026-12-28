import { parseDocument } from 'yaml';
import { DiagramError } from './errors.ts';
import { isColor } from './render/theme.ts';
import type {
  Diagram,
  Direction,
  Flow,
  Group,
  PlaceRule,
  Props,
  PropValue,
  Range,
  StyleRule,
  System,
  View,
  Where,
} from './types.ts';

type Raw = Record<string, unknown>;

const DIRECTIONS: readonly string[] = ['right', 'left', 'down', 'up'];
const ENTRY_KEYS = ['label', 'in', 'stage', 'lane', 'rank', 'props'];
const SYSTEM_KEYS = [...ENTRY_KEYS, 'description', 'badge', 'shape'];

const isRecord = (value: unknown): value is Raw =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const isPropValue = (value: unknown): value is PropValue =>
  ['string', 'number', 'boolean'].includes(typeof value);

/** Reads typed values out of parsed YAML and collects a message for each problem. */
class Reader {
  readonly issues: string[] = [];

  fail(path: string, message: string): undefined {
    this.issues.push(`${path}: ${message}`);
    return undefined;
  }

  record(value: unknown, path: string, allowed?: readonly string[]): Raw {
    if (value === undefined || value === null) return {};
    if (!isRecord(value)) {
      this.fail(path, 'should be a set of named values');
      return {};
    }
    for (const key of Object.keys(value)) {
      if (allowed && !allowed.includes(key)) {
        this.fail(path, `unknown setting "${key}" (expected one of: ${allowed.join(', ')})`);
      }
    }
    return value;
  }

  list(value: unknown, path: string): unknown[] {
    if (value === undefined || value === null) return [];
    if (Array.isArray(value)) return value;
    this.fail(path, 'should be a list');
    return [];
  }

  text(value: unknown, path: string): string | undefined {
    if (value === undefined || value === null) return undefined;
    return isPropValue(value) ? String(value) : this.fail(path, 'should be text');
  }

  texts(value: unknown, path: string): string[] {
    const list = Array.isArray(value)
      ? value
      : value === undefined || value === null
        ? []
        : [value];
    return list.flatMap((item, i) => this.text(item, `${path}[${i}]`) ?? []);
  }

  flag(value: unknown, path: string): boolean | undefined {
    if (value === undefined) return undefined;
    return typeof value === 'boolean' ? value : this.fail(path, 'should be true or false');
  }

  number(value: unknown, path: string): number | undefined {
    if (value === undefined) return undefined;
    return Number.isFinite(value) ? (value as number) : this.fail(path, 'should be a number');
  }

  range(value: unknown, path: string): Range | undefined {
    if (value === undefined) return undefined;
    const [from, to] = Array.isArray(value) ? value : [value, value];
    if (Number.isInteger(from) && Number.isInteger(to) && from <= to) return [from, to];
    return this.fail(path, 'should be a whole number, or a pair such as [1, 2]');
  }

  oneOf<T extends string>(value: unknown, path: string, allowed: readonly string[]): T | undefined {
    if (value === undefined) return undefined;
    if (typeof value === 'string' && allowed.includes(value)) return value as T;
    return this.fail(path, `should be one of: ${allowed.join(', ')}`);
  }

  props(value: unknown, path: string): Props {
    const props: Props = {};
    for (const [key, item] of Object.entries(this.record(value, path))) {
      if (isPropValue(item)) props[key] = item;
      else this.fail(`${path}.${key}`, 'should be text, a number, or true or false');
    }
    return props;
  }

  where(value: unknown, path: string): Where {
    const where: Where = {};
    const entries = Object.entries(this.record(value, path));
    if (entries.length === 0) this.fail(path, 'needs at least one condition');
    for (const [key, item] of entries) {
      if (isPropValue(item) || (Array.isArray(item) && item.every(isPropValue))) where[key] = item;
      else this.fail(`${path}.${key}`, 'should be a value or a list of values');
    }
    return where;
  }
}

/** Drops keys whose value is undefined, so optional settings stay absent. */
function compact<T extends object>(value: T): T {
  return Object.fromEntries(Object.entries(value).filter(([, item]) => item !== undefined)) as T;
}

function readView(read: Reader, value: unknown, path: string): View {
  const raw = read.record(value, path, [
    'direction',
    'place',
    'style',
    'include',
    'exclude',
    'kinds',
    'collapse',
    'arrows',
  ]);
  const place = read.list(raw.place, `${path}.place`).map((item, i): PlaceRule => {
    const at = `${path}.place[${i}]`;
    const rule = read.record(item, at, ['where', 'stage', 'lane', 'rank']);
    return compact({
      where: read.where(rule.where, `${at}.where`),
      stage: read.range(rule.stage, `${at}.stage`),
      lane: read.range(rule.lane, `${at}.lane`),
      rank: read.number(rule.rank, `${at}.rank`),
    });
  });
  const style = read.list(raw.style, `${path}.style`).map((item, i): StyleRule => {
    const at = `${path}.style[${i}]`;
    const rule = read.record(item, at, ['where', 'color', 'dashed', 'legend']);
    const color = read.text(rule.color, `${at}.color`);
    if (color !== undefined && !isColor(color)) {
      read.fail(`${at}.color`, `"${color}" is not a palette name or a hex colour`);
    }
    return compact({
      where: read.where(rule.where, `${at}.where`),
      color,
      dashed: read.flag(rule.dashed, `${at}.dashed`),
      legend: read.text(rule.legend, `${at}.legend`),
    });
  });
  const wheres = (key: 'include' | 'exclude') =>
    raw[key] === undefined
      ? undefined
      : read.list(raw[key], `${path}.${key}`).map((w, i) => read.where(w, `${path}.${key}[${i}]`));
  return compact({
    direction: read.oneOf<Direction>(raw.direction, `${path}.direction`, DIRECTIONS) ?? 'right',
    place,
    style,
    include: wheres('include'),
    exclude: wheres('exclude'),
    kinds: raw.kinds === undefined ? undefined : read.texts(raw.kinds, `${path}.kinds`),
    collapse: read.texts(raw.collapse, `${path}.collapse`),
    arrows:
      read.oneOf<View['arrows']>(raw.arrows, `${path}.arrows`, ['data', 'initiator']) ?? 'data',
  });
}

/** Reads a diagram from YAML (or JSON) text. Throws a DiagramError that lists every problem. */
export function parseDiagram(source: string): Diagram {
  const document = parseDocument(source);
  if (document.errors.length > 0) {
    throw new DiagramError(document.errors.map((error) => error.message));
  }
  const read = new Reader();
  const root = read.record(document.toJS({ maxAliasCount: 100 }), 'diagram', [
    'title',
    'subtitle',
    'groups',
    'systems',
    'flows',
    'views',
  ]);

  const entry = (raw: Raw, id: string, path: string) =>
    compact({
      id,
      label: read.text(raw.label, `${path}.label`) ?? id,
      parent: read.text(raw.in, `${path}.in`) ?? null,
      stage: read.range(raw.stage, `${path}.stage`),
      lane: read.range(raw.lane, `${path}.lane`),
      rank: read.number(raw.rank, `${path}.rank`),
      props: read.props(raw.props, `${path}.props`),
    });

  const groups = new Map<string, Group>();
  for (const [id, value] of Object.entries(read.record(root.groups, 'groups'))) {
    const path = `groups.${id}`;
    groups.set(id, { type: 'group', ...entry(read.record(value, path, ENTRY_KEYS), id, path) });
  }

  const systems = new Map<string, System>();
  for (const [id, value] of Object.entries(read.record(root.systems, 'systems'))) {
    const path = `systems.${id}`;
    const raw = read.record(value, path, SYSTEM_KEYS);
    if (groups.has(id)) read.fail(path, 'a group already uses this id');
    systems.set(
      id,
      compact<System>({
        type: 'system',
        ...entry(raw, id, path),
        description: read.texts(raw.description, `${path}.description`),
        badge: read.text(raw.badge, `${path}.badge`),
        shape:
          read.oneOf<System['shape']>(raw.shape, `${path}.shape`, ['box', 'cylinder']) ?? 'box',
      }),
    );
  }

  const parentOf = (id: string) => (groups.get(id) ?? systems.get(id))?.parent ?? null;
  for (const item of [...groups.values(), ...systems.values()]) {
    const path = `${item.type}s.${item.id}`;
    if (item.parent !== null && !groups.has(item.parent)) {
      read.fail(`${path}.in`, `there is no group called "${item.parent}"`);
    }
    const seen = new Set([item.id]);
    for (let up = item.parent; up !== null; up = parentOf(up)) {
      if (up === item.id) read.fail(`${path}.in`, 'the group is inside itself');
      if (seen.has(up)) break;
      seen.add(up);
    }
  }

  const contains = (outer: string, inner: string) => {
    const seen = new Set<string>();
    for (let up = parentOf(inner); up !== null && !seen.has(up); up = parentOf(up)) {
      if (up === outer) return true;
      seen.add(up);
    }
    return false;
  };
  const flows = read.list(root.flows, 'flows').flatMap((value, i): Flow[] => {
    const path = `flows[${i}]`;
    const raw = read.record(value, path, [
      'from',
      'to',
      'kind',
      'label',
      'bidirectional',
      'initiator',
      'props',
    ]);
    const end = (key: 'from' | 'to') => {
      const id = read.text(raw[key], `${path}.${key}`);
      if (id === undefined) return read.fail(path, `needs "${key}"`);
      if (groups.has(id) || systems.has(id)) return id;
      return read.fail(`${path}.${key}`, `there is no system or group called "${id}"`);
    };
    const from = end('from');
    const to = end('to');
    if (from === undefined || to === undefined) return [];
    if (from === to) read.fail(path, `connects "${from}" to itself`);
    if (contains(from, to) || contains(to, from)) {
      read.fail(path, `connects "${from}" and "${to}", but one is inside the other`);
    }
    const initiator = read.text(raw.initiator, `${path}.initiator`);
    if (initiator !== undefined && initiator !== from && initiator !== to) {
      read.fail(`${path}.initiator`, `should be "${from}" or "${to}"`);
    }
    return [
      compact<Flow>({
        id: `flow-${i + 1}`,
        from,
        to,
        kind: read.text(raw.kind, `${path}.kind`) ?? 'data',
        label: read.text(raw.label, `${path}.label`),
        bidirectional: read.flag(raw.bidirectional, `${path}.bidirectional`) ?? false,
        initiator,
        props: read.props(raw.props, `${path}.props`),
      }),
    ];
  });

  const views = new Map<string, View>();
  for (const [name, value] of Object.entries(read.record(root.views, 'views'))) {
    const view = readView(read, value, `views.${name}`);
    for (const id of view.collapse) {
      if (!groups.has(id)) read.fail(`views.${name}.collapse`, `there is no group called "${id}"`);
    }
    views.set(name, view);
  }

  const diagram = compact<Diagram>({
    title: read.text(root.title, 'title') ?? '',
    subtitle: read.text(root.subtitle, 'subtitle'),
    groups,
    systems,
    flows,
    views,
  });
  if (groups.size + systems.size === 0) read.fail('diagram', 'has no systems or groups');
  if (read.issues.length > 0) throw new DiagramError(read.issues);
  return diagram;
}
