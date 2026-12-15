# script-tr.js — notes for integrators

**File:** `/home/user/menajer/v2/js/script-tr.js` (about 1,850 lines, 215 KB). It is self-contained and exports `window.Script`. Under node it also sets `module.exports`.

**Load order:** in `index.html`, add `<script src="js/script-tr.js"></script>` before `press.js`. It depends on nothing else in the game. No existing file was changed.

**Validation:**
```
node -e "global.window={};require('/home/user/menajer/v2/js/script-tr.js');console.log(window.Script.count())"
```
Test scripts are in `/tmp/claude-0/s/646580330050/scratchpad/studio/test/`:
- `t1.js` fills every template with a full context and checks the effect DSL and the trait codes. Result: 1961 strings, 0 bad.
- `t2.js` runs scenarios across all the APIs.
- `t3.js` covers suffixes, repetition and effects.

## Counts (`Script.count()`)
| Category | Count |
|---|---|
| Press question variants | 156 |
| Press answer options | 259 |
| Locker-room options | 155 |
| Reaction lines | 117 |
| 1:1 talk lines | 137 |
| News templates | 617 |
| Fan posts | 135 |
| Negotiation lines | 103 |

## 1. Language core

### `Script.ek(word, suffix)`
Applies Turkish suffixes with vowel harmony, buffer letters (kaynaştırma), consonant hardening and apostrophe rules. Any harmonic spelling of a suffix is accepted.

| Suffix | Example |
|---|---|
| ı / a / ın / da / dan / la / daki | `Galatasaray'ı`, `Fenerbahçe'nin`, `Beşiktaş'a`, `Beşiktaş'ta`, `Trabzon'dan`, `Kocaelispor'daki` |
| lık / lı / sız / dır / sı / ca / lar | `3-1'lik`, `Fenerbahçeli` |

Special cases:
- **Numbers** are read aloud: `90'da`, `45+2'de`, `3'te`, `40'ta`, `100'de`, `1.250.000'lik`, `%40'ı`, `Schalke 04'ü`.
- **Abbreviations** are spelled out: `PSV'ye`, `TFF'li`, `Hamburger SV'nin`. Abbreviations read as words are handled too: `VAR'dan`, `UEFA'nın`.
- **Foreign names** use a pronunciation table: `Chelsea'yi`, `Manchester United'ı`, `City'yi`, `Arsenal'i`, `Celtic'te`, `Mbappé'ye`. A final `c` counts as a hard consonant: `Vlahovic'ten`.
- **Derivational suffixes (TDK rule):** -lı, -lık, -sız and -ca take no apostrophe on proper words (`Kasımpaşalı`). They do take one on numbers and abbreviations (`3-1'lik`, `TFF'li`).
- **Compound names ending in a possessive** use the n-buffer: `Ankaragücü'nü`, `Gençlerbirliği'nde`.
- **Extending the tables:** use `Script.pron('Lens','lans')` and `Script.possessive('…')`.

### `Script.fill(tpl, vars)`
Template syntax:
- `{var}` inserts a value.
- `{var:ek}` adds a suffix.
- `{^var}` capitalises the first letter (Turkish-aware İ/I).
- `{!var}` upper-cases the whole value.
- `{~a|b|c}` picks one option at random. Options can contain variables. Only options whose variables are present can be chosen.

### Other helpers
- `Script.para(12500000)` returns "12,5 milyon euro". Pass it on with a suffix: `{ucret:a}` gives "12,5 milyon euroya".
- `Script.seed(n)` and `Script.setRng(fn)` make output deterministic.
- `Script.history()` and `Script.loadHistory(h)` save and restore the anti-repeat memory. Store it in `S.scriptHist` inside `Game.serialize`.

## 2. Selection API
- **`Script.pick(category, ctx, rng)`** takes a dot path into `Script.data`, for example `news.match.win.h`, `fans.derbyWin` or `nego.agentThreat`.
  - It returns a filled string. For object entries it returns a filled copy.
  - A node that has `h` and `b` returns `{title, body}`.
  - **Filtering:**
    - It skips templates whose variables are missing in `ctx`. A headline needing `{golcu}` appears only if `golcu` is set.
    - It skips entries whose `if` flag expression is false.
  - **Anti-repeat:**
    - Per category, it cycles through every eligible entry before repeating one.
    - Across all categories, it remembers the last 80 outputs and avoids reproducing any of them exactly.
