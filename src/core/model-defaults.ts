/**
 * OpenCode's own provider (`opencode/*`) serves the free tier. This list is only a fallback for
 * when `opencode models` cannot be run; the picker prefers the CLI's live list.
 */
export const FALLBACK_FREE_OPENCODE_MODELS = [
  "opencode/deepseek-v4.1-flash-free",
  "opencode/beam-free",
  "opencode/big-pickle",
  "opencode/flint-40b-free",
  "opencode/hy4-flash-free",
  "opencode/iceman-free",
  "opencode/mimo-v2.6-flash-free",
  "opencode/nemotron-3.5-lightning-free",
  "opencode/nemotron-3.5-super-vl-free",
  "opencode/seaglass-alpha-free",
  "opencode/tidepool-alpha-free",
];

/** Known-good free model used when the user has not picked one. */
export const DEFAULT_FREE_OPENCODE_MODEL = "opencode/deepseek-v4.1-flash-free";

/** Claude Code resolves these aliases to the latest model of each family. */
export const CLAUDE_MODEL_ALIASES = [
  { id: "sonnet", label: "Sonnet (en güncel)" },
  { id: "opus", label: "Opus (en güncel)" },
  { id: "haiku", label: "Haiku (en güncel)" },
] as const;
