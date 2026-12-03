/* ==========================================================================
   LOBBY-STATE.JS — État persistant du joueur (localStorage)
   Correctifs v2 : 6 niveaux de difficulté (debutant→maitre)
   ========================================================================== */
const Store = (function () {
  const L = localStorage;
  const int = (k) => parseInt(L.getItem(k) || "0") || 0;
  const S = {};

  S.xp = () => int("XP");
  S.xpEarned = () => Math.max(int("XPEarned"), S.xp());
  S.addXP = (n) => { L.setItem("XP", S.xp() + n); L.setItem("XPEarned", S.xpEarned() + n); };
  S.level = function () {
    let lvl = 1, cum = 0, step = 1500; const total = S.xpEarned();
    while (total >= cum + step) { cum += step; step += 500; lvl++; }
    return { level: lvl, into: total - cum, next: step };
  };

  S.isStarter = (n) => !!TECH_TREE[n] && !TECH_TREE[n].previous;
  S.isResearched = (n) => !!TECH_TREE[n] && (S.isStarter(n) || !!L.getItem("researched_" + n));
  S.rankGate = function (n) {
    const t = TECH_TREE[n]; if (!t || t.tier <= 1) return { ok: true, need: 0, have: 0, from: 0 };
    const nat = t.nation, tiers = Object.keys(TECH_TREE).filter(k => TECH_TREE[k].nation === nat && TECH_TREE[k].tier < t.tier).map(k => TECH_TREE[k].tier);
    if (!tiers.length) return { ok: true, need: 0, have: 0, from: 0 };
    const from = Math.max(...tiers), pool = Object.keys(TECH_TREE).filter(k => TECH_TREE[k].nation === nat && TECH_TREE[k].tier === from);
    const need = Math.min((window.RANK_NEED || [])[t.tier] || 0, pool.length), have = pool.filter(S.isResearched).length;
    return { ok: have >= need, need, have, from };
  };
  S.canResearch = (n) => { if (!TECH_TREE[n]) return false; const p = TECH_TREE[n].previous; return !S.isStarter(n) && !S.isResearched(n) && S.isResearched(p) && S.rankGate(n).ok; };
  S.research = function (n) {
    if (!S.canResearch(n) || S.xp() < TECH_TREE[n].cost) return false;
    L.setItem("XP", S.xp() - TECH_TREE[n].cost); L.setItem("researched_" + n, "1"); return true;
  };

  S.selectedTank = () => L.getItem("SelectedTank") || Object.keys(TECH_TREE).find(S.isStarter) || null;
  S.setSelectedTank = (n) => { if (TECH_TREE[n]) L.setItem("SelectedTank", n); };
  S.selectedAmmo = () => [L.getItem("SelectedAmmo1") || "ap", L.getItem("SelectedAmmo2") || "he"];
  S.setSelectedAmmo = (a, b) => { L.setItem("SelectedAmmo1", a); L.setItem("SelectedAmmo2", b); };

  const CFG_DEF = { mode: "skirmish", theme: "random", allies: 1, enemies: 2, difficulty: "moyen", scoreToWin: 10, respawnBots: true, mission: 0, weather: "auto", tod: "auto", testTarget: "random", testBehavior: "static", testDist: 150, testSelf: "" };
  S.cfg = function () {
    let c = {};
    try { c = JSON.parse(L.getItem("lobbyConfig") || "{}"); } catch (e) { }
    const r = Object.assign({}, CFG_DEF, c);
    r.difficulty = ({ easy: "facile", normal: "moyen", hard: "difficile" })[r.difficulty]
      || (["debutant", "facile", "moyen", "difficile", "expert", "maitre"].includes(r.difficulty) ? r.difficulty : "moyen");
    if (r.mode === "online") r.mode = "skirmish";
    if (r.theme !== "random" && typeof MAP_THEMES !== "undefined" && !MAP_THEMES.includes(r.theme)) r.theme = "random";
    return r;
  };
  S.setCfg = function (patch) { const c = Object.assign(S.cfg(), patch); L.setItem("lobbyConfig", JSON.stringify(c)); return c; };

  S.stat = (k) => int("stat_" + k);
  S.addStat = (k, n) => L.setItem("stat_" + k, S.stat(k) + (n || 1));
  S.history = function () { try { return JSON.parse(L.getItem("match_history") || "[]"); } catch (e) { return []; } };
  S.pushHistory = function (entry) {
    const h = S.history(); h.unshift(entry); if (h.length > 50) h.length = 50; L.setItem("match_history", JSON.stringify(h));
  };

  S.resetResearch = function () {
    if (typeof TECH_TREE !== "undefined") Object.keys(TECH_TREE).forEach(n => { L.removeItem("researched_" + n); L.removeItem("camp_completed_" + n); });
    L.setItem("XP", "0"); L.removeItem("SelectedTank"); L.removeItem("SelectedAmmo1"); L.removeItem("SelectedAmmo2");
  };
  S.resetAll = function () {
    S.resetResearch();
    const keys = [];
    for (let i = 0; i < L.length; i++) keys.push(L.key(i));
    keys.filter(k => /^stat_|^claimed_|^researched_|^camp_completed_/.test(k)
      || ["XPEarned", "match_history", "Credits", "lobbyConfig"].includes(k))
      .forEach(k => L.removeItem(k));
  };
  return S;
})();

const NATION_KEYS = ["DE", "SU", "GB", "US", "FR", "JP", "IT", "SE", "CN", "IL"];
const fmt = n => (n === null || n === undefined) ? "—" : Number(n).toLocaleString("fr-FR");
const ROMAN = ["", "I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X"];
function tankInfo(name) {
  const p = getTankProfile(name), t = TECH_TREE[name], m = TANK_MODULES[name] || {};
  return { name, p, t, m, nation: NATIONS[p.nation], tier: t.tier, cat: p.catLabel };
}
function escHTML(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&", "<": "<", ">": ">", '"': """, "'": "&#39;" }[c])); }
