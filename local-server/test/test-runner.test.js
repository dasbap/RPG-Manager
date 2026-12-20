import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { buildLocalTestArguments } from "../src/local-test-runner.js";

test("runs a selected test file", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "rpg-test-runner-"));
  try {
    await mkdir(path.join(root, "local-server", "test"), { recursive: true });
    await writeFile(path.join(root, "local-server", "test", "sample.test.js"), "import test from 'node:test';");
    assert.deepEqual(await buildLocalTestArguments({
      root,
      target: "local-server",
      suite: "test",
      testFile: "test/sample.test.js"
    }), ["test/sample.test.js"]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("filters by a literal test name", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "rpg-test-runner-"));
  try {
    assert.deepEqual(await buildLocalTestArguments({
      root,
      target: "local-server",
      suite: "test",
      testName: "rejects [unsafe] input"
    }), ["--test-name-pattern=rejects \\[unsafe\\] input"]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("combines a file and a test-name filter", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "rpg-test-runner-"));
  try {
    await mkdir(path.join(root, "local-server", "test"), { recursive: true });
    await writeFile(path.join(root, "local-server", "test", "sample.test.js"), "import test from 'node:test';");
    assert.deepEqual(await buildLocalTestArguments({
      root,
      target: "local-server",
      suite: "test",
      testFile: "test/sample.test.js",
      testName: "specific case"
    }), ["--test-name-pattern=specific case", "test/sample.test.js"]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("rejects traversal, unsupported paths and missing test files", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "rpg-test-runner-"));
  try {
    await mkdir(path.join(root, "local-server", "test"), { recursive: true });
    await assert.rejects(buildLocalTestArguments({
      root,
      target: "local-server",
      suite: "test",
      testFile: "../outside.test.js"
    }));
    await assert.rejects(buildLocalTestArguments({
      root,
      target: "local-server",
      suite: "test",
      testFile: "src/index.js"
    }));
    await assert.rejects(buildLocalTestArguments({
      root,
      target: "local-server",
      suite: "test",
      testFile: "test/missing.test.js"
    }));
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("rejects symbolic-link test files", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "rpg-test-runner-"));
  try {
    await mkdir(path.join(root, "local-server", "test"), { recursive: true });
    const outside = path.join(root, "outside.test.js");
    await writeFile(outside, "import test from 'node:test';");
    await symlink(outside, path.join(root, "local-server", "test", "linked.test.js"), "file");
    await assert.rejects(buildLocalTestArguments({
      root,
      target: "local-server",
      suite: "test",
      testFile: "test/linked.test.js"
    }), /symboliques/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("rejects targeting outside local-server test runs", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "rpg-test-runner-"));
  try {
    await assert.rejects(buildLocalTestArguments({
      root,
      target: "server",
      suite: "test",
      testName: "specific case"
    }), /uniquement disponible/);
    await assert.rejects(buildLocalTestArguments({
      root,
      target: "local-server",
      suite: "typecheck",
      testName: "specific case"
    }), /uniquement disponible/);
    await assert.rejects(buildLocalTestArguments({
      root,
      target: "local-server",
      suite: "test",
      testName: "   "
    }), /Nom de test invalide/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});


test("rejects test files reached through a symbolic-link directory outside the test root", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "rpg-test-runner-"));
  try {
    await mkdir(path.join(root, "local-server", "test"), { recursive: true });
    const outside = path.join(root, "outside");
    await mkdir(outside, { recursive: true });
    await writeFile(path.join(outside, "escape.test.js"), "import test from 'node:test';");
    await symlink(outside, path.join(root, "local-server", "test", "linked"), "junction");
    await assert.rejects(buildLocalTestArguments({
      root,
      target: "local-server",
      suite: "test",
      testFile: "test/linked/escape.test.js"
    }), /chemins de test symboliques/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("keeps the full test suite when no selector is provided", async () => {
  assert.deepEqual(await buildLocalTestArguments({
    root: tmpdir(),
    target: "local-server",
    suite: "test"
  }), []);
});


test("rejects test names containing control characters", async () => {
  await assert.rejects(buildLocalTestArguments({
    root: tmpdir(),
    target: "local-server",
    suite: "test",
    testName: "unsafe\nname"
  }), /Nom de test invalide/);
});


test("escapes all regular-expression metacharacters in literal test names", async () => {
  assert.deepEqual(await buildLocalTestArguments({
    root: tmpdir(),
    target: "local-server",
    suite: "test",
    testName: "literal .*+?^$(){}|[]\\"
  }), ["--test-name-pattern=literal \\.\\*\\+\\?\\^\\$\\(\\)\\{\\}\\|\\[\\]\\\\"]);
});


test("rejects symbolic-link directories that point elsewhere inside local-server", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "rpg-test-runner-"));
  try {
    await mkdir(path.join(root, "local-server", "test"), { recursive: true });
    const outsideTestRoot = path.join(root, "local-server", "src");
    await mkdir(outsideTestRoot, { recursive: true });
    await writeFile(path.join(outsideTestRoot, "escape.test.js"), "import test from 'node:test';");
    await symlink(outsideTestRoot, path.join(root, "local-server", "test", "linked"), "junction");
    await assert.rejects(buildLocalTestArguments({
      root,
      target: "local-server",
      suite: "test",
      testFile: "test/linked/escape.test.js"
    }), /symboliques/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
