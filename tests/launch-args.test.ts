import test from "node:test";
import assert from "node:assert/strict";
import { openArgument } from "../src/desktop/launch-args.js";

test("--open folder is read from either form and ignores a missing value", () => {
  assert.equal(openArgument(["electron", "main.cjs", "--open", "C:\\repo"]), "C:\\repo");
  assert.equal(openArgument(["AgentMesh.exe", "--open=D:/x y"]), "D:/x y");
  assert.equal(openArgument(["AgentMesh.exe", "--open"]), undefined);
  assert.equal(openArgument(["AgentMesh.exe", "--open", "--smoke-test"]), undefined);
  assert.equal(openArgument(["AgentMesh.exe"]), undefined);
});
