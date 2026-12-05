/* ==========================================================================
   MENU/INTRO.JS — Cinématique d'intro de Frontmark (Three.js, autonome).
   Un drone survole un champ de bataille où deux camps (infanterie + chars)
   sont sur le point de s'affronter, puis la caméra se relève lentement vers
   le ciel. Ensuite la scène reste en fond du menu (dérive lente du ciel).

   API :  Intro.start({ canvas, onTitle })   Intro.skip()   Intro.isTitle()
   Aucune dépendance au lobby ni à l'arène (réutilise seulement TankModels).
   ========================================================================== */
(function (global) {
  "use strict";
  const THREE = global.THREE;
  const Intro = {};
  const T_FLY = 20, T_PITCH = 7, T_TITLE = 24.5, T_END = T_FLY + T_PITCH;
  const SUN = new THREE.Vector3(0.25, 0.13, 0.96).normalize();

  /* ---------- aléa déterministe (même scène à chaque fois) ---------- */
  let seed = 1337;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
  const rr = (a, b) => a + (b - a) * rnd();
  const smooth = (a, b, x) => { x = Math.min(1, Math.max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x); };

  /* ---------- terrain ---------- */
  const craters = [];
  for (let i = 0; i < 38; i++) craters.push({ x: rr(-95, 95), z: rr(-150, 150), r: rr(2.5, 6.5), d: rr(0.5, 1.3) });
  function height(x, z) {
    const far = smooth(60, 260, Math.abs(x));
    let h = Math.sin(x * 0.021 + 1.3) * Math.cos(z * 0.017) * 2.6 + Math.sin(x * 0.055 + z * 0.043) * 0.7 + Math.sin(z * 0.011 - x * 0.02) * 2;
    h *= 0.25 + 0.75 * far;
    h += far * far * 9 * (0.5 + 0.5 * Math.sin(z * 0.013 + 2));        // collines sur les bords
    for (const c of craters) { const dx = x - c.x, dz = z - c.z, q = (dx * dx + dz * dz) / (c.r * c.r); if (q < 9) h -= c.d * Math.exp(-q) - c.d * 0.35 * Math.exp(-q * 0.25) * (q > 1 ? 0.0 : 0); }
    return h;
  }

  /* ---------- fusion de pièces en une géométrie colorée ---------- */
  function mergeParts(parts) {
    const pos = [], nor = [], col = [], m = new THREE.Matrix4(), nm = new THREE.Matrix3(), v = new THREE.Vector3(), c = new THREE.Color();
    for (const p of parts) {
      const g = (p.geo.index ? p.geo.toNonIndexed() : p.geo.clone());
      m.compose(new THREE.Vector3(p.x || 0, p.y || 0, p.z || 0), new THREE.Quaternion().setFromEuler(new THREE.Euler(p.rx || 0, p.ry || 0, p.rz || 0)), new THREE.Vector3(1, 1, 1));
      g.applyMatrix4(m); nm.getNormalMatrix(m); c.set(p.color);
      const P = g.attributes.position, N = g.attributes.normal;
      for (let i = 0; i < P.count; i++) {
        pos.push(P.getX(i), P.getY(i), P.getZ(i)); v.set(N.getX(i), N.getY(i), N.getZ(i)).applyMatrix3(nm).normalize(); nor.push(v.x, v.y, v.z);
        const sh = 0.82 + 0.18 * Math.max(0, v.y); col.push(c.r * sh, c.g * sh, c.b * sh);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
    geo.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
    return geo;
  }
  const BOX = new THREE.BoxGeometry(1, 1, 1), SPH = new THREE.SphereGeometry(0.5, 7, 5);
  function box(w, h, d, x, y, z, color, o) { const g = BOX.clone(); g.applyMatrix4(new THREE.Matrix4().makeScale(w, h, d)); return Object.assign({ geo: g, x, y, z, color }, o || {}); }
  function sph(r, x, y, z, color, sy) { const g = SPH.clone(); g.applyMatrix4(new THREE.Matrix4().makeScale(r * 2, r * 2 * (sy || 1), r * 2)); return { geo: g, x, y, z, color }; }

  /* Fantassin (+X = avant). pose : 0 debout, 1 accroupi */
  function soldierGeo(tunic, trousers, helmet, pose) {
    const skin = 0xc9a284, gun = 0x2a2420, k = pose ? 0.72 : 1;
    const P = [];
    if (!pose) {
      P.push(box(0.17, 0.86, 0.2, 0, 0.43, -0.12, trousers), box(0.17, 0.86, 0.2, 0.05, 0.43, 0.12, trousers));
    } else {
      P.push(box(0.5, 0.2, 0.18, 0.12, 0.3, -0.12, trousers), box(0.5, 0.2, 0.18, 0.16, 0.3, 0.12, trousers),
             box(0.17, 0.4, 0.18, 0.36, 0.2, -0.12, trousers), box(0.17, 0.4, 0.18, 0.4, 0.2, 0.12, trousers));
    }
    const ty = (pose ? 0.78 : 1.18);
    P.push(box(0.3, 0.6 * k + 0.05, 0.42, 0, ty, 0, tunic), box(0.34, 0.34, 0.4, -0.12, ty - 0.02, 0, 0x3a3326));   // torse + sac
    P.push(sph(0.13, 0.05, ty + 0.46 * k + 0.1, 0, skin), sph(0.17, 0.04, ty + 0.46 * k + 0.2, 0, helmet, 0.7));
    P.push(box(0.1, 0.1, 0.46, 0.22, ty + 0.12, 0, tunic, { rx: 0, ry: 0, rz: -0.9 }));                              // bras
    P.push(box(0.95, 0.07, 0.08, 0.32, ty + 0.05, 0.06, gun, { rz: 0.28 }));                                         // fusil
    return mergeParts(P);
  }

  /* ---------- sprites de fumée / feu ---------- */
  function radialTex(stops) {
    const c = document.createElement("canvas"); c.width = c.height = 64; const g = c.getContext("2d");
    const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); stops.forEach(s => gr.addColorStop(s[0], s[1]));
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c);
  }
  function cloudTex() {
    const c = document.createElement("canvas"); c.width = 256; c.height = 128; const g = c.getContext("2d");
    for (let i = 0; i < 26; i++) {
      const x = 40 + rnd() * 176, y = 52 + rnd() * 30, r = 18 + rnd() * 30, gr = g.createRadialGradient(x, y, 0, x, y, r);
      gr.addColorStop(0, "rgba(255,255,255,.55)"); gr.addColorStop(1, "rgba(255,255,255,0)"); g.fillStyle = gr; g.fillRect(0, 0, 256, 128);
    }
    return new THREE.CanvasTexture(c);
  }

  let renderer, scene, camera, clock, flightCurve, started = false, titleShown = false, onTitle = null;
  let t = 0, skipped = false, quality = 1;
  const soldiers = [], emitters = [], puffs = [], flashes = [], tankViews = [], sunLight = { };
  let smokeTex, fireTex, embers, emberVel;

  /* ---------- construction ---------- */
  function buildSky() {
    const mat = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: { sun: { value: SUN } },
      vertexShader: "varying vec3 d; void main(){ d = normalize(position); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }",
      fragmentShader: "varying vec3 d; uniform vec3 sun;" +
        "void main(){ float h = clamp(d.y,-0.1,1.); vec3 hor=vec3(.98,.66,.40), mid=vec3(.62,.38,.40), top=vec3(.07,.12,.25);" +
        " vec3 c = mix(hor, mid, smoothstep(0.,.22,h)); c = mix(c, top, smoothstep(.18,.85,h));" +
        " float s = max(dot(d,sun),0.); c += vec3(1.,.62,.28)*pow(s,6.)*.55 + vec3(1.,.85,.6)*pow(s,220.)*1.6;" +
        " c = mix(c, vec3(.16,.11,.09), smoothstep(0.,-.1,d.y)); gl_FragColor = vec4(c,1.); }"
    });
    const m = new THREE.Mesh(new THREE.SphereGeometry(900, 24, 16), mat); m.renderOrder = -10; m.frustumCulled = false; scene.add(m);
    const ct = cloudTex();
    for (let i = 0; i < 16; i++) {
      const a = rr(-1.2, 1.2) + Math.atan2(SUN.x, SUN.z), el = rr(0.08, 0.5), r = 700;
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: ct, transparent: true, depthWrite: false, fog: false, opacity: rr(0.5, 0.9), color: new THREE.Color().setHSL(0.05 + el * 0.1, 0.45, 0.55 + el * 0.3) }));
      s.position.set(Math.sin(a) * Math.cos(el) * r, Math.sin(el) * r, Math.cos(a) * Math.cos(el) * r);
      s.scale.set(rr(260, 480), rr(70, 130), 1); s.userData.drift = rr(0.4, 1.2) * 0.0006; s.userData.a = a; s.userData.el = el; scene.add(s); Intro._clouds = (Intro._clouds || []).concat(s);
    }
  }

  function buildTerrain() {
    const N = 150, S = 640, g = new THREE.PlaneGeometry(S, S, N, N); g.rotateX(-Math.PI / 2);
    const P = g.attributes.position, col = new Float32Array(P.count * 3), c = new THREE.Color();
    for (let i = 0; i < P.count; i++) {
      const x = P.getX(i), z = P.getZ(i), h = height(x, z); P.setY(i, h);
      const n = Math.sin(x * 0.31) * Math.sin(z * 0.27) * 0.5 + Math.sin(x * 0.07 + z * 0.09) * 0.5;
      const mud = smooth(0.2, 0.9, Math.exp(-Math.pow(x / 70, 2)) * (0.6 + 0.4 * n));
      c.setRGB(0.27 + 0.1 * n, 0.3 + 0.07 * n, 0.14 + 0.04 * n).lerp(new THREE.Color(0.25, 0.19, 0.12), mud * 0.85);
      let cr = 0; for (const k of craters) { const dx = x - k.x, dz = z - k.z; cr = Math.max(cr, Math.exp(-(dx * dx + dz * dz) / (k.r * k.r * 1.6))); } c.multiplyScalar(1 - cr * 0.55);
      col.set([c.r, c.g, c.b], i * 3);
    }
    g.setAttribute("color", new THREE.BufferAttribute(col, 3)); g.computeVertexNormals();
    const m = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ vertexColors: true })); m.receiveShadow = true; scene.add(m);
  }

  function buildProps() {
    // tranchées / sacs de sable, hérissons, arbres calcinés
    const sandG = mergeParts((function () { const P = []; for (let i = 0; i < 8; i++) P.push(box(1.1, 0.5, 0.7, i * 1.0, 0.25 + (i % 2) * 0.02, 0, 0x8a7a55)); for (let i = 0; i < 6; i++) P.push(box(1.1, 0.5, 0.7, 0.5 + i, 0.72, 0, 0x7d6e4c)); return P; })());
    const sandM = new THREE.MeshLambertMaterial({ vertexColors: true });
    for (const side of [-1, 1]) for (let i = 0; i < 9; i++) {
      const z = -150 + i * 36 + rr(-6, 6), x = side * rr(22, 26), m = new THREE.Mesh(sandG, sandM);
      m.position.set(x, height(x, z), z); m.rotation.y = Math.PI / 2 + rr(-0.2, 0.2); m.castShadow = m.receiveShadow = true; scene.add(m);
    }
    const hog = mergeParts([box(0.12, 2.2, 0.12, 0, 0.9, 0, 0x2b2b2b, { rz: 0.8 }), box(0.12, 2.2, 0.12, 0, 0.9, 0, 0x2b2b2b, { rz: -0.8 }), box(0.12, 2.2, 0.12, 0, 0.9, 0, 0x2b2b2b, { rx: 0.8 })]);
    for (let i = 0; i < 26; i++) { const x = rr(-14, 14), z = rr(-150, 150), m = new THREE.Mesh(hog, new THREE.MeshLambertMaterial({ vertexColors: true })); m.position.set(x, height(x, z), z); m.rotation.y = rnd() * 6; m.castShadow = true; scene.add(m); }
    const trunk = mergeParts([box(0.35, 6, 0.35, 0, 3, 0, 0x2a211a), box(0.15, 2.6, 0.15, 0.5, 4.8, 0, 0x2a211a, { rz: -0.9 }), box(0.12, 2, 0.12, -0.4, 5.3, 0, 0x2a211a, { rz: 0.8 })]);
    for (let i = 0; i < 40; i++) { const x = (rnd() < 0.5 ? -1 : 1) * rr(60, 240), z = rr(-260, 260), m = new THREE.Mesh(trunk, new THREE.MeshLambertMaterial({ vertexColors: true })); m.position.set(x, height(x, z), z); m.rotation.y = rnd() * 6; m.scale.setScalar(rr(0.8, 1.7)); scene.add(m); }
  }

  function buildTanks() {
    if (!global.TankModels) return;
    const A = ["T-34 (1941)", "T-34 (1941)", "T-34 (1941)", "T-34 (1941)", "T-34 (1941)"], B = ["Panzer IV Ausf. H", "Panzer IV Ausf. H", "Panzer IV Ausf. H", "Panzer VI Tiger Ausf. H", "Panzer IV Ausf. H"];
    function add(key, x, z, yaw, team, wreck) {
      let v; try { v = global.TankModels.create(key); } catch (e) { return; }
      try { v.setTeam(wreck ? null : team); } catch (e) {}
      scene.add(v.root); v.root.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
      const L = 6, gy = height(x, z), a = height(x + Math.cos(yaw) * L / 2, z - Math.sin(yaw) * L / 2), b = height(x - Math.cos(yaw) * L / 2, z + Math.sin(yaw) * L / 2);
      const o = { v, x, z, yaw, gy, pitch: Math.atan2(a - b, L), ph: rnd() * 6, wreck };
      v.setPose(x, z, yaw, wreck ? rr(-1, 1) : 0, 0.02, 0, gy, o.pitch, 0);
      if (wreck) { try { v.setDestroyed(true); } catch (e) {} } else tankViews.push(o);
      return o;
    }
    A.forEach((k, i) => add(k, -rr(36, 42), -110 + i * 55 + rr(-8, 8), rr(-0.12, 0.12), "A"));
    B.forEach((k, i) => add(k, rr(36, 42), -90 + i * 50 + rr(-8, 8), Math.PI + rr(-0.12, 0.12), "B"));
    // carcasses fumantes dans le no man's land
    [[-9, -62, 0.7, "T-34 (1941)"], [11, 18, 2.4, "Panzer IV Ausf. H"], [-6, 70, -0.4, "T-34 (1941)"]].forEach(w => {
      const o = add(w[3], w[0], w[1], w[2], null, true); if (o) emitters.push({ x: w[0], y: o.gy + 1.7, z: w[1], rate: 0.14, t: 0, fire: true });
    });
  }

  function buildInfantry() {
    const kinds = {
      A: { tunic: 0x5d5a3b, trousers: 0x4a4733, helmet: 0x4d5238 }, B: { tunic: 0x666b6e, trousers: 0x555a5c, helmet: 0x4a4f52 }
    };
    const mats = new THREE.MeshLambertMaterial({ vertexColors: true });
    const nPer = quality > 0.6 ? 70 : 36;
    for (const team of ["A", "B"]) {
      const k = kinds[team], dir = team === "A" ? 1 : -1, side = team === "A" ? -1 : 1;
      const meshes = [0, 1].map(pose => { const m = new THREE.InstancedMesh(soldierGeo(k.tunic, k.trousers, k.helmet, pose), mats, nPer); m.castShadow = true; m.frustumCulled = false; scene.add(m); return m; });
      const counts = [0, 0], list = [];
      for (let i = 0; i < nPer; i++) {
        const pose = rnd() < 0.4 ? 1 : 0, grp = Math.floor(i / 7), zc = -140 + grp * 28 + rr(-4, 4);
        const x = side * rr(8, 34), z = zc + rr(-9, 9);
        list.push({ pose, idx: counts[pose]++, x, z, yaw: dir > 0 ? 0 : Math.PI, dir, ph: rnd() * 6, spd: pose ? 0.0 : rr(0.25, 0.7) });
      }
      soldiers.push({ meshes, list });
    }
  }

  function buildLights() {
    scene.add(new THREE.HemisphereLight(0xaab8d8, 0x4a3a2a, 0.75));
    const sun = new THREE.DirectionalLight(0xffb878, 1.9); sun.position.copy(SUN).multiplyScalar(300); sun.target.position.set(0, 0, 0);
    if (quality > 0.6) {
      sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); const c = sun.shadow.camera; c.left = -120; c.right = 120; c.top = 190; c.bottom = -190; c.near = 10; c.far = 700; sun.shadow.bias = -0.0006;
    }
    scene.add(sun, sun.target); sunLight.l = sun;
    sunLight.fire = new THREE.PointLight(0xff8a3a, 2.2, 60); sunLight.fire.position.set(11, 4, 18); scene.add(sunLight.fire);
  }

  function buildEmbers() {
    const n = 220, g = new THREE.BufferGeometry(), p = new Float32Array(n * 3); emberVel = new Float32Array(n);
    for (let i = 0; i < n; i++) { p[i * 3] = rr(-30, 30); p[i * 3 + 1] = rr(0, 25); p[i * 3 + 2] = rr(-150, 150); emberVel[i] = rr(0.4, 1.6); }
    g.setAttribute("position", new THREE.BufferAttribute(p, 3));
    embers = new THREE.Points(g, new THREE.PointsMaterial({ size: 0.22, map: fireTex, color: 0xffa050, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false })); embers.frustumCulled = false; scene.add(embers);
  }

  /* ---------- particules ---------- */
  function spawnPuff(x, y, z, o) {
    if (puffs.length > 340) return;
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: o.fire ? fireTex : smokeTex, color: o.color, transparent: true, depthWrite: false, opacity: 0, blending: o.fire ? THREE.AdditiveBlending : THREE.NormalBlending }));
    s.position.set(x, y, z); s.scale.setScalar(o.s0); scene.add(s);
    puffs.push({ s, vx: o.vx, vy: o.vy, vz: o.vz, age: 0, life: o.life, s0: o.s0, s1: o.s1, a: o.a });
  }
  function updateParticles(dt) {
    for (const e of emitters) {
      e.t -= dt; if (e.t > 0) continue; e.t = e.rate;
      spawnPuff(e.x + rr(-0.5, 0.5), e.y, e.z + rr(-0.5, 0.5), { color: 0x1a1612, s0: 1.6, s1: 7.5, vx: SUN.x * -0.6 + rr(-0.2, 0.2), vy: rr(2.2, 3.2), vz: -0.6 + rr(-0.2, 0.2), life: rr(7, 10), a: 0.6 });
      if (e.fire && rnd() < 0.5) spawnPuff(e.x + rr(-0.4, 0.4), e.y - 0.2, e.z + rr(-0.4, 0.4), { fire: true, color: 0xff7a22, s0: 1.4, s1: 0.4, vx: 0, vy: rr(1.2, 2.2), vz: 0, life: rr(0.5, 0.9), a: 0.9 });
    }
    for (let i = puffs.length - 1; i >= 0; i--) {
      const p = puffs[i]; p.age += dt; const u = p.age / p.life;
      if (u >= 1) { scene.remove(p.s); p.s.material.dispose(); puffs.splice(i, 1); continue; }
      p.s.position.x += p.vx * dt; p.s.position.y += p.vy * dt; p.s.position.z += p.vz * dt;
      p.s.scale.setScalar(p.s0 + (p.s1 - p.s0) * u); p.s.material.opacity = p.a * Math.min(1, u * 8) * (1 - u);
    }
    // lointains tirs d'artillerie
    flashT -= dt;
    if (flashT <= 0) {
      flashT = rr(1.8, 4.2); const side = rnd() < 0.5 ? -1 : 1, x = side * rr(120, 230), z = rr(-250, 250), y = height(x, z);
      spawnPuff(x, y + 4, z, { fire: true, color: 0xffb060, s0: 14, s1: 40, vx: 0, vy: 2, vz: 0, life: 0.55, a: 1 });
      spawnPuff(x, y + 6, z, { color: 0x2a221c, s0: 10, s1: 36, vx: 0, vy: 5, vz: 0, life: 7, a: 0.55 });
      sunLight.flash = 1;
    }
    sunLight.flash = Math.max(0, (sunLight.flash || 0) - dt * 4);
    const w = (global.performance.now() / 1000);
    sunLight.fire.intensity = 2 + Math.sin(w * 13) * 0.35 + Math.sin(w * 7.3) * 0.3 + sunLight.flash * 0.8;
    // braises
    const P = embers.geometry.attributes.position;
    for (let i = 0; i < P.count; i++) {
      let y = P.getY(i) + emberVel[i] * dt, x = P.getX(i) + Math.sin(w * 0.7 + i) * dt * 0.8;
      if (y > 26) { y = 0.5; x = rr(-30, 30); P.setZ(i, rr(-150, 150)); } P.setX(i, x); P.setY(i, y);
    } P.needsUpdate = true;
  }
  let flashT = 1.2;

  /* ---------- animation de la scène ---------- */
  const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3(1, 1, 1);
  function updateSoldiers(dt, time) {
    for (const g of soldiers) {
      for (const s of g.list) {
        if (s.spd) { s.x += s.dir * s.spd * dt * 0.8; }
        const bob = s.pose ? Math.sin(time * 1.4 + s.ph) * 0.02 : Math.abs(Math.sin(time * 5 + s.ph)) * 0.07 * (s.spd ? 1 : 0.2);
        _p.set(s.x, height(s.x, s.z) + bob, s.z);
        _e.set(0, s.yaw + Math.sin(time * 0.6 + s.ph) * 0.05, Math.sin(time * 5 + s.ph) * 0.03 * (s.spd ? 1 : 0)); _q.setFromEuler(_e);
        _m.compose(_p, _q, _s); g.meshes[s.pose].setMatrixAt(s.idx, _m);
      }
      g.meshes.forEach(m => { m.count = g.list.filter(s => s.pose === (g.meshes.indexOf(m))).length; m.instanceMatrix.needsUpdate = true; });
    }
  }
  function updateTanks(dt, time) {
    for (const o of tankViews) {
      const v = o.v, tr = Math.sin(time * 0.25 + o.ph) * 0.35, vib = Math.sin(time * 38 + o.ph) * 0.004;
      v.setPose(o.x, o.z, o.yaw, tr, 0.03 + Math.sin(time * 0.3 + o.ph) * 0.02, 0, o.gy + vib, o.pitch, 0);
      try { v.animateTracks(0, 0); } catch (e) {}
    }
  }

  /* ---------- caméra drone ---------- */
  const _look = new THREE.Vector3(), _pos = new THREE.Vector3(), _ahead = new THREE.Vector3(), _dir = new THREE.Vector3(), _dSky = new THREE.Vector3(0.12, 0.5, 1).normalize();
  function updateCamera(time) {
    const x = Math.min(1, time / T_FLY), u = x * 0.65 + smooth(0, 1, x) * 0.35;
    flightCurve.getPoint(u, _pos); flightCurve.getPoint(Math.min(1, u + 0.04), _ahead);
    const nz = (a, b) => Math.sin(time * a) * Math.cos(time * b);
    _pos.x += nz(0.9, 0.47) * 0.35; _pos.y += nz(1.3, 0.8) * 0.28; _pos.z += nz(0.6, 1.1) * 0.2;
    // regard : champ de bataille au début, puis vers l'avant du vol
    _dir.copy(_ahead).sub(_pos).normalize();
    _look.set(0, 3, -5).sub(_pos).normalize();
    const w = smooth(0.0, 0.42, x);
    _dir.lerp(_look, 1 - w).normalize();
    if (time > T_FLY) {                       // fin : la caméra se relève vers le ciel
      const s = smooth(0, T_PITCH, time - T_FLY);
      _pos.copy(flightCurve.getPoint(1)); _pos.y += s * 4 + (time - T_FLY) * 0.15;
      flightCurve.getTangent(1, _look); _look.y = Math.min(_look.y, 0).valueOf(); _look.normalize();
      _dir.copy(_look).lerp(_dSky, s).normalize();
    }
    if (time > T_END) { const k = time - T_END; _pos.copy(flightCurve.getPoint(1)); _pos.y += 4 + 1.05 + Math.sin(k * 0.2) * 0.5; _pos.x += Math.sin(k * 0.13) * 1.2; _dir.copy(_dSky); _dir.x += Math.sin(k * 0.11) * 0.03; _dir.y += Math.sin(k * 0.17) * 0.02; _dir.normalize(); }
    camera.position.copy(_pos); camera.lookAt(_pos.x + _dir.x, _pos.y + _dir.y, _pos.z + _dir.z);
    camera.rotateZ(Math.sin(time * 0.5) * 0.03 + (time < T_FLY ? Math.sin(x * 9) * 0.05 : 0));
    camera.fov = 62 - smooth(T_FLY, T_END, time) * 6; camera.updateProjectionMatrix();
    // le soleil / la lueur d'artillerie éclaire un peu plus au final
  }

  /* ---------- boucle ---------- */
  function resize() {
    const w = global.innerWidth, h = global.innerHeight; renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
  }
  function frame() {
    if (!started) return;
    global.requestAnimationFrame(frame);
    const dt = Math.min(0.1, clock.getDelta()); t += dt;
    if (!titleShown && t >= T_TITLE) { titleShown = true; if (onTitle) onTitle(); }
    updateCamera(t); updateSoldiers(dt, t); updateTanks(dt, t); updateParticles(dt);
    if (Intro._clouds) for (const c of Intro._clouds) { c.userData.a += c.userData.drift * dt * 6; const r = 700, a = c.userData.a, el = c.userData.el; c.position.set(Math.sin(a) * Math.cos(el) * r, Math.sin(el) * r, Math.cos(a) * Math.cos(el) * r); }
    renderer.render(scene, camera);
  }

  Intro.start = function (opts) {
    const small = Math.min(global.innerWidth, global.innerHeight) < 700 || /[?&]low\b/.test(global.location.search);
    quality = small ? 0.5 : 1; onTitle = opts.onTitle;
    renderer = new THREE.WebGLRenderer({ canvas: opts.canvas, antialias: !small, powerPreference: "high-performance" });
    renderer.setPixelRatio(Math.min(global.devicePixelRatio || 1, small ? 1.25 : 1.5));
    if (quality > 0.6) { renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap; }
    scene = new THREE.Scene(); scene.fog = new THREE.FogExp2(0xc08a60, 0.0024);
    camera = new THREE.PerspectiveCamera(62, 1, 0.3, 1800);
    smokeTex = radialTex([[0, "rgba(255,255,255,.9)"], [0.5, "rgba(255,255,255,.4)"], [1, "rgba(255,255,255,0)"]]);
    fireTex = radialTex([[0, "rgba(255,240,180,1)"], [0.35, "rgba(255,140,40,.7)"], [1, "rgba(255,60,0,0)"]]);
    flightCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-75, 40, -175), new THREE.Vector3(-48, 24, -125), new THREE.Vector3(-20, 10, -82), new THREE.Vector3(-4, 4.6, -45),
      new THREE.Vector3(3, 3.6, -12), new THREE.Vector3(0, 4.4, 22), new THREE.Vector3(-5, 6.5, 58), new THREE.Vector3(-2, 10, 92), new THREE.Vector3(0, 15, 128)
    ], false, "catmullrom", 0.5);
    buildSky(); buildLights(); buildTerrain(); buildProps(); buildTanks(); buildInfantry(); buildEmbers();
    emitters.push({ x: -60, y: 3, z: 30, rate: 0.5, t: 0 }, { x: 70, y: 3, z: -40, rate: 0.5, t: 0 }, { x: 55, y: 2, z: 110, rate: 0.5, t: 0 });
    global.addEventListener("resize", resize); resize();
    clock = new THREE.Clock(); started = true; global.requestAnimationFrame(frame);
  };
  Intro.skip = function () {
    if (skipped) return;
    skipped = true;
    t = Math.max(t, T_END);
    if (!titleShown) { titleShown = true; if (onTitle) onTitle(); }
  };
  Intro.isTitle = () => titleShown;
  Intro.time = () => t;
  global.Intro = Intro;
})(window);
