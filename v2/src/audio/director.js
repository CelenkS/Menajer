/**
 * Audio director: keeps music and stadium sound in step with the settings and the screen.
 *  - Settings (music, musicVol, sfx, sfxVol) are applied at start and whenever they change; the in-match music and
 *    stadium buttons write back to the settings so the Ayarlar screen always shows the truth.
 *  - Mood by route: menus → calm 'menu' score, the pre-match screen → 'prematch', the live match → no score
 *    (the match screen ducks music under the stadium) and, when the pre-match ceremony is on, the home club's anthem
 *    as the teams come out.
 *  - Nothing sounds before the first user gesture (browser autoplay rules); music.js starts the waiting mood then.
 * @module audio/director
 */
import * as MUS from './music.js';
import * as SFX from './sfx.js';

const LSget = (k, d) => { try { return localStorage.getItem('menajer2_' + k) ?? d; } catch (e) { return d; } };

/** Mood for a location hash (pure; exported for tests). */
export function moodFor(hash) {
  const p = String(hash || '').replace(/^#\/?/, '').split('?')[0];
  if (/^mac\/[^/]+\/(canli|izle)$/.test(p)) return 'match';
  if (/^mac\/[^/]+$/.test(p)) return 'prematch';
  return 'menu';
}

/**
 * @param {{sel:any, act:any, on:(f:(topic:string, data:any)=>void)=>any}} port
 */
export function installAudio({ sel, act, on }) {
  let syncing = false;
  const apply = () => {
    const s = (sel.settings && sel.settings()) || {};
    syncing = true;
    try {
      const mOn = s.music !== false, mVol = s.musicVol ?? 0.6, sOn = s.sfx !== false, sVol = s.sfxVol ?? 0.8;
      if (MUS.isOn() !== mOn) MUS.setOn(mOn);
      if (Math.abs(MUS.volume() - mVol) > 0.001) MUS.setVolume(mVol);
      if (SFX.isOn() !== sOn) SFX.setOn(sOn);
      if (Math.abs(SFX.volume() - sVol) > 0.001) SFX.setVolume(sVol);
    } finally { syncing = false; }
  };
  // the in-match buttons change the modules directly: copy that back into the settings
  const writeBack = () => {
    if (syncing || !act.setSettings) return;
    const s = (sel.settings && sel.settings()) || {};
    const patch = {};
    if ((s.music !== false) !== MUS.isOn()) patch.music = MUS.isOn();
    if (Math.abs((s.musicVol ?? 0.6) - MUS.volume()) > 0.001) patch.musicVol = MUS.volume();
    if ((s.sfx !== false) !== SFX.isOn()) patch.sfx = SFX.isOn();
    if (Object.keys(patch).length) act.setSettings(patch);
  };
  MUS.onChange(writeBack);
  apply();
  on((topic) => { if (topic === 'settings') apply(); });

  let last = null;
  const route = () => {
    const m = moodFor(location.hash);
    if (last === 'match' && m !== 'match') writeBack();      // the stadium button may have been used in the match
    if (m === last) return;
    const prev = last; last = m;
    if (m === 'match') {
      MUS.play('none');
      if (prev !== 'match' && LSget('match_cere', 'on') !== 'off') {
        const id = String(location.hash).split('/')[2];
        const W = sel.world && sel.world();
        const f = W && W.fixtures && W.fixtures[id];
        const home = f && W.clubs[f.home];
        if (home && !f.result) setTimeout(() => { if (moodFor(location.hash) === 'match') MUS.anthem(home.name); }, 700);
      }
    } else MUS.play(m);
  };
  window.addEventListener('hashchange', route);
  route();
}
