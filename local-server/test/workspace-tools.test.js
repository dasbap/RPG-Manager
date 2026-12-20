import test from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { mkdtemp, mkdir, readFile, writeFile, symlink, stat, rm, realpath } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { registerWorkspaceTools } from "../src/repository-tools.js";
import { npmInvocation } from "../src/npm-runner.js";

const execFileAsync = promisify(execFile);

async function git(root, args) {
  return execFileAsync("git", args, { cwd: root, windowsHide: true });
}

async function createRepository(root, remote) {
  await mkdir(root, { recursive: true });
  await git(root, ["init", "-b", "feat/test"]);
  await git(root, ["config", "user.name", "RPG Manager Tests"]);
  await git(root, ["config", "user.email", "tests@example.invalid"]);
  await git(root, ["remote", "add", "origin", remote]);
  await writeFile(path.join(root, "README.md"), "workspace fixture\n");
  await git(root, ["add", "README.md"]);
  await git(root, ["commit", "-m", "Initial fixture"]);
}

async function fixture({ testCommandRunner } = {}) {
  const base = await mkdtemp(path.join(os.tmpdir(), "rpg-workspace-tools-"));
  const pluginRoot = path.join(base, "RPG-Manager");
  const gameRoot = path.join(base, "jeuxRPG");
  await createRepository(pluginRoot, "https://github.com/dasbap/RPG-Manager.git");
  await createRepository(gameRoot, "https://github.com/dasbap/jeux_RPG.git");
  await mkdir(path.join(pluginRoot, "local-server"), { recursive: true });
  const previousGameRoot = process.env.JEUX_RPG_ROOT;
  process.env.JEUX_RPG_ROOT = gameRoot;
  const handlers = new Map();
  registerWorkspaceTools({ registerTool: (name, _schema, handler) => handlers.set(name, handler) }, pluginRoot, { testCommandRunner });
  return {
    base,
    pluginRoot,
    gameRoot,
    handlers,
    call: (name, args) => handlers.get(name)(args),
    cleanup: async () => {
      if (previousGameRoot === undefined) delete process.env.JEUX_RPG_ROOT;
      else process.env.JEUX_RPG_ROOT = previousGameRoot;
      await rm(base, { recursive: true, force: true });
    }
  };
}

function value(result) {
  return JSON.parse(result.content[0].text);
}

test("workspace tools expose repository overview and confined file operations", async () => {
  const f = await fixture();
  try {
    const overview = value(await f.call("get_workspace_overview", { repository: "rpg-manager" }));
    assert.equal(overview.remote, "dasbap/RPG-Manager");
    assert.equal(overview.clean, true);
    assert.equal(overview.branch, "feat/test");

    const listed = value(await f.call("list_workspace_files", { repository: "rpg-manager", path: "", limit: 20 }));
    assert.ok(listed.files.includes("README.md"));
    assert.ok(!listed.files.some(file => file.startsWith(".git/")));

    const read = value(await f.call("read_workspace_file", { repository: "rpg-manager", path: "README.md" }));
    assert.equal(read.content, "workspace fixture\n");

    await assert.rejects(f.call("read_workspace_file", { repository: "rpg-manager", path: "../outside" }), /Chemin invalide/);
    await assert.rejects(f.call("read_workspace_file", { repository: "rpg-manager", path: ".env" }), /Chemin invalide/);
  } finally {
    await f.cleanup();
  }
});

test("workspace search returns matching file and line information", async () => {
  const f = await fixture();
  try {
    await writeFile(path.join(f.pluginRoot, "search-target.txt"), "first line\nUnique Workspace Needle\n");
    const result = value(await f.call("search_workspace_code", {
      repository: "rpg-manager",
      query: "unique workspace needle",
      limit: 10
    }));
    assert.equal(result.matches.length, 1);
    assert.equal(result.matches[0].path, "search-target.txt");
    assert.equal(result.matches[0].line, 2);
  } finally {
    await f.cleanup();
  }
});

test("workspace writes create nested directories only inside the selected repository", async () => {
  const f = await fixture();
  try {
    const result = value(await f.call("write_workspace_file", {
      repository: "rpg-manager",
      path: "new/nested/file.txt",
      content: "created"
    }));
    assert.equal(result.written, true);
    assert.equal(await readFile(path.join(f.pluginRoot, "new", "nested", "file.txt"), "utf8"), "created");
    await assert.rejects(f.call("write_workspace_file", {
      repository: "rpg-manager",
      path: "../outside.txt",
      content: "blocked"
    }), /Chemin invalide/);
  } finally {
    await f.cleanup();
  }
});

test("workspace writes reject symlinked parents before creating external directories", async () => {
  const f = await fixture();
  const outside = path.join(f.base, "outside");
  try {
    await mkdir(outside);
    await symlink(outside, path.join(f.pluginRoot, "external"), "junction");
    await assert.rejects(f.call("write_workspace_file", {
      repository: "rpg-manager",
      path: "external/new/file.txt",
      content: "blocked"
    }), /sort du dossier autorisé/);
    await assert.rejects(stat(path.join(outside, "new")));
  } finally {
    await f.cleanup();
  }
});

test("workspace Git status and diff reflect local changes", async () => {
  const f = await fixture();
  try {
    await writeFile(path.join(f.pluginRoot, "README.md"), "changed content\n");
    const status = value(await f.call("get_workspace_git_status", { repository: "rpg-manager" }));
    assert.match(status.status, /README.md/);
    const diff = value(await f.call("get_workspace_git_diff", { repository: "rpg-manager", staged: false }));
    assert.match(diff.diff, /changed content/);
  } finally {
    await f.cleanup();
  }
});

