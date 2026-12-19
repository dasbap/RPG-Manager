---
name: rpg-manager-local-tunnel
description: Use when installing, configuring, diagnosing, starting, stopping or reconnecting the local RPG Manager MCP tunnel on Windows.
---

# Déploiement du tunnel RPG Manager Local

## Environnement de référence

- Dépôt principal : `C:\\save\\perso\\projet\\RPG-Manager`
- Serveur MCP local : `C:\\save\\perso\\projet\\RPG-Manager\\local-server`
- Outils locaux : `C:\\save\\tools\\RPG-Manager-local`
- Client tunnel : `C:\\save\\tools\\tunnel-client`
- Profil tunnel : `rpg-manager-local`
- Fichier de profil : `%APPDATA%\\tunnel-client\\rpg-manager-local.yaml`
- Tunnel ID : `tunnel_6b26e33598288191adcec896b47a19e7`
- Port du health listener : `8080`
- Commande MCP lancée par le tunnel : `node C:/save/perso/projet/RPG-Manager/local-server/src/index.js`

Ces chemins décrivent le poste de référence. Les vérifier avant de les réutiliser sur une autre machine.

## Pré-requis et sécurité

- Windows PowerShell.
- Node.js installé et accessible dans le PATH.
- Client `tunnel-client.exe` présent dans `C:\\save\\tools\\tunnel-client`.
- Dépendances du serveur local installées dans `local-server`.
- Variable `CONTROL_PLANE_API_KEY` définie dans l'environnement du processus.
- Ne jamais afficher, journaliser, committer ou demander la valeur de cette clé. Ne pas la placer dans le fichier de profil ou dans une commande partagée.

Dans la session PowerShell qui exécutera le tunnel, vérifier uniquement sa présence :

```powershell
if ([string]::IsNullOrWhiteSpace($env:CONTROL_PLANE_API_KEY)) { throw "CONTROL_PLANE_API_KEY absente" }
```

Si elle doit être définie, utiliser le gestionnaire de secrets local prévu par l'installation. Ne pas inscrire sa valeur dans cette documentation.

## Initialisation du profil

Depuis le dossier du client tunnel :

```powershell
Set-Location C:\\save\\tools\\tunnel-client
.\\tunnel-client.exe init --sample sample_mcp_stdio_local --profile rpg-manager-local --tunnel-id tunnel_6b26e33598288191adcec896b47a19e7 --mcp-command "node C:/save/perso/projet/RPG-Manager/local-server/src/index.js" --force
```

L'option `--force` remplace le profil existant. Ne l'utiliser que si le profil cible doit réellement être recréé.

## Diagnostic

Toujours exécuter le diagnostic avant de lancer le tunnel :

```powershell
.\\tunnel-client.exe doctor --profile rpg-manager-local
```

Tous les contrôles doivent être validés, notamment la présence de la clé de contrôle et la disponibilité du health listener sur `127.0.0.1:8080`.

### Port 8080 déjà occupé

Identifier le processus qui écoute :

```powershell
Get-NetTCPConnection -LocalPort 8080 -State Listen | Select-Object LocalAddress, LocalPort, OwningProcess
Get-Process -Id <PID>
```

Ne terminer le processus que si son identité confirme qu'il s'agit d'une ancienne instance du client tunnel. Puis :

```powershell
Stop-Process -Id <PID>
.\\tunnel-client.exe doctor --profile rpg-manager-local
```

Ne jamais arrêter un processus inconnu uniquement parce qu'il utilise ce port.

## Démarrage et arrêt

Depuis le dossier du client tunnel, dans la même session qui possède `CONTROL_PLANE_API_KEY` :

```powershell
.\\tunnel-client.exe run --profile rpg-manager-local
```

Laisser cette fenêtre PowerShell ouverte pendant toute utilisation du connecteur. Pour arrêter proprement le tunnel, revenir dans cette fenêtre et utiliser `Ctrl+C`.

Après un arrêt, un appel au serveur MCP peut expirer : c'est attendu tant que le tunnel n'est pas redémarré.

## Vérification fonctionnelle

1. Vérifier que le processus du tunnel reste actif et que son terminal ne signale pas d'erreur.
2. Ouvrir les paramètres ChatGPT, section Connecteurs, et vérifier l'entrée RPG Manager Local.
3. Appeler l'outil MCP `get_local_repository_overview`.
4. Confirmer que la réponse indique le dépôt local attendu et son état Git.

Un diagnostic positif confirme la configuration locale, mais seul un appel MCP réussi confirme le fonctionnement de bout en bout.

## Dépannage

| Symptôme | Cause probable | Action |
| --- | --- | --- |
| `401 Unauthorized` / erreur du control plane | Clé absente, invalide ou non transmise au processus | Vérifier la présence de `CONTROL_PLANE_API_KEY` dans la session qui lance le tunnel, sans afficher sa valeur. |
| Échec `health_listener` | Port 8080 occupé ou ancienne instance | Identifier le PID, confirmer le processus, arrêter uniquement l'ancienne instance, puis relancer `doctor`. |
| Timeout lors d'un appel MCP | Tunnel arrêté ou processus local indisponible | Relancer `doctor`, puis `run`; vérifier que Node.js et le serveur local démarrent correctement. |
| Profil introuvable | Mauvais dossier ou profil non initialisé | Vérifier le fichier sous `%APPDATA%\\tunnel-client` et relancer l'initialisation si nécessaire. |

## Règles opérationnelles

- Ne jamais partager la clé Admin API ni les secrets OAuth.
- Ne pas lancer plusieurs instances utilisant le même port de health listener.
- Ne pas considérer le connecteur comme disponible lorsque le terminal du tunnel est fermé.
- Après toute modification du profil, relancer `doctor` avant `run`.
- En cas d'échec, conserver le message d'erreur en masquant systématiquement les secrets.
