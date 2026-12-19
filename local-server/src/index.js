import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { readdir, readFile, writeFile, realpath, stat, lstat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { isProtectedBranch, isSafeRelativePath, isWithinRoot } from "./security.js";
import { executeSafeCommand } from "./command-executor.js";
import { getWorkflowRunStatus, waitForWorkflowRun } from "./workflow-monitor.js";
import { cancelSandboxTask, getSandboxTaskStatus, startSandboxTask, waitForSandboxTask } from "./sandbox-task-manager.js";

const execFileAsync = promisify(execFile);
const packageDirectory = path.dirname(fileURLToPath(import.meta.url));
const root = await realpath(path.resolve(process.env.RPG_MANAGER_ROOT || path.join(packageDirectory, "../..")));
const ignoredDirectories = new Set([".git", "node_modules", ".venv", "venv", "__pycache__", "dist", "build", ".next", ".wrangler"]);
const maximumFileSize = 200 * 1024;

function resolvePath(relativePath) {
  if (!isSafeRelativePath(relativePath)) {
    throw new Error("Chemin invalide ou fichier sensible interdit.");
  }
  const absolutePath = path.resolve(root, relativePath);
  if (!isWithinRoot(root, absolutePath)) {
    throw new Error("Le chemin sort du dossier autorisé.");
  }
  return absolutePath;
}

async function ensureInsideRoot(absolutePath, allowMissing = false) {
  let checkedPath = absolutePath;
  if (allowMissing) {
    try {
      checkedPath = await realpath(absolutePath);
    } catch {
      let parent = path.dirname(absolutePath);
      while (true) {
        try {
          checkedPath = path.join(await realpath(parent), path.basename(absolutePath));
          break;
        } catch {
          const next = path.dirname(parent);
          if (next === parent) throw new Error("Impossible de vérifier le chemin.");
          parent = next;
        }
      }
    }
  } else {
    checkedPath = await realpath(absolutePath);
  }
  if (!isWithinRoot(root, checkedPath)) {
    throw new Error("Le chemin réel sort du dossier autorisé.");
  }
  return checkedPath;
}

async function git(args) {
  const { stdout } = await execFileAsync("git", args, {
    cwd: root,
    windowsHide: true,
    maxBuffer: 1024 * 1024
  });
  return stdout.trim();
}

async function currentBranch() {
  return git(["branch", "--show-current"]);
}

async function walk(directory, relative = "", results = []) {
  const entries = await readdir(directory, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.isSymbolicLink()) continue;
    if (entry.isDirectory() && ignoredDirectories.has(entry.name)) continue;
    const childRelative = relative ? `${relative}/${entry.name}` : entry.name;
    if (!isSafeRelativePath(childRelative)) continue;
    const absolute = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      await walk(absolute, childRelative, results);
    } else if (entry.isFile()) {
      results.push(childRelative);
      if (results.length >= 5000) return results;
    }
  }
  return results;
}

function textResult(value) {
  return { content: [{ type: "text", text: JSON.stringify(value, null, 2) }] };
}

const server = new McpServer({
  name: "rpg-manager-local",
  version: "0.1.0"
});

server.registerTool("get_local_repository_overview", {
  description: "Affiche le chemin racine, la branche active et l'état Git du dépôt RPG Manager local.",
  inputSchema: {}
}, async () => {
  const [branch, status, topLevel] = await Promise.all([
    currentBranch(),
    git(["status", "--short", "--branch"]),
    readdir(root, { withFileTypes: true })
  ]);
  return textResult({
    root,
    branch,
    clean: status.split("\n").filter(Boolean).length <= 1,
    status,
    top_level: topLevel.filter((entry) => !entry.isSymbolicLink()).map((entry) => ({
      name: entry.name,
      type: entry.isDirectory() ? "directory" : "file"
    }))
  });
});

server.registerTool("list_local_files", {
  description: "Liste les fichiers du dépôt local, sans dossiers de dépendances, caches ni fichiers secrets.",
  inputSchema: {
    path: z.string().max(500).default(""),
    limit: z.number().int().min(1).max(500).default(200)
  }
}, async ({ path: relativePath, limit }) => {
  const directory = relativePath ? resolvePath(relativePath) : root;
  const safeDirectory = await ensureInsideRoot(directory);
  const info = await stat(safeDirectory);
  if (!info.isDirectory()) throw new Error("Le chemin indiqué n'est pas un dossier.");
  const files = await walk(safeDirectory, relativePath);
  return textResult({ files: files.slice(0, limit), total_found: files.length, truncated: files.length > limit });
});

server.registerTool("read_local_file", {
  description: "Lit un fichier texte du dépôt local. Les fichiers sensibles et ceux dépassant 200 Ko sont refusés.",
  inputSchema: {
    path: z.string().min(1).max(500)
  }
}, async ({ path: relativePath }) => {
  const absolutePath = await ensureInsideRoot(resolvePath(relativePath));
  const info = await stat(absolutePath);
  if (!info.isFile() || info.size > maximumFileSize) throw new Error("Le fichier est invalide ou dépasse 200 Ko.");
  const content = await readFile(absolutePath, "utf8");
  return textResult({ path: relativePath, size: info.size, content });
});

