"use client";
import { T, useLanguage } from "./language-provider";

import { useEffect, useState } from "react";
import { supabase } from "./lib/supabase";
import { activityDate, creditActivityPeriod, visibleCreditActivity, type CreditActivity } from "./lib/credit-activity";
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
const reviewedDate = (value: string, locale = "en-US") => new Date(value).toLocaleDateString(locale, {
  month: "short", day: "numeric", year: "numeric", timeZone: "America/New_York",
});

export default function SessionCredits({ skaterId, coaching = false }: { skaterId: string; coaching?: boolean }) {
  const { t, locale } = useLanguage();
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
  const [activity, setActivity] = useState<CreditActivity[]>([]);
  const [activityLoading, setActivityLoading] = useState(true);
  const [activityError, setActivityError] = useState(false);
  const [activityPeriod, setActivityPeriod] = useState(() => creditActivityPeriod(new Date()));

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
        setSyncDelayed(!!data && Date.now() - Date.parse(data.checked_at) > 36 * 60 * 60_000);
        const activityResult = await supabase.from("session_credit_activity")
          .select("booking_id,session_date,starts_at,state,credits,source,description,verified_at")
          .eq("skater_id", skaterId).gte("session_date", creditActivityPeriod(new Date()).monthStart)
          .lte("session_date", creditActivityPeriod(new Date()).through).order("session_date", { ascending: false });
        if (!active) return;
        setActivityPeriod(creditActivityPeriod(new Date()));
        setActivityError(!!activityResult.error); setActivityLoading(false);
        if (!activityResult.error) setActivity(activityResult.data || []);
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
      setEditingVersion(latest?.version || 0);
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
      const { data: saved, error } = await supabase.rpc("record_session_credit_balance", {
        p_skater_id: skaterId, p_expected_version: editingVersion,
        p_status: status, p_available: status === "verified" ? availableValue : null,
        p_reserved: status === "verified" ? reservedValue : null,
        p_parent_note: note, p_reason: reason.trim(),
      });
      if (error) { setMessage(error.message); return; }
      if (typeof saved?.version === "number") setEditingVersion(saved.version);
      setMessage("Credits saved. The family sees this balance on their next refresh.");
      setRefresh((value) => value + 1);
    } catch { setMessage("Credits were not saved. Please retry."); }
    finally { setBusy(false); }
  }

  const activityLists = visibleCreditActivity(activity, activityPeriod);
  return (
    <section className={`dash-card session-credit-card${coaching ? " session-credit-coach" : ""}`} aria-label="Session credits">
      <small> <T>{"YOUR SESSION CREDITS"}</T> </small>
      <h2> <T>{"Session credits"}</T> </h2>
      {loading ? <p role="status"> <T>{"Checking credits…"}</T> </p> : error ? <div role="alert"><p>{t(error)}</p><button type="button" onClick={() => setRefresh((value) => value + 1)}> <T>{"Retry credits"}</T> </button></div> : <>
        {revision?.status === "verified" ? <div className="credit-metrics">
          <div><b>{revision.available}</b><span> <T>{"available to book"}</T> </span></div>
          <div><b>{revision.reserved}</b><span> <T>{"already reserved"}</T> </span></div>
        </div> : <p className="credit-review"> <T>{"Balance needs coach review"}</T> </p>}
        <p>{revision?.parent_note || t("Your coach will confirm your purchased session credits here.")}</p>
        <p className="credit-asof">{syncStatus ? `${t("Square checks once daily · Last checked")} ${new Date(syncStatus.checked_at).toLocaleString(locale, { timeZone: "America/New_York", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })} ET` : t("Coach-reviewed balance. Automatic Square updates are not enabled for this skater.")}</p>
        {syncStatus && <p className="credit-policy">{syncDelayed ? t("Square updates are delayed. Your last saved balance is shown; contact your coach before relying on it.") : t(syncStatus.message)}</p>}
        <p className="credit-policy"> <T>{"Canceled sessions do not use credits. Reserved sessions are not deducted again when completed."}</T> </p>
        {activityLoading ? <p role="status"> <T>{"Loading session dates…"}</T> </p> : activityError ? <p role="alert"> <T>{"Session dates could not be loaded. Your saved balance is unchanged."}</T> <button type="button" onClick={() => setRefresh((value) => value + 1)}> <T>{"Retry session dates"}</T> </button></p> : <>
          <details className="credit-history" open>
            <summary> <T>{"Credits used this month"}</T> {activityLists.used.length > 0 ? ` · ${activityLists.used.reduce((sum, row) => sum + row.credits, 0)} ${t("Verified").toLowerCase()}` : ""}</summary>
            <div>{activityLists.used.length > 0 ? activityLists.used.map((row) => <p key={row.booking_id}>
              <b>{activityDate(row, locale)}</b><br />{row.credits} {t(row.credits === 1 ? "credit" : "credits")} <T>{"used ·"}</T> {row.description}
              {row.source === "coach_review" && <><br /><small> <T>{"Coach-confirmed"}</T> {reviewedDate(row.verified_at, locale)}</small></>}
            </p>) : <p> <T>{"No verified credit-use records for this month."}</T> </p>}</div>
          </details>
          <details className="credit-history" open>
            <summary> <T>{"Reserved dates · next 3 months"}</T> </summary>
            <div>{activityLists.reserved.length > 0 ? activityLists.reserved.map((row) => <p key={row.booking_id}>
              <b>{activityDate(row, locale)}</b><br />{row.credits} {t(row.credits === 1 ? "credit" : "credits")} <T>{"reserved ·"}</T> {row.description}
              {row.source === "coach_review" && <><br /><small> <T>{"Coach-confirmed"}</T> {reviewedDate(row.verified_at, locale)}</small></>}
            </p>) : <p> <T>{"No confirmed reserved dates on record in the next three months."}</T> </p>}</div>
          </details>
          <p className="credit-policy"> <T>{"Verified records only. Canceled sessions are excluded. Coach-confirmed recurring dates are saved snapshots; later changes need coach review because Square does not send recurring appointments."}</T> </p>
        </>}
        {coaching && privateReason && <details className="credit-reconciliation"><summary> <T>{"Head coach reconciliation notes"}</T> </summary><p>{privateReason}</p></details>}
        {coaching && headCoach && syncReviews.length > 0 && <details className="credit-history"><summary> <T>{"Square items needing review ("}</T> {syncReviews.length})</summary><div>{syncReviews.map((item) => <p key={item.source_key}>{item.reason}</p>)}</div></details>}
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
        }}><summary> <T>{"Update credit balance"}</T> </summary>
          <p> <T>{"Confirm purchases and appointments in Square first. Weekly schedule templates do not automatically spend credits. A manual correction pauses automatic balance changes to protect your adjustment."}</T> </p>
          <div className="credit-fields">
            <label> <T>{"Status"}</T> <select value={status} disabled={busy} onChange={(event) => setStatus(event.target.value)}><option value="needs_review"> <T>{"Needs review"}</T> </option><option value="verified"> <T>{"Verified"}</T> </option></select></label>
            <label> <T>{"Available to book"}</T> <input type="number" min="0" max="10000" step="1" value={available} disabled={busy || status !== "verified"} onChange={(event) => setAvailable(event.target.value)} /></label>
            <label> <T>{"Already reserved"}</T> <input type="number" min="0" max="10000" step="1" value={reserved} disabled={busy || status !== "verified"} onChange={(event) => setReserved(event.target.value)} /></label>
          </div>
          <label> <T>{"Family note"}</T> <textarea maxLength={1500} value={note} disabled={busy} onChange={(event) => setNote(event.target.value)} /></label>
          <label> <T>{"Reason for update · head coach only"}</T> <textarea maxLength={5000} value={reason} disabled={busy} onChange={(event) => setReason(event.target.value)} placeholder="Purchase, reservation, cancellation, or correction" /></label>
          <button type="button" disabled={busy} onClick={() => void save()}>{t(busy ? "Saving…" : "Save credit balance")}</button>
          {message && <p role="status">{t(message)}</p>}
        </details>}
        {coaching && history.length > 0 && <details className="credit-history"><summary> <T>{"Credit balance history"}</T> </summary><div>{history.map((item) => <p key={item.id}><b>{reviewedDate(item.reviewed_at, locale)}</b> · {item.status === "verified" ? `${item.available} ${t("available to book")} / ${item.reserved} ${t("already reserved")}` : t("Needs review")}<br />{item.parent_note}</p>)}</div></details>}
      </>}
    </section>
  );
}

