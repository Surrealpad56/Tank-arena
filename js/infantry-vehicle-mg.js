/* ==========================================================================
   INFANTRY-VEHICLE-MG.JS — Mitrailleuses montées sur les chars (FRONTMARK Phase 4)
   
   Règles du cahier des charges :
   - Ne PAS ajouter automatiquement une mitrailleuse à tous les chars
   - Chaque véhicule doit être vérifié individuellement (variante, nation, période)
   - Types : coaxiale, caisse, toit/antiaérienne
   - Secteurs de tir adaptés au montage
   - Munitions, cadence, recul propres à chaque arme
   - Principalement anti-infanterie, ne remplace pas le canon contre les chars
   ========================================================================== */
console.log("[TankArena] chargement : infantry-vehicle-mg.js");

const VehicleMG = (function () {
  "use strict";

  const MG = {
    enabled: false,
    activeMG: null,       // clé de la mitrailleuse actuellement sélectionnée
    configs: {},          // clé char -> tableau de configs de mitrailleuses
  };

  /* ───── Données des mitrailleuses par type de montage ─────
     Ces valeurs sont des approximations historiques à affiner véhicule par véhicule.  */
  const MG_DATA = {
    "usa_m1919":  { name: "Browning M1919",  caliber: "7.62x63mm", ammo: 250, rof: 450, dmg: 25, range: 400, recoil: 0.6, weight: 14.5, type: "coaxial" },
    "usa_m2hb":   { name: "Browning M2HB",   caliber: "12.7x99mm", ammo: 100, rof: 450, dmg: 55, range: 800, recoil: 1.2, weight: 38.0, type: "coaxial" },
    "ger_mg34":   { name: "MG34",            caliber: "7.92x57mm", ammo: 250, rof: 850, dmg: 30, range: 400, recoil: 0.8, weight: 12.1, type: "coaxial" },
    "ger_mg42":   { name: "MG42",            caliber: "7.92x57mm", ammo: 250, rof: 1200, dmg: 30, range: 400, recoil: 1.0, weight: 11.5, type: "coaxial" },
    "rus_dt":     { name: "DT/DTM",          caliber: "7.62x54mmR", ammo: 250, rof: 550, dmg: 28, range: 400, recoil: 0.7, weight: 9.3, type: "coaxial" },
    "uk_besa":    { name: "BESA",            caliber: "7.92x57mm", ammo: 225, rof: 700, dmg: 30, range: 400, recoil: 0.8, weight: 10.7, type: "coaxial" },
    "usa_m1919_hull": { name: "Browning M1919 (caisse)", caliber: "7.62x63mm", ammo: 250, rof: 450, dmg: 25, range: 350, recoil: 0.6, weight: 14.5, type: "hull" },
    "ger_mg34_hull": { name: "MG34 (caisse)", caliber: "7.92x57mm", ammo: 250, rof: 850, dmg: 28, range: 350, recoil: 0.8, weight: 12.1, type: "hull" },
  };

  /* ───── Configuration par véhicule (à auditer véhicule par véhicule) ─────
     Clé = clé du char dans TECH_TREE.
     Aucun char n'a de mitrailleuse par défaut : il faut l'ajouter explicitement ici.
     
     Exemple de structure :
     "Panzer III Ausf. L": [
       { id: "ger_mg34", mount: "coaxial", ammo: 250, position: "turret", crewRole: "gunner", sector: 360 },
       { id: "ger_mg34_hull", mount: "hull", ammo: 250, position: "hull", crewRole: "driver", sector: 60 },
     ],
  */
  const VEHICLE_MG_CONFIG = {
    /* Exemples à décommenter et valider véhicule par véhicule :
    
    "Panzer III Ausf. L": [
      { id: "ger_mg34", mount: "coaxial", ammo: 250, position: "turret", crewRole: "gunner", sector: 360 },
    ],
    
    "T-34 (1941)": [
      { id: "rus_dt", mount: "coaxial", ammo: 250, position: "turret", crewRole: "gunner", sector: 360 },
      { id: "rus_dt", mount: "hull", ammo: 250, position: "hull", crewRole: "driver", sector: 45 },
    ],
    
    "M4A1 Sherman": [
      { id: "usa_m1919", mount: "coaxial", ammo: 250, position: "turret", crewRole: "gunner", sector: 360 },
      { id: "usa_m1919_hull", mount: "hull", ammo: 250, position: "hull", crewRole: "driver", sector: 30 },
    ],
    */
  };

  /* ───── Initialisation ───── */
  MG.init = function () {
    MG.enabled = true;
    console.log("[InfantryVehicleMG] initialisé -", Object.keys(VEHICLE_MG_CONFIG).length, "vehicules configures");
  };

  /* ───── Récupérer les mitrailleuses d'un char ───── */
  MG.getMGs = function (tankKey) {
    return VEHICLE_MG_CONFIG[tankKey] || [];
  };

  /* ───── Vérifier si un char a des mitrailleuses ───── */
  MG.hasMGs = function (tankKey) {
    return VEHICLE_MG_CONFIG[tankKey] && VEHICLE_MG_CONFIG[tankKey].length > 0;
  };

  /* ───── Sélectionner une mitrailleuse sur le char ─────
     Retourne true si le char possède des MG et qu'on a pu en sélectionner une.  */
  MG.selectMG = function (tank, mgIndex) {
    if (!tank || !tank.int) return false;
    const mgs = VEHICLE_MG_CONFIG[tank._tankKey];
    if (!mgs || mgs.length === 0) return false;
    if (mgIndex < 0 || mgIndex >= mgs.length) mgIndex = 0;
    tank._activeMG = mgIndex;
    MG.activeMG = mgs[mgIndex];
    HUD.toast("Mitrailleuse : " + MG_DATA[MG.activeMG.id].name);
    return true;
  };

  /* ───── Vérifier si le char courant a des MG et en sélectionner une par défaut ───── */
  MG.setupTank = function (tank) {
    if (!tank || !tank._tankKey) return false;
    const mgs = VEHICLE_MG_CONFIG[tank._tankKey];
    if (!mgs || mgs.length === 0) {
      tank._activeMG = null;
      return false;
    }
    tank._activeMG = 0;
    MG.activeMG = mgs[0];
    return true;
  };

  /* ───── Tir de mitrailleuse ─────
     Les mitrailleuses ont une cadence élevée, peu de dégâts, pas de pénétration de blindage lourd.
     Elles endommagent l'infanterie et les équipements exposés, pas le blindage des chars.
  */
  MG.fire = function (tank) {
    if (!tank || tank.destroyed) return false;
    const mgs = VEHICLE_MG_CONFIG[tank._tankKey];
    if (!mgs || mgs.length === 0) return false;
    
    const mgIndex = tank._activeMG !== undefined ? tank._activeMG : 0;
    const mgCfg = mgs[mgIndex];
    if (!mgCfg) return false;
    
    const wp = MG_DATA[mgCfg.id];
    if (!wp) return false;

    /* Vérifier munitions */
    const ammoKey = "mg_" + mgCfg.id;
    if (!tank._mgAmmo) tank._mgAmmo = {};
    if (!tank._mgAmmo[mgCfg.id]) tank._mgAmmo[mgCfg.id] = wp.ammo;
    if (tank._mgAmmo[mgCfg.id] <= 0) {
      HUD.toast("Mitrailleuse a vide");
      return false;
    }

    /* Direction : tourelle pour coaxiale, caisse pour hull */
    let yaw, pitch;
    if (mgCfg.position === "turret") {
      yaw = tank.alphaTurret;
      pitch = tank.gunElevation * Math.PI / 180;
    } else {
      yaw = tank.alphaTank - Math.PI / 2;
      pitch = 0;
    }

    const dir = {
      x: -Math.sin(yaw) * Math.cos(pitch),
      y: -Math.sin(pitch),
      z: Math.cos(yaw) * Math.cos(pitch),
    };
    const len = Math.sqrt(dir.x*dir.x + dir.y*dir.y + dir.z*dir.z);
    dir.x /= len; dir.y /= len; dir.z /= len;

    const origin = {
      x: tank.x,
      y: tank.gz + 1.2,  /* hauteur approximative de la mitrailleuse */
      z: tank.y,
    };

    const v0 = (wp.muzzleVelocity || 780) / 3.6;

    const bullet = {
      x: origin.x, y: origin.y, z: origin.z,
      vx: dir.x * v0, vy: dir.y * v0, vz: dir.z * v0,
      wp: wp,
      life: 0, maxLife: wp.range / v0,
      type: "mg",
      owner: tank,
    };
    
    /* Stocker dans un tableau global pour le rendu */
    if (!window.MGBullets) window.MGBullets = [];
    window.MGBullets.push(bullet);

    tank._mgAmmo[mgCfg.id]--;
    HUD.toast("Mitrailleuse : " + wp.name + " (" + tank._mgAmmo[mgCfg.id] + ")");
    
    /* Son */
    MG.playFireSound(wp);

    return true;
  };

  /* ───── Mise à jour des balles de mitrailleuse ───── */
  MG.update = function (dt) {
    if (!window.MGBullets) return;
    for (let i = window.MGBullets.length - 1; i >= 0; i--) {
      const b = window.MGBullets[i];
      b.life += dt;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.z += b.vz * dt;
      
      /* Gravité légère */
      b.vy -= 9.81 * 0.5 * dt;
      
      /* Collision sol */
      const groundY = typeof groundH === "function" ? groundH(b.x, b.z) : 0;
      if (b.y <= groundY + 0.2) {
        window.MGBullets.splice(i, 1);
        continue;
      }
      
      /* Portée */
      if (b.life > b.maxLife) {
        window.MGBullets.splice(i, 1);
        continue;
      }
      
      /* Collision infanterie / chars légers (dégâts faibles) */
      /* TODO : détecter les soldats et véhicules légers */
    }
  };

  /* ───── Sons ───── */
  MG.playFireSound = function (wp) {
    if (!AT.audioCtx) return;
    try {
      const osc = AT.audioCtx.createOscillator();
      const gain = AT.audioCtx.createGain();
      osc.type = "square";
      osc.frequency.setValueAtTime(400, AT.audioCtx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(200, AT.audioCtx.currentTime + 0.05);
      gain.gain.setValueAtTime(0.25, AT.audioCtx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, AT.audioCtx.currentTime + 0.08);
      osc.connect(gain);
      gain.connect(AT.audioCtx.destination);
      osc.start();
      osc.stop(AT.audioCtx.currentTime + 0.08);
    } catch (e) { }
  };

  return MG;
})();

console.log("[TankArena] infantry-vehicle-mg.js pret");
