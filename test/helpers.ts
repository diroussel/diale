import type { Box, Layout, Router } from '../src/index.ts';
import { layoutDiagram, parseDiagram } from '../src/index.ts';
import type { LayoutOptions } from '../src/index.ts';

/** Joins the ends directly, so that tests of placement do not depend on a real router. */
export const directRouter: Router = {
  name: 'direct',
  route: ({ connections }) => connections.map(({ from, to }) => [from, to]),
};

export const layoutOf = (source: string, options: Partial<LayoutOptions> = {}): Layout =>
  layoutDiagram(parseDiagram(source), { router: directRouter, ...options });

export function boxOf(layout: Layout, id: string): Box {
  const box = [...layout.systems, ...layout.groups].find((item) => item.id === id);
  if (!box) throw new Error(`nothing called ${id} was drawn`);
  return box;
}

export const right = (box: Box) => box.x + box.width;
export const bottom = (box: Box) => box.y + box.height;
export const middleX = (box: Box) => box.x + box.width / 2;
export const middleY = (box: Box) => box.y + box.height / 2;
