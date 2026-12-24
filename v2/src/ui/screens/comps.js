// Maçlar: own fixtures, league tables (with zones and top scorers), domestic cup bracket, continental competitions
// (qualifying ties, league phase table, knockout bracket) and the country / club coefficient tables.
import { h, icon, btn, panel, pageHead, crest, seg, select, empty, formRow, formLetter, tag, clubName, flag } from '../ds/ui.js';
import { tl } from '../../i18n/i18n.js';
import { leagueChoices } from '../ds/leagues.js';
import { compLogo, compTitle } from '../ds/complogo.js';
import { table } from '../ds/table.js';
import { fmt, clubShort, expText } from '../ds/football.js';
import { s } from '../ds/dom.js';
import { ctxOn, ctxBtn } from '../ds/ctxmenu.js';
import { sel } from '../port.js';
import { register, go, refresh } from '../router.js';

const ui = { fx: 'all', fxSt: 'all', fxVen: 'all', league: null, view: 'all', lsort: null, lead: 'g', round: null, cont: null };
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

// ------------------------------------------------------------------ shared: opponent strength, aggregates
/** League rank-like strength of a club: the media's pre-season rank blended with the current table position once a few rounds are in. */
function strengthRank(clubId, tbl) {
  const c = sel.club(clubId); const media = c?.board?.expectation?.rank ?? null;
  const row = tbl ? tbl.find((r) => r.clubId === clubId) : null;
  if (row && (row.p || 0) >= 3) return media != null ? (media + (row.pos || 0) * 2) / 3 : row.pos;
  return media;
}
/** Kolay / Dengeli / Zor for one of our fixtures: league opponents by strength rank, the rest by reputation; playing away counts against us. */
function difficulty(f, tbl) {
  const o = oppOf(f); const away = f.away === me().id; const myc = sel.club(me().id);
  let d;
  const sameLeague = o && myc && o.compId != null && o.compId === myc.compId;
  if (sameLeague) { const a = strengthRank(me().id, tbl), b = strengthRank(o.id, tbl); if (a == null || b == null) return null; d = (a - b) + (away ? 2 : -1); }
  else { if (o?.rep == null || myc?.rep == null) return null; d = (o.rep - myc.rep) + (away ? 2 : -1); }
  return d >= 4 ? { k: 'hi', l: 'Zor' } : d <= -5 ? { k: 'ok', l: 'Kolay' } : { k: 'md', l: 'Dengeli' };
}
/** Our goals in a played fixture as surnames ("Kaya 2, Demir"). */
function ourScorers(f) {
  const side = f.home === me().id ? 0 : 1; const n = new Map();
  for (const e of f.events?.ev || []) if (e.t === 'goal' && e.side === side && !e.og && e.by != null) n.set(e.by, (n.get(e.by) || 0) + 1);
  return [...n].map(([id, k]) => { const p = sel.player(id); const nm = p ? String(p.name).split(' ').slice(-1)[0] : '?'; return k > 1 ? `${nm} ${k}` : nm; }).join(', ');
}
const xgOf = (f, side) => { const v = f.events?.stats?.xg?.[side]; return typeof v === 'number' ? v : null; };
/** One menu for a fixture row: preview or report, opponent, tactics against them, the table. */
function fxMenu(f) {
  const o = oppOf(f); const next = sel.nextFixture()?.id === f.id;
  return [
    f.result ? { l: 'Maç raporu', icon: 'doc', href: `#/mac/${f.id}/sonuc` } : { l: 'Maç önizlemesi', icon: 'whistle', href: `#/mac/${f.id}` },
    next ? { l: 'Rakip taktiği', icon: 'columns', href: '#/taktik/rakip', hint: 'Taktik' } : null,
    o ? { l: `${clubShort(o)} kulübünü aç`, icon: 'shield', href: `#/kulupler/${o.id}` } : null,
    '-',
    sel.comp(f.compId)?.kind === 'league' ? { l: 'Puan durumu', icon: 'comps', run: () => { ui.league = String(f.compId); go('#/maclar/lig'); } } : { l: 'Turnuva', icon: 'comps', href: sel.comp(f.compId)?.kind === 'continental' ? '#/maclar/avrupa' : '#/maclar/kupa' }];
}

