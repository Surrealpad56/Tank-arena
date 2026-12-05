/* MENU/MENU.JS — écran titre, boutons, pages. Autonome (n'utilise que Intro). */
(function () {
  "use strict";
  const $ = id => document.getElementById(id);
  const body = document.body;

  /* Titre : lettres animées une à une */
  const logo = $("logo");
  "FRONTMARK".split("").forEach((ch, i) => { const s = document.createElement("span"); s.textContent = ch; s.style.animationDelay = (i * 0.09) + "s"; logo.appendChild(s); });

  function showTitle() {
    if (body.classList.contains("title")) return;
    body.classList.add("title"); $("title").classList.remove("hidden"); $("skip").classList.add("hidden");
    const f = $("mainbtns").querySelector("button"); if (f && !matchMedia("(pointer:coarse)").matches) f.focus({ preventScroll: true });
  }

  /* Pages classiques (contenu provisoire, à brancher ensuite) */
  const PAGES = {
    matchs: { title: "Matchs", cards: [
      { h: "Partie libre", p: "Affrontez des bots sur une carte au choix, avec le char de base ou un char débloqué.", a: ["Ouvrir le lobby actuel", "lobby.html"] },
      { h: "Multijoueur", p: "Rejoignez ou créez un salon en ligne.", a: ["Ouvrir le lobby actuel", "lobby.html"] },
      { h: "Hangar", p: "Choisissez votre char et votre classe d'infanterie.", a: ["Ouvrir le lobby actuel", "lobby.html"] } ] },
    histoire: { title: "Histoire", cards: [
      { h: "Campagne", p: "Le front de l'Est, un monde continu, un équipage, des choix silencieux. En préparation : voir le document de conception.", off: "Bientôt" } ] },
    reglages: { title: "Réglages", cards: [
      { h: "Contrôles, image, son", p: "Les réglages actuels sont dans le lobby, onglet Réglages.", a: ["Ouvrir les réglages actuels", "lobby.html#settings"] } ] },
    comptes: { title: "Comptes", cards: [
      { h: "Profil et connexion", p: "Pseudo, connexion et sauvegarde de progression.", a: ["Ouvrir le compte actuel", "lobby.html#compte"] } ] }
  };
  function openPage(key) {
    const d = PAGES[key]; if (!d) return;
    $("page-title").textContent = d.title; const b = $("page-body"); b.textContent = "";
    d.cards.forEach(c => {
      const e = document.createElement("div"); e.className = "card";
      const h = document.createElement("h3"); h.textContent = c.h; const p = document.createElement("p"); p.textContent = c.p; e.append(h, p);
      if (c.a) { const a = document.createElement("a"); a.textContent = c.a[0]; a.href = c.a[1]; e.appendChild(a); }
      if (c.off) { const x = document.createElement("button"); x.disabled = true; x.textContent = c.off; e.appendChild(x); }
      b.appendChild(e);
    });
    $("page").classList.remove("hidden");
  }
  function closePage() { $("page").classList.add("hidden"); const f = $("mainbtns").querySelector("button"); if (f) f.focus({ preventScroll: true }); }

  $("mainbtns").addEventListener("click", e => { const b = e.target.closest("button[data-page]"); if (b) openPage(b.dataset.page); });
  $("back").addEventListener("click", closePage);
  addEventListener("keydown", e => {
    if (e.key === "Escape" && !$("page").classList.contains("hidden")) closePage();
    else if ((e.key === "Escape" || e.key === " " || e.key === "Enter") && !body.classList.contains("title")) { e.preventDefault(); Intro.skip(); }
  });
  $("skip").addEventListener("click", () => Intro.skip());

  /* Démarrage */
  try {
    Intro.start({ canvas: $("bg"), onTitle: showTitle });
    requestAnimationFrame(() => requestAnimationFrame(() => $("fade").classList.add("out")));
    setTimeout(() => $("skip").classList.remove("hidden"), 1500);
    if (/[?&]skip\b/.test(location.search)) Intro.skip();
  } catch (err) {
    console.error("Intro 3D indisponible :", err);
    $("fade").classList.add("out"); showTitle();                    // pas de WebGL → on affiche quand même le menu
  }
})();
