(() => {
  const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july',
    'august', 'september', 'october', 'november', 'december'];
  const SHORT = MONTHS.map(m => m.slice(0, 3));
  const DAY = '(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun)';
  const DATE = `${DAY}, ([A-Za-z]+) (\\d{1,2}), (\\d{4})`;
  const RANGE_RE = new RegExp(`${DATE}(?:\\s*-\\s*${DATE})?`);

  const DEFAULTS = { dailyTarget: '8:30', endOfDay: '18:30', startOfDay: '', workDays: [1, 2, 3, 4, 5], dayTargets: {}, holidays: [], halfDays: [], salaries: {}, carryOver: {}, preLeaves: {}, darkMode: true };
  // Company rule: one day's pay = monthly salary × 12 / 250
  const PAID_DAYS_PER_YEAR = 250;
  // Weekly early-leave reserve; month surplus beyond it becomes late-arrival allowance
  const EARLY_LEAVE_WEEKLY_MIN = 90;

  let targetMin = 8 * 60 + 30;
  let endOfDayMin = 18 * 60 + 30;
  let startOfDayMin = null;
  let workDays = DEFAULTS.workDays;
  // Per-weekday target overrides in minutes, keyed by Date#getDay()
  let dayTargetMin = {};
  let customHolidays = [];
  let customHalfDays = [];
  // Monthly salary per person, keyed by employee id ('me' on /app/my)
  let salaries = {};
  // Employee ids allowed to settle last leave year's pending absences
  let carryOver = {};
  // Leaves per person taken before DeskTime tracking began (DeskTime has no record of them)
  let preLeaves = {};
  // Last allowance computed on month view: { day, min, surplus, at }
  let lateSnapshot = null;

  function applySettings(data) {
    if ('dailyTarget' in data) targetMin = parseTarget(data.dailyTarget);
    if ('endOfDay' in data) endOfDayMin = parseTarget(data.endOfDay);
    if ('startOfDay' in data) startOfDayMin = data.startOfDay ? parseTarget(data.startOfDay) : null;
    if ('workDays' in data) workDays = data.workDays || DEFAULTS.workDays;
    if ('dayTargets' in data) {
      dayTargetMin = {};
      for (const [day, value] of Object.entries(data.dayTargets || {})) dayTargetMin[day] = parseTarget(value);
    }
    if ('holidays' in data) customHolidays = data.holidays || [];
    if ('halfDays' in data) customHalfDays = data.halfDays || [];
    if ('salaries' in data) salaries = data.salaries || {};
    if ('carryOver' in data) carryOver = data.carryOver || {};
    if ('preLeaves' in data) preLeaves = data.preLeaves || {};
    if ('darkMode' in data) document.documentElement.classList.toggle('dtr-dark', data.darkMode !== false);
  }

  chrome.storage.sync.get(DEFAULTS, (data) => {
    applySettings(data);
    scheduleUpdate();
  });
  chrome.storage.local.get({ lateSnapshot: null }, (data) => {
    lateSnapshot = data.lateSnapshot;
    scheduleUpdate();
  });
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local') {
      if (changes.lateSnapshot) {
        lateSnapshot = changes.lateSnapshot.newValue ?? null;
        scheduleUpdate();
      }
      return;
    }
    const data = {};
    for (const key of Object.keys(DEFAULTS)) if (changes[key]) data[key] = changes[key].newValue ?? DEFAULTS[key];
    if (Object.keys(data).length) {
      applySettings(data);
      scheduleUpdate();
    }
  });

  function toKey(d) {
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  function fmtDays(n) {
    return `${n} day${n === 1 ? '' : 's'}`;
  }

  function parseTarget(s) {
    const [h, m] = String(s).split(':').map(Number);
    return (h || 0) * 60 + (m || 0);
  }

  function fmt(min) {
    min = Math.max(0, Math.round(min));
    const h = Math.floor(min / 60);
    return h ? `${h}h${min % 60 ? ` ${min % 60}m` : ''}` : `${min}m`;
  }

  function fmtClock(date) {
    return date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', hourCycle: 'h23' });
  }

  // "8:56 AM" (DeskTime's format) -> same clock style as fmtClock
  function toClock(text) {
    const m = text.match(/(\d{1,2}):(\d{2})\s*(AM|PM)/i);
    if (!m) return text;
    const d = new Date();
    d.setHours((+m[1] % 12) + (/pm/i.test(m[3]) ? 12 : 0), +m[2], 0, 0);
    return fmtClock(d);
  }

  function parseDuration(text) {
    const t = text.replace(/\s+/g, '');
    const m = t.match(/^(?:(\d+)h)?(?:(\d+)m)?$/);
    if (!m || (!m[1] && !m[2])) return null;
    return (+m[1] || 0) * 60 + (+m[2] || 0);
  }

  function makeDate(monthName, day, year) {
    return new Date(+year, MONTHS.indexOf(monthName.toLowerCase()), +day);
  }

  function sameDay(a, b) {
    return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
  }

  // Parent element of first text node matching test. Walks text nodes only, so
  // cost is linear in page size (element.textContent per element is quadratic).
  function findTextParent(test) {
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      if (test(n.textContent) && n.parentElement !== document.body) return n.parentElement;
    }
    return null;
  }

  // Element whose own text (ignoring child elements like icons) equals the title; cached while attached
  const titleCache = new Map();
  function findTitle(title) {
    const cached = titleCache.get(title);
    if (cached?.isConnected) return cached;
    const el = findTextParent(t => t.trim() === title);
    if (el) titleCache.set(title, el);
    return el;
  }

  // Walk up from title element until ancestor holds a value matching test
  function findCard(titleEl, test) {
    let el = titleEl;
    for (let i = 0; i < 6 && el; i++) {
      el = el.parentElement;
      if (el && test(el)) return el;
    }
    return null;
  }

  // Main duration value of a DeskTime card, e.g. 'Productive time' or 'Time at work'
  const durationCards = new Map();
  function readCardMinutes(cardTitle) {
    let card = durationCards.get(cardTitle);
    if (!card?.isConnected || card.querySelector('.dt-typography-h6')?.textContent.trim() !== cardTitle) {
      durationCards.delete(cardTitle);
      card = [...document.querySelectorAll('.dt-card')].find(el =>
        el.querySelector('.dt-typography-h6')?.textContent.trim() === cardTitle);
      if (card) durationCards.set(cardTitle, card);
    }
    if (card) {
      const body = card.querySelector('.card-body');
      const valueEl = body?.querySelector('h1, h2, h3') || body;
      const m = valueEl?.textContent.replace(/\s+/g, '').match(/(?:(\d+)h)?(\d+)m|(\d+)h/);
      if (m) return m[3] ? +m[3] * 60 : (+m[1] || 0) * 60 + +m[2];
    }
    return readCardMinutesFallback(cardTitle);
  }

  function readCardMinutesFallback(cardTitle) {
    const titleEl = findTitle(cardTitle);
    if (!titleEl) return null;
    const card = findCard(titleEl, el => /\d+\s*[hm]/.test(el.textContent.replace(cardTitle, '')));
    if (!card) return null;
    // First element whose whole text is a duration; main value precedes "Average"
    for (const el of card.querySelectorAll('*')) {
      const min = parseDuration(el.textContent.trim());
      if (min !== null) return min;
    }
    return null;
  }

  // Whose page this is: employee id on /app/employee/ID/..., 'me' on /app/my
  function personKey() {
    return location.pathname.match(/\/app\/employee\/(\d+)/)?.[1] ?? 'me';
  }

  // URL forms: /app/my (today), /app/my/YYYY-MM-DD, /app/my/YYYY-MM-DD/week|month; same under /app/employee/ID
  function readRangeFromUrl() {
    const m = location.pathname.match(/\/app\/(?:my|employee\/\d+)(?:\/(\d{4})-(\d{2})-(\d{2}))?(?:\/(day|week|month))?\/?$/);
    if (!m) return null;
    const date = m[1] ? new Date(+m[1], +m[2] - 1, +m[3]) : new Date(new Date().setHours(0, 0, 0, 0));
    const view = m[4] || 'day';
    if (view === 'month') {
      const start = new Date(date.getFullYear(), date.getMonth(), 1);
      const end = new Date(date.getFullYear(), date.getMonth() + 1, 0);
      return { start, end, isRange: true };
    }
    if (view === 'week') {
      const start = new Date(date);
      start.setDate(date.getDate() - ((date.getDay() + 6) % 7)); // Monday
      const end = new Date(start);
      end.setDate(start.getDate() + 6);
      return { start, end, isRange: true };
    }
    return { start: date, end: date, isRange: false };
  }

  function readRange() {
    const fromUrl = readRangeFromUrl();
    if (fromUrl) return fromUrl;
    const m = document.body.innerText.match(RANGE_RE);
    if (!m) return null;
    const start = makeDate(m[1], m[2], m[3]);
    const end = m[4] ? makeDate(m[4], m[5], m[6]) : start;
    return { start, end, isRange: !!m[4] };
  }

  let holidayBanner = null;
  function readHolidays(start, end) {
    const result = [];
    // User-specified holidays from popup (YYYY-MM-DD)
    for (const s of customHolidays) {
      const [y, mo, d] = s.split('-').map(Number);
      const date = new Date(y, mo - 1, d);
      if (date >= start && date <= end) result.push(date);
    }
    if (!holidayBanner?.isConnected) holidayBanner = findTextParent(t => /Public Holiday/i.test(t));
    const banner = holidayBanner;
    if (!banner) return result;
    const container = banner.parentElement || banner;
    const re = /(\d{1,2})\.([A-Za-z]{3})/g;
    let m;
    while ((m = re.exec(container.textContent))) {
      const mi = SHORT.indexOf(m[2].toLowerCase());
      if (mi < 0) continue;
      // Range may span year boundary (week view); pick year that falls in range
      for (const y of new Set([start.getFullYear(), end.getFullYear()])) {
        const d = new Date(y, mi, +m[1]);
        if (d >= start && d <= end) result.push(d);
      }
    }
    return result;
  }

  // Date from calendar cell: <td onclick="...app/my/YYYY-MM-DD'"> (or app/employee/ID/YYYY-MM-DD)
  function cellDate(td) {
    const m = (td.getAttribute('onclick') || '').match(/\/app\/(?:my|employee\/\d+)\/(\d{4}-\d{2}-\d{2})/);
    return m ? m[1] : null;
  }

  // Leave year starts on the 1st of Diwali's month (Diwali on day 1-15) or of the next month (16+)
  // shortcut: Diwali dates hardcoded, add later years here before 2031
  const DIWALI = { 2024: '2024-11-01', 2025: '2025-10-20', 2026: '2026-11-08', 2027: '2027-10-29',
    2028: '2028-10-17', 2029: '2029-11-05', 2030: '2030-10-26' };
  const LEAVES_PER_YEAR = 18;

  function yearStartFor(year) {
    if (!DIWALI[year]) return null;
    const [y, m, d] = DIWALI[year].split('-').map(Number);
    return new Date(y, d <= 15 ? m - 1 : m, 1);
  }

  function leaveYearStart(date) {
    const start = yearStartFor(date.getFullYear());
    if (!start) return null;
    return date < start ? yearStartFor(date.getFullYear() - 1) : start;
  }

  function monthKey(d) {
    return toKey(d).slice(0, 7);
  }

  // Productive time on a finished working day: under 4h = full-day leave, 4h-5h = half-day leave.
  // The hours still count toward the monthly target (DeskTime's own totals).
  const HALF_DAY_MIN = [240, 300];

  // Absence Calendar entry (e.g. "Personal Leave"): cell text beyond the day number. No paid leave, so every type is unpaid.
  // shortcut: business trips etc. count as leave too, add an exclusion list if such types get used
  function isAwayEntry(text) {
    const rest = text.replace(/\s+/g, ' ').trim().replace(/^\d{1,2}\b/, '').trim();
    return rest !== '' && !/^Working\b/.test(rest);
  }

  // One month's calendar as day keys: { absent, worked, ph, half, short, cells }
  // (ph = DeskTime public holidays, short = under 4h, cells = calendar cells seen for the month)
  function readMonth(root, ym) {
    const out = { absent: [], worked: [], ph: [], half: [], short: [], cells: 0 };
    const today = toKey(new Date());
    for (const td of root.querySelectorAll('td[onclick]')) {
      const key = cellDate(td);
      if (!key?.startsWith(ym)) continue;
      out.cells++;
      const text = td.textContent;
      if (/Arrived at/.test(text)) {
        out.worked.push(key);
        const p = text.match(/Productive time:\s*(?:(\d+)h)?\s*(?:(\d+)m)?/);
        const min = p ? (+p[1] || 0) * 60 + (+p[2] || 0) : null;
        // Today is still in progress, so it can't be judged yet
        if (key < today && min !== null) {
          if (min < HALF_DAY_MIN[0]) out.short.push(key);
          else if (min <= HALF_DAY_MIN[1]) out.half.push(key);
        }
      } else if (/Public Holiday/.test(text)) {
        out.ph.push(key);
      } else if (/\bAbsent\b/.test(text) || isAwayEntry(text)) {
        out.absent.push(key);
      }
    }
    return out;
  }

  // Absences on working days, and days worked on a weekend/holiday (each settles one absence)
  // shortcut: any attendance on an off day settles a full absence, add a minimum-hours rule if needed
  // Absences before trackedFrom (first day ever tracked) are ignored: DeskTime marks every pre-tracking weekday Absent
  function tally(month, trackedFrom = '') {
    const off = key => {
      const [y, mo, d] = key.split('-').map(Number);
      return !workDays.includes(new Date(y, mo - 1, d).getDay()) || customHolidays.includes(key) || month.ph.includes(key);
    };
    // Company half days (marked in the popup) already halve the target, so short hours there are no leave
    const leaveDay = k => !off(k) && !customHalfDays.includes(k);
    const absent = month.absent.filter(k => k >= trackedFrom && !off(k)).length + month.short.filter(leaveDay).length;
    const half = month.half.filter(leaveDay).length;
    return { absent: absent + half / 2, half, offWorked: month.worked.filter(off).length };
  }

  // Earlier months of the leave year, fetched once (page HTML carries the calendar); finished months persist
  const months = new Map();
  const loading = new Set();
  function loadMonth(person, ym) {
    const id = `${person}:${ym}`;
    if (months.has(id) || loading.has(id)) return;
    loading.add(id);
    // Cache key version 4: Absence Calendar entries now count as absent
    const cacheKey = `month4:${id}`;
    chrome.storage.local.get({ [cacheKey]: null }, async (data) => {
      try {
        let month = data[cacheKey];
        if (!month) {
          const base = person === 'me' ? '/app/my' : `/app/employee/${person}`;
          const res = await fetch(`${base}/${ym}-01/month`, { credentials: 'include' });
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          month = readMonth(new DOMParser().parseFromString(await res.text(), 'text/html'), ym);
          // Login or no-access pages also answer 200: no calendar cells means no data, never cache it
          if (!month.cells) throw new Error('no calendar in response');
          if (ym < monthKey(new Date())) chrome.storage.local.set({ [cacheKey]: month });
        }
        months.set(id, month);
      } catch (e) {
        console.warn('[DeskTime Remaining] month load failed', ym, e);
        months.set(id, null);
      } finally {
        loading.delete(id);
        scheduleUpdate();
      }
    });
  }

  // Absence days (Absent or an Absence Calendar entry) in the range. Month view reads its own calendar;
  // week and day views use the fetched month. Absent days carry no target.
  function absentIn(range) {
    const person = personKey();
    const keys = new Set();
    for (const d = new Date(range.start.getFullYear(), range.start.getMonth(), 1); d <= range.end; d.setMonth(d.getMonth() + 1)) {
      const ym = monthKey(d);
      const page = readMonth(document, ym);
      let month = page.cells ? page : months.get(`${person}:${ym}`);
      if (month === undefined) loadMonth(person, ym);
      for (const key of month?.absent || []) keys.add(key);
    }
    return keys;
  }

  // Walk the leave year up to the viewed month. Absences queue as pending; off days worked settle them
  // (earlier months included) and are refunded in the month worked.
  function leaveSummary(range) {
    const person = personKey();
    const start = leaveYearStart(range.start) || range.start;
    // Carry-over people also walk last leave year, so its unsettled absences stay pending
    const prev = carryOver[person] && leaveYearStart(new Date(start.getFullYear(), start.getMonth(), 0));
    const walkFrom = prev || start;
    const thisYear = monthKey(start);
    const list = [];
    for (const d = new Date(walkFrom); d < range.start; d.setMonth(d.getMonth() + 1)) list.push(monthKey(d));
    // Probe: month before the walk, only to learn whether tracking began earlier
    const probeKey = monthKey(new Date(walkFrom.getFullYear(), walkFrom.getMonth() - 1, 1));
    const wanted = [probeKey, ...list];
    const loaded = wanted.map(ym => months.get(`${person}:${ym}`));
    if (loaded.some(m => m === undefined)) {
      wanted.forEach(ym => loadMonth(person, ym));
      return 'loading';
    }
    const [probe, ...data] = loaded;
    if (data.some(m => m === null)) return 'failed';
    data.push(readMonth(document, monthKey(range.start)));
    let pending = 0;
    let taken = 0;
    let current = null;
    const keys = [...list, monthKey(range.start)];
    // First tracked day, only when tracking began inside the walk (probe month had no work).
    // Otherwise '' = tracked all along, and every absence counts.
    // shortcut: a person away the whole probe month looks newly tracked, widen the probe if that happens
    const trackedFrom = probe?.worked.length ? '' : data.flatMap(m => m.worked).sort()[0] || '';
    // Leaves taken before tracking (entered by hand) belong to the leave year tracking began in
    const pre = +preLeaves[person] || 0;
    if (pre && trackedFrom) {
      const [y, mo, d] = trackedFrom.split('-').map(Number);
      const preYear = leaveYearStart(new Date(y, mo - 1, d));
      if (preYear && preYear >= walkFrom) pending += pre;
      if (preYear && monthKey(preYear) === thisYear) taken += pre;
    }
    for (const [i, month] of data.entries()) {
      const { absent, half, offWorked } = tally(month, trackedFrom);
      const settled = Math.min(pending + absent, offWorked);
      if (keys[i] >= thisYear) taken += absent;
      pending += absent - settled;
      current = { absent, half, offWorked, settled };
    }
    return { ...current, taken, pending, start };
  }

  // Money stays blurred until the eye button is held
  function money(n) {
    return `<span class="dtr-money"><span>••••</span><span>${Math.round(n).toLocaleString('en-IN')}</span></span>`;
  }

  const EYE = `<button type="button" data-dtr-eye aria-label="Hold to show salary" title="Hold to show salary">
    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg></button>`;

  // Salary and leave rows: editable monthly salary, deduction/refund, net pay, leave-year totals
  function pushSalary(lines, range) {
    const salary = +salaries[personKey()] || 0;
    const input = `<input data-dtr-salary class="dtr-money" type="text" inputmode="numeric" autocomplete="off" spellcheck="false" value="${salary || ''}" placeholder="Monthly salary" aria-label="Monthly salary">`;
    const carry = `<input data-dtr-carry type="checkbox"${carryOver[personKey()] ? ' checked' : ''} aria-label="Carry last year's pending leaves">`;
    const pre = +preLeaves[personKey()] || 0;
    const preInput = `<input data-dtr-pre type="number" min="0" step="0.5" value="${pre || ''}" placeholder="0" aria-label="Leaves taken before DeskTime tracking">`;
    // One-time setup lives in a collapsed "Pay settings" strip, away from the daily numbers
    const settings = ['settings', [row('Monthly salary', input), row('Carry last year', carry), row('Leaves before tracking', preInput)]];
    lines.push(['group']);
    lines.push(row('Salary', salary ? `${EYE}${money(salary)}` : '—', salary ? '' : 'set in Pay settings'));
    const s = leaveSummary(range);
    if (s === 'loading' || s === 'failed') {
      lines.push(row('Leaves', '', s === 'loading' ? 'loading leave year…' : 'could not load earlier months'));
      lines.push(settings);
      return;
    }
    const dayPay = salary * 12 / PAID_DAYS_PER_YEAR;
    if (s.absent || s.offWorked) {
      const halfNote = s.half ? `incl. ${s.half} half day${s.half === 1 ? '' : 's'}, ` : '';
      lines.push(row('Absent', fmtDays(s.absent), `${halfNote}${fmtDays(s.offWorked)} worked on weekend/holiday`));
    }
    if (salary) {
      lines.push(row('Deduction', s.absent ? `-${money(s.absent * dayPay)}` : '0', `${fmtDays(s.absent)} × ${money(dayPay)}`));
      if (s.settled) lines.push(row('Settled', `+${money(s.settled * dayPay)}`, `${fmtDays(s.settled)} refunded`));
      const current = new Date() <= range.end;
      lines.push(row('Net pay', money(salary - (s.absent - s.settled) * dayPay), current ? 'so far this month' : ''));
    }
    const since = s.start.toLocaleDateString([], { month: 'short', year: 'numeric' });
    lines.push(row('Leaves taken', `${s.taken} of ${LEAVES_PER_YEAR}`, `since ${since}`));
    lines.push(row('Pending to settle', fmtDays(s.pending)));
    lines.push(settings);
  }

  // Non-working weekday/holiday = 0, half day = 0.5, otherwise 1
  function dayWeight(d, holidays) {
    if (!workDays.includes(d.getDay()) || holidays.some(h => sameDay(h, d))) return 0;
    return customHalfDays.includes(toKey(d)) ? 0.5 : 1;
  }

  function targetFor(d) {
    return dayTargetMin[d.getDay()] ?? targetMin;
  }

  // Working-day count and target minutes between two dates, inclusive; absent days carry no target
  function span(from, to, holidays, absent) {
    let days = 0;
    let min = 0;
    const d = new Date(from.getFullYear(), from.getMonth(), from.getDate());
    while (d <= to) {
      const weight = absent.has(toKey(d)) ? 0 : dayWeight(d, holidays);
      days += weight;
      min += weight * targetFor(d);
      d.setDate(d.getDate() + 1);
    }
    return { days, min };
  }

  // Label/value stat line; note is detail after the value
  function row(label, value, note = '') {
    return ['row', label, value, note];
  }

  function isFullMonth(range) {
    const lastDay = new Date(range.start.getFullYear(), range.start.getMonth() + 1, 0);
    return range.start.getDate() === 1 && sameDay(range.end, lastDay);
  }

  function lateRow({ min, surplus }, suffix = '') {
    const notes = [];
    if (min <= 0) {
      notes.push(surplus >= 0 ? `${fmt(surplus)} ahead` : `${fmt(-surplus)} behind`, `need over ${fmt(EARLY_LEAVE_WEEKLY_MIN)}`);
    } else if (startOfDayMin !== null) {
      const arrive = new Date();
      arrive.setHours(0, startOfDayMin + min, 0, 0);
      notes.push(`arrive by ${fmtClock(arrive)}`);
    }
    if (suffix) notes.push(suffix);
    return row('Can arrive late by', min > 0 ? fmt(min) : 'None', notes.join(', '));
  }

  function saveLateSnapshot(surplus) {
    const day = toKey(new Date());
    if (lateSnapshot?.day === day && lateSnapshot.surplus === surplus) return;
    lateSnapshot = { day, min: Math.max(0, surplus - EARLY_LEAVE_WEEKLY_MIN), surplus, at: Date.now() };
    chrome.storage.local.set({ lateSnapshot });
  }

  // Day/week views lack month totals, so show allowance last computed on month view today
  function pushLateSnapshot(lines) {
    if (lateSnapshot?.day === toKey(new Date())) {
      lines.push(lateRow(lateSnapshot, `as of ${fmtClock(new Date(lateSnapshot.at))}`));
    } else {
      lines.push(row('Can arrive late by', '', 'open month view to refresh'));
    }
  }

  function buildDay(productive, date) {
    const half = customHalfDays.includes(toKey(date));
    const dayTarget = half ? targetFor(date) / 2 : targetFor(date);
    const remaining = dayTarget - productive;
    const lines = [];
    if (remaining > 0) {
      lines.push(['big', fmt(remaining)]);
    } else {
      lines.push(['big', `+${fmt(-remaining)}`]);
      lines.push(['small', 'Overtime']);
    }
    // Arrival time comes from DeskTime's own card, which is hidden on day view
    const arrival = [...document.querySelectorAll('.dt-card')].find(el =>
      el.querySelector('.dt-typography-h6')?.textContent.trim() === 'Arrival time')?.querySelector('.card-body')?.textContent.trim();
    if (arrival) lines.push(row('Arrived', toClock(arrival)));
    lines.push(row('Done', fmt(productive), `of ${fmt(dayTarget)}`));
    const today = sameDay(date, new Date());
    if (remaining > 0 && today) {
      lines.push(row('Finish at', fmtClock(new Date(Date.now() + remaining * 60000))));
    }
    if (today && personKey() === 'me') pushLateSnapshot(lines);
    lines.push(['bar', dayTarget ? Math.min(100, productive / dayTarget * 100) : 100]);
    const title = today ? 'Left today' : `Left on ${date.toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' })}`;
    return { title, lines };
  }

  function buildPeriod(productive, range) {
    const holidays = readHolidays(range.start, range.end);
    const absent = absentIn(range);
    // DeskTime's daily average from its (hidden) Productive time card, e.g. "Average 7h 18m"
    const avg = document.querySelector('[data-id="productiveTime"] .avg')?.textContent.replace(/\s+/g, ' ').trim();
    const average = avg ? `${avg.replace(/^Average\s*/i, 'avg ')}/day` : '';
    const total = span(range.start, range.end, holidays, absent);
    const totalDays = total.days;
    const target = total.min;
    const remaining = target - productive;

    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const inRange = today >= range.start && today <= range.end;
    const from = today > range.start ? today : range.start;
    const left = from > range.end ? { days: 0, min: 0 } : span(from, range.end, holidays, absent);
    const daysLeft = left.days;
    const todayWeight = inRange && !absent.has(toKey(today)) ? dayWeight(today, holidays) : 0;

    const lines = [];
    if (remaining > 0) {
      lines.push(['big', fmt(remaining)]);
    } else {
      lines.push(['big', `+${fmt(-remaining)}`]);
      lines.push(['small', 'Overtime']);
    }
    // Target minutes elapsed so far, today included
    const required = target - left.min + todayWeight * targetFor(today);

    // Per-day overrides make the "days × target" breakdown wrong, so drop it then
    const uniform = target === totalDays * targetMin;
    lines.push(row('Target', fmt(target), `${fmtDays(totalDays)}${uniform ? ` × ${fmt(targetMin)}` : ''}`));

    // Projection: assume continuous productive work from now until END_OF_DAY today
    const now = new Date();
    const eod = new Date(now);
    eod.setHours(Math.floor(endOfDayMin / 60), endOfDayMin % 60, 0, 0);

    // Required vs completed through today, with +/- balance (and its projection at END_OF_DAY)
    if (inRange) {
      const diff = productive - required;
      let note = diff >= 0 ? 'ahead of plan' : 'behind plan';
      if (todayWeight > 0 && now < eod) {
        const projDiff = Math.round(diff + (eod - now) / 60000);
        note = `${projDiff >= 0 ? '+' : '-'}${fmt(Math.abs(projDiff))} by ${fmtClock(eod)} if you keep working`;
      }
      lines.push(row('To date', fmt(productive), `of ${fmt(required)} due${average ? `, ${average}` : ''}`));
      const sign = diff >= 0 ? '+' : '-';
      lines.push(row('Balance', `<span class="dtr-${diff >= 0 ? 'pos' : 'neg'}">${sign}${fmt(Math.abs(diff))}</span>`, note));
    } else {
      lines.push(row('Productive', fmt(productive), average));
    }

    if (todayWeight > 0 && now < eod) {
      const projRemaining = remaining - (eod - now) / 60000;
      const projDays = daysLeft - todayWeight;
      const label = `At ${fmtClock(eod)}`;
      if (projRemaining <= 0) lines.push(row(label, `+${fmt(-projRemaining)}`, 'overtime'));
      else if (projDays > 0) lines.push(row(label, `${fmt(projRemaining)} left`, `${fmt(projRemaining / projDays)}/day for ${fmtDays(projDays)}`));
      else lines.push(row(label, `${fmt(projRemaining)} left`, 'no working days left'));
    }

    // Late arrival: month surplus projected to end of today, minus weekly early-leave reserve
    if (inRange) {
      if (isFullMonth(range)) {
        const projected = productive + (todayWeight > 0 && now < eod ? (eod - now) / 60000 : 0);
        const surplus = Math.round(projected - required);
        // Snapshot feeds own day/week views only; other people's months must not overwrite it
        if (personKey() === 'me') {
          saveLateSnapshot(surplus);
          lines.push(lateRow(lateSnapshot));
        } else {
          lines.push(lateRow({ min: Math.max(0, surplus - EARLY_LEAVE_WEEKLY_MIN), surplus }));
        }
      } else if (personKey() === 'me') {
        pushLateSnapshot(lines);
      }
    }
    if (isFullMonth(range)) pushSalary(lines, range);
    const day = d => d.toLocaleDateString([], { day: 'numeric', month: 'short' });
    const title = isFullMonth(range)
      ? `Remaining in ${range.start.toLocaleDateString([], { month: 'long', year: range.start.getFullYear() === today.getFullYear() ? undefined : 'numeric' })}`
      : `Remaining ${day(range.start)} – ${day(range.end)}`;
    return { title, lines };
  }

  function findEffectivenessCard() {
    const marked = document.querySelector('[data-dtr-card]');
    if (marked && marked.isConnected) return marked;
    const titleEl = findTitle('Effectiveness');
    if (!titleEl) return null;
    const card = findCard(titleEl, el => /[\d.]+\s*%/.test(el.textContent));
    if (!card) return null;
    card.setAttribute('data-dtr-card', '');
    titleEl.setAttribute('data-dtr-title', '');
    return card;
  }

  // Functional only: hidden cards and header parts, dark mode, money hidden until the eye button is held
  const STYLES = `
    [data-dtr-hide] { display:none !important; }
    .date-and-period-select-nav :is(.title, .date-picker, #ai-summary-trigger-button) { display:none !important; }
    .date-and-period-select-nav :is(button, a.btn):has(> [class*="icon-circle-question"]:only-child) { display:none !important; }
    /* Dark mode: invert the page, then invert photos back so screenshots look right */
    html.dtr-dark { filter:invert(1) hue-rotate(180deg); background:#fff; }
    html.dtr-dark :is(img, video) { filter:invert(1) hue-rotate(180deg); }
    /* Kept summary cards share the row instead of leaving empty slots; our card takes a double share */
    .row:has(> [data-dtr-hide]) > .col:not([data-dtr-hide]) { flex:1 1 0; max-width:none; }
    .row:has(> [data-dtr-hide]) > .col:has(> [data-dtr-card]) { flex-grow:2; }
    /* Compact page: summary cards lose their decorative sparklines and spare padding,
       sections sit 16px apart, the three apps cards share one row, screenshots run six across */
    .row:has(> [data-dtr-hide]) .dt-card > .card-footer { display:none !important; }
    .row:has(> [data-dtr-hide]) .dt-card > .pt-8 { padding-top:20px !important; margin-bottom:8px !important; }
    .row:has(> [data-dtr-hide]) .dt-card { padding-bottom:20px; }
    .row:has(> [data-dtr-hide]) > .col { margin-bottom:16px !important; }
    .dt-card.mb-8 { margin-bottom:16px !important; }
    :has(> .dt-card--apps) { display:grid; grid-template-columns:2fr 1fr 1fr; column-gap:16px; align-items:start; }
    :has(> .dt-card--apps) > * { grid-column:1 / -1; }
    :has(> .dt-card--apps) > .dt-card--apps { grid-column:auto; }
    .dt-card--apps .appslist { grid-template-columns:1fr !important; }
    .dt-card--apps:not(.dt-card--apps ~ .dt-card--apps) .appslist { grid-template-columns:1fr 1fr !important; }
    /* Long app lists scroll inside their card instead of stretching the page */
    .dt-card--apps > :last-child { max-height:320px; overflow-y:auto; }
    /* Month calendar cells keep Arrived at and Productive time; Left at, Worked for, DeskTime time go */
    td[onclick] p:is(:nth-of-type(2), :nth-of-type(3), :nth-of-type(5)) { display:none; }
    .dt-table--calendar td { height:auto !important; }
    .dt-table--calendar td > div { height:auto !important; min-height:64px; }
    .col:has(> .screenshot-box) { flex:0 0 calc(100% / 6); max-width:calc(100% / 6); }
    /* Our card: DeskTime's own value and sparkline are replaced by the figure and lists */
    [data-dtr-card] > :is(.card-body, .card-footer) { display:none !important; }
    /* One wide card: figure on the left, each stat a column beside it; salary and leave a second strip below */
    .dtr { display:flex; flex-wrap:wrap; align-items:flex-start; gap:16px 48px; padding:0 32px 24px; color:#1f262d;
      font:15px/1.35 "Source Sans Pro", sans-serif; font-variant-numeric:tabular-nums; }
    .dtr-big { margin:0; font-size:36px; font-weight:500; line-height:1; color:#1f262d; }
    .dtr-big.over { color:#4ea819; }
    .dtr-small { margin:4px 0 0; font-size:13px; color:#6b7480; }
    .dtr-groups { flex:1 1 480px; display:grid; gap:16px; }
    /* Stats flow as columns sized to their content, so notes stay on one line */
    .dtr dl { display:flex; flex-wrap:wrap; gap:12px 32px; margin:0; }
    .dtr dl > div { flex:0 1 auto; min-width:110px; }
    .dtr dd small { white-space:nowrap; }
    .dtr dl + dl { padding-top:16px; border-top:1px solid #e3e7ea; }
    .dtr dt { margin:0; color:#6b7480; font-weight:400; }
    .dtr dd { margin:2px 0 0; font-size:18px; font-weight:600; }
    .dtr dd small { display:block; font-size:12px; line-height:1.25; font-weight:400; color:#6b7480; }
    .dtr-pos { color:#4ea819; }
    .dtr-neg { color:#d6453d; }
    .dtr dd:has([data-dtr-eye]) { display:flex; align-items:center; }
    /* Day: progress toward today's target, full width under the stats */
    .dtr-bar { height:6px; border-radius:3px; background:#e3e7ea; overflow:hidden; }
    .dtr-bar > i { display:block; height:100%; background:#4ea819; }
    .dtr-settings { padding-top:12px; border-top:1px solid #e3e7ea; }
    .dtr-settings > summary { width:max-content; color:#6b7480; cursor:pointer; }
    .dtr-settings > summary:hover { color:#1f262d; }
    .dtr-settings > dl { margin-top:12px; }
    .dtr-settings:not([open]) > dl { display:none; }
    /* Empty app cards shrink to their title bar */
    .dt-card--apps[data-dtr-empty] > :not(:first-child) { display:none; }
    .dt-card--apps[data-dtr-empty] .dt-typography-h6::after { content:": none"; font-weight:400; color:#6b7480; }
    .dtr dd input:not([type="checkbox"]) { width:120px; height:28px; padding:0 8px; font:inherit; font-weight:400;
      text-align:right; color:inherit; background:#fff; border:1px solid #cfd5da; border-radius:6px; }
    .dtr dd input:focus-visible, .dtr [data-dtr-eye]:focus-visible { outline:2px solid #4ea819; outline-offset:1px; }
    .dtr dd input[type="checkbox"] { width:16px; height:16px; margin:0; accent-color:#4ea819; vertical-align:middle; }
    .dtr [data-dtr-eye] { margin-right:4px; padding:4px; color:#6b7480; vertical-align:middle;
      background:none; border:0; border-radius:6px; cursor:pointer; touch-action:none; }
    .dtr [data-dtr-eye]:hover, .dtr.dtr-reveal [data-dtr-eye] { color:#1f262d; }
    /* Money shows dots until the eye button is held */
    .dtr-money > :last-child, .dtr.dtr-reveal .dtr-money > :first-child { display:none; }
    .dtr.dtr-reveal .dtr-money > :last-child { display:inline; }
    .dtr-money > :first-child { letter-spacing:1px; color:#6b7480; }
    input.dtr-money { -webkit-text-security:disc; }
    .dtr.dtr-reveal input.dtr-money { -webkit-text-security:none; }`;

  function injectStyles() {
    if (document.getElementById('dtr-styles')) return;
    const style = document.createElement('style');
    style.id = 'dtr-styles';
    style.textContent = STYLES;
    document.head.appendChild(style);
  }

  // Pay settings stay open across re-renders once the user opens them
  let settingsOpen = false;
  document.addEventListener('toggle', e => {
    if (e.target.matches?.('.dtr-settings')) settingsOpen = e.target.open;
  }, true);

  function render(card, { title, lines }) {
    injectStyles();
    const titleEl = card.querySelector('[data-dtr-title]');
    if (titleEl && titleEl.textContent !== title) titleEl.textContent = title;

    // Hide original percentage value
    for (const el of card.querySelectorAll('*')) {
      if (el.children.length === 0 && /^[\d.]+\s*%$/.test(el.textContent.trim())) {
        el.style.display = 'none';
      }
    }

    let box = card.querySelector('[data-dtr]');
    if (!box) {
      box = document.createElement('div');
      box.setAttribute('data-dtr', '');
      box.className = 'dtr';
      const anchor = titleEl?.parentElement;
      if (anchor && anchor.parentElement === card) anchor.after(box);
      else card.appendChild(box);
    }
    // Big figure, then rows as label/value lists; a 'group' line starts a new list (salary and leave)
    const rowHtml = ([, label, text, note]) => `<div><dt>${label}</dt><dd>${text}${note ? `<small>${note}</small>` : ''}</dd></div>`;
    let html = '';
    let tail = '';
    let open = false;
    for (const line of lines) {
      const [kind, value] = line;
      if (kind === 'big') html += `<p class="dtr-big${value.startsWith('+') ? ' over' : ''}">${value}</p>`;
      else if (kind === 'small') html += `<p class="dtr-small">${value}</p>`;
      else if (kind === 'group' && open) { html += '</dl>'; open = false; }
      else if (kind === 'row') {
        if (!open) { html += '<dl>'; open = true; }
        html += rowHtml(line);
      } else if (kind === 'bar') tail += `<div class="dtr-bar" role="presentation"><i style="width:${Math.round(value)}%"></i></div>`;
      else if (kind === 'settings') {
        tail += `<details class="dtr-settings"${settingsOpen ? ' open=""' : ''}><summary>Pay settings</summary><dl>${value.map(rowHtml).join('')}</dl></details>`;
      }
    }
    html = html.replace(/<dl>[\s\S]*$/, m => `<div class="dtr-groups">${m}${open ? '</dl>' : ''}${tail}</div>`);
    // Don't wipe an input while the user is typing in it (a focused button is fine)
    const typing = document.activeElement?.matches('input') && box.contains(document.activeElement);
    if (box.innerHTML !== html && !typing) box.innerHTML = html;
  }

  // DeskTime cards kept per view, by title (apps titles carry a duration, so match the start). Everything else is hidden.
  // Productive time is shown inside our card on every view, so DeskTime's own card goes
  const SHARED = ['Effectiveness', 'Productive apps', 'Unproductive apps', 'Neutral apps'];
  const KEEP = {
    // Day: arrival and productive time live in our card, so their own cards go
    day: [...SHARED, 'Productivity bar', 'Screenshots'],
    period: SHARED,
  };

  function hideCards(view) {
    const keep = KEEP[view];
    for (const card of document.querySelectorAll('.dt-card')) {
      const title = card.querySelector('.dt-typography-h6')?.textContent.trim() || '';
      // The month calendar card has no title; it is kept
      const keepIt = card.hasAttribute('data-dtr-card') || (!title && card.querySelector('td[onclick]'))
        || keep.some(t => title.startsWith(t));
      // Hide the grid column when the card sits in one, so the row closes up
      const target = card.parentElement?.classList.contains('col') ? card.parentElement : card;
      target.toggleAttribute('data-dtr-hide', !keepIt);
      if (card.classList.contains('dt-card--apps')) {
        const empty = /No data collected/i.test(card.textContent);
        card.toggleAttribute('data-dtr-empty', empty);
        // DeskTime's title ends in whitespace, which would show before our ": none"
        const last = empty && card.querySelector('.dt-typography-h6')?.lastChild;
        if (last?.nodeType === Node.TEXT_NODE && last.nodeValue !== last.nodeValue.trimEnd()) last.nodeValue = last.nodeValue.trimEnd();
      }
    }
  }

  function update() {
    injectStyles();
    const card = findEffectivenessCard();
    const productive = readCardMinutes('Productive time');
    const range = readRange();
    if (range) hideCards(range.isRange ? 'period' : 'day');
    if (productive === null || !range || !card) {
      console.debug('[DeskTime Remaining]', { productive, range, card: !!card });
      return;
    }
    render(card, range.isRange ? buildPeriod(productive, range) : buildDay(productive, range.start));
  }

  // Eye button: money shows only while held (pointer, or Space/Enter for keyboard users)
  function setReveal(on) {
    for (const box of document.querySelectorAll('.dtr')) box.classList.toggle('dtr-reveal', on);
  }
  document.addEventListener('pointerdown', e => {
    if (e.target.closest?.('[data-dtr-eye]')) { e.preventDefault(); setReveal(true); }
  });
  for (const type of ['pointerup', 'pointercancel']) document.addEventListener(type, () => setReveal(false));
  window.addEventListener('blur', () => setReveal(false));
  document.addEventListener('keydown', e => {
    if ((e.key === ' ' || e.key === 'Enter') && e.target.matches?.('[data-dtr-eye]')) { e.preventDefault(); setReveal(true); }
  });
  document.addEventListener('keyup', e => {
    if (e.key === ' ' || e.key === 'Enter') setReveal(false);
  });

  // Salary and leave inputs: saved per person on commit (blur/Enter)
  document.addEventListener('change', e => {
    if (e.target.matches?.('[data-dtr-carry]')) {
      const next = { ...carryOver };
      if (e.target.checked) next[personKey()] = true;
      else delete next[personKey()];
      chrome.storage.sync.set({ carryOver: next });
      e.target.blur();
      return;
    }
    if (e.target.matches?.('[data-dtr-pre]')) {
      const value = Math.max(0, Math.round((+e.target.value || 0) * 2) / 2);
      const next = { ...preLeaves };
      if (value) next[personKey()] = value;
      else delete next[personKey()];
      chrome.storage.sync.set({ preLeaves: next });
      // Render skips while focus is inside the card, so let go to show the new totals
      e.target.blur();
      return;
    }
    if (!e.target.matches?.('[data-dtr-salary]')) return;
    // Drop commas/spaces typed like "42,000"
    const value = Math.max(0, Math.round(+e.target.value.replace(/[^\d.]/g, '') || 0));
    const next = { ...salaries };
    if (value) next[personKey()] = value;
    else delete next[personKey()];
    chrome.storage.sync.set({ salaries: next });
    e.target.blur();
  });

  let timer = null;
  const observer = new MutationObserver(() => scheduleUpdate());
  const observerOptions = { childList: true, subtree: true, characterData: true };

  // Keep one pending pass: a busy page must not postpone updates indefinitely.
  function scheduleUpdate() {
    if (document.hidden || timer !== null) return;
    timer = setTimeout(runUpdate, 300);
  }

  function runUpdate() {
    if (timer !== null) clearTimeout(timer);
    timer = null;
    if (document.hidden) return;
    // Rendering changes titles and card contents. Those writes must not schedule another scan.
    observer.disconnect();
    try {
      update();
    } finally {
      observer.observe(document.body, observerOptions);
    }
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      if (timer !== null) clearTimeout(timer);
      timer = null;
    } else {
      runUpdate();
    }
  });
  setInterval(scheduleUpdate, 30000);
  observer.observe(document.body, observerOptions);
  runUpdate();
})();
