/**
 * Player appearance (skin tone and hair colour) from nationality and name, so a squad looks like the real
 * country it comes from. Deterministic per player id: world generation and old saves (migration) agree.
 *
 * Tones: 0 very fair · 1 fair · 2 light olive · 3 olive/medium brown · 4 brown · 5 dark brown.
 * Hair colours (face.hairColor): 0 black/dark brown · 1 brown · 2 blond · 3 red.
 * @module world/appearance
 */

/** Tone weights per country group. */
const G = {
  north: [0.44, 0.43, 0.12, 0.01, 0, 0],
  west: [0.3, 0.38, 0.17, 0.05, 0.05, 0.05],   // mixed big-city squads: diaspora share handled per country below
  med: [0.06, 0.3, 0.46, 0.15, 0.02, 0.01],
  balkan: [0.14, 0.44, 0.36, 0.06, 0, 0],
  east: [0.38, 0.47, 0.13, 0.02, 0, 0],
  tr: [0.04, 0.28, 0.52, 0.15, 0.01, 0],
  cauc: [0.05, 0.3, 0.5, 0.15, 0, 0],
  maghreb: [0, 0.04, 0.34, 0.47, 0.13, 0.02],
  mideast: [0, 0.08, 0.42, 0.42, 0.07, 0.01],
  westafr: [0, 0, 0, 0.04, 0.38, 0.58],
  eastafr: [0, 0, 0.02, 0.12, 0.46, 0.4],
  southafr: [0.05, 0.05, 0.06, 0.12, 0.34, 0.38],
  carib: [0, 0.02, 0.04, 0.14, 0.4, 0.4],
  br: [0.14, 0.2, 0.2, 0.2, 0.15, 0.11],
  rioplat: [0.26, 0.42, 0.26, 0.05, 0.01, 0],
  andes: [0.04, 0.14, 0.42, 0.32, 0.06, 0.02],
  na: [0.3, 0.26, 0.14, 0.1, 0.11, 0.09],
  asia: [0.18, 0.52, 0.28, 0.02, 0, 0],
  seasia: [0.02, 0.18, 0.5, 0.28, 0.02, 0],
  oce: [0.4, 0.35, 0.12, 0.06, 0.04, 0.03],
};
const GROUP = {};
const put = (g, codes) => { for (const c of codes.split(' ')) GROUP[c] = g; };
put('north', 'SC WA ND IE DK SE NO FI IS FO AT LU EE LV LT');
put('west', 'EN FR NL BE DE CH PT');
put('med', 'ES IT MT AD CY IL');
put('balkan', 'GR RS HR BA SI ME MK AL XK BG RO HU');
put('east', 'PL CZ SK RU UA BY MD KZ');
put('tr', 'TR AZ');
put('cauc', 'GE AM');
put('maghreb', 'MA DZ TN LY EG MR');
put('mideast', 'SA AE BH JO LB SY IQ PS YE IR UZ TJ KG TM PK BD');
put('westafr', 'NG GH SN CI CM ML GN BF CD CG GA TG BJ NE TD CF GQ GW CV AO MZ GM SL LR');
put('eastafr', 'SD SS ER SO KM MG KE UG TZ RW BI ZM ZW MW BW');
put('southafr', 'ZA');
put('carib', 'JM HT TT CW SR DO PR CU GP MQ GF GY GD AG MF VC LC');
put('br', 'BR');
put('rioplat', 'AR UY CL');
put('andes', 'CO PY EC VE PE BO MX CR PA HN GT SV');
put('na', 'US CA');
put('asia', 'JP KR');
put('seasia', 'ID MY PH TH VN MM');
put('oce', 'AU NZ NC VU');
/** Share of players with African or Caribbean family roots in the national pool (big western football countries). */
const DIASPORA = { FR: 0.38, BE: 0.3, EN: 0.26, NL: 0.24, PT: 0.18, CH: 0.16, SE: 0.12, DE: 0.12, NO: 0.08, DK: 0.06, IE: 0.05, ES: 0.06, IT: 0.06, AT: 0.06, FI: 0.04 };

