import './style.css';
import ja from './data/ja.json';
import en from './data/en.json';
import { Train, PLATFORM_X0 } from './train.js';
import { AudioEngine } from './audio.js';
import { renderStation, renderPanel, renderRoute, fillMail, esc } from './content.js';
import { quadMatrix } from './quad.js';

const DATA = { ja, en };
const $ = (id) => document.getElementById(id);
const store = {
  get(k) {
    try {
      return localStorage.getItem(k);
    } catch {
      return null;
    }
  },
  set(k, v) {
    try {
      localStorage.setItem(k, v);
    } catch {
      /* storage unavailable */
    }
  },
};

const mqReduce = window.matchMedia('(prefers-reduced-motion: reduce)');
const reducedMotion = mqReduce.matches;
const lowPower =
  window.matchMedia('(pointer: coarse)').matches || (navigator.hardwareConcurrency || 8) <= 4 || Math.min(window.innerWidth, window.innerHeight) < 600;

let lang = store.get('lang') === 'en' ? 'en' : 'ja';
const d = () => DATA[lang];
const fmt = (s, vars) => s.replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? '');

// ---------------------------------------------------------------- state
const app = {
  next: 0, // index of the next station
  current: -1, // station whose door is open
  phase: 'idle', // idle | running | braking | arrived | opening | open | closing | departing
  t: 0,
  pending: null, // station index to stop at after departing
  overlay: null, // 'station' | 'panel' | 'route' | 'menu'
  playing: false, // camera is on the right screen and the game takes input
  panelId: null,
  returnFocus: null,
};
const ride = { speed: 1, accel: 0, platformX: PLATFORM_X0, door: 0, dolly: 0, highlight: { door: false } };
const BRAKE_T = reducedMotion ? 2.2 : 3.4;
const DEPART_T = reducedMotion ? 1.8 : 2.8;
// quicker run when jumping to a station from the menu or the timeline
const BRAKE_FAST = reducedMotion ? 1.6 : 2.3;
const DEPART_FAST = reducedMotion ? 1.2 : 1.7;

const audio = new AudioEngine();
let train;

const ease = (x) => (x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2);

// ---------------------------------------------------------------- ride
function requestStop(idx) {
  if (idx != null) {
    app.next = idx;
    updateLeftScreen();
  }
  if (app.phase === 'running' || app.phase === 'idle') {
    startBraking(idx != null);
  } else if (app.phase === 'open') {
    if (app.current === app.next) return;
    app.pending = app.next;
    closeDoor();
  } else {
    // in transition: stop at this station once possible
    app.pending = app.next;
  }
}

function startBraking(fast = false) {
  app.phase = 'braking';
  app.t = 0;
  app.brakeT = fast ? BRAKE_FAST : BRAKE_T;
  app.target = app.next;
  app.nextOverride = null;
  const st = d().stations;
  train.setStationSign(st[app.target], st[(app.target + 1) % st.length]);
  audio.brake(app.brakeT * 0.95);
}

function closeDoor() {
  if (app.phase !== 'open') return;
  hideOverlay('station');
  app.phase = 'closing';
  app.t = 0;
  audio.door(false);
}

