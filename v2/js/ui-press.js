// Basın odası: soru soru ilerleyen basın toplantısı ekranı (maç öncesi ve maç sonu)
(function () {
'use strict';
const Game = window.Game, UI = window.UI;
const esc = UI.esc, ic = UI.ic;
const app = () => document.getElementById('app');

UI.pressRoom = function (press, done, opt) {
  opt = opt || {};
  const S = Game.S, me = Game.myClub();
  const st = { i: 0, ans: [], typing: true };
  const opp = Game.C(press.fx.h === S.club ? press.fx.a : press.fx.h);
  const title = press.ctx === 'post' ? 'Maç sonu basın toplantısı' : press.derby ? 'Derbi öncesi basın toplantısı' : 'Maç öncesi basın toplantısı';
  const wall = `<div class="pr-wall" aria-hidden="true">${Array.from({ length: 24 }, (_, i) => `<span>${i % 3 === 1 ? 'MENAJER' : UI.crest(S.club, 30)}</span>`).join('')}</div>`;
  function draw() {
    const q = press.qs[st.i];
    const doneAll = st.i >= press.qs.length;
    app().innerHTML = `<div class="pr">
      ${wall}
      <header class="pr-h"><div><span class="pr-live"><i></i>Canlı</span><b>${title}</b><span class="mu">${esc(me.name)} · ${esc(opp.name)} ${press.ctx === 'post' ? 'maçı sonrası' : 'maçı öncesi'}</span></div>
        <div class="pr-prog">${press.qs.map((_, k) => `<i class="${k < st.i ? 'd' : k === st.i ? 'on' : ''}"></i>`).join('')}</div></header>
      <div class="pr-stage">
        <figure class="pr-me"><div class="pr-desk"><span>${UI.crest(S.club, 34)}</span></div>${UI.avatar(S.me.av, { club: me.color, shadow: false })}<figcaption><b>${esc(S.me.name)}</b><span>Teknik direktör</span></figcaption></figure>
        <section class="pr-q">
          ${doneAll ? `<div class="pr-end"><h2>Toplantı sona erdi</h2><p class="mu">Açıklamaların gün boyunca konuşulacak.</p>
              <ul class="pr-sum">${st.ans.map(a => `<li><span class="pr-tone">${esc(a.tone)}</span><div><b>${esc(a.q)}</b><p>${esc(a.r)}</p></div></li>`).join('')}</ul>
              <button class="btn pri pr-go" data-pr="done">Devam ${ic('next')}</button></div>`
          : `<div class="pr-rep"><span class="pr-mic">${ic('chat')}</span><span><b>${esc(q.who)}</b><small>${esc(q.outlet)}</small></span><span class="pr-n">Soru ${st.i + 1} / ${press.qs.length}</span></div>
            <blockquote class="pr-qt ${st.typing ? 'typing' : ''}">${esc(q.q)}</blockquote>
            ${st.last ? `<div class="pr-react"><b>Tepki</b><span>${esc(st.last)}</span></div>
              <div class="pr-nav"><button class="btn pri" data-pr="next">${st.i + 1 < press.qs.length ? 'Sonraki soru' : 'Toplantıyı bitir'} ${ic('next')}</button></div>`
            : `<div class="pr-ans">${q.a.map((a, k) => `<button data-pa="${k}"><span class="pr-tone">${esc(a.tone || 'Yanıt')}</span><span class="pr-t">${esc(a.t)}</span></button>`).join('')}</div>
              <div class="pr-nav"><button class="btn ghost sm" data-pr="skip">Sorulara yardımcı antrenör cevap versin</button></div>`}`}
        </section>
      </div></div>`;
    window.scrollTo(0, 0);
    const root = app();
    root.querySelectorAll('[data-pa]').forEach(b => b.onclick = () => {
      const k = +b.dataset.pa; const a = q.a[k];
      S.pendingPress = press;
      const r = Game.answerPress(st.i, k);
      st.ans.push({ q: q.q, tone: a.tone || '', r }); st.last = r; draw();
    });
    root.querySelectorAll('[data-pr]').forEach(b => b.onclick = () => {
      const k = b.dataset.pr;
      if (k === 'next') { st.i++; st.last = null; draw(); }
      else if (k === 'skip') { S.board.conf = Math.max(0, S.board.conf - (press.ctx === 'post' ? 0 : 1)); finish(); }
      else if (k === 'done') finish();
    });
  }
  function finish() {
    if (S.pendingPress === press) S.pendingPress = null;
    const tones = st.ans.map(a => a.tone);
    if (st.ans.length && Game.news) {
      const bold = tones.filter(t => /İddialı|Sert|Kışkırtıcı|Suçlayıcı|Tutkulu/.test(t)).length;
      const head = press.ctx === 'post' ? `${S.me.name}: "${st.ans[0].tone === 'Gururlu' ? 'Oyuncularımla gurur duyuyorum' : st.ans[0].tone === 'Sorumluluk alan' ? 'Sorumluluk bende' : 'Maçın değerlendirmesini yaptı'}"` : bold ? `${S.me.name} ${opp.name} maçı öncesi iddialı konuştu` : `${S.me.name} ${opp.name} maçı öncesi açıklamalarda bulundu`;
      Game.news(head, st.ans.map(a => a.q).slice(0, 2).join(' ') + ' sorularını yanıtladı.');
    }
    done && done();
  }
  draw();
};
})();
