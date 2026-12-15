/* Menajer — ekip ekranı: teknik ekip, personel arama, gözlem görevleri, gözlem raporları */
(function () {
'use strict';
const Game = window.Game, DB = window.DB, UI = window.UI, E = window.Engine;
const { esc, crest, face, posB, ovr, bar, money, ic, shortD } = UI;
const R = () => Game.STAFF_ROLES;
const SINGLE = ['asst', 'fit', 'sp', 'att', 'def', 'gk', 'yth', 'phy', 'ana'];

let SGN = 0;
// v: mevcut yetenek; pot verilirse aradaki kısım soluk altınla potansiyel olarak gösterilir
// Çentik ölçer (yıldız yerine): 5 eğik çentik, yarım çentik destekli; pot verilirse aradaki kısım soluk taralı
function starsH(v, pot) {
  const fr = (x, i) => x >= i ? 'on' : x >= i - 0.5 ? 'h' : '';
  let h = `<span class="ntc${pot != null ? ' wp' : ''}" title="${pot != null ? `Yetenek ${v} · Potansiyel ${pot}` : `${v} / 5`}" role="img" aria-label="${v} / 5">`;
  for (let i = 1; i <= 5; i++) { const f = fr(v, i), g = pot != null ? fr(pot, i) : ''; h += `<i class="${f || (g ? 'p' + (g === 'h' ? ' ph' : '') : '')}"></i>`; }
  return h + '</span>';
}
UI.starsH = starsH;
const initials = n => String(n).split(' ').filter(Boolean).slice(0, 2).map(x => x[0]).join('').toUpperCase();
function avatar(s, sz) { return UI.sav ? `<span class="face sf gen" style="--s:${sz || 40}px">${UI.sav(s)}</span>` : `<span class="face sf" style="--s:${sz || 40}px"><span class="fi">${esc(initials(s.name))}</span></span>`; }
UI.staffAv = (s, sz) => avatar(s, sz);
const SHORT = { tac: 'Taktik', att: 'Hücum', def: 'Savunma', gkc: 'Kaleci', fit: 'Kondisyon', spc: 'Duran top', yng: 'Gençler', mot: 'Motivasyon', dis: 'Disiplin', phy: 'Fizyo', ana: 'Analiz', jud: 'Yetenek', jpo: 'Potansiyel', adp: 'Uyum' };
function keyAttrs(s) { return Object.keys(R()[s.role].key).map(k => [k, SHORT[k] || k, s.a[k]]); }
function staffRow(s, opts) {
  const ka = keyAttrs(s);
  return `<button class="li" data-act="staffOpen" data-id="${s.id}" ${opts && opts.pool ? 'data-pool="1"' : ''}>${avatar(s, 40)}<span class="grow" style="min-width:0"><b class="ell" style="display:block">${esc(s.name)}</b><span class="mu xs ell" style="display:block">${R()[s.role].n} · ${s.age} yaş · ${esc(Game.NAT_N[s.nat] || s.nat)}${s.role === 'sct' && s.region ? ' · Bölge: ' + esc(Game.NAT_N[s.region] || s.region) : ''}</span>
    <span class="sk">${ka.slice(0, 3).map(([k, n, v]) => `<span><i>${n}</i><b class="${UI.vcls(v)}">${v}</b></span>`).join('')}</span></span>
    <span class="col" style="align-items:flex-end;gap:4px">${starsH(Game.staffStars(s))}<span class="mu xs">${money(opts && opts.pool ? Game.staffDemand(s) : s.wage)}/hf</span></span></button>`;
}
function emptyRow(role) { return `<button class="li" data-act="staffFind" data-role="${role}"><span class="face sf" style="--s:40px;border-style:dashed"><span class="fi">${ic('plus')}</span></span><span class="grow"><b>${R()[role].n}</b><div class="mu xs">Boş · ${R()[role].fx}</div></span><span class="pill red">Eksik</span></button>`; }

// personel etkisi: her rolün oyunda neyi, ne kadar değiştirdiği (ortalama bir çalışana göre)
function staffFx() {
  const st = Game.S.staff || {}; const q = r => Game.sQ(r);
  const pc = (v, inv) => { const n = Math.round(v * 100); const g = inv ? -n : n; return `<b class="${g > 0 ? 'pos' : g < 0 ? 'neg' : ''}">${n > 0 ? '+' : ''}${n}%</b>`; };
  const fit = q('fit'), phy = q('phy');
  const rows = [
    ['asst', `Taktik uyum ${pc((0.75 + q('asst') / 40) - 1)} hızla oturur; önerilerinin isabeti buna bağlı.`],
    ['att', `Orta saha ve hücum oyuncularının gelişimi ${pc(q('att') / 42 - 10 / 42)}.`],
    ['def', `Defans oyuncularının gelişimi ${pc(q('def') / 42 - 10 / 42)}; pres uyumu ${pc((0.8 + (q('asst') + q('def')) / 100) - 1)} hızla oturur.`],
    ['gk', `Kalecilerin gelişimi ${pc(q('gk') / 42 - 10 / 42)}.`],
    ['sp', `Duran top uyumu ${pc((0.7 + q('sp') / 33) - 1)} hızla oturur; maçta duran top etkinliği ${pc((q('sp') - 10) * 0.035)}.`],
    ['fit', `Maç sonrası toparlanma ${pc((0.86 + fit / 72) - 1)}; antrenman sakatlıklarının %${Math.max(0, Math.round((fit - 4) / 40 * 100))}'ini önler.`],
    ['phy', `Sakatlık süreleri ${pc((1.3 - phy / 33) - 1, true)}; uzun sakatlıklarda iyileşme ${phy > 10 ? 'hızlanır' : phy < 8 ? 'yavaşlar' : 'normal'}.`],
    ['ana', q('ana') > 8 ? `Rakip analizi maçta ${q('ana') >= 14 ? 'belirgin' : 'küçük'} bir hazırlık avantajı verir.` : 'Rakip analizi zayıf: maç hazırlığından ek avantaj yok.'],
    ['yth', `Altyapı oyuncularının gelişimi ${pc((0.78 + q('yth') / 45) - 1)}; her yıl gelen altyapı grubunun kalitesi ${q('yth') >= 12 ? 'artar' : q('yth') <= 8 ? 'düşer' : 'ortalama'}.`],
  ];
  return `<section class="pnl sfx"><header class="pnl-h"><h3>Personel etkisi</h3><span class="mu xs">Ortalama bir çalışana göre fark</span></header>${rows.map(([r, t]) => { const s = st[r]; return `<div class="sfx-r"><span class="sfx-n"><b>${R()[r].s}</b><span class="mu xs ell">${s ? esc(s.name) : 'Boş'}</span></span>${s ? starsH(Game.staffStars(s)) : '<span class="pill red">Eksik</span>'}<span class="sfx-t">${t}</span></div>`; }).join('')}</section>`;
}
UI.screen('staff', function () {
  const S = Game.S; if (!S.club) return UI.ph('Ekip') + '<div class="empty">Bir kulübü çalıştırmıyorsun.</div>';
  Game.ensureStaff();
  const [t, cur] = UI.tabs('staffT', [['team', 'Teknik ekip'], ['resp', 'Sorumluluklar'], ['scout', 'Gözlem'], ['rep', 'Raporlar'], ['find', 'Personel bul']], 'team');
  const c = Game.myClub();
  let h = UI.ph('Ekip', `${Game.staffList().length} kişi · haftalık ${money(Game.staffWages())}`) + t;
  if (cur === 'team') {
    const st = S.staff;
    const avg = Game.staffList().reduce((s, x) => s + x.q, 0) / Math.max(1, Game.staffList().length);
    h += `<div class="kpis" style="margin-bottom:12px"><div class="kpi"><div class="l">Ekip kalitesi</div><div class="v">${starsH(Game.staffStars({ q: avg }))}</div><div class="mu xs">${avg >= 14 ? 'Üst düzey bir ekip' : avg >= 10 ? 'Ligin ortalamasında' : 'Güçlendirilmesi gerekiyor'}</div></div>
      <div class="kpi"><div class="l">Gelişim katkısı</div><div class="v">%${Math.round((Game.coachMult({ pos: 'CM' }) - 1) * 100)}</div><div class="mu xs">Ortalama oyuncuya etkisi</div></div>
      <div class="kpi"><div class="l">Gözlemciler</div><div class="v">${st.sct.length}<span class="mu sm">/${Game.maxScouts()}</span></div><div class="mu xs">${S.scoutJobs.length} aktif görev</div></div></div>`;
    h += staffFx();
    const groups = [['Antrenörler', ['asst', 'att', 'def', 'gk', 'sp']], ['Sağlık ve performans', ['fit', 'phy', 'ana']], ['Altyapı', ['yth']]];
    for (const [gn, roles] of groups) h += `<div class="sec"><h2>${gn}</h2></div><div class="card flat list">${roles.map(r => st[r] ? staffRow(st[r]) : emptyRow(r)).join('')}</div>`;
    h += `<div class="sec"><h2>Gözlemciler</h2><button class="btn sm" data-act="staffFind" data-role="sct">${ic('plus')} Gözlemci al</button></div><div class="card flat list">${st.sct.map(s => staffRow(s)).join('') || '<div class="empty">Gözlemcin yok.</div>'}</div>`;
    const adv = Game.asstAdvice();
    h += `<div class="sec"><h2>Yardımcının görüşleri</h2></div><div class="card flat list">${adv.map(a => `<div class="li"><i class="mood" style="background:${a.k === 'warn' ? 'var(--warn)' : a.k === 'good' ? 'var(--win)' : 'var(--info)'}"></i><span class="grow sm">${esc(a.t)}</span></div>`).join('')}</div>`;
  } else if (cur === 'scout') {
    h += `<p class="mu sm" style="margin:0 0 12px">Gözlemcilerini tek bir oyuncuyu izlemeye ya da bir ligi taramaya gönder. Tanımadığın oyuncuların özellikleri ve potansiyeli aralık olarak görünür; rapor geldikçe netleşir. Gözlemcinin <b class="tx2">yetenek tespiti</b> ne kadar iyiyse raporu o kadar isabetlidir.</p>`;
    h += `<div class="card flat list">${S.staff.sct.map(s => { const j = S.scoutJobs.find(x => x.sid === s.id); const tgt = j ? (j.type === 'player' ? (Game.P(j.target) || {}).name : Game.scoutTgtName(j.target)) : null;
      return `<div class="li">${avatar(s, 38)}<span class="grow" style="min-width:0"><b class="ell" style="display:block">${esc(s.name)}</b><span class="mu xs">${starsH(Game.staffStars(s))} · Bölge ${esc(Game.NAT_N[s.region] || s.region || '–')}</span>${j ? `<div class="xs" style="margin-top:3px"><span class="pill blue">${j.type === 'player' ? 'Oyuncu' : 'Lig taraması'}</span> ${esc(tgt)} · dönüş ${shortD(j.end)}${j.type === 'league' ? ` · ${j.found} rapor` : ''}</div>` : '<div class="xs" style="margin-top:3px;color:var(--win)">Görev bekliyor</div>'}</span>
        ${j ? `<button class="btn sm" data-act="scCancel" data-id="${j.id}">İptal</button>` : `<button class="btn sm pri" data-act="scAssign" data-id="${s.id}">Görev ver</button>`}</div>`; }).join('') || '<div class="empty">Gözlemcin yok. Personel bul sekmesinden gözlemci alabilirsin.</div>'}</div>`;
    const sl = (S.shortlist || []).map(Game.P).filter(Boolean);
    if (sl.length) h += `<div class="sec"><h2>Takip listen</h2></div><div class="card flat list">${sl.map(p => { const kn = Game.knowOf(p); const r = Game.reportOf(p.id); return `<div class="li">${face(p, 34)}<span class="grow" style="min-width:0"><b class="ell" style="display:block" data-pid="${p.id}">${esc(p.name)}</b><span class="mu xs">${p.club ? esc(Game.C(p.club).name) : 'Serbest'} · Bilgi %${kn}</span></span>${r ? `<button class="btn sm" data-act="repOpen" data-id="${r.id}">Rapor ${r.grade}</button>` : `<button class="btn sm" data-act="scoutP" data-id="${p.id}">${ic('eye')} İzlet</button>`}</div>`; }).join('')}</div>`;
  } else if (cur === 'resp') { h += `<div class="rs-wrap">${respView()}</div>`;
  } else if (cur === 'rep') {
    const [sg, sc] = UI.seg('repF', [['all', 'Tümü'], ['A', 'A'], ['B', 'B'], ['C', 'C ve altı']], 'all');
    const list = S.reports.filter(r => sc === 'all' || (sc === 'C' ? r.grade >= 'C' : r.grade === sc));
    h += `<div style="margin-bottom:12px">${sg}</div><div class="card flat list">${list.map(repRow).join('') || '<div class="empty">Henüz rapor yok. Gözlemcilerine görev ver.</div>'}</div>`;
  } else {
    const [sg, role] = UI.seg('findR', [['asst', 'Yardımcı'], ['att', 'Hücum'], ['def', 'Savunma'], ['gk', 'Kaleci'], ['sp', 'Duran top'], ['fit', 'Kondisyon'], ['phy', 'Fizyo'], ['ana', 'Analist'], ['yth', 'Altyapı'], ['sct', 'Gözlemci']], UI.st.findRole || 'asst');
    const cand = S.staffPool.filter(s => s.role === role).sort((a, b) => b.q - a.q);
    const curS = role === 'sct' ? null : S.staff[role];
    h += `<div style="overflow-x:auto;margin-bottom:12px">${sg}</div><p class="mu sm" style="margin:0 0 10px">${R()[role].fx}. ${curS ? `Mevcut: <b class="tx2">${esc(curS.name)}</b> ${starsH(Game.staffStars(curS))}` : role === 'sct' ? `Gözlemci kontenjanı: ${S.staff.sct.length}/${Game.maxScouts()}` : '<b style="color:var(--loss)">Bu görev boş.</b>'}</p>
      <div class="card flat list">${cand.map(s => staffRow(s, { pool: true })).join('') || '<div class="empty">Şu an uygun aday yok. Her ay yeni adaylar çıkar.</div>'}</div>`;
  }
  return h;
});
function repRow(r) {
  const p = Game.P(r.pid); if (!p) return '';
  return `<button class="li" data-act="repOpen" data-id="${r.id}">${face(p, 38)}<span class="grow" style="min-width:0"><b class="ell" style="display:block">${esc(p.name)}</b><span class="mu xs ell" style="display:block">${posB(p.pos)} ${Game.age(p)} yaş · ${p.club ? esc(Game.C(p.club).name) : 'Serbest'} · ${shortD(r.date)}</span></span>
    <span class="col" style="align-items:flex-end;gap:3px"><span class="row" style="gap:6px"><span class="mu xs">Şu an</span>${starsH(r.cur)}</span><span class="row" style="gap:6px"><span class="mu xs">Potansiyel</span>${starsH(r.pot)}</span></span><span class="grade g${r.grade}">${r.grade}</span></button>`;
}
UI.repRow = repRow;
UI.act('staffFind', d => { UI.tab.staffT = 'find'; UI.tab.findR = d.role; UI.go('staff'); });
UI.act('staffOpen', d => {
  const S = Game.S; const pool = !!d.pool; const s = pool ? S.staffPool.find(x => x.id === d.id) : Game.staffList().find(x => x.id === d.id); if (!s) return;
  const rl = R()[s.role]; const yrs = Math.max(0, s.contract - Game.seasonYear() + 1);
  const vc = v => 'c' + UI.vcls(v).slice(1);
  const row = ([k, n]) => `<div class="at2 ${rl.key[k] ? 'key' : ''}"><span class="an">${n}</span><span class="tr ${vc(s.a[k])}"><i style="width:${s.a[k] * 5}%"></i></span><b class="vv ${vc(s.a[k])}">${s.a[k]}</b></div>`;
  const keyA = Game.STAFF_ATTR.filter(([k]) => rl.key[k]).sort((x, y) => rl.key[y[0]] - rl.key[x[0]]), restA = Game.STAFF_ATTR.filter(([k]) => !rl.key[k]);
  const fit = Math.round(keyA.reduce((t, [k]) => t + s.a[k] * rl.key[k], 0) / keyA.reduce((t, [k]) => t + rl.key[k], 0) * 10) / 10;
  const cur = s.role !== 'sct' && S.staff[s.role] && S.staff[s.role].id !== s.id ? S.staff[s.role] : null;
  const curFit = cur ? Math.round(keyA.reduce((t, [k]) => t + cur.a[k] * rl.key[k], 0) / keyA.reduce((t, [k]) => t + rl.key[k], 0) * 10) / 10 : null;
  const neg = S.stNeg && S.stNeg[s.id];
  const pn = UI.sheet(`<div class="sfx-top">${avatar(s, 64)}<div class="grow"><span class="pill">${rl.n}</span><h2>${esc(s.name)}</h2><div class="mu sm">${s.age} yaş · ${esc(Game.NAT_N[s.nat] || s.nat)} · İtibar ${s.rep}</div></div><div class="sfx-st">${starsH(Game.staffStars(s))}<span class="mu xs">Görev uygunluğu</span><b class="num ${vc(Math.round(fit))}">${fit.toFixed(1)}</b></div></div>
    <p class="tx2 sm" style="margin:12px 0 4px">${esc(s.past)}.${s.role === 'sct' ? ` Bölge uzmanlığı: <b>${esc(Game.NAT_N[s.region] || s.region)}</b>.` : ''}</p><p class="mu sm" style="margin:0 0 12px">Ekibe katkısı: ${rl.fx}.</p>
    <div class="sfx-grid"><section class="ag2"><header><b>Bu görev için kritik</b>${cur ? `<span class="mu xs">${esc(cur.name)}: ${curFit.toFixed(1)}</span>` : ''}</header>${keyA.map(row).join('')}</section><section class="ag2"><header><b>Diğer yetenekler</b></header>${restA.map(row).join('')}</section></div>
    ${pool ? `<div class="sfx-deal"><div><span class="mu xs">Beklenen maaş</span><b class="num">${money(Game.staffDemand(s))}<small>/hafta</small></b></div><div><span class="mu xs">Gelme isteği</span><b>${Game.staffInterest(s) > 0.7 ? 'Yüksek' : Game.staffInterest(s) > 0.4 ? 'Orta' : 'Düşük'}</b></div>${cur ? `<div><span class="mu xs">Yerine geçeceği</span><b>${esc(cur.name)}</b></div>` : ''}<button class="btn pri" data-act="staffNeg" data-id="${s.id}">${neg && !neg.over ? 'Görüşmeye devam et' : 'Görüşmeye başla'}</button></div>`
    : `<div class="sfx-deal"><div><span class="mu xs">Maaşı</span><b class="num">${money(s.wage)}<small>/hafta</small></b></div><div><span class="mu xs">Sözleşme</span><b>${yrs} yıl</b></div><button class="btn danger sm" id="sfire">Yollarını ayır</button></div>`}`);
  UI.bind(pn);
  if (!pool) pn.querySelector('#sfire').onclick = () => UI.confirm('Yollarını ayır', `${s.name} ile sözleşmeyi feshetmek ${money(Game.staffPayoff(s))} tazminata mal olur.`, 'Feshet', () => { UI.toast(Game.fireStaff(s.id), 4000); UI.render(); });
});
UI.act('scCancel', d => { Game.cancelScout(+d.id); UI.render(); });
UI.act('scoutP', d => { UI.toast(Game.scoutPlayer(+d.id), 4500); UI.render(); });
UI.act('scAssign', d => {
  const S = Game.S; const s = d.id ? S.staff.sct.find(x => x.id === d.id) : null;
  const free = S.staff.sct.filter(x => !S.scoutJobs.some(j => j.sid === x.id));
  if (!s) { // gözlemci seçtir
    if (!free.length) { UI.toast(S.staff.sct.length ? 'Tüm gözlemcilerin görevde. Birinin görevi bitince yeni arama başlatabilirsin.' : 'Gözlemcin yok. Ekip ekranından gözlemci alabilirsin.', 4000); return; }
    const pn = UI.sheet(`<h2>Hangi gözlemci gitsin?</h2><div class="card flat list" style="margin-top:10px">${free.map(x => `<button class="li" data-act="scAssign" data-id="${x.id}">${avatar(x, 34)}<span class="grow"><b>${esc(x.name)}</b><div class="mu xs">${starsH(Game.staffStars(x))} · Uzmanlık ${esc(Game.NAT_N[x.region] || x.region || '–')}</div></span></button>`).join('')}</div>`); UI.bind(pn); return;
  }
  const W = Game.W, home = Game.NAT_N[s.region];
  const countries = [...new Set(Object.values(W.leagues).map(l => l.country))].sort((a, b) => a.localeCompare(b, 'tr'));
  const lgs = Object.values(W.leagues).sort((a, b) => a.country.localeCompare(b.country, 'tr') || a.tier - b.tier);
  const POS = [['any', 'Tüm mevkiler'], ['GK', 'Kaleci'], ['CB', 'Stoper'], ['RB', 'Sağ bek'], ['LB', 'Sol bek'], ['DM', 'Ön libero'], ['CM', 'Merkez orta saha'], ['AM', 'Ofansif orta saha'], ['RM', 'Sağ orta saha'], ['LM', 'Sol orta saha'], ['RW', 'Sağ kanat'], ['LW', 'Sol kanat'], ['ST', 'Santrfor'], ['D', 'Herhangi bir defans'], ['M', 'Herhangi bir orta saha'], ['A', 'Herhangi bir hücum']];
  const f = UI.st.scF || (UI.st.scF = { tgt: home && countries.includes(home) ? 'N:' + home : 'Z:bat', pos: 'any', role: '', mode: 'now', maxAge: '', maxVal: '', foot: 'any' });
  const pn = UI.sheet(`<h2>${esc(s.name)} için arama görevi</h2><p class="mu sm">Bir bölge ve aradığın profili seç. Gözlemci görev boyunca uyan oyuncuları raporlar, sonunda izlediği diğer adayları da listeye ekler. Uzmanlık bölgesinde (${esc(home || '–')}) daha isabetlidir.</p>
    <div class="field"><label>Bölge</label><select class="inp" id="stg"><option value="W">Tüm dünya</option>
      <optgroup label="Bölgeler">${Object.entries(Game.ZONES).map(([k, z]) => `<option value="Z:${k}">${z[0]}</option>`).join('')}</optgroup>
      <optgroup label="Ülkeler">${countries.map(c => `<option value="N:${c}">${c}${c === home ? ' ★' : ''}</option>`).join('')}</optgroup>
      <optgroup label="Tek lig">${lgs.map(l => `<option value="L:${l.id}">${esc(l.name)} (${esc(l.country)})</option>`).join('')}</optgroup></select><div class="mu xs" id="sdur" style="margin-top:4px"></div></div>
    <div class="fgrid"><div class="field"><label>Mevki</label><select class="inp" id="spos">${POS.map(([k, n]) => `<option value="${k}">${n}</option>`).join('')}</select></div>
    <div class="field"><label>Rol</label><select class="inp" id="srole"></select></div></div>
    <div class="mu xs" id="sroled" style="margin:-4px 0 10px"></div>
    <div class="fgrid"><div class="field"><label>Aranan profil</label><select class="inp" id="smode"><option value="now">Hazır oyuncu</option><option value="bal">Dengeli</option><option value="pot">Gelecek vadeden genç</option></select></div>
    <div class="field"><label>Ayak</label><select class="inp" id="sfoot"><option value="any">Fark etmez</option><option value="R">Sağ ayaklı</option><option value="L">Sol ayaklı</option></select></div>
    <div class="field"><label>En fazla yaş</label><select class="inp" id="sage"><option value="">Fark etmez</option>${[19, 21, 23, 25, 28, 31].map(v => `<option value="${v}">${v}</option>`).join('')}</select></div>
    <div class="field"><label>En fazla piyasa değeri</label><select class="inp" id="sval"><option value="">Fark etmez</option>${[0.5, 1, 2, 5, 10, 20, 40].map(v => `<option value="${v}">€${v}M</option>`).join('')}</select></div></div>
    <button class="btn pri wide" id="sgo" style="margin-top:6px">Göreve gönder</button>`);
  const $ = id => pn.querySelector('#' + id);
  const sy = () => ['stg', 'spos', 'srole', 'smode', 'sfoot', 'sage', 'sval'].forEach(k => UI.syncSelect && UI.syncSelect($(k)));
  $('stg').value = f.tgt; $('spos').value = f.pos; $('smode').value = f.mode; $('sfoot').value = f.foot; $('sage').value = f.maxAge; $('sval').value = f.maxVal;
  const roles = () => { const g = Game.ROLE_GRP[$('spos').value]; const list = g ? E.ROLES[g] : [];
    $('srole').innerHTML = `<option value="">Fark etmez</option>` + list.map(r => `<option value="${r.id}">${esc(r.n)}</option>`).join(''); $('srole').disabled = !list.length;
    if (list.some(r => r.id === f.role)) $('srole').value = f.role; desc(); sy(); };
  const desc = () => { const g = Game.ROLE_GRP[$('spos').value]; const r = g && E.ROLES[g].find(x => x.id === $('srole').value); $('sroled').textContent = r ? r.d + (['if', 'iw'].includes(r.id) ? ' Gözlemci ters ayaklı oyunculara öncelik verir.' : '') : ''; };
  const dur = () => { const pl = Game.scoutPlan($('stg').value); const n = Game.scoutTgtLeagues($('stg').value).length; $('sdur').textContent = `${n} lig · yaklaşık ${pl.days} gün · ${pl.max + Math.floor((s.q || 10) / 5)} ayrıntılı rapor`; };
  $('spos').onchange = roles; $('srole').onchange = desc; $('stg').onchange = dur; roles(); dur(); setTimeout(sy, 0);
  $('sgo').onclick = () => {
    Object.assign(f, { tgt: $('stg').value, pos: $('spos').value, role: $('srole').value, mode: $('smode').value, maxAge: $('sage').value, maxVal: $('sval').value, foot: $('sfoot').value });
    const r = Game.scoutLeague(s.id, f.tgt, { pos: f.pos, role: f.role || null, mode: f.mode, maxAge: +f.maxAge || 0, maxVal: +f.maxVal || 0, foot: f.foot });
    UI.closeSheet(); UI.toast(r, 4500); UI.render(); };
});
UI.openReport = function (rid) {
  const S = Game.S; const r = S.reports.find(x => x.id === rid); if (!r) return; const p = Game.P(r.pid); if (!p) return;
  const pn = UI.sheet(`<div class="row" style="margin-bottom:12px">${face(p, 56)}<div class="grow"><h2>${esc(p.name)}</h2><div class="mu sm">${UI.POS_LONG[p.pos]} · ${Game.age(p)} yaş · ${p.club ? esc(Game.C(p.club).name) : 'Serbest'}</div></div><span class="grade g${r.grade}" style="width:44px;height:44px;font-size:24px">${r.grade}</span></div>
    <div class="kpis"><div class="kpi"><div class="l">Mevcut seviye</div><div class="v">${starsH(r.cur)}</div><div class="mu xs">Kadromuza göre</div></div><div class="kpi"><div class="l">Potansiyel</div><div class="v">${starsH(r.pot)}</div><div class="mu xs">Tahmin</div></div></div>
    <div class="card" style="margin-top:12px"><h3 style="margin-bottom:6px">${esc(r.rec)}</h3><p class="tx2 sm" style="margin:0">${esc(r.fit)}.</p>
      ${r.pros.length ? `<div style="margin-top:12px">${r.pros.map(t => `<div class="row sm" style="padding:3px 0;gap:8px"><b style="color:var(--win)">+</b><span>${esc(t)}</span></div>`).join('')}</div>` : ''}
      ${r.cons.length ? `<div style="margin-top:8px">${r.cons.map(t => `<div class="row sm" style="padding:3px 0;gap:8px"><b style="color:var(--loss)">–</b><span>${esc(t)}</span></div>`).join('')}</div>` : ''}</div>
    <div class="card flat list" style="margin-top:12px"><div class="li"><span class="grow sm">Tahmini bonservis</span><b class="num">${r.club ? money(r.ask) : 'Serbest'}</b></div><div class="li"><span class="grow sm">Tahmini maaş talebi</span><b class="num">${money(r.wage)}/hf</b></div><div class="li"><span class="grow sm">Bize gelmeye istekli mi?</span><b>${r.interest > 0.65 ? 'Büyük ihtimalle' : r.interest > 0.35 ? 'İkna edilebilir' : 'Zor'}</b></div><div class="li"><span class="grow sm">Rapor güvenilirliği</span><b>%${r.conf}</b></div></div>
    <div class="mu xs" style="margin:10px 0">Gözlemci: ${esc(r.sn)} · ${shortD(r.date)}</div>
    <div class="row" style="gap:8px"><button class="btn grow" data-pid="${p.id}">Profili aç</button>${p.club !== S.club && S.club ? `<button class="btn pri grow" data-act="bid" data-id="${p.id}">Teklif yap</button>` : ''}</div>`);
  UI.bind(pn);
};
UI.act('repOpen', d => UI.openReport(+d.id));

// ---- sorumluluklar ve ekip maaş bütçesi ----
function wageRoom() { const c = Game.myClub(); return c.wageBudget - Game.squad(c.id).reduce((s, p) => s + p.wage, 0) - Game.staffWages(); }
function respView() {
  const S = Game.S, c = Game.myClub(), t = Game.trainInit(), dg = t.deleg || {}, st = S.staff; const room = wageRoom();
  const who = (k, n) => st[k] ? `${n}: <b>${esc(st[k].name)}</b>` : `${n} yok`;
  const verd = h => h >= 0.8 ? ['Çok isabetli', 'var(--win)'] : h >= 0.6 ? ['İsabetli', '#A6D66B'] : h >= 0.4 ? ['Ortalama', 'var(--warn)'] : ['Zayıf', 'var(--loss)'];
  const spH = w => clamp((Game.spSkill(w) - 3) / 15, 0.06, 0.94);
  const opt = (act, k, cur, list) => `<div class="rs-seg">${list.map(([v, n, sub, h]) => `<button class="${cur === v ? 'on' : ''}" data-act="${act}" data-k="${k}" data-v="${v}"><b>${n}</b>${sub ? `<span class="mu xs">${sub}</span>` : ''}${h != null ? `<span class="xs" style="color:${verd(h)[1]}">${verd(h)[0]}</span>` : ''}</button>`).join('')}</div>`;
  const aH = Game.asstHit('team'), iH = Game.asstHit('ind');
  const row = (n, d, body) => `<div class="rs-row"><div class="rs-h"><b>${n}</b><span class="mu xs">${d}</span></div>${body}</div>`;
  let h = `<p class="mu sm" style="margin:0 0 12px">İşleri kendin yapabilir ya da ekibine devredebilirsin. Devrettiğin işin sonucu sorumlu kişinin yeteneğine bağlıdır: zayıf bir antrenör daha isabetsiz kararlar verir.</p><div class="card flat rs">`;
  h += row('Haftalık takım antrenmanı', 'Program seçimi, maç öncesi ve sonrası günler', opt('resp', 'team', dg.team ? 'asst' : 'me', [['me', 'Ben', 'Takvimi kendim hazırlarım'], ['asst', 'Yardımcı antrenör', st.asst ? esc(st.asst.name) : 'Yardımcın yok', aH]]));
  h += row('Bireysel antrenmanlar', 'Oyuncu odakları ve yoğunlukları', opt('resp', 'ind', dg.ind ? 'asst' : 'me', [['me', 'Ben', 'Oyuncu oyuncu seçerim'], ['asst', 'Yardımcı antrenör', st.asst ? esc(st.asst.name) : 'Yardımcın yok', iH]]));
  h += row('Duran toplar', 'Kullanıcılar, korner ve frikik planı', opt('resp', 'sp', Game.spResp(), [['me', 'Ben', 'Taktik → Duran toplar'], ['sp', 'Duran top antrenörü', st.sp ? esc(st.sp.name) : 'Duran top antrenörün yok', st.sp ? spH('sp') : null], ['asst', 'Yardımcı antrenör', st.asst ? esc(st.asst.name) : 'Yardımcın yok', spH('asst')]]));
  h += `</div>`;
  const sp = S.tactic.sp; if (Game.spResp() !== 'me' && sp.cornerTakerL) { const nm = id => { const p = Game.P(id); return p ? esc(Game.shortN(p.name)) : '–'; }; const TG = { mixed: 'Karışık', near: 'Ön direk', far: 'Arka direk', spot: 'Penaltı noktası', short: 'Kısa', edge: 'Ceza sahası dışı' };
    h += `<div class="card" style="margin-top:12px"><h3 style="margin:0 0 8px">Sorumlunun duran top planı</h3><div class="rs-kv"><span><i>Korner</i><b>${nm(sp.cornerTakerL)} / ${nm(sp.cornerTakerR)}</b></span><span><i>Frikik</i><b>${nm(sp.fkTaker)}</b></span><span><i>Penaltı</i><b>${nm(sp.penTaker)}</b></span><span><i>Korner hedefi</i><b>${TG[sp.cornerTarget] || sp.cornerTarget}</b></span></div><p class="mu xs" style="margin:8px 0 0">Her hafta kadroya göre güncellenir. Taktik ekranında elle değişiklik yaparsan sorumluluk sana geçer.</p></div>`; }
  h += `<div class="sec"><h2>Ekip maaş bütçesi</h2></div><div class="card"><div class="rs-kv"><span><i>Ekip maaşları</i><b>${money(Game.staffWages())}/hf</b></span><span><i>Maaş bütçesinde boş alan</i><b style="color:${room > 0 ? 'var(--win)' : 'var(--loss)'}">${money(Math.max(0, room))}/hf</b></span><span><i>Transfer bütçesi</i><b>${money(c.budget)}</b></span></div>
    <p class="mu xs" style="margin:10px 0">Yeni personel almak için maaş bütçesinde boş alan gerekir. Transfer bütçesinden aktarım yapabilirsin: 52.000 € transfer bütçesi, haftalık 1.000 € maaşa denk gelir.</p>
    <div class="row wrap" style="gap:6px">${[2.6e5, 1e6, 5e6].map(v => `<button class="btn sm" data-act="rsShift" data-v="${v}" ${c.budget < v ? 'disabled' : ''}>${money(v)} aktar <span class="mu">(+${money(Math.round(v / 52))}/hf)</span></button>`).join('')}<button class="btn sm ghost" data-act="rsShift" data-v="-1e6" ${room < 1e6 / 52 ? 'disabled' : ''}>Transfere geri ver (${money(1e6)})</button></div></div>`;
  return h;
}
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
UI.act('resp', d => { const t = Game.trainInit(); const S = Game.S;
  if (d.k === 'sp') { if (d.v === 'sp' && !S.staff.sp) return UI.toast('Önce bir duran top antrenörü almalısın.'); Game.setSpResp(d.v); }
  else Game.setDeleg(d.k, d.v === 'asst');
  if (d.v !== 'me' && !S.staff.asst && d.v === 'asst') UI.toast('Yardımcı antrenörün yok; işi deneyimsiz bir ekip üyesi yapacak.', 3500);
  UI.render(); });
UI.act('rsShift', d => { const c = Game.myClub(), v = +d.v;
  if (v > 0) { if (c.budget < v) return UI.toast('Transfer bütçesi yetersiz.'); c.budget -= v; c.wageBudget += Math.round(v / 52); UI.toast(`Maaş bütçesine haftalık ${money(Math.round(v / 52))} eklendi.`); }
  else { const a = -v; if (wageRoom() < a / 52) return UI.toast('Maaş bütçesinde boş alan yok.'); c.wageBudget -= Math.round(a / 52); c.budget += a; }
  Game._attC = null; UI.render(); });
})();
