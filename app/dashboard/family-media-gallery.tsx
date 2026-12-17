"use client";

import { useEffect, useRef, useState } from "react";
import { Expand, X } from "lucide-react";
import { useLanguage } from "../language-provider";

type Media = { id: string; kind: "photo" | "video"; url: string; caption: string | null; created_at: string };
export default function FamilyMediaGallery({ items }: { items: Media[] }) {
  const { t, locale } = useLanguage();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [failedId, setFailedId] = useState<string | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const selected = items.find((item) => item.id === selectedId);
  useEffect(() => {
    const node = dialog.current;
    if (selected && node && !node.open) node.showModal();
    if (!selected && node?.open) node.close();
  }, [selected]);
  const close = () => { dialog.current?.close(); setSelectedId(null); };
  return <>
    <div className="media-gallery">{items.map((item) => <figure key={item.id}>
      {item.kind === "video" ? <video src={item.url} controls playsInline preload="metadata" /> : <button className="media-photo-open" type="button" onClick={() => { setSelectedId(item.id); setFailedId(null); }} aria-label={`${t("Open photo")}: ${item.caption || t("MSA session")}`}><img src={item.url} alt={item.caption || t("MSA session photo")} loading="lazy" /></button>}
      <figcaption><b title={item.caption || undefined}>{item.caption || t("MSA session")}</b><small>{new Date(item.created_at).toLocaleDateString(locale)}</small>
        <button type="button" className="media-expand-button" onClick={(event) => { event.currentTarget.closest("figure")?.querySelector("video")?.pause(); setSelectedId(item.id); setFailedId(null); }}><Expand size={14} aria-hidden="true" />{t("View full size")}</button>
      </figcaption>
    </figure>)}</div>
    <dialog ref={dialog} className="family-media-dialog" aria-labelledby="family-media-title" onClose={() => setSelectedId(null)} onClick={(event) => { if (event.target === event.currentTarget) close(); }}>
      {selected && <div className="family-media-dialog-content">
        <header><h2 id="family-media-title">{selected.caption || t("MSA session")}</h2><button type="button" onClick={close} aria-label={t("Close media viewer")}><X size={22} /></button></header>
        {failedId === selected.id ? <p role="alert">{t("This file could not load. Close this window and refresh the portal to try again.")}</p> : selected.kind === "video" ? <video key={selected.id} src={selected.url} controls playsInline preload="metadata" onError={() => setFailedId(selected.id)} /> : <img src={selected.url} alt={selected.caption || t("MSA session photo")} onError={() => setFailedId(selected.id)} />}
        <p>{new Date(selected.created_at).toLocaleDateString(locale)}</p>
      </div>}
    </dialog>
  </>;
}
