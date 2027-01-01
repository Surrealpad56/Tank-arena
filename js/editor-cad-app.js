/* ==========================================================================
   EDITOR-CAD-APP.JS — Application CAO : scène 3D, esquisse interactive,
   fonctions (extrusion, révolution, perçage), sélection, historique,
   enregistrement et export vers le jeu.
   ========================================================================== */
(function (G) {
  "use strict";
  const CAD = G.TankCAD, GEO = CAD.GEO, UI = G.EditorUI, RAD = Math.PI / 180;
  const S = { doc: null, partId: null, sel: { kind: "doc", id: null }, mode: "model", sketchId: null, tool: "select", snap: 50, polySides: 6, tmp: null, skSel: [], hover: null, pending: null, chain: true, hist: new CAD.History(), dirty: false, saved: true, drag: null, needsDraw: true, sides: 6 };
  let view = null;
  const part = () => S.doc.part(S.partId), sketch = () => (S.mode === "sketch" ? part().sketch(S.sketchId) : null);
  const need = () => { S.needsDraw = true; };

  /* ───────────── Initialisation ───────────── */
  function init() {
    const glc = document.getElementById("cad-canvas"), ov = document.getElementById("cad-overlay");
    try { view = new G.CADView(glc, ov); } catch (e) { document.getElementById("cad-status").textContent = "WebGL indisponible : " + e.message; return; }
    S.view = view; view.resize();
    const last = CAD.Store.last(); S.doc = last || blankDoc(); S.partId = S.doc.parts[0].id; S.hist.push(S.doc); S.saved = true;
    UI.init(app); bind(); view.frame(docBounds()); refresh(); requestAnimationFrame(loop);
    addEventListener("resize", () => { view.resize(); need(); });
    addEventListener("beforeunload", e => { if (!S.saved) { e.preventDefault(); e.returnValue = ""; } });
  }
  function blankDoc() { const d = new CAD.Doc(null, "Nouveau char"), p = new CAD.Part(null, "Caisse"); d.parts.push(p); return d; }
  function docBounds() { let b = null; for (const p of S.doc.parts) { const ev = p.evaluate(); if (!ev.polys.length) continue; const q = GEO.bounds(ev.polys); b = b ? [Math.min(b[0], q[0]), Math.min(b[1], q[1]), Math.min(b[2], q[2]), Math.max(b[3], q[3]), Math.max(b[4], q[4]), Math.max(b[5], q[5])] : q; } return b || [0, 0, -1500, 6000, 2000, 1500]; }

  /* ───────────── Synchronisation de la scène ───────────── */
  const mirrorPolys = ps => ps.map(p => ({ v: p.v.map(a => [a[0], a[1], -a[2]]).reverse(), n: [p.n[0], p.n[1], -p.n[2]], w: p.w, tag: p.tag }));
  function syncScene() {
    const ids = new Set(), sk = S.mode === "sketch";
    for (const p of S.doc.parts) {
      const ev = p.evaluate(); if (!ev.polys.length) continue;
      if (!p._mesh || p._meshKey !== p._key) { p._mesh = GEO.toMesh(ev.polys); p._meshKey = p._key; p._mmesh = null; }
      const isSel = p.id === S.partId, col = p.color || CAD.MAT_COLOR[p.material] || "#888", alpha = p.isCavity ? 0.38 : (sk && !isSel ? 0.3 : 1), edge = isSel && S.sel.kind !== "doc" ? [1, 0.62, 0.17] : [0.07, 0.08, 0.1];
      view.setItem(p.id, p._mesh, { color: col, alpha, edge, key: p._key + "|" + col, visible: !p.hidden }); ids.add(p.id);
      if (p.mirror) { if (!p._mmesh) p._mmesh = GEO.toMesh(mirrorPolys(ev.polys)); view.setItem(p.id + "~m", p._mmesh, { color: col, alpha: alpha * (sk ? 1 : 1), edge, key: p._key + "|m|" + col, visible: !p.hidden }); ids.add(p.id + "~m"); }
    }
    view.prune(ids);
    // met à jour couleur/alpha sans reconstruire (setItem renvoie tôt si la clé est inchangée)
    for (const p of S.doc.parts) for (const id of [p.id, p.id + "~m"]) { const it = view.items.get(id); if (!it) continue; const isSel = p.id === S.partId; it.alpha = p.isCavity ? 0.38 : (sk && !isSel ? 0.3 : 1); it.edge = isSel && S.sel.kind !== "doc" ? [1, 0.62, 0.17] : [0.07, 0.08, 0.1]; it.visible = !p.hidden; const h = (CAD.MAT_COLOR[p.material] || "#888888"), c = p.color || h, m = /^#?([0-9a-f]{6})$/i.exec(c), v = m ? parseInt(m[1], 16) : 0x888888; it.color = [(v >> 16) / 255, ((v >> 8) & 255) / 255, (v & 255) / 255]; }
  }

  /* ───────────── Boucle de rendu ───────────── */
  function loop() { requestAnimationFrame(loop); if (!S.needsDraw) return; S.needsDraw = false; syncScene(); view.draw(drawExtras); drawOverlay(); }
  function drawExtras(v) {
    const sk = sketch(); if (sk) { const fr = CAD.planeFrame(sk.plane); v.planeQuad(fr, 6000); }
    if (S.hover && S.hover.hole) { const h = S.hover.hole, n = h.n, a = [h.p[0], h.p[1], h.p[2], h.p[0] + n[0] * 400, h.p[1] + n[1] * 400, h.p[2] + n[2] * 400]; v.lines(new Float32Array(a), [1, 0.62, 0.17], 1); }
  }

  /* ───────────── Esquisse : conversions et accrochage ───────────── */
  const frame = () => CAD.planeFrame(sketch().plane);
  const toLocal = (p, fr) => [(p[0] - fr.o[0]) * fr.x[0] + (p[1] - fr.o[1]) * fr.x[1] + (p[2] - fr.o[2]) * fr.x[2], (p[0] - fr.o[0]) * fr.y[0] + (p[1] - fr.o[1]) * fr.y[1] + (p[2] - fr.o[2]) * fr.y[2]];
  const toWorld = (u, v) => GEO.toW(frame(), u, v, 0);
  function mouseLocal(e) {
    const r = view.ov.getBoundingClientRect(), px = e.clientX - r.left, py = e.clientY - r.top, ray = view.ray(px, py), fr = frame(), w = view.rayPlane(ray, fr.o, fr.n); if (!w) return null;
    let [u, v] = toLocal(w, fr), id = null; const sk = sketch(), pr = view.project(w);
    for (const p of sk.pts) { const q = view.project(toWorld(p.x, p.y)); if (q && Math.hypot(q[0] - px, q[1] - py) < 11) { u = p.x; v = p.y; id = p.id; break; } }
    if (!id && S.snap > 0) { u = Math.round(u / S.snap) * S.snap; v = Math.round(v / S.snap) * S.snap; }
    return { u, v, id, px, py };
  }
  function hitSketch(px, py) {
    const sk = sketch(); let best = null, bd = 1e9;
    for (const p of sk.pts) { const q = view.project(toWorld(p.x, p.y)); if (!q) continue; const d = Math.hypot(q[0] - px, q[1] - py); if (d < 10 && d < bd) { best = { k: "pt", id: p.id }; bd = d; } }
    if (best) return best; bd = 7;
    for (const e of sk.ents) { const pts = e.t === "circle" ? sk.loops && circlePts(sk, e) : sk.edgePts(e, 6); for (let i = 0; i + 1 < pts.length; i++) { const a = view.project(toWorld(...pts[i])), b = view.project(toWorld(...pts[i + 1])); if (!a || !b) continue; const d = segDist(px, py, a, b); if (d < bd) { bd = d; best = { k: "ent", id: e.id }; } } }
    return best;
  }
  function circlePts(sk, e) { const c = sk.pt(e.c), o = []; for (let i = 0; i <= 48; i++) { const t = 2 * Math.PI * i / 48; o.push([c.x + e.r * Math.cos(t), c.y + e.r * Math.sin(t)]); } return o; }
  function segDist(px, py, a, b) { const dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy || 1, t = Math.max(0, Math.min(1, ((px - a[0]) * dx + (py - a[1]) * dy) / l2)); return Math.hypot(px - a[0] - dx * t, py - a[1] - dy * t); }

  /* ───────────── Outils d'esquisse (clics) ───────────── */
  function sketchClick(e) {
    const m = mouseLocal(e); if (!m) return; const sk = sketch(), T = S.tool;
    if (T === "select") { const h = hitSketch(m.px, m.py); if (!e.shiftKey) S.skSel = []; if (h) { const i = S.skSel.findIndex(s => s.k === h.k && s.id === h.id); if (i >= 0) S.skSel.splice(i, 1); else S.skSel.push(h); } refresh(); return; }
    const pt = () => sk.addPoint(m.u, m.v, m.id ? 1e9 : 1e-6) && (m.id || sk.addPoint(m.u, m.v));
    if (T === "line") {
      const id = m.id || sk.addPoint(m.u, m.v);
      if (!S.tmp) S.tmp = { t: "line", last: id, first: id, n: 0 }; else { const a = sk.pt(S.tmp.last), b = sk.pt(id), lid = sk.addLine(S.tmp.last, id); if (lid) { if (Math.abs(a.y - b.y) < 1e-9) sk.addCons("hor", [lid]); else if (Math.abs(a.x - b.x) < 1e-9) sk.addCons("ver", [lid]); } S.tmp.n++; if (id === S.tmp.first && S.tmp.n >= 2) { S.tmp = null; commit("Ligne"); return; } S.tmp.last = id; commit("Ligne", true); }
    } else if (T === "rect") {
      if (!S.tmp) S.tmp = { t: "rect", u: m.u, v: m.v }; else { if (Math.abs(m.u - S.tmp.u) > 1e-6 && Math.abs(m.v - S.tmp.v) > 1e-6) sk.addRect(S.tmp.u, S.tmp.v, m.u, m.v); S.tmp = null; commit("Rectangle"); }
    } else if (T === "circle") {
      if (!S.tmp) S.tmp = { t: "circle", c: m.id || sk.addPoint(m.u, m.v) }; else { const c = sk.pt(S.tmp.c), r = Math.hypot(m.u - c.x, m.v - c.y); if (r > 0.5) sk.addCircle(S.tmp.c, r); S.tmp = null; commit("Cercle"); }
    } else if (T === "polygon") {
      if (!S.tmp) S.tmp = { t: "polygon", u: m.u, v: m.v }; else { const r = Math.hypot(m.u - S.tmp.u, m.v - S.tmp.v); if (r > 0.5) sk.addPolygon(S.tmp.u, S.tmp.v, r, S.polySides, Math.atan2(m.v - S.tmp.v, m.u - S.tmp.u)); S.tmp = null; commit("Polygone"); }
    } else if (T === "arc") {
      const id = m.id || sk.addPoint(m.u, m.v);
      if (!S.tmp) S.tmp = { t: "arc", pts: [id] }; else { S.tmp.pts.push(id); if (S.tmp.pts.length === 3) { const [p1, p2, pm] = S.tmp.pts; sk.addArc3(p1, pm, p2); S.tmp = null; commit("Arc"); } }
    }
    need();
  }
  function endTool() { if (S.tmp && S.tmp.t === "line" && S.tmp.n === 0) { const sk = sketch(); sk.gc(); } S.tmp = null; sketch() && sketch().gc(); need(); }

  /* ───────────── Souris ───────────── */
  function bind() {
    const ov = view.ov; ov.addEventListener("contextmenu", e => e.preventDefault());
    ov.addEventListener("mousedown", e => {
      ov.focus(); const r = ov.getBoundingClientRect(), px = e.clientX - r.left, py = e.clientY - r.top;
      S.drag = { x: e.clientX, y: e.clientY, btn: e.button, moved: false, mode: (e.button === 1 || (e.button === 2 && e.shiftKey)) ? "pan" : (e.button === 2 || e.altKey) ? "orbit" : "click", pt: null };
      if (e.button === 0 && S.mode === "sketch" && S.tool === "select" && !e.altKey) { const h = hitSketch(px, py); if (h && h.k === "pt") { S.drag.pt = h.id; if (!S.skSel.some(s => s.k === "pt" && s.id === h.id)) { S.skSel = [h]; refresh(); } } }
    });
    addEventListener("mousemove", e => {
      const d = S.drag; const r = view.ov.getBoundingClientRect(), inside = e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
      if (d) {
        const dx = e.clientX - d.x, dy = e.clientY - d.y; if (Math.abs(dx) + Math.abs(dy) > 4) d.moved = true;
        if (d.moved) {
          if (d.pt && S.mode === "sketch") { const m = mouseLocal(e); if (m) { const sk = sketch(), p = sk.pt(d.pt); p.x = m.u; p.y = m.v; sk.solve([d.pt], 25); d.changed = true; } }
          else if (d.mode === "pan") view.pan(dx, dy);
          else if (d.mode === "orbit" || (d.mode === "click" && !(S.mode === "sketch" && S.tool !== "select" && S.tmp))) view.orbit(dx, dy);
          if (!d.pt) { d.x = e.clientX; d.y = e.clientY; } need();
        }
      } else if (inside) hoverMove(e);
    });
    addEventListener("mouseup", e => {
      const d = S.drag; S.drag = null; if (!d) return;
      if (d.pt && d.changed) { commit("Déplacement"); return; }
      if (!d.moved && d.btn === 0 && e.target === view.ov) { if (S.mode === "sketch") sketchClick(e); else modelClick(e); }
      else if (!d.moved && d.btn === 2 && S.mode === "sketch" && S.tmp) { endTool(); }
    });
    view.ov.addEventListener("wheel", e => { e.preventDefault(); view.zoom(e.deltaY > 0 ? 1.12 : 0.89); need(); }, { passive: false });

    /* Tactile : 1 doigt = tourner (ou déplacer un point), toucher = cliquer, 2 doigts = zoom + déplacement */
    (function () {
      let T = null; const mk = t => ({ clientX: t.clientX, clientY: t.clientY, shiftKey: false, altKey: false, button: 0, target: view.ov });
      const dist = ts => Math.hypot(ts[0].clientX - ts[1].clientX, ts[0].clientY - ts[1].clientY), mid = ts => [(ts[0].clientX + ts[1].clientX) / 2, (ts[0].clientY + ts[1].clientY) / 2];
      ov.addEventListener("touchstart", e => { e.preventDefault(); ov.focus();
        if (e.touches.length >= 2) { T = { two: true, d: dist(e.touches), m: mid(e.touches) }; S.drag = null; return; }
        const t = e.touches[0], r = ov.getBoundingClientRect(); T = { x: t.clientX, y: t.clientY, moved: false, pt: null };
        if (S.mode === "sketch" && S.tool === "select") { const h = hitSketch(t.clientX - r.left, t.clientY - r.top); if (h && h.k === "pt") { T.pt = h.id; if (!S.skSel.some(s => s.k === "pt" && s.id === h.id)) { S.skSel = [h]; refresh(); } } }
      }, { passive: false });
      ov.addEventListener("touchmove", e => { e.preventDefault(); if (!T) return;
        if (T.two && e.touches.length >= 2) { const d = dist(e.touches), m = mid(e.touches); if (T.d > 0 && d > 0) view.zoom(T.d / d); view.pan(m[0] - T.m[0], m[1] - T.m[1]); T.d = d; T.m = m; need(); return; }
        if (T.two || e.touches.length !== 1) return; const t = e.touches[0], dx = t.clientX - T.x, dy = t.clientY - T.y; if (Math.abs(dx) + Math.abs(dy) > 8) T.moved = true; if (!T.moved) return;
        if (T.pt && S.mode === "sketch") { const m = mouseLocal(mk(t)); if (m) { const sk = sketch(), p = sk.pt(T.pt); p.x = m.u; p.y = m.v; sk.solve([T.pt], 25); T.changed = true; } }
        else { view.orbit(dx, dy); T.x = t.clientX; T.y = t.clientY; } need();
      }, { passive: false });
      ov.addEventListener("touchend", e => { e.preventDefault(); if (!T) return; const t = T; if (e.touches.length > 0) { if (t.two) T = { x: e.touches[0].clientX, y: e.touches[0].clientY, moved: true, pt: null }; return; } T = null;
        if (t.two) return; if (t.pt && t.changed) { commit("Déplacement"); return; }
        if (!t.moved) { const f = mk(e.changedTouches[0]); hoverMove(f); if (S.mode === "sketch") sketchClick(f); else modelClick(f); }
      }, { passive: false });
      ov.addEventListener("touchcancel", () => { T = null; });
    })();
    view.ov.addEventListener("dblclick", e => { if (S.mode === "sketch" && S.tool === "line" && S.tmp) endTool(); });
    view.ov.tabIndex = 0;
    addEventListener("keydown", onKey);
  }
  function hoverMove(e) {
    if (S.mode === "sketch") { const m = mouseLocal(e); S.hover = m ? { u: m.u, v: m.v, id: m.id } : null; }
    else if (S.pending === "fillet" || S.pending === "chamfer") { const r = view.ov.getBoundingClientRect(); S.hover = null; const E = pickEdge(e.clientX - r.left, e.clientY - r.top); if (E) S.hover = { edges: S.chain ? GEO.edgeChain(part().evaluate().polys, E, 25) : [E] }; }
    else if (S.pending === "hole" || S.pending === "sketchface") { const r = view.ov.getBoundingClientRect(), h = pickFace(e.clientX - r.left, e.clientY - r.top); S.hover = h ? { hole: h } : null; }
    else S.hover = null; need();
  }
  function onKey(e) {
    const tag = (e.target.tagName || "").toLowerCase(); if (tag === "input" || tag === "textarea" || tag === "select") { if (e.key === "Escape") e.target.blur(); return; }
    const k = e.key.toLowerCase();
    if ((e.ctrlKey || e.metaKey) && k === "z") { e.preventDefault(); e.shiftKey ? redo() : undo(); return; } if ((e.ctrlKey || e.metaKey) && k === "y") { e.preventDefault(); redo(); return; } if ((e.ctrlKey || e.metaKey) && k === "s") { e.preventDefault(); save(); return; }
    if (e.key === "Escape") { if (S.tmp) endTool(); else if (S.pending) { S.pending = null; UI.status("Commande annulée."); refresh(); } else if (S.mode === "sketch") { S.skSel = []; refresh(); } return; }
    if (e.key === "Enter" && S.mode === "sketch") { if (S.tmp) { endTool(); commit("Ligne"); } else finishSketch(); return; }
    if (e.key === "Delete" || e.key === "Backspace") { if (S.mode === "sketch") deleteSkSel(); else if (S.sel.kind === "feature") deleteFeature(S.sel.id); else if (S.sel.kind === "sketch") deleteSketch(S.sel.id); return; }
    if (S.mode === "sketch") { const T = { s: "select", l: "line", r: "rect", c: "circle", a: "arc", p: "polygon" }[k]; if (T && !e.ctrlKey) setTool(T); }
  }
  function modelClick(e) {
    const r = view.ov.getBoundingClientRect(), px = e.clientX - r.left, py = e.clientY - r.top;
    if (S.pending === "hole") { const h = pickFace(px, py); if (!h) { UI.status("Aucune face sous le curseur."); return; } S.pending = null; S.hover = null; addHole(h.p, h.n); UI.status("Perçage créé : réglez le diamètre et la profondeur dans le panneau Propriétés."); return; }
    if (S.pending === "fillet" || S.pending === "chamfer") { const E = pickEdge(px, py); if (!E) { UI.status("Pas d'arête sous le curseur : visez le bord d'une face."); return; } const kind = S.pending; if (!e.shiftKey || !S.edgeFeat) { S.pending = null; S.hover = null; } addEdgeFeature(kind, E, e.shiftKey); if (e.shiftKey) S.pending = kind; return; }
    if (S.pending === "sketchface") { const h = pickFace(px, py); if (!h) { UI.status("Aucune face sous le curseur."); return; } S.pending = null; startSketch(CAD.frameOnFace(h.p, h.n)); return; }
    const ray = view.ray(px, py); let best = null;
    for (const p of S.doc.parts) { if (p.hidden) continue; const ev = p.evaluate(); const hit = GEO.raycast(ev.polys, ray.o, ray.d); if (hit && (!best || hit.t < best.t)) best = Object.assign(hit, { part: p }); }
    if (best) { S.partId = best.part.id; S.sel = { kind: "part", id: best.part.id }; } else S.sel = { kind: "doc", id: null }; refresh();
  }
  function pickFace(px, py) {
    const ray = view.ray(px, py); let best = null;
    for (const p of S.doc.parts) { if (p.hidden) continue; const ev = p.evaluate(); const hit = GEO.raycast(ev.polys, ray.o, ray.d); if (hit && (!best || hit.t < best.t)) best = hit; }
    if (!best) return null; const n = GEO.dot(best.n, ray.d) > 0 ? best.n.map(v => -v) : best.n; return { p: best.p, n };
  }

  function pickEdge(px, py) {
    const ray = view.ray(px, py); let best = null;
    for (const p of S.doc.parts) { if (p.hidden) continue; const ev = p.evaluate(); const hit = GEO.raycast(ev.polys, ray.o, ray.d); if (hit && (!best || hit.t < best.t)) best = Object.assign(hit, { polys: ev.polys }); }
    if (!best) return null; return GEO.edgeAt(best.polys, best, 1e9);
  }
  /* ───────────── Historique et modifications ───────────── */
  function commit(label, quiet) { part().dirty(); S.hist.push(S.doc); S.saved = false; S.dirty = true; need(); if (!quiet || true) refresh(); }
  function refresh() { need(); UI.refresh(); }
  function restore(doc) {
    if (!doc) return; S.doc = doc; if (!doc.part(S.partId)) S.partId = doc.parts[0] ? doc.parts[0].id : null; if (!S.partId) { doc.parts.push(new CAD.Part(null, "Caisse")); S.partId = doc.parts[0].id; }
    if (S.mode === "sketch" && !part().sketch(S.sketchId)) { S.mode = "model"; S.sketchId = null; } S.tmp = null; S.skSel = []; S.saved = false; refresh();
  }
  const undo = () => restore(S.hist.undo(S.doc)), redo = () => restore(S.hist.redo());

  /* ───────────── Esquisses ───────────── */
  function startSketch(plane) {
    if (!part()) return; plane = typeof plane === "string" ? { type: plane, offset: 0 } : plane; const sk = new CAD.Sketch(null, plane); sk.name = "Esquisse " + (part().sketches.length + 1); part().sketches.push(sk);
    S.mode = "sketch"; S.sketchId = sk.id; S.tool = "line"; S.tmp = null; S.skSel = []; S.sel = { kind: "sketch", id: sk.id }; view.normalTo(CAD.planeFrame(sk.plane).n); view.cam.t = CAD.planeFrame(sk.plane).o.slice(); if (plane.type !== "custom") view.cam.t = [3000, 900, 0].map((v, i) => Math.abs(CAD.planeFrame(sk.plane).n[i]) > 0.5 ? CAD.planeFrame(sk.plane).o[i] : v); view.cam.dist = 9000; view.update();
    UI.status("Esquisse sur « " + CAD.PLANE_NAMES[plane.type] + " » — L ligne · R rectangle · C cercle · A arc · P polygone · S sélection · Entrée pour terminer."); commit("Esquisse");
  }
  function editSketch(id) { const p = S.doc.parts.find(q => q.sketch(id)); if (!p) return; S.partId = p.id; S.mode = "sketch"; S.sketchId = id; S.tool = "select"; S.tmp = null; S.skSel = []; S.sel = { kind: "sketch", id }; view.normalTo(CAD.planeFrame(p.sketch(id).plane).n); refresh(); }
  function finishSketch() {
    if (S.mode !== "sketch") return; const sk = sketch(); endTool(); S.mode = "model"; S.skSel = []; const n = sk.loops().length;
    if (!sk.ents.length) { part().sketches = part().sketches.filter(s => s.id !== sk.id); S.sel = { kind: "part", id: S.partId }; UI.status("Esquisse vide supprimée."); }
    else UI.status(n ? "Esquisse terminée : " + n + " contour(s) fermé(s). Utilisez Extruder ou Révolution." : "Esquisse terminée, mais aucun contour fermé : fermez la forme avant d'extruder.");
    S.sketchId = null; view.view("iso"); commit("Fin d'esquisse");
  }
  function setTool(t) { endTool(); S.tool = t; refresh(); }
  function deleteSkSel() { const sk = sketch(); if (!sk) return; for (const s of S.skSel) { if (s.k === "ent") sk.removeEnt(s.id); else for (const e of sk.ents.filter(e => e.a === s.id || e.b === s.id || e.c === s.id)) sk.removeEnt(e.id); } sk.gc(); S.skSel = []; commit("Suppression"); }
  function deleteSketch(id) { const p = S.doc.parts.find(q => q.sketch(id)); if (!p) return; if (p.features.some(f => f.p.sketchId === id)) { UI.toast("Cette esquisse est utilisée par une fonction : supprimez d'abord la fonction."); return; } p.sketches = p.sketches.filter(s => s.id !== id); S.sel = { kind: "part", id: p.id }; if (S.sketchId === id) { S.mode = "model"; S.sketchId = null; } commit("Suppression esquisse"); }
  /* contraintes ----------------------------------------------------- */
  function selEnts() { const sk = sketch(); return S.skSel.filter(s => s.k === "ent").map(s => sk.ent(s.id)).filter(Boolean); }
  function addConstraint(t) {
    const sk = sketch(); if (!sk) return; const E = selEnts(), P = S.skSel.filter(s => s.k === "pt").map(s => s.id), lines = E.filter(e => e.t === "line");
    if (t === "hor" || t === "ver") { if (!lines.length) return UI.toast("Sélectionnez une ou plusieurs lignes."); lines.forEach(l => sk.addCons(t, [l.id])); }
    else if (t === "par" || t === "perp") { if (lines.length !== 2) return UI.toast("Sélectionnez deux lignes."); sk.addCons(t, [lines[0].id, lines[1].id]); }
    else if (t === "eq") { if (E.length !== 2 || E[0].t !== E[1].t) return UI.toast("Sélectionnez deux lignes ou deux cercles."); sk.addCons("eq", [E[0].id, E[1].id]); }
    else if (t === "fix") { if (!P.length) return UI.toast("Sélectionnez un ou plusieurs points."); P.forEach(id => { const p = sk.pt(id); p.fix = !p.fix; }); }
    else if (t === "dim") {
      if (lines.length === 1 && !P.length) sk.addCons("len", [lines[0].id], Math.round(sk.lineLen(lines[0]) * 100) / 100);
      else if (P.length === 2) { const a = sk.pt(P[0]), b = sk.pt(P[1]); sk.addCons("dist", [], Math.round(Math.hypot(a.x - b.x, a.y - b.y) * 100) / 100, [P[0], P[1]]); }
      else if (E.length === 1 && E[0].t !== "line") sk.addCons("rad", [E[0].id], Math.round(sk.radiusOf(E[0]) * 100) / 100);
      else return UI.toast("Sélectionnez une ligne, deux points, ou un cercle / arc.");
    }
    sk.solve(null, 80); commit("Contrainte");
  }
  function setConsValue(id, v) { const sk = sketch(); const k = sk && sk.cons.find(c => c.id === id); if (!k || !isFinite(v)) return; k.v = v; sk.solve(null, 120); commit("Cote"); }
  function deleteCons(id) { const sk = sketch(); if (!sk) return; sk.removeCons(id); commit("Contrainte"); }
  function setPointCoord(id, key, v) { const sk = sketch(), p = sk.pt(id); if (!p || !isFinite(v)) return; p[key] = v; sk.solve([id], 60); commit("Point"); }
  function setLineLength(eid, L) { const sk = sketch(), e = sk.ent(eid); if (!e || !(L > 0)) return; sk.addCons("len", [eid], L); sk.solve(null, 120); commit("Longueur"); }
  function setLineAngle(eid, deg) { const sk = sketch(), e = sk.ent(eid), a = sk.pt(e.a), b = sk.pt(e.b), L = sk.lineLen(e); b.x = a.x + L * Math.cos(deg * RAD); b.y = a.y + L * Math.sin(deg * RAD); sk.solve([e.a, e.b], 60); commit("Angle"); }
  function setRadius(eid, r) { const sk = sketch(), e = sk.ent(eid); if (!e || !(r > 0)) return; sk.addCons("rad", [eid], r); sk.solve(null, 80); commit("Rayon"); }

  /* ───────────── Fonctions (historique) ───────────── */
  function lastSketchId() { const p = part(); const sel = S.sel.kind === "sketch" ? S.sel.id : null; if (sel && p.sketch(sel)) return sel; for (let i = p.sketches.length - 1; i >= 0; i--) if (p.sketches[i].loops().length) return p.sketches[i].id; return null; }
  function addFeature(type) {
    const p = part(); if (!p) return; if (S.mode === "sketch") finishSketch();
    if (type === "shell") { if (!p.evaluate().polys.length) { UI.toast("Il faut d'abord un solide."); return; }
      const f = { id: CAD.uid("f_"), type: "shell", name: "Coque " + (p.features.filter(x => x.type === "shell").length + 1), suppressed: false, p: { thick: 20, t: {} } };
      p.features.push(f); S.sel = { kind: "feature", id: f.id }; commit(f.name); const er = p.evaluate().errors[f.id]; if (er) UI.toast(er); else UI.status("Coque créée : réglez l'épaisseur des parois dans le panneau Propriétés (0 = face ouverte)."); return; }
    if (type === "fillet" || type === "chamfer") { if (!p.evaluate().polys.length) { UI.toast("Il faut d'abord un solide."); return; } S.edgeFeat = null; S.pending = type; UI.status((type === "fillet" ? "Congé" : "Chanfrein") + " : cliquez sur une arête du solide (convexe)."); refresh(); return; }
    if (type === "hole") { S.pending = "hole"; UI.status("Perçage : cliquez sur une face du solide."); refresh(); return; }
    const sid = lastSketchId(); if (!sid) { UI.toast("Dessinez d'abord une esquisse fermée (bouton Esquisse)."); return; }
    const sk = p.sketch(sid), hasSolid = p.evaluate().polys.length > 0;
    let f;
    if (type === "extrude") f = { id: CAD.uid("f_"), type, name: "Extrusion " + (p.features.filter(x => x.type === "extrude").length + 1), suppressed: false, p: { sketchId: sid, op: "add", dist: 500, dir: 1, sym: false, taper: 0, through: false } };
    else f = { id: CAD.uid("f_"), type: "revolve", name: "Révolution " + (p.features.filter(x => x.type === "revolve").length + 1), suppressed: false, p: { sketchId: sid, op: "add", axis: "y", angle: 360 } };
    p.features.push(f); S.sel = { kind: "feature", id: f.id }; const first = !hasSolid; commit(f.name); const er = p.evaluate().errors[f.id]; if (er) UI.toast(er); if (first) view.frame(docBounds()); UI.status(f.name + " créée : modifiez ses paramètres dans le panneau Propriétés.");
  }
  const rnd = (v, k) => v.map(x => Math.round(x * k) / k);
  function packEdge(E) { return { a: rnd(E.a, 100), b: rnd(E.b, 100), n1: rnd(E.n1, 1e5), n2: rnd(E.n2, 1e5), c1: rnd(E.c1, 100), c2: rnd(E.c2, 100), k0: E.k0 || 0, k1: E.k1 || 0 }; }
  function addEdgeFeature(kind, E, more) {
    const p = part(), chain = S.chain ? GEO.edgeChain(p.evaluate().polys, E, 25) : [E], list = chain.map(packEdge);
    if (more && S.edgeFeat && p.feature(S.edgeFeat) && p.feature(S.edgeFeat).type === kind) { const f = p.feature(S.edgeFeat); f.p.edges = (f.p.edges || [f.p.edge]).concat(list); S.sel = { kind: "feature", id: f.id }; commit(f.name); const er = p.evaluate().errors[f.id]; UI.status(f.name + " : " + f.p.edges.length + " arête(s). Maj+clic pour en ajouter, Échap pour finir." + (er ? " ⚠ " + er : "")); return; }
    const L = Math.max(...chain.map(c => GEO.len(GEO.sub(c.b, c.a)))), size = Math.max(1, Math.round(Math.min(10, L / 10)));
    const f = { id: CAD.uid("f_"), type: kind, name: (kind === "fillet" ? "Congé " : "Chanfrein ") + (p.features.filter(x => x.type === kind).length + 1), suppressed: false, p: { size, edges: list } };
    p.features.push(f); S.edgeFeat = f.id; S.sel = { kind: "feature", id: f.id }; commit(f.name); const er = p.evaluate().errors[f.id];
    if (er) { UI.toast(er); } else UI.status(f.name + " créé (" + list.length + " arête" + (list.length > 1 ? "s" : "") + ") : réglez " + (kind === "fillet" ? "le rayon" : "la distance") + " dans le panneau Propriétés. Maj+clic sur une autre arête pour l'ajouter.");
  }
  function addHole(pos, n) { const p = part(); const f = { id: CAD.uid("f_"), type: "hole", name: "Perçage " + (p.features.filter(x => x.type === "hole").length + 1), suppressed: false, p: { o: pos.map(v => Math.round(v * 10) / 10), n: n.map(v => Math.round(v * 1e4) / 1e4), dia: 80, depth: 100, through: false, op: "cut" } }; p.features.push(f); S.sel = { kind: "feature", id: f.id }; commit(f.name); const er = p.evaluate().errors[f.id]; if (er) UI.toast(er); }
  function updateFeature(id, key, val) { const p = part(), f = p.feature(id); if (!f) return; if (key === "name") f.name = String(val).slice(0, 40); else if (key === "suppressed") f.suppressed = !!val; else if (key.startsWith("o.")) f.p.o[+key.slice(2)] = +val; else if (key.startsWith("t.")) { f.p.t = f.p.t || {}; const x = String(val).trim().replace(",", "."); if (x === "" || !isFinite(+x)) delete f.p.t[key.slice(2)]; else f.p.t[key.slice(2)] = Math.max(0, +x); } else f.p[key] = val; commit("Fonction"); }
  function deleteFeature(id) { const p = part(); p.features = p.features.filter(f => f.id !== id); S.sel = { kind: "part", id: p.id }; commit("Suppression"); }
  function moveFeature(id, dir) { const p = part(), i = p.features.findIndex(f => f.id === id), j = i + dir; if (i < 0 || j < 0 || j >= p.features.length) return; [p.features[i], p.features[j]] = [p.features[j], p.features[i]]; commit("Ordre"); }
  function select(kind, id) { S.sel = { kind, id }; if (kind === "part") S.partId = id; else if (kind !== "doc") { const p = S.doc.parts.find(q => q.sketch(id) || q.feature(id)); if (p) S.partId = p.id; } if (S.mode === "sketch" && kind !== "sketch") finishSketch(); refresh(); }

  /* ───────────── Pièces et documents ───────────── */
  function addPart(name) { const p = new CAD.Part(null, name || "Pièce " + (S.doc.parts.length + 1)); S.doc.parts.push(p); S.partId = p.id; S.sel = { kind: "part", id: p.id }; commit("Pièce"); }
  function deletePart(id) { if (S.doc.parts.length < 2) { UI.toast("Il faut garder au moins une pièce."); return; } S.doc.parts = S.doc.parts.filter(p => p.id !== id); S.partId = S.doc.parts[0].id; S.sel = { kind: "part", id: S.partId }; if (S.mode === "sketch") { S.mode = "model"; S.sketchId = null; } commit("Pièce supprimée"); }
  function setProp(scope, id, key, val) {
    if (scope === "doc") { if (key === "name") S.doc.name = String(val).slice(0, 60); else if (key.startsWith("tp") || key.startsWith("gp")) S.doc.props[key.slice(0, 2)][+key[2]] = +val; else S.doc.props[key] = val; }
    else if (scope === "part") { const p = S.doc.part(id); if (!p) return; if (key === "color" && val === "") p.color = ""; else p[key] = (key === "simRes") ? Math.max(0.5, +val || 4) : val; p.dirty(); if (key === "mirror") p._mmesh = null; }
    else if (scope === "sketch") { const sk = part().sketch(id); if (!sk) return; if (key === "name") sk.name = String(val).slice(0, 40); else if (key === "offset") sk.plane.offset = +val || 0; }
    commit("Propriété");
  }
  function newDoc() { if (!S.saved && !confirm("Abandonner les modifications non enregistrées ?")) return; S.doc = blankDoc(); S.partId = S.doc.parts[0].id; S.hist = new CAD.History(); S.hist.push(S.doc); S.mode = "model"; S.sketchId = null; S.sel = { kind: "doc", id: null }; S.saved = true; view.frame(docBounds()); refresh(); }
  function openDoc(id) { const d = CAD.Store.load(id); if (!d) return UI.toast("Projet introuvable."); S.doc = d; S.partId = d.parts[0].id; S.hist = new CAD.History(); S.hist.push(d); S.mode = "model"; S.sel = { kind: "doc", id: null }; S.saved = true; localStorage.setItem("tankCAD_last", d.id); view.frame(docBounds()); refresh(); }
  function save() { CAD.Store.save(S.doc); S.saved = true; UI.toast("Projet enregistré dans ce navigateur."); refresh(); }
  function download(name, obj) { const a = document.createElement("a"), url = URL.createObjectURL(new Blob([JSON.stringify(obj)], { type: "application/json" })); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 2000); }
  const fname = () => (S.doc.name || "char").replace(/[^A-Za-z0-9_-]+/g, "_").slice(0, 40);
  function exportProject() { download(fname() + ".cad.json", S.doc.toJSON()); }
  function exportDesignFile() { const d = S.doc.exportDesign(); if (!d.parts.length && !d.mods.length) return UI.toast("Rien à exporter : construisez d'abord un solide."); download(fname() + ".json", d); }
  function importFile(file) {
    const fr = new FileReader(); fr.onload = () => { try { const j = JSON.parse(fr.result);
      if (j.parts && j.parts[0] && j.parts[0].sketches !== undefined) { const d = CAD.Doc.fromJSON(j); d.id = CAD.uid("cad_"); S.doc = d; S.partId = d.parts[0].id; S.hist = new CAD.History(); S.hist.push(d); S.sel = { kind: "doc", id: null }; S.saved = false; view.frame(docBounds()); refresh(); UI.toast("Projet CAO importé."); }
      else if (j.parts && Array.isArray(j.parts)) UI.toast("Ce fichier est un char exporté (maillage) : il ne peut pas être rouvert dans l'éditeur CAO. Ouvrez un fichier .cad.json."); else throw new Error("format inconnu"); } catch (e) { UI.toast("Import impossible : " + e.message); } }; fr.readAsText(file);
  }
  /* Vers le jeu : même stockage que l'ancien Atelier (customTankDesigns / customTankActive) */
  function sendToGame() {
    const d = S.doc.exportDesign(); if (!d.parts.length && !d.mods.length) { UI.toast("Rien à envoyer : construisez d'abord un solide."); return null; }
    let all; try { all = JSON.parse(localStorage.getItem("customTankDesigns")) || {}; } catch (e) { all = {}; } if (!all || typeof all !== "object" || Array.isArray(all)) all = {};
    d.updated = Date.now(); all[d.id] = d; try { localStorage.setItem("customTankDesigns", JSON.stringify(all)); } catch (e) { UI.toast("Stockage plein : supprimez d'anciens chars."); return null; }
    CAD.Store.save(S.doc); S.saved = true; refresh(); return d.id;
  }
  function applyTo(key) { const id = sendToGame(); if (!id) return false; let m; try { m = JSON.parse(localStorage.getItem("customTankActive")) || {}; } catch (e) { m = {}; } if (key) m[key] = id; else return true; localStorage.setItem("customTankActive", JSON.stringify(m)); return true; }

  /* ───────────── Dessin 2D par-dessus la vue ───────────── */
  function drawOverlay() {
    const c = view.octx, W = view.W, H = view.H; c.clearRect(0, 0, W, H); const sk = sketch();
    // esquisses non actives (discrètes)
    if (S.mode !== "sketch") for (const p of S.doc.parts) { if (p.hidden) continue; for (const s of p.sketches) { if (s.hide) continue; const fr = CAD.planeFrame(s.plane); c.strokeStyle = p.id === S.partId ? "rgba(77,180,255,.55)" : "rgba(77,180,255,.22)"; c.lineWidth = 1; c.beginPath(); for (const e of s.ents) { const pts = e.t === "circle" ? circlePts(s, e) : s.edgePts(e, 8); let first = true; for (const q of pts) { const sp = view.project(GEO.toW(fr, q[0], q[1], 0)); if (!sp) continue; first ? c.moveTo(sp[0], sp[1]) : c.lineTo(sp[0], sp[1]); first = false; } } c.stroke(); if (S.sel.kind === "sketch" && S.sel.id === s.id) { c.strokeStyle = "#ffb020"; c.lineWidth = 2; c.stroke(); } } }
    if (sk) drawSketch(c, sk);
    if (S.hover && S.hover.edges) { c.strokeStyle = "#ffb020"; c.lineWidth = 4; for (const E of S.hover.edges) { const q1 = view.project(E.a), q2 = view.project(E.b); if (q1 && q2) { c.beginPath(); c.moveTo(q1[0], q1[1]); c.lineTo(q2[0], q2[1]); c.stroke(); } } }
    if (S.hover && S.hover.hole) { const q = view.project(S.hover.hole.p); if (q) { c.strokeStyle = "#ffb020"; c.lineWidth = 2; c.beginPath(); c.arc(q[0], q[1], 9, 0, 7); c.stroke(); } }
    // repère d'axes
    const o = innerWidth <= 820 ? [44, 104] : [60, H - 60], B = view.B, ax = [[[1, 0, 0], "#ff6a55", "X"], [[0, 1, 0], "#6ede7a", "Y"], [[0, 0, 1], "#5b8cff", "Z"]]; c.font = "11px system-ui"; for (const [v, col, t] of ax) { const x = GEO.dot(v, B.r) * 34, y = -GEO.dot(v, B.u) * 34; c.strokeStyle = col; c.lineWidth = 2; c.beginPath(); c.moveTo(o[0], o[1]); c.lineTo(o[0] + x, o[1] + y); c.stroke(); c.fillStyle = col; c.fillText(t, o[0] + x * 1.18 - 3, o[1] + y * 1.18 + 4); }
  }
  function drawSketch(c, sk) {
    const W = (u, v) => view.project(toWorld(u, v)), sel = id => S.skSel.some(s => s.id === id);
    const closed = new Set(); sk.loops().forEach(l => l.ents.forEach(i => closed.add(i)));
    for (const e of sk.ents) {
      const s = sel(e.id); c.strokeStyle = s ? "#ffb020" : e.cst ? "#8892a6" : closed.has(e.id) ? "#46c4ff" : "#d9ddea"; c.lineWidth = s ? 3 : 2; c.setLineDash(e.cst ? [6, 5] : []); c.beginPath();
      const pts = e.t === "circle" ? circlePts(sk, e) : sk.edgePts(e, 6); let first = true; for (const q of pts) { const sp = W(q[0], q[1]); if (!sp) continue; first ? c.moveTo(sp[0], sp[1]) : c.lineTo(sp[0], sp[1]); first = false; } c.stroke(); c.setLineDash([]);
    }
    c.font = "bold 11px system-ui"; c.textAlign = "center";
    for (const k of sk.cons) {                                  // symboles et cotes
      const E = (k.e || []).map(i => sk.ent(i)); let pos = null, txt = "";
      if ((k.t === "hor" || k.t === "ver") && E[0]) { const a = sk.pt(E[0].a), b = sk.pt(E[0].b); pos = W((a.x + b.x) / 2, (a.y + b.y) / 2); txt = k.t === "hor" ? "H" : "V"; if (pos) pos[1] += k.t === "hor" ? 14 : 0, pos[0] += k.t === "ver" ? 12 : 0; }
      else if (k.t === "len" && E[0]) { const a = sk.pt(E[0].a), b = sk.pt(E[0].b); pos = W((a.x + b.x) / 2, (a.y + b.y) / 2); txt = "↔ " + fmt(k.v); if (pos) pos[1] -= 10; }
      else if (k.t === "dist") { const a = sk.pt(k.p[0]), b = sk.pt(k.p[1]); if (a && b) { pos = W((a.x + b.x) / 2, (a.y + b.y) / 2); txt = "↔ " + fmt(k.v); } }
      else if (k.t === "rad" && E[0]) { const cc = sk.pt(E[0].c); pos = W(cc.x, cc.y); txt = "R" + fmt(k.v); }
      else if ((k.t === "par" || k.t === "perp" || k.t === "eq") && E[0] && E[0].t === "line") { const a = sk.pt(E[0].a), b = sk.pt(E[0].b); pos = W((a.x + b.x) / 2, (a.y + b.y) / 2); txt = { par: "∥", perp: "⊥", eq: "=" }[k.t]; if (pos) pos[1] += 14; }
      else if (k.t === "eq" && E[0]) { const cc = sk.pt(E[0].c); pos = W(cc.x, cc.y); txt = "="; }
      if (pos) { c.fillStyle = k.t === "len" || k.t === "dist" || k.t === "rad" ? "#ffd479" : "#9fe0a0"; c.fillText(txt, pos[0], pos[1]); }
    }
    c.textAlign = "start";
    for (const p of sk.pts) { const q = W(p.x, p.y); if (!q) continue; const s = sel(p.id); c.fillStyle = s ? "#ffb020" : p.fix ? "#ff6b6b" : "#fff"; c.strokeStyle = "#0a0d14"; c.lineWidth = 1; c.beginPath(); if (p.fix) c.rect(q[0] - 5, q[1] - 5, 10, 10); else c.arc(q[0], q[1], s ? 5 : 4, 0, 7); c.fill(); c.stroke(); }
    // aperçu de l'outil
    const m = S.hover; if (m) {
      const q = W(m.u, m.v); if (q) { c.strokeStyle = m.id ? "#6ee07a" : "#ffb020"; c.lineWidth = 1.5; c.beginPath(); c.arc(q[0], q[1], m.id ? 8 : 5, 0, 7); c.stroke(); c.fillStyle = "#cfd6e2"; c.font = "11px system-ui"; c.fillText(Math.round(m.u) + " ; " + Math.round(m.v), q[0] + 12, q[1] - 10); }
      const t = S.tmp; c.strokeStyle = "rgba(255,176,32,.95)"; c.lineWidth = 1.5; c.setLineDash([5, 4]); c.beginPath();
      const L = (a, b) => { const p1 = W(...a), p2 = W(...b); if (p1 && p2) { c.moveTo(p1[0], p1[1]); c.lineTo(p2[0], p2[1]); } };
      if (t && t.t === "line") { const a = sk.pt(t.last); L([a.x, a.y], [m.u, m.v]); const len = Math.hypot(m.u - a.x, m.v - a.y), mid = W((a.x + m.u) / 2, (a.y + m.v) / 2); if (mid) { c.stroke(); c.setLineDash([]); c.fillStyle = "#ffd479"; c.fillText(fmt(len) + " mm", mid[0] + 8, mid[1] - 8); c.beginPath(); } }
      else if (t && t.t === "rect") { L([t.u, t.v], [m.u, t.v]); L([m.u, t.v], [m.u, m.v]); L([m.u, m.v], [t.u, m.v]); L([t.u, m.v], [t.u, t.v]); }
      else if (t && t.t === "circle") { const cc = sk.pt(t.c), r = Math.hypot(m.u - cc.x, m.v - cc.y); for (let i = 0; i < 48; i++) { const a0 = 2 * Math.PI * i / 48, a1 = 2 * Math.PI * (i + 1) / 48; L([cc.x + r * Math.cos(a0), cc.y + r * Math.sin(a0)], [cc.x + r * Math.cos(a1), cc.y + r * Math.sin(a1)]); } }
      else if (t && t.t === "polygon") { const r = Math.hypot(m.u - t.u, m.v - t.v), a0 = Math.atan2(m.v - t.v, m.u - t.u), n = S.polySides; for (let i = 0; i < n; i++) { const A = a0 + 2 * Math.PI * i / n, B = a0 + 2 * Math.PI * (i + 1) / n; L([t.u + r * Math.cos(A), t.v + r * Math.sin(A)], [t.u + r * Math.cos(B), t.v + r * Math.sin(B)]); } }
      else if (t && t.t === "arc") { const a = sk.pt(t.pts[0]); if (t.pts.length === 1) L([a.x, a.y], [m.u, m.v]); else { const b = sk.pt(t.pts[1]); L([a.x, a.y], [m.u, m.v]); L([m.u, m.v], [b.x, b.y]); } }
      c.stroke(); c.setLineDash([]);
    }
  }
  const fmt = v => (Math.round(v * 100) / 100).toString();

  /* ───────────── API publique ───────────── */
  const app = {
    S, init, view: () => view, part, sketch, refresh, commit,
    undo, redo, save, newDoc, openDoc, importFile, exportProject, exportDesignFile, sendToGame, applyTo,
    startSketch, editSketch, finishSketch, setTool, addConstraint, setConsValue, deleteCons, setPointCoord, setLineLength, setLineAngle, setRadius, deleteSkSel, deleteSketch,
    addFeature, updateFeature, deleteFeature, moveFeature, select, addPart, deletePart, setProp,
    pickFace: () => { S.pending = "sketchface"; UI.status("Cliquez sur une face du solide pour y dessiner."); refresh(); },
    setSnap: v => { S.snap = +v; need(); }, setSides: v => { S.polySides = Math.max(3, Math.min(64, +v || 6)); need(); },
    view3d: n => { view.view(n); need(); }, frameAll: () => { view.frame(docBounds()); need(); }, toggle: (scope, id, key) => { if (scope === "part") { const p = S.doc.part(id); p[key] = !p[key]; p.dirty(); } else if (scope === "sketch") { const s = part().sketch(id); s[key] = !s[key]; } commit("Visibilité"); },
    docBounds, need
  };
  G.CADApp = app;
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init); else init();
})(window);
