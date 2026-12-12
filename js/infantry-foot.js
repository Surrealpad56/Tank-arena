/* ==========================================================================
   INFANTRY-FOOT.JS — Mode « à pied » complet :
   · corps articulé animé (repos/respiration, marche, course, déplacement latéral et arrière,
     accroupi, saut/réception, tir avec recul, rechargement avec chargeur, lancer de grenade,
     choc à l'impact, mort) ; le torse suit la visée, les jambes suivent le déplacement ;
   · vues 3e / 1re personne (C), visée à l'épaule (clic droit / V) ;
   · déplacement, sprint, accroupi, saut, collisions, dégâts de chute ;
   · tir : flash de bouche, fumée, douilles, étincelles/poussière d'impact, traceurs, son, recul
     de caméra ; armes antichars = vrai projectile (obus HEAT) ; grenades (G) ;
   · classe choisie dans le lobby (arme, grenades, charge) ;
   · tourelle du char figée une fois sorti ; la minimap suit le soldat ;
   · HUD de FPS complet.
   Unités : scène en mètres (X, Y haut, Z) ; simulation en pixels (x, y, z=haut).
   ========================================================================== */
console.log("[TankArena] chargement : infantry-foot.js");

const InfantryFoot = (function () {
  "use strict";
  const F = { active: false, ads: false, fps: false, x: 0, y: 0, z: 0, vy: 0, onGround: true };
  const EYE = 1.62, EYE_CROUCH = 1.1, EYE_PRONE = 0.34, RADIUS = 0.35, TALL = 1.78, PRONE_H = 0.5, PRONE_SPD = 1.15;
  const WALK = 4.0, SPRINT = 7.2, CROUCH = 2.0, JUMP = 5.2, GRAV = 19.6;
  const TPS_DIST = 3.2, TPS_SIDE = 0.55, RELOAD_TIME = 2.1, RESPAWN_TIME = 5;
  const wrap = a => { while (a > Math.PI) a -= 6.2831853; while (a < -Math.PI) a += 6.2831853; return a; };
  let cooldown = 0, firePrev = false, tracers = [], flash = null, rig = null, lastCam = null;
  let bobT = 0, hitMarkT = 0, spreadNow = 0, reloadT = 0, reloadMax = RELOAD_TIME, reloadWeapon = null, idleT = 0;
  let deadT = 0, dmgFlash = 0, dmgDir = null, dmgDirT = 0, recoil = 0, fovKick = 0, landT = 0, flinchT = 0, throwT = 0, grenCd = 0;
  let curProne = 0, breathT = 5, breathHeld = false, swayT = 0, swayX = 0, swayY = 0;
  let curCrouch = 0, curAim = 0, curSprint = 0, curMove = 0, bodyYaw = 0, mvF = 0, mvS = 0, backward = false;
  let bullets = [], rockets = [], smokes = [], casings = [], grenades = [], flashSprite = null, tmpV = null;
  const ammoCaches = [];
  const hud = {};

  /* ───── Terrain & collisions (scène → sim) ───── */
  const gH = (x, z) => groundH(x * M2PX, z * M2PX) * PX;
  function solidScene(x, y, z, ignoreTank) {
    const px = x * M2PX, py = z * M2PX, pz = y * M2PX;
    if (pz <= groundH(px, py)) return { kind: "ground" };
    if (obstacleHit3(px, py, pz)) return { kind: "obstacle" };
    for (const it of items) if (it instanceof Tank && !it.destroyed) {
      if (ignoreTank && it === ignoreTank) continue;
      const h = it.hitTest(px, py, pz, 0.1); if (h) return { kind: "tank", target: it, hit: h };
    }
    return null;
  }
  function blocked(x, y, z, h) {
    for (const k of [0.45, h * 0.5, h - 0.1])
      for (const [ox, oz] of [[0, 0], [RADIUS, 0], [-RADIUS, 0], [0, RADIUS], [0, -RADIUS]]) {
        const s = solidScene(x + ox, y + k, z + oz);
        if (s && s.kind !== "ground") return true;
      }
    return false;
  }
  const tank = () => (typeof localTank !== "undefined" ? localTank : null);
  const tankPos = t => t.view.root.position;
  F.isOnFoot = () => !!(Infantry.enabled && !Infantry.inVehicle && F.active);
  F.worldPos = () => ({ x: F.x, y: F.y, z: F.z });
  F.prone = false;
  /* s'allonger / se relever (touche Z) */
  F.toggleProne = function () {
    if (!F.active || Infantry.inVehicle || Infantry.dead) return;
    if (!F.prone && !F.onGround) return;
    if (F.prone && blocked(F.x, F.y + 0.05, F.z, Input.crouch ? 1.2 : TALL)) { HUD.toast("Pas assez de place pour se relever"); return; }
    F.prone = !F.prone; if (F.prone) Input.sprint = false;
    HUD.toast(F.prone ? "Allongé" : "Debout");
  };
  /* fusil à lunette en visée : vue zoomée à travers la lunette */
  const isSniper = w => !!(w && w.data && w.data.category === "sniper");
  const scopedNow = () => F.ads && isSniper(Infantry.currentWeapon) && Cam.dist < 0.5;
  F.scoped = scopedNow;
  function spawnAmmoCaches() {
    if (ammoCaches.length || typeof World === "undefined" || !World.S || !World.S.scene) return;
    const spots = [[0.18, 0.22], [0.82, 0.78], [0.28, 0.62], [0.72, 0.38], [0.15, 0.5], [0.85, 0.5], [0.5, 0.18], [0.5, 0.82]];
    const box = new THREE.BoxGeometry(0.62, 0.28, 0.4);
    for (const [fx, fz] of spots) {
      const x = fx * MAP_WIDTH * PX, z = fz * MAP_HEIGHT * PX, y = gH(x, z);
      const mesh = new THREE.Mesh(box, new THREE.MeshStandardMaterial({ color: 0x6a5830, roughness: 0.72 }));
      mesh.position.set(x, y + 0.16, z); mesh.castShadow = true; mesh.frustumCulled = false;
      const lid = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.06, 0.42), new THREE.MeshStandardMaterial({ color: 0x3c6a38, roughness: 0.6 }));
      lid.position.y = 0.16; mesh.add(lid);
      World.S.scene.add(mesh);
      ammoCaches.push({ mesh, x, z, alive: true, t: 0 });
    }
  }
  function nearestCache() {
    let best = null, bd = 2.6;
    for (const c of ammoCaches) {
      if (!c.alive) continue;
      const d = Math.hypot(c.x - F.x, c.z - F.z);
      if (d < bd) { bd = d; best = c; }
    }
    return best;
  }
  F.tryPickup = function () {
    if (!F.active || Infantry.inVehicle || Infantry.dead) return false;
    spawnAmmoCaches();
    const c = nearestCache(); if (!c) return false;
    for (const w of Infantry.weapons || []) {
      const mag = (w.data && w.data.ammo) || 30;
      w.reserve = Math.min(mag * 10, (w.reserve || 0) + mag * 4);
      if ((w.ammo || 0) <= 0) { const take = Math.min(mag, w.reserve); w.ammo = take; w.reserve -= take; }
    }
    const cd = classData();
    Infantry.grenades = Math.min((cd.grenades || 2) + 2, (Infantry.grenades || 0) + 1);
    c.alive = false; c.mesh.visible = false; c.t = 55;
    if (typeof HUD !== "undefined") HUD.toast("Munitions récupérées");
    return true;
  };
  function updateCaches(dt) {
    for (const c of ammoCaches) if (!c.alive) { c.t -= dt; if (c.t <= 0) { c.alive = true; c.mesh.visible = true; c.mesh.position.y = gH(c.x, c.z) + 0.16; } }
  }
  const classData = () => { try { return InfantryClasses.get(Infantry.classKey) || {}; } catch (e) { return {}; } };
  const isAT = w => !!(w && w.data && w.data.category === "at");

  /* ==========================================================================
     CORPS ARTICULÉ
     ========================================================================== */
  function glowTexture() {
    const c = document.createElement("canvas"); c.width = c.height = 64; const g = c.getContext("2d");
    const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, "rgba(255,255,230,1)"); gr.addColorStop(.25, "rgba(255,200,90,.9)"); gr.addColorStop(1, "rgba(255,120,20,0)");
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c);
  }
  function ensureRig() {
    if (rig || !World || !World.S) return;
    tmpV = new THREE.Vector3();
    rig = InfantryBody.build(Infantry.nation || "ger"); rig.root.visible = false; World.S.scene.add(rig.root);
    flashSprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
    flashSprite.scale.setScalar(0.6); World.S.scene.add(flashSprite);
    flash = new THREE.PointLight(0xffc060, 0, 9); World.S.scene.add(flash);
  }
  function applyWeaponLook() {
    if (!rig) return;
    const w = Infantry.currentWeapon, cat = w && w.data && w.data.category;
    InfantryBody.setWeapon(rig, cat === "at" ? "at" : cat === "lmg" ? "lmg" : cat === "smg" ? "smg" : cat === "sniper" ? "sniper" : "rifle");
  }

  /* ───── Animation (chaque image) ───── */
  const poseS = { speed: 0, moving: false, sprint: false, crouch: false, aim: false, air: false, pitch: 0, twist: 0, back: false, strafe: 0, recoil: 0, reload: -1, throwT: -1, land: 0, flinch: 0, dead: -1, deathStyle: 0, hold: false };
  let deathStyle = 0, curSpeed = 0;
  function animate(dt) {
    const I = Infantry, r = rig, S = poseS;
    const moving = !!(I.moving && F.onGround), sprint = !!(I.sprinting && moving);
    curSprint += ((sprint ? 1 : 0) - curSprint) * Math.min(1, dt * 10); curCrouch += ((I.crouching ? 1 : 0) - curCrouch) * Math.min(1, dt * 10); curAim += ((F.ads ? 1 : 0) - curAim) * Math.min(1, dt * 10);
    landT = Math.max(0, landT - dt * 3.2); flinchT = Math.max(0, flinchT - dt * 4); throwT = Math.max(0, throwT - dt);
    S.prone = F.prone; S.speed = moving ? curSpeed : 0; S.moving = moving; S.sprint = sprint; S.crouch = !!I.crouching && !F.prone; S.aim = F.ads; S.air = !F.onGround;
    S.pitch = Cam.pitch; S.twist = clamp(bodyYaw - Cam.yaw, -1.2, 1.2); S.back = backward; S.strafe = mvS;
    S.recoil = recoil; S.land = landT; S.flinch = flinchT; S.hold = moving && !F.ads;
    S.reload = reloadT > 0 ? 1 - reloadT / reloadMax : -1; S.throwT = throwT > 0 ? 1 - throwT / 0.5 : -1;
    S.dead = I.dead ? deadT : -1; S.deathStyle = deathStyle;
    InfantryBody.pose(r, S, dt);
    recoil = Math.max(0, recoil - dt * 9);
    if (flashSprite) flashSprite.material.opacity = Math.max(0, flashSprite.material.opacity - dt * 22);
  }

  /* ==========================================================================
     ENTRÉE / SORTIE
     ========================================================================== */
  F.exit = function () {
    const t = tank(); if (!t || t.destroyed || !Infantry.inVehicle) return false;
    ensureRig();
    const r = tankPos(t); let placed = false;
    for (let i = 0; i < 12 && !placed; i++) {
      const a = Cam.yaw + Math.PI / 2 + i * Math.PI / 6 * (i % 2 ? 1 : -1);
      const x = r.x + Math.cos(a) * 4.2, z = r.z + Math.sin(a) * 4.2, y = gH(x, z);
      if (!blocked(x, y + 0.05, z, TALL)) { F.x = x; F.z = z; F.y = y; placed = true; }
    }
    if (!placed) { F.x = r.x + 5; F.z = r.z; F.y = gH(F.x, F.z); }
    F.vy = 0; F.onGround = true; F.active = true; F.ads = false; F.prone = false; curProne = 0; breathT = 5; bodyYaw = Cam.yaw; reloadT = 0;
    /* la tourelle reste braquée là où elle était */
    t.aimTarget = { x: Cam.aim.x, y: Cam.aim.y, z: Cam.aim.z };
    if (t.cmdFire !== undefined) t.cmdFire = false;
    t.brake && t.brake();
    Infantry.inVehicle = false; Infantry.vehicle = null; Infantry.dead = false;
    if (Cam.sniper) Cam.setSniper(false);
    if (rig) { rig.root.visible = true; rig.hips.rotation.set(0, 0, 0); }
    applyWeaponLook();
    document.body.classList.add("onfoot");
    HUD.toast("À pied — F près du char pour remonter");
    return true;
  };
  F.nearTank = function () {
    const t = tank(); if (!t || t.destroyed) return false;
    const r = tankPos(t); return Math.hypot(r.x - F.x, r.z - F.z) < 7;
  };
  F.enter = function (force) {
    const t = tank(); if (!t || Infantry.inVehicle) return false;
    if (t.destroyed) { HUD.toast("Char détruit"); return false; }
    if (!force && !F.nearTank()) { HUD.toast("Trop loin du char"); return false; }
    F.active = false; F.ads = false; F.prone = false; Infantry.inVehicle = true; Infantry.vehicle = t; reloadT = 0;
    if (rig) rig.root.visible = false;
    document.body.classList.remove("onfoot");
    const a = document.getElementById("aim"); if (a) { a.style.opacity = 1; a.classList.remove("possible"); }
    if (!force) HUD.toast("Entré dans le char");
    return true;
  };
  F.toggle = function () { return Infantry.inVehicle ? F.exit() : (Infantry.dead ? false : F.enter()); };

  /* ==========================================================================
     TIR : effets, douilles, armes antichars, grenades
     ========================================================================== */
  function muzzlePos(out) {
    if (rig && rig.muzzleAnchor) { rig.root.updateMatrixWorld(true); return out.setFromMatrixPosition(rig.muzzleAnchor.matrixWorld); }
    return out.set(F.x, F.y + EYE, F.z);
  }
  function startReload() {
    const w = Infantry.currentWeapon; if (!w || reloadT > 0) return;
    if (!w.data || w.ammo >= w.data.ammo || w.reserve <= 0) return;
    reloadMax = isAT(w) ? 3.6 : (w.data.category === "lmg" ? 3.4 : RELOAD_TIME);
    reloadT = reloadMax; reloadWeapon = w; HUD.toast("Rechargement…");
  }
  function finishReload() {
    const w = reloadWeapon; reloadWeapon = null; if (!w) return;
    const take = Math.min(w.data.ammo - w.ammo, w.reserve); w.ammo += take; w.reserve -= take;
  }
  const casingGeo = () => (casingGeo._g || (casingGeo._g = new THREE.CylinderGeometry(0.008, 0.008, 0.04, 6)));
  const casingMat = () => (casingMat._m || (casingMat._m = new THREE.MeshStandardMaterial({ color: 0xc9a23a, metalness: .8, roughness: .35 })));
  function ejectCasing() {
    if (!rig) return;
    const w = new THREE.Vector3(); rig.gun.updateMatrixWorld(true);
    w.set(0.04, 0.09, 0.05); rig.gun.localToWorld(w);
    const m = new THREE.Mesh(casingGeo(), casingMat()); m.position.copy(w); m.castShadow = false; World.S.scene.add(m);
    const cy = Math.cos(Cam.yaw), sy = Math.sin(Cam.yaw), rx = -sy, rz = cy;
    casings.push({ m, vx: rx * (1.6 + Math.random()) + cy * 0.3, vy: 2.2 + Math.random(), vz: rz * (1.6 + Math.random()) + sy * 0.3, spin: (Math.random() - .5) * 30, life: 2.5 });
    if (casings.length > 40) { const o = casings.shift(); World.S.scene.remove(o.m); }
  }
  function updateCasings(dt) {
    for (let i = casings.length - 1; i >= 0; i--) {
      const c = casings[i]; c.life -= dt;
      if (c.life <= 0) { World.S.scene.remove(c.m); casings.splice(i, 1); continue; }
      c.vy -= 9.8 * dt; c.m.position.x += c.vx * dt; c.m.position.y += c.vy * dt; c.m.position.z += c.vz * dt; c.m.rotation.x += c.spin * dt; c.m.rotation.z += c.spin * dt * 0.6;
      const g = gH(c.m.position.x, c.m.position.z) + 0.01;
      if (c.m.position.y < g) { c.m.position.y = g; c.vy = Math.abs(c.vy) * 0.3; c.vx *= 0.5; c.vz *= 0.5; c.spin *= 0.4; if (c.vy < 0.3) { c.vy = 0; c.vx = c.vz = 0; c.spin = 0; } }
    }
  }
  function muzzleEffects(m, dir, caliber) {
    if (flash) { flash.position.copy(m); flash.intensity = 1.4; }
    if (rig) rig.muzzle.material.opacity = 1;
    if (flashSprite) { flashSprite.position.copy(m); flashSprite.material.opacity = 0.9; flashSprite.scale.setScalar(0.22 + Math.random() * 0.22); flashSprite.material.rotation = Math.random() * 6; }
    for (let i = 0; i < 2; i++) addPuff(m.x + dir.x * 0.1, m.y + dir.y * 0.1, m.z + dir.z * 0.1, dir.x * 1.6 + (Math.random() - .5) * 0.6, dir.y * 1.6 + 0.3, dir.z * 1.6 + (Math.random() - .5) * 0.6, 0.18, 0.9, 0.35);
    try { playFireSound(F.x * M2PX, F.z * M2PX, caliber * 3); } catch (e) { }
  }
  function impactEffects(tp, hit) {
    try {
      if (hit.kind === "tank") { FX.impact(tp.x, tp.y, tp.z, "blocked"); }
      else if (hit.kind === "soldier") { FX.impact(tp.x, tp.y, tp.z, "dust"); }
      else if (hit.kind === "ground") { FX.groundHit(tp.x, tp.y + 0.05, tp.z, false); }
      else { FX.impact(tp.x, tp.y, tp.z, "dust"); FX.impact(tp.x, tp.y, tp.z, "ricochet"); }
    } catch (e) { }
  }
  function fireAT(w, m, dir) {
    const me = tank(); if (!me) return;
    const d = w.data, cal = parseFloat(d.caliber) || 80;
    const ammoData = { muzzleVelocity: 110, mass: 2.5, caliber: cal, drag: 0.55, penetration: d.penetration || 120, damage: d.damage || 150, explosion: 1.4, fuze: true, heat: true, name: d.name };
    try {
      const sh = new Shell({ x: m.x * M2PX, y: m.z * M2PX, z: m.y * M2PX, dx: dir.x, dy: dir.z, dz: dir.y }, "HEAT", me, { ammo: { HEAT: ammoData } }, { x: 0, y: 0 });
      addRocket(sh, cal);
      const cy = Math.cos(Cam.yaw), sy = Math.sin(Cam.yaw);                               // souffle arrière
      FX.dust(F.x - cy * 2, F.z - sy * 2, 3, F.y); for (let i = 0; i < 8; i++) addPuff(F.x - cy * 1.0, F.y + 1.2, F.z - sy * 1.0, -cy * (2 + Math.random() * 3) + (Math.random() - .5) * 2, (Math.random() - .3) * 1.2, -sy * (2 + Math.random() * 3) + (Math.random() - .5) * 2, 0.5, 2.2, 1.3);
      Cam.shake && Cam.shake(0.25); fovKick = 6; recoil = 2.5; playExplosionSound(F.x * M2PX, F.z * M2PX);
    } catch (e) { console.error("[InfantryFoot] tir antichar :", e); }
  }
  function fireShot() {
    const w = Infantry.currentWeapon; if (!w || reloadT > 0) return;
    if (w.ammo <= 0) { if (w.reserve > 0) startReload(); else { HUD.toast("Plus de munitions"); cooldown = 0.5; } return; }
    const d = w.data || {}, rof = d.rof || 60;
    w.ammo--; cooldown = 60 / rof; recoil = 1; spreadNow = Math.min(0.05, spreadNow + 0.012);
    const kick = (d.recoil || 1);
    const spread = isSniper(w) && scopedNow() ? 0.0003 + spreadNow * 0.05 + (Infantry.moving ? 0.006 : 0)
      : (F.ads ? 0.0015 : 0.006) + spreadNow * 0.4 + (Infantry.moving ? 0.01 : 0) - (Infantry.crouching ? 0.003 : 0) - (F.prone ? 0.003 : 0) + kick * (F.prone ? 0.001 : 0.0015);
    const dir = new THREE.Vector3().copy(Cam.dir);
    dir.x += (Math.random() - .5) * spread * 2; dir.y += (Math.random() - .5) * spread * 2; dir.z += (Math.random() - .5) * spread * 2; dir.normalize();
    Cam.pitch = clamp(Cam.pitch + (0.004 + Math.random() * 0.004) * kick, -0.75, 0.62);
    Cam.yaw += (Math.random() - .5) * 0.004 * kick;
    fovKick = Math.min(5, fovKick + 1.2 * kick);
    Cam.shake && Cam.shake(0.05 + 0.03 * kick);
    const m = muzzlePos(new THREE.Vector3());
    if (isAT(w)) { muzzleEffects(m, dir, 60); fireAT(w, m, dir); if (w.ammo === 0 && w.reserve > 0) HUD.toast("Rechargez (R)"); return; }
    const O = Cam.pos, maxD = Math.min(900, (d.range || 500) * 1.4);
    let hitT = maxD, hit = null;
    for (let t = 1.2; t < maxD; t += t < 50 ? 0.5 : 1.5) {
      const s = solidScene(O.x + dir.x * t, O.y + dir.y * t, O.z + dir.z * t);
      if (s) { hitT = t; hit = s; break; }
    }
    if (typeof BotInfantry !== "undefined" && BotInfantry.enabled) {                 // fantassins IA : le tir peut les toucher avant le décor
      const sh = BotInfantry.rayHit(O.x, O.y, O.z, dir.x, dir.y, dir.z, hitT, tank() ? tank().teamId : "A");
      if (sh) { hitT = sh.t; hit = { kind: "soldier" }; BotInfantry.hurt(sh.s, (d.damage || 30) * (sh.head ? 2.2 : 1) * (0.85 + Math.random() * 0.3), "player"); hitMarkT = 0.25; }
    }
    if (typeof NetInf !== "undefined" && NetInf.on()) {                              // joueurs à pied adverses (multijoueur)
      const nh = NetInf.rayHit(O.x, O.y, O.z, dir.x, dir.y, dir.z, hitT);
      if (nh) { hitT = nh.t; hit = { kind: "soldier" }; NetInf.hit(nh, (d.damage || 30) * (nh.head ? 2.2 : 1) * (0.85 + Math.random() * 0.3), O.x, O.z); hitMarkT = 0.25; }
    }
    const tp = new THREE.Vector3(O.x + dir.x * hitT, O.y + dir.y * hitT, O.z + dir.z * hitT);
    addBullet(m, tp, hit, tp);
    if (typeof NetInf !== "undefined" && NetInf.on()) NetInf.sendShot(m, tp);
    muzzleEffects(m, dir, 8); ejectCasing();
    if (w.ammo === 0 && w.reserve > 0) HUD.toast("Chargeur vide — R");
  }
  /* balles : traceur lumineux qui voyage réellement du canon vers le point d'impact (700 m/s) ;
     l'impact (étincelles, marqueur de touche) se produit à l'arrivée. */
  const BULLET_SPEED = 700;
  const bulletGeo = () => (bulletGeo._g || (bulletGeo._g = new THREE.CylinderGeometry(0.045, 0.045, 1, 5).rotateX(Math.PI / 2)));
  function addBullet(a, b, hit, tp) {
    const mat = new THREE.MeshBasicMaterial({ color: 0xffd890, transparent: true, opacity: 1, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
    const mesh = new THREE.Mesh(bulletGeo(), mat); mesh.frustumCulled = false; World.S.scene.add(mesh);
    const head = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
    head.scale.setScalar(0.35); World.S.scene.add(head);
    const dir = new THREE.Vector3().subVectors(b, a), dist = dir.length(); dir.normalize();
    bullets.push({ a: a.clone(), dir, dist, t: 0, mesh, head, hit, tp });
  }
  function updateBullets(dt) {
    for (let i = bullets.length - 1; i >= 0; i--) {
      const q = bullets[i]; q.t += dt; const trav = Math.min(q.dist, q.t * BULLET_SPEED), len = Math.min(trav, 7 + trav * 0.02);
      const hx = q.a.x + q.dir.x * trav, hy = q.a.y + q.dir.y * trav, hz = q.a.z + q.dir.z * trav;
      q.mesh.position.set(hx - q.dir.x * len * 0.5, hy - q.dir.y * len * 0.5, hz - q.dir.z * len * 0.5);
      q.mesh.scale.set(1, 1, Math.max(0.01, len)); q.mesh.lookAt(hx, hy, hz); q.head.position.set(hx, hy, hz);
      const dcam = lastCam ? lastCam.position.distanceTo(q.head.position) : 20;
      q.head.scale.setScalar(0.5 + dcam * 0.02);                   // reste visible de loin
      if (trav >= q.dist) {
        if (q.hit) { impactEffects(q.tp, q.hit); if (q.hit.kind === "tank" && q.hit.target && q.hit.target !== tank()) hitMarkT = 0.2; }
        World.S.scene.remove(q.mesh); World.S.scene.remove(q.head); q.mesh.material.dispose(); q.head.material.dispose(); bullets.splice(i, 1);
      }
    }
  }

  /* roquettes : corps du missile + flamme + traînée de fumée qui s'estompe */
  let smokeTex = null;
  function puffTexture() {
    if (smokeTex) return smokeTex;
    const c = document.createElement("canvas"); c.width = c.height = 64; const g = c.getContext("2d");
    const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, "rgba(235,235,235,.9)"); gr.addColorStop(1, "rgba(200,200,200,0)");
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64); return (smokeTex = new THREE.CanvasTexture(c));
  }
  function addRocket(shell, cal) {
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.7, 8).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x59613f, roughness: .6 }));
    const head = new THREE.Mesh(new THREE.ConeGeometry(Math.max(0.06, cal / 700), 0.3, 10).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x3b3f2c, roughness: .5 }));
    head.position.z = 0.5; g.add(body, head);
    const fl = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
    fl.scale.setScalar(1.1); fl.position.z = -0.45; g.add(fl);
    const light = new THREE.PointLight(0xff9a40, 2.2, 14); light.position.z = -0.5; g.add(light);
    g.traverse(o => { o.frustumCulled = false; }); World.S.scene.add(g);
    if (shell.mesh) shell.mesh.visible = false;                      // la traînée « fil » par défaut est remplacée par le vrai modèle
    rockets.push({ shell, g, trailT: 0, last: null });
  }
  function updateRockets(dt) {
    for (let i = rockets.length - 1; i >= 0; i--) {
      const r = rockets[i], s = r.shell;
      if (s.explode || items.indexOf(s) === -1) {
        if (r.last) { try { FX.explosion(r.last.x, r.last.y, r.last.z, 0.8); } catch (e) { } }
        World.S.scene.remove(r.g); r.g.traverse(o => { if (o.material) o.material.dispose && o.material.dispose(); }); rockets.splice(i, 1); continue;
      }
      const px = s.x * PX, py = s.z * PX, pz = s.y * PX;
      r.g.position.set(px, py, pz);
      const dv = new THREE.Vector3(s.vx, s.vz, s.vy); if (dv.lengthSq() > 0) r.g.lookAt(px + dv.x, py + dv.y, pz + dv.z);
      r.last = { x: px, y: py, z: pz };
      r.trailT -= dt;
      if (r.trailT <= 0) {
        r.trailT = 0.016;
        const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: puffTexture(), transparent: true, opacity: .7, depthWrite: false, fog: true }));
        sp.position.set(px, py, pz); sp.scale.setScalar(0.5); World.S.scene.add(sp);
        smokes.push({ sp, life: 2.2, max: 2.2, vy: 0.5 + Math.random() * 0.4, vx: (Math.random() - .5) * 0.5, vz: (Math.random() - .5) * 0.5 });
      }
    }
  }
  function addPuff(x, y, z, vx, vy, vz, size0, size1, life) {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: puffTexture(), transparent: true, opacity: .55, depthWrite: false, fog: true }));
    sp.position.set(x, y, z); sp.scale.setScalar(size0); World.S.scene.add(sp);
    smokes.push({ sp, life, max: life, vy, vx, vz, s0: size0, s1: size1, op: .55 });
  }
  function updateSmokes(dt) {
    for (let i = smokes.length - 1; i >= 0; i--) {
      const q = smokes[i]; q.life -= dt;
      if (q.life <= 0) { World.S.scene.remove(q.sp); q.sp.material.dispose(); smokes.splice(i, 1); continue; }
      const k = 1 - q.life / q.max; q.sp.position.x += q.vx * dt; q.sp.position.y += q.vy * dt; q.sp.position.z += q.vz * dt;
      const s0 = q.s0 || 0.5, s1 = q.s1 || 3.1; q.sp.scale.setScalar(s0 + k * (s1 - s0)); q.sp.material.opacity = (q.op || 0.7) * (1 - k);
    }
  }

  /* grenades */
  F.throwGrenade = function () {
    const I = Infantry; if (!F.active || I.dead || I.grenades <= 0 || grenCd > 0 || reloadT > 0) return;
    I.grenades--; grenCd = 1.1; throwT = 0.5; ensureRig();
    const dir = new THREE.Vector3().copy(Cam.dir); dir.y += 0.18; dir.normalize();
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6), new THREE.MeshStandardMaterial({ color: 0x3c4a2c, roughness: .6 }));
    const o = new THREE.Vector3(F.x + Math.cos(Cam.yaw) * 0.5, F.y + 1.5, F.z + Math.sin(Cam.yaw) * 0.5); mesh.position.copy(o); World.S.scene.add(mesh);
    const sp = 17 + (Input.sprint ? 0 : 2);
    setTimeout(() => { }, 0);
    grenades.push({ m: mesh, vx: dir.x * sp, vy: dir.y * sp, vz: dir.z * sp, fuse: 2.6 });
  };
  function updateGrenades(dt) {
    grenCd = Math.max(0, grenCd - dt);
    for (let i = grenades.length - 1; i >= 0; i--) {
      const g = grenades[i]; g.fuse -= dt; g.vy -= 9.8 * dt;
      const p = g.m.position, nx = p.x + g.vx * dt, ny = p.y + g.vy * dt, nz = p.z + g.vz * dt;
      const s = solidScene(nx, ny, nz);
      if (s) {                                                       // rebond
        if (s.kind === "ground") { p.y = gH(p.x, p.z) + 0.06; g.vy = Math.abs(g.vy) * 0.35; g.vx *= 0.55; g.vz *= 0.55; if (g.vy < 0.6) g.vy = 0; }
        else { g.vx *= -0.3; g.vz *= -0.3; }
      } else { p.set(nx, ny, nz); }
      g.m.rotation.x += dt * 9;
      if (g.fuse <= 0) {
        try { FX.explosion(p.x, p.y + 0.2, p.z, 0.55); playExplosionSound(p.x * M2PX, p.z * M2PX); } catch (e) { }
        Cam.shake && Cam.shake(Math.max(0, 0.5 - Math.hypot(p.x - F.x, p.z - F.z) * 0.03));
        const d = Math.hypot(p.x - F.x, p.z - F.z, p.y - (F.y + 1));
        if (typeof BotInfantry !== "undefined" && BotInfantry.enabled) BotInfantry.blast(p.x, p.y, p.z, 7, 130, tank() ? tank().teamId : "A", "player");
        if (typeof NetInf !== "undefined" && NetInf.on()) NetInf.sendBlast(p.x, p.y, p.z);
        if (d < 7 && !Infantry.dead) F.damage(Math.round(120 * (1 - d / 7)), p.x, p.z);
        World.S.scene.remove(g.m); grenades.splice(i, 1);
      }
    }
  }

  /* ==========================================================================
     SANTÉ, DÉGÂTS, MORT
     ========================================================================== */
  let lastBy = null;
  F.damage = function (amount, fromX, fromZ, by) {
    const I = Infantry; if (!F.active || I.dead || amount <= 0) return;
    if (by) lastBy = by;
    I.health = Math.max(0, I.health - amount); dmgFlash = Math.min(1, dmgFlash + 0.3 + amount / 80); flinchT = 1;
    if (fromX !== undefined) { dmgDir = Math.atan2(fromZ - F.z, fromX - F.x); dmgDirT = 1.4; }
    Cam.shake && Cam.shake(0.3);
    if (I.health <= 0) F.die();
  };
  F.die = function () {
    const I = Infantry; if (I.dead) return;
    I.dead = true; deadT = 0; reloadT = 0; deathStyle = Math.floor(Math.random() * 3); F.ads = false; F.prone = false; HUD.toast("ÉLIMINÉ");
    if (typeof NetInf !== "undefined" && NetInf.on()) { NetInf.sendDeath(lastBy); lastBy = null; }
    if (hud.dead) hud.dead.classList.add("on");
  };
  function respawn() {
    const I = Infantry; I.health = I.maxHealth; I.stamina = I.maxStamina; I.dead = false;
    if (I.setClass) I.setClass(I.classKey || "rifleman");
    applyWeaponLook();
    if (hud.dead) hud.dead.classList.remove("on");
    const t = tank();
    if (t && !t.destroyed) { F.enter(true); HUD.toast("Réapparition dans le char"); }
    else { F.active = true; I.inVehicle = false; HUD.toast("Réapparition à pied"); }
  }
  /* ───── Médecin : touche Q — soigne l'allié blessé le plus proche (fantassin IA, joueur à pied, équipage du char), sinon soi-même ───── */
  let healCd = 0;
  F.heal = function () {
    const I = Infantry;
    if (!F.active || I.dead) return;
    if (I.classKey !== "medic") { HUD.toast("Seul le médecin peut soigner (classe Médecin)"); return; }
    if (healCd > 0) return;
    if ((I.medkits | 0) <= 0) { HUD.toast("Plus de trousse de soins"); healCd = 1; return; }
    const AMT = 45, R = 4.5;
    const myTeam = tank() ? tank().teamId : "A";
    let best = null, bd = R, kind = null;
    if (typeof BotInfantry !== "undefined" && BotInfantry.enabled) {
      const s = BotInfantry.nearestWounded && BotInfantry.nearestWounded(F.x, F.y, F.z, R, myTeam);
      if (s) { best = s; kind = "bot"; bd = Math.hypot(s.x - F.x, s.z - F.z); }
    }
    if (typeof NetInf !== "undefined" && NetInf.on()) {
      const p = NetInf.nearestAlly(F.x, F.z, R, myTeam);
      if (p && p.d < bd) { best = p; kind = "net"; bd = p.d; }
    }
    const t = tank();
    let crewHurt = null;
    if (t && !t.destroyed && t.int && t.view && Math.hypot(t.view.root.position.x - F.x, t.view.root.position.z - F.z) < 6) {
      crewHurt = t.int.mods.filter(m => m.kind === "crew" && m.hp > 0 && m.hp < 0.999);
    }
    if (kind === "bot") { BotInfantry.healSoldier(best, AMT); HUD.toast("Allié soigné"); }
    else if (kind === "net") { NetInf.sendHeal(best.id, AMT); HUD.toast("Allié soigné : " + best.name); }
    else if (crewHurt && crewHurt.length) { for (const m of crewHurt) m.hp = 1; try { Dmg.sync(t); } catch (e) { } HUD.toast("Équipage soigné (" + crewHurt.length + ")"); }
    else if (I.health < I.maxHealth - 1) { I.health = Math.min(I.maxHealth, I.health + AMT); HUD.toast("Vous vous soignez"); }
    else { HUD.toast("Personne à soigner à proximité"); healCd = 0.6; return; }
    I.medkits--; healCd = 3; throwT = 0.5;
  };
  F.healed = function (amt, who) { if (Infantry.dead) return; Infantry.health = Math.min(Infantry.maxHealth, Infantry.health + amt); HUD.toast("Soigné" + (who ? " par " + who : "")); };

  /* ───── État diffusé aux autres joueurs (multijoueur) ───── */
  F.netState = function () {
    const I = Infantry, w = I.currentWeapon, cat = w && w.data && w.data.category;
    return { x: F.x, y: F.y, z: F.z, yaw: bodyYaw, pitch: Cam.pitch, moving: !!(I.moving && F.onGround), sprint: !!(I.sprinting && I.moving && F.onGround), crouch: !!I.crouching && !F.prone, prone: F.prone, ads: !!F.ads, dead: !!I.dead, air: !F.onGround,
      back: backward, strafe: mvS, speed: curSpeed, ds: deathStyle, cat: cat === "at" ? "at" : cat === "lmg" ? "lmg" : cat === "smg" ? "smg" : cat === "sniper" ? "sniper" : "rifle", nation: I.nation || "ger", cls: I.classKey, hp: I.health };
  };
  F.netShot = function (m, tp) {
    addBullet(m, tp, { kind: "ground" }, tp);
    for (let i = 0; i < 2; i++) addPuff(m.x, m.y, m.z, (Math.random() - .5) * 0.6, 0.3, (Math.random() - .5) * 0.6, 0.18, 0.9, 0.35);
    try { playFireSound(m.x * M2PX, m.z * M2PX, 24); } catch (e) { }
  };
  function threatScan() {
    const me = tank(); if (!me) return;
    for (const it of items) {
      if (!(it instanceof Shell)) continue;
      if (it._footSeen) continue;
      const sx = it.x * PX, sz = it.y * PX, sy = it.z * PX;
      if (it.explode) {
        it._footSeen = true;
        const d = Math.hypot(sx - F.x, sz - F.z, sy - (F.y + 1));
        const R = 4 + (it.explosionPower || 1) * 3;
        if (d < R && (it.owner !== me || d < 3)) F.damage(Math.round((it.damage || 60) * 0.9 * (1 - d / R) + 6), sx, sz);
      } else if (it.owner && it.owner !== me && it.owner.teamId !== me.teamId) {
        if (Math.hypot(sx - F.x, sz - F.z) < 0.8 && sy > F.y - 0.2 && sy < F.y + 2) { it._footSeen = true; F.damage(80 + Math.random() * 40, sx - (it.vx || 0), sz - (it.vy || 0)); }
      }
    }
  }

  /* ==========================================================================
     HUD FPS
     ========================================================================== */
  const CSS = `
  body.onfoot #inf, body.onfoot #aim, body.onfoot #range, body.onfoot #penetration, body.onfoot #ammo, body.onfoot #reload,
  body.onfoot #gun-mark, body.onfoot #mortar-panel, body.onfoot #repair-panel, body.onfoot #veh, body.onfoot #dmg-out, body.onfoot #target-info { display: none !important; }
  #fps-hud { position: fixed; inset: 0; pointer-events: none; z-index: 12; display: none; font-family: var(--font-ui, system-ui); color: #eef3f5; }
  body.onfoot #fps-hud { display: block; }
  #fps-hud .cross { position: absolute; left: 50%; top: 50%; width: 0; height: 0; transition: transform .06s; }
  #fps-hud .cross i { position: absolute; background: #fff; box-shadow: 0 0 2px #000; width: 2px; height: 9px; opacity: .92; }
  #fps-hud .cross .dot { width: 3px; height: 3px; left: -1.5px; top: -1.5px; border-radius: 50%; }
  #fps-hud.hit .cross i, #fps-hud.hit .cross .dot { background: #ff4a3a; }
  #fps-hud.ads .cross { opacity: .55; }
  #fps-hud .hitm { position: absolute; left: 50%; top: 50%; width: 30px; height: 30px; margin: -15px 0 0 -15px; opacity: 0; transition: opacity .15s; }
  #fps-hud .hitm.on { opacity: 1; transition: none; }
  #fps-hud .hitm::before, #fps-hud .hitm::after { content: ""; position: absolute; left: 14px; top: 2px; width: 2px; height: 26px; background: #ff5a44; box-shadow: 0 0 3px #000; transform: rotate(45deg); }
  #fps-hud .hitm::after { transform: rotate(-45deg); }
  #fps-hud .vig { position: absolute; inset: 0; background: radial-gradient(ellipse at center, rgba(180,0,0,0) 45%, rgba(190,10,10,.75) 100%); opacity: 0; }
  #fps-hud .lowhp { position: absolute; inset: 0; box-shadow: inset 0 0 140px rgba(160,0,0,.55); opacity: 0; transition: opacity .3s; }
  #fps-hud .dirmark { position: absolute; left: 50%; top: 50%; width: 0; height: 0; opacity: 0; }
  #fps-hud .dirmark::before { content: ""; position: absolute; left: -22px; top: -150px; width: 44px; height: 14px; background: linear-gradient(#ff3a2a, transparent); clip-path: polygon(50% 0, 100% 100%, 0 100%); }
  #fps-hud .scope { position: absolute; inset: 0; opacity: 0; transition: opacity .12s; background: radial-gradient(circle at center, transparent 0, transparent 30%, rgba(0,0,0,.55) 100%); }
  #fps-hud.scoped .cross { opacity: 0; }
  #fps-hud.scoped .scope { background: radial-gradient(circle at center, transparent 0, transparent 33vmin, #000 33.7vmin); }
  #fps-hud.scoped .scope::before, #fps-hud.scoped .scope::after { content: ""; position: absolute; background: #000; }
  #fps-hud.scoped .scope::before { left: calc(50% - 1px); top: calc(50% - 33vmin); width: 2px; height: 66vmin; -webkit-mask: linear-gradient(#000 0 40%, transparent 40% 60%, #000 60%); mask: linear-gradient(#000 0 40%, transparent 40% 60%, #000 60%); }
  #fps-hud.scoped .scope::after { top: calc(50% - 1px); left: calc(50% - 33vmin); height: 2px; width: 66vmin; -webkit-mask: linear-gradient(90deg, #000 0 40%, transparent 40% 60%, #000 60%); mask: linear-gradient(90deg, #000 0 40%, transparent 40% 60%, #000 60%); }
  #fps-hud .prompt { position: absolute; left: 50%; top: 64%; transform: translateX(-50%); padding: 6px 14px; background: rgba(10,14,17,.78); border: 1px solid rgba(255,176,0,.6); font: 700 15px var(--font-display, system-ui); letter-spacing: .08em; text-transform: uppercase; opacity: 0; transition: opacity .15s; white-space: nowrap; }
  #fps-hud .prompt b { color: #ffb000; } #fps-hud .prompt.on { opacity: 1; }
  .fps-panel { background: linear-gradient(180deg, rgba(10,14,17,.82), rgba(10,14,17,.62)); border: 1px solid rgba(255,255,255,.14); border-left: 3px solid #ffb000; clip-path: polygon(0 0, calc(100% - 10px) 0, 100% 10px, 100% 100%, 0 100%); }
  #fps-hud .vit { position: absolute; left: 20px; bottom: 20px; width: 300px; padding: 10px 14px 10px; }
  #fps-hud .vit .top { display: flex; justify-content: space-between; align-items: baseline; margin-bottom: 7px; }
  #fps-hud .cls { font: 800 15px var(--font-display, system-ui); letter-spacing: .18em; text-transform: uppercase; color: #ffb000; text-shadow: 0 0 4px #000; }
  #fps-hud .stance { font: 700 11px var(--font-display, system-ui); letter-spacing: .14em; color: #aab6bb; text-transform: uppercase; padding: 1px 7px; border: 1px solid rgba(255,255,255,.2); }
  #fps-hud .row { display: flex; align-items: center; gap: 8px; margin-bottom: 5px; }
  #fps-hud .row .lb { width: 18px; font: 800 11px var(--font-display, system-ui); color: #9aa8ae; letter-spacing: .06em; }
  #fps-hud .bar { position: relative; flex: 1; height: 14px; background: rgba(0,0,0,.55); border: 1px solid rgba(255,255,255,.18); }
  #fps-hud .bar .f { position: absolute; left: 0; top: 0; bottom: 0; width: 100%; background: linear-gradient(90deg, #3f9b5b, #66d18a); transition: width .12s; }
  #fps-hud .bar.hp.low .f { background: linear-gradient(90deg, #a62a20, #ff5a44); animation: fpslow .7s infinite alternate; }
  #fps-hud .bar .lag { position: absolute; left: 0; top: 0; bottom: 0; background: rgba(255,255,255,.35); transition: width .8s .25s; }
  #fps-hud .bar.st { height: 8px; } #fps-hud .bar.st .f { background: linear-gradient(90deg, #b88a00, #ffb000); }
  #fps-hud .bar .v { position: absolute; right: 6px; top: -1px; font: 700 11px/14px var(--font-display, system-ui); text-shadow: 0 0 3px #000; }
  #fps-hud .gren { display: flex; gap: 5px; margin-top: 7px; align-items: center; font: 700 11px var(--font-display, system-ui); letter-spacing: .1em; color: #9aa8ae; }
  #fps-hud .gren i { display: inline-block; width: 9px; height: 13px; border-radius: 4px 4px 3px 3px; background: #6f7b4c; border: 1px solid #1b2014; } #fps-hud .gren i.off { opacity: .22; }
  @keyframes fpslow { from { opacity: .65 } to { opacity: 1 } }
  #fps-hud .wpn { position: absolute; right: 20px; bottom: 20px; width: 290px; padding: 10px 14px; text-align: right; }
  #fps-hud .slots { display: flex; gap: 6px; justify-content: flex-end; margin-bottom: 6px; }
  #fps-hud .slot { font: 700 11px var(--font-display, system-ui); letter-spacing: .08em; padding: 2px 8px; border: 1px solid rgba(255,255,255,.2); color: #8b989e; text-transform: uppercase; }
  #fps-hud .slot.on { color: #111; background: #ffb000; border-color: #ffb000; }
  #fps-hud .wpn .nm { font: 700 14px var(--font-display, system-ui); letter-spacing: .14em; text-transform: uppercase; color: #cfd8dc; }
  #fps-hud .wpn .am { font: 800 52px/1 var(--font-display, system-ui); letter-spacing: .02em; text-shadow: 0 0 6px #000; }
  #fps-hud .wpn .am small { font-size: 22px; color: #9aa8ae; margin-left: 4px; }
  #fps-hud .wpn .am.empty { color: #ff5a44; animation: fpslow .4s infinite alternate; }
  #fps-hud .pips { display: flex; gap: 2px; justify-content: flex-end; margin: 4px 0 3px; flex-wrap: wrap; }
  #fps-hud .pips i { width: 7px; height: 14px; background: #ffb000; border-radius: 1px; } #fps-hud .pips i.off { background: rgba(255,255,255,.14); }
  #fps-hud .wpn .sub { font: 600 12px var(--font-display, system-ui); letter-spacing: .12em; color: #9aa8ae; }
  #fps-hud .rel { position: absolute; left: 50%; top: 58%; width: 130px; height: 6px; margin-left: -65px; background: rgba(8,12,15,.7); border: 1px solid rgba(255,255,255,.25); opacity: 0; }
  #fps-hud .rel i { display: block; height: 100%; width: 0; background: #ffb000; }
  #fps-hud .tankref { position: absolute; left: 0; top: 0; transform: translate(-50%, -100%); text-align: center; font: 700 12px var(--font-display, system-ui); letter-spacing: .1em; text-shadow: 0 0 4px #000; color: #ffb000; opacity: 0; white-space: nowrap; }
  #fps-hud .tankref::after { content: ""; display: block; margin: 2px auto 0; width: 0; height: 0; border: 6px solid transparent; border-top-color: #ffb000; }
  #fps-hud .tankref.edge::after { display: none; }
  #fps-hud .dead { position: absolute; inset: 0; display: none; align-items: center; justify-content: center; flex-direction: column; background: rgba(40,0,0,.55); font: 800 46px var(--font-display, system-ui); letter-spacing: .2em; color: #ff5a44; text-shadow: 0 0 12px #000; }
  #fps-hud .dead.on { display: flex; } #fps-hud .dead small { font-size: 18px; color: #eef3f5; letter-spacing: .12em; margin-top: 8px; }
  @media (max-width: 820px), (max-height: 520px) { #fps-hud .vit { width: 200px; left: 10px; bottom: 10px; padding: 6px 9px; } #fps-hud .wpn { right: 10px; bottom: 10px; width: 190px; padding: 6px 9px; } #fps-hud .wpn .am { font-size: 32px; } #fps-hud .pips { display: none; } }
  body.sniper #fps-hud { display: none; }
  `;
  function buildHUD() {
    if (hud.root) return;
    const st = document.createElement("style"); st.textContent = CSS; document.head.appendChild(st);
    const root = document.createElement("div"); root.id = "fps-hud";
    root.innerHTML = `
      <div class="lowhp"></div><div class="vig"></div><div class="scope"></div><div class="dirmark"></div>
      <div class="cross"><i style="left:-1px;top:-14px"></i><i style="left:-1px;top:5px"></i><i style="left:-14px;top:-1px;width:9px;height:2px"></i><i style="left:5px;top:-1px;width:9px;height:2px"></i><i class="dot"></i></div>
      <div class="hitm"></div>
      <div class="tankref">CHAR</div>
      <div class="prompt"></div>
      <div class="rel"><i></i></div>
      <div class="vit fps-panel"><div class="top"><span class="cls">—</span><span class="stance">Debout</span></div>
        <div class="row"><span class="lb">PV</span><div class="bar hp"><div class="lag"></div><div class="f"></div><span class="v">100</span></div></div>
        <div class="row"><span class="lb">END</span><div class="bar st"><div class="f"></div></div></div>
        <div class="gren"><span>GRENADES</span><span class="gi"></span></div></div>
      <div class="wpn fps-panel"><div class="slots"></div><div class="nm">—</div><div class="am">0<small>/ 0</small></div><div class="pips"></div><div class="sub"></div></div>
      <div class="dead">ÉLIMINÉ<small>Réapparition dans <span class="cd">5</span> s</small></div>`;
    document.body.appendChild(root);
    const q = s => root.querySelector(s);
    Object.assign(hud, {
      root, vig: q(".vig"), low: q(".lowhp"), dir: q(".dirmark"), scope: q(".scope"), cross: q(".cross"), hitm: q(".hitm"), prompt: q(".prompt"),
      rel: q(".rel"), relf: q(".rel i"), cls: q(".cls"), stance: q(".stance"), hp: q(".bar.hp"), hpf: q(".bar.hp .f"), hpl: q(".bar.hp .lag"), hpv: q(".bar.hp .v"), stf: q(".bar.st .f"),
      gi: q(".gi"), slots: q(".slots"), nm: q(".wpn .nm"), am: q(".wpn .am"), pips: q(".pips"), sub: q(".wpn .sub"), dead: q(".dead"), cd: q(".dead .cd"), tref: q(".tankref")
    });
  }
  let _pipKey = "", _slotKey = "", _grenKey = "";
  function updateHUD(dt) {
    if (!hud.root) return;
    const I = Infantry, w = I.currentWeapon;
    hud.root.classList.toggle("ads", F.ads); hud.root.classList.toggle("scoped", scopedNow()); hud.root.classList.toggle("hit", hitMarkT > 0);
    hud.hitm.classList.toggle("on", hitMarkT > 0.1);
    const sp = 6 + spreadNow * 380 + (I.moving ? 8 : 0) + (F.ads ? -4 : 0) + (I.crouching ? -2 : 0) + (I.sprinting ? 10 : 0);
    hud.cross.style.transform = "scale(" + (sp / 12).toFixed(2) + ")";
    spreadNow = Math.max(0, spreadNow - dt * 0.05);
    const pct = Math.round(I.health / I.maxHealth * 100);
    hud.hpf.style.width = pct + "%"; hud.hpl.style.width = pct + "%"; hud.hpv.textContent = Math.ceil(I.health); hud.hp.classList.toggle("low", pct <= 30);
    hud.stf.style.width = Math.round(I.stamina / I.maxStamina * 100) + "%";
    hud.low.style.opacity = pct <= 30 ? (0.4 + 0.6 * (1 - pct / 30)).toFixed(2) : 0;
    hud.vig.style.opacity = dmgFlash.toFixed(2); dmgFlash = Math.max(0, dmgFlash - dt * 1.4);
    if (dmgDirT > 0 && dmgDir !== null) { dmgDirT -= dt; const rel = dmgDir - Cam.yaw; hud.dir.style.opacity = Math.min(1, dmgDirT).toFixed(2); hud.dir.style.transform = "rotate(" + (rel * 180 / Math.PI + 90).toFixed(0) + "deg)"; } else hud.dir.style.opacity = 0;
    hud.scope.style.opacity = F.ads && Cam.dist < 0.5 ? 1 : 0;
    const cd = classData(); hud.cls.textContent = cd.name || "Fantassin";
    hud.stance.textContent = I.dead ? "Éliminé" : !F.onGround ? "Saut" : F.ads ? (scopedNow() ? (breathHeld ? "Lunette · souffle retenu" : "Lunette") : "Visée") : F.prone ? "Allongé" : I.crouching ? "Accroupi" : I.sprinting ? "Course" : I.moving ? "Marche" : "Debout";
    /* grenades */
    const gk = I.grenades + "/" + (cd.grenades || 0);
    if (gk !== _grenKey) { _grenKey = gk; let h = ""; for (let i = 0; i < Math.max(I.grenades, cd.grenades || 0); i++) h += '<i class="' + (i < I.grenades ? "" : "off") + '"></i>'; hud.gi.innerHTML = h || "—"; }
    /* armes */
    const sk = I.weapons.map(x => x.key + (x === w ? "*" : "")).join("|");
    if (sk !== _slotKey) { _slotKey = sk; hud.slots.innerHTML = I.weapons.map((x, i) => '<span class="slot ' + (x === w ? "on" : "") + '">' + (i + 1) + " · " + ((x.data && x.data.category) || "arme") + "</span>").join(""); }
    if (w) {
      hud.nm.textContent = (w.data && w.data.name) || w.key;
      hud.am.innerHTML = w.ammo + "<small>/ " + w.reserve + "</small>"; hud.am.classList.toggle("empty", w.ammo === 0);
      const cap = (w.data && w.data.ammo) || w.ammo;
      const pk = w.ammo + "/" + cap; if (pk !== _pipKey) { _pipKey = pk; if (cap <= 40) { let h = ""; for (let i = 0; i < cap; i++) h += '<i class="' + (i < w.ammo ? "" : "off") + '"></i>'; hud.pips.innerHTML = h; } else hud.pips.innerHTML = ""; }
      const auto = w.data && ["smg", "lmg"].includes(w.data.category);
      hud.sub.textContent = isAT(w) ? "LANCE-ROQUETTES · HEAT" : (auto ? "AUTOMATIQUE" : "COUP PAR COUP");
    }
    hud.rel.style.opacity = reloadT > 0 ? 1 : 0; hud.relf.style.width = reloadT > 0 ? Math.round((1 - reloadT / reloadMax) * 100) + "%" : "0%";
    let msg = "";
    if (I.dead) msg = ""; else if (F.nearTank()) msg = "<b>F</b> — Monter dans le char"; else if (nearestCache()) msg = "<b>E</b> — Récupérer les munitions"; else if (w && w.ammo === 0 && w.reserve > 0 && reloadT <= 0) msg = "<b>R</b> — Recharger";
    hud.prompt.innerHTML = msg; hud.prompt.classList.toggle("on", !!msg);
    if (I.dead) hud.cd.textContent = Math.max(0, Math.ceil(RESPAWN_TIME - deadT));
    /* repère du char à l'écran */
    const t = tank();
    if (t && !t.destroyed && lastCam && tmpV) {
      const r = tankPos(t); tmpV.set(r.x, r.y + 3.2, r.z);
      const dist = Math.hypot(r.x - F.x, r.z - F.z); tmpV.project(lastCam);
      const W = window.innerWidth, H = window.innerHeight, behind = tmpV.z > 1;
      let sx = (tmpV.x * 0.5 + 0.5) * W, sy = (-tmpV.y * 0.5 + 0.5) * H, edge = false;
      if (behind) { sx = W - sx; sy = H - 40; edge = true; }
      const cx = clamp(sx, 60, W - 60), cy = clamp(sy, 90, H - 150); if (cx !== sx || cy !== sy) edge = true;
      hud.tref.style.left = cx + "px"; hud.tref.style.top = cy + "px"; hud.tref.classList.toggle("edge", edge);
      hud.tref.textContent = (edge ? (behind ? "▼ " : "") : "") + "CHAR · " + Math.round(dist) + " m"; hud.tref.style.opacity = dist < 4 || F.ads ? 0 : 0.95;
    } else hud.tref.style.opacity = 0;
  }

  /* ==========================================================================
     MISE À JOUR (chaque image)
     ========================================================================== */
  F.update = function (dt) {
    if (!F.active || Infantry.inVehicle) { if (rig) rig.root.visible = false; return; }
    const I = Infantry;
    ensureRig(); buildHUD();
    if (Game.paused) return;
    hitMarkT = Math.max(0, hitMarkT - dt);
    updateCasings(dt);
    updateCaches(dt); updateGrenades(dt); updateBullets(dt); updateRockets(dt); updateSmokes(dt); fovKick = Math.max(0, fovKick - dt * 22);
    if (I.dead) {
      deadT += dt; animate(dt); rig.root.position.set(F.x, F.y, F.z); updateHUD(dt);
      if (deadT >= RESPAWN_TIME) respawn(); return;
    }
    const cd = classData();
    if (F.prone && (Input.crouch || Input.jump)) { Input.jump = false; if (!blocked(F.x, F.y + 0.05, F.z, Input.crouch ? 1.2 : TALL)) F.prone = false; }
    if (F.prone && Input.sprint && !F.ads) F.prone = false;
    const crouch = !!Input.crouch && !F.prone, sprint = !!Input.sprint && !crouch && !F.prone && I.stamina > 0 && !F.ads;
    I.crouching = crouch || F.prone; I.sprinting = sprint; I.prone = F.prone;
    /* souffle retenu à la lunette (Maj en visée) : réduit le balancement, 5 s de réserve */
    breathHeld = scopedNow() && !!Input.sprint && breathT > 0;
    if (breathHeld) breathT = Math.max(0, breathT - dt); else breathT = Math.min(5, breathT + dt * (scopedNow() ? 0.5 : 1.2));
    const load = 1 - Math.min(0.25, cd.weightPenalty || 0);
    const spd = (F.prone ? PRONE_SPD * (F.ads ? 0.6 : 1) : crouch ? CROUCH : sprint ? SPRINT : WALK * (F.ads ? 0.6 : 1)) * load;
    let fx = 0, fz = 0;
    if (Input.up) fz += 1; if (Input.down) fz -= 1; if (Input.right) fx += 1; if (Input.left) fx -= 1;
    if (Input.joy && Input.joy.active) { fx += Input.joy.x || 0; fz += -(Input.joy.y || 0); }
    const len = Math.hypot(fx, fz); I.moving = len > 0.05;
    if (len > 1) { fx /= len; fz /= len; }
    const cy = Math.cos(Cam.yaw), sy = Math.sin(Cam.yaw);
    const dx = (cy * fz - sy * fx) * spd * dt, dz = (sy * fz + cy * fx) * spd * dt;
    mvF = fz; mvS = fx; backward = fz < -0.1 && Math.abs(fz) >= Math.abs(fx) * 0.5;
    const h = F.prone ? PRONE_H : crouch ? 1.2 : TALL;
    const tryMove = (nx, nz) => {
      const gy = gH(nx, nz);
      if (gy - F.y > 0.55) return false;
      if (blocked(nx, Math.max(F.y, gy) + 0.05, nz, h)) return false;
      F.x = nx; F.z = nz; return true;
    };
    curSpeed = spd;
    if (dx || dz) { if (!tryMove(F.x + dx, F.z + dz)) { if (!tryMove(F.x + dx, F.z)) tryMove(F.x, F.z + dz); } }
    F.x = clamp(F.x, 1, MAP_WIDTH * PX - 1); F.z = clamp(F.z, 1, MAP_HEIGHT * PX - 1);
    /* orientation du corps : les jambes suivent le déplacement, le torse suit la visée */
    let target = Cam.yaw;
    if (dx || dz) { let rel = wrap(Math.atan2(dz, dx) - Cam.yaw); if (Math.abs(rel) > Math.PI / 2) rel = wrap(rel + Math.PI); target = Cam.yaw + rel * (sprint ? 0.9 : 0.55); }
    else if (Math.abs(wrap(Cam.yaw - bodyYaw)) < 1.1) target = bodyYaw;
    bodyYaw += wrap(target - bodyYaw) * Math.min(1, dt * ((dx || dz) ? 10 : 6));
    const gy = gH(F.x, F.z);
    if (Input.jump && F.onGround && I.stamina > 10 && !crouch && !F.prone) { F.vy = JUMP; F.onGround = false; I.stamina = Math.max(0, I.stamina - 10); }
    Input.jump = false;
    if (!F.onGround || F.y > gy + 0.05) {
      F.vy -= GRAV * dt; F.y += F.vy * dt;
      if (F.y <= gy) { const impact = -F.vy; F.y = gy; F.vy = 0; F.onGround = true; if (impact > 3) landT = Math.min(1, impact / 9); if (impact > 10) F.damage(Math.round((impact - 10) * 9)); }
      else F.onGround = false;
    } else { F.y += (gy - F.y) * Math.min(1, dt * 14); F.onGround = true; }
    if (sprint && I.moving) I.stamina = Math.max(0, I.stamina - dt * 18); else I.stamina = Math.min(I.maxStamina, I.stamina + dt * 12);
    if (I.stamina <= 0) Input.sprint = false;
    if (I.health < I.maxHealth) I.health = Math.min(I.maxHealth, I.health + dt * 0.8);
    cooldown = Math.max(0, cooldown - dt); healCd = Math.max(0, healCd - dt);
    if (reloadT > 0) { reloadT -= dt; if (reloadT <= 0) { reloadT = 0; finishReload(); } }
    const full = I.currentWeapon && I.currentWeapon.data && ["smg", "lmg"].includes(I.currentWeapon.data.category);
    if (Input.fire && cooldown <= 0 && !sprint && (full || !firePrev)) fireShot();
    firePrev = Input.fire;
    if (flash && flash.intensity > 0) flash.intensity = Math.max(0, flash.intensity - dt * 40);
    threatScan();
    animate(dt);
    rig.root.position.set(F.x, F.y, F.z);
    rig.root.rotation.y = -bodyYaw + Math.PI / 2;
    const first = F.fps || (F.ads && Cam.dist < 0.5);
    rig.head.visible = rig.helmet.visible = !first; rig.chest.visible = !first; rig.armR.sh.visible = rig.armL.sh.visible = !first;
    rig.root.visible = true;
    I.soldier.x = F.x * M2PX; I.soldier.y = F.z * M2PX; I.soldier.z = F.y * M2PX; I.soldier.yaw = Cam.yaw;
    updateHUD(dt);
  };

  /* ==========================================================================
     CAMÉRA
     ========================================================================== */
  F.camera = function (dt, cam) {
    lastCam = cam;
    const I = Infantry;
    curProne += ((F.prone ? 1 : 0) - curProne) * Math.min(1, dt * 6);
    let eye = F.y + EYE - (EYE - EYE_CROUCH) * curCrouch - 0.18 * landT;
    eye += (F.y + EYE_PRONE - eye) * curProne;
    if (I.dead) eye = F.y + 0.5 + Math.max(0, 1.1 - deadT * 1.4);
    /* balancement de la lunette : plus fort debout et en mouvement, atténué allongé / souffle retenu */
    const scoped = scopedNow(); swayT += dt;
    const swK = scoped ? (F.prone ? 0.35 : I.crouching ? 0.7 : 1) * (I.moving ? 3 : 1) * (breathHeld ? 0.1 : 1) * (breathT <= 0 && Input.sprint ? 2 : 1) : 0;
    swayX += ((Math.sin(swayT * 1.3) + Math.sin(swayT * 2.9) * 0.4) * 0.0035 * swK - swayX) * Math.min(1, dt * 8);
    swayY += ((Math.sin(swayT * 1.9 + 1) + Math.sin(swayT * 3.7) * 0.4) * 0.003 * swK - swayY) * Math.min(1, dt * 8);
    const cp = Math.cos(Cam.pitch + swayY);
    Cam.dir.set(cp * Math.cos(Cam.yaw + swayX), Math.sin(Cam.pitch + swayY), cp * Math.sin(Cam.yaw + swayX));
    const first = F.fps || F.ads;
    const zoom = (Infantry.currentWeapon && Infantry.currentWeapon.data && Infantry.currentWeapon.data.scope) || 4;
    const fovT = (scoped ? clamp(Cam.fovBase / zoom, 5, 18) : F.ads ? Math.max(24, Cam.fovBase * 0.5) : Cam.fovBase * (1 + 0.07 * curSprint)) + fovKick * 0.4;
    Cam._fov += (fovT - Cam._fov) * Math.min(1, dt * 12); cam.fov = Cam._fov; cam.updateProjectionMatrix();
    const targetDist = I.dead ? 3.5 : first ? 0.05 : TPS_DIST;
    Cam.dist += (targetDist - Cam.dist) * Math.min(1, dt * 12);
    const rx = -Math.sin(Cam.yaw), rz = Math.cos(Cam.yaw);
    const side = first ? 0 : TPS_SIDE * (1 - curAim), fwd = first ? 0.12 + 0.5 * curProne : 0;
    const ox = F.x + rx * side + Math.cos(Cam.yaw) * fwd, oy = eye + (I.moving && F.onGround && first ? Math.sin(bobT * 2) * 0.012 : 0), oz = F.z + rz * side + Math.sin(Cam.yaw) * fwd;
    let d = Cam.dist;
    if (!first) for (let s = 0.3; s <= d; s += 0.25) {
      if (solidScene(ox - Cam.dir.x * s, oy - Cam.dir.y * s, oz - Cam.dir.z * s, tank())) { d = Math.max(0.2, s - 0.3); break; }
    }
    Cam.pos.set(ox - Cam.dir.x * d, oy - Cam.dir.y * d, oz - Cam.dir.z * d);
    const gm = gH(Cam.pos.x, Cam.pos.z) + 0.25; if (Cam.pos.y < gm) Cam.pos.y = gm;
    cam.position.copy(Cam.pos);
    cam.lookAt(Cam.pos.x + Cam.dir.x, Cam.pos.y + Cam.dir.y, Cam.pos.z + Cam.dir.z);
    if (I.dead) cam.rotateZ(Math.min(0.5, deadT * 0.6));
    cam.updateMatrixWorld(true);
  };

  /* ==========================================================================
     INTÉGRATION
     ========================================================================== */
  F.init = function () {
    if (F._inited || typeof Infantry === "undefined" || typeof Cam === "undefined") return;
    F._inited = true; buildHUD(); spawnAmmoCaches();
    const origCam = Cam.update;
    Cam.update = function (dt, cam) {
      if (F.active && !Infantry.inVehicle) {
        const t = tank(); if (t && t.view) t.view.root.visible = true;
        return F.camera(dt, cam);
      }
      return origCam.call(Cam, dt, cam);
    };
    const origLook = Cam.look;
    if (origLook) Cam.look = function (dx, dy) { if (F.active && !Infantry.inVehicle && scopedNow()) { const k = Math.max(0.12, Cam._fov / Cam.fovBase); return origLook.call(Cam, dx * k, dy * k); } return origLook.call(Cam, dx, dy); };
    const origSniper = Cam.setSniper;
    Cam.setSniper = function (on) { if (F.active && !Infantry.inVehicle) { F.ads = !!on && !Infantry.dead; return; } return origSniper.call(Cam, on); };
    Infantry.exitVehicle = F.exit;
    Infantry.fire = function () { };
    Infantry.reload = function () { if (F.active && !Infantry.dead) startReload(); };
    Infantry.takeDamage = function (a) { F.damage(a); };
    Infantry.toggleCamera = function () { F.fps = !F.fps; Infantry.viewMode = F.fps ? "fps" : "tps"; HUD.toast("Vue : " + (F.fps ? "1re personne" : "3e personne")); };
    const origSwitch = Infantry.switchWeapon;
    Infantry.switchWeapon = function (i) { if (reloadT > 0) { reloadT = 0; reloadWeapon = null; } origSwitch.call(Infantry, i); applyWeaponLook(); };
    Infantry.throwGrenade = F.throwGrenade;
    Infantry.update = function (dt) { if (F.active) F.update(dt); };
    Infantry.foot = F;
  };
  return F;
})();
