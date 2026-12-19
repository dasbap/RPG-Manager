import { createHash, randomUUID } from "node:crypto";
import { mkdir, open, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

export const visualApprovalPhrase = "J'autorise la capture de la fenêtre du contrôleur pour cette intervention uniquement.";

function accessDirectory(root) {
  const key = createHash("sha256").update(root).digest("hex").slice(0, 20);
  return path.join(os.tmpdir(), `rpg-manager-controller-${key}`, "visual-access");
}

function validateId(value) {
  if (typeof value !== "string" || !/^[0-9a-f-]{36}$/i.test(value)) throw new Error("Identifiant d'autorisation invalide.");
}

async function withAccessLock(directory, id, callback) {
  const lockPath = path.join(directory, `${id}.lock`);
  let handle;
  try {
    handle = await open(lockPath, "wx", 0o600);
  } catch {
    throw new Error("Cette autorisation est déjà en cours d'utilisation.");
  }
  try {
    return await callback();
  } finally {
    await handle.close();
    await rm(lockPath, { force: true });
  }
}

export async function requestVisualAccess({ root, now = Date.now }) {
  const directory = accessDirectory(root);
  await mkdir(directory, { recursive: true, mode: 0o700 });
  const requestId = randomUUID();
  const expiresAt = new Date(now() + 120000).toISOString();
  await writeFile(path.join(directory, `${requestId}.json`), JSON.stringify({
    request_id: requestId,
    status: "pending",
    scope: "single-window-capture",
    created_at: new Date(now()).toISOString(),
    expires_at: expiresAt
  }), { mode: 0o600 });
  return {
    request_id: requestId,
    status: "pending",
    expires_at: expiresAt,
    required_confirmation: visualApprovalPhrase,
    message: "Aucune capture ne sera effectuée avant une confirmation explicite de l'utilisateur."
  };
}

export async function authorizeVisualAccess({ root, requestId, confirmation, now = Date.now }) {
  validateId(requestId);
  if (confirmation !== visualApprovalPhrase) throw new Error("Confirmation explicite refusée ou incorrecte.");
  const directory = accessDirectory(root);
  return withAccessLock(directory, requestId, async () => {
    const file = path.join(directory, `${requestId}.json`);
    let state;
    try {
      state = JSON.parse(await readFile(file, "utf8"));
    } catch {
      throw new Error("Demande d'accès introuvable.");
    }
    if (state.status !== "pending" || Date.parse(state.expires_at) <= now()) throw new Error("La demande d'accès a expiré ou a déjà été utilisée.");
    const updated = {
      ...state,
      status: "authorized",
      authorized_at: new Date(now()).toISOString(),
      expires_at: new Date(now() + 60000).toISOString(),
      uses_remaining: 1
    };
    await writeFile(file, JSON.stringify(updated), { mode: 0o600 });
    return { request_id: requestId, status: "authorized", uses_remaining: 1, expires_at: updated.expires_at };
  });
}

export async function consumeVisualAccess({ root, accessId, now = Date.now }) {
  validateId(accessId);
  const directory = accessDirectory(root);
  return withAccessLock(directory, accessId, async () => {
    const file = path.join(directory, `${accessId}.json`);
    let state;
    try {
      state = JSON.parse(await readFile(file, "utf8"));
    } catch {
      throw new Error("Autorisation visuelle introuvable.");
    }
    if (state.status !== "authorized" || state.uses_remaining !== 1 || Date.parse(state.expires_at) <= now()) {
      throw new Error("Accès visuel refusé : autorisation absente, expirée ou déjà consommée.");
    }
    await writeFile(file, JSON.stringify({
      ...state,
      status: "consumed",
      uses_remaining: 0,
      consumed_at: new Date(now()).toISOString()
    }), { mode: "w", flag: "w" });
    return { request_id: accessId, status: "consumed" };
  });
}
