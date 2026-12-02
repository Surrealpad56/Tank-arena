/* ==========================================================================
   ARENA-MAIN.JS — Boot, boucle de jeu, démarrage.
   ========================================================================== */
console.log("[TankArena] chargement : arena-main.js");

let localTank = null;
let gameOver = false;
let _time = 0;
let STEP = 1 / 60;

async function boot() {
  try {
    HUD.init();
    HUD.setLoading(0.05, "Initialisation…");
    World.init();
    Cam.init(World.S.camera);
    setupControls(World.S.canvas || document.getElementById("Game"));
    if (typeof Infantry !== "undefined" && Infantry.init) {
      Infantry.init(World.S.scene, World.S.camera, World.S.renderer);
    }
    HUD.setLoading(0.3, "Chargement carte…");
    await World.loadMap();
    HUD.setLoading(0.7, "Chars…");
    // spawn local tank etc. handled by existing flow
    HUD.setLoading(1, "Prêt");
    HUD.hideLoading();
    requestAnimationFrame(frame);
  } catch (e) {
    console.error("[boot]", e);
    HUD.toast("Erreur de démarrage : " + (e.message || e));
  }
}

function frame(t) {
  requestAnimationFrame(frame);
  const now = t * 0.001;
  const dt = Math.min(0.05, now - (_time || now));
  _time = now;
  if (typeof Game !== "undefined" && Game.paused) {
    World.render && World.render();
    return;
  }
  if (typeof applyPlayerInput === "function") applyPlayerInput();
  if (localTank && !localTank.destroyed) {
    // tank sim tick if needed
  }
  if (typeof Cam !== "undefined" && Cam.update) {
    try { Cam.update(dt, World.S.camera); } catch (e) { Cam.update(dt); }
  }
  if (typeof Cam !== "undefined" && Cam.computeAim) Cam.computeAim();
  if (localTank && localTank.view && localTank.view.root) {
    World.update(_time, localTank.view.root.position);
  } else if (typeof World !== "undefined" && World.update) {
    World.update(_time, null);
  }
  if (typeof HUD !== "undefined" && HUD.update) HUD.update(dt, World.S.camera, typeof Rules !== "undefined" ? Rules : null);
  if (typeof Infantry !== "undefined" && Infantry.enabled && Infantry.update && typeof Input !== "undefined") {
    // updated via applyPlayerInput when on foot
  }
  if (typeof World !== "undefined" && World.render) World.render();
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", () => { if (typeof boot === "function") boot(); });
} else {
  setTimeout(() => { if (typeof boot === "function") boot(); }, 0);
}
