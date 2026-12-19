import test from "node:test";
import assert from "node:assert/strict";
import { isProtectedBranch, isSafeRelativePath, isWithinRoot } from "../src/security.js";

test("rejects traversal and absolute paths", () => {
  assert.equal(isSafeRelativePath("../outside.txt"), false);
  assert.equal(isSafeRelativePath("folder/../../outside.txt"), false);
  assert.equal(isSafeRelativePath("C:\\secret.txt"), false);
  assert.equal(isSafeRelativePath("/etc/passwd"), false);
});

test("rejects sensitive files", () => {
  assert.equal(isSafeRelativePath(".env"), false);
  assert.equal(isSafeRelativePath(".git/config"), false);
  assert.equal(isSafeRelativePath("server/.dev.vars"), false);
  assert.equal(isSafeRelativePath("keys/private.pem"), false);
  assert.equal(isSafeRelativePath("config.json"), true);
});

test("protects production branches", () => {
  assert.equal(isProtectedBranch("main"), true);
  assert.equal(isProtectedBranch("MASTER"), true);
  assert.equal(isProtectedBranch("production"), true);
  assert.equal(isProtectedBranch("feat/local-mcp-server"), false);
});

test("checks paths against the repository root", () => {
  assert.equal(isWithinRoot("C:/repo", "C:/repo/src/index.js"), true);
  assert.equal(isWithinRoot("C:/repo", "C:/outside/index.js"), false);
});
