/* Menajer — sözleşme görüşme odası: transfer sonrası kişisel şartlar, sözleşme yenileme ve teknik ekip alımı.
   Tek bir masa: karşı tarafın (menajer ya da adayın kendisi) talepleri, sabrı, karşı önerileri ve sohbet geçmişi. */
(function () {
'use strict';
const Game = window.Game, UI = window.UI;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const money = v => Game.money(v);
const r10k = v => Math.round(v / 1e4) * 1e4;
const r50 = v => Math.round(v / 50) * 50;
const wf = v => v < 1e5 ? '€' + Math.round(v).toLocaleString('tr-TR') : money(v);
const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const ORD = ['young', 'sub', 'rot', 'key', 'star'];
const hsh = (n) => { let x = (n * 2654435761) >>> 0; x ^= x >>> 15; return x >>> 0; };
const pickS = (a, seed) => a[hsh(seed) % a.length];

// ---------- karşı taraf ----------
const AF = ['Marco', 'Rafael', 'Luca', 'Diego', 'Samuel', 'Ahmet', 'Volkan', 'Pierre', 'Hans', 'Tomás', 'Erik', 'Can', 'Nikola', 'Adrien', 'Bruno', 'Kerem', 'Selin', 'Ana', 'Lena', 'Duygu'];
const AL = ['Ferreira', 'Kovač', 'Rossetti', 'Demirtaş', 'Laurentin', 'Weberling', 'Okafor', 'Novaković', 'Lindqvist', 'Barros', 'Aydemir', 'Castell', 'Moreau', 'Varga', 'Halvorsen', 'Ekinci'];
const STY = [
  { k: 'hard', n: 'Sert pazarlıkçı', thr: 0.025, give: 0.82, d: 'Taleplerinden zor taviz verir, düşük tekliflere sert tepki gösterir.' },
  { k: 'fair', n: 'Makul', thr: 0, give: 0.7, d: 'Mantıklı tekliflere açıktır; ortada buluşmayı sever.' },
  { k: 'soft', n: 'Uzlaşmacı', thr: -0.025, give: 0.58, d: 'Anlaşma yapmayı önemser, karşı öneride cömerttir.' }];
function agentOf(pid) { const h = hsh(pid + 17); return { name: AF[h % AF.length] + ' ' + AL[(h >>> 5) % AL.length], sty: STY[(h >>> 9) % 3] }; }

// ---------- oturumlar ----------
function yrsFor(age) { return age <= 23 ? 5 : age <= 28 ? 4 : age <= 31 ? 3 : age <= 33 ? 2 : 1; }
function sess(k, id) {
  const S = Game.S; id = +id || id;
  if (k === 'tr') {
    const o = S.offers.find(x => x.id === +id); if (!o) return null; const p = Game.P(o.pid); if (!p) return null;
    const d = o.terms; if (!d) return null; const ag = agentOf(p.id); const loan = o.type === 'loan';
    if (!o.ct) o.ct = { log: [{ s: 'them', t: opening('tr', p, d, ag, loan) }], pat: 4, max: 4, counter: null, draft: null };
    return { k, id: o.id, o, p, d, ag, loan, st: o.ct, terms: loan ? ['wage', 'status'] : ['wage', 'years', 'status', 'bonus', 'agent', 'clause'], over: o.stage !== 'contract' };
  }
  if (k === 're') {
    const p = Game.P(+id); if (!p || p.club !== S.club) return null; S.renew = S.renew || {};
    let st = S.renew[p.id]; const ban = st && st.ban && S.date < st.ban;
    if (st && st.over && !ban && st.odate !== S.date) st = S.renew[p.id] = null;
    if (!st) {
      const status = S.status[p.id] || Game.suggestStatus(p); const amb = p.ps.amb / 20;
      const wage = r50(Game.wageDemand(p, S.club, status) * (p.wantAway ? 1.15 : 1));
      const interest = clamp(0.62 + (p.ps.loy - 10) / 30 - (p.wantAway ? 0.35 : 0) + (p.morale - 60) / 220, 0.05, 0.97);
      const d = { wage, years: yrsFor(Game.age(p)), status, bonus: r10k(wage * (3 + amb * 6)), agent: r10k(wage * 3), clause: p.ps.amb >= 14 && Game.myClub().rep < 75 ? r10k(Game.marketValue(p) * 2.5) : 0, interest };
      st = S.renew[p.id] = { d, log: [], pat: 4, max: 4, counter: null, draft: null, date: S.date };
      st.log.push({ s: 'them', t: opening('re', p, d, agentOf(p.id)) });
    }
    return { k, id: p.id, p, d: st.d, ag: agentOf(p.id), st, terms: ['wage', 'years', 'status', 'bonus', 'agent', 'clause'], over: !!(st.over || ban), ban };
  }
  if (k === 'st') {
    const s = (S.staffPool || []).find(x => x.id === id) || (S.stNeg && S.stNeg[id] && S.stNeg[id].s); if (!s) return null; S.stNeg = S.stNeg || {};
    let st = S.stNeg[s.id];
    if (!st) { const d = { wage: Game.staffDemand(s), years: s.age >= 56 ? 1 : s.age >= 46 ? 2 : 3, interest: Game.staffInterest(s) };
      st = S.stNeg[s.id] = { d, log: [], pat: 3, max: 3, counter: null, draft: null, sid: s.id }; st.log.push({ s: 'them', t: opening('st', s, d) }); }
    return { k, id: s.id, s, d: st.d, ag: null, st, terms: ['wage', 'years'], over: !!st.over };
  }
  return null;
}
function lvl(i) { return i > 0.72 ? 'Çok istekli' : i > 0.48 ? 'İlgili' : i > 0.26 ? 'Kararsız' : 'İsteksiz'; }
function opening(k, p, d, ag, loan) {
  const me = Game.myClub(); const stN = d.status ? Game.STATUS.find(x => x.k === d.status).n.toLowerCase() : '';
  if (k === 'st') return d.interest > 0.6 ? `Teklifiniz için teşekkürler, ${me.name} gibi bir kulüpte çalışmak isterim. Haftalık ${wf(d.wage)} civarı ve ${d.years} yıllık bir sözleşme düşünüyorum.`
    : d.interest > 0.35 ? `Görüşmeye açığım ama acele etmiyorum. Beklentim haftalık ${wf(d.wage)} ve ${d.years} yıl.` : `Açık konuşayım, şu an başka seçeneklerim de var. Beni ikna etmek için haftalık en az ${wf(d.wage)} gerekecek.`;
  const who = `${p.name.split(' ').slice(-1)[0]}`;
  const tone = d.interest > 0.72 ? `${who} ${me.name} projesine çok sıcak bakıyor.` : d.interest > 0.48 ? `${who} kulübünüzü ciddi bir seçenek olarak görüyor.` : d.interest > 0.26 ? `${who} henüz karar vermiş değil, masada başka seçenekler de var.` : `Dürüst olmak gerekirse ${who} bu hamleye pek istekli değil.`;
  if (k === 're') return `${ag.name}, ${p.name}'in menajeri. ${d.interest > 0.6 ? 'Müvekkilim kulüpte kalmak istiyor.' : d.interest > 0.35 ? 'Müvekkilim seçeneklerini değerlendiriyor.' : 'Müvekkilim gelecek planlarından emin değil.'} Yeni sözleşmede haftalık ${wf(d.wage)}, ${d.years} yıl ve ${stN} rolü bekliyoruz.${d.bonus ? ` İmza ücreti ${money(d.bonus)}.` : ''}`;
  return `${ag.name}, ${p.name}'i temsil ediyorum. ${tone} ${loan ? `Kiralık dönem için haftalık ${wf(d.wage)} ve ${stN} rolü istiyoruz.` : `Haftalık ${wf(d.wage)}, ${d.years} yıllık sözleşme, ${stN} rolü ve ${money(d.bonus)} imza parası talebimiz var.`}`;
}

// ---------- puanlama ----------
function thr(c) { return 0.98 + (c.ag ? c.ag.sty.thr : 0); }
function score(c, t) {
  const d = c.d, issues = []; let sc = 0;
  const wr = t.wage / d.wage; sc += c.k === 'st' ? Math.min(wr, 1.25) * 0.8 - 0.3 : Math.min(wr, 1.3) * 0.5; if (wr < 0.97) issues.push(['wage', `haftalık ${wf(d.wage)} civarı bir maaş`]);
  if (c.k !== 'st') { const sd = ORD.indexOf(t.status) - ORD.indexOf(d.status); sc += clamp(sd, -2, 1) * 0.12; if (sd < 0) issues.push(['status', `en az "${Game.STATUS.find(x => x.k === d.status).n}" rolü`]); }
  if (c.terms.includes('bonus')) {
    const br = d.bonus ? (t.bonus || 0) / d.bonus : 1; sc += Math.min(br, 1.3) * 0.15 - 0.15; if (br < 0.9) issues.push(['bonus', `${money(d.bonus)} imza parası`]);
    const ar = d.agent ? (t.agent || 0) / d.agent : 1; sc += Math.min(ar, 1.2) * 0.1 - 0.1; if (ar < 0.85) issues.push(['agent', `${money(d.agent)} menajer komisyonu`]);
    if (d.clause && (!t.clause || t.clause > d.clause * 1.3)) { sc -= 0.06; issues.push(['clause', `${money(d.clause)} civarında serbest kalma maddesi`]); }
  }
  if (c.terms.includes('years')) { const yd = Math.abs(t.years - d.years); sc -= yd * (c.k === 'st' ? 0.04 : 0.03); if (yd >= 2) issues.push(['years', `${d.years} yıllık sözleşme`]); }
  sc += 0.5 + (d.interest - 0.5) * 0.25 + (Game.mA('neg') - 10) * 0.007;
  return { sc, issues };
}
Game.ctScore = (k, id, t) => { const c = sess(k, id); return c ? score(c, t) : null; };
function budgets(c, t) {
  const S = Game.S, me = Game.myClub(); const wages = Game.squad(S.club).reduce((s, q) => s + q.wage, 0) + (Game.staffWages ? Game.staffWages() : 0);
  let cur = 0; if (c.k === 're') cur = c.p.wage; if (c.k === 'st' && c.s.role !== 'sct' && S.staff[c.s.role]) cur = S.staff[c.s.role].wage;
  const myW = c.k === 'tr' && c.loan ? t.wage * c.o.wagePct / 100 : t.wage;
  const wLeft = me.wageBudget - wages + cur; const up = (t.bonus || 0) + (t.agent || 0);
  const tLeft = me.budget - (c.k === 'tr' ? Game.payPlan(c.o.fee || 0, c.o.inst || 0, c.o.down).now : 0);
  return { wLeft, myW, up, tLeft, wOk: myW <= wLeft * 1.02 + 1, tOk: up <= tLeft };
}
const sumT = (c, t) => { const a = [`haftalık ${wf(t.wage)}`]; if (c.terms.includes('years')) a.push(`${t.years} yıl`); if (t.status) a.push(Game.STATUS.find(x => x.k === t.status).n.toLowerCase() + ' rolü'); if (t.bonus) a.push(`${money(t.bonus)} imza`); if (t.agent) a.push(`${money(t.agent)} komisyon`); if (t.clause) a.push(`${money(t.clause)} serbest kalma maddesi`); return a.join(', '); };
const R_ACC = ['Tamam, anlaştık. Elinizi sıkıyorum.', 'Bu şartlar bizim için uygun. Hayırlı olsun.', 'Anlaştık. Müvekkilim çok mutlu olacak.'];
const R_CLOSE = ['Yaklaştık ama henüz orada değiliz.', 'Bu teklif masada konuşulabilir, ama birkaç noktada daha adım atmanız lazım.', 'Fena değil. Yine de beklentimizin biraz altında.'];
const R_FAR = ['Bu teklif beklentimizin çok uzağında.', 'Açıkçası bunu ciddi bir teklif olarak görmüyoruz.', 'Bu rakamlarla konuşmaya devam etmemiz zor.'];
function finalize(c, t) {
  const S = Game.S, me = Game.myClub();
  if (c.k === 'tr') { c.o.stage = 'medical'; c.o.final = t; c.o.due = Game.addDays(S.date, 1); return `${c.p.name} ile kişisel şartlarda anlaşma sağlandı. Yarın sağlık kontrolünden geçecek.`; }
  if (c.k === 're') { const p = c.p; p.wage = t.wage; p.contract = Game.seasonYear() + t.years - 1; p.clause = t.clause || 0; S.status[p.id] = t.status; const up = (t.bonus || 0) + (t.agent || 0); me.budget -= up; me.balance -= up;
    p.morale = clamp(p.morale + 8, 0, 100); p.wantAway = false; c.st.done = true; c.st.over = true; c.st.odate = S.date;
    Game.mail('Sportif direktör', `${p.name} sözleşmesini uzattı`, `${p.name} yeni sözleşmeye imza attı.<br>Maaş: <b>${wf(t.wage)}/hafta</b> · Bitiş: ${p.contract} yazı<br>Rol: ${Game.STATUS.find(x => x.k === t.status).n}${t.bonus ? '<br>İmza parası: ' + money(t.bonus) : ''}${t.agent ? '<br>Menajer ücreti: ' + money(t.agent) : ''}${t.clause ? '<br>Serbest kalma maddesi: ' + money(t.clause) : ''}`, 'transfer', { pid: p.id });
    return `${p.name} sözleşmesini ${p.contract} yazına kadar uzattı.`; }
  if (c.k === 'st') { const s = c.s, R = s.role; S.staffPool = S.staffPool.filter(x => x !== s); s.wage = t.wage; s.contract = Game.seasonYear() + t.years - 1; s.joined = S.date;
    let old = null; if (R === 'sct') S.staff.sct.push(s); else { old = S.staff[R]; S.staff[R] = s; }
    if (old) { S.staffPool.push(old); Game.payStaffOff(old); }
    const rn = Game.STAFF_ROLES[R].n.toLowerCase(); Game.news(`${me.name} ekibine ${rn} katıldı`, `${s.name}, ${me.name} teknik ekibine ${rn} olarak katıldı.`);
    c.st.done = true; c.st.over = true; c.st.s = s; return `${s.name} ekibe katıldı.${old ? ` ${old.name} ile yollar ayrıldı.` : ''}`; }
}
Game.ctPropose = function (k, id, t, useCounter) {
  const c = sess(k, id); if (!c || c.over) return { res: 'err', msg: 'Görüşme artık geçerli değil.' };
  const S = Game.S, st = c.st; t = Object.assign({}, useCounter ? st.counter : t);
  if (c.k === 'st' && c.s.role === 'sct' && S.staff.sct.length >= Game.maxScouts()) return { res: 'err', msg: `Yönetim en fazla ${Game.maxScouts()} gözlemciye izin veriyor.` };
  const b = budgets(c, t);
  if (!b.wOk) return { res: 'err', msg: `Bu maaş haftalık maaş bütçesini aşıyor. Kalan: ${money(Math.max(0, b.wLeft))}/hafta.` };
  if (!b.tOk) return { res: 'err', msg: `İmza parası ve menajer ücreti transfer bütçesinden ödenir; kalan bütçe ${money(Math.max(0, b.tLeft))}.` };
  st.log.push({ s: 'me', t: useCounter ? 'Karşı önerinizi kabul ediyoruz.' : `Teklifimiz: ${sumT(c, t)}.` });
  st.counter = null; st.rounds = (st.rounds || 0) + 1;
  const seed = (c.id * 31 + st.rounds * 7);
  if (c.k === 'tr' && c.d.interest < 0.12 && st.rounds === 1 && hsh(seed) % 10 < 7) return walk(c, `${c.p.name}, ${Game.myClub().name}'e gelmeyi düşünmüyor. Kulübün şu anki seviyesini kariyeri için yeterli bulmuyor.`);
  const r = score(c, t); const T = thr(c);
  if (useCounter || r.sc >= T) { const msg = finalize(c, t); st.log.push({ s: 'them', t: pickS(R_ACC, seed) }); st.over = true; return { res: 'accept', msg }; }
  st.pat -= r.sc < 0.78 ? 2 : 1;
  if (st.pat <= 0) return walk(c, `${c.ag ? c.ag.name + ' masadan kalktı' : c.s.name + ' görüşmeyi sonlandırdı'}: ${r.issues.map(x => x[1]).join(', ') || 'teklif yetersiz'} bekleniyordu.`);
  const iss = r.issues.map(x => x[1]); const want = iss.length ? ` Bizim için önemli olan: ${iss.join('; ')}.` : ' Genel olarak teklifin biraz daha iyileşmesi gerekiyor.';
  if (r.sc >= T - 0.14) { // karşı öneri: talepler ile teklif arasında bir nokta
    const g = c.ag ? c.ag.sty.give : 0.7, d = c.d, ct = Object.assign({}, t);
    const mid = (a, b) => a + (b - a) * g;
    for (const [k2] of r.issues) { if (k2 === 'wage') ct.wage = r50(mid(t.wage, d.wage)); if (k2 === 'bonus') ct.bonus = r10k(mid(t.bonus || 0, d.bonus)); if (k2 === 'agent') ct.agent = r10k(mid(t.agent || 0, d.agent)); if (k2 === 'years') ct.years = d.years; if (k2 === 'status') ct.status = d.status; if (k2 === 'clause') ct.clause = d.clause; }
    let guard = 0; while (score(c, ct).sc < T && guard++ < 8) { ct.wage = r50(ct.wage + (d.wage - ct.wage) * 0.5 + 50); if (c.terms.includes('bonus')) ct.bonus = r10k(Math.max(ct.bonus || 0, d.bonus * 0.92)); }
    st.counter = ct; st.log.push({ s: 'them', t: `${pickS(R_CLOSE, seed)}${want} Şu şartlarla imzaya hazırız: ${sumT(c, ct)}.`, c: 1 });
    return { res: 'counter' };
  }
  st.log.push({ s: 'them', t: `${pickS(R_FAR, seed)}${want}` }); return { res: 'no' };
};
function walk(c, msg) {
  const S = Game.S; c.st.over = true; c.st.log.push({ s: 'them', t: msg });
  if (c.k === 'tr') c.o.stage = 'dead';
  if (c.k === 're') { c.st.ban = Game.addDays(S.date, 45); c.p.morale = clamp(c.p.morale - 6, 0, 100); }
  if (c.k === 'st') { S.staffPool = S.staffPool.filter(x => x.id !== c.s.id); c.st.s = c.s; }
  return { res: 'walk', msg };
}
Game.ctLeave = function (k, id) { const c = sess(k, id); if (!c || c.over) return; c.st.log.push({ s: 'me', t: 'Şimdilik burada bırakalım.' }); if (c.k === 'tr') { c.o.stage = 'dead'; c.st.over = true; } if (c.k === 're') { c.st.over = true; c.st.odate = Game.S.date; } if (c.k === 'st') { delete Game.S.stNeg[c.id]; } };

// ---------- arayüz ----------
UI.negotiate = function (oid) { UI.closeSheet(); UI.go('ctr', { k: 'tr', id: +oid }); };
UI.act('nego', d => UI.negotiate(+d.id));
UI.act('renew', d => { UI.closeSheet(); UI.go('ctr', { k: 're', id: +d.id }); });
UI.act('staffNeg', d => { UI.closeSheet(); UI.go('ctr', { k: 'st', id: d.id }); });
const TN = { wage: 'Haftalık maaş', years: 'Sözleşme süresi', status: 'Takımdaki rolü', bonus: 'İmza parası', agent: 'Menajer ücreti', clause: 'Serbest kalma maddesi' };
function draftOf(c) { const d = c.d; if (!c.st.draft) c.st.draft = { wage: r50(d.wage * 0.9), years: d.years || 2, status: d.status, bonus: r10k((d.bonus || 0) * 0.8), agent: r10k((d.agent || 0) * 0.85), clause: d.clause || 0 }; return c.st.draft; }
function hint(c, t) {
  const r = score(c, t), T = thr(c); const pid = c.p ? c.p.id : 7;
  const noise = 1 + ((hsh(pid) % 100) / 100 - 0.5) * Math.max(0.02, 0.14 - (Game.mA('neg') - 10) * 0.012);
  const q = r.sc * noise / T; return q >= 1 ? ['Kabul edilebilir', 'var(--win)', 100] : q >= 0.94 ? ['Çok yakın', '#A6D66B', 84] : q >= 0.86 ? ['Yaklaşıyor', 'var(--warn)', 62] : q >= 0.78 ? ['Uzak', '#E8894B', 38] : ['Çok düşük', 'var(--loss)', 14];
}
function termState(c, k, t) { const d = c.d;
  if (k === 'wage') { const r = t.wage / d.wage; return r >= 0.97 ? 'ok' : r >= 0.85 ? 'mid' : 'bad'; }
  if (k === 'status') { const s = ORD.indexOf(t.status) - ORD.indexOf(d.status); return s >= 0 ? 'ok' : s === -1 ? 'mid' : 'bad'; }
  if (k === 'years') { const y = Math.abs(t.years - d.years); return y === 0 ? 'ok' : y === 1 ? 'mid' : 'bad'; }
  if (k === 'bonus' || k === 'agent') { if (!d[k]) return 'ok'; const r = (t[k] || 0) / d[k]; return r >= (k === 'bonus' ? 0.9 : 0.85) ? 'ok' : r >= 0.6 ? 'mid' : 'bad'; }
  if (k === 'clause') { if (!d.clause) return 'ok'; return t.clause && t.clause <= d.clause * 1.3 ? 'ok' : t.clause ? 'mid' : 'bad'; }
}
const DMD = (c, k) => { const d = c.d; return k === 'wage' ? wf(d.wage) + '/hf' : k === 'years' ? d.years + ' yıl' : k === 'status' ? Game.STATUS.find(x => x.k === d.status).n : k === 'clause' ? (d.clause ? money(d.clause) : 'İstemiyor') : money(d[k] || 0); };
function inputOf(c, k, t) {
  if (k === 'years') return `<div class="seg ct-seg">${[1, 2, 3, 4, 5].map(y => `<button class="${t.years === y ? 'on' : ''}" data-cy="${y}">${y}</button>`).join('')}</div>`;
  if (k === 'status') return `<select class="inp ct-sel" data-cs>${Game.STATUS.map(s => `<option value="${s.k}" ${t.status === s.k ? 'selected' : ''}>${s.n}</option>`).join('')}</select>`;
  const step = k === 'wage' ? 50 : k === 'clause' ? 100000 : 10000;
  return `<div class="ct-num"><button data-cm="${k}" data-d="-1" aria-label="Azalt">−</button><input type="number" min="0" step="${step}" data-ci="${k}" value="${t[k] || 0}"><button data-cm="${k}" data-d="1" aria-label="Artır">+</button></div>`;
}
UI.screen('ctr', function (a) {
  const S = Game.S, c = sess(a.k, a.id); if (!c) return UI.ph('Sözleşme görüşmesi') + '<div class="empty">Bu görüşme artık geçerli değil.</div>';
  const face = UI.face, me = Game.myClub(), t = draftOf(c), st = c.st, b = budgets(c, t);
  const who = c.s ? c.s : c.p; const title = c.k === 'st' ? `${esc(c.s.name)} ile görüşme` : c.k === 're' ? `${esc(c.p.name)}: sözleşme yenileme` : `${esc(c.p.name)}: kişisel şartlar`;
  const sub = c.k === 'st' ? Game.STAFF_ROLES[c.s.role].n : c.k === 're' ? `Mevcut sözleşme ${c.p.contract} yazına kadar` : `${c.loan ? 'Kiralık' : c.o.fee ? money(c.o.fee) + ' bonservis' : 'Bedelsiz'} · kulüple anlaşıldı`;
  const pc = c.p && c.p.club ? Game.C(c.p.club) : me;
  const pats = Array.from({ length: st.max }, (_, i) => `<i class="${i < st.pat ? 'on' : ''}"></i>`).join('');
  const [ht, hc, hw] = hint(c, t);
  const total = t.wage * 52 * (c.terms.includes('years') ? t.years : 1) + (t.bonus || 0) + (t.agent || 0);
  const pic = c.s ? (UI.staffAv ? UI.staffAv(c.s, 84) : '') : face(c.p, 84);
  const facts = c.s ? [['Görev', Game.STAFF_ROLES[c.s.role].n], ['Yaş', c.s.age], ['İtibar', c.s.rep], ['Şu anki görevli', c.s.role !== 'sct' && S.staff[c.s.role] ? esc(S.staff[c.s.role].name) + ' · ' + money(S.staff[c.s.role].wage) + '/hf' : '—']]
    : [['Yaş', Game.age(c.p)], ['Piyasa değeri', money(Game.marketValue(c.p))], ['Şu anki maaşı', money(c.p.wage) + '/hf'], ['Sözleşmesi', c.p.contract + (c.p.clause ? ' · madde ' + money(c.p.clause) : '')]];
  const done = st.over && (c.k === 'tr' ? ['medical', 'done', 'agreed', 'wait'].includes(c.o.stage) : st.done);
  let h = UI.ph(title, sub);
  h += `<div class="dl ct">
  <aside class="dl-side">
    <div class="dl-pl" style="--pc:${pc.color}">${pic}<div>${c.p ? `<span class="row" style="gap:6px">${UI.posB ? UI.posB(c.p.pos) : ''}</span>` : `<span class="pill">${Game.STAFF_ROLES[c.s.role].s}</span>`}<h2>${esc(who.name)}</h2>${c.p ? `<div class="sm tx2">${esc(pc.name)}</div>` : `<div>${UI.starsH ? UI.starsH(Game.staffStars(c.s)) : ''}</div>`}</div></div>
    ${facts.map(([k, v]) => `<div class="dl-kv"><span>${k}</span><b>${v}</b></div>`).join('')}
    <div class="ct-agent">${c.ag ? `<span class="ct-ai">${esc(c.ag.name.split(' ').map(x => x[0]).join(''))}</span><div class="grow"><b>${esc(c.ag.name)}</b><div class="mu xs">Menajeri · ${c.ag.sty.n}</div></div>` : `<div class="grow"><b>Doğrudan görüşme</b><div class="mu xs">Aday kendi adına konuşuyor</div></div>`}</div>
    ${c.ag ? `<p class="mu xs" style="margin:6px 0 0">${c.ag.sty.d}</p>` : ''}
    <div class="dl-kv"><span>${c.k === 're' ? 'Kalma isteği' : 'Gelme isteği'}</span><b>${lvl(c.d.interest)}</b></div>
    <div class="dl-kv"><span>Sabır</span><span class="dl-pat">${pats}</span></div>
    <p class="mu xs" style="margin:8px 0 0">Her teklif sabrı bir azaltır, çok düşük teklifler iki. Sabır biterse görüşme kapanır.</p>
  </aside>
  <section class="dl-chat"><div class="dl-ch">${c.ag ? `<span class="ct-ai">${esc(c.ag.name.split(' ').map(x => x[0]).join(''))}</span>` : pic.replace('--s:84px', '--s:32px')}<div><b>${esc(c.ag ? c.ag.name : who.name)}</b><span class="mu xs">${c.ag ? esc(who.name) + ' adına' : Game.STAFF_ROLES[c.s.role].n + ' adayı'}</span></div></div>
    <div class="dl-log" id="ctLog">${st.log.map((l, i) => `<div class="dl-msg ${l.s}"><span>${esc(l.t)}${l.c && i === st.log.length - 1 && st.counter && !st.over ? `<span class="ct-cnt">${c.terms.map(k => `<em><i>${TN[k]}</i>${k === 'years' ? st.counter.years + ' yıl' : k === 'status' ? Game.STATUS.find(x => x.k === st.counter.status).n : k === 'wage' ? wf(st.counter.wage) + '/hf' : st.counter[k] ? money(st.counter[k]) : '—'}</em>`).join('')}</span><span class="row" style="gap:8px;margin-top:10px"><button class="btn sm pri" data-cx="acc">Bu şartları kabul et</button><button class="btn sm" data-cx="load">Forma aktar</button></span>` : ''}</span></div>`).join('')}</div>
    ${done ? `<div class="dl-done">${UI.ic('check')}<div class="grow"><b>Anlaşma tamam</b><div class="mu xs">${c.k === 'tr' ? (Game.inWindow() ? 'Oyuncu yarın sağlık kontrolüne girecek.' : `Sağlık kontrolünden sonra imza atılır; oyuncu transfer dönemi açılınca (${Game.fmtDate ? Game.fmtDate(Game.nextWindow()) : Game.nextWindow()}) katılır.`) : c.k === 're' ? 'Yeni sözleşme imzalandı.' : 'Yeni ekip üyesi göreve başladı.'}</div></div><button class="btn" data-cx="out">${c.k === 'st' ? 'Ekibe dön' : 'Kapat'}</button></div>`
      : st.over ? `<div class="dl-done bad"><div class="grow"><b>Görüşme kapandı</b><div class="mu xs">${c.k === 're' && st.ban ? `${Game.fmtDate ? Game.fmtDate(st.ban) : st.ban} tarihinden sonra yeniden deneyebilirsin.` : 'Karşı taraf masadan kalktı.'}</div></div><button class="btn" data-cx="out">Kapat</button></div>` : ''}
  </section>
  <section class="dl-build ${st.over ? 'off' : ''}"><div class="row"><h3 class="grow">Teklifin</h3><button class="btn sm ghost" data-cx="match">Taleplere eşitle</button></div>
    <div class="ct-tbl"><div class="ct-h"><span>Şart</span><span>Talep</span><span>Teklifin</span></div>
    ${c.terms.map(k => `<div class="ct-r ${termState(c, k, t)}"><span class="ct-n"><i></i>${TN[k]}</span><span class="ct-d">${DMD(c, k)}</span>${inputOf(c, k, t)}</div>`).join('')}</div>
    <div class="dl-sum">
      <div class="ct-bud"><div class="row"><span class="grow">Maaş bütçesi</span><b class="num" style="color:${b.wOk ? 'inherit' : 'var(--loss)'}">${money(b.myW)} / ${money(Math.max(0, b.wLeft))}</b></div><span class="dl-meter"><i style="width:${clamp(b.myW / Math.max(1, b.wLeft) * 100, 2, 100)}%;background:${b.wOk ? 'var(--info)' : 'var(--loss)'}"></i></span></div>
      ${c.terms.includes('bonus') ? `<div class="ct-bud"><div class="row"><span class="grow">Peşin ödeme (imza + komisyon)</span><b class="num" style="color:${b.tOk ? 'inherit' : 'var(--loss)'}">${money(b.up)} / ${money(Math.max(0, b.tLeft))}</b></div><span class="dl-meter"><i style="width:${clamp(b.up / Math.max(1, b.tLeft) * 100, 2, 100)}%;background:${b.tOk ? 'var(--gold)' : 'var(--loss)'}"></i></span></div>` : ''}
      <div class="dl-pay"><div><span>Toplam sözleşme maliyeti</span><b class="num">${money(total)}</b></div><div><span>Yıllık maaş</span><b class="num">${money(t.wage * 52)}</b></div></div>
      <div class="dl-hint"><span class="xs mu">${c.ag ? 'Menajerin gözünde' : 'Adayın gözünde'}</span><span class="dl-meter"><i style="width:${hw}%;background:${hc}"></i></span><b class="sm" style="color:${hc}">${ht}</b></div>
    </div>
    <div class="row" style="gap:8px"><button class="btn ghost" data-cx="leave">Masadan kalk</button><button class="btn pri grow big" data-cx="go">Teklifi sun</button></div>
  </section></div>`;
  return h;
});
const _render = UI.render;
UI.render = function () { _render.apply(this, arguments); if (UI.view === 'ctr') bindCt(); };
function bindCt() {
  const a = UI.args, c = sess(a.k, a.id); if (!c) return; const root = document.querySelector('.dl.ct'); if (!root) return;
  const t = draftOf(c); const rr = () => UI.render();
  const lg = root.querySelector('#ctLog'); if (lg) lg.scrollTop = lg.scrollHeight;
  root.querySelectorAll('[data-ci]').forEach(i => i.onchange = () => { t[i.dataset.ci] = Math.max(0, +i.value || 0); rr(); });
  root.querySelectorAll('[data-cm]').forEach(bt => bt.onclick = () => { const k = bt.dataset.cm, base = c.d[k] || c.d.wage; const step = k === 'wage' ? Math.max(50, r50(base * 0.025)) : k === 'clause' ? Math.max(1e5, r10k((c.d.clause || 1e7) * 0.05)) : Math.max(1e4, r10k(base * 0.05)); t[k] = Math.max(0, (t[k] || 0) + step * +bt.dataset.d); rr(); });
  root.querySelectorAll('[data-cy]').forEach(bt => bt.onclick = () => { t.years = +bt.dataset.cy; rr(); });
  const sel = root.querySelector('[data-cs]'); if (sel) sel.onchange = () => { t.status = sel.value; rr(); };
  const on = (k, fn) => { const e = root.querySelector(`[data-cx=${k}]`); if (e) e.onclick = fn; };
  on('match', () => { Object.assign(t, { wage: c.d.wage, years: c.d.years || t.years, status: c.d.status || t.status, bonus: c.d.bonus || 0, agent: c.d.agent || 0, clause: c.d.clause || 0 }); rr(); });
  const after = r => { if (r.res === 'err') UI.toast(r.msg, 5000); else if (r.res === 'accept') UI.toast(r.msg, 5000); rr(); };
  on('go', () => after(Game.ctPropose(c.k, c.id, t)));
  on('acc', () => after(Game.ctPropose(c.k, c.id, null, true)));
  on('load', () => { Object.assign(t, c.st.counter); rr(); });
  on('leave', () => UI.confirm('Masadan kalk', c.k === 'tr' ? 'Görüşmeyi bitirirsen bu transfer iptal olur.' : 'Görüşmeyi şimdilik bitiriyorsun.', 'Masadan kalk', () => { Game.ctLeave(c.k, c.id); UI.back(); }));
  on('out', () => { if (c.k === 'st') { UI.tab.staffT = 'team'; UI.go('staff'); } else UI.back(); });
}
})();
