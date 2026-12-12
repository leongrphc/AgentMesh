/**
 * Finds how to start the desktop app for `agentmesh ui`.
 *
 * Order: AGENTMESH_APP (an explicit executable), an installed AgentMesh.exe (per-user NSIS install),
 * then the development build in this repository (Electron + dist/desktop/main.cjs).
 */
import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";

export interface Launcher {
  kind: "env" | "installed" | "dev";
  command: string;
  args: string[];
  /** Dev launches need `npm run desktop:build` first when the bundle is missing. */
  needsBuild?: boolean;
}

export interface LauncherInput {
  env: NodeJS.ProcessEnv;
  platform: NodeJS.Platform;
  repoRoot: string;
  exists: (path: string) => boolean;
  electron?: string;
}

export function installedCandidates(env: NodeJS.ProcessEnv, platform: NodeJS.Platform): string[] {
  if (platform === "win32") {
    return [env.LOCALAPPDATA && join(env.LOCALAPPDATA, "Programs", "AgentMesh", "AgentMesh.exe"),
      env.ProgramFiles && join(env.ProgramFiles, "AgentMesh", "AgentMesh.exe")].filter((item): item is string => !!item);
  }
  if (platform === "darwin") return ["/Applications/AgentMesh.app/Contents/MacOS/AgentMesh"];
  return [];
}

export function findLauncher(input: LauncherInput, open?: string): Launcher | undefined {
  const tail = open ? ["--open", open] : [];
  if (input.env.AGENTMESH_APP) return { kind: "env", command: input.env.AGENTMESH_APP, args: tail };
  const installed = installedCandidates(input.env, input.platform).find(input.exists);
  if (installed) return { kind: "installed", command: installed, args: tail };
  if (!input.electron) return undefined;
  const main = join(input.repoRoot, "dist", "desktop", "main.cjs");
  return { kind: "dev", command: input.electron, args: [main, ...tail], needsBuild: !input.exists(main) };
}

/** Path of the Electron binary from this checkout's devDependencies, if installed. */
export function devElectron(repoRoot: string): string | undefined {
  try {
    const path = createRequire(join(repoRoot, "package.json"))("electron") as unknown;
    return typeof path === "string" && existsSync(path) ? path : undefined;
  } catch { return undefined; }
}

export interface CliSource {
  /** What bin/agentmesh.mjs runs: the TypeScript sources through tsx, the esbuild bundle, or nothing. */
  kind: "tsx" | "bundle" | "none";
  path?: string;
}

/** Mirrors bin/agentmesh.mjs: sources + tsx first, then dist/cli.mjs. */
export function cliSource(repoRoot: string, exists: (path: string) => boolean): CliSource {
  const sources = join(repoRoot, "src", "cli.ts");
  if (exists(sources) && exists(join(repoRoot, "node_modules", "tsx"))) return { kind: "tsx", path: sources };
  const bundle = join(repoRoot, "dist", "cli.mjs");
  if (exists(bundle)) return { kind: "bundle", path: bundle };
  return { kind: "none" };
}
