// Run with node --test tools/graphs.test.js. No browser or DeskTime account required.
const test = require('node:test');
const assert = require('node:assert/strict');
require('../graphs.js');
const { styles, get, layout, render } = globalThis.DTRGraphs;

const point = (x, good, neutral = 0, bad = 0) => ({ x, width: 10, good, neutral, bad });
const data = (columns, extra) => layout({ columns, full: 100, bottom: 120, ...extra });

test('Subway tracks are the default for missing or unknown settings', () => {
  for (const id of [undefined, null, 'invalid', '__proto__']) assert.equal(get(id).id, 'tracks');
  assert.equal(new Set(styles.map(s => s.id)).size, styles.length);
});

test('each graph gives a distinct, stable drawing with a break for offline time', () => {
  const day = data([
    point(5, 20, 70, 10), point(15, 80, 15, 5), point(25, 90, 0, 10),
    point(35, 50, 0, 50), point(45, 35, 0, 65), point(55, 12, 78, 10),
    point(65, 40, 30, 30), point(75, 75, 5, 20),
  ], { offline: [{ left: 30, right: 40 }] });
  assert.deepEqual(day.runs.map(r => r.length), [3, 4]);
  const drawings = new Set();
  for (const { id } of styles) {
    const svg = render(id, day);
    assert.match(svg, /data-kind="offline"/, id);
    assert.match(svg, /data-kind="good"/, id);
    assert.doesNotMatch(svg, /NaN|Infinity|undefined/, id);
    assert.equal(render(id, day), svg, id);
    assert(!drawings.has(svg), id);
    drawings.add(svg);
  }
});

test('missing data leaves the native chart visible, including after a resize', () => {
  for (const empty of [data([]), data([point(5, 0)]), data([point(5, 10)], { bottom: 0 })]) {
    assert.equal(empty, null);
    for (const { id } of styles) assert.equal(render(id, empty), '');
  }
});

test('infer other online time only within measured online intervals without an explicit series', () => {
  const online = [{ left: 0, right: 10 }];
  const columns = [point(5, 55, 10), point(15, 5)];
  const measured = data(columns, { online });
  assert(measured.inferred);
  assert.equal(measured.runs[0][0].bad, .34);
  assert.equal(measured.runs[1][0].bad, 0);
  for (const full of [NaN, Infinity, 0]) assert(!data(columns, { online, full }).inferred);
  const explicit = data([...columns, point(25, 50, 0, 30)], { online });
  assert(!explicit.inferred);
  assert.equal(explicit.runs[0][0].bad, 0);
  assert.equal(explicit.runs.at(-1).at(-1).bad, .3);
});

test('lines break at missing buckets and at gaps smaller than a bucket', () => {
  const day = data([point(5, 10), point(15, 15), point(25, 0), point(35, 25)], {
    offline: [{ left: 8, right: 11 }],
  });
  assert.equal(day.runs.length, 3);
  assert.equal(day.runs[0][0].right, 8);
  assert.equal(day.runs[1][0].left, 11);
  assert.equal(day.runs[2][0].left, 30);
});

test('isolated, dense and fully offline data stay drawable in every style', () => {
  const alone = data([point(5, 100)]);
  const offline = data([point(5, 100)], { offline: [{ left: -2, right: 12 }] });
  const dense = data(Array.from({ length: 512 }, (_, i) => ({
    ...point(i + .5, i % 80 + 1, i % 10, 5), width: .9,
  })));
  for (const { id } of styles) {
    assert.doesNotMatch(render(id, offline), /data-kind="good"/, id);
    assert.match(render(id, offline), /data-kind="offline"/, id);
    for (const model of [alone, dense]) {
      const svg = render(id, model);
      assert.match(svg, /data-kind="good"/, id);
      assert.doesNotMatch(svg, /NaN|Infinity|undefined/, id);
    }
  }
});
