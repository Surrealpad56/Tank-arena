/* ==========================================================================
   ARENA-COLLIDE.JS — Collisions des chars : décor (bâtiments, murs, haies, rochers), arbres, autres chars.
   • La coque est représentée par plusieurs cercles alignés (pas un simple point) : un char de 7 m ne traverse plus un coin de mur.
   • Un contact retire de la vitesse la part qui entre dans l'obstacle (le char S'ARRÊTE), garde la part qui longe la paroi (il glisse,
     avec frottement) et fait légèrement pivoter la caisse selon le point d'impact.
   • Arbres : le tronc est solide ; un char assez lourd et assez rapide l'abat, sinon il bute dessus.
   • Chars entre eux : échange de quantité de mouvement selon les masses (le lourd pousse le léger).
   Unités : positions en px (18 px = 1 m), vitesses en px/tick (60 ticks/s) ; speed = vers l'avant, lat = vers la droite.
   ========================================================================== */
console.log("[TankArena] chargement : arena-collide.js");

/* ───── Arbres : table spatiale des troncs ───── */
const TreeField = (function () {
  const T = { CELL: 120, cells: new Map(), count: 0, felled: 0 };
  const key = (i, j) => i * 73856093 ^ j * 19349663;
  T.add = function (t) { const k = key(Math.floor(t.x / T.CELL), Math.floor(t.y / T.CELL)); let a = T.cells.get(k); if (!a) T.cells.set(k, a = []); a.push(t); T.count++; };
  T.near = function (x, y, out) {
    out.length = 0; const i0 = Math.floor((x - T.CELL * 0.6) / T.CELL), i1 = Math.floor((x + T.CELL * 0.6) / T.CELL), j0 = Math.floor((y - T.CELL * 0.6) / T.CELL), j1 = Math.floor((y + T.CELL * 0.6) / T.CELL);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const a = T.cells.get(key(i, j)); if (a) for (const t of a) if (t.alive) out.push(t); }
    return out;
  };
  T.clear = function () { T.cells.clear(); T.count = 0; };
  return T;
})();

