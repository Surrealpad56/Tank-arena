/* ==========================================================================
   NET-INFANTRY.JS — Fantassins en multijoueur.
   · chaque joueur à pied diffuse son état (~20 Hz : position, orientation, posture, arme) ;
   · les autres le voient sous forme de soldat articulé (InfantryBody), avec son pseudo (bleu = allié, rouge = ennemi) ;
   · les tirs sont diffusés (traceur, son) ; le TIREUR décide de la touche (même principe que pour les chars)
     et envoie les dégâts à la victime (« ih ») ; grenades (« ib »), soins du médecin (« hl »), éliminations (« ik »).
   Chargé après net.js et infantry-foot.js.
   ========================================================================== */
console.log("[TankArena] chargement : net-infantry.js");

const NetInf = (function () {
  "use strict";
  const X = { peers: new Map() };
  const r1 = v => Math.round(v * 10) / 10, r2 = v => Math.round(v * 100) / 100;
  const wrap = a => { while (a > Math.PI) a -= 6.2831853; while (a < -Math.PI) a += 6.2831853; return a; };
  const F = () => InfantryFoot;
  const send = o => { if (typeof Net !== "undefined" && Net.send) Net.send(o); };
  X.on = () => typeof Net !== "undefined" && Net.on && !!Net.id;
  const nameOf = id => { if (id === Net.id) return localTank && localTank._playerName || "Vous"; const t = Net.peers.get(id); return t && t._playerName || "Un joueur"; };
  const teamOf = id => { const t = Net.peers.get(id); return t ? t.teamId : null; };
  const myTeam = () => (typeof localTank !== "undefined" && localTank ? localTank.teamId : "A");
  const scene = () => World.S.scene;
  const H_STAND = 1.78, H_CROUCH = 1.25, H_PRONE = 0.5, R_HIT = 0.45;

  /* ───── Émission ───── */
  let wasFoot = false;
  X.tick = function () {
    if (!X.on() || typeof InfantryFoot === "undefined") return;
    const foot = F().isOnFoot();
    if (foot) {
      const s = F().netState();
      const fl = (s.moving ? 1 : 0) | (s.sprint ? 2 : 0) | (s.crouch ? 4 : 0) | (s.prone ? 8 : 0) | (s.ads ? 16 : 0) | (s.dead ? 32 : 0) | (s.air ? 64 : 0) | (s.back ? 128 : 0);
      send({ t: "f", x: r1(s.x), y: r2(s.y), z: r1(s.z), yw: r2(s.yaw), pt: r2(s.pitch), fl, sp: r1(s.speed), sx: r1(s.strafe), w: s.cat, n: s.nation, ds: s.ds, hp: Math.round(s.hp) });
      wasFoot = true;
    } else if (wasFoot) { send({ t: "f", off: 1 }); wasFoot = false; }
  };

  /* ───── Soldats distants ───── */
  function tagSprite(name, team) {
    const c = document.createElement("canvas"); c.width = 256; c.height = 56; const g = c.getContext("2d");
    g.font = "700 30px sans-serif"; g.textAlign = "center"; g.textBaseline = "middle";
    g.lineWidth = 6; g.strokeStyle = "rgba(0,0,0,.75)"; g.strokeText(name, 128, 30);
    g.fillStyle = team === myTeam() ? "#6fc4ff" : "#ff6a5a"; g.fillText(name, 128, 30);
    const tex = new THREE.CanvasTexture(c);
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false, fog: false }));
    sp.scale.set(1.9, 0.42, 1); sp.renderOrder = 999; return sp;
  }
  function make(id, m) {
    const nat = m.n || "ger";
    const rig = InfantryBody.build(nat, { skin: 0 }); InfantryBody.setWeapon(rig, m.w || "rifle");
    scene().add(rig.root);
    const team = teamOf(id), p = { id, rig, nat, cat: m.w || "rifle", team, name: nameOf(id), x: m.x, y: m.y, z: m.z, yaw: m.yw, tx: m.x, ty: m.y, tz: m.z, tyaw: m.yw, pitch: 0, fl: 0, sp: 0, sx: 0, last: performance.now(), deadT: -1, ds: 0, recoil: 0, S: { speed: 0, moving: false, sprint: false, crouch: false, prone: false, aim: false, air: false, pitch: 0, twist: 0, back: false, strafe: 0, recoil: 0, reload: -1, throwT: -1, land: 0, flinch: 0, dead: -1, deathStyle: 0, hold: false }, tag: null };
    p.tag = tagSprite(p.name, team); scene().add(p.tag);
    X.peers.set(id, p); return p;
  }
  function kill(id) { const p = X.peers.get(id); if (!p) return; try { scene().remove(p.rig.root); if (p.tag) scene().remove(p.tag); } catch (e) { } X.peers.delete(id); }
  X.drop = kill;

  X.onMsg = function (m) {
    switch (m.t) {
      case "f": {
        const id = m.from; if (!id || id === Net.id) break;
        if (m.off) { kill(id); break; }
        let p = X.peers.get(id);
        if (!p) p = make(id, m);
        if (m.w && m.w !== p.cat) { p.cat = m.w; InfantryBody.setWeapon(p.rig, m.w); }
        if (m.n && m.n !== p.nat) { p.nat = m.n; kill(id); p = make(id, m); }
        p.tx = m.x; p.ty = m.y; p.tz = m.z; p.tyaw = m.yw; p.pitch = m.pt; p.fl = m.fl; p.sp = m.sp; p.sx = m.sx; p.ds = m.ds | 0; p.hp = m.hp; p.last = performance.now();
        if (p.team == null) p.team = teamOf(id);
        if ((m.fl & 32) && p.deadT < 0) p.deadT = 0; else if (!(m.fl & 32)) p.deadT = -1;
        break;
      }
      case "if": {                                   // tir d'un autre fantassin : traceur + son
        const p = X.peers.get(m.from); if (p) p.recoil = 1;
        try { F().netShot(new THREE.Vector3(m.mx, m.my, m.mz), new THREE.Vector3(m.tx, m.ty, m.tz)); } catch (e) { }
        break;
      }
      case "ih": if (m.to === Net.id) F().damage(m.d, m.fx, m.fz, m.from); break;
      case "ib": {                                   // grenade qui explose chez un autre joueur
        try { FX.explosion(m.x, m.y + 0.2, m.z, 0.55); playExplosionSound(m.x * M2PX, m.z * M2PX); } catch (e) { }
        const f = F(); if (!f.isOnFoot() || Infantry.dead) break;
        if (teamOf(m.from) === myTeam()) break;      // pas de tir ami
        const d = Math.hypot(m.x - f.x, m.z - f.z, m.y - (f.y + 1));
        if (d < 7) f.damage(Math.round(120 * (1 - d / 7)), m.x, m.z, m.from);
        break;
      }
      case "ik": {
        const vic = nameOf(m.from), by = m.by ? nameOf(m.by) : null;
        try { HUD.event("kill", by ? by + " a éliminé " + vic : vic + " est mort"); } catch (e) { }
        break;
      }
      case "hl": if (m.to === Net.id) F().healed(m.a, nameOf(m.from)); break;
    }
  };

  /* ───── Actions locales ───── */
  X.sendShot = function (m, tp) { send({ t: "if", mx: r1(m.x), my: r1(m.y), mz: r1(m.z), tx: r1(tp.x), ty: r1(tp.y), tz: r1(tp.z) }); };
  X.sendBlast = function (x, y, z) { send({ t: "ib", x: r1(x), y: r1(y), z: r1(z) }); };
  X.sendDeath = function (by) { send({ t: "ik", by: by || null }); };
  X.sendHeal = function (id, amt) { send({ t: "hl", to: id, a: amt }); };
  X.hit = function (h, dmg, fx, fz) { send({ t: "ih", to: h.id, d: Math.round(dmg), fx: r1(fx), fz: r1(fz) }); };

  /* rayon contre les joueurs à pied adverses : capsule verticale (la tête compte double) */
  X.rayHit = function (ox, oy, oz, dx, dy, dz, maxD) {
    let best = null; const mt = myTeam();
    for (const p of X.peers.values()) {
      if (p.deadT >= 0 || p.team === mt || !p.rig.root.visible) continue;
      const h = (p.fl & 8) ? H_PRONE : (p.fl & 4) ? H_CROUCH : H_STAND;
      const cx = p.x - ox, cz = p.z - oz, hl = Math.hypot(dx, dz) || 1e-6;
      const t = (cx * dx + cz * dz) / (hl * hl);
      if (t < 0 || t > maxD) continue;
      const hd = Math.abs(cx * dz - cz * dx) / hl, py = oy + dy * t;
      if (hd < R_HIT && py > p.y && py < p.y + h && (!best || t < best.t)) best = { id: p.id, t, head: py > p.y + h - 0.28 };
    }
    return best;
  };
  X.nearestAlly = function (x, z, r, team) {
    let best = null, bd = r;
    for (const p of X.peers.values()) {
      if (p.deadT >= 0 || p.team !== team || (p.hp != null && p.hp >= 99)) continue;
      const d = Math.hypot(p.x - x, p.z - z); if (d < bd) { bd = d; best = { id: p.id, name: p.name, d }; }
    }
    return best;
  };

  /* ───── Affichage (chaque image) ───── */
  X.update = function (dt) {
    if (!X.peers.size) return;
    const now = performance.now(), k = Math.min(1, dt * 12);
    for (const p of [...X.peers.values()]) {
      if (now - p.last > 6000) { kill(p.id); continue; }                    // plus de nouvelles : parti ou revenu dans son char
      p.x += (p.tx - p.x) * k; p.y += (p.ty - p.y) * k; p.z += (p.tz - p.z) * k; p.yaw += wrap(p.tyaw - p.yaw) * k;
      const fl = p.fl, S = p.S, moving = !!(fl & 1);
      S.speed = moving ? p.sp : 0; S.moving = moving; S.sprint = !!(fl & 2); S.crouch = !!(fl & 4) && !(fl & 8); S.prone = !!(fl & 8); S.aim = !!(fl & 16); S.air = !!(fl & 64); S.back = !!(fl & 128);
      S.pitch = p.pitch; S.strafe = p.sx; S.twist = 0; S.hold = moving && !S.aim; S.recoil = p.recoil; p.recoil = Math.max(0, p.recoil - dt * 9);
      if (p.deadT >= 0) { p.deadT += dt; S.dead = p.deadT; S.deathStyle = p.ds; } else S.dead = -1;
      InfantryBody.pose(p.rig, S, dt);
      p.rig.root.position.set(p.x, p.y, p.z); p.rig.root.rotation.y = -p.yaw + Math.PI / 2; p.rig.root.visible = true;
      if (p.tag) { p.tag.position.set(p.x, p.y + ((fl & 8) ? 1.0 : (fl & 4) ? 1.9 : 2.25), p.z); p.tag.visible = p.deadT < 0; }
    }
  };
  return X;
})();
