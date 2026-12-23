const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
test('existing booking button navigates to the provided Square service without portal charges',()=>{
 const page=fs.readFileSync(__dirname+'/../app/dashboard/page.tsx','utf8');
 const button=page.match(/<a\s+className="button button-small"[\s\S]*?Book a session[\s\S]*?<\/a>/)?.[0];
 assert.ok(button);
 const link=new URL(button.match(/href="([^"]+)"/)[1]);
 assert.equal(link.origin,'https://book.squareup.com');
 assert.equal(link.pathname,'/appointments/hzs0x3n040vtir/location/L8RGA9FE3QGBP/services/IUTAXRSXSZYPAFROZMVLNWEX');
 assert.equal(link.searchParams.get('service_id'),'IUTAXRSXSZYPAFROZMVLNWEX');
 assert.equal(link.searchParams.get('variation_id'),'ZOXACGF4S6XA2R2VOPFUI4RR');
 assert.deepEqual([...link.searchParams.keys()].sort(),['service_id','variation_id']);
 assert.ok(button.includes('target="_blank"'));
 assert.ok(button.includes('rel="noopener noreferrer"'));
 assert.ok(button.includes('Member special: $40 for 60 minutes'));
 assert.equal(/onClick|fetch\(|\.rpc\(|sms:/.test(button),false);
 assert.equal((page.match(/>\s*<T>\{"Book a session"\}/g)||[]).length,1);
});
