// Maçlar: own fixtures, league tables (with zones and top scorers), domestic cup bracket, continental competitions
// (qualifying ties, league phase table, knockout bracket) and the country / club coefficient tables.
import { h, icon, btn, panel, pageHead, crest, seg, select, empty, formRow, tag, clubName } from '../ds/ui.js';
import { leagueChoices } from '../ds/leagues.js';
import { compLogo, compTitle } from '../ds/complogo.js';
import { table } from '../ds/table.js';
import { fmt, clubShort } from '../ds/football.js';
import { sel } from '../port.js';
import { register, go, refresh } from '../router.js';

const ui = { fx: 'all', league: null, view: 'all', cont: null };
/** The user's club; while out of work a stand-in that matches no fixture (tables and cups stay browsable). */
const me = () => sel.me().club || { id: -1, country: sel.me().person?.nat || 'TR', compId: null };
const isMine = (f) => f.home === me().id || f.away === me().id;
const oppOf = (f) => sel.club(f.home === me().id ? f.away : f.home);
const compsAll = () => (sel.comps ? sel.comps() : []);
const kindWord = { league: 'Lig', cup: 'Kupa', supercup: 'Süper Kupa', continental: 'Avrupa' };

/** W / D / L for our side of a played fixture. */
function outcome(f) {
  if (!f.result) return null;
  const us = f.home === me().id ? 0 : 1; const a = f.result[us], b = f.result[1 - us];
  if (a === b && f.res?.pens) { const p = f.res.pens; const pu = us === 0 ? p.h ?? p[0] : p.a ?? p[1]; const po = us === 0 ? p.a ?? p[1] : p.h ?? p[0]; return pu > po ? 'G' : 'M'; }
  return a > b ? 'G' : a < b ? 'M' : 'B';
}
const fxHref = (f) => (f.result ? `#/mac/${f.id}/sonuc` : `#/mac/${f.id}`);

// ------------------------------------------------------------------ fixtures
function fixtures() {
  if (!sel.me().club) return h('div', null, pageHead({ title: 'Fikstür', sub: 'Kulübün yok' }), panel(null, {}, h('div', { class: 'k-pn__b' }, empty('calendar', 'Fikstür bir kulüple gelir', 'İşe başladığında takımının maçları burada sıralanır. Puan durumları ve kupalar şimdiden açık.', btn('Puan durumu', { kind: 'sec', href: '#/maclar/lig' })))));
  const all = sel.fixtures({ clubId: me().id });
  const kindOf = (f) => sel.comp(f.compId)?.kind || 'league';
  const rows = all.filter((f) => ui.fx === 'all' || (ui.fx === 'league' ? kindOf(f) === 'league' : ui.fx === 'cup' ? ['cup', 'supercup'].includes(kindOf(f)) : kindOf(f) === 'continental'));
  const played = all.filter((f) => f.result);
  const rec = played.reduce((s, f) => { const o = outcome(f); s[o] = (s[o] || 0) + 1; return s; }, {});
  const next = all.find((f) => !f.result);
  const months = new Map();
  for (const f of rows) { const k = f.date.slice(0, 7); if (!months.has(k)) months.set(k, []); months.get(k).push(f); }
  return h('div', null,
    pageHead({ title: 'Fikstür', sub: `${sel.seasonLabel ? sel.seasonLabel() : `${sel.season()}/${String(sel.season() + 1).slice(2)}`} sezonu, ${all.length} maç`, kpis: [
      { l: 'Oynanan', v: String(played.length) }, { l: 'G / B / M', v: `${rec.G || 0} / ${rec.B || 0} / ${rec.M || 0}` }, { l: 'Sıradaki', v: next ? fmt.dm(next.date) : 'Yok' }] }),
    h('div', { class: 'cp-bar' }, seg([{ v: 'all', l: 'Tümü' }, { v: 'league', l: 'Lig' }, { v: 'cup', l: 'Kupa' }, { v: 'cont', l: 'Avrupa' }], ui.fx, (v) => { ui.fx = v; refresh(); }, { label: 'Turnuva' })),
    rows.length ? h('div', { class: 'cp-months' }, [...months].map(([k, list]) => panel(`${fmt.monthName(`${k}-15`)} ${k.slice(0, 4)}`, { flush: true, sub: `${list.length} maç` },
      h('ol', { class: 'cp-fx' }, list.map((f) => fxRow(f, f.id === next?.id))))))
      : panel(null, {}, h('div', { class: 'k-pn__b' }, empty('calendar', 'Bu filtrede maç yok', 'Kura çekildiğinde ya da takım bu turnuvaya katıldığında maçlar burada görünür.'))));
}
function fxRow(f, isNext) {
  const o = sel.club(f.home === me().id ? f.away : f.home); const home = f.home === me().id; const comp = sel.comp(f.compId); const r = outcome(f);
  return h('li', { class: ['cp-fx__r', isNext && 'is-next'] }, h('a', { href: fxHref(f) },
    h('span', { class: 'cp-fx__d' }, h('b', null, fmt.dayNum(f.date)), h('small', null, fmt.day3(f.date))),
    h('span', { class: 'cp-fx__c ell' }, comp ? compLogo(comp, 18) : null, h('small', { class: 'ell' }, [comp?.name, typeof f.round === 'number' ? `${f.round}. hafta` : (f.round || f.stageName)].filter(Boolean).join(', '))),
    h('span', { class: 'cp-fx__o ell' }, crest(o, 22), h('b', { class: 'ell' }, o.name), h('small', { class: 'mu' }, home ? 'İç saha' : 'Deplasman')),
    h('span', { class: 'cp-fx__s' }, f.result ? [h('i', { class: ['cp-res', `k-form--${r}`] }, r), h('b', { class: 'num' }, `${f.result[0]}–${f.result[1]}`)] : isNext ? tag('Sıradaki', 'acc') : h('span', { class: 'mu' }, f.time || ''))));
}

