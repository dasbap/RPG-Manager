# Synchronisation des plugins ChatGPT

Le workflow `.github/workflows/sync-chatgpt-plugins.yml` s'exécute après chaque push sur `main` et peut aussi être lancé manuellement.

## Sources surveillées

- `RPG Manager Local` : arbre Git `local-server/` dans ce dépôt.
- `RPG Manager` : dernier commit de `dasbap/jeux_RPG:master`.

Les deux empreintes sont comparées indépendamment à `.github/plugin-sync-state.json`. Le script `scripts/plugin-sync-detect.mjs` produit un rapport et ne modifie jamais l'état de synchronisation.

## Limite de publication

Le connecteur Plugin Creator permet actuellement de publier une archive via une action ChatGPT authentifiée, mais aucune API ou CLI officielle appelable depuis GitHub Actions n'est disponible dans l'environnement du projet. Le workflow est donc volontairement un précontrôle : il détecte les changements et publie un rapport d'artefact, mais ne fabrique pas une fausse confirmation de publication, n'incrémente pas les versions Marketplace et ne modifie pas `last_successful_sync`.

La synchronisation complète (incrément SemVer, publication, lecture de la release puis mise à jour atomique de l'état) nécessite un mécanisme officiel de publication utilisable depuis CI. Tant que ce mécanisme n'est pas disponible, les sources modifiées restent détectées à chaque exécution, ce qui évite de perdre une publication en attente.

## Tests

```sh
node --test scripts/plugin-sync-detect.test.mjs
```
