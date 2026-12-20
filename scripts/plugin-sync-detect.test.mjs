import test from "node:test";
import assert from "node:assert/strict";
import { createSyncResult, detectChanges, incrementPatch } from "./plugin-sync-detect.mjs";

const hash = value => value.repeat(40);
const state = () => ({
  schema_version: 4,
  last_synced_sources: { rpg_manager_local: hash("a"), rpg_manager: hash("b") },
  last_synced_versions: { rpg_manager_local: "1.0.2", rpg_manager: "1.0.1" },
  last_synced_at: {}
});

test("increments SemVer patch versions", () => {
  assert.equal(incrementPatch("1.2.3"), "1.2.4");
  assert.equal(incrementPatch("1.2.3-rc.1"), "1.2.4");
  assert.throws(() => incrementPatch("01.2.3"), /Invalid SemVer/);
});

test("detects source changes independently", () => {
  assert.deepEqual(detectChanges(
    { rpg_manager_local: hash("a"), rpg_manager: hash("b") },
    { rpg_manager_local: hash("c"), rpg_manager: hash("b") }
  ), ["rpg_manager_local"]);
});

test("updates only the package whose source changed", () => {
  const result = createSyncResult(state(), {
    rpg_manager_local: hash("c"),
    rpg_manager: hash("b")
  }, {
    rpg_manager_local: "1.0.2",
    rpg_manager: "1.0.1"
  }, "2026-12-20T00:00:00.000Z");
  assert.deepEqual(result.changed, ["rpg_manager_local"]);
  assert.deepEqual(result.updates.map(item => [item.app, item.next_version]), [
    ["rpg_manager_local", "1.0.3"]
  ]);
  assert.equal(result.state.last_synced_sources.rpg_manager_local, hash("c"));
  assert.equal(result.state.last_synced_sources.rpg_manager, hash("b"));
});

test("preserves a version already bumped by the pull request", () => {
  const result = createSyncResult(state(), {
    rpg_manager_local: hash("c"),
    rpg_manager: hash("b")
  }, {
    rpg_manager_local: "1.0.7",
    rpg_manager: "1.0.1"
  });
  assert.deepEqual(result.updates.map(item => [item.app, item.next_version]), [
    ["rpg_manager_local", "1.0.7"]
  ]);
});

test("updates both packages independently when both sources change", () => {
  const result = createSyncResult(state(), {
    rpg_manager_local: hash("c"),
    rpg_manager: hash("d")
  }, {
    rpg_manager_local: "1.0.2",
    rpg_manager: "1.0.1"
  });
  assert.deepEqual(result.updates.map(item => item.next_version), ["1.0.3", "1.0.2"]);
});

test("bootstraps an empty synchronization state without bumping package versions", () => {
  const result = createSyncResult({
    schema_version: 4,
    last_synced_sources: {},
    last_synced_versions: {
      rpg_manager_local: "1.0.2",
      rpg_manager: "1.0.1"
    },
    last_synced_at: {}
  }, {
    rpg_manager_local: hash("a"),
    rpg_manager: hash("b")
  }, {
    rpg_manager_local: "1.0.4",
    rpg_manager: "1.0.1"
  }, "2026-12-20T00:00:00.000Z");
  assert.deepEqual(result.changed, []);
  assert.deepEqual(result.updates, []);
  assert.equal(result.report.status, "marketplace_packages_bootstrapped");
  assert.deepEqual(result.state.last_synced_sources, {
    rpg_manager_local: hash("a"),
    rpg_manager: hash("b")
  });
  assert.deepEqual(result.state.last_synced_versions, {
    rpg_manager_local: "1.0.4",
    rpg_manager: "1.0.1"
  });
});

test("does not bump versions when fingerprints are unchanged", () => {
  const previous = state();
  const result = createSyncResult(previous, previous.last_synced_sources, {
    rpg_manager_local: "1.0.2",
    rpg_manager: "1.0.1"
  });
  assert.deepEqual(result.updates, []);
  assert.deepEqual(result.state.last_synced_sources, previous.last_synced_sources);
});
