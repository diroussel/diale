import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { parseDiagram } from '../src/index.ts';
import { resolveView } from '../src/view.ts';

const diagram = parseDiagram(`
  groups:
    farm: { props: { area: farm } }
    shop: { props: { area: shop } }
  systems:
    hens: { in: farm }
    cows: { in: farm, props: { status: planned } }
    till: { in: shop, stage: 9 }
  flows:
    - { from: hens, to: till, initiator: till }
    - { from: cows, to: till }
    - { from: till, to: hens, kind: control }
  views:
    main:
      place:
        - { where: { area: farm }, stage: 1 }
        - { where: { area: shop }, stage: 2 }
      style:
        - { where: { status: planned }, dashed: true, legend: Planned }
        - { where: { kind: control }, color: blue, legend: Orders }
    by-caller: { arrows: initiator }
`);

describe('resolveView', () => {
  it('places entries by their properties, unless they say otherwise', () => {
    const { entries } = resolveView(diagram);
    assert.deepEqual(entries.get('farm')?.stage, [1, 1]);
    assert.deepEqual(entries.get('shop')?.stage, [2, 2]);
    assert.deepEqual(entries.get('till')?.stage, [9, 9]);
  });

  it('styles boxes and lines, and explains the styles', () => {
    const { entries, flows, legend } = resolveView(diagram);
    assert.equal(entries.get('cows')?.style.dashed, true);
    assert.equal(flows[2].style.color, 'blue');
    assert.deepEqual(
      legend.map(({ text, mark }) => [text, mark]),
      [
        ['Planned', 'box'],
        ['Orders', 'line'],
      ],
    );
  });

  it('filters on the properties of enclosing groups, and drops groups left empty', () => {
    const { entries, flows } = resolveView(diagram, { exclude: [{ area: 'farm' }] });
    assert.deepEqual([...entries.keys()], ['shop', 'till']);
    assert.equal(flows.length, 0);
    const planned = resolveView(diagram, { include: [{ status: ['planned', 'trial'] }] });
    assert.deepEqual([...planned.entries.keys()], ['farm', 'cows']);
  });

  it('shows only the chosen kinds of flow', () => {
    const { flows } = resolveView(diagram, { kinds: ['control'] });
    assert.deepEqual(
      flows.map((flow) => flow.kind),
      ['control'],
    );
  });

  it('draws a collapsed group as one box and bundles its flows', () => {
    const { entries, flows } = resolveView(diagram, { collapse: ['farm'] });
    assert.deepEqual([...entries.keys()], ['farm', 'shop', 'till']);
    assert.equal(entries.get('farm')?.open, false);
    assert.deepEqual(
      flows.map(({ from, to, kind, count }) => [from, to, kind, count]),
      [
        ['farm', 'till', 'data', 2],
        ['till', 'farm', 'control', 1],
      ],
    );
    assert.equal(flows[0].arrowStart, false);
  });

  it('can point arrows from whoever starts the conversation', () => {
    const { flows } = resolveView(diagram, { view: 'by-caller' });
    assert.deepEqual([flows[0].arrowStart, flows[0].arrowEnd], [true, false]);
    assert.deepEqual([flows[1].arrowStart, flows[1].arrowEnd], [false, true]);
  });

  it('refuses a view that does not exist', () => {
    assert.throws(() => resolveView(diagram, { view: 'nope' }), /no view called "nope"/);
  });
});
