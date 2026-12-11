#!/usr/bin/env node
// Entry for `npm link` / `npx agentmesh`: loads the TypeScript sources through tsx.
import { register } from "tsx/esm/api";

register();
await import("../src/cli.ts");
