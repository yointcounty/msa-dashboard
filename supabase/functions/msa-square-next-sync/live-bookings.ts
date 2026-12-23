// Signature verification uses the platform HMAC verifier; no custom cryptography.
export async function verifySquare(body:string,signature:string,key:string,url:string){
 try {
  const bytes=Uint8Array.from(atob(signature),c=>c.charCodeAt(0));
  const secret=await crypto.subtle.importKey('raw',new TextEncoder().encode(key),{name:'HMAC',hash:'SHA-256'},false,['verify']);
  return await crypto.subtle.verify('HMAC',secret,bytes,new TextEncoder().encode(url+body));
 }catch{return false;}
}
// Signed newer versions override a lagging API response, never another family's booking.
export function mergeLiveBookings(current:any[],events:any[]){
 const result=new Map(current.map(b=>[b.id,b]));
 for(const event of events){
  const old=result.get(event.id);
  if(old?.calendar_recurring)continue;
  if(old&&old.customer_id!==event.customer_id)continue;
  if(!old||Number(event.version||0)>Number(old.version||0)||Number(event.version||0)===Number(old.version||0)&&Date.parse(event.updated_at||'')>=Date.parse(old.updated_at||''))result.set(event.id,event);
 }
 return [...result.values()];
}
export function bookingObservations(bookings:any[]){return bookings.map(b=>({id:b.id,customer_id:b.customer_id,start_at:b.start_at,status:b.status,calendar_key:b.calendar_key}));}
// Google regenerates DTSTAMP on export. Ignore that non-booking timestamp, but
// retain DTSTART/EXDATE/STATUS/notes so a cancellation or move invalidates cache.
export function calendarCacheInput(text:string,customers:any[],families:any[],coaches:any[],holds:any[],now:number){
 const sorted=(items:any[],key:string)=>items.sort((a,b)=>String(a[key]).localeCompare(String(b[key])));
 const identities=sorted(customers.map(c=>({id:c.id,given_name:c.given_name,family_name:c.family_name,email_address:c.email_address})),'id');
 const familyIds=sorted(families.map(f=>({skater_id:f.skater_id,customer_id:f.customer_id,name:f.name})),'skater_id');
 const staff=sorted(coaches.map(c=>({display_name:c.display_name,square_team_id:c.square_team_id,square_customer_id:c.square_customer_id})),'display_name');
 const reservations=sorted(holds.map(h=>({booking_id:h.booking_id,skater_id:h.skater_id,session_date:h.session_date})),'booking_id');
 const normalized=text.replace(/^DTSTAMP[:;][^\r\n]*(?:\r?\n[ \t][^\r\n]*)*/gm,'');
 // The same Google export also changes component order on every request.
 // Sort whole components, never their individual properties: UID/date pairing
 // and per-instance cancellations must remain intact.
 const components=/^BEGIN:(VEVENT|VTIMEZONE)\r?\n[\s\S]*?^END:\1\r?$/gm;
 const blocks=normalized.match(components)||[];
 return normalized.replace(components,'')+blocks.sort().join('\n')+JSON.stringify([new Date(now).toISOString().slice(0,10),identities,familyIds,staff,reservations]);
}
