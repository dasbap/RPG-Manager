---
name: "rpg-manager-local-marketplace-release"
description: "Use this skill whenever updating, versioning, packaging, publishing, or synchronizing the RPG Manager Local plugin with the ChatGPT Marketplace. It automates the release workflow by reviewing GitHub changes, determining the appropriate SemVer increment based on functional scope rather than commit or push count, updating plugin manifests, validating skills and plugin files, preparing a complete package while preserving existing app configuration and bindings, publishing through Plugin Creator, and verifying the published release against the GitHub source."
---

# RPG Manager Local — Marketplace Release

## Objective

Publish a new RPG Manager Local plugin version from the canonical `dasbap/RPG-Manager` repository, then verify the release actually registered in Plugin Creator.

A change to `main`, a successful GitHub workflow, or a collector report does not by itself prove that the Marketplace plugin has been updated.

## Sources of Truth

- Canonical source: `plugins/rpg-manager-local/` on `main`.
- Package version: `plugins/rpg-manager-local/.codex-plugin/plugin.json`.
- Collector state: `.github/plugin-sync-state.json` and `plugin-sync-report.json`.
- Published version: Plugin Creator metadata and current release.
- App identity: existing `.app.json` and plugin manifest.

Never confuse the Marketplace plugin version with `local-server/package.json`.

## Standard Procedure

### 1. Inspect Before Making Changes

1. Read the `local-agent-auto` skill.
2. Read the Plugin Creator `update-plugin` skill.
3. Identify the repository, branch, and Git status.
4. Read the manifest, `.app.json`, all packaged skills, and Plugin Creator metadata.
5. Record the exact `plugin_id`, `current_release_id`, scope, and package name.
6. Compare local files with `main`. Do not use a feature branch as the publication source unless explicitly requested.
7. If the Plugin Creator release already matches the target version and its files are correct, do not republish.

### 2. Determine the Version

Use SemVer `MAJOR.MINOR.PATCH` and assess the overall functional changes since the last published release, not the number of commits, pushes, or merges.

- PATCH: bug fixes, documentation, metadata, or compatible internal improvements without a significant new capability.
- MINOR: new backward-compatible capabilities, workflows, skills, or functional extensions.
- MAJOR: breaking compatibility changes, contract changes, removals, or changes requiring migration.

A single set of changes prepared in one PR must keep the same version across successive pushes. Never increment the version for every push.

Compare the source version with the latest actually published release. Never downgrade. If the source manifest already has a higher version, preserve it when appropriate; otherwise determine a consistent version and explain discrepancies before publishing.

### 3. Prepare the Update Archive

1. Start from the files on `main` and the files actually published.
2. Strictly preserve plugin identity: `plugin_id`, technical package name, App ID, App binding, MCP configuration, permissions, presentation, and scope.
3. Preserve all existing skills and files. Never implicitly delete files.
4. Update the necessary files and synchronize all manifests that contain a version.
5. Build a ZIP or tar.gz archive outside the plugin directory. Use exact relative paths at the plugin root, without an extra parent directory.
6. For overlay updates, include the manifest and modified files. Omitted files are preserved by Plugin Creator. Only use `delete_paths` for explicitly intended and verified deletions.
7. Reopen and validate the archive: paths, contents, valid JSON, valid YAML frontmatter, expected version, preserved identity, and presence of every new skill.

### 4. Publish Through Plugin Creator

Call `update_plugin` using:
- The exact `plugin_id`, never the manifest's `dev-...` package name.
- The absolute archive path.
- The latest `current_release_id` retrieved when inspecting the plugin files.
- Only the explicitly required `delete_paths`.

Never publish using an outdated `expected_release_id`. If the release changes during preparation, reread the source and rebuild the archive. Do not retry blindly.

A successful tool response must provide a version, a new release ID, and a plugin URL. Without a confirmed success response, never claim publication is complete.

### 5. Verify After Publication

1. Read Plugin Creator metadata again.
2. Read the published file inventory and contents again.
3. Verify the current version, new release ID, identity, App bindings, and every expected skill.
4. Verify that unrelated files are still present.
5. Explicitly distinguish:
   - Files synchronized to GitHub.
   - Archive prepared.
   - Release registered in Plugin Creator.
   - Update actually reloaded by the client.

Publishing through Plugin Creator does not prove that the user's client has reloaded the release. Guide the user through reloading only for this final verification.

## Regression Prevention Rules

- Never treat `pending_marketplace_collector` as a completed publication.
- Never accidentally republish an installed version when GitHub contains a newer version.
- Never build an archive from an outdated manifest or an unverified branch.
- Never replace the App identity with the technical manifest package name.
- Never rebuild a complete package when a targeted overlay is sufficient; preserve binary and unread files.
- Never claim that a release is available to the client without verification.
- Do not commit, push, merge, or modify `main` without explicit authorization.

## Final Report

Report the source version, previous and new Plugin Creator versions, release ID, added or modified files, completed checks, and anything remaining to verify on the client side. Provide the plugin URL returned by Plugin Creator.