# Note de design 0001 — Construire une jonction

> Statut : **décidée** (voir la section « Décisions » en fin de note) · 4 décembre 2026 · Rédigée par le lead technique
> Concerne : §3 (boucle de jeu), §4 (règles et outils) et §5.7 (simulation) du cahier des charges

La construction est le cœur du jeu. Elle se joue sur six questions. Pour chacune, cette note donne les options, ce qu'elles changent, et ma recommandation. À la fin, un récapitulatif te permet de répondre en une ligne.

---

## Q1. Construire et simuler : séparément ou en même temps ?

C'est la question qui change le plus la sensation de jeu.

| | A. Phases séparées | B. Trafic continu, modification à chaud | C. Trafic continu, redémarrage préchauffé |
|---|---|---|---|
| Principe | On construit à l'arrêt, puis on lance un test (cahier actuel) | Le trafic ne s'arrête jamais. Les voitures présentes continuent sur le réseau modifié (Highway & Co, Mini Motorways) | Le trafic tourne pendant qu'on construit. À chaque modification, la simulation repart de zéro en avance rapide invisible jusqu'au régime établi, puis s'affiche |
| Sensation | Un éditeur, puis un banc d'essai | Un monde vivant, on « répare » en direct | Un monde vivant, avec un effet immédiat de chaque modification |
| Cause et effet | Clair, mais le retour est lent | **Trompeur** : les bouchons d'avant mettent du temps à se résorber, et ce qu'on voit n'est pas ce qui sera noté | **Clair** : ce qu'on voit est exactement ce que la soumission mesurera |
| Difficulté technique | Faible | **Élevée** : il faut faire passer chaque véhicule de l'ancien réseau au nouveau (voitures sur une route supprimée, voies qui changent…) | Moyenne : la simulation doit être rapide (60 s simulées en environ 0,3 s), ce qui est déjà l'objectif du cahier |

```
C. Redémarrage préchauffé
  trafic affiché ───────────┐ modification ┌─ calcul invisible ─┐ ┌── trafic affiché (nouveau réseau)
  (ancien réseau)           ▼              │  0 → 60 s simulées │ ▼
  ══════════════════════════╪══════════════╧════════ ~0,3 s ════╧═╪══════════════════════════
                                              fondu court ────────┘
```

**Recommandation : C.**
- On garde le plaisir d'un monde qui vit en permanence, comme dans Highway & Co.
- Le joueur voit tout de suite l'effet de son geste.
- Ce qu'il voit ne contredit jamais son score.

Pendant qu'on fait glisser une route, le trafic continue sur l'ancien réseau. La bascule se fait au relâchement, avec un fondu court. Le bouton de lecture sert à mettre en pause et à changer la vitesse. *Soumettre* lance toujours la simulation officielle complète, sans affichage.

---

## Q2. Quelle liberté de tracé ?

| | A. Cases | B. Tracé aimanté | C. Libre |
|---|---|---|---|
| Principe | La route occupe des cases, à 90° ou 45° (Mini Motorways) | Les extrémités se posent sur une grille fine de 4 m, les directions s'aimantent (16 directions), les courbes sont douces (cahier actuel) | Points et angles quelconques (Cities: Skylines) |
| Pour | Très simple, très lisible | Giratoires et bretelles crédibles, et des tracés propres sans effort | Liberté totale |
| Contre | Giratoires et bretelles laids, peu de profondeur | Il faut une aimantation bien réglée | Tracés approximatifs, raccords pénibles, et un déterminisme plus fragile |

**Recommandation : B.** Deux détails comptent beaucoup :
- **la continuité automatique** : une route qui part d'une route existante en prolonge la direction, ce qui donne des bretelles qui coulent naturellement ;
- **la touche `Alt`**, maintenue, coupe l'aimantation des angles pour les cas particuliers.

Les points restent sur une grille entière, ce qui garantit le déterminisme.

---

## Q3. Poser des routes ou dessiner des voies ?

- **A. On pose des routes typées**, avec les cartes de la barre d'outils. Les voies et les mouvements possibles aux carrefours sont **déduits automatiquement**. À un carrefour, on peut corriger les flèches de chaque voie.
- **B. On dessine chaque voie une à une.**

**Recommandation : A.** La profondeur vient du choix des types de route et de leur agencement, pas du dessin de chaque voie, qui est fastidieux. Voici la gamme proposée pour la v1 :

| Carte | Profil | Vitesse | Coût |
|---|---|---|---|
| Locale | 1 voie par sens | 50 km/h | 1 ¤/m |
| Sens unique | 1 voie | 50 km/h | 1 ¤/m |
| Bretelle | 1 voie, sens unique, faite pour les échangeurs | 70 km/h | 2 ¤/m |
| Nationale | 2 voies par sens | 90 km/h | 3 ¤/m |
| Voie rapide | 2 voies par sens, avec terre-plein central | 110 km/h | 5 ¤/m |

Pour changer le type d'une route déjà posée, on clique dessus avec une autre carte : elle est élargie ou réduite sur place.

---

## Q4. Comment naissent les carrefours ?

