import { readFile } from "node:fs/promises";
import path from "node:path";

const semanticVersionPattern = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/;

export function isSemanticVersion(version) {
  return typeof version === "string" && semanticVersionPattern.test(version);
}

export async function readPluginVersion(packageDirectory) {
  const packagePath = path.join(packageDirectory, "../package.json");
  const packageData = JSON.parse(await readFile(packagePath, "utf8"));
  if (!isSemanticVersion(packageData.version)) {
    throw new Error("La version du plugin doit respecter Semantic Versioning 2.0.0.");
  }
  return {
    name: packageData.name,
    version: packageData.version
  };
}
