import test from "node:test";
import assert from "node:assert/strict";
import { compareVersions, hasLocalPluginSourceChanges, validateVersionBump } from "./plugin-version-bump-guard.mjs";

test("compares SemVer versions correctly", () => {
  assert.equal(compareVersions("1.0.7", "1.0.6"), 1);
  assert.equal(compareVersions("1.1.0", "1.0.99"), 1);
  assert.equal(compareVersions("2.0.0", "1.99.99"), 1);
  assert.equal(compareVersions("1.0.6", "1.0.6"), 0);
  assert.equal(compareVersions("1.0.6-beta.2", "1.0.6-beta.1"), 1);
  assert.equal(compareVersions("1.0.6", "1.0.6-rc.1"), 1);
});

test("detects RPG Manager Local source changes", () => {
  assert.equal(hasLocalPluginSourceChanges(["local-server/src/index.js"]), true);
  assert.equal(hasLocalPluginSourceChanges(["skills/rpg-manager-local-auto/SKILL.md"]), true);
  assert.equal(hasLocalPluginSourceChanges(["plugins/rpg-manager-local/.app.json"]), true);
  assert.equal(hasLocalPluginSourceChanges(["plugins/rpg-manager-local/.codex-plugin/plugin.json"]), false);
  assert.equal(hasLocalPluginSourceChanges(["README.md"]), false);
});

test("requires a strictly higher package version when plugin sources change", () => {
  assert.deepEqual(validateVersionBump({
    changedFiles: ["local-server/src/index.js"],
    previousVersion: "1.0.6",
    nextVersion: "1.0.7"
  }), { required: true, valid: true, previousVersion: "1.0.6", nextVersion: "1.0.7" });
  assert.equal(validateVersionBump({
    changedFiles: ["local-server/src/index.js"],
    previousVersion: "1.0.6",
    nextVersion: "1.0.6"
  }).valid, false);
  assert.deepEqual(validateVersionBump({
    changedFiles: ["README.md"],
    previousVersion: "1.0.6",
    nextVersion: "1.0.6"
  }), {
    required: false,
    valid: true,
    previousVersion: "1.0.6",
    nextVersion: "1.0.6"
  });
});

test("accepts the same PR version across successive pushes", () => {
  const changedFiles = ["local-server/src/index.js", "skills/rpg-manager-local-plugin-update/SKILL.md"];
  const firstPush = validateVersionBump({ changedFiles, previousVersion: "1.0.6", nextVersion: "1.0.7" });
  const laterPush = validateVersionBump({ changedFiles, previousVersion: "1.0.6", nextVersion: "1.0.7" });
  assert.equal(firstPush.valid, true);
  assert.equal(laterPush.valid, true);
  assert.equal(laterPush.nextVersion, firstPush.nextVersion);
});

test("rejects a package version downgrade even when only the manifest changes", () => {
  assert.deepEqual(validateVersionBump({
    changedFiles: ["plugins/rpg-manager-local/.codex-plugin/plugin.json"],
    previousVersion: "1.1.0",
    nextVersion: "1.0.9"
  }), {
    required: false,
    valid: false,
    previousVersion: "1.1.0",
    nextVersion: "1.0.9"
  });
});

test("allows an unchanged version when only the manifest changes", () => {
  assert.deepEqual(validateVersionBump({
    changedFiles: ["plugins/rpg-manager-local/.codex-plugin/plugin.json"],
    previousVersion: "1.1.0",
    nextVersion: "1.1.0"
  }), {
    required: false,
    valid: true,
    previousVersion: "1.1.0",
    nextVersion: "1.1.0"
  });
});

test("rejects a source change without a version increase", () => {
  assert.equal(validateVersionBump({
    changedFiles: ["local-server/src/index.js"],
    previousVersion: "1.1.0",
    nextVersion: "1.1.0"
  }).valid, false);
});
