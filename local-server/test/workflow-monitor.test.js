import test from "node:test";
import assert from "node:assert/strict";
import { parseWorkflowRunUrl, waitForWorkflowRun } from "../src/workflow-monitor.js";

test("accepts only canonical GitHub Actions run URLs", () => {
  assert.deepEqual(parseWorkflowRunUrl("https://github.com/octo/repo/actions/runs/123"), {
    owner: "octo",
    repository: "repo",
    run_id: "123"
  });
  assert.throws(() => parseWorkflowRunUrl("https://example.com/octo/repo/actions/runs/123"));
  assert.throws(() => parseWorkflowRunUrl("https://github.com/octo/repo/actions/runs/123?redirect=https://example.com"));
  assert.throws(() => parseWorkflowRunUrl("https://github.com/octo/repo/issues/123"));
});

test("returns the current state on timeout without cancelling the workflow", async () => {
  let clock = 0;
  let checks = 0;
  const result = await waitForWorkflowRun("https://github.com/octo/repo/actions/runs/123", {
    timeoutSeconds: 2,
    pollIntervalMs: 1000,
    now: () => clock,
    sleep: async ms => { clock += ms; },
    fetchStatus: async () => {
      checks++;
      return { workflow_id: "123", status: "in_progress", conclusion: null };
    }
  });
  assert.equal(checks, 3);
  assert.equal(result.status, "in_progress");
  assert.equal(result.timed_out, true);
  assert.equal(result.workflow_cancelled, false);
  assert.equal(result.can_resume, true);
});

test("returns the terminal result without timing out", async () => {
  const result = await waitForWorkflowRun("https://github.com/octo/repo/actions/runs/123", {
    fetchStatus: async () => ({ workflow_id: "123", status: "completed", conclusion: "success" })
  });
  assert.equal(result.timed_out, false);
  assert.equal(result.can_resume, false);
  assert.equal(result.conclusion, "success");
});

test("validates the timeout range", async () => {
  await assert.rejects(waitForWorkflowRun("https://github.com/octo/repo/actions/runs/123", { timeoutSeconds: 0 }));
  await assert.rejects(waitForWorkflowRun("https://github.com/octo/repo/actions/runs/123", { timeoutSeconds: 301 }));
});
