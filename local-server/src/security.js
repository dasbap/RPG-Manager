import path from "node:path";

const blockedNames = new Set([".env", ".git", ".dev.vars", "credentials", "id_rsa", "id_ed25519"]);
const blockedExtensions = new Set([".pem", ".key", ".p12", ".pfx"]);
const commandAliases = new Map([
  ["pwd", "pwd"], ["get-location", "pwd"],
  ["ls", "ls"], ["dir", "ls"], ["get-childitem", "ls"],
  ["cat", "cat"], ["type", "cat"], ["get-content", "cat"],
  ["grep", "grep"], ["findstr", "grep"], ["select-string", "grep"],
  ["git", "git"], ["node", "node"], ["npm", "npm"]
]);

export function isSafeRelativePath(value) {
  if (typeof value !== "string" || !value || value.length > 500 || value.includes("\0") || value.includes("\\")) return false;
  if (path.posix.isAbsolute(value) || path.win32.isAbsolute(value)) return false;
  const parts = value.split("/");
  if (parts.some((part) => !part || part === "." || part === "..")) return false;
  return !parts.some((part) => {
    const lower = part.toLowerCase();
    return blockedNames.has(lower) || lower.startsWith(".env.") || blockedExtensions.has(path.extname(lower));
  });
}

export function isProtectedBranch(branch) {
  return /^(main|master|prod|production)$/i.test(branch);
}

export function isWithinRoot(root, candidate) {
  const relative = path.relative(root, candidate);
  return relative === "" || (!relative.startsWith(`..${path.sep}`) && relative !== ".." && !path.isAbsolute(relative));
}

export function validateSafeCommand(command, args = []) {
  if (typeof command !== "string" || !Array.isArray(args) || args.length > 8) throw new Error("Commande invalide.");
  const normalized = commandAliases.get(command.toLowerCase());
  if (!normalized || args.some((arg) => typeof arg !== "string" || arg.length > 500 || /[\0\r\n]/.test(arg))) {
    throw new Error("Commande ou argument non autorisé.");
  }
  const valid = {
    pwd: () => args.length === 0,
    ls: () => args.length <= 1 && (!args[0] || isSafeRelativePath(args[0])),
    cat: () => args.length === 1 && isSafeRelativePath(args[0]),
    grep: () => args.length >= 1 && args.length <= 2 && args[0].length >= 2 && (!args[1] || isSafeRelativePath(args[1])),
    git: () => {
      if (args.length === 1 && ["status", "diff", "log"].includes(args[0])) return true;
      if (args.length === 2 && args[0] === "fetch" && args[1] === "origin") return true;
      if (args.length === 2 && args[0] === "switch" && /^[A-Za-z0-9._/-]+$/.test(args[1]) && !args[1].startsWith("-") && !args[1].includes("..")) return true;
      if (args.length === 4 && args[0] === "pull" && args[1] === "--ff-only" && args[2] === "origin" && /^[A-Za-z0-9._/-]+$/.test(args[3]) && !args[3].startsWith("-") && !args[3].includes("..")) return true;
      return false;
    },
    node: () => args.length === 1 && ["--version", "-v"].includes(args[0]),
    npm: () => (args.length === 1 && ["--version", "-v", "test"].includes(args[0])) || (args.length === 2 && args[0] === "run" && ["test", "typecheck"].includes(args[1]))
  }[normalized]();
  if (!valid) throw new Error("Arguments refusés : cette commande n'est pas disponible dans le mode sécurisé.");
  return normalized;
}

export function isSafeCommandArgument(value) {
  return typeof value === "string" && value.length <= 500 && !/[\u0000\r\n;&|<>\x60]/.test(value);
}
