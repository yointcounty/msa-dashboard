"use client";
import {useCallback,useEffect,useRef,useState} from 'react';
import {supabase} from '../lib/supabase';
import {useLanguage} from '../language-provider';
import {syncHealthLabel,refreshFinished,type SyncHealth} from '../lib/sync-health';
import './sync-health-panel.css';
export default function SyncHealthPanel({skaterId}:{skaterId:string}){
 const {t,locale}=useLanguage();
 const [data,setData]=useState<SyncHealth|null>(null),[open,setOpen]=useState(false),[busy,setBusy]=useState(false),[waiting,setWaiting]=useState(0),[message,setMessage]=useState(''),[denied,setDenied]=useState(false);
 const serial=useRef(0);
 const load=useCallback(async()=>{const request=++serial.current;const {data,error}=await supabase.rpc('coach_session_sync',{p_action:'status',p_skater_id:skaterId});if(request!==serial.current)return;if(error){if(error.code==='42501')setDenied(true);else setMessage('Sync status could not load. Saved information is unchanged.');return;}setData(data as SyncHealth);return data as SyncHealth;},[skaterId]);
 useEffect(()=>{void load().catch(()=>setMessage('Sync status could not load. Saved information is unchanged.'));return()=>{serial.current++;};},[load]);
 useEffect(()=>{if(!open&&!waiting)return;const timer=window.setInterval(()=>{void load().then(current=>{if(current&&waiting&&refreshFinished(current,waiting,Date.parse(current.checked_at))){setWaiting(0);setMessage(current.latest_run.status==='success'&&current.latest_run.finished_at&&Date.parse(current.latest_run.finished_at)>=waiting?'Sessions refreshed. Credits and payments were not changed.':'Refresh needs attention. Last saved session details are preserved.');}}).catch(()=>setMessage('Sync status could not load. Saved information is unchanged.'));},5000);return()=>window.clearInterval(timer);},[open,waiting,load]);
 async function refresh(){setBusy(true);setMessage('Requesting a session-only refresh…');try{const {data:result,error}=await supabase.rpc('coach_session_sync',{p_action:'refresh',p_skater_id:skaterId});if(error)throw error;if(result.status==='cooldown'){setMessage('A refresh was just requested. Please wait 30 seconds before trying again.');}else{setWaiting(Date.parse(result.requested_at));setMessage(result.status==='already_running'?'A session refresh is already in progress.':'Refreshing all linked families. This can take a moment.');}await load();}catch{setMessage('Could not request a refresh. Saved sessions and credits are unchanged.');}finally{setBusy(false);}}
 const date=(value:string|null)=>value?new Date(value).toLocaleString(locale,{timeZone:'America/New_York',month:'short',day:'numeric',hour:'numeric',minute:'2-digit'})+' ET':t('Not yet');
 if(denied)return null;
 const label=syncHealthLabel(data,data?.checked_at?Date.parse(data.checked_at):Date.now());
 return <details className="coach-sync-health" onToggle={e=>setOpen(e.currentTarget.open)}>
  <summary><span>{t('Sync health')}</span><small className={label==='Needs attention'?'sync-health-warning':''}>{t(label)}</small></summary>
  <div className="sync-health-body">
   <p>{t('Session details only. This panel never changes credits or creates charges.')}</p>
   {data&&<>
    <dl><div><dt>{t('Last successful update')}</dt><dd>{date(data.last_success_at)}</dd></div><div><dt>{t('Booking notifications')}</dt><dd>{t(data.notifications_configured?'Configured':'Needs setup')}</dd></div><div><dt>{t('Last booking notification')}</dt><dd>{date(data.last_notification_at)}</dd></div></dl>
    {!data.selected_linked&&<p>{t('This skater is not linked to Square. Existing information is unchanged.')}</p>}
    {data.pending_notifications>0&&<p>{data.pending_notifications} · {t('Booking updates waiting to be checked')}</p>}
    {['failed','interrupted'].includes(data.latest_run.status)&&<p className="sync-health-warning">{t('The latest refresh did not finish. Last saved session details are preserved.')}</p>}
    {data.coach_reviews>0&&<p className="sync-health-warning">{data.coach_reviews} · {t('Session coaches need review in Square.')}</p>}
    {data.review_items.map((item,i)=><p key={i}>{data.families.find(f=>f.skater_id===item.skater_id)?.name||t('Family')} · {t('Coach assignment needs review.')}</p>)}
    {data.calendar_unmatched>0&&<p>{data.calendar_unmatched} · {t('Calendar entries were not matched to a portal family. These may be non-members; they were not assigned or charged.')}</p>}
    <div className="sync-health-families" aria-label={t('Family sync status')}>{data.families.map(f=><div key={f.skater_id}><b>{f.name}</b><span>{date(f.last_checked)} · {t(f.coach_missing?'Coach needs review':f.has_booking?'Booking found':'No upcoming booking')}</span></div>)}</div>
   </>}
   <button type="button" onClick={()=>void refresh()} disabled={busy||!!waiting||!data}>{t(busy||waiting?'Refreshing…':'Refresh sessions now')}</button>
   <p role="status" aria-live="polite">{t(message)}</p>
   <small>{t('Recurring bookings depend on Square’s calendar export and may arrive later. A refresh cannot speed up Square’s export.')}</small>
  </div>
 </details>;
}
