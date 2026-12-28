import type { Box, Point } from './types.ts';

export const overlaps = (a: Box, b: Box, margin = 0): boolean =>
  a.x < b.x + b.width + margin &&
  b.x < a.x + a.width + margin &&
  a.y < b.y + b.height + margin &&
  b.y < a.y + a.height + margin;

/** The straight pieces of a route, each as a box with no width or no height. */
export function segmentsOf(points: readonly Point[]): Box[] {
  return points.slice(1).map((point, i) => ({
    x: Math.min(point.x, points[i].x),
    y: Math.min(point.y, points[i].y),
    width: Math.abs(point.x - points[i].x),
    height: Math.abs(point.y - points[i].y),
  }));
}

/** Removes repeated points and points in the middle of a straight run. */
export function simplify(points: readonly Point[]): Point[] {
  const result: Point[] = [];
  for (const point of points) {
    const last = result.at(-1);
    const previous = result.at(-2);
    if (last && Math.abs(last.x - point.x) < 0.5 && Math.abs(last.y - point.y) < 0.5) continue;
    const straight =
      last &&
      previous &&
      ((Math.abs(previous.x - last.x) < 0.5 && Math.abs(last.x - point.x) < 0.5) ||
        (Math.abs(previous.y - last.y) < 0.5 && Math.abs(last.y - point.y) < 0.5));
    if (straight) result.pop();
    result.push({ x: point.x, y: point.y });
  }
  return result;
}

/** Replaces any slanted piece with a right angle. */
export function squareOff(points: readonly Point[], startsAcross: boolean): Point[] {
  const result: Point[] = [];
  for (const point of points) {
    const last = result.at(-1);
    if (last && Math.abs(last.x - point.x) >= 0.5 && Math.abs(last.y - point.y) >= 0.5) {
      const across = result.length > 1 ? result.at(-2)!.x === last.x : startsAcross;
      result.push(across ? { x: point.x, y: last.y } : { x: last.x, y: point.y });
    }
    result.push(point);
  }
  return result;
}

const isFlat = (line: Box) => line.width > line.height;

/** Whether an upright and a flat line cross. Lines that only touch do not count. */
export function crosses(a: Box, b: Box): boolean {
  if (isFlat(a) === isFlat(b)) return false;
  const [flat, upright] = isFlat(a) ? [a, b] : [b, a];
  return (
    upright.x > flat.x + 0.5 &&
    upright.x < flat.x + flat.width - 0.5 &&
    flat.y > upright.y + 0.5 &&
    flat.y < upright.y + upright.height - 0.5
  );
}

/** Whether two lines lie on top of each other for some distance. */
export function runsAlong(a: Box, b: Box): boolean {
  if (isFlat(a) !== isFlat(b)) return false;
  const [distance, start, end] = isFlat(a)
    ? [a.y - b.y, Math.max(a.x, b.x), Math.min(a.x + a.width, b.x + b.width)]
    : [a.x - b.x, Math.max(a.y, b.y), Math.min(a.y + a.height, b.y + b.height)];
  return Math.abs(distance) < 2 && end - start > 3;
}

/** The four edges of a box, as lines. */
export function bordersOf({ x, y, width, height }: Box): Box[] {
  return [
    { x, y, width, height: 0 },
    { x, y: y + height, width, height: 0 },
    { x, y, width: 0, height },
    { x: x + width, y, width: 0, height },
  ];
}
