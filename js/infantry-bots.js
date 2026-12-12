/* ==========================================================================
   INFANTRY-BOTS.JS — Fantassins IA (alliés / ennemis), en plus des chars IA.
   Le lobby règle séparément le nombre de CHARS et de FANTASSINS par camp
   (ARENA_CFG.enemies / allies = chars ; ARENA_CFG.enemyInf / allyInf = fantassins).

   · Même corps et mêmes animations que le joueur à pied (InfantryBody).
   · IA : avance vers l'objectif adverse, repère l'ennemi le plus proche (soldats,
     joueur, chars), s'arrête pour tirer par rafales, s'accroupit à distance,
     recharge, contourne les obstacles, écarte les coéquipiers.
   · Les fantassins « antichar » tirent de vraies roquettes (obus HEAT) sur les chars ;
     les armes légères ne blessent que les soldats et le joueur à pied.
   · Dégâts reçus : tirs du joueur (hitscan), obus et grenades (explosion de zone),
     tirs des autres soldats IA. Mort animée (3 styles), réapparition si activée.
   · Performances : grille spatiale, IA échelonnée (5 Hz), niveaux de détail par
     distance, ombres limitées aux soldats proches, traceurs dans un seul tampon.
   Solo / hors ligne uniquement (non synchronisé en multijoueur).
   ========================================================================== */
console.log("[TankArena] chargement : infantry-bots.js");

