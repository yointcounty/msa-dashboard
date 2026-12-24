// Display-only projection. No payments, credit balances, or Square writes.
type Booking = {id:string; customer_id:string; status:string; start_at:string; version?:number; seller_note?:string; calendar_recurring?:boolean; appointment_segments?:{team_member_id?:string; service_variation_id:string}[]};
type Family = {skater_id:string;customer_id:string;name:string};
type Coach = {display_name:string;square_team_id?:string|null;square_customer_id?:string|null};
const services = new Set(['JTDD3A3ZVAVP645PAO7DKCKG','HQ3EBOV4RNQFR2BOVIJG4X42','NEEV7MJ76FULH6DSIHQQWBJ3','ZOXACGF4S6XA2R2VOPFUI4RR']);
const normalize=(s:string)=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();

function readLessonNotes(note: string, coaches: Coach[]) {
  const coachNames = new Set<string>();
  let hasCoachLabel = false;
  const introductions = /\b((?:coach assigned|assigned coach|coach)(?:[ \t]*[:=–—-][ \t]*|[ \t]+))|\bwith[ \t]+/gi;
  for (const match of note.matchAll(introductions)) {
    const labeled = Boolean(match[1]);
    hasCoachLabel ||= labeled;
    const nextWords = note.slice(match.index + match[0].length).split(/[\r\n.,;|]|\s+(?:at|in|on)\s+/i, 1)[0];
    for (const part of nextWords.split(/\s+(?:or|and)\s+|[/&]/i)) {
      const value = normalize(part).replace(/^coach /, '');
      if (!value) continue;
      const fullNames = coaches.filter(coach => {
        const name = normalize(coach.display_name);
        return name && (value === name || (labeled && value.startsWith(name + ' ')));
      });
      const firstName = labeled ? value.split(' ')[0] : value;
      const matches = fullNames.length ? fullNames : coaches.filter(coach =>
        normalize(coach.display_name).split(' ')[0] === firstName);
      for (const coach of matches) coachNames.add(coach.display_name);
    }
  }

  // Publish only recognized venues, never the full private note.
  const venues = new Map<string, string>();
  const locationFields = [...note.matchAll(/(?:^|[\r\n;])\s*location\s*:\s*([^\r\n;]+)/gi)].map(match => match[1]);
  const locationNotes = locationFields.length ? locationFields.join('\n') : note;
  for (const match of locationNotes.matchAll(/\b(Indian Hammocks(?: Park)?|Haulover(?: Beach Park)?|Kendall(?: Skatepark)?|West ?wind Lakes(?: Park)?|North Beach(?: Skatepark)?|Doral(?: Skatepark)?)\b/gi)) {
    const place = /^West ?wind Lakes\b/i.test(match[0]) ? 'Westwind Lakes Park' : match[0];
    venues.set(normalize(place), place);
  }
  return {
    coachNames: [...coachNames],
    hasCoachLabel,
    location: venues.size === 1 ? [...venues.values()][0] : '',
  };
}

export function nextLessons(families:Family[],input:Booking[],coaches:Coach[],now:number){
 const latest=new Map<string,Booking>();
 for(const b of input){const old=latest.get(b.id);if(!old||Number(b.version||0)>=Number(old.version||0))latest.set(b.id,b);}
 const accepted=[...latest.values()].filter(b=>b.status==='ACCEPTED'&&Date.parse(b.start_at)>now);
 const review:{key:string;skater_id:string;reason:string}[]=[];
 const rows=families.map(f=>{
  const upcoming = accepted.filter(b => b.customer_id === f.customer_id && b.appointment_segments?.length && b.appointment_segments.every(s => services.has(s.service_variation_id)))
    .sort((a,b) => Date.parse(a.start_at) - Date.parse(b.start_at) || a.id.localeCompare(b.id));
  let b = upcoming[0];
  if(!b)return {skater_id:f.skater_id,customer_id:f.customer_id,confirmed_next_at:null,confirmed_booking_id:null,confirmed_coach:'',confirmed_location:''};
  let details = readLessonNotes(b.seller_note || '', coaches);
  if (b.calendar_recurring) {
    // A dated Square booking can carry item notes missing from its calendar copy.
    const at = Date.parse(b.start_at);
    for (const booking of upcoming) {
      if (Date.parse(booking.start_at) !== at) break;
      if (booking.calendar_recurring || !booking.seller_note) continue;
      const notes = readLessonNotes(booking.seller_note, coaches);
      if (!notes.location && !notes.coachNames.length && !notes.hasCoachLabel) continue;
      b = booking;
      details = notes;
      break;
    }
  }
  const name=normalize(f.name);const first=name.split(' ')[0];
  const uniqueFirst=first&&families.filter(x=>normalize(x.name).split(' ')[0]===first).length===1;
  const paired=coaches.filter(c=>c.square_customer_id&&accepted.some(other=>other.customer_id===c.square_customer_id&&Date.parse(other.start_at)===Date.parse(b.start_at)&&[name,...(uniqueFirst?[first]:[])].some(n=>n&&` ${normalize(other.seller_note||'')} `.includes(` ${n} `))));
  const assigned=[...new Set((b.appointment_segments||[]).map(s=>coaches.find(c=>c.square_team_id&&c.square_team_id===s.team_member_id)?.display_name).filter(Boolean))];
  const preferred = details.coachNames.length || details.hasCoachLabel
    ? details.coachNames
    : [...new Set(paired.map(c => c.display_name))];
  const coach = preferred.length === 1
    ? preferred[0]
    : !details.hasCoachLabel && !preferred.length && assigned.length === 1
      ? assigned[0] as string
      : '';
  if(!coach)review.push({key:`next-coach:${b.id}`,skater_id:f.skater_id,reason:'Next lesson coach is missing or ambiguous in Square. No coach was guessed.'});
  return {skater_id:f.skater_id,customer_id:f.customer_id,confirmed_next_at:b.start_at,confirmed_booking_id:b.id,confirmed_coach:coach,confirmed_location:details.location};
 });
 return {rows,review};
}
