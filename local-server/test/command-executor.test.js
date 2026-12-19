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
