// Signature verification uses the platform HMAC verifier; no custom cryptography.
export async function verifySquare(body:string,signature:string,key:string,url:string){
 try {
  const bytes=Uint8Array.from(atob(signature),c=>c.charCodeAt(0));
  const secret=await crypto.subtle.importKey('raw',new TextEncoder().encode(key),{name:'HMAC',hash:'SHA-256'},false,['verify']);
  return await crypto.subtle.verify('HMAC',secret,bytes,new TextEncoder().encode(url+body));
 }catch{return false;}
}
// Signed newer versions override a lagging API response, never another family's booking.
export function mergeLiveBookings(current:any[],events:any[]){
 const result=new Map(current.map(b=>[b.id,b]));
 for(const event of events){
  const old=result.get(event.id);
  if(old?.calendar_recurring)continue;
  if(old&&old.customer_id!==event.customer_id)continue;
  if(!old||Number(event.version||0)>Number(old.version||0)||Number(event.version||0)===Number(old.version||0)&&Date.parse(event.updated_at||'')>=Date.parse(old.updated_at||''))result.set(event.id,event);
 }
 return [...result.values()];
}
