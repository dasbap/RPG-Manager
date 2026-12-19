import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { authorizeVisualAccess, consumeVisualAccess, requestVisualAccess, visualApprovalPhrase } from "../src/visual-access.js";

async function fixture() {
  const root = await mkdtemp(path.join(os.tmpdir(), "rpg-visual-access-test-"));
  return { root, cleanup: () => rm(root, { recursive: true, force: true }) };
}

test("visual access requires an exact explicit confirmation", async () => {
  const { root, cleanup } = await fixture();
  try {
    const request = await requestVisualAccess({ root });
    await assert.rejects(authorizeVisualAccess({ root, requestId: request.request_id, confirmation: "oui" }));
    const result = await authorizeVisualAccess({ root, requestId: request.request_id, confirmation: visualApprovalPhrase });
    assert.equal(result.status, "authorized");
    assert.equal(result.uses_remaining, 1);
  } finally {
    await cleanup();
  }
});

test("visual access is one-shot and cannot be reused", async () => {
  const { root, cleanup } = await fixture();
  try {
    const request = await requestVisualAccess({ root });
    await authorizeVisualAccess({ root, requestId: request.request_id, confirmation: visualApprovalPhrase });
    const consumed = await consumeVisualAccess({ root, accessId: request.request_id });
    assert.equal(consumed.status, "consumed");
    await assert.rejects(consumeVisualAccess({ root, accessId: request.request_id }));
  } finally {
    await cleanup();
  }
});

test("visual access expires before authorization and before capture", async () => {
  const { root, cleanup } = await fixture();
  try {
    const request = await requestVisualAccess({ root, now: () => 1000 });
    await assert.rejects(authorizeVisualAccess({
      root,
      requestId: request.request_id,
      confirmation: visualApprovalPhrase,
      now: () => 123001
    }));
    const second = await requestVisualAccess({ root });
    await authorizeVisualAccess({ root, requestId: second.request_id, confirmation: visualApprovalPhrase });
    await assert.rejects(consumeVisualAccess({ root, accessId: second.request_id, now: () => Date.now() + 61000 }));
  } finally {
    await cleanup();
  }
});

test("invalid access identifiers are rejected", async () => {
  const { root, cleanup } = await fixture();
  try {
    await assert.rejects(consumeVisualAccess({ root, accessId: "../../other" }));
  } finally {
    await cleanup();
  }
});
