/* ==========================================================================
   HISTORICAL-EQUIPMENT.JS — Données d'armes, montages et périodes (FRONTMARK)
   Tous les éléments sont associés à : nation, période, variante, catégorie,
   conditions de disponibilité, caractéristiques techniques et de gameplay.
   Aucune arme postérieure à 1945 n'est utilisée dans les parties 1939-1945.
   ========================================================================== */
console.log("[TankArena] chargement : historical-equipment.js");

/* Période de référence du jeu : Seconde Guerre mondiale (1939-1945) */
const WWII_PERIOD = { start: 1939, end: 1945 };

/* Armes individuelles par nation et période (exemples indicatifs) */
const SMALL_ARMS = {
  /* États-Unis */
  "usa_m1_garand":  { nation: "usa", period: WWII_PERIOD, category: "rifle", name: "M1 Garand", caliber: "7.62x63mm", ammo: 8, rof: 40, damage: 45, range: 400, recoil: 0.8, weight: 4.8 },
  /* Fusils de précision (lunette) */
  "usa_m1903a4":    { nation: "usa", period: WWII_PERIOD, category: "sniper", name: "M1903A4 Springfield", caliber: "7.62x63mm", ammo: 5, rof: 20, damage: 120, range: 900, recoil: 1.8, weight: 4.5, scope: 4 },
  "ger_k98k_zf39":  { nation: "ger", period: WWII_PERIOD, category: "sniper", name: "Karabiner 98k ZF39", caliber: "7.92x57mm", ammo: 5, rof: 20, damage: 125, range: 900, recoil: 1.8, weight: 4.6, scope: 6 },
  "rus_mosin_pu":   { nation: "rus", period: WWII_PERIOD, category: "sniper", name: "Mosin-Nagant PU", caliber: "7.62x54mmR", ammo: 5, rof: 20, damage: 125, range: 900, recoil: 1.8, weight: 4.4, scope: 3.5 },
  "uk_lee_enfield_t": { nation: "uk", period: WWII_PERIOD, category: "sniper", name: "Lee-Enfield No.4 (T)", caliber: "7.7x56mmR", ammo: 10, rof: 20, damage: 115, range: 900, recoil: 1.6, weight: 4.9, scope: 3.5 },
  "usa_m1903":      { nation: "usa", period: WWII_PERIOD, category: "rifle", name: "M1903 Springfield", caliber: "7.62x63mm", ammo: 5, rof: 25, damage: 55, range: 500, recoil: 1.0, weight: 4.0 },
  "usa_thompson":   { nation: "usa", period: WWII_PERIOD, category: "smg", name: "Thompson M1A1", caliber: "11.43x23mm", ammo: 20, rof: 700, damage: 35, range: 150, recoil: 0.6, weight: 4.8 },
  "usa_bar":        { nation: "usa", period: WWII_PERIOD, category: "lmg", name: "BAR M1918A2", caliber: "7.62x63mm", ammo: 20, rof: 450, damage: 45, range: 400, recoil: 1.2, weight: 7.3 },

  /* Allemagne */
  "ger_k98k":       { nation: "ger", period: WWII_PERIOD, category: "rifle", name: "Karabiner 98k", caliber: "7.92x57mm", ammo: 5, rof: 25, damage: 55, range: 500, recoil: 1.0, weight: 4.0 },
  "ger_gewehr43":   { nation: "ger", period: WWII_PERIOD, category: "rifle", name: "Gewehr 43", caliber: "7.92x57mm", ammo: 10, rof: 40, damage: 50, range: 450, recoil: 0.9, weight: 4.5 },
  "ger_mp40":       { nation: "ger", period: WWII_PERIOD, category: "smg", name: "MP40", caliber: "9x19mm", ammo: 32, rof: 500, damage: 30, range: 150, recoil: 0.5, weight: 4.0 },
  "ger_mg34":       { nation: "ger", period: WWII_PERIOD, category: "lmg", name: "MG34", caliber: "7.92x57mm", ammo: 50, rof: 850, damage: 45, range: 500, recoil: 1.4, weight: 12.1 },
  "ger_mg42":       { nation: "ger", period: WWII_PERIOD, category: "lmg", name: "MG42", caliber: "7.92x57mm", ammo: 50, rof: 1200, damage: 45, range: 500, recoil: 1.6, weight: 11.5 },

  /* URSS */
  "rus_mosin":      { nation: "rus", period: WWII_PERIOD, category: "rifle", name: "Mosin-Nagant M1891/30", caliber: "7.62x54mmR", ammo: 5, rof: 25, damage: 55, range: 500, recoil: 1.0, weight: 4.0 },
  "rus_svt40":      { nation: "rus", period: WWII_PERIOD, category: "rifle", name: "SVT-40", caliber: "7.62x54mmR", ammo: 10, rof: 40, damage: 50, range: 450, recoil: 0.9, weight: 3.9 },
  "rus_ppsh":       { nation: "rus", period: WWII_PERIOD, category: "smg", name: "PPSh-41", caliber: "7.62x25mm", ammo: 35, rof: 900, damage: 32, range: 150, recoil: 0.6, weight: 3.7 },
  "rus_dp27":       { nation: "rus", period: WWII_PERIOD, category: "lmg", name: "DP-27", caliber: "7.62x54mmR", ammo: 47, rof: 550, damage: 45, range: 450, recoil: 1.3, weight: 7.0 },

  /* Royaume-Uni */
  "uk_lee_enfield": { nation: "uk", period: WWII_PERIOD, category: "rifle", name: "Lee-Enfield No.4", caliber: "7.7x56mmR", ammo: 10, rof: 25, damage: 55, range: 500, recoil: 1.0, weight: 4.0 },
  "webley":         { nation: "uk", period: WWII_PERIOD, category: "pistol", name: "Webley Mk IV", caliber: "11.43x23mm", ammo: 6, rof: 25, damage: 40, range: 50, recoil: 0.8, weight: 1.1 },
  "usa_colt":       { nation: "usa", period: WWII_PERIOD, category: "pistol", name: "Colt M1911", caliber: "11.43x23mm", ammo: 7, rof: 25, damage: 40, range: 50, recoil: 0.8, weight: 1.0 },
  "ger_luger":      { nation: "ger", period: WWII_PERIOD, category: "pistol", name: "Luger P08", caliber: "9x19mm", ammo: 8, rof: 25, damage: 35, range: 50, recoil: 0.6, weight: 0.9 },
  "rus_tokarev":    { nation: "rus", period: WWII_PERIOD, category: "pistol", name: "TT-33", caliber: "7.62x25mm", ammo: 8, rof: 25, damage: 38, range: 50, recoil: 0.7, weight: 0.9 },
};

