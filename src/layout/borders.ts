import { bordersOf, crosses, overlaps, runsAlong, segmentsOf } from '../geometry.ts';
import type { Box, Point } from '../types.ts';

/**
 * Moves connectors off the edges of groups, where a line on top of the outline is hard to follow.
 * A line stays where it is when every spot nearby would touch a box or tangle with another line.
 */
export function clearBorders(
  routes: readonly Point[][],
  groups: readonly Box[],
  obstacles: readonly Box[],
  step: number,
): Point[][] {
  const borders = groups.flatMap(bordersOf);
  const result = [...routes];
  result.forEach((_, index) => {
    const others = result.flatMap((route, i) => (i === index ? [] : segmentsOf(route)));
    const crossings = (route: Point[]) =>
      segmentsOf(route).reduce(
        (sum, line) => sum + others.filter((other) => crosses(line, other)).length,
        0,
      );
    // The first and last parts are fixed to their boxes, so only the parts between can move.
    for (let i = 1; i < result[index].length - 2; i += 1) {
      const route = result[index];
      const [line] = segmentsOf([route[i], route[i + 1]]);
      if (!borders.some((border) => runsAlong(line, border))) continue;
      const axis = line.width > line.height ? 'y' : 'x';
      const allowed = crossings(route);
      const moved = [step, -step, step * 2, -step * 2]
        .map((by) =>
          route.map((point, j) =>
            j === i || j === i + 1 ? { ...point, [axis]: point[axis] + by } : point,
          ),
        )
        .find((candidate) => {
          // Moving a line also stretches or shrinks the parts on either side of it.
          const [before, middle, after] = segmentsOf(candidate.slice(i - 1, i + 3));
          return (
            !obstacles.some((box) => overlaps(middle, box, 4)) &&
            !borders.some((border) => runsAlong(middle, border)) &&
            ![before, middle, after].some((part) => others.some((o) => runsAlong(part, o))) &&
            crossings(candidate) <= allowed
          );
        });
      if (moved) result[index] = moved;
    }
  });
  return result;
}
