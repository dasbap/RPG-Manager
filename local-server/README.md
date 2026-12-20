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

## Configuration locale

Le serveur charge automatiquement `local-server/.env` au démarrage. Copie `.env.example` vers `.env`, puis adapte les chemins à ton installation. Le fichier `.env` est ignoré par Git.

```dotenv
RPG_MANAGER_ROOT=C:/path/to/RPG-Manager
RPG_GAME_ROOT=C:/path/to/jeuxRPG
RPG_MANAGER_PYTHON=C:/path/to/jeuxRPG/.venv/Scripts/python.exe
```

Les variables déjà définies dans l'environnement du processus restent prioritaires. Si `RPG_MANAGER_ROOT` est absent, le dépôt parent de `local-server` est détecté automatiquement. `RPG_GAME_ROOT` est nécessaire pour utiliser le contrôleur graphique. `RPG_MANAGER_PYTHON` est facultatif ; sans cette variable, le serveur utilise `pythonw.exe`.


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
| `get_plugin_version` | Diagnostique les versions du plugin, du serveur MCP et de ses dépendances déclarées |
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
- Les commandes sont lancées sans shell avec des arguments séparés. Sous Windows, les scripts npm passent par `cmd.exe` et `npm.cmd` ; seuls les arguments validés par le runner sont transmis, et les métacaractères de commande sont refusés.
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

Le package `local-server/package.json` est la source de vérité de la version du serveur MCP local. Cette version est chargée au démarrage et publiée dans les métadonnées MCP ainsi que par l'outil `get_plugin_version`. Le plugin Marketplace RPG Manager Local possède sa version indépendante dans `plugins/rpg-manager-local/.codex-plugin/plugin.json`. Les deux versions sont diagnostiquées séparément et n'ont pas à être identiques.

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


## Contrôleur graphique Windows

Le serveur peut démarrer et suivre le contrôleur Tkinter du dépôt de jeu, sans le rattacher à la durée de vie de la session MCP.

- Définir `RPG_GAME_ROOT` vers la racine du dépôt `dasbap/jeux_RPG`.
- Définir éventuellement `RPG_MANAGER_PYTHON` vers l'exécutable Python de l'environnement du jeu. Par défaut, `pythonw.exe` est utilisé pour ne pas ouvrir une console supplémentaire.
- `start_controller` démarre `python -m jeuxRPG.multiplayer.controller` avec le dossier de projet demandé (par défaut `projects/authored`).
- `get_controller_status` retourne le PID, le projet, l'état et les dernières sorties.
- `stop_controller` demande l'arrêt du processus géré. Il ne cible jamais un PID qui ne correspond pas au module du contrôleur.
- Le processus et son état restent indépendants des timeouts et reconnexions MCP.

### Accès visuel avec consentement

Une capture est toujours désactivée par défaut. Le parcours obligatoire est :

1. `request_controller_window_access` crée une demande temporaire.
2. L'utilisateur doit répondre explicitement avec la phrase exacte fournie par la demande.
3. `authorize_controller_window_access` valide cette confirmation et crée une autorisation à usage unique valable 60 secondes.
4. `capture_controller_window` consomme l'autorisation avant de capturer uniquement la fenêtre principale du processus contrôleur.

Les demandes non approuvées expirent après 2 minutes. Une autorisation ne peut servir qu'à une capture et ne se renouvelle pas automatiquement. La capture est renvoyée comme image dans la réponse MCP, sans créer de fichier utilisateur persistant. La fenêtre minimisée ou indisponible ne peut pas être capturée. Aucun clic, saisie clavier ou autre contrôle graphique n'est exposé par ces outils ; ces interactions nécessiteraient une permission et une implémentation distinctes.

Les outils ne lisent pas les comptes joueurs ni les événements du serveur de jeu : le Controller est une application graphique d'édition Tkinter, distincte du serveur multijoueur.




## Gestion des deux dépôts locaux

Le serveur expose un espace de travail sélectionnable pour chacun des dépôts :

- `rpg-manager` : racine configurée par `RPG_MANAGER_ROOT`, ou racine du dépôt parent par défaut.
- `jeux-rpg` : racine configurée par `JEUX_RPG_ROOT`, ou dossier frère `../jeuxRPG` par défaut.

Sous Windows, avec l'arborescence habituelle, le second chemin correspond à
`C:\\save\\perso\\projet\\jeuxRPG`. Le serveur vérifie que chaque chemin est bien la racine d'un dépôt Git avant toute opération.

Les outils `get_workspace_*`, `list_workspace_files`, `read_workspace_file`,
`search_workspace_code`, `write_workspace_file`, `create_workspace_branch`,
`commit_workspace_changes`, `push_workspace_branch` et `run_workspace_tests`
acceptent le paramètre `repository` (`rpg-manager` ou `jeux-rpg`).

Les écritures, commits et push sont limités aux branches de travail. Le push vérifie
que l'URL Git `origin` correspond au dépôt sélectionné. Les tests du plugin utilisent
`npm run test` ou `npm run typecheck` dans `local-server/`; les tests du jeu utilisent
`python -m pytest -q` depuis la racine de `jeuxRPG`.