const BotInfantry = (function () {
  "use strict";
  const B = { list: [], enabled: false };
  const WALK = 3.0, RUN = 5.6, CROUCH_SPD = 1.6, RAD = 0.42, HP = 100, CORPSE_TIME = 14, MAX_CORPSES = 36;
  const AI_HZ = 5, CELL = 40;
  const rnd = Math.random, clampN = (v, a, b) => v < a ? a : v > b ? b : v;
  const wrapA = a => { while (a > Math.PI) a -= 6.2831853; while (a < -Math.PI) a += 6.2831853; return a; };
  const gH = (x, z) => groundH(x * M2PX, z * M2PX) * PX;
  let scene = null, camera = null, accT = 0, gridT = 0, grid = new Map(), tanksCache = [], tanksT = 0, nextId = 1, fireSoundBudget = 0;
  const flying = [];
  let tracers = null, tracerPos = null, tracerData = [], parts = [], partTex = null, mixTeams = {};
  const NAT_OF = {};
  /* Difficulté du lobby (debutant → maître) : précision de tir, repérage, distance de vue. */
  const INF_DIFF = {
    debutant:  { precision: 0.40, spot: 0.50, vision: 0.55 },
    facile:    { precision: 0.62, spot: 0.70, vision: 0.75 },
    moyen:     { precision: 1.00, spot: 1.00, vision: 1.00 },
    difficile: { precision: 1.25, spot: 1.20, vision: 1.25 },
    expert:    { precision: 1.50, spot: 1.45, vision: 1.50 },
    maitre:    { precision: 1.75, spot: 1.70, vision: 1.80 }
  };
  function infD() {
    const k = typeof diffKey === "function" ? diffKey() : "moyen";
    return INF_DIFF[k] || INF_DIFF.moyen;
  }
  function rawRange(s) { return s.at ? 130 : s.cat === "sniper" ? 260 : s.cat === "smg" ? 55 : s.cat === "lmg" ? 110 : 90; }
  /* Distance de tir : portée de l'arme × vision. */
  function rangeOf(s) { return rawRange(s) * infD().vision; }
  /* Distance à laquelle un ennemi peut être repéré (vision × spot, un peu au-delà de la portée utile). */
  function lookRange(s) { const D = infD(); return rawRange(s) * D.vision * (0.8 + 0.7 * D.spot); }

  /* ───── Effets : traceurs (un seul LineSegments) et particules (sprites) ───── */
  const MAX_TR = 140, MAX_PART = 120;
  function ensureFx() {
    if (tracers) return;
    tracerPos = new Float32Array(MAX_TR * 6);
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(tracerPos, 3)); g.setDrawRange(0, 0);
    tracers = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0xffc070, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
    tracers.frustumCulled = false; scene.add(tracers);
    const c = document.createElement("canvas"); c.width = c.height = 32; const x = c.getContext("2d");
    const gr = x.createRadialGradient(16, 16, 0, 16, 16, 16); gr.addColorStop(0, "rgba(255,255,255,1)"); gr.addColorStop(1, "rgba(255,255,255,0)"); x.fillStyle = gr; x.fillRect(0, 0, 32, 32);
    partTex = new THREE.CanvasTexture(c);
  }
  function addTracer(a, b) {
    if (tracerData.length >= MAX_TR) return;
    const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, d = Math.hypot(dx, dy, dz) || 1;
    tracerData.push({ ax: a.x, ay: a.y, az: a.z, ux: dx / d, uy: dy / d, uz: dz / d, d, t: 0 });
  }
  function updateTracers(dt) {
    let n = 0;
    for (let i = tracerData.length - 1; i >= 0; i--) {
      const q = tracerData[i]; q.t += dt; const head = q.t * 650, tail = Math.max(0, head - 5);
      if (tail >= q.d) { tracerData.splice(i, 1); continue; }
    }
    for (const q of tracerData) {
      const h = Math.min(q.d, q.t * 650), t0 = Math.max(0, h - 5), o = n * 6;
      tracerPos[o] = q.ax + q.ux * t0; tracerPos[o + 1] = q.ay + q.uy * t0; tracerPos[o + 2] = q.az + q.uz * t0;
      tracerPos[o + 3] = q.ax + q.ux * h; tracerPos[o + 4] = q.ay + q.uy * h; tracerPos[o + 5] = q.az + q.uz * h; n++;
    }
    tracers.geometry.attributes.position.needsUpdate = true; tracers.geometry.setDrawRange(0, n * 2);
  }
  function puff(x, y, z, color, size0, size1, life, vy, additive) {
    if (parts.length >= MAX_PART) return;
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: partTex, color, transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending, opacity: 0.8 }));
    sp.position.set(x, y, z); sp.scale.setScalar(size0); scene.add(sp);
    parts.push({ sp, life, max: life, s0: size0, s1: size1, vy, a: additive ? 0.95 : 0.6 });
  }
  function updateParts(dt) {
    for (let i = parts.length - 1; i >= 0; i--) {
      const p = parts[i]; p.life -= dt;
      if (p.life <= 0) { scene.remove(p.sp); p.sp.material.dispose(); parts.splice(i, 1); continue; }
      const k = 1 - p.life / p.max; p.sp.position.y += p.vy * dt; p.sp.scale.setScalar(p.s0 + (p.s1 - p.s0) * k); p.sp.material.opacity = p.a * (1 - k);
    }
  }

  /* ───── Création / réapparition ───── */
  const CLASS_MIX = [["rifleman", 0.46], ["assault", 0.18], ["support", 0.11], ["antitank", 0.1], ["sniper", 0.09], ["medic", 0.05], ["engineer", 0.03]];
  function pickClass() { let r = rnd(), a = 0; for (const [k, w] of CLASS_MIX) { a += w; if (r < a) return k; } return "rifleman"; }
  function nationFor(team) { return mixTeams[team] || "ger"; }
  function weaponFor(cls, nat) {
    let d = null;
    try { d = InfantryClasses.getPrimaryForNation(cls, nat); } catch (e) { }
    d = d || { name: "Fusil", ammo: 10, rof: 40, damage: 40, range: 400, category: "rifle" };
    return d;
  }
  function spawnPos(team, slot, n) {
    for (let t = 0; t < 12; t++) {
      const sp = getSpawnPoint(team, slot % 8, 8);
      const x = sp.x + (rnd() - 0.5) * 420 + Math.sin(sp.heading) * (-260 - rnd() * 260), y = sp.y + (rnd() - 0.5) * 420 - Math.cos(sp.heading) * (-260 - rnd() * 260);
      const cx = clampN(x, 200, MAP_WIDTH - 200), cy = clampN(y, 200, MAP_HEIGHT - 200);
      if (!obstacleBlocksPoint(cx, cy, 40)) return { x: cx * PX, z: cy * PX, heading: sp.heading };
    }
    const sp = getSpawnPoint(team, slot % 8, 8); return { x: sp.x * PX, z: sp.y * PX, heading: sp.heading };
  }
  function makeSoldier(team, idx, n) {
    const nat = nationFor(team), cls = pickClass(), w = weaponFor(cls, nat), cat = (w.category || "rifle");
    const rig = InfantryBody.build(nat, { skin: (rnd() * 4) | 0 });
    InfantryBody.setWeapon(rig, cat === "at" ? "at" : cat === "smg" ? "smg" : cat === "lmg" ? "lmg" : cat === "sniper" ? "sniper" : "rifle");
    scene.add(rig.root);
    const s = { id: nextId++, team, nat, cls, w, cat: rig.cat, at: rig.cat === "at", hp: HP, state: "alive", deadT: 0, rig, idx, n,
      x: 0, z: 0, y: 0, yaw: 0, bodyYaw: 0, speed: 0, crouch: false, prone: false, moving: false, cool: rnd(), burst: 0, mag: w.ammo || 30, reloadT: 0, reloadMax: 2.6,
      tgt: null, aiT: rnd() * 0.2, detour: 0, detourDir: 1, fireT: 0, flinch: 0, recoil: 0, lateral: (rnd() - 0.5) * 2, run: rnd() < 0.3, S: { prone: false, speed: 0, moving: false, sprint: false, crouch: false, aim: false, air: false, pitch: 0, twist: 0, back: false, strafe: 0, recoil: 0, reload: -1, throwT: -1, land: 0, flinch: 0, dead: -1, deathStyle: 0, hold: false },
      deathStyle: 0, lod: 0, skip: 0, accDt: 0, respawnIn: 0, rocketT: 3 + rnd() * 5, rockets: 4, phaseAim: 0, strafeT: 0, strafeDir: 0 };
    place(s); B.list.push(s); return s;
  }
  function place(s) {
    const p = spawnPos(s.team, s.idx, s.n);
    s.x = p.x; s.z = p.z; s.y = gH(s.x, s.z); s.yaw = s.bodyYaw = -p.heading + Math.PI / 2; s.hp = HP; s.state = "alive"; s.deadT = 0; s.tgt = null; s.mag = s.w.ammo || 30; s.reloadT = 0; s.rockets = 4;
    s.rig.root.position.set(s.x, s.y, s.z); s.rig.root.visible = true; s.rig._lv = -1;
  }

  B.init = function () {
    if (B.enabled || typeof World === "undefined" || !World.S || !World.S.scene || typeof InfantryBody === "undefined") return;
    scene = World.S.scene; camera = World.S.camera; ensureFx();
    const mine = (typeof teamId !== "undefined" && teamId) || "A", other = mine === "A" ? "B" : "A";
    /* nations : le camp du joueur garde la sienne, l'adversaire prend une nation opposée */
    let pn = "ger"; try { pn = InfantryBody.norm(Infantry.nation || "ger"); } catch (e) { }
    const opp = { ger: "rus", rus: "ger", uk: "ger", usa: "ger" };
    mixTeams[mine] = pn; mixTeams[other] = opp[pn] || "rus";
    const na = ARENA_CFG.allyInf | 0, ne = ARENA_CFG.enemyInf | 0;
    for (let i = 0; i < na; i++) makeSoldier(mine, i, na);
    for (let i = 0; i < ne; i++) makeSoldier(other, i, ne);
    B.enabled = B.list.length > 0;
    patchShells();
    console.log("[BotInfantry] " + na + " alliés, " + ne + " ennemis à pied");
  };
  B.count = function (team) { let n = 0; for (const s of B.list) if (s.team === team && s.state === "alive") n++; return n; };
  B.aliveCount = B.count;

  /* ───── Dégâts ───── */
  function damage(s, amount, src, hx, hz) {
    if (s.state !== "alive" || amount <= 0) return;
    s.hp -= amount; s.flinch = 1; puff(s.x, s.y + 1.2, s.z, 0x8a1d12, 0.25, 0.7, 0.35, 0.4, false);
    if (s.hp <= 0) kill(s, src);
  }
  function kill(s, src) {
    s.state = "dead"; s.deadT = 0; s.deathStyle = (rnd() * 3) | 0; s.hp = 0; s.tgt = null;
    if (src === "player") { try { HUD.event("kill", "Fantassin ennemi éliminé"); battleStats.kills++; } catch (e) { } }
    const canRespawn = ARENA_CFG.mode !== "deathmatch" && ARENA_CFG.respawnBots !== false && typeof gameOver !== "undefined" && !gameOver;
    s.respawnIn = canRespawn ? 14 : 0;
    let dead = 0; for (const o of B.list) if (o.state === "dead") dead++;
    if (dead > MAX_CORPSES) { for (const o of B.list) if (o.state === "dead" && o !== s) { o.deadT = Math.max(o.deadT, CORPSE_TIME + 0.01); break; } }
  }
  /* dégâts de zone (obus, grenades) */
  B.blast = function (x, y, z, radius, dmg, srcTeam, src) {
    for (const s of B.list) {
      if (s.state !== "alive" || (srcTeam && s.team === srcTeam)) continue;
      const d = Math.hypot(s.x - x, s.y + 1 - y, s.z - z); if (d > radius) continue;
      damage(s, Math.round(dmg * (1 - d / radius) + 8), src);
      if (s.state === "dead") s.impulse = { x: (s.x - x) / (d || 1), z: (s.z - z) / (d || 1) };
    }
  };
  function patchShells() {
    if (typeof Shell === "undefined" || Shell.prototype._bi) return;
    Shell.prototype._bi = true;
    const orig = Shell.prototype._finish;
    Shell.prototype._finish = function () {
      try {
        if (B.enabled && (this.type === "HE" || this.type === "HEAT" || this.explosionPower > 0.3 || this.type === "APHE")) {
          const R = this.type === "HE" || this.type === "HEAT" ? 4 + (this.explosionPower || 1) * 3 : 2 + (this.explosionPower || 0.5) * 2;
          const tm = this.owner ? this.owner.teamId : null;
          B.blast(this.x * PX, this.z * PX, this.y * PX, R, (this.damage || 60) * 0.9, tm, this.owner === localTank ? "player" : "ai");
        } else if (B.enabled) {
          B.blast(this.x * PX, this.z * PX, this.y * PX, 1.6, (this.damage || 60) * 0.8, this.owner ? this.owner.teamId : null, this.owner === localTank ? "player" : "ai");
        }
      } catch (e) { }
      return orig.apply(this, arguments);
    };
  }

  /* ───── Tir du joueur : rayon contre les soldats (capsule) ───── */
  B.rayHit = function (ox, oy, oz, dx, dy, dz, maxD, ownTeam) {
    const hl = Math.hypot(dx, dz); if (hl < 1e-6) return null;
    const ux = dx / hl, uz = dz / hl;
    let best = null, bt = maxD;
    for (const s of B.list) {
      if (s.state !== "alive" || s.team === ownTeam) continue;
      const cx = s.x - ox, cz = s.z - oz; if (cx * cx + cz * cz > (maxD + 2) * (maxD + 2)) continue;
      const along = cx * ux + cz * uz; if (along < 0) continue;
      const t = along / hl; if (t >= bt) continue;
      const hd = Math.abs(cx * uz - cz * ux), py = oy + dy * t, h = s.prone ? 0.5 : s.crouch ? 1.25 : 1.78;
      if (hd < RAD + 0.08 && py > s.y - 0.05 && py < s.y + h + 0.08) { bt = t; best = { s, t, head: py > s.y + h - 0.3 }; }
    }
    return best;
  };
  B.hurt = function (s, dmg, src) { damage(s, dmg, src || "player"); };
  /* Médecin : soins (joueur médecin → B.nearestWounded / B.healSoldier ; médecins IA → passe automatique) */
  B.nearestWounded = function (x, y, z, r, team) {
    let best = null, bd = r * r;
    for (const s of B.list) { if (s.state !== "alive" || s.team !== team || s.hp >= HP - 1) continue; const d = (s.x - x) * (s.x - x) + (s.z - z) * (s.z - z); if (d < bd) { bd = d; best = s; } }
    return best;
  };
  B.healSoldier = function (s, amt) { if (s && s.state === "alive") { s.hp = Math.min(HP, s.hp + amt); puff(s.x, s.y + 1.4, s.z, 0x5fe08a, 0.6, 0.3, 0.9, 0.5, true); } };
  let medT = 1;
  function medicPass(dt) {
    medT -= dt; if (medT > 0) return; medT = 1.2;
    for (const m of B.list) {
      if (m.cls !== "medic" || m.state !== "alive" || (m.heal || 0) > performance.now()) continue;
      const w = B.nearestWounded(m.x, m.y, m.z, 6, m.team);
      if (w && (w !== m || m.hp < HP * 0.5)) { B.healSoldier(w, 35); m.heal = performance.now() + 4500; }
    }
  }

  /* ───── IA ───── */
  function refreshGrid() {
    grid.clear();
    for (const s of B.list) if (s.state === "alive") { const k = ((s.x / CELL) | 0) * 4096 + ((s.z / CELL) | 0); let a = grid.get(k); if (!a) grid.set(k, a = []); a.push(s); }
  }
  function refreshTanks() {
    tanksCache.length = 0;
    for (const it of items) if (it instanceof Tank && !it.destroyed) tanksCache.push(it);
  }
  function losClear(x0, y0, z0, x1, y1, z1) {
    const dx = x1 - x0, dy = y1 - y0, dz = z1 - z0, d = Math.hypot(dx, dy, dz), n = Math.min(60, Math.ceil(d / 3.5));
    for (let i = 1; i < n; i++) {
      const k = i / n, x = x0 + dx * k, y = y0 + dy * k, z = z0 + dz * k, px = x * M2PX, py = z * M2PX, pz = y * M2PX;
      if (pz <= groundH(px, py) + 3) return false;
      if (obstacleHit3(px, py, pz)) return false;
    }
    return true;
  }
  function pickTarget(s) {
    const D = infD(), R = lookRange(s), ex = s.x, ez = s.z, ey = s.y + 1.5;
    let best = null, bd = R;
    const conceal = (prone, crouch) => prone ? (1.55 - 0.55 * D.spot) : crouch ? (1.22 - 0.22 * D.spot) : 1;
    const consider = (kind, ref, x, y, z, bias) => {
      const d = Math.hypot(x - ex, z - ez) * bias; if (d >= bd) return;
      if (!losClear(ex, ey, ez, x, y, z)) return;
      bd = d; best = { kind, ref, x, y, z, d: Math.hypot(x - ex, z - ez) };
    };
    /* soldats ennemis (grille) — un faible repérage rate plus souvent les cibles basses */
    const cx = (s.x / CELL) | 0, cz = (s.z / CELL) | 0, r = Math.ceil(R / CELL);
    for (let i = -r; i <= r; i++) for (let j = -r; j <= r; j++) {
      const a = grid.get((cx + i) * 4096 + (cz + j)); if (!a) continue;
      for (const o of a) if (o.team !== s.team) consider("soldier", o, o.x, o.y + (o.prone ? 0.35 : o.crouch ? 0.9 : 1.3), o.z, (s.at ? 2.5 : 1) * conceal(o.prone, o.crouch));
    }
    /* chars ennemis */
    if (s.at) for (const t of tanksCache) {
      if (t.teamId === s.team) continue; const p = t.view.root.position;
      consider("tank", t, p.x, p.y + 1.3, p.z, (s.at ? 0.5 : 4) * (1.15 - 0.15 * D.spot));
    }
    /* joueur à pied */
    if (typeof InfantryFoot !== "undefined" && InfantryFoot.isOnFoot() && !Infantry.dead && s.team !== teamId) {
      const w = InfantryFoot.worldPos();
      const prone = !!InfantryFoot.prone, crouch = typeof Infantry !== "undefined" && !!Infantry.crouching;
      consider("player", null, w.x, w.y + (prone ? 0.35 : 1.2), w.z, 0.9 * conceal(prone, crouch));
    }
    return best;
  }
  function objective(s) {
    const other = s.team === "A" ? "B" : "A", c = MAP_LAYOUT.spawn[other];
    return { x: c[0] * PX + s.lateral * 30, z: c[1] * PX + s.lateral * 20 };
  }
  function nearTank(x, z) {
    for (const t of tanksCache) { const p = t.view.root.position, dx = p.x - x, dz = p.z - z; if (dx * dx + dz * dz < 20) return { x: p.x, z: p.z }; }
    return null;
  }

  function think(s) {                                                      // décision (5 Hz)
    s.tgt = pickTarget(s);
    const R = rangeOf(s);
    if (s.tgt) {
      const d = s.tgt.d;
      s.engage = d < R;
      s.prone = s.engage && s.cat === "sniper" && d > 60;
      s.crouch = !s.prone && s.engage && d > 40 && s.strafeT <= 0 && (s.id % 3 !== 0);
      if (s.engage && rnd() < 0.3) { s.strafeT = 0.6 + rnd(); s.strafeDir = rnd() < 0.5 ? -1 : 1; }
    } else { s.engage = false; s.crouch = false; s.prone = false; }
    s.run = !s.tgt || (s.tgt.d > R * 1.4); if (s.prone) s.run = false;
  }

  function step(s, dt, now) {
    s.deadT += (s.state === "dead" ? dt : 0);
    const S = s.S;
    if (s.state === "dead") {
      if (s.impulse) { s.x += s.impulse.x * 3 * dt * Math.max(0, 1 - s.deadT * 2); s.z += s.impulse.z * 3 * dt * Math.max(0, 1 - s.deadT * 2); }
      S.dead = s.deadT; S.deathStyle = s.deathStyle; InfantryBody.pose(s.rig, S, dt); s.rig.root.position.set(s.x, gH(s.x, s.z), s.z);
      if (s.deadT > CORPSE_TIME - 1.5) s.rig.root.position.y -= (s.deadT - (CORPSE_TIME - 1.5)) * 0.5;      // s'enfonce avant de disparaître
      if (s.deadT > CORPSE_TIME) { if (s.respawnIn > 0 && !gameOver) { place(s); S.dead = -1; } else { s.rig.root.visible = false; s.hidden = true; } }
      return;
    }
    s.aiT -= dt; if (s.aiT <= 0) { s.aiT = (1 / AI_HZ) * (1.35 - 0.35 * infD().spot) + rnd() * 0.05; think(s); }
    s.strafeT -= dt; s.cool -= dt; s.fireT -= dt;
    s.flinch = Math.max(0, s.flinch - dt * 4); s.recoil = Math.max(0, s.recoil - dt * 9);
    /* déplacement */
    let gx, gz, speed = 0, face = s.yaw;
    const t = s.tgt;
    if (t) { face = Math.atan2(t.z - s.z, t.x - s.x); }
    if (t && s.engage) {
      speed = s.prone ? 0 : s.strafeT > 0 ? CROUCH_SPD * 0.9 : 0; gx = s.x + Math.cos(face + s.strafeDir * Math.PI / 2); gz = s.z + Math.sin(face + s.strafeDir * Math.PI / 2);
      if (t.d < 18 && !s.at) { speed = CROUCH_SPD; gx = s.x - Math.cos(face); gz = s.z - Math.sin(face); }        // trop près : recule
    } else {
      const o = t ? { x: t.x, z: t.z } : objective(s); gx = o.x; gz = o.z; face = Math.atan2(gz - s.z, gx - s.x);
      speed = s.crouch ? CROUCH_SPD : (s.run ? RUN : WALK);
      if (Math.hypot(gx - s.x, gz - s.z) < 6) speed = 0;
    }
    let mx = 0, mz = 0;
    if (speed > 0) {
      let hdg = Math.atan2(gz - s.z, gx - s.x);
      if (s.detour > 0) { s.detour -= dt; hdg += s.detourDir * 1.2; }
      mx = Math.cos(hdg) * speed * dt; mz = Math.sin(hdg) * speed * dt;
    }
    /* séparation entre soldats (grille) et avec les chars */
    const cx = (s.x / CELL) | 0, cz = (s.z / CELL) | 0;
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const a = grid.get((cx + i) * 4096 + (cz + j)); if (!a) continue; for (const o of a) { if (o === s) continue; const dx = s.x - o.x, dz = s.z - o.z, d2 = dx * dx + dz * dz; if (d2 < 1.2 && d2 > 1e-4) { const d = Math.sqrt(d2); mx += dx / d * 1.6 * dt; mz += dz / d * 1.6 * dt; } } }
    const tk = nearTank(s.x + mx, s.z + mz); if (tk) { const dx = s.x - tk.x, dz = s.z - tk.z, d = Math.hypot(dx, dz) || 1; mx += dx / d * 3 * dt; mz += dz / d * 3 * dt; }
    if (mx || mz) {
      const nx = clampN(s.x + mx, 2, MAP_WIDTH * PX - 2), nz = clampN(s.z + mz, 2, MAP_HEIGHT * PX - 2), ny = gH(nx, nz);
      const blocked = ny - s.y > 0.6 || obstacleHit3(nx * M2PX, nz * M2PX, (ny + 0.9) * M2PX) || obstacleHit3(nx * M2PX, nz * M2PX, (ny + 1.6) * M2PX);
      if (blocked) { if (s.detour <= 0) { s.detour = 0.8 + rnd() * 1.2; s.detourDir = rnd() < 0.5 ? -1 : 1; } }
      else { s.x = nx; s.z = nz; }
    }
    s.moving = speed > 0 && (mx || mz) ? true : false; s.speed = speed;
    const gy = gH(s.x, s.z); s.y += (gy - s.y) * Math.min(1, dt * 12);
    s.yaw += wrapA(face - s.yaw) * Math.min(1, dt * (s.engage ? 9 : 5));
    const moveDir = (mx || mz) ? Math.atan2(mz, mx) : s.bodyYaw; let relMove = wrapA(moveDir - s.yaw);
    const legYaw = (mx || mz) ? (Math.abs(relMove) > Math.PI / 2 ? wrapA(moveDir + Math.PI) : moveDir) : s.bodyYaw;
    s.bodyYaw += wrapA(legYaw - s.bodyYaw) * Math.min(1, dt * 8);
    /* tir */
    if (t && s.engage) fireLogic(s, t, dt);
    /* animation */
    S.prone = s.prone; S.speed = s.speed; S.moving = s.moving; S.sprint = s.moving && s.run && !s.engage; S.crouch = s.crouch && !s.prone; S.aim = !!(t && s.engage && !S.sprint);
    S.pitch = t ? Math.atan2(t.y - (s.y + 1.4), t.d || 20) : 0; S.twist = clampN(wrapA(s.yaw - s.bodyYaw), -1.2, 1.2); S.back = false; S.strafe = s.strafeT > 0 ? s.strafeDir : 0;
    S.recoil = s.recoil; S.flinch = s.flinch; S.hold = s.moving && !S.aim; S.dead = -1;
    S.reload = s.reloadT > 0 ? 1 - s.reloadT / s.reloadMax : -1;
    InfantryBody.pose(s.rig, S, dt);
    s.rig.root.position.set(s.x, s.y, s.z); s.rig.root.rotation.y = -s.bodyYaw + Math.PI / 2;
  }

  function muzzleWorld(s, out) {
    s.rig.root.updateMatrixWorld(true); return out.setFromMatrixPosition(s.rig.muzzleAnchor.matrixWorld);
  }
  const _mz = new THREE.Vector3();
  function fireLogic(s, t, dt) {
    if (s.reloadT > 0) { s.reloadT -= dt; if (s.reloadT <= 0) { s.reloadT = 0; s.mag = s.w.ammo || 30; } return; }
    if (s.cool > 0 || s.fireT > 0) return;
    const mul = infD().precision, d = t.d;
    if (s.at) {                                                    // roquette sur un char, sinon tir léger
      if (t.kind === "tank" && d <= 130) {
        s.rocketT -= dt; if (s.rocketT > 0) return;
        fireRocket(s, t, d, mul); s.rocketT = 6 + rnd() * 4; s.cool = 1.2; if (--s.rockets <= 0) { s.reloadT = s.reloadMax = 7; s.rockets = 4; }
        return;
      }
      if (t.kind !== "tank") fireSmall(s, t, d, mul);
      return;
    }
    if (t.kind === "tank") return;                                 // les armes légères ne perforent pas un char : on ne gaspille pas les balles
    fireSmall(s, t, d, mul);
  }
  function fireSmall(s, t, d, mul) {
    const rof = s.at ? 40 : (s.w.rof || 60), burstLen = s.cat === "lmg" ? 8 : s.cat === "smg" ? 6 : 1;
    s.mag--; s.recoil = 1; s.cool = 60 / Math.min(rof, 700) * (s.cat === "rifle" ? 2.2 : 1) * (0.9 + rnd() * 0.3);
    if (--s.burst <= 0) { s.burst = burstLen; s.fireT = (s.cat === "rifle" ? 0.4 : 0.8) + rnd() * 1.1; }
    if (s.mag <= 0) { s.reloadT = s.reloadMax = 2.4 + rnd() * 0.6; }
    const mz = muzzleWorld(s, _mz);
    const pHit = s.cat === "sniper" ? clampN((0.92 - d * 0.0009) * mul * (s.prone ? 1.0 : 0.6) * (t.kind === "player" ? 0.8 : 1), 0.1, 0.95) : clampN((0.62 - d * 0.0042) * mul * (s.crouch ? 1.12 : 1) * (s.moving ? 0.6 : 1) * (t.kind === "player" ? 0.7 : 1), 0.04, 0.8);
    const hit = rnd() < pHit, e = hit ? 0 : (0.8 + rnd() * 2.4) * (rnd() < 0.5 ? -1 : 1);
    const tx = t.x + (hit ? 0 : -(t.z - s.z) / (d || 1) * e), tz = t.z + (hit ? 0 : (t.x - s.x) / (d || 1) * e), ty = t.y + (hit ? 0 : (rnd() - 0.8) * 0.8);
    addTracer({ x: mz.x, y: mz.y, z: mz.z }, { x: tx, y: ty, z: tz });
    s.rig.muzzle.material.opacity = 1;
    puff(mz.x, mz.y, mz.z, 0xffc060, 0.35 + rnd() * 0.2, 0.1, 0.07, 0, true);
    if (fireSoundBudget > 0 && camera && Math.hypot(camera.position.x - s.x, camera.position.z - s.z) < 150) { fireSoundBudget--; try { playFireSound(s.x * M2PX, s.z * M2PX, 6); } catch (e2) { } }
    if (hit) {
      const dmg = (s.at ? 28 : (s.w.damage || 30)) * (0.5 + rnd() * 0.5);
      if (t.kind === "soldier") { damage(t.ref, dmg, "ai"); }
      else if (t.kind === "player") { try { InfantryFoot.damage(Math.round(dmg * 0.5), s.x, s.z); } catch (e3) { } }
      puff(tx, ty, tz, 0xb89a7a, 0.3, 0.9, 0.4, 0.5, false);
    } else puff(tx, Math.max(ty - 1, gH(tx, tz) + 0.1), tz, 0xa89878, 0.3, 1.0, 0.45, 0.6, false);
  }
  function fireRocket(s, t, d, mul) {
    if (typeof Shell === "undefined") return;
    const mz = muzzleWorld(s, _mz), cal = 80;
    const ex = (rnd() - 0.5) * (1.2 + d * 0.03) / mul, ez = (rnd() - 0.5) * (1.2 + d * 0.03) / mul;
    const dx = t.x + ex - mz.x, dz = t.z + ez - mz.z, dy = t.y - mz.y + 4.9 * Math.pow(d / 110, 2) * 1.2;
    const len = Math.hypot(dx, dy, dz) || 1, dir = { x: dx / len, y: dy / len, z: dz / len };
    const ammoData = { muzzleVelocity: 110, mass: 2.5, caliber: cal, drag: 0.55, penetration: (s.w.penetration || 120), damage: s.w.damage || 150, explosion: 1.4, fuze: true, heat: true, name: s.w.name || "Roquette" };
    const owner = { teamId: s.team, _playerName: "Fantassin antichar", _tankKey: "Fantassin", isBotSoldier: true, remote: false, x: s.x * M2PX, y: s.z * M2PX };
    try {
      const sh = new Shell({ x: mz.x * M2PX, y: mz.z * M2PX, z: mz.y * M2PX, dx: dir.x, dy: dir.z, dz: dir.y }, "HEAT", owner, { ammo: { HEAT: ammoData } }, { x: 0, y: 0 });
      flying.push(sh);
      puff(s.x - dir.x * 1.2, s.y + 1.2, s.z - dir.z * 1.2, 0xcccccc, 0.6, 2.6, 1.1, 0.3, false);
      puff(mz.x, mz.y, mz.z, 0xffb060, 0.9, 0.2, 0.12, 0, true);
      s.recoil = 2; try { playExplosionSound(s.x * M2PX, s.z * M2PX); } catch (e) { }
    } catch (e) { console.error("[BotInfantry] tir antichar :", e); }
  }

  /* ───── Boucle principale ───── */
  const _cp = new THREE.Vector3();
  B.update = function (dt) {
    if (!B.enabled) return;
    if (typeof Game !== "undefined" && Game.paused && !(typeof Net !== "undefined" && Net.on)) return;
    dt = Math.min(dt, 0.1); fireSoundBudget = 3;
    gridT -= dt; if (gridT <= 0) { gridT = 0.2; refreshGrid(); }
    tanksT -= dt; if (tanksT <= 0) { tanksT = 0.25; refreshTanks(); }
    camera.getWorldPosition(_cp);
    for (const s of B.list) {
      if (s.hidden) continue;
      const dx = s.x - _cp.x, dz = s.z - _cp.z, d2 = dx * dx + dz * dz;
      const lv = d2 > 300 * 300 ? 2 : d2 > 140 * 140 ? 1 : 0;
      InfantryBody.setDetail(s.rig, lv); InfantryBody.setShadow(s.rig, d2 < 70 * 70);
      s.accDt += dt;
      /* loin de la caméra : on anime une image sur 3 (la logique, elle, reste complète) */
      const every = lv === 0 ? 1 : lv === 1 ? 3 : 6;
      if (++s.skip < every) { if (s.state === "alive") s.aiT -= 0; continue; }
      s.skip = 0; const sdt = Math.min(s.accDt, 0.2); s.accDt = 0;
      step(s, sdt, performance.now());
    }
    for (let i = flying.length - 1; i >= 0; i--) {                  // traînée de fumée des roquettes
      const sh = flying[i];
      if (sh.explode || items.indexOf(sh) === -1) { flying.splice(i, 1); continue; }
      puff(sh.x * PX + (rnd() - 0.5) * 0.2, sh.z * PX, sh.y * PX + (rnd() - 0.5) * 0.2, 0xd8d8d8, 0.5, 2.2, 1.6, 0.4, false);
      puff(sh.x * PX, sh.z * PX, sh.y * PX, 0xff9a40, 0.7, 0.2, 0.06, 0, true);
    }
    medicPass(dt);
    updateTracers(dt); updateParts(dt);
  };
  /* positions pour la mini-carte : { x, y (px), team } des soldats vivants */
  B.minimap = function () { const out = []; for (const s of B.list) if (s.state === "alive") out.push({ x: s.x * M2PX, y: s.z * M2PX, team: s.team }); return out; };
  return B;
})();
