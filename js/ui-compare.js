/* Menajer — oyuncu karşılaştırma: iki oyuncunun özellikleri, profili ve rol uygunluğu yan yana */
(function () {
'use strict';
const Game = window.Game, E = window.Engine, DB = window.DB, UI = window.UI;
const { esc } = UI; const ic = UI.ic;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const GRP = { GK: 'GK', CB: 'CB', LB: 'FB', RB: 'FB', DM: 'DM', CM: 'CM', AM: 'AM', LM: 'WM', RM: 'WM', LW: 'W', RW: 'W', ST: 'ST' };
// özellik değeri: bilinmeyen oyuncuda gözlemci aralığının ortası ve aralık
function av(p, k) { const [lo, hi] = Game.attrRange(p, k); return { v: (lo + hi) / 2, lo, hi, exact: lo === hi }; }
const AX = (gk) => gk ? [['Refleks', ['ref']], ['Hava', ['aer', 'cmd']], ['Bire bir', ['oo']], ['Dağıtım', ['kic', 'pas']], ['Zihinsel', ['cnc', 'pos', 'dec']], ['Fizik', ['agi', 'jmp']]]
  : [['Hücum', ['fin', 'otb', 'cmp']], ['Teknik', ['tec', 'dri', 'fir']], ['Yaratıcılık', ['pas', 'vis', 'fla']], ['Savunma', ['mar', 'tck', 'pos']], ['Fizik', ['pac', 'acc', 'str', 'sta']], ['Hava', ['hea', 'jmp']]];
function radar2(a, b) {
  const ax = AX(a.pos === 'GK' && b.pos === 'GK'); const n = ax.length, R = 92, cx = 130, cy = 118;
  const pt = (i, r) => [cx + Math.sin(i / n * Math.PI * 2) * r, cy - Math.cos(i / n * Math.PI * 2) * r];
  const vals = p => ax.map(([, ks]) => ks.reduce((s, k) => s + av(p, k).v, 0) / ks.length / 20);
  const ring = f => ax.map((_, i) => pt(i, R * f).join(',')).join(' ');
  const poly = (p, cls) => `<polygon class="${cls}" points="${vals(p).map((v, i) => pt(i, R * v).join(',')).join(' ')}"/>`;
  return `<svg class="cmp-radar" viewBox="0 0 260 236" role="img" aria-label="Profil karşılaştırması">${[0.25, 0.5, 0.75, 1].map(f => `<polygon points="${ring(f)}" fill="none" stroke="rgba(255,255,255,.08)"/>`).join('')}
    ${poly(a, 'ra')}${poly(b, 'rb')}
    ${ax.map(([nm], i) => { const [x, y] = pt(i, R + 16); return `<text x="${x}" y="${y + 4}" text-anchor="middle" fill="#B9C6D1" font-size="11" font-family="Outfit">${nm}</text>`; }).join('')}</svg>`;
}
function head(p, side) {
  const c = p.club ? Game.C(p.club) : null; const mine = Game.S.club && p.club === Game.S.club;
  return `<div class="cmp-h cmp-${side}"><button class="cmp-sw" data-act="cmpPick" data-side="${side}" title="Oyuncuyu değiştir">${ic('swap')}</button>${UI.face(p, 64)}
    <div class="cmp-hn"><button class="xlk-b xlk" data-pid="${p.id}"><b>${esc(p.name)}</b></button><span class="mu sm">${UI.POS_LONG[p.pos]} · ${Game.age(p)} yaş · ${esc(p.nat || '')}</span>
    ${c ? `<button class="xlk-b row" data-cid="${c.id}" style="gap:6px">${UI.crest(c.id, 18)}<span class="sm">${esc(c.name)}</span></button>` : '<span class="pill">Serbest</span>'}
    <span class="cmp-st">${UI.starsH(UI.toStars(UI.rt(p)), mine ? UI.toStars(clamp(Math.round((p.pa + 85) / 3.06), 1, 99)) : null)}</span></div></div>`;
}
function row(label, va, vb, fmt, better) {
  const fa = fmt ? fmt(va) : va, fb = fmt ? fmt(vb) : vb; const w = better ? (better(va, vb)) : 0;
  return `<div class="cmp-r"><b class="${w > 0 ? 'win' : ''}">${fa}</b><span>${label}</span><b class="${w < 0 ? 'win' : ''}">${fb}</b></div>`;
}
UI.screen('compare', function (a) {
  const S = Game.S; const A = Game.P(a.a), B = Game.P(a.b);
  if (!A || !B) return UI.ph('Oyuncu karşılaştır') + `<div class="empty">${A ? `<p>${esc(A.name)} ile karşılaştırmak için ikinci oyuncuyu seç.</p><button class="btn pri" data-act="cmpPick" data-side="b">Oyuncu seç</button>` : 'Oyuncu bulunamadı.'}</div>`;
  const hi = (x, y) => x > y + 0.01 ? 1 : y > x + 0.01 ? -1 : 0, lo = (x, y) => -hi(x, y);
  const vA = Game.marketValue(A), vB = Game.marketValue(B);
  let h = `<div class="ph"><button class="back" data-act="back">${ic('back')}</button><div class="grow"><h1>Oyuncu karşılaştır</h1><div class="mu sm">Bilinmeyen özellikler gözlemci tahminidir (aralık olarak gösterilir).</div></div></div>`;
  h += `<div class="cmp-top">${head(A, 'a')}<div class="cmp-vs">VS</div>${head(B, 'b')}</div>`;
  h += `<div class="cmp-grid"><div class="card"><h3>Genel</h3><div class="cmp-rows">
    ${row('Yaş', Game.age(A), Game.age(B), null, lo)}
    ${row('Piyasa değeri', vA, vB, UI.money, null)}
    ${row('Maaş (hafta)', A.wage, B.wage, v => UI.money(v), null)}
    ${row('Sözleşme', A.club ? A.contract : 0, B.club ? B.contract : 0, v => v || '–', null)}
    ${row('Boy', A.height || 0, B.height || 0, v => v ? v + ' cm' : '–', null)}
    ${row('Ayak', A.foot, B.foot, v => v === 'L' ? 'Sol' : v === 'B' ? 'İki' : 'Sağ', null)}
    ${row('Bu sezon maç', (A.st || {}).apps || 0, (B.st || {}).apps || 0, null, hi)}
    ${row('Gol', (A.st || {}).goals || 0, (B.st || {}).goals || 0, null, hi)}
    ${row('Asist', (A.st || {}).ast || 0, (B.st || {}).ast || 0, null, hi)}
    ${row('Ortalama puan', (A.st && A.st.apps ? A.st.rsum / A.st.apps : 0), (B.st && B.st.apps ? B.st.rsum / B.st.apps : 0), v => v ? v.toFixed(2) : '–', hi)}
    </div></div>
    <div class="card cmp-rc"><h3>Profil</h3>${radar2(A, B)}<div class="cmp-lg"><span class="la">${esc(A.name)}</span><span class="lb">${esc(B.name)}</span></div></div></div>`;
  // özellikler
  const gk = A.pos === 'GK' || B.pos === 'GK';
  const groups = gk && A.pos === 'GK' && B.pos === 'GK' ? [['Kalecilik', DB.ATTR.gk], ['Zihinsel', DB.ATTR.ment], ['Fiziksel', DB.ATTR.phys]] : [['Teknik', DB.ATTR.tech], ['Zihinsel', DB.ATTR.ment], ['Fiziksel', DB.ATTR.phys]];
  const cell = (x) => x.exact ? String(x.v) : `${x.lo}–${x.hi}`;
  h += `<div class="card"><h3>Özellikler</h3><div class="cmp-attrs">${groups.map(([n, list]) => `<div class="cmp-ag"><h4>${n}</h4>${list.map(([k, nm]) => { const x = av(A, k), y = av(B, k); const w = hi(x.v, y.v);
    return `<div class="cmp-a"><span class="cv ${w > 0 ? 'win' : ''}">${cell(x)}</span><span class="cb l"><i style="width:${x.v / 20 * 100}%"></i></span><span class="cn">${nm}</span><span class="cb r"><i style="width:${y.v / 20 * 100}%"></i></span><span class="cv ${w < 0 ? 'win' : ''}">${cell(y)}</span></div>`; }).join('')}</div>`).join('')}</div></div>`;
  // roller
  const codes = [...new Set([A.pos, B.pos])].filter(c => GRP[c]);
  h += `<div class="card"><h3>Rol uygunluğu</h3>${codes.map(code => `<div class="cmp-rl"><h4>${UI.POS_LONG[code]}</h4>${(E.ROLES[GRP[code]] || []).map(r => { const sa = Game.roleStars(A, r.id, code), sb = Game.roleStars(B, r.id, code);
    return `<div class="cmp-r"><span class="${sa > sb ? 'win' : ''}">${UI.starsH(sa)}</span><span title="${esc(r.d)}">${esc(r.n)}</span><span class="${sb > sa ? 'win' : ''}">${UI.starsH(sb)}</span></div>`; }).join('')}</div>`).join('')}</div>`;
  return h;
});
// seçim penceresi: kadro, takip listesi ve isimle arama
UI.act('cmpPick', function (d) {
  const st = UI.st; const cur = UI.view === 'compare' ? Object.assign({}, UI.args || {}) : { a: +d.id };
  const side = d.side || 'b'; const other = side === 'a' ? cur.b : cur.a; const base = Game.P(other) || Game.P(cur.a);
  const S = Game.S; const pool = () => {
    const q = (st.cmpQ || '').trim().toLocaleLowerCase('tr');
    let list;
    if (q.length >= 2) list = Object.values(Game.W.players).filter(p => !p.retired && p.name.toLocaleLowerCase('tr').includes(q)).slice(0, 40);
    else { const sq = S.club ? Game.squad(S.club) : []; const sl = (S.shortlist || []).map(Game.P).filter(Boolean);
      list = sl.concat(sq.filter(p => !base || GRP[p.pos] === GRP[base.pos]), sq.filter(p => base && GRP[p.pos] !== GRP[base.pos])); }
    return list.filter(p => p && p.id !== other).slice(0, 40);
  };
  const draw = () => {
    const list = pool();
    const html = `<h2>${base ? esc(base.name) + ' ile karşılaştır' : 'Oyuncu seç'}</h2><input class="inp" id="cmpQ" placeholder="İsimle ara (tüm dünya)" value="${esc(st.cmpQ || '')}" autocomplete="off" style="margin:8px 0 10px">
      <p class="mu xs" style="margin:0 0 8px">${(st.cmpQ || '').length >= 2 ? list.length + ' sonuç' : 'Takip listen ve kadron. Başka kulüpten biri için ismini yaz.'}</p>
      <div class="card flat list cmp-pl">${list.map(p => `<button class="li" data-cp="${p.id}">${UI.face(p, 34)}<span class="grow" style="min-width:0"><b class="ell" style="display:block">${esc(p.name)}</b><span class="mu xs">${UI.POS_TR[p.pos]} · ${Game.age(p)} yaş · ${p.club ? esc(Game.C(p.club).name) : 'Serbest'}</span></span>${UI.starsH(UI.toStars(UI.rt(p)))}</button>`).join('') || '<div class="empty sm">Sonuç yok.</div>'}</div>`;
    const pn = UI.sheet(html);
    const inp = pn.querySelector('#cmpQ'); inp.oninput = () => { st.cmpQ = inp.value; const pos = inp.selectionStart; draw(); const i2 = document.getElementById('cmpQ'); i2.focus(); i2.setSelectionRange(pos, pos); };
    pn.querySelectorAll('[data-cp]').forEach(b => b.onclick = () => { const id = +b.dataset.cp; UI.closeSheet(); const n = Object.assign({}, cur); n[side] = id; if (!n.a) n.a = id; if (UI.view === 'compare') { UI.args = n; UI.render(); } else UI.go('compare', n); });
  };
  draw();
});
})();
