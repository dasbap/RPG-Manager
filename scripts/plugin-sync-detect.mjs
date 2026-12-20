import { readFile, writeFile } from "node:fs/promises";

export function detectChanges(previous, current) {
  return Object.entries(current)
    .filter(([name, sha]) => previous[name] !== sha)
    .map(([name]) => name);
}

export function createSyncResult(previousState, current, confirmSync, confirmedAt = new Date().toISOString()) {
  const previous = previousState.last_confirmed_sync ?? {};
  const changed = detectChanges(previous, current);
  const state = confirmSync
    ? {
        schema_version: 2,
        last_confirmed_sync: current,
        last_confirmed_at: confirmedAt
      }
    : previousState;
  const report = {
    status: confirmSync
      ? "sync_confirmed"
      : changed.length
        ? "sync_confirmation_required"
        : "sources_match_last_confirmation",
    changed,
    current,
    previous,
    sync_confirmed: confirmSync,
    publication_automated: false,
    reason: confirmSync
      ? "The operator confirmed that the Marketplace synchronization was completed. Source fingerprints were recorded."
      : changed.length
        ? "Source changes are pending. Synchronize the affected plugins in ChatGPT Administration > Plugins > Marketplaces, then manually run this workflow with confirm_sync enabled."
        : "Both source fingerprints match the last operator-confirmed Marketplace synchronization."
  };
  return { report, state };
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

  const confirmSync = process.env.CONFIRM_SYNC === "true";
  const { report, state } = createSyncResult(previousState, current, confirmSync);

  if (confirmSync) {
    await writeFile(statePath, `${JSON.stringify(state, null, 2)}\\n`);
  }

  await writeFile(reportPath, `${JSON.stringify(report, null, 2)}\\n`);
  if (process.env.GITHUB_OUTPUT) {
    const output = [
      `has_changes=${report.changed.length > 0}`,
      `changed_apps=${report.changed.join(",")}`,
      `status=${report.status}`,
      `sync_confirmed=${report.sync_confirmed}`
    ].join("\\n") + "\\n";
    await writeFile(process.env.GITHUB_OUTPUT, output, { flag: "a" });
  }
  process.stdout.write(`${JSON.stringify(report, null, 2)}\\n`);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch(error => {
    process.stderr.write(`${error.message}\\n`);
    process.exitCode = 1;
  });
}
