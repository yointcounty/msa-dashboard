const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),ts=require('typescript');
const lib={};new Function('exports',ts.transpileModule(fs.readFileSync(__dirname+'/live-bookings.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(lib);
const b={id:'a',customer_id:'family',version:2,start_at:'2026-12-26T14:00Z',status:'ACCEPTED',updated_at:'2026-12-22T14:00Z'};
test('retention evidence contains booking identity and recurring occurrence but no notes or financial data',()=>{assert.deepEqual(lib.bookingObservations([{...b,calendar_key:'coach:series:occurrence',notes:'private',amount:100}]),[{id:b.id,customer_id:b.customer_id,start_at:b.start_at,status:b.status,calendar_key:'coach:series:occurrence'}]);});
test('newer cancellation overrides stale accepted API response',()=>assert.equal(lib.mergeLiveBookings([b],[{...b,version:3,status:'CANCELLED_BY_CUSTOMER'}])[0].status,'CANCELLED_BY_CUSTOMER'));
test('reschedule uses new time and coach with no duplicate booking',()=>{const moved={...b,version:3,start_at:'2026-12-28T15:00Z',appointment_segments:[{team_member_id:'new'}]};assert.deepEqual(lib.mergeLiveBookings([b],[moved]),[moved]);});
test('out-of-order older event cannot resurrect canceled booking',()=>{const canceled={...b,version:4,status:'CANCELLED_BY_SELLER'};assert.deepEqual(lib.mergeLiveBookings([canceled],[b]),[canceled]);});
test('another family cannot overwrite an existing booking',()=>assert.deepEqual(lib.mergeLiveBookings([b],[{...b,customer_id:'other',version:99}]),[b]));
test('signed payload cannot overwrite a calendar occurrence by coincidental ID',()=>{const c={...b,calendar_recurring:true};assert.deepEqual(lib.mergeLiveBookings([c],[{...b,version:99}]),[c]);});
test('inputs and balances are untouched',()=>{const before=JSON.stringify(b);lib.mergeLiveBookings([b],[{...b,version:3}]);assert.equal(JSON.stringify(b),before);assert.equal('available' in lib.mergeLiveBookings([b],[])[0],false);});
test('calendar cache ignores export timestamps and irrelevant customer metadata, not booking changes',()=>{
 const now=Date.parse('2026-12-22T17:00Z'),text='BEGIN:VCALENDAR\r\nDTSTAMP:20261222T170000Z\r\nDTSTART:20261226T140000Z\r\nSTATUS:CONFIRMED\r\nEND:VCALENDAR';
 const input=(value,customer={id:'parent',given_name:'A'})=>lib.calendarCacheInput(value,[customer],[],[],[],now);
 assert.equal(input(text),input(text.replace('170000Z','180000Z'),{given_name:'A',id:'parent',updated_at:'irrelevant'}));
 assert.notEqual(input(text),input(text.replace('CONFIRMED','CANCELLED')));
 assert.notEqual(input(text),input(text.replace('DTSTART:20261226T140000Z','DTSTART:20261227T150000Z')));
 assert.notEqual(input(text),input(text+'\r\nEXDATE:20261226T140000Z'));
});
test('calendar cache ignores component order but preserves which booking owns each date',()=>{
 const a='BEGIN:VEVENT\r\nUID:a\r\nDTSTART:20261226T140000Z\r\nEND:VEVENT\r\n',b='BEGIN:VEVENT\r\nUID:b\r\nDTSTART:20261227T140000Z\r\nEND:VEVENT\r\n';
 const input=body=>lib.calendarCacheInput('BEGIN:VCALENDAR\r\n'+body+'END:VCALENDAR',[],[],[],[],0);
 assert.equal(input(a+b),input(b+a));
 assert.notEqual(input(a+b),input(a.replace('20261226','20261227')+b.replace('20261227','20261226')));
});
test('verifies Square signature and rejects changed body URL key and malformed signature',async()=>{
 const key='test-signature-key-only-not-production',url='https://example.com/hook',body='{"type":"booking.updated"}';
 const k=await crypto.subtle.importKey('raw',new TextEncoder().encode(key),{name:'HMAC',hash:'SHA-256'},false,['sign']);
 const signature=Buffer.from(await crypto.subtle.sign('HMAC',k,new TextEncoder().encode(url+body))).toString('base64');
 assert.equal(await lib.verifySquare(body,signature,key,url),true);
 for(const args of [[body+' ',signature,key,url],[body,signature,key,url+'/other'],[body,signature,key+'x',url],[body,'invalid!',key,url]])assert.equal(await lib.verifySquare(...args),false);
});
