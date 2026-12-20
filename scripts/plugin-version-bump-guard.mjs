import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";

const manifestPath = "plugins/rpg-manager-local/.codex-plugin/plugin.json";
const sourcePrefixes = [
  "local-server/",
  "skills/rpg-manager-local-auto/",
  "skills/rpg-manager-local-tunnel/",
  "skills/rpg-manager-local-version-guard/",
  "skills/rpg-manager-local-plugin-update/",
  "plugins/rpg-manager-local/"
];

export function compareVersions(left, right) {
  const pattern = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/;
  const a = pattern.exec(left);
  const b = pattern.exec(right);
  if (!a || !b) throw new Error("Les versions doivent respecter SemVer 2.0.0.");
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
    const leftNumeric = /^(0|[1-9]\d*)$/.test(leftParts[index]);
    const rightNumeric = /^(0|[1-9]\d*)$/.test(rightParts[index]);
    if (leftNumeric && rightNumeric) return Math.sign(Number(leftParts[index]) - Number(rightParts[index]));
    if (leftNumeric !== rightNumeric) return leftNumeric ? -1 : 1;
    return leftParts[index] < rightParts[index] ? -1 : 1;
  }
  return 0;
}

export function hasLocalPluginSourceChanges(files) {
  return files.some(file => sourcePrefixes.some(prefix => file.startsWith(prefix)) && file !== manifestPath);
}

export function validateVersionBump({ changedFiles, previousVersion, nextVersion }) {
  const required = hasLocalPluginSourceChanges(changedFiles);
  const comparison = compareVersions(nextVersion, previousVersion);
  const valid = comparison >= 0 && (!required || comparison > 0);
  return { required, valid, previousVersion, nextVersion };
}

function git(...args) {
  return execFileSync("git", args, { encoding: "utf8" }).trim();
}

function main() {
  const [base, head] = process.argv.slice(2);
  if (!base || !head) throw new Error("Usage: node scripts/plugin-version-bump-guard.mjs <base-sha> <head-sha>");
  const changedFiles = git("diff", "--name-only", `${base}...${head}`).split(/\r?\n/).filter(Boolean);
  const result = validateVersionBump({
    changedFiles,
    previousVersion: JSON.parse(git("show", `${base}:${manifestPath}`)).version,
    nextVersion: JSON.parse(git("show", `${head}:${manifestPath}`)).version
  });
  if (!result.valid) {
    throw new Error(`RPG Manager Local a changé sans augmentation de version : ${result.previousVersion} → ${result.nextVersion}. Incrémente ${manifestPath} avant la fusion.`);
  }
  process.stdout.write(result.required
    ? `Version RPG Manager Local validée : ${result.previousVersion} → ${result.nextVersion}\n`
    : "Aucun changement du package RPG Manager Local : aucune augmentation requise.\n");
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    main();
  } catch (error) {
    process.stderr.write(error.message + "\n");
    process.exitCode = 1;
  }
}
