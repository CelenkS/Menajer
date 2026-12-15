// Compact positional data for the post-match maps (shot map, heat map, pass network).
// Format agreed with T5 (studio requests/t2.md, "From T5 (round 5)"):
//   { v:1, shots:[[side,min,x,y,xg,o,by]], heat:[[96],[96]], avg:[[[id,x,y]],[...]], links:[[[a,b,n]],[...]] }
// Metres on 105 x 68, rounded to 0.5, each side normalised to attack towards x = 105.

const L = 105, W = 68, C = 12, R = 8;
const r1 = (v) => Math.round(v * 2) / 2;
const OUT = { goal: 'g', saved: 's', blocked: 'b' };

/**
 * Collects heat and average-position samples while a match is played, then builds the viz block.
 * @returns {{ sample:(ps:Array<{id:number,side:number,isGK?:boolean}>, ax:(p:any)=>number, ay:(p:any)=>number)=>void,
 *   build:(report:{shots?:any[], passNet?:Array<Record<string,number>>}|null)=>{v:1,shots:any[],heat:number[][],avg:any[][],links:any[][]} }}
 */
export function createVizSampler() {
  const heat = [new Array(C * R).fill(0), new Array(C * R).fill(0)];
  /** @type {Map<number,{side:number,x:number,y:number,n:number}>} */
  const acc = new Map();
  return {
    /** One sample of the on-pitch players, in each team's attacking frame (ax/ay). */
    sample(ps, ax, ay) {
      for (const p of ps) {
        const x = ax(p), y = ay(p);
        if (!p.isGK) {
          const c = Math.min(C - 1, Math.max(0, Math.floor(x / L * C))), r = Math.min(R - 1, Math.max(0, Math.floor(y / W * R)));
          heat[p.side][r * C + c]++;
        }
        const a = acc.get(p.id) || { side: p.side, x: 0, y: 0, n: 0 }; a.x += x; a.y += y; a.n++; acc.set(p.id, a);
      }
    },
    build(report) {
      const rep = report || {};
      const shots = (rep.shots || []).filter((s) => s && s.x != null).map((s) => {
        const flip = s.x < L / 2;
        return [s.side, s.min ?? Math.floor((s.t || 0) / 60), r1(flip ? L - s.x : s.x), r1(flip ? W - s.y : s.y), +(+s.xg || 0).toFixed(3), OUT[s.outcome] || 'o', s.by];
      });
      const maxN = Math.max(0, ...[...acc.values()].map((a) => a.n));
      /** @type {any[][]} */ const avg = [[], []];
      for (const [id, a] of acc) if (a.n >= maxN * 0.5) avg[a.side].push([id, r1(a.x / a.n), r1(a.y / a.n)]);
      const links = [0, 1].map((i) => Object.entries((rep.passNet || [])[i] || {}).map(([k, n]) => { const [a, b] = k.split('>').map(Number); return [a, b, n]; }));
      return { v: 1, shots, heat: heat.map((g) => g.slice()), avg, links };
    },
  };
}
