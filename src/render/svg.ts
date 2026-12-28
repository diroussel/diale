import { textWidth } from '../text.ts';
import type { Layout, PlacedFlow, PlacedGroup, PlacedSystem, Point } from '../types.ts';
import {
  CYLINDER_CAP,
  DETAIL_LINE,
  DETAIL_SIZE,
  FLOW_LABEL_SIZE,
  LABEL_LINE,
  LABEL_SIZE,
  TITLE_SIZE,
} from '../layout/model.ts';
import { THEMES, toneFor } from './theme.ts';
import type { Theme, ThemeName } from './theme.ts';

export interface RenderOptions {
  theme?: ThemeName;
  /** Leave out the title, for pages that show their own. */
  hideTitle?: boolean;
}

const MARGIN = 24;
const ARROW = 9;
const CORNER = 5;
export const FONT = 'Arial, Helvetica, "Liberation Sans", sans-serif';

const ESCAPES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};
export const escapeText = (text: string) => text.replace(/[&<>"']/g, (letter) => ESCAPES[letter]);
const round = (value: number) => String(Math.round(value * 10) / 10);

type Attributes = Record<string, string | number | undefined>;

function element(name: string, attributes: Attributes, content = ''): string {
  const list = Object.entries(attributes)
    .filter(([, value]) => value !== undefined)
    .map(([key, value]) => {
      const text = typeof value === 'number' ? round(value) : escapeText(String(value));
      return ` ${key}="${text}"`;
    })
    .join('');
  return content === '' ? `<${name}${list}/>` : `<${name}${list}>${content}</${name}>`;
}

const label = (text: string, attributes: Attributes) =>
  element('text', attributes, escapeText(text));

/** Draws a layout as an SVG image. The result needs no scripts, styles or fonts from elsewhere. */
export function renderSvg(layout: Layout, options: RenderOptions = {}): string {
  const theme = THEMES[options.theme ?? 'light'];
  const heading: string[] = [];
  let top = 0;
  if (!options.hideTitle && layout.title) {
    top += 28;
    heading.push(
      label(layout.title, { x: 0, y: 20, 'font-size': 22, 'font-weight': 700, fill: theme.text }),
    );
  }
  if (!options.hideTitle && layout.subtitle) {
    top += 22;
    heading.push(label(layout.subtitle, { x: 0, y: top - 6, 'font-size': 13, fill: theme.muted }));
  }
  if (top > 0) top += 16;

  const key = drawLegend(layout, theme);
  const headingWidth = options.hideTitle
    ? 0
    : Math.max(textWidth(layout.title, 22, true), textWidth(layout.subtitle ?? '', 13));
  const width = Math.max(layout.width, key.width, headingWidth) + MARGIN * 2;
  const bottom = top + layout.height + (key.width > 0 ? 24 : 0);
  const height = bottom + key.height + MARGIN * 2;

  const body = [
    ...heading,
    element(
      'g',
      { class: 'diale-diagram', transform: `translate(0 ${top})` },
      [
        ...layout.groups.map((group) => drawGroup(group, theme)),
        ...layout.flows.map((flow) => drawFlow(flow, theme)),
        ...layout.groups.map((group) => drawGroupTitle(group, theme)),
        ...layout.systems.map((system) => drawSystem(system, theme)),
        ...layout.flows.map((flow) => drawFlowLabel(flow, theme)),
      ].join('') || ' ',
    ),
    key.width > 0
      ? element('g', { class: 'diale-legend', transform: `translate(0 ${bottom})` }, key.svg)
      : '',
  ];
  return element(
    'svg',
    {
      xmlns: 'http://www.w3.org/2000/svg',
      class: 'diale',
      role: 'img',
      'aria-label': layout.title || 'Diagram',
      viewBox: `${-MARGIN} ${-MARGIN} ${round(width)} ${round(height)}`,
      width,
      height,
      'font-family': FONT,
    },
    element('rect', {
      class: 'diale-background',
      x: -MARGIN,
      y: -MARGIN,
      width,
      height,
      fill: theme.background,
    }) + body.join(''),
  );
}

function drawGroup(group: PlacedGroup, theme: Theme): string {
  const tone = toneFor(theme, group.style.color);
  const { x, y, width, height } = group;
  return element(
    'g',
    { class: 'diale-group', 'data-id': group.id },
    element('rect', {
      x,
      y,
      width,
      height,
      rx: 6,
      fill: tone.tint,
      stroke: tone.line,
      'stroke-width': 1,
      'stroke-dasharray': group.style.dashed ? '5 4' : undefined,
    }),
  );
}

/** Titles go on top of the connectors, with an edge in the background colour to stay readable. */
function drawGroupTitle(group: PlacedGroup, theme: Theme): string {
  const tone = toneFor(theme, group.style.color);
  return label(group.label, {
    class: 'diale-group-title',
    'data-id': group.id,
    x: group.x + 16,
    y: group.y + 25,
    'font-size': TITLE_SIZE,
    'font-weight': 700,
    fill: tone.line,
    stroke: tone.tint,
    'stroke-width': 5,
    'stroke-linejoin': 'round',
    'paint-order': 'stroke',
  });
}

function drawSystem(system: PlacedSystem, theme: Theme): string {
  const tone = toneFor(theme, system.style.color);
  const { x, y, width, height } = system;
  const paint = {
    fill: tone.fill,
    stroke: tone.line,
    'stroke-width': 1.3,
    'stroke-dasharray': system.style.dashed ? '4 3' : undefined,
  };
  const parts: string[] = [];
  let cap = 0;
  if (system.shape === 'cylinder') {
    cap = CYLINDER_CAP;
    const curve = `${round(width / 2)} ${cap / 2} 0 0`;
    const [left, right] = [round(x), round(x + width)];
    const [upper, lower] = [round(y + cap / 2), round(y + height - cap / 2)];
    parts.push(
      element('path', {
        d: `M${left} ${upper}A${curve} 1 ${right} ${upper}V${lower}A${curve} 1 ${left} ${lower}Z`,
        ...paint,
      }),
      element('path', {
        d: `M${left} ${upper}A${curve} 0 ${right} ${upper}`,
        ...paint,
        fill: 'none',
      }),
    );
  } else {
    // A second outline behind the box shows that there is more inside.
    if (system.collapsed) {
      parts.push(element('rect', { x: x + 4, y: y + 4, width, height, rx: 4, ...paint }));
    }
    parts.push(element('rect', { x, y, width, height, rx: 4, ...paint }));
  }

  const lines = system.label.length * LABEL_LINE;
  const details = system.description.length * DETAIL_LINE;
  const gap = details > 0 ? 3 : 0;
  let baseline = y + cap / 2 + (height - lines - details - gap) / 2 + 12;
  const centre = { x: x + width / 2, 'text-anchor': 'middle' };
  for (const line of system.label) {
    parts.push(
      label(line, {
        ...centre,
        y: baseline,
        'font-size': LABEL_SIZE,
        'font-weight': 700,
        fill: theme.text,
      }),
    );
    baseline += LABEL_LINE;
  }
  baseline += gap - 2;
  for (const line of system.description) {
    parts.push(
      label(line, { ...centre, y: baseline, 'font-size': DETAIL_SIZE, fill: theme.muted }),
    );
    baseline += DETAIL_LINE;
  }
  if (system.badge !== undefined) {
    const badge = Math.ceil(textWidth(system.badge, 9, true)) + 10;
    const left = x + width - badge - 6;
    parts.push(
      element('rect', { x: left, y: y - 7, width: badge, height: 14, rx: 3, fill: tone.line }),
      label(system.badge, {
        x: left + badge / 2,
        y: y + 3.2,
        'text-anchor': 'middle',
        'font-size': 9,
        'font-weight': 700,
        fill: theme.background,
      }),
    );
  }
  return element(
    'g',
    {
      class: `diale-system${system.collapsed ? ' diale-collapsed' : ''}`,
      'data-id': system.id,
    },
    parts.join(''),
  );
}

function drawFlow(flow: PlacedFlow, theme: Theme): string {
  const color = flow.style.color ? toneFor(theme, flow.style.color).line : theme.connector;
  const points = flow.points.map(({ x, y }) => ({ x, y }));
  const arrows: string[] = [];
  if (flow.arrowEnd) arrows.push(arrowAt(points, color));
  if (flow.arrowStart) {
    points.reverse();
    arrows.push(arrowAt(points, color));
    points.reverse();
  }
  return element(
    'g',
    {
      class: 'diale-flow',
      'data-id': flow.id,
      'data-from': flow.from,
      'data-to': flow.to,
      'data-kind': flow.kind,
    },
    element('path', {
      d: roundedPath(points),
      fill: 'none',
      stroke: color,
      'stroke-width': flow.count > 1 ? 2.4 : 1.6,
      'stroke-dasharray': flow.style.dashed ? '5 4' : undefined,
    }) + arrows.join(''),
  );
}

/** Draws an arrowhead at the last point, and shortens the line so it stops inside the head. */
function arrowAt(points: Point[], color: string): string {
  const tip = points[points.length - 1];
  const before = points[points.length - 2];
  const length = Math.hypot(tip.x - before.x, tip.y - before.y) || 1;
  const step = { x: (tip.x - before.x) / length, y: (tip.y - before.y) / length };
  const size = Math.min(ARROW, length);
  const base = { x: tip.x - step.x * size, y: tip.y - step.y * size };
  const half = size * 0.45;
  points[points.length - 1] = { x: tip.x - step.x * size * 0.7, y: tip.y - step.y * size * 0.7 };
  const corners = [
    tip,
    { x: base.x - step.y * half, y: base.y + step.x * half },
    { x: base.x + step.y * half, y: base.y - step.x * half },
  ];
  const d = `M${corners.map(({ x, y }) => `${round(x)} ${round(y)}`).join('L')}Z`;
  return element('path', { class: 'diale-arrow', d, fill: color });
}

function roundedPath(points: readonly Point[]): string {
  const at = ({ x, y }: Point) => `${round(x)} ${round(y)}`;
  let path = `M${at(points[0])}`;
  for (let i = 1; i < points.length - 1; i += 1) {
    const [before, corner, after] = [points[i - 1], points[i], points[i + 1]];
    const towards = (end: Point): Point => {
      const length = Math.hypot(end.x - corner.x, end.y - corner.y) || 1;
      const radius = Math.min(CORNER, length / 2);
      return {
        x: corner.x + ((end.x - corner.x) / length) * radius,
        y: corner.y + ((end.y - corner.y) / length) * radius,
      };
    };
    path += `L${at(towards(before))}Q${at(corner)} ${at(towards(after))}`;
  }
  return `${path}L${at(points[points.length - 1])}`;
}

function drawFlowLabel(flow: PlacedFlow, theme: Theme): string {
  if (!flow.label) return '';
  const { text, box } = flow.label;
  return element(
    'g',
    { class: 'diale-flow-label', 'data-id': flow.id },
    element('rect', { ...box, rx: 3, fill: theme.background, 'fill-opacity': 0.92 }) +
      label(text, {
        x: box.x + box.width / 2,
        y: box.y + 12,
        'text-anchor': 'middle',
        'font-size': FLOW_LABEL_SIZE,
        fill: theme.muted,
      }),
  );
}

function drawLegend({ legend }: Layout, theme: Theme) {
  let x = 0;
  const parts = legend.map(({ text, mark, color, dashed }) => {
    const tone = toneFor(theme, color);
    const line = {
      d: `M${round(x)} 8H${round(x + 24)}`,
      stroke: color ? tone.line : theme.connector,
      'stroke-width': 1.6,
      'stroke-dasharray': dashed ? '5 4' : undefined,
    };
    const box = element('rect', {
      x,
      y: 1,
      width: 24,
      height: 14,
      rx: 3,
      fill: tone.fill,
      stroke: tone.line,
      'stroke-width': 1.3,
      'stroke-dasharray': dashed ? '4 3' : undefined,
    });
    const swatch =
      (mark === 'line' ? element('path', line) : box) +
      label(text, { x: x + 32, y: 12, 'font-size': 12, fill: theme.muted });
    x += 32 + textWidth(text, 12) + 24;
    return swatch;
  });
  return { svg: parts.join(''), width: Math.max(0, x - 24), height: parts.length > 0 ? 16 : 0 };
}
