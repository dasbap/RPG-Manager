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

async function createFixture(packageVersion = "0.1.1", pluginVersion = "1.0.2") {
  const root = await mkdtemp(path.join(os.tmpdir(), "rpg-plugin-version-"));
  const source = path.join(root, "local-server", "src");
  const manifestDirectory = path.join(root, "plugins", "rpg-manager-local", ".codex-plugin");
  await mkdir(source, { recursive: true });
  await mkdir(manifestDirectory, { recursive: true });
  await writeFile(path.join(root, "local-server", "package.json"), JSON.stringify({
    name: "rpg-manager-local-mcp",
    version: packageVersion,
    dependencies: { "@modelcontextprotocol/sdk": "1.32.3", zod: "4.6.7" }
  }));
  await writeFile(path.join(manifestDirectory, "plugin.json"), JSON.stringify({
    name: "rpg-manager-local",
    version: pluginVersion
  }));
  return { root, source };
}

test("reads the Marketplace plugin and server versions independently", async () => {
  const fixture = await createFixture("0.2.0", "1.0.2");
  try {
    const result = await readPluginVersion(fixture.source);
    assert.deepEqual(result.plugin, { name: "rpg-manager-local", version: "1.0.2" });
    assert.deepEqual(result.server, { name: "rpg-manager-local-mcp", version: "0.2.0" });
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

test("reports invalid plugin and server versions without treating them as consistent", async () => {
  const fixture = await createFixture("0.1.3-01", "invalid");
  try {
    const result = await readPluginVersion(fixture.source);
    assert.equal(result.consistent, false);
    assert.equal(result.issues.length, 2);
    assert.match(result.issues[0], /package.json/);
    assert.match(result.issues[1], /RPG Manager Local/);
  } finally {
    await rm(fixture.root, { recursive: true, force: true });
  }
});