function stepRide(dt) {
  const prev = ride.speed;
  app.t += dt;
  // the door may only be open while stopped at a station; anywhere else it is shut
  if (!['opening', 'open', 'closing'].includes(app.phase)) {
    ride.door = 0;
    ride.dolly = 0;
  }
  switch (app.phase) {
    case 'idle':
      ride.speed += (0.35 - ride.speed) * Math.min(1, dt * 2);
      break;
    case 'running':
      ride.speed += (1 - ride.speed) * Math.min(1, dt * 0.8);
      ride.platformX = PLATFORM_X0;
      break;
    case 'braking': {
      const p = Math.min(app.t / app.brakeT, 1);
      const s0 = Math.max(prev, 0.0001);
      // speed decreases linearly to zero; platform arrives exactly when speed hits 0
      ride.speed = Math.min(s0, 1 - p);
      ride.platformX = PLATFORM_X0 * Math.pow(1 - p, 2); // platform slides in from the right
      if (p >= 1) {
        ride.speed = 0;
        ride.platformX = 0;
        app.phase = 'arrived';
        app.t = 0;
        app.current = app.target;
        audio.chime();
        updateLeftScreen();
      }
      break;
    }
    case 'arrived':
      if (app.t > (reducedMotion ? 0.6 : 1.3)) {
        app.phase = 'opening';
        app.t = 0;
        audio.door(true);
      }
      break;
    case 'opening': {
      const p = Math.min(app.t / 1.2, 1);
      ride.door = ease(Math.max(0, (app.t - 0.35) / 0.95));
      ride.dolly = ease(p);
      if (app.t >= 1.35) {
        ride.door = 1;
        ride.dolly = 1;
        app.phase = 'open';
        showStation(app.current);
      }
      break;
    }
    case 'closing': {
      const p = Math.min(app.t / 1.2, 1);
      ride.door = 1 - ease(Math.min(1, p * 1.2));
      ride.dolly = 1 - ease(p);
      if (p >= 1) {
        ride.door = 0;
        ride.dolly = 0;
        // advance to the next station (or the one chosen from the menu)
        if (app.pending != null) {
          app.next = app.pending;
        } else if (app.nextOverride != null) {
          app.next = app.nextOverride;
          app.nextOverride = null;
        } else {
          app.next = (app.current + 1) % d().stations.length;
        }
        app.current = -1;
        app.phase = 'departing';
        app.t = 0;
        updateLeftScreen();
      }
      break;
    }
    case 'departing': {
      const p = Math.min(app.t / (app.pending != null ? DEPART_FAST : DEPART_T), 1);
      ride.speed = p;
      ride.platformX = -PLATFORM_X0 * p * p; // and leaves to the left
      if (p >= 1) {
        app.phase = 'running';
        ride.platformX = PLATFORM_X0;
        if (app.pending != null) {
          app.pending = null;
          // short run before the requested stop
          setTimeout(() => app.phase === 'running' && startBraking(true), 150);
        }
      }
      break;
    }
  }
  ride.accel = dt > 0 ? (ride.speed - prev) / dt : 0;
}

// ---------------------------------------------------------------- text / HUD
function applyLang() {
  const L = d();
  const u = L.ui;
  document.documentElement.lang = lang;
  document.title = L.meta.title;
  $('menu-btn-label').textContent = u.menu;
  $('btn-menu').setAttribute('aria-label', u.menuOpen);
  for (const id of ['station-close', 'panel-close', 'route-close', 'menu-close']) {
    const b = $(id);
    b.innerHTML = `<span class="x" aria-hidden="true"></span><span class="cl-label">${esc(id === 'station-close' ? u.closeDoor : id === 'route-close' ? u.screenExit : u.close)}</span><kbd>Esc</kbd>`;
  }
  $('jump-exit').innerHTML = `<span class="x" aria-hidden="true"></span><span class="cl-label">${esc(u.screenExit)}</span>`;
  $('menu-help').textContent = u.menuHelp;
  renderToolbar();
  updateLeftScreen();
  if (train) {
    train.setGameLabels({ loading: lang === 'ja' ? '読み込み中' : 'LOADING' });
    const st = L.stations;
    train.setStationSign(st[app.current >= 0 ? app.current : app.next], st[((app.current >= 0 ? app.current : app.next) + 1) % st.length]);
  }
  // re-render open content
  if (app.overlay === 'station' || (app.overlay === 'menu' && app.current >= 0)) {
    if (app.current >= 0 && !$('station').hidden) fillStation(app.current, true);
  }
  if (!$('panel').hidden && app.panelId) fillPanel(app.panelId);
  if (!$('route').hidden) fillRoute();
  if (!$('menu').hidden) buildMenu(menuIndex);
  updateHotspotLabels();
}

function renderToolbar() {
  const u = d().ui;
  $('btn-lang').innerHTML = `<svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="8" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M2 10h16M10 2c2.4 2.2 2.4 13.8 0 16M10 2c-2.4 2.2-2.4 13.8 0 16" fill="none" stroke="currentColor" stroke-width="1.4"/></svg><span>${u.langShort}</span>`; // the language being shown now
  $('btn-lang').setAttribute('aria-label', u.langToggle);
  const on = audio.on;
  const b = $('btn-sound');
  b.innerHTML = `<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M2 7h4l5-4v14l-5-4H2z" fill="currentColor"/>${on ? '<path d="M14 6.5a5 5 0 010 7M16.5 4a8.5 8.5 0 010 12" fill="none" stroke="currentColor" stroke-width="1.6"/>' : '<path d="M13 7l6 6M19 7l-6 6" stroke="#1123ed" stroke-width="2.2"/>'}</svg><span>${u.sound} ${on ? u.on : u.off}</span>`;
  b.setAttribute('aria-pressed', String(on));
  b.setAttribute('aria-label', on ? u.soundToggleOff : u.soundToggleOn);
}

