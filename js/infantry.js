/* ==========================================================================
   INFANTRY.JS — Soldat à pied : déplacements, caméras FPS/TPS, santé,
   armes, munitions, classes, interaction véhicule (sortie/entrée),
   réparation. Chargé après shared-data.js, historical-equipment.js,
   arena-controls.js et arena-hud.js.
   ========================================================================== */
console.log("[TankArena] chargement : infantry.js");

const Infantry = (function () {
  "use strict";

  const I = {
    enabled: false,
    active: false,
    soldier: null,
    viewMode: "fps",
    cameraOffset: new THREE.Vector3(0, 1.2, 0),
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
    try {
      // CapsuleGeometry n'existe que depuis Three r125 — fallback cylindre si absent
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
    console.log("[Infantry] classe :", cls.name, "| arme :", I.currentWeapon ? I.currentWeapon.key : "aucune");
    return true;
  };

  I.enterVehicle = function (tank) {
    if (!tank || I.inVehicle || I.dead || tank.destroyed) return false;
    const crew = tank.modules && tank.modules.crew;
    let freeRole = null;
    for (const role of ["commander", "gunner", "loader", "driver", "radio"]) {
      if (crew && crew[role] === false) { freeRole = role; break; }
    }
    if (freeRole === null) return false;
    I.dropWeapon();
    if (soldierMesh) soldierMesh.visible = false;
    if (cameraPivot) cameraPivot.visible = false;
    I.inVehicle = true; I.vehicle = tank; I.exitPosition = null;
    if (crew) crew[freeRole] = true;
    HUD.toast("Entré dans le char · " + (tank._tankKey || "char"));
    return true;
  };

  I.exitVehicle = function () {
    if (!I.inVehicle || !I.vehicle) return false;
    const tank = I.vehicle;
    const P = tank.profile || {};
    const W = P.W || 2;
    const angle = tank.alphaTank - Math.PI / 2;
    const offsetDist = W + 1;
    const ex = tank.x + Math.sin(angle) * offsetDist;
    const ey = tank.y - Math.cos(angle) * offsetDist;
    const m = P.x || 2;
    if (!obstacleBlocksPoint(ex, ey, m)) I.exitPosition = { x: ex, y: ey };
    else {
      const ex2 = tank.x - Math.sin(angle) * offsetDist;
      const ey2 = tank.y + Math.cos(angle) * offsetDist;
      if (!obstacleBlocksPoint(ex2, ey2, m)) I.exitPosition = { x: ex2, y: ey2 };
      else { HUD.toast("Aucun emplacement pour sortir"); return false; }
    }
    const crew = tank.modules && tank.modules.crew;
    if (crew) for (const role of ["commander", "gunner", "loader", "driver", "radio"]) {
      if (crew[role] === true) { crew[role] = false; break; }
    }
    I.pickupWeapon();
    soldier.x = I.exitPosition.x; soldier.y = I.exitPosition.y; soldier.z = tank.gz || 0;
    if (soldierMesh) {
      soldierMesh.visible = true;
      soldierMesh.position.set(soldier.x, soldier.z + PLAYER_HEIGHT / 2, soldier.y);
    }
    if (cameraPivot) cameraPivot.visible = true;
    I.inVehicle = false; I.vehicle = null; I.exitPosition = null;
    HUD.toast("Sorti du char");
    return true;
  };

  I.repairTank = function (tank, module) {
    if (!I.enabled || I.dead || I.inVehicle) return false;
    return InfantryRepair.startRepair(tank, module);
  };
  I.equipMortar = function () { if (!I.enabled || I.dead || I.inVehicle) return false; return InfantryMortar.equip(true); };
  I.unequipMortar = function () { if (!I.enabled || I.dead || I.inVehicle) return false; return InfantryMortar.equip(false); };
  I.deployMortar = function () { if (!I.enabled || I.dead || I.inVehicle) return false; return InfantryMortar.deploy(); };
  I.fireMortar = function () { if (!I.enabled || I.dead || I.inVehicle) return false; return InfantryMortar.fire(); };
  I.switchMortarShell = function () { if (!I.enabled || I.dead || I.inVehicle) return false; InfantryMortar.switchShell(); };
  I.dropWeapon = function () { if (I.currentWeapon) I.currentWeapon.equipped = false; };
  I.pickupWeapon = function () { if (I.currentWeapon) I.currentWeapon.equipped = true; };

  I.update = function (dt, input) {
    if (!I.enabled || I.dead) return;
    if (I.inVehicle) {
      if (I.vehicle && I.vehicle.view && soldierMesh) {
        soldierMesh.position.copy(I.vehicle.view.root.position);
        soldierMesh.rotation.copy(I.vehicle.view.root.rotation);
        soldierMesh.position.y += 1.5;
      }
      return;
    }
    if (!soldierMesh) return;
    let moveSpeed = MOVE_SPEED;
    if (I.crouching) moveSpeed = CROUCH_SPEED;
    else if (I.sprinting && I.stamina > 0) moveSpeed = SPRINT_SPEED;
    if (I.sprinting) { I.stamina = Math.max(0, I.stamina - dt * 20); if (I.stamina <= 0) I.sprinting = false; }
    else I.stamina = Math.min(I.maxStamina, I.stamina + dt * 10);
    const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(new THREE.Quaternion().setFromEuler(new THREE.Euler(0, soldier.yaw, 0, 'YXZ')));
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(new THREE.Quaternion().setFromEuler(new THREE.Euler(0, soldier.yaw, 0, 'YXZ')));
    forward.y = 0; right.y = 0; forward.normalize(); right.normalize();
    let moveX = 0, moveZ = 0;
    if (input.up) moveZ -= 1; if (input.down) moveZ += 1; if (input.left) moveX -= 1; if (input.right) moveX += 1;
    const moveLen = Math.sqrt(moveX * moveX + moveZ * moveZ);
    if (moveLen > 0) { moveX /= moveLen; moveZ /= moveLen; I.moving = true; } else I.moving = false;
    const dx = (moveX * right.x + moveZ * forward.x) * moveSpeed * dt;
    const dz = (moveX * right.z + moveZ * forward.z) * moveSpeed * dt;
    const nx = soldier.x + dx, nz = soldier.z + dz;
    if (!obstacleBlocksPoint(nx, nz, PLAYER_RADIUS)) { soldier.x = nx; soldier.z = nz; }
    if (input.jump && I.onGround && I.stamina > 10) { soldier.vy = JUMP_FORCE; I.onGround = false; I.stamina = Math.max(0, I.stamina - 10); }
    if (!I.onGround) {
      soldier.vy -= GRAVITY * dt; soldier.y += soldier.vy * dt;
      const terrainY2 = typeof groundH === "function" ? groundH(soldier.x, soldier.z) : 0;
      if (soldier.y <= terrainY2 + PLAYER_HEIGHT / 2) { soldier.y = terrainY2 + PLAYER_HEIGHT / 2; soldier.vy = 0; I.onGround = true; }
    } else {
      soldier.y = (typeof groundH === "function" ? groundH(soldier.x, soldier.z) : 0) + PLAYER_HEIGHT / 2;
    }
    soldierMesh.position.set(soldier.x, soldier.y, soldier.z);
    soldierMesh.rotation.y = soldier.yaw;
    if (cameraPivot) { cameraPivot.position.set(soldier.x, soldier.y + 0.8, soldier.z); cameraPivot.rotation.set(I.cameraAngle.x, I.cameraAngle.y, 0); }
    if (typeof InfantryRepair !== "undefined") InfantryRepair.update(dt);
    if (typeof InfantryMortar !== "undefined") InfantryMortar.update(dt);
  };

  I.fire = function () {
    if (!I.enabled || I.dead || I.inVehicle || !I.currentWeapon) return;
    const w = I.currentWeapon;
    if (w.ammo <= 0) { HUD.toast("Chargeur vide · R pour recharger"); return; }
    const wpData = (typeof HistoricalEquipment !== "undefined") && (HistoricalEquipment.SMALL_ARMS[w.key] || HistoricalEquipment.ANTI_TANK_WEAPONS[w.key]);
    if (wpData && wpData.category === "at" && typeof InfantryAT !== "undefined") InfantryAT.fire(I.soldier, w.key);
    else if (typeof InfantryWeapons !== "undefined") InfantryWeapons.fire(I.soldier, w.key);
    if (w.ammo > 0) w.ammo--;
  };

  I.reload = function () {
    if (!I.enabled || I.dead || I.inVehicle || !I.currentWeapon) return;
    const w = I.currentWeapon;
    if (!w.data || w.ammo >= w.data.ammo || w.reserve <= 0) return;
    const take = Math.min(w.data.ammo - w.ammo, w.reserve);
    w.ammo += take; w.reserve -= take;
    HUD.toast("Rechargement : " + w.key);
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

  I.takeDamage = function (amount, source) {
    if (I.dead) return;
    I.health = Math.max(0, I.health - amount);
    HUD.toast("Blessé · -" + amount + " PV");
    if (I.health <= 0) I.die();
  };
  I.die = function () {
    I.dead = true;
    if (soldierMesh) soldierMesh.visible = false;
    HUD.toast("MORT · Choisir réapparition");
  };
  I.toggleCamera = function () {
    I.viewMode = I.viewMode === "fps" ? "tps" : "fps";
    HUD.toast("Vue : " + I.viewMode.toUpperCase());
  };

  return I;
})();

console.log("[TankArena] infantry.js prêt");
