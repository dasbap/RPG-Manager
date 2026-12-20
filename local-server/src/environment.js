import process from "node:process";
import { fileURLToPath } from "node:url";

const defaultEnvPath = fileURLToPath(new URL("../.env", import.meta.url));

export function loadLocalEnvironment({ envPath = defaultEnvPath, loadEnvFile = process.loadEnvFile } = {}) {
  try {
    loadEnvFile(envPath);
    return true;
  } catch (error) {
    if (error?.code === "ENOENT") return false;
    throw new Error(`Impossible de charger le fichier de configuration ${envPath}: ${error.message}`, { cause: error });
  }
}
