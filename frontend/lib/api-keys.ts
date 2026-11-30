/**
 * The visitor's own provider keys, one per provider.
 *
 * Keys live only in this browser: the operator pays for nothing but the free model, so a
 * visitor who wants a paid one brings their own key, and the server never stores it.
 * Chat and Settings both read and write through here so there is a single store.
 */

/** Providers whose models run on the visitor's own key. */
export const KEYED_PROVIDERS: { id: string; label: string; placeholder: string }[] = [
  { id: "anthropic", label: "Anthropic", placeholder: "sk-ant-..." },
  { id: "openai", label: "OpenAI", placeholder: "sk-..." },
  { id: "google", label: "Google", placeholder: "AIza..." },
];

const KEYS_STORAGE = "cortex.apiKeys";

export function loadKeys(): Record<string, string> {
  if (typeof window === "undefined") return {};
  try {
    const parsed = JSON.parse(window.localStorage.getItem(KEYS_STORAGE) ?? "{}");
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

/** Set or clear one provider's key and return the updated map. */
export function storeKey(
  current: Record<string, string>,
  provider: string,
  value: string,
): Record<string, string> {
  const next = { ...current, [provider]: value.trim() };
  if (!next[provider]) delete next[provider];
  window.localStorage.setItem(KEYS_STORAGE, JSON.stringify(next));
  return next;
}
