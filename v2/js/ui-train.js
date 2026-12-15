// Antrenman ekranı: haftalık takvim, seans seçimi, hazır programlar, bireysel antrenman, gelişim raporu
(function () {
const { esc, crest, face, posB, ovr, ptl, bar, shortD, clamp } = UI; const ic = UI.ic;
const CIC = {
  fiz: 'M13 2 4 14h7l-1 8 9-12h-7z',
  tek: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 7.5l3.8 2.8-1.4 4.4H9.6l-1.4-4.4z',
  tak: 'M4 5h16v14H4zM7.5 9l3 3M10.5 9l-3 3M14 15.5a2 2 0 1 0 0-.01M14 9.5c2.4 0 3.6 1.6 3 3.6',
  mac: 'M6 21V4M6 4h11l-2.5 4 2.5 4H6',
  sos: 'M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM3 20c0-3.5 2.7-6 6-6s6 2.5 6 6M16.5 11a2.5 2.5 0 1 0 0-5M18 14c2 .6 3.3 2.6 3.3 5',
  dinl: 'M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z',
};
const cic = (c, s) => `<svg class="tr-ic" viewBox="0 0 24 24" width="${s || 14}" height="${s || 14}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="${CIC[c]}"/></svg>`;
const FAMN = { form: 'Diziliş uyumu', poss: 'Topla oyun uyumu', press: 'Pres uyumu', sp: 'Duran top uyumu' };
let wOff = 0;

function tags(x) {
  const t = [];
  if (x.a) for (const k of Object.keys(x.a).sort((a, b) => x.a[b] - x.a[a]).slice(0, 3)) t.push(DB.LABEL[k] || k);
  if (x.f) for (const k in x.f) t.push(FAMN[k]);
  if (x.mor) t.push('Moral');
  if (x.harm) t.push('Takım uyumu');
  if (x.prep) t.push('Maç avantajı');
  if (x.load < 0) t.push('Kondisyon toparlar');
  return t;
}
// seansın etkisi ve bedeli — sade Türkçe
const FAMS = { form: 'diziliş', poss: 'topla oyun', press: 'pres', sp: 'duran top' };
const loadW = l => l >= 3 ? 'Ağır' : l >= 2 ? 'Orta' : l > 0 ? 'Hafif' : '';
function sEff(x) {
  const r = [];
  if (x.a) { const ks = Object.keys(x.a).sort((a, b) => x.a[b] - x.a[a]).slice(0, 3).map(k => DB.LABEL[k] || k); r.push((x.gk ? 'Kalecilerde ' : '') + ks.join(', ') + ' gelişir'); }
  if (x.f) r.push(Object.keys(x.f).sort((a, b) => x.f[b] - x.f[a]).map(k => FAMS[k]).join(', ') + ' uyumu artar');
  if (x.prep) r.push('maça 3 gün ve daha az kala yapılırsa maçta küçük avantaj');
  if (x.mor) r.push(x.mor >= 1 ? 'moral belirgin artar' : 'moral biraz artar');
  if (x.harm) r.push('takım içi uyum artar');
  if (x.load < 0) r.push(x.load <= -3 ? 'kondisyon hızla toparlanır' : x.load <= -2 ? 'kondisyon daha hızlı toparlanır' : 'kondisyon biraz toparlanır');
  const t = r.join(' · '); return t.charAt(0).toUpperCase() + t.slice(1);
}
function sCost(x) {
  const r = [];
  if (x.load > 0) r.push(`${loadW(x.load)} yük: kondisyon ${x.load >= 3 ? 'belirgin' : x.load >= 2 ? 'orta düzeyde' : 'az'} düşer${x.load >= 2 ? '; aynı güne başka yüklü seans konursa sakatlık riski doğar' : ''}`);
  else r.push(x.load < 0 ? 'Yorgunluk yok' : 'Yorgunluk yaratmaz');
  if (!x.a && !x.f && !x.prep) r.push('gelişime katkısı yok');
  else if (x.load <= -1) r.push('o seansta gelişim yok');
  return r.join(' · ');
}
const sShort = x => x.a ? Object.keys(x.a).sort((a, b) => x.a[b] - x.a[a]).slice(0, 2).map(k => DB.LABEL[k] || k).join(', ') : x.f ? Object.keys(x.f).sort((a, b) => x.f[b] - x.f[a]).slice(0, 2).map(k => FAMS[k]).join(', ') + ' uyumu' : x.prep ? 'Rakibe hazırlık' : x.mor ? 'Moral' : x.load < 0 ? 'Toparlar' : '';
const effBox = x => `<span class="tr-ec"><span><i class="ef">Etkisi</i>${esc(sEff(x))}</span><span><i class="co">Bedeli</i>${esc(sCost(x))}</span></span>`;
UI.trEff = sEff; UI.trCost = sCost;
const loadPips = l => l > 0 ? `<span class="tr-pips" title="Yük">${[1, 2, 3, 4].map(i => `<i class="${l >= i - 0.25 ? 'on' : ''}"></i>`).join('')}<em>${loadW(l)} yük</em></span>` : `<span class="tr-pips rec">${l < 0 ? 'Toparlar' : 'Yük yok'}</span>`;

function matchChip(m, small) {
  const S = Game.S; const home = m.h === S.club; const opp = home ? m.a : m.h; const oc = Game.C(opp);
  return `<span class="tr-mc${small ? ' s' : ''}">${crest(opp, small ? 16 : 20)}<span class="ell">${esc(oc ? oc.name : '')}</span><i>${home ? 'İç saha' : 'Deplasman'}</i></span>`;
}

function calView() {
  const S = Game.S, t = Game.trainInit();
  const today = S.date, ws0 = Game.weekStart(today), ws = Game.addDays(ws0, wOff * 7), we = Game.addDays(ws, 6);
  const days = [0, 1, 2, 3, 4, 5, 6].map(i => { const d = Game.addDays(ws, i); return { d, i, p: Game.dayPlan(d), past: d < today, today: d === today }; });
  const lbl = wOff === 0 ? 'Bu hafta' : wOff === 1 ? 'Gelecek hafta' : wOff === -1 ? 'Geçen hafta' : (wOff > 0 ? wOff + ' hafta sonra' : -wOff + ' hafta önce');
  const plan = Game.TR_PLANS.find(p => p.k === t.plan);
  let h = `<div class="tr-top">
    <div class="tr-nav"><button class="tr-ar" data-act="trwk" data-v="${wOff - 1}" aria-label="Önceki hafta">‹</button><div><b>${shortD(ws)} – ${shortD(we)}</b><span class="mu xs">${lbl}</span></div><button class="tr-ar" data-act="trwk" data-v="${wOff + 1}" aria-label="Sonraki hafta">›</button>${wOff ? `<button class="btn sm ghost" data-act="trwk" data-v="0">Bugüne dön</button>` : ''}</div>
    <div class="tr-tools"><span class="mu xs">Varsayılan hafta: <b class="tx2">${plan ? plan.n : 'Özel program'}</b></span><button class="btn sm" data-act="trplan">Hazır programlar</button><button class="tr-tg ${t.ma ? 'on' : ''}" data-act="trma" title="Maçtan önceki gün rakip hazırlığı, sonraki gün toparlanma otomatik planlanır"><i></i>Maça göre otomatik ayarla</button></div>
  </div>`;
  // 6 haftalık şerit
  const sw0 = Game.addDays(ws0, -7);
  h += `<div class="tr-strip">${[0, 1, 2, 3, 4, 5].map(w => { const s = Game.addDays(sw0, w * 7); const off = w - 1;
    return `<button class="tr-sw ${off === wOff ? 'on' : ''}" data-act="trwk" data-v="${off}"><span class="xs mu">${shortD(s)}</span><span class="tr-sd">${[0, 1, 2, 3, 4, 5, 6].map(i => { const d = Game.addDays(s, i); const p = Game.dayPlan(d); const l = Game.dayLoad(p.s); return `<i class="${p.match ? 'm' : ''} ${d === today ? 't' : ''}" style="background:${p.match ? 'var(--gold)' : Game.loadCol(l)}"></i>`; }).join('')}</span></button>`; }).join('')}</div>`;
  // takvim ızgarası
  h += `<div class="tr-gw"><div class="tr-g">`;
  h += `<div class="tr-c lab"></div>` + days.map(x => `<div class="tr-c tr-dh ${x.today ? 'today' : ''} ${x.past ? 'past' : ''} ${x.p.match ? 'md' : ''}"><div class="row" style="gap:6px"><span class="tr-dn">${Game.TR_DAYS3[x.i]}</span><b class="num">${+x.d.slice(8)}</b>${x.today ? '<span class="tr-now">Bugün</span>' : ''}${!x.past && !x.p.match && !x.p.auto ? '<span class="tr-ed" title="Elle düzenlendi"></span>' : ''}</div>${x.p.match ? matchChip(x.p.match, true) : `<span class="xs mu">${x.past ? 'Tamamlandı' : x.p.auto ? 'Program' : 'Özel gün'}</span>`}</div>`).join('');
  for (let si = 0; si < 3; si++) {
    h += `<div class="tr-c lab"><span>${Game.TR_SLOTS[si]}</span></div>`;
    h += days.map(x => {
      const k = x.p.s[si]; const s = Game.TR_SB[k];
      if (k === 'match') { const m = x.p.match; const home = m.h === Game.S.club; const opp = Game.C(home ? m.a : m.h);
        return `<div class="tr-c"><div class="tr-s tr-match">${crest(home ? m.a : m.h, 26)}<span class="grow"><b class="ell">${esc(opp ? opp.name : '')}</b><span class="xs">${esc(Game.compName(m.comp))}</span></span>${m.hg != null ? `<b class="num">${home ? m.hg + '-' + m.ag : m.ag + '-' + m.hg}</b>` : ''}</div></div>`; }
      if (!s) return `<div class="tr-c"></div>`;
      const cat = Game.TR_CAT[s.c];
      return `<div class="tr-c"><button class="tr-s" style="--cc:${cat.c}" ${x.past ? 'disabled' : `data-act="trpick" data-d="${x.d}" data-i="${si}"`} title="${esc(sEff(s) + ' — ' + sCost(s))}"><span class="tr-sh">${cic(s.c)}<span class="xs">${cat.n}</span></span><b>${s.n}</b><span class="tr-se">${esc(sShort(s))}</span>${loadPips(s.load)}</button></div>`;
    }).join('');
  }
  h += `<div class="tr-c lab"><span>Günlük yük</span></div>` + days.map(x => { const l = Game.dayLoad(x.p.s); return `<div class="tr-c tr-ld"><span class="tr-lb"><i style="width:${clamp((l + 3) / 13 * 100, 4, 100)}%;background:${Game.loadCol(l)}"></i></span><span class="xs" style="color:${Game.loadCol(l)}">${Game.loadTxt(l)}</span></div>`; }).join('');
  h += `</div></div>`;
  h += `<div class="tr-leg">${Object.entries(Game.TR_CAT).map(([k, c]) => `<span style="--cc:${c.c}">${cic(k, 12)}${c.n}</span>`).join('')}<span class="mu xs grow" style="text-align:right">Bir seansa dokunup değiştir. Geçmiş günler kilitlidir.</span></div>`;
  // etkiler + uyum
  const e = Game.weekEffect(ws), fam = Game.familiarity();
  const lv = (v, lo, hi) => v >= hi ? ['Yüksek', 'var(--win)'] : v >= lo ? ['Orta', 'var(--warn)'] : ['Düşük', 'var(--mu)'];
  const eff = [
    ['Fiziksel gelişim', e.fiz / 8, lv(e.fiz, 3, 6)], ['Teknik gelişim', e.tek / 8, lv(e.tek, 3, 6)],
    ['Taktik uyum kazancı', e.tak / 0.075, lv(e.tak, 0.025, 0.05)], ['Duran top', e.sp / 3, lv(e.sp, 1, 2)],
    ['Moral ve kaynaşma', e.mor / 4, lv(e.mor, 1, 2.5)],
  ];
  const avgL = e.load / 7, injP = Math.round((1 - Math.pow(1 - Math.min(0.9, e.inj / 25), 25)) * 1000) / 10;
  const fat = avgL >= 6 ? ['Yüksek', 'var(--loss)'] : avgL >= 3.5 ? ['Orta', 'var(--warn)'] : ['Düşük', 'var(--win)'];
  const injL = injP >= 25 ? ['Yüksek', 'var(--loss)'] : injP >= 10 ? ['Orta', 'var(--warn)'] : ['Düşük', 'var(--win)'];
  const sq = Game.squad(S.club); const avgC = Math.round(sq.reduce((s, p) => s + p.cond, 0) / Math.max(1, sq.length));
  const prepOpp = S.prepFor ? Game.C(S.prepFor) : null;
  const row = (n, v, [tx, col]) => `<div class="tr-ef"><span class="sm">${n}</span><span class="tr-eb"><i style="width:${clamp(v * 100, 3, 100)}%;background:${col}"></i></span><b class="xs" style="color:${col}">${tx}</b></div>`;
  h += `<div class="tr-two">
    <div class="card"><h3>Bu haftanın beklenen etkisi</h3><p class="mu xs" style="margin:4px 0 10px">Etkiler küçük ama birikir: aynı alanı haftalarca çalışmak o özelliklerin gelişme şansını artırır.</p>
      ${eff.map(([n, v, l]) => row(n, v, l)).join('')}${row('Yorgunluk', avgL / 8, fat)}${(() => { const hv = days.map(x => ({ x, l: Game.dayLoad(x.p.s) })).filter(o => o.l > 4 && !o.x.past);
      const why = hv.length ? `Riskli gün${hv.length > 1 ? 'ler' : ''}: ${hv.map(o => Game.TR_DAYS[o.x.i] + ' (' + Game.loadTxt(o.l).toLowerCase() + ')').join(', ')}. Günlük yük “orta”yı aşınca risk başlar; o güne toparlanma koymak riski düşürür.` : 'Hiçbir günün yükü sınırı aşmıyor. Sakatlık riski yalnızca maçlardan gelir.';
      const seg = Math.round(clamp(injP / 40, 0, 1) * 10);
      return `<div class="tr-risk"><div class="row"><span class="sm grow">Sakatlık riski (bu hafta, kadroda en az bir sakatlık)</span><b class="num" style="color:${injL[1]}">%${injP}</b></div><span class="seg10">${[...Array(10)].map((_, i) => `<i class="${i < seg ? (seg >= 7 ? 'n' : seg >= 3 ? 'w' : 'o') : ''}"></i>`).join('')}</span><p class="mu xs">${why}</p></div>`; })()}
      ${e.prep ? `<p class="xs" style="margin:10px 0 0;color:var(--goldT,var(--gold))">Rakip hazırlığı planlandı: maçta küçük bir avantaj sağlar.</p>` : ''}</div>
    <div class="card"><h3>Takımın durumu</h3>
      ${[['Diziliş', fam.form], ['Topla oyun', fam.poss], ['Pres ve savunma', fam.press], ['Duran toplar', fam.sp], ['Takım uyumu', (S.harmony || 60) / 100]].map(([n, v]) => `<div class="tr-ef"><span class="sm">${n}</span><span class="tr-eb"><i style="width:${v * 100}%;background:${v > 0.8 ? 'var(--win)' : v > 0.6 ? 'var(--warn)' : 'var(--loss)'}"></i></span><b class="num sm">%${Math.round(v * 100)}</b></div>`).join('')}
      <div class="tr-kp"><div><span class="mu xs">Ortalama kondisyon</span><b class="num" style="color:${UI.condCol(avgC)}">%${avgC}</b></div><div><span class="mu xs">Gelişim temposu</span><b class="num">${Math.round((Game.trainDevFac() - 1) * 100) >= 0 ? '+' : ''}${Math.round((Game.trainDevFac() - 1) * 100)}%</b></div><div><span class="mu xs">Rakip hazırlığı</span><b class="sm">${prepOpp ? esc(prepOpp.name) : 'Yok'}</b></div></div></div>
  </div>`;
  return h;
}

function libView() {
  let h = `<div class="card"><h3>Antrenman nasıl çalışır?</h3><div class="tr-how">
    <p><b>Takvim.</b> Her gün sabah, öğleden sonra ve akşam olmak üzere üç seans var. Maç günleri takvimde görünür; maçtan önceki gün rakip hazırlığı, sonraki gün toparlanma otomatik planlanır (istersen kapatabilirsin).</p>
    <p><b>Yük.</b> Fiziksel ve taktik seanslar yük getirir. Günlük yük arttıkça kondisyon daha yavaş toparlanır ve sakatlık riski yükselir. Toparlanma ve dinlenme kondisyonu hızlandırır.</p>
    <p><b>Gelişim.</b> Seanslar çalıştırdığı özellikleri oyuncuların hanesine yazar. Genç oyuncular gelişirken artış bu özelliklere yönelir; haftalarca aynı alanı çalışmak potansiyel sınırı içinde küçük ek artışlar getirebilir. Gelişim seansı sayısı genel gelişim temposunu da hafifçe etkiler.</p>
    <p><b>Uyum.</b> Taktik seanslar diziliş, topla oyun, pres ve duran top uyumunu artırır; çalışılmayan uyum zamanla hafifçe düşer.</p></div></div>`;
  for (const [ck, c] of Object.entries(Game.TR_CAT)) {
    const ls = Game.TR_SESS.filter(s => s.c === ck); if (!ls.length) continue;
    h += `<div class="sec"><h2 style="display:flex;align-items:center;gap:8px;color:${c.c}">${cic(ck, 18)}<span style="color:var(--tx)">${c.n}</span></h2></div><div class="tr-lib">${ls.map(s => `<div class="tr-li" style="--cc:${c.c}"><div class="row"><b class="grow">${s.n}</b>${loadPips(s.load)}</div><p class="mu xs">${s.d}</p>${effBox(s)}</div>`).join('')}</div>`;
  }
  return h;
}

// ---------------- bireysel antrenman ----------------
const IGRP = [['Kaleciler', p => p.pos === 'GK'], ['Savunma', p => /CB|LB|RB/.test(p.pos)], ['Orta saha', p => /DM|CM|AM|LM|RM/.test(p.pos)], ['Hücum', p => /LW|RW|ST/.test(p.pos)]];
// yardımcının gözünden uygunluk: zayıf yardımcı yanlış değerlendirir (oyuncu/odak başına sabit sapma)
function seenSuit(p, fk) {
  const tru = Game.indSuit(p, fk); if (!fk || fk === 'none') return tru;
  const hit = Game.asstHit('ind'); const k = Game.IND_FOCUS.findIndex(f => f.k === fk);
  const h = Math.sin((p.id % 9973) * 12.9898 + k * 78.233) * 43758.5453; const n = (h - Math.floor(h)) * 2 - 1;
  const rel = clamp(tru.rel + n * (1 - hit) * 0.55, 0, 1);
  return rel >= 0.9 ? { rel, t: 'Çok uygun', c: 'var(--win)' } : rel >= 0.75 ? { rel, t: 'Uygun', c: '#A6D66B' } : rel >= 0.58 ? { rel, t: 'Az verimli', c: 'var(--warn)' } : { rel, t: 'Verimsiz', c: 'var(--loss)' };
}
UI.indSeen = seenSuit;
const fName = k => (Game.IND_FOCUS.find(f => f.k === (k || 'none')) || Game.IND_FOCUS[0]).n;
const iName = k => Game.IND_INT[k || 'norm'].n;
function trend(p) { const v = (p.devLog || []).filter(x => x.d >= Game.addDays(Game.S.date, -90)).reduce((s, x) => s + x.v, 0); return `<b class="num xs" style="color:${v > 0 ? 'var(--win)' : v < 0 ? 'var(--loss)' : 'var(--mu)'}">${v > 0 ? '+' : ''}${v}</b>`; }
function asstPanel() {
  const S = Game.S, t = Game.trainInit(), dg = t.deleg || {}; const st = (S.staff || {}).asst;
  const [vt, vc, vd] = Game.asstVerdict('ind'); const [tvt, tvc] = Game.asstVerdict('team');
  const sw = (k, on, n, d) => `<button class="it-sw ${on ? 'on' : ''}" data-act="deleg" data-k="${k}" role="switch" aria-checked="${on}"><i></i><span><b>${n}</b><span class="mu xs">${d}</span></span></button>`;
  const who = st ? `<div class="it-who">${UI.sav ? `<span class="face sf gen" style="--s:54px">${UI.sav(st)}</span>` : ''}<div><b>${esc(st.name)}</b><div class="mu xs">Yardımcı antrenör · ${st.age} yaş</div>
      <div class="it-at">${[['tac', 'Taktik bilgi'], ['yng', 'Gençlerle çalışma'], ['jud', 'Yetenek tespiti']].map(([k, n]) => `<span><i>${n}</i><b class="${UI.vcls(st.a[k])}">${st.a[k]}</b></span>`).join('')}</div></div></div>`
    : `<div class="it-who"><div><b>Yardımcı antrenörün yok</b><div class="mu xs" style="margin:4px 0 10px">Devredersen işleri deneyimsiz bir ekip üyesi yapar ve çoğu kararı isabetsiz olur.</div><button class="btn sm pri" data-act="staffFind" data-role="asst">${ic('plus')} Yardımcı antrenör bul</button></div></div>`;
  let plan = '';
  if (dg.team && t.planBy === 'asst') { const pl = Game.TR_PLANS.find(x => x.k === t.plan); plan = `<div class="it-note"><span class="mu xs">Bu haftanın takım programı</span><b>${esc(pl ? pl.n : '')}</b><span class="tx2 sm">“${esc(t.planWhy || '')}”</span></div>`; }
  return `<div class="card it-top">${who}
    <div class="it-q"><span class="mu xs">Bireysel plan isabeti</span><b style="color:${vc}">${vt}</b><span class="mu xs">${vd}</span><span class="mu xs" style="margin-top:6px">Takım programı: <b style="color:${tvc}">${tvt}</b></span></div>
    <div class="it-sws">${sw('ind', !!dg.ind, 'Bireysel programları yardımcı yönetsin', 'Her oyuncuya odak ve yoğunluk seçer, ayda bir günceller. Kilitlediğin oyunculara dokunmaz.')}${sw('team', !!dg.team, 'Haftalık takım programını yardımcı hazırlasın', 'Fikstür, form ve uyuma göre her pazartesi program seçer.')}${plan}</div></div>`;
}
const intFx = k => { const x = Game.IND_INT[k]; const pc = v => (v > 1 ? '+' : '−') + Math.round(Math.abs(v - 1) * 100) + '%';
  return x.dev === 1 ? 'Gelişim ve sakatlık riski normal; kondisyon hafif düşer.' : `Gelişim ${pc(x.dev)} · sakatlık riski ${pc(x.inj)}${x.cond >= 0.5 ? ' · kondisyon her gün belirgin düşer' : x.cond ? '' : ' · yorgunluk yok'}.`; };
UI.intFx = intFx;
function indView() {
  const S = Game.S, t = Game.trainInit(), dg = t.deleg || {};
  const sq = Game.squad(S.club);
  const [sg, fl] = UI.seg('indF', [['all', 'Tümü'], ['yng', '21 yaş ve altı'], ['bad', 'Verimsiz plan'], ['none', 'Programsız'], ['me', 'Senin yönettiğin']], 'all');
  const L = sq.filter(p => { const ind = t.ind[p.id] || {}; const su = seenSuit(p, ind.f);
    return fl === 'yng' ? Game.age(p) <= 21 : fl === 'bad' ? ind.f && ind.f !== 'none' && su.rel < 0.58 : fl === 'none' ? !ind.f || ind.f === 'none' : fl === 'me' ? ind.lock || (!dg.ind && ind.f && ind.f !== 'none') : true; });
  const withP = sq.filter(p => (t.ind[p.id] || {}).f && t.ind[p.id].f !== 'none').length;
  const good = sq.filter(p => { const f = (t.ind[p.id] || {}).f; return f && f !== 'none' && seenSuit(p, f).rel >= 0.75; }).length;
  const hi = sq.filter(p => (t.ind[p.id] || {}).i === 'high').length;
  const up = sq.filter(p => (p.devLog || []).some(x => x.d >= Game.addDays(S.date, -30) && x.v > 0)).length;
  let h = asstPanel();
  h += `<div class="kpis it-k"><div class="kpi"><div class="l">Programı olan</div><div class="v">${withP}<span class="mu sm">/${sq.length}</span></div></div><div class="kpi"><div class="l">Uygun odak</div><div class="v">${good}</div><div class="mu xs">yardımcının değerlendirmesine göre</div></div><div class="kpi"><div class="l">Yoğun programda</div><div class="v">${hi}</div><div class="mu xs">kondisyon düşer, risk artar</div></div><div class="kpi"><div class="l">Son ayda gelişen</div><div class="v">${up}</div></div></div>`;
  h += `<div class="it-leg">${['low', 'norm', 'high'].map(k => `<div><b>${Game.IND_INT[k].n}</b><span>${intFx(k)}</span></div>`).join('')}</div>`;
  h += `<div class="it-bar">${sg}<span class="grow"></span>${!dg.ind ? `<button class="btn sm" data-act="indAuto">${ic('chat')} Yardımcıya bir kez önerdir</button>` : ''}</div>`;
  for (const [gn, fn] of IGRP) {
    const ls = L.filter(fn).sort((a, b) => Game.age(a) - Game.age(b)); if (!ls.length) continue;
    h += `<div class="sec"><h2>${gn}</h2></div><div class="card flat it-list">${ls.map(p => { const ind = t.ind[p.id] || {}; const su = seenSuit(p, ind.f); const mine = ind.lock || !dg.ind;
      return `<div class="it-row"><button class="it-pl" data-pid="${p.id}">${posB(p.pos)}${face(p, 34)}<span class="grow" style="min-width:0"><b class="ell">${esc(p.name)}</b><span class="mu xs">${Game.age(p)} yaş${ind.pos ? ' · Mevki: ' + UI.POS_LONG[ind.pos] : ''}</span></span></button>
        <span class="it-ab">${ovr(p)}</span>
        <button class="it-f" data-act="indSheet" data-id="${p.id}"><i style="background:${ind.f && ind.f !== 'none' ? su.c : 'var(--line2)'}"></i><span><b class="ell">${esc(fName(ind.f))}</b><span class="xs" style="color:${ind.f && ind.f !== 'none' ? su.c : 'var(--mu)'}">${ind.f && ind.f !== 'none' ? su.t : 'Odak seçilmedi'}</span></span></button>
        <span class="it-int">${['low', 'norm', 'high'].map(k => `<button class="${(ind.i || 'norm') === k ? 'on ' + k : ''}" data-act="indSet" data-id="${p.id}" data-i="${k}" title="${esc(intFx(k))}">${Game.IND_INT[k].n}</button>`).join('')}</span>
        <span class="it-by">${dg.ind ? `<button class="it-lk ${ind.lock ? 'on' : ''}" data-act="indLock" data-id="${p.id}" title="${ind.lock ? 'Sen yönetiyorsun. Yardımcıya bırakmak için dokun.' : 'Yardımcı yönetiyor. Kilitlemek için dokun.'}">${ind.lock ? 'Sen' : 'Yardımcı'}</button>` : `<span class="mu xs">${ind.f && ind.f !== 'none' ? 'Sen' : ''}</span>`}</span>
        <span class="it-tr" title="Son 3 ayda güç değişimi">${trend(p)}</span></div>`; }).join('')}</div>`;
  }
  if (!L.length) h += '<div class="empty">Bu filtreye uyan oyuncu yok.</div>';
  return h;
}
// oyuncu programı penceresi
function indSheet(pid) {
  const S = Game.S, t = Game.trainInit(), dg = t.deleg || {}; const p = Game.P(pid); const ind = Game.indOf(p);
  UI.st.indRec = UI.st.indRec || {}; const rk = UI.st.indRec[pid + S.date] || (UI.st.indRec[pid + S.date] = (() => { const id = Game.indIdeal(p); const hit = Game.asstHit('ind'); const rnk = Game.indRank(p); return Math.random() < hit ? id : { f: (rnk[1 + Math.floor(Math.random() * Math.min(4, rnk.length - 1))] || rnk[0]).f.k, i: ['low', 'norm', 'high'][Math.floor(Math.random() * 3)], why: 'Bu oyuncu için bunu uygun görüyorum.' }; })());
  const st = (S.staff || {}).asst;
  const foci = Game.indFoci(p); const groups = [...new Set(foci.map(f => Game.IND_GRP[f.k] || 'Genel'))];
  const html = `<div class="it-sh"><div class="row" style="gap:12px;align-items:center">${face(p, 52)}<div class="grow"><h2 style="margin:0">${esc(p.name)}</h2><div class="mu sm">${UI.POS_LONG[p.pos]} · ${Game.age(p)} yaş · Profesyonellik ${p.ps ? p.ps.prof : '–'}</div></div>${ovr(p)}</div>
    <div class="it-rec"><span class="mu xs">${st ? esc(st.name) + ' öneriyor' : 'Ekibin önerisi'}</span><b>${esc(fName(rk.f))} · ${iName(rk.i)} yoğunluk</b><span class="tx2 sm">“${esc(rk.why)}”</span><button class="btn sm" data-act="indSet" data-id="${pid}" data-f="${rk.f}" data-i="${rk.i}">Öneriyi uygula</button></div>
    <h3>Yoğunluk</h3><div class="it-ints">${['low', 'norm', 'high'].map(k => `<button class="${(ind.i || 'norm') === k ? 'on ' + k : ''}" data-act="indSet" data-id="${pid}" data-i="${k}"><b>${Game.IND_INT[k].n}</b><span class="mu xs">${Game.IND_INT[k].d}</span><span class="xs tx2">${intFx(k)}</span></button>`).join('')}</div>
    <h3>Odak</h3><p class="mu xs" style="margin:0 0 8px">Uygunluk, ${st ? 'yardımcının' : 'ekibin'} değerlendirmesidir; zayıf bir yardımcı yanılabilir. Verimli odak gelişimi hızlandırır, verimsiz odak zaman kaybettirir.</p>
    ${groups.map(g => `<div class="it-g"><span class="mu xs">${g}</span><div class="it-fs">${foci.filter(f => (Game.IND_GRP[f.k] || 'Genel') === g).map(f => { const su = seenSuit(p, f.k); return `<button class="it-fo ${(ind.f || 'none') === f.k ? 'on' : ''}" data-act="indSet" data-id="${pid}" data-f="${f.k}"><span class="row" style="gap:6px"><b class="grow">${esc(f.n)}</b>${f.k !== 'none' ? `<span class="xs" style="color:${su.c}">${su.t}</span>` : ''}</span><span class="it-av">${f.a.map(k => `<span>${esc(DB.LABEL[k] || k)} <b class="${UI.vcls(p.a[k] || 0)}">${p.a[k] || '–'}</b></span>`).join('') || '<span class="mu">Takım antrenmanına göre dengeli gelişim</span>'}</span></button>`; }).join('')}</div></div>`).join('')}
    ${p.pos !== 'GK' ? `<h3>Yeni mevki öğret</h3><p class="mu xs" style="margin:0 0 8px">Aylar sürer. Uyum sağlama özelliği yüksek oyuncular daha hızlı öğrenir.</p><div class="chips">${['', 'CB', 'LB', 'RB', 'DM', 'CM', 'AM', 'LM', 'RM', 'LW', 'RW', 'ST'].filter(x => x !== p.pos).map(x => `<button class="chip ${(ind.pos || '') === x ? 'on' : ''}" data-act="indSet" data-id="${pid}" data-pos="${x || '-'}">${x ? UI.POS_LONG[x] : 'Yok'}${x && p.fit[x] ? ` <span class="mu">%${Math.round(p.fit[x] * 100)}</span>` : ''}</button>`).join('')}</div>` : ''}
    <div class="row" style="gap:8px;margin-top:16px">${dg.ind ? `<button class="btn grow" data-act="indLock" data-id="${pid}" data-v="0">Yardımcıya bırak</button>` : ''}<button class="btn pri grow" id="itOk">Tamam</button></div></div>`;
  const pn = UI.sheet(html); UI.bind(pn); const ok = pn.querySelector('#itOk'); if (ok) ok.onclick = () => UI.closeSheet();
}
UI.indSheet = indSheet;
UI.act('indSheet', d => indSheet(+d.id));
UI.act('indSet', d => { const t = Game.trainInit(); const p = Game.P(+d.id); const ind = Game.indOf(p);
  if (d.f) ind.f = d.f; if (d.i) ind.i = d.i; if (d.pos) ind.pos = d.pos === '-' ? null : d.pos;
  ind.by = 'me'; if ((t.deleg || {}).ind) ind.lock = true;
  const open = document.querySelector('.it-sh'); if (open) indSheet(+d.id); UI.render(); });
UI.act('indLock', d => { const p = Game.P(+d.id); const ind = Game.indOf(p); const to = d.v != null ? d.v === '1' : !ind.lock; ind.lock = to;
  if (!to) { ind.d = null; Game.asstAssignInd(false); UI.toast('Yardımcı bu oyuncunun programını belirledi.'); if (document.querySelector('.it-sh')) UI.closeSheet(); }
  UI.render(); });
UI.act('deleg', d => { const t = Game.trainInit(); const on = !((t.deleg || {})[d.k]); Game.setDeleg(d.k, on);
  UI.toast(on ? (d.k === 'ind' ? 'Bireysel programları artık yardımcın yönetiyor.' : 'Haftalık programı artık yardımcın hazırlıyor.') : 'Kontrol sende.'); UI.render(); });
UI.act('indAuto', () => { const S = Game.S, t = Game.trainInit(); let n = 0;
  for (const p of Game.squad(S.club)) { const ind = Game.indOf(p); const keep = ind.f && ind.f !== 'none'; if (keep) continue; const r = Game.indIdeal(p); const hit = Game.asstHit('ind'); const rnk = Game.indRank(p);
    ind.f = Math.random() < hit ? r.f : (rnk[1 + Math.floor(Math.random() * Math.min(4, rnk.length - 1))] || rnk[0]).f.k; ind.i = Math.random() < hit ? r.i : 'norm'; ind.by = 'asst'; n++; }
  UI.toast(n ? `Yardımcı ${n} programsız oyuncuya plan hazırladı.` : 'Tüm oyuncuların zaten programı var.'); UI.render(); });
function devView() {
  const S = Game.S; const AN = {}; for (const g in DB.ATTR) for (const [k, n] of DB.ATTR[g]) AN[k] = n;
  const [sg, rng] = UI.seg('devR', [['m1', 'Son ay'], ['m3', 'Son 3 ay'], ['ss', 'Bu sezon']], 'm3');
  const cut = rng === 'm1' ? Game.addDays(S.date, -35) : Game.addDays(S.date, -95);
  const [sg2, grp] = UI.seg('devG', [['a', 'A takım'], ['y', 'Altyapı']], 'a');
  const rows = (grp === 'y' ? (S.youth || []) : Game.squad(S.club)).map(p => {
    let m = {};
    if (rng === 'ss') m = p.adv && p.adv.s === S.season ? Object.assign({}, p.adv.m) : {};
    else for (const h of p.adh || []) if (h.d >= cut) for (const k in h.m) m[k] = (m[k] || 0) + h.m[k];
    for (const k in m) if (!m[k]) delete m[k];
    const ca = (p.devLog || []).filter(x => rng === 'ss' ? x.d >= S.season + '-07-01' : x.d >= cut).reduce((t, x) => t + x.v, 0);
    const up = Object.values(m).filter(v => v > 0).reduce((t, v) => t + v, 0), dn = Object.values(m).filter(v => v < 0).reduce((t, v) => t + v, 0);
    return { p, m, ca, up, dn };
  }).filter(r => r.up || r.dn || r.ca).sort((x, y) => (y.up + y.dn) - (x.up + x.dn) || y.ca - x.ca);
  const tu = rows.reduce((t, r) => t + r.up, 0), td = rows.reduce((t, r) => t + r.dn, 0);
  const best = rows[0], worst = rows.slice().sort((x, y) => (x.up + x.dn) - (y.up + y.dn))[0];
  const chip = (k, v) => `<span class="dv-c ${v > 0 ? 'up' : 'dn'}">${esc(AN[k] || k)} <b>${v > 0 ? '+' : ''}${v}</b></span>`;
  return `<div class="row wrap" style="gap:12px;margin-bottom:12px"><div>${sg}</div><div>${sg2}</div><p class="mu sm grow" style="margin:0">Aylık gelişim her ayın başında işlenir. Bireysel antrenman odağı, seans yoğunluğu, yaş, profesyonellik ve maç süresi hangi özelliğin ne kadar arttığını belirler.</p></div>
    <div class="kpis" style="margin-bottom:12px"><div class="kpi"><div class="l">Kazanılan özellik puanı</div><div class="v" style="color:var(--win)">+${tu}</div></div><div class="kpi"><div class="l">Kaybedilen</div><div class="v" style="color:${td ? 'var(--loss)' : 'inherit'}">${td}</div></div>
      <div class="kpi"><div class="l">En çok gelişen</div><div class="v sm ell">${best && best.up ? esc(best.p.name) : '—'}</div>${best && best.up ? `<div class="mu xs">+${best.up} puan</div>` : ''}</div><div class="kpi"><div class="l">Düşüşte</div><div class="v sm ell">${worst && worst.up + worst.dn < 0 ? esc(worst.p.name) : '—'}</div>${worst && worst.up + worst.dn < 0 ? `<div class="mu xs">${worst.up + worst.dn} puan</div>` : ''}</div></div>
    <div class="card flat dv-list">${rows.map(r => { const ks = Object.entries(r.m).sort((x, y) => y[1] - x[1]); const ind = (S.train.ind[r.p.id] || {}).f;
      return `<button class="dv-r" data-go="player" data-args='{"id":${r.p.id}}'>${face(r.p, 36)}<span class="dv-n"><b class="ell">${esc(r.p.name)}</b><span class="mu xs">${posB(r.p.pos)} ${Game.age(r.p)} yaş${ind && ind !== 'none' ? ' · ' + esc(fName(ind)) : ''}</span></span>
        <span class="dv-cs">${ks.map(([k, v]) => chip(k, v)).join('') || '<span class="mu xs">Özellik değişimi yok</span>'}</span>
        <span class="dv-t"><span class="mu xs">Özellik</span><b class="num" style="color:${r.up + r.dn > 0 ? 'var(--win)' : r.up + r.dn < 0 ? 'var(--loss)' : 'var(--mu)'}">${r.up + r.dn > 0 ? '+' : ''}${r.up + r.dn}</b></span>
        <span class="dv-t"><span class="mu xs">Güç</span><b class="num" style="color:${r.ca > 0 ? 'var(--win)' : r.ca < 0 ? 'var(--loss)' : 'var(--mu)'}">${r.ca > 0 ? '+' : ''}${r.ca}</b></span>${ovr(r.p)}</button>`; }).join('') || '<div class="empty">Bu dönemde kayıtlı gelişim yok. Gelişim raporu her ayın başında güncellenir.</div>'}</div>`;
}

UI.screen('training', function () {
  const S = Game.S; if (!S.club) return UI.ph('Antrenman', '', false) + `<div class="empty">Bir kulübünüz yok.</div>`;
  Game.trainInit();
  let [tb, cur] = UI.tabs('trT', [['cal', 'Takvim'], ['ind', 'Bireysel'], ['dev', 'Gelişim raporu'], ['lib', 'Seanslar ve kurallar']]);
  if (!['cal', 'ind', 'dev', 'lib'].includes(cur)) { cur = 'cal'; UI.tab.trT = 'cal'; [tb] = UI.tabs('trT', [['cal', 'Takvim'], ['ind', 'Bireysel'], ['dev', 'Gelişim raporu'], ['lib', 'Seanslar ve kurallar']]); }
  let h = UI.ph('Antrenman', `Antrenman tesisi ${S.trainFac}/20 · Günde 3 seans`, false) + tb;
  h += cur === 'cal' ? calView() : cur === 'ind' ? indView() : cur === 'dev' ? devView() : libView();
  return h;
});
UI.act('trwk', d => { wOff = clamp(+d.v, -8, 26); UI.render(); });
UI.act('trma', () => { const t = Game.trainInit(); t.ma = !t.ma; UI.render(); });
UI.act('trpick', d => {
  const t = Game.trainInit(); const day = d.d, si = +d.i; const pl = Game.dayPlan(day); const cur = pl.s[si];
  const wd = (new Date(day + 'T12:00:00Z').getUTCDay() + 6) % 7;
  let h = `<h2>${Game.TR_DAYS[wd]} ${shortD(day)} · ${Game.TR_SLOTS[si]}</h2>${pl.match ? `<div style="margin:8px 0">${matchChip(pl.match)}</div>` : ''}<p class="mu sm" style="margin:4px 0 12px">Günün yükü: <b style="color:${Game.loadCol(Game.dayLoad(pl.s))}">${Game.loadTxt(Game.dayLoad(pl.s))}</b>. Seans seç:</p><div class="tr-pk">`;
  for (const [ck, c] of Object.entries(Game.TR_CAT)) {
    const ls = Game.TR_SESS.filter(s => s.c === ck && (s.k !== 'walk' || pl.match)); if (!ls.length) continue;
    h += `<div class="tr-pg"><span class="tr-pgh" style="color:${c.c}">${cic(ck, 14)}${c.n}</span>${ls.map(s => `<button class="tr-po ${s.k === cur ? 'on' : ''}" style="--cc:${c.c}" data-k="${s.k}"><span class="row"><b class="grow">${s.n}</b>${loadPips(s.load)}</span><span class="mu xs">${s.d}</span>${effBox(s)}</button>`).join('')}</div>`;
  }
  h += `</div><div class="row" style="margin-top:12px">${t.days[day] ? `<button class="btn ghost grow" data-x="auto">Günü programa döndür</button>` : ''}<button class="btn ghost grow" data-x="all">Seçimi tüm haftaya uygula</button></div>`;
  const pn = UI.sheet(h);
  pn.querySelectorAll('[data-k]').forEach(b => b.onclick = () => { const s = pl.s.slice(); s[si] = b.dataset.k; if (pl.match) s[2] = 'match'; t.days[day] = s; UI.closeSheet(); UI.render(); });
  const ab = pn.querySelector('[data-x=auto]'); if (ab) ab.onclick = () => { delete t.days[day]; UI.closeSheet(); UI.render(); };
  pn.querySelector('[data-x=all]').onclick = () => {
    const ws = Game.weekStart(day); const k = pl.s[si];
    for (let i = 0; i < 7; i++) { const dd = Game.addDays(ws, i); if (dd < Game.S.date) continue; const p = Game.dayPlan(dd); if (p.past || (p.match && si === 2)) continue; const s = p.s.slice(); s[si] = k; if (p.match) s[2] = 'match'; t.days[dd] = s; }
    UI.closeSheet(); UI.render();
  };
});
UI.act('trplan', () => {
  const t = Game.trainInit(); const S = Game.S; const ws = Game.addDays(Game.weekStart(S.date), wOff * 7);
  const prev = w => `<span class="tr-pv">${[0, 1, 2].map(si => w.map(d => `<i style="background:${Game.TR_CAT[Game.TR_SB[d[si]].c].c}"></i>`).join('')).join('')}</span>`;
  const h = `<h2>Hazır programlar</h2><p class="mu sm" style="margin:4px 0 12px">Bir programı sadece gösterilen haftaya (${shortD(ws)} – ${shortD(Game.addDays(ws, 6))}) uygulayabilir ya da her hafta için varsayılan yapabilirsin. Maç günleri ve maça göre otomatik günler korunur.</p>
    <div class="tr-plans">${Game.TR_PLANS.map(p => `<div class="tr-pl ${t.plan === p.k ? 'on' : ''}">${prev(p.w)}<div class="grow"><b>${p.n}</b>${t.plan === p.k ? ' <span class="pill gold">Varsayılan</span>' : ''}<div class="mu xs">${p.d}</div><div class="row" style="margin-top:8px;gap:6px"><button class="btn sm" data-w="${p.k}">Bu haftaya uygula</button><button class="btn sm ghost" data-def="${p.k}">Her hafta kullan</button></div></div></div>`).join('')}</div>
    <button class="btn ghost wide" style="margin-top:12px" data-x="clr">Bu haftadaki elle yapılan değişiklikleri sil</button>`;
  const pn = UI.sheet(h);
  pn.querySelectorAll('[data-w]').forEach(b => b.onclick = () => { const p = Game.TR_PLANS.find(x => x.k === b.dataset.w);
    for (let i = 0; i < 7; i++) { const d = Game.addDays(ws, i); if (d < S.date) continue; const pl = Game.dayPlan(d); if (pl.past || pl.match) continue;
      if (t.ma && (Game.userMatchOn(Game.addDays(d, -1)) || Game.userMatchOn(Game.addDays(d, 1)))) { delete t.days[d]; continue; }
      t.days[d] = p.w[i].slice(); }
    UI.closeSheet(); UI.toast(`${p.n} bu haftaya uygulandı.`); UI.render(); });
  pn.querySelectorAll('[data-def]').forEach(b => b.onclick = () => { const p = Game.TR_PLANS.find(x => x.k === b.dataset.def); t.week = p.w.map(x => x.slice()); t.plan = p.k; UI.closeSheet(); UI.toast(`${p.n} artık varsayılan hafta.`); UI.render(); });
  pn.querySelector('[data-x=clr]').onclick = () => { for (let i = 0; i < 7; i++) delete t.days[Game.addDays(ws, i)]; UI.closeSheet(); UI.render(); };
});
// ana ekran paneli için küçük hafta görünümü
UI.trainMini = function () {
  const S = Game.S; Game.trainInit(); const ws = Game.weekStart(S.date);
  const ds = [0, 1, 2, 3, 4, 5, 6].map(i => { const d = Game.addDays(ws, i); return { d, i, p: Game.dayPlan(d) }; });
  const td = Game.dayPlan(S.date);
  return `<div class="tr-mini">${ds.map(x => `<div class="${x.d === S.date ? 'on' : ''}"><span>${Game.TR_DAYS3[x.i]}</span>${x.p.s.map(k => k === 'match' ? `<i class="m"></i>` : `<i style="background:${Game.TR_CAT[(Game.TR_SB[k] || { c: 'dinl' }).c].c}"></i>`).join('')}</div>`).join('')}</div>
    <div class="xs" style="margin-top:10px;display:flex;flex-direction:column;gap:3px">${td.s.map((k, i) => `<span><span class="mu">${Game.TR_SLOTS[i]}:</span> ${k === 'match' ? '<b>Maç</b>' : esc((Game.TR_SB[k] || {}).n || '')}</span>`).join('')}</div>`;
};
})();
