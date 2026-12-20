---
name: rpg-manager-local-plugin-update
description: "Mettre à jour et publier correctement le plugin RPG Manager Local : synchroniser main, modifier les sources canoniques, incrémenter la version du package, vérifier les artefacts synchronisés et confirmer la présence des changements sur le dépôt GitHub distant."
---

# Mise à jour du plugin RPG Manager Local

## Objectif

Une mise à jour du plugin n'est terminée que lorsque les sources, les skills empaquetés et le manifeste de version sont cohérents et que les changements sont présents sur le dépôt GitHub distant.

Mettre uniquement la branche locale à jour depuis `main` ne constitue pas une mise à jour du plugin.

Ne jamais annoncer qu'un plugin est publié ou chargé par ChatGPT sur la seule base d'un changement local ou d'un commit GitHub.

## 1. Lire les procédures et vérifier l'environnement

Avant toute intervention :

1. Lire le skill `local-agent-auto` et appliquer ses règles d'autonomie.
2. Lire le skill `rpg-manager-local-version-guard`.
3. Identifier le dépôt local, la branche active, le remote et l'état Git.
4. Vérifier si le dépôt local est propre. Ne jamais écraser ou inclure des changements préexistants qui ne font pas partie de la demande.
5. Lire les manifestes, le workflow de synchronisation Marketplace et le script de synchronisation concernés.
6. Identifier la dernière version du package sur le `main` distant et la comparer à la version locale.

Si l'accès au dépôt distant ou les droits Git sont indisponibles, signaler précisément le blocage. Ne pas présenter une mise à jour locale comme achevée.

## 2. Synchroniser la base distante

Pour une mise à jour fondée sur `main` :

1. Récupérer les références distantes.
2. Vérifier l'état de `origin/main`.
3. Mettre à jour la branche de travail depuis le `main` distant sans perdre de changements.
4. Créer ou utiliser une branche dédiée à la modification.
5. Ne jamais développer directement sur `main`.

Ne pas supposer que la branche locale `main` est à jour parce qu'elle est propre.

## 3. Modifier les sources canoniques

Les sources canoniques du plugin sont notamment :

- Serveur MCP : `local-server/`.
- Skills RPG Manager Local : `skills/rpg-manager-local-auto/`, `skills/rpg-manager-local-tunnel/`, `skills/rpg-manager-local-version-guard/` et les autres skills canoniques déclarés dans `scripts/plugin-sync-detect.mjs`.
- Configuration et ressources du package : `plugins/rpg-manager-local/`.

Pour ajouter ou modifier un skill :

1. Modifier sa source canonique sous `skills/`.
2. Déclarer explicitement le couple source/destination dans `PLUGINS.rpg_manager_local.skills` de `scripts/plugin-sync-detect.mjs`.
3. Ajouter le nouveau chemin source au calcul d'empreinte dans `.github/workflows/sync-chatgpt-plugins.yml`.
4. Ajouter le chemin aux contrôles de version obligatoires de `scripts/plugin-version-bump-guard.mjs`.
5. Vérifier que le workflow copie le skill vers `plugins/rpg-manager-local/skills/`.
6. Ne pas modifier uniquement la copie empaquetée si la source canonique existe.

Le package empaqueté doit contenir les mêmes contenus que les sources canoniques après exécution du synchroniseur.

## 4. Incrémenter obligatoirement la version du package

Le manifeste faisant autorité pour la version Marketplace de RPG Manager Local est :

`plugins/rpg-manager-local/.codex-plugin/plugin.json`

**La version est définie une seule fois par PR, pas par commit ni par push.** Tous les commits et pushes successifs d'une même PR conservent le même numéro de version. Ne jamais incrémenter la version simplement parce qu'un nouveau push est effectué.

Avant le premier push de la PR :

1. Lire la version du manifeste sur `main` distant, qui sert de référence pour cette PR.
2. Évaluer l'impact cumulé de tous les changements prévus dans la PR, pas uniquement le dernier commit.
3. Choisir une seule nouvelle version SemVer adaptée à cet impact.
4. Inscrire cette version dans le manifeste et la conserver pour tous les pushes suivants de cette PR.
5. Vérifier que le manifeste JSON reste valide.
6. Ne pas confondre cette version avec `local-server/package.json`, qui identifie le serveur MCP et possède son propre cycle de version.

### Choisir le niveau SemVer

Pour une version stable `MAJOR.MINOR.PATCH` :

- **PATCH** (`x.y.Z`) : corrections de bugs, correctifs de sécurité, ajustements internes ou documentation/skills sans changement fonctionnel incompatible.
- **MINOR** (`x.Y.0`) : nouvelles fonctionnalités ou capacités rétrocompatibles, nouveau skill, nouvel outil ou extension du comportement existant.
- **MAJOR** (`X.0.0`) : rupture de compatibilité, suppression ou changement incompatible d'un outil, d'un contrat, d'une configuration ou d'un comportement public.

