// Haberler, sosyal medya ve görsel mesaj başlıkları
(function () {
const { esc, crest, face, posB, money, ic, clamp } = UI;
const hash = s => { let h = 2166136261; s = String(s); for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };
const pickOf = (arr, seed) => arr[hash(seed) % arr.length];
const fill = (t, v) => t.replace(/\{(\w+)\}/g, (_, k) => v[k] != null ? v[k] : '');
const strip = h => String(h || '').replace(/<[^>]+>/g, ' ');

// ---- metinde geçen kulüpleri bul (uzun isimler önce, önbellekli)
let NAMES = null; const CACHE = new Map();
function clubsIn(text, key) {
  if (key != null && CACHE.has(key)) return CACHE.get(key);
  if (!NAMES) NAMES = Object.values(Game.W.clubs).filter(c => c.name && c.name.length >= 4).map(c => [c.name, c.id]).sort((a, b) => b[0].length - a[0].length);
  let t = strip(text); const out = [];
  for (const [n, id] of NAMES) { if (t.includes(n)) { out.push(id); t = t.split(n).join(' '); if (out.length >= 3) break; } }
  if (key != null) CACHE.set(key, out);
  return out;
}
UI.clubsIn = clubsIn;
const col = id => { const c = Game.C(id); return (c && c.color) || '#2A3A4A'; };
const col2 = id => { const c = Game.C(id); return (c && c.color2) || '#0E1822'; };

// ---- mesaj üst görseli
const KICON = { board: 'board', staff: 'chat', med: 'med', offer: 'coin', counter: 'coin', transfer: 'transfer', job: 'job', jobOffer: 'job', cup: 'cup', youth: 'youth', scout: 'eye', scoutL: 'eye', staffR: 'chat' };
UI.mailHero = function (m, p, o) {
  const S = Game.S, me = S.club;
  if (p) { const c = p.club ? Game.C(p.club) : null; const cc = c ? c.color : '#2A3A4A';
    return `<div class="mh mh-pl" style="--c1:${cc};--c2:${c ? col2(c.id) : '#0E1822'}"><div class="mh-face">${face(p, 132)}</div>
      <div class="mh-pi"><span class="row" style="gap:8px">${posB(p.pos)}${c ? `<span class="mh-club">${crest(c.id, 20)} ${esc(c.name)}</span>` : '<span class="mh-club">Serbest</span>'}</span><b class="mh-nm">${esc(p.name)}</b>
      <span class="mh-ps"><span><i>Puan</i>${UI.ovrN(p)}</span><span><i>Yaş</i><b>${Game.age(p)}</b></span><span><i>Değer</i><b>${money(Game.marketValue(p))}</b></span><span><i>Bu sezon</i><b>${p.st.apps || 0} maç · ${p.st.goals || 0} gol</b></span></span></div>
      ${c ? `<div class="mh-wm">${crest(c.id, 220)}</div>` : ''}</div>`; }
  const ids = o ? [o.out ? o.seller : o.from].filter(Boolean) : clubsIn(m.title + ' ' + m.body, 'm' + m.id).filter(id => id !== me);
  const isMatch = m.kind === 'cup' || /rakib|maç|kura|eşleş|derbi/i.test(m.title + ' ' + strip(m.body));
  if (me && ids.length && isMatch) { const op = ids[0]; const dm = strip(m.body).match(/\d{1,2} [A-ZÇĞİÖŞÜa-zçğıöşü]+ \d{4}/);
    return `<div class="mh mh-vs" style="--c1:${col(me)};--c2:${col(op)}"><div class="mh-side">${crest(me, 96)}<b>${esc(Game.C(me).name)}</b></div>
      <div class="mh-mid"><span class="mh-k">${ic(KICON[m.kind] || 'cup')} ${esc(m.kind === 'cup' ? 'Kupa' : 'Maç')}</span><b>VS</b>${dm ? `<span>${esc(dm[0])}</span>` : ''}</div>
      <div class="mh-side">${crest(op, 96)}<b>${esc(Game.C(op).name)}</b></div></div>`; }
  if (ids.length) { const c = Game.C(ids[0]);
    return `<div class="mh mh-cl" style="--c1:${col(c.id)};--c2:${col2(c.id)}">${crest(c.id, 88)}<div><span class="mh-k">${ic(KICON[m.kind] || 'mail')} ${esc(m.from)}</span><b class="mh-nm">${esc(c.name)}</b>${c.lg ? `<span class="mu sm">${esc((Game.L(c.lg) || {}).name || '')}</span>` : ''}</div><div class="mh-wm">${crest(c.id, 220)}</div></div>`; }
  const base = me ? col(me) : '#2A3A4A';
  return `<div class="mh mh-k0" style="--c1:${base};--c2:${me ? col2(me) : '#0E1822'}"><span class="mh-ic">${ic(KICON[m.kind] || 'mail')}</span><div><span class="mh-k">${esc(m.from)}</span><b class="mh-nm sm">${esc(m.title)}</b></div>${me ? `<div class="mh-wm">${crest(me, 220)}</div>` : ''}</div>`;
};
UI.mailThumb = function (m) {
  if (m.pid) { const p = Game.P(m.pid); if (p) return `<span class="ibx-th">${face(p, 30)}</span>`; }
  const ids = clubsIn(m.title + ' ' + m.body, 'm' + m.id).filter(id => id !== Game.S.club);
  if (ids.length) return `<span class="ibx-th">${crest(ids[0], 28)}</span>`;
  return `<span class="ibx-th ic">${ic(KICON[m.kind] || 'mail')}</span>`;
};

// ---- son maçlar ve durum
function myPlayed() { const S = Game.S; if (!S.club) return []; return Game.allFixturesOf(S.club).filter(m => m.hg != null && m.ag != null); }
function resOf(m) { const S = Game.S, home = m.h === S.club; const g = home ? m.hg : m.ag, o = home ? m.ag : m.hg; return { g, o, opp: home ? m.a : m.h, home, r: g > o ? 'W' : g < o ? 'L' : 'D', m }; }
function situation() {
  const S = Game.S, me = Game.myClub(); const pl = myPlayed(); const rs = pl.map(resOf); const last = rs[rs.length - 1];
  const form = rs.slice(-5).map(r => r.r); let streak = 0, sk = last ? last.r : null; for (let i = rs.length - 1; i >= 0 && rs[i].r === sk; i--) streak++;
  let pos = null, n = 0; try { const tb = Game.table(me.lg); n = tb.length; pos = tb.findIndex(r => r.id === me.id) + 1; } catch (e) {}
  const sq = Game.squad(S.club); const top = sq.slice().sort((a, b) => (b.st.goals || 0) - (a.st.goals || 0))[0];
  const mgr = (S.me && S.me.name) || 'Hoca'; const sur = mgr.split(' ').slice(-1)[0];
  return { me, last, form, streak, sk, pos, n, top, mgr, sur, conf: S.board ? S.board.conf : 50, rs };
}

// ---- sosyal medya gönderileri
const FIRST = ['Emre', 'Burak', 'Can', 'Deniz', 'Mert', 'Selin', 'Ece', 'Kaan', 'Onur', 'Zeynep', 'Baran', 'Cem', 'Ozan', 'İrem', 'Tolga', 'Elif'];
const LAST = ['Yılmaz', 'Kaya', 'Demir', 'Şahin', 'Çelik', 'Aydın', 'Arslan', 'Doğan', 'Kurt', 'Özkan', 'Koç', 'Polat'];
const slug = s => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ı/g, 'i').replace(/[^A-Za-z0-9]/g, '');
function posts() {
  const S = Game.S; if (!S.club) return [];
  const x = situation(); const me = x.me, L = x.last; const sd = S.date; const out = [];
  const tag = '#' + slug(me.short || me.name); const opp = L ? Game.C(L.opp) : null;
  const v = { club: me.name, mgr: x.mgr, sur: x.sur, opp: opp ? opp.name : '', sc: L ? `${L.g}-${L.o}` : '', top: x.top ? Game.shortN(x.top.name) : '', tg: x.top ? x.top.st.goals || 0 : 0, pos: x.pos || '-', n: x.n, st: x.streak, tag };
  const fan = (i) => ({ n: `${me.short || me.name} ${['Tribün', 'Taraftar', 'Sevdası', 'Aşkı', 'Gündemi', 'Ultras', 'Haber', 'Sesi'][(hash(sd) + i) % 8]}`, h: '@' + slug(me.short || me.name).toLowerCase() + pickOf(['_tribun', 'fan', '1907', '_sesi', 'cular'], sd + 'h' + i), cid: me.id, k: 'fan' });
  const per = (i, role) => { const f = pickOf(FIRST, sd + role + i), l = pickOf(LAST, sd + 'l' + role + i); return { n: `${f} ${l}`, h: '@' + slug(f + l).toLowerCase(), k: role, ini: f[0] + l[0] }; };
  const T = {
    winBig: ['{opp} karşısında {sc}! Bu takım uçuyor, {sur} hocam ellerine sağlık 🔥 {tag}', 'Böyle bir {club} izlemeyeli çok olmuştu. {sc}, hak edilmiş galibiyet. {tag}', '{sc}! Rakip ne yapacağını şaşırdı. {sur} taktikte bir numara.'],
    win: ['3 puan cebimizde. {opp} maçı zor geçti ama bu takımın karakteri var. {tag}', 'Galibiyet galibiyettir, {sc}. Devam {tag}', '{top} yine sahnede. Bu sezon {tg} gol, kral oyuncu.'],
    draw: ['{opp} ile {sc}. Kazanabileceğimiz bir maçtı, değişiklikler geç geldi.', 'Bir puan da puandır ama böyle olmaz {sur} hocam. {tag}', 'Beraberlik… Oyun var, skor yok.'],
    loss: ['{opp} karşısında {sc}. Bu kadroyla bu oyun kabul edilemez. {tag}', '{sur} hocam, bu taktik ne? Oyuncular sahada kaybolmuş durumda.', 'Yenildik ama takımın arkasındayız. Haftaya toparlanırız {tag}'],
    lossBig: ['{sc}… Yönetim artık bir şey söylemeli. #{surOut}', 'Utanç verici bir mağlubiyet. {sur} istifa! #{surOut}', 'Bu skoru hak etmedik desem yalan olur. Kötü günler.'],
    streakW: ['{st} maçtır kazanıyoruz! {sur} doğru adam, sezon sonunu bekleyin {tag}', 'Seri devam ediyor: art arda {st} galibiyet. Bu ligin en formda takımı biziz.'],
    streakL: ['Üst üste {st} mağlubiyet. Bir şeylerin değişmesi lazım.', '{st} maçtır kazanamıyoruz, {sur} hoca sorumluluğu almalı. #{surOut}'],
    top: ['{pos}. sıradayız, hedef zirve! {tag}', 'Puan tablosunda {pos}. sıra. Bu kadroyla yeter mi?'],
    pre: ['Yeni sezon, yeni heyecan. {sur} hocaya güveniyoruz {tag}', '{club} taraftarı olarak tek isteğimiz mücadele. Gerisi gelir.']
  };
  v.surOut = slug(x.sur) + 'Out';
  const k = !L ? 'pre' : L.r === 'W' ? (L.g - L.o >= 3 ? 'winBig' : 'win') : L.r === 'D' ? 'draw' : (L.o - L.g >= 3 ? 'lossBig' : 'loss');
  for (let i = 0; i < 3; i++) out.push(Object.assign(fan(i), { t: fill(pickOf(T[k], sd + k + i), v) }));
  if (x.streak >= 3 && x.sk === 'W') out.push(Object.assign(fan(5), { t: fill(pickOf(T.streakW, sd + 'sw'), v) }));
  if (x.streak >= 3 && x.sk === 'L') out.push(Object.assign(fan(6), { t: fill(pickOf(T.streakL, sd + 'sl'), v) }));
  if (x.pos) out.push(Object.assign(fan(7), { t: fill(pickOf(T.top, sd + 'tp'), v) }));
  // gazeteci ve yorumcular
  const J = per(1, 'gaz'), P = per(2, 'yor');
  if (L) out.push(Object.assign(J, { k: 'gaz', t: fill(pickOf(L.r === 'W' ? ['{club}, {opp} karşısında {sc} kazandı. Teknik direktör {mgr} maç sonu oyuncularını tek tek tebrik etti.', 'Kulis: {club} yönetimi {mgr}’ın çalışmalarından memnun.'] : L.r === 'D' ? ['{club} - {opp}: {sc}. {mgr} maç sonunda “Daha iyisini yapabilirdik” dedi.', 'Kulis: {club} yönetimi önümüzdeki iki maçı yakından takip edecek.'] : ['{club}, {opp} karşısında {sc} yenildi. Soyunma odasında sert konuşmalar yapıldığı öğrenildi.', 'Kulis: Yönetimde {mgr} için sabırlar azalıyor.'], sd + 'j'), v) }));
  out.push(Object.assign(P, { k: 'yor', t: x.conf >= 65 ? fill(pickOf(['{mgr} bu takıma kimlik kazandırdı. Oyun planı net, oyuncular ne yapacağını biliyor.', '{club} ligin en düzenli takımlarından. {sur} ekolü oturuyor.'], sd + 'p'), v) : x.conf >= 35 ? fill(pickOf(['{club}’da her şey yolunda görünmüyor ama kadronun potansiyeli yüksek. {sur} sabır istiyor.', '{sur}’ın sistemi kâğıt üstünde güzel, sahaya yansıması zaman alıyor.'], sd + 'p'), v) : fill(pickOf(['Açık konuşayım: {club} bu oyunla hedeflerine ulaşamaz. {sur} değişim yapmalı.', '{mgr} için kritik günler. Yönetimin sabrı tükeniyor.'], sd + 'p'), v) }));
  if (opp && L) { const rf = { n: `${opp.short || opp.name} Taraftar`, h: '@' + slug(opp.short || opp.name).toLowerCase() + '_fan', cid: opp.id, k: 'rakip' };
    out.push(Object.assign(rf, { t: fill(L.r === 'W' ? pickOf(['{club} şanslı galibiyet aldı, hakem de yardım etti. Haftaya görüşürüz.', 'Bugün bizim günümüz değildi. Tebrikler {club}.'], sd + 'r') : pickOf(['{sc}! {club} taraftarı nerede? 😂', '{club} bugün sahada yoktu. Kolay maç.'], sd + 'r'), v) })); }
  if (x.top && (x.top.st.goals || 0) >= 3) out.push(Object.assign(per(3, 'ist'), { k: 'ist', t: fill(`{top} bu sezon {tg} gole ulaştı. Kariyerinin en verimli dönemini yaşıyor. ${'#' + slug(x.top.name)}`, v), pid: x.top.id }));
  return out.map((p, i) => Object.assign(p, { likes: 40 + hash(sd + 'lk' + i) % (p.k === 'fan' ? 2400 : 900), rt: 5 + hash(sd + 'rt' + i) % 300, ago: 1 + (hash(sd + 'ag' + i) % 11) }));
}
function trend() {
  const x = situation(); if (!x.me) return []; const t = ['#' + slug(x.me.short || x.me.name)];
  if (x.last) t.push('#' + slug(x.me.short || x.me.name) + slug(Game.C(x.last.opp).short || Game.C(x.last.opp).name));
  if (x.conf < 35) t.push('#' + slug(x.sur) + 'Out'); else if (x.conf > 70) t.push('#' + slug(x.sur) + 'Kalsın');
  if (x.top && (x.top.st.goals || 0) >= 2) t.push('#' + slug(x.top.name.split(' ').slice(-1)[0]));
  return t;
}

// ---- ekran
const ROLE = { fan: 'Taraftar', gaz: 'Gazeteci', yor: 'Yorumcu', rakip: 'Rakip taraftar', ist: 'İstatistik' };
function avatarOf(p) {
  if (p.pid) { const pl = Game.P(p.pid); if (pl) return `<span class="so-av">${face(pl, 40)}</span>`; }
  if (p.cid) return `<span class="so-av" style="--ac:${col(p.cid)}">${crest(p.cid, 30)}</span>`;
  return `<span class="so-av ini" style="--ac:hsl(${hash(p.n) % 360} 45% 38%)">${esc(p.ini || p.n.slice(0, 2))}</span>`;
}
function postHtml(p) {
  return `<article class="so-p">${avatarOf(p)}<div class="grow" style="min-width:0"><div class="so-ph"><b class="ell">${esc(p.n)}</b><span class="mu xs ell">${esc(p.h || '')} · ${p.ago} sa</span><span class="so-role r-${p.k}">${ROLE[p.k] || ''}</span></div>
    <p>${esc(p.t).replace(/(#\w+)/g, '<span class="so-tag">$1</span>')}</p><div class="so-ft"><span>${ic('chat')} ${Math.round(p.rt / 3)}</span><span>↻ ${p.rt}</span><span>♥ ${p.likes >= 1000 ? (p.likes / 1000).toFixed(1) + 'B' : p.likes}</span></div></div></article>`;
}
function matchCard(m, big) {
  const S = Game.S; const r = S.club && (m.h === S.club || m.a === S.club) ? resOf(m) : null;
  return `<div class="nw-mc ${big ? 'big' : ''} ${r ? 'r-' + r.r : ''}" style="--c1:${col(m.h)};--c2:${col(m.a)}"><div class="nw-t">${crest(m.h, big ? 72 : 34)}<b class="ell">${esc(Game.C(m.h).name)}</b></div><div class="nw-sc">${m.hg}<i>-</i>${m.ag}</div><div class="nw-t r"><b class="ell">${esc(Game.C(m.a).name)}</b>${crest(m.a, big ? 72 : 34)}</div></div>`;
}
function headline(r) {
  const me = Game.myClub().name, op = Game.C(r.opp).name; const d = r.g - r.o; const sd = r.m.d + 'hl';
  if (d >= 3) return pickOf([`${me} geçit vermedi: ${op} karşısında farklı zafer`, `${me}'dan ${op}'a gol yağmuru`], sd);
  if (d > 0) return pickOf([`${me}, ${op} engelini aştı`, `${me} 3 puanı ${r.home ? 'evinde' : 'deplasmanda'} aldı`], sd);
  if (d === 0) return pickOf([`${me} ile ${op} yenişemedi`, `${me}, ${op} deplasmanından 1 puanla döndü`].slice(0, r.home ? 1 : 2), sd);
  if (d <= -3) return pickOf([`${me} ${op} karşısında dağıldı`, `${me} için kâbus gibi gece`], sd);
  return pickOf([`${me}, ${op} karşısında puan kaybetti`, `${op}, ${me}'ı mağlup etti`], sd);
}
function newsCard(n, i, lead) {
  const ids = clubsIn(n.title + ' ' + (n.body || ''), 'n' + n.date + n.title);
  const vis = ids.length ? `<div class="nw-vis" style="--c1:${col(ids[0])};--c2:${ids[1] ? col(ids[1]) : col2(ids[0])}">${crest(ids[0], lead ? 96 : 54)}${ids[1] ? crest(ids[1], lead ? 96 : 54) : ''}</div>` : `<div class="nw-vis gen">${ic(/transfer|imza|kirala/i.test(n.title) ? 'transfer' : /kovul|istifa|teknik/i.test(n.title) ? 'job' : /şampiyon|kupa/i.test(n.title) ? 'trophy' : 'mail')}</div>`;
  return `<article class="nw-c ${lead ? 'lead' : ''}">${vis}<div class="nw-tx"><span class="mu xs">${esc(Game.fmtDate(n.date))}</span><b>${esc(n.title)}</b>${n.body ? `<p>${esc(strip(n.body)).slice(0, lead ? 260 : 120)}</p>` : ''}</div></article>`;
}
function lastRound() {
  const S = Game.S, me = Game.myClub(); if (!me) return null; const rounds = S.fixtures[me.lg] || [];
  let best = null; for (const r of rounds) if (r.filter(m => m.hg != null).length >= Math.max(1, r.length / 2)) best = r; return best ? best.filter(m => m.hg != null) : null;
}
UI.screen('news', function () {
  const S = Game.S; const [tb, tab] = UI.seg('nwT', [['head', 'Manşetler'], ['soc', 'Sosyal medya'], ['res', 'Sonuçlar']], UI.tab.nwT || 'head');
  let body = '';
  if (tab === 'head') {
    const rs = S.club ? myPlayed().slice(-3).reverse().map(resOf) : [];
    const lead = rs[0];
    const leadH = lead ? `<article class="nw-hero" style="--c1:${col(lead.m.h)};--c2:${col(lead.m.a)}"><span class="nw-kick">${esc(Game.compName ? Game.compName(lead.m.comp) : '')} · ${esc(Game.fmtDate(lead.m.d))}</span><h2>${esc(headline(lead))}</h2>${matchCard(lead.m, true)}
      <p>${esc(lead.r === 'W' ? `${S.me.name} yönetimindeki ekip sahadan galibiyetle ayrıldı.` : lead.r === 'D' ? `İki takım da üstünlük kuramadı. ${S.me.name} maç sonunda oyuncularının mücadelesini övdü.` : `${S.me.name} maç sonunda sorumluluğu üstlendi: “Bu sonuçtan ben sorumluyum.”`)}</p></article>` : '';
    const more = rs.slice(1).map(r => `<article class="nw-c"><div class="nw-vis" style="--c1:${col(r.m.h)};--c2:${col(r.m.a)}">${crest(r.m.h, 38)}<span class="nw-vsc">${r.m.hg}-${r.m.ag}</span>${crest(r.m.a, 38)}</div><div class="nw-tx"><span class="mu xs">${esc(Game.fmtDate(r.m.d))}</span><b>${esc(headline(r))}</b></div></article>`).join('');
    const ns = S.news.slice(0, 24);
    body = `<div class="nw-grid">${leadH || (ns[0] ? newsCard(ns[0], 0, true) : '')}<div class="nw-side">${more}${ns.slice(leadH ? 0 : 1, leadH ? 3 : 4).map((n, i) => newsCard(n, i)).join('')}</div></div>
      <h3 class="nw-sec">Futbol dünyası</h3><div class="nw-cards">${ns.slice(leadH ? 3 : 4).map((n, i) => newsCard(n, i)).join('') || '<div class="empty sm">Henüz haber yok.</div>'}</div>`;
  } else if (tab === 'soc') {
    const ps = posts(); const tr = trend();
    body = `<div class="so-wrap"><div class="so-feed">${ps.map(postHtml).join('') || '<div class="empty">Henüz konuşulacak bir şey yok. İlk maçından sonra herkes seni konuşacak.</div>'}</div>
      <aside class="so-side"><div class="card"><h3>Gündem</h3>${tr.map((t, i) => `<div class="so-tr"><span class="mu xs">${i + 1} · Futbol gündemi</span><b>${esc(t)}</b><span class="mu xs">${(1 + hash(S.date + t) % 40) / 2} B gönderi</span></div>`).join('')}</div>
      ${S.club ? `<div class="card sm-mood"><h3>Taraftarın nabzı</h3>${(() => { const c = S.board ? S.board.conf : 50; const f = Math.round((S.fans && S.fans.mood != null ? S.fans.mood : c)); return `<div class="so-bar"><i style="width:${clamp(f, 3, 100)}%"></i></div><span class="mu sm">${f >= 70 ? 'Taraftar seni çok seviyor.' : f >= 45 ? 'Taraftar temkinli, sonuç bekliyor.' : 'Taraftar sabırsızlanıyor.'}</span>`; })()}</div>` : ''}</aside></div>`;
  } else {
    const r = lastRound(); const me = S.club ? Game.myClub() : null;
    if (!r || !r.length) body = '<div class="empty">Ligde henüz maç oynanmadı.</div>';
    else { const up = r.slice().sort((a, b) => { const u = m => { const w = m.hg > m.ag ? m.h : m.hg < m.ag ? m.a : null; if (!w) return 0; const l = w === m.h ? m.a : m.h; return (Game.C(l).rep || 0) - (Game.C(w).rep || 0); }; return u(b) - u(a); })[0];
      const hi = r.slice().sort((a, b) => (b.hg + b.ag) - (a.hg + a.ag))[0];
      body = `<div class="nw-res-h"><b>${esc(Game.L(me.lg).name)}</b><span class="mu sm">${r[0].r ? r[0].r + '. hafta' : ''} · ${esc(Game.fmtDate(r[0].d))}</span></div>
        <div class="nw-hl">${up && r.length >= 4 ? `<div class="nw-hlc"><span class="nw-kick">Haftanın sürprizi</span>${matchCard(up)}</div>` : ''}${hi && hi !== up && r.length >= 4 ? `<div class="nw-hlc"><span class="nw-kick">En gollü maç</span>${matchCard(hi)}</div>` : ''}</div>
        <div class="nw-rs">${r.map(m => matchCard(m)).join('')}</div>`; }
  }
  return UI.ph('Haberler', 'Manşetler, sosyal medya ve sonuçlar') + `<div class="nw-tabs">${tb}</div>${body}`;
});
})();
