import test from "node:test";
import assert from "node:assert/strict";
import { detectChanges } from "./plugin-sync-detect.mjs";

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

test("treats missing synchronized fingerprints as pending initial sync", () => {
  const current = { rpg_manager_local: "a".repeat(40), rpg_manager: "b".repeat(40) };
  assert.deepEqual(detectChanges({}, current), ["rpg_manager_local", "rpg_manager"]);
});
