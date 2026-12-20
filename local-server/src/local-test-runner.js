import { lstat, realpath } from "node:fs/promises";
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

    const localServerRoot = await realpath(path.join(root, "local-server"));
    const testDirectory = path.join(localServerRoot, "test");
    const testDirectoryInfo = await lstat(testDirectory).catch(() => null);
    if (!testDirectoryInfo?.isDirectory() || testDirectoryInfo.isSymbolicLink()) {
      throw new Error("Le dossier local-server/test doit être un dossier réel.");
    }

    const testRoot = await realpath(testDirectory);
    const relativeFile = testFile.slice("test/".length);
    const segments = relativeFile.split("/");
    let candidate = testRoot;

    for (let index = 0; index < segments.length; index += 1) {
      candidate = path.join(candidate, segments[index]);
      const info = await lstat(candidate).catch(() => null);
      if (!info) throw new Error("Le fichier de test est introuvable.");
      if (info.isSymbolicLink()) throw new Error("Les chemins de test symboliques sont refusés.");
      if (index < segments.length - 1 && !info.isDirectory()) {
        throw new Error("Le chemin indiqué n'est pas un dossier de test autorisé.");
      }
      if (index === segments.length - 1 && !info.isFile()) {
        throw new Error("Le chemin indiqué n'est pas un fichier de test autorisé.");
      }
    }

    const actualPath = await realpath(candidate);
    if (!isWithinRoot(testRoot, actualPath)) {
      throw new Error("Le fichier de test sort du dossier local-server/test.");
    }
    args.push(testFile);
  }

  return args;
}
