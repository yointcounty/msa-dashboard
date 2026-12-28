// Square RetrieveCustomer follows merged IDs. Use only that authoritative link,
// never a name/email guess, while keeping the portal's permanent family IDs.
export function squareCustomerLinks(records:{requestedId:string;customer:any}[]){
 const aliases=new Map<string,string>();
 for(const {requestedId,customer} of records){
  if(!requestedId||!customer?.id)throw new Error('Square customer identity unavailable');
  for(const id of [requestedId,customer.id]){
   const prior=aliases.get(id);
   if(prior&&prior!==requestedId)throw new Error('Merged Square customers need family review');
   aliases.set(id,requestedId);
  }
 }
 const resolve=(id:string|undefined)=>id?aliases.get(id)||id:id;
 return {resolve,customers:records.map(({requestedId,customer})=>({...customer,id:requestedId})),bookings:(rows:any[])=>rows.map(b=>({...b,customer_id:resolve(b.customer_id)}))};
}
