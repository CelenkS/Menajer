/**
 * Fictional town and district names for virtual mode (T1).
 * Built from language-typical parts (prefix + suffix, sometimes a leading word) so names sound local but are
 * invented. Every candidate is checked against the real place names the game knows (cities and districts from
 * the data files, words of every real club name in db.json) and a hand-made list of well-known towns the parts
 * could accidentally spell; anything that matches is rejected and redrawn.
 * @module world/towns
 */

/** @typedef {{pre:string[], suf:string[], lead?:string[], leadP?:number, join?:string}} TownStyle */

/** @type {Object<string, TownStyle>} */
const STYLES = {
  tr: { pre: ['Akça', 'Gökçe', 'Sümbül', 'Demir', 'Kızıl', 'Sarı', 'Çınar', 'Ilgaz', 'Gümüş', 'Altın', 'Pınar', 'Yel', 'Bulut', 'Ayaz', 'Erguvan', 'Sedir', 'Kekik', 'Lale', 'Mercan', 'Doruk', 'Poyraz', 'Ardıç', 'Söğüt', 'Yaban'],
    suf: ['ova', 'tepe', 'yaka', 'dere', 'bel', 'kent', 'pınar', 'ören', 'alan', 'çay', 'kaya', 'burun', 'yazı', 'bağ', 'eli', 'gedik', 'bük'] },
  en: { pre: ['Brack', 'Cran', 'Eller', 'Fenn', 'Gorm', 'Hask', 'Kell', 'Lorn', 'Marr', 'Quen', 'Rath', 'Skel', 'Thal', 'Wend', 'Yarr', 'Orm', 'Dray', 'Holm', 'Brent', 'Calder', 'Ember', 'Fallow', 'Glen', 'Harrow', 'Ivel', 'Kestrel', 'Larch', 'Moss', 'Rook', 'Sedge', 'Tarn', 'Wyre'],
    suf: ['bury', 'ford', 'ham', 'ley', 'ton', 'wick', 'mouth', 'field', 'stead', 'borough', 'by', 'combe', 'worth', 'bridge', 'well', 'dale', 'gate', 'hurst'] },
  es: { pre: ['Valde', 'Castro', 'Monte', 'Villa', 'Torre', 'Fuente', 'Peña', 'Arroyo', 'Cerro', 'Ribera', 'Alba', 'Mira', 'Sierra', 'Campo', 'Olme', 'Vega'],
    suf: ['blanca', 'rrubia', 'llano', 'dorada', 'verde', 'alta', 'nueva', 'clara', 'serena', 'rosa', 'mar', 'sol', 'fría', 'honda', 'lejos', 'cruz'],
    lead: ['San Martín de', 'Puerto', 'Santa Inés de', 'Villanueva de'], leadP: 0.18, leadSuf: ['los Olmos', 'la Vega', 'Albar', 'Montefrío', 'Cañada', 'Riolargo'] },
  it: { pre: ['Monte', 'Castel', 'Borgo', 'Villa', 'Ponte', 'Fonte', 'Rocca', 'Serra', 'Valle', 'Poggio', 'Torre', 'Acqua'],
    suf: ['ramo', 'chiaro', 'fiorito', 'verde', 'bruno', 'lungo', 'secco', 'franco', 'rosso', 'alto', 'nuovo', 'vento', 'sereno', 'santo', 'bello', 'dolce'], join: '' },
  de: { pre: ['Ahl', 'Bern', 'Diet', 'Eber', 'Falk', 'Gern', 'Hart', 'Ilm', 'Kalt', 'Lind', 'Mar', 'Nord', 'Oster', 'Ried', 'Sall', 'Tann', 'Wald', 'Wester', 'Zell', 'Brun', 'Eich', 'Hohen', 'Lauter', 'Roth'],
    suf: ['burg', 'heim', 'dorf', 'feld', 'hausen', 'stadt', 'bach', 'au', 'brück', 'ingen', 'stein', 'tal', 'hagen', 'rode', 'wangen', 'beck'] },
  fr: { pre: ['Beau', 'Mont', 'Clair', 'Roche', 'Val', 'Belle', 'Font', 'Chante', 'Haute', 'Grand', 'Ville', 'Pierre', 'Mar', 'Brie', 'Saule', 'Loup'],
    suf: ['ville', 'court', 'mont', 'fort', 'lac', 'fontaine', 'rive', 'pré', 'val', 'champ', 'roche', 'bois', 'mer', 'noire', 'claire', 'leu'],
    lead: ['Saint-Aubry-sur-', 'Sainte-Odile-de-', 'Les '], leadP: 0.12, leadSuf: ['Lorne', 'Vasselle', 'Brenne', 'Aubrac', 'Marne-Haute', 'Coudray'] },
  pt: { pre: ['Vila', 'Monte', 'Porto', 'Ribeira', 'Serra', 'Campo', 'Rio', 'Vale', 'Água', 'Pedra', 'Torre', 'Fonte', 'Barra', 'Cruz', 'Lagoa', 'Mata'],
    suf: [' Alegre', ' Dourada', ' Verde', ' Formosa', ' Nova', ' Funda', ' Clara', ' Serena', ' Bonita', ' Grande', ' do Sul', ' do Norte', ' Azul', ' Real', ' Branca', ' Fria'] },
  nl: { pre: ['Aal', 'Bree', 'Dor', 'Eem', 'Gel', 'Haar', 'IJssel', 'Kort', 'Leer', 'Maas', 'Nieu', 'Oost', 'Rijn', 'Spa', 'Ter', 'Vlie', 'Wester', 'Zand'],
    suf: ['dam', 'hoven', 'wijk', 'drecht', 'veen', 'horst', 'loo', 'kerk', 'broek', 'meer', 'sloot', 'dijk', 'burg', 'mond', 'hout', 'zijl'] },
  nordic: { pre: ['Al', 'Bjør', 'Dal', 'Eke', 'Fjell', 'Grå', 'Hav', 'Is', 'Kvarn', 'Lyng', 'Myr', 'Norr', 'Ros', 'Sjø', 'Ste', 'Tor', 'Ulv', 'Vest', 'Ørn', 'Sol'],
    suf: ['by', 'borg', 'vik', 'holm', 'stad', 'sund', 'berg', 'dal', 'nes', 'fjord', 'køping', 'ås', 'lund', 'rud', 'hamn', 'ved'] },
  pl: { pre: ['Bial', 'Grab', 'Jasn', 'Kalin', 'Lip', 'Modr', 'Olsz', 'Przy', 'Rad', 'Sosn', 'Strzel', 'Wiśn', 'Zielon', 'Dąbr', 'Brzez', 'Mił'],
    suf: ['owo', 'ice', 'no', 'ów', 'iec', 'ka', 'ino', 'ewo', 'ówka', 'any', 'ichów', 'awa'] },
  cz: { pre: ['Bělo', 'Hrad', 'Jasen', 'Kamen', 'Lipo', 'Mlad', 'Nové', 'Ostro', 'Pod', 'Roz', 'Sedl', 'Topol', 'Vrb', 'Zlat', 'Bor', 'Les'],
    suf: ['ov', 'ice', 'any', 'ín', 'ec', 'ná', 'ovice', 'ník', 'ovec', 'ště', 'ná Hora', 'ín nad Lomnicí'] },
  ro: { pre: ['Albi', 'Brad', 'Codr', 'Deal', 'Fag', 'Lunc', 'Măr', 'Nuc', 'Plop', 'Râmn', 'Sălc', 'Tei', 'Zăvo', 'Stejar', 'Mureș', 'Vad'],
    suf: ['ești', 'eni', 'ița', 'ani', 'oasa', 'ișor', 'u Mare', 'u Nou', 'ova', 'ăuți'] },
  yu: { pre: ['Bel', 'Brez', 'Dub', 'Gor', 'Jasen', 'Kamen', 'Lip', 'Mlad', 'Novo', 'Ostr', 'Pod', 'Rav', 'Sred', 'Topol', 'Vrb', 'Zlat'],
    suf: ['ac', 'ica', 'ovo', 'evo', 'ovac', 'ina', 'ije', 'ane', 'nik', 'ograd', 'ovina', 'ište'] },
  gr: { pre: ['Ag', 'Ampel', 'Dafn', 'Elai', 'Kalam', 'Kastr', 'Lef', 'Mel', 'Neo', 'Pal', 'Plat', 'Ro', 'Stav', 'Thal', 'Vrys', 'Xer'],
    suf: ['oupoli', 'ochori', 'ada', 'ona', 'iotissa', 'ia', 'akia', 'eika', 'otopos', 'ochori Ano', 'okampos', 'ini'] },
  ru: { pre: ['Bel', 'Bor', 'Ver', 'Gor', 'Zarech', 'Kamen', 'Krasno', 'Lipov', 'Novo', 'Ozer', 'Pribrezh', 'Sosnov', 'Svetlo', 'Topol', 'Yasno', 'Zelen'],
    suf: ['sk', 'ograd', 'ovo', 'insk', 'yevo', 'ozersk', 'odar', 'ny', 'ovka', 'yansk', 'okamsk', 'ogorsk'] },
  ja: { pre: ['Aoba', 'Hoshi', 'Kiri', 'Kogane', 'Mizu', 'Mori', 'Nagi', 'Sakura', 'Shirane', 'Sora', 'Tsuki', 'Yuki', 'Hinata', 'Kaede', 'Akane', 'Momiji'],
    suf: ['dai', 'gaoka', 'hama', 'kawa', 'mine', 'sato', 'tani', 'shima', 'hara', 'mura', 'oka', 'daira'] },
  ko: { pre: ['Ha', 'Seo', 'Mi', 'So', 'Dal', 'Bit', 'Na', 'Geum', 'Hae', 'Byeol', 'Sae', 'Yun'],
    suf: ['rang', 'bit', 'naru', 'gyeol', 'sol', 'deul', 'maru', 'nuri', 'on', 'ra', 'bom', 'eum'], post: ['-si', '', '', ''] },
  ar: { pre: ['Al-', 'Ain ', 'Wadi ', 'Ras ', 'Bir ', 'Jabal ', 'Umm ', 'Qasr '],
    suf: ['Nakhil', 'Rimal', 'Safa', 'Zahra', 'Ward', 'Najm', 'Sahil', 'Qamar', 'Faris', 'Hilal', 'Ruwad', 'Lulu', 'Ghadir', 'Bustan', 'Nada', 'Shams'], join: '' }
};
/** Country code → town style. */
const BY_COUNTRY = { TR: 'tr', EN: 'en', SC: 'en', US: 'en', AU: 'en', ES: 'es', AR: 'es', CO: 'es', MX: 'es', IT: 'it', DE: 'de', AT: 'de', CH: 'de', FR: 'fr', BE: 'nl',
  PT: 'pt', BR: 'pt', NL: 'nl', DK: 'nordic', SE: 'nordic', NO: 'nordic', PL: 'pl', CZ: 'cz', RO: 'ro', RS: 'yu', HR: 'yu', GR: 'gr', RU: 'ru', UA: 'ru', JP: 'ja', KR: 'ko', SA: 'ar' };

