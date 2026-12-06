"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import {
  ChatEvent,
  ChatModel,
  Citation,
  listChatModels,
  listDocuments,
  streamChat,
} from "../../lib/api";
import { useHealth } from "../health";
import {
  ArrowUpIcon,
  CheckIcon,
  ChevronIcon,
  CopyIcon,
  CortexMark,
  CrossIcon,
  FileIcon,
  KeyIcon,
  PlusIcon,
  ProviderTile,
  RetryIcon,
  StopIcon,
} from "../icons";

/** One tool invocation, shown in the trace so the user sees the agent's reasoning path. */
interface ToolActivity {
  name: string;
  arguments: Record<string, unknown>;
  resultCount: number | null;
  isError: boolean;
  done: boolean;
  startedAt: number;
  ms: number | null;
}

interface Turn {
  role: "user" | "assistant";
  content: string;
  tools: ToolActivity[];
  citations: Citation[];
  error: string | null;
}

/** A pre-written question plus a hint on which MCP tool(s) it is designed to exercise. */
interface Suggestion {
  question: string;
  hint: string;
}

/** Providers whose models run on the visitor's own key. */
const KEYED_PROVIDERS: { id: string; label: string; placeholder: string }[] = [
  { id: "anthropic", label: "Anthropic", placeholder: "sk-ant-..." },
  { id: "openai", label: "OpenAI", placeholder: "sk-..." },
  { id: "google", label: "Google", placeholder: "AIza..." },
];

// Keys live only in this browser: the operator pays for nothing but the free model, so a
// visitor who wants a paid one brings their own key, and the server never stores it.
const KEYS_STORAGE = "cortex.apiKeys";

