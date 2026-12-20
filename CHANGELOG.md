# Changelog

Les versions suivent Semantic Versioning 2.0.0.

- MAJOR : changement incompatible de l'API MCP ou du comportement contractuel.
- MINOR : nouvel outil ou fonctionnalité compatible.
- PATCH : correction compatible ou amélioration interne sans changement de contrat.

## 0.1.1 - 2026-12-20

- Aligne la version du serveur MCP local sur le manifeste du plugin.
- Charge la version du serveur depuis le package.json au lieu de la dupliquer dans le code.
- Ajoute une validation SemVer et un outil MCP de diagnostic de version.
