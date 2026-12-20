import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { lstat, readdir, readFile, realpath, stat } from "node:fs/promises";
import path from "node:path";
import { isSafeRelativePath, isWithinRoot, validateSafeCommand } from "./security.js";

const execFileAsync = promisify(execFile);
const ignoredDirectories = new Set([".git", "node_modules", ".venv", "venv", "__pycache__", "dist", "build", ".next", ".wrangler"]);
const maximumFileSize = 200 * 1024;
const maximumOutputLength = 30000;
const maximumSearchFiles = 1000;

function clip(value) {
  return String(value ?? "").slice(0, maximumOutputLength);
}

function safeRelative(value) {
  if (value === "." || value === "") return "";
  if (!isSafeRelativePath(value)) throw new Error("Chemin invalide ou fichier sensible interdit.");
  return value;
}

async function resolveExisting(root, relativePath, expectedType) {
  const relative = safeRelative(relativePath);
  const candidate = path.resolve(root, relative);
  if (!isWithinRoot(root, candidate)) throw new Error("Le chemin sort du dossier autorisé.");
  let cursor = root;
  for (const segment of relative ? relative.split(/[\\/]/) : []) {
    cursor = path.join(cursor, segment);
    if ((await lstat(cursor)).isSymbolicLink()) throw new Error("Les liens symboliques ne sont pas accessibles.");
  }
  const resolved = await realpath(candidate);
  if (!isWithinRoot(root, resolved)) throw new Error("Le chemin réel sort du dossier autorisé.");
  const info = await stat(resolved);
  if (expectedType && (expectedType === "file" ? !info.isFile() : !info.isDirectory())) {
    throw new Error(expectedType === "file" ? "Le chemin indiqué n'est pas un fichier." : "Le chemin indiqué n'est pas un dossier.");
  }
  return { absolute: resolved, info };
}

async function listDirectory(directory, relative, depth = 0, tree = false, output = []) {
  const entries = await readdir(directory, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.isSymbolicLink() || (entry.isDirectory() && ignoredDirectories.has(entry.name))) continue;
    const childRelative = relative ? `${relative}/${entry.name}` : entry.name;
    if (!isSafeRelativePath(childRelative)) continue;
    output.push({ path: childRelative, type: entry.isDirectory() ? "directory" : "file" });
    if (tree && entry.isDirectory() && depth < 2 && output.length < 500) {
      await listDirectory(path.join(directory, entry.name), childRelative, depth + 1, true, output);
    }
    if (output.length >= 500) break;
  }
  return output;
}

async function collectFiles(directory, relative, output = []) {
  if (output.length >= maximumSearchFiles) return output;
  const entries = await readdir(directory, { withFileTypes: true });
  for (const entry of entries) {
    if (output.length >= maximumSearchFiles) break;
    if (entry.isSymbolicLink() || (entry.isDirectory() && ignoredDirectories.has(entry.name))) continue;
    const childRelative = relative ? `${relative}/${entry.name}` : entry.name;
    if (!isSafeRelativePath(childRelative)) continue;
    const absolute = path.join(directory, entry.name);
    if (entry.isDirectory()) await collectFiles(absolute, childRelative, output);
    else if (entry.isFile()) output.push({ absolute, relative: childRelative });
  }
  return output;
}