function loadKeys(): Record<string, string> {
  try {
    const parsed = JSON.parse(localStorage.getItem(KEYS_STORAGE) ?? "{}");
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

const GENERAL_SUGGESTIONS: Suggestion[] = [
  {
    question: "What documents do we have about onboarding?",
    hint: "Tool: list_documents; browses inventory metadata (filenames, tags) without reading content.",
  },
  {
    question: "What topics does the knowledge base cover?",
    hint: "Tool: list_tags; lists the curated topic vocabulary (compliance, product, hr, onboarding...) and how many documents carry each.",
  },
  {
    question: "Summarise the AML policy for me.",
    hint: "Tool: get_document_summary; returns a document's title, tags and section outline without a full retrieval pass.",
  },
  {
    question: "Only using compliance policies, what triggers enhanced due diligence?",
    hint: "Tool: search_by_tag; restricts retrieval to documents tagged 'compliance', after list_tags confirms the tag exists.",
  },
];

const SPECIFIC_SUGGESTIONS: Suggestion[] = [
  {
    question: "How quickly must I report a suspicious transaction?",
    hint: "Tool: search; hybrid semantic and keyword search across the whole corpus; finds the AML policy's 24-hour SAR rule.",
  },
  {
    question: "What are the instruction cut-off times for cross-border payments?",
    hint: "Tool: search; pulls the cut-off table from the Vault Product Manual.",
  },
  {
    question: "How much annual leave can I carry over?",
    hint: "Tool: search; matches the HR FAQ export's leave carry-over answer.",
  },
  {
    question: "When is the capital adequacy return due, and who owns it?",
    hint: "Tool: search; reads the filing table inside the Regulatory Filing Calendar PDF.",
  },
  {
    question: "Compare the custody fee rate across all three Vault account tiers.",
    hint: "Tool: search_by_document; targets the Vault Fee Schedule specifically instead of the whole corpus.",
  },
];

export default function ChatPage() {
  const [models, setModels] = useState<ChatModel[]>([]);
  const [model, setModel] = useState<string>("");
  const [turns, setTurns] = useState<Turn[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [apiKeys, setApiKeys] = useState<Record<string, string>>({});
  const [showKeys, setShowKeys] = useState(false);
  const [corpus, setCorpus] = useState<{ documents: number; passages: number } | null>(null);
  // Which answer the sources pane shows; null follows the latest one.
  const [pinnedSources, setPinnedSources] = useState<number | null>(null);
  const { ready: kbReady } = useHealth();
  const abortRef = useRef<AbortController | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setApiKeys(loadKeys());
    // "Ask about this document" in the library lands here with the question prefilled.
    const ask = new URLSearchParams(window.location.search).get("ask");
    if (ask) setInput(ask);
  }, []);

  function updateKey(provider: string, value: string) {
    setApiKeys((current) => {
      const next = { ...current, [provider]: value.trim() };
      if (!next[provider]) delete next[provider];
      localStorage.setItem(KEYS_STORAGE, JSON.stringify(next));
      return next;
    });
  }

  useEffect(() => {
    listChatModels()
      .then((data) => {
        setModels(data.models);
        if (data.default) setModel(data.default);
      })
      .catch((error) => setLoadError(String(error)));
    listDocuments()
      .then((data) => {
        const ready = data.documents.filter((doc) => doc.status === "ready");
        setCorpus({
          documents: ready.length,
          passages: ready.reduce((sum, doc) => sum + doc.chunk_count, 0),
        });
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [turns]);

  const isUsable = useCallback(
    (entry: ChatModel) => entry.available || Boolean(apiKeys[entry.provider]),
    [apiKeys],
  );
  const availableModels = useMemo(() => models.filter(isUsable), [models, isUsable]);
  const selected = models.find((entry) => entry.id === model);
  const modelUsable = selected ? isUsable(selected) : false;
  const canAsk = kbReady && modelUsable;

  const send = useCallback(
    async (question: string, base?: Turn[]) => {
      if (!question.trim() || busy || !selected || !modelUsable || !kbReady) return;

      const prior = base ?? turns;
      const history = [
        ...prior.map((turn) => ({ role: turn.role, content: turn.content })),
        { role: "user", content: question },
      ];

      setTurns([
        ...prior,
        { role: "user", content: question, tools: [], citations: [], error: null },
        { role: "assistant", content: "", tools: [], citations: [], error: null },
      ]);
      setPinnedSources(null);
      setInput("");
      setBusy(true);

      const controller = new AbortController();
      abortRef.current = controller;

      // Mutate only the final (assistant) turn as events arrive.
      const patch = (fn: (turn: Turn) => Turn) =>
        setTurns((current) =>
          current.map((turn, index) => (index === current.length - 1 ? fn(turn) : turn)),
        );

      try {
        const apiKey = apiKeys[selected.provider];
        for await (const event of streamChat(model, history, apiKey, controller.signal)) {
          applyEvent(event, patch);
        }
      } catch (error) {
        if (!controller.signal.aborted) {
          patch((turn) => ({ ...turn, error: String(error) }));
        }
      } finally {
        setBusy(false);
        abortRef.current = null;
      }
    },
    [busy, model, selected, modelUsable, apiKeys, turns, kbReady],
  );

  function stop() {
    abortRef.current?.abort();
    setBusy(false);
  }

  function reset() {
    stop();
    setTurns([]);
    setPinnedSources(null);
    setInput("");
  }

  function retry(index: number) {
    const question = turns[index - 1]?.content;
    if (question) void send(question, turns.slice(0, index - 1));
  }

  const latestWithSources = useMemo(() => {
    for (let index = turns.length - 1; index >= 0; index -= 1) {
      if (turns[index].citations.length > 0) return index;
    }
    return null;
  }, [turns]);
  const sourcesIndex = pinnedSources ?? latestWithSources;
  const sources = sourcesIndex !== null ? turns[sourcesIndex]?.citations ?? [] : [];
  const title = turns.find((turn) => turn.role === "user")?.content;

  const notices = (
    <>
      {!kbReady && (
        <div className="notice notice--warn">
          <span className="dot" />
          Waking the knowledge base. This can take up to a minute on a cold start.
        </div>
      )}
      {loadError && (
        <div className="notice notice--error">Could not load models: {loadError}</div>
      )}
      {!loadError && models.length > 0 && availableModels.length === 0 && (
        <div className="notice notice--error">
          No chat model is available. Add your own key under API keys, or ask the operator to
          set FREE_MODEL_API_KEY for the free model.
        </div>
      )}
      {selected && !modelUsable && availableModels.length > 0 && (
        <div className="notice notice--error">
          {selected.label} needs your own {selected.provider_label} key.
          <button className="btn btn--sm" onClick={() => setShowKeys(true)}>
            Add a key
          </button>
        </div>
      )}
    </>
  );

  const composer = (hero: boolean) => (
    <Composer
      hero={hero}
      value={input}
      onChange={setInput}
      onSubmit={() => void send(input)}
      onStop={stop}
      busy={busy}
      disabled={!canAsk}
    />
  );

  return (
    <div className={`chat${sources.length > 0 ? " has-sources" : ""}`}>
      <main className="main">
        <header className="topbar">
          <span className="crumb">Ask</span>
          {title && (
            <>
              <span className="crumb">/</span>
              <h1>{title}</h1>
            </>
          )}
          <span className="spacer" />
          {models.length > 0 && (
            <label className="model-select" title="Model">
              <span className="sr-only">Model</span>
              {selected && <ProviderTile provider={selected.provider} label={selected.provider_label} />}
              <select value={model} onChange={(event) => setModel(event.target.value)} disabled={busy}>
                {models.map((entry) => (
                  <option key={entry.id} value={entry.id}>
                    {entry.provider_label} · {entry.label}
                    {isUsable(entry)
                      ? ""
                      : entry.requires_user_key
                        ? " (add your key)"
                        : ` (set ${entry.requires_env_var})`}
                  </option>
                ))}
              </select>
              <ChevronIcon />
            </label>
          )}
          <button
            type="button"
            className="btn btn--ghost"
            onClick={() => setShowKeys(true)}
            aria-haspopup="dialog"
          >
            <KeyIcon />
            <span className="hide-narrow">API keys</span>
            {Object.keys(apiKeys).length > 0 && (
              <span className="mono faint">{Object.keys(apiKeys).length}</span>
            )}
          </button>
          {turns.length > 0 && (
            <button type="button" className="btn" onClick={reset}>
              <PlusIcon />
              <span className="hide-narrow">New question</span>
            </button>
          )}
        </header>

        {turns.length === 0 ? (
          <div className="thread">
            <div className="notices">{notices}</div>
            <section className="hero">
              <div className="hero__inner">
                <div className="hero__top" data-enter>
                  <span className="eyebrow">
                    <span className={`dot ${kbReady ? "dot--live" : "dot--warn"}`} />
                    {corpus
                      ? `${corpus.documents} documents · ${corpus.passages} passages indexed`
                      : "Reading the library"}
                  </span>
                  <h2>
                    Ask your documents, <em>get the passage.</em>
                  </h2>
                  <p className="hero__lead">
                    Answers come only from the uploaded documents, searched through the MCP
                    server, with every source listed beside the answer.
                  </p>
                  {composer(true)}
                </div>
                <SuggestionGroup
                  label="What the knowledge base contains"
                  items={GENERAL_SUGGESTIONS}
                  disabled={busy || !canAsk}
                  onPick={(question) => void send(question)}
                />
                <SuggestionGroup
                  label="Facts from a single passage or document"
                  items={SPECIFIC_SUGGESTIONS}
                  disabled={busy || !canAsk}
                  onPick={(question) => void send(question)}
                />
              </div>
            </section>
          </div>
        ) : (
          <>
            <div className="thread">
              <div className="notices">{notices}</div>
              <div className="thread__inner">
                {turns.map((turn, index) =>
                  turn.role === "user" ? (
                    <div key={index} className="q">
                      {turn.content}
                    </div>
                  ) : (
                    <Answer
                      key={index}
                      turn={turn}
                      streaming={busy && index === turns.length - 1}
                      showingSources={sourcesIndex === index}
                      onShowSources={() => setPinnedSources(index)}
                      onRetry={busy ? undefined : () => retry(index)}
                    />
                  ),
                )}
                <div ref={bottomRef} />
              </div>
            </div>
            <div className="composer-wrap">{composer(false)}</div>
          </>
        )}
      </main>

      {sources.length > 0 && (
        <aside className="pane" aria-label="Sources">
          <div className="pane__head">
            <h2>Sources</h2>
            <span className="status status--mute">{sources.length}</span>
          </div>
          <div className="pane__body">
            {sources.map((citation, index) => (
              <SourceCard key={citation.chunk_id ?? index} citation={citation} number={index + 1} />
            ))}
          </div>
        </aside>
      )}

      {showKeys && (
        <div className="modal-overlay" onClick={() => setShowKeys(false)}>
          <div
            className="modal"
            role="dialog"
            aria-labelledby="keys-title"
            onClick={(event) => event.stopPropagation()}
          >
            <h3 id="keys-title">Your API keys</h3>
            <p>
              The default model is free. To use Claude, GPT or Gemini, add your own key for that
              provider. Keys stay in this browser and go out with each message; the server uses
              them for that request and never stores them.
            </p>
            {KEYED_PROVIDERS.map((provider) => (
              <div className="field" key={provider.id}>
                <label htmlFor={`key-${provider.id}`} style={{ display: "flex", gap: 8, alignItems: "center" }}>
                  <ProviderTile provider={provider.id} label={provider.label} />
                  {provider.label}
                </label>
                <input
                  id={`key-${provider.id}`}
                  className="input"
                  type="password"
                  autoComplete="off"
                  spellCheck={false}
                  placeholder={provider.placeholder}
                  value={apiKeys[provider.id] ?? ""}
                  onChange={(event) => updateKey(provider.id, event.target.value)}
                />
              </div>
            ))}
            <div className="modal-actions">
              <button className="btn btn--primary" onClick={() => setShowKeys(false)}>
                Done
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function Composer({
  hero,
  value,
  onChange,
  onSubmit,
  onStop,
  busy,
  disabled,
}: {
  hero: boolean;
  value: string;
  onChange: (value: string) => void;
  onSubmit: () => void;
  onStop: () => void;
  busy: boolean;
  disabled: boolean;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);

  // Grow with the text up to the CSS max-height, then scroll.
  useEffect(() => {
    const area = ref.current;
    if (!area) return;
    area.style.height = "auto";
    area.style.height = `${area.scrollHeight}px`;
  }, [value]);

  return (
    <form
      className={`composer${hero ? " composer--hero" : ""}`}
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit();
      }}
    >
      <label htmlFor="question" className="sr-only">
        Your question
      </label>
      <textarea
        id="question"
        ref={ref}
        rows={hero ? 2 : 1}
        value={value}
        autoFocus={hero}
        placeholder="Ask about a policy, a process or a product"
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
            event.preventDefault();
            if (!busy && !disabled) onSubmit();
          }
        }}
        disabled={disabled && !busy}
      />
      <div className="composer__row">
        <span className="spacer" />
        <span className="composer__hint">⏎ send · ⇧⏎ new line</span>
        {busy ? (
          <button type="button" className="btn btn--icon" onClick={onStop} aria-label="Stop">
            <StopIcon />
          </button>
        ) : (
          <button
            type="submit"
            className="btn btn--primary btn--icon"
            disabled={!value.trim() || disabled}
            aria-label="Send question"
          >
            <ArrowUpIcon />
          </button>
        )}
      </div>
    </form>
  );
}

function SuggestionGroup({
  label,
  items,
  disabled,
  onPick,
}: {
  label: string;
  items: Suggestion[];
  disabled: boolean;
  onPick: (question: string) => void;
}) {
  return (
    <div className="sug-group">
      <div className="sug-group__label">{label}</div>
      <div className="sug-grid">
        {items.map((item) => {
          const tool = /^Tool: ([a-z_]+);/.exec(item.hint)?.[1];
          return (
            <button
              key={item.question}
              type="button"
              className="card is-link sug"
              title={item.hint}
              disabled={disabled}
              onClick={() => onPick(item.question)}
            >
              {item.question}
              <span className="sug__tool">
                {tool}
                <span className="sug__go">→</span>
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function Answer({
  turn,
  streaming,
  showingSources,
  onShowSources,
  onRetry,
}: {
  turn: Turn;
  streaming: boolean;
  showingSources: boolean;
  onShowSources: () => void;
  onRetry?: () => void;
}) {
  const [copied, setCopied] = useState(false);
  const documents = new Set(turn.citations.map((c) => c.document_id ?? c.filename)).size;

  return (
    <article className="a">
      <div className="a__avatar">
        <CortexMark />
      </div>
      <div>
        <div className="a__meta">
          <b>Cortex</b>
          {turn.citations.length > 0 && (
            <span>
              · {documents} {documents === 1 ? "document" : "documents"} · {turn.citations.length}{" "}
              {turn.citations.length === 1 ? "passage" : "passages"}
            </span>
          )}
        </div>

        {turn.tools.length > 0 && <Trace tools={turn.tools} />}

        {turn.content ? (
          <div className="prose">
            <ReactMarkdown remarkPlugins={[remarkGfm]}>{turn.content}</ReactMarkdown>
          </div>
        ) : (
          streaming &&
          !turn.error && (
            <div className="a__thinking">
              <span className="spin" />
              {turn.tools.length ? "Reading the passages" : "Thinking"}
            </div>
          )
        )}

        {turn.error && <div className="notice notice--error">{turn.error}</div>}

        {turn.citations.length > 0 && (
          <div className="sources-inline">
            {turn.citations.map((citation, index) => (
              <SourceCard key={citation.chunk_id ?? index} citation={citation} number={index + 1} />
            ))}
          </div>
        )}

        {!streaming && (turn.content || turn.error) && (
          <div className="a__actions">
            {turn.content && (
              <button
                className="btn btn--ghost btn--sm"
                onClick={() => {
                  void navigator.clipboard.writeText(turn.content);
                  setCopied(true);
                  setTimeout(() => setCopied(false), 1500);
                }}
              >
                {copied ? <CheckIcon /> : <CopyIcon />}
                {copied ? "Copied" : "Copy"}
              </button>
            )}
            {onRetry && (
              <button className="btn btn--ghost btn--sm" onClick={onRetry}>
                <RetryIcon />
                Retry
              </button>
            )}
            {turn.citations.length > 0 && !showingSources && (
              <button className="btn btn--ghost btn--sm" onClick={onShowSources}>
                Show its sources
              </button>
            )}
          </div>
        )}
      </div>
    </article>
  );
}

function Trace({ tools }: { tools: ToolActivity[] }) {
  const running = tools.some((tool) => !tool.done);
  const failed = tools.filter((tool) => tool.isError).length;
  const total = tools.reduce((sum, tool) => sum + (tool.ms ?? 0), 0);

  return (
    <details className="trace">
      <summary>
        <StepMark tool={running ? undefined : { done: true, isError: failed === tools.length }} />
        {running
          ? `Searching the knowledge base (${tools.length} MCP ${tools.length === 1 ? "call" : "calls"})`
          : `Searched the knowledge base with ${tools.length} MCP ${tools.length === 1 ? "call" : "calls"}`}
        {failed > 0 && <span className="status status--bad">{failed} failed</span>}
        {!running && <span className="mono faint">{formatMs(total)}</span>}
        <ChevronIcon className="chev" />
      </summary>
      <div className="trace__steps">
        {tools.map((tool, index) => (
          <div className="step" key={index}>
            <StepMark tool={tool} />
            <div>
              <code>{tool.name}</code> <span className="arg">{formatArgs(tool.arguments)}</span>
            </div>
            <span className="t">
              {tool.resultCount !== null && `${tool.resultCount} ${tool.resultCount === 1 ? "hit" : "hits"} · `}
              {tool.ms !== null ? formatMs(tool.ms) : "running"}
            </span>
          </div>
        ))}
      </div>
    </details>
  );
}

function StepMark({ tool }: { tool?: { done: boolean; isError: boolean } }) {
  if (!tool || !tool.done) {
    return (
      <span className="tick tick--run">
        <span className="spin" />
      </span>
    );
  }
  return (
    <span className={`tick${tool.isError ? " tick--bad" : ""}`}>
      {tool.isError ? <CrossIcon /> : <CheckIcon />}
    </span>
  );
}

function SourceCard({ citation, number }: { citation: Citation; number: number }) {
  const location = [citation.heading_path, citation.page ? `p.${citation.page}` : null]
    .filter(Boolean)
    .join(" · ");
  const relevance = citation.relevance ?? null;
  return (
    <div className="card src">
      <FileIcon filename={citation.filename} />
      <div style={{ minWidth: 0 }}>
        <div className="src__title">
          <span className="cite">{number}</span>
          <span>{citation.filename ?? "Unknown document"}</span>
        </div>
        {location && <div className="src__loc">{location}</div>}
      </div>
      {relevance !== null && (
        <div className="src__foot">
          match
          <span className="score">
            <i style={{ width: `${Math.round(Math.max(0, Math.min(1, relevance)) * 100)}%` }} />
          </span>
          {relevance.toFixed(2)}
        </div>
      )}
    </div>
  );
}

function formatArgs(args: Record<string, unknown>): string {
  const text = Object.entries(args)
    .map(([key, value]) => `${key}=${JSON.stringify(value)}`)
    .join(" ");
  return text.length > 160 ? `${text.slice(0, 157)}...` : text;
}

function formatMs(ms: number): string {
  return ms < 1000 ? `${Math.round(ms)} ms` : `${(ms / 1000).toFixed(1)} s`;
}

/** Fold one streamed event into the in-progress assistant turn. */
function applyEvent(event: ChatEvent, patch: (fn: (turn: Turn) => Turn) => void) {
  switch (event.type) {
    case "text":
      patch((turn) => ({ ...turn, content: turn.content + event.text }));
      break;
    case "tool_call":
      patch((turn) => ({
        ...turn,
        tools: [
          ...turn.tools,
          {
            name: event.name,
            arguments: event.arguments,
            resultCount: null,
            isError: false,
            done: false,
            startedAt: performance.now(),
            ms: null,
          },
        ],
      }));
      break;
    case "tool_result":
      patch((turn) => {
        const tools = [...turn.tools];
        // Complete the most recent pending call with this tool's name.
        for (let index = tools.length - 1; index >= 0; index -= 1) {
          if (tools[index].name === event.name && !tools[index].done) {
            tools[index] = {
              ...tools[index],
              done: true,
              isError: event.is_error,
              resultCount: event.result_count,
              ms: performance.now() - tools[index].startedAt,
            };
            break;
          }
        }
        // Deduplicate citations: several searches often return the same passage.
        const seen = new Set(turn.citations.map((c) => c.chunk_id));
        const added = event.citations.filter((c) => c.chunk_id && !seen.has(c.chunk_id));
        return { ...turn, tools, citations: [...turn.citations, ...added] };
      });
      break;
    case "error":
      patch((turn) => ({ ...turn, error: event.message }));
      break;
    case "done":
      break;
  }
}
