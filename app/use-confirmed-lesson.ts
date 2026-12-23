"use client";
import {useEffect,useState} from 'react';
import {supabase} from './lib/supabase';
import {type ConfirmedLesson} from './lib/next-session';
export function useConfirmedLesson(skaterId:string){
 const [snapshot,setSnapshot]=useState<{id:string;session:ConfirmedLesson|null}|null>(null);
 const [revision,setRevision]=useState(0);
 useEffect(()=>{
  if(!skaterId)return;
  let active=true,serial=0;
  const load=async()=>{const request=++serial;const {data,error}=await supabase.from('skater_square_next_lessons').select('confirmed_next_at,confirmed_booking_id,confirmed_coach,confirmed_location,confirmed_reviewed_at').eq('skater_id',skaterId).maybeSingle();if(active&&request===serial&&!error)setSnapshot({id:skaterId,session:data});};
  const refresh=()=>void load().catch(()=>{});refresh();
  window.addEventListener('focus',refresh);
  const channel=supabase.channel(`next-lesson:${skaterId}`).on('postgres_changes',{event:'*',schema:'public',table:'skater_square_next_lessons',filter:`skater_id=eq.${skaterId}`},refresh).subscribe();
  const timer=window.setInterval(refresh,15000);
  return()=>{active=false;window.removeEventListener('focus',refresh);window.clearInterval(timer);void supabase.removeChannel(channel);};
 },[skaterId,revision]);
 return {session:snapshot?.id===skaterId?snapshot.session:null,loading:!!skaterId&&snapshot?.id!==skaterId,refresh:()=>setRevision(v=>v+1)};
}
