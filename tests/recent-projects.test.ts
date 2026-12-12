import test from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DesktopService } from "../src/desktop/service.js";

test("recent projects mark missing folders and can forget one without touching it", async () => {
  const root = mkdtempSync(join(tmpdir(), "mesh-recent-forget-"));
  const service = new DesktopService(join(root, "data"));
  try {
    const make = (name: string) => { const dir = join(root, name); mkdirSync(dir); writeFileSync(join(dir, "a.txt"), "a\n"); return dir; };
    const kept = make("kept"), gone = make("gone");
    service.openFolder(gone);
    service.openFolder(kept);
    const [first, second] = service.recentProjects();
    rmSync(join(root, "gone"), { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    const listed = service.recentProjects();
    assert.equal(listed.find((item) => item.path === first!.path)!.missing, undefined);
    assert.equal(listed.find((item) => item.path === second!.path)!.missing, true, "the deleted folder is marked");
    assert.deepEqual(service.forgetRecent(second!.path).map((item) => item.path), [first!.path]);
    assert.throws(() => service.forgetRecent(join(root, "never-opened")), /listesinde yok/);
  } finally { await service.close(); rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); }
});
