/* Correctifs SecInfanterie uniquement (keys + dataset) */
(function () {
  if (typeof SecInfanterie === "undefined") return;
  SecInfanterie.render = function (el) {
    const cls = Store.infantryClass();
    const clsInfo = InfantryClasses.get(cls);
    let h = `
        <div class="card">
          <div class="header">
            <h2>Classe d'infanterie</h2>
            <span class="status">${clsInfo ? clsInfo.name : cls}</span>
          </div>
          <div class="body">
            <div class="field"><div><b>Rôle</b><small>${clsInfo ? clsInfo.role : ""}</small></div></div>
            <div class="field"><div><b>Description</b><small>${clsInfo ? clsInfo.description : ""}</small></div></div>
            <div class="section-title">Choisir votre classe</div>
            <div class="class-grid">`;
    Object.keys(INFANTRY_CLASSES).forEach(k => {
      const c = INFANTRY_CLASSES[k];
      const selected = k === cls ? "selected" : "";
      h += `
          <div class="class-card ${selected}" data-cls="${k}">
            <div class="card-header">
              <div class="name">${c.name}</div>
              <div class="role">${c.role}</div>
            </div>
            <div class="card-body">
              <div class="desc">${c.description}</div>
              <div class="weight-penalty">
                <span class="label">Impact mobilité :</span>
                <span class="value ${c.weightPenalty > 0 ? "bad" : "neutral"}">${c.weightPenalty > 0 ? "-" : "–"}${Math.round(c.weightPenalty * 100)}%</span>
              </div>
            </div>
            <div class="card-footer">
              <button class="btn ${selected ? "primary" : ""}" data-cls-select="${k}">${selected ? "Sélectionné" : "Sélectionner"}</button>
            </div>
          </div>`;
    });
    h += `</div></div></div>`;
    el.innerHTML = h;
    el.querySelectorAll("[data-cls-select]").forEach(b => {
      b.onclick = () => {
        const k = b.dataset.clsSelect;
        Store.setInfantryClass(k);
        SecInfanterie.render(el);
        toast("Classe d'infanterie : " + INFANTRY_CLASSES[k].name);
      };
    });
  };
})();
