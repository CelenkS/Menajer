// League choices for pickers: grouped by country (flag header), Türkiye first, then by league strength.
import { flag } from './flags.js';

/** League label without the country already shown in the group header ("Almanya 2. Ligi" -> "İkinci Lig"). */
export function leagueShort(name, countryName, tier) {
  let n = String(name || '').trim();
  if (countryName && n.toLocaleLowerCase('tr').startsWith(countryName.toLocaleLowerCase('tr'))) n = n.slice(countryName.length).trim();
  if (!n || /^(birinci )?lig(i)?$/i.test(n) || n === 'Ligi') return tier > 1 ? `${tier}. Lig` : 'Birinci Lig';
  if (/^2\. ?ligi?$/i.test(n) || /^ikinci lig$/i.test(n)) return 'İkinci Lig';
  return n.replace(/ Ligi$/, ' Lig');
}

/** True when the league's own name already says the country ("İngiltere Ligi"), so the picker needs no country hint. */
const hasCountry = (name, country) => !!country && String(name || '').toLocaleLowerCase('tr').startsWith(country.toLocaleLowerCase('tr'));

/**
 * @param {{id:any, name:string, country:string, tier?:number, teams?:any[]}[]} comps
 * @param {{countries?:Object<string,{name:string, rep?:number}>, rank?:Object<string,number>, names?:Object<string,string>, value?:(c:any)=>string, first?:{v:string,l:string}[]}} [o]
 */
export function leagueChoices(comps, o = {}) {
  const by = new Map();
  for (const c of comps) { if (!by.has(c.country)) by.set(c.country, []); by.get(c.country).push(c); }
  const cname = (k) => o.countries?.[k]?.name || o.names?.[k] || k;
  const strength = (k) => (o.rank && o.rank[k] != null ? 1000 - o.rank[k] : 0) * 1000 + (o.countries?.[k]?.rep ?? 0);
  const keys = [...by.keys()].sort((a, b) => (a === 'TR' ? -1 : b === 'TR' ? 1 : strength(b) - strength(a) || cname(a).localeCompare(cname(b), 'tr')));
  const groups = keys.map((k) => {
    const ls = by.get(k).slice().sort((a, b) => (a.tier || 1) - (b.tier || 1));
    return { group: cname(k), icon: () => flag(k, 20), sub: ls.length > 1 ? `${ls.length} lig` : null,
      items: ls.map((c) => ({ v: String(o.value ? o.value(c) : c.id), l: c.name || leagueShort(c.name, cname(k), c.tier || 1), sub: `${c.tier || 1}. kademe`, tsub: hasCountry(c.name, cname(k)) ? null : cname(k), meta: c.teams ? `${c.teams.length} kulüp` : null, kw: `${c.name} ${k}` })) };
  });
  return [...(o.first || []), ...groups];
}
