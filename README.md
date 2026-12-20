# RPG Manager

Plugin ChatGPT privé dédié au développement du plugin RPG Manager et du jeu [dasbap/jeux_RPG](https://github.com/dasbap/jeux_RPG).

## Périmètre actuel : Mode CODE

- Architecture, modules, API et services
- Client/serveur, réseau P2P et synchronisation
- Moteur de jeu et systèmes techniques
- Persistance, bases de données et migrations
- Sécurité, performances et corrections de bugs
- Tests, CI, scripts et documentation technique
- Audit de branches, issues et pull requests

La création et la modification du contenu du jeu (PNJ, quêtes, économie, objets, cartes, événements) sont volontairement hors périmètre pour le moment.

## Règles

- Inspecter avant de modifier.
- Travailler sur une branche dédiée, jamais directement sur `main` ou `prod`.
- Ajouter et exécuter les tests pertinents.
- Rapporter les résultats réellement observés.
- Ne pas fusionner sans autorisation.
- Aucun déploiement ni test Vercel : le projet Vercel du jeu est en maintenance.
- Pas de Redis ni d'infrastructure payante sans approbation explicite.

## Dépôts

- Jeu : [dasbap/jeux_RPG](https://github.com/dasbap/jeux_RPG), dépôt local configurable par `JEUX_RPG_ROOT`.
- Plugin : [dasbap/RPG-Manager](https://github.com/dasbap/RPG-Manager), dépôt local configurable par `RPG_MANAGER_ROOT`.

## Serveur MCP

Le serveur MCP distant est implémenté dans [server/](server/README.md). Il cible exclusivement `dasbap/jeux_RPG`, utilise Cloudflare Workers et MCP Streamable HTTP, et protège les accès par OAuth 2.1 avec GitHub comme fournisseur d'identité.

Seul le compte GitHub `dasbap` est autorisé. Les jetons OAuth sont gérés par Cloudflare Workers OAuth Provider et stockés dans Cloudflare KV. Le token GitHub fine-grained utilisé pour les opérations du dépôt reste un secret Cloudflare distinct.

La configuration et les étapes manuelles restantes (création de l'application GitHub OAuth, namespace KV et secrets Cloudflare) sont documentées dans [server/README.md](server/README.md).
