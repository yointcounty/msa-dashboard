"use client";
import {useState} from 'react';
import Link from 'next/link';
import {supabase} from '../../lib/supabase';
export default function SquareNotifications(){
 const [key,setKey]=useState(''),[message,setMessage]=useState(''),[busy,setBusy]=useState(false);
 async function save(){setBusy(true);try{const {error}=await supabase.rpc('save_square_booking_signature',{p_key:key.trim()});if(error)throw error;setKey('');setMessage('Booking notifications connected securely. No charges or credit changes.');}catch{setMessage('Could not save. Sign in as head coach and check the signature key.');}finally{setBusy(false);}}
 return <main style={{maxWidth:640,margin:'48px auto',padding:24,color:'#10221b',background:'#fff',borderRadius:20}}><Link href="/coach">← Coach portal</Link><h1>Square booking notifications</h1><p>Head-coach-only setup for the existing MSA Square app. This key verifies booking notifications. It cannot create a charge or change an appointment.</p><label>Booking signature key<input aria-label="Booking signature key" type="password" autoComplete="off" value={key} onChange={e=>setKey(e.target.value)} style={{width:'100%',padding:12,margin:'12px 0'}} /></label><button disabled={busy||!key} onClick={save}>Connect booking notifications</button><p role="status">{message}</p></main>;
}
