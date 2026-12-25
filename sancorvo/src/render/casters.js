// Who throws a shadow, and how finely drawn. The sun has two pictures: 0-40 m and 36-150 m. Each only gets what can be seen in it,
// cars and people use a coarser mesh than on screen, and heroes one melted-together stand-in (the real thing in cutscenes).
export class Casters {
  constructor(g) {
    this.g = g; const S = g.sky.sun.shadow, F = S.getFrustum, sm = g.r.shadowMap, draw = sm.render;
    S.getFrustum = i => { this.set(i); return F.call(S, i); }; sm.render = (...a) => { draw.apply(sm, a); if (this.on) this.set(-1); };
  }
  /** 0 near picture, 1 far picture, -1 everything back to normal */
  set(i) {
    const g = this.g, near = i === 0, off = i < 0; this.on = !off;
    for (const k of g.cars) { const L = k.look, G = L.model.geo.body, d = k.cd; if (off) { L.body.geometry = G[L.lod]; continue; } L.body.castShadow = near ? d < 50 : d > 26 && d < 150; L.tyres.castShadow = near && d < 24; L.body.geometry = G[near && d < 9 ? 0 : near && d < 26 ? 1 : 2]; }
    for (const p of g.people) p.human.caster(off ? 0 : (p.cd ?? 0) < (near ? 50 : 26) !== near ? 1 : near && g.cine?.on && p.cd < 14 ? 3 : 2);
    if (this.more) for (const h of this.more) h.caster(off ? 0 : near ? 2 : 3);
    for (const t in g.props.batches) for (const m of g.props.batches[t].levels) m.count = off ? m.nAll : near ? m.nNear : m.nMid;
  }
}
