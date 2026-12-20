import test from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { createHash } from "node:crypto";
import { mkdtemp, mkdir, readFile, writeFile, symlink, rm, realpath } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { startController, getControllerStatus, stopController, captureControllerWindow, resolveGameConfiguration } from "../src/controller-manager.js";
import { requestVisualAccess, authorizeVisualAccess } from "../src/visual-access.js";

async function fixture() {
  const root = await mkdtemp(path.join(os.tmpdir(), "rpg-controller-test-"));
  const gameRoot = path.join(root, "game");
  await mkdir(path.join(gameRoot, "jeuxRPG", "multiplayer"), { recursive: true });
  await mkdir(path.join(gameRoot, "projects", "authored"), { recursive: true });
  await writeFile(path.join(gameRoot, "jeuxRPG", "multiplayer", "controller.py"), "pass");
  const stateKey = createHash("sha256").update(root).digest("hex").slice(0, 20);
  const stateDirectory = path.join(os.tmpdir(), `rpg-manager-controller-${stateKey}`);
  return {
    root,
    gameRoot,
    stateDirectory,
    cleanup: async () => {
      await rm(root, { recursive: true, force: true });
      await rm(stateDirectory, { recursive: true, force: true });
    }
  };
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
    assert.equal(config.gameRoot, await realpath(f.gameRoot));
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
    await assert.rejects(startController({ root: f.root, runtime: { platform: "linux", env: {} } }), /Windows uniquement/);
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
      elicit: async () => ({ action: "accept", content: { approve: true } })
    });
    await assert.rejects(captureControllerWindow({ root: f.root, accessId: request.request_id }), /pas actif/);
    await assert.rejects(captureControllerWindow({ root: f.root, accessId: request.request_id }), /déjà consommée/);
  } finally {
    await f.cleanup();
  }
});

function fakeChild(pid = 4321, error = null) {
  const child = new EventEmitter();
  child.pid = pid;
  child.unref = () => {};
  queueMicrotask(() => child.emit(error ? "error" : "spawn", ...(error ? [error] : [])));
  return child;
}

function managedRuntime(gameRoot, overrides = {}) {
  return {
    platform: "win32",
    env: { RPG_GAME_ROOT: gameRoot, RPG_MANAGER_PYTHON: "python.exe" },
    isProcessAlive: () => true,
    getProcessCommandLine: async () => `python -m jeuxRPG.multiplayer.controller ${path.join("projects", "authored")}`,
    ...overrides
  };
}

test("controller startup recovers a lock left behind by a crashed process", async () => {
  const f = await fixture();
  try {
    await mkdir(f.stateDirectory, { recursive: true });
    const lockPath = path.join(f.stateDirectory, "start.lock");
    await writeFile(lockPath, JSON.stringify({ pid: 0, token: "abandoned" }));
    const result = await startController({
      root: f.root,
      runtime: managedRuntime(f.gameRoot, { spawn: () => fakeChild() })
    });
    assert.equal(result.status, "running");
    await assert.rejects(readFile(lockPath, "utf8"), { code: "ENOENT" });
  } finally {
    await f.cleanup();
  }
});

test("controller starts a detached process and persists its state", async () => {
  const f = await fixture();
  const spawnCalls = [];
  try {
    const result = await startController({
      root: f.root,
      runtime: managedRuntime(f.gameRoot, {
        spawn: (...args) => {
          spawnCalls.push(args);
          return fakeChild();
        }
      })
    });
    assert.equal(result.status, "running");
    assert.equal(result.pid, 4321);
    assert.equal(spawnCalls.length, 1);
    assert.equal(spawnCalls[0][0], "python.exe");
    assert.deepEqual(spawnCalls[0][1], ["-m", "jeuxRPG.multiplayer.controller", path.join("projects", "authored")]);
    const status = await getControllerStatus(f.root, managedRuntime(f.gameRoot));
    assert.equal(status.status, "running");
    assert.equal(status.pid, 4321);
  } finally {
    await f.cleanup();
  }
});

