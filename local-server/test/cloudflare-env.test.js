import { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { loadCloudflareEnvironment } from "../src/cloudflare-env.js";

const accountId = "0123456789abcdef0123456789abcdef";
let temporaryRoot;

afterEach(async () => {
  if (temporaryRoot) await rm(temporaryRoot, { recursive: true, force: true });
  temporaryRoot = undefined;
});

async function setup() {
  temporaryRoot = await mkdtemp(path.join(os.tmpdir(), "rpg-cloudflare-env-"));
  const serverDirectory = path.join(temporaryRoot, "server");
  await mkdir(serverDirectory);
  return { root: temporaryRoot, serverDirectory };
}

describe("loadCloudflareEnvironment", () => {
  it("prefers server .env.local over all other sources and inherited values", async () => {
    const paths = await setup();
    await writeFile(path.join(paths.root, ".env"), `CLOUDFLARE_API_TOKEN=root-token\nCLOUDFLARE_ACCOUNT_ID=${accountId}\nROOT_ONLY=root\n`);
    await writeFile(path.join(paths.root, ".env.local"), "CLOUDFLARE_API_TOKEN=root-local-token\n");
    await writeFile(path.join(paths.serverDirectory, ".env"), "CLOUDFLARE_API_TOKEN=server-token\nSERVER_ONLY=server\n");
    await writeFile(path.join(paths.serverDirectory, ".env.local"), "CLOUDFLARE_API_TOKEN=server-local-token\n");

    const environment = await loadCloudflareEnvironment({
      ...paths,
      baseEnv: { CLOUDFLARE_API_TOKEN: "inherited-token", INHERITED_ONLY: "inherited" }
    });

    assert.equal(environment.CLOUDFLARE_API_TOKEN, "server-local-token");
    assert.equal(environment.CLOUDFLARE_ACCOUNT_ID, accountId);
    assert.equal(environment.ROOT_ONLY, "root");
    assert.equal(environment.SERVER_ONLY, "server");
    assert.equal(environment.INHERITED_ONLY, "inherited");
  });

  it("uses inherited values when no env file defines the key", async () => {
    const paths = await setup();
    const environment = await loadCloudflareEnvironment({
      ...paths,
      baseEnv: { CLOUDFLARE_API_TOKEN: "inherited-token", CLOUDFLARE_ACCOUNT_ID: accountId }
    });
    assert.equal(environment.CLOUDFLARE_API_TOKEN, "inherited-token");
  });

  it("rejects a malformed Cloudflare account id", async () => {
    const paths = await setup();
    await assert.rejects(
      loadCloudflareEnvironment({
        ...paths,
        baseEnv: { CLOUDFLARE_API_TOKEN: "token", CLOUDFLARE_ACCOUNT_ID: "not-an-account" }
      }),
      /32 caractères/
    );
  });

  it("requires both Cloudflare credentials", async () => {
    const paths = await setup();
    await assert.rejects(
      loadCloudflareEnvironment({ ...paths, baseEnv: {} }),
      /Variables Cloudflare manquantes/
    );
  });
});
