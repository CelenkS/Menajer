// Menajer 26 match engine: headless, deterministic 2D simulation (10 Hz).
// createMatch({home, away, tactics, seed, neutral, attendance, comp}) → match API.
// Coordinates: absolute X 0..105 (length), Y 0..68 (width). Home attacks +X in periods 1 and 3.
// Team logic works in a "team frame" (ax, ay) where the team always attacks toward ax = 105.
import { L, W, CY, DT, GOAL_HW, BAR, BOX_D, BOX_HW, clamp, hyp, segDist, makeRng, sig } from './geom.js';
import { STAFF_FX, staffDev, prepOf } from './staff-fx.js';
import { xgBase, xT, goalDist, PEN_BASE } from './model.js';
import { FORMATIONS, IP_FORMATIONS, IP_ROLES, OOP_ROLES, DEFAULT_IP, DEFAULT_OOP, ipParams, oopParams, laneStatic, posFit, slotSide } from './roles.js';
import { normTactics, teamParams, SHOUTS } from './tactics.js';
import { teamDebt, DEBT0 } from './shape.js';
import { adaptTeam, ATTR_KEYS } from './adapt.js';
import { offBallTargets, decide, teamContext, PASS_SD, K_SHOT } from './brain.js';
import { ATTR } from './attr-model.js';
import { tunePB } from './player-brain.js';
import { planRestart, pickTaker, cornerRoutine, applyRestartTargets, deliveryAim, setPieceDead, setPieceFlight } from './setpieces.js';
import { vehicleOf, steer, tuneLoco, LOCO } from './locomotor.js';
import { aiManage } from './manager.js';
import { computeRatings } from './ratings.js';
import { buildReport } from './report.js';

const LATE_KEYS = ['mar', 'pos', 'ant', 'tck', 'con', 'dec'];
const PHYS = new Set(['pac', 'acc', 'sta', 'str', 'agi', 'bal', 'jum']);
const EFF_KEYS = ATTR_KEYS.slice();
const EFF_PHYS = EFF_KEYS.map((k) => PHYS.has(k));
const PERIOD_START = [0, 0, 2700, 5400, 6300];
const PERIOD_LEN = [0, 2700, 2700, 900, 900];
/** Home advantage on non-physical attributes (scaled by crowd). 0.05 ≈ 45% home wins (0.045 → 42–46%, 0.055 → 48%; was 0.015 → 38–39%). */
const TAU = Math.PI * 2;
const HOME_ADV = 0.065;

/** Condition points lost per unit of drain per second (≈25–40 over 90 min for an outfield player). */
const FATIGUE_K = 2.1;

/**
 * Calibration knobs. TCMP/ACMP: team-gap compression and individual spread (see compressAttrs).
 * DENS: chance-quality base for bodies in front of the shooter (×0.92 each). XGS: open-play xG scale inside 16 m.
 * CLR: xG scale of a clean chance (empty cone, no defender within ~3.5 m, close and central) instead of XGS·DENS.
 * PB: shot-block base probability. KSHOT: shot propensity in decisions. LOSE: weight of a misplaced pass in pass choice
 * (dribble/hold get 60% of the extra). CLB: forced-shot bonus in front of goal (0 = shot taken on its value only). PSD/PBAD: pass error scale. PEX: execution-only pass error scale (the passer's own estimate does not see it). LSB: long-shot desire. MATK: mentality's attacking output (bodies in the box, runs, rest defence).
 * MSET: mentality in a settled attack (box-edge bodies, final-ball risk, quicker circulation in the final third).
 * Decision currency (brain.decide): VU legacy-bonus unit → possession value; LOSE risk aversion (a lost ball × the opponent's
 * value there); TRN counter bonus on a ball lost high; APP softening of shot appetite; REB rebound/corner kept after a miss;
 * RCV first-touch finish of a receiver; LOSEC lost-carry share; BOXT value lost per touch in the box; HOLDS shot kept by
 * holding; TAUV temperature growth with the stakes; CRV value of a won cross at the landing spot.
 * SUPN/SUPNF supporters of the carrier in midfield / final third, SUPU top urgency of a far supporter, SUPR cost per metre of a
 * far support spot, SUPL weight of a clean lane, SUPT weight of threat gained; SEP minimum distance between settled team-mates'
 * targets; HYST metres a jog-pace target must move before it is re-issued, TGV top travel speed (m/s) of a jog-pace target. LCS / LCA share of mentality's loss tolerance in a shot / in every other choice. TKL share of the loss price a take-on pays.
 * XGS: open-play xG scale inside 16 m, LONG: the scale from 24 m out (continuous in between).
 * LSW: extra appetite for a shot from outside the box when the box is packed (full at 4 + LSG defenders in it, from five on); LSP: share of the
 * wall-of-bodies penalty on such a shot that a packed box lifts.
 * FLK: seconds the man who flicks a cross on cannot touch it again (the flick is for someone else). BOXF: foul share of a challenge in
 * the defender's own box (he stays on his feet: penalties). DMS: how much tighter a very defensive block marks in its box,
 * DMZ: metres beyond the box (22 m) out to which it marks the men arriving (both × the defensive mentality share). SPDEF: the defenders' edge in the first contest of an engine-v2 set-piece delivery (they face the ball, set); SPANT: how far a set-piece marker reads his man's run (0 trails him, 1 goes where he goes); SPSL: share of the usual sliced-behind clearances when a set defence clears a v2 set piece. TKB: dribbling multiplier at which a take-on is neutral (above: fewer).
 * FIT: attribute loss of a player out of position (decisions, positioning, first touch; × misfit 0..1). FITD: misfit added to his shape deficits (positional error, run timing, press reaction). FITN: posFit gap that counts as a full misfit, FITS: wrong-flank misfit.
 */
export const TUNE = { TCMP: 0.45, ACMP: 0.85, DENS: 0.5, XGS: 0.98, PB: 1.2, LONG: 0.7, KSHOT: 0.09, FAT: FATIGUE_K, LATE: 0.1, LREC: 0.2, SPEN: 0.09, COLL: 48, LINE: -3, DEPTH: 0.85, SLACK: 0.7, BOXI: 0.8, PSIDE: 0.08, BOXR: 1.2, BOXC: 1, TKB: 2.4, FBL: 15, CBS: 1, LDROP: 5, MLAG: 0.7, LSLK: 0.3, SKC: -0.06, URG: 0.5, CLR0: 0.8, CLRW: 1.8, PRB: 0.5, PRP: 0.5, ZPEN: 1, RUN: 1, OFFX: 1, LPEN: 0.02, CRS: 0.3, CDEF: 0.3, OFFS: 0.06, BIGB: 0.35, CLR: 0.86, HDX: 1.25, FOUL: 0.12, TKR: 0.45, TKW: 0.45, DECT: 1.7, BOXF: 0.11, FKX: 0.7, DEFL: 0, DMC: 1, LOSE: 4, CLB: 0, LSB: 1.7, MATK: 1, PEX: 1.8, MSET: 2, FIT: 0.4, FITD: 1, FITS: 0.3, FITN: 0.6, VU: 0.35, TRN: 0.5, APP: 0.7, REB: 0.06, RCV: 0.8, LOSEC: 0.75, BOXT: 0.6, HOLDS: 0.85, TAUV: 0.03, CRV: 0.065, CAR: 0.7, SUPN: 5, SUPNF: 3, SUPU: 0.95, SUPR: 0.15, SUPL: 1.3, SUPT: 120, SEP: 5, HYST: 1.5, COVER: 4.5, LCS: 0.35, LCA: 1, TKL: 0.8, TGV: 5, PADV: 0.6, SWI: 0.006, EDGE: 0.016, SMO: 0.8, SUST: 1, TGU: 0.25, TKN: 0.4, TKH: 0.4, MS: 0.5, PBK: 0.75, SHF: 0.6, SHC: 16, CBW: 0.72, TUCK: 0.3, DIR: 3, HLD: 0.5, PIN0: 1.5, PINT: 2.5, PINR: 0.4, MKH: 0.6, MKC: 0.3, CST: 0.25, PINC: 0, TOC: 0.06, TOH: 0, TOF: 0, TKO: -0.75, PIND: 4, SEPO: 4, CSTL: 1, HBL: 0.5, HSH: 0.35, LSW: 0.072, LSG: 2.75, LSP: 1, FLK: 0.7, DMS: 1, DMZ: 10, SPDEF: 0, SPANT: 0.3, SPSL: 0.55, HOME: HOME_ADV };
/**
 * Engine v5 (player brain) recalibration on top of TUNE: the brain finds better chances than the old estimate did, so the
 * open-play finish scale comes down; it also commits to fewer reckless challenges, so the foul share goes up a little.
 * Older engine versions never see these values (a saved v4 match replays with TUNE alone).
 */
export const TUNE_V5 = { XGS: 0.74, FOUL: 0.135, BOXF: 0.17, TKB: 3.0, PEX: 1.65, FAMP: 0.7, MATK: 1.3, COMF: 1, COMFT: 1, CMPL: 0.12 }; // TUNE has XGS 0.98, FOUL 0.12, BOXF 0.11, TKB 2.4 (take-on price), PEX 1.8 (pass execution scatter), MATK 1 (mentality output), no FAMP (×1): goals, take-ons, fouls and penalties back to main's band
// (v5, session 8) COMF: a side 3+ goals up eases off (urgency, runs, pressing; T.comfort 0.5 at +3, 1 from +4), COMFT: 3+ down the AI stops chasing,
// CMPL: complacency, the leader's mental/technical attributes ×(1 − CMPL·comfort). Together they bring 18-vs-8 strength back from ~7.9 to ~6.4 goals
// for the favourite (v4 6.3) and 10+ goals from 28 % to ~12 % of matches; XGS .72→.74 puts the goals lost in decided matches back (2.58→2.73).
/** Per-match calibration knobs (o.tune overrides TUNE; calibration scripts only). */
let K = { ...TUNE };
let TCMP = TUNE.TCMP, ACMP = TUNE.ACMP;
const GK_KEYS = new Set(['ref', 'han', 'one', 'aer', 'kic', 'thr', 'cmd', 'ecc']);

const INJ_TYPES = [['Darbe', 1, 5, 30], ['Kas yorgunluğu', 3, 8, 16], ['Baldır zorlanması', 7, 16, 12], ['Hamstring zorlanması', 14, 30, 12], ['Ayak bileği burkulması', 7, 24, 12],
  ['Kasık gerilmesi', 10, 22, 7], ['Diz bağı zedelenmesi', 28, 90, 5], ['Omuz çıkığı', 21, 45, 2], ['Burun kırığı', 14, 24, 2], ['Ön çapraz bağ kopması', 180, 270, 1]];

let EV_ID = 0;


/**
 * @typedef {Object} MatchOptions
 * @property {any} home team input (see adapt.js)
 * @property {any} away
 * @property {{home?:any, away?:any}} [tactics]
 * @property {number|string} [seed]
 * @property {boolean} [neutral]
 * @property {number} [attendance]
 * @property {{ko?:boolean, et?:boolean, pens?:boolean, agg?:[number,number], name?:string, derby?:boolean}} [comp]
 * @property {boolean} [pauseAtBreaks] UI: stop at HT/FT-of-normal-time until resume()
 * @property {boolean} [lite] skip pass events storage (fast calibration); stats still counted
 */

/**
 * Engine version. Saved live matches replay "seed + commands", so they must finish on the engine version they started on:
 * `engineV: 1` keeps the old restart behaviour (ball and taker snapped to the spot, v1 set-piece routines) bit for bit.
 * 2: restart state machine (the ball rolls out and is fetched, tossed or carried to the spot; no taker teleport) and
 * set-piece routines (delivery zones, trajectories, timed runs, marking schemes).
 * 3: locomotion on Yuka vehicles (match/locomotor.js: turn and braking limits, arrive, pursuit, separation, target
 * hysteresis); below 3 the v1 movement step is kept bit for bit.
 * 4: team brain (formation map, team state, target commitment; teambrain.js); below 4 the off-ball shape runs offball-v2.js.
 * 5: player brain (pass safety, one-step look-ahead, Yuka Think arbitration, attribute model; player-brain.js).
 */
export const ENGINE_V = 5; // 5: player brain (pass safety, look-ahead, Yuka Think, attribute model; player-brain.js); below 5 the on-ball choice runs the old estimate bit for bit

export class Match {
  /** @param {MatchOptions} o */
  constructor(o) {
    this.o = o; K = { ...TUNE, ...((o.engineV ?? ENGINE_V) >= 5 ? TUNE_V5 : null), ...(o.tune || {}) }; TCMP = K.TCMP; ACMP = K.ACMP; this.kShot = K.KSHOT; this.kLateRec = K.LREC; this.kShotPen = K.SPEN; this.kCollapse = K.COLL; this.kLine = K.LINE; this.kDepth = K.DEPTH; this.kSlack = K.SLACK; this.kPside = K.PSIDE; this.kBoxRecv = K.BOXR; this.kTkb = K.TKB; this.kFbLeash = K.FBL; this.kCbStep = K.CBS; this.kLDrop = K.LDROP; this.kMLag = K.MLAG; this.kLateSlack = K.LSLK; this.kBoxCrowd = K.BOXC; this.kPrimeB = K.PRB; this.kPrimeP = K.PRP; this.kZonePen = K.ZPEN; this.kRun = K.RUN; this.kOffX = K.OFFX; this.kLongPen = K.LPEN; this.kCross = K.CRS; this.kOffSee = K.OFFS; this.kDefMent = K.DMC; this.kLose = K.LOSE ?? 1; this.kPsd = K.PSD ?? 1; this.kClb = K.CLB ?? 1; this.kLsb = K.LSB ?? 1; this.kMentAtk = K.MATK ?? 0; this.kMentSet = K.MSET ?? 0; this.kVU = K.VU; this.kTrn = K.TRN; this.kApp = K.APP; this.kReb = K.REB; this.kRcv = K.RCV; this.kLoseC = K.LOSEC; this.kBoxTime = K.BOXT; this.kHoldS = K.HOLDS; this.kTauV = K.TAUV; this.kCrossV = K.CRV; this.kCar = K.CAR; this.kSupN = K.SUPN; this.kSupNF = K.SUPNF; this.kSupU = K.SUPU; this.kSupR = K.SUPR; this.kSupL = K.SUPL; this.kSupT = K.SUPT; this.kSep = K.SEP; this.kHyst = K.HYST; this.kCover = K.COVER; this.kSwarm = K.SWARM; this.kLcs = K.LCS; this.kLca = K.LCA; this.kTkl = K.TKL; this.kTgv = K.TGV; this.kMs = K.MS; this.kPback = K.PBK; this.kShf = K.SHF; this.kShc = K.SHC; this.kCbW = K.CBW; this.kTuck = K.TUCK; this.kPadv = K.PADV; this.kSwitch = K.SWI; this.kEdge = K.EDGE; this.kSmo = K.SMO; this.kSust = K.SUST; this.kTgu = K.TGU; this.kDir = K.DIR; this.kHld = K.HLD; this.kPinR = K.PINR; this.kMkh = K.MKH; this.kMkc = K.MKC; this.kCst = K.CST; this.kPinC = K.PINC; this.kPin0 = K.PIN0; this.kPinT = K.PINT; this.kToc = K.TOC; this.kToh = K.TOH; this.kTof = K.TOF; this.kPinD = K.PIND; this.kSepO = K.SEPO; this.kCstL = K.CSTL; this.kLsw = K.LSW; this.kLsg = K.LSG; this.kLsp = K.LSP; this.kDms = K.DMS; this.kDmz = K.DMZ; this.kSpAnt = K.SPANT;
    this.kPex = K.PEX ?? 1; this.kPbad = K.PBAD ?? 1; this.kFamp = K.FAMP ?? 1; this.kPpr = K.PPR ?? 1; this.kFoul = K.FOUL; this.kBoxF = K.BOXF ?? 0.11; this.kXgs = K.XGS; this.kComf = K.COMF ?? 0; this.kComfT = K.COMFT ?? 0; this.kCmpl = K.CMPL ?? 0; // kPex/kPbad: read by pass-safety.js (the passer's estimate of his own scatter). Stored per match: K is module state and a v5 match (TUNE_V5) must not leak into a v2–v4 match running in the same process. FAMP: familiarity pass-error scale, PPR: pressure pass-error scale (v5 only)
    this.seed = o.seed ?? 1;
    // engine version (see ENGINE_V): v1 restarts below 2, v1 locomotion below 3
    this.engineV = o.engineV ?? ENGINE_V; this.v1 = this.engineV < 2; this.loco = tuneLoco(o.tune && o.tune.LOCO);
    this.brainV = this.engineV >= 5; // below 5: the old on-ball brain, bit for bit
    tunePB(o.tune && o.tune.BRAIN); // calibration only (tune.BRAIN: PB keys of player-brain.js)
    this.rng = makeRng(this.seed);
    this.neutral = !!o.neutral;
    this.attendance = o.attendance ?? 20000;
    this.comp = o.comp || {};
    this.crowd = this.neutral ? 0 : clamp(0.45 + 0.55 * Math.min(1, this.attendance / 30000), 0, 1) * (this.comp.derby ? 1.15 : 1);
    this.events = []; this.listeners = [];
    this.clock = 0; this.period = 1; this.phase = 'pre';
    this.added = [0, 0, 0, 0, 0]; this.addAcc = 0; this.addShown = false;
    this.score = [0, 0]; this.pens = null; this.etPlayed = false;
    this.refStrict = 0.85 + this.rng() * 0.3;
    this.teams = [this.mkTeam(o.home, o.tactics?.home, 0), this.mkTeam(o.away, o.tactics?.away, 1)];
    for (const T of this.teams) T.brainV = this.brainV; // (read where no match is at hand: presser choice)
    this.ps = [...this.teams[0].xi, ...this.teams[1].xi];
    this.compressAttrs();
    this.scoutOpponents();
    this.gkHands = false; this.restartDone = null;
    this.ball = { x: L / 2, y: CY, z: 0, vx: 0, vy: 0, vz: 0, owner: null, flight: null, held: false, loose: false, looseBy: null, looseT: 0, last: null, lastSide: 0, prev: null };
    this.poss = 0; this.possT = [0, 0]; this.lastPossChange = 0; this.chain = []; this.lastPass = null;
    this.restart = null; this.ctx = [null, null]; this.tickN = 0;
    this.timeline = [[], []]; this.minAcc = [0, 0];
    this.state = { t: 0, min: '0', period: 1, phase: 'pre', score: this.score, ball: this.ball, players: this.ps, poss: 0, restart: null, added: 0, possPct: [50, 50] };
    this.acc = 0;
    this.kickoff(0, true);
  }

  // ───────────── setup ─────────────
  mkTeam(input, tac, side) {
    const a = adaptTeam(input, tac);
    const T = { side, info: a, tac: a.tactics, P: teamParams(a.tactics), xi: [], bench: [], subsLeft: 5, windows: 3, inWindow: false, used: [],
      stats: newStats(), shout: null, shoutUntil: 0, cpressUntil: 0, counterUntil: 0, progT: 0, staff: a.staff, fam: a.familiarity, morale: a.morale, ai: a.ai };
    T.famN = normFam(a.familiarity); T.famD = famDeficits(T.famN);
    // mid-match tactic changes re-read familiarity: from the caller's provider (T4 engineFamiliarity for the new tactic) when given,
    // else from the kick-off values with every changed area cut (see refamiliarize)
    T.famFor = typeof input.familiarityFor === 'function' ? input.familiarityFor : null; T.famN0 = T.famN; T.sig0 = famSignatures(T.tac);
    this.setShapes(T);
    const slots = FORMATIONS[T.tac.formation];
    T.xi = a.xi.map((src, i) => this.mkPlayer(src, T, i, slots[i]));
    T.bench = a.bench.map((src) => this.mkPlayer(src, T, -1, null));
    T.gk = T.xi[0]; T.role0 = rolesNow(T);
    return T;
  }

  /** IP shape, OOP→IP slot indices and the static lane analysis of a team's current tactic. */
  setShapes(T) {
    const t = T.tac; const defs = IP_FORMATIONS[t.ipFormation || t.formation] || FORMATIONS[t.formation];
    T.ipDefs = defs; T.ipIdx = (t.slots || []).map((u, i) => { const j = defs.findIndex((d) => d.slot === u.ipSlot); return j >= 0 ? j : i; });
    // lane conflicts/synergies are part of the v2 role model: a fully migrated legacy tactic keeps the legacy behaviour (§1.5)
    T.legacyOnly = (t.slots || []).every((u) => u.adj);
    T.lanesStatic = T.legacyOnly ? null : laneStatic(t); T.lane = null; T.laneStats = T.laneStats || {};
    T.debt = T.legacyOnly ? 0 : teamDebt(t);
  }

  mkPlayer(src, T, si, sd) {
    const pl = { id: src.id, side: T.side, T, src, name: src.name, short: src.short, num: src.num, si, sd, role: '', duty: '', rp: null, pi: {},
      x: 0, y: 0, vx: 0, vy: 0, tx: 0, ty: 0, urg: 0.3, face: 0, cond: src.cond, yel: 0, red: false, off: si < 0, knock: 0, beaten: 0, act: '', actT: 0,
      run: null, mark: null, decT: 0, e: {}, st: newPStats(), minIn: si < 0 ? null : 0, minOut: null, isGK: false, carry: null, lockT: 0, injured: null,
      press: false, contain: false, ovl: 0, sweep: false, _bd: 0, fx: 0, fy: 0, mustGo: false, used: false, subbed: false, emergencyGK: false, vmax: 7, amax: 4 };
    if (sd) this.assignSlot(pl, si, sd);
    this.refreshEff(pl);
    return pl;
  }

  assignSlot(pl, si, sd) {
    const T = pl.T; const s = T.tac.slots[si] || {};
    pl.si = si; pl.sd = sd; pl.role = s.role; pl.duty = s.duty; pl.pi = s.pi || {};
    // in possession the player stands in his IP slot (p.sdI); out of possession in the OOP slot (p.sd, read by every old reader)
    pl.sdI = (T.ipDefs && T.ipDefs[T.ipIdx?.[si]]) || sd;
    const ipId = s.ip && IP_ROLES[s.ip] ? s.ip : DEFAULT_IP[pl.sdI.g], oopId = s.oop && OOP_ROLES[s.oop] ? s.oop : DEFAULT_OOP[sd.g];
    pl.ipRole = ipId; pl.oopRole = oopId;
    const pi = pl.pi; const tr = pl.src.traits;
    const rpI = ipParams(ipId, pi, tr, s.adj || null), rpO = oopParams(oopId, pi, tr, s.adj || null);
    rpO.tight = rpO.tight || !!T.P.tightMark;
    pl.rpI = rpI; pl.rpO = rpO;
    // merged view: every existing p.rp.* reader keeps working (decide, duels, aerials, gkCanCome)
    const rp = { ...rpI, press: rpO.press, track: rpO.track, tight: rpO.tight, tackle: rpO.tackle, keeper: rpO.keeper, markPos: rpO.markPos };
    rp.roam = clamp(rp.roam + (T.P.roamAdd || 0) * (rp.roam > 0 || ['AM', 'W', 'ST', 'CM'].includes(pl.sdI.g) ? 1 : 0), 0, 1.2);
    if (rp.markPos) T.hasMarkPos = true;
    // flank overlap / underlap (team instruction) for full-backs and wing-backs
    const fl = sd.l < -0.5 ? T.P.ovl?.[0] : sd.l > 0.5 ? T.P.ovl?.[1] : 0;
    if (fl && (sd.g === 'FB' || sd.g === 'WB')) { rp.overlap = Math.max(rp.overlap, 0.85); rp.under = fl < 0 ? 1 : 0; rp.rest = clamp(rp.rest - 0.2, 0, 1); }
    pl.rp = rp; pl.isGK = sd.g === 'GK';
    // out of position: misfit 0 (natural) .. 1 (stranger to the slot), separately for the IP and the OOP slot
    pl.misI = slotMisfit(pl.src.pos, pl.sdI); pl.misO = slotMisfit(pl.src.pos, sd);
    pl.famD = playerFamD(T, pl);
    if (pl.e && pl.e.dec != null) this.refreshEff(pl);
  }