// ------------------------------------------------------------------ league table
function leagueComps() {
  const ls = compsAll().filter((c) => c.kind === 'league');
  const myC = me().country || sel.comp(me().compId)?.country;
  return ls.sort((a, b) => (a.country === myC ? 0 : 1) - (b.country === myC ? 0 : 1) || String(a.country).localeCompare(String(b.country)) || a.tier - b.tier);
}
const CONT_WORD = { cl: 'Avrupa: 1. turnuva', el: 'Avrupa: 2. turnuva', cf: 'Avrupa: 3. turnuva' };
/** Zone of a table position from the competition's places. */
function zoneOf(comp, pos, n) {
  const pl = comp.places || {};
  const cont = pl.continental || [];
  // places.continental is [{comp:'ASK'|'AK'|'AFK', from, to}] (season/setup.js continentalZones); older saves used {n|count}.
  let i = 0;
  for (const c of cont) {
    const from = c.from ?? i + 1, to = c.to ?? i + (c.n ?? c.count ?? 1); i = to;
    if (pos < from || pos > to) continue;
    const key = c.comp || c.key;
    const k = key === 'ASK' ? 'cl' : key === 'AFK' ? 'cf' : key === 'AK' ? 'el' : from === 1 ? 'cl' : 'el';
    const named = compsAll().find((x) => x.kind === 'continental' && (x.key === key || x.id === key));
    return { k, l: named?.name || CONT_WORD[k] };
  }
  if (pl.promote && pos <= pl.promote) return { k: 'up', l: 'Üst lige çıkış' };
  if (pl.promotePlayoff && pos <= (pl.promote || 0) + pl.promotePlayoff) return { k: 'po', l: 'Baraj' };
  if (pl.relegate && pos > n - pl.relegate) return { k: 'down', l: 'Küme düşme' };
  if (pl.relegatePlayoff && pos > n - pl.relegate - pl.relegatePlayoff) return { k: 'po', l: 'Baraj' };
  return null;
}
function league() {
  const ls = leagueComps();
  if (!ls.length) return h('div', null, pageHead({ title: 'Puan durumu' }), empty('comps', 'Lig yok', 'Bu dünyada lig bulunamadı.'));
  if (!ui.league || !ls.some((c) => String(c.id) === String(ui.league))) ui.league = String(me().compId ?? ls[0].id);
  const comp = sel.comp(+ui.league) || ls[0];
  const rows = sel.table(comp.id).map((r, i) => ({ ...r, pos: r.pos || i + 1, club: r.club || sel.club(r.clubId) }));
  const n = rows.length;
  const mine = rows.find((r) => r.clubId === me().id);
  const nf = sel.nextFixture(); const nextOpp = nf && nf.compId === comp.id ? (nf.home === me().id ? nf.away : nf.home) : null;
  const games = rows.reduce((s, r) => s + (r.p || 0), 0) / 2; const goals = rows.reduce((s, r) => s + (r.gf || 0), 0);
  const view = ui.view === 'form' ? rows.slice().sort((a, b) => formPts(b) - formPts(a)) : rows;
  const zones = new Map();
  const cols = [
    { k: 'pos', l: '#', w: '44px', num: true, cell: (r) => { const z = zoneOf(comp, r.pos, n); if (z) zones.set(z.k, z.l); return h('span', { class: ['cp-pos', z && `cp-z--${z.k}`] }, r.pos); } },
    { k: 'club', l: 'Takım', sticky: true, cell: (r) => h('a', { class: 'cp-club', href: `#/kulupler/${r.clubId}` }, crest(r.club, 22), h('span', { class: 'ell k-nophone', title: r.club?.name }, r.club?.name), h('span', { class: 'k-onphone', title: r.club?.name }, clubShort(r.club))) },
    { k: 'p', l: 'O', num: true, tip: 'Oynanan', cell: (r) => r.p },
    { k: 'w', l: 'G', num: true, phone: false, tip: 'Galibiyet', cell: (r) => r.w },
    { k: 'd', l: 'B', num: true, phone: false, tip: 'Beraberlik', cell: (r) => r.d },
    { k: 'l', l: 'M', num: true, phone: false, tip: 'Mağlubiyet', cell: (r) => r.l },
    { k: 'gf', l: 'AG', num: true, tip: 'Atılan gol', phone: false, cell: (r) => r.gf },
    { k: 'ga', l: 'YG', num: true, tip: 'Yenilen gol', phone: false, cell: (r) => r.ga },
    { k: 'gd', l: 'AV', num: true, tip: 'Averaj', cell: (r) => fmt.signed((r.gf || 0) - (r.ga || 0)) },
    { k: 'form', l: 'Form', phone: false, cell: (r) => ((r.form || []).length ? formRow((r.form || []).slice(-5)) : h('span', { class: 'mu' }, '–')) },
    { k: 'pts', l: 'P', num: true, tip: 'Puan', cell: (r) => h('b', null, r.pts) },
  ];
  const tbl = table({ id: 'league', rows: view, cols, rowClass: (r) => [r.clubId === me().id && 'is-me', r.clubId === nextOpp && 'is-next'].filter(Boolean).join(' '), onRow: (r) => go(`#/kulupler/${r.clubId}`) });
  const scorers = sel.topScorers ? sel.topScorers(comp.id, 10) : [];
  return h('div', null,
    pageHead({ title: compTitle(comp), sub: `${sel.seasonLabel ? sel.seasonLabel() : sel.season()}, ${n} takım`, kpis: mine ? [
      { l: 'Sıramız', v: `${mine.pos}.` }, { l: 'Lider farkı', v: `${(rows[0].pts || 0) - (mine.pts || 0)}`, sub: 'puan' }, { l: 'Gol ortalaması', v: games ? fmt.dec(goals / games, 1) : '–' }] : [{ l: 'Gol ortalaması', v: games ? fmt.dec(goals / games, 1) : '–' }] }),
    h('div', { class: 'cp' },
      h('section', { class: 'k-pn cp-main' },
        h('header', { class: 'k-pn__h cp-main__h' }, h('h2', { class: 't-h' }, 'Puan tablosu'), h('span', { class: 'grow' }),
          ls.length > 1 ? select(leagueChoices(ls, { countries: sel.world?.()?.countries, value: (c) => String(c.id) }), ui.league, (v) => { ui.league = v; refresh(); }, { label: 'Lig', showSub: true }) : null,
          seg([{ v: 'all', l: 'Genel' }, { v: 'form', l: 'Son 5 maç' }], ui.view, (v) => { ui.view = v; refresh(); }, { label: 'Görünüm', size: 's' })),
        tbl,
        h('ul', { class: 'cp-legend' }, [...zones].map(([k, l]) => h('li', null, h('i', { class: `cp-z--${k}` }), l)), nextOpp ? h('li', null, h('i', { class: 'cp-z--next' }), 'Sıradaki rakip') : null)),
      h('aside', { class: 'cp-side' },
        panel('Gol krallığı', { flush: true }, scorers.length ? h('ol', { class: 'cp-sc' }, scorers.map((x, i) => { const p = x.player || (x.pid != null ? sel.player(x.pid) : null) || x; const c = sel.club(x.clubId ?? p.clubId);
          return h('li', null, h('span', { class: 'num mu' }, i + 1), h('a', { class: 'ell', href: `#/oyuncu/${x.pid ?? p.id}` }, x.name || p.name), c ? crest(c, 18) : null, h('b', { class: 'num' }, x.g ?? x.goals ?? 0)); }))
          : h('div', { class: 'k-pn__b' }, empty('ball', 'Henüz gol yok', 'Lig başladığında golcüler burada sıralanır.'))),
        roundPanel(comp))));
}
const formPts = (r) => (r.form || []).slice(-5).reduce((s, x) => s + (x === 'G' ? 3 : x === 'B' ? 1 : 0), 0);
function roundPanel(comp) {
  const today = sel.date();
  const fxs = sel.fixtures({ compId: comp.id });
  const last = fxs.filter((f) => f.result).slice(-1)[0];
  const ref = last ? last.date : (fxs[0]?.date || today);
  const round = last?.round ?? fxs[0]?.round;
  const list = round != null ? fxs.filter((f) => f.round === round) : fxs.filter((f) => Math.abs(fmt.diff(ref, f.date)) <= 2);
  if (!list.length) return null;
  return panel(round != null ? `${round}. hafta` : 'Son hafta', { flush: true, sub: last ? 'Sonuçlar' : 'Program' },
    h('ol', { class: 'cp-rd' }, list.slice(0, 12).map((f) => { const a = sel.club(f.home), b = sel.club(f.away);
      return h('li', { class: isMine(f) ? 'is-me' : '' }, h('span', { class: 'ell ra' }, clubShort(a)), crest(a, 16), h('b', { class: 'num' }, f.result ? `${f.result[0]}–${f.result[1]}` : fmt.dm(f.date)), crest(b, 16), h('span', { class: 'ell' }, clubShort(b))); })));
}

