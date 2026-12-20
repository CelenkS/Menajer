/**
 * Menajer 26 — World schema (T1). THE contract every team codes against.
 *
 * The World `W` is one plain-JSON object: no functions, no class instances, no Maps.
 * Entities live in tables keyed by integer ids (core/ids.js, one global sequence, so an id is unique across tables).
 * Dates are ISO strings 'YYYY-MM-DD' (UTC calendar days). Money is integer euros. Wages are WEEKLY gross euros.
 *
 * Change policy: fields may be ADDED (document them here and in the factory); never rename or change meaning.
 * Other teams: if you need a new field, add a request in studio/requests/t1.md (or add it in your own sub-object,
 * e.g. `player.dev` for T4 development state, and tell T1 so validate() learns about it).
 *
 * @module world/schema
 */

export const SCHEMA_VERSION = 1;

// ---------------------------------------------------------------------------------------------
// Attributes
// ---------------------------------------------------------------------------------------------

/** Technical attributes (1–20). `lth` (long throws) is an extension over ARCHITECTURE.md. */
export const ATTR_TECH = ['fin', 'lon', 'pas', 'cro', 'dri', 'fir', 'tec', 'hea', 'tck', 'mar', 'fk', 'pen', 'cor', 'lth'];
/** Mental attributes (1–20). `pos` = positioning, `com` = communication/organising, `con` = concentration. */
export const ATTR_MENT = ['dec', 'ant', 'pos', 'otb', 'vis', 'com', 'cmp', 'con', 'wor', 'agg', 'bra', 'ldr', 'tea', 'fla', 'det'];
/** Physical attributes (1–20). `jum` = jumping reach, `nat` = natural fitness. */
export const ATTR_PHYS = ['pac', 'acc', 'sta', 'str', 'agi', 'bal', 'jum', 'nat'];
/** Goalkeeping attributes (1–20). `pun` (punching tendency) and `rus` (rushing out) are extensions. Outfielders have 1–5 here. */
export const ATTR_GK = ['ref', 'han', 'one', 'aer', 'kic', 'thr', 'cmd', 'ecc', 'pun', 'rus'];
/** Every attribute key in a fixed canonical order (also used by the save codec). Append only. */
export const ATTRS = [...ATTR_TECH, ...ATTR_MENT, ...ATTR_PHYS, ...ATTR_GK];

/** Turkish labels for attributes. */
export const ATTR_LABEL = {
  fin: 'Bitiricilik', lon: 'Uzaktan şut', pas: 'Pas', cro: 'Orta', dri: 'Top sürme', fir: 'İlk kontrol', tec: 'Teknik',
  hea: 'Kafa vuruşu', tck: 'Top kapma', mar: 'Markaj', fk: 'Serbest vuruş', pen: 'Penaltı', cor: 'Korner', lth: 'Uzun taç',
  dec: 'Karar verme', ant: 'Önsezi', pos: 'Pozisyon alma', otb: 'Topsuz alan', vis: 'Vizyon', com: 'İletişim',
  cmp: 'Soğukkanlılık', con: 'Konsantrasyon', wor: 'Çalışkanlık', agg: 'Agresiflik', bra: 'Cesaret', ldr: 'Liderlik',
  tea: 'Takım oyunu', fla: 'Yaratıcılık', det: 'Kararlılık',
  pac: 'Hız', acc: 'Hızlanma', sta: 'Dayanıklılık', str: 'Güç', agi: 'Çeviklik', bal: 'Denge', jum: 'Zıplama', nat: 'Doğal kondisyon',
  ref: 'Refleks', han: 'Elle kontrol', one: 'Bire bir', aer: 'Hava hakimiyeti', kic: 'Degaj', thr: 'Oyuna sokma',
  cmd: 'Alan hakimiyeti', ecc: 'Sıradışılık', pun: 'Yumruklama eğilimi', rus: 'Çıkış eğilimi'
};

/** Hidden attributes (1–20), never shown raw to the player; scouting reveals hints. `spo` sportsmanship and `ctr` controversy are extensions. */
export const HIDDEN = ['prof', 'amb', 'loy', 'pres', 'temp', 'cons', 'imp', 'inj', 'adapt', 'spo', 'ctr'];
export const HIDDEN_LABEL = {
  prof: 'Profesyonellik', amb: 'Hırs', loy: 'Sadakat', pres: 'Baskıya dayanıklılık', temp: 'Mizaç', cons: 'İstikrar',
  imp: 'Büyük maç oyuncusu', inj: 'Sakatlık eğilimi', adapt: 'Uyum', spo: 'Centilmenlik', ctr: 'Olay çıkarma'
};

// ---------------------------------------------------------------------------------------------
// Positions
// ---------------------------------------------------------------------------------------------

/** Position codes (FM-like). Order = back to front. */
export const POSITIONS = ['GK', 'DL', 'DC', 'DR', 'WBL', 'WBR', 'DM', 'ML', 'MC', 'MR', 'AML', 'AMC', 'AMR', 'ST'];
/** Turkish short labels. */
export const POS_LABEL = {
  GK: 'KL', DL: 'SLB', DC: 'STP', DR: 'SĞB', WBL: 'SLKB', WBR: 'SĞKB', DM: 'DOS', ML: 'SLO', MC: 'MO', MR: 'SĞO',
  AML: 'SLK', AMC: 'OOS', AMR: 'SĞK', ST: 'SF'
};
/** Turkish long labels. */
export const POS_NAME = {
  GK: 'Kaleci', DL: 'Sol bek', DC: 'Stoper', DR: 'Sağ bek', WBL: 'Sol kanat bek', WBR: 'Sağ kanat bek', DM: 'Defansif orta saha',
  ML: 'Sol orta saha', MC: 'Merkez orta saha', MR: 'Sağ orta saha', AML: 'Sol kanat', AMC: 'Ofansif orta saha', AMR: 'Sağ kanat', ST: 'Santrfor'
};
/** Line group per position: 'G' keeper, 'D' defence, 'M' midfield, 'A' attack. */
export const POS_GROUP = { GK: 'G', DL: 'D', DC: 'D', DR: 'D', WBL: 'D', WBR: 'D', DM: 'M', ML: 'M', MC: 'M', MR: 'M', AML: 'A', AMC: 'A', AMR: 'A', ST: 'A' };

