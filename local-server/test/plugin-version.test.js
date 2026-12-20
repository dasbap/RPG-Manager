import test from "node:test";
import assert from "node:assert/strict";
import { isSemanticVersion } from "../src/plugin-version.js";

test("accepts valid semantic versions", () => {
  assert.equal(isSemanticVersion("0.1.1"), true);
  assert.equal(isSemanticVersion("1.0.0"), true);
  assert.equal(isSemanticVersion("1.2.3-beta.1"), true);
  assert.equal(isSemanticVersion("1.2.3+build.7"), true);
});

test("rejects invalid semantic versions", () => {
  assert.equal(isSemanticVersion("1"), false);
  assert.equal(isSemanticVersion("1.2"), false);
  assert.equal(isSemanticVersion("01.2.3"), false);
  assert.equal(isSemanticVersion("v1.2.3"), false);
  assert.equal(isSemanticVersion("latest"), false);
});
