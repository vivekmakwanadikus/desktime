const input = document.getElementById('target');
const status = document.getElementById('status');

// One panel at a time; arrow keys move between tabs
const tabs = [...document.querySelectorAll('[role="tab"]')];
function selectTab(tab, focus) {
  for (const t of tabs) {
    const on = t === tab;
    t.setAttribute('aria-selected', on);
    t.tabIndex = on ? 0 : -1;
    document.getElementById(t.getAttribute('aria-controls')).hidden = !on;
  }
  if (focus) tab.focus();
  document.querySelector('.panel').scrollTop = 0;
}
tabs.forEach((tab, i) => {
  tab.addEventListener('click', () => selectTab(tab));
  tab.addEventListener('keydown', (e) => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    if (!step) return;
    e.preventDefault();
    selectTab(tabs[(i + step + tabs.length) % tabs.length], true);
  });
});

const holidayInput = document.getElementById('holiday');
const list = document.getElementById('list');
const kindSelect = document.getElementById('kind');
const pruneBtn = document.getElementById('prune');
const LABELS = { holidays: 'Holiday', halfDays: 'Half day' };
const days = { holidays: [], halfDays: [] };

const eodInput = document.getElementById('eod');
const sodInput = document.getElementById('sod');
const workdaysBox = document.getElementById('workdays');
const overridesBox = document.getElementById('overrides');
const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const DAY_ORDER = [1, 2, 3, 4, 5, 6, 0];

// Every synced setting with its default; also the set of keys covered by export/import
const SETTINGS = { dailyTarget: '8:30', endOfDay: '18:30', startOfDay: '', workDays: [1, 2, 3, 4, 5], dayTargets: {}, holidays: [], halfDays: [], theme: '', compactLayout: true, graphStyle: 'tracks', salaries: {}, carryOver: {}, preLeaves: {} };

// A fixed sample lets people compare the same intervals in every preview.
const graphGroup = document.getElementById('graphGroup');
const graphChoices = document.getElementById('graphChoices');
const graphGuide = document.getElementById('graphGuide');
const quickPicks = ['tracks', 'stack', 'curve', 'heat'].map(DTRGraphs.get);
const groups = ['Quick picks', ...new Set(DTRGraphs.styles.map(s => s.group))];
const sample = DTRGraphs.layout({
  bottom: 42, full: 40, offline: [{ left: 66, right: 74 }],
  columns: [
    [0, 40], [14, 26], [29, 11], [40, 0], [23, 0], [12, 5], [7, 3], [22, 5],
    [0, 0], [18, 20], [28, 9], [40, 0], [32, 8], [15, 25], [0, 8], [17, 0], [31, 4],
  ].map(([good, neutral], i) => ({ x: 6 + i * 8, width: 8, good, neutral, bad: 40 - good - neutral })),
});
let selectedGraph = DTRGraphs.get(SETTINGS.graphStyle);
document.getElementById('graphCount').textContent = DTRGraphs.styles.length + ' styles';
groups.forEach(name => graphGroup.add(new Option(name, name)));

function showGroup(group) {
  graphGroup.value = group;
  const styles = group === groups[0] ? quickPicks : DTRGraphs.styles.filter(s => s.group === group);
  graphChoices.innerHTML = styles.map(s =>
    `<label class="graph-choice" title="${s.guide}">
      <input type="radio" name="graphStyle" value="${s.id}" ${s === selectedGraph ? 'checked' : ''}>
      <svg class="dtr-graph" data-style="${s.id}" viewBox="0 0 140 44" aria-hidden="true">${DTRGraphs.render(s.id, sample)}</svg>
      ${s.name}</label>`).join('');
}
function showGraph(id) {
  selectedGraph = DTRGraphs.get(id);
  if (!graphChoices.querySelector(`[value="${selectedGraph.id}"]`)) {
    showGroup(quickPicks.includes(selectedGraph) ? groups[0] : selectedGraph.group);
  }
  graphChoices.querySelector(`[value="${selectedGraph.id}"]`).checked = true;
  graphGuide.innerHTML = `Using <strong>${selectedGraph.name}</strong> · ${selectedGraph.guide}`;
}
graphGroup.addEventListener('change', () => showGroup(graphGroup.value));
function stepGroup(step) {
  showGroup(groups[(graphGroup.selectedIndex + step + groups.length) % groups.length]);
}
document.getElementById('graphPrev').addEventListener('click', () => stepGroup(-1));
document.getElementById('graphNext').addEventListener('click', () => stepGroup(1));
graphChoices.addEventListener('change', async e => {
  const graphStyle = e.target.value;
  try {
    await chrome.storage.sync.set({ graphStyle });
    showGraph(graphStyle);
  } catch {
    showGraph(selectedGraph.id);
    graphGuide.textContent = 'Could not save the graph style. Try again.';
  }
});