/** Contract squad roles. */
export const SQUAD_ROLES = ['star', 'first', 'rotation', 'backup', 'youth'];
export const SQUAD_ROLE_LABEL = { star: 'Yıldız oyuncu', first: 'İlk 11 oyuncusu', rotation: 'Rotasyon oyuncusu', backup: 'Yedek', youth: 'Genç oyuncu' };

/** Person roles. */
export const PERSON_ROLES = ['manager', 'assistant', 'coach', 'gkcoach', 'setpiece', 'fitness', 'physio', 'scout', 'analyst', 'dof', 'youthcoach', 'chairman', 'agent'];
export const PERSON_ROLE_LABEL = {
  manager: 'Teknik direktör', assistant: 'Yardımcı antrenör', coach: 'Antrenör', gkcoach: 'Kaleci antrenörü', setpiece: 'Duran top antrenörü',
  fitness: 'Kondisyoner', physio: 'Fizyoterapist', scout: 'Gözlemci', analyst: 'Performans analisti', dof: 'Sportif direktör',
  youthcoach: 'Altyapı sorumlusu', chairman: 'Başkan', agent: 'Menajer (oyuncu temsilcisi)'
};
/** Staff attributes (1–20), `person.sat`. */
export const STAFF_ATTRS = [
  'attacking', 'defending', 'technical', 'tactical', 'mental', 'fitness', 'goalkeeping', 'setPieces',
  'judgingAbility', 'judgingPotential', 'motivation', 'manMgmt', 'youth', 'discipline', 'negotiation',
  'physio', 'sportsScience', 'analysis', 'adaptability', 'determination'
];
export const STAFF_ATTR_LABEL = {
  attacking: 'Hücum antrenmanı', defending: 'Savunma antrenmanı', technical: 'Teknik antrenman', tactical: 'Taktik bilgisi',
  mental: 'Zihinsel antrenman', fitness: 'Kondisyon antrenmanı', goalkeeping: 'Kaleci antrenmanı', setPieces: 'Duran toplar',
  judgingAbility: 'Yetenek ölçme', judgingPotential: 'Potansiyel ölçme', motivation: 'Motivasyon', manMgmt: 'İnsan yönetimi',
  youth: 'Gençlerle çalışma', discipline: 'Disiplin', negotiation: 'Pazarlık', physio: 'Fizyoterapi', sportsScience: 'Spor bilimi',
  analysis: 'Performans analizi', adaptability: 'Uyum', determination: 'Kararlılık'
};
/** Manager tactical philosophies (person.style.philosophy). */
export const PHILOSOPHIES = ['possession', 'gegenpress', 'counter', 'direct', 'wing', 'balanced', 'defensive'];
export const PHILOSOPHY_LABEL = {
  possession: 'Topa sahip olma', gegenpress: 'Önde baskı', counter: 'Kontra atak', direct: 'Direkt oyun', wing: 'Kanat oyunu',
  balanced: 'Dengeli', defensive: 'Savunma öncelikli'
};

/** Competition kinds. */
export const COMP_KINDS = ['league', 'cup', 'continental', 'supercup', 'playoff', 'pool']; // pool: non-league clubs below the bottom division (no fixtures)
/** Stage types. */
export const STAGE_TYPES = ['league', 'groups', 'ko', 'leaguePhase'];

/** Mail priority: ordinary mails (0–1) NEVER stop "Devam"; 2+ stop it. */
export const MAIL_PRIORITY = { info: 0, normal: 1, important: 2, critical: 3 };
/** Reasons continue() can stop with (see game/game.js). */
export const STOP_REASONS = ['match', 'press', 'offer', 'deadline', 'contract', 'job', 'board', 'mail', 'seasonEnd', 'youthIntake', 'event', 'maxDays', 'gameOver'];

// ---------------------------------------------------------------------------------------------
// Typedefs
// ---------------------------------------------------------------------------------------------

