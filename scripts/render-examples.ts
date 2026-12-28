// Draws every example. SVG and HTML files go in examples/output.
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import {
  layoutDiagram,
  measureQuality,
  parseDiagram,
  renderHtml,
  renderSvg,
} from '../src/index.ts';
import { createLibavoidRouter } from '../src/routers/libavoid.ts';

const examples = join(import.meta.dirname, '../examples');
const output = join(examples, 'output');
const router = await createLibavoidRouter();
await mkdir(output, { recursive: true });

const files = (await readdir(examples)).filter((file) => file.endsWith('.yaml'));
await Promise.all(
  files.map(async (file) => {
    const diagram = parseDiagram(await readFile(join(examples, file), 'utf8'));
    const layout = layoutDiagram(diagram, { router });
    const name = join(output, basename(file, '.yaml'));
    await writeFile(`${name}.svg`, renderSvg(layout));
    await writeFile(`${name}.html`, renderHtml(layout));
    console.log(file, measureQuality(layout));
  }),
);
