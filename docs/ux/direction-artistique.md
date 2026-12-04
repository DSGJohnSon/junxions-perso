# Junxions — Direction artistique

> Version 0.3 — 4 décembre 2026. Remplace la v0.2 : plus de zone de chantier, interface minimale, modèles 3D confirmés.
> Maquette : [maquette-da.html](maquette-da.html), en 3D avec Three.js, à ouvrir dans un navigateur. On y choisit le biome, l'ambiance et l'inclinaison en haut de la page. Elle est **représentative du rendu visé** pour le jeu.

## 1. L'idée

**Une carte routière vivante.** On joue au-dessus d'un petit morceau de territoire réaliste mais épuré, vu de dessus avec un léger relief 3D. Le décor raconte un lieu : un bocage, un faubourg, une garrigue ou une vallée enneigée.

**L'interface s'efface devant la carte.** Il n'y a que trois éléments à l'écran : le titre du puzzle, le bouton de lecture et la barre d'outils. L'identité ne vient pas d'un habillage d'interface. Elle vient du monde lui-même, et surtout de **la signalétique routière française** posée sur la carte :

- les **branches** sont de vrais panneaux de direction : la couleur indique le type de route, le cartouche son numéro, et le nom la destination ;
- les routes en cours de tracé portent un **marquage jaune provisoire**, comme sur un vrai chantier ;
- le **jaune `#FFC629`** est la seule couleur d'accent de l'interface. Il sert à l'outil actif et à l'action principale.

## 2. Références et ce qu'on en retient

| Référence | On garde | On ne reprend pas |
|---|---|---|
| Vues aériennes de carrefours (images 1–4) | Les vrais marquages (pointillés, zébras, cédez-le-passage, passages piétons) et l'asphalte sombre et propre | La 3D photoréaliste, le mobilier urbain détaillé |
| Mini Metro | La sobriété, une couleur par flux, la lisibilité avant tout | Le fond uni sans décor |
| Highway & Co (captures du PO) | La vue de dessus légèrement inclinée, le relief doux, les ombres longues, les haies, les champs rayés, les rivières, les villages et les routes de décor. Côté interface : **une barre d'outils en bas, à onglets, avec des cartes d'outils légères** | Leur identité visuelle : pas de panneaux crème, pas de jauges à cadran, pas d'étiquettes de villes de ce style |

## 3. Vue et rendu

- **Vue de dessus en 3D légère.** La caméra est orthographique, inclinée de 0 à 25° (15° par défaut), et le joueur peut la redresser complètement. On voit les façades sud et les volumes, sans rien perdre en lisibilité.
- **Une seule vue : la ville.** On construit et on simule dans le même monde, sans vue Plan.
- **Le sol est une texture plate** générée par le code : parcelles, eau, routes et marquages, cuits une fois par puzzle.
- **Tout ce qui a du volume est un modèle 3D low-poly** : bâtiments, arbres, haies, vaches, véhicules, train, ponts, viaducs, télésiège, fontaine. Ces modèles sont **générés par le code** et instanciés ; il n'y a aucun fichier de modèle fait à la main. Le décor dépend de la graine du puzzle, donc tous les joueurs voient le même village.
- **Aplats et ombres.** Les matériaux sont mats, en couleurs unies, sans texture photo. Le volume vient de la lumière : une lumière directionnelle avec des **ombres portées douces**, dont la direction et la longueur dépendent de l'ambiance, et une lumière d'ambiance ciel/sol.
- **Animation fluide** : tout ce qui bouge est mis à jour à chaque image. Dans le jeu, les véhicules sont interpolés entre deux pas de simulation.
- Moteur : voir l'ADR [0001-rendu-3d.md](../decisions/0001-rendu-3d.md).

## 4. Biomes

Chaque puzzle se déroule dans un biome. Le biome change la palette, le décor, les noms de lieux, la décoration du centre des giratoires et l'ambiance sonore. **Il ne change jamais les règles.** Seuls les obstacles (rivière, lac, voie ferrée, bâtiments, routes de décor) ont un effet sur le jeu.

### v1 (4 biomes, présents dans la maquette)

