<div align="center">

# Junxions

**Chaque jour, un nouveau carrefour à dessiner.**
Un puzzle quotidien dans le navigateur : relier des routes, faire passer le trafic, rester dans le budget.

![Junxions — bocage normand, en plein jour](docs/images/bocage-day.png)

<sub>Maquette de direction artistique — le jeu final sera rendu en 3D légère avec Three.js.</sub>

</div>

---

## Le concept

Des routes arrivent des bords de la carte. Des véhicules veulent aller de l'une à l'autre. À toi de dessiner la **jonction** qui les fera passer au mieux : carrefour à feux, giratoire, bretelles, ponts, tunnels, échangeur complet… avec un budget limité.

Une **simulation de trafic** montre le résultat véhicule par véhicule. Ton score dépend du débit, du retard moyen et de l'argent économisé. Tu peux soumettre autant de fois que tu veux : c'est ton **meilleur score du jour** qui compte.

Le puzzle est **généré chaque jour à partir de la date**. Tout le monde joue le même, comme Wordle.

## Ce qui le rend unique

- **Une carte routière vivante.** Chaque puzzle se déroule dans un lieu généré : bocage normand, faubourg, garrigue provençale ou montagne en hiver. On y trouve des haies, des vaches, des trains, un télésiège, une fontaine au centre du giratoire…
- **La signalétique française comme interface.** Chaque branche porte un vrai panneau directionnel (vert N, blanc D, bleu A) avec son numéro de route.
- **Trois ambiances lumineuses** : jour, heure dorée, nuit (lampadaires et phares).
- **Une simulation déterministe** : le même tracé donne exactement le même score sur toutes les machines, ce qui rend possible un classement équitable.

<table>
  <tr>
    <td><img src="docs/images/faubourg-day.png" alt="Faubourg, place à réaménager et fontaine"></td>
    <td><img src="docs/images/garrigue-gold.png" alt="Garrigue provençale à l'heure dorée"></td>
  </tr>
  <tr>
    <td align="center"><sub>Faubourg — îlots à cour, métro aérien, fontaine</sub></td>
    <td align="center"><sub>Garrigue — lavande, vignes, oliviers, heure dorée</sub></td>
  </tr>
  <tr>
    <td><img src="docs/images/montagne-night.png" alt="Montagne en hiver, de nuit"></td>
    <td><img src="docs/images/bocage-day-zoom.png" alt="Zoom sur un giratoire du bocage"></td>
  </tr>
  <tr>
    <td align="center"><sub>Montagne en hiver — de nuit, sapin illuminé</sub></td>
    <td align="center"><sub>Gros plan — modèles 3D, ombres, marquages</sub></td>
  </tr>
</table>

## État du projet

🚧 **Phase de conception.** Le cahier des charges et la direction artistique sont écrits ; le développement commence avec le jalon M0.

| Jalon | Contenu | État |
|---|---|---|
| Conception | Cahier des charges, direction artistique, maquette 3D | ✅ |
| M0 | Fondations : monorepo, Three.js, CI, GitHub Pages | ⏳ |
| M1 | Prototype : tracer des routes, des voitures qui roulent | |
| M2 | Règles : priorités, feux, giratoires, ponts, score | |
| M3 | Puzzle du jour : générateur, biomes, partage | |
| M4 | Version 1 : tutoriel, 4 biomes, 3 ambiances, hors ligne | |
| M5–M6 | Poids lourds, échangeurs, classement en ligne | |

## Voir la maquette

Ouvre [`docs/ux/maquette-da.html`](docs/ux/maquette-da.html) dans un navigateur récent. Une connexion est nécessaire, car Three.js et la police Manrope sont chargés depuis un CDN. La barre du haut permet de changer de biome, d'ambiance et d'inclinaison de caméra ; on peut déplacer la carte à la souris et zoomer à la molette.

## Documentation

- [Cahier des charges](docs/CAHIER_DES_CHARGES.md) : règles, simulation, génération procédurale, score, architecture, roadmap
- [Direction artistique](docs/ux/direction-artistique.md) : biomes, ambiances, routes, interface
- [Décisions d'architecture](docs/decisions/) : par exemple [ADR 0001 — rendu 3D](docs/decisions/0001-rendu-3d.md)

## Technique (prévue)

TypeScript · Vite · Three.js (caméra orthographique, géométrie procédurale) · Preact · Web Worker pour la simulation · Vitest et Playwright · GitHub Pages

La logique du jeu (`packages/core`) est **pure et déterministe** : aucune fonction transcendante, pas de `Math.random`, des courbes de Bézier polynomiales et un pas de temps fixe. Le même code tourne dans le navigateur et en CI, et plus tard sur le serveur qui vérifiera les scores.

## Comment il est fait

Junxions est conçu et développé par son auteur avec **[Claude Code](https://claude.com/claude-code)**. L'auteur tient le rôle de *Product Owner*. Claude coordonne une petite équipe d'agents spécialisés : game design, simulation, génération procédurale, front et rendu, UX, QA, et la vitrine du dépôt. Leurs fiches sont dans [`.claude/agents/`](.claude/agents/).

## Licence

Le code est sous [licence MIT](LICENSE).