/**
 * @typedef {Object<string, number>} Attrs  key → 1..20 (see ATTRS)
 *
 * @typedef {Object} Contract
 * @property {number} wage         weekly gross €
 * @property {string} until        'YYYY-06-30' usually
 * @property {number|null} release release clause € (null = none)
 * @property {{goal?:number, assist?:number, cleanSheet?:number, appearance?:number, promotion?:number, title?:number}} bonuses  € per event
 * @property {'star'|'first'|'rotation'|'backup'|'youth'} role
 * @property {string|null} signed  date the contract was signed
 * @property {{fromClubId:number, until:string, wageShare:number, fee?:number, option?:number, obligation?:boolean, recall?:boolean}|null} loan  set while ON LOAN (clubId = borrowing club)
 *
 * @typedef {Object} SeasonStats
 * @property {number} apps    starts + sub appearances
 * @property {number} subs    sub appearances
 * @property {number} min     minutes
 * @property {number} g       goals
 * @property {number} a       assists
 * @property {number} cs      clean sheets (GK/defenders)
 * @property {number} yc
 * @property {number} rc
 * @property {number} rSum    sum of match ratings ×10 (avg = rSum/rN/10)
 * @property {number} rN      rated matches
 * @property {number} motm
 * @property {Object<number,{apps:number,g:number,a:number,min:number}>} [byComp] per competition id
 *
 * @typedef {Object} Player
 * @property {number} id
 * @property {string} name       full display name
 * @property {string} first
 * @property {string} last
 * @property {string} short      e.g. "M. Yılmaz" or mononym
 * @property {string} born       'YYYY-MM-DD'
 * @property {string} nat        country code (W.countries key)
 * @property {string|null} nat2
 * @property {string[]} pos      natural positions, best first (POSITIONS codes)
 * @property {Object<string,number>} posR  position familiarity 1..20 for every position ≥ 5 (natural = 20)
 * @property {'R'|'L'|'B'} foot  preferred foot (B = both)
 * @property {{l:number,r:number}} feet  foot strength 1..20
 * @property {number} height     cm
 * @property {number} weight     kg
 * @property {number|null} clubId  null = free agent
 * @property {number|null} squadNo
 * @property {boolean} youth     true while in the club's youth squad (club.youthSquad)
 * @property {Attrs} at
 * @property {Object<string,number>} hid   hidden attributes (HIDDEN)
 * @property {number} ca         current ability 1..200 (= computeCA(at,pos) from world/ability.js)
 * @property {number} pa         potential ability 1..200 (≥ ca)
 * @property {{local:number, world:number}} rep  0..100
 * @property {Contract|null} con
 * @property {number} value      market value €
 * @property {number|null} agentId
 * @property {number} cond       condition 0..100
 * @property {number} sharp      match sharpness 0..100
 * @property {number} morale     0..100 (50 = okay)
 * @property {{playtime:number, promises:number, club:number, manager:number}} happy  each -10..10
 * @property {{type:string, until:string, sev:number}|null} inj
 * @property {number} ban  matches of suspension remaining (0 = available). Optional `banComp` (comp id) if the ban is competition-specific
 * @property {Object<number, SeasonStats>} stats   keyed by season start year
 * @property {{season:number, clubId:number, apps:number, g:number, a:number, avgR:number}[]} career  past seasons summary
 * @property {string[]} traits   preferred moves (see TRAITS)
 * @property {string} personality  derived label (Turkish)
 * @property {Object<string,number>} [ext]  team extensions bucket (e.g. T4 development, T2 match form)
 * @property {number} [srcId]    source id in data/db.json (real mode only)
 * @property {number|null} [retired]  season retired, if retired (then clubId=null and not in any squad)
 * @property {{look:Object}|undefined} [face]  procedural portrait params (skin, hair...)
 *
 * @typedef {Object} Club
 * @property {number} id
 * @property {string} name       display name ("Galatasaray")
 * @property {string} short      ≤ 12 chars
 * @property {string} abbr       3 letters
 * @property {string} full       official long name
 * @property {string[]} colors   [primary, secondary, tertiary] hex
 * @property {{home:Kit, away:Kit, third:Kit, gk:Kit}} kit
 * @property {CrestParams} crest
 * @property {string} city
 * @property {string} country    country code
 * @property {number|null} compId  current domestic league comp id
 * @property {number} founded
 * @property {number} rep        0..100
 * @property {{name:string, seats:number, kind:'modern'|'classic'|'small'|'athletics', age:number, owned:boolean, pitch:number}} stadium
 * @property {{balance:number, transferBudget:number, wageBudget:number, income:Object<string,number>, spend:Object<string,number>, debt:number, loan:({principal:number, rate:number, until:string}|null), sponsor:{name:string, yearly:number, until:string}, ticket:number, revenueEst:number, history:Object[]}} finance
 * @property {{train:number, youth:number, recruit:number, juniorCoaching:number}} facilities  1..20
 * @property {number|null} chairmanId
 * @property {number|null} managerId
 * @property {number[]} staffIds
 * @property {number[]} squad
 * @property {number[]} youthSquad
 * @property {number[]} loanedOut
 * @property {{confidence:number, expectation:{league:number, cup:string, continental:string|null}, vision:{k:string, v:any}[], patience:number, ambition:number}} board
 * @property {{mood:number, base:number, ultras:number}} fans  mood 0..100, base = typical attendance
 * @property {number[]} rivals   club ids (first = fiercest)
 * @property {Object|null} tactics  AI club tactic (format owned by T2 match/tactics.js)
 * @property {{nameStyle:string, youthNat:string, profile:string}} identity  youth origin etc.
 * @property {{season:number, compId:number, pos:number, pts:number}[]} hist  league finishes
 * @property {Object<string,number>} trophies  "compKey" → count (compKey like 'TR-L1', 'ASK')
 *
 * @typedef {{pattern:'plain'|'stripes'|'hoops'|'halves'|'sash'|'quarters'|'pinstripes'|'band'|'chevron', c1:string, c2:string, c3:string, shorts:string, socks:string}} Kit
 * @typedef {{shape:'shield'|'round'|'badge'|'oval'|'diamond'|'classic', field:string, c1:string, c2:string, c3:string, division:'plain'|'stripes'|'halves'|'quarters'|'chevron'|'band'|'saltire', symbol:'star'|'ball'|'eagle'|'lion'|'wolf'|'anchor'|'tower'|'crown'|'tree'|'wave'|'horse'|'bull'|'sun'|'none', stars:number, initials:string, ring:boolean, year:number}} CrestParams
 *
 * @typedef {Object} Person
 * @property {number} id
 * @property {string} name
 * @property {string} first
 * @property {string} last
 * @property {string} born
 * @property {string} nat
 * @property {string} role       PERSON_ROLES
 * @property {Object<string,number>} sat   STAFF_ATTRS 1..20 (chairmen/agents have only relevant ones)
 * @property {number} rep        0..100
 * @property {number|null} clubId
 * @property {{wage:number, until:string}|null} contract   wage weekly €
 * @property {{season:number, clubId:number, role:string, note?:string}[]} history
 * @property {{formation:string, philosophy:string, mentality:number}|null} style   managers (and assistants)
 * @property {{wealth?:number, patience?:number, ambition?:number, meddling?:number}} [chair]  chairman traits 1..20
 * @property {{greed?:number, clients?:number[]}} [agent]  agent traits
 * @property {{badge:string|null, playedAt:string|null}} [bg]  coaching badge / former playing level
 * @property {boolean} [human]  true for the user's manager person
 * @property {number} [exPlayerId] if a retired player became staff
 *
 * @typedef {Object} Country
 * @property {string} code
 * @property {string} name      Turkish name ("İngiltere")
 * @property {string} adj       Turkish nationality adjective ("İngiliz")
 * @property {number} rep       0..100 football reputation
 * @property {string} cult      cultural region (for names, styles, transfers)
 * @property {string} conf      confederation 'EU'|'SA'|'NA'|'AS'|'AF'|'OC'
 * @property {number[]} leagues comp ids of domestic leagues (tier order)
 * @property {number|null} cupId
 * @property {number|null} superCupId
 * @property {string} nameStyle key of data/names/<style>.json
 * @property {string} flag      emoji flag (UI may ignore)
 * @property {{maxForeign:number|null, minHomegrown:number|null, squadMax:number}} rules
 * @property {{start:string, end:string}|null} winterBreak  'MM-DD' within the season
 * @property {{summer:[string,string], winter:[string,string]}} windows  'MM-DD' open/close (close = deadline day)
 * @property {string[]} cities
 *
 * @typedef {Object} Tie   a knockout pairing
 * @property {number} id
 * @property {number|null} a        first-named club (home in leg 1)
 * @property {number|null} b
 * @property {number} legs          1|2
 * @property {number[]} fixtures
 * @property {number|null} winner
 * @property {string} [from]        e.g. 'W:123' bracket source (winner of tie 123) for bracket UI
 *
 * @typedef {Object} Stage
 * @property {string} key           stable key 'L', 'R1', 'QF', 'LP', 'PO', 'Q1'...
 * @property {string} name          Turkish label ("Çeyrek final")
 * @property {'league'|'groups'|'ko'|'leaguePhase'} type
 * @property {number} legs
 * @property {number[]} teams
 * @property {Tie[]} [ties]
 * @property {{name:string, teams:number[], table:TableRow[]}[]} [groups]
 * @property {TableRow[]} [table]
 * @property {string[]} dates       planned match dates
 * @property {boolean} done
 * @property {boolean} [neutralFinal]
 * @property {boolean} [extraTime]  KO: extra time before penalties
 * @property {boolean} [awayGoals]  always false (modern rules), kept for clarity
 *
 * @typedef {Object} TableRow
 * @property {number} clubId
 * @property {number} p
 * @property {number} w
 * @property {number} d
 * @property {number} l
 * @property {number} gf
 * @property {number} ga
 * @property {number} pts
 * @property {string} form   last 5, newest last: 'G'(galibiyet) 'B'(beraberlik) 'M'(mağlubiyet)
 * @property {number} pos
 * @property {number} [ded]  points deducted
 * @property {string} [zone] 'champion'|'ask'|'ak'|'afk'|'promote'|'playoff'|'relegate'|'relPlayoff'|'ko'|'koPlayoff'|'out'
 *
 * @typedef {Object} Competition
 * @property {number} id
 * @property {string} key        stable key across seasons: 'TR1','TR2','TR-CUP','TR-SC','ASK','AK','AFK','ESC'
 * @property {string} name       Turkish display name
 * @property {string} short
 * @property {'league'|'cup'|'continental'|'supercup'|'playoff'|'pool'} kind
 * @property {string|null} country
 * @property {number} tier       1 = top
 * @property {number} season
 * @property {number[]} teams
 * @property {Object} format     kind-specific ({rr:2} for leagues, {size:36, matches:8} for league phase…)
 * @property {Stage[]} stages
 * @property {number} cur        index of the current stage
 * @property {{winner?:number, perWin?:number, perDraw?:number, perRound?:Object<string,number>, tvPool?:number, merit?:number[], participation?:number}} prize  €
 * @property {{promote:number, promotePlayoff:number, relegate:number, relegatePlayoff:number, continental:{comp:string, from:number, to:number}[]}} places
 * @property {TableRow[]} table  derived league table (league comps: stage 0 table)
 * @property {Object<string,number>} tiebreak  e.g. {h2h:1} when head-to-head precedes goal difference
 * @property {{bg:string, fg:string, accent:string}} [look] presentation hint (continental nights)
 * @property {number|null} winner
 * @property {number|null} up    comp id of the league above (leagues)
 * @property {number|null} down  comp id of the league below
 * @property {boolean} active    false when not running this season
 *
 * @typedef {Object} MatchResult
 * @property {number} hg
 * @property {number} ag
 * @property {boolean} [et]       went to extra time (hg/ag include ET goals)
 * @property {{h:number,a:number}|null} [pens]
 * @property {{t:string, m:number, side:'h'|'a', p?:number, a?:number, k?:string}[]} [ev] compact events: t='g'(goal) 'og' 'pen' 'yc' 'rc' 'inj' 'sub'; m=minute; p=player id; a=assist id
 * @property {{h:Object, a:Object}} [stats]  shots, sot, poss, xg, corners, fouls…
 * @property {Object<number, number>} [ratings]  playerId → rating×10
 * @property {{h:number[], a:number[]}} [lineups]  XI then subs used
 * @property {number} [motm]
 * @property {'fast'|'engine'|'stub'} src
 *
 * @typedef {Object} Fixture
 * @property {number} id
 * @property {number} compId
 * @property {number} season
 * @property {number} stage      index into comp.stages
 * @property {number} round      matchday number within the stage (1-based)
 * @property {string} rname      Turkish round label ("12. hafta", "Yarı final rövanş")
 * @property {string} date
 * @property {number} home
 * @property {number} away
 * @property {boolean} neutral
 * @property {number} leg        0 single, 1 first leg, 2 second leg
 * @property {number|null} tieId
 * @property {MatchResult|null} result
 * @property {number|null} att   attendance
 * @property {boolean} [derby]
 * @property {boolean} [user]    involves the human's club (set at scheduling and on job change)
 *
 * @typedef {Object} Mail
 * @property {number} id
 * @property {string} date
 * @property {string} from       display sender ("Yönetim Kurulu")
 * @property {string} kind       'board'|'transfer'|'contract'|'scout'|'staff'|'media'|'fans'|'match'|'injury'|'job'|'youth'|'finance'|'system'|'press'|'promise'|'competition'
 * @property {string} subject
 * @property {string} body
 * @property {number} pri        MAIL_PRIORITY
 * @property {boolean} read
 * @property {boolean} stop      true → continue() stops when it arrives (pri ≥ 2 sets it)
 * @property {{label:string, action:string, payload:Object}[]} [actions]  buttons → game/actions.js
 * @property {{kind:string, id:number}[]} [refs]
 * @property {string|null} [due] decision deadline
 * @property {boolean} [done]    decision taken
 *
 * @typedef {Object} NewsItem
 * @property {number} id
 * @property {string} date
 * @property {string} cat       'match'|'transfer'|'rumour'|'injury'|'manager'|'board'|'competition'|'award'|'record'|'youth'|'general'
 * @property {string} title
 * @property {string} body
 * @property {{kind:string, id:number}[]} refs
 * @property {number} imp       importance 0..3
 * @property {string|null} [country]
 *
 * @typedef {Object} Offer   transfer/loan offer (fields owned by T4 career/transfers.js; listed for reference)
 * @property {number} id
 * @property {number} playerId
 * @property {number} from      buying club id
 * @property {number} to        selling club id (null for free agent)
 * @property {'transfer'|'loan'|'free'} type
 * @property {number} fee
 * @property {string} status    'pending'|'accepted'|'rejected'|'countered'|'withdrawn'|'completed'|'collapsed'
 * @property {string} date
 *
 * @typedef {Object} World
 * @property {number} v
 * @property {number} seed
 * @property {'real'|'virtual'} mode
 * @property {string} date
 * @property {number} season          start year
 * @property {number} seq             id sequence (core/ids.js)
 * @property {Object<string,{s:number}>} rng  rng stream states (core/rng.js)
 * @property {{personId:number, clubId:number|null, unemployedSince:string|null, name:string, slot:string|null, startSeason:number, flags:Object}} me
 * @property {Object<string,Country>} countries
 * @property {Object<number,Club>} clubs
 * @property {Object<number,Player>} players
 * @property {Object<number,Person>} people
 * @property {Object<number,Competition>} comps
 * @property {Object<number,Fixture>} fixtures
 * @property {{log:Object[], offers:Object<number,Offer>, rumours:Object[], loans:Object[]}} transfers
 * @property {NewsItem[]} news
 * @property {Mail[]} inbox
 * @property {{seasons:Object[], records:Object, clubs:Object<number,Object>}} history
 * @property {{countries:Object<string,{pts:number[], total:number, rank:number}>, clubs:Object<number,{pts:number[], total:number}>}} coeff
 * @property {Object<number,number>} knowledge   playerId → 0..1 scouting knowledge for the human
 * @property {{shortlist:number[], searches:Object[], settings:Object, onboarding:Object}} ui
 * @property {Object} cal              current season calendar (core/time.js buildCalendar)
 * @property {Object<string,Object>} ext   per-team extension buckets: ext.career (T4), ext.match (T2) …
 * @property {Object} meta             {created, savedAt, playDays, version}
 */

