// Board markup. Pure functions: content.js passes a plain model and the theme, each region comes back as an HTML string.
// Each theme draws the day, the week and the month in its own way; the figures and the spoken text are the same.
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

  const THEMES = [['daylight', 'Daylight'], ['timecard', 'Timecard'], ['night', 'Night shift']];

  function header({ title, person, prev, next, now, isNow, date, custom }, theme) {
    const picks = custom ? [...THEMES, ['custom', 'Custom']] : THEMES;
    const active = custom === 'on' ? 'custom' : theme;
    return `<div class="dtr-when"><h1>${esc(title)}</h1>${person ? `<span class="dtr-person">${esc(person)}</span>` : ''}
        ${step(prev, next, 'day')}
        ${isNow ? '' : `<a class="dtr-today-link" href="${now}">Go to today</a>`}</div>
      <label class="dtr-jump"><span>Go to date</span><input type="date" data-dtr-jump value="${date}"></label>
      <div class="dtr-seg" role="group" aria-label="Theme">${picks.map(([id, label]) =>
        `<button type="button" data-dtr-theme-pick="${id}" aria-pressed="${active === id}">${label}</button>`).join('')}</div>`;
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
        <button type="button" class="dtr-button" data-dtr-day="${d.key}" data-dtr-mark aria-haspopup="menu" aria-label="Mark day: ${esc(d.name)}, holiday or half day">Mark day</button>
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

  const monthDrawings = {
    // Running total against the straight way to the target
    daylight({ points, target }) {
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
    },
    // Balance in ink above the line, debt in red below it, then the week ledger
    timecard({ points, offset }) {
      const gaps = points.map(d => (d.done === null ? 0 : d.done - d.due));
      const top = Math.max(30, ...gaps);
      const low = Math.max(30, ...gaps.map(v => -v));
      const all = top + low;
      const bars = points.map((d, i) => {
        const g = gaps[i];
        return d.done === null ? '' : `<i class="${g < 0 ? 'neg' : ''}" style="left:${p((i + .2) / points.length)};width:${p(.6 / points.length)};${g < 0 ? `top:${p(top / all)}` : `bottom:${p(low / all)}`};height:${p(Math.max(Math.abs(g), all * .008) / all)}"></i>`;
      }).join('');
      const weeks = [];
      points.forEach((d, i) => { (weeks[Math.floor((i + offset) / 7)] ??= []).push(d); });
      const rows = weeks.filter(w => w.some(d => d.target || d.min)).map(w => {
        const seen = w.filter(d => !d.future);
        const min = seen.reduce((s, d) => s + d.min, 0);
        const due = seen.reduce((s, d) => s + d.target, 0);
        return `<tr${w.some(d => d.today) ? ' class="today"' : ''}><th scope="row">${w[0].day}–${w.at(-1).day}</th>
          <td>${min ? fmt(min) : ''}</td><td>${fmt(w.reduce((s, d) => s + d.target, 0))}</td><td class="${min < due ? 'neg' : ''}">${seen.length && due ? signed(min - due) : ''}</td></tr>`;
      }).join('');
      return `${key([['plus', 'Ahead of pace'], ['minus', 'Behind pace']])}
        <div class="dtr-balance-plot"><b style="top:${p(top / all)}"></b>${bars}${hits(points)}</div>${ticks(points)}
        <table class="dtr-ledger"><thead><tr><th scope="col">Days</th><th scope="col">Worked</th><th scope="col">Target</th><th scope="col">Balance</th></tr></thead><tbody>${rows}</tbody></table>`;
    },
    // Every day as a stack of hours, with its own target line
    night({ points }) {
      const top = Math.max(600, ...points.map(d => Math.max(d.min, d.target)));
      const max = Math.ceil(top / 60) * 60;
      return `${key([['met', 'Target met'], ['under', 'Under target'], ['mark', 'Day target']])}
        <div class="dtr-stacks" style="--hours:${max / 60}">${points.map(d => `<i class="${d.status}${d.today ? ' today' : ''}"><i style="height:${p(d.min / max)}"></i>${d.target ? `<b style="bottom:${p(d.target / max)}"></b>` : ''}</i>`).join('')}${hits(points)}</div>${ticks(points)}`;
    },
  };

  const total = m => `<p class="dtr-total"><strong>${fmt(m.total)}</strong> of ${fmt(m.target)}</p>
    <p class="dtr-balance ${m.balance.tone}">${esc(m.balance.text)}</p>`;

  // DeskTime's own productivity bar is laid over the empty slot by content.js. The month drawing is for pages without that bar
  const BAR_KEY = { good: 'Productive', neutral: 'Neutral', bad: '<span class="bar-explicit">Unproductive</span><span class="bar-inferred">Other online</span>', offline: 'Offline' };
  function month(m, theme) {
    if (m.bar) return `<div class="dtr-slot" data-dtr-slot><svg class="dtr-layer" aria-hidden="true"><path class="dtr-rails"/><path data-kind="good"/><path data-kind="neutral"/><path data-kind="bad"/><path data-kind="offline"/></svg></div>${key(Object.keys(BAR_KEY).map(k => [`bar-${k}`, BAR_KEY[k]]))}`;
    const head = `<header><h2>${esc(m.title)}</h2>${step(m.prev, m.next, 'month')}</header>`;
    if (m.state) return head + waiting(m.state);
    return `${head}<div class="dtr-result">${total(m)}</div>
      <figure class="dtr-chart" aria-label="${esc(`${fmt(m.total)} logged of ${fmt(m.target)}, ${m.balance.text}`)}">${monthDrawings[theme](m)}</figure>`;
  }

  /* Week */

  const dayWord = d => d.label || (!d.target ? 'Off' : d.min || d.future ? '' : '0m');
  const weekDrawings = {
    daylight(days) {
      const max = Math.max(...days.map(d => Math.max(d.min, d.target))) * 1.05 || 1;
      return `<ol class="dtr-week">${days.map(d => `<li class="${d.status}${d.today ? ' today' : ''}">
        <a href="${d.href}" aria-label="${esc(spoken(d))}"><span>${esc(d.short)}</span>
        <i class="dtr-track"><i style="width:${p(d.min / max)}"></i>${d.target ? `<b style="left:${p(d.target / max)}"></b>` : ''}</i>
        <span class="dtr-val">${d.min ? fmt(d.min) : esc(dayWord(d))}</span></a></li>`).join('')}</ol>`;
    },
    timecard: days => `<table class="dtr-ledger punches"><thead><tr><th scope="col">Day</th><th scope="col">In</th><th scope="col">Out</th><th scope="col">Worked</th><th scope="col">Balance</th></tr></thead>
      <tbody>${days.map(d => `<tr class="${d.status}${d.today ? ' today' : ''}"><th scope="row"><a href="${d.href}" aria-label="${esc(spoken(d))}">${esc(d.short)} ${d.day}</a></th>
      ${d.min || d.in ? `<td>${esc(d.in || '')}</td><td>${esc(d.out || '')}</td><td>${fmt(d.min)}</td><td class="${d.min < d.target && !d.today ? 'neg' : ''}">${d.today && d.min < d.target ? '' : signed(d.min - d.target)}</td>`
        : `<td colspan="4" class="word">${esc(dayWord(d))}</td>`}</tr>`).join('')}</tbody></table>`,
    night(days) {
      const max = Math.max(600, ...days.map(d => Math.max(d.min, d.target)));
      const n = Math.ceil(max / 30);
      return `<ol class="dtr-week cells">${days.map(d => `<li class="${d.status}${d.today ? ' today' : ''}">
        <a href="${d.href}" aria-label="${esc(spoken(d))}"><span>${esc(d.short)}</span>
        <i class="dtr-cells">${Array.from({ length: n }, (_, i) => `<i class="${(i + .5) * 30 <= d.min ? 'on' : ''}${d.target && i === Math.ceil(d.target / 30) - 1 ? ' mark' : ''}"></i>`).join('')}</i>
        <span class="dtr-val">${d.min ? fmt(d.min) : esc(dayWord(d))}</span></a></li>`).join('')}</ol>`;
    },
  };

  function week(w, theme) {
    const head = `<header><h2>${w.title} <small>${esc(w.dates)}</small></h2>${step(w.prev, w.next, 'week')}</header>`;
    if (w.state) return head + waiting(w.state);
    return `${head}<div class="dtr-result">${total(w)}</div>${weekDrawings[theme](w.days)}`;
  }

  /* Calendar: an index for opening and marking days, not a report */

  const SPOKEN = { met: 'target met', under: 'under target', extra: 'worked on a day off', off: 'day off' };
  // Everything a day shows through colour or position, as one sentence for screen readers
  const spoken = d => [d.name, d.today ? 'today' : '', d.min ? `${fmt(d.min)} productive` : '', d.label, d.mark, SPOKEN[d.status],
    d.in ? `arrived ${d.in}` : '', d.out ? `left ${d.out}` : '', d.target ? `target ${fmt(d.target)}` : ''].filter(Boolean).join(', ');

  function calendar({ state, days, offset, selected }) {
    if (state) return `<h2>Days</h2>${waiting(state)}`;
    const names = Array.from({ length: 7 }, (_, i) => days[(i - offset + 7) % 7].short);
    return `<h2>Days</h2>
      <div class="dtr-mini"><div class="dtr-mini-head" aria-hidden="true">${names.map(n => `<span>${esc(n.slice(0, 2))}</span>`).join('')}</div>
      <ol>${days.map((d, i) => `<li${i ? '' : ` style="grid-column-start:${offset + 1}"`}><a class="${d.status}${d.today ? ' today' : ''}${d.mark === 'Half day' ? ' halfday' : ''}" href="${d.href}" data-dtr-day="${d.key}"${d.key === selected ? ' aria-current="date"' : ''} aria-label="${esc(spoken(d))}" title="${esc([d.min ? fmt(d.min) : '', d.label, d.mark].filter(Boolean).join(', '))}">${d.day}</a></li>`).join('')}</ol></div>
      ${key([['under', 'Under target'], ['leave', 'Leave'], ['holiday', 'Holiday']])}
      <p class="dtr-note">Right-click a day to mark a holiday or half day</p>`;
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
  function detail({ view, day, week, month }) {
    const tab = (id, label, href) => `<a href="${href}"${view === id ? ' aria-current="page"' : ''}>${label}</a>`;
    return `<h2>Apps and activity</h2><nav class="dtr-seg" aria-label="Period for apps and activity">${tab('day', 'Day', day)}${tab('week', 'Week', week)}${tab('month', 'Month', month)}</nav>`;
  }

  return { fmt, header, day, facts, month, week, leave, pay, calendar, detail };
})();