  /**
   * Team-gap compression (lesson from the old engine: attribute gaps amplify convexly).
   * nb = matchMean + (teamMean - matchMean) * TCMP + (raw - teamMean) * ACMP.
   * Individual stars stay distinct (ACMP), whole-team gaps are damped (TCMP).
   */
  compressAttrs() {
    const keys = Object.keys(this.teams[0].xi[0].src.n);
    const tm = [{}, {}], mm = {};
    for (const k of keys) {
      const gkKey = GK_KEYS.has(k);
      for (const T of this.teams) { const xs = T.xi.filter((p) => gkKey ? p.isGK : !p.isGK).map((p) => p.src.n[k]); tm[T.side][k] = xs.reduce((a, b) => a + b, 0) / (xs.length || 1); }
      mm[k] = (tm[0][k] + tm[1][k]) / 2;
    }
    this.attrMeans = { tm, mm };
    for (const T of this.teams) for (const p of [...T.xi, ...T.bench]) this.compressPlayer(p);
  }
  compressPlayer(p) {
    const { tm, mm } = this.attrMeans; const t = tm[p.side]; p.nb = {};
    for (const k in p.src.n) p.nb[k] = clamp(mm[k] + (t[k] - mm[k]) * TCMP + (p.src.n[k] - t[k]) * ACMP, 0.03, 1.05);
    this.refreshEff(p);
  }

  /**
   * Analyst's pre-match report: the opponent's main goal threat and main playmaker (starting XI, by ability).
   * T.prep = {a: 0..1, threat, hub} is read by brain.js defendShape (marking weight, press triggers). Pure, no rng.
   */
  scoutOpponents() {
    for (const T of this.teams) {
      const a = prepOf(T.staff?.analyst); T.prep = null; if (!(a > 0)) continue;
      const O = this.teams[1 - T.side]; let threat = null, hub = null, tv = -1, hv = -1;
      for (const q of O.xi) {
        if (q.isGK) continue; const n = q.src.n;
        const t = 1.4 * n.fin + n.otb + 0.6 * n.dri + 0.5 * n.cmp + 0.4 * n.pac; if (t > tv) { tv = t; threat = q.id; }
        const hh = 1.2 * n.pas + n.vis + 0.6 * n.dec + 0.4 * n.fir; if (hh > hv) { hv = hh; hub = q.id; }
      }
      T.prep = { a, threat, hub };
    }
  }

  /** Effective normalized attributes with fatigue, home crowd, morale and knocks. */
  refreshEff(pl) {
    const n = pl.nb || pl.src.n, e = pl.e;
    const cf = clamp((pl.cond - 25) / 65, 0, 1);
    const phys = (0.66 + 0.34 * cf) * (pl.knock ? 0.86 : 1);
    const home = pl.side === 0 && !this.neutral ? 1 + K.HOME * this.crowd : 1;
    const morale = 0.97 + 0.06 * ((pl.src.morale ?? 60) / 100) * (pl.T.morale ?? 0.6) / 0.6;
    const sharp = 0.94 + 0.06 * (pl.src.sharp ?? 100) / 100;
    let ment = (0.9 + 0.1 * cf) * home * morale * sharp * (pl.T.shout && SHOUTS[pl.T.shout]?.morale ? 1 + SHOUTS[pl.T.shout].morale * 0.5 : 1);
    // (v5 CMPL) complacency: a side three or more goals up loses a little sharpness (T.comfort 0.5 at +3, 1 from +4)
    if (this.brainV && pl.T.comfort > 0) ment *= 1 - this.kCmpl * pl.T.comfort;
    for (let i = 0; i < EFF_KEYS.length; i++) { const k = EFF_KEYS[i]; e[k] = n[k] * (EFF_PHYS[i] ? phys : ment); }
    // late-game concentration lapses (both teams, tied to concentration & fitness): defenders drift after 60'
    const late = clamp((this.clock - 3300) / 2100, 0, 1) * (1.15 - n.con) * (1.3 - 0.6 * cf) * K.LATE;
    if (late > 0) for (const k of LATE_KEYS) e[k] *= 1 - late;
    // a player out of position reads the game worse: with the ball (runs, vision, first touch) by his IP slot, without it
    // (positioning, marking, anticipation) by his OOP slot. Physical attributes are untouched.
    if (!pl.emergencyGK && (pl.misI > 0 || pl.misO > 0)) for (const [k, wi, wo] of FIT_W) e[k] *= 1 - K.FIT * (wi * pl.misI + wo * pl.misO);
    if (pl.T.shout === 'focus') e.con *= 1.06; if (pl.T.shout === 'calm') e.cmp *= 1.05;
    // goalkeeping coach: a well-coached keeper handles, positions himself and commands his area a little more reliably
    if (pl.isGK && !pl.emergencyGK) { const g = STAFF_FX.GK * staffDev(pl.T.staff?.gk); if (g) { e.han *= 1 + g; e.pos *= 1 + g; e.cmd *= 1 + 0.6 * g; } }
    pl.vmax = 5.1 + 4.4 * e.pac; pl.amax = 2.2 + 5.0 * e.acc;   // pace/acceleration: a quick winger (18) reaches ~9 m/s, a slow centre-back (8) ~6.9
  }

  // ───────────── events ─────────────
  emit(ev) {
    ev.id = ++EV_ID; ev.t = Math.round(this.clock * 10) / 10; ev.p = this.period; ev.min = this.minute();
    this.events.push(ev);
    this.record(ev);
    for (const f of this.listeners) { try { f(ev, this); } catch (e) { /* listener errors never break the sim */ } }
    return ev;
  }

  minute() {
    const p = this.period > 4 ? 4 : this.period; const base = PERIOD_START[p], len = PERIOD_LEN[p];
    const el = this.clock - base;
    if (el > len) return (base + len) / 60 + '+' + Math.ceil((el - len) / 60);
    return String(Math.floor(this.clock / 60) + 1);
  }
  minNum() { return Math.min(Math.floor(this.clock / 60) + 1, [0, 45, 90, 105, 120][Math.min(4, this.period)]); }

  /** Stats bookkeeping from events. */
  record(ev) {
    const S = ev.side != null ? this.teams[ev.side].stats : null;
    switch (ev.type) {
      case 'pass': if (ev.kind === 'clear') break; S.passes++; if (ev.ok) S.passOk++; if (ev.key) S.keyPasses++; if (ev.kind === 'long' || ev.kind === 'switch') S.long++; if (ev.kind === 'through') S.through++; if (ev.prog) S.prog++; break;
      case 'shot': S.shots++; S.xg += ev.xg; if (ev.outcome === 'goal' || ev.outcome === 'saved') S.sot++; if (ev.outcome === 'blocked') S.blocked++; if (ev.outcome === 'off' || ev.outcome === 'post' || ev.outcome === 'bar') S.off++;
        if (ev.outcome === 'post' || ev.outcome === 'bar') S.wood++; if (ev.big) S.big++; if (ev.out) S.outBox++; if (ev.body === 'head') S.headers++; if (ev.kind === 'fk') S.fkShots++; if (ev.kind === 'pen') S.pens++; break;
      case 'goal': if (!ev.og) { if (ev.out) S.goalsOut++; if (ev.body === 'head') S.goalsHead++; if (ev.kind === 'fk') S.goalsFk++; if (ev.kind === 'pen') S.goalsPen++; if (ev.kind === 'corner' || ev.kind === 'setpiece') S.goalsSp++; if (ev.err) S.errGoals++; } break;
      case 'save': S.saves++; break;
      case 'cross': S.crosses++; if (ev.ok) S.crossOk++; break;
      case 'tackle': S.tackles++; if (ev.ok) S.tackleOk++; break;
      case 'interception': S.inter++; break;
      case 'clearance': S.clear++; break;
      case 'foul': S.fouls++; break;
      case 'card': if (ev.color === 'Y') S.yel++; else S.red++; break;
      case 'corner': S.corners++; break;
      case 'offside': S.offsides++; break;
      case 'freekick': S.fks++; break;
      case 'throwin': S.throws++; break;
      case 'aerial': S.aerials++; if (ev.won) S.aerialWon++; break;
      case 'dribble': S.dribbles++; if (ev.ok) S.dribOk++; break;
      case 'skill': S.skills++; break;
      case 'injury': S.injuries++; break;
      case 'sub': S.subs++; break;
      case 'penalty': S.pensWon++; break;
      case 'error': S.errors++; break;
      default: break;
    }
  }

  // ───────────── frames ─────────────
  dirOf(side) { return ((side === 0) === (this.period % 2 === 1)) ? 1 : -1; }
  /** Absolute → team frame (and back; the transform is its own inverse). */
  tf(side, x, y) { return this.dirOf(side) > 0 ? [x, y] : [L - x, W - y]; }
  ax(pl) { return this.dirOf(pl.side) > 0 ? pl.x : L - pl.x; }
  ay(pl) { return this.dirOf(pl.side) > 0 ? pl.y : W - pl.y; }
  active(side) { return this.teams[side].xi.filter((p) => !p.off); }
  gk(side) { const T = this.teams[side]; return T.xi.find((p) => p.isGK && !p.off) || null; }

  // ───────────── main loop ─────────────
  /** Advance the simulation by dt seconds of match time. Returns events emitted during the step. */
  step(dt = DT) {
    const n0 = this.events.length;
    this.acc += dt;
    while (this.acc >= DT - 1e-9) { this.acc -= DT; if (this.phase === 'end') break; if ((this.phase === 'ht' || this.phase === 'etb' || this.phase === 'ftb') && this.o.pauseAtBreaks) break; this.tick(); }
    return this.events.slice(n0);
  }

  runToEnd() { let g = 0; while (this.phase !== 'end' && g++ < 400000) { if (this.o.pauseAtBreaks && (this.phase === 'ht' || this.phase === 'etb' || this.phase === 'ftb')) this.resume(); this.tick(); } return this.result(); }

  tick() {
    this.tickN++;
    if (this.phase === 'ht' || this.phase === 'etb' || this.phase === 'ftb') { this.resume(); return; }
    if (this.phase === 'pens') { this.shootoutStep(); return; }
    if (this.phase === 'end') return;
    this.clock += DT;
    const b0 = this.ball; this.pbx = b0.x; this.pby = b0.y; this.pbz = b0.z;   // the ball a tick ago (its speed when it goes dead)
    if (this.phase === 'dead') this.deadTick(); else this.playTick();
    if (this.tickN % 10 === 0) this.secondTick();
    this.checkPeriodEnd();
    const st = this.state; st.t = this.clock; st.min = this.minute(); st.period = this.period; st.phase = this.phase; st.poss = this.poss; st.restart = this.restart;
  }

  secondTick() {
    // fatigue, efficiency refresh, injuries, AI management, timeline
    for (const T of this.teams) {
      for (const pl of T.xi) {
        if (pl.off) continue;
        const sp = hyp(pl.vx, pl.vy) / pl.vmax;
        const inten = sp > 0.75 ? 2.6 : sp > 0.45 ? 1.25 : sp > 0.15 ? 0.7 : 0.35;
        const P = T.P;
        let drain = 0.0058 * inten * (1.5 - 0.95 * pl.src.n.sta) * (1.12 - 0.25 * pl.src.n.nat) * P.staminaT * (pl.press ? P.staminaP : 1);
        // pressing roles (o_stp, o_wpr, o_amh, o_bwm, …) run more: ×1.08 always, and harder while actually pressing
        const prR = pl.rpO && !pl.rpO.legacy ? pl.rpO.press : 1; if (prR >= 1.3) drain *= 1.08 * (pl.press ? 1 + 0.3 * (prR - 1) : 1);
        if (T.shout === 'press') drain *= 1.12;
        drain *= 1.25 - 0.05 * (T.staff.fitness ?? 10) / 10 - 0.1;
        pl.cond = clamp(pl.cond - drain * K.FAT + (inten < 0.5 ? 0.0009 : 0), 5, 100);
        if (this.tickN % 50 === 0) this.refreshEff(pl);
        // non-contact injury hazard (per second); fatigue and proneness raise it
        const hz = 2.4e-6 * (0.4 + 1.6 * pl.src.injProne) * (1 + 2.2 * Math.max(0, (70 - pl.cond) / 70)) * inten;
        if (this.phase === 'play' && this.rng() < hz) this.injure(pl, false);
      }
      if (T.shout && this.clock > T.shoutUntil) { T.shout = null; T.xi.forEach((p) => this.refreshEff(p)); }
    }
    // score-state urgency (behaviour only, no ability change): from 70' the trailing side pushes up (+1 at 85'), the leader drops off
    for (const T of this.teams) {
      const diff = this.score[T.side] - this.score[1 - T.side] + (this.comp.agg ? this.comp.agg[T.side] - this.comp.agg[1 - T.side] : 0);
      const ramp = this.period === 2 || this.period === 4 ? clamp((this.clock - (this.period === 2 ? 4200 : 6600)) / 900, 0, 1) : 0;
      T.urgency = (diff < 0 ? ramp : diff > 0 ? -0.6 * ramp : 0) * (K.URG ?? 1);
      // v5 (COMF): a side three or more goals up eases off from any minute (fewer bodies forward, fewer runs in behind, less
      // pressing: read by runFactor / pressWill); a side three or more down stops chasing (damage limitation, COMFT).
      // T.comfort also drives complacency (CMPL, refreshEff), the part that measurably lowers blowouts: the easing alone left 18-vs-8 at ~8 goals
      // (the player brain stays patient and still finds a chance), CMPL took it to ~6.4 (v4 6.3).
      if (this.brainV) {
        T.comfort = diff >= 3 ? clamp((diff - 2) / 2, 0, 1) * this.kComf : 0;
        if (T.comfort > 0) T.urgency = Math.min(T.urgency, -0.6 * T.comfort);
        if (diff <= -3 && this.kComfT > 0) T.urgency = Math.min(T.urgency, (1 - this.kComfT) * T.urgency);
      }
    }
    // before anyone has had the ball (kick-off), possession is an even 50/50, not 0/100; possN = seconds sampled
    const tot = this.possT[0] + this.possT[1]; this.state.possN = tot; this.state.possPct[0] = tot > 0 ? Math.round(100 * this.possT[0] / tot) : 50; this.state.possPct[1] = 100 - this.state.possPct[0];
    const m = Math.floor(this.clock / 60);
    // momentum timeline: territorial value accumulated per minute
    if (this.ball.owner && this.phase === 'play') { const o = this.ball.owner; this.minAcc[o.side] += xT(this.ax(o), this.ay(o)); }
    if (this.tickN % 600 === 0) { for (const s of [0, 1]) { this.timeline[s].push(+this.minAcc[s].toFixed(3)); this.minAcc[s] = 0; } }
    if (this.tickN % 50 === 0) aiManage(this);
    void m;
  }

  checkPeriodEnd() {
    const p = this.period; const end = PERIOD_START[p] + PERIOD_LEN[p];
    if (!this.addShown && this.clock >= end - 30) {
      const extra = p === 1 || p === 3 ? 0.5 : 2;
      const add = clamp(Math.round(this.addAcc / 60 * 0.3 + extra + this.rng() * 1.2), p >= 3 ? 0 : 1, p === 2 ? 10 : 5);
      this.added[p] = add; this.addShown = true; this.state.added = add;
      this.emit({ type: 'added', add });
    }
    if (this.addShown && this.clock >= end + this.added[p] * 60) {
      // don't blow mid-attack: allow up to 25 s overrun if ball is in final third or in flight toward goal
      const over = this.clock - (end + this.added[p] * 60);
      const b = this.ball;
      const danger = b.flight && b.flight.kind === 'shot' || (this.phase === 'play' && b.owner && this.ax(b.owner) > 75) || (this.restart && (this.restart.type === 'pen'));
      if (!danger || over > 25) this.endPeriod();
    }
  }

  endPeriod() {
    const p = this.period;
    this.emit({ type: 'whistle', k: p === 1 ? 'ht' : p === 2 ? 'ft' : p === 3 ? 'et1' : 'et2', score: [...this.score] });
    this.ball.owner = null; this.ball.flight = null; this.restart = null;
    if (p === 1) { this.phase = 'ht'; return; }
    if (p === 3) { this.phase = 'etb'; return; }
    if (p === 2 || p === 4) {
      const c = this.comp; const agg = c.agg || [0, 0];
      const tied = this.score[0] + agg[0] === this.score[1] + agg[1] && (!c.agg || (c.awayGoals === false || this.score[1] === agg[0] - 0 || true));
      const needDecider = c.ko && this.score[0] + agg[0] === this.score[1] + agg[1];
      if (p === 2 && needDecider && c.et !== false) { this.phase = 'ftb'; return; }
      if (needDecider && (p === 4 || c.et === false)) { this.startShootout(); return; }
      void tied;
      this.finish(); return;
    }
  }

  /** Resume after a break (HT, before ET, ET HT). */
  resume() {
    if (this.phase === 'ht') { this.period = 2; this.clock = PERIOD_START[2]; this.breakRecover(6); this.halfTimeTalk(); aiManage(this, true); this.kickoff(1, true); this.emit({ type: 'whistle', k: 'start2' }); }
    else if (this.phase === 'ftb') { this.period = 3; this.clock = PERIOD_START[3]; this.etPlayed = true; this.breakRecover(3); for (const T of this.teams) T.subsLeft += 1; aiManage(this, true); this.kickoff(1, true); this.emit({ type: 'whistle', k: 'et' }); }
    else if (this.phase === 'etb') { this.period = 4; this.clock = PERIOD_START[4]; this.breakRecover(1); this.kickoff(0, true); this.emit({ type: 'whistle', k: 'start4' }); }
    this.addShown = false; this.addAcc = 0; this.state.added = 0;
  }
  /** Assistant manager's half-time input: team morale ×(1 ± STAFF_FX.HT); a little more when chasing the game. */
  halfTimeTalk() {
    for (const T of this.teams) {
      const d = staffDev(T.staff?.assistant); if (!d) continue;
      const behind = this.score[T.side] < this.score[1 - T.side];
      T.morale = clamp((T.morale ?? 0.6) * (1 + STAFF_FX.HT * d * (behind ? 1.25 : 1)), 0.05, 1.2);
      for (const p of [...T.xi, ...T.bench]) this.refreshEff(p);
    }
  }
  /** The clock restarts at each period (45:00, 90:00…), so timers set in the previous period's added time would freeze
   *  players into the next one (a back four stood still for ~25 s after the second-half kick-off). Clear them. */
  resetTimers() {
    const now = this.clock;
    const clear = (o) => { if (!o) return; for (const k in o) { const v = o[k];
      if (typeof v === 'number') { if (k.endsWith('Until') || ((k.endsWith('T') || k === 'ovl') && v > now)) o[k] = 0; }
      else if (v && typeof v === 'object' && !Array.isArray(v) && typeof v.until === 'number') o[k] = null; } };
    for (const T of this.teams) { clear(T); if (T.lane) { T.lane.behindT = now; T.lane.emptyT = [0, 0]; } for (const p of [...T.xi, ...T.bench]) { clear(p); p.run = null; } }
    for (const k of ['lastPossChange']) if (this[k] > now) this[k] = now;
  }
  breakRecover(n) { this.resetTimers(); for (const T of this.teams) for (const p of T.xi) if (!p.off) { p.cond = Math.min(100, p.cond + n); this.refreshEff(p); } }

  finish() {
    this.phase = 'end'; this.state.phase = 'end';
    // last partial minute in timeline
    for (const s of [0, 1]) if (this.minAcc[s]) this.timeline[s].push(+this.minAcc[s].toFixed(3));
    this.emit({ type: 'end', score: [...this.score], pens: this.pens ? [...this.pens.score] : null });
  }

  // ───────────── play tick ─────────────
  playTick() {
    const b = this.ball;
    if (!this.ctx[0]) { this.ctx[0] = teamContext(this, 0); this.ctx[1] = teamContext(this, 1); offBallTargets(this); }
    else if (this.tickN % 2 === 0) { const sd = (this.tickN >> 1) & 1; this.ctx[0] = teamContext(this, 0); this.ctx[1] = teamContext(this, 1); offBallTargets(this, sd); if (sd) this.transTick(); }
    // owner logic
    if (b.owner) this.ownerTick(b.owner);
    this.movePlayers();
    if (b.owner) this.stickBall(b.owner);
    else if (b.flight) this.flightTick();
    else this.looseTick();
    // possession time
    if (b.owner) this.possT[b.owner.side] += DT; else if (b.flight && b.flight.by && b.flight.kind !== 'shot') this.possT[b.flight.by.side] += DT;
    for (const pl of this.ps) { if (pl.beaten > 0) pl.beaten -= DT; if (pl.actT > 0) { pl.actT -= DT; if (pl.actT <= 0) pl.act = ''; } }
  }

  movePlayers() { if (this.engineV < 3) this.movePlayersV1(); else this.movePlayersV2(); }

