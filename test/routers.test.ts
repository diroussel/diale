import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { layoutDiagram, measureQuality, parseDiagram } from '../src/index.ts';
import { createLibavoidRouter } from '../src/routers/libavoid.ts';
import { createMsaglRouter } from '../src/routers/msagl.ts';

const folder = join(import.meta.dirname, '../examples');
const examples = readdirSync(folder)
  .filter((file) => file.endsWith('.yaml'))
  .map((file) => ({ file, diagram: parseDiagram(readFileSync(join(folder, file), 'utf8')) }));

const routers = [await createLibavoidRouter(), createMsaglRouter()];

for (const router of routers) {
  describe(`${router.name} on the examples`, () => {
    for (const { file, diagram } of examples) {
      for (const direction of ['right', 'left', 'down', 'up'] as const) {
        it(`draws ${file} cleanly, flowing ${direction}`, () => {
          const layout = layoutDiagram(diagram, { router, direction });
          const quality = measureQuality(layout);
          assert.equal(quality.throughBoxes, 0, 'lines run through boxes');
          assert.equal(quality.sharedLines, 0, 'lines run on top of each other');
          assert.equal(quality.alongBorders, 0, 'lines run along the edge of a group');
          assert.equal(quality.overlappingBoxes, 0, 'boxes overlap');
          assert.ok(quality.crossings <= 2, `${quality.crossings} crossings`);
          for (const { points } of layout.flows) {
            const bent = points
              .slice(1)
              .filter(
                (p, i) => Math.abs(p.x - points[i].x) > 0.5 && Math.abs(p.y - points[i].y) > 0.5,
              );
            assert.equal(bent.length, 0, 'lines are not all horizontal or vertical');
          }
        });
      }
    }
  });
}
