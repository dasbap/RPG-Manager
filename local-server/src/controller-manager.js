import { spawn } from "node:child_process";
import { execFile } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { mkdir, open, readFile, realpath, rename, rm, stat, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";
import { consumeVisualAccess } from "./visual-access.js";
import { isWithinRoot } from "./security.js";

const execFileAsync = promisify(execFile);
const moduleName = "jeuxRPG.multiplayer.controller";
const captureScript = fileURLToPath(new URL("./windows-capture.ps1", import.meta.url));
const maximumLogSize = 30000;

function stateDirectory(root) {
  const key = createHash("sha256").update(root).digest("hex").slice(0, 20);
  return path.join(os.tmpdir(), `rpg-manager-controller-${key}`);
}

async function readState(root) {
  try {
    return JSON.parse(await readFile(path.join(stateDirectory(root), "controller.json"), "utf8"));
  } catch {
    return null;
  }
}

async function writeState(root, state) {
  const directory = stateDirectory(root);
  await writeFile(path.join(directory, "controller.json"), JSON.stringify(state, null, 2), { mode: 0o600 });
}

async function isLockOwnerAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error?.code === "EPERM";
  }
}

async function removeAbandonedStartLock(lockPath) {
  let lock;
  try {
    lock = JSON.parse(await readFile(lockPath, "utf8"));
  } catch {
    const info = await stat(lockPath).catch(() => null);
    if (!info || Date.now() - info.mtimeMs < 300000) return false;
  }
  if (lock && await isLockOwnerAlive(lock.pid)) return false;
  const stalePath = `${lockPath}.stale-${randomUUID()}`;
  try {
    await rename(lockPath, stalePath);
  } catch {
    return false;
  }
  await rm(stalePath, { force: true });
  return true;
}

async function withStartLock(root, callback) {
  const directory = stateDirectory(root);
  await mkdir(directory, { recursive: true, mode: 0o700 });
  const lockPath = path.join(directory, "start.lock");
  const token = randomUUID();
  let handle;
  try {
    handle = await open(lockPath, "wx", 0o600);
  } catch (error) {
    if (error?.code !== "EEXIST" || !(await removeAbandonedStartLock(lockPath))) {
      throw new Error("Une opération sur le contrôleur est déjà en cours.");
    }
    try {
      handle = await open(lockPath, "wx", 0o600);
    } catch {
      throw new Error("Une opération sur le contrôleur est déjà en cours.");
    }
  }
  try {
    await handle.writeFile(JSON.stringify({ pid: process.pid, token, created_at: new Date().toISOString() }));
    return await callback();
  } finally {
    await handle.close();
    try {
      const current = JSON.parse(await readFile(lockPath, "utf8"));
      if (current.token === token) await rm(lockPath, { force: true });
    } catch {}
  }
}

export async function resolveGameConfiguration({ projectDirectory = "projects/authored", platform = process.platform, env = process.env }) {
  if (platform !== "win32") throw new Error("Le lancement et la capture du contrôleur graphique sont actuellement pris en charge sous Windows uniquement.");
  const configuredRoot = env.RPG_GAME_ROOT;
  if (!configuredRoot) throw new Error("Définissez RPG_GAME_ROOT vers la racine du dépôt dasbap/jeux_RPG.");
  const gameRoot = await realpath(path.resolve(configuredRoot));
  const modulePath = await realpath(path.join(gameRoot, "jeuxRPG", "multiplayer", "controller.py"));
  if (!isWithinRoot(gameRoot, modulePath)) throw new Error("Le module du contrôleur sort de la racine du jeu.");
  const relativeProject = typeof projectDirectory === "string" && projectDirectory.trim() ? projectDirectory : "projects/authored";
  if (path.isAbsolute(relativeProject) || path.win32.isAbsolute(relativeProject) || relativeProject.split(/[\\/]/).some(part => part === "..")) {
    throw new Error("Le dossier de projet doit être relatif à RPG_GAME_ROOT.");
  }
  const absoluteProject = await realpath(path.resolve(gameRoot, relativeProject));
  const projectInfo = await stat(absoluteProject);
  if (!isWithinRoot(gameRoot, absoluteProject) || !projectInfo.isDirectory()) throw new Error("Le dossier du projet est invalide ou sort de RPG_GAME_ROOT.");
  return { gameRoot, projectDirectory: path.relative(gameRoot, absoluteProject) };
}

async function processCommandLine(pid) {
  const script = `(Get-CimInstance Win32_Process -Filter 'ProcessId = ${Number(pid)}' -ErrorAction SilentlyContinue).CommandLine`;
  const { stdout } = await execFileAsync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", script], {
    windowsHide: true,
    timeout: 10000,
    maxBuffer: 65536
  });
  return stdout.trim();
}

function controllerRuntime(overrides = {}) {
  return {
    platform: overrides.platform ?? process.platform,
    env: overrides.env ?? process.env,
    spawn: overrides.spawn ?? spawn,
    execFileAsync: overrides.execFileAsync ?? execFileAsync,
    isProcessAlive: overrides.isProcessAlive ?? ((pid) => {
      try {
        process.kill(pid, 0);
        return true;
      } catch {
        return false;
      }
    }),
    getProcessCommandLine: overrides.getProcessCommandLine ?? processCommandLine
  };
}

