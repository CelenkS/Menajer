// "Koltuğundan izle": a full-size sheet with the club's own stadium in 3D (render3d/seatview.js, the same builder the
// match view uses): a slow orbit over the bowl and a row of seat viewpoints to fly between. three.js loads only when
// the sheet opens; without WebGL the sheet says so. Main thread only.
import { h, btn } from '../ds/ui.js';
import { sheet, toast } from '../ds/overlay.js';
import { webglOk } from '../../render3d/view.js';

/**
 * @param {any} club  career club (colors, stadium {seats, roof, pitch}, design.stadium, city, short, name)
 * @param {{fill?:number, night?:boolean, country?:any}} [o]  fill = expected attendance / capacity; country = W.countries entry (else club.country code)
 */
export function openSeatView(club, o = {}) {
  if (!club) return null;
  if (!webglOk()) { toast('Bu cihazda 3D görünüm açılamıyor (WebGL yok).', { tone: 'warn' }); return null; }
  const st = club.stadium || {}; const ds = (club.design && club.design.stadium) || {};
  let sv = null, night = o.night !== false, cur = 'orbit', tour = false;
  const cv = h('canvas', { class: 'sv-cv', 'aria-label': `${st.name || 'Stadyum'}, 3D görünüm` });
  const lbl = h('span', { class: 'sv-lbl' }, 'Yükleniyor…');
  const bar = h('div', { class: 'sv-views', role: 'group', 'aria-label': 'Bakış noktası' });
  const tourB = btn('Tur', { kind: 'ghost', size: 's', icon: 'play', onClick: () => { tour = !tour; sv && sv.tour(tour); tourB.setAttribute('aria-pressed', String(tour)); } });
  tourB.setAttribute('aria-pressed', 'false');
  const nightB = btn('Gündüz', { kind: 'ghost', size: 's', onClick: () => { night = !night; nightB.querySelector('span').textContent = night ? 'Gündüz' : 'Gece'; start(); } });
  const mark = () => { for (const b of bar.querySelectorAll('button')) { const on = b.dataset.v === cur; b.setAttribute('aria-pressed', String(on)); b.classList.toggle('is-on', on); } const v = sv && sv.views.find((x) => x.id === cur); lbl.textContent = v ? v.name : ''; };
  const sh = sheet({ title: 'Koltuğundan izle', size: 'full', cls: 'sv-sheet', onClose: () => { closed = true; ro && ro.disconnect(); if (sv) sv.destroy(); sv = null; } },
    h('div', { class: 'sv-stage' }, cv, h('div', { class: 'sv-cap' }, h('b', null, st.name || 'Stadyum'), h('small', null, `${(st.seats || 0).toLocaleString('tr-TR')} koltuk`), lbl)),
    h('div', { class: 'sv-bar' }, bar, h('div', { class: 'sv-act' }, tourB, nightB)));
  let ro = null, closed = false;
  function start() {
    import('../../render3d/seatview.js').then((M) => {
      if (closed) return;
      const keep = cur; if (sv) { sv.destroy(); sv = null; }
      // a fresh canvas each time: a WebGL context cannot be re-created on the same element after forceContextLoss
      const n = /** @type {HTMLCanvasElement} */ (cv.cloneNode(false)); const old = sh.root.querySelector('.sv-cv'); if (old) old.replaceWith(n);
      sv = M.createSeatView(n, { seats: st.seats || 15000, roof: ds.roof || st.roof, pitch: ds.pitch || (typeof st.pitch === 'string' ? st.pitch : undefined), colors: club.colors, name: club.short || club.name, city: club.city,
        country: o.country || club.country || '', clubId: club.id, kind: st.kind,
        fill: o.fill ?? 0.8, night, lite: matchMedia('(max-width: 700px)').matches, onView: (id) => { cur = id; mark(); } });
      bar.replaceChildren(...sv.views.map((v) => h('button', { type: 'button', class: 'k-chip', 'data-v': v.id, onclick: () => { sv.go(v.id); } }, v.name)));
      if (keep !== 'orbit') sv.go(keep, true); cur = keep; sv.tour(tour); mark();
      if (!ro && typeof ResizeObserver !== 'undefined') { ro = new ResizeObserver(() => sv && sv.resize()); ro.observe(sh.root.querySelector('.sv-stage')); }
    }, () => { lbl.textContent = '3D görünüm yüklenemedi'; });
  }
  start();
  return sh;
}
