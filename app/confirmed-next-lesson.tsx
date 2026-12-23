"use client";
import { CalendarDays } from "lucide-react";
import {type ConfirmedLesson} from './lib/next-session';
import { useLanguage } from "./language-provider";
import "./confirmed-next-lesson.css";
export type {ConfirmedLesson} from './lib/next-session';
export default function ConfirmedNextLesson({ session }: { session: ConfirmedLesson | null }) {
  const { t, locale } = useLanguage();
  const manual=session?.confirmed_booking_id?.startsWith('manual:');
  const source=manual?'Updated by head coach':'Verified with Square';
  if (!session?.confirmed_next_at) return session?.confirmed_reviewed_at ? <div className="confirmed-next-lesson"><small>{t("NEXT CONFIRMED LESSON")}</small><p>{t(manual?"No upcoming session is set. Please check with your coach.":"No upcoming lesson was found in Square at the last review. Please confirm the next booking with your coach.")}</p><small>{t(source)}: {new Date(session.confirmed_reviewed_at).toLocaleDateString(locale,{timeZone:"America/New_York"})}</small></div> : null;
  if (Date.parse(session.confirmed_next_at) < Date.now()) return null;
  return <div className="confirmed-next-lesson">
    <div><CalendarDays size={21} aria-hidden="true" /><small>{t("NEXT CONFIRMED LESSON")}</small></div>
    <b>{new Date(session.confirmed_next_at).toLocaleString(locale,{timeZone:"America/New_York",weekday:"long",month:"short",day:"numeric",year:"numeric",hour:"numeric",minute:"2-digit"})} ET</b>
    <p>{t("Coach")}: {session.confirmed_coach?.trim() || t("Ask us")}</p>
    <p>{session.confirmed_location?.trim() || t("Ask us")}</p>
    {session.confirmed_reviewed_at && <small>{t(source)}: {new Date(session.confirmed_reviewed_at).toLocaleString(locale,{timeZone:"America/New_York",month:"short",day:"numeric",hour:"numeric",minute:"2-digit"})} ET · {t("Automatic session updates")}</small>}
  </div>;
}
