// Read-only checks. Run with Node 22.18+ from the project root.
import assert from 'node:assert/strict';
import {calculate,clock,estimateSeconds,shift,yearStart,pad} from './time.js';

assert.equal(shift('2026-01',-1),'2025-12');
assert.equal(yearStart('2026-10'),'2025-11');
assert.equal(clock('Asia/Kolkata',new Date('2026-12-31T19:00Z')).date,'2027-01-01');
const now={date:'2026-12-17',month:'2026-12',time:16*3600+45*60};
const rows={};
for(let i=1;i<=17;i++){
  const date='2026-12-'+pad(i);
  const worked=![0,6].includes(new Date(date).getUTCDay()) && i!==1;
  rows[date]={worked,productive:worked?510*60:0};
}
rows[now.date].productive=430*60;
rows['2026-12-02'].productive-=11*60;
const config={since:'2026-12-01',salary:50000,prior:4};
const calc=(options={})=>calculate(now.month,rows,{...config,...options},now);
const m=calc();
assert.equal(m.todayGoal-m.today,80*60);
assert.equal(m.goal,187*3600);
assert.equal(m.due,102*3600);
assert.equal(m.balance,-91*60);
assert.equal(m.surplus,14*60);
assert.equal(m.late,0);
assert.equal(m.goal-m.done-m.projection,5086*60);
assert.equal(m.future,10);
assert.equal(m.taken,5);
assert.equal(m.net,47600);
assert.equal(calc({holidays:['2026-12-01']}).absent,0);
assert.equal(calc({half:[now.date]}).todayGoal,255*60);
rows['2026-12-05']={worked:true,productive:7200};
assert.equal(calc().pending,4);
assert.equal(calc().net,50000);
assert.equal(calc().late,44*60);
rows['2026-12-02'].productive=14400;
assert.equal(calc().absent,1.5);
rows['2026-12-02'].productive--;
assert.equal(calc().absent,2);
delete rows['2026-12-02'];
assert.equal(calc().unknown,1);