// ------------------------------------------------------------------ knockout helpers
function tieView(t) {
  const fx = (t.fixtures || []).map((id) => sel.fixture(id)).filter(Boolean);
  const agg = { [t.a]: 0, [t.b]: 0 }; let played = false;
  for (const f of fx) if (f.result) { played = true; agg[f.home] += f.result[0]; agg[f.away] += f.result[1]; }
  return { a: sel.club(t.a), b: sel.club(t.b), sa: played ? agg[t.a] : null, sb: played ? agg[t.b] : null, w: t.winner, date: fx[0]?.date, mine: t.a === me().id || t.b === me().id, fx };
}
function tieEl(t) {
  const v = tieView(t);
  const side = (c, sc, won) => h('div', { class: ['cp-tie__s', won && 'is-won', v.w != null && !won && 'is-out'] }, crest(c, 18), h('span', { class: 'ell' }, clubShort(c) || 'Belli değil'), h('b', { class: 'num' }, sc ?? ''));
  const href = v.fx[0] ? fxHref(v.fx[v.fx.length - 1].result ? v.fx[v.fx.length - 1] : v.fx[0]) : null;
  return h(href ? 'a' : 'div', { class: ['cp-tie', v.mine && 'is-me'], href }, side(v.a, v.sa, v.w === t.a), side(v.b, v.sb, v.w === t.b),
    v.sa == null && v.date ? h('small', { class: 'cp-tie__d' }, fmt.dm(v.date)) : null);
}
function stageCol(comp, st) {
  return h('section', { class: 'cp-col' }, h('h3', { class: 't-s cp-col__h' }, st.name, st.legs === 2 ? h('small', { class: 'mu' }, ' çift maç') : null),
    st.ties?.length ? h('div', { class: 'cp-col__l' }, st.ties.map(tieEl))
      : h('div', { class: 'cp-tbd' }, icon('calendar', { size: 18 }), h('span', null, st.dates?.[0] ? `Kura sonrası, ${fmt.dm(st.dates[0])}` : 'Kura çekilmedi')));
}
function bracket(comp) {
  if (!comp.stages?.length) {
    // mock fallback: list the competition's fixtures by round
    const fxs = sel.fixtures({ compId: comp.id });
    if (!fxs.length) return h('div', { class: 'k-pn__b' }, empty('comps', 'Kura bekleniyor', 'Eşleşmeler kuradan sonra burada görünür.'));
    const by = new Map(); for (const f of fxs) { const k = f.round || 'Tur'; if (!by.has(k)) by.set(k, []); by.get(k).push(f); }
    return h('div', { class: 'cp-br' }, [...by].map(([k, list]) => h('section', { class: 'cp-col' }, h('h3', { class: 't-s cp-col__h' }, k), h('div', { class: 'cp-col__l' }, list.map((f) => tieEl({ a: f.home, b: f.away, fixtures: [f.id], winner: null }))))));
  }
  const ko = comp.stages.filter((s) => s.type === 'ko');
  return h('div', { class: 'cp-br' }, ko.map((st) => stageCol(comp, st)));
}
/** Where we stand in a knockout cup, in words: the current tie, a bye, the next draw, or how we went out. */
function cupStatus(comp) {
  const id = me().id; const ko = (comp.stages || []).filter((s) => s.type === 'ko');
  if (!ko.length) return { text: 'Kupada yoldayız' };
  const oppName = (t) => clubName(sel.club(t.a === id ? t.b : t.a));
  let k = -1; ko.forEach((s, i) => { if (s.ties?.some((t) => t.a === id || t.b === id)) k = i; });
  const drawOf = (s) => (s?.dates?.[0] ? `kura sonrası ${fmt.dm(s.dates[0])}` : 'kura bekleniyor');
  if (k < 0) {
    const bye = (comp.ext?.byes || []).includes(id);
    if (bye) return { text: `1. turu bay geçiyoruz; ilk maçımız ${ko[1]?.name || '2. tur'}, ${drawOf(ko[1])}`, kpi: { l: 'İlk maç', v: ko[1]?.name || '2. tur' } };
    return { text: comp.teams && !comp.teams.includes(id) ? 'Bu kupada yer almıyoruz' : `İlk tur, ${drawOf(ko[0])}` };
  }
  const s = ko[k]; const t = s.ties.find((x) => x.a === id || x.b === id); const v = tieView(t);
  if (t.winner != null && t.winner !== id) return { text: `Kupaya veda ettik: ${s.name}, ${oppName(t)}${v.sa != null ? ` (${t.a === id ? v.sa : v.sb}–${t.a === id ? v.sb : v.sa})` : ''}`, kpi: { l: 'Elendiğimiz tur', v: s.name } };
  if (t.winner === id) return k === ko.length - 1 ? { text: 'Kupayı kazandık', kpi: { l: 'Sonuç', v: 'Şampiyon' } } : { text: `${s.name} geçildi; ${ko[k + 1].name}, ${drawOf(ko[k + 1])}`, kpi: { l: 'Sıradaki tur', v: ko[k + 1].name } };
  return { text: `${s.name}: ${oppName(t)}${v.date ? `, ${fmt.long(v.date)}` : ''}`, kpi: { l: 'Şu anki tur', v: s.name } };
}
function cup() {
  const myC = me().country || sel.comp(me().compId)?.country;
  const cups = compsAll().filter((c) => (c.kind === 'cup' || c.kind === 'supercup') && (!c.country || c.country === myC)).sort((a, b) => (a.kind === 'cup' ? 0 : 1) - (b.kind === 'cup' ? 0 : 1));
  if (!cups.length) return h('div', null, pageHead({ title: 'Kupa' }), panel(null, {}, h('div', { class: 'k-pn__b' }, empty('comps', 'Kupa yok', 'Bu ülkede yerel kupa bulunmuyor.'))));
  const cur = cups[0];
  const st = cupStatus(cur);
  return h('div', null,
    pageHead({ title: compTitle(cur), sub: st.text, kpis: [st.kpi, { l: 'Tur sayısı', v: String(cur.stages ? cur.stages.filter((s) => s.type === 'ko').length : '–') }].filter(Boolean) }),
    cups.map((c) => panel(compTitle(c, c.name, 22), { flush: true, sub: kindWord[c.kind] }, h('div', { class: 'cp-scroll' }, bracket(c)))));
}

