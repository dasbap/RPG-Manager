import path from "node:path";

const blockedNames = new Set([
  ".env",
  ".git",
  ".dev.vars",
  "credentials",
  "id_rsa",
  "id_ed25519"
]);

const blockedExtensions = new Set([".pem", ".key", ".p12", ".pfx"]);

export function isSafeRelativePath(value) {
  if (typeof value !== "string" || !value || value.length > 500 || value.includes("\\0") || value.includes("\\\\")) {
    return false;
  }

  if (path.posix.isAbsolute(value) || path.win32.isAbsolute(value)) {
    return false;
  }

  const parts = value.split("/");
  if (parts.some((part) => !part || part === "." || part === "..")) {
    return false;
  }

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
