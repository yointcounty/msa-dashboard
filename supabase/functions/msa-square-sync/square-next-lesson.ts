// Display-only projection. No payments, credit balances, or Square writes.
type Booking = {id:string; customer_id:string; status:string; start_at:string; version?:number; seller_note?:string; appointment_segments?:{team_member_id?:string; service_variation_id:string}[]};
type Family = {skater_id:string;customer_id:string;name:string};
type Coach = {display_name:string;square_team_id?:string|null;square_customer_id?:string|null};
const services = new Set(['JTDD3A3ZVAVP645PAO7DKCKG','HQ3EBOV4RNQFR2BOVIJG4X42','NEEV7MJ76FULH6DSIHQQWBJ3','ZOXACGF4S6XA2R2VOPFUI4RR']);
const normalize=(s:string)=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
export function nextLessons(families:Family[],input:Booking[],coaches:Coach[],now:number){
 const latest=new Map<string,Booking>();
 for(const b of input){const old=latest.get(b.id);if(!old||Number(b.version||0)>=Number(old.version||0))latest.set(b.id,b);}
 const accepted=[...latest.values()].filter(b=>b.status==='ACCEPTED'&&Date.parse(b.start_at)>now);
 const review:{key:string;skater_id:string;reason:string}[]=[];
 const rows=families.map(f=>{
  const b=accepted.filter(b=>b.customer_id===f.customer_id&&b.appointment_segments?.length&&b.appointment_segments.every(s=>services.has(s.service_variation_id))).sort((a,b)=>Date.parse(a.start_at)-Date.parse(b.start_at)||a.id.localeCompare(b.id))[0];
  if(!b)return {skater_id:f.skater_id,customer_id:f.customer_id,confirmed_next_at:null,confirmed_booking_id:null,confirmed_coach:'',confirmed_location:''};
  const note=b.seller_note||'';
  const explicit=/\bcoach\s+([a-z]+)/i.exec(note)?.[1]?.toLowerCase();
  const named=explicit?coaches.filter(c=>normalize(c.display_name).split(' ')[0]===explicit):[];
  const name=normalize(f.name);const first=name.split(' ')[0];
  const uniqueFirst=first&&families.filter(x=>normalize(x.name).split(' ')[0]===first).length===1;
  const paired=coaches.filter(c=>c.square_customer_id&&accepted.some(other=>other.customer_id===c.square_customer_id&&Date.parse(other.start_at)===Date.parse(b.start_at)&&[name,...(uniqueFirst?[first]:[])].some(n=>n&&` ${normalize(other.seller_note||'')} `.includes(` ${n} `))));
  const assigned=[...new Set((b.appointment_segments||[]).map(s=>coaches.find(c=>c.square_team_id&&c.square_team_id===s.team_member_id)?.display_name).filter(Boolean))];
  const override=[...new Set([...named,...paired].map(c=>c.display_name))];
  const coach=override.length===1?override[0]:!explicit&&!override.length&&assigned.length===1?assigned[0] as string:'';
  if(!coach)review.push({key:`next-coach:${b.id}`,skater_id:f.skater_id,reason:'Next lesson coach is missing or ambiguous in Square. No coach was guessed.'});
  // Never publish full private notes, a billing address, or a canceled booking's location.
  const places=[...new Set([...note.matchAll(/\b(Indian Hammocks(?: Park)?|Haulover(?: Beach Park)?|Kendall(?: Skatepark)?|Westwind Lakes(?: Park)?|North Beach(?: Skatepark)?|Doral(?: Skatepark)?)\b/gi)].map(m=>m[0].trim()))];
  const location=places.length===1?places[0]:'';
  return {skater_id:f.skater_id,customer_id:f.customer_id,confirmed_next_at:b.start_at,confirmed_booking_id:b.id,confirmed_coach:coach,confirmed_location:location};
 });
 return {rows,review};
}
