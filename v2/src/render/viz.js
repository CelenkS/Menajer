// Compact positional data for the post-match maps (shot map, heat map, pass network).
// Format agreed with T5 (studio requests/t2.md, "From T5 (round 5)"):
//   { v:1, shots:[[side,min,x,y,xg,o,by]], heat:[[96],[96]], avg:[[[id,x,y]],[...]], links:[[[a,b,n]],[...]],
//     ph:{id:'96 base-36 digits'}, run:[[id,metres,topKmh]] }
// ph (per-player heat, same 12 x 8 grid, row-major, each scaled to 0..z of that player's busiest cell) and run
// (distance covered, top speed) were added for the analysis view (T3 round 6); see studio/requests/t1.md.
// Metres on 105 x 68, rounded to 0.5, each side normalised to attack towards x = 105.

const L = 105, W = 68, C = 12, R = 8;
const r1 = (v) => Math.round(v * 2) / 2;
const OUT = { goal: 'g', saved: 's', blocked: 'b' };

/**
 * Collects heat and average-position samples while a match is played, then builds the viz block.
 * @returns {{ sample:(ps:Array<{id:number,side:number,isGK?:boolean}>, ax:(p:any)=>number, ay:(p:any)=>number)=>void,
 *   build:(report:{shots?:any[], passNet?:Array<Record<string,number>>}|null, extra?:{run?:number[][]})=>any, heatOf:(k:number|{id:number})=>number[]|null }}
 */
export function createVizSampler() {
  const heat = [new Array(C * R).fill(0), new Array(C * R).fill(0)];
  /** @type {Map<number,number[]>} per-player heat (keepers included) */
  const pheat = new Map();
  /** @type {Map<number,{side:number,x:number,y:number,n:number}>} */
  const acc = new Map();
  return {
    /** One sample of the on-pitch players, in each team's attacking frame (ax/ay). */
    sample(ps, ax, ay) {
      for (const p of ps) {
        const x = ax(p), y = ay(p);
        const c = Math.min(C - 1, Math.max(0, Math.floor(x / L * C))), r = Math.min(R - 1, Math.max(0, Math.floor(y / W * R)));
        if (!p.isGK) heat[p.side][r * C + c]++;
        let ph = pheat.get(p.id); if (!ph) { ph = new Array(C * R).fill(0); pheat.set(p.id, ph); } ph[r * C + c]++;
        const a = acc.get(p.id) || { side: p.side, x: 0, y: 0, n: 0 }; a.x += x; a.y += y; a.n++; acc.set(p.id, a);
      }
    },
    /** Live grid for the analysis overlay: a side's heat (0/1) or one player's ({id}). Attacking frame. */
    heatOf(k) { return typeof k === 'number' ? heat[k] : (pheat.get(k.id) || null); },
    /** @param {any} report @param {{run?:number[][]}} [extra] */
    build(report, extra) {
      const rep = report || {};
      const shots = (rep.shots || []).filter((s) => s && s.x != null).map((s) => {
        const flip = s.x < L / 2;
        return [s.side, typeof s.min === 'number' ? s.min : (parseInt(String(s.min ?? ''), 10) || Math.floor((s.t || 0) / 60)), r1(flip ? L - s.x : s.x), r1(flip ? W - s.y : s.y), +(+s.xg || 0).toFixed(3), OUT[s.outcome] || 'o', s.by];
      });
      const maxN = Math.max(0, ...[...acc.values()].map((a) => a.n));
      /** @type {any[][]} */ const avg = [[], []];
      for (const [id, a] of acc) if (a.n >= maxN * 0.5) avg[a.side].push([id, r1(a.x / a.n), r1(a.y / a.n)]);
      const links = [0, 1].map((i) => Object.entries((rep.passNet || [])[i] || {}).map(([k, n]) => { const [a, b] = k.split('>').map(Number); return [a, b, n]; }));
      /** @type {Record<string,string>} */ const ph = {};
      for (const [id, g] of pheat) { const m = Math.max(...g); if (m >= 3) ph[id] = g.map((v) => Math.round(v / m * 35).toString(36)).join(''); }
      const out = { v: 1, shots, heat: heat.map((g) => g.slice()), avg, links, ph };
      if (extra && extra.run) out.run = extra.run;
      return out;
    },
  };
}
