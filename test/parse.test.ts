import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { DiagramError, parseDiagram } from '../src/index.ts';

const issuesOf = (source: string): readonly string[] => {
  try {
    parseDiagram(source);
  } catch (error) {
    assert.ok(error instanceof DiagramError);
    return error.issues;
  }
  return assert.fail('the diagram should have been refused');
};

describe('parseDiagram', () => {
  it('fills in what the file leaves out', () => {
    const diagram = parseDiagram(`
      systems: { oven: , shelf: { stage: 2, lane: [0, 1] } }
      flows: [{ from: oven, to: shelf }]
    `);
    assert.equal(diagram.systems.get('oven')?.label, 'oven');
    assert.equal(diagram.systems.get('oven')?.parent, null);
    assert.deepEqual(diagram.systems.get('shelf')?.stage, [2, 2]);
    assert.deepEqual(diagram.systems.get('shelf')?.lane, [0, 1]);
    assert.equal(diagram.flows[0].kind, 'data');
    assert.equal(diagram.flows[0].bidirectional, false);
  });

  it('reports every problem at once, with its place in the file', () => {
    const issues = issuesOf(`
      groups: { bakery: { label: Bakery } }
      systems:
        oven: { in: kitchen, stge: 1 }
        bakery: { stage: 1.5 }
      flows:
        - { from: oven, to: shelf }
        - { from: oven }
    `);
    assert.match(issues.join('\n'), /systems\.oven: unknown setting "stge"/);
    assert.match(issues.join('\n'), /systems\.oven\.in: there is no group called "kitchen"/);
    assert.match(issues.join('\n'), /systems\.bakery: a group already uses this id/);
    assert.match(issues.join('\n'), /systems\.bakery\.stage: should be a whole number/);
    assert.match(issues.join('\n'), /flows\[0\]\.to: there is no system or group called "shelf"/);
    assert.match(issues.join('\n'), /flows\[1\]: needs "to"/);
  });

  it('refuses groups that contain themselves', () => {
    const issues = issuesOf('groups: { a: { in: b }, b: { in: a } }');
    assert.equal(issues.filter((issue) => issue.includes('inside itself')).length, 2);
  });

  it('refuses a flow between a group and its own member', () => {
    const issues = issuesOf(`
      groups: { bakery: }
      systems: { oven: { in: bakery } }
      flows: [{ from: bakery, to: oven }]
    `);
    assert.match(issues[0], /one is inside the other/);
  });

  it('refuses colours that are not colours', () => {
    const issues = issuesOf(`
      systems: { oven: }
      views: { main: { style: [{ where: { hot: true }, color: 'red" onload="x' }] } }
    `);
    assert.match(issues[0], /not a palette name or a hex colour/);
  });

  it('explains broken YAML and empty files', () => {
    assert.equal(issuesOf('systems: { oven: [').length > 0, true);
    assert.match(issuesOf('title: Nothing here')[0], /no systems or groups/);
  });
});