/** Player preferred moves (traits). Match engine (T2) maps these to decisions and skill moves. */
export const TRAITS = [
  'stepOver', 'roulette', 'elastico', 'nutmeg', 'heelFlick', 'rabona', 'feint', // skill moves
  'cutsInside', 'hugsLine', 'getsForward', 'staysBack', 'runsWithBall', 'shootsFromDistance', 'placesShots', 'powerShots',
  'triesKillerBalls', 'playsShort', 'playsLong', 'switchesPlay', 'dwellsOnBall', 'divesIntoTackles', 'staysOnFeet',
  'arguesWithOfficials', 'marksTight', 'curlsBall', 'chipsKeeper', 'beatsOffside', 'targetMan', 'penaltyBoxPoacher', 'longThrow',
  'comesForCrosses', 'sweeperKeeper', 'distributesQuickly'
];
export const TRAIT_LABEL = {
  stepOver: 'Makas yapar', roulette: 'Ruleta yapar', elastico: 'Elastiko yapar', nutmeg: 'Bacak arası atar', heelFlick: 'Topuk vuruşu yapar',
  rabona: 'Rabona yapar', feint: 'Çalım için gövde hareketi yapar', cutsInside: 'İçeri kat eder', hugsLine: 'Çizgiye yakın oynar',
  getsForward: 'Fırsat buldukça ileri çıkar', staysBack: 'Geride kalır', runsWithBall: 'Topla ilerler', shootsFromDistance: 'Uzaktan şut dener',
  placesShots: 'Plase vuruş yapar', powerShots: 'Sert vurur', triesKillerBalls: 'Ara pası dener', playsShort: 'Kısa pas oynar',
  playsLong: 'Uzun top oynar', switchesPlay: 'Oyunun yönünü değiştirir', dwellsOnBall: 'Topu ayağında tutar', divesIntoTackles: 'Yerde müdahale eder',
  staysOnFeet: 'Ayakta kalır', arguesWithOfficials: 'Hakemle tartışır', marksTight: 'Adam adama yapışır', curlsBall: 'Falsolu vurur',
  chipsKeeper: 'Kaleciyi aşırtır', beatsOffside: 'Ofsayt çizgisinde oynar', targetMan: 'Hedef santrfor', penaltyBoxPoacher: 'Ceza sahası golcüsü',
  longThrow: 'Uzun taç atar', comesForCrosses: 'Ortalara çıkar', sweeperKeeper: 'Libero kaleci', distributesQuickly: 'Oyunu hızlı başlatır'
};

