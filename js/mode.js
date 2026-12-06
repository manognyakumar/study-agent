/* Picks which app runs: "real" (My plan: your own courses and tasks on real dates, js/real.js)
 * or "demo" (the Figma prototype with the Oct 26, 2026 sample week, js/app.js + js/phase2.js).
 * ?mode=demo or ?mode=real in the URL chooses one and remembers it; the default is real. */
(function () {
  'use strict';
  var KEY = 'study-agent/mode';
  var q = null;
  try { q = new URLSearchParams(location.search).get('mode'); } catch (e) { /* old browser */ }
  if (q === 'demo' || q === 'real') { try { localStorage.setItem(KEY, q); } catch (e) { /* storage blocked */ } }
  var saved = null;
  try { saved = localStorage.getItem(KEY); } catch (e) { /* storage blocked */ }
  window.SA_MODE = (q || saved) === 'demo' ? 'demo' : 'real';

  // Switch mode and reload at the given screen (hash like "#/settings")
  window.SA_SET_MODE = function (mode, hash) {
    try { localStorage.setItem(KEY, mode); } catch (e) { /* storage blocked */ }
    var u = new URL(location.href);
    u.searchParams.set('mode', mode);   // in the URL too, so it works even when storage is blocked
    u.hash = hash || '';
    history.replaceState(null, '', u.pathname + u.search + u.hash);
    location.reload();
  };
  document.documentElement.setAttribute('data-mode', window.SA_MODE);
})();
