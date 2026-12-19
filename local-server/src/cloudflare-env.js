import { lstat, readFile } from "node:fs/promises";
import path from "node:path";
import { parseEnv } from "node:util";

export async function loadCloudflareEnvironment({ root, serverDirectory, baseEnv = process.env }) {
  const environment = { ...baseEnv };
  const loadedKeys = new Set();
  const files = [
    path.join(serverDirectory, ".env.local"),
    path.join(serverDirectory, ".env"),
    path.join(root, ".env.local"),
    path.join(root, ".env")
  ];

  for (const file of files) {
    let info;
    try {
      info = await lstat(file);
    } catch (error) {
      if (error?.code === "ENOENT") continue;
      throw new Error("Impossible de lire la configuration locale Cloudflare.");
    }
    if (info.isSymbolicLink()) throw new Error("Les fichiers .env symboliques sont refusés.");
    if (!info.isFile()) continue;

    let parsed;
    try {
      parsed = parseEnv(await readFile(file, "utf8"));
    } catch {
      throw new Error("Impossible de lire la configuration locale Cloudflare.");
    }
    for (const [name, value] of Object.entries(parsed)) {
      if (!loadedKeys.has(name)) {
        environment[name] = value;
        loadedKeys.add(name);
      }
    }
  }

  if (!environment.CLOUDFLARE_API_TOKEN || !environment.CLOUDFLARE_ACCOUNT_ID) {
    throw new Error("Variables Cloudflare manquantes. Vérifie CLOUDFLARE_API_TOKEN et CLOUDFLARE_ACCOUNT_ID dans un fichier .env local.");
  }
  if (!/^[a-f0-9]{32}$/i.test(environment.CLOUDFLARE_ACCOUNT_ID)) {
    throw new Error("CLOUDFLARE_ACCOUNT_ID doit être un identifiant Cloudflare de 32 caractères hexadécimaux.");
  }

  return environment;
}
