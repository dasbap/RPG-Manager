---
name: rpg-manager-local-version-guard
description: Use at the beginning of every RPG Manager Local task to verify the installed Marketplace version against the repository package and ask before synchronizing an available update.
---

# RPG Manager Local — contrôle de version

## Déclenchement

Exécuter ce contrôle au début de toute nouvelle tâche utilisant RPG Manager Local, avant les opérations qui dépendent du dépôt ou des outils MCP.

Effectuer une vérification distante au maximum une fois par période de 24 heures par conversation. Réutiliser uniquement un résultat récent et horodaté visible dans le contexte. Sans résultat fiable, vérifier à nouveau.

Une erreur réseau, un dépôt inaccessible ou une donnée de version absente signifie « statut inconnu », jamais « à jour ».

## Sources de vérité

- Version du package Marketplace : `plugins/rpg-manager-local/.codex-plugin/plugin.json` dans `dasbap/RPG-Manager`.
- Version installée : métadonnées de l'installation Marketplace ou de la release courante, uniquement si un outil connecté permet de la lire.
- Source serveur : arbre Git `local-server/` dans `dasbap/RPG-Manager`.
- État de synchronisation : `.github/plugin-sync-state.json`.

Ne pas comparer directement la version de `local-server/package.json` à la version du plugin : ce sont deux numérotations distinctes.

## Procédure

1. Lire la version du package dans `.codex-plugin/plugin.json`.
2. Lire la version réellement installée via un outil Marketplace/Plugin Creator disponible. Ne pas déduire la version installée de la version présente dans Git.
3. Vérifier si l'empreinte courante de `local-server/` et de la Skill canonique est enregistrée dans `.github/plugin-sync-state.json`.
4. Noter la date/heure de vérification dans le contexte.

## Décision

- Si la version installée correspond à la version du package et que l'empreinte source est synchronisée, poursuivre normalement.
- Si le package est plus récent que la version installée, demander : « Une mise à jour de RPG Manager Local est disponible. Voulez-vous synchroniser la Marketplace maintenant ? »
- Si l'empreinte source est plus récente que l'état synchronisé, signaler que le workflow doit d'abord actualiser le package.
- Si la version installée ne peut pas être lue, indiquer « statut inconnu » et ne pas annoncer que le plugin est à jour.
- Si la version installée est supérieure au package, signaler l'incohérence sans rétrograder ni remplacer quoi que ce soit.
- Ne jamais déclencher une synchronisation, publier une release, modifier une version ou remplacer un plugin sans demande explicite.
- Après accord, guider vers Administration > Plugins > Marketplaces > Synchroniser maintenant. Ne pas prétendre avoir effectué l'action sans outil effectif.

## Poursuite du travail

Après le contrôle, poursuivre la demande de développement. Signaler toute différence avant les opérations qui dépendent du comportement potentiellement obsolète.