/** Name parts common among West/Central African and Afro-Caribbean footballers (a cue, not a rule). */
const AFR = new Set(('kanté kante diallo traoré traore koné kone camara sissoko mendy diaby diakité diakite coulibaly touré toure keita keïta cissé cisse ndiaye diop sarr sow fofana doucouré doucoure konaté konate dembélé dembele kamara bakayoko gueye mbappé mbappe tchouaméni tchouameni camavinga zaha saka okafor adeyemi nwaneri osimhen ndidi iheanacho lookman eze mensah boateng asamoah kudus partey ayew diomande kouassi yao aké ake zouma sangaré sangare bamba sylla soumaré soumare badiashile upamecano lukeba mukiele nkunku mbemba lokonga onana aboubakar mbeumo anguissa kunde wan-bissaka diaby diatta sané sane gana kouyaté kouyate niang sakho mangala kondogbia guendouzi fofana diaw dieng seck faye ba niasse wagué wague cheikh mamadou moussa ousmane oumar abdoulaye boubacar ibrahima amadou adama youssouf souleymane bakary seydou lamine idrissa kalidou sadio pape babacar aliou modibo cheick kwame kwadwo kofi kojo yaw kwabena kwasi chukwueze chukwu ejike emeka obinna chidi chinedu oghenekaro onyeka iwobi ajayi adebayo ademola babatunde olusegun oluwaseun ayodele akinfenwa ogbonna uche ugo nnamdi okonkwo awoniyi aribo simon dennis ekong troost-ekong tella moses mikel ighalo iheanacho aina balogun akpom rashford konsa gakpo frimpong dumfries gravenberch wijnaldum depay kluivert bergwijn lukaku doku lukebakio openda kompany sterling welbeck sancho mainoo guehi colwill wharton chalobah ampadu sessegnon kamara'
).split(' '));
/** Name parts of Maghreb / Arab origin (olive to brown tones in any nationality). */
const ARAB = new Set(('ben bel bou ait el al abdel abdul mohamed mohammed mohamed muhammad ahmed ahmad youssef yousef youcef karim rachid rayan riyad yacine yassine nabil hakim hakimi ziyech mahrez bennacer aouar guendouzi benzema fekir ounas attal feghouli slimani brahimi belaili atal amrabat boufal saiss mazraoui en-nesyri ounahi aguerd adli bentaleb ghezzal benrahma zerrouki chaibi'
).split(' '));

/** Deterministic 0..1 stream for a player id. */
function stream(id, salt) {
  let h = (Math.imul((id | 0) + 1, 2654435761) ^ Math.imul(salt, 40503)) >>> 0;
  return () => { h ^= h << 13; h >>>= 0; h ^= h >>> 17; h ^= h << 5; h >>>= 0; return h / 4294967296; };
}
function pickW(w, u) { const s = w.reduce((a, b) => a + b, 0); let x = u * s; for (let i = 0; i < w.length; i++) { x -= w[i]; if (x < 0) return i; } return w.length - 1; }
const tokens = (name) => String(name || '').toLowerCase().normalize('NFC').split(/[\s.'’-]+/).filter(Boolean);

/**
 * Skin tone and hair colour for a player.
 * @param {{id:number, nat:string, nat2?:string|null, name?:string, first?:string, last?:string, srcId?:any}} p
 * @param {string} [conf] confederation fallback (EU/SA/NA/AF/AS/OC)
 * @returns {{skin:number, hairColor:number}}
 */
export function appearanceOf(p, conf = 'EU') {
  const r = stream(p.id, 77);
  const tk = tokens(`${p.first || ''} ${p.last || ''} ${p.name || ''}`);
  const afr = tk.some((t) => AFR.has(t)) || tk.some((t) => /^(mb|nd|nk|nw|ng|nj)[aeiouy]/.test(t) && t.length > 3);
  const arab = !afr && tk.some((t) => ARAB.has(t));
  const nat = p.nat; const g = GROUP[nat] || GROUP[p.nat2] || ({ EU: 'west', SA: 'andes', NA: 'na', AF: 'westafr', AS: 'asia', OC: 'oce' })[conf] || 'west';
  let skin;
  if (afr) skin = pickW([0, 0, 0, 0.12, 0.42, 0.46], r());
  else if (arab) skin = pickW([0, 0.08, 0.4, 0.42, 0.1, 0], r());
  else {
    let w = G[g];
    // in diaspora countries a name of local origin still often belongs to a player with African/Caribbean family
    // real players (srcId): a known name with no cue is far more often a local-family player, so the random share is small
    const d = (DIASPORA[nat] || 0) * (p.srcId != null ? 0.12 : 0.45); const u = r();
    if ((g === 'west' || g === 'north') && u < d) w = G.carib;
    else if (g === 'west') w = G.north;
    skin = pickW(w, r());
  }
  // hair: darker tones have black hair; fair northern players are often blond, a few red-haired in the British Isles
  let hairColor;
  if (skin >= 3) hairColor = 0;
  else if (g === 'asia' || g === 'seasia' || g === 'mideast' || g === 'maghreb') hairColor = 0;
  else if (skin === 0) hairColor = pickW(g === 'north' || g === 'east' ? [0.3, 0.35, 0.3, 0.05] : [0.4, 0.4, 0.17, 0.03], r());
  else if (skin === 1) hairColor = pickW([0.45, 0.42, 0.11, 0.02], r());
  else hairColor = pickW([0.72, 0.26, 0.02, 0], r());
  if (hairColor === 3 && !['SC', 'IE', 'EN', 'WA', 'ND'].includes(nat) && r() < 0.7) hairColor = 1;
  return { skin, hairColor };
}

/** Face version: bump when appearanceOf changes, saves are refreshed on load. */
export const FACE_V = 2;

/** Re-derive every player's skin and hair colour (saves from before FACE_V). Mutates W. */
export function refreshAppearance(W) {
  if ((W.ext ||= {}).faceV === FACE_V) return 0;
  let n = 0;
  for (const id in W.players) {
    const p = W.players[id]; if (!p.face) continue;
    const a = appearanceOf(p, W.countries[p.nat]?.conf);
    p.face.skin = a.skin; p.face.hairColor = a.hairColor; n++;
  }
  W.ext.faceV = FACE_V;
  return n;
}
