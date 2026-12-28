import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { renderHtml, renderSvg } from '../src/index.ts';
import { textWidth, wrapText } from '../src/text.ts';
import { layoutOf } from './helpers.ts';

const layout = layoutOf(`
  title: Tea & <toast>
  groups: { kitchen: { label: '"Kitchen"', stage: 1 } }
  systems:
    kettle: { label: <script>alert(1)</script>, in: kitchen, badge: HOT }
    pot: { label: Pot, shape: cylinder, stage: 2 }
  flows:
    - { from: kettle, to: pot, label: Pour }
    - { from: pot, to: kettle, kind: control }
  views:
    main: { style: [{ where: { kind: control }, color: '#aa0000', dashed: true, legend: Refill }] }
`);

describe('renderSvg', () => {
  const svg = renderSvg(layout);

  it('draws every group, system and flow once, marked with its id', () => {
    assert.equal(svg.match(/class="diale-group"/g)?.length, 1);
    assert.equal(svg.match(/class="diale-system"/g)?.length, 2);
    assert.equal(svg.match(/class="diale-flow"/g)?.length, 2);
    assert.match(svg, /data-from="kettle" data-to="pot"/);
  });

  it('escapes text from the diagram file', () => {
    assert.doesNotMatch(svg, /<script|<toast/);
    assert.match(svg, /Tea &amp; &lt;toast&gt;/);
    assert.match(svg, /&quot;Kitchen&quot;/);
  });

  it('draws badges, line labels, colours and the key', () => {
    for (const text of ['HOT', 'Pour', 'Refill']) assert.ok(svg.includes(`>${text}</text>`));
    assert.match(svg, /stroke="#aa0000"/);
  });

  it('has no missing numbers', () => {
    assert.doesNotMatch(svg, /NaN|undefined|Infinity/);
  });

  it('can change theme and leave out the title', () => {
    assert.notEqual(renderSvg(layout, { theme: 'dark' }), svg);
    assert.doesNotMatch(renderSvg(layout, { hideTitle: true }), />Tea/);
  });

  it('draws an empty diagram without failing', () => {
    const empty = layoutOf('systems: { a: { props: { x: 1 } } }', { exclude: [{ x: 1 }] });
    assert.doesNotMatch(renderSvg(empty), /NaN|Infinity/);
  });
});

describe('renderHtml', () => {
  it('makes a page that needs nothing else', () => {
    const html = renderHtml(layout);
    assert.match(html, /^<!doctype html>/);
    assert.match(html, /<title>Tea &amp; &lt;toast&gt;<\/title>/);
    assert.doesNotMatch(html, /<script|<link|src=/);
  });
});

describe('text', () => {
  it('knows that wide letters take more room than narrow ones', () => {
    assert.ok(textWidth('WWW', 12) > textWidth('iii', 12) * 3);
  });

  it('wraps at spaces and keeps long words whole', () => {
    assert.deepEqual(wrapText('one two three', textWidth('one two', 12), 12), ['one two', 'three']);
    assert.deepEqual(wrapText('incomprehensibilities', 10, 12), ['incomprehensibilities']);
  });
});
