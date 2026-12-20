# RPG Manager Local MCP Server

Serveur MCP local en transport stdio. Il donne accès au dépôt RPG Manager présent sur la machine, sans passer par GitHub ni Cloudflare pour les opérations locales.

## Prérequis

- Node.js 22.19 ou supérieur
- Git installé et accessible dans le PATH
- Le dépôt RPG Manager cloné localement

## Installation sous Windows

Depuis PowerShell :

```powershell
cd C:\save\perso\projet\RPG-Manager\local-server
npm install
```

Le chemin du dépôt est détecté automatiquement depuis le dossier `local-server`. Pour utiliser un autre emplacement, définir la variable d'environnement `RPG_MANAGER_ROOT`.

## Démarrage

```powershell
npm start
```

Le serveur utilise stdio : il ne démarre pas de port HTTP. Il doit être lancé par un client MCP local compatible.

## Configuration d'un client MCP local

Exemple de configuration JSON :

```json
{
  "mcpServers": {
    "rpg-manager-local": {
      "command": "node",
      "args": [
        "C:\\save\\perso\\projet\\RPG-Manager\\local-server\\src\\index.js"
      ],
      "env": {
        "RPG_MANAGER_ROOT": "C:\\save\\perso\\projet\\RPG-Manager"
      }
    }
  }
}
```

Adapter le chemin si le dépôt est installé ailleurs. Le client MCP doit pouvoir lancer Node.js et accéder au dossier du dépôt.

## Outils exposés

| Outil | Fonction |
| --- | --- |
| `get_version` | Retourne uniquement la version Marketplace chargée par GPT si le runtime la transmet ; sinon indique `unavailable` |
| `get_local_repository_overview` | Vue d'ensemble du dépôt et branche active |
| `list_local_files` | Liste les fichiers du dépôt |
| `read_local_file` | Lit un fichier |
| `search_local_code` | Recherche dans le code |
| `write_local_file` | Crée ou modifie un fichier |
| `get_git_status` | État Git |
| `get_git_diff` | Diff Git |
| `run_local_tests` | Lance uniquement `typecheck` ou `test` dans les dossiers autorisés |
| `deploy_cloudflare_local` | Déploie le Worker Cloudflare depuis la machine locale après confirmation explicite |
| `execute_local_command` | Exécute les commandes explicitement autorisées (navigation, lecture, recherche, Git, versions et tests) |
| `run_powershell_sandbox` | Console à syntaxe PowerShell limitée, adossée au même exécuteur sécurisé |
| `get_workflow_status` | Consulte immédiatement l’état d’un workflow GitHub Actions |
| `wait_workflow` | Attend la fin d’un workflow, avec timeout et reprise du suivi |
| `start_sandbox_task` | Lance un script de test/typecheck en arrière-plan |
| `get_sandbox_task_status` | Consulte l’état et les dernières sorties d’une tâche |
| `wait_sandbox_task` | Attend une tâche avec timeout et reprise par identifiant |
| `cancel_sandbox_task` | Demande l’arrêt d’une tâche en cours |

## Sécurité et limites

