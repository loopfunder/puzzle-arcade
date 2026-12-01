const root = document.documentElement;
const control = document.getElementById('theme');
const system = window.matchMedia('(prefers-color-scheme: dark)');
let preference;
try { preference = localStorage.getItem('puzzle-arcade-theme'); } catch {}
function updateTheme() {
  const dark = preference === 'dark' || (preference !== 'light' && system.matches);
  root.dataset.theme = dark ? 'dark' : 'light';
  control.textContent = dark ? '☼  Light mode' : '◐  Dark mode';
  control.hidden = false;
}
control.onclick = () => {
  preference = root.dataset.theme === 'dark' ? 'light' : 'dark';
  try { localStorage.setItem('puzzle-arcade-theme', preference); } catch {}
  updateTheme();
};
updateTheme();
system.addEventListener('change', updateTheme);
