export type ConfirmedLesson = { confirmed_next_at?: string | null; confirmed_booking_id?: string | null; confirmed_coach?: string; confirmed_location?: string; confirmed_reviewed_at?: string | null };
export function confirmedSchedule(session:ConfirmedLesson|null){
 const day=session?.confirmed_next_at?new Date(session.confirmed_next_at):null;
 if(!day||!Number.isFinite(day.getTime()))return {weekly_day:'',start_time:'',location:'Ask us',session_date:null};
 const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(day);
 const get=(name:string)=>parts.find(p=>p.type===name)!.value;
 const date=`${get('year')}-${get('month')}-${get('day')}`;
 return {weekly_day:String(new Date(date+'T12:00:00Z').getUTCDay()),start_time:`${get('hour')}:${get('minute')}`,location:session?.confirmed_location?.trim()||'Ask us',session_date:date};
}
export const usesSquareSchedule=(session:ConfirmedLesson|null)=>!!session?.confirmed_reviewed_at;
export function manualSessionDraft(session:ConfirmedLesson|null,title:string){
 const fields=confirmedSchedule(session);
 return {date:fields.session_date||'',start_time:fields.start_time,location:fields.location,coach:session?.confirmed_coach||'',title};
}
