// Builds HTML for stations and panels from the language data.

export const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const ICONS = {
  github:
    '<svg viewBox="0 0 16 16" aria-hidden="true"><path fill="currentColor" d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z"/></svg>',
  demo: '<svg viewBox="0 0 16 16" aria-hidden="true"><path fill="currentColor" d="M4 2.5v11l9-5.5z"/></svg>',
  article:
    '<svg viewBox="0 0 16 16" aria-hidden="true"><path fill="currentColor" d="M3 1h7l3 3v11H3zm1.5 5v1.2h7V6zm0 2.8V10h7V8.8zm0 2.8v1.2h5v-1.2z"/></svg>',
  ext: '<svg viewBox="0 0 16 16" aria-hidden="true"><path fill="currentColor" d="M9 1h6v6l-2.2-2.2L8.4 9.2 6.8 7.6l4.4-4.4zM2 3h5v2H4v7h7V9h2v5H2z"/></svg>',
  mail: '<svg viewBox="0 0 16 16" aria-hidden="true"><path fill="currentColor" d="M1 3h14v10H1zm1.6 1.5L8 8.6l5.4-4.1zM2.5 6.2v5.3h11V6.2L8 10.4z"/></svg>',
  copy: '<svg viewBox="0 0 16 16" aria-hidden="true"><path fill="currentColor" d="M5 1h9v10h-2V3H5zM2 4h9v11H2zm1.5 1.5v8h6v-8z"/></svg>',
};

function linkBtn(type, url, label) {
  return `<a class="link-btn link-${type}" href="${esc(url)}" target="_blank" rel="noopener noreferrer">${ICONS[type] || (type.startsWith('github') ? ICONS.github : ICONS.ext)}<span>${esc(label)}</span>${ICONS.ext.replace('<svg', '<svg class="ext"')}</a>`;
}

function stationHeader(st, idx) {
  return `
  <header class="st-head">
    <div class="st-code" aria-hidden="true"><span>${esc(st.code)}</span></div>
    <div class="st-names">
      <h2 id="station-title" class="st-name">${esc(st.name)}</h2>
      <p class="st-sub">${esc(st.sub)}</p>
    </div>
    <ol class="st-route" aria-hidden="true">
      ${[0, 1, 2].map((i) => `<li class="${i === idx ? 'on' : ''}"></li>`).join('')}
    </ol>
  </header>`;
}

/**
 * Screenshots of the work, from public/projects/.
 * - `shots`: one or more files, stacked top to bottom.
 * - `shotLayout: 'phones'`: portrait phone captures, side by side at their own shape
 *   inside the same 16:9 viewer as the other shots.
 * Without `shots`, <id>.webp is tried over the generated card, which stays visible until a file exists.
 */
function viewer(p, i, total, u) {
  const src = (f) => esc(`${import.meta.env.BASE_URL}projects/${f}`);
  const img = (f, cls) => `<img class="${cls}" src="${src(f)}" alt="${esc(p.title)}" loading="lazy" decoding="async" onerror="this.remove()">`;
  const glass = '<span class="p-glass" aria-hidden="true"></span>';
  if (p.shotLayout === 'phones') {
    return `<div class="p-thumb p-phones">${p.shots.map((f) => img(f, 'p-phone')).join('')}${glass}</div>`;
  }
  if (p.shots) {
    return p.shots.map((f) => `<div class="p-thumb">${img(f, 'p-shot')}${glass}</div>`).join('');
  }
  return `<div class="p-thumb">${thumb(p, i, total)}${img(`${p.id}.webp`, 'p-shot')}${glass}</div>`;
}

function thumb(p, i, total = 5) {
  const angles = [-18, 14, -8, 22, -26];
  const a = angles[i % angles.length];
  const big = p.glyph.length > 1 ? 96 : 150;
  return `<svg class="thumb" viewBox="0 0 320 180" role="img" aria-label="${esc(p.title)}">
    <rect width="320" height="180" fill="#06070d"/>
    <g transform="rotate(${a} 160 90)">
      <rect x="-60" y="62" width="440" height="58" fill="#1123ed"/>
      <rect x="-60" y="128" width="440" height="6" fill="#1123ed" opacity=".6"/>
      <rect x="-60" y="40" width="440" height="3" fill="#ffffff" opacity=".5"/>
    </g>
    <polygon points="210,0 320,0 320,180 260,180" fill="#0a0b1a"/>
    <text x="28" y="${big === 150 ? 150 : 128}" font-family="Saira Condensed, sans-serif" font-weight="600" font-size="${big}" fill="#ffffff" stroke="#06070d" stroke-width="5" paint-order="stroke">${esc(p.glyph)}</text>
  </svg>`;
}

