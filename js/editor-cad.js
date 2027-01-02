/* ==========================================================================
   EDITOR-CAD.JS — Noyau de modélisation paramétrique de l'Atelier CAO
   • Esquisses 2D (lignes, arcs, cercles, rectangles, polygones) avec contraintes
     et cotes, résolues par un solveur itératif
   • Fonctions : Extrusion (ajout / coupe, symétrique, dépouille), Révolution,
     Perçage ; arbre d'historique modifiable (supprimer, réordonner, désactiver)
   • Pièces multiples (caisse / tourelle / canon), matériau, volumes creux
   • Export vers le format « design » de l'Atelier du jeu (tank-designs.js, pièces « poly »)
   Pas de barre de vie : chaque pièce est un volume de matière avec un matériau physique.
   Dépend de cad-csg.js (CADGeo).  Unités : millimètres.
   ========================================================================== */
(function (G) {
  "use strict";
  const GEO = G.CADGeo;
  const uid = p => p + Math.random().toString(36).slice(2, 7);
  const clone = o => JSON.parse(JSON.stringify(o));
  const RAD = Math.PI / 180;

  const MATERIALS = { rha: "Acier blindé (RHA)", hard: "Acier dur", al: "Aluminium", comp: "Composite (céramique)", w: "Tungstène" };
  const MAT_COLOR = { rha: "#7d8a8e", hard: "#b5694a", al: "#aab4ae", comp: "#c4d578", w: "#9a8b8b" };
  const GROUPS = { hull: "Caisse", turret: "Tourelle", gun: "Canon" };
  /* Modules internes du jeu (mêmes types que TD.MODPRESETS de js/tank-designs.js) : n = nom, c = couleur */
  const MODULES = {
    engine: { n: "Moteur", c: "#ff7a45" }, trans: { n: "Transmission", c: "#e0b341" }, fuel: { n: "Réservoir", c: "#e8d44d" }, ammo: { n: "Soute à munitions", c: "#ff4d4d" },
    breech: { n: "Culasse", c: "#c77dff" }, ring: { n: "Entraînement de tourelle", c: "#4db4ff" }, stabilizer: { n: "Stabilisateur", c: "#4dd9c0" }, vision: { n: "Périscope / optique", c: "#9be08a" },
    radiator: { n: "Radiateur", c: "#59d0ff" }, exhaust: { n: "Échappement", c: "#b0b0b0" }, airfilter: { n: "Filtre à air", c: "#c9c9a6" }, oil: { n: "Réservoir d'huile", c: "#a0703c" },
    apu: { n: "Groupe auxiliaire", c: "#7a8cff" }, elev: { n: "Mécanisme d'élévation", c: "#d98cff" }, recoil: { n: "Frein de recul", c: "#ff9ad5" }, fan: { n: "Ventilation / extracteur", c: "#8fe3d0" },
    extbottle: { n: "Bouteilles d'extincteur", c: "#ff6b6b" }, radio: { n: "Poste radio", c: "#9db4c0" }, smoke: { n: "Lance-fumigènes", c: "#d0d0d0" }, battery: { n: "Batterie", c: "#ffd24d" }, crew: { n: "Équipier", c: "#5fd38a" }
  };
  const MODULE_KINDS = Object.fromEntries(Object.keys(MODULES).map(k => [k, MODULES[k].n]));
  const CREW_ROLES = { driver: "Conducteur", radio: "Radio / mitrailleur", gunner: "Tireur", loader: "Chargeur", commander: "Chef de char" };
  const MODS_REQUIRED = ["engine", "trans", "breech", "ring"];

  /* ───────────── Plans d'esquisse ───────────── */
  /* XY = profil (vue de côté), XZ = plan (vue de dessus), YZ = face (vue de face), ou « custom » sur une face */
  function planeFrame(pl) {
    const off = pl.offset || 0;
    if (pl.type === "custom") return { o: pl.o.slice(), x: pl.x.slice(), y: pl.y.slice(), n: pl.n.slice() };
    if (pl.type === "XZ") return { o: [0, off, 0], x: [1, 0, 0], y: [0, 0, -1], n: [0, 1, 0] };
    if (pl.type === "YZ") return { o: [off, 0, 0], x: [0, 0, -1], y: [0, 1, 0], n: [1, 0, 0] };
    return { o: [0, 0, off], x: [1, 0, 0], y: [0, 1, 0], n: [0, 0, 1] };
  }
  function frameOnFace(p, n) {
    n = GEO.unit(n); const up = Math.abs(n[1]) > 0.95 ? [1, 0, 0] : [0, 1, 0]; let x = GEO.unit(GEO.cross(up, n)); if (Math.abs(n[1]) > 0.95) x = [1, 0, 0] && GEO.unit(GEO.cross([0, 0, -1], n));
    return { type: "custom", o: p.slice(), x, y: GEO.cross(n, x), n };
  }
  const PLANE_NAMES = { XY: "Profil (XY)", XZ: "Dessus (XZ)", YZ: "Face (YZ)", custom: "Sur une face" };

  /* ───────────── Esquisse ───────────── */
  class Sketch {
    constructor(id, plane) { this.id = id || uid("sk_"); this.name = "Esquisse"; this.plane = plane || { type: "XY", offset: 0 }; this.pts = []; this.ents = []; this.cons = []; }
    pt(id) { return this.pts.find(p => p.id === id); }
    ent(id) { return this.ents.find(e => e.id === id); }
    addPoint(x, y, tol) {
      const t = tol === undefined ? 1e-6 : tol; for (const p of this.pts) if (Math.hypot(p.x - x, p.y - y) <= t) return p.id;
      const p = { id: uid("p"), x, y }; this.pts.push(p); return p.id;
    }
    addLine(a, b, construction) { if (a === b) return null; const dup = this.ents.find(e => e.t === "line" && ((e.a === a && e.b === b) || (e.a === b && e.b === a))); if (dup) return dup.id; const e = { id: uid("l"), t: "line", a, b, cst: !!construction }; this.ents.push(e); return e.id; }
    addCircle(c, r) { const e = { id: uid("c"), t: "circle", c, r }; this.ents.push(e); return e.id; }
    addArc(c, a, b) { const e = { id: uid("a"), t: "arc", c, a, b }; this.ents.push(e); return e.id; }
    /* arc par trois points : départ, point intermédiaire, arrivée → centre + sens trigonométrique */
    addArc3(p1, pm, p2) {
      const A = this.pt(p1), B = this.pt(pm), C = this.pt(p2); const d = 2 * (A.x * (B.y - C.y) + B.x * (C.y - A.y) + C.x * (A.y - B.y)); if (Math.abs(d) < 1e-9) return null;
      const ux = ((A.x * A.x + A.y * A.y) * (B.y - C.y) + (B.x * B.x + B.y * B.y) * (C.y - A.y) + (C.x * C.x + C.y * C.y) * (A.y - B.y)) / d, uy = ((A.x * A.x + A.y * A.y) * (C.x - B.x) + (B.x * B.x + B.y * B.y) * (A.x - C.x) + (C.x * C.x + C.y * C.y) * (B.x - A.x)) / d;
      const c = this.addPoint(ux, uy, -1), cross = (B.x - A.x) * (C.y - A.y) - (B.y - A.y) * (C.x - A.x);   // >0 : A→M→C tourne dans le sens trigonométrique
      return cross > 0 ? this.addArc(c, p1, p2) : this.addArc(c, p2, p1);
    }
    addRect(x1, y1, x2, y2) {
      const a = this.addPoint(x1, y1), b = this.addPoint(x2, y1), c = this.addPoint(x2, y2), d = this.addPoint(x1, y2), ids = [this.addLine(a, b), this.addLine(b, c), this.addLine(c, d), this.addLine(d, a)];
      this.cons.push({ id: uid("k"), t: "hor", e: [ids[0]] }, { id: uid("k"), t: "hor", e: [ids[2]] }, { id: uid("k"), t: "ver", e: [ids[1]] }, { id: uid("k"), t: "ver", e: [ids[3]] }); return ids;
    }
    addPolygon(cx, cy, r, n, rot) { const ids = [], ps = []; for (let i = 0; i < n; i++) { const a = (rot || 0) + 2 * Math.PI * i / n; ps.push(this.addPoint(cx + r * Math.cos(a), cy + r * Math.sin(a))); } for (let i = 0; i < n; i++) ids.push(this.addLine(ps[i], ps[(i + 1) % n])); for (let i = 1; i < n; i++) this.cons.push({ id: uid("k"), t: "eq", e: [ids[0], ids[i]] }); return ids; }
    removeEnt(id) { this.ents = this.ents.filter(e => e.id !== id); this.cons = this.cons.filter(k => !(k.e || []).includes(id)); this.gc(); }
    gc() { const used = new Set(); for (const e of this.ents) { if (e.a) used.add(e.a); if (e.b) used.add(e.b); if (e.c && e.t !== "line") used.add(e.c); } for (const k of this.cons) for (const p of k.p || []) used.add(p); this.pts = this.pts.filter(p => used.has(p.id) || p.fix); }
    /* Contraintes ------------------------------------------------------ */
    addCons(t, e, v, p) {
      const same = this.cons.find(k => k.t === t && JSON.stringify(k.e || []) === JSON.stringify(e || []) && JSON.stringify(k.p || []) === JSON.stringify(p || []));
      if (same) { if (v !== undefined) same.v = v; return same; }
      if (t === "hor") this.cons = this.cons.filter(k => !(k.t === "ver" && k.e[0] === e[0])); if (t === "ver") this.cons = this.cons.filter(k => !(k.t === "hor" && k.e[0] === e[0]));
      const k = { id: uid("k"), t, e: e || [], p: p || [], v }; this.cons.push(k); return k;
    }
    removeCons(id) { this.cons = this.cons.filter(k => k.id !== id); }
    lineLen(e) { const a = this.pt(e.a), b = this.pt(e.b); return Math.hypot(b.x - a.x, b.y - a.y); }
    radiusOf(e) { if (e.t === "circle") return e.r; const c = this.pt(e.c), a = this.pt(e.a); return Math.hypot(a.x - c.x, a.y - c.y); }
    solve(pinned, iters) {
      const pin = new Set(pinned || []); for (const p of this.pts) if (p.fix) pin.add(p.id);
      const P = {}; for (const p of this.pts) P[p.id] = p, p._w = pin.has(p.id) ? 0 : 1;
      const mv = (p, dx, dy) => { if (p._w) { p.x += dx; p.y += dy; } };
      const moveSeg = (a, b, tx1, ty1, tx2, ty2, k) => {                              // rapproche a→t1, b→t2 (k = intensité)
        const wa = a._w, wb = b._w, s = wa + wb; if (!s) return; const fa = wa / s, fb = wb / s;
        const d1x = (tx1 - a.x) * k, d1y = (ty1 - a.y) * k, d2x = (tx2 - b.x) * k, d2y = (ty2 - b.y) * k;
        if (wa && wb) { a.x += d1x; a.y += d1y; b.x += d2x; b.y += d2y; } else if (wa) { a.x += d1x + d2x; a.y += d1y + d2y; } else { b.x += d1x + d2x; b.y += d1y + d2y; }
      };
      const setLen = (a, b, L) => { const dx = b.x - a.x, dy = b.y - a.y, l = Math.hypot(dx, dy) || 1e-9, s = a._w + b._w; if (!s) return; const k = (l - L) / l; mv(a, dx * k * a._w / s, dy * k * a._w / s); mv(b, -dx * k * b._w / s, -dy * k * b._w / s); };
      const dirTo = (a, b, dx, dy, sgn) => { const l = Math.hypot(b.x - a.x, b.y - a.y), cx = (a.x + b.x) / 2, cy = (a.y + b.y) / 2; moveSeg(a, b, cx - dx * l / 2 * sgn, cy - dy * l / 2 * sgn, cx + dx * l / 2 * sgn, cy + dy * l / 2 * sgn, 0.7); };
      const N = iters || 60;
      for (let it = 0; it < N; it++) {
        for (const k of this.cons) {
          const E = (k.e || []).map(i => this.ent(i)), L0 = E[0];
          if (k.t === "hor" || k.t === "ver") { if (!L0 || L0.t !== "line") continue; const a = P[L0.a], b = P[L0.b], h = k.t === "hor"; const m = h ? (a.y * a._w + b.y * b._w) / ((a._w + b._w) || 1) : (a.x * a._w + b.x * b._w) / ((a._w + b._w) || 1);
            if (!a._w && !b._w) continue; if (h) { const t = (a._w && b._w) ? m : (a._w ? b.y : a.y); if (a._w) a.y += (t - a.y) * 0.9; if (b._w) b.y += (t - b.y) * 0.9; } else { const t = (a._w && b._w) ? m : (a._w ? b.x : a.x); if (a._w) a.x += (t - a.x) * 0.9; if (b._w) b.x += (t - b.x) * 0.9; } }
          else if (k.t === "len" && L0 && L0.t === "line") setLen(P[L0.a], P[L0.b], k.v);
          else if (k.t === "dist") { const a = P[k.p[0]], b = P[k.p[1]]; if (a && b) setLen(a, b, k.v); }
          else if (k.t === "rad" && L0) { if (L0.t === "circle") L0.r = k.v; else { const c = P[L0.c]; for (const q of [P[L0.a], P[L0.b]]) { const dx = q.x - c.x, dy = q.y - c.y, l = Math.hypot(dx, dy) || 1e-9; if (q._w) { q.x = c.x + dx / l * k.v; q.y = c.y + dy / l * k.v; } } } }
          else if (k.t === "eq") { const M = E[1]; if (!L0 || !M) continue; if (L0.t === "line" && M.t === "line") { const avg = (this.lineLen(L0) + this.lineLen(M)) / 2; setLen(P[L0.a], P[L0.b], avg); setLen(P[M.a], P[M.b], avg); } else if (L0.t === "circle" && M.t === "circle") { const avg = (L0.r + M.r) / 2; L0.r = avg; M.r = avg; } }
          else if ((k.t === "par" || k.t === "perp") && E.length === 2 && E[0].t === "line" && E[1].t === "line") {
            const a1 = P[E[0].a], b1 = P[E[0].b], a2 = P[E[1].a], b2 = P[E[1].b]; let dx = b1.x - a1.x, dy = b1.y - a1.y; const l = Math.hypot(dx, dy) || 1; dx /= l; dy /= l;
            if (k.t === "perp") { const t = dx; dx = -dy; dy = t; } const sg = ((b2.x - a2.x) * dx + (b2.y - a2.y) * dy) >= 0 ? 1 : -1; dirTo(a2, b2, dx, dy, sg); }
          else if (k.t === "ang" && E.length === 2 && E[0].t === "line" && E[1].t === "line") {
            const a1 = P[E[0].a], b1 = P[E[0].b], a2 = P[E[1].a], b2 = P[E[1].b], t1 = Math.atan2(b1.y - a1.y, b1.x - a1.x), t = t1 + k.v * RAD; dirTo(a2, b2, Math.cos(t), Math.sin(t), 1); }
        }
        for (const e of this.ents) if (e.t === "arc") { const c = P[e.c], a = P[e.a], b = P[e.b], ra = Math.hypot(a.x - c.x, a.y - c.y), rb = Math.hypot(b.x - c.x, b.y - c.y), r = (ra + rb) / 2; for (const q of [a, b]) { if (!q._w) continue; const dx = q.x - c.x, dy = q.y - c.y, l = Math.hypot(dx, dy) || 1e-9; q.x = c.x + dx / l * r; q.y = c.y + dy / l * r; } }
      }
      for (const p of this.pts) delete p._w;
    }
    /* Boucles fermées en polylignes [[x,y]…] ------------------------------- */
    edgePts(e, arcStep) {
      if (e.t === "line") { const a = this.pt(e.a), b = this.pt(e.b); return [[a.x, a.y], [b.x, b.y]]; }
      const c = this.pt(e.c), a = this.pt(e.a), b = this.pt(e.b), r = this.radiusOf(e); let a0 = Math.atan2(a.y - c.y, a.x - c.x), a1 = Math.atan2(b.y - c.y, b.x - c.x); while (a1 <= a0) a1 += 2 * Math.PI;
      const n = Math.max(2, Math.ceil((a1 - a0) / ((arcStep || 8) * RAD))), out = []; for (let i = 0; i <= n; i++) { const t = a0 + (a1 - a0) * i / n; out.push([c.x + r * Math.cos(t), c.y + r * Math.sin(t)]); } out[0] = [a.x, a.y]; out[n] = [b.x, b.y]; return out;
    }
    loops(circSegs) {
      const out = [], used = new Set(), edges = this.ents.filter(e => !e.cst && (e.t === "line" || e.t === "arc"));
      for (const e of this.ents) if (e.t === "circle" && !e.cst) { const c = this.pt(e.c), n = circSegs || 32, l = []; for (let i = 0; i < n; i++) { const t = 2 * Math.PI * i / n; l.push([c.x + e.r * Math.cos(t), c.y + e.r * Math.sin(t)]); } out.push({ pts: l, ents: [e.id] }); }
      const ends = e => e.t === "line" ? [e.a, e.b] : [e.a, e.b];
      for (const start of edges) {
        if (used.has(start.id)) continue; const chain = [], visited = [start]; let cur = start, from = ends(start)[0], to = ends(start)[1]; const first = from; let ok = false, safety = 0;
        const dirPts = (e, f) => { const p = this.edgePts(e); return ends(e)[0] === f ? p : p.slice().reverse(); };
        chain.push(dirPts(cur, from)); 
        while (safety++ < 2000) {
          if (to === first) { ok = true; break; }
          const nx = edges.find(e => !visited.includes(e) && !used.has(e.id) && (e.a === to || e.b === to)); if (!nx) break;
          visited.push(nx); chain.push(dirPts(nx, to)); to = nx.a === to ? nx.b : nx.a; cur = nx;
        }
        if (ok) { const l = []; for (const seg of chain) for (let i = 0; i < seg.length - 1; i++) l.push(seg[i]); if (l.length >= 3) { out.push({ pts: l, ents: visited.map(v => v.id) }); visited.forEach(v => used.add(v.id)); } }
      }
      return out;
    }
    toJSON() { return clone({ id: this.id, name: this.name, plane: this.plane, pts: this.pts, ents: this.ents, cons: this.cons }); }
    static fromJSON(j) { const s = new Sketch(j.id, j.plane); s.name = j.name || "Esquisse"; s.pts = clone(j.pts || []); s.ents = clone(j.ents || []); s.cons = clone(j.cons || []); return s; }
  }

  /* ───────────── Pièce (corps) ───────────── */
  class Part {
    constructor(id, name) {
      this.id = id || uid("pt_"); this.name = name || "Pièce"; this.grp = "hull"; this.material = "rha"; this.color = ""; this.paint = true; this.mirror = false;
      this.simRes = 4; this.isCavity = false; this.modKind = "fuel"; this.hidden = false; this.sketches = []; this.features = []; this._cache = null; this._key = "";
    }
    sketch(id) { return this.sketches.find(s => s.id === id); }
    feature(id) { return this.features.find(f => f.id === id); }
    dirty() { this._cache = null; }
    /* Reconstruit le solide en rejouant l'historique. Renvoie { polys, errors:{featureId:msg} } */
    evaluate() {
      const key = JSON.stringify([this.sketches.map(s => s.toJSON()), this.features]); if (this._cache && this._key === key) return this._cache;
      let solid = [], errors = {};
      for (const f of this.features) {
        if (f.suppressed) continue;
        try {
          if (f.type === "shell") {
            if (!solid.length) { errors[f.id] = "Aucune matière à évider"; continue; } const T = f.p.t || {}, base = Math.max(0, +f.p.thick || 0);
            const AX = [["px", [1, 0, 0]], ["nx", [-1, 0, 0]], ["py", [0, 1, 0]], ["ny", [0, -1, 0]], ["pz", [0, 0, 1]], ["nz", [0, 0, -1]]];
            const tOf = n => { for (const [k, a] of AX) if (GEO.dot(n, a) > 0.995 && T[k] !== undefined && T[k] !== null && T[k] !== "" && isFinite(+T[k])) return Math.max(0, +T[k]); return base; };
            const inner = GEO.shellInner(GEO.heal(solid), tOf); solid = GEO.CSG.subtract(solid, inner); continue;
          }
          if (f.type === "fillet" || f.type === "chamfer") {
            if (!solid.length) { errors[f.id] = "Aucune matière"; continue; } const list = f.p.edges || (f.p.edge ? [f.p.edge] : []); if (!list.length) { errors[f.id] = "Arête non définie"; continue; }
            let bad = 0, msg = ""; const sz = Math.max(0.01, f.p.size || 1), hs = GEO.heal(solid), tools = [];
            for (const E0 of list) { const E = GEO.relocateEdge(hs, E0); if (!E) { bad++; continue; } try { tools.push(GEO.edgeCutter(E, f.type, sz, f.id)); } catch (er) { bad++; msg = er.message; } }
            for (const r of tools) { try { const v0 = GEO.signedVolume(solid), ns = r.add ? GEO.CSG.union(solid, r.tool) : GEO.CSG.subtract(solid, r.tool); if (Math.abs(v0 - GEO.signedVolume(ns)) < 1e-9 * Math.max(1, Math.abs(v0))) { bad++; continue; } solid = ns; } catch (er) { bad++; msg = er.message; } }
            if (bad) errors[f.id] = bad === list.length ? (msg || "L'arête n'existe plus à cet endroit") : bad + " arête(s) sur " + list.length + " non traitée(s)" + (msg ? " : " + msg : ""); continue;
          }
          const tool = this.buildTool(f); if (!tool || !tool.length) { errors[f.id] = "Rien à construire (esquisse vide ou non fermée)"; continue; }
          const cut = f.p.op === "cut";
          if (cut) { if (!solid.length) { errors[f.id] = "Aucune matière à couper"; continue; } solid = GEO.CSG.subtract(solid, tool); }
          else solid = solid.length ? GEO.CSG.union(solid, tool) : tool;
        } catch (e) { errors[f.id] = "Erreur : " + e.message; }
      }
      this._cache = { polys: GEO.heal(solid), errors }; this._key = key; return this._cache;
    }
    buildTool(f) {
      const P = f.p;
      if (f.type === "extrude" || f.type === "revolve") {
        const sk = this.sketch(P.sketchId); if (!sk) throw new Error("esquisse introuvable"); const loops = sk.loops().map(l => l.pts); if (!loops.length) return null; const fr = planeFrame(sk.plane);
        if (f.type === "extrude") {
          const d = P.through ? 20000 : Math.max(0.01, P.dist || 1), dir = P.dir === -1 ? -1 : 1; let h0 = 0, h1 = d * dir; if (P.sym) { h0 = -d / 2; h1 = d / 2; } if (P.through && P.op === "cut" && !P.sym) { h0 = -d * 0.5 * 0 - 1; h1 = d * dir; }
          const lo = Math.min(h0, h1), hi = Math.max(h0, h1); const tp = P.endOffset ? Math.atan(P.endOffset / Math.max(1e-6, hi - lo)) * 180 / Math.PI : (P.taper || 0); return GEO.extrude(loops, fr, lo, hi, tp, f.id);
        }
        let axis; const A = P.axis || "y"; if (A === "x") axis = { p: [0, 0], d: [1, 0] }; else if (A === "y") axis = { p: [0, 0], d: [0, 1] };
        else { const e = sk.ent(A); if (!e || e.t !== "line") throw new Error("axe introuvable"); const a = sk.pt(e.a), b = sk.pt(e.b), l = Math.hypot(b.x - a.x, b.y - a.y) || 1; axis = { p: [a.x, a.y], d: [(b.x - a.x) / l, (b.y - a.y) / l] }; }
        return GEO.revolve(loops.filter(() => true), fr, axis, Math.min(360, Math.max(1, P.angle || 360)), f.id);
      }
      if (f.type === "hole" && P.sketchId) {            // perçage suivant la forme d'une esquisse
        const sk = this.sketch(P.sketchId); if (!sk) throw new Error("esquisse introuvable"); const loops = sk.loops().map(l => l.pts); if (!loops.length) throw new Error("l'esquisse n'a aucun contour fermé"); const fr = planeFrame(sk.plane);
        if (P.through) return GEO.extrude(loops, fr, -20000, 20000, 0, f.id);
        const d = Math.max(0.01, P.depth || 20), dir = P.dir === -1 ? -1 : 1; return dir === 1 ? GEO.extrude(loops, fr, -d, 0.5, P.taper || 0, f.id) : GEO.extrude(loops, fr, -0.5, d, P.taper || 0, f.id);
      }
      if (f.type === "hole") {
        const n = GEO.unit(P.n || [0, 1, 0]), inward = [-n[0], -n[1], -n[2]], r = (P.dia || 20) / 2, depth = P.through ? 20000 : (P.depth || 20), o = GEO.add(P.o, GEO.mul(n, 0.5));
        return GEO.cylinder(o, inward, r, depth + 0.5, Math.max(12, Math.min(48, Math.round(r * 2))), f.id);
      }
      if (f.type === "box") return GEO.box(P.c, P.h[0], P.h[1], P.h[2], f.id);
      return null;
    }
    toJSON() { return clone({ id: this.id, name: this.name, grp: this.grp, material: this.material, color: this.color, paint: this.paint, mirror: this.mirror, simRes: this.simRes, isCavity: this.isCavity, modKind: this.modKind, hidden: this.hidden, sketches: this.sketches.map(s => s.toJSON()), features: this.features }); }
    static fromJSON(j) { const p = new Part(j.id, j.name); for (const k of ["grp", "material", "color", "paint", "mirror", "simRes", "isCavity", "modKind", "hidden"]) if (j[k] !== undefined) p[k] = j[k]; p.sketches = (j.sketches || []).map(Sketch.fromJSON); p.features = clone(j.features || []); return p; }
  }

  /* ───────────── Document ───────────── */
  class Doc {
    constructor(id, name) { this.id = id || uid("cad_"); this.name = name || "Nouveau char"; this.parts = []; this.props = { tp: [0, 1.9], gp: [1, 0.5], base: null, c1: "#5b6b3a", camo: "none" }; this.mods = []; this.run = null; this.version = 1; }
    part(id) { return this.parts.find(p => p.id === id); }
    toJSON() { return clone({ v: 1, id: this.id, name: this.name, props: this.props, mods: this.mods, run: this.run, parts: this.parts.map(p => p.toJSON()) }); }
    static fromJSON(j) { const d = new Doc(j.id, j.name); d.props = Object.assign(d.props, j.props || {}); d.mods = Array.isArray(j.mods) ? j.mods : []; d.run = j.run && Array.isArray(j.run.wheels) ? j.run : null; d.parts = (j.parts || []).map(Part.fromJSON); return d; }
    /* ───── Train de roulement : galets, barbotin, tendeur, rouleaux → chenille enroulée autour (enveloppe tendue) ───── */
    runPolys() {
      const R = this.run; if (!R || !R.on || !R.wheels.length) return null; const key = JSON.stringify(R); if (this._runKey === key) return this._runC;
      const FR = { o: [0, 0, 0], x: [1, 0, 0], y: [0, 1, 0], n: [0, 0, 1] }, circ = (w, r, n) => { const a = []; for (let i = 0; i < n; i++) { const t = i / n * Math.PI * 2; a.push([w.x + r * Math.cos(t), w.y + r * Math.sin(t)]); } return a; };
      const hull = pts => { pts = pts.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]); const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]), lo = [], up = []; for (const p of pts) { while (lo.length > 1 && cr(lo[lo.length - 2], lo[lo.length - 1], p) <= 0) lo.pop(); lo.push(p); } for (let i = pts.length - 1; i >= 0; i--) { const p = pts[i]; while (up.length > 1 && cr(up[up.length - 2], up[up.length - 1], p) <= 0) up.pop(); up.push(p); } lo.pop(); up.pop(); return lo.concat(up); };
      const wt = { road: 0.9, sprocket: 0.8, idler: 0.8, roller: 0.5 }, wheels = [], track = [], out = { wheels: [], track: [], path: [] };
      const inTrack = R.wheels.filter(w => w.r > 0), outer = hull([].concat(...inTrack.map(w => circ(w, w.r + R.t, 40)))), inner = hull([].concat(...inTrack.map(w => circ(w, w.r, 40))));
      out.path = hull([].concat(...inTrack.map(w => circ(w, w.r + R.t / 2, 40)))).map(p => [Math.round(p[0] * 10) / 10, Math.round(p[1] * 10) / 10]);
      for (const side of [1, -1]) {
        const zc = side * R.z, z0 = zc - R.w / 2, z1 = zc + R.w / 2; out.track.push(...GEO.extrude([outer, inner], FR, z0, z1, 0, "track"));
        for (const w of inTrack) { const ww = R.w * (wt[w.kind] || 0.8), a = circ(w, w.r, 28); out.wheels.push(...GEO.extrude([a], FR, zc - ww / 2, zc + ww / 2, 0, "wheel"), ...GEO.extrude([circ(w, w.r * 0.35, 16)], FR, zc - ww / 2 - 20, zc + ww / 2 + 20, 0, "hub")); }
      }
      this._runKey = key; this._runC = out; return out;
    }
    defaultRun(n) {
      let hb = null; for (const pt of this.parts) { if (pt.grp !== "hull" || pt.isCavity || pt.hidden) continue; const ev = pt.evaluate(); if (!ev.polys.length) continue; const q = GEO.bounds(ev.polys); hb = hb ? [Math.min(hb[0], q[0]), Math.min(hb[1], q[1]), Math.min(hb[2], q[2]), Math.max(hb[3], q[3]), Math.max(hb[4], q[4]), Math.max(hb[5], q[5])] : q; }
      hb = hb || [-3000, 200, -1500, 3000, 1500, 1500]; const L = hb[3] - hb[0], W = hb[5] - hb[2], cx = (hb[3] + hb[0]) / 2, t = 70, r = Math.round(L * 0.075), w = Math.round(Math.max(300, W * 0.11) / 10) * 10, z = Math.round(W / 2 - w / 2), m = Math.max(3, Math.min(10, n || 6)), wheels = [], id = () => "w" + Math.random().toString(36).slice(2, 7), R = v => Math.round(v);
      for (let i = 0; i < m; i++) wheels.push({ id: id(), kind: "road", x: R(cx - L * 0.3 + (L * 0.6) * i / (m - 1)), y: t + r, r });
      wheels.push({ id: id(), kind: "sprocket", x: R(cx + L * 0.44), y: R(t + r * 1.35), r: R(r * 0.62) }); wheels.push({ id: id(), kind: "idler", x: R(cx - L * 0.44), y: R(t + r * 1.1), r: R(r * 0.9) });
      for (let i = 0; i < 3; i++) wheels.push({ id: id(), kind: "roller", x: R(cx - L * 0.2 + L * 0.2 * i), y: R(t + r * 1.62), r: R(r * 0.35) });
      return { on: true, z, w, t, wheels };
    }
    /* Disposition standard des modules (même règle que TD.defaultMods du jeu), déduite de la caisse et de la tourelle. Unités : mm, repère de l'éditeur. */
    defaultMods() {
      const tp = this.props.tp, gp = this.props.gp, hb = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9], tb = hb.slice(); let hasH = false, hasT = false;
      for (const pt of this.parts) { if (pt.hidden || pt.isCavity) continue; const ev = pt.evaluate(); if (!ev.polys.length) continue; const b = GEO.bounds(ev.polys).map(v => v / 1000), T = pt.grp !== "hull", dst = T ? tb : hb; for (let i = 0; i < 3; i++) { dst[i] = Math.min(dst[i], b[i]); dst[i + 3] = Math.max(dst[i + 3], b[i + 3]); } if (T) hasT = true; else hasH = true; }
      if (!hasH) return [];
      const r3 = v => Math.round(v * 1000) / 1000, out = [], L = Math.max(1, hb[3] - hb[0]), W = Math.max(1, hb[5] - hb[2]), cx = (hb[3] + hb[0]) / 2, minY = hb[1];
      const H = Math.max(0.8, tp[1] - minY), y0 = minY + 0.4, hh = Math.max(0.3, tp[1] - y0), tl = hasT ? tb[3] - tb[0] : 2.2, tw = hasT ? tb[5] - tb[2] : 2.2, th = hasT ? Math.max(0.5, tb[4] - tp[1]) : 0.85, tcx = hasT ? (tb[3] + tb[0]) / 2 - tp[0] : 0, cb = Math.min(0.45, th * 0.5);
      const push = (id, pre, name, g, c, h, extra) => { const o = g === "hull" ? [0, 0] : tp; out.push(Object.assign({ id, pre, name, g, c: [(c[0] + o[0]) * 1000, (c[1] + o[1]) * 1000, c[2] * 1000].map(r3), h: h.map(v => Math.max(5, v * 1000)).map(r3) }, extra || {})); };
      const hm = (id, pre, name, c, h) => push(id, pre, name, "hull", [cx + c[0], c[1], c[2]], h), tm = (id, pre, name, c, h) => push(id, pre, name, "turret", [tcx + c[0], c[1], c[2]], h);
      const crew = (role, g, ccx, ccz, headTop, floor) => { const base = g === "hull" ? cx : tcx; push(role, "crew", CREW_ROLES[role], g, [base + ccx, (headTop + floor) / 2, ccz], [0.3, (headTop - floor) / 2, 0.25], { role }); };
      hm("engine", "engine", "Moteur", [-L * 0.28, y0 + hh * 0.42, 0], [L * 0.14, hh * 0.42, W * 0.28]); hm("trans", "trans", "Transmission", [L * 0.34, y0 + hh * 0.3, 0], [L * 0.09, hh * 0.3, W * 0.2]);
      hm("fuelL", "fuel", "Réservoir G", [-L * 0.02, y0 + hh * 0.25, -W * 0.36], [L * 0.12, hh * 0.25, W * 0.07]); hm("fuelR", "fuel", "Réservoir D", [-L * 0.02, y0 + hh * 0.25, W * 0.36], [L * 0.12, hh * 0.25, W * 0.07]);
      const bh = Math.min(0.42, hh * 0.42), hullHead = Math.min(tp[1] - 0.08, y0 + hh * 0.55 + bh);
      crew("driver", "hull", L * 0.3, -W * 0.22, hullHead, y0); crew("radio", "hull", L * 0.3, W * 0.22, hullHead, y0);
      hm("rackH", "ammo", "Soute coque", [L * 0.1, y0 + hh * 0.22, W * 0.3], [L * 0.07, hh * 0.22, W * 0.07]); hm("rackH2", "ammo", "Soute coque", [L * 0.1, y0 + hh * 0.22, -W * 0.3], [L * 0.07, hh * 0.22, W * 0.07]);
      crew("gunner", "turret", tl * 0.02, -tw * 0.24, th * 0.35 + cb, y0 - tp[1]); crew("loader", "turret", tl * 0.02, tw * 0.24, th * 0.35 + cb, y0 - tp[1]); crew("commander", "turret", -tl * 0.22, tw * 0.2, th * 0.35 + cb, y0 - tp[1]);
      tm("breech", "breech", "Culasse", [tl * 0.05, gp[1], 0], [tl * 0.14, Math.min(0.2, th * 0.18), Math.min(0.18, tw * 0.12)]); tm("ring", "ring", "Entraînement de tourelle", [0, 0.06, 0], [tl * 0.38, 0.1, tw * 0.38]);
      tm("rackT", "ammo", "Soute tourelle", [-tl * 0.34, th * 0.3, 0], [tl * 0.1, th * 0.25, tw * 0.28]); tm("recoil", "recoil", "Frein de recul", [tl * 0.2, gp[1] + 0.22, 0], [tl * 0.1, 0.08, 0.08]);
      tm("elev", "elev", "Mécanisme d'élévation", [tl * 0.02, gp[1] - 0.25, tw * 0.1], [0.1, 0.1, 0.1]); tm("fan", "fan", "Ventilation / extracteur", [-tl * 0.1, th * 0.55, -tw * 0.18], [0.1, 0.06, 0.1]); tm("stabilizer", "stabilizer", "Stabilisateur", [0, th * 0.12, 0], [tl * 0.18, 0.12, tw * 0.18]);
      hm("vision", "vision", "Périscope / optique", [L * 0.05, minY + H * 0.8, 0], [0.18, 0.16, W * 0.1]); hm("radiator", "radiator", "Radiateur", [-L * 0.46, y0 + hh * 0.5, 0], [L * 0.04, hh * 0.35, W * 0.3]);
      hm("exhaust", "exhaust", "Échappement", [-L * 0.47, y0 + hh * 0.75, W * 0.3], [L * 0.03, hh * 0.1, W * 0.05]); hm("airfilter", "airfilter", "Filtre à air", [-L * 0.33, y0 + hh * 0.85, -W * 0.3], [L * 0.05, hh * 0.1, W * 0.07]);
      hm("oil", "oil", "Réservoir d'huile", [-L * 0.2, y0 + hh * 0.2, 0], [L * 0.05, hh * 0.15, W * 0.12]); hm("extbottle", "extbottle", "Bouteilles d'extincteur", [L * 0.18, y0 + hh * 0.7, W * 0.12], [L * 0.03, hh * 0.1, W * 0.04]); hm("battery", "battery", "Batterie", [-L * 0.11, y0 + hh * 0.62, 0], [L * 0.08, hh * 0.14, W * 0.18]);
      return out;
    }
    /* Format « design » du jeu : { id, name, base, paint, tp, gp, parts:[…poly], mods:[…] } — mètres, +X avant, +Y haut, +Z droite */
    exportDesign() {
      const tp = this.props.tp, gp = this.props.gp, parts = [], mods = [], cav = [], k = 0.001;
      for (const pt of this.parts) {
        if (pt.hidden) continue; const ev = pt.evaluate(); if (!ev.polys.length) continue;
        const ox = pt.grp === "hull" ? 0 : tp[0] + (pt.grp === "gun" ? gp[0] : 0), oy = pt.grp === "hull" ? 0 : tp[1] + (pt.grp === "gun" ? gp[1] : 0);
        if (pt.isCavity) { const b = GEO.bounds(ev.polys), tox = pt.grp === "hull" ? 0 : tp[0], toy = pt.grp === "hull" ? 0 : tp[1]; mods.push({ id: pt.id.slice(0, 40), pre: pt.modKind || "fuel", name: pt.name.slice(0, 40), g: pt.grp === "hull" ? "hull" : "turret", c: [(b[0] + b[3]) / 2 * k - tox, (b[1] + b[4]) / 2 * k - toy, (b[2] + b[5]) / 2 * k].map(v => Math.round(v * 1e4) / 1e4), h: [(b[3] - b[0]) / 2 * k, (b[4] - b[1]) / 2 * k, (b[5] - b[2]) / 2 * k].map(v => Math.round(v * 1e4) / 1e4) }); continue; }
        const mesh = GEO.toVF(ev.polys, k, ox * 1000, oy * 1000, 0);
        parts.push({ id: pt.id, name: pt.name, type: "poly", grp: pt.grp, p: [0, 0, 0], r: [0, 0, 0], s: [1, 1, 1], params: { V: mesh.V, F: mesh.F }, col: pt.color || MAT_COLOR[pt.material] || "#888888", paint: !!pt.paint && !pt.color, mirror: !!pt.mirror, rough: 0.75, metal: 0.25, cad: { material: pt.material, simRes: pt.simRes } });
      }
      const rg = this.runPolys(); let running = null;
      if (rg) { const mk = (id, name, polys, col, rough) => { const mesh = GEO.toVF(polys, k, 0, 0, 0); parts.push({ id, name, type: "poly", grp: "hull", p: [0, 0, 0], r: [0, 0, 0], s: [1, 1, 1], params: { V: mesh.V, F: mesh.F }, col, paint: false, mirror: false, rough, metal: 0.3, cad: { material: "steel", simRes: 8 } }); };
        mk("chenilles", "Chenilles", rg.track, "#3a3a36", 0.95); mk("galets", "Train de roulement", rg.wheels, "#59584f", 0.8);
        running = { z: this.run.z * k, w: this.run.w * k, t: this.run.t * k, wheels: this.run.wheels.map(w => ({ kind: w.kind, x: w.x * k, y: w.y * k, r: w.r * k })), path: rg.path.map(p => [p[0] * k, p[1] * k].map(v => Math.round(v * 1e4) / 1e4)) }; }
      for (const m of this.mods.slice(0, 40)) {
        const t = m.g === "hull" ? [0, 0] : tp, r4 = v => Math.round(v * 1e4) / 1e4, cx = m.c[0] * k - t[0], cz = m.c[2] * k, g = m.g === "hull" ? "hull" : "turret";
        if (m.pre === "crew") mods.push({ id: String(m.role || m.id).slice(0, 40), pre: "crew", role: m.role || "driver", name: String(m.name || "Équipier").slice(0, 40), g, c: [r4(cx), r4((m.c[1] + m.h[1]) * k - t[1]), r4(cz)], f: r4((m.c[1] - m.h[1]) * k - t[1]), h: [0.3, 0.5, 0.25] });
        else if (MODULES[m.pre]) mods.push({ id: String(m.id).slice(0, 40), pre: m.pre, name: String(m.name || MODULES[m.pre].n).slice(0, 40), g, c: [r4(cx), r4(m.c[1] * k - t[1]), r4(cz)], h: m.h.map(v => r4(v * k)) });
      }
      return { id: this.id.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 40) || "cad", name: this.name.slice(0, 60), base: this.props.base || null, paint: { c1: this.props.c1, c2: "#3d4a27", c3: "#7e8a52", camo: this.props.camo || "none", seed: 1 }, tp: tp.slice(), gp: gp.slice(), parts, mods, running, source: "cad" };
    }
  }

  /* ───────────── Stockage local ───────────── */
  const LS = "tankCAD_docs", LSL = "tankCAD_last";
  const rd = () => { try { const o = JSON.parse(localStorage.getItem(LS)); return o && typeof o === "object" ? o : {}; } catch (e) { return {}; } };
  const Store = {
    list() { const o = rd(); return Object.keys(o).map(k => ({ id: k, name: o[k].name, parts: (o[k].parts || []).length, t: o[k].t || 0 })).sort((a, b) => b.t - a.t); },
    save(doc) { const o = rd(), j = doc.toJSON(); j.t = Date.now(); o[doc.id] = j; localStorage.setItem(LS, JSON.stringify(o)); localStorage.setItem(LSL, doc.id); },
    load(id) { const o = rd(); return o[id] ? Doc.fromJSON(o[id]) : null; },
    last() { return Store.load(localStorage.getItem(LSL)); },
    remove(id) { const o = rd(); delete o[id]; localStorage.setItem(LS, JSON.stringify(o)); }
  };

  /* Historique annuler / rétablir (instantanés JSON) */
  class History {
    constructor() { this.u = []; this.r = []; }
    push(doc) { const s = JSON.stringify(doc.toJSON()); if (this.u.length && this.u[this.u.length - 1] === s) return; this.u.push(s); if (this.u.length > 80) this.u.shift(); this.r = []; }
    undo(doc) { if (this.u.length < 2) return null; this.r.push(this.u.pop()); return Doc.fromJSON(JSON.parse(this.u[this.u.length - 1])); }
    redo() { if (!this.r.length) return null; const s = this.r.pop(); this.u.push(s); return Doc.fromJSON(JSON.parse(s)); }
  }

  G.TankCAD = { uid, Sketch, Part, Doc, Store, History, planeFrame, frameOnFace, MATERIALS, MAT_COLOR, GROUPS, MODULE_KINDS, MODULES, CREW_ROLES, MODS_REQUIRED, PLANE_NAMES, GEO };
  if (typeof module !== "undefined") module.exports = G.TankCAD;
})(typeof window !== "undefined" ? window : globalThis);
