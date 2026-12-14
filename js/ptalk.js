/* Menajer — birebir oyuncu görüşmesi: konu → cümle → ton; tepki oyuncunun kişiliğine, formuna, rolüne, menajerin insan yönetimine ve verilen sözlerin geçmişine göre değişir */
(function () {
'use strict';
const Game = window.Game, UI = window.UI, DB = window.DB;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const pick = a => a[Math.floor(Math.random() * a.length)];
const { esc, face, ic } = UI;
const dd = (a, b) => Math.round((new Date(b) - new Date(a)) / 864e5);

// ---------------- bağlam ----------------
function info(p) {
  const S = Game.S; const st = S.status[p.id] || 'rot'; const ST = Game.STATUS; const exp = (ST.find(x => x.k === st) || ST[2]).share;
  const rec = (p.recentMins || []).slice(-5); const share = rec.length ? rec.reduce((a, b) => a + b, 0) / (rec.length * 90) : exp;
  const left = (p.contract || 2027) - Game.seasonYear(); const age = Game.age(p);
  const broken = S.promises.filter(x => x.broken).length; const open = S.promises.find(x => x.pid === p.id && !x.done);
  const sq = Game.squad(S.club).slice().sort((a, b) => b.ca - a.ca); const rank = sq.indexOf(p);
  return { st, exp, share, rec: rec.length, left, age, broken, open, rank, n: sq.length, form: p.formAvg || 0, ban: p.ban || 0, ps: p.ps };
}
// konuların gündemde olup olmadığı
function topics(p) {
  const i = info(p); const T = [];
  T.push({ k: 'mood', n: 'Nasıl hissettiğini sor', d: 'Kafasındakileri öğren. Dinlenmek her oyuncuya iyi gelir.', hot: p.morale < 45 });
  T.push({ k: 'form', n: 'Formu hakkında konuş', d: i.form ? `Son maç ortalaması ${i.form.toFixed(2)}` : 'Henüz maç oynamadı', hot: i.form >= 7.2 || (i.form && i.form < 6.3) });
  T.push({ k: 'time', n: 'Forma süresi', d: `Son maçlarda oynama oranı %${Math.round(i.share * 100)} · beklentisi %${Math.round(i.exp * 100)}`, hot: i.rec >= 3 && i.share < i.exp - 0.15 });
  T.push({ k: 'role', n: 'Takımdaki rolü', d: `Şu anki rolü: ${Game.STATUS.find(x => x.k === i.st).n}`, hot: i.rank >= 0 && i.rank < 6 && ['rot', 'sub'].includes(i.st) });
  T.push({ k: 'contract', n: 'Sözleşmesi', d: i.left <= 0 ? 'Sözleşmesi bu sezon bitiyor' : `${i.left} yıl daha sözleşmeli`, hot: i.left <= 0 });
  T.push({ k: 'future', n: 'Geleceği ve transfer söylentileri', d: p.wantAway ? 'Ayrılmak istediğini söylüyor' : 'Kulüpteki geleceği', hot: !!p.wantAway });
  if (i.age >= 28 && (p.a.ldr || 0) >= 11) T.push({ k: 'mentor', n: 'Gençlere ağabeylik', d: 'Soyunma odasında liderlik rolü üstlenmesini iste.', hot: false });
  if (i.ban || (p.st && p.st.rc)) T.push({ k: 'disc', n: 'Disiplin', d: i.ban ? `${i.ban} maç cezalı` : 'Kırmızı kart gördü', hot: !!i.ban });
  return T;
}
// her konunun söylenebilecek cümleleri
function lines(p, k) {
  const i = info(p); const nm = p.name.split(' ')[0];
  const L = {
    mood: [['ask', 'Son zamanlarda nasılsın? Seni rahatsız eden bir şey var mı?'], ['support', 'Bil ki kapım her zaman açık. Bir sorun olursa önce bana gel.']],
    form: [['praise', `Son haftalarda harikasın ${nm}, böyle devam et.`], ['crit', 'Son maçlarda beklediğim oyuncu değildin. Daha fazlasını görmeliyim.'], ['more', 'Senin potansiyelin bu takımın en yükseklerinden biri. Ondan daha fazlasını istiyorum.'], ['detail', 'Videoları birlikte izleyelim; oyununda düzeltebileceğimiz birkaç şey var.']],
    time: [['promise4', 'Önümüzdeki 4 hafta içinde daha çok forma şansı alacaksın.', 'Söz verirsin. Tutmazsan güven kaybolur.'], ['promise8', 'Sabırlı ol, iki ay içinde düzenli oynayacaksın.', 'Daha uzun vadeli, daha kolay tutulur ama etkisi az.'], ['earn', 'Formayı antrenmanda kazanacaksın. Kimseye hediye etmem.'], ['explain', 'Önündeki oyuncu çok iyi gidiyor; senin zamanın gelecek.']],
    role: [['up', 'Bundan sonra seni takımın önemli oyuncularından biri olarak görüyorum.', 'Rolü bir basamak yükselir; daha çok süre bekler.'], ['explain', 'Şu anki rolün bu; oynadıkça değişebilir.'], ['down', 'Rolünü bir süreliğine azaltıyorum, kendini yeniden kanıtlamalısın.', 'Rolü bir basamak düşer.']],
    contract: [['offer', 'Seninle yeni bir sözleşme masasına oturmak istiyorum.', 'Görüşmeden sonra sözleşme ekranı açılır.'], ['wait', 'Sözleşmeni sezon sonunda konuşacağız, şimdilik odağın sahada olsun.'], ['no', 'Açık konuşayım: sözleşmeni uzatmayı düşünmüyoruz.']],
    future: [['keep', 'Seni satmayacağım. Bu takımın geleceğinde yerin var.', 'Söz verirsin: 6 ay içinde satarsan soyunma odası güveni sarsılır.'], ['open', 'Doğru teklif gelirse oturup konuşuruz, sana karşı dürüst olacağım.'], ['list', 'Gitmek istiyorsan önünü açarım; seni transfer listesine koyuyorum.']],
    mentor: [['lead', 'Gençler sana bakıyor. Soyunma odasında onlara yol göstermeni istiyorum.'], ['capt', 'Takımın sesi olmanı istiyorum; zor anlarda konuşan sen ol.']],
    disc: [['fine', 'Bu davranışın kabul edilemez. Para cezası alacaksın.'], ['warn', 'Bir daha olmasın. Takımı yarı yolda bıraktın.'], ['protect', 'Olur böyle şeyler; arkasındayım ama dersini çıkar.']]
  };
  let out = L[k] || [];
  if (k === 'time' && i.open) out = out.filter(x => !x[0].startsWith('promise'));
  if (k === 'role') { if (i.st === 'star') out = out.filter(x => x[0] !== 'up'); if (i.st === 'young' || i.st === 'sub') out = out.filter(x => x[0] !== 'down'); }
  if (k === 'future' && Game.S.promises.find(x => x.pid === p.id && x.k === 'keep' && !x.done)) out = out.filter(x => x[0] !== 'keep');
  return out;
}
const TONES = [['calm', 'Sakin'], ['firm', 'Sert'], ['warm', 'Sıcak']];
const UP = { young: 'sub', sub: 'rot', rot: 'key', key: 'star' }, DOWN = { star: 'key', key: 'rot', rot: 'sub' };

// ---------------- tepki ----------------
// dönüş: { v (moral etkisi), say (oyuncunun cevabı), fx (yan etkiler metni), next (ek eylem) }
Game.ptTalk = function (pid, k, line, tone) {
  if (!lines(Game.P(pid), k).some(x => x[0] === line) && k !== 'role') line = (lines(Game.P(pid), k)[0] || [line])[0];
  const S = Game.S, p = Game.P(pid), ps = p.ps, i = info(p); let v = 0, say = '', fx = [], next = null;
  const good = (a, b) => { v = a; say = pick(b); }, bad = (a, b) => { v = a; say = pick(b); };
  const f = i.form;
  if (k === 'mood') {
    const fac = Game.moodOf(p).filter(x => x.v < 0).sort((a, b) => a.v - b.v);
    if (line === 'ask') { v = 3; say = fac.length ? `Açık konuşayım hocam: ${fac.slice(0, 2).map(x => x.t.toLowerCase()).join(', ayrıca ')}.` : pick(['Her şey yolunda hocam, sadece oynamak istiyorum.', 'İyiyim, takımın havası güzel. Sorduğunuz için sağ olun.']); if (fac.length && ps.tmp <= 7 && tone === 'firm') { v = -3; say = 'Sorununuz varsa söyleyin hocam, bana ifade verdirir gibi sormayın.'; } }
    else { v = ps.prs <= 10 || i.age <= 22 ? 5 : 2; say = pick(['Bunu bilmek iyi hissettirdi hocam.', 'Teşekkürler, aklımda tutacağım.']); }
  } else if (k === 'form') {
    if (line === 'praise') { if (f >= 7) good(8, ['Teşekkürler hocam, sizin güveninizi hissetmek çok önemli.', 'Takım arkadaşlarım sayesinde. Daha da iyisini yapacağım.']); else if (f >= 6.6) good(3, ['Sağ olun hocam.']); else bad(-4, ['Hocam, kötü oynadığımı ben de biliyorum. Övgüyü hak etmiyorum.', 'Bunu samimi bulmadım açıkçası.']); }
    if (line === 'crit') { const deserved = f && f < 6.5; if (deserved && (ps.prof >= 13 || (tone === 'firm' && ps.prs >= 12))) good(5, ['Haklısınız. Daha çok çalışacağım.', 'Kabul ediyorum, en kısa sürede toparlanacağım.']); else if (!deserved) bad(-9, ['Ciddi misiniz? Takımın en iyilerinden biriyim!', 'Bunu hak edecek ne yaptım anlamadım.']); else if (ps.tmp <= 8 || tone === 'firm') bad(-10, ['Bu tonla konuşmanızı kabul etmiyorum hocam.', 'Herkesin önünde suçlu ilan edilmek istemiyorum.']); else bad(-2, ['Peki hocam, üzerinde düşüneceğim.']); }
    if (line === 'more') { if (ps.amb >= 13) good(5, ['Hazırım hocam, bana güvenin.', 'Ben de bunu istiyorum, en iyisi olmak.']); else if (ps.prs <= 8) bad(-4, ['Üzerimde zaten çok baskı var hocam...']); else good(1, ['Elimden geleni yapıyorum zaten.']); }
    if (line === 'detail') { if (ps.prof >= 11 || ps.adp >= 12) { good(4, ['Çok iyi olur hocam, ne zaman isterseniz.']); fx.push('Analize istekli; gelişime açık olduğunu gösterdi'); } else good(0, ['Olur hocam...']); }
  } else if (k === 'time') {
    if (line === 'promise4' || line === 'promise8') { const w = line === 'promise4' ? 28 : 56; const base = line === 'promise4' ? 10 : 6; v = i.broken ? Math.round(base * 0.4) : base; say = i.broken ? 'Daha önce başkalarına da söz verdiniz hocam... Görelim.' : pick(['Bunu duymak istiyordum. Sizi mahcup etmeyeceğim.', 'Tamam hocam, sabırla bekleyeceğim.']); S.promises.push({ pid, made: S.date, k: 'time', until: Game.addDays(S.date, w) }); fx.push(`Söz: ${w / 7} hafta içinde daha çok süre`); }
    if (line === 'earn') { if (ps.prof >= 12 || ps.amb >= 14) good(3, ['Anlaşıldı. Antrenmanda göreceksiniz.', 'Kazanmayı seviyorum, formayı da kazanırım.']); else bad(-6, ['Antrenmanda zaten çalışıyorum hocam, fark etmiyorsunuz.']); }
    if (line === 'explain') { if (ps.loy >= 12 || i.age <= 21) good(2, ['Anlıyorum hocam, sıramı bekleyeceğim.']); else bad(-4, ['Sabretmekten yoruldum açıkçası.']); }
  } else if (k === 'role') {
    if ((line === 'up' && !UP[i.st]) || (line === 'down' && !DOWN[i.st])) line = 'explain';
    if (line === 'up') { const nw = UP[i.st]; S.status[p.id] = nw; v = 9; say = pick(['Bu benim için çok değerli hocam. Güveninizi boşa çıkarmayacağım.', 'Sonunda! Bunu hak ettiğimi biliyordum.']); fx.push('Yeni rol: ' + Game.STATUS.find(x => x.k === nw).n + ' — daha fazla süre bekleyecek'); if (i.rank > 14) { S.harmony = clamp(S.harmony - 2, 0, 100); fx.push('Bazı oyuncular bu kararı adil bulmadı'); } }
    if (line === 'down') { const nw = DOWN[i.st]; S.status[p.id] = nw; if (ps.prof >= 14) good(-2, ['Anlıyorum. Kendimi kanıtlayacağım.']); else bad(ps.tmp <= 8 ? -14 : -9, ['Bu büyük bir hata hocam.', 'Bana bunu yapamazsınız.']); fx.push('Yeni rol: ' + Game.STATUS.find(x => x.k === nw).n); if (ps.amb >= 14 && ps.loy <= 9) { p.wantAway = true; fx.push('Ayrılmayı düşünmeye başladı'); } }
    if (line === 'explain') { if (ps.prof >= 12) good(2, ['Tamam hocam, anlaştık.']); else bad(-3, ['Daha fazlasını hak ettiğimi düşünüyorum.']); }
  } else if (k === 'contract') {
    if (line === 'offer') { good(i.left <= 1 ? 6 : 3, ['Bunu duymak harika. Menajerimle hemen görüşelim.', 'Kulüpte kalmak istiyorum, masaya oturalım.']); if (ps.amb >= 15 && i.rank <= 3 && Math.random() < 0.4) { v = 1; say = 'Önce başka seçeneklerimi de görmek istiyorum ama dinlerim.'; } next = 'renew'; }
    if (line === 'wait') { if (ps.loy >= 12) good(1, ['Olur hocam, odak sahada.']); else bad(i.left <= 0 ? -7 : -3, ['Belirsizlik beni rahatsız ediyor hocam.']); }
    if (line === 'no') { bad(ps.prof >= 14 ? -6 : -12, ['Anladım. O zaman ben de kendime yeni bir kulüp bakarım.', 'Hayal kırıklığına uğradım.']); if (ps.amb >= 10 || ps.loy <= 12) { p.wantAway = true; fx.push('Ayrılmak istiyor'); } }
  } else if (k === 'future') {
    if (line === 'keep') { const conv = p.wantAway ? (ps.loy >= 12 || (tone === 'warm' && ps.loy >= 9)) : true; if (conv) { good(p.wantAway ? 9 : 5, ['Bunu sizden duymak çok iyi geldi. Kafam artık burada.', 'Tamam hocam, söylentileri kapatıyorum.']); p.wantAway = false; } else bad(1, ['Söylediklerinize inanmak istiyorum ama kafam karışık.']); S.promises.push({ pid, made: S.date, k: 'keep', until: Game.addDays(S.date, 180) }); fx.push('Söz: 6 ay satılmayacak'); }
    if (line === 'open') { if (ps.amb >= 13) good(3, ['Dürüstlüğünüz için teşekkürler hocam.']); else if (ps.loy >= 14) bad(-5, ['Yani beni satmaya hazırsınız...']); else good(0, ['Peki hocam.']); }
    if (line === 'list') { p.listed = true; if (p.wantAway) { good(7, ['Anlayışınız için teşekkürler hocam, ayrılana kadar profesyonelliğimi korurum.']); } else bad(-14, ['Beni istemiyor musunuz? Bunu hiç beklemiyordum.', 'Bu kulübe yıllarımı verdim...']); S.harmony = clamp(S.harmony - (p.wantAway ? 0 : 2), 0, 100); fx.push('Transfer listesine kondu'); }
  } else if (k === 'mentor') {
    if ((p.a.ldr || 0) >= 13 || ps.prof >= 13) { good(5, ['Seve seve hocam. Gençlere elimden geleni yaparım.', 'Bu sorumluluğu almaktan gurur duyarım.']); S.harmony = clamp(S.harmony + 3, 0, 100); for (const q of Game.squad(S.club)) if (Game.age(q) <= 21) q.morale = clamp(q.morale + 2, 0, 100); fx.push('Takım uyumu arttı, gençlerin morali yükseldi'); }
    else bad(-1, ['Ben kendi oyunuma odaklanmak istiyorum hocam.']);
  } else if (k === 'disc') {
    if (line === 'fine') { if (ps.prof >= 14) good(-1, ['Haklısınız, cezayı kabul ediyorum.']); else bad(ps.tmp <= 8 ? -12 : -6, ['Bu fazla olmadı mı hocam?', 'Yönetime şikâyet edeceğim.']); S.board.conf = clamp(S.board.conf + 1, 0, 100); S.harmony = clamp(S.harmony + 1, 0, 100); fx.push('Disiplin mesajı soyunma odasında karşılık buldu'); }
    if (line === 'warn') { if (ps.prof >= 10) good(1, ['Bir daha olmayacak hocam.']); else bad(-3, ['Hakem de yanlış karar verdi ama...']); }
    if (line === 'protect') { good(4, ['Arkamda olduğunuzu bilmek önemli hocam.']); S.harmony = clamp(S.harmony - 1, 0, 100); }
  }
  // ton: kişiliğe göre büyütür ya da bozar
  if (tone === 'firm') { if (v > 0 && (ps.prof >= 13 || ps.prs >= 13)) v += 2; else if (ps.tmp <= 7) v -= 4; else if (v < 0) v -= 2; }
  if (tone === 'warm') { if (v > 0 && (ps.prs <= 10 || i.age <= 22)) v += 2; if (v < 0 && (line === 'crit' || line === 'fine')) v += 2; if (line === 'crit' && ps.prof >= 15) v -= 1; }
  // insan yönetimi ve tekrar
  const mm = Game.mM('man', 0.35); v = Math.round(v > 0 ? v * mm : v * (2 - mm));
  const recent = p.lastTalk && dd(p.lastTalk, S.date) < 7; if (recent) { v = Math.round(v * 0.5); fx.push('Bu hafta zaten konuştunuz; etkisi azaldı'); }
  p.talkBoost = clamp((p.talkBoost || 0) + v, -20, 20); p.morale = clamp(p.morale + v * 0.6, 0, 100); p.lastTalk = S.date;
  (S.talkLog = S.talkLog || []).unshift({ d: S.date, pid, k, line, v }); if (S.talkLog.length > 60) S.talkLog.length = 60;
  return { v, say, fx, next };
};
// "satmayacağım" sözü: oyuncu söz süresi içinde satılırsa soyunma odası güveni sarsılır
const _cp = Game.checkPromises;
Game.checkPromises = function () {
  const S = Game.S; for (const pr of S.promises || []) { if (pr.done || pr.k !== 'keep') continue; const p = Game.P(pr.pid);
    if (!p || p.club !== S.club) { pr.done = true; pr.broken = true; S.harmony = clamp(S.harmony - 6, 0, 100); for (const q of Game.squad(S.club)) q.morale = clamp(q.morale - 3, 0, 100); Game.mail('Yardımcı antrenör', 'Soyunma odası sözünüzü konuşuyor', `${p ? p.name : 'Oyuncu'} için "satmayacağım" demiştiniz. Oyuncular bu kararı sorguluyor; verdiğiniz sözlere güven azaldı.`, 'staff'); }
    else if (S.date > pr.until) pr.done = true; }
  return _cp.apply(this, arguments);
};

// ---------------- arayüz ----------------
UI.act('talk', d => {
  const p = Game.P(+d.id); const st = { k: null, tone: 'calm', res: null };
  const draw = () => {
    const i = info(p); const mood = Game.moodOf(p).sort((a, b) => a.v - b.v);
    let h = `<div class="pt-h">${face(p, 52)}<div class="grow"><h2>${esc(p.name)}</h2><div class="mu sm">${UI.moodTxt ? UI.moodTxt(p.morale) : ''} · ${esc(DB.persoText(p.ps))}</div><div class="pt-mood">${mood.slice(0, 4).map(x => `<span class="pill ${x.v < 0 ? 'red' : 'green'}">${esc(x.t)}</span>`).join('')}</div></div></div>`;
    if (p.lastTalk && dd(p.lastTalk, Game.S.date) < 7 && !st.res) h += `<p class="pill red" style="margin:8px 0">Bu hafta zaten konuştunuz. Sık konuşmak etkiyi azaltır.</p>`;
    if (st.res) { const r = st.res;       h += `<div class="pt-chat"><div class="pt-b me"><span class="mu xs">Sen · ${TONES.find(t => t[0] === st.tone)[1]}</span>${esc(st.lineTxt)}</div><div class="pt-b pl"><span class="mu xs">${esc(p.name.split(' ')[0])}</span>${esc(r.say)}</div></div>
        <div class="pt-out ${r.v > 2 ? 'g' : r.v < -2 ? 'b' : ''}"><b>${r.v > 5 ? 'Görüşme çok iyi geçti' : r.v > 1 ? 'Olumlu karşıladı' : r.v >= -2 ? 'Tepkisiz kaldı' : r.v >= -8 ? 'Hoşuna gitmedi' : 'Çok kırıldı'}</b>${r.fx.map(x => `<div class="sm mu">${esc(x)}</div>`).join('')}</div>
        <div class="row" style="gap:8px;margin-top:12px">${r.next === 'renew' ? `<button class="btn pri grow" id="ptRenew">Sözleşme masasına geç</button>` : ''}<button class="btn grow" id="ptClose">Kapat</button></div>`; }
    else if (!st.k) h += `<div class="mu xs" style="margin:12px 0 6px">Ne hakkında konuşmak istiyorsun?</div><div class="pt-tp">${topics(p).map(t => `<button data-tk="${t.k}" class="${t.hot ? 'hot' : ''}"><b>${t.n}</b>${t.hot ? '<span class="pill gold">Gündemde</span>' : ''}<div class="mu xs">${esc(t.d)}</div></button>`).join('')}</div>`;
    else { const T = topics(p).find(t => t.k === st.k);
      h += `<div class="row" style="margin:12px 0 6px"><button class="btn sm" id="ptBack">${ic('back')}</button><b class="grow">${T.n}</b></div>
        <div class="mu xs" style="margin-bottom:6px">Nasıl söyleyeceksin?</div><div class="seg pt-tone">${TONES.map(([k, n]) => `<button class="${st.tone === k ? 'on' : ''}" data-tn="${k}">${n}</button>`).join('')}</div>
        <div class="talk" style="margin-top:10px">${lines(p, st.k).map(([k, t, note]) => `<button data-ln="${k}"><b>"${esc(t)}"</b>${note ? `<div class="mu xs">${esc(note)}</div>` : ''}</button>`).join('') || '<p class="mu sm">Bu konuda şu an söyleyebileceğin yeni bir şey yok.</p>'}</div>`; }
    const pn = UI.sheet(h);
    pn.querySelectorAll('[data-tk]').forEach(b => b.onclick = () => { st.k = b.dataset.tk; draw(); });
    pn.querySelectorAll('[data-tn]').forEach(b => b.onclick = () => { st.tone = b.dataset.tn; draw(); });
    const bk = pn.querySelector('#ptBack'); if (bk) bk.onclick = () => { st.k = null; draw(); };
    pn.querySelectorAll('[data-ln]').forEach(b => b.onclick = () => { st.line = b.dataset.ln; st.lineTxt = (lines(p, st.k).find(x => x[0] === st.line) || [])[1]; st.res = Game.ptTalk(p.id, st.k, st.line, st.tone); draw(); });
    const cl = pn.querySelector('#ptClose'); if (cl) cl.onclick = () => { UI.closeSheet(); UI.render(); };
    const rn = pn.querySelector('#ptRenew'); if (rn) rn.onclick = () => { UI.closeSheet(); setTimeout(() => UI.runAct('renew', { id: String(p.id) }), 60); };
  };
  draw();
});
})();
