"use client";
import { useState } from 'react';
import Link from 'next/link';
import {supabase} from '../../lib/supabase';
export default function CalendarConnect(){
 const [url,setUrl]=useState(''),[coach,setCoach]=useState('JT'),[message,setMessage]=useState(''),[busy,setBusy]=useState(false);
 async function save(){setBusy(true);setMessage('Saving securely…');try{const {error}=await supabase.rpc('save_square_calendar_feed',{p_coach:coach,p_url:url.trim()});if(error)throw error;setUrl('');setMessage('Private feed saved securely. The daily sync can now read this calendar.');}catch{setMessage('Could not save. Sign in as the head coach and check the private iCal address.');}finally{setBusy(false);}}
 return <main style={{maxWidth:640,margin:'48px auto',padding:24,color:'#10221b',background:'#fff',borderRadius:20}}><Link href="/coach">← Coach portal</Link><h1>Connect a Square calendar</h1><p>Head-coach-only setup. Paste the secret iCal address from the matching Square-exported Google calendar. It is encrypted in storage, never published, and only permits reading appointments. Never use a personal calendar.</p><label>Assigned coach<select aria-label="Assigned coach" value={coach} onChange={e=>setCoach(e.target.value)}>{['JT','Chris','Anthony Salgado','Andrew','Nicole','Yamil Cerpas'].map(c=><option key={c}>{c}</option>)}</select></label><label>Private calendar feed<input aria-label="Private calendar feed" type="password" autoComplete="off" value={url} onChange={e=>setUrl(e.target.value)} style={{width:'100%',padding:12,margin:'12px 0'}} /></label><button disabled={busy||!url} onClick={save}>Save private feed</button><p role="status">{message}</p></main>;
}
