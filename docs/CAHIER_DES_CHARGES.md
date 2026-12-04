# Junxions — Cahier des charges

> Version 0.4 — 4 décembre 2026 — Statut : **décisions PO intégrées** (voir §17)
> Nom : **Junxions**

---

## 1. Vision

**Pitch :** chaque jour, une nouvelle carte avec des routes qui arrivent des bords et un flux de véhicules à faire passer. Le joueur dessine la jonction (carrefour, rond-point, feux, échangeur à plusieurs niveaux…) qui fait passer le trafic au mieux, avec un budget limité. Une simulation réaliste mais lisible montre le résultat, et un score permet de se comparer aux autres.

**Les trois piliers :**

1. **Un puzzle court** : une partie quotidienne dure entre 5 et 20 minutes. Tout le monde joue le même puzzle, comme Wordle.
2. **Une simulation lisible** : on *voit* pourquoi ça bouchonne (couleurs de congestion, files d'attente, conflits). Chaque échec apprend quelque chose.
3. **Une créativité sous contrainte** : il n'y a pas de solution unique. Le budget, l'espace et la demande obligent à faire des compromis.

**Ce que le jeu n'est pas :** un city-builder (on ne gère pas de ville), ni un simulateur d'ingénierie exact (le réalisme passe après la lisibilité et le plaisir de jeu).

---

## 2. Cible et plateformes

| Élément | Choix |
|---|---|
| Public | Amateurs de puzzles et de jeux de gestion/optimisation, passionnés de routes et de transports |
| Plateforme de jeu | **Ordinateur uniquement** : navigateur (Chrome, Firefox, Safari, Edge, 2 dernières versions), souris et clavier |
| Mobile | **Tableau des scores uniquement** : le résultat du jour et le partage en v1, le classement en v2. Pas de construction |
| Langues | Français et anglais dès la v1 (i18n prévue dès le départ) |
| Sens de circulation | Circulation à droite (paramètre interne pour une éventuelle variante à gauche) |
| Hors ligne | Oui (PWA) : le puzzle du jour est généré sur l'appareil |

---

## 3. Boucle de jeu

```
┌─────────────┐   ┌──────────────┐   ┌───────────────┐   ┌────────────┐
│  Découvrir  │──▶│  Construire  │──▶│    Tester     │──▶│  Soumettre │
│ carte, flux,│   │ routes, voies│   │ sim. accélérée│   │ run officiel│
│ budget      │   │ niveaux, feux│   │ heatmap       │   │ score, ★    │
└─────────────┘   └──────▲───────┘   └───────┬───────┘   └─────┬──────┘
                         └───── itérer ──────┘                 ▼
                                                    Partager / comparer
```

- **Découvrir** : la carte montre les branches d'entrée/sortie (A, B, C…), une **matrice origine-destination** (ex. « A→C : 900 véh/h ») sous forme de flèches proportionnelles, les obstacles et le budget.
- **Construire et tester en même temps** (à valider en M1, voir la [note 0001](design/0001-construction.md)) :
  - le trafic tourne pendant qu'on construit ;
  - chaque modification relance la simulation, préchauffée, sur le nouveau réseau, de 1× à 16×, avec un retour visuel (§9.3) ;
  - les outils de dessin sont décrits au §4.3. Les routes en cours de tracé portent un **marquage jaune provisoire** et leur coût, et les voies sans issue sont fermées par des **plots de chantier**.
  
  Si l'essai ne convainc pas, on repassera à deux étapes séparées : construction à l'arrêt, puis simulation lancée à la main. Dans les deux cas, on reste dans **la même vue** (§9.2).
- **Soumettre** : la simulation officielle tourne sans affichage, de façon déterministe, et donne un score. **Les soumissions sont illimitées** : le joueur peut retravailler sa jonction autant qu'il veut pour s'améliorer. On conserve :
  - son **meilleur score du jour**, qui compte pour les étoiles, le partage et, en v2, le classement ;
  - le **nombre d'essais** ;
  - l'**historique des soumissions** (score et tracé de chacune), pour recharger un essai précédent.

---

## 4. Règles et mécaniques

### 4.1 La carte

- **Tracé libre** (positions et angles quelconques), arrondi en interne au **décimètre**. La taille de la carte varie selon le puzzle : environ 400 m pour un carrefour, 768 m et plus pour un échangeur autoroutier. Le terrain est **plat** ; les niveaux vont de −1 à +2.
- **Branches** : routes qui arrivent sur un bord. Chacune a un nombre de voies entrantes et sortantes, une vitesse (50/70/90/110/130 km/h) et une étiquette (A, B, C…). Leur extrémité côté carte est fixe ; le joueur doit les raccorder.
- **Obstacles** :
  - *bâtiment / zone protégée* : interdit à tous les niveaux ;
  - *rivière* : franchissable uniquement par un pont (niveau ≥ +1) ou un tunnel (niveau −1), plus cher ;
  - *voie ferrée* : franchissable uniquement en dénivelé (pont ou tunnel) ;
  - *zone coûteuse* (ex. terrain marécageux) : construction autorisée, coût ×2 ;
  - *route de décor* (chemin, rue de hameau) : franchissable uniquement en dénivelé, comme la voie ferrée, et **jamais raccordable**.
- **Toute la carte est constructible** : il n'y a pas de zone de chantier. Le décor qui n'est pas un obstacle (arbres, haies, champs, prés, places) est **dégagé automatiquement** et gratuitement sous une route posée. Le générateur garde le cœur de la carte plus dégagé et densifie le décor vers les bords.

### 4.2 Les éléments constructibles

| Élément | Paramètres | Notes |
|---|---|---|
| **Segment de route** | type de route (ci-dessous), niveau de départ et d'arrivée, courbe | Courbe en **Bézier polynomiale**, quadratique ou cubique (voir §10.4, déterminisme) |
| **Nœud** | type de contrôle : aucun (priorité à droite) / cédez-le-passage / stop / feux | Créé automatiquement quand des segments se touchent ou se croisent au même niveau ; un croisement en cours de segment coupe les deux routes |
| **Connexions de voies** | pour chaque voie entrante d'un nœud, les voies sortantes qu'elle peut rejoindre | Générées automatiquement à la création du nœud ; **outil de gestion voie par voie** pour les modifier |
| **Feux tricolores** | plan de phases (mouvements autorisés + durées) | Plan automatique par défaut (Webster simplifié), modifiable |
| **Giratoire** | rayon (environ 15 à 40 m), voies de l'anneau (1 ou 2) | Outil qui **transforme un carrefour existant** de 3 branches ou plus. Il coupe ce qui est à l'intérieur du rayon ; entrées automatiquement en cédez-le-passage |

**Types de route** (cartes de la barre d'outils) :

| Famille | Types | Vitesse indicative |
|---|---|---|
| Double sens | Locale 1+1 · Nationale 2+2 · Voie rapide 2×2 à terre-plein central | 50 · 90 · 110 km/h |
| Sens unique | 1, 2 ou 3 voies (touches `1` à `3`), en version locale ou rapide. La bretelle est un sens unique à 1 voie | 50 ou 90 à 130 km/h |

Les deux chaussées d'une autoroute se tracent séparément, en sens unique, grâce à l'aimantation parallèle. **Une voie rapide n'a jamais de carrefour à niveau** : il faut un échangeur.
| **Préfabriqués d'échangeur** (v1.1) | losange, trèfle, demi-trèfle, turbine | Placés puis entièrement modifiables |

### 4.3 Outils et contrôles (ordinateur)

| Action | Contrôle |
|---|---|
| Dessiner une route | Outils **droit**, **courbe simple** et **courbe continue** (inspirés de Cities: Skylines 2). On peut partir de n'importe quel point d'une route existante |
| Aimantation | Activée par défaut : prolongement de la route de départ, pas de 15°, perpendiculaire, parallèle à distance standard, accroche aux routes, avec des lignes guides. `Alt` la coupe |
| Voies | Touches `1` à `3` pour les sens uniques, ou panneau de propriétés |
| Niveau | `PageUp` / `PageDown` (−1, 0, +1, +2) ; les rampes sont créées automatiquement. Le pont est automatique au-dessus d'un obstacle infranchissable ; `Shift` pendant le tracé pour passer au-dessus d'une route du joueur |
| Changer de type | Cliquer sur une route posée avec une autre carte |
| Sélectionner / éditer | Clic → panneau latéral de propriétés |
| Bulldozer | Clic : supprime le tronçon entre deux carrefours. Glisser le long d'une route : supprime une portion. `Shift` + glisser : supprime une zone rectangulaire. `Suppr` sur la sélection |
| Annuler un tracé | `Échap` |
| Annuler / rétablir | `Ctrl+Z` / `Ctrl+Y`, historique illimité dans la session |
| Caméra | Molette pour le zoom, clic droit ou espace + glisser pour se déplacer |
| Calques | `L` : afficher un seul niveau à la fois |

### 4.4 Contraintes géométriques (validées en temps réel)

- **Pente « arcade »** : 6 m de hauteur par niveau et une rampe d'environ **40 m** par niveau franchi (environ 15 %, valeur à régler en jouant). Une rampe trop courte s'affiche en rouge et empêche de soumettre.
- **Garde-fous de carrefour** : un tracé passe en rouge et est refusé si l'angle entre deux routes est inférieur à 30°, si deux carrefours sont à moins de 16 m, ou si un carrefour a plus de 5 branches.
- **Voies en chantier** : une voie qu'on ne peut pas atteindre depuis une entrée, ou qui ne mène à aucune sortie (calcul par voie et par sens), est fermée par des **plots de chantier** à son raccordement. Les véhicules ne la prennent pas.
- **Rayon de courbure** : il fixe la vitesse maximale du segment (R < 15 m → 20 km/h, R < 40 m → 30 km/h, R < 80 m → 50 km/h, etc.).
- **Croisements** : deux segments qui se croisent au même niveau créent un nœud. À des niveaux différents, ils passent l'un sous l'autre sans interaction.
- **Collisions** : interdiction de chevaucher un obstacle ou un autre segment du même niveau (hors nœud). Un écart minimal est imposé entre deux routes parallèles.

### 4.5 Coûts

| Élément | Coût indicatif (unités de jeu, ou « ¤ ») |
|---|---|
| Route au sol | 1 ¤ / m / voie |
| Pont (niveau +1) | 4 ¤ / m / voie ; niveau +2 : 6 ¤ |
| Tunnel (niveau −1) | 6 ¤ / m / voie |
| Rampe | moyenne des deux niveaux |
| Feux | 300 ¤ par carrefour |
| Zone coûteuse | ×2 |

Le **budget** dépend du puzzle (§6.4). Le dépasser empêche de soumettre.

---

## 5. Simulation du trafic

### 5.1 Principes

- **Microscopique** : chaque véhicule est simulé individuellement.
- **Pas de temps fixe** : `dt = 0,05 s` (20 Hz), indépendant de l'affichage.
- **Strictement déterministe** : même puzzle + même tracé ⇒ même résultat, au véhicule près, sur tous les navigateurs et sur Node. C'est **la contrainte technique n° 1**, car elle conditionne l'équité du classement et la vérification côté serveur (§10.4).
- Elle tourne dans un **Web Worker** ; l'affichage interpole entre deux états.

### 5.2 Modèle de réseau

À partir du tracé du joueur, le moteur compile un **graphe de voies** :

- **Voie** : polyligne échantillonnée, avec sa longueur, sa vitesse maximale et son niveau.
- **Mouvement** : connexion voie entrante → voie sortante à travers un nœud, avec une trajectoire (Bézier) et une liste de **points de conflit** avec les autres mouvements du nœud (intersections de trajectoires, précalculées).
- Les fusions et divergences (bretelles) sont des nœuds comme les autres.

### 5.3 Véhicules

| Type | Longueur | Accél. max | Décél. confort | Part |
|---|---|---|---|---|
| Voiture | 4,5 m | 1,5 m/s² | 2,0 m/s² | ~90 % |
| Poids lourd (v1.1) | 12 m | 0,8 m/s² | 1,5 m/s² | ~10 % |

- **Poursuite** : modèle IDM (*Intelligent Driver Model*), avec l'exposant 4 calculé par multiplications (`x*x*x*x`) et non par `Math.pow`.
- **Changement de voie** :
  - v1 : la voie est choisie à l'entrée de chaque segment, selon l'itinéraire ; pas de changement en cours de segment.
  - v1.1 : changements de voie volontaires (MOBIL simplifié) sur les segments longs.

### 5.4 Règles de priorité aux nœuds

| Contrôle | Comportement |
|---|---|
| Aucun (défaut d'un carrefour) | **Priorité à droite**. Si elle fige le carrefour, une alerte invite le joueur à ajouter de la signalisation |
| Insertion (défaut d'une convergence) | La voie qui s'insère cède le passage |
| Divergence | Aucune règle (pas de conflit) |
| Cédez-le-passage | Acceptation de créneau : on entre si le temps avant l'arrivée du prochain véhicule prioritaire au point de conflit dépasse le **créneau critique** (~4 s, 3 s en insertion) |
| Stop | Arrêt complet obligatoire, puis comme un cédez-le-passage |
| Feux | Un véhicule n'entre que si son mouvement a le vert ; les tourne-à-gauche « permissifs » cèdent au flux opposé |
| Giratoire | Entrées en cédez-le-passage, l'anneau est prioritaire |

- **Réservation** : un véhicule qui s'engage dans un nœud réserve les points de conflit de sa trajectoire, ce qui évite les collisions.
- **Interblocage** : si tous les véhicules d'un nœud attendent depuis plus de 10 s, celui qui a le plus petit identifiant passe (règle déterministe). Si le réseau entier est figé depuis plus de 30 s (aucun véhicule ne bouge), on déclare un **gridlock** et le score vaut 0.

### 5.5 Demande et apparition

- La demande est une matrice OD en véhicules par heure.
- Les instants d'apparition sont **précalculés** à partir de la graine : intervalle moyen + gigue uniforme (pas de loi exponentielle, car `Math.log` est interdit, voir §10.4).
- Si l'entrée d'une branche est saturée, le véhicule attend dans une **file virtuelle** hors carte, et ce temps compte dans le retard.

### 5.6 Choix d'itinéraire

- À l'apparition, chaque véhicule choisit le chemin le plus court (Dijkstra sur le graphe de voies) en temps estimé : longueur ÷ vitesse + pénalités de nœud.
- Toutes les 30 s simulées, les coûts sont recalculés à partir des temps de parcours observés (affectation dynamique). Les égalités sont départagées par identifiant.
- Une destination inatteignable depuis une origine fait **échouer immédiatement** la validation (« A ne peut pas rejoindre C »), avant même de simuler.

### 5.7 Déroulé d'une simulation officielle

1. **Chauffe** : 60 s simulées, non comptées.
2. **Mesure** : 300 s simulées.
3. **Vidange** : jusqu'à 60 s supplémentaires pour que les véhicules partis pendant la mesure arrivent.

Durée d'exécution sans affichage visée : **moins de 2 s** sur un ordinateur portable moyen.

---

## 6. Puzzle quotidien et génération procédurale

### 6.1 Graine et identité

- `numéro du puzzle = nombre de jours depuis la date de lancement` (date locale du joueur, comme Wordle ; à valider, voir §17).
- `graine = hash32("junxions/" + versionGénérateur + "/" + AAAA-MM-JJ)`.
- PRNG : **sfc32** (ou mulberry32), implémenté dans `core`. `Math.random` est interdit.
- **Versionnage** : chaque puzzle enregistre la `generatorVersion` qui l'a produit. Les anciennes versions du générateur restent dans le code pour que les archives restent identiques, et une nouvelle version ne s'applique qu'à partir d'une date donnée.

### 6.2 Archétypes

| Archétype | Branches | Défi principal |
|---|---|---|
| Croisement | 4 | Gérer les tourne-à-gauche |
| T / Y | 3 | Asymétrie des flux |
| Étoile | 5–6 | Nombre de conflits (giratoire ? feux ?) |
| Croisement autoroute / route | 4 (dont 2 à 110–130 km/h) | Échangeur, rampes, espace |
| Nœud autoroutier | 3–4 autoroutes | Échangeur complet à plusieurs niveaux |
| Fusion / éclatement | 3–5 | Insertions, tissage |

### 6.3 Paramètres de difficulté

- Nombre de branches et angles non orthogonaux
- Demande totale (proche de la capacité théorique, ou au-dessus)
- **Tourne-à-gauche dominants** (beaucoup plus difficiles)
- Budget plus ou moins serré
- Densité d'obstacles, rivière, voie ferrée
- Mélange de vitesses (route lente qui croise une autoroute)

**Courbe hebdomadaire** : lundi facile (1/5), difficulté croissante jusqu'au dimanche (5/5).

### 6.3 bis Habillage du puzzle

Le générateur produit aussi l'habillage, de façon déterministe à partir de la même graine :

- un **biome** compatible avec l'archétype : bocage, faubourg, garrigue ou montagne en v1 (voir la [direction artistique](ux/direction-artistique.md) §4) ;
- une **ambiance** : jour, heure dorée ou nuit ;
- un **nom de lieu-dit** pour le puzzle, des **noms de destinations** et des **numéros de routes** (D, N, A) ;
- le **décor** : parcelles, haies, villages, arbres, routes de décor et voies ferrées, avec leur trafic d'ambiance.

L'habillage n'a aucun effet sur la simulation. Seuls les obstacles (rivière, lac, voie ferrée, bâtiments, routes de décor) en ont un, et ils font partie du puzzle (§4.1).

### 6.4 Pipeline de génération et de validation

```
graine ──▶ archétype + paramètres ──▶ placement des branches
       ──▶ obstacles ──▶ matrice OD ──▶ contrôles rapides
           (connectivité, espace disponible, capacité théorique ≥ demande × 0,8)
       ──▶ SOLVEURS DE RÉFÉRENCE (gabarits paramétriques placés automatiquement :
           carrefour à feux, giratoire, losange…) ──▶ simulation sans affichage
       ──▶ au moins un gabarit obtient ≥ 1★ ?
              non ──▶ nouvelle tentative avec graine' = hash(graine, k)  (max 20)
              oui ──▶ calibrage : budget, seuils ★/★★/★★★ à partir de la meilleure référence
```

- La génération s'exécute **sur l'appareil, dans le worker** (moins de 3 s), donc sans serveur.
- **Garde-fou en CI** : un script génère et valide les **365 prochains jours** à chaque modification de `core`. Il échoue si un puzzle est insoluble ou trop lent à générer.
- Un fichier `overrides.json` (facultatif) permet de remplacer un puzzle précis par un niveau fait à la main, pour un événement ou une correction.

### 6.5 Calibrage

- **Budget** = coût de la meilleure solution de référence × facteur (1,6 le lundi → 1,1 le dimanche).
- Seuils d'étoiles calculés à partir de la référence (§7.2), pour qu'une solution « évidente » obtienne 1 à 2★ et que 3★ demande de faire mieux que les gabarits.

---

## 7. Score et progression

### 7.1 Indicateurs mesurés

| Indicateur | Définition |
|---|---|
| **Débit D** | véhicules arrivés ÷ véhicules demandés pendant la mesure (0–100 %) |
| **Retard moyen R** | moyenne de (temps réel − temps en flux libre sur le meilleur chemin), en secondes, file virtuelle comprise |
| **Coût C** | coût total de construction |
| Arrêts moyens (info) | nombre d'arrêts par véhicule |

### 7.2 Formule (à équilibrer en playtest)

```
Score = round( 1000 × D × Tref / (Tref + R) )  +  round( 200 × max(0, (B − C) / B) )
        └─────── efficacité du trafic ──────┘     └──── bonus d'économie ────┘
Tref = temps de parcours moyen en flux libre du puzzle
Gridlock ou réseau incomplet ⇒ 0
```

| Étoiles | Condition |
|---|---|
| ★ | Toutes les OD reliées, pas de gridlock, D ≥ 80 % |
| ★★ | D ≥ 95 % et R ≤ R_ref |
| ★★★ | D ≥ 98 % et R ≤ 0,75 × R_ref |

### 7.3 Progression et rétention

- Série de jours joués, historique des scores, statistiques personnelles (stockage local en v1).
- **Essais du jour** : liste des soumissions (score, étoiles, coût). Un clic recharge le tracé de l'essai. Le meilleur est mis en avant.
- **Partage** à la Wordle, à partir du meilleur essai :
  ```
  Junxions #42 ★★☆  (jeudi · 4/5)
  🚗 97%  ⏱ +14s  💰 82%  🔁 3 essais
  junxions.app/#42
  ```
- **Code de tracé** : le tracé est compressé dans l'URL (lz-string) pour être revu ou réutilisé. Il n'est révélé qu'aux joueurs qui ont déjà joué le puzzle, pour éviter de divulgâcher.

---

## 8. Modes de jeu

| Mode | Version | Description |
|---|---|---|
| **Tutoriel** | v1 | 8 à 10 niveaux faits main : tracer, voies, priorité, feux, giratoire, ponts, rampes, échangeur |
| **Puzzle du jour** | v1 | Le cœur du jeu |
| **Archives** | v1 | Rejouer les puzzles passés (sans classement) |
| **Bac à sable** | v1.1 | Graine libre et réglages de difficulté |
| **Classement** | v2 | Classement mondial et entre amis du puzzle du jour, sur le meilleur score de chaque joueur (§11) |
| **Défis** | v2+ | Variantes : budget minimal, pas de feux, un seul niveau… |
| *Idées futures* | — | Tramways et bus (voies réservées, priorité aux feux), piétons aux passages (qui réduisent la capacité des carrefours), poids lourds en convoi |

---

## 9. UX / UI

### 9.1 Écrans

1. **Accueil** : bouton « Puzzle du jour », numéro et lieu-dit, biome, difficulté, série en cours ; accès au tutoriel, aux archives et aux réglages.
2. **Jeu** : la carte occupe tout l'écran et l'interface est **minimale**. Seuls trois éléments sont permanents :
   - en haut à gauche, le titre sur une ligne (`N° 42 · lieu-dit`) ;
   - en haut à droite, un bouton rond de lecture ;
   - en bas, la **barre d'outils** à onglets (Routes, Carrefours, Signalisation), avec les modes de tracé, les cartes d'outils et leur coût, et le sélecteur de niveau.
   Le panneau de propriétés s'ouvre à la sélection d'un élément. **Il n'y a pas de statistiques ni de jauges en direct pour l'instant** : leur contenu et leur emplacement seront décidés plus tard, au plus tôt en M2. L'emplacement du bouton **Soumettre** et des boutons annuler/rétablir reste à maquetter.
3. **Résultat** : score, étoiles, indicateurs comparés aux seuils, graphique de débit dans le temps, liste des essais, boutons Partager et Revoir.
4. **Réglages** : langue, palette daltonienne, ambiance (forcer jour, heure dorée ou nuit), inclinaison de la caméra, réduction des animations, sons, raccourcis.
5. **Mobile** : tableau des scores seulement (résultat du jour et partage ; classement en v2).

### 9.2 Direction artistique

**En résumé : une carte routière vivante.** Un territoire réaliste et épuré, vu de dessus avec un léger relief, et une interface tirée de la **signalétique routière française**. Le guide complet est dans [docs/ux/direction-artistique.md](ux/direction-artistique.md), et la maquette interactive (biomes et ambiances) dans [docs/ux/maquette-da.html](ux/maquette-da.html).

- **Une seule vue**, la ville : on construit et on simule dans le même monde. Caméra orthographique inclinable de 0 à 25° ([ADR 0001](decisions/0001-rendu-3d.md)).
- **3D légère et modèles 3D low-poly** : bâtiments, arbres, animaux, véhicules, ponts. Ils sont générés par le code et instanciés, sans fichier de modèle. Le rendu est en aplats, avec de la lumière et des ombres douces, sans texture photo. La maquette v3, en Three.js, est représentative du rendu visé.
- **4 biomes en v1** : bocage normand, faubourg, garrigue provençale, montagne en hiver. D'autres suivront.
- **3 ambiances** : jour, heure dorée, nuit (lampadaires et phares).
- **Toute la carte est constructible**, sans zone ni cadre (§4.1). Les routes de décor, les rails et le télésiège ont leur propre petit trafic, qui n'entre pas dans le jeu.
- **Une interface minimale en verre clair** :
  - Manrope ;
  - jaune `#FFC629` pour l'outil actif et l'action principale ;
  - un titre sobre, un bouton de lecture et une barre d'outils inspirée de Highway & Co.
  L'identité vient de la **signalétique routière française** posée sur la carte : panneaux directionnels (vert N, blanc D, bleu A) à l'entrée de chaque branche, et marquage jaune provisoire pour les routes en cours de tracé.
- Les **marquages au sol sont générés automatiquement** à partir du réseau : rives, axes, cédez-le-passage, zébras, flèches, passages piétons.
- **Hors périmètre v1** (vus dans les références, idées pour plus tard) : tramways, bus, piétons.

### 9.3 Retour visuel de la simulation

- **Carte de congestion** : chaque voie colorée selon vitesse réelle ÷ vitesse maximale (vert → orange → rouge), avec une palette adaptée aux daltoniens.
- **Files** : longueur affichée aux entrées, et une alerte quand la file virtuelle grandit.
- **Points chauds** : pulsation sur les nœuds où l'attente est la plus forte.
- **Flux OD** : au survol d'une branche, les itinéraires empruntés depuis cette branche s'affichent.
- **Erreurs de construction** : soulignées en rouge avec une infobulle (« Rampe trop courte : 52 m / 75 m »).

### 9.4 Accessibilité

Palette daltonienne, contrastes AA, tous les outils accessibles au clavier, taille de l'interface réglable, aucune information portée par la seule couleur (motifs ou icônes en plus).

---

## 10. Architecture technique

### 10.1 Stack

| Couche | Choix | Raison |
|---|---|---|
| Langage | **TypeScript** (strict) | Un seul langage du client au serveur, et le moteur est partagé |
| Monorepo | **pnpm workspaces** | `core` est partagé par le web, les scripts de CI et le futur serveur |
| Build | **Vite** | Rapide, gère les workers nativement, plugin PWA |
| Rendu | **Three.js** (WebGL2), caméra orthographique inclinable, géométrie procédurale instanciée | Lumière, ombres, ambiances, ponts lisibles ; voir l'[ADR 0001](decisions/0001-rendu-3d.md) |
| UI (HUD, menus) | **Preact + @preact/signals**, police **Manrope** embarquée (@fontsource) | Léger, réactif, et fonctionne hors ligne |
| Worker | `postMessage` typé (ou Comlink) | Simulation et génération hors du thread principal |
| Tests | **Vitest**, **fast-check** (tests de propriétés), **Playwright** (bout en bout) | |
| Qualité | ESLint + Prettier, TS strict, CI GitHub Actions | |
| Code et hébergement v1 | **GitHub** (dépôt, Actions) et **GitHub Pages** (statique) | Le PO a déjà un compte ; gratuit, et aucun serveur n'est nécessaire en v1 |

### 10.2 Structure du dépôt

```
junxions-game/
├─ packages/
│  └─ core/                  # 100 % pur, sans DOM, sans dépendances, déterministe
│     ├─ src/math/           # vec2, bézier, prng (sfc32), hash
│     ├─ src/model/          # types Puzzle, Layout, Network
│     ├─ src/network/        # compilation tracé → graphe de voies, conflits, validation géométrique
│     ├─ src/sim/            # IDM, priorités, feux, apparitions, routage, métriques
│     ├─ src/gen/            # archétypes, générateur, solveurs de référence, calibrage
│     ├─ src/gen/decor/      # biome, noms de lieux, parcelles, villages, décor : parcelles, villages, routes de décor (déterministe)
│     ├─ src/score/          # formule, étoiles
│     └─ src/serialize/      # encodage des tracés (URL), versionnage
├─ apps/
│  └─ web/
│     ├─ src/render/         # scène Three.js, routes extrudées, décor instancié, ambiances, interpolation
│     ├─ src/editor/         # outils, aimantation, annuler/rétablir, sélection
│     ├─ src/ui/             # composants Preact (HUD, menus, résultats)
│     ├─ src/worker/         # point d'entrée du worker (sim + gen)
│     └─ src/i18n/
├─ tools/                    # scripts : valider-365-jours, bancs de perf, rejouer
├─ docs/                     # ce cahier, ADR (docs/decisions), notes de design
└─ .claude/agents/           # l'équipe
```

### 10.3 Modèle de données (extrait)

```ts
type Level = -1 | 0 | 1 | 2;
interface Point { x: number; y: number }       // entiers, en décimètres

interface Puzzle {
  id: string; number: number; date: string; generatorVersion: string; seed: number;
  size: { w: number; h: number };
  obstacles: Obstacle[];
  branches: Branch[];               // A, B, C…
  demand: { from: string; to: string; vehPerHour: number }[];
  budget: number;
  thresholds: { r1: number; r2: number; r3: number; refDelay: number; tRef: number };
  difficulty: 1 | 2 | 3 | 4 | 5;
  // habillage (sans effet sur la simulation)
  biome: 'bocage' | 'faubourg' | 'garrigue' | 'montagne';
  ambiance: 'jour' | 'heure-doree' | 'nuit';
  placeName: string;                // « Carrefour de la Croix-Blanche »
  branchSigns: { branch: string; destination: string; road: string; roadClass: 'A' | 'N' | 'D' }[];
}

interface Layout {                  // ce que le joueur construit (et que l'on sérialise)
  formatVersion: number;
  nodes: { id: number; at: Point; level: Level; control: Control }[];
  segments: {
    id: number; a: number; b: number;        // ids de nœuds
    ctrl?: [Point] | [Point, Point];         // points de contrôle Bézier (quadratique ou cubique)
    roadType: RoadType;                      // locale, nationale, voie rapide, sens unique 1–3 voies…
    reversed?: boolean;                      // sens unique : de b vers a
  }[];
  signals?: SignalPlan[];
  laneConnections?: LaneConnectionOverride[]; // modifications de l'outil voie par voie
}
```

Les points d'ancrage sont **entiers, en décimètres** : la liberté de tracé est totale pour le joueur, mais un tracé reste exactement reproductible. Toute la géométrie dérivée en découle de façon déterministe.

### 10.4 Règles de déterminisme (non négociables dans `core`)

1. **Interdits** dans `packages/core` : `Math.random`, `Date`, `performance.now`, `Math.sin/cos/tan/atan2/exp/log/pow`, ainsi que toute fonction transcendante, dont le dernier bit varie d'un moteur JS à l'autre. Seules `+ − × ÷`, `Math.sqrt`, `Math.abs/min/max/floor/round` sont garanties identiques (IEEE-754). Une règle ESLint `no-restricted-properties` l'impose.
2. Courbes en **Bézier polynomiales** (quadratiques ou cubiques) plutôt qu'en arcs de cercle. La longueur d'arc s'obtient par un échantillonnage à pas fixe et `sqrt`.
3. Les itérations se font dans un **ordre stable** : tableaux triés par identifiant, jamais l'ordre d'insertion d'un `Map` ou `Set` après suppression.
4. Pas de temps fixe ; aucune dépendance à la fréquence d'affichage.
5. **Rejeux de référence** (golden replays) en CI : une dizaine de couples (puzzle, tracé) dont le score et le hash de l'état final sont figés. Toute variation fait échouer la CI.
6. Test multi-moteurs : la même suite de rejeux tourne sous Node, Chromium, Firefox et WebKit (Playwright).

### 10.5 Exigences non fonctionnelles

| Exigence | Cible |
|---|---|
| Affichage | 60 i/s avec 500 véhicules et ~3 000 éléments de décor sur un portable milieu de gamme |
| Simulation officielle | < 2 s (6 min simulées) |
| Génération du puzzle du jour | < 3 s, validation comprise |
| Premier chargement | < 1,5 Mo compressé, interactif en < 3 s en 4G |
| Hors ligne | PWA ; le puzzle du jour est jouable sans réseau |
| Sauvegarde | Tracé en cours sauvegardé automatiquement (localStorage / IndexedDB) |
| Confidentialité | Aucun traceur tiers ; mesure d'audience anonyme (Plausible ou équivalent), éventuellement |

---

## 11. Back-end (phase v2 — classement)

- **API** :
  - `POST /submit {puzzleId, layout}` : le serveur **re-simule** le tracé avec `core` et enregistre le score calculé par le serveur. C'est l'anti-triche, rendue possible par le déterminisme.
  - `GET /leaderboard/:puzzleId`
  - `GET /stats/:puzzleId` : distribution des scores, pour l'écran de résultat (« meilleur que 73 % des joueurs »).
- **Identité** : compte anonyme (UUID local), puis pseudo facultatif ; connexion magique par e-mail en v2+.
- **Hébergement** (à trancher par ADR) :
  - option 1 : Cloudflare Workers (offre payante, pour le temps CPU) + D1 ;
  - option 2 : petit serveur Node (Fastify) + SQLite/Postgres sur Fly.io ou Railway.
- Les soumissions sont illimitées, avec une limitation de débit (par exemple 1 toutes les 10 s et 300 par jour et par joueur). Seul le **meilleur score** de chaque joueur pour un puzzle figure au classement. Le nombre d'essais est enregistré et affiché à titre d'information.

---

## 12. Audio (v1.1)

Une ambiance sonore **par biome** : oiseaux et vaches dans le bocage, rumeur de ville et métro dans le faubourg, **cigales** dans la garrigue, vent et neige feutrée en montagne. La nuit, l'ambiance est plus calme. S'y ajoutent des sons d'interface pour la pose, la suppression et la validation, un petit jingle au résultat et des klaxons rares en cas de bouchon. Tout peut être coupé.

---

## 13. L'équipe

L'équipe associe le PO (toi) et des **agents spécialisés Claude Code** définis dans `.claude/agents/`. Claude, dans la session principale, joue le rôle de **lead technique et coordinateur** : il découpe le travail, délègue à l'agent compétent, intègre et te rend compte.

| Rôle | Qui | Responsabilités | Dossiers possédés |
|---|---|---|---|
| **Product Owner** | Toi | Vision, priorités, arbitrages, validation des jalons, playtests | — |
| **Lead tech / coordinateur** | Claude (session principale) | Architecture, découpage, intégration, revues, ADR | `docs/decisions/`, config du dépôt |
| **Game designer** | `game-designer` | Mécaniques, équilibrage, formule de score, niveaux du tutoriel, courbe de difficulté | `docs/design/`, `packages/core/src/score/` (formule) |
| **Ingénieur simulation** | `sim-engineer` | Graphe de voies, IDM, priorités, feux, routage, déterminisme, performance de la simulation | `packages/core/src/{math,model,network,sim}/` |
| **Ingénieur génération procédurale** | `procgen-engineer` | Graine, archétypes, solveurs de référence, calibrage, script de validation sur 365 jours | `packages/core/src/gen/`, `tools/` |
| **Développeur front & rendu** | `frontend-engineer` | Rendu Three.js, biomes et ambiances, éditeur, interactions, worker, HUD, PWA, i18n | `apps/web/` |
| **Designer UX/UI** | `ux-designer` | Parcours, maquettes, retour visuel, accessibilité, onboarding, partage | `docs/ux/`, revue de `apps/web/src/ui/` |
| **QA et performance** | `qa-engineer` | Stratégie de test, rejeux de référence, tests multi-moteurs, bancs de perf, revue avant fusion | `**/*.test.ts`, `tools/bench/`, `e2e/` |
| **Vitrine et hygiène du dépôt** | `repo-curator` | README, captures et visuels, changelog ; vérification avant chaque commit qu'aucun secret ni donnée personnelle n'est publié (dépôt public) | `README.md`, `docs/images/`, `CHANGELOG.md`, `.gitignore` |
| **Back-end / devops** (v2) | `backend-engineer` | CI/CD, hébergement, API de soumission, anti-triche, classement | `apps/api/`, `.github/workflows/` |

### 13.1 RACI des grandes décisions

| Décision | PO | Lead | Design | Sim | ProcGen | Front | UX | QA |
|---|---|---|---|---|---|---|---|---|
| Règles et formule de score | **A** | C | **R** | C | C | I | C | I |
| Modèle de simulation | I | **A** | C | **R** | C | I | I | C |
| Génération et difficulté | **A** | C | **R** | C | **R** | I | I | C |
| Interface et contrôles | **A** | C | C | I | I | **R** | **R** | C |
| Stack et architecture | C | **A/R** | I | C | C | C | I | C |
| Mise en production | **A** | **R** | I | I | I | C | I | **R** |

*R = réalise, A = décide/valide, C = consulté, I = informé*

### 13.2 Façon de travailler ensemble

1. **Tu exprimes un besoin** (ou on reprend la roadmap) → le lead le découpe en tâches avec des critères d'acceptation.
2. **Conception d'abord** quand c'est nécessaire : note de design (game designer / UX) ou ADR (lead) dans `docs/`, validée par toi si elle touche au jeu.
3. **Réalisation** par l'agent concerné, en petits incréments testés.
4. **Revue** par `qa-engineer` : tests, déterminisme, performance.
5. **Démo** : je lance le jeu, tu testes, tu valides ou tu demandes des ajustements.
6. Git : branche par fonctionnalité, messages *Conventional Commits*, `main` toujours jouable.

---

## 14. Roadmap

Les jalons sont livrés dans l'ordre. Chacun se termine par une démo jouable et ta validation.

### M0 — Fondations
- Dépôt GitHub, monorepo pnpm, Vite, TS strict, ESLint (règles de déterminisme), Vitest, CI GitHub Actions, déploiement sur GitHub Pages.
- `core/math` : vec2, Bézier, sfc32, hash.
- **Fini quand :** `pnpm dev` affiche un sol vide avec la caméra orthographique Three.js et la police Manrope ; `pnpm test` passe en CI ; la page est en ligne sur GitHub Pages.

### M0.5 — Prototype de l'outil de tracé
- Page de prototype jetable, sans véhicules : tracé libre (droit, courbe simple, courbe continue) depuis n'importe quel point d'une route, aimantation, types de route, forme des carrefours, garde-fous, bulldozer, plots de chantier.
- **Fini quand :** le PO a testé l'outil et validé la sensation de construction ; une décision d'architecture fixe le noyau géométrique (courbes, décalages, carrefours) à reprendre dans `core`.

### M1 — Prototype « des voitures qui roulent »
- Éditeur : l'outil de tracé validé en M0.5, au sol, nœuds automatiques, plots de chantier.
- Trafic continu pendant la construction (option C de la note 0001), à évaluer avec le PO.
- Compilation en graphe de voies, IDM, apparitions sur 2 branches, routage simple.
- Simulation dans un worker, rendu interpolé.
- **Fini quand :** sur une carte fixe à 3 branches, je trace un T et les voitures vont de A à B et C sans collision, à 60 i/s.

### M2 — Les règles du jeu
- Priorité à droite, cédez-le-passage, stop, feux (plan automatique), réservation des conflits, détection d'interblocage.
- Voies multiples, affectation des voies, sens unique, préfabriqué giratoire.
- Niveaux, rampes, contraintes géométriques, coûts et budget.
- Indicateurs et formule de score, carte de congestion.
- **Fini quand :** 3 puzzles faits main sont jouables du début à la fin avec score et étoiles ; les rejeux de référence sont stables sous Node et Chromium.

### M3 — Puzzle du jour
- Générateur (3 premiers archétypes), solveurs de référence, calibrage, versionnage.
- Habillage : biomes **bocage** et **faubourg**, ambiance jour, noms de lieux, panneaux directionnels, décor et routes de décor.
- Script de validation sur 365 jours en CI.
- Écran d'accueil et de résultat, historique des essais du jour, partage, série, sauvegarde locale, archives.
- **Fini quand :** chaque jour un nouveau puzzle valide apparaît, identique sur deux machines différentes.

### M4 — Finition v1 (lancement)
- Tutoriel (8 à 10 niveaux), i18n FR/EN, accessibilité, PWA hors ligne.
- Biomes **garrigue** et **montagne**, ambiances **heure dorée** et **nuit**, page mobile du tableau des scores.
- Archétypes restants, équilibrage par playtests.
- Tests multi-moteurs (Firefox, WebKit), bancs de perf validés, déploiement.
- **Fini quand :** les exigences du §10.5 sont tenues et 5 testeurs ont joué une semaine.

### M5 — v1.1
Poids lourds, changement de voie (MOBIL), préfabriqués d'échangeur, éditeur de plans de feux, bac à sable, audio par biome, saisons et pluie, nouveaux biomes.

### M6 — v2 : classement
API de soumission avec re-simulation, classements, statistiques comparatives, pseudos.

---

## 15. Qualité et tests

| Niveau | Contenu | Outil |
|---|---|---|
| Unitaire | Mathématiques, Bézier, PRNG, IDM, compilation du réseau, conflits, score | Vitest |
| Propriétés | « Aucune collision », « véhicules conservés (entrés = sortis + présents) », « même entrée ⇒ même hash », « tout puzzle généré est soluble » | fast-check |
| Rejeux de référence | Couples (puzzle, tracé) dont le score et le hash d'état sont figés | Vitest + Playwright (multi-moteurs) |
| Génération | 365 jours générés et validés à chaque changement de `core` | script `tools/validate-days` |
| Performance | Temps de la simulation officielle, i/s avec 500 véhicules, temps de génération | `tools/bench`, seuils en CI |
| Bout en bout | Parcours : ouvrir, tracer, tester, soumettre, partager | Playwright |
| Playtests | Sessions guidées avec un questionnaire (compréhension, difficulté, plaisir) | Manuel, synthèse dans `docs/playtests/` |

**Définition de « fini » d'une fonctionnalité :** les critères d'acceptation sont remplis, les tests sont écrits et passent, il n'y a ni régression de déterminisme ni de performance, les textes sont traduits (FR/EN), et le changement a été montré au PO.

---

## 16. Risques

| Risque | Impact | Parade |
|---|---|---|
| Non-déterminisme entre navigateurs | Classement faussé | Règles du §10.4, lint, rejeux multi-moteurs dès M2 |
| Simulation trop lente pour les gros échangeurs | Jeu peu fluide | Worker, structures compactes (TypedArrays), bancs de perf dès M1 |
| Éditeur difficile à prendre en main | Abandon | Aimantation généreuse, préfabriqués, tutoriel, playtests tôt (M2) |
| Puzzles générés insolubles ou triviaux | Lassitude | Solveurs de référence, calibrage, validation 365 jours, `overrides.json` |
| Comportements jugés « absurdes » (interblocages) | Frustration | Règles d'interblocage, visualisation des conflits, tests de propriétés |
| Dérive du périmètre | Rien n'est livré | Roadmap à jalons, v1 volontairement réduite, arbitrages du PO |
| Rendu 3D trop coûteux à produire ou à faire tourner | Retard, saccades | Tout est procédural (pas d'assets), instanciation, banc de perf du rendu dès M1, biomes livrés deux par deux |
| Décor qui gêne la lecture du trafic | Frustration | Cœur de carte dégagé, décor estompé au-dessus des routes en construction, revue UX de chaque biome |

---

## 17. Décisions et questions ouvertes

### 17.1 Décisions du PO (3 décembre 2026)

| # | Sujet | Décision |
|---|---|---|
| 1 | Nom | **Junxions** |
| 2 | Soumissions | **Illimitées** ; le meilleur score du jour est retenu et le nombre d'essais est affiché (§3, §7.3, §11) |
| 3 | Classement | **En v2** (jalon M6) |
| 4 | Direction artistique (v2) | **Une seule vue (ville)**, vue de dessus ou 3D légèrement inclinée, épurée et originale ; **police Manrope** ; **plusieurs biomes et ambiances** ; routes de décor animées (§9.2) |
| 5 | Date du puzzle | **Date locale** du joueur, comme Wordle ; à revoir avant M6 |
| 6 | Plateformes | **Ordinateur uniquement** pour jouer ; sur mobile, **tableau des scores** seulement |
| 7 | Hébergement | **GitHub** et GitHub Pages |

### 17.1 bis Décisions du PO (4 décembre 2026)

| # | Sujet | Décision |
|---|---|---|
| 8 | Zone de chantier | **Supprimée** : toute la carte est constructible (§4.1) |
| 9 | Interface | **Minimale** : un titre sobre (sans borne ni cartouche), un bouton de lecture et une barre d'outils à la manière de Highway & Co. **Pas de statistiques ni de jauges en direct** pour l'instant (§9.1) |
| 10 | Rendu | **3D légère avec des modèles 3D** low-poly générés par le code ; les panneaux directionnels des branches sont conservés (§9.2) |
| 11 | Dépôt | https://github.com/DSGJohnSon/junxions-perso, **public**. Mentionner Claude est autorisé. Rien de sensible ne doit être commité, sous la responsabilité de l'agent `repo-curator` (§13) |
| 12 | Licence | **MIT** |
| 13 | Construction | Décisions de la [note de design 0001](design/0001-construction.md) : trafic continu à essayer en M1, tracé libre à la Cities: Skylines 2, outil voie par voie, priorité à droite par défaut, pas de carrefour à niveau sur voie rapide, rampes arcade, bulldozer, plots de chantier, terrain plat, cartes de taille variable (§3, §4, §5.4) |

Décisions du lead technique qui en découlent (§4.1), et que le PO peut revoir :
- la végétation et les parcelles sont dégagées automatiquement sous les routes ;
- les routes de décor sont des obstacles à franchir en dénivelé et ne sont jamais raccordables.

### 17.2 Questions encore ouvertes

1. **Statistiques en jeu** : que montrer pendant la simulation, et où ? À trancher au jalon M2.
2. **Emplacement de « Soumettre »** et des boutons annuler/rétablir dans l'interface minimale.
