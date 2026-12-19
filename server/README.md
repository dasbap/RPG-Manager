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
- Écrire un fichier ou un commit sur une branche non protégée.
- Ouvrir une pull request sans la fusionner.
- Consulter les exécutions GitHub Actions.
- Déclencher le workflow `lint.yml`.
- Déclencher le déploiement Cloudflare de production via `deploy-cloudflare.yml`, uniquement sur `main` et après confirmation explicite.

Le serveur ne fournit aucune commande shell ni aucun accès direct à la machine locale. Le déploiement Cloudflare est déclenché exclusivement par GitHub Actions ; aucune commande arbitraire ou cible de déploiement libre n'est exposée. Les workflows Vercel ne figurent pas dans la liste autorisée.

## Prérequis

- Node.js 24 ou supérieur.
- Un compte Cloudflare avec Workers et KV.
- Une GitHub OAuth App.
- Un token GitHub fine-grained ayant accès à `dasbap/jeux_RPG` pour les opérations de jeu et à `dasbap/RPG-Manager` pour les opérations du plugin et le déploiement. Il doit avoir `Actions: Read and write` sur `dasbap/RPG-Manager`.

Permissions minimales du token :

Sur `dasbap/jeux_RPG` :
- Contents: Read and write
- Issues: Read and write
- Pull requests: Read and write
- Metadata: Read-only

Sur `dasbap/RPG-Manager` :
- Actions: Read and write
- Metadata: Read-only

Secrets GitHub requis dans l'environnement `production` :
- `CLOUDFLARE_API_TOKEN` : token autorisé à déployer le Worker.
- `CLOUDFLARE_ACCOUNT_ID` : identifiant du compte Cloudflare hébergeant le Worker.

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

Le déploiement depuis ChatGPT utilise le workflow GitHub Actions du dépôt `dasbap/RPG-Manager` : `.github/workflows/deploy-cloudflare.yml`. Il exécute d'abord `npm ci`, le typecheck et les tests, puis `wrangler deploy`. Le workflow ne peut être déclenché que sur `main` et utilise les secrets de l'environnement GitHub `production`.

Les valeurs sont saisies directement dans le terminal. Ne les partage pas dans le chat et ne les commit pas.

Après déploiement, vérifier `https://rpg-manager-mcp.dasbap-jeux-rpg.workers.dev/health`, puis connecter ChatGPT à `https://rpg-manager-mcp.dasbap-jeux-rpg.workers.dev/mcp` avec l'authentification OAuth.

## Sécurité

- OAuth 2.1 avec PKCE et découverte des métadonnées d'autorisation.
- CIMD activé pour l'enregistrement du client MCP.
- Consentement par client MCP avant le login GitHub.
- Vérification du compte GitHub autorisé à chaque émission de jeton et à chaque requête MCP.
- Le dépôt cible est défini côté serveur et ne peut pas être choisi par l'appelant.
- Les chemins traversants et les fichiers de secrets sont refusés.
- Les écritures sont bloquées sur `main`, `master`, `prod` et `production`.
- Les opérations de fusion, de suppression de dépôt et d'exécution de commandes arbitraires sont absentes.
- `deploy_cloudflare` exige `confirm: true`, vérifie que le workflow est actif et ne déclenche que `deploy-cloudflare.yml` sur `main` dans `dasbap/RPG-Manager`.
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
| `commit_repository_file` | Création ou mise à jour d'un fichier sur une branche |
| `create_pull_request` | Création d'une PR |
| `list_workflow_runs` | Consultation de la CI |
| `dispatch_lint_workflow` | Déclenchement du lint |
| `deploy_cloudflare` | Déploiement Cloudflare de production après confirmation explicite |
