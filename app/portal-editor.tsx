"use client";

import Image, { type ImageProps } from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useRef, useState, Fragment, type HTMLAttributes, type ReactNode, type ChangeEvent } from "react";
import { supabase } from "./lib/supabase";
import { emptyContent, normalizeContent, type PortalContent, type PhotoEdit } from "./lib/portal-content";
import "./portal-editor.css";
import { useLanguage } from "./language-provider";

type Item = { key: string; kind: string; label: string; original: string };
type Revision = { version: number; content: unknown; created_at: string };
type Context = { content: PortalContent; editing: boolean; preview: boolean };
const ContentContext = createContext<Context>({ content: emptyContent(), editing: false, preview: false });

export const usePortalContent = () => useContext(ContentContext);
export function VisibleSectionLink({ sectionKey, children, ...props }: React.ComponentPropsWithoutRef<"a"> & { sectionKey: string }) {
  const { content, editing } = useContext(ContentContext);
  return content.hidden[sectionKey] && !editing ? null : <a {...props}>{children}</a>;
}

export function EditableText({ contentKey, label, children, as: Tag = "span", accentLast = false, accentPrefix = "", ...props }: HTMLAttributes<HTMLElement> & {
  contentKey: string; label?: string; children: string; as?: "span" | "p" | "h1" | "h2" | "h3" | "em" | "b" | "small" | "strong"; accentLast?: boolean; accentPrefix?: string;
}) {
  const { content, editing } = useContext(ContentContext);
  const { t } = useLanguage();
  const original = content.texts[contentKey] ?? children;
  const text = editing ? original : t(original);
  const lines = text.split("\n");
  return <Tag {...props} data-portal-key={contentKey} data-portal-kind="text" data-portal-label={label || contentKey} data-portal-default={children}>
    {accentLast ? lines.map((line, i) => <Fragment key={i}>{i > 0 && <br />}{i === lines.length - 1 ? <>{accentPrefix && line.startsWith(accentPrefix) ? <>{accentPrefix}<em>{line.slice(accentPrefix.length)}</em></> : <em>{line}</em>}</> : line}</Fragment>) : text}
  </Tag>;
}
export function EditablePhoto({ contentKey, label, src, alt, style, ...props }: Omit<ImageProps, "src" | "alt"> & {
  contentKey: string; label: string; src: string; alt: string;
}) {
  const { content } = useContext(ContentContext);
  const photo = content.photos[contentKey];
  const size = photo?.size;
  return <Image {...props} src={photo?.src || src} alt={photo?.alt ?? alt}
    unoptimized={!!photo?.src || props.unoptimized}
    data-portal-key={contentKey} data-portal-kind="photo" data-portal-label={label} data-portal-default={src}
    style={{ ...style, ...(photo?.fit ? { objectFit: photo.fit } : {}),
      ...(photo?.x !== undefined || photo?.y !== undefined ? { objectPosition: String(photo.x ?? 50) + "% " + String(photo.y ?? 50) + "%" } : {}),
      ...(size !== undefined ? { width: String(size) + "%", height: String(size) + "%", left: String((100 - size) / 2) + "%", top: String((100 - size) / 2) + "%" } : {}) }} />;
}
export function EditableSection({ contentKey, label, as: Tag = "section", children, style, ...props }: HTMLAttributes<HTMLElement> & {
  contentKey: string; label: string; as?: "section" | "div" | "footer"; children: ReactNode;
}) {
  const { content, editing, preview } = useContext(ContentContext);
  const hidden = content.hidden[contentKey] === true;
  return <Tag {...props} data-portal-key={contentKey} data-portal-kind="section" data-portal-label={label}
    data-portal-hidden={hidden ? "true" : undefined}
    style={{ ...style, ...(hidden ? editing && !preview ? { opacity: 0.45, outline: "2px dashed #ee7849" } : { display: "none" } : {}) }}>
    {children}
  </Tag>;
}