  /**
   * Locomotion (engine v3): each player is a Yuka vehicle (match/locomotor.js) moved in the same alternating order as
   * before. The brain's spot and the gait (urgency → top speed, walked small adjustments, standing on a settled spot,
   * slower against the facing) are as in v1; what changes is how the velocity gets there: arrive with a slowdown radius,
   * cornering and braking limits (no instant reversals: a curve, or a brake-plant-turn), offset pursuit of the carrier or
   * the marked man (a little look-ahead), separation from team-mates as a force, and hysteresis on small target moves.
   */
  movePlayersV2() {
    const ps = this.ps, nP = ps.length, rev = (this.tickN >> 1) & 1, play = this.phase === 'play';
    const owner = this.ball.owner, fl = this.ball.flight;
    for (let k = 0; k < nP; k++) { const pl = ps[k]; if (!pl.off) vehicleOf(pl).sync(); }
    for (let k = 0; k < nP; k++) {
      const pl = ps[rev ? nP - 1 - k : k];
      if (pl.off) continue;
      const v = pl.veh;
      if (pl.lockT > 0) { pl.lockT -= DT; pl.vx *= 0.7; pl.vy *= 0.7; pl.x += pl.vx * DT; pl.y += pl.vy * DT; v.sync(); v.cut = false; v.plantT = 0; continue; }
      const own = owner === pl;
      // low-urgency off-ball spots: the same ~0.5 s low-pass as v1 (drift with the play), then the vehicle's hysteresis
      let gx = pl.tx, gy = pl.ty;
      if (!own && play && pl.urg < 0.8 && !pl.isGK) {
        if (pl.sgx == null || hyp(pl.tx - pl.sgx, pl.ty - pl.sgy) > 12) { pl.sgx = pl.tx; pl.sgy = pl.ty; }
        else { pl.sgx += (pl.tx - pl.sgx) * 0.2; pl.sgy += (pl.ty - pl.sgy) * 0.2; }
        gx = pl.sgx; gy = pl.sgy;
      } else { pl.sgx = pl.tx; pl.sgy = pl.ty; }
      // pursuit: pressing / containing the carrier, or marking a man, when the spot is an offset from him
      let leader = null;
      if (!this.loco.PURSUE) { /* calibration switch */ }
      else if (play && !own && owner && owner.side !== pl.side && (pl.press || pl.contain) && hyp(gx - owner.x, gy - owner.y) < 4) leader = owner;
      else if (play && !own && pl.mark && !pl.mark.off && !(owner && owner.side === pl.side) && hyp(gx - pl.mark.x, gy - pl.mark.y) < 3) leader = pl.mark;
      const dReal = hyp(gx - pl.x, gy - pl.y); v.aim(gx, gy, pl.urg >= 0.8 || !!leader, !play || own || !this.loco.HYST);   // (the carrier's spot is his own carry / step ahead: exact) gx = v.sx; gy = v.sy;
      const dx = gx - pl.x, dy = gy - pl.y; const d = hyp(dx, dy);
      const u = pl.urg; let vmax = own ? pl.vmax * (0.32 + 0.68 * u) : pl.vmax * Math.max(0.1 + 0.9 * u * u * Math.sqrt(u), Math.min(0.55, 0.1 + d / 60));
      if (own) { const od = this.pressureOn(pl); vmax = Math.min(vmax, pl.vmax * (0.68 + 0.2 * pl.e.dri) * (pl.carry && pl.carry.fast ? 1.08 : 1) * (od < 3 ? 0.62 + 0.1 * od : 1)); }
      if (pl.knock) vmax *= 0.9;
      // body facing: as v1 (eyes on the ball near his spot, else the way he is going), but at a run the body points along
      // the run (he curves now: the target direction is not where he is heading) and turns at a rate that falls with speed
      const bdx = this.ball.x - pl.x, bdy = this.ball.y - pl.y; const sp0 = hyp(pl.vx, pl.vy);
      let look = d > 0.3 ? (sp0 > 3 && !own && this.loco.FACEV ? Math.atan2(pl.vy, pl.vx) : Math.atan2(dy, dx)) : pl.face;
      if (!own && d < 5 && hyp(bdx, bdy) < 35) look = Math.atan2(bdy, bdx);
      else if (!own && d <= 0.3) look = Math.atan2(bdy, bdx);
      const turn = (6 + 4 * (pl.e.agi ?? pl.e.acc)) * (own ? 0.8 : 1) * (sp0 > 6 ? 0.7 : sp0 > 3.5 && this.loco.FACEV ? 0.85 : 1) * DT;
      const icp = pl.icpT > 0 && !(pl.lagUntil > this.clock); if (pl.icpT > 0) pl.icpT -= DT;
      if (icp) { vmax *= 1.12; look = Math.atan2(dy, dx); }
      let df = look - pl.face; if (df > Math.PI || df < -Math.PI) df -= TAU * Math.round(df / TAU);
      const tr = icp ? (this.loco.FACEV ? turn * 2.5 : 9) : turn; pl.face += Math.abs(df) <= tr ? df : Math.sign(df) * tr;
      if (pl.face > Math.PI || pl.face < -Math.PI) pl.face -= TAU * Math.round(pl.face / TAU);
      const fc = Math.cos(pl.face), fs = Math.sin(pl.face);
      // (a player already running is not slowed for the angle between his body and the spot: his body points along the
      // run and the turn itself is the vehicle's cornering limit; v1 turned the body to the spot in a few tenths)
      if (d > 0.3 && !icp && !(sp0 > 3 && !own && this.loco.FACEPEN)) { const kk = (1 + (dx * fc + dy * fs) / d) / 2, sm = kk * kk * (3 - 2 * kk); vmax *= pl.isGK ? 0.72 + 0.28 * sm : 0.55 + 0.45 * sm; }
      const settle = !own && play && pl.urg < 0.8 && d < 1.2 && sp0 < 1.5;
      const walk = !own && pl.urg < 0.75 && play;
      v.setLimits(icp, own || pl.urg >= 0.8 || (fl && (fl.target === pl || (fl.res && fl.res.inter === pl)))); v.maxSpeed = vmax;
      steer(v, gx, gy, { k: walk ? 0.9 : 1.8, c: walk ? 0.2 : 0, stop: settle, leader, dReal, mates: pl.T.xi, free: this.loco.FREE_ALL || (own && !this.loco.OWNER) || (!this.loco.RECV && fl && (fl.target === pl || (fl.res && fl.res.inter === pl))) });
      v.update(DT);
      pl.x = clamp(v.position.x, -1.5, L + 1.5); pl.y = clamp(v.position.z, -1.5, W + 1.5); pl.vx = v.velocity.x; pl.vy = v.velocity.z;
      v.position.x = pl.x; v.position.z = pl.y; pl.gait = v.gait;
    }
  }

  /** Locomotion of engines 1–2 (kept so a match saved half-way under them resumes exactly as it was played). */
  movePlayersV1() {
    const sep = this.tickN % 2 === 0;
    // the update order alternates each tick: players moved first in a tick see the other side's old positions
    // (a fixed home-first order handed the home side ~10% more xG between identical teams on a neutral ground)
    const ps = this.ps, nP = ps.length, rev = (this.tickN >> 1) & 1;
    for (let k = 0; k < nP; k++) {
      const pl = ps[rev ? nP - 1 - k : k];
      if (pl.off) continue;
      if (pl.lockT > 0) { pl.lockT -= DT; pl.vx *= 0.7; pl.vy *= 0.7; pl.x += pl.vx * DT; pl.y += pl.vy * DT; continue; }
      // visual pass: a low-urgency off-ball target (shape, cover, zonal marking) is low-pass filtered (~0.5 s) so a player
      // drifts with the play instead of zig-zagging after every 0.2 s re-plan (target flip-flops read as jitter on screen);
      // urgent jobs (press, run, chase, recovery) and big target jumps go straight through
      let gx = pl.tx, gy = pl.ty;
      if (this.ball.owner !== pl && this.phase === 'play' && pl.urg < 0.8 && !pl.isGK) {
        if (pl.sgx == null || hyp(pl.tx - pl.sgx, pl.ty - pl.sgy) > 12) { pl.sgx = pl.tx; pl.sgy = pl.ty; }
        else { pl.sgx += (pl.tx - pl.sgx) * 0.2; pl.sgy += (pl.ty - pl.sgy) * 0.2; }
        gx = pl.sgx; gy = pl.sgy;
      } else { pl.sgx = pl.tx; pl.sgy = pl.ty; }
      let dx = gx - pl.x, dy = gy - pl.y; const d = hyp(dx, dy);
      // off the ball urgency maps to a gait: shape shuffles are a walk/jog (~2-3.5 m/s), only urgent jobs (pressing, tracking,
      // chasing a ball, a run in behind) reach a sprint; a player far from his spot still runs to get back (the old linear map
      // had everyone cruising at 5+ m/s all match: ~200 m/min against ~120 in real football)
      const u = pl.urg; let vmax = this.ball.owner === pl ? pl.vmax * (0.32 + 0.68 * u) : pl.vmax * Math.max(0.1 + 0.9 * u * u * Math.sqrt(u), Math.min(0.55, 0.1 + d / 60));
      if (this.ball.owner === pl) { const od = this.pressureOn(pl); vmax = Math.min(vmax, pl.vmax * (0.68 + 0.2 * pl.e.dri) * (pl.carry && pl.carry.fast ? 1.08 : 1) * (od < 3 ? 0.62 + 0.1 * od : 1)); }
      if (pl.knock) vmax *= 0.9;
      // body facing: off the ball a player near his spot keeps his eyes on the ball (side-steps, backpedals);
      // moving against the way he faces is slower until he has turned (turn rate from agility)
      const own = this.ball.owner === pl; const bdx = this.ball.x - pl.x, bdy = this.ball.y - pl.y;
      let look = d > 0.3 ? Math.atan2(dy, dx) : pl.face;
      if (!own && d < 5 && hyp(bdx, bdy) < 35) look = Math.atan2(bdy, bdx);
      else if (!own && d <= 0.3) look = Math.atan2(bdy, bdx);
      const sp0 = hyp(pl.vx, pl.vy);
      const turn = (6 + 4 * (pl.e.agi ?? pl.e.acc)) * (own ? 0.8 : 1) * (sp0 > 6 ? 0.7 : 1) * DT;
      let df = look - pl.face; if (df > Math.PI || df < -Math.PI) df -= TAU * Math.round(df / TAU);
      pl.face += Math.abs(df) <= turn ? df : Math.sign(df) * turn;
      const icp = pl.icpT > 0 && !(pl.lagUntil > this.clock); if (pl.icpT > 0) pl.icpT -= DT; if (icp) { vmax *= 1.12; pl.face = Math.atan2(dy, dx); }
      const fc = Math.cos(pl.face), fs = Math.sin(pl.face);
      if (d > 0.3 && !icp) { const k = (1 + (dx * fc + dy * fs) / d) / 2, sm = k * k * (3 - 2 * k); vmax *= pl.isGK ? 0.72 + 0.28 * sm : 0.55 + 0.45 * sm; }
      // dead zone: a player (off the ball, no urgent job) already on his spot stands rather than shuffling after every 1 m update
      const settle = !own && this.phase === 'play' && pl.urg < 0.8 && d < 1.2 && hyp(pl.vx, pl.vy) < 1.5; // set pieces: everyone goes exactly to his mark
      const want = settle ? 0 : Math.min(vmax, !own && pl.urg < 0.75 && this.phase === 'play' ? d * 0.9 + 0.2 : d * 1.8); // small adjustments are walked
      let wx = d > 0.05 ? dx / d * want : 0, wy = d > 0.05 ? dy / d * want : 0;
      let ax = wx - pl.vx, ay = wy - pl.vy; const a = hyp(ax, ay), amax = pl.amax * DT * (want < hyp(pl.vx, pl.vy) ? 1.6 : 1) * (icp ? 1.5 : 1);
      if (a > amax) { ax = ax / a * amax; ay = ay / a * amax; }
      pl.vx += ax; pl.vy += ay;
      pl.x += pl.vx * DT; pl.y += pl.vy * DT;
      // soft bodies: team-mates keep ~1.3 m apart with a push of half the overlap (the old 0.25 × raw offset lost to the run:
      // two team-mates on one spot stood inside each other for seconds)
      if (sep) {
        for (const q of pl.T.xi) {
          if (q === pl || q.off) continue;
          const ex = pl.x - q.x, ey = pl.y - q.y, dd = ex * ex + ey * ey; if (dd >= 1.69) continue;
          const d0 = Math.sqrt(dd); const ux = d0 > 1e-3 ? ex / d0 : Math.cos(pl.si || 1), uy = d0 > 1e-3 ? ey / d0 : Math.sin(pl.si || 1);
          const k = Math.min((1.3 - d0) * 0.5, 0.2); pl.x += ux * k; pl.y += uy * k;
        }
      }
      pl.x = clamp(pl.x, -1.5, L + 1.5); pl.y = clamp(pl.y, -1.5, W + 1.5);
    }
  }

  stickBall(o) {
    const b = this.ball;
    if (b.held) { b.x = o.x + Math.cos(o.face) * 0.3; b.y = o.y + Math.sin(o.face) * 0.3; b.z = 1.1; return; }
    b.x = clamp(o.x + Math.cos(o.face) * 0.55, 0.2, L - 0.2); b.y = clamp(o.y + Math.sin(o.face) * 0.55, 0.2, W - 0.2); b.z = 0; b.vx = o.vx; b.vy = o.vy;
  }

  // ───────────── ball owner ─────────────
  setOwner(pl, how) {
    const b = this.ball; const prevSide = this.poss;
    b.owner = pl; b.flight = null; b.vx = b.vy = b.vz = 0; b.z = 0; b.held = false; b.loose = false;
    // a player collecting the ball just over a line (stretching for an interception) steps back onto the pitch with it
    if (how !== 'restart') { pl.x += clamp(clamp(pl.x, 0.3, L - 0.3) - pl.x, -0.5, 0.5); pl.y += clamp(clamp(pl.y, 0.3, W - 0.3) - pl.y, -0.5, 0.5); // a step, not a jump (the carry target is on the pitch)
      b.x = clamp(b.x, 0.3, L - 0.3); b.y = clamp(b.y, 0.3, W - 0.3); }
    if (b.last && b.last !== pl) b.prev = b.last;
    b.last = pl; b.lastSide = pl.side;
    if (prevSide !== pl.side || how === 'restart') this.possChange(pl.side, how);
    if (this.ax(pl) > 55) pl.T.progT = this.clock;
    if (pl.isGK && prevSide !== pl.side && (how === 'loose' || how === 'inter') && this.ax(pl) > 9) this.emit({ type: 'keeper', side: pl.side, by: pl.id, k: this.inOwnBoxP(pl) ? 'smother' : 'sweep', x: pl.x, y: pl.y, out: !this.inOwnBoxP(pl) });
    this.poss = pl.side;
    if (this.chain[this.chain.length - 1] !== pl.id) { this.chain.push(pl.id); if (this.chain.length > 12) this.chain.shift(); }
    pl.st.touches++; pl.gotAt = this.clock;
    const pressure = this.pressureOn(pl);
    // pressure, tempo and counter speed-ups never stack below 0.55 × the base decision time (old-engine lesson)
    const ms = this.kMentSet * pl.T.P.m * (this.ax(pl) > 60 ? 1 : 0); // very attacking: the ball moves quicker around the box
    const speed = Math.max(0.55, (1 - 0.38 * clamp((3.6 - pressure) / 2.4, 0, 1)) * pl.T.P.hold * (pl.T.counterUntil > this.clock ? 0.85 : 1) * (1 - 0.12 * ms));
    pl.decT = (how === 'restart' ? 0.3 : this.brainV && (K.DECV ?? 1) ? 0.15 + (1 - pl.e.fir) * 0.5 + (1 - pl.e.dec) * 0.35 : 0.25 + (1 - pl.e.fir) * 0.35 + (1 - pl.e.dec) * 0.25) * speed * (pl.rp.dwell ? 1.4 : 1) * (0.7 + 0.6 * this.rng()) * (how === 'restart' ? 1 : K.DECT ?? 1);
    // K1: in a crowded wide lane the carrier needs longer to find the pass
    const k1 = pl.T.lane?.act?.K1; if (k1 && (k1[0] > 0 || k1[1] > 0)) { const dy = this.ay(pl) - CY; if (Math.abs(dy) > 18) pl.decT *= 1 + 0.12 * k1[dy < 0 ? 0 : 1]; }
    // in front of goal there is no time to settle: strikers shoot early (first-time or after one touch)
    if (how !== 'restart' && !pl.isGK) { const gx = L - this.ax(pl), gy = this.ay(pl) - CY; if (gx < 12 && Math.abs(gy) < 9) pl.decT *= 0.4 + 0.25 * (1 - pl.e.cmp); }
    pl.carry = null; pl.primeIn = false;
  }

  possChange(side, how) {
    const T = this.teams[side], O = this.teams[1 - side];
    this.lastPossChange = this.clock; this.chain = []; this.lastPass = null;
    if (how !== 'restart') {
      if (O.P.cpress) O.cpressUntil = this.clock + 6;
      if (T.P.counter) T.counterUntil = this.clock + (T.P.lineX < 30 ? 9 : 7); // a deep block has further to go: a longer counter window
      else if (O.P.m > 0.4) T.counterUntil = Math.max(T.counterUntil, this.clock + 12 * O.P.m); // a very attacking side that loses the ball leaves space to break into
      // K6: the side that lost the ball had both full-backs high with no width cover → a counter window down the wings
      if (O.lanesStatic?.conflicts.some((c) => c.id === 'K6')) {
        const bx = this.tf(O.side, this.ball.x, this.ball.y)[0];
        const fbs = O.xi.filter((q) => !q.off && (q.sd.g === 'FB' || q.sd.g === 'WB'));
        if (fbs.length >= 2 && fbs.every((q) => this.ax(q) > bx + 8)) { O.k6Until = this.clock + (T.P.counter ? 7 : 4) + (T.P.counter && O.P.counter ? 1 : 0); O.laneStats.K6 = (O.laneStats.K6 || 0) + 1; }
      }
    }
    for (const pl of this.ps) { pl.run = null; }
    // tactical familiarity: an unfamiliar team switches between its with-ball and without-ball shapes a little later
    // (a few tenths of a second at most; players near the ball always react at once)
    if (how !== 'restart') O.transT0 = this.clock;
    if (how !== 'restart') {
      if (this.ball.x > 0) { const ax = this.tf(side, this.ball.x, this.ball.y)[0]; if (ax > L * 0.45) T.stats.regHigh++; }
      for (const pl of this.ps) {
        const d = pl.famD ? pl.famD.tr : 0; if (!(d > 0) || pl.off || pl.isGK) { pl.lagUntil = 0; continue; }
        if (hyp(pl.x - this.ball.x, pl.y - this.ball.y) < 6) { pl.lagUntil = 0; continue; }
        pl.lagUntil = this.clock + FAM.lag * d * (0.6 + 0.8 * this.rng());
      }
      // v2 roles (§1.4): stay-up / free roles and a long shape change (transition debt) react later after losing the ball;
      // counter-pressers react at once. Legacy slots: no extra delay (the dec/tea base terms are not applied to anyone).
      const cpN = O.P.cpress ? new Set(O.xi.filter((q) => !q.off && !q.isGK).sort((a, b) => hyp(a.x - this.ball.x, a.y - this.ball.y) - hyp(b.x - this.ball.x, b.y - this.ball.y)).slice(0, 3)) : null;
      const debtT = clamp(((O.debt || 0) - DEBT0) / 250, 0, 0.25), debtG = clamp(((T.debt || 0) - DEBT0) / 250, 0, 0.25);
      for (const pl of this.ps) {
        if (pl.off || pl.isGK || !pl.rpO || pl.rpO.legacy || (cpN && cpN.has(pl)) || hyp(pl.x - this.ball.x, pl.y - this.ball.y) < 6) continue;
        const lost = pl.side === O.side;
        const extra = lost ? debtT + pl.rpO.react + (pl.rp.ipReact || 0) : debtG;
        if (extra > 0) pl.lagUntil = Math.max(pl.lagUntil || 0, this.clock + Math.min(1.1, extra));
      }
    }
  }

  /** Transition time (Gate C1): seconds from losing the ball until 9 outfielders are goal-side of it (capped 15 s). */
  transTick() {
    for (const T of this.teams) {
      if (T.transT0 == null) continue;
      if (this.poss === T.side && !this.restart) { T.transT0 = null; continue; }
      const age = this.clock - T.transT0; if (this.restart) { T.transT0 = null; continue; }
      const bx = this.tf(T.side, this.ball.x, this.ball.y)[0]; let n = 0;
      for (const q of T.xi) if (!q.off && !q.isGK && this.ax(q) < bx) n++;
      if (n >= 9 || age >= 15) { T.stats.transSum += Math.min(age, 15); T.stats.transN++; T.transT0 = null; }
    }
  }

  pressureOn(pl) {
    let bd = 99; for (const o of this.teams[1 - pl.side].xi) { if (o.off) continue; const d = hyp(o.x - pl.x, o.y - pl.y); if (d < bd) bd = d; }
    return bd;
  }
  nearestOpp(pl) { let bd = 99, bo = null; for (const o of this.teams[1 - pl.side].xi) { if (o.off) continue; const d = hyp(o.x - pl.x, o.y - pl.y); if (d < bd) { bd = d; bo = o; } } return [bo, bd]; }

  ownerTick(o) {
    const b = this.ball;
    if (b.held) { // keeper with ball in hands: cannot be challenged
      o.tx = o.x; o.ty = o.y; o.urg = 0.2;
      // (v4) a keeper who caught the ball on the run brakes inside the pitch instead of coasting over his goal line
      if (this.engineV >= 4) { o.tx = clamp(o.x, 1, L - 1); o.ty = clamp(o.y, 1, W - 1); }
      o.decT -= DT; if (o.decT <= 0) this.gkDistribute(o); return;
    }
    // tackles / challenges from opponents
    if (this.tickN % 2 === 0 && this.challenge(o)) return;
    if (b.owner !== o) return;
    if (o.carry) { o.tx = o.carry.x; o.ty = o.carry.y; o.urg = o.carry.fast ? 1 : o.carry.slow ? 0.35 : 0.7; if (hyp(o.x - o.carry.x, o.y - o.carry.y) < 1.2) o.decT = Math.min(o.decT, 0.1); }
    else { o.tx = o.x + Math.cos(o.face) * 0.5; o.ty = o.y + Math.sin(o.face) * 0.5; o.urg = 0.2; }
    // stay inside the pitch while dribbling
    o.tx = clamp(o.tx, 1.5, L - 1.5); o.ty = clamp(o.ty, 1.5, W - 1.5);
    // carrying the ball into the space in front of goal (≤12.5 m, central): look up at once instead of finishing the carry
    if (!o.primeIn && !o.isGK) { const gx = L - this.ax(o), gy = this.ay(o) - CY; if (hyp(gx, gy) <= 12.5 && Math.abs(gy) <= 10) { o.primeIn = true; o.decT = Math.min(o.decT, 0.1 + 0.2 * (1 - o.e.cmp)); } }
    o.decT -= DT;
    if (o.decT <= 0) decide(this, o);
  }

  /** Opponents near the carrier may attempt a tackle. Returns true if possession changed/stopped. */
  challenge(o) {
    const O = this.teams[1 - o.side];
    for (const d of O.xi) {
      if (d.off || d.beaten > 0 || d.lockT > 0) continue;
      const dd = hyp(d.x - o.x, d.y - o.y);
      if (dd > 1.9) continue;
      if (o.isGK && this.inOwnBoxP(o)) { if (this.rng() > 0.04) continue; }
      const P = O.P;
      let eager = d.press ? 1 : this.ax(o) > L - 30 ? 0.8 : d.contain ? 0.6 : 0.3; // near our goal everybody goes for the ball
      if (d.press && d.famD) eager *= 1 - FAM.pressEager * d.famD.press; // an out-of-sync press arrives a fraction late
      // inside our final third a deep block engages the carrier whatever its pressing setting (it sits deep so it can step in here)
      const zone = this.ax(o) > L - 32;
      const oi = O.P.opp && (O.P.opp[o.sd?.slot] || O.P.opp[o.sd?.g]);
      if (oi && oi.tackle) eager *= oi.tackle > 0 ? 1.3 : 0.65;
      let rate = 0.85 * eager * (zone ? Math.max(1, P.pressRate) * (P.engageX < 58 ? 1.2 : 1) : P.pressRate) * P.tackleRate * (this.brainV ? ATTR.tackleEager(d.e) : 0.7 + 0.6 * d.e.agg) * (d.rp.tackle ? 1 + 0.25 * d.rp.tackle : 1) * (O.shout === 'demand' ? 1.1 : 1);
      if (this.isBehind(d, o)) rate *= 0.45;
      if (this.inOwnBoxP(d)) rate *= 0.8; // a little more careful in their own box
      rate *= (zone ? 0.2 : 0.15) * (K.TKR ?? 1); // per 0.2 s window (outside our final third a jockeying defender dives in less often; TKR: fewer, more committed challenges)
      if (this.rng() < rate) { this.tackle(d, o); return this.ball.owner !== o; }
    }
    return false;
  }

  inOwnBoxP(pl) { const ax = this.ax(pl), ay = this.ay(pl); return ax < BOX_D && Math.abs(ay - CY) < BOX_HW; }

