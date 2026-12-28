const{test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),ts=require('typescript');
const lib={};new Function('exports',ts.transpileModule(fs.readFileSync(__dirname+'/square-customer-links.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText)(lib);
test('Square-confirmed merged customer keeps permanent portal family identity',()=>{
 const links=lib.squareCustomerLinks([{requestedId:'old',customer:{id:'canonical',given_name:'Parent'}}]);
 assert.equal(links.resolve('canonical'),'old');assert.equal(links.resolve('old'),'old');assert.equal(links.resolve('other'),'other');
 assert.equal(links.customers[0].id,'old');assert.equal(links.bookings([{id:'booking',customer_id:'canonical'}])[0].customer_id,'old');
});
test('no name or email matching can connect another family',()=>{const links=lib.squareCustomerLinks([{requestedId:'one',customer:{id:'one',given_name:'Same',email_address:'same@example.test'}},{requestedId:'two',customer:{id:'two',given_name:'Same',email_address:'same@example.test'}}]);assert.equal(links.resolve('two'),'two');});
test('two portal families pointing to one merged customer fail closed',()=>assert.throws(()=>lib.squareCustomerLinks([{requestedId:'one',customer:{id:'canonical'}},{requestedId:'two',customer:{id:'canonical'}}]),/review/));
test('missing customer fails closed and source records are not mutated',()=>{assert.throws(()=>lib.squareCustomerLinks([{requestedId:'one',customer:null}]));const customer={id:'canonical'},booking={id:'booking',customer_id:'canonical'};lib.squareCustomerLinks([{requestedId:'one',customer}]).bookings([booking]);assert.equal(customer.id,'canonical');assert.equal(booking.customer_id,'canonical');});
