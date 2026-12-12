/* ==========================================================================
   NET.JS — Multijoueur local (WebSocket) : voir server.js à la racine.
   Principe : chaque machine simule SON char (et, pour l'hôte, les bots) et
   diffuse son état ~20 fois par seconde. Les autres chars sont des NetTank :
   des copies visuelles lissées. Les obus sont diffusés puis simulés partout ;
   seule la machine propriétaire d'un char applique réellement les dégâts.
   Actif uniquement si ARENA_CFG.mode === "multi". Chargé après arena-combat.js.
   ========================================================================== */
console.log("[TankArena] chargement : net.js");

const Net = (function () {
  const N = { on: false, ws: null, id: null, host: false, hostId: null, team: "A", cfg: null, peers: new Map(), welcome: null };
  const send = o => { if (N.ws && N.ws.readyState === 1) N.ws.send(JSON.stringify(o)); };
  const r1 = v => Math.round(v * 10) / 10, r3 = v => Math.round(v * 1000) / 1000;
  const find = id => id === N.id ? localTank : (N.peers.get(id) || null);
  const note = txt => { try { HUD.toast(txt); } catch (e) { } };
  let botSeq = 0, tickN = 0, retries = 0, reconTimer = null;
  function scheduleReconnect() {
    clearTimeout(reconTimer);
    if (retries >= 12) { note("Reconnexion impossible : rechargez la page pour rejoindre la partie."); return; }
    const delay = Math.min(9000, Math.round(800 + 600 * retries++));
    reconTimer = setTimeout(() => {
      N.connect().then(() => { retries = 0; note("Reconnecté au serveur."); }).catch(() => scheduleReconnect());
    }, delay);
  }

  /* ───── Copie distante d'un char (joueur ou bot de l'hôte) ───── */
  class NetTank extends Tank {
    constructor(info) {
      const key = TANK_MODULES[info.key] ? info.key : selectedKey, sp = getSpawnPoint(info.team, 0, 6);
      super(sp.x, sp.y, TANK_MODULES[key], info.team, key);
      this.remote = true; this.netId = info.id; this._playerName = info.name || key; this.isEnemy = info.team !== teamId;
      this.alphaTank = this.pAT = sp.heading; this.alphaTurret = this.pATu = sp.heading - Math.PI / 2;
      this._net = null; this.setTeam(info.team);
    }
    live() {
      this.px = this.x; this.py = this.y; this.pAT = this.alphaTank; this.pATu = this.alphaTurret; this.pEl = this.gunElevation;
      this.recoilOffset *= 0.82;
      if (this.destroyed) { this.speed *= 0.9; this.wreckTimer++; this._pose(); return; }
      const s = this._net;
      if (s) {
        const dx = s.x + Math.sin(s.a) * s.sp * 4 - this.x, dy = s.y - Math.cos(s.a) * s.sp * 4 - this.y;
        if (Math.hypot(dx, dy) > 900) { this.x = s.x; this.y = s.y; } else { this.x += dx * 0.3; this.y += dy * 0.3; }
        this.alphaTank += wrapAngle(s.a - this.alphaTank) * 0.35;
        this.alphaTurret += wrapAngle(s.tu - this.alphaTurret) * 0.45;
        this.gunElevation += (s.el - this.gunElevation) * 0.35;
        this.speed = s.sp; this.engineHealth = s.hp;
      }
      this.angularVelocity = wrapAngle(this.alphaTank - this.pAT);
      this._pose();
      if (this._firedTimer > 0) this._firedTimer--;
    }
    /* Les dégâts sont décidés par la machine du propriétaire : ici, impact visuel seulement.
       On calcule quand même le type d'impact pour ne pas afficher « bloqué » sur une perforation. */
    takeShellHit(shell, hit) {
      let kind = "blocked";
      try {
        const res = decideImpact(shell, resolveShellImpact(this, shell, hit));
        kind = res.outcome === "ricochet" ? "ricochet" : (res.outcome === "pen" || res.outcome === "overmatch" || res.outcome === "spall") ? "pen" : "blocked";
      } catch (e) { }
      FX.impact(shell.x * PX, shell.z * PX, shell.y * PX, kind); playImpactSound(kind, shell.x, shell.y);
    }
  }

  function addPeer(info) {
    if (!info || N.peers.has(info.id) || info.id === N.id) return;
    N.peers.set(info.id, null);                      // réservé pendant le chargement du modèle
    const key = TANK_MODULES[info.key] ? info.key : selectedKey;
    Promise.resolve(TankModels.loadModelFor(key)).catch(() => { }).then(() => {
      if (!N.peers.has(info.id)) return;             // parti entre-temps
      N.peers.set(info.id, new NetTank(info));
    });
  }
  function dropPeer(id) {
    if (typeof NetInf !== "undefined") NetInf.drop(id);
    const t = N.peers.get(id); N.peers.delete(id);
    // Les bots enregistrés par l'hôte (ids « b… ») sont de vrais Tank locaux : on ne les détruit pas.
    if (t instanceof NetTank) { t.kill(); if (t.view) World.S.scene.remove(t.view.root); }
  }

  /* ───── Connexion (avant la création du monde : le thème de carte vient de l'hôte) ───── */
  N.connect = function () {
    return new Promise((resolve, reject) => {
      const server = (ARENA_CFG.net && ARENA_CFG.net.server) || location.host;
      let ws, done = false;
      const fail = msg => { if (done) return; done = true; clearTimeout(to); try { ws.close(); } catch (e) { } reject(new Error(msg)); };
      try { ws = new WebSocket((location.protocol === "https:" ? "wss://" : "ws://") + server); } catch (e) { return reject(new Error("Adresse du serveur invalide : " + server)); }
      const to = setTimeout(() => fail("Serveur multijoueur injoignable (" + server + "). Lancez « node server.js » sur le PC hôte."), 6000);
      N.ws = ws;
      ws.onopen = () => send({ t: "enter", cid: localStorage.getItem("MpCid") || "", room: ARENA_CFG.net && ARENA_CFG.net.room, name: localStorage.getItem("PlayerName") || "Joueur", key: selectedKey });
      ws.onerror = () => fail("Connexion impossible à " + server);
      ws.onmessage = ev => {
        let m; try { m = JSON.parse(ev.data); } catch (e) { return; }
        if (m.t === "err") {
          if (!done) return fail(m.msg || "Refusé par le serveur");
          if (/identité est déjà connectée/i.test(m.msg || "")) {
            // Reconnexion trop rapide (ancienne socket encore vivante pour le même cid) : on réessaie.
            ws.onclose = null; try { ws.close(); } catch (e) { }
            N.on = false; scheduleReconnect();
          }
          return;
        }
        if (m.t === "welcome" && !done) {
          done = true; clearTimeout(to);
          const wasOn = N.on;
          N.id = m.id; N.team = m.team; N.host = m.host; N.hostId = m.hostId; N.cfg = m.cfg || {}; N.welcome = m; N.on = true;
          // la salle impose sa carte : si elle diffère de celle chargée, on recharge avec la bonne
          if (N.cfg.theme && N.cfg.theme !== MAP_THEME && !sessionStorage.getItem("netReload")) {
            sessionStorage.setItem("netReload", "1");
            const c = JSON.parse(localStorage.getItem("arenaConfig") || "{}"); c.theme = N.cfg.theme; localStorage.setItem("arenaConfig", JSON.stringify(c));
            ws.onclose = null; ws.close(); location.reload(); return;
          }
          sessionStorage.removeItem("netReload");
          { const mine = N.team === "B" ? "botsB" : "botsA", other = N.team === "B" ? "botsA" : "botsB";   // les bots d'une équipe sont ses alliés
            if (N.cfg[mine] !== undefined) ARENA_CFG.allies = N.cfg[mine]; if (N.cfg[other] !== undefined) ARENA_CFG.enemies = N.cfg[other];
            for (const k of ["difficulty", "scoreToWin", "respawnBots", "caps"]) if (N.cfg[k] !== undefined) ARENA_CFG[k] = N.cfg[k]; }
          if (wasOn) { for (const id of [...N.peers.keys()]) dropPeer(id); N.populate(); }
          resolve(m);
        } else onMsg(m);
      };
      ws.onclose = () => {
        clearTimeout(to);
        if (!done) return fail("Connexion fermée par le serveur");
        if (N.on) { N.on = false; note("Connexion au serveur perdue — tentative de reconnexion…"); scheduleReconnect(); }
      };
    });
  };

  /* Sortie de l'arène après « reset » ou expulsion : on coupe la reconnexion auto avant de naviguer. */
  function leaveToLobby() {
    N.on = false; clearTimeout(reconTimer);
    try { if (N.ws) { N.ws.onclose = null; N.ws.onmessage = null; N.ws.close(); } } catch (e) { }
    setTimeout(() => { location.href = "lobby.html#play"; }, 1200);
  }

  /* Après la création du joueur local : crée les copies des autres joueurs */
  N.populate = function () {
    teamId = N.team; localTank.netId = N.id;
    Rules.scoreToWin = ARENA_CFG.scoreToWin || Rules.scoreToWin;
    for (const p of N.welcome.players) addPeer(p);
    note(N.host ? "Vous êtes l'hôte de la partie" : "Partie rejointe — équipe " + N.team);
  };
  N.regBot = function (bot) { if (!N.on || !N.host) return; bot.netId = "b" + (botSeq++); N.peers.set(bot.netId, bot); };
  function botList() { const l = []; for (const [id, t] of N.peers) if (t && id[0] === "b") l.push({ id, key: t._tankKey, team: t.teamId, name: t._playerName }); return l; }

  /* ───── Émissions ───── */
  N.tick = function () {
    if (!N.on || ++tickN % 3) return;
    const l = [], add = t => {
      if (!t || t.destroyed || t.remote || !t.netId) return;
      const fl = (t.modules.trackLeft ? 0 : 1) | (t.modules.trackRight ? 0 : 2) | (t.int && t.int.fire ? 4 : 0);
      l.push([t.netId, r1(t.x), r1(t.y), r3(t.alphaTank), r3(t.alphaTurret), r3(t.gunElevation * Math.PI / 180), r3(t.speed), fl, Math.round(t.engineHealth)]);
    };
    add(localTank);
    if (N.host) for (const [id, t] of N.peers) if (t && id[0] === "b") add(t);
    if (l.length) send({ t: "s", l });
    if (typeof NetInf !== "undefined") NetInf.tick();
  };
  N.shot = function (owner, o, ammo, vel, mods) {
    if (!N.on || !owner.netId) return;
    const ad = mods && mods !== owner._tankModules && mods.ammo && mods.ammo[ammo] ? mods.ammo[ammo] : undefined;   // munition hors char (roquette antichar du fantassin)
    send({ t: "shot", ad, id: owner.netId, a: ammo, x: r1(o.x), y: r1(o.y), z: r1(o.z), dx: r3(o.dx), dy: r3(o.dy), dz: r3(o.dz), vx: r3(vel ? vel.x : 0), vy: r3(vel ? vel.y : 0) });
  };
  N.dead = function (tank, killer, big) { if (N.on && tank.netId) send({ t: "dead", id: tank.netId, by: killer && killer.netId || null, big: !!big }); };
  N.resp = function (t) { if (N.on && t.netId) send({ t: "resp", id: t.netId, x: r1(t.x), y: r1(t.y), a: r3(t.alphaTank) }); };

  /* ───── Réceptions ───── */
  function onMsg(m) {
    switch (m.t) {
      case "join": addPeer(m.p); note(m.p.name + " a rejoint (équipe " + m.p.team + ")"); if (N.host) send({ t: "bots", to: m.p.id, l: botList(), sc: teamScore }); break;
      case "leave": {
        if (m.all) {                         // l'hôte a rouvert le salon : on quitte l'arène proprement
          note("L'hôte a rouvert le salon — retour au QG…");
          for (const id of [...N.peers.keys()]) dropPeer(id);
          leaveToLobby(); break;
        }
        const t = N.peers.get(m.id); if (t) note((t._playerName || "Un joueur") + " a quitté la partie"); dropPeer(m.id); break;
      }
      case "bots": for (const b of m.l || []) addPeer(b); if (m.sc && !N.host) { teamScore.A = m.sc.A; teamScore.B = m.sc.B; } break;
      case "host": N.hostId = m.id; if (m.id === N.id) becomeHost(); break;
      case "err": note(m.msg || "Erreur du serveur"); break;
      case "hr": if (m.to === N.id) applyHitReport(m); break;
      default: if (typeof NetInf !== "undefined") NetInf.onMsg(m); break;
      case "kicked": note(m.why || "Vous avez quitté le salon"); leaveToLobby(); break;
      case "s": for (const e of m.l) {
        const t = N.peers.get(e[0]); if (!t || t.destroyed || !t.remote) continue;
        const s = { x: e[1], y: e[2], a: e[3], tu: e[4], el: e[5] * 180 / Math.PI, sp: e[6], hp: e[8] };
        if (!t._net) { t.x = t.px = s.x; t.y = t.py = s.y; t.alphaTank = t.pAT = s.a; t.alphaTurret = t.pATu = s.tu; }
        t._net = s; t.modules.trackLeft = !(e[7] & 1); t.modules.trackRight = !(e[7] & 2); if (t.int) t.int.fire = !!(e[7] & 4);
      } break;
      case "shot": {
        const sh = N.peers.get(m.id); if (!sh || !sh.remote || sh.destroyed) break;
        const mods = m.ad ? { ammo: { [m.a]: m.ad } } : sh._tankModules;
        new Shell({ x: m.x, y: m.y, z: m.z, dx: m.dx, dy: m.dy, dz: m.dz, net: true }, m.a, sh, mods, { x: m.vx, y: m.vy });
        const data = getAmmoData(m.a, mods); sh.recoilOffset = Math.min(0.9, data.caliber * 0.0075); sh._firedTimer = 180;
        FX.muzzleFlash(m.x * PX, m.z * PX, m.y * PX, m.dx, m.dz, m.dy, data.caliber); playFireSound(m.x, m.y, data.caliber);
        break;
      }
      case "dead": { const t = N.peers.get(m.id); if (!t || !t.remote || t.destroyed) break; t._lastHitBy = m.by ? find(m.by) : null; t._destroyTank(!!m.big); break; }
      case "resp": {
        const t = N.peers.get(m.id); if (!t || !t.remote) break;
        t.destroyed = false; t.speed = 0; t.wreckTimer = 0; t.reload = 0; t.spotted = false; t.spotLevel = 0; t._spotProgress = 0; t._spottedMemoryTimer = 0;
        t.x = t.px = m.x; t.y = t.py = m.y; t.alphaTank = t.pAT = m.a; t.alphaTurret = t.pATu = m.a - Math.PI / 2; t._net = { x: m.x, y: m.y, a: m.a, tu: m.a - Math.PI / 2, el: 0, sp: 0, hp: 100 };
        t.resetModules(); t.view.setDestroyed(false);
        break;
      }
    }
  }
  /* ───── Rapports d'impact entre joueurs ─────
     Les dégâts d'un char joueur sont décidés sur SA machine. Pour que le tireur voie le résultat réel
     (schéma des modules, perforation, dégâts…), la victime lui renvoie un rapport compact (« hr »). */
  const rnd3 = v => (typeof v === "number" ? Math.round(v * 1000) / 1000 : Array.isArray(v) ? v.map(rnd3) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, rnd3(x)])) : v);
  function sendReport(r) {
    try {
      send({ t: "hr", to: N._shooter, v: N.id, o: r.outcome, k: r.kind, sh: r.shell, p: r.pen, e: r.eff, z: r.zone, en: rnd3(r.entry), ep: rnd3(r.endPt), ex: rnd3(r.exit), sg: rnd3((r.segs || []).slice(0, 40).map(s => ({ a: s.a, b: s.b, k: s.k }))), fh: rnd3(r.faceHit),
        ch: (r.changes || []).map(c => [c.m.id, rnd3(c.from), rnd3(c.to)]), nt: r.notes || [], dt: r.detonated ? 1 : 0, fi: r.fire ? 1 : 0 });
    } catch (e) { }
  }
  function applyHitReport(m) {
    const t = N.peers.get(m.v); if (!t || !t.remote || !t.int) return;
    const changes = []; let dmg = 0;
    for (const [id, from, to] of m.ch || []) { const mod = t.int.byId[id]; if (!mod) continue; mod.hp = to; changes.push({ m: mod, from, to }); dmg += (from - to) * 100; }
    try { Dmg.sync(t); } catch (e) { }
    if (m.fi) t.int.fire = { t: 0, tried: false };
    const r = { tank: t, outcome: m.o, kind: m.k, pen: m.p, eff: m.e, shell: m.sh, zone: m.z, entry: m.en, endPt: m.ep, exit: m.ex, segs: m.sg || [], faceHit: m.fh, changes, notes: m.nt || [], detonated: !!m.dt, fire: !!m.fi, dmg: Math.round(dmg), t: performance.now() };
    try {
      HUD.report(r, "out"); HUD.reportOutgoing(r);
      const O = m.o;
      if (O === "ricochet") HUD.event("ricochet-out", m.z || "", null, true);
      else if (O === "spall") HUD.event("spall", "Éclats", null, true);
      else if (O === "pen" || O === "overmatch") { battleStats.damageDealt += Math.round(dmg); HUD.event("penetration", O === "overmatch" ? "Overmatch · " + (m.z || "") : m.p + " mm › " + m.e + " mm · " + (m.z || ""), null, true); if (!t.destroyed) Dmg.showXray(t, 8); }
      else HUD.event("blocked", m.p + " mm / " + m.e + " mm · " + (m.z || ""), null, true);
    } catch (e) { console.error("[Net] rapport d'impact :", e); }
  }
  { const _tsh = Tank.prototype.takeShellHit;
    Tank.prototype.takeShellHit = function (shell, hit) {
      const so = shell && shell.owner;
      if (N.on && this === localTank && so && so.remote && so.netId && so.netId[0] !== "b") { N._shooter = so.netId; try { return _tsh.call(this, shell, hit); } finally { N._shooter = null; } }
      return _tsh.call(this, shell, hit);
    };
    const _hr = HUD.report;
    HUD.report = function (r) { if (N.on && N._shooter && r && r.tank === localTank) sendReport(r); return _hr.apply(HUD, arguments); };
  }
  N.send = send; N.find = find;

  /* L'hôte est parti : ce poste reprend les bots (les copies deviennent de vrais chars pilotés par l'IA) */
  function becomeHost() {
    N.host = true; note("Vous êtes maintenant l'hôte");
    for (const [id, t] of N.peers) if (t && id[0] === "b") {
      Object.setPrototypeOf(t, Tank.prototype); t.remote = false; t._net = null; t._slot = Math.floor(Math.random() * 6); t._n = 6; t.isEnemy = t.teamId !== teamId;
      createBotAI(t); botSeq = Math.max(botSeq, +id.slice(1) + 1);
    }
  }

  /* Diffuse les réapparitions (joueur local et bots) */
  const _rl = respawnLocalPlayer, _rb = respawnBot;
  respawnLocalPlayer = function () { _rl(); if (N.on) N.resp(localTank); };
  respawnBot = function (b) { _rb(b); if (N.on && !b.remote) N.resp(b); };

  return N;
})();
