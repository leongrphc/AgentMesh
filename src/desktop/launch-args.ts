/** `--open <folder>` / `--open=<folder>` from the command line (first launch or a second instance). */
export function openArgument(argv: readonly string[]): string | undefined {
  const index = argv.findIndex((arg) => arg === "--open" || arg.startsWith("--open="));
  if (index < 0) return undefined;
  const raw = argv[index]!;
  const value = raw.includes("=") ? raw.slice(raw.indexOf("=") + 1) : argv[index + 1];
  return value && !value.startsWith("--") ? value : undefined;
}
