# Architecture cible

## Objectif

RPG Manager est un plugin ChatGPT privé consacré au développement technique du dépôt `dasbap/jeux_RPG`. Le périmètre actuel est exclusivement le code source. Le game design et les modifications de contenu (PNJ, quêtes, économie, objets, cartes et événements) sont reportés à une phase ultérieure.

## Périmètre CODE

Responsabilités : architecture, modules, API, client/serveur, réseau P2P, moteur, persistance, bases de données, migrations, sécurité, performances, corrections, tests, CI et documentation technique.

## Cycle de développement

1. Inspecter le dépôt, les instructions, la branche et l'état de travail.
2. Lire le code concerné, les dépendances, les tests et les conventions.
3. Définir les critères d'acceptation et les risques.
4. Créer une branche dédiée, sans modifier directement `main` ou `prod`.
5. Implémenter le changement dans l'architecture existante.
6. Ajouter les tests de régression et couvrir les cas limites.
7. Exécuter les validations pertinentes et examiner les résultats réels.
8. Examiner le diff, la sécurité, les régressions et la documentation.
9. Mettre à jour issues/PR lorsque demandé ou autorisé.
10. Rapporter les fichiers, branche, commits/PR, tests et limites restantes.

## Contraintes d'exploitation

- Dépôt du jeu : `dasbap/jeux_RPG`.
- Dépôt du plugin : `dasbap/RPG-Manager`.
- Aucun déploiement, preview, test ou vérification sur Vercel tant que le projet Vercel du jeu est en maintenance.
- Le site Vercel n'est pas le runtime du jeu.
- Pas de Redis ni d'infrastructure payante sans approbation.
- Respecter les choix techniques réellement présents dans le dépôt ; vérifier l'état de Cloudflare D1 avant toute hypothèse.
- Ne jamais affaiblir l'authentification, les autorisations ou la RLS.
- Pas de secrets dans les commits, logs ou réponses.
- Demander confirmation avant toute opération destructive, migration irréversible, modification de production, fusion ou déploiement.

## Évolution future

Le mode JEU pourra être ajouté dans une version ultérieure, avec ses propres outils, validations et autorisations. Il ne fait pas partie du périmètre de la version actuelle.
