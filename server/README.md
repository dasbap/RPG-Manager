# RPG Manager MCP Server

Serveur MCP distant pour le dépôt privé `dasbap/jeux_RPG`, hébergé sur Cloudflare Workers avec Streamable HTTP et OAuth 2.1.

## Authentification

- Le client MCP obtient un jeton OAuth 2.1 via Authorization Code + PKCE.
- Le serveur utilise GitHub comme fournisseur d'identité.
- Seul le compte GitHub `dasbap` est autorisé.
- Le consentement MCP est demandé avant la redirection vers GitHub.
- Les jetons OAuth sont gérés par `@cloudflare/workers-oauth-provider` et stockés dans Cloudflare KV.
- Le jeton GitHub utilisé pour les opérations du dépôt reste un secret Cloudflare distinct (`GITHUB_TOKEN`).
- Aucun jeton Bearer statique `MCP_ACCESS_TOKEN` n'est utilisé.

L'application GitHub OAuth sert uniquement à authentifier l'identité. Le Worker utilise son propre token fine-grained pour accéder au dépôt privé.

## Capacités MCP

- Lire les métadonnées et fichiers du dépôt.
- Rechercher dans le code source.
- Lister les issues et pull requests, et consulter le détail d'une PR.
- Créer des issues et des branches dédiées.
- Purger une branche après confirmation explicite, dans `dasbap/RPG-Manager` ou `dasbap/jeux_RPG` : refus des branches par défaut/protégées, des PR ouvertes et des PR fermées sans fusion ; les PR fusionnées sont prises en compte et n'empêchent pas la purge.
- Écrire un fichier ou un commit sur une branche non protégée.
- Ouvrir une pull request sans la fusionner.
- Consulter les exécutions GitHub Actions.
- Déclencher le workflow `lint.yml`.

Le serveur distant ne fournit aucune commande shell ni aucun accès direct à la machine locale. Le déploiement Cloudflare est réservé au serveur MCP local, qui charge les secrets depuis les fichiers `.env` présents sur la machine. Les workflows Vercel ne figurent pas dans la liste autorisée.

## Prérequis

- Node.js 24 ou supérieur.
- Un compte Cloudflare avec Workers et KV.
- Une GitHub OAuth App.
- Un token GitHub fine-grained ayant accès à `dasbap/jeux_RPG` pour les opérations de jeu et à `dasbap/RPG-Manager` pour les opérations du plugin.

Permissions minimales sur les deux dépôts :
- Contents: Read and write
- Issues: Read and write
- Pull requests: Read and write
- Actions: Read and write
- Metadata: Read-only

Le token fine-grained est conservé dans un secret Cloudflare Worker. Il ne doit jamais être ajouté au dépôt, à un fichier de configuration versionné ou à un message.

## Préparer l'application OAuth GitHub

Créer une OAuth App dans les paramètres développeur GitHub.

- Application URL : `https://rpg-manager-mcp.dasbap-jeux-rpg.workers.dev`
- Authorization callback URL : `https://rpg-manager-mcp.dasbap-jeux-rpg.workers.dev/callback`
- Scope demandé : `read:user`

Enregistrer le Client ID et le Client Secret uniquement dans les secrets Cloudflare et dans les fichiers locaux ignorés par Git.

## Préparer Cloudflare KV

Depuis `server/` :

```powershell
npx wrangler kv namespace create OAUTH_KV
```

Copier l'identifiant retourné dans `server/wrangler.jsonc` :

```jsonc
"kv_namespaces": [
  {
    "binding": "OAUTH_KV",
    "id": "IDENTIFIANT_RETOURNE_PAR_WRANGLER"
  }
]
```

Ne pas inventer cet identifiant. Le namespace doit être créé dans le compte Cloudflare qui héberge le Worker.

## Développement local

```powershell
cd server
npm install
Copy-Item .dev.vars.example .dev.vars
```

Renseigner les valeurs locales dans `.dev.vars`, puis lancer :

```powershell
npm run typecheck
npm test
npm run dev
```

Le serveur écoute sur `http://localhost:8787`, avec MCP sur `/mcp`, OAuth sur `/authorize` et `/callback`, et le contrôle de santé sur `/health`.

## Déploiement Cloudflare

Depuis `server/`, après avoir ajouté le binding KV :

```powershell
npx wrangler login
npx wrangler secret put GITHUB_TOKEN
npx wrangler secret put GITHUB_CLIENT_ID
npx wrangler secret put GITHUB_CLIENT_SECRET
npx wrangler deploy
```

Le déploiement doit être lancé depuis le serveur MCP local avec `deploy_cloudflare_local`. Le serveur local charge `CLOUDFLARE_API_TOKEN` et `CLOUDFLARE_ACCOUNT_ID` depuis `.env` à la racine du dépôt ou dans `server/`, puis exécute `npm run deploy`. Les valeurs ne sont ni renvoyées ni enregistrées dans GitHub.

Les valeurs sont saisies directement dans le terminal. Ne les partage pas dans le chat et ne les commit pas.

Après déploiement, vérifier `https://rpg-manager-mcp.dasbap-jeux-rpg.workers.dev/health`, puis connecter ChatGPT à `https://rpg-manager-mcp.dasbap-jeux-rpg.workers.dev/mcp` avec l'authentification OAuth.

## Sécurité

- OAuth 2.1 avec PKCE et découverte des métadonnées d'autorisation.
- CIMD activé pour l'enregistrement du client MCP.
- Consentement par client MCP avant le login GitHub.
- Vérification du compte GitHub autorisé à chaque émission de jeton et à chaque requête MCP.
- Le dépôt cible est défini côté serveur et ne peut pas être choisi par l'appelant.
- Les chemins traversants et les fichiers de secrets sont refusés.
- Les écritures et suppressions sont bloquées sur `main`, `master`, `prod` et `production`.
- `delete_branch` exige `confirm: true`, limite les dépôts autorisés, examine toutes les PR associées (pagination), refuse les PR ouvertes et les PR fermées sans fusion, et autorise les branches dont les PR associées sont toutes fusionnées.
- Les opérations de fusion, de suppression de dépôt et d'exécution de commandes arbitraires sont absentes.
- Les workflows Vercel ne peuvent pas être déclenchés.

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
| `delete_branch` | Suppression contrôlée d'une branche après confirmation explicite |
| `commit_repository_file` | Création ou mise à jour d'un fichier sur une branche |
| `create_pull_request` | Création d'une PR |
| `list_workflow_runs` | Consultation de la CI |
| `dispatch_lint_workflow` | Déclenchement du lint |
