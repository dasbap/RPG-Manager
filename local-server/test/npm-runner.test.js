import test from "node:test";
import assert from "node:assert/strict";
import { npmInvocation } from "../src/npm-runner.js";

test("npm invocation uses the native executable outside Windows", () => {
  assert.deepEqual(npmInvocation(["run", "test"], "linux", {}), {
    command: "npm",
    args: ["run", "test"]
  });
});

test("npm invocation uses cmd.exe and npm.cmd on Windows", () => {
  assert.deepEqual(npmInvocation(["run", "test"], "win32", { ComSpec: "C:\\Windows\\System32\\cmd.exe" }), {
    command: "C:\\Windows\\System32\\cmd.exe",
    args: ["/d", "/s", "/c", "npm.cmd run test"]
  });
});

test("Windows npm invocation quotes safe arguments containing spaces", () => {
  assert.deepEqual(npmInvocation(["run", "test", "--", "test/name with spaces.test.js"], "win32", {}), {
    command: "cmd.exe",
    args: ["/d", "/s", "/c", 'npm.cmd run test -- "test/name with spaces.test.js"']
  });
});

test("Windows npm invocation preserves escaped literal test-name patterns", () => {
  assert.deepEqual(npmInvocation(["run", "test", "--", "--test-name-pattern=foo\\\\(bar\\\\)"], "win32", {}), {
    command: "cmd.exe",
    args: ["/d", "/s", "/c", 'npm.cmd run test -- "--test-name-pattern=foo\\\\(bar\\\\)"']
  });
});

test("Windows npm invocation rejects command metacharacters", () => {
  assert.throws(() => npmInvocation(["run", "test", "--", "name&whoami"], "win32", {}), /Argument npm invalide/);
});
