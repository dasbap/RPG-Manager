import { lstat, realpath, stat } from "node:fs/promises";
import path from "node:path";
import { isSafeRelativePath, isWithinRoot } from "./security.js";

const testFilePattern = /^test\/(?:[A-Za-z0-9._-]+\/)*[A-Za-z0-9._-]+\.test\.js$/;

export async function buildLocalTestArguments({ root, target, suite, testFile, testName }) {
  if (!testFile && !testName) return [];
  if (target !== "local-server" || suite !== "test") {
    throw new Error("Le ciblage est uniquement disponible pour les tests Node.js de local-server.");
  }

  const args = [];
  if (testName !== undefined) {
    if (typeof testName !== "string" || !testName.trim() || testName.length > 160 || /[\u0000-\u001f\u007f]/.test(testName)) {
      throw new Error("Nom de test invalide.");
    }
    const escapedName = testName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    args.push(`--test-name-pattern=${escapedName}`);
  }

  if (testFile !== undefined) {
    if (typeof testFile !== "string" || !isSafeRelativePath(testFile) || !testFilePattern.test(testFile)) {
      throw new Error("Le fichier doit être un fichier .test.js situé dans local-server/test/.");
    }

    const testRoot = await realpath(path.join(root, "local-server"));
    const candidate = path.resolve(testRoot, testFile);
    if (!isWithinRoot(testRoot, candidate)) {
      throw new Error("Le fichier de test sort du dossier local-server.");
    }

    let info;
    try {
      info = await lstat(candidate);
    } catch {
      throw new Error("Le fichier de test est introuvable.");
    }
    if (info.isSymbolicLink()) {
      throw new Error("Les fichiers de test symboliques sont refusés.");
    }

    const actualPath = await realpath(candidate);
    if (!isWithinRoot(testRoot, actualPath) || !(await stat(actualPath)).isFile()) {
      throw new Error("Le chemin indiqué n'est pas un fichier de test autorisé.");
    }
    args.push(testFile);
  }

  return args;
}
