import test from "node:test";
import assert from "node:assert/strict";
import { createSyncResult, detectChanges } from "./plugin-sync-detect.mjs";

test("returns no changes when both fingerprints match", () => {
  const state = { rpg_manager_local: "a".repeat(40), rpg_manager: "b".repeat(40) };
  assert.deepEqual(detectChanges(state, state), []);
});

test("detects only the application whose source changed", () => {
  const previous = { rpg_manager_local: "a".repeat(40), rpg_manager: "b".repeat(40) };
  const current = { rpg_manager_local: "c".repeat(40), rpg_manager: "b".repeat(40) };
  assert.deepEqual(detectChanges(previous, current), ["rpg_manager_local"]);
});

test("detects both applications independently", () => {
  const previous = { rpg_manager_local: "a".repeat(40), rpg_manager: "b".repeat(40) };
  const current = { rpg_manager_local: "c".repeat(40), rpg_manager: "d".repeat(40) };
  assert.deepEqual(detectChanges(previous, current), ["rpg_manager_local", "rpg_manager"]);
});

test("treats missing confirmed fingerprints as pending initial sync", () => {
  const current = { rpg_manager_local: "a".repeat(40), rpg_manager: "b".repeat(40) };
  const result = createSyncResult({ schema_version: 2, last_confirmed_sync: {} }, current, {});
  assert.deepEqual(result.report.pending, ["rpg_manager_local", "rpg_manager"]);
  assert.equal(result.report.status, "sync_confirmation_required");
  assert.deepEqual(result.state.last_confirmed_sync, {});
});

test("does not advance synchronization state without explicit confirmation", () => {
  const previousState = {
    schema_version: 2,
    last_confirmed_sync: { rpg_manager_local: "a".repeat(40), rpg_manager: "b".repeat(40) }
  };
  const current = { rpg_manager_local: "c".repeat(40), rpg_manager: "d".repeat(40) };
  const result = createSyncResult(previousState, current, {});
  assert.equal(result.report.sync_confirmed, false);
  assert.deepEqual(result.state, previousState);
});

test("confirms one plugin without marking the other plugin synchronized", () => {
  const previousState = {
    schema_version: 2,
    last_confirmed_sync: { rpg_manager_local: "a".repeat(40), rpg_manager: "b".repeat(40) }
  };
  const current = { rpg_manager_local: "c".repeat(40), rpg_manager: "d".repeat(40) };
  const result = createSyncResult(previousState, current, { rpg_manager_local: true }, "2026-12-20T00:00:00.000Z");
  assert.deepEqual(result.report.confirmed, ["rpg_manager_local"]);
  assert.deepEqual(result.report.pending, ["rpg_manager"]);
  assert.equal(result.state.last_confirmed_sync.rpg_manager_local, current.rpg_manager_local);
  assert.equal(result.state.last_confirmed_sync.rpg_manager, previousState.last_confirmed_sync.rpg_manager);
});

test("records both fingerprints only after both explicit confirmations", () => {
  const previousState = { schema_version: 2, last_confirmed_sync: {} };
  const current = { rpg_manager_local: "a".repeat(40), rpg_manager: "b".repeat(40) };
  const result = createSyncResult(previousState, current, {
    rpg_manager_local: true,
    rpg_manager: true
  }, "2026-12-20T00:00:00.000Z");
  assert.equal(result.report.status, "sync_confirmed");
  assert.deepEqual(result.state.last_confirmed_sync, current);
  assert.deepEqual(result.state.last_confirmed_at, {
    rpg_manager_local: "2026-12-20T00:00:00.000Z",
    rpg_manager: "2026-12-20T00:00:00.000Z"
  });
});
