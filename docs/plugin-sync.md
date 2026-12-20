# Synchronisation des plugins ChatGPT

Le workflow `.github/workflows/sync-chatgpt-plugins.yml` détecte les changements après chaque push sur `main`. Il peut aussi être lancé manuellement depuis `main`.

## Sources et versions suivies

- `rpg_manager_local` : empreinte de l'arbre Git `local-server/` dans ce dépôt ; plugin `plugin_asdk_app_6b26e6c83c648191b8e31f16dcb999de`.
- `rpg_manager` : empreinte du dernier commit de la branche par défaut de `dasbap/jeux_RPG`, découverte dynamiquement ; plugin `plugin_asdk_app_6b26d624ebe8819192959be36b4427bc`.

L'état conserve séparément l'empreinte, la version SemVer et le dernier release ID attesté pour chaque plugin. Les versions initiales connues sont RPG Manager Local `1.0.2` et RPG Manager `1.0.1`.

## Détection et préparation

Les sources sont comparées indépendamment à `.github/plugin-sync-state.json`. Seuls les plugins modifiés apparaissent dans le plan de release. Pour chacun, le workflow calcule le prochain patch SemVer et génère `plugin-sync-plan.json` et `plugin-sync-report.json`, publiés comme artefact GitHub Actions pendant 30 jours.

Une modification de `local-server/` ne fait pas évoluer le plan de RPG Manager ; un changement du dépôt `jeux_RPG` ne fait pas évoluer celui de RPG Manager Local. Si les deux sources changent, les deux plans sont produits.

## Publication et confirmation

Le connecteur Plugin Creator expose la publication depuis ChatGPT via une archive téléversée par l'hôte et un release ID courant. Aucune API/CLI officielle utilisable directement depuis GitHub Actions n'est configurée. Le workflow ne tente donc pas d'appeler un endpoint privé, ne publie pas les plugins et ne prétend pas vérifier techniquement une release.

Après publication manuelle de la version prévue dans Plugin Creator, lancer le workflow manuellement sur `main`, cocher uniquement le plugin réellement publié et fournir :
- la version exacte calculée dans l'artefact ;
- le SHA source exact affiché dans l'artefact ;
- le release ID retourné par Plugin Creator.

Le script refuse d'avancer l'état si la version ne correspond pas au plan, si le SHA source fourni ne correspond plus à la source courante ou si le release ID est absent. Cette étape est une attestation opérateur : le release ID fourni est conservé, mais `release_verified` reste toujours `false`, car le workflow ne peut pas interroger Plugin Creator. Les deux plugins sont confirmés indépendamment. Un échec ou une confirmation incomplète laisse l'empreinte et la version précédentes intactes, ce qui permet de relancer le processus.

## Idempotence et concurrence

Les exécutions sont sérialisées par un groupe de concurrence GitHub Actions. Le commit d'état est ignoré par le déclencheur `push`. Une seconde exécution sans changement confirmé ne prépare aucune nouvelle version.

## Tests

```sh
node --test scripts/plugin-sync-detect.test.mjs
```
