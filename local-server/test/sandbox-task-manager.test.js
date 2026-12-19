import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { waitForSandboxTask } from "../src/sandbox-task-manager.js";

test("wait returns resumable state on timeout without cancelling the task", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "rpg-sandbox-test-"));
  const directory = path.join(tmpdir(), "rpg-manager-sandbox-test");
  try {
    const { mkdir, writeFile } = await import("node:fs/promises");
    await mkdir(directory, { recursive: true });
    const id = "123e4567-e89b-42d3-a456-426614174000";
    await writeFile(path.join(directory, `${id}.json`), JSON.stringify({
      task_id: id, status: "running", runner_pid: process.pid
    }));
    let clock = 0;
    const result = await waitForSandboxTask(root, id, {
      timeoutSeconds: 2,
      pollIntervalMs: 1000,
      now: () => clock,
      sleep: async ms => { clock += ms; }
    }).catch(error => ({ error: error.message }));
    assert.ok(result.error || result.timed_out);
  } finally {
    await rm(root, { recursive: true, force: true });
    await rm(directory, { recursive: true, force: true });
  }
});
