/* ==========================================================================
   INFANTRY-MORTARS.JS — Mortiers portatifs (FRONTMARK Phase 5)
   
   Règles du cahier des charges :
   - Arme de soutien indirect, pas un lanceur antichar individuel
   - Transportable, mobilité réduite
   - S'arrête pour préparer le tir
   - Règle l'élévation et la direction
   - Tire selon une trajectoire en cloche
   - Recharge manuelle
   - Munitions : explosives, fumigènes, éclairantes
   - Moins précis qu'un canon de char
   - Effets de suppression, possibilité de déloger soldats
   - Dégâts limités sur chars lourds
   - Munitions limitées et rechargement long
   ========================================================================== */
console.log("[TankArena] chargement : infantry-mortars.js");

const InfantryMortar = (function () {
  "use strict";

  const M = {
    enabled: false,
    equipped: false,         // le mortier est équipé ?
    deployed: false,         // déployé (posé au sol) ?
    ammo: 6,                 // munitions restantes
    maxAmmo: 6,
    reloadTime: 8,           // secondes de rechargement complet
    reloadTimer: 0,
    aimAngle: 0,             // élévation (radians, 0 = horizontal, PI/2 = vertical)
    aimDir: 0,               // direction (yaw)
    minAngle: 45 * Math.PI / 180,   // 45° minimum
    maxAngle: 85 * Math.PI / 180,   // 85° maximum
    shellTypes: ["he", "smoke", "flare"],
    currentShell: "he",
    lastShot: 0,             // temps du dernier tir
    reloadBetweenShots: 3,   // secondes entre deux tirs
  };

  /* ───── Données des mortiers ───── */
  const MORTAR_DATA = {
    "usa_m2":      { name: "M2 60mm",  caliber: "60mm", dmg: 60,  range: 500,  weight: 18.5 },
    "ger_grw34":   { name: "GrW 34 50mm", caliber: "50mm", dmg: 45, range: 400, weight: 12.5 },
    "rus_rm38":    { name: "RM-38 50mm", caliber: "50mm", dmg: 45, range: 400, weight: 11.5 },
    "uk_2inch":    { name: "2-inch Mortar", caliber: "51mm", dmg: 40, range: 350, weight: 8.8 },
  };

  /* ───── Initialisation ───── */
  M.init = function () {
    M.enabled = true;
    M.ammo = M.maxAmmo;
    M.currentShell = "he";
    console.log("[InfantryMortar] initialisé");
  };

  /* ───── Équiper / dééquiper le mortier ───── */
  M.equip = function (equip) {
    if (!M.enabled) return false;
    M.equipped = equip;
    M.deployed = false;
    HUD.toast(equip ? "Mortier équipé" : "Mortier rangé");
    updateMortarHUD();
    return true;
  };

  /* ───── Déployer / replier le mortier ───── */
  M.deploy = function () {
    if (!M.enabled || !M.equipped || Infantry.dead || Infantry.inVehicle) return false;
    M.deployed = !M.deployed;
    if (M.deployed) {
      M.aimDir = Infantry.soldier.yaw;
      M.aimAngle = M.minAngle;
      HUD.toast("Mortier déployé · Visez avec la souris · Tirez avec clic gauche");
    } else {
      HUD.toast("Mortier replié");
    }
    updateMortarHUD();
    return M.deployed;
  };

  /* ───── Viser (appelé chaque frame depuis le contrôle de la souris) ───── */
  M.aim = function (yaw, pitch) {
    if (!M.deployed) return;
    M.aimDir = yaw;
    /* Clamp l'angle d'élévation entre min et max */
    M.aimAngle = Math.max(M.minAngle, Math.min(M.maxAngle, pitch + Math.PI / 2));
    updateMortarHUD();
  };

  /* ───── Changer le type de munition ───── */
  M.switchShell = function () {
    if (!M.enabled || !M.equipped) return;
    const idx = M.shellTypes.indexOf(M.currentShell);
    const next = (idx + 1) % M.shellTypes.length;
    M.currentShell = M.shellTypes[next];
    const names = { he: "Explosif", smoke: "Fumigène", flare: "Éclairante" };
    HUD.toast("Munition : " + names[M.currentShell]);
    updateMortarHUD();
  };

  /* ───── Tir ───── */
  M.fire = function () {
    if (!M.enabled || !M.deployed || Infantry.dead || Infantry.inVehicle) return false;
    if (M.ammo <= 0) {
      HUD.toast("Plus de munitions");
      return false;
    }
    const now = performance.now();
    if (now - M.lastShot < M.reloadBetweenShots * 1000) {
      HUD.toast("En recharge...");
      return false;
    }

    const wp = MORTAR_DATA["rus_rm38"]; /* mortier par défaut, à affiner par nation */
    const v0 = 80; /* m/s vitesse initiale */
    const g = 9.81;

    /* Position de départ (devant le soldat) */
    const origin = {
      x: Infantry.soldier.x - Math.sin(M.aimDir) * 2,
      y: Infantry.soldier.y + 1.2,
      z: Infantry.soldier.z + Math.cos(M.aimDir) * 2,
    };

    /* Direction de tir avec élévation */
    const dir = {
      x: -Math.sin(M.aimDir) * Math.cos(M.aimAngle),
      y: Math.sin(M.aimAngle),
      z: Math.cos(M.aimDir) * Math.cos(M.aimAngle),
    };
    const len = Math.sqrt(dir.x*dir.x + dir.y*dir.y + dir.z*dir.z);
    dir.x /= len; dir.y /= len; dir.z /= len;

    const shell = {
      x: origin.x, y: origin.y, z: origin.z,
      vx: dir.x * v0, vy: dir.y * v0, vz: dir.z * v0,
      type: M.currentShell,
      life: 0, maxLife: 15,
      owner: Infantry.soldier,
    };

    if (!window.MortarShells) window.MortarShells = [];
    window.MortarShells.push(shell);

    M.ammo--;
    M.lastShot = now;
    HUD.toast("Tir mortier : " + M.currentShell + " (" + M.ammo + ")");
    updateMortarHUD();

    /* Son */
    M.playFireSound();

    return true;
  };

  /* ───── Rechargement ───── */
  M.reload = function () {
    if (!M.enabled || M.ammo >= M.maxAmmo) return false;
    M.reloadTimer = M.reloadTime;
    HUD.toast("Rechargement mortier...");
    return true;
  };

  /* ───── Mise à jour des obus en vol ───── */
  M.update = function (dt) {
    if (!M.enabled || !window.MortarShells) return;

    /* Rechargement */
    if (M.reloadTimer > 0) {
      M.reloadTimer -= dt;
      if (M.reloadTimer <= 0) {
        M.ammo = Math.min(M.maxAmmo, M.ammo + 1);
        M.reloadTimer = 0;
        HUD.toast("Mortier rechargé");
        updateMortarHUD();
      }
    }

    for (let i = window.MortarShells.length - 1; i >= 0; i--) {
      const s = window.MortarShells[i];
      s.life += dt;

      /* Physique balistique */
      s.vy -= 9.81 * dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.z += s.vz * dt;

      /* Collision sol */
      const groundY = typeof groundH === "function" ? groundH(s.x, s.z) : 0;
      if (s.y <= groundY + 0.5) {
        M.spawnImpact(s.x, s.y, s.z, s.type);
        window.MortarShells.splice(i, 1);
        continue;
      }

      /* Portée max */
      if (s.life > s.maxLife) {
        window.MortarShells.splice(i, 1);
        continue;
      }
    }
  };

  /* ───── Effets d'impact ───── */
  M.spawnImpact = function (x, y, z, type) {
    if (!World.S.scene) return;
    let color, radius;
    if (type === "smoke") { color = 0x8a8a8a; radius = 1.5; }
    else if (type === "flare") { color = 0xffaa00; radius = 1.0; }
    else { color = 0xff4400; radius = 2.0; }

    const geo = new THREE.SphereGeometry(radius, 8, 8);
    const mat = new THREE.MeshBasicMaterial({ color });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, y + radius, z);
    World.S.scene.add(mesh);

    /* Supprimer après un délai */
    setTimeout(() => {
      if (mesh.parent) World.S.scene.remove(mesh);
    }, type === "smoke" ? 15000 : type === "flare" ? 30000 : 5000);

    /* Dégâts aux chars à proximité (dégâts limités) */
    if (type === "he") {
      for (const it of items) {
        if (!(it instanceof Tank) || it.destroyed) continue;
        const dist = Math.hypot(it.x - x, it.y - z);
        if (dist < 6) {
          /* Dégâts limités : seulement modules exposés, pas de destruction directe */
          const mods = it.int && it.int.mods ? it.int.mods : [];
          const exposed = mods.filter(m => m.kind === "engine" || m.kind === "trackL" || m.kind === "trackRight" || m.kind === "vision");
          const target = exposed[Math.floor(Math.random() * exposed.length)];
          if (target && target.hp > 0) {
            target.hp = Math.max(0, target.hp - 0.2);
            Dmg.sync(it);
          }
        }
      }
    }
  };

  M.playFireSound = function () {
    /* TODO : son de mortier */
  };

  /* ───── Accès ───── */
  M.isDeployed = function () { return M.deployed; };
  M.getAmmo = function () { return M.ammo; };
  M.getShellType = function () { return M.currentShell; };
  M.getAngle = function () { return M.aimAngle * 180 / Math.PI; };

  return M;
})();

console.log("[TankArena] infantry-mortars.js prêt");
