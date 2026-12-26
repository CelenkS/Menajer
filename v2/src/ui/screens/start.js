// Start screen (title, Devam et, Yeni kariyer, Kayıtlar, Ayarlar) over a stadium scene that turns to day in the light
// theme (CSS only, stad-start.css). The new-career wizard lives in new-career.js.
import { h, mount, icon, btn, crest, face, tag } from '../ds/ui.js';
import { confirmBox, toast, sheet, closeAllSheets } from '../ds/overlay.js';
import { fmt } from '../ds/football.js';
import { sel, act, on } from '../port.js';
import { busy } from '../app.js';
import { register, go, refresh } from '../router.js';
import { LANG, setLang } from '../../i18n/i18n.js';
import { wizard, wizardPending, resetWizard } from './new-career.js';

export { wizardPending };
const VERSION = '0.1';

// ------------------------------------------------------------------ scene
/**
 * The stadium from the upper tier behind the halfway line, looking at the far goal (original art, pure SVG).
 * Night and day parts are both drawn; stad-start.css shows one of them per theme (.sb-n night, .sb-d day).
 * Pitch geometry is a small pinhole projection: X = half-widths of the pitch (1 = touchline), d = depth.
 */
function stadiumScene() {
  const W = 1600, H = 1000, F = 2320, K = 720, Y0 = 380;
  const P = (X, d) => [Math.round((800 + X * F / d) * 10) / 10, Math.round((Y0 + K / d) * 10) / 10];
  const pt = (X, d) => P(X, d).join(' ');
  const poly = (pts) => `M${pts.map(([X, d]) => pt(X, d)).join('L')}Z`;
  const line = (pts) => `M${pts.map(([X, d]) => pt(X, d)).join('L')}`;
  const D0 = 4, D1 = 1.08;
  // mowing stripes across the pitch (bands of depth)
  let stripes = '';
  const cuts = [4, 3.62, 3.28, 2.98, 2.7, 2.46, 2.24, 2.04, 1.86, 1.69, 1.53, 1.38, 1.24, D1];
  for (let i = 0; i < cuts.length - 1; i++) stripes += `<path class="${i % 2 ? 'sb-g2' : 'sb-g1'}" d="${poly([[-1.06, cuts[i]], [1.06, cuts[i]], [1.06, cuts[i + 1]], [-1.06, cuts[i + 1]]])}"/>`;
  const circle = Array.from({ length: 49 }, (_, i) => { const a = (i / 48) * Math.PI * 2; return [Math.cos(a) * 0.27, 2.46 + Math.sin(a) * 0.27]; });
  const arc = Array.from({ length: 21 }, (_, i) => { const a = Math.PI * (0.2 + 0.6 * (i / 20)); return [Math.cos(a) * 0.27, 3.32 - Math.sin(a) * 0.27 * -1]; }).filter(([, d]) => d < 3.32);
  const lines = [line([[-1, D0], [1, D0]]), line([[-1, D0], [-1, D1]]), line([[1, D0], [1, D1]]), line([[-1, 2.46], [1, 2.46]]), line(circle),
    line([[-0.59, D0], [-0.59, 3.52], [0.59, 3.52], [0.59, D0]]), line([[-0.27, D0], [-0.27, 3.84], [0.27, 3.84], [0.27, D0]]), arc.length > 1 ? line(arc) : ''].filter(Boolean)
    .map((d) => `<path d="${d}"/>`).join('');
  const spot = (X, d, r) => { const [x, y] = P(X, d); return `<ellipse cx="${x}" cy="${y}" rx="${r}" ry="${r * 0.4}"/>`; };
  // goal: posts 0.107 apart, 2.44 m high (0.072 units), net back 0.06 deep
  const gh = 0.072 * F / D0, [gl, gy] = P(-0.107, D0), [gr] = P(0.107, D0), [nl, ny] = P(-0.107, D0 + 0.06), [nr] = P(0.107, D0 + 0.06), nh = 0.072 * F / (D0 + 0.06);
  let net = ''; for (let i = 1; i < 9; i++) { const x = gl + (gr - gl) * i / 9; net += `M${x} ${gy - gh}L${nl + (nr - nl) * i / 9} ${ny - nh * 0.9}`; }
  for (let i = 1; i < 4; i++) { const y = gy - gh * i / 4; net += `M${gl} ${y}L${gr} ${y}`; }
  // stands: far stand behind the goal, side stands as perspective walls past the touchlines
  const [fl, fy] = P(-1.5, D0 + 0.25), [fr] = P(1.5, D0 + 0.25);
  const side = (s) => { const a = P(s * 1.14, D0 + 0.2), b = P(s * 1.14, D1 - 0.4), up = (d) => 0.62 * F / d; return `M${a[0]} ${a[1]}L${b[0]} ${b[1]}L${b[0]} ${b[1] - up(D1 - 0.4)}L${a[0]} ${a[1] - up(D0 + 0.2)}Z`; };
  const roofSide = (s) => { const a = P(s * 1.14, D0 + 0.2), b = P(s * 1.14, D1 - 0.4), up = (d) => 0.62 * F / d; return `M${a[0]} ${a[1] - up(D0 + 0.2)}L${b[0]} ${b[1] - up(D1 - 0.4)}L${b[0] + s * 400} ${b[1] - up(D1 - 0.4) - 120}L${a[0] + s * 40} ${a[1] - up(D0 + 0.2) - 30}Z`; };
  const surround = `M0 ${fy}H${W}V${H}H0Z`;
  const lamps = (cx, cy) => Array.from({ length: 15 }, (_, i) => `<circle cx="${cx - 44 + (i % 5) * 22}" cy="${cy - 18 + Math.floor(i / 5) * 18}" r="7"/>`).join('');
  const tower = (x, top) => `<path class="sb-mast" d="M${x - 5} ${fy - 40}L${x - 2} ${top + 40}H${x + 2}L${x + 5} ${fy - 40}Z"/><rect class="sb-mast" x="${x - 62}" y="${top - 6}" width="124" height="70" rx="6"/><g class="sb-lamp">${lamps(x, top + 28)}</g>`;
  const t = document.createElement('template');
  t.innerHTML = `<svg class="sb-scene__svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
<defs>
<linearGradient id="sbSkyN" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#050A1C"/><stop offset=".55" stop-color="#0E1636"/><stop offset="1" stop-color="#3A1530"/></linearGradient>
<linearGradient id="sbSkyD" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#6FA6D6"/><stop offset=".6" stop-color="#B4D2EA"/><stop offset="1" stop-color="#E9EFF0"/></linearGradient>
<radialGradient id="sbGlow" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#FFF6DE" stop-opacity=".9"/><stop offset=".25" stop-color="#FFE9B8" stop-opacity=".35"/><stop offset="1" stop-color="#FFE9B8" stop-opacity="0"/></radialGradient>
<radialGradient id="sbSun" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#FFFBEA"/><stop offset=".2" stop-color="#FFF3CC" stop-opacity=".8"/><stop offset="1" stop-color="#FFF3CC" stop-opacity="0"/></radialGradient>
<linearGradient id="sbCone" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFF4DA" stop-opacity=".22"/><stop offset="1" stop-color="#FFF4DA" stop-opacity="0"/></linearGradient>
<linearGradient id="sbHaze" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#000" stop-opacity="0"/><stop offset=".5" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".55"/></linearGradient>
<linearGradient id="sbShade" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0B2A18" stop-opacity=".38"/><stop offset="1" stop-color="#0B2A18" stop-opacity="0"/></linearGradient>
<pattern id="sbCrowd" width="14" height="11" patternUnits="userSpaceOnUse"><rect class="sb-cw0" width="14" height="11"/><circle class="sb-cw1" cx="3" cy="4" r="2.4"/><circle class="sb-cw2" cx="10" cy="8" r="2.4"/><circle class="sb-cw3" cx="10.5" cy="2.5" r="1.6"/></pattern>
<pattern id="sbCrowd2" width="38" height="23" patternUnits="userSpaceOnUse"><circle class="sb-cw4" cx="7" cy="6" r="2.2"/><circle class="sb-cw5" cx="26" cy="17" r="2.2"/><circle class="sb-cw6" cx="31" cy="4" r="1.5"/></pattern>
</defs>
<rect class="sb-n" width="${W}" height="${H}" fill="url(#sbSkyN)"/><rect class="sb-d" width="${W}" height="${H}" fill="url(#sbSkyD)"/>
<circle class="sb-d" cx="1320" cy="120" r="260" fill="url(#sbSun)"/>
<g class="sb-d sb-cloud"><ellipse cx="260" cy="150" rx="150" ry="22"/><ellipse cx="340" cy="136" rx="90" ry="20"/><ellipse cx="900" cy="96" rx="120" ry="16"/></g>
<path class="sb-roof" d="M${fl - 60} ${fy - 236}L${fr + 60} ${fy - 236}L${fr + 40} ${fy - 214}L${fl - 40} ${fy - 214}Z"/>
<rect x="${fl - 40}" y="${fy - 214}" width="${fr - fl + 80}" height="214" fill="url(#sbCrowd)"/><rect x="${fl - 40}" y="${fy - 214}" width="${fr - fl + 80}" height="214" fill="url(#sbCrowd2)"/>
<rect class="sb-tier" x="${fl - 40}" y="${fy - 118}" width="${fr - fl + 80}" height="7"/>
<path class="sb-roofside" d="${roofSide(-1)}"/><path class="sb-roofside" d="${roofSide(1)}"/>
<path d="${side(-1)}" fill="url(#sbCrowd)"/><path d="${side(-1)}" fill="url(#sbCrowd2)"/><path class="sb-sidesh" d="${side(-1)}"/>
<path d="${side(1)}" fill="url(#sbCrowd)"/><path d="${side(1)}" fill="url(#sbCrowd2)"/><path class="sb-sidesh" d="${side(1)}"/>
<path class="sb-track" d="${surround}"/>
<rect class="sb-board" x="${fl - 40}" y="${fy - 14}" width="${fr - fl + 80}" height="12"/>
<g>${stripes}</g>
<path class="sb-d" d="${poly([[-1.06, 4], [1.06, 4], [1.06, 3.2], [-1.06, 3.2]])}" fill="url(#sbShade)"/>
<g class="sb-chalk">${lines}</g><g class="sb-spot">${spot(0, 2.46, 5)}${spot(0, 3.4, 3)}</g>
<g class="sb-goal"><path d="${net}" class="sb-net"/><path d="M${gl} ${gy}V${gy - gh}H${gr}V${gy}" class="sb-post"/></g>
${tower(110, 40)}${tower(1490, 40)}
<g class="sb-n sb-cones"><path d="M70 90L-300 1000H700Z" fill="url(#sbCone)"/><path d="M1530 90L1900 1000H900Z" fill="url(#sbCone)"/></g>
<g class="sb-n sb-glows"><circle cx="110" cy="68" r="190" fill="url(#sbGlow)"/><circle cx="1490" cy="68" r="190" fill="url(#sbGlow)"/></g>
<rect class="sb-n" width="${W}" height="${H}" fill="url(#sbHaze)"/></svg>`;
  return t.content.firstElementChild;
}

