import { readFile } from "node:fs/promises";
import path from "node:path";

const semanticVersionPattern = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-((?:0|[1-9]\d*|\d*[A-Za-z-][0-9A-Za-z-]*)(?:\.(?:0|[1-9]\d*|\d*[A-Za-z-][0-9A-Za-z-]*))*))?(?:\+([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?$/;

export function isSemanticVersion(version) {
  return typeof version === "string" && semanticVersionPattern.test(version);
}

async function readJson(filePath, label) {
  try {
    return JSON.parse(await readFile(filePath, "utf8"));
  } catch (error) {
    throw new Error(`Impossible de lire ${label} : ${error.message}`);
  }
}

export async function readPluginVersion(packageDirectory) {
  const packageData = await readJson(path.join(packageDirectory, "../package.json"), "package.json");
  const manifestData = await readJson(path.join(packageDirectory, "../../plugin.json"), "plugin.json");
  const issues = [];

  if (!isSemanticVersion(packageData.version)) {
    issues.push("La version du serveur dans package.json n'est pas une version SemVer 2.0.0 valide.");
  }
  if (!isSemanticVersion(manifestData.version)) {
    issues.push("La version du plugin dans plugin.json n'est pas une version SemVer 2.0.0 valide.");
  }
  if (isSemanticVersion(packageData.version) && isSemanticVersion(manifestData.version) && packageData.version !== manifestData.version) {
    issues.push("Les versions du serveur et du manifeste plugin.json sont incohérentes.");
  }

  return {
    version: packageData.version,
    plugin: { name: manifestData.name, version: manifestData.version },
    server: { name: packageData.name, version: packageData.version },
    declaredDependencies: Object.entries(packageData.dependencies ?? {}).map(([name, version]) => ({ name, version })),
    consistent: issues.length === 0,
    issues
  };
}