export function renderResearch(d) {
  const r = d.research;
  const u = d.ui;
  return `
  ${stationHeader(d.stations[0], 0)}
  <div class="st-body">
    <p class="lead">${esc(r.lead)}</p>
    <p class="aff">${esc(r.affiliation)}</p>
    <div class="research-list">
      ${r.items
        .map(
          (it) => `
        <article class="r-card">
          <div class="r-tag"><span>${esc(it.tag)}</span><em>${esc(it.label)}</em><time>${esc(it.period)}</time></div>
          <h3>${esc(it.title)}</h3>
          <p>${esc(it.summary)}</p>
          <div class="r-cols">
            <section><h4>${esc(u.methods)}</h4><ul>${it.methods.map((m) => `<li>${esc(m)}</li>`).join('')}</ul></section>
            <section><h4>${esc(u.researchWork)}</h4><p>${esc(it.role)}</p></section>
          </div>
          <ul class="chips">${it.tech.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>
        </article>`
        )
        .join('')}
    </div>
    <p class="note">${esc(r.note)}</p>
  </div>`;
}

export function renderProjects(d) {
  const p = d.projects;
  const u = d.ui;
  return `
  ${stationHeader(d.stations[1], 1)}
  <div class="st-body">
    <p class="lead">${esc(p.lead)}</p>
    <div class="project-list">
      ${p.items
        .map(
          (it, i) => `
        <article class="p-card" id="project-${esc(it.id)}" tabindex="-1">
          <figure class="p-frame">
            <figcaption class="p-hud"><span class="p-hud-dot"></span>${String(i + 1).padStart(2, '0')} / ${String(p.items.length).padStart(2, '0')}<span class="p-hud-id">${esc(it.id.toUpperCase())}</span></figcaption>
            <div class="p-views">${viewer(it, i, p.items.length, u)}</div>
            <span class="p-corner" aria-hidden="true"></span>
          </figure>
          <div class="p-main">
            <h3>${esc(it.title)}</h3>
            <p class="p-one">${esc(it.one)}</p>
            ${it.event ? `<p class="p-event">${esc(it.event)}</p>` : ''}
            <dl class="p-meta">
              <div><dt>${esc(u.period)}</dt><dd>${esc(it.period)}</dd></div>
              <div><dt>${esc(u.form)}</dt><dd>${esc(it.form)}</dd></div>
              <div class="wide"><dt>${esc(u.role)}</dt><dd>${esc(it.role)}</dd></div>
            </dl>
          </div>
          <div class="p-detail">
            <h4>${esc(u.highlight)}</h4>
            <ul class="p-high">${it.highlight.map((h) => `<li>${esc(h)}</li>`).join('')}</ul>
            <ul class="chips">${it.tech.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>
            <div class="links">${it.links.map((l) => linkBtn(l.type, l.url, u[l.type])).join('')}</div>
          </div>
        </article>`
        )
        .join('')}
    </div>
  </div>`;
}

export function renderActivities(d) {
  const a = d.activities;
  const u = d.ui;
  return `
  ${stationHeader(d.stations[2], 2)}
  <div class="st-body">
    <p class="lead">${esc(a.lead)}</p>
    <div class="tl-legend"><span class="lg-main">${esc(a.axisLabel)}</span><span class="lg-side">${esc(a.sideLabel)}</span></div>
    <ol class="timeline">
      ${a.items
        .map(
          (it) => `
        <li class="tl-row${it.upcoming ? ' upcoming' : ''}${it.main ? ' has-main' : ''}">
          <time class="tl-date">${esc(it.date)}</time>
          <div class="tl-axis" aria-hidden="true"><span></span></div>
          <div class="tl-content">
            ${it.upcoming ? `<span class="badge-up">${esc(u.upcoming)}</span>` : ''}
            ${it.main ? `<p class="tl-main">${esc(it.main)}</p>` : ''}
            ${it.side
              .map(
                (s) =>
                  `<p class="tl-side">${esc(s.text)}${
                    s.project ? ` <button type="button" class="to-project" data-project="${esc(s.project)}">${esc(u.toProjects)}</button>` : ''
                  }</p>`
              )
              .join('')}
          </div>
        </li>`
        )
        .join('')}
    </ol>
  </div>`;
}

export function renderStation(d, idx) {
  return [renderResearch, renderProjects, renderActivities][idx](d);
}

function panelHeader(item) {
  return `<header class="pn-head">
    <h2 id="panel-title">${esc(item.label)}</h2>
    <p>${esc(item.sub)}</p>
  </header>`;
}

export function renderProfile(d) {
  const p = d.profile;
  const item = d.menu.find((m) => m.id === 'profile');
  return `
  ${panelHeader(item)}
  <div class="pn-body profile">
    <div class="pf-name">
      <p class="pf-big">${esc(p.name)}</p>
      <p class="pf-kana">${esc(p.kana)}</p>
    </div>
    <section><h3>${esc(p.affLabel)}</h3><ul class="plain">${p.affiliation.map((a) => `<li>${esc(a)}</li>`).join('')}</ul></section>
    <section class="pf-bio">${p.bio.map((b) => `<p>${esc(b)}</p>`).join('')}</section>
    <section><h3>${esc(p.skillsLabel)}</h3>
      <div class="skill-grid">
        ${p.skillGroups.map((g) => `<div class="skill"><h4>${esc(g.label)}</h4><ul class="chips">${g.items.map((i) => `<li>${esc(i)}</li>`).join('')}</ul></div>`).join('')}
      </div>
    </section>
    <section><h3>${esc(p.certLabel)}</h3><ul class="plain">${p.certs.map((c) => `<li>${esc(c)}</li>`).join('')}</ul></section>
  </div>`;
}

export function renderSite(d) {
  const s = d.site;
  const item = d.menu.find((m) => m.id === 'site');
  return `
  ${panelHeader(item)}
  <div class="pn-body site">
    <p class="lead">${esc(s.lead)}</p>
    ${s.sections.map((sec) => `<section><h3>${esc(sec.h)}</h3>${sec.p.map((p) => `<p>${esc(p)}</p>`).join('')}</section>`).join('')}
    <div class="links">${linkBtn('github', s.repo, s.repoLabel)}</div>
  </div>`;
}

// Email is assembled at runtime so it never appears as plain text in the HTML.
function mailAddress() {
  const rev = (s) => s.split('').reverse().join('');
  return [rev('544yatuhs'), rev('pj.kooltuo')].join(String.fromCharCode(64));
}

export function renderContact(d) {
  const c = d.contact;
  const u = d.ui;
  const item = d.menu.find((m) => m.id === 'contact');
  return `
  ${panelHeader(item)}
  <div class="pn-body contact">
    <p class="lead">${esc(c.lead)}</p>
    <div class="mail-row">
      <span class="mail-label">${ICONS.mail}${esc(c.mailLabel)}</span>
      <span class="mail-addr" id="mail-addr"></span>
      <button type="button" class="copy-btn" id="mail-copy">${ICONS.copy}<span>${esc(u.copy)}</span></button>
    </div>
    <div class="links">
      ${c.links.map((l) => `<a class="link-btn big" href="${esc(l.url)}" target="_blank" rel="noopener noreferrer">${ICONS.github}<span>${esc(l.label)}</span>${l.handle ? `<small>${esc(l.handle)}</small>` : ''}${ICONS.ext.replace('<svg', '<svg class="ext"')}</a>`).join('')}
    </div>
  </div>`;
}

export function fillMail(root, onCopy) {
  const addr = mailAddress();
  const el = root.querySelector('#mail-addr');
  if (!el) return;
  el.textContent = addr;
  root.querySelector('#mail-copy').addEventListener('click', async () => {
    let ok = false;
    try {
      await navigator.clipboard.writeText(addr);
      ok = true;
    } catch {
      const ta = document.createElement('textarea');
      ta.value = addr;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try {
        ok = document.execCommand('copy');
      } catch {
        ok = false;
      }
      ta.remove();
    }
    onCopy(ok);
  });
}

export function renderPanel(d, id) {
  return { profile: renderProfile, site: renderSite, contact: renderContact }[id](d);
}

export function renderRoute(d, nextIdx) {
  const u = d.ui;
  return `
  <header class="pn-head"><h2 id="route-title">${esc(u.routeTitle)}</h2><p>${esc(u.routeHint)}</p></header>
  <ol class="route-map">
    ${d.stations
      .map(
        (s, i) => `<li class="${i === nextIdx ? 'on' : ''}">
        <button type="button" data-station="${i}" aria-pressed="${i === nextIdx}">
          <span class="rm-dot" aria-hidden="true"></span>
          <span class="rm-code">${esc(s.code)}</span>
          <span class="rm-name">${esc(s.name)}</span>
          <span class="rm-sub">${esc(s.sub)}</span>
        </button>
      </li>`
      )
      .join('')}
  </ol>`;
}
