// Ayrıntılı oyuncu arama: sınırsız özellik filtresi, yaş/mevki/uyruk/lig/kulüp/sözleşme/değer/maaş/durum/potansiyel/boy/ayak,
// sıralanabilir sonuç tablosu, kayıtlı aramalar. Gözlem bilgisi (sis) korunur: tanımadığımız oyuncunun özellikleri aralık olarak görünür.
(function () {
const { esc, crest, face, posB, money, ic } = UI;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const AL = []; for (const g of ['tech', 'ment', 'phys', 'gk']) for (const [k, n] of DB.ATTR[g]) AL.push([k, n, g]);
const AN = Object.fromEntries(AL.map(([k, n]) => [k, n]));
const GN = { tech: 'Teknik', ment: 'Zihinsel', phys: 'Fiziksel', gk: 'Kalecilik' };
const POSK = ['GK', 'CB', 'LB', 'RB', 'DM', 'CM', 'AM', 'LM', 'RM', 'LW', 'RW', 'ST'];
const DEF = () => ({ q: '', pos: [], ageMin: '', ageMax: '', attrs: [], potMin: '', valMin: '', valMax: '', wageMax: '', con: '', st: '', lg: '', club: '', nat: '', hMin: '', foot: '', reach: false, fuzzy: true, sort: 'ovr', dir: -1 });
const BUILTIN = [
  ['Bitirici forvet', { pos: ['ST'], attrs: [{ k: 'fin', min: 15 }, { k: 'cmp', min: 13 }] }],
  ['Hızlı kanat', { pos: ['LW', 'RW', 'LM', 'RM'], attrs: [{ k: 'pac', min: 15 }, { k: 'dri', min: 14 }] }],
  ['Genç yetenek', { ageMax: 21, potMin: 70 }],
  ['Hava hakimi stoper', { pos: ['CB'], attrs: [{ k: 'hea', min: 15 }, { k: 'jmp', min: 14 }] }],
  ['Bonservissiz', { con: 'exp' }],
];
let natList = null, cache = null;
const st = () => UI.st.ps = UI.st.ps || DEF();
const kn = p => Game.knowOf(p);
// gözlem bilgisine göre özellik: [alt, üst]; çok az tanınan oyuncunun özelliği bilinmez
const aR = (p, k) => { const K = kn(p); if (K < 25) return null; return Game.attrRange(p, k); };
const ovrR = p => UI.ovrRng(p);
const potKnown = p => { const r = Game.reportOf && Game.reportOf(p.id); if (r) return { v: Math.round(45 + r.pot * 10), src: 'rapor' }; return kn(p) >= 70 ? { v: UI.ptl(p), src: 'bilgi' } : null; };

function run(f) {
  const S = Game.S, yr = Game.seasonYear(), q = (f.q || '').toLocaleLowerCase('tr'); const out = [];
  const b = Math.max(0, Game.myClub().budget);
  for (const p of Object.values(Game.W.players)) {
    if (p.youthOf || p.retired || p.club === S.club) continue;
    if (q && !p.name.toLocaleLowerCase('tr').includes(q)) continue;
    if (f.pos.length && !f.pos.some(x => x === p.pos || (x !== 'GK' && (p.fit[x] || 0) >= 0.85))) continue;
    const age = Game.age(p); if (f.ageMin && age < +f.ageMin) continue; if (f.ageMax && age > +f.ageMax) continue;
    if (f.nat && p.nat !== f.nat) continue;
    if (f.lg && (!p.club || Game.C(p.club).lg !== f.lg)) continue;
    if (f.club && p.club !== +f.club) continue;
    if (f.st === 'free' && p.club) continue; if (f.st === 'listed' && !(p.listed || p.loanListed || p.wantAway)) continue; if (f.st === 'loan' && !(p.loan || p.loanListed)) continue;
    if (f.con === 'exp' && (!p.club || (p.contract || 0) > yr)) continue; if (f.con === 'y1' && (!p.club || (p.contract || 0) > yr + 1)) continue;
    if (f.hMin && (p.height || 0) < +f.hMin) continue; if (f.foot && p.foot !== f.foot) continue;
    const v = Game.marketValue(p); if (f.valMin && v < +f.valMin * 1e6) continue; if (f.valMax && v > +f.valMax * 1e6) continue;
    if (f.wageMax && p.wage > +f.wageMax * 1e3) continue;
    let fuzzy = false, ok = true;
    for (const a of f.attrs) { const r = aR(p, a.k); if (!r) { ok = false; break; }
      const [lo, hi] = r; if (a.min && hi < a.min) { ok = false; break; } if (a.max && lo > a.max) { ok = false; break; }
      if ((a.min && lo < a.min) || (a.max && hi > a.max)) fuzzy = true; }
    if (!ok || (fuzzy && !f.fuzzy)) continue;
    let pot = null; if (f.potMin) { pot = potKnown(p); if (!pot || pot.v < +f.potMin) continue; }
    if (f.reach && p.club && (v > b * 2 + 3e5 || Game.askingPrice(p) > b * 1.4 + 1e5 || Game.interest(p, S.club) < 0.25)) continue;
    out.push({ p, fuzzy, v, age });
  }
  const s = f.sort, d = f.dir || -1; const mid = (p, k) => { const r = aR(p, k); return r ? (r[0] + r[1]) / 2 : -1; };
  const key = s === 'ovr' ? r => { const [lo, hi] = ovrR(r.p); return (lo + hi) / 2; } : s === 'age' ? r => r.age : s === 'val' ? r => r.v : s === 'wage' ? r => r.p.wage : s === 'con' ? r => r.p.contract || 0 : s === 'pot' ? r => { const x = potKnown(r.p); return x ? x.v : -1; } : s === 'name' ? null : r => mid(r.p, s);
  if (key) out.sort((x, y) => (key(x) - key(y)) * d); else out.sort((x, y) => x.p.name.localeCompare(y.p.name, 'tr') * d);
  return out;
}

const inp = (id, v, ph, w) => `<input class="inp sm" data-ps="${id}" type="number" inputmode="numeric" placeholder="${ph}" value="${v === '' || v == null ? '' : v}"${w ? ` style="width:${w}"` : ''}>`;
const segH = (k, cur, list) => `<div class="seg ps-seg">${list.map(([v, n]) => `<button class="${(cur || '') === v ? 'on' : ''}" data-act="psSet" data-k="${k}" data-v="${v}">${n}</button>`).join('')}</div>`;
const nf = f => { let n = 0; for (const k of ['q', 'ageMin', 'ageMax', 'potMin', 'valMin', 'valMax', 'wageMax', 'con', 'st', 'lg', 'club', 'nat', 'hMin', 'foot']) if (f[k]) n++; return n + f.pos.length + f.attrs.length + (f.reach ? 1 : 0); };

UI.searchView = function () {
  const S = Game.S, f = st(); S.psPresets = S.psPresets || [];
  if (!natList) natList = [...new Set(Object.values(Game.W.players).map(p => p.nat).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'tr'));
  const sig = JSON.stringify(f) + S.date; if (!cache || cache.sig !== sig) cache = { sig, res: run(f) };
  const res = cache.res, shown = res.slice(0, 200), N = nf(f);
  const used = new Set(f.attrs.map(a => a.k));
  const lgs = Object.values(Game.W.leagues).sort((a, b) => a.name.localeCompare(b.name, 'tr'));
  const clubs = f.lg ? Game.W.leagues[f.lg].clubs.map(id => Game.C(id)).sort((a, b) => a.name.localeCompare(b.name, 'tr')) : [];
  // ---- filtre paneli
  let fp = `<div class="ps-f">
    <div class="ps-g"><input class="inp" data-ps="q" placeholder="Oyuncu adı" value="${esc(f.q)}"></div>
    <div class="ps-g"><span class="lab">Mevki</span><div class="ps-pos">${POSK.map(k => `<button class="${f.pos.includes(k) ? 'on' : ''}" data-act="psPos" data-v="${k}" title="${UI.POS_LONG[k]}">${UI.POS_TR[k]}</button>`).join('')}</div></div>
    <div class="ps-g"><span class="lab">Özellikler</span>
      ${f.attrs.map((a, i) => `<div class="ps-at"><span class="ell">${esc(AN[a.k])}</span><span class="mu xs">en az</span>${inp('amin' + i, a.min || '', '–', '54px')}<span class="mu xs">en çok</span>${inp('amax' + i, a.max || '', '–', '54px')}<button class="ibtn sm" data-act="psDelA" data-i="${i}" aria-label="Kaldır">×</button></div>`).join('')}
      <select class="inp sm" data-chg="psAddA"><option value="">+ Özellik ekle…</option>${Object.keys(GN).map(g => `<optgroup label="${GN[g]}">${AL.filter(a => a[2] === g && !used.has(a[0])).map(([k, n]) => `<option value="${k}">${n}</option>`).join('')}</optgroup>`).join('')}</select>
      ${f.attrs.length ? `<label class="ps-chk"><input type="checkbox" data-act="psFuzzy" ${f.fuzzy ? 'checked' : ''}> Tahmini aralığı tutanları da göster <span class="mu xs">(~ işaretli)</span></label>` : `<p class="mu xs" style="margin:4px 0 0">Örnek: Bitiricilik en az 15 ve Top sürme en az 15. İstediğin kadar özellik ekleyebilirsin.</p>`}</div>
    <div class="ps-g two"><div><span class="lab">Yaş</span><div class="ps-r">${inp('ageMin', f.ageMin, 'en az')}<i>–</i>${inp('ageMax', f.ageMax, 'en çok')}</div></div>
      <div><span class="lab">Potansiyel</span><div class="ps-r">${inp('potMin', f.potMin, 'en az (ör. 75)')}</div></div></div>
    <p class="mu xs ps-note">Potansiyel yalnızca gözlem raporu olan ya da iyi tanıdığımız oyuncularda bilinir; diğerleri bu filtrede elenir.</p>
    <div class="ps-g two"><div><span class="lab">Değer (milyon €)</span><div class="ps-r">${inp('valMin', f.valMin, 'en az')}<i>–</i>${inp('valMax', f.valMax, 'en çok')}</div></div>
      <div><span class="lab">Maaş (bin €/hf)</span><div class="ps-r">${inp('wageMax', f.wageMax, 'en çok')}</div></div></div>
    <div class="ps-g"><span class="lab">Sözleşme</span>${segH('con', f.con, [['', 'Hepsi'], ['exp', 'Bu sezon bitiyor'], ['y1', '1 yıl içinde']])}</div>
    <div class="ps-g"><span class="lab">Durum</span>${segH('st', f.st, [['', 'Hepsi'], ['listed', 'Satışta'], ['loan', 'Kiralık'], ['free', 'Serbest']])}</div>
    <div class="ps-g"><span class="lab">Lig ve kulüp</span><select class="inp sm" data-chg="psSel" data-k="lg"><option value="">Tüm ligler</option>${lgs.map(l => `<option value="${l.id}" ${f.lg === l.id ? 'selected' : ''}>${esc(l.name)}</option>`).join('')}</select>
      ${f.lg ? `<select class="inp sm" data-chg="psSel" data-k="club" style="margin-top:6px"><option value="">Tüm kulüpler</option>${clubs.map(c => `<option value="${c.id}" ${+f.club === c.id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select>` : ''}</div>
    <div class="ps-g"><span class="lab">Uyruk</span><select class="inp sm" data-chg="psSel" data-k="nat"><option value="">Tüm ülkeler</option>${natList.map(n => `<option ${f.nat === n ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select></div>
    <div class="ps-g two"><div><span class="lab">Boy (cm)</span><div class="ps-r">${inp('hMin', f.hMin, 'en az')}</div></div><div><span class="lab">Ayak</span>${segH('foot', f.foot, [['', 'Hepsi'], ['L', 'Sol'], ['R', 'Sağ'], ['B', 'İki']])}</div></div>
    <label class="ps-chk"><input type="checkbox" data-act="psReach" ${f.reach ? 'checked' : ''}> Yalnızca ulaşılabilirler <span class="mu xs">(bütçe ve gelme isteği)</span></label>
    <div class="ps-g ps-pre"><span class="lab">Kayıtlı aramalar</span>
      <div class="chips">${BUILTIN.map(([n], i) => `<button data-act="psLoadB" data-i="${i}">${esc(n)}</button>`).join('')}${S.psPresets.map((x, i) => `<span class="ps-my"><button data-act="psLoad" data-i="${i}">${esc(x.n)}</button><button class="x" data-act="psDel" data-i="${i}" aria-label="Sil">×</button></span>`).join('')}</div>
      <div class="ps-r" style="margin-top:8px"><input class="inp sm" id="psName" placeholder="Bu aramaya ad ver"><button class="btn sm" data-act="psSave">Kaydet</button></div></div>
    ${N ? `<button class="btn sm ghost wide" data-act="psClr">Filtreleri temizle (${N})</button>` : ''}
  </div>`;
  // ---- sonuçlar
  const hd = (k, n, cls) => `<th class="${cls || ''} ${f.sort === k ? 'on' : ''}" data-act="psSort" data-k="${k}">${n}${f.sort === k ? (f.dir > 0 ? ' ▲' : ' ▼') : ''}</th>`;
  const rng = (lo, hi, cls) => lo === hi ? `<b class="${cls || ''}">${lo}</b>` : `<b class="rg">${lo}<small>–${hi}</small></b>`;
  const short = S.shortlist || [];
  const rows = shown.map(({ p, fuzzy, v, age }) => { const c = p.club ? Game.C(p.club) : null; const [olo, ohi] = ovrR(p); const pk = potKnown(p);
    return `<tr data-pid="${p.id}"${fuzzy ? ' class="fz"' : ''}><td class="c-pos">${posB(p.pos)}</td>
      <td class="c-nm"><span class="nmw">${face(p, 28)}<span class="ell"><b>${esc(p.name)}${fuzzy ? ' <i class="fzm" title="Tahmini aralık filtreyi tutuyor; gözlemle netleşir">~</i>' : ''}</b><span class="mu xs ell">${c ? esc(c.name) : 'Serbest'} · ${esc(p.nat || '')}</span></span></span></td>
      <td class="num">${age}</td><td class="num c-ov">${olo === ohi ? `<span class="ovn" style="${UI.rtColor(olo)}">${olo}</span>` : rng(olo, ohi)}</td>
      <td class="num">${pk ? `<b>${pk.v}</b>` : '<span class="mu">?</span>'}</td>
      ${f.attrs.map(a => { const r = aR(p, a.k); return `<td class="num c-at">${r ? rng(r[0], r[1], UI.vcls(r[0])) : '<span class="mu">?</span>'}</td>`; }).join('')}
      <td class="num">${money(v)}</td><td class="num xl">${money(p.wage)}</td><td class="num xl ${p.club && (p.contract || 0) <= Game.seasonYear() ? 'neg' : ''}">${p.club ? (p.loan ? 'Kiralık' : p.contract) : '–'}</td>
      <td class="c-sh"><button class="ibtn sm ${short.includes(p.id) ? 'on' : ''}" data-act="psShort" data-id="${p.id}" aria-label="Takip listesi" title="Takip listesine ekle">${ic('eye')}</button></td></tr>`; }).join('');
  const tbl = `<div class="ps-res"><div class="ps-rh"><b class="num">${res.length.toLocaleString('tr-TR')}</b><span class="mu sm">oyuncu bulundu${res.length > 200 ? ' · ilk 200 gösteriliyor' : ''}</span><span class="grow"></span><span class="mu xs">Başlığa dokun: sırala. Satıra dokun: profili aç.</span></div>
    <div class="ps-tw"><table class="dt ps-t"><thead><tr>${hd('pos', 'Mvk', 'c-pos')}${hd('name', 'Oyuncu', 'l')}${hd('age', 'Yaş')}${hd('ovr', 'Puan')}${hd('pot', 'Pot.')}${f.attrs.map(a => hd(a.k, esc(AN[a.k]), 'c-at')).join('')}${hd('val', 'Değer')}${hd('wage', 'Maaş', 'xl')}${hd('con', 'Sözl.', 'xl')}<th></th></tr></thead>
    <tbody>${rows || `<tr><td colspan="${10 + f.attrs.length}" class="empty">Bu filtrelerle oyuncu yok. Bir filtreyi gevşet.</td></tr>`}</tbody></table></div>
    <p class="mu xs" style="margin:8px 2px 0">Tanımadığın oyuncuların özellikleri ve puanı aralık olarak görünür; çok az bilinen oyuncuların özellikleri gizlidir ve özellik filtresinde çıkmaz. Gözlemci gönderdikçe aralıklar daralır.</p></div>`;
  UI.after = bindPS;
  return `<div class="ps"><details class="ps-fd" ${UI.st.psOpen !== false ? 'open' : ''}><summary>Filtreler${N ? ` <span class="pill">${N}</span>` : ''}<span class="mu xs">${res.length.toLocaleString('tr-TR')} sonuç</span></summary>${fp}</details>${tbl}</div>`;
};
function bindPS() {
  const root = document.querySelector('.ps'); if (!root) return; const f = st();
  const d = root.querySelector('.ps-fd'); if (d) d.ontoggle = () => { UI.st.psOpen = d.open; };
  let tm; root.querySelectorAll('[data-ps]').forEach(el => { el.oninput = () => { clearTimeout(tm); tm = setTimeout(() => {
    const k = el.dataset.ps, v = el.value; const m = /^a(min|max)(\d+)$/.exec(k);
    if (m) f.attrs[+m[2]][m[1]] = v === '' ? '' : clamp(+v, 1, 20); else f[k] = v;
    const ae = document.activeElement && document.activeElement.dataset ? document.activeElement.dataset.ps : null; const pos = el.selectionStart;
    UI.render(); if (ae) { const n = document.querySelector(`[data-ps="${ae}"]`); if (n) { n.focus(); try { if (n.type !== 'number') n.setSelectionRange(pos, pos); } catch (e) {} } } }, 380); }; });
}
UI.act('psPos', d => { const f = st(); const i = f.pos.indexOf(d.v); if (i >= 0) f.pos.splice(i, 1); else f.pos.push(d.v); UI.render(); });
UI.act('psSet', d => { st()[d.k] = d.v; UI.render(); });
UI.act('psSel', d => { const f = st(); f[d.k] = d.v; if (d.k === 'lg') f.club = ''; UI.render(); });
UI.act('psAddA', d => { if (!d.v) return; const f = st(); f.attrs.push({ k: d.v, min: 15, max: '' }); if (f.sort === 'ovr') { f.sort = d.v; f.dir = -1; } UI.render(); });
UI.act('psDelA', d => { const f = st(); const a = f.attrs.splice(+d.i, 1)[0]; if (a && f.sort === a.k) f.sort = 'ovr'; UI.render(); });
UI.act('psFuzzy', () => { const f = st(); f.fuzzy = !f.fuzzy; UI.render(); });
UI.act('psReach', () => { const f = st(); f.reach = !f.reach; UI.render(); });
UI.act('psSort', d => { const f = st(); if (f.sort === d.k) f.dir = -f.dir; else { f.sort = d.k; f.dir = ['name', 'age', 'pos'].includes(d.k) ? 1 : -1; } UI.render(); });
UI.act('psClr', () => { UI.st.ps = DEF(); UI.render(); });
UI.act('psLoadB', d => { UI.st.ps = Object.assign(DEF(), JSON.parse(JSON.stringify(BUILTIN[+d.i][1]))); UI.render(); });
UI.act('psLoad', d => { const x = Game.S.psPresets[+d.i]; if (x) { UI.st.ps = Object.assign(DEF(), JSON.parse(JSON.stringify(x.f))); UI.render(); } });
UI.act('psDel', d => { Game.S.psPresets.splice(+d.i, 1); UI.render(); });
UI.act('psSave', () => { const el = document.getElementById('psName'); const n = (el && el.value.trim()) || `Arama ${Game.S.psPresets.length + 1}`; Game.S.psPresets.push({ n: n.slice(0, 28), f: JSON.parse(JSON.stringify(st())) }); UI.toast(`“${n}” kaydedildi.`); UI.render(); });
UI.act('psShort', d => { const S = Game.S; S.shortlist = S.shortlist || []; const id = +d.id; const i = S.shortlist.indexOf(id); if (i >= 0) S.shortlist.splice(i, 1); else S.shortlist.push(id); UI.toast(i >= 0 ? 'Takip listesinden çıkarıldı.' : 'Takip listesine eklendi.'); UI.render(); });
})();
