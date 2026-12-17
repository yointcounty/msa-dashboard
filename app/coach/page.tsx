"use client";
import { T, useLanguage } from "../language-provider";
import Link from "next/link";
import { EditableText } from "../portal-editor";
import SessionCredits from "../session-credits";
import { ChangeEvent, useCallback, useEffect, useRef, useState } from "react";
import FamilyFinder from "./family-finder";
import ConfirmedNextLesson, { type ConfirmedLesson } from "../confirmed-next-lesson";
import { scheduleChanged } from "../lib/coach-workspace";
import { filterSkills, type SkillFilter } from "../lib/skill-filters";
import {
  BellRing,
  CalendarDays,
  CheckCircle2,
  ClipboardCheck,
  ArrowLeft,
  ImagePlus,
  LogOut,
  Save,
  Trash2,
  UserRoundPlus,
  Users,
} from "lucide-react";
import { supabase } from "../lib/supabase";
import "./coach.css";

type Skater = {
  id: string;
  name: string;
  parent_user_id: string;
  profiles: { parent_name: string | null; email: string } | null;
};
type Family = {
  id: string;
  parent_name: string | null;
  email: string;
  skater: Skater | null;
};
type CoachProfile = {
  id: string;
  parent_name: string | null;
  email: string;
};
type Progress = {
  trick_id: string;
  status: string;
  progress: number;
  coach_note: string;
  tricks: { name: string; sort_order: number } | null;
};
type NextSession = ConfirmedLesson & {
  skater_id: string;
  session_date: string | null;
  weekly_day: number | null;
  start_time: string;
  location: string;
  title: string;
};
type AddonSession = {
  id: string;
  skater_id: string;
  session_date: string | null;
  weekly_day: number | null;
  start_time: string;
  location: string;
  title: string;
  status: string;
};
type CoachMedia = {
  id: string;
  storage_path: string;
  kind: "photo" | "video";
  caption: string | null;
  created_at: string;
  url: string;
};
const weekDays = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];

