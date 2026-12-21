// Runs before the body is parsed, so the first layout already matches the layout page.js sets up
// (folded menu, preview language switch). Without it the page lays out twice and the browser's
// scroll restoration lands on the first, taller layout.
document.documentElement.classList.add('js');

// Colour theme, set before the first paint so the page never flashes the other theme.
// Auto (the default) is light from 06:00 to 17:59 by the visitor's own clock, dark otherwise.
// A visitor's choice of Light or Dark is kept in this browser's localStorage on this site only;
// Auto keeps nothing. js/page.js runs the theme controls and moves Auto on at 06:00 and 18:00.
(() => {
  const root = document.documentElement;
  let pref = 'auto';
  try {
    const saved = window.localStorage.getItem('pv-theme');
    if (saved === 'light' || saved === 'dark') pref = saved;
  } catch {
    // Storage blocked (private mode, file://, site data off): Auto still works.
  }
  const hour = new Date().getHours();
  const byHour = hour >= 6 && hour < 18 ? 'light' : 'dark';
  root.dataset.themePref = pref;
  root.dataset.theme = pref === 'auto' ? byHour : pref;
})();
