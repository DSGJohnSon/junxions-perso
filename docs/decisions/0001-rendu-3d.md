# ADR 0001 — Rendu en 3D légère avec Three.js

- **Statut** : accepté (lead technique), 3 décembre 2026
- **Remplace** : le choix de PixiJS de la v0.1 du cahier des charges

## Contexte

Le PO veut une vue de dessus, ou une **3D légèrement inclinée**, avec un rendu beau et épuré, **plusieurs biomes**, des ambiances lumineuses et un décor riche autour de la zone de jeu. Le jeu a aussi des **niveaux** (tunnel, sol, pont +1, +2), qui doivent rester lisibles.

## Options

| Option | Pour | Contre |
|---|---|---|
| **A. PixiJS (2D)** et un faux relief (façades décalées, ombres dessinées) | Simple, net, léger | Lumière et ombres à simuler à la main pour chaque ambiance ; ponts superposés peu lisibles ; aucune inclinaison réelle de la caméra |
| **B. Three.js, caméra orthographique inclinable** et géométrie procédurale *low-poly* | Vraie lumière (jour, heure dorée, nuit), vraies ombres, ponts et rampes lisibles, inclinaison de 0 à 25°, instanciation pour des milliers d'arbres et de véhicules | Plus de code de rendu ; sélection à la souris par lancer de rayon (simple sur le plan du sol) ; bundle plus lourd (~150 Ko gzip) |
| C. Moteur de jeu complet (Babylon, Godot web) | Beaucoup d'outils | Lourd, et surdimensionné pour un puzzle quotidien |

## Décision

**Option B** : Three.js (WebGL2), caméra **orthographique**, inclinaison de 0 à 25° (15° par défaut), lumière directionnelle avec ombres douces, matériaux en couleurs unies (pas de textures photo).

- **Tous les objets sont générés par du code** : extrusion des routes depuis les courbes de Bézier, bâtiments en boîtes avec toits à deux pans, arbres en formes simples instanciées, véhicules instanciés. Il n'y a pas d'artiste 3D à prévoir.
- Le rendu reste **en dehors de `packages/core`**. Le déterminisme ne concerne que la simulation et la génération. Le décor est généré dans `core/gen/decor` à partir de la graine, de façon déterministe, puis rendu par `apps/web/src/render`.
- L'interface (Preact) reste en HTML/CSS au-dessus du canvas.

## Conséquences

- On remplace PixiJS par Three.js dans le cahier des charges et dans les consignes de l'agent `frontend-engineer`.
- On prévoit un banc de performance du rendu dès M1 : 60 i/s sur un portable milieu de gamme avec 500 véhicules et environ 3 000 éléments de décor.
- La maquette `docs/ux/maquette-da.html` (v3, 4 décembre 2026) est réalisée avec Three.js selon cette décision : sol en texture cuite, modèles low-poly instanciés, ombres douces et caméra orthographique inclinable. Elle valide l'approche et sert de **référence visuelle**. Le jeu en reprendra les techniques, mais pas le code, qui reste un prototype.
