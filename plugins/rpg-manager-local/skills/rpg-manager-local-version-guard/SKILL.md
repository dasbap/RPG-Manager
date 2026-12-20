---
name: rpg-manager-local-version-guard
description: Use at the beginning of every RPG Manager Local task to check whether ChatGPT exposes the installed Marketplace package version. Never infer it from repository files or MCP server metadata.
---

# RPG Manager Local — contrôle de version

## Déclenchement

Exécuter ce contrôle au début de toute nouvelle tâche utilisant RPG Manager Local, avant les opérations qui dépendent du dépôt ou des outils MCP.

## Sources de vérité

- Version effectivement chargée par ChatGPT : uniquement le résultat de l'outil MCP get_version, si son runtime fournit explicitement cette métadonnée.
- Version du package publié : plugins/rpg-manager-local/.codex-plugin/plugin.json dans dasbap/RPG-Manager. Cette valeur décrit le package du dépôt, pas la version installée dans la conversation.
- Version du serveur MCP : métadonnée MCP serverInfo.version. Elle décrit le serveur lancé, pas la version du package Marketplace.
- État de synchronisation : .github/plugin-sync-state.json.

Ne jamais assimiler ces trois versions.

## Procédure

1. Appeler get_version au début de la tâche.
2. N'utiliser loaded_version que si le résultat indique explicitement status: available et source: gpt_runtime.
3. Ne jamais déduire la version chargée depuis plugin.json, package.json, Git, les empreintes de synchronisation, serverInfo.version ou une version vue dans une autre conversation.
4. Si get_version retourne status: unavailable, indiquer « version chargée par GPT : inconnue ». Ne pas annoncer que le plugin est à jour ou obsolète.
5. La version du package publié et l'état de synchronisation peuvent être contrôlés séparément pour diagnostiquer le dépôt, sans les présenter comme la version installée.
6. Si un outil Marketplace fiable devient disponible et expose explicitement la version installée, utiliser cette source et indiquer son origine.

## Décision

- Version chargée disponible et identique au package publié : poursuivre normalement.
- Version chargée disponible et différente : signaler l'écart avant les opérations dépendantes du comportement du plugin.
- Version chargée indisponible : poursuivre la tâche, mais signaler que la comparaison avec le package installé n'est pas possible.
- Ne jamais déclencher une synchronisation, publier une release, modifier une version ou remplacer un plugin sans demande explicite.

## Poursuite du travail

Après le contrôle, poursuivre la demande de développement. Signaler toute différence connue sans présenter une version locale comme la version chargée par GPT.