- La racine d'accès est limitée au dépôt configuré.
- Les liens symboliques sont ignorés.
- Les chemins traversants et les fichiers secrets (`.env`, clés privées, certificats) sont bloqués.
- Les lectures sont limitées à 200 Ko par fichier.
- Les écritures sont refusées sur `main`, `master`, `prod` et `production`.
- Les commandes shell arbitraires ne sont pas exposées.
- `deploy_cloudflare_local` est une action dédiée : elle n'accepte aucun argument de commande ou chemin fourni par l'appelant, exige `confirm: true`, la branche `main` et un dépôt propre. Elle charge uniquement les variables Cloudflare depuis les fichiers `.env` autorisés, sans jamais retourner leur contenu.
- `execute_local_command` accepte uniquement `pwd`/`Get-Location`, `ls`/`Get-ChildItem`, `cat`/`Get-Content`, `grep`/`Select-String`, `git status|diff|log`, `node --version`, `npm --version` et les scripts `test`/`typecheck` autorisés.
- Les commandes sont lancées sans shell avec des arguments séparés ; seul le shim npm Windows utilise un shell avec des arguments fixes issus de la liste blanche, jamais du texte utilisateur.
- Les chemins sont confinés à la racine configurée, les liens symboliques sont vérifiés, les lectures sont limitées à 200 Ko et les processus à 30 secondes.
- Le mode PowerShell est une syntaxe de commandes limitée, pas un interpréteur PowerShell général.
- Les scripts de test approuvés exécutent le code de test du dépôt : ne les lancer que sur un checkout dont le contenu est digne de confiance.
- Les tests sont limités aux scripts `typecheck` et `test` des dossiers `server/` et `local-server/`.

Ce serveur stdio fonctionne sur la machine qui le lance. Il n'est pas joignable directement par un plugin ChatGPT hébergé dans le cloud. Pour que ChatGPT l'utilise, il faut un client ou un pont local compatible qui expose réellement le serveur au client distant. Le serveur Cloudflare existant reste indépendant et continue de gérer les opérations GitHub.


## Déploiement du tunnel local

La procédure d'installation, de configuration, de diagnostic et de démarrage du tunnel utilisé pour connecter RPG Manager Local est documentée dans [`skills/rpg-manager-local-tunnel/SKILL.md`](skills/rpg-manager-local-tunnel/SKILL.md).

## Déploiement Cloudflare local

L'outil MCP `deploy_cloudflare_local` déploie le Worker défini dans `server/` sur le compte Cloudflare configuré localement.

Variables attendues :
- `CLOUDFLARE_API_TOKEN`
- `CLOUDFLARE_ACCOUNT_ID`

Le serveur recherche les fichiers suivants, sans en afficher le contenu :
- `.env` à la racine du dépôt
- `.env.local` à la racine du dépôt
- `server/.env`
- `server/.env.local`

L'outil refuse le déploiement si les variables sont absentes, si la branche active n'est pas `main`, ou si le dépôt contient des modifications non commitées. Il lance uniquement `npm run deploy` dans `server/`, avec un délai maximal de trois minutes. Les valeurs des variables sensibles sont masquées dans les sorties retournées.

Exemple d'appel MCP :

```json
{"confirm":true}
```

Le fichier `.env` doit rester ignoré par Git. Ne jamais copier ses valeurs dans une conversation ou dans un fichier versionné.

## Suivi des workflows GitHub Actions

- Fournir l’URL d’un run, au format `https://github.com/{owner}/{repo}/actions/runs/{run_id}`.
- `get_workflow_status` retourne immédiatement son état.
- `wait_workflow` attend jusqu’à 300 secondes maximum (60 secondes par défaut).
- À expiration, l’outil retourne le dernier état connu, `timed_out: true`, `workflow_cancelled: false` et `can_resume: true`. Le workflow n’est jamais annulé par le timeout.
- Pour reprendre, rappeler `wait_workflow` avec la même URL. Aucun suivi en arrière-plan n’est conservé entre les appels.
- Définir `GITHUB_TOKEN` dans l’environnement du serveur pour consulter les workflows de dépôts privés et bénéficier des limites d’API authentifiées. Sans jeton, seuls les dépôts accessibles publiquement peuvent être consultés.
- Seules les URL HTTPS de runs GitHub Actions sont acceptées ; les URL externes sont refusées.

## Tâches sandbox persistantes