// ---------------------------------------------------------------------------------------------
// Factories (always produce every field, so other teams can rely on presence)
// ---------------------------------------------------------------------------------------------

/** @returns {Attrs} all attributes at `v` */
export function blankAttrs(v = 10) { const a = {}; for (const k of ATTRS) a[k] = v; return a; }
/** @returns {Object<string,number>} */
export function blankHidden(v = 10) { const h = {}; for (const k of HIDDEN) h[k] = v; return h; }
/** @returns {SeasonStats} */
export function blankStats() { return { apps: 0, subs: 0, min: 0, g: 0, a: 0, cs: 0, yc: 0, rc: 0, rSum: 0, rN: 0, motm: 0, byComp: {} }; }

/**
 * @param {Partial<Player> & {id:number}} p
 * @returns {Player}
 */
export function createPlayer(p) {
  const first = p.first ?? '', last = p.last ?? (p.name || '');
  const name = p.name ?? [first, last].filter(Boolean).join(' ');
  return {
    id: p.id, name, first, last, short: p.short ?? shortName(first, last),
    born: p.born ?? '2000-01-01', nat: p.nat ?? 'TR', nat2: p.nat2 ?? null,
    pos: p.pos ?? ['MC'], posR: p.posR ?? { [(p.pos ?? ['MC'])[0]]: 20 },
    foot: p.foot ?? 'R', feet: p.feet ?? { l: 6, r: 20 }, height: p.height ?? 180, weight: p.weight ?? 75,
    clubId: p.clubId ?? null, squadNo: p.squadNo ?? null, youth: p.youth ?? false,
    at: p.at ?? blankAttrs(), hid: p.hid ?? blankHidden(), ca: p.ca ?? 100, pa: p.pa ?? 100,
    rep: p.rep ?? { local: 20, world: 5 }, con: p.con ?? null, value: p.value ?? 0, agentId: p.agentId ?? null,
    cond: p.cond ?? 100, sharp: p.sharp ?? 60, morale: p.morale ?? 60,
    happy: p.happy ?? { playtime: 0, promises: 0, club: 0, manager: 0 },
    inj: p.inj ?? null, ban: p.ban ?? 0, stats: p.stats ?? {}, career: p.career ?? [], traits: p.traits ?? [],
    personality: p.personality ?? 'Dengeli', ext: p.ext ?? {}, retired: p.retired ?? null,
    ...(p.srcId != null ? { srcId: p.srcId } : {}), ...(p.face ? { face: p.face } : {})
  };
}

