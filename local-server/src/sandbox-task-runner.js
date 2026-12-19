import { spawn, execFile } from "node:child_process";
import { promisify } from "node:util";
import { readFile, rename, writeFile, access } from "node:fs/promises";
import path from "node:path";

const execFileAsync = promisify(execFile);
const [root, stateDirectory, id, target, suite] = process.argv.slice(2);
if (!root || !stateDirectory || !/^[0-9a-f-]{36}$/.test(id || "") || !["server", "local-server"].includes(target) || !["test", "typecheck"].includes(suite)) {
  process.exit(2);
}

const statePath = path.join(stateDirectory, `${id}.json`);
const cancelPath = path.join(stateDirectory, `${id}.cancel`);
const logPath = path.join(stateDirectory, `${id}.log`);
let child;
let stopping = false;
let stopPromise;
let cancelCheck;

async function update(patch) {
  let current = {};
  try { current = JSON.parse(await readFile(statePath, "utf8")); } catch {}
  const temporary = `${statePath}.${process.pid}.tmp`;
  await writeFile(temporary, JSON.stringify({ ...current, ...patch, updated_at: new Date().toISOString() }), { mode: 0o600 });
  await rename(temporary, statePath);
}

async function stop(signal = "SIGTERM") {
  if (stopping) return;
  if (stopPromise) return stopPromise;
  if (!child || child.exitCode !== null) {
    stopping = true;
    return;
  }
  stopPromise = (async () => {
    if (process.platform === "win32") {
      try {
        await execFileAsync("taskkill", ["/PID", String(child.pid), "/T", "/F"], { windowsHide: true, timeout: 15000 });
      } catch (error) {
        if (error.code !== 128) throw error;
      }
    } else {
      try {
        process.kill(-child.pid, signal);
      } catch (error) {
        if (error.code !== "ESRCH") throw error;
      }
    }
    stopping = true;
  })();
  try {
    await stopPromise;
  } finally {
    if (!stopping) stopPromise = undefined;
  }
}

process.on("SIGTERM", () => { void stop("SIGTERM").catch(() => {}); });
process.on("SIGINT", () => { void stop("SIGINT").catch(() => {}); });

try {
  await update({ status: "running", started_at: new Date().toISOString(), runner_pid: process.pid });
  const { createWriteStream } = await import("node:fs");
  const output = createWriteStream(logPath, { flags: "a", mode: 0o600 });
  child = spawn("npm", ["run", suite], {
    cwd: path.join(root, target),
    detached: process.platform !== "win32",
    windowsHide: true,
    shell: process.platform === "win32",
    stdio: ["ignore", "pipe", "pipe"]
  });
  child.stdout.pipe(output, { end: false });
  child.stderr.pipe(output, { end: false });
  cancelCheck = setInterval(async () => {
    try {
      await access(cancelPath);
      await stop();
    } catch (error) {
      if (error.code !== "ENOENT") await update({ cancellation_error: String(error.message || error) });
    }
  }, 300);
  const code = await new Promise((resolve, reject) => {
    child.once("error", reject);
    child.once("close", resolve);
  });
  clearInterval(cancelCheck);
  output.end();
  await new Promise(resolve => output.once("close", resolve));
  await update({
    status: stopping ? "cancelled" : code === 0 ? "completed" : "failed",
    exit_code: code,
    conclusion: stopping ? "cancelled" : code === 0 ? "success" : "failure",
    finished_at: new Date().toISOString()
  });
} catch (error) {
  if (cancelCheck) clearInterval(cancelCheck);
  await update({ status: "failed", conclusion: "failure", error: String(error.message || error), finished_at: new Date().toISOString() });
  process.exitCode = 1;
}
