/* ==========================================================================
   ARENA-COMBAT.JS — Règles, IA bots, spawn, fin de partie.
   Version fonctionnelle (correctifs v2). Pour l'IA avancée complète, copier
   le fichier du zip tank-arena-correctifs-v2.
   ========================================================================== */
console.log("[TankArena] chargement : arena-combat.js");

const Rules = (function () {
  const R = { time: 0, over: false };
  const mode = ARENA_CFG.mode, M = ARENA_CFG.mission;
  R.scoreToWin = (mode === "sandbox" || mode === "test") ? Infinity : mode === "campaign" ? (M ? M.kills : 5) : (ARENA_CFG.scoreToWin || 10);
  R.lives = mode === "campaign" && M ? M.lives : Infinity;
  R.timeLimit = mode === "campaign" && M && M.timeLimit ? M.timeLimit : 0;
  R.modeLabel = () => ({ sandbox: "Entraînement", test: "Champ d'essai", skirmish: "Escarmouche", deathmatch: "Deathmatch", campaign: M ? "Mission " + M.num : "Campagne", online: "Duel", multi: "Multijoueur" }[mode] || "Combat");
  R.objectiveText = function () {
    const mm = t => Math.floor(t / 60) + ":" + String(Math.floor(t % 60)).padStart(2, "0");
    if (mode === "sandbox") return mm(R.time);
    if (mode === "test") return "Cibles : " + livingTanksForTeam("B");
    if (mode === "deathmatch") return "Éliminez toute l'équipe ennemie";
    if (mode === "campaign") {
      let s = Math.max(0, R.scoreToWin - teamScore.A) + " cible" + (R.scoreToWin - teamScore.A > 1 ? "s" : "");
      if (R.lives !== Infinity) s += " · " + Math.max(0, R.lives - battleStats.deaths) + " vie" + (R.lives - battleStats.deaths > 1 ? "s" : "");
      if (R.timeLimit) s += " · " + mm(Math.max(0, R.timeLimit - R.time));
      return s;
    }
    return "Premier à " + R.scoreToWin;
  };
  R.captureScores = () => mode !== "campaign" && mode !== "deathmatch";
  R.respawnAllowed = () => !(mode === "campaign" && R.lives !== Infinity && battleStats.deaths >= R.lives);
  R.tick = function (dt) { if (R.over) return; R.time += dt; if (R.timeLimit && R.time >= R.timeLimit) endMatch(false, "Temps écoulé"); };
  return R;
})();
function captureScores() { return Rules.captureScores(); }
let SCORE_TO_WIN_LIVE = Rules.scoreToWin;
function livingTanksForTeam(team) { return items.filter(it => it instanceof Tank && !it.destroyed && it.teamId === team).length; }
function checkWinCondition() {
  if (gameOver) return;
  if (ARENA_CFG.mode === "deathmatch") {
    const a = livingTanksForTeam("A"), b = livingTanksForTeam("B");
    if (!b) endMatch(teamId === "A", "Équipe alliée victorieuse");
    else if (!a) endMatch(teamId === "B", "Équipe ennemie victorieuse");
    return;
  }
  if (teamScore.A >= Rules.scoreToWin) endMatch(teamId === "A", "Équipe alliée victorieuse");
  else if (teamScore.B >= Rules.scoreToWin) endMatch(teamId === "B", "Équipe ennemie victorieuse");
}
function freeSpotNear(cx, cy, margin) {
  const maxRing = Math.ceil(Math.hypot(MAP_WIDTH, MAP_HEIGHT) / 180);
  for (let ring = 1; ring <= maxRing; ring++) {
    for (let i = 0; i < 16; i++) {
      const a = i * Math.PI / 8, r = ring * 180;
      const x = clamp(cx + Math.cos(a) * r, 220, MAP_WIDTH - 220), y = clamp(cy + Math.sin(a) * r, 220, MAP_HEIGHT - 220);
      if (!obstacleBlocksPoint(x, y, margin)) return { x, y };
    }
  }
  return { x: clamp(MAP_WIDTH / 2, 220, MAP_WIDTH - 220), y: clamp(MAP_HEIGHT / 2, 220, MAP_HEIGHT - 220) };
}
function getSpawnPoint(team, slot, n) {
  const k = slot === undefined ? Math.random() * 6 : slot, cnt = n || 6, c = MAP_LAYOUT.spawn[team === "A" ? "A" : "B"];
  const dx = MAP_WIDTH / 2 - c[0], dy = MAP_HEIGHT / 2 - c[1], d = Math.hypot(dx, dy) || 1, ux = dx / d, uy = dy / d;
  let x = c[0], y = c[1], ok = false;
  for (let t = 0; t < 10; t++) {
    const off = (k - (cnt - 1) / 2) * 300 + (Math.random() - 0.5) * 60, depth = (Math.random() - 0.5) * 240;
    x = clamp(c[0] - uy * off + ux * depth, 200, MAP_WIDTH - 200); y = clamp(c[1] + ux * off + uy * depth, 200, MAP_HEIGHT - 200);
    if (!obstacleBlocksPoint(x, y, 70)) { ok = true; break; }
  }
  if (!ok) ({ x, y } = freeSpotNear(c[0], c[1], 70));
  return { x, y, heading: Math.atan2(ux, -uy) };
}
function placeTestTarget(bot, i, n) {
  const lt = localTank, h = lt.alphaTank, F = { x: Math.sin(h), y: -Math.cos(h) }, Rr = { x: Math.cos(h), y: Math.sin(h) };
  const dist = (ARENA_CFG.testDist || 150) * M2PX, lat = (i - (n - 1) / 2) * 26 * M2PX;
  let x = lt.x, y = lt.y, ok = false;
  for (let t = 0; t < 14; t++) {
    const dd = dist - t * 8 * M2PX * (t % 2 ? 1 : -1) * 0.5;
    x = clamp(lt.x + F.x * dd + Rr.x * lat, 250, MAP_WIDTH - 250); y = clamp(lt.y + F.y * dd + Rr.y * lat, 250, MAP_HEIGHT - 250);
    if (!obstacleBlocksPoint(x, y, 80)) { ok = true; break; }
  }
  if (!ok) ({ x, y } = freeSpotNear(x, y, 80));
  const facing = ARENA_CFG.testBehavior === "patrol" ? h + Math.PI / 2 : h + Math.PI;
  bot.x = bot.px = x; bot.y = bot.py = y; bot.alphaTank = bot.pAT = facing; bot.alphaTurret = bot.pATu = facing - Math.PI / 2;
  bot._home = { x, y, heading: facing };
}
function testReset() {
  if (ARENA_CFG.mode !== "test" || !localTank) return;
  for (const it of items) if (it instanceof Tank && it._home) { it._respawnIn = 0; respawnBot(it); it.reload = 0; }
  if (localTank.destroyed) respawnLocalPlayer();
  localTank.resetModules(); localTank.reload = 0; HUD.toast("Champ d'essai réinitialisé");
}
function pickBotKey() {
  if (ARENA_CFG.mode === "test" && ARENA_CFG.testTarget && ARENA_CFG.testTarget !== "random" && TANK_MODULES[ARENA_CFG.testTarget]) return ARENA_CFG.testTarget;
  const list = ARENA_CFG.enemyTanks && ARENA_CFG.enemyTanks.length ? ARENA_CFG.enemyTanks : null;
  if (list) return list[Math.floor(Math.random() * list.length)];
  const tier = (TECH_TREE[selectedKey] || {}).tier || 1;
  const cands = Object.keys(TANK_MODULES).filter(k => TECH_TREE[k] && Math.abs(TECH_TREE[k].tier - tier) <= 1 && TANK_MODULES[k].ammo);
  return cands[Math.floor(Math.random() * cands.length)] || "Panzer IV Ausf. H";
}
function spawnBot(team, slot, n, key) {
  const k = key || pickBotKey(), sp = getSpawnPoint(team, slot, n), mods = TANK_MODULES[k];
  const bot = new Tank(sp.x, sp.y, mods, team, k);
  bot.alphaTank = sp.heading; bot.alphaTurret = sp.heading - Math.PI / 2; bot.pAT = bot.alphaTank; bot.pATu = bot.alphaTurret;
  bot.isEnemy = team !== (localTank ? localTank.teamId : "A");
  bot._playerName = k; bot.currentAmmo = Object.keys(mods.ammo || {})[0] || "APHE";
  bot._slot = slot; bot._n = n; createBotAI(bot); return bot;
}
function respawnBot(bot) {
  const sp = bot._home ? { x: bot._home.x, y: bot._home.y, heading: bot._home.heading } : getSpawnPoint(bot.teamId, bot._slot, bot._n);
  bot.x = bot.px = sp.x; bot.y = bot.py = sp.y; bot.alphaTank = bot.pAT = sp.heading; bot.alphaTurret = bot.pATu = sp.heading - Math.PI / 2;
  bot.destroyed = false; bot.lat = 0; bot._flipT = 0; bot.accRoll = 0; bot.speed = 0; bot.angularVelocity = 0; bot.reload = 60; bot.gunElevation = bot.pEl = 0;
  bot.resetModules(); bot.view.setDestroyed(false); bot.spotted = false; bot.spotLevel = 0; bot._spotProgress = 0; bot._spottedMemoryTimer = 0; bot._target = null;
}
function onLocalPlayerDestroyed() {
  if (teamId === "A") teamScore.B++; else teamScore.A++;
  if (gameOver) return; Cam.setSniper(false);
  if (!Rules.respawnAllowed()) { setTimeout(() => endMatch(false, "Plus aucune vie"), 2200); return; }
  localTank._respawnIn = 5 * 60; checkWinCondition();
}
function respawnLocalPlayer() {
  if (gameOver) return;
  const t = localTank, sp = getSpawnPoint(teamId, undefined, 6);
  t.x = t.px = sp.x; t.y = t.py = sp.y; t.alphaTank = t.pAT = sp.heading; t.alphaTurret = t.pATu = sp.heading - Math.PI / 2;
  t.destroyed = false; t.lat = 0; t._flipT = 0; t.accRoll = 0; t.speed = 0; t.angularVelocity = 0; t.gear = 0; t.reload = 0; t.gunElevation = 0;
  t.resetModules(); t.view.setDestroyed(false); Cam.yaw = t.alphaTank - Math.PI / 2; HUD.setRespawn(null); HUD.toast("De retour au combat");
}
function onTankKilled(tank, killer) {
  if (killer && killer === localTank) HUD.event("kill", "Vous avez détruit " + (tank._playerName || tank._tankKey));
  const canRespawnBot = ARENA_CFG.mode === "sandbox" || ARENA_CFG.mode === "test" || (ARENA_CFG.mode !== "deathmatch" && ARENA_CFG.respawnBots);
  if (tank._botTick && !gameOver && canRespawnBot) tank._respawnIn = (ARENA_CFG.mode === "sandbox" || ARENA_CFG.mode === "test" ? 4 : 9) * 60;
  else if (ARENA_CFG.mode === "deathmatch") tank._respawnIn = 0;
}
function switchAmmo(type) {
  const t = localTank;
  if (!type || !selectedAmmos.includes(type) || !t || t.currentAmmo === type || t.destroyed) return;
  const baseTicks = (t._tankModules.reloadSec || 8) * 60;
  const crewRatio = t.crewAlive / Object.keys(t.modules.crew).length, crewP = crewRatio < 1 ? 1 + (1 - crewRatio) * 1.5 : 1, loaderP = t.modules.crew.loader ? 1 : 2.5;
  t.reload = Math.round(baseTicks * crewP * loaderP * (t.reload > 5 ? 1.4 : 0.8)); t.reloadMax = Math.max(t.reload, 1);
  t.currentAmmo = type; t._aimKey = null;
}
const DIFF = {
  debutant:  { err: 120, tol: 0.20, think: 40, speed: 0.5, range: 1800 },
  facile:    { err: 80,  tol: 0.15, think: 32, speed: 0.6, range: 2200 },
  moyen:     { err: 40,  tol: 0.08, think: 22, speed: 0.8, range: 2800 },
  difficile: { err: 20,  tol: 0.05, think: 14, speed: 0.95, range: 3400 },
  expert:    { err: 8,   tol: 0.03, think: 10, speed: 1.05, range: 4000 },
  maitre:    { err: 3,   tol: 0.015, think: 6, speed: 1.15, range: 4500 }
};
function enemiesOf(bot) {
  const out = [];
  if (localTank && !localTank.destroyed && localTank.teamId !== bot.teamId) out.push(localTank);
  for (const it of items) if (it instanceof Tank && it !== bot && !it.destroyed && it.teamId !== bot.teamId) out.push(it);
  return out;
}
function objectiveFor(bot) {
  let best = null, bd = 1e12;
  for (const cp of CAPTURE_POINTS) {
    if (cp.owner === bot.teamId && !cp.contested) continue;
    const d = Math.hypot(cp.x - bot.x, cp.y - bot.y); if (d < bd) { bd = d; best = cp; }
  }
  if (best) return { x: best.x, y: best.y, cp: best };
  let hunt = null, hd = 1e12;
  for (const e of enemiesOf(bot)) { const d = Math.hypot(e.x - bot.x, e.y - bot.y); if (d < hd) { hd = d; hunt = e; } }
  if (hunt) return { x: hunt.x, y: hunt.y };
  return { x: MAP_WIDTH / 2, y: MAP_HEIGHT / 2 };
}
function createBotAI(bot) {
  const D = () => DIFF[typeof diffKey === "function" ? diffKey() : ARENA_CFG.difficulty] || DIFF.moyen;
  bot._behav = ARENA_CFG.mode === "test" && bot.teamId === "B" ? (ARENA_CFG.testBehavior || "static") : "combat";
  bot._think = Math.floor(Math.random() * 20); bot._target = null; bot._strafe = Math.random() < 0.5 ? 1 : -1;
  bot._botTick = function () {
    if (this.destroyed || gameOver) return;
    const d = D();
    if (this._behav === "static") { this.aimTarget = { x: this.x + Math.sin(this.alphaTank) * 1500, y: this.y - Math.cos(this.alphaTank) * 1500, z: 40 }; this.drive(0, 0); return; }
    const enemies = enemiesOf(this);
    if (--this._think <= 0) {
      this._think = d.think + Math.floor(Math.random() * 6);
      let best = null, bestDist = Infinity;
      for (const e of enemies) {
        if (!e || e.destroyed) continue;
        const dist = Math.hypot(e.x - this.x, e.y - this.y);
        if (dist < bestDist && dist < d.range * 1.25) { bestDist = dist; best = e; }
      }
      this._target = best;
    }
    const tgt = this._target;
    if (tgt && !tgt.destroyed) {
      this.aimTarget = { x: tgt.x, y: tgt.y, z: (tgt.eyeZ || 40) };
      const dist = Math.hypot(tgt.x - this.x, tgt.y - this.y);
      if (dist > 400) this.drive(d.speed, 0);
      else if (dist < 200) this.drive(-0.3, this._strafe * 0.4);
      else this.drive(0.2, this._strafe * 0.3);
      if (this.reload <= 0 && dist < d.range && this.fire) this.fire();
    } else {
      const obj = objectiveFor(this);
      const dist = Math.hypot(obj.x - this.x, obj.y - this.y);
      if (dist > 150) this.drive(d.speed * 0.7, 0); else this.drive(0, 0);
      this.aimTarget = { x: obj.x, y: obj.y, z: 40 };
    }
  };
}
function endMatch(won, reason) {
  if (gameOver) return;
  gameOver = true; Rules.over = true;
  const mode = ARENA_CFG.mode;
  let xpGain = 0;
  if (mode === "skirmish" || mode === "campaign") {
    const part = 50, killsXp = battleStats.kills * 30, dmgXp = Math.floor(battleStats.damageDealt / 100), winXp = won ? 100 : 0;
    const diffMult = typeof DIFF_XP !== "undefined" ? (DIFF_XP[typeof diffKey === "function" ? diffKey() : ARENA_CFG.difficulty] || 1) : 1;
    xpGain = Math.round((part + killsXp + dmgXp + winXp) * diffMult);
    if (typeof Store !== "undefined" && Store.addXP) Store.addXP(xpGain);
  }
  if (typeof HUD !== "undefined" && HUD.showEnd) HUD.showEnd(won, reason, xpGain);
  else if (typeof HUD !== "undefined") HUD.toast((won ? "Victoire" : "Défaite") + " — " + reason);
}
console.log("[TankArena] arena-combat.js prêt");
