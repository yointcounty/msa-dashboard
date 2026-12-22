"use client";
import { CalendarDays } from "lucide-react";
import { useEffect, useState } from "react";
import { supabase } from "./lib/supabase";
import { useLanguage } from "./language-provider";
import "./confirmed-next-lesson.css";
export type ConfirmedLesson = { confirmed_next_at?: string | null; confirmed_coach?: string; confirmed_location?: string; confirmed_reviewed_at?: string | null };
export default function ConfirmedNextLesson({ session: fallback, skaterId }: { session: ConfirmedLesson | null; skaterId: string }) {
  const { t, locale } = useLanguage();
  const [snapshot, setSnapshot] = useState<{id:string;session:ConfirmedLesson|null}|null>(null);
  useEffect(() => {
    let active=true;
    const load=async()=>{
      const {data,error}=await supabase.from("skater_square_next_lessons").select("confirmed_next_at,confirmed_coach,confirmed_location,confirmed_reviewed_at").eq("skater_id",skaterId).maybeSingle();
      if(active)setSnapshot({id:skaterId,session:error?null:(data||fallback)});
    };
    void load().catch(()=>{if(active)setSnapshot({id:skaterId,session:null});});
    const refresh=()=>void load().catch(()=>{});
    window.addEventListener("focus",refresh);
    const channel=supabase.channel(`next-lesson:${skaterId}`).on("postgres_changes",{event:"*",schema:"public",table:"skater_square_next_lessons",filter:`skater_id=eq.${skaterId}`},refresh).subscribe();
    const timer=window.setInterval(refresh,15000);
    return ()=>{active=false;window.removeEventListener("focus",refresh);window.clearInterval(timer);void supabase.removeChannel(channel);};
  },[skaterId,fallback]);
  const session=snapshot?.id===skaterId?snapshot.session:null;
  if (!session?.confirmed_next_at) return session?.confirmed_reviewed_at ? <div className="confirmed-next-lesson"><small>{t("NEXT CONFIRMED LESSON")}</small><p>{t("No upcoming lesson was found in Square at the last review. Please confirm the next booking with your coach.")}</p><small>{t("Verified with Square")}: {new Date(session.confirmed_reviewed_at).toLocaleDateString(locale,{timeZone:"America/New_York"})}</small></div> : null;
  if (Date.parse(session.confirmed_next_at) < Date.now()) return null;
  return <div className="confirmed-next-lesson">
    <div><CalendarDays size={21} aria-hidden="true" /><small>{t("NEXT CONFIRMED LESSON")}</small></div>
    <b>{new Date(session.confirmed_next_at).toLocaleString(locale,{timeZone:"America/New_York",weekday:"long",month:"short",day:"numeric",year:"numeric",hour:"numeric",minute:"2-digit"})} ET</b>
    <p>{t("Coach")}: {session.confirmed_coach?.trim() || t("Ask us")}</p>
    <p>{session.confirmed_location?.trim() || t("Ask us")}</p>
    {session.confirmed_reviewed_at && <small>{t("Verified with Square")}: {new Date(session.confirmed_reviewed_at).toLocaleString(locale,{timeZone:"America/New_York",month:"short",day:"numeric",hour:"numeric",minute:"2-digit"})} ET · {t("Automatic session updates")}</small>}
  </div>;
}
