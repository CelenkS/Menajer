// The UI's door to the player/squad insight selectors (src/game/player-insight.js). Each wrapper passes the live world
// and returns null / an empty value on the mock port, so the screens degrade to what the plain player view offers.
import { sel } from '../port.js';
import * as I from '../../game/player-insight.js';

const W = () => { try { return sel.world?.() || null; } catch { return null; } };
const safe = (f, d) => { const w = W(); if (!w) return d; try { return f(w); } catch (e) { console.warn('Oyuncu verisi okunamadı', e); return d; } };
export const { STATUS_TR, COMP_TR, POS14, compOf } = I;
export const matchLog = (pid, n = 10) => safe((w) => I.matchLog(w, pid, n), []);
export const formOf = (pid, n = 5) => safe((w) => I.formOf(w, pid, n), { ratings: [], log: [], avg: null });
export const squadStatus = (pid) => safe((w) => (w.players[pid] ? I.squadStatus(w, w.players[pid]) : null), null);
export const happinessOf = (pid) => safe((w) => (w.players[pid] ? I.happinessOf(w.players[pid]) : null), null);
export const positionsOf = (pid, known = true) => safe((w) => (w.players[pid] ? I.positionsOf(w.players[pid], known) : null), null);
export const strengthsOf = (pv) => I.strengthsOf(pv);
export const fitForUs = (pid, known = true) => safe((w) => (w.players[pid] && w.me?.clubId != null ? I.fitForUs(w, w.players[pid], w.me.clubId, known) : null), null);
export const careerOf = (pid) => safe((w) => I.careerOf(w, pid), { seasons: [], transfers: [] });
export const compSplit = (pid) => safe((w) => I.compSplit(w, pid), []);
export const medicalOf = (pid) => safe((w) => (w.players[pid] ? I.medicalOf(w, w.players[pid]) : null), null);
export const attrTrend = (pid) => safe((w) => I.attrTrend(w, pid), {});
export const abilitySeries = (pid) => safe((w) => I.abilitySeries(w, pid), null);
export const squadDepth = (slots) => safe((w) => (w.me?.clubId != null ? I.squadDepth(w, w.me.clubId, slots) : []), []);
export const squadPlan = () => safe((w) => (w.me?.clubId != null ? I.squadPlan(w, w.me.clubId) : null), null);
export const loanState = (pid) => safe((w) => (w.players[pid] && w.me?.clubId != null ? I.loanState(w.players[pid], w.me.clubId) : null), null);
/** All squad form figures in one call (one index build per game day). */
export const squadForms = (ids, n = 5) => safe((w) => new Map(ids.map((id) => [id, I.formOf(w, id, n)])), new Map());
export const roleWeights = (g, roleId) => I.roleWeights(g, roleId);
export const roleList = () => I.roleList();
export const roleKeyAttrs = (g, roleId) => I.roleKeyAttrs(g, roleId);
