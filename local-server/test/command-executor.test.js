import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, realpath, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { executeSafeCommand } from "../src/command-executor.js";

test("supports confined navigation, listing, reading and searching", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "rpg-manager-safe-"));
  try {
    await mkdir(path.join(root, "docs"));
    await writeFile(path.join(root, "README.md"), "A safe needle in this file.", "utf8");
    await writeFile(path.join(root, "docs", "notes.txt"), "another needle", "utf8");

    const location = await executeSafeCommand({ root, command: "pwd" });
    const listing = await executeSafeCommand({ root, command: "ls" });
    const file = await executeSafeCommand({ root, command: "cat", arguments: ["README.md"] });
    const search = await executeSafeCommand({ root, command: "grep", arguments: ["needle"] });

    assert.equal(location.output, await realpath(root));
    assert.ok(listing.entries.some((entry) => entry.path === "README.md"));
    assert.equal(file.output, "A safe needle in this file.");
    assert.equal(search.matches.length, 2);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("rejects traversal and symbolic-link access", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "rpg-manager-safe-root-"));
  const outside = await mkdtemp(path.join(tmpdir(), "rpg-manager-safe-outside-"));
  try {
    await writeFile(path.join(outside, "secret.txt"), "not accessible", "utf8");
    await symlink(outside, path.join(root, "escape"), "dir");
    await assert.rejects(executeSafeCommand({ root, command: "cat", arguments: ["../secret.txt"] }));
    await assert.rejects(executeSafeCommand({ root, command: "cat", arguments: ["escape/secret.txt"] }));
    await assert.rejects(executeSafeCommand({ root, command: "pwd", working_directory: "../" }));
  } finally {
    await rm(root, { recursive: true, force: true });
    await rm(outside, { recursive: true, force: true });
  }
});

test("supports PowerShell aliases through the same safe executor", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "rpg-manager-powershell-"));
  try {
    await writeFile(path.join(root, "README.md"), "sandbox marker", "utf8");
    const location = await executeSafeCommand({ root, command: "Get-Location" });
    const listing = await executeSafeCommand({ root, command: "Get-ChildItem" });
    const file = await executeSafeCommand({ root, command: "Get-Content", arguments: ["README.md"] });
    const search = await executeSafeCommand({ root, command: "Select-String", arguments: ["marker", "README.md"] });

    assert.equal(location.output, await realpath(root));
    assert.ok(listing.entries.some((entry) => entry.path === "README.md"));
    assert.equal(file.output, "sandbox marker");
    assert.equal(search.matches.length, 1);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("rejects unsafe arguments before launching external commands", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "rpg-manager-powershell-reject-"));
  try {
    await assert.rejects(
      executeSafeCommand({ root, command: "node", arguments: ["-e", "process.exit(0)"] }),
      /Arguments refusés/
    );
    await assert.rejects(
      executeSafeCommand({ root, command: "npm", arguments: ["install"] }),
      /Arguments refusés/
    );
    await assert.rejects(
      executeSafeCommand({ root, command: "git", arguments: ["reset", "--hard"] }),
      /Arguments refusés/
    );
    await assert.rejects(
      executeSafeCommand({ root, command: "Get-Content", arguments: ["../../outside.txt"] }),
      /Arguments refusés/
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
