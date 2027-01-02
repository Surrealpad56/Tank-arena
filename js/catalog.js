/* Catalogue des chars publiés par le serveur : tous les joueurs reçoivent les mêmes chars.
   Copie /api/designs dans localStorage["pubDesigns"] (lu par js/tank-designs.js, jamais synchronisé avec le compte).
   À charger AVANT tank-designs.js dans lobby.html, arena.html (et editor.html). */
(function (global) {
  "use strict";
  var KEY = "pubDesigns", cur = { t: 0 };
  try { var c = JSON.parse(localStorage.getItem(KEY)); if (c && typeof c === "object") cur = c; } catch (e) { }
  var Cat = global.Catalog = { t: cur.t || 0, ready: false, ids: function () { return Object.keys(cur.designs || {}); }, refresh: refresh };
  function refresh() {
    if (!/^https?:$/.test(location.protocol) || typeof fetch !== "function") return Promise.resolve(false);
    var ctl = typeof AbortController === "function" ? new AbortController() : null, to = ctl && setTimeout(function () { ctl.abort(); }, 6000);
    return fetch("/api/designs?since=" + (cur.t || 0), { cache: "no-store", signal: ctl ? ctl.signal : undefined })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (j) {
        if (to) clearTimeout(to); Cat.ready = true; if (!j || j.same || typeof j.t !== "number") return false;
        try { localStorage.setItem(KEY, JSON.stringify({ t: j.t, designs: j.designs || {}, active: j.active || {} })); } catch (e) { return false; }
        cur = { t: j.t, designs: j.designs, active: j.active }; Cat.t = j.t;
        try { global.dispatchEvent(new CustomEvent("pubdesigns", { detail: { t: j.t } })); } catch (e) { }
        return true;
      })
      .catch(function () { if (to) clearTimeout(to); Cat.ready = true; return false; });
  }
  refresh();
  setInterval(refresh, 5 * 60 * 1000);
})(window);
