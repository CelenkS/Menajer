/* Menajer — rekabet (lig, kupa, Avrupa), takvim, transfer, kulüp, rakip kulüp */
(function () {
'use strict';
const Game = window.Game, E = window.Engine, DB = window.DB, UI = window.UI;
const { esc, crest, face, posB, ovr, rt, ptl, bar, form, shortD, statusN, money, ic } = UI;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;

// ---------------- rekabet ----------------
UI.screen('comps', function () {
  const S = Game.S; const myLg = S.club ? Game.myClub().lg : 'TR1';
  const comp = UI.tab.comp || myLg;
  const myComps = S.club ? [...new Set(Game.allFixturesOf(S.club).map(m => m.comp))] : [myLg];
  const chips = myComps.map(c => `<button class="chip ${comp === c ? 'on' : ''}" data-tab="${c}" data-tabk="comp">${esc(Game.compName(c))}</button>`).join('') + `<button class="chip" data-act="pickcomp">Diğer ligler ve turnuvalar +</button>`;
  let h = UI.ph(esc(Game.compName(comp)), Game.L(comp) ? esc(Game.L(comp).country) : (S.cups[comp] && S.cups[comp].type === 'euro' ? 'Avrupa' : ''), false) + `<div class="chips" style="margin-bottom:12px">${chips}</div>`;
  if (Game.L(comp)) h += leagueView(comp); else if (S.cups[comp]) h += S.cups[comp].type === 'euro' ? euroView(comp) : cupView(comp);
  return h;
});
UI.act('pickcomp', () => {
  const S = Game.S, W = Game.W; const byC = {};
  for (const l of Object.values(W.leagues)) (byC[l.country] = byC[l.country] || []).push(l);
  const euro = ['CL', 'EL', 'ECL'];
  const pn = UI.sheet(`<h2 style="margin-bottom:12px">Turnuvalar</h2><div class="card flat list">${euro.map(k => `<button class="li" data-c="${k}">${ic('cup')}<span class="grow">${esc(S.cups[k].name)}</span></button>`).join('')}</div>
    ${Object.keys(byC).sort((a, b) => (b === 'Türkiye') - (a === 'Türkiye') || a.localeCompare(b, 'tr')).map(c => `<div class="sec" style="margin:14px 0 6px"><h3>${esc(c)}</h3></div><div class="card flat list">${byC[c].sort((a, b) => a.tier - b.tier).map(l => `<button class="li" data-c="${l.id}"><span class="grow">${esc(l.name)}</span><span class="mu xs">${l.clubs.length} takım</span></button>`).join('')}${S.cups['CUP_' + (byC[c].find(l => l.tier === 1) || {}).id] ? `<button class="li" data-c="CUP_${byC[c].find(l => l.tier === 1).id}">${ic('cup')}<span class="grow">${esc(S.cups['CUP_' + byC[c].find(l => l.tier === 1).id].name)}</span></button>` : ''}</div>`).join('')}`);
  pn.querySelectorAll('[data-c]').forEach(b => b.onclick = () => { UI.tab.comp = b.dataset.c; UI.closeSheet(); UI.render(); });
});
function leagueView(lid) {
  const S = Game.S; const [t, cur] = UI.tabs('lgT', [['tb', 'Puan durumu'], ['fx', 'Fikstür'], ['sc', 'Gol ve asist'], ['clubs', 'Kulüpler']]);
  let h = t;
  if (cur === 'tb') {
    const [s, mode] = UI.seg('lgMode', [['s', 'Kısa'], ['d', 'Detaylı'], ['f', 'Form']], 's');
    const tb = Game.table(lid); const zones = Game.zones(lid);
    const zc = { cl: 'var(--info)', eu: '#4FB6A8', up: 'var(--win)', up2: '#A6D66B', down: 'var(--loss)' };
    const zOf = i => { const z = zones.find(z => i + 1 >= z.from && i + 1 <= z.to); return z ? zc[z.k] : 'transparent'; };
    h += `<div style="margin-bottom:10px">${s}</div><div class="card flat"><table class="tb"><tr><th>#</th><th class="t">Takım</th><th>O</th>${mode === 'd' ? '<th>G</th><th>B</th><th>M</th><th>AG</th><th>YG</th>' : ''}${mode === 'f' ? '<th>Son 5</th>' : ''}<th>Av</th><th>P</th></tr>
      ${tb.map((r, i) => `<tr class="${r.id === S.club ? 'me' : ''}"><td class="pos" style="--z:${zOf(i)}">${i + 1}</td><td class="t"><button class="row" data-cid="${r.id}" style="gap:8px;max-width:100%">${crest(r.id, 22)}<span class="ell">${esc(Game.C(r.id).name)}</span></button></td><td>${r.p}</td>${mode === 'd' ? `<td>${r.w}</td><td>${r.d}</td><td>${r.l}</td><td>${r.gf}</td><td>${r.ga}</td>` : ''}${mode === 'f' ? `<td>${form(r.form.slice(-5))}</td>` : ''}<td>${r.gf - r.ga > 0 ? '+' : ''}${r.gf - r.ga}</td><td class="pts">${r.pts}</td></tr>`).join('')}</table></div>
      <div class="row wrap" style="gap:14px;margin-top:10px">${zones.map(z => `<span class="row xs mu" style="gap:6px"><i style="width:10px;height:10px;border-radius:3px;background:${zc[z.k]}"></i>${z.n}</span>`).join('')}</div>`;
  } else if (cur === 'fx') {
    const rounds = S.fixtures[lid] || []; let wk = UI.st['wk' + lid];
    if (wk == null) { wk = rounds.findIndex(r => r.some(m => m.hg == null)); if (wk < 0) wk = rounds.length - 1; }
    const r = rounds[wk] || [];
    h += `<div class="row" style="margin-bottom:10px"><button class="btn sm" data-act="wk" data-l="${lid}" data-v="${wk - 1}" ${wk <= 0 ? 'disabled' : ''}>${ic('back')}</button><div class="grow" style="text-align:center"><b>${wk + 1}. hafta</b><div class="mu xs">${r[0] ? UI.shortD(r[0].d) : ''}</div></div><button class="btn sm" data-act="wk" data-l="${lid}" data-v="${wk + 1}" ${wk >= rounds.length - 1 ? 'disabled' : ''} style="transform:scaleX(-1)">${ic('back')}</button></div>
      <div class="card flat list">${r.map(m => UI.fxRow(m)).join('')}</div>`;
  } else if (cur === 'sc') {
    const pl = []; for (const id of Game.L(lid).clubs) for (const p of Game.squad(id)) { const c = (p.cs || {})[lid]; if (c && (c.goals || c.ast)) pl.push([p, c]); }
    const g = pl.slice().sort((a, b) => b[1].goals - a[1].goals || a[1].apps - b[1].apps).slice(0, 20), a = pl.slice().sort((x, y) => y[1].ast - x[1].ast).slice(0, 10);
    h += `<div class="grid2"><div><div class="sec" style="margin-top:0"><h2>Gol krallığı</h2></div><div class="card flat list">${g.map(([p, c], i) => `<button class="li" data-pid="${p.id}"><b class="num" style="width:22px;color:var(--mu)">${i + 1}</b>${face(p, 32)}<span class="grow"><span class="ell" style="display:block">${esc(p.name)}</span><span class="mu xs">${esc(Game.C(p.club) ? Game.C(p.club).name : '')} · ${c.apps} maç</span></span><b class="num" style="font-size:20px">${c.goals}</b></button>`).join('') || '<div class="empty">Henüz gol yok.</div>'}</div></div>
      <div><div class="sec" style="margin-top:0"><h2>Asist</h2></div><div class="card flat list">${a.map(([p, c], i) => `<button class="li" data-pid="${p.id}"><b class="num" style="width:22px;color:var(--mu)">${i + 1}</b>${face(p, 32)}<span class="grow ell">${esc(p.name)}</span><b class="num" style="font-size:20px">${c.ast}</b></button>`).join('') || '<div class="empty">Henüz asist yok.</div>'}</div></div></div>`;
  } else {
    h += `<div class="card flat list">${Game.L(lid).clubs.map(id => Game.C(id)).sort((a, b) => b.rep - a.rep).map(c => { const m = Game.mgrOf(c.id); return `<button class="li" data-cid="${c.id}">${crest(c.id, 34)}<span class="grow"><b>${esc(c.name)}</b><div class="mu xs">${c.mgr === 'me' ? 'Siz' : m ? esc(m.name) + ' · ' + Game.STYLES[m.style].n : 'Teknik direktör yok'} · Başkan ${esc(c.chair.name)}</div></span><span class="num sm">${money(c.value)}</span></button>`; }).join('')}</div>`;
  }
  return h;
}
UI.act('wk', d => { UI.st['wk' + d.l] = +d.v; UI.render(); });
function cupView(id) {
  const S = Game.S, cup = S.cups[id];
  let h = `<div class="card" style="margin-bottom:12px"><div class="row"><span class="grow tx2 sm">Tek maç eleme. Beraberlikte 30 dakika uzatma, ardından penaltılar. Final tarafsız sahada.</span>${cup.winner ? `<span class="pill gold">${ic('cup')} ${esc(Game.C(cup.winner).name)}</span>` : ''}</div></div>`;
  const rounds = cup.rounds.slice().reverse();
  const nextD = cup.dates[cup.rounds.length];
  if (!cup.winner && nextD && cup.rounds.length) h += `<p class="mu sm">Sonraki tur kurası tur bitince çekilecek (${UI.shortD(nextD)}).</p>`;
  for (const r of rounds) {
    const ties = r.ties.filter(t => !t.bye); const byes = r.ties.filter(t => t.bye);
    h += `<div class="sec"><h2>${esc(r.n)}</h2><span class="mu sm">${UI.shortD(r.d)}</span></div><div class="card flat list">${ties.sort((a, b) => ((b.h === S.club || b.a === S.club) - (a.h === S.club || a.a === S.club))).map(t => UI.fxRow(t.m[0])).join('')}</div>${byes.length ? `<p class="mu xs">${byes.length} takım bu turu bay geçti.</p>` : ''}`;
  }
  return h;
}
function euroView(id) {
  const S = Game.S, cup = S.cups[id]; const [t, cur] = UI.tabs('euT', [['lp', 'Lig aşaması'], ['ko', 'Eleme turları'], ['fx', 'Maçlar']]);
  let h = t;
  if (cur === 'lp') {
    const tb = Game.euroTable(id);
    h += `<p class="mu sm" style="margin-top:0">İlk 8 doğrudan son 16'ya, 9–24 arası play-off'a kalır, 25–36 elenir. Lig aşamasında her galibiyet ${money(Game.EURO[cup.prizeK].prize.win)} prim.</p><div class="card flat"><table class="tb"><tr><th>#</th><th class="t">Takım</th><th>O</th><th>Av</th><th>P</th></tr>${tb.map((r, i) => `<tr class="${r.id === S.club ? 'me' : ''}"><td class="pos" style="--z:${i < 8 ? 'var(--win)' : i < 24 ? 'var(--warn)' : 'var(--loss)'}">${i + 1}</td><td class="t"><button class="row" data-cid="${r.id}" style="gap:8px">${crest(r.id, 22)}<span class="ell">${esc(Game.C(r.id).name)}</span></button></td><td>${r.p}</td><td>${r.gf - r.ga}</td><td class="pts">${r.pts}</td></tr>`).join('')}</table></div>`;
  } else if (cur === 'ko') {
    const ko = cup.rounds.slice(1).reverse();
    h += ko.map(r => `<div class="sec"><h2>${esc(r.n)}</h2></div><div class="card flat list">${r.ties.map(tt => tt.m.map(m => UI.fxRow(m)).join('') + (tt.w ? `<div class="mu xs" style="text-align:center;padding:0 0 8px">Tur atlayan: <b class="tx2">${esc(Game.C(tt.w).name)}</b></div>` : '')).join('')}</div>`).join('') || '<div class="empty">Eleme turları lig aşaması bitince başlayacak (Şubat).</div>';
    if (cup.winner) h = `<div class="card" style="text-align:center">${crest(cup.winner, 64)}<h2 style="margin-top:8px">${esc(Game.C(cup.winner).name)}</h2><div class="mu">${esc(cup.name)} şampiyonu</div></div>` + h;
  } else {
    const md = cup.rounds[0].md; let wk = UI.st['eu' + id]; if (wk == null) { wk = md.findIndex(r => r.some(m => m.hg == null)); if (wk < 0) wk = md.length - 1; }
    const r = md[wk] || [];
    h += `<div class="row" style="margin-bottom:10px"><button class="btn sm" data-act="euwk" data-l="${id}" data-v="${wk - 1}" ${wk <= 0 ? 'disabled' : ''}>${ic('back')}</button><div class="grow" style="text-align:center"><b>${wk + 1}. maç günü</b><div class="mu xs">${r[0] ? UI.shortD(r[0].d) : ''}</div></div><button class="btn sm" data-act="euwk" data-l="${id}" data-v="${wk + 1}" ${wk >= md.length - 1 ? 'disabled' : ''} style="transform:scaleX(-1)">${ic('back')}</button></div><div class="card flat list">${r.map(m => UI.fxRow(m)).join('')}</div>`;
  }
  return h;
}
UI.act('euwk', d => { UI.st['eu' + d.l] = +d.v; UI.render(); });

// ---------------- takvim ----------------
function calMine() {
  const S = Game.S; const all = Game.allFixturesOf(S.club);
  const months = {}; all.forEach(m => (months[m.d.slice(0, 7)] = months[m.d.slice(0, 7)] || []).push(m));
  return Object.entries(months).map(([k, l]) => `<div class="sec"><h2>${Game.fmtDate(k + '-01').split(' ').slice(1).join(' ')}</h2></div><div class="card flat list">${l.map(m => `<div>${UI.fxRow(m, { comp: true })}</div>`).join('')}</div>`).join('');
}
// lig fikstürü (hafta hafta) ve başka bir takımın maçları
UI.screen('calendar', function () {
  const S = Game.S; const myLg = S.club ? Game.C(S.club).lg : Object.keys(S.fixtures)[0];
  const [sg, v] = UI.seg('calV', [['me', 'Maçlarım'], ['lg', 'Lig fikstürü'], ['club', 'Takım fikstürü']], 'me');
  const all = S.club ? Game.allFixturesOf(S.club) : [];
  let h = UI.ph('Fikstür', S.club ? `${all.length} maç · ${all.filter(m => m.hg != null).length} oynandı` : '') + `<div style="margin-bottom:12px">${sg}</div>`;
  if (v === 'me') return h + (S.club ? calMine() : '<div class="empty">Bir kulübün yok.</div>');
  const lgs = Object.keys(S.fixtures).filter(l => Game.W.leagues[l]);
  const lg = lgs.includes(UI.st.calL) ? UI.st.calL : myLg;
  const lgSel = `<select class="inp" data-calsel="calL" style="max-width:280px">${lgs.sort((a, b) => (a === myLg ? -1 : b === myLg ? 1 : a < b ? -1 : 1)).map(l => `<option value="${l}" ${l === lg ? 'selected' : ''}>${esc(Game.compName(l))}</option>`).join('')}</select>`;
  const rounds = S.fixtures[lg] || [];
  if (v === 'lg') {
    let cur = rounds.findIndex(r => r.some(m => m.hg == null)); if (cur < 0) cur = rounds.length - 1;
    const ri = UI.st.calR != null && UI.st.calRL === lg ? clamp(UI.st.calR, 0, rounds.length - 1) : cur;
    const r = rounds[ri] || [];
    h += `<div class="row" style="gap:10px;align-items:center;margin-bottom:12px;flex-wrap:wrap">${lgSel}<span class="grow"></span><button class="btn sm" data-act="calR" data-v="${ri - 1}" ${ri <= 0 ? 'disabled' : ''}>${ic('back')} Önceki hafta</button><b>${ri + 1}. hafta</b><span class="mu sm">${r[0] ? shortD(r[0].d) : ''}</span><button class="btn sm" data-act="calR" data-v="${ri + 1}" ${ri >= rounds.length - 1 ? 'disabled' : ''}>Sonraki hafta ${ic('next')}</button>${ri !== cur ? `<button class="btn sm" data-act="calR" data-v="${cur}">Bu hafta</button>` : ''}</div>`;
    h += `<div class="card flat list">${r.map(m => `<div>${UI.fxRow(m)}</div>`).join('') || '<div class="empty">Maç yok.</div>'}</div>`;
    return h;
  }
  const clubs = (Game.W.leagues[lg] || { clubs: [] }).clubs.map(Game.C).sort((a, b) => a.name < b.name ? -1 : 1);
  const cid = clubs.some(c => c.id === UI.st.calC) ? UI.st.calC : (clubs.find(c => c.id !== S.club) || clubs[0] || {}).id;
  h += `<div class="row" style="gap:10px;margin-bottom:12px;flex-wrap:wrap">${lgSel}<select class="inp" data-calsel="calC" style="max-width:280px">${clubs.map(c => `<option value="${c.id}" ${c.id === cid ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select>${cid ? `<button class="btn sm" data-cid="${cid}">Kulübü incele</button>` : ''}</div>`;
  if (!cid) return h;
  const fx = Game.allFixturesOf(cid).slice().sort((a, b) => a.d < b.d ? -1 : 1);
  const pl = fx.filter(m => m.hg != null); const w = pl.filter(m => (m.h === cid ? m.hg - m.ag : m.ag - m.hg) > 0).length, d = pl.filter(m => m.hg === m.ag).length;
  h += `<div class="kpis" style="margin-bottom:12px"><div class="kpi"><div class="l">Oynanan</div><div class="v">${pl.length}</div></div><div class="kpi"><div class="l">G / B / M</div><div class="v">${w} / ${d} / ${pl.length - w - d}</div></div><div class="kpi"><div class="l">Son 5</div><div class="v">${pl.slice(-5).map(m => { const g = m.h === cid ? m.hg - m.ag : m.ag - m.hg; return `<i class="frm ${g > 0 ? 'w' : g < 0 ? 'l' : 'd'}">${g > 0 ? 'G' : g < 0 ? 'M' : 'B'}</i>`; }).join('') || '–'}</div></div></div>`;
  const months = {}; fx.forEach(m => (months[m.d.slice(0, 7)] = months[m.d.slice(0, 7)] || []).push(m));
  return h + Object.entries(months).map(([k, l]) => `<div class="sec"><h2>${Game.fmtDate(k + '-01').split(' ').slice(1).join(' ')}</h2></div><div class="card flat list">${l.map(m => `<div>${UI.fxRow(m, { comp: true })}</div>`).join('')}</div>`).join('');
});
UI.act('calR', d => { UI.st.calR = +d.v; UI.st.calRL = UI.st.calL || (Game.S.club ? Game.C(Game.S.club).lg : null); UI.render(); });
document.addEventListener('change', e => { const el = e.target; if (!el.dataset || !el.dataset.calsel) return; const k = el.dataset.calsel; UI.st[k] = k === 'calC' ? +el.value : el.value; if (k === 'calL') { UI.st.calR = null; UI.st.calC = null; } UI.render(); });


// ---------------- transfer ----------------
UI.screen('transfers', function () {
  const S = Game.S; if (!S.club) return UI.ph('Transfer', '', false) + '<div class="empty">Bir kulübünüz yok.</div>';
  const me = Game.myClub(); const wages = Game.squad(S.club).reduce((s, p) => s + p.wage, 0) + Game.staffWages();
  const active = S.offers.filter(o => o.out && ['pending', 'counter', 'contract', 'medical', 'wait'].includes(o.stage));
  const inc = S.offers.filter(o => !o.out && o.stage === 'open');
  const [t, cur] = UI.tabs('trnT', [['rec', 'Önerilenler'], ['search', 'Oyuncu ara'], ['short', 'Takip listesi'], ['deals', `Görüşmeler${active.length ? ' (' + active.length + ')' : ''}`], ['inc', `Gelen teklifler${inc.length ? ' (' + inc.length + ')' : ''}`], ['rep', 'Gözlem raporları'], ['free', 'Serbest'], ['world', 'Dünyada transferler']]);
  const room = me.wageBudget - wages;
  let h = `<div class="ph"><div class="grow"><h1>Transfer</h1><div class="mu sm">${esc(Game.windowText())}</div></div><div class="kpis"><div><span>Bütçe</span><b>${money(me.budget)}</b></div><div class="${room < 0 ? 'neg' : ''}"><span>Maaş boşluğu</span><b>${money(room)}<small>/hf</small></b></div></div></div>` + t;
  const pRow = (p, extra) => `<button class="li" data-pid="${p.id}">${posB(p.pos)}${UI.faceO(p, 36)}<span class="grow" style="min-width:0"><span class="ell" style="display:block;font-weight:600">${esc(p.name)}</span><span class="mu xs ell" style="display:block">${Game.age(p)} yaş · ${p.club ? esc(Game.C(p.club).name) : 'Serbest'} · ${money(Game.marketValue(p))}${(p.contract || 0) <= Game.seasonYear() && p.club ? ' · Sözleşmesi bitiyor' : ''}</span></span><span class="dx dx-c">${p.club ? crest(p.club, 20) + '<span class="ell">' + esc(Game.C(p.club).name) + '</span>' : '<span class="mu">Serbest</span>'}</span><span class="dx dx-n ell">${esc(p.nat || '')}</span><span class="dx dx-v num">${Game.age(p)}</span><span class="dx dx-v num">${money(Game.marketValue(p))}</span><span class="dx dx-v num" style="color:${(p.contract || 0) <= Game.seasonYear() ? 'var(--loss)' : 'inherit'}">${p.loan ? 'Kiralık' : p.contract || '–'}</span>${extra || ''}${knOvr(p)}</button>`;
  const knOvr = p => { const r = Game.reportOf(p.id); if (r) return `<span class="grade g${r.grade}">${r.grade}</span>`; return Game.knowOf(p) >= 60 ? ovr(p) : '<span class="ovr unk">?</span>'; };
  // bilinmeyen oyuncuda kulübün tahmini: bilgi azaldıkça sapma büyür, "~" ile gösterilir
  const guess = (p, v, salt) => { const kn = Game.knowOf(p); const w = (100 - kn) / 100 * 14; const off = (((p.id * 31 + salt) % 101) / 100 - 0.5) * w; return UI.toStars(clamp(Math.round(v + off), 1, 99)); };
  const curStar = p => { const r = Game.reportOf(p.id); if (r) return UI.starsH(r.cur); return Game.knowOf(p) >= 45 ? UI.starsH(UI.toStars(rt(p))) : `<span class="est" title="Tahmini. Gözlemci raporu netleştirir.">~${UI.starsH(guess(p, rt(p), 7))}</span>`; };
  const potStar = p => { const r = Game.reportOf(p.id); if (r) return UI.starsH(r.pot); return Game.knowOf(p) >= 70 ? UI.starsH(UI.toStars(ptl(p))) : `<span class="est" title="Tahmini. Gözlemci raporu netleştirir.">~${UI.starsH(Math.max(guess(p, ptl(p), 13), guess(p, rt(p), 7)))}</span>`; };
  if (cur === 'rec') {
    const fp = UI.st.recPos || ''; const RF = UI.st.recF = UI.st.recF || { age: 'all', price: 'all', sort: 'fit' };
    const R = Game.recommend({ pos: fp, limit: 80 });
    const GN = { GK: 'Kaleci', CB: 'Stoper', LB: 'Sol bek', RB: 'Sağ bek', DM: 'Ön libero', CM: 'Merkez orta saha', AM: 'Ofansif orta saha', LW: 'Sol kanat', RW: 'Sağ kanat', ST: 'Santrfor' };
    const st = n => n.short ? ['Eksik', 'loss'] : n.starter < R.avg - 6 ? ['Zayıf', 'warn'] : n.old ? ['Yaşlanıyor', 'warn'] : ['Yeterli', 'ok'];
    let list = R.list.filter(r => { const ag = Game.age(r.p); if (RF.age === 'u21' && ag > 21) return false; if (RF.age === 'u25' && ag > 25) return false; if (RF.age === 'exp' && ag < 26) return false;
      if (RF.price === 'fit' && r.price > R.budget) return false; if (RF.price === 'free' && r.price > 0) return false; if (RF.price === 'cheap' && r.price > R.budget * 0.35) return false; if (RF.price === 'exp' && !((r.p.contract || 0) <= Game.seasonYear())) return false; return true; });
    // sıralama görünen (bilinen ya da tahmini) değerlere göre yapılır; gizli gerçek değer sızmaz
    const curV = p => { const r = Game.reportOf(p.id); return r ? r.cur : Game.knowOf(p) >= 45 ? UI.toStars(rt(p)) : guess(p, rt(p), 7); };
    const potV = p => { const r = Game.reportOf(p.id); return r ? r.pot : Game.knowOf(p) >= 70 ? UI.toStars(ptl(p)) : Math.max(guess(p, ptl(p), 13), guess(p, rt(p), 7)); };
    const SV = { fit: null, ab: r => curV(r.p) * 1000 + r.p.id % 997 / 1e3, pot: r => potV(r.p) * 1000 + curV(r.p), price: r => r.price, wage: r => r.wage, int: r => r.intr, age: r => Game.age(r.p) };
    const dir = RF.dir || ({ price: 'asc', age: 'asc' }[RF.sort] || 'desc'); const so = SV[RF.sort];
    if (so) list = list.slice().sort((x, y) => dir === 'asc' ? so(x) - so(y) : so(y) - so(x));
    const hd = (k, n) => `<button class="rc-sort ${RF.sort === k ? 'on' : ''}" data-act="recSort" data-v="${k}" title="Sırala">${n}${RF.sort === k ? `<i>${dir === 'asc' ? '▲' : '▼'}</i>` : ''}</button>`;
    list = list.slice(0, fp ? 40 : 30);
    const chips = (k, arr) => arr.map(([v, n]) => `<button class="chip ${RF[k] === v ? 'on' : ''}" data-act="recF" data-k="${k}" data-v="${v}">${n}</button>`).join('');
    const sj = (S.searches || []).filter(x => !x.done);
    const dd = (k, lab, arr) => `<label class="dd"><span>${lab}</span><select class="inp sm" data-chg="recF" data-k="${k}" aria-label="${lab}">${arr.map(([v, n]) => `<option value="${v}" ${RF[k] === v ? 'selected' : ''}>${n}</option>`).join('')}</select></label>`;
    const nTicks = n => `<span class="dp-t">${Array.from({ length: Math.min(8, n.n) }, () => '<i></i>').join('')}</span>`;
    h += `<div class="rc-head"><div class="grow"><h2>Kulübün için öneriler</h2><div class="mu sm">İlk 11 ortalaman ${R.avg} güç. Bütçe ${money(R.budget)}, maaşta haftalık ${money(R.room)} boşluk. Öneriler bu sınırlara ve kadrondaki ihtiyaca göre seçilir.</div></div><button class="btn sm" data-act="scAssign">${ic('eye')} Gözlemciye arama yaptır</button></div>
      <div class="depth"><span class="lab">Kadro derinliği</span>${Object.entries(R.needs).map(([g, n]) => { const [t, c] = st(n); return `<button class="dp ${c}${fp === g ? ' on' : ''}" data-act="recPos" data-v="${fp === g ? '' : g}" title="${GN[g]} · ${t} · ${n.n} oyuncu${fp === g ? ' (filtreyi kaldır)' : ' (bu mevkiye göre süz)'}"><b>${UI.POS_TR[g] || g}</b>${nTicks(n)}${c !== 'ok' ? `<span class="w">${t}</span>` : ''}</button>`; }).join('')}</div>
      <div class="rc-filt">${dd('age', 'Yaş', [['all', 'Hepsi'], ['u21', '21 ve altı'], ['u25', '25 ve altı'], ['exp', 'Tecrübeli (26+)']])}${dd('price', 'Bütçe', [['all', 'Hepsi'], ['fit', 'Bütçeme uyan'], ['cheap', 'Ucuz (bütçenin %35’i)'], ['free', 'Bonservissiz'], ['exp', 'Sözleşmesi biten']])}${dd('sort', 'Sırala', [['fit', 'Uygunluk'], ['ab', 'Yetenek'], ['pot', 'Potansiyel'], ['price', 'Fiyat'], ['wage', 'Maaş'], ['int', 'İlgi'], ['age', 'Yaş']])}${fp ? `<button class="chip on" data-act="recPos" data-v="">${UI.POS_TR[fp] || fp} ✕</button>` : ''}</div>
      ${sj.length ? `<div class="rc-live">${sj.map(x => `<button class="rc-job" data-act="repSearch" data-id="${x.id}">${ic('eye')}<span><b>${esc(x.sn)}</b> · ${esc(Game.scoutTgtName(x.target))}<small>${esc(Game.scoutCrit(x.f))}</small></span><span class="pill blue">${x.pids.length} oyuncu</span></button>`).join('')}</div>` : ''}
      ${list.length ? `<div class="card flat rc-list"><div class="rc-hd"><span></span><span></span><span>Oyuncu</span><span>Neden</span>${hd('price', 'Bonservis')}${hd('wage', 'Maaş')}${hd('ab', 'Mevcut')}${hd('pot', 'Potansiyel')}${hd('int', 'İlgi')}</div>${list.map(r => { const p = r.p; return `<button class="rc-row" data-pid="${p.id}">${posB(p.pos)}${UI.faceO(p, 40)}<span class="rc-nm"><b class="ell">${esc(p.name)}</b><span class="mu xs ell">${Game.age(p)} yaş · ${p.club ? esc(Game.C(p.club).name) : 'Serbest'}</span></span>
        <span class="rc-why">${esc(r.why.slice(0, 3).join(', '))}</span>
        <span class="rc-c"><span class="mu xs">Bonservis</span><b>${r.price ? money(r.price) : 'Yok'}</b></span><span class="rc-c"><span class="mu xs">Maaş</span><b>${money(r.wage)}<small>/hf</small></b></span>
        <span class="rc-c rc-st"><span class="mu xs">Mevcut</span>${curStar(p)}</span><span class="rc-c rc-st"><span class="mu xs">Potansiyel</span>${potStar(p)}</span>
        <span class="rc-c rc-int"><span class="mu xs">İlgi</span><span class="rc-bar"><i style="width:${Math.round(r.intr * 100)}%"></i></span></span></button>`; }).join('')}</div>`
      : `<div class="empty">Bu filtrelerle öneri bulunamadı. Filtreleri gevşetebilir ya da gözlemcine arama yaptırabilirsin.</div>`}`;
  } else if (cur === 'search') {
    const f = UI.st.tf = UI.st.tf || { q: '', pos: '', ageMax: '', valMax: '', lg: '', sort: 'ca', expiring: false, reach: true };
    const res = Game.searchPlayers({ q: f.q, pos: f.pos, ageMax: +f.ageMax || 0, valMax: f.valMax === 'bud' ? Game.myClub().budget : (+f.valMax || 0) * 1e6, lg: f.lg, sort: f.sort, expiring: f.expiring, reach: f.reach !== false && !f.q, limit: 60 });
    h += `<div class="card" style="margin-bottom:12px"><input class="inp" id="tq" placeholder="Oyuncu adı" value="${esc(f.q)}" style="margin-bottom:8px">
      <div class="fgrid"><select class="inp" id="tpos"><option value="">Tüm mevkiler</option>${Object.keys(UI.POS_LONG).map(k => `<option value="${k}" ${f.pos === k ? 'selected' : ''}>${UI.POS_LONG[k]}</option>`).join('')}</select>
      <select class="inp" id="tlg"><option value="">Tüm ligler</option>${Object.values(Game.W.leagues).map(l => `<option value="${l.id}" ${f.lg === l.id ? 'selected' : ''}>${esc(l.name)}</option>`).join('')}</select>
      <input class="inp" id="tage" type="number" inputmode="numeric" placeholder="Yaş üst sınırı" value="${f.ageMax}">
      <select class="inp" id="tsort">${[['ca', 'Güce göre'], ['pot', 'Potansiyele göre'], ['val', 'Değere göre'], ['age', 'Yaşa göre']].map(([k, n]) => `<option value="${k}" ${f.sort === k ? 'selected' : ''}>${n}</option>`).join('')}</select></div>
      <div class="chips vchips"><span class="lab">Piyasa değeri</span>${[['bud', 'Bütçeme uyan'], ['0.25', '≤ €250 bin'], ['1', '≤ €1M'], ['5', '≤ €5M'], ['20', '≤ €20M'], ['', 'Hepsi']].map(([v, n]) => `<button class="${String(f.valMax || '') === v ? 'on' : ''}" data-act="tval" data-v="${v}">${n}</button>`).join('')}</div>
      <div class="row" style="margin-top:10px"><span class="grow sm">Sadece sözleşmesi bitenler (ön sözleşme)</span><button class="tog ${f.expiring ? 'on' : ''}" id="texp"></button></div>
      <div class="row" style="margin-top:8px"><span class="grow sm">Sadece ulaşılabilir oyuncular<span class="mu xs" style="display:block">Bütçene uyan ve kulübüne gelmeyi düşünebilecekler. İsimle aramada kapalıdır.</span></span><button class="tog ${f.reach !== false ? 'on' : ''}" id="treach"></button></div></div>
      <div class="card flat list">${res.map(p => pRow(p)).join('') || '<div class="empty">Sonuç yok. Filtreleri genişletin.</div>'}</div>`;
    UI.after = () => { const rd = () => { f.q = document.getElementById('tq').value; f.pos = document.getElementById('tpos').value; f.lg = document.getElementById('tlg').value; f.ageMax = document.getElementById('tage').value; f.sort = document.getElementById('tsort').value; UI.render(); };
      let tm; document.getElementById('tq').oninput = () => { clearTimeout(tm); tm = setTimeout(() => { rd(); const q = document.getElementById('tq'); q.focus(); q.setSelectionRange(q.value.length, q.value.length); }, 350); };
      ['tpos', 'tlg', 'tage', 'tsort'].forEach(id => document.getElementById(id).onchange = rd); document.getElementById('texp').onclick = () => { f.expiring = !f.expiring; UI.render(); }; document.getElementById('treach').onclick = () => { f.reach = f.reach === false; UI.render(); }; };
  } else if (cur === 'short') {
    const l = (S.shortlist || []).map(id => Game.P(id)).filter(Boolean);
    h += `<div class="card flat list">${l.map(p => pRow(p)).join('') || '<div class="empty">Takip listen boş. Oyuncu profilinde göz ikonuna dokun.</div>'}</div>`;
  } else if (cur === 'deals') {
    const stg = { pending: ['Kulüpten cevap bekleniyor', 'blue'], counter: ['Karşı teklif geldi', 'gold'], contract: ['Kişisel şartlar', 'gold'], medical: ['Sağlık kontrolü', 'green'], wait: ['Anlaşıldı · dönemi bekliyor', 'green'] };
    h += `<div class="card flat list">${active.map(o => { const p = Game.P(o.pid); return `<div class="li">${face(p, 36)}<span class="grow"><b>${esc(p.name)}</b><div class="mu xs">${o.type === 'loan' ? 'Kiralık' : o.type === 'pre' ? 'Ön sözleşme' : o.type === 'free' ? 'Serbest' : money(o.fee)} · ${p.club ? esc(Game.C(p.club).name) : ''}</div></span><span class="pill ${stg[o.stage][1]}">${stg[o.stage][0]}</span>${o.stage === 'contract' ? `<button class="btn sm pri" data-act="nego" data-id="${o.id}">Görüş</button>` : o.stage === 'counter' ? `<button class="btn sm pri" data-act="cntAcc" data-id="${o.id}">Kabul</button>` : ''}</div>`; }).join('') || '<div class="empty">Süren görüşme yok.</div>'}</div>`;
    const done = S.offers.filter(o => o.out && ['done', 'agreed'].includes(o.stage)).slice(-10).reverse();
    if (done.length) h += `<div class="sec"><h2>Tamamlananlar</h2></div><div class="card flat list">${done.map(o => pRow(Game.P(o.pid), `<span class="pill green">${o.stage === 'agreed' ? 'Ön sözleşme' : o.type === 'loan' ? 'Kiralık' : money(o.fee)}</span>`)).join('')}</div>`;
  } else if (cur === 'inc') {
    h += `<div class="card flat list">${inc.map(o => { const p = Game.P(o.pid); return `<div class="li">${face(p, 36)}<span class="grow"><b>${esc(p.name)}</b><div class="mu xs">${esc(Game.C(o.from).name)} · ${o.type === 'loan' ? 'Kiralık' : money(o.fee)} · Değer ${money(Game.marketValue(p))}</div></span><button class="btn sm danger" data-act="offRej" data-id="${o.id}">Ret</button>${o.type !== 'loan' ? `<button class="btn sm" data-act="offCnt" data-id="${o.id}">Karşı</button>` : ''}<button class="btn sm pri" data-act="offAcc" data-id="${o.id}">Kabul</button></div>`; }).join('') || '<div class="empty">Bekleyen teklif yok. Oyuncularını transfer listesine koyarsan teklif gelme ihtimali artar.</div>'}</div>`;
  } else if (cur === 'rep') {
    const se = S.searches || []; const sel = UI.st.repS != null ? UI.st.repS : 'all';
    const G = UI.st.repG || 'all', SO = UI.st.repSo || 'new';
    h += `<div class="rp-top"><div class="grow"><h2 style="margin:0">Gözlemci aramaları</h2><div class="mu sm">Bölge, mevki ve rol belirleyip gözlemcilerine arama yaptır. Buldukları her oyuncu burada listelenir.</div></div><button class="btn sm pri" data-act="scAssign">${ic('plus')} Yeni arama</button><button class="btn sm" data-act="goScout">${ic('eye')} Gözlemciler</button></div>`;
    h += `<div class="rp-jobs"><button class="rp-job ${sel === 'all' ? 'on' : ''}" data-act="repSearch" data-id="all"><b>Tüm raporlar</b><small>${S.reports.length} rapor</small></button>${se.map(x => { const tot = Math.max(1, (Date.parse(x.end) - Date.parse(x.start)) / 864e5), pr = x.done ? 1 : Math.min(1, (Date.parse(S.date) - Date.parse(x.start)) / 864e5 / tot);
      return `<button class="rp-job ${sel === x.id ? 'on' : ''}" data-act="repSearch" data-id="${x.id}"><span class="row" style="gap:6px"><b class="ell">${esc(Game.scoutTgtName(x.target))}</b>${x.done ? `<span class="pill ${x.cut ? '' : 'green'}">${x.cut ? 'Yarım kaldı' : 'Bitti'}</span>` : '<span class="pill blue">Sürüyor</span>'}</span><small class="ell">${esc(Game.scoutCrit(x.f))}</small><small>${esc(x.sn)} · ${x.pids.length} oyuncu</small><i class="rp-pr"><i style="width:${Math.round(pr * 100)}%"></i></i></button>`; }).join('')}</div>`;
    const S1 = se.find(x => x.id === sel);
    let rows;
    if (S1) rows = S1.pids.map(id => { const p = Game.P(id); if (!p) return null; const r = Game.reportOf(id); const e = S1.est[id] || []; return { p, r, cur: r ? r.cur : e[0], pot: r ? r.pot : e[1], rs: r && r.rs != null ? r.rs : e[2], grade: r ? r.grade : null, date: r ? r.date : S1.endD || S1.start }; }).filter(Boolean);
    else rows = S.reports.map(r => { const p = Game.P(r.pid); return p ? { p, r, cur: r.cur, pot: r.pot, rs: r.rs, grade: r.grade, date: r.date } : null; }).filter(Boolean);
    rows = rows.filter(x => G === 'all' || (G === 'AB' ? x.grade && x.grade <= 'B' : G === 'C' ? x.grade && x.grade >= 'C' : !x.grade));
    const sf = { new: null, cur: x => -(x.cur || 0), pot: x => -(x.pot || 0), rs: x => -(x.rs || 0), age: x => Game.age(x.p), val: x => Game.marketValue(x.p) }[SO]; if (sf) rows.sort((a, b) => sf(a) - sf(b));
    const hasRole = S1 && S1.f.role;
    const ch = (k, v, n) => `<button class="chip ${(UI.st[k] || (k === 'repG' ? 'all' : 'new')) === v ? 'on' : ''}" data-act="repF" data-k="${k}" data-v="${v}">${n}</button>`;
    h += `<div class="rc-filt"><span class="mu xs">Not</span>${ch('repG', 'all', 'Hepsi')}${ch('repG', 'AB', 'A ve B')}${ch('repG', 'C', 'C ve altı')}${S1 ? ch('repG', 'none', 'Kısa not') : ''}<span class="mu xs">Sırala</span>${ch('repSo', 'new', 'Yeni')}${ch('repSo', 'cur', 'Mevcut')}${ch('repSo', 'pot', 'Potansiyel')}${hasRole ? ch('repSo', 'rs', 'Rol uyumu') : ''}${ch('repSo', 'age', 'Yaş')}${ch('repSo', 'val', 'Değer')}</div>`;
    h += rows.length ? `<div class="card flat rp-list"><div class="rp-hd"><span>Oyuncu</span><span>Kulüp</span><span>Mevcut</span><span>Potansiyel</span>${hasRole ? `<span>${esc(Game.roleName(S1.f.role))}</span>` : '<span></span>'}<span>Değer</span><span>Not</span><span></span></div>${rows.map(x => { const p = x.p;
      return `<div class="rp-row" data-pid="${p.id}"><span class="rp-p">${posB(p.pos)}${UI.faceO(p, 38)}<span class="rc-nm"><b class="ell">${esc(p.name)}</b><span class="mu xs ell">${Game.age(p)} yaş · ${esc(p.nat || '')} · ${p.foot === 'L' ? 'Sol' : p.foot === 'B' ? 'İki' : 'Sağ'} ayak</span></span></span>
        <span class="rp-cl">${p.club ? crest(p.club, 18) + `<span class="ell">${esc(Game.C(p.club).name)}</span>` : '<span class="mu">Serbest</span>'}</span>
        <span class="rc-c rc-st"><span class="mu xs">Mevcut</span>${x.cur ? UI.starsH(x.cur) : '–'}</span><span class="rc-c rc-st"><span class="mu xs">Potansiyel</span>${x.pot ? UI.starsH(x.pot) : '–'}</span>
        <span class="rc-c rc-st">${hasRole && x.rs ? `<span class="mu xs">Rol</span>${UI.starsH(x.rs)}` : ''}</span>
        <span class="rc-c"><span class="mu xs">Değer</span><b>${money(Game.marketValue(p))}</b></span>
        <span>${x.grade ? `<span class="grade g${x.grade}">${x.grade}</span>` : '<span class="pill" title="Gözlemcinin kısa notu, ayrıntılı rapor yok">Not</span>'}</span>
        <span class="rp-act">${x.r ? `<button class="btn sm" data-act="repOpen" data-id="${x.r.id}">Rapor</button>` : `<button class="btn sm" data-act="scoutP" data-id="${p.id}">İzlet</button>`}${p.club !== S.club ? `<button class="btn sm pri" data-act="bid" data-id="${p.id}">Teklif</button>` : ''}</span></div>`; }).join('')}</div>`
      : `<div class="empty">${S1 ? (S1.done ? 'Bu aramada uygun oyuncu bulunamadı.' : 'Gözlemcin sahada. İlk raporlar birkaç gün içinde gelir.') : 'Henüz rapor yok. "Yeni arama" ile gözlemcine görev ver.'}</div>`;
  } else if (cur === 'free') {
    h += `<p class="mu sm" style="margin-top:0">Serbest oyunculara transfer dönemi dışında da imza attırabilirsin. Bonservis yoktur, ama imza parası ve menajer ücreti yüksektir.</p><div class="card flat list">${Game.freeAgents().slice(0, 60).map(p => pRow(p)).join('') || '<div class="empty">Serbest oyuncu yok.</div>'}</div>`;
  } else {
    h += `<div class="card flat list">${S.transfers.slice(0, 80).map(x => { const p = Game.P(x.pid); return `<div class="li" ${p ? `data-pid="${x.pid}"` : ''}><span class="grow"><b>${esc(x.name)}</b><div class="mu xs">${UI.shortD(x.date)} · ${x.from ? esc(Game.C(x.from).name) : 'Serbest'} → ${esc(Game.C(x.to).name)}</div></span><b class="num">${x.fee ? money(x.fee) : 'Bedelsiz'}</b></div>`; }).join('') || '<div class="empty">Henüz transfer yok.</div>'}</div>`;
  }
  return h;
});
UI.act('tval', d => { UI.st.tf.valMax = d.v; UI.render(); });
UI.act('recPos', d => { UI.st.recPos = d.v || ''; UI.render(); });
UI.act('recF', d => { UI.st.recF[d.k] = d.v; if (d.k === 'sort') UI.st.recF.dir = null; UI.render(); });
UI.act('recSort', d => { const RF = UI.st.recF; if (RF.sort === d.v) { const cur = RF.dir || ({ price: 'asc', age: 'asc' }[d.v] || 'desc'); RF.dir = cur === 'asc' ? 'desc' : 'asc'; } else { RF.sort = d.v; RF.dir = 'desc'; } UI.render(); });
UI.act('repSearch', d => { UI.st.repS = d.id === 'all' ? 'all' : +d.id; UI.tab.trnT = 'rep'; if (UI.view !== 'transfers') UI.go('transfers'); else UI.render(); });
UI.act('repF', d => { UI.st[d.k] = d.v; UI.render(); });
UI.act('goScout', () => { UI.tab.staffT = 'scout'; UI.go('staff'); });
// teklif ekranı
// bonservis adımları: küçük rakamlarda ince, büyüklerde kaba; çipte görünen değer gönderilen değerdir
const feeStep = v => v < 1e6 ? 25e3 : v < 5e6 ? 1e5 : v < 20e6 ? 25e4 : v < 50e6 ? 5e5 : 1e6;
const feeRound = v => { const st = feeStep(v); return Math.max(0, Math.round(v / st) * st); };
UI.feeStep = feeStep; UI.feeRound = feeRound;
UI.bidSheet = function (d) {
  const S = Game.S, p = Game.P(+d.id); UI.closeSheet();
  const pre = Game.canPreContract(p); const free = !p.club; const ask = p.club ? Game.askingPrice(p) : 0; const mv = Game.marketValue(p);
  const st = { type: free ? 'free' : d.loan ? 'loan' : pre && !Game.inWindow() ? 'pre' : 'perm', fee: feeRound(ask), inst: 0, sellOn: 0, wagePct: 50 };
  const draw = () => {
    const me = Game.myClub(); const fee = st.fee; const up = fee / (st.inst + 1); const over = up > me.budget;
    const chipsV = [0.85, 1, 1.15].map(k => feeRound(ask * k)); if (me.budget > 0 && me.budget * (st.inst + 1) < ask * 1.6) chipsV.push(Math.floor(me.budget * (st.inst + 1) / feeStep(me.budget)) * feeStep(me.budget));
    const pn = UI.sheet(`<div class="row" style="margin-bottom:12px">${face(p, 48)}<div class="grow"><h2>${esc(p.name)}</h2><div class="mu sm">${p.club ? esc(Game.C(p.club).name) : 'Serbest oyuncu'} · Değer ${money(mv)} · Sözleşme ${p.contract || '–'}</div></div></div>
      ${free ? '' : `<div class="seg" style="margin-bottom:14px">${[['perm', 'Bonservisli'], ['loan', 'Kiralık'], ...(pre ? [['pre', 'Ön sözleşme']] : [])].map(([k, n]) => `<button class="${st.type === k ? 'on' : ''}" data-t="${k}">${n}</button>`).join('')}</div>`}
      ${st.type === 'perm' ? `<div class="field"><label>Bonservis teklifi <span class="mu">· kulübün beklentisi yaklaşık ${money(ask)}</span></label>
          <div class="stepper ${over ? 'over' : ''}"><button class="btn" data-fs="-1" aria-label="Azalt">−</button><b class="num">${money(fee)}</b><button class="btn" data-fs="1" aria-label="Artır">+</button><span class="mu xs">adım ${money(feeStep(fee))}</span></div>
          <div class="chips" style="margin-top:8px">${[...new Set(chipsV)].map((v, i) => `<button class="${v === fee ? 'on' : ''}" data-q="${v}">${i === 3 ? 'Bütçemin tamamı · ' : ''}${money(v)}</button>`).join('')}</div></div>
        <div class="field"><label>Ödeme</label><div class="seg">${[[0, 'Peşin'], [1, '2 taksit'], [2, '3 taksit'], [3, '4 taksit']].map(([k, n]) => `<button class="${st.inst === k ? 'on' : ''}" data-i="${k}">${n}</button>`).join('')}</div><div class="mu xs" style="margin-top:4px">Taksitler her yıl 1 Temmuz'da ödenir. Kulüpler peşini tercih eder.</div></div>
        <div class="field"><label>Sonraki satıştan pay</label><div class="seg">${[0, 10, 20, 30].map(k => `<button class="${st.sellOn === k ? 'on' : ''}" data-s="${k}">%${k}</button>`).join('')}</div><div class="mu xs" style="margin-top:4px">Pay verirsen kulüp daha düşük bonservise razı olabilir.</div></div>
        <div class="sumbox"><div class="row"><span class="grow sm">Şimdi ödenecek</span><b class="num" style="color:${over ? 'var(--neg)' : 'inherit'}">${money(up)}</b></div><div class="row"><span class="grow sm">Transfer bütçesi</span><b class="num">${money(me.budget)}</b></div>${over ? `<div class="sm" style="color:var(--neg);margin-top:6px">Bütçeyi ${money(up - me.budget)} aşıyor. Taksit seç ya da teklifi düşür.</div>` : ''}</div>`
      : st.type === 'loan' ? `<div class="field"><label>Maaşın ne kadarını ödersiniz?</label><div class="seg">${[25, 50, 75, 100].map(k => `<button class="${st.wagePct === k ? 'on' : ''}" data-w="${k}">%${k}</button>`).join('')}</div><div class="mu xs" style="margin-top:4px">Oyuncunun maaşı ${money(p.wage)}/hafta; sen haftada ${money(p.wage * st.wagePct / 100)} ödersin. Kulüpler ilk 11 oyuncularını kiralık vermez.</div></div>`
      : `<p class="tx2">${free ? 'Bonservis yok. Doğrudan oyuncuyla kişisel şartları görüşürsün.' : 'Sözleşmesi bitiyor. Kulübüne bonservis ödemeden, 1 Temmuz\'da katılması için ön sözleşme imzalatabilirsin.'}</p>`}
      <button class="btn pri wide" id="bgo" style="margin-top:8px;height:44px">${st.type === 'perm' || st.type === 'loan' ? 'Teklifi gönder' : 'Görüşmeye başla'}</button>`);
    pn.querySelectorAll('[data-t]').forEach(b => b.onclick = () => { st.type = b.dataset.t; draw(); });
    pn.querySelectorAll('[data-i]').forEach(b => b.onclick = () => { st.inst = +b.dataset.i; draw(); });
    pn.querySelectorAll('[data-s]').forEach(b => b.onclick = () => { st.sellOn = +b.dataset.s; draw(); });
    pn.querySelectorAll('[data-w]').forEach(b => b.onclick = () => { st.wagePct = +b.dataset.w; draw(); });
    pn.querySelectorAll('[data-q]').forEach(b => b.onclick = () => { st.fee = +b.dataset.q; draw(); });
    pn.querySelectorAll('[data-fs]').forEach(b => b.onclick = () => { const dir = +b.dataset.fs; st.fee = feeRound(Math.max(0, st.fee + dir * feeStep(dir < 0 ? Math.max(0, st.fee - 1) : st.fee))); draw(); });
    pn.querySelector('#bgo').onclick = () => { const r = Game.makeBid(p.id, { type: st.type, fee: st.fee, inst: st.inst, sellOn: st.sellOn, wagePct: st.wagePct }); UI.toast(r.msg, 4500); if (r.ok) { UI.closeSheet(); if (r.contract) setTimeout(() => UI.negotiate(r.offer), 300); UI.render(); } };
  };
  draw();
};
UI.act('bid', d => UI.bidSheet(d));
// sözleşme pazarlığı
UI.negotiate = function (oid) {
  const S = Game.S, o = S.offers.find(x => x.id === oid); if (!o || o.stage !== 'contract') { UI.toast('Görüşme artık geçerli değil.'); return; }
  const p = Game.P(o.pid), d = o.terms; const loan = o.type === 'loan';
  const st = Object.assign({ wage: d.wage, years: d.years, status: d.status, bonus: d.bonus, agent: d.agent, clause: d.clause }, o.draft || {});
  const draw = (msg) => {
    const pn = UI.sheet(`<div class="row" style="margin-bottom:10px">${face(p, 48)}<div class="grow"><h2>${esc(p.name)}</h2><div class="mu sm">Menajeriyle görüşme · ${3 - d.rounds} hak kaldı</div></div></div>
      <div class="card" style="background:var(--s2);margin-bottom:12px"><div class="mu xs" style="margin-bottom:6px">Menajerin talepleri</div><div class="row wrap" style="gap:6px"><span class="pill">${money(d.wage)}/hafta</span>${loan ? '' : `<span class="pill">${d.years} yıl</span><span class="pill">İmza ${money(d.bonus)}</span><span class="pill">Menajer ${money(d.agent)}</span>${d.clause ? `<span class="pill gold">Madde ${money(d.clause)}</span>` : ''}`}<span class="pill">${statusN(d.status)}</span></div>
      <div class="mu xs" style="margin-top:8px">Gelme isteği: ${d.interest > 0.7 ? 'Çok istekli' : d.interest > 0.45 ? 'İlgili' : d.interest > 0.25 ? 'Kararsız' : 'İsteksiz'}</div></div>
      ${msg ? `<div class="card" style="border-color:var(--goldT,var(--gold));margin-bottom:12px"><span class="sm">${esc(msg)}</span></div>` : ''}
      <div class="field"><label>Haftalık maaş (€)</label><input class="inp" id="nw" type="number" step="500" value="${st.wage}"></div>
      ${loan ? '' : `<div class="field"><label>Süre</label><div class="seg">${[1, 2, 3, 4, 5].map(y => `<button class="${st.years === y ? 'on' : ''}" data-y="${y}">${y} yıl</button>`).join('')}</div></div>
      <div class="row" style="gap:8px"><div class="field grow"><label>İmza parası (€)</label><input class="inp" id="nb" type="number" step="10000" value="${st.bonus}"></div><div class="field grow"><label>Menajer ücreti (€)</label><input class="inp" id="na" type="number" step="10000" value="${st.agent}"></div></div>
      <div class="field"><label>Serbest kalma maddesi (€, 0 = yok)</label><input class="inp" id="nc" type="number" step="100000" value="${st.clause || 0}"></div>`}
      <div class="field"><label>Takımdaki rolü</label><div class="chips">${Game.STATUS.map(s => `<button class="chip ${st.status === s.k ? 'on' : ''}" data-st="${s.k}">${s.n}</button>`).join('')}</div></div>
      <div class="row"><button class="btn grow" data-x="close">Sonra</button><button class="btn pri grow" id="ngo">Teklifi sun</button></div>`);
    const rd = () => { st.wage = +pn.querySelector('#nw').value || 0; if (!loan) { st.bonus = +pn.querySelector('#nb').value || 0; st.agent = +pn.querySelector('#na').value || 0; st.clause = +pn.querySelector('#nc').value || 0; } o.draft = Object.assign({}, st); };
    pn.querySelectorAll('[data-y]').forEach(b => b.onclick = () => { rd(); st.years = +b.dataset.y; draw(msg); });
    pn.querySelectorAll('[data-st]').forEach(b => b.onclick = () => { rd(); st.status = b.dataset.st; draw(msg); });
    pn.querySelector('[data-x=close]').onclick = () => { rd(); UI.closeSheet(); };
    pn.querySelector('#ngo').onclick = () => { rd(); const r = Game.negotiate(o.id, st); if (r.done || o.stage !== 'contract') { UI.closeSheet(); UI.toast(r.msg, 5000); UI.render(); } else draw(r.msg); };
  };
  draw();
};
UI.act('nego', d => { UI.closeSheet(); setTimeout(() => UI.negotiate(+d.id), 50); });

// ---------------- kulüp ----------------
UI.screen('club', function () {
  const S = Game.S; if (!S.club) return UI.ph('Kulüp') + `<div class="empty">Şu an bir kulübü çalıştırmıyorsun. <button class="btn pri" style="margin-top:12px" data-go="jobs">İş merkezine git</button></div>`;
  const c = Game.myClub(); const [t, cur] = UI.tabs('clubT', [['gen', 'Genel'], ['fin', 'Finans'], ['fac', 'Tesisler'], ['hist', 'Tarihçe']]);
  let h = `<div class="pf-top ch" style="--pc:${c.color};--pc2:${c.color2 || '#fff'}">${crest(c.id, 72)}<div><h1>${esc(c.name)}</h1><div class="tx2 sm">${c.full && c.full !== c.name ? esc(c.full) + ' · ' : ''}${esc(c.stad || '')} (${(c.seats || 0).toLocaleString('tr-TR')} kişi)</div><div class="mu sm">Başkan ${esc(c.chair.name)} · İtibar ${c.rep}</div></div></div>` + `<div style="height:12px"></div>` + t;
  if (cur === 'gen') {
    const tb = Game.table(c.lg); const pos = tb.findIndex(x => x.id === c.id) + 1;
    h += `<div class="grid2"><div class="card"><h3>Yönetimin beklentisi</h3><div class="row" style="margin:10px 0"><span class="pill gold">${S.board.exp.n}</span><span class="mu sm">Şu an ${pos}. sıradasınız</span></div>${bar(S.board.conf, S.board.conf >= 60 ? 'var(--win)' : S.board.conf >= 35 ? 'var(--warn)' : 'var(--loss)')}
      <p class="mu sm">Yönetim güveni ${S.board.conf}/100. Başkan ${esc(c.chair.name)} ${c.chair.pat >= 13 ? 'sabırlı bir yöneticidir' : c.chair.pat <= 7 ? 'sabırsızdır; kötü gidişata hızlı tepki verir' : 'makul ölçüde sabırlıdır'}.</p>
      <button class="btn sm" data-act="askfunds">Yönetimden ek bütçe iste</button></div>
      <div class="card"><h3>Taraftar ve soyunma odası</h3>${[['Taraftar', S.fans], ['Takım uyumu', S.harmony], ['Takım morali', Game.teamMorale()]].map(([n, v]) => `<div class="row" style="padding:6px 0"><span style="width:120px" class="sm">${n}</span><span class="grow">${bar(v, v >= 65 ? 'var(--win)' : v >= 40 ? 'var(--warn)' : 'var(--loss)')}</span><b class="num" style="width:34px;text-align:right">${Math.round(v)}</b></div>`).join('')}
      <h3 style="margin-top:14px">Hiyerarşi</h3>${Game.hierarchy().slice(0, 7).map(x => { const p = Game.P(x.id); return `<button class="row" data-pid="${p.id}" style="padding:5px 0;width:100%">${face(p, 28)}<span class="grow sm ell" style="text-align:left">${esc(p.name)}</span><span class="pill ${x.tier === 'Takım lideri' ? 'gold' : ''}">${x.tier}</span><i class="mood" style="background:${UI.moodCol(p.morale)}"></i></button>`; }).join('')}</div></div>`;
  } else if (cur === 'fin') {
    const wages = Game.squad(S.club).reduce((s, p) => s + p.wage, 0) + Game.staffWages();
    h += `<div class="kpis"><div class="kpi"><div class="l">Kasa</div><div class="v" style="color:${c.balance < 0 ? 'var(--loss)' : 'inherit'}">${money(c.balance)}</div></div><div class="kpi"><div class="l">Transfer bütçesi</div><div class="v">${money(c.budget)}</div></div><div class="kpi"><div class="l">Haftalık maaş</div><div class="v">${money(wages)}</div><div class="mu xs">Bütçe ${money(c.wageBudget)}</div></div><div class="kpi"><div class="l">Son iç saha geliri</div><div class="v">${money(S.lastGate || 0)}</div></div></div>
      <div class="card" style="margin-top:12px"><h3>Bütçe dağılımı</h3><p class="mu sm">Kaydırıcıyı sağa çekersen transfer bütçesinden maaşa, sola çekersen maaştaki boş alandan transfere aktarırsın. Yıllık 52 € transfer bütçesi, haftalık 1 € maaşa denk gelir.</p>${(() => { const free = Math.max(0, c.wageBudget - wages), mn = -Math.floor(free * 52), mx = Math.floor(c.budget), big = Math.max(-mn, mx), st = big >= 2e7 ? 1e5 : big >= 2e6 ? 1e4 : 1e3; const lo = Math.ceil(mn / st) * st, hi = Math.floor(mx / st) * st; return lo >= hi ? '<p class="mu sm">Aktarılacak bütçe yok: transfer bütçen boş, maaş bütçende de boş alan kalmadı.</p>' : `<div class="shb"><div class="shb-s"><span class="mu xs">Transfere</span><input type="range" id="shR" min="${lo}" max="${hi}" step="${st}" value="0" oninput="UI.shPrev(this)"><span class="mu xs">Maaşa</span></div><div class="shb-p" id="shP"></div><div class="row wrap" style="gap:6px">${[0.25, 0.5, 1].map(f => `<button class="btn sm ghost" data-act="shq" data-v="${Math.floor(hi * f / st) * st}">Maaşa %${f * 100}</button>`).join('')}${lo < 0 ? `<button class="btn sm ghost" data-act="shq" data-v="${lo}">Boş maaşın tümü transfere</button>` : ''}<button class="btn sm" data-act="shiftb" id="shGo" disabled>Aktar</button></div></div>`; })()}</div>
      ${(S.debts || []).length ? `<div class="card"><h3>Taksit borçları</h3>${S.debts.map(d => `<div class="row sm" style="padding:4px 0"><span class="grow">${esc(d.name)} → ${esc(Game.C(d.to).name)}</span><span class="num">${d.left} × ${money(d.each)}</span></div>`).join('')}</div>` : ''}
      ${(S.credits || []).length ? `<div class="card"><h3>Taksit alacakları</h3>${S.credits.map(d => `<div class="row sm" style="padding:4px 0"><span class="grow">${esc(Game.C(d.from).name)}</span><span class="num">${d.left} × ${money(d.each)}</span></div>`).join('')}</div>` : ''}`;
  } else if (cur === 'fac') {
    const fac = [['trainFac', 'Antrenman tesisi', 'Oyuncu gelişimini ve takım uyumunun oturma hızını artırır, antrenman sakatlıklarını azaltır.'], ['youthFac', 'Altyapı tesisi', 'Altyapı oyuncularının gelişim hızını artırır.'], ['youthRec', 'Oyuncu bulma ağı', 'Her yıl gelen altyapı grubunun kalitesini ve cevher çıkma ihtimalini artırır.']];
    h += stadCard(c);
    h += fac.map(([k, n, ds]) => `<div class="card"><div class="row"><div class="grow"><h3>${n}</h3><div class="mu sm">${ds}</div></div><b class="num" style="font-size:26px">${S[k]}<span class="mu sm">/20</span></b></div><div style="margin:10px 0">${bar(S[k] * 5, 'var(--gold)')}</div><button class="btn sm" data-act="upfac" data-k="${k}" ${S[k] >= 20 ? 'disabled' : ''}>Yönetimden yatırım iste (${money(Game.facilityCost(k))})</button></div>`).join('');
  } else {
    const tro = (S.trophies || []).filter(x => x.club === c.id);
    h += `<div class="card"><h3>Kupalar</h3>${tro.length ? tro.map(x => `<div class="row" style="padding:5px 0">${ic('cup')}<span class="grow">${esc(x.comp)}</span><span class="mu">${x.season}/${String(x.season + 1).slice(2)}</span></div>`).join('') : '<p class="mu sm">Senin döneminde henüz kupa yok.</p>'}</div>
      <div class="card"><h3>Sezonlar</h3>${S.hist.length ? S.hist.map(x => `<div class="row" style="padding:5px 0"><span class="grow">${x.season}/${String(x.season + 1).slice(2)} · ${esc(Game.L(x.lg) ? Game.L(x.lg).name : '')}</span><b class="num">${x.pos}.</b><span class="mu sm">${x.pts} puan</span></div>`).join('') : '<p class="mu sm">İlk sezonun devam ediyor.</p>'}</div>`;
  }
  return h;
});
UI.act('upfac', d => { const r = Game.upgradeFacility(d.k); UI.toast(r.msg, 4500); UI.render(); });
UI.shPrev = el => { const c = Game.myClub(), v = +el.value, wk = Math.round(v / 52), P = document.getElementById('shP'), g = document.getElementById('shGo');
  if (g) { g.disabled = !v; g.dataset.v = v; g.textContent = v > 0 ? `Maaşa ${UI.money(v)} aktar` : v < 0 ? `Transfere ${UI.money(-v)} aktar` : 'Aktar'; }
  if (P) P.innerHTML = `<div><span class="mu xs">Transfer bütçesi</span><b>${UI.money(c.budget)} → ${UI.money(c.budget - v)}</b></div><div><span class="mu xs">Haftalık maaş bütçesi</span><b>${UI.money(c.wageBudget)} → ${UI.money(c.wageBudget + wk)}</b></div>`; };
UI.act('shq', d => { const r = document.getElementById('shR'); if (!r) return; r.value = d.v; UI.shPrev(r); });
UI.act('shiftb', d => { const c = Game.myClub(); const v = Math.round(+d.v || 0); if (!v) return; const wages = Game.squad(c.id).reduce((s, p) => s + p.wage, 0) + Game.staffWages();
  if (v > 0) { if (c.budget < v) return UI.toast('Transfer bütçesi yetersiz.'); c.budget -= v; c.wageBudget += Math.round(v / 52); UI.toast(`Maaş bütçesine haftalık ${UI.money(Math.round(v / 52))} eklendi.`); }
  else { const a = -v; if (c.wageBudget - wages < Math.round(a / 52)) return UI.toast('Maaş bütçesinde o kadar boş alan yok.'); c.wageBudget -= Math.round(a / 52); c.budget += a; UI.toast(`Transfer bütçesine ${UI.money(a)} eklendi.`); }
  Game._attC = null; UI.render(); });
UI.act('askfunds', () => { const S = Game.S, c = Game.myClub(); if (S.askedFunds && Game.addDays(S.askedFunds, 60) > S.date) return UI.toast('Yönetim yakın zamanda talebinizi değerlendirdi. Bir süre beklemelisiniz.'); S.askedFunds = S.date;
  if (S.board.conf >= 70 && c.balance > c.budget * 2) { const add = Math.round(c.balance * 0.08 / 1e5) * 1e5; c.budget += add; UI.toast(`Başkan ${esc(c.chair.name)} ek ${money(add)} transfer bütçesi onayladı.`, 4500); } else { S.board.conf = clamp(S.board.conf - 2, 0, 100); UI.toast(`Başkan ${esc(c.chair.name)}: "${S.board.conf < 70 ? 'Önce sonuçlarla güvenimizi kazanın.' : 'Kasamız buna müsait değil.'}"`, 4500); } UI.render(); });


// ---------------- stadyum kartı ve projeler ----------------
function stadCard(c) {
  const S = Game.S; const a = Game.atmo(c.id); const dem = Game.stadDemand(c); const g = Game.stadProgress && Game.stadProgress();
  const last = S.lastAtt ? Math.round(S.lastAtt.n / S.lastAtt.seats * 100) : null;
  let h = `<div class="card sd-card"><div class="sd-top"><div class="grow"><h3>${esc(c.stad || 'Stadyum')}</h3><div class="mu sm">${Game.stadKindName(c.stadKind)} · ${(c.seats || 0).toLocaleString('tr-TR')} koltuk</div></div><div class="sd-atmo"><span class="mu xs">Atmosfer</span><b>${Game.atmoText(a)}</b><span class="bar"><i style="width:${Math.round(a * 100)}%;background:var(--gold)"></i></span></div></div>
    <div class="sd-kp"><div><span class="mu xs">Taraftar talebi</span><b class="num">~${dem.toLocaleString('tr-TR')}</b><span class="mu xs">sıradan lig maçı</span></div><div><span class="mu xs">Talep / kapasite</span><b class="num" style="color:${dem / c.seats >= 0.95 ? 'var(--win)' : dem / c.seats >= 0.75 ? 'var(--warn)' : 'var(--loss)'}">%${Math.round(dem / c.seats * 100)}</b><span class="mu xs">${dem > c.seats ? 'Bilet bulamayan taraftar var' : dem / c.seats >= 0.8 ? 'Stat çoğu maçta dolu' : 'Boş koltuklar çok'}</span></div><div><span class="mu xs">Son iç saha</span><b class="num">${last != null ? '%' + last : '–'}</b><span class="mu xs">${S.lastAtt ? S.lastAtt.n.toLocaleString('tr-TR') + ' seyirci' : 'henüz maç yok'}</span></div><div><span class="mu xs">Bilet fiyatı</span><b class="num">${money(Game.ticketPrice(c))}</b><span class="mu xs">ortalama</span></div></div>`;
  if (g) { const pr = g.pr; h += `<div class="sd-proj"><div class="row"><b class="grow">${pr.kind === 'new' ? 'Yeni stat: ' + esc(pr.name) : 'Genişleme: +' + pr.add.toLocaleString('tr-TR') + ' koltuk'}</b><span class="mu sm">${g.left ? g.left + ' ay kaldı' : 'bitmek üzere'}</span></div><div class="sd-pb"><i style="width:${Math.round(g.pct * 100)}%"></i></div><div class="mu xs">Hedef kapasite ${pr.seats.toLocaleString('tr-TR')} · Toplam ${money(pr.cost)}${S.stadLoan ? ` · Aylık kredi ödemesi ${money(S.stadLoan.each)} (${S.stadLoan.left} ay)` : ''}${pr.kind === 'exp' ? ' · Çalışmalar boyunca kapasite %12 azaldı' : ''}</div></div>`; }
  else h += `${S.stadLoan ? `<div class="mu xs" style="margin-top:8px">Stat kredisi: aylık ${money(S.stadLoan.each)} · ${S.stadLoan.left} ay kaldı</div>` : ''}<div class="row wrap" style="margin-top:12px;gap:8px"><button class="btn sm" data-act="stadSheet" data-k="exp">${ic('plus')} Kapasiteyi artır</button><button class="btn sm" data-act="stadSheet" data-k="new">${ic('board')} Yeni stat inşa et</button></div>`;
  return h + '</div>';
}
UI.act('stadSheet', d => {
  const c = Game.myClub(); const O = Game.stadOptions(); const isNew = d.k === 'new'; const list = isNew ? O.nw : O.exp; let sel = 0; let name = c.name.split(' ')[0] + ' Arena';
  if (!list.length) return UI.toast('Bu stat için uygun bir seçenek yok.');
  const draw = () => {
    const o = list[sel]; const ch = Game.stadCheck(o);
    const pn = UI.sheet(`<h2>${isNew ? 'Yeni stat inşa et' : 'Kapasiteyi artır'}</h2><p class="mu sm">${isNew ? 'Yeni stat yaklaşık 2,5–3,5 yıl sürer; bu sürede eski statında oynarsın. Kapalı arena daha pahalıdır ama sesi tutar ve atmosferi yükseltir; büyük modern çanak statlar daha ucuzdur ama atmosferi biraz dağıtır.' : 'Genişleme 7–16 ay sürer; çalışmalar boyunca bir tribün kısmen kapalı kalır.'} Taraftar talebi şu an ~${O.dem.toLocaleString('tr-TR')} kişi.</p>
      <div class="sd-opts">${list.map((x, i) => `<button class="sd-opt ${i === sel ? 'on' : ''}" data-i="${i}"><b class="num">${x.seats.toLocaleString('tr-TR')}</b><span class="sm">${isNew ? (x.styp === 'arena' ? 'Kapalı arena' : 'Modern çanak') : '+' + x.add.toLocaleString('tr-TR') + ' koltuk'}</span><span class="mu xs">${money(x.cost)} · ${x.months} ay</span><span class="mu xs">Talep karşılama %${Math.round(Math.min(1, O.dem / x.seats) * 100)}</span></button>`).join('')}</div>
      ${isNew ? `<label class="mu xs" style="display:block;margin-top:12px">Statın adı</label><input class="inp" id="sdn" maxlength="40" value="${esc(name)}">` : ''}
      <div class="sd-sum"><div><span class="mu xs">Peşinat (%20)</span><b>${money(ch.up)}</b></div><div><span class="mu xs">Aylık kredi</span><b>${money(ch.monthly)}</b><span class="mu xs">${ch.loanM} ay, %5 faiz</span></div><div><span class="mu xs">Transfer bütçesinden</span><b>${money(Math.round(o.cost * 0.05 / 1e5) * 1e5)}</b></div></div>
      ${ch.ok ? '<div class="sd-ok">Yönetim bu projeyi destekliyor.</div>' : `<div class="sd-no"><b>Yönetim onaylamıyor</b>${ch.why.map(w => `<div class="sm">${esc(w)}</div>`).join('')}</div>`}
      <div class="row" style="margin-top:12px;gap:8px"><button class="btn grow" id="sdx">Vazgeç</button><button class="btn pri grow" id="sdgo" ${ch.ok ? '' : 'disabled'}>${isNew ? 'Temeli at' : 'Genişlemeyi başlat'}</button></div>`);
    pn.querySelectorAll('[data-i]').forEach(b => b.onclick = () => { const n = pn.querySelector('#sdn'); if (n) name = n.value; sel = +b.dataset.i; draw(); });
    pn.querySelector('#sdx').onclick = () => UI.closeSheet();
    pn.querySelector('#sdgo').onclick = () => { const n = pn.querySelector('#sdn'); const r = Game.startStadium(o, n ? n.value : ''); UI.closeSheet(); UI.toast(r.msg, 4500); UI.render(); };
  };
  draw();
});
// ---------------- rakip kulüp ----------------
UI.screen('clubView', function (a) {
  const S = Game.S, c = Game.C(a.id); if (!c) return UI.ph('Kulüp') + '<div class="empty">Bulunamadı.</div>';
  const m = Game.mgrOf(c.id); const rep = Game.scoutReport(c.id); const mine = c.id === S.club;
  const sq = Game.squad(c.id); const lg = Game.L(c.lg);
  const tb = Game.table(c.lg); const pos = tb.findIndex(r => r.id === c.id) + 1; const tr = tb[pos - 1] || {};
  const fm = mine ? S.tactic.formation : (c.form || Game.clubForm(c.id));
  const xi = mine && S.lineup ? S.lineup.map(id => id && Game.P(id)) : Game.pickXI(sq, fm);
  const xiSet = new Set(xi.filter(Boolean).map(p => p.id));
  const avgAge = sq.length ? (sq.reduce((t, p) => t + Game.age(p), 0) / sq.length).toFixed(1) : '–';
  const wages = sq.reduce((t, p) => t + p.wage, 0); const val = sq.reduce((t, p) => t + Game.marketValue(p), 0);
  const kn = p => Game.knowOf(p), rp = p => Game.reportOf(p.id);
  const curS = p => { const r = rp(p); if (r && r.cur) return UI.starsH(r.cur); return kn(p) >= 45 ? UI.starsH(UI.toStars(rt(p))) : '<span class="ovr unk">?</span>'; };
  const potS = p => { const r = rp(p); if (r && r.pot) return UI.starsH(r.pot); return kn(p) >= 70 ? UI.starsH(UI.toStars(ptl(p))) : '<span class="mu">?</span>'; };
  let h = `<div class="ph"><button class="back" data-act="back">${ic('back')}</button></div><div class="pf-top ch" style="--pc:${c.color};--pc2:${c.color2 || '#fff'}">${crest(c.id, 72)}<div><h1>${esc(c.name)}</h1><div class="tx2 sm"><span data-lid="${lg.id}">${esc(lg.name)}</span> · ${esc(c.stad || '')}</div><div class="mu sm">Başkan ${esc(c.chair.name)}</div></div></div>`;
  h += `<div class="cv-kpi">${[['Lig sırası', pos ? pos + '.' : '–', tr.p ? `${tr.pts} puan · ${tr.p} maç` : ''], ['Form', tr.form && tr.form.length ? form(tr.form.slice(-5)) : '–', ''], ['Kadro değeri', money(val), sq.length + ' oyuncu'], ['Yaş ortalaması', avgAge, ''], ['Haftalık maaş', money(wages), ''], ['Diziliş', fm, m ? rep.style.n : '']].map(([l, v, s]) => `<div class="cv-k"><span class="mu xs">${l}</span><b>${v}</b>${s ? `<span class="mu xs">${s}</span>` : ''}</div>`).join('')}</div>`;
  const [t, cur] = UI.tabs('cvT', [['xi', 'İlk 11'], ['sq', 'Kadro'], ['fx', 'Maçlar'], ['info', 'Kulüp']]);
  h += t;
  if (cur === 'xi') {
    const slots = E.FORMATIONS[fm] || [];
    const pitch = `<div class="tx-pitch cv-pitch">${UI.pitchSVG ? UI.pitchSVG() : ''}${slots.map((s, i) => { const p = xi[i]; if (!p) return ''; const [x, y] = UI.slotXY(fm, s);
      return `<button class="tx-slot" style="left:${x}%;top:${y}%" data-pid="${p.id}">${kn(p) >= 45 ? `<em class="tx-ov">${UI.ovrN(p, E.SLOT_POS[s])}</em>` : ''}<span class="tx-chip">${face(p, 30)}</span><span class="tx-nm">${esc(Game.shortN(p.name))}</span><span class="tx-rl">${UI.POS_TR[E.SLOT_POS[s]] || E.SLOT_POS[s]}</span><span class="tx-st">${curS(p)}</span></button>`; }).join('')}</div>`;
    const bench = sq.filter(p => !xiSet.has(p.id)).sort((x, y) => y.ca - x.ca);
    const keyP = xi.filter(Boolean).slice().sort((x, y) => y.ca - x.ca).slice(0, 3);
    const top = sq.slice().sort((x, y) => (y.st.goals || 0) - (x.st.goals || 0))[0];
    h += `<div class="cv-xi"><div><div class="mu xs" style="margin-bottom:6px">${mine ? 'Senin ilk 11\'in' : 'Muhtemel ilk 11'} · ${fm}</div>${pitch}</div><div class="cv-side">
      <div class="card"><h3>Teknik direktör</h3><div class="row" style="margin:8px 0"><b class="grow">${c.mgr === 'me' ? esc(S.me.name) + ' (siz)' : m ? esc(m.name) : 'Koltuk boş'}</b>${m ? `<span class="pill">İtibar ${m.rep}</span>` : ''}</div>
        ${m ? `<div class="row wrap" style="gap:6px"><span class="pill gold">${rep.style.n}</span><span class="pill">${rep.form}</span></div><p class="mu sm">${rep.style.d}</p>` : `<p class="mu sm">Kulüp yeni teknik direktör arıyor.</p>${!S.club || S.club !== c.id ? `<button class="btn sm" data-act="apply" data-id="${c.id}">Başvur</button>` : ''}`}</div>
      <div class="card"><h3>Gözlem notu</h3><p class="tx2 sm" style="margin:6px 0 0">${esc(rep.tip)}</p>${rep.inj.length ? `<p class="mu xs">Eksikler: ${esc(rep.inj.join(', '))}</p>` : ''}</div>
      <div class="card"><h3>Kilit oyuncular</h3><div class="list" style="margin-top:6px">${keyP.map(p => `<button class="li" data-pid="${p.id}">${posB(p.pos)}${face(p, 30)}<span class="grow ell">${esc(p.name)}</span>${curS(p)}</button>`).join('')}${top && top.st.goals ? `<div class="mu xs" style="padding:8px 4px 0">Takımın golcüsü: <b class="tx2">${esc(top.name)}</b> (${top.st.goals} gol)</div>` : ''}</div></div>
      <div class="card"><h3>Yedekler</h3><div class="list" style="margin-top:6px">${bench.slice(0, 9).map(p => `<button class="li" data-pid="${p.id}">${posB(p.pos)}<span class="grow ell sm">${esc(p.name)}</span><span class="mu xs">${Game.age(p)}</span>${curS(p)}</button>`).join('')}</div></div></div></div>`;
  } else if (cur === 'sq') {
    const order = { GK: 0, CB: 1, LB: 2, RB: 3, DM: 4, CM: 5, LM: 6, RM: 6, AM: 7, LW: 8, RW: 8, ST: 9 };
    const SK = UI.tab.cvSort || 'pos', SD = UI.tab.cvDir || 1;
    const COLS = [['pos', 'Mevki', p => order[p.pos] ?? 5], ['name', 'Oyuncu', p => p.name], ['age', 'Yaş', p => Game.age(p)], ['ab', 'Yetenek', p => p.ca], ['pt', 'Potansiyel', p => (rp(p) || {}).pot || (kn(p) >= 70 ? p.pa : 0)], ['apps', 'Maç', p => p.st.apps || 0], ['gl', 'Gol', p => p.st.goals || 0], ['as', 'Asist', p => p.st.ast || 0], ['avg', 'Ort.', p => p.st.apps ? p.st.rsum / p.st.apps : 0], ['val', 'Değer', p => Game.marketValue(p)], ['wage', 'Maaş', p => p.wage], ['con', 'Sözleşme', p => p.contract || 0], ['xi', 'Rol', p => xiSet.has(p.id) ? 0 : 1]];
    const sc = COLS.find(x => x[0] === SK) || COLS[0];
    const ab = SK === 'ab' || SK === 'pt' || SK === 'val' || SK === 'apps' || SK === 'gl' || SK === 'as' || SK === 'avg' || SK === 'wage' ? -1 : 1;
    const list = sq.slice().sort((x, y) => { const u = sc[2](x), v = sc[2](y); return (typeof u === 'string' ? u.localeCompare(v, 'tr') : u - v) * SD * ab || (order[x.pos] - order[y.pos]); });
    const yr = Game.seasonYear();
    h += `<div class="row wrap" style="gap:6px;margin-bottom:10px">${[['pos', 'Mevkiye göre'], ['ab', 'Yeteneğe göre'], ['val', 'Piyasa değerine göre'], ['con', 'Sözleşmeye göre'], ['age', 'Yaşa göre']].map(([k, n]) => `<button class="chip ${SK === k ? 'on' : ''}" data-act="cvsort" data-k="${k}">${n}</button>`).join('')}</div>
      <div class="card flat cvw"><table class="cvt"><thead><tr>${COLS.map(([k, n]) => `<th class="c-${k} ${k === SK ? 'on' : ''}" data-act="cvsort" data-k="${k}">${n}${k === SK ? `<i>${SD > 0 ? '▲' : '▼'}</i>` : ''}</th>`).join('')}</tr></thead><tbody>
      ${list.map(p => { const left = (p.contract || 0) - yr; return `<tr data-pid="${p.id}" class="${xiSet.has(p.id) ? 'xi' : ''}"><td>${posB(p.pos)}</td><td class="c-name"><span class="nmw">${face(p, 26)}<span><b>${esc(p.name)}</b><small>${esc(p.nat || '')}${p.inj ? ' · <span style="color:var(--loss)">Sakat ' + p.inj + ' gün</span>' : ''}</small></span></span></td>
        <td class="num">${Game.age(p)}</td><td>${curS(p)}</td><td>${potS(p)}</td><td class="num">${p.st.apps || '–'}</td><td class="num">${p.st.goals || '–'}</td><td class="num">${p.st.ast || '–'}</td><td class="num">${p.st.apps ? (p.st.rsum / p.st.apps).toFixed(2) : '–'}</td>
        <td class="num">${money(Game.marketValue(p))}</td><td class="num">${money(p.wage)}<small class="mu">/hf</small></td>
        <td class="num" style="color:${left <= 0 ? 'var(--loss)' : left === 1 ? 'var(--warn)' : 'inherit'}">${p.loan ? 'Kiralık' : (p.contract || '–')}<small class="mu" style="display:block">${p.loan ? '' : left <= 0 ? 'Sezon sonu bitiyor' : left + ' yıl kaldı'}</small></td>
        <td>${xiSet.has(p.id) ? '<span class="pill green">İlk 11</span>' : '<span class="mu xs">Yedek</span>'}</td></tr>`; }).join('')}</tbody></table></div>
      <p class="mu xs" style="margin-top:8px">Yetenek ve potansiyel, kulübünün bu oyunculara dair bilgisine göre gösterilir. Gözlemci raporu geldikçe netleşir.</p>`;
  } else if (cur === 'fx') {
    const all = []; for (const r of S.fixtures[c.lg] || []) for (const x of r) if (x.h === c.id || x.a === c.id) all.push(x);
    const played = all.filter(x => x.hg != null).slice(-10).reverse(), next = all.filter(x => x.hg == null).slice(0, 6);
    const row = x => { const home = x.h === c.id, opp = home ? x.a : x.h; let res = ''; if (x.hg != null) { const gf = home ? x.hg : x.ag, ga = home ? x.ag : x.hg; const k = gf > ga ? 'G' : gf < ga ? 'M' : 'B'; res = `<span class="form"><i class="f-${k}">${k}</i></span><b class="num">${gf}–${ga}</b>`; } return `<button class="li" data-cid="${opp}"><span class="mu xs" style="width:54px">${shortD(x.d)}</span>${crest(opp, 24)}<span class="grow ell">${esc(Game.C(opp).name)} <span class="mu">(${home ? 'İ' : 'D'})</span></span>${res}</button>`; };
    h += `<div class="grid2"><div><div class="sec"><h2>Son maçlar</h2></div><div class="card flat list">${played.map(row).join('') || '<div class="empty">Henüz maç oynanmadı.</div>'}</div></div><div><div class="sec"><h2>Sıradaki maçlar</h2></div><div class="card flat list">${next.map(row).join('') || '<div class="empty">Fikstür yok.</div>'}</div></div></div>`;
  } else {
    h += `<div class="grid2"><div class="card"><h3>Kulüp</h3><div class="list" style="margin-top:6px">${[['Lig', esc(lg.name)], ['Stadyum', esc(c.stad || '–')], ['Kapasite', c.seats ? c.seats.toLocaleString('tr-TR') : '–'], ['Atmosfer', Game.atmo ? Game.atmoText(Game.atmo(c.id)) : '–'], ['Başkan', esc(c.chair.name)], ['İtibar', c.rep], ['Transfer bütçesi', money(c.budget || 0)]].map(([k, v]) => `<div class="li"><span class="grow mu sm">${k}</span><b class="sm">${v}</b></div>`).join('')}</div></div>
      <div class="card"><h3>Lig tablosu</h3><div class="list" style="margin-top:6px">${tb.slice(Math.max(0, pos - 4), Math.max(0, pos - 4) + 7).map((r, i) => `<button class="li ${r.id === c.id ? 'on' : ''}" data-cid="${r.id}"><span class="num mu" style="width:22px">${tb.indexOf(r) + 1}</span>${crest(r.id, 20)}<span class="grow ell sm">${esc(Game.C(r.id).name)}</span><b class="num sm">${r.pts}</b></button>`).join('')}</div></div></div>`;
  }
  return h;
});
UI.act('cvsort', d => { if (UI.tab.cvSort === d.k) UI.tab.cvDir = -(UI.tab.cvDir || 1); else { UI.tab.cvSort = d.k; UI.tab.cvDir = 1; } UI.render(); });
})();
