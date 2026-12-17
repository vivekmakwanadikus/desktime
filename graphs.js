// The popup and the board share the same geometry. Only the board reads DeskTime's DOM.
globalThis.DTRGraphs = (() => {
  const kinds = ['good', 'neutral', 'bad'];
  const styles = [];
  function family(group, entries) {
    for (const [id, name, guide, draw] of entries) styles.push({ id, group, name, guide, draw });
  }

  family('Timelines', [
    ['tracks', 'Subway tracks', 'Each line shows when that activity was present.', tracks],
    ['tape', 'Activity tape', 'Each block shows the leading activity. Width shows duration.', tape],
    ['skyline', 'Focus skyline', 'Each block shows a run of the same leading activity. Height shows its average share.', skyline],
    ['switches', 'Switchbacks', 'Follow the leading activity as it changes lanes.', switches],
    ['ribbons', 'Ribbons', 'Each activity gets a ribbon. Wider sections mean a higher share.', ribbons],
    ['barcode', 'Barcode', 'One stripe per interval. A taller stripe means a stronger lead over second place.', barcode],
  ]);
  family('Columns', [
    ['stack', 'Stacked bars', 'Each column adds up the activity shares in one interval.', stackedBars],
    ['group', 'Grouped bars', 'Compare three activity shares side by side in each interval.', groupedBars],
    ['split', 'Split bars', 'Productive time rises above the line. Other activity extends below.', splitBars],
    ['blocks', 'Block stacks', 'Each column has ten levels. Partial blocks show smaller shares.', blocks],
    ['lollipop', 'Lollipops', 'Stems mark individual shares. Compare the heights of the dots.', lollipops],
    ['range', 'Range plot', 'Each stem spans the smallest to largest share, including zero. Dots mark active categories.', ranges],
  ]);
  family('Lines', [
    ['curve', 'Smooth curves', 'Follow each share along a smooth line between readings.', g => lines(g, 'curve')],
    ['line', 'Straight lines', 'Straight segments connect consecutive readings for each activity.', g => lines(g, 'line')],
    ['steps', 'Step chart', 'Each level holds for one interval, then jumps to the next reading.', g => lines(g, 'step')],
    ['scatter', 'Dot plot', 'Each dot marks one activity share at that time.', scatter],
    ['rolling', 'Moving average', 'Each line averages up to five recent intervals. Gaps restart the average.', rolling],
    ['rank', 'Rank chart', 'The largest share takes the top lane. Tied activities share a rank.', rank],
  ]);
  family('Areas', [
    ['area', 'Stacked area', 'Band thickness shows each activity’s share over time.', g => bands(g, 'curve')],
    ['terraces', 'Terraces', 'Stepped layers show each share across the full interval.', g => bands(g, 'step')],
    ['mirror', 'Mirror chart', 'Compare productive time above the line with other activity below.', mirror],
    ['wave', 'Waveform', 'Productive time fills the center. Other activity forms the outer layers.', wave],
    ['overlap', 'Overlay', 'Compare filled curves from the same baseline. Darker areas overlap.', overlap],
    ['ridges', 'Ridgelines', 'Read the peaks for each activity on its own baseline.', ridges],
  ]);
  family('Grids', [
    ['heat', 'Heat map', 'Darker or brighter cells mean a larger share in that row.', heat],
    ['bubbles', 'Bubble grid', 'Larger circles show larger shares. Each activity has its own row.', bubbles],
    ['meters', 'Mini bars', 'Compare heights within each activity row.', meters],
    ['matrix', 'Dot matrix', 'Read each activity on its own row of four dots. A dim dot shows a partial level.', matrix],
    ['horizon', 'Horizon chart', 'Each row folds three equal bands onto one another. Darker bands mean higher shares.', horizon],
    ['sparks', 'Sparklines', 'Each line tracks one activity on a separate scale from zero to full height.', sparks],
  ]);
  family('Summaries', [
    ['rings', 'Donut charts', 'Each ring summarizes a time block. Slices show the mix of recorded activity.', rings],
    ['clock', 'Activity clocks', 'Read each block clockwise from the top. Color shows the leading activity over time.', clocks],
    ['mosaic', 'Mosaics', 'Each rectangle divides a time block by activity. Compare the areas of the tiles.', mosaic],
    ['running', 'Running total', 'Lines accumulate activity from the start. The largest total sets the scale.', running],
    ['mix', 'Running mix', 'Follow each activity’s share of all recorded activity so far.', mix],
    ['streaks', 'Streaks', 'Bars grow while the same activity leads. The longest streak sets the scale.', streaks],
  ]);

  const get = id => styles.find(style => style.id === id) || styles[0];
  const total = p => p.good + p.neutral + p.bad;
  const sum = (points, value) => points.reduce((s, p) => s + value(p), 0);
  const byKind = value => Object.fromEntries(kinds.map(k => [k, value(k)]));
  const leading = p => kinds.reduce((a, b) => p[a] >= p[b] ? a : b);
  const contains = (span, x) => x >= span.left && x < span.right;

  // Amounts arrive in screen pixels. Never infer missing time without a measured
  // 100% scale and an online interval. Native one-pixel hit targets are empty.
  function layout({ columns, top = 0, bottom, full, online = [], offline = [] }) {
    if (!columns.length || !(bottom > top)) return null;
    const measured = Number.isFinite(full) && full > 0;
    const height = measured ? Math.min(full, bottom - top) : bottom - top;
    const first = columns[0], last = columns.at(-1);
    const left = first.x - first.width / 2, right = last.x + last.width / 2;
    const gaps = offline.map(r => ({ left: Math.max(left, r.left), right: Math.min(right, r.right) }))
      .filter(r => r.right > r.left);
    const infer = measured && online.length && !columns.some(p => p.bad);
    const runs = [];
    let previous, interval, inferred = false;
    for (const p of columns) {
      if (gaps.some(r => contains(r, p.x))) continue;
      const session = online.find(r => contains(r, p.x));
      const bad = infer && session ? Math.max(0, full - p.good - p.neutral - 1) : p.bad;
      if (infer && bad) inferred = true;
      const values = { good: p.good, neutral: p.neutral, bad };
      if (!total(values)) continue;
      const scale = Math.max(measured ? full : height, total(values));
      const point = {
        x: p.x, left: p.x - p.width / 2, right: p.x + p.width / 2,
        ...byKind(k => values[k] / scale),
      };
      // Stop at exact offline boundaries, including gaps narrower than a bucket.
      for (const r of gaps) {
        if (r.right <= p.x) point.left = Math.max(point.left, r.right);
        if (r.left > p.x) point.right = Math.min(point.right, r.left);
      }
      if (!previous || interval !== session || point.left - previous.right > p.width / 2 ||
          gaps.some(r => r.left < p.x && r.right > previous.x)) {
        runs.push([]);
      } else {
        previous.right = point.left = (previous.right + point.left) / 2;
      }
      runs.at(-1).push(point);
      previous = point;
      interval = session;
    }
    if (!runs.length && !gaps.length) return null;
    return { left, right, bottom, height, runs, gaps, inferred, measured };
  }

  // Batch identical brush strokes into paths, including on very dense days.
  // Coordinates are numeric, brushes and SVG attributes are internal constants.
  const n = value => Math.round(value * 100) / 100;
  const xy = (x, y) => n(x) + ',' + n(y);
  const segment = (x, end, y) => 'M' + xy(x, y) + 'H' + n(end);
  const rect = (x, end, y, bottom) => 'M' + xy(x, y) + 'H' + n(end) + 'V' + n(bottom) + 'H' + n(x) + 'Z';
  const circle = (x, y, r) => {
    const arc = 'a' + xy(r, r) + ' 0 1 0 ';
    return 'M' + xy(x - r, y) + arc + xy(2*r, 0) + arc + xy(-2*r, 0) + 'Z';
  };

  const percentScale = new Set(['stack', 'group', 'blocks', 'lollipop', 'range', 'curve', 'line', 'steps',
    'scatter', 'rolling', 'area', 'terraces', 'overlap', 'mix']);

  function render(id, data) {
    if (!data) return '';
    const { left, right, bottom, height, runs, gaps } = data;
    const paths = new Map();
    function paint(k, d, width = 0, opacity = 1, dash = '') {
      if (!d) return;
      const brush = width ? `fill="none" stroke="currentColor" stroke-width="${n(width)}"` : 'fill="currentColor"';
      const key = `data-kind="${k}" ${brush} opacity="${n(opacity)}"${dash ? ' stroke-dasharray="' + dash + '"' : ''}`;
      paths.set(key, (paths.get(key) || '') + d);
    }
    const size = Math.min(1, height / 93);
    const top = bottom - height;
    const pad = Math.min(height * .08, 5);
    const h = height - 2 * pad;
    const base = bottom - pad;
    const y = share => base - share * h;
    const guide = share => paint('grid', segment(left, right, y(share)), 1);
    const points = runs.flat();
    const style = get(id);
    if (points.length || style.id === 'tracks') style.draw({ ...data, paint, points, size, top, h, base, y, guide });
    if (style.id !== 'tracks') {
      for (const gap of gaps) {
        paint('offline', rect(gap.left, gap.right, y(1), base), 0, .09);
        paint('offline', segment(gap.left, gap.right, base), 2 * size, 1, '2 4');
      }
    }
    const labels = data.measured && points.length && left >= 44 && h >= 80 && percentScale.has(style.id)
      ? [0, .5, 1].map(v => `<text x="${n(left-8)}" y="${n(y(v))}" text-anchor="end" dominant-baseline="middle">${v * 100}%</text>`).join('')
      : '';
    return labels + Array.from(paths, ([key, d]) => `<path ${key} d="${d}"/>`).join('');
  }

  function forBlocks(g, key, draw) {
    for (const run of g.runs) {
      for (let i = 0; i < run.length;) {
        const start = i, k = key(run[i++]);
        while (i < run.length && key(run[i]) === k) i++;
        if (k) draw(k, run[start].left, run[i - 1].right, run.slice(start, i));
      }
    }
  }

  function tracks(g) {
    [...kinds, 'offline'].forEach((k, i) => {
      const y = g.top + g.height * (.125 + .25 * i);
      let path = '';
      if (k === 'offline') {
        for (const r of g.gaps) path += segment(r.left, r.right, y);
      } else {
        forBlocks(g, p => p[k] > 0, (_, a, b) => { path += segment(a, b, y); });
      }
      if (!path) return;
      g.paint('grid', segment(g.left, g.right, y), 1);
      g.paint(k, path, 5 * g.size, 1, k === 'offline' ? '2 5' : '');
    });
  }

  function tape(g) {
    forBlocks(g, leading, (k, a, b) => {
      const inset = Math.min((b-a) * .07, 1);
      g.paint(k, rect(a + inset, b - inset, g.y(.73), g.y(.27)));
    });
  }

  function skyline(g) {
    g.guide(.5);
    forBlocks(g, leading, (k, a, b, run) => {
      const share = sum(run, p => p[k] * (p.right - p.left)) / (b-a);
      g.paint(k, rect(a, b - Math.min(1, (b-a) * .08), g.y(share), g.base));
    });
  }

  function switches(g) {
    const lane = k => g.y(.85 - kinds.indexOf(k) * .35);
    for (const level of [.15, .5, .85]) g.guide(level);
    for (const run of g.runs) {
      let previous;
      for (const p of run) {
        const k = leading(p);
        if (previous && previous !== k) {
          g.paint('muted', 'M' + xy(p.left, lane(previous)) + 'V' + n(lane(k)), 1.5 * g.size);
        }
        previous = k;
      }
    }
    forBlocks(g, leading, (k, a, b) => {
      g.paint(k, segment(a, b, lane(k)), 3 * g.size);
      g.paint(k, circle(a, lane(k), 4 * g.size) + circle(b, lane(k), 4 * g.size));
    });
  }

  function barcode(g) {
    for (const p of g.points) {
      const k = leading(p);
      const runnerUp = Math.max(...kinds.filter(j => j !== k).map(j => p[j]));
      const extent = .08 + .42 * (p[k] - runnerUp);
      const w = (p.right - p.left) * .34;
      g.paint(k, rect(p.x - w, p.x + w, g.y(.5 + extent), g.y(.5 - extent)));
    }
  }

  // Columns
  function stack(g, draw) {
    for (const p of g.points) {
      let from = 0;
      const inset = Math.min((p.right - p.left) * .1, 2);
      for (const k of kinds) {
        if (!p[k]) continue;
        draw(k, p.left + inset, p.right - inset, from, from + p[k], p);
        from += p[k];
      }
    }
  }

  function stackedBars(g) {
    g.guide(.5);
    stack(g, (k, a, b, lo, hi) => g.paint(k, rect(a, b, g.y(hi), g.y(lo))));
  }

  function groupedBars(g) {
    g.guide(.5);
    for (const p of g.points) {
      const w = (p.right - p.left) / 3.5;
      kinds.forEach((k, i) => {
        const x = p.left + w * (i + .25);
        if (p[k]) g.paint(k, rect(x, x + w * .94, g.y(p[k]), g.base));
      });
    }
  }

  function splitBars(g) {
    g.guide(.5);
    stack(g, (k, a, b, lo, hi, p) => {
      const y = value => g.y(.5 + (k === 'good' ? value : p.good - value) / 2);
      g.paint(k, rect(a, b, y(hi), y(lo)));
    });
  }

  function blocks(g) {
    stack(g, (k, a, b, lo, hi) => {
      for (let i = Math.floor(lo * 10); i < 10 && i / 10 < hi; i++) {
        const top = g.y(Math.min(hi, (i + 1) / 10));
        const bottom = g.y(Math.max(lo, i / 10));
        const gap = Math.min(2 * g.size, (bottom - top) * .22);
        g.paint(k, rect(a, b, top + gap, bottom));
      }
    });
  }

  function markers(g, stems) {
    g.guide(.5);
    for (const p of g.points) {
      const w = p.right - p.left;
      const r = Math.min(4 * g.size, Math.max(.65, w * .14));
      kinds.forEach((k, i) => {
        if (!p[k]) return;
        const x = p.x + (i - 1) * Math.min(w * .29, r * 2.2);
        if (stems) g.paint(k, 'M' + xy(x, g.base) + 'V' + n(g.y(p[k])), Math.min(r, 1.6), .7);
        g.paint(k, circle(x, g.y(p[k]), r));
      });
    }
  }

  function lollipops(g) { markers(g, true); }
  function scatter(g) { markers(g, false); }

  function ranges(g) {
    for (const p of g.points) {
      const shares = kinds.map(k => p[k]);
      const r = Math.min(g.size * 4, (p.right - p.left) * .28);
      g.paint('muted', 'M' + xy(p.x, g.y(Math.min(...shares))) + 'V' + n(g.y(Math.max(...shares))), r * .65, .65);
      for (const k of kinds) if (p[k]) g.paint(k, circle(p.x, g.y(p[k]), r));
    }
  }

  // A common interpolation for both edges keeps stacked layers ordered. Each
  // cubic's control points stay level with its ends, so it cannot overshoot.
  function trace(run, y, mode, back = false) {
    const data = back ? [...run].reverse() : run;
    const start = back ? 'right' : 'left', end = back ? 'left' : 'right';
    let d = (back ? 'L' : 'M') + xy(data[0][start], y(data[0]));
    let prev;
    for (const p of data) {
      const at = y(p);
      if (mode === 'step') {
        d += 'V' + n(at) + 'H' + n(p[end]);
      } else if (mode === 'curve' && prev) {
        const mid = (prev.x + p.x) / 2;
        d += 'C' + xy(mid, y(prev)) + ' ' + xy(mid, at) + ' ' + xy(p.x, at);
      } else d += 'L' + xy(p.x, at);
      prev = p;
    }
    return d + 'H' + n(prev[end]);
  }

  function band(g, k, run, lower, upper, mode, opacity = 1) {
    const hi = trace(run, p => g.y(upper(p)), mode);
    const lo = trace(run, p => g.y(lower(p)), mode, true);
    g.paint(k, hi + lo + 'Z', 0, opacity);
  }

  function lines(g, mode) {
    g.guide(0);
    g.guide(.5);
    g.guide(1);
    for (const k of kinds) {
      for (const run of g.runs) {
        if (!run.some(p => p[k])) continue;
        const y = p => g.y(p[k]);
        g.paint(k, trace(run, y, mode), 2.4 * g.size);
        if (run.length === 1) g.paint(k, circle(run[0].x, y(run[0]), 3 * g.size));
      }
    }
  }

  function rolling(g) {
    const runs = g.runs.map(run => run.map((p, i) => {
      const recent = run.slice(Math.max(0, i - 4), i + 1);
      return { ...p, ...byKind(k => sum(recent, q => q[k]) / recent.length) };
    }));
    lines({ ...g, runs }, 'curve');
  }

  function rank(g) {
    for (const level of [.15, .5, .85]) g.guide(level);
    for (const k of kinds) {
      forBlocks(g, p => p[k] > 0, (_, a, b, run) => {
        const y = p => g.y(.85 - kinds.filter(j => p[j] > p[k]).length * .35);
        g.paint(k, trace(run, y, 'curve'), 2.4 * g.size);
        for (const p of run) g.paint(k, circle(p.x, y(p), Math.min(3.6 * g.size, (p.right - p.left) * .32)));
      });
    }
  }

  // Continuous fills
  function bands(g, mode) {
    g.guide(.5);
    for (const run of g.runs) {
      for (const k of kinds) {
        if (!run.some(p => p[k])) continue;
        const lower = p => k === 'good' ? 0 : k === 'neutral' ? p.good : p.good + p.neutral;
        band(g, k, run, lower, p => lower(p) + p[k], mode);
      }
    }
  }

  function mirror(g) {
    g.guide(.5);
    for (const run of g.runs) {
      if (run.some(p => p.good)) band(g, 'good', run, () => .5, p => .5 + p.good / 2, 'curve');
      if (run.some(p => p.neutral)) band(g, 'neutral', run, p => .5 - p.neutral / 2, () => .5, 'curve');
      if (run.some(p => p.bad)) band(g, 'bad', run, p => .5 - (p.neutral + p.bad) / 2, p => .5 - p.neutral / 2, 'curve');
    }
  }

  function wave(g) {
    for (const run of g.runs) {
      for (const k of kinds) {
        if (!run.some(p => p[k])) continue;
        const inner = p => k === 'good' ? 0 : k === 'neutral' ? p.good : p.good + p.neutral;
        for (const side of [-.5, .5]) {
          band(g, k, run, p => .5 + side * inner(p), p => .5 + side * (inner(p) + p[k]), 'curve');
        }
      }
    }
  }

  function overlap(g) {
    g.guide(.5);
    for (const k of kinds) {
      for (const run of g.runs) {
        if (!run.some(p => p[k])) continue;
        band(g, k, run, () => 0, p => p[k], 'curve', .24);
        g.paint(k, trace(run, p => g.y(p[k]), 'curve'), 1.9 * g.size);
      }
    }
  }

  function lanes(g, draw) {
    kinds.forEach((k, i) => {
      if (!g.points.some(p => p[k])) return;
      const low = (2-i) / 3 + .022;
      const high = low + .29;
      draw(k, low, high);
    });
  }

  function ribbons(g) {
    lanes(g, (k, low, high) => {
      const mid = (low + high) / 2;
      g.guide(mid);
      for (const run of g.runs) {
        band(g, k, run, p => mid - .145 * p[k], p => mid + .145 * p[k], 'curve');
      }
    });
  }

  function ridges(g) {
    lanes(g, (k, low) => {
      g.guide(low);
      for (const run of g.runs) band(g, k, run, () => low, p => low + p[k] * .29, 'curve');
    });
  }

  // Grids
  function cells(g, draw) {
    lanes(g, (k, low, high) => {
      for (const p of g.points) {
        if (!p[k]) continue;
        const pad = Math.min((p.right - p.left) * .09, g.size * 1.5);
        draw(k, p[k], p.left + pad, p.right - pad, g.y(high), g.y(low));
      }
    });
  }

  function heat(g) {
    cells(g, (k, v, a, b, top, bottom) => {
      g.paint(k, rect(a, b, top, bottom), 0, .12 + Math.round(v * 10) * .088);
    });
  }

  function bubbles(g) {
    cells(g, (k, v, a, b, top, bottom) => {
      const r = Math.min(b-a, bottom-top) * .5 * Math.sqrt(v);
      g.paint(k, circle((a+b)/2, (top+bottom)/2, r));
    });
  }

  function meters(g) {
    cells(g, (k, v, a, b, top, bottom) => {
      g.paint('grid', rect(a, b, top, bottom), 0, .45);
      g.paint(k, rect(a, b, bottom - (bottom-top) * v, bottom));
    });
  }

  function matrix(g) {
    cells(g, (k, v, a, b, top, bottom) => {
      const step = (bottom-top) / 4;
      const r = Math.min((b-a) / 2, step * .43);
      for (let i = 0; i < 4; i++) {
        const dot = circle((a+b)/2, bottom - (i + .5) * step, r);
        g.paint('grid', dot);
        if (4*v > i) g.paint(k, dot, 0, Math.min(1, .25 + .75 * (4*v-i)));
      }
    });
  }

  function horizon(g) {
    lanes(g, (k, low, high) => {
      g.guide(low);
      for (const run of g.runs) {
        for (let i = 0; i < 3; i++) {
          const level = p => Math.min(1, Math.max(0, p[k] * 3 - i));
          band(g, k, run, () => low, p => low + level(p) * (high-low), 'line', [.3, .58, .95][i]);
        }
      }
    });
  }

  function sparks(g) {
    lanes(g, (k, low, high) => {
      g.guide(low);
      for (const run of g.runs) {
        if (!run.some(p => p[k])) continue;
        const y = p => g.y(low + (high-low) * p[k]);
        g.paint(k, trace(run, y, 'line'), 2 * g.size);
        const last = run.at(-1);
        g.paint(k, circle(last.x, y(last), 3 * g.size));
      }
    });
  }

  // Summary panels use contiguous chunks of a single run. A strip under
  // each panel retains the time and color of every original interval.
  function panels(g, draw) {
    for (const run of g.runs) {
      const width = run.at(-1).right - run[0].left;
      const count = Math.min(run.length, Math.max(1, Math.round(width / (g.h * .88))));
      const index = i => Math.round(i * run.length / count);
      for (let i = 0; i < count; i++) {
        const part = run.slice(index(i), index(i + 1));
        const left = part[0].left, right = part.at(-1).right;
        const size = Math.min((right - left) * .88, g.h * .78);
        const x = (right + left) / 2, y = g.y(.57);
        const weight = p => p.right - p.left;
        const recorded = sum(part, p => total(p) * weight(p));
        const shares = byKind(k => sum(part, p => p[k] * weight(p)) / recorded);
        draw({ x, y, size, part, shares, left, right });
        for (const p of part) {
          let at = g.base;
          for (const k of kinds) {
            if (!p[k]) continue;
            const next = at - p[k] * g.h * .1;
            g.paint(k, rect(p.left, p.right, next, at));
            at = next;
          }
        }
        if (i) g.paint('grid', 'M' + xy(left, g.y(.96)) + 'V' + n(g.y(.16)), 1);
      }
    }
  }

  // Split full circles so SVG never sees a single arc with coincident ends.
  function arc(x, y, r, a, b) {
    const point = t => xy(x + Math.sin(t * Math.PI * 2) * r, y - Math.cos(t * Math.PI * 2) * r);
    const to = t => 'A' + xy(r, r) + ' 0 0 1 ' + point(t);
    return 'M' + point(a) + to((a+b)/2) + to(b);
  }

  function rings(g) {
    panels(g, ({ x, y, size, shares }) => {
      let start = 0;
      for (const k of kinds) {
        if (!shares[k]) continue;
        const end = start + shares[k];
        g.paint(k, arc(x, y, size * .39, start, end), size * .21);
        start = end;
      }
    });
  }

  function clocks(g) {
    panels(g, ({ x, y, size, part, left, right }) => {
      const turn = t => (t-left)/(right-left);
      for (const p of part) {
        const k = leading(p);
        const d = arc(x, y, size * .49, turn(p.left), turn(p.right));
        g.paint(k, d + 'L' + xy(x, y) + 'Z', 0, .25 + .75 * p[k]);
      }
      g.paint('paper', 'M' + xy(x, y - size * .5) + 'V' + n(y), size * .032);
      g.paint('paper', circle(x, y, size * .06));
    });
  }

  function mosaic(g) {
    panels(g, ({ x, y, size, shares }) => {
      const a = x - size/2, b = x + size/2;
      const top = y - size/2, bottom = y + size/2;
      const divide = a + size * shares.good;
      const cut = top + size * shares.neutral / (shares.neutral + shares.bad || 1);
      if (shares.good) g.paint('good', rect(a, divide, top, bottom));
      if (shares.neutral) g.paint('neutral', rect(divide, b, top, cut));
      if (shares.bad) g.paint('bad', rect(divide, b, cut, bottom));
    });
  }

  function accumulate(g) {
    const totals = byKind(() => 0);
    const runs = g.runs.map(run => run.map(p => {
      for (const k of kinds) totals[k] += p[k] * (p.right - p.left);
      return { ...p, ...totals };
    }));
    return { totals, runs };
  }

  function running(g) {
    const { totals, runs } = accumulate(g);
    const max = Math.max(...Object.values(totals));
    for (const run of runs) {
      for (const p of run) for (const k of kinds) p[k] /= max;
    }
    lines({ ...g, runs }, 'line');
  }

  function mix(g) {
    const { runs } = accumulate(g);
    for (const run of runs) {
      for (const p of run) {
        const t = total(p);
        for (const k of kinds) p[k] /= t;
      }
    }
    bands({ ...g, runs }, 'line');
  }

  function streaks(g) {
    let longest = 0;
    forBlocks(g, leading, (_, a, b) => { longest = Math.max(longest, b-a); });
    g.guide(.5);
    forBlocks(g, leading, (k, a, b, run) => {
      for (const p of run) {
        const pad = Math.min(1, (p.right - p.left) * .1);
        g.paint(k, rect(p.left + pad, p.right - pad, g.y((p.right-a)/longest), g.base));
      }
    });
  }

  return { styles, get, layout, render };
})();
