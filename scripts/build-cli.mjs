// Bundles the agentmesh CLI into dist/cli.mjs so it runs without tsx (a devDependency).
import { build } from "esbuild";

await build({
  entryPoints: ["src/cli.ts"], outfile: "dist/cli.mjs", bundle: true, platform: "node", target: "node22", format: "esm",
  // Native or optional packages stay external; CommonJS dependencies get a require for the ESM bundle.
  external: ["electron", "node-pty", "@github/copilot-sdk"],
  banner: { js: "import { createRequire as __createRequire } from 'node:module'; const require = __createRequire(import.meta.url);" },
  sourcemap: true, logLevel: "warning",
});
