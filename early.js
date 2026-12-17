// Runs before first paint, so DeskTime's original layout never flashes; content.js takes over once the page has loaded
(() => {
  const root = document.documentElement;
  chrome.storage.sync.get({ darkMode: true }, ({ darkMode }) => root.classList.toggle('dtr-dark', darkMode !== false));
  if (!/^\/app\/(my|employee\/\d+)(\/|$)/.test(location.pathname)) return;
  root.classList.add('dtr-loading');
  // content.js removes the class on its first render; show the page anyway if that never happens
  setTimeout(() => root.classList.remove('dtr-loading'), 4000);
})();
