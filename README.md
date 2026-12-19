# RPG Manager

Plugin privé ChatGPT dédié au projet [dasbap/jeux_RPG](https://github.com/dasbap/jeux_RPG).

## Deux modes de travail

### Mode CODE
Développement du code source : architecture, moteur, client/serveur, réseau P2P, persistance, migrations, sécurité, performances, tests et documentation.

### Mode JEU
Création et modification du contenu et des règles : PNJ, comportements, dialogues, quêtes, économie, marchands, objets, équipements, artisanat, cartes, zones, bâtiments, événements et équilibrage.

## Principes

- Les deux modes ont des périmètres et des règles distincts.
- Le mode JEU privilégie les systèmes de contenu existants et les modifications de données validables.
- Le mode CODE intervient lorsqu'une capacité du moteur doit être créée ou corrigée.
- Les changements techniques se font sur une branche dédiée, jamais directement sur `main` ou `prod`.
- Les tests doivent être réellement exécutés avant d'être annoncés comme réussis.
- Pas de déploiement ni de test Vercel : le projet Vercel du jeu est en maintenance.
- Pas de Redis ni d'infrastructure payante sans autorisation explicite.

## Structure

```
plugin.json
skills/
  rpg-manager/
    SKILL.md
docs/
  architecture.md
```

## Installation et version

Le plugin ChatGPT est privé. Le paquet source est versionné dans ce dépôt. La version initiale est `0.1.0`.

La connexion à GitHub reste nécessaire pour que l'assistant puisse lire et modifier le dépôt du jeu. Le plugin fournit les procédures et règles de travail ; il ne crée pas à lui seul un serveur MCP ni des permissions GitHub.
