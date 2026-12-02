/* ==========================================================================
   INFANTRY.JS — Soldat à pied + animations procédurales
   (idle, marche, course, accroupi, visee, tir, saut, mort)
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
    animState: "idle",
    aiming: false,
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
    onGround: true, crouching: false, sprinting: false, moving: false,
    health: 100, maxHealth: 100, stamina: 100, maxStamina: 100, dead: false, dieTime: 0,
  };

  let root = null;
  let parts = null;
  let soldierMesh = null;
  let cameraPivot = null;
  let worldScene = null, worldCamera = null, worldRenderer = null;

  let anim = {
    state: "idle",
    prev: "idle",
    t: 0,
    fireT: 0,
    dieT: 0,
    aimBlend: 0,
    crouchBlend: 0,
    movePhase: 0,
  };

  function boxMesh(w, h, d, color, yOffset) {
    const geo = new THREE.BoxGeometry(w, h, d);
    const mat = new THREE.MeshStandardMaterial({ color: color, roughness: 0.75, metalness: 0.15 });
    const m = new THREE.Mesh(geo, mat);
    m.castShadow = true;
    m.receiveShadow = true;
    m.position.y = yOffset || 0;
    return m;
  }

  function buildSoldierRig() {
    const g = new THREE.Group();
    g.name = "soldierRig";

    const torso = boxMesh(0.42, 0.55, 0.28, 0x3d5c4a, 0.95);
    g.add(torso);

    const head = boxMesh(0.28, 0.28, 0.28, 0xc4a882, 1.38);
    const helmet = boxMesh(0.32, 0.14, 0.34, 0x2f4a38, 0.12);
    head.add(helmet);
    g.add(head);

    const lArm = new THREE.Group();
    lArm.position.set(-0.28, 1.15, 0);
    const lArmMesh = boxMesh(0.12, 0.48, 0.12, 0x3d5c4a, -0.22);
    lArm.add(lArmMesh);
    g.add(lArm);

    const rArm = new THREE.Group();
    rArm.position.set(0.28, 1.15, 0);
    const rArmMesh = boxMesh(0.12, 0.48, 0.12, 0x3d5c4a, -0.22);
    rArm.add(rArmMesh);
    const gun = boxMesh(0.08, 0.08, 0.55, 0x222222, -0.45);
    gun.position.z = 0.18;
    rArm.add(gun);
    g.add(rArm);

    const lLeg = new THREE.Group();
    lLeg.position.set(-0.12, 0.68, 0);
    const lLegMesh = boxMesh(0.14, 0.68, 0.16, 0x2a3d32, -0.34);
    lLeg.add(lLegMesh);
    g.add(lLeg);

    const rLeg = new THREE.Group();
    rLeg.position.set(0.12, 0.68, 0);
    const rLegMesh = boxMesh(0.14, 0.68, 0.16, 0x2a3d32, -0.34);
    rLeg.add(rLegMesh);
    g.add(rLeg);

    parts = { torso, head, lArm, rArm, lLeg, rLeg, gun, lArmMesh, rArmMesh, lLegMesh, rLegMesh };
    return g;
  }

  function clamp01(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }
  function lerp(a, b, t) { return a + (b - a) * t; }

  function updateAnimation(dt, input) {
    if (!parts || !root) return;

    anim.t += dt;
    const moving = !!(input && (input.up || input.down || input.left || input.right));
    const sprinting = !!(input && input.sprint && moving && I.stamina > 0);
    const crouching = !!(input && input.crouch) || soldier.crouching;
    const jumping = !soldier.onGround;
    const aiming = I.aiming;

    anim.crouchBlend = lerp(anim.crouchBlend, crouching ? 1 : 0, clamp01(dt * 8));
    anim.aimBlend = lerp(anim.aimBlend, aiming ? 1 : 0, clamp01(dt * 10));

    let state = "idle";
    if (I.dead || anim.dieT > 0) state = "die";
    else if (jumping) state = "jump";
    else if (anim.fireT > 0) state = "fire";
    else if (aiming) state = "aim";
    else if (sprinting) state = "run";
    else if (moving && crouching) state = "crouch-walk";
    else if (moving) state = "walk";
    else if (crouching) state = "crouch";

    if (state !== anim.state) {
      anim.prev = anim.state;
      anim.state = state;
      if (state !== "fire") anim.t = 0;
    }
    I.animState = state;

    const speed = sprinting ? 10 : moving ? 6 : 0;
    if (speed > 0) anim.movePhase += dt * speed;
    else anim.movePhase = lerp(anim.movePhase, Math.round(anim.movePhase / Math.PI) * Math.PI, clamp01(dt * 6));

    const swing = Math.sin(anim.movePhase);
    const swing2 = Math.sin(anim.movePhase + Math.PI);

    const T = parts.torso, H = parts.head;
    const LA = parts.lArm, RA = parts.rArm;
    const LL = parts.lLeg, RL = parts.rLeg;

    const crouchY = lerp(0, -0.35, anim.crouchBlend);
    root.position.y = soldier.y + crouchY;

    if (state === "die") {
      anim.dieT = clamp01(anim.dieT + dt * 1.2);
      const d = anim.dieT;
      root.rotation.x = lerp(0, Math.PI / 2, d * d);
      root.position.y = lerp(soldier.y, soldier.y - 0.2, d);
      LA.rotation.set(lerp(0, -0.4, d), 0, lerp(0, 0.5, d));
      RA.rotation.set(lerp(0, -0.3, d), 0, lerp(0, -0.6, d));
      LL.rotation.set(lerp(0, 0.2, d), 0, 0);
      RL.rotation.set(lerp(0, -0.15, d), 0, 0);
      T.rotation.x = lerp(0, 0.2, d);
      return;
    } else {
      root.rotation.x = lerp(root.rotation.x, 0, clamp01(dt * 8));
    }

    if (state === "jump") {
      LL.rotation.x = -0.4;
      RL.rotation.x = -0.5;
      LA.rotation.x = -0.6;
      RA.rotation.x = -0.5;
      T.rotation.x = 0.1;
    } else if (state === "run") {
      LL.rotation.x = swing * 0.7;
      RL.rotation.x = swing2 * 0.7;
      LA.rotation.x = swing2 * 0.55;
      RA.rotation.x = swing * 0.55;
      T.rotation.x = 0.12;
      T.rotation.z = swing * 0.05;
    } else if (state === "walk" || state === "crouch-walk") {
      const amp = state === "crouch-walk" ? 0.35 : 0.5;
      LL.rotation.x = swing * amp;
      RL.rotation.x = swing2 * amp;
      LA.rotation.x = swing2 * (amp * 0.7);
      RA.rotation.x = swing * (amp * 0.7);
      T.rotation.x = state === "crouch-walk" ? 0.2 : 0.05;
      T.rotation.z = swing * 0.03;
    } else if (state === "crouch") {
      LL.rotation.x = -0.9;
      RL.rotation.x = -0.9;
      LA.rotation.x = -0.2;
      RA.rotation.x = -0.2;
      T.rotation.x = 0.25;
      T.rotation.z = 0;
    } else {
      const breathe = Math.sin(anim.t * 2) * 0.02;
      LL.rotation.x = lerp(LL.rotation.x, 0.05, clamp01(dt * 6));
      RL.rotation.x = lerp(RL.rotation.x, -0.05, clamp01(dt * 6));
      LA.rotation.x = lerp(LA.rotation.x, 0.1 + breathe, clamp01(dt * 6));
      RA.rotation.x = lerp(RA.rotation.x, -0.1 - breathe, clamp01(dt * 6));
      T.rotation.x = breathe;
      T.rotation.z = 0;
    }

    if (anim.aimBlend > 0.01 || anim.fireT > 0) {
      const a = anim.aimBlend;
      RA.rotation.x = lerp(RA.rotation.x, -1.2, a);
      RA.rotation.y = lerp(RA.rotation.y, 0.15, a);
      RA.rotation.z = lerp(RA.rotation.z, 0.1, a);
      LA.rotation.x = lerp(LA.rotation.x, -1.0, a);
      LA.rotation.y = lerp(LA.rotation.y, -0.25, a);
      T.rotation.x = lerp(T.rotation.x, 0.15, a);
      H.rotation.x = lerp(H.rotation.x, -0.1, a);

      if (anim.fireT > 0) {
        anim.fireT = Math.max(0, anim.fireT - dt);
        const kick = Math.sin(clamp01(1 - anim.fireT / 0.18) * Math.PI) * 0.35;
        RA.rotation.x -= kick;
        T.rotation.x += kick * 0.25;
        H.rotation.x -= kick * 0.15;
      }
    } else {
      RA.rotation.y = lerp(RA.rotation.y, 0, clamp01(dt * 8));
      RA.rotation.z = lerp(RA.rotation.z, 0, clamp01(dt * 8));
      LA.rotation.y = lerp(LA.rotation.y, 0, clamp01(dt * 8));
      H.rotation.x = lerp(H.rotation.x, 0, clamp01(dt * 6));
    }

    root.rotation.y = soldier.yaw;
  }

  I.init = function (scene, camera, renderer) {
    if (!scene || !camera || !renderer) {
      console.warn("[Infantry] DOM/Three.js pas pret, report");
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
      console.warn("[Infantry] Erreur creation mesh:", e.message);
      try {
        let geo;
        if (typeof THREE.CapsuleGeometry === "function") {
          geo = new THREE.CapsuleGeometry(PLAYER_RADIUS, PLAYER_HEIGHT - 2 * PLAYER_RADIUS, 4, 8);
        } else {
          geo = new THREE.CylinderGeometry(PLAYER_RADIUS, PLAYER_RADIUS, PLAYER_HEIGHT, 8);
        }
        const mat = new THREE.MeshStandardMaterial({ color: 0x4a6a5a, roughness: 0.8 });
        soldierMesh = new THREE.Mesh(geo, mat);
        soldierMesh.castShadow = true;
        scene.add(soldierMesh);
        root = soldierMesh;
        parts = null;
      } catch (e2) {
        soldierMesh = null; root = null;
      }
    }
    I.enabled = true;
    console.log("[Infantry] initialise (animations:", !!parts, ")");
  };

  I.setClass = function (classKey) {
    I.classKey = classKey || "rifleman";
    I.weapons = [];
    I.currentWeapon = null;
    I.health = I.maxHealth = 100;
    I.stamina = I.maxStamina = 100;
    I.dead = false;
    anim.dieT = 0;
    return true;
  };

  I.enterVehicle = function (tank) {
    if (!tank || I.inVehicle || I.dead || tank.destroyed) return false;
    I.inVehicle = true; I.vehicle = tank;
    HUD.toast("Entré dans le char");
    return true;
  };

  I.exitVehicle = function () {
    if (!I.inVehicle || !I.vehicle) return false;
    const tank = I.vehicle;
    soldier.x = tank.x + 3; soldier.z = tank.y || 0; soldier.y = PLAYER_HEIGHT / 2;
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

    let moveSpeed = MOVE_SPEED;
    if (soldier.crouching) moveSpeed = CROUCH_SPEED;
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

    root.position.set(soldier.x, soldier.y, soldier.z);
    root.rotation.y = soldier.yaw;

    updateAnimation(dt, input);

    if (cameraPivot) {
      cameraPivot.position.set(soldier.x, soldier.y + 0.8, soldier.z);
    }

    I.soldier = soldier;
  };

  I.fire = function () {
    if (!I.enabled || I.dead || I.inVehicle || !I.currentWeapon) return;
    const w = I.currentWeapon;
    if (w.ammo <= 0) { HUD.toast("Chargeur vide"); return; }
    if (w.ammo > 0) w.ammo--;
    anim.fireT = 0.18;
    I.aiming = true;
  };

  I.setAim = function (on) {
    I.aiming = !!on;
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
  I.getAnimState = () => anim.state;

  I.takeDamage = function (amount) {
    if (I.dead) return;
    I.health = Math.max(0, I.health - amount);
    if (parts && parts.torso) parts.torso.rotation.z += (Math.random() - 0.5) * 0.2;
    if (I.health <= 0) I.die();
  };

  I.die = function () {
    if (I.dead) return;
    I.dead = true;
    if (soldierMesh) soldierMesh.visible = false;
    HUD.toast("MORT");
  };

  I.respawn = function (x, z) {
    I.dead = false;
    soldier.dead = false;
    I.health = I.maxHealth;
    anim.dieT = 0;
    anim.state = "idle";
    soldier.x = x || 0; soldier.z = z || 0; soldier.y = PLAYER_HEIGHT / 2;
    soldier.vy = 0; soldier.onGround = true;
    if (root) {
      root.visible = true;
      root.rotation.x = 0;
      root.position.set(soldier.x, soldier.y, soldier.z);
    }
  };

  I.toggleCamera = function () {
    I.viewMode = I.viewMode === "fps" ? "tps" : "fps";
    HUD.toast("Vue : " + I.viewMode.toUpperCase());
  };

  return I;
})();

console.log("[TankArena] infantry.js pret (animations procedurale)");