export default function CoachPortal() {
  const { t, locale } = useLanguage();
  const [authorized, setAuthorized] = useState<boolean | null>(null);
  const [activate, setActivate] = useState(false);
  const [coachEmail, setCoachEmail] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [savingAll, setSavingAll] = useState(false);
  const [mediaBusy, setMediaBusy] = useState(false);
  const [mediaItems, setMediaItems] = useState<CoachMedia[]>([]);
  const [coachId, setCoachId] = useState("");
  const [skaters, setSkaters] = useState<Skater[]>([]);
  const [families, setFamilies] = useState<Family[]>([]);
  const [selectedFamilyId, setSelectedFamilyId] = useState("");
  const [coachTeam, setCoachTeam] = useState<CoachProfile[]>([]);
  const [coachProfile, setCoachProfile] = useState<CoachProfile | null>(null);
  const [familyDrafts, setFamilyDrafts] = useState<Record<string, string>>({});
  const [selected, setSelected] = useState("");
  const [progress, setProgress] = useState<Progress[]>([]);
  const [dirtySkills, setDirtySkills] = useState<Set<string>>(new Set());
  const [skillSearch, setSkillSearch] = useState("");
  const [skillFilter, setSkillFilter] = useState<SkillFilter>("all");
  const [loadedSkater, setLoadedSkater] = useState("");
  const [recordError, setRecordError] = useState(false);
  const progressRequest = useRef(0);
  const mediaRequest = useRef(0);
  const [savedNote, setSavedNote] = useState("");
  const [overallNote, setOverallNote] = useState("");
  const [nextSession, setNextSession] = useState<NextSession | null>(null);
  const [secondarySession, setSecondarySession] = useState<NextSession | null>(
    null,
  );
  const [addonSessions, setAddonSessions] = useState<AddonSession[]>([]);
  const [sessionDraft, setSessionDraft] = useState({
    weekly_day: "",
    start_time: "",
    location: "",
    title: "MSA Member Session",
  });
  const [secondaryDraft, setSecondaryDraft] = useState({
    weekly_day: "",
    start_time: "",
    location: "",
    title: "MSA Secondary Session",
  });
  const [addonDraft, setAddonDraft] = useState({
    schedule_type: "one_time" as "one_time" | "weekly",
    session_date: "",
    weekly_day: "",
    start_time: "",
    location: "",
    title: "MSA Add-on Session",
  });
  const unsaved = loadedSkater === selected && (dirtySkills.size > 0 || overallNote !== savedNote || scheduleChanged(sessionDraft, nextSession, "MSA Member Session") || scheduleChanged(secondaryDraft, secondarySession, "MSA Secondary Session") || !!(addonDraft.session_date || addonDraft.start_time || addonDraft.location || addonDraft.weekly_day));
  function chooseSkater(id: string) {
    if (id === selected) return true;
    if (busy || savingAll || mediaBusy) return false;
    if (unsaved && !window.confirm(t("You have unsaved changes. Stay here to save them, or continue without saving?"))) return false;
    progressRequest.current++; mediaRequest.current++;
    setLoadedSkater(""); setRecordError(false); setMediaItems([]); setDirtySkills(new Set());
    setSkillSearch(""); setSkillFilter("all");
    setAddonDraft({ schedule_type: "one_time", session_date: "", weekly_day: "", start_time: "", location: "", title: "MSA Add-on Session" });
    setSelected(id); return true;
  }
  function chooseFamily(id: string) {
    const family = families.find((item) => item.id === id);
    if (family && chooseSkater(family.skater?.id || "")) setSelectedFamilyId(id);
  }
  useEffect(() => {
    if (!unsaved) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [unsaved]);

  const loadSkaters = useCallback(async () => {
    const { data: auth } = await supabase.auth.getUser();
    if (!auth.user) {
      setAuthorized(false);
      return;
    }
    const { data: profile } = await supabase
      .from("profiles")
      .select("role,parent_name,email")
      .eq("id", auth.user.id)
      .single();
    if (profile?.role !== "coach") {
      await supabase.auth.signOut();
      setAuthorized(false);
      setMessage("This account does not have coach access.");
      return;
    }
    setCoachId(auth.user.id);
    setCoachProfile({
      id: auth.user.id,
      parent_name: profile.parent_name || "MSA Coach",
      email: profile.email || auth.user.email || "",
    });
    setAuthorized(true);
    const [{ data: skaterRows, error: skaterError }, { data: familyRows, error: familyError }, { data: coachRows, error: coachError }, { data: familyLinks, error: familyLinkError }] = await Promise.all([
      supabase
        .from("skaters")
        .select("id,name,parent_user_id")
        .eq("active", true)
        .order("name"),
      supabase
        .from("profiles")
        .select("id,parent_name,email")
        .eq("role", "family")
        .order("parent_name"),
      supabase
        .from("profiles")
        .select("id,parent_name,email")
        .eq("role", "coach")
        .order("parent_name"),
      supabase.from("family_skater_links").select("parent_user_id,skater_id"),
    ]);
    if (skaterError || familyError || coachError || familyLinkError) {
      setSkaters([]);
      setFamilies([]);
      setCoachTeam([]);
      setMessage(
        skaterError?.message || familyError?.message || coachError?.message || familyLinkError?.message ||
          "Coach records could not be loaded. Refresh and try again.",
      );
      return;
    }
    const familyProfiles = (familyRows || []) as CoachProfile[];
    const profileById = new Map(familyProfiles.map((family) => [family.id, family]));
    const list = ((skaterRows || []) as Array<Omit<Skater, "profiles">>).map((skater) => ({
      ...skater,
      profiles: profileById.get(skater.parent_user_id) || null,
    }));
    setSkaters(list);
    const linkedSkaterByParent = new Map(
      (familyLinks || []).map((link) => [link.parent_user_id, link.skater_id]),
    );
    const nextFamilies = familyProfiles.map((family) => ({
      ...family,
      skater: list.find((item) => item.id === linkedSkaterByParent.get(family.id)) ||
        list.find((item) => item.parent_user_id === family.id) || null,
    }));
    setFamilies(nextFamilies);
    setSelectedFamilyId((current) => nextFamilies.some((family) => family.id === current) ? current : nextFamilies.find((family) => family.skater?.id === list[0]?.id)?.id || "");
    setCoachTeam((coachRows || []) as CoachProfile[]);
    setFamilyDrafts((current) =>
      Object.fromEntries(
        nextFamilies.map((family) => [
          family.id,
          current[family.id] ?? family.skater?.name ?? "",
        ]),
      ),
    );
    setSelected((current) =>
      current && list.some((item) => item.id === current)
        ? current
        : list[0]?.id || "",
    );
  }, []);

  const loadProgress = useCallback(async () => {
    const request = ++progressRequest.current;
    setLoadedSkater("");
    setRecordError(false);
    if (!selected) {
      setProgress([]);
      setOverallNote("");
      setAddonSessions([]);
      setSecondarySession(null);
      return;
    }
    const [
      { data: trickRows, error: trickError },
      { data: noteRow, error: noteError },
      { data: sessionRow, error: sessionError },
      { data: secondaryRow, error: secondaryError },
      { data: addonRows, error: addonError },
    ] = await Promise.all([
      supabase
        .from("skater_tricks")
        .select("trick_id,status,progress,coach_note,tricks(name,sort_order)")
        .eq("skater_id", selected),
      supabase
        .from("skater_notes")
        .select("body")
        .eq("skater_id", selected)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle(),
      supabase
        .from("skater_next_sessions")
        .select("skater_id,session_date,weekly_day,start_time,location,title,confirmed_next_at,confirmed_coach,confirmed_location,confirmed_reviewed_at")
        .eq("skater_id", selected)
        .maybeSingle(),
      supabase
        .from("skater_secondary_sessions")
        .select("skater_id,weekly_day,start_time,location,title")
        .eq("skater_id", selected)
        .maybeSingle(),
      supabase
        .from("skater_addon_sessions")
        .select(
          "id,skater_id,session_date,weekly_day,start_time,location,title,status",
        )
        .eq("skater_id", selected)
        .in("status", ["requested", "reserved"])
        .order("session_date")
        .order("start_time"),
    ]);
    if (request !== progressRequest.current) return;
    if ([trickError, noteError, sessionError, secondaryError, addonError].some(Boolean)) {
      setRecordError(true); setMessage("Family records could not load. Editing is paused to protect saved information. Please retry."); return;
    }
    setSavedNote(noteRow?.body || "");
    setDirtySkills(new Set());
    setLoadedSkater(selected);
    const currentSession = (sessionRow || null) as NextSession | null;
    const currentSecondary = (secondaryRow || null) as NextSession | null;
    setProgress(
      ((trickRows || []) as unknown as Progress[]).sort(
        (a, b) => (a.tricks?.sort_order || 0) - (b.tricks?.sort_order || 0),
      ),
    );
    setOverallNote(noteRow?.body || "");
    setNextSession(currentSession);
    setSecondarySession(currentSecondary);
    setAddonSessions((addonRows || []) as AddonSession[]);
    setSessionDraft(
      currentSession
        ? {
            weekly_day: String(
              currentSession.weekly_day ??
                (currentSession.session_date
                  ? new Date(currentSession.session_date + "T12:00:00").getDay()
                  : ""),
            ),
            start_time: currentSession.start_time.slice(0, 5),
            location: currentSession.location,
            title: currentSession.title,
          }
        : {
            weekly_day: "",
            start_time: "",
            location: "",
            title: "MSA Member Session",
          },
    );
    setSecondaryDraft(
      currentSecondary
        ? {
            weekly_day: String(currentSecondary.weekly_day),
            start_time: currentSecondary.start_time.slice(0, 5),
            location: currentSecondary.location,
            title: currentSecondary.title,
          }
        : {
            weekly_day: "",
            start_time: "",
            location: "",
            title: "MSA Secondary Session",
          },
    );
  }, [selected]);

  const loadMedia = useCallback(async () => {
    const request = ++mediaRequest.current;
    if (!selected) {
      setMediaItems([]);
      return;
    }
    const { data, error } = await supabase
      .from("media")
      .select("id,storage_path,kind,caption,created_at")
      .eq("skater_id", selected)
      .order("created_at", { ascending: false })
      .limit(12);
    if (request !== mediaRequest.current) return;
    if (error) {
      setMessage(error.message);
      return;
    }
    const signed = await Promise.all(
      ((data || []) as Array<Omit<CoachMedia, "url">>).map(async (item) => {
        const { data: signedData } = await supabase.storage
          .from("skater-media")
          .createSignedUrl(item.storage_path, 60 * 60);
        return signedData?.signedUrl
          ? { ...item, url: signedData.signedUrl }
          : null;
      }),
    );
    if (request === mediaRequest.current) setMediaItems(signed.filter((item): item is CoachMedia => item !== null));
  }, [selected]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadSkaters();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [loadSkaters]);
  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadProgress().catch(() => { setRecordError(true); setMessage("Family records could not load. Editing is paused to protect saved information. Please retry."); });
    }, 0);
    return () => window.clearTimeout(timer);
  }, [loadProgress]);
  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadMedia();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [loadMedia]);

  async function authenticate(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setMessage("");
    const form = new FormData(event.currentTarget);
    const email = String(form.get("email")).toLowerCase();
    const password = String(form.get("password"));
    const result = activate
      ? await supabase.auth.signUp({
          email,
          password,
          options: {
            emailRedirectTo: `${window.location.origin}/coach`,
            data: { parent_name: "JT Coach" },
          },
        })
      : await supabase.auth.signInWithPassword({ email, password });
    if (result.error) setMessage(result.error.message);
    else if (activate && !result.data.session)
      setMessage(
        "Check your coach email to confirm the account, then sign in.",
      );
    else await loadSkaters();
    setBusy(false);
  }
  function edit(trickId: string, changes: Partial<Progress>) {
    setDirtySkills((current) => new Set(current).add(trickId));
    setProgress((items) =>
      items.map((item) =>
        item.trick_id === trickId ? { ...item, ...changes } : item,
      ),
    );
  }
  async function save(item: Progress) {
    if (busy || savingAll || loadedSkater !== selected) return;
    setBusy(true);
    setMessage("Saving coach update…");
    const { error } = await supabase
      .from("skater_tricks")
      .update({
        status: item.status,
        progress: item.progress,
        coach_note: item.coach_note,
        updated_by: coachId,
        updated_at: new Date().toISOString(),
      })
      .eq("skater_id", selected)
      .eq("trick_id", item.trick_id);
    setBusy(false);
    if (!error) setDirtySkills((current) => { const next = new Set(current); next.delete(item.trick_id); return next; });
    setMessage(
      error
        ? error.message
        : `${item.tricks?.name} updated. The family was notified in their portal.`,
    );
  }
  async function saveAllSkills() {
    if (!selected || !progress.length || busy || savingAll || loadedSkater !== selected) return;
    setSavingAll(true);
    setMessage("Saving all skill updates…");
    const results = await Promise.all(
      progress.map((item) =>
        supabase
          .from("skater_tricks")
          .update({
            status: item.status,
            progress: item.progress,
            coach_note: item.coach_note,
            updated_by: coachId,
            updated_at: new Date().toISOString(),
          })
          .eq("skater_id", selected)
          .eq("trick_id", item.trick_id),
      ),
    );
    const failed = results.find((result) => result.error)?.error;
    if (!failed) setDirtySkills(new Set());
    setSavingAll(false);
    setMessage(
      failed
        ? failed.message
        : `All ${progress.length} skill updates are saved. The family portal is up to date.`,
    );
  }
  async function saveOverallNote() {
    if (!selected || !overallNote.trim()) return;
    setBusy(true);
    setMessage("Saving coach note…");
    const { error } = await supabase.from("skater_notes").insert({
      skater_id: selected,
      author_user_id: coachId,
      body: overallNote.trim(),
    });
    const active = skaters.find((item) => item.id === selected);
    if (!error && active)
      await supabase.from("notifications").insert({
        recipient_user_id: active.parent_user_id,
        skater_id: selected,
        message: "Your coach posted a new update to your skater portal.",
      });
    setBusy(false);
    if (!error) setSavedNote(overallNote);
    setMessage(
      error ? error.message : "Coach note saved to the family portal.",
    );
  }
  async function uploadMedia(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (!selected) {
      setMessage("Choose a skater before uploading media.");
      return;
    }
    const isVideo =
      file.type.startsWith("video/") ||
      /\.(mp4|mov|m4v|webm|avi)$/i.test(file.name);
    const isPhoto =
      file.type.startsWith("image/") ||
      /\.(jpg|jpeg|png|gif|webp|heic|heif)$/i.test(file.name);
    if (!isVideo && !isPhoto) {
      setMessage("Choose a photo or video file.");
      return;
    }
    if (file.size > 500 * 1024 * 1024) {
      setMessage("That file is larger than 500 MB. Choose a smaller file.");
      return;
    }
    setMediaBusy(true);
    setMessage("Uploading media…");
    const safeName = file.name.toLowerCase().replace(/[^a-z0-9._-]+/g, "-");
    const id =
      typeof crypto !== "undefined" && "randomUUID" in crypto
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const path = `${selected}/${id}-${safeName}`;
    const { error: uploadError } = await supabase.storage
      .from("skater-media")
      .upload(path, file, {
        upsert: false,
        cacheControl: "3600",
        contentType: file.type || (isVideo ? "video/mp4" : "image/jpeg"),
      });
    if (uploadError) {
      setMediaBusy(false);
      setMessage(uploadError.message);
      return;
    }
    const { error: mediaError } = await supabase.from("media").insert({
      skater_id: selected,
      storage_path: path,
      kind: isVideo ? "video" : "photo",
      caption: file.name.replace(/\.[^.]+$/, ""),
      created_by: coachId,
    });
    if (mediaError) {
      await supabase.storage.from("skater-media").remove([path]);
    }
    if (!mediaError) await loadMedia();
    setMediaBusy(false);
    setMessage(
      mediaError
        ? mediaError.message
        : "Media saved to this skater’s permanent gallery.",
    );
  }
  async function saveNextSession() {
    if (
      !selected ||
      sessionDraft.weekly_day === "" ||
      !sessionDraft.start_time ||
      !sessionDraft.location.trim()
    ) {
      setMessage("Choose the weekly day, time, and location before saving.");
      return;
    }
    setBusy(true);
    setMessage("Saving next session…");
    const { data, error } = await supabase
      .from("skater_next_sessions")
      .upsert(
        {
          skater_id: selected,
          session_date: null,
          weekly_day: Number(sessionDraft.weekly_day),
          start_time: sessionDraft.start_time,
          location: sessionDraft.location.trim(),
          title: sessionDraft.title.trim() || "MSA Member Session",
          updated_by: coachId,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "skater_id" },
      )
      .select("skater_id,session_date,weekly_day,start_time,location,title,confirmed_next_at,confirmed_coach,confirmed_location,confirmed_reviewed_at")
      .single();
    setBusy(false);
    if (error) {
      setMessage(error.message);
      return;
    }
    setNextSession(data as NextSession);
    setSessionDraft((draft) => ({
      ...draft,
      location: draft.location.trim(),
      title: draft.title.trim() || "MSA Member Session",
    }));
    setMessage(
      "Next session updated. The family portal now has the new details.",
    );
  }
  async function saveSecondarySession() {
    if (
      !selected ||
      secondaryDraft.weekly_day === "" ||
      !secondaryDraft.start_time ||
      !secondaryDraft.location.trim()
    ) {
      setMessage(
        "Choose the secondary weekly day, time, and location before saving.",
      );
      return;
    }
    setBusy(true);
    setMessage("Saving secondary session…");
    const { data, error } = await supabase
      .from("skater_secondary_sessions")
      .upsert(
        {
          skater_id: selected,
          weekly_day: Number(secondaryDraft.weekly_day),
          start_time: secondaryDraft.start_time,
          location: secondaryDraft.location.trim(),
          title: secondaryDraft.title.trim() || "MSA Secondary Session",
          updated_by: coachId,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "skater_id" },
      )
      .select("skater_id,weekly_day,start_time,location,title")
      .single();
    setBusy(false);
    if (error) {
      setMessage(error.message);
      return;
    }
    setSecondarySession(data as NextSession);
    setMessage("Secondary session saved. The family portal is up to date.");
  }
  async function clearSecondarySession() {
    if (
      !selected ||
      !secondarySession ||
      !window.confirm("Clear this secondary session from the family portal?")
    )
      return;
    setBusy(true);
    const { error } = await supabase
      .from("skater_secondary_sessions")
      .delete()
      .eq("skater_id", selected);
    setBusy(false);
    if (error) {
      setMessage(error.message);
      return;
    }
    setSecondarySession(null);
    setSecondaryDraft({
      weekly_day: "",
      start_time: "",
      location: "",
      title: "MSA Secondary Session",
    });
    setMessage("Secondary session cleared.");
  }
  async function saveAddonSession() {
    if (
      !selected ||
      (addonDraft.schedule_type === "one_time" && !addonDraft.session_date) ||
      (addonDraft.schedule_type === "weekly" && addonDraft.weekly_day === "") ||
      !addonDraft.start_time ||
      !addonDraft.location.trim()
    ) {
      setMessage(
        "Choose a one-time date or weekly day, then add the time and location.",
      );
      return;
    }
    setBusy(true);
    setMessage("Reserving add-on session…");
    const { data, error } = await supabase
      .from("skater_addon_sessions")
      .insert({
        skater_id: selected,
        session_date:
          addonDraft.schedule_type === "one_time"
            ? addonDraft.session_date
            : null,
        weekly_day:
          addonDraft.schedule_type === "weekly"
            ? Number(addonDraft.weekly_day)
            : null,
        start_time: addonDraft.start_time,
        location: addonDraft.location.trim(),
        title: addonDraft.title.trim() || "MSA Add-on Session",
        status: "reserved",
        created_by: coachId,
        updated_by: coachId,
      })
      .select(
        "id,skater_id,session_date,weekly_day,start_time,location,title,status",
      )
      .single();
    setBusy(false);
    if (error) {
      setMessage(error.message);
      return;
    }
    setAddonSessions((sessions) =>
      [...sessions, data as AddonSession].sort((a, b) =>
        `${a.session_date || ""} ${a.weekly_day ?? 7} ${a.start_time}`.localeCompare(
          `${b.session_date || ""} ${b.weekly_day ?? 7} ${b.start_time}`,
        ),
      ),
    );
    setAddonDraft({
      schedule_type: "one_time",
      session_date: "",
      weekly_day: "",
      start_time: "",
      location: "",
      title: "MSA Add-on Session",
    });
    setMessage(
      "Add-on session reserved. The family can now see it in their portal.",
    );
  }
  async function clearAddonSession(id: string) {
    if (!window.confirm("Remove this reserved add-on session?")) return;
    setBusy(true);
    const { error } = await supabase
      .from("skater_addon_sessions")
      .delete()
      .eq("id", id);
    setBusy(false);
    if (error) {
      setMessage(error.message);
      return;
    }
    setAddonSessions((sessions) =>
      sessions.filter((session) => session.id !== id),
    );
    setMessage("Add-on session removed.");
  }
  async function clearNextSession() {
    if (
      !selected ||
      !nextSession ||
      !window.confirm("Clear this next session from the family portal?")
    )
      return;
    setBusy(true);
    setMessage("Clearing next session…");
    const { error } = await supabase
      .from("skater_next_sessions")
      .delete()
      .eq("skater_id", selected);
    setBusy(false);
    if (error) {
      setMessage(error.message);
      return;
    }
    setNextSession(null);
    setSessionDraft({
      weekly_day: "",
      start_time: "",
      location: "",
      title: "MSA Member Session",
    });
    setMessage("Next session cleared.");
  }
  async function saveFamilySkater(familyId: string) {
    const name = (familyDrafts[familyId] || "").trim();
    if (!name) {
      setMessage("Enter the skater name before saving.");
      return;
    }
    setBusy(true);
    setMessage("Saving skater link…");
    const { error: atomicError } = await supabase.rpc("coach_link_skater", {
      target_user_id: familyId,
      skater_name: name,
      existing_skater_id:
        families.find((item) => item.id === familyId)?.skater?.id || null,
    });
    if (!atomicError) {
      setBusy(false);
      setMessage(
        `${name} is linked and their roadmap is ready. Existing progress and media were preserved.`,
      );
      await loadSkaters();
      return;
    }
    const family = families.find((item) => item.id === familyId);
    if (family?.skater) {
      const { error } = await supabase
        .from("skaters")
        .update({ name, active: true })
        .eq("id", family.skater.id)
        .eq("parent_user_id", familyId);
      setBusy(false);
      setMessage(
        error
          ? error.message
          : `${name} is now linked to this family. Existing progress and media were preserved.`,
      );
      if (!error) await loadSkaters();
      return;
    }
    const { data: newSkater, error: skaterError } = await supabase
      .from("skaters")
      .insert({ parent_user_id: familyId, name, active: true })
      .select("id")
      .single();
    if (skaterError || !newSkater) {
      setBusy(false);
      setMessage(skaterError?.message || "Could not create the skater link.");
      return;
    }
    const { data: trickRows, error: tricksError } = await supabase
      .from("tricks")
      .select("id")
      .order("sort_order");
    if (tricksError) {
      setBusy(false);
      setMessage(tricksError.message);
      return;
    }
    const { error: settingsError } = await supabase
      .from("skater_settings")
      .insert({ skater_id: newSkater.id, updated_by: coachId });
    const { error: progressError } = settingsError
      ? { error: settingsError }
      : await supabase.from("skater_tricks").insert(
          (trickRows || []).map((trick) => ({
            skater_id: newSkater.id,
            trick_id: trick.id,
          })),
        );
    setBusy(false);
    const error = settingsError || progressError;
    setMessage(
      error
        ? error.message
        : `${name} is linked and their ${trickRows?.length || 0}-skill roadmap is ready.`,
    );
    if (!error) await loadSkaters();
  }
  async function moveExistingSkater(familyId: string, skaterId: string) {
    if (!skaterId) return;
    const skater = skaters.find((item) => item.id === skaterId);
    const family = families.find((item) => item.id === familyId);
    if (!skater || !family) return;
    if (
      !window.confirm(
        `Link ${skater.name} to ${family.parent_name || family.email}? Their existing progress, notes, and media will stay with them.`,
      )
    )
      return;
    setBusy(true);
    setMessage("Moving skater link…");
    const { error: atomicError } = await supabase.rpc("coach_link_skater", {
      target_user_id: familyId,
      skater_name: skater.name,
      existing_skater_id: skaterId,
    });
    if (!atomicError) {
      setBusy(false);
      setMessage(
        `${skater.name} is now linked to ${family.parent_name || family.email}. Existing progress and media were preserved.`,
      );
      await loadSkaters();
      return;
    }
    const { error } = await supabase
      .from("skaters")
      .update({ parent_user_id: familyId })
      .eq("id", skaterId);
    setBusy(false);
    setMessage(
      error
        ? error.message
        : `${skater.name} is now linked to ${family.parent_name || family.email}. Existing progress and media were preserved.`,
    );
    if (!error) await loadSkaters();
  }
  async function deleteFamilyAccount(targetUserId: string, label: string) {
    if (
      !window.confirm(
        `Delete the family account for ${label}? This permanently removes their profile, skater progress, notes, notifications, media records, and account access.`,
      )
    )
      return;
    setBusy(true);
    setMessage("Deleting family account…");
    const { error } = await supabase.rpc("delete_family_account", {
      target_user_id: targetUserId,
    });
    if (error) setMessage(error.message);
    else {
      const remainingFamilies = families.filter(
        (item) => item.id !== targetUserId,
      );
      const remainingSkaters = skaters.filter(
        (item) => item.parent_user_id !== targetUserId,
      );
      setFamilies(remainingFamilies);
      setSkaters(remainingSkaters);
      setSelected(remainingSkaters[0]?.id || "");
      setProgress([]);
      setOverallNote("");
      setMessage("Family account deleted.");
    }
    setBusy(false);
  }

  if (authorized === null)
    return <main className="coach-loading"> <T>{"Opening coach portal…"}</T> </main>;
  if (!authorized)
    return (
      <main className="coach-auth">
        <section>
          <Link href="/" className="brand-lockup">
            <span className="brand-mark"> <T>{"MSA"}</T> </span>
            <span>
              <EditableText as="b" contentKey="coach.text.0" label={"MIAMI SKATE"}>{"MIAMI SKATE"}</EditableText>
              <EditableText as="small" contentKey="coach.text.1" label={"COACH PORTAL"}>{"COACH PORTAL"}</EditableText>
            </span>
          </Link>
          <Link href="/" className="coach-home-button">
            <ArrowLeft size={16} /> <T>{"Home"}</T> </Link>
          <p className="eyebrow">
            <span /> <T>{"Private staff access"}</T> </p>
          <h1> <T>{"COACH"}</T> <br />
            <EditableText as="em" contentKey="coach.text.2" label={"CONTROL."}>{"CONTROL."}</EditableText>
          </h1>
          <EditableText as="p" contentKey="coach.text.3" label={"Update progress, save coach notes, add media, an"}>{"Update progress, save coach notes, add media, and manage every family account."}</EditableText>
        </section>
        <form onSubmit={authenticate}>
          <h2>{t(activate ? "Activate coach account" : "Coach sign in")}</h2>
          <label> <T>{"Email"}</T> <input
              name="email"
              type="email"
              value={coachEmail}
              onChange={(event) => setCoachEmail(event.target.value)}
              autoComplete="username"
              placeholder="coach@example.com"
              autoCapitalize="none"
              spellCheck={false}
              required
            />
          </label>
          <EditableText as="p" contentKey="coach.text.4" label={"Use the email assigned to your MSA coach account"} className="coach-auth-hint">{"Use the email assigned to your MSA coach account. Family accounts cannot access this staff portal."}</EditableText>
          <label> <T>{"Password"}</T> <input name="password" type="password" minLength={8} required />
          </label>
          {message && <p className="coach-message">{t(message)}</p>}
          <button className="button" disabled={busy}>
            {busy
              ? t("Please wait…")
              : activate
                ? t("Activate coach access")
                : t("Sign in")}
          </button>
          <button
            type="button"
            className="text-button"
            onClick={() => {
              setActivate(!activate);
              setMessage("");
            }}
          >
            {activate
              ? "Already activated? Sign in"
              : "First time? Activate coach access"}
          </button>
        </form>
      </main>
    );

  const activeSkater = skaters.find((item) => item.id === selected);
  const visibleSkills = filterSkills(progress, skillSearch, skillFilter);
  return (
    <main className="coach-shell">
      <nav className="coach-nav">
        <Link href="/" className="brand-lockup">
          <span className="brand-mark"> <T>{"MSA"}</T> </span>
          <span>
            <EditableText as="b" contentKey="coach.text.5" label={"MIAMI SKATE"}>{"MIAMI SKATE"}</EditableText>
            <EditableText as="small" contentKey="coach.text.6" label={"COACH PORTAL"}>{"COACH PORTAL"}</EditableText>
          </span>
        </Link>
        {coachProfile && (
          <div className="coach-identity">
            <b>{coachProfile.parent_name}</b>
            <small>
              {coachProfile.email === "jt@yointcounty.com" ? "Head coach" : "Authorized coach"} · {coachProfile.email}
            </small>
          </div>
        )}
        <button
          onClick={async () => {
            await supabase.auth.signOut();
            setAuthorized(false);
          }}
        >
          <LogOut size={17} /> <T>{"Sign out"}</T> </button>
      </nav>
      <div className="coach-main">
        <header>
          <div>
            <p className="eyebrow">
              <span /> <T>{"Live progress control"}</T> </p>
            <h1> <T>{"COACH"}</T> <br /> <T>{"PORTAL."}</T> </h1>
            <EditableText as="p" contentKey="coach.text.7" label={"Every saved change updates the family portal and"}>{"Every saved change updates the family portal and stays in Supabase across future website updates."}</EditableText>
          </div>
          <div className="coach-stat">
            <Users />
            <b>{families.length}</b>
            <span> <T>{"Family accounts"}</T> </span>
          </div>
        </header>
        <FamilyFinder families={families} selectedId={selectedFamilyId} disabled={busy || savingAll || mediaBusy} onChoose={chooseFamily} />
        {selected && <nav className="coach-workspace-nav" aria-label={t("Family workspace shortcuts")}>
          <div><b>{activeSkater?.name}</b><small>{families.find((family) => family.id === selectedFamilyId)?.parent_name || activeSkater?.profiles?.parent_name}</small></div>
          <div className="coach-workspace-links">{[["coach-skills","Skills"],["coach-primary","PRIMARY SESSION"],["coach-secondary","SECONDARY SESSION"],["coach-addons","Add-on reservations"],["coach-note","COACH NOTE"]].map(([id,label]) => <a key={id} href={`#${id}`}>{t(label)}</a>)}</div>
          <button type="button" className="save-all-button" onClick={saveAllSkills} disabled={busy || savingAll || loadedSkater !== selected || !dirtySkills.size}>{t(savingAll ? "Saving all…" : "Save all skill updates")} ({dirtySkills.size})</button>
        </nav>}
        <section className="coach-team-card">
          <div>
            <p className="eyebrow">
              <span /> <T>{"Coaching team"}</T> </p>
            <EditableText as="h2" contentKey="coach.text.8" label={"MSA coaches"}>{"MSA coaches"}</EditableText>
            <EditableText as="p" contentKey="coach.text.9" label={"Authorized staff accounts stay connected to the "}>{"Authorized staff accounts stay connected to the same saved portal data."}</EditableText>
          </div>
          <div className="coach-team-list">
            {coachTeam.map((coach) => (
              <div className="coach-team-row" key={coach.id}>
                <b>{coach.parent_name || "MSA Coach"}</b>
                <small>
                  {coach.email === "jt@yointcounty.com" ? "Head coach" : "Coach"} · {coach.email}
                </small>
              </div>
            ))}
          </div>
        </section>
        <section className="account-controls">
          <div>
            <p className="eyebrow">
              <span /> <T>{"Account administration"}</T> </p>
            <EditableText as="h2" contentKey="coach.text.10" label={"Family accounts"}>{"Family accounts"}</EditableText>
            <EditableText as="p" contentKey="coach.text.11" label={"Profiles, progress, notes, media, and schedules "}>{"Profiles, progress, notes, media, and schedules stay saved in Supabase through future website updates. Family data is removed only by an intentional account deletion; coach profiles are protected."}</EditableText>
          </div>
          <div className="family-account-list">
            {families.length ? (
              families.filter((family) => family.id === selectedFamilyId).map((family) => (
                <div className="family-account-row" key={family.id}>
                  <div className="family-account-main">
                    <b>{family.parent_name || family.email}</b>
                    <small>
                      {family.email} ·{" "}
                      {family.skater?.name || "No skater linked yet"}
                    </small>
                    <div className="family-link-tools">
                      <label
                        className="sr-only"
                        htmlFor={`skater-name-${family.id}`}
                      > <T>{"Skater name"}</T> </label>
                      <input
                        id={`skater-name-${family.id}`}
                        value={familyDrafts[family.id] || ""}
                        onChange={(event) =>
                          setFamilyDrafts((current) => ({
                            ...current,
                            [family.id]: event.target.value,
                          }))
                        }
                        placeholder="Skater name"
                      />
                      <button
                        className="link-button"
                        disabled={
                          busy || !(familyDrafts[family.id] || "").trim()
                        }
                        onClick={() => saveFamilySkater(family.id)}
                      >
                        {family.skater ? (
                          <>
                            <Save size={14} /> <T>{"Save correction"}</T> </>
                        ) : (
                          <>
                            <UserRoundPlus size={14} /> <T>{"Link skater"}</T> </>
                        )}
                      </button>
                      {!family.skater && (
                        <select
                          className="existing-skater-select"
                          defaultValue=""
                          disabled={busy}
                          onChange={(event) => {
                            void moveExistingSkater(
                              family.id,
                              event.target.value,
                            );
                            event.target.value = "";
                          }}
                          aria-label={`Link an existing skater to ${family.parent_name || family.email}`}
                        >
                          <option value=""> <T>{"Or link existing…"}</T> </option>
                          {skaters
                            .filter((item) => item.parent_user_id !== family.id)
                            .map((item) => (
                              <option value={item.id} key={item.id}>
                                {item.name} ·{" "}
                                {item.profiles?.parent_name ||
                                  item.profiles?.email}
                              </option>
                            ))}
                        </select>
                      )}
                    </div>
                  </div>
                  <button
                    className="danger-button"
                    disabled={busy}
                    onClick={() =>
                      deleteFamilyAccount(
                        family.id,
                        family.parent_name || family.email,
                      )
                    }
                  >
                    <Trash2 size={15} /> <T>{"Delete"}</T> </button>
                </div>
              ))
            ) : (
              <EditableText as="p" contentKey="coach.text.12" label={"No family profiles yet."}>{"No family profiles yet."}</EditableText>
            )}
          </div>
        </section>
        {skaters.length === 0 ? (
          <section className="empty-coach">
            <Users />
            <EditableText as="h2" contentKey="coach.text.13" label={"No skater accounts yet."}>{"No skater accounts yet."}</EditableText>
            <EditableText as="p" contentKey="coach.text.14" label={"Use “Link skater” above to create a protected ro"}>{"Use “Link skater” above to create a protected roadmap for a family that signed up without a skater name."}</EditableText>
          </section>
        ) : (
          <>
            <section className="skater-picker">
              <label htmlFor="skater"> <T>{"Editing progress for"}</T> </label>
              <select
                id="skater"
                value={selected}
                onChange={(event) => { const id = event.target.value; if (chooseSkater(id)) setSelectedFamilyId(families.find((family) => family.skater?.id === id)?.id || ""); }}
                disabled={busy || savingAll || mediaBusy}
              >
                {skaters.map((item) => (
                  <option value={item.id} key={item.id}>
                    {item.name} —{" "}
                    {item.profiles?.parent_name || item.profiles?.email}
                  </option>
                ))}
              </select>
              <div>
                <ClipboardCheck />
                <span>
                  <b>{activeSkater?.name}</b>
                  <small>{activeSkater?.profiles?.email}</small>
                </span>
              </div>
            </section>
            {selected && loadedSkater !== selected && <p role="status" className="coach-load-status">{t(recordError ? "Family records could not load. Editing is paused to protect saved information. Please retry." : "Loading this family's records…")} <button type="button" onClick={() => void loadProgress().catch(() => setRecordError(true))}>{t("Try again")}</button></p>}
            {!selected && <p>{t("Choose a family with a linked skater to edit skills and schedules.")}</p>}
            <fieldset className="coach-editor-workspace" disabled={busy || savingAll || mediaBusy || loadedSkater !== selected || !selected} hidden={loadedSkater !== selected || !selected}>
            <SessionCredits key={selected} skaterId={selected} coaching />
            <ConfirmedNextLesson session={nextSession} skaterId={selected} />
            <section id="coach-primary" className="next-session-editor">
              <div>
                <p className="eyebrow">
                  <span /> <T>{"Primary schedule"}</T> </p>
                <EditableText as="h2" contentKey="coach.text.15" label={"PRIMARY SESSION"}>{"PRIMARY SESSION"}</EditableText>
                <EditableText as="p" contentKey="coach.text.16" label={"Change the details here and parents see the upda"}>{"Change the details here and parents see the update in their portal immediately."}</EditableText>
              </div>
              <div className="session-editor-fields">
                <label> <T>{"Title"}</T> <input
                    value={sessionDraft.title}
                    onChange={(event) =>
                      setSessionDraft((draft) => ({
                        ...draft,
                        title: event.target.value,
                      }))
                    }
                    placeholder="MSA Member Session"
                  />
                </label>
                <label> <T>{"Weekly day"}</T> <select
                    value={sessionDraft.weekly_day}
                    onChange={(event) =>
                      setSessionDraft((draft) => ({
                        ...draft,
                        weekly_day: event.target.value,
                      }))
                    }
                  >
                    <option value=""> <T>{"Choose a day"}</T> </option>
                    <option value="0"> <T>{"Sunday"}</T> </option>
                    <option value="1"> <T>{"Monday"}</T> </option>
                    <option value="2"> <T>{"Tuesday"}</T> </option>
                    <option value="3"> <T>{"Wednesday"}</T> </option>
                    <option value="4"> <T>{"Thursday"}</T> </option>
                    <option value="5"> <T>{"Friday"}</T> </option>
                    <option value="6"> <T>{"Saturday"}</T> </option>
                  </select>
                </label>
                <label> <T>{"Time"}</T> <input
                    type="time"
                    value={sessionDraft.start_time}
                    onChange={(event) =>
                      setSessionDraft((draft) => ({
                        ...draft,
                        start_time: event.target.value,
                      }))
                    }
                  />
                </label>
                <label className="session-location-field"> <T>{"Location"}</T> <input
                    value={sessionDraft.location}
                    onChange={(event) =>
                      setSessionDraft((draft) => ({
                        ...draft,
                        location: event.target.value,
                      }))
                    }
                    placeholder="Kendall Skatepark"
                  />
                </label>
              </div>
              <div className="session-editor-actions">
                <button onClick={saveNextSession} disabled={busy}>
                  <CalendarDays size={16} />{" "}
                  {nextSession
                    ? "Update primary session"
                    : "Set primary session"}
                </button>
                {nextSession && (
                  <button
                    className="text-button"
                    onClick={clearNextSession}
                    disabled={busy}
                  > <T>{"Clear primary"}</T> </button>
                )}
              </div>
            </section>
            <section id="coach-secondary" className="next-session-editor secondary-session-editor">
              <div>
                <p className="eyebrow">
                  <span /> <T>{"Secondary schedule"}</T> </p>
                <EditableText as="h2" contentKey="coach.text.17" label={"SECONDARY SESSION"}>{"SECONDARY SESSION"}</EditableText>
                <EditableText as="p" contentKey="coach.text.18" label={"Set the second consistent weekly session. Add-on"}>{"Set the second consistent weekly session. Add-ons stay optional below."}</EditableText>
              </div>
              <div className="session-editor-fields">
                <label> <T>{"Title"}</T> <input
                    value={secondaryDraft.title}
                    onChange={(event) =>
                      setSecondaryDraft((draft) => ({
                        ...draft,
                        title: event.target.value,
                      }))
                    }
                    placeholder="MSA Secondary Session"
                  />
                </label>
                <label> <T>{"Weekly day"}</T> <select
                    value={secondaryDraft.weekly_day}
                    onChange={(event) =>
                      setSecondaryDraft((draft) => ({
                        ...draft,
                        weekly_day: event.target.value,
                      }))
                    }
                  >
                    <option value=""> <T>{"Choose a day"}</T> </option>
                    <option value="0"> <T>{"Sunday"}</T> </option>
                    <option value="1"> <T>{"Monday"}</T> </option>
                    <option value="2"> <T>{"Tuesday"}</T> </option>
                    <option value="3"> <T>{"Wednesday"}</T> </option>
                    <option value="4"> <T>{"Thursday"}</T> </option>
                    <option value="5"> <T>{"Friday"}</T> </option>
                    <option value="6"> <T>{"Saturday"}</T> </option>
                  </select>
                </label>
                <label> <T>{"Time"}</T> <input
                    type="time"
                    value={secondaryDraft.start_time}
                    onChange={(event) =>
                      setSecondaryDraft((draft) => ({
                        ...draft,
                        start_time: event.target.value,
                      }))
                    }
                  />
                </label>
                <label className="session-location-field"> <T>{"Location"}</T> <input
                    value={secondaryDraft.location}
                    onChange={(event) =>
                      setSecondaryDraft((draft) => ({
                        ...draft,
                        location: event.target.value,
                      }))
                    }
                    placeholder="Kendall Skatepark"
                  />
                </label>
              </div>
              <div className="session-editor-actions">
                <button onClick={saveSecondarySession} disabled={busy}>
                  <CalendarDays size={16} />{" "}
                  {secondarySession
                    ? "Update secondary session"
                    : "Set secondary session"}
                </button>
                {secondarySession && (
                  <button
                    className="text-button"
                    onClick={clearSecondarySession}
                    disabled={busy}
                  > <T>{"Clear secondary"}</T> </button>
                )}
              </div>
            </section>
            <section id="coach-addons" className="addon-session-editor">
              <div>
                <p className="eyebrow">
                  <span /> <T>{"Add-on reservations"}</T> </p>
                <EditableText as="h2" contentKey="coach.text.19" label={"OTHER SESSIONS RESERVED"}>{"OTHER SESSIONS RESERVED"}</EditableText>
                <EditableText as="p" contentKey="coach.text.20" label={"Reserve extra sessions requested by the family. "}>{"Reserve extra sessions requested by the family. They appear below the primary session in their portal."}</EditableText>
              </div>
              <div className="session-editor-fields">
                <label> <T>{"Schedule"}</T> <select
                    value={addonDraft.schedule_type}
                    onChange={(event) =>
                      setAddonDraft((draft) => ({
                        ...draft,
                        schedule_type: event.target.value as
                          "one_time" | "weekly",
                      }))
                    }
                  >
                    <option value="one_time"> <T>{"One-time add-on"}</T> </option>
                    <option value="weekly"> <T>{"Consistent weekly add-on"}</T> </option>
                  </select>
                </label>
                <label> <T>{"Title"}</T> <input
                    value={addonDraft.title}
                    onChange={(event) =>
                      setAddonDraft((draft) => ({
                        ...draft,
                        title: event.target.value,
                      }))
                    }
                    placeholder="MSA Add-on Session"
                  />
                </label>
                {addonDraft.schedule_type === "weekly" ? (
                  <label> <T>{"Weekly day"}</T> <select
                      value={addonDraft.weekly_day}
                      onChange={(event) =>
                        setAddonDraft((draft) => ({
                          ...draft,
                          weekly_day: event.target.value,
                        }))
                      }
                    >
                      <option value=""> <T>{"Choose a day"}</T> </option>
                      {weekDays.map((day, index) => (
                        <option value={index} key={day}>
                          {day}
                        </option>
                      ))}
                    </select>
                  </label>
                ) : (
                  <label> <T>{"Date"}</T> <input
                      type="date"
                      value={addonDraft.session_date}
                      onChange={(event) =>
                        setAddonDraft((draft) => ({
                          ...draft,
                          session_date: event.target.value,
                        }))
                      }
                    />
                  </label>
                )}
                <label> <T>{"Time"}</T> <input
                    type="time"
                    value={addonDraft.start_time}
                    onChange={(event) =>
                      setAddonDraft((draft) => ({
                        ...draft,
                        start_time: event.target.value,
                      }))
                    }
                  />
                </label>
                <label className="session-location-field"> <T>{"Location"}</T> <input
                    value={addonDraft.location}
                    onChange={(event) =>
                      setAddonDraft((draft) => ({
                        ...draft,
                        location: event.target.value,
                      }))
                    }
                    placeholder="Kendall Skatepark"
                  />
                </label>
              </div>
              <div className="session-editor-actions">
                <button onClick={saveAddonSession} disabled={busy}>
                  <CalendarDays size={16} /> <T>{"Reserve add-on"}</T> </button>
              </div>
              {addonSessions.length > 0 && (
                <div className="coach-addon-list">
                  {addonSessions.map((session) => (
                    <div className="coach-addon-row" key={session.id}>
                      <div>
                        <b>
                          {session.weekly_day !== null
                            ? `${weekDays[session.weekly_day]} · EVERY WEEK`
                            : new Date(
                                session.session_date + "T12:00:00",
                              ).toLocaleDateString(locale, {
                                weekday: "short",
                                month: "short",
                                day: "numeric",
                              })}
                        </b>
                        <span>
                          {new Date(
                            "1970-01-01T" + session.start_time,
                          ).toLocaleTimeString(locale, {
                            hour: "numeric",
                            minute: "2-digit",
                          })}{" "}
                          · {session.location}
                        </span>
                      </div>
                      <small>{session.title}</small>
                      <button
                        className="text-button"
                        onClick={() => clearAddonSession(session.id)}
                        disabled={busy}
                      > <T>{"Remove"}</T> </button>
                    </div>
                  ))}
                </div>
              )}
            </section>
            <section id="coach-note" className="coach-note-panel">
              <div>
                <p className="eyebrow">
                  <span /> <T>{"One coach note"}</T> </p>
                <EditableText as="h2" contentKey="coach.text.21" label={"Family update"}>{"Family update"}</EditableText>
                <EditableText as="p" contentKey="coach.text.22" label={"This is the single note parents see in their por"}>{"This is the single note parents see in their portal."}</EditableText>
              </div>
              <textarea
                value={overallNote}
                onChange={(event) => setOverallNote(event.target.value)}
                placeholder="What should this family know after the latest session?"
                maxLength={1200}
              />
              <button
                onClick={saveOverallNote}
                disabled={busy || !overallNote.trim()}
              >
                <Save size={16} /> <T>{"Save coach note"}</T> </button>
            </section>
            <section className="media-panel">
              <div>
                <p className="eyebrow">
                  <span /> <T>{"Permanent media"}</T> </p>
                <EditableText as="h2" contentKey="coach.text.23" label={"Add a gallery photo or video"}>{"Add a gallery photo or video"}</EditableText>
                <EditableText as="p" contentKey="coach.text.24" label={"Uploads stay linked to this skater until the fam"}>{"Uploads stay linked to this skater until the family account is deleted."}</EditableText>
              </div>
              <label className="media-upload">
                <ImagePlus size={17} />{" "}
                {mediaBusy ? "Uploading…" : "Choose photo or video"}
                <input
                  type="file"
                  accept="image/*,video/*"
                  disabled={mediaBusy}
                  onChange={uploadMedia}
                />
              </label>
              {mediaItems.length > 0 && (
                <div className="coach-media-gallery" aria-label="Saved media">
                  {mediaItems.map((item) => (
                    <figure key={item.id}>
                      {item.kind === "video" ? (
                        <video src={item.url} controls preload="metadata" />
                      ) : (
                        <img
                          src={item.url}
                          alt={item.caption || "Saved MSA session photo"}
                        />
                      )}
                      <figcaption>{item.caption || "MSA session"}</figcaption>
                    </figure>
                  ))}
                </div>
              )}
            </section>
            <section id="coach-skills" className="coach-tricks">
              <div className="coach-section-title">
                <div>
                  <p className="eyebrow">
                    <span /> <T>{"Main trick checklist"}</T> </p>
                  <EditableText as="h2" contentKey="coach.text.25" label={"Update the roadmap"}>{"Update the roadmap"}</EditableText>
                </div>
                <div className="coach-section-actions">
                  <BellRing />
                  <button
                    className="save-all-button"
                    onClick={saveAllSkills}
                    disabled={savingAll || busy || !progress.length}
                  >
                    <Save size={16} />{" "}
                    {t(savingAll ? "Saving all…" : "Save all skill updates")}
                  </button>
                </div>
                <EditableText as="p" contentKey="coach.text.26" label={"Saving automatically creates an in-app notificat"}>{"Saving automatically creates an in-app notification."}</EditableText>
              </div>
              <div className="coach-skill-tools">
                <label htmlFor="coach-skill-search">{t("Find a trick")}<input id="coach-skill-search" type="search" value={skillSearch} onChange={(event) => setSkillSearch(event.target.value)} placeholder={t("Search tricks…")} /></label>
                <label htmlFor="coach-skill-filter">{t("Filter skills")}<select id="coach-skill-filter" value={skillFilter} onChange={(event) => setSkillFilter(event.target.value as SkillFilter)}><option value="all">{t("All skills")}</option><option value="in_progress">{t("In progress")}</option><option value="completed">{t("Completed")}</option></select></label>
                <p role="status">{visibleSkills.length} / {progress.length} {t("skills shown")} · {dirtySkills.size} {t("unsaved skill updates")}</p>
              </div>
              {!visibleSkills.length && <p>{t("No tricks match these filters.")}</p>}
              <div className="coach-trick-list">
                {visibleSkills.map((item) => (
                  <article key={item.trick_id}>
                    <div className="trick-name">
                      <CheckCircle2 />
                      <b>{item.tricks?.name}</b>
                    </div>
                    <label> <T>{"Status"}</T> <select
                        value={item.status}
                        onChange={(event) =>
                          edit(item.trick_id, { status: event.target.value })
                        }
                      >
                        <option value="not_started"> <T>{"Not started"}</T> </option>
                        <option value="learning"> <T>{"Learning"}</T> </option>
                        <option value="landed"> <T>{"Landed"}</T> </option>
                        <option value="consistent"> <T>{"Consistent"}</T> </option>
                        <option value="mastered"> <T>{"Mastered"}</T> </option>
                      </select>
                    </label>
                    <label> <T>{"Progress"}</T> <b>{item.progress}%</b>
                      <input
                        type="range"
                        min="0"
                        max="100"
                        step="5"
                        value={item.progress}
                        onChange={(event) =>
                          edit(item.trick_id, {
                            progress: Number(event.target.value),
                          })
                        }
                      />
                    </label>
                    <label> <T>{"Skill note"}</T> <textarea
                        value={item.coach_note}
                        onChange={(event) =>
                          edit(item.trick_id, {
                            coach_note: event.target.value,
                          })
                        }
                        placeholder="Optional skill-specific detail"
                      />
                    </label>
                    <button onClick={() => save(item)}>
                      <Save size={16} /> <T>{"Save skill update"}</T> </button>
                  </article>
                ))}
              </div>
            </section>
            </fieldset>
          </>
        )}
        {message && (
          <div className="coach-toast" role="status">
            {t(message)}
          </div>
        )}
      </div>
    </main>
  );
}




