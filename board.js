// Board markup. Pure functions: content.js passes a plain model, each region comes back as an HTML string.
globalThis.DTRBoard = (() => {
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const clamp = v => Math.min(1, Math.max(0, v));
  const p = v => `${(clamp(v) * 100).toFixed(2)}%`;

  function fmt(min) {
    min = Math.max(0, Math.round(min));
    const h = Math.floor(min / 60);
    return h ? `${h}h ${min % 60}m` : `${min}m`;
  }
  const signed = v => (Math.round(v) ? `${v > 0 ? '+' : '−'}${fmt(Math.abs(v))}` : '0m');

  const ICONS = {
    prev: '<path d="m15 18-6-6 6-6"/>',
    next: '<path d="m9 18 6-6-6-6"/>',
    eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  };
  const icon = name => `<svg class="dtr-icon" viewBox="0 0 24 24" aria-hidden="true">${ICONS[name]}</svg>`;
  const step = (prev, next, unit) => `<div class="dtr-step">
    <a href="${prev}" aria-label="Previous ${unit}" title="Previous ${unit}">${icon('prev')}</a>
    <a href="${next}" aria-label="Next ${unit}" title="Next ${unit}">${icon('next')}</a></div>`;
  const waiting = state => `<p class="dtr-empty" role="status">${state === 'failed' ? 'The month did not load. Refresh the page to try again.' : 'Loading the month'}</p>`;

  function header({ title, person, prev, next, now, isNow, date }) {
    return `<div class="dtr-when"><h1>${esc(title)}</h1>${person ? `<span class="dtr-person">${esc(person)}</span>` : ''}
        ${step(prev, next, 'day')}
        ${isNow ? '' : `<a class="dtr-today-link" href="${now}">Go to today</a>`}</div>
      <label class="dtr-jump"><span>Go to date</span><input type="date" data-dtr-jump value="${date}"></label>`;
  }

  /* Day: what is left today, this week and this month */

  const bigFigure = value => esc(value).replace(/(\d+)([hm])/g, '$1<small>$2</small>');
  const rest = t => `<div>
      <header><h2>${esc(t.label)}</h2>${t.prev ? step(t.prev, t.next, 'month') : ''}</header>
      ${t.state ? waiting(t.state) : `<p class="dtr-figure${t.over ? ' over' : ''}">${bigFigure(t.value)}</p>
      <p>${esc(t.summary)}</p>
      <p class="dtr-balance ${t.balance.tone}">${esc(t.balance.text)}</p>`}</div>`;

  function day(d) {
    if (d.state) return waiting(d.state);
    const figure = d.free ? esc(d.value) : bigFigure(d.value);
    return `<div class="dtr-lead">
        <h2>${esc(d.label)}</h2>
        <p class="dtr-figure${d.over ? ' over' : ''}${d.free ? ' word' : ''}">${figure}</p>
        <p>${esc(d.summary)}</p>
        ${d.away || d.mark ? `<p class="neg">${esc(d.away || d.mark)}</p>` : ''}
        ${d.work ? `<p class="dtr-note">${esc(d.work)}</p>` : ''}
      </div>
      <div class="dtr-rest">${d.rest.map(rest).join('')}</div>`;
  }

  function facts(items) {
    if (items.state) return '';
    return `<dl class="dtr-facts">${items.map(({ label, value, note, tone }) => `<div>
      <dt>${esc(label)}</dt><dd class="${tone || ''}">${esc(value)}</dd>${note ? `<dd class="dtr-note">${esc(note)}</dd>` : ''}</div>`).join('')}</dl>`;
  }

  /* Month */

  const tipFor = d => (d.done === null ? `${d.name}\n${fmt(d.due)} due by then`
    : `${d.name}\n${fmt(d.min)} productive\nMonth ${signed(d.done - d.due)} against pace`);
  const hits = points => `<div class="dtr-hits" aria-hidden="true">${points.map((d, i) =>
    `<i class="dtr-hit${i > points.length * .75 ? ' end' : i < points.length * .25 ? ' start' : ''}" data-tip="${esc(tipFor(d))}"></i>`).join('')}</div>`;
  const ticks = points => `<div class="dtr-ticks" aria-hidden="true">${points.map((d, i) =>
    (i % 7 === 0 ? `<span style="left:${p((i + .5) / points.length)}">${d.day}</span>` : '')).join('')}</div>`;
  const key = items => `<ul class="dtr-key">${items.map(([id, label]) => `<li class="${id}">${label}</li>`).join('')}</ul>`;

  // Running total against the straight way to the target
  function monthDrawing({ points, target }) {
      const n = points.length;
      const max = Math.max(target, ...points.map(d => d.done ?? 0)) * 1.04 || 1;
      const x = i => ((i / n) * 1000).toFixed(1);
      const y = v => (200 - (v / max) * 200).toFixed(1);
      const logged = points.filter(d => d.done !== null);
      const line = `M0,200 ${logged.map((d, i) => `L${x(i + 1)},${y(d.done)}`).join(' ')}`;
      const last = logged.at(-1);
      return `${key([['line', 'Logged'], ['pace', 'Pace to target']])}
        <div class="dtr-plot"><svg viewBox="0 0 1000 200" preserveAspectRatio="none" aria-hidden="true">
          ${last ? `<path class="area" d="${line} L${x(logged.length)},200 Z"/>` : ''}
          <path class="pace" d="M0,200 ${points.map((d, i) => `L${x(i + 1)},${y(d.due)}`).join(' ')}"/>
          ${last ? `<path class="line" d="${line}"/>` : ''}</svg>
          ${last ? `<b class="dtr-dot" style="left:${p(logged.length / n)};top:${p(y(last.done) / 200)}"></b>` : ''}${hits(points)}</div>${ticks(points)}`;
  }

  const total = m => `<p class="dtr-total"><strong>${fmt(m.total)}</strong> of ${fmt(m.target)}</p>
    <p class="dtr-balance ${m.balance.tone}">${esc(m.balance.text)}</p>`;

  // DeskTime's own productivity bar is laid over the empty slot by content.js. The month drawing is for pages without that bar
  const BAR_KEY = { good: 'Productive', neutral: 'Neutral', bad: '<span class="bar-explicit">Unproductive</span><span class="bar-inferred">Other online</span>', offline: 'Offline' };
  function month(m) {
    if (m.bar) return `<div class="dtr-slot" data-dtr-slot><svg class="dtr-layer" aria-hidden="true"><path class="dtr-rails"/><path data-kind="good"/><path data-kind="neutral"/><path data-kind="bad"/><path data-kind="offline"/></svg></div>${key(Object.keys(BAR_KEY).map(k => [`bar-${k}`, BAR_KEY[k]]))}`;
    const head = `<header><h2>${esc(m.title)}</h2>${step(m.prev, m.next, 'month')}</header>`;
    if (m.state) return head + waiting(m.state);
    return `${head}<div class="dtr-result">${total(m)}</div>
      <figure class="dtr-chart" aria-label="${esc(`${fmt(m.total)} logged of ${fmt(m.target)}, ${m.balance.text}`)}">${monthDrawing(m)}</figure>`;
  }

  /* Calendar: an index for opening and marking days, not a report */

  const SPOKEN = { met: 'target met', under: 'under target', extra: 'worked on a day off', off: 'day off' };
  // Everything a day shows through colour or position, as one sentence for screen readers
  const spoken = d => [d.name, d.today ? 'today' : '', d.min ? `${fmt(d.min)} productive` : '', d.label, d.mark, SPOKEN[d.status],
    d.in ? `arrived ${d.in}` : '', d.out ? `left ${d.out}` : '', d.target ? `target ${fmt(d.target)}` : ''].filter(Boolean).join(', ');

  // Month name, paging and total above the calendar
  const monthHead = m => `<header><h2>${esc(m.title)}</h2>${step(m.prev, m.next, 'month')}</header>
    ${m.target ? `<p class="dtr-month-line"><strong>${fmt(m.total)}</strong> of ${fmt(m.target)} · <span class="${m.balance.tone}">${esc(m.balance.text)}</span></p>` : ''}`;

  function calendar({ state, days, offset, selected, month }) {
    if (state) return `${monthHead(month)}${waiting(state)}`;
    const names = Array.from({ length: 7 }, (_, i) => days[(i - offset + 7) % 7].short);
    return `${monthHead(month)}
      <div class="dtr-mini"><div class="dtr-mini-head" aria-hidden="true">${names.map(n => `<span>${esc(n.slice(0, 2))}</span>`).join('')}</div>
      <ol>${days.map((d, i) => `<li${i ? '' : ` style="grid-column-start:${offset + 1}"`}><a class="${d.status}${d.today ? ' today' : ''}${d.mark === 'Half day' ? ' halfday' : ''}" href="${d.href}" data-dtr-day="${d.key}"${d.key === selected ? ' aria-current="date"' : ''} aria-label="${esc(spoken(d))}" title="${esc([d.min ? fmt(d.min) : '', d.label, d.mark].filter(Boolean).join(', '))}">${d.day}</a></li>`).join('')}</ol></div>
      ${key([['under', 'Under target'], ['leave', 'Leave'], ['holiday', 'Holiday']])}`;
  }

  /* Leave and pay */

  // Money stays blurred until the eye button is held
  const money = (n, sign = '') => `<span class="dtr-money">${sign}${Math.round(n).toLocaleString('en-IN')}</span>`;
  const plural = n => `${n} day${n === 1 ? '' : 's'}`;
  const row = (label, value, note = '', tone = '') =>
    `<div class="dtr-row"><span>${label}${note ? `<small>${note}</small>` : ''}</span><b class="${tone}">${value}</b></div>`;

  function leave({ state, taken, allowance, pending, absent, half, offWorked, since, carry, pre }) {
    if (state) return `<h2>Leave</h2><p class="dtr-empty" role="status">${state === 'loading' ? 'Loading earlier months' : 'Earlier months did not load. Refresh the page to try again.'}</p>`;
    const pips = Array.from({ length: allowance }, (_, i) =>
      `<i class="${taken >= i + 1 ? 'full' : taken > i ? 'half' : ''}"></i>`).join('');
    const over = taken > allowance;
    return `<h2>Leave</h2>
      <p class="dtr-mid"><strong class="${over ? 'neg' : ''}">${over ? plural(taken - allowance) : plural(allowance - taken)}</strong> ${over ? 'over allowance' : 'remaining'}</p>
      <div class="dtr-pips" role="img" aria-label="${taken} of ${allowance} leave days taken">${pips}</div>
      <p class="dtr-note">${taken} of ${allowance} taken since ${esc(since)}</p>
      ${row('Pending to settle', plural(pending), '', pending ? 'neg' : '')}
      ${row('Away this month', plural(absent), half ? `Includes ${half} half day${half === 1 ? '' : 's'}` : '')}
      ${offWorked ? row('Days off worked', plural(offWorked)) : ''}
      <details><summary>Leave settings</summary>
        <label class="dtr-row"><span>Carry last year’s pending</span><input data-dtr-carry type="checkbox"${carry ? ' checked' : ''}></label>
        <label class="dtr-row"><span>Taken before DeskTime</span><input data-dtr-pre type="number" min="0" step="0.5" value="${pre || ''}" placeholder="0"></label></details>`;
  }

  function pay({ salary, dayPay, absent, settled, net, current, ready, state }) {
    const field = `<label class="dtr-row"><span>Monthly salary</span><input data-dtr-salary class="dtr-money" type="text" inputmode="numeric" autocomplete="off" spellcheck="false" value="${salary || ''}" placeholder="Amount"></label>`;
    if (!salary) return `<h2>Pay</h2><p class="dtr-empty">Enter your monthly salary to see deductions and net pay</p>${field}`;
    return `<header><h2>Pay</h2><button type="button" data-dtr-eye class="dtr-button" aria-label="Hold to show pay">${icon('eye')}Hold to show</button></header>
      ${ready ? `<p class="dtr-mid"><strong>${money(net)}</strong> net${current ? ' so far' : ''}</p>
        ${row('Deduction', absent ? money(absent * dayPay, '−') : '0', absent ? `${plural(absent)} at ${money(dayPay)}` : 'No leave this month', absent ? 'neg' : '')}
        ${settled ? row('Settled', money(settled * dayPay, '+'), `${plural(settled)} refunded`, 'pos') : ''}`
      : `<p class="dtr-empty" role="status">${state === 'failed' ? 'Needs the leave record, which did not load' : 'Loading the leave record'}</p>`}
      <details><summary>Pay settings</summary>${field}</details>`;
  }

  // Changes only what DeskTime lists under the board
  function detail({ view, day, month }) {
    const tab = (id, label, href) => `<a href="${href}"${view === id ? ' aria-current="page"' : ''}>${label}</a>`;
    return `<h2>Apps and activity</h2><nav class="dtr-seg" aria-label="Period for apps and activity">${tab('day', 'Day', day)}${tab('month', 'Month', month)}</nav>`;
  }

  return { fmt, header, day, facts, month, leave, pay, calendar, detail };
})();
