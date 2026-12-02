/* ==========================================================================
   ARENA-MAIN.JS — Boucle principale, boot, spawn.
   ========================================================================== */
console.log("[TankArena] chargement : arena-main.js");

let localTank = null, gameOver = false, mobileMode = false;
let _time = 0, _last = 0;
const STEP = 1 / 60;

async function boot() {
  try {
    HUD.init();
    HUD.setLoading(0.05, "Initialisation…");
    World.init();
    HUD.setLoading(0.2, "Terrain…");
    await World.buildMap();
    HUD.setLoading(0.5, "Véhicules…");
    localTank = await spawnLocalTank();
    HUD.setLoading(0.7, "Réseau…");
    if (typeof Net !== "undefined") await Net.connect();
    HUD.setLoading(0.85, "Contrôles…");
    setupControls(document.getElementById("Game"));
    if (typeof Infantry !== "undefined" && Infantry.init) {
      try { Infantry.init(World.S.scene, World.S.camera, World.S.renderer); } catch (e) { console.warn(e); }
    }
    HUD.setLoading(1, "Prêt");
    setTimeout(() => { HUD.hideLoading(); }, 200);
    requestAnimationFrame(frame);
  } catch (e) {
    console.error("[boot]", e);
    HUD.toast("Erreur de chargement : " + (e.message || e));
  }
}

async function spawnLocalTank() {
  const key = (typeof ARENA_CFG !== "undefined" && ARENA_CFG.tank) || "tiger_e";
  const t = await Tank.create(key, 0, 0, 0);
  t._playerName = (typeof Account !== "undefined" && Account.name) || "Joueur";
  return t;
}

function frame(now) {
  requestAnimationFrame(frame);
  if (!_last) _last = now;
  const dt = Math.min(0.05, (now - _last) / 1000);
  _last = now;
  _time += dt;

  if (typeof Game !== "undefined" && Game.paused) {
    World.render();
    return;
  }

  applyPlayerInput();
  if (localTank && !localTank.destroyed) {
    localTank.update(dt);
  }
  if (typeof Net !== "undefined" && Net.on) Net.update(dt);

  if (typeof Cam !== "undefined") {
    try { Cam.update(dt, World.S.camera); Cam.computeAim(); } catch (e) { }
  }
  if (localTank && localTank.view && localTank.view.root)
    World.update(_time, localTank.view.root.position);
  else
    World.update(_time, null);

  if (typeof HUD !== "undefined") HUD.update(dt, World.S.camera, typeof Rules !== "undefined" ? Rules : null);
  World.render();
}

addEventListener("load", () => { boot().catch(e => console.error(e)); });
