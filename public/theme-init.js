// Applies the persisted theme before React mounts to avoid a light/dark flash.
// Kept as an external file so the Content-Security-Policy needs no inline-script allowance.
(function () {
  try {
    var raw = localStorage.getItem('chesszen:prefs');
    var theme = raw ? JSON.parse(raw).theme : 'system';
    var dark = theme === 'dark' || (theme !== 'light' && window.matchMedia('(prefers-color-scheme: dark)').matches);
    document.documentElement.classList.toggle('dark', dark);
    document.documentElement.style.colorScheme = dark ? 'dark' : 'light';
  } catch (_) {
    /* storage unavailable — fall back to light */
  }
})();