// ------------------------------------------------------------------ continental
function continental() {
  const cs = compsAll().filter((c) => c.kind === 'continental').sort((a, b) => (a.tier || 9) - (b.tier || 9));
  if (!cs.length) return h('div', null, pageHead({ title: 'Avrupa' }), panel(null, {}, h('div', { class: 'k-pn__b' }, empty('globe', 'Avrupa turnuvası yok', 'Bu dünyada kıta turnuvası bulunmuyor.'))));
  const mineC = cs.find((c) => (c.teams || []).includes(me().id) || c.stages?.some((s) => (s.teams || []).includes(me().id)));
  if (!ui.cont || !cs.some((c) => String(c.id) === ui.cont)) ui.cont = String((mineC || cs[0]).id);
  const comp = cs.find((c) => String(c.id) === ui.cont);
  const lpIdx = comp.stages ? comp.stages.findIndex((s) => s.type === 'leaguePhase' || s.type === 'league') : -1;
  const lp = lpIdx >= 0 ? comp.stages[lpIdx] : null;
  const pre = comp.stages ? comp.stages.slice(0, Math.max(0, lpIdx)).filter((s) => s.type === 'ko') : [];
  const post = comp.stages ? comp.stages.slice(lpIdx + 1).filter((s) => s.type === 'ko') : [];
  let lpTable = null;
  if (lp) {
    const rows = (lp.teams?.length ? sel.table(comp.id, lpIdx) : []).map((r, i) => ({ ...r, pos: r.pos || i + 1, club: r.club || sel.club(r.clubId) }));
    lpTable = rows.length ? table({ id: 'cont-lp', rows, rowClass: (r) => (r.clubId === me().id ? 'is-me' : ''), onRow: (r) => go(`#/kulupler/${r.clubId}`), cols: [
      { k: 'pos', l: '#', w: '44px', num: true, cell: (r) => h('span', { class: ['cp-pos', r.pos <= 8 ? 'cp-z--cl' : r.pos <= 24 ? 'cp-z--po' : 'cp-z--down'] }, r.pos) },
      { k: 'club', l: 'Takım', sticky: true, cell: (r) => h('span', { class: 'cp-club' }, crest(r.club, 22), h('span', { class: 'ell' }, clubName(r.club))) },
      { k: 'p', l: 'O', num: true, cell: (r) => r.p }, { k: 'w', l: 'G', num: true, cell: (r) => r.w }, { k: 'd', l: 'B', num: true, cell: (r) => r.d }, { k: 'l', l: 'M', num: true, cell: (r) => r.l },
      { k: 'gd', l: 'AV', num: true, cell: (r) => fmt.signed((r.gf || 0) - (r.ga || 0)) }, { k: 'pts', l: 'P', num: true, cell: (r) => h('b', null, r.pts) }] })
      : h('div', { class: 'k-pn__b' }, empty('globe', 'Lig aşaması henüz başlamadı', `${lp.dates?.[0] ? `İlk maçlar ${fmt.long(lp.dates[0])}.` : ''} İlk 8 doğrudan son 16 turuna çıkar, 9–24 arası eleme play-off oynar.`));
  }
  // before the first league-phase result: the pots (the engine's own once drawn, else projected from the entrants)
  const lpStarted = lp && sel.fixtures({ compId: comp.id }).some((f) => f.stage === lpIdx && f.result);
  const pots = lp && !lpStarted ? lpPots(comp, lpIdx, cs) : null;
  const myPot = pots ? pots.pots.findIndex((p) => p.some((e) => e.id === me().id || e.alt === me().id)) : -1;
  if (pots) lpTable = potsView(comp, lp, pots);
  return h('div', null,
    pageHead({ title: comp.name, mark: compLogo(comp, 66), sub: contSub(comp, mineC), kpis: myPot >= 0 ? [{ l: pots.final ? 'Torbamız' : 'Torbamız (tahmini)', v: `${myPot + 1}.` }] : null }),
    h('div', { class: 'cp-bar' }, seg(cs.map((c) => ({ v: String(c.id), l: c.name })), ui.cont, (v) => { ui.cont = v; refresh(); }, { label: 'Turnuva' })),
    pre.length ? panel('Ön eleme', { flush: true }, h('div', { class: 'cp-scroll' }, h('div', { class: ['cp-br', pre.length === 1 && 'cp-br--one'] }, pre.map((st) => stageCol(comp, st))))) : null,
    lp ? panel(lp.name, { flush: true, sub: pots ? (pots.final ? 'Kura çekildi' : 'Kura öncesi torbalar') : lp.teams?.length ? `${lp.teams.length} takım` : null }, lpTable) : null,
    post.length ? panel('Eleme turları', { flush: true }, h('div', { class: 'cp-scroll' }, h('div', { class: 'cp-br' }, post.map((st) => stageCol(comp, st))))) : null,
    !comp.stages ? panel('Eşleşmeler', { flush: true }, h('div', { class: 'cp-scroll' }, bracket(comp))) : null);
}

