export type Booking = { id:string; customer_id:string; status:string; start_at:string; created_at:string; updated_at?:string; version?:number; calendar_recurring?:boolean; calendar_key?:string; appointment_segments?:{service_variation_id:string;duration_minutes?:number}[] };
export type Account = {skater_id:string;customer_id:string;anchor_at:string;anchor_available:number;anchor_reserved:number;expected_version:number;enabled:boolean;valid_until?:string;baseline_bookings:{id:string;kind:'reserved'|'used';credits?:number;excused?:boolean;excuse_reason?:string}[]};
export const PRIVATE_SERVICES = new Set(['JTDD3A3ZVAVP645PAO7DKCKG','HQ3EBOV4RNQFR2BOVIJG4X42','NEEV7MJ76FULH6DSIHQQWBJ3','ZOXACGF4S6XA2R2VOPFUI4RR']);
const CREDIT_PACKAGES:Record<string,number>={JTDD3A3ZVAVP645PAO7DKCKG:1,HQ3EBOV4RNQFR2BOVIJG4X42:1,NEEV7MJ76FULH6DSIHQQWBJ3:1,ZOXACGF4S6XA2R2VOPFUI4RR:1,I3GBJ5AIVPHU2CKPE4J3IQA5:2,HBROVNNJDQOLC7XOYV7FYO5U:4,ZWKLG4GERXSSKZTCRF7P6IP2:4};
export function purchaseCredits(order:any):number|null {
 if(!order?.line_items?.length)return null;
 // An installment/partial payment must never grant a full package repeatedly.
 if(order.state==='CANCELED')return null;
 if(order.discounts?.length||order.line_items.some((line:any)=>line.applied_discounts?.length||Number(line.total_discount_money?.amount||0)>0))return null;
 let count=0;
 for(const line of order.line_items){
  const credits=CREDIT_PACKAGES[line.catalog_object_id];
  if(credits){const q=Number(line.quantity);if(!Number.isInteger(q)||q<1||q>100)return null;count+=credits*q;}
  else if(/lesson|membership|session|guided instruction|skate package/i.test(`${line.name||''} ${line.variation_name||''}`))return null;
 }
 return count>0&&count<=10000?count:null;
}
export function isCanceled(status:string){return /CANCEL|DECLINED/i.test(status);}
export function bookingCredits(booking:Booking):number|null {
 const segments=booking.appointment_segments||[];
 if(segments.length!==1||!PRIVATE_SERVICES.has(segments[0].service_variation_id))return null;
 const minutes=Number(segments[0].duration_minutes);
 if(!Number.isInteger(minutes)||minutes<30||minutes>600||minutes%30!==0)return null;
 return minutes/60;
}
export function reconcile(account:Account,bookings:Booking[],granted:number,now:number){
 let available=account.anchor_available+granted,reserved=account.anchor_reserved;
 const baseline=new Map(account.baseline_bookings.map(x=>[x.id,x]));
 const excused=new Set(account.baseline_bookings.filter(x=>x.excused===true).map(x=>x.id));
 const review:{key:string;reason:string}[]=[];
 const sources:{id:string;status:string;credits:number;replaces_booking_id?:string}[]=[];
 const transferredFrom=new Map<string,string>();
 const unique=[...new Map(bookings.filter(b=>b.customer_id===account.customer_id).map(b=>[b.id,b])).values()];
 // A recurring occurrence can become a standalone Square booking without being
 // a canceled lesson. Carry the opening hold only across an unambiguous, exact
 // customer/time/duration match; honored cancellations always remain excused.
 for(const entry of account.baseline_bookings){
  if(entry.kind!=='reserved'||entry.excused)continue;
  const old=unique.find(b=>b.id===entry.id);
  if(!old?.calendar_recurring||!old.calendar_key||old.status!=='CANCELLED_BY_CALENDAR')continue;
  const peers=account.baseline_bookings.filter(e=>e.kind==='reserved'&&!e.excused&&unique.some(b=>b.id===e.id&&b.calendar_recurring&&b.status==='CANCELLED_BY_CALENDAR'&&Date.parse(b.start_at)===Date.parse(old.start_at)));
  const replacements=unique.filter(b=>!b.calendar_recurring&&b.status==='ACCEPTED'&&!baseline.has(b.id)&&Date.parse(b.created_at)<Date.parse(account.anchor_at)&&Date.parse(b.start_at)===Date.parse(old.start_at)&&bookingCredits(b)===(entry.credits??1)&&bookingCredits(old)===(entry.credits??1));
  if(replacements.length===1&&peers.length===1){baseline.delete(entry.id);baseline.set(replacements[0].id,{...entry,id:replacements[0].id});transferredFrom.set(replacements[0].id,entry.id);}
  else if(replacements.length>1||replacements.length&&peers.length>1)review.push({key:entry.id,reason:'Recurring-to-standalone session transfer is ambiguous and needs coach review.'});
 }
 const end=(b:Booking)=>Date.parse(b.start_at)+(b.appointment_segments||[]).reduce((sum,s)=>sum+(s.duration_minutes||0),0)*60000;
 // Release existing holds first; cancellation always wins, even after the session date.
 for(const b of unique){
  const entry=baseline.get(b.id);if(!entry)continue;
  const credits=entry.credits??1;
  if(!Number.isFinite(credits)||credits<=0||credits*2%1!==0)throw new Error('Invalid opening reservation credits');
  if(excused.has(b.id)||isCanceled(b.status)){available+=credits;if(entry.kind==='reserved')reserved-=credits;sources.push({id:b.id,status:excused.has(b.id)?'CANCELLED_COACH_EXCUSED':b.status,credits});}
  else if(entry.kind==='reserved'&&b.status==='ACCEPTED'&&end(b)<=now){reserved-=credits;sources.push({id:b.id,status:'reserved_session_finished',credits});}
  else if(b.status==='ACCEPTED'){sources.push({id:b.id,status:entry.kind==='used'?'used':'reserved',credits});}
 }
 for(const b of unique.sort((a,b)=>Date.parse(a.start_at)-Date.parse(b.start_at))){
  if(baseline.has(b.id)||isCanceled(b.status)||b.status!=='ACCEPTED')continue;
  if(Date.parse(b.created_at)<Date.parse(account.anchor_at))continue;
  const segments=b.appointment_segments||[];
  if(!segments.length||!segments.every(s=>PRIVATE_SERVICES.has(s.service_variation_id))){
   if(!segments.every(s=>s.service_variation_id==='N2FBCZKYVRLISQCYGNJDXTQW'))review.push({key:b.id,reason:'This service is not an approved private-session credit item. Included add-ons are not deducted; other sessions need coach review.'});
   continue;
  }
  if(segments.length!==1){review.push({key:b.id,reason:'Multi-service appointment needs coach review; no credit was deducted.'});continue;}
  const credits=bookingCredits(b);
  if(credits===null){review.push({key:b.id,reason:'Private-session duration must be a supported 30-minute increment; no credit was deducted.'});continue;}
  if(account.valid_until&&b.start_at.slice(0,10)>account.valid_until){review.push({key:b.id,reason:'Appointment is outside the confirmed package dates; no credit was deducted.'});continue;}
  if(available<credits){review.push({key:b.id,reason:'Appointment has no unreserved paid credit available; no negative balance was created.'});continue;}
  available-=credits;if(end(b)>now)reserved+=credits;
  sources.push({id:b.id,status:end(b)>now?'reserved':'used',credits});
 }
 for(const source of sources){const previous=transferredFrom.get(source.id);if(previous)source.replaces_booking_id=previous;}
 if(available<0||reserved<0)throw new Error('Opening reservation mismatch');
 return {available,reserved,review,sources};
}

