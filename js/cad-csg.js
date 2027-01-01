/* ==========================================================================
   CAD-CSG.JS — Géométrie solide pour l'Atelier CAO (aucune dépendance)
   • triangulation de polygones avec trous (découpage d'oreilles)
   • extrusion (avec dépouille), révolution, cylindre de perçage
   • opérations booléennes par arbres BSP : union, soustraction, intersection
   • conversion en maillage d'affichage et en {V, F} (format « poly » du jeu)
   Unités : millimètres.  Un solide = liste de polygones convexes { v:[[x,y,z],…], n:[nx,ny,nz], w }.
   ========================================================================== */
(function (G) {
  "use strict";
  const EPS = 1e-4;
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
  const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const len = a => Math.hypot(a[0], a[1], a[2]), unit = a => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

  /* ───────────── Polygone convexe ───────────── */
  function newell(v) { let x = 0, y = 0, z = 0; for (let i = 0; i < v.length; i++) { const a = v[i], b = v[(i + 1) % v.length]; x += (a[1] - b[1]) * (a[2] + b[2]); y += (a[2] - b[2]) * (a[0] + b[0]); z += (a[0] - b[0]) * (a[1] + b[1]); } return [x, y, z]; }
  function mkPoly(v, tag) { const n0 = newell(v), l = len(n0); if (l < 1e-12) return null; const n = [n0[0] / l, n0[1] / l, n0[2] / l]; return { v, n, w: dot(n, v[0]), tag }; }
  const flipPoly = p => { p.v.reverse(); p.n = [-p.n[0], -p.n[1], -p.n[2]]; p.w = -p.w; return p; };
  const clonePoly = p => ({ v: p.v.map(a => a.slice()), n: p.n.slice(), w: p.w, tag: p.tag });

  function splitPoly(pl, poly, cf, cb, f, b) {         // pl = {n,w}
    let type = 0; const types = [];
    for (const v of poly.v) { const t = dot(pl.n, v) - pl.w, ty = t < -EPS ? 2 : t > EPS ? 1 : 0; type |= ty; types.push(ty); }
    switch (type) {
      case 0: (dot(pl.n, poly.n) > 0 ? cf : cb).push(poly); break;
      case 1: f.push(poly); break;
      case 2: b.push(poly); break;
      case 3: {
        const fv = [], bv = [];
        for (let i = 0; i < poly.v.length; i++) {
          const j = (i + 1) % poly.v.length, ti = types[i], tj = types[j], vi = poly.v[i], vj = poly.v[j];
          if (ti !== 2) fv.push(vi); if (ti !== 1) bv.push(ti !== 2 ? vi.slice() : vi);
          if ((ti | tj) === 3) { const t = (pl.w - dot(pl.n, vi)) / dot(pl.n, sub(vj, vi)), p = add(vi, mul(sub(vj, vi), t)); fv.push(p); bv.push(p.slice()); }
        }
        if (fv.length >= 3) { const q = mkPoly(fv, poly.tag); if (q) { q.n = poly.n; q.w = poly.w; f.push(q); } }
        if (bv.length >= 3) { const q = mkPoly(bv, poly.tag); if (q) { q.n = poly.n; q.w = poly.w; b.push(q); } }
      }
    }
  }
  /* ───────────── Arbre BSP ───────────── */
  class Node {
    constructor(polys) { this.pl = null; this.front = null; this.back = null; this.polys = []; if (polys && polys.length) this.build(polys); }
    clone() { const n = new Node(); n.pl = this.pl && { n: this.pl.n.slice(), w: this.pl.w }; n.front = this.front && this.front.clone(); n.back = this.back && this.back.clone(); n.polys = this.polys.map(clonePoly); return n; }
    invert() { for (const p of this.polys) flipPoly(p); if (this.pl) { this.pl = { n: [-this.pl.n[0], -this.pl.n[1], -this.pl.n[2]], w: -this.pl.w }; } if (this.front) this.front.invert(); if (this.back) this.back.invert(); const t = this.front; this.front = this.back; this.back = t; }
    clipPolys(polys) {
      if (!this.pl) return polys.slice(); let f = [], b = [];
      for (const p of polys) splitPoly(this.pl, p, f, b, f, b);
      if (this.front) f = this.front.clipPolys(f); b = this.back ? this.back.clipPolys(b) : [];
      return f.concat(b);
    }
    clipTo(bsp) { this.polys = bsp.clipPolys(this.polys); if (this.front) this.front.clipTo(bsp); if (this.back) this.back.clipTo(bsp); }
    all() { let r = this.polys.slice(); if (this.front) r = r.concat(this.front.all()); if (this.back) r = r.concat(this.back.all()); return r; }
    build(polys) {
      if (!polys.length) return; if (!this.pl) { const p = polys[Math.floor(polys.length / 2)]; this.pl = { n: p.n.slice(), w: p.w }; }
      const f = [], b = []; for (const p of polys) splitPoly(this.pl, p, this.polys, this.polys, f, b);
      if (f.length) { if (!this.front) this.front = new Node(); this.front.build(f); }
      if (b.length) { if (!this.back) this.back = new Node(); this.back.build(b); }
    }
  }
  const CSG = {
    union(A, B) { if (!A.length) return B; if (!B.length) return A; const a = new Node(A.map(clonePoly)), b = new Node(B.map(clonePoly)); a.clipTo(b); b.clipTo(a); b.invert(); b.clipTo(a); b.invert(); a.build(b.all()); return a.all(); },
    subtract(A, B) { if (!A.length || !B.length) return A; const a = new Node(A.map(clonePoly)), b = new Node(B.map(clonePoly)); a.invert(); a.clipTo(b); b.clipTo(a); b.invert(); b.clipTo(a); b.invert(); a.build(b.all()); a.invert(); return a.all(); },
    intersect(A, B) { if (!A.length || !B.length) return []; const a = new Node(A.map(clonePoly)), b = new Node(B.map(clonePoly)); a.invert(); b.clipTo(a); b.invert(); a.clipTo(b); b.clipTo(a); a.build(b.all()); a.invert(); return a.all(); }
  };

  /* ───────────── Triangulation 2D ───────────── */
  const area2 = p => { let s = 0; for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length]; s += a[0] * b[1] - b[0] * a[1]; } return s / 2; };
  function segInter(a, b, c, d) { const o = (p, q, r) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]); const d1 = o(a, b, c), d2 = o(a, b, d), d3 = o(c, d, a), d4 = o(c, d, b); return ((d1 > 1e-9 && d2 < -1e-9) || (d1 < -1e-9 && d2 > 1e-9)) && ((d3 > 1e-9 && d4 < -1e-9) || (d3 < -1e-9 && d4 > 1e-9)); }
  function inTri(p, a, b, c) { const s = (p1, p2, p3) => (p1[0] - p3[0]) * (p2[1] - p3[1]) - (p2[0] - p3[0]) * (p1[1] - p3[1]); const d1 = s(p, a, b), d2 = s(p, b, c), d3 = s(p, c, a); return !((d1 < -1e-9 || d2 < -1e-9 || d3 < -1e-9) && (d1 > 1e-9 || d2 > 1e-9 || d3 > 1e-9)); }
  /* outer : [[x,y]…] ; holes : [[[x,y]…]…] → { pts, tris:[[i,j,k]…] } (sommets de pts, triangles CCW) */
  function triangulate(outer, holes) {
    let ring = outer.slice(); if (area2(ring) < 0) ring.reverse();
    const hs = (holes || []).map(h => { h = h.slice(); if (area2(h) > 0) h.reverse(); return h; }).sort((a, b) => Math.max(...b.map(p => p[0])) - Math.max(...a.map(p => p[0])));
    for (const h of hs) {                                    // pont entre le trou et l'anneau extérieur
      let mi = 0; for (let i = 1; i < h.length; i++) if (h[i][0] > h[mi][0]) mi = i; const M = h[mi];
      const cand = ring.map((p, i) => [i, Math.hypot(p[0] - M[0], p[1] - M[1])]).sort((a, b) => a[1] - b[1]); let bi = -1;
      for (const [i] of cand) { const P = ring[i]; let ok = true;
        for (let k = 0; k < ring.length && ok; k++) { const a = ring[k], b = ring[(k + 1) % ring.length]; if (a === P || b === P) continue; if (segInter(M, P, a, b)) ok = false; }
        for (let k = 0; k < h.length && ok; k++) { const a = h[k], b = h[(k + 1) % h.length]; if (a === M || b === M) continue; if (segInter(M, P, a, b)) ok = false; }
        if (ok) { bi = i; break; } }
      if (bi < 0) bi = cand[0][0];
      const hh = h.slice(mi).concat(h.slice(0, mi)); ring = ring.slice(0, bi + 1).concat(hh, [hh[0]], ring.slice(bi));
    }
    const n = ring.length, idx = ring.map((_, i) => i), tris = []; let guard = n * n + 10;
    const isEar = (i0, i1, i2) => { const a = ring[i0], b = ring[i1], c = ring[i2]; if ((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) <= 1e-12) return false;
      for (const j of idx) { if (j === i0 || j === i1 || j === i2) continue; const p = ring[j]; if ((p[0] === a[0] && p[1] === a[1]) || (p[0] === b[0] && p[1] === b[1]) || (p[0] === c[0] && p[1] === c[1])) continue; if (inTri(p, a, b, c)) return false; } return true; };
    while (idx.length > 3 && guard-- > 0) {
      let cut = false;
      for (let k = 0; k < idx.length; k++) { const i0 = idx[(k + idx.length - 1) % idx.length], i1 = idx[k], i2 = idx[(k + 1) % idx.length]; if (isEar(i0, i1, i2)) { tris.push([i0, i1, i2]); idx.splice(k, 1); cut = true; break; } }
      if (!cut) { const k = 0; tris.push([idx[idx.length - 1], idx[k], idx[1]]); idx.splice(k, 1); }       // polygone dégénéré : on avance quand même
    }
    if (idx.length === 3) tris.push([idx[0], idx[1], idx[2]]);
    return { pts: ring, tris: tris.filter(t => { const a = ring[t[0]], b = ring[t[1]], c = ring[t[2]]; return Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) > 1e-9; }) };
  }

  /* ───────────── Profils 2D : imbrication des boucles ───────────── */
  /* loops : [[[x,y]…]…] → régions { outer, holes } (profondeur paire = matière, impaire = trou) */
  function regions(loops) {
    const L = loops.filter(l => l.length >= 3).map(l => ({ p: l, a: Math.abs(area2(l)), parent: -1, depth: 0 }));
    const inside = (pt, poly) => { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const a = poly[i], b = poly[j]; if ((a[1] > pt[1]) !== (b[1] > pt[1]) && pt[0] < (b[0] - a[0]) * (pt[1] - a[1]) / (b[1] - a[1]) + a[0]) c = !c; } return c; };
    L.forEach((l, i) => { let best = -1; L.forEach((m, j) => { if (i !== j && m.a > l.a && inside(l.p[0], m.p) && (best < 0 || m.a < L[best].a)) best = j; }); l.parent = best; });
    L.forEach(l => { let d = 0, q = l.parent; while (q >= 0) { d++; q = L[q].parent; } l.depth = d; });
    const out = []; L.forEach((l, i) => { if (l.depth % 2 === 0) out.push({ outer: l.p, holes: L.filter(h => h.parent === i && h.depth % 2 === 1).map(h => h.p) }); });
    return out;
  }
  /* décale une boucle de d (positif = vers la gauche du sens de parcours) avec jonction en onglet */
  function offsetLoop(loop, d) {
    const n = loop.length, out = [];
    for (let i = 0; i < n; i++) {
      const a = loop[(i + n - 1) % n], b = loop[i], c = loop[(i + 1) % n];
      let e1 = [b[0] - a[0], b[1] - a[1]], e2 = [c[0] - b[0], c[1] - b[1]]; const l1 = Math.hypot(e1[0], e1[1]) || 1, l2 = Math.hypot(e2[0], e2[1]) || 1;
      e1 = [e1[0] / l1, e1[1] / l1]; e2 = [e2[0] / l2, e2[1] / l2];
      const n1 = [-e1[1], e1[0]], n2 = [-e2[1], e2[0]]; let m = [n1[0] + n2[0], n1[1] + n2[1]]; const ml = Math.hypot(m[0], m[1]);
      if (ml < 1e-6) { out.push([b[0] + n1[0] * d, b[1] + n1[1] * d]); continue; }
      m = [m[0] / ml, m[1] / ml]; const k = d / Math.max(0.2, m[0] * n1[0] + m[1] * n1[1]); out.push([b[0] + m[0] * k, b[1] + m[1] * k]);
    }
    return out;
  }

  /* ───────────── Repère d'un plan d'esquisse ───────────── */
  /* frame = { o:[x,y,z], x:[…], y:[…], n:[…] } ; point 2D (u,v) + hauteur h → monde */
  const toW = (f, u, v, h) => [f.o[0] + f.x[0] * u + f.y[0] * v + f.n[0] * h, f.o[1] + f.x[1] * u + f.y[1] * v + f.n[1] * h, f.o[2] + f.x[2] * u + f.y[2] * v + f.n[2] * h];
  function signedVolume(polys) { let s = 0; for (const p of polys) for (let i = 1; i + 1 < p.v.length; i++) s += dot(p.v[0], cross(p.v[i], p.v[i + 1])); return s / 6; }
  function fixOrientation(polys) { if (signedVolume(polys) < 0) polys.forEach(flipPoly); return polys; }

  /* Extrusion de régions entre h0 et h1 le long de la normale, avec dépouille (taper, en degrés, vers l'intérieur) */
  function extrude(loops, frame, h0, h1, taper, tag) {
    const polys = [], push = (v, t) => { const q = mkPoly(v, tag); if (q) polys.push(q); };
    const dh = h1 - h0; let off = Math.tan((taper || 0) * Math.PI / 180) * Math.abs(dh);
    for (const R of regions(loops)) {
      const outer = area2(R.outer) < 0 ? R.outer.slice().reverse() : R.outer, holes = R.holes.map(h => area2(h) > 0 ? h.slice().reverse() : h);
      if (off > 0) { const okAt = o => { const t = offsetLoop(outer, o); return area2(t) > 1e-3 && area2(t) < area2(outer) && holes.every(h => area2(offsetLoop(h, o)) < -1e-3); }; if (!okAt(off)) { let lo = 0, hi = off; for (let k = 0; k < 24; k++) { const m = (lo + hi) / 2; if (okAt(m)) lo = m; else hi = m; } off = lo * 0.995; } }
      const bot = [outer, ...holes], top = bot.map(l => off ? offsetLoop(l, off) : l);
      const T0 = triangulate(outer, holes);
      for (const t of T0.tris) push([toW(frame, ...T0.pts[t[2]], h0), toW(frame, ...T0.pts[t[1]], h0), toW(frame, ...T0.pts[t[0]], h0)]);
      if (off) { const T1 = triangulate(top[0], top.slice(1)); for (const t of T1.tris) push(t.map(i => toW(frame, T1.pts[i][0], T1.pts[i][1], h1))); }
      else for (const t of T0.tris) push(t.map(i => toW(frame, T0.pts[i][0], T0.pts[i][1], h1)));
      bot.forEach((l, li) => { const u = top[li]; for (let i = 0; i < l.length; i++) { const j = (i + 1) % l.length;
        push([toW(frame, l[i][0], l[i][1], h0), toW(frame, l[j][0], l[j][1], h0), toW(frame, u[j][0], u[j][1], h1), toW(frame, u[i][0], u[i][1], h1)]); } });
    }
    return fixOrientation(polys);
  }
  /* Révolution autour de l'axe 2D { p:[u,v], d:[du,dv] } (d unitaire), angle en degrés */
  function revolve(loops, frame, axis, angle, tag) {
    const full = angle >= 359.99, seg = Math.max(6, Math.ceil(angle / 7.5)), ang = angle * Math.PI / 180, polys = [];
    const ax3 = unit(add(mul(frame.x, axis.d[0]), mul(frame.y, axis.d[1]))), org = toW(frame, axis.p[0], axis.p[1], 0);
    const rot = (pt, a) => { const r = sub(pt, org), c = Math.cos(a), s = Math.sin(a), k = dot(ax3, r), kx = cross(ax3, r); return add(org, add(add(mul(r, c), mul(kx, s)), mul(ax3, k * (1 - c)))); };
    const eq = (a, b) => Math.abs(a[0] - b[0]) < 1e-6 && Math.abs(a[1] - b[1]) < 1e-6 && Math.abs(a[2] - b[2]) < 1e-6;
    const push = v => { const w = v.filter((p, i) => !eq(p, v[(i + 1) % v.length])); if (w.length >= 3) { const q = mkPoly(w, tag); if (q) polys.push(q); } };
    for (const R of regions(loops)) {
      const outer = area2(R.outer) < 0 ? R.outer.slice().reverse() : R.outer, holes = R.holes.map(h => area2(h) > 0 ? h.slice().reverse() : h);
      for (const l of [outer, ...holes]) for (let i = 0; i < l.length; i++) { const a = toW(frame, l[i][0], l[i][1], 0), b = toW(frame, l[(i + 1) % l.length][0], l[(i + 1) % l.length][1], 0);
        for (let s = 0; s < seg; s++) { const a0 = ang * s / seg, a1 = ang * (s + 1) / seg; push([rot(a, a0), rot(b, a0), rot(b, a1), rot(a, a1)]); } }
      if (!full) { const T = triangulate(outer, holes); for (const t of T.tris) { const P = t.map(i => toW(frame, T.pts[i][0], T.pts[i][1], 0)); push(P.slice().reverse()); push(P.map(p => rot(p, ang))); } }
    }
    return fixOrientation(polys);
  }
  /* Cylindre plein (outil de perçage) : base en o, axe n, rayon r, hauteur h */
  function cylinder(o, n, r, h, segs, tag) {
    n = unit(n); const a = Math.abs(n[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0], x = unit(cross(n, a)), y = cross(n, x), fr = { o, x, y, n }, loop = [];
    for (let i = 0; i < segs; i++) { const t = 2 * Math.PI * i / segs; loop.push([r * Math.cos(t), r * Math.sin(t)]); }
    return extrude([loop], fr, 0, h, 0, tag);
  }
  function box(c, hx, hy, hz, tag) { const x0 = c[0] - hx, x1 = c[0] + hx, y0 = c[1] - hy, y1 = c[1] + hy, z0 = c[2] - hz, z1 = c[2] + hz; return extrude([[[x0, y0], [x1, y0], [x1, y1], [x0, y1]]], { o: [0, 0, 0], x: [1, 0, 0], y: [0, 1, 0], n: [0, 0, 1] }, z0, z1, 0, tag); }

  /* ───────────── Conversions ───────────── */
  /* Maillage d'affichage : triangles à normales plates + arêtes vives */
  function toMesh(polys, edgeAngle) {
    const pos = [], nor = [], key = p => Math.round(p[0] * 100) + "," + Math.round(p[1] * 100) + "," + Math.round(p[2] * 100), emap = new Map(), cs = Math.cos((edgeAngle === undefined ? 20 : edgeAngle) * Math.PI / 180);
    for (let pi = 0; pi < polys.length; pi++) { const p = polys[pi]; for (let i = 1; i + 1 < p.v.length; i++) for (const q of [p.v[0], p.v[i], p.v[i + 1]]) { pos.push(q[0], q[1], q[2]); nor.push(p.n[0], p.n[1], p.n[2]); }
      for (let i = 0; i < p.v.length; i++) { const a = key(p.v[i]), b = key(p.v[(i + 1) % p.v.length]); if (a === b) continue; const k = a < b ? a + "|" + b : b + "|" + a; let e = emap.get(k); if (!e) { e = { a: p.v[i], b: p.v[(i + 1) % p.v.length], f: [] }; emap.set(k, e); } e.f.push(pi); } }
    // faces planes : regroupe les polygones coplanaires reliés par une arête commune
    const par = polys.map((_, i) => i), find = i => { while (par[i] !== i) { par[i] = par[par[i]]; i = par[i]; } return i; };
    for (const e of emap.values()) if (e.f.length === 2) { const A = polys[e.f[0]], B = polys[e.f[1]]; if (dot(A.n, B.n) > 0.9999 && Math.abs(A.w - B.w) < 1e-2) par[find(e.f[0])] = find(e.f[1]); }
    const groups = new Map(); polys.forEach((p, i) => { const g = find(i); (groups.get(g) || groups.set(g, []).get(g)).push(i); });
    const inside = (q, p) => { for (let i = 0; i < p.v.length; i++) { const a = p.v[i], b = p.v[(i + 1) % p.v.length]; if (dot(cross(sub(b, a), sub(q, a)), p.n) < -1e-9) return false; } return true; };
    const pk = p => Math.round(p.n[0] * 1000) + "," + Math.round(p.n[1] * 1000) + "," + Math.round(p.n[2] * 1000) + "," + Math.round(p.w * 10), planeMap = new Map();
    polys.forEach((p, i) => { const k = pk(p); (planeMap.get(k) || planeMap.set(k, []).get(k)).push(i); });
    const lines = [];
    for (const e of emap.values()) {
      let sharp;
      if (e.f.length === 2) sharp = find(e.f[0]) !== find(e.f[1]) && dot(polys[e.f[0]].n, polys[e.f[1]].n) < cs;
      else if (e.f.length === 1) {
        const p = polys[e.f[0]], ab = sub(e.b, e.a), L = len(ab) || 1, out = unit(cross(ab, p.n)), eps = 0.01 * Math.min(L, 50) + 0.01, q = add(mul(add(e.a, e.b), 0.5), mul(out, eps));
        sharp = true; for (const j of (planeMap.get(pk(p)) || [])) { if (j === e.f[0]) continue; if (inside(q, polys[j])) { sharp = false; break; } }
      } else sharp = true;
      if (sharp) lines.push(e.a[0], e.a[1], e.a[2], e.b[0], e.b[1], e.b[2]);
    }
    return { pos: new Float32Array(pos), nor: new Float32Array(nor), lines: new Float32Array(lines), tris: pos.length / 9 };
  }
  /* {V, F} soudés (format « poly » de tank-designs.js) ; scale = facteur d'unité (0,001 : mm → m) */
  function toVF(polys, scale, ox, oy, oz) {
    const V = [], F = [], map = new Map(), s = scale || 1, R = v => Math.round(v * 1e4) / 1e4;
    const idx = p => { const q = [R((p[0] - (ox || 0)) * s), R((p[1] - (oy || 0)) * s), R((p[2] - (oz || 0)) * s)], k = q.join(","); let i = map.get(k); if (i === undefined) { i = V.length; V.push(q); map.set(k, i); } return i; };
    for (const p of polys) { const f = []; for (const v of p.v) { const i = idx(v); if (!f.length || f[f.length - 1] !== i) f.push(i); } if (f.length > 1 && f[0] === f[f.length - 1]) f.pop(); if (f.length >= 3 && new Set(f).size === f.length) F.push(f); }
    return { V, F };
  }
  function bounds(polys) { const b = [1e18, 1e18, 1e18, -1e18, -1e18, -1e18]; for (const p of polys) for (const v of p.v) for (let k = 0; k < 3; k++) { if (v[k] < b[k]) b[k] = v[k]; if (v[k] > b[k + 3]) b[k + 3] = v[k]; } return b; }
  /* Rayon contre triangles : renvoie { t, p, n } du premier contact */
  function raycast(polys, o, d) {
    let best = null;
    for (const p of polys) { const dn = dot(p.n, d); if (Math.abs(dn) < 1e-9) continue; const t = (p.w - dot(p.n, o)) / dn; if (t < 1e-6 || (best && t >= best.t)) continue; const q = add(o, mul(d, t));
      let ok = true; for (let i = 0; i < p.v.length; i++) { const a = p.v[i], b = p.v[(i + 1) % p.v.length]; if (dot(cross(sub(b, a), sub(q, a)), p.n) < -1e-6) { ok = false; break; } }
      if (ok) best = { t, p: q, n: p.n, poly: p }; }
    return best;
  }

  /* ───── Arêtes : sélection, congé et chanfrein ───── */
  const segDist = (q, a, b) => { const ab = sub(b, a), t = Math.max(0, Math.min(1, dot(sub(q, a), ab) / (dot(ab, ab) || 1))); return len(sub(q, add(a, mul(ab, t)))); };
  const centroid = p => { const c = [0, 0, 0]; for (const v of p.v) { c[0] += v[0]; c[1] += v[1]; c[2] += v[2]; } return mul(c, 1 / p.v.length); };
  /* Arête la plus proche du point cliqué sur le polygone touché. Renvoie { a, b, n1, n2, c1, c2 } (mm) ou null. */
  function edgeAt(polys, hit, maxDist) {
    const P = hit.poly; if (!P) return null; const cand = [];
    for (let i = 0; i < P.v.length; i++) { const a = P.v[i], b = P.v[(i + 1) % P.v.length]; cand.push({ a, b, d: segDist(hit.p, a, b) }); }
    cand.sort((x, y) => x.d - y.d); let best = null, Q = null;
    for (const c of cand) { if (c.d > (maxDist || 1e9)) break; const m = mul(add(c.a, c.b), 0.5);
      for (const q of polys) { if (q === P || dot(q.n, P.n) > 0.9999) continue; if (Math.abs(dot(q.n, m) - q.w) > 0.02 || Math.abs(dot(q.n, c.a) - q.w) > 0.02 || Math.abs(dot(q.n, c.b) - q.w) > 0.02) continue;
        let on = false; for (let i = 0; i < q.v.length; i++) if (segDist(m, q.v[i], q.v[(i + 1) % q.v.length]) < 0.05) { on = true; break; } if (on) { Q = q; break; } }
      if (Q) { best = c; break; } }
    if (!Q) return null;
    const o = best.a, dv = unit(sub(best.b, best.a)), T = p => dot(sub(p, o), dv), onLine = p => len(sub(sub(p, o), mul(dv, T(p)))) < 0.03;
    const range = pl => { const iv = []; for (const q of polys) { if (dot(q.n, pl.n) < 0.9999 || Math.abs(q.w - pl.w) > 0.02) continue; for (let i = 0; i < q.v.length; i++) { const a = q.v[i], b = q.v[(i + 1) % q.v.length]; if (onLine(a) && onLine(b)) iv.push([Math.min(T(a), T(b)), Math.max(T(a), T(b))]); } }
      let lo = Math.min(T(best.a), T(best.b)), hi = Math.max(T(best.a), T(best.b)), grew = true; while (grew) { grew = false; for (const [x, y] of iv) { if (x <= hi + 0.03 && y >= lo - 0.03 && (x < lo - 1e-6 || y > hi + 1e-6)) { lo = Math.min(lo, x); hi = Math.max(hi, y); grew = true; } } } return [lo, hi]; };
    const r1 = range(P), r2 = range(Q), lo = Math.max(r1[0], r2[0]), hi = Math.min(r1[1], r2[1]);
    return { a: add(o, mul(dv, lo)), b: add(o, mul(dv, hi)), n1: P.n.slice(), n2: Q.n.slice(), c1: centroid(P), c2: centroid(Q) };
  }
  /* Outil de coupe (à soustraire) pour un congé (kind "fillet") ou un chanfrein ("chamfer"). Lance une erreur si l'arête est concave. */
  function edgeCutter(E, kind, size, tag) {
    const e = unit(sub(E.b, E.a)), L = len(sub(E.b, E.a)), mid = mul(add(E.a, E.b), 0.5);
    let d1 = unit(cross(e, E.n1)), d2 = unit(cross(e, E.n2)); if (dot(d1, sub(E.c1, mid)) < 0) d1 = mul(d1, -1); if (dot(d2, sub(E.c2, mid)) < 0) d2 = mul(d2, -1);
    const concave = dot(d1, E.n2) > 1e-6 && dot(d2, E.n1) > 1e-6; if (!concave && (dot(d1, E.n2) > -1e-6 || dot(d2, E.n1) > -1e-6)) throw new Error("arête plane ou ambiguë");
    const cs = Math.max(-1, Math.min(1, dot(d1, d2))), th = Math.acos(cs);
    if (th < 0.05 || th > Math.PI - 0.05) throw new Error("angle de l'arête trop plat ou trop aigu");
    const pts = [];
    let sz = size; const lim = 0.9 * Math.min(L, 1e9); void lim;
    if (kind === "chamfer") { const T1 = add(mul(d1, sz), [0, 0, 0]), T2 = mul(d2, sz), M = mul(add(T1, T2), 0.5); pts.push(T1, T2, mul(M, -1)); }
    else {
      const t = sz / Math.tan(th / 2), T1 = mul(d1, t), T2 = mul(d2, t), bis = unit(add(d1, d2)), C = mul(bis, sz / Math.sin(th / 2)), u1 = unit(sub(T1, C)), u2 = unit(sub(T2, C)), phi = Math.acos(Math.max(-1, Math.min(1, dot(u1, u2)))), N = Math.max(4, Math.min(32, Math.ceil(phi / 0.12)));
      const w = unit(cross(cross(u1, u2), u1)); pts.push(T1);
      for (let i = 1; i < N; i++) { const a = phi * i / N; pts.push(add(C, mul(add(mul(u1, Math.cos(a)), mul(w, Math.sin(a))), sz))); }
      pts.push(T2); const arcMid = pts[Math.floor(pts.length / 2)]; pts.push(mul(arcMid, -0.0), mul(bis, -sz * 0.8));
      pts.splice(pts.length - 2, 1);
    }
    // repère de la section : x = d1, y = perpendiculaire dans le plan ⟂ e, n = e
    const fx = d1, fy = unit(cross(e, d1)), fr = { o: E.a, x: fx, y: fy, n: e }, mg = concave ? 0 : 0.3, m0 = mg + (concave ? 0 : sz * (E.k0 || 0) * 1.2), m1 = mg + (concave ? 0 : sz * (E.k1 || 0) * 1.2);
    const loop = pts.map(p => [dot(p, fx), dot(p, fy)]);
    return { tool: extrude([loop], fr, -m0, L + m1, 0, tag), add: concave };
  }

  const NEAR = (n, m) => dot(n, m) > 0.9999;
  /* Retrouve l'arête mémorisée dans le solide actuel (même paire de plans, la plus proche). */
  function relocateEdge(polys, E) {
    const om = mul(add(E.a, E.b), 0.5), len0 = len(sub(E.b, E.a)); let best = null;
    const Qs = polys.filter(q => NEAR(q.n, E.n2));
    for (const P of polys) { if (!NEAR(P.n, E.n1)) continue;
      for (let i = 0; i < P.v.length; i++) { const a = P.v[i], b = P.v[(i + 1) % P.v.length]; if (!Qs.some(q => Math.abs(dot(q.n, a) - q.w) < 0.02 && Math.abs(dot(q.n, b) - q.w) < 0.02)) continue;
        const d = segDist(om, a, b); if (!best || d < best.d) best = { P, a, b, d }; } }
    if (!best) return null;
    const r = edgeAt(polys, { poly: best.P, p: mul(add(best.a, best.b), 0.5) }, 1e-3); if (!r) return null;
    // garde l'orientation de l'arête d'origine, et ses coefficients de raccord
    if (dot(sub(r.b, r.a), sub(E.b, E.a)) < 0) { const t = r.a; r.a = r.b; r.b = t; }
    r.k0 = E.k0; r.k1 = E.k1; return r;
  }
  /* Enchaîne les arêtes tangentes (bord d'un trou, d'un arc…) à partir de E0, via le graphe d'arêtes du maillage. */
  function edgeChain(polys, E0, maxAng) {
    const cosT = Math.cos((maxAng || 25) * Math.PI / 180), kv = p => Math.round(p[0] * 100) + "," + Math.round(p[1] * 100) + "," + Math.round(p[2] * 100);
    const emap = new Map(), vadj = new Map();
    for (const P of polys) for (let i = 0; i < P.v.length; i++) { const a = P.v[i], b = P.v[(i + 1) % P.v.length], ka = kv(a), kb = kv(b); if (ka === kb) continue; const k = ka < kb ? ka + "|" + kb : kb + "|" + ka;
      let e = emap.get(k); if (!e) { e = { a, b, ps: [], k }; emap.set(k, e); for (const q of [ka, kb]) { if (!vadj.has(q)) vadj.set(q, []); vadj.get(q).push(e); } } e.ps.push(P); }
    const out = [Object.assign({}, E0, { k0: 0, k1: 0 })], seen = new Set();
    const mark = E => { seen.add(kv(E.a) + "|" + kv(E.b)); seen.add(kv(E.b) + "|" + kv(E.a)); }; mark(E0);
    const grow = fwd => {
      let cur = fwd ? out[out.length - 1] : out[0];
      for (let it = 0; it < 600; it++) {
        const v = fwd ? cur.b : cur.a, kk = kv(v); let found = null;
        for (const ed of vadj.get(kk) || []) { if (seen.has(ed.k) || seen.has(ed.k.split("|").reverse().join("|"))) continue;
          const P1 = ed.ps.find(p => NEAR(p.n, cur.n1) && Math.abs(p.w - cur.n1[0] * 0 - dot(cur.n1, cur.a)) < 0.02); if (!P1) continue;
          const W = ed.ps.find(p => p !== P1 && !NEAR(p.n, cur.n1) && dot(p.n, cur.n2) > cosT); if (!W) continue;
          const far = kv(ed.a) === kk ? ed.b : ed.a, F = { n1: P1.n.slice(), n2: W.n.slice(), c1: centroid(P1), c2: centroid(W) };
          F.a = fwd ? v : far; F.b = fwd ? far : v; found = F; break; }
        if (!found) break;
        const d0 = unit(sub(cur.b, cur.a)), d1 = unit(sub(found.b, found.a)), turn = Math.acos(Math.max(-1, Math.min(1, dot(d0, d1)))), k = Math.tan(turn / 2);
        mark(found);
        if (fwd) { cur.k1 = k; found.k0 = k; found.k1 = 0; out.push(found); } else { cur.k0 = k; found.k1 = k; found.k0 = 0; out.unshift(found); }
        cur = found; if (len(sub(out[0].a, out[out.length - 1].b)) < 0.05) break;
      }
    };
    grow(true); grow(false); return out;
  }

  /* Répare les « T-junctions » : insère dans chaque arête les sommets d'autres polygones qui tombent dessus. */
  function heal(polys) {
    const V = [], seen = new Set(), kv = p => Math.round(p[0] * 100) + "," + Math.round(p[1] * 100) + "," + Math.round(p[2] * 100);
    for (const P of polys) for (const p of P.v) { const k = kv(p); if (!seen.has(k)) { seen.add(k); V.push(p); } }
    V.sort((a, b) => a[0] - b[0]); const xs = V.map(v => v[0]);
    const lower = x => { let lo = 0, hi = xs.length; while (lo < hi) { const m = (lo + hi) >> 1; if (xs[m] < x) lo = m + 1; else hi = m; } return lo; };
    return polys.map(P => { const nv = []; let changed = false;
      for (let i = 0; i < P.v.length; i++) { const a = P.v[i], b = P.v[(i + 1) % P.v.length]; nv.push(a); const ab = sub(b, a), L2 = dot(ab, ab); if (L2 < 1e-6) continue;
        const x0 = Math.min(a[0], b[0]) - 0.02, x1 = Math.max(a[0], b[0]) + 0.02, ins = [];
        for (let j = lower(x0); j < V.length && V[j][0] <= x1; j++) { const q = V[j], t = dot(sub(q, a), ab) / L2; if (t <= 1e-4 || t >= 1 - 1e-4) continue; if (len(sub(q, add(a, mul(ab, t)))) < 0.02) ins.push([t, q]); }
        if (ins.length) { ins.sort((x, y) => x[0] - y[0]); for (const [, q] of ins) nv.push(q.slice()); changed = true; } }
      return changed ? { v: nv, n: P.n, w: P.w, tag: P.tag } : P; });
  }

  /* Coque : évide un solide CONVEXE. t(n) donne l'épaisseur de la paroi pour chaque face (0 = face ouverte). Renvoie l'intérieur à soustraire. */
  function shellInner(polys, tOf) {
    const pl = new Map(); for (const p of polys) { const k = Math.round(p.n[0] * 1e4) + "," + Math.round(p.n[1] * 1e4) + "," + Math.round(p.n[2] * 1e4) + "," + Math.round(p.w * 20); if (!pl.has(k)) pl.set(k, { n: p.n, w: p.w }); }
    const planes = [...pl.values()], verts = []; for (const p of polys) for (const v of p.v) verts.push(v);
    for (const { n, w } of planes) for (const v of verts) if (dot(n, v) > w + 0.05) throw new Error("coque : seules les formes convexes (pavé, prisme, tronc de pyramide) peuvent être évidées");
    const b = bounds(polys), c = [(b[0] + b[3]) / 2, (b[1] + b[4]) / 2, (b[2] + b[5]) / 2], big = Math.hypot(b[3] - b[0], b[4] - b[1], b[5] - b[2]) + 100;
    let inner = box(c, big, big, big, "shell");
    for (const { n, w } of planes) { const t = tOf(n); if (!(t > 0)) continue;
      const h = Math.abs(n[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0], x = unit(cross(n, h)), y = cross(n, x), o = mul(n, w - t), ctr = sub(c, mul(n, dot(n, c))), u = dot(sub(ctr, o), x), v = dot(sub(ctr, o), y), S = big * 3;
      const half = extrude([[[u - S, v - S], [u + S, v - S], [u + S, v + S], [u - S, v + S]]], { o, x, y, n }, -big * 3, 0, 0, "shell");
      inner = CSG.intersect(inner, half); if (!inner.length) throw new Error("paroi trop épaisse : il ne reste aucun vide"); }
    return inner;
  }
  G.CADGeo = { sub, add, mul, dot, cross, len, unit, CSG, triangulate, regions, offsetLoop, area2, extrude, revolve, cylinder, box, toMesh, toVF, bounds, raycast, heal, shellInner, edgeAt, edgeCutter, relocateEdge, edgeChain, signedVolume, toW, mkPoly };
  if (typeof module !== "undefined") module.exports = G.CADGeo;
})(typeof window !== "undefined" ? window : globalThis);
