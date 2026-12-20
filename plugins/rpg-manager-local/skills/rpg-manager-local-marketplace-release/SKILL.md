---
name: rpg-manager-local-marketplace-release
description: Use when preparing, publishing, or verifying a new RPG Manager Local Marketplace release from the RPG Manager repository; distinguish GitHub package synchronization from the actual Plugin Creator release.
---

# RPG Manager Local — publication Marketplace

## Objectif

Publier une version du plugin RPG Manager Local à partir de la source canonique du dépôt `dasbap/RPG-Manager`, puis vérifier la release réellement enregistrée dans Plugin Creator. Une modification de `main`, un workflow GitHub réussi ou un rapport du collecteur ne prouvent jamais à eux seuls que le plugin Marketplace a été mis à jour.

## Sources de vérité

- Source canonique : `plugins/rpg-manager-local/` sur `main`.
- Version du paquet : `plugins/rpg-manager-local/.codex-plugin/plugin.json`.
- État du collecteur : `.github/plugin-sync-state.json` et `plugin-sync-report.json`.
- Version publiée : métadonnées Plugin Creator et release courante.
- Identité de l'application : `.app.json` et manifeste du plugin existant.

Ne jamais confondre la version du plugin Marketplace avec celle de `local-server/package.json`.

## Procédure standard

### 1. Inspecter avant toute modification

1. Lire le skill `local-agent-auto`.
2. Lire le skill Plugin Creator `update-plugin`.
3. Identifier le dépôt, la branche et le statut Git.
4. Lire le manifeste, `.app.json`, tous les skills du package et les métadonnées Plugin Creator.
5. Noter le `plugin_id`, le `current_release_id`, le scope et le nom du package.
6. Comparer les fichiers locaux avec `main`. Ne pas prendre une branche de fonctionnalité comme source de publication sans demande explicite.
7. Si la release Plugin Creator est déjà à la version cible et que ses fichiers sont conformes, ne rien republier.

### 2. Déterminer la version

Utiliser SemVer `MAJOR.MINOR.PATCH` et évaluer le changement fonctionnel global depuis la dernière release publiée, pas le nombre de commits, de pushes ou de merges.

- PATCH : correction, documentation, métadonnées ou amélioration interne compatible sans nouvelle capacité majeure.
- MINOR : nouvelle capacité ou nouveau workflow rétrocompatible, ajout de skill ou extension fonctionnelle.
- MAJOR : rupture de compatibilité, changement de contrat, suppression ou changement exigeant une migration.

Un même ensemble de changements préparé dans une PR conserve une seule version pendant les pushes successifs. Ne jamais incrémenter à chaque push. Comparer la version de la source à la dernière release réellement publiée. Ne jamais rétrograder. Si le manifeste source a déjà une version supérieure, la conserver si elle correspond au changement examiné ; sinon proposer une version cohérente et expliquer l'écart avant publication.

### 3. Préparer l'archive de mise à jour

1. Partir des fichiers de `main` et des fichiers réellement publiés.
2. Préserver strictement l'identité : `plugin_id`, nom technique du package, ID App, liaison App, configuration MCP, permissions, présentation et scope.
3. Préserver tous les skills et fichiers existants. Ne supprimer aucun fichier implicitement.
4. Modifier les fichiers nécessaires et synchroniser les versions de tous les manifestes qui portent une version.
5. Construire une archive ZIP ou tar.gz à l'extérieur du dossier du plugin. Elle doit contenir les chemins relatifs exacts à la racine du plugin, sans dossier parent parasite.
6. Pour une mise à jour par overlay, inclure le manifeste et les fichiers modifiés ; les fichiers omis sont conservés par Plugin Creator. Ne fournir `delete_paths` que pour une suppression voulue et vérifiée.
7. Vérifier l'archive en la rouvrant : chemins, contenu, JSON valide, frontmatter YAML valide, version attendue, identité préservée et présence de chaque nouveau skill.

### 4. Publier dans Plugin Creator

Utiliser `update_plugin` avec :
- le `plugin_id` exact, jamais le nom `dev-...` du manifeste ;
- le chemin absolu de l'archive ;
- le `current_release_id` observé lors de la lecture des fichiers ;
- les seuls `delete_paths` explicitement requis.

Ne pas publier avec un ancien `expected_release_id`. Si la release change pendant la préparation, relire la source et reconstruire l'archive. Ne pas réessayer aveuglément.

Un succès de l'outil doit retourner une version, un nouveau release ID et une URL du plugin. Sans retour de succès, ne pas annoncer la publication.

### 5. Vérifier après publication

1. Relire les métadonnées Plugin Creator.
2. Relire l'inventaire et le contenu des fichiers publiés.
3. Vérifier la version courante, le nouveau release ID, l'identité, les liaisons App et chaque skill attendu.
4. Vérifier que les fichiers non concernés sont toujours présents.
5. Distinguer explicitement :
   - fichiers synchronisés dans GitHub ;
   - archive préparée ;
   - release enregistrée dans Plugin Creator ;
   - mise à jour effectivement rechargée côté client.

La publication dans Plugin Creator ne prouve pas que le client de l'utilisateur a rechargé la release. Demander ou guider un rechargement uniquement pour cette dernière vérification.

## Règles anti-régression

- Ne jamais considérer `pending_marketplace_collector` comme une publication accomplie.
- Ne jamais republier la version installée par erreur lorsque GitHub contient une version supérieure.
- Ne jamais construire une archive à partir d'un manifeste ancien ou d'une branche non vérifiée.
- Ne jamais remplacer l'identité App par le nom technique du manifeste source.
- Ne jamais reconstruire un package complet si un overlay ciblé suffit ; préserver les fichiers binaires et les fichiers non lus.
- Ne jamais prétendre qu'une release est disponible côté client sans vérification.
- Ne pas créer de commit, pousser, merger ou modifier `main` sans autorisation explicite.

## Rapport final

Indiquer la version source, l'ancienne et la nouvelle version Plugin Creator, le release ID, les fichiers ajoutés/modifiés, les contrôles réalisés et ce qui reste à vérifier côté client. Fournir le lien du plugin retourné par Plugin Creator.