- `Script.pickN(cat, ctx, n)` returns n distinct picks.
- **`Script.ctx(raw)`** normalises the context and derives flags from raw fields. Flags the game passes explicitly always win.
- **`Script.cond(expr, ctx)`** evaluates flag expressions. A space means AND, `|` means OR, `!` means NOT. Example: `'derby !home underdog|badForm'`.

### Effect DSL: `Script.effects(str, ctx)`
Example input: `"team+3 board-1 fans+2 media+1 rival+2 harmony+1 pl+5 fine30 risk+1; ?underdog: team+2; ?!home badForm: fans-2"`

It returns an object such as `{team, board, fans, media, rival, harmony, pl:[oyuncuId,v], fine:0.3, risk, opp}`.
- `opp:1` is added whenever `rival>0`, which keeps `Game.answerPress` compatible.
- `fine` is the probability of a disciplinary or monetary fine, used for criticising referees.

## 3. Context fields (`ctx`)
All fields are optional. Flags are derived from the raw fields where possible.

### Raw fields
| Area | Fields |
|---|---|
| Score | `gf`, `ga` (our view), `skor` (built automatically as "gf-ga") |
| Match | `dakika`, `late` (goal at 85'+), `comeback`, `redsUs`/`redsThem` or `redUs`/`redThem`, `pens`, `pensLost`, `hatTrick`, `refBad`, `injuryInMatch`, `youngShine` |
| Strength | `fav` (our rating minus opponent's: `rep` diff ±4 home/away, as in press.js) |
| Board and fans | `conf` (board), `fans`, `media` (0–100; new meter, default 50) |
| Table | `pos`, `n`, `played`, `gap`, `round`, `rounds` |
| Form | `form` (array or string of G/B/M; W/D/L also accepted) |
| Fixture type | `home`, `derby` (bool or name string, copied into `derbi`), `cup`, `final` |
| Squad | `injured` (count of key players out) |
| Player | `player` (game player object: `ps`, `a.ldr`, `morale`, `name`, `id`), `age`, `formAvg`, `wantAway`, `brokenPromises`, `openPromise` |

### Game-supplied situational flags
`newManager`, `rumour`, `contractStandoff`, `starSlump`, `youngBreak`, `rivalTalked`, `window`, `refBadPrev`, `streakEnded`, `champion`, `relegated`, `sixPointer`, `oppRelegation`, `lostFirstLeg`, `redDecisive`

### Derived flags
- **Result:** `win`, `draw`, `loss`, `bigWin`, `bigLoss`, `narrow`, `cleanSheet`, `goalless`, `highScoring`
- **Strength:** `favorite`, `underdog`, `even`
- **Board, fans, media:** `boardLow`, `boardHigh`, `boardCritical`, `fansLow`, `fansHigh`, `mediaLow`, `mediaHigh`
- **Table:** `leader`, `top3`, `bottom3`, `titleRace`, `relegation`, `midTable`
- **Form:** `goodForm`, `badForm`, `winStreak`, `loseStreak` (also sets `seri`)
- **Venue and season:** `away`, `injuryCrisis` (4 or more injured), `earlySeason`, `lateSeason`
- **Player:** `pYoung`, `pVet`, `pPro`, `pHothead`, `pSensitive`, `pLeader`, `pAmbitious`, `pLoyal`, `pLowMorale`. These also fill `oyuncu`, `oyuncuAd`, `oyuncuKisa` and `oyuncuId`.

### Template variables (Turkish names)
- **Clubs:** `kulup`, `kisa`, `rakip`, `lakap`, `rakipLakap`, `eskiKulup`, `yeniKulup`, `talipKulup`, `satici`
- **People:** `oyuncu`, `oyuncuAd`, `golcu`, `kaleci`, `yeniOyuncu`, `hoca`, `hocaSoyad`, `rakipHoca`, `baskan`, `menajer`, `hakem`
- **Match:** `skor`, `dakika`, `stat`, `hafta`, `sira`, `puan`, `fark`, `seri`, `seyirci`, `derbi`, `kupa`, `tur`, `sonrakiRakip`
- **Contracts and money:** `ucret` (or `ucretSayi` → `para()`), `maas` (or `maasSayi`), `sure`, `rol`, `imza`, `madde`, `karsiTeklif`, `rakipTeklif`
- **Player details:** `yas`, `mevki`, `sakatlik`, `gun`, `sakatSayi`, `macSayisi`, `golSayisi`, `asist`
- **Records, awards, season:** `rekor`, `yil`, `ay`, `kalanMac`, `sayi`, `galibiyetSayisi`, `hedef`
- **Quotes and hashtags:** `rakipSoz`, `imzaSozu`, `etiket`

## 4. Categories and how to hook them in

### 4.1 Press conferences
**API:**
- `Script.press.conference('pre'|'post', ctx, n?)` returns `[{topic, q, who, outlet, a:[{t, tone, e, fx}]}]`.
- `Script.press.topics(phase, ctx)` lists eligible topics.
- `Script.press.question(phase, topic, ctx)` builds a single question.

**Topics:**
- **Pre-match (20):** `ilkBasin`, `derbi`, `hakem`, `zirve`, `dusme`, `sakatlik`, `transferSoylenti`, `sozlesme`, `yildizFormsuz`, `gencYildiz`, `yonetim`, `kupa`, `final`, `rakipHoca`, `seriG`, `seriM`, `transferDonemi`, `favori`, `altKalan`, `genel`.
- **Post-match (29):** `farkliGalibiyet`, `zorGalibiyet`, `geriDonus`, `sonDakikaGolu`, `sonDakikaYenilen`, `rakipBeraberlik`, `beraberlik`, `agirYenilgi`, `zayifaYenilgi`, `yenilgi`, `galibiyet`, `derbiGalibiyet`, `derbiYenilgi`, `derbiBeraberlik`, `kupaSurpriz`, `kupaElendi`, `hakemTartisma`, `kirmiziKart`, `rakipKirmizi`, `mactaSakatlik`, `gencParladi`, `yildizKotu`, `yonetimSonrasi`, `sampiyonluk`, `kumeDustu`, `deplasman`, `seriBitti`, `taraftar`, `genel`.

**Balance:** no answer is best in every case.
- Bold or provocative answers raise fans and team morale but also raise `rival` and `risk`, and cost board confidence.
- Answers that criticise the referee carry a `fine` probability.
- Answers that blame players cost harmony.
- Answers that shield players cost board confidence.
- Jokes lose fans after a loss.
- Context clauses such as `?underdog`, `?badForm`, `?pPro` and `?pSensitive` change the payoff.

**Hooks:**
- **`press.js` → `Game.makePress(ctx, fx, sum)`** (around line 296), replacing the call to `build(PRE|POST, …)`.
  - Map `context(fx)` and `postCtx()` into a Script ctx:

    | press.js | Script ctx |
    |---|---|
    | `me.name` | `kulup` |
    | `opp.name` | `rakip` |
    | `derby` | `derby` |
    | `home` | `home` |
    | `fav` | `fav` |
    | `conf` | `conf` |
    | `fans` | `fans` |
    | `myPos` | `pos` |
    | `n` | `n` |
    | `played.p` | `played` |
    | `gap` | `gap` |
    | `form` | `form` |
    | `injured.length` | `injured` |
    | `cup` | `cup` |
    | `final` | `final` |
    | `cupName` | `kupa` |
    | `om.name` | `rakipHoca` |
    | `first` | `newManager` |
    | `young` | `youngBreak` + `player` |
    | `lowScorer` | `starSlump` + `player` |
    | `window` | `window` |
    | `sum.my` / `sum.op` | `gf` / `ga` |
    | `late` | `late` + `dakika` |
    | `red` | `redUs` + `player` |
    | `hero.goals ≥ 3` | `hatTrick` |
    | `injP` | `injuryInMatch` |
    | `youngShine` | `youngShine` |

  - The returned question objects already match the format `ui-press.js` expects (`q.who`, `q.outlet`, `q.q`, `a.t`, `a.tone`, `a.e`).
  - **Caveat:** a question about a specific player (`pl`) needs `ctx.player` (or `oyuncuId`) set to that player.
- **`game.js` → `Game.answerPress`** (line 547) applies `e`. To use the new keys, add these lines:
  - `if (e.media) S.media = clamp((S.media ?? 50) + e.media, 0, 100);`
  - `if (e.fine && Math.random() < e.fine) { me.balance -= fineAmount; Game.mail('Disiplin Kurulu', …); }`
  - `if (e.rival) S.pressRisk = (S.pressRisk || 0) + Math.max(0, e.rival - 1);`
- **`ui-press.js` → `finish()`:** the post-conference headline can come from `Script.news('news.rival.pre', …)` or from a quote of the first answer.

### 4.2 Dressing-room talks
**API:**
- `Script.locker.state(stage, ctx)` returns the situation key:
  - **pre:** normal, derby, big, underdog, final, sixPointer
  - **ht:** leadBig, leadNarrow, level, trailNarrow, trailBig, down10, opp10
  - **ft:** bigWin, win, lateWin, comeback, drawGood, drawBad, lossNarrow, lossHeavy, derbyWin, derbyLoss, cupOut
- `Script.locker.options(stage, ctx)` returns `[{k, n (button label), tone, t (spoken line)}]`.
- `Script.locker.talk(stage, key|null, optionKey, ctx, players, {age: Game.age, captain: capId, stars: Set, rng})` returns:
  - `said`, `avg`, `mood` (to pass to `setMood`) and `band`
  - `reactions:[{id, name, p, v, anim, traits, line}]`
  - `captain` (closing line)
  - `e` (team effects), `m` (match hints: agg, focus, press, calm, tempo), `rest`, `work`
- `Script.locker.assistant(players, opt)` returns an assistant whisper suited to the squad mix.

**Reaction model:**
- Each player's reaction is the option's base value, plus trait modifiers, plus a performance check, a morale check and noise.
- **Trait codes:** L leader, Y young (21 or under), V veteran (31 or over), S sensitive (`prs` 8 or under), P professional (`prof` 15 or over), H hothead (`tmp` 7 or under), A ambitious (`amb` 15 or over), X star.
- **Performance check (`perf`):** praising a poor performer backfires, and so does criticising a good one.
- **Animations:** `focused`, `fired_up`, `dejected`, `celebrating`, `annoyed`.

**Hooks: `ui-match.js` → `lockerRoom(ctx, done)`** (line 155).
- Line 224: replace `Game.TALKS[ctx]` with `Script.locker.options(ctx, sctx)`.
- Line 187: in `act()` during the 'open' step, replace `Game.doTeamTalk(m, ctx, k)` with `Script.locker.talk(ctx, null, k, sctx, ppl.map(p => Object.assign({}, Game.P(p.id), { id: p.id, name: p.sn, rating: rate(p), morale: p.morale })), { age: Game.age, captain: capId })`.
- For each reaction, call `bubble(p, r.line, r.v)` and add the class `anim-` + `r.anim` to `.lr-p`. Apply `p.morale += r.v`, as `Game.doTeamTalk` does today.
- Use `res.captain` in place of the hard-coded `cl` array.
- Build `sctx` like this:

  | Stage | Fields |
  |---|---|
  | pre | `derby: Game.derbyOf(...)`, `fav` (from the `doTeamTalk` fav × 15), `final`, `cup`, `relegation` |
  | ht | `gf: me.st.goals`, `ga: op.st.goals`, `redUs: me.on.some(p => p.red)`, `redThem` |
  | ft | the same, plus `Game.pressSummary(x.fx, m, x.side)` → `late`, `comeback` |

- **Optional:** feed `res.m` into the engine (for example `me.calm`, `me.agg`).
- **Optional:** set `S.restNext` from `res.rest`.

### 4.3 One-to-one talks and promises
**API:**
- `Script.talk.options(topic, ctx)` and `Script.talk.reply(topic, v | 'pos'|'neu'|'neg', ctx)`.
- `Script.talk.label(v)` returns the outcome title.
- `Script.talk.score(topic, optK, ctx)` is a fallback reaction model, if the game's own model is not used.
- **Topics:** praise, criticism, playingTime, contract, transferRequest, discipline, injuryReturn, role, mood.
- Options with `promise` create a promise. Options with `next: 'renew'` open the contract screen.

**Promises:**
- `Script.promise.make(key, ctx, today)` returns `{k, pid, n, made, until, days}`.
- `Script.promise.check(pr, {share, apps, starts, sold, offered, firstStart, signed})`.
- `Script.promise.result(key, kept, ctx)` returns `{fx, mail, say, wantAway}`.
- `Script.promise.remind(key, ctx + {gun})`.
- **Keys:** `sure4`, `sure8`, `satmama`, `sozlesme`, `ilk11`, `takviye` (team-wide).

**Hooks:**
- **`ptalk.js` → `lines(p, k)`** (line 26): take the text from `Script.talk.options`.

  | ptalk.js key | Script topic / option |
  |---|---|
  | form/praise | praise.warm |
  | form/more | praise.push |
  | form/crit | criticism.honest |
  | form/detail | criticism.video |
  | time | playingTime |
  | role | role |
  | contract | contract |
  | future | transferRequest |
  | mentor | role.mentor |
  | disc | discipline |
  | mood | mood |

  New topic: `injuryReturn`, shown when `p.inj` has just reached 0.
- **`Game.ptTalk`** (line 63): replace the inline `say` pools with `Script.talk.reply(topic, v, {player: p, age, formAvg, brokenPromises: i.broken})`, called after `v` has been computed.
- **UI line 122:** use `Script.talk.label(r.v)`.
- **`game.js` → `Game.checkPromises`** (line 517) and the `ptalk.js` override (line 106):
  - Map `S.promises` `k:'time'` to `sure4`/`sure8` (by `until - made`), and `'keep'` to `satmama`.
  - Use `Script.promise.result(...)` for the mail text and effects.
  - In `Game.weekly` (line 378), send `Script.promise.remind` when 7 days or fewer remain.

### 4.4 News
**API:**
- `Script.matchReport(ctx)` returns `{type, title, body}`. The type comes from `Script.matchNewsType(ctx)`, written from the subject club's point of view.
- `Script.news('news.<path>', ctx)` returns `{title, body}`.

**Paths:**
| Group | Paths |
|---|---|
| Match (`news.match.*`) | bigWin, win, narrowWin, lateWin, comeback, draw, goalless, highDraw, lateEqualiser, loss, heavyLoss, upsetWin, upsetLoss, derbyWin, derbyLoss, derbyDraw, hatTrick, redDecisive, tenMenHero, cupAdvance, cupExit, penalties, cupFinalWin, cupFinalLoss, cleanSheetRun, winStreak, loseStreak |
| Transfers | transfer.rumour, rumourOut, done, doneOut, loan, free, record, failed, deadline |
| Injuries and discipline | injury.short, long, return, crisis; suspension |
| Board | board.support, ultimatum, sacked, appointed, budget, financial |
| Fans | fans.protest, celebrate, record, choreo |
| Rival managers | rival.pre (with quote pools `rival.quotes.jibe`, `respect`, `afterLossToUs`, `afterWinVsUs`, picked with `pick`) |
| Awards | award.potm, pots, young, topScorer, manager |
| Records | record |
| Derby build-up | derbyBuild |
| Title | title.race, champion, slip |
| Relegation | relegation.fight, relegated, survived, promoted |
| Youth | youth.debut, firstGoal, breakthrough, contract, intake |
| Manager career | manager.hired, resigned, rejected, poached |

**Hooks:** all of these go through `Game.news(title, body)` (`game.js:450`).

| Event | Location | Script call / note |
|---|---|---|
| User match | `Game.applyResult` when `isUser` (`game.js:283`), or `finish()` in `ui-match.js` | `Script.matchReport(ctx)` |
| AI headline games | `Game.quickPlay` (line 322) | Optionally the same, for top-league matches |
| Transfers | `game.js:626` (`Game.transferPlayer`) | `done` / `doneOut` / `record` (when the fee is a club record) |
| Transfers | `transfer.js:143` | `transfer.done` with `ucret` |
| Transfers | `transfer.js:150` | `transfer.loan` |
| Transfers | `transfer.js:137` | `transfer.failed` |
| Rumours | Weekly (`Game.weekly`, `game.js:378`) | `rumour` / `rumourOut` for linked players |
| Injuries | `ui-match.js:1066`, `training.js:140`, `indtrain.js:151` (they mail today) | Add `injury.short`/`long` news for key players (`long` when `inj` is 60 days or more) |
| Suspensions | Where `p.ban` is set in `Game.applyResult` | `suspension` |
| Board | `game.js:396` (conf < 30 mail) | `board.ultimatum` |
| Board | `world.js:146` | `board.sacked` (user) |
| Board | `world.js:214` / `world.js:228` | AI sackings/appointments: `board.sacked` / `board.appointed` |
| Board | `world.js:136` | `manager.hired` |
| Board | `world.js:237` | `manager.resigned` |
| Board | `world.js:262–264` | `rejected` / `poached` |
| Season end | `Game.seasonEnd` (`game.js:714–739`) | `title.champion`, `relegation.relegated`, `promoted`, `survived`; `award.pots`, `award.topScorer` |
| Cups | `world.js:385` | `match.cupFinalWin` |
| Youth | `game.js:696` (`youthIntake`) | `youth.intake` |
| Youth | `game.js:703` (`promoteYouth`) | `youth.contract` |
| Youth | First appearance or goal of a player aged 19 or under (in `applyResult`) | `youth.debut` / `firstGoal` |
| Monthly | `Game.monthly` (`game.js:398`) | `award.potm` / `award.manager` |
| Derby | Day before a derby fixture (`Game.dailyUpdate`) | `derbyBuild` + `rival.pre` with `rakipSoz` |

### 4.5 Fan posts
**API:**
- `Script.fanFeed(ctx, n)` returns `[{name, handle, text, type, likes, rt}]`.
- `Script.fanPost(type, ctx)` builds a single post.
- **Types:** bigWin, win, lateWin, draw, loss, bigLoss, derbyWin, derbyLoss, transferIn, transferOut, rumour, managerOut, managerIn, managerPraise, youth, injury, referee, title, champion, relegation, cupWin, cupExit, preMatch, derbyPre, rivalTaunt, rivalRespect.

**Hook: `ui-news.js` → `posts()`** (line 66).
- Replace the template object `T` and the fan loop with `Script.fanFeed(sctx, 4)`.
- Map onto its post shape: `{n: name, h: handle, t: text, cid, k:'fan'}`.
- Rival-fan posts come from `Script.fanPost('rivalTaunt'|'rivalRespect', {kulup: opp.name, kisa: me.short, skor})`.
- `hocaSoyad` and `etiket` are derived automatically. `etiket` is the club hashtag.

### 4.6 Negotiation
**API:**
- `Script.nego(cat, ctx)`. Categories:
  - **Agent:** `agentOpen.hot|warm|cool|cold`, `agentDemand`, `agentCounter`, `agentFar`, `agentThreat`, `agentWalk`, `agentAccept`, `collapse`
  - **Selling club's director:** `directorOpen`, `directorReject`, `directorCounter`, `directorAccept`, `directorNotForSale`
  - **Player and staff:** `playerCall`, `renewOpen.loyal|unsure|leaving`, `staffOpen`
  - **Board:** `boardOnSigning`
- `Script.signingQuote('star'|'young'|'veteran'|'returning'|'fromRival'|'general', ctx)`.

**Hooks:**
- **`contract.js` → `opening()`** (line 59). Map `d.interest` to an agent-open tier: above 0.72 hot, above 0.48 warm, above 0.26 cool, otherwise cold. Renewals use `renewOpen.*`; staff use `staffOpen`.
- **`contract.js` reply pools** (line 104): `R_ACC` becomes `agentAccept`, `R_CLOSE` becomes `agentCounter` (pass `karsiTeklif: sumT(c, ct)`), `R_FAR` becomes `agentFar`.
- **`contract.js` → `Game.ctPropose`:** when `st.pat === 1` after a turn, append `agentThreat`. In `walk()`, use `agentWalk`.
- **`transfer.js` lines 60–77** (seller replies): use the `director*` categories.
- **`transfer.js:154`** ("resmen" mail): append `signingQuote` and `boardOnSigning`. Pass the same quote as `imzaSozu` to `news.transfer.done`.

## 5. Save data
Selection memory lives inside the module. To avoid repeats across save/load:
- Save `Script.history()` into `S.scriptHist` in `Game.serialize` (line 783).
- Restore it with `Script.loadHistory(S.scriptHist)` after loading.

## 6. Notes / caveats
- Fictional players with English or French silent-e names (for example `Kane`) need `Script.pron()` entries for perfect suffixes. Common club names are already covered.
- The current `game.js` and `transfer.js` news strings hard-code `'e` and `'i` suffixes (for example `${dst.name}'e`), which is wrong for many clubs. Routing those calls through `Script.ek` or `Script.news` fixes it.
- The new `media` meter (0–100, press relationship) does not exist in game state yet. `Game.answerPress` needs to add it (see 4.1).
- `ui-press.js` matches tones with a regex: `/İddialı|Sert|Kışkırtıcı|Suçlayıcı|Tutkulu/` counts as "bold". The new tones `Hakeme yüklenen` and `Esprili` are not in that regex; add them if desired.
