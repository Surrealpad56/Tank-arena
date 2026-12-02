/* ==========================================================================
   INFANTRY.JS — Soldat à pied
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

  const MOVE_SPEED = 4.0;
  const SPRINT_SPEED = 7.0;
  const CROUCH_SPEED = 2.0;
  const JUMP_FORCE = 5.5;
  const GRAVITY = 19.6;
  const PLAYER_RADIUS = 0.35;
  const PLAYER_HEIGHT = 1.7;
  const CROUCH_HEIGHT = 1.0;

  let soldier = {
    x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, yaw: 0, pitch: 0,
    onGround: false, crouching: false, sprinting: false, moving: false,
    health: 100, maxHealth: 100, stamina: 100, maxStamina: 100, dead: false, dieTime: 0,
  };

  let soldierMesh = null;
  let cameraPivot = null;
  let worldScene = null, worldCamera = null, worldRenderer = null;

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
      cameraPivot = new THREE.Object3D();
      scene.add(cameraPivot);
    } catch (e) {
      console.warn("[Infantry] Erreur création mesh:", e.message);
      soldierMesh = null;
      cameraPivot = null;
    }
    I.enabled = true;
    console.log("[Infantry] initialisé");
  };

  I.setClass = function (classKey) {
    if (typeof InfantryClasses === "undefined") return false;
    const cls = InfantryClasses.get(classKey);
    if (!cls) return false;
    I.classKey = classKey;
    const nation = "ger";
    const primary = InfantryClasses.getPrimaryForNation(classKey, nation);
    const secondary = InfantryClasses.getSecondaryForNation(nation);
    I.weapons = [];
    if (primary) I.weapons.push({ key: primary.name, ammo: primary.ammo, reserve: primary.ammo * 2, equipped: true, data: primary });
    if (secondary) I.weapons.push({ key: secondary.name, ammo: secondary.ammo, reserve: secondary.ammo * 2, equipped: false, data: secondary });
    I.currentWeapon = I.weapons[0] || null;
    I.grenades = cls.grenades || 0;
    I.health = I.maxHealth = 100;
    I.stamina = I.maxStamina = 100;
    I.dead = false;
    return true;
  };

  I.enterVehicle = function (tank) {
    if (!tank || I.inVehicle || I.dead || tank.destroyed) return false;
    if (soldierMesh) soldierMesh.visible = false;
    if (cameraPivot) cameraPivot.visible = false;
    I.inVehicle = true; I.vehicle = tank;
    HUD.toast("Entré dans le char");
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
    HUD.toast("Sorti du char");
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
    let moveSpeed = MOVE_SPEED;
    if (I.crouching) moveSpeed = CROUCH_SPEED;
    else if (I.sprinting && I.stamina > 0) moveSpeed = SPRINT_SPEED;
    if (I.sprinting) { I.stamina = Math.max(0, I.stamina - dt * 20); if (I.stamina <= 0) I.sprinting = false; }
    else I.stamina = Math.min(I.maxStamina, I.stamina + dt * 10);
    let moveX = 0, moveZ = 0;
    if (input.up) moveZ -= 1; if (input.down) moveZ += 1; if (input.left) moveX -= 1; if (input.right) moveX += 1;
    const moveLen = Math.sqrt(moveX * moveX + moveZ * moveZ);
    if (moveLen > 0) { moveX /= moveLen; moveZ /= moveLen; I.moving = true; } else I.moving = false;
    const yaw = soldier.yaw;
    const dx = (moveX * Math.cos(yaw) + moveZ * Math.sin(yaw)) * moveSpeed * dt;
    const dz = (moveX * Math.sin(yaw) - moveZ * Math.cos(yaw)) * moveSpeed * dt;
    soldier.x += dx; soldier.z += dz;
    if (input.jump && I.onGround && I.stamina > 10) { soldier.vy = JUMP_FORCE; I.onGround = false; I.stamina = Math.max(0, I.stamina - 10); }
    if (!I.onGround) {
      soldier.vy -= GRAVITY * dt; soldier.y += soldier.vy * dt;
      if (soldier.y <= PLAYER_HEIGHT / 2) { soldier.y = PLAYER_HEIGHT / 2; soldier.vy = 0; I.onGround = true; }
    } else {
      soldier.y = PLAYER_HEIGHT / 2;
    }
    soldierMesh.position.set(soldier.x, soldier.y, soldier.z);
    soldierMesh.rotation.y = soldier.yaw;
  };

  I.fire = function () {
    if (!I.enabled || I.dead || I.inVehicle || !I.currentWeapon) return;
    const w = I.currentWeapon;
    if (w.ammo <= 0) { HUD.toast("Chargeur vide"); return; }
    if (w.ammo > 0) w.ammo--;
  };

  I.reload = function () {
    if (!I.enabled || I.dead || I.inVehicle || !I.currentWeapon) return;
    const w = I.currentWeapon;
    if (!w.data || w.ammo >= w.data.ammo || w.reserve <= 0) return;
    const take = Math.min(w.data.ammo - w.ammo, w.reserve);
    w.ammo += take; w.reserve -= take;
    HUD.toast("Rechargement");
  };

  I.switchWeapon = function (index) {
    if (!I.enabled || I.dead || I.inVehicle || !I.weapons[index]) return;
    I.currentWeapon = I.weapons[index];
    I.weapons.forEach((w, i) => w.equipped = (i === index));
    HUD.toast("Arme : " + I.currentWeapon.key);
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
    if (soldierMesh) soldierMesh.visible = false;
    HUD.toast("MORT");
  };
  I.toggleCamera = function () {
    I.viewMode = I.viewMode === "fps" ? "tps" : "fps";
    HUD.toast("Vue : " + I.viewMode.toUpperCase());
  };

  return I;
})();

console.log("[TankArena] infantry.js prêt");