test("workspace branch creation requires a clean repository and a safe branch name", async () => {
  const f = await fixture();
  try {
    const result = value(await f.call("create_workspace_branch", {
      repository: "rpg-manager",
      branch: "feat/new-work"
    }));
    assert.equal(result.created, true);
    assert.equal((await git(f.pluginRoot, ["branch", "--show-current"])).stdout.trim(), "feat/new-work");
    await writeFile(path.join(f.pluginRoot, "dirty.txt"), "dirty");
    await assert.rejects(f.call("create_workspace_branch", {
      repository: "rpg-manager",
      branch: "feat/blocked"
    }), /modifications non validées/);
    await assert.rejects(f.call("create_workspace_branch", {
      repository: "rpg-manager",
      branch: "main"
    }), /invalide ou protégé/);
  } finally {
    await f.cleanup();
  }
});

test("workspace commits stage only the explicitly selected files", async () => {
  const f = await fixture();
  try {
    await writeFile(path.join(f.pluginRoot, "selected.txt"), "selected");
    await writeFile(path.join(f.pluginRoot, "unselected.txt"), "unselected");
    const result = value(await f.call("commit_workspace_changes", {
      repository: "rpg-manager",
      paths: ["selected.txt"],
      message: "Commit selected workspace file"
    }));
    assert.equal(result.committed, true);
    assert.deepEqual(result.files, ["selected.txt"]);
    const status = (await git(f.pluginRoot, ["status", "--short"])).stdout;
    const remainingPaths = status.trim().split(/\\r?\\n/).map(line => line.slice(3));
    assert.deepEqual(remainingPaths, ["unselected.txt"]);
  } finally {
    await f.cleanup();
  }
});

test("workspace commits reject protected branches and pre-staged changes", async () => {
  const f = await fixture();
  try {
    await git(f.pluginRoot, ["switch", "-c", "main"]);
    await writeFile(path.join(f.pluginRoot, "blocked.txt"), "blocked");
    await assert.rejects(f.call("commit_workspace_changes", {
      repository: "rpg-manager",
      paths: ["blocked.txt"],
      message: "Must not commit"
    }), /branche protégée/);
    await git(f.pluginRoot, ["switch", "feat/test"]);
    await writeFile(path.join(f.pluginRoot, "README.md"), "staged change\\n");
    await git(f.pluginRoot, ["add", "README.md"]);
    await assert.rejects(f.call("commit_workspace_changes", {
      repository: "rpg-manager",
      paths: ["blocked.txt"],
      message: "Must not commit"
    }), /index contient déjà/);
  } finally {
    await f.cleanup();
  }
});

test("workspace selection resolves the jeuxRPG repository independently", async () => {
  const f = await fixture();
  try {
    const overview = value(await f.call("get_workspace_overview", { repository: "jeux-rpg" }));
    assert.equal(overview.remote, "dasbap/jeux_RPG");
    assert.equal(overview.root, await realpath(f.gameRoot));
  } finally {
    await f.cleanup();
  }
});

test("workspace push refuses an origin that does not match the selected repository", async () => {
  const f = await fixture();
  try {
    await git(f.pluginRoot, ["remote", "set-url", "origin", "https://github.com/attacker/other.git"]);
    await assert.rejects(f.call("push_workspace_branch", { repository: "rpg-manager" }), /origin ne correspond pas/);
  } finally {
    await f.cleanup();
  }
});

test("workspace test routing rejects unsupported suites and unsafe test paths", async () => {
  const f = await fixture();
  try {
    await assert.rejects(f.call("run_workspace_tests", {
      repository: "rpg-manager",
      suite: "test",
      test_path: "server/test"
    }), /pas utilisé/);
    await assert.rejects(f.call("run_workspace_tests", {
      repository: "jeux-rpg",
      suite: "typecheck"
    }), /que la suite pytest/);
    await assert.rejects(f.call("run_workspace_tests", {
      repository: "jeux-rpg",
      suite: "test",
      test_path: "../outside"
    }), /Chemin de test invalide/);
  } finally {
    await f.cleanup();
  }
});

test("workspace test runner routes Node and pytest suites with confined working directories", async () => {
  const calls = [];
  const f = await fixture({
    testCommandRunner: async (command, args, options) => {
      calls.push({ command, args, options });
      return { stdout: "tests passed", stderr: "" };
    }
  });
  try {
    await mkdir(path.join(f.gameRoot, "tests", "unit"), { recursive: true });
    const gameResult = value(await f.call("run_workspace_tests", {
      repository: "jeux-rpg",
      suite: "test",
      test_path: "tests/unit"
    }));
    assert.equal(gameResult.success, true);
    assert.equal(calls[0].command, process.env.PYTHON || (process.platform === "win32" ? "python" : "python3"));
    assert.deepEqual(calls[0].args, ["-m", "pytest", "-q", "tests/unit"]);
    assert.equal(calls[0].options.cwd, await realpath(f.gameRoot));
    assert.equal(calls[0].options.timeout, 120000);

    const pluginResult = value(await f.call("run_workspace_tests", {
      repository: "rpg-manager",
      suite: "typecheck"
    }));
    assert.equal(pluginResult.success, true);
    const expectedInvocation = npmInvocation(["run", "typecheck"]);
    assert.equal(calls[1].command, expectedInvocation.command);
    assert.deepEqual(calls[1].args, expectedInvocation.args);
    assert.equal(calls[1].options.cwd, await realpath(path.join(f.pluginRoot, "local-server")));
  } finally {
    await f.cleanup();
  }
});
