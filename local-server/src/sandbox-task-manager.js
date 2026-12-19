import { spawn } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const runnerPath = fileURLToPath(new URL("./sandbox-task-runner.js", import.meta.url));
const maximumLogSize = 30000;

function taskDirectory(root) {
  const key = createHash("sha256").update(root).digest("hex").slice(0, 20);
  return path.join(os.tmpdir(), `rpg-manager-sandbox-${key}`);
}

function validateTaskId(id) {
  if (typeof id !== "string" || !/^[0-9a-f-]{36}$/i.test(id)) throw new Error("Identifiant de tâche invalide.");
}

async function readTask(directory, id) {
  validateTaskId(id);
  const statePath = path.join(directory, `${id}.json`);
  let state;
  try {
    state = JSON.parse(await readFile(statePath, "utf8"));
  } catch {
    throw new Error("Tâche introuvable ou état inaccessible.");
  }
  let output = "";
  try {
    const log = await readFile(path.join(directory, `${id}.log`), "utf8");
    output = log.slice(-maximumLogSize);
  } catch {}
  if (["pending", "running"].includes(state.status) && state.runner_pid) {
    try {
      process.kill(state.runner_pid, 0);
    } catch {
      state.status = "interrupted";
      state.conclusion = "unknown";
      state.error = "Le processus de suivi n'est plus actif ; état final indisponible.";
    }
  }
  return { ...state, output, can_resume: ["pending", "running"].includes(state.status) };
}

export async function startSandboxTask({ root, target, suite }) {
  if (!["server", "local-server"].includes(target) || !["test", "typecheck"].includes(suite)) {
    throw new Error("Seuls les scripts test et typecheck de server/ et local-server/ sont autorisés.");
  }
  const directory = taskDirectory(root);
  await mkdir(directory, { recursive: true, mode: 0o700 });
  const id = randomUUID();
  const statePath = path.join(directory, `${id}.json`);
  await writeFile(statePath, JSON.stringify({
    task_id: id,
    target,
    suite,
    status: "pending",
    created_at: new Date().toISOString()
  }), { mode: 0o600 });
  const child = spawn(process.execPath, [runnerPath, root, directory, id, target, suite], {
    cwd: root,
    detached: true,
    windowsHide: true,
    stdio: "ignore"
  });
  child.unref();
  await new Promise((resolve, reject) => {
    child.once("spawn", resolve);
    child.once("error", reject);
  });
  const state = JSON.parse(await readFile(statePath, "utf8"));
  state.runner_pid = child.pid;
  await writeFile(statePath, JSON.stringify(state), { mode: 0o600 });
  return { task_id: id, target, suite, status: "pending", runner_pid: child.pid };
}

export async function getSandboxTaskStatus(root, id) {
  return readTask(taskDirectory(root), id);
}

export async function waitForSandboxTask(root, id, { timeoutSeconds = 60, pollIntervalMs = 1000, now = Date.now, sleep = ms => new Promise(resolve => setTimeout(resolve, ms)), fetchStatus = taskId => getSandboxTaskStatus(root, taskId) } = {}) {
  if (!Number.isInteger(timeoutSeconds) || timeoutSeconds < 1 || timeoutSeconds > 300) {
    throw new Error("Le timeout doit être compris entre 1 et 300 secondes.");
  }
  const deadline = now() + timeoutSeconds * 1000;
  let current = await fetchStatus(id);
  while (["pending", "running"].includes(current.status)) {
    const remaining = deadline - now();
    if (remaining <= 0) break;
    await sleep(Math.min(pollIntervalMs, remaining));
    current = await fetchStatus(id);
  }
  const timedOut = ["pending", "running"].includes(current.status);
  return {
    ...current,
    timed_out: timedOut,
    task_cancelled: current.status === "cancelled",
    can_resume: timedOut,
    message: timedOut
      ? "Délai d'attente atteint. La tâche continue ; rappelez wait_sandbox_task avec le même task_id."
      : "La tâche n'est plus en cours."
  };
}

export async function cancelSandboxTask(root, id) {
  const current = await getSandboxTaskStatus(root, id);
  if (!["pending", "running"].includes(current.status)) {
    return { ...current, cancellation_requested: false };
  }
  if (!current.runner_pid) throw new Error("PID du processus indisponible.");
  process.kill(current.runner_pid, "SIGTERM");
  return { task_id: id, status: current.status, cancellation_requested: true };
}
