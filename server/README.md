# RPG Manager MCP Server

Serveur MCP distant pour le dépôt privé `dasbap/jeux_RPG`, hébergé sur Cloudflare Workers avec Streamable HTTP.

## Capacités

- Lire les métadonnées et fichiers du dépôt.
- Rechercher dans le code source.
- Lister les issues et pull requests, et consulter le détail d'une PR.
- Créer des issues et des branches dédiées.
- Écrire un fichier ou un commit sur une branche non protégée.
- Ouvrir une pull request sans la fusionner.
- Consulter les exécutions GitHub Actions.
- Déclencher uniquement le workflow `lint.yml`.

Le serveur ne fournit aucune commande shell, aucun accès direct à la machine locale, aucune action de fusion et aucun outil de déploiement. Les workflows Vercel ne figurent pas dans la liste autorisée.

## Prérequis

- Node.js 24 ou supérieur.
- Un compte Cloudflare avec Workers activé.
- Un token GitHub fine-grained limité au dépôt `dasbap/jeux_RPG`.

Permissions GitHub minimales pour toutes les fonctions :
- Contents: Read and write
- Issues: Read and write
- Pull requests: Read and write
- Actions: Read and write
- Metadata: Read-only

Le token est conservé dans un secret Cloudflare Worker. Il ne doit jamais être ajouté au dépôt, à un fichier de configuration versionné ou à un message.

## Développement local

```powershell
cd server
npm ci
Copy-Item .dev.vars.example .dev.vars
```

Renseigner les deux secrets dans `.dev.vars`, puis lancer :

```powershell
npm run typecheck
npm test
npm run dev
```

Le serveur écoute sur `http://localhost:8787`, avec MCP sur `/mcp` et le contrôle de santé sur `/health`.

## Déploiement Cloudflare

Depuis `server/` :

```powershell
npx wrangler login
npx wrangler secret put MCP_ACCESS_TOKEN
npx wrangler secret put GITHUB_TOKEN
npx wrangler deploy
```

Générer un secret aléatoire d'au moins 32 caractères pour `MCP_ACCESS_TOKEN`. La valeur saisie est conservée par Cloudflare et ne doit pas être partagée dans le chat.

Après le déploiement, vérifier `https://<worker>.<account>.workers.dev/health`, puis connecter le client MCP à `https://<worker>.<account>.workers.dev/mcp` avec l'en-tête `Authorization: Bearer <MCP_ACCESS_TOKEN>`.

## Sécurité

- Accès MCP protégé par un bearer token obligatoire.
- Le dépôt cible est défini côté serveur et ne peut pas être choisi par l'appelant.
- Les chemins traversants et les fichiers de secrets sont refusés.
- Les écritures sont bloquées sur `main`, `master`, `prod` et `production`.
- Les opérations de fusion, de suppression, d'exécution de commandes et de déploiement sont absentes.
- Le seul workflow déclenchable est `lint.yml`, jamais les workflows Vercel.

## Outils MCP

| Outil | Action |
| --- | --- |
| `get_repository_overview` | Métadonnées du dépôt |
| `read_repository_file` | Lecture d'un fichier |
| `search_repository_code` | Recherche dans le code |
| `list_issues` | Liste des issues |
| `list_pull_requests` | Liste des PR |
| `get_pull_request` | Détail et fichiers modifiés d'une PR |
| `create_issue` | Création d'une issue |
| `create_branch` | Création d'une branche |
| `commit_repository_file` | Création ou mise à jour d'un fichier sur une branche |
| `create_pull_request` | Création d'une PR |
| `list_workflow_runs` | Consultation de la CI |
| `dispatch_lint_workflow` | Déclenchement du lint |
