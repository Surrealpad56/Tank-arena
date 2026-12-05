/* MENU/MENU.JS — écran titre, boutons, pages. */
(function () {
  "use strict";
  const $ = id => document.getElementById(id);
  const body = document.body;

  const logo = $("logo");
  "FRONTMARK".split("").forEach((ch, i) => {
    const s = document.createElement("span");
    s.textContent = ch;
    s.style.animationDelay = (i * 0.09) + "s";
    logo.appendChild(s);
  });

  function showTitle() {
    if (body.classList.contains("title")) return;
    body.classList.add("title");
    $("title").classList.remove("hidden");
    $("skip").classList.add("hidden");
    const f = $("mainbtns").querySelector("button");
    if (f && !matchMedia("(pointer:coarse)").matches) f.focus({ preventScroll: true });
  }

  const PAGES = {
    matchs: {
      title: "Matchs",
      cards: [
        {
          meta: "Solo · Bots",
          h: "Partie libre",
          p: "Affrontez des bots sur une carte au choix. Même combat que le multijoueur.",
          links: [
            { label: "Ouvrir le QG", href: "lobby.html" },
            { label: "Jouer", href: "lobby.html#play", secondary: true }
          ]
        },
        {
          meta: "En ligne",
          h: "Multijoueur",
          p: "Créez ou rejoignez un salon. Identité navigateur + compte optionnel.",
          links: [
            { label: "Salons", href: "lobby.html#play" }
          ]
        },
        {
          meta: "Garage",
          h: "Hangar",
          p: "Choisissez votre char et, si besoin, votre classe d'infanterie.",
          links: [
            { label: "Hangar", href: "lobby.html#hangar" },
            { label: "Infanterie", href: "lobby.html#infanterie", secondary: true }
          ]
        }
      ]
    },
    histoire: {
      title: "Histoire",
      cards: [
        {
          meta: "Campagne · Acte 1",
          h: "Front de l'Est",
          p: "Monde ouvert, équipage, choix silencieux. Les chars se débloquent en progressant dans l'histoire.",
          off: "Bientôt"
        },
        {
          meta: "Conception",
          h: "Document d'ébauche",
          p: "Piliers validés : matchs + histoire en parallèle, combat inchangé, monde ouvert, détection de choix silencieuse.",
          links: [
            { label: "Voir le QG", href: "lobby.html", secondary: true }
          ]
        }
      ]
    },
    reglages: {
      title: "Réglages",
      cards: [
        {
          meta: "Partie",
          h: "Contrôles, image, son",
          p: "Sensibilité, graphismes et audio. Les réglages sont partagés avec le lobby.",
          links: [
            { label: "Ouvrir les réglages", href: "lobby.html#settings" }
          ]
        },
        {
          meta: "Intro",
          h: "Cinématique d'accueil",
          p: "Relancer l'intro 3D ou la passer au prochain chargement.",
          links: [
            { label: "Rejouer l'intro", href: "menu.html" },
            { label: "Passer l'intro", href: "menu.html?skip", secondary: true }
          ]
        }
      ]
    },
    comptes: {
      title: "Comptes",
      cards: [
        {
          meta: "Progression",
          h: "Profil et connexion",
          p: "Pseudo, compte en ligne, sauvegarde de progression et amis.",
          links: [
            { label: "Ouvrir le compte", href: "lobby.html#compte" }
          ]
        },
        {
          meta: "Admin",
          h: "Administration",
          p: "Réservé au compte Surrealpad : gestion des joueurs et du serveur.",
          links: [
            { label: "Panneau admin", href: "admin.html", secondary: true }
          ]
        }
      ]
    }
  };

  function openPage(key) {
    const d = PAGES[key];
    if (!d) return;
    $("page-title").textContent = d.title;
    const b = $("page-body");
    b.textContent = "";
    d.cards.forEach(c => {
      const e = document.createElement("div");
      e.className = "card";
      if (c.meta) {
        const m = document.createElement("div");
        m.className = "meta";
        m.textContent = c.meta;
        e.appendChild(m);
      }
      const h = document.createElement("h3");
      h.textContent = c.h;
      const p = document.createElement("p");
      p.textContent = c.p;
      e.append(h, p);
      const actions = document.createElement("div");
      actions.className = "actions";
      (c.links || []).forEach(l => {
        const a = document.createElement("a");
        a.textContent = l.label;
        a.href = l.href;
        if (l.secondary) a.className = "secondary";
        actions.appendChild(a);
      });
      if (c.off) {
        const x = document.createElement("button");
        x.disabled = true;
        x.textContent = c.off;
        actions.appendChild(x);
      }
      e.appendChild(actions);
      b.appendChild(e);
    });
    $("page").classList.remove("hidden");
  }

  function closePage() {
    $("page").classList.add("hidden");
    const f = $("mainbtns").querySelector("button");
    if (f) f.focus({ preventScroll: true });
  }

  $("mainbtns").addEventListener("click", e => {
    const btn = e.target.closest("button[data-page]");
    if (btn) openPage(btn.dataset.page);
  });
  $("back").addEventListener("click", closePage);
  addEventListener("keydown", e => {
    if (e.key === "Escape" && !$("page").classList.contains("hidden")) closePage();
    else if ((e.key === "Escape" || e.key === " " || e.key === "Enter") && !body.classList.contains("title")) {
      e.preventDefault();
      if (globalThis.Intro) Intro.skip();
    }
  });
  $("skip").addEventListener("click", () => { if (globalThis.Intro) Intro.skip(); });

  try {
    if (!globalThis.Intro || typeof Intro.start !== "function") throw new Error("Intro absente");
    Intro.start({ canvas: $("bg"), onTitle: showTitle });
    requestAnimationFrame(() => requestAnimationFrame(() => $("fade").classList.add("out")));
    setTimeout(() => $("skip").classList.remove("hidden"), 1200);
    setTimeout(() => { if (!body.classList.contains("title")) showTitle(); }, 8000);
    if (/[?&]skip\b/.test(location.search)) Intro.skip();
  } catch (err) {
    console.error("Intro 3D indisponible :", err);
    $("fade").classList.add("out");
    showTitle();
  }
})();