/**
 * League-phase pots. Once drawn: the engine's pots. Before: the same rule the draw uses (36 entrants by club
 * coefficient, cut into P slices of 36/P): direct entrants, our play-off winners and, for the lower cups, the
 * losers of the play-off one level up. An undecided tie is placed as if the higher-coefficient side goes through.
 * @returns {{pots: {id:number, alt?:number, from?:string}[][], final: boolean}}
 */
function lpPots(comp, lpIdx, cs) {
  const st = comp.stages[lpIdx]; const P = comp.format?.pots || 4;
  if (st.meta?.pots?.length) return { pots: st.meta.pots.map((p) => p.map((id) => ({ id }))), final: true };
  const co = (id) => (sel.clubCoeff ? sel.clubCoeff(id) : 0);
  const up = comp.tier > 1 ? cs.find((c) => c.tier === comp.tier - 1) : null;
  const slot = (t, win, from) => {
    if (t.winner != null) return { id: win ? t.winner : t.winner === t.a ? t.b : t.a };
    const [hi, lo] = co(t.a) >= co(t.b) ? [t.a, t.b] : [t.b, t.a];
    return { id: win ? hi : lo, alt: win ? lo : hi, from };
  };
  const ties = (c) => (c?.stages?.[0]?.type === 'ko' ? c.stages[0].ties || [] : []);
  const all = (comp.ext?.direct || []).map((id) => ({ id }))
    .concat(ties(comp).map((t) => slot(t, true, 'Baraj galibi')), ties(up).map((t) => slot(t, false, `${up.short || up.name} barajından`)))
    .filter((e) => e.id != null);
  all.sort((a, b) => co(b.id) - co(a.id));
  const size = all.length / P; const pots = [];
  for (let i = 0; i < P; i++) pots.push(all.slice(Math.round(i * size), Math.round((i + 1) * size)));
  return { pots, final: !all.some((e) => e.alt != null) };
}
/** The pots as columns; inside each pot the clubs sit under their country (same-country clubs never meet). */
function potsView(comp, lp, { pots, final }) {
  const nat = new Map(sel.coefficients().map((r, i) => [r.code, { name: r.name, rank: r.rank ?? i + 1 }]));
  const co = (id) => (sel.clubCoeff ? sel.clubCoeff(id) : null);
  const n = pots.reduce((s, p) => s + p.length, 0); const per = Math.round((comp.format?.matches || 8) / pots.length);
  const club = (e) => { const c = sel.club(e.id); const alt = e.alt != null ? sel.club(e.alt) : null; const k = co(e.id);
    return h('li', { class: ['cp-pot__t', (e.id === me().id || e.alt === me().id) && 'is-me', alt && 'is-tbd'] }, crest(c, 18),
      h('span', { class: 'cp-pot__nm' }, h('a', { class: 'ell', href: `#/kulupler/${e.id}` }, clubShort(c)), alt ? h('small', { class: 'ell' }, `${e.from}, ya da ${clubShort(alt)}`) : null),
      k != null ? h('b', { class: 'num' }, fmt.dec(k, 1)) : null); };
  const group = (p) => { const by = new Map();
    for (const e of p) { const cc = sel.club(e.id)?.country || '?'; if (!by.has(cc)) by.set(cc, []); by.get(cc).push(e); }
    return [...by].sort((a, b) => (nat.get(a[0])?.rank ?? 99) - (nat.get(b[0])?.rank ?? 99))
      .map(([cc, list]) => h('li', { class: 'cp-pot__c' }, h('span', { class: 'cp-pot__cn' }, nat.get(cc)?.name || cc), h('ul', null, list.map(club)))); };
  return h('div', { class: 'cp-pots-w' },
    h('p', { class: 'cp-pots__lead' }, `${n} takım katsayıya göre ${pots.length} torbaya ayrılır. Her takım ${per === 2 ? 'her torbadan iki' : 'her torbadan bir'} rakiple oynar; aynı ülkeden takımlar eşleşmez.${lp.dates?.[0] ? ` İlk maçlar ${fmt.long(lp.dates[0])}.` : ''} İlk 8 doğrudan son 16 turuna çıkar, 9–24 arası eleme play-off oynar.`),
    h('div', { class: ['cp-pots', pots.length === 6 && 'cp-pots--6'] }, pots.map((p, i) => h('section', { class: 'cp-pot', 'aria-label': `${i + 1}. torba` },
      h('header', { class: 'cp-pot__h' }, h('b', { class: 'cp-pot__no' }, i + 1), h('span', null, 'torba'), h('small', { class: 'num' }, `${p.length} takım`)),
      h('ul', { class: 'cp-pot__l' }, group(p))))),
    final ? null : h('p', { class: 'cp-pots__note' }, 'Baraj eşleşmelerinde katsayısı yüksek takımın turu geçeceği varsayıldı. Torbalar baraj turundan sonra kesinleşir.'));
}

