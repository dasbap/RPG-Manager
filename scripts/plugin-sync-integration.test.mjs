import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { PLUGINS, syncPluginPackages } from "./plugin-sync-detect.mjs";

test("synchronizes skill files, package versions and state atomically by source", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "rpg-marketplace-sync-"));
  const previousState = {
    schema_version: 4,
    last_synced_sources: {},
    last_synced_versions: {
      rpg_manager_local: "1.0.2",
      rpg_manager: "1.0.1"
    },
    last_synced_at: {}
  };
  const current = {
    rpg_manager_local: "a".repeat(64),
    rpg_manager: "b".repeat(64)
  };

  try {
    await mkdir(path.join(root, ".github"), { recursive: true });
    await writeFile(path.join(root, ".github/plugin-sync-state.json"), JSON.stringify(previousState));
    for (const [name, config] of Object.entries(PLUGINS)) {
      const manifestPath = path.join(root, config.manifest);
      await mkdir(path.dirname(manifestPath), { recursive: true });
      await writeFile(manifestPath, JSON.stringify({
        name,
        version: previousState.last_synced_versions[name],
        apps: "./.app.json",
        skills: "./skills/"
      }));
      for (const [source, destination] of config.skills) {
        const sourcePath = path.join(root, source);
        await mkdir(sourcePath, { recursive: true });
        await writeFile(path.join(sourcePath, "SKILL.md"), `---\nname: ${path.basename(source)}\n---\n${source}\n`);
      }
    }

    const result = await syncPluginPackages(root, previousState, current, "2026-12-20T00:00:00.000Z");

    assert.deepEqual(result.changed, ["rpg_manager_local", "rpg_manager"]);
    assert.deepEqual(result.updates.map(item => item.next_version), ["1.0.3", "1.0.2"]);

    for (const [name, config] of Object.entries(PLUGINS)) {
      const manifest = JSON.parse(await readFile(path.join(root, config.manifest), "utf8"));
      assert.equal(manifest.version, name === "rpg_manager_local" ? "1.0.3" : "1.0.2");
      for (const [, destination] of config.skills) {
        const copied = await readFile(path.join(root, destination, "SKILL.md"), "utf8");
        assert.match(copied, /name:/);
      }
    }

    const storedState = JSON.parse(await readFile(path.join(root, ".github/plugin-sync-state.json"), "utf8"));
    assert.deepEqual(storedState.last_synced_sources, current);
    assert.deepEqual(storedState.last_synced_versions, {
      rpg_manager_local: "1.0.3",
      rpg_manager: "1.0.2"
    });

    const second = await syncPluginPackages(root, storedState, current, "2026-12-20T00:15:00.000Z");
    assert.deepEqual(second.updates, []);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
