import test from "node:test";
import assert from "node:assert/strict";
import { access, readFile, readdir } from "node:fs/promises";
import path from "node:path";

const root = process.cwd();
const exists = async file => access(path.join(root, file)).then(() => true, () => false);

test("marketplace entries resolve to valid bundled plugins and skills", async () => {
  const marketplace = JSON.parse(await readFile(path.join(root, ".agents/plugins/marketplace.json"), "utf8"));
  assert.equal(typeof marketplace.name, "string");
  assert.equal(typeof marketplace.interface?.displayName, "string");
  assert.equal(marketplace.plugins.length, 2);

  for (const entry of marketplace.plugins) {
    assert.equal(entry.source.source, "local");
    assert.ok(entry.source.path.startsWith("./plugins/"));
    assert.equal(entry.policy.installation, "AVAILABLE");
    assert.equal(entry.policy.authentication, "ON_USE");
    assert.equal(typeof entry.category, "string");

    const directory = entry.source.path.slice(2);
    assert.equal(path.basename(directory), entry.name);
    const manifestPath = path.join(directory, ".codex-plugin/plugin.json");
    const manifest = JSON.parse(await readFile(path.join(root, manifestPath), "utf8"));
    assert.equal(manifest.name, entry.name);
    assert.match(manifest.version, /^\d+\.\d+\.\d+$/);
    assert.equal(manifest.apps, "./.app.json");
    assert.equal(manifest.skills, "./skills/");
    assert.ok(await exists(path.join(directory, ".app.json")));

    const skillsPath = path.join(root, directory, "skills");
    const skillDirectories = await readdir(skillsPath, { withFileTypes: true });
    assert.ok(skillDirectories.some(item => item.isDirectory()));
    for (const skillDirectory of skillDirectories.filter(item => item.isDirectory())) {
      const skillPath = path.join(skillsPath, skillDirectory.name, "SKILL.md");
      const content = await readFile(skillPath, "utf8");
      const name = /^name:\s*(.+)$/m.exec(content)?.[1]?.trim();
      assert.equal(name, skillDirectory.name);
    }
  }
});
