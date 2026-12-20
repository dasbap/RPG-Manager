import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { authorizeVisualAccess, consumeVisualAccess, requestVisualAccess } from "../src/visual-access.js";

async function fixture() {
  const root = await mkdtemp(path.join(os.tmpdir(), "rpg-visual-access-test-"));
  return { root, cleanup: () => rm(root, { recursive: true, force: true }) };
}

test("visual access requires an affirmative response from MCP host elicitation", async () => {
  const { root, cleanup } = await fixture();
  try {
    const request = await requestVisualAccess({ root });
    assert.equal("required_confirmation" in request, false);
    await assert.rejects(authorizeVisualAccess({ root, requestId: request.request_id }), /indisponible/);
    await assert.rejects(authorizeVisualAccess({
      root,
      requestId: request.request_id,
      elicit: async () => ({ action: "accept", content: { approve: false } })
    }), /refusé/);
    const result = await authorizeVisualAccess({
      root,
      requestId: request.request_id,
      elicit: async (params) => {
        assert.equal(params.mode, "form");
        assert.match(params.message, /capture unique/);
        return { action: "accept", content: { approve: true } };
      }
    });
    assert.equal(result.status, "authorized");
    assert.equal(result.uses_remaining, 1);
  } finally {
    await cleanup();
  }
});

test("declined and cancelled elicitation never authorize visual access", async () => {
  const { root, cleanup } = await fixture();
  try {
    const request = await requestVisualAccess({ root });
    for (const action of ["decline", "cancel"]) {
      await assert.rejects(authorizeVisualAccess({
        root,
        requestId: request.request_id,
        elicit: async () => ({ action })
      }), /refusé/);
    }
  } finally {
    await cleanup();
  }
});

test("visual access is one-shot and cannot be reused", async () => {
  const { root, cleanup } = await fixture();
  try {
    const request = await requestVisualAccess({ root });
    await authorizeVisualAccess({ root, requestId: request.request_id, elicit: async () => ({ action: "accept", content: { approve: true } }) });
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
      elicit: async () => ({ action: "accept", content: { approve: true } }),
      now: () => 123001
    }));
    const second = await requestVisualAccess({ root });
    await authorizeVisualAccess({ root, requestId: second.request_id, elicit: async () => ({ action: "accept", content: { approve: true } }) });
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
