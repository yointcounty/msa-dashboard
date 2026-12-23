const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
test('existing booking button navigates to the provided Square service without portal charges',()=>{
 const page=fs.readFileSync(__dirname+'/../app/dashboard/page.tsx','utf8');
 const button=page.match(/<a\s+className="button button-small"[\s\S]*?Book a session[\s\S]*?<\/a>/)?.[0];
 assert.ok(button);
 assert.ok(button.includes('href="https://book.squareup.com/appointments/hzs0x3n040vtir/location/L8RGA9FE3QGBP/services/IUTAXRSXSZYPAFROZMVLNWEX"'));
 assert.ok(button.includes('target="_blank"'));
 assert.ok(button.includes('rel="noopener noreferrer"'));
 assert.ok(button.includes('Member special: $40 for 60 minutes'));
 assert.equal(/onClick|fetch\(|\.rpc\(|sms:/.test(button),false);
 assert.equal((page.match(/>\s*<T>\{"Book a session"\}/g)||[]).length,1);
});