function updateLeftScreen() {
  if (!train) return;
  const L = d();
  const showNow = app.current >= 0 && ['arrived', 'opening', 'open', 'closing'].includes(app.phase);
  train.setLeftScreen({
    stations: L.stations,
    index: showNow ? app.current : app.phase === 'braking' ? app.target : app.next,
    mode: showNow ? 'now' : 'next',
    labels: { next: L.ui.next, nowAt: L.ui.nowAt },
  });
  updateHotspotLabels();
}

function updateHotspotLabels() {
  const L = d();
  const st = L.stations[app.next];
  $('hs-door').setAttribute('aria-label', fmt(L.ui.doorLabel, { station: `${st.code} ${st.name}` }));
  $('hs-left').setAttribute('aria-label', fmt(L.ui.leftScreenLabel, { station: `${st.code} ${st.name}` }));
  $('hs-right').setAttribute('aria-label', L.ui.rightScreenLabel);
}

let toastTimer;
function toast(msg) {
  const t = $('toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 1800);
}

// ---------------------------------------------------------------- overlays
function setHotspotsEnabled(on) {
  $('hotspots').inert = !on;
  $('hotspots').classList.toggle('off', !on);
}

function showOverlay(id, focusEl) {
  const el = $(id);
  el.classList.remove('leaving');
  el.hidden = false;
  el.shownAt = performance.now();
  app.overlay = id;
  if (id === 'menu') document.body.classList.add('menu-open');
  setHotspotsEnabled(false);
  $('hud').classList.toggle('dim', id !== 'menu');
  requestAnimationFrame(() => (focusEl || el.querySelector('.close-btn'))?.focus({ preventScroll: true }));
}

function hideOverlay(id) {
  const el = $(id);
  if (el.hidden) return;
  el.classList.add('leaving');
  const done = () => {
    if (!el.classList.contains('leaving')) return; // reopened meanwhile
    el.hidden = true;
    el.classList.remove('leaving');
  };
  if ((id === 'station' || id === 'route') && !reducedMotion && el.animate && train) {
    // close back into the door outline / the screen
    const r = train.hotspotRects()[id === 'station' ? 'door' : 'left'];
    const W = window.innerWidth;
    const H = window.innerHeight;
    const inset = `inset(${Math.max(0, r.top)}px ${Math.max(0, W - r.right)}px ${Math.max(0, H - r.bottom)}px ${Math.max(0, r.left)}px)`;
    el.animate([{ clipPath: 'inset(0px 0px 0px 0px)' }, { clipPath: inset }], { duration: 480, easing: 'cubic-bezier(.7,0,.3,1)', fill: 'forwards' }).onfinish = (e) => {
      done();
      e.target.cancel();
    };
  } else if (reducedMotion) done();
  else {
    setTimeout(done, 460);
  }
  if (id === 'route') {
    setTimeout(() => {
      train.focusTo(null, 1.2);
      audio.swoop(false);
    }, reducedMotion ? 0 : 300);
  }
  app.overlay = topOverlay(id);
  if (id === 'menu') document.body.classList.remove('menu-open');
  if (!app.overlay) {
    setHotspotsEnabled(true);
    $('hud').classList.remove('dim');
  }
  if (app.returnFocus && !app.overlay) {
    app.returnFocus.focus({ preventScroll: true });
    app.returnFocus = null;
  }
}

function topOverlay(except) {
  for (const id of ['menu', 'route', 'panel', 'station']) {
    if (id !== except && !$(id).hidden && !$(id).classList.contains('leaving')) return id;
  }
  return null;
}

function fillStation(idx, keepScroll = false) {
  const inner = $('station-inner');
  const sc = inner.scrollTop;
  inner.innerHTML = renderStation(d(), idx);
  inner.dataset.station = d().stations[idx].id;
  inner.querySelectorAll('.to-project').forEach((b) =>
    b.addEventListener('click', () => {
      goToProject(b.dataset.project);
    })
  );
  if (keepScroll) inner.scrollTop = sc;
}

let pendingProject = null;
function goToProject(id) {
  pendingProject = id;
  requestStop(1);
}

function showStation(idx) {
  fillStation(idx);
  const el = $('station');
  el.hidden = false;
  $('station-inner').scrollTop = 0;
  // reveal from the door outline
  if (!reducedMotion && el.animate) {
    const r = train.hotspotRects().door;
    const W = window.innerWidth;
    const H = window.innerHeight;
    const inset = `inset(${Math.max(0, r.top)}px ${Math.max(0, W - r.right)}px ${Math.max(0, H - r.bottom)}px ${Math.max(0, r.left)}px)`;
    el.animate([{ clipPath: inset }, { clipPath: 'inset(0px 0px 0px 0px)' }], { duration: 650, easing: 'cubic-bezier(.7,0,.2,1)' });
  }
  showOverlay('station');
  if (pendingProject) {
    const card = document.getElementById(`project-${pendingProject}`);
    pendingProject = null;
    if (card) setTimeout(() => {
      card.scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth', block: 'start' });
      card.focus({ preventScroll: true });
      card.classList.add('flash');
    }, 500);
  }
}

function fillPanel(id) {
  const inner = $('panel-inner');
  inner.innerHTML = renderPanel(d(), id);
  inner.dataset.panel = id;
  if (id === 'contact') {
    fillMail(inner, (ok) => {
      audio.blip('copy');
      toast(ok ? d().ui.copied : 'Copy failed');
    });
  }
}

function openPanel(id) {
  app.panelId = id;
  fillPanel(id);
  $('panel-inner').scrollTop = 0;
  showOverlay('panel');
}

function fillRoute() {
  $('route-inner').innerHTML = renderRoute(d(), app.next);
  $('route-inner')
    .querySelectorAll('[data-station]')
    .forEach((b) =>
      b.addEventListener('click', () => {
        const i = Number(b.dataset.station);
        audio.blip('select');
        hideOverlay('route');
        if (app.phase === 'open' && i !== app.current) {
          requestStop(i);
        } else {
          // change where the train stops next, without stopping now
          app.next = i;
          app.nextOverride = i;
          if (app.pending != null) app.pending = i;
          updateLeftScreen();
        }
      })
    );
}

/** Glide the camera to a screen, then run `then`. */
function swoopTo(side, then) {
  setHotspotsEnabled(false);
  train.focusTo(side, 1.4);
  audio.swoop(true);
  setTimeout(then, reducedMotion ? 150 : 1250);
}

/** Grow an element out of a projected rect (the screen the camera is on). */
function revealFrom(el, r, dur = 520) {
  if (reducedMotion || !el.animate) return;
  const W = window.innerWidth;
  const H = window.innerHeight;
  const inset = `inset(${Math.max(0, r.top)}px ${Math.max(0, W - r.right)}px ${Math.max(0, H - r.bottom)}px ${Math.max(0, r.left)}px)`;
  el.animate([{ clipPath: inset }, { clipPath: 'inset(0px 0px 0px 0px)' }], { duration: dur, easing: 'cubic-bezier(.7,0,.2,1)' });
}

function openRoute() {
  app.returnFocus = $('hs-left');
  swoopTo('left', () => {
    fillRoute();
    showOverlay('route', $('route-inner').querySelector('.on button'));
    revealFrom($('route'), train.hotspotRects().left);
  });
}

// ---------------------------------------------------------------- SPACE-JUMP on the right screen
const GAME_URL = 'https://mimish0778.github.io/space-jump/';
const GAME_W = 960;
const GAME_H = 517;

function loadGame() {
  const host = $('jump');
  if (host.firstChild) return;
  const ifr = document.createElement('iframe');
  ifr.src = GAME_URL;
  ifr.title = 'SPACE-JUMP';
  ifr.allow = 'autoplay; gamepad';
  ifr.tabIndex = -1;
  ifr.width = GAME_W;
  ifr.height = GAME_H;
  ifr.addEventListener('load', () => {
    host.classList.add('ready');
    train.gameLive = true;
  });
  host.appendChild(ifr);
}

function placeGame() {
  const host = $('jump');
  if (!host.firstChild) return;
  host.style.transform = quadMatrix(GAME_W, GAME_H, train.screenQuad('right'));
}

function openGame() {
  if (app.playing) return;
  loadGame();
  app.playing = true;
  app.returnFocus = $('hs-right');
  swoopTo('right', () => {
    if (!app.playing) return;
    document.body.classList.add('playing');
    audio.blip('select');
    const ifr = $('jump').querySelector('iframe');
    ifr.tabIndex = 0;
    ifr.focus();
  });
}

function exitGame() {
  if (!app.playing) return;
  app.playing = false;
  document.body.classList.remove('playing');
  const ifr = $('jump').querySelector('iframe');
  if (ifr) ifr.tabIndex = -1;
  train.focusTo(null, 1.2);
  audio.swoop(false);
  setHotspotsEnabled(true);
  app.returnFocus?.focus({ preventScroll: true });
  app.returnFocus = null;
}

// ---------------------------------------------------------------- menu
let menuIndex = 0;
function buildMenu(sel = 0) {
  const list = $('menu-list');
  const items = d().menu;
  list.innerHTML = items
    .map(
      (m, i) => `<li role="none" style="--i:${i}; --n:${items.length}">
      <button type="button" role="menuitem" class="mi" data-i="${i}">
        <span class="mi-cursor" aria-hidden="true"></span>
        <span class="mi-label"><b>${esc(m.label[0])}</b>${esc(m.label.slice(1))}</span>
        <span class="mi-sub">${esc(m.sub)}</span>
      </button></li>`
    )
    .join('');
  list.querySelectorAll('.mi').forEach((b) => {
    b.addEventListener('mouseenter', () => selectMenu(Number(b.dataset.i)));
    b.addEventListener('focus', () => selectMenu(Number(b.dataset.i), false));
    b.addEventListener('click', () => chooseMenu(Number(b.dataset.i)));
  });
  selectMenu(sel, false, true);
}

function selectMenu(i, sound = true, force = false) {
  if (i === menuIndex && !force) return;
  menuIndex = i;
  const items = d().menu;
  $('menu-list')
    .querySelectorAll('.mi')
    .forEach((b, j) => {
      b.classList.toggle('sel', j === i);
      b.parentElement.classList.toggle('sel', j === i);
    });
  $('menu-desc').textContent = items[i].desc;
  if (sound) audio.blip('move', i);
}

function openMenu() {
  if (!$('menu').hidden) return;
  if (app.playing) exitGame();
  app.returnFocus = $('btn-menu');
  audio.blip('open');
  buildMenu(menuIndex);
  showOverlay('menu', $('menu-list').querySelectorAll('.mi')[menuIndex]);
}

function closeMenu() {
  audio.blip('close');
  hideOverlay('menu');
}

function chooseMenu(i) {
  const item = d().menu[i];
  audio.blip('select');
  app.returnFocus = null;
  hideOverlay('menu');
  const stationIdx = d().stations.findIndex((s) => s.id === item.id);
  if (stationIdx >= 0) {
    // close any full-screen panel and stop at that station
    if (!$('panel').hidden) hideOverlay('panel');
    if (app.phase === 'open' && app.current === stationIdx) return;
    requestStop(stationIdx);
  } else {
    if (!$('panel').hidden) {
      fillPanel(item.id);
      app.panelId = item.id;
      return;
    }
    app.returnFocus = $('btn-menu');
    openPanel(item.id);
  }
}

// ---------------------------------------------------------------- input
function onEsc() {
  if (app.playing) return exitGame();
  const top = topOverlay();
  if (top === 'menu') closeMenu();
  else if (top === 'route') hideOverlay('route');
  else if (top === 'panel') hideOverlay('panel');
  else if (top === 'station') closeDoor();
}

function bindInput() {
  $('hs-door').addEventListener('click', () => {
    if (app.phase === 'running' || app.phase === 'idle') {
      audio.blip('select');
      requestStop();
    }
  });
  $('hs-left').addEventListener('click', openRoute);
  $('hs-right').addEventListener('click', openGame);
  for (const id of ['hs-door', 'hs-left', 'hs-right']) {
    const el = $(id);
    const key = id.replace('hs-', '');
    el.addEventListener('mouseenter', () => (ride.highlight[key] = true));
    el.addEventListener('mouseleave', () => (ride.highlight[key] = false));
    el.addEventListener('focus', () => (ride.highlight[key] = true));
    el.addEventListener('blur', () => (ride.highlight[key] = false));
  }
  $('station-close').addEventListener('click', closeDoor);
  $('panel-close').addEventListener('click', () => hideOverlay('panel'));
  $('route-close').addEventListener('click', () => hideOverlay('route'));
  $('jump-exit').addEventListener('click', exitGame);
  $('jump-shield').addEventListener('click', exitGame);
  $('menu-close').addEventListener('click', closeMenu);
  $('btn-menu').addEventListener('click', openMenu);
  $('menu').addEventListener('click', (e) => {
    if (e.target === $('menu') || e.target.classList.contains('menu-wipe')) closeMenu();
  });
  $('btn-lang').addEventListener('click', toggleLang);
  $('btn-sound').addEventListener('click', () => {
    audio.unlock();
    audio.setOn(!audio.on);
    store.set('sound', audio.on ? '1' : '0');
    renderToolbar();
  });
  // browsers only allow audio after a user gesture: start on the first one
  const unlock = () => audio.unlock();
  window.addEventListener('pointerdown', unlock, { capture: true });
  window.addEventListener('keydown', unlock, { capture: true });

  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      onEsc();
      return;
    }
    if (!$('menu').hidden) {
      const n = d().menu.length;
      if (e.key === 'ArrowDown' || e.key === 'ArrowRight') {
        e.preventDefault();
        selectMenu((menuIndex + 1) % n);
        $('menu-list').querySelectorAll('.mi')[menuIndex].focus();
      } else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') {
        e.preventDefault();
        selectMenu((menuIndex - 1 + n) % n);
        $('menu-list').querySelectorAll('.mi')[menuIndex].focus();
      } else if (e.key === 'Tab') {
        trapFocus(e, $('menu'));
      }
      return;
    }
    const top = topOverlay();
    if (e.key === 'Tab' && top) trapFocus(e, $(top));
    if (!top && (e.key === 'm' || e.key === 'M')) openMenu();
  });
  window.addEventListener('resize', () => train && train.resize());
  document.addEventListener('visibilitychange', () => {
    if (!audio.ctx) return;
    if (document.hidden) audio.ctx.suspend();
    else audio.ctx.resume();
  });
}

