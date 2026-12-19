import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { matchesGitHubRepository } from "../src/repository-tools.js";

describe("matchesGitHubRepository", () => {
  it("accepts exact HTTPS, SSH and SCP GitHub remotes", () => {
    assert.equal(matchesGitHubRepository("https://github.com/dasbap/RPG-Manager.git", "dasbap/RPG-Manager"), true);
    assert.equal(matchesGitHubRepository("ssh://git@github.com/dasbap/jeux_RPG.git", "dasbap/jeux_RPG"), true);
    assert.equal(matchesGitHubRepository("git@github.com:dasbap/jeux_RPG.git", "dasbap/jeux_RPG"), true);
  });

  it("rejects lookalike hosts, repositories and URL credentials", () => {
    assert.equal(matchesGitHubRepository("https://github.com.attacker.invalid/dasbap/RPG-Manager.git", "dasbap/RPG-Manager"), false);
    assert.equal(matchesGitHubRepository("https://attacker.invalid/dasbap/RPG-Manager", "dasbap/RPG-Manager"), false);
    assert.equal(matchesGitHubRepository("https://github.com/dasbap/RPG-Manager-extra.git", "dasbap/RPG-Manager"), false);
    assert.equal(matchesGitHubRepository("https://user@github.com/dasbap/RPG-Manager.git", "dasbap/RPG-Manager"), false);
    assert.equal(matchesGitHubRepository("git@github.com:dasbap/RPG-Manager-extra.git", "dasbap/RPG-Manager"), false);
  });
});
