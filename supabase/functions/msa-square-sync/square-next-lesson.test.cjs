const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),ts=require('typescript');
const lib={};new Function('exports',ts.transpileModule(fs.readFileSync(__dirname+'/square-next-lesson.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText)(lib);
const families=[{skater_id:'s',customer_id:'parent',name:'Thomas Example'}],coaches=[{display_name:'JT',square_team_id:'jt'},{display_name:'Chris',square_team_id:'chris'},{display_name:'Nicole',square_customer_id:'coach-nicole'},{display_name:'Andrew',square_customer_id:'coach-andrew'}],now=Date.parse('2026-12-17T12:00Z');
const b={id:'b',customer_id:'parent',status:'ACCEPTED',start_at:'2026-12-20T15:00Z',appointment_segments:[{team_member_id:'chris',service_variation_id:'JTDD3A3ZVAVP645PAO7DKCKG'}]};
const result=(bookings)=>lib.nextLessons(families,bookings,coaches,now);
test('soonest accepted future appointment, coach, and notes location',()=>{const r=result([{...b,id:'later',start_at:'2026-12-21T15:00Z'},{...b,seller_note:'At Haulover'}]);assert.equal(r.rows[0].confirmed_booking_id,'b');assert.equal(r.rows[0].confirmed_coach,'Chris');assert.equal(r.rows[0].confirmed_location,'Haulover');});
test('every canceled/declined/pending/past appointment is excluded',()=>{for(const status of ['CANCELLED_BY_SELLER','CANCELLED_BY_CUSTOMER','CANCELED','DECLINED','PENDING'])assert.equal(result([{...b,status}]).rows[0].confirmed_next_at,null);assert.equal(result([{...b,start_at:'2026-12-16T15:00Z'}]).rows[0].confirmed_next_at,null);});
test('cancellation higher version wins over cached accepted booking',()=>assert.equal(result([b,{...b,status:'CANCELLED_BY_SELLER',version:2}]).rows[0].confirmed_next_at,null));
test('missing booking clears snapshot rather than repeating weekly or retaining stale date',()=>assert.equal(result([]).rows[0].confirmed_next_at,null));
test('other customers and free add-ons excluded',()=>{assert.equal(result([{...b,customer_id:'other'}]).rows[0].confirmed_next_at,null);assert.equal(result([{...b,appointment_segments:[{service_variation_id:'N2FBCZKYVRLISQCYGNJDXTQW'}]}]).rows[0].confirmed_next_at,null);});
test('explicit coach overrides JT booking and location is extracted without full notes',()=>{const r=result([{...b,seller_note:'With Coach Andrew at Indian Hammocks park. Private note',appointment_segments:[{team_member_id:'jt',service_variation_id:b.appointment_segments[0].service_variation_id}]}]);assert.equal(r.rows[0].confirmed_coach,'Andrew');assert.equal(r.rows[0].confirmed_location,'Indian Hammocks park');});
test('coach booked as customer requires same time AND named skater, not parent Nicole',()=>{const staff={...b,id:'staff',customer_id:'coach-nicole',seller_note:'Thomas'};assert.equal(result([b,staff]).rows[0].confirmed_coach,'Nicole');assert.equal(result([b,{...staff,seller_note:''}]).rows[0].confirmed_coach,'Chris');assert.equal(result([b,{...staff,start_at:'2026-12-21T15:00Z'}]).rows[0].confirmed_coach,'Chris');});
test('canceled staff pairing cannot assign a coach',()=>assert.equal(result([b,{...b,id:'staff',customer_id:'coach-nicole',seller_note:'Thomas',status:'CANCELLED_BY_SELLER'}]).rows[0].confirmed_coach,'Chris'));
test('unknown explicit coach stays blank with review; no notes means blank location',()=>{const r=result([{...b,seller_note:'With Coach Unknown'}]);assert.equal(r.rows[0].confirmed_coach,'');assert.equal(r.review.length,1);assert.equal(r.rows[0].confirmed_location,'');});
test('source data and families never mutated; balances never part of output',()=>{const before=JSON.stringify([families,b]);const r=result([b]);assert.equal(JSON.stringify([families,b]),before);assert.equal('available' in r.rows[0],false);});

test('rescheduled booking replaces date time coach and location without old details',()=>{
 const moved={...b,version:2,start_at:'2026-12-23T21:30:00Z',seller_note:'Coach Andrew at Haulover'};
 const r=result([{...b,version:1,seller_note:'Kendall Skatepark'},moved]).rows[0];
 assert.equal(r.confirmed_next_at,moved.start_at);assert.equal(r.confirmed_coach,'Andrew');assert.equal(r.confirmed_location,'Haulover');
});

test('canceling earliest session advances to next active session',()=>{
 const later={...b,id:'later',start_at:'2026-12-24T15:00:00Z'};
 const r=result([b,later,{...b,version:2,status:'CANCELLED_BY_CUSTOMER'}]).rows[0];
 assert.equal(r.confirmed_booking_id,'later');assert.equal(r.confirmed_next_at,later.start_at);
});

test('unknown or ambiguous location stays empty for the Ask us display fallback',()=>{
 for(const seller_note of ['', 'Location to be decided', 'Haulover or Kendall Skatepark'])assert.equal(result([{...b,seller_note}]).rows[0].confirmed_location,'');
});

test('Square item notes outrank a same-time recurring calendar copy', () => {
 const copy = {...b, id: 'a-calendar', calendar_recurring: true, seller_note: ''};
 const square = {...b, seller_note: 'Westwind Lakes park with Nicole'};
 const later = {...square, id: 'later', start_at: '2026-12-21T15:00Z', seller_note: 'Haulover with Andrew'};
 const row = result([copy, later, square]).rows[0];
 assert.equal(row.confirmed_booking_id, b.id);
 assert.equal(row.confirmed_next_at, b.start_at);
 assert.equal(row.confirmed_coach, 'Nicole');
 assert.equal(row.confirmed_location, 'Westwind Lakes Park');
});

test('location and assigned coach labels take precedence over a paired coach', () => {
 const staff = {...b, id: 'staff', customer_id: 'coach-andrew', seller_note: 'Thomas'};
 const row = result([staff, {...b, seller_note: 'Location: West Wind Lakes Park\nCoach assigned: Nicole\nPrevious session at Haulover'}]).rows[0];
 assert.equal(row.confirmed_coach, 'Nicole');
 assert.equal(row.confirmed_location, 'Westwind Lakes Park');
});

test('a note listing two possible coaches calls for review', () => {
 const projection = result([{...b, seller_note: 'Westwind Lakes Park with Nicole or Andrew'}]);
 assert.equal(projection.rows[0].confirmed_coach, '');
 assert.equal(projection.review.length, 1);
});

test('an informal note about a person’s parent does not assign that person as coach', () => {
 const row = result([{...b, seller_note: 'Confirm with Nicole’s mom'}]).rows[0];
 assert.equal(row.confirmed_coach, 'Chris');
});

test('cancellations and reschedules stay isolated across all eight linked families',()=>{
 const all=Array.from({length:8},(_,i)=>({skater_id:'skater-'+i,customer_id:'parent-'+i,name:'Skater '+i}));
 const input=all.map((f,i)=>({...b,id:'booking-'+i,customer_id:f.customer_id,version:1}));
 for(let i=0;i<8;i++){
  const changed={...input[i],version:2,status:'CANCELLED_BY_SELLER'};
  const canceled=lib.nextLessons(all,[...input,changed],coaches,now).rows;
  assert.equal(canceled[i].confirmed_next_at,null);assert.equal(canceled.filter(r=>r.confirmed_next_at).length,7);
  const moved={...input[i],version:2,start_at:'2026-12-25T21:30:00Z',seller_note:'Coach Andrew at Haulover'};
  const updated=lib.nextLessons(all,[...input,moved],coaches,now).rows;
  assert.equal(updated[i].confirmed_next_at,moved.start_at);assert.equal(updated[i].confirmed_coach,'Andrew');assert.equal(updated[i].confirmed_location,'Haulover');
  assert.equal(updated.filter(r=>r.confirmed_coach==='Chris').length,7);
 }
});