  /**
   * The tackle model without the dice: P(defender wins it) and P(foul) for defender d on carrier o (take-on = the carrier
   * runs at him). tackle() resolves with these; the carrier's decision reads them to price a take-on.
   */
  tackleOdds(d, o, takeOn = null) {
    const O = d.T; const P = O.P;
    const att = 0.38 * o.e.dri + 0.18 * o.e.agi + 0.14 * o.e.bal + 0.14 * o.e.fir + 0.1 * o.e.tec + 0.06 * o.e.str;
    const def = 0.42 * d.e.tck + 0.18 * d.e.ant + 0.14 * d.e.pos + 0.14 * d.e.str + 0.12 * d.e.bal;
    const fromBehind = this.isBehind(d, o);
    // a carrier surrounded, or held up again and again, loses it: each extra man within 3 m and each recent hold-up adds to the win
    const heldN = this.clock - (o.heldT ?? -9) > 4 ? 0 : o.heldN || 0;
    let nN = 0; for (const q of O.xi) if (q !== d && !q.off && !q.isGK && !(q.beaten > 0) && hyp(q.x - o.x, q.y - o.y) < 3) nN++;
    let pWin = sig(5.2 * (def - att) + 0.05 + (K.TKW ?? 0) + P.tackleWin + (takeOn ? (K.TKO ?? 0.26) + takeOn.bonus : 0) - (fromBehind ? 0.5 : 0) + (K.TKN ?? 0.4) * Math.min(2, nN) + (K.TKH ?? 0.4) * Math.min(3, heldN));
    // foul: careless lunges more likely with aggression, poor technique, fatigue, hard tackling, from behind
    let pFoul = 0.83 * (d.rpO && !d.rpO.legacy && d.rpO.press >= 1.3 ? 1.15 : 1) * this.kFoul * P.foulMul * this.refStrict * (0.55 + 0.9 * d.e.agg) * (1.35 - 0.6 * d.e.tck) * (1.25 - 0.3 * clamp(d.cond / 100, 0, 1)) * (fromBehind ? 1.9 : 1) * (d.rp.tackle > 0 ? 1.35 : d.rp.tackle < 0 ? 0.65 : 1);
    if (o.side === 0 && !this.neutral) pFoul *= 1 + 0.06 * this.crowd; else if (!this.neutral) pFoul *= 1 - 0.05 * this.crowd;
    if (d.yel) pFoul *= 0.6; // booked players are careful
    const oi = P.opp && (P.opp[o.sd?.slot] || P.opp[o.sd?.g]); if (oi && oi.tackle) { pFoul *= oi.tackle > 0 ? 1.4 : 0.6; pWin += oi.tackle > 0 ? 0.03 : -0.04; }
    if (P.tightMark) pFoul *= 1.08;
    if (O.shout === 'calm') pFoul *= 0.85; if (O.shout === 'demand') pFoul *= 1.1;
    if (o.src.traits.has('diver')) pFoul *= 1.1;
    const oAx = this.ax(o);
    // tactical foul to stop a counter
    const counter = this.clock - this.lastPossChange < 6 && oAx > 45 && oAx < 85 && this.countBehind(o) <= 3;
    if (counter) pFoul *= 1.6;
    if (oAx > L - BOX_D && Math.abs(this.ay(o) - CY) < BOX_HW) pFoul *= this.kBoxF; // a defender in his own box stays on his feet (0.2 gave 0.47 penalties a match once more carriers reached the box; 0.11: about 0.27)
    return { pWin, pFoul, att, def, fromBehind, counter };
  }

  /** Resolve a standing tackle / challenge by defender d on carrier o. */
  tackle(d, o, takeOn = null) {
    const r = this.rng;
    if (this.clock - (o.heldT ?? -9) > 4) o.heldN = 0;
    const { pWin, pFoul, att, def, fromBehind, counter } = this.tackleOdds(d, o, takeOn);
    const u = r();
    d.st.tackles++; d.act = 'tackle'; d.actT = 0.6;
    if (u < pFoul) { this.foul(d, o, { counter, fromBehind }); return; }
    const u2 = (u - pFoul) / (1 - pFoul);
    if (u2 < pWin) {
      d.st.tackleOk++;
      this.emit({ type: 'tackle', side: d.side, by: d.id, vs: o.id, ok: true, x: o.x, y: o.y });
      if (takeOn) this.emit({ type: 'dribble', side: o.side, by: o.id, vs: d.id, ok: false, x: o.x, y: o.y });
      const edge = Math.min(o.y, W - o.y);
      if (edge < 9 && r() < 0.5) { this.setRestart({ type: 'throw', side: r() < 0.6 ? d.side : o.side, x: o.x, y: o.y < CY ? 0 : W }); o.lockT = 0.4; return; }
      if (r() < 0.55 + 0.25 * d.e.tec) this.setOwner(d, 'tackle');
      else { const [ang, sp] = this.boxAway(d, r() * Math.PI * 2, 3 + r() * 7); this.looseFrom(o.x, o.y, Math.cos(ang) * sp, Math.sin(ang) * sp, r() < 0.3 ? 1.5 : 0, d); }
      o.lockT = 0.4;
      this.maybeError(o, 'dispossessed');
    } else if (takeOn && r() < 0.3 + 0.3 * (d.e.pos - 0.5) + 0.2 * (d.e.ant - 0.5)) {
      // take-on read and blocked: the carrier keeps the ball but has to check back; the dribble failed
      this.emit({ type: 'dribble', side: o.side, by: o.id, vs: d.id, ok: false, held: true, x: o.x, y: o.y });
      o.vx *= 0.25; o.vy *= 0.25; o.carry = null; o.decT = Math.min(o.decT, 0.3); d.lockT = 0.2;
    } else if (!takeOn && r() < clamp(0.82 + 0.25 * (d.e.pos - 0.5) - 0.8 * (att - def), 0.6, 0.95)) { // a lost duel mostly just holds the carrier up; only a clearly better dribbler leaves his man behind
      // contained: carrier keeps the ball but is slowed and has to turn away
      this.emit({ type: 'tackle', side: d.side, by: d.id, vs: o.id, ok: false, x: o.x, y: o.y, held: true });
      o.heldN = (o.heldN || 0) + 1; o.heldT = this.clock;
      o.vx *= 0.3; o.vy *= 0.3; o.carry = null; o.decT = Math.min(o.decT, 0.25); d.lockT = 0.2;
      if (Math.min(o.y, W - o.y) < 6 && r() < 0.3) this.setRestart({ type: 'throw', side: r() < 0.5 ? d.side : o.side, x: o.x, y: o.y < CY ? 0 : W });
    } else {
      // beaten: defender off balance
      d.beaten = 1.0 + 0.6 * (1 - d.e.agi) + (takeOn ? 0.4 : 0); d.lockT = 0.25;
      if (!takeOn) this.emit({ type: 'tackle', side: d.side, by: d.id, vs: o.id, ok: false, x: o.x, y: o.y });
      else this.emit({ type: 'dribble', side: o.side, by: o.id, vs: d.id, ok: true, x: o.x, y: o.y });
      o.st.dribOk += takeOn ? 1 : 0;
      // ball sometimes squirts loose even when tackle "lost"
      if (!takeOn && r() < 0.2) this.looseFrom(o.x, o.y, Math.cos(o.face) * 4 + (r() - 0.5) * 4, Math.sin(o.face) * 4 + (r() - 0.5) * 4, 0, d);
    }
  }

  isBehind(d, o) { const fx = Math.cos(o.face), fy = Math.sin(o.face); const dx = d.x - o.x, dy = d.y - o.y; const dn = hyp(dx, dy) || 1; return (dx * fx + dy * fy) / dn < -0.6; }
  countBehind(o) { // defenders goal-side of the ball carrier
    const oa = this.ax(o); let n = 0; for (const d of this.teams[1 - o.side].xi) { if (d.off) continue; if (L - this.ax(d) > oa - 1) n++; } return n;
  }

  // ───────────── fouls, cards, injuries ─────────────
  foul(d, o, f = {}) {
    const r = this.rng; const oa = this.ax(o), oy = this.ay(o);
    const inBox = oa > L - BOX_D && Math.abs(oy - CY) < BOX_HW;
    d.st.fouls++; o.st.fouled++;
    // advantage: attacking team keeps the ball and has a promising situation
    const adv = !inBox && oa > 55 && r() < 0.35 && this.teams[o.side].xi.some((q) => q !== o && !q.off && hyp(q.x - o.x, q.y - o.y) < 9);
    const ev = this.emit({ type: 'foul', side: d.side, by: d.id, vs: o.id, x: o.x, y: o.y, pen: inBox, adv });
    // cards
    const lastMan = !inBox && oa > 72 && Math.abs(oy - CY) < 18 && this.countBehind(o) <= 1 && goalDist(oa, oy) < 28 && r() < 0.22;
    let card = null;
    const sev = r();
    const yP = (f.counter ? 0.46 : 0.13) * this.refStrict * (d.yel ? 0.3 : 1) * (0.7 + 0.6 * d.e.agg) * (f.fromBehind ? 1.5 : 1) * (d.T.P.foulMul > 1 ? 1.15 : 1);
    if (lastMan && !adv) card = 'R';
    else if (sev < 0.0008 * this.refStrict * (0.5 + d.e.agg)) card = 'R';
    else if (sev < yP) card = 'Y';
    if (card) this.card(d, card, lastMan ? 'dogso' : f.counter ? 'tactical' : 'foul');
    // natural stoppages: the referee books the player, or the fouled player stays down for a moment
    if (!adv) this.stopT = (this.stopT || 0) + (card ? 12 + 10 * this.rng() : 0) + (this.rng() < 0.25 ? 10 + 15 * this.rng() : 0);
    // contact injury
    if (r() < 0.011 * (f.fromBehind ? 1.8 : 1) * (0.5 + o.src.injProne) * (d.T.P.foulMul > 1 ? 1.3 : 1)) this.injure(o, true);
    ev.card = card;
    if (adv) { // play on
      this.emit({ type: 'advantage', side: o.side, x: o.x, y: o.y });
      return;
    }
    this.addAcc += 12;
    if (inBox) { this.emit({ type: 'penalty', side: o.side, by: o.id, x: o.x, y: o.y }); this.setRestart({ type: 'pen', side: o.side }); return; }
    this.setRestart({ type: 'fk', side: o.side, x: o.x, y: o.y, fouled: o });
  }

  card(pl, color, reason) {
    if (pl.off) return;
    if (color === 'Y') {
      pl.yel++; pl.st.yel++;
      if (pl.yel >= 2) { this.emit({ type: 'card', side: pl.side, by: pl.id, color: 'R', second: true, reason }); this.sendOff(pl); return; }
      this.emit({ type: 'card', side: pl.side, by: pl.id, color: 'Y', reason });
    } else { this.emit({ type: 'card', side: pl.side, by: pl.id, color: 'R', reason }); this.sendOff(pl); }
    this.addAcc += 15;
  }

  sendOff(pl) {
    pl.red = true; pl.off = true; pl.minOut = this.minNum(); pl.st.red = 1;
    if (this.ball.owner === pl) this.ball.owner = null;
    this.ps = this.ps.filter((p) => p !== pl); this.state.players = this.ps;
    // a sent-off GK is replaced by an outfield player (or a sub via AI manager)
    if (pl.isGK) { const T = pl.T; const cand = T.xi.filter((p) => !p.off).sort((a, b) => b.src.n.han + b.src.n.ref - a.src.n.han - a.src.n.ref)[0]; if (cand) { cand.isGK = true; cand.emergencyGK = true; T.gk = cand; } }
  }

  injure(pl, contact) {
    if (pl.off || pl.injured) return;
    const r = this.rng;
    const off = r() < (contact ? 0.62 : 0.55);
    const w = INJ_TYPES.map((t) => t[3] * (contact ? (t[0] === 'Darbe' || t[0] === 'Burun kırığı' || t[0] === 'Omuz çıkığı' ? 2 : 1) : 1));
    const ty = INJ_TYPES[r.wpick(w)];
    let days = Math.round(ty[1] + (ty[2] - ty[1]) * r() * (off ? 1 : 0.5));
    if (!off) days = Math.max(0, Math.round(days * 0.4));
    pl.injured = { type: ty[0], days, severity: off ? 'off' : 'knock' };
    pl.knock = 1; this.refreshEff(pl);
    this.emit({ type: 'injury', side: pl.side, pid: pl.id, by: pl.id, severity: off ? 'off' : 'knock', inj: ty[0], days, contact });
    if (off) { pl.mustGo = true; this.addAcc += 60; }
    this.stopT = (this.stopT || 0) + (off ? 40 : 20) + 25 * r(); // treatment on the pitch: added to the next restart
  }

  // ───────────── errors (defensive mistakes) ─────────────
  /** Rare costly mistakes tied to composure/concentration/decisions; flagged so later goals count as error goals. */
  maybeError(pl, kind) {
    const oa = this.ax(pl);
    if (oa > 35) return;
    this.errFlag = { t: this.clock, by: pl.id, side: pl.side, kind };
    this.emit({ type: 'error', side: pl.side, by: pl.id, k: kind, x: pl.x, y: pl.y });
  }

  // ───────────── ball in flight ─────────────
  /**
   * Launch the ball along a planned path. f = {kind, by, to:{x,y}, T, h, target, res:{...}}
   */
  launch(f) {
    const b = this.ball;
    f.from = { x: b.x, y: b.y }; f.t = 0;
    b.owner = null; b.held = false; b.flight = f; b.last = f.by; b.lastSide = f.by ? f.by.side : b.lastSide;
    if (f.by) { f.by.act = f.kind === 'shot' ? 'shoot' : f.kind === 'cross' ? 'cross' : 'pass'; f.by.actT = 0.5; f.by.carry = null; }
  }

  flightTick() {
    const b = this.ball, f = b.flight;
    f.t += DT;
    const u = Math.min(1, f.t / f.T);
    const s = f.ground ? 1 - Math.pow(1 - u, 1.35) : u;
    b.x = f.from.x + (f.to.x - f.from.x) * s; b.y = f.from.y + (f.to.y - f.from.y) * s;
    if (f.curve) { // curl (v2 set pieces): an inswinger bows away from goal and bends back in, an outswinger the other way
      const dx = f.to.x - f.from.x, dy = f.to.y - f.from.y, dn = hyp(dx, dy) || 1, nx = -dy / dn, ny = dx / dn;
      const sg = (nx * this.dirOf(f.by.side) > 0 ? -1 : 1) * Math.sign(f.curve), bow = Math.abs(f.curve) * 4 * u * (1 - u);
      b.x += nx * sg * bow; b.y += ny * sg * bow;
    }
    b.z = f.h > 0 ? 4 * f.h * u * (1 - u) + (f.zEnd || 0) * u : 0;
    // receivers/interceptors run to the arrival point
    if (f.target && !f.target.off) { f.target.tx = f.res.ix ?? f.to.x; f.target.ty = f.res.iy ?? f.to.y; f.target.urg = 1; }
    if (f.spr) setPieceFlight(this, f);
    if (f.kind === 'cross' && f.by && f.gkd0 == null) { const gk = this.gk(1 - f.by.side); if (gk) f.gkd0 = hyp(gk.x - f.to.x, gk.y - f.to.y); }
    if (f.res && f.res.inter && !f.res.inter.off) { f.res.inter.tx = f.res.ix; f.res.inter.ty = f.res.iy; f.res.inter.urg = 1; f.res.inter.icpT = 0.25; } // icpT: all-out dash/lunge to the cut-out point
    if (f.res && f.res.it != null && f.t >= f.res.it) {
      // the cut-out happens where the defender actually meets the ball: no snapping the ball metres onto his foot
      const d = f.res.inter, dd = d && !d.off ? hyp(d.x - b.x, d.y - b.y) : 99;
      if (dd < 1.6) { this.resolveIntercept(f); return; }
      if (dd > 6 || f.t >= f.res.it + 0.3 || f.t + DT >= f.T) {
        f.res.it = null;
        if (dd < 4.2) { // stretched for it: a toe-poke deflection from where the ball is (no snap onto his foot)
          this.ball.flight = null; if (f.kind === 'pass') this.passEvent(f, false, d); d.st.inter++;
          this.emit({ type: 'interception', side: d.side, by: d.id, from: f.by?.id, x: b.x, y: b.y });
          const r = this.rng; const [ang, sp] = this.boxAway(d, Math.atan2(f.to.y - f.from.y, f.to.x - f.from.x) + (r() < 0.5 ? 1 : -1) * (0.6 + r() * 1.2), (f.speed || 12) * 0.35);
          this.looseFrom(b.x, b.y, Math.cos(ang) * sp, Math.sin(ang) * sp, f.h > 0 ? 1 : 0, d); return;
        }
      } // never got there: the pass runs on
    }
    if (u >= 1) this.arrive(f);
  }

  resolveIntercept(f) {
    const d = f.res.inter; const r = this.rng;
    this.ball.flight = null;
    if (f.kind === 'pass') this.passEvent(f, false, d);
    d.st.inter++;
    this.emit({ type: 'interception', side: d.side, by: d.id, from: f.by?.id, x: d.x, y: d.y });
    const clean = r() < 0.5 + 0.35 * d.e.fir + (f.ground ? 0.1 : -0.1);
    if (clean) { this.ball.x = d.x; this.ball.y = d.y; this.setOwner(d, 'inter'); }
    else { const [ang, sp] = this.boxAway(d, Math.atan2(f.to.y - f.from.y, f.to.x - f.from.x) + (r() - 0.5) * 2.2, f.speed * 0.4); this.looseFrom(this.ball.x, this.ball.y, Math.cos(ang) * sp, Math.sin(ang) * sp, f.h > 0 ? 1.5 : 0, d); }
  }

  arrive(f) {
    const b = this.ball; b.flight = null;
    switch (f.kind) {
      case 'pass': case 'throw': case 'gk': case 'clear': return this.arrivePass(f);
      case 'cross': return this.arriveCross(f);
      case 'shot': return this.arriveShot(f);
      default: return this.arrivePass(f);
    }
  }

  // ───────────── loose ball ─────────────
  /** A defender's half-won ball near his own goal (deflected interception, poked tackle) is mostly knocked away from goal, not loose in the box. */
  boxAway(d, ang, sp) {
    if (!K.DEFL || this.ax(d) > 24 || Math.abs(this.ay(d) - CY) > 22 || this.rng() > K.DEFL * (0.7 + 0.3 * d.e.dec)) return [ang, sp];
    return [(this.dirOf(d.side) > 0 ? 0 : Math.PI) + (this.rng() - 0.5) * 2.4, Math.max(sp, 7) * 1.3];
  }

  looseFrom(x, y, vx, vy, vz, touch) {
    const b = this.ball; b.owner = null; b.flight = null; b.held = false;
    b.x = x; b.y = y; b.vx = vx; b.vy = vy; b.vz = vz || 0; b.z = Math.max(0, b.z || 0);
    if (touch) { b.last = touch; b.lastSide = touch.side; }
    b.looseT = 0; b.loose = true; b.looseBy = touch && touch.isGK ? 'gk' : touch ? 'player' : null;
  }

  looseTick() {
    const b = this.ball; b.looseT = (b.looseT || 0) + DT;
    if (b.z > 0 || b.vz > 0) { b.vz -= 9.81 * DT; b.z += b.vz * DT; b.vx *= 0.995; b.vy *= 0.995; if (b.z <= 0) { b.z = 0; if (b.vz < -2) { b.vz = -b.vz * 0.42; b.vx *= 0.8; b.vy *= 0.8; } else b.vz = 0; } }
    else { const k = 1 - 0.9 * DT; b.vx *= k; b.vy *= k; }
    b.x += b.vx * DT; b.y += b.vy * DT;
    if (this.checkOut()) return;
    // chasers
    const lead = 0.5;
    const px = b.x + b.vx * lead, py = b.y + b.vy * lead;
    for (const s of [0, 1]) {
      // the two nearest of each side go for it (the first flat out, the second backs him up); linear scan, no sort/alloc
      let p1 = null, p2 = null, d1 = 1e9, d2 = 1e9;
      for (const p of this.teams[s].xi) { if (p.off) continue; const dd = hyp(p.x - px, p.y - py); if (dd < d1) { p2 = p1; d2 = d1; p1 = p; d1 = dd; } else if (dd < d2) { p2 = p; d2 = dd; } }
      for (const p of [p1, p2]) { if (!p || (p.isGK && !this.gkCanCome(p, px, py))) continue; p.tx = clamp(px, 0, L); p.ty = clamp(py, 0, W); p.urg = p === p1 ? 1 : 0.8; }
    }
    // control
    let best = null, bd = 1e9;
    for (const p of this.ps) {
      if (p.off || p.lockT > 0) continue;
      const d = hyp(p.x - b.x, p.y - b.y);
      const reach = p.isGK && this.gkCanCome(p, b.x, b.y) ? 1.6 : 1.0;
      if (d < reach && b.z < (p.isGK ? 2.4 : 1.6)) { const sc = d - 0.3 * p.e.ant - 0.2 * p.e.acc + this.rng() * 0.6; if (sc < bd) { bd = sc; best = p; } }
    }
    if (best) {
      const sp = hyp(b.vx, b.vy);
      const pc = best.isGK ? 0.92 + 0.07 * best.e.han : clamp(0.97 - Math.max(0, sp - 6) * 0.035 * (1.25 - best.e.fir) - (b.z > 0.6 ? 0.15 : 0), 0.4, 0.99);
      if (this.rng() < pc) {
        const wasPoss = this.poss;
        if (best.isGK && this.inOwnBoxP(best) && b.lastSide !== best.side) { this.setOwner(best, 'gk'); this.ball.held = true; best.decT = (2.5 + this.rng() * 2.5 * (this.wasteMul(best.T))) * best.T.P.gkHold; this.gkRelease(best.T); this.emit({ type: 'keeper', side: best.side, by: best.id, k: 'claim' }); return; }
        if (b.lastSide !== best.side && wasPoss !== best.side) { best.st.recov++; this.emit({ type: 'recovery', side: best.side, by: best.id, x: best.x, y: best.y }); }
        this.setOwner(best, 'loose');
      } else {
        const ang = this.rng() * Math.PI * 2; b.vx = b.vx * 0.3 + Math.cos(ang) * 3.5; b.vy = b.vy * 0.3 + Math.sin(ang) * 3.5; b.last = best; b.lastSide = best.side; best.lockT = 0.3;
      }
    }
  }

  gkCanCome(gk, x, y) { const [ax, ay] = this.tf(gk.side, x, y); return ax < BOX_D + 2 && Math.abs(ay - CY) < BOX_HW + 2 || (gk.rp.keeper && ax < 30) || (ax < 25 && Math.abs(ay - CY) < 18); } // any keeper sweeps a ball just outside his box

