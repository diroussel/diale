import type { Diagram, Layout, PlacedFlow, PlacedGroup, PlacedSystem, Router } from '../types.ts';
import { resolveView } from '../view.ts';
import type { ViewOptions } from '../view.ts';
import { placeLabels } from './labels.ts';
import { buildModel, titleBox } from './model.ts';
import type { Item } from './model.ts';
import { solveOrder } from './order.ts';
import { place } from './place.ts';
import { choosePorts } from './ports.ts';
import { routeLinks } from './route.ts';

export interface LayoutOptions extends ViewOptions {
  router: Router;
}

/** Works out where everything goes. The same diagram and options always give the same layout. */
export function layoutDiagram(diagram: Diagram, options: LayoutOptions): Layout {
  const { router, ...viewOptions } = options;
  const view = resolveView(diagram, viewOptions);
  const base = {
    title: diagram.title,
    subtitle: diagram.subtitle,
    direction: view.direction,
    legend: view.legend,
  };
  if (view.entries.size === 0) {
    return { ...base, width: 0, height: 0, groups: [], systems: [], flows: [] };
  }

  const model = buildModel(view);
  solveOrder(model);
  const boxes = place(model, { rounds: 25, snap: true });
  const ends = choosePorts(model, boxes);
  const routes = routeLinks(model, boxes, ends, router);

  const depth = (item: Item): number =>
    item.parent === null ? 0 : depth(model.items.get(item.parent)!) + 1;
  const groups: PlacedGroup[] = [];
  const systems: PlacedSystem[] = [];
  for (const item of model.items.values()) {
    const { source, style } = item.entry;
    const shared = { id: item.id, parent: item.parent, style, ...boxes.get(item.id)! };
    if (item.open) {
      groups.push({ ...shared, label: source.label, depth: depth(item) });
    } else {
      systems.push({
        ...shared,
        label: item.label,
        description: item.description,
        badge: source.type === 'system' ? source.badge : undefined,
        shape: source.type === 'system' ? source.shape : 'box',
        collapsed: source.type === 'group',
      });
    }
  }
  groups.sort((a, b) => a.depth - b.depth);

  const titles = groups.map((group) => titleBox(model.items.get(group.id)!, group));
  const labels = placeLabels(
    model.links.map((link) => link.flow.label),
    routes,
    [...systems, ...titles],
  );
  const flows = model.links.map(({ flow }, i): PlacedFlow => {
    const { label: text, ...rest } = flow;
    const box = labels[i];
    return {
      ...rest,
      points: routes[i],
      label: text !== undefined && box ? { text, box } : undefined,
    };
  });

  // Connectors may run outside the outermost boxes, so shift everything back into view.
  const everything = [
    ...boxes.values(),
    ...labels.filter((box) => box !== undefined),
    ...routes.flat().map((point) => ({ ...point, width: 0, height: 0 })),
  ];
  const left = Math.min(...everything.map((box) => box.x));
  const top = Math.min(...everything.map((box) => box.y));
  const move = <T extends { x: number; y: number }>(thing: T): T => ({
    ...thing,
    x: thing.x - left,
    y: thing.y - top,
  });
  return {
    ...base,
    width: Math.max(...everything.map((box) => box.x + box.width)) - left,
    height: Math.max(...everything.map((box) => box.y + box.height)) - top,
    groups: groups.map(move),
    systems: systems.map(move),
    flows: flows.map((flow) => ({
      ...flow,
      points: flow.points.map(move),
      label: flow.label && { ...flow.label, box: move(flow.label.box) },
    })),
  };
}