export async function executeSafeCommand({ root, command, arguments: args = [], working_directory = "." }) {
  const normalized = validateSafeCommand(command, args);
  const safeRoot = await realpath(root);
  const cwdRelative = safeRelative(working_directory);
  const cwd = cwdRelative ? (await resolveExisting(safeRoot, cwdRelative, "directory")).absolute : safeRoot;

  if (normalized === "pwd") return { command, success: true, output: cwd };

  if (normalized === "ls") {
    const target = args[0] ? path.posix.join(cwdRelative, safeRelative(args[0])) : cwdRelative;
    const { absolute } = await resolveExisting(safeRoot, target, "directory");
    const entries = await listDirectory(absolute, target, 0, false);
    return { command, success: true, entries };
  }

  if (normalized === "cat") {
    const target = path.posix.join(cwdRelative, safeRelative(args[0]));
    const { absolute, info } = await resolveExisting(safeRoot, target, "file");
    if (info.size > maximumFileSize) throw new Error("Lecture refusée : le fichier dépasse 200 Ko.");
    return { command, success: true, path: target, output: clip(await readFile(absolute, "utf8")) };
  }

  if (normalized === "grep") {
    const query = args[0];
    const target = args[1] ? path.posix.join(cwdRelative, safeRelative(args[1])) : cwdRelative;
    const { absolute, info } = await resolveExisting(safeRoot, target);
    const files = info.isDirectory() ? await collectFiles(absolute, target) : [{ absolute, relative: target }];
    const matches = [];
    for (const file of files) {
      if (matches.length >= 100) break;
      const fileInfo = await stat(file.absolute);
      if (!fileInfo.isFile() || fileInfo.size > maximumFileSize) continue;
      let content;
      try {
        content = await readFile(file.absolute, "utf8");
      } catch {
        continue;
      }
      const lines = content.split(/\r?\n/);
      for (let index = 0; index < lines.length && matches.length < 100; index++) {
        if (lines[index].toLowerCase().includes(query.toLowerCase())) {
          matches.push({ path: file.relative, line: index + 1, text: lines[index].slice(0, 500) });
        }
      }
    }
    return { command, success: true, query, matches, truncated: matches.length >= 100 || files.length >= maximumSearchFiles };
  }

  if (normalized === "git") {
    const gitArgs = {
      status: ["status", "--short", "--branch"],
      diff: ["diff", "--no-ext-diff", "--unified=3"],
      log: ["log", "-5", "--oneline"],
      fetch: ["fetch", "origin"],
      switch: ["switch", args[1]],
      pull: ["pull", "--ff-only", "origin", args[3]]
    }[args[0]];
    const { stdout, stderr } = await execFileAsync("git", gitArgs, {
      cwd: root,
      windowsHide: true,
      timeout: 30000,
      maxBuffer: 1024 * 1024
    });
    return { command, success: true, output: clip(stdout), stderr: clip(stderr) };
  }

  if (normalized === "node") {
    const { stdout } = await execFileAsync("node", ["--version"], {
      cwd: root, windowsHide: true, timeout: 30000, maxBuffer: 65536
    });
    return { command, success: true, output: clip(stdout) };
  }

  if (normalized === "npm") {
    const versionOnly = args[0] === "--version" || args[0] === "-v";
    if (!versionOnly && !["local-server", "server"].includes(cwdRelative)) {
      throw new Error("Les scripts npm sont limités aux dossiers local-server/ et server/.");
    }
    const npmArgs = versionOnly ? ["--version"] : args[0] === "test" ? ["test"] : ["run", args[1]];
    if (!versionOnly) {
      const scripts = {
        "local-server": { test: "node --test", typecheck: "node --check src/index.js && node --check src/security.js && node --check src/command-executor.js && node --check src/workflow-monitor.js && node --check src/sandbox-task-manager.js && node --check src/sandbox-task-runner.js" },
        server: { test: "vitest run", typecheck: "tsc --noEmit" }
      };
      const packageJson = JSON.parse(await readFile(path.join(cwd, "package.json"), "utf8"));
      const scriptName = args[0] === "test" ? "test" : args[1];
      if (packageJson.scripts?.[scriptName] !== scripts[cwdRelative][scriptName]) {
        throw new Error("Script npm refusé : sa définition ne correspond pas au script approuvé.");
      }
    }
    const { stdout, stderr } = await execFileAsync("npm", npmArgs, {
      cwd: versionOnly ? root : cwd,
      windowsHide: true,
      timeout: 30000,
      maxBuffer: 2 * 1024 * 1024,
      shell: process.platform === "win32"
    });
    return { command, success: true, output: clip(stdout), stderr: clip(stderr) };
  }

  throw new Error("Commande non prise en charge.");
}
