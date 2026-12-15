const fs=require('node:fs');const vm=require('node:vm');const assert=require('node:assert/strict');
const ts=require(require.resolve('typescript',{paths:[process.cwd()]}));
const compiled=ts.transpileModule(fs.readFileSync(__dirname+'/square-credit-core.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText;
const box={exports:{}};vm.runInNewContext(compiled,box);const{reconcile,purchaseCredits,isCanceled}=box.exports;
const account={skater_id:'a',customer_id:'c',anchor_at:'2026-12-15T12:00:00Z',anchor_available:3,anchor_reserved:3,baseline_bookings:[{id:'held',kind:'reserved'},{id:'old-used',kind:'used'}]};
const booking={id:'new',customer_id:'c',status:'ACCEPTED',created_at:'2026-12-15T13:00:00Z',start_at:'2026-12-16T15:00:00Z',appointment_segments:[{service_variation_id:'JTDD3A3ZVAVP645PAO7DKCKG',duration_minutes:60}]};
const now=Date.parse('2026-12-15T14:00:00Z');let tests=0;
function check(name,fn){fn();tests++;console.log('PASS '+name);}
function balance(result,a,r){assert.equal(result.available,a);assert.equal(result.reserved,r);}
check('opening balance preserved',()=>balance(reconcile(account,[],0,now),3,3));
check('new appointment reserved once',()=>balance(reconcile(account,[booking],0,now),2,4));
check('duplicate booking does not double deduct',()=>balance(reconcile(account,[booking,booking],0,now),2,4));
check('reservation completion not charged twice',()=>balance(reconcile(account,[booking],0,Date.parse('2026-12-17')),2,3));
for(const status of ['CANCELLED_BY_SELLER','CANCELLED_BY_CUSTOMER','DECLINED'])check(status+' uses zero credits',()=>balance(reconcile(account,[{...booking,status}],0,now),3,3));
check('canceled after date still zero',()=>balance(reconcile(account,[{...booking,status:'CANCELLED_BY_SELLER'}],0,Date.parse('2026-12-17')),3,3));
check('existing canceled hold restores one',()=>balance(reconcile(account,[{...booking,id:'held',status:'CANCELLED_BY_CUSTOMER'}],0,now),4,2));
check('cancellation replay remains same',()=>{const b={...booking,id:'held',status:'CANCELLED_BY_CUSTOMER'};balance(reconcile(account,[b,b],0,now),4,2);});
check('past charged session cancellation restores credit',()=>balance(reconcile(account,[{...booking,id:'old-used',status:'CANCELLED_BY_SELLER'}],0,now),4,3));
check('existing hold completes without charging available',()=>balance(reconcile(account,[{...booking,id:'held'}],0,Date.parse('2026-12-17')),3,2));
check('free meetup excluded',()=>balance(reconcile(account,[{...booking,appointment_segments:[{service_variation_id:'N2FBCZKYVRLISQCYGNJDXTQW'}]}],0,now),3,3));
check('other family excluded',()=>balance(reconcile(account,[{...booking,customer_id:'other'}],0,now),3,3));
check('historical bookings are not reimported',()=>balance(reconcile(account,[{...booking,created_at:'2026-12-01T00:00:00Z'}],0,now),3,3));
check('missing recurring reservations stay intact',()=>balance(reconcile(account,[],0,Date.parse('2027-02-01')),3,3));
check('unfunded appointment cannot create negative credits',()=>{const r=reconcile({...account,anchor_available:0},[booking],0,now);balance(r,0,3);assert.equal(r.review.length,1);});
check('paid package enables reservation',()=>balance(reconcile({...account,anchor_available:0},[booking],4,now),3,4));
check('outside package dates needs review',()=>{const r=reconcile({...account,valid_until:'2026-12-15'},[booking],0,now);balance(r,3,3);assert.equal(r.review.length,1);});
check('unknown multi-service not deducted',()=>{const r=reconcile(account,[{...booking,appointment_segments:[...booking.appointment_segments,...booking.appointment_segments]}],0,now);balance(r,3,3);assert.equal(r.review.length,1);});
check('four-session item grants four, not dollars',()=>assert.equal(purchaseCredits({line_items:[{catalog_object_id:'HBROVNNJDQOLC7XOYV7FYO5U',quantity:'1'}]}),4));
check('two-session quantity two grants four',()=>assert.equal(purchaseCredits({line_items:[{catalog_object_id:'I3GBJ5AIVPHU2CKPE4J3IQA5',quantity:'2'}]}),4));
check('unknown membership not guessed',()=>assert.equal(purchaseCredits({line_items:[{name:'Level 2 membership',quantity:'1',base_price_money:{amount:84000}}]}),null));
check('fee is not tuition',()=>assert.equal(purchaseCredits({line_items:[{name:'Community support fee',quantity:'1'}]}),null));
check('invalid package quantity rejected',()=>assert.equal(purchaseCredits({line_items:[{catalog_object_id:'HBROVNNJDQOLC7XOYV7FYO5U',quantity:'1.5'}]}),null));
check('discounted package needs review instead of guessing',()=>assert.equal(purchaseCredits({discounts:[{name:'Paid every two weeks'}],line_items:[{catalog_object_id:'HBROVNNJDQOLC7XOYV7FYO5U',quantity:'1'}]}),null));
console.log(`${tests} checks passed`);

