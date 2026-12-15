/**
 * Dates and the season calendar (T1).
 *
 * Dates are ISO 'YYYY-MM-DD' strings (UTC days). Season `Y` runs from Y-07-01 to (Y+1)-06-30.
 * The calendar fixes, for every season: pre-season, league weekends, international breaks, winter breaks
 * (per country), transfer windows with deadline days (per country), continental match weeks, domestic cup weeks,
 * free midweeks, youth-intake days and season-end processing. Competitions and the day loop read it from `W.cal`.
 * @module core/time
 */

const DAY = 86400000;

/** @param {string} d @returns {number} days since 1970-01-01 */
export function dayNum(d) { return Math.floor(Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10)) / DAY); }
/** @param {number} n days since epoch @returns {string} */
export function fromDayNum(n) { return new Date(n * DAY).toISOString().slice(0, 10); }
export function addDays(d, n) { return fromDayNum(dayNum(d) + n); }
export function diffDays(a, b) { return dayNum(b) - dayNum(a); }
/** 0 = Sunday … 6 = Saturday */
export function weekday(d) { return (dayNum(d) + 4) % 7; }
/** Monday of the week containing d */
export function mondayOf(d) { const w = weekday(d); return addDays(d, w === 0 ? -6 : 1 - w); }
export function ymd(y, m, day) { return `${y}-${String(m).padStart(2, '0')}-${String(day).padStart(2, '0')}`; }
/** First date on/after d with the given weekday */
export function onOrAfter(d, wd) { return addDays(d, (wd - weekday(d) + 7) % 7); }
/** Last date on/before d with the given weekday */
export function onOrBefore(d, wd) { return addDays(d, -((weekday(d) - wd + 7) % 7)); }
export const isBetween = (d, a, b) => d >= a && d <= b;
export const month = d => +d.slice(5, 7);
export const dom = d => +d.slice(8, 10);
/** Season (start year) a date belongs to. */
export function seasonOf(d) { const y = +d.slice(0, 4); return +d.slice(5, 7) >= 7 ? y : y - 1; }
/** 'MM-DD' inside season Y → full date (Jul–Dec → Y, Jan–Jun → Y+1) */
export function seasonDate(Y, md) { const m = +md.slice(0, 2); return `${m >= 7 ? Y : Y + 1}-${md}`; }
export const seasonLabel = Y => `${Y}/${String((Y + 1) % 100).padStart(2, '0')}`;

const MONTHS_TR = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
const DAYS_TR = ['Pazar', 'Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi'];
/** "14 Eylül 2026 Pazartesi" / short "14 Eyl" */
export function formatDate(d, { short = false, weekday: wd = false, year = true } = {}) {
  const m = MONTHS_TR[month(d) - 1];
  let s = `${dom(d)} ${short ? m.slice(0, 3) : m}`;
  if (year && !short) s += ' ' + d.slice(0, 4);
  if (wd) s += ' ' + DAYS_TR[weekday(d)];
  return s;
}
export { MONTHS_TR, DAYS_TR };

/**
 * Default per-country calendar config (countries can override in data/countries.json → leagueCountries).
 * windows: 'MM-DD' [open, close]; the close day is Deadline Day.
 */
export const DEFAULT_WINDOWS = { summer: ['07-01', '09-01'], winter: ['01-02', '02-02'] };

/**
 * Build the calendar for season Y.
 * @param {number} Y
 * @param {Object<string,{windows?:{summer:[string,string],winter:[string,string]}, winterBreak?:{start:string,end:string}|null, youthIntake?:string}>} countryCfg
 * @returns {Calendar}
 *
 * @typedef {Object} Calendar
 * @property {number} season
 * @property {string} start, end
 * @property {{start:string,end:string}} preseason
 * @property {string} leagueStart  first league Saturday
 * @property {string} leagueEnd    last league Sunday
 * @property {{start:string,end:string,name:string}[]} intl
 * @property {Object<string,{start:string,end:string}>} winter        per country
 * @property {Object<string,{summer:{open:string,close:string}, winter:{open:string,close:string}}>} windows per country ('*' default)
 * @property {Object<string,string>} youthIntake per country
 * @property {{q1:string[], q2:string[], q3:string[], po:string[], lp:string[], kpo:string[], r16:string[], qf:string[], sf:string[], final:string}} ASK  (Tue dates; second legs a week later)
 * @property {Object} AK   same keys (Thursdays)
 * @property {Object} AFK  same keys, lp has 6 dates (Thursdays)
 * @property {string} superCupDomestic  Saturday before league start
 * @property {string} superCupContinental
 * @property {string[]} cupDates  domestic cup round dates (Wednesdays), last = final
 * @property {string[]} freeMidweeks Wednesdays available for league midweek rounds
 * @property {string} awardsDay
 * @property {string} rollover   last day of the season (contracts expire)
 */
