/* Menajer — maç günü: rakip raporu, basın toplantısı, takım konuşmaları, canlı 2D maç, değişiklik, maç içi taktik, devre arası, uzatma, penaltılar, maç sonu */
(function () {
'use strict';
const Game = window.Game, E = window.Engine, DB = window.DB, UI = window.UI;
const { esc, crest, face, posB, ovr, bar, form, money, ic } = UI;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const app = () => document.getElementById('app');
const SPEEDS = [[2.6, 'Yavaş'], [5, 'Normal'], [11, 'Hızlı'], [65, 'Turbo']];
// izleme modu: tümü / genel özet / önemli anlar; özet modlarında yalnızca tehlikeli anlar gösterilir, arada süre hızla akar
const HLM = [['full', 'Tümü'], ['ext', 'Genel özet'], ['key', 'Önemli anlar']];
const hlGet = () => { try { const v = localStorage.getItem('menajer2_hl'); return HLM.some(h => h[0] === v) ? v : 'full'; } catch (e) { return 'full'; } };
// önemli an devam ediyor mu: şut havada, penaltı ya da şut sonrası korner/dönen top
// genel özet: tehlikeli atak başlarken canlı izlemeye geç (ceza sahasına yaklaşma, ara pas, orta, korner, yakın frikik)
function danger(m) {
  const r = m.restart; if (r) return r.type === 'corner' || r.type === 'pen' || (r.type === 'fk' && r.at && r.at[0] > 70);
  const b = m.ball, f = b.flight;
  if (f) { if (f.kind === 'cross' || f.shot) return true; if (f.kind === 'pass' && (f.through || f.type === 't')) { const [ax] = m.tp(f.side, f.x1, f.y1); return ax > 68; } return false; }
  const o = b.owner; if (!o || o.slot === 'GK') return false; const [ax, ay] = m.tp(o.side, o.x, o.y); return ax > 80 && Math.abs(ay - 34) < 22;
}
// atak sürüyor mu: hücum eden taraf topu rakip yarı sahada tutuyor, duran top ya da şut var
function attLive(m, side) {
  const r = m.restart; if (r) return r.side === side && (r.type === 'corner' || r.type === 'pen' || (r.type === 'fk' && r.at && r.at[0] > 66));
  const b = m.ball, f = b.flight;
  if (f) { if (f.shot) return true; if (f.side !== side) return false; const [ax] = m.tp(side, f.x1, f.y1); return ax > 52; }
  const o = b.owner; const [bx] = m.tp(side, b.x, b.y);
  if (!o) return bx > 70; if (o.side !== side) return bx > 78 && o.slot !== 'GK' && !o.inHands; return bx > 50;
}
function momSide(m, ev) { if (ev && ev.side != null) return ev.side; const b = m.ball; return b.owner ? b.owner.side : b.flight ? b.flight.side : m.restart ? m.restart.side : m.poss; }
// atağın başladığı kareyi bul: top bu takıma geçtiği ya da kendi yarı sahasından çıktığı an
function leadFrames(x, side) {
  const r = x.rec || [], m = x.m; let i = r.length - 1;
  while (i > 0 && r.length - i < 110) { const f = r[i]; if (f.poss !== side) break; const [ax] = m.tp(side, f.b[0], f.b[1]); if (ax < 38) break; i--; }
  const st = Math.max(0, Math.min(i - 12, r.length - 32)); return r.slice(st);
}
function hotNow(m) {
  const b = m.ball, r = m.restart;
  if (r) return r.type === 'pen';
  return !!(b.flight && b.flight.shot);
}
function skipUI(on) { const x = M(); const pt = document.querySelector('.ptch'); if (!pt) return; pt.classList.toggle('skip', on); let el = document.getElementById('mskip');
  if (on && el && el.classList.contains('out')) { el.remove(); el = null; }
  if (on && !el) { el = document.createElement('div'); el.id = 'mskip'; el.className = 'mskip'; pt.appendChild(el); }
  if (!on && el && !el.classList.contains('out')) { el.classList.add('out'); el.removeAttribute('id'); setTimeout(() => el.remove(), 380); }
  if (on) skipTxt(); }
function momCard(txt) { const pt = document.querySelector('.ptch'); if (!pt) return; const c = document.createElement('div'); c.className = 'momc'; c.innerHTML = txt; pt.appendChild(c); setTimeout(() => c.classList.add('out'), 950); setTimeout(() => c.remove(), 1400); }
function skipTxt() { const x = M(), el = document.getElementById('mskip'); if (!el || !x) return; const m = x.m; const lc = m.commentary[m.commentary.length - 1];
  el.innerHTML = `<div class="msk-c">${m.minute()}</div><div class="msk-s">${esc(m.teams[0].short)} <b>${m.teams[0].st.goals}–${m.teams[1].st.goals}</b> ${esc(m.teams[1].short)}</div><div class="msk-l">${x.hl === 'key' ? 'Önemli anlar' : 'Genel özet'}: bir sonraki pozisyon bekleniyor</div>${lc ? `<div class="msk-t">${esc(lc.txt)}</div>` : ''}`; }
const spdGet = () => { try { const r = localStorage.getItem('menajer2_speed'); const v = r == null ? 1 : +r; return v >= 0 && v <= 3 ? v : 1; } catch (e) { return 1; } };

UI.openMatch = function (fx) {
  const S = Game.S;
  const side = fx.h === S.club ? 0 : 1;
  UI.match = { hl: hlGet(), zoom: (() => { try { const v = localStorage.getItem('menajer2_zoom'); return v == null ? 1 : +v; } catch (e) { return 1; } })(), view: (() => { try { return localStorage.getItem('menajer2_view') || '2d'; } catch (e) { return '2d'; } })(), fx, side, phase: 'pre', m: null, speed: spdGet(), playing: false, tab: 'comm', preTab: 'xi', shown: 0, pressDone: {}, talks: {} };
  window.scrollTo(0, 0);
  drawPre();
};
const M = () => UI.match;
function oppId() { const x = M(); return x.side === 0 ? x.fx.a : x.fx.h; }

// ---------------- maç öncesi ----------------
function drawPre() {
  const S = Game.S, x = M(), fx = x.fx; const rep = Game.scoutReport(oppId());
  const xi = Game.myXI(); const bench = Game.myBench();
  const press = S.pendingPress && S.pendingPress.fx && S.pendingPress.fx.d === fx.d ? S.pendingPress : null;
  const tabsL = [['xi', 'Kadro ve taktik'], ['opp', 'Rakip raporu'], ...(press ? [['press', 'Basın toplantısı']] : [])];
  let body = '';
  if (x.preTab === 'opp') {
    const oc = Game.C(oppId());
    body = `<div class="grid2"><div class="card"><div class="row" style="margin-bottom:8px"><button class="xlk-b" data-m="club" data-id="${oc.id}">${crest(oc.id, 36)}</button><div class="grow"><h3><button class="xlk-b xlk" data-m="club" data-id="${oc.id}">${esc(oc.name)}</button></h3><div class="mu sm">Teknik direktör: ${esc(rep.coach)}</div></div></div>
      <div class="row wrap" style="gap:6px;margin-bottom:8px"><span class="pill gold">${rep.style.n}</span><span class="pill">Muhtemel diziliş ${rep.form}</span>${form(rep.res)}</div>
      <p class="tx2 sm" style="margin:0 0 8px">${esc(rep.style.d)}</p><p class="sm" style="margin:0;padding:10px 12px;border-radius:10px;background:var(--s2)"><b>Yardımcı antrenör:</b> ${esc(rep.tip)}</p>
      ${rep.inj.length ? `<p class="mu xs" style="margin-bottom:0">Eksikleri: ${esc(rep.inj.join(', '))}</p>` : ''}</div>
      <div class="card"><h3 style="margin-bottom:8px">Dikkat edilmesi gerekenler</h3>${rep.key.map(p => `<div class="row" style="padding:6px 0"><button class="xlk-b" data-m="prof" data-id="${p.id}">${face(p, 34)}</button><span class="grow"><button class="xlk-b xlk sm" style="font-weight:700" data-m="prof" data-id="${p.id}">${esc(p.name)}</button><div class="mu xs">${UI.POS_LONG[p.pos]} · ${Game.age(p)} yaş</div></span>${ovr(p)}</div>`).join('')}
      <h3 style="margin:14px 0 4px">Yardımcının notları</h3>${Game.asstAdvice().slice(0, 3).map(a => `<div class="adv"><i class="mood" style="margin-top:6px;background:${a.k === 'warn' ? 'var(--warn)' : a.k === 'good' ? 'var(--win)' : 'var(--info)'}"></i><span class="tx2">${esc(a.t)}</span></div>`).join('')}
      <div class="mu xs" style="margin-top:8px">Bizim taktik: ${S.tactic.formation} · ${['Çok defansif', 'Defansif', 'Dengeli', 'Hücum', 'Çok hücum'][S.tactic.mentality]} · Uyum %${Math.round(Game.familiarity().overall * 100)}</div></div></div>`;
  } else if (x.preTab === 'xi') {
    const slots = E.FORMATIONS[S.tactic.formation];
    const sxy = sl => { const [a, b] = E.slotBase(S.tactic.formation, sl); return [6 + b / 68 * 88, 7 + (100 - UI.rowMap(a)) * 0.84]; };
    const chip = (p, i) => { const [cx, cy] = sxy(slots[i]); if (!p) return `<button class="sb-c empty" data-m="pfix" data-i="${i}" style="left:${cx}%;top:${cy}%"><span class="sb-f"><span class="face" style="--s:40px">${ic('plus')}</span></span><b>Boş</b><small>${UI.POS_TR[E.SLOT_POS[slots[i]]] || ''}</small></button>`;
      const c = Math.round(p.cond); const na = !Game.avail(p);
      return `<button class="sb-c${na ? ' bad' : ''}" data-m="prof" data-id="${p.id}" style="left:${cx}%;top:${cy}%"><span class="sb-f">${face(p, 40)}<em class="pm-ov">${UI.ovrN ? UI.ovrN(p, E.SLOT_POS[slots[i]]) : ''}</em></span><b class="ell">${esc(Game.shortN(p.name))}</b>${c < 90 ? `<span class="sb-pc"><i style="width:${c}%;background:${UI.condCol(c)}"></i></span>` : ''}<small>${na ? `<span class="tag ${p.ban ? 'ban' : 'inj'}">${p.ban ? 'Cezalı' : 'Sakat'}</span>` : UI.POS_TR[E.SLOT_POS[slots[i]]] || ''}</small></button>`; };
    const MEN = ['Çok defansif', 'Defansif', 'Dengeli', 'Hücum', 'Çok hücum'];
    const asst = (UI.assistBox ? UI.assistBox() : '').replace(/data-act="autoxi"/g, 'data-m="pxauto"');
    const benchRow = p => `<button class="pb-r" data-m="bswap" data-id="${p.id}" title="İlk 11'e al">${posB(p.pos)}${face(p, 28)}<span class="grow ell"><b>${esc(p.name)}</b>${!Game.avail(p) ? ` <span class="tag ${p.ban ? 'ban' : 'inj'}">${p.ban ? 'Cezalı' : 'Sakat'}</span>` : ''}</span>${p.cond < 90 ? `<span class="cond ${p.cond < 65 ? 'b' : p.cond < 80 ? 'w' : ''}">%${Math.round(p.cond)}</span>` : ''}${UI.ovrN(p)}<span class="pb-sw">${ic('swap')}</span></button>`;
    body = `<div class="pm-xi"><div class="sb-pitch">${pitchLinesV()}${xi.map(chip).join('')}</div>
      <div class="pm-side"><section class="pnl"><header class="pnl-h"><h3>Taktik</h3><button class="lnk" data-m="edit">Ayrıntılı düzenle</button></header><div class="pnl-b">
        <div class="pm-row"><label class="lab">Diziliş</label><select id="pxF" class="inp">${Object.keys(E.FORMATIONS).map(f => `<option ${f === S.tactic.formation ? 'selected' : ''}>${f}</option>`).join('')}</select></div>
        <div class="pm-row"><label class="lab">Mentalite</label><div class="seg">${MEN.map((n, k) => `<button class="${S.tactic.mentality === k ? 'on' : ''}" data-pxm="${k}">${n.replace('Çok ', 'Ç. ')}</button>`).join('')}</div></div>
        <div class="row" style="gap:12px;margin-top:4px"><span class="mu sm grow">Uyum %${Math.round(Game.familiarity().overall * 100)} · Rakip oyun planı: ${esc(rep.style.n)}</span><button class="btn sm" data-m="pxauto">En iyi 11'i uygula</button></div></div></section>
        ${asst}
        <section class="pnl"><header class="pnl-h"><h3>Yedekler <span class="mu sm" style="font-weight:500">${bench.length}</span></h3><span class="mu xs">Dokun: ilk 11'e al</span></header><div class="pb-l">${bench.map(benchRow).join('')}</div></section></div></div>`;
  } else {
    body = `<div class="card pr-launch"><div class="row" style="gap:16px;align-items:flex-start"><span class="pr-mic big">${ic('chat')}</span><div class="grow"><h3 style="margin:0 0 4px">${press.derby ? 'Derbi öncesi basın toplantısı' : 'Maç öncesi basın toplantısı'}</h3><p class="mu sm" style="margin:0 0 10px">${press.qs.length} gazeteci soru sormak için bekliyor. Cevapların oyuncuların, yönetimin ve taraftarın sana bakışını etkiler.</p>
      <ul class="pr-topics">${press.qs.map(q => `<li><b>${esc(q.outlet)}</b><span>${esc(q.q)}</span></li>`).join('')}</ul></div></div>
      <div class="row" style="gap:8px;margin-top:12px"><button class="btn pri grow" data-m="pressgo">Basın odasına gir</button><button class="btn ghost" data-m="skippress">Yardımcıya bırak</button></div></div>`;
  }
  // sorunlu yerler: boş, cezalı (oynayamaz), sakat (oynarsa kondisyonu sınırlı) — sessizce değiştirilmez
  const probs = xi.map((p, i) => !p ? { i, k: 'empty' } : p.ban ? { i, k: 'ban', p } : p.inj && !(x.injOk || {})[p.id] ? { i, k: 'inj', p } : null).filter(Boolean);
  const blocking = probs.filter(q => q.k !== 'inj').length;
  const probH = probs.length ? `<section class="pm-warn ${blocking ? 'bad' : ''}"><div class="pm-wh"><b>${blocking ? 'İlk 11 tamamlanmadan maça çıkamazsın' : 'İlk 11\'inde sakat oyuncu var'}</b><span class="mu sm">Yardımcın kimseyi kendiliğinden değiştirmez. Her yer için en uygun 3 aday:</span></div>
    ${probs.map(q => { const code = E.SLOT_POS[E.FORMATIONS[S.tactic.formation][q.i]]; const cands = Game.slotCands(q.i, 3); return `<div class="pm-wr"><span class="pm-wl">${posB(code)}<span>${q.k === 'empty' ? '<b>Boş</b> · kadrodan ayrılan oyuncunun yeri' : q.k === 'ban' ? `<b>${esc(q.p.name)}</b> cezalı, oynayamaz` : `<b>${esc(q.p.name)}</b> sakat (${q.p.inj} gün) · oynarsa kondisyonu en fazla %68`}</span></span>
      <span class="pm-wc">${cands.map(c => `<button class="btn sm" data-m="pput" data-i="${q.i}" data-id="${c.id}">${esc(Game.shortN(c.name))} ${UI.ovrN(c, code)}</button>`).join('')}${q.k === 'inj' ? `<button class="btn sm ghost" data-m="injok" data-id="${q.p.id}">Yine de oynasın</button>` : ''}</span></div>`; }).join('')}</section>` : '';
  const att = Game.attendance(fx);
  app().innerHTML = `<div class="mx pre">
    <div class="ph pm-ph"><button class="back" data-m="leave" aria-label="Geri">${ic('back')}</button><div class="grow"><h1>Maç önü</h1><div class="mu sm">${esc(Game.compName(fx.comp))} · ${esc(fx.rn || (fx.r ? fx.r + '. hafta' : ''))}${fx.leg === 2 ? ' · ' + esc(aggLine()) : ''}</div></div>
      <div class="pm-cta">${press ? `<button class="btn" data-pt="press">${ic('chat')} Basın toplantısı</button>` : ''}<button class="btn pri" data-space data-m="totalk" ${blocking ? 'disabled' : ''}>Soyunma odasına geç ${ic('next')}</button></div></div>
    <div class="pm-mu"><button class="pm-t" data-m="club" data-id="${fx.h}">${crest(fx.h, 32)}<b>${esc(Game.C(fx.h).name)}</b></button><span class="pm-vs">–</span><button class="pm-t" data-m="club" data-id="${fx.a}"><b>${esc(Game.C(fx.a).name)}</b>${crest(fx.a, 32)}</button>
      <span class="pm-meta">${Game.fmtDate(fx.d, true)} · ${esc(Game.C(fx.h).stad || 'Stat')}${fx.neutral ? ' (tarafsız)' : ''}${att ? ` · Beklenen ${att.n.toLocaleString('tr-TR')} / ${att.seats.toLocaleString('tr-TR')} <i class="pm-att"><em style="width:${Math.round(att.fill * 100)}%"></em></i>${att.fill > 0.97 ? ' <b>Kapalı gişe</b>' : att.fill < 0.45 ? ' <span class="cond w">İlgi düşük</span>' : ''}` : ''}</span></div>
    <div class="tabs">${tabsL.map(([k, n]) => `<button class="${x.preTab === k ? 'on' : ''}" data-pt="${k}">${n}</button>`).join('')}</div>
    ${probH}${body}
    <div class="pm-foot"><button class="btn pri wide" data-m="totalk" ${blocking ? 'disabled' : ''}>${blocking ? 'Önce ilk 11\'i tamamla' : 'Soyunma odasına geç'}</button></div>
  </div>`;
  const root = app();
  root.querySelectorAll('[data-pt]').forEach(b => b.onclick = () => { x.preTab = b.dataset.pt; drawPre(); });
  root.querySelectorAll('[data-pxm]').forEach(b => b.onclick = () => { S.tactic.mentality = +b.dataset.pxm; drawPre(); });
  { const sel = root.querySelector('#pxF'); if (sel) sel.onchange = () => { UI.changeFormation(sel.value, true); drawPre(); }; }
  root.querySelectorAll('[data-pq]').forEach(b => b.onclick = () => { const qi = +b.dataset.pq; S.pendingPress.qs[qi].a = S.pendingPress.qs[qi].a; x.pressDone[qi] = Game.answerPress(qi, +b.dataset.pa); if (Object.keys(x.pressDone).length >= press.qs.length) S.pendingPress = null; drawPre(); });
  bindM(root);
}
function aggLine() { const x = M(); const a = Game.aggFor(x.fx); return a ? `İlk maç: ${Game.C(x.fx.a).name} ${a[1]}–${a[0]} ${Game.C(x.fx.h).name}` : ''; }
function bindM(root) {
  root.querySelectorAll('[data-m]').forEach(b => b.onclick = () => MA[b.dataset.m] && MA[b.dataset.m](b.dataset, b));
}
const MA = {
  leave() { if (M().phase === 'pre') { UI.match = null; UI.render(); } },
  prof(d) { const x = M(); const was = x.phase === 'live' && x.playing; if (was) { x.playing = false; drawCtl(); } UI.screenSheet('player', { id: +d.id }, () => { if (x.phase === 'pre') drawPre(); else if (was) { x.playing = true; drawCtl(); loop(); } }); },
  club(d) { const x = M(); const was = x.phase === 'live' && x.playing; if (was) { x.playing = false; drawCtl(); } UI.screenSheet('clubView', { id: +d.id }, () => { if (x.phase === 'pre') drawPre(); else if (was) { x.playing = true; drawCtl(); loop(); } }); },
  edit() { UI.screenSheet('tactics', {}, () => { if (M() && M().phase === 'pre') drawPre(); }); },
  pfix(d) { const i = +d.i; const S = Game.S; const code = E.SLOT_POS[E.FORMATIONS[S.tactic.formation][i]]; const c = Game.slotCands(i, 6);
    const pn = UI.sheet(`<h2>${UI.POS_TR[code] || ''} için oyuncu seç</h2><div class="card flat list" style="margin-top:12px">${c.map(p => `<button class="li" data-x="${p.id}">${posB(p.pos)}${face(p, 32)}<span class="grow"><b>${esc(p.name)}</b><div class="mu xs">${UI.POS_LONG[p.pos]} · %${Math.round(p.cond)} kondisyon</div></span>${UI.ovrN(p, code)}</button>`).join('') || '<div class="empty">Uygun oyuncu yok.</div>'}</div>`);
    pn.querySelectorAll('[data-x]').forEach(b => b.onclick = () => { UI.closeSheet(); MA.pput({ i, id: b.dataset.x }); }); },
  pput(d) { const S = Game.S; const lu = Game.myXI().map(p => p && p.id); const id = +d.id; const j = lu.indexOf(id); if (j >= 0) lu[j] = null; lu[+d.i] = id; S.lineup = lu; if (S.bench) S.bench = S.bench.filter(b => b !== id); drawPre(); },
  injok(d) { const x = M(); x.injOk = x.injOk || {}; x.injOk[+d.id] = true; drawPre(); },
  bswap(d) { const S = Game.S; const id = +d.id; const bp = Game.P(id); const xi = Game.myXI(); const slots = E.FORMATIONS[S.tactic.formation];
    const order = xi.map((p, i) => [p, i]).sort((a, b) => DB.posFit(bp, E.SLOT_POS[slots[b[1]]]) - DB.posFit(bp, E.SLOT_POS[slots[a[1]]]));
    const pn = UI.sheet(`<h2>${esc(bp.name)} kimin yerine oynasın?</h2><p class="mu sm" style="margin:4px 0 12px">Üstte ${esc(bp.name)}'in en uygun olduğu mevkiler.</p><div class="card flat list">${order.map(([p, i]) => { const code = E.SLOT_POS[slots[i]]; return `<button class="li" data-x="${i}">${posB(code)}${p ? face(p, 30) : ''}<span class="grow"><b>${p ? esc(p.name) : 'Boş'}</b><div class="mu xs">${bp.name.split(' ').pop()} bu mevkide: ${UI.ovrN(bp, code)}</div></span>${p ? UI.ovrN(p, code) : ''}</button>`; }).join('')}</div>`);
    pn.querySelectorAll('[data-x]').forEach(b => b.onclick = () => { const i = +b.dataset.x; const lu = xi.map(p => p && p.id); const out = lu[i]; lu[i] = id; S.lineup = lu; const bn = Game.myBench(true).map(p => p.id).filter(q => q !== id); if (out) bn.unshift(out); S.bench = bn.slice(0, 9); UI.closeSheet(); drawPre(); }); },
  pxauto() { const S = Game.S; S.lineup = Game.pickXI(Game.squad(S.club).filter(p => Game.avail(p)), S.tactic.formation).map(p => p && p.id); S.bench = null; UI.toast('En güçlü 11 seçildi.'); drawPre(); },
  pressgo() { const pr = Game.S.pendingPress; UI.pressRoom(pr, () => { M().preTab = 'opp'; drawPre(); }); },
  skippress() { Game.S.pendingPress = null; Game.S.board.conf = clamp(Game.S.board.conf - 1, 0, 100); M().preTab = 'opp'; drawPre(); },
  totalk() { const x = M(); try { const lg = Game.C(Game.S.club).lg; const tb = Game.table(lg); const me0 = tb.find(r => r.id === Game.S.club); x.pos0 = me0 && me0.p ? tb.indexOf(me0) + 1 : 0; x.tb0 = Game.table(lg).find(r => r.id === Game.S.club); } catch (e) {} x.m = Game.buildMatch(x.fx); x.att = Game.attendance(x.fx); x.m.on(onEvent); talkSheet('pre', () => { try { x.m.say(Game.crowdLine('kickoff', x), 'crowd'); } catch (e) {} startLive(); }); },
  play() { const x = M(); x.playing = !x.playing; if (x.playing) { x.last = performance.now(); loop(); } crowdAmb(true); drawCtl(); },
  hl(d) { const x = M(); x.hl = d.v; x.inMom = false; x.hlEv = null; try { localStorage.setItem('menajer2_hl', d.v); } catch (e) {} skipUI(d.v !== 'full'); if (d.v === 'full') paint(1); drawCtl(); },
  speed(d) { M().speed = +d.v; try { localStorage.setItem('menajer2_speed', d.v); } catch (e) {} drawCtl(); },
  zoom() { const x = M(); x.zoom = ((x.zoom == null ? 1 : x.zoom) + 1) % 3; try { localStorage.setItem('menajer2_zoom', x.zoom); } catch (e) {} drawCtl(); paint(1); },
  view() { const x = M(); x.view = x.view === '2d' ? '3d' : '2d'; try { localStorage.setItem('menajer2_view', x.view); } catch (e) {} drawCtl(); paint(1); },
  subs() { subsSheet(); }, tac() { tacSheet(); },
  skip() { const x = M(); const was = x.playing; x.playing = false; drawCtl(); let asst = false;
    const draw = () => { const pn = UI.sheet(`<h2>Maçı sonuçlandır</h2><p class="tx2" style="margin:6px 0 14px">Kalan ${Math.max(0, 90 - x.m.minute())} dakika anında oynanır. Sonucu ve istatistikleri maç sonunda görürsün.</p>
      <button class="optrow ${asst ? 'on' : ''}" data-x="asst"><span class="grow"><b>Yardımcım oyuncu değişikliği yapsın</b><span class="mu xs">Açıksa yorulan ya da sakatlanan oyuncuları o değiştirir; kapalıysa kadron olduğu gibi kalır.</span></span><span class="tog ${asst ? 'on' : ''}"></span></button>
      <div class="row" style="gap:8px;margin-top:16px"><button class="btn grow" data-x="no">Vazgeç</button><button class="btn pri grow" data-x="go">Sonuca git</button></div>`, { lock: true });
      pn.querySelector('[data-x=asst]').onclick = () => { asst = !asst; draw(); };
      pn.querySelector('[data-x=no]').onclick = () => { UI.closeSheet(); if (was) { x.playing = true; drawCtl(); loop(); } };
      pn.querySelector('[data-x=go]').onclick = () => { UI.closeSheet(); try { Crowd.Snd.stop(); } catch (e) {} skipToEnd(asst); }; };
    draw(); },
  keys() { UI.sheet(`<h2>Klavye kısayolları</h2><div class="card flat list" style="margin-top:12px">${KEYS_HELP.map(([k, n]) => `<div class="li"><kbd>${k}</kbd><span class="grow">${n}</span></div>`).join('')}</div>`); },
  snd() { const on = Crowd.Snd.toggle(); if (on) crowdAmb(true); UI.toast(on ? 'Stat sesi açık' : 'Stat sesi kapalı', 1400); drawCtl(); },
};
// ---------------- soyunma odası: takım konuşması ----------------
// Kendine ait sahne: dolaplar, formalar, oyuncular. Konuşma adım adım ilerler: takıma hitap, kaptanın cevabı,
// tek tek oyunculara söz, kapanış. Her söz oyuncuların kişiliğine ve maçtaki performansına göre karşılık bulur.
const LR_LINES = {
  praise: { pos: ['Sağ olun hocam, takım için oynadım.', 'Teşekkürler hocam, bu güveni boşa çıkarmayacağım.', 'Bunu duymak iyi geldi. Devam edeceğim.'], neg: ['Bugün iyi değildim hocam, bunu ben de biliyorum.', 'Övgüyü hak ettiğimi düşünmüyorum.'] },
  crit: { pos: ['Haklısınız hocam. Bu hafta antrenmanda farkı göreceksiniz.', 'Kabul ediyorum, daha iyisini yapmam lazım.'], neg: ['Bunu herkesin önünde söylemenize gerek yoktu.', 'Sahada kötü olan sadece ben miydim?', 'Saygı duyuyorum ama katılmıyorum hocam.'] },
  more: { pos: ['Beni izleyin hocam.', 'Hazırım, ne isterseniz yaparım.'], neg: ['Elimden geleni zaten yapıyorum.', 'Bu baskı bana yardımcı olmuyor hocam.'] },
  back: { pos: ['Bunu duymaya ihtiyacım vardı hocam.', 'Arkamda olduğunuzu bilmek önemli.'], neg: ['Tamam hocam.', 'Anladım.'] },
  cool: { pos: ['Haklısınız, kafamı soğutacağım.', 'Tamam hocam, kartla oynuyorum, dikkat ederim.'], neg: ['Hakem bana karşı hocam, ben ne yapayım!', 'Sakinim zaten!'] },
  lead: { pos: ['Takımı ben toparlarım hocam.', 'Sözüm söz, sahada sesimi duyacaklar.'], neg: ['Bu yük bana fazla hocam.', 'Herkes kendi işini yapsın önce.'] },
  task: { pos: ['Anlaşıldı. Planı harfiyen uygulayacağım.', 'Tamam hocam, o bölgeyi kapatırım.'], neg: ['Zaten bunu yapıyorum hocam.', 'Sahada işler göründüğü gibi değil.'] },
};
const LR_IND = [['praise', 'Övgü', 'Bugünkü oyununu takdir ediyorum.'], ['back', 'Destek ol', 'Sana güveniyorum, kafana takma.'], ['more', 'Daha fazlasını iste', 'Senden daha fazlasını bekliyorum.'], ['crit', 'Eleştir', 'Bugün seviyenin altındaydın.'], ['cool', 'Sakinleştir', 'Kafanı soğut, kartla oynuyorsun; bize on bir kişi lazım.'], ['task', 'Görevini hatırlat', 'Senden tek bir şey istiyorum: görevine sadık kal.'], ['lead', 'Liderlik iste', 'Sahada takımı sen sürükleyeceksin, sesini duyur.']];
const LR_CLOSE = {
  ft: [['rest', 'Yarın izin. Dinlenin, kafanızı boşaltın.', 'rahat'], ['work', 'Pazartesi sabah erkenden sahadayız. Çok çalışacağız.', 'disiplin'], ['next', 'Bu maçı kapatıyoruz. Önümüzdeki maça odaklanın.', 'odak'], ['proud', 'Sonuç ne olursa olsun, bugün mücadelenizle gurur duydum.', 'gurur'], ['angry', 'Bu kabul edilemez! Bu formayı terletmeyen bir daha giymez.', 'öfke']],
  ht: [['tight', 'Sahaya çıkın, ilk on dakika hata yok.', 'odak'], ['go', 'Gidin ve oyunu alın!', 'tutku'], ['calm', 'Planımız aynı. Sakin ve sabırlı.', 'sakin'], ['believe', 'Bu maç bitmedi. Size inanıyorum!', 'inanç'], ['angry', 'Bu ilk yarı utanç vericiydi. Kendinize gelin!', 'öfke']],
  pre: [['focus', 'Plan belli. İlk düdükten itibaren konsantre olun.', 'odak'], ['enjoy', 'Bu formayı giymenin tadını çıkarın.', 'rahat'], ['war', 'Her topa son topmuş gibi gidin!', 'tutku'], ['fans', 'Tribünlere bakın. Bugün bu insanlar için oynuyoruz.', 'taraftar'], ['nofear', 'Kimseden korkmuyoruz. Kendi oyunumuzu dayatacağız.', 'cesaret']],
};
const pick = a => a[Math.floor(Math.random() * a.length)];
function jersey(col, num) {
  return `<svg viewBox="0 0 60 56" class="jr"><path d="M18 3l-14 7 5 13 6-3v33h30V20l6 3 5-13-14-7c-2 4-6 6-12 6S20 7 18 3z" fill="${col}" stroke="rgba(0,0,0,.35)" stroke-width="1.2"/><path d="M18 3c2 4 6 6 12 6s10-2 12-6" fill="none" stroke="rgba(255,255,255,.35)" stroke-width="1.5"/><text x="30" y="40" text-anchor="middle" font-size="17" font-weight="800" fill="rgba(255,255,255,.92)" font-family="Barlow Condensed,sans-serif">${num || ''}</text></svg>`;
}
function talkSheet(ctx, done) { lockerRoom(ctx, done); }
function lockerRoom(ctx, done) {
  try { UI.closeSheet(); } catch (e) {}
  const x = M(), m = x.m, me = m.teams[x.side], op = m.teams[1 - x.side];
  const S = Game.S, club = Game.myClub ? Game.myClub() : null, cc = me.color || (club && club.color) || '#2D6BE4';
  if (ctx === 'ft' && !m.teams[0].on[0].rating && m.finish) m.finish();
  const ppl = (ctx === 'pre' ? me.on.concat(me.bench.slice(0, 5)) : me.on.concat(me.bench.filter(b => b.subbed || b.mins > 0))).filter(p => !p.red || ctx !== 'pre').slice(0, 16);
  const capId = S.captain || ((Game.hierarchy && Game.hierarchy()[0]) || {}).id; const cap = ppl.find(p => p.id === capId) || ppl.find(p => p.slot !== 'GK') || ppl[0];
  const diff = me.st.goals - op.st.goals;
  const rate = p => ctx === 'ft' ? (p.rating || 6.5) : ctx === 'ht' ? liveRating(p, me, op) : 6.6;
  const st = { step: 'open', said: [], reacts: new Map(), ind: 0, sel: null, mood: Game.teamMorale ? Game.teamMorale() : 60, log: [] };
  const intro = ctx === 'pre' ? `Maça dakikalar var. ${esc(op.short)} karşısında ilk on bir soyunma odasında seni bekliyor.`
    : ctx === 'ht' ? `Devre arası, skor ${me.st.goals}–${op.st.goals}. ${diff > 0 ? 'Oyuncular rahat ama dikkatli olmaları gerekiyor.' : diff < 0 ? 'Odada sessizlik var. Kimse göz göze gelmiyor.' : 'Oyuncular nefeslenirken senin söyleyeceklerini bekliyor.'}`
    : `Maç bitti: ${me.st.goals}–${op.st.goals}. ${diff > 0 ? 'Odada müzik çalıyor, oyuncular birbirini kutluyor.' : diff < 0 ? 'Kramponlar sessizce çıkarılıyor. Kimse konuşmuyor.' : 'Oyuncular yarım kalmış bir iş hissiyle oturuyor.'}`;
  const back = ppl.slice(0, Math.ceil(ppl.length / 2)), front = ppl.slice(Math.ceil(ppl.length / 2));
  const P = p => Game.P(p.id) || { id: p.id, name: p.name };
  const seat = p => `<button class="lr-p" data-lp="${p.id}" style="--d:${(ppl.indexOf(p) % 8) * 40}ms"><span class="lr-bub" id="lb${p.id}" hidden></span>${UI.face(P(p), 64)}<b class="ell">${esc(p.sn)}</b>${ctx !== 'pre' ? `<span class="rate ${rateCls(rate(p))}">${rate(p).toFixed(1)}</span>` : `<span class="mu xs">${UI.POS_TR[E.SLOT_POS[p.slot]] || ''}</span>`}</button>`;
  const lockers = row => `<div class="lr-row">${row.map(p => `<div class="lk"><div class="lk-plate">${esc(p.sn)}</div>${jersey(cc, p.num)}<div class="lk-hook"></div></div>`).join('')}</div>`;
  const meAv = UI.avatar ? UI.avatar(S.me && S.me.av, { club: cc, shadow: false }) : '';
  app().innerHTML = `<div class="lr" style="--cc:${cc}">
    <div class="lr-top"><div><div class="mu sm">${ctx === 'pre' ? 'Maç öncesi' : ctx === 'ht' ? 'Devre arası' : 'Maç sonu'} · Soyunma odası</div><b>${esc(me.short)} ${ctx !== 'pre' ? `${me.st.goals}–${op.st.goals}` : 'vs'} ${esc(op.short)}</b></div><div class="lr-mood"><span class="mu xs">Oda havası</span><div class="bar"><i id="lrm" style="width:${st.mood}%"></i></div></div></div>
    <div class="lr-scene"><div class="lr-wall">${lockers(ppl)}</div><div class="lr-bench b1"></div><div class="lr-bench b2"></div>
      <div class="lr-seats"><div class="lr-srow r1">${back.map(seat).join('')}</div><div class="lr-srow r2">${front.map(seat).join('')}</div></div></div>
    <div class="lr-dlg"><div class="lr-me">${meAv}</div><div class="lr-box"><div class="lr-who" id="lrw">${esc(S.manager || 'Teknik direktör')}</div><div class="lr-txt" id="lrt"></div><div class="lr-opts" id="lro"></div></div></div></div>`;
  window.scrollTo(0, 0);
  const T = document.getElementById('lrt'), O = document.getElementById('lro'), Wh = document.getElementById('lrw');
  const say = (who, txt, cls) => { Wh.textContent = who; Wh.className = 'lr-who ' + (cls || ''); T.innerHTML = `<span class="tw">${txt}</span>`; };
  const opts = (list) => { O.innerHTML = list.map(([k, n, sub]) => `<button data-o="${k}"><b>${esc(n)}</b>${sub ? `<span>${esc(sub)}</span>` : ''}</button>`).join(''); O.querySelectorAll('[data-o]').forEach(b => b.onclick = () => act(b.dataset.o)); };
  const bubble = (p, txt, v) => { const el = document.getElementById('lb' + p.id); if (!el) return; el.hidden = false; el.className = 'lr-bub ' + (v >= 3 ? 'pos' : v <= -3 ? 'neg' : ''); el.textContent = txt; el.style.animation = 'none'; el.offsetWidth; el.style.animation = ''; };
  const setMood = d => { st.mood = clamp(st.mood + d, 0, 100); const b = document.getElementById('lrm'); if (b) b.style.width = st.mood + '%'; };
  const sel = (on) => { app().querySelector('.lr-scene').classList.toggle('picking', on); app().querySelectorAll('.lr-p').forEach(b => b.onclick = on ? () => pickP(+b.dataset.lp) : null); };
  function act(k) {
    if (st.step === 'open') {
      const tk = Game.TALKS[ctx].find(t => t.k === k); if (!k) { st.step = 'close'; return closeStep(); }
      say(S.manager || 'Teknik direktör', '“' + esc(tk.n) + '”'); O.innerHTML = '';
      const rs = Game.doTeamTalk(m, ctx, k); const avg = rs.reduce((a, r) => a + r.v, 0) / Math.max(1, rs.length);
      rs.forEach((r, i) => { st.reacts.set(r.p.id, r.v); if (ppl.includes(r.p)) setTimeout(() => bubble(r.p, r.txt, r.v), 250 + i * 90); });
      setMood(avg * 1.6);
      const cl = avg >= 4 ? ['Hocam, hepimiz aynı şeyi düşünüyoruz. Bu enerjiyi sahaya taşıyacağız.', 'Duydunuz hocayı! Hadi beyler!'] : avg >= 1 ? ['Anlaşıldı hocam. Herkes ne yapması gerektiğini biliyor.'] : avg >= -2 ? ['Tamam hocam.', 'Mesajı aldık.'] : ['Hocam, bazı arkadaşlar bunu ağır buldu. Biraz sakin olalım.'];
      setTimeout(() => { if (!cap) return next(); say(cap.sn + ' · kaptan', '“' + pick(cl) + '”', 'cap'); next(); }, 1100 + rs.length * 40);
      function next() { st.step = 'ind'; opts([['pick', 'Bir oyuncuyla konuş', 'Sahnede bir oyuncuya dokun'], ['close', 'Konuşmayı bitir', '']]); }
      return;
    }
    if (st.step === 'ind') { if (k === 'close') { st.step = 'close'; return closeStep(); } if (k === 'pick') { say(S.manager || 'Teknik direktör', 'Kiminle konuşacaksın? Bir oyuncuya dokun.'); O.innerHTML = '<button data-o="cancel"><b>Vazgeç</b></button>'; O.querySelector('button').onclick = () => { sel(false); act('back'); }; sel(true); return; } if (k === 'back') { opts([['pick', 'Bir oyuncuyla konuş', st.ind ? `${2 - st.ind} hakkın kaldı` : 'Sahnede bir oyuncuya dokun'], ['close', 'Konuşmayı bitir', '']]); return; } }
    if (st.step === 'indk') {
      const p = st.sel; const tk = LR_IND.find(t => t[0] === k); say(S.manager || 'Teknik direktör', `“${esc(p.sn)}, ${esc(tk[2].charAt(0).toLowerCase() + tk[2].slice(1))}”`); O.innerHTML = '';
      const P0 = Game.P(p.id) || {}; const ps = P0.ps || { tmp: 10, prs: 10, prof: 10, amb: 10 }; const r = rate(p);
      let v = k === 'praise' ? (r >= 7 ? 7 : r >= 6.5 ? 3 : -4) : k === 'crit' ? (r < 6.3 ? (ps.prof >= 13 ? 5 : ps.tmp <= 8 ? -10 : -3) : -9) : k === 'more' ? (ps.amb >= 13 ? 4 : r < 6.4 ? 1 : -3) : k === 'cool' ? (p.yc ? (ps.tmp >= 9 ? 5 : 1) : ps.tmp <= 7 ? 2 : -2) : k === 'task' ? (ps.prof >= 12 ? 3 : r >= 7 ? -2 : 1) : k === 'lead' ? ((P0.a && P0.a.ldr >= 13) || ps.prs >= 14 ? 6 : -3) : (r < 6.4 || diff < 0 ? 6 : 2);
      if (k === 'cool' && v > 0 && p.yc) p.calm = 1; if (k === 'lead' && v > 0) me.on.forEach(q => { if (!q.out && q !== p) q.morale = clamp((q.morale || 60) + 2, 0, 100); });
      if (ctx === 'pre' && k !== 'more' && k !== 'back') v = Math.min(v, 1);
      p.morale = clamp((p.morale || 60) + v, 0, 100); if (P0.id) { P0.morale = clamp(P0.morale + v * 0.6, 0, 100); P0.talkBoost = clamp((P0.talkBoost || 0) + Math.round(v / 2), -20, 20); }
      setMood(v * 0.6);
      setTimeout(() => { say(p.sn, '“' + pick(LR_LINES[k][v > 0 ? 'pos' : 'neg']) + '”', v > 0 ? 'pos' : 'neg'); bubble(p, v >= 3 ? 'Memnun' : v <= -3 ? 'Kırgın' : 'Dinledi', v);
        st.ind++; st.step = 'ind'; opts(st.ind < 2 ? [['pick', 'Başka bir oyuncuyla konuş', `${2 - st.ind} hakkın kaldı`], ['close', 'Konuşmayı bitir', '']] : [['close', 'Konuşmayı bitir', '']]); }, 900);
      return;
    }
    if (st.step === 'close') {
      const c = LR_CLOSE[ctx].find(t => t[0] === k); say(S.manager || 'Teknik direktör', '“' + esc(c[1]) + '”'); O.innerHTML = '';
      const fav = (x.fx && Game.C(x.fx.h === Game.S.club ? x.fx.h : x.fx.a).rep || 50) - (x.fx && Game.C(x.fx.h === Game.S.club ? x.fx.a : x.fx.h).rep || 50); const eff = { rest: 2, work: diff < 0 ? 2 : -1, next: 1, tight: 1, go: diff < 0 ? 2 : 0, calm: diff >= 0 ? 2 : 0, focus: 1, enjoy: 1, war: 2, proud: diff < 0 ? 3 : 1, angry: diff < 0 ? (Math.random() < 0.55 ? 3 : -3) : -4, believe: diff < 0 ? 3 : diff === 0 ? 2 : 0, fans: x.fx && x.fx.h === Game.S.club ? 3 : 0, nofear: fav < -8 ? 3 : fav > 8 ? -1 : 1 }[k] || 0;
      me.on.forEach(p => { if (!p.out) p.morale = clamp((p.morale || 60) + eff, 0, 100); }); setMood(eff * 2);
      if (ctx === 'ft' && k === 'rest') S.restNext = true;
      setTimeout(() => { const lbl = ctx === 'ft' ? 'Soyunma odasından çık' : ctx === 'ht' ? 'Sahaya dön' : 'Tünele çık';
        T.innerHTML += `<div class="lr-sum">${st.mood >= 66 ? 'Oyuncular inanmış görünüyor.' : st.mood >= 45 ? 'Oda sakin, herkes kendi işine odaklandı.' : 'Havada gerginlik var. Bazı oyuncular kırgın.'}</div>`;
        O.innerHTML = `<button class="lr-go" data-o="done"><b>${lbl}</b></button>`; O.querySelector('button').onclick = () => { try { done(); } catch (e) { console.error(e); if (ctx === 'ft') finish(); } }; }, 700);
    }
  }
  function pickP(id) { const p = ppl.find(q => q.id === id); if (!p) return; sel(false); app().querySelectorAll('.lr-p').forEach(b => b.classList.toggle('on', +b.dataset.lp === id)); st.sel = p; st.step = 'indk';
    say(S.manager || 'Teknik direktör', `${esc(p.sn)} sana bakıyor${ctx !== 'pre' ? ` (maç puanı ${rate(p).toFixed(1)})` : ''}. Ne söyleyeceksin?`); opts(LR_IND.map(([k2, n, sub]) => [k2, n, sub])); }
  function closeStep() { say(S.manager || 'Teknik direktör', 'Son sözün ne olacak?'); opts(LR_CLOSE[ctx].map(([k2, n, tone]) => [k2, n, 'Ton: ' + tone])); }
  say(S.manager || 'Teknik direktör', intro); T.innerHTML = `<span class="tw">${intro}</span>`; Wh.textContent = 'Soyunma odası'; Wh.className = 'lr-who nar';
  setTimeout(() => { opts(Game.TALKS[ctx].map(t => [t.k, t.n, 'Ton: ' + t.tone]).concat([['', 'Bir şey söyleme', 'Sessizce dinle']])); }, 400);
}

// ---------------- tribün ve ses ----------------
const Crowd = window.Crowd || { draw() {}, Snd: { on: false, init() {}, resume() {}, setAmb() {}, roar() {}, ooh() {}, groan() {}, clap() {}, boo() {}, whistle() {}, toggle() { return false; }, stop() {} } };
const SND_ON = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M4 10v4h3l6 4V6l-6 4z"/><path d="M16.5 9a4 4 0 0 1 0 6M19 6.5a7.5 7.5 0 0 1 0 11"/></svg>';
const SND_OFF = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M4 10v4h3l6 4V6l-6 4z"/><path d="M17 9.5l5 5M22 9.5l-5 5"/></svg>';
if (!window._sndGest) { window._sndGest = 1; const g = () => { if (Crowd.Snd.ac) Crowd.Snd.resume(); }; document.addEventListener('pointerdown', g, true); document.addEventListener('keydown', g, true); }
function crowdState() {
  const x = M(); if (x.cst) return x.cst; const fx = x.fx, h = Game.C(fx.h), a = Game.C(fx.a), m = x.m;
  const att = x.att || { fill: 0.75, mood: 0 }; const atmo = Game.atmo ? Game.atmo(fx.h) : 0.6;
  const awayFill = clamp(0.25 + (a ? a.rep / 160 : 0.3) + (att.derby ? 0.3 : 0), 0.15, 1) * (fx.neutral ? 0.9 : 1);
  x.cst = { fill: clamp(att.fill, 0.05, 1), awayFill, hc: h.color || m.teams[0].color, hc2: h.color2 || '#FFFFFF', ac: m.teams[1].color, ac2: (a && a.color2 && a.color2 !== m.teams[1].color) ? a.color2 : (a && a.color !== m.teams[1].color ? a.color : '#E9ECEF'), atmo, name: m.teams[0].short || h.name, derby: !!att.derby, key: fx.h + '-' + fx.a + '-' + Math.round(att.fill * 100) };
  return x.cst;
}
function crowdMood(k) { const x = M(); if (!x) return; x.cmood = { k, t0: performance.now() }; }
// ortam uğultusu: atmosfer × doluluk; atak kaleye yaklaştıkça yükselir; duraklatınca kısılır
function crowdAmb(force) {
  const x = M(); if (!x || !x.m) return; const Sd = Crowd.Snd; if (!Sd.ac) return; const st = crowdState();
  let v = 0.05 + st.atmo * 0.16 * (0.35 + st.fill * 0.65); if (st.derby) v *= 1.2;
  const b = x.m.ball; if (b && x.playing) { if (b.x > 80) v *= 1.5; else if (b.x < 22) v *= 1.15; }
  if (!x.playing || x.phase !== 'live') v *= 0.35; if (x.speed >= 3) v *= 0.55;
  const k = x.cmood && x.cmood.k, age = x.cmood ? (performance.now() - x.cmood.t0) / 1000 : 99;
  if (k === 'boo' && age < 8) v *= 0.7; if ((k === 'away') && age < 10) v *= 0.55;
  Sd.setAmb(Math.min(0.5, v));
  // gerilim: ev sahibi rakip kaleye yaklaştıkça yükselir; rakip bizim kaleye gelince endişeli uğultu
  let tn = 0; if (b && x.playing && x.phase === 'live' && x.speed < 3) { const [ax] = x.m.tp(0, b.x, b.y); const own = x.m.poss === 0;
    if (own && ax > 62) tn = Math.min(1, (ax - 62) / 36); else if (!own && ax < 30) tn = Math.min(0.55, (30 - ax) / 40);
    tn *= 0.5 + st.atmo * 0.6 * (0.4 + st.fill * 0.6);
    const recent = k && k !== 'idle' && k !== 'tense' && age < 8;
    if (!recent) { if (own && ax > 84) { if (k !== 'tense') crowdMood('tense'); x.cmood.lv = tn; } else if (k === 'tense' && !(x.m.restart && x.m.restart.type === 'pen')) x.cmood = { k: 'idle', t0: 0 }; } }
  Sd.setTension(tn);
  if (Sd.update) Sd.update(x); // gerçek kayıtlar: tezahürat, kendi takımını yuhalama
}
function crowdStart() {
  const x = M(); if (!x) return; const Sd = Crowd.Snd; x.cmood = { k: 'idle', t0: 0 };
  if (Sd.on) { Sd.init(); Sd.resume(); }
  if (Sd.setVenue) { const hc = Game.C(x.fx.h), ac = Game.C(x.fx.a); Sd.setVenue(crowdState(), x.att, { fav: (hc && ac) ? hc.rep - ac.rep : 0 });
    Sd.onBoo = (d) => { const y = M(); if (!y || !y.m) return; crowdMood('boo'); if (Math.random() < 0.55) { const nm = y.m.teams[0].short || 'Ev sahibi';
      y.m.say(d > 0.75 ? `Tribünler ${nm} oyuncularını yuhalıyor! Sabır taşmış durumda.` : [`${nm} taraftarı kendi takımına tepkili, ıslıklar yükseliyor.`, 'Tribünlerden kendi takımına yuhalamalar geliyor.', `Ev sahibi seyircisi memnun değil; her geri pasta ıslık var.`][Math.floor(Math.random() * 3)], 'crowd'); } }; }
  if (!x.fast) { Sd.whistle(1, true); setTimeout(() => crowdAmb(true), 200); crowdMood('kick'); }
  const i = document.getElementById('mstdi'); if (i) { const st = crowdState(); i.innerHTML = `<b>${(x.att ? x.att.n : 0).toLocaleString('tr-TR')}</b> seyirci · %${Math.round(st.fill * 100)} dolu · ${Game.atmoText ? Game.atmoText(st.atmo) : ''}`; }
}
function crowdTick(now) {
  const x = M(); if (!x) return; const cv = document.getElementById('mstd');
  if (cv && now - (x.stT || 0) > 33) { x.stT = now; try { Crowd.draw(cv, crowdState(), x.cmood || { k: 'idle' }, now); } catch (e) {} }
  if (now - (x.ambT || 0) > 250) { x.ambT = now; crowdAmb(); }
}
function crowdEv(ev) {
  const x = M(); if (!x || x.fast) return; const Sd = Crowd.Snd; const quiet = x.speed >= 3 || x.phase === 'replay';
  if (x.hl && x.hl !== 'full' && !x.inMom && ev.type !== 'goal') return;
  const m = x.m, hg = m.teams[0].st.goals, ag = m.teams[1].st.goals;
  if (ev.type === 'goal') { if (ev.side === 0) { crowdMood('cheer'); Sd.net(); Sd.roar(hg - ag <= 1 && m.minute() > 75 || (crowdState().derby)); }
    else { crowdMood('away'); Sd.net(); Sd.groan(); Sd.duck(5); Sd.awayRoar(); setTimeout(() => Sd.clap(1.5, 0.1), 2600); if (hg < ag && x.att && x.att.mood < 0.2) setTimeout(() => { crowdMood('boo'); Sd.boo(); }, 3200); } return; }
  if (quiet) return;
  if (ev.type === 'shot') { Sd.kick(ev.header ? 0.2 : 0.4 + Math.min(0.6, ev.xg)); if (ev.side === 0) Sd.rise(Math.min(1, 0.25 + ev.xg * 1.6)); return; }
  if (ev.type === 'save' || ev.type === 'miss') { const lv = Math.min(1, (ev.xg || 0) * 2.5 + (ev.hard ? 0.3 : 0));
    if (ev.side === 0) { if (lv > 0.25) { crowdMood('oh'); Sd.ooh(lv); } else { Sd.riseStop(); if (ev.type === 'save') Sd.clap(1.2, 0.15); } }
    else { if (lv > 0.4) { crowdMood('relief'); Sd.relief(); } else if (ev.type === 'save') Sd.clap(1.6, 0.22); } }
  else if (ev.type === 'card') { Sd.whistle(1); if (ev.side === 1) setTimeout(() => Sd.clap(1.2, 0.2), 300); else if (Math.random() < 0.6) setTimeout(() => { crowdMood('boo'); Sd.boo(); }, 400); }
  else if (ev.type === 'sendoff') { Sd.whistle(1, true); setTimeout(() => { if (ev.side === 0) { crowdMood('boo'); Sd.boo(); } else Sd.roar(false); }, 500); }
  else if (ev.type === 'pen') { Sd.whistle(1, true); if (ev.side === 1) setTimeout(() => { crowdMood('boo'); Sd.boo(); }, 600); else { crowdMood('tense'); x.cmood.lv = 1; setTimeout(() => Sd.ooh(0.3), 500); } }
  else if (ev.type === 'pensave' || ev.type === 'penmiss') { if (ev.side === 1) { crowdMood('cheer'); Sd.roar(false); } else { crowdMood('oh'); Sd.groan(); } }
  else if (ev.type === 'injury') Sd.whistle(1);
}
// ---------------- canlı maç ----------------
function startLive() {
  const x = M(); x.phase = 'live'; x.playing = true; x.acc = 0; x.last = performance.now();
  drawLive(); loop(); crowdStart();
}
function drawLive() {
  const x = M(), m = x.m, fx = x.fx;
  const code = t => esc(String(t.short || '').replace(/[^A-Za-zÇĞİÖŞÜçğıöşü]/g, '').slice(0, 3).toLocaleUpperCase('tr'));
  app().innerHTML = `<div class="mx live on-dark">
    <div class="ptch"><canvas id="mcv"></canvas>
      <div class="sbug" style="--hc:${m.teams[0].color};--ac:${m.teams[1].color}"><div class="sb1"><span class="t">${crest(fx.h, 20)}<b title="${esc(m.teams[0].short)}">${code(m.teams[0])}</b></span><span class="sc" id="msc">0<i></i>0</span><span class="t r"><b title="${esc(m.teams[1].short)}">${code(m.teams[1])}</b>${crest(fx.a, 20)}</span><span class="clock" id="mclk">0'</span></div><div id="mset" class="setp"></div>${fx.leg === 2 ? `<div class="agg" id="magg"></div>` : ''}</div>
      <div id="mflash"></div><div id="mtick" class="tick" aria-live="polite"></div></div>
    <div class="mctl" id="mctl"></div>
    <div class="mxi" id="mxi"></div>
    <div class="side"><div class="side-h"><span class="mu xs" id="mstdi"></span><button class="kbd-h" data-m="keys" title="Klavye kısayolları">⌨</button></div><div class="tabs">${[['comm', 'Anlatım'], ['stats', 'İstatistik'], ['pl', 'Oyuncular'], ['xi', 'Kadro']].map(([k, n]) => `<button class="${x.tab === k ? 'on' : ''}${k === 'xi' ? ' lq-only' : ''}" data-mt="${k}">${n}</button>`).join('')}</div>
    <div id="mpane"></div></div></div>`;
  app().querySelectorAll('[data-mt]').forEach(b => b.onclick = () => setTab(b.dataset.mt));
  placeXi();
  x.cv = document.getElementById('mcv'); sizeCanvas(); window.onresize = sizeCanvas;
  drawCtl(); drawPane(true); drawXi(true); paint(1);
  if (x.hl && x.hl !== 'full' && !x.inMom) skipUI(true);
}
// telefon yatay: kadro paneli sağdaki sekmelere taşınır, sayfa kaymaz
const LQ = window.matchMedia('(orientation:landscape) and (max-height:520px) and (max-width:999px)');
function setTab(k) {
  const x = M(); if (!x) return; if (k === 'xi' && !LQ.matches) k = 'comm';
  x.tab = k; app().querySelectorAll('[data-mt]').forEach(y => y.classList.toggle('on', y.dataset.mt === k));
  const sd = app().querySelector('.mx.live>.side'); if (sd) sd.dataset.t = k;
  x.shown = 0; drawPane(true); if (k === 'xi') drawXi(true);
}
function placeXi() {
  const x = M(); const mx = app().querySelector('.mx.live'), xi = document.getElementById('mxi'); if (!x || !mx || !xi) return;
  const sd = mx.querySelector(':scope>.side');
  if (LQ.matches) { if (xi.parentNode !== sd) sd.appendChild(xi); }
  else if (xi.parentNode !== mx) mx.insertBefore(xi, sd);
  setTab(x.tab === 'xi' && !LQ.matches ? 'comm' : x.tab || 'comm');
}
LQ.addEventListener('change', () => { if (M() && app().querySelector('.mx.live')) { placeXi(); sizeCanvas(); } });
function sizeCanvas() { const x = M(); if (!x || !x.cv) return; const r = x.cv.getBoundingClientRect(); const d = window.devicePixelRatio || 1; x.cv.width = Math.round(r.width * d); x.cv.height = Math.round(r.height * d); paint(1); }
function hudAlert() {
  const x = M(); if (!x || !x.m) return ''; const t = x.m.teams[x.side]; const on = t.on.filter(p => !p.out);
  const yc = on.filter(p => p.yc).length, tired = on.filter(p => p.cond < 60).length, inj = on.filter(p => p.inj).length;
  const a = [inj ? inj + ' sakat' : '', yc ? yc + ' kartlı' : '', tired ? tired + ' yorgun' : ''].filter(Boolean);
  return a.length && t.subsLeft > 0 ? `<button class="alrt ${inj ? 'bad' : ''}" data-m="subs" title="Değişiklik ekranını aç">${a.join(' · ')}</button>` : '';
}
function drawCtl() {
  const x = M(); const el = document.getElementById('mctl'); if (!el) return; const t = x.m.teams[x.side];
  el.innerHTML = `<div class="cg"><button class="btn pp ${x.playing ? '' : 'pri'}" data-m="play" aria-label="${x.playing ? 'Duraklat (Boşluk)' : 'Oynat (Boşluk)'}" title="${x.playing ? 'Duraklat' : 'Oynat'} · Boşluk">${ic(x.playing ? 'pause' : 'play')}</button>
    <div class="seg spd">${SPEEDS.map((s2, i) => `<button class="${x.speed === i ? 'on' : ''}" data-m="speed" data-v="${i}" title="${s2[1]} · ${i + 1}">${s2[1]}</button>`).join('')}</div></div>
    <div class="cg"><div class="seg hlseg" title="Ne kadarını izlemek istersin?">${HLM.map(([k, n]) => `<button class="${(x.hl || 'full') === k ? 'on' : ''}" data-m="hl" data-v="${k}">${n}</button>`).join('')}</div></div>
    <div class="cg"><button class="btn" data-m="subs" title="Oyuncu değişikliği · S">${ic('swap')} Değişiklik <span class="cnt">${t.subsLeft}</span></button><button class="btn" data-m="tac" title="Taktik · T">${ic('tactic')} Taktik</button>${hudAlert()}</div>
    <div class="cg util"><button class="btn ic" data-m="view" aria-label="Kamera" title="Kamera">${x.view === '2d' ? '3D' : '2D'}</button>${x.view === '2d' ? `<button class="btn ic" data-m="zoom" aria-label="Yakınlık" title="Yakınlık">${['Geniş', 'Orta', 'Yakın'][x.zoom == null ? 1 : x.zoom]}</button>` : ''}<button class="btn ic" data-m="snd" aria-label="Ses" title="Stat sesi">${Crowd.Snd.on ? SND_ON : SND_OFF}</button><button class="btn ic" data-m="skip" aria-label="Sonuca git" title="Sonuca git">${ic('ff')}</button></div>`;
  bindM(el);
}
// canlı maç klavye kısayolları
const KEYS_HELP = [['Boşluk', 'Oynat / duraklat'], ['1–4', 'Hız'], ['S', 'Oyuncu değişikliği'], ['T', 'Taktik'], ['H', 'İzleme modu (Tümü / Özet / Önemli)'], ['Esc', 'Açık pencereyi kapat']];
if (!window._mjKeys) { window._mjKeys = 1; document.addEventListener('keydown', e => {
  const x = UI.match; if (!x || x.phase !== 'live' || e.metaKey || e.ctrlKey || e.altKey) return; const tg = e.target; if (tg && /INPUT|TEXTAREA|SELECT/.test(tg.tagName)) return;
  const sh = document.getElementById('sheet'); const open = sh && !sh.hidden;
  if (e.key === 'Escape') { if (open) { const c = sh.querySelector('[data-x=close],[data-x=no],[data-ssx]'); if (c) c.click(); else UI.closeSheet(); e.preventDefault(); } return; }
  if (open) return;
  const k = e.key.toLowerCase();
  if (e.code === 'Space') { e.preventDefault(); MA.play(); }
  else if (/^[1-4]$/.test(k)) MA.speed({ v: +k - 1 });
  else if (k === 's') MA.subs(); else if (k === 't') MA.tac();
  else if (k === 'h') { const i = HLM.findIndex(h => h[0] === (x.hl || 'full')); MA.hl({ v: HLM[(i + 1) % HLM.length][0] }); }
}); }
function startMom(x, ev) {
  const m = x.m, side = momSide(m, ev); x.inMom = true; x.momSide = side; x.momT0 = m.t; x.momEnd = m.t + (ev ? 3 : 2.5); x.acc = 0; x.pendSkip = null; x.dbgMom = (x.dbgMom || 0) + 1;
  x.lead = leadFrames(x, side);
  const tm = m.teams[side]; momCard(`<b>${m.minute()}'</b><span>${esc(tm.short)} atakta</span>`);
  skipUI(false);
}
function loop() {
  const x = M(); if (!x || !x.playing || x.phase !== 'live') return;
  const now = performance.now(); let dt = Math.min(0.25, (now - (x.last || now)) / 1000); x.last = now;
  if (x.hold > 0) { x.hold -= dt; dt = 0; }
  if (x.pendSkip) { if (now < x.pendSkip && (x.hl || 'full') !== 'full') { paint(1); updHud(); crowdTick(now); x.raf = requestAnimationFrame(loop); return; } x.pendSkip = null; if ((x.hl || 'full') !== 'full' && !x.inMom) skipUI(true); }
  if (!(x.hold > 0) && x.repBuf) { const rb = x.repBuf; x.repBuf = null; return startReplay(rb); }
  // tehlikeli bölgede (kaleye yakın) yavaş ve normal hızda oyunu biraz daha ağırlaştır: pozisyonlar okunabilsin
  const bx = x.m.ball ? x.m.ball.x : 52; const near = bx < 30 || bx > 75; const mid = bx > 38 && bx < 67 && !x.m.ball.flight; const slow = x.speed <= 1 && near ? 0.62 : x.speed === 2 && near ? 0.8 : x.speed <= 2 && mid ? 1.35 : 1;
  const hlm = x.speed < 3 ? (x.hl || 'full') : 'full', key = hlm === 'key'; const skipping = hlm !== 'full' && !x.inMom;
  x.acc += dt * (skipping ? 110 : SPEEDS[x.speed][0] * slow);
  let steps = 0, lead = null;
  const ST = 0.1; while (x.acc >= ST && steps < 900 && x.phase === 'live' && !(x.hold > 0)) { snap(); x.m.step(ST); recFrame(x); x.acc -= ST; steps++;
    if (hlm !== 'full') {
      // an: önemli bir olay (tehlikeli şut, penaltı, kırmızı kart, gol) olunca gelişimi geriden gösterilir, sonucu canlı izlenir
      if (x.inMom) { const t = x.m.t;
        if (hotNow(x.m)) x.momEnd = Math.max(x.momEnd || 0, t + 2.2);
        else if (attLive(x.m, x.momSide) && t - x.momT0 < 32) x.momEnd = Math.max(x.momEnd || 0, t + 1.0);
        if (t > (x.momEnd || 0)) { x.inMom = false; x.hlEv = null; x.hlEndT = t; x.pendSkip = performance.now() + 700; x.acc = 0; break; } }
      else if (x.hlEv) { const ev = x.hlEv; x.hlEv = null; startMom(x, ev); lead = ev.type !== 'goal' ? x.lead : null; x.lead = null; break; } }
    if (x.m.state !== 'play') break; }
  if (lead && lead.length > 6) { x.cam = null; return startReplay(lead, { quiet: true, intro: true, rate: SPEEDS[x.speed][0] * 10 * 0.62 }); }
  if (hlm !== 'full' && !x.inMom) skipTxt(); else paint(clamp(x.acc / ST, 0, 1));
  updHud(); crowdTick(now);
  const st = x.m.state;
  if (st === 'ht' || st === 'etb' || st === 'ft') { x.playing = false; x.acc = 0; drawCtl(); return phaseBreak(st); }
  x.raf = requestAnimationFrame(() => { x.last = x.last || performance.now(); loop(); });
}
// ---------------- gol tekrarı ----------------
function capFrame(m) { const ps = []; for (const t of m.teams) for (const p of t.on) ps.push([p, p.x, p.y, p.kickT, p.diveT, p.fallT, p.stunUntil, p.out]); const b = m.ball; return { t: m.t, ps, b: [b.x, b.y, b.z || 0], own: b.owner, fl: b.flight, poss: m.poss }; }
function putFrame(m, f) { for (const [p, px, py, kt, dv, fa, su, out] of f.ps) { p.x = px; p.y = py; p.kickT = kt; p.diveT = dv; p.fallT = fa; p.stunUntil = su; p.out = out; } m.t = f.t; const b = m.ball; b.x = f.b[0]; b.y = f.b[1]; b.z = f.b[2]; b.owner = f.own; b.flight = f.fl; m.poss = f.poss; }
function recFrame(x) { const r = x.rec = x.rec || []; r.push(capFrame(x.m)); if (r.length > 140) r.shift(); if (x.wantRep) { x.wantRep = false; x.repBuf = r.slice(-62); } }
function startReplay(buf, opt) {
  opt = opt || {};
  const x = M(), m = x.m; const live = capFrame(m); x.phase = 'replay'; let i = 0, acc = 0, last = performance.now();
  const host = document.querySelector('.ptch'); let el = null; if (host) { el = document.createElement('div'); el.className = 'rep-w'; host.appendChild(el); } if (el && !opt.quiet) el.innerHTML = `<div class="rep-b"><span class="rep-dot"></span>Tekrar<button class="rep-skip" id="repSkip">Geç</button></div>`;
  const end = () => { if (x.phase !== 'replay') return; putFrame(m, live); x.prev = null; if (el) el.remove(); x.phase = 'live'; x.last = performance.now(); paint(1); if (x.playing) loop(); };
  const sk = document.getElementById('repSkip'); if (sk) sk.onclick = end;
  const step = () => { if (x.phase !== 'replay' || M() !== x) return; const now = performance.now(); acc += Math.min(0.1, (now - last) / 1000) * (opt.rate || 6.5); last = now;
    while (acc >= 1 && i < buf.length - 1) { acc -= 1; i++; }
    if (i >= buf.length - 1) { if (opt.quiet) end(); else setTimeout(end, 600); return; }
    putFrame(m, buf[i]); const pv = buf[i - 1] || buf[i]; const pr = x.prev = {}; for (const [p, px, py] of pv.ps) pr[p.id] = [px, py]; pr.ball = pv.b.slice(); putFrame(m, buf[i]);
    paint(clamp(acc, 0, 1)); requestAnimationFrame(step); };
  putFrame(m, buf[0]); x.prev = null; paint(1);
  if (opt.intro) setTimeout(() => { last = performance.now(); requestAnimationFrame(step); }, 550); else requestAnimationFrame(step);
}
function snap() { const x = M(); const pr = x.prev = x.prev || {}; for (const t of x.m.teams) for (const p of t.on) pr[p.id] = [p.x, p.y]; pr.ball = [x.m.ball.x, x.m.ball.y, x.m.ball.z || 0]; }
const FXT = { drib: ['Çalım!', '#7FE3AE'], beat: ['Geçti', '#7FE3AE'], tackle: ['Top kaptı', '#9ACFFF'], int: ['Araya girdi', '#9ACFFF'], foul: ['Faul', '#FFB866'], save: ['Kurtarış', '#9ACFFF'], block: ['Blok', '#9ACFFF'], miss: ['Auta', '#FF8A82'], duel: ['', ''] };
function onEvent(ev) {
  const x = M(); if (!x) return;
  if (x.hl && x.hl !== 'full' && !x.inMom && x.speed < 3) { const key = x.hl === 'key';
    const r = x.m && x.m.restart;
    const spDanger = !key && ev.type === 'restart' && r && (ev.kind === 'corner' || (ev.kind === 'fk' && r.at && r.at[0] > 74));
    const imp = (ev.type === 'shot' && (key ? ev.xg >= 0.09 : true)) || spDanger || ev.type === 'pen' || ev.type === 'sendoff' || ev.type === 'goal';
    if (imp && !x.hlEv) x.hlEv = ev; }
  if (ev.type === 'fx') { if ((x.speed < 3 || ((ev.k === "save" || ev.k === "drib") && x.speed < 20)) && FXT[ev.k] && FXT[ev.k][0]) { (x.fxs = x.fxs || []).push({ k: ev.k, pid: ev.pid, t0: performance.now() }); if (x.fxs.length > 6) x.fxs.shift(); } return; }
  if (ev.type !== 'say' && x.att && x.m) { const m = x.m, hg = m.teams[0].st.goals, ag = m.teams[1].st.goals, mn = m.minute(), mood = x.att.mood;
    if (ev.type === 'goal') m.say(Game.crowdLine(ev.side === 0 ? 'homeGoal' : (hg < ag && mood < 0.2 ? 'awayGoalBoo' : 'awayGoal'), x), 'crowd');
    else if (mn >= 70 && !x.cBoo && hg < ag && mood < 0.15) { x.cBoo = 1; m.say(Game.crowdLine('boo70', x), 'crowd'); crowdMood('boo'); if (!x.fast && x.speed < 3) Crowd.Snd.boo(); }
    else if (mn >= 60 && !x.cPr && hg <= ag && mood > -0.5) { x.cPr = 1; m.say(Game.crowdLine('pressure', x), 'crowd'); } }
  crowdEv(ev);
  if (ev.type === 'goal') { const mine = ev.side === x.side; flash(mine ? 'GOL!' : 'Gol', `${esc(ev.sn || ev.name)}${ev.astName ? ` <span class="mu" style="font-size:15px">· asist ${esc(Game.shortN(ev.astName))}</span>` : ''}`, mine); if (x.speed < 3) { x.hold = 1.8; const shown = x.hl && x.hl !== 'full' && x.inMom; if (!x.fast && !shown && x.rec && x.rec.length > 20) x.wantRep = true; } }
  if (ev.type === 'injury' && ev.side === x.side && x.phase === 'live' && !x.fast) { x.playing = false; drawCtl(); UI.toast(`${esc(ev.name)} sakatlandı! Değişiklik yapmalısın.`, 4500); setTimeout(() => subsSheet(ev.pid), 300); }
  if ((ev.type === 'sendoff' || (ev.type === 'card' && (ev.card === 'red' || ev.card === 'red2'))) && x.speed < 3) { flash('Kırmızı kart', esc(ev.name || ''), false, true); x.hold = 1.4; }
  if (ev.type === 'pen' && x.speed < 3) { flash('Penaltı!', '', ev.side === x.side); x.hold = 1.2; }
}
function flash(t, s, good, red) { const el = document.getElementById('mflash'); if (!el) return; el.innerHTML = `<div class="flash" style="${good ? '' : red ? 'border-color:var(--loss);color:var(--pr,#FF8A82)' : 'border-color:var(--tx2);color:var(--tx)'}">${t}${s ? `<div style="font:600 16px var(--fb);letter-spacing:0;margin-top:4px;color:var(--tx)">${s}</div>` : ''}</div>`; clearTimeout(flash.t); flash.t = setTimeout(() => el.innerHTML = '', 1900); }
// saha altı: kendi kadromuz canlı puan, kondisyon ve olaylarla; dokununca değişiklik
function drawXi(force) {
  const x = M(); if (!x || !x.m) return; const el = document.getElementById('mxi'); if (!el) return;
  const now = performance.now(); if (!force && now - (x.xiT || 0) < 1200) return; x.xiT = now;
  const m = x.m, t = m.teams[x.side], o = m.teams[1 - x.side];
  const on = t.on.filter(p => !p.out); const bench = (t.bench || []).filter(p => !p.subbed && !p.out);
  const card = p => { const r = liveRating(p, t, o); const c = Math.round(p.cond); const code = E.SLOT_POS[p.slot] || p.pos; const P0 = Game.P(p.id);
    return `<button class="mxp${c < 60 ? ' tired' : ''}${p.inj ? ' hurt' : ''}" data-xo="${p.id}" title="Talimat ver ya da değiştir"><span class="mxf">${P0 ? UI.faceO(P0, 36, code, true) : ''}</span><span class="mxn"><span class="mxt"><span class="posb">${UI.POS_TR[code] || p.slot}</span><b class="ell">${esc(p.sn)}</b></span><span class="mxc"><i style="width:${c}%"></i></span></span><span class="mxe">${p.yc ? '<i class="yc" title="Sarı kart"></i>' : ''}${p.s.goals ? `<i class="gl" title="${p.s.goals} gol">${p.s.goals > 1 ? p.s.goals : ''}</i>` : ''}${p.inj ? '<i class="inj" title="Sakat">+</i>' : ''}</span><span class="rate ${rateCls(r)}">${r.toFixed(1)}</span></button>`; };
  const bcard = p => { const P0 = Game.P(p.id); const c = Math.round(p.cond); return `<button class="mxbp" data-bi="${p.id}" title="${esc(p.sn)} oyuna girsin">${P0 ? UI.faceO(P0, 28, p.pos, true) : ''}<span><span class="mu xs">${UI.POS_TR[p.pos] || ''}</span><b>${esc(p.sn)}</b></span>${c < 90 ? `<span class="cond ${c < 65 ? 'b' : 'w'}">%${c}</span>` : ''}</button>`; };
  el.innerHTML = `<div class="mxh"><b>Kadron</b><span class="mu xs">Oyuncuya dokun: talimat ya da değişiklik</span><span class="grow"></span><span class="mu xs">${t.subsLeft} değişiklik hakkı</span></div>
    <div class="mxg">${on.map(card).join('')}</div>${bench.length ? `<div class="mxb"><span class="lab">Yedekler</span>${bench.map(bcard).join('')}</div>` : ''}`;
  el.querySelectorAll('[data-xo]').forEach(b => b.onclick = () => insSheet(+b.dataset.xo));
  el.querySelectorAll('[data-bi]').forEach(b => b.onclick = () => { if (t.subsLeft <= 0) { UI.toast('Değişiklik hakkın kalmadı.'); return; } subsSheet(null, +b.dataset.bi); });
  bindM(el);
  { const ce = document.getElementById('mctl'); if (ce) { const al = ce.querySelector('.alrt'); const nh = hudAlert(); if ((al ? al.outerHTML : '') !== nh) drawCtl(); } }
}
function updHud() {
  const x = M(), m = x.m; const sc = document.getElementById('msc'); if (!sc) return;
  drawXi();
  sc.innerHTML = `${m.teams[0].st.goals}<i></i>${m.teams[1].st.goals}`;
  document.getElementById('mclk').textContent = m.minute() + "'";
  const tk = document.getElementById('mtick'), cm = m.commentary;
  if (tk && cm.length && cm.length !== x.tickN) { const now = performance.now(); const e = cm[cm.length - 1]; const imp = /goal|big|card|crowd|whistle/.test(e.kind || '');
    if (imp || !x.tickImp || now - (x.tickT || 0) > 2600) { x.tickN = cm.length; x.tickT = now; x.tickImp = imp;
      tk.className = 'tick on k-' + (e.kind || 'n') + (e.side === 0 ? ' s0' : e.side === 1 ? ' s1' : ''); tk.style.setProperty('--tc', e.side === 1 ? m.teams[1].color : e.side === 0 ? m.teams[0].color : 'rgba(255,255,255,.35)');
      tk.innerHTML = `<span class="tm">${esc(e.min)}'</span><span class="tt">${esc(e.txt)}</span>`; } }
  const sp = document.getElementById('mset'); if (sp) { const r = m.restart; const lbl = r && m.wait > 0 ? ({ throw:'Taç atışı', gk:'Kale vuruşu', corner:'Korner', fk:'Serbest vuruş', pen:'Penaltı' })[r.type] : '';
    const key = lbl ? lbl + r.side : ''; if (key !== x.setKey) { x.setKey = key; sp.className = 'setp' + (lbl ? ' on' : ''); if (lbl) { sp.style.setProperty('--tc', m.teams[r.side].color); sp.innerHTML = `<b>${esc(lbl)}</b><span>${esc(m.teams[r.side].short)}</span>`; } } }
  const ag = document.getElementById('magg'); if (ag) ag.textContent = m.aggTxt();
  drawPane(false);
}

const KEYK = /goal|card|sub|whistle|big|inj/;
const FI = {
  goal: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9" fill="#fff"/><path d="M12 7.2l3.2 2.3-1.2 3.8h-4l-1.2-3.8z" fill="#0d1319"/><path d="M12 3v4.2M15.2 9.5l4.3-1.6M14 13.3l2.6 3.6M10 13.3l-2.6 3.6M8.8 9.5 4.5 7.9" stroke="#0d1319" stroke-width="1.3"/></svg>',
  yellow: '<svg viewBox="0 0 24 24"><rect x="7" y="3.5" width="11" height="16" rx="2" transform="rotate(8 12 12)" fill="#F5C518"/></svg>',
  red: '<svg viewBox="0 0 24 24"><rect x="7" y="3.5" width="11" height="16" rx="2" transform="rotate(8 12 12)" fill="#E5484D"/></svg>',
  red2: '<svg viewBox="0 0 24 24"><rect x="4.5" y="4" width="10" height="14.5" rx="2" transform="rotate(-6 10 11)" fill="#F5C518"/><rect x="9.5" y="5" width="10" height="14.5" rx="2" transform="rotate(9 14 12)" fill="#E5484D"/></svg>',
  sub: '<svg viewBox="0 0 24 24" fill="none" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M8 19V6m0 0L4.5 9.5M8 6l3.5 3.5" stroke="#3DD68C"/><path d="M16 5v13m0 0 3.5-3.5M16 18l-3.5-3.5" stroke="#FF6B6B"/></svg>',
  whistle: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 10h9l3-3h3v4a6 6 0 1 1-12 3"/><circle cx="12" cy="14" r="1.6" fill="currentColor"/></svg>',
  big: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="4"/><circle cx="12" cy="12" r=".8" fill="currentColor"/></svg>',
  inj: '<svg viewBox="0 0 24 24"><rect x="3" y="3" width="18" height="18" rx="5" fill="#E5484D"/><path d="M12 7.5v9M7.5 12h9" stroke="#fff" stroke-width="2.6" stroke-linecap="round"/></svg>',
  crowd: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 10v4h3l7 4V6L7 10zM17.5 9a4 4 0 0 1 0 6M19.8 6.5a7.5 7.5 0 0 1 0 11"/></svg>',
  sp: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6 21V3l10 4-10 4"/></svg>'
};
const HOW = { kafa: 'Kafa vuruşu', uzaktan: 'Ceza sahası dışından', penaltı: 'Penaltı', frikik: 'Serbest vuruş', şut: '' };
function visC(c) { return UI.lumOf && UI.lumOf(c) < 50 ? '#8A96A3' : c; }
function feedRow(e, m, x, fresh) {
  const k = e.kind || 'n', s = e.side, t = s === 0 || s === 1 ? m.teams[s] : null;
  const tc = t ? visC(t.color) : 'rgba(255,255,255,.28)', mine = s === x.side;
  const nw = fresh ? ' nw' : '', st = `style="--tc:${tc}"`, mn = `<span class="fe-m">${esc(e.min)}'</span>`;
  const sc = e.sc ? `${e.sc[0]}–${e.sc[1]}` : '';
  if (k === 'goal' && e.g) {
    const id = s === 0 ? x.fx.h : x.fx.a; const how = [HOW[e.g.how] || '', e.g.ast ? 'Asist: ' + esc(e.g.ast) : ''].filter(Boolean).join(' · ');
    return `<div class="fe k-goal${mine ? ' mine' : ''}${nw}" ${st}>${mn}<div class="fe-b"><div class="g-top"><span class="g-tag">${FI.goal}GOL</span><span class="g-sc">${esc(m.teams[0].short)} <b>${sc}</b> ${esc(m.teams[1].short)}</span></div>
      <div class="g-who">${crest(id, 22)}<span class="ell">${esc(e.g.who)}</span></div>${how ? `<div class="g-how">${how}</div>` : ''}</div></div>`;
  }
  if (k === 'whistle') {
    const head = esc(String(e.txt).split(/[.!]/)[0]);
    return `<div class="fe k-wh${nw}"><span class="wh-l"></span><span class="wh-t">${FI.whistle}<span>${head}</span>${e.min > 0 ? `<b>${sc}</b>` : ''}</span><span class="wh-l"></span></div>`;
  }
  if (k === 'sub' && e.sub) return `<div class="fe k-sub${nw}" ${st}>${mn}<i class="fe-dot"></i><div class="fe-b"><span class="fe-ic">${FI.sub}</span><div><div class="sb-in">${esc(e.sub[1])}</div><div class="sb-out">${esc(e.sub[0])}</div></div><span class="fe-tm">${esc(t.short)}</span></div></div>`;
  if (k === 'card') { const cd = e.card || (/kırmızı/i.test(e.txt) ? 'red' : 'yellow');
    return `<div class="fe k-card c-${cd}${nw}" ${st}>${mn}<i class="fe-dot"></i><div class="fe-b"><span class="fe-ic">${FI[cd]}</span><span class="fe-t">${esc(e.txt)}</span></div></div>`; }
  if (k === 'crowd') return `<div class="fe k-crowd${nw}">${mn}<i class="fe-dot"></i><div class="fe-b"><span class="fe-ic">${FI.crowd}</span><span class="fe-t">${esc(e.txt)}</span></div></div>`;
  if (k === 'big') return `<div class="fe k-big${nw}" ${st}>${mn}<i class="fe-dot"></i><div class="fe-b"><span class="fe-ic">${FI.big}</span><span class="fe-t">${esc(e.txt)}</span></div></div>`;
  if (k === 'inj') return `<div class="fe k-inj${nw}" ${st}>${mn}<i class="fe-dot"></i><div class="fe-b"><span class="fe-ic">${FI.inj}</span><span class="fe-t">${esc(e.txt)}</span></div></div>`;
  return `<div class="fe k-${k}${nw}" ${st}>${mn}<i class="fe-dot"></i><div class="fe-b">${k === 'sp' ? `<span class="fe-ic sm">${FI.sp}</span>` : ''}<span class="fe-t">${esc(e.txt)}</span></div></div>`;
}
const MW = { goal: 3, big: 2, att: 1, sp: 0.6 };
const mnum = v => parseInt(v, 10) || 0;
function momentum(force) {
  const x = M(), m = x.m, sv = document.getElementById('mmom'); if (!sv) return;
  const now = performance.now(); if (!force && now - (x.momT || 0) < 1200) return; x.momT = now;
  const end = Math.max(90, mnum(m.minute()) > 90 ? 120 : 90), nb = end / 5, b = [new Array(nb).fill(0), new Array(nb).fill(0)];
  for (const e of m.commentary) { const w = MW[e.kind]; if (!w || (e.side !== 0 && e.side !== 1)) continue; b[e.side][Math.min(nb - 1, Math.floor(Math.max(0, mnum(e.min) - 1) / 5))] += w; }
  const mx = Math.max(4, ...b[0], ...b[1]), W = 360, bw = W / nb, mid = 37, h = 31;
  const c0 = visC(m.teams[0].color), c1 = visC(m.teams[1].color); let o = '';
  for (let i = 0; i < nb; i++) { const a = b[0][i] / mx * h, d = b[1][i] / mx * h; const xx = (i * bw + 1.5).toFixed(1), ww = (bw - 3).toFixed(1);
    if (a) o += `<rect x="${xx}" y="${(mid - a - 1).toFixed(1)}" width="${ww}" height="${a.toFixed(1)}" rx="2" fill="${c0}"/>`;
    if (d) o += `<rect x="${xx}" y="${mid + 1}" width="${ww}" height="${d.toFixed(1)}" rx="2" fill="${c1}"/>`; }
  const cur = Math.min(end, mnum(m.minute())) / end * W;
  o = `<rect x="${cur.toFixed(1)}" y="0" width="${(W - cur).toFixed(1)}" height="74" fill="rgba(0,0,0,.28)"/>` + o;
  o += `<line x1="0" x2="${W}" y1="${mid}" y2="${mid}" stroke="rgba(255,255,255,.22)"/><line x1="${W / 2}" x2="${W / 2}" y1="4" y2="70" stroke="rgba(255,255,255,.16)" stroke-dasharray="2 3"/>`;
  for (const e of m.commentary) if (e.kind === 'goal' && (e.side === 0 || e.side === 1)) { const gx = Math.min(end, mnum(e.min)) / end * W; o += `<circle cx="${gx.toFixed(1)}" cy="${mid}" r="4.6" fill="#fff" stroke="${e.side ? c1 : c0}" stroke-width="2"/>`; }
  o += `<line x1="${cur.toFixed(1)}" x2="${cur.toFixed(1)}" y1="2" y2="72" stroke="var(--gold)" stroke-width="1.5"/>`;
  sv.innerHTML = o;
  const k = document.getElementById('mmomk'); if (k) { const ci = Math.min(nb - 1, Math.floor(Math.max(0, mnum(m.minute()) - 1) / 5)); const r = b.map(a => a.slice(Math.max(0, ci - 2), ci + 1).reduce((p, q) => p + q, 0)); k.textContent = r[0] > r[1] * 1.6 && r[0] > 2 ? m.teams[0].short + ' baskı kuruyor' : r[1] > r[0] * 1.6 && r[1] > 2 ? m.teams[1].short + ' baskı kuruyor' : 'Dengeli'; }
}
function drawPane(force) {
  const x = M(), m = x.m; const el = document.getElementById('mpane'); if (!el || x.tab === 'xi') return;
  if (x.tab === 'comm') {
    const c = m.commentary; if (!force && c.length === x.shown) { momentum(false); return; }
    if (force || !el.querySelector('.feed')) {
      el.innerHTML = `<div class="mc-mom"><div class="mc-hd"><span>Maç akışı</span><span class="mu xs" id="mmomk"></span></div><svg id="mmom" viewBox="0 0 360 74" preserveAspectRatio="none" aria-hidden="true"></svg></div>
        <div class="seg mc-flt">${[['all', 'Tümü'], ['key', 'Önemli anlar']].map(([k, n]) => `<button class="${(x.feedF || 'all') === k ? 'on' : ''}" data-ff="${k}">${n}</button>`).join('')}</div>
        <div class="feed" role="log" aria-live="off"></div>`;
      el.querySelectorAll('[data-ff]').forEach(b => b.onclick = () => { x.feedF = b.dataset.ff; x.shown = 0; drawPane(true); });
      x.shown = 0; x.momT = 0;
    }
    const box = el.querySelector('.feed'); const fresh = !force && x.shown > 0;
    const keyOnly = x.feedF === 'key';
    const add = c.slice(x.shown).filter(e => !keyOnly || KEYK.test(e.kind || '')).reverse().map(e => feedRow(e, m, x, fresh)).join('');
    box.insertAdjacentHTML('afterbegin', add); x.shown = c.length;
    if (!box.children.length) box.innerHTML = `<div class="fe-empty mu sm">${keyOnly ? 'Henüz önemli bir an yok.' : 'Maç birazdan başlıyor.'}</div>`;
    else { const em = box.querySelector('.fe-empty'); if (em && box.children.length > 1) em.remove(); }
    while (box.children.length > 160) box.lastChild.remove();
    momentum(true);
  } else {
    const now = performance.now(); if (!force && now - (x.paneT || 0) < 900) return; x.paneT = now;
    if (x.tab === 'stats') el.innerHTML = statsHtml(m);
    else el.innerHTML = plHtml(m, x.side);
  }
}
// maç sonu: "neden kazandık/kaybettik" — maç istatistiklerinden sade açıklama
function whyCard(m, sd, win, loss) {
  const a = m.teams[sd].st, b = m.teams[1 - sd].st; const tp = (a.poss + b.poss) || 1; const pa = Math.round(a.poss / tp * 100);
  const xa = +a.xg.toFixed(1), xb = +b.xg.toFixed(1); const R = [];
  const add = (w, t) => R.push([w, t]);
  if (xa - xb >= 0.6) add(win ? 3 : 4, win ? `Daha çok ve daha net pozisyon ürettik (gol beklentisi ${xa}–${xb}).` : `Pozisyon üretiminde öndeydik (gol beklentisi ${xa}–${xb}) ama skora yansıtamadık.`);
  else if (xb - xa >= 0.6) add(loss ? 4 : 3, loss ? `Rakip daha çok ve daha net pozisyon buldu (gol beklentisi ${xa}–${xb}).` : `Pozisyonlarda gerideydik (gol beklentisi ${xa}–${xb}); sonuç bizim için iyi.`);
  else add(1, `Pozisyon üretimi dengeliydi (gol beklentisi ${xa}–${xb}); maçı küçük farklar belirledi.`);
  const fa = a.goals - a.xg, fb = b.goals - b.xg;
  if (fa >= 0.9) add(3, `Bitiricilikte çok iyiydik: gol beklentisi ${xa} iken ${a.goals} gol attık.`);
  if (fa <= -0.9) add(3, `Fırsatları harcadık: ${a.shots} şut, ${a.sot} isabetli, ${a.goals} gol. Bitiricilik antrenmanı işe yarayabilir.`);
  if (b.saves >= 4) add(2, `Rakip kaleci ${b.saves} kurtarış yaptı.`);
  if (a.saves >= 4) add(2, `Kalecimiz ${a.saves} kurtarışla ${loss ? 'farkın açılmasını önledi' : 'maçta kalmamızı sağladı'}.`);
  if (fb >= 0.9 && loss) add(2, `Rakip beklenenden verimliydi: gol beklentisi ${xb} iken ${b.goals} gol attı.`);
  if (a.red) add(5, `Kırmızı kart gördük; eksik kalmak oyunu belirledi.`);
  if (b.red) add(4, `Rakip kırmızı kartla eksik kaldı.`);
  if (pa >= 60) add(1, `Topa %${pa} sahip olduk${xa <= xb ? ' ama bu baskıyı pozisyona çeviremedik; daha direkt oyun ya da “içeri işle” denenebilir' : ''}.`);
  if (pa <= 40) add(1, `Top %${100 - pa} oranla rakipteydi${loss ? '; orta saha mücadelesini kaybettik, daha kompakt blok ya da daha az pres düşünülebilir' : '; kompakt kaldık ve geçişlerde etkili olduk'}.`);
  if (a.bigCh >= 3 && a.goals <= 1) add(2, `${a.bigCh} büyük fırsattan yalnızca ${a.goals} gol çıktı.`);
  const top = R.sort((x, y) => y[0] - x[0]).slice(0, 3);
  const h = win ? 'Neden kazandık?' : loss ? 'Neden kaybettik?' : 'Neden berabere kaldık?';
  return `<section class="pnl why"><header class="pnl-h"><h3>${h}</h3><span class="mu xs">Maç istatistiklerinden</span></header><ul>${top.map(r => `<li>${esc(r[1])}</li>`).join('')}</ul></section>`;
}
function statsHtml(m) {
  const a = m.teams[0].st, b = m.teams[1].st; const tp = a.poss + b.poss || 1;
  const rows = [['Topa sahip olma', Math.round(a.poss / tp * 100), Math.round(b.poss / tp * 100), '%'], ['Şut', a.shots, b.shots], ['İsabetli şut', a.sot, b.sot], ['Gol beklentisi (xG)', +a.xg.toFixed(2), +b.xg.toFixed(2)], ['Büyük fırsat', a.bigCh, b.bigCh],
    ['Pas', a.pass, b.pass], ['Pas isabeti', Math.round(a.passC / Math.max(1, a.pass) * 100), Math.round(b.passC / Math.max(1, b.pass) * 100), '%'], ['Orta', a.cross, b.cross], ['Korner', a.corners, b.corners], ['Top kapma', a.tackles, b.tackles], ['Top kazanma', a.inter + a.tackles, b.inter + b.tackles], ['Çalım', a.drib, b.drib], ['Kurtarış', a.saves, b.saves], ['Faul', a.fouls, b.fouls], ['Ofsayt', a.offside, b.offside], ['Sarı kart', a.yellow, b.yellow], ['Kırmızı kart', a.red, b.red]];
  const vis = c => { const h = String(c || '').replace('#', ''); if (h.length < 6) return c; const n = parseInt(h.slice(0, 6), 16); const l = (0.2126 * (n >> 16) + 0.7152 * (n >> 8 & 255) + 0.0722 * (n & 255)) / 255; return l < 0.2 ? '#C9D3DC' : c; };
  const hc = vis(m.teams[0].color), ac = vis(m.teams[1].color);
  return `<div class="card">${rows.map(([n, va, vb, u]) => { const t = (va + vb) || 1; return `<div class="stat"><span class="v">${va}${u || ''}</span><span class="mid">${n}<span class="dual"><i style="flex:${va / t || 0.001};background:${hc}"></i><i style="flex:${vb / t || 0.001};background:${ac}"></i></span></span><span class="v">${vb}${u || ''}</span></div>`; }).join('')}</div>`;
}
function liveRating(p, t, o) { const s = p.s; let r = 6.1 + s.goals * 1.0 + s.ast * 0.65 + Math.min(s.kp, 6) * 0.13 + Math.min(s.sot, 5) * 0.1 + Math.sqrt(s.drib) * 0.12 + Math.sqrt(s.tck) * 0.17 + Math.sqrt(s.int) * 0.14 + Math.sqrt(s.clr) * 0.08 + (s.pass ? (s.passC / s.pass - 0.8) * 1.5 : 0) - s.err * 0.12 - (p.yc ? 0.25 : 0); if (p.slot === 'GK' || /CB|LB|RB|WB/.test(p.slot || '')) r += (o.st.goals === 0 ? 0.3 : -o.st.goals * 0.22) + s.saves * 0.22; return clamp(Math.round(r * 10) / 10, 3.5, 10); }
function rateCls(r) { return r >= 7.3 ? 'r-hi' : r >= 6.2 ? 'r-md' : 'r-lo'; }
function plHtml(m, side) {
  const t = m.teams[side], o = m.teams[1 - side];
  return `<div class="card flat list">${t.on.map(p => { const r = p.rating || liveRating(p, t, o); return `<div class="li"><span class="posb pos-${UI.posGrp(E.SLOT_POS[p.slot] || p.pos)}">${UI.POS_TR[E.SLOT_POS[p.slot]] || p.slot}</span><span class="grow"><span class="ell" style="display:block;font-weight:600">${esc(p.sn)}${p.yc ? ' 🟨' : ''}${p.red ? ' 🟥' : ''}${p.inj ? ' ✚' : ''}${p.s.goals ? ' ⚽'.repeat(p.s.goals) : ''}</span><span class="mu xs">${E.roleOf(p.slot, p.role).n} · Pas ${p.s.passC}/${p.s.pass} · Şut ${p.s.shots}</span></span><span style="width:60px">${bar(p.cond, UI.condCol(p.cond))}</span><span class="rate ${rateCls(r)}">${r.toFixed(1)}</span></div>`; }).join('')}</div>`;
}
// ---------------- saha çizimi ----------------
// oyuncu görünümü: uyruğa göre ten/saç, kulübe göre forma
const SKIN2 = ['#F3D2B8', '#E8BE9C', '#D6A27B', '#B97F57', '#8E5B3A', '#6B4228', '#4C2E1C'];
const HAIR2 = ['#17110D', '#2E1E14', '#4B3020', '#6E4A2B', '#A0743F', '#D2B272', '#8A3B1E', '#9A9A9A', '#DADADA'];
const RX_AFR = /Nigeria|Ghana|Senegal|Ivoire|Cameroon|Mali|Congo|Guinea|Gambia|Angola|Cape Verde|Burkina|Togo|Benin|Sierra|Liberia|Kenya|Zambia|Zimbabwe|Gabon|Niger|Chad|Sudan|Uganda|Tanzania|Mozambique|Equatorial|Comoros|Mauritania|Burundi|Rwanda|Haiti|Jamaica|Trinidad|Curacao|Suriname/;
const RX_MIX = /Brazil|France|England|Netherlands|Belgium|Portugal|Colombia|Ecuador|Venezuela|Panama|Costa Rica|United States|Canada|Wales|Sweden|Germany|Switzerland|Honduras|Dominican|Cuba/;
const RX_EAS = /Japan|Korea|China|Vietnam|Thailand|Indonesia|Malaysia|Philippines|Singapore|Uzbekistan/;
const RX_NOR = /Norway|Denmark|Iceland|Finland|Scotland|Ireland|Estonia|Latvia|Lithuania|Faroe|Netherlands|Poland|Czech|Slovakia|Russia|Ukraine/;
const RX_MED = /Türkiye|Turkey|Morocco|Algeria|Tunisia|Egypt|Saudi|Iraq|Iran|Qatar|Albania|Kosovo|Greece|Italy|Spain|Argentina|Uruguay|Mexico|Paraguay|Chile|Peru|Georgia|Armenia|Azerbaijan|Bosnia|Serbia|Croatia|Montenegro|Macedonia/;
const LOOK = new Map();
function lookOf(p) {
  let L = LOOK.get(p.id); if (L) return L;
  let s = ((p.id || 1) * 2654435761) >>> 0; const r = n => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s % n; };
  const full = Game.P && Game.P(p.id); const nat = String((full && full.nat) || '');
  let sk, hr;
  if (RX_AFR.test(nat)) { sk = 4 + r(3); hr = r(2); }
  else if (RX_EAS.test(nat)) { sk = r(2); hr = 0; }
  else if (RX_MIX.test(nat)) { const k = r(10); sk = k < 3 ? 4 + r(3) : k < 5 ? 2 + r(2) : r(3); hr = sk >= 4 ? r(2) : r(6); }
  else if (RX_NOR.test(nat)) { sk = r(2); hr = [1, 2, 3, 4, 5, 5, 6][r(7)]; }
  else if (RX_MED.test(nat)) { sk = 1 + r(3); hr = r(3); }
  else { sk = r(3); hr = r(6); }
  const st = sk >= 4 ? ['buzz', 'afro', 'buzz', 'locks', 'short', 'bald'][r(6)] : ['short', 'short', 'side', 'long', 'buzz', 'bun', 'bald'][r(7)];
  L = { skin: SKIN2[sk], hair: HAIR2[hr], style: st, boot: ['#111', '#F4F4F4', '#E8452C', '#F5C400', '#2D8CFF', '#16C47F', '#FF4FA0'][r(7)], tall: 0.94 + r(13) / 100 };
  LOOK.set(p.id, L); return L;
}
const hexRgb = h => { const n = parseInt(h.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; };
const shade = (h, f) => { const [r, g, b] = hexRgb(h); const t = f < 0 ? 0 : 255, q = Math.abs(f); return `rgb(${Math.round(r + (t - r) * q)},${Math.round(g + (t - g) * q)},${Math.round(b + (t - b) * q)})`; };
const cdist = (a, b) => { const A = hexRgb(a), B = hexRgb(b); return Math.hypot(A[0] - B[0], A[1] - B[1], A[2] - B[2]); };
function kitOf(t) {
  if (t._kit) return t._kit; const c = Game.C && Game.C(t.club); let main = t.color;
  let sec = c && c.color2 && c.color2 !== main ? c.color2 : (c && c.color !== main ? c.color : null);
  if (!sec || cdist(sec, main) < 90) sec = cdist(main, '#FFFFFF') > 200 ? '#FFFFFF' : '#14181F';
  { const GR = '#2B7B4A'; const xm = M(), ot = xm && xm.m && xm.m.teams[1 - t.side]; const oc = ot && ot !== t ? (ot._kit ? ot._kit.main : ot.color) : null;
    const bad = c0 => cdist(c0, GR) < 115 || (oc && cdist(c0, oc) < 120);
    if (bad(main)) { const alts = [sec, '#F5F5F5', '#16181C', '#F2C230', '#1D4ED8'].filter(c0 => c0 && !bad(c0)); if (alts.length) { const nm2 = alts[0]; sec = nm2 === sec ? main : (cdist(main, nm2) > 90 ? main : (cdist(nm2, '#FFFFFF') > 200 ? '#FFFFFF' : '#14181F')); main = nm2; t._alt = true; t.color = main; } } }
  const gk = t.side ? (cdist(main, '#F2E14C') > 150 ? '#F2E14C' : '#43D17A') : (cdist(main, '#1C2530') > 150 ? '#1C2530' : '#7C3AED');
  const nm = (c && c.name) || '';
  const stripes = /Juventus|Newcastle|Barcelona|Inter$|Internazionale|Milan$|AC Milan|Atlético|Atletico Madrid|Athletic|Brentford|Sunderland|Stoke|Sheffield United|Southampton|PSV|Feyenoord|Club Brugge|Porto|Boca|River|Bologna|Genoa|Udinese|Atalanta|Crotone|Almería|Granada|Rayo|Girona|Trabzonspor|Beşiktaş|Göztepe|Kasımpaşa/.test(nm) && !t._alt;
  return t._kit = { ring: isGKring(main, sec), stripes, main, sec, shorts: lum(main) > 200 ? sec : (lum(sec) > 200 && lum(main) < 90 ? main : sec), socks: main, gk, gkSec: lum(gk) > 140 ? '#14181F' : '#F2F2F2' };
}
const isGKring = (main, sec) => (cdist(main, '#2B7B4A') < 160 && cdist(sec, '#2B7B4A') > 160 ? sec : main);
function lum(h) { const [r, g, b] = hexRgb(h); return r * 0.299 + g * 0.587 + b * 0.114; }
function drawFooty(g, px, py, dir, ph, run, h, L, kit, isGK, num, hl, pose) {
  pose = pose || {};
  // ayakta duran oyuncu, hafif üstten; (px,py) ayak noktası, dir: 1 sağa, -1 sola bakar
  h *= L.tall; const u = h / 100; const shirt = isGK ? kit.gk : kit.main, trim = isGK ? kit.gkSec : kit.sec, shorts = isGK ? shade(kit.gk, -0.25) : kit.shorts, socks = isGK ? kit.gk : kit.socks;
  let sw = Math.sin(ph) * run, lift = Math.abs(Math.cos(ph)) * run;
  if (pose.kick) { sw = pose.kick > 0.55 ? -0.55 : 1.35; lift = 0; }
  // gölge ve takım halkası: çim üstünde kimin kim olduğu bir bakışta seçilsin
  g.beginPath(); g.ellipse(px + 5 * u, py, 26 * u, 8 * u, 0, 0, 7); g.fillStyle = 'rgba(0,0,0,.30)'; g.fill();
  if (kit.ring && !hl) { g.beginPath(); g.ellipse(px, py, 22 * u, 7.5 * u, 0, 0, 7); g.strokeStyle = kit.ring; g.globalAlpha = 0.85; g.lineWidth = Math.max(1.2, 2.6 * u); g.stroke(); g.globalAlpha = 1; }
  if (hl) { g.beginPath(); g.ellipse(px, py, 30 * u, 10 * u, 0, 0, 7); g.strokeStyle = hl; g.lineWidth = Math.max(1.5, 3 * u); g.stroke(); }
  g.save(); g.translate(px, py); if (pose.rot) g.rotate(pose.rot); g.translate(0, -lift * 4 * u); g.scale(dir * u, u); g.lineCap = 'round'; g.lineJoin = 'round';
  const leg = (sd, back) => { // sd: bacak salınımı
    const hipX = back ? -3 : 3, kneeX = hipX + sd * 9, kneeY = -24, footX = hipX + sd * 16 - Math.max(0, -sd) * 4, footY = -2 - Math.max(0, sd) * 4 * run;
    g.strokeStyle = back ? shade(L.skin, -0.18) : L.skin; g.lineWidth = 8.5; g.beginPath(); g.moveTo(hipX, -40); g.lineTo(kneeX, kneeY); g.stroke();
    g.strokeStyle = back ? shade(socks, -0.22) : socks; g.lineWidth = 8; g.beginPath(); g.moveTo(kneeX, kneeY + 2); g.lineTo(footX, footY - 3); g.stroke();
    g.strokeStyle = back ? shade(trim, -0.2) : trim; g.lineWidth = 8.2; g.beginPath(); g.moveTo(kneeX + (footX - kneeX) * 0.12, kneeY + 4); g.lineTo(kneeX + (footX - kneeX) * 0.2, kneeY + 7); g.stroke();
    g.fillStyle = back ? shade(L.boot, -0.25) : L.boot; g.beginPath(); g.ellipse(footX + 4, footY - 2, 7.5, 3.6, 0, 0, 7); g.fill(); };
  const arm = (sd, back) => { const up = pose.dive; const sx = back ? -6 : 6, ex = up ? sx + 6 : sx - sd * 12, ey = up ? -98 : -50, hx = up ? sx + 9 : ex - sd * 4 + 3, hy = up ? -112 : ey + 13;
    g.strokeStyle = back ? shade(shirt, -0.25) : shirt; g.lineWidth = 8; g.beginPath(); g.moveTo(sx, -76); g.lineTo(sx + (ex - sx) * 0.45, -76 + (ey + 76) * 0.45); g.stroke();
    g.strokeStyle = back ? shade(L.skin, -0.2) : L.skin; g.lineWidth = 6.2; g.beginPath(); g.moveTo(sx + (ex - sx) * 0.45, -76 + (ey + 76) * 0.45); g.lineTo(ex, ey); g.lineTo(hx, hy); g.stroke();
    if (isGK) { g.fillStyle = trim; g.beginPath(); g.arc(hx, hy, 4.6, 0, 7); g.fill(); } };
  // arka kol ve bacak
  arm(-sw, true); leg(-sw, true);
  // şort
  g.fillStyle = shorts; g.beginPath(); g.moveTo(-11, -52); g.lineTo(11, -52); g.lineTo(13, -36); g.lineTo(1.5, -35); g.lineTo(0, -39); g.lineTo(-1.5, -35); g.lineTo(-13, -36); g.closePath(); g.fill();
  leg(sw, false);
  // forma gövdesi
  const gr = g.createLinearGradient(-14, 0, 14, 0); gr.addColorStop(0, shade(shirt, -0.22)); gr.addColorStop(0.55, shade(shirt, 0.08)); gr.addColorStop(1, shade(shirt, -0.12));
  g.fillStyle = gr; g.beginPath(); g.moveTo(-14, -80); g.quadraticCurveTo(0, -84, 14, -80); g.lineTo(12.5, -51); g.quadraticCurveTo(0, -48, -12.5, -51); g.closePath(); g.strokeStyle = 'rgba(6,12,8,.55)'; g.lineWidth = 3.2; g.stroke(); g.fill();
  if (kit.stripes && !isGK) { g.save(); g.clip(); g.fillStyle = trim; for (let xx = -12; xx < 14; xx += 8) g.fillRect(xx, -86, 3.6, 40); g.restore(); }
  g.strokeStyle = trim; g.lineWidth = 2.4; g.beginPath(); g.moveTo(-5, -82); g.quadraticCurveTo(0, -77, 5, -82); g.stroke();
  // numara (göğüs; ayna olmasın diye düz)
  g.save(); g.scale(dir, 1); g.fillStyle = cdist(trim, shirt) > 120 ? trim : (lum(shirt) > 150 ? '#14181F' : '#FFFFFF'); g.font = '800 15px "Barlow Semi Condensed",sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(num, 0, -65); g.restore();
  arm(sw, false);
  // boyun ve kafa
  g.fillStyle = shade(L.skin, -0.15); g.fillRect(-3.2, -88, 6.4, 7);
  const hg = g.createRadialGradient(3, -97, 1, 1, -94, 11); hg.addColorStop(0, shade(L.skin, 0.12)); hg.addColorStop(1, shade(L.skin, -0.12));
  g.fillStyle = hg; g.beginPath(); g.ellipse(1, -95, 8.6, 9.6, 0, 0, 7); g.fill();
  g.fillStyle = shade(L.skin, -0.2); g.beginPath(); g.ellipse(-3.5, -94, 1.8, 2.6, 0, 0, 7); g.fill(); // kulak
  g.fillStyle = '#1A1410'; g.beginPath(); g.arc(6.2, -96, 1.1, 0, 7); g.fill(); // göz
  g.fillStyle = L.hair; const st = L.style;
  if (st === 'afro') { g.beginPath(); g.arc(0, -100, 11, Math.PI * 0.9, Math.PI * 2.15); g.fill(); g.beginPath(); g.arc(-4, -96, 8, 0, 7); g.fill(); }
  else if (st === 'locks') { g.beginPath(); g.arc(0.5, -97, 9.6, Math.PI * 0.95, Math.PI * 2.05); g.fill(); g.strokeStyle = L.hair; g.lineWidth = 2.2; for (let i = 0; i < 5; i++) { g.beginPath(); g.moveTo(-6 + i * 1.6, -98); g.lineTo(-9 + i * 1.2 - sw * 2, -84 + i * 0.6); g.stroke(); } }
  else if (st === 'long') { g.beginPath(); g.arc(0.5, -97, 9.8, Math.PI * 0.85, Math.PI * 2.05); g.fill(); g.beginPath(); g.moveTo(-8.5, -98); g.quadraticCurveTo(-11, -88, -6 - sw * 2, -82); g.lineTo(-2, -88); g.closePath(); g.fill(); }
  else if (st === 'bun') { g.beginPath(); g.arc(0.5, -97, 9.6, Math.PI * 0.95, Math.PI * 2.02); g.fill(); g.beginPath(); g.arc(-6, -106, 4.2, 0, 7); g.fill(); }
  else if (st === 'side') { g.beginPath(); g.arc(0.5, -97, 9.8, Math.PI * 0.9, Math.PI * 2.0); g.fill(); g.beginPath(); g.ellipse(5, -104, 7, 3.6, -0.3, 0, 7); g.fill(); }
  else if (st === 'buzz') { g.globalAlpha = 0.8; g.beginPath(); g.arc(0.8, -96.5, 9.2, Math.PI * 1.0, Math.PI * 1.98); g.fill(); g.globalAlpha = 1; }
  else if (st === 'short') { g.beginPath(); g.arc(0.5, -97, 9.8, Math.PI * 0.95, Math.PI * 2.0); g.fill(); g.beginPath(); g.ellipse(4, -104, 6, 3.4, -0.2, 0, 7); g.fill(); }
  else { g.fillStyle = 'rgba(255,255,255,.22)'; g.beginPath(); g.ellipse(3, -101, 3.5, 2.2, 0, 0, 7); g.fill(); }
  g.restore();
}
function grassPat(g, x) {
  if (x.gpat) return x.gpat; const o = document.createElement('canvas'); o.width = o.height = 96; const c = o.getContext('2d');
  let sd = 7; const rnd = () => (sd = (sd * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 900; i++) { c.fillStyle = rnd() < 0.5 ? 'rgba(0,0,0,.07)' : 'rgba(255,255,255,.05)'; c.fillRect(rnd() * 96, rnd() * 96, 1, 1 + rnd() * 2.5); }
  return x.gpat = g.createPattern(o, 'repeat');
}
function drawPitch2d(g, k, x) {
  const W = 105 * k, H = 68 * k;
  // saha çevresi: pist ve reklam panoları
  g.fillStyle = '#1F5A3A'; g.fillRect(-12 * k, -12 * k, W + 24 * k, H + 24 * k);
  const ads = ['#F4C542', '#1D4ED8', '#E8EEF2', '#C2443B', '#0F766E'];
  for (let i = 0; i < 14; i++) { const c = ads[i % ads.length]; g.fillStyle = c; g.fillRect((i * 8 - 3) * k, -4.2 * k, 7.6 * k, 1.4 * k); g.fillRect((i * 8 - 3) * k, 70.8 * k, 7.6 * k, 1.4 * k);
    g.fillStyle = c === '#E8EEF2' || c === '#F4C542' ? '#14181F' : '#fff'; g.font = `800 ${k * 1}px "Barlow Semi Condensed",sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('MENAJER', (i * 8 + 0.8) * k, -3.45 * k); g.fillText('MENAJER', (i * 8 + 0.8) * k, 71.55 * k); }
  const base = g.createLinearGradient(0, 0, 0, H); base.addColorStop(0, '#2B7B4A'); base.addColorStop(1, '#246C40'); g.fillStyle = base; g.fillRect(-2.5 * k, -2.5 * k, W + 5 * k, H + 5 * k);
  for (let i = 0; i < 18; i++) if (i % 2) { g.fillStyle = 'rgba(255,255,255,.05)'; g.fillRect(i * W / 18, -2.5 * k, W / 18, H + 5 * k); }
  g.fillStyle = grassPat(g, x); g.fillRect(-2.5 * k, -2.5 * k, W + 5 * k, H + 5 * k);
  for (const gx of [11, 94]) { const rg = g.createRadialGradient(gx * k, 34 * k, 0, gx * k, 34 * k, 12 * k); rg.addColorStop(0, 'rgba(120,96,50,.12)'); rg.addColorStop(1, 'rgba(120,96,50,0)'); g.fillStyle = rg; g.fillRect((gx - 12) * k, 22 * k, 24 * k, 24 * k); }
  g.strokeStyle = 'rgba(255,255,255,.85)'; g.lineWidth = k * 0.12;
  const R = (a, b, c, d) => g.strokeRect(a * k, b * k, c * k, d * k);
  R(0, 0, 105, 68); g.beginPath(); g.moveTo(52.5 * k, 0); g.lineTo(52.5 * k, 68 * k); g.stroke();
  g.beginPath(); g.arc(52.5 * k, 34 * k, 9.15 * k, 0, 7); g.stroke();
  R(0, 13.84, 16.5, 40.32); R(88.5, 13.84, 16.5, 40.32); R(0, 24.84, 5.5, 18.32); R(99.5, 24.84, 5.5, 18.32);
  g.beginPath(); g.arc(11 * k, 34 * k, 9.15 * k, -0.927, 0.927); g.stroke(); g.beginPath(); g.arc(94 * k, 34 * k, 9.15 * k, Math.PI - 0.927, Math.PI + 0.927); g.stroke();
  for (const [cx, cy, a0] of [[0, 0, 0], [105, 0, Math.PI / 2], [105, 68, Math.PI], [0, 68, -Math.PI / 2]]) { g.beginPath(); g.arc(cx * k, cy * k, k, a0, a0 + Math.PI / 2); g.stroke(); }
  g.fillStyle = '#fff'; for (const [cx, cy] of [[52.5, 34], [11, 34], [94, 34]]) { g.beginPath(); g.arc(cx * k, cy * k, k * 0.22, 0, 7); g.fill(); }
  for (const sd of [0, 1]) { const gx = sd ? 105 * k : 0, dir = sd ? 1 : -1, d = 2 * k; const y0 = 30.34 * k, y1 = 37.66 * k;
    g.fillStyle = 'rgba(230,240,245,.14)'; g.fillRect(Math.min(gx, gx + dir * d), y0, d, y1 - y0);
    g.strokeStyle = 'rgba(255,255,255,.3)'; g.lineWidth = k * 0.04; for (let yy = y0; yy <= y1; yy += k * 0.4) { g.beginPath(); g.moveTo(gx, yy); g.lineTo(gx + dir * d, yy); g.stroke(); } for (let xx = 0; xx <= d; xx += k * 0.4) { g.beginPath(); g.moveTo(gx + dir * xx, y0); g.lineTo(gx + dir * xx, y1); g.stroke(); }
    g.strokeStyle = '#F7F9FA'; g.lineWidth = k * 0.22; g.beginPath(); g.moveTo(gx + dir * d, y0); g.lineTo(gx, y0); g.lineTo(gx, y1); g.lineTo(gx + dir * d, y1); g.stroke(); }
  for (const [cx, cy] of [[0, 0], [105, 0], [105, 68], [0, 68]]) { g.strokeStyle = '#ddd'; g.lineWidth = k * 0.1; g.beginPath(); g.moveTo(cx * k, cy * k); g.lineTo(cx * k, cy * k - 1.6 * k); g.stroke(); g.fillStyle = '#F4C542'; g.beginPath(); g.moveTo(cx * k, cy * k - 1.6 * k); g.lineTo(cx * k + (cx < 50 ? 1 : -1) * k * 1.1, cy * k - 1.3 * k); g.lineTo(cx * k, cy * k - 1.0 * k); g.fill(); }
}
function paint(alpha) {
  { const xk = M(); if (xk && xk.m && !xk.m.teams[1]._kit) { kitOf(xk.m.teams[0]); kitOf(xk.m.teams[1]); } }
  const x0 = M(); if (x0 && x0.cv && x0.m && x0.view !== '2d') return paint3d(alpha);
  const x = M(); if (!x || !x.cv || !x.m) return; const cv = x.cv, g = cv.getContext('2d'); const W = cv.width, H = cv.height; const k = W / 105;
  const pr = x.prev || {}; const lerp = (a, b) => a + (b - a) * alpha;
  const m = x.m; const own = m.ball.owner; const b = m.ball; const qb = pr.ball || [b.x, b.y, b.z || 0];
  const bx = lerp(qb[0], b.x), by = lerp(qb[1], b.y), bz = lerp(qb[2], b.z || 0);
  // yayın kamerası: topu takip eder, hücum yönüne biraz önden bakar
  const Z = [1, 1.55, 2.1][x.zoom == null ? 1 : x.zoom]; const vw = 105 / Z, vh = H / (k * Z);
  let tx = bx + (m.dir ? m.dir(m.poss) * 7 : 0), ty = by;
  tx = vw >= 105 ? 52.5 : clamp(tx, vw / 2 - 4, 105 - vw / 2 + 4); ty = vh >= 68 ? 34 : clamp(ty, vh / 2 - 5, 68 - vh / 2 + 5);
  const cam = x.cam = x.cam || { x: tx, y: ty }; if (x.camZ !== Z) { cam.x = tx; cam.y = ty; x.camZ = Z; }
  cam.x += (tx - cam.x) * 0.07; cam.y += (ty - cam.y) * 0.07;
  const fsc = 1 / Math.pow(Z, 0.72);
  g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = '#1B4F33'; g.fillRect(0, 0, W, H);
  g.setTransform(Z, 0, 0, Z, W / 2 - cam.x * k * Z, H / 2 - cam.y * k * Z);
  drawPitch2d(g, k, x);
  const fl = m.ball.flight;
  if (fl && x.speed < 3) { // pasın/şutun gittiği yol
    g.save(); g.lineCap = 'round'; const tcol = m.teams[fl.side] ? m.teams[fl.side].color : '#fff';
    g.strokeStyle = 'rgba(255,255,255,.55)'; g.lineWidth = Math.max(1.5, k * 0.18); g.setLineDash([k * 0.6, k * 0.5]);
    g.beginPath(); g.moveTo(bx * k, by * k); g.lineTo(fl.x1 * k, fl.y1 * k); g.stroke(); g.setLineDash([]);
    const gr2 = g.createLinearGradient(fl.x0 * k, fl.y0 * k, bx * k, by * k); gr2.addColorStop(0, 'rgba(255,255,255,0)'); gr2.addColorStop(1, 'rgba(255,255,255,.8)');
    g.strokeStyle = gr2; g.lineWidth = Math.max(2, k * 0.28); g.beginPath(); g.moveTo(fl.x0 * k, fl.y0 * k); g.lineTo(bx * k, by * k); g.stroke();
    g.beginPath(); g.arc(fl.x1 * k, fl.y1 * k, Math.max(4, k * 0.7), 0, 7); g.strokeStyle = 'rgba(255,255,255,.5)'; g.lineWidth = 1.5; g.stroke();
    const rc = fl.rcv || fl.to; if (rc && !rc.out && fl.kind === 'pass') { g.beginPath(); g.ellipse(rc.x * k, rc.y * k, k * 1.5, k * 0.55, 0, 0, 7); g.strokeStyle = tcol; g.lineWidth = Math.max(2, k * 0.25); g.stroke(); }
    g.restore();
  }
  const an = x.anim = x.anim || {}; const hh = k * (Z >= 2 ? 2.85 : Z >= 1.5 ? 3.5 : 4.6);
  const list = [];
  for (const t of m.teams) for (const p of t.on) { if (p.out) continue; const q = pr[p.id] || [p.x, p.y]; list.push([p, t, lerp(q[0], p.x), lerp(q[1], p.y)]); }
  list.sort((u, v) => u[3] - v[3]);
  for (const [p, t, wx, wy] of list) {
    const A = an[p.id] || (an[p.id] = { x: wx, y: wy, dir: t.side ? -1 : 1, ph: Math.random() * 6, run: 0 });
    const dx = wx - A.x, dy = wy - A.y, dd = Math.hypot(dx, dy); A.x = wx; A.y = wy;
    const want = Math.abs(dx) > 0.02 ? Math.sign(dx) : (Math.abs(bx - wx) > 1.5 ? Math.sign(bx - wx) : A.dir); if (want && want !== A.dir) { A.flip = (A.flip || 0) + 1; if (A.flip > 3) { A.dir = want; A.flip = 0; } } else A.flip = 0;
    A.run += (Math.min(1, dd * 7) - A.run) * 0.18; A.ph += dd * 1.9;
    if (own === p && A.run < 0.3) { A.run = 0.3; A.ph += 0.09; }
    const pose = {}; const ka = m.t - (p.kickT || -9); if (ka >= 0 && ka < 0.35) pose.kick = ka / 0.35;
    if ((p.stunUntil || 0) > m.t) { pose.rot = (p.fallT && m.t - p.fallT < 1.8 ? 1.4 : 0.35) * A.dir; }
    const da2 = m.t - (p.diveT || -9); if (p.slot === 'GK' && da2 >= 0 && da2 < 0.9) { const gy = m.ball.y; pose.dive = 1; pose.rot = (gy < wy ? -1 : 1) * 1.15 * Math.min(1, da2 * 5); }
    drawFooty(g, wx * k, wy * k, A.dir, A.ph, A.run, hh, lookOf(p), kitOf(t), p.slot === 'GK', p.num, own === p ? '#F4C542' : null, pose);
  }
  // isimler: top sahibinde belirgin, diğerlerinde soluk
  if (W * Z > 520) { g.textAlign = 'center'; g.textBaseline = 'top';
    for (const [p, t, wx, wy] of list) { const own2 = own === p; if (!own2 && W * Z < 900) continue; const fs = Math.max(9 * fsc, k * (own2 ? 1.25 : 0.95) * fsc);
      g.font = `${own2 ? 700 : 600} ${fs}px "Barlow Semi Condensed",Outfit,sans-serif`; const tx = p.sn, tw = g.measureText(tx).width; const yy = wy * k + hh * 0.12;
      g.fillStyle = own2 ? 'rgba(8,14,20,.86)' : 'rgba(8,14,20,.45)'; g.beginPath(); g.roundRect ? g.roundRect(wx * k - tw / 2 - 4, yy - 1, tw + 8, fs + 3, 3) : g.rect(wx * k - tw / 2 - 4, yy - 1, tw + 8, fs + 3); g.fill();
      if (own2) { g.fillStyle = t.color; g.fillRect(wx * k - tw / 2 - 4, yy - 1, 2, fs + 3); }
      g.fillStyle = own2 ? '#fff' : 'rgba(255,255,255,.78)'; g.fillText(tx, wx * k, yy + 0.5); } }
  // olay göstergeleri: çalım, top kapma, araya girme...
  if (x.fxs && x.fxs.length) { const now = performance.now(); x.fxs = x.fxs.filter(f => now - f.t0 < 1300);
    const placed = [];
    for (const f of [...x.fxs].reverse()) { const e = list.find(q => q[0].id === f.pid); if (!e) continue; const a2 = (now - f.t0) / 1300; const [lb, col] = FXT[f.k];
      const fs = Math.max(11 * fsc, k * 1.5 * fsc); let yy = e[3] * k - hh * 1.15 - a2 * k * 2.2 * fsc; g.globalAlpha = a2 < 0.15 ? a2 / 0.15 : a2 > 0.7 ? (1 - a2) / 0.3 : 1;
      g.font = `800 ${fs}px "Barlow Semi Condensed",sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; const tw = g.measureText(lb).width;
      for (let it = 0; it < 6 && placed.some(r => Math.abs(r.x - e[2] * k) < (r.w + tw) / 2 + 14 && Math.abs(r.y - yy) < fs * 1.5); it++) yy -= fs * 1.55;
      placed.push({ x: e[2] * k, y: yy, w: tw });
      g.fillStyle = 'rgba(8,14,20,.85)'; g.beginPath(); g.roundRect ? g.roundRect(e[2] * k - tw / 2 - 7, yy - fs * 0.7, tw + 14, fs * 1.4, fs * 0.7) : g.rect(e[2] * k - tw / 2 - 7, yy - fs * 0.7, tw + 14, fs * 1.4); g.fill();
      g.fillStyle = col; g.fillText(lb, e[2] * k, yy + 0.5); g.globalAlpha = 1; } }
  // top: yükseklik, gölge, desen
  const br = Math.max(3.2, k * (Z >= 2 ? 0.42 : 0.6)) * (1 + bz * 0.07); const sx = bx * k, sy = by * k;
  g.beginPath(); g.ellipse(sx + bz * k * 0.35, sy + bz * k * 0.45 + br * 0.3, br * 1.05, br * 0.75, 0, 0, 7); g.fillStyle = `rgba(0,0,0,${Math.max(0.12, 0.35 - bz * 0.02)})`; g.fill();
  const cy = sy - bz * k * 0.25; const bg = g.createRadialGradient(sx - br * 0.35, cy - br * 0.35, br * 0.1, sx, cy, br); bg.addColorStop(0, '#fff'); bg.addColorStop(1, '#C9D2D8');
  g.beginPath(); g.arc(sx, cy, br, 0, 7); g.fillStyle = bg; g.fill(); g.strokeStyle = 'rgba(0,0,0,.45)'; g.lineWidth = 0.8; g.stroke();
  const rot = (b.x + b.y) * 0.9; g.fillStyle = '#1A222B'; for (let i = 0; i < 3; i++) { const aa = rot + i * 2.09; g.beginPath(); g.arc(sx + Math.cos(aa) * br * 0.5, cy + Math.sin(aa) * br * 0.5, br * 0.22, 0, 7); g.fill(); }
  g.beginPath(); g.arc(sx, cy, br * 0.24, 0, 7); g.fill();
  g.setTransform(1, 0, 0, 1, 0, 0);
  const vg = g.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.4, W / 2, H / 2, Math.max(W, H) * 0.75); vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,.28)'); g.fillStyle = vg; g.fillRect(0, 0, W, H);
  if (false) { // küçük saha haritası (kaldırıldı)
    const mw = Math.min(W * 0.2, 340 * (window.devicePixelRatio || 1)), mh = mw * 68 / 105, mx = W - mw - W * 0.012, my = W * 0.012, mk = mw / 105;
    g.fillStyle = 'rgba(10,30,20,.78)'; g.fillRect(mx - 3, my - 3, mw + 6, mh + 6); g.strokeStyle = 'rgba(255,255,255,.45)'; g.lineWidth = 1; g.strokeRect(mx, my, mw, mh);
    g.beginPath(); g.moveTo(mx + mw / 2, my); g.lineTo(mx + mw / 2, my + mh); g.stroke(); g.beginPath(); g.arc(mx + mw / 2, my + mh / 2, 9.15 * mk, 0, 7); g.stroke();
    g.strokeRect(mx, my + 13.85 * mk, 16.5 * mk, 40.3 * mk); g.strokeRect(mx + mw - 16.5 * mk, my + 13.85 * mk, 16.5 * mk, 40.3 * mk);
    { const x0 = Math.max(0, cam.x - vw / 2), x1 = Math.min(105, cam.x + vw / 2), y0 = Math.max(0, cam.y - vh / 2), y1 = Math.min(68, cam.y + vh / 2); g.strokeStyle = 'rgba(244,197,66,.85)'; g.lineWidth = 1.5; g.strokeRect(mx + x0 * mk, my + y0 * mk, (x1 - x0) * mk, (y1 - y0) * mk); }
    for (const [p, t, wx, wy] of list) { g.beginPath(); g.arc(mx + wx * mk, my + wy * mk, Math.max(2.4, mk * 1.1), 0, 7); g.fillStyle = p.slot === 'GK' ? kitOf(t).gk : t.color; g.fill(); g.strokeStyle = 'rgba(0,0,0,.6)'; g.lineWidth = 1; g.stroke(); }
    g.beginPath(); g.arc(mx + bx * mk, my + by * mk, Math.max(2, mk * 0.8), 0, 7); g.fillStyle = '#fff'; g.fill();
  }
}
// ---------------- 3D yayın kamerası ----------------
// Saha koordinatı: X 0–105 (uzunluk), Y 0–68 (0 = karşı taç çizgisi), Z yükseklik (m). Kamera yakın tribünde, yüksekte ve topu takip eder.
function paint3d(alpha) {
  const x = M(); const cv = x.cv, g = cv.getContext('2d'); const W = cv.width, H = cv.height; const m = x.m;
  const pr = x.prev || {}; const lerp = (a, b) => a + (b - a) * alpha;
  const b = m.ball, qb = pr.ball || [b.x, b.y, b.z || 0]; const bx = lerp(qb[0], b.x), by = lerp(qb[1], b.y), bz = lerp(qb[2], b.z || 0);
  // iğne-deliği kamera: ana tribün çatısında, aşağı eğik; odak sahayı tuvale sığdıracak şekilde hesaplanır
  // şut anında kamera kaleye yaklaşır ve alçalır: kale ağzı ve topun gidişi net görünsün
  const now3 = performance.now(), fl = b.flight; const shotNow = !!(fl && fl.shot) || (m.restart && m.restart.type === 'pen');
  if (shotNow) { x.zSide = fl && fl.shot ? fl.side : m.restart.side; x.zEnd = now3; }
  const zOn = shotNow || now3 - (x.zEnd || 0) < 1600; x.zk = (x.zk || 0) + ((zOn ? 1 : 0) - (x.zk || 0)) * (zOn ? 0.1 : 0.06); const zk = x.zk < 0.01 ? 0 : x.zk;
  const Hc = 30 - 12 * zk, Yc = 68 + 45 - 26 * zk, th = 0.42 + 0.04 * zk, cs = Math.cos(th), sn = Math.sin(th);
  const raw = (Y, Z) => { const du = Yc - Y, dz = (Z || 0) - Hc; const d = du * cs - dz * sn; return [(du * sn + dz * cs) / d, d]; };
  const top = H * 0.24, bot = H * 0.93; const vf = raw(0)[0], vn = raw(68)[0]; let F = (bot - top) / (vf - vn), c0 = top + F * vf;
  if (zk) { const vg = raw(34)[0], row = c0 - F * vg; F *= 1 + 0.9 * zk; c0 = row + F * vg - H * 0.04 * zk; }
  const span = W * raw(34)[1] / F; let tgt = clamp(bx, span / 2 - 10, 105 - span / 2 + 10);
  if (zk && x.zSide != null) { const gX = m.dir(x.zSide) > 0 ? 105 : 0; tgt = tgt + (gX - m.dir(x.zSide) * span * 0.3 - tgt) * zk; }
  x.camX = x.camX == null ? tgt : x.camX + (tgt - x.camX) * (zk > 0.05 ? 0.12 : 0.05); const cx = x.camX;
  const P = (X, Y, Z) => { const [v, d] = raw(Y, Z); const sc = F / d; return [W / 2 + (X - cx) * sc, c0 - F * v, sc]; };
  const poly = (pts, fill) => { g.beginPath(); pts.forEach((q, i) => { const r = P(q[0], q[1], q[2]); i ? g.lineTo(r[0], r[1]) : g.moveTo(r[0], r[1]); }); g.closePath(); g.fillStyle = fill; g.fill(); };
  const hc = m.teams[0].color, ac = m.teams[1].color;
  // --- tribün (önbelleğe alınmış kalabalık dokusu) ---
  if (!x.crowd || x.crowd.width !== W) { const o = document.createElement('canvas'); o.width = W; o.height = Math.ceil(H * 0.3); const og = o.getContext('2d'); og.fillStyle = '#0A1016'; og.fillRect(0, 0, o.width, o.height);
    const pal = ['#1B242C', '#252F38', '#2E3943', '#3A4550', hc, hc, ac, '#C9CED3', '#8A6E5A'];
    let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const rows = 18; for (let r = 0; r < rows; r++) { const y = o.height * (r / rows); const sz = 1.2 + r / rows * 2.2; for (let i = 0; i < W / (sz * 1.3); i++) { const full = rnd() < ((x.att && x.att.fill) || 0.85) * 1.04; og.globalAlpha = full ? 0.35 + rnd() * 0.5 : 0.5; og.fillStyle = full ? pal[Math.floor(rnd() * pal.length)] : (r % 2 ? '#2A3540' : '#222C36'); og.fillRect(i * sz * 1.3 + rnd() * sz, y + rnd() * 2, sz, sz * 1.25); } }
    og.globalAlpha = 1; for (let r = 1; r < 4; r++) { og.fillStyle = 'rgba(0,0,0,.55)'; og.fillRect(0, o.height * r / 4 - 1, o.width, 3); }
    x.crowd = o; }
  const farY = P(cx, -6, 0)[1];
  let gr = g.createLinearGradient(0, 0, 0, farY); gr.addColorStop(0, '#03060A'); gr.addColorStop(1, '#0B1219'); g.fillStyle = gr; g.fillRect(0, 0, W, farY + 1);
  const roof = farY * 0.12; g.drawImage(x.crowd, 0, roof, W, farY - roof);
  gr = g.createLinearGradient(0, roof, 0, farY); gr.addColorStop(0, 'rgba(3,6,10,.85)'); gr.addColorStop(0.5, 'rgba(3,6,10,.25)'); gr.addColorStop(1, 'rgba(3,6,10,.05)'); g.fillStyle = gr; g.fillRect(0, roof, W, farY - roof);
  g.fillStyle = '#05080C'; g.fillRect(0, 0, W, roof); g.fillStyle = 'rgba(255,255,255,.08)'; g.fillRect(0, roof, W, Math.max(1, H * 0.003));
  for (let i = 0; i < 9; i++) { const lx = W * (0.06 + i * 0.11); g.fillStyle = 'rgba(255,248,225,.9)'; g.fillRect(lx, roof * 0.55, W * 0.012, Math.max(1.5, H * 0.004)); }
  // --- saha zemini ---
  poly([[-8, -6], [113, -6], [113, 76], [-8, 76]], '#123E29');
  for (let i = 0; i < 14; i++) poly([[i * 7.5, 0], [i * 7.5 + 7.5, 0], [i * 7.5 + 7.5, 68], [i * 7.5, 68]], i % 2 ? '#1A5737' : '#1D603D');
  for (let j = 0; j < 4; j++) poly([[0, j * 17], [105, j * 17], [105, j * 17 + 8.5], [0, j * 17 + 8.5]], 'rgba(255,255,255,.018)');
  // ışık: ortada parlak, kenarlarda gölge
  const mid = P(52.5, 34, 0); let rg = g.createRadialGradient(W / 2, mid[1], 0, W / 2, mid[1], W * 0.75); rg.addColorStop(0, 'rgba(255,255,230,.07)'); rg.addColorStop(1, 'rgba(0,0,0,.28)'); g.fillStyle = rg; g.fillRect(0, farY, W, H - farY);
  // uzak LED panolar
  const led = (Y, ys) => { const a1 = P(-8, Y, 0), a2 = P(113, Y, 0), t1 = P(-8, Y, 0.95); const h = a1[1] - t1[1];
    g.fillStyle = '#060A0E'; g.fillRect(0, t1[1], W, h + 1); const lg = g.createLinearGradient(0, t1[1], 0, a1[1]); lg.addColorStop(0, hc); lg.addColorStop(1, '#000'); g.globalAlpha = 0.55; g.fillStyle = lg; g.fillRect(0, t1[1] + h * 0.12, W, h * 0.76); g.globalAlpha = 1;
    g.fillStyle = 'rgba(255,255,255,.9)'; g.font = `800 ${Math.max(6, h * 0.55)}px "Barlow Condensed","Barlow Semi Condensed",sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
    const hn = (m.teams[0].short || '').toLocaleUpperCase('tr'); let k = 0; for (let X = -20; X < 130; X += ys, k++) { const q = P(X, Y, 0.48); g.fillText(k % 2 ? hn : 'MENAJER', q[0], q[1]); } };
  led(-3.5, 18);
  // --- çizgiler ---
  g.strokeStyle = 'rgba(245,250,245,.82)'; g.lineCap = 'round'; g.lineJoin = 'round';
  const line = pts => { g.beginPath(); let lw = 1; pts.forEach(([X, Y], i) => { const q = P(X, Y); lw = Math.max(lw, q[2] * 0.12); i ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1]); }); g.lineWidth = Math.min(lw, W / 300); g.stroke(); };
  const rect = (x1, y1, x2, y2) => line([[x1, y1], [x2, y1], [x2, y2], [x1, y2], [x1, y1]]);
  const arc = (X, Y, r, a0, a1) => { const pts = []; for (let i = 0; i <= 40; i++) { const a = a0 + (a1 - a0) * i / 40; pts.push([X + Math.cos(a) * r, Y + Math.sin(a) * r]); } line(pts); };
  rect(0, 0, 105, 68); line([[52.5, 0], [52.5, 68]]); arc(52.5, 34, 9.15, 0, Math.PI * 2);
  rect(0, 13.85, 16.5, 54.15); rect(88.5, 13.85, 105, 54.15); rect(0, 24.85, 5.5, 43.15); rect(99.5, 24.85, 105, 43.15);
  arc(11, 34, 9.15, -0.93, 0.93); arc(94, 34, 9.15, Math.PI - 0.93, Math.PI + 0.93);
  for (const [X, Y] of [[52.5, 34], [11, 34], [94, 34]]) { const q = P(X, Y); g.fillStyle = 'rgba(245,250,245,.9)'; g.beginPath(); g.ellipse(q[0], q[1], q[2] * 0.25, q[2] * 0.12, 0, 0, 7); g.fill(); }
  for (const [X, Y, a0] of [[0, 0, 0], [105, 0, Math.PI / 2], [105, 68, Math.PI], [0, 68, -Math.PI / 2]]) arc(X, Y, 1, a0, a0 + Math.PI / 2);
  // --- kaleler (file örgüsü + direkler) ---
  const goal = (X, dir) => { const D = 2.2, y1 = 30.34, y2 = 37.66, h = 2.44, bk = X - dir * D;
    // gölge, arka file, yan fileler ve üst file
    poly([[X, y1 - 0.3, 0], [bk - dir * 0.6, y1 - 0.3, 0], [bk - dir * 0.6, y2 + 0.3, 0], [X, y2 + 0.3, 0]], 'rgba(0,0,0,.22)');
    poly([[bk, y1, 0], [bk, y1, h * 0.85], [bk, y2, h * 0.85], [bk, y2, 0]], 'rgba(235,240,245,.16)');
    poly([[X, y1, 0], [X, y1, h], [bk, y1, h * 0.85], [bk, y1, 0]], 'rgba(235,240,245,.12)');
    poly([[X, y2, 0], [X, y2, h], [bk, y2, h * 0.85], [bk, y2, 0]], 'rgba(235,240,245,.12)');
    poly([[X, y1, h], [bk, y1, h * 0.85], [bk, y2, h * 0.85], [X, y2, h]], 'rgba(235,240,245,.1)');
    g.strokeStyle = 'rgba(255,255,255,.34)'; g.lineWidth = 0.8;
    for (let k = 0; k <= 14; k++) { const yy = y1 + (y2 - y1) * k / 14; const a = P(bk, yy, 0), c = P(bk, yy, h * 0.85), d = P(X, yy, h); g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(c[0], c[1]); g.lineTo(d[0], d[1]); g.stroke(); }
    for (let k = 0; k <= 6; k++) { const zz = h * 0.85 * k / 6; const a = P(bk, y1, zz), c = P(bk, y2, zz); g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(c[0], c[1]); g.stroke(); }
    for (const yy of [y1, y2]) for (let k = 1; k <= 3; k++) { const xx = X - dir * D * k / 4; const a = P(xx, yy, 0), c = P(xx, yy, h * (1 - 0.15 * k / 4)); g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(c[0], c[1]); g.stroke(); }
    const a = P(X, y1, 0), bb = P(X, y1, h), c = P(X, y2, h), d = P(X, y2, 0); g.lineCap = 'square';
    g.strokeStyle = 'rgba(0,0,0,.35)'; g.lineWidth = Math.max(3, a[2] * 0.26); g.beginPath(); g.moveTo(a[0] + 1, a[1]); g.lineTo(bb[0] + 1, bb[1] + 1); g.lineTo(c[0] + 1, c[1] + 1); g.lineTo(d[0] + 1, d[1]); g.stroke();
    g.strokeStyle = '#FFFFFF'; g.lineWidth = Math.max(2.2, a[2] * 0.2); g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(bb[0], bb[1]); g.lineTo(c[0], c[1]); g.lineTo(d[0], d[1]); g.stroke(); g.lineCap = 'round'; };
  goal(0, 1); goal(105, -1);
  // --- oyuncular ve top: derinlik sırasıyla ---
  const own = m.ball.owner; const ents = [];
  for (const t of m.teams) for (const p of t.on) { if (p.out) continue; const q = pr[p.id] || [p.x, p.y]; ents.push({ p, t, X: lerp(q[0], p.x), Y: lerp(q[1], p.y), dx: p.x - q[0] }); }
  ents.push({ ball: true, X: bx, Y: by }); ents.sort((u, v) => u.Y - v.Y);
  const shade = (hex, f) => { const n = parseInt(hex.slice(1), 16); const c = [n >> 16, (n >> 8) & 255, n & 255].map(v => Math.round(clamp(f < 0 ? v * (1 + f) : v + (255 - v) * f, 0, 255))); return `rgb(${c})`; };
  for (const e of ents) {
    if (e.ball) { const s0 = P(bx, by, 0), s1 = P(bx, by, bz + 0.11); const r = Math.max(3, s1[2] * 0.3);
      g.fillStyle = `rgba(0,0,0,${0.4 / (1 + bz * 0.3)})`; g.beginPath(); g.ellipse(s0[0], s0[1], r * (1.2 + bz * 0.1), r * 0.45, 0, 0, 7); g.fill();
      const bg = g.createRadialGradient(s1[0] - r * 0.35, s1[1] - r * 0.35, r * 0.1, s1[0], s1[1], r); bg.addColorStop(0, '#fff'); bg.addColorStop(1, '#B9C0C6'); g.fillStyle = bg; g.beginPath(); g.arc(s1[0], s1[1], r, 0, 7); g.fill(); continue; }
    const { p, t } = e; const [sx, sy, sc] = P(e.X, e.Y, 0); const hgt = 1.85 * sc * 1.25, wd = hgt * 0.27;
    const gk = p.slot === 'GK'; const shirt = gk ? (t.side ? '#D9E34A' : '#2A3038') : t.color; const ink = textOn(shirt.startsWith('#') ? shirt : '#2A3038');
    const shorts = gk ? '#15191E' : (UI.lumOf && UI.lumOf(t.color) < 60 ? '#F2F2F2' : (t.side ? '#F2F2F2' : '#171B20'));
    const socks = gk ? '#15191E' : shirt;
    g.fillStyle = 'rgba(0,0,0,.38)'; g.beginPath(); g.ellipse(sx + wd * 0.35, sy + wd * 0.05, wd * 1.05, wd * 0.3, 0, 0, 7); g.fill();
    if (own === p) { g.strokeStyle = 'rgba(242,179,61,.95)'; g.lineWidth = Math.max(1.5, sc * 0.07); g.beginPath(); g.ellipse(sx, sy, wd * 1.5, wd * 0.5, 0, 0, 7); g.stroke(); }
    const ph = (m.t * 7 + p.id * 1.7); const mv = Math.min(1, Math.abs(e.dx) * 6 + (p.sprint ? 1 : 0.4)); const sw = Math.sin(ph) * wd * 0.45 * mv;
    const hip = sy - hgt * 0.47, knee = hgt * 0.24;
    // bacaklar: tozluk + çorap + krampon
    for (const [s0, k] of [[-1, sw], [1, -sw]]) { const fx = sx + s0 * wd * 0.22 + k; g.strokeStyle = '#D7B08A'; g.lineWidth = Math.max(1.2, wd * 0.3); g.beginPath(); g.moveTo(sx + s0 * wd * 0.2, hip); g.lineTo(fx, sy - knee * 0.55); g.stroke();
      g.strokeStyle = socks; g.beginPath(); g.moveTo(fx, sy - knee * 0.6); g.lineTo(fx, sy - hgt * 0.03); g.stroke(); g.fillStyle = '#0D0F12'; g.fillRect(fx - wd * 0.2, sy - hgt * 0.035, wd * 0.42, hgt * 0.035); }
    // şort
    g.fillStyle = shorts; g.beginPath(); g.moveTo(sx - wd * 0.52, hip - hgt * 0.1); g.lineTo(sx + wd * 0.52, hip - hgt * 0.1); g.lineTo(sx + wd * 0.56, hip + hgt * 0.04); g.lineTo(sx - wd * 0.56, hip + hgt * 0.04); g.closePath(); g.fill();
    // kollar
    g.strokeStyle = '#D7B08A'; g.lineWidth = Math.max(1, wd * 0.22); const sh = sy - hgt * 0.8;
    g.beginPath(); g.moveTo(sx - wd * 0.55, sh); g.lineTo(sx - wd * 0.7 - sw * 0.5, sh + hgt * 0.3); g.moveTo(sx + wd * 0.55, sh); g.lineTo(sx + wd * 0.7 + sw * 0.5, sh + hgt * 0.3); g.stroke();
    // forma: gölgeli gövde
    const tg = g.createLinearGradient(sx - wd * 0.6, 0, sx + wd * 0.6, 0); tg.addColorStop(0, shade(shirt.startsWith('#') ? shirt : '#2A3038', 0.18)); tg.addColorStop(1, shade(shirt.startsWith('#') ? shirt : '#2A3038', -0.35)); g.fillStyle = tg;
    g.beginPath(); g.moveTo(sx - wd * 0.62, sh - hgt * 0.02); g.lineTo(sx + wd * 0.62, sh - hgt * 0.02); g.lineTo(sx + wd * 0.52, hip - hgt * 0.08); g.lineTo(sx - wd * 0.52, hip - hgt * 0.08); g.closePath(); g.fill();
    g.fillStyle = shirt; g.fillRect(sx - wd * 0.85, sh - hgt * 0.01, wd * 0.3, hgt * 0.1); g.fillRect(sx + wd * 0.55, sh - hgt * 0.01, wd * 0.3, hgt * 0.1);
    // baş
    g.fillStyle = '#D2A986'; g.beginPath(); g.arc(sx, sh - hgt * 0.1, wd * 0.3, 0, 7); g.fill(); g.fillStyle = '#1E1712'; g.beginPath(); g.arc(sx, sh - hgt * 0.12, wd * 0.3, Math.PI * 1.05, Math.PI * 1.95); g.fill();
    if (hgt > H * 0.075) { g.fillStyle = ink; g.font = `700 ${Math.round(hgt * 0.17)}px "Barlow Condensed","Barlow Semi Condensed",sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(p.num, sx, sh + hgt * 0.13); }
    if (own === p) { const fs = Math.round(Math.max(11, W / 58)); g.font = `600 ${fs}px Outfit,sans-serif`; g.textAlign = 'left'; g.textBaseline = 'middle'; const tw = g.measureText(p.sn).width; const bx0 = sx - (tw + fs * 1.6) / 2, by0 = sh - hgt * 0.42 - fs * 1.5;
      g.fillStyle = 'rgba(5,9,13,.82)'; g.fillRect(bx0, by0, tw + fs * 1.6, fs * 1.5); g.fillStyle = t.color; g.fillRect(bx0, by0, fs * 0.35, fs * 1.5); g.fillStyle = '#fff'; g.fillText(p.sn, bx0 + fs * 0.9, by0 + fs * 0.78); }
  }
  // --- yayın grafikleri: skor künyesi ---
  const fs = Math.round(Math.max(11, W / 52)), pad = fs * 0.6; g.font = `700 ${fs}px "Barlow Condensed","Barlow Semi Condensed",sans-serif`; g.textBaseline = 'middle';
  const ab = s => (s || '').replace(/[^A-Za-zÇĞİÖŞÜçğıöşü ]/g, '').trim().split(/\s+/)[0].slice(0, 3).toLocaleUpperCase('tr');
  const n0 = ab(m.teams[0].short), n1 = ab(m.teams[1].short), sc0 = String(m.teams[0].st.goals), sc1 = String(m.teams[1].st.goals), mn = m.minute() + "'";
  const cw = g.measureText('WWW').width + pad * 2, sw2 = fs * 2.2, bx1 = W * 0.025, by1 = H * 0.035, bh = fs * 1.6;
  g.fillStyle = 'rgba(5,9,13,.88)'; g.fillRect(bx1, by1, cw * 2 + sw2 + fs * 2.8, bh);
  g.fillStyle = hc; g.fillRect(bx1, by1 + bh - 3, cw, 3); g.fillStyle = ac; g.fillRect(bx1 + cw + sw2, by1 + bh - 3, cw, 3);
  g.fillStyle = '#F2F4F6'; g.textAlign = 'center'; g.fillText(n0, bx1 + cw / 2, by1 + bh / 2); g.fillText(n1, bx1 + cw * 1.5 + sw2, by1 + bh / 2);
  g.fillStyle = '#F2B33D'; g.fillRect(bx1 + cw, by1, sw2, bh); g.fillStyle = '#0B0E12'; g.fillText(sc0 + '-' + sc1, bx1 + cw + sw2 / 2, by1 + bh / 2);
  g.fillStyle = 'rgba(242,244,246,.85)'; g.fillText(mn, bx1 + cw * 2 + sw2 + fs * 1.4, by1 + bh / 2);
  // vinyet
  rg = g.createRadialGradient(W / 2, H * 0.55, H * 0.35, W / 2, H * 0.55, W * 0.8); rg.addColorStop(0, 'rgba(0,0,0,0)'); rg.addColorStop(1, 'rgba(0,0,0,.35)'); g.fillStyle = rg; g.fillRect(0, 0, W, H);
  g.textAlign = 'left'; g.textBaseline = 'alphabetic';
}
function textOn(hex) { const n = parseInt(hex.slice(1), 16); return ((n >> 16) * 299 + ((n >> 8) & 255) * 587 + (n & 255) * 114) / 1000 > 150 ? '#0B1520' : '#fff'; }
// ---------------- değişiklik ----------------
function subsSheet(preOut, prePick) {
  const x = M(), m = x.m, t = m.teams[x.side], o = m.teams[1 - x.side]; let out = preOut || null, pick = prePick || null, swapA = null; const Q = [];
  if (prePick && !out) { const bp = Game.P(prePick); if (bp) { let best = null, bv = -1; for (const p of t.on) { if (p.out) continue; const v = DB.posFit(bp, E.SLOT_POS[p.slot]) * 100 + (100 - p.cond) * 0.6 + (p.yc ? 8 : 0) + (p.inj ? 50 : 0); if (v > bv) { bv = v; best = p; } } if (best) out = best.id; } }
  const AN = {}; for (const g in DB.ATTR) for (const [k, n] of DB.ATTR[g]) AN[k] = n;
  const keyA = code => code === 'GK' ? ['ref', 'oo', 'aer', 'cmd', 'kic'] : /CB/.test(code) ? ['tck', 'mar', 'pos', 'hea', 'str'] : /B$/.test(code) ? ['pac', 'tck', 'cro', 'sta', 'pos'] : /DM/.test(code) ? ['tck', 'pos', 'pas', 'dec', 'sta'] : /CM|^M/.test(code) ? ['pas', 'vis', 'tec', 'sta', 'dec'] : /AM/.test(code) ? ['pas', 'vis', 'tec', 'dri', 'otb'] : /W|LM|RM/.test(code) ? ['dri', 'pac', 'cro', 'acc', 'tec'] : ['fin', 'otb', 'cmp', 'pac', 'hea'];
  const sxy = s => { const [a, b] = E.slotBase(t.tactic.formation, s); return [6 + b / 68 * 88, 7 + (100 - UI.rowMap(a)) * 0.84]; };
  const roleOf = p => { const i = t.on.indexOf(p); const sl = t.tactic.slots[i] || {}; return sl.role || E.DEFAULT_ROLE[E.slotGroup(p.slot)]; };
  const ab = P => P ? UI.toStars(UI.rt(P)) : 0;
  const draw = () => {
    const qo = new Set(Q.map(q => q[0])), qi = new Set(Q.map(q => q[1]));
    const on = t.on.filter(p => !p.out), bench = t.bench.filter(p => !p.subbed && !p.out && !qi.has(p.id));
    const oP = out ? on.find(p => p.id === out) : null; const oCode = oP ? E.SLOT_POS[oP.slot] : null; const oRole = oP ? roleOf(oP) : null; const oF = oP && Game.P(oP.id);
    const rn = oP ? ((E.ROLES[E.slotGroup(oP.slot)] || []).find(r => r.id === oRole) || {}).n : '';
    const fitSt = p => { const P = Game.P(p.id); return P && oP ? Game.roleStars(P, oRole, oCode) : ab(P); };
    const bl = bench.map(p => [p, fitSt(p)]).sort((a, c) => oP ? c[1] - a[1] : 0);
    if (oP && pick == null && bl.length) pick = bl[0][0].id;
    const chip = p => { if (qo.has(p.id)) return ''; const [cx, cy] = sxy(p.slot); const P = Game.P(p.id); const r = liveRating(p, t, o); const c = Math.round(p.cond); const code = E.SLOT_POS[p.slot];
      return `<button class="sb-c${out === p.id ? ' out' : ''}${swapA === p.id ? ' sw' : ''}" data-o="${p.id}" style="left:${cx}%;top:${cy}%"><span class="sb-f">${P ? UI.face(P, 40) : ''}<em class="${rateCls(r)}">${r.toFixed(1)}</em>${p.yc ? '<u></u>' : ''}</span><b class="ell">${esc(p.sn)}</b><span class="sb-pc"><i style="width:${c}%;background:${UI.condCol(c)}"></i></span><small>${UI.POS_TR[code] || ''}</small></button>`; };
    const bcard = ([p, st]) => { const P = Game.P(p.id); const c = Math.round(p.cond); const sh = P ? Math.round(P.sharp || 70) : 70; const mo = P ? P.morale : 60;
      return `<button class="sb-b${pick === p.id && oP ? ' on' : ''}" data-i="${p.id}" ${!oP ? 'data-pre="1"' : ''}>${P ? UI.faceO(P, 40, oCode || p.pos, true) : ''}<span class="grow" style="min-width:0"><span class="row" style="gap:6px">${posB(p.pos)}<b class="ell">${esc(p.sn)}</b></span>
      <span class="sb-bm"><span class="mu xs">${oP ? 'Bu rolde' : 'Yetenek'}</span>${UI.starsH(st)}</span></span><span class="sb-st"><span><i>Kond.</i><b class="${c < 65 ? 'neg' : c < 80 ? 'warn' : ''}">%${c}</b></span><span><i>Keskinlik</i><b class="${sh < 60 ? 'warn' : ''}">%${sh}</b></span><span><i>Moral</i><b class="${mo < 38 ? 'warn' : ''}">${UI.moodTxt(mo)}</b></span></span></button>`; };
    let cmp = '';
    if (oP && pick) { const n = bench.find(p => p.id === pick); const nF = n && Game.P(n.id);
      if (n && oF && nF) { const ks = keyA(oCode);
        const row = k => { const a = oF.a[k] || 0, b2 = nF.a[k] || 0; return `<div class="sb-r"><b class="${a > b2 ? 'up' : ''}">${a}</b><div><small>${esc(AN[k] || k)}</small><span class="sb-rb"><i style="width:${a / 20 * 100}%"></i><i class="n" style="width:${b2 / 20 * 100}%"></i></span></div><b class="${b2 > a ? 'up' : ''}">${b2}</b></div>`; };
        cmp = `<div class="sb-cmp"><div class="sb-ch"><div>${UI.face(oF, 48)}<span><b class="ell">${esc(oP.sn)}</b><span class="mu xs">Çıkan · %${Math.round(oP.cond)} · ${liveRating(oP, t, o).toFixed(1)}</span>${UI.starsH(Game.roleStars(oF, oRole, oCode))}</span></div><span class="sb-arw">${ic('swap')}</span><div class="r"><span><b class="ell">${esc(n.sn)}</b><span class="mu xs">Giren · %${Math.round(n.cond)}</span>${UI.starsH(fitSt(n))}</span>${UI.face(nF, 48)}</div></div>
          <div class="sb-rs">${ks.map(row).join('')}</div>
          <div class="row" style="gap:8px"><button class="btn grow" data-q="1" ${t.subsLeft - Q.length <= 1 || Q.length >= 2 ? 'disabled' : ''} title="Bu değişikliği sıraya al, bir sonrakini seç">Sıraya ekle</button><button class="btn pri grow" data-go="1" ${t.subsLeft - Q.length <= 0 ? 'disabled' : ''}>${ic('swap')} ${Q.length ? `${Q.length + 1} değişikliği yap` : `${esc(n.sn)} oyuna girsin`}</button></div></div>`; } }
    if (!cmp) cmp = `<div class="sb-cmp ph"><b>Karşılaştırma</b><span class="mu sm">${oP ? 'Sağdan yerine girecek oyuncuyu seç.' : 'Sahadan çıkacak oyuncuya dokun; giren ve çıkanın özellikleri burada yan yana görünür.'}</span></div>`;
    const qH = Q.length ? `<div class="sb-q"><span class="lab">Sırada</span>${Q.map(([a2, b2], k) => `<span class="sb-qi">${esc((on.find(p => p.id === a2) || {}).sn || '')} → ${esc((t.bench.find(p => p.id === b2) || {}).sn || '')}<button data-qx="${k}" aria-label="Sıradan çıkar">${ic('x')}</button></span>`).join('')}<button class="btn sm pri" data-qgo="1">Sıradakileri yap (${Q.length})</button></div>` : '';
    const pn = UI.sheet(`<div class="sb"><div class="sb-hd"><div><h2>Oyuncu değişikliği</h2><div class="mu sm">${m.minute()}. dakika · ${esc(m.scoreTxt())}</div></div><span class="pill">${t.subsLeft - Q.length} hak</span></div>${qH}
      <div class="sb-body"><div class="sb-l"><div class="sb-pitch">${pitchLinesV()}${on.map(chip).join('')}</div>
        <p class="mu xs sb-tip">${swapA ? 'Yer değiştireceği oyuncuya dokun.' : oP ? `<b>${esc(oP.sn)}</b> çıkacak (${esc(UI.POS_TR[oCode] || '')}${rn ? ' · ' + esc(rn) : ''}). Sağdan yerine gireni seç.` : 'Çıkacak oyuncuya dokun. İki oyuncunun yerini değiştirmek için oyuncuyu seçip <b>Yer değiştir</b>’e bas.'}</p>
        ${oP ? `<div class="row" style="gap:8px;justify-content:center"><button class="btn sm" data-sw="1">${ic('swap')} ${swapA ? 'Vazgeç' : 'Yer değiştir'}</button><button class="btn sm" data-ins="1">Talimat ver</button></div>` : ''}</div>
      <div class="sb-r0"><h3>${oP ? `${esc(UI.POS_TR[oCode] || '')} için yedekler` : 'Yedekler'}</h3><div class="sb-bl">${bl.map(bcard).join('') || '<div class="empty sm">Yedek kalmadı.</div>'}</div>${cmp}</div></div>
      <div class="sb-ft"><button class="btn pri" data-x="close">${Q.length ? `Sıradakileri yap ve maça dön` : 'Maça dön'}</button></div></div>`);
    pn.classList.add('wide');
    pn.querySelectorAll('[data-o]').forEach(b => b.onclick = () => { const id = +b.dataset.o;
      if (swapA && swapA !== id) { m.swapPos(x.side, swapA, id); swapA = null; out = null; pick = null; drawPane(true); return draw(); }
      out = out === id ? null : id; pick = null; swapA = null; draw(); });
    pn.querySelectorAll('[data-i]').forEach(b => b.onclick = () => { if (!oP) { UI.toast('Önce sahadan çıkacak oyuncuyu seç.'); return; } pick = +b.dataset.i; draw(); });
    const runQ = () => { let n = 0; for (const [a2, b2] of Q.splice(0)) if (m.substitute(x.side, a2, b2)) n++; return n; };
    const go = pn.querySelector('[data-go]'); if (go) go.onclick = () => { const n = runQ() + (m.substitute(x.side, out, pick) ? 1 : 0); if (n) { UI.toast(n > 1 ? n + ' değişiklik yapıldı.' : 'Değişiklik yapıldı.'); out = null; pick = null; drawPane(true); drawCtl(); drawXi(true); } draw(); };
    const qb = pn.querySelector('[data-q]'); if (qb) qb.onclick = () => { Q.push([out, pick]); out = null; pick = null; draw(); };
    pn.querySelectorAll('[data-qx]').forEach(b => b.onclick = () => { Q.splice(+b.dataset.qx, 1); draw(); });
    const qg = pn.querySelector('[data-qgo]'); if (qg) qg.onclick = () => { const n = runQ(); if (n) { UI.toast(n + ' değişiklik yapıldı.'); drawPane(true); drawCtl(); drawXi(true); } out = null; pick = null; draw(); };
    const sw = pn.querySelector('[data-sw]'); if (sw) sw.onclick = () => { swapA = swapA ? null : out; draw(); };
    const ib = pn.querySelector('[data-ins]'); if (ib) ib.onclick = () => { const id = out; UI.closeSheet(); insSheet(id, true); x.resumeIns = x.resumeOnClose; };
    pn.querySelector('[data-x=close]').onclick = () => { if (Q.length) { const n = runQ(); if (n) UI.toast(n + ' değişiklik yapıldı.'); drawPane(true); drawCtl(); drawXi(true); } UI.closeSheet(); if (x.phase === 'live' && x.resumeOnClose) { x.playing = true; drawCtl(); loop(); } };
  };
  x.resumeOnClose = x.playing || !!preOut; x.playing = false; drawCtl(); draw();
}
function pitchLinesV() { return `<svg class="sb-ln" viewBox="0 0 68 105" preserveAspectRatio="none"><g fill="none" stroke="rgba(255,255,255,.22)" stroke-width=".35"><rect x="1" y="1" width="66" height="103"/><line x1="1" y1="52.5" x2="67" y2="52.5"/><circle cx="34" cy="52.5" r="9.15"/><rect x="13.85" y="1" width="40.3" height="16.5"/><rect x="13.85" y="87.5" width="40.3" height="16.5"/><rect x="24.85" y="1" width="18.3" height="5.5"/><rect x="24.85" y="98.5" width="18.3" height="5.5"/></g></svg>`; }
// ---------------- maç içi oyuncu talimatları ----------------
function insSheet(pid, keepPaused) {
  const x = M(), m = x.m, t = m.teams[x.side]; const i = t.on.findIndex(p => p.id === pid); const p = t.on[i]; if (!p) return;
  if (!keepPaused) { x.resumeIns = x.playing; x.playing = false; drawCtl(); }
  const g = E.slotGroup(p.slot), code = E.SLOT_POS[p.slot]; const sl = t.tactic.slots[i] || {}; const ins = Object.assign({}, sl.ins || {});
  const rid = sl.role || E.DEFAULT_ROLE[g]; const role = (E.ROLES[g] || []).find(r => r.id === rid) || {}; const P0 = Game.P(p.id);
  const resume = () => { UI.closeSheet(); if (x.phase === 'live' && x.resumeIns) { x.playing = true; drawCtl(); loop(); } };
  const pn = UI.sheet(`<div class="pi"><div class="pi-top">${P0 ? UI.face(P0, 56) : ''}<div class="grow" style="min-width:0"><div class="row" style="gap:8px"><span class="posb pos-${UI.posGrp(code)}">${UI.POS_TR[code]}</span><h2 class="ell" style="margin:0">${esc(p.sn)}</h2></div>
      <div class="mu sm">${esc(role.n || '')} · Kondisyon %${Math.round(p.cond)} · Puan ${liveRating(p, t, m.teams[1 - x.side]).toFixed(1)}</div></div>
      <div class="col" style="gap:6px"><button class="btn sm" data-x="sub" ${t.subsLeft <= 0 ? 'disabled' : ''}>${ic('swap')} Değiştir</button></div></div>
    <p class="mu xs" style="margin:10px 0 4px">Talimatlar anında uygulanır ve yalnızca bu maç için geçerlidir.</p>${UI.insHtml(ins, g)}
    <button class="btn club wide" style="margin-top:12px" data-x="close">Maça dön</button></div>`);
  const apply = nIns => { const slots = t.tactic.slots.slice(); slots[i] = Object.assign({}, slots[i] || {}, { ins: nIns }); m.setTactic(x.side, { slots }); UI.closeSheet(); insSheet(pid, true); };
  pn.querySelectorAll('[data-ins]').forEach(b => b.onclick = () => apply(Object.assign({}, ins, { [b.dataset.ins]: +b.dataset.v })));
  pn.querySelectorAll('[data-insb]').forEach(b => b.onclick = () => apply(UI.insToggle(ins, b.dataset.insb)));
  pn.querySelectorAll('[data-insclr]').forEach(b => b.onclick = () => apply({}));
  pn.querySelector('[data-x=sub]').onclick = () => { UI.closeSheet(); subsSheet(pid); x.resumeOnClose = x.resumeIns; };
  pn.querySelector('[data-x=close]').onclick = resume;
}
// ---------------- maç içi taktik ----------------
function tacSheet() {
  const x = M(), m = x.m, t = m.teams[x.side]; const was = x.playing; x.playing = false; drawCtl();
  UI.matchTac(x, m, x.side, () => { if (was && x.phase === 'live') { x.playing = true; drawCtl(); loop(); } });
}
// ---------------- devre arası / uzatma / maç sonu ----------------
function phaseBreak(st) {
  const x = M(), m = x.m;
  if (x.att && !x['c_' + st] && (st === 'ht' || st === 'ft')) { x['c_' + st] = 1; const hg = m.teams[0].st.goals, ag = m.teams[1].st.goals;
    const k = st === 'ht' ? (hg < ag && x.att.mood < 0.35 ? 'htBoo' : hg > ag ? 'htCheer' : '') : (hg > ag ? 'ftWin' : hg < ag ? (x.att.mood < 0.4 ? 'ftBoo' : 'ftAwayWin') : 'ftDraw');
    if (k) { x.crowdFT = Game.crowdLine(k, x); try { m.say(x.crowdFT, 'crowd'); } catch (e) {} }
    if (!x.fast) { const Sd = Crowd.Snd; Sd.whistle(st === 'ht' ? 2 : 3, true); if (/Boo/.test(k)) { crowdMood('boo'); setTimeout(() => Sd.boo(), 900); } else if (k === 'htCheer' || k === 'ftWin') { crowdMood('cheer'); setTimeout(() => { Sd.clap(4, 0.45); if (k === 'ftWin') Sd.roar(false); }, 800); } else if (k === 'ftAwayWin') { crowdMood('away'); setTimeout(() => Sd.clap(3, 0.18), 800); } else setTimeout(() => Sd.clap(2.5, 0.25), 800);
      Sd.setTension(0); Sd.riseStop(); setTimeout(() => { if (st === 'ft') Sd.stop(); else if (!(M() && M().playing)) Sd.setAmb(0.06); }, 2600); } }
  if (st === 'ht') {
    if (x.fast) { m.resumeSecondHalf(); return; }
    UI.closeSheet();
    const pn = UI.sheet(`<h2>Devre arası</h2><div class="board" style="margin:10px 0"><div class="tm">${crest(x.fx.h, 28)}<b class="ell">${esc(m.teams[0].short)}</b></div><div class="sc">${m.teams[0].st.goals}<i></i>${m.teams[1].st.goals}</div><div class="tm r"><b class="ell">${esc(m.teams[1].short)}</b>${crest(x.fx.a, 28)}</div></div>
      ${statsHtml(m).replace('class="card"', 'class="card" style="max-height:220px;overflow:auto"')}
      <div class="row wrap" style="margin-top:12px;gap:8px"><button class="btn grow" data-h="talk" ${x.talks.ht ? 'disabled' : ''}>${ic('chat')} Takım konuşması</button><button class="btn grow" data-h="subs">${ic('swap')} Değişiklik</button><button class="btn grow" data-h="tac">${ic('tactic')} Taktik</button></div>
      <button class="btn club wide" style="margin-top:10px;height:50px" data-h="go">İkinci yarıyı başlat</button>`, { lock: true });
    pn.querySelector('[data-h=talk]').onclick = () => talkSheet('ht', () => { x.talks.ht = true; drawLive(); phaseBreak('ht'); });
    pn.querySelector('[data-h=subs]').onclick = () => { subsSheet(); const pane = document.querySelector('#sheet [data-x=close]'); if (pane) pane.onclick = () => phaseBreak('ht'); };
    pn.querySelector('[data-h=tac]').onclick = () => { tacSheet(); const b = document.querySelector('#sheet [data-x=close]'); if (b) b.onclick = () => phaseBreak('ht'); };
    pn.querySelector('[data-h=go]').onclick = () => { UI.closeSheet(); m.resumeSecondHalf(); x.prev = null; x.playing = true; x.last = performance.now(); drawCtl(); loop(); };
    return;
  }
  if (st === 'etb') {
    if (x.fast) { m.resumeExtraTime(); return; }
    const pn = UI.sheet(`<h2>Uzatmalar</h2><p class="tx2">${esc(m.scoreTxt())}${m.agg ? ' · ' + esc(m.aggTxt()) : ''}. Eşitlik bozulmadı: 2×15 dakika uzatma oynanacak, ardından gerekirse penaltılar. Her takıma bir ek değişiklik hakkı verildi.</p>
      <div class="row" style="gap:8px"><button class="btn grow" data-h="subs">${ic('swap')} Değişiklik</button><button class="btn grow" data-h="tac">${ic('tactic')} Taktik</button></div><button class="btn club wide" style="margin-top:10px;height:50px" data-h="go">Uzatmaları başlat</button>`, { lock: true });
    pn.querySelector('[data-h=subs]').onclick = () => { m.resumeExtraTime(); m.state = 'etb'; m.half = 2; subsSheet(); const b = document.querySelector('#sheet [data-x=close]'); if (b) b.onclick = () => phaseBreak('etb'); };
    pn.querySelector('[data-h=tac]').onclick = () => { tacSheet(); const b = document.querySelector('#sheet [data-x=close]'); if (b) b.onclick = () => phaseBreak('etb'); };
    pn.querySelector('[data-h=go]').onclick = () => { UI.closeSheet(); if (m.state === 'etb') m.resumeExtraTime(); x.prev = null; x.playing = true; x.last = performance.now(); drawCtl(); loop(); };
    return;
  }
  // maç sonu
  x.phase = 'ft';
  if (m.pens && !x.fast) return pensShow(() => finalScreen());
  finalScreen();
}
function pensShow(done) {
  const x = M(), m = x.m, P = m.pens; const sc = [0, 0], marks = [[], []]; let i = 0;
  const ptch = document.querySelector('.ptch'); if (!ptch || !x.cv) return pensSheet(done);
  try { UI.closeSheet(); } catch (e) {}
  const tk = document.getElementById('mtick'); if (tk) tk.style.display = 'none';
  ptch.insertAdjacentHTML('beforeend', `<div class="pso" id="pso"><div class="pso-h">Penaltı atışları</div><div class="pso-r"><span class="pso-t">${crest(x.fx.h, 22)}<b>${esc(m.teams[0].short)}</b></span><span class="pso-d" id="pd0"></span><b class="pso-s" id="pss">0–0</b><span class="pso-d" id="pd1"></span><span class="pso-t r"><b>${esc(m.teams[1].short)}</b>${crest(x.fx.a, 22)}</span></div><div class="pso-n" id="psn"></div><button class="btn pri" id="psg" hidden>Devam</button></div>`);
  const t0 = m.t; const all = m.teams.flatMap(t => t.on.filter(p => !p.out));
  const gks = [m.gk(0), m.gk(1)];
  const dots = s => { const a = marks[s]; const n = Math.max(5, a.length); return Array.from({ length: n }, (_, k) => `<i class="${a[k] == null ? '' : a[k] ? 'ok' : 'no'}"></i>`).join(''); };
  const upd = (txt) => { document.getElementById('pss').textContent = sc[0] + '–' + sc[1]; document.getElementById('pd0').innerHTML = dots(0); document.getElementById('pd1').innerHTML = dots(1); if (txt != null) document.getElementById('psn').innerHTML = txt; };
  // diziliş: oyuncular orta yuvarlakta, kaleci kalede
  const lineUp = (kick, side) => { let k = 0; for (const p of all) { if (p === kick.p || p === gks[1 - side]) continue; if (p.slot === 'GK') { p.x = 84; p.y = p.side ? 46 : 22; continue; } p.x = 52.5 + (p.side ? 2.2 : -2.2) + ((k % 3) - 1) * 0.9; p.y = 24 + (k * 1.9) % 20; k++; p.kickT = -9; p.diveT = -9; p.fallT = -9; } };
  const play = () => {
    if (i >= P.seq.length) { upd(`<b>${esc(m.teams[P.winner].short)}</b> penaltılarla kazandı!`); const b = document.getElementById('psg'); b.hidden = false; b.onclick = () => { m.t = t0; done(); }; return; }
    const k = P.seq[i++]; const tm = m.teams[k.side]; const p = tm.on.find(q => q.id === k.pid) || tm.on[0]; const gk = gks[1 - k.side]; const kick = { p };
    lineUp(kick, k.side); upd(`${esc(k.sn)} topun başında`);
    const b = m.ball; b.owner = null; b.flight = null; b.x = 94; b.y = 34; b.z = 0; gk.x = 104.6; gk.y = 34; gk.diveT = -9;
    const side = Math.random() < 0.5 ? -1 : 1, gkSide = k.ok ? -side : (Math.random() < 0.6 ? side : -side), saved = !k.ok && gkSide === side;
    const tgt = k.ok ? [105.6, 34 + side * (1.6 + Math.random() * 1.6), 0.4 + Math.random() * 1.6] : saved ? [104.4, 34 + side * 2.3, 0.6] : [106.5, 34 + side * (4.4 + Math.random() * 1.5), Math.random() < 0.5 ? 2.9 : 0.3];
    const T0 = performance.now(); let kicked = false;
    const fr = () => { if (M() !== x) return; const e = (performance.now() - T0) / 1000; m.t = t0 + 100 + i * 10 + e;
      if (e < 1.6) { const u = Math.min(1, e / 1.4); p.x = 89 + u * 4.4; p.y = 31.2 + u * 2.6; }
      else { if (!kicked) { kicked = true; p.kickT = m.t; gk.diveT = m.t + 0.05; } const f = Math.min(1, (e - 1.6) / 0.42);
        b.x = 94 + (tgt[0] - 94) * f; b.y = 34 + (tgt[1] - 34) * f; b.z = tgt[2] * Math.sin(f * Math.PI * 0.5) * (saved ? 1 : 1);
        gk.y = 34 + gkSide * Math.min(2.6, (e - 1.65) * 7); if (saved && f >= 1) { b.x = 101 - (e - 2.05) * 4; b.y = 34 + side * (3 + (e - 2.05) * 6); b.z = 0; }
        if (e > 2.05 && !k.done) { k.done = true; if (k.ok) sc[k.side]++; marks[k.side].push(!!k.ok); upd(`${esc(k.sn)}: <b class="${k.ok ? 'ok' : 'no'}">${k.ok ? 'Gol' : saved ? 'Kaleci kurtardı' : 'Kaçırdı'}</b>`); try { crowdMood(k.ok === (k.side === x.side) ? 'cheer' : 'boo'); } catch (er) {} } }
      x.prev = null; paint(1);
      if (e < 3.4) requestAnimationFrame(fr); else play(); };
    requestAnimationFrame(fr);
  };
  upd('Atışlar başlıyor'); setTimeout(play, 700);
}
function pensSheet(done) {
  const x = M(), m = x.m, p = m.pens; let i = 0;
  const pn = UI.sheet(`<h2>Penaltı atışları</h2><div class="board" style="margin:12px 0"><div class="tm">${crest(x.fx.h, 28)}<b class="ell">${esc(m.teams[0].short)}</b></div><div class="sc" id="pss">0<i></i>0</div><div class="tm r"><b class="ell">${esc(m.teams[1].short)}</b>${crest(x.fx.a, 28)}</div></div><div class="card flat list" id="psl"></div><button class="btn pri wide" style="margin-top:12px" id="psg" disabled>Devam</button>`, { lock: true });
  const sc = [0, 0];
  const tick = () => { if (i >= p.seq.length) { pn.querySelector('#psg').disabled = false; return; } const k = p.seq[i++]; if (k.ok) sc[k.side]++;
    pn.querySelector('#pss').innerHTML = `${sc[0]}<i></i>${sc[1]}`; pn.querySelector('#psl').insertAdjacentHTML('afterbegin', `<div class="li" style="${k.side ? 'flex-direction:row-reverse;text-align:right' : ''}"><b style="color:${k.ok ? 'var(--win)' : 'var(--loss)'}">${k.ok ? 'Gol' : 'Kaçtı'}</b><span class="grow">${esc(k.sn)}</span></div>`); setTimeout(tick, 900); };
  setTimeout(tick, 600);
  pn.querySelector('#psg').onclick = () => { UI.closeSheet(); done(); };
}
// ---------------- maç sonu: kadro kağıdı ----------------
const SB = () => (window.Engine || G2()).SLOT_BASE; function G2() { return window.Engine || {}; }
function plOf(m, side, id) { const t = m.teams[side]; return t.on.concat(t.bench).find(q => q.id === id); }
function grpOf(slot) { const pos = (window.Engine && Engine.SLOT_POS[slot]) || 'CM'; return pos === 'GK' ? 0 : /CB|LB|RB/.test(pos) ? 1 : /DM|CM|AM|LM|RM/.test(pos) ? 2 : 3; }
function slotOrder(slot) { const b = (window.Engine && Engine.SLOT_BASE[slot]) || [50, 34]; return grpOf(slot) * 1000 + (grpOf(slot) === 2 ? Math.round(b[0] / 8) * 100 : 0) + b[1]; }
function rowHtml(m, side, r, motm, subIn) {
  const p = plOf(m, side, r.id) || {}; const P = Game.P(r.id) || { id: r.id, name: p.name };
  const pos = (window.Engine && Engine.SLOT_POS[r.slot]) || P.pos;
  const ev = [];
  for (let i = 0; i < r.goals; i++) ev.push(`<span class="ev g" title="Gol">${ic('ball') || '⚽'}</span>`);
  if (r.ast) ev.push(`<span class="ev a" title="Asist">A${r.ast > 1 ? r.ast : ''}</span>`);
  if (r.red) ev.push('<span class="ev cr" title="Kırmızı kart"></span>'); else if (r.yc) ev.push('<span class="ev cy" title="Sarı kart"></span>');
  if (r.inj) ev.push(`<span class="tag inj">Sakat ${r.inj}g</span>`);
  const on = p.onAt > 0 ? Math.floor(p.onAt / 60) : null, off = p.offAt != null && !p.red ? Math.floor(p.offAt / 60) : null;
  const sub = subIn && on != null ? `<span class="sb in">${on}'</span>` : off != null ? `<span class="sb out">${off}'</span>` : '';
  const star = motm && motm[0].id === r.id;
  return `<button class="tsr${star ? ' star' : ''}" data-pid="${r.id}"><span class="num">${p.num || ''}</span>${UI.face(P, 36)}<span class="nm"><b class="ell">${esc(p.sn || P.name)}</b><span class="meta">${UI.posB(pos)}${sub}${ev.join('')}</span></span><span class="rate ${rateCls(r.rating)}">${r.rating.toFixed(1)}</span></button>`;
}
function teamSheet(m, side, rows, motm) {
  const t = m.teams[side];
  const starters = rows.filter(r => !((plOf(m, side, r.id) || {}).onAt > 0)).sort((a, b) => slotOrder(a.slot) - slotOrder(b.slot));
  const subs = rows.filter(r => (plOf(m, side, r.id) || {}).onAt > 0).sort((a, b) => plOf(m, side, a.id).onAt - plOf(m, side, b.id).onAt);
  const groups = ['Kaleci', 'Savunma', 'Orta saha', 'Hücum'];
  const avg = rows.length ? rows.reduce((s2, r) => s2 + r.rating, 0) / rows.length : 0;
  let html = `<section class="tsh" style="--tc:${t.color}"><header>${crest(side === 0 ? M().fx.h : M().fx.a, 30)}<b class="ell">${esc(t.name || t.short)}</b><span class="mu xs">${esc(t.tactic.formation)}</span><span class="avg">Ort. <b>${avg.toFixed(2)}</b></span></header>`;
  groups.forEach((g, gi) => { const rs = starters.filter(r => grpOf(r.slot) === gi); if (!rs.length) return; html += `<div class="grp">${g}</div>` + rs.map(r => rowHtml(m, side, r, motm)).join(''); });
  if (subs.length) html += `<div class="grp">Oyuna girenler</div>` + subs.map(r => rowHtml(m, side, r, motm, true)).join('');
  return html + '</section>';
}
function motmCard(m, motm) {
  if (!motm) return ''; const [r, side] = motm; const p = plOf(m, side, r.id) || {}; const P = Game.P(r.id) || { id: r.id, name: p.name };
  const pos = (window.Engine && Engine.SLOT_POS[r.slot]) || P.pos; const s2 = r.s || {};
  const st = [['Gol', r.goals], ['Asist', r.ast], ['Şut', s2.shots || 0], ['Pas', s2.pass ? `${s2.passC}/${s2.pass}` : '0'], ['Top kapma', s2.tck || 0], s2.saves ? ['Kurtarış', s2.saves] : ['Çalım', s2.drib || 0]];
  return `<div class="motm" style="--tc:${m.teams[side].color}"><div class="ph">${UI.face(P, 92)}</div><div class="bd"><div class="mu sm">Maçın oyuncusu</div><b class="nm">${esc(P.name || p.sn)}</b><div class="row" style="gap:8px;margin-top:4px">${UI.posB(pos)}<span class="mu sm">${esc(m.teams[side].short)}</span></div>
    <div class="ms">${st.map(([k, v]) => `<div><b>${v}</b><span>${k}</span></div>`).join('')}</div></div><span class="rate r-hi big">${r.rating.toFixed(1)}</span></div>`;
}
function finalScreen() {
  const x = M(), m = x.m, S = Game.S; const me = m.teams[x.side], op = m.teams[1 - x.side];
  if (!m.teams[0].on[0].rating) m.finish && m.finish();
  const res = m.result(); x.res = res;
  const all = res.players[0].map(r => [r, 0]).concat(res.players[1].map(r => [r, 1]));
  const motm = all.slice().sort((a, b) => b[0].rating - a[0].rating)[0];
  const nm = (side, id) => { const t = m.teams[side]; const p = t.on.concat(t.bench).find(q => q.id === id); return p ? p.sn : ''; };
  const goals = m.events.filter(e => e.type === 'goal');
  const win = me.st.goals > op.st.goals || (m.pens && m.pens.winner === x.side), loss = me.st.goals < op.st.goals || (m.pens && m.pens.winner !== x.side);
  app().innerHTML = `<div class="mx">
    <div class="hero" style="--oc:${Game.C(oppId()).color}"><div class="bgc"></div><div class="in">
      <div class="comp">${ic('trophy')} ${esc(Game.compName(x.fx.comp))} · Maç sonucu</div>
      <div class="vs"><div class="t">${crest(x.fx.h, 60)}<b>${esc(m.teams[0].short)}</b></div><div class="mid"><div class="big" style="font-size:46px">${m.teams[0].st.goals}–${m.teams[1].st.goals}</div><div class="d">${m.pens ? `Penaltılar ${m.pens.h}–${m.pens.a}` : m.half >= 3 ? 'Uzatmalarda' : 'Maç sonu'}${m.agg ? '<br>' + esc(m.aggTxt()) : ''}</div></div><div class="t">${crest(x.fx.a, 60)}<b>${esc(m.teams[1].short)}</b></div></div>
      ${goals.length ? `<div class="fsc">${[0, 1].map(sd => `<div class="${sd ? 'r' : ''}">${goals.filter(g => g.side === sd).map(g => `<span>${esc(g.sn)} <b>${g.min}'</b>${g.how === 'penaltı' ? ' <i>(P)</i>' : ''}</span>`).join('')}</div>`).join(`<div class="ball">${ic('ball') || ''}</div>`)}</div>` : ''}</div></div>
    ${x.att ? `<div class="crowdb ${/ıslık|yuh/i.test(x.crowdFT || '') ? 'neg' : ''}"><span>${ic('squad')}</span><div><b>${x.att.n.toLocaleString('tr-TR')} seyirci${Game.C(x.fx.h).stad ? ' · ' + esc(Game.C(x.fx.h).stad) : ''}</b><div class="sm tx2">${esc(x.crowdFT || '')}</div></div></div>` : ''}
    ${whyCard(m, x.side, win, loss)}
    ${motmCard(m, motm)}
    <div class="ts2">${[0, 1].map(s => teamSheet(m, s, res.players[s], motm)).join('')}</div>
    <div class="sec"><h2>İstatistikler</h2></div>${statsHtml(m)}
    <div class="ftbar"><button class="btn club wide" id="ftgo">${x.talks.ft ? 'Devam' : 'Soyunma odasına'}</button></div></div>`;
  window.scrollTo(0, 0);
  // canlı maç kaynaklarını bırak (iOS Safari'de canvas belleği dolunca sayfa çizilemiyor / dokunuşlar takılıyordu)
  window.onresize = null; cancelAnimationFrame(x.raf); if (x.cv) { try { x.cv.width = 0; x.cv.height = 0; } catch (e) {} x.cv = null; }
  app().querySelectorAll('.tsr[data-pid]').forEach(b => b.onclick = () => { if (UI.playerSheet) UI.playerSheet(+b.dataset.pid); });
  document.getElementById('ftgo').onclick = () => { if (!x.talks.ft) { x.talks.ft = true; talkSheet('ft', () => finish()); } else finish(); };
  if (win && !x.fast) flash('Galibiyet', '', true);
}
function finish() {
  const x = M(); if (!x) { UI.render(); return; }
  // sonuç bir kez işlenir; bir adım hata verse bile oyuncu maç ekranında kilitli kalmaz
  if (!x.applied) { x.applied = true;
    try { Game.applyResult(x.fx, x.res, true); } catch (e) { console.error('applyResult', e); }
    try { for (const r of x.res.players[x.side]) if (r.inj) { const p = Game.P(r.id); if (p) Game.mail('Sağlık ekibi', `${p.name} sakatlandı`, `${p.name} maçta sakatlandı ve yaklaşık <b>${r.inj} gün</b> sahalardan uzak kalacak.`, 'med', { pid: p.id }); } } catch (e) { console.error(e); } }
  let wk = null; try { wk = weekData(x); } catch (e) { console.error('weekData', e); }
  let post = null; try { if (Game.S.club && Game.makePress && Game.pressSummary) post = Game.makePress('post', x.fx, Game.pressSummary(x.fx, x.m, x.side)); } catch (e) { post = null; }
  window.onresize = null; cancelAnimationFrame(x.raf); UI.match = null; UI.stack = []; UI.view = 'home'; try { Crowd.Snd.stop(); } catch (e) {}
  try { UI.closeSheet(); } catch (e) {}
  try { UI.autosave(); } catch (e) {}
  window.scrollTo(0, 0);
  try { if (post && post.qs && post.qs.length) { UI.pressRoom(post, () => { UI.autosave(); UI.render(); if (wk) weekSheet(wk); }); return; } } catch (e) { console.error('pressRoom', e); }
  UI.render(); if (wk) weekSheet(wk);
}
// maç sonrası hafta özeti: sonuç, puan durumu değişimi, ligdeki diğer sonuçlar, sakat/cezalılar, sıradaki maç
function weekData(x) {
  const S = Game.S, fx = x.fx, me = x.side, m = x.m; const lg = Game.C(S.club).lg; const tb = Game.table(lg); const pos1 = tb.findIndex(r => r.id === S.club) + 1;
  const gf = m.teams[me].st.goals, ga = m.teams[1 - me].st.goals;
  const others = (Game.matchesOn(fx.d) || []).filter(f => f.comp === fx.comp && f.hg != null && f.h !== S.club && f.a !== S.club).slice(0, 8);
  const sq = Game.squad(S.club); const out = sq.filter(p => p.inj || p.ban);
  return { fx, gf, ga, opp: me === 0 ? fx.a : fx.h, pos0: x.pos0, pos1, lgTable: fx.comp === lg, others, out, pens: m.pens };
}
function weekSheet(w) {
  const S = Game.S; const nx = Game.nextUserMatch(); const res = w.gf > w.ga ? ['G', 'Galibiyet'] : w.gf < w.ga ? ['M', 'Mağlubiyet'] : ['B', 'Beraberlik'];
  const d = w.pos0 && w.pos1 && w.lgTable ? w.pos0 - w.pos1 : 0; const C = UI.crest;
  const pn = UI.sheet(`<div class="wk"><div class="lab">Hafta özeti</div><h2 style="margin:4px 0 12px">${res[1]} · ${UI.esc(Game.C(w.opp).name)} ${w.gf}–${w.ga}</h2>
    <div class="wk-k">${w.lgTable ? `<div><span class="lab">Sıralama</span><b>${w.pos1}.</b><em class="${d > 0 ? 'up' : d < 0 ? 'dn' : ''}">${d > 0 ? '▲ ' + d : d < 0 ? '▼ ' + -d : w.pos0 ? 'değişmedi' : 'ilk hafta'}</em></div>` : ''}<div><span class="lab">Yönetim güveni</span><b>${Math.round(S.board.conf)}</b></div><div><span class="lab">Takım morali</span><b>${Math.round(Game.teamMorale())}</b></div></div>
    ${w.others.length ? `<div class="lab" style="margin:16px 0 6px">Diğer sonuçlar</div><div class="wk-r">${w.others.map(f => `<div>${C(f.h, 16)}<span class="ell">${UI.esc(Game.C(f.h).name)}</span><b>${f.hg}–${f.ag}</b><span class="ell r">${UI.esc(Game.C(f.a).name)}</span>${C(f.a, 16)}</div>`).join('')}</div>` : ''}
    ${w.out.length ? `<div class="lab" style="margin:16px 0 6px">Oynayamayacaklar</div><div class="wk-o">${w.out.map(p => `<span>${UI.posB(p.pos)} ${UI.esc(p.name)} <i class="${p.ban ? 'warn' : 'neg'}">${p.ban ? 'Cezalı' : p.inj + ' gün'}</i></span>`).join('')}</div>` : ''}
    ${nx ? `<div class="lab" style="margin:16px 0 6px">Sıradaki maç</div><div class="wk-n">${C(nx.h === S.club ? nx.a : nx.h, 28)}<span class="grow"><b>${UI.esc(Game.C(nx.h === S.club ? nx.a : nx.h).name)}</b> <span class="mu">(${nx.h === S.club ? 'İç saha' : 'Deplasman'})</span><div class="mu xs">${UI.esc(Game.compName(nx.comp))} · ${Game.fmtDate(nx.d, true)}</div></span></div>` : ''}
    <button class="btn pri wide" style="margin-top:18px;height:44px" data-space data-x="ok">Tamam</button></div>`);
  pn.querySelector('[data-x=ok]').onclick = () => UI.closeSheet();
}
function skipToEnd(asst) {
  const x = M(), m = x.m; x.fast = true; x.playing = false; if (asst) m.teams[x.side].assist = true;
  UI.toast('Maç sonuçlanıyor…', 1200);
  setTimeout(() => { m.runToEnd(); x.prev = null; updHud(); phaseBreak('ft'); }, 30);
}
// taktik ekranından maça dönüş
const _cont = null;
const oldRender = UI.render;
UI.render = function () {
  if (UI._resumeMatch && !UI.match) {
    oldRender();
    document.querySelectorAll('.btn-go, .dgo').forEach(b0 => { const btn = b0.cloneNode(false); btn.removeAttribute('data-act'); b0.replaceWith(btn); btn.textContent = 'Maça dön'; btn.classList.add('match'); btn.onclick = e => { e.stopPropagation(); e.preventDefault(); const r = UI._resumeMatch; if (!r) return; UI._resumeMatch = null; UI.match = r; r.preTab = r.preTabKeep || 'xi'; r.preTabKeep = null; drawPre(); }; });
    return;
  }
  return oldRender();
};
})();