function trapFocus(e, root) {
  const f = [...root.querySelectorAll('a[href], button:not([disabled]), iframe, [tabindex]:not([tabindex="-1"])')].filter(
    (x) => x.offsetParent !== null
  );
  if (!f.length) return;
  const first = f[0];
  const last = f[f.length - 1];
  if (e.shiftKey && document.activeElement === first) {
    e.preventDefault();
    last.focus();
  } else if (!e.shiftKey && document.activeElement === last) {
    e.preventDefault();
    first.focus();
  }
}

function toggleLang() {
  lang = lang === 'ja' ? 'en' : 'ja';
  store.set('lang', lang);
  audio.blip('move');
  applyLang();
}

// ---------------------------------------------------------------- hotspots
function placeHotspots() {
  if (!train || $('hotspots').classList.contains('off')) return;
  const r = train.hotspotRects();
  for (const [id, rect] of [
    ['hs-door', r.door],
    ['hs-left', r.left],
    ['hs-right', r.right],
  ]) {
    // while hovered, the hit area grows a little so camera sway cannot
    // push the edge back and forth under a still cursor
    const pad = ride.highlight[id.slice(3)] ? 14 : 0;
    const s = $(id).style;
    s.transform = `translate(${rect.left - pad}px, ${rect.top - pad}px)`;
    s.width = `${rect.right - rect.left + pad * 2}px`;
    s.height = `${rect.bottom - rect.top + pad * 2}px`;
    s.setProperty('--pad', `${pad}px`);
  }
  $('hs-door').classList.toggle('busy', !(app.phase === 'running' || app.phase === 'idle'));
}

