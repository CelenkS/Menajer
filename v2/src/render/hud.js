/**
 * Live match HUD islands drawn over the pitch canvas (DOM, always dark): score bug + clock, set-piece line,
 * lower-third commentary ticker (no typewriter), big flash (GOL / KIRMIZI KART / PENALTI), "TEKRAR" replay label,
 * pre-match presentation card (league night / European night), penalty shoot-out board.
 * Styles: src/ui/css/match.css (.mh-*). Pure helpers are exported for tests.
 * @module render/hud
 */

/** Clock text for the bug: '23:14' style from the engine clock (s) and minute label ('45+2'). Pure. */
export function clockText(clockS, minLabel) {
  if (minLabel && String(minLabel).includes('+')) return String(minLabel) + "'";
  const s = Math.max(0, Math.floor(clockS || 0)); const m = Math.floor(s / 60), r = s % 60;
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
}
/** Shoot-out board rows: [{dots:['g'|'x'|'-',...]}] for both sides, at least 5 columns. Pure. */
export function pensRows(kicks) {
  const n = Math.max(5, (kicks && kicks[0] ? kicks[0].length : 0), (kicks && kicks[1] ? kicks[1].length : 0));
  return [0, 1].map((s) => Array.from({ length: n }, (_, i) => { const k = kicks && kicks[s] ? kicks[s][i] : undefined; return k === 1 ? 'g' : k === 0 ? 'x' : '-'; }));
}

const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };

/**
 * @param {HTMLElement} host positioned container over the canvas
 * @param {{home:{name:string,short?:string,abbr:string,colors:string[]}, away:{name:string,short?:string,abbr:string,colors:string[]}, comp?:{name?:string, euro?:boolean, round?:string}, venue?:{stadium?:string, city?:string, attendance?:number, night?:boolean}}} o
 */