// Mock Chrome and DeskTime. Never use a real credential or make network calls.
const RealDate=Date;
let time=Date.parse('2026-12-17T10:00Z');
globalThis.Date=class extends RealDate {
  static now(){return time;}
  constructor(...args){super(...(args.length?args:[time]));}
};
let state={},listener,badge,alarm={periodInMinutes:5};
const event={addListener(){}};
globalThis.chrome={
  runtime:{id:'test',onInstalled:event,onStartup:event,onMessage:{addListener(fn){listener=fn;}}},
  alarms:{onAlarm:event,get:async()=>alarm,create:async(name,options)=>{alarm=options;},clear:async()=>{alarm=null;}},
  action:{setBadgeText:async v=>{badge=v.text;},setBadgeBackgroundColor:async()=>{}},
  storage:{local:{get:async()=>structuredClone(state),set:async v=>Object.assign(state,structuredClone(v)),clear:async()=>{state={};}}}
};
const owner={id:42,timezone:'Asia/Kolkata',arrived:'2026-12-17 08:56:00',productiveTime:3600,isOnline:true};
let live=0;
const reports=[];
globalThis.fetch=async(url,opts)=>{
  assert.equal(opts.headers['X-API-Key'],'test-key');
  const date=new URL(url).searchParams.get('date');
  if(!date){
    live++;
    return {ok:true,json:async()=>owner};
  }
  await new Promise(resolve=>reports.push({date,resolve,signal:opts.signal}));
  const people={42:{...owner,productiveTime:200},99:{id:99,productiveTime:987654}};
  return {ok:true,json:async()=>({employees:{[date]:people,[date.slice(0,8)+'17']:people}})};
};
await import('./worker.js');
const send=msg=>new Promise(resolve=>listener(msg,{id:'test'},resolve));
assert.deepEqual(await send({key:'test-key',config:{}}),{ok:true});
assert.equal(state.data.arrival,'08:56');
assert.equal(badge,'7:30');
assert.equal(alarm.periodInMinutes,0.5);
assert.equal(state.data.syncing,true);
assert.deepEqual(reports.map(r=>r.date),['2026-12-01','2026-11-01']);
// A slow monthly report must neither block nor overwrite a newer live sample.
owner.productiveTime=5400;
await Promise.all([send({}),send({}),send({automatic:true})]);
assert.equal(live,2);
assert.equal(badge,'7:00');
assert.equal(state.data.records[now.date].productive,5400);
await send({automatic:true});
assert.equal(live,2);
for(const r of reports) r.resolve();
await new Promise(resolve=>setImmediate(resolve));
assert.equal(state.data.syncing,false);
assert.equal(state.data.records[now.date].productive,5400);
assert.equal(state.data.records['2026-11-01'].productive,200);
assert(!JSON.stringify(state).includes('987654'));
time+=5000;
await send({automatic:true});
assert.equal(live,3);
assert.equal(reports.length,2);
await send({month:'2026-11'});
assert.equal(reports.length,2);
assert.equal(live,3);
time+=15*60000;
await send({});
assert.equal(reports.length,3);
reports[2].resolve();
await new Promise(resolve=>setImmediate(resolve));
await send({history:true});
assert.equal(reports.length,5);
assert.equal(live,4);
// The summary may lag productive app totals by several minutes. Include
// nonproductive groups when checking coverage but never count them as work.
const calls=[];
owner.productiveTime=26820;
owner.desktimeTime=27223;
owner.apps={'1':{a:{duration:27000,name:'private-app'},b:{duration:'142'}},'0':{c:{duration:80}},'-1':{d:{duration:1}}};
globalThis.fetch=async url=>{
  calls.push(new URL(url).pathname);
  return {ok:true,json:async()=>owner};
};
const sample=async (ms=5000)=>{
  time+=ms;
  assert.deepEqual(await send({}),{ok:true});
  return estimateSeconds(state.data,now.date);
};
assert.equal(await sample(),0);
assert.deepEqual(calls,['/api/v2/json/employee/apps']);
assert.equal(state.data.records[now.date].productive,27142);
assert.equal(state.data.source,'apps');
assert.equal(badge,'0:58');
assert(!JSON.stringify(state).includes('private-app'));
assert.equal(await sample(),5);
assert.equal(await sample(),10);
assert.equal(estimateSeconds(state.data,'2026-12-18'),0);
assert.equal(estimateSeconds(state.data,now.date,time+60000),0);
assert.equal(await sample(30000),40);
assert.equal(badge,'0:57');
assert.equal(await sample(30000),60);
assert.equal(await sample(30000),60);
owner.apps['0'].c.duration+=5;
owner.desktimeTime+=5;
assert.equal(await sample(),0);
assert.equal(await sample(),0);
owner.apps['1'].a.duration+=5;
owner.desktimeTime+=5;
assert.equal(await sample(),0);
assert.equal(await sample(),5);
owner.isOnline=false;
assert.equal(await sample(),0);
owner.isOnline=true;
assert.equal(await sample(),0);
assert.equal(await sample(65000),0);
owner.apps['1'].a.duration=-1;
await sample();
assert.equal(state.data.records[now.date].productive,26820);
assert.equal(state.data.source,'summary');
delete owner.apps['1'].a;
await sample();
assert.equal(state.data.records[now.date].productive,26820);
owner.apps={'1':{},'0':{a:{duration:owner.desktimeTime}}};
await sample();
assert.equal(state.data.records[now.date].productive,0);
globalThis.fetch=async url=>url.endsWith('/apps') ? {ok:false,status:403} :
  {ok:true,json:async()=>({...owner,apps:undefined})};
await sample();
assert.equal(state.data.records[now.date].productive,26820);
const cached=structuredClone(state);
globalThis.fetch=async()=>({ok:false,status:401});
assert.match((await send({key:'invalid'})).error,/401/);
assert.deepEqual(state,cached);
let attempts=0;
globalThis.fetch=async()=>{attempts++;return {ok:false,status:429,headers:new Headers({'Retry-After':'90'})};};
assert.match((await send({})).error,/429/);
time+=30000;
assert.match((await send({})).error,/429/);
assert.equal(attempts,1);
await send({clear:true});
assert.equal(reports[3].signal.aborted,true);
for(const r of reports) r.resolve();
await new Promise(resolve=>setImmediate(resolve));
assert.equal(alarm,null);
assert.deepEqual(state,{});
console.log('Time, app totals, estimation, fallback, leave, pay, refresh, history, throttling and disconnect checks passed.');
