# Junxions — instructions projet

Jeu de puzzle quotidien dans le navigateur : le joueur construit une jonction routière (carrefour, giratoire, feux, échangeur à plusieurs niveaux) pour écouler un trafic simulé. Un nouveau puzzle généré par graine chaque jour.

**Spécification de référence : [docs/CAHIER_DES_CHARGES.md](docs/CAHIER_DES_CHARGES.md).** Elle fait foi ; toute divergence est soit corrigée, soit proposée comme modification du cahier.

## Organisation
- Le PO est l'utilisateur. Claude (session principale) est lead technique et coordinateur : il découpe le travail, délègue aux agents de `.claude/agents/`, intègre, et fait une démo à chaque jalon.
- Agents : `game-designer`, `sim-engineer`, `procgen-engineer`, `frontend-engineer`, `ux-designer`, `qa-engineer`, `repo-curator` (vitrine et hygiène du dépôt public), `backend-engineer` (v2). Les rôles et la RACI sont au §13 du cahier.
- Les décisions d'architecture sont consignées sous forme d'ADR dans `docs/decisions/NNNN-titre.md`.

## Dépôt public
- Dépôt : https://github.com/DSGJohnSon/junxions-perso (**public**).
- Avant chaque commit ou push : vérifier qu'aucun secret, `.env`, clé, donnée personnelle ou chemin local (`C:\Users\…`) n'est inclus ; l'agent `repo-curator` en est responsable.
- Mentionner le travail de Claude est autorisé. Le README et les images (`docs/images/`) doivent rester soignés et à jour à chaque jalon.

## Langues
- Documentation, notes de design et échanges avec le PO : **français**.
- Code, identifiants, commentaires et messages de commit : **anglais**.

## Règles techniques clés
- Monorepo pnpm : `packages/core` (logique pure, déterministe, sans DOM ni dépendances) et `apps/web` (Vite, Three.js en caméra orthographique, Preact, police Manrope embarquée). Voir l'ADR `docs/decisions/0001-rendu-3d.md`.
- Direction artistique : `docs/ux/direction-artistique.md` et la maquette `docs/ux/maquette-da.html`. Pas de style d'interface générique : l'identité vient de la signalétique routière française.
- Hébergement : GitHub et GitHub Pages. Jeu sur ordinateur uniquement ; sur mobile, tableau des scores seulement.
- **Déterminisme dans `packages/core`** : `Math.random`, `Date`, `performance.now` et toutes les fonctions transcendantes (`sin`, `cos`, `atan2`, `exp`, `log`, `pow`…) sont interdits. Courbes en Bézier quadratiques, pas de temps fixe de 0,05 s, ordre d'itération stable. Voir le §10.4.
- Ne jamais mettre à jour un rejeu de référence sans l'expliquer et sans l'accord du lead.
- Les versions du générateur publiées sont figées : une évolution crée une nouvelle version avec une date d'effet.

## Commandes
*(à compléter au jalon M0)*
