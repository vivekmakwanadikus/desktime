import {clock, calculate, estimateSeconds, historyMonths, visibleInterval, staleAfter} from './time.js';

const local=chrome.storage.local;
const alarm='refresh';
const periodInMinutes=0.5;
const reconcileAfter=15*60*1000;
let retryAt=0;
async function api(path,key,signal=AbortSignal.timeout(15000)) {
  if(Date.now()<retryAt) throw Error('DeskTime returned HTTP 429. Waiting to retry.');
  const response=await fetch('https://desktime.com/api/v2/json/'+path,{
    headers:{'X-API-Key':key}, credentials:'omit', redirect:'error',
    cache:'no-store', signal
  });
  if(response.status===429){
    const wait=response.headers.get('Retry-After');
    const until=Number(wait)>0 ? Date.now()+Number(wait)*1000 : Date.parse(wait);
    retryAt=Math.max(retryAt,until>Date.now()?until:Date.now()+60000);
    await local.set({retryAt});
  }
  if(!response.ok) throw Object.assign(Error('DeskTime returned HTTP '+response.status),{status:response.status});
  return response.json();
}
async function readOwner(key){
  try {
    const owner=await api('employee/apps',key);
    if(owner?.id && owner.timezone) return owner;
  } catch(error){
    // A key without access to app details may still allow basic time data.
    if(![403,404,405].includes(error.status) && !(error.status>=500)) throw error;
  }
  return api('employee/basic',key);
}
function summary(row,productive=Number(row.productiveTime)||0) {
  return {productive,worked:!!row.arrived || +row.desktimeTime>0 || productive>0};
}
function productiveApps(owner){
  const apps=owner.apps;
  if(!apps || !apps['1'] || typeof apps['1']!=='object') return null;
  let productive=0,total=0;
  for(const [group,entries] of Object.entries(apps)){
    if(!entries || typeof entries!=='object') return null;
    for(const entry of Object.values(entries)){
      const duration=entry?.duration;
      if(typeof duration!=='number' && !(typeof duration==='string' && /^\d+$/.test(duration))) return null;
      if(!Number.isSafeInteger(+duration) || +duration<0) return null;
      if(group==='1') productive+=+duration;
      total+=+duration;
    }
  }
  // Incomplete breakdowns can omit manual/offline entries. Keep the summary
  // in that case. The complete breakdown already includes credited offline time.
  if(!total || (owner.desktimeTime!=null && total!==Number(owner.desktimeTime))) return null;
  return productive;
}
function updateToday(data,owner,requestedAt){
  const at=Date.now();
  const {date}=clock(owner.timezone,new Date(at));
  const apps=productiveApps(owner);
  const record=summary(owner,apps ?? (Number(owner.productiveTime)||0));
  const source=apps===null?'summary':'apps';
  const tracked=Number(owner.desktimeTime) || 0;
  const online=owner.isOnline===true;
  const sameSession=online && data.online && data.sampleDate===date && data.zone===owner.timezone &&
    data.source===source && at>=data.at && at-data.at<staleAfter;
  let estimateAt=online ? at : null;
  if(sameSession && data.records[date]?.productive===record.productive){
    // Neutral activity increases tracked time only. Wait for productive work
    // to resume before projecting more time.
    estimateAt=tracked===data.tracked ? data.estimateAt : null;
  }
  data.records[date]=record;
  Object.assign(data,{zone:owner.timezone,requestedAt,at,sampleDate:date,source,tracked,estimateAt,online,
    arrival:owner.arrived?.split?.(' ')[1]?.slice(0,5) || ''});
}
async function badge(data,config){
  let text='', color='#447452';
  if(data){
    const now=clock(data.zone);
    const result=calculate(now.month,data.records,config,now,estimateSeconds(data,now.date));
    const mins=Math.round((result.todayGoal-result.today)/60);
    text=mins>0 ? Math.floor(mins/60)+':'+String(mins%60).padStart(2,'0') : '✓';
    if(!data.records[now.date] || Date.now()-data.at>staleAfter) text='?';
    if(mins>0) color='#375879';
  }
  await Promise.all([chrome.action.setBadgeBackgroundColor({color}),chrome.action.setBadgeText({text})]);
}
// Serialize writes, but never make a live update wait for a company report.
let queue=Promise.resolve();
function enqueue(work){
  const result=queue.then(work);
  queue=result.catch(()=>{});
  return result;
}
let historyJob;
function cancelHistory(){
  historyJob?.controller.abort();
  historyJob=undefined;
}
async function loadHistory(job,key,id){
  while(historyJob===job && job.pending.size){
    const month=job.pending.values().next().value;
    job.pending.delete(month);
    const rows={};
    try {
      const signal=AbortSignal.any([job.controller.signal,AbortSignal.timeout(15000)]);
      const {employees}=await api('employees?date='+month+'-01&period=month',key,signal);
      for(const [day,people] of Object.entries(employees || {})){
        const person=people[id];
        if(day.startsWith(month+'-') && person?.id===id) rows[day]=summary(person);
      }
    } catch {
      if(historyJob!==job) return;
      if(Date.now()<retryAt){
        for(const m of job.pending) job.remaining.delete(m);
        job.pending.clear();
      }
    }
    await enqueue(async()=>{
      if(historyJob!==job) return;
      // Merge into the latest snapshot so a slow report cannot rewind today's timer.
      const {data}=await local.get('data');
      if(data?.id!==id) return;
      const now=clock(data.zone);
      if(Object.keys(rows).length){
        if(month===now.month){
          if(data.records[now.date]) delete rows[now.date];
          data.monthDate=now.date;
          data.monthAt=Date.now();
        } else data.complete[month]=true;
        Object.assign(data.records,rows);
      } else job.failed=true;
      job.remaining.delete(month);
      if(!job.remaining.size){
        historyJob=undefined;
        data.syncing=false;
        data.historyError=job.failed;
        data.retryHistoryAt=job.failed ? Date.now()+300000 : 0;
      }
      await local.set({data});
    });
  }
}
function startHistory(data,config,now,message){
  const requested=message.month || now.month;
  if(!/^\d{4}-(0[1-9]|1[012])$/.test(requested) || requested>now.month) throw Error('Invalid month.');
  if(historyJob && !message.month && !message.history) return;
  if(!message.month && !message.history && !message.config && Date.now()<data.retryHistoryAt) return;
  const months=new Set([...historyMonths(requested,config),...historyMonths(now.month,config)]);
  for(const m of months){
    const cached=m===now.month ? data.monthDate===now.date && Date.now()-data.monthAt<reconcileAfter : data.complete[m];
    if((cached && !message.history) || historyJob?.remaining.has(m)) continue;
    if(!historyJob) historyJob={pending:new Set(),remaining:new Set(),controller:new AbortController(),failed:false};
    historyJob.pending.add(m);
    historyJob.remaining.add(m);
  }
  data.syncing=!!historyJob;
  if(historyJob) data.historyError=false;
}
async function ensureAlarm(){
  if((await chrome.alarms.get(alarm))?.periodInMinutes!==periodInMinutes){
    await chrome.alarms.create(alarm,{periodInMinutes});
  }
}
async function sync(message){
  if(message.clear){
    cancelHistory();
    retryAt=0;
    await local.clear();
    await chrome.alarms.clear(alarm);
    await badge();
    return;
  }
  const saved=await local.get(['key','data','config','retryAt']);
  const key=message.key || saved.key;
  if(!key) return;
  retryAt=Math.max(retryAt,saved.retryAt || 0);
  if(saved.key) await ensureAlarm();
  if(message.automatic && saved.data && Date.now()-(saved.data.requestedAt ?? saved.data.at)<visibleInterval-250) return;
  const config=message.config || saved.config || {};
  let data=saved.data;
  const historyOnly=(message.month || message.history) && !message.config && !message.key && data;
  if(!historyOnly){
    const requestedAt=Date.now();
    const owner=await readOwner(key);
    if(!owner?.id || !owner.timezone) throw Error('Check your API key and account access.');
    if(data && data.id!==owner.id) throw Error('Disconnect before switching accounts.');
    if(message.key || message.config) cancelHistory();
    data ??= {id:owner.id,records:{},complete:{}};
    if(data.incomplete!==undefined){
      data.monthDate=clock(data.zone,new Date(data.at)).date;
      delete data.incomplete;
    }
    updateToday(data,owner,requestedAt);
  }
  const now=clock(data.zone);
  startHistory(data,config,now,message);
  await Promise.all([
    local.set(message.config || message.key ? {key,data,config} : {data}),
    historyOnly ? undefined : badge(data,config),
    !saved.key ? ensureAlarm() : undefined
  ]);
  if(historyJob && !historyJob.running){
    const job=historyJob;
    job.running=true;
    // Two downloads at most. Both can pick up additional requests during navigation.
    Promise.all([loadHistory(job,key,data.id),loadHistory(job,key,data.id)]).catch(()=>{
      if(historyJob===job) cancelHistory();
    });
  }
}
let liveRequest;
function run(message){
  const live=!message.key && !message.config && !message.clear && !message.month && !message.history;
  if(live && liveRequest) return liveRequest;
  const result=enqueue(()=>sync(message)).then(()=>({ok:true})).catch(async error=>{
    await chrome.action.setBadgeText({text:'!'});
    return {error:error.message.startsWith('DeskTime returned') ||
      error.message.startsWith('Disconnect') || error.message.startsWith('Check your') ? error.message : 'Refresh failed. Check your connection and API key.'};
  });
  if(live){
    liveRequest=result;
    result.finally(()=>{if(liveRequest===result) liveRequest=undefined;});
  } else if(message.clear || message.config || message.key) liveRequest=undefined;
  return result;
}
chrome.runtime.onMessage.addListener((message,sender,reply)=>{
  if(sender.id!==chrome.runtime.id) return;
  run(message).then(reply);
  return true;
});
chrome.alarms.onAlarm.addListener(a=>{if(a.name===alarm) run({automatic:true});});
chrome.runtime.onStartup.addListener(()=>run({}));
chrome.runtime.onInstalled.addListener(()=>run({}));