// ------------------------------------------------------------------ fixtures
function fixtures() {
  if (!sel.me().club) return h('div', null, pageHead({ title: 'Fikstür', sub: 'Kulübün yok' }), panel(null, {}, h('div', { class: 'k-pn__b' }, empty('calendar', 'Fikstür bir kulüple gelir', 'İşe başladığında takımının maçları burada sıralanır. Puan durumları ve kupalar şimdiden açık.', btn('Puan durumu', { kind: 'sec', href: '#/maclar/lig' })))));
  const all = sel.fixtures({ clubId: me().id });
  const kindOf = (f) => sel.comp(f.compId)?.kind || 'league';
  const myComp = sel.club(me().id)?.compId; let tbl = null; try { tbl = myComp != null ? sel.table(myComp) : null; } catch { tbl = null; }
  const inKind = (f) => ui.fx === 'all' || (ui.fx === 'league' ? kindOf(f) === 'league' : ui.fx === 'cup' ? ['cup', 'supercup'].includes(kindOf(f)) : kindOf(f) === 'continental');
  const inSt = (f) => ui.fxSt === 'all' || (ui.fxSt === 'left' ? !f.result : !!f.result);
  const inVen = (f) => ui.fxVen === 'all' || (ui.fxVen === 'h' ? f.home === me().id : f.away === me().id);
  const rows = all.filter((f) => inKind(f) && inSt(f) && inVen(f));
  const played = all.filter((f) => f.result);
  const rec = played.reduce((s, f) => { const o = outcome(f); s[o] = (s[o] || 0) + 1; return s; }, {});
  const next = all.find((f) => !f.result);
  const months = new Map();
  for (const f of rows) { const k = f.date.slice(0, 7); if (!months.has(k)) months.set(k, []); months.get(k).push(f); }
  const nFilters = [ui.fx, ui.fxSt, ui.fxVen].filter((v) => v !== 'all').length;
  return h('div', null,
    pageHead({ title: 'Fikstür', sub: `${sel.seasonLabel ? sel.seasonLabel() : `${sel.season()}/${String(sel.season() + 1).slice(2)}`} sezonu, ${all.length} maç`, kpis: [
      { l: 'Oynanan', v: String(played.length) }, { l: 'G / B / M', v: `${rec.G || 0} / ${rec.B || 0} / ${rec.M || 0}` }, { l: 'Sıradaki', v: next ? fmt.dm(next.date) : 'Yok' }] }),
    played.length ? seasonStrip(played) : null,
    upcoming(all, tbl),
    h('div', { class: 'cp-bar cpx-bar', 'data-hscroll': '' },
      seg([{ v: 'all', l: 'Tümü' }, { v: 'league', l: 'Lig' }, { v: 'cup', l: 'Kupa' }, { v: 'cont', l: 'Avrupa' }], ui.fx, (v) => { ui.fx = v; refresh(); }, { label: 'Turnuva' }),
      seg([{ v: 'all', l: 'Hepsi' }, { v: 'left', l: 'Kalan' }, { v: 'done', l: 'Oynanan' }], ui.fxSt, (v) => { ui.fxSt = v; refresh(); }, { label: 'Durum' }),
      seg([{ v: 'all', l: 'Her saha' }, { v: 'h', l: 'İç saha' }, { v: 'a', l: 'Deplasman' }], ui.fxVen, (v) => { ui.fxVen = v; refresh(); }, { label: 'Saha' })),
    rows.length ? h('div', { class: 'cp-months' }, [...months].map(([k, list]) => panel(`${fmt.monthName(`${k}-15`)} ${k.slice(0, 4)}`, { flush: true, sub: monthSub(list) },
      h('ol', { class: 'cp-fx cpx-fx' }, list.map((f) => fxRow(f, f.id === next?.id, tbl))))))
      : panel(null, {}, h('div', { class: 'k-pn__b' }, empty('calendar', 'Bu süzgeçte maç yok', nFilters ? 'Süzgeçleri gevşet ya da tümünü göster.' : 'Kura çekildiğinde ya da takım bu turnuvaya katıldığında maçlar burada görünür.',
        nFilters ? btn('Süzgeçleri temizle', { kind: 'sec', onClick: () => { ui.fx = 'all'; ui.fxSt = 'all'; ui.fxVen = 'all'; refresh(); } }) : null))));
}
/** "5 maç, 2G 1B" for a month card. */
function monthSub(list) {
  const r = list.reduce((s, f) => { const o = outcome(f); if (o) s[o] = (s[o] || 0) + 1; return s; }, {});
  const pl = (r.G || 0) + (r.B || 0) + (r.M || 0);
  return pl ? `${list.length} maç · ${r.G || 0}G ${r.B || 0}B ${r.M || 0}M` : `${list.length} maç`;
}
/** Season numbers that are in the results but nowhere else: home/away records, goals, clean sheets, xG. */
function seasonStrip(played) {
  const my = me().id; const z = () => ({ G: 0, B: 0, M: 0 });
  const hm = z(), aw = z(); let gf = 0, ga = 0, cs = 0, xf = 0, xa = 0, xn = 0, lp = 0, ln = 0;
  for (const f of played) {
    const o = outcome(f); const home = f.home === my; (home ? hm : aw)[o]++;
    const a = f.result[home ? 0 : 1], b = f.result[home ? 1 : 0]; gf += a; ga += b; if (!b) cs++;
    const x1 = xgOf(f, home ? 0 : 1), x2 = xgOf(f, home ? 1 : 0); if (x1 != null && x2 != null) { xf += x1; xa += x2; xn++; }
    if (sel.comp(f.compId)?.kind === 'league') { ln++; lp += a > b ? 3 : a === b ? 1 : 0; }
  }
  const wdl = (r) => `${r.G}-${r.B}-${r.M}`;
  const item = (l, v, s, cls) => h('div', { class: ['gx-scs__i', cls] }, h('small', null, l), h('b', { class: 'num' }, v), s ? h('span', null, s) : null);
  return h('section', { class: 'gx-scs cpx-scs', 'aria-label': 'Sezon özeti' },
    ln ? item('Lig puan ort.', fmt.dec(lp / ln, 2), `${lp} puan, ${ln} maç`, lp / ln >= 2 ? 'is-ok' : null) : null,
    item('Gol', `${gf}–${ga}`, `averaj ${fmt.signed(gf - ga)}`),
    item('Gol yemeden', String(cs), `${played.length} maçta`),
    item('İç saha', wdl(hm), 'G-B-M'),
    item('Deplasman', wdl(aw), 'G-B-M'),
    xn ? item('xG maç başı', `${fmt.dec(xf / xn, 1)}–${fmt.dec(xa / xn, 1)}`, gf - xf > 2 ? 'beklenenin üstünde gol' : gf - xf < -2 ? 'fırsatlar harcanıyor' : 'beklentiye yakın', xf > xa ? 'is-ok' : null) : null);
}
/** The next five games as cards, each with how hard it looks and the opponent's place and form. */
function upcoming(all, tbl) {
  const list = all.filter((f) => !f.result).slice(0, 5);
  if (!list.length) return null;
  const cnt = { ok: 0, md: 0, hi: 0 }; const cards = list.map((f) => {
    const o = oppOf(f); const d = difficulty(f, tbl); if (d) cnt[d.k]++;
    const row = tbl && sel.comp(f.compId)?.kind === 'league' ? tbl.find((r) => r.clubId === o?.id) : null;
    return h('a', { class: ['cpx-nx', d && `is-${d.k}`], href: fxHref(f) },
      h('span', { class: 'cpx-nx__t' }, h('b', null, fmt.dm(f.date)), h('small', null, f.home === me().id ? 'İç saha' : 'Deplasman')),
      h('span', { class: 'cpx-nx__o' }, crest(o, 30), h('b', { class: 'ell' }, clubShort(o))),
      h('span', { class: 'cpx-nx__m' }, row && (row.p || 0) > 0 ? h('span', { class: 'num' }, `${row.pos}.`) : h('span', { class: 'ell' }, sel.comp(f.compId)?.short || sel.comp(f.compId)?.name || ''),
        d ? h('i', { class: ['gx-due', `gx-due--${d.k}`] }, d.l) : null));
  });
  const word = cnt.hi >= 3 ? 'Zorlu bir seri geliyor' : cnt.ok >= 3 ? 'Puan toplama fırsatı' : 'Dengeli bir seri';
  return h('section', { class: 'k-pn cpx-up', 'aria-label': 'Önümüzdeki maçlar' },
    h('header', { class: 'k-pn__h' }, h('h2', { class: 't-h' }, 'Önümüzdeki maçlar'), h('small', { class: 'k-pn__sub' }, word)),
    h('div', { class: 'cpx-up__l', 'data-hscroll': '' }, cards));
}
function fxRow(f, isNext, tbl) {
  const o = oppOf(f); const home = f.home === me().id; const comp = sel.comp(f.compId); const r = outcome(f);
  let meta = null;
  if (f.result) {
    const sc = ourScorers(f); const x1 = xgOf(f, home ? 0 : 1), x2 = xgOf(f, home ? 1 : 0);
    meta = h('span', { class: 'cpx-fx__m' }, x1 != null ? h('span', { class: 'num', 'data-tip': 'Beklenen gol (biz–rakip)' }, `xG ${fmt.dec(x1, 1)}–${fmt.dec(x2, 1)}`) : null, sc ? h('span', { class: 'cpx-fx__sc', title: sc }, icon('ball', { size: 12 }), h('span', { class: 'ell' }, sc)) : null);
  } else {
    const row = tbl && comp?.kind === 'league' ? tbl.find((x) => x.clubId === o?.id) : null; const d = difficulty(f, tbl);
    meta = h('span', { class: 'cpx-fx__m' }, row && (row.p || 0) > 0 ? h('span', { class: 'num' }, `${row.pos}. sırada`) : null, row && row.form?.length ? formRow(row.form.slice(-5)) : null, d ? h('i', { class: ['gx-due', `gx-due--${d.k}`] }, d.l) : null);
  }
  const li = h('li', { class: ['cp-fx__r', isNext && 'is-next'] }, h('a', { href: fxHref(f) },
    h('span', { class: 'cp-fx__d' }, h('b', null, fmt.dayNum(f.date)), h('small', null, fmt.day3(f.date))),
    h('span', { class: 'cp-fx__c ell' }, comp ? compLogo(comp, 18) : null, h('small', { class: 'ell' }, [comp?.short || comp?.name, comp?.kind !== 'league' && f.rname ? f.rname : typeof f.round === 'number' ? `${f.round}. hafta` : (f.round || f.stageName)].filter(Boolean).join(', '))),
    h('span', { class: 'cp-fx__o ell' }, crest(o, 22), h('b', { class: 'ell' }, o.name), h('small', { class: 'mu' }, home ? 'İç saha' : 'Deplasman')),
    meta,
    h('span', { class: 'cp-fx__s' }, f.result ? [h('i', { class: ['cp-res', `k-form--${r}`] }, formLetter(r)), h('b', { class: 'num' }, `${f.result[0]}–${f.result[1]}`)] : isNext ? tag('Sıradaki', 'acc') : h('span', { class: 'mu' }, fmt.rel(sel.date(), f.date)))),
    ctxBtn(() => fxMenu(f), { title: () => `${o.name}, ${fmt.dm(f.date)}`, label: 'Maç işlemleri' }));
  return ctxOn(li, () => fxMenu(f), { title: `${o.name}, ${fmt.dm(f.date)}` });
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
/**
 * A table built from the played fixtures of a league: only home or away games, the last six, or expected goals.
 * Ordered by points, goal difference, goals (xG view: by xG difference).
 */
function derivedTable(comp, view, base) {
  const fxs = sel.fixtures({ compId: comp.id, played: true });
  const T = new Map(base.map((r) => [r.clubId, { clubId: r.clubId, club: r.club, p: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0, pts: 0, xgf: 0, xga: 0, xn: 0, form: [], list: [] }]));
  for (const f of fxs) for (const [id, side] of [[f.home, 0], [f.away, 1]]) {
    const t = T.get(id); if (!t) continue;
    if (view === 'home' && side !== 0) continue; if (view === 'away' && side !== 1) continue;
    t.list.push({ f, side });
  }
  for (const t of T.values()) {
    const list = view === 'form' ? t.list.slice(-6) : t.list;
    for (const { f, side } of list) {
      const a = f.result[side], b = f.result[1 - side]; t.p++; t.gf += a; t.ga += b;
      if (a > b) { t.w++; t.pts += 3; t.form.push('G'); } else if (a === b) { t.d++; t.pts++; t.form.push('B'); } else { t.l++; t.form.push('M'); }
      const x1 = xgOf(f, side), x2 = xgOf(f, 1 - side); if (x1 != null && x2 != null) { t.xgf += x1; t.xga += x2; t.xn++; }
    }
    delete t.list;
  }
  const rows = [...T.values()];
  const key = view === 'xg' ? (r) => [r.xgf - r.xga, r.xgf] : (r) => [r.pts, r.gf - r.ga, r.gf];
  rows.sort((a, b) => { const x = key(a), y = key(b); return y[0] - x[0] || y[1] - x[1] || (y[2] ?? 0) - (x[2] ?? 0); });
  rows.forEach((r, i) => { r.pos = i + 1; r.real = base.find((x) => x.clubId === r.clubId)?.pos; });
  return rows;
}
/** Our position after every played round (ties broken by goal difference, then goals). */
function posHistory(comp, clubId) {
  const fxs = sel.fixtures({ compId: comp.id, played: true }).filter((f) => typeof f.round === 'number');
  const rounds = [...new Set(fxs.map((f) => f.round))].sort((a, b) => a - b);
  const acc = new Map((comp.teams || []).map((id) => [id, { pts: 0, gd: 0, gf: 0 }]));
  const out = [];
  for (const r of rounds) {
    for (const f of fxs.filter((x) => x.round === r)) for (const [id, s] of [[f.home, 0], [f.away, 1]]) {
      const t = acc.get(id); if (!t) continue; const a = f.result[s], b = f.result[1 - s];
      t.pts += a > b ? 3 : a === b ? 1 : 0; t.gd += a - b; t.gf += a;
    }
    const order = [...acc].sort((x, y) => y[1].pts - x[1].pts || y[1].gd - x[1].gd || y[1].gf - x[1].gf).map((x) => x[0]);
    const i = order.indexOf(clubId); if (i >= 0) out.push({ r, pos: i + 1, pts: acc.get(clubId).pts });
  }
  return out;
}
/** Small inverted line of our position per round (1 at the top). */
function posChart(hist, n) {
  if (hist.length < 2) return null;
  const W = 300, H = 92, pl = 22, pr = 10, pt = 8, pb = 18;
  const X = (i) => pl + (i / (hist.length - 1)) * (W - pl - pr);
  const Y = (p) => pt + ((p - 1) / Math.max(1, n - 1)) * (H - pt - pb);
  const d = hist.map((x, i) => `${i ? 'L' : 'M'}${X(i).toFixed(1)} ${Y(x.pos).toFixed(1)}`).join('');
  const best = Math.min(...hist.map((x) => x.pos)), worst = Math.max(...hist.map((x) => x.pos));
  const last = hist[hist.length - 1];
  return h('figure', { class: 'cpx-pc' },
    s('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': tl('Sıra grafiği: {l}', 'Position chart: {l}', { l: hist.map((x) => tl('{r}. hafta {p}.', 'matchday {r} {p}', { r: x.r, p: x.pos })).join(', ') }) },
      [1, Math.ceil(n / 2), n].map((p) => [s('line', { x1: pl, x2: W - pr, y1: Y(p), y2: Y(p), class: 'cpx-pc__g' }), s('text', { x: pl - 6, y: Y(p) + 3, 'text-anchor': 'end', class: 'cpx-pc__ax' }, String(p))]).flat(),
      s('path', { d, class: 'cpx-pc__l' }),
      hist.map((x, i) => s('circle', { cx: X(i), cy: Y(x.pos), r: i === hist.length - 1 ? 4 : 2.2, class: i === hist.length - 1 ? 'cpx-pc__now' : 'cpx-pc__dot' }, s('title', null, `${x.r}. hafta: ${x.pos}. (${x.pts} puan)`))),
      s('text', { x: pl, y: H - 4, class: 'cpx-pc__ax' }, `${hist[0].r}. hf`), s('text', { x: W - pr, y: H - 4, 'text-anchor': 'end', class: 'cpx-pc__ax' }, `${last.r}. hf`)),
    h('figcaption', null, `En iyi ${best}. · en kötü ${worst}.`));
}
/** Our standing in words: target, gaps up and down, games left. */
function standPanel(comp, rows, mine) {
  const n = rows.length; const c = sel.club(me().id); const ex = c?.board?.expectation || {};
  const total = sel.fixtures({ clubId: me().id, compId: comp.id }).length; const left = Math.max(0, total - (mine.p || 0));
  const ptsAt = (pos) => rows.find((r) => r.pos === pos)?.pts ?? null;
  const zMine = zoneOf(comp, mine.pos, n);
  let up = null; for (let p = mine.pos - 1; p >= 1; p--) { const z = zoneOf(comp, p, n); if (z && z.k !== zMine?.k && z.k !== 'down' && z.k !== 'po') { up = { z, gap: ptsAt(p) - mine.pts }; break; } }
  const relFirst = comp.places?.relegate ? n - comp.places.relegate + 1 : null;
  const safe = relFirst && mine.pos < relFirst ? mine.pts - ptsAt(relFirst) : null;
  const st = ex.pos ? (mine.pos <= ex.pos ? ['Hedefte', 'ok'] : mine.pos <= ex.pos + 3 ? ['Sınırda', 'md'] : ['Hedefin gerisinde', 'hi']) : null;
  const line = (l, v, cls) => h('li', null, h('span', null, l), h('b', { class: ['num', cls] }, v));
  const hist = posHistory(comp, me().id);
  return panel('Durumumuz', { cls: 'cpx-st', sub: zMine ? zMine.l : `${mine.pos}. sıra` },
    h('div', { class: 'cpx-st__b' },
      h('div', { class: 'cpx-st__top' }, h('b', { class: 'cpx-st__pos num' }, `${mine.pos}.`), h('span', null, h('small', null, 'Yönetim hedefi'), h('b', null, expText(ex))), st ? h('i', { class: ['gx-due', `gx-due--${st[1]}`] }, st[0]) : null),
      h('ul', { class: 'cpx-st__l' },
        mine.pos > 1 ? line('Lidere fark', `${(rows[0].pts || 0) - (mine.pts || 0)} puan`) : line('İkinciyle fark', `${(mine.pts || 0) - (ptsAt(2) || 0)} puan`, 'is-ok'),
        up ? line(up.z.l, up.gap > 0 ? `${up.gap} puan geride` : 'yarışın içinde', up.gap > 0 ? null : 'is-ok') : null,
        safe != null ? line('Düşme hattına', `${safe} puan önde`, safe <= 3 ? 'is-neg' : null) : null,
        ex.rank ? line('Sezon öncesi tahmin', `${ex.rank}.`, mine.pos < ex.rank ? 'is-ok' : mine.pos > ex.rank + 2 ? 'is-neg' : null) : null,
        line('Kalan maç', `${left} (en çok ${left * 3} puan)`)),
      posChart(hist, n)));
}
/** League leaders from this league's results: goals, assists, average rating, clean sheets by club. */
function leadersPanel(comp) {
  const k = ui.lead || 'g';
  let list = [];
  if (k === 'g' || k === 'a') {
    const all = sel.topScorers ? sel.topScorers(comp.id, 400) : [];
    list = all.filter((x) => (x[k] || 0) > 0).sort((a, b) => b[k] - a[k] || a.apps - b.apps).slice(0, 10).map((x) => ({ id: x.playerId, name: x.name, clubId: x.clubId, v: x[k], sub: `${x.apps} maç` }));
  } else if (k === 'r') {
    const acc = new Map(); const fxs = sel.fixtures({ compId: comp.id, played: true });
    for (const f of fxs) for (const [id, r] of Object.entries(f.events?.ratings || {})) { const a = acc.get(id) || { s: 0, n: 0 }; a.s += r; a.n++; acc.set(id, a); }
    const rounds = new Set(fxs.map((f) => f.round)).size; const min = Math.max(1, Math.ceil(rounds / 2));
    list = [...acc].filter(([, a]) => a.n >= min).map(([id, a]) => ({ id: +id, avg: a.s / a.n, n: a.n })).sort((a, b) => b.avg - a.avg).slice(0, 10)
      .map((x) => { const p = sel.player(x.id); return { id: x.id, name: p?.name || '?', clubId: p?.clubId, v: fmt.dec(x.avg, 2), sub: `${x.n} maç` }; });
  } else {
    const acc = new Map();
    for (const f of sel.fixtures({ compId: comp.id, played: true })) { if (!f.result[1]) acc.set(f.home, (acc.get(f.home) || 0) + 1); if (!f.result[0]) acc.set(f.away, (acc.get(f.away) || 0) + 1); }
    list = [...acc].sort((a, b) => b[1] - a[1]).slice(0, 10).map(([id, v]) => ({ club: true, id, name: sel.club(id)?.name, clubId: id, v }));
  }
  const L = { g: 'Gol', a: 'Asist', r: 'Puan ort.', cs: 'Gol yemeden' };
  return panel('Liderler', { flush: true, cls: 'cpx-ld', sub: L[k] },
    h('div', { class: 'cpx-ld__seg' }, seg([{ v: 'g', l: 'Gol' }, { v: 'a', l: 'Asist' }, { v: 'r', l: 'Puan', tip: 'Ortalama maç puanı, maçların en az yarısında oynayanlar' }, { v: 'cs', l: 'Kale', tip: 'Gol yemeden biten maçlar (takım)' }], k, (v) => { ui.lead = v; refresh(); }, { label: 'Liderler', size: 's' })),
    list.length ? h('ol', { class: 'cp-sc cpx-sc' }, list.map((x, i) => { const c = sel.club(x.clubId);
      return h('li', { class: x.clubId === me().id ? 'is-me' : null }, h('span', { class: 'num mu' }, i + 1),
        h('span', { class: 'cpx-sc__n' }, h('a', { class: 'ell', href: x.club ? `#/kulupler/${x.id}` : `#/oyuncu/${x.id}` }, x.name), x.sub ? h('small', null, x.sub) : null),
        c ? crest(c, 18) : h('span'), h('b', { class: 'num' }, x.v)); }))
      : h('div', { class: 'k-pn__b' }, empty('ball', 'Henüz veri yok', 'Lig başladığında liderler burada sıralanır.')));
}
function clubMenu(r, comp) {
  const id = r.clubId; const mine = id === me().id;
  const h2h = mine ? [] : sel.fixtures({ clubId: me().id, compId: comp.id }).filter((f) => f.home === id || f.away === id);
  const last = sel.fixtures({ clubId: id, compId: comp.id, played: true }).slice(-1)[0];
  return [
    { l: mine ? 'Kulübüm' : 'Kulübü aç', icon: 'shield', href: mine ? '#/kulup' : `#/kulupler/${id}` },
    ...h2h.map((f) => ({ l: f.result ? `Aramızdaki maç: ${f.result[0]}–${f.result[1]}` : `Aramızdaki maç: ${fmt.dm(f.date)}`, icon: 'whistle', href: fxHref(f), hint: f.home === me().id ? 'İç saha' : 'Deplasman' })),
    last ? { l: 'Son maçının raporu', icon: 'doc', href: `#/mac/${last.id}/sonuc` } : null];
}
function league() {
  const ls = leagueComps();
  if (!ls.length) return h('div', null, pageHead({ title: 'Puan durumu' }), empty('comps', 'Lig yok', 'Bu dünyada lig bulunamadı.'));
  if (!ui.league || !ls.some((c) => String(c.id) === String(ui.league))) ui.league = String(me().compId ?? ls[0].id);
  const comp = sel.comp(+ui.league) || ls[0];
  const base = sel.table(comp.id).map((r, i) => ({ ...r, pos: r.pos || i + 1, club: r.club || sel.club(r.clubId) }));
  const n = base.length;
  const started = base.some((r) => (r.p || 0) > 0);
  const view = started ? ui.view : 'all';
  const rows = view === 'all' ? base : derivedTable(comp, view, base);
  const mine = base.find((r) => r.clubId === me().id);
  const nf = sel.nextFixture(); const nextOpp = nf && nf.compId === comp.id ? (nf.home === me().id ? nf.away : nf.home) : null;
  const games = base.reduce((s, r) => s + (r.p || 0), 0) / 2; const goals = base.reduce((s, r) => s + (r.gf || 0), 0);
  const zones = new Map();
  const xgv = view === 'xg';
  const pred = (r) => r.club?.board?.expectation?.rank ?? null;
  const cols = [
    { k: 'pos', l: '#', w: '44px', num: true, sort: (r) => r.pos, cell: (r) => { const z = view === 'all' ? zoneOf(comp, r.pos, n) : null; if (z) zones.set(z.k, z.l); return h('span', { class: ['cp-pos', z && `cp-z--${z.k}`] }, r.pos); } },
    { k: 'club', l: 'Takım', sticky: true, sort: (r) => r.club?.name || '', cell: (r) => ctxOn(h('a', { class: 'cp-club', href: `#/kulupler/${r.clubId}` }, crest(r.club, 22), h('span', { class: 'ell k-nophone', title: r.club?.name }, r.club?.name), h('span', { class: 'k-onphone', title: r.club?.name }, clubShort(r.club))), () => clubMenu(r, comp), { title: r.club?.name }) },
    { k: 'p', l: 'O', num: true, tip: 'Oynanan', sort: (r) => r.p, cell: (r) => r.p },
    ...(xgv ? [
      { k: 'xgf', l: 'xG', num: true, tip: 'Beklenen gol (atılan)', sort: (r) => r.xgf, cell: (r) => fmt.dec(r.xgf, 1) },
      { k: 'xga', l: 'xGA', num: true, tip: 'Beklenen gol (yenilen)', sort: (r) => r.xga, cell: (r) => fmt.dec(r.xga, 1) },
      { k: 'gf', l: 'AG', num: true, phone: false, tip: 'Atılan gol', sort: (r) => r.gf, cell: (r) => r.gf },
      { k: 'luck', l: 'Fark', num: true, phone: false, tip: 'Atılan gol eksi xG: artı, fırsatları beklenenden iyi değerlendiriyor', sort: (r) => r.gf - r.xgf, cell: (r) => { const v = r.gf - r.xgf; return h('span', { class: v > 1.5 ? 'cpx-gd-up' : v < -1.5 ? 'cpx-gd-dn' : null }, (v > 0 ? '+' : '') + fmt.dec(v, 1)); } },
      { k: 'xgd', l: 'xAV', num: true, tip: 'xG averajı', sort: (r) => r.xgf - r.xga, cell: (r) => h('b', null, (r.xgf - r.xga > 0 ? '+' : '') + fmt.dec(r.xgf - r.xga, 1)) },
      { k: 'real', l: 'Gerçek', num: true, phone: false, tip: 'Puan tablosundaki sırası', sort: (r) => r.real, cell: (r) => `${r.real}.` }] : [
      { k: 'w', l: 'G', num: true, phone: false, tip: 'Galibiyet', sort: (r) => r.w, cell: (r) => r.w },
      { k: 'd', l: 'B', num: true, phone: false, tip: 'Beraberlik', sort: (r) => r.d, cell: (r) => r.d },
      { k: 'l', l: 'M', num: true, phone: false, tip: 'Mağlubiyet', sort: (r) => r.l, cell: (r) => r.l },
      { k: 'gf', l: 'AG', num: true, tip: 'Atılan gol', phone: false, sort: (r) => r.gf, cell: (r) => r.gf },
      { k: 'ga', l: 'YG', num: true, tip: 'Yenilen gol', phone: false, sort: (r) => r.ga, cell: (r) => r.ga },
      { k: 'gd', l: 'AV', num: true, tip: 'Averaj', sort: (r) => (r.gf || 0) - (r.ga || 0), cell: (r) => fmt.signed((r.gf || 0) - (r.ga || 0)) },
      { k: 'form', l: 'Form', phone: false, cell: (r) => ((r.form || []).length ? formRow((r.form || []).slice(view === 'form' ? -6 : -5)) : h('span', { class: 'mu' }, '–')) },
      view === 'all' ? { k: 'pred', l: 'Tahmin', num: true, phone: false, tip: 'Sezon öncesi medya tahmini; ok, şu anki sıranın tahmine göre farkı', sort: (r) => pred(r) ?? 99, cell: (r) => { const p = pred(r); if (p == null) return '–'; const d = started ? p - r.pos : 0;
        return h('span', { class: ['cpx-pred', d >= 3 ? 'cpx-gd-up' : d <= -3 ? 'cpx-gd-dn' : null], 'data-tip': d ? `${Math.abs(d)} sıra ${d > 0 ? 'yukarıda' : 'aşağıda'}` : null }, `${p}.`, d ? h('small', null, d > 0 ? '▲' : '▼') : null); } } : null,
      view !== 'all' ? { k: 'real', l: 'Gerçek', num: true, phone: false, tip: 'Puan tablosundaki sırası', sort: (r) => r.real, cell: (r) => `${r.real}.` } : null,
      { k: 'pts', l: 'P', num: true, tip: 'Puan', sort: (r) => r.pts, cell: (r) => h('b', null, r.pts) }]),
  ].filter(Boolean);
  const sort = ui.lsort && cols.some((c) => c.k === ui.lsort.k) ? ui.lsort : null;
  const tbl = table({ id: `league-${view}`, rows, cols, sort, onSort: (s2) => { ui.lsort = s2.k === 'pos' && s2.dir === 1 ? null : s2; refresh(); },
    rowClass: (r) => [r.clubId === me().id && 'is-me', r.clubId === nextOpp && 'is-next'].filter(Boolean).join(' '), onRow: (r) => go(`#/kulupler/${r.clubId}`) });
  const VIEWS = [{ v: 'all', l: 'Genel' }, { v: 'home', l: 'İç saha' }, { v: 'away', l: 'Deplasman' }, { v: 'form', l: 'Son 6', tip: 'Son altı maça göre' }, { v: 'xg', l: 'xG', tip: 'Beklenen gollere göre' }];
  const VIEW_NOTE = { home: 'Yalnız iç saha maçları', away: 'Yalnız deplasman maçları', form: 'Her takımın son altı maçı', xg: 'Beklenen gol averajına göre; Fark sütunu bitiriciliği gösterir' };
  return h('div', null,
    pageHead({ title: compTitle(comp), sub: `${sel.seasonLabel ? sel.seasonLabel() : sel.season()}, ${n} takım`, kpis: mine ? [
      { l: 'Sıramız', v: `${mine.pos}.` }, { l: 'Lider farkı', v: `${(base[0].pts || 0) - (mine.pts || 0)}`, sub: 'puan' }, { l: 'Gol ortalaması', v: games ? fmt.dec(goals / games, 1) : '–' }] : [{ l: 'Gol ortalaması', v: games ? fmt.dec(goals / games, 1) : '–' }] }),
    h('div', { class: 'cp' },
      h('section', { class: 'k-pn cp-main' },
        h('header', { class: 'k-pn__h cp-main__h' }, h('h2', { class: 't-h' }, 'Puan tablosu'), h('span', { class: 'grow' }),
          ls.length > 1 ? select(leagueChoices(ls, { countries: sel.world?.()?.countries, value: (c) => String(c.id) }), ui.league, (v) => { ui.league = v; ui.round = null; refresh(); }, { label: 'Lig', showSub: true }) : null),
        started ? h('div', { class: 'cpx-views', 'data-hscroll': '' }, seg(VIEWS, view, (v) => { ui.view = v; ui.lsort = null; refresh(); }, { label: 'Görünüm', size: 's' }),
          VIEW_NOTE[view] ? h('small', { class: 'mu' }, VIEW_NOTE[view]) : null, sort ? h('button', { type: 'button', class: 'cpx-reset', onclick: () => { ui.lsort = null; refresh(); } }, 'Sıralamayı sıfırla') : null) : null,
        tbl,
        h('ul', { class: 'cp-legend' }, [...zones].map(([k, l]) => h('li', null, h('i', { class: `cp-z--${k}` }), l)), nextOpp ? h('li', null, h('i', { class: 'cp-z--next' }), 'Sıradaki rakip') : null,
          h('li', { class: 'mu cpx-hint k-nophone' }, 'Sağ tık: kulüp ve aramızdaki maçlar'))),
      h('aside', { class: 'cp-side' },
        mine && started ? standPanel(comp, base, mine) : null,
        leadersPanel(comp),
        roundPanel(comp))));
}
function roundPanel(comp) {
  const fxs = sel.fixtures({ compId: comp.id });
  const rounds = [...new Set(fxs.map((f) => f.round).filter((r) => r != null))].sort((a, b) => (typeof a === 'number' && typeof b === 'number' ? a - b : 0));
  const last = fxs.filter((f) => f.result).slice(-1)[0];
  if (!rounds.length) {
    const ref = last ? last.date : (fxs[0]?.date || sel.date()); const list = fxs.filter((f) => Math.abs(fmt.diff(ref, f.date)) <= 2);
    if (!list.length) return null;
    return panel('Son hafta', { flush: true }, roundList(list));
  }
  const cur = last?.round ?? rounds[0];
  if (ui.round == null || !rounds.includes(ui.round)) ui.round = cur;
  const i = rounds.indexOf(ui.round); const list = fxs.filter((f) => f.round === ui.round);
  const done = list.length && list.every((f) => f.result);
  const nav = h('span', { class: 'cpx-rnav' },
    h('button', { type: 'button', class: 'kx-more', 'aria-label': 'Önceki hafta', disabled: i <= 0, onclick: () => { ui.round = rounds[i - 1]; refresh(); } }, icon('left', { size: 14 })),
    h('button', { type: 'button', class: 'kx-more', 'aria-label': 'Sonraki hafta', disabled: i >= rounds.length - 1, onclick: () => { ui.round = rounds[i + 1]; refresh(); } }, icon('right', { size: 14 })));
  return panel(typeof ui.round === 'number' ? `${ui.round}. hafta` : String(ui.round), { flush: true, sub: done ? 'Sonuçlar' : list.some((f) => f.result) ? 'Sürüyor' : 'Program', action: nav }, roundList(list));
}
function roundList(list) {
  return h('ol', { class: 'cp-rd' }, list.slice(0, 12).map((f) => { const a = sel.club(f.home), b = sel.club(f.away);
    return h('li', { class: isMine(f) ? 'is-me' : '' }, h('span', { class: 'ell ra' }, clubShort(a)), crest(a, 16),
      h('a', { class: 'num cpx-rd__s', href: f.result ? `#/mac/${f.id}/sonuc` : null }, f.result ? `${f.result[0]}–${f.result[1]}` : fmt.dm(f.date)), crest(b, 16), h('span', { class: 'ell' }, clubShort(b))); }));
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
  const oppName = (t) => sel.club(t.a === id ? t.b : t.a)?.name || 'Belli değil'; // plain text: it goes into a sentence
  let k = -1; ko.forEach((s, i) => { if (s.ties?.some((t) => t.a === id || t.b === id)) k = i; });
  const drawOf = (s) => (s?.dates?.[0] ? `kura sonrası ${fmt.dm(s.dates[0])}` : 'kura bekleniyor');
  if (k < 0) {
    const bye = (comp.ext?.byes || []).includes(id);
    if (bye) return { text: `1. turu bay geçiyoruz; ilk maçımız ${ko[1]?.name || '2. tur'}, ${drawOf(ko[1])}`, kpi: { l: 'İlk maç', v: ko[1]?.name || '2. tur' } };
    return { text: comp.teams && !comp.teams.includes(id) ? 'Bu kupada yer almıyoruz' : `İlk tur, ${drawOf(ko[0])}` };
  }
  const s = ko[k]; const t = s.ties.find((x) => x.a === id || x.b === id); const v = tieView(t);
  if (t.winner != null && t.winner !== id) {
    const x = t.a === id ? v.sa : v.sb, y = t.a === id ? v.sb : v.sa; // level on goals and still out: penalties (said, or 1–1 reads like a mistake)
    const sc = v.sa == null ? '' : x === y ? tl(' ({x}–{y}, penaltılarla)', ' ({x}–{y}, on penalties)', { x, y }) : ` (${x}–${y})`;
    return { text: tl('Kupaya veda ettik: {s}, {o}{sc}', 'Knocked out of the cup: {s}, {o}{sc}', { s: s.name, o: oppName(t), sc }), kpi: { l: 'Elendiğimiz tur', v: s.name } };
  }
  if (t.winner === id) return k === ko.length - 1 ? { text: 'Kupayı kazandık', kpi: { l: 'Sonuç', v: 'Şampiyon' } } : { text: `${s.name} geçildi; ${ko[k + 1].name}, ${drawOf(ko[k + 1])}`, kpi: { l: 'Sıradaki tur', v: ko[k + 1].name } };
  return { text: `${s.name}: ${oppName(t)}${v.date ? `, ${fmt.long(v.date)}` : ''}`, kpi: { l: 'Şu anki tur', v: s.name } };
}
/** Our games in a cup or continental competition as fixture rows (results, then what is next). */
function ourRun(comp, title) {
  if (!sel.me().club) return null;
  const list = sel.fixtures({ clubId: me().id, compId: comp.id });
  if (!list.length) return null;
  const next = list.find((f) => !f.result);
  const r = list.reduce((s2, f) => { const o = outcome(f); if (o) s2[o] = (s2[o] || 0) + 1; return s2; }, {});
  return panel(title, { flush: true, sub: `${list.length} maç${list.some((f) => f.result) ? ` · ${r.G || 0}G ${r.B || 0}B ${r.M || 0}M` : ''}` }, h('ol', { class: 'cp-fx cpx-fx' }, list.map((f) => fxRow(f, f.id === next?.id, null))));
}
function cup() {
  const myC = me().country || sel.comp(me().compId)?.country;
  const cups = compsAll().filter((c) => (c.kind === 'cup' || c.kind === 'supercup') && (!c.country || c.country === myC)).sort((a, b) => (a.kind === 'cup' ? 0 : 1) - (b.kind === 'cup' ? 0 : 1));
  if (!cups.length) return h('div', null, pageHead({ title: 'Kupa' }), panel(null, {}, h('div', { class: 'k-pn__b' }, empty('comps', 'Kupa yok', 'Bu ülkede yerel kupa bulunmuyor.'))));
  const cur = cups[0];
  const st = cupStatus(cur);
  return h('div', null,
    pageHead({ title: compTitle(cur), sub: st.text, kpis: [st.kpi, { l: 'Tur sayısı', v: String(cur.stages ? cur.stages.filter((s) => s.type === 'ko').length : '–') }].filter(Boolean) }),
    ourRun(cur, 'Kupadaki yolumuz'),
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
    h('div', { class: 'cp-bar', 'data-hscroll': '' }, seg(cs.map((c) => ({ v: String(c.id), l: c.name })), ui.cont, (v) => { ui.cont = v; refresh(); }, { label: 'Turnuva' })),
    mineC && mineC.id === comp.id ? ourRun(comp, 'Maçlarımız') : null,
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
// ------------------------------------------------------------------ coefficients
const CF_SLOT = { ASK: 'Şampiyonlar', AK: 'Avrupa Kupası', AFK: 'Federasyon' };
const cfui = { scope: 'all', sort: null, club: 'all' };
const slotTxt = (sl) => `${sl.ASK}·${sl.AK}·${sl.AFK}`;
const slotSum = (sl) => sl.ASK * 100 + sl.AK * 10 + sl.AFK;
/** League positions that lead to Europe for a slot set (rank rules: ASK from the top, then AK incl. the cup winner, then AFK). */
function slotLines(sl) {
  const out = []; let p = 1;
  const span = (n) => (n === 1 ? `${p}.` : `${p}–${p + n - 1}.`);
  if (sl.ASK) { out.push([span(sl.ASK), CF_SLOT.ASK]); p += sl.ASK; }
  const akL = sl.AK - 1; if (akL > 0) { out.push([span(akL), CF_SLOT.AK]); p += akL; }
  out.push(['Kupa galibi', CF_SLOT.AK]);
  if (sl.AFK) out.push([span(sl.AFK), CF_SLOT.AFK]);
  return out;
}
function countryMenu(r) {
  const lg = compsAll().filter((c) => c.kind === 'league' && c.country === r.code).sort((a, b) => a.tier - b.tier)[0];
  return [lg ? { l: 'Ligin puan durumu', icon: 'comps', run: () => { ui.league = String(lg.id); go('#/maclar/lig'); } } : null,
    { l: 'Milli takım', icon: 'flag', href: `#/maclar/milli/${r.code}` }];
}
const mini = (vals, hi) => h('span', { class: 'cf-mini', 'aria-hidden': 'true' }, vals.map((v) => h('i', { style: { height: `${Math.max(8, Math.round((v / (hi || 1)) * 100))}%` } })));

function coefficients() {
  const rows = sel.coefficients();
  const myC = me().country || sel.comp(me().compId)?.country;
  const yrs = rows[0]?.y?.length || 5; const s0 = sel.season();
  const allClubs = sel.clubCoefficients ? sel.clubCoefficients(400) : [];
  const mine = rows.find((r) => r.code === myC);
  if (!rows.length) return h('div', null, pageHead({ title: 'Katsayılar' }), empty('comps', 'Katsayı yok', 'Bu dünyada Avrupa katsayısı tutulan ülke yok.'));
  const seasonL = (i) => `${String(s0 - yrs + i).slice(2)}/${String(s0 - yrs + i + 1).slice(2)}`;
  const above = mine && rows.find((r) => r.rank === mine.rank - 1); const below = mine && rows.find((r) => r.rank === mine.rank + 1);
  // first rank above us that gives more places
  const better = mine && rows.filter((r) => r.rank < mine.rank && slotSum(r.slots) > slotSum(mine.slots)).sort((a, b) => b.rank - a.rank)[0];
  const worse = mine && rows.filter((r) => r.rank > mine.rank && slotSum(r.slots) < slotSum(mine.slots)).sort((a, b) => a.rank - b.rank)[0];
  const myClub = me().id >= 0 ? allClubs.findIndex((x) => x.club.id === me().id) : -1;
  const curAny = rows.some((r) => r.curClubs);

  // ---- band
  const item = (l, v, sub, cls) => h('div', { class: ['gx-scs__i', cls] }, h('small', null, l), h('b', { class: 'num' }, v), sub ? h('span', null, sub) : null);
  const mv = mine ? mine.rank - mine.projRank : 0;
  const band = mine ? h('section', { class: 'gx-scs cf-band', 'aria-label': 'Ülkemizin katsayısı' },
    item('Ülke sırası', `${mine.rank}.`, `${mine.name} · ${fmt.dec(mine.pts, 1)} puan`),
    item('Kontenjan', slotTxt(mine.slots), 'Şamp. · Avrupa · Fed.'),
    item('Bu sezon', fmt.dec(mine.cur, 1), mine.curClubs ? `${mine.curClubs} kulüp Avrupa'da` : 'henüz puan yok'),
    item('Sezon sonu tahmini', `${mine.projRank}.`, mv > 0 ? `▲ ${mv} sıra · ${seasonL(0)} düşünce` : mv < 0 ? `▼ ${-mv} sıra · ${seasonL(0)} düşünce` : `sıra korunur · ${seasonL(0)} düşünce`, mv < 0 ? 'is-neg' : mv > 0 ? 'is-pos' : null),
    above ? item('Üstümüzdeki', `−${fmt.dec(above.pts - mine.pts, 1)}`, above.name) : null,
    below ? item('Altımızdaki', `+${fmt.dec(mine.pts - below.pts, 1)}`, below.name) : null,
    myClub >= 0 ? item('Kulübümüz', `${myClub + 1}.`, `${fmt.dec(allClubs[myClub].pts, 1)} puan`) : null) : null;

  // ---- countries
  const near = (r) => !mine || Math.abs(r.rank - mine.rank) <= 3;
  let crow = cfui.scope === 'top' ? rows.filter((r) => r.rank <= 15) : cfui.scope === 'near' ? rows.filter(near) : rows;
  const csort = { rank: (r) => r.rank, name: (r) => r.name, cur: (r) => r.cur, slots: (r) => slotSum(r.slots), pts: (r) => r.pts, proj: (r) => r.projRank };
  for (let i = 0; i < yrs; i++) csort[`y${i}`] = (r) => r.y?.[i] ?? 0;
  const ctbl = table({ id: 'coef', rows: crow, sort: cfui.sort || { k: 'rank', dir: 1 }, onSort: (x) => { cfui.sort = x; refresh(); }, rowClass: (r) => (r.code === myC ? 'is-me' : ''), cols: [
    { k: 'rank', l: '#', w: '44px', num: true, sort: csort.rank, cell: (r) => r.rank },
    { k: 'name', l: 'Ülke', sticky: true, sort: csort.name, cell: (r) => ctxOn(h('span', { class: 'cf-c' }, flag(r.code, 18), h('span', { class: 'ell' }, r.name)), () => countryMenu(r), { title: r.name }) },
    ...Array.from({ length: yrs }, (_, i) => ({ k: `y${i}`, l: seasonL(i), num: true, phone: false, wide: i === 1 || i === 2 ? false : undefined, sort: csort[`y${i}`], cls: i === 0 ? 'cf-old' : null, tip: i === 0 ? 'Sezon sonunda toplamdan düşecek' : null, cell: (r) => fmt.dec(r.y?.[i] ?? 0, 1) })),
    { k: 'cur', l: 'Bu sezon', num: true, phone: false, sort: csort.cur, tip: 'Avrupa\'daki kulüplerinin topladığı puanın kulüp başına ortalaması; küçük sayı kulüp sayısı', cell: (r) => r.curClubs ? h('span', { class: 'cf-cur' }, fmt.dec(r.cur, 1), h('small', null, `${r.curClubs}`)) : h('span', { class: 'mu' }, '–') },
    { k: 'pts', l: 'Toplam', num: true, sort: csort.pts, cell: (r) => h('b', null, fmt.dec(r.pts, 1)) },
    { k: 'slots', l: 'Kontenjan', w: '92px', sort: csort.slots, tip: 'Şampiyonlar · Avrupa Kupası · Federasyon kupası yerleri', cell: (r) => h('span', { class: 'cf-sl' }, ['ASK', 'AK', 'AFK'].map((k) => h('i', { class: `is-${k.toLowerCase()}` }, String(r.slots[k])))) },
    { k: 'proj', l: 'Tahmin', w: '74px', num: true, sort: csort.proj, tip: 'En eski sezon düşüp bu sezonun puanı eklenince sıra', cell: (r) => { const d = r.rank - r.projRank; return h('span', { class: ['cf-pr', d > 0 && 'is-up', d < 0 && 'is-down'] }, `${r.projRank}.`, d ? h('small', null, d > 0 ? `▲${d}` : `▼${-d}`) : null); } }] });
  const cpanel = panel('Ülkeler', { flush: true, sub: curAny ? 'Tahmin: en eski sezon düşer, bu sezon eklenir' : 'Son beş sezon', action: seg([{ v: 'all', l: 'Tümü' }, { v: 'top', l: 'İlk 15' }, mine ? { v: 'near', l: 'Çevremiz' } : null].filter(Boolean), cfui.scope, (v) => { cfui.scope = v; refresh(); }, { label: 'Ülkeler', size: 's' }) }, ctbl);

  // ---- our country
  const hi = Math.max(1, ...(mine?.y || []), mine?.cur || 0);
  const ours = mine ? panel(mine.name, { sub: `${mine.rank}. sıra · ${fmt.dec(mine.pts, 1)} puan` },
    h('div', { class: 'cf-yrs', role: 'img', 'aria-label': `Son sezonlar: ${mine.y.map((v) => fmt.dec(v, 1)).join(', ')}` },
      [...mine.y.map((v, i) => [seasonL(i), v, i === 0 ? 'is-old' : '']), [`${String(s0).slice(2)}/${String(s0 + 1).slice(2)}`, mine.cur, 'is-cur']].map(([l, v, c]) =>
        h('div', { class: ['cf-yrs__c', c] }, h('b', { class: 'num' }, fmt.dec(v, 1)), h('span', { class: 'cf-yrs__b' }, h('i', { style: { height: `${Math.max(3, (v / hi) * 100)}%` } })), h('small', null, l)))),
    h('p', { class: 'cf-note' }, `Soluk sütun sezon sonunda düşer; altın sütun bu sezon, Avrupa'daki kulüplerimizin topladığı puan.`),
    h('h3', { class: 'cf-h' }, 'Bu sıranın verdiği yerler'),
    h('ul', { class: 'cf-ln' }, slotLines(mine.slots).map(([a, b]) => h('li', null, h('b', null, a), h('span', null, b)))),
    better ? h('p', { class: 'cf-note' }, `${better.rank}. sıraya çıkmak için ${fmt.dec(better.pts - mine.pts, 1)} puan gerek; o sıra ${slotTxt(better.slots)} yer verir.`) : null,
    worse ? h('p', { class: 'cf-note' }, `${worse.rank}. sıradaki ${worse.name} ${fmt.dec(mine.pts - worse.pts, 1)} puan geride; o sıraya düşersek yerler ${slotTxt(worse.slots)} olur.`) : null) : null;

  // ---- clubs
  const cl0 = cfui.club === 'mine' ? allClubs.filter((x) => x.club.country === myC) : allClubs;
  const clist = cl0.slice(0, 30).map((x) => ({ ...x, i: allClubs.indexOf(x) + 1 }));
  if (myClub >= 0 && !clist.some((x) => x.club.id === me().id)) clist.push({ ...allClubs[myClub], i: myClub + 1 });
  const chi = Math.max(1, ...clist.flatMap((x) => [...x.y, x.cur]));
  const clubP = panel('Kulüpler', { flush: true, sub: cfui.club === 'mine' ? `${cl0.length} kulüp` : 'İlk 30', action: myC ? seg([{ v: 'all', l: 'Avrupa' }, { v: 'mine', l: 'Ülkem' }], cfui.club, (v) => { cfui.club = v; refresh(); }, { label: 'Kulüpler', size: 's' }) : null },
    clist.length ? table({ id: 'coef-club', rows: clist, rowClass: (r) => (r.club.id === me().id ? 'is-me' : ''), onRow: (r) => go(r.club.id === me().id ? '#/kulup' : `#/kulupler/${r.club.id}`), cols: [
      { k: 'i', l: '#', w: '44px', num: true, cell: (r) => r.i },
      { k: 'club', l: 'Kulüp', sticky: true, cell: (r) => h('span', { class: 'cp-club' }, crest(r.club, 20), h('span', { class: 'ell' }, clubName(r.club))) },
      { k: 'y', l: 'Seyir', w: '64px', phone: false, tip: 'Son beş sezon ve bu sezon', cell: (r) => mini([...r.y, r.cur], chi) },
      { k: 'pts', l: 'Puan', num: true, cell: (r) => h('span', { class: 'cf-cur' }, h('b', null, fmt.dec(r.pts, 1)), r.cur ? h('small', { 'data-tip': 'Bu sezon eklenen' }, `+${fmt.dec(r.cur, 1)}`) : null) }] })
      : empty('comps', 'Bu ülkeden katsayısı olan kulüp yok', 'Avrupa\'da oynayan kulüpler puan toplar; ilk Avrupa maçından sonra burada görünür.'));

  return h('div', { class: 'cf' },
    pageHead({ title: 'Katsayılar', sub: 'Son beş sezonun puanları; ülke sırası Avrupa kontenjanını belirler' }),
    band,
    h('div', { class: 'cf-l' }, cpanel, h('div', { class: 'cf-side' }, ours, clubP)));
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
  return `Bu turnuvadayız. Sıradaki maçımız ${fmt.long(nx.date)}${opp ? `, rakip ${opp.name} (${nx.home === myId ? 'iç saha' : 'deplasman'})` : ''}`;
}