// ------------------------------------------------------------------ coefficients
function coefficients() {
  const rows = sel.coefficients();
  const myC = me().country || sel.comp(me().compId)?.country;
  const yrs = rows[0]?.y?.length || 5; const s0 = sel.season();
  const clubs = sel.clubCoefficients ? sel.clubCoefficients(30) : [];
  const mine = rows.find((r) => r.code === myC);
  return h('div', null,
    pageHead({ title: 'Katsayılar', sub: 'Son beş sezonun puanları; ülke sıralaması Avrupa kontenjanını belirler', kpis: mine ? [{ l: 'Ülke sırası', v: `${mine.rank ?? rows.indexOf(mine) + 1}.` }, { l: 'Toplam', v: fmt.dec(mine.pts, 1) }] : [] }),
    h('div', { class: 'cp' },
      panel('Ülkeler', { flush: true }, table({ id: 'coef', rows, rowClass: (r) => (r.code === myC ? 'is-me' : ''), cols: [
        { k: 'rank', l: '#', w: '44px', num: true, cell: (r) => r.rank ?? rows.indexOf(r) + 1 },
        { k: 'name', l: 'Ülke', sticky: true, cell: (r) => r.name },
        ...Array.from({ length: yrs }, (_, i) => ({ k: `y${i}`, l: `${String(s0 - yrs + i).slice(2)}/${String(s0 - yrs + i + 1).slice(2)}`, num: true, phone: false, cell: (r) => fmt.dec(r.y?.[i] ?? 0, 1) })),
        { k: 'pts', l: 'Toplam', num: true, cell: (r) => h('b', null, fmt.dec(r.pts, 1)) }] })),
      clubs.length ? panel('Kulüpler', { flush: true, sub: 'İlk 30' }, table({ id: 'coef-club', rows: clubs.map((x, i) => ({ ...x, i: i + 1 })), rowClass: (r) => (r.club.id === me().id ? 'is-me' : ''), onRow: (r) => go(`#/kulupler/${r.club.id}`), cols: [
        { k: 'i', l: '#', w: '44px', num: true, cell: (r) => r.i },
        { k: 'club', l: 'Kulüp', sticky: true, cell: (r) => h('span', { class: 'cp-club' }, crest(r.club, 20), h('span', { class: 'ell' }, clubName(r.club))) },
        { k: 'pts', l: 'Puan', num: true, cell: (r) => h('b', null, fmt.dec(r.pts, 1)) }] })) : null));
}

