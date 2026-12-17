"use client";
import { T, useLanguage } from "../language-provider";

import Link from "next/link";
import { EditableText } from "../portal-editor";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import {
  Bell,
  CalendarPlus,
  CheckCircle2,
  Download,
  LockKeyhole,
  MessageCircle,
  Share2,
  ShoppingBag,
  Smartphone,
  Trophy,
  X,
} from "lucide-react";
import { getAccount, ParentAccount, signOut } from "../lib/auth";
import { supabase } from "../lib/supabase";
import "./dashboard.css";
import SessionCredits from "../session-credits";
import SkillChecklist from "./skill-checklist";
import FamilyMediaGallery from "./family-media-gallery";
import ConfirmedNextLesson, { type ConfirmedLesson } from "../confirmed-next-lesson";

type InstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};
type ProgressItem = {
  trick_id: string;
  status: string;
  progress: number;
  coach_note: string;
  tricks: { name: string; sort_order: number } | null;
};
type Notice = {
  id: string;
  message: string;
  created_at: string;
  is_read: boolean;
};
type CoachNote = { id: string; body: string; created_at: string };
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
  session_date: string | null;
  weekly_day: number | null;
  start_time: string;
  location: string;
  title: string;
  status: string;
};
type MediaItem = {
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
const weeklyDayLabel = (day: number | null) =>
  day === null || day === undefined
    ? "Weekly day"
    : weekDays[day] || "Weekly day";

export default function Dashboard() {
  const { t, locale, language } = useLanguage();
  const router = useRouter();
  const [account, setAccount] = useState<ParentAccount | null>(null);
  const displayedSkater = useRef<string | null>(null);
  const [loadIssue, setLoadIssue] = useState("");
  const [reloadKey, setReloadKey] = useState(0);
  const [dashboardLoading, setDashboardLoading] = useState(true);
  const [trickProgress, setTrickProgress] = useState<ProgressItem[]>([]);
  const [notifications, setNotifications] = useState<Notice[]>([]);
  const [coachNote, setCoachNote] = useState<CoachNote | null>(null);
  const [nextSession, setNextSession] = useState<NextSession | null>(null);
  const [secondarySession, setSecondarySession] = useState<NextSession | null>(
    null,
  );
  const [addonSessions, setAddonSessions] = useState<AddonSession[]>([]);
  const [mediaItems, setMediaItems] = useState<MediaItem[]>([]);
  const [toast, setToast] = useState("");
  const [installPrompt, setInstallPrompt] = useState<InstallPromptEvent | null>(
    null,
  );
  const [showInstallHelp, setShowInstallHelp] = useState(false);
  const isIos =
    typeof navigator !== "undefined" &&
    /iphone|ipad|ipod/i.test(navigator.userAgent);

  useEffect(() => {
    let active = true;
    let serial = 0;
    const slowLoad = window.setTimeout(() => {
      if (active) setLoadIssue("This is taking longer than usual. Check your connection and try again.");
    }, 15000);
    async function load() {
      const request = ++serial;
      try {
      const current = await getAccount();
      if (!active || request !== serial) return;
      if (!current) {
        router.replace("/auth/login");
        return;
      }
      if (!active) return;
      if (displayedSkater.current !== current.skaterId) {
        displayedSkater.current = current.skaterId;
        setTrickProgress([]); setNotifications([]); setCoachNote(null);
        setNextSession(null); setSecondarySession(null); setAddonSessions([]); setMediaItems([]);
      }
      setAccount(current);
      const [
        { data: progress, error: progressError },
        { data: notices, error: noticesError },
        { data: latestNote, error: noteError },
        { data: upcomingSession, error: sessionError },
        { data: recurringSecondary, error: secondaryError },
        { data: reservedSessions, error: reservedError },
        { data: mediaRows, error: mediaError },
      ] = await Promise.all([
        supabase
          .from("skater_tricks")
          .select(
            "trick_id, status, progress, coach_note, tricks(name, sort_order)",
          )
          .eq("skater_id", current.skaterId),
        supabase
          .from("notifications")
          .select("id, message, created_at, is_read")
          .order("created_at", { ascending: false })
          .limit(6),
        supabase
          .from("skater_notes")
          .select("id, body, created_at")
          .eq("skater_id", current.skaterId)
          .order("created_at", { ascending: false })
          .limit(1)
          .maybeSingle(),
        supabase
          .from("skater_next_sessions")
          .select("skater_id,session_date,weekly_day,start_time,location,title,confirmed_next_at,confirmed_coach,confirmed_location,confirmed_reviewed_at")
          .eq("skater_id", current.skaterId)
          .maybeSingle(),
        supabase
          .from("skater_secondary_sessions")
          .select("skater_id,weekly_day,start_time,location,title")
          .eq("skater_id", current.skaterId)
          .maybeSingle(),
        supabase
          .from("skater_addon_sessions")
          .select("id,session_date,weekly_day,start_time,location,title,status")
          .eq("skater_id", current.skaterId)
          .in("status", ["requested", "reserved"])
          .order("session_date")
          .order("start_time"),
        supabase
          .from("media")
          .select("id,storage_path,kind,caption,created_at")
          .eq("skater_id", current.skaterId)
          .order("created_at", { ascending: false })
          .limit(24),
      ]);
      if (!active || request !== serial) return;
      const partialError = [progressError, noticesError, noteError, sessionError, secondaryError, reservedError, mediaError].some(Boolean);
      setLoadIssue(partialError ? "Some updates could not load. Previously loaded information is kept where available. Please retry." : "");
      if (!progressError) setTrickProgress(
        ((progress || []) as unknown as ProgressItem[]).sort(
          (a, b) => (a.tricks?.sort_order || 0) - (b.tricks?.sort_order || 0),
        ),
      );
      if (!noticesError) setNotifications((notices || []) as Notice[]);
      if (!noteError) setCoachNote((latestNote || null) as CoachNote | null);
      if (!sessionError) setNextSession((upcomingSession || null) as NextSession | null);
      if (!secondaryError) setSecondarySession((recurringSecondary || null) as NextSession | null);
      if (!reservedError) setAddonSessions((reservedSessions || []) as AddonSession[]);
      if (mediaError) return;
      const signedMedia = await Promise.all(
        ((mediaRows || []) as Array<Omit<MediaItem, "url">>).map(
          async (item) => {
            const { data } = await supabase.storage
              .from("skater-media")
              .createSignedUrl(item.storage_path, 60 * 60);
            return data?.signedUrl ? { ...item, url: data.signedUrl } : null;
          },
        ),
      );
      if (!active || request !== serial) return;
      if (signedMedia.some((item) => item === null)) setLoadIssue("Some updates could not load. Previously loaded information is kept where available. Please retry.");
      setMediaItems(
        signedMedia.filter((item): item is MediaItem => item !== null),
      );
      } catch {
        if (active && request === serial) setLoadIssue("The portal could not refresh. Your saved records have not changed. Please try again.");
      } finally {
        if (active && request === serial) { setDashboardLoading(false); window.clearTimeout(slowLoad); }
      }
    }
    void load();
    const channel = supabase
      .channel("family-dashboard")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "skater_tricks" },
        load,
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "skater_notes" },
        load,
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "skater_next_sessions" },
        load,
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "skater_secondary_sessions" },
        load,
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "skater_addon_sessions" },
        load,
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "notifications" },
        load,
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "media" },
        load,
      )
      .subscribe();
    const capturePrompt = (event: Event) => {
      event.preventDefault();
      setInstallPrompt(event as InstallPromptEvent);
    };
    window.addEventListener("beforeinstallprompt", capturePrompt);
    return () => {
      active = false;
      window.clearTimeout(slowLoad);
      window.removeEventListener("beforeinstallprompt", capturePrompt);
      supabase.removeChannel(channel);
    };
  }, [router, reloadKey]);

  function notify(message: string) {
    setToast(t(message));
    window.setTimeout(() => setToast(""), 2600);
  }
  async function installApp() {
    if (!installPrompt) {
      setShowInstallHelp(true);
      return;
    }
    await installPrompt.prompt();
    const choice = await installPrompt.userChoice;
    if (choice.outcome === "accepted")
      notify("MSA Skater Portal was added to your device.");
    setInstallPrompt(null);
  }
  if (!account) return <main className="dashboard-loading"><span className="brand-mark">MSA</span><p role="status">{t(loadIssue || "Opening your family portal…")}</p>{loadIssue && <button type="button" className="button button-small" onClick={() => { setLoadIssue(""); setReloadKey((value) => value + 1); }}>{t("Try again")}</button>}<Link href="/">{t("Home")}</Link></main>;
  const childName = account.childName;

  function messageCoach() {
    const body = encodeURIComponent(
      language === "es" ? `Hola JT, tengo una pregunta sobre el progreso de ${childName} en MSA.` : `Hi JT, I have a question about ${childName}'s MSA progress.`,
    );
    window.location.href = `sms:+17863947314?body=${body}`;
  }

  function addReminder() {
    if (!nextSession) {
      notify("Your coach has not scheduled the next session yet.");
      return;
    }
    const pad = (value: number) => String(value).padStart(2, "0");
    const sessionDate =
      nextSession.weekly_day === null || nextSession.weekly_day === undefined
        ? nextSession.session_date
        : (() => {
            const date = new Date();
            const daysUntil = (nextSession.weekly_day - date.getDay() + 7) % 7;
            date.setDate(date.getDate() + daysUntil);
            return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
          })();
    if (!sessionDate) {
      notify("Your coach has not finished setting the primary session.");
      return;
    }
    const start = new Date(`${sessionDate}T${nextSession.start_time}`);
    const end = new Date(start.getTime() + 60 * 60 * 1000);
    const toIcsLocal = (date: Date) =>
      `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}T${pad(date.getHours())}${pad(date.getMinutes())}00`;
    const stamp = new Date()
      .toISOString()
      .replace(/[-:]/g, "")
      .replace(/\.\d{3}Z$/, "Z");
    const ics = [
      "BEGIN:VCALENDAR",
      "VERSION:2.0",
      "PRODID:-//Miami Skate Academy//Skater Portal//EN",
      "BEGIN:VEVENT",
      `UID:msa-${nextSession.skater_id}-${sessionDate}-${nextSession.start_time}@miamiskateacademy.com`,
      `DTSTAMP:${stamp}`,
      `DTSTART:${toIcsLocal(start)}`,
      `DTEND:${toIcsLocal(end)}`,
      `SUMMARY:${nextSession.title}`,
      `LOCATION:${nextSession.location}`,
      `DESCRIPTION:Miami Skate Academy session for ${childName}.`,
      "END:VEVENT",
      "END:VCALENDAR",
    ].join("\r\n");
    const url = URL.createObjectURL(
      new Blob([ics], { type: "text/calendar;charset=utf-8" }),
    );
    const link = document.createElement("a");
    link.href = url;
    link.download = `msa-${sessionDate}-primary-session.ics`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    notify("Calendar reminder downloaded.");
  }

  function viewMilestones() {
    document
      .getElementById("milestones")
      ?.scrollIntoView({ behavior: "smooth", block: "start" });
    notify("Showing your live milestones.");
  }

  const completedSkills = trickProgress.filter(
    (item) => item.status === "mastered" || item.progress >= 100,
  ).length;
  const overallProgress = trickProgress.length
    ? Math.round(
        trickProgress.reduce((sum, item) => sum + item.progress, 0) /
          trickProgress.length,
      )
    : 0;
  const currentFocus =
    trickProgress.find(
      (item) => item.status !== "mastered" && item.progress < 100,
    )?.tricks?.name || "Keep rolling and building consistency";
  const checklistCoachNote =
    coachNote?.body ||
    "Your coach will add one overall checklist note after the next session.";
  const sessionDay = nextSession
    ? t(weeklyDayLabel(nextSession.weekly_day)).toUpperCase()
    : t("TBD");
  const sessionTime = nextSession
    ? new Date("1970-01-01T" + nextSession.start_time).toLocaleTimeString(
        locale,
        { hour: "numeric", minute: "2-digit" },
      )
    : t("Set by your coach");

  return (
    <main className="dashboard">
      <nav className="dash-nav">
        <Link href="/" className="brand-lockup">
          <span className="brand-mark"> <T>{"MSA"}</T> </span>
          <span>
            <EditableText as="b" contentKey="dashboard.text.0" label="MIAMI SKATE">{"MIAMI SKATE"}</EditableText>
            <EditableText as="small" contentKey="dashboard.text.1" label="SKATER PORTAL">{"SKATER PORTAL"}</EditableText>
          </span>
        </Link>
        <div className="dash-user">
          <button className="install-nav-button" onClick={installApp}>
            <Download size={16} /> <T>{"Install app"}</T> </button>
          <span>{account.parentName}</span>
          <button
            onClick={async () => {
              await signOut();
              router.push("/");
            }}
          > <T>{"Sign out"}</T> </button>
        </div>
      </nav>
      <div className="dash-main">
        {loadIssue && <div className="dashboard-load-alert" role="alert"><p>{t(loadIssue)}</p><button type="button" onClick={() => { setLoadIssue(""); setDashboardLoading(true); setReloadKey((value) => value + 1); }}>{t("Try again")}</button></div>}
        <header className="dash-greeting">
          <div>
            <p className="eyebrow">
              <span /> <T>{"Family dashboard"}</T> </p>
            <h1> <T>{"HEY,"}</T> {account.parentName.split(" ")[0]}!</h1>
            <p> <T>{"Here's what's happening with"}</T> {account.childName} <T>{"at MSA."}</T> </p>
          </div>
          <a
            className="button button-small"
            href={
              "sms:+17863947314?body=" +
              encodeURIComponent(
                (language === "es" ? "Hola JT, quisiera reservar una sesión para " : "Hi JT, I would like to book a skate session for ") +
                  account.childName +
                  ".",
              )
            }
          > <T>{"Book a session"}</T> </a>
        </header>
        <nav className="dashboard-jump-nav" aria-label={t("Dashboard sections")}>
          {[["credits", "Session credits"], ["schedule", "YOUR SCHEDULE"], ["skills", "Main trick checklist"], ["gallery", "Gallery"], ["updates", "Notifications"]].map(([id, label]) => <a key={id} href={`#${id}`}>{t(label)}</a>)}
        </nav>
        {dashboardLoading && <p className="dashboard-refresh-status" role="status">{t("Loading your latest updates…")}</p>}
        <section className="install-app-card">
          <div className="install-app-icon">
            <Smartphone />
          </div>
          <div>
            <EditableText as="small" contentKey="dashboard.text.2" label="NEW">{"NEW"}</EditableText>
            <EditableText as="b" contentKey="dashboard.text.3" label="Take the MSA portal with you">{"Take the MSA portal with you"}</EditableText>
            <span> <T>{"Install it on your home screen for quick access to every update."}</T> </span>
          </div>
          <button className="button button-small" onClick={installApp}>
            <Download size={17} /> <T>{"Install"}</T> </button>
        </section>
        <section className="dashboard-grid">
          <div id="credits" className="dashboard-credit-section"><SessionCredits key={account.skaterId} skaterId={account.skaterId} /></div>
          <div id="schedule" className="dash-card live-next-session">
            <div className="card-heading-row">
              <div>
                <EditableText as="small" contentKey="dashboard.text.4" label="YOUR SCHEDULE">{"YOUR SCHEDULE"}</EditableText>
                <EditableText as="h2" contentKey="dashboard.text.5" label="Next sessions">{"Next sessions"}</EditableText>
              </div>
              <CalendarPlus />
            </div>
            <ConfirmedNextLesson session={nextSession} skaterId={account.skaterId} />
            {nextSession ? (
              <div className="primary-session-block">
                <div className="session-label"> <T>{"PRIMARY SESSION"}</T> </div>
                <div className="session-info">
                  <div>
                    <div className="session-date">
                      {sessionDay} <T>{"· EVERY WEEK"}</T> </div>
                    <p>
                      {sessionTime} · {nextSession.location}
                    </p>
                    <b>{nextSession.title}</b>
                  </div>
                  <CheckCircle2 size={48} />
                </div>
              </div>
            ) : (
              <div className="session-empty">
                <EditableText as="p" contentKey="dashboard.text.6" label="Your primary session is not scheduled yet.">{"Your primary session is not scheduled yet."}</EditableText>
                <span> <T>{"Check back here for the weekly day, time, and location."}</T> </span>
              </div>
            )}
            {secondarySession && (
              <div className="secondary-session-block">
                <div className="session-label"> <T>{"SECONDARY SESSION"}</T> </div>
                <div className="session-info">
                  <div>
                    <div className="session-date">
                      {t(weeklyDayLabel(
                        secondarySession.weekly_day,
                      )).toUpperCase()}{" "} <T>{"· EVERY WEEK"}</T> </div>
                    <p>
                      {new Date(
                        "1970-01-01T" + secondarySession.start_time,
                      ).toLocaleTimeString(locale, {
                        hour: "numeric",
                        minute: "2-digit",
                      })}{" "}
                      · {secondarySession.location}
                    </p>
                    <b>{secondarySession.title}</b>
                  </div>
                  <CheckCircle2 size={40} />
                </div>
              </div>
            )}
            {addonSessions.length > 0 && (
              <div className="reserved-sessions">
                <div className="session-label"> <T>{"OTHER SESSIONS RESERVED"}</T> </div>
                {addonSessions.map((session) => {
                  const time = new Date(
                    "1970-01-01T" + session.start_time,
                  ).toLocaleTimeString(locale, {
                    hour: "numeric",
                    minute: "2-digit",
                  });
                  return (
                    <div className="reserved-session-row" key={session.id}>
                      <div>
                        <b>
                          {session.weekly_day !== null
                            ? `${t(weeklyDayLabel(session.weekly_day))} ${t("· EVERY WEEK")}`
                            : new Date(
                                session.session_date + "T12:00:00",
                              ).toLocaleDateString(locale, {
                                weekday: "short",
                                month: "short",
                                day: "numeric",
                              })}
                        </b>
                        <span>
                          {time} · {session.location}
                        </span>
                      </div>
                      <small>
                        {session.status === "requested"
                          ? t("Requested")
                          : session.title}
                      </small>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
          <div className="dash-card next-session">
            <EditableText as="h2" contentKey="dashboard.text.7" label="Next session">{"Next session"}</EditableText>
            <div className="session-info">
              <div>
                <div className="session-date"> <T>{"SAT 15"}</T> </div>
                <EditableText as="p" contentKey="dashboard.text.8" label="10:00 AM · Kendall Skatepark">{"10:00 AM · Kendall Skatepark"}</EditableText>
                <EditableText as="b" contentKey="dashboard.text.9" label="MSA Member Session">{"MSA Member Session"}</EditableText>
              </div>
              <CheckCircle2 size={48} />
            </div>
          </div>
          <div className="dash-card">
            <EditableText as="h2" contentKey="dashboard.text.10" label="Skater profile">{"Skater profile"}</EditableText>
            <p>
              <b>{account.childName}</b>
            </p>
            <EditableText as="p" contentKey="dashboard.text.11" label="Active MSA member · All set" className="muted">{"Active MSA member · All set"}</EditableText>
            <div className="profile-focus">
              <EditableText as="small" contentKey="dashboard.text.12" label="CURRENT FOCUS">{"CURRENT FOCUS"}</EditableText>
              <b>{t(currentFocus)}</b>
            </div>
          </div>
          <div id="milestones" className="dash-card progress-summary">
            <div className="card-heading-row">
              <div>
                <EditableText as="small" contentKey="dashboard.text.13" label="MSA PROGRESSION">{"MSA PROGRESSION"}</EditableText>
                <EditableText as="h2" contentKey="dashboard.text.14" label="Your path">{"Your path"}</EditableText>
              </div>
              <Trophy />
            </div>
            <div className="summary-metrics">
              <div>
                <b>{overallProgress}%</b>
                <span> <T>{"overall progress"}</T> </span>
              </div>
              <div>
                <b>
                  {completedSkills}/{trickProgress.length || 0}
                </b>
                <span> <T>{"skills mastered"}</T> </span>
              </div>
            </div>
            <div className="summary-bar">
              <span style={{ width: overallProgress + "%" }} />
            </div>
            <EditableText as="p" contentKey="dashboard.text.15" label="Your coach updates this roadmap after each sessi" className="muted">{"Your coach updates this roadmap after each session."}</EditableText>
          </div>
          <div id="skills" className="dash-card trick-card">
            <div className="card-heading-row">
              <div>
                <EditableText as="small" contentKey="dashboard.text.16" label="LIVE SKATER ROADMAP">{"LIVE SKATER ROADMAP"}</EditableText>
                <EditableText as="h2" contentKey="dashboard.text.17" label="Main trick checklist">{"Main trick checklist"}</EditableText>
              </div>
              <Trophy />
            </div>
            <SkillChecklist skills={trickProgress} />
            <div className="checklist-coach-note">
              <MessageCircle size={18} />
              <div>
                <small> <T>{"COACH NOTE"}</T> {coachNote
                    ? " · " +
                      new Date(coachNote.created_at).toLocaleDateString(locale)
                    : ""}
                </small>
                <p>{coachNote?.body || t(checklistCoachNote)}</p>
              </div>
            </div>
            <p className="coach-lock">
              <LockKeyhole size={15} /> <T>{"Progress is updated live by your MSA coach after sessions."}</T> </p>
          </div>
          <div id="gallery" className="dash-card media-gallery-card">
            <div className="card-heading-row">
              <div>
                <EditableText as="small" contentKey="dashboard.text.18" label="SESSION MEDIA">{"SESSION MEDIA"}</EditableText>
                <EditableText as="h2" contentKey="dashboard.text.19" label="Gallery">{"Gallery"}</EditableText>
              </div>
              <span className="media-count">{mediaItems.length} <T>{"saved"}</T> </span>
            </div>
            {mediaItems.length ? (
              <FamilyMediaGallery items={mediaItems} />
            ) : (
              <EditableText as="p" contentKey="dashboard.text.20" label="Your coach's photos and videos will appear here " className="muted">{"Your coach's photos and videos will appear here after they upload them."}</EditableText>
            )}
          </div>
          <div id="updates" className="dash-card notification-card">
            <div className="card-heading-row">
              <div>
                <EditableText as="small" contentKey="dashboard.text.21" label="COACH UPDATES">{"COACH UPDATES"}</EditableText>
                <EditableText as="h2" contentKey="dashboard.text.22" label="Notifications">{"Notifications"}</EditableText>
              </div>
              <Bell />
            </div>
            {notifications.length ? (
              <div className="notification-list">
                {notifications.map((notice) => (
                  <div
                    className={
                      "notification-row " + (notice.is_read ? "" : "unread")
                    }
                    key={notice.id}
                  >
                    <span />
                    <div>
                      <b>{notice.message}</b>
                      <small>
                        {new Date(notice.created_at).toLocaleDateString(locale)}
                      </small>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <EditableText as="p" contentKey="dashboard.text.23" label="New coach updates will appear here automatically" className="muted">{"New coach updates will appear here automatically."}</EditableText>
            )}
          </div>
          <div className="dash-card">
            <EditableText as="h2" contentKey="dashboard.text.24" label="Quick actions">{"Quick actions"}</EditableText>
            <div className="quick-actions">
              <button onClick={messageCoach}>
                <MessageCircle size={20} /> <T>{"Message coach"}</T> </button>
              <button onClick={addReminder}>
                <CalendarPlus size={20} /> <T>{"Add reminder"}</T> </button>
              <button onClick={viewMilestones}>
                <CheckCircle2 size={20} /> <T>{"View milestones"}</T> </button>
              <button
                onClick={() =>
                  window.open(
                    "https://www.yointcounty.com/collections/skate-lessons",
                    "_blank",
                  )
                }
              >
                <ShoppingBag size={20} /> <T>{"MSA gear"}</T> </button>
            </div>
          </div>
        </section>
      </div>
      {showInstallHelp && (
        <div
          className="modal-backdrop"
          role="presentation"
          onClick={() => setShowInstallHelp(false)}
        >
          <section
            className="install-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="install-title"
            onClick={(event) => event.stopPropagation()}
          >
            <button
              className="modal-close"
              aria-label="Close install instructions"
              onClick={() => setShowInstallHelp(false)}
            >
              <X />
            </button>
            <div className="install-app-icon">
              <Smartphone />
            </div>
            <p className="eyebrow">
              <span /> <T>{"Install MSA"}</T> </p>
            <EditableText as="h2" contentKey="dashboard.text.25" label="ADD IT TO YOUR HOME SCREEN." id="install-title">{"ADD IT TO YOUR HOME SCREEN."}</EditableText>
            {isIos ? (
              <ol>
                <li> <T>{"Tap the"}</T> <EditableText as="b" contentKey="dashboard.text.26" label="Share">{"Share"}</EditableText> <T>{"button"}</T> <Share2 size={17} />.
                </li>
                <li> <T>{"Scroll and choose"}</T> <EditableText as="b" contentKey="dashboard.text.27" label="Add to Home Screen">{"Add to Home Screen"}</EditableText>.
                </li>
                <li> <T>{"Tap"}</T> <EditableText as="b" contentKey="dashboard.text.28" label="Add">{"Add"}</EditableText>.
                </li>
              </ol>
            ) : (
              <ol>
                <li> <T>{"Open your browser menu."}</T> </li>
                <li> <T>{"Choose"}</T> <EditableText as="b" contentKey="dashboard.text.29" label="Install app">{"Install app"}</EditableText> <T>{"or"}</T> <EditableText as="b" contentKey="dashboard.text.30" label="Add to Home screen">{"Add to Home screen"}</EditableText>.
                </li>
                <li> <T>{"Confirm"}</T> <EditableText as="b" contentKey="dashboard.text.31" label="Install">{"Install"}</EditableText>.
                </li>
              </ol>
            )}
            <EditableText as="p" contentKey="dashboard.text.32" label="The MSA icon will appear with your other apps an" className="muted">{"The MSA icon will appear with your other apps and open directly to the portal."}</EditableText>
          </section>
        </div>
      )}
      {toast && (
        <div className="toast" role="status">
          {t(toast)}
        </div>
      )}
    </main>
  );
}


