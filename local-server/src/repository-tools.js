import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { mkdir, readdir, readFile, realpath, stat, lstat, writeFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { isProtectedBranch, isSafeRelativePath, isWithinRoot } from "./security.js";
import { npmInvocation } from "./npm-runner.js";

const execFileAsync = promisify(execFile);
const ignoredDirectories = new Set([".git", "node_modules", ".venv", "venv", "__pycache__", "dist", "build", ".next", ".wrangler"]);
const maximumFileSize = 200 * 1024;
const repositoryNames = { "rpg-manager": "dasbap/RPG-Manager", "jeux-rpg": "dasbap/jeux_RPG" };
const repositorySchema = z.enum(["rpg-manager", "jeux-rpg"]);

function configuredPath(repository, pluginRoot) {
  if (repository === "rpg-manager") return pluginRoot;
  return path.resolve(process.env.JEUX_RPG_ROOT || path.join(pluginRoot, "..", "jeuxRPG"));
}

async function getRepositoryRoot(repository, pluginRoot) {
  if (!Object.hasOwn(repositoryNames, repository)) throw new Error("Dépôt inconnu.");
  const root = await realpath(configuredPath(repository, pluginRoot));
  const topLevel = await execFileAsync("git", ["rev-parse", "--show-toplevel"], { cwd: root, windowsHide: true });
  if (await realpath(topLevel.stdout.trim()) !== root) throw new Error("Le chemin configuré ne correspond pas à la racine du dépôt Git.");
  return root;
}

function resolvePath(root, relativePath) {
  if (!isSafeRelativePath(relativePath)) throw new Error("Chemin invalide ou fichier sensible interdit.");
  const absolute = path.resolve(root, relativePath);
  if (!isWithinRoot(root, absolute)) throw new Error("Le chemin sort du dossier autorisé.");
  return absolute;
}

async function ensureInsideRoot(root, absolutePath, allowMissing = false) {
  let checked;
  if (allowMissing) {
    let parent = path.dirname(absolutePath);
    while (true) {
      try {
        checked = path.join(await realpath(parent), path.basename(absolutePath));
        break;
      } catch {
        const next = path.dirname(parent);
        if (next === parent) throw new Error("Impossible de vérifier le chemin.");
        parent = next;
      }
    }
  } else {
    checked = await realpath(absolutePath);
  }
  if (!isWithinRoot(root, checked)) throw new Error("Le chemin réel sort du dossier autorisé.");
  return checked;
}

export async function ensureWorkspaceParentDirectory(root, parent) {
  const canonicalRoot = await realpath(root);
  const canonicalParent = path.resolve(canonicalRoot, path.relative(root, parent));
  await ensureInsideRoot(canonicalRoot, canonicalParent, true);
  await mkdir(canonicalParent, { recursive: true });
  return ensureInsideRoot(canonicalRoot, canonicalParent);
}

export async function stageWorkspacePaths(root, paths, commandRunner = execFileAsync) {
  return commandRunner("git", ["--literal-pathspecs", "add", "--", ...paths], {
    cwd: root, windowsHide: true, timeout: 30000, maxBuffer: 2 * 1024 * 1024
  });
}

async function git(root, args, timeout = 30000) {
  const { stdout } = await execFileAsync("git", args, { cwd: root, windowsHide: true, timeout, maxBuffer: 2 * 1024 * 1024 });
  return stdout.trim();
}

async function currentBranch(root) {
  return git(root, ["branch", "--show-current"]);
}

async function walk(directory, relative = "", results = []) {
  const entries = await readdir(directory, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.isSymbolicLink()) continue;
    if (entry.isDirectory() && ignoredDirectories.has(entry.name)) continue;
    const child = relative ? relative + "/" + entry.name : entry.name;
    if (!isSafeRelativePath(child)) continue;
    const absolute = path.join(directory, entry.name);
    if (entry.isDirectory()) await walk(absolute, child, results);
    else if (entry.isFile()) {
      results.push(child);
      if (results.length >= 5000) return results;
    }
  }
  return results;
}

