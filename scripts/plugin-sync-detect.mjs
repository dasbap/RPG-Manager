import { readFile, writeFile } from "node:fs/promises";

export function detectChanges(previous, current) {
  return Object.entries(current)
    .filter(([name, sha]) => previous[name] !== sha)
    .map(([name]) => name);
}

export function createSyncResult(previousState, current, confirmations, confirmedAt = new Date().toISOString()) {
  const previous = previousState.last_confirmed_sync ?? {};
  const changed = detectChanges(previous, current);
  const confirmed = Object.entries(confirmations)
    .filter(([name, requested]) => requested && Object.hasOwn(current, name))
    .map(([name]) => name);
  const pending = changed.filter(name => !confirmed.includes(name));
  const nextConfirmed = { ...previous };
  const nextDates = { ...(previousState.last_confirmed_at ?? {}) };

  for (const name of confirmed) {
    nextConfirmed[name] = current[name];
    nextDates[name] = confirmedAt;
  }

  const state = confirmed.length
    ? {
        schema_version: 2,
        last_confirmed_sync: nextConfirmed,
        last_confirmed_at: nextDates
      }
    : previousState;
  const report = {
    status: pending.length
      ? "sync_confirmation_required"
      : confirmed.length
        ? "sync_confirmed"
        : "sources_match_last_confirmation",
    changed,
    confirmed,
    pending,
    current,
    previous,
    sync_confirmed: confirmed.length > 0,
    publication_automated: false,
    reason: pending.length
      ? `Synchronization remains pending for: ${pending.join(", ")}. Confirm only the plugins that were actually synchronized in the Marketplace.`
      : confirmed.length
        ? "The operator confirmed the Marketplace synchronization for the listed plugins. Their source fingerprints were recorded."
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

  const confirmations = {
    rpg_manager_local: process.env.CONFIRM_RPG_MANAGER_LOCAL === "true",
    rpg_manager: process.env.CONFIRM_RPG_MANAGER === "true"
  };
  const { report, state } = createSyncResult(previousState, current, confirmations);

  if (report.sync_confirmed) {
    await writeFile(statePath, `${JSON.stringify(state, null, 2)}\n`);
  }

  await writeFile(reportPath, `${JSON.stringify(report, null, 2)}\n`);
  if (process.env.GITHUB_OUTPUT) {
    const output = [
      `has_changes=${report.pending.length > 0}`,
      `changed_apps=${report.pending.join(",")}`,
      `confirmed_apps=${report.confirmed.join(",")}`,
      `status=${report.status}`,
      `sync_confirmed=${report.sync_confirmed}`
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
