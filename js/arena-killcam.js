/* ==========================================================================
   ARENA-KILLCAM.JS — Caméra d'impact : quand votre obus pénètre un char, la caméra tourne autour de lui,
   le char devient un fantôme bleu translucide et l'intérieur apparaît (modules verts / orange / rouges,
   obus et charges des soutes un par un, trajet de l'obus). Purement visuel : la partie continue.
   Réglage : Settings « killcam ». Entrée = passer.
   ========================================================================== */
console.log("[TankArena] chargement : arena-killcam.js");

const Killcam = (function () {
  const K = { active: false };
  let st = null, lastEnd = -99, box = null;
  const GHOST = 0x2aa4ff;

  function ghost(tank) {
    const saved = [];
    tank.view.root.traverse(o => {
      if (!o.isMesh || !o.material || o.userData.__kcSkip) return;
      const orig = o.material, mk = m => { const c = m.clone(); c.transparent = true; c.opacity = 0.3; c.depthWrite = false; c.fog = false; if (c.color) c.color.setHex(GHOST); if ("emissive" in c) { c.emissive.setHex(GHOST); c.emissiveIntensity = 1.1; } return c; };
      saved.push({ o, orig }); o.material = Array.isArray(orig) ? orig.map(mk) : mk(orig);
    });
    return saved;
  }
  function unghost(saved) {
    for (const s of saved) { const cur = s.o.material; s.o.material = s.orig; for (const m of (Array.isArray(cur) ? cur : [cur])) if (m && m.dispose) m.dispose(); }
  }
  function ui(tank, rep) {
    box = document.createElement("div");
    box.style.cssText = "position:fixed;inset:0;pointer-events:none;z-index:60;background:radial-gradient(ellipse at center,rgba(0,30,60,.05) 35%,rgba(0,12,30,.55) 100%);font-family:system-ui,sans-serif;color:#fff;text-shadow:0 1px 3px #000";
    const ch = (rep.changes || []).slice(0, 8).map(c => { const dead = c.to <= 0, cr = c.m.kind === "crew", col = dead ? "#ff5a44" : "#ffb000"; return `<div style="margin:2px 0"><span style="display:inline-block;width:9px;height:9px;border-radius:2px;background:${col};margin-right:7px"></span>${esc2(c.m.label)} — ${cr ? (dead ? "hors de combat" : "blessé") : (dead ? "détruit" : "endommagé")}</div>`; }).join("");
    const notes = (rep.notes || []).slice(0, 3).map(n => `<div style="opacity:.85">${esc2(n)}</div>`).join("");
    box.innerHTML = `<div style="position:absolute;top:9%;left:0;right:0;text-align:center"><div style="display:inline-block;background:rgba(0,0,0,.55);padding:8px 18px;border-radius:6px;font-weight:700;font-size:20px;letter-spacing:.04em">IMPACT <span style="color:#ffd24d">${esc2(tank.profile.name || tank.profile.key || "char")}</span></div></div>` +
      `<div style="position:absolute;right:3%;top:30%;background:rgba(0,0,0,.5);padding:10px 14px;border-radius:6px;font-size:15px;min-width:200px">${ch || '<div style="opacity:.85">Aucun module touché</div>'}${notes}</div>` +
      `<div style="position:absolute;right:5%;bottom:6%;font-size:13px;opacity:.8">Entrée : passer</div>`;
    document.body.appendChild(box);
  }
  const esc2 = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" }[c]));

  K.start = function (tank, rep) {
    try {
      if (K.active || !Settings.get("killcam") || !tank || !tank.view || !tank.int || !localTank || localTank.destroyed) return;
      if (performance.now() / 1000 - lastEnd < 5) return;                                     // pas de killcam en rafale
      if (!(rep && ((rep.changes && rep.changes.length) || tank.destroyed))) return;
      if (typeof Cam !== "undefined" && Cam.sniper) Cam.setSniper(false);
      const dur = tank.destroyed || (rep.changes || []).some(c => c.m.kind === "crew" && c.to <= 0) ? 4.2 : 3.2;
      Dmg.showXray(tank, dur + 1); if (tank.int.xray) { tank.int.xray.keep = true; for (const i of tank.int.xray.items) if (i.mesh) i.mesh.material.opacity = i.m.kind === "ring" ? 0.2 : 0.62; }
      st = { tank, t: 0, dur, saved: ghost(tank), a0: null, from: null };
      ui(tank, rep); K.active = true; addEventListener("keydown", onKey, true);
    } catch (e) { console.warn("[Killcam]", e); K.stop(); }
  };
  function onKey(e) { if (e.code === "Enter" || e.code === "NumpadEnter") { e.preventDefault(); e.stopPropagation(); K.stop(); } }
  K.stop = function () {
    removeEventListener("keydown", onKey, true);
    if (st) { try { unghost(st.saved); } catch (e) { } try { Dmg.hideXray(st.tank); } catch (e) { } }
    if (box) { box.remove(); box = null; }
    st = null; K.active = false; lastEnd = performance.now() / 1000;
  };
  /* Appelée par Cam.update après le calcul normal : remplace la pose de la caméra. */
  K.apply = function (dt, cam) {
    if (!st) return;
    const tk = st.tank; if (!tk.view || !tk.view.root) { K.stop(); return; }
    st.t += dt; if (st.t >= st.dur || localTank.destroyed) { K.stop(); return; }
    const p = tk.view.root.position, P = tk.profile, me = localTank.view.root.position;
    if (st.a0 === null) { st.a0 = Math.atan2(me.z - p.z, me.x - p.x); st.from = { pos: cam.position.clone(), look: cam.position.clone().add(Cam.dir.clone().multiplyScalar(20)) }; }
    const u = st.t / st.dur, e = u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2;
    const ang = st.a0 + 0.35 + e * 1.15, R = Math.max(7, P.L * 1.55 + 3.5), cy = p.y + P.hullTop * 0.55;
    const want = new THREE.Vector3(p.x + Math.cos(ang) * R, cy + P.hullTop * 0.9 + 1.2 + 0.8 * Math.sin(u * Math.PI), p.z + Math.sin(ang) * R);
    const look = new THREE.Vector3(p.x, cy, p.z), k = Math.min(1, st.t / 0.45), s = k * k * (3 - 2 * k);
    cam.position.copy(st.from.pos).lerp(want, s);
    cam.fov += (46 - cam.fov) * s; cam.updateProjectionMatrix();
    cam.lookAt(st.from.look.clone().lerp(look, s));
  };
  return K;
})();