export function matchesGitHubRepository(remote, expectedRepository) {
  let actual;
  const scp = /^git@github\.com:([^/]+\/[^/]+?)(?:\.git)?$/i.exec(remote.trim());
  if (scp) {
    actual = scp[1];
  } else {
    let parsed;
    try {
      parsed = new URL(remote.trim());
    } catch {
      return false;
    }
    if (!["https:", "ssh:"].includes(parsed.protocol) || parsed.hostname.toLowerCase() !== "github.com" ||
        parsed.port || parsed.search || parsed.hash || (parsed.protocol === "https:" && parsed.username)) return false;
    if (parsed.protocol === "ssh:" && parsed.username !== "git") return false;
    actual = parsed.pathname.replace(/^\//, "").replace(/\.git$/i, "");
  }
  return /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(actual) &&
    actual.toLowerCase() === expectedRepository.toLowerCase();
}

function result(value) {
  return { content: [{ type: "text", text: JSON.stringify(value, null, 2) }] };
}

function assertWorkBranch(branch) {
  if (!branch || isProtectedBranch(branch)) throw new Error("Opération refusée sur une branche protégée ou détachée.");
}

function assertBranchName(branch) {
  if (typeof branch !== "string" || branch.length < 3 || branch.length > 240 ||
      !/^[A-Za-z0-9._/-]+$/.test(branch) || branch.startsWith("/") || branch.startsWith("-") ||
      branch.endsWith("/") || branch.endsWith(".") || branch.includes("..") ||
      branch.includes("@{") || branch.includes("//") || isProtectedBranch(branch)) {
    throw new Error("Nom de branche invalide ou protégé.");
  }
}

export function registerWorkspaceTools(server, pluginRoot, { testCommandRunner = execFileAsync } = {}) {
  server.registerTool("get_workspace_overview", {
    description: "Affiche le chemin, la branche, l'état Git et les principaux dossiers du dépôt local sélectionné.",
    inputSchema: { repository: repositorySchema }
  }, async ({ repository }) => {
    const root = await getRepositoryRoot(repository, pluginRoot);
    const [branch, status, entries] = await Promise.all([
      currentBranch(root), git(root, ["status", "--short", "--branch"]), readdir(root, { withFileTypes: true })
    ]);
    return result({
      repository, remote: repositoryNames[repository], root, branch,
      clean: status.split("\n").filter(Boolean).length <= 1, status,
      top_level: entries.filter(entry => !entry.isSymbolicLink()).map(entry => ({
        name: entry.name, type: entry.isDirectory() ? "directory" : "file"
      }))
    });
  });

  server.registerTool("list_workspace_files", {
    description: "Liste les fichiers du dépôt local sélectionné, sans dépendances, caches ni fichiers sensibles.",
    inputSchema: {
      repository: repositorySchema, path: z.string().max(500).default(""),
      limit: z.number().int().min(1).max(500).default(200)
    }
  }, async ({ repository, path: relative, limit }) => {
    const root = await getRepositoryRoot(repository, pluginRoot);
    const directory = relative ? resolvePath(root, relative) : root;
    const safe = await ensureInsideRoot(root, directory);
    if (!(await stat(safe)).isDirectory()) throw new Error("Le chemin indiqué n'est pas un dossier.");
    const files = await walk(safe, relative);
    return result({ repository, files: files.slice(0, limit), total_found: files.length, truncated: files.length > limit });
  });

  server.registerTool("read_workspace_file", {
    description: "Lit un fichier texte du dépôt local sélectionné. Les fichiers sensibles et ceux dépassant 200 Ko sont refusés.",
    inputSchema: { repository: repositorySchema, path: z.string().min(1).max(500) }
  }, async ({ repository, path: relative }) => {
    const root = await getRepositoryRoot(repository, pluginRoot);
    const absolute = await ensureInsideRoot(root, resolvePath(root, relative));
    const info = await stat(absolute);
    if (!info.isFile() || info.size > maximumFileSize) throw new Error("Le fichier est invalide ou dépasse 200 Ko.");
    return result({ repository, path: relative, size: info.size, content: await readFile(absolute, "utf8") });
  });

  server.registerTool("search_workspace_code", {
    description: "Recherche une chaîne dans les fichiers texte du dépôt local sélectionné.",
    inputSchema: {
      repository: repositorySchema, query: z.string().min(2).max(180),
      limit: z.number().int().min(1).max(100).default(30)
    }
  }, async ({ repository, query, limit }) => {
    const root = await getRepositoryRoot(repository, pluginRoot);
    const files = await walk(root);
    const matches = [];
    for (const relative of files) {
      if (matches.length >= limit) break;
      const absolute = path.join(root, relative);
      const info = await stat(absolute);
      if (info.size > maximumFileSize) continue;
      let content;
      try { content = await readFile(absolute, "utf8"); } catch { continue; }
      const lines = content.split(/\r?\n/);
      for (let index = 0; index < lines.length && matches.length < limit; index++) {
        if (lines[index].toLowerCase().includes(query.toLowerCase())) {
          matches.push({ path: relative, line: index + 1, text: lines[index].slice(0, 500) });
        }
      }
    }
    return result({ repository, query, matches, truncated: matches.length >= limit });
  });

  server.registerTool("write_workspace_file", {
    description: "Crée ou remplace un fichier local sur une branche de travail dédiée du dépôt sélectionné.",
    inputSchema: {
      repository: repositorySchema, path: z.string().min(1).max(500), content: z.string().max(200000)
    }
  }, async ({ repository, path: relative, content }) => {
    const root = await getRepositoryRoot(repository, pluginRoot);
    const branch = await currentBranch(root);
    assertWorkBranch(branch);
    const absolute = resolvePath(root, relative);
    const parent = path.dirname(absolute);
    const safeParent = await ensureWorkspaceParentDirectory(root, parent);
    const safe = path.join(safeParent, path.basename(absolute));
    if (!isWithinRoot(root, safe)) throw new Error("Le chemin réel sort du dossier autorisé.");
    try {
      if ((await lstat(safe)).isSymbolicLink()) throw new Error("Les liens symboliques ne peuvent pas être remplacés.");
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
    }
    await writeFile(safe, content, { encoding: "utf8", flag: "w" });
    return result({ written: true, repository, path: relative, branch, bytes: Buffer.byteLength(content, "utf8") });
  });

  server.registerTool("get_workspace_git_status", {
    description: "Retourne git status --short --branch du dépôt local sélectionné.",
    inputSchema: { repository: repositorySchema }
  }, async ({ repository }) => {
    const root = await getRepositoryRoot(repository, pluginRoot);
    return result({ repository, status: await git(root, ["status", "--short", "--branch"]) });
  });

  server.registerTool("get_workspace_git_diff", {
    description: "Retourne le diff Git local du dépôt sélectionné, limité à 100 Ko.",
    inputSchema: { repository: repositorySchema, staged: z.boolean().default(false) }
  }, async ({ repository, staged }) => {
    const root = await getRepositoryRoot(repository, pluginRoot);
    const args = ["diff", "--no-ext-diff", "--unified=3"];
    if (staged) args.push("--cached");
    const diff = await git(root, args);
    return result({ repository, diff: diff.slice(0, 100000), truncated: diff.length > 100000 });
  });

  server.registerTool("create_workspace_branch", {
    description: "Crée et bascule sur une branche dédiée dans le dépôt local sélectionné. Refuse les dépôts avec modifications non validées et les branches protégées.",
    inputSchema: {
      repository: repositorySchema, branch: z.string().min(3).max(240),
      base_ref: z.string().min(1).max(240).optional()
    }
  }, async ({ repository, branch, base_ref }) => {
    const root = await getRepositoryRoot(repository, pluginRoot);
    assertBranchName(branch);
    if (base_ref && (!/^[A-Za-z0-9._/-]+$/.test(base_ref) || base_ref.startsWith("-") || base_ref.includes(".."))) {
      throw new Error("Référence de base invalide.");
    }
    const status = await git(root, ["status", "--porcelain"]);
    if (status) throw new Error("Création refusée : le dépôt contient des modifications non validées.");
    await git(root, ["check-ref-format", "--branch", branch]);
    const args = ["switch", "-c", branch];
    if (base_ref) args.push(base_ref);
    await git(root, args);
    return result({ created: true, repository, branch, base_ref: base_ref || "branche courante" });
  });

  server.registerTool("commit_workspace_changes", {
    description: "Crée un commit local à partir d'une liste explicite de fichiers du dépôt sélectionné. Ne peut pas committer sur une branche protégée.",
    inputSchema: {
      repository: repositorySchema, paths: z.array(z.string().min(1).max(500)).min(1).max(50),
      message: z.string().min(5).max(200)
    }
  }, async ({ repository, paths, message }) => {
    const root = await getRepositoryRoot(repository, pluginRoot);
    const branch = await currentBranch(root);
    assertWorkBranch(branch);
    const existingStaged = await git(root, ["diff", "--cached", "--name-only"]);
    if (existingStaged) throw new Error("Commit refusé : l'index contient déjà des changements non sélectionnés.");
    for (const item of paths) {
      const absolute = resolvePath(root, item);
      await ensureInsideRoot(root, path.dirname(absolute));
      try {
        if (!(await stat(absolute)).isFile()) throw new Error("Seuls des fichiers explicites peuvent être commités.");
      } catch (error) {
        if (error.code !== "ENOENT") throw error;
      }
    }
    await stageWorkspacePaths(root, paths);
    const staged = await git(root, ["diff", "--cached", "--name-only"]);
    if (!staged) throw new Error("Aucun changement à committer.");
    await git(root, ["commit", "-m", message]);
    return result({ committed: true, repository, branch, files: staged.split("\n"), commit: await git(root, ["rev-parse", "HEAD"]) });
  });

  server.registerTool("push_workspace_branch", {
    description: "Pousse la branche de travail courante vers origin après vérification que le dépôt distant correspond au dépôt sélectionné.",
    inputSchema: { repository: repositorySchema }
  }, async ({ repository }) => {
    const root = await getRepositoryRoot(repository, pluginRoot);
    const branch = await currentBranch(root);
    assertWorkBranch(branch);
    const remote = await git(root, ["remote", "get-url", "origin"]);
    if (!matchesGitHubRepository(remote, repositoryNames[repository])) {
      throw new Error("Push refusé : l'URL de origin ne correspond pas au dépôt sélectionné.");
    }
    await git(root, ["push", "-u", "origin", branch], 120000);
    return result({ pushed: true, repository, branch, remote });
  });

  server.registerTool("run_workspace_tests", {
    description: "Lance les tests locaux du dépôt sélectionné : npm test/typecheck pour RPG Manager, pytest pour jeux_RPG.",
    inputSchema: {
      repository: repositorySchema, suite: z.enum(["test", "typecheck"]), test_path: z.string().max(500).optional()
    }
  }, async ({ repository, suite, test_path }) => {
    const root = await getRepositoryRoot(repository, pluginRoot);
    let command;
    let args;
    let cwd;
    if (repository === "rpg-manager") {
      if (test_path) throw new Error("test_path n'est pas utilisé pour les tests du plugin.");
      cwd = path.join(root, "local-server");
      await ensureInsideRoot(root, cwd);
      ({ command, args } = npmInvocation(["run", suite]));
    } else {
      if (suite !== "test") throw new Error("jeux_RPG ne propose ici que la suite pytest.");
      if (test_path && !isSafeRelativePath(test_path)) throw new Error("Chemin de test invalide.");
      cwd = root;
      if (test_path) await ensureInsideRoot(root, resolvePath(root, test_path));
      command = process.env.PYTHON || (process.platform === "win32" ? "python" : "python3");
      args = ["-m", "pytest", "-q"];
      if (test_path) args.push(test_path);
    }
    const { stdout, stderr } = await testCommandRunner(command, args, {
      cwd, windowsHide: true, timeout: 120000, maxBuffer: 2 * 1024 * 1024
    });
    return result({ repository, suite, success: true, command, args, stdout: stdout.slice(-30000), stderr: stderr.slice(-10000) });
  });
}
