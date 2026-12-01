/* ==========================================================================
   INFANTRY-DAMAGE.JS — Santé, blessures et mort du fantassin.
   Chargé après infantry.js et infantry-weapons.js.
   ========================================================================== */
console.log("[TankArena] chargement : infantry-damage.js");

const InfantryDamage = (function () {
  "use strict";

  const D = {
    enabled: false,
    damageEvents: [],   // événements de dégâts récents (pour l'affichage)
    respawnOptions: [], // options de réapparition disponibles
  };

  /* ───── Initialisation ───── */
  D.init = function () {
    D.enabled = true;
    console.log("[InfantryDamage] initialisé");
  };

  /* ───── Infliger des dégâts au soldat ───── */
  D.takeDamage = function (amount, source, hitZone) {
    if (!D.enabled || Infantry.dead) return;

    const before = Infantry.health;
    Infantry.health = Math.max(0, Infantry.health - amount);

    /* Enregistrer l'événement */
    D.damageEvents.push({
      t: performance.now(),
      amount: before - Infantry.health,
      source: source || "inconnu",
      zone: hitZone || "corps",
    });
    if (D.damageEvents.length > 10) D.damageEvents.shift();

    /* Indication visuelle */
    HUD.toast("Blessé · -" + (before - Infantry.health) + " PV");

    /* Vérifier la mort */
    if (Infantry.health <= 0) {
      D.kill(source);
    }
  };

  /* ───── Mort du soldat ───── */
  D.kill = function (source) {
    if (Infantry.dead) return;
    Infantry.dead = true;
    Infantry.soldierMesh && (Infantry.soldierMesh.visible = false);

    HUD.toast("MORT · " + (source ? source : "inconnu"));

    /* Préparer les options de réapparition */
    D.prepareRespawnOptions();

    /* TODO : afficher écran de réapparition */
  };

  /* ───── Préparer les options de réapparition ───── */
  D.prepareRespawnOptions = function () {
    D.respawnOptions = [];

    /* Option 1 : réapparaître en fantassin */
    D.respawnOptions.push({
      id: "infantry",
      label: "Réapparaître en fantassin",
      cost: 0,
      desc: "Nouveau soldat, même classe",
    });

    /* Option 2 : entrer dans un véhicule vide proche */
    if (typeof World !== "undefined" && World.S && World.S.scene) {
      /* chercher des chars vides à proximité (simplifié) */
    }

    console.log("[InfantryDamage] options de réapparition :", D.respawnOptions.length);
  };

  /* ───── Réapparition ───── */
  D.respawn = function (optionId) {
    if (!Infantry.dead) return;

    const opt = D.respawnOptions.find(o => o.id === optionId);
    if (!opt) return;

    /* Réinitialiser le soldat */
    Infantry.dead = false;
    Infantry.health = Infantry.maxHealth = 100;
    Infantry.stamina = Infantry.maxStamina = 100;
    Infantry.soldierMesh.visible = true;

    /* Position de réapparition (proche de l'ancienne ou spawn fixe) */
    const spawnX = Infantry.soldier ? Infantry.soldier.x : 0;
    const spawnZ = Infantry.soldier ? Infantry.soldier.z : 0;
    const spawnY = typeof groundH === "function" ? groundH(spawnX, spawnZ) + 0.9 : 0.9;
    Infantry.soldier.x = spawnX;
    Infantry.soldier.y = spawnY;
    Infantry.soldier.z = spawnZ;

    HUD.toast("Réapparition : " + opt.label);

    /* Rafraîchir le HUD */
    if (typeof updateInfantryHUD === "function") updateInfantryHUD();
  };

  /* ───── Soin / soin par médecin ───── */
  D.heal = function (amount) {
    if (Infantry.dead) return false;
    Infantry.health = Math.min(Infantry.maxHealth, Infantry.health + amount);
    HUD.toast("Soigné · +" + amount + " PV");
    return true;
  };

  /* ───── Accès ───── */
  D.getHealth = () => Infantry.health;
  D.getMaxHealth = () => Infantry.maxHealth;
  D.isDead = () => Infantry.dead;
  D.getDamageEvents = () => D.damageEvents;
  D.getRespawnOptions = () => D.respawnOptions;

  return D;
})();

console.log("[TankArena] infantry-damage.js prêt");
