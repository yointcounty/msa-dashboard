import { createClient } from "npm:@supabase/supabase-js@2.112.1";
import {purchaseCredits,reconcile,isCanceled} from './square-credit-core.ts';
import {nextLessons} from './square-next-lesson.ts';
import {calendarBookings} from './square-calendar.ts';
import {mergeLiveBookings,bookingObservations} from '../msa-square-next-sync/live-bookings.ts';
import {squareCustomerLinks} from './square-customer-links.ts';
const db=createClient(Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,{auth:{persistSession:false,autoRefreshToken:false}});
async function rpc(name:string,action:string,payload:Record<string,unknown>={}){const {data,error}=await db.rpc(name,{p_action:action,p_payload:payload});if(error)throw new Error('Storage '+error.code);return data;}
const job=(a:string,p:Record<string,unknown>={})=>rpc('msa_square_server_job',a,p);
const connection=(a:string,p:Record<string,unknown>={})=>rpc('msa_square_server_connection',a,p);
const ledger=(a:string,p:Record<string,unknown>={})=>rpc('msa_square_server_ledger',a,p);
Deno.serve(async(req:Request)=>{
 let run:any;
 try{
  if(req.method!=='POST')return new Response('Method not allowed',{status:405});
  const key=await job('key');
  if(req.headers.get('authorization')!==`Bearer ${key.key}`)return new Response('Unauthorized',{status:401});
  const preview=(await req.json().catch(()=>({}))).preview===true;
  run=await job('begin'); if(!run)return Response.json({status:'already_running'});
  let token=await connection('get');
  if(!token.access_token)throw new Error('Square authorization is missing');
  if(new Date(token.expires_at).getTime()-Date.now()<7*86400000){
   const r=await fetch('https://connect.squareup.com/oauth2/token',{method:'POST',headers:{'Content-Type':'application/json','Square-Version':'2026-11-18'},body:JSON.stringify({client_id:'sq0idp-xBUSf-XNPO19vHeIIl4CeQ',refresh_token:token.refresh_token,grant_type:'refresh_token'})});
   if(!r.ok)throw new Error('Square authorization needs reconnection');
   const updated=await r.json(); token={...token,...updated}; await connection('save',token);
  }
  async function square(path:string){
   const r=await fetch('https://connect.squareup.com/v2'+path,{headers:{Authorization:`Bearer ${token.access_token}`,'Square-Version':'2026-11-18'},signal:AbortSignal.timeout(20000)});
   if(!r.ok)throw new Error(`Square request ${r.status} ${path.split('?')[0]}`);
   return r.json();
  }
  async function list(path:string,field:string){const all:any[]=[];let cursor='';for(let page=0;page<100;page++){
   const data=await square(path+(cursor?`${path.includes('?')?'&':'?'}cursor=${encodeURIComponent(cursor)}`:''));all.push(...(data[field]||[]));if(!data.cursor)return all;if(data.cursor===cursor)throw new Error('Repeated Square cursor');cursor=data.cursor;
  }throw new Error('Square pagination incomplete');}
  const config=await ledger('config');
  const locations=(await square('/locations')).locations||[];
  const invoices:any[]=[];
  for(const location of locations)invoices.push(...await list(`/invoices?location_id=${location.id}&limit=200`,'invoices'));
  const catalog=await list('/catalog/list?types=ITEM,ITEM_VARIATION','objects');
  const bookings:any[]=[];const start=Math.min(...config.accounts.map((a:any)=>Date.parse(a.anchor_at)))-7*86400000;const end=Date.now()+100*86400000;
  for(let from=start;from<end;from+=30*86400000){const to=Math.min(end,from+30*86400000);bookings.push(...await list(`/bookings?limit=100&start_at_min=${encodeURIComponent(new Date(from).toISOString())}&start_at_max=${encodeURIComponent(new Date(to).toISOString())}`,'bookings'));}
  const calendarConfig=await rpc('msa_square_server_calendar','config');
  const nextConfig=await rpc('msa_square_server_next_lessons','config');
  const customerIds=[...new Set([...config.accounts.map((a:any)=>a.customer_id),...nextConfig.coaches.map((c:any)=>c.square_customer_id).filter(Boolean)])];
  const customerLinks=squareCustomerLinks(await Promise.all(customerIds.map(async(id:any)=>({requestedId:id,customer:(await square(`/customers/${encodeURIComponent(id)}`)).customer}))));
  let recurringCount=0,calendarReviews=0;
  if(calendarConfig.feeds.length){
   const customers=customerLinks.customers;
   for(const feed of calendarConfig.feeds){
    const url=new URL(feed.url);if(url.origin!=='https://calendar.google.com'||!/^\/calendar\/ical\/[^/]+\/private-[a-zA-Z0-9]+\/basic\.ics$/.test(url.pathname)||url.search)throw new Error('Invalid calendar feed configuration');
    let response:Response;try{response=await fetch(url,{signal:AbortSignal.timeout(20000),redirect:'error'});}catch{throw new Error('Calendar export unavailable');}if(!response.ok)throw new Error('Calendar export unavailable');
    const imported=calendarBookings(await response.text(),feed,customers,config.accounts,nextConfig.coaches,calendarConfig.holds,config.bookings,Date.now());
    if(!preview)await rpc('msa_square_server_calendar','adopt',{holds:imported.adoptions});
    for(const hold of imported.adoptions){const a=config.accounts.find((a:any)=>a.skater_id===hold.skater_id);if(!a.baseline_bookings.some((b:any)=>b.id===hold.id))a.baseline_bookings.push({id:hold.id,kind:'reserved'});}
    bookings.push(...imported.bookings);recurringCount+=imported.bookings.length;calendarReviews+=imported.unmatched;
   }
  }
  const currentBookings=customerLinks.bookings([...new Map(bookings.map(b=>[b.id,b])).values()]);
  if(preview){
   const latest=new Map(config.bookings.map((b:any)=>[b.id,b]));for(const b of currentBookings)latest.set(b.id,b);
   const projected=config.accounts.filter((a:any)=>a.enabled).map((a:any)=>{const grants=config.grants.filter((g:any)=>g.skater_id===a.skater_id).reduce((n:number,g:any)=>n+g.credits,0);const r=reconcile(a,[...latest.values()] as any[],grants,Date.now());return {skater_id:a.skater_id,available:r.available,reserved:r.reserved,reviews:r.review.length};});
   const summary={preview:true,calendar_feeds:calendarConfig.feeds.length,recurring_bookings:recurringCount,calendar_unmatched:calendarReviews,projected,next:nextLessons(nextConfig.families,currentBookings,nextConfig.coaches,Date.now()).rows};
   await job('finish',{id:run.id,status:'success',summary});return Response.json(summary);
  }
  // Independent display projection: includes mapped families even if credit sync is paused.
  // Use only this successful, fully paginated Square response, never stale cached bookings.
  const liveEvents=await rpc('msa_square_server_live','events');
  const currentNextBookings=mergeLiveBookings(currentBookings,customerLinks.bookings(liveEvents.bookings));
  const next=nextLessons(nextConfig.families,currentNextBookings,nextConfig.coaches,Date.now());
  await rpc('msa_square_server_next_lessons','commit',{rows:next.rows,observed_bookings:bookingObservations(currentNextBookings)});
  for(const item of next.review)await ledger('review',item);
  await ledger('sources',{bookings:currentBookings});
  // Cached bookings do not disappear when they fall outside the rolling API window.
  const latestById=new Map(config.bookings.map((b:any)=>[b.id,b]));
  for(const b of currentBookings){const old=latestById.get(b.id) as any;if(!old||Number(b.version||0)>=Number(old.version||0))latestById.set(b.id,b);}
  const allBookings=[...latestById.values()];
  const accounted=new Set(config.baseline_orders);
  const grants=new Map(config.grants.map((g:any)=>[g.order_id,g]));
  const candidates=new Map<string,{customer_id:string;source_ref:string;paid_amount?:number;invoice_paid?:boolean;installment_plan?:boolean}>();
  const invoiceOrders=new Map(invoices.filter((i:any)=>i.order_id).map((i:any)=>[i.order_id,i]));
  for(const i of invoices){
   if(i.status==='PAID'&&i.order_id&&!accounted.has(i.order_id))candidates.set(i.order_id,{customer_id:customerLinks.resolve(i.primary_recipient?.customer_id)!,source_ref:`Invoice ${i.invoice_number}`,invoice_paid:true,installment_plan:(i.payment_requests||[]).length>1});
  }
  const since=new Date(Math.min(...config.accounts.map((a:any)=>Date.parse(a.anchor_at)))).toISOString();
  const payments=await list(`/payments?begin_time=${encodeURIComponent(since)}&limit=100`,'payments');
  for(const p of payments){
   if(p.status!=='COMPLETED'||!p.order_id||accounted.has(p.order_id)||candidates.has(p.order_id)||invoiceOrders.has(p.order_id))continue;
   candidates.set(p.order_id,{customer_id:customerLinks.resolve(p.customer_id)!,source_ref:`Payment ${p.id}`,paid_amount:Number(p.amount_money?.amount||0)-Number(p.refunded_money?.amount||0)});
  }
  let reviews=0,changes=0;
  for(const i of invoices){
   const grant=grants.get(i.order_id) as any;
   if(grant&&/REFUND/.test(i.status)){await ledger('review',{key:`refund:${i.order_id}`,skater_id:grant.skater_id,reason:`Invoice ${i.invoice_number}: refund requires review to distinguish tuition from optional fees. No credit was automatically removed.`});reviews++;}
  }
  for(const p of payments){
   const grant=grants.get(p.order_id) as any;
   if(grant&&Number(p.refunded_money?.amount||0)>0){await ledger('review',{key:`refund:${p.order_id}`,skater_id:grant.skater_id,reason:'A Square payment refund needs coach review to distinguish tuition from optional fees. No credit was automatically removed.'});reviews++;}
  }
  for(const [id,source] of candidates){
   if(grants.has(id))continue;
   const {order}=await square(`/orders/${encodeURIComponent(id)}`);
   const customer=source.customer_id||customerLinks.resolve(order?.customer_id);
   const account=config.accounts.find((a:any)=>a.customer_id===customer);
   if(!account)continue;
   const credits=!source.installment_plan&&(source.invoice_paid||Number(order?.total_money?.amount||0)>0&&Number(source.paid_amount||0)>=Number(order.total_money.amount))?purchaseCredits(order):null;
   if(credits===null){await ledger('review',{key:`purchase:${id}`,skater_id:account.skater_id,reason:`${source.source_ref}: package size is not an approved credit item. Balance unchanged; coach review required.`});reviews++;continue;}
   grants.set(id,{order_id:id,skater_id:account.skater_id,credits,source_ref:source.source_ref});
  }
  for(const account of config.accounts){
   const owned=[...grants.values()].filter((g:any)=>g.skater_id===account.skater_id) as any[];
   if(!account.enabled){await ledger('commit',{skater_id:account.skater_id});continue;}
   const result=reconcile(account,allBookings as any[],owned.reduce((sum,g)=>sum+g.credits,0),Date.now());
   for(const item of result.review){await ledger('review',{key:`booking:${item.key}`,skater_id:account.skater_id,reason:item.reason});reviews++;}
   const committed=await ledger('commit',{skater_id:account.skater_id,expected_version:account.expected_version,available:result.available,reserved:result.reserved,grants:owned,sources:result.sources});
   if(committed.status==='synced'){
    const rows=result.sources.filter((s:any)=>!isCanceled(s.status)).map((s:any)=>{
     const b=allBookings.find((b:any)=>b.id===s.id) as any;
     if(!b)return null;
     const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date(b.start_at));
     const part=(name:string)=>parts.find(p=>p.type===name)!.value;
     return {booking_id:b.id,starts_at:b.start_at,session_date:`${part('year')}-${part('month')}-${part('day')}`,state:s.status==='reserved'?'reserved':'used',credits:s.credits};
    }).filter(Boolean);
    const canceled=[...new Set([...allBookings.filter((b:any)=>b.customer_id===account.customer_id&&isCanceled(b.status)).map((b:any)=>b.id),...result.sources.filter((s:any)=>isCanceled(s.status)).map((s:any)=>s.id)])];
    const {error}=await db.rpc('msa_square_server_activity',{p_skater_id:account.skater_id,p_rows:rows,p_canceled:canceled});
    if(error)throw new Error('Activity storage '+error.code);
   }
   if(committed.changed)changes++;
  }
  const summary={locations:locations.length,invoices:invoices.length,catalog:catalog.length,bookings:currentBookings.length,changes,reviews,calendar_feeds:calendarConfig.feeds.length,recurring_bookings:recurringCount,calendar_unmatched:calendarReviews,next_lessons:next.rows.filter(r=>r.confirmed_next_at).length,next_families_checked:next.rows.length,next_coach_reviews:next.review.length};
  await job('finish',{id:run.id,status:'success',summary});
  return Response.json({status:'success',...summary});
 }catch(e){const message=e instanceof Error?e.message:'Sync failed';if(run)await job('finish',{id:run.id,status:'failed',summary:{error:message}}).catch(()=>{});return Response.json({error:message},{status:503});}
});