// ---------------------------------------------------------------- boot
async function boot() {
  audio.on = store.get('sound') !== '0';
  if (reducedMotion) document.documentElement.classList.add('reduce');
  bindInput();

  try {
    train = new Train($('scene'), { lowPower, reducedMotion });
  } catch (err) {
    document.body.insertAdjacentHTML('beforeend', '<p class="no-webgl">WebGL is not available in this browser.</p>');
    console.error(err);
    return;
  }
  app.phase = 'running';
  applyLang();
  $('hud').hidden = false;
  requestAnimationFrame(() => $('hud').classList.add('in'));
  setHotspotsEnabled(true);

  let last = performance.now();
  const loop = (now) => {
    const dt = Math.min((now - last) / 1000, 0.05);
    last = now;
    // the station page and panels are opaque; once their fade-in is over nothing behind them shows
    train.covered = ['station', 'panel'].some((id) => {
      const el = $(id);
      return !el.hidden && !el.classList.contains('leaving') && now - el.shownAt > 900;
    });
    stepRide(dt);
    const traveled = train.update(dt, ride);
    audio.updateRun(ride.speed, traveled);
    placeHotspots();
    placeGame();
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);

  // redraw canvas text once the web fonts arrive
  document.fonts?.ready.then(() => {
    updateLeftScreen();
    const st = d().stations;
    train.setStationSign(st[app.next], st[(app.next + 1) % st.length]);
  });

  // the game on the right screen loads once the car is up
  setTimeout(loadGame, 1200);

}

boot();
