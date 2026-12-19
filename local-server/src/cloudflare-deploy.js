import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { loadCloudflareEnvironment } from "./cloudflare-env.js";

const execFileAsync = promisify(execFile);

export async function deployCloudflareLocal({
  root,
  serverDirectory,
  currentBranch,
  git,
  baseEnv = process.env,
  platform = process.platform,
  execute = execFileAsync,
  loadEnvironment = loadCloudflareEnvironment
}) {
  const branch = await currentBranch();
  if (branch !== "main") {
    throw new Error("Déploiement refusé : la branche locale doit être main.");
  }

  const status = await git(["status", "--porcelain"]);
  if (status) {
    throw new Error("Déploiement refusé : le dépôt local doit être propre.");
  }

  const cloudflareEnv = await loadEnvironment({ root, serverDirectory, baseEnv });
  const secretValues = Object.entries(cloudflareEnv)
    .filter(([name, value]) => value && /TOKEN|SECRET|PASSWORD|PRIVATE|ACCOUNT_ID|API_KEY/i.test(name))
    .map(([, value]) => value)
    .filter((value) => value.length > 3);
  const redact = (value) => secretValues.reduce((output, secret) => output.split(secret).join("[REDACTED]"), value);
  const childEnv = {
    ...baseEnv,
    CLOUDFLARE_API_TOKEN: cloudflareEnv.CLOUDFLARE_API_TOKEN,
    CLOUDFLARE_ACCOUNT_ID: cloudflareEnv.CLOUDFLARE_ACCOUNT_ID
  };
  const windows = platform === "win32";
  const options = {
    cwd: serverDirectory,
    env: childEnv,
    windowsHide: true,
    timeout: 180000,
    maxBuffer: 2 * 1024 * 1024
  };

  try {
    const command = windows ? cloudflareEnv.ComSpec || "cmd.exe" : "npm";
    const args = windows ? ["/d", "/s", "/c", "npm.cmd run deploy"] : ["run", "deploy"];
    const { stdout, stderr } = await execute(command, args, options);
    return {
      deployed: true,
      target: "Cloudflare Worker",
      branch,
      stdout: redact(stdout).slice(-20000),
      stderr: redact(stderr).slice(-10000)
    };
  } catch (error) {
    return {
      deployed: false,
      target: "Cloudflare Worker",
      branch,
      code: error?.code ?? null,
      stdout: redact(String(error?.stdout ?? "")).slice(-20000),
      stderr: redact(String(error?.stderr ?? error?.message ?? "Échec du déploiement.")).slice(-10000)
    };
  }
}