/** Well-known real towns the parts above could spell (lower case). The data-derived list covers the rest. */
const KNOWN_REAL = new Set(['ashford', 'breznik', 'brackley', 'holmbury', 'glenrothes', 'marlow', 'yeşilyurt', 'yeşilova', 'villa clara', 'villaclara', 'lagoa dourada', 'plopeni', 'mizuno', 'hinatazaka', 'albesti', 'tarnow', 'radawa', 'brentford', 'brentwood', 'calderdale', 'glenrothes', 'harrow', 'kelso', 'larchmont', 'mossley', 'ormskirk', 'rookwood', 'thalham', 'wendover', 'holmfirth',
  'montecristo', 'villaverde', 'torremolinos', 'fuenteovejuna', 'valdemoro', 'montenuevo', 'campomar', 'albacete', 'miramar', 'villanueva', 'castrourdiales', 'monterosa',
  'montebello', 'castelfranco', 'borgoverde', 'pontedera', 'valleverde', 'roccasecca', 'acquafredda', 'torrenova', 'montealto', 'castelnuovo', 'villafranca', 'serravalle',
  'hartheim', 'lindau', 'nordhausen', 'osterburg', 'tannheim', 'waldorf', 'wernigerode', 'eberbach', 'falkenstein', 'lauterbach', 'rothenburg', 'hohenstein', 'eichstätt', 'zell', 'marbach', 'bernau', 'walddorf', 'lindenfeld', 'hartenstein',
  'beaumont', 'montfort', 'clairvaux', 'valcourt', 'bellefontaine', 'fontainebleau', 'grandville', 'villemer', 'beauval', 'montclair', 'rochefort', 'marmont',
  'vila nova', 'porto alegre', 'rio verde', 'vale formoso', 'campo grande', 'rio grande', 'monte alegre', 'barra mansa', 'vila real', 'ribeira grande', 'serra dourada', 'agua branca', 'lagoa santa', 'cruz alta', 'campo formoso', 'rio claro', 'porto real', 'mata grande', 'fonte nova', 'serra azul', 'vila verde', 'campo alegre', 'monte verde', 'pedra branca', 'rio branco', 'barra do sul', 'vale verde', 'torre nova',
  'aaldam', 'oosterhout', 'maastricht', 'eindhoven', 'zandvoort', 'westerkerk', 'rijnsburg', 'haarlem', 'gelderland', 'nieuwveen', 'zandam', 'terborg', 'ijsselmonde', 'oostdijk', 'maasdam', 'breedam',
  'alby', 'dalby', 'holmsund', 'rosenborg', 'sollund', 'torsby', 'vestby', 'ulvik', 'solberg', 'stenungsund', 'ekeby', 'havdal', 'norrköping', 'solna', 'dalsund', 'isfjord', 'grålund',
  'radom', 'lipno', 'grabowo', 'brzeziny', 'sosnowiec', 'zielonka', 'dąbrowa', 'jasionka', 'kalinowo', 'olszewo', 'wiśniewo', 'strzelce', 'miłowice',
  'hradec', 'kamenice', 'lipov', 'mladov', 'podivín', 'rozany', 'topolany', 'zlatice', 'borovany', 'lesnice', 'ostrov', 'hradany',
  'lipova', 'brad', 'plopeni', 'valeni', 'teius', 'albesti', 'luncani', 'codrul',
  'belica', 'dubovac', 'gornji', 'kamenica', 'lipovac', 'novovac', 'ostrovica', 'ravna', 'topola', 'vrbovec', 'zlatar', 'belovo', 'brezovica', 'mladenovac', 'podgorica', 'sredina',
  'kalamata', 'kastoria', 'neochori', 'platanos', 'melissia', 'agia', 'stavros', 'rodia', 'xerokampos', 'palaiochori', 'dafni',
  'belgorod', 'novosibirsk', 'krasnodar', 'zelenograd', 'gorodets', 'kamensk', 'lipovka', 'ozersk', 'borovo', 'novograd', 'krasnoyarsk', 'sosnovka', 'zelenodolsk', 'svetlogorsk', 'yasnogorsk', 'verkhovina',
  'mizuho', 'morioka', 'hoshino', 'kirishima', 'sakurai', 'yukihama', 'tsukishima', 'aobadai', 'hinata', 'mizushima', 'sakuragaoka', 'koganei', 'shiranemura', 'akanezaka', 'kirigaoka', 'moriya', 'momijidani',
  'hanam', 'seosan', 'misan', 'dalseo', 'naju', 'haenam', 'geumsan', 'seorang', 'hanuri',
  'al-safa', 'al-zahra', 'ras al-khaimah', 'al-nakhil', 'ain shams', 'wadi musa', 'umm qasr', 'al-shams', 'al-hilal', 'al-faris', 'bir zeit', 'jabal ali', 'al-sahil', 'al-bustan', 'al-qamar']);