/** "Mehmet Yılmaz" → "M. Yılmaz"; mononyms stay. */
export function shortName(first, last) {
  if (!first) return last;
  if (!last) return first;
  return first[0] + '. ' + last;
}

/**
 * @param {{wage:number, until:string}} c
 * @returns {Contract}
 */
export function createContract(c) {
  return { wage: c.wage, until: c.until, release: c.release ?? null, bonuses: c.bonuses ?? {}, role: c.role ?? 'rotation', signed: c.signed ?? null, loan: c.loan ?? null };
}

/** @param {Partial<Club> & {id:number, name:string}} c @returns {Club} */
export function createClub(c) {
  const colors = c.colors ?? ['#1E3A8A', '#FFFFFF', '#111827'];
  const kit = c.kit ?? {
    home: { pattern: 'plain', c1: colors[0], c2: colors[1], c3: colors[2], shorts: colors[1], socks: colors[0] },
    away: { pattern: 'plain', c1: colors[1], c2: colors[0], c3: colors[2], shorts: colors[1], socks: colors[1] },
    third: { pattern: 'plain', c1: '#111827', c2: colors[0], c3: colors[1], shorts: '#111827', socks: '#111827' },
    gk: { pattern: 'plain', c1: '#16A34A', c2: '#0B0B0B', c3: '#FFFFFF', shorts: '#0B0B0B', socks: '#16A34A' }
  };
  return {
    id: c.id, name: c.name, short: c.short ?? c.name.slice(0, 12), abbr: c.abbr ?? c.name.slice(0, 3).toLocaleUpperCase('tr'), full: c.full ?? c.name,
    colors, kit, crest: c.crest ?? { shape: 'shield', field: colors[0], c1: colors[0], c2: colors[1], c3: colors[2], division: 'plain', symbol: 'none', stars: 0, initials: (c.abbr ?? c.name.slice(0, 3)).toUpperCase(), ring: false, year: c.founded ?? 1920 },
    city: c.city ?? '', country: c.country ?? 'TR', compId: c.compId ?? null, founded: c.founded ?? 1920,
    rep: c.rep ?? 30,
    stadium: c.stadium ?? { name: (c.name + ' Stadı'), seats: 10000, kind: 'small', age: 30, owned: true, pitch: 15 },
    finance: c.finance ?? { balance: 0, transferBudget: 0, wageBudget: 0, income: {}, spend: {}, debt: 0, loan: null, sponsor: { name: '', yearly: 0, until: '' }, ticket: 15, revenueEst: 0, history: [] },
    facilities: c.facilities ?? { train: 10, youth: 10, recruit: 10, juniorCoaching: 10 },
    chairmanId: c.chairmanId ?? null, managerId: c.managerId ?? null, staffIds: c.staffIds ?? [],
    squad: c.squad ?? [], youthSquad: c.youthSquad ?? [], loanedOut: c.loanedOut ?? [],
    board: c.board ?? { confidence: 60, expectation: { league: 10, cup: 'R16', continental: null }, vision: [], patience: 10, ambition: 10 },
    fans: c.fans ?? { mood: 60, base: 8000, ultras: 10 }, rivals: c.rivals ?? [], tactics: c.tactics ?? null,
    identity: c.identity ?? { nameStyle: 'tr', youthNat: c.country ?? 'TR', profile: 'balanced' },
    hist: c.hist ?? [], trophies: c.trophies ?? {}, ext: c.ext ?? {}
  };
}

