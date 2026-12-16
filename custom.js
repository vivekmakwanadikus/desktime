// Custom theme: turns pasted CSS into a stylesheet for the dashboard page. Loaded by the popup; dark.js only injects the result.
globalThis.DTRCustom = (() => {
  const BASES = ['daylight', 'timecard', 'night'];
  const MAX = 100000;

  // Returns { base, css, out, vars } or throws an Error with a message for the user.
  // out = the rules nested under the active custom theme, so they outrank the built-in ones without !important
  function compile(css, base) {
    if (!BASES.includes(base)) throw new Error('Choose a layout');
    if (css.length > MAX) throw new Error('The CSS is too long. Keep it under 100,000 characters.');
    const text = css.replace(/\/\*[\s\S]*?\*\//g, ' ');
    // A remote address in a shared theme could leak what the page shows, salary included. Escapes could hide one
    if (/@import|image-set\s*\(|\bsrc\s*\(|url\((?!\s*["']?data:)/i.test(text)) throw new Error('Remove links and imports. Only data: addresses are allowed.');
    if (text.includes('\\')) throw new Error('Remove backslashes. Use the character itself.');
    const parse = t => {
      const sheet = new CSSStyleSheet();
      sheet.replaceSync(t);
      return [...sheet.cssRules];
    };
    let rules = parse(text);
    // Bare variables without a selector
    if (/^\s*--t-/.test(text)) rules = parse(`:root { ${text} }`);
    if (!rules.length) throw new Error('No CSS rules found. Insert the example to see the format.');

    const top = [];
    const nested = [];
    const vars = {};
    for (const rule of rules) {
      // These two cannot be nested
      if (rule instanceof CSSFontFaceRule || rule instanceof CSSKeyframesRule) { top.push(rule.cssText); continue; }
      if (rule instanceof CSSStyleRule && /^(:root|html)$/.test(rule.selectorText)) {
        for (const name of rule.style) if (name.startsWith('--t-')) vars[name] = rule.style.getPropertyValue(name);
      }
      nested.push(rule.cssText.replace(/(^|[\s,{}(])(?::root|html)(?=[\s,{.:[)])/g, '$1&'));
    }
    const out = `${top.join('\n')}\n:root[data-dtr-custom="on"][data-dtr-theme] {\n${nested.join('\n')}\n}`;
    return { base, css, out, vars };
  }

  return { BASES, compile };
})();
