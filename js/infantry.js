/* ==========================================================================
   INFANTRY.JS — Soldat à pied (animations + CapsuleGeometry fallback)
   ========================================================================== */
console.log("[TankArena] chargement : infantry.js");

const Infantry = (function () {
  "use strict";

  const I = {
    enabled: false,
    active: false,
    soldier: null,
    viewMode: "fps",
    cameraOffset: null,
    cameraAngle: { x: -0.2, y: 0 },
    health: 100,
    maxHealth: 100,
    stamina: 100,
    maxStamina: 100,
    classKey: "rifleman",
    currentWeapon: null,
    weapons: [],
    grenades: 2,
    dead: false,
    inVehicle: false,
    vehicle: null,
    exitPosition: null,
    interactCooldown: 0,
  };

  const MOVE_SPEED = 4.0, SPRINT_SPEED = 7.0, CROUCH_SPEED = 2.0;
  const JUMP_FORCE = 5.5, GRAVITY = 19.6;
  const PLAYER_RADIUS = 0.35, PLAYER_HEIGHT = 1.7;

  let soldier = {
    x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, yaw: 0, pitch: 0,
    onGround: false, crouching: false, sprinting: false, moving: false,
    health: 100, maxHealth: 100, stamina: 100, maxStamina: 100, dead: false, dieTime: 0,
  };

  const anim = {
    t: 0, state: "idle", prev: "idle",
    movePhase: 0, crouchBlend: 0, aimBlend: 0, fireT: 0, dieT: 0,
  };

  let soldierMesh = null, cameraPivot = null, root = null, parts = null;
  let worldScene = null, worldCamera = null, worldRenderer = null;

  function lerp(a, b, t) { return a + (b - a) * t; }
  function clamp01(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }

  I.init = function (scene, camera, renderer) {
    if (!scene || !camera || !renderer) {
      console.warn("[Infantry] DOM/Three.js pas prêt, report");
      setTimeout(() => I.init(scene, camera, renderer), 100);
      return;
    }
    worldScene = scene; worldCamera = camera; worldRenderer = renderer;
    if (typeof THREE !== "undefined" && !I.cameraOffset) I.cameraOffset = new THREE.Vector3(0, 1.2, 0);
    try {
      // CapsuleGeometry depuis Three r125 — fallback cylindre si absent
      let geo;
      if (typeof THREE.CapsuleGeometry === "function") {
        geo = new THREE.CapsuleGeometry(PLAYER_RADIUS, PLAYER_HEIGHT - 2 * PLAYER_RADIUS, 4, 8);
      } else {
        geo = new THREE.CylinderGeometry(PLAYER_RADIUS, PLAYER_RADIUS, PLAYER_HEIGHT, 8);
      }
      const mat = new THREE.MeshStandardMaterial({ color: 0x4a6a5a, roughness: 0.8 });
      soldierMesh = new THREE.Mesh(geo, mat);
      soldierMesh.castShadow = true;
      soldierMesh.receiveShadow = true;
      soldierMesh.frustumCulled = false;
      scene.add(soldierMesh);
      root = soldierMesh;
      parts = null;
      cameraPivot = new THREE.Object3D();
      scene.add(cameraPivot);
    } catch (e) {
      console.warn("[Infantry] Erreur création mesh:", e.message);
      soldierMesh = null; root = null; cameraPivot = null;
    }
    I.enabled = true;
    I.soldier = soldier;
    console.log("[Infantry] initialisé (animations:", !!parts, ")");
  };

  I.setClass = function (classKey, nationArg) {
    if (typeof InfantryClasses !== "undefined" && InfantryClasses.get) {
      const cls = InfantryClasses.get(classKey);
      if (!cls) return false;
      I.classKey = classKey;
      const NMAP = { DE: "ger", SU: "rus", GB: "uk", US: "usa", FR: "uk", IT: "ger", JP: "usa", SE: "ger", CN: "rus", IL: "usa" };
      if (nationArg) I.nation = NMAP[nationArg] || nationArg;
      const nation = I.nation || "ger";
      const primary = InfantryClasses.getPrimaryForNation(classKey, nation);
      const secondary = InfantryClasses.getSecondaryForNation(nation);
      I.weapons = [];
      if (primary) I.weapons.push({ key: primary.name, ammo: primary.ammo, reserve: primary.ammo * 2, equipped: true, data: primary });
      if (secondary) I.weapons.push({ key: secondary.name, ammo: secondary.ammo, reserve: secondary.ammo * 2, equipped: false, data: secondary });
      I.currentWeapon = I.weapons[0] || null;
      I.grenades = cls.grenades || 0;
      I.medkits = cls.medkits || 0;
      I.health = I.maxHealth = 100;
      I.stamina = I.maxStamina = 100;
      I.dead = false;
      anim.dieT = 0;
      console.log("[Infantry] classe :", cls.name, "| arme :", I.currentWeapon ? I.currentWeapon.key : "aucune");
      return true;
    }
    I.classKey = classKey || "rifleman";
    I.weapons = [];
    I.currentWeapon = null;
    I.health = I.maxHealth = 100;
    I.stamina = I.maxStamina = 100;
    I.dead = false;
    anim.dieT = 0;
    return true;
  };

  I.enterVehicle = function (tank, silent) {
    if (!tank || I.inVehicle || I.dead || tank.destroyed) return false;
    if (soldierMesh) soldierMesh.visible = false;
    if (cameraPivot) cameraPivot.visible = false;
    I.inVehicle = true; I.vehicle = tank;
    if (!silent && typeof HUD !== "undefined") HUD.toast("Entré dans le char");
    return true;
  };

  I.exitVehicle = function () {
    if (!I.inVehicle || !I.vehicle) return false;
    const tank = I.vehicle;
    soldier.x = tank.x + 3; soldier.y = tank.y; soldier.z = tank.gz || 0;
    if (soldierMesh) {
      soldierMesh.visible = true;
      soldierMesh.position.set(soldier.x, soldier.z + PLAYER_HEIGHT / 2, soldier.y);
    }
    if (cameraPivot) cameraPivot.visible = true;
    I.inVehicle = false; I.vehicle = null;
    if (typeof HUD !== "undefined") HUD.toast("Sorti du char");
    return true;
  };

  I.repairTank = function (tank, module) {
    if (!I.enabled || I.dead || I.inVehicle) return false;
    if (typeof InfantryRepair !== "undefined") return InfantryRepair.startRepair(tank, module);
    return false;
  };
  I.dropWeapon = function () { if (I.currentWeapon) I.currentWeapon.equipped = false; };
  I.pickupWeapon = function () { if (I.currentWeapon) I.currentWeapon.equipped = true; };

  I.update = function (dt, input) {
    if (!I.enabled || I.dead) return;
    if (I.inVehicle) return;
    if (!soldierMesh) return;

    anim.t += dt;
    if (anim.fireT > 0) anim.fireT = Math.max(0, anim.fireT - dt);

    let moveSpeed = MOVE_SPEED;
    const crouching = !!(input && input.crouch);
    const sprinting = !!(input && input.sprint) && I.stamina > 0;
    if (crouching) moveSpeed = CROUCH_SPEED;
    else if (sprinting) moveSpeed = SPRINT_SPEED;
    I.crouching = crouching;
    I.sprinting = sprinting;

    if (sprinting) { I.stamina = Math.max(0, I.stamina - dt * 20); if (I.stamina <= 0) I.sprinting = false; }
    else I.stamina = Math.min(I.maxStamina, I.stamina + dt * 10);

    let moveX = 0, moveZ = 0;
    if (input) {
      if (input.up) moveZ -= 1; if (input.down) moveZ += 1;
      if (input.left) moveX -= 1; if (input.right) moveX += 1;
    }
    const moveLen = Math.sqrt(moveX * moveX + moveZ * moveZ);
    if (moveLen > 0) { moveX /= moveLen; moveZ /= moveLen; I.moving = true; } else I.moving = false;

    const yaw = soldier.yaw;
    const dx = (moveX * Math.cos(yaw) + moveZ * Math.sin(yaw)) * moveSpeed * dt;
    const dz = (moveX * Math.sin(yaw) - moveZ * Math.cos(yaw)) * moveSpeed * dt;
    soldier.x += dx; soldier.z += dz;

    if (input && input.jump && soldier.onGround && I.stamina > 10) {
      soldier.vy = JUMP_FORCE; soldier.onGround = false; I.stamina = Math.max(0, I.stamina - 10);
    }
    if (!soldier.onGround) {
      soldier.vy -= GRAVITY * dt; soldier.y += soldier.vy * dt;
      if (soldier.y <= PLAYER_HEIGHT / 2) { soldier.y = PLAYER_HEIGHT / 2; soldier.vy = 0; soldier.onGround = true; }
    } else {
      soldier.y = PLAYER_HEIGHT / 2;
    }

    anim.crouchBlend = lerp(anim.crouchBlend, crouching ? 1 : 0, clamp01(dt * 8));
    let state = "idle";
    if (I.dead || anim.dieT > 0) state = "die";
    else if (anim.fireT > 0) state = "fire";
    else if (I.moving) state = sprinting ? "run" : "walk";
    if (state !== anim.state) {
      anim.prev = anim.state;
      anim.state = state;
      if (state !== "fire") anim.t = 0;
    }
    const speed = I.moving ? (sprinting ? 2.2 : 1.2) : 0;
    if (speed > 0) anim.movePhase += dt * speed;
    else anim.movePhase = lerp(anim.movePhase, Math.round(anim.movePhase / Math.PI) * Math.PI, clamp01(dt * 6));

    if (I.dead || anim.dieT > 0) {
      anim.dieT = clamp01(anim.dieT + dt * 1.2);
    }

    soldierMesh.position.set(soldier.x, soldier.y, soldier.z);
    soldierMesh.rotation.y = soldier.yaw;
    if (I.moving && !I.dead) {
      const swing = Math.sin(anim.movePhase) * 0.03;
      soldierMesh.position.y += Math.abs(swing);
    }
  };

  I.fire = function () {
    if (!I.enabled || I.dead || I.inVehicle || !I.currentWeapon) return;
    const w = I.currentWeapon;
    if (w.ammo <= 0) { if (typeof HUD !== "undefined") HUD.toast("Chargeur vide"); return; }
    if (w.ammo > 0) w.ammo--;
    anim.fireT = 0.25;
  };

  I.reload = function () {
    if (!I.enabled || I.dead || I.inVehicle || !I.currentWeapon) return;
    const w = I.currentWeapon;
    if (!w.data || w.ammo >= w.data.ammo || w.reserve <= 0) return;
    const take = Math.min(w.data.ammo - w.ammo, w.reserve);
    w.ammo += take; w.reserve -= take;
    if (typeof HUD !== "undefined") HUD.toast("Rechargement");
  };

  I.switchWeapon = function (index) {
    if (!I.enabled || I.dead || I.inVehicle || !I.weapons[index]) return;
    I.currentWeapon = I.weapons[index];
    I.weapons.forEach((w, i) => w.equipped = (i === index));
    if (typeof HUD !== "undefined") HUD.toast("Arme : " + I.currentWeapon.key);
  };

  I.getHealth = () => I.health;
  I.getMaxHealth = () => I.maxHealth;
  I.getStamina = () => I.stamina;
  I.isDead = () => I.dead;
  I.isInVehicle = () => I.inVehicle;
  I.getClass = () => I.classKey;
  I.getCurrentWeapon = () => I.currentWeapon;

  I.takeDamage = function (amount) {
    if (I.dead) return;
    I.health = Math.max(0, I.health - amount);
    if (I.health <= 0) I.die();
  };
  I.die = function () {
    I.dead = true;
    anim.dieT = 0.01;
    if (soldierMesh) soldierMesh.visible = false;
    if (typeof HUD !== "undefined") HUD.toast("MORT");
  };
  I.toggleCamera = function () {
    I.viewMode = I.viewMode === "fps" ? "tps" : "fps";
    if (typeof HUD !== "undefined") HUD.toast("Vue : " + I.viewMode.toUpperCase());
  };

  return I;
})();

console.log("[TankArena] infantry.js pret (animations procedurale)");