  /** Ball leaves the pitch? Sets the restart. */
  checkOut() {
    const b = this.ball;
    if (b.y < -0.1 || b.y > W + 0.1) {
      const side = 1 - b.lastSide;
      this.setRestart({ type: 'throw', side, x: clamp(b.x, 1, L - 1), y: b.y < 0 ? 0 : W });
      return true;
    }
    if (b.x < -0.1 || b.x > L + 0.1) {
      const endX = b.x < 0 ? 0 : L;
      // which team defends that end?
      const defSide = this.dirOf(0) > 0 ? (endX === L ? 1 : 0) : (endX === L ? 0 : 1);
      if (Math.abs(b.y - CY) < GOAL_HW && b.z < BAR) {
        if (b.flight) return false; // a shot in flight is settled when it arrives
        // a loose ball (rebound, deflection, parry) rolling over the line between the posts is a goal
        const p = b.last && !b.last.off ? b.last : null;
        if (p && p.side === defSide && this.rng() < 0.5) { this.setRestart({ type: 'corner', side: 1 - defSide, x: endX, y: b.y < CY ? 0 : W }); return true; } // scrambled off the line
        // a ball nobody shot (a long ball from deep, an overhit pass, a corner straight in) does not roll into the net past a keeper
        // who is there: he gathers it. Only rebounds and scrambles near goal, and own goals, still count.
        if (p && p.side !== defSide && hyp(p.x - endX, p.y - CY) > 14) { const gk = this.gk(defSide); if (gk && !gk.off) { this.emit({ type: 'save', side: defSide, by: gk.id, shooter: p.id, held: true, k: 'catch', xg: 0 }); this.setRestart({ type: 'gk', side: defSide, x: endX, y: CY }); return true; } }
        if (p) { const og = p.side === defSide; b.x = endX + (endX ? 0.6 : -0.6); this.goal(p, { og, x: +p.x.toFixed(1), y: +p.y.toFixed(1), xg: 0, body: 'foot', kind: 'open', out: false, assist: null }, null); return true; }
        this.setRestart({ type: 'gk', side: defSide, x: endX, y: CY }); return true;
      }
      if (b.lastSide === defSide) this.setRestart({ type: 'corner', side: 1 - defSide, x: endX, y: b.y < CY ? 0 : W });
      else this.setRestart({ type: 'gk', side: defSide, x: endX, y: CY });
      return true;
    }
    return false;
  }

  /** A side chasing the game from 60' restarts quicker in the opponent half. */
  chaseMul(T, ax) {
    const lead = this.score[T.side] - this.score[1 - T.side];
    return lead < 0 && this.clock > 3600 && ax > L / 2 ? 0.8 : 1;
  }

  wasteMul(T) {
    const lead = this.score[T.side] - this.score[1 - T.side];
    let w = T.P.waste + (T.shout === 'waste' ? 1 : 0);
    if (lead <= 0) w = 0;
    return 1 + 0.35 * w * (this.clock > 3600 ? 1.4 : 0.8);
  }

  // ───────────── passes ─────────────
  /**
   * Execute a pass decided by brain.js.
   * @param {any} p passer
   * @param {{to:any, x:number, y:number, kind:string, lofted:boolean, est:number, through?:boolean}} opt
   */
  doPass(p, opt) {
    const r = this.rng; const T = p.T;
    if (p.isGK) {
      const dd = hyp(opt.x - p.x, opt.y - p.y);
      const how = this.restartDone && this.restartDone.t === this.clock && this.restartDone.type === 'gk' ? 'goalkick' : this.gkHands ? (opt.lofted ? (dd > 45 ? 'punt' : 'dropkick') : dd < 14 ? 'roll' : dd < 32 ? 'throw' : 'kick') : opt.lofted ? 'kick' : 'pass';
      this.emit({ type: 'keeper', side: p.side, by: p.id, k: 'distribute', how, to: opt.to ? opt.to.id : undefined });
    }
    const press = this.pressureOn(p);
    const d = hyp(opt.x - p.x, opt.y - p.y);
    const lofted = opt.lofted;
    // accuracy error
    const skill = lofted ? 0.5 * p.e.pas + 0.25 * p.e.tec + 0.25 * (opt.kind === 'through' || opt.kind === 'switch' ? p.e.vis : p.e.pas) : 0.62 * p.e.pas + 0.25 * p.e.tec + 0.13 * p.e.cmp;
    const pmul = this.brainV ? 1 + (ATTR.pressErr(p.e.cmp, press) - 1) * this.kPpr : press < 1.5 ? 1.55 : press < 3 ? 1.25 : 1; // pressure inflates the error, composure resists it (attr-model.js)
    const pace = this.brainV && !lofted && opt.pace > 0 ? opt.pace : 1; // the player brain may choose a firmer / softer ground ball (pass-safety.js)
    let sd = this.kPsd * this.kPex * PASS_SD * (this.brainV ? ATTR.sdBase(d, lofted) : 0.35 + d * (lofted ? 0.095 : 0.042)) * (1.45 - skill) * pmul * (1 + 0.6 * (pace - 1)) * T.P.passErr * (T.counterUntil > this.clock ? 1.06 : 1) * (p.isGK ? (1.3 - 0.4 * p.e.kic) * (this.gkHands && T.P.gkSpeed === 'quick' ? 1.2 : 1) : 1) * (this.restart ? 0.85 : 1) * (1 + (p.weakPen || 0));
    // tactical familiarity: unfamiliar teams misjudge risky, progressive and quick combination passes (not simple short ones)
    const fd = p.famD ? p.famD.pass : 0;
    if (fd > 0) {
      const gain = this.tf(p.side, opt.x, opt.y)[0] - this.ax(p);
      const risk = opt.kind === 'through' || opt.kind === 'switch' ? 1 : lofted ? 0.8 : gain > 10 ? 0.75 : this.clock - (p.gotAt || -9) < 1.2 ? 0.6 : 0.12;
      sd *= 1 + FAM.passErr * this.kFamp * fd * risk; // FAMP (v5 only): the player brain plays more of the risky balls this cuts, so the same deficit costs it more
    }
    let ex = r.gauss() * sd, ey = r.gauss() * sd;
    // occasional badly hit pass (over/under-hit, slice): heavier tails, more balls out of play
    const pBad = (K.PBAD ?? 1) * (0.02 + 0.09 * (1 - skill)) * (press < 2 ? 1.6 : 1) * (lofted ? 1.6 : 1) * T.P.passErr;
    if (r() < pBad) { const k = 2.5 + r() * 3; ex *= k; ey *= k; }
    let tx = clamp(opt.x + ex, -2, L + 2), ty = clamp(opt.y + ey, -2, W + 2);
    const speed = lofted ? clamp(13 + d * 0.22, 14, 28) : clamp(12.5 + d * 0.36, 11, 27) * pace;   // ground passes are struck firmly
    const Tm = lofted ? 0.6 + d / speed * 1.05 : d / speed * 1.18 + 0.1;
    const f = { kind: opt.kind === 'throw' ? 'throw' : opt.gk ? 'gk' : 'pass', pk: opt.kind, by: p, to: { x: tx, y: ty }, T: Tm, h: lofted ? clamp(1.5 + d * 0.11, 2, 14) : 0, ground: !lofted, speed, target: opt.to,
      res: {}, intended: { x: opt.x, y: opt.y }, offside: false, sp: opt.sp, est: opt.ps };
    // offside of the target at release (not from throw-ins, goal kicks, corners)
    if (opt.to && !opt.noOff && this.isOffside(opt.to, p)) {
      const ol = this.offLine(opt.to.side); const [lx] = this.tf(opt.to.side, ol, CY);
      f.offside = { x: opt.to.x, y: opt.to.y, line: lx, margin: this.ax(opt.to) - ol }; // position when the ball was played (world x of the line)
    }
    if (!opt.noOff && this.kOffX) f.offIds = this.offsideSet(p);
    // interception along the lane
    const ints = this.laneRisks(p, tx, ty, lofted, speed, Tm, opt.to);
    let tot = 0; for (const it of ints) tot += it.p;
    if (ints.length) {
      let u = r();
      for (const it of ints) { if (u < it.p) { f.res = { inter: it.d, ix: it.x, iy: it.y, it: it.t }; break; } u -= it.p; }
    }
    if (opt.to) { opt.to.run = opt.to.run && opt.kind === 'through' ? opt.to.run : null; }
    this.launch(f);
    this.lastPass = { by: p, to: opt.to, t: this.clock, kind: opt.kind, fx: p.x, fy: p.y, key: false };
    if (opt.kind !== 'clear') p.st.passes++; // a clearance is a clearance (own event), not a pass
    void tot;
  }

  /** Interception chances for each opponent along a pass lane. */
  laneRisks(p, tx, ty, lofted, speed, Tm, recv) {
    const out = []; const O = this.teams[1 - p.side];
    let keep = 1;
    for (const d of O.xi) {
      if (d.off || d.lockT > 0) continue;
      const [sd, c] = segDist(d.x, d.y, p.x, p.y, tx, ty);
      if (c < 0.04 || sd > 9) continue;
      const cc = Math.min(1, c);
      if (lofted && cc > 0.15 && cc < 0.82) continue; // over their heads
      const tb = cc * Tm;
      // a ball played into our box finds defenders on full alert: legs out, every lane covered
      const [tOwn, tyOwn] = this.tf(d.side, tx, ty); const boxBall = tOwn < 18 && Math.abs(tyOwn - CY) < 17 && !d.isGK;
      const react = 0.32 - 0.18 * d.e.ant + (d.beaten > 0 ? 0.5 : 0) - (boxBall ? 0.06 : 0);
      const reach = (lofted ? 0.9 : 1.05) + (d.isGK ? 0.9 : 0) + (boxBall ? K.BOXI + 0.35 * Math.max(0, -d.T.P.m) * K.DMC : 0); // a deep block packs the box: balls into it are cut out more often
      const td = react + Math.max(0, sd - reach) / (d.vmax * 0.82);
      let pi = sig((tb - td) * 4.2 - 0.6) * (0.55 + 0.4 * d.e.ant + 0.1 * d.e.pos);
      if (cc >= 0.98) pi *= recv ? clamp(1 - (hyp(recv.x - tx, recv.y - ty) - hyp(d.x - tx, d.y - ty)) * -0.25, 0.25, 1) : 1;
      if (d.isGK && !this.gkCanCome(d, tx, ty)) continue;
      pi = clamp(pi, 0, 0.95);
      if (pi < 0.02) continue;
      const ix = p.x + (tx - p.x) * cc, iy = p.y + (ty - p.y) * cc;
      out.push({ d, p: keep * pi, x: ix, y: iy, t: Math.max(0.15, tb), c: cc });
      keep *= 1 - pi;
    }
    out.sort((a, b) => a.c - b.c);
    // recompute sequential probabilities in lane order
    let k2 = 1; for (const it of out) { const raw = it.p; it.p = k2 * Math.min(0.95, raw / Math.max(1e-6, 1)); k2 *= 1 - Math.min(0.95, raw); }
    return out;
  }

  /** Offside: receiver in opponent half, ahead of ball and of second-last defender at the moment of the pass. */
  /** Team-mates of the passer standing offside when the ball is played (any of them who then plays it is penalised). */
  offsideSet(p) { const out = new Set(); for (const q of this.teams[p.side].xi) if (q !== p && !q.off && !q.isGK && this.isOffside(q, p)) out.add(q); return out; }
  isOffside(recv, passer) {
    const ra = this.ax(recv);
    if (ra <= L / 2) return false;
    // judged on positions at the moment of the pass: ahead of the ball and of the second-last defender (level is onside)
    if (ra <= this.tf(recv.side, this.ball.x, this.ball.y)[0] + 0.2) return false;
    return ra > this.offLine(recv.side) + 0.25;
  }
  /** Offside line (attacker frame x) for attacking side: second-last opponent incl. GK. */
  offLine(side) {
    // cached per tick and side (positions only move once per tick)
    const ck = this._olc || (this._olc = [[-1, 0, 0, 0], [-1, 0, 0, 0]]); const c = ck[side];
    if (c[0] === this.tickN && c[1] === this.ball.x && c[2] === this.ball.y) return c[3];
    let a1 = -1e9, a2 = -1e9; // the two opponents nearest their own goal line, in our attacking frame
    for (const d of this.teams[1 - side].xi) { if (d.off) continue; const v = L - this.ax(d); if (v > a1) { a2 = a1; a1 = v; } else if (v > a2) a2 = v; }
    const v = Math.max(L / 2, a2 > -1e9 ? a2 : L / 2, this.tf(side, this.ball.x, this.ball.y)[0]);
    c[0] = this.tickN; c[1] = this.ball.x; c[2] = this.ball.y; c[3] = v; return v;
  }

  arrivePass(f) {
    const r = this.rng; const b = this.ball;
    const tgt = f.target;
    // nearest players to the ball (live positions)
    let best = null, bs = 1e9, bestO = null, bso = 1e9;
    for (const p of this.ps) {
      if (p.off) continue;
      const d = hyp(p.x - b.x, p.y - b.y);
      const sc = d - (p === tgt ? 0.6 : 0);
      if (p.side === f.by.side) { if (sc < bs) { bs = sc; best = p; } } else if (sc < bso) { bso = sc; bestO = p; }
    }
    // offside
    // offside: penalised when the offside player becomes involved (he is the one who plays the ball, and no defender gets there first)
    if (!f.offside && f.offIds && best && best !== tgt && f.offIds.has(best) && bs < 3.5 && !(bestO && bso < bs - 0.5)) {
      f.offside = { x: best.x, y: best.y, line: this.tf(best.side, this.offLine(best.side), CY)[0], margin: 0.5 }; f.target = best;
    }
    const tgt2 = f.target;
    if (f.offside && tgt2 && best === tgt2 && bs < 3.5 && !(bestO && bso < bs - 0.5)) {
      this.passEvent(f, false, null, true);
      tgt2.st.offsides++;
      const o = f.offside;
      this.emit({ type: 'offside', side: tgt2.side, by: tgt2.id, from: f.by.id, x: +o.x.toFixed(1), y: +o.y.toFixed(1), line: +o.line.toFixed(1), margin: +o.margin.toFixed(2), rx: +tgt2.x.toFixed(1), ry: +tgt2.y.toFixed(1) });
      // indirect free kick to the defending side where the offender stood when the ball was played
      this.setRestart({ type: 'fk', side: 1 - tgt2.side, x: o.x, y: o.y, ifk: true });
      return;
    }
    if (this.checkOut()) { this.passEvent(f, false, null); return; }
    // high balls: aerial duel when an opponent can challenge
    if (f.h > 2.5 && bestO && bso < 2.6) {
      const mine = best && bs < 2.6 ? best : null;
      return this.aerialDuel(f, mine, bestO);
    }
    const reachT = 1.7, reachO = 1.5;
    if (best && bs < reachT && (!bestO || bso > 0.6 || bs < bso - 0.4)) {
      // receive: first touch under pressure
      const sp = f.speed * (f.ground ? 0.55 : 0.4);
      const pr = bestO ? bso : 9;
      let pc = 0.985 - Math.max(0, sp - 8) * 0.012 * (1.3 - best.e.fir) - (f.h > 3 ? 0.06 * (1.2 - best.e.fir) : 0) - (pr < 1.5 ? 0.1 * (1.2 - best.e.fir - 0.3 * best.e.cmp) : 0);
      // (v5) first touch tells a good player from a poor one (watch review #10): centred on a 12-rated touch, a 20 rarely lets
      // it bounce off him, a 6 does so twice as often, more under a close man
      if (this.brainV) pc += (K.FTQ ?? 0.05) * (best.e.fir - 0.6) * (pr < 2 ? 1.8 : 1);
      pc = clamp(pc, 0.55, 0.995);
      if (r() < pc) { this.passEvent(f, true, best); b.x = best.x; b.y = best.y; this.setOwner(best, f.kind === 'throw' ? 'throw' : 'pass'); if (f.kind === 'pass' || f.kind === 'gk') this.keyPassCheck(f, best); return; }
      // heavy touch
      this.passEvent(f, false, null);
      const ang = r() * Math.PI * 2;
      this.looseFrom(best.x, best.y, Math.cos(ang) * 4, Math.sin(ang) * 4, 0, best); best.lockT = 0.3;
      return;
    }
    if (bestO && bso < reachO) {
      // opponent arrives first
      this.passEvent(f, false, bestO);
      if (r() < 0.75) { this.emit({ type: 'interception', side: bestO.side, by: bestO.id, from: f.by.id, x: bestO.x, y: bestO.y }); bestO.st.inter++; this.setOwner(bestO, 'inter'); }
      else this.looseFrom(b.x, b.y, (r() - 0.5) * 6, (r() - 0.5) * 6, 0, bestO);
      return;
    }
    // nobody there: ball continues rolling
    this.passEvent(f, false, null);
    const dx = f.to.x - f.from.x, dy = f.to.y - f.from.y, dn = hyp(dx, dy) || 1;
    const sp = f.ground ? f.speed * 0.4 : f.speed * 0.3;
    this.looseFrom(b.x, b.y, dx / dn * sp, dy / dn * sp, f.ground ? 0 : 2.5, f.by);
  }

  passEvent(f, ok, recv, offside = false) {
    const p = f.by; if (!p) return;
    const [fa] = this.tf(p.side, f.from.x, f.from.y), [ta] = this.tf(p.side, f.to.x, f.to.y);
    const prog = ok && ta - fa > 10 && ta > 40;
    if (ok && f.pk !== 'clear') p.st.passOk++;
    if (f.kind === 'throw') { return; }
    // press broken: a pass out of our own half that bypasses three or more of their pressing roles leaves the pressers
    // stranded upfield, so we get a short counter window into the gaps behind them
    if (ok && fa < 52 && ta - fa > 8) {
      const O = this.teams[1 - p.side]; let beaten = 0;
      for (const q of O.xi) { if (q.off || q.isGK || !q.rpO || q.rpO.legacy || q.rpO.press < 1.3) continue; const qa = L - this.tf(O.side, q.x, q.y)[0]; if (qa > fa - 3 && qa < ta) beaten++; }
      if (beaten >= 3) { p.T.counterUntil = Math.max(p.T.counterUntil, this.clock + 4); p.T.stats.pressBroken = (p.T.stats.pressBroken || 0) + 1; }
    }
    if (this.o.lite) { this.record({ type: 'pass', side: p.side, ok, kind: f.pk, prog, key: false }); return; }
    this.emit({ type: 'pass', side: p.side, by: p.id, to: recv ? recv.id : null, ok, kind: f.pk || f.kind, x: +f.from.x.toFixed(1), y: +f.from.y.toFixed(1), tx: +f.to.x.toFixed(1), ty: +f.to.y.toFixed(1), prog, off: offside || undefined });
  }

  keyPassCheck(f, recv) { this.lastPass = { by: f.by, to: recv, t: this.clock, kind: f.pk, key: false }; }

  // ───────────── shots ─────────────
  /**
   * Shoot. ctx: {header, kind:'open'|'counter'|'setpiece'|'fk'|'pen'|'corner'|'rebound', volley, assistBy}
   */
  /**
   * Chance quality of a shot by p from team-frame (ax, ay) with the nearest opponent pd metres away (deterministic: the
   * decision layer prices shots and receptions with the same model the finish uses). Returns xg (before blocks), xgRep
   * (reported, blocks included), pBlock, blockers, clearCh.
   * The distance scale is continuous: XGS inside 16 m blends into LONG by 24 m, and the bodies-in-front factor fades out
   * between 14 and 26 m (long shots are priced by blocks). The old piecewise scale made a 19 m shot worth twice a 15 m one.
   */
  shotModel(p, ax, ay, pd, ctx = {}) {
    const O = this.teams[1 - p.side];
    const d = goalDist(ax, ay);
    const header = !!ctx.header, fk = ctx.kind === 'fk';
    const ramp = clamp((d - 16) / 8, 0, 1);
    const XGS = this.kXgs; let xg = xgBase(ax, ay, header) * (header ? K.HDX ?? 1.05 : fk ? (d > 20 ? 1 : d > 16 ? XGS + (1 - XGS) * (d - 16) / 4 : XGS) : XGS + (K.LONG - XGS) * ramp);
    if (!fk && ctx.kind !== 'pen') xg *= pressureMul(pd, header);
    if (ctx.volley) xg *= 0.75;
    if (fk && d > 18) xg *= K.FKX;
    if (ctx.weak) xg *= 0.82;
    // blockers in the shooting cone
    const gx = L;
    let pBlockKeep = 1; const blockers = [];
    if (ctx.kind !== 'pen') {
      for (const dd of O.xi) {
        if (dd.off || dd.isGK) continue;
        const [bx, by] = this.tf(p.side, dd.x, dd.y);
        if (bx <= ax + 0.3) continue;
        const [s1, c1] = segDist(bx, by, ax, ay, gx, CY);
        const cone = 0.6 + (GOAL_HW * (bx - ax) / Math.max(1, gx - ax));
        if (s1 > cone + 0.5 || c1 > 1) continue;
        const near = clamp(1 - (bx - ax) / 22, 0.15, 1);
        let pb = (fk ? 0.22 : K.PB * (d > 18 ? 0.7 : 1)) * near * (0.75 + 0.25 * dd.e.pos + 0.2 * dd.e.bra) * clamp(1 - s1 / (cone + 0.5), 0.2, 1) * 1.6;
        if (dd.beaten > 0) pb *= 0.4;
        if (header) pb *= K.HBL ?? 1; // a header is met in the air over the bodies: the men in the cone rarely get in its way (3 of 10 headers were blocked)
        pb = clamp(pb, 0, 0.8); blockers.push([dd, pb]); pBlockKeep *= 1 - pb;
      }
    }
    const pBlock = 1 - pBlockKeep;
    // bodies between shooter and goal (screening, narrowed angles, hurried finish)
    if (ctx.kind !== 'pen' && !fk && !header) {
      let nb = 0;
      for (const dd of O.xi) { if (dd.off || dd.isGK) continue; const fx = L - this.ax(dd), fy = W - this.ay(dd); if (fx <= ax + 0.3 || fx - ax > 14) continue; const cone = 2.5 + GOAL_HW * (fx - ax) / Math.max(1, L - ax); const [s1, c1] = segDist(fx, fy, ax, ay, L, CY); if (s1 < cone && c1 <= 1) nb++; }
      // a free sight of goal from close and central is a real big chance (1v1, cut-back to an unmarked man)
      const big = d < 16 && Math.abs(ay - CY) < 10 ? 1 + (K.BIGB ?? 0.5) * clamp((16 - d) / 7, 0, 1) : 1;
      const dens = nb === 0 ? K.DENS * big : clamp(0.5 * Math.pow(0.88, nb) * (d < 10 ? (K.CLOSE ?? 1.1) : 1), 0.34, 1.2);
      const wD = clamp((26 - d) / 12, 0, 1); xg *= 1 - wD + wD * dens;
      // a clean chance (nobody in the cone, no defender within ~3.5 m, close and central) keeps most of its geometric value
      const clr = nb === 0 && d < 16 && Math.abs(ay - CY) < 10 ? clamp((pd - (K.CLR0 ?? 1.2)) / (K.CLRW ?? 2.3), 0, 1) * clamp((16 - d) / 6, 0, 1) : 0;
      if (clr > 0) xg *= 1 - clr + clr * (K.CLR ?? 0) / (this.kXgs * dens);
    }
    const clearCh = ctx.kind !== 'pen' && !fk && !header && d < 14 && Math.abs(ay - CY) < 9 && pBlock < 0.05;
    // keeper positioning / 1v1 / out of goal
    const gk = this.gk(O.side);
    if (!gk) xg = Math.min(0.95, xg * 2.2 + 0.25);
    else { const [kx, ky] = this.tf(p.side, gk.x, gk.y); const opt = this.gkSpot(ax, ay); xg *= 1 + clamp((hyp(kx - opt[0], ky - opt[1]) - 1.5) * 0.08, 0, 0.4); }
    if (ctx.kind === 'pen') xg = PEN_BASE;
    const xgRep = clamp(xg * (1 - pBlock * 0.85), 0.005, 0.97);
    return { d, xg, xgRep, pBlock, blockers, clearCh, gk };
  }

