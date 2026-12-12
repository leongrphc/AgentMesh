import { useEffect, useState } from "react";
import type { AgentConfig } from "../src/core/config.js";
import type { ModelOption } from "../src/adapters/model-catalog.js";
import type { DesktopAPI } from "../src/desktop/contracts.js";
import { t } from "./i18n.js";
import type { LocalePreference } from "./preferences.js";

const CUSTOM = "__custom__";
const cache = new Map<string, ModelOption[]>();
const cacheKey = (provider: AgentConfig["provider"], codexHome?: string) => `${provider}|${codexHome ?? ""}`;

/**
 * Model chooser fed by the provider's own catalog (OpenCode free models, Codex App Server,
 * Antigravity CLI, Copilot SDK). Claude Code exposes aliases instead of a list.
 */
export function ModelPicker({ api, provider, codexHome, value, onChange, disabled, allowDefault = true,
  label, ariaLabel = "Model", name, placeholder, locale = "tr" }: {
  locale?: LocalePreference;
  api: DesktopAPI;
  provider: AgentConfig["provider"];
  codexHome?: string;
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  allowDefault?: boolean;
  label?: string;
  ariaLabel?: string;
  name?: string;
  placeholder?: string;
}) {
  const key = cacheKey(provider, codexHome);
  const [options, setOptions] = useState<ModelOption[]>(() => cache.get(key) ?? []);
  const [loading, setLoading] = useState(!cache.has(key));
  const [error, setError] = useState("");
  const [custom, setCustom] = useState(false);

  useEffect(() => {
    let live = true;
    const nextKey = cacheKey(provider, codexHome);
    const cached = cache.get(nextKey);
    if (cached) { setOptions(cached); setLoading(false); setError(""); return; }
    setOptions([]); setLoading(true); setError("");
    api.listModels(provider, codexHome).then((list) => {
      cache.set(nextKey, list);
      if (live) setOptions(list);
    }).catch((cause) => {
      if (live) setError(t(locale, "model.listFailed").replace("{error}", cause instanceof Error ? cause.message : String(cause)));
    }).finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, [api, provider, codexHome]);

  const known = options.some((option) => option.id === value);
  return <>
    <label>{label ?? t(locale, "model.label")}
      <select aria-label={ariaLabel} name={name} value={value} disabled={disabled}
        onChange={(event) => {
          if (event.target.value === CUSTOM) { setCustom(true); onChange(""); return; }
          setCustom(false);
          onChange(event.target.value);
        }}>
        {allowDefault && <option value="">{t(locale, "props.providerDefault")}</option>}
        {value && !known && <option value={value}>{value}</option>}
        {options.map((option) => <option key={option.id} value={option.id}>{option.label}{option.free ? t(locale, "model.free") : ""}</option>)}
        <option value={CUSTOM}>{t(locale, "model.custom")}</option>
      </select>
    </label>
    {custom && <label>{t(locale, "model.customId")}
      <input aria-label={t(locale, "model.customAria").replace("{label}", ariaLabel)} value={value} maxLength={200} disabled={disabled}
        placeholder={placeholder ?? (provider === "opencode" ? "provider/model" : t(locale, "model.customPlaceholder"))}
        onChange={(event) => onChange(event.target.value)} />
    </label>}
    {loading && <span className="form-help">{t(locale, "model.loading")}</span>}
    {error && <span className="form-help" role="alert">{error}</span>}
  </>;
}