/* Armes antichars par nation et période */
const ANTI_TANK_WEAPONS = {
  "usa_bazooka":      { nation: "usa", period: WWII_PERIOD, category: "at", name: "Bazooka M1", caliber: "60mm", ammo: 3, rof: 15, damage: 120, range: 150, penetration: 80, recoil: 2.0, weight: 6.4, fuze: true, backblast: true },
  "ger_panzerfaust":  { nation: "ger", period: WWII_PERIOD, category: "at", name: "Panzerfaust 30", caliber: "80mm", ammo: 1, rof: 10, damage: 200, range: 30, penetration: 140, recoil: 3.0, weight: 3.2, fuze: true, backblast: true },
  "ger_panzerschreck":{ nation: "ger", period: WWII_PERIOD, category: "at", name: "Panzerschreck", caliber: "88mm", ammo: 2, rof: 12, damage: 220, range: 150, penetration: 160, recoil: 3.5, weight: 9.3, fuze: true, backblast: true },
  "rus_ptrd":         { nation: "rus", period: WWII_PERIOD, category: "at", name: "PTRD-41", caliber: "14.5x114mm", ammo: 5, rof: 20, damage: 90, range: 300, penetration: 40, recoil: 1.5, weight: 9.0, fuze: false, backblast: false },
  "rus_ptrs":         { nation: "rus", period: WWII_PERIOD, category: "at", name: "PTRS-41", caliber: "14.5x114mm", ammo: 5, rof: 15, damage: 110, range: 400, penetration: 50, recoil: 1.8, weight: 9.6, fuze: false, backblast: false },
  "uk_piat":          { nation: "uk", period: WWII_PERIOD, category: "at", name: "PIAT", caliber: "83mm", ammo: 3, rof: 12, damage: 150, range: 100, penetration: 100, recoil: 2.5, weight: 14.0, fuze: true, backblast: false },
};

