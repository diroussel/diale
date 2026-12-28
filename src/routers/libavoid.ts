import { AvoidLib } from 'libavoid-js';
import type { Router, Side } from '../types.ts';

export interface LibavoidOptions {
  /** Where to load `libavoid.wasm` from. Needed in browsers when a bundler moves the file. */
  wasmUrl?: string;
}

/**
 * Loads the libavoid router, which gives the tidiest connectors.
 * It needs the optional package `libavoid-js`, which has an LGPL-2.1-or-later licence.
 */
export async function createLibavoidRouter(options: LibavoidOptions = {}): Promise<Router> {
  await AvoidLib.load(options.wasmUrl);
  const Avoid = AvoidLib.getInstance();
  const directions: Record<Side, number> = {
    left: Avoid.ConnDirFlag.ConnDirLeft,
    right: Avoid.ConnDirFlag.ConnDirRight,
    top: Avoid.ConnDirFlag.ConnDirUp,
    bottom: Avoid.ConnDirFlag.ConnDirDown,
  };

  return {
    name: 'libavoid',
    route({ obstacles, connections, spacing }) {
      const router = new Avoid.Router(Avoid.RouterFlag.OrthogonalRouting);
      try {
        router.setRoutingParameter(Avoid.RoutingParameter.shapeBufferDistance, 8);
        router.setRoutingParameter(Avoid.RoutingParameter.segmentPenalty, 50);
        router.setRoutingParameter(Avoid.RoutingParameter.crossingPenalty, 200);
        router.setRoutingParameter(Avoid.RoutingParameter.idealNudgingDistance, spacing);
        router.setRoutingOption(
          Avoid.RoutingOption.nudgeOrthogonalSegmentsConnectedToShapes,
          false,
        );
        for (const { x, y, width, height } of obstacles.values()) {
          router.addShape({ x, y, width, height });
        }
        const lines = connections.map(({ from, to }) =>
          router.addConnector(
            { x: from.x, y: from.y, directions: directions[from.side] },
            { x: to.x, y: to.y, directions: directions[to.side] },
          ),
        );
        router.processTransaction();
        return lines.map((line) => Array.from(line.displayRoute(), ({ x, y }) => ({ x, y })));
      } finally {
        router.delete();
      }
    },
  };
}
