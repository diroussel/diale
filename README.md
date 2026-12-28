# diale

Diale (short for **dia**gram **l**ayout **e**ngine) draws tidy architecture diagrams from a YAML file. You say which stage of the flow each system belongs to, and it works out the coordinates.

![Santa's workshop, drawn by diale](examples/output/santas-workshop.svg)

- One clear direction of flow: right, left, down or up.
- Groups inside groups, with bands above and below the main flow.
- Boxes that line up on a grid, and square connectors that go around things.
- Ordering that keeps line crossings to a minimum, unless you set the order yourself.
- Filters, collapsed groups and colour rules, all driven by properties that you choose.
- Output as SVG or a web page, with no scripts and nothing to load.

There are more pictures in [examples](examples).

## Install

```sh
pnpm add diale libavoid-js
```

Diale is an ES module. It needs Node 26 or later, or a current browser with a bundler such as Vite. The JavaScript in the package targets ES2025.

The TypeScript source is in the package too. To have your bundler compile diale itself, for example to target older browsers, turn on the `source` condition. In Vite:

```ts
import { defaultClientConditions, defineConfig } from 'vite';

export default defineConfig({
  resolve: { conditions: ['source', ...defaultClientConditions] },
});
```

## Use

```ts
import { readFile, writeFile } from 'node:fs/promises';
import { layoutDiagram, parseDiagram, renderHtml } from 'diale';
import { createLibavoidRouter } from 'diale/routers/libavoid';

const diagram = parseDiagram(await readFile('smart-home.yaml', 'utf8'));
const router = await createLibavoidRouter();
const layout = layoutDiagram(diagram, { router });

await writeFile('smart-home.html', renderHtml(layout));
```

## Choose a router

The router draws the connectors once the boxes are in place. Install the one you want:

| Import | Package to install | Licence of that package | Notes |
| --- | --- | --- | --- |
| `diale/routers/libavoid` | `libavoid-js` | LGPL-2.1-or-later | The tidiest lines. Uses WebAssembly. |
| `diale/routers/msagl` | `@msagl/core` | MIT | Plain JavaScript. Sometimes has a few more crossings. |

```ts
import { createMsaglRouter } from 'diale/routers/msagl';

const router = createMsaglRouter();
```

With a bundler, tell the libavoid router where the `libavoid.wasm` file ended up: `createLibavoidRouter({ wasmUrl })`.

You can also write your own router. It is an object with a `name` and a `route` function, described by the `Router` type.

## Write a diagram

```yaml
title: Toast
groups:
  kitchen: { label: Kitchen, props: { area: main } }
systems:
  bread: { label: Bread bin, in: kitchen, stage: 1 }
  toaster: { label: Toaster, description: Four slots, in: kitchen, stage: 2 }
  timer: { label: Timer, props: { status: planned } }
flows:
  - { from: bread, to: toaster, label: Slices }
  - { from: timer, to: toaster, kind: control }
views:
  overview:
    direction: right
    place:
      - { where: { area: main }, stage: 1 }
      - { where: { status: planned }, lane: -1 }
    style:
      - { where: { area: main }, color: blue }
      - { where: { status: planned }, dashed: true, legend: Planned }
```

### Systems and groups

Each one has an id, and any of these settings:

| Setting | Meaning |
| --- | --- |
| `label` | The name to show. Defaults to the id. |
| `in` | The group that holds it. |
| `stage` | Position along the flow, as a whole number. `[1, 2]` covers two stages. |
| `lane` | Band across the flow. 0 is the main band, negative numbers come before it, positive after. |
| `rank` | Order among neighbours in the same place, lowest first. |
| `props` | Any properties you like, for rules and filters to use. |

Systems can also have a `description` (text, or a list of lines), a `badge`, and a `shape` (`box` or `cylinder`).

Stages count within the enclosing group, so each group starts again at 1. A missing stage is worked out from the flows. When ranks are equal or missing, diale picks the order with the fewest crossings that it can find. Groups in the bands beside the main flow do not need stages.

### Flows

| Setting | Meaning |
| --- | --- |
| `from`, `to` | Ids of systems or whole groups. |
| `label` | Text to show on the line. |
| `kind` | Any word, such as `data` or `control`. Defaults to `data`. |
| `bidirectional` | Set to `true` for an arrow at both ends. |
| `initiator` | The end that starts the conversation, when that matters. |
| `props` | Properties for style rules to use. |

### Views

A file can have several views of the same systems. The first is the default.

| Setting | Meaning |
| --- | --- |
| `direction` | `right`, `left`, `down` or `up`. |
| `place` | Rules that give a `stage`, `lane` or `rank` to everything that matches. |
| `style` | Rules that set a `color`, `dashed`, and an entry in the key with `legend`. |
| `include`, `exclude` | Lists of conditions that choose which systems to show. |
| `kinds` | The kinds of flow to show. |
| `collapse` | Groups to draw as a single box. |
| `arrows` | `data` points arrows along the data. `initiator` points them away from whoever starts. |

A `where` matches properties. A list matches any of its values, as in `{ status: [trial, planned] }`. For flows, `kind` counts as a property. Settings written on a system win over `place` rules. When several `style` rules match, later ones win.

Colours are `slate`, `blue`, `teal`, `green`, `amber`, `red`, `pink`, `purple` or a hex value.

## API

| Function | What it does |
| --- | --- |
| `parseDiagram(text)` | Reads YAML or JSON. Throws a `DiagramError` whose `issues` list every problem found. |
| `layoutDiagram(diagram, options)` | Works out positions and lines. Needs a `router`. Also takes `view`, `direction`, `include`, `exclude`, `kinds`, `collapse` and `arrows`, which replace the settings in the file. |
| `renderSvg(layout, options)` | Returns SVG text. Options are `theme` (`light` or `dark`) and `hideTitle`. |
| `renderHtml(layout, options)` | Returns a complete web page. |
| `measureQuality(layout)` | Counts crossings, bends, overlaps and other faults. Handy in tests. |

For interactive pages, the SVG marks each part with a class and a `data-id`: `diale-system`, `diale-group`, `diale-group-title`, `diale-flow` and `diale-flow-label`. Flows also have `data-from`, `data-to` and `data-kind`.

## Known limits

- Text widths are estimates based on Arial, so other fonts may fit less well.
- Labels on lines avoid boxes where they can, but no extra space is made for them.
- Adding a system can move others. Set `rank` to hold an order in place.

## Develop

You need Node 26 and pnpm.

```sh
pnpm install
pnpm check       # lint, format, types and unit tests
pnpm format      # tidies the code
pnpm build       # writes dist
pnpm examples    # draws the examples again
```

Linting uses oxlint, and formatting uses oxfmt from the same project. The unit tests use Node's own test runner.

## Publish

1. Set the new version in `package.json`, then commit and push.
2. Run `pnpm publish --dry-run` to go through every step except the upload.
3. Run `pnpm publish`. It runs all the checks and builds `dist` first.

## Licence

[MIT](LICENSE). The routers are optional packages with their own licences, listed above.
