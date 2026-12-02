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
    active: false,               // un fantassin est-il contrôlé ?
    soldier: null,               // référence au soldat local
    viewMode: "fps",             // "fps" ou "tps"
    cameraOffset: new THREE.Vector3(0, 1.2, 0),   // offset caméra TPS
    cameraAngle: { x: -0.2, y: 0 },               // pitch, yaw TPS
    health: 100,
    maxHealth: 100,
    stamina: 100,
    maxStamina: 100,
    classKey: "rifleman",
    currentWeapon: null,
    weapons: [],                 // { key, ammo, reserve, equipped }
    grenades: 2,
    dead: false,
    inVehicle: false,
    vehicle: null,               // référence au Tank occupé
    exitPosition: null,          // position de sortie calculée
    interactCooldown: 0,
  };

  /* ───── Constantes de déplacement ───── */
  const MOVE_SPEED = 4.0;        // m/s marche
  const SPRINT_SPEED = 7.0;      // m/s course
  const CROUCH_SPEED = 2.0;      // m/s accroupi
  const JUMP_FORCE = 5.5;        // m/s saut
  const GRAVITY = 19.6;          // m/s²
  const PLAYER_RADIUS = 0.35;    // m
  const PLAYER_HEIGHT = 1.7;     // m
  const CROUCH_HEIGHT = 1.0;     // m

  /* ───── État du soldat ───── */
  let soldier = {
    x: 0, y: 0, z: 0,
    vx: 0, vy: 0, vz: 0,
    yaw: 0, pitch: 0,
    onGround: false,
    crouching: false,
    sprinting: false,
    moving: false,
    health: 100,
    maxHealth: 100,
    stamina: 100,
    maxStamina: 100,
    dead: false,
    dieTime: 0,
  };

  /* ───── Objet Three.js pour le soldat (placeholder) ───── */
  let soldierMesh = null;
  let cameraPivot = null;

  /* ───── Références au monde ───── */
  let worldScene = null;
  let worldCamera = null;
  let worldRenderer = null;

  /* ───── Initialisation ───── */
  /* ───── Initialisation ───── */
  I.init = function (scene, camera, renderer) {
    if (!scene || !camera || !renderer) {
      console.warn("[Infantry] DOM/Three.js pas prêt, report");
      setTimeout(() => I.init(scene, camera, renderer), 100);
      return;
    }

    worldScene = scene;
    worldCamera = camera;
    worldRenderer = renderer;

    /* Créer le soldat (placeholder capsule pour l'instant) */
    try {
      const geo = new THREE.CapsuleGeometry(PLAYER_RADIUS, PLAYER_HEIGHT - 2 * PLAYER_RADIUS, 4, 8);
      const mat = new THREE.MeshStandardMaterial({ color: 0x4a6a5a, roughness: 0.8 });
      soldierMesh = new THREE.Mesh(geo, mat);
      soldierMesh.castShadow = true;
      soldierMesh.receiveShadow = true;
      soldierMesh.frustumCulled = false;
      scene.add(soldierMesh);

      /* Pivot de caméra TPS */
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

  /* ───── Choisir une classe d'infanterie ───── */
  I.setClass = function (classKey) {
    const cls = InfantryClasses.get(classKey);
    if (!cls) return false;
    I.classKey = classKey;

    /* Déterminer la nation du joueur (par défaut allemande) */
    const nation = "ger"; /* à affiner selon le joueur connecté */

    /* Arme principale selon la classe et la nation */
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

  /* ───── Entrer dans un véhicule ───── */
  I.enterVehicle = function (tank) {
    if (!tank || I.inVehicle || I.dead) return false;
    if (tank.destroyed) return false;

    /* Vérifier qu'il y a une place d'équipage libre */
    const crew = tank.modules && tank.modules.crew;
    let freeRole = null;
    for (const role of ["commander", "gunner", "loader", "driver", "radio"]) {
      if (crew && crew[role] === false) { freeRole = role; break; }
    }
    if (freeRole === null) return false; /* pas de place */

    /* Sortir de l'arme actuelle */
    I.dropWeapon();

    /* Positionner le soldat à l'intérieur du char (masqué) */
    soldierMesh.visible = false;
    cameraPivot.visible = false;

    I.inVehicle = true;
    I.vehicle = tank;
    I.exitPosition = null;
    I.active = false;

    /* Marquer le rôle d'équipage comme occupé */
    if (crew) crew[freeRole] = true;

    console.log("[Infantry] entré dans le char :", tank._tankKey, "rôle :", freeRole);
    HUD.toast("Entré dans le char · " + (tank._tankKey || "char"));
    return true;
  };

  /* ───── Sortir d'un véhicule ───── */
  I.exitVehicle = function () {
    if (!I.inVehicle || !I.vehicle) return false;
    const tank = I.vehicle;
    const P = tank.profile || {};
    const W = P.W || 2;
    const L = P.L || 5;

    /* Calculer une position de sortie libre à côté du char */
    const angle = tank.alphaTank - Math.PI / 2;
    const offsetDist = W + 1;
    const ex = tank.x + Math.sin(angle) * offsetDist;
    const ey = tank.y - Math.cos(angle) * offsetDist;

    /* Vérifier que la position n'est pas dans un obstacle */
    const m = P.x || 2;
    if (!obstacleBlocksPoint(ex, ey, m)) {
      I.exitPosition = { x: ex, y: ey };
    } else {
      /* Essayer l'autre côté */
      const ex2 = tank.x - Math.sin(angle) * offsetDist;
      const ey2 = tank.y + Math.cos(angle) * offsetDist;
      if (!obstacleBlocksPoint(ex2, ey2, m)) {
        I.exitPosition = { x: ex2, y: ey2 };
      } else {
        I.exitPosition = null; /* pas de place pour sortir */
        HUD.toast("Aucun emplacement pour sortir");
        return false;
      }
    }

    /* Libérer le rôle d'équipage */
    const crew = tank.modules && tank.modules.crew;
    if (crew) {
      for (const role of ["commander", "gunner", "loader", "driver", "radio"]) {
        if (crew[role] === true) { crew[role] = false; break; }
      }
    }

    /* Reprendre l'arme */
    I.pickupWeapon();

    /* Replacer le soldat */
    soldier.x = I.exitPosition.x;
    soldier.y = I.exitPosition.y;
    soldier.z = tank.gz || 0;
    soldierMesh.visible = true;
    cameraPivot.visible = true;
    soldierMesh.position.set(soldier.x, soldier.z + PLAYER_HEIGHT / 2, soldier.y);

    I.inVehicle = false;
    I.active = true;
    I.vehicle = null;
    I.exitPosition = null;

    console.log("[Infantry] sorti du char :", tank._tankKey);
    HUD.toast("Sorti du char");
    return true;
  };

  /* ───── Réparation de véhicule ───── */
  I.repairTank = function (tank, module) {
    if (!I.enabled || I.dead || I.inVehicle) return false;
    return InfantryRepair.startRepair(tank, module);
  };

  /* ───── Mortier ───── */
  I.equipMortar = function () {
    if (!I.enabled || I.dead || I.inVehicle) return false;
    return InfantryMortar.equip(true);
  };

  I.unequipMortar = function () {
    if (!I.enabled || I.dead || I.inVehicle) return false;
    return InfantryMortar.equip(false);
  };

  I.deployMortar = function () {
    if (!I.enabled || I.dead || I.inVehicle) return false;
    return InfantryMortar.deploy();
  };

  I.fireMortar = function () {
    if (!I.enabled || I.dead || I.inVehicle) return false;
    return InfantryMortar.fire();
  };

  I.switchMortarShell = function () {
    if (!I.enabled || I.dead || I.inVehicle) return false;
    InfantryMortar.switchShell();
  };


  I.dropWeapon = function () {
    /* L'arme est rangée, pas supprimée */
    if (I.currentWeapon) I.currentWeapon.equipped = false;
  };

  I.pickupWeapon = function () {
    if (I.currentWeapon) I.currentWeapon.equipped = true;
  };

  /* ───── Mouvement du soldat ───── */
  I.update = function (dt, input) {
    if (!I.enabled || !I.active || I.dead) return;

    /* Si dans un véhicule, le soldat est passif */
    if (I.inVehicle) {
      if (I.vehicle && I.vehicle.view) {
        soldierMesh.position.copy(I.vehicle.view.root.position);
        soldierMesh.rotation.copy(I.vehicle.view.root.rotation);
        soldierMesh.position.y += 1.5;
      }
      return;
    }

    /* Vitesse de déplacement */
    let moveSpeed = MOVE_SPEED;
    if (I.crouching) moveSpeed = CROUCH_SPEED;
    else if (I.sprinting && I.stamina > 0) moveSpeed = SPRINT_SPEED;

    /* Gestion de la endurance */
    if (I.sprinting) {
      I.stamina = Math.max(0, I.stamina - dt * 20);
      if (I.stamina <= 0) I.sprinting = false;
    } else {
      I.stamina = Math.min(I.maxStamina, I.stamina + dt * 10);
    }

    /* Direction de déplacement */
    const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(new THREE.Quaternion().setFromEuler(new THREE.Euler(0, soldier.yaw, 0, 'YXZ')));
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(new THREE.Quaternion().setFromEuler(new THREE.Euler(0, soldier.yaw, 0, 'YXZ')));
    forward.y = 0; right.y = 0;
    forward.normalize(); right.normalize();

    let moveX = 0, moveZ = 0;
    if (input.up) moveZ -= 1;
    if (input.down) moveZ += 1;
    if (input.left) moveX -= 1;
    if (input.right) moveX += 1;

    const moveLen = Math.sqrt(moveX * moveX + moveZ * moveZ);
    if (moveLen > 0) {
      moveX /= moveLen; moveZ /= moveLen;
      I.moving = true;
    } else {
      I.moving = false;
    }

    /* Appliquer le mouvement */
    const dx = (moveX * right.x + moveZ * forward.x) * moveSpeed * dt;
    const dz = (moveX * right.z + moveZ * forward.z) * moveSpeed * dt;

    /* Collision simple avec le terrain */
    const nx = soldier.x + dx;
    const nz = soldier.z + dz;
    const terrainY = worldScene ? (typeof groundH === "function" ? groundH(nx, nz) : 0) : 0;

    if (!obstacleBlocksPoint(nx, nz, PLAYER_RADIUS)) {
      soldier.x = nx;
      soldier.z = nz;
    }

    /* Saut */
    if (input.jump && I.onGround && I.stamina > 10) {
      soldier.vy = JUMP_FORCE;
      I.onGround = false;
      I.stamina = Math.max(0, I.stamina - 10);
    }

    /* Gravité */
    if (!I.onGround) {
      soldier.vy -= GRAVITY * dt;
      soldier.y += soldier.vy * dt;
      const terrainY2 = typeof groundH === "function" ? groundH(soldier.x, soldier.z) : 0;
      if (soldier.y <= terrainY2 + PLAYER_HEIGHT / 2) {
        soldier.y = terrainY2 + PLAYER_HEIGHT / 2;
        soldier.vy = 0;
        I.onGround = true;
      }
    } else {
      soldier.y = (typeof groundH === "function" ? groundH(soldier.x, soldier.z) : 0) + PLAYER_HEIGHT / 2;
    }

    /* Mettre à jour le mesh */
    soldierMesh.position.set(soldier.x, soldier.y, soldier.z);
    soldierMesh.rotation.y = soldier.yaw;

    /* Mettre à jour le pivot de caméra TPS */
    if (cameraPivot) {
      cameraPivot.position.set(soldier.x, soldier.y + 0.8, soldier.z);
      cameraPivot.rotation.set(I.cameraAngle.x, I.cameraAngle.y, 0);
    }

    /* Mettre à jour réparation et mortier */
    InfantryRepair.update(dt);
    InfantryMortar.update(dt);

    /* Mettre à jour le HUD fantassin */
    updateInfantryHUD();
  };

  /* ───── Mise à jour HUD fantassin ───── */
  function updateInfantryHUD() {
    if (!I.enabled) return;
    const elHealth = document.getElementById("inf-health");
    const elStamina = document.getElementById("inf-stamina");
    const elWeapon = document.getElementById("inf-weapon");
    const elAmmo = document.getElementById("inf-ammo");
    const elGrenades = document.getElementById("inf-grenades");

    if (elHealth) elHealth.style.width = (I.health / I.maxHealth * 100) + "%";
    if (elStamina) elStamina.style.width = (I.stamina / I.maxStamina * 100) + "%";
    if (elWeapon && I.currentWeapon) elWeapon.textContent = I.currentWeapon.key;
    if (elAmmo && I.currentWeapon) elAmmo.textContent = I.currentWeapon.ammo + " / " + I.currentWeapon.reserve;
    if (elGrenades) elGrenades.textContent = I.grenades;
  }

  /* ───── Tir ───── */
  I.fire = function () {
    if (!I.enabled || I.dead || I.inVehicle || !I.currentWeapon) return;
    const w = I.currentWeapon;
    if (w.ammo <= 0) {
      HUD.toast("Chargeur vide · R pour recharger");
      return;
    }
    /* Données de l'arme depuis historical-equipment.js */
    const wpData = HistoricalEquipment.SMALL_ARMS[w.key] ||
                   HistoricalEquipment.ANTI_TANK_WEAPONS[w.key];
    /* Armes antichars : tir spécialisé */
    if (wpData && wpData.category === "at") {
      InfantryAT.fire(I.soldier, w.key);
      if (w.ammo > 0) w.ammo--;
      HUD.toast("Tir AT : " + w.key);
    } else {
      /* Armes individuelles classiques */
      InfantryWeapons.fire(I.soldier, w.key);
      if (w.ammo > 0) w.ammo--;
      HUD.toast("Tir : " + w.key);
    }
    updateInfantryHUD();
  };

  /* ───── Rechargement ───── */
  I.reload = function () {
    if (!I.enabled || I.dead || I.inVehicle || !I.currentWeapon) return;
    const w = I.currentWeapon;
    if (w.ammo >= w.data.ammo) return;
    if (w.reserve <= 0) return;
    const needed = w.data.ammo - w.ammo;
    const take = Math.min(needed, w.reserve);
    w.ammo += take;
    w.reserve -= take;
    HUD.toast("Rechargement : " + w.key);
    updateInfantryHUD();
  };

  /* ───── Changement d'arme ───── */
  I.switchWeapon = function (index) {
    if (!I.enabled || I.dead || I.inVehicle) return;
    if (I.weapons[index]) {
      I.currentWeapon = I.weapons[index];
      I.weapons.forEach((w, i) => w.equipped = (i === index));
      HUD.toast("Arme : " + I.currentWeapon.key);
      updateInfantryHUD();
    }
  };

  /* ───── Accès ───── */
  I.getHealth = () => I.health;
  I.getMaxHealth = () => I.maxHealth;
  I.getStamina = () => I.stamina;
  I.isDead = () => I.dead;
  I.isInVehicle = () => I.inVehicle;
  I.getClass = () => I.classKey;
  I.getCurrentWeapon = () => I.currentWeapon;

  /* ───── Dommages au soldat ───── */
  I.takeDamage = function (amount, source) {
    if (I.dead) return;
    I.health = Math.max(0, I.health - amount);
    HUD.toast("Blessé · -" + amount + " PV");
    updateInfantryHUD();
    if (I.health <= 0) {
      I.die();
    }
  };

  I.die = function () {
    I.dead = true;
    soldierMesh.visible = false;
    HUD.toast("MORT · Choisir réapparition");
    /* TODO : écran de réapparition */
  };

  /* ───── Changer de caméra FPS/TPS ───── */
  I.toggleCamera = function () {
    I.viewMode = I.viewMode === "fps" ? "tps" : "fps";
    HUD.toast("Vue : " + I.viewMode.toUpperCase());
  };

  return I;
})();

console.log("[TankArena] infantry.js prêt");