async function isManagedProcess(state, runtime) {
  if (!state?.pid || !Number.isInteger(state.pid)) return false;
  try {
    if (!runtime.isProcessAlive(state.pid)) return false;
    const commandLine = await runtime.getProcessCommandLine(state.pid);
    return commandLine.includes(moduleName) && commandLine.includes(state.project_directory);
  } catch {
    return false;
  }
}

async function readLog(root) {
  const state = await readState(root);
  if (!state?.log_path) return "";
  try {
    const log = await readFile(state.log_path, "utf8");
    return log.slice(-maximumLogSize);
  } catch {
    return "";
  }
}

export async function startController({ root, projectDirectory = "projects/authored", runtime: overrides = {} }) {
  const runtime = controllerRuntime(overrides);
  return withStartLock(root, async () => {
    const current = await readState(root);
    if (await isManagedProcess(current, runtime)) {
      return { ...current, status: "running", already_running: true, output: await readLog(root) };
    }
    const config = await resolveGameConfiguration({ projectDirectory, platform: runtime.platform, env: runtime.env });
    const directory = stateDirectory(root);
    const logPath = path.join(directory, "controller.log");
    const logHandle = await open(logPath, "a", 0o600);
    const python = runtime.env.RPG_MANAGER_PYTHON || "pythonw.exe";
    const child = runtime.spawn(python, ["-m", moduleName, config.projectDirectory], {
      cwd: config.gameRoot,
      detached: true,
      windowsHide: false,
      stdio: ["ignore", logHandle.fd, logHandle.fd]
    });
    try {
      await new Promise((resolve, reject) => {
        child.once("spawn", resolve);
        child.once("error", reject);
      });
    } catch (error) {
      await logHandle.close();
      throw new Error(`Impossible de démarrer le contrôleur : ${error.message}`);
    }
    child.unref();
    await logHandle.close();
    const state = {
      controller_id: randomUUID(),
      status: "running",
      pid: child.pid,
      gameRoot: config.gameRoot,
      project_directory: config.projectDirectory,
      started_at: new Date().toISOString(),
      log_path: logPath
    };
    await writeState(root, state);
    return { ...state, output: await readLog(root) };
  });
}

export async function getControllerStatus(root, overrides = {}) {
  const runtime = controllerRuntime(overrides);
  const state = await readState(root);
  if (!state) return { status: "stopped", configured: Boolean(runtime.env.RPG_GAME_ROOT), message: "Aucun contrôleur démarré par RPG Manager Local." };
  const running = await isManagedProcess(state, runtime);
  const updated = { ...state, status: running ? "running" : "stopped", output: await readLog(root) };
  if (!running && state.status !== "stopped") {
    updated.pid = null;
    updated.stopped_at = new Date().toISOString();
    await writeState(root, updated);
  }
  return updated;
}

export async function stopController(root, overrides = {}) {
  const runtime = controllerRuntime(overrides);
  return withStartLock(root, async () => {
    const state = await readState(root);
    if (!state || !(await isManagedProcess(state, runtime))) {
      return { status: "stopped", stopped: true, message: "Le contrôleur n'est pas en cours d'exécution." };
    }
    await runtime.execFileAsync("taskkill.exe", ["/PID", String(state.pid)], {
      windowsHide: true,
      timeout: 10000,
      maxBuffer: 65536
    });
    const updated = { ...state, status: "stop_requested", stop_requested_at: new Date().toISOString() };
    await writeState(root, updated);
    return { ...updated, stopped: false, message: "Demande d'arrêt envoyée à la fenêtre du contrôleur." };
  });
}

export async function captureControllerWindow({ root, accessId, runtime: overrides = {} }) {
  const runtime = controllerRuntime(overrides);
  await consumeVisualAccess({ root, accessId });
  const state = await readState(root);
  if (!(await isManagedProcess(state, runtime))) throw new Error("Le contrôleur n'est pas actif ou son processus ne peut pas être vérifié.");
  const outputPath = path.join(stateDirectory(root), `capture-${randomUUID()}.png`);
  try {
    await runtime.execFileAsync("powershell.exe", [
      "-NoProfile",
      "-NonInteractive",
      "-ExecutionPolicy", "Bypass",
      "-File", captureScript,
      "-ProcessId", String(state.pid),
      "-OutputPath", outputPath
    ], {
      windowsHide: true,
      timeout: 20000,
      maxBuffer: 65536
    });
    const image = await readFile(outputPath);
    if (!image.length || image.length > 8 * 1024 * 1024) throw new Error("La capture est vide ou dépasse la limite de 8 Mo.");
    return { data: image.toString("base64"), mimeType: "image/png", captured_at: new Date().toISOString(), process_id: state.pid };
  } finally {
    await rm(outputPath, { force: true });
  }
}
