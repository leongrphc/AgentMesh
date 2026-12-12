import test from "node:test";
import assert from "node:assert/strict";
import { runCli } from "../src/harness/cli.js";
import { detectLang, normalizeLang } from "../src/harness/messages.js";
import { duration, statusBadge } from "../src/harness/format.js";

async function cli(...argv: string[]) {
  const out: string[] = [], err: string[] = [];
  const code = await runCli(["--no-color", ...argv], { out: (text = "") => { out.push(text); }, err: (text) => { err.push(text); } });
  return { code, out: out.join("\n"), err: err.join("\n") };
}

test("help is printed in Turkish and English", async () => {
  const tr = await cli("--lang", "tr", "help");
  assert.match(tr.out, /Kullanım/);
  assert.match(tr.out, /task add <başlık>/);
  const en = await cli("--lang=en", "help");
  assert.match(en.out, /Usage/);
  assert.match(en.out, /task add <title>/);
  assert.doesNotMatch(en.out, /Kullanım|Görev/);
});

test("errors follow the language and a bad --lang is a usage error", async () => {
  assert.match((await cli("--lang", "en", "bogus")).err, /Unknown command: bogus/);
  assert.match((await cli("--lang", "tr", "bogus")).err, /Bilinmeyen komut: bogus/);
  assert.match((await cli("--lang", "en", "task", "add", "-m")).err, /-m expects a value/);
  const bad = await cli("--lang", "de", "help");
  assert.equal(bad.code, 2);
  assert.match(bad.err, /--lang/);
});

test("language detection: AGENTMESH_LANG, then LC_ALL/LANG, C locale falls through", () => {
  assert.equal(detectLang({ AGENTMESH_LANG: "en", LANG: "tr_TR.UTF-8" }), "en");
  assert.equal(detectLang({ LANG: "tr_TR.UTF-8" }), "tr");
  assert.equal(detectLang({ LC_ALL: "en_US.UTF-8", LANG: "tr_TR.UTF-8" }), "en");
  assert.equal(normalizeLang("C.UTF-8"), undefined);
  assert.equal(normalizeLang("de_DE"), "en");
  assert.equal(normalizeLang("tr-TR"), "tr");
});

test("format helpers use the active language", async () => {
  await cli("--lang", "en", "help");
  assert.equal(duration(65_000), "1m 5s");
  assert.match(statusBadge("pending_review"), /Awaiting review/);
  await cli("--lang", "tr", "help");
  assert.equal(duration(65_000), "1 dk 5 sn");
  assert.match(statusBadge("pending_review"), /İnceleme bekliyor/);
});

test("--json failures are one object on stderr with the exit code; stdout stays empty", async () => {
  const unknown = await cli("--lang", "en", "--json", "bogus");
  assert.equal(unknown.code, 2);
  assert.equal(unknown.out, "");
  assert.deepEqual(JSON.parse(unknown.err), { error: "Unknown command: bogus. For commands: agentmesh help", code: 2 });
  const badLang = await cli("--json", "--lang", "xx", "status");
  assert.equal(badLang.code, 2);
  assert.equal(JSON.parse(badLang.err).code, 2);
  const plain = await cli("--lang", "en", "bogus");
  assert.throws(() => JSON.parse(plain.err), "without --json errors stay human text");
});
