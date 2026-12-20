import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { isSemanticVersion, readPluginVersion } from "../src/plugin-version.js";

test("accepts valid semantic versions", () => {
  for (const version of ["0.1.1", "1.0.0", "1.2.3-beta.1", "1.2.3+build.7", "1.2.3-0", "1.2.3-0A"]) {
    assert.equal(isSemanticVersion(version), true, version);
  }
});

test("rejects invalid semantic versions", () => {
  for (const version of ["1", "1.2", "01.2.3", "v1.2.3", "latest", "1.2.3-01", "1.2.3-foo..bar", "1.2.3-foo.", "1.2.3+build..7"]) {
    assert.equal(isSemanticVersion(version), false, version);
  }
});

async function createFixture(packageVersion = "0.1.1", pluginVersion = "0.1.1") {
  const root = await mkdtemp(path.join(os.tmpdir(), "rpg-plugin-version-"));
  const source = path.join(root, "local-server", "src");
  await mkdir(source, { recursive: true });
  await writeFile(path.join(root, "local-server", "package.json"), JSON.stringify({
    name: "rpg-manager-local-mcp",
    version: packageVersion,
    dependencies: { "@modelcontextprotocol/sdk": "1.32.3", zod: "4.6.7" }
  }));
  await writeFile(path.join(root, "plugin.json"), JSON.stringify({
    name: "rpg-manager",
    version: pluginVersion
  }));
  return { root, source };
}

test("reads plugin, server and declared component versions", async () => {
  const fixture = await createFixture();
  try {
    const result = await readPluginVersion(fixture.source);
    assert.deepEqual(result.plugin, { name: "rpg-manager", version: "0.1.1" });
    assert.deepEqual(result.server, { name: "rpg-manager-local-mcp", version: "0.1.1" });
    assert.equal(result.consistent, true);
    assert.deepEqual(result.issues, []);
    assert.deepEqual(result.declaredDependencies, [
      { name: "@modelcontextprotocol/sdk", version: "1.32.3" },
      { name: "zod", version: "4.6.7" }
    ]);
  } finally {
    await rm(fixture.root, { recursive: true, force: true });
  }
});

test("reports mismatched plugin and server versions", async () => {
  const fixture = await createFixture("0.1.1", "0.2.0");
  try {
    const result = await readPluginVersion(fixture.source);
    assert.equal(result.consistent, false);
    assert.equal(result.issues.length, 1);
  } finally {
    await rm(fixture.root, { recursive: true, force: true });
  }
});

test("reports invalid versions without treating them as consistent", async () => {
  const fixture = await createFixture("0.1.3-01", "0.1.1");
  try {
    const result = await readPluginVersion(fixture.source);
    assert.equal(result.consistent, false);
    assert.match(result.issues[0], /package.json/);
  } finally {
    await rm(fixture.root, { recursive: true, force: true });
  }
});
