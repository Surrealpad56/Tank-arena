/* ==========================================================================
   INFANTRY-WEAPONS.JS — Armes individuelles : projectiles, raycast, impacts,
   sons. Chargé après infantry.js.
   ========================================================================== */
console.log("[TankArena] chargement : infantry-weapons.js");

const InfantryWeapons = (function () {
  "use strict";

  const W = {
    enabled: false,
    projectiles: [],      // projectiles en vol
    muzzleFlashes: [],    // flashs de bouche
    impacts: [],          // impacts sur le terrain
    audioCtx: null,
  };

  /* ───── Constantes balistiques ───── */
  const GRAVITY = 9.81;          // m/s²
  const PX = 18;                 // px/m (à harmoniser avec le reste du jeu)
  const TICK_RATE = 60;

  /* ───── Initialisation ───── */
  W.init = function () {
    W.enabled = true;
    try {
      W.audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    } catch (e) {
      W.audioCtx = null;
    }
    console.log("[InfantryWeapons] initialisé");
  };

  /* ───── Tir d'une arme individuelle ───── */
  W.fire = function (soldier, weaponKey) {
    if (!W.enabled || !soldier) return false;
    const wp = InfantryWeapons.getWeaponData(weaponKey);
    if (!wp) return false;

    /* Position et direction du canon (vue FPS) */
    const origin = {
      x: soldier.x,
      y: soldier.y + 1.6,   // hauteur des yeux/épaule
      z: soldier.z,
    };
    const dir = {
      x: -Math.sin(soldier.yaw) * Math.cos(soldier.pitch),
      y: -Math.sin(soldier.pitch),
      z: Math.cos(soldier.yaw) * Math.cos(soldier.pitch),
    };
    const len = Math.sqrt(dir.x*dir.x + dir.y*dir.y + dir.z*dir.z);
    dir.x /= len; dir.y /= len; dir.z /= len;

    /* Vitesse initiale */
    const v0 = (wp.muzzleVelocity || 780) / 3.6;  // km/h → m/s

    /* Créer le projectile */
    const proj = {
      x: origin.x, y: origin.y, z: origin.z,
      vx: dir.x * v0, vy: dir.y * v0, vz: dir.z * v0,
      wp: wp,
      life: 0, maxLife: wp.range / v0,   // secondes de vol max
      tracer: true,
      owner: soldier,
    };
    W.projectiles.push(proj);

    /* Flash de bouche */
    W.spawnMuzzleFlash(origin, dir);

    /* Son de tir */
    W.playFireSound(wp);

    /* Décompter les munitions */
    const w = Infantry.currentWeapon;
    if (w) w.ammo = Math.max(0, w.ammo - 1);

    console.log("[InfantryWeapons] tir :", wp.name);
    return true;
  };

  /* ───── Mise à jour des projectiles (appelée chaque tick) ───── */
  W.update = function (dt) {
    if (!W.enabled) return;

    for (let i = W.projectiles.length - 1; i >= 0; i--) {
      const p = W.projectiles[i];
      p.life += dt;

      /* Physique balistique simple */
      p.vy -= GRAVITY * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;

      /* Vérifier la collision avec le sol */
      const groundY = typeof groundH === "function" ? groundH(p.x, p.z) : 0;
      if (p.y <= groundY + 0.5) {
        W.spawnImpact(p.x, p.y, p.z, "ground");
        W.projectiles.splice(i, 1);
        continue;
      }

      /* Vérifier la portée max */
      if (p.life > p.maxLife) {
        W.projectiles.splice(i, 1);
        continue;
      }

      /* Détection collision avec les chars */
      if (typeof World !== "undefined" && World.S && World.S.scene) {
        for (const it of items) {
          if (!(it instanceof Tank) || it.destroyed) continue;
          const dist = Math.hypot(p.x - it.x, p.z - it.y);
          if (dist < 2.0) {
            /* Impact sur le char : appliquer des dégâts à un module aléatoire */
            const mods = it.int && it.int.mods ? it.int.mods : [];
            const damageable = mods.filter(m => m.present && m.hp > 0 && m.hp < 0.999);
            if (damageable.length > 0) {
              const target = damageable[Math.floor(Math.random() * damageable.length)];
              target.hp = Math.max(0, target.hp - 0.3);
              Dmg.sync(it);
              W.spawnImpact(p.x, p.y, p.z, "hit");
              HUD.toast("Impact sur " + (target.label || "module"));
            } else {
              W.spawnImpact(p.x, p.y, p.z, "hit");
            }
            W.projectiles.splice(i, 1);
            continue;
          }
        }
      }
    }

    /* Mise à jour des flashs et impacts visuels */
    for (let i = W.muzzleFlashes.length - 1; i >= 0; i--) {
      const f = W.muzzleFlashes[i];
      f.life -= dt;
      if (f.life <= 0) {
        if (f.mesh && worldScene) worldScene.remove(f.mesh);
        W.muzzleFlashes.splice(i, 1);
      }
    }
    for (let i = W.impacts.length - 1; i >= 0; i--) {
      const imp = W.impacts[i];
      imp.life -= dt;
      if (imp.life <= 0) {
        if (imp.mesh && worldScene) worldScene.remove(imp.mesh);
        W.impacts.splice(i, 1);
      }
    }

    /* Limiter le nombre d'objets visuels (optimisation performance) */
    if (typeof InfantryOpt !== "undefined" && InfantryOpt.enabled) {
      W.projectiles = InfantryOpt.limitProjectiles(W.projectiles);
      W.muzzleFlashes = InfantryOpt.limitTrails(W.muzzleFlashes);
      W.impacts = InfantryOpt.limitImpacts(W.impacts);
    }
  };

  /* ───── Effets visuels ───── */
  W.spawnMuzzleFlash = function (origin, dir) {
    if (!worldScene) return;
    const geo = new THREE.SphereGeometry(0.15, 8, 8);
    const mat = new THREE.MeshBasicMaterial({ color: 0xffaa00 });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(origin.x, origin.y, origin.z);
    worldScene.add(mesh);
    W.muzzleFlashes.push({ mesh, life: 0.1 });
  };

  W.spawnImpact = function (x, y, z, type) {
    if (!worldScene) return;
    const color = type === "ground" ? 0x8a6d3b : 0xffaa00;
    const geo = new THREE.SphereGeometry(0.1, 6, 6);
    const mat = new THREE.MeshBasicMaterial({ color });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, y + 0.1, z);
    worldScene.add(mesh);
    W.impacts.push({ mesh, life: 2.0 });
  };

  /* ───── Sons ───── */
  W.playFireSound = function (wp) {
    if (!W.audioCtx) return;
    try {
      const osc = W.audioCtx.createOscillator();
      const gain = W.audioCtx.createGain();
      osc.type = "square";
      osc.frequency.setValueAtTime(150, W.audioCtx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(60, W.audioCtx.currentTime + 0.1);
      gain.gain.setValueAtTime(0.3, W.audioCtx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, W.audioCtx.currentTime + 0.1);
      osc.connect(gain);
      gain.connect(W.audioCtx.destination);
      osc.start();
      osc.stop(W.audioCtx.currentTime + 0.1);
    } catch (e) { }
  };

  /* ───── Accès aux données d'arme ───── */
  W.getWeaponData = function (key) {
    if (!key) return null;
    /* Chercher dans les armes individuelles */
    const sm = HistoricalEquipment.SMALL_ARMS[key];
    if (sm) return sm;
    /* Chercher dans les armes antichars */
    const at = HistoricalEquipment.ANTI_TANK_WEAPONS[key];
    if (at) return at;
    return null;
  };

  W.getProjectiles = () => W.projectiles;
  W.getMuzzleFlashes = () => W.muzzleFlashes;
  W.getImpacts = () => W.impacts;

  return W;
})();

console.log("[TankArena] infantry-weapons.js prêt");
