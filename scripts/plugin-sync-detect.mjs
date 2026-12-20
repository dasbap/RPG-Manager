import { cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";

export const PLUGINS = {
  rpg_manager_local: {
    directory: "plugins/rpg-manager-local",
    manifest: "plugins/rpg-manager-local/.codex-plugin/plugin.json",
    skills: [
      ["skills/rpg-manager-local-auto", "plugins/rpg-manager-local/skills/local-agent-auto"],
      ["skills/rpg-manager-local-tunnel", "plugins/rpg-manager-local/skills/rpg-manager-local-tunnel"],
      ["skills/rpg-manager-local-version-guard", "plugins/rpg-manager-local/skills/rpg-manager-local-version-guard"],
      ["skills/rpg-manager-local-plugin-update", "plugins/rpg-manager-local/skills/rpg-manager-local-plugin-update"]
    ]
  },
  rpg_manager: {
    directory: "plugins/rpg-manager",
    manifest: "plugins/rpg-manager/.codex-plugin/plugin.json",
    skills: [
      ["skills/rpg-manager-code", "plugins/rpg-manager/skills/rpg-manager-code"],
      ["skills/rpg-manager-version-guard", "plugins/rpg-manager/skills/rpg-manager-version-guard"]
    ]
  }
};

export function detectChanges(previous, current) {
  return Object.entries(current)
    .filter(([name, fingerprint]) => previous[name] !== fingerprint)
    .map(([name]) => name);
}

export function incrementPatch(version) {
  const match = /^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/.exec(version);
  if (!match) throw new Error("Invalid SemVer version: " + version);
  const patch = Number(match[3]);
  if (!Number.isSafeInteger(patch) || patch === Number.MAX_SAFE_INTEGER) {
    throw new Error("Patch version cannot be incremented safely: " + version);
  }
  return match[1] + "." + match[2] + "." + (patch + 1);
}

export function compareVersions(left, right) {
  const pattern = /^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/;
  const a = pattern.exec(left);
  const b = pattern.exec(right);
  if (!a || !b) throw new Error("Invalid SemVer version.");
  for (let index = 1; index <= 3; index += 1) {
    const difference = Number(a[index]) - Number(b[index]);
    if (difference !== 0) return Math.sign(difference);
  }
  if (a[4] === undefined || b[4] === undefined) {
    if (a[4] === b[4]) return 0;
    return a[4] === undefined ? 1 : -1;
  }
  const leftParts = a[4].split(".");
  const rightParts = b[4].split(".");
  for (let index = 0; index < Math.max(leftParts.length, rightParts.length); index += 1) {
    if (leftParts[index] === undefined) return -1;
    if (rightParts[index] === undefined) return 1;
    if (leftParts[index] === rightParts[index]) continue;
    const leftNumeric = /^(0|[1-9][0-9]*)$/.test(leftParts[index]);
    const rightNumeric = /^(0|[1-9][0-9]*)$/.test(rightParts[index]);
    if (leftNumeric && rightNumeric) return Math.sign(Number(leftParts[index]) - Number(rightParts[index]));
    if (leftNumeric !== rightNumeric) return leftNumeric ? -1 : 1;
    return leftParts[index] < rightParts[index] ? -1 : 1;
  }
  return 0;
}

export function createSyncResult(previousState, current, versions, syncedAt = new Date().toISOString()) {
  const previous = previousState.last_synced_sources ?? {};
  const bootstrap = Object.keys(previous).length === 0;
  const changed = bootstrap ? [] : detectChanges(previous, current);
  const nextSources = bootstrap ? { ...current } : { ...previous };
  const nextVersions = bootstrap
    ? { ...versions }
    : { ...(previousState.last_synced_versions ?? versions) };
  const updates = [];

  for (const name of changed) {
    const currentVersion = versions[name];
    const previousVersion = previousState.last_synced_versions?.[name] ?? currentVersion;
    const minimumVersion = incrementPatch(previousVersion);
    const nextVersion = compareVersions(currentVersion, minimumVersion) >= 0
      ? currentVersion
      : minimumVersion;
    nextSources[name] = current[name];
    nextVersions[name] = nextVersion;
    updates.push({
      app: name,
      plugin: name === "rpg_manager_local" ? "RPG Manager Local" : "RPG Manager",
      source_fingerprint: current[name],
      previous_version: currentVersion,
      next_version: nextVersion
    });
  }

  return {
    changed,
    updates,
    state: {
      schema_version: 4,
      last_synced_sources: nextSources,
      last_synced_versions: nextVersions,
      last_synced_at: changed.length ? syncedAt : (previousState.last_synced_at ?? {})
    },
    report: {
      status: bootstrap
        ? "marketplace_packages_bootstrapped"
        : changed.length
          ? "marketplace_packages_updated"
          : "marketplace_packages_current",
      changed,
      updates,
      synced_at: syncedAt,
      collector_publication: "pending_marketplace_collector"
    }
  };
}

async function syncSkills(root, pluginName) {
  for (const [source, destination] of PLUGINS[pluginName].skills) {
    const sourcePath = path.join(root, source);
    const destinationPath = path.join(root, destination);
    await rm(destinationPath, { recursive: true, force: true });
    await mkdir(path.dirname(destinationPath), { recursive: true });
    await cp(sourcePath, destinationPath, { recursive: true, errorOnExist: true });
  }
}

export async function syncPluginPackages(root, previousState, current, syncedAt = new Date().toISOString()) {
  for (const [name, fingerprint] of Object.entries(current)) {
    if (!fingerprint || !/^[a-f0-9]{40,64}$/i.test(fingerprint)) {
      throw new Error("Missing or invalid source fingerprint for " + name);
    }
  }

  const versions = {};
  for (const [name, config] of Object.entries(PLUGINS)) {
    const manifest = JSON.parse(await readFile(path.join(root, config.manifest), "utf8"));
    const expectedManifestName = name.replaceAll("_", "-");
    if (manifest.name !== expectedManifestName) {
      throw new Error("Plugin identity mismatch for " + name + ": expected " + expectedManifestName + ", received " + manifest.name);
    }
    versions[name] = manifest.version;
    await syncSkills(root, name);
  }

  const result = createSyncResult(previousState, current, versions, syncedAt);
  for (const update of result.updates) {
    const config = PLUGINS[update.app];
    const manifestPath = path.join(root, config.manifest);
    const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
    manifest.version = update.next_version;
    await writeFile(manifestPath, JSON.stringify(manifest, null, 2) + "\n");
  }

  await writeFile(path.join(root, ".github/plugin-sync-state.json"), JSON.stringify(result.state, null, 2) + "\n");
  await writeFile(path.join(root, "plugin-sync-report.json"), JSON.stringify(result.report, null, 2) + "\n");
  return result;
}

async function main() {
  const root = process.cwd();
  const previousState = JSON.parse(await readFile(path.join(root, ".github/plugin-sync-state.json"), "utf8"));
  const current = {
    rpg_manager_local: process.env.LOCAL_PLUGIN_SOURCE_FINGERPRINT,
    rpg_manager: process.env.RPG_MANAGER_SOURCE_FINGERPRINT
  };
  const result = await syncPluginPackages(root, previousState, current);
  process.stdout.write(JSON.stringify(result.report, null, 2) + "\n");
}
if (import.meta.url === "file://" + process.argv[1]) {
  main().catch(error => {
    process.stderr.write(error.message + "\n");
    process.exitCode = 1;
  });
}
