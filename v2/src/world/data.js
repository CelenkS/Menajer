/**
 * Static data loader (T1): data/db.json, countries.json, clubstyles.json, realclubs.json, names/*.json.
 * Browser: fetch relative to this module. Node (tests): fs. Results are cached per process.
 * @module world/data
 */
const BASE = new URL('../../data/', import.meta.url);
const NAME_STYLES = ['tr', 'en', 'es', 'latam', 'br', 'pt', 'it', 'de', 'fr', 'nl', 'dk', 'se', 'no', 'fi', 'is', 'pl', 'cz', 'hu', 'ro', 'bg', 'rs', 'hr', 'ba', 'al', 'gr', 'ru', 'ua', 'ka', 'am', 'il', 'baltic', 'jp', 'kr', 'ar', 'ir', 'sea', 'afen', 'affr', 'maghreb'];

async function readJSON(rel) {
  const url = new URL(rel, BASE);
  if (typeof window === 'undefined' && url.protocol === 'file:') {
    const fs = await import('node:fs/promises');
    return JSON.parse(await fs.readFile(url, 'utf8'));
  }
  const r = await fetch(url);
  if (!r.ok) throw new Error('veri yüklenemedi: ' + rel);
  return r.json();
}

let cache = null;
/**
 * @param {{db?:boolean}} [opt] db:false skips the 2 MB real-teams pack (virtual mode still uses it for calibration if present)
 * @returns {Promise<{db:any, countries:any, styles:any, realclubs:any, names:Object<string,{first:string[], last:string[], nick?:string[]}>}>}
 */
export async function loadData(opt = {}) {
  if (cache && (cache.db || opt.db === false)) return cache;
  const [countries, styles, realclubs, db, ...names] = await Promise.all([
    readJSON('countries.json'), readJSON('clubstyles.json'), readJSON('realclubs.json'),
    opt.db === false ? Promise.resolve(null) : readJSON('db.json'),
    ...NAME_STYLES.map(s => readJSON(`names/${s}.json`))
  ]);
  const nm = {}; NAME_STYLES.forEach((s, i) => { nm[s] = names[i]; });
  cache = { countries, styles, realclubs, db, names: nm };
  return cache;
}
export { NAME_STYLES };
