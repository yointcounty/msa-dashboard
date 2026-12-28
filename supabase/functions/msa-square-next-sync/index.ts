import {createClient} from 'npm:@supabase/supabase-js@2.112.1';
import {nextLessons} from '../msa-square-sync/square-next-lesson.ts';
import {calendarBookings} from '../msa-square-sync/square-calendar.ts';
import {verifySquare,mergeLiveBookings,calendarCacheInput,bookingObservations} from './live-bookings.ts';
import {squareCustomerLinks} from '../msa-square-sync/square-customer-links.ts';
const db=createClient(Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,{auth:{persistSession:false,autoRefreshToken:false}});
const notification='https://epanlocaznmaydpnzomr.supabase.co/functions/v1/msa-square-next-sync';
async function rpc(name:string,action:string,payload:any={}){const {data,error}=await db.rpc(name,{p_action:action,p_payload:payload});if(error)throw new Error('Session storage unavailable');return data;}
const live=(a:string,p:any={})=>rpc('msa_square_server_live',a,p);
async function refresh(){
 const run=await live('begin');if(!run)return {status:'already_running'};
 try{
  let token=await rpc('msa_square_server_connection','get');
  if(!token.access_token)throw new Error('Square connection unavailable');
  if(Date.parse(token.expires_at)-Date.now()<7*86400000){
   const r=await fetch('https://connect.squareup.com/oauth2/token',{method:'POST',headers:{'Content-Type':'application/json','Square-Version':'2026-11-18'},body:JSON.stringify({client_id:'sq0idp-xBUSf-XNPO19vHeIIl4CeQ',refresh_token:token.refresh_token,grant_type:'refresh_token'})});
   if(!r.ok)throw new Error('Square connection needs attention');token={...token,...await r.json()};await rpc('msa_square_server_connection','save',token);
  }
  // Intentionally GET-only. No Square appointment, payment, invoice, or charge writes.
  async function square(path:string){const r=await fetch('https://connect.squareup.com/v2'+path,{headers:{Authorization:`Bearer ${token.access_token}`,'Square-Version':'2026-11-18'},signal:AbortSignal.timeout(15000)});if(!r.ok)throw new Error('Square appointments unavailable');return r.json();}
  const config=await rpc('msa_square_server_next_lessons','config'),ledger=await rpc('msa_square_server_ledger','config'),calendar=await rpc('msa_square_server_calendar','config');
  const now=Date.now(),end=now+100*86400000,bookings:any[]=[];
  for(let from=now-86400000;from<end;from+=30*86400000){
   let cursor='';for(let page=0;page<100;page++){
    const path=`/bookings?limit=100&start_at_min=${encodeURIComponent(new Date(from).toISOString())}&start_at_max=${encodeURIComponent(new Date(Math.min(end,from+30*86400000)).toISOString())}${cursor?'&cursor='+encodeURIComponent(cursor):''}`;
    const data=await square(path);bookings.push(...data.bookings||[]);if(!data.cursor)break;if(cursor===data.cursor||page===99)throw new Error('Incomplete Square appointments');cursor=data.cursor;
   }
  }
  let recurring=0,cacheHits=0,calendarUnmatched=0;
  const ids=[...new Set([...config.families.map((a:any)=>a.customer_id),...config.coaches.map((c:any)=>c.square_customer_id).filter(Boolean)])];
  const customerLinks=squareCustomerLinks(await Promise.all(ids.map(async(id:any)=>({requestedId:id,customer:(await square('/customers/'+encodeURIComponent(id))).customer}))));
  if(calendar.feeds.length){
   const customers=customerLinks.customers;
   const exports=await Promise.all(calendar.feeds.map(async(feed:any)=>{
    const url=new URL(feed.url);if(url.origin!=='https://calendar.google.com'||!/^\/calendar\/ical\/[^/]+\/private-[a-zA-Z0-9]+\/basic\.ics$/.test(url.pathname)||url.search)throw new Error('Invalid calendar configuration');
    let r:Response;try{r=await fetch(url,{redirect:'error',signal:AbortSignal.timeout(15000)});}catch{throw new Error('Calendar export unavailable');}if(!r.ok)throw new Error('Calendar export unavailable');
    const text=await r.text();
    const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode('sync-health-v1|'+calendarCacheInput(text,customers,config.families,config.coaches,calendar.holds,now)))),v=>v.toString(16).padStart(2,'0')).join('');
    const {data:cached,error:readError}=await db.rpc('msa_square_next_calendar_cache',{p_action:'get',p_coach:feed.coach});if(readError)throw new Error('Calendar cache unavailable');
    if(cached.digest===digest){cacheHits++;calendarUnmatched+=Number(cached.unmatched||0);return cached.bookings;}
    const previous=[...new Map([...ledger.bookings,...cached.bookings||[]].map((b:any)=>[b.id,b])).values()];
    const parsed=calendarBookings(text,feed,customers,ledger.accounts,config.coaches,calendar.holds,previous,now);calendarUnmatched+=parsed.unmatched;
    const rows=parsed.bookings;
    const {error:saveError}=await db.rpc('msa_square_next_calendar_cache',{p_action:'save',p_coach:feed.coach,p_digest:digest,p_bookings:rows,p_unmatched:parsed.unmatched});if(saveError)throw new Error('Calendar cache unavailable');
    return rows;
   }));
   for(const rows of exports){bookings.push(...rows);recurring+=rows.length;}
  }
  const events=await live('events');
  const current=mergeLiveBookings(customerLinks.bookings(bookings),customerLinks.bookings(events.bookings));
  const projection=nextLessons(config.families,current,config.coaches,Date.now());
  await rpc('msa_square_server_next_lessons','commit',{rows:projection.rows,observed_bookings:bookingObservations(current)});
  const summary={families:projection.rows.length,next_sessions:projection.rows.filter((r:any)=>r.confirmed_next_at).length,recurring,calendar_cache_hits:cacheHits,calendar_unmatched:calendarUnmatched,coach_reviews:projection.review.length,session_reviews:projection.review};
  await live('finish',{id:run.id,status:'success',summary});return {status:'success',...summary};
 }catch{await live('finish',{id:run.id,status:'failed',summary:{error:'Session refresh failed; last saved session details preserved.'}});throw new Error('Session refresh unavailable');}
}
Deno.serve(async(req:Request)=>{
 if(req.method!=='POST')return new Response('Method not allowed',{status:405});
 try{
  const key=await rpc('msa_square_server_job','key');
  if(req.headers.get('authorization')===`Bearer ${key.key}`){
   const options=await req.json().catch(()=>({}));
   if(options.retry===true){const {data,error}=await db.rpc('msa_square_next_due');if(error)throw new Error('Retry status unavailable');if(!data)return Response.json({status:'idle'});}
   return Response.json(await refresh());
  }
  if(Number(req.headers.get('content-length')||0)>1048576)return new Response('Too large',{status:413});
  const body=await req.text();if(body.length>1048576)return new Response('Too large',{status:413});
  const config=await live('config'),signature=req.headers.get('x-square-hmacsha256-signature')||'';
  if(!config.signature_key||!await verifySquare(body,signature,config.signature_key,notification))return new Response('Invalid signature',{status:403});
  const event=JSON.parse(body);
  const received=await live('receive',event);
  if(received.accepted&&!received.duplicate)EdgeRuntime.waitUntil(refresh().catch(()=>{}));
  return Response.json({received:true,ignored:!!received.ignored});
 }catch{return new Response('Session update unavailable',{status:503});}
});