/** Normalised (lower case, no accents) form used for name comparisons. */
export const normPlace = s => String(s).toLocaleLowerCase('tr').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ı/g, 'i');

/**
 * Real place names known to the game (normalised).
 * @param {Object} data loadData() result
 * @returns {Set<string>}
 */
export function realPlaceNames(data) {
  const out = new Set();
  const add = s => { if (s && String(s).length >= 3) out.add(normPlace(s)); };
  for (const k of KNOWN_REAL) add(k);
  const lc = data.countries.leagueCountries;
  for (const code in lc) for (const c of lc[code].cities || []) add(c.split(':')[0]);
  const st = data.styles && data.styles.styles;
  if (st) for (const code in st) for (const city in st[code].districts || {}) { add(city); for (const d of st[code].districts[city]) add(d); }
  if (data.realclubs && data.realclubs.clubs) for (const name in data.realclubs.clubs) { const c = data.realclubs.clubs[name]; if (c && c[2]) add(c[2]); }
  if (data.db && data.db.clubs) for (const c of data.db.clubs) {
    add(c[1]); if (c[4]) add(c[4]);
    for (const w of String(c[1]).split(/[\s\-.'’]+/)) if (w.length >= 4) add(w.replace(/(spor|gücü)$/i, ''));
  }
  return out;
}

/**
 * Town-name generator for one country.
 * @param {string} code country code
 * @param {{pick:Function, chance:Function}} rng
 * @param {Set<string>} banned normalised names that must not be produced (real places + names already used)
 * @returns {() => string}
 */
export function townNamer(code, rng, banned) {
  const S = STYLES[BY_COUNTRY[code] || 'en'];
  const make = () => {
    if (S.lead && rng.chance(S.leadP || 0)) {
      const lead = rng.pick(S.lead);
      const tail = rng.pick(S.leadSuf);
      return lead.endsWith('-') ? lead + tail : `${lead} ${tail}`;
    }
    let name = rng.pick(S.pre) + (S.join ?? '') + rng.pick(S.suf);
    if (S.post) name += rng.pick(S.post);
    // tidy the joint: no triple letters, and one vowel where a vowel meets the same vowel ("Vega"+"alta" → "Vegalta")
    if (BY_COUNTRY[code] !== 'nl' && BY_COUNTRY[code] !== 'en') name = name.replace(/([aeiouăâîı])\1/gi, '$1');
    name = name.replace(/([a-zäöüçğış])\1\1/gi, '$1$1');
    return name.charAt(0).toLocaleUpperCase('tr') + name.slice(1);
  };
  return () => {
    for (let i = 0; i < 80; i++) {
      const n = make(), k = normPlace(n);
      if (banned.has(k) || banned.has(k.replace(/-si$/, ''))) continue;
      banned.add(k);
      return n;
    }
    // fall back to a two-part compound that cannot collide with the list
    const n = make() + ' ' + make(); banned.add(normPlace(n)); return n;
  };
}

/** For tests: all style keys and the countries using them. */
export const TOWN_STYLES = { STYLES, BY_COUNTRY };
