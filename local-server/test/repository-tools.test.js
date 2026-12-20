import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, symlink, stat, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { matchesGitHubRepository, ensureWorkspaceParentDirectory, stageWorkspacePaths } from "../src/repository-tools.js";
import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

describe("ensureWorkspaceParentDirectory", () => {
  it("creates nested directories inside the repository", async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), "rpg-workspace-root-"));
    try {
      const parent = path.join(root, "nested", "folder");
      await ensureWorkspaceParentDirectory(root, parent);
      assert.equal((await stat(parent)).isDirectory(), true);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it("rejects a symlink escape before creating directories outside the repository", async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), "rpg-workspace-root-"));
    const outside = await mkdtemp(path.join(os.tmpdir(), "rpg-workspace-outside-"));
    try {
      await symlink(outside, path.join(root, "linked"), "junction");
      const parent = path.join(root, "linked", "new-directory");
      await assert.rejects(ensureWorkspaceParentDirectory(root, parent), /sort du dossier autorisé/);
      await assert.rejects(stat(path.join(outside, "new-directory")));
    } finally {
      await rm(root, { recursive: true, force: true });
      await rm(outside, { recursive: true, force: true });
    }
  });
});

describe("matchesGitHubRepository", () => {
  it("accepts exact HTTPS, SSH and SCP GitHub remotes", () => {
    assert.equal(matchesGitHubRepository("https://github.com/dasbap/RPG-Manager.git", "dasbap/RPG-Manager"), true);
    assert.equal(matchesGitHubRepository("ssh://git@github.com/dasbap/jeux_RPG.git", "dasbap/jeux_RPG"), true);
    assert.equal(matchesGitHubRepository("git@github.com:dasbap/jeux_RPG.git", "dasbap/jeux_RPG"), true);
  });

  it("rejects lookalike hosts, repositories and URL credentials", () => {
    assert.equal(matchesGitHubRepository("https://github.com.attacker.invalid/dasbap/RPG-Manager.git", "dasbap/RPG-Manager"), false);
    assert.equal(matchesGitHubRepository("https://attacker.invalid/dasbap/RPG-Manager", "dasbap/RPG-Manager"), false);
    assert.equal(matchesGitHubRepository("https://github.com/dasbap/RPG-Manager-extra.git", "dasbap/RPG-Manager"), false);
    assert.equal(matchesGitHubRepository("https://user@github.com/dasbap/RPG-Manager.git", "dasbap/RPG-Manager"), false);
    assert.equal(matchesGitHubRepository("git@github.com:dasbap/RPG-Manager-extra.git", "dasbap/RPG-Manager"), false);
  });
});


describe("stageWorkspacePaths", () => {
  it("treats Git pathspec magic as a literal path", async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), "rpg-workspace-pathspec-"));
    try {
      await execFileAsync("git", ["init"], { cwd: root });
      await writeFile(path.join(root, "secret.txt"), "secret");
      await assert.rejects(stageWorkspacePaths(root, [":(top)**"]));
      const staged = await execFileAsync("git", ["diff", "--cached", "--name-only"], { cwd: root });
      assert.equal(staged.stdout.trim(), "");
      await stageWorkspacePaths(root, ["secret.txt"]);
      const selected = await execFileAsync("git", ["diff", "--cached", "--name-only"], { cwd: root });
      assert.equal(selected.stdout.trim(), "secret.txt");
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});
