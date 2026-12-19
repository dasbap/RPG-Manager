import { describe, expect, it } from "vitest";
import { isSafeRepositoryPath, isValidRepository, isWritableBranch, matchesBearerToken } from "../src/security";

describe("repository validation", () => {
  it("accepts owner/repository identifiers", () => {
    expect(isValidRepository("dasbap/jeux_RPG")).toBe(true);
    expect(isValidRepository("invalid")).toBe(false);
    expect(isValidRepository("../private/repo")).toBe(false);
  });

  it("rejects traversal and secret paths", () => {
    expect(isSafeRepositoryPath("src/server.ts")).toBe(true);
    expect(isSafeRepositoryPath("../secrets.txt")).toBe(false);
    expect(isSafeRepositoryPath("src/../../secrets.txt")).toBe(false);
    expect(isSafeRepositoryPath(".env")).toBe(false);
    expect(isSafeRepositoryPath("config/.env.production")).toBe(false);
    expect(isSafeRepositoryPath("server/.dev.vars")).toBe(false);
    expect(isSafeRepositoryPath("config/private.pem")).toBe(false);
    expect(isSafeRepositoryPath("server/.dev.vars")).toBe(false);
  });
});

describe("branch protection", () => {
  it("allows dedicated feature branches", () => {
    expect(isWritableBranch("feat/mcp-tools")).toBe(true);
    expect(isWritableBranch("fix/issue-123")).toBe(true);
  });

  it("blocks protected or malformed branches", () => {
    expect(isWritableBranch("main")).toBe(false);
    expect(isWritableBranch("master")).toBe(false);
    expect(isWritableBranch("prod")).toBe(false);
    expect(isWritableBranch("production")).toBe(false);
    expect(isWritableBranch("../main")).toBe(false);
    expect(isWritableBranch("feat/../main")).toBe(false);
  });
});

describe("MCP bearer authentication", () => {
  const secret = "this-is-a-test-secret-with-at-least-32-characters";

  it("accepts the configured bearer token", () => {
    expect(matchesBearerToken(`Bearer ${secret}`, secret)).toBe(true);
  });

  it("rejects missing, invalid and undersized tokens", () => {
    expect(matchesBearerToken(null, secret)).toBe(false);
    expect(matchesBearerToken("Bearer wrong", secret)).toBe(false);
    expect(matchesBearerToken(`Bearer ${secret}`, "short")).toBe(false);
  });
});
