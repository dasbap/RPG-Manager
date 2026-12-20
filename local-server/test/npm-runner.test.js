import test from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";
import { npmInvocation } from "../src/npm-runner.js";

const execFileAsync = promisify(execFile);
const packageDirectory = fileURLToPath(new URL("../", import.meta.url));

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
  assert.deepEqual(npmInvocation(["run", "test", "--", "--test-name-pattern=foo\\(bar\\)"], "win32", {}), {
    command: "cmd.exe",
    args: ["/d", "/s", "/c", 'npm.cmd run test -- "--test-name-pattern=foo\\(bar\\)"']
  });
});

test("Windows npm invocation rejects command metacharacters", () => {
  assert.throws(() => npmInvocation(["run", "test", "--", "name&whoami"], "win32", {}), /Argument npm invalide/);
});

test("Windows npm invocation runs a real npm.cmd process", { skip: process.platform !== "win32" }, async () => {
  const invocation = npmInvocation(["--version"], "win32", process.env);
  const { stdout } = await execFileAsync(invocation.command, invocation.args, {
    cwd: packageDirectory,
    windowsHide: true,
    timeout: 15000,
    maxBuffer: 65536
  });
  assert.match(stdout.trim(), /^\d+\.\d+\.\d+/);
});
