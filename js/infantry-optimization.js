/* ==========================================================================
   INFANTRY-OPTIMIZATION.JS — Optimisations et débogage (FRONTMARK Phase 7)
   
   Règles du cahier des charges :
   - Modèles de soldats optimisés
   - Animations réutilisables
   - Effets de fumée et explosions raisonnables
   - Nombre de projectiles et douilles limité
   - Gestion des joueurs éloignés
   - Réduction des mises à jour réseau inutiles
   - Collisions et zones d'interaction optimisées
   - Pas de simulation physique lourde pour chaque projectile
   ========================================================================== */
console.log("[TankArena] chargement : infantry-optimization.js");

const InfantryOpt = (function () {
  "use strict";

  const O = {
    enabled: false,
    maxProjectiles: 50,      // nombre max de projectiles en vol simultanément
    maxTrails: 30,           // traînées de roquette max
    maxImpacts: 40,          // impacts au sol max
    maxTraces: 60,           // traceurs 3D max
    cullDistance: 800,       // distance au-delà de laquelle on ne met pas à jour (mètres)
    updateInterval: 0.1,     // intervalle de mise à jour des objets éloignés (secondes)
    lastNetUpdate: 0,
  };

  /* ───── Initialisation ───── */
  O.init = function () {
    O.enabled = true;
    console.log("[InfantryOpt] initialisé - limites de performance activées");
  };

  /* ───── Limiter le nombre de projectiles ───── */
  O.limitProjectiles = function (projectiles) {
    if (!O.enabled || !projectiles) return projectiles;
    while (projectiles.length > O.maxProjectiles) {
      projectiles.shift(); // supprimer le plus ancien
    }
    return projectiles;
  };

  /* ───── Limiter les traînées ───── */
  O.limitTrails = function (trails) {
    if (!O.enabled || !trails) return trails;
    while (trails.length > O.maxTrails) {
      trails.shift();
    }
    return trails;
  };

  /* ───── Limiter les impacts ───── */
  O.limitImpacts = function (impacts) {
    if (!O.enabled || !impacts) return impacts;
    while (impacts.length > O.maxImpacts) {
      impacts.shift();
    }
    return impacts;
  };

  /* ───── Vérifier si un objet est trop éloigné pour être mis à jour ───── */
  O.isTooFar = function (x, y, refX, refY) {
    if (!O.enabled) return false;
    const dist = Math.hypot(x - refX, y - refY);
    return dist > O.cullDistance;
  };

  /* ───── Limiter les mises à jour réseau (ne pas envoyer trop souvent) ───── */
  O.shouldSendNetworkUpdate = function (dt) {
    if (!O.enabled) return true;
    O.lastNetUpdate += dt;
    if (O.lastNetUpdate >= O.updateInterval) {
      O.lastNetUpdate = 0;
      return true;
    }
    return false;
  };

  /* ───── Vérifier si une collision est nécessaire (optimisation) ───── */
  O.shouldCheckCollision = function (obj1, obj2) {
    if (!O.enabled) return true;
    const dist = Math.hypot(obj1.x - obj2.x, obj1.y - obj2.y);
    return dist < O.cullDistance;
  };

  /* ───── Statistiques de performance ───── */
  O.getStats = function () {
    return {
      maxProjectiles: O.maxProjectiles,
      maxTrails: O.maxTrails,
      maxImpacts: O.maxImpacts,
      cullDistance: O.cullDistance,
      updateInterval: O.updateInterval,
    };
  };

  return O;
})();

console.log("[TankArena] infantry-optimization.js prêt");
