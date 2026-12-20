---
name: rpg-manager-local-version-guard
description: Use at the beginning of every RPG Manager Local task to periodically verify the source and Marketplace plugin versions, report drift, and ask before the user synchronizes the Marketplace.
---

# RPG Manager Local — contrôle de version

## Déclenchement et périodicité

Exécuter ce contrôle au début de toute nouvelle tâche utilisant RPG Manager Local, avant les opérations qui dépendent du dépôt ou des outils MCP.

Effectuer une vérification distante au maximum une fois par période de 24 heures par conversation. Si l'horodatage d'une vérification réussie datant de moins de 24 heures est visible dans le contexte, réutiliser son résultat. Si aucun horodatage fiable n'est disponible, vérifier. Ne jamais prétendre disposer d'une mémoire persistante entre conversations si elle n'est pas fournie.

Une erreur réseau, un dépôt inaccessible ou une donnée de version absente signifie « statut inconnu », jamais « à jour ».

## Sources de vérité

- Application RPG Manager Local : dépôt GitHub `dasbap/RPG-Manager`, branche `main`, composants du serveur local dans `local-server/`.
- Plugin Marketplace RPG Manager Local : plugin App-backed lié à l'application `asdk_app_6b26e6c83c648191b8e31f16dcb999de`.
- Version Marketplace : lire la version exposée par les métadonnées de l'installation ou de la release courante si un outil fiable la rend accessible. Ne pas confondre version du serveur, version Git et version du package Marketplace.

## Procédure

1. Lire `local-server/package.json` et, si pertinent, `local-server/src/plugin-version.js` dans `dasbap/RPG-Manager`.
2. Obtenir la version de la release Marketplace via un outil connecté si disponible.
3. Vérifier l'état de synchronisation Marketplace lorsqu'une source fiable l'expose. Une date de commit Git seule ne prouve pas qu'une synchronisation a eu lieu.
4. Comparer les versions et noter la date/heure de vérification dans le contexte.

## Décision et communication

- Si les versions source et Marketplace correspondent et que les métadonnées sont accessibles, annoncer brièvement que le plugin est à jour puis poursuivre.
- Si la version source est supérieure ou si le contenu source a changé alors que la version Marketplace est inchangée, demander : « La Marketplace RPG Manager Local semble obsolète. Voulez-vous la synchroniser maintenant dans Administration > Plugins > Marketplaces ? »
- Si la version Marketplace est supérieure à la version source, signaler l'incohérence sans écraser ni rétrograder quoi que ce soit.
- Si la version Marketplace ou l'état de synchronisation ne peut pas être lu, préciser ce qui manque et ne pas conclure que les versions sont identiques.
- Ne jamais déclencher une synchronisation Marketplace, publier une release, modifier une version ou remplacer un plugin sans demande explicite.
- Si l'utilisateur répond oui, guider vers Administration > Plugins > Marketplaces > Synchroniser maintenant. Ne pas prétendre avoir effectué l'action sans outil effectif.

## Poursuite du travail

Après le contrôle, poursuivre la demande de développement. Signaler toute différence avant les opérations qui dépendent du comportement potentiellement obsolète.
