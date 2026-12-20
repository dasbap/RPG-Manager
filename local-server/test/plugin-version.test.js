import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { getLoadedPluginVersion, isSemanticVersion, readServerVersion } from "../src/plugin-version.js";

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

test("reads only the running MCP server version from package.json", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "rpg-server-version-"));
  const source = path.join(root, "local-server", "src");
  await mkdir(source, { recursive: true });
  await writeFile(path.join(root, "local-server", "package.json"), JSON.stringify({
    name: "rpg-manager-local-mcp",
    version: "0.2.0"
  }));

  try {
    assert.deepEqual(await readServerVersion(source), {
      name: "rpg-manager-local-mcp",
      version: "0.2.0"
    });
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("never infers the Marketplace version from repository files", () => {
  assert.deepEqual(getLoadedPluginVersion(), {
    loaded_version: null,
    status: "unavailable",
    source: "gpt_runtime",
    reason: "ChatGPT ne transmet pas la version du package Marketplace aux appels d'outils MCP. La version serverInfo.version identifie le serveur MCP, pas la version du plugin Marketplace."
  });
});
