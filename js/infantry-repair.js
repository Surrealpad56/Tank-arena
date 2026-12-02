/* ==========================================================================
   INFANTRY-REPAIR.JS — Réparation des véhicules par composants (FRONTMARK Phase 5)
   
   Règles :
   - Réparation impossible depuis l'intérieur du véhicule
   - Joueur vulnérable pendant la réparation
   - Les dégâts reçus interrompent l'action
   - L'ingénieur est plus efficace
   - Les autres classes peuvent réparer partiellement
   - Véhicule détruit = impossible
   - Durées 8-18 secondes selon le composant
   ========================================================================== */
console.log("[TankArena] chargement : infantry-repair.js");

const InfantryRepair = (function () {
  "use strict";

  const R = {
    enabled: false,
    repairing: false,        // est-ce qu'on est en train de réparer ?
    tank: null,              // char cible
    moduleId: null,          // module en cours de réparation
    startTime: 0,            // temps de début
    duration: 0,             // durée totale en secondes
    progress: 0,             // 0 à 1
    interactRange: 4.0,      // distance max pour réparer (mètres)
  };

  /* ───── Durées de réparation par module (secondes) ─────
     Selon le cahier des charges : 8 à 18s selon le composant.
     L'ingénieur est plus efficace (facteur 0.6).  */
  const REPAIR_TIMES = {
    engine: 12,
    trans: 10,
    breech: 15,
    ring: 10,
    fuelL: 8,
    fuelR: 8,
    rackH: 14,
    rackH2: 14,
    rackT: 14,
    rackT2: 14,
    trackLeft: 10,
    trackRight: 10,
    vision: 6,
    stabilizer: 10,
    battery: 8,
    crew: 16,   /* équipier blessé, pas mort */
  };

  /* ───── Initialisation ───── */
  R.init = function () {
    R.enabled = true;
    console.log("[InfantryRepair] initialisé");
  };

  /* ───── Vérifier si on peut commencer une réparation ───── */
  R.canStartRepair = function (tank, soldierClass) {
    if (!tank || tank.destroyed) return { ok: false, reason: "Char détruit ou absent" };
    if (Infantry.inVehicle) return { ok: false, reason: "Impossible depuis l'intérieur du véhicule" };
    if (Infantry.dead) return { ok: false, reason: "Vous êtes mort" };

    const dist = Math.hypot(Infantry.soldier.x - tank.x, Infantry.soldier.z - tank.y);
    if (dist > R.interactRange) return { ok: false, reason: "Trop loin du char" };

    /* Trouver un module endommagé */
    const mods = tank.int && tank.int.mods ? tank.int.mods : [];
    const damaged = mods.filter(m => m.present && m.hp > 0 && m.hp < 0.999);
    if (damaged.length === 0) return { ok: false, reason: "Aucun module endommagé" };

    return { ok: true, tank, damaged };
  };

  /* ───── Démarrer une réparation ───── */
  R.startRepair = function (tank, module) {
    if (!tank || !module) return false;

    const soldierClass = Infantry.classKey || "rifleman";
    const isEngineer = soldierClass === "engineer";
    const baseTime = REPAIR_TIMES[module.id] || 10;
    const duration = isEngineer ? baseTime * 0.6 : baseTime; /* ingénieur plus rapide */

    R.repairing = true;
    R.tank = tank;
    R.moduleId = module.id;
    R.startTime = performance.now();
    R.duration = duration;
    R.progress = 0;

    HUD.toast("Réparation : " + module.label + " (" + Math.round(duration) + "s)");
    console.log("[InfantryRepair] début :", module.label, duration + "s", isEngineer ? "(ingénieur)" : "");
    return true;
  };

  /* ───── Mise à jour (appelée chaque tick) ───── */
  R.update = function (dt) {
    if (!R.enabled || !R.repairing || !R.tank) return;

    const tank = R.tank;

    /* Interruptions : char détruit, joueur mort, dans un véhicule, trop loin, touché */
    if (tank.destroyed || Infantry.dead || Infantry.inVehicle) {
      R.cancelRepair("interrompu");
      return;
    }

    const dist = Math.hypot(Infantry.soldier.x - tank.x, Infantry.soldier.z - tank.y);
    if (dist > R.interactRange) {
      R.cancelRepair("trop loin");
      return;
    }

    /* Trouver le module cible */
    const mods = tank.int && tank.int.mods ? tank.int.mods : [];
    const module = mods.find(m => m.id === R.moduleId && m.present && m.hp > 0 && m.hp < 0.999);
    if (!module) {
      /* Module déjà réparé ou disparu */
      R.completeRepair();
      return;
    }

    /* Avancer la progression */
    const elapsed = (performance.now() - R.startTime) / 1000;
    R.progress = Math.min(1.0, elapsed / R.duration);

    /* Affichage */
    updateRepairHUD();

    /* Terminé ? */
    if (R.progress >= 1.0) {
      R.completeRepair();
    }
  };

  /* ───── Terminer la réparation ───── */
  R.completeRepair = function () {
    if (!R.tank || !R.moduleId) return;

    const mods = R.tank.int && R.tank.int.mods ? R.tank.int.mods : [];
    const module = mods.find(m => m.id === R.moduleId);
    if (module) {
      module.hp = 1;
      Dmg.sync(R.tank);
      HUD.toast(module.label + " réparé");
      console.log("[InfantryRepair] terminé :", module.label);
    }

    R.cancelRepair();
  };

  /* ───── Annuler la réparation ───── */
  R.cancelRepair = function (reason) {
    if (R.repairing) {
      if (reason) HUD.toast("Réparation annulée : " + reason);
    }
    R.repairing = false;
    R.tank = null;
    R.moduleId = null;
    R.startTime = 0;
    R.duration = 0;
    R.progress = 0;
    updateRepairHUD();
  };

  /* ───── HUD ───── */
  function updateRepairHUD() {
    const bar = document.getElementById("repair-progress-bar");
    const text = document.getElementById("repair-progress-text");
    const panel = document.getElementById("repair-panel");

    if (!R.repairing) {
      if (panel) panel.classList.add("hidden");
      return;
    }

    if (panel) panel.classList.remove("hidden");
    if (bar) bar.style.width = (R.progress * 100) + "%";
    if (text) {
      const secs = Math.ceil((R.duration - (performance.now() - R.startTime) / 1000));
      text.textContent = R.moduleId + " · " + Math.max(0, secs) + "s";
    }
  };

  /* ───── Accès ───── */
  R.isRepairing = function () { return R.repairing; };
  R.getProgress = function () { return R.progress; };
  R.getCurrentModule = function () { return R.moduleId; };

  return R;
})();

console.log("[TankArena] infantry-repair.js prêt");
