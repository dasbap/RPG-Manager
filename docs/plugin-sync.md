# Synchronisation automatique des plugins Marketplace

Le workflow .github/workflows/sync-chatgpt-plugins.yml maintient les packages Marketplace du dépôt. Il s'exécute après les changements locaux pertinents, toutes les 15 minutes pour détecter les changements du dépôt externe dasbap/jeux_RPG, et à la demande.

## Responsabilités

- GitHub Actions détecte les changements de sources et met à jour les packages du dépôt.
- Le workflow incrémente séparément la version patch de chaque plugin modifié, synchronise ses Skills canoniques et persiste les empreintes sources.
- Le collecteur Marketplace consomme ensuite les changements du dépôt selon sa propre fréquence et ses règles. Le workflow ne prétend pas avoir exécuté ni vérifié le passage du collecteur.

## Sources suivies

- RPG Manager Local : arbre Git de local-server/, Skill du tunnel skills/rpg-manager-local-tunnel/ et Skill de contrôle de version skills/rpg-manager-local-version-guard/.
- RPG Manager : commit de la branche par défaut de dasbap/jeux_RPG, Skill de développement skills/rpg-manager-code/, Skill de contrôle de version skills/rpg-manager-version-guard/ et manifeste racine plugin.json.

Le dépôt externe est interrogé à chaque exécution planifiée. Si jeux_RPG est privé, configurer le secret GitHub Actions JEUX_RPG_READ_TOKEN avec un accès en lecture au dépôt. Sans ce secret, l'API publique doit pouvoir lire les métadonnées et le commit de la branche par défaut.

## Mise à jour des packages

Les packages résident sous plugins/rpg-manager et plugins/rpg-manager-local. Les fichiers .app.json et les identifiants d'application existants sont conservés. Le workflow synchronise les Skills depuis les dossiers canoniques du dépôt et modifie uniquement le champ version du manifeste du plugin concerné.

Une source inchangée ne provoque aucune incrémentation. Les deux plugins peuvent être mis à jour indépendamment ou ensemble. L'état est conservé dans .github/plugin-sync-state.json.

## Collecteur Marketplace

Le manifeste .agents/plugins/marketplace.json expose les deux packages locaux. La mise à jour des fichiers dans Git rend la nouvelle version disponible au collecteur ; la récupération effective par le collecteur doit être confirmée dans l'interface d'administration Marketplace. Le workflow ne simule pas cette confirmation.

## Contrôle au démarrage des Skills

Chaque package déclare explicitement son dossier skills/. Les Skills de contrôle de version comparent la version du package avec la version réellement installée lorsqu'un outil fiable permet de la lire. Elles ne confondent pas la version du package avec celle du serveur ou le SHA du dépôt. Si la version installée n'est pas accessible, le résultat reste « statut inconnu ».

## Tests

node --test scripts/plugin-sync-detect.test.mjs scripts/marketplace-validation.test.mjs