// Days off older than this (YYYY-MM-DD, one year back) are offered for removal
const PRUNE_BEFORE = (() => {
  const d = new Date();
  return `${d.getFullYear() - 1}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
})();

chrome.storage.sync.get(SETTINGS, (data) => {
  showGraph(data.graphStyle);
  input.value = data.dailyTarget;
  eodInput.value = data.endOfDay;
  sodInput.value = data.startOfDay;
  document.getElementById('customTargets').open = Object.keys(data.dayTargets).length > 0;
  for (const d of DAY_ORDER) {
    const label = document.createElement('label');
    const box = document.createElement('input');
    box.type = 'checkbox';
    box.value = d;
    box.checked = data.workDays.includes(d);
    label.append(box, DAY_NAMES[d]);
    workdaysBox.appendChild(label);

    const override = document.createElement('input');
    override.dataset.day = d;
    override.placeholder = '–';
    override.value = data.dayTargets[d] || '';
    override.title = `${DAY_NAMES[d]} target`;
    override.setAttribute('aria-label', `${DAY_NAMES[d]} target`);
    const day = document.createElement('label');
    day.append(DAY_NAMES[d], override);
    overridesBox.appendChild(day);
  }
  days.holidays = data.holidays;
  days.halfDays = data.halfDays;
  renderList();
});

const THEMES = [...DTRCustom.BASES, 'custom'];
// Settings saved before version 1.2 hold a month theme and a dark switch; dark.js reads them the same way
function pickTheme({ theme, monthTheme, darkMode }) {
  if (THEMES.includes(theme)) return theme;
  return monthTheme === 'graphite' || monthTheme === 'slate' || (darkMode && monthTheme !== 'paper') ? 'night' : 'daylight';
}
// The popup itself stays in a built-in theme, so a broken custom theme can always be repaired here
function showTheme(theme) {
  document.documentElement.dataset.dtrTheme = theme === 'custom' ? custom?.base || 'daylight' : theme;
  graphChoices.removeAttribute('style');
  if (theme === 'custom') {
    for (const [name, value] of Object.entries(custom?.vars || {})) graphChoices.style.setProperty(name, value);
  }
  document.querySelector(`[name="theme"][value="${theme}"]`).checked = true;
}
let custom = null;
const customBase = document.getElementById('customBase');
const customCss = document.getElementById('customCss');
const customStatus = document.getElementById('customStatus');
const customPreview = document.getElementById('customPreview');

function customMessage(text, failed) {
  customStatus.className = failed ? 'hint err' : 'hint';
  customStatus.textContent = text;
}

function previewCustom(theme) {
  customPreview.removeAttribute('style');
  customPreview.dataset.dtrTheme = theme?.base || 'daylight';
  for (const [name, value] of Object.entries(theme?.vars || {})) customPreview.style.setProperty(name, value);
}

// DeskTime's own cards need the dark palette when the theme's background is dark, whichever layout it uses
function isDark() {
  const pen = document.createElement('canvas').getContext('2d');
  pen.fillStyle = getComputedStyle(customPreview).backgroundColor;
  pen.fillRect(0, 0, 1, 1);
  const [r, g, b] = pen.getImageData(0, 0, 1, 1).data;
  return .2126 * r + .7152 * g + .0722 * b < 110;
}

// Compile, preview and store. Throws when the CSS is not usable
async function storeCustom(css, base) {
  const next = DTRCustom.compile(css, base);
  previewCustom(next);
  next.dark = isDark();
  await chrome.storage.local.set({ customTheme: next });
  custom = next;
}

chrome.storage.local.get({ customTheme: null }, ({ customTheme }) => {
  custom = customTheme;
  if (custom) {
    customCss.value = custom.css;
    customBase.value = custom.base;
    previewCustom(custom);
  }
  chrome.storage.sync.get({ theme: '', monthTheme: '', darkMode: false }, (data) => showTheme(pickTheme(data)));
});

document.getElementById('customExample').addEventListener('click', () => {
  if (customCss.value.trim() && !confirm('Replace your CSS with the example?')) return;
  // The example is the chosen theme's own list of variables
  const rules = [...document.styleSheets].flatMap(sheet => [...sheet.cssRules]);
  const source = rules.find(r => r.selectorText?.includes(`[data-dtr-theme="${customBase.value}"]`));
  const lines = [...source.style].map(name => `  ${name}: ${source.style.getPropertyValue(name).trim()};`);
  customCss.value = `/* Colours, fonts and corners */\n:root {\n${lines.join('\n')}\n}\n\n/* Any part of the dashboard, for example the large figure */\n.dtr-figure { font-size: 80px; }\n`;
  customMessage('Example inserted. Change it, then save.');
});

document.getElementById('customSave').addEventListener('click', async () => {
  const css = customCss.value;
  try {
    if (!css.trim()) {
      const { theme } = await chrome.storage.sync.get({ theme: '' });
      if (theme === 'custom') await chrome.storage.sync.set({ theme: customBase.value });
      await chrome.storage.local.remove('customTheme');
      custom = null;
      previewCustom(null);
      return customMessage('Custom theme removed');
    }
    await storeCustom(css, customBase.value);
    await chrome.storage.sync.set({ theme: 'custom' });
    showTheme('custom');
    customMessage('Saved and in use');
  } catch (err) {
    previewCustom(custom);
    customMessage(err.message, true);
  }
});
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'sync' && changes.graphStyle) showGraph(changes.graphStyle.newValue);
  if (area === 'sync' && changes.theme) showTheme(pickTheme({ theme: changes.theme.newValue }));
});
document.querySelector('.themes').addEventListener('change', (e) => {
  if (e.target.value === 'custom') document.getElementById('customEditor').open = true;
  if (e.target.value !== 'custom' || custom) return chrome.storage.sync.set({ theme: e.target.value });
  customMessage('Paste your CSS or insert the example, then save');
  chrome.storage.sync.get({ theme: '', monthTheme: '', darkMode: false }, (data) => showTheme(pickTheme(data)));
});

const compactBox = document.getElementById('compact');
chrome.storage.sync.get({ compactLayout: true }, (data) => { compactBox.checked = data.compactLayout; });
compactBox.addEventListener('change', () => chrome.storage.sync.set({ compactLayout: compactBox.checked }));

async function checkDeskTimePage() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (tab?.id == null || !/^https:\/\/(?:[^/]+\.)?desktime\.com\/app\//.test(tab.url)) return;
  const status = document.getElementById('pageStatus');
  try {
    const page = await chrome.tabs.sendMessage(tab.id, 'desktime-page-status');
    if (page?.visible) return;
    status.textContent = page?.supported
      ? 'DeskTime loaded, but the dashboard could not read this page. Refresh the DeskTime tab.'
      : 'Open My DeskTime to see the dashboard.';
  } catch {
    status.textContent = 'Refresh your DeskTime tab. If this remains, check the extension’s site access for desktime.com.';
  }
  status.hidden = false;
}
checkDeskTimePage();

function renderList() {
  list.innerHTML = '';
  const entries = Object.keys(days).flatMap(kind => days[kind].map(date => ({ kind, date })));
  entries.sort((a, b) => a.date.localeCompare(b.date));
  const old = entries.filter(e => e.date < PRUNE_BEFORE).length;
  pruneBtn.hidden = !old;
  pruneBtn.textContent = `Remove ${old} older than a year`;
  if (!entries.length) {
    const li = document.createElement('li');
    li.className = 'empty';
    li.textContent = 'No days off added';
    list.appendChild(li);
  }
  for (const { kind, date } of entries) {
    const li = document.createElement('li');
    const label = document.createElement('span');
    label.className = 'date';
    const [y, mo, d] = date.split('-').map(Number);
    label.textContent = new Date(y, mo - 1, d).toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
    const tag = document.createElement('span');
    tag.className = `tag ${kind}`;
    tag.textContent = LABELS[kind];
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = '×';
    btn.title = 'Remove';
    btn.setAttribute('aria-label', `Remove ${label.textContent}`);
    btn.addEventListener('click', () => saveDays(kind, days[kind].filter(d => d !== date)));
    li.append(label, tag, btn);
    list.appendChild(li);
  }
}

function saveDays(kind, next) {
  days[kind] = next;
  chrome.storage.sync.set({ [kind]: next }, renderList);
}

pruneBtn.addEventListener('click', () => {
  for (const kind of Object.keys(days)) saveDays(kind, days[kind].filter(d => d >= PRUNE_BEFORE));
});

document.getElementById('add').addEventListener('click', () => {
  const date = holidayInput.value;
  const kind = kindSelect.value;
  if (!date) return;
  // A date can be either holiday or half day, not both
  const other = kind === 'holidays' ? 'halfDays' : 'holidays';
  if (days[other].includes(date)) saveDays(other, days[other].filter(d => d !== date));
  if (!days[kind].includes(date)) saveDays(kind, [...days[kind], date].sort());
  holidayInput.value = '';
});

document.getElementById('save').addEventListener('click', () => {
  const fail = (msg) => {
    status.className = 'err';
    status.textContent = msg;
  };
  const m = input.value.trim().match(/^(\d{1,2}):([0-5]\d)$/);
  if (!m) return fail('Target: use format H:MM, e.g. 8:30');
  const e = eodInput.value.trim().match(/^([01]?\d|2[0-3]):([0-5]\d)$/);
  if (!e) return fail('End of day: use 24h HH:MM, e.g. 18:30');
  // Start of day is optional; empty hides the "arrive by" clock time
  const sod = sodInput.value.trim();
  const s = sod.match(/^([01]?\d|2[0-3]):([0-5]\d)$/);
  if (sod && !s) return fail('Start of day: use 24h HH:MM, e.g. 9:30');
  const workDays = [...workdaysBox.querySelectorAll('input:checked')].map(b => +b.value).sort();
  if (!workDays.length) return fail('Select at least one working day');
  // Per-day targets are optional; blank falls back to the daily target
  const dayTargets = {};
  for (const override of overridesBox.querySelectorAll('input')) {
    const v = override.value.trim();
    if (!v) continue;
    const t = v.match(/^(\d{1,2}):([0-5]\d)$/);
    if (!t) {
      document.getElementById('customTargets').open = true;
      override.focus();
      return fail(`${DAY_NAMES[override.dataset.day]} target: use H:MM, e.g. 6:00`);
    }
    dayTargets[override.dataset.day] = `${+t[1]}:${t[2]}`;
  }
  const startOfDay = s ? `${+s[1]}:${s[2]}` : '';
  chrome.storage.sync.set({ dailyTarget: `${+m[1]}:${m[2]}`, endOfDay: `${+e[1]}:${e[2]}`, startOfDay, workDays, dayTargets }, () => {
    status.className = 'ok';
    status.textContent = 'Saved';
    setTimeout(() => { status.textContent = ''; }, 2000);
  });
});

// Keep only known keys with valid values, so a bad file cannot break the content script
function sanitize(raw) {
  const time = v => typeof v === 'string' && /^\d{1,2}:[0-5]\d$/.test(v);
  const dates = v => Array.isArray(v) && v.every(d => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d));
  // Per-person maps keyed by employee id or 'me'
  const map = (v, ok) => v && typeof v === 'object' && !Array.isArray(v)
    && Object.entries(v).every(([k, x]) => /^(\d+|me)$/.test(k) && ok(x));
  const checks = {
    dailyTarget: time,
    endOfDay: time,
    startOfDay: v => v === '' || time(v),
    workDays: v => Array.isArray(v) && v.length > 0 && v.every(d => Number.isInteger(d) && d >= 0 && d <= 6),
    dayTargets: v => !!v && typeof v === 'object' && !Array.isArray(v)
      && Object.entries(v).every(([d, t]) => /^[0-6]$/.test(d) && time(t)),
    holidays: dates,
    halfDays: dates,
    theme: v => THEMES.includes(v),
    graphStyle: v => DTRGraphs.styles.some(s => s.id === v),
    compactLayout: v => typeof v === 'boolean',
    salaries: v => map(v, n => typeof n === 'number' && n >= 0),
    preLeaves: v => map(v, n => typeof n === 'number' && n >= 0),
    carryOver: v => map(v, b => b === true),
  };
  const out = {};
  for (const [key, ok] of Object.entries(checks)) if (key in raw && ok(raw[key])) out[key] = raw[key];
  if (!out.theme && ('monthTheme' in raw || 'darkMode' in raw)) out.theme = pickTheme(raw);
  return out;
}

document.getElementById('export').addEventListener('click', () => {
  chrome.storage.sync.get(SETTINGS, (data) => {
    if (custom) data.customTheme = { base: custom.base, css: custom.css };
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
    a.download = 'desktime-remaining-settings.json';
    a.click();
  });
});

const importFile = document.getElementById('importFile');
const backupStatus = document.getElementById('backupStatus');
document.getElementById('import').addEventListener('click', () => importFile.click());
importFile.addEventListener('change', async () => {
  const file = importFile.files[0];
  if (!file) return;
  try {
    const raw = JSON.parse(await file.text());
    const clean = raw && typeof raw === 'object' ? sanitize(raw) : {};
    const pasted = raw?.customTheme;
    if (typeof pasted?.css === 'string') await storeCustom(pasted.css, pasted.base);
    if (clean.theme === 'custom' && !custom) delete clean.theme;
    if (!Object.keys(clean).length) throw new Error('No valid settings in file');
    chrome.storage.sync.set(clean, () => location.reload());
  } catch (err) {
    backupStatus.className = 'hint err';
    backupStatus.textContent = 'Import failed: not a valid settings file';
  }
  importFile.value = '';
});
