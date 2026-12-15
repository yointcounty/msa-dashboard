"use client";

import { useEffect, useState } from "react";
import { supabase } from "./lib/supabase";
import "./session-credits.css";

type CreditRevision = {
  id: string;
  version: number;
  status: "verified" | "needs_review";
  available: number | null;
  reserved: number | null;
  parent_note: string;
  reviewed_at: string;
};
type SyncStatus = { checked_at: string; state: string; message: string };
type SyncReview = { source_key: string; reason: string };
const reviewedDate = (value: string) => new Date(value).toLocaleDateString("en-US", {
  month: "short", day: "numeric", year: "numeric", timeZone: "America/New_York",
});

export default function SessionCredits({ skaterId, coaching = false }: { skaterId: string; coaching?: boolean }) {
  const [revision, setRevision] = useState<CreditRevision | null>(null);
  const [history, setHistory] = useState<CreditRevision[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [refresh, setRefresh] = useState(0);
  const [headCoach, setHeadCoach] = useState(false);
  const [privateReason, setPrivateReason] = useState("");
  const [status, setStatus] = useState("needs_review");
  const [available, setAvailable] = useState("");
  const [reserved, setReserved] = useState("");
  const [note, setNote] = useState("");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [syncStatus, setSyncStatus] = useState<SyncStatus | null>(null);
  const [syncReviews, setSyncReviews] = useState<SyncReview[]>([]);
  const [editing, setEditing] = useState(false);
  const [editingVersion, setEditingVersion] = useState(0);
  const [syncDelayed, setSyncDelayed] = useState(false);

  useEffect(() => {
    let active = true;
    let checking = false;
    async function check() {
      if (checking || document.visibilityState === "hidden") return;
      checking = true;
      try {
        const { data } = await supabase.from("session_credit_sync_status").select("checked_at,state,message").eq("skater_id", skaterId).maybeSingle();
        if (!active) return;
        setSyncStatus(data);
        setSyncDelayed(!!data && Date.now() - Date.parse(data.checked_at) > 30 * 60_000);
        if (headCoach) {
          const result = await supabase.from("session_credit_sync_reviews").select("source_key,reason").eq("skater_id", skaterId).order("last_seen_at", { ascending: false }).limit(20);
          if (active) setSyncReviews(result.data || []);
        }
        if (!editing) {
          const result = await supabase.from("session_credit_revisions").select("id,version,status,available,reserved,parent_note,reviewed_at").eq("skater_id", skaterId).order("version", { ascending: false }).limit(15);
          if (active && !result.error) { setRevision(result.data?.[0] || null); setHistory(result.data || []); }
        }
      } finally { checking = false; }
    }
    void check().catch(() => {});
    const timer = window.setInterval(() => { void check().catch(() => {}); }, 60_000);
    const focus = () => { void check().catch(() => {}); };
    window.addEventListener("focus", focus);
    document.addEventListener("visibilitychange", focus);
    return () => { active = false; window.clearInterval(timer); window.removeEventListener("focus", focus); document.removeEventListener("visibilitychange", focus); };
  }, [skaterId, headCoach, editing, refresh]);

  useEffect(() => {
    let active = true;
    async function load() {
      const result = await supabase.from("session_credit_revisions")
        .select("id,version,status,available,reserved,parent_note,reviewed_at")
        .eq("skater_id", skaterId).order("version", { ascending: false }).limit(15);
      if (!active) return;
      if (result.error) {
        setError("Credits could not be loaded. Your other portal information is unchanged.");
        setLoading(false);
        return;
      }
      const rows = (result.data || []) as CreditRevision[];
      const latest = rows[0] || null;
      setRevision(latest); setHistory(rows); setError(""); setLoading(false);
      setStatus(latest?.status || "needs_review");
      setAvailable(latest?.available === null || !latest ? "" : String(latest.available));
      setReserved(latest?.reserved === null || !latest ? "" : String(latest.reserved));
      setNote(latest?.parent_note || ""); setReason("");
      if (coaching) {
        const { data: auth } = await supabase.auth.getUser();
        if (!active || !auth.user) return;
        const { data: profile } = await supabase.from("profiles").select("role,email").eq("id", auth.user.id).maybeSingle();
        if (!active) return;
        const isHead = profile?.role === "coach" && profile.email?.trim().toLowerCase() === "jt@yointcounty.com";
        setHeadCoach(isHead);
        if (isHead && latest) {
          const { data } = await supabase.from("session_credit_reconciliation").select("reason").eq("revision_id", latest.id).maybeSingle();
          if (active) setPrivateReason(data?.reason || "");
        }
      }
    }
    void load().catch(() => {
      if (active) { setError("Credits could not be loaded. Please try again."); setLoading(false); }
    });
    return () => { active = false; };
  }, [skaterId, coaching, refresh]);

  async function save() {
    if (busy || !headCoach) return;
    const availableValue = Number(available);
    const reservedValue = Number(reserved);
    if (status === "verified" && ([available, reserved].some((value) => !value.trim()) ||
        ![availableValue, reservedValue].every((value) => Number.isInteger(value) && value >= 0 && value <= 10000))) {
      setMessage("Enter whole, non-negative credits for both balances."); return;
    }
    if (reason.trim().length < 3) { setMessage("Add a reason so this update is recorded in history."); return; }
    setBusy(true); setMessage("");
    try {
      const { error } = await supabase.rpc("record_session_credit_balance", {
        p_skater_id: skaterId, p_expected_version: editingVersion,
        p_status: status, p_available: status === "verified" ? availableValue : null,
        p_reserved: status === "verified" ? reservedValue : null,
        p_parent_note: note, p_reason: reason.trim(),
      });
      if (error) { setMessage(error.message); return; }
      setMessage("Credits saved. The family sees this balance on their next refresh.");
      setRefresh((value) => value + 1);
    } catch { setMessage("Credits were not saved. Please retry."); }
    finally { setBusy(false); }
  }

  return (
    <section className={`dash-card session-credit-card${coaching ? " session-credit-coach" : ""}`} aria-label="Session credits">
      <small>YOUR SESSION CREDITS</small>
      <h2>Session credits</h2>
      {loading ? <p role="status">Checking credits…</p> : error ? <div role="alert"><p>{error}</p><button type="button" onClick={() => setRefresh((value) => value + 1)}>Retry credits</button></div> : <>
        {revision?.status === "verified" ? <div className="credit-metrics">
          <div><b>{revision.available}</b><span>available to book</span></div>
          <div><b>{revision.reserved}</b><span>already reserved</span></div>
        </div> : <p className="credit-review">Balance needs coach review</p>}
        <p>{revision?.parent_note || "Your coach will confirm your purchased session credits here."}</p>
        <p className="credit-asof">{syncStatus ? `Square checks every 15 minutes · Last checked ${new Date(syncStatus.checked_at).toLocaleString("en-US", { timeZone: "America/New_York", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })} ET` : "Coach-reviewed balance. Automatic Square updates are not enabled for this skater."}</p>
        {syncStatus && <p className="credit-policy">{syncDelayed ? "Square updates are delayed. Your last saved balance is shown; contact your coach before relying on it." : syncStatus.message}</p>}
        <p className="credit-policy">Canceled sessions do not use credits. Reserved sessions are not deducted again when completed.</p>
        {coaching && privateReason && <details className="credit-reconciliation"><summary>Head coach reconciliation notes</summary><p>{privateReason}</p></details>}
        {coaching && headCoach && syncReviews.length > 0 && <details className="credit-history"><summary>Square items needing review ({syncReviews.length})</summary><div>{syncReviews.map((item) => <p key={item.source_key}>{item.reason}</p>)}</div></details>}
        {coaching && headCoach && <details className="credit-editor" onToggle={(event) => {
          const open = event.currentTarget.open;
          setEditing(open);
          if (open) {
            setEditingVersion(revision?.version || 0);
            setStatus(revision?.status || "needs_review");
            setAvailable(revision?.available == null ? "" : String(revision.available));
            setReserved(revision?.reserved == null ? "" : String(revision.reserved));
            setNote(revision?.parent_note || ""); setReason("");
          }
        }}><summary>Update credit balance</summary>
          <p>Confirm purchases and appointments in Square first. Weekly schedule templates do not automatically spend credits. A manual correction pauses automatic balance changes to protect your adjustment.</p>
          <div className="credit-fields">
            <label>Status<select value={status} disabled={busy} onChange={(event) => setStatus(event.target.value)}><option value="needs_review">Needs review</option><option value="verified">Verified</option></select></label>
            <label>Available to book<input type="number" min="0" max="10000" step="1" value={available} disabled={busy || status !== "verified"} onChange={(event) => setAvailable(event.target.value)} /></label>
            <label>Already reserved<input type="number" min="0" max="10000" step="1" value={reserved} disabled={busy || status !== "verified"} onChange={(event) => setReserved(event.target.value)} /></label>
          </div>
          <label>Family note<textarea maxLength={1500} value={note} disabled={busy} onChange={(event) => setNote(event.target.value)} /></label>
          <label>Reason for update · head coach only<textarea maxLength={5000} value={reason} disabled={busy} onChange={(event) => setReason(event.target.value)} placeholder="Purchase, reservation, cancellation, or correction" /></label>
          <button type="button" disabled={busy} onClick={() => void save()}>{busy ? "Saving…" : "Save credit balance"}</button>
          {message && <p role="status">{message}</p>}
        </details>}
        {coaching && history.length > 0 && <details className="credit-history"><summary>Credit balance history</summary><div>{history.map((item) => <p key={item.id}><b>{reviewedDate(item.reviewed_at)}</b> · {item.status === "verified" ? `${item.available} available / ${item.reserved} reserved` : "Needs review"}<br />{item.parent_note}</p>)}</div></details>}
      </>}
    </section>
  );
}