register({ id: 'fixtures', path: 'maclar', section: 'comps', title: 'Fikstür', render: fixtures });
register({ id: 'league', path: 'maclar/lig', section: 'comps', title: 'Puan durumu', render: league });
register({ id: 'cup', path: 'maclar/kupa', section: 'comps', title: 'Kupa', render: cup });
register({ id: 'continental', path: 'maclar/avrupa', section: 'comps', title: 'Avrupa', render: continental });
register({ id: 'coefficients', path: 'maclar/katsayi', section: 'comps', title: 'Katsayılar', render: coefficients });

/** Continental header line: whether we are in it and, if so, our next game in it (date and opponent) or that our run is over. */
function contSub(comp, mineC) {
  if (!mineC || mineC.id !== comp.id) return 'Bu sezon bu turnuvada değiliz';
  const myId = sel.me().club?.id;
  const fx = (sel.fixtures({ clubId: myId, compId: comp.id }) || []).slice().sort((a, b) => String(a.date).localeCompare(String(b.date)));
  const nx = fx.find((f) => !f.result);
  if (!nx) return fx.length ? 'Bu sezonki yolculuğumuz bitti' : 'Bu turnuvadayız; kura çekilince ilk rakibimiz belli olur';
  const opp = sel.club(nx.home === myId ? nx.away : nx.home);
  return `Bu turnuvadayız. Sıradaki maçımız ${fmt.long(nx.date)}${opp ? `, rakip ${clubName(opp)} (${nx.home === myId ? 'iç saha' : 'deplasman'})` : ''}`;
}