export function buildCalendar(Y, countryCfg = {}) {
  const S = md => seasonDate(Y, md);
  const tue = md => onOrAfter(addDays(mondayOf(S(md)), 0), 2);
  const thu = md => onOrAfter(mondayOf(S(md)), 4);
  const wed = md => onOrAfter(mondayOf(S(md)), 3);
  const sat = md => onOrAfter(S(md), 6);

  const leagueStart = sat('08-08');
  const leagueEnd = onOrBefore(S('05-24'), 0);
  const intl = [
    ['09-01', 'Eylül milli arası'], ['10-06', 'Ekim milli arası'], ['11-10', 'Kasım milli arası'], ['03-20', 'Mart milli arası']
  ].map(([md, name]) => { const s = sat(md); return { start: addDays(s, -5), end: addDays(s, 4), name }; });
  // continental week anchors (Monday of these dates' weeks)
  const euro = (day, lpAnchors) => ({
    q1: [day('07-07'), day('07-14')], q2: [day('07-21'), day('07-28')], q3: [day('08-04'), day('08-11')], po: [day('08-18'), day('08-25')],
    lp: lpAnchors.map(day),
    kpo: [day('02-16'), day('02-23')], r16: [day('03-09'), day('03-16')], qf: [day('04-06'), day('04-13')], sf: [day('04-27'), day('05-04')]
  });
  const ASK = euro(tue, ['09-15', '09-29', '10-20', '11-03', '11-24', '12-08', '01-19', '01-26']); ASK.final = onOrAfter(S('05-28'), 6);
  const AK = euro(thu, ['09-15', '09-29', '10-20', '11-03', '11-24', '12-08', '01-19', '01-26']); AK.final = wed('05-18');
  const AFK = euro(thu, ['09-29', '10-20', '11-03', '11-24', '12-08', '12-15']); AFK.final = wed('05-25');
  const superCupContinental = wed('08-10');
  const superCupDomestic = onOrBefore(addDays(leagueStart, -1), 6);
  const cupDates = ['09-22', '10-27', '12-01', '01-12', '02-02', '03-02', '04-20', '05-11'].map(wed);
  // midweeks used by anything above or inside intl breaks are not free
  const busy = new Set();
  for (const c of [ASK, AK, AFK]) for (const k of ['q1', 'q2', 'q3', 'po', 'lp', 'kpo', 'r16', 'qf', 'sf']) for (const d of c[k]) busy.add(mondayOf(d));
  for (const d of cupDates) busy.add(mondayOf(d));
  const freeMidweeks = [];
  for (let m = mondayOf(addDays(leagueStart, 7)); m < leagueEnd; m = addDays(m, 7)) {
    const w = addDays(m, 2);
    if (busy.has(m)) continue;
    if (intl.some(b => isBetween(w, b.start, b.end))) continue;
    freeMidweeks.push(w);
  }
  const windows = { '*': { summer: { open: S(DEFAULT_WINDOWS.summer[0]), close: S(DEFAULT_WINDOWS.summer[1]) }, winter: { open: S(DEFAULT_WINDOWS.winter[0]), close: S(DEFAULT_WINDOWS.winter[1]) } } };
  const winter = {}, youthIntake = {};
  for (const code in countryCfg) {
    const c = countryCfg[code];
    if (c.windows) windows[code] = { summer: { open: S(c.windows.summer[0]), close: S(c.windows.summer[1]) }, winter: { open: S(c.windows.winter[0]), close: S(c.windows.winter[1]) } };
    if (c.winterBreak) winter[code] = { start: S(c.winterBreak.start), end: S(c.winterBreak.end) };
    youthIntake[code] = S(c.youthIntake || '03-25');
  }
  return {
    season: Y, start: ymd(Y, 7, 1), end: ymd(Y + 1, 6, 30),
    preseason: { start: ymd(Y, 7, 1), end: addDays(leagueStart, -1) },
    leagueStart, leagueEnd, intl, winter, windows, youthIntake,
    ASK, AK, AFK, superCupDomestic, superCupContinental, cupDates, freeMidweeks,
    awardsDay: ymd(Y + 1, 6, 5), rollover: ymd(Y + 1, 6, 30)
  };
}

/** Is d inside an international break? */
export function inIntlBreak(cal, d) { return cal.intl.some(b => isBetween(d, b.start, b.end)); }
/** Is d inside the winter break of country? */
export function inWinterBreak(cal, country, d) { const w = cal.winter[country]; return !!w && isBetween(d, w.start, w.end); }
/** Transfer window state for a country on date d: {open, kind:'summer'|'winter'|null, close, deadline:boolean, daysLeft} */
export function windowState(cal, country, d) {
  const w = cal.windows[country] || cal.windows['*'];
  for (const kind of ['summer', 'winter']) {
    const x = w[kind];
    if (isBetween(d, x.open, x.close)) return { open: true, kind, close: x.close, deadline: d === x.close, daysLeft: diffDays(d, x.close) };
  }
  // next opening
  const next = d < w.winter.open ? (d < w.summer.open ? w.summer : w.winter) : null;
  return { open: false, kind: null, close: null, deadline: false, daysLeft: -1, nextOpen: next ? next.open : null };
}
