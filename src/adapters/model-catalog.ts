import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { headlessCommand } from "./headless-cli.js";
import { codexEnv } from "./codex-profiles.js";
import { JsonlRpcClient, record } from "./jsonl-rpc.js";
import { closeCopilot, copilotClientOptions, createCopilotClient } from "./copilot-sdk.js";
import { defaultOpenCodeCommand } from "./opencode-cli.js";
import { CLAUDE_MODEL_ALIASES, FALLBACK_FREE_OPENCODE_MODELS } from "../core/model-defaults.js";

export interface ModelOption {
  /** Value stored in an agent or task (`provider/model` for OpenCode). */
  id: string;
  label: string;
  /** OpenCode's own provider is the free tier. */
  free?: boolean;
}

export interface ModelCatalogOptions {
  cwd: string;
  codexHome?: string;
  signal?: AbortSignal;
}

const codexExecutable = () => process.platform === "win32" ? "codex.exe" : "codex";
const run = promisify(execFile);

function bounded(signal: AbortSignal | undefined, ms: number): AbortSignal {
  return AbortSignal.any([AbortSignal.timeout(ms), ...(signal ? [signal] : [])]);
}

/** OpenCode exposes every configured provider; only `opencode/*` is the free tier. */
async function openCodeModels(options: ModelCatalogOptions): Promise<ModelOption[]> {
  try {
    const { stdout } = await run(defaultOpenCodeCommand(), ["models"], {
      cwd: options.cwd, signal: bounded(options.signal, 20000), timeout: 20000, maxBuffer: 2 * 1024 * 1024, windowsHide: true,
    });
    const free = [...new Set(stdout.split(/\r?\n/).map((line) => line.trim()).filter((line) => /^opencode\/\S+$/.test(line)))];
    if (free.length) return free.map((id) => ({ id, label: id.slice("opencode/".length), free: true }));
  } catch { /* Fall back to the bundled list below. */ }
  return FALLBACK_FREE_OPENCODE_MODELS.map((id) => ({ id, label: id.slice("opencode/".length), free: true }));
}

/** Codex App Server publishes the account's model catalog through `model/list`. */
async function codexModels(options: ModelCatalogOptions): Promise<ModelOption[]> {
  const client = new JsonlRpcClient({
    executable: codexExecutable(), args: ["app-server"], cwd: options.cwd, env: codexEnv(options.codexHome),
    signal: bounded(options.signal, 20000), timeoutMs: 15000, requestTimeoutMs: 12000, maxOutputBytes: 4 * 1024 * 1024,
    onNotification() {}, async onRequest() { throw new Error("Model listesi izin veremez"); }, onExit() {},
  });
  try {
    await client.request("initialize", { clientInfo: { name: "agentmesh", title: "AgentMesh IDE", version: "0.1.0" } });
    client.notify("initialized");
    const result = await client.request("model/list", { limit: 200, includeHidden: false });
    const items = Array.isArray(result.data) ? result.data.map(record) : [];
    const seen = new Set<string>();
    return items.flatMap((item) => {
      const id = typeof item.model === "string" ? item.model : typeof item.id === "string" ? item.id : undefined;
      if (!id || seen.has(id)) return [];
      seen.add(id);
      return [{ id, label: typeof item.displayName === "string" && item.displayName.trim() ? item.displayName : id }];
    });
  } finally { await client.close(); }
}

/** Antigravity CLI lists its own models as tab-separated `id<TAB>label`. */
async function antigravityModels(options: ModelCatalogOptions): Promise<ModelOption[]> {
  const { stdout } = await run(headlessCommand("antigravity"), ["models"], {
    cwd: options.cwd, signal: bounded(options.signal, 20000), timeout: 20000, maxBuffer: 2 * 1024 * 1024, windowsHide: true,
  });
  const seen = new Set<string>();
  return stdout.split(/\r?\n/).flatMap((line) => {
    const [rawId, ...rest] = line.trim().split("\t");
    const id = rawId?.trim();
    if (!id || seen.has(id) || !/^[\w.\-/]+$/.test(id)) return [];
    seen.add(id);
    const label = rest.join(" ").trim();
    return [{ id, label: label || id }];
  });
}

async function copilotModels(options: ModelCatalogOptions): Promise<ModelOption[]> {
  const client = createCopilotClient(copilotClientOptions(options.cwd));
  try {
    await client.start();
    if (!client.listModels) return [];
    return (await client.listModels()).filter((model) => typeof model.id === "string")
      .map((model) => ({ id: model.id, label: model.name || model.id }));
  } finally { await closeCopilot(client); }
}

export async function listProviderModels(provider: "codex" | "opencode" | "antigravity" | "claude" | "copilot",
  options: ModelCatalogOptions): Promise<ModelOption[]> {
  switch (provider) {
    case "opencode": return openCodeModels(options);
    case "codex": return codexModels(options);
    case "antigravity": return antigravityModels(options);
    case "claude": return CLAUDE_MODEL_ALIASES.map((model) => ({ id: model.id, label: model.label }));
    case "copilot": return copilotModels(options);
  }
}