**Création.** Deux routes qui se croisent ou se touchent au même niveau forment **automatiquement** un carrefour (cahier actuel).

**Règle par défaut**, à trancher :
- **a. Priorité à droite partout.** C'est la règle française, mais c'est un mauvais défaut : ça bloque vite et ça punit le débutant.
- **b. Hiérarchie automatique.** La route la plus importante est prioritaire et l'autre reçoit un cédez-le-passage. Entre deux routes de même rang, c'est la priorité à droite.

**Recommandation : b.** L'onglet *Signalisation* permet ensuite de choisir pour chaque carrefour : cédez-le-passage, stop, feux, priorité à droite.

**Préfabriqués (onglet *Carrefours*).**
- **Giratoire** : petit ou grand, à 1 ou 2 voies. On le pose sur un carrefour existant pour le **transformer**, ou à vide. Les branches se raccordent toutes seules.
- **Carrefour à feux** : avec un plan de feux automatique.
- Plus tard, en v1.1 : des échangeurs (losange, trèfle).

**Garde-fous.** Le tracé passe en rouge si :
- l'angle entre deux routes est trop aigu (moins de 30°) ;
- deux carrefours sont trop proches (moins de 16 m) ;
- il y a trop de branches sur un même carrefour (plus de 5).

---

## Q5. Ponts, tunnels et niveaux

**Le problème.** Avec une pente réaliste (8 %), il faut 75 m de rampe par niveau, soit 150 m de chaque côté pour un simple pont. Sur une carte de 384 m, c'est énorme : un seul passage supérieur mangerait presque toute la carte.

| | A. Réaliste | B. Arcade | C. Arcade et franchissement automatique |
|---|---|---|---|
| Rampe par niveau | 75 m (8 %) | 40 m (15 %) | 40 m (15 %) |
| Choix du niveau | Sélecteur de la barre et `PageUp`/`PageDown` | Idem | Idem. En plus, au-dessus d'un obstacle infranchissable (rivière, voie ferrée, route de décor), **le pont se fait tout seul** |

**Recommandation : C.**
- Les rampes restent visibles et doivent tenir dans la carte, ce qui garde l'intérêt du puzzle.
- Le joueur ne se bat pas avec l'outil pour enjamber une rivière.
- Pour une route du joueur, le défaut reste le carrefour. On maintient `Shift` pendant le tracé pour passer au-dessus.
- La longueur exacte des rampes sera réglée en jouant.

```
 niveau +1        ┌──────────── pont ────────────┐
                 ╱                                ╲
 niveau 0  ─────╱  rampe 40 m        rampe 40 m    ╲─────
                         ═══ route existante ═══
```

---

## Q6. Budget et modifications

- **Supprimer rembourse entièrement**, et l'historique d'annulation est illimité. Le budget est une contrainte de la solution, pas une monnaie qu'on dépense au fil du temps. On peut donc expérimenter sans peur.
- **Dépasser le budget** est permis pendant la construction (le compteur passe en rouge), mais on ne peut pas soumettre (cahier actuel).
- **Afficher le budget ?** Tu as demandé une interface sans statistiques en direct, mais le budget restant me semble indispensable au puzzle.

**Recommandation : oui**, et seulement lui : un compteur discret `3 420 / 5 000 ¤` intégré à la barre d'outils. Pendant le tracé, le coût de la route en cours s'affiche sur la route elle-même, comme prévu dans la direction artistique.

---

## Récapitulatif — à toi de trancher

| # | Question | Ma recommandation |
|---|---|---|
| Q1 | Construction et simulation | **C** : trafic continu, redémarrage préchauffé à chaque modification |
| Q2 | Liberté de tracé | **B** : tracé aimanté (grille de 4 m, 16 directions, continuité automatique) |
| Q3 | Routes ou voies | **A** : routes typées (5 cartes), voies déduites, flèches modifiables |
| Q4 | Carrefours | Création automatique. **Hiérarchie** par défaut (la route principale est prioritaire). Giratoire et feux en préfabriqués |
| Q5 | Niveaux | **C** : rampes arcade de 40 m, ponts automatiques sur les obstacles, `Shift` pour passer au-dessus d'une route |
| Q6 | Budget | Remboursement intégral, dépassement autorisé sans soumission, **compteur de budget affiché** |

Tu peux répondre « ok pour tout » ou ajuster point par point. Une fois tes choix faits :
- je mets à jour le cahier des charges (§3, §4.2 à §4.5, §5.7) ;
- je refais une petite maquette interactive de la barre d'outils et du tracé, si tu veux voir avant de coder ;
- M1 commence sur cette base.

## Décisions (4 décembre 2026, après discussion avec le PO)

Les recommandations ci-dessus ont été discutées. Voici ce qui a été retenu. **Cette section fait foi** quand elle diffère du reste de la note.