// ------------------------------------------------------------------ saves
const playable = () => sel.careers() || [];
/** Save store state (game port); the mock port has none and counts as known good. */
const status = () => sel.storageStatus?.() || { state: 'ok', recoverable: [] };
/** Subtitle of the Kayıtlar tile: never "Kayıt yok" while the store is still opening or could not be read. */
function savesSub(n, st) {
  if (n) return `${n} kayıtlı kariyer`;
  if (st.state === 'checking') return 'Kayıtlar okunuyor…';
  if (st.state === 'degraded') return 'Kayıtlar okunamadı, dokun ve tekrar dene';
  if (st.recoverable?.length) return `${st.recoverable.length} kurtarılabilir kayıt bulundu`;
  if (st.scanning) return 'Yedekler taranıyor…';
  return 'Kayıt yok, dosyadan yükleyebilirsin';
}
const SRC = { backup: 'otomatik yedekten', mirror: 'ek yedekten', fallback: 'geçici depodan' };
const clubOf = (sv) => sv.club || 'Kulüpsüz';
const titleOf = (sv) => sv.label || clubOf(sv);
const modeOf = (sv) => (sv.mode === 'real' ? 'Gerçek takımlar' : 'Sanal dünya');
const crestOf = (sv, size) => (sv.club ? crest({ id: sv.clubId ?? 0, name: sv.club, abbr: sv.abbr || sv.club.slice(0, 3), short: sv.short, founded: sv.founded, design: sv.design || undefined, colors: sv.colors || ['#566664', '#E9F0EE'] }, size)
  : h('span', { class: 'sb-nocrest', style: { width: `${size}px`, height: `${size}px` } }, icon('briefcase', { size: Math.round(size * 0.46) })));
