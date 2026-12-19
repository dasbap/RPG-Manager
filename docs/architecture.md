# Architecture cible

## Objectif

RPG Manager est un plugin ChatGPT privé pour travailler sur le jeu `dasbap/jeux_RPG`. Il expose deux domaines de travail distincts : le développement technique du moteur et la création/maintenance du contenu du jeu.

## Mode CODE

Responsabilités : code source, architecture, API, client/serveur, réseau P2P, persistance, migrations, sécurité, performances, tests, CI et documentation.

Cycle recommandé :
1. Inspecter le dépôt et les conventions.
2. Créer une branche dédiée.
3. Définir le changement et les critères d'acceptation.
4. Implémenter et ajouter des tests.
5. Exécuter les validations disponibles.
6. Examiner le diff et produire un rapport.
7. Ouvrir une PR uniquement si demandé ou autorisé.

## Mode JEU

Responsabilités : PNJ, comportements, dialogues, quêtes, économie, marchands, objets, équipements, artisanat, cartes, zones, bâtiments, événements et équilibrage.

Cycle recommandé :
1. Inspecter les schémas, éditeurs, données et validateurs existants.
2. Identifier les entités et références affectées.
3. Préserver la cohérence du monde et sauvegarder avant les changements destructifs.
4. Modifier les données via les systèmes de contenu existants.
5. Exécuter les validations et tests de cohérence.
6. Rapporter les entités touchées et les résultats.

## Frontière entre les modes

Le mode JEU ne doit pas modifier le moteur pour contourner l'absence d'une capacité. Il signale la capacité manquante et demande l'autorisation de passer en mode CODE. Le mode CODE peut créer une nouvelle capacité éditoriale ; une fois livrée, le mode JEU peut l'utiliser.

## Contraintes d'exploitation

- Le dépôt du jeu est `dasbap/jeux_RPG`.
- Le dépôt de ce plugin est `dasbap/RPG-Manager`.
- Aucun déploiement ou test Vercel tant que le projet Vercel du jeu est en maintenance.
- Pas de Redis ni d'infrastructure payante sans approbation.
- Pas de modification directe de production sans autorisation explicite.
- Toute affirmation de test doit être étayée par une exécution réelle.