  /** Shooter-vs-keeper finishing factor (relative skill; ≈1 for an average pairing). */
  finishSkill(p, d, header, kind, pBlock, gk) {
    const e = p.e;
    let s = header ? 0.52 * e.hea + 0.2 * e.jum + 0.16 * e.cmp + 0.12 * e.str : d > 20 ? 0.6 * e.lon + 0.22 * e.tec + 0.18 * e.cmp : 0.58 * e.fin + 0.2 * e.cmp + 0.12 * e.tec + 0.1 * e.dec;
    if (kind === 'fk') s = 0.6 * e.fk + 0.25 * e.tec + 0.15 * e.cmp;
    if (kind === 'pen') s = 0.6 * e.pen + 0.3 * e.cmp + 0.1 * e.tec;
    if (!header && !kind && p.weakPen) s *= 1 - 0.5 * p.weakPen; // shown onto the weaker foot
    const k = gk ? (gk.emergencyGK ? 0.15 : 0.52 * gk.e.ref + 0.18 * gk.e.pos + 0.15 * (d < 12 && pBlock < 0.1 ? gk.e.one : gk.e.han) + 0.15 * gk.e.agi) : 0;
    return { s, k, sk: Math.exp(gk ? 1.15 * (s - k) + (K.SKC ?? 0.06) : 0.8) };
  }

  doShot(p, ctx = {}) {
    const r = this.rng; const T = p.T;
    const ax = this.ax(p), ay = this.ay(p);
    const header = !!ctx.header;
    const [, pd] = this.nearestOpp(p);
    const { d, xg, xgRep, pBlock, blockers, clearCh, gk } = this.shotModel(p, ax, ay, pd, ctx);
    // shooter vs keeper skill
    const e = p.e;
    const { s, k, sk } = this.finishSkill(p, d, header, ctx.kind, pBlock, gk);
    // consistency/pressure (big match) noise
    let pg = clamp(xg * sk, 0.003, ctx.kind === 'pen' ? 0.93 : 0.9);
    if (ctx.kind === 'pen') pg = clamp(PEN_BASE * Math.exp(1.0 * (s - 0.6) - 0.8 * (k - 0.6)) * (this.phase === 'pens' ? (0.93 + 0.1 * p.src.pres) : 1), 0.5, 0.93);
    // decide outcome
    let outcome, blocker = null;
    const u = r();
    if (ctx.kind !== 'pen' && u < pBlock) {
      outcome = 'blocked'; let uu = r() * pBlock; for (const [dd, pb] of blockers) { if (uu < pb) { blocker = dd; break; } uu -= pb; } blocker = blocker || blockers[0][0];
    } else {
      const pgU = ctx.kind === 'pen' ? pg : clamp(xgRep * sk, 0.003, 0.9) / Math.max(0.3, 1 - pBlock);
      if (r() < Math.min(0.95, pgU)) outcome = 'goal';
      else {
        // from close range a finisher hits the target far more often (the keeper saves, or it is blocked); a wild miss from 6 m is rare
        let pOn = header ? clamp(0.34 + (d < 8 ? 0.03 * (8 - d) : 0), 0.3, 0.5) : clamp((K.PON ?? 0.33) + 0.3 * (s - 0.6) - 0.006 * (d - 14) + (d < 12 ? 0.024 * (12 - d) + 0.33 - (K.PON ?? 0.33) : 0) + (clearCh ? 0.05 : 0), 0.18, 0.7);
        if (ctx.kind === 'fk') pOn = 0.42; if (ctx.kind === 'pen') pOn = 0.72;
        if (r() < pOn && gk) outcome = 'saved';
        else outcome = r() < (d < 20 ? 0.045 : 0.03) * (ctx.kind === 'pen' ? 1.5 : 1) ? (r() < 0.6 ? 'post' : 'bar') : 'off';
      }
    }
    const kind = ctx.kind || (this.clock - this.lastPossChange < 9 && T.counterUntil > this.clock - 3 ? 'counter' : 'open');
    const body = header ? 'head' : (p.src.foot === 'L' ? (ay < CY ? 'left' : 'left') : 'right');
    const out = !(ax > L - BOX_D && Math.abs(ay - CY) < BOX_HW);
    const assist = this.lastPass && this.lastPass.to === p && this.clock - this.lastPass.t < 7 ? this.lastPass.by : null;
    if (assist) { assist.st.keyP++; if (!this.o.lite) { /* mark */ } }
    const ev = ({ type: 'shot', side: p.side, by: p.id, x: +clamp(p.x, 0, L).toFixed(1), y: +clamp(p.y, 0, W).toFixed(1), xg: +xgRep.toFixed(3), kind, body, outcome, out, big: xgRep >= 0.3, clear: clearCh || undefined, dist: +d.toFixed(1), assist: assist ? assist.id : null, blockedBy: blocker ? blocker.id : undefined, chainT: +this.lastPossChange.toFixed(1) });
    if (assist) this.teams[p.side].stats.keyPasses++;
    p.st.shots++; p.st.xg += xgRep; if (outcome === 'goal' || outcome === 'saved') p.st.sot++;
    // flight
    const tgY = outcome === 'off' ? CY + (r() < 0.5 ? -1 : 1) * (GOAL_HW + 0.25 + r() * Math.min(4, 0.15 + 0.22 * d)) : outcome === 'post' ? CY + (r() < 0.5 ? -1 : 1) * GOAL_HW : CY + (r() - 0.5) * 2 * GOAL_HW * 0.9;
    const tgZ = outcome === 'bar' ? BAR : outcome === 'off' && r() < (d < 10 ? 0.3 : 0.45) ? BAR + 0.2 + r() * Math.min(2, 0.1 * d) : header ? r() * 1.5 : r() * 2.2;
    ev.gy = +tgY.toFixed(2); ev.gz = +tgZ.toFixed(2); // goal-mouth target (team frame y, height)
    if (gk && (outcome === 'goal' || outcome === 'saved' || ctx.kind === 'pen')) ev.dive = this.gkDive(gk, p, ev, outcome, ctx);
    let [ex, ey] = this.tf(p.side, outcome === 'saved' && gk ? L - 0.8 : L + (outcome === 'goal' ? 0.6 : outcome === 'off' ? 1.5 : 0), tgY);
    if (outcome === 'blocked') { ex = blocker.x; ey = blocker.y; } // world position (ax/ay of the blocker are in HIS team frame, mirrored from the shooter's)
    if (outcome === 'saved' && gk) { ex = gk.x * 0.4 + ex * 0.6; ey = gk.y * 0.5 + ey * 0.5; }
    const speed = header ? 14 : ctx.kind === 'pen' ? 25 : 22 + 5 * e.str + 5 * (d > 18 ? e.lon : e.fin);   // 22–32 m/s: shots are hit
    { const [gx2, gy2] = this.tf(p.side, L, ev.gy); ev.to = { x: +gx2.toFixed(2), y: +gy2.toFixed(2), z: ev.gz }; ev.speed = +speed.toFixed(1); }
    this.emit(ev); // emitted once the target, keeper dive and speed are known (live listeners get the full event)
    const Tm = Math.max(0.12, hyp(ex - this.ball.x, ey - this.ball.y) / speed);
    this.launch({ kind: 'shot', by: p, to: { x: ex, y: ey }, T: Tm, h: header ? 0.4 : clamp(tgZ * 0.6, 0, 3), zEnd: outcome === 'blocked' ? 0.5 : tgZ * 0.5, speed, target: null, res: {}, shot: ev, blocker, gk, header, sk: { s, k }, ctx });
    p.act = header ? 'header' : 'shoot'; p.actT = 0.6;
    this.lastPass = null;
  }

  /**
   * Keeper reaction for animation: dive 'stand'|'low'|'high'|'none' (beaten, no reaction) and dir -1/0/1 (team-frame y of the shot target relative to the keeper).
   * Penalties: the keeper guesses a side (good keepers read the taker more often).
   */
  gkDive(gk, p, ev, outcome, ctx) {
    const r = this.rng; const gy = ev.gy, gz = ev.gz;
    const ky = W - this.ay(gk); // keeper y in shooter's frame (keeper team frame is mirrored)
    if (ctx.kind === 'pen') {
      const tdir = Math.abs(gy - CY) < 0.9 ? 0 : Math.sign(gy - CY);
      const read = outcome === 'saved' || r() < 0.22 + 0.3 * gk.e.ant;
      const dir = read ? tdir : (r() < 0.15 ? 0 : (r() < 0.5 ? -1 : 1) * (tdir === 0 ? 1 : -tdir));
      return { dive: dir === 0 ? 'stand' : gz > 1.3 ? 'high' : 'low', dir, guess: dir === tdir };
    }
    const lat = gy - ky; const dir = Math.abs(lat) < 0.9 ? 0 : Math.sign(lat);
    if (outcome === 'goal' && (Math.abs(lat) > 2.6 || r() < 0.25)) return { dive: 'none', dir };
    return { dive: Math.abs(lat) < 0.6 && gz < 1.7 ? 'stand' : gz > 1.3 ? 'high' : 'low', dir }; // a keeper only stands for a ball straight at him (within ~0.6 m), otherwise he goes down or up
  }

  /** Where the keeper should stand for a shot from (ax, ay) in attacker frame (returns attacker-frame point). */
  gkSpot(ax, ay) { const dx = L - ax, dy = CY - ay; const dn = hyp(dx, dy) || 1; const depth = clamp(1 + dn * 0.08, 1, 4.5); return [L - dx / dn * depth, CY - dy / dn * depth]; }

  arriveShot(f) {
    const r = this.rng; const ev = f.shot; const p = f.by; const b = this.ball; const O = this.teams[1 - p.side];
    switch (ev.outcome) {
      case 'goal': return this.goal(p, ev, f);
      case 'blocked': {
        const bl = f.blocker; bl.st.blocks++;
        this.emit({ type: 'block', side: bl.side, by: bl.id, shooter: p.id, x: b.x, y: b.y });
        const [, sgn] = [0, Math.sign(b.y - CY) || 1];
        const toCorner = r() < 0.6;
        if (toCorner && r() < (K.BLKC ?? 0.5)) { this.setRestart({ type: 'corner', side: p.side, x: this.dirOf(p.side) > 0 ? L : 0, y: b.y < CY ? 0 : W }); return; }
        // rebound velocity: back out toward the shooter (a direction, so only the sign flips with the attacking end)
        const ds = this.dirOf(p.side), dx = ds * (-4 - r() * 10), dy = (r() - 0.5) * 14 + sgn * 2;
        const dirx = ds * (toCorner ? 1 : -1);
        this.looseFrom(b.x, b.y, toCorner ? dirx * 9 : dx * 0.6, toCorner ? (r() - 0.5) * 8 : dy * 0.4, toCorner ? 2 : r() * 3, bl);
        return;
      }
      case 'saved': {
        const gk = f.gk && !f.gk.off ? f.gk : this.gk(O.side);
        if (!gk) { this.looseFrom(b.x, b.y, 0, 0, 0, p); return; }
        gk.st.saves++;
        const power = f.speed; const d = ev.dist;
        const hold = clamp(0.28 + 0.5 * gk.e.han + (d > 18 ? 0.22 : 0) - (power - 22) * 0.012 - (f.header ? -0.1 : 0) - ev.xg * 0.35, 0.15, 0.93);
        const dv = ev.dive || { dive: 'stand', dir: 0 };
        const smother = ev.kind !== 'pen' && !f.header && d < 9 && hyp(gk.x - b.x, gk.y - b.y) < 3.5;
        const held = r() < (smother ? Math.min(0.95, hold + 0.25) : ev.kind === 'pen' ? hold * 0.35 : dv.dive === 'high' ? hold * 0.75 : hold);
        const save = { dive: smother ? 'smother' : dv.dive, dir: dv.dir, gy: ev.gy, gz: ev.gz, pen: ev.kind === 'pen' || undefined, header: f.header || undefined };
        gk.act = held ? (smother ? 'smother' : 'catch') : 'dive'; gk.actT = 0.8;
        if (held) {
          this.emit({ type: 'save', side: gk.side, by: gk.id, shooter: p.id, held: true, k: smother ? 'smother' : ev.kind === 'pen' ? 'penalty' : 'catch', xg: ev.xg, ...save });
          b.x = gk.x; b.y = gk.y; this.setOwner(gk, 'gk'); b.held = true; gk.decT = (2.5 + r() * 3 * this.wasteMul(gk.T)) * gk.T.P.gkHold; this.gkRelease(gk.T); return;
        }
        // parry: wide for a corner, or a rebound (good keepers push it wide)
        const corner = r() < (ev.gz > 1.9 ? 0.6 : 0.38) + 0.2 * gk.e.han;
        const pk = ev.kind === 'pen' ? 'penalty' : smother ? 'parry' : corner ? (ev.gz > 1.9 ? 'tip' : 'parry') : (f.header || r() < 0.1) && ev.gz > 1.6 ? 'punch' : 'parry';
        this.emit({ type: 'save', side: gk.side, by: gk.id, shooter: p.id, held: false, k: pk, to: corner ? 'corner' : 'rebound', xg: ev.xg, ...save });
        if (corner) {
          // the ball visibly comes off the glove: tipped over the bar, or pushed round the post; it goes out and the corner follows
          const endX = this.dirOf(p.side) > 0 ? L : 0, sx = endX > 0 ? 1 : -1, dx = Math.max(0.3, Math.abs(endX - b.x) + 0.8);
          const sgn = b.y < CY ? -1 : 1;
          if (ev.gz > 1.7) { const T = 0.32; this.looseFrom(b.x, b.y, sx * dx / T, sgn * (1 + r() * 2), 7.5, gk); }
          else { const need = GOAL_HW + 1.8 - Math.abs(b.y - CY); const T = clamp(need / 11, 0.12, 0.6); this.looseFrom(b.x, b.y, sx * dx / T, sgn * need / T, 1.2 + r() * 1.5, gk); }
          gk.lockT = 0.9; return;
        }
        const [rx, ry] = this.tf(p.side, -1, 0); void rx; void ry;
        const ang = (r() - 0.5) * 2.4; const dirx = -this.dirOf(p.side);
        const sp = 5 + r() * 6 * (1.2 - gk.e.han);
        this.looseFrom(b.x + dirx * 0.8, b.y, dirx * Math.cos(ang) * sp, Math.sin(ang) * sp + (b.y < CY ? -2 : 2), r() * 2, gk);
        return;
      }
      case 'post': case 'bar': {
        this.emit({ type: 'woodwork', side: p.side, by: p.id, k: ev.outcome, x: b.x, y: b.y });
        const dirx = -this.dirOf(p.side);
        this.looseFrom(b.x + dirx * 0.3, b.y, dirx * (4 + r() * 8), (r() - 0.5) * 10, ev.outcome === 'bar' ? 3 : 0.5, p);
        return;
      }
      default: {
        this.emit({ type: 'miss', side: p.side, by: p.id, k: b.z > BAR ? 'high' : 'wide' });
        this.setRestart({ type: 'gk', side: O.side, x: this.dirOf(p.side) > 0 ? L : 0, y: CY });
      }
    }
  }

  goal(p, ev, f) {
    const side = ev.og ? 1 - p.side : p.side;
    this.score[side]++;
    const T = this.teams[side];
    p.st.goals += ev.og ? 0 : 1;
    let assist = null;
    if (ev.assist) { assist = this.findP(ev.assist); if (assist) assist.st.assists++; }
    const err = this.errFlag && this.clock - this.errFlag.t < 15 && this.errFlag.side !== side;
    const g = this.emit({ type: 'goal', side, by: p.id, assist: ev.assist, x: ev.x, y: ev.y, xg: ev.xg, body: ev.body, kind: ev.kind, out: ev.out, og: !!ev.og, pen: ev.kind === 'pen', chain: this.chain.slice(-8), chainT: +this.lastPossChange.toFixed(1), score: [...this.score], err: err ? this.errFlag.by : undefined, net: { y: +this.ball.y.toFixed(2), z: +this.ball.z.toFixed(2) }, gk: ev.dive, gkId: f && f.gk ? f.gk.id : undefined });
    if (err) this.errFlag = null;
    void g; void f; void T;
    this.addAcc += 40;
    for (const pl of this.teams[1 - side].xi) if (!pl.off) pl.st.conceded++;
    this.restartAfterGoal = true;
    this.setRestart({ type: 'ko', side: 1 - side, afterGoal: true });
  }

  findP(id) { for (const T of this.teams) { for (const p of T.xi) if (p.id === id) return p; for (const p of T.bench) if (p.id === id) return p; } return null; }

  // ───────────── crosses & aerial duels ─────────────
  doCross(p, tgt) {
    const r = this.rng;
    const q = 0.55 * p.e.cro + 0.25 * p.e.tec + 0.2 * p.e.dec;
    const press = this.pressureOn(p);
    // blocked at source
    const [o, od] = this.nearestOpp(p);
    if (o && od < 1.8 && r() < 0.36 * (1.2 - q)) {
      this.emit({ type: 'cross', side: p.side, by: p.id, ok: false, kind: tgt.kind, blocked: true, x: p.x, y: p.y });
      o.st.blocks++;
      const dirx = this.dirOf(p.side);
      if (r() < 0.75) { this.setRestart({ type: 'corner', side: p.side, x: dirx > 0 ? L : 0, y: p.y < CY ? 0 : W }); return; }
      this.looseFrom(p.x, p.y, -dirx * (2 + r() * 6), (CY - p.y) * 0.15, r() * 3, o); return;
    }
    const whip = tgt.kind === 'whip';
    const d0 = hyp(tgt.x - p.x, tgt.y - p.y);
    // early crosses from deep travel further: accuracy falls with distance beyond ~24 m; whipped crosses are harder to place
    let sd = (tgt.kind === 'low' ? 1.4 : 2.0) * (1.5 - q) * (press < 2 ? 1.3 : 1) * p.T.P.passErr * (1 - (tgt.bonus || 0)) * (1 + Math.max(0, d0 - 24) * 0.025) * (whip ? 1.15 : 1) * (1 + (p.weakPen || 0));
    if (tgt.sd != null) { sd = tgt.sd; if (r() < tgt.mis) sd *= 3; } // v2 set piece: spread from the taker's delivery, now and then a mis-hit
    let tx = tgt.x + r.gauss() * sd, ty = tgt.y + r.gauss() * sd * 1.2;
    const d = hyp(tx - p.x, ty - p.y);
    const low = tgt.kind === 'low' || tgt.kind === 'cutback';
    const speed = low ? 17 : whip ? 24 : 19;
    const Tm = low ? d / speed + 0.15 : whip ? 0.3 + d / speed : 0.55 + d / speed * 1.1;
    const offIds = tgt.sp === 'corner' || !this.kOffX ? null : this.offsideSet(p);
    const h = low ? 0 : tgt.h != null ? tgt.h : whip ? clamp(1.8 + d * 0.06, 2.2, 3.6) : clamp(2.5 + d * 0.12, 3, 7);
    const Tf = tgt.h != null && !low ? Tm * (tgt.h > 4 ? 1.12 : 0.92) : Tm;   // floated: hangs longer; driven: quicker
    this.launch({ kind: 'cross', ck: tgt.kind, offIds, by: p, to: { x: tx, y: ty }, T: Tf, h, ground: low, speed, target: tgt.to || null, res: {}, sp: tgt.sp, q, curve: tgt.curve || 0, zone: tgt.zone, spr: tgt.runs || tgt.marks ? { runs: tgt.runs, marks: tgt.marks, zones: tgt.zones } : null });
    p.st.crosses++;
    this.lastPass = { by: p, to: null, t: this.clock, kind: 'cross' };
  }

  /** Aerial jump reach score. */
  aerialScore(p) { return 0.32 * p.e.jum + 0.28 * p.e.hea + 0.16 * p.e.str + 0.1 * p.e.bra + 0.14 * clamp((p.src.height - 165) / 40, 0, 1) + (p.rp.aerial || 0) * 0.04; }

  arriveCross(f) {
    const r = this.rng; const b = this.ball; const att = f.by.side;
    const low = f.ground;
    // keeper claim: landing inside the 6-yard-ish zone in front of his goal
    const gk = this.gk(1 - att);
    const [lx, ly] = this.tf(att, b.x, b.y);
    if (gk && !gk.emergencyGK && lx > L - 7.5 && Math.abs(ly - CY) < 10) {
      const gd = hyp(gk.x - b.x, gk.y - b.y), gd0 = f.gkd0 ?? gd; // the claim odds use where he started (he has run toward the ball since)
      // (v5) the keeper came off his line for it during the flight (brain.js gkPos): his own six-yard box is his — he claims or
      // punches most of what drops there (a near-post header off a keeper rooted to his line: watch review #5)
      const claimP = this.brainV ? (gd > 4.2 ? 0 : 1) * clamp((low ? 0.62 : f.ck === 'whip' ? 0.4 : 0.52) + 0.3 * gk.e.cmd + 0.2 * gk.e.aer - gd0 * 0.025 - 0.08 * this.crowdedNear(b.x, b.y, att, 2.5), 0.1, 0.92)
        : (gd > 3.2 ? 0 : 1) * clamp((low ? 0.55 : f.ck === 'whip' ? 0.22 : 0.38) + 0.35 * gk.e.cmd + 0.25 * gk.e.aer - gd0 * 0.06 - 0.12 * this.crowdedNear(b.x, b.y, att, 2.5), 0.05, 0.92);
      if (r() < claimP) {
        const catchP = low ? 0.9 : 0.45 + 0.45 * gk.e.han;
        this.emit({ type: 'cross', side: att, by: f.by.id, ok: false, kind: f.ck, x: f.from.x, y: f.from.y, tx: b.x, ty: b.y });
        if (r() < catchP) { this.emit({ type: 'keeper', side: gk.side, by: gk.id, k: 'claim' }); if (gd > 1.2) { const k = Math.min(gd - 1.2, 0.5) / gd; /* the keeper reaches for it (arm + step), no 2 m jump in a tenth of a second */ gk.x += (b.x - gk.x) * k; gk.y += (b.y - gk.y) * k; } b.x = gk.x; b.y = gk.y; this.setOwner(gk, 'gk'); b.held = true; gk.decT = (2 + r() * 2.5 * this.wasteMul(gk.T)) * gk.T.P.gkHold; this.gkRelease(gk.T); return; }
        this.emit({ type: 'keeper', side: gk.side, by: gk.id, k: 'punch' });
        const dirx = -this.dirOf(att);
        this.looseFrom(b.x, b.y, dirx * (8 + r() * 8), (r() - 0.5) * 12, 4, gk); return;
      }
    }
    // contest: players within reach of the landing point (defenders' edge 0.15 → 0.23 since the visual pass sends 2–4 attackers
    // at every cross: more contests, so the defender who is already there and facing the ball keeps a little more of them)
    const cand = [];
    for (const p of this.ps) {
      if (p.off || p.isGK) continue;
      const d = hyp(p.x - b.x, p.y - b.y);
      if (d > (low ? 2.2 : 3.2)) continue;
      const sc = (low ? 0.5 * p.e.acc + 0.3 * p.e.ant + 0.2 * p.e.otb : this.aerialScore(p)) * 1.2 - d * 0.22 + (p.side === att ? (0.12 * p.e.otb + (p === f.target ? 0.04 : 0)) : (K.CDEF ?? 0.23) + 0.12 * p.e.mar + 0.08 * p.e.pos + (f.spr ? K.SPDEF ?? 0 : 0)) + r() * 0.35;
      cand.push([p, sc]);
    }
    if (!cand.length) {
      this.emit({ type: 'cross', side: att, by: f.by.id, ok: false, kind: f.ck, x: f.from.x, y: f.from.y, tx: b.x, ty: b.y });
      const dx = f.to.x - f.from.x, dy = f.to.y - f.from.y, dn = hyp(dx, dy) || 1;
      this.looseFrom(b.x, b.y, dx / dn * 5, dy / dn * 5, low ? 0 : 1.5, f.by); return;
    }
    cand.sort((a, c) => c[1] - a[1]);
    const [w] = cand[0];
    const rival = cand.find((c) => c[0].side !== w.side);
    if (!low && rival) { this.emit({ type: 'aerial', side: w.side, by: w.id, vs: rival[0].id, won: true, x: b.x, y: b.y }); w.st.aerialW++; rival[0].st.aerialL++; }
    const okCross = w.side === att;
    this.emit({ type: 'cross', side: att, by: f.by.id, ok: okCross, kind: f.ck, to: okCross ? w.id : null, x: +f.from.x.toFixed(1), y: +f.from.y.toFixed(1), tx: +b.x.toFixed(1), ty: +b.y.toFixed(1) });
    if (okCross) f.by.st.crossOk++;
    if (w.side === att && f.offIds && f.offIds.has(w)) {
      // the man who won it was offside when the cross was hit: free kick to the defence
      w.st.offsides++;
      this.emit({ type: 'offside', side: att, by: w.id, from: f.by.id, x: +w.x.toFixed(1), y: +w.y.toFixed(1), line: +this.tf(att, this.offLine(att), CY)[0].toFixed(1), margin: 0.5, rx: +w.x.toFixed(1), ry: +w.y.toFixed(1) });
      this.setRestart({ type: 'fk', side: 1 - att, x: w.x, y: w.y, ifk: true }); return;
    }
    if (w.side === att) {
      this.lastPass = { by: f.by, to: w, t: this.clock, kind: 'cross' };
      if (f.by !== w) this.chain.push(w.id);
      const wa = this.ax(w), wy = this.ay(w);
      const d = goalDist(wa, wy);
      const contested = rival ? clamp(1 - (cand[0][1] - rival[1]) * 2.5, 0, 1) : 0;
      // a man who wins a high ball in front of goal goes for goal about half the time (HSH + heading); otherwise he knocks it
      // down or flicks it on (every won cross was a header at goal: ~10 headers a match where real football has ~4–5)
      if (d < (low ? 18 : 13.5) && Math.abs(wy - CY) < 14 && (low || r() < (K.HSH ?? 0.72) + 0.25 * w.e.hea)) {
        b.x = w.x; b.y = w.y;
        this.doShotFrom(w, { header: !low, kind: f.sp || 'open', weak: contested > 0.6, volley: false, contested });
        return;
      }
      // knock-down / flick to a teammate or control
      if (low || r() < 0.4) { b.x = w.x; b.y = w.y; this.setOwner(w, 'pass'); return; }
      this.emit({ type: 'header', side: w.side, by: w.id, k: 'flick' });
      // a flick-on goes on (towards goal, or across it) for someone else: the man who flicked it does not run onto his own
      // header (2.8 of the 4.2 loose balls attackers picked up in front of goal a match were their own flick, a control in disguise)
      const ang = Math.atan2(0, this.dirOf(att)) + (r() - 0.5) * 3;
      w.lockT = Math.max(w.lockT, K.FLK ?? 0.7);
      this.looseFrom(b.x, b.y, Math.cos(ang) * 6, Math.sin(ang) * 6, 1.5, w); return;
    }
    // defender clears
    w.st.clear++;
    this.emit({ type: 'clearance', side: w.side, by: w.id, head: !low, x: b.x, y: b.y });
    const dirx = this.dirOf(w.side);
    const quality = 0.5 * (low ? w.e.tec : w.e.hea) + 0.5 * w.e.str;
    if (r() < (K.SLICE ?? 0.36) * (1.2 - quality) * (f.spr ? K.SPSL ?? 1 : 1)) { // sliced behind for a corner (a set defence facing a v2 set piece: SPSL of it)
      this.setRestart({ type: 'corner', side: att, x: this.dirOf(att) > 0 ? L : 0, y: b.y < CY ? 0 : W }); return;
    }
    const sp = 9 + quality * 12;
    const ang = (r() - 0.5) * 1.6;
    this.looseFrom(b.x, b.y, dirx * Math.cos(ang) * sp, Math.sin(ang) * sp + (b.y < CY ? -3 : 3), low ? 1 : 5, w);
  }