server.registerTool("search_local_code", {
  description: "Recherche une chaîne dans les fichiers texte du dépôt local.",
  inputSchema: {
    query: z.string().min(2).max(180),
    limit: z.number().int().min(1).max(100).default(30)
  }
}, async ({ query, limit }) => {
  const files = await walk(root);
  const matches = [];
  for (const relativePath of files) {
    if (matches.length >= limit) break;
    const absolutePath = path.join(root, relativePath);
    const info = await stat(absolutePath);
    if (info.size > maximumFileSize) continue;
    let content;
    try {
      content = await readFile(absolutePath, "utf8");
    } catch {
      continue;
    }
    const lines = content.split(/\r?\n/);
    for (let index = 0; index < lines.length && matches.length < limit; index++) {
      if (lines[index].toLowerCase().includes(query.toLowerCase())) {
        matches.push({ path: relativePath, line: index + 1, text: lines[index].slice(0, 500) });
      }
    }
  }
  return textResult({ query, matches, truncated: matches.length >= limit });
});

server.registerTool("write_local_file", {
  description: "Crée ou remplace un fichier local. Autorisé uniquement sur une branche Git dédiée, jamais sur main, master, prod ou production.",
  inputSchema: {
    path: z.string().min(1).max(500),
    content: z.string().max(200000)
  }
}, async ({ path: relativePath, content }) => {
  const branch = await currentBranch();
  if (!branch || isProtectedBranch(branch)) {
    throw new Error("Écriture refusée : bascule d'abord sur une branche de travail dédiée.");
  }
  const absolutePath = resolvePath(relativePath);
  const parent = path.dirname(absolutePath);
  await ensureInsideRoot(parent);
  const safePath = await ensureInsideRoot(absolutePath, true);
  await writeFile(safePath, content, { encoding: "utf8", flag: "w" });
  return textResult({ written: true, path: relativePath, branch, bytes: Buffer.byteLength(content, "utf8") });
});

server.registerTool("get_git_status", {
  description: "Retourne git status --short --branch pour le dépôt local.",
  inputSchema: {}
}, async () => textResult({ status: await git(["status", "--short", "--branch"]) }));

server.registerTool("get_git_diff", {
  description: "Retourne le diff Git local, limité à 100 Ko.",
  inputSchema: {
    staged: z.boolean().default(false)
  }
}, async ({ staged }) => {
  const args = ["diff", "--no-ext-diff", "--unified=3"];
  if (staged) args.push("--cached");
  const diff = await git(args);
  return textResult({ diff: diff.slice(0, 100000), truncated: diff.length > 100000 });
});

server.registerTool("run_local_tests", {
  description: "Lance uniquement les scripts typecheck ou test autorisés dans server/ ou local-server/. Aucune commande arbitraire n'est acceptée.",
  inputSchema: {
    suite: z.enum(["typecheck", "test"]),
    target: z.enum(["server", "local-server"])
  }
}, async ({ suite, target }) => {
  const directory = path.join(root, target);
  await ensureInsideRoot(directory);
  const { stdout, stderr } = await execFileAsync("npm", ["run", suite], {
    cwd: directory,
    windowsHide: true,
    timeout: 120000,
    maxBuffer: 2 * 1024 * 1024
  });
  return textResult({ target, suite, success: true, stdout: stdout.slice(-30000), stderr: stderr.slice(-10000) });
});

server.registerTool("deploy_cloudflare_local", {
  description: "Déploie localement le Worker Cloudflare du dépôt RPG Manager. Charge les variables Cloudflare depuis les fichiers .env locaux sans les afficher. Exige confirm: true, la branche main et un dépôt propre.",
  inputSchema: {
    confirm: z.literal(true)
  }
}, async () => {
  const branch = await currentBranch();
  if (branch !== "main") {
    throw new Error("Déploiement refusé : la branche locale doit être main.");
  }
  const status = await git(["status", "--porcelain"]);
  if (status) {
    throw new Error("Déploiement refusé : le dépôt local doit être propre.");
  }
  const serverDirectory = await ensureInsideRoot(path.join(root, "server"));
  const envFiles = [
    path.join(root, ".env"),
    path.join(root, ".env.local"),
    path.join(serverDirectory, ".env"),
    path.join(serverDirectory, ".env.local")
  ];
  for (const envFile of envFiles) {
    try {
      const info = await lstat(envFile);
      if (info.isFile() && !info.isSymbolicLink()) process.loadEnvFile(envFile);
    } catch (error) {
      if (error?.code !== "ENOENT") throw new Error("Impossible de charger la configuration locale Cloudflare.");
    }
  }
  if (!process.env.CLOUDFLARE_API_TOKEN || !process.env.CLOUDFLARE_ACCOUNT_ID) {
    throw new Error("Variables Cloudflare manquantes. Vérifie CLOUDFLARE_API_TOKEN et CLOUDFLARE_ACCOUNT_ID dans un fichier .env local.");
  }
  const secretValues = Object.entries(process.env)
    .filter(([name, value]) => value && /TOKEN|SECRET|PASSWORD|PRIVATE|ACCOUNT_ID|API_KEY/i.test(name))
    .map(([, value]) => value)
    .filter((value) => value.length > 3);
  const redact = (value) => secretValues.reduce((output, secret) => output.split(secret).join("[REDACTED]"), value);
  try {
    const { stdout, stderr } = await execFileAsync("npm", ["run", "deploy"], {
      cwd: serverDirectory,
      env: process.env,
      windowsHide: true,
      timeout: 180000,
      maxBuffer: 2 * 1024 * 1024
    });
    return textResult({
      deployed: true,
      target: "Cloudflare Worker",
      branch,
      stdout: redact(stdout).slice(-20000),
      stderr: redact(stderr).slice(-10000)
    });
  } catch (error) {
    return textResult({
      deployed: false,
      target: "Cloudflare Worker",
      branch,
      code: error?.code ?? null,
      stdout: redact(String(error?.stdout ?? "")).slice(-20000),
      stderr: redact(String(error?.stderr ?? error?.message ?? "Échec du déploiement.")).slice(-10000)
    });
  }
});