/** @param {Partial<Person> & {id:number, role:string}} p @returns {Person} */
export function createPerson(p) {
  const first = p.first ?? '', last = p.last ?? (p.name || '');
  const sat = {}; for (const k of STAFF_ATTRS) sat[k] = (p.sat && p.sat[k]) ?? 8;
  return {
    id: p.id, name: p.name ?? [first, last].filter(Boolean).join(' '), first, last, born: p.born ?? '1975-01-01', nat: p.nat ?? 'TR',
    role: p.role, sat, rep: p.rep ?? 20, clubId: p.clubId ?? null, contract: p.contract ?? null, history: p.history ?? [],
    style: p.style ?? null, ...(p.chair ? { chair: p.chair } : {}), ...(p.agent ? { agent: p.agent } : {}),
    bg: p.bg ?? { badge: null, playedAt: null }, ...(p.human ? { human: true } : {}), ext: p.ext ?? {}
  };
}

/** @param {Partial<Competition> & {id:number, key:string, name:string, kind:string}} c @returns {Competition} */
export function createCompetition(c) {
  return {
    id: c.id, key: c.key, name: c.name, short: c.short ?? c.name, kind: c.kind, country: c.country ?? null, tier: c.tier ?? 1,
    season: c.season ?? 0, teams: c.teams ?? [], format: c.format ?? {}, stages: c.stages ?? [], cur: c.cur ?? 0,
    prize: c.prize ?? {}, places: c.places ?? { promote: 0, promotePlayoff: 0, relegate: 0, relegatePlayoff: 0, continental: [] },
    table: c.table ?? [], tiebreak: c.tiebreak ?? {}, look: c.look ?? null, winner: c.winner ?? null,
    up: c.up ?? null, down: c.down ?? null, active: c.active ?? true, ext: c.ext ?? {}
  };
}

/** @returns {Stage} */
export function createStage(s) {
  return { key: s.key, name: s.name, type: s.type, legs: s.legs ?? 1, teams: s.teams ?? [], ties: s.ties ?? (s.type === 'ko' ? [] : undefined),
    groups: s.groups, table: s.table ?? (s.type === 'league' || s.type === 'leaguePhase' ? [] : undefined), dates: s.dates ?? [], done: s.done ?? false,
    neutralFinal: s.neutralFinal ?? false, extraTime: s.extraTime ?? true, awayGoals: false, ...(s.meta ? { meta: s.meta } : {}) };
}

/** @returns {Fixture} */
export function createFixture(f) {
  return { id: f.id, compId: f.compId, season: f.season, stage: f.stage ?? 0, round: f.round ?? 1, rname: f.rname ?? '', date: f.date,
    home: f.home, away: f.away, neutral: f.neutral ?? false, leg: f.leg ?? 0, tieId: f.tieId ?? null, result: f.result ?? null, att: f.att ?? null,
    ...(f.derby ? { derby: true } : {}), ...(f.user ? { user: true } : {}) };
}

/** @returns {TableRow} */
export function createTableRow(clubId) { return { clubId, p: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0, pts: 0, form: '', pos: 0, ded: 0 }; }

/** @returns {Mail} */
export function createMail(m) {
  const pri = m.pri ?? MAIL_PRIORITY.normal;
  return { id: m.id, date: m.date, from: m.from ?? 'Kulüp', kind: m.kind ?? 'system', subject: m.subject ?? '', body: m.body ?? '', pri,
    read: false, stop: m.stop ?? pri >= MAIL_PRIORITY.important, actions: m.actions ?? [], refs: m.refs ?? [], due: m.due ?? null, done: false };
}

/** @returns {NewsItem} */
export function createNews(n) {
  return { id: n.id, date: n.date, cat: n.cat ?? 'general', title: n.title ?? '', body: n.body ?? '', refs: n.refs ?? [], imp: n.imp ?? 1, country: n.country ?? null };
}

/** @returns {World} empty world shell */
export function createWorld({ seed, mode, date, season }) {
  return {
    v: SCHEMA_VERSION, seed, mode, date, season, seq: 1, rng: {},
    me: { personId: 0, clubId: null, unemployedSince: null, name: '', slot: null, startSeason: season, flags: {} },
    countries: {}, clubs: {}, players: {}, people: {}, comps: {}, fixtures: {},
    transfers: { log: [], offers: {}, rumours: [], loans: [] },
    news: [], inbox: [], history: { seasons: [], records: {}, clubs: {} },
    coeff: { countries: {}, clubs: {} }, knowledge: {},
    ui: { shortlist: [], searches: [], settings: {}, onboarding: {} },
    cal: {}, ext: {}, meta: { created: date, savedAt: null, playDays: 0, version: SCHEMA_VERSION }
  };
}

