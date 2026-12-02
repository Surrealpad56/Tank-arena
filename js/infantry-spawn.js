/* ==========================================================================
   INFANTRY-SPAWN.JS — Mort, réapparition et choix de classe (FRONTMARK Phase 6)
   
   Règles du cahier des charges :
   - Après sa mort, le joueur peut choisir :
     1. Réapparaître en fantassin, avec choix de classe
     2. Rejoindre un véhicule disponible
     3. Réapparaître dans un nouveau char si le mode le permet
   - La disponibilité des véhicules, les délais de réapparition et les points
     de spawn sont contrôlés par le serveur et configurables par mode de jeu
   - Pas de spawn-kill, pas de zones bloquantes pour les chars
   ========================================================================== */
console.log("[TankArena] chargement : infantry-spawn.js");

const InfantrySpawn = (function () {
  "use strict";

  const S = {
    enabled: false,
    dead: false,
    deadTime: 0,
    respawnOptions: [],
    selectedOption: null,
    respawnMenuOpen: false,
    spawnPoints: [],      // points de spawn disponibles
    respawnDelay: 0,      // délai restant avant réapparition
    respawnTimer: 0,
  };

  /* ───── Initialisation ───── */
  S.init = function () {
    S.enabled = true;
    console.log("[InfantrySpawn] initialisé");
  };

  /* ───── Mort du soldat ───── */
  S.kill = function (cause) {
    if (S.dead) return;
    S.dead = true;
    S.deadTime = performance.now();
    S.selectedOption = null;

    /* Masquer le soldat */
    if (Infantry.soldierMesh) Infantry.soldierMesh.visible = false;

    /* Préparer les options de réapparition */
    S.prepareRespawnOptions();

    HUD.toast("MORT · Choisissez votre réapparition");
    console.log("[InfantrySpawn] mort :", cause);
  };

  /* ───── Préparer les options de réapparition ───── */
  S.prepareRespawnOptions = function () {
    S.respawnOptions = [];

    /* Option 1 : Réapparaître en fantassin */
    S.respawnOptions.push({
      id: "infantry",
      label: "Réapparaître en fantassin",
      icon: "👤",
      cost: 0,
      desc: "Nouveau soldat, même classe",
      available: true,
    });

    /* Option 2 : Rejoindre un véhicule disponible */
    if (typeof World !== "undefined" && World.S) {
      const tanks = World.S.scene ? World.S.scene.children.filter(o => o.isTank && !o.destroyed) : [];
      const availableTanks = tanks.filter(t => !t.int || !t.int.driver || t.int.driver.hp <= 0);
      if (availableTanks.length > 0) {
        S.respawnOptions.push({
          id: "vehicle",
          label: "Rejoindre un véhicule disponible",
          icon: "🚗",
          cost: 0,
          desc: "Prenez place dans un char allié libre",
          available: true,
        });
      }
    }

    /* Option 3 : Réapparaître dans un nouveau char (si le mode le permet) */
    if (ARENA_CFG && ARENA_CFG.mode !== "deathmatch") {
      S.respawnOptions.push({
        id: "new_tank",
        label: "Nouveau char",
        icon: "🏭",
        cost: 0,
        desc: "Réapparition dans un char de votre catégorie",
        available: true,
      });
    }

    S.respawnMenuOpen = true;
    console.log("[InfantrySpawn] options :", S.respawnOptions.length);
  };

  /* ───── Sélectionner une option ───── */
  S.selectOption = function (optionId) {
    S.selectedOption = optionId;
    HUD.toast("Sélectionné : " + optionId);
  };

  /* ───── Confirmer et réapparaître ───── */
  S.confirmRespawn = function () {
    if (!S.dead || !S.selectedOption) return false;

    const opt = S.respawnOptions.find(o => o.id === S.selectedOption);
    if (!opt || !opt.available) return false;

    if (opt.id === "infantry") {
      S.respawnInfantry();
    } else if (opt.id === "vehicle") {
      S.respawnInVehicle();
    } else if (opt.id === "new_tank") {
      S.respawnInNewTank();
    }

    S.dead = false;
    S.respawnMenuOpen = false;
    S.selectedOption = null;
    return true;
  };

  /* ───── Réapparition en fantassin ───── */
  S.respawnInfantry = function () {
    Infantry.dead = false;
    Infantry.health = Infantry.maxHealth = 100;
    Infantry.stamina = Infantry.maxStamina = 100;

    if (Infantry.soldierMesh) Infantry.soldierMesh.visible = true;

    /* Trouver un point de spawn libre */
    const spawn = S.getFreeSpawnPoint();
    if (spawn) {
      Infantry.soldier.x = spawn.x;
      Infantry.soldier.y = spawn.y;
      Infantry.soldier.z = spawn.z || 0;
    }

    HUD.toast("Réapparition en fantassin");
    console.log("[InfantrySpawn] réapparition fantassin");
  };

  /* ───── Rejoindre un véhicule ───── */
  S.respawnInVehicle = function () {
    /* Trouver un char allié avec une place libre */
    if (!Infantry.vehicle) {
      /* Chercher un char allié proche avec une place d'équipage libre */
      const tank = Infantry.findAvailableVehicle();
      if (tank) {
        Infantry.enterVehicle(tank);
        HUD.toast("Réapparition dans le char : " + tank._tankKey);
      } else {
        HUD.toast("Aucun véhicule disponible");
        S.respawnInfantry(); /* repli */
      }
    } else {
      HUD.toast("Vous êtes déjà dans un véhicule");
    }
  };

  /* ───── Nouveau char ───── */
  S.respawnInNewTank = function () {
    /* Réapparition dans un nouveau char de la catégorie du joueur */
    if (!localTank || localTank.destroyed) {
      HUD.toast("Impossible de réapparaître dans un char");
      S.respawnInfantry();
      return;
    }

    /* Le char est recréé à sa position de spawn */
    localTank.destroyed = false;
    localTank.speed = 0;
    localTank.angularVelocity = 0;
    localTank.reload = 0;
    localTank.resetModules();
    localTank.view.setDestroyed(false);

    HUD.toast("Nouveau char déployé");
    console.log("[InfantrySpawn] nouveau char");
  };

  /* ───── Trouver un point de spawn libre ───── */
  S.getFreeSpawnPoint = function () {
    if (!S.spawnPoints || S.spawnPoints.length === 0) {
      /* Point par défaut au centre de la carte */
      return { x: MAP_WIDTH / 2, y: MAP_HEIGHT / 2, z: 0 };
    }

    /* Choisir un point aléatoir parmi les disponibles */
    const idx = Math.floor(Math.random() * S.spawnPoints.length);
    return S.spawnPoints[idx];
  };

  /* ───── Trouver un véhicule allié avec place libre ───── */
  S.findAvailableVehicle = function () {
    if (!World || !World.S || !World.S.scene) return null;

    for (const it of World.S.scene.children) {
      if (!(it instanceof Tank)) continue;
      if (it.destroyed) continue;
      if (it.teamId !== Infantry.soldier.teamId) continue;
      if (it === Infantry.vehicle) continue;

      const mods = it.int && it.int.mods ? it.int.mods : [];
      const crew = mods.find(m => m.kind === "crew" && m.role === "driver");
      if (crew && crew.hp <= 0) continue; /* conducteur mort */

      const dist = Math.hypot(Infantry.soldier.x - it.x, Infantry.soldier.z - it.y);
      if (dist < 15) return it;
    }
    return null;
  };

  /* ───── Définir les points de spawn ───── */
  S.setSpawnPoints = function (points) {
    S.spawnPoints = points || [];
    console.log("[InfantrySpawn] points de spawn :", S.spawnPoints.length);
  };

  /* ───── Accès ───── */
  S.isDead = function () { return S.dead; };
  S.isMenuOpen = function () { return S.respawnMenuOpen; };
  S.getOptions = function () { return S.respawnOptions; };

  return S;
})();

console.log("[TankArena] infantry-spawn.js prêt");
