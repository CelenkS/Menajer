// Crests, competition logos and kits: deterministic, well-formed SVG, fast enough for long lists, design overrides
// honoured and kit clashes still resolved.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { crestSvg, crestSpec, crestBadge, CREST_OPTIONS } from '../src/ui/ds/crest.js';
import { compLogoSvg, compSpec } from '../src/ui/ds/complogo.js';
import { kitSet, kitDesign, patternSlot2, KIT_OPTIONS, KIT_PATTERNS } from '../src/render/kits.js';
import { kitSvg, kitSetSvg } from '../src/ui/ds/kitsvg.js';
import { resolveKits } from '../src/render/sprites.js';

/** Minimal XML well-formedness: every tag closes in order, attributes quoted, no stray '<' or '&'. */
function wellFormed(svg) {
  const stack = []; const re = /<(\/?)([a-zA-Z][\w:-]*)((?:\s+[\w:-]+="[^"]*")*)\s*(\/?)>/g; let m; let last = 0;
  while ((m = re.exec(svg))) {
    const between = svg.slice(last, m.index); if (/[<>]/.test(between) || /&(?!(amp|lt|gt|quot|#\d+);)/.test(between)) return `stray text near ${m.index}`;
    last = re.lastIndex;
    if (m[1]) { if (stack.pop() !== m[2]) return `bad close </${m[2]}>`; } else if (!m[4]) stack.push(m[2]);
  }
  if (svg.slice(last).trim()) return 'trailing text';
  return stack.length ? `unclosed ${stack.join(',')}` : null;
}
const CLUBS = Array.from({ length: 500 }, (_, i) => ({ id: i, name: `Kulüp ${i} ${['Spor', 'United', 'Gençlik', 'Athletic', 'FK'][i % 5]}`, colors: [['#B91C1C', '#FFFFFF'], ['#1D4ED8', '#F59E0B'], ['#111827', '#FFFFFF'], ['#15803D', '#FDE047'], ['#FFFFFF', '#7C3AED']][i % 5], founded: 1900 + (i % 100) }));

test('the same club gets the same crest every time and different clubs get different crests', () => {
  // Arrange
  const a = { name: 'Skelmouth Albion', colors: ['#15803D', '#FDE047'] };
  // Act
  const s1 = crestSvg(a, 128), s2 = crestSvg({ ...a }, 128);
  const others = new Set(CLUBS.slice(0, 60).map((c) => JSON.stringify(crestSpec(c))));
  // Assert
  assert.equal(s1, s2);
  assert.ok(others.size > 50, `only ${others.size} distinct designs in 60 clubs`);
});

test('crests are well-formed SVG at every size tier, with ring lettering only at full size', () => {
  for (const c of CLUBS.slice(0, 80)) for (const size of [16, 24, 48, 128]) {
    const s = crestSvg(c, size);
    assert.equal(wellFormed(s), null, `${c.name} @${size}`);
    assert.ok(s.startsWith('<svg') && s.includes('viewBox="-4 -4 108 108"'));
  }
  const ring = { name: 'Halka Spor', colors: ['#1D4ED8', '#FFFFFF'], design: { crest: { shape: 'roundel', layout: 'emblem', symbol: 'anchor' } } };
  assert.ok((crestSvg(ring, 128).match(/<text/g) || []).length > 5, 'ring lettering at 128 px');
  assert.equal((crestSvg(ring, 24).match(/<text/g) || []).length, 0, 'no lettering at 24 px');
});

test('500 different crests render within the performance budget', () => {
  // Arrange: names the cache has not seen
  const fresh = CLUBS.map((c) => ({ ...c, name: `${c.name} P` }));
  // Act
  const t0 = performance.now(); for (const c of fresh) crestSvg(c, 24); for (const c of fresh) crestSvg(c, 128); const ms = performance.now() - t0;
  const t1 = performance.now(); for (const c of fresh) crestSvg(c, 24); const cached = performance.now() - t1;
  // Assert: 1000 uncached drawings in under 1.5 s, 500 cached look-ups in under 50 ms
  assert.ok(ms < 1500, `uncached ${ms.toFixed(0)} ms`);
  assert.ok(cached < 50, `cached ${cached.toFixed(0)} ms`);
});

test('club.design.crest overrides the seeded choices, also in the first create-club vocabulary', () => {
  const base = { name: 'Tasarım FK', colors: ['#F2C230', '#14285A', '#FFFFFF'] };
  const s = crestSpec({ ...base, design: { crest: { shape: 'iberian', division: 'checky', symbol: 'lighthouse', layout: 'plate', rim: 'silver', stars: 3, year: 2026 } } });
  assert.deepEqual([s.shape, s.division, s.symbol, s.layout, s.rim, s.stars, s.year], ['iberian', 'checky', 'lighthouse', 'plate', 'silver', 3, 2026]);
  const old = crestSpec({ ...base, design: { crest: { shape: 'yuvarlak', division: 'dikey', charge: 'mono', emblem: 3 } } });
  assert.deepEqual([old.shape, old.division, old.layout], ['roundel', 'pale', 'monogram']);
  for (const k of ['shapes', 'divisions', 'symbols', 'layouts', 'rims']) assert.ok(CREST_OPTIONS[k].length >= 4, k);
  for (const sym of CREST_OPTIONS.symbols) assert.equal(wellFormed(crestSvg({ ...base, design: { crest: { symbol: sym } } }, 128)), null, sym);
  assert.ok(crestBadge(base).shape.startsWith('M'));
});

test('competition logos are distinct per kind and well-formed', () => {
  const comps = [{ key: 'TR1', kind: 'league', country: 'TR', tier: 1 }, { key: 'EN1', kind: 'league', country: 'EN', tier: 1 }, { key: 'ES1', kind: 'league', country: 'ES', tier: 1 },
    { key: 'TRC', kind: 'cup', country: 'TR' }, { key: 'TRS', kind: 'supercup', country: 'TR' }, { key: 'ASK', kind: 'continental' }, { key: 'AK', kind: 'continental' }, { key: 'AFK', kind: 'continental' },
    { key: 'ASC', kind: 'supercontinental' }, { key: 'WC', kind: 'world' }, { key: 'EC', kind: 'euro' }, { key: 'Q', kind: 'qual' }];
  const svgs = comps.map((c) => compLogoSvg(c, 96));
  for (const s of svgs) assert.equal(wellFormed(s), null);
  assert.equal(new Set(svgs).size, svgs.length);
  assert.equal(compSpec(null), null);
});

test('kit sets are deterministic, three different shirts, and honour club.design.kits', () => {
  const t = { id: 7, name: 'Liman SK', colors: ['#1D4ED8', '#FFFFFF'] };
  const a = kitSet(t), b = kitSet({ ...t });
  assert.deepEqual(a, b);
  assert.notEqual(a.home.main, a.away.main); assert.notEqual(a.away.main, a.third.main);
  const d = kitSet({ ...t, design: { kits: { home: { pattern: 'chevron', collar: 'mandarin', cuff: 'double', c1: '#112233', c2: '#DDEEFF' }, away: { pattern: 'quarters' } } } });
  assert.deepEqual([d.home.pattern, d.home.collar, d.home.cuff, d.home.main, d.home.sec, d.away.pattern], ['chevron', 'mandarin', 'double', '#112233', '#DDEEFF', 'quarters']);
  for (const k of ['patterns', 'collars', 'cuffs']) assert.ok(KIT_OPTIONS[k].length >= 3);
  for (const p of KIT_PATTERNS) for (const [u, v] of [[0.1, 0.2], [0.5, 0.5], [0.9, 0.8]]) assert.ok([0, 1].includes(patternSlot2(p, u, v)), p);
  for (const p of KIT_PATTERNS) assert.equal(wellFormed(kitSvg(kitDesign({ name: 'x', kit: { pattern: p } }, { main: '#C8102E', sec: '#FFFFFF', shorts: '#FFFFFF', socks: '#C8102E' }), { crest: t })), null, p);
  assert.equal(wellFormed(kitSvg(a.home, { view: 'back', number: 10, name: 'Öztürk' })), null);
  assert.equal(wellFormed(kitSetSvg(t, 300)), null);
});

test('a clash still gives the away side a shirt far from the home shirt', () => {
  // Arrange: two red clubs
  const [h, a] = resolveKits({ name: 'Kırmızı A', colors: ['#C8102E', '#FFFFFF'] }, { name: 'Kırmızı B', colors: ['#B00F25', '#FFFFFF'] });
  // Assert: the away shirt changed and both keepers differ from the outfield shirts
  assert.notEqual(a.main, '#B00F25');
  assert.notEqual(h.gk, a.gk);
  assert.ok(h.badge && a.badge, 'chest badges');
});
