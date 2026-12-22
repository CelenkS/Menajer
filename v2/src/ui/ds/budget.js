/**
 * Budget balance slider: one pot split between the transfer budget and the weekly wage budget
 * (1 € a week of wages = 78 € of transfer money). The wage side cannot go below the current wage bill.
 * Used on the finance screen and in the transfer bid.
 */
import { h } from './dom.js';
import { fmt } from './football.js';
import { toast } from './overlay.js';
import { sel, act } from '../port.js';

const RATE = 78, STEP = 1000;
/** @param {{onChange?:()=>void, compact?:boolean}} [o] */
export function budgetSlider(o = {}) {
  if (typeof act.shiftBudget !== 'function') return null;
  const f = sel.finance(); const bill = f.wageBill ?? f.wages ?? 0; const cap = f.wageBudget || 0; const tb = f.transferBudget || 0;
  const min = Math.min(cap, Math.ceil(bill / STEP) * STEP);
  const max = cap + Math.floor(tb / RATE / STEP) * STEP;
  const tOut = h('b', { class: 'num' }), wOut = h('b', { class: 'num' }), note = h('small', { class: 'k-bud__n' });
  const show = (v) => {
    const t = tb - (v - cap) * RATE;
    tOut.textContent = fmt.money(Math.max(0, t)); wOut.textContent = `${fmt.wage(v)}`;
    note.textContent = v === cap ? 'Kaydırarak parayı iki bütçe arasında taşı' : v > cap ? `Transferden maaşa: ${fmt.money((v - cap) * RATE)} → haftalık +${fmt.wage(v - cap)}` : `Maaştan transfere: haftalık ${fmt.wage(cap - v)} → +${fmt.money((cap - v) * RATE)}`;
    rng.style.setProperty('--p', `${max > min ? (v - min) / (max - min) * 100 : 50}%`);
  };
  const rng = /** @type {HTMLInputElement} */ (h('input', { type: 'range', class: 'k-bud__r', min: String(min), max: String(max), step: String(STEP), value: String(cap), 'aria-label': 'Haftalık maaş bütçesi', disabled: max <= min || null,
    oninput: (e) => show(+e.target.value),
    onchange: (e) => { const v = +e.target.value; const d = v - cap; if (!d) return; const r = act.shiftBudget(d); if (r && r.ok === false) { toast(r.msg, { tone: 'neg' }); show(cap); e.target.value = String(cap); return; } toast(d > 0 ? `Maaş bütçesi haftalık ${fmt.wage(v)} oldu` : `Transfer bütçesine ${fmt.money(-d * RATE)} eklendi`); o.onChange?.(); } }));
  const box = h('div', { class: ['k-bud', o.compact && 'is-compact'] },
    h('div', { class: 'k-bud__ends' }, h('span', null, h('small', null, 'Transfer bütçesi'), tOut), h('span', { class: 'is-r' }, h('small', null, 'Maaş bütçesi (haftalık)'), wOut)),
    rng,
    h('div', { class: 'k-bud__foot' }, note, h('small', { class: 'mu' }, `Şu anki maaşlar ${fmt.wage(bill)}`)),
    // the exchange rate in plain words: a weekly wage costs about a season and a half of that wage (78 weeks) in transfer money
    o.compact ? null : h('p', { class: 'k-bud__x' }, `Kur: maaş bütçesine haftalık ${fmt.wage(STEP)} eklemek transfer bütçesinden ${fmt.money(STEP * RATE)} götürür; yani yaklaşık bir buçuk sezonluk (${RATE} hafta) maaş kadar. Ters yönde de aynı kurla geri gelir. En alt sınır, oyunculara şu an ödenen maaşlardır.`));
  show(cap);
  return box;
}
