/* ==========================================================================
   ARENA-MAIN.JS — Démarrage (chargement réel avec progression), mise en
   place de la partie selon la configuration du QG, boucle principale à pas
   fixe (60 Hz) avec interpolation de rendu.
   Doit être chargé en dernier.
   ========================================================================== */
console.log("[TankArena] chargement : arena-main.js");

const STEP = 1 / 60;
let _acc = 0, _last = 0, _time = 0, _running = false;
const AUTO = /[?&]auto=1/.test(location.search);

function spawnLocalPlayer() {
  const sp = getSpawnPoint(teamId, ARENA_CFG.mode === "test" ? 2.5 : Math.floor(Math.random() * 6), 6);
  localTank = new Tank(sp.x, sp.y, TankModules, teamId, selectedKey);
  localTank.alphaTank = localTank.pAT = sp.heading; localTank.alphaTurret = localTank.pATu = sp.heading - Math.PI / 2;
  localTank.currentAmmo = selectedAmmos[0];
  localTank._playerName = localStorage.getItem("PlayerName") || "Vous";
  localTank.setTeam(teamId);
}

function populateBots() {
  const cfg = ARENA_CFG;
  const keys = [];
  const mine = teamId || "A", other = mine === "A" ? "B" : "A";
  for (let i = 0; i < cfg.allies; i++) keys.push([mine, i, pickBotKey()]);
  for (let i = 0; i < cfg.enemies; i++) keys.push([other, i, pickBotKey()]);
  if (cfg.mode === "campaign" && cfg.mission && cfg.mission.enemyTanks) { /* déjà géré par pickBotKey */ }
  return keys;
}

async function boot() {
  const canvas = document.getElementById("Game");
  HUD.init(); HUD.showLoading();
  if (typeof THREE === "undefined") { HUD.setLoading(0, "Three.js introuvable"); return; }
  try {
    teamId = "A";
    initAudio();
    if (ARENA_CFG.mode === "multi") { HUD.setLoading(0.01, "Connexion au salon…"); await Net.connect(); teamId = Net.team || "A"; }
    await World.init(canvas, (p, text) => HUD.setLoading(p * 0.8, text));
    HUD.setLoading(0.82, "Chars…");
    selectedKey = ARENA_CFG.tank || selectedKey || "ger_pzkpfw_vi_tiger_e";
    if (!selectedAmmos || !selectedAmmos.length) selectedAmmos = ["ap", "he"];
    spawnLocalPlayer();
    items.push(localTank);
    if (ARENA_CFG.mode !== "test" || ARENA_CFG.allies || ARENA_CFG.enemies) {
      const botKeys = populateBots();
      for (const [team, idx, key] of botKeys) {
        const sp = getSpawnPoint(team, idx, 6);
        const bot = new Tank(sp.x, sp.y, TankModules, team, key);
        bot.alphaTank = bot.pAT = sp.heading; bot.alphaTurret = bot.pATu = sp.heading - Math.PI / 2;
        bot._playerName = "Bot " + (idx + 1);
        bot.setTeam(team);
        bot.isBot = true;
        items.push(bot);
      }
    }
    if (ARENA_CFG.mode === "multi") {
      Net.pushBots && Net.pushBots();
      HUD.setLoading(0.9, "Synchronisation…");
    }
    setupControls(canvas);
    if (typeof Infantry !== "undefined" && Infantry.init) {
      try { Infantry.init(World.S.scene, World.S.camera, World.S.renderer); } catch (e) { console.warn("[Infantry]", e); }
    }
    HUD.setLoading(1, "Prêt");
    setTimeout(() => { HUD.hideLoading(); HUD.showPause(true); }, 300);
    if (AUTO) { Game.started = true; Game.paused = false; HUD.showPause(false); }
    try { setTimeout(() => HUD.toast("Météo : " + Weather.cond.label + " · " + Weather.tod.label), 1800); } catch (e) { }
    _running = true; _last = performance.now();
    requestAnimationFrame(frame);
  } catch (e) {
    console.error("[boot]", e);
    HUD.setLoading(0, "Erreur : " + (e && e.message ? e.message : e));
  }
}

function respawnLocalPlayer() {
  const sp = getSpawnPoint(teamId, Math.floor(Math.random() * 6), 6);
  localTank.respawn(sp.x, sp.y, sp.heading);
  HUD.setRespawn("");
}

function respawnBot(bot) {
  const sp = getSpawnPoint(bot.teamId, Math.floor(Math.random() * 6), 6);
  bot.respawn(sp.x, sp.y, sp.heading);
}

function simStep() {
  if (gameOver) return;
  applyPlayerInput();
  for (const it of items) {
    if (it instanceof Tank) {
      if (it.isBot && !it.destroyed) it.botUpdate && it.botUpdate(STEP);
      it.sim(STEP);
      if (it.destroyed && it._respawnIn > 0 && it !== localTank && ARENA_CFG.mode !== "deathmatch") {
        if (--it._respawnIn === 0 && !gameOver) respawnBot(it);
      }
    }
  }
  if (localTank.destroyed && localTank._respawnIn > 0) {
    localTank._respawnIn--;
    HUD.setRespawn("Réapparition dans " + Math.ceil(localTank._respawnIn / 60) + " s");
    if (localTank._respawnIn === 0) respawnLocalPlayer();
  }
  if (typeof Net !== "undefined" && Net.on) Net.tick && Net.tick(STEP);
  Rules && Rules.tick && Rules.tick(STEP);
}

function frame(now) {
  requestAnimationFrame(frame);
  let dt = (now - _last) / 1000; _last = now; if (dt > 0.25) dt = 0.25; if (dt <= 0) dt = 0.0001;
  const live = !Game.paused || (typeof Net !== "undefined" && Net.on);
  if (live) { _acc += dt; let n = 0; while (_acc >= STEP && n < 5) { simStep(); _acc -= STEP; n++; } if (n === 5) _acc = 0; }
  _time += dt;
  const a = live ? _acc / STEP : 1, fdt = live ? dt : 0;
  const S = World.S;
  for (const it of items) if (it instanceof Tank) {
    it.syncView(a, fdt);
    if (it !== localTank) it.view.setVisible(it.teamId === localTank.teamId || (it.spotLevel || 0) >= 2 || it.destroyed);
    if (live) it.fxUpdate(dt);
  }
  Cam.update(dt, S.camera);
  Cam.computeAim();
  if (!localTank.destroyed) {
    localTank.aimTarget = Cam.aim;
    if (!frame._pred || now - frame._pred > 125) { frame._pred = now; Cam.predictImpact(); }
  } else if (Cam.impact) { Cam.impact.valid = false; }
  if (localTank && localTank.view && localTank.view.root) World.update(_time, localTank.view.root.position);
  FX.update(live ? dt : 0); Dmg.update(live ? dt : 0);
  updateEngineSound(Math.abs(localTank.speed) / (PIXELS_PER_METER * TICK_RATE));
  HUD.update(dt, S.camera, Rules);
  if (typeof Infantry !== "undefined" && Infantry.enabled) Infantry.update(dt, Input);
  if (typeof InfantryWeapons !== "undefined" && InfantryWeapons.enabled) InfantryWeapons.update(dt);
  World.render();
}

window.addEventListener("DOMContentLoaded", boot);