/** "3. sıra · 18 takım" from the save's league record (older saves have none). */
function standing(sv) {
  const L = sv.league; if (!L) return null;
  if (L.pos) return `${L.pos}. sırada, ${L.pts} puan`;
  return 'Sezon başlamadı';
}
/** How long ago a save was written. */
function ago(ms) {
  if (!ms) return null;
  const m = Math.max(0, Math.round((Date.now() - ms) / 60000));
  if (m < 1) return 'Az önce kaydedildi';
  if (m < 60) return `${m} dakika önce kaydedildi`;
  const hr = Math.round(m / 60); if (hr < 24) return `${hr} saat önce kaydedildi`;
  return `${Math.round(hr / 24)} gün önce kaydedildi`;
}
const sizeOf = (b) => (b ? (b > 1e6 ? `${(b / 1e6).toFixed(1).replace('.', ',')} MB` : `${Math.max(1, Math.round(b / 1e3))} KB`) : null);
async function openSave(sv) { closeAllSheets(); if (await busy('Kariyer yükleniyor', () => act.load(sv.id))) go('#/merkez'); }

/** One row of the Kayıtlar list: open, rename in place, back up to a file, delete. */
function saveRow(sv, redraw) {
  let editing = false;
  const row = h('li', { class: 'sb-slot' });
  const draw = () => {
    const name = editing ? h('input', { class: 'k-in sb-slot__in', value: sv.label || '', maxlength: 40, placeholder: clubOf(sv), 'aria-label': 'Kayıt adı',
      onkeydown: (e) => { if (e.key === 'Enter') save(e.target.value); if (e.key === 'Escape') { e.stopPropagation(); editing = false; draw(); } } }) : null;
    const save = async (v) => { await act.renameCareer?.(sv.id, v); sv.label = String(v || '').trim() || undefined; editing = false; toast(v ? 'Kayıt adı değişti' : 'Kayıt adı kulüp adına döndü'); redraw(); };
    mount(row,
      h('button', { type: 'button', class: 'sb-slot__open', onclick: () => openSave(sv), disabled: editing, 'aria-label': `${titleOf(sv)} kariyerini yükle` },
        crestOf(sv, 44),
        h('span', { class: 'sb-slot__t' },
          h('b', { class: 'ell' }, titleOf(sv)),
          h('small', { class: 'ell' }, [sv.label && sv.club, sv.manager, sv.league?.name].filter(Boolean).join(' · ')),
          h('small', { class: 'sb-slot__m' }, [sv.date && fmt.long(sv.date), standing(sv), modeOf(sv)].filter(Boolean).join(' · ')))),
      editing ? h('div', { class: 'sb-slot__edit' }, name, btn('Kaydet', { kind: 'pri', size: 's', onClick: () => save(name.value) }), btn('Vazgeç', { kind: 'ghost', size: 's', onClick: () => { editing = false; draw(); } }))
        : h('div', { class: 'sb-slot__a' },
          h('span', { class: 'sb-slot__ago' }, [ago(sv.savedAt), sizeOf(sv.bytes)].filter(Boolean).join(' · ')),
          act.renameCareer && h('button', { type: 'button', class: 'k-ibtn', 'aria-label': 'Yeniden adlandır', 'data-tip': 'Yeniden adlandır', onclick: () => { editing = true; draw(); row.querySelector('input')?.focus(); } }, icon('edit')),
          act.exportCareer && h('button', { type: 'button', class: 'k-ibtn', 'aria-label': 'Dosyaya yedekle', 'data-tip': 'Dosyaya yedekle', onclick: () => backup(sv) }, icon('save')),
          h('button', { type: 'button', class: 'k-ibtn sb-slot__del', 'aria-label': `${titleOf(sv)} kariyerini sil`, 'data-tip': 'Kariyeri sil', onclick: async () => {
            if (await confirmBox({ title: 'Kariyer silinsin mi?', text: `${titleOf(sv)}, ${sv.manager || ''}. Yedekleriyle birlikte silinir; bu işlem geri alınamaz.`, ok: 'Sil', danger: true })) { await act.del(sv.id); toast('Kariyer silindi'); redraw(); }
          } }, icon('trash'))));
  };
  draw();
  return row;
}
async function backup(sv) {
  const r = await act.exportCareer(sv.id); if (!r) { toast('Yedek alınamadı', { tone: 'warn' }); return; }
  const a = h('a', { href: URL.createObjectURL(new Blob([r.bytes], { type: 'application/octet-stream' })), download: r.name });
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  toast('Yedek dosyası indirildi');
}
async function importFile() {
  const inp = h('input', { type: 'file', accept: '.mj2,.json,application/json,application/gzip', hidden: true });
  document.body.append(inp);
  inp.onchange = async () => {
    const f = inp.files?.[0]; inp.remove(); if (!f) return;
    try { await busy('Yedek açılıyor', async () => act.importCareer(await f.arrayBuffer())); toast('Kariyer kayıtlara eklendi'); loadSheet(); refresh(); }
    catch (e) { console.warn(e); toast('Bu dosya bir kariyer yedeği değil', { tone: 'warn' }); }
  };
  inp.click();
}
/** Storage state under the list: lasting storage or not, last backups, one-tap file backup. */
function storagePanel(saves, st, redraw) {
  const persisted = st.persisted;
  const when = (ms) => (ms ? ago(ms).replace(' kaydedildi', '') : 'hiç');
  const newest = saves[0];
  return h('div', { class: ['sb-store', persisted === false && 'is-warn'], 'data-test': 'store-status' },
    h('div', { class: 'sb-store__t' },
      icon(persisted ? 'check' : 'bilgi', { size: 16 }),
      h('b', null, persisted ? 'Kalıcı depolama açık' : persisted === false ? 'Kalıcı depolama kapalı' : 'Kalıcı depolama bilinmiyor'),
      h('small', null, `Dosya yedeği: ${when(st.fileAt)} · Ek yedek: ${when(st.mirrorAt)}`)),
    persisted === false ? h('p', null, 'Tarayıcı yer açarken site verisini silebilir. Oyunu uygulama olarak yükle ya da kariyerini dosyaya yedekle.') : null,
    newest && act.exportCareer ? btn('Dosyaya yedekle', { kind: persisted === false ? 'pri' : 'ghost', size: 's', icon: 'save', onClick: async () => { await backup(newest); redraw(); } }) : null);
}
/** Saves found outside the list (backups without their slot, the extra backup, the temporary store). */
function recoveredList(rec, redraw) {
  return h('section', { class: 'sb-rec', 'data-test': 'recovered' },
    h('h3', null, 'Kurtarılan kayıtlar'),
    h('p', null, 'Bu kariyerler listede yoktu ama cihazda kopyaları duruyor. Geri yüklenen kayıt listeye eklenir; başka bir kayda dokunulmaz.'),
    h('ul', { class: 'sb-slots' }, rec.map((sv) => h('li', { class: 'sb-slot' },
      h('div', { class: 'sb-slot__open' }, crestOf(sv, 44),
        h('span', { class: 'sb-slot__t' }, h('b', { class: 'ell' }, titleOf(sv)),
          h('small', { class: 'ell' }, [sv.manager, sv.league?.name].filter(Boolean).join(' · ')),
          h('small', { class: 'sb-slot__m' }, [sv.date && fmt.long(sv.date), standing(sv), SRC[sv.src] || null].filter(Boolean).join(' · ')))),
      h('div', { class: 'sb-slot__a' }, h('span', { class: 'sb-slot__ago' }, ago(sv.savedAt) || ''),
        btn('Geri yükle', { kind: 'pri', size: 's', onClick: async () => {
          const ok = await busy('Kayıt geri yükleniyor', () => act.restoreRecovered(sv.key));
          toast(ok ? 'Kariyer geri yüklendi' : 'Kayıt geri yüklenemedi', { tone: ok ? 'ok' : 'warn' }); redraw();
        } }))))));
}
/** The store did not open: the list is unknown, not empty. */
function degradedBox(st, redraw) {
  return h('div', { class: 'sb-deg', role: 'alert', 'data-test': 'store-degraded' },
    icon('uyari', { size: 22 }),
    h('div', null, h('b', null, 'Kayıtlar şu an okunamıyor'),
      h('p', null, 'Tarayıcının kayıt veritabanı açılmadı. Bu, kayıtların silindiği anlamına gelmez. Diğer Menajer sekmelerini kapatıp tekrar dene; olmazsa tarayıcıyı yeniden başlat.'),
      st.error ? h('small', null, st.error) : null),
    btn('Tekrar dene', { kind: 'pri', size: 's', icon: 'undo', onClick: async () => {
      const r = await busy('Kayıtlar okunuyor', () => act.retryStore());
      toast(r === 'ok' ? 'Kayıtlar okundu' : 'Kayıt veritabanı hâlâ açılmıyor', { tone: r === 'ok' ? 'ok' : 'warn' }); redraw();
    } }));
}
/** Kayıtlar: every save with its details, newest first. */
function loadSheet() {
  closeAllSheets();
  const body = h('div', { class: 'sb-slots-w' });
  const draw = () => {
    const saves = playable(); const st = status(); const rec = st.recoverable || [];
    const empty = st.state === 'checking' || st.scanning ? h('div', { class: 'sb-slots__e' }, icon('kaydet', { size: 28 }), h('b', null, st.scanning ? 'Yedekler taranıyor…' : 'Kayıtlar okunuyor…'))
      : st.state === 'degraded' ? null
      : rec.length ? null
      : h('div', { class: 'sb-slots__e' }, icon('kaydet', { size: 28 }), h('b', null, 'Henüz kayıtlı kariyer yok'), h('p', null, 'İlk kariyerin birkaç dakikada hazır.'), btn('Yeni kariyer', { kind: 'pri', href: '#/yeni', onClick: () => closeAllSheets() }));
    mount(body,
      st.state === 'degraded' ? degradedBox(st, () => { draw(); refresh(); }) : null,
      saves.length ? h('ul', { class: 'sb-slots' }, saves.map((sv) => saveRow(sv, () => { draw(); refresh(); }))) : empty,
      rec.length ? recoveredList(rec, () => { draw(); refresh(); }) : null,
      sel.storageStatus ? storagePanel(saves, st, draw) : null,
      h('div', { class: 'sb-slots__f' }, h('small', null, `${saves.length} kayıt · her kayıt son üç kaydını yedek olarak tutar`),
        act.importCareer && btn('Dosyadan yükle', { kind: 'ghost', size: 's', icon: 'kaydet', onClick: importFile })));
  };
  draw();
  // the list may still be loading (or the recovery scan finishing): redraw when it arrives, stop once the sheet is gone
  const off = on((topic) => { if (topic !== 'careers') return; if (!body.isConnected) { off(); return; } draw(); });
  sheet({ title: 'Kayıtlar', size: 'l', cls: 'sb-sheet' }, body);
}

