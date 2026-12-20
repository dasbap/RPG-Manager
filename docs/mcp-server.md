# Serveur MCP de RPG Manager

Le serveur MCP est développé dans `server/` et destiné à Cloudflare Workers. Il expose les outils GitHub du dépôt `dasbap/jeux_RPG` via le transport MCP Streamable HTTP sur `/mcp`.

## Architecture

- Runtime : Cloudflare Workers.
- Transport : MCP Streamable HTTP stateless.
- SDK : `@modelcontextprotocol/server` et `agents/mcp/server`.
- Authentification : bearer token dédié au serveur.
- Accès GitHub : token fine-grained stocké comme secret Worker.
- Dépôt cible fixe : `dasbap/jeux_RPG`.

Le serveur ne fait pas partie du runtime du jeu et n'utilise pas Vercel.

## Limites de sécurité

Les appels ne peuvent pas choisir un autre dépôt. Les écritures nécessitent une branche dédiée et refusent les branches protégées `main`, `master`, `prod` et `production`. Aucun outil ne fusionne une PR, ne supprime un fichier, n'exécute du code arbitraire ou ne déclenche un déploiement. Le déclenchement de workflow est limité à `lint.yml`.

## Mise en service

Consulter [server/README.md](../server/README.md) pour l'installation, les tests, les secrets et le déploiement. Le serveur ne sera joignable par le plugin qu'après déploiement et configuration de son endpoint et de son authentification. Aucun endpoint public n'est déclaré tant qu'il n'a pas été réellement créé et vérifié.


## Espaces de travail locaux

Le serveur local `local-server/` expose les dépôts `dasbap/RPG-Manager` et
`dasbap/jeux_RPG` par un paramètre `repository` explicite. Les racines sont
configurables avec `RPG_MANAGER_ROOT` et `JEUX_RPG_ROOT`. Le second utilise par
défaut le dossier frère `../jeuxRPG`. Les opérations Git vérifient le dépôt cible,
interdisent les écritures sur les branches protégées et contrôlent l'URL `origin`
avant un push.
