# Menajer 26: separate roles for "Top bizde" and "Top rakipte"

Design spec for T2 (match engine), T4 (familiarity) and T5 (UI). Version 1, 2026-12-16.

Player-facing wording: **"Top bizde"** means in possession (IP) and **"Top rakipte"** means out of possession (OOP). In code we use `ip` and `oop`.

---

## 0. Summary

- Each tactic has two shapes:
  - an **OOP shape**: the existing `formation`, which stays the canonical "position" of each slot;
  - an optional **IP shape**: the new field `ipFormation`. When it is null, the IP shape is the same as the OOP shape.
- Slot `i` is the same player in both shapes. Each slot has an IP role from the IP slot's area and an OOP role from the OOP slot's area.
- There are **38 IP roles and 23 OOP roles**, 61 in total, all with their own Turkish names. **Duties are removed.** Each old role+duty pair maps to one IP role and one OOP role, so old saves and AI tactics keep working (§1.5).
- When possession changes, players do not switch shape at once. Each player switches after a short reaction delay, which depends on his phase familiarity, his decisions attribute and how far his two positions are apart (§1.4). The run between the two positions is the natural cost of a big shape change.
- Lane occupancy matters (§3B). Every IP role declares which of 5 lanes × 4 zones it holds and runs into. Seven conflicts (crowded wing, empty wing, two playmakers in one zone, empty box, no runs in behind, both full-backs high, focus into a wrong lane) and four synergies have moderate, measured effects (−0.05 to −0.15 xG each). The UI shows them on the pitch, in the assistant's note and in the analysis tab.
- A validator (`validateShape`) keeps both shapes coherent:
  - at least 2 rest-defenders (3 recommended);
  - one width provider per flank;
  - no two players aiming at the same spot;
  - at most 2 players who stay up out of possession;
  - a maximum distance per player between his IP and OOP positions.
- Every role has a benefit and a cost. §4 lists the 12 most likely exploits and the cap for each.
- Acceptance gates:
  - legacy tactics reproduce today's numbers within ±0.1 xGD;
  - every single role change stays within ±0.3 xGD of the default;
  - stacked presets stay within ±0.5 xGD and show a visible cost.

### What the research says

Concepts only; none of FM's wording is reused here.

- **FM26** (late 2025):
  - Every tactic has two formations, one for in possession and one for out of possession, with the same 11 players. The team switches automatically.
  - Roles are split into an IP set and a new OOP set, about 72 roles in total. Duties were dropped, and some classic roles were retired or renamed.
  - OOP role suitability comes from positional familiarity in that area plus defensive attributes. A player can, for example, be an attacking midfielder in possession and a defensive midfielder out of possession.
  - Defensive-transition settings moved into the OOP section.
  - The tactics screen has four views: IP, OOP, side-by-side, and a combined average-position view.
  - The game suggests an OOP shape for a chosen IP shape, for example 4-3-3 becoming 4-1-4-1.
- **What players praised:** the split was called the standout feature of FM26 even by critical reviews (TechRadar, Operation Sports). Typical shapes are 4-3-3 or 4-2-3-1 out of possession becoming 3-2-5 or 2-3-5 in possession.
- **What players criticised:**
  - a large number of roles to learn, and complexity;
  - unclear suitability ratings: in FM24 a player could be "Accomplished" at a position yet poor in every role, so players stopped trusting the coloured circles;
  - FM24 role conflicts where two roles wanted the same space, for example an inverted wing-back and a libero on the same side, settled silently by a priority rule;
  - an exploit in FM26: strikerless tactics, where defenders mark strikers too tightly and leave dropping attackers free;
  - roaming roles that leave holes when their defensive recovery is weak;
  - a buggy UI.
- **EA FC 25/26 (FC IQ):**
  - roles mainly define off-ball and phase behaviour;
  - role familiarity has four levels (base, +, ++, out of position);
  - players complain that wing-back runs depend on the ball being within a radius.

**What we take from this:**

1. Keep the number of roles to read manageable: at most about 7 per area, each with a one-line description.
2. Make suitability transparent: show stars, the key attributes and the player's values for them.
3. Resolve space conflicts openly, with a validator warning, never silently.
4. Strikerless and roaming roles need explicit marking-handover rules and recovery costs.
5. Drop duties.

---

## 1. The model

### 1.1 Data structure (tactics)

```js
/** @typedef {Object} SlotV2
 * @property {string} slot        OOP slot code (from FORMATIONS[formation]); canonical position, unchanged
 * @property {string} [ipSlot]    IP slot code in IP_FORMATIONS[ipFormation]; set by mapSlots(), user can swap
 * @property {string} ip          IP role id   (e.g. 'i_ifb')
 * @property {string} oop         OOP role id  (e.g. 'o_fbd')
 * @property {string} role        LEGACY mirror, written by normTactics (nearest old role) for old readers
 * @property {string} duty        LEGACY mirror
 * @property {number|string} [pid]
 * @property {Record<string,number>} [pi] player instructions, keys split by phase (see §1.6)
 */
tactics = {
  v: 2,                      // schema version; absent or 1 means legacy
  formation: '4-2-3-1',      // OOP shape (unchanged key, so all old readers still work)
  ipFormation: '3-2-5',      // IP shape id or null (null means same as formation)
  slots: SlotV2[],           // index = OOP slot index (as today)
  ...all existing team instructions unchanged
}
```

`p.sd`, the slot def that `setpieces.js`, `manager.js`, `ratings.js` and `report.js` read, **stays the OOP slot def**. The engine adds `p.sdI`, the IP slot def. This keeps the change set small.

### 1.2 Shapes

The OOP shapes are the 11 existing `FORMATIONS`, unchanged.

The IP shapes are the 11 existing `FORMATIONS` plus four IP-only shapes. These go in `IP_EXTRA`, with the same `{slot, d, l, g}` geometry convention as today:

```js
'3-2-5':   GK; DCL(0,-0.55,CB) DC(-0.03,0,CB) DCR(0,0.55,CB); DML(0.3,-0.25,DM) DMR(0.3,0.25,DM);
           AML(0.95,-0.92,W) AMCL(0.84,-0.38,AM) ST(1,0,ST) AMCR(0.84,0.38,AM) AMR(0.95,0.92,W)
'2-3-5':   GK; DCL(0,-0.38,CB) DCR(0,0.38,CB); DML(0.32,-0.48,DM) DM(0.26,0,DM) DMR(0.32,0.48,DM);
           AML/AMCL/ST/AMCR/AMR as in 3-2-5
'3-2-4-1': GK; DCL DC DCR (as 3-2-5); DML DMR (0.3,±0.25,DM); WBL(0.7,-0.95,WB) AML(0.8,-0.36,AM)
           AMR(0.8,0.36,AM) WBR(0.7,0.95,WB); ST(1,0,ST)
'4-2-2-2': GK; DL DCL DCR DR (as 4-4-2); DML DMR (0.3,±0.27,DM); AML(0.78,-0.42,AM) AMR(0.78,0.42,AM);
           STL(1,-0.2,ST) STR(1,0.2,ST)
```

Suggested pairings. The UI offers these first, and they are also the AI's defaults:

| OOP shape | Suggested IP shapes |
|---|---|
| 4-2-3-1 | 4-2-3-1, 3-2-5, 3-2-4-1 |
| 4-3-3 | 4-3-3, 3-2-5, 2-3-5 |
| 4-4-2 | 4-4-2, 4-2-2-2, 3-2-5 |
| 4-1-4-1 | 4-3-3, 3-2-5, 2-3-5 |
| 4-4-1-1 | 4-4-1-1, 4-2-3-1, 4-2-2-2 |
| 4-3-1-2 | 4-3-1-2, 4-2-2-2 |
| 3-5-2 | 3-5-2, 3-2-5, 3-2-4-1 |
| 3-4-3 / 3-4-2-1 | same, 3-2-5, 3-2-4-1 |
| 5-3-2 | 3-5-2, 5-3-2, 3-2-5 |
| 5-4-1 | 3-4-3, 3-4-2-1, 5-4-1 |

Any IP shape may be paired with any OOP shape, as long as `mapSlots` finds a valid mapping (§3.1).

### 1.3 Slot mapping (OOP slot to IP slot)

`mapSlots(oopDefs, ipDefs, fixed?)` returns `ipIndexForOopIndex[11]`. It works as follows:

- The GK always maps to the GK.
- The other 10 slots use the Hungarian method on a 10×10 cost matrix:

```
cost(o, i) = 2.0*(Δd)^2 + 1.0*(Δl)^2
           + 3   if the IP slot is on the other side (sign(l_o)·sign(l_i) < 0 and |l_i| > 0.3)
           + 1.5 if the group pair is not in ALLOWED_IP_GROUP[g_oop] (see §3.1)
           = ∞   if |Δd| > 0.75 or |Δl| > 1.0 (hard limit)
```

- Ties are broken by slot index, so the result is deterministic.
- `fixed` holds the user's swaps, `{oopIndex: ipIndex}`. Those pairs are pinned first.
- The result is stored as `slots[i].ipSlot`.

Example: 4-2-3-1 out of possession to 3-2-5 in possession gives:

- DL → DCL: left back becomes the left of a back three;
- DCL → DC;
- DCR → DCR;
- **DR → DMR: the right back inverts into midfield**;
- DML → DML;
- DMR → AMCR: the second DM steps up into the right half-space;
- AMC → AMCL;
- AML → AML, AMR → AMR, ST → ST.

The user can swap any two IP slots, for example to make the left back the inverting one.

### 1.4 Transition between the shapes

The engine already updates targets every 0.2 s, and players run to them. A shape change therefore already costs real running time. We add three things.

**1. Reaction delay.** On every possession change (`engine.js` around line 401–413, where `lastPossChange` is set), each outfield player gets `p.switchAt`:

```
react = clamp(0.10 + 0.45*(1 - famPhase) + 0.25*(1 - e.dec) + 0.15*(1 - e.tea) + debtTerm + roleTerm, 0.1, 1.1) s
  famPhase = shape familiarity of the NEW phase (shapeIn on gaining the ball, shapeOut on losing it), 0..1
  debtTerm = clamp((teamDebt - DEBT0) / 400, 0, 0.25)      (§1.4.3)
  roleTerm = OOP role 'react' (stay-up roles +0.15, tracking roles −0.05); 0 when we gained the ball
```

Until `switchAt`, `offBallTargets` keeps computing the **old** phase's target for that player. Exceptions:

- the counter-press 3 (`cpress`) and the primary presser switch immediately;
- a player within 6 m of the ball switches immediately.

**2. Transition urgency.**

- On losing the ball, the OOP target urgency is `max(urg, 0.85 * oop.recover)` for 4 s.
- On winning it, forward-run roles (`run.type` behind, channel or box) get `urg 0.9` for 3 s if `counter` is on, or 0.7 if not.

**3. Transition debt.** This is the team's total distance between the IP and OOP positions, evaluated once per tactic change with the ball at the centre spot:

```
teamDebt = Σ_outfield hyp(posIP - posOOP)   (metres, using attackShape/defendShape base formulas without dynamic modifiers)
DEBT0    = 75th percentile of teamDebt over the 11 legacy formations with default roles (T2 measures; expect ≈ 130–160 m)
```

High debt has two effects. It slows reactions, through `debtTerm`. It also slows how fast the "Geçişler" (transitions) familiarity area grows (§5).

The UI shows the debt as "Geçiş mesafesi: kısa / orta / uzun" (transition distance: short, medium or long).

### 1.5 Backward compatibility

`normTactics(t)`:

