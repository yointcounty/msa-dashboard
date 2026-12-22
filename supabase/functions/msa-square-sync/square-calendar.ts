import ICAL from 'npm:ical.js@2.2.1';
const norm=(s:string)=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/\s+/g,' ').trim();
const dayFormat=new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'});
const localDay=(d:Date)=>dayFormat.format(d);
// Expand the actual Square-exported RRULE/RDATE/EXDATE and per-instance overrides.
// Never synthesize reservations from the portal's weekly preferences.
export function calendarBookings(text:string,feed:any,customers:any[],accounts:any[],coaches:any[],holds:any[],cached:any[],now:number){
 if(!text.includes('BEGIN:VCALENDAR')||!text.includes('END:VCALENDAR')||text.length>10000000)throw new Error('Invalid calendar export');
 const root=new ICAL.Component(ICAL.parse(text));
 for(const zone of root.getAllSubcomponents('vtimezone'))ICAL.TimezoneService.register(new ICAL.Timezone(zone));
 // Index exceptions once. Do not construct Event objects for thousands of old
 // standalone bookings or scan that entire history once per recurring series.
 const components=root.getAllSubcomponents('vevent'),exceptions=new Map<string,any[]>();
 for(const c of components){if(!c.hasProperty('recurrence-id'))continue;const uid=String(c.getFirstPropertyValue('uid'));const list=exceptions.get(uid)||[];list.push(c);exceptions.set(uid,list);}
 const from=now-32*86400000,to=now+100*86400000;
 const raw:any[]=[];let unmatched=0,series=0;
 for(const component of components){
  if(component.hasProperty('recurrence-id')||!component.hasProperty('rrule')&&!component.hasProperty('rdate'))continue;
  const master=new ICAL.Event(component);series++;
  for(const ex of exceptions.get(master.uid)||[])master.relateException(new ICAL.Event(ex));
  const add=(occ:any,forcedCanceled=false)=>{
   const d=master.getOccurrenceDetails(occ),item=d.item;
   const start=d.startDate.toJSDate().getTime(),original=occ.toJSDate().getTime();
   if(start<from||start>=to||item.startDate.isDate)return;
   const description=String(item.description||master.description||'');
   const base=/https:\/\/(?:app\.)?squareup\.com\/(?:appointments|dashboard\/appointments)\/reservations\/([a-z0-9_]+)\/edit/i.exec(description)?.[1];
   if(!base||!/\b1\s*(?:on|:)\s*1\b|one.on.one/i.test(description))return;
   const emails=(description.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi)||[]).map(norm);
   const named=customers.filter(c=>emails.includes(norm(c.email_address||''))||norm([c.given_name,c.family_name].filter(Boolean).join(' '))===norm(item.summary||master.summary||''));
   if(named.length!==1){unmatched++;return;}
   const customer=named[0],account=accounts.find(a=>a.customer_id===customer.id);
   const staff=coaches.find(c=>c.display_name===feed.coach);
   const serviceLine=description.split('\n').findIndex((s:string)=>/\b1\s*(?:on|:)\s*1\b|one.on.one/i.test(s));
   let notes=serviceLine>=0?description.split('\n').slice(serviceLine+1).join('\n').trim():'';
   if(staff&&!staff.square_team_id&&!/\bcoach\s/i.test(notes))notes=`With Coach ${staff.display_name}\n${notes}`;
   raw.push({id:`${base}_${Math.floor(original/1000)}`,customer_id:customer.id,status:forcedCanceled||String(item.component.getFirstPropertyValue('status')||master.component.getFirstPropertyValue('status')).toUpperCase()==='CANCELLED'?'CANCELLED_BY_CALENDAR':'ACCEPTED',start_at:new Date(start).toISOString(),created_at:start<=now?'1970-01-01T00:00:00Z':feed.active_from,version:now,appointment_segments:[{service_variation_id:'JTDD3A3ZVAVP645PAO7DKCKG',team_member_id:staff?.square_team_id,duration_minutes:Math.max(1,(d.endDate.toJSDate().getTime()-start)/60000)}],seller_note:notes,calendar_feed:feed.coach,calendar_key:`${feed.coach}:${master.uid}:${original}`,calendar_recurring:true,_account:account});
  };
  const iterator=master.iterator();let occurrence:any,iterations=0;
  while((occurrence=iterator.next())){if(++iterations>40000)throw new Error('Calendar expansion limit');if(occurrence.toJSDate().getTime()>to+86400000)break;add(occurrence);}
  for(const p of master.component.getAllProperties('exdate'))for(const date of p.getValues())add(date,true);
 }
 const adoptions:any[]=[];
 const bookings=raw.map(b=>{
  const a=b._account;delete b._account;
  const old=cached.find(c=>c.calendar_key===b.calendar_key);
  if(old){b.id=old.id;b.created_at=old.created_at;}
  if(a){
   const matches=holds.filter(h=>h.skater_id===a.skater_id&&(h.booking_id===b.id||(h.session_date===localDay(new Date(b.start_at))&&raw.filter(x=>x.customer_id===b.customer_id&&localDay(new Date(x.start_at))===h.session_date).length===1)));
   if(matches.length===1){const h=matches[0];b.id=h.booking_id;if(!a.baseline_bookings.some((v:any)=>v.id===h.booking_id))adoptions.push({skater_id:a.skater_id,expected_version:a.expected_version,id:h.booking_id,session_date:h.session_date});}
   // History predating the connection is display-only unless it was already reserved.
  }
  return b;
 });
 const seen=new Set(bookings.map(b=>b.calendar_key));
 for(const old of cached){
  const start=Date.parse(old.start_at);
  if(old.calendar_feed===feed.coach&&old.calendar_key&&start>=from&&start<to&&!seen.has(old.calendar_key))bookings.push({...old,status:'CANCELLED_BY_CALENDAR',version:now});
 }
 return {bookings,adoptions,unmatched,series};
}