### Q1. Trafic continu, à confirmer en M1
- On essaie l'option **C** en M1 : le trafic tourne pendant qu'on construit, et chaque modification relance la simulation, préchauffée, sur le nouveau réseau.
- **Réserve du PO** : le fondu enchaîné ne lui plaît pas. Si l'essai ne convainc pas, on revient à l'option **A** : construction à l'arrêt, puis simulation lancée à la main.
- L'architecture est la même dans les deux cas, puisque la simulation repart toujours de zéro. Passer de l'une à l'autre ne coûte donc presque rien.
- **Plots de chantier** :
  - une voie qu'on ne peut pas atteindre depuis une entrée, ou qui ne mène à aucune sortie, est « en chantier ». Le calcul se fait voie par voie, dans chaque sens ;
  - des plots orange et blanc la ferment à son raccordement au réseau en service. Ça signale aussi un sens unique posé à l'envers ;
  - les véhicules ne la prennent jamais, car l'itinéraire est calculé vers une sortie ; les plots rendent visible ce que la simulation sait déjà ;
  - si une destination n'est pas encore atteignable, les véhicules qui y vont ne partent pas, et le panneau de leur branche affiche « pas d'itinéraire ».

### Q2. Un tracé libre, inspiré de Cities: Skylines 2
- **Positions et angles libres.** Les coordonnées sont arrondies en interne au **décimètre**, ce qui préserve le déterminisme. Les courbes sont des **Bézier polynomiales**, quadratiques ou cubiques.
- **Outils** : droit, courbe simple, courbe continue. On peut partir de **n'importe quel point** d'une route existante.
- **Aimantation riche, activée par défaut** :
  - prolongement de la route d'où l'on part ;
  - pas de 15° ;
  - perpendiculaire ;
  - parallèle à distance standard ;
  - accroche aux routes.
  
  `Alt` la coupe. Principe : celui qui ne veut pas passer de temps sur son échangeur n'en passe pas, celui qui veut peaufiner en a les moyens.
- **Rendu** : routes lisses et réalistes, et forme des carrefours générée proprement quel que soit l'angle.
- **Prototype de l'outil de tracé avant M1**, testé par le PO.
- Aucune durée de partie n'est visée : la qualité de l'outil prime.

### Q3. Routes typées et voies au carrefour
- **Double sens** : Locale 1+1, Nationale 2+2, Voie rapide 2×2 à terre-plein central.
- **Sens unique** : 1, 2 ou 3 voies (touches `1` à `3`), en version locale ou rapide. La bretelle est un sens unique à 1 voie. Les deux chaussées d'une autoroute se tracent séparément, grâce à l'aimantation parallèle.
- **Voies au carrefour** :
  - à la création d'un carrefour, l'affectation des voies est **générée automatiquement** ;
  - un **outil de gestion voie par voie**, dès la v1, permet ensuite de modifier les connexions entre voies entrantes et sortantes.

### Q4. Priorité à droite par défaut
- Un carrefour à niveau est en **priorité à droite** par défaut, comme en France. Le joueur change ensuite la signalisation avec l'onglet *Signalisation*.
- **Exceptions** :
  - une **insertion** (convergence) cède le passage par défaut ;
  - une **divergence** n'a pas de règle, puisqu'elle n'a pas de conflit.
- **Carrefour bloqué** : si la priorité à droite fige un carrefour, une alerte invite le joueur à y ajouter de la signalisation.
- **Voies rapides** : elles ne peuvent **jamais** avoir de carrefour à niveau. Il faut un échangeur.
- **Giratoire** : on croise d'abord des routes, puis l'outil *Giratoire* transforme le carrefour. Ça marche dès 3 branches. La transformation coupe ce qui est à l'intérieur du rayon, et l'anneau accepte ensuite de nouveaux raccordements.
- **Garde-fous validés** : angle de moins de 30°, carrefours à moins de 16 m, plus de 5 branches.

### Q5. Niveaux
Option **C** validée :
- rampes arcade d'environ 40 m par niveau, à régler en jouant ;
- pont automatique au-dessus d'une rivière, d'une voie ferrée ou d'une route de décor ;
- `Shift` pour passer au-dessus d'une route du joueur.

### Q6. Budget et démolition
- Supprimer rembourse entièrement. On peut dépasser le budget, mais pas soumettre. Le compteur de budget s'affiche dans la barre d'outils.
- **Bulldozer** :
  - un clic supprime le tronçon entre deux carrefours ;
  - un glisser le long d'une route supprime une portion, et les bouts coupés reçoivent des plots ;
  - `Shift` et un glisser en rectangle suppriment une zone.

### Autres décisions
- **Taille des cartes** : variable selon le puzzle, et plus grande pour les puzzles d'autoroute (768 m et au-delà).
- **Terrain plat**, avec des niveaux de −1 à +2. Pas de relief.

## Prochaines notes de design

- **0002 — Règles aux carrefours** : ce que le joueur règle (priorités, durée des feux, flèches) et ce qui est automatique. Avant M2.
- **0003 — Demande et échec** : flux constant ou heures de pointe, durée d'une simulation, ce qui se passe en cas de blocage total. Avant M2.
- **0004 — Score et informations affichées** : ce qu'on récompense, et quelles statistiques montrer, quand et où. Avant M3.
