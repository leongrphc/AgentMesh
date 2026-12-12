import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { createWorkspaceEntry, listAllWorkspaceFiles, listWorkspace, readWorkspaceFile, saveWorkspaceFile, searchWorkspace } from "../src/core/workspace-files.js";

test("workspace file access rejects traversal, protected paths, symlinks, binaries and stale saves", () => {
  const base = mkdtempSync(join(tmpdir(), "mesh-files-"));
  const root = join(base, "workspace");
  const outside = join(base, "outside");
  mkdirSync(join(root, "src"), { recursive: true });
  mkdirSync(join(root, ".git"));
  mkdirSync(outside);
  writeFileSync(join(root, "src", "code.ts"), "const value = 1;\r\n");
  writeFileSync(join(outside, "secret.txt"), "outside secret");
  symlinkSync(outside, join(root, "linked"), process.platform === "win32" ? "junction" : "dir");
  try {
    assert.deepEqual(listWorkspace(root).map((entry) => entry.name), ["src"]);
    for (const path of ["../outside/secret.txt", "src/../../outside/secret.txt", ".git/config", "linked/secret.txt", "C:\\private", "src/code.ts:stream"]) {
      assert.throws(() => readWorkspaceFile(root, path));
    }
    const initial = readWorkspaceFile(root, "src/code.ts");
    assert.equal(initial.content, "const value = 1;\r\n");
    assert.throws(() => saveWorkspaceFile(root, initial.path, "changed", "stale", ["src/**"]), /disk üzerinde değişti/);
    assert.throws(() => saveWorkspaceFile(root, initial.path, "changed", initial.digest, ["docs/**"]), /kapsamı dışında/);
    const saved = saveWorkspaceFile(root, initial.path, "const value = 2;\r\n", initial.digest, ["src/**"]);
    assert.notEqual(saved.digest, initial.digest);
    assert.equal(readFileSync(join(root, "src", "code.ts"), "utf8"), saved.content);
    writeFileSync(join(root, "binary.dat"), Buffer.from([0, 1, 2]));
    writeFileSync(join(root, "invalid.txt"), Buffer.from([0xff, 0xfe]));
    writeFileSync(join(root, "large.txt"), "x".repeat(1024 * 1024 + 1));
    for (const path of ["binary.dat", "invalid.txt", "large.txt"]) assert.throws(() => readWorkspaceFile(root, path));
  } finally { rmSync(base, { recursive: true, force: true }); }
});

test("new workspace entries are exclusive, scoped, and cannot traverse protected or linked parents", () => {
  const root = mkdtempSync(join(tmpdir(), "mesh-create-"));
  try {
    mkdirSync(join(root, "src"));
    mkdirSync(join(root, "outside"));
    symlinkSync(join(root, "outside"), join(root, "linked"), process.platform === "win32" ? "junction" : "dir");
    const scope = ["src/**/*.ts"];
    createWorkspaceEntry(root, "src/components", true, scope);
    createWorkspaceEntry(root, "src/components/view.ts", false, scope);
    const file = readWorkspaceFile(root, "src/components/view.ts");
    saveWorkspaceFile(root, file.path, "export const ready = true;", file.digest, scope);
    assert.throws(() => createWorkspaceEntry(root, file.path, false, scope), /EEXIST/);
    assert.equal(readWorkspaceFile(root, file.path).content, "export const ready = true;");
    assert.throws(() => createWorkspaceEntry(root, "src/components", true, scope), /EEXIST/);
    assert.throws(() => createWorkspaceEntry(root, "docs", true, scope), /kapsamı dışında/);
    assert.throws(() => createWorkspaceEntry(root, "src/readme.md", false, scope), /kapsamı dışında/);
    for (const path of ["../escape", ".GIT/config", "linked/new", "src/NUL.txt", "src/file:ads", "src/x.", "src//x", "/absolute", "src/../x"]) {
      assert.throws(() => createWorkspaceEntry(root, path, false, ["**"]));
    }
    assert.throws(() => createWorkspaceEntry(root, "missing/child.ts", false, ["**"]), /ENOENT/);
    createWorkspaceEntry(root, "specific", true, ["specific/file.txt"]);
    createWorkspaceEntry(root, "specific/file.txt", false, ["specific/file.txt"]);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test("workspace recursive listing and search ignore protected dirs, symlinks, binaries and support regex", () => {
  const base = mkdtempSync(join(tmpdir(), "mesh-search-"));
  const root = join(base, "repo");
  const outside = join(base, "outside");
  mkdirSync(join(root, "src", "nested"), { recursive: true });
  mkdirSync(join(root, ".git"), { recursive: true });
  mkdirSync(join(root, "node_modules", "pkg"), { recursive: true });
  mkdirSync(outside, { recursive: true });
  writeFileSync(join(root, "src", "app.ts"), "const Greeting = 'Merhaba';\nfunction sum(a: number, b: number) { return a + b; }\n");
  writeFileSync(join(root, "src", "nested", "util.ts"), "export const greeting = 'selam';\nexport const ratio = 42;\n");
  writeFileSync(join(root, ".git", "HEAD"), "greeting inside git");
  writeFileSync(join(root, "node_modules", "pkg", "index.js"), "greeting inside node_modules");
  writeFileSync(join(root, "bin.dat"), Buffer.from([0, 103, 114, 101, 101, 116]));
  writeFileSync(join(outside, "leak.ts"), "greeting outside");
  symlinkSync(outside, join(root, "linked"), process.platform === "win32" ? "junction" : "dir");
  try {
    assert.deepEqual(listAllWorkspaceFiles(root), ["bin.dat", "src/app.ts", "src/nested/util.ts"]);
    const insensitive = searchWorkspace(root, "greeting");
    assert.equal(insensitive.matches.length, 2);
    assert.equal(insensitive.scannedFiles, 2);
    assert.equal(insensitive.truncated, false);
    const sensitive = searchWorkspace(root, "Greeting", { caseSensitive: true });
    assert.equal(sensitive.matches.length, 1);
    assert.equal(sensitive.matches[0]?.path, "src/app.ts");
    assert.equal(sensitive.matches[0]?.line, 1);
    assert.equal(sensitive.matches[0]?.column, 7);
    const regexHits = searchWorkspace(root, "ratio\\s*=\\s*\\d+", { regex: true });
    assert.equal(regexHits.matches.length, 1);
    assert.equal(regexHits.matches[0]?.path, "src/nested/util.ts");
    assert.throws(() => searchWorkspace(root, "[unclosed", { regex: true }), /düzenli ifade/);
    const capped = searchWorkspace(root, "e", { maxMatches: 1 });
    assert.equal(capped.matches.length, 1);
    assert.equal(capped.truncated, true);
  } finally { rmSync(base, { recursive: true, force: true }); }
});