/* Mortiers portatifs */
const MORTARS = {
  "usa_m2":         { nation: "usa", period: WWII_PERIOD, category: "mortar", name: "M2 60mm", caliber: "60mm", ammo: 10, rof: 18, damage: 80, range: 500, weight: 18.5, type: "he" },
  "ger_grw34":      { nation: "ger", period: WWII_PERIOD, category: "mortar", name: "Granatwerfer 34 50mm", caliber: "50mm", ammo: 10, rof: 25, damage: 60, range: 400, weight: 12.5, type: "he" },
  "rus_rm38":       { nation: "rus", period: WWII_PERIOD, category: "mortar", name: "RM-38 50mm", caliber: "50mm", ammo: 10, rof: 25, damage: 60, range: 400, weight: 11.5, type: "he" },
  "uk_2inch":       { nation: "uk", period: WWII_PERIOD, category: "mortar", name: "2-inch Mortar", caliber: "51mm", ammo: 10, rof: 20, damage: 50, range: 350, weight: 8.8, type: "he" },
};

/* Mitrailleuses montées sur chars (audit véhicule par véhicule) */
const VEHICLE_MGS = {
  "usa_m1919": { name: "Browning M1919", caliber: "7.62x63mm", ammo: 250, rof: 450, damage: 30, range: 400, type: "coaxial" },
  "usa_m2hb":  { name: "Browning M2HB", caliber: "12.7x99mm", ammo: 100, rof: 450, damage: 60, range: 800, type: "coaxial" },
  "ger_mg34":  { name: "MG34", caliber: "7.92x57mm", ammo: 250, rof: 850, damage: 35, range: 400, type: "coaxial" },
  "ger_mg42":  { name: "MG42", caliber: "7.92x57mm", ammo: 250, rof: 1200, damage: 35, range: 400, type: "coaxial" },
  "rus_dt":    { name: "DT/DTM", caliber: "7.62x54mmR", ammo: 250, rof: 550, damage: 30, range: 400, type: "coaxial" },
  "uk_besa":   { name: "BESA", caliber: "7.92x57mm", ammo: 225, rof: 700, damage: 35, range: 400, type: "coaxial" },
};

/* Montages mitrailleuses par véhicule (audit individuel requis) */
/* Clé = clé du char dans TECH_TREE. Aucune mitrailleuse n'est ajoutée par défaut. */
const VEHICLE_MOUNT_CONFIG = {
  /* Exemple (à valider véhicule par véhicule) :
  "Panzer III Ausf. L": [
    { id: "ger_mg34", mount: "coaxial", ammo: 250, position: "turret", crewRole: "gunner" },
    { id: "ger_mg34", mount: "hull", ammo: 250, position: "front", crewRole: "driver" },
  ],
  */
};

/* Fonctions utilitaires */
const HistoricalEquipment = {
  getSmallArm(key) { return SMALL_ARMS[key] || null; },
  getAntiTank(key) { return ANTI_TANK_WEAPONS[key] || null; },
  getMortar(key) { return MORTARS[key] || null; },
  getVehicleMG(key) { return VEHICLE_MGS[key] || null; },
  getVehicleMounts(tankKey) { return VEHICLE_MOUNT_CONFIG[tankKey] || []; },
  getSmallArmsByNation(nation) {
    return Object.values(SMALL_ARMS).filter(w => w.nation === nation && w.period.start <= WWII_PERIOD.end && w.period.end >= WWII_PERIOD.start);
  },
  getAntiTanksByNation(nation) {
    return Object.values(ANTI_TANK_WEAPONS).filter(w => w.nation === nation && w.period.start <= WWII_PERIOD.end && w.period.end >= WWII_PERIOD.start);
  },
  isWWII(item) { return item.period.start <= WWII_PERIOD.end && item.period.end >= WWII_PERIOD.start; },
};