1. **Legacy tactic.** If `t.v !== 2` or a slot lacks `ip`/`oop`, each slot's IP and OOP roles are filled from `LEGACY_MAP[role][duty]`, falling back to `LEGACY_MAP[role]['*']`. `ipFormation` stays null.
2. **Validity.** An IP role must allow the IP slot's group, and an OOP role the OOP slot's group. If not, the role falls back to `DEFAULT_IP[g]` or `DEFAULT_OOP[g]`.
3. **Legacy mirror.** `role` and `duty` are written back from `REVERSE_MAP[ip]`, which is the nearest old role, for any reader not yet ported (the UI until T5 ports it, and `pickXI`'s `roleRating`).
4. `ipFormation` is accepted only if it is in `IP_FORMATIONS`. Otherwise it is null.
5. `slots[i].ipSlot` is recomputed with `mapSlots` whenever either formation changes. User swaps are kept if they are still valid.

**LEGACY_MAP** (old role, duty) → (IP, OOP):

| Old role | de | su | at |
|---|---|---|---|
| gk | i_gk / o_gkl | | |
| sk | i_gkb / o_gks | i_gkb / o_gks | |
| cd | i_cb / o_cbz (st: o_cbs, co: o_cbc) | | |
| bpd | i_bpd / o_cbz (st: o_cbs, co: o_cbc) | | |
| ncb | i_cb / o_cbz (st: o_cbs) | | |
| fb | i_sfb / o_fbd | i_fb / o_fbd | i_ofb / o_fbd |
| wb | i_fb / o_fbd | i_wb / o_fbd | i_wb / o_fbp |
| ifb | i_ifb / o_fbn | | |
| nfb | i_sfb / o_fbn | | |
| cwb | | i_wb / o_fbd | i_wb / o_fbp |
| anc | i_anc / o_scr | | |
| dlp | i_dlp / o_scr | i_dlp / o_mz | |
| bwm | i_cm / o_bwm | i_cm / o_bwm | |
| reg | | i_reg / o_mz | |
| cm | i_cm / o_scr | i_cm / o_mz | i_box / o_mz |
| b2b | | i_box / o_bwm | |
| ap | | i_ap / o_mz | i_ap / o_amd (AM) or o_mz |
| mez | | i_hs / o_mz | i_hs / o_wcv |
| car | | i_cm / o_wcv | |
| wm | i_wm / o_wtr | i_wm / o_wtr | i_w / o_wtr |
| w | | i_w / o_wtr | i_w / o_whi |
| dw | i_wm / o_wtr | i_wm / o_wpr | |
| wp | | i_wp / o_wtr | i_wp / o_wtr |
| if | | i_if / o_wtr | i_if / o_whi |
| iw | | i_iw / o_wtr | i_iw / o_wtr |
| am | | i_am / o_amd | i_am / o_amp |
| ss | | | i_ss / o_amp |
| trq | | | i_fr / o_amp (+ react +0.15) |
| af | | | i_af / o_sth |
| p | | | i_p / o_sth |
| tm | | i_tm / o_sts | i_tm / o_sth |
| f9 | | i_f9 / o_sts | |
| pf | i_st / o_stp | i_st / o_stp | i_af / o_stp |
| cf | | i_st / o_sts | i_st / o_sth |
| dlf | | i_dlf / o_sts | i_dlf / o_sth |

**Regression gate:** every legacy tactic, migrated, reproduces today's behaviour. To make this work:

- each new role's parameters are tuned so that the canonical old pair produces the same `roleParams` fields it does today (`push, width, run, rest, track, press, ...`);
- the duty modifier is folded into the IP or OOP role through the map;
- if a mapped pair cannot match exactly, the migrated slot gets a private `adj` object (`slots[i].adj = {push:+6}`), which `normTactics` writes and `assignSlot` adds.

`adj` exists **only** for migrated slots. The UI never writes it. It is dropped the first time the user changes that slot's role.

### 1.6 Player instructions by phase

The existing `pi` keys are split by phase:

- **IP:** `shoot, dribble, cross, risk, forward, wide, runs`;
- **OOP:** `press, tackle, tight`.

The engine logic is unchanged. In the UI they are shown under the matching tab. A role can disable instructions that contradict it. Examples:

- `wide` cannot be set on `i_ifb`;
- `press -1` cannot be set on `o_stp`;
- `forward +1` cannot be set on `i_anc`.

The list is in `ROLE_PI_LOCK[roleId]`.

---

## 2. Role lists

### 2.0 Engine vocabulary

All values are in the team frame: `ax` from 0 (own goal) to 105, `ay` from 0 to 68, centre line `CY = 34`.

**Lanes** use `|ay − CY|`:

| Lane | Distance from centre |
|---|---|
| merkez (centre) | < 6 m |
| iç koridor (half-space) | 6–18 m |
| kanat (wing) | > 18 m |

**Bands** use `ax` in the own frame:

| Band | ax |
|---|---|
| derin (deep) | < 35 |
| orta (middle) | 35–70 |
| son üçlük (final third) | 70–88 |
| ceza (box) | > 88 |

**IP role fields** (`IpRoleDef`):

| Field | Meaning (in attackShape/decide) | Default |
|---|---|---|
| `push` | metres forward added to the slot depth (as today) | 0 |
| `drop` | metres back, coming short (as today) | 0 |
| `width` | −1 narrow .. +1 touchline (as today) | 0 |
| `inside` | narrows `l` when `bax > 55` (as today) | 0 |
| `tuck` | `{d, l, when}`: relocate to slot-relative depth d and absolute lateral \|l\| (side-signed). `when`: `'build'` (bax < 62), `'final'` (bax ≥ 50) or `'all'`. Replaces the hard-coded `rp.id === 'ifb'` branch | null |
| `rest` | 0..1 stays behind the ball (as today) | 0 |
| `run` | `{type, rate}`: type is `behind` (existing run logic), `channel` (run target `ay = CY ± 11` on own side, between CB and FB), `box` (priority box slot plus late arrival), `late` (from deep when `bax > 60`, target `(L−14, CY ± 4)`), `overlap` or `underlap` (existing ovl logic; underlap sets `inside`) | `{none, 0}` |
| `lane` | `'flank'` or `'half'`: lane ownership for the collision resolver (§3.3) | from width |
| `roam` | 0..1: scales `supportSpot` candidate radius (×(1+roam)) and frees him from the slot lateral | 0 |
| `shoot, dribble, cross, risk, hold, playmaker, aerial, long` | on-ball multipliers (as today) | 1 / 0 |
| `carry` | 0..1: adds a forward dribble option when the nearest opponent is > 8 m away | 0 |
| `wideCB` | (only i_hb) when active, CB slots widen `l × 1.6` and FBs get `push + 4` | – |

**OOP role fields** (`OopRoleDef`):

| Field | Meaning (in defendShape) | Default |
|---|---|---|
| `depth` | metres added to the slot target `ax` (+ higher, − deeper) | 0 |
| `band` | force the depth ratio dD in the block (e.g. 0.33 = midfield line, 0.72 = second line) | null |
| `narrow` | 0..1: `ay = CY + (ay − CY)(1 − 0.35·narrow)` | 0 |
| `shiftMul` | multiplier on the ball-side shift for this player | 1 |
| `press` | presser selection weight: the sort key `_bd / (1 + 0.5·(press − 1))`; press ≥ 1.3 keeps the 0.8 distance factor (as today) | 1 |
| `line1` | belongs to the first pressing line (may press beyond `engageX` by +8 m when a trigger fires) | false |
| `trigger` | list: `'back'` (last pass went backward), `'wide'` (carrier \|ay − CY\| > 22 in my lane), `'gk'` (the GK has the ball), `'touch'` (carrier `decT` > 0.55 s or after a miscontrol), `'receive'` (an opponent receives within 8 m of my slot spot). When a trigger holds, this player is added as an extra presser (`nPress + 1`, see the cap in §4) | [] |
| `mark` | `'zone'` (existing nearest-in-zone), `'tight'` (w = 0.7, as `rp.tight`), `'pivot'` (cover shadow on the most central opponent midfielder between ball and goal: target at 0.6 along ball→pivot), `'lane'` (cut the nearest passing lane even when not a presser), `'runner'` (track runners whatever the group) | 'zone' |
| `leash` | max metres away from the slot spot before letting go of the man or runner | 11 |
| `track` | 0..1 (as today), used for tracking runners | 0.5 |
| `step` | 0..1: chance per 0.2 s tick to step out onto a receiver within 10 m in front of the line | 0 |
| `cover` | 0..1: sits `3·cover` m behind the back line when the ball is beyond 50 m (sweeper) | 0 |
| `stayUp` | 0..1: ≥ 0.5 means he stays at `max(ax, min(front, 60))` when not engaging (generalises the ST rule) | 0 |
| `recover` | urgency multiplier on goal-side recovery | 1 |
| `react` | transition reaction-delay add-on (s) | 0 |
| `tackle` | −1 / 0 / +1 bias (as `rp.tackle`) | 0 |

**Suitability.** The formula for both phases is:

```
roleRatingPhase(pl, g, roleId, phase) = attrAvg(KEY_PHASE[phase][g] + role.key) * (0.55 + 0.45 * posFit(pl.pos, g))
slotRating(pl, slot) = 0.55 * IP rating (g = IP slot group) + 0.45 * OOP rating (g = OOP slot group)   (GK: 0.5 / 0.5)
stars = clamp(round(((r − 6) / 2.4) * 2) / 2, 0, 5)   (the formula the UI already uses)
```

`pickXI` uses `slotRating`. `KEY_PHASE.ip[g]` is today's `KEY[g]` with `tck` and `mar` scaled by 0.3. `KEY_PHASE.oop[g]` is new:

| Group | OOP group profile (weights) |
|---|---|
| GK | one 2, ref 2, cmd 1.5, aer 1.5, pos 1.5, han 1, com 1, con 0.5 |
| CB | mar 2, tck 2, pos 2, hea 1.5, jum 1.5, ant 1.5, str 1, con 1, pac 1 |
| FB, WB | pos 1.5, tck 1.5, mar 1.5, pac 1.5, ant 1, wor 1, con 1, acc 0.8 |
| DM, CM | pos 2, tck 1.5, ant 1.5, wor 1.5, tea 1, sta 1, mar 1, dec 1 |
| WM, W | wor 2, sta 1.5, tea 1.2, pos 1, pac 1, tck 0.8, mar 0.8, ant 0.8 |
| AM | wor 1.5, sta 1.2, tea 1.2, ant 1, pos 0.8, agg 0.8, pac 0.8 |
| ST | wor 1.5, sta 1.2, agg 1, acc 1, ant 1, pac 1, tea 0.8 |

In the tables below:

- "**Anahtar**" (key attributes) lists the role's extra weights, added on top of the group profile;
- "**Artı / Bedel**" is the benefit and the cost the engine must actually produce, and §6 tests for them.

### 2.1 In-possession roles ("Top bizde"): 38

#### Kaleci (GK): 2

| id | Name | Description | Anahtar | Engine | Artı / Bedel |
|---|---|---|---|---|---|
| i_gk | Kaleci | Güvenli oynar; baskı varsa uzun vurur. | kic 1, thr 1, cmp 0.5 | risk 0.8; GK x as today | Az hata / pres altında top uzun gider, top kaybı |
| i_gkb | Oyun kurucu kaleci | Stoperlerin arkasında yükselip kısa pasla oyunu kurar. | pas 1.5, cmp 1.5, fir 1, vis 0.5, kic 0.5 | risk 1.2; GK ax = back − 14 (not −28); short distribution weight ×1.5 even when `playOut` is false | Pres kırar, +1 adam kurulumda / kendi kalesi önünde top kaybı, lob riski |

#### Stoper (CB): 4

| id | Name | Description | Anahtar | Engine | Artı / Bedel |
|---|---|---|---|---|---|
| i_cb | Stoper | Geride kalır, basit ve güvenli pas verir. | pos 0.5, cmp 0.5 | rest 1, risk 0.85 | Sağlam arka / ileriye katkı yok |
| i_bpd | Oyun kurucu stoper | Hatlar arasına dikine pas arar. | pas 1.5, vis 1, cmp 1, fir 0.6 | rest 1, risk 1.35, playmaker 0.5 | İlerleme / kendi yarı sahasında riskli kayıp |
| i_ccb | Topla çıkan stoper | Önü boşsa topu sürerek orta sahaya taşır. | dri 1.5, cmp 1, fir 0.8, dec 0.8, pac 0.8 | push 3, rest 0.7, dribble 1.2, carry 0.8 | Bir rakibi üstüne çeker, sayı üstünlüğü / kayıpta arka 1 kişi eksik |
| i_wcb | Kenar stoper | Üçlü savunmanın kenarında genişler, kanat bekin arkasından bindirir. Only in a slot with \|l\| ≥ 0.4 and 3 CB slots. | sta 1, pac 1, pas 0.8, cro 0.8, dri 0.8 | width 0.6, push 6, rest 0.4, run {overlap, 0.4}, cross 0.8 | Kanatta 2'ye 1 / kanat arkası kontra |

#### Bek / Kanat bek (FB, WB): 7

| id | Name | Description | Anahtar | Engine | Artı / Bedel |
|---|---|---|---|---|---|
| i_fb | Bek | Dengeli: geniş durur, fırsat olursa bindirir. | – | push 6, width 0.9, cross 1, run {overlap, 0.4}, lane flank | Dengeli / – |
| i_ofb | Bindiren bek | Kanadın dışından sürekli bindirir, orta yapar. | sta 1.5, cro 1.5, pac 1, wor 1, otb 0.8 | push 12, width 1, cross 1.4, run {overlap, 0.8}, rest 0, lane flank | Kanatta adam fazlası, orta / arkası boş, kondisyon |
| i_ifb | İçe kayan bek | Oyun kurulurken ön liberonun yanına girer, orta sahada adam fazlası yaratır. | pas 1.5, dec 1, pos 1, fir 1, cmp 1, tec 0.6 | tuck {d 0.3, l 0.22, when build}; after build: width −0.5, inside 1; rest 0.6, risk 1.1, cross 0.4, lane half | Orta sahada üstünlük, kontraya karşı merkez kapalı / kanat oyuncusu yalnız, kayıpta kanat açık |
| i_sfb | Geride kalan bek | Stoperlerin yanında kalıp üçlü arka hat kurar. | pos 1.5, pas 1, dec 1, cmp 0.8 | push −2, width 0.55, rest 1, cross 0.6, dribble 0.6 | Güçlü geri dörtlü / hücumda o kanatta genişlik yok |
| i_wb | Kanat bek | O kanadın tek genişlik kaynağı; kanat oyuncusu kadar yükselir. | sta 2, pac 1.5, cro 1.5, dri 1, wor 1 | push 16, width 1, cross 1.4, dribble 1.2, run {overlap, 0.6}, rest 0, lane flank | Sürekli genişlik / geri dönüş mesafesi uzun |
| i_pwb | Oyun kurucu bek | Son üçlükte iç koridora girip oyunu yönlendirir. | pas 1.5, vis 1.5, tec 1, fir 1, dec 1 | push 8, tuck {d 0.55, l 0.45, when final}, playmaker 0.7, risk 1.25, cross 0.7, lane half | Yaratıcılık iki kanalda / kanat boş, kayıpta açıkta |
| i_ufb | İçeriden bindiren bek | Kanat oyuncusu kenardayken onun içinden, iç koridordan ceza sahasına koşar. | otb 1.2, sta 1.2, pas 1, dec 1, acc 0.8 | push 10, width 0.7 (build), run {underlap, 0.7}, cross 0.7, cutback ×1.3, rest 0, lane flank → half (final) | Açık kanatla ideal (S1) / arkası boş |

#### Ön libero (DM): 4

| id | Name | Description | Anahtar | Engine | Artı / Bedel |
|---|---|---|---|---|---|
| i_anc | Çapa | Stoperlerin önünde sabit durur; kısa ve güvenli pas. | pos 1.5, pas 1, dec 1, cmp 1, tea 1 | push −4, rest 1, risk 0.75, dribble 0.5 | Kontraya karşı kalkan / ileri pas az |
| i_dlp | Derin oyun kurucu | Oyunu derinden kurar; uzun ve dikine pas atar. | pas 2, vis 2, tec 1, cmp 1, fir 1 | push −2, rest 0.6, risk 1.35, playmaker 1 | İlerleme, uzun top / hedef olur, riskli pas kaybı |
| i_hb | Araya düşen ön libero | Kurulumda iki stoperin arasına iner, stoperler kenara açılır. | pos 1.5, pas 1.2, cmp 1, dec 1, hea 0.5 | tuck {d −0.03, l 0, when build}, wideCB, rest 1, risk 0.9 | Pres kırma, kurulumda 3'lü / orta sahada 1 kişi eksik |
| i_reg | Regista | Topu sık ister, serbest dolaşır; riskli pas ve uzaktan şut. | pas 2, vis 2, fla 1, tec 1, fir 1 | push 2, rest 0.3, risk 1.5, playmaker 1, roam 0.5, shoot 1.1, long 1.2 | Oyun onun üstünden akar / dolaştıkça merkez açılır, top kaybı |

#### Merkez orta saha (CM): 5

| id | Name | Description | Anahtar | Engine | Artı / Bedel |
|---|---|---|---|---|---|
| i_cm | Merkez orta saha | Dengeli: pas bağlar, fırsatta ileri çıkar. | – | (neutral) | – / – |
| i_box | Koşucu orta saha | Geriden ceza sahasına geç koşular yapar. | otb 1.5, sta 1.5, fin 1, wor 1, lon 0.5 | push 6, run {late, 0.4}, shoot 1.2, rest 0 | Ceza sahasında ekstra adam / arka koruma zayıf, kondisyon |
| i_ap | Oyun kurucu orta saha | Hatlar arasında topu ister, son pası arar. | vis 2, pas 1.5, tec 1, fir 1, dec 1 | push 4, risk 1.45, playmaker 1, dribble 1.15, roam 0.3 | Fırsat yaratma / top kaybı |
| i_hs | Koridor orta sahası | İç koridora kayar, kanatla bek arasından ileri koşar. | dri 1.5, otb 1, tec 1, fir 1, pas 1 | push 8, width 0.45, run {channel, 0.35}, dribble 1.25, shoot 1.2, lane half | Yarım alanda üstünlük / merkez boşalır |
| i_wcm | Kanada açılan orta saha | Kanat oyuncusu içeri girince kanatta genişliği o verir. | sta 1.5, cro 1, pas 1, wor 1, pac 0.8 | push 4, width 0.85, cross 1.1, lane flank (only when that flank has no other flank owner) | Ters kanat/iç forvetle uyum / merkezde 1 kişi eksik |

#### Kanat (WM, W): 6

| id | Name | Description | Anahtar | Engine | Artı / Bedel |
|---|---|---|---|---|---|
| i_wm | Kanat orta saha | Dengeli: kanatta durur, hem pas hem orta. | – | width 0.85, cross 1.2, lane flank | – / – |
| i_w | Açık kanat | Çizgide kalır, adam eksiltip orta yapar. | dri 2, pac 1.5, cro 1.5, acc 1 | width 1, cross 1.5, dribble 1.35, run {behind, 0.2}, lane flank | Bloğu genişletir, orta / kutuda az adam |
| i_iw | Ters kanat | İçe kat edip pas ya da şut arar. | dri 1.5, pas 1, vis 1, tec 1, fla 0.8 | width 0.6, inside 0.6, dribble 1.25, cross 0.8, risk 1.2, shoot 1.15 | Merkeze tehdit / kanat genişliği beke kalır |
| i_if | İç forvet | İçe kat edip kaleye gider, savunma arkasına koşar. | fin 1.5, otb 1.2, dri 1, acc 1, cmp 0.8 | width 0.3, inside 1, run {behind, 0.6}, shoot 1.45, cross 0.45, lane half | Gol tehdidi / orta azalır, bek yalnız kalır |
| i_wp | Kanat oyun kurucu | İç koridora kayar, oyunu oradan yönlendirir. | pas 1.5, vis 1.5, tec 1, fir 1, dec 1 | width 0.35, playmaker 0.8, risk 1.3, roam 0.4, lane half | Yaratıcılık / genişlik yok, top kaybı |
| i_hw | Yarım kanat | İç koridorda yüksekte durur; stoperle bek arasına koşar. | otb 1.5, acc 1.2, fin 1, dec 1, fir 0.8 | push 6, tuck {d 0.9, l 0.45, when final}, run {channel, 0.6}, shoot 1.25, lane half | 3-2-5'in iç forveti / kanadı başkası doldurmalı |

#### On numara (AM): 3

| id | Name | Description | Anahtar | Engine | Artı / Bedel |
|---|---|---|---|---|---|
| i_am | On numara | Hatlar arasında durur; son pas ve şut. | – | push 2, shoot 1.2, risk 1.15, run {behind, 0.25} | Dengeli / – |
| i_ss | Gölge forvet | Forvetin arkasından ceza sahasına koşar. | otb 2, fin 1.5, acc 1, cmp 0.8 | push 9, run {box, 0.75}, shoot 1.45 | İkinci golcü / bağlantı oyunu azalır |
| i_fr | Serbest on numara | Topu almak için sahanın her yerine gider. | vis 1.5, fla 1.5, tec 1, dri 1, fir 1 | roam 1, risk 1.5, playmaker 1, dribble 1.3 | En yaratıcı rol / yapı bozulur; OOP'a uzaktan döner (§4) |

#### Forvet (ST): 7

| id | Name | Description | Anahtar | Engine | Artı / Bedel |
|---|---|---|---|---|---|
| i_st | Santrfor | Dengeli: hem topu tutar hem arkaya koşar. | – | run {behind, 0.5}, hold 0.4, shoot 1.2, aerial 0.3 | – / – |
| i_af | Derin koşu forveti | Sürekli son adamın omzunda durur, arkaya koşar. | acc 1.5, pac 1, otb 1, fin 0.5 | run {behind, 0.9}, shoot 1.25 | Savunmayı geri iter / bağlantı az, ofsayt |
| i_p | Fırsatçı golcü | Ceza sahasında bekler; tek dokunuşla bitirir. | fin 1, ant 1, cmp 0.5 | push 2, run {box, 0.8}, shoot 1.45, dribble 0.6, risk 0.7 | Yüksek xG/şut / oyuna katkı yok |
| i_tm | Hedef santrfor | Uzun ve havadan topları tutar, takımı yukarı taşır. | hea 2, str 2, jum 1.5, bra 1 | hold 1, aerial 1, run {behind, 0.15}, dribble 0.6 | Uzun top/orta hedefi / yavaş, arka koşu yok |
| i_f9 | Sahte 9 | Orta sahaya geri gelir; stoperleri yerinden oynatır. | pas 1.5, vis 1.5, dri 1, tec 1 | drop 12, risk 1.35, playmaker 0.8, dribble 1.2, roam 0.6 | Orta sahada adam fazlası / ceza sahasında kimse yok (needs runners) |
| i_cf | Kanal forveti | Stoperle bek arasındaki kanala koşar, kenara çeker. | acc 1.5, otb 1.2, dri 1, wor 0.8 | width +0.35 drift, run {channel, 0.8}, shoot 1.15, cross 0.9 | Stoperi kenara çeker / merkezde kutu varlığı azalır |
| i_dlf | Bağlantı forveti | Topu geri gelip alır, oyunu bağlar. | pas 1, fir 1, str 1, dec 0.8 | drop 7, hold 0.6, risk 1.2, playmaker 0.5, run {behind, 0.2} | Bağlantı / derin koşu yok |

IP total: 2 + 4 + 7 + 4 + 5 + 6 + 3 + 7 = **38**.

### 2.2 Out-of-possession roles ("Top rakipte"): 23

#### Kaleci (GK): 2

| id | Name | Description | Anahtar | Engine | Artı / Bedel |
|---|---|---|---|---|---|
| o_gkl | Çizgi kalecisi | Kalesinde kalır; arkaya atılan toplara çıkmaz. | ref 1, han 1, pos 1 | keeper 0 | Lob/uzaktan güvenli / yüksek savunmanın arkası açık |
| o_gks | Süpürücü kaleci | Savunma arkasına atılan topları önden karşılar. | one 2, acc 1.5, ant 1, com 1 | keeper 1 (existing sweep logic) | Yüksek çizgiye izin verir / yanlış çıkışta boş kale |

#### Stoper (CB): 3

| id | Name | Description | Anahtar | Engine | Artı / Bedel |
|---|---|---|---|---|---|
| o_cbz | Alan stoperi | Çizgiyi korur; bölgesine gireni alır. | pos 1, con 1 | mark zone, track 0.8, step 0.2 | Dengeli / – |
| o_cbs | Öne çıkan stoper | Önünde topla buluşan forvete hemen basar. | tck 1.5, agg 1, bra 1, acc 1, ant 0.8 | step 0.8, tackle +1, track 0.7, trigger [receive] | Forvet döndürmez / arkası boşalır, faul |
| o_cbc | Kollayan stoper | Çizginin biraz gerisinde kalıp derinliği kapatır. | pac 1.5, ant 1.5, pos 1, con 1 | cover 0.8, depth −2, track 1 | Arkaya top tehlikesi azalır / ofsayt tuzağı bozulur (§4), çizgi önü alan |

#### Bek / Kanat bek (FB, WB): 3

| id | Name | Description | Anahtar | Engine | Artı / Bedel |
|---|---|---|---|---|---|
| o_fbd | Savunan bek | Kanadını tutar, arkaya koşanı izler. | mar 1, ant 1, con 1 | mark zone, track 0.9 (as legacy fb) | Dengeli / – |
| o_fbp | Presçi bek | Rakip kanat topu alınca öne çıkıp erken basar. | acc 1.5, wor 1.5, tck 1.2, sta 1, agg 0.8 | depth +4, press 1.4, step 0.8, trigger [wide], leash 16 | Kanatta top kazanma / arkası, stoper kenara çekilir |
| o_fbn | Daralan bek | Stoperin yanına sokulur; kanadı kanat oyuncusuna bırakır. | pos 2, mar 1.5, hea 1, con 1 | narrow 0.6, depth −1, track 1 | Ceza sahası önü kapalı / orta ve kanat 1'e 1 (needs o_wtr ahead) |

#### Orta saha (DM, CM): 5

| id | Name | Description | Anahtar | Engine | Artı / Bedel |
|---|---|---|---|---|---|
| o_mz | Alan orta sahası | Bölgesini tutar; yakına gelen topa gider. | – | legacy behaviour (mark zone, press 1, track 0.5) | – / – |
| o_scr | Perdeleyen orta saha | Topa gitmez; pas kanallarını kapatır, savunmanın önünü korur. | pos 2, ant 1.5, tea 1, con 1, dec 1 | mark lane, press 0.8, depth −2, leash 8, track 0.8 | Hatlar arası kapalı / rakip orta saha rahat döner |
| o_bwm | Presçi orta saha | Bölgesine gelen topa saldırır, ikili mücadeleye girer. | tck 1.5, wor 1.5, agg 1.2, sta 1, acc 0.8 | press 1.5, step 0.7, trigger [receive, touch], tackle +1 | Top kazanma / arkası açılır, faul, kondisyon |
| o_wcv | Kenarı kapatan orta saha | Topun olduğu kanada kayıp beke yardım eder. | wor 1.5, sta 1, pos 1, tea 1, pac 0.8 | shiftMul 1.6, depth −1 | Kanatta 2'ye 1 savunma / oyunun yönü değişince merkez açık |
| o_trk | Takipçi orta saha | Bölgesinden koşanı ceza sahasına kadar takip eder. | mar 1.5, wor 1.5, sta 1, ant 1, pac 0.8 | mark runner, leash 22, track 1 | Geç koşular kapanır / adamına çekilir, alan boşalır |

#### Kanat (WM, W): 3

| id | Name | Description | Anahtar | Engine | Artı / Bedel |
|---|---|---|---|---|---|
| o_wtr | Geri dönen kanat | Bekin önüne iner; savunmada dörtlü ya da beşli hat kurar. | wor 1, sta 1, tea 0.8 | band 0.33, track 0.8 (side-limited), mark runner on own flank, leash 15 | Kanat kapalı / kontra çıkışı uzak |
| o_wpr | Presçi kanat | Rakip stoper/beke içeriden dışarı doğru basar. | acc 1.5, wor 1.5, sta 1.2, agg 0.8, ant 0.8 | line1, press 1.4, trigger [back, wide, gk], approach from the inside (goal-side point shifted 2 m toward CY) | Önde top kazanma / bek arkası boş, kondisyon |
| o_whi | Yukarıda bekleyen kanat | Savunmaya az katılır, kontra için kenarda bekler. | pac 1, acc 1, otb 0.5 | stayUp 0.8, track 0.1, recover 0.75, react +0.15 | Hızlı kontra / savunmada 10 kişi, bek 2'ye 1 kalır |

#### On numara (AM): 3

| id | Name | Description | Anahtar | Engine | Artı / Bedel |
|---|---|---|---|---|---|
| o_amd | Geri dönen on numara | Orta saha hattına iner; 4-5-1 kurar. | wor 1.5, tea 1.2, pos 1, sta 1 | band 0.4, track 0.6 | Kalabalık orta / kontrada ilk pas uzak |
| o_amp | Pivotu kapatan on numara | Rakibin ön liberosunu gölgesinde tutar. | tea 1.5, pos 1.5, ant 1, wor 1, dec 1 | mark pivot, press 0.9 | Rakip merkezden kuramaz / topa baskı yok |
| o_amh | Presçi on numara | Forvetle birlikte ilk pres hattına çıkar. | wor 1.5, sta 1.5, acc 1, agg 1 | line1, depth +6, press 1.4, trigger [back, gk] | Önde pres ikilisi / orta saha 1 eksik |

#### Forvet (ST): 4

| id | Name | Description | Anahtar | Engine | Artı / Bedel |
|---|---|---|---|---|---|
| o_stp | Presçi forvet | Stoperlere ve kaleciye basar. | wor 2, sta 1.5, acc 1, agg 1, ant 0.5 | line1, press 1.7, trigger [back, gk, touch], track 0.3 | Önde top kazanma / kondisyon, bypass edilince boşluk |
| o_sts | Gölge kapatan forvet | Basmaz; ön liberoya giden pası keser. | tea 1.5, pos 1, ant 1, wor 1, dec 1 | mark pivot, press 0.8, track 0.4 | Rakibi kenara yönlendirir / stoperler rahat |
| o_sth | Yukarıda bekleyen forvet | Savunmaya katılmaz; kontrada ilk pas için bekler. | pac 1, acc 1, otb 1 | stayUp 1, track 0.05, recover 0.6, react +0.15 (legacy af/p behaviour) | Kontra çıkış noktası / savunmada 10 kişi |
| o_std | Geri dönen forvet | Orta saha hattının önüne iner. | wor 1.5, tea 1, sta 1, pos 0.8 | band 0.72, track 0.5 | Kompakt blok / kontrada önde kimse yok |

OOP total: 2 + 3 + 3 + 5 + 3 + 3 + 4 = **23**. **Grand total: 61.**

**Defaults:**

```js
DEFAULT_IP  = { GK:'i_gk', CB:'i_cb', FB:'i_fb', WB:'i_wb', DM:'i_anc', CM:'i_cm', WM:'i_wm', W:'i_w', AM:'i_am', ST:'i_st' }
DEFAULT_OOP = { GK:'o_gkl', CB:'o_cbz', FB:'o_fbd', WB:'o_fbd', DM:'o_scr', CM:'o_mz', WM:'o_wtr', W:'o_wtr', AM:'o_amd', ST:'o_sth' }
```

**Group validity:**

- `IP_ROLES[x].g` lists the IP groups allowed. Area roles allow their own groups. Cross-area roles:
  - `i_wcm` allows CM;
  - `i_hw` allows W, WM and AM;
  - `i_fr` allows AM only;
  - `i_hb` allows DM only;
  - `i_wcb` allows CB only.
- `OOP_ROLES[x].g`:
  - o_mz, o_scr, o_bwm, o_wcv and o_trk allow DM and CM;
  - o_wtr, o_wpr and o_whi allow WM, W and AM (when the AM slot's \|l\| ≥ 0.6);
  - o_amd, o_amp and o_amh allow AM;
  - o_stp, o_sts, o_sth and o_std allow ST.

---

## 3. Valid pairings and coherence

### 3.1 Which IP group a player can take from his OOP group

`ALLOWED_IP_GROUP` is soft: breaking it costs 1.5 in `mapSlots` and shows a UI warning. The hard limits are the distance limits in §1.3.

| OOP group | Allowed IP groups |
|---|---|
| GK | GK |
| CB | CB, DM (a carrying CB that steps up) |
| FB | FB, WB, CB (back three), DM (inverted) |
| WB | WB, FB, CB, WM, W |
| DM | DM, CB (drops in), CM |
| CM | CM, DM, AM, W (wide CM) |
| WM | WM, W, WB, AM |
| W | W, WM, AM, ST |
| AM | AM, CM, ST, W |
| ST | ST, AM, W |

There are two ways to invert a full-back. Both are valid and they do different things:

- **By shape.** The IP formation puts the DL slot into an IP DM slot, so he gets DM IP roles. He is *always* in midfield in possession.
- **By role.** The IP slot stays FB and the role is `i_ifb`. He tucks in only during build-up (bax < 62) and drifts back out later.

The UI explains this in the role card: "Bu oyuncu dizilişte zaten orta sahada; rolü orta saha rolü" (this player is already in midfield in the formation, so his role is a midfield role).

### 3.2 Pairing rules between a slot's IP and OOP roles

These are UI warnings unless marked **hard**:

1. **(hard)** An IP role must suit the IP slot group, and an OOP role must suit the OOP slot group.
2. Stay-high plus far-forward on the same player, for example `o_whi` or `o_sth` with `i_ofb` or `i_wb`, is impossible on the group lists anyway. If a future role allows it, it is blocked.
3. `o_fbn` (narrowing back) with no `o_wtr`, `o_wcv` or WB-style cover on that flank gives the warning "Bu kanatta orta kesen kimse yok" (nobody blocks crosses on this flank).
4. `i_hb` with only 2 IP CBs and no `i_sfb`: fine, he makes the third CB. But `i_hb` plus an IP shape that already has 3 CBs gives the warning "Arada zaten üç stoper var" (there are already three CBs), and his tuck is ignored.
5. `i_f9` with no runner (`run.type` in behind, box or channel) on at least one AM, W or CM gives "Ceza sahasına giren yok" (nobody enters the box).
6. `o_cbc` (covering CB) together with the team `trap` gives "Kollayan stoper ofsayt tuzağını zayıflatır" (the covering CB weakens the offside trap). In the engine, the trap bonus is ×0.5.
7. Two `i_hw`/`i_if` on one side, or `i_wcm` plus `i_w` on one side, are resolved by the lane rules (§3.3).

### 3.3 Shape coherence (`validateShape(t)` → `{ok, errors[], warnings[], fixes[]}`)

The validator works on the **base target positions**: attackShape and defendShape run in "static" mode, with the ball at three reference points: own third (30, 34), middle (52, 34) and final third (80, 50).

**In possession:**

- **Rest defence (hard minimum 2).** Count the outfielders whose IP target is at least 8 m behind the ball at the middle reference, or who have `rest ≥ 0.6`.
  - Fewer than 2: **error**, with an auto-fix. The deepest two slots get `rest = max(rest, 0.6)` at runtime. The UI says "Topu kaybedersek arkada kimse yok" (if we lose the ball, nobody is at the back).
  - Exactly 2: warning, "3 önerilir" (3 recommended).
- **Bodies forward (cap 6).** At most 6 IP targets in the final-third band at the final reference.
  - 7 or more is a warning. At runtime, the extra players' run rates are ×0.5. This is the `forwardCap` in §4.
- **One width provider per flank.** Count `lane: 'flank'` owners per side at the final reference.
  - 0 on a side: warning, "Sol kanatta genişlik yok" (no width on the left).
  - 2 or more: conflict K1 (§3B). It is a warning, not an auto-fix; the penalty is applied in the match.
- **No duplicate spot.** Any two IP base targets closer than 6 m at any reference: warning. At runtime the **lane resolver** in attackShape, after all targets are set, runs O(n²) over off-ball, non-running, non-support players. For each pair closer than 6 m, the lower-priority player moves 7 m along depth: back if he is the deeper one, forward otherwise. Priority: lane owner (flank/half) > tuck role > the rest by slot index.

**Out of possession:**

- **Stay-up cap 2.** At most 2 players with `stayUp ≥ 0.5`. Each extra one counts as `stayUp = 0` at runtime, with a warning.
- **Back line.** At least 4 players in the back band (dD = 0) or covering it (`o_fbn`, `o_cbc`). Fewer: warning, "Arka hat 3 kişi; kanat bekler geri dönmeli" (back line is 3 players; the wing-backs must drop).
  - 3-back shapes count WBs with `o_fbd`/`o_fbn` as back line, because their base dD is 0.1.
- **First pressing line cap 3.** At most 3 players with `line1` (ST, W and AM roles). Extra ones act as `line1 = false`.
- **Tracking holes.** On each flank, at least one of: an FB/WB with track ≥ 0.8, or a WM/W with `o_wtr`. If not: warning, "Sağ kanat korumasız" (the right flank is unprotected).

**Between phases:**

- **Per-player displacement:** IP target to OOP target at the middle reference.
  - Over 30 m: **error**, and the tactic is rejected; `mapSlots` limits normally prevent this.
  - Over 22 m: warning, "Uzun geçiş" (long transition).
- **Team debt** above DEBT0 + 60 m: warning, "Geçiş mesafesi uzun: top kaybında 1 saniyeye kadar geç kalırız" (long transition distance: we will be up to a second late after losing the ball).

`normTactics` calls `validateShape` and stores `t._val`. The engine applies only the runtime auto-fixes. The UI shows the messages. The AI must produce tactics with no errors.

**Important: duplicate flank owners are NOT auto-fixed.** Two players in the same wide lane is a real tactical mistake and must be felt in matches. It is handled by conflict K1 in §3B. The lane resolver only stops two players standing on the exact same spot (< 6 m) in the static shape. It never moves a player out of his lane.

---

## 3B. Koridor ve rol etkileşimi (lane occupancy and role interaction)

Roles are not independent. Where two neighbouring roles stand and run decides whether they help or block each other. This section defines:

- the lane and zone grid;
- what each IP role declares;
- how occupancy is measured (statically for the UI, dynamically in the match);
- 7 conflicts and 4 synergies, each with its detection rule, engine effect, size and UI message;
- how team instructions interact with the lanes;
- a test plan showing that each one is felt in matches.

**Size rule:**

- each conflict costs about **−0.05 to −0.15 xG per match**, for us or as extra xG against;
- each synergy gives about **+0.04 to +0.10**;
- several conflicts stack additively, but the total lane penalty per team is capped at −0.35 xG (§3B.6).

### 3B.1 Grid

Everything is in the team frame. `s` is the player's side, −1 for left and +1 for right.

**5 lanes** by `ay`:

| Lane | id | `ay − CY` |
|---|---|---|
| sol kanat | `LW` | < −18 |
| sol iç koridor | `LH` | −18 .. −6 |
| merkez | `C` | −6 .. +6 |
| sağ iç koridor | `RH` | +6 .. +18 |
| sağ kanat | `RW` | > +18 |

**4 zones** by `ax`:

| Zone | id | ax |
|---|---|---|
| kurulum (build-up) | `Z1` | < 35 |
| orta (middle) | `Z2` | 35 .. 70 |
| son üçlük (final third) | `Z3` | 70 .. 88 |
| ceza sahası (box) | `Z4` | > 88, and \|ay − CY\| < 20 |

Roles declare lanes relative to their side: `W` (own wide), `H` (own half-space), `C`, `oH` and `oW`. The engine resolves them with `s`.

### 3B.2 Declarations: `occ` on every IP role

```js
/** occ: where the role STANDS (hold) and where it RUNS (run), per phase of the attack.
 *  phase 'build' = ball in Z1/Z2 (bax < 62); 'final' = ball in Z3/Z4 (bax ≥ 62). w = share of time (0..1). */
occ: { build: [[lane, zone, w], ...], final: [[lane, zone, w], ...], run: [[lane, zone, w], ...] }
```

The values below are what T2 writes into `IP_ROLES`. They are also the source for the static check and the UI lane overlay. `w` is the default 1 unless shown.

Full-back options (the user's set: stay home, overlap outside, underlap inside, invert):

| Role | build | final | run |
|---|---|---|---|
| i_sfb Geride kalan bek (stays home) | W Z1 | W/H Z1–Z2 (stays behind) | – |
| i_fb Bek | W Z2 | W Z2 0.6, W Z3 0.4 | W Z3 0.4 (outside) |
| i_ofb Bindiren bek (outside) | W Z2 | **W Z3** | **W Z3–Z4 edge 0.8, outside the wide player** |
| **i_ufb İçeriden bindiren bek** (inside, new, see below) | W Z2 | H Z2 | **H Z3–Z4 0.7, inside the wide player** |
| i_ifb İçe kayan bek (inverts) | **H/C Z2** (beside the DM) | H Z2 | – |
| i_pwb Oyun kurucu bek | W Z2 | **H Z3** | H Z3 0.3 |
| i_wb Kanat bek | W Z2 | **W Z3** | W Z3–Z4 0.6 |

**New IP role, the underlap option.** This brings IP to 38 roles and the total to 61; the counts in §0 and §2 are updated.

| id | Name | Description | Anahtar | Engine | Artı / Bedel |
|---|---|---|---|---|---|
| i_ufb | İçeriden bindiren bek | Kanat oyuncusu kenardayken onun içinden, iç koridordan ceza sahasına koşar. | otb 1.2, sta 1.2, pas 1, dec 1, acc 0.8 | push 10, width 0.7 (build), run {underlap, 0.7}, cross 0.7, cutback weight ×1.3, rest 0, lane flank (build) → half (final) | Açık kanatla ideal; iç koridorda adam fazlası / arkası boş, kayıpta merkeze yakın ama kanat açık |

Groups: FB, WB. Family: inside. No LEGACY_MAP entry uses it.

Wide-player options (stay wide, cut inside, drift into the half-space):

| Role | build | final | run |
|---|---|---|---|
| i_wm Kanat orta saha | W Z2 | W Z3 | – |
| i_w Açık kanat (stays wide) | W Z2 | **W Z3** | W Z3–Z4 0.2 |
| i_iw Ters kanat (cuts inside with the ball) | W Z2 | W Z3 0.4, **H Z3 0.6** | – |
| i_if İç forvet (cuts in, runs at goal) | W/H Z2 | **H Z3** | H/C Z4 0.6 |
| i_wp Kanat oyun kurucu (drifts into the half-space) | H Z2 | **H Z2–Z3** | – |
| i_hw Yarım kanat | H Z2 | **H Z3** | H Z4 0.6 (channel) |
| i_wcm Kanada açılan orta saha | H Z2 | W Z3 (only when no other W owner) | – |

Midfield and attack:

| Role | build | final | run |
|---|---|---|---|
| i_anc / i_hb | C Z1–Z2 | C Z2 | – |
| i_dlp, i_reg | C Z2 (deep) | C/H Z2 | – |
| i_cm | H/C Z2 | H Z2–Z3 0.5 | – |
| i_box | H Z2 | H Z3 | **C/H Z4 0.4 (late)** |
| i_ap | H/C Z2 | **C Z3 (between the lines)** | – |
| i_hs | H Z2 | **H Z3** | H Z4 0.35 (channel) |
| i_am | C Z3 | C Z3 | C Z4 0.25 |
| i_ss | C Z3 | C Z3 | **C Z4 0.75** |
| i_fr | free: counts 0.5 in C Z3, 0.25 in each H Z3 | | |
| i_st | C Z3–Z4 | C Z4 | C Z4 0.5 (behind) |
| i_af | C Z4 (on the line) | C Z4 | **C/H Z4 0.9 (behind)** |
| i_p | C Z4 | C Z4 | C Z4 0.8 |
| i_tm | C Z4 | C Z4 | – |
| i_f9 | **C Z3 (drops 12 m)** | C Z2–Z3 | – |
| i_dlf | **C Z3 (drops 7 m)** | C Z3 | C Z4 0.2 |
| i_cf | H Z3–Z4 | H Z4 | **H Z4 0.8 (channel)** |

**Static occupancy** (for `validateShape` and the UI):

```
O[phase][lane][zone] = Σ over the 10 outfield slots of w for each declared cell (hold), resolved by side.
R[lane][zone]        = the same for run cells.
```

**Dynamic occupancy** (in the match):

- `laneScan(m, T)` runs every 0.5 s for the team in possession, and only while `c.inPoss`.
- It counts teammates by their **current position** and, for players with an active `run` or `ovl`, by their **run target** too.
- Output: `T.lane = { n[5][4], nearW[side] (pairwise distance of the two closest teammates in each wide lane, Z2–Z3), emptyT[side] (seconds the wide lane has had no teammate ahead of bax − 10 during this possession), box (teammates in Z4 or running into it), behindRuns (count of run.go of type behind or channel in the last 10 s) }`.
- Cost: O(10) per scan.

Conflicts use **both** checks:

- the static check decides whether the conflict exists for this tactic, which is what the UI warns about;
- the dynamic check decides whether its effect is active **right now**, which is what makes it felt in the match.

This way a conflict only bites when the play actually reaches that lane.

### 3B.3 Conflicts ("çakışmalar")

Every conflict has an id (`K1`..`K7`) used in the code, the report and the UI.

#### K1: Kanat sıkışması (both players in the same wide lane)

The user's example: a touchline winger (`i_w`, `i_wm`, `i_wb`) with an outside-overlapping full-back (`i_ofb`, `i_wb`, or `i_fb` at reduced strength) on the same side.

- **Static:** on side s, `O.final[W][Z3] + R[W][Z3] ≥ 1.7`.
  - Counts: i_w 1 + i_ofb 0.8 run + 1 hold = conflict; i_w + i_fb = 1 + 0.4 + 0.4, which is mild (strength 0.5).
  - Two WB-type owners on one side is the same conflict.
  - Strength `k = clamp((sum − 1.2) / 1.0, 0, 1)`.
- **Dynamic:** the effect is active when the ball is in Z2–Z3 on side s and `nearW[s] < 10 m`. With team `width` 1 the threshold is 12 m.
- **Engine effects**, all multiplied by k, while active:
  1. *Fewer passing options:* in `decide()`, a pass to a teammate in the same wide lane within 10 m of another teammate gets value ×(1 − 0.15k), and `passProb` ×(1 − 0.04k) because the receiver's marker is also near the other player.
  2. *Runs block each other:* the overlap trigger chance is ×(1 − 0.5k). An overlapper running into a spot within 5 m of the winger gets urg ×0.6 for 1 s, and his run target is pushed 4 m back.
  3. *Slower attacks:* the carrier's `decT` is ×(1 + 0.12k) while he is in that lane.
  4. *Easier double team:* in the opponent's `defendShape`, when the carrier is in the crowded lane, the second presser doubles the carrier instead of cutting a lane, and that presser's tackle rate is ×(1 + 0.1k). Two defenders can watch two attackers in one lane at once.
- **Size:** −0.06 to −0.12 xG for, plus a few more turnovers in the wide area (+0.03 xGA from counters).

#### K2: Boş kanat (empty wide lane)

The user's example: an inside forward or other inside role (`i_if`, `i_iw` mostly, `i_wp`, `i_hw`), plus an inverted or inside full-back (`i_ifb`, `i_pwb`, `i_ufb` in the final phase, or `i_sfb`, who stays deep), with no other width owner (`i_wcm`, a WB) on that side.

- **Static:** on side s, `O.final[W][Z3] + R[W][Z3] < 0.45`. Strength `k = 1 − sum / 0.45`.
- **Dynamic:** the effect is active when `emptyT[s] > 4 s` in the current possession and the ball is in Z2–Z3.
- **Engine effects:**
  1. *The defence can narrow for free:* in the opponent's `defendShape`, their `halfW` on side s is ×(1 − 0.1k). They shift 0–3 m inward with no width cost. Our central passes are blocked more, through the existing `laneBlocked` and `passProb`.
  2. *Crosses drop:* cross options from side s are ×(1 − 0.5k). Crosses that are taken come from the half-space at a worse angle, so the `crossMul` half-space factor is 0.85.
  3. *No switch target:* switch passes toward side s have no receiver anyway. Their value also gets −0.002 so that the AI stops floating them.
  - If **both** wings are empty ("dar hücum", narrow attack), the opponent's halfW is ×(1 − 0.15) in the final third, with no width cost to them.
- **Size:** about −0.08 xG for one empty side, about −0.15 for both.

#### K3: Aynı bölgede iki oyun kurucu (two playmakers in one zone)

Two players with `playmaker ≥ 0.8` or `drop ≥ 7` (i_f9, i_dlf, i_ap, i_fr, i_reg, i_dlp, i_wp) whose hold cells overlap.

- **Static:** for some cell, the sum of their `w` is ≥ 1.4 (same lane and zone). Example: i_f9 and i_ap both in C Z3; i_dlp and i_reg both in C Z2.
- **Dynamic:** the effect is active when both are within 7 m of each other and both are "coming short" (`drop` or roam active, i.e. not running) for more than 2 s.
- **Engine effects:**
  - a pass from one to the other gets value ×0.85, because it breaks no line;
  - the second player's `supportSpot` search excludes points within 8 m of the first, so he goes somewhere less useful (outside the declared cell);
  - the `playmaker` vision bonus (`visP`) is applied only to the one on the ball.
- **Size:** −0.05 to −0.08 xG.

#### K4: Boş ceza sahası (empty box)

Both strikers drop (i_f9 + i_dlf, or i_f9 + i_f9). Or a single striker drops and no AM, W or CM has a box, late or behind run.

- **Static:** `O.final[C/H][Z4] + R[*][Z4] < 1.2`. Strength `k = 1 − sum / 1.2`.
- **Dynamic:** when the ball reaches Z3 and a cross, cutback or through ball is available, count `T.lane.box`. The effect is active when box ≤ 1, or box = 0 for full strength.
- **Engine effects:**
  - cross and cutback values are ×(1 − 0.45k) (this generalises §4 #4);
  - the opponent CBs are not pinned, so their line is +3k m and they step out more (`step` +0.2k);
  - shots from Z3 stay as today, but there are fewer big chances.
- **Size:** −0.08 to −0.15 xG.

#### K5: Arkaya koşan yok (no runs in behind)

- **Static:** the sum of run rates of type behind or channel over the outfield is < 0.6. For example: i_tm, i_iw ×2, i_am, i_cm.
- **Dynamic:** `behindRuns = 0` in the last 10 s of possession in Z2–Z3.
- **Engine effects:** the opponent can hold a higher, more compact line without risk:
  - their `lineX` is +4·k m, with `k = 1 − runSum / 0.6`;
  - their front is +2·k m;
  - our through-ball option value is ×(1 − 0.3k), as nobody is moving.
- **Size:** −0.05 to −0.10 xG. Partly offset: our long balls to a target man (i_tm) are unaffected.

#### K6: Açık bek arkası (both full-backs high)

- **Static:** both FB/WB slots have IP roles with W Z3 hold or run of 0.6 or more (i_ofb, i_wb, i_ufb), and the rest defence has no width cover. Width cover means any of:
  - an `i_sfb`;
  - 3 IP CBs (including i_hb, or an IP shape with 3 CBs);
  - a DM/CM with OOP `o_wcv`.
- **Dynamic:** at the moment we lose the ball, both FBs are more than 8 m ahead of the ball.
- **Engine effects:**
  - for the opponent's counter window (7 s, or 4 s if they don't use `counter`), forward passes into our wide lanes in Z2–Z3 (their frame) with no defender within 12 m get v +0.004, the same size as the existing through-ball bonus;
  - their wide players get the counter `urg` (0.9).
  - Our FBs' recovery already costs time (react, debt), which stays.
- **Size:** +0.08 to +0.15 xGA, mostly counter shots.

#### K7: Odak boşa gidiyor (focus into an empty or crowded lane)

The team instruction `focus` points at a side or lane that the roles leave empty (K2 on that side) or crowded (K1 on that side). See §3B.5. This is not a separate penalty: it **multiplies** K1 or K2 on the focus side by 1.5.

### 3B.4 Synergies ("uyumlar")

Synergies use the same detection. The effect is the opposite kind: a **2-on-1** with a real decision for the defender. The bonuses are small and only active while the pair is actually in place.

**Generic rule: adjacent-lane support.**

- When the carrier is in lane X, Z2–Z3, and a teammate is in the **adjacent** lane (W↔H) within 6–15 m, level or ahead, the nearest defender has to respect the pass.
- His closing distance is +0.5 m, and his tackle approach is delayed by 0.2 s.
- The carrier's dribble success is +4%.
- This is the positive mirror of K1, where both players are in the **same** lane.

| id | Pairing (same side) | Detection | Extra effect | Size |
|---|---|---|---|---|
| S1 | Açık kanat (i_w/i_wm) + İçeriden bindiren bek / İçe kayan bek / Oyun kurucu bek (i_ufb, i_ifb, i_pwb) | static: W owner + H occupant from the FB; dynamic: the generic rule | underlap trigger ×1.3; the cutback from the underlapper gets ×1.2 option value; pass W→H passProb +3% | +0.05 to +0.10 |
| S2 | İç forvet / Ters kanat / Yarım kanat (i_if, i_iw, i_hw, i_wp) + Bindiren bek / Kanat bek (i_ofb, i_wb) | static: H owner from the winger + W from the FB | overlap trigger ×1.3 while the winger carries in H; crosses from the overlapper have +1 box target (the IF arrives) | +0.05 to +0.10 |
| S3 | Sahte 9 / Bağlantı forveti + at least 2 runners in behind or channel (i_if, i_hw, i_ss, i_cf, i_box) | static | when the f9 drops > 8 m and an opposing CB steps with him (`step`), runners' run chance ×1.3 for 3 s | +0.04 to +0.08 |
| S4 | Asymmetric full-backs: one high (i_ofb, i_wb, i_ufb) + one staying (i_sfb, i_ifb) | static | no bonus: this **avoids K6**; the UI names it as a good pattern | – |

### 3B.5 Team instructions and lanes

| Instruction | Interaction with role lanes |
|---|---|
| `focus: 'left'/'right'` | Today it adds +0.0012 to passes to that side, ×1.15 to crosses from it, and shifts the shape 3 m. **New:** K1 or K2 on the focus side is ×1.5 (K7), and S1 or S2 on the focus side is ×1.25. UI: "Sola yükleniyoruz ama solda genişlik yok" (we load the left but have no width there) |
| `focus: 'centre'` | Today halfW ×0.88 and crosses ×0.8. **New:** K2 (either side) is ×1.3, because a central focus with no wide outlet makes the block narrower still. K3 is ×1.3 (more traffic in C) |
| `focus: 'half'` (**new value**, "iç koridorlar", the half-spaces) | Pass value +0.0012 to teammates in LH/RH; crosses ×0.9; shape halfW ×0.95. Needs at least 1 H occupant per side in the final phase (static); otherwise it is wasted (no bonus) and the UI warns. Add `'half'` to the `normTactics` focus list and to `chances` familiarity |
| `focus: 'mixed'` | Neutral; conflicts at ×1 |
| `width` 1..3 | Scales `halfW` for lane owners. Width 3 with K2 on a side does nothing for that side; the UI warns "Geniş oyna talimatı var ama sağda kanatta kimse yok" (you told the team to play wide but nobody is on the right wing). Width 1 makes the K1 distance threshold 12 m (more crowding) |
| `cross` 0..2 | K2 and K4 hurt more with cross 2 (crossing into nobody): the cross penalty factor is applied before the instruction's ×1.75, so it scales naturally |
| `direct` 3 | K5 is ×1.3 (long balls with nobody running in behind) unless an `i_tm` is present |
| `counter` / defensive `cpress` | K6 counter window +1 s for the opponent when *they* have `counter` |

### 3B.6 Implementation (T2)

- **`roles2.js`:** `occ` on every IP role (§3B.2); `laneStatic(t)` → `{O, R, conflicts: [{id, side, k}], synergies: [{id, side}]}`. `validateShape` includes these as warnings (never errors).
- **`engine.js`:**
  - at `mkTeam` / `setTactics` / subs, store `T.lanesStatic = laneStatic(T.tac)`;
  - add `T.lane` (dynamic);
  - add `T.laneStats = {K1..K7: secondsActive, S1..S4: secondsActive}` for the report.
- **`brain.js`:**
  - `laneScan(m, T)` is called from `offBallTargets` every 0.5 s (clock-gated);
  - `laneMods(m, T, p)` returns `{passMul(q), probMul(q), decTMul, crossMul, throughMul, ovlMul, ulMul}` for the carrier and is used in `decide()`;
  - in `defendShape`, read the **opponent's** `T.lane` and `T.lanesStatic` for K1 (double team), K2 (halfW), K4 (step and line), K5 (line and front) and K6 (counter wide bonus; read in `decide()` of the countering team).
- **Cap:** the sum of the active lane multipliers on a single pass or cross option is clamped to ×0.6..×1.25, and the team-level line and halfW shifts to ±5 m / ±15%.
- **Report:** `report().teams[i].lanes = {conflicts: [{id, side, min (minutes active)}], synergies: [...], occupancy: n-avg[5][4]}`. New `factors` lines (§3B.7) fire when a conflict was active for ≥ 15 min and its measured cost clearly showed: for example, K1 when crosses completed on that side are < 20% and wide turnovers ≥ 6.

### 3B.7 UI (T5)

1. **Pitch markers** (tactics screen and in-match Taktik panel, in the "Top bizde" and "Geçiş" views):
   - with the lane overlay on, each of the 5 lanes × Z3 shows the static occupancy;
   - a **crowded** cell (K1, K3, sum ≥ 1.7) gets an amber hatched fill and a "2" badge;
   - an **empty** wide or box cell (K2, K4) gets a dashed red outline and the label "boş" (empty);
   - synergy pairs get a thin turquoise connector between the two discs;
   - in the role picker, hovering a candidate role previews the overlay change live.
2. **Validator strip:** each conflict is an amber warning with a "Düzelt" (fix) button suggesting the smallest fix. Messages (Turkish, plain):

   | id | Message | Suggested fix |
   |---|---|---|
   | K1 | "Sol kanatta iki oyuncu aynı koridora koşuyor: birbirlerinin yolunu kapatırlar." (two players run into the same lane on the left wing and block each other) | FB → İçeriden bindiren bek, or winger → Ters kanat |
   | K2 | "Sağ kanat boş: hücum daralır, orta gelmez." (the right wing is empty: the attack narrows and no crosses come) | winger → Açık kanat, or FB → Bindiren bek |
   | K3 | "Sahte 9 ve oyun kurucu aynı yere geliyor." (the false 9 and the playmaker come to the same spot) | one of them → a runner role |
   | K4 | "Ceza sahasına giren yok." (nobody enters the box) | a striker → Fırsatçı golcü, or AM → Gölge forvet |
   | K5 | "Savunma arkasına koşan yok; rakip çizgisini rahatça yükseltir." (nobody runs in behind, so the opponent can push its line up freely) | ST → Derin koşu forveti |
   | K6 | "İki bek de yükseliyor: kontrada kanatlar açık." (both full-backs push up, leaving the flanks open on the counter) | one FB → Geride kalan bek, or DM OOP → Kenarı kapatan orta saha |
   | K7 | "Sola yükleniyoruz ama solda genişlik yok." (we load the left but have no width there) | focus → mixed |

3. **Assistant note** (Newsreader assistant box on the tactics screen; pre-match): the top 1–2 conflicts by size in plain Turkish, plus one synergy when present ("Sol bekin içeriden koşusu açık kanatla iyi çalışır." = the left back's inside run works well with the wide winger). The text comes from `sel.laneAdvice()`.
4. **Analysis tab** (post-match report and in-match stats):
   - a "Koridorlar" card with a 5×4 heat grid of average occupancy;
   - each active conflict with its minutes and the measured symptom, for example "Sol kanat sıkışık: 34 dk, sol kanattan 9 top kaybı, 2/11 orta" (left wing crowded: 34 minutes, 9 turnovers on the left, 2 of 11 crosses completed);
   - the match `factors` reasons (§3B.6).

### 3B.8 Test plan: each conflict must be felt

Add these to `tests/match-effects.mjs` as `LANE_VARIANTS`. Each pair below is played on the **same seeds**, 120 matches per variant (lane effects are small, so they need more matches than the ±0.25 noise of 40). Opponent: the default tactic.

| Test | Variant A (conflict) | Variant B (control: same roles count, no conflict) | Expect (A − B) |
|---|---|---|---|
| T-K1 | left: i_w + i_ofb | left: i_w + i_ufb | xG −0.05..−0.15; left-lane turnovers ↑ ≥ 15%; left overlaps completed ↓; carrier decT in LW ↑; opponent double-teams in LW ↑ |
| T-K2 | left: i_if + i_ifb (right side unchanged) | left: i_if + i_ofb | xG −0.05..−0.12; crosses from the left ↓ ≥ 30%; opponent average halfW on the left ↓ ≥ 1.5 m |
| T-K2b | both sides i_if + i_ifb | both sides i_if + i_ofb | xG −0.10..−0.15 (cap check) |
| T-K3 | ST i_f9 + AMC i_ap | ST i_f9 + AMC i_ss | xG −0.05..−0.10; ST↔AM passes ↑ but progressive passes ↓ |
| T-K4 | 4-4-2: i_f9 + i_dlf | i_f9 + i_af | xG −0.08..−0.15; cross completion ↓; big chances ↓ |
| T-K5 | ST i_tm, AML/AMR i_iw, AMC i_am | ST i_af, same others | xG −0.05..−0.10; opponent average lineX ↑ ≥ 2.5 m; our offsides ↓ |
| T-K6 | i_ofb both sides, no width cover | i_ofb left + i_sfb right | xGA +0.08..+0.15; counter shots against ↑; xG for roughly equal (within ±0.05) |
| T-K7 | K2 on the left + focus left | K2 on the left + focus mixed | the K2 cost ×1.3..×1.7 |
| T-S1 | i_w + i_ufb | i_w + i_sfb | xG +0.04..+0.10; underlaps and cutbacks ↑ |
| T-S2 | i_if + i_ofb | i_if + i_sfb | xG +0.04..+0.10; overlaps and crosses to the far post ↑; check that xGA rises a little (cost) |
| T-S3 | i_f9 + i_if ×2 | i_f9 + i_w ×2 | xG +0.04..+0.08 |

Pass criteria:

1. Each conflict's ΔxG (or ΔxGA for K6) has the expected sign, its magnitude is within the band, and its 90% bootstrap interval excludes 0.
2. Each conflict shows its **symptom metric** in the intended direction. The engine must log these: wide turnovers per lane, crosses per side, opponent halfW and lineX averages, overlap and underlap counts, double-team count, decT averages per lane, box count at crosses.
3. Each conflict's `T.laneStats` active time is > 10 min in A and < 3 min in B, so the detection itself works.
4. Each synergy is positive but ≤ +0.10. No pairing becomes "always pick": for every side, the best FB × wide-player pair minus the second-best is ≤ 0.12 xGD.
5. An all-conflicts stack (K1 left, K2 right, K4, K5) totals between −0.25 and −0.35 xG, which shows the cap works.
6. Unit tests (`match-roles2.test.mjs`): `laneStatic` returns exactly the expected conflict and synergy ids for 12 hand-built tactics, including the user's three examples. There is no K-warning on any preset except the one documented cost.

---

## 4. Balance rules

Every role's benefit and cost is in the tables in §2. Below are the effects most likely to be exploited, with their caps. Each cap is enforced in the engine, not only in the UI.

| # | Exploit | Why it is attractive | Cap / counter-cost (engine) |
|---|---|---|---|
| 1 | Everybody forward in IP (5 runners plus 2 overlapping backs) | More bodies in the box mean more xG | `forwardCap`: max 6 players with `ax > bax + 5` at once; extra run starts ×0.5. Rest-defence floor of 2 (§3.3). The reaction delay plus debt make counters against them real. Target: xGA +0.15 or more for a "7 forward" tactic |
| 2 | Stay-up forwards and wingers OOP (front 3 never defend) | Counters with the opponent only 7 back | stayUp cap 2. Each stay-up player removes a body from the block, which raises the opponent's progression (measure). `o_whi`/`o_sth` react +0.15 s; recover ×0.6–0.75 |
| 3 | Pressing-role stacking (o_stp + 2× o_wpr + o_amh + 2× o_bwm) | Many high regains | `line1` cap 3. Extra pressers from triggers are capped at `nPress + 1` per tick. Each pressing-role player: stamina drain ×1.15 while `p.press`, foul ×1.1. Bypassing: when a press is beaten (the ball passes the presser line), line1 players get `react +0.2` |
| 4 | Strikerless (i_f9 + i_ss + 2× i_hw) | FM26 showed defenders over-mark strikers and leave dropping players free | Handover rule: an opponent standing between our lines (`ax` between our line and front, \|ay − CY\| < 18) for more than 1.5 s is taken by the nearest OOP DM/CM with mark ≠ none (zone weight 0.6), and the CB does not follow beyond `leash`. Box-presence check: with no player in the box when a cross is on, cross value ×0.6. Test variant "forvetsiz" (strikerless) must stay within ±0.3 xGD |
| 5 | Huge shape flip (IP 2-3-5 / OOP 5-4-1) | Attack with 5 and defend with 5 | Per-player displacement limit (30 m error, 22 m warning). Team debt adds to react. Familiarity for both shapes is learned separately, and transitions learn slower with high debt (§5) |
| 6 | Inverting both full-backs plus both wingers inside | Massive central overload | Lane resolver: no duplicate spots. Conflict K2 on both sides (§3B.3): crosses ×0.5 and the opponent narrows for free. Losing the ball with both FBs inside leaves the flanks empty: their OOP target is ≥ 20 m away, and debt and react apply |
| 7 | Covering CB plus high line (o_cbc) | Never beaten in behind | The cover player stands deeper, which plays opponents onside: offside line = min(line, cover player). The trap bonus is ×0.5 with any `o_cbc` |
| 8 | Stepping CB/FB (o_cbs, o_fbp) everywhere | Wins the ball before forwards can turn | At most 1 `step` event per line every 3 s. While a stepper is out, his slot is empty: the line does not shift to cover for 1.0 s minus `tea·0.5` |
| 9 | Man-tracking midfielder (o_trk) dragged anywhere | Shuts down a star | Leash 22 m. Beyond it he lets go and returns with urgency 0.9. The zone he left is not covered by others for 1 s |
| 10 | Sahte 9 or Serbest on numara roam with no defensive cost | Free creativity | OOP recovery starts from where he actually is (roam), so react + distance is a real cost. `i_fr` adds react +0.15 on losing the ball. `roam` is capped at 1 |
| 11 | Aerial stacking (i_tm + i_ofb ×2 + cross 2) | Crossing spam | Existing cross-target preference only +0.04 (unchanged). Crossing teams' xG per cross already calibrated. Check: "kanat oyunu" preset within ±0.5 |
| 12 | Free in-match role changes every 5 minutes (micro-management) | Switch IP role by game state | An in-match role change applies the player's familiarity for the new role (§5). A role he has never played starts at 35–60%. Each change emits a `tactic` event. The AI uses the same rules |

General rules:

- No role gives a flat attribute bonus. Roles change **where** a player stands and **which actions** he picks, never how well he executes them.
- Role multipliers are clamped:
  - shoot, dribble and cross: 0.4–1.6;
  - risk: 0.6–1.6;
  - press: 0.6–1.8;
  - push: −6 to +20 m;
  - drop: 0–12 m.
- Player instructions still multiply on top, and the result is clamped again to the same bounds ×1.15.

---

## 5. Familiarity interaction (with T4)

The UI already has the areas `shapeIn` ("Top bizdeyken şekil", shape with the ball) and `shapeOut` ("Top rakipteyken şekil", shape without the ball). The design below extends T4's data so that the engine can read it.

### 5.1 Data (T4 owns it, in the World)

```js
club.tacFam = {
  shapeIn:  { [ipFormationId]: 0..100 },   // per IP shape actually used (ipFormation ?? formation)
  shapeOut: { [formationId]:   0..100 },
  areas:    { mentality, passing, tempo, press, engage, line, buildup, chances, transition, setpieces: 0..100 },  // as today
}
player.roleFam = { [roleId]: 0..100 }      // both i_* and o_* ids; missing = not learned
```

### 5.2 Learning rules

| Event | shapeIn / shapeOut | roleFam |
|---|---|---|
| Match played with that shape or role (≥ 30 min) | +4 × (1 − v/110) | +5 × (1 − v/110), minutes-weighted |
| Training week | `tactical`/`attack` → shapeIn, `tactical`/`defence` → shapeOut: +2 to 5 by assistant coach quality (T4's existing assistant effect) | `tactical` / `matchprep` sessions: +1.5 for every role the player is set to in the saved tactic |
| Not used for a week | −1 (floor: 50% of the peak value) | −0.5 (floor: 50% of the peak) |
| Transition area | grows like the other areas, but ×(1 − 0.3·clamp((debt − DEBT0)/150, 0, 1)) | – |

**Start value for a new role** (first time assigned):

```
start(r) = clamp(max( 25 + 30*posFit(pos, roleGroup),
                      max over known roles r'  roleFam[r'] * SIM(r, r') ), 15, 85)
SIM: same "family" (table below) 0.8 · same area, same phase 0.55 · same area, other phase 0.35 · otherwise 0.15
```

Role families, for the similarity:

- **width:** i_fb, i_ofb, i_wb, i_wm, i_w, i_wcm;
- **inside:** i_ifb, i_pwb, i_ufb, i_iw, i_if, i_wp, i_hw, i_hs;
- **build:** i_cb, i_bpd, i_ccb, i_hb, i_anc, i_dlp, i_reg, i_gkb;
- **runner:** i_box, i_ss, i_af, i_p, i_cf;
- **link:** i_ap, i_am, i_fr, i_f9, i_dlf, i_tm, i_st, i_cm;
- **block:** o_cbz, o_cbc, o_fbd, o_fbn, o_mz, o_scr, o_wtr, o_amd, o_std;
- **press:** o_cbs, o_fbp, o_bwm, o_wpr, o_amh, o_stp;
- **mark:** o_trk, o_amp, o_sts, o_wcv;
- **counter:** o_whi, o_sth;
- **gk:** i_gk, i_gkb, o_gkl, o_gks.

**Migration for old saves.** Each player gets a `roleFam` seeded from his most-played legacy role, through LEGACY_MAP: the IP and OOP ids each get 70, plus 10 × years at the club, capped at 90. Shape familiarity is seeded from `t.familiarity` for the current formation, with shapeIn = shapeOut = value.

### 5.3 How a role change affects familiarity

- Changing a role in the UI does **not** reduce any stored value. The player simply uses the new role's value. If he has never played it, that value is the start value above. The UI shows the drop at once: "Rol uyumu %82 → %48".
- Changing `ipFormation` only switches which `shapeIn` entry is used, and the same for `formation` and `shapeOut`. If you change only the IP shape, the defensive familiarity stays intact. This is the key benefit of the split, and the UI should say it.
- Changing the IP slot mapping (a swap) counts as a role change for both players.

### 5.4 Engine input and effects

`team.familiarity` may stay a number (legacy: applied to everything). It may also be an object:

```js
{ overall: 0..1, shapeIn: 0..1, shapeOut: 0..1, transition: 0..1, players: { [pid]: { ip: 0..1, oop: 0..1 } } }
```

Today `T.fam` is stored in `mkTeam` but **never read** by the engine. These are the effects to add. Each one is capped so that 0% against 100% familiarity is worth at most about 0.35 xGD over a match:

| Effect | Formula | Where |
|---|---|---|
| Transition reaction | `0.45 × (1 − famPhase)` s in `react` | §1.4 |
| IP positioning noise | target jitter σ = 0.6 + 2.4 × (1 − shapeIn·0.5 − ipRoleFam·0.5) m, redrawn every 3 s | attackShape, before setT |
| IP run timing | `offTiming(p)` × (0.85 + 0.15·ipRoleFam) | brain.js offTiming |
| OOP line coherence | back-line step-up spread: each back-line player's line offset ± (1 − shapeOut)·2.5 m; trap teamwork term × (0.8 + 0.2·shapeOut) | defendShape |
| OOP role execution | press trigger detection chance = 0.6 + 0.4·oopRoleFam; leash × (0.8 + 0.2·oopRoleFam) | defendShape |
| Role drift | with ipRoleFam < 0.4, 15% of ticks use the slot group's default role targets instead | attackShape |

Gate: the "familiarity 0.4 vs 0.9" variant gives about −0.25 to −0.35 xGD (see §7).

---

## 6. UI concept (for T5)

### 6.1 Pitch with two views

- A segmented control above the pitch: **[Top bizde] [Top rakipte] [Geçiş]** (with the ball, without the ball, transition). Keyboard: 1, 2, 3. It is a roving `role="radiogroup"`.
- **Switching** animates each shirt disc from its position in one shape to the other. Positions come from `sel.shapePreview(t)`, which returns `[{pid, slotIdx, ip:{x,y}, oop:{x,y}}]` from T2's static shape evaluation at the middle reference.
  - Use 650 ms `cubic-bezier(.3,.7,.2,1)` with a stagger of 15 ms per index, sorted from back to front.
  - Under `prefers-reduced-motion` the discs cross-fade instead of moving.
- **Geçiş view:** both positions are drawn. The disc stays at the OOP position, a ghost disc sits at the IP position, and an arrow joins them.
  - The arrow is only drawn for displacements of 8 m or more.
  - Arrow colour: neutral below 15 m, amber from 15 to 22 m, red above 22 m.
  - A footer shows "Geçiş mesafesi: kısa / orta / uzun" and the debt in metres.
- Each disc shows the surname and a role chip for the current view. In Geçiş view the chip reads `IP rolü ▸ OOP rolü`, for example "İçe kayan bek ▸ Daralan bek".
- **Lane overlay** (toggle): five vertical lanes and four bands, drawn faintly. IP lane owners get a small flank or half-space marker.
- The **formation selectors** sit in the masthead: "Top rakipte: 4-2-3-1 ▾" and "Top bizde: 3-2-5 ▾". The IP list shows the suggested pairings (§1.2) first, then all the others.
- **Swap in the IP view:** dragging disc A onto disc B in "Top bizde" swaps their IP slots, calling `act.swapIpSlot(a, b)`. An invalid swap snaps back with the validator's message.
- **Validator strip** under the pitch: errors in red (the tactic cannot be saved), warnings in amber, each with a "Düzelt" (fix) button when the validator offers a fix.

### 6.2 Role picker (sheet)

The sheet opens on a disc tap. It has two tabs, **Top bizde** and **Top rakipte**, and opens on the tab of the current pitch view. The header shows:

- the player, OVR and condition;
- the slot: "Sol bek → (top bizde) Ön libero sol" (left back → in possession, left defensive midfielder);
- a combined slot suitability in stars, from `slotRating`.

The rows are the roles valid for that phase's slot group. Each row has:

- the role name, and its one-line description from §2;
- **suitability stars** for this player in this phase (turquoise, the existing fit-star style, never ability gold);
- **role familiarity** as a 4-step word with a small bar: "Yeni" < 40, "Öğreniyor" 40–64, "Alışık" 65–84, "Ustalaştı" ≥ 85. The rest of the UI uses the same words;
- up to 5 **key attribute chips** (the role's key attributes), each with the player's value coloured: ≥ 15 green, 11–14 neutral, ≤ 10 red;
- an expandable "Ne yapar?" (what does it do?) section with:
  - a mini-pitch showing the base zone (filled), run arrows, and the press or mark icon;
  - the "Artı / Bedel" line from the tables;
- a warning badge when choosing the role would trigger a validator warning, for example "Bu kanatta iki genişlik oyuncusu olur" (there would be two width players on this flank).

At the bottom is "En uygun oyuncular" (best players for this role): the top 5 squad players by `roleRatingPhase` for the selected role, with stars.

Player instructions are listed under the matching tab (§1.6). Locked ones are shown greyed out with the tooltip "Bu rolle çelişir" (conflicts with this role).

Selectors and actions T2 and T4 expose through the port:

```
sel.ipRoles() / sel.oopRoles()                      // role defs incl. name, desc, key, g, pros, cons
sel.roleRatingPhase(pid, g, roleId, phase)          // 0..20
sel.slotRating(pid, slotIdx)                        // 0..20
sel.roleFam(pid, roleId)                            // 0..100 (T4)
sel.shapePreview(t?) / sel.validateShape(t?)        // T2 (static evaluation)
sel.ipFormations() / sel.suggestIp(formation)
act.setIpFormation(id) / act.setIpRole(slot, roleId) / act.setOopRole(slot, roleId) / act.swapIpSlot(a, b) / act.applyPreset(id)
```

### 6.3 Presets ("Hazır planlar")

Choosing a preset fills both formations and all 22 roles, and keeps the chosen players where their positions allow. Each preset card shows:

- a mini pitch that animates OOP → IP on hover or focus;
- the shape pair;
- three tags (strengths) and one honest cost line.

| Preset | OOP | IP | Roles (OOP slot → IP role / OOP role) | Cost line |
|---|---|---|---|---|
| **Dengeli** (balanced) | 4-2-3-1 | 4-2-3-1 | defaults | – |
| **Pozisyon oyunu** (positional play) | 4-3-3 | 3-2-5 | DL i_wcb→(IP DCL)/o_fbd; DCL i_bpd/o_cbz; DCR i_cb/o_cbz; DR (IP DMR) i_anc/o_fbd; DM (IP DML) i_dlp/o_scr; MCL (IP AMCL) i_hw/o_mz; MCR (IP AMCR) i_hw/o_bwm; AML i_w/o_wtr; AMR i_w/o_wtr; ST i_st/o_sts | "Top kaybında sağ bek merkezden döner" (after losing the ball, the right back runs back from the centre) |
| **Bekler içeride** (backs inside) | 4-1-4-1 | 2-3-5 | DL→DML i_ifb-equivalent (IP DM slot gets i_anc); DR→DMR i_anc; DM→DM i_dlp; ML/MR i_w; MCL/MCR i_hs; ST i_af; OOP: o_fbd, o_cbz, o_scr, o_wtr, o_mz, o_stp | "Kanatlar tamamen açık kalabilir" (the flanks can be left completely open) |
| **Önde pres** (high press) | 4-3-3 | 4-3-3 | IP defaults with i_ofb both sides; OOP: o_stp, o_wpr ×2, o_bwm, o_mz, o_scr (DM), o_fbp ×2, o_cbs + o_cbz | "Kondisyon ve faul; çizgi arkası açık" (stamina and fouls; space behind the line) |
| **Kanat oyunu** (wing play) | 4-4-2 | 4-4-2 | i_ofb ×2, i_w ×2, i_tm + i_p, i_box + i_anc; OOP o_wtr ×2, o_sts + o_sth | "Merkezde sayıca azız" (we are outnumbered in the centre) |
| **Blok ve kontra** (block and counter) | 4-4-1-1 | 4-2-3-1 | OOP o_wtr ×2, o_scr ×2, o_amd, o_sth, o_fbd, o_cbc + o_cbz; IP i_if ×2, i_af, i_am, i_anc, i_dlp | "Topa az sahip oluruz" (we will have less of the ball) |
| **Üçlü savunma** (back three) | 5-4-1 | 3-4-2-1 | WB i_wb ×2 / o_fbd; DC i_cb, DCL/DCR i_wcb; ML/MR (IP AML/AMR) i_hw / o_wtr; MCL/MCR i_dlp + i_box / o_scr + o_mz; ST i_tm / o_sth | "Kanat bekler çok koşar" (the wing-backs run a lot) |

T2 owns the preset definitions (`PRESETS` in `roles.js`) so that the AI and the UI share them.

---

## 7. Implementation plan for T2

### Phase A: data and pure functions (no engine change)

New module `src/match/roles2.js`, re-exported from `roles.js` so that imports stay stable. It contains:

- `IP_ROLES`, `OOP_ROLES` (§2), `IP_EXTRA`, `IP_FORMATIONS = {...FORMATIONS, ...IP_EXTRA}`, `SUGGEST_IP`;
- `DEFAULT_IP`, `DEFAULT_OOP`, `LEGACY_MAP`, `REVERSE_MAP`, `ALLOWED_IP_GROUP`, `ROLE_PI_LOCK`, `ROLE_FAMILY`, `PRESETS`;
- `KEY_PHASE`, `roleRatingPhase(pl, g, roleId, phase)`, `slotRating(pl, oopDef, ipDef, slot)`;
- `ipParams(roleId, pi, traits)` and `oopParams(roleId, pi, traits)`. These replace `roleParams`; trait effects are moved from `assignSlot` into them;
- `mapSlots(oopDefs, ipDefs, fixed)` (Hungarian, 10×10);
- `validateShape(t)`, which needs Phase B's static evaluators; until then, stub only the group and count rules.

Tests in `tests/match-roles2.test.mjs`:

- every role has name, desc, key and a group list; ids are unique; the total is 61; every IP role has `occ`;
- `mapSlots` is deterministic, keeps the GK, and never crosses sides. Golden mappings for 4-2-3-1→3-2-5, 4-3-3→2-3-5 and 5-4-1→3-4-2-1;
- `normTactics` migration:
  - every old role × duty yields valid IP and OOP roles;
  - the round trip of `REVERSE_MAP` is stable;
  - a v2 tactic survives `normTactics` unchanged.

### Phase B: engine, both shapes

`engine.js`:

- **`mkTeam`:** build `oopDefs = FORMATIONS[f]` and `ipDefs = IP_FORMATIONS[ipFormation ?? f]`, and resolve `ipSlot` indices.
- **`assignSlot(pl, si, sd)`:** set `pl.sd = sd` (OOP, unchanged meaning) and `pl.sdI = ipDefs[ipIdx[si]]`, then:
  - `pl.rpI = ipParams(...) + adj`, `pl.rpO = oopParams(...)`;
  - `pl.rp = { ...pl.rpI, press: rpO.press, track: rpO.track, tight: rpO.mark === 'tight', tackle: rpO.tackle }`, so that every existing `p.rp.*` read keeps working: decide, duels, aerialScore, gkCanCome. `keeper` comes from rpO for o_gks.
- **Substitutions and `setTactics` (lines 1315 and 1331):** the incoming player takes over `si`, so `sdI`, `rpI` and `rpO` follow automatically through `assignSlot`. `setTactics` recomputes `ipDefs` and the mapping, and `teamDebt`.

`brain.js` attackShape:

- use `p.sdI` and `p.rpI`;
- replace the `ifb` branch with the generic `tuck`;
- add run types `channel`, `box` and `late`;
- add `roam` to `supportSpot`;
- add the post-pass **lane resolver** (§3.3), `forwardCap`, and `laneScan`/`laneMods` (§3B.6);
- `boxTargets` eligibility uses `sdI.g`, plus `run.type === 'box' | 'late'`.

`brain.js` defendShape:

- use `p.sd` (OOP) and `p.rpO`;
- add `depth`, `band`, `narrow` and `shiftMul`;
- presser sort by the press weight; triggers; the `line1` engage extension;
- mark modes (`pivot`, `lane`, `runner` with leash), `step`, `cover` (also feeds `offLine`, §4 #7);
- generalised `stayUp` with cap 2, replacing the `sd.g === 'ST'` rule; legacy behaviour is kept because the migrated af/p get `o_sth`;
- the strikerless handover rule (§4 #4).

**Gate B1, regression.** `node tests/match-effects.mjs 80 4 base` with migrated tactics against the pre-change build, on the same seeds:

- xG for and against within ±0.1;
- shots ±1, possession ±1.5, fouls ±1;
- calibration table (`match-calibrate.mjs 200`) within the current tolerances.

### Phase C: transitions and familiarity

- `engine.js`: on a possession change, compute `p.switchAt` per player (§1.4). `offBallTargets` passes a per-player phase flag: `phase = (c.inPoss && clock ≥ p.switchAt) || (!c.inPoss && clock < p.switchAt)`. Implement this by letting attackShape and defendShape accept a player filter, so each player is placed by exactly one of them per tick.
- `teamDebt` and `DEBT0`: a static evaluator `staticShape(T, phase, ref)`, shared with `validateShape` and `sel.shapePreview`. Measure DEBT0 and write it into `TUNE.DEBT0`.
- Familiarity: `adaptTeam` normalises the number or object (§5.4) into `T.famI`, `T.famO`, `T.famTr` and `p.famI`/`p.famO`. Wire in the effects table in §5.4.

**Gate C1.** Measure the transition delay: the average time from losing the ball until 9 outfielders are goal-side of the ball.

- Base: 4–7 s.
- 3-2-5 preset: base +0.5 to +1.0 s.
- Familiarity 0.4: base +0.4 to +0.8 s.

### Phase D: AI, presets and reporting

- `aiTactics`: each style picks a preset-like pair:
  - possession → Pozisyon oyunu or Bekler içeride;
  - pressing → Önde pres;
  - counter → Blok ve kontra;
  - wing → Kanat oyunu;
  - defensive → Üçlü savunma or a 4-1-4-1 block;
  - balanced → Dengeli or a random suggested pair.
- Role choice by the best `roleRatingPhase` among the preset's options for the actual XI: choose between 2 candidate roles per slot. AI tactics must pass `validateShape` with no errors.
- AI in-game: when chasing after 70', switch IP to the next more attacking suggestion (for example 4-2-3-1→3-2-5), with the familiarity cost applied as for humans.
- `report()`: add `teams[i].shapes = {ip, oop}`, `debt`, `transitionTime` (Gate C1 metric), and per player `ipRole`/`oopRole`.
- New `factors` reasons:
  - "Top kaybında geç kaldık" (we were slow after losing the ball): transition time > base + 1 s and xGA from counters > 0.4;
  - "Kanatta genişlik yoktu" (we had no width): crosses < 5 and a validator warning was present.

### Phase E: measurement (the release gate)

Extend `tests/match-effects.mjs` with `ROLE_VARIANTS`. Each variant is the default 4-2-3-1 with **one** change, played 80 matches per variant with common seeds:

- **IP:**
  - DL i_ofb; DR i_ifb; DL i_sfb; DL/DR i_wb;
  - DML i_hb; DML i_dlp; DMR i_reg;
  - AMC i_ss; AMC i_fr;
  - AML i_if; AML i_iw; AML i_wp; AML i_hw;
  - ST i_af; i_p; i_tm; i_f9; i_cf; i_dlf;
  - DCL i_bpd; DCL i_ccb; GK i_gkb.
- **OOP:**
  - DCL o_cbs; DCL o_cbc; DL o_fbp; DL o_fbn;
  - DML o_bwm; DML o_trk; DMR o_wcv;
  - AML o_wpr; AML o_whi; AMC o_amp; AMC o_amh;
  - ST o_stp; ST o_sts; ST o_std.
- **Shape:** IP 3-2-5; IP 3-2-4-1; IP 4-2-2-2.
- **Stacks (≤ ±0.5):** each preset; "7 forward"; "3 stay-up" (expect the auto-cap); "forvetsiz" (strikerless: ST slot → AM roles i_f9/i_fr); "pres yığını" (pressing stack, 5 pressing roles); "2-3-5 / 5-4-1 flip" (expect a debt warning).
- **Familiarity:** base at fam 0.4 against 0.9 (expect −0.25 to −0.35 xGD).
- **Lanes:** all of §3B.8 (LANE_VARIANTS, 120 matches each).

Pass criteria:

1. Every single-change variant: |ΔxGD| ≤ 0.3.
2. Every stack: |ΔxGD| ≤ 0.5, and at least one cost metric visibly worse beyond noise: xGA, end condition, fouls/cards, possession, or transition time.
3. Each role shows its **signature**: the stat it should move, moving in the intended direction for that player or team. T2 adds per-variant columns `sig` (the signature metric's value) and `sigΔ`. Examples:

| Variant | Signature metric and direction |
|---|---|
| i_ofb | player's crosses ↑, counter xGA down his flank ↑ |
| i_ifb | team central passes ↑, crosses from that flank ↓ |
| i_hb | turnovers in the own third under press ↓ |
| i_f9 | ST shots ↓, AM/W shots ↑ |
| i_tm | aerials won ↑, long-ball share ↑ |
| o_stp | opponent pass% in their third ↓, player condition ↓ |
| o_cbs | fouls ↑, opponent touches between the lines ↓ |
| o_cbc | offsides won ↓, xGA from through balls ↓ |
| o_whi / o_sth | counter shots ↑, xGA from crosses on that side ↑ |
| o_wtr | xGA on that flank ↓, our counter shots ↓ |
| o_amp | opponent DM passes ↓ |
| o_trk | xGA from late runners ↓ |

4. No dominant role in any area: for each slot, the best role's ΔxGD minus the worst's is ≤ 0.45, and the best role differs by squad profile. Test this with two fixture squads: "fast and technical" and "strong and aerial".
5. Performance: one match still takes ≤ 1.0 s on an idle core. The new per-tick work (lane resolver O(n²) with n = 10, triggers, mark modes) must add < 10%.

Run order: A → B (gate B1) → C (gate C1) → D → E. T5 can start on the UI after Phase A by using `sel.*` stubs that return static previews. Phase B delivers `sel.shapePreview` and `sel.validateShape`.

### Files touched (T2)

- `src/match/roles.js` and the new `src/match/roles2.js`: data, ratings, mapping, validator, presets.
- `src/match/tactics.js`: `normTactics` (v2 plus migration), `pickXI` (`slotRating`), `aiTactics` (pairs and presets), `PLAYER_INSTR` (phase tag).
- `src/match/engine.js`: `mkTeam`, `assignSlot`, the possession-change hook (`switchAt`), `setTactics`, `report`.
- `src/match/brain.js`: `offBallTargets` (per-player phase), `attackShape`, `defendShape`, `offTiming` (familiarity), `supportSpot` (roam).
- `src/match/adapt.js`: the familiarity object.
- `tests/match-roles2.test.mjs` (new), `tests/match-effects.mjs` (ROLE_VARIANTS, sig columns).

### Handoffs

- **T4:** `club.tacFam.shapeIn/shapeOut` keyed by shape id, `player.roleFam`, the learning rules (§5.2), the migration seed, `sel.roleFam`, and the familiarity object passed into `team.familiarity`. The existing stub areas `shapeIn`/`shapeOut` in `ui/screens/familiarity.js` then read the real values.
- **T5:** §6. The tactics screen (`ui/screens/tactics.js`) role `select` plus duty `seg` become two tabbed pickers. The duty control is removed, and the legacy `act.setRole`/`act.setDuty` stay as shims until the port is done.
