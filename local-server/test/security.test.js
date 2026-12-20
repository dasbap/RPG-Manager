import test from "node:test";
import assert from "node:assert/strict";
import { isProtectedBranch, isSafeRelativePath, isWithinRoot, validateSafeCommand, isSafeCommandArgument } from "../src/security.js";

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
  assert.equal(isWithinRoot("/repo", "/repo/src/index.js"), true);
  assert.equal(isWithinRoot("/repo", "/outside/index.js"), false);
});


test("allows only explicitly supported command forms", () => {
  assert.equal(validateSafeCommand("ls", []), "ls");
  assert.equal(validateSafeCommand("Get-Location", []), "pwd");
  assert.equal(validateSafeCommand("Get-Content", ["README.md"]), "cat");
  assert.equal(validateSafeCommand("Select-String", ["needle"]), "grep");
  assert.equal(validateSafeCommand("git", ["status"]), "git");
  assert.equal(validateSafeCommand("npm", ["run", "test"]), "npm");
});

test("rejects shells, arbitrary scripts and unsafe command arguments", () => {
  assert.throws(() => validateSafeCommand("powershell", ["-Command", "whoami"]));
  assert.throws(() => validateSafeCommand("cmd", ["/c", "dir"]));
  assert.throws(() => validateSafeCommand("git", ["status; whoami"]));
  assert.throws(() => validateSafeCommand("npm", ["install"]));
  assert.throws(() => validateSafeCommand("node", ["-e", "process.exit(0)"]));
  assert.throws(() => validateSafeCommand("cat", ["../../secret.txt"]));
});

test("rejects null bytes and backslash-based paths", () => {
  assert.equal(isSafeRelativePath("folder\\secret.txt"), false);
  assert.equal(isSafeRelativePath("folder/secret\\0.txt"), false);
});


test("supports findstr as a safe search alias", () => {
  assert.equal(validateSafeCommand("findstr", ["needle"]), "grep");
});

test("rejects shell operators and control characters in sandbox arguments", () => {
  assert.equal(isSafeCommandArgument("src/index.js"), true);
  assert.equal(isSafeCommandArgument("file; whoami"), false);
  assert.equal(isSafeCommandArgument("value | command"), false);
  assert.equal(isSafeCommandArgument("line\nnext"), false);
  assert.equal(isSafeCommandArgument("`whoami`"), false);
});

test("allows only the three safe Git synchronization forms", () => {
  assert.equal(validateSafeCommand("git", ["fetch", "origin"]), "git");
  assert.equal(validateSafeCommand("git", ["switch", "main"]), "git");
  assert.equal(validateSafeCommand("git", ["pull", "--ff-only", "origin", "main"]), "git");
});

test("rejects destructive and arbitrary Git operations", () => {
  assert.throws(() => validateSafeCommand("git", ["reset", "--hard"]));
  assert.throws(() => validateSafeCommand("git", ["clean", "-fd"]));
  assert.throws(() => validateSafeCommand("git", ["push", "origin", "main"]));
  assert.throws(() => validateSafeCommand("git", ["pull", "origin", "main"]));
  assert.throws(() => validateSafeCommand("git", ["fetch", "attacker"]));
  assert.throws(() => validateSafeCommand("git", ["switch", "--detach"]));
});
