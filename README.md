# TANK ARENA
### Simulateur de combat de chars en 3D directement dans le navigateur

<p align="center">
  **Tank Arena** est un jeu de combat de chars en 3D développé avec JavaScript et Three.js. Il propose une expérience de combat orientée simulation, avec balistique, blindage, dégâts internes, équipage, environnement dynamique et multijoueur.
</p>

<p align="center">
  [![JavaScript](https://img.shields.io/badge/JavaScript-ES6%2B-yellow)](https://developer.mozilla.org/fr/docs/Web/JavaScript)
  [![Three.js](https://img.shields.io/badge/Three.js-r128-black)](https://threejs.org/)
  [![Node.js](https://img.shields.io/badge/Node.js-%3E%3D18-green)](https://nodejs.org/)
  [![Platform](https://img.shields.io/badge/Platform-Web-blue)](https://github.com/Surrealpad56/Tank-arena)
  [![License](https://img.shields.io/badge/License-Non%20déclarée-lightgrey)](https://github.com/Surrealpad56/Tank-arena)
</p>

---

## Sommaire

- [Présentation](#présentation)
- [Fonctionnalités](#fonctionnalités)
- [Système de combat](#système-de-combat)
- [Balistique et munitions](#balistique-et-munitions)
- [Blindage et dégâts internes](#blindage-et-dégâts-internes)
- [Cartes et environnement](#cartes-et-environnement)
- [Graphismes et météo](#graphismes-et-météo)
- [Modes de jeu](#modes-de-jeu)
- [Multijoueur](#multijoueur)
- [Véhicules et progression](#véhicules-et-progression)
- [Éditeurs](#éditeurs)
- [Commandes](#commandes)
- [Comptes et sauvegardes](#comptes-et-sauvegardes)
- [Installation](#installation)
- [Hébergement en ligne](#hébergement-en-ligne)
- [Architecture du projet](#architecture-du-projet)
- [Sécurité et limitations](#sécurité-et-limitations)
- [Dépannage](#dépannage)
- [Licence](#licence)

---

## Présentation

**Tank Arena** est un projet de simulateur de combat de chars en trois dimensions, entièrement jouable depuis un navigateur Internet.

Le projet cherche à proposer une expérience plus approfondie qu'un jeu de chars arcade classique, en accordant une importance particulière à la simulation des véhicules et aux mécanismes de combat.

Contrairement à un système de dégâts reposant uniquement sur les points de vie, Tank Arena dispose notamment d'un système de pénétration du blindage et de simulation des composants internes des véhicules.

Le jeu intègre également un environnement dynamique, des cartes étendues, différents modes de jeu, des adversaires contrôlés par intelligence artificielle et un système multijoueur.

### Objectifs du projet

- Proposer une simulation de combat de chars accessible depuis un navigateur.
- Reproduire les mécanismes fondamentaux du combat blindé.
- Donner de l'importance au positionnement, à la visée et au choix des munitions.
- Simuler les conséquences physiques et matérielles des impacts.
- Permettre des affrontements contre l'intelligence artificielle et d'autres joueurs.
- Développer des outils de personnalisation et de création.

## Fonctionnalités

| Domaine | Fonctionnalités |
|---|---|
| Combat | Balistique 3D, pénétration, blindage et dégâts |
| Véhicules | Modèles 3D et composants internes |
| Munitions | AP, APCR, APDS, APCBC, APBC, APHE, HE et HEAT |
| Environnement | Relief, eau, ponts et végétation |
| Météo | Pluie, orage, neige, brouillard et tempête de sable |
| Temps | Aube, jour, crépuscule et nuit |
| Intelligence artificielle | Bots et simulation de combat |
| Multijoueur | Salons, équipes, amis et reconnexion |
| Progression | Comptes, carrière et sauvegardes |
| Création | Éditeur de véhicules et éditeur de cinématiques |
| Graphismes | Ombres, effets, post-traitement et résolution dynamique |

---

## Système de combat

Le système de combat constitue le cœur de Tank Arena.

Les affrontements reposent sur plusieurs mécanismes interdépendants : déplacement des véhicules, orientation de la tourelle, visée, balistique, pénétration du blindage et dégâts internes.

### Simulation des tirs

Les tirs sont calculés en trois dimensions.

Le système prend notamment en compte :
- La vitesse initiale du projectile.
- La gravité.
- La traînée.
- Le vent.
- La vitesse du véhicule tireur.
- La trajectoire du projectile.
- La géométrie du blindage rencontré.

Le viseur affiche un point d'impact calculé à partir des mêmes fonctions utilisées par le système de tir.

### Blindage

Le blindage est évalué en fonction de la face touchée et de la géométrie de l'impact.

La simulation distingue notamment :
- La pénétration du blindage.
- Les impacts arrêtés par le blindage.
- Les effets de l'angle d'incidence.
- La transmission de l'énergie du projectile.
- Les conséquences à l'intérieur du véhicule.

### Dégâts internes

Un projectile qui traverse le blindage peut continuer sa trajectoire à l'intérieur du char.

Il peut rencontrer différents composants et provoquer des dégâts successifs.

Les composants simulés comprennent :
- L'équipage et ses différents postes.
- Le moteur.
- La transmission.
- Les réservoirs.
- Les réserves de munitions.
- La culasse.
- La bague de tourelle.

Les conséquences possibles comprennent :
- La neutralisation de membres d'équipage.
- La dégradation des composants.
- Les incendies.
- Les explosions de munitions.
- La perte de mobilité.
- La neutralisation du véhicule.

Le système fournit également plusieurs moyens d'analyser les dégâts : panneau des modules, rapport d'impact, traceurs 3D et radiographie du véhicule touché.

### Réparations

Certaines réparations peuvent être effectuées pendant une partie.

Lorsque le véhicule est à l'arrêt, la touche `R` permet de réparer différents composants :
- Chenilles.
- Boîte de vitesses.
- Moteur.
- Culasse.
- Tourelle.

---

## Balistique et munitions

Tank Arena propose plusieurs familles de projectiles, avec des comportements différents.

| Munition | Fonctionnement |
|---|---|
| AP | Projectile perforant classique |
| APCR | Projectile perforant à noyau dur |
| APDS | Projectile perforant sous-calibré |
| APCBC | Projectile perforant à coiffe balistique et coiffe perforante |
| APBC | Projectile perforant à coiffe balistique |
| APHE | Projectile perforant explosif à détonation retardée |
| HE | Projectile explosif |
| HEAT | Projectile à charge creuse |

Les projectiles perforants peuvent traverser plusieurs composants en perdant progressivement de l'énergie.

Les projectiles explosifs possèdent des comportements particuliers :
- L'APHE peut exploser après un délai lorsque sa fusée est armée.
- La HE explose à l'entrée.
- La HEAT produit un jet de charge creuse et des éclats de revêtement.

Les éclats sont également pris en compte et peuvent être arrêtés par les premiers composants denses rencontrés.

---

## Cartes et environnement

Le jeu dispose de dix théâtres de combat, avec des environnements générés à partir du moteur de terrain.

Les cartes possèdent une surface de 12 000 × 12 000 pixels.

### Caractéristiques

- Relief et variations d'altitude.
- Eau et ponts.
- Pentes et obstacles.
- Végétation.
- Terrain influençant les déplacements.
- Prise en compte du relief pour les projectiles et la caméra.
- Inclinaison des véhicules en fonction du terrain.

Les pentes supérieures à 39° sont considérées comme infranchissables.

Le terrain est généré de manière déterministe à partir des paramètres de chaque carte.

Les arbres sont actuellement des éléments décoratifs.

---

## Graphismes et météo

Tank Arena utilise un pipeline de rendu basé sur Three.js.

L'objectif est de conserver une image lisible tout en proposant une ambiance visuelle adaptée aux différents environnements.

### Éclairage et rendu

- Rendu linéaire et conversion sRGB en fin de chaîne.
- Tone mapping ACES désactivable.
- Gestion de l'exposition.
- Reflets du ciel avec PMREM.
- Ombres portées.
- Brouillard atmosphérique.
- Éclairage adapté aux conditions météorologiques.

### Effets visuels

- Explosions en particules texturées.
- Fumée.
- Flashs de tir.
- Cratères.
- Débris.
- Traces de chenilles.
- Eau avec effets de Fresnel et d'écume.
- Végétation regroupée en différentes variantes.

### Conditions météorologiques

Les conditions disponibles comprennent :

- Clair.
- Nuageux.
- Pluie.
- Orage.
- Neige.
- Brouillard.
- Tempête de sable.

### Heure de la journée

- Aube.
- Jour.
- Crépuscule.
- Nuit.

### Réglages graphiques

Le joueur peut adapter plusieurs paramètres :
- Qualité graphique.
- Ombres.
- Anticrénelage (AA).
- Occlusion ambiante (AO).
- Tone mapping.
- Échelle de rendu.
- Distance d'affichage.
- Effets cinématiques.
- Résolution dynamique.
- Météo animée.
- Mode sans échec.

---

## Modes de jeu

Tank Arena propose plusieurs modes de jeu.

| Mode | Description |
|---|---|
| Champ d'essai | Tester les véhicules et leurs caractéristiques |
| Entraînement | Se familiariser avec les mécanismes du jeu |
| Escarmouche | Affrontement contre des adversaires |
| Deathmatch | Combat basé sur les éliminations |
| Campagne | Dix missions par véhicule |
| Multijoueur | Affrontements en ligne avec d'autres joueurs |

Les modes hors ligne permettent notamment de combattre contre des bots.

---

## Multijoueur

Le multijoueur repose sur un système de communication WebSocket entre les joueurs et le serveur Node.js.

### Fonctionnement

1. Un joueur héberge le serveur.
2. Les joueurs ouvrent le menu Multijoueur.
3. Les salons disponibles et les joueurs connectés sont affichés.
4. Un joueur crée une partie.
5. Les autres joueurs rejoignent le salon.
6. L'hôte configure les paramètres de la partie et la lance.

### Configuration des salons

L'hôte peut notamment configurer :
- La carte.
- Le nombre de bots.
- La difficulté.
- Le score nécessaire.
- Les captures.
- Les réapparitions.
- L'entrée en cours de partie.
- La taille du salon.
- Le mot de passe.
- Les équipes.
- L'expulsion des joueurs.

Le serveur peut accueillir jusqu'à 24 salons simultanés (`ROOM_LIMIT`).

Les salons restent ouverts après la fin d'une partie.

### Intelligence artificielle

Les bots sont simulés par l'hôte de la simulation.

En multijoueur, les dégâts sont calculés par la machine du joueur contrôlant le véhicule touché.

### Reconnexion

Une perte de connexion peut déclencher une reconnexion automatique de l'arène.

### Connexion depuis Internet

Deux possibilités sont disponibles :
- Héberger le jeu sur une plateforme comme Render.
- Héberger le jeu sur son propre ordinateur et utiliser un tunnel public.

Le tunnel intégré utilise Cloudflare lorsque `cloudflared.exe` est disponible, avec un mécanisme de remplacement utilisant localhost.run.

Son activation nécessite la variable d'environnement `TA_TUNNEL_KEY`.

---

## Véhicules et progression

Tank Arena dispose d'un catalogue de véhicules et d'un système de données partagées.

Les informations utilisées dans les menus sont notamment issues de :
- `js/shared-data.js`
- `js/roster-wt.js`
- `js/tank-catalog.js`

Les modèles 3D sont chargés à partir du registre `models/models.js`.

### Modèles 3D

Les véhicules utilisent principalement des modèles au format GLB.

Le chargement est géré par `js/model-loaders.js`.

Pour plus d'informations sur les modèles et leur intégration, consulter [`models/README.md`](models/README.md).

---

## Éditeurs

Le projet comprend plusieurs pages dédiées à la création et à la personnalisation.

| Fichier | Fonction |
|---|---|
| `editor.html` | Éditeur du jeu |
| `cinematic-editor.html` | Éditeur de cinématiques |

Ces outils sont séparés de l'arène de combat afin de permettre de travailler sur les éléments de création sans modifier directement le fonctionnement d'une partie.

---

## Commandes

Les commandes principales sont les suivantes :

| Touche | Action |
|---|---|
| Z / W | Avancer |
| S | Reculer |
| Q / A | Déplacement à gauche |
| D | Déplacement à droite |
| Q / E | Changer de rapport |
| Espace | Freiner |
| Souris | Orienter la visée |
| Clic gauche | Tirer |
| Clic droit / V | Utiliser la lunette |
| 1 / 2 | Changer de munition |
| R | Réparer |
| T | Repérer |
| M | Ouvrir la carte |
| N | Replier les panneaux Véhicule / Modules |
| Échap | Mettre en pause |

**Remarque :** les commandes de déplacement peuvent utiliser ZQSD ou WASD selon la configuration du clavier. La pause est désactivée pendant les parties multijoueur.

---

## Comptes et sauvegardes

Tank Arena intègre un système de comptes permettant de conserver la progression.

### Création d'un compte

Les comptes utilisent :
- Un pseudonyme.
- Un mot de passe.
- Aucun e-mail obligatoire.

### Synchronisation

La progression est synchronisée automatiquement :
- Quelques secondes après une modification.
- Lors d'un changement d'onglet.
- Lors de la fermeture de la page.

En cas de conflit entre deux sauvegardes provenant de différents appareils, le jeu demande quelle version conserver.

Aucune version n'est écrasée silencieusement.

### Amis

Le système de comptes comprend également :
- Une liste d'amis.
- L'état de connexion.
- La possibilité de rejoindre le salon d'un ami.

### Sécurité des comptes

Les mots de passe sont protégés par :
- Un hachage scrypt.
- Un sel aléatoire.
- Une comparaison à temps constant.
- Des jetons de session aléatoires.

Le changement de mot de passe entraîne la déconnexion des autres appareils.

### Stockage des données

Deux solutions sont possibles :

| Solution | Utilisation |
|---|---|
| Upstash Redis | Stockage persistant en hébergement distant |
| `data/db.json` | Stockage local |

Sur Render, Upstash est nécessaire pour conserver les comptes après les redémarrages de l'instance gratuite.

### Sans compte

Les joueurs peuvent également exporter et importer un fichier de progression.

Les sauvegardes importées sont validées et normalisées avant leur utilisation.

---

## Installation

### Prérequis

- Node.js version 18 ou supérieure.
- Un navigateur Internet récent.
- Windows pour utiliser les scripts `.bat` fournis.

Three.js r128 est incluse dans le projet : aucune installation séparée de cette bibliothèque n'est nécessaire.

Le serveur ne nécessite aucune dépendance npm externe.

### Récupération du projet

```bash
git clone https://github.com/Surrealpad56/Tank-arena.git
cd Tank-arena
```

### Lancement sous Windows

Double-cliquer sur :

```text
Lancer_serveur.bat
```

### Lancement manuel

Dans un terminal :

```bash
node server.js
```

### Accéder au jeu

Ouvrir :

```text
http://localhost:3000/lobby.html
```

Le menu principal constitue le point d'entrée du jeu.

### Réseau local

Pour permettre à d'autres joueurs du même réseau de rejoindre le serveur, communiquer l'adresse IPv4 affichée dans la console.

Ils pourront ouvrir :

```text
http://ADRESSE-IP:3000/lobby.html
```

---

## Hébergement en ligne

Tank Arena peut être hébergé sur Render.

### Render

Le dépôt contient un fichier `render.yaml` permettant de configurer le service.

Configuration utilisée :

| Paramètre | Valeur |
|---|---|
| Type | Web Service |
| Runtime | Node.js |
| Plan | Free |
| Build command | `echo ok` |
| Start command | `npm start` |
| Health check | `/api/health` |

### Variables d'environnement

Les variables suivantes doivent être configurées dans le tableau de bord Render :

| Variable | Fonction |
|---|---|
| `UPSTASH_REDIS_REST_URL` | Adresse de la base Redis |
| `UPSTASH_REDIS_REST_TOKEN` | Jeton d'accès Redis |
| `TA_TUNNEL_KEY` | Clé d'activation du tunnel public |

Les variables Upstash sont nécessaires pour garantir la persistance des comptes sur une instance Render gratuite.

Les clés privées ne doivent jamais être publiées sur GitHub.

### Vérification du déploiement

Après le déploiement, ouvrir :

```text
https://VOTRE-SERVICE.onrender.com/api/health
```

Une configuration correctement reliée à Upstash doit notamment indiquer :

```json
{
  "ok": true,
  "missing": [],
  "accounts": "upstash",
  "persistent": true
}
```

### Particularités du plan gratuit

Le service Render gratuit peut être mis en veille après une période d'inactivité.

Le premier chargement suivant peut donc prendre environ une minute.

Le stockage local du plan gratuit étant éphémère, il ne doit pas être utilisé comme unique solution pour conserver les comptes.

### Documentation complémentaire

- [`docs/HEBERGER_GRATUITEMENT.md`](docs/HEBERGER_GRATUITEMENT.md)
- [Render](https://render.com/)
- [Upstash](https://upstash.com/)

---

## Architecture du projet

Le projet est organisé en plusieurs dossiers et fichiers spécialisés.

```text
Tank-arena/
│
├── lobby.html
├── arena.html
├── editor.html
├── cinematic-editor.html
├── admin.html
│
├── server.js
├── package.json
├── render.yaml
│
├── Lancer_serveur.bat
├── Lancer_tunnel.bat
├── tunnel.bat
│
├── css/
│
├── js/
│   ├── arena-damage.js
│   ├── account.js
│   ├── net.js
│   ├── map-engine.js
│   ├── map-defs.js
│   ├── terrain-gen.js
│   ├── model-loaders.js
│   ├── tank-catalog.js
│   ├── shared-data.js
│   ├── roster-wt.js
│   └── vendor/
│
├── models/
│   ├── models.js
│   └── *.glb
│
└── docs/
    ├── HEBERGER_GRATUITEMENT.md
    └── SECURITE.md
```

*Cette représentation présente les principaux éléments du dépôt, et non la totalité des fichiers.*

### Rôle des principaux éléments

| Élément | Responsabilité |
|---|---|
| `lobby.html` | Interface principale |
| `arena.html` | Arène de combat |
| `editor.html` | Éditeur |
| `cinematic-editor.html` | Éditeur de cinématiques |
| `admin.html` | Interface d'administration |
| `server.js` | Serveur HTTP et WebSocket |
| `js/arena-damage.js` | Calcul des dégâts |
| `js/account.js` | Comptes et sauvegardes |
| `js/net.js` | Communication multijoueur |
| `js/map-engine.js` | Moteur des cartes |
| `js/map-defs.js` | Définition des cartes |
| `js/terrain-gen.js` | Génération du terrain |
| `js/model-loaders.js` | Chargement des modèles 3D |
| `js/tank-catalog.js` | Catalogue des véhicules |
| `models/` | Ressources 3D |
| `css/` | Feuilles de style |
| `docs/` | Documentation |

### Technologies utilisées

| Technologie | Utilisation |
|---|---|
| HTML5 | Structure des interfaces |
| CSS3 | Mise en page et apparence |
| JavaScript | Logique du jeu |
| Three.js r128 | Rendu 3D |
| Node.js | Serveur |
| WebSocket | Communication multijoueur |
| GLB / glTF | Modèles 3D |
| Upstash Redis | Persistance des comptes |
| Render | Hébergement |

---

## Sécurité et limitations

Le serveur intègre plusieurs protections :
- Liste blanche des fichiers accessibles publiquement.
- Protection des données internes.
- En-têtes HTTP de sécurité.
- Contrôle des origines pour les routes de comptes.
- Limitation de taille et de fréquence des messages WebSocket.
- Validation des sauvegardes importées.
- Protection des mots de passe par scrypt.
- Révocation des sessions lors d'un changement de mot de passe.

### Limitations connues

Le multijoueur utilise actuellement une architecture dite *client-authoritative*.

Cela signifie que le serveur relaie les informations, mais ne valide pas de manière autoritaire les tirs, les dégâts ou les positions des joueurs.

Un client modifié pourrait donc falsifier certaines informations.

Le multijoueur est ainsi destiné à des parties entre amis et ne constitue pas une infrastructure anti-triche compétitive.

Autres limitations :
- Les arbres sont décoratifs.
- Le terrain est généré de manière déterministe.
- Les jetons de session sont stockés dans `localStorage`.
- Aucune suite de tests automatisés ni intégration continue n'est actuellement déclarée.

Pour davantage d'informations, consulter [`docs/SECURITE.md`](docs/SECURITE.md).

---

## Dépannage

### Le jeu ne démarre pas

Vérifier :
- Que Node.js 18 ou supérieur est installé.
- Que le fichier `server.js` est présent.
- Que le port 3000 n'est pas déjà utilisé.

### Les modèles 3D ne s'affichent pas

Vérifier :
- Que le dossier `models/` est présent.
- Que les fichiers GLB sont correctement chargés.
- Que les chemins enregistrés dans `models/models.js` sont valides.

### Les comptes disparaissent après un redémarrage Render

Vérifier que les deux variables Upstash sont correctement renseignées :

```text
UPSTASH_REDIS_REST_URL
UPSTASH_REDIS_REST_TOKEN
```

Consulter ensuite `/api/health`.

### Le tunnel public ne démarre pas

Vérifier :
- La présence de `TA_TUNNEL_KEY`.
- La correspondance entre la clé définie dans le serveur et celle saisie dans le jeu.
- La disponibilité de `cloudflared.exe` ou du service de remplacement.

### Le jeu fonctionne lentement

Essayer :
- De réduire la qualité graphique.
- De diminuer la distance d'affichage.
- De désactiver certaines options d'ombres et d'occlusion ambiante.
- D'activer le mode sans échec avec `?safe=1`.

---

## Licence

Aucune licence open source n'est actuellement déclarée dans ce dépôt.

Le code est fourni sans garantie. La consultation du dépôt ne constitue pas une autorisation de réutilisation, de modification ou de redistribution.

Pour toute demande concernant les droits d'utilisation du projet, contacter le propriétaire du dépôt.

---

## Projet

**Tank Arena** est un projet en développement.

Dépôt GitHub :

https://github.com/Surrealpad56/Tank-arena

Les contributions, suggestions d'amélioration et signalements de problèmes peuvent être proposés via les Issues et Pull Requests du dépôt.

---

<p align="center">

  **TANK ARENA**

  *A 3D tank combat simulation.*

  Développé avec JavaScript, Three.js et Node.js.

</p>
