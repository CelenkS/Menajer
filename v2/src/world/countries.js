/**
 * Countries (T1): builds W.countries from data/countries.json and maps the db's English nationality strings to codes.
 * @module world/countries
 */
const FLAG = code => (/^[A-Z]{2}$/.test(code) && !['EN', 'SC', 'WA', 'ND', 'XK'].includes(code)
  ? String.fromCodePoint(...[...code].map(c => 0x1F1E6 + c.charCodeAt(0) - 65)) : ({ EN: '🏴', SC: '🏴', WA: '🏴', ND: '🇬🇧', XK: '🇽🇰' })[code] || '🏳️');

/** @returns {{byDb:Object<string,string>, list:Object[]}} */
export function nationIndex(data) {
  const byDb = {};
  for (const n of data.countries.nations) byDb[n[0]] = n[1];
  return { byDb };
}

/** Create W.countries (all nations; league countries get rules/windows/cities). */
export function buildCountries(W, data) {
  for (const [, code, name, adj, conf, style, rep] of data.countries.nations) {
    const lc = data.countries.leagueCountries[code];
    W.countries[code] = {
      code, name, adj, rep, conf, cult: style, nameStyle: style, flag: FLAG(code),
      leagues: [], cupId: null, superCupId: null,
      rules: lc ? { maxForeign: lc.rules.maxForeign ?? null, minHomegrown: lc.rules.minHomegrown ?? null, squadMax: lc.rules.squadMax ?? 28, nonEU: !!lc.rules.nonEU } : { maxForeign: null, minHomegrown: null, squadMax: 28 },
      winterBreak: lc ? lc.winterBreak : null,
      windows: lc ? lc.windows : null,
      cities: lc ? lc.cities.map(s => s.split(':')[0]) : [],
      ...(lc ? { league: { money: lc.money, wage: lc.wage, valueLevel: lc.valueLevel, fans: lc.fans, youthIntake: lc.youthIntake } } : {})
    };
  }
  return W.countries;
}

/** Calendar config per league country for core/time.js buildCalendar. */
export function calendarConfig(W) {
  const out = {};
  for (const c of Object.values(W.countries)) if (c.leagues.length) out[c.code] = { windows: c.windows, winterBreak: c.winterBreak, youthIntake: c.league?.youthIntake };
  return out;
}
