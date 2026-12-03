/* ==========================================================================
   INFANTRY-ANTI-TANK.JS — Armes antichars portatives (FRONTMARK Phase 3)
   Bazooka, Panzerfaust, Panzerschreck, PTRD, PTRS, PIAT.
   Correctifs v2 : suppression blocs dupliqués et reference W.
   ========================================================================== */
console.log("[TankArena] chargement : infantry-anti-tank.js");

const InfantryAT = (function () {
  "use strict";

  const AT = {
    enabled: false,
    rockets: [],
    trails: [],
    impacts: [],
    audioCtx: null,
  };

  const GRAVITY = 9.81;
  const ROCKET_DROP = 0.3;

  AT.init = function () {
    AT.enabled = true;
    try {
      AT.audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    } catch (e) {
      AT.audioCtx = null;
    }
    console.log("[InfantryAT] initialisé");
  };

  AT.fire = function (soldier, weaponKey) {
    if (!AT.enabled || !soldier) return false;
    const wp = HistoricalEquipment.getAntiTank(weaponKey);
    if (!wp) return false;
    const w = Infantry.currentWeapon;
    if (!w || w.key !== weaponKey || w.ammo <= 0) {
      HUD.toast("Pas de munition antichar");
      return false;
    }
    const origin = { x: soldier.x, y: soldier.y + 1.55, z: soldier.z };
    const dir = {
      x: -Math.sin(soldier.yaw) * Math.cos(soldier.pitch),
      y: -Math.sin(soldier.pitch),
      z: Math.cos(soldier.yaw) * Math.cos(soldier.pitch),
    };
    const len = Math.sqrt(dir.x * dir.x + dir.y * dir.y + dir.z * dir.z) || 1;
    dir.x /= len; dir.y /= len; dir.z /= len;
    const v0 = (wp.muzzleVelocity || 100) / 3.6;
    const rocket = {
      x: origin.x, y: origin.y, z: origin.z,
      vx: dir.x * v0, vy: dir.y * v0, vz: dir.z * v0,
      wp: wp, life: 0, maxLife: (wp.range || 200) / Math.max(1, v0),
      tracer: true, owner: soldier, traveled: 0,
    };
    AT.rockets.push(rocket);
    AT.playFireSound(wp);
    if (w) w.ammo = Math.max(0, w.ammo - 1);
    return true;
  };

  AT.update = function (dt) {
    if (!AT.enabled) return;
    for (let i = AT.rockets.length - 1; i >= 0; i--) {
      const r = AT.rockets[i];
      r.life += dt;
      r.traveled += Math.sqrt(r.vx * r.vx + r.vy * r.vy + r.vz * r.vz) * dt;
      r.vy -= GRAVITY * ROCKET_DROP * dt;
      r.x += r.vx * dt; r.y += r.vy * dt; r.z += r.vz * dt;
      if (Math.floor(r.life * 30) % 2 === 0) AT.trails.push({ x: r.x, y: r.y, z: r.z, life: 0.3 });
      const groundY = typeof groundH === "function" ? groundH(r.x, r.z) : 0;
      if (r.y <= groundY + 0.3) { AT.spawnImpact(r.x, r.y, r.z, "ground"); AT.rockets.splice(i, 1); continue; }
      if (r.life > r.maxLife) { AT.rockets.splice(i, 1); continue; }
      const hit = AT.checkTankHit(r);
      if (hit) {
        AT.applyDamage(hit.tank, hit.point, r);
        AT.spawnImpact(hit.point.x, hit.point.y, hit.point.z, "hit");
        AT.rockets.splice(i, 1);
      }
    }
    for (let i = AT.trails.length - 1; i >= 0; i--) {
      AT.trails[i].life -= dt;
      if (AT.trails[i].life <= 0) AT.trails.splice(i, 1);
    }
    for (let i = AT.impacts.length - 1; i >= 0; i--) {
      AT.impacts[i].life -= dt;
      if (AT.impacts[i].life <= 0) {
        if (AT.impacts[i].mesh && typeof World !== "undefined" && World.S && World.S.scene) World.S.scene.remove(AT.impacts[i].mesh);
        AT.impacts.splice(i, 1);
      }
    }
  };

  AT.checkTankHit = function (rocket) {
    if (typeof items === "undefined") return null;
    for (const it of items) {
      if (!(it instanceof Tank) || it.destroyed) continue;
      if (typeof Infantry !== "undefined" && it === Infantry.vehicle) continue;
      const dist = Math.hypot(rocket.x - it.x, rocket.z - it.y);
      if (dist < 3.0) return { tank: it, point: { x: it.x, y: it.gz || 0, z: it.y } };
    }
    return null;
  };

  AT.applyDamage = function (tank, point, rocket) {
    const wp = rocket.wp;
    if (!tank.int || !tank.int.mods) return;
    const angleRel = Math.abs(wrapAngle(Math.atan2(tank.y - rocket.z, tank.x - rocket.x) - tank.alphaTank));
    const angleDeg = angleRel * 180 / Math.PI;
    let zone = "avant";
    if (angleDeg > 135 || angleDeg < -135) zone = "arrière";
    else if (angleDeg > 45 || angleDeg < -45) zone = "flanc";
    const penetrationEffective = wp.penetration * Math.max(0.3, Math.cos(angleRel));
    let armorThickness = 50;
    if (tank.armor) {
      if (zone === "avant") armorThickness = (tank.armor.hullFront && tank.armor.hullFront.thickness) || 50;
      else if (zone === "arrière") armorThickness = (tank.armor.hullRear && tank.armor.hullRear.thickness) || 30;
      else armorThickness = (tank.armor.hullSide && tank.armor.hullSide.thickness) || 40;
    }
    let result = "ricochet", damage = 0;
    if (penetrationEffective > armorThickness) {
      result = "pen";
      const over = (penetrationEffective - armorThickness) / armorThickness;
      damage = Math.min(1.0, 0.3 + over * 0.7);
    } else if (penetrationEffective > armorThickness * 0.6) {
      result = "spall"; damage = 0.15;
    }
    const mods = tank.int.mods.filter(m => m.present && m.hp > 0 && m.hp < 0.999);
    if (mods.length > 0 && result !== "ricochet") {
      const target = mods[Math.floor(Math.random() * mods.length)];
      const hpLoss = damage * (target.vuln || 1);
      target.hp = Math.max(0, target.hp - hpLoss);
      if (typeof Dmg !== "undefined") Dmg.sync(tank);
      HUD.toast("Impact " + zone + " · " + target.label + " -" + Math.round(hpLoss * 100) + "%");
      if (target.hp <= 0 && target.kind === "crew") {
        const alive = tank.int.mods.filter(m => m.kind === "crew" && m.hp > 0).length;
        if (alive <= 1) { tank._destroyTank(); HUD.toast("Équipage éliminé · Char détruit"); }
      }
    } else if (result === "ricochet") HUD.toast("Ricochet " + zone + " · blindage non percé");
    else if (result === "spall") HUD.toast("Éclats " + zone + " · dégât léger");
  };

  AT.spawnImpact = function (x, y, z, type) {
    if (typeof THREE === "undefined" || typeof World === "undefined" || !World.S || !World.S.scene) return;
    const color = type === "ground" ? 0x8a6d3b : 0xff6600;
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(0.25, 8, 8), new THREE.MeshBasicMaterial({ color }));
    mesh.position.set(x, y + 0.3, z);
    World.S.scene.add(mesh);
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
      osc.connect(gain); gain.connect(AT.audioCtx.destination);
      osc.start(); osc.stop(AT.audioCtx.currentTime + 0.2);
    } catch (e) { }
  };

  AT.getRockets = () => AT.rockets;
  AT.getTrails = () => AT.trails;
  AT.getImpacts = () => AT.impacts;
  return AT;
})();

console.log("[TankArena] infantry-anti-tank.js prêt");