En cas de plusieurs types de changements dans la même PR, retenir le niveau le plus élevé requis. Ne pas incrémenter plusieurs fois pour plusieurs changements regroupés dans la même PR.

Si la PR est divisée en plusieurs PR indépendantes, chacune possède sa propre décision de version par rapport à sa branche cible.

Le check GitHub `Require RPG Manager Local version bump` compare la version finale de la PR à celle de sa branche cible. Il doit rester réussi pendant les pushes successifs tant que la version de la PR reste strictement supérieure à la version de base. Il ne demande pas une nouvelle augmentation à chaque push. Si des sources du plugin changent sans augmentation par rapport à la base de la PR, celle-ci doit rester bloquée et ne doit pas être fusionnée.

Ne pas augmenter artificiellement la version pour un changement qui ne modifie pas le package.

## 5. Synchroniser et vérifier le package

Avant la PR, vérifier les éléments suivants :

- Tous les skills canoniques déclarés sont copiés vers le package.
- Les fichiers du package correspondent aux sources attendues.
- Le manifeste contient la version choisie une seule fois pour cette PR ; les nouveaux commits ne provoquent aucune augmentation supplémentaire.
- Le synchroniseur conserve cette version déjà augmentée ; il ne doit pas la ré-incrémenter une seconde fois après la fusion.
- Les tests du synchroniseur et du contrôle SemVer passent.
- Les tests et le typecheck du serveur MCP passent si le serveur a été modifié.
- Le diff ne contient aucun fichier généré ou changement sans rapport.

Si un contrôle échoue, corriger la cause et relancer les contrôles concernés.

## 6. Publier les changements sur le dépôt distant

Une mise à jour locale ne suffit jamais.

1. Examiner le diff complet.
2. Créer un commit sur la branche dédiée.
3. Pousser cette branche vers le dépôt GitHub distant.
4. Créer ou mettre à jour une PR vers `main`.
5. Attendre la réussite des checks requis, notamment `Require RPG Manager Local version bump` et `Validate plugin packages`.
6. Ne fusionner que si la fusion est autorisée par les règles du dépôt et si tous les checks requis réussissent.
7. Ne jamais contourner une protection de branche.

Si le push, la PR ou la fusion ne sont pas possibles avec les autorisations disponibles, conserver l'état exact et expliquer ce qui manque. Ne jamais affirmer que le distant a été mis à jour sans confirmation du serveur GitHub.

## 7. Vérifier la synchronisation après fusion

Après la fusion :

1. Lire le dernier commit de `main` sur GitHub et vérifier qu'il contient la PR.
2. Vérifier le manifeste Marketplace sur le `main` distant et confirmer la nouvelle version.
3. Vérifier le workflow `Synchronize ChatGPT Marketplace packages`.
4. Vérifier son résultat et les commits automatiques éventuels.
5. Vérifier `.github/plugin-sync-state.json` et `plugin-sync-report.json`.
6. Vérifier que le package distant contient le skill empaqueté attendu et que son manifeste conserve la version prévue.
7. Si le workflow automatique a échoué ou n'a pas encore terminé, poursuivre le suivi ou signaler explicitement que la synchronisation distante reste en attente.

Le commit de la PR et le commit automatique du collecteur sont deux opérations distinctes. Vérifier les deux lorsqu'ils sont attendus.

## 8. Distinguer synchronisation GitHub et chargement Marketplace

Trois états ne doivent jamais être confondus :

- **Sources locales modifiées** : changements présents uniquement dans le dossier de travail.
- **Package synchronisé sur GitHub** : manifeste, skills empaquetés et état du collecteur présents sur `main` distant.
- **Package publié et chargé par ChatGPT** : état qui nécessite une preuve distincte fournie par le collecteur Marketplace ou le runtime ChatGPT.

Un rapport indiquant `pending_marketplace_collector` ne prouve pas une publication terminée. Une version présente dans le manifeste GitHub ne prouve pas que ChatGPT l'a déjà chargée.

Ne jamais déduire la version réellement chargée par GPT à partir de Git, du manifeste, de `package.json` ou de `serverInfo.version`. Utiliser uniquement une source runtime explicitement prévue à cet effet ; si elle retourne `unavailable`, indiquer cette limite.

## 9. Rapport final

Présenter séparément :

- Branche de travail et PR.
- Fichiers et sources modifiés.
- Version précédente et nouvelle version du package.
- Résultat des tests et checks GitHub.
- Commit distant de la PR et commit de synchronisation automatique, s'ils existent.
- Version du manifeste vérifiée sur `main` distant.
- État du collecteur Marketplace.
- État de chargement GPT uniquement s'il existe une preuve runtime.

Ne dire « plugin mis à jour » que si les changements et la version sont confirmés sur le dépôt distant. Préciser si la publication Marketplace ou le chargement ChatGPT restent à confirmer.
