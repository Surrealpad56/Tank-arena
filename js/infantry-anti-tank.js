/* ==========================================================================
   INFANTRY-ANTI-TANK.JS — Armes antichars portatives (FRONTMARK Phase 3)
   Bazooka, Panzerfaust, Panzerschreck, PTRD, PTRS, PIAT.
   
   Règles du cahier des charges :
   - Arme spécialisée : pas aussi efficace contre l'infanterie
   - Dégâts dépendent de l'épaisseur, l'inclinaison, la zone touchée
   - Pas de destruction automatique à chaque impact
   - Un char lourd (Tiger) ne doit pas être détruit par un tir frontal d'arme légère
   ========================================================================== */
console.log("[TankArena] chargement : infantry-anti-tank.js");

const InfantryAT = (function () {
  "use strict";

  const AT = {
    enabled: false,
    rockets: [],      // roquettes en vol
    trails: [],       // traînées de roquette
    impacts: [],      // impacts sur véhicules
    audioCtx: null,
  };

  /* ───── Constantes ───── */
  const GRAVITY = 9.81;
  const PX = 18;               // px/m
  const TICK_RATE = 60;
  const ROCKET_SPEED = 110;    // m/s (roquette lente par rapport à un obus de char)
  const ROCKET_DROP = 0.3;     // chute de la roquette (facteur multiplicateur sur gravity)

  /* ───── Initialisation ───── */
  AT.init = function () {
    AT.enabled = true;
    try {
      AT.audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    } catch (e) {
      AT.audioCtx = null;
    }
    console.log("[InfantryAT] initialisé");
  };

  /* ───── Tir d'une arme antichar ───── */
  AT.fire = function (soldier, weaponKey) {
    if (!AT.enabled || !soldier) return false;
    const wp = HistoricalEquipment.getAntiTank(weaponKey);
    if (!wp) return false;

    /* Vérifier les munitions */
    const w = Infantry.currentWeapon;
    if (!w || w.key !== weaponKey || w.ammo <= 0) {
      HUD.toast("Pas de munition antichar");
      return false;
    }

    /* Position et direction (visée FPS/TPS) */
    const origin = {
      x: soldier.x,
      y: soldier.y + 1.55,   // hauteur épaule
      z: soldier.z,
    };
    const dir = {
      x: -Math.sin(soldier.yaw) * Math.cos(soldier.pitch),
      y: -Math.sin(soldier.pitch),
      z: Math.cos(soldier.yaw) * Math.cos(soldier.pitch),
    };
    const len = Math.sqrt(dir.x*dir.x + dir.y*dir.y + dir.z*dir.z);
    dir.x /= len; dir.y /= len; dir.z /= len;

    const v0 = (wp.muzzleVelocity || 100) / 3.6; // km/h -> m/s

    const rocket = {
      x: origin.x, y: origin.y, z: origin.z,
      vx: dir.x * v0, vy: dir.y * v0, vz: dir.z * v0,
      wp: wp,
      life: 0, maxLife: wp.range / v0,
      tracer: true,
      owner: soldier,
      traveled: 0,
    };
    AT.rockets.push(rocket);

    AT.spawnRocketTrail(origin, dir);

    /* Son */
    AT.playFireSound(wp);

    /* Munitions */
    if (w) w.ammo = Math.max(0, w.ammo - 1);

    console.log("[InfantryAT] tir :", wp.name);
    return true;
  };

  /* ───── Mise à jour des roquettes ───── */
  AT.update = function (dt) {
    if (!AT.enabled) return;

    for (let i = AT.rockets.length - 1; i >= 0; i--) {
      const r = AT.rockets[i];
      r.life += dt;
      r.traveled += Math.sqrt(r.vx*r.vx + r.vy*r.vy + r.vz*r.vz) * dt;

      /* Physique : roquette avec chute */
      r.vy -= GRAVITY * ROCKET_DROP * dt;
      r.x += r.vx * dt;
      r.y += r.vy * dt;
      r.z += r.vz * dt;

      /* Tracé */
      if (Math.floor(r.life * 30) % 2 === 0) {
        AT.trails.push({ x: r.x, y: r.y, z: r.z, life: 0.3 });
      }

      /* Collision sol */
      const groundY = typeof groundH === "function" ? groundH(r.x, r.z) : 0;
      if (r.y <= groundY + 0.3) {
        AT.spawnImpact(r.x, r.y, r.z, "ground");
        AT.rockets.splice(i, 1);
        continue;
      }

      /* Portée max */
      if (r.life > r.maxLife) {
        AT.rockets.splice(i, 1);
        continue;
      }

      /* Détection collision avec les chars */
      const hit = AT.checkTankHit(r);
      if (hit) {
        AT.applyDamage(hit.tank, hit.point, r);
        AT.spawnImpact(hit.point.x, hit.point.y, hit.point.z, "hit");
        AT.rockets.splice(i, 1);
        continue;
      }
    }

    /* Nettoyer trails et impacts */
    for (let i = AT.trails.length - 1; i >= 0; i--) {
      AT.trails[i].life -= dt;
      if (AT.trails[i].life <= 0) AT.trails.splice(i, 1);
    }
    for (let i = AT.impacts.length - 1; i >= 0; i--) {
      AT.impacts[i].life -= dt;
      if (AT.impacts[i].life <= 0) {
        if (AT.impacts[i].mesh && worldScene) worldScene.remove(AT.impacts[i].mesh);
        AT.impacts.splice(i, 1);
      }
    }
  };

  /* ───── Détection collision char ───── */
  AT.checkTankHit = function (rocket) {
    if (!World || !World.S || !World.S.scene) return null;

    for (const it of items) {
      if (!(it instanceof Tank) || it.destroyed) continue;
      /* Ne pas toucher son propre char si on est dedans (sauf si on en est sorti) */
      if (it === Infantry.vehicle) continue;

      const dist = Math.hypot(r.x - it.x, r.z - it.y);
      if (dist < 3.0) { /* rayon de collision approximatif du char */
        /* Point d'impact approximatif (centre du char pour simplifier) */
        const point = { x: it.x, y: it.gz || 0, z: it.y };
        return { tank: it, point: point };
      }
    }
    return null;
  };

  /* ───── Application des dégâts sur le char ───── */
  AT.applyDamage = function (tank, point, rocket) {
    const wp = rocket.wp;
    if (!tank.int || !tank.int.mods) return;

    /* Calcul de l'angle d'impact (simplifié : angle entre trajectoire et normale du blindage) */
    /* Ici on utilise l'angle du char par rapport à la roquette comme approximation */
    const angleRel = Math.abs(wrapAngle(Math.atan2(tank.y - rocket.z, tank.x - rocket.x) - tank.alphaTank));
    const angleDeg = angleRel * 180 / Math.PI;

    /* Déterminer la zone touchée */
    let zone = "avant";
    if (angleDeg > 135 || angleDeg < -135) zone = "arrière";
    else if (angleDeg > 45 || angleDeg < -45) zone = "flanc";

    /* Calcul de la pénétration effective simplifiée */
    /* penEffective = penetration * cos(angle) - épaisseur effective */
    const angleRad = angleRel;
    const cosAngle = Math.cos(angleRad);
    const penetrationEffective = wp.penetration * Math.max(0.3, cosAngle);

    /* Récupérer l'épaisseur du blindage selon la zone */
    let armorThickness = 50; /* défaut */
    if (tank.armor) {
      if (zone === "avant") armorThickness = tank.armor.hullFront?.thickness || 50;
      else if (zone === "arrière") armorThickness = tank.armor.hullRear?.thickness || 30;
      else armorThickness = tank.armor.hullSide?.thickness || 40;
    }

    /* Résultat de l'impact */
    let result = "ricochet";
    let damage = 0;

    if (penetrationEffective > armorThickness) {
      result = "pen";
      /* Dégâts proportionnels à la surpénétration */
      const over = (penetrationEffective - armorThickness) / armorThickness;
      damage = Math.min(1.0, 0.3 + over * 0.7); /* 30% à 100% des dégâts */
    } else if (penetrationEffective > armorThickness * 0.6) {
      result = "spall"; /* éclats */
      damage = 0.15;
    }

    /* Appliquer les dégâts à un module aléatoire ou au char */
    const mods = tank.int.mods.filter(m => m.present && m.hp > 0 && m.hp < 0.999);
    if (mods.length > 0 && result !== "ricochet") {
      const target = mods[Math.floor(Math.random() * mods.length)];
      const hpLoss = damage * (target.vuln || 1);
      target.hp = Math.max(0, target.hp - hpLoss);
      Dmg.sync(tank);

      HUD.toast(`Impact ${zone} · ${target.label} -${Math.round(hpLoss*100)}%`);

      /* Vérifier destruction */
      if (target.hp <= 0 && target.kind === "crew") {
        const alive = tank.int.mods.filter(m => m.kind === "crew" && m.hp > 0).length;
        if (alive <= 1) {
          tank._destroyTank();
          HUD.toast("Équipage éliminé · Char détruit");
        }
      }
    } else if (result === "ricochet") {
      HUD.toast(`Ricochet ${zone} · blindage non percé`);
    } else if (result === "spall") {
      HUD.toast(`Éclats ${zone} · dégât léger`);
    }

    console.log(`[InfantryAT] ${zone} · pen=${penetrationEffective.toFixed(0)} armor=${armorThickness} result=${result}`);
  };

  /* ───── Effets visuels ───── */
  AT.spawnRocketTrail = function (origin, dir) {
    /* La traînée est gérée dans update() par points */
  };

  W.spawnImpact = function (x, y, z, type) { /* placeholder si appelé depuis ailleurs */ };

  AT.spawnImpact = function (x, y, z, type) {
    if (!World.S.scene) return;
    const color = type === "ground" ? 0x8a6d3b : 0xff6600;
    const geo = new THREE.SphereGeometry(0.25, 8, 8);
    const mat = new THREE.MeshBasicMaterial({ color });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, y + 0.3, z);
    World.S.scene.add(mesh);
    AT.impacts.push({ mesh, life: 1.5 });
  };

  /* ───── Application des dégâts sur le char ───── */
  AT.applyDamage = function (tank, point, rocket) {
    const wp = rocket.wp;
    if (!tank.int || !tank.int.mods) return;

    /* Calcul de l'angle d'impact (simplifié : angle entre trajectoire et normale du blindage) */
    /* Ici on utilise l'angle du char par rapport à la roquette comme approximation */
    const angleRel = Math.abs(wrapAngle(Math.atan2(tank.y - rocket.z, tank.x - rocket.x) - tank.alphaTank));
    const angleDeg = angleRel * 180 / Math.PI;

    /* Déterminer la zone touchée */
    let zone = "avant";
    if (angleDeg > 135 || angleDeg < -135) zone = "arrière";
    else if (angleDeg > 45 || angleDeg < -45) zone = "flanc";

    /* Calcul de la pénétration effective simplifiée */
    /* penEffective = penetration * cos(angle) - épaisseur effective */
    const angleRad = angleRel;
    const cosAngle = Math.cos(angleRad);
    const penetrationEffective = wp.penetration * Math.max(0.3, cosAngle);

    /* Récupérer l'épaisseur du blindage selon la zone */
    let armorThickness = 50; /* défaut */
    if (tank.armor) {
      if (zone === "avant") armorThickness = tank.armor.hullFront?.thickness || 50;
      else if (zone === "arrière") armorThickness = tank.armor.hullRear?.thickness || 30;
      else armorThickness = tank.armor.hullSide?.thickness || 40;
    }

    /* Résultat de l'impact */
    let result = "ricochet";
    let damage = 0;

    if (penetrationEffective > armorThickness) {
      result = "pen";
      /* Dégâts proportionnels à la surpénétration */
      const over = (penetrationEffective - armorThickness) / armorThickness;
      damage = Math.min(1.0, 0.3 + over * 0.7); /* 30% à 100% des dégâts */
    } else if (penetrationEffective > armorThickness * 0.6) {
      result = "spall"; /* éclats */
      damage = 0.15;
    }

    /* Appliquer les dégâts à un module aléatoire ou au char */
    const mods = tank.int.mods.filter(m => m.present && m.hp > 0 && m.hp < 0.999);
    if (mods.length > 0 && result !== "ricochet") {
      const target = mods[Math.floor(Math.random() * mods.length)];
      const hpLoss = damage * (target.vuln || 1);
      target.hp = Math.max(0, target.hp - hpLoss);
      Dmg.sync(tank);

      HUD.toast(`Impact ${zone} · ${target.label} -${Math.round(hpLoss*100)}%`);

      /* Vérifier destruction */
      if (target.hp <= 0 && target.kind === "crew") {
        const alive = tank.int.mods.filter(m => m.kind === "crew" && m.hp > 0).length;
        if (alive <= 1) {
          tank._destroyTank();
          HUD.toast("Équipage éliminé · Char détruit");
        }
      }
    } else if (result === "ricochet") {
      HUD.toast(`Ricochet ${zone} · blindage non percé`);
    } else if (result === "spall") {
      HUD.toast(`Éclats ${zone} · dégât léger`);
    }

    console.log(`[InfantryAT] ${zone} · pen=${penetrationEffective.toFixed(0)} armor=${armorThickness} result=${result}`);
  };

  /* ───── Effets visuels ───── */
  AT.spawnRocketTrail = function (origin, dir) {
    /* La traînée est gérée dans update() par points */
  };

  W.spawnImpact = function (x, y, z, type) { /* placeholder si appelé depuis ailleurs */ };

  AT.spawnImpact = function (x, y, z, type) {
    if (!worldScene) return;
    const color = type === "ground" ? 0x8a6d3b : 0xff6600;
    const geo = new THREE.SphereGeometry(0.25, 8, 8);
    const mat = new THREE.MeshBasicMaterial({ color });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, y + 0.3, z);
    worldScene.add(mesh);
    AT.impacts.push({ mesh, life: 1.5 });
  };

  AT.playFireSound = function (wp) {
    if (!AT.audioCtx) return;
    try {
      const osc = AT.audioCtx.createOscillator();
      const gain = AT.audioCtx.createGain();
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(60, AT.audioCtx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(120, AT.audioCtx.currentTime + 0.05);
      gain.gain.setValueAtTime(0.4, AT.audioCtx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, AT.audioCtx.currentTime + 0.2);
      osc.connect(gain);
      gain.connect(AT.audioCtx.destination);
      osc.start();
      osc.stop(AT.audioCtx.currentTime + 0.2);
    } catch (e) { }
  };

  /* ───── Accès ───── */
  AT.getRockets = () => AT.rockets;
  AT.getTrails = () => AT.trails;
  AT.getImpacts = () => AT.impacts;

  return AT;
})();

console.log("[TankArena] infantry-anti-tank.js prêt");
