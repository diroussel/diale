import {
  Curve,
  CurveFactory,
  Edge,
  FloatingPort,
  GeomEdge,
  GeomGraph,
  GeomNode,
  Graph,
  Node,
  Point as MsaglPoint,
  Polyline,
  routeRectilinearEdges,
} from '@msagl/core';
import type { CancelToken, ICurve } from '@msagl/core';
import type { Box, Point, RouteRequest, Router } from '../types.ts';

/** Clear space around boxes, largest first. MSAGL fails when these spaces overlap. */
const PADDINGS = [5, 3, 1];

/** Creates the MSAGL router. It needs the optional package `@msagl/core`, which is MIT licensed. */
export function createMsaglRouter(): Router {
  return {
    name: 'msagl',
    route(request) {
      let failure: unknown;
      for (const padding of PADDINGS) {
        try {
          return routeWith(request, padding);
        } catch (error) {
          failure = error;
        }
      }
      throw new Error('MSAGL could not route the connectors of this diagram', { cause: failure });
    },
  };
}

function routeWith({ obstacles, connections, spacing }: RouteRequest, padding: number): Point[][] {
  const graph = new Graph('diagram');
  const geometry = new GeomGraph(graph);
  // MSAGL's y axis points up, so every y value changes sign on the way in and out.
  const addBox = (id: string, box: Box) => {
    const node = new Node(id);
    graph.addNode(node);
    const centre = new MsaglPoint(box.x + box.width / 2, -(box.y + box.height / 2));
    const shape = CurveFactory.mkRectangleWithRoundedCorners(box.width, box.height, 0, 0, centre);
    new GeomNode(node).boundaryCurve = shape;
    return { node, shape: shape as ICurve };
  };
  const boxes = new Map(
    Array.from(obstacles, ([id, box]) => [id, addBox(`box:${id}`, box)] as const),
  );
  const points = new Map<string, ReturnType<typeof addBox>>();
  const attach = (boxId: string | undefined, { x, y }: Point) => {
    const key = `point:${x.toFixed(1)},${y.toFixed(1)}`;
    let owner = boxId === undefined ? points.get(key) : boxes.get(boxId);
    if (!owner) {
      owner = addBox(key, { x: x - 1, y: y - 1, width: 2, height: 2 });
      points.set(key, owner);
    }
    return { node: owner.node, port: new FloatingPort(owner.shape, new MsaglPoint(x, -y)) };
  };

  const edges = connections.map((connection) => {
    const from = attach(connection.fromBox, connection.from);
    const to = attach(connection.toBox, connection.to);
    const edge = new GeomEdge(new Edge(from.node, to.node));
    edge.sourcePort = from.port;
    edge.targetPort = to.port;
    return edge;
  });
  routeRectilinearEdges(geometry, edges, null as unknown as CancelToken, padding, 0, spacing);
  return edges.map((edge) => pointsOf(edge.curve));
}

function pointsOf(curve: ICurve | undefined): Point[] {
  if (!curve) return [];
  const flip = ({ x, y }: Point): Point => ({ x, y: -y });
  if (curve instanceof Polyline) return Array.from(curve, flip);
  const pieces = curve instanceof Curve ? (curve.segs as ICurve[]) : [curve];
  return pieces.flatMap(({ start, end }) => [flip(start), flip(end)]);
}
