import { readFile } from "node:fs/promises";
import path from "node:path";

const semanticVersionPattern = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-((?:0|[1-9]\d*|\d*[A-Za-z-][0-9A-Za-z-]*)(?:\.(?:0|[1-9]\d*|\d*[A-Za-z-][0-9A-Za-z-]*))*))?(?:\+([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?$/;

export function isSemanticVersion(version) {
  return typeof version === "string" && semanticVersionPattern.test(version);
}

export async function readServerVersion(packageDirectory) {
  let packageData;
  try {
    packageData = JSON.parse(await readFile(path.join(packageDirectory, "../package.json"), "utf8"));
  } catch (error) {
    throw new Error("Impossible de lire package.json : " + error.message);
  }

  if (!isSemanticVersion(packageData.version)) {
    throw new Error("La version du serveur MCP dans package.json n'est pas une version SemVer 2.0.0 valide.");
  }

  return { name: packageData.name, version: packageData.version };
}

export function getLoadedPluginVersion() {
  return {
    loaded_version: null,
    status: "unavailable",
    source: "gpt_runtime",
    reason: "ChatGPT ne transmet pas la version du package Marketplace aux appels d'outils MCP. La version serverInfo.version identifie le serveur MCP, pas la version du plugin Marketplace."
  };
}