// ---------------------------------------------------------------------------------------------
// Validation
// ---------------------------------------------------------------------------------------------

const isInt = v => Number.isInteger(v);
const isDate = v => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);

/**
 * Validates world invariants. Cheap enough to run in tests and after load (≈ 50 ms for a full real world).
 * @param {World} W
 * @param {{limit?:number}} [opt]
 * @returns {string[]} error messages (empty = valid)
 */
export function validate(W, opt = {}) {
  const limit = opt.limit ?? 200, err = [];
  const e = m => { if (err.length < limit) err.push(m); };
  if (!W || typeof W !== 'object') return ['world missing'];
  for (const k of ['countries', 'clubs', 'players', 'people', 'comps', 'fixtures']) if (!W[k] || typeof W[k] !== 'object') e('W.' + k + ' missing');
  if (err.length) return err;
  if (!isDate(W.date)) e('W.date invalid');
  if (!isInt(W.seq)) e('W.seq invalid');
  let maxId = 0;
  const inSquad = new Map();
  for (const id in W.clubs) {
    const c = W.clubs[id];
    if (c.id !== +id) e(`club ${id} id mismatch`);
    maxId = Math.max(maxId, c.id);
    if (!W.countries[c.country]) e(`club ${id} unknown country ${c.country}`);
    if (c.compId != null && !W.comps[c.compId]) e(`club ${id} unknown comp ${c.compId}`);
    for (const pid of c.squad) {
      const p = W.players[pid];
      if (!p) { e(`club ${id} squad has missing player ${pid}`); continue; }
      if (p.clubId !== c.id) e(`player ${pid} in squad of ${id} but clubId=${p.clubId}`);
      if (inSquad.has(pid)) e(`player ${pid} in two squads`); inSquad.set(pid, c.id);
    }
    for (const pid of c.youthSquad) {
      const p = W.players[pid];
      if (!p) { e(`club ${id} youth has missing player ${pid}`); continue; }
      if (p.clubId !== c.id || !p.youth) e(`youth player ${pid} inconsistent`);
      if (inSquad.has(pid)) e(`player ${pid} in two squads`); inSquad.set(pid, c.id);
    }
    if (c.managerId != null && (!W.people[c.managerId] || W.people[c.managerId].clubId !== c.id)) e(`club ${id} manager inconsistent`);
    if (c.chairmanId != null && !W.people[c.chairmanId]) e(`club ${id} chairman missing`);
    for (const sid of c.staffIds) if (!W.people[sid] || W.people[sid].clubId !== c.id) e(`club ${id} staff ${sid} inconsistent`);
  }
  for (const id in W.players) {
    const p = W.players[id];
    maxId = Math.max(maxId, p.id);
    if (p.id !== +id) e(`player ${id} id mismatch`);
    if (p.retired) continue;
    if (p.clubId != null && inSquad.get(p.id) !== p.clubId) e(`player ${id} clubId ${p.clubId} but not in its squad`);
    if (!W.countries[p.nat]) e(`player ${id} unknown nat ${p.nat}`);
    if (!isDate(p.born)) e(`player ${id} born invalid`);
    if (!Array.isArray(p.pos) || !p.pos.length || p.pos.some(x => !POSITIONS.includes(x))) e(`player ${id} pos invalid`);
    for (const k of ATTRS) { const v = p.at[k]; if (!isInt(v) || v < 1 || v > 20) { e(`player ${id} attr ${k}=${v}`); break; } }
    for (const k of HIDDEN) { const v = p.hid[k]; if (!isInt(v) || v < 1 || v > 20) { e(`player ${id} hidden ${k}=${v}`); break; } }
    if (!(p.ca >= 1 && p.ca <= 200) || !(p.pa >= p.ca && p.pa <= 200)) e(`player ${id} ca/pa ${p.ca}/${p.pa}`);
    if (p.clubId != null && !p.con) e(`player ${id} at club without contract`);
    if (p.con && (!isDate(p.con.until) || !(p.con.wage > 0))) e(`player ${id} contract invalid`);
    if (!(p.value >= 0)) e(`player ${id} value invalid`);
  }
  for (const id in W.people) { const q = W.people[id]; maxId = Math.max(maxId, q.id); if (q.id !== +id) e(`person ${id} id mismatch`); if (!PERSON_ROLES.includes(q.role)) e(`person ${id} role ${q.role}`); if (q.clubId != null && !W.clubs[q.clubId]) e(`person ${id} club missing`); }
  for (const id in W.comps) {
    const c = W.comps[id]; maxId = Math.max(maxId, c.id);
    for (const t of c.teams) if (!W.clubs[t]) e(`comp ${id} unknown team ${t}`);
    if (c.kind === 'league' && c.active) for (const t of c.teams) if (W.clubs[t].compId !== c.id) e(`comp ${id} team ${t} has compId ${W.clubs[t].compId}`);
  }
  for (const id in W.fixtures) {
    const f = W.fixtures[id]; maxId = Math.max(maxId, f.id);
    if (!W.comps[f.compId]) e(`fixture ${id} unknown comp`);
    if (!W.clubs[f.home] || !W.clubs[f.away]) e(`fixture ${id} unknown club`);
    if (f.home === f.away) e(`fixture ${id} plays itself`);
    if (!isDate(f.date)) e(`fixture ${id} date`);
  }
  if (W.seq <= maxId) e(`W.seq ${W.seq} not above max id ${maxId}`);
  if (W.me && W.me.clubId != null && !W.clubs[W.me.clubId]) e('me.clubId missing');
  return err;
}
