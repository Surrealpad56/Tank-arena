/* ==========================================================================
   INFANTRY-FOOT.JS — Mode « à pied » : sortie / entrée du char (touche F),
   déplacement (ZQSD/WASD, sprint, accroupi, saut), caméra 3e personne,
   visée à la souris, tir au fusil (hitscan avec balistique simple et traceur).
   Chargé APRÈS infantry*.js : remplace update / exitVehicle / fire de Infantry.
   Unités : scène en mètres (X, Y haut, Z) ; simulation en pixels (x, y, z=haut).
   ========================================================================== */
console.log("[TankArena] chargement : infantry-foot.js");

const InfantryFoot = (function () {
  "use strict";
  const F = { active: false, ads: false, x: 0, y: 0, z: 0, vy: 0, onGround: true, hitFlash: 0 };
  const EYE = 1.62, EYE_CROUCH = 1.05, RADIUS = 0.35, TALL = 1.75;
  const WALK = 4.0, SPRINT = 7.2, CROUCH = 2.0, JUMP = 5.2, GRAV = 19.6;
  const TPS_DIST = 3.4, TPS_SIDE = 0.55;
  let cooldown = 0, firePrev = false, tracers = [], flash = null, mesh = null, gun = null;
  let bobT = 0, hitMarkT = 0;

  const gH = (x, z) => groundH(x * M2PX, z * M2PX) * PX;               // hauteur du sol (m) en scène
  function solidScene(x, y, z, ignoreTank) {                           // point solide ? (coords scène)
    const px = x * M2PX, py = z * M2PX, pz = y * M2PX;
    if (pz <= groundH(px, py)) return { kind: "ground" };
    if (obstacleHit3(px, py, pz)) return { kind: "obstacle" };
    for (const it of items) if (it instanceof Tank && !it.destroyed) {
      if (ignoreTank && it === ignoreTank) continue;
      const h = it.hitTest(px, py, pz, 0.1); if (h) return { kind: "tank", target: it, hit: h };
    }
    return null;
  }
  /* le corps (3 hauteurs) touche-t-il un obstacle ou un char à (x,z) pour des pieds en y ? */
  function blocked(x, y, z, h) {
    for (const k of [0.45, h * 0.5, h - 0.1]) {
      for (const [ox, oz] of [[0, 0], [RADIUS, 0], [-RADIUS, 0], [0, RADIUS], [0, -RADIUS]]) {
        const s = solidScene(x + ox, y + k, z + oz);
        if (s && s.kind !== "ground") return true;
      }
    }
    return false;
  }
  const tank = () => (typeof localTank !== "undefined" ? localTank : null);
  const tankPos = t => t.view.root.position;
  F.isOnFoot = () => !!(Infantry.enabled && !Infantry.inVehicle && !Infantry.dead && F.active);

  /* ───── Corps du soldat ───── */
  function ensureMesh() {
    if (mesh || !World || !World.S) return;
    mesh = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.9, 0.3), new THREE.MeshStandardMaterial({ color: 0x4a5a3c, roughness: .9 }));
    body.position.y = 1.0;
    const legs = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.62, 0.26), new THREE.MeshStandardMaterial({ color: 0x3b3f33, roughness: .9 }));
    legs.position.y = 0.31;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.15, 10, 8), new THREE.MeshStandardMaterial({ color: 0xc9a07c, roughness: .8 }));
    head.position.y = 1.62;
    const helm = new THREE.Mesh(new THREE.SphereGeometry(0.17, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x4c5444, roughness: .7 }));
    helm.position.y = 1.66;
    gun = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.08, 1.05), new THREE.MeshStandardMaterial({ color: 0x2a2520, roughness: .6 }));
    gun.position.set(0.22, 1.2, 0.45);
    mesh.add(body, legs, head, helm, gun);
    mesh.traverse(o => { o.castShadow = true; o.frustumCulled = false; });
    mesh.visible = false;
    World.S.scene.add(mesh);
    flash = new THREE.PointLight(0xffc060, 0, 8); World.S.scene.add(flash);
  }

  /* ───── Entrée / sortie ───── */
  F.exit = function () {
    const t = tank(); if (!t || t.destroyed || !Infantry.inVehicle) return false;
    ensureMesh();
    const r = tankPos(t); let placed = false;
    for (let i = 0; i < 12 && !placed; i++) {
      const a = Cam.yaw + Math.PI / 2 + i * Math.PI / 6 * (i % 2 ? 1 : -1);
      const x = r.x + Math.cos(a) * 4.2, z = r.z + Math.sin(a) * 4.2, y = gH(x, z);
      if (!blocked(x, y + 0.05, z, TALL)) { F.x = x; F.z = z; F.y = y; placed = true; }
    }
    if (!placed) { F.x = r.x + 5; F.z = r.z; F.y = gH(F.x, F.z); }
    F.vy = 0; F.onGround = true; F.active = true; F.ads = false;
    Infantry.inVehicle = false; Infantry.vehicle = null;
    if (Cam.sniper) Cam.setSniper(false);
    if (mesh) mesh.visible = true;
    const a = document.getElementById("aim"); if (a) a.style.opacity = 1;
    HUD.toast("À pied — F près du char pour remonter");
    return true;
  };
  F.nearTank = function () {
    const t = tank(); if (!t || t.destroyed) return false;
    const r = tankPos(t); return Math.hypot(r.x - F.x, r.z - F.z) < 7;
  };
  F.enter = function () {
    const t = tank(); if (!t || Infantry.inVehicle) return false;
    if (t.destroyed) { HUD.toast("Char détruit"); return false; }
    if (!F.nearTank()) { HUD.toast("Trop loin du char"); return false; }
    F.active = false; F.ads = false; Infantry.inVehicle = true; Infantry.vehicle = t;
    if (mesh) mesh.visible = false;
    document.body.classList.remove("onfoot");
    HUD.toast("Entré dans le char");
    return true;
  };
  F.toggle = function () { return Infantry.inVehicle ? F.exit() : F.enter(); };

  /* ───── Tir ───── */
  function muzzlePos(out) {
    const eye = F.y + (Infantry.crouching ? EYE_CROUCH : EYE);
    const cy = Math.cos(Cam.yaw), sy = Math.sin(Cam.yaw);
    return out.set(F.x + cy * 0.6 - sy * 0.2, eye - 0.15, F.z + sy * 0.6 + cy * 0.2);
  }
  function fireShot() {
    const w = Infantry.currentWeapon; if (!w) return;
    if (w.ammo <= 0) { if (w.reserve > 0) Infantry.reload(); else HUD.toast("Plus de munitions"); cooldown = 0.4; return; }
    const d = w.data || {}, rof = d.rof || 60;
    w.ammo--; cooldown = 60 / rof; Infantry.fireAnim = 0.12;
    const spread = (F.ads ? 0.002 : 0.009) + (Infantry.moving ? 0.012 : 0) + (d.recoil || 1) * 0.002;
    const dir = new THREE.Vector3().copy(Cam.dir);
    dir.x += (Math.random() - .5) * spread * 2; dir.y += (Math.random() - .5) * spread * 2; dir.z += (Math.random() - .5) * spread * 2; dir.normalize();
    /* 1) point visé depuis la caméra (comme le viseur) */
    const O = Cam.pos, maxD = Math.min(900, (d.range || 500) * 1.4);
    let hitT = maxD, hit = null;
    for (let t = 1.2; t < maxD; t += t < 50 ? 0.5 : 1.5) {
      const s = solidScene(O.x + dir.x * t, O.y + dir.y * t, O.z + dir.z * t);
      if (s) { hitT = t; hit = s; break; }
    }
    const tp = new THREE.Vector3(O.x + dir.x * hitT, O.y + dir.y * hitT, O.z + dir.z * hitT);
    /* 2) traceur depuis le canon */
    const m = muzzlePos(new THREE.Vector3());
    addTracer(m, tp);
    if (flash) { flash.position.copy(m); flash.intensity = 2.5; }
    Cam.shake && Cam.shake(0.04);
    if (hit) {
      if (typeof FX !== "undefined" && FX.impact) { try { FX.impact(tp.x * M2PX, tp.z * M2PX, tp.y * M2PX, hit.kind === "tank" ? "metal" : "dirt"); } catch (e) { } }
      if (hit.kind === "tank" && hit.target) {
        hitMarkT = 0.18;
        const tg = hit.target;
        if (tg !== tank() && tg.teamId !== tank().teamId && typeof tg.takeHit === "function") { /* dégâts d'arme légère négligeables sur un blindé */ }
        else if (tg === tank()) { /* tir sur son propre char : ignoré */ }
      }
    }
    if (w.ammo === 0 && w.reserve > 0) HUD.toast("Rechargez (R)");
  }
  function addTracer(a, b) {
    const g = new THREE.BufferGeometry().setFromPoints([a.clone(), b.clone()]);
    const line = new THREE.Line(g, new THREE.LineBasicMaterial({ color: 0xffd27a, transparent: true, opacity: .9 }));
    line.frustumCulled = false; World.S.scene.add(line); tracers.push({ line, life: 0.07 });
  }

  /* ───── Mise à jour (appelée à chaque image) ───── */
  F.update = function (dt) {
    if (!F.active || Infantry.inVehicle) { if (mesh) mesh.visible = false; return; }
    const I = Infantry;
    ensureMesh();
    if (I.dead) { if (mesh) mesh.visible = false; return; }
    if (Game.paused) return;
    const crouch = !!Input.crouch, sprint = !!Input.sprint && !crouch && I.stamina > 0 && !F.ads;
    I.crouching = crouch; I.sprinting = sprint;
    const spd = crouch ? CROUCH : sprint ? SPRINT : WALK * (F.ads ? 0.6 : 1);
    let fx = 0, fz = 0;
    if (Input.up) fz += 1; if (Input.down) fz -= 1; if (Input.right) fx += 1; if (Input.left) fx -= 1;
    if (Input.joy && Input.joy.active) { fx += Input.joy.x || 0; fz += -(Input.joy.y || 0); }
    const len = Math.hypot(fx, fz); I.moving = len > 0.05;
    if (len > 1) { fx /= len; fz /= len; }
    const cy = Math.cos(Cam.yaw), sy = Math.sin(Cam.yaw);
    const dx = (cy * fz - sy * fx) * spd * dt, dz = (sy * fz + cy * fx) * spd * dt;
    const h = crouch ? 1.2 : TALL;
    /* déplacement par axe avec marche d'escalier (0.45 m) */
    const tryMove = (nx, nz) => {
      const gy = gH(nx, nz);
      if (gy - F.y > 0.55) return false;                               // pente trop raide
      if (blocked(nx, Math.max(F.y, gy) + 0.05, nz, h)) return false;
      F.x = nx; F.z = nz; return true;
    };
    if (dx || dz) { if (!tryMove(F.x + dx, F.z + dz)) { if (!tryMove(F.x + dx, F.z)) tryMove(F.x, F.z + dz); } }
    F.x = clamp(F.x, 1, MAP_WIDTH * PX - 1); F.z = clamp(F.z, 1, MAP_HEIGHT * PX - 1);
    /* verticalité */
    const gy = gH(F.x, F.z);
    if (Input.jump && F.onGround && I.stamina > 10 && !crouch) { F.vy = JUMP; F.onGround = false; I.stamina = Math.max(0, I.stamina - 10); }
    Input.jump = false;
    if (!F.onGround || F.y > gy + 0.05) {
      F.vy -= GRAV * dt; F.y += F.vy * dt;
      if (F.y <= gy) { F.y = gy; F.vy = 0; F.onGround = true; }
      else F.onGround = false;
    } else { F.y += (gy - F.y) * Math.min(1, dt * 14); F.onGround = true; }
    /* endurance */
    if (sprint && I.moving) I.stamina = Math.max(0, I.stamina - dt * 18); else I.stamina = Math.min(I.maxStamina, I.stamina + dt * 12);
    if (I.stamina <= 0) Input.sprint = false;
    /* tir */
    cooldown = Math.max(0, cooldown - dt);
    if (I.fireAnim > 0) I.fireAnim = Math.max(0, I.fireAnim - dt);
    const full = (I.currentWeapon && I.currentWeapon.data && ["smg", "lmg"].includes(I.currentWeapon.data.category));
    if (Input.fire && cooldown <= 0 && (full || !firePrev)) fireShot();
    firePrev = Input.fire;
    /* effets */
    for (let i = tracers.length - 1; i >= 0; i--) { const t = tracers[i]; t.life -= dt; if (t.life <= 0) { World.S.scene.remove(t.line); t.line.geometry.dispose(); t.line.material.dispose(); tracers.splice(i, 1); } else t.line.material.opacity = t.life / 0.07; }
    if (flash && flash.intensity > 0) flash.intensity = Math.max(0, flash.intensity - dt * 40);
    hitMarkT = Math.max(0, hitMarkT - dt);
    /* modèle */
    bobT += I.moving ? dt * (sprint ? 11 : 7) : 0;
    mesh.position.set(F.x, F.y + (I.moving && F.onGround ? Math.abs(Math.sin(bobT)) * 0.04 : 0), F.z);
    mesh.rotation.y = -Cam.yaw + Math.PI / 2;
    mesh.scale.y = crouch ? 0.72 : 1;
    mesh.visible = !(F.ads && Cam.dist < 0.5);
    const aim = document.getElementById("aim"); if (aim) aim.classList.toggle("possible", hitMarkT > 0);
    Infantry.soldier.x = F.x * M2PX; Infantry.soldier.y = F.z * M2PX; Infantry.soldier.z = F.y * M2PX; Infantry.soldier.yaw = Cam.yaw;
  };

  /* ───── Caméra ───── */
  F.camera = function (dt, cam) {
    const I = Infantry, crouch = I.crouching;
    const eye = F.y + (crouch ? EYE_CROUCH : EYE);
    const cp = Math.cos(Cam.pitch);
    Cam.dir.set(cp * Math.cos(Cam.yaw), Math.sin(Cam.pitch), cp * Math.sin(Cam.yaw));
    const fovT = F.ads ? Math.max(22, Cam.fovBase * 0.45) : Cam.fovBase * (I.sprinting ? 1.08 : 1);
    Cam._fov += (fovT - Cam._fov) * Math.min(1, dt * 12); cam.fov = Cam._fov; cam.updateProjectionMatrix();
    const targetDist = F.ads ? 0.05 : TPS_DIST;
    Cam.dist += (targetDist - Cam.dist) * Math.min(1, dt * 12);
    const rx = -Math.sin(Cam.yaw), rz = Math.cos(Cam.yaw);            // droite de la caméra
    const side = F.ads ? 0 : TPS_SIDE;
    const ox = F.x + rx * side, oy = eye, oz = F.z + rz * side;
    let d = Cam.dist;
    for (let s = 0.3; s <= d; s += 0.25) {                              // collision caméra
      if (solidScene(ox - Cam.dir.x * s, oy - Cam.dir.y * s, oz - Cam.dir.z * s, tank())) { d = Math.max(0.2, s - 0.3); break; }
    }
    Cam.pos.set(ox - Cam.dir.x * d, oy - Cam.dir.y * d, oz - Cam.dir.z * d);
    const gm = gH(Cam.pos.x, Cam.pos.z) + 0.3; if (Cam.pos.y < gm) Cam.pos.y = gm;
    cam.position.copy(Cam.pos);
    cam.lookAt(Cam.pos.x + Cam.dir.x, Cam.pos.y + Cam.dir.y, Cam.pos.z + Cam.dir.z);
    cam.updateMatrixWorld(true);
  };

  /* ───── Intégration ───── */
  F.init = function () {
    if (F._inited || typeof Infantry === "undefined" || typeof Cam === "undefined") return;
    F._inited = true;
    const origCam = Cam.update;
    Cam.update = function (dt, cam) {
      if (F.active && !Infantry.inVehicle && !Infantry.dead) {
        document.body.classList.add("onfoot");
        const t = tank(); if (t && t.view) t.view.root.visible = true;
        return F.camera(dt, cam);
      }
      return origCam.call(Cam, dt, cam);
    };
    const origSniper = Cam.setSniper;
    Cam.setSniper = function (on) { if (F.active && !Infantry.inVehicle) { F.ads = !!on; return; } return origSniper.call(Cam, on); };
    Infantry.exitVehicle = F.exit;
    Infantry.fire = function () { };                                    // le tir est géré dans F.update (cadence)
    const origUpdate = Infantry.update;
    Infantry.update = function (dt, input) { if (F.active) F.update(dt); else if (!Infantry.inVehicle) { /* ancien mode désactivé */ } };
    Infantry.toggleCamera = function () { };
    Infantry.foot = F;
  };
  return F;
})();
