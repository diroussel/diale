import { bordersOf, crosses, overlaps, runsAlong, segmentsOf } from './geometry.ts';
import type { Layout } from './types.ts';

export interface Quality {
  /** Pairs of connectors that cross, counted once for each crossing. */
  crossings: number;
  /** Connectors that run through a box they are not attached to. */
  throughBoxes: number;
  /** Pairs of connectors that run on top of each other. */
  sharedLines: number;
  /** Connectors that run along the edge of a group, where they are hard to see. */
  alongBorders: number;
  /** Boxes that overlap a neighbour. */
  overlappingBoxes: number;
  bends: number;
}

/** Measures how tidy a layout is. Useful in tests, or to compare routers. */
export function measureQuality(layout: Layout): Quality {
  const routes = layout.flows.map((flow) => segmentsOf(flow.points));
  const quality: Quality = {
    crossings: 0,
    throughBoxes: 0,
    sharedLines: 0,
    alongBorders: 0,
    overlappingBoxes: 0,
    bends: layout.flows.reduce((sum, flow) => sum + Math.max(0, flow.points.length - 2), 0),
  };
  layout.flows.forEach((flow, i) => {
    for (const system of layout.systems) {
      if (system.id === flow.from || system.id === flow.to) continue;
      if (routes[i].some((line) => overlaps(line, system, -1))) quality.throughBoxes += 1;
    }
    const borders = layout.groups.flatMap(bordersOf);
    if (routes[i].some((line) => borders.some((border) => runsAlong(line, border)))) {
      quality.alongBorders += 1;
    }
    for (let j = i + 1; j < routes.length; j += 1) {
      let shared = false;
      for (const a of routes[i]) {
        for (const b of routes[j]) {
          if (crosses(a, b)) quality.crossings += 1;
          shared ||= runsAlong(a, b);
        }
      }
      if (shared) quality.sharedLines += 1;
    }
  });
  const boxes = [...layout.systems, ...layout.groups];
  boxes.forEach((a, i) => {
    for (const b of boxes.slice(i + 1)) {
      if (a.parent === b.parent && overlaps(a, b)) quality.overlappingBoxes += 1;
    }
  });
  return quality;
}
