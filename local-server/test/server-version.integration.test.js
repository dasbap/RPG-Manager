import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

const testDirectory = path.dirname(fileURLToPath(import.meta.url));
const repositoryRoot = path.resolve(testDirectory, "../..");
const serverEntry = path.resolve(testDirectory, "../src/index.js");

test("starts the MCP server and exposes consistent plugin version diagnostics", async () => {
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [serverEntry],
    env: { ...process.env, RPG_MANAGER_ROOT: repositoryRoot }
  });
  const client = new Client({ name: "rpg-manager-local-integration-test", version: "1.0.0" });

  try {
    await client.connect(transport);

    const serverVersion = client.getServerVersion();
    assert.equal(serverVersion?.name, "rpg-manager-local");
    assert.equal(serverVersion?.version, "0.1.1");

    const { tools } = await client.listTools();
    assert.ok(tools.some((tool) => tool.name === "get_plugin_version"));

    const result = await client.callTool({ name: "get_plugin_version", arguments: {} });
    assert.equal(result.isError, undefined);

    const diagnostic = JSON.parse(result.content[0].text);
    assert.equal(diagnostic.plugin.version, "0.1.1");
    assert.equal(diagnostic.server.version, "0.1.1");
    assert.equal(diagnostic.consistent, true);
    assert.deepEqual(diagnostic.issues, []);
    assert.equal(diagnostic.versioning, "SemVer 2.0.0");
  } finally {
    await client.close();
  }
});
