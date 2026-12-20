import { readFile, writeFile } from "node:fs/promises";

export function detectChanges(previous, current) {
  return Object.entries(current)
    .filter(([name, sha]) => previous[name] !== sha)
    .map(([name]) => name);
}

async function main() {
  const statePath = process.env.PLUGIN_SYNC_STATE_PATH ?? ".github/plugin-sync-state.json";
  const reportPath = process.env.PLUGIN_SYNC_REPORT_PATH ?? "plugin-sync-report.json";
  const previousState = JSON.parse(await readFile(statePath, "utf8"));
  const current = {
    rpg_manager_local: process.env.LOCAL_SERVER_SHA,
    rpg_manager: process.env.RPG_MANAGER_SOURCE_SHA
  };

  for (const [name, sha] of Object.entries(current)) {
    if (!sha || !/^[a-f0-9]{40}$/i.test(sha)) {
      throw new Error(`Missing or invalid source SHA for ${name}`);
    }
  }

  const changed = detectChanges(previousState.last_successful_sync ?? {}, current);
  const report = {
    status: changed.length ? "publication_required" : "already_synchronized",
    changed,
    current,
    previous: previousState.last_successful_sync ?? {},
    publication_automated: false,
    reason: changed.length
      ? "No supported Plugin Creator publishing API is configured for GitHub Actions. No release or synchronized state was changed."
      : "Both source fingerprints match the last successfully synchronized state."
  };

  await writeFile(reportPath, `${JSON.stringify(report, null, 2)}\n`);
  if (process.env.GITHUB_OUTPUT) {
    const output = [
      `has_changes=${changed.length > 0}`,
      `changed_apps=${changed.join(",")}`,
      `status=${report.status}`
    ].join("\n") + "\n";
    await writeFile(process.env.GITHUB_OUTPUT, output, { flag: "a" });
  }
  process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch(error => {
    process.stderr.write(`${error.message}\n`);
    process.exitCode = 1;
  });
}
