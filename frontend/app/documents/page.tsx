"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Document,
  Tag,
  deleteDocument,
  listDocuments,
  listTags,
  reprocessDocument,
  updateDocumentTags,
  uploadDocument,
} from "../../lib/api";
import {
  ChatIcon,
  CrossIcon,
  FileIcon,
  RetryIcon,
  SearchIcon,
  TrashIcon,
  UploadIcon,
} from "../icons";
import { LIBRARY_CHANGED } from "../sidebar";

const IN_PROGRESS: Document["status"][] = ["pending", "processing"];
const ACCEPT = ".pdf,.txt,.md,.markdown";

export default function DocumentsPage() {
  // The tag filter lives in the URL so the sidebar's tag links can drive it.
  return (
    <Suspense fallback={<div className="library" />}>
      <Library />
    </Suspense>
  );
}

function Library() {
  const router = useRouter();
  const filterTag = useSearchParams().get("tag") ?? "";
  const [documents, setDocuments] = useState<Document[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [tags, setTags] = useState<Tag[]>([]);
  const [query, setQuery] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [dragging, setDragging] = useState(false);
  const [tagInput, setTagInput] = useState("");
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ kind: "ok" | "error"; text: string } | null>(
    null,
  );
  const [pendingDelete, setPendingDelete] = useState<Document | null>(null);
  const [editingTags, setEditingTags] = useState<Document | null>(null);
  const [editTagsInput, setEditTagsInput] = useState("");
  const [savingTags, setSavingTags] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  const refresh = useCallback(async () => {
    try {
      const [docs, tagList] = await Promise.all([
        listDocuments(filterTag || undefined),
        listTags(),
      ]);
      setDocuments(docs.documents);
      setTags(tagList);
      setLoaded(true);
    } catch (error) {
      setNotice({ kind: "error", text: `Could not load documents: ${error}` });
    }
  }, [filterTag]);

  /** Refresh here and tell the sidebar, whose tag counts just changed too. */
  const refreshAll = useCallback(async () => {
    await refresh();
    window.dispatchEvent(new Event(LIBRARY_CHANGED));
  }, [refresh]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  // Ingestion runs in the background, so poll while anything is still processing.
  const hasPending = useMemo(
    () => documents.some((doc) => IN_PROGRESS.includes(doc.status)),
    [documents],
  );
  useEffect(() => {
    if (!hasPending) return;
    const timer = setInterval(() => void refresh(), 2000);
    return () => clearInterval(timer);
  }, [hasPending, refresh]);

  const pendingTags = useMemo(() => {
    const typed = tagInput
      .split(",")
      .map((value) => value.trim())
      .filter(Boolean);
    return Array.from(new Set([...selectedTags, ...typed]));
  }, [selectedTags, tagInput]);

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return documents;
    return documents.filter((doc) =>
      [doc.filename, doc.title, doc.summary].some((value) =>
        value?.toLowerCase().includes(needle),
      ),
    );
  }, [documents, query]);

  const stats = useMemo(() => {
    const ready = documents.filter((doc) => doc.status === "ready");
    const passages = documents.reduce((sum, doc) => sum + doc.chunk_count, 0);
    return {
      total: documents.length,
      ready: ready.length,
      passages,
      average: ready.length ? Math.round(passages / ready.length) : 0,
      maxPassages: Math.max(1, ...documents.map((doc) => doc.chunk_count)),
    };
  }, [documents]);

  const selected = documents.find((doc) => doc.id === selectedId) ?? null;

  function setFilter(tag: string) {
    router.replace(tag ? `/documents?tag=${encodeURIComponent(tag)}` : "/documents");
  }

  function pickFile(next: File | null) {
    setFile(next);
    setNotice(null);
  }

  function clearUpload() {
    setFile(null);
    setTagInput("");
    setSelectedTags([]);
    if (fileInput.current) fileInput.current.value = "";
  }

  async function handleUpload(event: React.FormEvent) {
    event.preventDefault();
    if (!file) return;
    setBusy(true);
    setNotice(null);
    try {
      const result = await uploadDocument(file, pendingTags);
      setNotice({
        kind: "ok",
        text: result.duplicate
          ? `${result.document.filename}: ${result.message}`
          : `Uploaded ${result.document.filename}: indexing started.`,
      });
      clearUpload();
      await refreshAll();
    } catch (error) {
      setNotice({ kind: "error", text: `Upload failed: ${error}` });
    } finally {
      setBusy(false);
    }
  }

  async function confirmDelete() {
    const doc = pendingDelete;
    if (!doc) return;
    setPendingDelete(null);
    try {
      await deleteDocument(doc.id);
      if (selectedId === doc.id) setSelectedId(null);
      setNotice({ kind: "ok", text: `Deleted ${doc.filename}.` });
      await refreshAll();
    } catch (error) {
      setNotice({ kind: "error", text: `Delete failed: ${error}` });
    }
  }

  async function handleReprocess(doc: Document) {
    try {
      await reprocessDocument(doc.id);
      setNotice({ kind: "ok", text: `Re-processing ${doc.filename}.` });
      await refreshAll();
    } catch (error) {
      setNotice({ kind: "error", text: `Re-process failed: ${error}` });
    }
  }

  function handleEditTags(doc: Document) {
    setEditingTags(doc);
    setEditTagsInput(doc.tags.join(", "));
  }

  async function confirmEditTags() {
    const doc = editingTags;
    if (!doc) return;
    const nextTags = Array.from(
      new Set(
        editTagsInput
          .split(",")
          .map((value) => value.trim())
          .filter(Boolean),
      ),
    );
    setSavingTags(true);
    try {
      await updateDocumentTags(doc.id, nextTags);
      setNotice({ kind: "ok", text: `Updated tags for ${doc.filename}.` });
      setEditingTags(null);
      await refreshAll();
    } catch (error) {
      setNotice({ kind: "error", text: `Updating tags failed: ${error}` });
    } finally {
      setSavingTags(false);
    }
  }

  function toggleTag(name: string) {
    setSelectedTags((current) =>
      current.includes(name)
        ? current.filter((tag) => tag !== name)
        : [...current, name],
    );
  }

  return (
    <div className={`library${selected ? " has-drawer" : ""}`}>
      <main className="main">
        <header className="topbar">
          <span className="crumb">Library</span>
          {filterTag && (
            <>
              <span className="crumb">/</span>
              <h1>{filterTag}</h1>
            </>
          )}
          <span className="spacer" />
          <button className="btn btn--primary" onClick={() => fileInput.current?.click()}>
            <UploadIcon />
            Upload a document
          </button>
        </header>

        <div className="content">
          <div className="content__inner">
            <div className="page-head">
              <h2>Documents the assistant searches</h2>
              <p>
                Every passage here is reachable by the chat and by any agent on the MCP
                endpoint.
              </p>
            </div>

            <div className="stats">
              <div className="card stat">
                <div className="stat__k">Documents</div>
                <div className="stat__v">
                  {stats.total} <small>{stats.ready} ready</small>
                </div>
              </div>
              <div className="card stat">
                <div className="stat__k">Passages indexed</div>
                <div className="stat__v">
                  {stats.passages} <small>avg {stats.average}</small>
                </div>
              </div>
              <div className="card stat">
                <div className="stat__k">Tags</div>
                <div className="stat__v">{tags.length}</div>
              </div>
              <div className="card stat">
                <div className="stat__k">Stored in</div>
                <div className="stat__icons">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src="/icons/postgres.svg" alt="PostgreSQL" /> metadata
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src="/icons/qdrant.svg" alt="Qdrant" style={{ marginLeft: 6 }} /> vectors
                </div>
              </div>
            </div>

            <form
              className={`drop${dragging ? " is-over" : ""}${file ? " has-file" : ""}`}
              onSubmit={handleUpload}
              onDragOver={(event) => {
                event.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={(event) => {
                event.preventDefault();
                setDragging(false);
                const dropped = event.dataTransfer.files?.[0];
                if (dropped) pickFile(dropped);
              }}
            >
              <input
                ref={fileInput}
                id="file"
                type="file"
                accept={ACCEPT}
                className="sr-only"
                onChange={(event) => pickFile(event.target.files?.[0] ?? null)}
              />
              {file ? (
                <>
                  <div className="drop__row">
                    <FileIcon filename={file.name} />
                    <div style={{ minWidth: 0 }}>
                      <b>{file.name}</b>
                      <div className="muted" style={{ fontSize: 13 }}>
                        {formatBytes(file.size)} · ready to index
                      </div>
                    </div>
                    <span className="spacer" />
                    <button type="button" className="btn btn--ghost" onClick={clearUpload}>
                      <CrossIcon />
                      Cancel
                    </button>
                    <button type="submit" className="btn btn--primary" disabled={busy}>
                      <UploadIcon />
                      {busy ? "Uploading" : "Index this file"}
                    </button>
                  </div>
                  <div className="drop__tags">
                    <div className="field">
                      <label htmlFor="tags">Tags, comma separated</label>
                      <input
                        id="tags"
                        className="input"
                        type="text"
                        placeholder="compliance, policy"
                        value={tagInput}
                        onChange={(event) => setTagInput(event.target.value)}
                      />
                    </div>
                    {tags.length > 0 && (
                      <div className="chips">
                        {tags.map((tag) => (
                          <button
                            type="button"
                            key={tag.name}
                            className={`chip${selectedTags.includes(tag.name) ? " is-on" : ""}`}
                            onClick={() => toggleTag(tag.name)}
                          >
                            {tag.name}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </>
              ) : (
                <div className="drop__row">
                  <div className="drop__ico">
                    <UploadIcon />
                  </div>
                  <div>
                    <b>Drop a file to index it</b>
                    <div className="muted" style={{ fontSize: 13 }}>
                      PDF, Markdown or plain text. You choose its tags before it is indexed.
                    </div>
                  </div>
                  <span className="spacer" />
                  <div className="drop__types">
                    <FileIcon filename="a.pdf" />
                    <FileIcon filename="a.md" />
                    <FileIcon filename="a.txt" />
                  </div>
                  <button type="button" className="btn" onClick={() => fileInput.current?.click()}>
                    Browse files
                  </button>
                </div>
              )}
            </form>

            {notice && (
              <div className={`notice${notice.kind === "error" ? " notice--error" : ""}`}>
                <span className="dot" />
                {notice.text}
                <button className="btn btn--ghost btn--icon btn--sm" aria-label="Dismiss" onClick={() => setNotice(null)}>
                  <CrossIcon />
                </button>
              </div>
            )}

            <div className="filters">
              <div className="search">
                <SearchIcon />
                <label htmlFor="filter" className="sr-only">
                  Filter by name or summary
                </label>
                <input
                  id="filter"
                  className="input"
                  type="search"
                  placeholder="Filter by name or summary"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                />
              </div>
              <button className={`chip${filterTag ? "" : " is-on"}`} onClick={() => setFilter("")}>
                All
              </button>
              {tags.map((tag) => (
                <button
                  key={tag.name}
                  className={`chip${filterTag === tag.name ? " is-on" : ""}`}
                  onClick={() => setFilter(filterTag === tag.name ? "" : tag.name)}
                >
                  {tag.name}
                  <span className="mono faint">{tag.document_count}</span>
                </button>
              ))}
            </div>

            {!loaded ? null : visible.length === 0 ? (
              <div className="empty">
                {documents.length === 0 ? (
                  <>
                    No documents yet. Drop one above, or run <code>make seed</code> to load the
                    sample corpus.
                  </>
                ) : (
                  <>Nothing matches that filter.</>
                )}
              </div>
            ) : (
              <table className="doc-table">
                <thead>
                  <tr>
                    <th>Document</th>
                    <th>Tags</th>
                    <th>Status</th>
                    <th>Passages</th>
                  </tr>
                </thead>
                <tbody>
                  {visible.map((doc) => (
                    <tr
                      key={doc.id}
                      className={doc.id === selectedId ? "is-on" : ""}
                      onClick={() => setSelectedId(doc.id === selectedId ? null : doc.id)}
                      tabIndex={0}
                      aria-selected={doc.id === selectedId}
                      onKeyDown={(event) => {
                        if (event.key === "Enter" || event.key === " ") {
                          event.preventDefault();
                          setSelectedId(doc.id === selectedId ? null : doc.id);
                        }
                      }}
                    >
                      <td>
                        <div className="doc">
                          <FileIcon filename={doc.filename} />
                          <div style={{ minWidth: 0 }}>
                            <div className="doc__name">{doc.filename}</div>
                            <DocSubtitle doc={doc} />
                          </div>
                        </div>
                      </td>
                      <td>
                        <div className="tags">
                          {doc.tags.map((tag) => (
                            <span className="tag" key={tag}>
                              {tag}
                            </span>
                          ))}
                        </div>
                      </td>
                      <td>
                        <StatusPill status={doc.status} />
                      </td>
                      <td>
                        {IN_PROGRESS.includes(doc.status) ? (
                          <span className="progress" />
                        ) : (
                          <div className="bar">
                            <span>
                              <i style={{ width: `${(doc.chunk_count / stats.maxPassages) * 100}%` }} />
                            </span>
                            {doc.chunk_count}
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      </main>

      {selected && (
        <aside className="pane" aria-label="Document details">
          <div className="drawer__head">
            <FileIcon filename={selected.filename} />
            <div style={{ flex: 1, minWidth: 0 }}>
              <h3>{selected.filename}</h3>
              <p>
                {[
                  selected.page_count ? `${selected.page_count} pages` : null,
                  `${selected.chunk_count} passages`,
                  formatBytes(selected.byte_size),
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
            </div>
            <button
              className="btn btn--ghost btn--icon"
              aria-label="Close details"
              onClick={() => setSelectedId(null)}
            >
              <CrossIcon />
            </button>
          </div>
          <div className="drawer__body">
            {selected.error && (
              <div className="notice notice--error">
                <span className="dot" />
                {selected.error}
              </div>
            )}
            {(selected.title || selected.summary) && (
              <div className="blk">
                <div className="blk__k">{selected.status === "duplicate" ? "Duplicate" : "Summary"}</div>
                {selected.title && (
                  <p style={{ color: "var(--ink)", marginBottom: 6 }}>{selected.title}</p>
                )}
                {selected.summary && <p>{selected.summary}</p>}
              </div>
            )}
            <div className="blk">
              <div className="blk__k">
                Tags
                <span className="spacer" />
                <button onClick={() => handleEditTags(selected)}>Edit</button>
              </div>
              {selected.tags.length ? (
                <div className="tags">
                  {selected.tags.map((tag) => (
                    <button key={tag} className="chip is-on" onClick={() => setFilter(tag)}>
                      {tag}
                    </button>
                  ))}
                </div>
              ) : (
                <p>No tags yet.</p>
              )}
            </div>
            <div className="blk">
              <div className="blk__k">Details</div>
              <dl className="facts">
                <dt>Status</dt>
                <dd>
                  <StatusPill status={selected.status} />
                </dd>
                <dt>Type</dt>
                <dd>{selected.content_type}</dd>
                <dt>Uploaded</dt>
                <dd>{new Date(selected.created_at).toLocaleString()}</dd>
                <dt>Updated</dt>
                <dd>{new Date(selected.updated_at).toLocaleString()}</dd>
              </dl>
            </div>
          </div>
          <div className="drawer__foot">
            {selected.status === "failed" ? (
              <button className="btn btn--primary" onClick={() => handleReprocess(selected)}>
                <RetryIcon />
                Retry indexing
              </button>
            ) : (
              <Link
                className="btn btn--primary"
                href={`/chat?ask=${encodeURIComponent(`Using only ${selected.filename}, `)}`}
              >
                <ChatIcon />
                Ask about this document
              </Link>
            )}
            <button
              className="btn btn--icon btn--danger-ghost"
              aria-label={`Delete ${selected.filename}`}
              onClick={() => setPendingDelete(selected)}
            >
              <TrashIcon />
            </button>
          </div>
        </aside>
      )}

      {editingTags && (
        <div className="modal-overlay" onClick={() => setEditingTags(null)}>
          <div
            className="modal"
            role="dialog"
            aria-labelledby="edit-tags-title"
            onClick={(event) => event.stopPropagation()}
          >
            <h3 id="edit-tags-title">Edit tags</h3>
            <p>
              Tags for <strong>{editingTags.filename}</strong>, comma separated.
            </p>
            <input
              className="input"
              type="text"
              autoFocus
              aria-label="Tags"
              placeholder="compliance, policy"
              value={editTagsInput}
              onChange={(event) => setEditTagsInput(event.target.value)}
            />
            {tags.length > 0 && (
              <div className="chips">
                {tags.map((tag) => {
                  const current = editTagsInput
                    .split(",")
                    .map((value) => value.trim())
                    .filter(Boolean);
                  const active = current.includes(tag.name);
                  return (
                    <button
                      type="button"
                      key={tag.name}
                      className={`chip${active ? " is-on" : ""}`}
                      onClick={() =>
                        setEditTagsInput(
                          (active
                            ? current.filter((name) => name !== tag.name)
                            : [...current, tag.name]
                          ).join(", "),
                        )
                      }
                    >
                      {tag.name}
                    </button>
                  );
                })}
              </div>
            )}
            <div className="modal-actions">
              <button className="btn" onClick={() => setEditingTags(null)}>
                Cancel
              </button>
              <button className="btn btn--primary" disabled={savingTags} onClick={confirmEditTags}>
                {savingTags ? "Saving" : "Save tags"}
              </button>
            </div>
          </div>
        </div>
      )}

      {pendingDelete && (
        <div className="modal-overlay" onClick={() => setPendingDelete(null)}>
          <div
            className="modal"
            role="dialog"
            aria-labelledby="delete-title"
            onClick={(event) => event.stopPropagation()}
          >
            <h3 id="delete-title">Delete this document?</h3>
            <p>
              This permanently deletes <strong>{pendingDelete.filename}</strong> and all of its
              indexed passages.
            </p>
            <div className="modal-actions">
              <button className="btn" onClick={() => setPendingDelete(null)}>
                Cancel
              </button>
              <button className="btn btn--danger" onClick={confirmDelete}>
                <TrashIcon />
                Delete document
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function DocSubtitle({ doc }: { doc: Document }) {
  if (doc.error) return <div className="doc__sub doc__sub--bad">{doc.error}</div>;
  if (IN_PROGRESS.includes(doc.status)) return <div className="doc__sub">Extracting and indexing</div>;
  const text = doc.title && doc.title !== doc.filename ? doc.title : doc.summary;
  return text ? <div className="doc__sub">{text}</div> : null;
}

const STATUS_STYLE: Record<Document["status"], string> = {
  ready: "",
  pending: " status--warn",
  processing: " status--warn",
  failed: " status--bad",
  duplicate: " status--mute",
};

function StatusPill({ status }: { status: Document["status"] }) {
  return (
    <span className={`status${STATUS_STYLE[status]}`}>
      <span className="dot" />
      {status === "processing" ? "indexing" : status}
    </span>
  );
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
