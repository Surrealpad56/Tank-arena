/* ==========================================================================
   EDITOR-UI.JS — Interface de l'Atelier CAO : barre d'outils, arbre
   d'historique, panneau de propriétés, fenêtres, messages.
   ========================================================================== */
(function (G) {
  "use strict";
  const $ = s => document.querySelector(s);
  const CAD = G.TankCAD;
  let app = null, S = null, toastT = 0;
  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const num = v => (Math.round(v * 100) / 100);

  function init(a) { app = a; S = a.S; bindStatic(); refresh(); }

  /* ───────────── Barre d'outils ───────────── */
  const TOOLS = [["select", "S", "Sélection / déplacer", "⌖"], ["line", "L", "Ligne (polyligne)", "╱"], ["rect", "R", "Rectangle", "▭"], ["circle", "C", "Cercle", "◯"], ["arc", "A", "Arc par 3 points", "◠"], ["polygon", "P", "Polygone régulier", "⬡"]];
  const CONS = [["hor", "Horizontale", "H"], ["ver", "Verticale", "V"], ["par", "Parallèles", "∥"], ["perp", "Perpendiculaires", "⊥"], ["eq", "Égales", "="], ["fix", "Fixer / libérer un point", "🔒"], ["dim", "Coter (longueur, distance, rayon)", "↔"]];
  function renderToolbar() {
    const sk = S.mode === "sketch", b = (cls, act, label, extra, title) => `<button class="cad-btn ${cls || ""}" data-act="${act}" ${title ? `title="${esc(title)}"` : ""} ${extra || ""}>${label}</button>`, sep = '<div class="tb-sep"></div>';
    let h = "";
    if (!sk) {
      h += `<div class="tb-menu"><button class="cad-btn ${S.pending === "sketchface" ? "active" : ""}" data-act="plane-menu">Esquisse ▾</button><div class="tb-pop hidden" id="plane-pop">
        <button data-act="sketch" data-v="XY">Profil (plan XY) — vue de côté</button><button data-act="sketch" data-v="XZ">Dessus (plan XZ)</button><button data-act="sketch" data-v="YZ">Face (plan YZ)</button><button data-act="sketchface">Sur une face du solide…</button></div></div>`;
      h += b(S.sel.kind === "feature" && app.part().feature(S.sel.id) && app.part().feature(S.sel.id).type === "extrude" ? "active" : "", "feat-extrude", "Extruder", "", "Donner de l'épaisseur à l'esquisse (ou couper la matière)");
      h += b("", "feat-revolve", "Révolution", "", "Faire tourner l'esquisse autour d'un axe");
      h += b(S.pending === "hole" ? "active" : "", "feat-hole", "Percer", "", "Cliquer une face pour y percer un trou rond");
      h += b("", "feat-skhole", "Percer (esquisse)", "", "Percer en suivant la forme d'une esquisse fermée (carré, oblong, forme libre…)");
      h += b("", "feat-shell", "Coque", "", "Évider le solide : épaisseur des parois (blindage), par face");
      h += b(S.pending === "fillet" ? "active" : "", "feat-fillet", "Congé", "", "Arrondir une arête : cliquer l'arête");
      h += b(S.pending === "chamfer" ? "active" : "", "feat-chamfer", "Chanfrein", "", "Couper une arête en biseau : cliquer l'arête");
      h += b(S.chain ? "active" : "", "toggle-chain", "⛓ Tangentes", "", "Congé/chanfrein : suivre automatiquement les arêtes tangentes (bord d'un trou, d'un arc)");
      h += b(S.sec.on ? "active" : "", "sec-toggle", "Coupe", "", "Vue en coupe : masque une moitié du char pour voir l'intérieur, les parois et les modules");
      h += b("", "run-menu", "Roues", "", "Train de roulement : galets, barbotin, tendeur. La chenille s'enroule autour.");
      h += b("", "feat-module", "Module", "", "Ajouter un module interne (moteur, réservoir, soute, équipier…)");
      h += sep + b("", "focus-material", "Matériau", "", "Matériau et couleur de la pièce sélectionnée");
    } else {
      for (const [t, k, tip, ic] of TOOLS) h += b(S.tool === t ? "active" : "", "tool", `<span class="ic">${ic}</span> ${tip.split(" (")[0].split(" /")[0]}`, `data-v="${t}"`, `${tip} — touche ${k}`);
      if (S.tool === "polygon") h += `<label class="tb-n">côtés <input type="number" min="3" max="64" value="${S.polySides}" id="poly-n"></label>`;
      h += sep; for (const [t, tip, ic] of CONS) h += b("small", "cons", ic, `data-v="${t}"`, tip);
      h += sep + `<label class="tb-n">grille <select id="snap">${[0, 10, 25, 50, 100, 250].map(v => `<option value="${v}" ${S.snap === v ? "selected" : ""}>${v ? v + " mm" : "libre"}</option>`).join("")}</select></label>`;
      h += sep + b("primary", "finish-sketch", "✔ Terminer l'esquisse", "", "Entrée");
    }
    $("#cad-toolbar").innerHTML = h;
    const sn = $("#snap"); if (sn) sn.onchange = () => app.setSnap(sn.value); const pn = $("#poly-n"); if (pn) pn.onchange = () => { app.setSides(pn.value); };
  }

  /* ───────────── Arbre ───────────── */
  const WKN = { road: "Galet", sprocket: "Barbotin", idler: "Tendeur", roller: "Rouleau porteur" };
  function renderTree() {
    const d = S.doc; let h = `<div class="ft-header">Arbre d'historique <button class="ft-btn" data-act="add-part" title="Ajouter une pièce">+ Pièce</button></div>`;
    h += `<div class="ft-item ${S.sel.kind === "doc" ? "active" : ""}" data-sel="doc"><span class="ft-icon">🚜</span><span class="ft-name"><b>${esc(d.name)}</b></span></div>`;
    for (const p of d.parts) {
      const act = p.id === S.partId, ev = p.evaluate(), errs = Object.keys(ev.errors).length;
      h += `<div class="ft-item ${S.sel.kind === "part" && S.sel.id === p.id ? "active" : ""} ${p.hidden ? "ft-suppressed" : ""}" data-sel="part" data-id="${p.id}"><span class="ft-icon">${p.isCavity ? "▦" : "📦"}</span><span class="ft-name">${esc(p.name)} <small>${CAD.GROUPS[p.grp]}</small></span>
        <div class="ft-actions on"><button class="ft-btn" data-act="toggle-part" data-id="${p.id}" title="${p.hidden ? "Afficher" : "Masquer"}">${p.hidden ? "◌" : "◉"}</button><button class="ft-btn" data-act="del-part" data-id="${p.id}" title="Supprimer la pièce">✕</button></div></div>`;
      if (!act) continue;
      for (const s of p.sketches) h += `<div class="ft-item ft-child ${S.sel.kind === "sketch" && S.sel.id === s.id ? "active" : ""} ${s.hide ? "ft-suppressed" : ""}" data-sel="sketch" data-id="${s.id}"><span class="ft-icon">📐</span><span class="ft-name">${esc(s.name)} <small>${s.loops().length ? s.loops().length + " contour(s)" : s.ents.length ? "ouverte" : "vide"}</small></span>
        <div class="ft-actions"><button class="ft-btn" data-act="edit-sketch" data-id="${s.id}" title="Modifier l'esquisse">✎</button><button class="ft-btn" data-act="toggle-sketch" data-id="${s.id}" title="Afficher / masquer">${s.hide ? "◌" : "◉"}</button><button class="ft-btn" data-act="del-sketch" data-id="${s.id}" title="Supprimer">✕</button></div></div>`;
      for (const f of p.features) {
        const ic = { extrude: "⬡", revolve: "⟳", hole: "◎", box: "▣", shell: "▢", fillet: "◜", chamfer: "◿" }[f.type] || "⚙", er = ev.errors[f.id];
        h += `<div class="ft-item ft-child ${S.sel.kind === "feature" && S.sel.id === f.id ? "active" : ""} ${f.suppressed ? "ft-suppressed" : ""}" data-sel="feature" data-id="${f.id}"><span class="ft-icon">${ic}</span><span class="ft-name">${esc(f.name)} <small>${f.p.op === "cut" ? "coupe" : f.type === "hole" || f.type === "shell" || f.type === "fillet" || f.type === "chamfer" ? "" : "ajout"}</small>${er ? ` <span class="ft-warn" title="${esc(er)}">⚠</span>` : ""}</span>
          <div class="ft-actions"><button class="ft-btn" data-act="feat-up" data-id="${f.id}" title="Monter">↑</button><button class="ft-btn" data-act="feat-down" data-id="${f.id}" title="Descendre">↓</button><button class="ft-btn" data-act="feat-supp" data-id="${f.id}" title="${f.suppressed ? "Réactiver" : "Désactiver"}">${f.suppressed ? "↻" : "⏹"}</button><button class="ft-btn" data-act="feat-del" data-id="${f.id}" title="Supprimer">✕</button></div></div>`;
      }
      if (!p.sketches.length && !p.features.length) h += `<div class="ft-hint">Commencez par « Esquisse ».</div>`;
      if (errs) h += `<div class="ft-hint err">${errs} fonction(s) en erreur — survolez ⚠</div>`;
    }
    { const R = d.run; h += `<div class="ft-header" style="margin-top:10px">Train de roulement${R ? " (" + R.wheels.length + ")" : ""} <span><button class="ft-btn" data-act="run-menu" title="Ajouter des roues / chenille">+ Roue</button> <button class="ft-btn" data-act="run-vis" title="Afficher / masquer">${S.showRun ? "◉" : "◌"}</button></span></div>`;
      if (!R || !R.wheels.length) h += `<div class="ft-hint">Posez galets, barbotin, tendeur : la chenille s'enroule automatiquement autour. <a href="#" data-act="run-std">Train standard</a></div>`;
      else h += `<div class="ft-item ${S.sel.kind === "track" ? "active" : ""}" data-sel="track" data-id="run"><span class="ft-icon">⛓</span><span class="ft-name">Chenille <small>${R.on ? "largeur " + R.w : "désactivée"}</small></span></div>`;
      if (R) for (const w of R.wheels) h += `<div class="ft-item ft-child ${S.sel.kind === "wheel" && S.sel.id === w.id ? "active" : ""}" data-sel="wheel" data-id="${w.id}"><span class="ft-icon">◎</span><span class="ft-name">${esc(WKN[w.kind])} <small>r ${w.r}</small></span></div>`; }
    h += `<div class="ft-header" style="margin-top:10px">Modules (${d.mods.length}) <span><button class="ft-btn" data-act="mod-add" title="Ajouter un module">+ Module</button> <button class="ft-btn" data-act="mod-vis" title="Afficher / masquer les modules">${S.showMods ? "◉" : "◌"}</button></span></div>`;
    if (!d.mods.length) h += `<div class="ft-hint">Aucun module : le jeu utilisera sa disposition par défaut. <a href="#" data-act="mod-default">Placer les modules standards</a> puis ajustez-les.</div>`;
    for (const m of d.mods) { const pr = CAD.MODULES[m.pre] || { c: "#fff" }; h += `<div class="ft-item ${S.sel.kind === "module" && S.sel.id === m.id ? "active" : ""}" data-sel="module" data-id="${m.id}"><span class="ft-icon" style="color:${pr.c}">■</span><span class="ft-name">${esc(m.name)} <small>${m.g === "hull" ? "caisse" : "tourelle"}</small></span></div>`; }
    $("#cad-feature-tree").innerHTML = h;
  }

  /* ───────────── Propriétés ───────────── */
  const row = (label, input) => `<div class="prop-row"><span class="prop-label">${label}</span>${input}</div>`;
  const inp = (scope, id, key, v, type, extra) => `<input class="prop-input" data-s="${scope}" data-i="${id == null ? "" : id}" data-k="${key}" type="${type || "text"}" value="${esc(v)}" ${extra || ""}>`;
  const sel = (scope, id, key, v, opts) => `<select class="prop-select" data-s="${scope}" data-i="${id == null ? "" : id}" data-k="${key}">${Object.entries(opts).map(([k, l]) => `<option value="${k}" ${String(v) === String(k) ? "selected" : ""}>${esc(l)}</option>`).join("")}</select>`;
  const chk = (scope, id, key, v, label) => `<label class="prop-checkbox"><input type="checkbox" data-s="${scope}" data-i="${id == null ? "" : id}" data-k="${key}" ${v ? "checked" : ""}> ${label}</label>`;
  function renderSection() {
    let el = $("#cad-section"); if (!el) { el = document.createElement("div"); el.id = "cad-section"; $("#cad-viewport").appendChild(el); }
    if (!S.sec.on) { el.className = "hidden"; el.innerHTML = ""; return; } el.className = "";
    const r = app.secRange(), ax = (k, l) => `<button class="cad-btn ${S.sec.axis === k ? "active" : ""}" data-act="sec-axis" data-v="${k}">${l}</button>`;
    el.innerHTML = `<div class="sec-row"><b>Coupe</b>${ax("z", "Longitudinale")}${ax("x", "Transversale")}${ax("y", "Horizontale")}<button class="cad-btn" data-act="sec-flip" title="Garder l'autre moitié">⇄ Inverser</button><button class="cad-btn" data-act="sec-close">✕ Fermer</button></div>
      <div class="sec-row"><input id="sec-rng" type="range" min="${r[0]}" max="${r[1]}" step="10" value="${S.sec.pos}" data-sec="pos"><input id="sec-num" class="prop-input" type="number" step="10" value="${S.sec.pos}" data-sec="pos"> mm</div>`;
  }
  function renderProps() {
    const d = S.doc, p = app.part(); let h = `<div class="prop-header">Propriétés</div>`;
    if (S.mode === "sketch") h += sketchProps(); 
    else if (S.sel.kind === "doc") {
      const vehicles = (typeof TECH_TREE !== "undefined") ? Object.fromEntries([["", "— aucun —"]].concat(Object.keys(TECH_TREE).map(k => [k, k]))) : null;
      h += `<div class="prop-group"><h4>Char</h4>${row("Nom", inp("doc", null, "name", d.name))}${row("Peinture", `<input class="prop-color" type="color" data-s="doc" data-i="" data-k="c1" value="${d.props.c1}">`)}${row("Camouflage", sel("doc", null, "camo", d.props.camo, { none: "Unie", woodland: "Forêt", stripes: "Bandes", spots: "Léopard", streaks: "Hiver" }))}</div>
        <div class="prop-group"><h4>Repères d'articulation (mètres)</h4>${row("Axe de tourelle X / Y", `<span class="two">${inp("doc", null, "tp0", d.props.tp[0], "number", 'step="0.05"')}${inp("doc", null, "tp1", d.props.tp[1], "number", 'step="0.05"')}</span>`)}${row("Axe de canon X / Y", `<span class="two">${inp("doc", null, "gp0", d.props.gp[0], "number", 'step="0.05"')}${inp("doc", null, "gp1", d.props.gp[1], "number", 'step="0.05"')}</span>`)}
        <div class="btnrow"><button class="cad-btn" data-act="pv-turret">Placer l'axe de tourelle</button><button class="cad-btn" data-act="pv-gun">Placer le tourillon du canon</button><button class="cad-btn" data-act="pv-deduce">Déduire des pièces</button></div>
        ${chk("doc", null, "showPivots", S.showPivots, "Afficher les axes (bleu : tourelle, rose : canon)")}
        <div class="prop-row"><span class="prop-label">Aperçu : rotation tourelle</span><input type="range" min="-180" max="180" step="1" value="${S.pv.yaw}" data-pv="yaw"><span class="val" id="pv-yaw">${S.pv.yaw}°</span></div>
        <div class="prop-row"><span class="prop-label">Aperçu : élévation canon</span><input type="range" min="-20" max="30" step="1" value="${S.pv.elev}" data-pv="elev"><span class="val" id="pv-elev">${S.pv.elev}°</span></div>
        <div class="hint">L'aperçu n'est pas enregistré : il sert à vérifier que la tourelle et le canon tournent bien autour de leurs axes. L'axe de tourelle est vertical ; le tourillon du canon est l'axe (transversal) autour duquel le canon s'élève, mesuré depuis l'axe de tourelle.</div>
        <div class="hint">Les pièces du groupe « Tourelle » sont exportées relativement à l'axe de tourelle, celles du « Canon » relativement à l'axe du canon. Dessinez tout dans le repère de la caisse (origine au sol, au centre ; +X avant).</div>${vehicles ? row("Gabarit", sel("doc", null, "base", d.props.base || "", vehicles)) : ""}</div>
        <div class="prop-group"><h4>Résumé</h4><div class="hint">${d.parts.length} pièce(s) · ${d.parts.reduce((n, q) => n + q.evaluate().polys.length, 0)} faces</div></div>`;
    } else if (S.sel.kind === "part" && p) {
      h += `<div class="prop-group"><h4>Pièce</h4>${row("Nom", inp("part", p.id, "name", p.name))}${row("Groupe", sel("part", p.id, "grp", p.grp, CAD.GROUPS))}${row("Matériau", sel("part", p.id, "material", p.material, CAD.MATERIALS))}
        ${row("Couleur", `<span class="two"><input class="prop-color" type="color" data-s="part" data-i="${p.id}" data-k="color" value="${p.color || CAD.MAT_COLOR[p.material]}"><button class="ft-btn" data-act="reset-color" data-id="${p.id}">auto</button></span>`)}
        ${chk("part", p.id, "paint", p.paint, "Prend la peinture / camouflage du char")}${chk("part", p.id, "mirror", p.mirror, "Symétrique (copie miroir côté gauche)")}${chk("part", p.id, "hidden", p.hidden, "Masquée")}
        ${row("Résolution sim. (mm)", inp("part", p.id, "simRes", p.simRes, "number", 'step="0.5" min="0.5"'))}${chk("part", p.id, "isCavity", p.isCavity, "Volume creux / module (réservoir, soute, moteur…)")}
        ${p.isCavity ? row("Type de module", sel("part", p.id, "modKind", p.modKind, CAD.MODULE_KINDS)) + `<div class="hint">Exporté comme module interne (boîte englobante) et non comme blindage.</div>` : ""}</div>
        <div class="prop-group"><h4>Mesures</h4>${measures(p)}</div>`;
    } else if (S.sel.kind === "sketch" && p) {
      const s = p.sketch(S.sel.id); if (s) h += `<div class="prop-group"><h4>Esquisse</h4>${row("Nom", inp("sketch", s.id, "name", s.name))}${row("Plan", `<span class="val">${CAD.PLANE_NAMES[s.plane.type]}</span>`)}${s.plane.type !== "custom" ? row("Décalage (mm)", inp("sketch", s.id, "offset", s.plane.offset || 0, "number", 'step="10"')) : ""}${row("Entités", `<span class="val">${s.ents.length}</span>`)}${row("Contours fermés", `<span class="val ${s.loops().length ? "ok" : "bad"}">${s.loops().length}</span>`)}
        <div class="btnrow"><button class="cad-btn" data-act="edit-sketch" data-id="${s.id}">Modifier l'esquisse</button><button class="cad-btn" data-act="del-sketch" data-id="${s.id}">Supprimer</button></div></div>`;
    } else if (S.sel.kind === "wheel" && d.run) {
      const w = d.run.wheels.find(x => x.id === S.sel.id); if (w) h += `<div class="prop-group"><h4>${esc(WKN[w.kind])}</h4>${row("Type", sel("wh", w.id, "kind", w.kind, { road: "Galet de roulement", sprocket: "Barbotin (roue motrice)", idler: "Tendeur (roue folle)", roller: "Rouleau porteur" }))}${row("Centre X / Y (mm)", `<span class="two">${inp("wh", w.id, "x", w.x, "number", 'step="10"')}${inp("wh", w.id, "y", w.y, "number", 'step="10"')}</span>`)}${row("Rayon (mm)", inp("wh", w.id, "r", w.r, "number", 'step="10" min="20"'))}
        <div class="hint">Vue de côté, origine au sol au centre. La chenille enveloppe toutes les roues (fil tendu) : elle passe sous les galets, par-dessus le barbotin et le tendeur, et repose sur les rouleaux porteurs s'ils dépassent la ligne haute.</div>
        <div class="btnrow"><button class="cad-btn" data-act="wh-dup" data-id="${w.id}">Dupliquer</button><button class="cad-btn" data-act="wh-del" data-id="${w.id}">Supprimer</button></div></div>`;
    } else if (S.sel.kind === "track" && d.run) {
      const R = d.run; h += `<div class="prop-group"><h4>Chenille</h4>${chk("run", null, "on", R.on, "Chenille active (affichée et exportée)")}${row("Écartement (centre) Z", inp("run", null, "z", R.z, "number", 'step="10"'))}${row("Largeur (mm)", inp("run", null, "w", R.w, "number", 'step="10" min="50"'))}${row("Épaisseur (mm)", inp("run", null, "t", R.t, "number", 'step="5" min="10"'))}
        <div class="hint">Deux chenilles symétriques (gauche et droite) sont créées à l'écartement Z. Elles sont exportées comme pièces « Chenilles » et « Train de roulement », avec les données brutes (roues, trajet) dans <code>design.running</code> pour une animation future dans le jeu.</div>
        <div class="prop-group"><h4>Générer des galets</h4><div class="hint">n galets de X1 à X2, même hauteur et rayon :</div><div class="btnrow"><button class="cad-btn" data-act="run-gen">Générer…</button><button class="cad-btn" data-act="run-std">Train standard</button><button class="cad-btn" data-act="run-clear">Tout supprimer</button></div></div></div>`;
    } else if (S.sel.kind === "module") {
      const m = S.doc.mods.find(x => x.id === S.sel.id); if (m) h += moduleProps(m);
    } else if (S.sel.kind === "feature" && p) {
      const f = p.feature(S.sel.id); if (f) h += featureProps(p, f);
    }
    $("#cad-properties").innerHTML = h;
  }
  function measures(p) { const ev = p.evaluate(); if (!ev.polys.length) return '<div class="hint">Pas encore de solide.</div>'; const b = G.CADGeo.bounds(ev.polys), vol = G.CADGeo.signedVolume(ev.polys) / 1e9, rho = { rha: 7850, hard: 7850, al: 2700, comp: 3200, w: 17600 }[p.material] || 7850; return `<div class="hint">Dimensions : ${num(b[3] - b[0])} × ${num(b[4] - b[1])} × ${num(b[5] - b[2])} mm<br>Volume : ${num(vol * 1000)} L · Masse (plein) : ${num(vol * rho)} kg<br>${ev.polys.length} faces</div>`; }
  const GEO_len = e => Math.hypot(e.b[0] - e.a[0], e.b[1] - e.a[1], e.b[2] - e.a[2]);
  function moduleProps(m) {
    const crew = m.pre === "crew", req = CAD.MODS_REQUIRED.includes(m.id), kinds = Object.fromEntries(Object.entries(CAD.MODULE_KINDS).filter(([k]) => k !== "crew")), sz = [m.h[0] * 2, m.h[1] * 2, m.h[2] * 2], three = (pfx, arr) => `<span class="three">${[0, 1, 2].map(i => inp("mod", m.id, pfx + "." + i, Math.round(arr[i] * 10) / 10, "number", 'step="10"')).join("")}</span>`;
    return `<div class="prop-group"><h4>Module : ${esc(m.name)}</h4>${row("Nom", inp("mod", m.id, "name", m.name))}
      ${crew ? row("Poste", sel("mod", m.id, "role", m.role, CAD.CREW_ROLES)) : row("Type", sel("mod", m.id, "pre", m.pre, kinds))}
      ${row("Emplacement", sel("mod", m.id, "g", m.g, { hull: "Caisse", turret: "Tourelle (tourne avec elle)" }))}
      ${row("Centre X / Y / Z (mm)", three("c", m.c))}${row("Dimensions L / H / l (mm)", three("s", sz))}
      <div class="hint">Repère de l'éditeur, comme les pièces : +X avant, +Y haut, +Z droite, origine au sol au centre de la caisse. ${crew ? "Pour un équipier : le bas de la boîte est le plancher, le haut est la tête." : ""}${req ? " Module indispensable au jeu : déplaçable, non supprimable." : ""}</div>
      <div class="btnrow"><button class="cad-btn" data-act="mod-dup" data-id="${m.id}">Dupliquer</button><button class="cad-btn" data-act="mod-del" data-id="${m.id}">Supprimer</button></div></div>`;
  }
  function openRunMenu() {
    modal(`<h3>Train de roulement</h3><div class="hint">Cliquez une roue, puis cliquez dans la vue de côté pour la poser (l'outil repasse en vue de côté). La chenille s'enroule automatiquement.</div><div class="mgrid">${["road", "sprocket", "idler", "roller"].map(k => `<button class="cad-btn" data-m="wheel" data-v="${k}">${esc(WKN[k])}</button>`).join("")}</div><div class="btnrow"><button class="cad-btn" data-m="runstd">Train standard (6 galets)</button><button class="cad-btn" data-m="rungen">Générer des galets…</button><button class="cad-btn" data-m="close">Fermer</button></div>`);
  }
  function openRunGen() {
    const R = S.doc.run || S.doc.defaultRun(6), rd = R.wheels.filter(w => w.kind === "road"), x1 = rd.length ? Math.min(...rd.map(w => w.x)) : -1800, x2 = rd.length ? Math.max(...rd.map(w => w.x)) : 1800, y = rd.length ? rd[0].y : 520, r = rd.length ? rd[0].r : 450;
    modal(`<h3>Générer des galets de roulement</h3><div class="prop-row"><span class="prop-label">Nombre</span><input id="g-n" class="prop-input" type="number" value="6" min="1" max="14"></div><div class="prop-row"><span class="prop-label">X premier / dernier (mm)</span><span class="two"><input id="g-x1" class="prop-input" type="number" value="${x1}"><input id="g-x2" class="prop-input" type="number" value="${x2}"></span></div><div class="prop-row"><span class="prop-label">Hauteur Y (mm)</span><input id="g-y" class="prop-input" type="number" value="${y}"></div><div class="prop-row"><span class="prop-label">Rayon (mm)</span><input id="g-r" class="prop-input" type="number" value="${r}"></div><div class="hint">Les galets sont ajoutés à ceux qui existent déjà.</div><div class="btnrow"><button class="cad-btn primary" data-m="rungo">Générer</button><button class="cad-btn" data-m="close">Fermer</button></div>`);
  }
  function openModKinds() {
    modal(`<h3>Ajouter un module</h3><div class="hint">Le module est placé au centre de la caisse (ou de la tourelle si la pièce sélectionnée en fait partie). Réglez ensuite sa position et sa taille.</div><div class="mgrid">${Object.keys(CAD.MODULES).map(k => `<button class="cad-btn" style="border-left:4px solid ${CAD.MODULES[k].c}" data-m="modadd" data-v="${k}">${esc(CAD.MODULES[k].n)}</button>`).join("")}</div><div class="btnrow"><button class="cad-btn" data-m="close">Fermer</button></div>`);
  }
  function featureProps(p, f) {
    const P = f.p, ev = p.evaluate(), er = ev.errors[f.id]; let h = `<div class="prop-group"><h4>${esc(f.name)}</h4>${row("Nom", inp("feat", f.id, "name", f.name))}${chk("feat", f.id, "suppressed", f.suppressed, "Désactivée")}`;
    if (f.type === "extrude" || f.type === "revolve") h += row("Esquisse", sel("feat", f.id, "sketchId", P.sketchId, Object.fromEntries(p.sketches.map(s => [s.id, s.name])))) + row("Opération", sel("feat", f.id, "op", P.op, { add: "Ajout de matière", cut: "Coupe (enlève de la matière)" }));
    if (f.type === "extrude") h += chk("feat", f.id, "through", P.through, "Jusqu'au bout (traversant)") + (P.through ? "" : row("Distance (mm)", inp("feat", f.id, "dist", P.dist, "number", 'step="10" min="0.1"'))) + row("Direction", sel("feat", f.id, "dir", P.dir === -1 ? -1 : 1, { 1: "Selon la normale du plan", "-1": "Inverse" })) + chk("feat", f.id, "sym", P.sym, "Symétrique (de part et d'autre du plan)") + row("Dépouille (°)", inp("feat", f.id, "taper", P.taper || 0, "number", 'step="0.5" min="-60" max="60"')) + row("Décalage du dessus (mm)", inp("feat", f.id, "endOffset", P.endOffset || 0, "number", 'step="10"')) + '<div class="hint">Tronc de pyramide : un décalage ou une dépouille <b>positif</b> rétrécit la face du dessus, un <b>négatif</b> l\'agrandit. Le décalage (en mm, mesuré perpendiculairement aux côtés) remplace la dépouille s\'il est non nul. Il est limité automatiquement avant que la forme ne se referme.</div>';
    if (f.type === "revolve") { const sk = p.sketch(P.sketchId), axes = { x: "Axe horizontal de l'esquisse", y: "Axe vertical de l'esquisse" }; if (sk) for (const e of sk.ents) if (e.t === "line" && e.cst) axes[e.id] = "Ligne de construction"; h += row("Axe", sel("feat", f.id, "axis", P.axis, axes)) + row("Angle (°)", inp("feat", f.id, "angle", P.angle, "number", 'step="5" min="1" max="360"')) + `<div class="hint">Astuce : l'axe doit être sur le bord de la forme ; une ligne de construction peut servir d'axe.</div>`; }
    if (f.type === "fillet" || f.type === "chamfer") h += row(f.type === "fillet" ? "Rayon (mm)" : "Distance (mm)", inp("feat", f.id, "size", P.size, "number", 'step="1" min="0.1"')) + '<div class="hint">Arête de ' + num(Math.max(...(P.edges || [P.edge]).map(GEO_len))) + " mm · " + (P.edges || [P.edge]).length + " arête(s). Maj+clic (commande active) ajoute une arête. Convexe : enlève de la matière ; concave : en ajoute. Si la forme change avant cette fonction, l'arête est recherchée la plus proche avec les mêmes faces (⚠ si introuvable).</div>";
    if (f.type === "shell") { const T = P.t || {}, tin = (k, lab) => row(lab, inp("feat", f.id, "t." + k, T[k] === undefined ? "" : T[k], "text", 'inputmode="decimal" placeholder="général"')); h += row("Épaisseur générale (mm)", inp("feat", f.id, "thick", P.thick, "number", 'step="5" min="0"')) + '<div class="hint">Épaisseur par face (laisser vide = épaisseur générale, <b>0</b> = face ouverte) :</div>' + tin("px", "Avant (+X)") + tin("nx", "Arrière (−X)") + tin("py", "Dessus (+Y)") + tin("ny", "Dessous (−Y)") + tin("pz", "Droite (+Z)") + tin("nz", "Gauche (−Z)") + '<div class="hint">Les faces inclinées (glacis, tronc de pyramide) prennent l\'épaisseur générale. Forme convexe uniquement : pavé, prisme, tronc de pyramide. Pour une forme creuse plus complexe, dessinez un contour avec un vide intérieur puis extrudez.</div>'; }
    if (f.type === "hole") {
      const sks = Object.fromEntries([["", "Rond (diamètre)"]].concat(p.sketches.filter(s => s.loops().length).map(s => [s.id, "Esquisse : " + s.name])));
      h += row("Forme", sel("feat", f.id, "sketchId", P.sketchId || "", sks));
      if (P.sketchId) h += chk("feat", f.id, "through", P.through, "Traversant (de part en part)") + (P.through ? "" : row("Profondeur (mm)", inp("feat", f.id, "depth", P.depth, "number", 'step="5" min="1"')) + row("Sens", sel("feat", f.id, "dir", P.dir === -1 ? -1 : 1, { 1: "Vers l'intérieur (contre la normale du plan)", "-1": "Dans l'autre sens" }))) + '<div class="hint">Le trou suit le contour de l\'esquisse, percé à partir de son plan. Astuce : dessinez l\'esquisse directement sur la face à percer (Esquisse ▾ → « Sur une face »). Les îlots à l\'intérieur d\'un contour restent pleins.</div>';
      else h += row("Diamètre (mm)", inp("feat", f.id, "dia", P.dia, "number", 'step="5" min="1"')) + chk("feat", f.id, "through", P.through, "Traversant") + (P.through ? "" : row("Profondeur (mm)", inp("feat", f.id, "depth", P.depth, "number", 'step="5" min="1"'))) + row("Position X / Y / Z", `<span class="three">${[0, 1, 2].map(i => inp("feat", f.id, "o." + i, num(P.o[i]), "number", 'step="10"')).join("")}</span>`);
    }
    h += er ? `<div class="hint err">⚠ ${esc(er)}</div>` : ""; return h + "</div>";
  }
  function sketchProps() {
    const sk = app.sketch(); if (!sk) return ""; let h = `<div class="prop-group"><h4>${esc(sk.name)} — ${CAD.PLANE_NAMES[sk.plane.type]}</h4><div class="hint">Contours fermés : <b class="${sk.loops().length ? "ok" : "bad"}">${sk.loops().length}</b> · Entités : ${sk.ents.length}<br>Outil : <b>${TOOLS.find(t => t[0] === S.tool)[2]}</b>. Clic droit ou Échap : arrêter la ligne en cours. Clic sur un point existant pour raccorder.</div></div>`;
    const E = S.skSel.map(s => s.k === "ent" ? sk.ent(s.id) : null).filter(Boolean), P = S.skSel.filter(s => s.k === "pt").map(s => sk.pt(s.id)).filter(Boolean);
    if (E.length === 1 && E[0].t === "line") { const e = E[0], a = sk.pt(e.a), b = sk.pt(e.b), ang = Math.atan2(b.y - a.y, b.x - a.x) * 180 / Math.PI; h += `<div class="prop-group"><h4>Ligne</h4>${row("Longueur (mm)", inp("len", e.id, "v", num(sk.lineLen(e)), "number", 'step="10"'))}${row("Angle (°)", inp("ang", e.id, "v", num(ang), "number", 'step="1"'))}${chk("ent", e.id, "cst", e.cst, "Ligne de construction (axe)")}</div>`; }
    else if (E.length === 1) { const e = E[0], c = sk.pt(e.c); h += `<div class="prop-group"><h4>${e.t === "circle" ? "Cercle" : "Arc"}</h4>${row("Rayon (mm)", inp("rad", e.id, "v", num(sk.radiusOf(e)), "number", 'step="5"'))}${row("Centre X / Y", `<span class="two">${inp("pt", c.id, "x", num(c.x), "number")}${inp("pt", c.id, "y", num(c.y), "number")}</span>`)}</div>`; }
    if (P.length === 1) { const q = P[0]; h += `<div class="prop-group"><h4>Point</h4>${row("X (mm)", inp("pt", q.id, "x", num(q.x), "number", 'step="10"'))}${row("Y (mm)", inp("pt", q.id, "y", num(q.y), "number", 'step="10"'))}${q.fix ? '<div class="hint">🔒 Point fixé</div>' : ""}</div>`; }
    if (E.length > 1 || P.length > 1) h += `<div class="prop-group"><h4>Sélection</h4><div class="hint">${E.length} entité(s), ${P.length} point(s). Utilisez les contraintes de la barre d'outils.</div></div>`;
    if (sk.cons.length) { h += `<div class="prop-group"><h4>Contraintes & cotes</h4>`; const NAMES = { hor: "Horizontale", ver: "Verticale", len: "Longueur", dist: "Distance", par: "Parallèles", perp: "Perpendiculaires", eq: "Égales", rad: "Rayon", ang: "Angle" }; for (const k of sk.cons) h += `<div class="cons"><span>${NAMES[k.t] || k.t}</span>${k.v !== undefined ? inp("cons", k.id, "v", num(k.v), "number", 'step="1"') : "<span></span>"}<button class="ft-btn" data-act="del-cons" data-id="${k.id}" title="Supprimer">✕</button></div>`; h += `</div>`; }
    return h;
  }

  /* ───────────── Statut, messages, fenêtres ───────────── */
  function status(m) { const el = $("#cad-status"); if (el) el.textContent = m; }
  function toast(m) { const t = $("#toast"); t.textContent = m; t.classList.remove("hidden"); clearTimeout(toastT); toastT = setTimeout(() => t.classList.add("hidden"), 3800); }
  function modal(html) { const m = $("#modal"); m.innerHTML = `<div class="mbox">${html}</div>`; m.classList.remove("hidden"); m.onclick = e => { if (e.target === m) closeModal(); }; }
  function closeModal() { $("#modal").classList.add("hidden"); $("#modal").innerHTML = ""; }
  function openList() {
    const l = CAD.Store.list(); modal(`<h3>Ouvrir un projet</h3>${l.length ? l.map(x => `<div class="mrow"><span><b>${esc(x.name)}</b> <small>${x.parts} pièce(s) · ${new Date(x.t).toLocaleString("fr-FR")}</small></span><span><button class="cad-btn" data-m="open" data-id="${x.id}">Ouvrir</button> <button class="cad-btn" data-m="del" data-id="${x.id}">✕</button></span></div>`).join("") : '<div class="hint">Aucun projet enregistré.</div>'}<div class="btnrow"><button class="cad-btn" data-m="close">Fermer</button></div>`);
  }
  function openPublish() {
    const keys = (typeof TECH_TREE !== "undefined") ? Object.keys(TECH_TREE) : null; let ak = ""; try { ak = localStorage.getItem("tankAdminKey") || ""; } catch (e) { }
    modal(`<h3>Publier pour tous les joueurs</h3><div class="hint">Le char « ${esc(S.doc.name)} » sera envoyé au serveur : toutes les machines qui se connectent à votre jeu le recevront et l'utiliseront à la place de l'apparence d'origine du véhicule choisi (sauf si un joueur a choisi lui-même un autre char pour ce véhicule). Il faut la clé propriétaire <b>ADMIN_KEY</b> du serveur.</div>
      <div class="hint" style="margin-top:8px">Véhicule(s) remplacé(s) :</div>${keys ? `<select id="p-tank" class="prop-select" style="margin:4px 0"><option value="">— aucun (seulement au catalogue) —</option>${keys.map(k => `<option value="${esc(k)}" ${k === S.doc.props.base ? "selected" : ""}>${esc(k)}</option>`).join("")}</select>` : `<input id="p-tank" class="prop-input" placeholder="Clé du véhicule (ex. Tiger_I)" style="margin:4px 0" value="${esc(S.doc.props.base || "")}">`}
      <div class="hint" style="margin-top:8px">Clé propriétaire :</div><input id="p-key" type="password" class="prop-input" autocomplete="off" value="${esc(ak)}" style="margin:4px 0"><label class="hint"><input type="checkbox" id="p-rem" checked> retenir la clé sur cet appareil</label>
      <div id="p-msg" class="hint" style="margin-top:8px"></div>
      <div class="btnrow"><button class="cad-btn primary" data-m="pub">Publier</button><button class="cad-btn" data-m="unpub">Retirer du catalogue</button><button class="cad-btn" data-m="close">Fermer</button></div>`);
  }
  function doPublish(remove) {
    const k = $("#p-key").value.trim(), t = $("#p-tank").value.trim(), msg = $("#p-msg"); if (!k) { msg.textContent = "Saisissez la clé propriétaire."; return; }
    try { if ($("#p-rem").checked) localStorage.setItem("tankAdminKey", k); else localStorage.removeItem("tankAdminKey"); } catch (e) { }
    if (!remove) { S.doc.props.base = t || S.doc.props.base; app.sendToGame(); } msg.textContent = "Envoi…";
    app.publish(t ? [t] : [], k, remove).then(r => { msg.textContent = (r.ok ? "✔ " : "✖ ") + r.msg; if (r.ok) toast(r.msg); });
  }
  function openApply() {
    const keys = (typeof TECH_TREE !== "undefined") ? Object.keys(TECH_TREE) : null; modal(`<h3>Utiliser en jeu</h3><div class="hint">Le char « ${esc(S.doc.name)} » est enregistré dans votre hangar. Choisissez le véhicule dont il remplacera l'apparence (les statistiques ne changent pas).</div>${keys ? `<select id="a-tank" class="prop-select" style="margin:8px 0">${keys.map(k => `<option value="${esc(k)}" ${k === S.doc.props.base ? "selected" : ""}>${esc(k)}</option>`).join("")}</select>` : `<input id="a-tank" class="prop-input" placeholder="Clé du véhicule (ex. Tiger_I)" style="margin:8px 0" value="${esc(S.doc.props.base || "")}">`}<div class="btnrow"><button class="cad-btn primary" data-m="apply">Utiliser</button><button class="cad-btn" data-m="send">Seulement l'envoyer au hangar</button><button class="cad-btn" data-m="close">Annuler</button></div>`);
  }

  /* ───────────── Évènements ───────────── */
  function bindStatic() {
    document.addEventListener("click", e => {
      const pop = $("#plane-pop"); if (pop && !e.target.closest(".tb-menu")) pop.classList.add("hidden");
      const m = e.target.closest("[data-m]"); if (m) { const a = m.dataset.m, id = m.dataset.id;
        if (a === "close") closeModal(); else if (a === "open") { closeModal(); app.openDoc(id); } else if (a === "del") { if (confirm("Supprimer ce projet ?")) { CAD.Store.remove(id); openList(); } }
        else if (a === "wheel") { closeModal(); app.placeWheel(m.dataset.v); } else if (a === "runstd") { closeModal(); app.standardRun(6); } else if (a === "rungen") { closeModal(); openRunGen(); } else if (a === "rungo") { app.genWheels(+$("#g-n").value, +$("#g-x1").value, +$("#g-x2").value, +$("#g-y").value, +$("#g-r").value); closeModal(); } else if (a === "modadd") { closeModal(); app.addModule(m.dataset.v); } else if (a === "pub") doPublish(false); else if (a === "unpub") doPublish(true); else if (a === "send") { const ok = app.sendToGame(); closeModal(); if (ok) toast("Char envoyé au hangar."); } else if (a === "apply") { const k = $("#a-tank").value.trim(); S.doc.props.base = k || null; closeModal(); if (app.applyTo(k)) toast("Actif sur " + (k || "—") + " — visible dans le hangar et au combat."); }
        return; }
      const b = e.target.closest("[data-act]"); if (b) { e.stopPropagation(); act(b.dataset.act, b.dataset.id, b.dataset.v, b); return; }
      const it = e.target.closest("[data-sel]"); if (it) { const k = it.dataset.sel; app.select(k, it.dataset.id || null); }
    });
    document.addEventListener("input", e => { const t = e.target, k = t.dataset && t.dataset.sec; if (!k) return; S.sec.pos = Math.round(+t.value); const nb = $("#sec-num"); if (nb && nb !== t) nb.value = S.sec.pos; const rg = $("#sec-rng"); if (rg && rg !== t) rg.value = S.sec.pos; app.setSection({}, true); });
    document.addEventListener("input", e => { const t = e.target, k = t.dataset && t.dataset.pv; if (!k) return; S.pv[k] = +t.value; const lb = $("#pv-" + k); if (lb) lb.textContent = t.value + "°"; app.need(); });
    document.addEventListener("change", e => {
      const t = e.target, s = t.dataset && t.dataset.s; if (!s) return; const id = t.dataset.i, k = t.dataset.k;
      let v = t.type === "checkbox" ? t.checked : t.type === "number" ? parseFloat(t.value) : t.value; if (t.type === "number" && !isFinite(v)) { refresh(); return; }
      if (s === "doc") app.setProp("doc", null, k, v); else if (s === "part") app.setProp("part", id, k, v); else if (s === "sketch") app.setProp("sketch", id, k, v);
      else if (s === "mod") app.setModProp(id, k, v); else if (s === "wh") app.setWheel(id, k, v); else if (s === "run") app.setRun(k, v); else if (s === "feat") { if (k === "dir") v = +v; app.updateFeature(id, k, v); }
      else if (s === "pt") app.setPointCoord(id, k, v); else if (s === "len") app.setLineLength(id, v); else if (s === "ang") app.setLineAngle(id, v); else if (s === "rad") app.setRadius(id, v); else if (s === "cons") app.setConsValue(id, v);
      else if (s === "ent") { const e2 = app.sketch().ent(id); e2[k] = v; app.commit("Entité"); }
    });
    const bar = $("#cad-bar"); if (bar) bar.addEventListener("click", e => { const b = e.target.closest("[data-act]"); if (b) act(b.dataset.act, null, b.dataset.v, b); });
    const nm = $("#doc-name"); if (nm) nm.addEventListener("change", () => app.setProp("doc", null, "name", nm.value));
    const fi = $("#f-import"); if (fi) fi.addEventListener("change", () => { if (fi.files[0]) app.importFile(fi.files[0]); fi.value = ""; });
  }
  function act(a, id, v, el) {
    switch (a) {
      case "plane-menu": $("#plane-pop").classList.toggle("hidden"); break;
      case "sketch": app.startSketch(v); break; case "sketchface": app.pickFace(); break;
      case "feat-extrude": app.addFeature("extrude"); break; case "feat-revolve": app.addFeature("revolve"); break; case "feat-hole": app.addFeature("hole"); break; case "feat-skhole": app.addSketchHole(); break; case "toggle-chain": S.chain = !S.chain; refresh(); break; case "feat-shell": app.addFeature("shell"); break; case "feat-fillet": app.addFeature("fillet"); break; case "feat-chamfer": app.addFeature("chamfer"); break;
      case "pv-turret": app.placePivot("turret"); break; case "pv-gun": app.placePivot("gun"); break; case "pv-deduce": app.deducePivots(); break; case "sec-toggle": app.setSection({ on: !S.sec.on }); break; case "sec-axis": app.setSection({ axis: v }); break; case "sec-flip": app.setSection({ flip: !S.sec.flip }); break; case "sec-close": app.setSection({ on: false }); break; case "run-menu": openRunMenu(); break; case "run-std": app.standardRun(6); break; case "run-gen": openRunGen(); break; case "run-clear": app.clearRun(); break; case "run-vis": S.showRun = !S.showRun; app.need(); refresh(); break; case "wh-del": app.delWheel(id); break; case "wh-dup": app.dupWheel(id); break; case "mod-add": case "feat-module": openModKinds(); break; case "mod-default": app.placeDefaultMods(); break; case "mod-vis": S.showMods = !S.showMods; app.need(); refresh(); break; case "mod-del": app.deleteModule(id); break; case "mod-dup": app.dupModule(id); break;
      case "focus-material": app.select("part", app.S.partId); break;
      case "tool": app.setTool(v); break; case "cons": app.addConstraint(v); break; case "finish-sketch": app.finishSketch(); break;
      case "undo": app.undo(); break; case "redo": app.redo(); break; case "new": app.newDoc(); break; case "open": openList(); break; case "save": app.save(); break;
      case "import": $("#f-import").click(); break; case "export-design": app.exportDesignFile(); break; case "export-project": app.exportProject(); break; case "apply": openApply(); break; case "publish": openPublish(); break;
      case "view": app.view3d(v); break; case "frame": app.frameAll(); break;
      case "add-part": app.addPart(); break; case "del-part": if (confirm("Supprimer cette pièce ?")) app.deletePart(id); break; case "toggle-part": app.toggle("part", id, "hidden"); break;
      case "edit-sketch": app.editSketch(id); break; case "del-sketch": app.deleteSketch(id); break; case "toggle-sketch": app.toggle("sketch", id, "hide"); break;
      case "feat-up": app.moveFeature(id, -1); break; case "feat-down": app.moveFeature(id, 1); break; case "feat-supp": { const f = app.part().feature(id); app.updateFeature(id, "suppressed", !f.suppressed); break; } case "feat-del": app.deleteFeature(id); break;
      case "del-cons": app.deleteCons(id); break; case "reset-color": app.setProp("part", id, "color", ""); break;
    }
  }
  function refresh() {
    if (!app) return; renderToolbar(); renderTree(); renderProps(); renderSection(); const nm = $("#doc-name"); if (nm && document.activeElement !== nm) nm.value = S.doc.name;
    const sv = $("#save-state"); if (sv) sv.textContent = S.saved ? "enregistré" : "modifié ●"; const u = $("#b-undo"), r = $("#b-redo"); if (u) u.disabled = S.hist.u.length < 2; if (r) r.disabled = !S.hist.r.length;
    const ctx = $("#cad-context"); if (ctx) ctx.textContent = S.mode === "sketch" ? "Molette : zoom · clic droit + glisser : tourner · clic milieu : déplacer" : S.pending ? "Échap : annuler" : "Clic : sélectionner · glisser : tourner · molette : zoom · clic droit : tourner · milieu : déplacer";
    if (S.mode !== "sketch" && !S.pending && !$("#cad-status").dataset.keep) { /* le message courant reste affiché */ }
  }
  G.EditorUI = { init, refresh, status, toast, modal, closeModal };
})(window);
