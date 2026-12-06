/* Study Agent web prototype runtime.
 *
 * Every screen, binding and tap rule comes from the Figma Hi-fi v2 page (js/data.js).
 * This file is a small interpreter for those rules, so the web version behaves
 * exactly like the Figma prototype:
 *   data-v="<var>"   layer visible when the variable is true
 *   data-t="<var>"   text shows the variable's value
 *   data-w="<var>"   width in px from the variable
 *   data-bg="<var>"  background colour from the variable
 *   data-tap="<id>"  run the Figma reactions for that node on click
 * State is keyed by Figma variable ID (some names exist twice in different collections).
 *
 * Phase 2 (js/phase2.js) plugs in through window.SA_EXT: it can handle a tap itself,
 * react after the Figma rules ran, overlay derived values for display, and add
 * generated parts to a screen. The Figma rules and data stay untouched.
 */
(function () {
  'use strict';
  if (window.SA_MODE === 'real') return;   // "My plan" mode runs js/real.js instead
  const D = window.SA_DATA;
  const X = window.SA_EXT || null;
  const FLOWS = [
    { n: 1, name: 'Confirm deadlines', start: 'Dashboard' },
    { n: 2, name: 'Capture a task', start: 'Add manual task' },
    { n: 3, name: 'Replan the week', start: 'Course details' },
    { n: 4, name: 'Review an email change', start: 'Settings' },
    { n: 5, name: 'First-run setup', start: 'First-run dashboard' },
  ];
  const DISSOLVE_MS = 160;
  const DARK = '119:96';   // the "dark" variable the Dark mode row toggles

  let state = {};
  let current = null; // screen name
  let screenEl = null;

  const stage = document.getElementById('stage');
  const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const bySlug = {};
  Object.keys(D.screens).forEach((n) => { bySlug[slug(n)] = n; });

  /* ---------- expressions + actions (Figma semantics) ---------- */
  function ev(e) {
    if (e == null) return null;
    if ('v' in e) return state[e.v];
    if ('k' in e) return e.k;
    const a = e.a.map(ev);
    switch (e.f) {
      case 'EQUALS': return JSON.stringify(a[0]) === JSON.stringify(a[1]);
      case 'NOT_EQUAL': return JSON.stringify(a[0]) !== JSON.stringify(a[1]);
      case 'AND': return a.every(Boolean);
      case 'OR': return a.some(Boolean);
      case 'NOT': return !a[0];
      case 'ADDITION': return a[0] + a[1];
      case 'SUBTRACTION': return a[0] - a[1];
      case 'GREATER_THAN': return a[0] > a[1];
      case 'LESS_THAN': return a[0] < a[1];
      default: console.warn('Unknown expression', e.f); return null;
    }
  }

  // Runs actions in order; later conditions see earlier SETs (as in Figma).
  // Returns the navigation request, if any.
  function run(actions, nav) {
    for (const a of actions) {
      if ('s' in a) state[a.s] = ev(a.e);
      else if ('go' in a) nav.to = a.go, nav.tr = a.tr;
      else if ('if' in a) {
        for (const b of a.if) if (b.c == null || ev(b.c)) { run(b.a, nav); break; }
      } else if ('mode' in a) setTheme(a.mode === 'Dark');
      else if ('back' in a) nav.back = true;
    }
    return nav;
  }

  function setTheme(dark) {
    document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
  }

  /* ---------- rendering ---------- */
  // Inline SVGs reuse ids like "x0" for clip paths; make them unique per icon so they don't clash
  let iconSeq = 0;
  function hydrateIcons(root) {
    root.querySelectorAll('[data-svg]').forEach((el) => {
      const n = 'i' + (++iconSeq) + '_';
      el.innerHTML = (D.svgs[el.dataset.svg] || '')
        .replace(/\bid="([^"]+)"/g, (m, id) => `id="${n}${id}"`)
        .replace(/url\(#([^)]+)\)/g, (m, id) => `url(#${n}${id})`)
        .replace(/href="#([^"]+)"/g, (m, id) => `href="#${n}${id}"`);
    });
  }

  // Values shown on screen: the Figma state, plus Phase 2's derived values on top
  const view = () => (X ? X.view(state) : state);

  function applyBindings(root) {
    const state = view();
    root.querySelectorAll('[data-v]').forEach((el) => el.classList.toggle('is-hidden', !state[el.dataset.v]));
    root.querySelectorAll('[data-t]').forEach((el) => {
      const target = el.firstElementChild && el.firstElementChild.tagName === 'SPAN' && el.children.length === 1 ? el.firstElementChild : el;
      const val = String(state[el.dataset.t]);
      if (target.textContent !== val) target.textContent = val;
    });
    root.querySelectorAll('[data-w]').forEach((el) => { el.style.width = state[el.dataset.w] + 'px'; });
    root.querySelectorAll('[data-bg]').forEach((el) => { el.style.background = state[el.dataset.bg]; });
    // Accessible names for tap targets that are icons only
    root.querySelectorAll('[data-tap]').forEach((el) => {
      if (!el.textContent.trim() && !el.getAttribute('aria-label')) el.setAttribute('aria-label', 'Edit');
    });
  }

  function buildScreen(name) {
    const wrap = document.createElement('div');
    wrap.className = 'screen';
    wrap.innerHTML = D.screens[name];
    const root = wrap.firstElementChild;
    root.setAttribute('aria-label', name);
    root.querySelectorAll('i[data-tap]').forEach((el) => { el.setAttribute('role', 'button'); el.tabIndex = 0; });
    root.querySelectorAll('button').forEach((b) => { b.type = 'button'; });
    hydrateIcons(wrap);
    applyBindings(wrap);
    if (X) X.render(name, wrap.firstElementChild);
    return wrap;
  }

  function show(name, transition) {
    const next = buildScreen(name);
    const prev = screenEl;
    stage.appendChild(next);
    screenEl = next;
    current = name;
    document.title = name + ' · Study Agent prototype';
    history.replaceState(null, '', '#/' + slug(name));
    markFlow();
    if (X) X.save();
    if (prev) {
      const dissolve = transition && transition.startsWith('DISSOLVE');
      if (dissolve && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
        next.style.opacity = '0';
        next.getBoundingClientRect();
        next.style.transition = `opacity ${DISSOLVE_MS}ms ease-out`;
        next.style.opacity = '1';
        setTimeout(() => prev.remove(), DISSOLVE_MS + 20);
      } else prev.remove();
    }
    // Move focus into the new screen for keyboard and screen-reader users
    const h = next.querySelector('[data-tap]');
    if (document.activeElement && document.activeElement.closest('.screen')) (h || next).focus({ preventScroll: true });
  }

  function tap(id) {
    if (X && X.tap(id)) return;            // handled by Phase 2
    const rs = D.reactions[id];
    if (!rs) return;
    const nav = {};
    for (const r of rs) if (r.tr === 'ON_CLICK') run(r.a, nav);
    if (X) X.afterTap(id, nav);
    if (nav.to) show(nav.to, nav.tr);
    else refresh();
  }

  // Re-apply bindings and Phase 2's generated parts on the current screen
  function refresh() {
    if (!screenEl) return;
    applyBindings(screenEl);
    if (X) X.render(current, screenEl.firstElementChild);
    if (X) X.save();
  }

  function restart(startName) {
    state = Object.assign({}, D.defaults);
    if (X) X.reset();
    setTheme(false);
    show(startName, null);
  }

  /* ---------- input ---------- */
  stage.addEventListener('click', (e) => {
    if (e.target.closest('.p2-ui')) return;   // Phase 2 form controls handle their own input
    const t = e.target.closest('[data-tap]');
    if (t && stage.contains(t)) { e.stopPropagation(); tap(t.dataset.tap); return; }
    // Like Figma: clicking a non-interactive spot flashes the hotspots
    if (screenEl) {
      screenEl.classList.remove('hint');
      void screenEl.offsetWidth;
      screenEl.classList.add('hint');
    }
  });
  stage.addEventListener('keydown', (e) => {
    const t = e.target.closest('i[data-tap], [role="button"][data-tap]');
    if (t && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); tap(t.dataset.tap); }
  });
  document.addEventListener('keydown', (e) => {
    if ((e.key === 'r' || e.key === 'R') && !e.metaKey && !e.ctrlKey && !e.altKey && !/INPUT|TEXTAREA|SELECT/.test(e.target.tagName) && !e.target.isContentEditable) restart(flowStartFor(current));
  });

  /* ---------- flow panel ---------- */
  let activeFlow = 1;
  const flowList = document.getElementById('flows');
  FLOWS.forEach((f) => {
    const li = document.createElement('li');
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'flow';
    b.dataset.flow = f.n;
    b.innerHTML = `<span class="flow-n">${f.n}</span><span class="flow-t"><strong>${f.name}</strong><small>Starts on ${f.start}</small></span>`;
    b.addEventListener('click', () => { activeFlow = f.n; restart(f.start); });
    li.appendChild(b);
    flowList.appendChild(li);
  });
  function flowStartFor() { return (FLOWS.find((f) => f.n === activeFlow) || FLOWS[0]).start; }
  function markFlow() {
    flowList.querySelectorAll('.flow').forEach((b) => b.setAttribute('aria-current', String(+b.dataset.flow === activeFlow)));
  }
  document.getElementById('restart').addEventListener('click', () => restart(flowStartFor()));
  // Leave the demo for the real app ("My plan", js/real.js)
  if (window.SA_SET_MODE) {
    const mine = document.createElement('button');
    mine.type = 'button'; mine.className = 'reset-data back-to-plan'; mine.textContent = '← Back to my plan';
    mine.addEventListener('click', () => window.SA_SET_MODE('real', '#/home'));
    document.querySelector('.panel-head').after(mine);
  }

  /* ---------- fit the 402×874 frame to the viewport ---------- */
  const device = document.getElementById('device');
  function fit() {
    const narrow = window.innerWidth < 760;
    const pad = narrow ? 0 : 48;
    const availW = narrow ? window.innerWidth : document.getElementById('viewer').clientWidth - pad;
    const availH = window.innerHeight - pad;
    const s = Math.min(availW / 402, availH / 874, narrow ? 4 : 1.25);
    device.style.setProperty('--scale', s.toFixed(4));
  }
  window.addEventListener('resize', fit);
  window.addEventListener('hashchange', () => {
    const n = bySlug[(location.hash || '').replace(/^#\/?/, '')];
    if (n && n !== current) show(n, null);
  });

  /* ---------- boot ---------- */
  state = Object.assign({}, D.defaults);
  const fromHash = bySlug[(location.hash || '').replace(/^#\/?/, '')];
  const flowFromHash = fromHash && FLOWS.find((f) => f.start === fromHash);
  if (flowFromHash) activeFlow = flowFromHash.n;
  // Phase 2: pick up saved progress (localStorage), if any
  const saved = X ? X.init(api()) : null;
  if (saved) { state = Object.assign({}, D.defaults, saved.state); if (!flowFromHash && saved.flow) activeFlow = saved.flow; }
  setTheme(!!state[DARK]);
  fit();
  show(fromHash || (saved && saved.screen) || 'Dashboard', null);

  // What Phase 2 may use
  function api() {
    return {
      get state() { return state; }, get screen() { return current; }, get flow() { return activeFlow; },
      show: (n) => show(n, null), refresh, applyBindings: () => screenEl && applyBindings(screenEl), tap, hydrate: hydrateIcons,
      resetData: () => { state = Object.assign({}, D.defaults); setTheme(false); },
    };
  }

  // Exposed for automated tests only
  window.__SA = { get state() { return state; }, get screen() { return current; }, restart, names: D.names };
})();
