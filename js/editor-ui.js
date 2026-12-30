/* ==========================================================================
   EDITOR-UI.JS — Interface utilisateur pour l'éditeur CAO paramétrique
   Gère l'arbre d'historique, le panneau de propriétés, la barre d'outils
   et la synchronisation avec le noyau CAD et l'application Three.js.
   ========================================================================== */
(function () {
  "use strict";
  const $ = s => document.querySelector(s);
  const $$ = s => [...document.querySelectorAll(s)];

  let app = null;
  let selectedId = null;
  let selectedType = null; // 'part', 'sketch', 'feature'

  /* Initialisation */
  function init(cadApp) {
    app = cadApp;
    bindToolbar();
    bindShapeButtons();
    renderFeatureTree();
    renderProperties();
  }

  /* ───────────── BARRE D'OUTILS ───────────── */
  function bindToolbar() {
    const actions = {
      "sketch": () => { app.startSketch("XY"); setStatus("Esquisse créée. Choisissez une forme et cliquez dans la vue."); },
      "extrude": () => { app.extrudeSelected(); },
      "revolve": () => { app.revolveSelected(); },
      "hole": () => { app.holeSelected(); },
      "material": () => { app.openMaterialPicker(); },
      "save": () => { app.saveDesign(); },
      "export": () => { app.exportToTankModel(); }
    };

    document.querySelectorAll(".cad-btn").forEach(btn => {
      const action = btn.dataset.action;
      if (actions[action]) {
        btn.onclick = () => {
          document.querySelectorAll(".cad-btn").forEach(b => b.classList.remove("active"));
          btn.classList.add("active");
          actions[action]();
        };
      }
    });
  }

  /* ───────────── BOUTONS DE FORME D'ESQUISSE ───────────── */
  function bindShapeButtons() {
    const container = $("#shape-buttons");
    if (!container) return;

    const shapes = [
      { id: "line", label: "Ligne", icon: "➖" },
      { id: "circle", label: "Cercle", icon: "⭕" },
      { id: "rect", label: "Rectangle", icon: "⬜" },
      { id: "arc", label: "Arc", icon: "◐" },
      { id: "polygon", label: "Polygone", icon: "⬡" },
      { id: "close", label: "Fermer", icon: "🔒" },
      { id: "clear", label: "Effacer", icon: "🗑" }
    };

    container.innerHTML = shapes.map(s => `
      <button class="shape-btn" data-shape="${s.id}" title="${s.label}">${s.icon}</button>
    `).join("");

    container.querySelectorAll(".shape-btn").forEach(btn => {
      btn.onclick = () => {
        container.querySelectorAll(".shape-btn").forEach(b => b.classList.remove("active"));
        btn.classList.add("active");
        const shape = btn.dataset.shape;
        app.setSketchTool(shape);
        setStatus("Outil : " + btn.title + ". Cliquez dans la vue 3D.");
      };
    });

    // Ligne par défaut activée
    const first = container.querySelector('[data-shape="line"]');
    if (first) first.classList.add("active");
  }

  /* ───────────── ARBRE D'HISTORIQUE ───────────── */
  function bindFeatureTree() {
    const tree = $("#cad-feature-tree");
    tree.innerHTML = "";
  }

  function renderFeatureTree() {
    if (!app || !app.part) return;
    const tree = $("#cad-feature-tree");
    tree.innerHTML = `
      <div class="ft-header">ARBRE D'HISTORIQUE</div>
      <div class="ft-list">
        ${renderPart(app.part)}
      </div>
    `;

    tree.querySelectorAll(".ft-item").forEach(el => {
      const id = el.dataset.id;
      el.onclick = () => {
        selectedId = id;
        selectedType = el.dataset.type;
        document.querySelectorAll(".ft-item").forEach(e => e.classList.remove("active"));
        el.classList.add("active");
        renderProperties();
        app.selectObject(id, selectedType);
      };
    });
  }

  function renderPart(part) {
    let html = `<div class="ft-item ${part.isCavity ? "ft-suppressed" : ""}" data-id="${part.id}" data-type="part">
      <span class="ft-icon">📦</span>
      <span class="ft-name">${escapeHtml(part.name)}</span>
      <div class="ft-actions">
        <button class="ft-btn" data-action="edit-material" title="Matériau">M</button>
        <button class="ft-btn" data-action="delete-part" title="Supprimer">✕</button>
      </div>
    </div>`;

    for (const sketch of part.sketches) {
      html += `
        <div class="ft-item ft-child" data-id="${sketch.id}" data-type="sketch">
          <span class="ft-icon">📐</span>
          <span class="ft-name">Esquisse ${sketch.id.slice(-4)} (${sketch.entities.length} ent.)</span>
        </div>
      `;
    }

    for (const feature of part.features) {
      const suppressed = feature.suppressed ? "ft-suppressed" : "";
      let icon = "⚙️";
      if (feature.type === "extrude") icon = "⬡";
      if (feature.type === "revolve") icon = "🔄";
      if (feature.type === "hole") icon = "⭕";

      html += `
        <div class="ft-item ${suppressed}" data-id="${feature.id}" data-type="feature">
          <span class="ft-icon">${icon}</span>
          <span class="ft-name">${feature.type.toUpperCase()}</span>
          <div class="ft-actions">
            <button class="ft-btn" data-action="edit-feature" title="Modifier">✎</button>
            <button class="ft-btn" data-action="suppress" title="${feature.suppressed ? "Réactiver" : "Supprimer"}">${feature.suppressed ? "↻" : "⏹"}</button>
            <button class="ft-btn" data-action="delete-feature" title="Supprimer">✕</button>
          </div>
        </div>
      `;
    }

    return html;
  }

  /* ───────────── PROPRIÉTÉS ───────────── */
  function bindProperties() {
    const panel = $("#cad-properties");
    panel.innerHTML = '<div class="prop-header">PROPRIÉTÉS</div><div class="prop-content"></div>';
  }

  function renderProperties() {
    if (!app) return;
    const content = $("#cad-properties .prop-content");
    if (!content) return;

    let target = null;
    let targetType = null;

    if (selectedId && app.part) {
      if (selectedType === "feature") {
        target = app.part.getFeature(selectedId);
        targetType = "feature";
      } else if (selectedType === "sketch") {
        target = app.part.getSketch(selectedId);
        targetType = "sketch";
      } else if (selectedType === "part") {
        target = app.part;
        targetType = "part";
      }
    } else if (app.part) {
      target = app.part;
      targetType = "part";
    }

    if (!target) {
      content.innerHTML = '<div class="prop-group"><h4>Aucune sélection</h4><div class="muted" style="margin-top:6px">Sélectionnez une pièce, une esquisse ou une feature.</div></div>';
      return;
    }

    let html = "";

    if (targetType === "part") {
      html += `
        <div class="prop-group">
          <h4>Pièce</h4>
          <div class="prop-row">
            <span class="prop-label">Nom</span>
            <input type="text" class="prop-input" id="prop-part-name" value="${escapeHtml(target.name)}">
          </div>
          <div class="prop-row">
            <span class="prop-label">Matériau</span>
            <select class="prop-select" id="prop-part-material">
              <option value="rha" ${target.material === "rha" ? "selected" : ""}>Acier blindé (RHA)</option>
              <option value="alu" ${target.material === "alu" ? "selected" : ""}>Aluminium</option>
              <option value="comp" ${target.material === "comp" ? "selected" : ""}>Composite</option>
              <option value="w" ${target.material === "w" ? "selected" : ""}>Tungstène</option>
            </select>
          </div>
          <div class="prop-row">
            <span class="prop-label">Résolution sim. (mm)</span>
            <input type="number" class="prop-input" id="prop-part-simres" value="${target.simRes}" step="0.5">
          </div>
          <div class="prop-checkbox">
            <input type="checkbox" id="prop-part-cavity" ${target.isCavity ? "checked" : ""}>
            <label>Volume creux (canon / soute / réservoir)</label>
          </div>
        </div>
      `;
    }

    if (targetType === "feature") {
      html += `
        <div class="prop-group">
          <h4>Feature : ${target.type.toUpperCase()}</h4>
          <div class="prop-checkbox">
            <input type="checkbox" id="prop-feature-suppressed" ${target.suppressed ? "checked" : ""}>
            <label>Supprimé</label>
          </div>
      `;

      if (target.type === "extrude") {
        html += `
          <div class="prop-row">
            <span class="prop-label">Distance (mm)</span>
            <input type="number" class="prop-input" id="prop-extrude-distance" value="${target.params.distance}" step="0.1">
          </div>
          <div class="prop-row">
            <span class="prop-label">Direction</span>
            <select class="prop-select" id="prop-extrude-direction">
              <option value="1" ${target.params.direction === 1 ? "selected" : ""}>+Z (vers le haut)</option>
              <option value="-1" ${target.params.direction === -1 ? "selected" : ""}>-Z (vers le bas)</option>
            </select>
          </div>
          <div class="prop-row">
            <span class="prop-label">Étrochement (°)</span>
            <input type="number" class="prop-input" id="prop-extrude-taper" value="${target.params.taperAngle || 0}" step="0.1">
          </div>
        `;
      }

      if (target.type === "revolve") {
        html += `
          <div class="prop-row">
            <span class="prop-label">Angle (°)</span>
            <input type="number" class="prop-input" id="prop-revolve-angle" value="${target.params.angle}" step="1">
          </div>
        `;
      }

      if (target.type === "hole") {
        html += `
          <div class="prop-row">
            <span class="prop-label">Diamètre (mm)</span>
            <input type="number" class="prop-input" id="prop-hole-diameter" value="${target.params.diameter}" step="0.1">
          </div>
          <div class="prop-row">
            <span class="prop-label">Profondeur (mm)</span>
            <input type="number" class="prop-input" id="prop-hole-depth" value="${target.params.depth}" step="0.1">
          </div>
        `;
      }

      html += `</div>`;
    }

    if (targetType === "sketch") {
      html += `
        <div class="prop-group">
          <h4>Esquisse</h4>
          <div class="prop-row">
            <span class="prop-label">Plan</span>
            <span class="prop-input" style="background:transparent;border:none;color:#ff9d2b">${target.plane}</span>
          </div>
          <div class="prop-row">
            <span class="prop-label">Entités</span>
            <span class="prop-input" style="background:transparent;border:none;color:#cfcfcf">${target.entities.length}</span>
          </div>
          <div class="prop-row">
            <span class="prop-label">Contraintes</span>
            <span class="prop-input" style="background:transparent;border:none;color:#cfcfcf">${target.constraints.length}</span>
          </div>
          <div class="prop-row">
            <span class="prop-label">Fermée</span>
            <span class="prop-input" style="background:transparent;border:none;color:${target.closed ? '#6fdc8c' : '#ff6b6b'}">${target.closed ? "Oui" : "Non"}</span>
          </div>
        </div>
      `;
    }

    content.innerHTML = html;
    bindPropertyInputs(target, targetType);
  }

  function bindPropertyInputs(target, type) {
    const inputs = document.querySelectorAll(".prop-input, .prop-select");
    inputs.forEach(input => {
      const id = input.id;
      let propPath = null;

      if (type === "part") {
        if (id === "prop-part-name") propPath = "name";
        if (id === "prop-part-material") propPath = "material";
        if (id === "prop-part-simres") propPath = "simRes";
        if (id === "prop-part-cavity") propPath = "isCavity";
      }
      if (type === "feature") {
        if (id === "prop-feature-suppressed") propPath = "suppressed";
        if (id === "prop-extrude-distance") propPath = ["params", "distance"];
        if (id === "prop-extrude-direction") propPath = ["params", "direction"];
        if (id === "prop-extrude-taper") propPath = ["params", "taperAngle"];
        if (id === "prop-revolve-angle") propPath = ["params", "angle"];
        if (id === "prop-hole-diameter") propPath = ["params", "diameter"];
        if (id === "prop-hole-depth") propPath = ["params", "depth"];
      }

      if (!propPath) return;

      const setVal = (v) => {
        if (Array.isArray(propPath)) {
          let obj = target;
          for (let i = 0; i < propPath.length - 1; i++) obj = obj[propPath[i]];
          obj[propPath[propPath.length - 1]] = v;
        } else {
          target[propPath] = v;
        }
        app.onEdit();
      };

      if (input.type === "checkbox") {
        input.checked = target[propPath] === true;
        input.onchange = () => setVal(input.checked);
      } else if (input.type === "number" || input.tagName === "SELECT") {
        input.value = target[propPath] ?? "";
        input.onchange = () => setVal(input.type === "number" ? parseFloat(input.value) || 0 : input.value);
      }
    });
  }

  /* ───────────── STATUS ───────────── */
  function setStatus(msg) {
    const el = $("#cad-status");
    if (el) el.textContent = msg;
  }

  /* ───────────── UTILS ───────────── */
  function escapeHtml(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  }

  window.EditorUI = {
    init,
    renderFeatureTree,
    renderProperties,
    setStatus,
    setSelected: (id, type) => {
      selectedId = id;
      selectedType = type;
      renderFeatureTree();
      renderProperties();
    }
  };
})();