/* Classes d'infanterie avec leurs équipements par défaut */
const INFANTRY_CLASSES = {
  rifleman: {
    name: "Fusilier",
    role: "combat polyvalent",
    nation: "auto",
    primary: null,       /* défini par la nation du joueur */
    secondary: null,     /* pistolet selon équipement */
    grenades: 2,
    equipment: ["grenades"],
    weightPenalty: 0,
    description: "Combat polyvalent. Fusil réglementaire, pistolet, grenades.",
  },
  assault: {
    name: "Assaut",
    role: "combat rapproché, bâtiments, tranchées",
    primary: null,       /* pistolet-mitrailleur selon nation */
    secondary: null,
    grenades: 4,
    equipment: ["grenades"],
    weightPenalty: 0.1,  /* mobilité réduite de 10% */
    description: "Combat rapproché. PM/arme automatique, grenades.",
  },
  support: {
    name: "Soutien",
    role: "couverture et soutien de l'équipe",
    primary: null,       /* mitrailleuse légère selon nation */
    secondary: null,
    grenades: 2,
    equipment: ["ammo_box", "mortar_optional"],
    weightPenalty: 0.25, /* poids réduit la mobilité de 25% */
    description: "Couverture et soutien. Mitrailleuse légère, munitions supplémentaires.",
  },
  engineer: {
    name: "Ingénieur",
    role: "réparation et soutien technique",
    primary: null,       /* carabine/fusil/PM selon nation */
    secondary: null,
    grenades: 1,
    equipment: ["repair_tool", "explosives_optional"],
    weightPenalty: 0.15,
    description: "Réparation plus efficace. Outils de réparation, carabine/fusil/PM.",
  },
  sniper: {
    name: "Tireur d'élite",
    role: "tir de précision à longue distance",
    primary: null,       /* fusil à lunette selon nation */
    secondary: null,
    grenades: 1,
    equipment: ["scope"],
    weightPenalty: 0.1,
    description: "Fusil à lunette (zoom), un coup suffit à courte et longue distance. Retenez votre souffle (Maj en visée) et allongez-vous (Z) pour stabiliser le tir.",
  },
  medic: {
    name: "Médecin",
    role: "soins aux alliés",
    primary: null,       /* pistolet-mitrailleur ou carabine selon nation */
    secondary: null,
    grenades: 1,
    medkits: 5,
    equipment: ["medkit"],
    weightPenalty: 0.05,
    description: "Touche Q : soigne l'allié blessé le plus proche (fantassins, joueurs, équipage d'un char à moins de 6 m) ou vous-même. 5 trousses de soins.",
  },
  antitank: {
    name: "Antichar",
    role: "neutralisation des véhicules ennemis",
    primary: null,       /* arme antichar principale selon nation */
    secondary: null,     /* pistolet ou arme secondaire légère */
    grenades: 2,
    equipment: ["at_weapon"],
    weightPenalty: 0.3,  /* arme antichar lourde réduit la mobilité */
    description: "Spécialiste antichar. Arme AT principale, munitions limitées.",
  },
};

const InfantryClasses = {
  get(key) { return INFANTRY_CLASSES[key] || null; },
  keys() { return Object.keys(INFANTRY_CLASSES); },
  getPrimaryForNation(role, nation) {
    const cls = INFANTRY_CLASSES[role];
    if (!cls) return null;
    const smg = Object.values(SMALL_ARMS).find(w => w.nation === nation && w.category === "smg" && HistoricalEquipment.isWWII(w));
    const lmg = Object.values(SMALL_ARMS).find(w => w.nation === nation && w.category === "lmg" && HistoricalEquipment.isWWII(w));
    const rifle = Object.values(SMALL_ARMS).find(w => w.nation === nation && w.category === "rifle" && HistoricalEquipment.isWWII(w));
    const at = Object.values(ANTI_TANK_WEAPONS).find(w => w.nation === nation && w.category === "at" && HistoricalEquipment.isWWII(w));
    const sniper = Object.values(SMALL_ARMS).find(w => w.nation === nation && w.category === "sniper" && HistoricalEquipment.isWWII(w));
    switch (role) {
      case "sniper": return sniper || rifle;
      case "rifleman": return rifle;
      case "assault": return smg || rifle;
      case "support": return lmg || rifle;
      case "engineer": return rifle || smg;
      case "medic": return smg || rifle;
      case "antitank": return at || rifle;
      default: return rifle;
    }
  },
  getSecondaryForNation(nation) {
    return Object.values(SMALL_ARMS).find(w => w.nation === nation && w.category === "pistol" && HistoricalEquipment.isWWII(w));
  },
};

console.log("[TankArena] historical-equipment.js :", InfantryClasses.keys().length, "classes", Object.keys(SMALL_ARMS).length, "armes individuelles", Object.keys(ANTI_TANK_WEAPONS).length, "armes AT", Object.keys(MORTARS).length, "mortiers");