| Biome | Ce qui le rend reconnaissable | Palette |
|---|---|---|
| **Bocage normand** | Champs en mosaïque bordés de **haies**, vergers, **vaches**, hameaux aux toits d'ardoise avec clocher, tracteur sur un chemin de terre, rivière à petit pont | Verts tendres, blé `#DCC57A`, labours `#B18F67`, ardoise `#5F6974` |
| **Faubourg** | **Îlots à cour intérieure**, toits de zinc et de tuile, **métro aérien sur viaduc**, canal à quais de pierre, place dégagée avec halles conservées, **fontaine** au centre du giratoire | Bitume `#5A5F65`, trottoirs `#D3CCBF`, zinc `#9AA6B0`, tuile `#B9705A` |
| **Garrigue provençale** | Rangs de **lavande** et de **vigne**, oliveraies, **pins parasols**, **murets de pierre sèche**, mas aux tuiles orangées avec **piscine**, chemins blancs, giratoire planté d'un olivier | Ocre `#D2BE8B`, lavande `#8C79C4`, tuile `#C9683F`, olivier `#93A57E` |
| **Montagne en hiver** | **Neige**, forêts de sapins, chalets aux toits blancs, **lac gelé**, **télésiège**, train de montagne rouge, sapin illuminé au centre du giratoire | Neige `#ECF1F5`, sapin `#2D5A4B`, bois `#8A5A3B`, glace `#CFE2EA` |

### Après la v1 (idées)

- Littoral breton : dunes, parcs à huîtres, phare, marées.
- Beauce : grandes cultures, **éoliennes** qui tournent, silos.
- Banlieue pavillonnaire : lotissements en raquette, zone commerciale.
- Port industriel : grues, conteneurs, ponts levants.
- Vallée viticole : clos murés, coteaux en terrasses.
- Ville nouvelle : dalles, tours, passerelles.
- Delta et polders : canaux, digues.

### Le choix du biome chaque jour

Le générateur choisit le biome à partir de la graine, mais **en fonction de l'archétype** :

- un nœud autoroutier tombera en Beauce ou en périphérie plutôt que dans un faubourg dense ;
- un petit carrefour à feux tombera plutôt en faubourg ;
- un giratoire de campagne tombera en bocage ou en garrigue.

## 5. Ambiances lumineuses

| Ambiance | Effet | Ombres |
|---|---|---|
| **Jour** | Lumière neutre | Moyennes |
| **Heure dorée** | Teinte chaude, soleil bas | Longues |
| **Nuit** | Monde bleu nuit. **Lampadaires**, phares et feux arrière, sapin illuminé | Très courtes |

Chaque jour, l'ambiance est tirée au sort : environ 70 % jour, 20 % heure dorée et 10 % nuit. Le joueur peut la changer dans les réglages.

En v1.1 s'ajouteront :

- des **saisons** : floraison au printemps, feuilles rousses à l'automne ;
- la **pluie** : routes luisantes, essuie-glaces.

## 6. La carte et le décor

- **Toute la carte est constructible.** Il n'y a ni zone de chantier, ni cadre, ni voile. Le cœur de la carte est simplement plus dégagé (champs, prés, places), et le décor se densifie vers les bords.
- **Ce que devient le décor quand on construit** (règles détaillées au §4.1 du cahier des charges) :
  - la végétation et les parcelles sont dégagées automatiquement sous une route ;
  - les bâtiments, la rivière, la voie ferrée et les routes de décor sont des obstacles, franchis en pont ou en tunnel selon les règles.
- **Routes de décor** : chemins, rues, voies ferrées et télésièges ont leur propre petit trafic (tracteur, train, métro, voitures). Ce trafic ne compte pas dans la simulation, et ces routes ne sont jamais raccordables au réseau du joueur.
- Le décor **ne cache jamais** une route jouable : les arbres et les bâtiments au-dessus d'une route en construction sont estompés.
- **Les clins d'œil** donnent envie de regarder : vaches qui paissent, piscine d'un mas, sapin illuminé, fontaine, train sur le viaduc, télésiège en mouvement.

## 7. Les routes

| Élément | Règle |
|---|---|
| Asphalte | Gris très sombre : `#4B5157` en général, un peu plus clair sous la neige |
| Rives | Ligne blanche continue, en retrait du bord |
| Axe | Pointillés blancs |
| Accotement | Couleur du biome : herbe, trottoir, terre ocre ou neige |
| Giratoire | Cédez-le-passage (ligne pointillée et dents de requin) à chaque entrée. L'îlot central est décoré selon le biome |
| Ponts | Modèle 3D avec garde-corps clairs, piles, et ombre portée sur ce qui passe dessous |
| Tunnels | Entrées en portail sombre. Le tracé souterrain est en pointillés semi-transparents |
| Route en cours de tracé | **Marquage jaune provisoire**, avec le coût affiché sur le tracé. Elle passe au blanc une fois validée |