  /** Open-play aerial duel at the landing point of a long ball. */
  aerialDuel(f, att, def) {
    const r = this.rng; const b = this.ball;
    if (!att) { // uncontested defensive header: clear it
      this.passEvent(f, false, def); def.st.clear++; def.st.aerialW++;
      this.emit({ type: 'header', side: def.side, by: def.id, k: 'clear', x: b.x, y: b.y });
      const dir = this.dirOf(def.side), ang = (r() - 0.5) * 2.2, sp = 8 + 8 * def.e.hea;
      this.looseFrom(b.x, b.y, dir * Math.cos(ang) * sp, Math.sin(ang) * sp, 3 + r() * 3, def); return;
    }
    // pushing in the air
    if (r() < 0.037 * this.refStrict) { const [fo, vi] = r() < 0.55 ? [def, att] : [att, def]; this.passEvent(f, false, null); this.foul(fo, vi, { aerial: true }); return; }
    const sa = this.aerialScore(att) + r() * 0.45 + (att === f.target ? 0.03 : 0), sd = this.aerialScore(def) + r() * 0.45 + 0.05;
    const w = sa > sd ? att : def, l = w === att ? def : att;
    w.st.aerialW++; l.st.aerialL++;
    this.emit({ type: 'aerial', side: w.side, by: w.id, vs: l.id, won: true, x: b.x, y: b.y });
    this.passEvent(f, w === att && r() < 0.5, w === att ? w : def);
    // headed on: to a team-mate's area or away
    const dir = this.dirOf(w.side); const ang = (r() - 0.5) * 2.6; const sp = 5 + 7 * w.e.hea * r();
    if (w === att && r() < 0.42) { this.setOwner(w, 'pass'); return; } // chest/head down and keep it
    this.looseFrom(b.x, b.y, dir * Math.cos(ang) * sp, Math.sin(ang) * sp, 1.5 + r() * 2.5, w);
  }

  crowdedNear(x, y, side, rad) { let n = 0; for (const p of this.ps) if (!p.off && hyp(p.x - x, p.y - y) < rad) n++; return n; }

  /** Shot helper for headers/volleys after crosses or set pieces. */
  doShotFrom(p, ctx) {
    if (ctx.contested) ctx.weak = ctx.contested > 0.5;
    this.doShot(p, ctx);
  }

  /** Keeper with the ball in hands: a quick release launches a counter (opponents still out of shape); a slow one resets the team. */
  gkRelease(T) {
    if (T.P.gkSpeed === 'quick') T.counterUntil = this.clock + 7;
    else if (T.P.gkSpeed === 'slow') T.counterUntil = 0;
  }

  // ───────────── goalkeeper distribution ─────────────
  gkDistribute(gk) {
    this.ball.held = false; this.gkHands = true;
    decide(this, gk, { gkHands: true });
    this.gkHands = false;
  }

  // ───────────── restarts ─────────────
  setRestart(r) {
    const b = this.ball;
    // v2: the ball is not moved to the spot. It keeps its speed (it rolls on over the line and is fetched: deadBall)
    const vx0 = (b.x - (this.pbx ?? b.x)) / DT, vy0 = (b.y - (this.pby ?? b.y)) / DT, vz0 = (b.z - (this.pbz ?? b.z)) / DT;
    b.owner = null; b.flight = null; b.held = false; b.vx = b.vy = b.vz = 0; if (this.v1) b.z = 0;
    this.phase = 'dead';
    if (r.type === 'pen') { const [x, y] = this.tf(r.side, L - 11, CY); r.x = x; r.y = y; }
    if (r.type === 'ko') { r.x = L / 2; r.y = CY; }
    if (r.type === 'gk') { const [x, y] = this.tf(r.side, 5.5, CY + (this.rng() < 0.5 ? -5 : 5)); r.x = x; r.y = y; }
    if (r.type === 'corner') { r.x = r.x < L / 2 ? 0.3 : L - 0.3; r.y = r.y < CY ? 0.3 : W - 0.3; }
    if (r.type === 'throw') { r.y = r.y < CY ? 0 : W; }
    if (r.type === 'fk') { r.x = clamp(r.x, 0.5, L - 0.5); r.y = clamp(r.y, 0.5, W - 0.5);
      // free kicks inside own six-yard area move to its edge; attacking IFKs inside the box move out
      const [ax, ay] = this.tf(r.side, r.x, r.y); let nx = ax, ny = ay;
      if (ax < 5.5 && Math.abs(ay - CY) < 9.2) nx = 5.5; if (ax > L - BOX_D && Math.abs(ay - CY) < BOX_HW) nx = L - BOX_D - 0.5;
      [r.x, r.y] = this.tf(r.side, nx, ny);
    }
    if (this.v1) { b.x = r.x; b.y = r.y; } else this.ballOut(r, vx0, vy0, vz0);
    const T = this.teams[r.side];
    planRestart(this, r);
    const [rax] = this.tf(r.side, r.x, r.y);
    const { tm, base } = restartTime(r.type, rax, this.rng(), r.afterGoal, this.wasteMul(T), this.chaseMul(T, rax), !!r.direct);
    // pending forced substitutions are made during the stoppage
    r.stop = this.stopT || 0; r.timer = tm + r.stop; r.t0 = this.clock; this.stopT = 0; // r.stop: natural stoppage (treatment, booking, player down) before the restart itself
    this.addAcc += Math.max(0, tm - base) * 0.6 + (r.type === 'gk' || r.type === 'throw' ? 0 : 3);
    this.restart = r;
    if (r.type === 'corner') this.emit({ type: 'corner', side: r.side, x: r.x, y: r.y, taker: r.taker?.id });
    else if (r.type === 'throw') this.emit({ type: 'throwin', side: r.side, x: r.x, y: r.y, taker: r.taker?.id });
    else if (r.type === 'gk') this.emit({ type: 'goalkick', side: r.side });
    else if (r.type === 'fk') this.emit({ type: 'freekick', side: r.side, x: r.x, y: r.y, kind: r.direct ? 'direct' : 'indirect', taker: r.taker?.id });
    aiManage(this, false, true);
  }

  kickoff(side, start) {
    this.setRestart({ type: 'ko', side, afterGoal: !start });
    this.phase = 'dead';
    if (start) { for (const p of this.ps) { p.x = p.tx; p.y = p.ty; p.vx = p.vy = 0; } this.emit({ type: 'kickoff', side, period: this.period }); }
  }

  deadTick() {
    const r = this.restart; if (!r) { this.phase = 'play'; return; }
    if (this.v1) { this.deadTick1(r); return; }
    // restart state machine (v2): the ball rolls out → lies → is fetched (carried by the taker or tossed back to the spot)
    // → set; the players walk to their marks meanwhile; the taker takes it once the ball is set, he is at it and the
    // dead-ball time (RESTART_T) is up. Nobody is moved by hand: a taker who cannot get there in time is replaced.
    this.deadBall(r);
    if (this.tickN % 5 === 0) { this.ctx[0] = teamContext(this, 0); this.ctx[1] = teamContext(this, 1); offBallTargets(this); applyRestartTargets(this, r, false); }
    let tk = r.taker && !r.taker.off ? r.taker : null;
    if (tk) this.takerTarget(r, tk);
    const near = tk && hyp(tk.x - tk.tx, tk.y - tk.ty) < 1.2;
    setPieceDead(this, r, r.bst === 'set' && near && r.timer < 1.0);
    this.movePlayers();
    r.timer -= DT;
    let ready = r.bst === 'set' && (!tk || hyp(tk.x - tk.tx, tk.y - tk.ty) < 1.2);
    if (ready && r.type === 'gk' && r.timer <= 0 && r.timer > -4) ready = this.ps.every((p) => p.off || p.side !== r.side || p.isGK || hyp(p.tx - r.x, p.ty - r.y) > 26 || hyp(p.x - p.tx, p.y - p.ty) < 4);
    if (r.timer <= 0 && ready) { if (tk) tk.face = Math.atan2(r.y - tk.y, r.x - tk.x); this.executeRestart(r); return; }
    // late: every 4 s past the time the nearest team-mate to the ball takes over (keepers keep their goal kicks; penalties wait)
    if (r.timer <= -4 && r.bst === 'set' && r.type !== 'pen' && r.type !== 'gk' && this.clock - (r.reT ?? -9) >= 4) {
      r.reT = this.clock; const T = this.teams[r.side]; let best = null, bd = 1e9;
      for (const q of T.xi) { if (q.off || q.isGK) continue; const d = hyp(q.x - r.tpos[0], q.y - r.tpos[1]); if (d < bd) { bd = d; best = q; } }
      if (best && best !== tk && (!tk || bd + 3 < hyp(tk.x - r.tpos[0], tk.y - r.tpos[1]))) { r.taker = best; this.emit({ type: 'taker', side: r.side, by: best.id }); }
    }
  }

  /** The taker's job while the ball is dead: fetch it (v2 'pick'), then stand behind the spot. */
  takerTarget(r, tk) {
    const b = this.ball;
    if (r.bst === 'pick') { tk.tx = clamp(b.x, -1.4, L + 1.4); tk.ty = clamp(b.y, -1.4, W + 1.4); tk.urg = hyp(tk.x - tk.tx, tk.y - tk.ty) > 6 ? 0.9 : 0.6; return; }
    tk.tx = r.tpos ? r.tpos[0] : r.x; tk.ty = r.tpos ? r.tpos[1] : r.y; tk.urg = hyp(tk.x - tk.tx, tk.y - tk.ty) > 8 ? 1 : 0.8;
  }

  /**
   * v2: the ball as it goes dead (setRestart). It keeps its speed: over a line it rolls on to the boards; a restart given
   * with the ball still on the pitch (a block, a parry or a sliced clearance behind, a throw-in from a tackle on the line)
   * runs out over the line near where it is first; after a goal it stays in the net; at a period's kick-off it is on the spot.
   */
  ballOut(r, vx, vy, vz) {
    const b = this.ball; const sp = hyp(vx, vy); if (sp > 30) { vx *= 30 / sp; vy *= 30 / sp; }
    r.bst = 'roll'; r.bT = this.clock + (r.type === 'fk' || r.type === 'pen' ? 0.5 : r.type === 'throw' ? 0.9 : 1.2);
    if (r.type === 'ko' && !r.afterGoal) { b.x = r.x; b.y = r.y; b.z = 0; r.bst = 'set'; return; }
    if (r.afterGoal) { r.bst = 'rest'; r.bT = this.clock + 6; b.z = Math.min(b.z, 0.3); return; }   // in the net through the celebrations
    const inside = r.type === 'throw' ? b.y >= 0 && b.y <= W : (r.type === 'corner' || r.type === 'gk') && b.x >= 0 && b.x <= L;
    if (inside) { // send it over the line: 1.5 m past it at the end of the roll (friction OUT_K, OUT_ROLL s)
      let ex, ey;
      if (r.type === 'throw') { ex = b.x + (r.x - b.x) * 0.5; ey = r.y < CY ? -1.5 : W + 1.5; }
      else { ex = r.x < L / 2 ? -1.5 : L + 1.5; ey = b.y + ((r.type === 'corner' ? r.y : CY) - b.y) * 0.35; }
      const dist = hyp(ex - b.x, ey - b.y);
      if (dist <= 10) { const f = (1 - Math.exp(-OUT_K * 1.2)) / OUT_K; vx = (ex - b.x) / f; vy = (ey - b.y) / f; vz = 0; b.z = Math.max(b.z, 0.6); r.bT = this.clock + 1.2; }
      else { const ta = Math.max(0.7, dist / 25); vx = (ex - b.x) / ta; vy = (ey - b.y) / ta; vz = 4.9 * ta - b.z / ta; r.bT = this.clock + ta + 0.5; } // a big deflection: in the air over the line
    }
    b.vx = vx; b.vy = vy; b.vz = vz;
  }

  /** v2 dead-ball ball: roll → rest → pick/carry/place (by the taker) or toss (back to the spot) → set. No jumps. */
  deadBall(r) {
    const b = this.ball, now = this.clock;
    switch (r.bst) {
      case 'roll': {
        if (b.z > 0 || b.vz > 0) { b.vz -= 9.81 * DT; b.z += b.vz * DT; if (b.z <= 0) { b.z = 0; if (b.vz < -2) { b.vz = -b.vz * 0.42; b.vx *= 0.8; b.vy *= 0.8; } else b.vz = 0; } }
        else { const k = 1 - OUT_K * DT; b.vx *= k; b.vy *= k; }
        // the boards stop a ball that reaches them; one already beyond them (flew over the hoardings) lands where it lands
        const inX = b.x >= -BOARD[0] && b.x <= L + BOARD[0], inY = b.y >= -BOARD[1] && b.y <= W + BOARD[1];
        b.x += b.vx * DT; b.y += b.vy * DT;
        if (inX && (b.x < -BOARD[0] || b.x > L + BOARD[0])) { b.x = clamp(b.x, -BOARD[0], L + BOARD[0]); b.vx = -b.vx * 0.2; b.vy *= 0.5; }
        if (inY && (b.y < -BOARD[1] || b.y > W + BOARD[1])) { b.y = clamp(b.y, -BOARD[1], W + BOARD[1]); b.vy = -b.vy * 0.2; b.vx *= 0.5; }
        if ((now >= r.bT && b.z < 0.05) || now >= r.bT + 1.5 || (b.z === 0 && hyp(b.vx, b.vy) < 0.3)) { r.bst = 'rest'; r.bT = now + 0.3; b.vx = b.vy = b.vz = 0; b.z = 0; }
        return;
      }
      case 'rest': {
        if (now < r.bT) return;
        const d = hyp(b.x - r.x, b.y - r.y), tk = r.taker && !r.taker.off ? r.taker : null;
        if (d < 0.25) { r.bst = 'set'; b.x = r.x; b.y = r.y; b.z = 0; return; }
        const reach = b.x > -1.3 && b.x < L + 1.3 && b.y > -1.3 && b.y < W + 1.3;
        if (tk && reach && d < 9 && (r.type === 'throw' || r.type === 'fk' || r.type === 'pen') && hyp(tk.x - b.x, tk.y - b.y) < (r.type === 'throw' ? 7 : 12)) { r.bst = 'pick'; r.bT = now + 5; return; }
        r.bst = 'toss'; r.toss = { x0: b.x, y0: b.y, z0: b.z, t0: now, T: clamp(0.45 + d / 13, 0.5, 3.4), h: clamp(d * 0.08, 0.2, 4.5) };
        return;
      }
      case 'pick': {
        const tk = r.taker && !r.taker.off ? r.taker : null;
        if (!tk || now > r.bT) { r.bst = 'rest'; r.bT = now; r.taker = tk; if (!tk) return; const d = hyp(b.x - r.x, b.y - r.y); r.bst = 'toss'; r.toss = { x0: b.x, y0: b.y, z0: b.z, t0: now, T: clamp(0.45 + d / 13, 0.5, 3.4), h: clamp(d * 0.08, 0.2, 4.5) }; return; }
        if (hyp(tk.x - b.x, tk.y - b.y) < 0.8) r.bst = 'carry';
        return;
      }
      case 'carry': { // in his hands to the spot, then put down on it
        const tk = r.taker && !r.taker.off ? r.taker : null;
        if (!tk) { r.bst = 'place'; return; }
        const nx = tk.x + Math.cos(tk.face) * 0.35, ny = tk.y + Math.sin(tk.face) * 0.35;
        const dx = nx - b.x, dy = ny - b.y, dn = hyp(dx, dy), cap = 1.0; const k = dn > cap ? cap / dn : 1;
        b.x += dx * k; b.y += dy * k; b.z += (1.0 - b.z) * 0.5;
        if (hyp(tk.x - (r.tpos ? r.tpos[0] : r.x), tk.y - (r.tpos ? r.tpos[1] : r.y)) < 1.0 || hyp(b.x - r.x, b.y - r.y) < 0.6) r.bst = 'place';
        return;
      }
      case 'place': {
        const dx = r.x - b.x, dy = r.y - b.y, dn = hyp(dx, dy), k = dn > 0.6 ? 0.6 / dn : 1;
        b.x += dx * k; b.y += dy * k; b.z = Math.max(0, b.z - 0.35);
        if (dn <= 0.6 && b.z <= 0) { r.bst = 'set'; b.x = r.x; b.y = r.y; b.z = 0; }
        return;
      }
      case 'toss': { // a ball boy / team-mate rolls or throws it back to the spot
        const t = r.toss, u = Math.min(1, (now - t.t0) / t.T);
        b.x = t.x0 + (r.x - t.x0) * u; b.y = t.y0 + (r.y - t.y0) * u; b.z = 4 * t.h * u * (1 - u) + (t.z0 || 0) * (1 - u);
        if (u >= 1) { r.bst = 'set'; b.x = r.x; b.y = r.y; b.z = 0; }
        return;
      }
      default: b.x = r.x; b.y = r.y; b.z = 0;
    }
  }

  /** Engine v1 dead ball (saved matches only): ball pinned to the spot, the taker put on it after 6 s. */
  deadTick1(r) {
    const b = this.ball; b.x = r.x; b.y = r.y; b.z = 0;
    if (this.tickN % 5 === 0) { this.ctx[0] = teamContext(this, 0); this.ctx[1] = teamContext(this, 1); offBallTargets(this); applyRestartTargets(this, r, false); }
    this.movePlayers();
    r.timer -= DT;
    const tk = r.taker;
    if (tk && !tk.off) { tk.tx = r.tpos ? r.tpos[0] : r.x; tk.ty = r.tpos ? r.tpos[1] : r.y; tk.urg = hyp(tk.x - tk.tx, tk.y - tk.ty) > 8 ? 1 : 0.8; }
    let ready = !tk || tk.off || hyp(tk.x - tk.tx, tk.y - tk.ty) < 1.2;
    // goal kick: the keeper waits (a few seconds at most) for the players taking short positions near him
    if (ready && r.type === 'gk' && r.timer <= 0 && r.timer > -4) ready = this.ps.every((p) => p.off || p.side !== r.side || p.isGK || hyp(p.tx - r.x, p.ty - r.y) > 26 || hyp(p.x - p.tx, p.y - p.ty) < 4);
    if (r.timer <= 0 && (ready || r.timer < -6)) {
      if (tk && !tk.off && !ready) { tk.x = tk.tx; tk.y = tk.ty; }
      this.executeRestart(r);
    }
  }

  executeRestart(r) {
    const tk = r.taker && !r.taker.off ? r.taker : pickTaker(this, r);
    this.restartDone = { type: r.type, t: this.clock };
    this.restart = null; this.phase = 'play';
    this.state.restart = null;
    for (const T of this.teams) T.inWindow = false;
    const b = this.ball; b.x = r.x; b.y = r.y;
    this.setOwner(tk, 'restart');
    if (r.type === 'ko' && r.afterGoal) this.errFlag = null;
    switch (r.type) {
      case 'pen': { this.lastPass = null; this.doShot(tk, { kind: 'pen' }); return; }
      case 'corner': { const tgt = cornerRoutine(this, r, tk); if (tgt.short) decide(this, tk, { restart: r, short: true }); else this.doCross(tk, tgt); return; }
      case 'fk': {
        if (r.direct) { this.doShot(tk, { kind: 'fk' }); return; }
        if (r.cross) { this.doCross(tk, this.v1 ? r.cross : deliveryAim(this, r, tk)); return; }
        decide(this, tk, { restart: r }); return;
      }
      default: decide(this, tk, { restart: r });
    }
  }

