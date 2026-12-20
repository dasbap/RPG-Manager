import { readFile, writeFile } from "node:fs/promises";

export const PLUGINS = {
  rpg_manager_local: {
    plugin_id: "plugin_asdk_app_6b26e6c83c648191b8e31f16dcb999de",
    name: "RPG Manager Local"
  },
  rpg_manager: {
    plugin_id: "plugin_asdk_app_6b26d624ebe8819192959be36b4427bc",
    name: "RPG Manager"
  }
};

export function detectChanges(previous, current) {
  return Object.entries(current)
    .filter(([name, sha]) => previous[name] !== sha)
    .map(([name]) => name);
}

export function incrementPatch(version) {
  const match = /^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/.exec(version);
  if (!match) throw new Error(`Invalid SemVer version: ${version}`);
  const patch = Number(match[3]);
  if (!Number.isSafeInteger(patch) || patch === Number.MAX_SAFE_INTEGER) {
    throw new Error(`Patch version cannot be incremented safely: ${version}`);
  }
  return `${match[1]}.${match[2]}.${patch + 1}`;
}

export function createSyncResult(previousState, current, confirmations, confirmedAt = new Date().toISOString()) {
  const previous = previousState.last_confirmed_sync ?? {};
  const versions = previousState.last_confirmed_versions ?? {};
  const changed = detectChanges(previous, current);
  const plan = changed.map(name => ({
    app: name,
    plugin: PLUGINS[name].name,
    plugin_id: PLUGINS[name].plugin_id,
    source_sha: current[name],
    current_version: versions[name],
    next_version: incrementPatch(versions[name])
  }));
  const confirmed = plan
    .filter(item => {
      const confirmation = confirmations[item.app] ?? {};
      return confirmation.confirmed === true
        && confirmation.version === item.next_version
        && confirmation.source_sha === item.source_sha
        && typeof confirmation.release_id === "string"
        && confirmation.release_id.trim().length > 0;
    })
    .map(item => item.app);
  const pending = changed.filter(name => !confirmed.includes(name));
  const nextHashes = { ...previous };
  const nextVersions = { ...versions };
  const nextReleaseIds = { ...(previousState.last_confirmed_release_ids ?? {}) };
  const nextDates = { ...(previousState.last_confirmed_at ?? {}) };

  for (const item of plan) {
    if (!confirmed.includes(item.app)) continue;
    const confirmation = confirmations[item.app];
    nextHashes[item.app] = current[item.app];
    nextVersions[item.app] = item.next_version;
    nextReleaseIds[item.app] = confirmation.release_id.trim();
    nextDates[item.app] = confirmedAt;
  }

  const state = confirmed.length
    ? {
        schema_version: 3,
        last_confirmed_sync: nextHashes,
        last_confirmed_versions: nextVersions,
        last_confirmed_release_ids: nextReleaseIds,
        last_confirmed_at: nextDates
      }
    : previousState;
  const report = {
    status: pending.length
      ? "publication_confirmation_required"
      : confirmed.length
        ? "operator_attestation_recorded"
        : "sources_match_last_confirmation",
    changed,
    confirmed,
    pending,
    current,
    previous,
    plan,
    sync_confirmed: confirmed.length > 0,
    publication_automated: false,
    release_verified: false,
    reason: pending.length
      ? `Updates are prepared for: ${pending.join(", ")}. Publish the exact planned version in Plugin Creator, then provide its release ID and confirm it manually.`
      : confirmed.length
        ? "The operator attested that the planned plugin releases were published. The workflow records the supplied release IDs but cannot independently verify them."
        : "Both source fingerprints match the last operator-confirmed release state."
  };
  return { report, state, plan: { generated_at: confirmedAt, updates: plan } };
}

async function main() {
  const statePath = process.env.PLUGIN_SYNC_STATE_PATH ?? ".github/plugin-sync-state.json";
  const reportPath = process.env.PLUGIN_SYNC_REPORT_PATH ?? "plugin-sync-report.json";
  const planPath = process.env.PLUGIN_SYNC_PLAN_PATH ?? "plugin-sync-plan.json";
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
    rpg_manager_local: {
      confirmed: process.env.CONFIRM_RPG_MANAGER_LOCAL === "true",
      version: process.env.CONFIRMED_VERSION_RPG_MANAGER_LOCAL ?? "",
      source_sha: process.env.CONFIRMED_SOURCE_SHA_RPG_MANAGER_LOCAL ?? "",
      release_id: process.env.CONFIRMED_RELEASE_ID_RPG_MANAGER_LOCAL ?? ""
    },
    rpg_manager: {
      confirmed: process.env.CONFIRM_RPG_MANAGER === "true",
      version: process.env.CONFIRMED_VERSION_RPG_MANAGER ?? "",
      source_sha: process.env.CONFIRMED_SOURCE_SHA_RPG_MANAGER ?? "",
      release_id: process.env.CONFIRMED_RELEASE_ID_RPG_MANAGER ?? ""
    }
  };
  const { report, state, plan } = createSyncResult(previousState, current, confirmations);

  if (report.sync_confirmed) {
    await writeFile(statePath, `${JSON.stringify(state, null, 2)}\n`);
  }

  await writeFile(reportPath, `${JSON.stringify(report, null, 2)}\n`);
  await writeFile(planPath, `${JSON.stringify(plan, null, 2)}\n`);
  if (process.env.GITHUB_OUTPUT) {
    const output = [
      `has_changes=${report.pending.length > 0}`,
      `changed_apps=${report.changed.join(",")}`,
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