export default function PortalEditorProvider({ children }: { children: ReactNode }) {
  const path = usePathname();
  const [published, setPublished] = useState(emptyContent);
  const [draft, setDraft] = useState(emptyContent);
  const [savedDraft, setSavedDraft] = useState(emptyContent);
  const [publishedVersion, setPublishedVersion] = useState(0);
  const [draftVersion, setDraftVersion] = useState(0);
  const [isHead, setIsHead] = useState(false);
  const [ready, setReady] = useState(false);
  const [editing, setEditing] = useState(false);
  const [preview, setPreview] = useState(false);
  const [items, setItems] = useState<Item[]>([]);
  const [selected, setSelected] = useState("");
  const [revisions, setRevisions] = useState<Revision[]>([]);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const editingRef = useRef(false);
  useEffect(() => { editingRef.current = editing; }, [editing]);
  const dirty = JSON.stringify(draft) !== JSON.stringify(savedDraft);
  const liveDifferent = JSON.stringify(draft) !== JSON.stringify(published);
  const current = items.find((item) => item.key === selected);

  const load = useCallback(async () => {
    const { data: live, error: liveError } = await supabase.from("portal_content").select("content,version").eq("id", "site").single();
    const { data: auth } = await supabase.auth.getUser();
    if (!editingRef.current && live) {
      setPublished(normalizeContent(live.content));
      setPublishedVersion(live.version);
    }
    if (!auth.user) { setIsHead(false); setEditing(false); setReady(!liveError); return; }
    const { data: profile } = await supabase.from("profiles").select("email,role").eq("id", auth.user.id).single();
    const head = profile?.role === "coach" && profile.email?.trim().toLowerCase() === "jt@yointcounty.com";
    setIsHead(head);
    if (!head) { setEditing(false); setReady(!liveError); return; }
    const { data: saved, error } = await supabase.from("portal_content_drafts").select("content,version").eq("id", "site").single();
    if (!editingRef.current && saved) {
      const document = normalizeContent(saved.content);
      setDraft(document); setSavedDraft(document); setDraftVersion(saved.version);
    }
    setReady(!error && !liveError);
    if (error || liveError) setMessage("Content could not load. Refresh before editing; the original portal is still available.");
  }, []);

  useEffect(() => {
    const { data: listener } = supabase.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_OUT") { setIsHead(false); setEditing(false); }
      else window.setTimeout(() => { void load(); }, 0);
    });
    return () => listener.subscription.unsubscribe();
  }, [load]);
  useEffect(() => { const timer = window.setTimeout(() => { if (!editingRef.current) void load(); }, 0); return () => window.clearTimeout(timer); }, [path, load]);
  useEffect(() => {
    if (!editing) return;
    const timer = window.setTimeout(() => {
    const nodes = document.querySelectorAll<HTMLElement>("[data-portal-key]");
    const seen = new Map<string, Item>();
    nodes.forEach((node) => {
      const key = node.dataset.portalKey;
      if (key && !seen.has(key)) seen.set(key, { key, kind: node.dataset.portalKind || "text", label: node.dataset.portalLabel || key, original: node.dataset.portalDefault || "" });
    });
    const next = [...seen.values()];
    setItems(next); setSelected((key) => next.some((item) => item.key === key) ? key : next[0]?.key || "");
    }, 0);
    void supabase.from("portal_content_history").select("version,content,created_at").order("version", { ascending: false }).limit(30).then(({ data }) => setRevisions((data || []) as Revision[]));
    return () => window.clearTimeout(timer);
  }, [editing, path]);
  useEffect(() => {
    if (!editing || preview) return;
    const choose = (event: MouseEvent) => {
      if (!(event.target instanceof Element) || event.target.closest("[data-portal-editor-ui]")) return;
      const target = event.target.closest<HTMLElement>("[data-portal-key]");
      if (!target) return;
      event.preventDefault(); event.stopPropagation(); setSelected(target.dataset.portalKey || "");
    };
    document.addEventListener("click", choose, true);
    return () => document.removeEventListener("click", choose, true);
  }, [editing, preview]);
  useEffect(() => {
    if (!dirty || !editing) return;
    const prevent = (event: BeforeUnloadEvent) => { event.preventDefault(); };
    window.addEventListener("beforeunload", prevent);
    return () => window.removeEventListener("beforeunload", prevent);
  }, [dirty, editing]);

  function changePhoto(patch: Partial<PhotoEdit>) {
    if (!current || busy) return;
    setDraft((doc) => ({ ...doc, photos: { ...doc.photos, [current.key]: { ...doc.photos[current.key], ...patch } } }));
  }
  async function saveDraft() {
    const content = normalizeContent(draft);
    const { data, error } = await supabase.rpc("save_portal_content_draft", { new_content: content, expected_version: draftVersion }).single<{ version: number }>();
    if (error || !data) throw new Error(error?.message || "Draft was not saved.");
    setDraftVersion(data.version); setSavedDraft(content);
    return data.version;
  }
  async function save(publish: boolean) {
    setBusy(true); setMessage("");
    try {
      const version = dirty ? await saveDraft() : draftVersion;
      if (publish) {
        const { data, error } = await supabase.rpc("publish_portal_content", { expected_draft_version: version, expected_published_version: publishedVersion }).single<{ version: number }>();
        if (error || !data) throw new Error(error?.message || "Not published.");
        setPublished(normalizeContent(draft)); setPublishedVersion(data.version);
        const { data: history } = await supabase.from("portal_content_history").select("version,content,created_at").order("version", { ascending: false }).limit(30);
        setRevisions((history || []) as Revision[]);
        setMessage("Published. Everyone now sees these edits.");
      } else setMessage("Draft saved privately. Publish when ready.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Save failed. Your edits are still here.");
    } finally { setBusy(false); }
  }
  async function upload(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]; event.target.value = "";
    const key = current?.key;
    if (!file || !key) return;
    if (!["image/jpeg", "image/png", "image/webp", "image/gif"].includes(file.type) || file.size > 10 * 1024 * 1024) {
      setMessage("Choose a JPG, PNG, WebP, or GIF photo under 10 MB."); return;
    }
    setBusy(true); setMessage("Uploading photo…");
    try {
      const extension = ({ "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif" } as Record<string, string>)[file.type];
      const name = crypto.randomUUID() + "." + extension;
      const { error } = await supabase.storage.from("portal-assets").upload(name, file, { contentType: file.type, upsert: false });
      if (error) throw error;
      const { data } = supabase.storage.from("portal-assets").getPublicUrl(name);
      setDraft((doc) => ({ ...doc, photos: { ...doc.photos, [key]: { ...doc.photos[key], src: data.publicUrl } } }));
      setMessage("Photo added to your draft. Publish to show it publicly.");
    } catch (error) { setMessage(error instanceof Error ? error.message : "Upload failed."); }
    finally { setBusy(false); }
  }
  function closeEditor() {
    if (busy) return;
    if (dirty && !window.confirm("Leave without saving these draft changes?")) return;
    setDraft(savedDraft); setEditing(false); setPreview(false); setMessage("");
  }
  function resetCurrent() {
    if (!current) return;
    setDraft((doc) => {
      const next = structuredClone(doc);
      const group = current.kind === "photo" ? next.photos : current.kind === "section" ? next.hidden : next.texts;
      delete group[current.key]; return next;
    });
  }

  return <ContentContext.Provider value={{ content: editing ? draft : published, editing, preview }}>
    {editing && !preview && <style>{"[data-portal-key]{cursor:crosshair!important}[data-portal-key]:hover{outline:2px dashed #ed713e;outline-offset:3px}"}</style>}
    {children}
    {isHead && !editing && <div className="portal-edit-launch" data-portal-editor-ui>
      <button type="button" onClick={() => { if (ready) { setEditing(true); setMessage(""); } else void load(); }}>
        {ready ? "✎ Edit portal" : "Reload editor"}
      </button>
    </div>}
    {isHead && editing && preview && <div className="portal-edit-launch" data-portal-editor-ui><button type="button" onClick={() => setPreview(false)}>Back to editing</button> <button type="button" disabled={busy || !liveDifferent} onClick={() => void save(true)}>Publish changes</button> <button type="button" disabled={busy} onClick={closeEditor}>Exit preview</button></div>}
    {isHead && editing && !preview && <aside className="portal-editor-panel" data-portal-editor-ui aria-label="Head coach portal editor">
      <header><div><small>JT · HEAD COACH ONLY</small><h2>Portal editor</h2></div><button type="button" onClick={closeEditor} disabled={busy} aria-label="Close editor">×</button></header>
      <p className="portal-editor-help">Click text, a photo, or a section on this page. Drafts stay private until you publish. Client names, progress, logins, and session records are protected.</p>
      <nav className="portal-editor-pages" aria-label="Editable pages">
        <Link href="/">Home</Link><Link href="/auth/login">Sign in</Link><Link href="/auth/signup">Activation</Link><Link href="/coach">Coach</Link>
      </nav>
      <label>Choose what to edit<select value={selected} onChange={(e) => setSelected(e.target.value)} disabled={busy}>
        {items.map((item) => <option key={item.key} value={item.key}>{item.kind === "section" ? "Section · " : item.kind === "photo" ? "Photo · " : "Text · "}{item.label}</option>)}
      </select></label>
      {!items.length && <p>This page contains private records or controls, not editable website content. Choose Home or Sign in above.</p>}
      {current?.kind === "text" && <label>Text<textarea rows={6} maxLength={10000} disabled={busy} value={draft.texts[current.key] ?? current.original}
        onChange={(e) => setDraft((doc) => ({ ...doc, texts: { ...doc.texts, [current.key]: e.target.value } }))} /></label>}
      {current?.kind === "section" && <label className="portal-editor-checkbox"><input type="checkbox" disabled={busy} checked={!draft.hidden[current.key]}
        onChange={(e) => setDraft((doc) => ({ ...doc, hidden: { ...doc.hidden, [current.key]: !e.target.checked } }))} />Show this section</label>}
      {current?.kind === "photo" && <div>
        <p className="portal-editor-help">Uploads become public website images when published. Do not upload private client records here.</p>
        {/* Only local approved photos or this project's marketing bucket pass normalization. */}
        <img className="portal-editor-photo-preview" src={draft.photos[current.key]?.src || current.original} alt="Selected website photo" />
        <label>Replace photo<input type="file" accept="image/jpeg,image/png,image/webp,image/gif" onChange={upload} disabled={busy} /></label>
        <label>Photo description<input maxLength={500} value={draft.photos[current.key]?.alt || ""} placeholder="Describe the photo for accessibility" disabled={busy} onChange={(e) => changePhoto({ alt: e.target.value })} /></label>
        <label>Photo size · {draft.photos[current.key]?.size ?? 100}%<input type="range" min="25" max="150" value={draft.photos[current.key]?.size ?? 100} disabled={busy} onChange={(e) => changePhoto({ size: Number(e.target.value) })} /></label>
        <label>Fit<select value={draft.photos[current.key]?.fit || ""} disabled={busy} onChange={(e) => changePhoto({ fit: e.target.value === "contain" ? "contain" : e.target.value === "cover" ? "cover" : undefined })}>
          <option value="">Original</option><option value="contain">Show full photo</option><option value="cover">Fill frame</option>
        </select></label>
        {(["x", "y"] as const).map((axis) => <label key={axis}>{axis === "x" ? "Horizontal" : "Vertical"} position<input type="range" min="0" max="100" value={draft.photos[current.key]?.[axis] ?? 50} disabled={busy} onChange={(e) => changePhoto({ [axis]: Number(e.target.value) })} /></label>)}
      </div>}
      {current && <button className="portal-editor-secondary" type="button" disabled={busy} onClick={resetCurrent}>Reset this item to original</button>}
      <details><summary>Restore a previous published version</summary>
        <select aria-label="Previous published version" defaultValue="" disabled={busy} onChange={(event) => {
          const revision = revisions.find((r) => String(r.version) === event.target.value);
          if (revision) { setDraft(normalizeContent(revision.content)); setMessage("Previous version loaded into your draft. Publish to restore it."); }
          event.target.value = "";
        }}><option value="">Choose a version…</option>{revisions.map((r) => <option key={r.version} value={r.version}>Version {r.version} · {new Date(r.created_at).toLocaleString()}</option>)}</select>
        <button type="button" className="portal-editor-secondary" disabled={busy} onClick={() => { setDraft(published); setMessage("Live content loaded into draft."); }}>Load current live content</button>
      </details>
      <div className="portal-editor-status" role="status" aria-live="polite">{message || (dirty ? "Unsaved draft changes" : "Draft saved")}</div>
      <div className="portal-editor-actions">
        <button type="button" className="portal-editor-secondary" disabled={busy} aria-pressed={preview} onClick={() => setPreview(!preview)}>{preview ? "Back to editing" : "Preview draft"}</button>
        <button type="button" disabled={busy || !dirty} onClick={() => void save(false)}>Save draft</button>
        <button type="button" className="portal-editor-publish" disabled={busy || !liveDifferent} onClick={() => void save(true)}>{busy ? "Working…" : "Publish changes"}</button>
      </div>
    </aside>}
  </ContentContext.Provider>;
}
