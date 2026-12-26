// Annotated 2D frames: a chosen safe progressive pass vs a rejected, more ambitious pass the safety model expects to be
// cut out. Usage: node tests/player-brain-frames.mjs <outDir> [count=2]
import fs from 'node:fs';
import { simulateMatch } from '../src/match/engine.js';
import { makeTeam } from './match-fixtures.mjs';

const out = process.argv[2] || '.'; const want = Number(process.argv[3] || 2);
const S = 8; // px per metre
const found = [];
globalThis.__decLog = (m, p, ch, opts) => {
  if (found.length >= want || ch.k !== 'pass' || !ch.to || !ch.sfr || m.restart || p.isGK) return;
  const ax = m.ax(p); const fwd = (o) => m.tf(p.side, o.x, o.y)[0] - ax;
  if (fwd(ch) < 8 || ch.ps < 0.7 || ax < 30 || ax > 85 || Math.hypot(ch.x - p.x, ch.y - p.y) < 12) return;
  const rej = opts.filter((o) => o.k === 'pass' && o !== ch && o.to && o.sfr && o.sfr.inter && o.sfr.keep < 0.55 && fwd(o) > fwd(ch) + 4 && o.ps < 0.45 && o.vr > ch.vr);
  if (!rej.length) return;
  if (found.length && m.clock - found[found.length - 1].t < 600) return;
  rej.sort((a, b) => b.vr - a.vr);
  found.push({ t: m.clock, svg: frame(m, p, ch, rej[0]) });
};
simulateMatch({ home: makeTeam(13, 'fh', { id: 1 }), away: makeTeam(13, 'fa', { id: 2 }), seed: 'frames1', lite: true });
globalThis.__decLog = null;

function frame(m, p, ch, rj) {
  const X = (x) => (x * S).toFixed(1), Y = (y) => (y * S).toFixed(1);
  const col = ['#d33', '#36c'];
  let s = `<svg xmlns="http://www.w3.org/2000/svg" width="${105 * S}" height="${68 * S + 110}" font-family="sans-serif" font-size="11">`;
  s += `<rect width="${105 * S}" height="${68 * S}" fill="#2f7a3a"/><g stroke="#fff" stroke-width="2" fill="none" opacity="0.8"><rect x="1" y="1" width="${105 * S - 2}" height="${68 * S - 2}"/><line x1="${X(52.5)}" y1="0" x2="${X(52.5)}" y2="${Y(68)}"/><circle cx="${X(52.5)}" cy="${Y(34)}" r="${9.15 * S}"/><rect x="0" y="${Y(13.84)}" width="${16.5 * S}" height="${40.32 * S}"/><rect x="${X(88.5)}" y="${Y(13.84)}" width="${16.5 * S}" height="${40.32 * S}"/></g>`;
  const lane = (o, c, dash) => `<line x1="${X(p.x)}" y1="${Y(p.y)}" x2="${X(o.x)}" y2="${Y(o.y)}" stroke="${c}" stroke-width="4" ${dash ? 'stroke-dasharray="10 6"' : ''} marker-end="url(#a${c.slice(1)})"/>`;
  s += `<defs>${['#ffe14d', '#ff4d4d'].map((c) => `<marker id="a${c.slice(1)}" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto"><path d="M0,0L10,5L0,10z" fill="${c}"/></marker>`).join('')}</defs>`;
  s += lane(rj, '#ff4d4d', true) + lane(ch, '#ffe14d', false);
  for (const q of m.ps) {
    if (q.off) continue;
    s += `<circle cx="${X(q.x)}" cy="${Y(q.y)}" r="9" fill="${col[q.side]}" stroke="${q === p ? '#ffe14d' : '#fff'}" stroke-width="${q === p ? 4 : 1.5}"/>`;
    s += `<line x1="${X(q.x)}" y1="${Y(q.y)}" x2="${X(q.x + q.vx * 0.6)}" y2="${Y(q.y + q.vy * 0.6)}" stroke="#fff" stroke-width="1.5" opacity="0.7"/>`;
  }
  const d = rj.sfr.inter.d;
  s += `<circle cx="${X(p.x)}" cy="${Y(p.y)}" r="9" fill="${col[p.side]}" stroke="#ffe14d" stroke-width="4"/><circle cx="${X(d.x)}" cy="${Y(d.y)}" r="9" fill="${col[d.side]}" stroke="#fff" stroke-width="1.5"/>`;
  s += `<circle cx="${X(d.x)}" cy="${Y(d.y)}" r="16" fill="none" stroke="#ff4d4d" stroke-width="3"/><circle cx="${X(rj.sfr.ix)}" cy="${Y(rj.sfr.iy)}" r="6" fill="#ff4d4d"/>`;
  s += `<text x="${X(d.x) * 1 + 20}" y="${Y(d.y) * 1 - 14}" fill="#fff" stroke="#000" stroke-width="0.6">kesici: tepki ${(0.32 - 0.18 * d.e.ant).toFixed(2)} s, hız ${d.vmax.toFixed(1)} m/s</text>`;
  const t = (y, txt, c = '#111') => `<text x="10" y="${68 * S + y}" fill="${c}">${txt}</text>`;
  s += `<rect y="${68 * S}" width="${105 * S}" height="110" fill="#f4f4f0"/>`;
  s += t(22, `Kırmızı/mavi: takımlar, çizgiler: hız yönü. Dakika ${(m.clock / 60).toFixed(1)} — pasör (sarı halka) vizyon ${(p.e.vis * 20).toFixed(0)}, pas ${(p.e.pas * 20).toFixed(0)}, karar ${(p.e.dec * 20).toFixed(0)}`);
  s += t(46, `SEÇİLDİ (sarı): ${ch.kind} pas, P(başarı) ${(100 * ch.ps).toFixed(0)}% [şerit ${(100 * ch.sfr.keep).toFixed(0)}%, alıcı ${(100 * ch.sfr.pRecv).toFixed(0)}%, isabet ${(100 * ch.sfr.acc).toFixed(0)}%], hız ×${ch.pace}, değer ${(1000 * ch.v).toFixed(1)}‰${ch.la ? ` (ileri bakış +${(1000 * ch.la).toFixed(1)}‰)` : ''}`, '#7a5d00');
  s += t(70, `REDDEDİLDİ (kırmızı kesikli): ${rj.kind} pas, daha ileri ama P(başarı) ${(100 * rj.ps).toFixed(0)}% — şerit ${(100 * rj.sfr.keep).toFixed(0)}%: halkalı rakip ${(rj.sfr.Tb).toFixed(2)} s'lik uçuşta şeride yetişir (kırmızı nokta: beklenen kayıp yeri)`, '#b00');
  s += t(94, `Değer: seçilen ${(1000 * ch.v).toFixed(1)}‰ / reddedilen ${(1000 * rj.v).toFixed(1)}‰ (alırsa ${(1000 * rj.vr).toFixed(1)}‰ ama kayıp tehlikesi düşülünce)`);
  return s + '</svg>';
}

fs.mkdirSync(out, { recursive: true });
found.forEach((f, i) => fs.writeFileSync(`${out}/kare-${i + 1}.svg`, f.svg));
console.log('frames', found.length, found.map((f) => (f.t / 60).toFixed(1) + "'").join(' '));
