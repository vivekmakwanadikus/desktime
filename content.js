(() => {
  const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july',
    'august', 'september', 'october', 'november', 'december'];
  const SHORT = MONTHS.map(m => m.slice(0, 3));
  const DAY = '(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun)';
  const DATE = `${DAY}, ([A-Za-z]+) (\\d{1,2}), (\\d{4})`;
  const RANGE_RE = new RegExp(`${DATE}(?:\\s*-\\s*${DATE})?`);

  const DEFAULTS = { dailyTarget: '8:30', endOfDay: '18:30', startOfDay: '', workDays: [1, 2, 3, 4, 5], dayTargets: {}, holidays: [], halfDays: [], compactLayout: true, graphStyle: 'tracks', salaries: {}, carryOver: {}, preLeaves: {} };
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
  let graph = DTRGraphs.get(DEFAULTS.graphStyle);

  function applySettings(data) {
    if ('graphStyle' in data) graph = DTRGraphs.get(data.graphStyle);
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
    if ('compactLayout' in data) setCompact(data.compactLayout !== false);
  }

  // Layout rules hang off html.dtr-compact; charts sized for the old layout need a resize to redraw
  function setCompact(on) {
    const root = document.documentElement;
    if (root.classList.contains('dtr-compact') === on) return;
    root.classList.toggle('dtr-compact', on);
    requestResize();
  }
  // dark.js sets dtr-compact at document_start from its cache (layout rules live there too), so the first paint is right

  chrome.storage.sync.get(DEFAULTS, (data) => {
    applySettings(data);
    runUpdate();
  });
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes.customTheme) scheduleUpdate();
    if (area !== 'sync') return;
    const data = {};
    for (const key of Object.keys(DEFAULTS)) if (changes[key]) data[key] = changes[key].newValue ?? DEFAULTS[key];
    if (changes.theme) scheduleUpdate();
    if (Object.keys(data).length) {
      applySettings(data);
      if (changes.graphStyle && !document.hidden) placeBar();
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
    return h ? `${h}h ${min % 60}m` : `${min}m`;
  }

  function fmtClock(date) {
    return date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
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
  function findTextParent(test, root = document.body) {
    const walker = root.ownerDocument.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      if (test(n.textContent) && n.parentElement !== root) return n.parentElement;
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

  // Dates listed in a page's "Public Holiday" banner that fall in the range
  let holidayBanner = null;
  function bannerDates(root, start, end) {
    const own = root === document;
    const banner = own && holidayBanner?.isConnected ? holidayBanner : findTextParent(t => /Public Holiday/i.test(t), root.body);
    if (own) holidayBanner = banner;
    const result = [];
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

  function fromKey(key) {
    const [y, mo, d] = key.split('-').map(Number);
    return new Date(y, mo - 1, d);
  }

  // Holidays in a range: marked by the user, named on the open page, or shown in the month calendars
  function holidaysIn(range, monthList) {
    const keys = [...customHolidays, ...monthList.flatMap(m => (m ? [...m.ph, ...m.banner] : []))];
    return [...bannerDates(document, range.start, range.end), ...keys.map(fromKey).filter(d => d >= range.start && d <= range.end)];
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

  // One month's calendar as day keys: { absent, worked, ph, half, short, cells, info }
  // (ph = DeskTime public holidays, short = under 4h, cells = calendar cells seen for the month,
  // info = per-day { min, in, out, label } for the board, banner = holidays named above the calendar)
  function readMonth(root, ym) {
    const out = { absent: [], worked: [], ph: [], half: [], short: [], cells: 0, info: {}, banner: [] };
    const first = fromKey(`${ym}-01`);
    out.banner = bannerDates(root, first, new Date(first.getFullYear(), first.getMonth() + 1, 0)).map(toKey);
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
        out.info[key] = { min, in: text.match(/Arrived at:?\s*(\d{1,2}:\d{2}(?:\s*[AP]M)?)/i)?.[1], out: text.match(/Left at:?\s*(\d{1,2}:\d{2}(?:\s*[AP]M)?)/i)?.[1] };
        // Today is still in progress, so it can't be judged yet
        if (key < today && min !== null) {
          if (min < HALF_DAY_MIN[0]) out.short.push(key);
          else if (min <= HALF_DAY_MIN[1]) out.half.push(key);
        }
      } else if (/Public Holiday/.test(text)) {
        out.ph.push(key);
      } else if (/\bAbsent\b/.test(text) || isAwayEntry(text)) {
        out.absent.push(key);
        out.info[key] = { label: text.replace(/\s+/g, ' ').trim().replace(/^\d{1,2}\s*/, '').slice(0, 40) };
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
    // Company half days (marked in the popup/menu) already halve the target, so short hours there are no leave
    const leaveDay = k => !off(k) && !customHalfDays.includes(k);
    const absent = month.absent.filter(k => k >= trackedFrom && !off(k)).length + month.short.filter(leaveDay).length;
    const half = month.half.filter(leaveDay).length;
    return { absent: absent + half / 2, half, offWorked: month.worked.filter(off).length };
  }

  // Earlier months of the leave year, fetched once (page HTML carries the calendar); finished months persist
  const REFRESH_MS = 10 * 60000;
  const months = new Map();
  const loadedAt = new Map();
  const loading = new Set();
  function loadMonth(person, ym) {
    const id = `${person}:${ym}`;
    if (loading.has(id)) return;
    loading.add(id);
    // Cache key version 6: months now carry the holiday banner
    const cacheKey = `month6:${id}`;
    chrome.storage.local.get({ [cacheKey]: null }, async (data) => {
      try {
        let month = data[cacheKey];
        if (!month) {
          const base = person === 'me' ? '/app/my' : `/app/employee/${person}`;
          const res = await fetch(`${base}/${ym}-01/month`, { credentials: 'include', priority: 'low' });
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          month = readMonth(new DOMParser().parseFromString(await res.text(), 'text/html'), ym);
          // Login or no-access pages also answer 200: no calendar cells means no data, never cache it
          if (!month.cells) throw new Error('no calendar in response');
          if (ym < monthKey(new Date())) chrome.storage.local.set({ [cacheKey]: month });
        }
        months.set(id, month);
      } catch (e) {
        console.warn('[DeskTime Remaining] month load failed', ym, e);
        // A failed refresh keeps the figures already on screen
        if (!months.has(id)) months.set(id, null);
      } finally {
        loadedAt.set(id, Date.now());
        loading.delete(id);
        scheduleUpdate();
      }
    });
  }

  // A month from memory: undefined while loading, null when it failed. The current month is refetched as it ages
  function cachedMonth(ym) {
    const id = `${personKey()}:${ym}`;
    const month = months.get(id);
    if (month === undefined || (ym === monthKey(new Date()) && Date.now() - loadedAt.get(id) > REFRESH_MS)) loadMonth(personKey(), ym);
    return month;
  }

  // Walk the leave year up to the viewed month. Absences queue as pending; off days worked settle them
  // (earlier months included) and are refunded in the month worked.
  function leaveSummary(range, viewed) {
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
    const loaded = wanted.map(cachedMonth);
    if (loaded.some(m => m === undefined)) return 'loading';
    const [probe, ...data] = loaded;
    if (data.some(m => m === null)) return 'failed';
    data.push(viewed);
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

  // Non-working weekday/holiday = 0, half day = 0.5, otherwise 1
  function dayWeight(d, holidays) {
    if (!workDays.includes(d.getDay()) || holidays.some(h => sameDay(h, d))) return 0;
    return customHalfDays.includes(toKey(d)) ? 0.5 : 1;
  }

  function targetFor(d) {
    return dayTargetMin[d.getDay()] ?? targetMin;
  }

  function isFullMonth(range) {
    const lastDay = new Date(range.start.getFullYear(), range.start.getMonth() + 1, 0);
    return range.start.getDate() === 1 && sameDay(range.end, lastDay);
  }

  function clockOf(min) {
    const d = new Date();
    d.setHours(0, min, 0, 0);
    return fmtClock(d);
  }

  // Clock shown on a summary card such as 'Arrival time', in minutes; null when the card holds no time
  function readCardClock(title) {
    const card = [...document.querySelectorAll('.dt-card')].find(el =>
      el.querySelector('.dt-typography-h6')?.textContent.trim() === title);
    const body = card?.querySelector('.card-body');
    const m = (body?.querySelector('h1, h2, h3') || body)?.textContent.match(/(\d{1,2}):(\d{2})(?::\d{2})?\s*(AM|PM)?/i);
    if (!m) return null;
    return (m[3] ? (+m[1] % 12) + (/pm/i.test(m[3]) ? 12 : 0) : +m[1]) * 60 + +m[2];
  }

  function parseClock(text) {
    const m = text?.match(/(\d{1,2}):(\d{2})(?::\d{2})?\s*(AM|PM)?/i);
    if (!m) return null;
    return (m[3] ? (+m[1] % 12) + (/pm/i.test(m[3]) ? 12 : 0) : +m[1]) * 60 + +m[2];
  }

  // One calendar day joined from DeskTime's cell and the saved schedule. live = minutes known better than the cell
  const dayLabel = new Intl.DateTimeFormat([], { weekday: 'long', day: 'numeric', month: 'long' });
  const weekday = new Intl.DateTimeFormat([], { weekday: 'short' });
  function dayEntry(date, month, holidays, live) {
    const key = toKey(date);
    const info = month?.info[key] || {};
    const todayKey = toKey(new Date());
    const isHoliday = holidays.some(h => sameDay(h, date));
    const offDay = isHoliday || !workDays.includes(date.getDay());
    const min = live.get(key) ?? info.min ?? 0;
    const away = !!month?.absent.includes(key) && !offDay;
    const weight = away ? 0 : dayWeight(date, holidays);
    const target = weight * targetFor(date);
    const half = customHalfDays.includes(key);
    const status = min && offDay ? 'extra' : isHoliday ? 'holiday' : away ? 'leave' : offDay ? 'off'
      : min && min >= target ? 'met' : min ? 'under' : '';
    const label = isHoliday ? 'Holiday' : away ? info.label || 'Absent' : '';
    const mark = half ? 'Half day' : offDay ? '' : month?.short.includes(key) ? 'Counts as leave' : month?.half.includes(key) ? 'Counts as half leave' : '';
    return {
      key, date, day: date.getDate(), min, in: info.in, out: info.out, weight, target, status, label, mark,
      today: key === todayKey, future: key > todayKey,
      name: dayLabel.format(date), short: weekday.format(date),
      href: pageLink(date, 'day'),
    };
  }

  function eachDay(range, fn) {
    const out = [];
    for (const d = new Date(range.start); d <= range.end; d.setDate(d.getDate() + 1)) out.push(fn(new Date(d)));
    return out;
  }

  const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
  const sumOf = (days, key) => days.reduce((total, d) => total + d[key], 0);

  function monthRange(d) {
    return { start: new Date(d.getFullYear(), d.getMonth(), 1), end: new Date(d.getFullYear(), d.getMonth() + 1, 0) };
  }

  function weekRange(d) {
    const start = addDays(d, -((d.getDay() + 6) % 7));
    return { start, end: addDays(start, 6) };
  }

  // Target, pace and projection of a week or month
  function measure(range, total, days) {
    const now = new Date();
    const todayKey = toKey(now);
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const target = sumOf(days, 'target');
    const totalDays = sumOf(days, 'weight');
    const inRange = today >= range.start && today <= range.end;
    const futureDays = days.filter(day => day.key > todayKey);
    const todayWeight = days.find(day => day.key === todayKey)?.weight ?? 0;
    // Target minutes due so far, today included
    const required = target - sumOf(futureDays, 'target');
    // Projection: continuous productive work from now until end of day
    const eod = new Date(now);
    eod.setHours(0, endOfDayMin, 0, 0);
    const ahead = todayWeight > 0 && now < eod ? (eod - now) / 60000 : 0;
    const past = today > range.end;
    // A finished period is judged on its full target, a future one is not judged
    const gap = Math.round(total - (past ? target : required));
    return { total, target, totalDays, inRange, past, required, ahead, gap, remaining: target - total, daysAfter: sumOf(futureDays, 'weight') };
  }

  function pacePoints(days, total) {
    let due = 0;
    let done = 0;
    const points = days.map(d => {
      due += d.target;
      done += d.min;
      return { ...d, due, done: d.future ? null : done };
    });
    // DeskTime's own total is the truth for the latest point: cells can lag behind it
    const last = points.findLast(d => d.done !== null);
    if (last) last.done = Math.max(total, points[points.indexOf(last) - 1]?.done ?? 0);
    return points;
  }

  // Clock time after `min` more minutes of unbroken work; null when that passes midnight
  function clockAfter(min) {
    const now = new Date();
    const at = now.getHours() * 60 + now.getMinutes() + min;
    return at < 1440 ? clockOf(at) : null;
  }

  function buildDay(entry, view) {
    const { today, future, min, target } = entry;
    const now = new Date();
    const nowMin = now.getHours() * 60 + now.getMinutes();
    const onPage = view === 'day';
    const from = onPage ? readCardClock('Arrival time') : parseClock(entry.in);
    const left = onPage ? readCardClock('Left time') : parseClock(entry.out);
    const live = today && left === null;
    const to = live ? nowMin : left;
    const known = from !== null && to !== null && to >= from;
    const span = (onPage ? readCardMinutes('Time at work') : null) ?? (known ? to - from : null);
    // Cells can lag behind the live total; a span shorter than the work in it is stale
    const atWork = span >= min ? span : null;
    const remaining = target - min;
    const free = !target && !min;
    return {
      mark: entry.mark, free, target,
      finish: live && remaining > 0 ? clockAfter(remaining) : '',
      label: free ? (today ? 'Today' : entry.short) : remaining > 0 ? (today ? 'Left today' : future ? 'Planned' : 'Short of target') : remaining === 0 ? 'Target met' : target ? 'Over target' : 'Worked on a day off',
      value: free ? entry.label || 'Day off' : remaining >= 0 ? fmt(remaining) : `+${fmt(-remaining)}`,
      over: !free && remaining <= 0,
      share: target ? min / target : 1,
      summary: free ? 'No target' : target ? `${fmt(min)} of ${fmt(target)} productive` : `${fmt(min)} productive`,
      away: !min && entry.status === 'leave' ? entry.label : '',
      work: atWork ? `${entry.name} · ${fmt(atWork)} at work, ${fmt(atWork - min)} outside productive time` : '',
    };
  }

  // What a week or month still needs, for the panel beside today
  function buildRest(name, m) {
    if (m.state) return { label: `Left this ${name}`, state: m.state };
    const left = Math.round(m.remaining);
    return {
      label: left > 0 ? (m.inRange ? `Left this ${name}` : m.past ? `Short of ${name} target` : `Planned for the ${name}`) : left ? `Over ${name} target` : `${name === 'week' ? 'Week' : 'Month'} target met`,
      value: left >= 0 ? fmt(left) : `+${fmt(-left)}`, over: left <= 0,
      summary: `${fmt(m.total)} of ${fmt(m.target)} productive`, balance: m.balance,
    };
  }

  // The figures that decide what to do next. A finished or future month has no next step, so it gets a plain result
  function buildFacts(day, month) {
    const signed = v => `${v >= 0 ? '+' : '−'}${fmt(Math.abs(v))}`;
    if (!month.inRange) {
      const facts = [{ label: 'Month target', value: fmt(month.target), note: `${fmtDays(month.totalDays)} of work` }];
      if (month.past && month.totalDays) facts.push({ label: 'Average per working day', value: fmt(month.total / month.totalDays), note: `Target ${fmt(month.target / month.totalDays)}` });
      return facts;
    }
    const facts = [];
    if (day) {
      const rest = day.target - day.min;
      facts.push({ label: 'Today’s target', value: rest > 0 ? clockAfter(rest) || 'Not today' : day.target ? 'Done' : 'No target', note: rest > 0 ? 'Without breaks' : '', tone: rest > 0 ? '' : 'pos' });
    }
    const atEnd = Math.round(month.total - month.required + month.ahead);
    facts.push({
      label: 'Month back on pace', value: month.gap >= 0 ? 'On pace' : clockAfter(-month.gap) || 'Not today', tone: month.gap >= 0 ? 'pos' : '',
      note: month.ahead ? `${signed(atEnd)} at ${clockOf(endOfDayMin)} if you work until then` : `${signed(month.gap)} now`,
    });
    const rest = month.remaining - month.ahead;
    if (rest <= 0) facts.push({ label: 'Needed per day', value: 'None', note: `${fmt(-rest)} over the month target`, tone: 'pos' });
    else if (month.daysAfter > 0) facts.push({ label: 'Needed per day', value: fmt(rest / month.daysAfter), note: `For ${fmtDays(month.daysAfter)} after today` });
    else facts.push({ label: 'Still short', value: fmt(rest), note: 'No working days left', tone: 'neg' });
    // Month surplus at the end of today, minus the weekly early-leave reserve
    const late = Math.max(0, atEnd - EARLY_LEAVE_WEEKLY_MIN);
    facts.push({
      label: 'Late arrival allowed', value: late ? fmt(late) : 'None',
      note: !late ? `Needs over ${fmt(EARLY_LEAVE_WEEKLY_MIN)} ahead` : startOfDayMin !== null ? `Arrive by ${clockOf(startOfDayMin + late)}` : '',
    });
    return facts;
  }

  // Everything on the dashboard, from whichever DeskTime page is open.
  // The open page gives its own live total; the rest comes from the month calendars.
  function buildModel(range, productive) {
    const view = !range.isRange ? 'day' : isFullMonth(range) ? 'month' : 'week';
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const todayKey = toKey(today);
    const hasToday = today >= range.start && today <= range.end;
    const own = view === 'month' ? readMonth(document, monthKey(range.start)) : null;
    const monthOf = ym => (own?.cells && ym === monthKey(range.start) ? own : cachedMonth(ym));
    const monthsOf = r => [...new Set([monthKey(r.start), monthKey(r.end)])].map(monthOf);
    const live = new Map();
    const daysOf = r => {
      const data = monthsOf(r);
      if (data.some(m => !m)) return { state: data.includes(undefined) ? 'loading' : 'failed' };
      const holidays = holidaysIn(r, data);
      return { days: eachDay(r, d => dayEntry(d, monthOf(monthKey(d)), holidays, live)) };
    };

    let anchor = range.start;
    if (view === 'day') live.set(toKey(anchor), productive);
    else {
      const { days = [] } = daysOf(range);
      if (hasToday) {
        anchor = today;
        // Today is what the live total leaves over
        if (days.length) live.set(todayKey, Math.max(0, productive - days.reduce((sum, d) => sum + (d.today ? 0 : d.min), 0)));
      } else anchor = days.findLast(d => d.min)?.date || range.start;
    }

    const ym = monthKey(anchor);
    const source = monthOf(ym);
    const dayRange = { start: anchor, end: anchor };
    const entry = view === 'day' || source ? dayEntry(anchor, source, holidaysIn(dayRange, [source]), live) : null;
    const native = document.querySelector('.date-and-period-select-nav .title')?.textContent.trim() || '';
    const day = entry ? buildDay(entry, view) : { state: source === undefined ? 'loading' : 'failed' };
    const bar = !!barCard()?.querySelector('.nv-bar');
    const model = {
      header: {
        title: dayLabel.format(anchor), date: toKey(anchor), isNow: sameDay(anchor, today),
        person: personKey() !== 'me' && !/\d{4}/.test(native) ? native : '',
        prev: pageLink(addDays(anchor, -1), 'day'), next: pageLink(addDays(anchor, 1), 'day'), now: pageLink(now, 'day'),
      },
      day,
      month: { bar },
      detail: { view, day: pageLink(anchor, 'day'), week: pageLink(anchor, 'week'), month: pageLink(anchor, 'month') },
    };

    // Leave can require a year of historical calendars. The day summary only
    // needs the selected month to account for holidays and absences.
    const mRange = monthRange(anchor);
    if (openPanel === 'money') {
      Object.assign(model, source ? buildLeave(mRange, source) :
        { leave: { state: source === undefined ? 'loading' : 'failed' }, pay: { salary: +salaries[personKey()] || 0 } });
    }
    if (bar && openPanel !== 'time' && openPanel !== 'dates') return model;

    const month = daysOf(mRange);
    const title = anchor.toLocaleDateString([], { month: 'long', year: 'numeric' });
    const offset = (mRange.start.getDay() + 6) % 7;
    if (openPanel === 'dates') {
      model.calendar = month.days ? { title, days: month.days, offset, selected: toKey(anchor) } : { state: month.state };
      if (bar) return model;
    }
    const period = (data, r, isOpen) => {
      if (!data.days) return { state: data.state };
      const total = isOpen ? productive : sumOf(data.days, 'min');
      const m = measure(r, total, data.days);
      return { ...m, days: data.days, balance: !m.inRange && !m.past ? { tone: '', text: 'Not started' }
        : { tone: m.gap >= 0 ? 'pos' : 'neg', text: m.gap ? `${fmt(Math.abs(m.gap))} ${m.past ? (m.gap > 0 ? 'over target' : 'short of target') : m.gap > 0 ? 'ahead of pace' : 'behind pace'}` : m.past ? 'Target met' : 'On pace' } };
    };
    const monthModel = {
      ...period(month, mRange, view === 'month'), title, offset,
      prev: pageLink(new Date(anchor.getFullYear(), anchor.getMonth() - 1, 1), 'month'),
      next: pageLink(new Date(anchor.getFullYear(), anchor.getMonth() + 1, 1), 'month'),
    };
    if (!bar) {
      if (month.days) monthModel.points = pacePoints(month.days, monthModel.total);
      model.month = monthModel;
    }
    if (openPanel === 'time') {
      const wRange = weekRange(anchor);
      const short = d => d.toLocaleDateString([], { day: 'numeric', month: 'short' });
      model.week = {
        ...period(daysOf(wRange), wRange, view === 'week'), title: today >= wRange.start && today <= wRange.end ? 'This week' : 'Week',
        dates: `${short(wRange.start)} – ${short(wRange.end)}`,
        prev: pageLink(addDays(wRange.start, -7), 'week'), next: pageLink(addDays(wRange.start, 7), 'week'),
      };
      model.periods = { work: day.work, rest: [buildRest('week', model.week), {
        ...buildRest('month', monthModel), prev: monthModel.prev, next: monthModel.next,
      }] };
      model.facts = month.days ? buildFacts(entry.today ? null : month.days.find(d => d.today), monthModel) : { state: month.state };
    }
    return model;
  }

  function buildLeave(range, month) {
    const person = personKey();
    const summary = leaveSummary(range, month);
    const salary = +salaries[person] || 0;
    if (typeof summary === 'string') return { leave: { state: summary }, pay: { salary, state: summary } };
    const dayPay = salary * 12 / PAID_DAYS_PER_YEAR;
    return {
      leave: {
        ...summary, allowance: LEAVES_PER_YEAR, since: summary.start.toLocaleDateString([], { month: 'short', year: 'numeric' }),
        carry: !!carryOver[person], pre: +preLeaves[person] || 0,
      },
      pay: {
        ready: true, salary, dayPay, absent: summary.absent, settled: summary.settled,
        net: salary - (summary.absent - summary.settled) * dayPay, current: new Date() <= new Date(range.end.getTime() + 864e5 - 1),
      },
    };
  }

  function pageLink(date, view) {
    const person = personKey();
    const base = person === 'me' ? '/app/my' : `/app/employee/${person}`;
    return `${base}/${toKey(date)}${view === 'day' ? '' : `/${view}`}`;
  }

  // Summary cards the board already covers. They stay in the DOM (the figures are read from them), only hidden
  const HIDDEN_CARDS = new Set(['Arrival time', 'Left time', 'Productive time', 'Desktime time', 'Time at work', 'Projects time',
    'Productivity', 'Effectiveness']);

  // Coalesce layout changes. DeskTime sizes its charts on the resize event.
  let resizing = false;
  function requestResize() {
    if (resizing) return;
    resizing = true;
    requestAnimationFrame(() => {
      resizing = false;
      window.dispatchEvent(new Event('resize'));
    });
  }

  // Tag covered cards and return the grid they sit in
  function arrangeCards() {
    let grid = null;
    for (const card of document.querySelectorAll('.dt-card--chart')) {
      const col = card.parentElement;
      if (!col?.classList.contains('col')) continue;
      if (!HIDDEN_CARDS.has(card.querySelector('.dt-typography-h6')?.textContent.trim())) continue;
      grid = col.parentElement;
      col.setAttribute('data-dtr-covered', '');
    }
    if (grid) {
      grid.setAttribute('data-dtr-grid', '');
      grid.toggleAttribute('data-dtr-empty', [...grid.children].every(el => el.hasAttribute('data-dtr-covered')));
    }
    return grid;
  }

  const PANELS = [
    { id: 'time', title: 'Week and month', regions: ['periods', 'week', 'facts'] },
    { id: 'dates', title: 'Calendar', regions: ['calendar'] },
    { id: 'money', title: 'Leave and pay', regions: ['leave', 'pay'] },
  ];
  let openPanel = null;
  const region = name => `<div data-r="${name}"></div>`;
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const motion = new WeakMap();
  function animate(el, frames, duration) {
    motion.get(el)?.cancel();
    if (reducedMotion.matches || document.hidden) return;
    motion.set(el, el.animate(frames, { duration, easing: 'cubic-bezier(.22, 1, .36, 1)' }));
  }

  let board = null;
  function mountBoard(grid) {
    if (board?.isConnected && board.nextElementSibling === grid) return;
    if (!board) {
      board = document.createElement('section');
      board.className = 'dtr';
      board.setAttribute('data-dtr-board', '');
      board.setAttribute('aria-label', 'Time summary');
      board.innerHTML = `<div class="dtr-layout">
        ${region('header')}${region('day')}${region('month')}
        <div class="dtr-extras"><div class="dtr-sections">${PANELS.map(({ id, title }) =>
          `<button type="button" aria-expanded="false" aria-controls="dtr-${id}">${title}
            <svg class="dtr-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg></button>`).join('')}</div>
        <div class="dtr-panels">${PANELS.map(({ id, title, regions }) =>
          `<section class="dtr-panel" id="dtr-${id}" aria-label="${title}" hidden>${regions.map(region).join('')}</section>`).join('')}</div></div>
        ${region('detail')}
      </div>`;
      const buttons = board.querySelectorAll('.dtr-sections button');
      const panels = board.querySelector('.dtr-panels');
      buttons.forEach((button, index) => button.addEventListener('click', () => {
        const expand = button.getAttribute('aria-expanded') === 'false';
        const from = panels.getBoundingClientRect().height;
        motion.get(panels)?.cancel();
        for (const control of buttons) {
          const open = expand && control === button;
          control.setAttribute('aria-expanded', String(open));
          const panel = board.querySelector('#' + control.getAttribute('aria-controls'));
          panel.hidden = !open;
          if (open) animate(panel, { opacity: [0, 1], transform: ['translateY(-4px)', 'none'] }, 220);
        }
        openPanel = expand ? PANELS[index].id : null;
        if (expand) runUpdate();
        const to = panels.getBoundingClientRect().height;
        if (from !== to) {
          animate(panels, { height: [from + 'px', to + 'px'], overflow: ['clip', 'clip'] }, 240);
          // The first frame can have the same height as the last observed
          // frame. Restore alignment immediately, even on interrupted clicks.
          placeBar(false);
        }
      }));
    }
    grid.before(board);
  }

  const rendered = new Map();
  function renderRegion(name, html) {
    if (rendered.get(name) === html) return;
    const el = board.querySelector(`[data-r="${name}"]`);
    const active = el.contains(document.activeElement) ? document.activeElement : null;
    // Never replace a field while it is being edited; focusout schedules another pass
    if (active?.matches('input')) return;
    const focusables = () => [...el.querySelectorAll('a, button, input')];
    const index = active ? focusables().indexOf(active) : -1;
    const open = !!el.querySelector('details[open]');
    const before = name === 'day' && el.querySelector('.dtr-progress i')?.style.width;
    el.innerHTML = html;
    if (name === 'day') {
      const bar = el.querySelector('.dtr-progress i');
      if (bar && bar.style.width !== before) animate(bar, { width: [before || '0%', bar.style.width] }, 420);
    }
    if (open) el.querySelector('details')?.setAttribute('open', '');
    rendered.set(name, html);
    if (index >= 0) focusables()[index]?.focus({ preventScroll: true });
  }

  function render(model) {
    // A custom theme keeps the structure and drawings of the theme it starts from
    const theme = document.documentElement.dataset.dtrTheme;
    for (const [name, data] of Object.entries(model)) renderRegion(name, DTRBoard[name](data, theme));
  }

  // DeskTime's calendar is replaced only when ours was drawn from it
  function coverCalendar(covered) {
    for (const td of document.querySelectorAll('td[onclick]')) {
      if (!cellDate(td)) continue;
      const table = td.closest('table');
      (table.closest('.dt-card') || table).toggleAttribute('data-dtr-covered', covered);
      return;
    }
  }

  function colorKind(color) {
    const m = /^rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(color);
    if (!m) return '';
    const [r, g, b] = m.slice(1).map(Number);
    return g > r + 40 && g > b + 40 ? 'good' : r > g + 40 && r > b + 40 ? 'bad' : '';
  }

  function fillKind(fill) {
    let id = /^url\([^#]*#([^"')]+)/.exec(fill)?.[1];
    const seen = new Set();
    while (id && !seen.has(id)) {
      seen.add(id);
      const gradient = document.getElementById(id);
      if (!gradient) break;
      const stops = gradient.querySelectorAll(':scope > stop');
      if (stops.length) {
        const kinds = new Set([...stops].map(s => colorKind(getComputedStyle(s).stopColor)).filter(Boolean));
        return kinds.size === 1 ? [...kinds][0] : 'neutral';
      }
      id = gradient.href?.baseVal.split('#')[1];
    }
    return colorKind(fill) || 'neutral';
  }

  // Read native fills together before reapplying theme colours. Redraws can reuse nodes or replace gradients.
  function tagChartBars() {
    const bars = [...document.querySelectorAll('.dt-card--productivity-chart .nv-bar')];
    for (const bar of bars) bar.removeAttribute('data-dtr-bar');
    const kinds = new Map();
    const fills = bars.map(bar => getComputedStyle(bar).fill);
    fills.forEach((fill, i) => {
      if (!kinds.has(fill)) kinds.set(fill, fillKind(fill));
      bars[i].setAttribute('data-dtr-bar', kinds.get(fill));
    });
  }

  const barCard = () => document.querySelector('.dt-card--productivity-chart');
  // Attribute-only transitions do not reach the page's child-list observer.
  const chartChanges = new MutationObserver(scheduleUpdate);
  let watchedCard;

  // DeskTime's bar is laid over the slot in the board with CSS only. It is never moved in the document,
  // so its tooltips, its clicks and its controls for adding time keep working.
  let barWidth = 0;
  // Expanding a panel moves the card's parent. Only remeasure hundreds of
  // bars if the chart or its slot actually changed size.
  const barSizes = new ResizeObserver(entries => placeBar(entries.some(({ target }) =>
    target.matches('.dtr-slot, .dt-card--productivity-chart'))));
  function placeBar(redraw = true) {
    const slot = board?.querySelector('[data-dtr-slot]');
    const card = barCard();
    if (!slot || !card || !document.documentElement.classList.contains('dtr-board')) {
      card?.removeAttribute('data-dtr-placed');
      return;
    }
    // Observing an element twice does nothing, so this also picks up elements that were replaced
    for (const el of [board, slot, card, document.body]) barSizes.observe(el);
    card.setAttribute('data-dtr-placed', '');
    // The card must scroll with the page content around it, so its parent has to be the element it is positioned against
    if (getComputedStyle(card.parentElement).position === 'static') card.parentElement.setAttribute('data-dtr-anchor', '');
    const to = slot.getBoundingClientRect();
    if (!to.width) return;
    const set = (name, value) => card.style.setProperty(name, `${value}px`);
    if (Math.abs(to.width - barWidth) > 0.5 || !card.style.getPropertyValue('--dtr-w')) {
      barWidth = to.width;
      set('--dtr-w', to.width);
      // The chart draws itself again at the new width on a window resize
      requestResize();
    }
    const height = `${card.offsetHeight}px`;
    const region = slot.parentElement;
    if (region.style.getPropertyValue('--bar-h') !== height) region.style.setProperty('--bar-h', height);
    const at = card.getBoundingClientRect();
    const goal = slot.getBoundingClientRect();
    if (Math.abs(goal.left - at.left) > 0.5 || Math.abs(goal.top - at.top) > 0.5) {
      // Relative steps, so it does not matter which ancestor the card is positioned against
      const x = (parseFloat(card.style.getPropertyValue('--dtr-x')) || 0) + goal.left - at.left;
      const y = (parseFloat(card.style.getPropertyValue('--dtr-y')) || 0) + goal.top - at.top;
      set('--dtr-x', x);
      set('--dtr-y', y);
    }
    if (watchedCard !== card) {
      chartChanges.disconnect();
      watchedCard = card;
      chartChanges.observe(card, { subtree: true, attributes: true,
        attributeFilter: ['x', 'y', 'width', 'height', 'transform', 'fill', 'stop-color'] });
    }
    if (redraw) drawGraph(slot, card);
  }

  const drawnGraphs = new WeakMap();
  function highlight(svg, kind) {
    if (kind) svg.dataset.highlight = kind;
    else delete svg.dataset.highlight;
    for (const button of svg.parentElement.nextElementSibling.querySelectorAll('[data-dtr-series]')) {
      button.setAttribute('aria-pressed', String(button.dataset.dtrSeries === kind));
    }
  }

  function drawGraph(slot, card) {
    const box = slot.getBoundingClientRect();
    const columns = new Map();
    let bottom = -Infinity;
    for (const bar of card.querySelectorAll('.nv-bar[data-dtr-bar]')) {
      const r = bar.getBoundingClientRect();
      if (!r.width) continue;
      const x = r.left + r.width / 2 - box.left;
      const point = columns.get(x) || { x, width: r.width, good: 0, bad: 0, neutral: 0 };
      // NVD3 gives empty buckets a one-pixel hit target.
      if (r.height > 1) point[bar.dataset.dtrBar] += r.height;
      columns.set(x, point);
      bottom = Math.max(bottom, r.bottom - box.top);
    }

    const spans = selector => [...card.querySelectorAll(selector)]
      .map(el => el.getBoundingClientRect()).filter(r => r.width)
      .map(r => ({ left: r.left - box.left, right: r.right - box.left }));
    // Use a labeled tick to measure the plot. Without one, stay inside the
    // chart's SVG and leave unknown shares unfilled.
    let full;
    for (const tick of card.querySelectorAll('.nv-y .tick')) {
      const match = tick.textContent.trim().match(/^(\d+)%$/);
      if (!match || +match[1] >= 100) continue;
      const pixels = tick.transform?.baseVal[0]?.matrix.f * tick.getScreenCTM?.()?.d;
      if (pixels > 0) {
        full = pixels / (1 - Number(match[1]) / 100);
        break;
      }
    }
    const chart = card.querySelector('.nv-bar')?.ownerSVGElement;
    const top = chart ? Math.max(0, chart.getBoundingClientRect().top - box.top) : 0;
    const data = DTRGraphs.layout({
      columns: [...columns.values()].sort((a, b) => a.x - b.x), top, bottom, full,
      online: spans('.interval.online'), offline: spans('.interval.offline'),
    });
    const svg = slot.firstElementChild;
    const drawing = DTRGraphs.render(graph.id, data);
    // The page observer also sees child changes caused by a resize. Never
    // replace identical paths, or each update would schedule another pass.
    if (drawnGraphs.get(svg) !== drawing) {
      svg.innerHTML = drawing;
      drawnGraphs.set(svg, drawing);
    }
    // Reveal only on a style change, never on DeskTime's timer or a resize.
    if (drawing && svg.dataset.style && svg.dataset.style !== graph.id) {
      const start = graph.id === 'split' || graph.id === 'mirror' || graph.id === 'wave'
        ? 'inset(50% 0 50% 0)' : graph.group === 'Columns' ? 'inset(100% 0 0 0)' : 'inset(0 100% 0 0)';
      animate(svg, { clipPath: [start, 'inset(0 0 0 0)'], opacity: [.4, 1] }, 360);
    }
    const active = svg.dataset.highlight;
    if (active && (svg.dataset.style !== graph.id || !svg.querySelector(`[data-kind="${CSS.escape(active)}"]`))) highlight(svg);
    svg.dataset.style = graph.id;
    const label = graph.name + ' · ' + graph.guide +
      (data?.inferred ? ' Other online is the online time left after productive and neutral time.' : '');
    svg.setAttribute('aria-label', label);
    const guide = slot.parentElement.querySelector('.dtr-graph-guide');
    const explanation = guide.querySelector('p');
    if (explanation.textContent !== label) explanation.textContent = label;
    guide.hidden = !drawing;
    slot.toggleAttribute('data-dtr-inferred', !!data?.inferred);
    card.toggleAttribute('data-dtr-graph', !!drawing);
  }

  function update() {
    const root = document.documentElement;
    const grid = arrangeCards();
    root.classList.add('dtr-ready');
    if (!grid) {
      root.classList.remove('dtr-board');
      placeBar();
      return;
    }
    const productive = readCardMinutes('Productive time');
    const range = readRange();
    if (productive === null || !range) {
      // Nothing reliable to draw: leave DeskTime's own page as it is
      root.classList.remove('dtr-board');
      placeBar();
      console.debug('[DeskTime Remaining]', { productive, range, grid: !!grid });
      return;
    }
    tagChartBars();
    mountBoard(grid);
    render(buildModel(range, productive));
    coverCalendar(true);
    if (!root.classList.contains('dtr-board')) requestResize();
    root.classList.add('dtr-board');
    placeBar();
  }

  chrome.runtime.onMessage.addListener((message, sender, respond) => {
    if (message !== 'desktime-page-status' || sender.id !== chrome.runtime.id) return;
    respond({
      supported: !!readRangeFromUrl(),
      visible: document.documentElement.classList.contains('dtr-board') && !!board?.isConnected,
    });
  });

  // Day menu (right-click, or the button on a day): mark as holiday, half day or clear
  let menu = null;
  let menuReturn = null;
  function closeMenu(refocus = false) {
    if (!menu) return;
    menu.remove();
    menu = null;
    if (refocus && menuReturn?.isConnected) menuReturn.focus({ preventScroll: true });
  }

  function setDayKind(key, kind) {
    const holidays = customHolidays.filter(d => d !== key);
    const halfDays = customHalfDays.filter(d => d !== key);
    if (kind === 'holidays') holidays.push(key);
    if (kind === 'halfDays') halfDays.push(key);
    chrome.storage.sync.set({ holidays: holidays.sort(), halfDays: halfDays.sort() });
  }

  function openMenu(key, x, y) {
    closeMenu();
    const current = customHolidays.includes(key) ? 'holidays' : customHalfDays.includes(key) ? 'halfDays' : null;
    menu = document.createElement('div');
    menu.className = 'dtr-menu';
    menu.setAttribute('role', 'menu');
    const header = document.createElement('div');
    header.className = 'dtr-menu-head';
    const [yy, mo, d] = key.split('-').map(Number);
    header.textContent = new Date(yy, mo - 1, d).toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' });
    header.setAttribute('aria-hidden', 'true');
    menu.setAttribute('aria-label', `Mark ${header.textContent}`);
    menu.appendChild(header);
    for (const [kind, label] of [['holidays', 'Holiday'], ['halfDays', 'Half day'], [null, current ? 'Clear mark' : 'No mark']]) {
      const item = document.createElement('button');
      item.type = 'button';
      item.setAttribute('role', 'menuitemradio');
      item.setAttribute('aria-checked', String(current === kind));
      item.className = 'dtr-menu-item';
      item.textContent = label;
      if (current === kind) {
        const check = document.createElement('span');
        check.setAttribute('aria-hidden', 'true');
        check.textContent = '✓';
        item.appendChild(check);
      }
      item.addEventListener('click', () => {
        setDayKind(key, kind);
        closeMenu(true);
      });
      menu.appendChild(item);
    }
    document.body.appendChild(menu);
    menu.style.left = `${Math.max(8, Math.min(x, innerWidth - menu.offsetWidth - 8))}px`;
    menu.style.top = `${Math.max(8, Math.min(y, innerHeight - menu.offsetHeight - 8))}px`;
    menu.querySelector('.dtr-menu-item').focus({ preventScroll: true });
  }

  document.addEventListener('contextmenu', e => {
    const day = e.target.closest?.('[data-dtr-day]');
    const td = e.target.closest?.('td[onclick]');
    const key = day?.dataset.dtrDay || (td && cellDate(td));
    if (!key) return;
    e.preventDefault();
    menuReturn = day?.matches('a') ? day : day?.querySelector('[data-dtr-mark]');
    openMenu(key, e.clientX, e.clientY);
  });
  document.addEventListener('click', e => {
    const series = e.target.closest?.('[data-dtr-series]');
    if (series && board?.contains(series)) {
      const svg = board.querySelector('.dtr-layer');
      const kind = series.dataset.dtrSeries;
      highlight(svg, svg.dataset.highlight === kind ? null : kind);
    }
    const mark = e.target.closest?.('[data-dtr-mark]');
    if (mark) {
      const box = mark.getBoundingClientRect();
      menuReturn = mark;
      openMenu(mark.closest('[data-dtr-day]').dataset.dtrDay, box.left, box.bottom + 4);
      return;
    }
    if (menu && !menu.contains(e.target)) closeMenu();
  });
  document.addEventListener('keydown', e => {
    if (!menu) return;
    if (e.key === 'Escape') closeMenu(true);
    if (e.key === 'Tab') closeMenu(true);
    const move = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (!move) return;
    e.preventDefault();
    const items = [...menu.querySelectorAll('.dtr-menu-item')];
    items[(items.indexOf(document.activeElement) + move + items.length) % items.length].focus();
  });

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

  // Salary input: saved per person on commit (blur/Enter)
  document.addEventListener('change', e => {
    if (e.target.matches?.('[data-dtr-jump]')) {
      const [y, m, d] = e.target.value.split('-').map(Number);
      if (y > 2000) location.href = pageLink(new Date(y, m - 1, d), 'day');
      return;
    }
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
    // Text input now: drop commas/spaces typed like "42,000"
    const value = Math.max(0, Math.round(+e.target.value.replace(/[^\d.]/g, '') || 0));
    const next = { ...salaries };
    if (value) next[personKey()] = value;
    else delete next[personKey()];
    chrome.storage.sync.set({ salaries: next });
    e.target.blur();
  });
  document.addEventListener('focusout', e => {
    if (e.target.closest?.('[data-dtr-board]')) scheduleUpdate();
  });
  window.addEventListener('scroll', () => closeMenu(), true);

  let timer = null;
  const observer = new MutationObserver(records => {
    if (records.some(record => !board?.contains(record.target))) scheduleUpdate();
  });
  const observerOptions = { childList: true, subtree: true, characterData: true };

  // Keep one pending pass: a busy page must not postpone updates indefinitely.
  function scheduleUpdate() {
    if (document.hidden || timer !== null) return;
    timer = setTimeout(runUpdate, !board?.isConnected && readRangeFromUrl() ? 32 : 300);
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
  // Storage normally resolves before the first frame. Give slow storage a
  // short fallback so it can never hold up the native page.
  timer = setTimeout(runUpdate, 50);
})();
