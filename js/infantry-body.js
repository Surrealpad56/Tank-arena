/* ==========================================================================
   INFANTRY-BODY.JS — Corps de fantassin détaillé + animation procédurale.
   Utilisé par le joueur à pied (infantry-foot.js) ET par les soldats IA
   (infantry-bots.js) : même modèle, mêmes animations.

   · build(nation, opts)  → rig articulé (hanches, torse, cou, tête, bras, jambes,
                            chevilles, arme). Géométries FUSIONNÉES et partagées
                            entre tous les soldats d'une même nation (peu de mémoire).
   · pose(rig, S, dt)     → anime le rig : marche/course/accroupi, appui des pieds,
                            balancement du bassin et des épaules, respiration,
                            arme tenue à deux mains (IK des bras), tir et recul,
                            rechargement (main gauche → chargeur), grenade, choc,
                            réception de saut, trois styles de mort.
   · setWeapon(rig, cat)  → fusil / pistolet-mitrailleur / fusil-mitrailleur / lance-roquettes.
   Repère : +Z = devant, +Y = haut, unités = mètres, taille debout ≈ 1,78 m.
   ========================================================================== */
console.log("[TankArena] chargement : infantry-body.js");

const InfantryBody = (function () {
  "use strict";
  const B = {};
  const TAU = Math.PI * 2;
  const clamp01 = x => x < 0 ? 0 : x > 1 ? 1 : x;
  const lerp = (a, b, t) => a + (b - a) * t;
  const sstep = (a, b, x) => { x = clamp01((x - a) / (b - a)); return x * x * (3 - 2 * x); };

  /* ───── Uniformes par nation ───── */
  const NATIONS = {
    ger: { tunic: 0x66705a, tunic2: 0x5d6752, pants: 0x575d4c, boots: 0x1d1916, helmet: 0x474d45, helm: "stahl", gear: 0x3a3a30, leather: 0x40301f, wrap: 0x575d4c, cloth: 0x6b6a52 },
    rus: { tunic: 0x7d7448, tunic2: 0x71693f, pants: 0x62603a, boots: 0x2a2018, helmet: 0x4d5839, helm: "m40", gear: 0x4a432c, leather: 0x4a3622, wrap: 0x6b6a52, cloth: 0x6b6b5a },
    uk: { tunic: 0x6d6a45, tunic2: 0x625f3e, pants: 0x65623f, boots: 0x2a2119, helmet: 0x555a3c, helm: "brodie", gear: 0x5a5538, leather: 0x4a3a26, wrap: 0x5a553a, cloth: 0x6b6a52 },
    usa: { tunic: 0x6f7149, tunic2: 0x656743, pants: 0x6a6b45, boots: 0x31241a, helmet: 0x56603f, helm: "m1", gear: 0x59593a, leather: 0x4c3b24, wrap: 0x7a6c42, cloth: 0x6f7149 }
  };
  const SKINS = [0xc99a78, 0xb9876a, 0xd2a885, 0xa87a5c];
  B.nations = () => Object.keys(NATIONS);
  B.norm = n => (NATIONS[n] ? n : ({ DE: "ger", SU: "rus", GB: "uk", US: "usa" }[n] || "ger"));

  /* ───── Fusion de pièces en une géométrie à couleurs de sommet ───── */
  const _m4 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _n3 = new THREE.Matrix3(), _v = new THREE.Vector3(), _c = new THREE.Color();
  function merge(parts) {
    const pos = [], nor = [], col = [];
    for (const p of parts) {
      const g = p.geo.index ? p.geo.toNonIndexed() : p.geo.clone();
      _e.set(p.rx || 0, p.ry || 0, p.rz || 0); _q.setFromEuler(_e);
      _m4.compose(_p.set(p.x || 0, p.y || 0, p.z || 0), _q, _s.set(p.sx || 1, p.sy || 1, p.sz || 1));
      g.applyMatrix4(_m4); _n3.getNormalMatrix(_m4); _c.set(p.color);
      const P = g.attributes.position, N = g.attributes.normal;
      for (let i = 0; i < P.count; i++) {
        pos.push(P.getX(i), P.getY(i), P.getZ(i));
        _v.set(N.getX(i), N.getY(i), N.getZ(i)).applyMatrix3(_n3).normalize(); nor.push(_v.x, _v.y, _v.z);
        const sh = 0.86 + 0.14 * _v.y; col.push(_c.r * sh, _c.g * sh, _c.b * sh);
      }
      g.dispose();
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
    geo.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
    return geo;
  }
  const G = {
    box: new THREE.BoxGeometry(1, 1, 1), sph: new THREE.SphereGeometry(0.5, 10, 8), cyl: new THREE.CylinderGeometry(0.5, 0.5, 1, 10),
    dome: new THREE.SphereGeometry(0.5, 14, 9, 0, TAU, 0, Math.PI * 0.56)
  };
  const bx = (w, h, d, x, y, z, color, o) => Object.assign({ geo: G.box, sx: w, sy: h, sz: d, x, y, z, color }, o);
  const sp = (w, h, d, x, y, z, color, o) => Object.assign({ geo: G.sph, sx: w, sy: h, sz: d, x, y, z, color }, o);
  const cy = (rx, h, rz, x, y, z, color, o) => Object.assign({ geo: G.cyl, sx: rx * 2, sy: h, sz: rz * 2, x, y, z, color }, o);
  const tapers = {};
  function taper(rt, rb) {                                  // cylindre conique réutilisable
    const k = rt + "_" + rb; return tapers[k] || (tapers[k] = new THREE.CylinderGeometry(rt, rb, 1, 10));
  }
  const tb = (rt, rb, len, x, y, z, color, o) => Object.assign({ geo: taper(rt, rb), sy: len, x, y: y - len / 2, z, color }, o);

  /* ───── Géométries (cachées par nation / teint) ───── */
  const cache = {};
  function geos(nat, skinIdx) {
    const key = nat + skinIdx; if (cache[key]) return cache[key];
    const U = NATIONS[nat], SK = SKINS[skinIdx % SKINS.length], g = {};
    /* bassin + ceinturon + cartouchières */
    g.pelvis = merge([
      tb(0.165, 0.185, 0.22, 0, 0.1, 0, U.pants, { sz: 0.78 }),
      cy(0.19, 0.06, 0.15, 0, 0.1, 0, U.leather), bx(0.05, 0.045, 0.02, 0, 0.1, 0.12, 0x9a8a50),
      bx(0.09, 0.12, 0.06, 0.1, 0.08, 0.14, U.leather), bx(0.09, 0.12, 0.06, -0.1, 0.08, 0.14, U.leather),
      cy(0.045, 0.17, 0.045, -0.2, 0.0, 0.0, U.gear), bx(0.1, 0.03, 0.08, 0.19, -0.01, -0.1, U.gear)
    ]);
    /* torse : buste, épaules, col, bretelles, sac, couverture roulée */
    const torso = [
      tb(0.205, 0.175, 0.52, 0, 0.56, 0, U.tunic, { sz: 0.66 }),
      bx(0.46, 0.09, 0.2, 0, 0.52, 0, U.tunic), sp(0.12, 0.1, 0.13, 0.215, 0.5, 0, U.tunic), sp(0.12, 0.1, 0.13, -0.215, 0.5, 0, U.tunic),
      cy(0.085, 0.05, 0.085, 0, 0.6, 0, U.tunic2),
      bx(0.04, 0.46, 0.012, 0.09, 0.3, 0.125, U.leather, { rz: 0.12 }), bx(0.04, 0.46, 0.012, -0.09, 0.3, 0.125, U.leather, { rz: -0.12 }),
      bx(0.04, 0.46, 0.012, 0.09, 0.3, -0.125, U.leather, { rz: -0.12 }), bx(0.04, 0.46, 0.012, -0.09, 0.3, -0.125, U.leather, { rz: 0.12 }),
      bx(0.32, 0.36, 0.13, 0, 0.32, -0.2, U.gear), bx(0.28, 0.1, 0.09, 0, 0.1, -0.2, U.gear),
      cy(0.05, 0.36, 0.05, 0, 0.57, -0.21, U.cloth, { rz: Math.PI / 2 }),
      cy(0.045, 0.09, 0.045, 0.1, 0.24, -0.29, 0x6e6e66), bx(0.12, 0.03, 0.01, 0, 0.45, 0.13, 0x00000, { sy: 0.01 })
    ];
    if (nat === "rus") torso.push(Object.assign({ geo: new THREE.TorusGeometry(0.22, 0.05, 6, 14, Math.PI * 1.55), x: 0, y: 0.38, z: 0.0, rz: -0.55, rx: 0 , color: U.cloth, sz: 0.8, sx: 1.0 }));
    if (nat === "ger") torso.push(bx(0.2, 0.15, 0.08, -0.17, 0.0, -0.12, U.cloth), cy(0.055, 0.28, 0.055, 0.0, 0.2, -0.29, 0x55584b, { rz: Math.PI / 2 }));
    if (nat === "usa" || nat === "uk") torso.push(cy(0.045, 0.14, 0.045, -0.15, 0.1, -0.12, U.gear), bx(0.1, 0.1, 0.05, 0.15, 0.12, 0.14, U.gear));
    g.torso = merge(torso);
    /* tête : crâne, nez, oreilles, yeux, sourcils, bouche, cheveux */
    const HEAD = [
      tb(0.055, 0.062, 0.1, 0, 0.05, 0, SK),
      sp(0.2, 0.24, 0.22, 0, 0.12, 0, SK), sp(0.14, 0.1, 0.12, 0, 0.04, 0.03, SK),
      bx(0.03, 0.05, 0.035, 0, 0.115, 0.115, SK), sp(0.03, 0.06, 0.03, 0.105, 0.12, -0.01, SK), sp(0.03, 0.06, 0.03, -0.105, 0.12, -0.01, SK),
      sp(0.025, 0.015, 0.012, 0.04, 0.15, 0.1, 0x16110e), sp(0.025, 0.015, 0.012, -0.04, 0.15, 0.1, 0x16110e),
      bx(0.05, 0.012, 0.015, 0.04, 0.17, 0.105, 0x3a2a1c), bx(0.05, 0.012, 0.015, -0.04, 0.17, 0.105, 0x3a2a1c),
      bx(0.06, 0.012, 0.012, 0, 0.055, 0.105, 0x7a4a40),
      sp(0.2, 0.12, 0.1, 0, 0.14, -0.07, 0x2a1d14)
    ];
    /* casque (matériau métallique séparé) */
    const H = [];
    if (U.helm === "stahl") H.push(Object.assign({ geo: G.dome, sx: 0.3, sy: 0.27, sz: 0.34, x: 0, y: 0.14, z: -0.005, color: U.helmet }), cy(0.15, 0.025, 0.17, 0, 0.12, -0.02, U.helmet, { sz: 1.0 }), bx(0.28, 0.03, 0.07, 0, 0.115, -0.14, U.helmet, { rx: 0.3 }));
    else if (U.helm === "m40") H.push(Object.assign({ geo: G.dome, sx: 0.29, sy: 0.27, sz: 0.31, x: 0, y: 0.145, z: 0.0, color: U.helmet }), cy(0.14, 0.02, 0.15, 0, 0.125, 0, U.helmet));
    else if (U.helm === "brodie") H.push(Object.assign({ geo: G.dome, sx: 0.28, sy: 0.2, sz: 0.3, x: 0, y: 0.16, z: 0, color: U.helmet }), cy(0.2, 0.012, 0.21, 0, 0.125, 0, U.helmet));
    else H.push(Object.assign({ geo: G.dome, sx: 0.29, sy: 0.25, sz: 0.31, x: 0, y: 0.15, z: 0, color: U.helmet }), cy(0.155, 0.014, 0.17, 0, 0.125, 0, U.helmet), bx(0.18, 0.018, 0.02, 0, 0.13, 0.15, 0x2a2a24));
    H.push(bx(0.012, 0.09, 0.012, 0.1, 0.08, 0.02, U.leather), bx(0.012, 0.09, 0.012, -0.1, 0.08, 0.02, U.leather), bx(0.15, 0.012, 0.012, 0, 0.04, 0.1, U.leather));
    for (const h of H) { h.y = (h.y || 0) + 0.01; HEAD.push(h); }
    g.head = merge(HEAD);
    /* membres */
    g.armUp = merge([tb(0.062, 0.05, 0.29, 0, 0, 0, U.tunic), sp(0.12, 0.12, 0.12, 0, 0, 0, U.tunic)]);
    g.armLo = merge([tb(0.05, 0.036, 0.26, 0, 0, 0, U.tunic2), cy(0.04, 0.03, 0.04, 0, -0.24, 0, U.tunic2),
      bx(0.075, 0.09, 0.035, 0, -0.31, 0, SK), bx(0.07, 0.04, 0.03, 0, -0.36, 0.005, SK), bx(0.02, 0.05, 0.03, 0.04, -0.29, 0.02, SK, { rz: -0.4 })]);
    g.legUp = merge([tb(0.098, 0.072, 0.46, 0, 0, 0, U.pants), bx(0.012, 0.15, 0.1, 0.095, -0.12, 0.02, U.pants), sp(0.13, 0.13, 0.13, 0, 0, 0, U.pants)]);
    g.legLo = merge([tb(0.07, 0.052, 0.43, 0, 0, 0, U.pants), sp(0.115, 0.115, 0.115, 0, 0, 0.0, U.pants), tb(0.058, 0.055, 0.16, 0, -0.27, 0, U.wrap)]);
    g.boot = merge([bx(0.125, 0.09, 0.285, 0, -0.045, 0.06, U.boots), bx(0.128, 0.05, 0.1, 0, -0.065, 0.14, 0x15110e), tb(0.056, 0.062, 0.1, 0, 0.0, -0.005, U.boots),
      bx(0.13, 0.02, 0.3, 0, -0.095, 0.06, 0x0e0b09)]);
    /* armes */
    const metal = 0x2a2a28, wood = 0x6a4a2c, dark = 0x1c1c1a;
    const RIFLE = [bx(0.045, 0.1, 0.3, 0, -0.01, -0.22, wood, { rx: 0.08 }), bx(0.05, 0.075, 0.34, 0, 0.0, 0.08, dark), bx(0.045, 0.05, 0.3, 0, -0.025, 0.36, wood),
      cy(0.011, 0.5, 0.011, 0, 0.012, 0.52, metal, { rx: Math.PI / 2 }), bx(0.012, 0.03, 0.012, 0, 0.04, 0.72, metal), bx(0.018, 0.025, 0.04, 0, 0.045, -0.02, metal),
      bx(0.03, 0.1, 0.045, 0, -0.08, 0.06, dark, { rx: 0.1 }), bx(0.01, 0.03, 0.05, 0.03, 0.02, 0.02, metal)];
    g.rifle = merge(RIFLE);
    g.sniper = merge(RIFLE.concat([cy(0.026, 0.3, 0.026, 0, 0.085, 0.14, 0x1b1b1a, { rx: Math.PI / 2 }), cy(0.034, 0.05, 0.034, 0, 0.085, 0.3, 0x111110, { rx: Math.PI / 2 }), cy(0.034, 0.06, 0.034, 0, 0.085, -0.02, 0x111110, { rx: Math.PI / 2 }), bx(0.02, 0.035, 0.02, 0, 0.055, 0.08, metal), bx(0.02, 0.035, 0.02, 0, 0.055, 0.2, metal)]));
    g.smg = merge([bx(0.05, 0.1, 0.22, 0, -0.01, -0.17, wood, { rx: 0.08 }), bx(0.06, 0.08, 0.34, 0, 0.0, 0.08, metal), cy(0.02, 0.2, 0.02, 0, 0.0, 0.34, metal, { rx: Math.PI / 2 }),
      cy(0.03, 0.2, 0.03, 0, 0.0, 0.34, 0x3a3a38, { rx: Math.PI / 2 }), bx(0.025, 0.2, 0.06, 0, -0.13, 0.07, dark), bx(0.03, 0.1, 0.045, 0, -0.07, -0.03, wood, { rx: 0.2 }), bx(0.01, 0.03, 0.01, 0, 0.05, 0.44, metal)]);
    g.lmg = merge([bx(0.055, 0.11, 0.26, 0, -0.01, -0.2, wood, { rx: 0.08 }), bx(0.07, 0.09, 0.42, 0, 0.0, 0.1, dark), cy(0.03, 0.55, 0.03, 0, 0.01, 0.52, 0x3a3a38, { rx: Math.PI / 2 }),
      cy(0.09, 0.09, 0.09, 0, 0.12, 0.05, 0x333330), bx(0.012, 0.22, 0.012, 0.045, -0.1, 0.62, metal, { rz: 0.35 }), bx(0.012, 0.22, 0.012, -0.045, -0.1, 0.62, metal, { rz: -0.35 }),
      bx(0.03, 0.09, 0.045, 0, -0.08, -0.02, dark)]);
    g.tube = merge([cy(0.06, 1.05, 0.06, 0, 0.02, 0.25, 0x4a4f3c, { rx: Math.PI / 2 }), cy(0.085, 0.14, 0.085, 0, 0.02, 0.8, 0x3b3f2c, { rx: Math.PI / 2 }),
      cy(0.07, 0.1, 0.07, 0, 0.02, -0.3, 0x2c2e24, { rx: Math.PI / 2 }), bx(0.03, 0.08, 0.14, 0, 0.1, 0.05, dark), bx(0.03, 0.1, 0.045, 0, -0.07, 0.15, dark)]);
    g.mag = merge([bx(0.035, 0.14, 0.07, 0, -0.07, 0, dark)]);
    return (cache[key] = g);
  }
  const MATS = {};
  function mats() {
    if (MATS.body) return MATS;
    MATS.body = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88, metalness: 0.0 });
    MATS.metal = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.35 });
    return MATS;
  }
  const mesh = (geo, mat, y) => { const m = new THREE.Mesh(geo, mat); m.castShadow = true; m.frustumCulled = false; if (y) m.position.y = y; return m; };

  /* ───── Construction ───── */
  B.build = function (nation, opts) {
    opts = opts || {};
    const nat = B.norm(nation), g = geos(nat, opts.skin | 0), M = mats(), r = { nation: nat, root: new THREE.Group() };
    r.hips = new THREE.Group(); r.hips.position.y = 0.95; r.root.add(r.hips);
    r.pelvis = mesh(g.pelvis, M.body); r.hips.add(r.pelvis);
    r.torso = new THREE.Group(); r.hips.add(r.torso);
    r.chest = mesh(g.torso, M.body); r.torso.add(r.chest);
    r.neck = new THREE.Group(); r.neck.position.y = 0.62; r.torso.add(r.neck);
    r.head = mesh(g.head, M.body); r.neck.add(r.head); r.helmet = r.head;       // tête + cou + casque fusionnés (moins d'appels de rendu)
    function arm(side) {
      const sh = new THREE.Group(); sh.position.set(0.255 * side, 0.52, 0); r.torso.add(sh);
      sh.add(mesh(g.armUp, M.body));
      const el = new THREE.Group(); el.position.y = -0.29; sh.add(el);
      el.add(mesh(g.armLo, M.body));
      return { sh, el, side };
    }
    r.armR = arm(1); r.armL = arm(-1);
    function leg(side) {
      const th = new THREE.Group(); th.position.set(0.105 * side, -0.02, 0); r.hips.add(th);
      th.add(mesh(g.legUp, M.body));
      const kn = new THREE.Group(); kn.position.y = -0.46; th.add(kn);
      kn.add(mesh(g.legLo, M.body));
      const an = new THREE.Group(); an.position.y = -0.43; kn.add(an);
      an.add(mesh(g.boot, M.body));
      return { th, kn, an, side };
    }
    r.legR = leg(1); r.legL = leg(-1);
    /* armes (une seule visible à la fois) */
    r.gun = new THREE.Group(); r.torso.add(r.gun);
    r.guns = { rifle: mesh(g.rifle, M.body), sniper: mesh(g.sniper, M.body), smg: mesh(g.smg, M.body), lmg: mesh(g.lmg, M.body), at: mesh(g.tube, M.body) };
    for (const k in r.guns) r.gun.add(r.guns[k]);
    r.mag = mesh(g.mag, M.body); r.mag.position.set(0, -0.02, 0.08); r.gun.add(r.mag);
    r.muzzleAnchor = new THREE.Object3D(); r.gun.add(r.muzzleAnchor);
    r.muzzle = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.22, 6), new THREE.MeshBasicMaterial({ color: 0xffc060, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
    r.muzzle.rotation.x = Math.PI / 2; r.gun.add(r.muzzle);
    r.barrel = r.guns.rifle; r.tube = r.guns.at;                   // compat. avec l'ancien rig
    r.cat = null; B.setWeapon(r, "rifle");
    r.s = { crouch: 0, aim: 0, sprint: 0, move: 0, phase: Math.random() * 6, idle: Math.random() * 20, land: 0, flinch: 0, prone: 0, recoil: 0, rel: 0, thr: 0, dead: 0, lean: 0, strafe: 0 };
    r.root.traverse(o => { o.frustumCulled = false; });
    return r;
  };
  const GUNSET = {
    rifle: { g: "rifle", muz: 0.78, right: [0, -0.04, -0.08], left: [0, -0.025, 0.36], mag: true, pos: [0.1, 0.36, 0.2] },
    smg: { g: "smg", muz: 0.46, right: [0, -0.08, -0.05], left: [0, -0.1, 0.2], mag: true, pos: [0.1, 0.36, 0.2] },
    lmg: { g: "lmg", muz: 0.82, right: [0, -0.07, -0.03], left: [0, -0.04, 0.34], mag: true, pos: [0.1, 0.34, 0.3] },
    sniper: { g: "sniper", muz: 0.78, right: [0, -0.04, -0.08], left: [0, -0.025, 0.36], mag: false, pos: [0.1, 0.36, 0.2] },
    at: { g: "at", muz: 0.85, right: [0, -0.08, 0.15], left: [0, 0.0, 0.4], mag: false, pos: [0.13, 0.4, 0.18] }
  };
  B.setWeapon = function (r, cat) {
    const k = cat === "smg" ? "smg" : cat === "lmg" ? "lmg" : cat === "at" ? "at" : cat === "sniper" ? "sniper" : "rifle";
    if (r.cat === k) return; r.cat = k; r.gs = GUNSET[k];
    for (const n in r.guns) r.guns[n].visible = (n === r.gs.g);
    r.mag.visible = r.gs.mag; r.muzzleAnchor.position.set(0, 0.02, r.gs.muz); r.muzzle.position.set(0, 0.02, r.gs.muz + 0.12);
  };
  /* niveaux de détail : 0 complet, 1 sans mains/bottes/chargeur (loin), 2 caché */
  B.setDetail = function (r, lv) {
    if (r._lv === lv) return; r._lv = lv;
    r.root.visible = lv < 2;
    const f = lv === 0; r.armR.el.visible = r.armL.el.visible = f; r.legR.an.visible = r.legL.an.visible = f; r.mag.visible = f && r.gs.mag; r.muzzle.visible = f;
  };
  B.setShadow = function (r, on) { if (r._sh === on) return; r._sh = on; r.root.traverse(o => { if (o.isMesh) o.castShadow = on; }); };
  B.dispose = function (r) { r.muzzle.geometry.dispose(); r.muzzle.material.dispose(); };

  /* ───── Cinématique inverse à deux segments (bras, repère du torse) ───── */
  const _S = new THREE.Vector3(), _T = new THREE.Vector3(), _D = new THREE.Vector3(), _E = new THREE.Vector3(), _H = new THREE.Vector3(), _P = new THREE.Vector3(), _F = new THREE.Vector3(), _X = new THREE.Vector3(), _Y = new THREE.Vector3(), _Z = new THREE.Vector3();
  const _mat = new THREE.Matrix4();
  const L1 = 0.29, L2 = 0.33;
  function armIK(arm, tx, ty, tz, hint) {
    _S.copy(arm.sh.position); _T.set(tx, ty, tz); _D.subVectors(_T, _S);
    let d = _D.length(); const dm = L1 + L2 - 0.012; if (d > dm) { _D.multiplyScalar(dm / d); d = dm; _T.copy(_S).add(_D); } if (d < 0.14) d = 0.14;
    _D.normalize();
    const ca = Math.max(-1, Math.min(1, (L1 * L1 + d * d - L2 * L2) / (2 * L1 * d))), sa = Math.sqrt(Math.max(0, 1 - ca * ca));
    _H.copy(hint); _H.addScaledVector(_D, -_H.dot(_D)); if (_H.lengthSq() < 1e-6) _H.set(0, -1, 0); _H.normalize();
    _E.copy(_S).addScaledVector(_D, L1 * ca).addScaledVector(_H, L1 * sa);             // coude
    _F.subVectors(_T, _E).normalize();                                                  // avant-bras
    _Y.subVectors(_E, _S).normalize().multiplyScalar(-1);                              // -Y local du bras = direction du coude
    _X.crossVectors(_F, _Y.clone().negate()); if (_X.lengthSq() < 1e-8) _X.set(1, 0, 0); _X.normalize();
    _Z.crossVectors(_X, _Y).normalize(); _X.crossVectors(_Y, _Z).normalize();
    _mat.makeBasis(_X, _Y, _Z); arm.sh.quaternion.setFromRotationMatrix(_mat);
    const fx = _F.dot(_X), fy = _F.dot(_Y), fz = _F.dot(_Z);
    arm.el.rotation.set(Math.atan2(-fz, -fy), 0, 0);
    void fx;
  }
  const _gq = new THREE.Quaternion(), _ge = new THREE.Euler();
  function gunPoint(r, loc, out) {                                  // point local de l'arme → repère du torse
    out.set(loc[0], loc[1], loc[2]).applyQuaternion(_gq.setFromEuler(r.gun.rotation)).add(r.gun.position); return out;
  }
  const HINT_R = new THREE.Vector3(0.45, -1, -0.25), HINT_L = new THREE.Vector3(-0.45, -1, -0.25);

  /* ───── Animation ─────
     S (cibles, remplies par l'appelant) :
       speed   vitesse de déplacement en m/s            moving   bool (sinon à l'arrêt)
       sprint  bool   crouch bool   aim bool (épaulé)   air bool (en l'air)
       pitch   inclinaison de la visée (rad, + = haut)  twist rad : torse - jambes
       back    bool (marche arrière)   strafe -1..1
       recoil  0..1 (impulsion de tir, décroît ici)     reload 0..1 progression, -1 sinon
       throwT  0..1 progression du lancer, -1 sinon     land 0..1 réception   flinch 0..1 choc
       dead    -1 vivant, sinon secondes depuis la mort ; deathStyle 0|1|2
       hold    bool : arme baissée (marche sans viser)
     Retourne rien ; modifie le rig. */
  B.pose = function (r, S, dt) {
    const c = r.s, k = Math.min(1, dt * 10);
    c.idle += dt;
    if (S.dead >= 0) return poseDead(r, S, dt);
    c.crouch += ((S.crouch ? 1 : 0) - c.crouch) * k;
    c.aim += ((S.aim ? 1 : 0) - c.aim) * k;
    c.sprint += ((S.sprint && S.moving ? 1 : 0) - c.sprint) * k;
    c.move += ((S.moving && !S.air ? Math.min(1, 0.35 + (S.speed || 0) / 4) : 0) - c.move) * k;
    c.strafe += ((S.strafe || 0) - c.strafe) * k;
    c.land = Math.max(0, Math.max(c.land - dt * 3.2, S.land || 0)); c.flinch = Math.max(0, Math.max(c.flinch - dt * 4, S.flinch || 0));
    c.recoil = Math.max(0, Math.max(c.recoil - dt * 9, S.recoil || 0)); S.recoil = 0; S.land = 0; S.flinch = 0;
    c.lean += ((S.hold ? 1 : 0) - c.lean) * k;
    const sp = S.speed || 0;
    c.phase += dt * (4.4 + sp * 0.66) * (S.moving && !S.air ? 1 : 0) * (S.back ? -1 : 1);
    const p = c.phase, sn = Math.sin(p), cs = Math.cos(p);
    c.prone += ((S.prone ? 1 : 0) - c.prone) * Math.min(1, dt * 6); const pr = c.prone;
    const run = c.sprint * (1 - pr), crouch = c.crouch * (1 - pr), mv = c.move, aim = c.aim;
    const breathe = Math.sin(c.idle * 1.7) * (1 - mv);
    const amp = (0.5 + 0.38 * run) * mv * (1 - crouch * 0.35) * (1 - pr);
    /* bassin : abaissement à chaque pas, balancement latéral, rotation */
    const bob = Math.abs(sn) * 0.045 * amp * (1 + run * 0.7);
    r.hips.position.set(Math.sin(p) * 0.012 * mv, 0.95 - 0.37 * crouch - 0.2 * c.land - 0.025 * mv - bob + breathe * 0.004, 0);
    r.hips.rotation.set(0, -sn * 0.12 * amp, Math.sin(p) * 0.04 * amp);
    if (pr > 0.001) { r.hips.position.y += (0.2 + Math.abs(sn) * 0.01 * mv - r.hips.position.y) * pr; r.hips.position.z = -0.38 * pr; r.hips.rotation.x = 1.5 * pr; r.hips.rotation.y = sn * 0.06 * mv * pr; }
    /* jambes */
    for (const L of [r.legR, r.legL]) {
      const ph = p + (L.side > 0 ? 0 : Math.PI), s1 = Math.sin(ph), c1 = Math.cos(ph);
      const thighC = 1.0 * crouch + 0.5 * c.land, kneeC = 1.95 * crouch + 0.85 * c.land;
      let th = -s1 * amp * (0.95 + 0.25 * run) - thighC - run * 0.1;
      let kn = Math.max(0, c1) * (0.8 + 0.9 * run) * amp + kneeC + Math.max(0, -s1) * 0.15 * amp;
      let an = -(th + kn) * 0.55 + Math.max(0, -c1) * 0.25 * amp;                // pied à plat à l'appui, orteils au décollage
      if (S.air) { th = L.side > 0 ? -0.5 : 0.3; kn = L.side > 0 ? 0.9 : 0.5; an = 0.2; }
      L.th.rotation.set(th, 0, L.side * (0.015 + Math.abs(c.strafe) * 0.06 + crouch * 0.07));
      L.kn.rotation.x = kn; L.an.rotation.x = an;
      if (pr > 0.001) {                                           // allongé : jambes traînant derrière, ramper en alternance
        L.th.rotation.x += (0.12 + s1 * 0.4 * mv - L.th.rotation.x) * pr; L.th.rotation.z = L.side * 0.12 * pr;
        L.kn.rotation.x += (0.25 + Math.max(0, c1) * 0.55 * mv - L.kn.rotation.x) * pr; L.an.rotation.x += (0 - L.an.rotation.x) * pr;
      }
    }
    /* torse : visée, torsion jambes/buste, balancement des épaules (contre le bassin), souffle, recul, choc */
    const pitch = S.pitch || 0, lean = 0.1 * run + 0.06 * aim;
    r.torso.rotation.set(-pitch * 0.5 + lean + c.recoil * 0.05 + c.flinch * 0.32 + breathe * 0.012 + 0.06 * c.land + crouch * 0.12,
      Math.max(-1.2, Math.min(1.2, S.twist || 0)) + sn * 0.1 * amp, c.flinch * 0.14 + Math.sin(c.idle * 0.9) * 0.008 * (1 - mv) + c.strafe * 0.05 + sn * 0.025 * amp);
    if (pr > 0.001) r.torso.rotation.x += (-0.55 - pitch * 0.25 - r.torso.rotation.x) * pr;
    r.chest.scale.set(1 + breathe * 0.012, 1 + breathe * 0.01, 1 + breathe * 0.02);
    r.neck.rotation.set(-pitch * 0.4 + c.flinch * 0.2 - r.torso.rotation.x * 0.35, Math.sin(c.idle * 0.45) * 0.12 * (1 - mv) * (1 - aim) - r.torso.rotation.y * 0.3, 0);
    r.head.rotation.x = Math.sin(p * 2) * 0.02 * amp;
    if (pr > 0.001) r.neck.rotation.x += (-0.7 - r.neck.rotation.x) * pr;
    /* arme : tenue à deux mains ; abaissée en course ; épaulée en visée */
    const gs = r.gs, g = r.gun, low = Math.max(run * 0.9, (S.hold ? 0.45 : 0) * (1 - aim)) * (1 - aim);
    const at = r.cat === "at";
    g.position.set(gs.pos[0] - 0.05 * aim, gs.pos[1] + 0.09 * aim - low * 0.1, gs.pos[2] - c.recoil * 0.07 - low * 0.02 + (at ? 0 : 0));
    g.position.x += Math.sin(p) * 0.01 * amp; g.position.y += Math.abs(cs) * 0.012 * amp * (1 - aim);
    g.rotation.set(-low * 0.35 - c.recoil * 0.05 - (at ? 0.04 : 0), -low * 0.25 + (1 - aim) * 0.04 * -1, Math.sin(c.idle * 1.1) * 0.01 * (1 - aim) + Math.sin(p) * 0.03 * amp * (1 - aim));
    g.rotation.x -= 0.95 * pr;
    const rel = S.reload >= 0 ? S.reload : -1, relK = rel >= 0 ? Math.sin(Math.min(1, rel) * Math.PI) : 0;
    const thr = S.throwT >= 0 ? S.throwT : -1;
    /* main droite : poignée (ou lancer de grenade) */
    gunPoint(r, gs.right, _P);
    if (thr >= 0) {                                                  // armer → lancer : la main part derrière l'épaule puis devant
      const a = thr < 0.45 ? sstep(0, 0.45, thr) : 1 - sstep(0.45, 0.7, thr);
      const rel2 = thr < 0.45 ? 0 : sstep(0.45, 0.75, thr);
      _P.set(0.28 - rel2 * 0.18, 0.62 + a * 0.3 - rel2 * 0.45, -0.18 + rel2 * 0.62 * (thr > 0.45 ? 1 : 0) - a * 0.1);
    }
    armIK(r.armR, _P.x, _P.y, _P.z, HINT_R);
    /* main gauche : garde-main ; rechargement : va chercher le chargeur à la ceinture puis revient */
    gunPoint(r, gs.left, _P);
    if (rel >= 0 && !at) {
      const toMag = sstep(0.0, 0.28, rel), insert = sstep(0.55, 0.8, rel), back = sstep(0.8, 1, rel);
      const mx = lerp(-0.02, 0.0, insert), my = lerp(-0.04, -0.12, insert), mz = lerp(0.1, 0.06, insert);
      _P.set(lerp(_P.x, lerp(-0.14, mx + g.position.x, insert), toMag * (1 - back)), lerp(_P.y, lerp(0.02, my + g.position.y, insert), toMag * (1 - back)), lerp(_P.z, lerp(0.18, mz + g.position.z, insert), toMag * (1 - back)));
      g.rotation.x += relK * 0.25; g.rotation.z += relK * 0.12;
      r.mag.visible = !(rel > 0.2 && rel < 0.6); r.mag.position.set(0, -0.02 - sstep(0.15, 0.4, rel) * 0.0, 0.08);
    } else if (rel >= 0) { _P.z -= relK * 0.25; _P.y += relK * 0.12; g.rotation.x += relK * 0.15; r.mag.visible = false; }
    else r.mag.visible = r.gs.mag;
    if (thr >= 0) _P.set(0.1, 0.34, 0.26);
    _P.y += Math.sin(c.idle * 1.3) * 0.004 * (1 - mv);
    armIK(r.armL, _P.x, _P.y, _P.z, HINT_L);
    if (run > 0.3) { r.armR.sh.rotateX(sn * 0.1 * run); r.armL.sh.rotateX(-sn * 0.1 * run); }
    r.muzzle.material.opacity = Math.max(0, r.muzzle.material.opacity - dt * 24);
    r.muzzle.scale.setScalar(0.7 + Math.random() * 0.6);
  };

  function poseDead(r, S, dt) {
    const c = r.s, t = S.dead, e1 = 1 - Math.pow(1 - clamp01(t / 0.8), 3), e2 = 1 - Math.pow(1 - clamp01((t - 0.15) / 1.0), 2), st = S.deathStyle | 0;
    r.chest.scale.set(1, 1, 1); r.hips.rotation.set(0, 0, 0); r.torso.rotation.set(0, 0, 0); r.head.rotation.x = 0;
    r.muzzle.material.opacity = 0; r.mag.visible = r.gs.mag;
    if (st === 0) {                                                 // renversé en arrière
      r.hips.position.set(0, 0.95 - 0.82 * e1, -0.45 * e1); r.hips.rotation.x = -1.5 * e1;
      r.legR.th.rotation.set(-0.5 * e1 + 0.3, 0, 0.12); r.legL.th.rotation.set(0.1, 0, -0.2); r.legR.kn.rotation.x = 0.5 * e1; r.legL.kn.rotation.x = 0.9 * e1;
      r.torso.rotation.set(0.1 * e2, 0, 0); r.neck.rotation.x = -0.4 * e2;
      r.armR.sh.rotation.set(-0.5 + 1.3 * e1, 0, 1.0 * e1); r.armL.sh.rotation.set(-0.3 + 1.1 * e1, 0, -1.2 * e1);
    } else if (st === 1) {                                          // tombe en avant
      r.hips.position.set(0, 0.95 - 0.78 * e2, 0.4 * e2); r.hips.rotation.x = 1.45 * e2;
      r.legR.th.rotation.set(0.2 * e2, 0, 0.1); r.legL.th.rotation.set(-0.1 * e2, 0, -0.15); r.legR.kn.rotation.x = 0.2 * e2; r.legL.kn.rotation.x = 0.7 * e2;
      r.torso.rotation.set(-0.1 * e2, 0, 0); r.neck.rotation.set(-0.5 * e2, 0.6 * e2, 0);
      r.armR.sh.rotation.set(-1.4 * e1 + 2.0 * e2, 0, 0.5); r.armL.sh.rotation.set(-1.2 * e1 + 2.3 * e2, 0, -0.5);
    } else {                                                        // s'affaisse sur les genoux puis bascule sur le côté
      const k2 = clamp01((t - 0.3) / 0.7);
      r.hips.position.set(0.15 * k2, 0.95 - 0.5 * e1 - 0.3 * k2, 0); r.hips.rotation.set(0.2 * e1, 0, 1.45 * k2);
      r.legR.th.rotation.set(-1.0 * e1, 0, 0); r.legL.th.rotation.set(-0.9 * e1, 0, 0); r.legR.kn.rotation.x = 2.0 * e1; r.legL.kn.rotation.x = 1.9 * e1;
      r.torso.rotation.set(0.4 * e1, 0, 0); r.neck.rotation.set(0.3, 0, 0.3 * k2);
      r.armR.sh.rotation.set(-0.3, 0, 0.6 * e1); r.armL.sh.rotation.set(-0.2, 0, -0.5 * e1);
    }
    r.armR.el.rotation.x = r.armL.el.rotation.x = -0.35;
    r.legR.an.rotation.x = r.legL.an.rotation.x = 0.3 * e1;
    r.gun.position.set(0.25 * e1, 0.2, 0.3 - 0.3 * e1); r.gun.rotation.set(0.6 * e1, 0.3 * e1, 0.9 * e1);
  }

  B.IKtest = armIK;
  return B;
})();
