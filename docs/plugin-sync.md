# Synchronisation des plugins ChatGPT

Le workflow `.github/workflows/sync-chatgpt-plugins.yml` détecte les changements après chaque push sur `main`. Il peut aussi être lancé manuellement depuis `main`.

## Sources surveillées

- `RPG Manager Local` : empreinte de l'arbre Git `local-server/` dans ce dépôt.
- `RPG Manager` : empreinte du dernier commit de la branche par défaut de `dasbap/jeux_RPG`, découverte dynamiquement via l'API GitHub.

Le dépôt `dasbap/jeux_RPG` est public. Sa lecture ne dépend donc pas d'un accès inter-dépôts privé accordé au `GITHUB_TOKEN`.

## Détection et confirmation

Les deux empreintes sont comparées indépendamment à `.github/plugin-sync-state.json`.

Un push sur `main` ne modifie jamais l'état confirmé. Si des changements sont détectés, le workflow publie un rapport et signale les plugins qui nécessitent une synchronisation Marketplace.

Après avoir effectué la synchronisation dans ChatGPT (`Administration > Plugins > Marketplaces > Synchroniser maintenant`), lancer le workflow manuellement depuis `main` avec l'entrée `confirm_sync` activée. Cette confirmation est une attestation explicite de l'opérateur : le workflow enregistre alors les empreintes des deux sources et la date de confirmation. Le commit automatique de l'état est ignoré par le déclencheur `push` pour éviter une exécution récursive.

Le workflow refuse d'enregistrer l'état confirmé depuis une exécution lancée sur une branche autre que `main`.

## Limite de publication

Ce workflow ne publie pas les plugins, n'incrémente pas leurs versions Marketplace et ne vérifie pas automatiquement une release. Aucune API ou CLI officielle de publication Plugin Creator n'est configurée pour GitHub Actions dans ce projet.

La détection et la confirmation de synchronisation sont donc séparées : l'état ne progresse qu'après une confirmation manuelle explicite, jamais simplement parce que le workflow a été exécuté.

## Tests

```sh
node --test scripts/plugin-sync-detect.test.mjs
```