// ------------------------------------------------------------------ screen
function continueCard(last) {
  const look = last.look || null;
  const L = last.league;
  return h('section', { class: 'sb-cont', style: { '--sb-club': last.colors?.[0] || '#9B2347' }, 'aria-label': 'Kaldığın yerden devam et' },
    h('div', { class: 'sb-cont__crest' }, crestOf(last, 76)),
    h('div', { class: 'sb-cont__t' },
      h('small', { class: 'sb-eyebrow' }, 'Kaldığın yerden devam et'),
      h('h2', { class: 'ell' }, titleOf(last)),
      h('p', { class: 'sb-cont__who' }, look && face(1, last.colors ? { colors: last.colors } : null, 26, look), h('span', { class: 'ell' }, [last.manager, last.club ? null : 'iş arıyor'].filter(Boolean).join(', '))),
      h('dl', { class: 'sb-cont__facts' },
        h('div', null, h('dt', null, 'Tarih'), h('dd', null, last.date ? fmt.long(last.date) : '–')),
        L ? h('div', null, h('dt', null, L.name || 'Lig'), h('dd', null, L.pos ? h('span', null, h('b', { class: 'num' }, `${L.pos}.`), ` / ${L.n || '–'}`) : 'Sezon başlamadı')) : null,
        L && L.pos ? h('div', null, h('dt', null, 'Puan'), h('dd', { class: 'num' }, String(L.pts))) : null,
        h('div', null, h('dt', null, 'Dünya'), h('dd', null, modeOf(last))))),
    h('button', { type: 'button', class: 'k-btn k-btn--pri sb-cont__go', 'data-test': 'continue', onclick: () => openSave(last) }, h('span', null, 'Devam et'), icon('devam', { size: 22 })),
    h('small', { class: 'sb-cont__ago' }, ago(last.savedAt)));
}
function firstCard() {
  return h('section', { class: 'sb-cont sb-cont--first' },
    h('div', { class: 'sb-cont__t' }, h('small', { class: 'sb-eyebrow' }, 'İlk sezonun'), h('h2', null, 'Teknik direktör koltuğu boş'),
      h('p', { class: 'sb-cont__lede' }, 'Kendini oluştur, kulübünü seç, 1 Temmuz’da hazırlık başlasın. Gerçek ülkeler, her kariyerde yeniden kurulan kulüpler ve oyuncular.')),
    h('a', { class: 'k-btn k-btn--pri sb-cont__go', href: '#/yeni', 'data-test': 'new-career-hero' }, h('span', null, 'Yeni kariyer'), icon('ileri', { size: 22 })));
}
/** No save listed but the store is not known good (opening, failed) or copies were found: no "seat is empty" hero. */
function storeCard(st) {
  const deg = st.state === 'degraded', chk = st.state === 'checking' || (!deg && st.scanning && !st.recoverable?.length);
  return h('section', { class: 'sb-cont sb-cont--first', 'data-test': 'store-card' },
    h('div', { class: 'sb-cont__t' }, h('small', { class: 'sb-eyebrow' }, 'Kayıtlar'),
      h('h2', null, chk ? 'Kayıtlar okunuyor…' : deg ? 'Kayıtlar şu an okunamıyor' : 'Kayıtların bulundu'),
      h('p', { class: 'sb-cont__lede' }, chk ? 'Bir saniye.' : deg ? 'Kayıt veritabanı açılmadı; kayıtların silinmiş değil. Tekrar dene.' : `${st.recoverable.length} kariyer listede yoktu ama cihazda kopyası duruyor. Kayıtlar’dan geri yükle.`)),
    chk ? null : h('button', { type: 'button', class: 'k-btn k-btn--pri sb-cont__go', 'data-test': 'store-open', onclick: async () => { if (!deg) { loadSheet(); return; } const r = await busy('Kayıtlar okunuyor', () => act.retryStore()); if (r !== 'ok') toast('Kayıt veritabanı hâlâ açılmıyor. Diğer Menajer sekmelerini kapat ya da tarayıcıyı yeniden başlat.', { tone: 'warn', ms: 8000 }); refresh(); } },
      h('span', null, deg ? 'Tekrar dene' : 'Kayıtlar'), icon('ileri', { size: 22 })));
}
function startScreen() {
  const saves = playable(); const st = status();
  const last = saves[0];
  const light = document.documentElement.dataset.theme === 'light';
  const theme = sel.settings().theme;
  const tile = (ic, t, sub, o) => h(o.href ? 'a' : 'button', { class: ['sb-tile', o.cls], href: o.href || null, type: o.href ? null : 'button', onclick: o.onClick || null, 'data-test': o.test || null },
    h('span', { class: 'sb-tile__i' }, icon(ic, { size: 22 })), h('span', { class: 'sb-tile__t' }, h('b', null, t), h('small', null, sub)), icon('ileri', { size: 18, cls: 'sb-tile__ar' }));
  return h('div', { class: 'sb', style: last?.colors ? { '--sb-club': last.colors[0] } : null },
    h('div', { class: 'sb-scene' }, stadiumScene(), h('div', { class: 'sb-scene__fade' })),
    h('div', { class: 'sb-wrap' },
      h('header', { class: 'sb-brand' },
        h('img', { class: 'sb-brand__mark', src: 'assets/brand/mark.svg', alt: '', width: 52, height: 52 }),
        h('div', null, h('small', { class: 'sb-eyebrow' }, 'Futbol menajerlik oyunu'), h('h1', { class: 'sb-title' }, 'Menajer', h('em', null, '26')))),
      h('p', { class: 'sb-lede' }, 'Kulübünü seç, kadronu kur, sezonu sahada kazan.'),
      last ? continueCard(last) : st.state !== 'ok' || st.scanning || st.recoverable?.length ? storeCard(st) : firstCard(),
      h('nav', { class: 'sb-menu', 'aria-label': 'Ana menü' },
        tile('arti', 'Yeni kariyer', last ? 'Menajerini oluştur, kulübünü seç' : 'Gerçek takımlar ya da sanal dünya', { href: '#/yeni', test: 'new-career', onClick: () => resetWizard() }),
        tile('kaydet', 'Kayıtlar', savesSub(saves.length, st), { onClick: loadSheet, test: 'saves', cls: st.state === 'degraded' || (!saves.length && st.recoverable?.length) ? 'is-warn' : null }),
        tile('ayarlar', 'Ayarlar', 'Görünüm, ses, kısayollar', { href: '#/ayarlar' })),
      h('footer', { class: 'sb-foot' },
        h('button', { type: 'button', class: 'sb-foot__b', 'aria-pressed': String(light), onclick: () => act.setSettings({ theme: theme === 'light' ? 'dark' : 'light' }) },
          icon('tema', { size: 16 }), h('span', null, light ? 'Gece stadı' : 'Gündüz stadı')),
        h('button', { type: 'button', class: 'sb-foot__b', translate: 'no', onclick: () => setLang(LANG === 'en' ? 'tr' : 'en') }, icon('globe', { size: 16 }), h('span', null, LANG === 'en' ? 'Türkçe' : 'English')),
        h('a', { class: 'sb-foot__b', href: '#/lisanslar' }, icon('bilgi', { size: 16 }), h('span', null, 'Yapımcılar')),
        h('span', { class: 'sb-foot__v' }, `Çevrimdışı oynanabilir · Sürüm ${VERSION}`))),
    h('aside', { class: 'sb-plate', 'aria-hidden': 'true' },
      h('span', { class: 'sb-plate__k' }, '2026/27'), h('span', { class: 'sb-plate__v' }, h('b', null, 'Yeni sezon'), h('small', null, 'Hazırlık 1 Temmuz’da başlıyor'))));
}

register({ id: 'start', path: 'baslangic', section: '', title: 'Başlangıç', render: startScreen, needsWorld: false, noShell: true });
register({ id: 'wizard', path: 'yeni', section: '', title: 'Yeni kariyer', render: wizard, needsWorld: false, noShell: true });