## 8. Interface

### Principes

- **Minimale.** Rien ne s'affiche en permanence en dehors de trois éléments : le titre, le bouton de lecture et la barre d'outils. Les statistiques et les jauges en direct sont **reportées** ; on décidera plus tard de ce qu'on affiche et où.
- **Verre clair.** Les surfaces sont blanc cassé translucides (`rgba(251,250,247,.9)`) avec un flou d'arrière-plan et une ombre très douce. Elles restent lisibles de jour comme de nuit.
- **Couleurs** :
  - texte `#1D2024` ;
  - texte secondaire `#868B92` ;
  - **jaune `#FFC629`** pour l'outil actif (soulignement) et l'action principale.
  Le reste de la couleur est réservé aux panneaux de direction, aux flux et aux alertes.
- **Typographie : Manrope**, embarquée dans l'application et non chargée depuis un CDN :
  - 800 pour les titres ;
  - 600–700 pour le texte d'interface ;
  - chiffres tabulaires.
- **Formes** :
  - rayon de 14 px pour la barre d'outils ;
  - 8 à 9 px pour le titre et les cartes d'outils ;
  - bouton rond pour la lecture.

### Les trois éléments à l'écran

| Élément | Position | Contenu |
|---|---|---|
| **Titre** | En haut à gauche | Une seule ligne sobre : `N° 42 · Carrefour de la Croix-Blanche`, sans borne ni cartouche |
| **Lecture** | En haut à droite | Un bouton rond pour lancer et mettre en pause la simulation |
| **Barre d'outils** | En bas, au centre | Voir ci-dessous |

La barre d'outils est organisée ainsi :

- **Onglets** : *Routes*, *Carrefours*, *Signalisation*.
- **Modes de tracé** : droit, courbe, sélection, démolir.
- **Cartes d'outils**, chacune avec une petite vignette, un nom et un coût :
  - Locale : 1 ¤/m ;
  - Sens unique : 1 ¤/m ;
  - Bretelle ×2 : 2 ¤/m ;
  - Nationale : 3 ¤/m ;
  - Voie rapide : 5 ¤/m.
- **Sélecteur de niveau**, avec son multiplicateur de coût :
  - −1 : ×3 ;
  - 0 : ×1 ;
  - +1 : ×2 ;
  - +2 : ×3.

L'élément actif est souligné en jaune.

### Sur la carte

| Élément | Description |
|---|---|
| **Panneaux directionnels** | À l'entrée de chaque branche, avec trois couleurs selon la route : **vert** pour une route principale (N), **blanc** pour une route locale (D), **bleu** pour une autoroute (A). Chacun porte une flèche, la destination et le cartouche du numéro (rouge pour N et A, jaune pour D). Le panneau est le seul élément « signature » posé en permanence |
| **Bulles d'alerte** | N'apparaissent que pendant la simulation : « Bouchon · 4 véh. », avec un anneau orange qui pulse sur la carte |

Les autres écrans (soumission, résultat, réglages) restent à maquetter, dans le même esprit : du verre clair, Manrope, du jaune pour l'action et rien de superflu.

### Mobile

Pas de construction sur mobile. On y affiche seulement le **tableau des scores** :

- en v1, le résultat et le partage du joueur ;
- en v2, le classement.

## 9. Accessibilité

- Les couleurs de flux et de congestion ont une variante pour les daltoniens.
- Un flux est toujours identifié aussi par **le nom de sa destination**, jamais par sa seule couleur.
- Les contrastes respectent le niveau AA, et toute l'interface est utilisable au clavier.
- On peut réduire les animations : le décor animé devient alors statique.

## 10. Mouvement

- Une route posée « s'étire » en 150 ms, et son marquage jaune passe au blanc à la validation.
- Les véhicules ne bougent que selon la simulation, avec une interpolation entre deux pas.
- Le décor vit discrètement : train, télésiège, fontaine, tracteur. Il n'y a jamais d'animation au premier plan.
- À l'écran de résultat, les étoiles se remplissent une à une et le score défile.

## 11. À éviter

- Les effets gratuits : néons, reflets, flous de profondeur.
- Une interface chargée : pas de jauges, de compteurs ni de panneaux d'information permanents.
- Un style d'interface générique : l'identité vient du monde et de la signalétique.
- Le décor qui gêne la lecture des routes.
- La couleur vive en dehors des panneaux, des flux, des alertes et du jaune d'action.
