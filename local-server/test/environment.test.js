import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { loadLocalEnvironment } from "../src/environment.js";

test("loads variables from the local environment file", async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "rpg-local-env-"));
  const envPath = path.join(directory, ".env");
  const key = `RPG_MANAGER_ENV_TEST_${process.pid}`;
  const previous = process.env[key];
  try {
    await writeFile(envPath, `${key}=loaded-from-file\n`, "utf8");
    assert.equal(loadLocalEnvironment({ envPath }), true);
    assert.equal(process.env[key], "loaded-from-file");
  } finally {
    if (previous === undefined) delete process.env[key];
    else process.env[key] = previous;
    await rm(directory, { recursive: true, force: true });
  }
});

test("missing local environment file is optional", () => {
  assert.equal(loadLocalEnvironment({ envPath: path.join(os.tmpdir(), "rpg-manager-missing.env") }), false);
});

test("configuration errors other than a missing file are surfaced", () => {
  assert.throws(() => loadLocalEnvironment({
    envPath: "invalid.env",
    loadEnvFile: () => {
      const error = new Error("access denied");
      error.code = "EACCES";
      throw error;
    }
  }), /Impossible de charger le fichier de configuration.*access denied/);
});
