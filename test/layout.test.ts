import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { Direction } from '../src/index.ts';
import { measureQuality } from '../src/index.ts';
import { bottom, boxOf, directRouter, layoutOf, middleX, middleY, right } from './helpers.ts';

const chain = `
  groups:
    farms: { stage: 1 }
    dairy: { stage: 2 }
    shops: { stage: 3 }
    vets: { lane: -1 }
    trucks: { lane: 1 }
  systems:
    cow: { in: farms }
    churn: { in: dairy, stage: 1 }
    cheese: { in: dairy, stage: 2 }
    market: { in: shops }
    vet: { in: vets }
    truck: { in: trucks }
  flows:
    - { from: cow, to: churn }
    - { from: churn, to: cheese }
    - { from: cheese, to: market }
    - { from: vet, to: churn }
    - { from: truck, to: cheese }
`;

describe('stages and lanes', () => {
  const layout = (direction: Direction) => layoutOf(chain, { direction });

  it('runs stages from left to right, with lanes above and below', () => {
    const drawn = layout('right');
    assert.ok(right(boxOf(drawn, 'farms')) < boxOf(drawn, 'dairy').x);
    assert.ok(right(boxOf(drawn, 'churn')) < boxOf(drawn, 'cheese').x);
    assert.ok(right(boxOf(drawn, 'dairy')) < boxOf(drawn, 'shops').x);
    assert.ok(bottom(boxOf(drawn, 'vets')) < boxOf(drawn, 'dairy').y);
    assert.ok(bottom(boxOf(drawn, 'dairy')) < boxOf(drawn, 'trucks').y);
  });

  it('turns the whole diagram when the direction changes', () => {
    const left = layout('left');
    assert.ok(right(boxOf(left, 'shops')) < boxOf(left, 'dairy').x);
    assert.ok(right(boxOf(left, 'cheese')) < boxOf(left, 'churn').x);
    const down = layout('down');
    assert.ok(bottom(boxOf(down, 'farms')) < boxOf(down, 'dairy').y);
    assert.ok(right(boxOf(down, 'vets')) < boxOf(down, 'dairy').x);
    const up = layout('up');
    assert.ok(bottom(boxOf(up, 'shops')) < boxOf(up, 'dairy').y);
    assert.ok(right(boxOf(up, 'dairy')) < boxOf(up, 'trucks').x);
  });

  it('keeps every member inside its group, below the title', () => {
    for (const direction of ['right', 'left', 'down', 'up'] as const) {
      const drawn = layout(direction);
      for (const system of drawn.systems) {
        const group = boxOf(drawn, system.parent!);
        assert.ok(system.x >= group.x + 24 && right(system) <= right(group) - 24);
        assert.ok(system.y >= group.y + 40 && bottom(system) <= bottom(group) - 24);
      }
      assert.equal(measureQuality(drawn).overlappingBoxes, 0);
    }
  });

  it('works out missing stages from the flows, even when they loop', () => {
    const drawn = layoutOf(`
      systems: { serve: , brew: , grind: }
      flows:
        - { from: grind, to: brew }
        - { from: brew, to: serve }
        - { from: serve, to: grind, kind: control }
    `);
    assert.ok(boxOf(drawn, 'grind').x < boxOf(drawn, 'brew').x);
    assert.ok(boxOf(drawn, 'brew').x < boxOf(drawn, 'serve').x);
  });

  it('separates neighbours that share only part of a stage range', () => {
    const drawn = layoutOf(`
      systems: { wide: { stage: [1, 2] }, first: { stage: 1 }, second: { stage: 2 } }
    `);
    assert.equal(measureQuality(drawn).overlappingBoxes, 0);
  });
});

