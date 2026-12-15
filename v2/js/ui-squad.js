/* Menajer — kadro, oyuncu profili, taktik, antrenman, altyapı */
(function () {
'use strict';
const Game = window.Game, E = window.Engine, DB = window.DB, UI = window.UI;
const { esc, crest, face, posB, ovr, rt, ptl, rtColor, vcls, moodCol, moodTxt, condCol, bar, form, shortD, statusN, money, ic } = UI;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const age = p => Game.age(p);

// ---------------- kadro ----------------
UI.screen('squad', function () {
  const S = Game.S; if (!S.club) return UI.ph('Kadro', '', false) + `<div class="empty">Bir kulübünüz yok. İş merkezinden başvurun.</div>`;
  const [t, cur] = UI.tabs('squadT', [['gen', 'Genel'], ['cond', 'Kondisyon ve moral'], ['st', 'İstatistik'], ['con', 'Sözleşme']]);
  const [g, grp] = UI.seg('squadG', [['all', 'Tümü'], ['GK', 'Kaleci'], ['D', 'Savunma'], ['M', 'Orta saha'], ['A', 'Hücum']], 'all');
  const xi = new Set(Game.myXI().map(p => p && p.id)); const bench = new Set(Game.myBench(true).map(p => p.id));
  const order = { GK: 0, CB: 1, LB: 2, RB: 3, DM: 4, CM: 5, LM: 6, RM: 7, AM: 8, LW: 9, RW: 10, ST: 11 };
  const sq = Game.squad(S.club).filter(p => grp === 'all' || UI.posGrp(p.pos) === grp).sort((a, b) => (order[a.pos] - order[b.pos]) || b.ca - a.ca);
  const val = sq.reduce((s, p) => s + Game.marketValue(p), 0);
  let head, row;
  if (cur === 'gen') { head = `<span></span><span>Oyuncu</span><span class="xl">Rol</span><span>Yaş</span><span class="xl">Değer</span><span>Durum</span><span class="xl">Form</span><span>Yetenek</span>`;
    row = p => `<span class="xl sm tx2">${statusN(S.status[p.id])}</span><span class="num">${age(p)}</span><span class="xl num sm">${money(Game.marketValue(p))}</span><span>${tagsOf(p, xi, bench)}</span><span class="xl num">${p.formAvg ? p.formAvg.toFixed(1) : '–'}</span>${ovr(p)}`; }
  else if (cur === 'cond') { head = `<span></span><span>Oyuncu</span><span class="xl">Maç keskinliği</span><span>Kond.</span><span class="xl">Moral</span><span>Moral</span><span class="xl">Etki</span><span>Yetenek</span>`;
    row = p => `<span class="xl">${bar(p.sharp || 70, 'var(--info)')}</span><span class="num" style="color:${condCol(p.cond)}">%${Math.round(p.cond)}</span><span class="xl">${bar(p.morale, moodCol(p.morale))}</span><span class="row" style="gap:6px"><i class="mood" style="background:${moodCol(p.morale)}"></i><span class="xs ell">${moodTxt(p.morale)}</span></span><span class="xl xs tx2">${inflTier(p)}</span>${ovr(p)}`; }
  else if (cur === 'st') { head = `<span></span><span>Oyuncu</span><span class="xl">Dakika</span><span>Maç</span><span class="xl">Asist</span><span>Gol</span><span class="xl">Ort.</span><span>Yetenek</span>`;
    row = p => `<span class="xl num">${p.st.mins}</span><span class="num">${p.st.apps}</span><span class="xl num">${p.st.ast}</span><span class="num">${p.st.goals}</span><span class="xl num">${p.st.apps ? (p.st.rsum / p.st.apps).toFixed(2) : '–'}</span>${ovr(p)}`; }
  else { head = `<span></span><span>Oyuncu</span><span class="xl">Rol</span><span>Bitiş</span><span class="xl">Maaş/hafta</span><span>Maaş</span><span class="xl">Madde</span><span>Yetenek</span>`;
    row = p => `<span class="xl sm tx2">${statusN(S.status[p.id])}</span><span class="num" style="color:${(p.contract || 0) <= Game.seasonYear() ? 'var(--loss)' : 'inherit'}">${p.loan ? 'Kiralık' : p.contract}</span><span class="xl num">${money(p.wage)}</span><span class="num sm">${money(p.wage)}</span><span class="xl num sm">${p.clause ? money(p.clause) : '–'}</span>${ovr(p)}`; }
  // masaüstü: tek, yoğun ve sıralanabilir tablo — görünüm ön ayarları, mevki gruplu satırlar, yalnızca istisna durumlar
  const SK = UI.tab.sqSort || 'pos', SD = UI.tab.sqDir || 1;
  const pst = p => UI.starsH(UI.toStars(clamp(Math.round((p.pa + 85) / 3.06), 1, 99)));
  const ast = p => UI.starsH(UI.toStars(rt(p)));
  const condC = p => { const c = Math.round(p.cond); return c >= 90 ? '' : `<span class="cond ${c < 65 ? 'b' : c < 80 ? 'w' : ''}">%${c}</span>`; };
  const moodC = p => p.morale >= 62 ? '' : `<span class="cond ${p.morale < 30 ? 'b' : 'w'}">${moodTxt(p.morale)}</span>`;
  const conY = p => p.loan ? '<span class="mu">Kiralık</span>' : `<span class="${(p.contract || 0) <= Game.seasonYear() ? 'cond w' : ''}">${p.contract || ''}</span>`;
  const stat = p => p.inj ? `<span class="tag inj">Sakat ${p.inj}g</span>` : p.ban ? `<span class="tag ban">Cezalı</span>` : p.loan ? `<span class="tag loan">Kiralık</span>` : p.listed ? `<span class="tag">Listede</span>` : '';
  const nz = v => v ? v : '';
  const C = {
    pos: ['Mvk', p => order[p.pos], p => UI.posB(p.pos), 'c-pos'],
    name: ['Oyuncu', p => p.name, p => `<span class="nmw">${face(p, 24)}<b class="ell">${esc(p.name)}</b>${S.captain === p.id ? '<span class="cpt">K</span>' : ''}<small>${esc(Game.NAT_N && Game.NAT_N[p.nat] ? Game.NAT_N[p.nat] : p.nat || '')}</small>${stat(p)}</span>`, 'c-name'],
    role: ['Rol', p => { const b = bestRole(p); return b ? b.r.n : ''; }, p => (b => b ? `<span class="tx2 ell" title="${esc(b.r.d || '')}">${esc(b.r.n)}</span>` : '')(bestRole(p)), 'c-role'],
    age: ['Yaş', p => age(p), p => age(p), 'n'],
    ovr: ['Puan', p => DB.ovrOf(p), p => UI.ovrN(p), 'n c-ovr'],
    ab: ['Yetenek', p => p.ca, ast, 'c-nm'],
    pt: ['Potans.', p => p.pa, pst, 'c-nm'],
    cond: ['Kond.', p => p.cond, condC, 'n'],
    sharp: ['Keskinlik', p => p.sharp || 70, p => `<span class="c-bar">${bar(p.sharp || 70, 'var(--tx2)')}</span>`, ''],
    mor: ['Moral', p => p.morale, moodC, ''],
    infl: ['Etki', p => inflTier(p), p => `<span class="tx2">${esc(inflTier(p))}</span>`, ''],
    st: ['Durum', p => (xi.has(p.id) ? 0 : bench.has(p.id) ? 1 : 2), p => `<span class="tx2">${xi.has(p.id) ? 'İlk 11' : bench.has(p.id) ? 'Yedek' : ''}</span>`, ''],
    apps: ['Maç', p => p.st.apps, p => nz(p.st.apps), 'n'], mins: ['Dakika', p => p.st.mins, p => nz(p.st.mins), 'n'], gl: ['Gol', p => p.st.goals, p => nz(p.st.goals), 'n'], as: ['Asist', p => p.st.ast, p => nz(p.st.ast), 'n'],
    avg: ['Ort.', p => p.st.apps ? p.st.rsum / p.st.apps : 0, p => p.st.apps ? (p.st.rsum / p.st.apps).toFixed(2) : '', 'n'],
    val: ['Değer', p => Game.marketValue(p), p => money(Game.marketValue(p)), 'n'], wage: ['Maaş/hf', p => p.wage, p => money(p.wage), 'n'],
    con: ['Sözl.', p => p.contract || 0, conY, 'n'], cl: ['Madde', p => p.clause || 0, p => p.clause ? money(p.clause) : '', 'n'],
  };
  const PRE = { gen: ['pos', 'name', 'role', 'age', 'ovr', 'ab', 'pt', 'cond', 'val', 'con'], cond: ['pos', 'name', 'age', 'ovr', 'cond', 'sharp', 'mor', 'st', 'infl'], st: ['pos', 'name', 'ovr', 'apps', 'mins', 'gl', 'as', 'avg'], con: ['pos', 'name', 'age', 'ovr', 'val', 'wage', 'con', 'cl', 'st'] };
  const cols = PRE[cur] || PRE.gen; const sk = C[SK] ? SK : 'pos'; const sc = C[sk];
  const wsq = sq.slice().sort((a, b) => { const x = sc[1](a), y = sc[1](b); return (typeof x === 'string' ? String(x).localeCompare(y, 'tr') : x - y) * SD || (order[a.pos] - order[b.pos]) || b.ca - a.ca; });
  const GRPN = { GK: 'Kaleciler', D: 'Savunma', M: 'Orta saha', A: 'Hücum' };
  let lastG = null; const grpd = sk === 'pos';
  const rowsH = wsq.map(p => { const gg = UI.posGrp(p.pos); let pre = ''; if (grpd && gg !== lastG) { lastG = gg; pre = `<tr class="sq-grp"><td colspan="${cols.length}"><span class="lab">${GRPN[gg]}</span></td></tr>`; }
    return pre + `<tr data-pid="${p.id}" class="${xi.has(p.id) ? 'xi' : bench.has(p.id) ? '' : 'out'}">${cols.map(k => `<td class="${C[k][3]}">${C[k][2](p)}</td>`).join('')}</tr>`; }).join('');
  const wide = `<div class="sqbar">${t}</div><div class="card flat sqw"><table class="sqt v2"><thead><tr>${cols.map(k => `<th class="${C[k][3]} ${k === sk ? 'on' : ''}" data-act="sqsort" data-k="${k}">${C[k][0]}${k === sk ? `<i>${SD > 0 ? '▲' : '▼'}</i>` : ''}</th>`).join('')}</tr></thead><tbody>${rowsH}</tbody></table></div>`;
  const tot = Game.squad(S.club); const kp = (l, v) => `<div><span>${l}</span><b>${v}</b></div>`;
  return `<div class="ph"><div class="grow"><h1>Kadro</h1><div class="mu sm">${xi.size ? 'İlk 11, yedekler ve kadro dışı' : ''}</div></div><div class="kpis">${kp('Oyuncu', tot.length)}${kp('Kadro değeri', money(val))}${kp('Maaş', money(tot.reduce((s, p) => s + p.wage, 0)) + '<small>/hf</small>')}</div></div>` + `<div class="sq-mob">${t}</div>` + `<div class="sqseg">${g}</div>
    <div class="card flat sq-list"><div class="sq-h">${head}</div><div class="list">${sq.map(p => `<button class="sq" data-pid="${p.id}"><span class="col" style="align-items:center;gap:3px">${UI.posB(p.pos)}</span><span class="row" style="min-width:0;gap:10px">${face(p, 32)}<span class="col" style="min-width:0"><span class="nm ell">${esc(p.name)}${S.captain === p.id ? ' <span class="cpt">K</span>' : ''}</span><span class="sb ell">${esc(p.nat || '')}</span></span></span>${row(p)}</button>`).join('')}</div></div>` + wide;
});
UI.act('sqsort', d => { if (UI.tab.sqSort === d.k) UI.tab.sqDir = -(UI.tab.sqDir || 1); else { UI.tab.sqSort = d.k; UI.tab.sqDir = ['pos', 'name', 'age', 'st', 'con', 'role'].includes(d.k) ? 1 : -1; } UI.render(); });
function bestRole(p) {
  if (!Game.roleStars || !E.ROLES) return null; const k = p.id + ':' + p.ca + ':' + p.pos; bestRole.c = bestRole.c || {}; if (bestRole.c[k] !== undefined) return bestRole.c[k];
  const GP = { GK: 'GK', CB: 'CB', FB: p.pos === 'RB' ? 'RB' : 'LB', DM: 'DM', CM: 'CM', AM: 'AM', WM: p.pos === 'RM' ? 'RM' : 'LM', W: p.pos === 'RW' ? 'RW' : 'LW', ST: 'ST' };
  let best = null; for (const [g, l] of Object.entries(E.ROLES)) { const code = GP[g]; if (DB.posFit(p, code) < 0.75) continue; for (const r of l) { const st = Game.roleStars(p, r.id, code); if (!best || st > best.st) best = { r, st, code }; } }
  return (bestRole.c[k] = best);
}
function tagsOf(p, xi, bench) {
  if (p.inj) return `<span class="tag inj">${p.inj} gün</span>`; if (p.ban) return `<span class="tag ban">Cezalı</span>`; if (p.loan) return `<span class="tag loan">Kiralık</span>`;
  if (p.listed) return `<span class="tag">Listede</span>`; if (xi.has(p.id)) return `<span class="tag xi">İlk 11</span>`; if (bench.has(p.id)) return `<span class="tag">Yedek</span>`; return `<span class="tag" style="opacity:.55">Dışarıda</span>`;
}
function inflTier(p) { const h = Game.hierarchy(); const x = h.find(y => y.id === p.id); return x ? x.tier : ''; }

// ---------------- oyuncu profili ----------------
UI.screen('player', function (a) {
  const S = Game.S; const p = Game.P(a.id) || (S.youth || []).find(y => y.id === a.id); if (!p) return UI.ph('Oyuncu') + '<div class="empty">Oyuncu bulunamadı.</div>';
  const mine = S.club && p.club === S.club; const youth = !p.club && p.youthOf; const c = p.club ? Game.C(p.club) : null;
  const [t, cur] = UI.tabs('pT', [['attr', 'Özellikler'], ['info', 'Kişilik ve durum'], ['st', 'İstatistik'], ...(mine || youth ? [['tr', 'Gelişim']] : [])], 'attr');
  let h = `<div class="ph"><button class="back" data-act="back">${ic('back')}</button><div class="grow"></div><button class="btn sm ghost" data-act="cmpPick" data-id="${p.id}" style="margin-right:6px">${ic('swap')} Karşılaştır</button>${!mine && !youth ? `<button class="ibtn" data-act="short" data-id="${p.id}" aria-label="Takip listesi" style="color:${(S.shortlist || []).includes(p.id) ? 'var(--gold)' : 'inherit'}">${ic('eye')}</button>` : ''}</div>`;
  const vv = Game.marketValue(p); const kn = mine || youth ? 100 : Game.knowOf(p); const rep = Game.reportOf && Game.reportOf(p.id);
  const pcol = c ? (UI.lumOf(c.color) < 40 ? (c.color2 || '#fff') : c.color) : 'var(--club)';
  h += `<div class="pf-top" style="--pc:${pcol};--pc2:${c ? (UI.lumOf(c.color) < 40 ? c.color : (c.color2 || '#fff')) : 'var(--kit2)'}"><div class="pf-photo${DB.imgUrl(p) ? '' : ' gen'}">${DB.imgUrl(p) ? `<img src="${DB.imgUrl(p)}" alt="" referrerpolicy="no-referrer" onerror="this.parentNode.classList.add('gen');this.outerHTML=${Game.P(p.id) ? `UI.pavById(${p.id})` : 'UI.SIL'}">` : UI.pav ? UI.pav(p) : UI.SIL}</div>

    <div class="col" style="gap:6px;min-width:0"><div class="row" style="gap:8px">${posB(p.pos)}${p.inj ? `<span class="tag inj">Sakat · ${p.inj} gün</span>` : ''}${p.ban ? `<span class="tag ban">Cezalı</span>` : ''}${p.loan ? `<span class="tag loan">Kiralık</span>` : ''}${p.gem ? `<span class="pill gold">Cevher</span>` : ''}</div>
    <h1 style="font-size:28px">${esc(p.name)}</h1>
    <div class="tx2 sm">${UI.POS_LONG[p.pos]} · ${age(p)} yaş · ${esc(p.nat || '')} · ${p.height || '–'} cm · ${p.foot === 'L' ? 'Sol' : p.foot === 'B' ? 'İki' : 'Sağ'} ayak</div>
    ${c ? `<button class="row" data-cid="${c.id}" style="gap:8px;margin-top:2px">${crest(c.id, 22)}<span class="sm">${esc(c.name)}</span></button>` : youth ? `<span class="sm tx2">Altyapı · U${age(p) + 1}</span>` : `<span class="pill">Serbest oyuncu</span>`}<div class="pf-ovr"><div><span>Puan</span>${kn >= 60 ? UI.ovrN(p).replace('class="ovn"', 'class="ovn big"') : '<b class="mu">?</b>'}</div><div><span>Yetenek</span>${kn >= 60 ? UI.starsH(UI.toStars(rt(p))) : '<b class="mu">?</b>'}</div><div><span>Potansiyel</span>${kn >= 60 || mine || youth ? UI.starsH(UI.toStars(ptl(p))) : '<b class="mu">?</b>'}</div></div></div>${pfSide(p, mine || youth, kn)}</div>`;
  h += `<div class="pstrip">
    <div><span>Yaş</span><b>${age(p)}</b></div>
    <div><span>Ayak</span><b>${p.foot === 'L' ? 'Sol' : p.foot === 'B' ? 'İki' : 'Sağ'}</b></div>
    <div><span>Değer</span><b>${money(vv)}</b></div>
    <div><span>Sözleşme</span><b>${p.club ? (p.loan ? 'Kiralık' : p.contract) : '–'}</b><em>${money(p.wage)}/hf</em></div></div>
    <p class="mu xs" style="margin:6px 2px 0">${p.real && !Game.W.fic ? 'Piyasa değeri Transfermarkt verisidir.' : 'Piyasa değeri kulüplerin ve gözlemcilerin tahminidir.'}</p>`;
  // aksiyonlar
  if (mine) h += `<div class="row wrap" style="margin:12px 0;gap:8px"><button class="btn sm" data-act="talk" data-id="${p.id}">${ic('chat')} Konuş</button><button class="btn sm" data-act="renew" data-id="${p.id}">${ic('pen')} Sözleşme</button><button class="btn sm" data-act="pstatus" data-id="${p.id}">Rol: ${statusN(S.status[p.id])}</button><button class="btn sm" data-act="pmore" data-id="${p.id}">Diğer</button></div>`;
  else if (youth) h += `<div class="row wrap" style="margin:12px 0;gap:8px"><button class="btn sm pri" data-act="ypromote" data-id="${p.id}">A takıma al</button><button class="btn sm danger" data-act="yrelease" data-id="${p.id}">Gönder</button></div>`;
  else if (S.club) { const ask = p.club ? Game.askingPrice(p) : 0; h += `<div class="card" style="margin:12px 0"><div class="row"><div class="grow"><div class="mu xs">${p.club ? 'Kulübünün beklentisi (tahmini)' : 'Serbest oyuncu'}</div><div class="num" style="font-size:20px">${p.club ? money(ask) : 'Bonservis yok'}</div><div class="mu xs">${Game.windowText()}${Game.canPreContract(p) ? ' · Ön sözleşmeye uygun' : ''}</div></div><button class="btn pri" data-act="bid" data-id="${p.id}">Teklif yap</button></div></div>`; }
  if (!mine && !youth && S.club) {
    const job = (S.scoutJobs || []).find(j => j.type === 'player' && j.target === p.id);
    h += `<div class="card" style="margin:0 0 12px"><div class="row"><div class="grow"><div class="mu xs">Oyuncu hakkındaki bilgimiz</div><div class="row" style="gap:10px;margin-top:4px"><span style="width:120px">${bar(kn, kn >= 85 ? 'var(--win)' : kn >= 50 ? 'var(--warn)' : 'var(--loss)')}</span><b class="num">%${kn}</b></div>
      ${rep ? `<div class="row" style="gap:8px;margin-top:8px"><span class="grade g${rep.grade}">${rep.grade}</span><span class="sm">${esc(rep.rec)}</span></div>` : job ? `<div class="mu xs" style="margin-top:6px">Gözlemci izliyor, rapor ${UI.shortD(job.end)} civarı gelir.</div>` : `<div class="mu xs" style="margin-top:6px">${kn < 85 ? 'Özellikler tahmini aralık olarak gösteriliyor.' : 'Oyuncuyu yakından tanıyoruz.'}</div>`}</div>
      ${rep ? `<button class="btn sm" data-act="repOpen" data-id="${rep.id}">Raporu aç</button>` : job ? '' : `<button class="btn sm" data-act="scoutP" data-id="${p.id}">${ic('eye')} Gözlemci gönder</button>`}</div></div>`;
  }
  if (cur === 'attr') {
    const show = mine || youth || true;
    // görüntüleme sırası: alfabetik (Türkçe), duran toplar ayrı küme; kayıt sırası DB.ATTR'de değişmez
    const SP = ['cor', 'pen', 'fk', 'lth'], abc = a => a.slice().sort((x, y) => x[1].localeCompare(y[1], 'tr'));
    const grp = p.pos === 'GK' ? [[['Kalecilik', 'gk']], [['Zihinsel', 'ment']], [['Fiziksel', 'phys'], ['Teknik', 'gkt']]] : [[['Teknik', 'tech'], ['Duran toplar', 'sp']], [['Zihinsel', 'ment']], [['Fiziksel', 'phys']]];
    const LIST = k => k === 'gkt' ? abc(DB.ATTR.tech.filter(([x]) => ['fir', 'pas', 'tec', 'fk', 'pen', 'kic', 'thr'].includes(x))) : k === 'sp' ? SP.map(x => DB.ATTR.tech.find(a => a[0] === x)) : k === 'tech' ? abc(DB.ATTR.tech.filter(([x]) => !SP.includes(x))) : abc(DB.ATTR[k]);
    const focus = mine || youth ? ((Game.IND_FOCUS.find(x => x.k === ((S.train.ind[p.id] || {}).f || 'none')) || {}).a || []) : [];
    const CLS = { v1: 'Zayıf', v2: 'Orta', v3: 'İyi', v4: 'Çok iyi' };
    const cell = ak => { const imp = (DB.PROF[p.pos] || {})[ak] || 0; if (kn < 85) { const [lo, hi] = Game.attrRange(p, ak); return { lo, hi, mid: (lo + hi) / 2, imp }; } const v = p.a[ak]; return { lo: v, hi: v, mid: v, imp }; };
    const posCard = `<div class="card pf-posc"><h3 style="margin-bottom:2px">Mevki ve roller</h3><p class="mu xs" style="margin:0 0 8px">Mevkiye dokun, rolleri gör.</p>${(UI.st.pmPidCur = p.id, posMap(p))}</div>`;
    const radarH = kn >= 60 ? radar(p) : '<div class="empty" style="padding:24px 10px">Oyuncu profilini çıkarmak için gözlem raporu gerekli.</div>';
    const infoCard = `<div class="card pf-info"><h3 style="margin-bottom:6px">Bilgi</h3>${[['Boy', (p.height || '–') + ' cm'], ['Ayak', p.foot === 'L' ? 'Sol' : p.foot === 'B' ? 'İki ayaklı' : 'Sağ'], ['Mevki', UI.POS_LONG[p.pos]], ['Milliyet', esc(p.nat || '–')], ['Değer', money(Game.marketValue(p))], ['Maaş', money(p.wage) + '/hafta'], ['Sözleşme', p.club ? (p.loan ? 'Kiralık' : p.contract + ' yazı') : '–']].map(([k, v]) => `<div class="dl-kv"><span>${k}</span><b>${v}</b></div>`).join('')}</div>`;
    const isGK = p.pos === 'GK';
    h += `<div class="pf-attrs"><div class="card at2-card"><div class="at2-head"><div><h3>Özellikler</h3><div class="mu xs">${kn < 85 ? 'Gözlemcilerimizin tahmini aralıkları. Çubuktaki açık bölge belirsizliği gösterir; oyuncuyu tanıdıkça daralır.' : 'Altın renkli isimler mevkisi için kritik özellikler' + (focus.length ? ', altı çizili olanlar bireysel antrenman odağı' : '') + ((mine || youth) ? '. ▲▼ bu sezonki değişimi gösterir' : '') + '.'}</div></div><div class="at2-leg">${['v1', 'v2', 'v3', 'v4'].map(c => `<span><i class="c${c.slice(1)}"></i>${CLS[c]}</span>`).join('')}</div></div>
      <div class="attrs2">${grp.map(col => `<div class="ag2c">${col.map(([n, k]) => { const L = LIST(k).map(([ak, an]) => [ak, an, cell(ak)]); const avg = L.reduce((t, x) => t + x[2].mid, 0) / L.length;
        return `<section class="ag2"><header><b>${n}</b><span class="num c${vcls(Math.round(avg)).slice(1)}">${avg.toFixed(1)}</span></header>${L.map(([ak, an, c]) => { const cl = vcls(Math.round(c.mid)); const rng = c.hi > c.lo;
          const dv = (mine || youth) && kn >= 85 && p.adv && p.adv.s === S.season ? p.adv.m[ak] || 0 : 0;
          return `<div class="at2 ${c.imp >= 0.75 ? 'key' : ''} ${focus.includes(ak) ? 'foc' : ''}"><span class="an">${an}${dv ? `<em class="adv ${dv > 0 ? 'up' : 'dn'}" title="Bu sezon ${dv > 0 ? '+' : ''}${dv}">${dv > 0 ? '▲' : '▼'}${Math.abs(dv)}</em>` : ''}</span><span class="tr c${cl.slice(1)}"><i style="width:${c.lo * 5}%"></i>${rng ? `<u style="left:${c.lo * 5}%;width:${(c.hi - c.lo) * 5}%"></u>` : ''}</span><b class="vv c${cl.slice(1)}">${rng ? c.lo + '<small>–' + c.hi + '</small>' : c.lo}</b></div>`; }).join('')}</section>`; }).join('')}${!isGK && col[0][1] === 'phys' ? `<section class="ag2 pf-rad"><header><b>Öne çıkanlar</b></header>${radarH}</section>` : ''}</div>`).join('')}</div></div>
      <div class="pf-side">${posCard}${infoCard}${isGK ? `<div class="card"><h3 style="margin-bottom:6px">Öne çıkanlar</h3>${radarH}</div>` : ''}</div></div>`;
  } else if (cur === 'info') {
    const mood = Game.moodOf(p);
    h += `<div class="grid2"><div class="card"><h3>Kişilik</h3><p class="tx2" style="margin:6px 0 12px">${esc(DB.persoText(p.ps))}</p>
      ${[['Profesyonellik', 'prof'], ['Hırs', 'amb'], ['Sadakat', 'loy'], ['Baskıyla başa çıkma', 'prs'], ['Mizaç', 'tmp'], ['Uyum sağlama', 'adp']].map(([n, k]) => `<div class="row" style="padding:4px 0"><span class="grow sm">${n}</span><span style="width:110px">${bar(p.ps[k] * 5, 'var(--info)')}</span></div>`).join('')}</div>
      <div class="card"><h3>Mutluluk</h3><div class="row" style="margin:8px 0"><i class="mood" style="background:${moodCol(p.morale)};width:14px;height:14px"></i><b>${moodTxt(p.morale)}</b><span class="mu sm">(${Math.round(p.morale)})</span></div>
      ${mine ? (mood.length ? mood.map(f => `<div class="row" style="padding:5px 0;border-top:1px solid var(--line)"><span class="grow sm">${esc(f.t)}</span><span class="num" style="color:${f.v > 0 ? 'var(--win)' : 'var(--loss)'}">${f.v > 0 ? '+' : ''}${f.v}</span></div>`).join('') : '<div class="mu sm">Belirgin bir etken yok.</div>') : '<div class="mu sm">Diğer kulüplerin oyuncularının iç durumu bilinmez.</div>'}
      ${mine ? `<div class="mu sm" style="margin-top:10px">Soyunma odası: <b class="tx2">${inflTier(p)}</b> · Kondisyon %${Math.round(p.cond)} · Keskinlik %${Math.round(p.sharp || 70)}</div>` : ''}</div></div>`;
  } else if (cur === 'st') {
    const cs = p.cs || {};
    h += `<div class="card flat"><table class="tb"><tr><th class="t" style="padding-left:14px">Turnuva</th><th>Maç</th><th>Gol</th><th>Asist</th><th>Ort.</th></tr>
      ${Object.keys(cs).map(k => `<tr><td class="t" style="padding-left:14px">${esc(Game.compName(k))}</td><td>${cs[k].apps}</td><td>${cs[k].goals}</td><td>${cs[k].ast}</td><td>${(cs[k].rsum / Math.max(1, cs[k].apps)).toFixed(2)}</td></tr>`).join('') || `<tr><td class="t mu" colspan="5" style="padding-left:14px">Bu sezon maça çıkmadı.</td></tr>`}</table></div>
      <div class="sec"><h2>Kariyer</h2></div><div class="card flat"><table class="tb"><tr><th class="t" style="padding-left:14px">Sezon</th><th class="t">Kulüp</th><th>Maç</th><th>Gol</th><th>Asist</th></tr>
      ${p.real ? `<tr><td class="t" style="padding-left:14px">2025/26</td><td class="t">${p.club ? esc(Game.C(p.club).name) : '–'}</td><td>${p.apps || 0}</td><td>${p.goals || 0}</td><td>${p.ast || 0}</td></tr>` : ''}
      ${(p.hist || []).map(x => `<tr><td class="t" style="padding-left:14px">${x.s}/${String(x.s + 1).slice(2)}</td><td class="t">${x.c ? esc(Game.C(x.c).name) : '–'}</td><td>${x.apps}</td><td>${x.goals}</td><td>${x.ast}</td></tr>`).join('')}</table></div>
      ${p.caps ? `<p class="mu sm" style="margin-top:10px">Milli maç: ${p.caps}</p>` : ''}`;
  } else if (cur === 'tr') {
    const ind = S.train.ind[p.id] || {};
    const dg = (S.train.deleg || {}).ind; const su = UI.indSeen ? UI.indSeen(p, ind.f) : { t: '', c: 'var(--mu)' }; const fo = Game.IND_FOCUS.find(f => f.k === (ind.f || 'none')) || Game.IND_FOCUS[0];
    h += `<div class="card it-pf"><div class="row" style="align-items:flex-start;gap:12px"><div class="grow"><h3>Bireysel antrenman</h3><p class="mu sm" style="margin:4px 0 0">Gelişim hızını yaş, potansiyel, profesyonellik, forma süresi, tesisler, antrenörler, odak uygunluğu ve yoğunluk belirler.</p></div><button class="btn pri" data-act="indSheet" data-id="${p.id}">${UI.ic('train')} Programı düzenle</button></div>
      <div class="it-pfg"><div><span class="mu xs">Odak</span><b>${esc(fo.n)}</b>${ind.f && ind.f !== 'none' ? `<span class="xs" style="color:${su.c}">${su.t}</span>` : ''}</div><div><span class="mu xs">Yoğunluk</span><b>${Game.IND_INT ? Game.IND_INT[ind.i || 'norm'].n : 'Normal'}</b></div><div><span class="mu xs">Mevki eğitimi</span><b>${ind.pos ? UI.POS_LONG[ind.pos] : 'Yok'}</b>${ind.pos ? bar(Math.round((p.fit[ind.pos] || 0.35) * 100), 'var(--gold)') : ''}</div><div><span class="mu xs">Yöneten</span><b>${dg && !ind.lock ? 'Yardımcı antrenör' : 'Sen'}</b>${ind.why && dg && !ind.lock ? `<span class="xs tx2">“${esc(ind.why)}”</span>` : ''}</div></div></div>`;
    { const tx = p.tx ? Object.entries(p.tx).sort((a, b) => b[1] - a[1]).slice(0, 6) : []; const mx = tx.length ? Math.max(45, tx[0][1]) : 45;
      h += `<div class="card" style="margin-top:12px"><h3>Takım antrenmanından birikim</h3><p class="mu sm" style="margin:4px 0 10px">Son haftalarda takım antrenmanında en çok çalıştığı özellikler. Gelişim bu özelliklere yönelir; çizgiyi geçen özellikler potansiyel sınırı içinde ayrıca artabilir.</p>${tx.length ? tx.map(([k, v]) => `<div class="tr-ef"><span class="sm">${esc(DB.LABEL[k] || k)}</span><span class="tr-eb" style="position:relative"><i style="width:${Math.min(100, v / mx * 100)}%;background:${v >= 45 ? 'var(--gold)' : 'var(--info)'}"></i></span><b class="xs ${v >= 45 ? '' : 'mu'}" style="${v >= 45 ? 'color:var(--goldT,var(--gold))' : ''}">${v >= 45 ? 'Hazır' : Math.round(v / 45 * 100) + '%'}</b></div>`).join('') : '<div class="mu sm">Henüz birikim yok. Antrenman takviminden seans planla.</div>'}</div>`; }
    if (p.devLog && p.devLog.length) h += `<div class="sec"><h2>Gelişim geçmişi</h2></div><div class="card flat list">${p.devLog.slice(-8).reverse().map(x => `<div class="li"><span class="grow sm">${shortD(x.d)}</span><span class="num" style="color:${x.v > 0 ? 'var(--win)' : 'var(--loss)'}">${x.v > 0 ? '+' : ''}${x.v}</span></div>`).join('')}</div>`;
  }
  return h;
});
function potRange(p, kn) { const v = ptl(p); const w = Math.round(2 + (100 - (kn == null ? 50 : kn)) / 7); const off = p.id % (w + 1); const lo = Math.max(rt(p), v - off), hi = Math.min(99, v - off + w); return lo === hi ? String(lo) : lo + '–' + hi; }
function curRange(p, kn) { const v = rt(p); const w = Math.round((100 - kn) / 12); const off = (p.id >> 2) % (w + 1); return w ? (v - off) + '–' + (v - off + w) : String(v); }
function pfSide(p, own, kn) {
  const S = Game.S; const out = [];
  if (own) {
    out.push(`<div class="pf-kp"><span>Kondisyon</span><b class="num" style="color:${UI.condCol(p.cond)}">%${Math.round(p.cond)}</b><i class="pf-b"><em style="width:${p.cond}%;background:${UI.condCol(p.cond)}"></em></i></div>`);
    out.push(`<div class="pf-kp"><span>Moral</span><b style="color:${moodCol(p.morale)}">${moodTxt(p.morale)}</b><i class="pf-b"><em style="width:${p.morale}%;background:${moodCol(p.morale)}"></em></i></div>`);
  }
  const fm = (p.form || []).slice(-6);
  out.push(`<div class="pf-kp"><span>Form</span><b class="num">${p.formAvg ? p.formAvg.toFixed(2) : '–'}</b>${fm.length ? `<span class="pf-fm">${fm.map(r => `<i title="${r}" style="height:${Math.max(12, (r - 4) / 6 * 100)}%;background:${r >= 7.5 ? 'var(--win)' : r >= 6.6 ? '#A6D66B' : r >= 6 ? 'var(--warn)' : 'var(--loss)'}"></i>`).join('')}</span>` : '<span class="mu xs">Maç yok</span>'}</div>`);
  const cs = Object.values(p.cs || {}).reduce((a, x) => ({ apps: a.apps + x.apps, goals: a.goals + x.goals, ast: a.ast + x.ast }), { apps: 0, goals: 0, ast: 0 });
  out.push(`<div class="pf-kp"><span>Bu sezon</span><b class="num">${cs.apps}<small> maç</small> ${cs.goals}<small> gol</small> ${cs.ast}<small> asist</small></b></div>`);
  let roles = '';
  if (kn >= 60 && Game.roleStars && E.ROLES) {
    const GP = { GK: 'GK', CB: 'CB', FB: p.pos === 'RB' ? 'RB' : 'LB', DM: 'DM', CM: 'CM', AM: 'AM', WM: p.pos === 'RM' ? 'RM' : 'LM', W: p.pos === 'RW' ? 'RW' : 'LW', ST: 'ST' };
    const ls = Object.entries(E.ROLES).flatMap(([g, l]) => { const code = GP[g]; return DB.posFit(p, code) < 0.75 ? [] : l.map(r => [r, Game.roleStars(p, r.id, code), code]); }).sort((a, b) => b[1] - a[1]).slice(0, 3);
    if (ls.length) roles = `<div class="pf-roles"><span>En uygun roller</span>${ls.map(([r, st, code]) => `<div title="${esc(r.d)}">${posB(code)}<b class="grow ell">${esc(r.n)}</b>${UI.starsH(st)}</div>`).join('')}</div>`;
  }
  return `<div class="pf-side"><div class="pf-kps">${out.join('')}</div>${roles}</div>`;
}
const PM_GRP = { GK: 'GK', CB: 'CB', LB: 'FB', RB: 'FB', DM: 'DM', CM: 'CM', AM: 'AM', LM: 'WM', RM: 'WM', LW: 'W', RW: 'W', ST: 'ST' };
function pmRoles(p, code) {
  const g = PM_GRP[code]; const f = DB.posFit(p, code); const list = (E.ROLES[g] || []).map(r => [r, Game.roleStars(p, r.id, code)]).sort((a, b) => b[1] - a[1]);
  const fitTxt = f >= 0.95 ? 'Doğal mevkisi' : f >= 0.8 ? 'Rahat oynar' : f >= 0.6 ? 'Oynayabilir' : 'Uygun değil';
  return `<div class="pm-hd"><span class="posb pos-${UI.posGrp(code)}">${UI.POS_TR[code]}</span><b>${esc(UI.POS_LONG[code] || code)}</b><span class="pm-fit" style="--fc:${f >= 0.95 ? 'var(--win)' : f >= 0.8 ? '#A6D66B' : f >= 0.6 ? 'var(--warn)' : 'var(--loss)'}">${fitTxt} · %${Math.round(f * 100)}</span></div>
    <div class="pm-list">${list.map(([r, st], i) => `<div class="pm-r${i === 0 ? ' best' : ''}" title="${esc(r.d)}"><div class="grow" style="min-width:0"><b class="ell" style="display:block">${esc(r.n)}</b><span class="mu xs pm-d">${esc(r.d)}</span></div>${UI.starsH(st)}</div>`).join('')}</div>`;
}
function posMap(p) {
  const pts = { GK: [50, 92], CB: [50, 76], LB: [14, 68], RB: [86, 68], DM: [50, 60], CM: [50, 46], LM: [14, 44], RM: [86, 44], AM: [50, 30], LW: [16, 22], RW: [84, 22], ST: [50, 12] };
  const sel = UI.st.pmPos && pts[UI.st.pmPos] && UI.st.pmPid === p.id ? UI.st.pmPos : (pts[p.pos] ? p.pos : 'CM');
  const chip = ([k, [x, y]]) => { const f = DB.posFit(p, k); const col = f >= 0.95 ? 'var(--win)' : f >= 0.8 ? '#A6D66B' : f >= 0.6 ? 'var(--warn)' : 'rgba(0,0,0,.3)';
    const best = f >= 0.6 ? Math.max(...(E.ROLES[PM_GRP[k]] || []).map(r => Game.roleStars(p, r.id, k))) : 0;
    return `<button class="pm-c${k === sel ? ' on' : ''}" data-act="pmpos" data-c="${k}" style="left:${x}%;top:${y}%;--pc:${col};color:${f >= 0.6 ? '#0B1520' : 'rgba(255,255,255,.55)'}"><b>${UI.POS_TR[k]}</b>${best ? `<i>${best.toFixed(1).replace('.0', '')}★</i>` : ''}</button>`; };
  return `<div class="pm"><div class="pitchv pm-p">${pitchLines()}${Object.entries(pts).map(chip).join('')}</div><div class="pm-side nolk" id="pmRoles">${pmRoles(p, sel)}</div></div>`;
}
UI.act('pmpos', (d, el) => { const pid = UI.st.pmPidCur; const p = Game.P(pid); if (!p) return; UI.st.pmPos = d.c; UI.st.pmPid = pid; const box = document.getElementById('pmRoles'); if (box) box.innerHTML = pmRoles(p, d.c); document.querySelectorAll('.pm-c').forEach(b => b.classList.toggle('on', b.dataset.c === d.c)); });
function radar(p) {
  const ax = p.pos === 'GK' ? [['Refleks', ['ref']], ['Hava', ['aer', 'cmd']], ['Bire bir', ['oo']], ['Dağıtım', ['kic', 'pas']], ['Zihinsel', ['cnc', 'pos', 'dec']], ['Fizik', ['agi', 'jmp']]]
    : [['Hücum', ['fin', 'otb', 'cmp']], ['Teknik', ['tec', 'dri', 'fir']], ['Yaratıcılık', ['pas', 'vis', 'fla']], ['Savunma', ['mar', 'tck', 'pos']], ['Fizik', ['pac', 'acc', 'str', 'sta']], ['Hava', ['hea', 'jmp']]];
  const n = ax.length, R = 80, cx = 110, cy = 100;
  const pt = (i, r) => [cx + Math.sin(i / n * Math.PI * 2) * r, cy - Math.cos(i / n * Math.PI * 2) * r];
  const vals = ax.map(([, ks]) => ks.reduce((s, k) => s + p.a[k], 0) / ks.length / 20);
  const ring = f => ax.map((_, i) => pt(i, R * f).join(',')).join(' ');
  return `<svg class="radar" viewBox="0 0 220 200">${[0.25, 0.5, 0.75, 1].map(f => `<polygon points="${ring(f)}" fill="none" stroke="rgba(255,255,255,.08)"/>`).join('')}
    <polygon points="${vals.map((v, i) => pt(i, R * v).join(',')).join(' ')}" fill="color-mix(in srgb, var(--club) 45%, transparent)" stroke="var(--gold)" stroke-width="2"/>
    ${ax.map(([n2], i) => { const [x, y] = pt(i, R + 14); return `<text x="${x}" y="${y + 4}" text-anchor="middle" fill="#B9C6D1" font-size="11" font-family="Outfit">${n2}</text>`; }).join('')}</svg>`;
}
function pitchLines(vertical) { return `<svg class="lines" viewBox="0 0 68 100" preserveAspectRatio="none" fill="none" stroke="rgba(255,255,255,.55)" stroke-width=".3" vector-effect="non-scaling-stroke"><rect x="2" y="2" width="64" height="96"/><line x1="2" y1="50" x2="66" y2="50"/><circle cx="34" cy="50" r="7.2"/><rect x="14.5" y="2" width="39" height="14.5"/><rect x="24.6" y="2" width="18.8" height="5"/><path d="M27.5 16.5 A7.2 5.2 0 0 0 40.5 16.5"/><rect x="14.5" y="83.5" width="39" height="14.5"/><rect x="24.6" y="93" width="18.8" height="5"/><path d="M27.5 83.5 A7.2 5.2 0 0 1 40.5 83.5"/><g fill="rgba(255,255,255,.6)" stroke="none"><circle cx="34" cy="50" r=".6"/><circle cx="34" cy="11.5" r=".5"/><circle cx="34" cy="88.5" r=".5"/></g><path d="M2 3.4 A1.4 1.4 0 0 0 3.4 2 M64.6 2 A1.4 1.4 0 0 0 66 3.4 M2 96.6 A1.4 1.4 0 0 1 3.4 98 M64.6 98 A1.4 1.4 0 0 1 66 96.6"/></svg>`; }
UI.pitchLines = pitchLines;
UI.jersey = (n, gk) => `<span class="jer${gk ? ' gk' : ''}"><svg viewBox="0 0 44 44" aria-hidden="true"><path class="b" d="M15 4.5 8.5 7 2.5 14l5 6.2 3.8-2.6V39.5h21.4V17.6l3.8 2.6 5-6.2-6-7L29 4.5c-1.4 3-4 4.6-7 4.6s-5.6-1.6-7-4.6Z"/><path class="t" d="M15 4.5c1.4 3 4 4.6 7 4.6s5.6-1.6 7-4.6" fill="none"/></svg><b>${n}</b></span>`;
const shortList = id => { const S = Game.S; S.shortlist = S.shortlist || []; const i = S.shortlist.indexOf(id); if (i >= 0) S.shortlist.splice(i, 1); else S.shortlist.push(id); };
UI.act('short', d => { shortList(+d.id); UI.toast((Game.S.shortlist.includes(+d.id) ? 'Takip listesine eklendi.' : 'Takip listesinden çıkarıldı.')); UI.render(); });
UI.act('indf', d => { const S = Game.S; S.train.ind[+d.id] = Object.assign(S.train.ind[+d.id] || {}, { f: d.v }); UI.render(); });
UI.act('indp', d => { const S = Game.S; S.train.ind[+d.id] = Object.assign(S.train.ind[+d.id] || {}, { pos: d.v || null }); UI.render(); });
UI.act('talk', d => {
  const p = Game.P(+d.id); const last = p.lastTalk && Math.round((new Date(Game.S.date) - new Date(p.lastTalk)) / 864e5) < 7;
  const opts = [['praise', 'Formunu öv', 'Son maçlardaki performansını takdir et.'], ['crit', 'Formunu eleştir', 'Daha iyisini yapması gerektiğini söyle.'], ['more', 'Daha fazlasını bekle', 'Ondan beklentinin yüksek olduğunu anlat.'], ['promise', 'Forma sözü ver', 'Önümüzdeki haftalarda daha çok süre alacak. Tutulmazsa güven kaybolur.'], ['calm', 'Geleceği hakkında konuş', 'Kulüpteki geleceğine dair içini rahatlat.']];
  const pn = UI.sheet(`<div class="row" style="margin-bottom:12px">${face(p, 48)}<div><h2>${esc(p.name)} ile konuş</h2><div class="mu sm">${moodTxt(p.morale)} · ${esc(DB.persoText(p.ps))}</div></div></div>
    ${last ? `<p class="pill red" style="margin-bottom:10px">Bu hafta zaten konuştunuz. Sık konuşmak etkiyi azaltır.</p>` : ''}
    <div class="talk">${opts.map(([k, n, ds]) => `<button data-k="${k}"><b>${n}</b><div class="mu xs">${ds}</div></button>`).join('')}</div>`);
  pn.querySelectorAll('.talk button').forEach(b => b.onclick = () => { const r = Game.playerTalk(p.id, b.dataset.k); if (last) p.talkBoost = Math.round(p.talkBoost * 0.5); UI.closeSheet(); UI.toast(`${esc(p.name)}: ${r.txt}`, 4200); UI.render(); });
});
UI.act('renew', d => {
  const p = Game.P(+d.id); const S = Game.S; const dem = Game.wageDemand(p, S.club, S.status[p.id]);
  const pn = UI.sheet(`<h2>Sözleşme: ${esc(p.name)}</h2><p class="tx2">Mevcut: ${money(p.wage)}/hafta, ${p.contract} yazına kadar. Menajerinin beklentisi yaklaşık <b>${money(dem)}</b>/hafta.</p>
    <div class="field"><label>Haftalık maaş (€)</label><input class="inp" id="rw" type="number" step="50" value="${dem}"></div>
    <div class="field"><label>Süre</label><div class="chips" id="ry">${[1, 2, 3, 4, 5].map(y => `<button class="chip ${y === 3 ? 'on' : ''}" data-y="${y}">${y} yıl</button>`).join('')}</div></div>
    <button class="btn pri wide" id="rgo">Teklif et</button>`);
  let yrs = 3; pn.querySelectorAll('#ry .chip').forEach(b => b.onclick = () => { yrs = +b.dataset.y; pn.querySelectorAll('#ry .chip').forEach(x => x.classList.toggle('on', x === b)); });
  pn.querySelector('#rgo').onclick = () => { const r = Game.renewContract(p.id, +pn.querySelector('#rw').value, yrs); UI.toast(r.msg, 4200); if (r.ok) { UI.closeSheet(); UI.render(); } };
});
UI.act('pstatus', d => {
  const p = Game.P(+d.id); const S = Game.S;
  const pn = UI.sheet(`<h2>Takımdaki rolü</h2><p class="mu sm">Oyuncu, rolüne göre forma süresi bekler. Beklentisinin altındaki rol moralini düşürür.</p><div class="choice">${Game.STATUS.map(s => `<button class="${S.status[p.id] === s.k ? 'on' : ''}" data-k="${s.k}"><span>${s.n}</span><span class="mu xs">Maçların ~%${Math.round(s.share * 100)}'inde oynamayı bekler</span></button>`).join('')}</div>`);
  pn.querySelectorAll('.choice button').forEach(b => b.onclick = () => { const old = S.status[p.id]; S.status[p.id] = b.dataset.k; const ord = ['young', 'sub', 'rot', 'key', 'star']; const dv = ord.indexOf(b.dataset.k) - ord.indexOf(old); p.morale = clamp(p.morale + dv * 5, 0, 100); if (dv < 0) p.talkBoost = (p.talkBoost || 0) - 6; UI.closeSheet(); UI.toast(dv < 0 ? `${esc(p.name)} yeni rolünden rahatsız oldu.` : dv > 0 ? `${esc(p.name)} yeni rolüne sevindi.` : 'Rol güncellendi.'); UI.render(); });
});
UI.act('pmore', d => {
  const p = Game.P(+d.id); const S = Game.S;
  const pn = UI.sheet(`<h2>${esc(p.name)}</h2><div class="card flat list" style="margin-top:12px">
    <button class="li" data-k="cap">${ic('star')}<span class="grow">${S.captain === p.id ? 'Kaptanlıktan al' : 'Kaptan yap'}</span></button>
    <button class="li" data-k="list">${ic('transfer')}<span class="grow">${p.listed ? 'Transfer listesinden çıkar' : 'Transfer listesine koy'}</span></button>
    <button class="li" data-k="loan">${ic('swap')}<span class="grow">${p.loanListed ? 'Kiralık listesinden çıkar' : 'Kiralık listesine koy'}</span></button>
    <button class="li" data-k="rel" style="color:var(--pr,#FF8A82)">${ic('x')}<span class="grow">Sözleşmesini feshet (${money(Game.releaseCost(p))} tazminat)</span></button></div>`);
  pn.querySelectorAll('[data-k]').forEach(b => b.onclick = () => { const k = b.dataset.k; UI.closeSheet();
    if (k === 'cap') { const old = S.captain; S.captain = S.captain === p.id ? null : p.id; if (old && old !== p.id) { const o = Game.P(old); if (o) { o.morale = clamp(o.morale - 8, 0, 100); } } p.morale = clamp(p.morale + (S.captain === p.id ? 8 : -10), 0, 100); UI.toast(S.captain === p.id ? `${esc(p.name)} artık takım kaptanı.` : 'Kaptanlık kaldırıldı.'); }
    else if (k === 'rel') { UI.confirm('Sözleşme feshi', `${esc(p.name)} serbest kalacak ve ${money(Game.releaseCost(p))} tazminat ödenecek.`, 'Feshet', () => { UI.toast(Game.releasePlayer(p.id), 4000); UI.back(); }, true); return; }
    else UI.toast(Game.setListed(p.id, k), 4000);
    UI.render(); });
});

// ---------------- taktik ----------------
const FORM_DESC = { '4-2-3-1': 'Çift pivot, üç ofansif orta saha. Dengeli ve esnek.', '4-3-3': 'Kanat forvetleri ve üçlü orta saha. Baskı ve genişlik.', '4-4-2': 'İki forvet, iki çizgi. Basit ve sağlam.', '4-1-4-1': 'Tek pivot, kalabalık orta saha. Kompakt.', '4-4-1-1': 'Forvet arkasında gizli forvet.', '4-3-1-2': 'Elmas orta saha, iki forvet. Merkez güçlü, kanatlar bekte.', '4-2-2-2': 'Kutu orta saha, iki forvet. Merkezde sayısal üstünlük.', '4-3-2-1': 'Noel ağacı: iki gölge forvet.', '3-5-2': 'Üç stoper, kanat bekler, iki forvet.', '3-4-3': 'Üç stoper, geniş hücum hattı.', '3-4-2-1': 'Üç stoper, iki on numara.', '5-3-2': 'Derin beşli savunma, kontra.', '5-4-1': 'Otobüsü park et.', '3-4-1-2': 'Üç stoper, bir on numara, iki forvet.', '4-5-1': 'Kalabalık orta saha, tek forvet.', '4-2-4': 'Dört forvet, çok riskli.' };
function formSvg(f) { const sl = E.FORMATIONS[f]; return `<svg viewBox="0 0 68 96"><rect x="1" y="1" width="66" height="94" rx="4" fill="#1B5E3F" stroke="rgba(255,255,255,.3)"/>${sl.map(s => { const [x, y] = E.slotBase(f, s); return `<circle cx="${y}" cy="${96 - x * 0.86 - 2}" r="3.6" fill="${s === 'GK' ? '#F4C542' : '#EEF2F5'}"/>`; }).join('')}</svg>`; }
UI.formSvg = formSvg;
function slotXY(f, s) { const [x, y] = E.slotBase(f, s); return [y / 68 * 100, 100 - (UI.rowMap ? UI.rowMap(x) : x / 92 * 100) + 2]; }
UI.screen('tactics', function () {
  const S = Game.S; if (!S.club) return UI.ph('Taktik', '', false) + `<div class="empty">Bir kulübünüz yok.</div>`;
  const [t, cur] = UI.tabs('tacT', [['xi', 'Diziliş ve kadro'], ['team', 'Takım talimatları'], ['sp', 'Duran toplar'], ['fam', 'Uyum']]);
  const tac = S.tactic; const fam = Game.familiarity();
  let h = UI.ph('Taktik', `${tac.formation} · ${['Çok defansif', 'Defansif', 'Dengeli', 'Hücum', 'Çok hücum'][tac.mentality]} · Taktik uyumu %${Math.round(fam.overall * 100)}`, false) + t;
  if (cur === 'xi') {
    const xi = Game.myXI(); const bench = Game.myBench(); const sel = UI.st.slot;
    const slots = E.FORMATIONS[tac.formation];
    h += `<div class="grid2"><div><div class="row" style="margin-bottom:10px"><button class="btn sm" data-act="formpick">${ic('tactic')} ${tac.formation}</button><button class="btn sm" data-act="autoxi">En iyi 11</button><div class="grow"></div><span class="mu xs">Oyuncuya dokun: rol ve talimat</span></div>
      <div class="pitchv">${pitchLines()}${slots.map((s, i) => { const p = xi[i]; const [x, y] = slotXY(tac.formation, s); const role = E.roleOf(s, (tac.slots[i] || {}).role); const fit = p ? DB.posFit(p, E.SLOT_POS[s]) : 0;
        return `<button class="slot ${sel === i ? 'sel' : ''} ${p ? '' : 'empty'}" style="left:${x}%;top:${y}%" data-act="slot" data-i="${i}">${UI.jersey(p ? (p.num || i + 1) : '+', s === 'GK')}${p ? `<span class="fit" style="background:${fit >= 0.95 ? 'var(--win)' : fit >= 0.8 ? '#A6D66B' : fit >= 0.6 ? 'var(--warn)' : 'var(--loss)'}"></span>` : ''}<span class="lb">${p ? esc(Game.shortN(p.name)) : 'Boş'}</span><span class="rl">${esc(role.n)}</span></button>`; }).join('')}</div></div>
      <div><div class="sec" style="margin-top:0"><h2>Yedekler</h2><span class="mu sm">${bench.length}/9</span></div><div class="card flat list">${bench.map(p => `<button class="li" data-act="benchp" data-id="${p.id}">${posB(p.pos)}${face(p, 30)}<span class="grow ell">${esc(p.name)}</span><span class="num xs" style="color:${condCol(p.cond)}">%${Math.round(p.cond)}</span>${ovr(p)}</button>`).join('')}</div>
      <div class="sec"><h2>Kadro dışı</h2></div><div class="card flat list">${Game.squad(S.club).filter(p => !xi.includes(p) && !bench.includes(p)).sort((a, b) => b.ca - a.ca).map(p => `<button class="li" data-act="benchp" data-id="${p.id}" style="opacity:${Game.avail(p) ? 1 : .55}">${posB(p.pos)}${face(p, 30)}<span class="grow ell">${esc(p.name)}</span>${p.inj ? `<span class="tag inj">${p.inj}g</span>` : p.ban ? `<span class="tag ban">Ceza</span>` : `<span class="num xs" style="color:${condCol(p.cond)}">%${Math.round(p.cond)}</span>`}${ovr(p)}</button>`).join('')}</div></div></div>`;
  } else if (cur === 'team') {
    h += `<div class="grid2"><div class="card"><h3>Oyun anlayışı</h3><div class="opt">${optRow('mentality', 'Mentalite', 'Takımın genel risk iştahı', [[0, 'Çok def.'], [1, 'Defansif'], [2, 'Dengeli'], [3, 'Hücum'], [4, 'Çok hücum']])}</div></div>
      <div class="card"><h3>Topla oynarken</h3><div class="opt">
        ${optRow('passing', 'Pas mesafesi', 'Kısa pas topa sahip olmayı, direkt oyun hızlı ilerlemeyi getirir', [[0, 'Kısa'], [1, 'Karışık'], [2, 'Direkt']])}
        ${optRow('tempo', 'Tempo', 'Yüksek tempo daha çok pozisyon ama daha çok top kaybı', [[0, 'Yavaş'], [1, 'Normal'], [2, 'Yüksek']])}
        ${optRow('width', 'Hücum genişliği', '', [[0, 'Dar'], [1, 'Normal'], [2, 'Geniş']])}
        ${optRow('focus', 'Hücum yönü', '', [['mixed', 'Karışık'], ['left', 'Sol'], ['center', 'Merkez'], ['right', 'Sağ']])}
        ${optRow('approach', 'Son bölge', '', [['mixed', 'Karışık'], ['workBox', 'Ceza sahasına kadar işle'], ['shootSight', 'Gördüğün yerden vur']])}
        ${optRow('crossFreq', 'Orta sıklığı', '', [[0, 'Az'], [1, 'Normal'], [2, 'Sık']])}
        ${optRow('crossStyle', 'Orta tipi', '', [['mixed', 'Karışık'], ['early', 'Erken'], ['low', 'Yerden'], ['high', 'Havadan']])}
        ${optRow('gkDist', 'Kaleci oyun kurulumu', '', [['mixed', 'Karışık'], ['short', 'Kısa'], ['long', 'Uzun']])}</div></div>
      <div class="card"><h3>Geçişler</h3><div class="opt">${togRow('counterPress', 'Top kaybında anında bas', 'Gegenpress: kaybettiğin topu hemen geri kazanmaya çalış')}${togRow('regroup', 'Top kaybında yerleş', 'Önce savunma şeklini al')}${togRow('counter', 'Top kazanınca kontra', 'Hızla rakip kaleye yönel')}</div></div>
      <div class="card"><h3>Topsuz oyun</h3><div class="opt">
        ${optRow('lineHeight', 'Savunma hattı', 'Yüksek hat alanı daraltır, arkası boş kalır', [[0, 'Derin'], [1, 'Normal'], [2, 'Yüksek']])}
        ${optRow('engagement', 'Baskı çizgisi', 'Rakibi nerede karşılayacaksın', [[0, 'Kendi yarı'], [1, 'Orta'], [2, 'Önde']])}
        ${optRow('pressing', 'Pres yoğunluğu', 'Yoğun pres kondisyonu hızla tüketir', [[0, 'Az'], [1, 'Normal'], [2, 'Yoğun']])}
        ${optRow('tackling', 'Müdahale', 'Sert müdahale kart ve faul riskini artırır', [[0, 'Yumuşak'], [1, 'Normal'], [2, 'Sert']])}
        ${optRow('timeWasting', 'Zaman geçirme', 'Önde olunca', [[0, 'Yok'], [1, 'Bazen'], [2, 'Sık']])}
        ${togRow('offsideTrap', 'Ofsayt taktiği', 'Hat birlikte çıkar')}${togRow('tightMark', 'Adam adama sıkı markaj', '')}${togRow('preventCrosses', 'Ortaları engelle', 'Bekler kanatta erken çıkar')}</div></div></div>`;
  } else h += UI.tacLegacy(cur);
  UI.after = () => document.querySelectorAll('select[data-sp]').forEach(sel => sel.onchange = () => { setTac(t => { t.sp[sel.dataset.sp] = sel.value ? +sel.value : null; }); });
  return h;
});
UI.tacLegacy = function (cur) {
  const S = Game.S, tac = S.tactic, fam = Game.familiarity(); let h = '';
  if (cur === 'sp') {
    const sp = tac.sp; const xi = Game.myXI().filter(Boolean);
    const taker = (k, n) => `<div class="q"><div><div class="l">${n}</div></div><select class="inp" style="width:180px;height:38px" data-act="" data-sp="${k}"><option value="">Otomatik</option>${xi.map(p => `<option value="${p.id}" ${sp[k] === p.id ? 'selected' : ''}>${esc(Game.shortN(p.name))} (${p.a[k === 'penTaker' ? 'pen' : k === 'fkTaker' ? 'fk' : 'cor']})</option>`).join('')}</select></div>`;
    h += `<div class="grid2"><div class="card"><h3>Hücumda korner</h3><div class="opt">
      ${spRow('cornerTarget', 'Hedef bölge', [['mixed', 'Karışık'], ['near', 'Ön direk'], ['far', 'Arka direk'], ['spot', 'Penaltı noktası'], ['short', 'Kısa'], ['edge', 'Ceza yayı']])}
      ${spRow('cornerType', 'Vuruş tipi', [['in', 'İçe dönük'], ['out', 'Dışa dönük'], ['driven', 'Sert']])}
      ${spTog('screenGK', 'Kaleciyi perdele', 'Bir oyuncu kalecinin önünü kapatır')}${spTog('edge', 'Ceza yayında bekle', 'Seken topa vurmak için')}
      ${spRow('stayBack', 'Geride kalan oyuncu', [[1, '1'], [2, '2'], [3, '3'], [4, '4']])}</div></div>
      <div class="card"><h3>Frikik ve penaltı</h3><div class="opt">${spRow('fkPref', 'Kaleye yakın frikik', [['mixed', 'Karışık'], ['shoot', 'Direkt şut'], ['cross', 'Orta']])}
      ${taker('cornerTakerL', 'Sol korner')}${taker('cornerTakerR', 'Sağ korner')}${taker('fkTaker', 'Frikik')}${taker('penTaker', 'Penaltı')}</div></div>
      <div class="card"><h3>Savunmada duran top</h3><div class="opt">${spRow('defMark', 'Markaj', [['zonal', 'Alan'], ['man', 'Adam adama'], ['mixed', 'Karışık']])}
      ${spRow('posts', 'Direklere adam', [[0, 'Yok'], [1, 'Bir'], [2, 'İki']])}${spRow('upfield', 'Kontra için önde', [[0, 'Kimse'], [1, '1 oyuncu'], [2, '2 oyuncu']])}</div></div>
      <div class="card"><h3>Duran top uyumu</h3><p class="mu sm">Rutinler antrenmanda oturur. Değiştirdikçe uyum düşer; Duran top antrenmanı artırır.</p>${bar(fam.sp * 100, 'var(--gold)')}<div class="num" style="margin-top:6px">%${Math.round(fam.sp * 100)}</div></div></div>`;
  } else {
    h += `<div class="card"><p class="tx2" style="margin-top:0">Uyum, oyuncuların taktiği ne kadar iyi uyguladığını belirler: düşük uyumda paslar daha çok bozulur, pres dağınık olur, roller sahaya yansımaz. Antrenman ve maçlar uyumu artırır; talimat değiştirmek ilgili uyumu düşürür.</p>
      ${[['Diziliş (' + tac.formation + ')', fam.form], ['Topla oyun', fam.poss], ['Pres ve savunma', fam.press], ['Duran toplar', fam.sp]].map(([n, v]) => `<div class="row" style="padding:10px 0;border-top:1px solid var(--line)"><span class="grow">${n}</span><span style="width:50%">${bar(v * 100, v > 0.8 ? 'var(--win)' : v > 0.6 ? 'var(--warn)' : 'var(--loss)')}</span><b class="num" style="width:44px;text-align:right">%${Math.round(v * 100)}</b></div>`).join('')}
      <div class="sec"><h3>Diğer dizilişler</h3></div><div class="chips">${Object.entries(S.fam.form).filter(([f]) => f !== tac.formation).map(([f, v]) => `<span class="pill">${f} · %${Math.round(v * 100)}</span>`).join('') || '<span class="mu sm">Henüz başka diziliş çalışılmadı.</span>'}</div></div>`;
  }
  return h;
};
function spTakeBack(prev, S) { if (Game.spResp && Game.spResp() !== 'me' && JSON.stringify(prev.sp) !== JSON.stringify(S.tactic.sp)) { Game.setSpResp('me'); UI.toast('Duran topları artık sen yönetiyorsun.'); } }
function setTac(fn) { const S = Game.S; const prev = JSON.parse(JSON.stringify(S.tactic)); fn(S.tactic); spTakeBack(prev, S); Game.onTacticChange(prev, S.tactic); UI.render(); }
UI.setTac = setTac;
function optRow(k, n, d, opts) { const v = Game.S.tactic[k]; return `<div class="q" style="flex-wrap:wrap"><div style="min-width:120px"><div class="l">${n}</div>${d ? `<div class="d">${d}</div>` : ''}</div><div class="chips">${opts.map(([ov, on]) => `<button class="chip ${v === ov ? 'on' : ''}" data-act="topt" data-k="${k}" data-v="${ov}">${on}</button>`).join('')}</div></div>`; }
function togRow(k, n, d) { return `<div class="q"><div><div class="l">${n}</div>${d ? `<div class="d">${d}</div>` : ''}</div><button class="tog ${Game.S.tactic[k] ? 'on' : ''}" data-act="ttog" data-k="${k}" aria-label="${n}"></button></div>`; }
function spRow(k, n, opts) { const v = Game.S.tactic.sp[k]; return `<div class="q" style="flex-wrap:wrap"><div class="l">${n}</div><div class="chips">${opts.map(([ov, on]) => `<button class="chip ${v === ov ? 'on' : ''}" data-act="spopt" data-k="${k}" data-v="${ov}">${on}</button>`).join('')}</div></div>`; }
function spTog(k, n, d) { return `<div class="q"><div><div class="l">${n}</div><div class="d">${d}</div></div><button class="tog ${Game.S.tactic.sp[k] ? 'on' : ''}" data-act="sptog" data-k="${k}"></button></div>`; }
const parseV = v => /^-?\d+$/.test(v) ? +v : v;
UI.act('topt', d => setTac(t => t[d.k] = parseV(d.v)));
UI.act('ttog', d => setTac(t => t[d.k] = !t[d.k]));
UI.act('spopt', d => setTac(t => t.sp[d.k] = parseV(d.v)));
UI.act('sptog', d => setTac(t => t.sp[d.k] = !t.sp[d.k]));
UI.act('autoxi', () => { const S = Game.S; S.lineup = Game.pickXI(Game.squad(S.club), S.tactic.formation).map(p => p && p.id); S.bench = null; UI.render(); UI.toast('En güçlü 11 seçildi.'); });
UI.changeFormation = changeFormation;
UI.act('formpick', () => {
  const S = Game.S;
  const pn = UI.sheet(`<h2 style="margin-bottom:12px">Diziliş</h2><div class="formgrid">${Object.keys(E.FORMATIONS).map(f => `<button class="fcard ${S.tactic.formation === f ? 'on' : ''}" data-f="${f}">${formSvg(f)}<b>${f}</b><span>%${Math.round((S.fam.form[f] || 0.35) * 100)} uyum</span></button>`).join('')}</div><p class="mu sm" id="fdesc" style="margin-top:12px">${FORM_DESC[S.tactic.formation] || ''}</p>`);
  pn.querySelectorAll('.fcard').forEach(b => b.onclick = () => { const f = b.dataset.f; UI.closeSheet(); changeFormation(f); });
});
function changeFormation(f, quiet) {
  // Diziliş değişince aynı 11 korunur: aynı mevkideki oyuncu aynı mevkiye geçer, kalanlar en uygun boş yere yerleşir.
  // Yedeklerden kimse kendiliğinden ilk 11'e girmez; "En iyi 11" ayrı bir komut.
  const S = Game.S; const oldF = S.tactic.formation; const cur = Game.myXI(); const oldSlots = E.FORMATIONS[oldF] || [];
  { const prev = JSON.parse(JSON.stringify(S.tactic)); S.tactic.formation = f; S.tactic.slots = []; spTakeBack(prev, S); Game.onTacticChange(prev, S.tactic); }
  const ns = E.FORMATIONS[f]; const res = new Array(11).fill(null); const used = new Set();
  ns.forEach((sl, i) => { const code = E.SLOT_POS[sl]; const j = cur.findIndex((p, k) => p && !used.has(p.id) && E.SLOT_POS[oldSlots[k]] === code); if (j >= 0) { res[i] = cur[j]; used.add(cur[j].id); } });
  const rest = cur.filter(p => p && !used.has(p.id));
  ns.forEach((sl, i) => { if (res[i] || !rest.length) return; const code = E.SLOT_POS[sl]; rest.sort((a, b) => b.ca * DB.posFit(b, code) - a.ca * DB.posFit(a, code)); res[i] = rest.shift(); });
  S.lineup = res.map(p => p ? p.id : null); UI.st.slot = null; if (!quiet) UI.render();
  UI.toast(`${f} dizilişine geçildi; ilk 11 korundu. Bu dizilişte uyum %${Math.round((S.fam.form[f] || 0.35) * 100)}.`);
}
// oyuncu talimatları: taktik ekranı ve maç içi aynı arayüzü kullanır
UI.insHtml = function (ins, g) {
  const tri = (k, n, a, b, dd) => `<div class="pi-q"><div><b>${n}</b>${dd ? `<small>${dd}</small>` : ''}</div><div class="pi-seg">${[[-1, a], [0, 'Normal'], [1, b]].map(([v, t]) => `<button class="${(ins[k] || 0) === v ? 'on' : ''}" data-ins="${k}" data-v="${v}">${t}</button>`).join('')}</div></div>`;
  const bool = (k, n, dd) => `<div class="pi-q"><div><b>${n}</b><small>${dd}</small></div><button class="tog ${ins[k] ? 'on' : ''}" data-insb="${k}"></button></div>`;
  const isFB = g === 'FB', isW = g === 'W' || g === 'WM', isGK = g === 'GK', isCB = g === 'CB';
  const nIns = Object.values(ins).filter(v => v && v !== 0).length;
  return isGK ? `<div class="pi-grp"><h4>Oyun kurulumu</h4>${tri('long', 'Dağıtım', 'Kısa', 'Uzun', 'Topu stoperlere mi, ileriye mi verir')}${tri('risky', 'Risk', 'Güvenli', 'Riskli')}</div>` : `
    <div class="pi-grp"><h4>Topla</h4>
      ${tri('shoot', 'Şut', 'Az', 'Çok', 'Uzaktan deneme sıklığı')}${tri('dribble', 'Çalım', 'Az', 'Çok', 'Adam eksiltme denemesi')}${tri('risky', 'Riskli pas', 'Az', 'Çok', 'Kilit pas arayışı, top kaybı riski')}
      ${tri('through', 'Ara pas', 'Az', 'Çok', 'Savunma arkasına top')}${tri('long', 'Pas mesafesi', 'Kısa', 'Uzun')}${tri('hold', 'Topu tutma', 'Hızlı oyna', 'Tut', 'Arkadaşları gelene kadar bekler')}
      ${!isCB ? tri('cross', 'Orta', 'Az', 'Çok') : ''}</div>
    <div class="pi-grp"><h4>Topsuz</h4>
      ${!isCB ? tri('fwd', 'Pozisyon', 'Geride kal', 'İleri çık') : ''}${!isCB ? bool('run', 'Arkaya koşu', 'Savunma arkasına sürekli koşar; ara pas hedefi olur') : ''}
      ${g !== 'CB' && g !== 'FB' ? bool('roam', 'Serbest dolaş', 'Pozisyon tutmaz, topu bulduğu yere gider') : ''}${isFB || g === 'DM' ? bool('stayBack', 'Geride kal', 'Hücuma katılmaz, savunma dengesini korur') : ''}
      ${isFB ? bool('inside', 'İçeri kat et', 'Topla oynarken orta sahaya girer, orta açmaz') + bool('overlap', 'Bindirme yap', 'Kanattan sürekli ileri çıkar') : ''}
      ${isW ? bool('cutIn', 'İçeri kat et', 'Ters ayağıyla içeri girip şut arar') + bool('byline', 'Çizgiye in', 'Çizgiye kadar gidip orta açar') + bool('wide', 'Geniş kal', 'Taç çizgisine yapışık') : ''}</div>
    <div class="pi-grp"><h4>Savunma</h4>${tri('press', 'Pres', 'Az', 'Çok', 'Fazla pres yorar, az pres boşluk bırakır')}${tri('tackle', 'Müdahale', 'Ayakta kal', 'Sert gir', 'Sert müdahale top kazandırır, kart riski artar')}</div>
    ${nIns ? `<button class="btn sm" data-insclr="1" style="margin-top:10px">Talimatları sıfırla</button>` : ''}`;
};
UI.insToggle = function (ins0, k) { const s2 = { ins: Object.assign({}, ins0, { [k]: !ins0[k] }) }; if (k === 'cutIn' && s2.ins.cutIn) s2.ins.byline = false; if (k === 'byline' && s2.ins.byline) s2.ins.cutIn = false; if (k === 'inside' && s2.ins.inside) s2.ins.overlap = false; if (k === 'overlap' && s2.ins.overlap) s2.ins.inside = false; if (k === 'stayBack' && s2.ins.stayBack) { s2.ins.overlap = false; s2.ins.run = false; }  return s2.ins; };
UI.act('slot', d => {
  const S = Game.S, i = +d.i; const f = S.tactic.formation; const slot = E.FORMATIONS[f][i]; const g = E.slotGroup(slot);
  const xi = Game.myXI(); const cur = xi[i]; const sl = S.tactic.slots[i] || (S.tactic.slots[i] = { role: E.DEFAULT_ROLE[g], ins: {} }); sl.ins = sl.ins || {};
  const code = E.SLOT_POS[slot]; const role = E.ROLES[g].find(r => r.id === sl.role) || E.ROLES[g][0];
  const RS = (p, rid) => Game.roleStars ? Game.roleStars(p, rid, code) : 0;
  const benchIds = new Set((Game.myBench ? Game.myBench(true) : []).filter(Boolean).map(p => p.id));
  const cands = Game.squad(S.club).filter(p => p !== cur).map(p => [p, RS(p, role.id)]).sort((a, b) => b[1] - a[1] || b[0].ca - a[0].ca).slice(0, 12);
  const ins = sl.ins; const UI_ = UI;
  const tri = (k, n, a, b, dd) => `<div class="pi-q"><div><b>${n}</b>${dd ? `<small>${dd}</small>` : ''}</div><div class="pi-seg">${[[-1, a], [0, 'Normal'], [1, b]].map(([v, t]) => `<button class="${(ins[k] || 0) === v ? 'on' : ''}" data-ins="${k}" data-v="${v}">${t}</button>`).join('')}</div></div>`;
  const bool = (k, n, dd) => `<div class="pi-q"><div><b>${n}</b><small>${dd}</small></div><button class="tog ${ins[k] ? 'on' : ''}" data-insb="${k}"></button></div>`;
  const isFB = g === 'FB', isW = g === 'W' || g === 'WM', isGK = g === 'GK', isCB = g === 'CB';
  const nIns = Object.values(ins).filter(v => v && v !== 0).length;
  const curH = cur ? `<div class="pi-top">${face(cur, 64)}<div class="grow" style="min-width:0"><div class="row" style="gap:8px"><span class="posb pos-${UI.posGrp(code)}">${UI.POS_TR[code]}</span><h2 class="ell" style="margin:0">${esc(cur.name)}</h2></div>
      <div class="mu sm">${Game.age(cur)} yaş · Doğal mevki ${UI.POS_TR[cur.pos]} · ${cur.foot === 'L' ? 'Sol' : cur.foot === 'B' ? 'İki' : 'Sağ'} ayak</div>
      <div class="pi-kp"><span>Kondisyon <b style="color:${UI.condCol ? UI.condCol(cur.cond) : 'inherit'}">%${Math.round(cur.cond)}</b></span><span>Moral <b>${UI.moodTxt ? UI.moodTxt(cur.morale) : Math.round(cur.morale)}</b></span><span>Rol uyumu ${UI.starsH(RS(cur, role.id))}</span></div></div>
      <button class="btn sm" data-pid="${cur.id}">Profili aç</button></div>` : `<div class="pi-top"><span class="posb pos-${UI.posGrp(code)}">${UI.POS_TR[code]}</span><h2 class="grow" style="margin:0">Boş mevki</h2></div>`;
  const [tb, tab] = UI.seg('piT', [['role', 'Rol'], ['ins', `Talimatlar${nIns ? ' (' + nIns + ')' : ''}`], ['alt', 'Alternatifler']], UI.tab.piT || 'role');
  let body = '';
  if (tab === 'role') body = `<div class="pi-roles">${E.ROLES[g].map(r => { const st = cur ? RS(cur, r.id) : 0; return `<button class="pi-role ${sl.role === r.id ? 'on' : ''}" data-role="${r.id}"><span class="grow"><b>${esc(r.n)}</b><small>${esc(r.d)}</small></span>${cur ? `<span class="pi-rs">${UI.starsH(st)}</span>` : ''}</button>`; }).join('')}</div>
    <p class="mu xs" style="margin:8px 2px 0">Yıldızlar oyuncunun özelliklerinin bu role ne kadar uyduğunu gösterir. Uymayan rol performansı düşürür.</p>`;
  else if (tab === 'ins') body = UI.insHtml(ins, g);
  else body = `<div class="card flat list">${cands.map(([p, st]) => { const fit = DB.posFit(p, code); const where = xi.includes(p) ? 'İlk 11' : benchIds.has(p.id) ? 'Yedek' : 'Kadro dışı';
    return `<div class="li pi-alt"><button class="row grow" data-swap="${p.id}" style="gap:10px;min-width:0;text-align:left">${posB(p.pos)}${face(p, 34)}<span class="grow" style="min-width:0"><b class="ell" style="display:block">${esc(p.name)}${!Game.avail(p) ? ' <span class="tag inj">' + (p.inj ? 'Sakat' : 'Cezalı') + '</span>' : ''}</b><span class="mu xs">${where} · ${Game.age(p)} yaş · Kondisyon %${Math.round(p.cond)} · <span style="color:${fit >= 0.95 ? '#7FE3AE' : fit >= 0.8 ? '#C8E68C' : fit >= 0.6 ? '#FFB866' : '#FF8A82'}">${fit >= 0.95 ? 'Doğal' : fit >= 0.8 ? 'Uygun' : fit >= 0.6 ? 'Zorlanır' : 'Uygun değil'}</span></span></span>${UI.starsH(st)}</button><button class="btn sm" data-pid="${p.id}" title="Profili aç">Profil</button></div>`; }).join('')}</div>
    <p class="mu xs" style="margin:8px 2px 0">Sıralama ${esc(role.n)} rolüne uyuma göre. Oyuncuya dokununca bu mevkiye geçer.</p>`;
  const pn = UI.sheet(`<div class="pi">${curH}<div style="margin:12px 0">${tb}</div><div class="pi-role-now mu sm">Rol: <b class="tx2">${esc(role.n)}</b></div>${body}</div>`);
  UI.bind(pn);
  pn.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => { UI.tab.piT = b.dataset.tab; redraw(); });
  const redraw = () => { UI.closeSheet(); UI.render(); const b = document.querySelector(`[data-act="slot"][data-i="${i}"]`); if (b) b.click(); else UI.acts && 0; };
  pn.querySelectorAll('[data-role]').forEach(b => b.onclick = () => { setTacSilent(t => { t.slots[i] = Object.assign({}, sl, { role: b.dataset.role }); }); redraw(); });
  pn.querySelectorAll('[data-ins]').forEach(b => b.onclick = () => { setTacSilent(t => { const s2 = t.slots[i] = Object.assign({ ins: {} }, t.slots[i]); s2.ins = Object.assign({}, s2.ins, { [b.dataset.ins]: +b.dataset.v }); }); redraw(); });
  pn.querySelectorAll('[data-insclr]').forEach(b => b.onclick = () => { setTacSilent(t => { t.slots[i] = Object.assign({}, t.slots[i], { ins: {} }); }); redraw(); });
  pn.querySelectorAll('[data-insb]').forEach(b => b.onclick = () => { setTacSilent(t => { const s2 = t.slots[i] = Object.assign({ ins: {} }, t.slots[i]); const k = b.dataset.insb; s2.ins = UI.insToggle(s2.ins, k); }); redraw(); });
  pn.querySelectorAll('[data-swap]').forEach(b => b.onclick = () => { const pid = +b.dataset.swap; const lu = Game.myXI().map(p => p && p.id); const j = lu.indexOf(pid); if (j >= 0) lu[j] = cur ? cur.id : null; lu[i] = pid; S.lineup = lu; S.bench = (S.bench || []).filter(x => x !== pid); UI.closeSheet(); UI.render(); });
});
UI.actions = { slot: d => { const f = UI.st; UI.st.slot = d.i; } };
UI.actions.slot = d => { const b = document.querySelector(`[data-act="slot"][data-i="${d.i}"]`); if (b) b.click(); };
function setTacSilent(fn) { const S = Game.S; const prev = JSON.parse(JSON.stringify(S.tactic)); fn(S.tactic); Game.onTacticChange(prev, S.tactic); }
UI.act('benchp', d => {
  const S = Game.S; const p = Game.P(+d.id); const xi = Game.myXI(); const slots = E.FORMATIONS[S.tactic.formation];
  const pn = UI.sheet(`<div class="row" style="margin-bottom:12px">${face(p, 44)}<div class="grow"><h2>${esc(p.name)}</h2><div class="mu sm">${UI.POS_LONG[p.pos]} · Kondisyon %${Math.round(p.cond)}</div></div>${ovr(p)}</div><h3 style="margin-bottom:8px">Kimin yerine oynasın?</h3>
    <div class="card flat list">${xi.map((q, i) => { const fit = DB.posFit(p, E.SLOT_POS[slots[i]]); return `<button class="li" data-i="${i}"><span class="posb pos-${UI.posGrp(E.SLOT_POS[slots[i]])}">${UI.POS_TR[E.SLOT_POS[slots[i]]]}</span><span class="grow ell">${q ? esc(q.name) : 'Boş'}</span><span class="mu xs">Uyum %${Math.round(fit * 100)}</span></button>`; }).join('')}</div>
    <button class="btn wide" style="margin-top:10px" data-x="bench">${(S.bench || []).includes(p.id) ? 'Yedeklerden çıkar' : 'Yedeklere ekle'}</button><button class="btn wide ghost" style="margin-top:6px" data-pid="${p.id}">Profili aç</button>`);
  UI.bind(pn);
  pn.querySelectorAll('[data-i]').forEach(b => b.onclick = () => { const i = +b.dataset.i; const lu = xi.map(q => q && q.id); const out = lu[i]; lu[i] = p.id; S.lineup = lu; S.bench = (S.bench || []).filter(x => x !== p.id); if (out) S.bench.unshift(out); S.bench = S.bench.slice(0, 9); UI.closeSheet(); UI.render(); });
  pn.querySelector('[data-x=bench]').onclick = () => { S.bench = S.bench || []; if (S.bench.includes(p.id)) S.bench = S.bench.filter(x => x !== p.id); else { S.bench.unshift(p.id); S.bench = S.bench.slice(0, 9); } UI.closeSheet(); UI.render(); };
});

// ---------------- altyapı ----------------
UI.screen('youth', function () {
  const S = Game.S; if (!S.club) return UI.ph('Altyapı') + '<div class="empty">Bir kulübünüz yok.</div>';
  const ys = S.youth.slice().sort((a, b) => b.pa - a.pa);
  return UI.ph('Altyapı', `Tesis ${S.youthFac}/20 · Oyuncu bulma ağı ${S.youthRec}/20 · Her yıl 15 Mart'ta yeni grup gelir`) +
    `<div class="card"><p class="tx2" style="margin:0">Altyapı tesisi gençlerin gelişim hızını, oyuncu bulma ağı gelen grubun kalitesini belirler. Yetenekli gençleri A takıma alıp süre verirsen daha hızlı gelişirler. Tesisleri kulüp ekranından geliştirebilirsin.</p></div>
    <div class="sec"><h2>U19 kadrosu</h2><span class="mu sm">${ys.length} oyuncu</span></div>
    <div class="card flat list">${ys.map(p => `<button class="li" data-go="player" data-args='{"id":${p.id}}'>${posB(p.pos)}<span class="grow"><b>${esc(p.name)}</b>${p.gem ? ' <span class="pill gold">Cevher</span>' : ''}<div class="mu xs">${Game.age(p)} yaş · ${p.foot === 'L' ? 'Sol' : 'Sağ'} ayak · ${esc(DB.persoText(p.ps))}</div></span><span class="col" style="align-items:flex-end;gap:2px"><span class="xs mu">Pot.</span><b class="num" style="color:var(--goldT,var(--gold))">${ptl(p)}</b></span>${ovr(p)}</button>`).join('') || '<div class="empty">Altyapıda oyuncu yok. Yeni grup 15 Mart\'ta gelecek.</div>'}</div>`;
});
UI.act('ypromote', d => { Game.promoteYouth(+d.id); UI.toast('Oyuncu A takıma alındı.'); UI.back(); });
UI.act('yrelease', d => UI.confirm('Gençten vazgeç', 'Bu oyuncu altyapıdan gönderilecek.', 'Gönder', () => { Game.releaseYouth(+d.id); UI.back(); }, true));
})();
