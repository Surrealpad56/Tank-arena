/* ==========================================================================
   ARENA-HUD-INFANTRY-FIX.JS — Correctifs null-safety pour le HUD fantassin.
   Charger APRÈS arena-hud.js (et avant arena-main.js si possible).
   ========================================================================== */
(function () {
  "use strict";

  function safeUpdateInfantryHUD() {
    const $ = id => document.getElementById(id);
    const health = $("inf-health");
    if (!health || typeof Infantry === "undefined") return;
    const pct = Math.round((Infantry.health / Infantry.maxHealth) * 100);
    const stam = Math.round((Infantry.stamina / Infantry.maxStamina) * 100);
    health.style.width = pct + "%";
    const hv = $("inf-health-val"); if (hv) hv.textContent = Infantry.health;
    const st = $("inf-stamina"); if (st) st.style.width = stam + "%";
    const sv = $("inf-stamina-val"); if (sv) sv.textContent = Infantry.stamina;
    if (Infantry.currentWeapon) {
      const w = $("inf-weapon"); if (w) w.textContent = Infantry.currentWeapon.key;
      const a = $("inf-ammo"); if (a) a.textContent = Infantry.currentWeapon.ammo + " / " + Infantry.currentWeapon.reserve;
    }
    const g = $("inf-grenades"); if (g) g.textContent = Infantry.grenades;
    const c = $("inf-class");
    if (c) {
      let name = Infantry.classKey;
      try {
        if (typeof InfantryClasses !== "undefined" && InfantryClasses.get) {
          const cls = InfantryClasses.get(Infantry.classKey);
          if (cls) name = cls.name;
        }
      } catch (e) { }
      c.textContent = name;
    }
  }

  const tryPatch = () => {
    if (typeof HUD === "undefined" || !HUD.update) return false;
    const prev = HUD.update;
    if (prev.__infantryNullFix) return true;
    function wrapped(dt, cam, rules) {
      try {
        return prev.call(this, dt, cam, rules);
      } catch (e) {
        if (e && /textContent|position/.test(String(e.message || e))) {
          try {
            if (typeof Infantry !== "undefined" && Infantry.enabled && Infantry.active)
              safeUpdateInfantryHUD();
          } catch (e2) { }
          return;
        }
        throw e;
      }
    }
    wrapped.__infantryNullFix = true;
    HUD.update = wrapped;
    console.log("[TankArena] arena-hud infantry null-fix applied");
    return true;
  };

  if (!tryPatch()) {
    const t = setInterval(() => { if (tryPatch()) clearInterval(t); }, 100);
    setTimeout(() => clearInterval(t), 10000);
  }
})();