- `start_sandbox_task` lance uniquement `npm run test` ou `npm run typecheck` dans `server/` ou `local-server/`, puis retourne un `task_id`.
- Le processus est détaché du serveur MCP et les états/sorties sont enregistrés dans un dossier temporaire propre à la racine du dépôt.
- `get_sandbox_task_status` retourne l'état et les dernières 30 Ko de sortie.
- `wait_sandbox_task` attend jusqu'à 300 secondes (60 par défaut). Un timeout libère l'appel, ne tue pas la tâche et permet de reprendre avec le même `task_id`.
- `cancel_sandbox_task` écrit une demande d'annulation persistante ; le runner arrête l'arbre de processus (Job via `taskkill /T /F` sous Windows, groupe de processus sous Unix) et ne marque la tâche `cancelled` qu'après la fermeture du processus enfant.
- Le runner est seul responsable des transitions d'état après son démarrage ; le gestionnaire ne réécrit pas l'état après le lancement, afin d'éviter une course qui pourrait rétablir `pending` après `running`.
- Malgré son nom, ce mécanisme n'est pas une sandbox de sécurité au niveau du système d'exploitation : les scripts s'exécutent avec les permissions du compte qui lance le serveur MCP. Il isole uniquement le cycle de vie et les arguments des tâches. N'exécuter que du code de confiance.
- Les tâches sont limitées aux scripts approuvés ; aucune commande arbitraire ou shell fourni par l'utilisateur n'est accepté.
- Les tâches terminées restent consultables tant que les fichiers d'état du dossier temporaire ne sont pas nettoyés par le système.


## Console PowerShell restreinte

L'outil MCP `run_powershell_sandbox` fournit des noms de commandes PowerShell familiers tout en réutilisant `execute_local_command` et ses contrôles de sécurité. Il ne lance pas PowerShell et n'accepte ni scripts arbitraires, ni pipelines, ni redirections.

Exemples d'appels MCP :

```json
{"command":"Get-Location","args":[]}
{"command":"Get-ChildItem","args":["src"]}
{"command":"Get-Content","args":["src/index.js"]}
{"command":"Select-String","args":["registerTool","src/index.js"]}
{"command":"git","args":["status"]}
{"command":"npm","args":["run","test"],"working_directory":"local-server"}
```

Les commandes de lecture et de recherche restent confinées à la racine du dépôt, refusent les liens symboliques et les chemins sensibles. Git reste limité à `status`, `diff` et `log`. Les scripts npm sont limités aux scripts approuvés dans `server/` et `local-server/`. Les arguments contenant des opérateurs shell ou des caractères de contrôle sont refusés.


## Versionnement

Le package `local-server/package.json` définit la version du serveur MCP local, publiée dans les métadonnées `serverInfo.version`. Cette version n'est pas celle du package Marketplace. L'outil `get_version` retourne uniquement la version Marketplace chargée par GPT si le runtime la transmet explicitement. Le runtime MCP ne documente actuellement aucun champ exposant cette métadonnée aux appels d'outils : l'outil retourne donc `loaded_version: null` et `status: unavailable`. Il ne lit aucun manifeste local pour produire cette valeur.

Le projet suit Semantic Versioning 2.0.0 : MAJOR pour les ruptures, MINOR pour les ajouts compatibles et PATCH pour les corrections compatibles. Consulter `../CHANGELOG.md` avant chaque publication.


## Tests ciblés

L'outil MCP `run_local_tests` accepte les paramètres facultatifs `test_file` et `test_name` pour cibler les tests Node.js du dossier `local-server/test/`.

Exemples :

```json
{"target":"local-server","suite":"test","test_file":"test/security.test.js"}
{"target":"local-server","suite":"test","test_name":"rejects traversal"}
{"target":"local-server","suite":"test","test_file":"test/security.test.js","test_name":"rejects traversal"}
```

`test_name` est traité comme une chaîne littérale, pas comme une expression régulière. Le ciblage n'est pas disponible pour `typecheck` ni pour la suite `server`. Les chemins sont limités aux fichiers `.test.js` sous `local-server/test/`; les chemins traversants, fichiers absents et liens symboliques sont refusés. Sans ces paramètres, la suite complète est exécutée comme auparavant.
