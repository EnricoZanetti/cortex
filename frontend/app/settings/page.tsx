"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { KEYED_PROVIDERS, loadKeys, storeKey } from "../../lib/api-keys";
import { useAuth } from "../../lib/auth-context";

export default function SettingsPage() {
  const { user, loading, refresh } = useAuth();
  const router = useRouter();
  const [apiKeys, setApiKeys] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!loading && !user) router.push("/login");
  }, [loading, user, router]);

  useEffect(() => {
    setApiKeys(loadKeys());
  }, []);

  if (loading || !user) return null;

  return (
    <section className="panel" style={{ maxWidth: 480, margin: "0 auto" }}>
      <h2>Settings</h2>

      <div className="notice ok" style={{ marginBottom: 16 }}>
        Signed in as <strong>{user.username}</strong> ({user.email})
        {user.role === "admin" ? (
          <>; admin account, unlimited chat turns.</>
        ) : (
          <>; {user.free_runs_remaining} free chat turn(s) remaining on paid models.</>
        )}
      </div>

      <h3 style={{ marginBottom: 4 }}>Your own API keys</h3>
      <p className="muted">
        The default model is free and never uses up your turns. To use Claude, GPT or
        Gemini on your own account, add a key for that provider. Keys are stored only in
        this browser and sent only with your own chat requests; the server never stores
        them. Changes are saved as you type.
      </p>
      {KEYED_PROVIDERS.map((provider) => (
        <div key={provider.id}>
          <label htmlFor={`settings-key-${provider.id}`}>{provider.label}</label>
          <input
            id={`settings-key-${provider.id}`}
            type="password"
            autoComplete="off"
            spellCheck={false}
            placeholder={provider.placeholder}
            value={apiKeys[provider.id] ?? ""}
            onChange={(event) =>
              setApiKeys((current) => storeKey(current, provider.id, event.target.value))
            }
          />
        </div>
      ))}

      <button
        type="button"
        className="link neutral"
        style={{ marginTop: 16 }}
        onClick={() => void refresh()}
      >
        Refresh account status
      </button>
    </section>
  );
}
