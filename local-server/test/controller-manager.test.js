import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, symlink, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { startController, getControllerStatus, stopController, captureControllerWindow, resolveGameConfiguration } from "../src/controller-manager.js";
import { requestVisualAccess, authorizeVisualAccess, visualApprovalPhrase } from "../src/visual-access.js";

async function fixture() {
  const root = await mkdtemp(path.join(os.tmpdir(), "rpg-controller-test-"));
  const gameRoot = path.join(root, "game");
  await mkdir(path.join(gameRoot, "jeuxRPG", "multiplayer"), { recursive: true });
  await mkdir(path.join(gameRoot, "projects", "authored"), { recursive: true });
  await writeFile(path.join(gameRoot, "jeuxRPG", "multiplayer", "controller.py"), "pass");
  return { root, gameRoot, cleanup: () => rm(root, { recursive: true, force: true }) };
}

test("controller configuration rejects non-Windows platforms", async () => {
  await assert.rejects(resolveGameConfiguration({ platform: "linux", env: {} }), /Windows uniquement/);
});

test("controller configuration requires RPG_GAME_ROOT", async () => {
  await assert.rejects(resolveGameConfiguration({ platform: "win32", env: {} }), /RPG_GAME_ROOT/);
});

test("controller configuration resolves the game root and default project", async () => {
  const f = await fixture();
  try {
    const config = await resolveGameConfiguration({
      platform: "win32",
      env: { RPG_GAME_ROOT: f.gameRoot }
    });
    assert.equal(config.gameRoot, f.gameRoot);
    assert.equal(config.projectDirectory, path.join("projects", "authored"));
  } finally {
    await f.cleanup();
  }
});

test("controller configuration rejects absolute and traversing project paths", async () => {
  const f = await fixture();
  try {
    await assert.rejects(resolveGameConfiguration({
      platform: "win32",
      env: { RPG_GAME_ROOT: f.gameRoot },
      projectDirectory: path.join(f.gameRoot, "projects", "authored")
    }), /relatif/);
    await assert.rejects(resolveGameConfiguration({
      platform: "win32",
      env: { RPG_GAME_ROOT: f.gameRoot },
      projectDirectory: "../outside"
    }), /relatif/);
    await assert.rejects(resolveGameConfiguration({
      platform: "win32",
      env: { RPG_GAME_ROOT: f.gameRoot },
      projectDirectory: "C:\\outside"
    }), /relatif/);
  } finally {
    await f.cleanup();
  }
});

test("controller configuration rejects missing controller modules and project folders", async () => {
  const f = await fixture();
  try {
    await rm(path.join(f.gameRoot, "jeuxRPG", "multiplayer", "controller.py"));
    await assert.rejects(resolveGameConfiguration({
      platform: "win32",
      env: { RPG_GAME_ROOT: f.gameRoot }
    }));
    await writeFile(path.join(f.gameRoot, "jeuxRPG", "multiplayer", "controller.py"), "pass");
    await assert.rejects(resolveGameConfiguration({
      platform: "win32",
      env: { RPG_GAME_ROOT: f.gameRoot },
      projectDirectory: "projects/missing"
    }));
  } finally {
    await f.cleanup();
  }
});

test("controller configuration rejects project symlinks outside the game root", async () => {
  const f = await fixture();
  const outside = await mkdtemp(path.join(os.tmpdir(), "rpg-controller-outside-"));
  try {
    await symlink(outside, path.join(f.gameRoot, "projects", "external"), "junction");
    await assert.rejects(resolveGameConfiguration({
      platform: "win32",
      env: { RPG_GAME_ROOT: f.gameRoot },
      projectDirectory: "projects/external"
    }), /sort de RPG_GAME_ROOT/);
  } finally {
    await f.cleanup();
    await rm(outside, { recursive: true, force: true });
  }
});

test("controller status reports stopped when no controller state exists", async () => {
  const f = await fixture();
  try {
    const status = await getControllerStatus(f.root);
    assert.equal(status.status, "stopped");
    assert.equal(status.configured, false);
  } finally {
    await f.cleanup();
  }
});

test("stopping an absent controller is safe and idempotent", async () => {
  const f = await fixture();
  try {
    const result = await stopController(f.root);
    assert.equal(result.status, "stopped");
    assert.equal(result.stopped, true);
  } finally {
    await f.cleanup();
  }
});

test("controller start is blocked on unsupported platforms before spawning", async () => {
  const f = await fixture();
  try {
    await assert.rejects(startController({ root: f.root }), /Windows uniquement/);
  } finally {
    await f.cleanup();
  }
});

test("capture consumes explicit visual consent before checking controller state", async () => {
  const f = await fixture();
  try {
    const request = await requestVisualAccess({ root: f.root });
    await authorizeVisualAccess({
      root: f.root,
      requestId: request.request_id,
      confirmation: visualApprovalPhrase
    });
    await assert.rejects(captureControllerWindow({ root: f.root, accessId: request.request_id }), /pas actif/);
    await assert.rejects(captureControllerWindow({ root: f.root, accessId: request.request_id }), /déjà consommée/);
  } finally {
    await f.cleanup();
  }
});
