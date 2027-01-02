/* ==========================================================================
   CAD-GL.JS — Visionneuse 3D de l'Atelier CAO (WebGL pur, sans bibliothèque)
   Solides ombrés à arêtes vives, grille, axes, plan d'esquisse, caméra orbitale.
   Repère : millimètres, +X avant, +Y haut, +Z droite.
   ========================================================================== */
(function (G) {
  "use strict";
  const VS = "attribute vec3 aP;attribute vec3 aN;uniform mat4 uVP;varying vec3 vN;varying vec3 vW;void main(){vN=aN;vW=aP;gl_Position=uVP*vec4(aP,1.);}";
  const FS = "precision mediump float;varying vec3 vN;varying vec3 vW;uniform vec3 uC;uniform float uA;uniform vec4 uK;uniform float uKo;void main(){if(uKo>.5&&dot(vW,uK.xyz)>uK.w)discard;if(uKo>.5&&!gl_FrontFacing&&uA>.99){gl_FragColor=vec4(.95,.62,.2,1.);return;}vec3 n=normalize(vN);if(!gl_FrontFacing)n=-n;float d=max(dot(n,normalize(vec3(.45,.8,.5))),0.)*.62+max(dot(n,normalize(vec3(-.6,.2,-.4))),0.)*.22;float a=.34+.28*(n.y*.5+.5);gl_FragColor=vec4(uC*(a+d),uA);}";
  const LVS = "attribute vec3 aP;uniform mat4 uVP;varying vec3 vW;void main(){vW=aP;gl_Position=uVP*vec4(aP,1.);gl_Position.z-=.0004*gl_Position.w;}";
  const LFS = "precision mediump float;varying vec3 vW;uniform vec4 uC;uniform vec4 uK;uniform float uKo;void main(){if(uKo>.5&&dot(vW,uK.xyz)>uK.w)discard;gl_FragColor=uC;}";
  const hex = h => { const m = /^#?([0-9a-f]{6})$/i.exec(h || ""); const v = m ? parseInt(m[1], 16) : 0x888888; return [(v >> 16) / 255, ((v >> 8) & 255) / 255, (v & 255) / 255]; };

  class CADView {
    constructor(glc, ov) {
      this.glc = glc; this.ov = ov; this.octx = ov.getContext("2d"); this.W = 800; this.H = 600; this.items = new Map();
      this.gl = glc.getContext("webgl", { antialias: true, alpha: false, preserveDrawingBuffer: false }); const gl = this.gl;
      if (!gl) throw new Error("WebGL indisponible");
      const mk = (vs, fs) => { const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o)); return o; }; const p = gl.createProgram(); gl.attachShader(p, sh(gl.VERTEX_SHADER, vs)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, fs)); gl.linkProgram(p); return p; };
      this.ps = mk(VS, FS); this.pl = mk(LVS, LFS); const U = (p, n) => gl.getUniformLocation(p, n);
      this.u = { vp: U(this.ps, "uVP"), c: U(this.ps, "uC"), a: U(this.ps, "uA"), lvp: U(this.pl, "uVP"), lc: U(this.pl, "uC"), k: U(this.ps, "uK"), ko: U(this.ps, "uKo"), lk: U(this.pl, "uK"), lko: U(this.pl, "uKo") }; this.cut = null; this.clipLines = false;
      this.cam = { yaw: 0.75, pitch: 0.45, dist: 14000, t: [3000, 900, 0], fov: 0.62 }; this.VP = new Float32Array(16); this.B = null; this.dyn = gl.createBuffer(); this.grid = null; this.buildGrid(); this.plane = null; this.update();
    }
    buildGrid() {
      const gl = this.gl, a = [], ax = [], E = 30000; for (let i = -E; i <= E; i += 1000) { if (i === 0) continue; const maj = i % 5000 === 0; (maj ? ax : a).push(i, 0, -E, i, 0, E, -E, 0, i, E, 0, i); }
      this.gridMinor = this.upload(new Float32Array(a)); this.gridMajor = this.upload(new Float32Array(ax)); this.axes = [[[-E, 0, 0, E, 0, 0], [1, .35, .3]], [[0, 0, 0, 0, E, 0], [.4, .85, .4]], [[0, 0, -E, 0, 0, E], [.35, .55, 1]]].map(([v, c]) => ({ b: this.upload(new Float32Array(v)), c }));
    }
    upload(arr) { const gl = this.gl, b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, arr, gl.STATIC_DRAW); return { b, n: arr.length / 3 }; }
    resize() { const r = this.glc.parentElement.getBoundingClientRect(), d = Math.min(2, window.devicePixelRatio || 1); this.W = Math.max(2, r.width); this.H = Math.max(2, r.height); for (const c of [this.glc, this.ov]) { c.width = Math.round(this.W * d); c.height = Math.round(this.H * d); } this.octx.setTransform(d, 0, 0, d, 0, 0); this.update(); }
    /* ── caméra ── */
    eye() { const c = this.cam, cp = Math.cos(c.pitch); return [c.t[0] + c.dist * cp * Math.sin(c.yaw), c.t[1] + c.dist * Math.sin(c.pitch), c.t[2] + c.dist * cp * Math.cos(c.yaw)]; }
    update() {
      const c = this.cam, e = this.eye(), f = norm(sub(c.t, e)); let r = cross(f, [0, 1, 0]); if (Math.hypot(r[0], r[1], r[2]) < 1e-6) r = [1, 0, 0]; r = norm(r); const u = cross(r, f), n = Math.max(5, c.dist * 0.01), fa = c.dist * 80 + 20000, th = 1 / Math.tan(c.fov / 2), asp = this.W / this.H;
      const V = [r[0], u[0], -f[0], 0, r[1], u[1], -f[1], 0, r[2], u[2], -f[2], 0, -dot(r, e), -dot(u, e), dot(f, e), 1];
      const P = [th / asp, 0, 0, 0, 0, th, 0, 0, 0, 0, (fa + n) / (n - fa), -1, 0, 0, 2 * fa * n / (n - fa), 0], O = this.VP;
      for (let cc = 0; cc < 4; cc++) for (let rr = 0; rr < 4; rr++) { let v = 0; for (let k = 0; k < 4; k++) v += P[k * 4 + rr] * V[cc * 4 + k]; O[cc * 4 + rr] = v; }
      this.B = { e, f, r, u };
    }
    orbit(dx, dy) { const c = this.cam; c.yaw -= dx * 0.006; c.pitch = Math.max(-1.55, Math.min(1.55, c.pitch + dy * 0.006)); this.update(); }
    pan(dx, dy) { const c = this.cam, k = c.dist * 2 * Math.tan(c.fov / 2) / this.H; for (let i = 0; i < 3; i++) c.t[i] += -this.B.r[i] * dx * k + this.B.u[i] * dy * k; this.update(); }
    zoom(f, px, py) { const c = this.cam; c.dist = Math.max(120, Math.min(120000, c.dist * f)); this.update(); }
    view(name) { const c = this.cam, V = { side: [0, 0], top: [0, 1.5], front: [Math.PI / 2, 0], back: [-Math.PI / 2, 0], iso: [0.75, 0.45], left: [Math.PI, 0] }[name]; if (!V) return; c.yaw = V[0]; c.pitch = V[1]; this.update(); }
    normalTo(n) { const c = this.cam; c.yaw = Math.atan2(n[0], n[2]); c.pitch = Math.max(-1.5, Math.min(1.5, Math.asin(Math.max(-1, Math.min(1, n[1]))))); this.update(); }
    frame(b) { if (!b) return; const c = this.cam; c.t = [(b[0] + b[3]) / 2, (b[1] + b[4]) / 2, (b[2] + b[5]) / 2]; c.dist = Math.max(1500, Math.hypot(b[3] - b[0], b[4] - b[1], b[5] - b[2]) * 1.5); this.update(); }
    project(p) { const m = this.VP, w = m[3] * p[0] + m[7] * p[1] + m[11] * p[2] + m[15]; if (w <= 1e-6) return null; return [(m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12]) / w * 0.5 * this.W + this.W / 2, this.H / 2 - (m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13]) / w * 0.5 * this.H, w]; }
    ray(px, py) { const nx = px / this.W * 2 - 1, ny = 1 - py / this.H * 2, th = Math.tan(this.cam.fov / 2), asp = this.W / this.H, B = this.B; return { o: B.e.slice(), d: norm([B.f[0] + B.r[0] * nx * th * asp + B.u[0] * ny * th, B.f[1] + B.r[1] * nx * th * asp + B.u[1] * ny * th, B.f[2] + B.r[2] * nx * th * asp + B.u[2] * ny * th]) }; }
    /* intersection du rayon avec un plan {o,n} → point monde ou null */
    rayPlane(ray, o, n) { const dn = dot(ray.d, n); if (Math.abs(dn) < 1e-9) return null; const t = dot(sub(o, ray.o), n) / dn; return t > 0 ? [ray.o[0] + ray.d[0] * t, ray.o[1] + ray.d[1] * t, ray.o[2] + ray.d[2] * t] : null; }
    /* ── contenu ── */
    setItem(id, mesh, o) {            // o : { color, alpha, edge, key }
      const gl = this.gl; let it = this.items.get(id); if (it && it.key === o.key) { Object.assign(it, { color: hex(o.color), alpha: o.alpha, edge: o.edge, visible: o.visible !== false }); return; }
      if (it) { gl.deleteBuffer(it.bp); gl.deleteBuffer(it.bn); gl.deleteBuffer(it.bl); }
      it = { key: o.key, color: hex(o.color), alpha: o.alpha, edge: o.edge, visible: o.visible !== false, n: mesh.pos.length / 3, nl: mesh.lines.length / 3 };
      it.bp = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, it.bp); gl.bufferData(gl.ARRAY_BUFFER, mesh.pos, gl.STATIC_DRAW);
      it.bn = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, it.bn); gl.bufferData(gl.ARRAY_BUFFER, mesh.nor, gl.STATIC_DRAW);
      it.bl = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, it.bl); gl.bufferData(gl.ARRAY_BUFFER, mesh.lines, gl.STATIC_DRAW); this.items.set(id, it);
    }
    prune(ids) { const gl = this.gl; for (const [k, it] of this.items) if (!ids.has(k)) { gl.deleteBuffer(it.bp); gl.deleteBuffer(it.bn); gl.deleteBuffer(it.bl); this.items.delete(k); } }
    linesTop(arr, color, alpha) { const gl = this.gl; gl.disable(gl.DEPTH_TEST); this.lines(arr, color, alpha); gl.enable(gl.DEPTH_TEST); }
    lines(arr, color, alpha) { const gl = this.gl; gl.bindBuffer(gl.ARRAY_BUFFER, this.dyn); gl.bufferData(gl.ARRAY_BUFFER, arr, gl.DYNAMIC_DRAW); this.drawBuf(this.dyn, arr.length / 3, color, alpha === undefined ? 1 : alpha, gl.LINES); }
    drawBuf(buf, n, c, a, mode) { const gl = this.gl; if (!n) return; gl.useProgram(this.pl); gl.uniformMatrix4fv(this.u.lvp, false, this.VP); gl.uniform4f(this.u.lc, c[0], c[1], c[2], a); { const K = this.cut; gl.uniform1f(this.u.lko, K && this.clipLines ? 1 : 0); if (K) gl.uniform4f(this.u.lk, K[0], K[1], K[2], K[3]); } gl.bindBuffer(gl.ARRAY_BUFFER, buf.b || buf); const loc = gl.getAttribLocation(this.pl, "aP"); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 3, gl.FLOAT, false, 0, 0); gl.drawArrays(mode, 0, n); }
    draw(extra) {
      const gl = this.gl; gl.viewport(0, 0, this.glc.width, this.glc.height); gl.clearColor(0.078, 0.095, 0.125, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.enable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.depthMask(false); this.drawBuf(this.gridMinor, this.gridMinor.n, [0.2, 0.25, 0.32], 0.7, gl.LINES); this.drawBuf(this.gridMajor, this.gridMajor.n, [0.3, 0.38, 0.48], 0.9, gl.LINES); gl.depthMask(true);
      for (const a of this.axes) this.drawBuf(a.b, a.b.n, a.c, 0.9, gl.LINES);
      gl.useProgram(this.ps); gl.uniformMatrix4fv(this.u.vp, false, this.VP); gl.uniform1f(this.u.ko, this.cut ? 1 : 0); if (this.cut) gl.uniform4f(this.u.k, this.cut[0], this.cut[1], this.cut[2], this.cut[3]); const pa = gl.getAttribLocation(this.ps, "aP"), na = gl.getAttribLocation(this.ps, "aN");
      const opaque = [], glass = []; for (const it of this.items.values()) if (it.visible) (it.alpha < 0.99 ? glass : opaque).push(it);
      gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1, 1);
      const solid = it => { gl.useProgram(this.ps); gl.uniform3f(this.u.c, it.color[0], it.color[1], it.color[2]); gl.uniform1f(this.u.a, it.alpha); gl.bindBuffer(gl.ARRAY_BUFFER, it.bp); gl.enableVertexAttribArray(pa); gl.vertexAttribPointer(pa, 3, gl.FLOAT, false, 0, 0); gl.bindBuffer(gl.ARRAY_BUFFER, it.bn); gl.enableVertexAttribArray(na); gl.vertexAttribPointer(na, 3, gl.FLOAT, false, 0, 0); gl.drawArrays(gl.TRIANGLES, 0, it.n); };
      for (const it of opaque) solid(it); gl.disable(gl.POLYGON_OFFSET_FILL);
      this.clipLines = true; for (const it of opaque.concat(glass)) { if (it.nl) this.drawBuf({ b: it.bl }, it.nl, it.edge, it.alpha < 0.99 ? 0.5 : 1, gl.LINES); } this.clipLines = false;
      gl.depthMask(false); gl.enable(gl.POLYGON_OFFSET_FILL); for (const it of glass) solid(it); gl.disable(gl.POLYGON_OFFSET_FILL); gl.depthMask(true);
      if (extra) extra(this); gl.disable(gl.BLEND);
    }
    /* quadrilatère translucide du plan d'esquisse */
    planeQuad(fr, half) { const w = (u, v) => [fr.o[0] + fr.x[0] * u + fr.y[0] * v, fr.o[1] + fr.x[1] * u + fr.y[1] * v, fr.o[2] + fr.x[2] * u + fr.y[2] * v], gl = this.gl, q = [w(-half, -half), w(half, -half), w(half, half), w(-half, -half), w(half, half), w(-half, half)].flat(), edge = [w(-half, -half), w(half, -half), w(half, -half), w(half, half), w(half, half), w(-half, half), w(-half, half), w(-half, -half)].flat();
      gl.depthMask(false); gl.bindBuffer(gl.ARRAY_BUFFER, this.dyn); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(q), gl.DYNAMIC_DRAW); this.drawBuf(this.dyn, 6, [0.3, 0.55, 0.9], 0.08, gl.TRIANGLES); gl.depthMask(true); this.lines(new Float32Array(edge), [0.35, 0.65, 1], 0.8); }
  }
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], norm = a => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
  G.CADView = CADView;
})(window);
