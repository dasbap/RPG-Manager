import test from "node:test";
import assert from "node:assert/strict";
import { waitForSandboxTask } from "../src/sandbox-task-manager.js";

test("wait returns resumable state on timeout without cancelling the task", async () => {
  let clock = 0;
  let checks = 0;
  const result = await waitForSandboxTask(".", "123e4567-e89b-42d3-a456-426614174000", {
    timeoutSeconds: 2,
    pollIntervalMs: 1000,
    now: () => clock,
    sleep: async ms => { clock += ms; },
    fetchStatus: async () => {
      checks++;
      return { task_id: "123e4567-e89b-42d3-a456-426614174000", status: "running", can_resume: true };
    }
  });
  assert.equal(checks, 3);
  assert.equal(result.status, "running");
  assert.equal(result.timed_out, true);
  assert.equal(result.task_cancelled, false);
  assert.equal(result.can_resume, true);
});

test("wait returns the completed task result", async () => {
  const result = await waitForSandboxTask(".", "123e4567-e89b-42d3-a456-426614174000", {
    fetchStatus: async () => ({ task_id: "123e4567-e89b-42d3-a456-426614174000", status: "completed", conclusion: "success" })
  });
  assert.equal(result.timed_out, false);
  assert.equal(result.can_resume, false);
  assert.equal(result.conclusion, "success");
});

test("validates timeout and task identifiers", async () => {
  await assert.rejects(waitForSandboxTask(".", "invalid", { timeoutSeconds: 0 }));
  await assert.rejects(waitForSandboxTask(".", "invalid", { timeoutSeconds: 301 }));
});
