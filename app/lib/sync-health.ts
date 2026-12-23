export type SyncHealth = {
 checked_at:string;last_success_at:string|null;latest_run:{status:string;started_at:string|null;finished_at:string|null};
 notifications_configured:boolean;last_notification_at:string|null;pending_notifications:number;coach_reviews:number;calendar_unmatched:number;selected_linked:boolean;
 review_items:{skater_id:string;reason:string}[];
 families:{skater_id:string;name:string;last_checked:string|null;has_booking:boolean|null;coach_missing:boolean|null}[];
 last_refresh:{requested_at:string;response_code:number|null;timed_out:boolean|null}|null;
};
export function syncHealthLabel(data:SyncHealth|null,now=Date.now()){
 if(!data)return 'Checking sync';
 if(data.latest_run.status==='running')return 'Refreshing';
 if(['failed','interrupted'].includes(data.latest_run.status)||!data.last_success_at||!Number.isFinite(Date.parse(data.last_success_at))||now-Date.parse(data.last_success_at)>15*60000||data.coach_reviews>0)return 'Needs attention';
 return 'Up to date';
}
export function refreshFinished(data:SyncHealth,requestedAt:number,now=Date.now()){
 return (data.last_refresh?.requested_at&&Date.parse(data.last_refresh.requested_at)>=requestedAt-2000&&((data.last_refresh.response_code||0)>=400||data.last_refresh.timed_out===true))||
  (data.latest_run.finished_at&&Date.parse(data.latest_run.finished_at)>=requestedAt)||now-requestedAt>90000;
}
