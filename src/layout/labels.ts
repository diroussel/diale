import { overlaps, segmentsOf } from '../geometry.ts';
import { textWidth } from '../text.ts';
import type { Box, Point } from '../types.ts';
import { FLOW_LABEL_SIZE } from './model.ts';

const HEIGHT = 16;

/** Finds a spot for the text on each line, away from boxes, other text and other lines. */
export function placeLabels(
  labels: readonly (string | undefined)[],
  routes: readonly Point[][],
  avoid: readonly Box[],
): (Box | undefined)[] {
  const segments = routes.map(segmentsOf);
  const taken: Box[] = [];
  return labels.map((text, i) => {
    if (text === undefined) return undefined;
    const width = Math.ceil(textWidth(text, FLOW_LABEL_SIZE)) + 8;
    let best: { cost: number; box: Box } | undefined;
    for (const segment of segments[i]) {
      const flat = segment.width >= segment.height;
      const length = Math.max(segment.width, segment.height);
      for (const share of [0.5, 0.35, 0.65, 0.2, 0.8]) {
        const box = {
          x: segment.x + (flat ? segment.width * share : 0) - width / 2,
          y: segment.y + (flat ? 0 : segment.height * share) - HEIGHT / 2,
          width,
          height: HEIGHT,
        };
        const needed = flat ? width + 16 : HEIGHT + 16;
        const cost =
          [...avoid, ...taken].filter((other) => overlaps(box, other)).length * 1000 +
          segments.filter((other, j) => j !== i && other.some((line) => overlaps(box, line, 2)))
            .length *
            200 +
          Math.max(0, needed - length) * 5 +
          Math.abs(share - 0.5) * 40 +
          (flat ? 0 : 20);
        if (!best || cost < best.cost) best = { cost, box };
      }
    }
    if (best) taken.push(best.box);
    return best?.box;
  });
}
