/* ==========================================================================
   INFANTRY-MAP.JS — Adaptation des cartes pour l'infanterie (FRONTMARK Phase 6)
   
   Règles du cahier des charges :
   - Passages praticables entre les haies, fossés et tranchées
   - Bâtiments accessibles lorsque leur structure le permet
   - Abris et positions de tir
   - Emplacements adaptés aux mortiers
   - Couvertures pour les fantassins
   - Espaces ouverts permettant toujours les engagements de chars
   - Points de réapparition protégés et équilibrés
   - Éviter les spawn-kill, les zones bloquantes pour les chars
   ========================================================================== */
console.log("[TankArena] chargement : infantry-map.js");

const InfantryMap = (function () {
  "use strict";

  const M = {
    enabled: false,
    coverPoints: [],      // points de couverture pour l'infanterie
    trenchZones: [],      // zones de tranchées
    buildingEntries: [],  // entrées de bâtiments accessibles
    mortarPositions: [],  // emplacements adaptés aux mortiers
    spawnPoints: [],      // points de spawn protégés
    noGoZones: [],        // zones interdites aux chars (pour éviter le blocage)
  };

  /* ───── Initialisation ───── */
  M.init = function () {
    M.enabled = true;
    
    /* Attendre que MAP_WIDTH/MAP_HEIGHT soient définis */
    if (typeof MAP_WIDTH === "undefined" || typeof MAP_HEIGHT === "undefined") {
      console.warn("[InfantryMap] MAP_WIDTH/MAP_HEIGHT non définis, report");
      setTimeout(() => M.init(), 100);
      return;
    }
    
    console.log("[InfantryMap] initialisé");
  };

  /* ───── Analyser une carte et générer les points d'infanterie ───── */
  M.analyzeMap = function () {
    if (!M.enabled) return;

    if (typeof MAP_WIDTH === "undefined" || typeof MAP_HEIGHT === "undefined") {
      console.warn("[InfantryMap] MAP_WIDTH/MAP_HEIGHT non définis");
      return;
    }

    M.coverPoints = [];
    M.trenchZones = [];
    M.buildingEntries = [];
    M.mortarPositions = [];
    M.spawnPoints = [];
    M.noGoZones = [];

    /* Parcourir les obstacles et définitions de carte */
    if (typeof OBSTACLES !== "undefined") {
      for (const obs of OBSTACLES) {
        if (obs.type === "building") {
          M.addBuildingEntry(obs);
        } else if (obs.type === "hedge" || obs.type === "rock") {
          M.addCoverPoint(obs.x + obs.w / 2, obs.y + obs.h / 2, obs.type);
        } else if (obs.type === "trench") {
          M.trenchZones.push({
            x: obs.x, y: obs.y, w: obs.w, h: obs.h,
          });
        }
      }
    }

    /* Générer des points de spawn équilibrés (deux côtés de la carte) */
    M.generateSpawnPoints();

    /* Générer des emplacements de mortier (zones ouvertes, près des bâtiments) */
    M.generateMortarPositions();

    console.log("[InfantryMap] carte analysée :",
      M.coverPoints.length, "couvertures,",
      M.buildingEntries.length, "entrées,",
      M.spawnPoints.length, "spawns,",
      M.mortarPositions.length, "emplacements mortier");
  };

  /* ───── Ajouter une entrée de bâtiment ───── */
  M.addBuildingEntry = function (building) {
    const cx = building.x + building.w / 2;
    const cy = building.y + building.h / 2;

    /* Quatre entrées aux points cardinaux */
    const entries = [
      { x: cx, y: building.y, dir: "N" },   /* nord */
      { x: cx, y: building.y + building.h, dir: "S" }, /* sud */
      { x: building.x, y: cy, dir: "W" },   /* ouest */
      { x: building.x + building.w, y: cy, dir: "E" }, /* est */
    ];

    for (const e of entries) {
      M.buildingEntries.push({
        x: e.x, y: e.y, dir: e.dir,
        building: building,
        cover: true,  /* l'entrée offre une couverture */
      });
    }
  };

  /* ───── Ajouter un point de couverture ───── */
  M.addCoverPoint = function (x, y, type) {
    M.coverPoints.push({
      x: x, y: y, type: type,
      coverValue: type === "rock" ? 0.8 : 0.6, /* roche = meilleure couverture */
    });
  };

  /* ───── Générer des points de spawn équilibrés ───── */
  M.generateSpawnPoints = function () {
    /* Deux camps : nord et sud de la carte */
    const margin = 100; /* marge par rapport aux bords */

    /* Camp A (nord-ouest) */
    M.spawnPoints.push({
      x: margin + 100, y: margin + 100, z: 0,
      team: "A",
      protected: true, /* protégé du spawn-kill */
    });

    /* Camp B (sud-est) */
    M.spawnPoints.push({
      x: MAP_WIDTH - margin - 100, y: MAP_HEIGHT - margin - 100, z: 0,
      team: "B",
      protected: true,
    });

    /* Points intermédiaires pour escarmouche */
    if (ARENA_CFG.mode === "skirmish" || ARENA_CFG.mode === "deathmatch") {
      M.spawnPoints.push({
        x: MAP_WIDTH / 2, y: margin + 100, z: 0,
        team: "neutral",
        protected: true,
      });
      M.spawnPoints.push({
        x: MAP_WIDTH / 2, y: MAP_HEIGHT - margin - 100, z: 0,
        team: "neutral",
        protected: true,
      });
    }
  };

  /* ───── Générer des emplacements de mortier ───── */
  M.generateMortarPositions = function () {
    /* Positions légèrement en retrait des lignes de front,
       avec vue sur les zones ennemies mais à l'abri */
    if (MAP_WIDTH && MAP_HEIGHT) {
      const margin = 150;
      M.mortarPositions.push({
        x: MAP_WIDTH * 0.3, y: MAP_HEIGHT * 0.3,
        cover: true, lineOfSight: true,
      });
      M.mortarPositions.push({
        x: MAP_WIDTH * 0.7, y: MAP_HEIGHT * 0.7,
        cover: true, lineOfSight: true,
      });
    }
  };

  /* ───── Trouver le point de couverture le plus proche ───── */
  M.findNearestCover = function (x, y) {
    if (!M.coverPoints || M.coverPoints.length === 0) return null;

    let nearest = null;
    let minDist = Infinity;

    for (const c of M.coverPoints) {
      const dist = Math.hypot(c.x - x, c.y - y);
      if (dist < minDist) {
        minDist = dist;
        nearest = c;
      }
    }
    return nearest;
  };

  /* ───── Vérifier si une position est dans une tranchée ───── */
  M.isInTrench = function (x, y) {
    for (const t of M.trenchZones) {
      if (x >= t.x && x <= t.x + t.w && y >= t.y && y <= t.y + t.h) {
        return true;
      }
    }
    return false;
  };

  /* ───── Accès ───── */
  M.getCoverPoints = function () { return M.coverPoints; };
  M.getTrenchZones = function () { return M.trenchZones; };
  M.getBuildingEntries = function () { return M.buildingEntries; };
  M.getMortarPositions = function () { return M.mortarPositions; };
  M.getSpawnPoints = function () { return M.spawnPoints; };
  M.isInTrench = M.isInTrench;

  return M;
})();

console.log("[TankArena] infantry-map.js prêt");