describe('order', () => {
  it('follows ranks, whatever that does to the lines', () => {
    const drawn = layoutOf(`
      systems:
        a: { stage: 1, rank: 1 }
        b: { stage: 1, rank: 2 }
        x: { stage: 2, rank: 2 }
        y: { stage: 2, rank: 1 }
      flows: [{ from: a, to: x }, { from: b, to: y }]
    `);
    assert.ok(boxOf(drawn, 'a').y < boxOf(drawn, 'b').y);
    assert.ok(boxOf(drawn, 'y').y < boxOf(drawn, 'x').y);
  });

  it('solves equal ranks for no crossings, whatever the order of the file', () => {
    const names = [1, 2, 3, 4, 5, 6];
    for (const step of [1, 5, 7, 11]) {
      // Different steps list the targets in different orders.
      const targets = names.toSorted((a, b) => ((a * step) % 13) - ((b * step) % 13));
      const drawn = layoutOf(`
        systems:
          ${names.map((n) => `in${n}: { stage: 1 }`).join('\n          ')}
          ${targets.map((n) => `out${n}: { stage: 2 }`).join('\n          ')}
        flows: [${names.map((n) => `{ from: in${n}, to: out${n} }`).join(', ')}]
      `);
      for (const n of names) {
        assert.equal(middleY(boxOf(drawn, `in${n}`)), middleY(boxOf(drawn, `out${n}`)));
      }
    }
  });

  it('only solves the ties when some ranks are given', () => {
    const drawn = layoutOf(`
      systems:
        a: { stage: 1, rank: 1 }
        b: { stage: 1, rank: 2 }
        x: { stage: 2 }
        y: { stage: 2 }
        last: { stage: 2, rank: 0 }
      flows: [{ from: a, to: y }, { from: b, to: x }]
    `);
    const order = ['last', 'y', 'x'].map((id) => boxOf(drawn, id).y);
    assert.deepEqual(
      order,
      order.toSorted((a, b) => a - b),
    );
  });
});

describe('tidiness', () => {
  it('snaps every box to the grid', () => {
    const drawn = layoutOf(chain);
    for (const box of [...drawn.systems, ...drawn.groups]) {
      for (const value of [box.x, box.y, box.width, box.height]) assert.equal(value % 4, 0);
    }
  });

  it('gives the boxes of a stack one width and one centre line', () => {
    const drawn = layoutOf(`
      systems: { a: { stage: 1 }, a-much-longer-name: { stage: 1 }, c: { stage: 1 } }
    `);
    assert.equal(new Set(drawn.systems.map((box) => box.width)).size, 1);
    assert.equal(new Set(drawn.systems.map(middleX)).size, 1);
  });

  it('stretches a busy box so that every line has its own place to arrive', () => {
    const names = Array.from({ length: 8 }, (_, i) => `s${i}`);
    const drawn = layoutOf(`
      systems: { hub: { stage: 2 }, ${names.map((n) => `${n}: { stage: 1 }`).join(', ')} }
      flows: [${names.map((n) => `{ from: ${n}, to: hub }`).join(', ')}]
    `);
    const arrivals = drawn.flows.map((flow) => flow.points.at(-1)!.y).toSorted((a, b) => a - b);
    assert.ok(arrivals.slice(1).every((y, i) => y - arrivals[i] >= 16));
  });

  it('leaves room for the text on a line', () => {
    const drawn = layoutOf(`
      systems: { a: { stage: 1 }, b: { stage: 2 } }
      flows: [{ from: a, to: b, label: A rather long explanation }]
    `);
    const { box } = drawn.flows[0].label!;
    assert.ok(box.x > right(boxOf(drawn, 'a')) && right(box) < boxOf(drawn, 'b').x);
  });
});

describe('edge cases', () => {
  it('gives the same layout every time', () => {
    assert.deepEqual(layoutOf(chain), layoutOf(chain));
  });

  it('copes with a diagram whose systems are all filtered out', () => {
    const drawn = layoutOf(chain, { include: [{ colour: 'none' }] });
    assert.deepEqual([drawn.width, drawn.height, drawn.systems.length], [0, 0, 0]);
  });

  it('draws groups with nothing in them as boxes', () => {
    const drawn = layoutOf('groups: { empty: , other: }', { router: directRouter });
    assert.equal(drawn.systems.length, 2);
  });
});