server.registerTool("execute_local_command", {
  description: "Exécute une commande locale de la liste blanche. Syntaxe PowerShell limitée : navigation, lecture, recherche, Git, versions Node/npm et tests autorisés. Aucun shell ni script arbitraire.",
  inputSchema: {
    command: z.enum(["pwd", "Get-Location", "ls", "dir", "Get-ChildItem", "cat", "type", "Get-Content", "grep", "Select-String", "git", "node", "npm"]),
    arguments: z.array(z.string().max(500)).max(8).default([]),
    working_directory: z.string().max(500).default(".")
  }
}, async ({ command, arguments: args, working_directory }) => {
  const result = await executeSafeCommand({ root, command, arguments: args, working_directory });
  return textResult(result);
});


server.registerTool("run_powershell_sandbox", {
  description: "Expose une console à syntaxe PowerShell limitée, réutilisant l'exécuteur local sécurisé et ses contrôles de chemins, liens symboliques et commandes autorisées.",
  inputSchema: {
    command: z.enum(["pwd", "Get-Location", "ls", "dir", "Get-ChildItem", "cat", "type", "Get-Content", "grep", "findstr", "Select-String", "git", "node", "npm"]),
    args: z.array(z.string().max(500)).max(8).default([]),
    working_directory: z.string().max(500).default(".")
  }
}, async ({ command, args, working_directory }) => {
  if (args.some((arg) => !isSafeCommandArgument(arg))) {
    throw new Error("Argument refusé par le sandbox.");
  }
  return textResult(await executeSafeCommand({ root, command, arguments: args, working_directory }));
});


server.registerTool("get_workflow_status", {
  description: "Retourne immédiatement le dernier état d'un workflow GitHub Actions sans attendre.",
  inputSchema: {
    url: z.string().url().max(1000)
  }
}, async ({ url }) => textResult(await getWorkflowRunStatus(url)));

server.registerTool("wait_workflow", {
  description: "Attend la fin d'un workflow GitHub Actions pendant une durée limitée. En cas de timeout, retourne son dernier état sans annuler le workflow ; rappelez cet outil avec la même URL pour reprendre le suivi.",
  inputSchema: {
    url: z.string().url().max(1000),
    timeout_seconds: z.number().int().min(1).max(300).default(60)
  }
}, async ({ url, timeout_seconds }) => textResult(await waitForWorkflowRun(url, { timeoutSeconds: timeout_seconds })));


server.registerTool("start_sandbox_task", {
  description: "Lance en arrière-plan un script npm approuvé dans server/ ou local-server/. La tâche continue même si un appel d'attente expire ou si la connexion MCP est interrompue.",
  inputSchema: {
    target: z.enum(["server", "local-server"]),
    suite: z.enum(["test", "typecheck"])
  }
}, async ({ target, suite }) => textResult(await startSandboxTask({ root, target, suite })));

server.registerTool("get_sandbox_task_status", {
  description: "Retourne l'état et les dernières sorties d'une tâche sandbox identifiée par task_id.",
  inputSchema: {
    task_id: z.string().uuid()
  }
}, async ({ task_id }) => textResult(await getSandboxTaskStatus(root, task_id)));

server.registerTool("wait_sandbox_task", {
  description: "Attend une tâche sandbox pendant 1 à 300 secondes. En cas de timeout, retourne l'état courant sans arrêter la tâche ; rappeler avec le même task_id pour reprendre.",
  inputSchema: {
    task_id: z.string().uuid(),
    timeout_seconds: z.number().int().min(1).max(300).default(60)
  }
}, async ({ task_id, timeout_seconds }) => textResult(await waitForSandboxTask(root, task_id, { timeoutSeconds: timeout_seconds })));

server.registerTool("cancel_sandbox_task", {
  description: "Demande l'arrêt d'une tâche sandbox en cours.",
  inputSchema: {
    task_id: z.string().uuid()
  }
}, async ({ task_id }) => textResult(await cancelSandboxTask(root, task_id)));

const transport = new StdioServerTransport();
await server.connect(transport);