export function createHud(host, o) {
  const root = el('div', 'mh'); host.appendChild(root);
  // score bug
  const bug = el('div', 'mh-bug'); bug.setAttribute('role', 'status'); bug.setAttribute('aria-live', 'off');
  const sw = (c) => { const i = el('i', 'mh-sw'); i.style.background = c[0]; i.style.borderColor = c[1] || c[0]; return i; };
  const tH = el('span', 'mh-tm'); tH.append(sw(o.home.colors), el('b', null, o.home.abbr));
  const sc = el('span', 'mh-sc', '0–0');
  const tA = el('span', 'mh-tm'); tA.append(el('b', null, o.away.abbr), sw(o.away.colors));
  const clk = el('span', 'mh-clk', '00:00'); const add = el('span', 'mh-add');
  const line = el('div', 'mh-bug2'); const bar = el('div', 'mh-bar'); bar.style.setProperty('--c1', o.home.colors[0]); bar.style.setProperty('--c2', o.away.colors[0]);
  bug.append(tH, sc, tA, clk, add, bar, line); root.appendChild(bug);
  // ticker
  const tick = el('div', 'mh-tick'); const tMin = el('span', 'mh-tick__m'); const tTxt = el('span', 'mh-tick__t'); tick.append(tMin, tTxt); tick.setAttribute('aria-live', 'polite'); root.appendChild(tick);
  // flash
  const flash = el('div', 'mh-flash'); const fK = el('b'); const fS = el('span'); flash.append(fK, fS); root.appendChild(flash);
  // replay
  const rep = el('div', 'mh-replay'); rep.append(el('i'), el('b', null, 'TEKRAR')); root.appendChild(rep);
  const lbTop = el('div', 'mh-lb mh-lb--t'), lbBot = el('div', 'mh-lb mh-lb--b'); root.append(lbTop, lbBot);
  // skip-mode note
  const skip = el('div', 'mh-skip', 'Sonraki pozisyona geçiliyor'); root.appendChild(skip);
  // pens
  const pens = el('div', 'mh-pens'); root.appendChild(pens);
  // intro card
  const intro = el('div', 'mh-intro');
  if (o.comp && o.comp.euro) intro.classList.add('mh-intro--euro');
  const iTop = el('div', 'mh-intro__c', [o.comp && o.comp.name, o.comp && o.comp.round].filter(Boolean).join(' · ') || 'Lig maçı');
  const iMid = el('div', 'mh-intro__m'); iMid.append(el('b', null, o.home.name), el('span', null, 'karşısında'), el('b', null, o.away.name));
  const v = o.venue || {}; const iBot = el('div', 'mh-intro__v', [v.stadium, v.city, v.attendance ? `${v.attendance.toLocaleString('tr-TR')} seyirci` : null].filter(Boolean).join(' · '));
  intro.append(iTop, iMid, iBot); root.appendChild(intro);

  let tickTimer = 0, flashTimer = 0, last = { s: '', c: '', l: '' };
  const api = {
    root,
    /** @param {number[]} s */
    score(s) { const t = `${s[0]}–${s[1]}`; if (t !== last.s) { last.s = t; sc.textContent = t; sc.classList.remove('mh-pop'); void sc.offsetWidth; sc.classList.add('mh-pop'); } },
    clock(clockS, minLabel, added) { const t = clockText(clockS, minLabel); if (t !== last.c) { last.c = t; clk.textContent = t; } const a = added ? `+${added}` : ''; if (add.textContent !== a) add.textContent = a; },
    setPiece(txt) { if (txt !== last.l) { last.l = txt || ''; line.textContent = txt || ''; bug.classList.toggle('mh-bug--2', !!txt); } },
    /** lower-third line; kind 'goal' gets the accent bar + GOL label */
    tick(min, txt, kind) { tMin.textContent = min != null ? `${min}'` : ''; tTxt.textContent = txt; tick.className = 'mh-tick mh-tick--on' + (kind ? ` mh-tick--${kind}` : ''); clearTimeout(tickTimer); tickTimer = setTimeout(() => tick.classList.remove('mh-tick--on'), kind === 'goal' ? 7000 : 4500); },
    flash(kind, big, sub, ms = 2600) { fK.textContent = big; fS.textContent = sub || ''; flash.className = `mh-flash mh-flash--on mh-flash--${kind}`; clearTimeout(flashTimer); flashTimer = setTimeout(() => flash.classList.remove('mh-flash--on'), ms); },
    replay(on) { root.classList.toggle('mh--replay', !!on); },
    skipping(on) { root.classList.toggle('mh--skip', !!on); },
    intro(on) { intro.classList.toggle('mh-intro--on', !!on); },
    /** @param {{score:number[], kicks:number[][]}|null} P */
    pens(P) {
      if (!P) { pens.classList.remove('mh-pens--on'); return; }
      pens.classList.add('mh-pens--on'); const rows = pensRows(P.kicks); pens.replaceChildren();
      const hd = el('div', 'mh-pens__h', 'SERİ PENALTILAR'); pens.appendChild(hd);
      [o.home, o.away].forEach((T, s) => { const r = el('div', 'mh-pens__r'); r.append(el('b', null, T.abbr)); const d = el('span', 'mh-pens__d'); for (const k of rows[s]) d.append(el('i', `mh-pd mh-pd--${k}`)); r.append(d, el('b', 'mh-pens__s', String(P.score[s]))); pens.appendChild(r); });
    },
    destroy() { clearTimeout(tickTimer); clearTimeout(flashTimer); root.remove(); },
  };
  return api;
}

/**
 * Frame whose score and clock the HUD shows: the live frame during a replay (a replay of a goal must not
 * turn the score bug back), otherwise the frame on screen.
 * @param {{replay:any, frame:any}} D director @param {{frame?:any}|null} s sample on screen
 */
export function hudFrame(D, s) { return D.replay && D.frame ? D.frame : (s && s.frame) || null; }