test("controller start reuses an already managed process", async () => {
  const f = await fixture();
  let spawnCount = 0;
  try {
    await startController({
      root: f.root,
      runtime: managedRuntime(f.gameRoot, {
        spawn: () => {
          spawnCount++;
          return fakeChild();
        }
      })
    });
    const result = await startController({
      root: f.root,
      runtime: managedRuntime(f.gameRoot, {
        spawn: () => {
          spawnCount++;
          return fakeChild(4322);
        }
      })
    });
    assert.equal(result.already_running, true);
    assert.equal(result.pid, 4321);
    assert.equal(spawnCount, 1);
  } finally {
    await f.cleanup();
  }
});

test("controller status marks an exited process as stopped", async () => {
  const f = await fixture();
  try {
    await startController({
      root: f.root,
      runtime: managedRuntime(f.gameRoot, { spawn: () => fakeChild() })
    });
    const status = await getControllerStatus(f.root, managedRuntime(f.gameRoot, { isProcessAlive: () => false }));
    assert.equal(status.status, "stopped");
    assert.equal(status.pid, null);
    assert.ok(status.stopped_at);
  } finally {
    await f.cleanup();
  }
});

test("controller stop targets only the verified managed process", async () => {
  const f = await fixture();
  const commands = [];
  try {
    await startController({
      root: f.root,
      runtime: managedRuntime(f.gameRoot, { spawn: () => fakeChild() })
    });
    const result = await stopController(f.root, managedRuntime(f.gameRoot, {
      execFileAsync: async (...args) => {
        commands.push(args);
        return { stdout: "", stderr: "" };
      }
    }));
    assert.equal(result.status, "stop_requested");
    assert.equal(result.stopped, false);
    assert.deepEqual(commands[0].slice(0, 2), ["taskkill.exe", ["/PID", "4321"]]);
  } finally {
    await f.cleanup();
  }
});

test("controller stop refuses a process with a mismatched command line", async () => {
  const f = await fixture();
  let called = false;
  try {
    await startController({
      root: f.root,
      runtime: managedRuntime(f.gameRoot, { spawn: () => fakeChild() })
    });
    const result = await stopController(f.root, managedRuntime(f.gameRoot, {
      getProcessCommandLine: async () => "python unrelated.py",
      execFileAsync: async () => {
        called = true;
        return { stdout: "", stderr: "" };
      }
    }));
    assert.equal(result.status, "stopped");
    assert.equal(called, false);
  } finally {
    await f.cleanup();
  }
});

test("controller capture returns image data and consumes its one-time grant", async () => {
  const f = await fixture();
  try {
    await startController({
      root: f.root,
      runtime: managedRuntime(f.gameRoot, { spawn: () => fakeChild() })
    });
    const request = await requestVisualAccess({ root: f.root });
    await authorizeVisualAccess({ root: f.root, requestId: request.request_id, elicit: async () => ({ action: "accept", content: { approve: true } }) });
    const result = await captureControllerWindow({
      root: f.root,
      accessId: request.request_id,
      runtime: managedRuntime(f.gameRoot, {
        execFileAsync: async (_command, args) => {
          const outputPath = args[args.indexOf("-OutputPath") + 1];
          await writeFile(outputPath, Buffer.from("PNG"));
          return { stdout: "", stderr: "" };
        }
      })
    });
    assert.equal(result.mimeType, "image/png");
    assert.equal(Buffer.from(result.data, "base64").toString(), "PNG");
    assert.equal(result.process_id, 4321);
    await assert.rejects(captureControllerWindow({
      root: f.root,
      accessId: request.request_id,
      runtime: managedRuntime(f.gameRoot)
    }), /déjà consommée/);
  } finally {
    await f.cleanup();
  }
});

test("controller startup reports child process launch errors", async () => {
  const f = await fixture();
  try {
    await assert.rejects(startController({
      root: f.root,
      runtime: managedRuntime(f.gameRoot, {
        spawn: () => fakeChild(0, new Error("python missing"))
      })
    }), /python missing/);
  } finally {
    await f.cleanup();
  }
});
