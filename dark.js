(() => {
  // Colours resolve to the active theme in themes.css, so generated rules follow a theme change
  const BG = 'var(--t-bg)';
  const SURFACE = 'var(--t-card)';
  const RAISED = 'var(--t-raised)';
  const BORDER = 'var(--t-line)';
  const TEXT = 'var(--t-text)';
  const MUTED = 'var(--t-muted)';

  // DeskTime themes through --dt-* palette variables; inverting the gray scale recolors most of the app
  const BASE = `
    html.dtr-dark { color-scheme:dark;
      --dt-gray50:${BG}; --dt-gray100:${RAISED}; --dt-gray150:${BORDER}; --dt-gray200:#34373b; --dt-gray250:#4c5056;
      --dt-gray300:#5d6269; --dt-gray400:#7f848b; --dt-gray500:${MUTED}; --dt-gray550:#a5a9af; --dt-gray600:#b4b8bd;
      --dt-gray700:#c3c6ca; --dt-gray800:#dddfe1; --dt-gray900:#ecedee;
      --dt-green100:#16281a; --dt-orange100:#33190f; --dt-red50:#2a1416; --dt-red100:#3a171a; --dt-yellow100:#33290c;
      --dt-azure100:#12263a; --dt-pink100:#2a1630; --dt-aqua100:#0f2a2c; --dt-yellow900:#fcd34d;
      --dt-background-primary:${SURFACE}; --dt-surface-background:${SURFACE};
      --dt-profile-menu-bg:${RAISED}; --dt-toast-background:${RAISED}; --dt-tooltip-background:${RAISED};
      --dt-input-background-color:${RAISED}; --dt-input-background-color-hover:${RAISED};
      --dt-input-background-color-filled:${RAISED}; --dt-input-background-color-error:${RAISED};
      --dt-check-radio-background-color:${RAISED};
      --dt-border-primary:#ffffff52; --dt-border-secondary:#ffffff2e; --dt-border-tertiary:#ffffff14;
      --dt-background-dynamic-lvl-1:#ffffff08; --dt-background-dynamic-lvl-2:#ffffff12;
      --dt-interactive-hover:#ffffff14; --dt-interactive-pressed:#ffffff24; }
    html.dtr-dark { background-color:${BG}; }
    html.dtr-dark body { background-color:${BG}; color:${TEXT}; }`;

  // DeskTime's own shell and cards in the active theme. Tokens come from themes.css, the board itself from board.css
  const SKIN = `
    html.dtr-skin { color-scheme:light; background-color:var(--t-bg); }
    html.dtr-skin.dtr-dark { color-scheme:dark; }
    html.dtr-skin:not(.dtr-dark) { --dt-background-primary:var(--t-card); --dt-surface-background:var(--t-card); }
    html.dtr-skin body, html.dtr-skin main, html.dtr-skin #content { background-color:var(--t-bg) !important; color:var(--t-text); }
    html.dtr-skin body, html.dtr-skin [class*="dt-typography"], html.dtr-skin .nvd3 text,
    html.dtr-skin .btn, html.dtr-skin input { font-family:var(--t-font) !important; }
    html.dtr-skin ::selection { background:var(--t-accent-soft); color:var(--t-text); }

    html.dtr-compact:not(.dtr-ready) .dt-card--chart, html.dtr-compact:not(.dtr-ready) .dt-card--productivity-chart { visibility:hidden; }
    html:not(.dtr-board) [data-dtr-board] { display:none; }
    html.dtr-board.dtr-compact :is([data-dtr-covered], [data-dtr-grid][data-dtr-empty], .dt-card--projects-chart) { display:none !important; }
    html.dtr-board.dtr-compact .date-and-period-select-nav :is(.title, .date-picker, .tabs-container) { display:none !important; }

    html.dtr-board .date-and-period-select-nav :is(button, a.btn):has(> [class*="icon-circle-question"]:only-child),
    html.dtr-board .date-and-period-select-nav div:has(> :is(button, a.btn):only-child > [class*="icon-circle-question"]:only-child) { display:none !important; }

    html.dtr-skin #sidebar { background-color:var(--t-side) !important; box-shadow:none; }
    html.dtr-skin #sidebar .nav-link { color:var(--t-side-text) !important; border-radius:var(--t-radius-sm); font:400 14px/20px var(--t-font); }
    html.dtr-skin #sidebar .nav-link :is(span, i, svg) { color:inherit !important; }
    html.dtr-skin #sidebar .nav-link:hover { background-color:var(--t-side-raised) !important; color:var(--t-side-strong) !important; }
    html.dtr-skin #sidebar .nav-link.active { background-color:var(--t-side-raised) !important; color:var(--t-side-strong) !important;
      border-color:transparent !important; outline:0; box-shadow:none; font-weight:500; }
    html.dtr-skin #sidebar .nav-link:focus-visible { outline:2px solid var(--t-side-strong); outline-offset:-2px; }
    html.dtr-skin nav.main-header .navbar { background-color:var(--t-card) !important; box-shadow:inset 0 -1px 0 var(--t-line) !important; }
    html.dtr-skin .top-bar-global-search .form-control, html.dtr-skin .twitter-typeahead .form-control {
      background-color:var(--t-sunken) !important; border:1px solid var(--t-edge) !important; border-radius:var(--t-radius-sm); color:var(--t-text) !important; }

    html.dtr-skin .date-and-period-select-nav .title { font:500 28px/36px var(--t-display) !important; letter-spacing:-.02em; color:var(--t-text) !important; }
    html.dtr-skin .date-and-period-select-nav .date-picker { background-color:var(--t-card) !important; border:1px solid var(--t-edge) !important;
      border-radius:var(--t-radius-sm) !important; box-shadow:none; }
    html.dtr-skin .date-and-period-select-nav .date-picker * { color:var(--t-text-2) !important; }
    html.dtr-skin .btn-secondary, html.dtr-skin .btn-light, html.dtr-skin #ai-summary-trigger-button {
      color:var(--t-text) !important; background:var(--t-card) !important; border:1px solid var(--t-edge) !important;
      border-radius:var(--t-radius-sm) !important; box-shadow:none !important; transition:background-color 150ms var(--t-ease); }
    html.dtr-skin .btn-secondary:hover, html.dtr-skin .btn-light:hover, html.dtr-skin #ai-summary-trigger-button:hover { background:var(--t-hover) !important; }
    html.dtr-skin .btn-primary { color:var(--t-on-accent) !important; background:var(--t-accent) !important; border:1px solid transparent !important;
      border-radius:var(--t-radius-sm) !important; box-shadow:none !important; }
    html.dtr-skin .btn-primary:hover { background:var(--t-accent-hover) !important; }
    html.dtr-skin .btn:focus-visible, html.dtr-skin #ai-summary-trigger-button:focus-visible { outline:2px solid var(--t-accent); outline-offset:2px; }
    html.dtr-skin #ai-summary-trigger-button :is(span, i) { background:none !important; color:inherit !important; -webkit-text-fill-color:currentColor !important; }
    html.dtr-skin .tabs-container { background-color:var(--t-hover) !important; border-radius:var(--t-radius-sm) !important; padding:4px !important;
      box-shadow:none !important; border:0 !important; }
    html.dtr-skin .tabs-container .tab { border-radius:4px !important; color:var(--t-text-2) !important; background:transparent !important; box-shadow:none !important; }
    html.dtr-skin .tabs-container .tab.active { background-color:var(--t-raised) !important; color:var(--t-text) !important; }

    html.dtr-skin .dt-card { background-color:var(--t-card) !important; color:var(--t-text); border:1px solid var(--t-line) !important;
      border-radius:var(--t-radius) !important; box-shadow:none !important; }
    html.dtr-skin .dt-card--chart { overflow:hidden; }
    html.dtr-skin .dt-card .dt-typography-h6 { font-size:16px; line-height:24px; font-weight:500 !important; color:var(--t-text) !important; }
    html.dtr-skin .dt-card--chart .dt-typography-h3 { font:500 28px/36px var(--t-num) !important; letter-spacing:-.02em; font-variant-numeric:tabular-nums; }
    html.dtr-skin .text-green400 { color:var(--t-good) !important; }
    html.dtr-skin .text-red500 { color:var(--t-bad) !important; }
    html.dtr-skin .dt-card--productivity-chart .nv-bar { rx:2px; }
    html.dtr-board .dt-card--productivity-chart[data-dtr-placed][data-dtr-graph] .nv-bar { opacity:0 !important; }
    html.dtr-board .dt-card--productivity-chart[data-dtr-placed][data-dtr-graph] .nv-y.nv-axis { visibility:hidden !important; }
    /* content.js tags each bar by the meaning of its original DeskTime colour */
    html.dtr-skin .nv-bar[data-dtr-bar="good"] { fill:var(--t-good) !important; }
    html.dtr-skin .nv-bar[data-dtr-bar="bad"] { fill:var(--t-bad) !important; }
    html.dtr-skin .nv-bar[data-dtr-bar="neutral"] { fill:var(--t-edge) !important; }
    html.dtr-skin .dt-card--productivity-chart .interval {
      background-image:none !important; background-color:var(--t-sunken) !important; border-color:var(--t-muted) !important; }
    html.dtr-skin .dt-card--productivity-chart .interval.online { background-color:var(--t-edge) !important; }
    html.dtr-skin .dt-card--productivity-chart .interval.now { background-color:var(--t-text) !important; }
    html.dtr-board [data-dtr-anchor] { position:relative; }
    /* content.js lays the card over its slot in the board; the slot shows through */
    html.dtr-board .dt-card--productivity-chart[data-dtr-placed] { position:absolute !important; z-index:1; left:var(--dtr-x, 0); top:var(--dtr-y, 0);
      width:var(--dtr-w) !important; max-width:none !important; margin:0 !important; background:none !important; border:0 !important; }
    html.dtr-board .dt-card--productivity-chart[data-dtr-placed] :is(.card-body, .table-responsive, svg) { background:none !important; }
    html.dtr-skin .nvtooltip { color:var(--t-text) !important; background:var(--t-raised) !important; border:1px solid var(--t-line) !important;
      border-radius:var(--t-radius-sm) !important; box-shadow:var(--t-shadow-pop) !important; font-family:var(--t-font) !important; }
    html.dtr-skin .nvd3 text { fill:var(--t-muted); }
    html.dtr-skin .nvd3 .nv-axis line, html.dtr-skin .nvd3 .nv-axis path { stroke:var(--t-line); }
    html.dtr-skin .dt-card--apps [class*="header-"] { background-color:var(--t-sunken) !important; border-top:0 !important;
      border-bottom:1px solid var(--t-line); color:var(--t-text) !important; }
    html.dtr-skin .dt-card--apps .header-productive { color:var(--t-good) !important; }
    html.dtr-skin .dt-card--apps .header-unproductive { color:var(--t-bad) !important; }
    html.dtr-skin .dt-card--apps .header-neutral { color:var(--t-muted) !important; }
    @media (prefers-reduced-motion:reduce) { html.dtr-skin .btn, html.dtr-skin #ai-summary-trigger-button { transition:none !important; } }`;

  const COLOR_PROPS = ['color', 'fill', 'stroke'];
  const BORDER_PROPS = ['border-top-color', 'border-right-color', 'border-bottom-color', 'border-left-color', 'outline-color'];

  function parseRgb(v) {
    const m = /^rgba?\((\d+), (\d+), (\d+)(?:, ([\d.]+))?\)$/.exec(v);
    return m ? { r: +m[1], g: +m[2], b: +m[3], a: m[4] === undefined ? 1 : +m[4] } : null;
  }

  function neutral(c) {
    return Math.max(c.r, c.g, c.b) - Math.min(c.r, c.g, c.b) <= 24;
  }

  function lum(c) {
    return (c.r + c.g + c.b) / 3;
  }

  // Light neutral background -> dark surface; colored and already-dark backgrounds are kept
  function darkBg(v) {
    if (v === 'var(--dt-white)') return SURFACE;
    const c = parseRgb(v);
    if (!c || c.a < 0.5 || !neutral(c) || lum(c) < 200) return null;
    return lum(c) >= 253 ? SURFACE : RAISED;
  }

  function lightText(v) {
    const c = parseRgb(v);
    if (!c || !c.a || !neutral(c) || lum(c) > 130) return null;
    if (c.a < 1) return `rgba(255, 255, 255, ${c.a})`;
    return lum(c) <= 60 ? TEXT : MUTED;
  }

  function darkBorder(v) {
    const c = parseRgb(v);
    if (!c || !c.a || !neutral(c)) return null;
    if (lum(c) >= 180) return c.a < 1 ? `rgba(255, 255, 255, ${Math.min(c.a, 0.12)})` : BORDER;
    if (lum(c) <= 80 && c.a < 1) return `rgba(255, 255, 255, ${Math.min(c.a, 0.16)})`;
    return null;
  }

  // Prefix every selector in a list with html.dtr-dark (commas inside :is()/[] are not separators)
  function scope(selectorText) {
    const parts = [];
    let depth = 0;
    let cur = '';
    for (const ch of selectorText) {
      if (ch === '(' || ch === '[') depth++;
      if (ch === ')' || ch === ']') depth--;
      if (ch === ',' && !depth) {
        parts.push(cur);
        cur = '';
      } else cur += ch;
    }
    parts.push(cur);
    return parts.map(s => {
      s = s.trim();
      return /^(html|:root)(?![\w-])/.test(s) ? s.replace(/^(html|:root)/, 'html.dtr-dark') : `html.dtr-dark ${s}`;
    }).join(',');
  }

  // Dark overrides for hardcoded (non-variable) colors in DeskTime's own rules
  function convert(rules, out) {
    for (const rule of rules) {
      if (rule.cssRules && rule.conditionText !== undefined) {
        const inner = [];
        convert(rule.cssRules, inner);
        if (inner.length) out.push(`${rule.cssText.slice(0, rule.cssText.indexOf('{'))}{${inner.join('')}}`);
        continue;
      }
      const st = rule.style;
      if (!st || !rule.selectorText) continue;
      const decl = [];
      const imp = p => (st.getPropertyPriority(p) ? ' !important' : '');
      const bgRaw = st.getPropertyValue('background-color') || st.getPropertyValue('background').trim();
      const bg = darkBg(bgRaw);
      if (bg) decl.push(`background-color:${bg}${imp('background-color') || imp('background')}`);
      // Rule keeps its own colored/dark background: its text and border already suit it
      const keepsBg = !bg && bgRaw && parseRgb(bgRaw)?.a > 0.5;
      if (!keepsBg) {
        for (const p of COLOR_PROPS) {
          const v = lightText(st.getPropertyValue(p));
          if (v) decl.push(`${p}:${v}${imp(p)}`);
        }
        for (const p of BORDER_PROPS) {
          const v = darkBorder(st.getPropertyValue(p));
          if (v) decl.push(`${p}:${v}${imp(p)}`);
        }
      }
      if (decl.length) out.push(`${scope(rule.selectorText)}{${decl.join(';')}}`);
    }
  }

  // Sidebar and messages panel are dark already: give them back the original grays, plus every
  // variable derived from a gray (derived variables resolve at :root, so they must be redeclared)
  function restoreRule(rootVars) {
    const isGray = k => /^--dt-gray\d+$/.test(k);
    const derived = new Set();
    let grew = true;
    while (grew) {
      grew = false;
      for (const [k, v] of Object.entries(rootVars)) {
        if (derived.has(k) || isGray(k)) continue;
        if (/var\(--dt-gray\d+\)/.test(v) || [...derived].some(d => v.includes(`var(${d})`))) {
          derived.add(k);
          grew = true;
        }
      }
    }
    const decl = Object.entries(rootVars).filter(([k]) => isGray(k) || derived.has(k)).map(([k, v]) => `${k}:${v}`);
    return decl.length ? `html.dtr-dark #sidebar,html.dtr-dark #messages{${decl.join(';')}}` : '';
  }

  function ensureStyle(id) {
    let el = document.getElementById(id);
    if (!el) {
      el = document.createElement('style');
      el.id = id;
      document.documentElement.appendChild(el);
    }
    return el;
  }

  let sheetCount = -1;
  function build() {
    // At document_start the site's sheets are still arriving. Keep the
    // cached colors until the complete set can be converted in one pass.
    if (document.readyState === 'loading') return mount();
    if (document.styleSheets.length === sheetCount) return mount();
    sheetCount = document.styleSheets.length;
    const out = [];
    const rootVars = {};
    for (const sheet of document.styleSheets) {
      if (sheet.ownerNode?.id?.startsWith('dtr-')) continue;
      try {
        for (const rule of sheet.cssRules) {
          if (rule.selectorText !== ':root') continue;
          for (const p of rule.style) if (p.startsWith('--')) rootVars[p] = rule.style.getPropertyValue(p).trim();
        }
        convert(sheet.cssRules, out);
      } catch (e) {
        // Cross-origin stylesheet: rules not readable
      }
    }
    const css = `${restoreRule(rootVars)}\n${out.join('\n')}`;
    const el = ensureStyle('dtr-dark-generated');
    if (el.textContent !== css) {
      el.textContent = css;
      try {
        localStorage.setItem(CSS_KEY, css);
      } catch (e) {
        // Cache is an optimisation only
      }
    }
    mount();
  }

  // Own styles go last so they win over page rules of equal specificity; the skin is always on, the dark layers only when enabled
  function mount() {
    const skin = ensureStyle('dtr-skin');
    if (skin.textContent !== SKIN) skin.textContent = SKIN;
    if (enabled) document.documentElement.append(ensureStyle('dtr-dark-base'), ensureStyle('dtr-dark-generated'));
    document.documentElement.append(skin);
    if (custom) document.documentElement.append(ensureStyle('dtr-custom'));
  }

  // chrome.storage answers asynchronously (bridge round trip), after the first paint. The page's own
  // localStorage is synchronous, so the last known theme, layout and generated dark CSS are cached there
  // and applied before anything renders; chrome.storage stays the source of truth and corrects the cache.
  const CACHE_KEY = 'dtr-cache';
  const CSS_KEY = 'dtr-dark-css';
  const root = document.documentElement;

  function readCache() {
    try {
      return JSON.parse(localStorage.getItem(CACHE_KEY)) || {};
    } catch (e) {
      return {};
    }
  }

  function writeCache(patch) {
    try {
      localStorage.setItem(CACHE_KEY, JSON.stringify({ ...readCache(), ...patch }));
    } catch (e) {
      // Storage blocked or full: next load just waits for chrome.storage
    }
  }

  // Settings saved before version 1.2 hold a month theme and a dark switch instead of one theme
  function pickTheme({ theme, monthTheme, darkMode }) {
    if (['daylight', 'timecard', 'night', 'custom'].includes(theme)) return theme;
    return monthTheme === 'graphite' || monthTheme === 'slate' || (darkMode && monthTheme !== 'paper') ? 'night' : 'daylight';
  }

  const cached = readCache();
  let theme = pickTheme(cached);
  let custom = cached.custom; // { base, out, dark }, checked and compiled by custom.js in the popup
  let enabled;

  function apply() {
    const own = theme === 'custom' && custom;
    // Without a saved custom theme (another computer, for example) the choice falls back to Daylight
    root.dataset.dtrTheme = own ? custom.base : theme === 'custom' ? 'daylight' : theme;
    if (custom) root.dataset.dtrCustom = own ? 'on' : 'saved';
    else delete root.dataset.dtrCustom;
    ensureStyle('dtr-custom').textContent = own ? custom.out : '';
    enabled = own ? custom.dark : theme === 'night';
    root.classList.add('dtr-skin');
    root.classList.toggle('dtr-dark', enabled);
    if (!enabled) return mount();
    ensureStyle('dtr-dark-base').textContent = BASE;
    build();
  }

  // Layout class is owned here (document_start) so the first paint already has it; compact is the default
  function setCompact(on) {
    root.classList.toggle('dtr-compact', on);
    writeCache({ compact: on });
  }
  root.classList.toggle('dtr-compact', cached.compact !== false);
  // Don't leave cards hidden if this page has no board or its content script fails.
  setTimeout(() => root.classList.add('dtr-ready'), 500);

  // Synchronous first paint from the cache
  if (theme === 'night' || (theme === 'custom' && custom?.dark)) {
    try {
      const cached = localStorage.getItem(CSS_KEY);
      if (cached) ensureStyle('dtr-dark-generated').textContent = cached;
    } catch (e) {
      // No cached CSS: generated rules arrive once the page stylesheets load
    }
  }
  apply();

  chrome.storage.sync.get({ theme: '', darkMode: false, compactLayout: true, monthTheme: '' }, (data) => {
    theme = pickTheme(data);
    writeCache({ theme });
    setCompact(data.compactLayout !== false);
    apply();
  });
  function setCustom(value) {
    custom = value && { base: value.base, out: value.out, dark: value.dark };
    writeCache({ custom });
    apply();
  }
  chrome.storage.local.get({ customTheme: null }, (data) => setCustom(data.customTheme));
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes.customTheme) setCustom(changes.customTheme.newValue);
    if (area !== 'sync') return;
    if (changes.compactLayout) setCompact(changes.compactLayout.newValue !== false);
    if (!changes.theme) return;
    theme = pickTheme({ theme: changes.theme.newValue });
    writeCache({ theme });
    apply();
  });
  // Let the first dashboard frame paint before scanning the site's CSS.
  let pending = false;
  function refreshStyles() {
    mount();
    if (!enabled || pending) return;
    pending = true;
    requestIdleCallback(() => {
      pending = false;
      if (enabled) build();
    }, { timeout: 500 });
  }
  document.addEventListener('DOMContentLoaded', refreshStyles);
  window.addEventListener('load', refreshStyles);
})();