  // ───────────── penalty shootout ─────────────
  startShootout() {
    this.phase = 'pens'; this.pens = { score: [0, 0], kicks: [[], []], n: 0, order: [this.penOrder(0), this.penOrder(1)], wait: 3 };
    this.emit({ type: 'whistle', k: 'pens' });
  }
  penOrder(side) {
    return this.teams[side].xi.filter((p) => !p.off).sort((a, b) => (b.e.pen * 0.6 + b.e.cmp * 0.4) - (a.e.pen * 0.6 + a.e.cmp * 0.4));
  }
  shootoutStep() {
    const P = this.pens; P.wait -= DT; if (P.wait > 0) return; P.wait = 4;
    const side = P.n % 2 === 0 ? 0 : 1; const round = Math.floor(P.n / 2);
    const ord = P.order[side]; const tk = ord[round % ord.length];
    const gk = this.gk(1 - side);
    const s = 0.6 * tk.e.pen + 0.3 * tk.e.cmp + 0.1 * tk.e.tec;
    const k = gk ? 0.5 * gk.e.ref + 0.3 * gk.e.one + 0.2 * gk.e.agi : 0;
    const pr = 0.75 * Math.exp(0.9 * (s - 0.6) - 0.7 * (k - 0.6)) * (0.92 + 0.12 * tk.src.pres) * (round >= 5 ? 0.97 : 1);
    const u = this.rng(); const scored = u < clamp(pr, 0.45, 0.92);
    const how = scored ? 'goal' : this.rng() < 0.7 ? 'saved' : this.rng() < 0.5 ? 'post' : 'off';
    if (scored) P.score[side]++;
    P.kicks[side].push(scored ? 1 : 0); P.n++;
    // animation data: shot side/height and the keeper's dive (saved = dived the right way)
    const sdir = this.rng() < 0.12 ? 0 : this.rng() < 0.5 ? -1 : 1; const high = this.rng() < 0.3;
    const gdir = how === 'saved' ? sdir : this.rng() < 0.12 ? 0 : (this.rng() < 0.45 ? sdir || 1 : -(sdir || 1));
    this.emit({ type: 'shootout', side, by: tk.id, scored, how, n: P.n, score: [...P.score], gk: gk?.id, shotDir: sdir, high, dive: { dir: gdir, dive: gdir === 0 ? 'stand' : high ? 'high' : 'low' } });
    // decided?
    const a = P.kicks[0].length, bb = P.kicks[1].length;
    if (a <= 5 && bb <= 5) { const remA = 5 - a, remB = 5 - bb; if (P.score[0] > P.score[1] + remB || P.score[1] > P.score[0] + remA) return this.finish(); }
    if (a >= 5 && a === bb && P.score[0] !== P.score[1]) return this.finish();
  }

  // ───────────── control API ─────────────
  setTactics(side, t, opts = {}) {
    const T = this.teams[side]; T.hasMarkPos = false; T.markT = -1;
    if (t && t.playOut !== undefined && t.gkDist === undefined) t = { ...t, gkDist: t.playOut ? 'short' : 'mixed' }; // legacy boolean
    const nt = normTactics({ ...T.tac, ...t, slots: t.slots || (t.formation && t.formation !== T.tac.formation ? undefined : T.tac.slots) });
    const formChanged = nt.formation !== T.tac.formation;
    T.tac = nt; T.P = teamParams(nt); this.setShapes(T);
    if (formChanged) {
      // remap active players to new slots by best fit (GK stays GK)
      const slots = FORMATIONS[nt.formation];
      const act = T.xi.filter((p) => !p.off); const offs = T.xi.filter((p) => p.off);
      const used = new Set(); const nx = [];
      slots.forEach((sd, i) => {
        let best = null, bv = -1;
        for (const p of act) { if (used.has(p)) continue; if ((sd.g === 'GK') !== p.isGK && !(sd.g === 'GK' && !act.some((q) => q.isGK))) continue; const v = fitScore(p, sd); if (v > bv) { bv = v; best = p; } }
        if (best) { used.add(best); nx[i] = best; }
      });
      T.xi = []; nx.forEach((p, i) => { if (p) { this.assignSlot(p, i, slots[i]); T.xi.push(p); } });
      for (const p of act) if (!used.has(p)) { this.assignSlot(p, T.xi.length % slots.length, slots[T.xi.length % slots.length]); T.xi.push(p); }
      for (const p of offs) T.xi.push(p);
    } else T.xi.forEach((p) => { if (!p.off && p.si >= 0) this.assignSlot(p, p.si, p.sd); });
    this.syncSlotPids(T);
    this.refamiliarize(T, opts.familiarity);
    this.emit({ type: 'tactic', side, change: t, fam: +T.famN.overall.toFixed(2) });
    return true;
  }

  /**
   * Keep tac.slots[].pid in step with the live line-up (subs, swaps, formation remaps), so a familiarity provider that reads
   * roles from slot pids (T4 engineFamiliarity) sees who actually plays where. A slot whose player was sent off is left
   * empty (pid null). The slots array is copied, never written in place (it may be the club's saved tactic).
   */
  syncSlotPids(T) {
    if (!T.tac.slots) return;
    const bySi = new Map(); for (const p of T.xi) if (!p.off && p.si >= 0) bySi.set(p.si, p.id);
    T.tac = { ...T.tac, slots: T.tac.slots.map((u, i) => ({ ...u, pid: bySi.has(i) ? bySi.get(i) : null })) };
  }

  /**
   * Recompute a team's familiarity after a tactic or slot change. Source, in order: an explicit object (setTactics opts),
   * the team's provider (input.familiarityFor(tactics), e.g. T4 engineFamiliarity, so a trained tactic keeps its value),
   * else the kick-off values with each area whose tactic signature changed cut to FAM_CHANGE × its kick-off value
   * (areas changed back recover at once). Player deficits are refreshed for everyone on the pitch.
   */
  refamiliarize(T, explicit = null) {
    let f = explicit || null;
    if (!f && T.famFor) { try { f = T.famFor(T.tac); } catch { f = null; } }
    if (f) T.famN = normFam(f);
    else {
      const sig = famSignatures(T.tac), F0 = T.famN0; const areas = {};
      for (const k in F0.areas) areas[k] = sig[k] !== undefined && sig[k] !== T.sig0[k] ? F0.areas[k] * FAM_CHANGE : F0.areas[k];
      const players = {};
      const roles1 = rolesNow(T);
      for (const pid in F0.players) { const pp = F0.players[pid]; const same = !T.role0 || !roles1[pid] || T.role0[pid] === roles1[pid]; players[pid] = same ? pp : { ...pp, ip: pp.ip != null ? pp.ip * FAM_CHANGE : pp.ip, oop: pp.oop != null ? pp.oop * FAM_CHANGE : pp.oop }; }
      const vals = Object.values(areas);
      T.famN = { overall: vals.reduce((a, b) => a + b, 0) / Math.max(1, vals.length) * (F0.overall / Math.max(0.01, Object.values(F0.areas).reduce((a, b) => a + b, 0) / Math.max(1, vals.length))), areas, players };
    }
    T.famD = famDeficits(T.famN);
    for (const p of T.xi) if (!p.off) p.famD = playerFamD(T, p);
  }

  /** Swap two on-pitch players' slots (positions and roles stay with the slot). Returns {ok, reason}. */
  swapSlots(side, idA, idB) {
    const T = this.teams[side];
    const pa = T.xi.find((p) => p.id == idA && !p.off), pb = T.xi.find((p) => p.id == idB && !p.off);
    if (!pa || !pb) return { ok: false, reason: 'not-on-pitch' };
    if (pa === pb) return { ok: true };
    if (pa.isGK !== pb.isGK) return { ok: false, reason: 'goalkeeper' };
    const sa = pa.si, sda = pa.sd, sb = pb.si, sdb = pb.sd;
    this.assignSlot(pa, sb, sdb); this.assignSlot(pb, sa, sda);
    const ia = T.xi.indexOf(pa), ib = T.xi.indexOf(pb); T.xi[ia] = pb; T.xi[ib] = pa;
    this.syncSlotPids(T);
    this.refreshEff(pa); this.refreshEff(pb);
    this.refamiliarize(T);
    this.emit({ type: 'tactic', side, change: { swap: [pa.id, pb.id] }, fam: +T.famN.overall.toFixed(2) });
    return { ok: true };
  }

  /** Substitution. Returns {ok, reason}. */
  sub(side, outId, inId, reason = 'tactical') {
    const T = this.teams[side];
    if (T.subsLeft <= 0) return { ok: false, reason: 'no-subs' };
    const out = T.xi.find((p) => p.id == outId && !p.off); const inn = T.bench.find((p) => p.id == inId && !p.used);
    if (!out) return { ok: false, reason: 'out-not-found' }; if (!inn) return { ok: false, reason: 'in-not-found' };
    // windows: subs during a stoppage or at half time; outside HT each new stoppage uses a window
    const atBreak = this.phase === 'ht' || this.phase === 'ftb' || this.phase === 'etb' || this.clock <= PERIOD_START[this.period] + 1;
    if (!atBreak && !T.inWindow) { if (T.windows <= 0 && !this.etPlayed) return { ok: false, reason: 'no-windows' }; T.windows--; T.inWindow = true; T.windowAt = this.clock; }
    T.subsLeft--;
    inn.used = true; inn.off = false; inn.minIn = this.minNum(); inn.x = out.x; inn.y = out.y; inn.cond = inn.src.cond;
    this.assignSlot(inn, out.si, out.sd);
    out.off = true; out.minOut = this.minNum(); out.subbed = true;
    if (out.isGK && !inn.isGK) inn.isGK = false;
    const i = T.xi.indexOf(out); T.xi[i] = inn;
    T.bench = T.bench.filter((p) => p !== inn); T.bench.push(out); out.used = true;
    this.ps = this.ps.map((p) => (p === out ? inn : p)); this.state.players = this.ps;
    if (this.ball.owner === out) this.ball.owner = inn;
    if (this.restart && this.restart.taker === out) this.restart.taker = inn;
    if (out.isGK) T.gk = inn;
    this.refreshEff(inn);
    this.syncSlotPids(T); this.refamiliarize(T); // the incoming player's own role familiarity counts from now on
    this.addAcc += 22;
    // the change itself takes about half a minute: it holds the pending restart (subs outside a break happen at stoppages)
    if (this.restart && this.phase === 'dead' && !atBreak) { const s = 22 + 12 * this.rng(); this.restart.timer += s; this.restart.stop = (this.restart.stop || 0) + s; }
    this.emit({ type: 'sub', side, out: out.id, in: inn.id, reason });
    return { ok: true };
  }

  shout(side, k) {
    const S = SHOUTS[k]; if (!S) return false;
    const T = this.teams[side]; T.shout = k; T.shoutUntil = this.clock + S.dur;
    T.xi.forEach((p) => this.refreshEff(p));
    this.emit({ type: 'shout', side, k });
    return true;
  }

  // ───────────── results ─────────────
  result() {
    const rat = computeRatings(this);
    const goals = this.events.filter((e) => e.type === 'goal').map((e) => ({ side: e.side, by: e.by, assist: e.assist, min: e.min, og: e.og, pen: e.pen }));
    const cards = this.events.filter((e) => e.type === 'card').map((e) => ({ side: e.side, by: e.by, color: e.color, min: e.min }));
    const injuries = this.events.filter((e) => e.type === 'injury').map((e) => ({ side: e.side, pid: e.pid, type: e.inj, days: e.days, severity: e.severity, min: e.min }));
    const [h, a] = this.score;
    let winner = h > a ? 0 : a > h ? 1 : null;
    const agg = this.comp.agg;
    if (agg) winner = h + agg[0] > a + agg[1] ? 0 : a + agg[1] > h + agg[0] ? 1 : null;
    if (this.pens) winner = this.pens.score[0] > this.pens.score[1] ? 0 : 1;
    const pt = this.possT[0] + this.possT[1] || 1; const pp0 = Math.round(100 * this.possT[0] / pt);
    const stats = this.teams.map((T) => ({ ...T.stats, poss: T.side ? 100 - pp0 : pp0, xg: +T.stats.xg.toFixed(2) }));
    const apps = [];
    for (const T of this.teams) for (const p of [...T.xi, ...T.bench]) if (p.minIn != null) apps.push({ side: T.side, pid: p.id, min: (p.minOut ?? this.minNum()) - p.minIn, rating: rat[p.id], goals: p.st.goals, assists: p.st.assists, yel: p.st.yel, red: p.st.red, cond: Math.round(p.cond) });
    return { done: this.phase === 'end', hg: h, ag: a, score: [h, a], et: this.etPlayed, pens: this.pens ? [...this.pens.score] : null, winner, goals, cards, injuries, stats, ratings: rat, apps,
      motm: Object.entries(rat).sort((x, y) => y[1] - x[1])[0]?.[0] };
  }

  report() { return buildReport(this); }

  /** Public API object. */
  api() {
    const m = this;
    return {
      step: (dt) => m.step(dt), get state() { return m.state; }, events: m.events, on: (fn) => { m.listeners.push(fn); return () => { m.listeners = m.listeners.filter((f) => f !== fn); }; },
      result: () => m.result(), report: () => m.report(), setTactics: (side, t, opts) => m.setTactics(sideIdx(side), t, opts), swapSlots: (side, a, b) => m.swapSlots(sideIdx(side), a, b), sub: (side, o, i) => m.sub(sideIdx(side), o, i, 'manual'),
      shout: (side, k) => m.shout(sideIdx(side), k), resume: () => m.resume(), runToEnd: () => m.runToEnd(), teams: m.teams, match: m,
    };
  }
}

/** Shot-quality multiplier from the nearest defender's distance. */
function pressureMul(d, header) { if (header) return d < 1 ? 0.7 : d < 2 ? 0.85 : 1; return d < 0.8 ? 0.5 : d < 1.6 ? 0.65 : d < 2.6 ? 0.8 : d < 4 ? 0.92 : 1; }

const sideIdx = (s) => (s === 'home' ? 0 : s === 'away' ? 1 : s ? 1 : 0);

function fitScore(p, sd) { const pos = p.src.pos; const map = { GK: ['GK'], CB: ['DC'], FB: ['DL', 'DR', 'WBL', 'WBR'], WB: ['WBL', 'WBR', 'DL', 'DR'], DM: ['DM', 'MC'], CM: ['MC', 'DM'], WM: ['ML', 'MR', 'AML', 'AMR'], W: ['AML', 'AMR', 'ML', 'MR'], AM: ['AMC', 'MC'], ST: ['ST', 'AMC'] }; return (map[sd.g] || []).some((x) => pos.includes(x)) ? 2 : 0; }

/**
 * Tactical familiarity (T4's engineFamiliarity object, or a legacy number). Every effect scales with a deficit
 * d = clamp((0.9 − f) / 0.6, 0, 1): 0 at 90%+, 1 at 30%. Effects are coordination only (timing, spacing, risky-pass
 * accuracy, press synchrony); finishing, dribbling and tackling quality are never touched. Sizes in FAM.
 */
export const FAM = { passErr: 0.3, tau: 0.08, run: 0.12, jitter: 1.5, lineSpread: 1.1, trap: 0.25, pressDist: 0.08, pressUrg: 0.05, pressEager: 0.04, lag: 0.38 };
const AREAS = ['mentality', 'passing', 'tempo', 'shapeIn', 'shapeOut', 'press', 'engage', 'line', 'buildup', 'chances', 'transition', 'setpieces'];
export function normFam(f) {
  if (f == null) f = 0.9;
  if (typeof f === 'number') { const v = clamp(f > 1 ? f / 100 : f, 0, 1); return { overall: v, areas: Object.fromEntries(AREAS.map((k) => [k, v])), players: {} }; }
  const ov = clamp(Number(f.overall ?? 0.8), 0, 1); const areas = {};
  for (const k of AREAS) areas[k] = clamp(Number(f.areas?.[k] ?? f[k] ?? ov), 0, 1);
  return { overall: ov, areas, players: f.players || {} };
}
const famDef = (v) => clamp((0.9 - v) / 0.6, 0, 1);
/** A changed area keeps this share of its kick-off familiarity when no provider is given (a new idea is half-learned in-match). */
export const FAM_CHANGE = 0.7;
const FAM_SIG = { mentality: ['mentality'], passing: ['direct', 'passStyle', 'creative'], tempo: ['tempo'], shapeIn: ['ipFormation', 'width', 'overlapL', 'overlapR', 'focus'],
  shapeOut: ['formation', 'dwidth', 'marking', 'force'], press: ['press', 'trigger', 'tackle', 'preventShort'], engage: ['engage'], line: ['line', 'trap', 'stepUp'],
  buildup: ['gkDist', 'distTo', 'gkSpeed'], chances: ['cross', 'crossType', 'shoot', 'dribble', 'workBox', 'earlyCross'], transition: ['counter', 'cpress'], setpieces: ['setDef', 'routines'] };
/** Per-area tactic signatures (which instructions an area depends on); roles count for shapeIn/shapeOut. */
function famSignatures(t) {
  const sig = {};
  for (const k in FAM_SIG) sig[k] = JSON.stringify(FAM_SIG[k].map((x) => t[x] ?? null));
  const sl = t.slots || [];
  sig.shapeIn += '|' + sl.map((u) => u.ip || u.role || '').join(','); sig.shapeOut += '|' + sl.map((u) => u.oop || u.role || '').join(',');
  return sig;
}
/** Role key per on-pitch player (IP role / OOP role @ slot): a player whose key changes loses part of his role familiarity. */
function rolesNow(T) { const o = {}; for (const p of T.xi) if (!p.off && p.sd) o[p.id] = p.ipRole + '/' + p.oopRole + '@' + p.sd.slot; return o; }
function famDeficits(F) {
  const a = F.areas;
  return { pass: famDef((a.passing + a.buildup + a.chances) / 3), press: famDef((a.press + a.engage) / 2), line: famDef((a.line + a.shapeOut) / 2), tr: famDef(a.transition),
    shapeIn: famDef(a.shapeIn), shapeOut: famDef(a.shapeOut), tempo: famDef((a.tempo + a.mentality) / 2) };
}
/** Per-player deficits: the team's areas blended with the player's own role familiarity (T4 players[pid].ip/oop). */
function playerFamD(T, pl) {
  const D = T.famD || { pass: 0, press: 0, line: 0, tr: 0, shapeIn: 0, shapeOut: 0, tempo: 0 };
  const pp = T.famN?.players?.[pl.id];
  const ip = pp && pp.ip != null ? famDef(pp.ip) : D.shapeIn, oop = pp && pp.oop != null ? famDef(pp.oop) : D.shapeOut;
  // a player out of position does not know the slot's movements: his misfit adds to the shape deficits
  const fd = pl.emergencyGK ? 0 : K.FITD ?? 0, mi = fd * (pl.misI || 0), mo = fd * (pl.misO || 0);
  return { pass: 0.7 * D.pass + 0.3 * ip + 0.3 * mi, ip: clamp(0.5 * D.shapeIn + 0.5 * ip + mi, 0, 1), oop: clamp(0.5 * D.shapeOut + 0.5 * oop + mo, 0, 1), press: clamp(0.6 * D.press + 0.4 * oop + 0.6 * mo, 0, 1), line: D.line, tr: D.tr, tempo: D.tempo };
}
/** Attribute weights of the out-of-position loss: [key, IP weight, OOP weight]. */
const FIT_W = [['dec', 0.5, 0.5], ['otb', 1, 0], ['vis', 1, 0], ['fir', 0.6, 0], ['cmp', 0.4, 0.2], ['tec', 0.3, 0], ['pas', 0.3, 0], ['cro', 0.3, 0],
  ['pos', 0, 1], ['mar', 0, 1], ['ant', 0.4, 0.6], ['tea', 0.3, 0.6], ['con', 0, 0.5], ['tck', 0, 0.4]];
/**
 * Misfit 0..1 of a player (world position codes) for a slot: group suitability (posFit 1 natural, 0.85 close, 0.6 makeshift,
 * 0.25 stranger) mapped (1 − fit) / FITN, plus FITS for the wrong flank (a natural left-sided player on the right).
 */
function slotMisfit(pos, sd) {
  if (!sd || !pos || !pos.length) return 0;
  const f = posFit(pos, sd.g); let mis = clamp((1 - f) / (K.FITN ?? 0.75), 0, 1);
  const s = slotSide(sd.slot || '');
  if (s && sd.g !== 'GK' && !pos.some((c) => slotSide(c) === s || (slotSide(c) === 0 && f >= 0.75 && (posFitOne(c, sd.g) >= f))) && pos.some((c) => slotSide(c) === -s)) mis = Math.min(1, mis + (K.FITS ?? 0.12));
  return mis;
}
const posFitOne = (c, g) => posFit([c], g);

function newStats() {
  return { regHigh: 0, transSum: 0, transN: 0, passes: 0, passOk: 0, keyPasses: 0, long: 0, through: 0, prog: 0, shots: 0, sot: 0, off: 0, blocked: 0, wood: 0, big: 0, outBox: 0, headers: 0, fkShots: 0, pens: 0, pensWon: 0, xg: 0,
    goalsOut: 0, goalsHead: 0, goalsFk: 0, goalsPen: 0, goalsSp: 0, errGoals: 0, errors: 0, saves: 0, crosses: 0, crossOk: 0, tackles: 0, tackleOk: 0, inter: 0, clear: 0, fouls: 0, yel: 0, red: 0,
    corners: 0, offsides: 0, fks: 0, throws: 0, aerials: 0, aerialWon: 0, dribbles: 0, dribOk: 0, skills: 0, injuries: 0, subs: 0 };
}
function newPStats() { return { touches: 0, passes: 0, passOk: 0, keyP: 0, shots: 0, sot: 0, xg: 0, goals: 0, assists: 0, tackles: 0, tackleOk: 0, inter: 0, clear: 0, blocks: 0, saves: 0, conceded: 0, fouls: 0, fouled: 0, yel: 0, red: 0, crosses: 0, crossOk: 0, dribOk: 0, aerialW: 0, aerialL: 0, recov: 0, errors: 0, skills: 0, offsides: 0 }; }

/** Create a match. */
/**
 * Dead-ball time (game seconds) before a restart is taken: throw-in 4.5–6, goal kick 8–10, corner 14–19, free kick 10–20 (longer near
 * goal, longest for a direct shot with a wall), penalty about 25, kick-off after a goal about 60 (celebration). Natural stoppages
 * (treatment of an injured player, substitutions) add to the next restart. Time-wasting when leading
 * stretches it (wasteMul ≥ 1); chasing in the opponent half shortens it (chaseMul 0.8).
 */
/** v2 out-of-play ball: friction off the pitch (1/s) and the boards' distance past the goal lines / touchlines (m). */
const OUT_K = 1.6, BOARD = [3.6, 4.5];
export const RESTART_T = { throw: [4.5, 6], gk: [8, 10], corner: [14, 19], fkOwn: [10, 14], fkFinal: [14, 19], fkDirect: [17, 20], pen: [24, 27], ko: [1.5, 2.5], koGoal: [55, 70], drop: [5, 8] };
export function restartTime(type, ax, u, afterGoal = false, waste = 1, chase = 1, direct = false) {
  const k = type === 'fk' ? (direct ? 'fkDirect' : ax > 75 ? 'fkFinal' : 'fkOwn') : type === 'ko' ? (afterGoal ? 'koGoal' : 'ko') : RESTART_T[type] ? type : 'drop';
  const [a, b] = RESTART_T[k];
  const base = a + (b - a) * u;
  return { base, tm: base * waste * (type === 'ko' || type === 'pen' ? 1 : chase) };
}

export function createMatch(o) { return new Match(o).api(); }

/** Convenience: play a whole match headless and return {result, report, match}. */
export { STAFF_FX, staffDev, prepOf };
export function simulateMatch(o) { const m = new Match(o); m.runToEnd(); return { result: m.result(), report: m.report(), match: m }; }
