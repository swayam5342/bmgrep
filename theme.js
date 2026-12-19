// Loaded in <head> (not a module) so the theme is set before first paint. localStorage is shared by all extension pages.
const THEMES = { auto: '◐ auto', dark: '● dark', light: '○ light' };
const applyTheme = () => {
  const t = THEMES[localStorage.theme] ? localStorage.theme : 'auto';
  document.documentElement.dataset.theme = t;
  const b = document.getElementById('theme');
  if (b) { b.textContent = THEMES[t]; b.title = 'Theme: ' + t + ' (click to switch)'; }
};
applyTheme();
addEventListener('storage', applyTheme); // another open bmgrep page changed it
addEventListener('DOMContentLoaded', () => {
  applyTheme();
  document.getElementById('theme').onclick = () => {
    const keys = Object.keys(THEMES);
    localStorage.theme = keys[(keys.indexOf(document.documentElement.dataset.theme) + 1) % keys.length];
    applyTheme();
    document.getElementById('q')?.focus(); // keep typing going to the search box
  };
});