const Collide = (function () {
  const C = {};
  const _hits = [], _trees = [];
  const MS = 3.333;                                        // px/tick → m/s
  const cache = new WeakMap();

  /* cercles de la coque : [décalage le long de l'axe (px), rayon (px)] */
  function shape(P) {
    let s = cache.get(P); if (s) return s;
    const L = P.L * M2PX, W = P.W * M2PX, r = Math.max(10, W * 0.5 * 0.96), n = Math.max(2, Math.min(6, Math.ceil((L - 2 * r) / (r * 1.4)) + 2)), cs = [];
    const span = Math.max(0, L * 0.5 - r);
    for (let i = 0; i < n; i++) cs.push([n === 1 ? 0 : -span + (2 * span * i) / (n - 1), r]);
    s = { cs, I: (L * L + W * W) / 12, L, W, r }; cache.set(P, s); return s;
  }
  C.shape = shape;

  /* contact d'un cercle (cx,cy,r) avec un obstacle rectangulaire / elliptique : écrit {nx,ny,pen} dans out, faux sinon */
  function circleVsObstacle(o, cx, cy, r, out) {
    if (o.type === "rock") {
      const mx = o.x + o.w / 2, my = o.y + o.h / 2, rx = o.w / 2, ry = o.h / 2, u = (cx - mx) / rx, v = (cy - my) / ry, d = Math.hypot(u, v), rm = Math.min(rx, ry);
      const lim = 1 + r / rm; if (d >= lim) return false;
      let nx = u / rx, ny = v / ry, l = Math.hypot(nx, ny); if (l < 1e-6) { nx = 1; ny = 0; l = 1; }
      out.nx = nx / l; out.ny = ny / l; out.pen = (lim - d) * rm; return true;
    }
    const qx = Math.max(o.x, Math.min(cx, o.x + o.w)), qy = Math.max(o.y, Math.min(cy, o.y + o.h)), dx = cx - qx, dy = cy - qy, d2 = dx * dx + dy * dy;
    if (d2 >= r * r) return false;
    if (d2 > 1e-6) { const d = Math.sqrt(d2); out.nx = dx / d; out.ny = dy / d; out.pen = r - d; return true; }
    // centre dans le rectangle : sortie par le bord le plus proche
    const l = cx - o.x, rr = o.x + o.w - cx, t = cy - o.y, b = o.y + o.h - cy, m = Math.min(l, rr, t, b);
    if (m === l) { out.nx = -1; out.ny = 0; } else if (m === rr) { out.nx = 1; out.ny = 0; } else if (m === t) { out.nx = 0; out.ny = -1; } else { out.nx = 0; out.ny = 1; }
    out.pen = m + r; return true;
  }

  /* un arbre cède-t-il à ce char ? (quantité de mouvement en t·m/s contre le diamètre du tronc) */
  function treeYields(tank, tree, vMs) {
    const tons = tank._tankModules && tank._tankModules.weightTons || tank.profile.weightTons || 30, rm = tree.r / M2PX;
    return tons * vMs >= 14 * Math.pow(rm / 0.3, 2);
  }

  /* Résout les contacts d'un char avec le décor. À appeler une fois par tick après le déplacement. Retourne la vitesse d'impact (m/s). */
  C.world = function (tank, prevX, prevY) {
    const P = tank.profile, sh = shape(P), a = tank.alphaTank, sn = Math.sin(a), cs = Math.cos(a), fx = sn, fy = -cs, rx = cs, ry = sn;
    let worst = 0, iters = 0, tw = 0;
    const tons = tank._tankModules && tank._tankModules.weightTons || P.weightTons || 30;
    for (; iters < 3; iters++) {
      let any = false;
      for (const [off, r] of sh.cs) {
        const cx = tank.x + fx * off, cy = tank.y + fy * off;
        _hits.length = 0; const h = {};
        for (const o of obstaclesNear(cx, cy)) { const q = {}; if (circleVsObstacle(o, cx, cy, r, q)) _hits.push(q); }
        for (const tr of TreeField.near(cx, cy, _trees)) {
          const dx = cx - tr.x, dy = cy - tr.y, d = Math.hypot(dx, dy), rr = r + tr.r;
          if (d >= rr) continue;
          const vms = Math.hypot(tank.speed, tank.lat) * MS;
          if (treeYields(tank, tr, vms)) { TreeField.felled++; if (typeof World !== "undefined" && World.fellTree) World.fellTree(tr, fx * Math.sign(tank.speed || 1), fy * Math.sign(tank.speed || 1)); tank.speed *= 0.93; tank.lat *= 0.93; if (vms > 2 && tank === localTank && typeof Cam !== "undefined") Cam.shake(0.08 + vms * 0.012); continue; }
          const l = d > 1e-4 ? d : 1; _hits.push({ nx: d > 1e-4 ? dx / l : 1, ny: d > 1e-4 ? dy / l : 0, pen: rr - d });
        }
        for (const q of _hits) {
          any = true;
          const push = Math.min(q.pen, 8);                                   // pas de téléportation si le char est déjà enfoncé
          tank.x += q.nx * push * 0.9; tank.y += q.ny * push * 0.9;
          // vitesse du char au point de contact (translation seulement), puis réponse
          const vx = fx * tank.speed + rx * tank.lat, vy = fy * tank.speed + ry * tank.lat, vn = vx * q.nx + vy * q.ny;
          if (vn < 0) {
            const e = 0.06, j = -(1 + e) * vn;                               // impulsion par unité de masse
            let nvx = vx + q.nx * j, nvy = vy + q.ny * j;
            const tx = -q.ny, ty = q.nx, vt = nvx * tx + nvy * ty, fr = Math.min(Math.abs(vt), 0.012 + 0.08 * (-vn)) * Math.sign(vt);
            nvx -= tx * fr; nvy -= ty * fr;                                  // frottement le long de la paroi
            tank.speed = nvx * fx + nvy * fy; tank.lat = nvx * rx + nvy * ry;
            // couple : l'impulsion appliquée à `off` devant le centre fait pivoter la caisse
            const cr = (fx * off) * (q.ny * j) - (fy * off) * (q.nx * j);
            tank.angularVelocity += clamp(cr / sh.I * 0.9, -0.012, 0.012);
            worst = Math.max(worst, -vn * MS); tw++;
          }
        }
      }
      if (!any) break;
    }
    // sécurité : le centre ne doit jamais rester dans un obstacle (déplacement trop rapide)
    if (obstacleBlocksPoint(tank.x, tank.y, Math.min(sh.r * 0.35, 8))) { tank.x = prevX; tank.y = prevY; tank.speed *= 0.2; tank.lat *= 0.2; }
    if (worst > 1.2) {
      tank.angularVelocity *= 0.85;
      if (tank === localTank && typeof Cam !== "undefined") Cam.shake(Math.min(0.9, worst * 0.07));
      if (worst > 2.5 && typeof FX !== "undefined" && FX.dust) FX.dust(tank.x * PX, tank.y * PX, Math.min(8, worst), (tank.gz || 0) * PX);
      if (tank._onCrash) tank._onCrash(worst, tons);
    }
    return worst;
  };

  /* Chars entre eux : masses, impulsions, séparation proportionnelle à l'inverse de la masse. */
  C.tanks = function (list) {
    for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
      const A = list[i], B = list[j], sa = shape(A.profile), sb = shape(B.profile);
      if (Math.hypot(B.x - A.x, B.y - A.y) > (sa.L + sb.L) * 0.5 + 10) continue;
      const ma = A._tankModules && A._tankModules.weightTons || A.profile.weightTons || 30, mb = B._tankModules && B._tankModules.weightTons || B.profile.weightTons || 30;
      // un char distant est piloté par le réseau : pour nous c'est un mur mobile (masse infinie)
      const ia = A.remote ? 0 : 1 / ma, ib = B.remote ? 0 : 1 / mb; if (ia + ib === 0) continue;
      let best = null;
      for (const [oa, ra] of sa.cs) for (const [ob, rb] of sb.cs) {
        const ax = A.x + Math.sin(A.alphaTank) * oa, ay = A.y - Math.cos(A.alphaTank) * oa, bx = B.x + Math.sin(B.alphaTank) * ob, by = B.y - Math.cos(B.alphaTank) * ob;
        const dx = bx - ax, dy = by - ay, d = Math.hypot(dx, dy), min = ra + rb;
        if (d < min && (!best || min - d > best.pen)) best = { nx: d > 1e-4 ? dx / d : 1, ny: d > 1e-4 ? dy / d : 0, pen: min - d };
      }
      if (!best) continue;
      const pen = Math.min(best.pen, 10), s = ia + ib;
      A.x -= best.nx * pen * (ia / s); A.y -= best.ny * pen * (ia / s); B.x += best.nx * pen * (ib / s); B.y += best.ny * pen * (ib / s);
      const va = [Math.sin(A.alphaTank) * A.speed + Math.cos(A.alphaTank) * A.lat, -Math.cos(A.alphaTank) * A.speed + Math.sin(A.alphaTank) * A.lat],
            vb = [Math.sin(B.alphaTank) * B.speed + Math.cos(B.alphaTank) * B.lat, -Math.cos(B.alphaTank) * B.speed + Math.sin(B.alphaTank) * B.lat];
      const rv = (vb[0] - va[0]) * best.nx + (vb[1] - va[1]) * best.ny;
      if (rv < 0) {
        const jj = -(1 + 0.08) * rv / s;                                      // impulsion
        const set = (T, v, k) => { const w0 = v[0] + best.nx * jj * k, w1 = v[1] + best.ny * jj * k; T.speed = w0 * Math.sin(T.alphaTank) - w1 * Math.cos(T.alphaTank); T.lat = w0 * Math.cos(T.alphaTank) + w1 * Math.sin(T.alphaTank); };
        if (ia) set(A, va, -ia); if (ib) set(B, vb, ib);
        const im = -rv * MS;
        if (im > 1.2) for (const T of [A, B]) if (T === localTank && typeof Cam !== "undefined") Cam.shake(Math.min(0.9, im * 0.06));
      }
    }
  };
  return C;
})();
