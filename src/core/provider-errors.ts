/**
 * Turns a raw provider/task error into a kind and a short "what to do" hint.
 *
 * Pure and dependency-free so the desktop renderer, the service and the CLI share it.
 * Unknown errors return undefined: no hint is better than a wrong one.
 */

export type ProviderErrorKind = "missing_cli" | "auth" | "quota" | "model" | "timeout" | "network";

export interface ProviderErrorHint {
  kind: ProviderErrorKind;
  /** Turkish hint (the desktop UI and core speak Turkish); the CLI localizes by kind. */
  hint: string;
  /** Provider-specific command that fixes the problem, when there is one. */
  command?: string;
}

const PATTERNS: Array<[ProviderErrorKind, RegExp]> = [
  // A bare ENOENT is usually a missing file in the task's own output; only a failed spawn means a missing CLI.
  ["missing_cli", /\bspawn\s+\S+\s+ENOENT\b|command not found|is not recognized as (?:an internal or external command|the name of a cmdlet)|CLI açılamadı|CLI bulunamadı|kurulumunu ve PATH/i],
  ["auth", /not logged in|please (?:log ?in|login|sign in|run \/login)|login required|log in again|unauthori[sz]ed|invalid (?:api[ _-]?key|x-api-key|token)|authentication (?:failed|required|error)|no authentication information|not authenticated|ProviderAuthError|(?:oauth |access )?token (?:has )?expired|(?:status|code|http|error)\D{0,8}40[13]\b|requiresOpenaiAuth|giriş yapılmamış|giriş gerekli|oturum açılmamış/i],
  ["quota", /rate[ _-]?limit(?:ed|_error)?(?![a-z])|too many requests|(?:status|code|http|error)\D{0,8}(?:429|529)\b|\[429\]|quota (?:exceeded|exhausted|reached)|exceeded (?:your |the )?(?:current )?(?:quota|premium request|usage)|insufficient_quota|RESOURCE_EXHAUSTED|usage limit|hit your (?:usage )?limit|credit balance|(?:limit|cap) (?:reached|exceeded)|overloaded|kota(?:sı)? (?:doldu|aşıldı|sınırı)|limit(?:e|i)? (?:doldu|aşıldı)/i],
  ["model", /model\b[^.\n]{0,40}\b(?:is not supported|not supported|not found|does not exist|is not available|unavailable)|unknown model|invalid model|model_not_found|unsupported model|model metadata .* not found/i],
  ["timeout", /timed out|\btimeout\b|zaman aşım|süresi doldu/i],
  ["network", /ECONNREFUSED|ECONNRESET|ENOTFOUND|ETIMEDOUT|EAI_AGAIN|EHOSTUNREACH|socket hang up|fetch failed|error sending request|stream disconnected|network (?:error|is unreachable)|getaddrinfo|os error 10061|connection (?:refused|reset|closed)|bağlantı (?:reddedildi|koptu|kurulamadı)/i],
];

/** Command that logs the user in to a provider's own CLI. */
export function loginCommand(provider?: string): string | undefined {
  switch (provider) {
    case "claude": return "claude auth login";
    case "codex": return "codex login";
    case "copilot": return "copilot  (sonra /login)";
    case "opencode": return "opencode auth login";
    default: return undefined;
  }
}

const CLI_NAME: Record<string, string> = { claude: "Claude Code", codex: "Codex", copilot: "GitHub Copilot", opencode: "OpenCode", antigravity: "Antigravity" };

export function providerName(provider?: string): string | undefined {
  return provider ? CLI_NAME[provider] : undefined;
}

export function classifyProviderError(error: string | undefined, provider?: string): ProviderErrorHint | undefined {
  if (!error?.trim()) return undefined;
  const kind = PATTERNS.find(([, pattern]) => pattern.test(error))?.[0];
  if (!kind) return undefined;
  const name = (provider && CLI_NAME[provider]) ?? "Ajan";
  switch (kind) {
    case "missing_cli": return { kind, hint: `${name} CLI bulunamadı. Kurun ya da PATH'e ekleyin, sonra Ajanlar'dan bağlantıyı sınayın.` };
    case "auth": {
      const command = loginCommand(provider);
      return { kind, hint: `${name} oturumu yok ya da süresi dolmuş. Terminalde giriş yapın${command ? `: ${command}` : ""}, sonra görevi yeniden deneyin.`, ...(command ? { command } : {}) };
    }
    case "quota": return { kind, hint: `${name} kullanım limitine ya da hız sınırına takıldı. Limit sıfırlanınca yeniden deneyin ya da görevi başka bir ajana devredin.` };
    case "model": return { kind, hint: `${name} bu modeli kullanamıyor (hesapta yok ya da adı yanlış). Görevi başka bir ajana devredin ya da Ajanlar'dan modeli değiştirip yeni görev açın.` };
    case "timeout": return { kind, hint: "Görev süre sınırını aştı. Görevi küçük parçalara bölün ya da proje ayarlarından zaman aşımını artırın, sonra yeniden deneyin." };
    case "network": return { kind, hint: `${name} sağlayıcıya ulaşamadı. İnternet, proxy ya da yerel köprü ayarını kontrol edip yeniden deneyin.` };
  }
}
