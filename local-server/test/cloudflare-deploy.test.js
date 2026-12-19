import { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { deployCloudflareLocal } from "../src/cloudflare-deploy.js";

const accountId = "0123456789abcdef0123456789abcdef";
const token = "test-cloudflare-token";
let temporaryRoot;

afterEach(async () => {
  if (temporaryRoot) await rm(temporaryRoot, { recursive: true, force: true });
  temporaryRoot = undefined;
});

async function setup() {
  temporaryRoot = await mkdtemp(path.join(os.tmpdir(), "rpg-cloudflare-deploy-"));
  const serverDirectory = path.join(temporaryRoot, "server");
  await mkdir(serverDirectory);
  await writeFile(path.join(serverDirectory, ".env.local"), "CLOUDFLARE_API_TOKEN=" + token + "\nCLOUDFLARE_ACCOUNT_ID=" + accountId + "\nPATH=untrusted-path\nComSpec=untrusted-cmd.exe\n");
  return { root: temporaryRoot, serverDirectory };
}

function dependencies(execute, overrides = {}) {
  return {
    currentBranch: async () => "main",
    git: async () => "",
    execute,
    platform: "linux",
    ...overrides
  };
}

describe("deployCloudflareLocal", () => {
  it("refuses deployment outside main", async () => {
    const paths = await setup();
    let executed = false;
    await assert.rejects(
      deployCloudflareLocal({
        ...paths,
        ...dependencies(async () => { executed = true; }, { currentBranch: async () => "feature/test" })
      }),
      /branche locale doit être main/
    );
    assert.equal(executed, false);
  });

  it("refuses deployment when the working tree is dirty", async () => {
    const paths = await setup();
    let executed = false;
    await assert.rejects(
      deployCloudflareLocal({
        ...paths,
        ...dependencies(async () => { executed = true; }, { git: async () => " M server/src/index.js" })
      }),
      /dépôt local doit être propre/
    );
    assert.equal(executed, false);
  });

  it("passes credentials to npm and redacts them from output", async () => {
    const paths = await setup();
    let invocation;
    const result = await deployCloudflareLocal({
      ...paths,
      ...dependencies(async (...args) => {
        invocation = args;
        return { stdout: "deployed " + token + " " + accountId, stderr: "" };
      })
    });

    assert.equal(result.deployed, true);
    assert.equal(invocation[0], "npm");
    assert.deepEqual(invocation[1], ["run", "deploy"]);
    assert.equal(invocation[2].cwd, paths.serverDirectory);
    assert.equal(invocation[2].env.CLOUDFLARE_API_TOKEN, token);
    assert.equal(invocation[2].env.CLOUDFLARE_ACCOUNT_ID, accountId);
    assert.equal(Object.entries(invocation[2].env).find(([key]) => key.toLowerCase() === "path")?.[1], Object.entries(process.env).find(([key]) => key.toLowerCase() === "path")?.[1]);
    assert.equal(invocation[2].shell, undefined);
    assert.equal(result.stdout.includes(token), false);
    assert.equal(result.stdout.includes(accountId), false);
  });

  it("uses npm.cmd through a fixed Windows shell invocation", async () => {
    const paths = await setup();
    let invocation;
    await deployCloudflareLocal({
      ...paths,
      ...dependencies(async (...args) => {
        invocation = args;
        return { stdout: "", stderr: "" };
      }, { platform: "win32" })
    });

    assert.equal(invocation[0], process.env.ComSpec || "cmd.exe");
    assert.deepEqual(invocation[1], ["/d", "/s", "/c", "npm.cmd run deploy"]);
    assert.equal(invocation[2].shell, undefined);
    assert.equal(invocation[2].windowsHide, true);
  });

  it("returns a redacted failure and timeout code", async () => {
    const paths = await setup();
    const failure = Object.assign(new Error(token), {
      code: "ETIMEDOUT",
      stdout: "partial " + token,
      stderr: "failed " + token + " " + accountId
    });
    const result = await deployCloudflareLocal({
      ...paths,
      ...dependencies(async () => { throw failure; })
    });

    assert.equal(result.deployed, false);
    assert.equal(result.code, "ETIMEDOUT");
    assert.equal(result.stdout.includes(token), false);
    assert.equal(result.stderr.includes(token), false);
    assert.equal(result.stderr.includes(accountId), false);
  });

  it("executes a local npm.cmd shim on Windows", async (context) => {
    if (process.platform !== "win32") {
      context.skip("Windows-only process integration test");
      return;
    }
    const paths = await setup();
    const binDirectory = path.join(temporaryRoot, "bin");
    await mkdir(binDirectory);
    await writeFile(path.join(binDirectory, "npm.cmd"), "@echo off\r\necho shim %*\r\n");
    const result = await deployCloudflareLocal({
      ...paths,
      currentBranch: async () => "main",
      git: async () => "",
      baseEnv: {
        PATH: binDirectory + ";" + process.env.PATH,
        CLOUDFLARE_API_TOKEN: token,
        CLOUDFLARE_ACCOUNT_ID: accountId
      }
    });
    assert.equal(result.deployed, true);
    assert.match(result.stdout, /shim run deploy/i);
  });
});
