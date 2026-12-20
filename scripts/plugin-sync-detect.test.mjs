import test from "node:test";
import assert from "node:assert/strict";
import { createSyncResult, detectChanges, incrementPatch } from "./plugin-sync-detect.mjs";

const sha = value => value.repeat(40);
const initialState = () => ({
  schema_version: 3,
  last_confirmed_sync: { rpg_manager_local: sha("a"), rpg_manager: sha("b") },
  last_confirmed_versions: { rpg_manager_local: "1.0.2", rpg_manager: "1.0.1" },
  last_confirmed_release_ids: {},
  last_confirmed_at: {}
});

test("increments SemVer patch versions", () => {
  assert.equal(incrementPatch("1.2.3"), "1.2.4");
  assert.equal(incrementPatch("1.2.3-rc.1"), "1.2.4");
  assert.throws(() => incrementPatch("01.2.3"), /Invalid SemVer/);
});

test("returns no changes when both fingerprints match", () => {
  const state = { rpg_manager_local: sha("a"), rpg_manager: sha("b") };
  assert.deepEqual(detectChanges(state, state), []);
});

test("detects only the application whose source changed", () => {
  const previous = { rpg_manager_local: sha("a"), rpg_manager: sha("b") };
  const current = { rpg_manager_local: sha("c"), rpg_manager: sha("b") };
  assert.deepEqual(detectChanges(previous, current), ["rpg_manager_local"]);
});

test("prepares a patch release only for the changed plugin", () => {
  const result = createSyncResult(initialState(), {
    rpg_manager_local: sha("c"),
    rpg_manager: sha("b")
  }, {});
  assert.deepEqual(result.report.changed, ["rpg_manager_local"]);
  assert.deepEqual(result.report.plan.map(item => [item.app, item.current_version, item.next_version]), [
    ["rpg_manager_local", "1.0.2", "1.0.3"]
  ]);
  assert.equal(result.report.publication_automated, false);
});

test("prepares independent patch releases when both sources change", () => {
  const result = createSyncResult(initialState(), {
    rpg_manager_local: sha("c"),
    rpg_manager: sha("d")
  }, {});
  assert.deepEqual(result.report.plan.map(item => item.next_version), ["1.0.3", "1.0.2"]);
});

test("does not advance state without a matching version and release ID", () => {
  const previousState = initialState();
  const result = createSyncResult(previousState, {
    rpg_manager_local: sha("c"),
    rpg_manager: sha("d")
  }, {
    rpg_manager_local: { confirmed: true, version: "1.0.4", source_sha: sha("c"), release_id: "rel-1" },
    rpg_manager: { confirmed: true, version: "1.0.2", source_sha: sha("d"), release_id: "" }
  });
  assert.equal(result.report.sync_confirmed, false);
  assert.deepEqual(result.state, previousState);
  assert.deepEqual(result.report.pending, ["rpg_manager_local", "rpg_manager"]);
});

test("records one plugin only after its planned version and release ID are attested", () => {
  const previousState = initialState();
  const result = createSyncResult(previousState, {
    rpg_manager_local: sha("c"),
    rpg_manager: sha("d")
  }, {
    rpg_manager_local: { confirmed: true, version: "1.0.3", source_sha: sha("c"), release_id: "release-local-3" }
  }, "2026-12-20T00:00:00.000Z");
  assert.deepEqual(result.report.confirmed, ["rpg_manager_local"]);
  assert.deepEqual(result.report.pending, ["rpg_manager"]);
  assert.equal(result.state.last_confirmed_sync.rpg_manager_local, sha("c"));
  assert.equal(result.state.last_confirmed_versions.rpg_manager_local, "1.0.3");
  assert.equal(result.state.last_confirmed_release_ids.rpg_manager_local, "release-local-3");
  assert.equal(result.state.last_confirmed_sync.rpg_manager, sha("b"));
});

test("does not claim that a supplied release ID was technically verified", () => {
  const result = createSyncResult(initialState(), {
    rpg_manager_local: sha("c"),
    rpg_manager: sha("b")
  }, {
    rpg_manager_local: { confirmed: true, version: "1.0.3", source_sha: sha("c"), release_id: "operator-provided-id" }
  });
  assert.equal(result.report.release_verified, false);
  assert.match(result.report.reason, /cannot independently verify/);
});

test("rejects a release attestation for a different source fingerprint", () => {
  const previousState = initialState();
  const result = createSyncResult(previousState, {
    rpg_manager_local: sha("c"),
    rpg_manager: sha("b")
  }, {
    rpg_manager_local: {
      confirmed: true,
      version: "1.0.3",
      source_sha: sha("a"),
      release_id: "release-local-3"
    }
  });
  assert.equal(result.report.sync_confirmed, false);
  assert.deepEqual(result.state, previousState);
});

test("does not prepare a second release for an already confirmed source", () => {
  const first = createSyncResult(initialState(), {
    rpg_manager_local: sha("c"),
    rpg_manager: sha("d")
  }, {
    rpg_manager_local: {
      confirmed: true,
      version: "1.0.3",
      source_sha: sha("c"),
      release_id: "release-local-3"
    }
  });
  const second = createSyncResult(first.state, {
    rpg_manager_local: sha("c"),
    rpg_manager: sha("d")
  }, {});
  assert.deepEqual(second.report.changed, ["rpg_manager"]);
  assert.deepEqual(second.report.plan.map(item => item.app), ["rpg_manager"]);
});
