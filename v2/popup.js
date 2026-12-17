import {calculate,clock,defaults,estimateSeconds,pad,seconds,shift,yearStart,historyMonths,hasMonth,visibleInterval,staleAfter} from './time.js';

const $=s=>document.querySelector(s);
const fmt=n=>{
  const m=Math.round(Math.abs(n)/60);
  return m>=60 ? Math.floor(m/60)+'h '+pad(m%60)+'m' : m+'m';
};
const signed=n=>(n<0?'−':'+')+fmt(n);
const days=n=>n+' day'+(n===1?'':'s');
const label=m=>new Date(m+'-01T00:00Z').toLocaleDateString('en-GB',{month:'long',year:'numeric',timeZone:'UTC'});
let data,c,selected='',visible=false,busy=false,follow=true;
function notice(text=''){
  $('#message').textContent=text;
  $('#message').hidden=!text;
}
function cell(name,value,note='',style=''){
  const div=document.createElement('div');
  for(const [tag,text] of [['span',name],['b',value],['small',note]]){
    const el=document.createElement(tag);
    el.textContent=text;
    if(tag==='b') el.className=style;
    div.append(el);
  }
  return div;
}
const hero=n=>cell('',n<0?signed(-n):fmt(n),n<0?'Overtime':'','hero');
function render(){
  if(!data || !$('form').hidden) return;
  const now=clock(data.zone);
  if(follow) selected=now.month;
  const age=Math.max(0,Math.floor((Date.now()-data.at)/1000));
  const sameDay=clock(data.zone,new Date(data.at)).date===now.date;
  const fresh=age*1000<staleAfter && sameDay;
  const extra=estimateSeconds(data,now.date);
  const current=selected===now.month;
  const d=calculate(now.month,data.records,c,now,extra);
  const m=current ? d : calculate(selected,data.records,c,now);
  const late=x=>cell('Can arrive late by',x.late?fmt(x.late):'None',
    signed(x.surplus)+' after target'+(x.projection?' at '+c.end:'')+' · 90m reserve');
  const left=d.todayGoal-d.today;
  const finish=Math.ceil((now.time+Math.max(0,left))/60);
  const status=!fresh?'Cached':!data.online?'Offline':data.estimateAt==null?'Online':'Online · estimated';
  $('#status').textContent=busy?'Refreshing…':status+' · '+new Date(data.at).toLocaleTimeString('en-GB',{timeZone:data.zone,hour:'2-digit',minute:'2-digit',second:'2-digit'});
  $('#status').title=data.source==='apps'?'Productive app durations':'DeskTime summary';
  $('#stamp').textContent=now.date+' · '+data.zone;
  $('#daily').replaceChildren(hero(left),cell('Arrived',sameDay && data.arrival || '—'),
    cell('Done',fmt(d.today),'of '+fmt(d.todayGoal)),
    cell('Finish at',left>0?pad(Math.floor(finish/60)%24)+':'+pad(finish%60):'—',left>0?(finish>=1440?'Tomorrow':'If working now'):''),
    hasMonth(data,now.month)?late(d):cell('Can arrive late by','—',data.syncing?'Loading month…':'Month unavailable'));
  $('progress').value=d.todayGoal?Math.min(1,d.today/d.todayGoal):1;
  $('#heading').textContent='Remaining in '+label(selected);
  $('#next').disabled=current || busy;
  $('#prev').disabled=busy;
  $('#history').disabled=busy || data.syncing;
  $('#history').textContent=data.syncing?'Syncing history…':'Refresh history';
  if(!hasMonth(data,selected)){
    $('#monthly').replaceChildren();
    $('#pay').replaceChildren();
    $('#reveal').hidden=true;
    $('#warning').textContent=data.syncing?'Loading monthly totals…':'Month unavailable. Refresh history to retry.';
    return;
  }
  const projected=m.goal-m.done-m.projection;
  $('#monthly').replaceChildren(hero(m.goal-m.done),
    cell('Target',fmt(m.goal),days(m.days)+(m.goal===m.days*seconds(c.target)?' × '+fmt(seconds(c.target)):'')),
    cell(current?'To date':'Productive',fmt(m.done),'of '+fmt(m.due)+' due'+(m.worked?' · avg '+fmt(m.done/m.worked)+'/day':'')),
    cell('Balance',signed(m.balance),m.projection?signed(m.surplus)+' by '+c.end+' if working':'',m.balance<0?'negative':'positive'),
    ...(current?[cell(m.projection?'At '+c.end:'Remaining',projected<0?signed(-projected):fmt(projected)+' left',
      projected<0?'Overtime':m.future?fmt(projected/m.future)+'/day for '+days(m.future):'No more workdays'),late(m)]:[]));
  const money=n=>!c.salary?'—':visible?Math.round(n).toLocaleString('en-IN'):'••••';
  const unavailable=historyMonths(selected,c).some(month=>!hasMonth(data,month)) || m.unknown || (current && !sameDay);
  $('#pay').replaceChildren(cell('Salary',money(c.salary)),cell('Absent',days(m.absent),'Estimated'),
    cell('Deduction',money(m.deduction),m.settled?days(m.settled)+' refunded':''),
    cell('Net pay',unavailable?'—':money(m.net),current?'So far this month':'Estimated'),
    cell('Leaves taken',unavailable?'—':m.taken+' of 18','Since '+label(yearStart(selected))),
    cell('Pending to settle',unavailable?'—':days(m.pending)));
  $('#warning').textContent=data.historyError?'History refresh failed. Check cached totals.':
    unavailable?(data.syncing?'Loading leave totals…':'Incomplete history. Check tracking start and refresh.'):!fresh?'Cached totals. Refresh for current estimates.':'';
  $('#reveal').hidden=!c.salary;
}
const fields=['target','end','since','salary','prior','carry'];
const lists=['holidays','half','leave'];
const weekdays=['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].map((name,i)=>{
  const label=document.createElement('label'),check=document.createElement('input'),time=document.createElement('input');
  check.type='checkbox';
  time.type='time';
  time.setAttribute('aria-label',name+' target');
  label.append(check,name,time);
  $('#week').append(label);
  return {i,check,time};
});
function edit(pay=false){
  $('main').hidden=true;
  $('form').hidden=false;
  $('#formTitle').textContent=data?'Settings':'Connect your DeskTime account';
  $('#key').required=!data;
  $('#key').value='';
  $('#key').placeholder=data?'Saved · leave blank to keep existing key':'Paste your personal API key';
  $('#clear').hidden=$('#cancel').hidden=!data;
  for(const f of fields) $('#'+f).value=c[f] || '';
  for(const f of lists) $('#'+f).value=c[f].join(', ');
  for(const {i,check,time} of weekdays){
    check.checked=c.days.includes(i);
    time.value=c.overrides[i] || '';
  }
  if(pay) $('#salary').focus();
}
async function read(){
  const saved=await chrome.storage.local.get(['config','data']);
  data=saved.data;
  c={...defaults,...saved.config};
}
function show(){
  $('form').hidden=true;
  $('form').reset();
  $('main').hidden=!data;
  if(!data) edit();
  else render();
  window.scrollTo(0,0);
}
async function refresh(message={}){
  if(busy) return;
  busy=true;
  notice();
  $('#save').disabled=$('#refresh').disabled=$('#settings').disabled=$('#clear').disabled=$('#editPay').disabled=$('#cancel').disabled=true;
  render();
  try{
    const result=await chrome.runtime.sendMessage(message);
    if(result.error) throw Error(result.error);
    await read();
    if(message.month) {
      selected=message.month;
      follow=selected===clock(data.zone).month;
    } else if(message.config || message.clear) follow=true;
    show();
  } catch(error){
    notice(error.message);
    window.scrollTo(0,0);
  } finally {
    busy=false;
    $('#save').disabled=$('#refresh').disabled=$('#settings').disabled=$('#clear').disabled=$('#editPay').disabled=$('#cancel').disabled=false;
    render();
  }
}
$('form').onsubmit=e=>{
  e.preventDefault();
  const config={days:[],overrides:{}};
  for(const f of fields) config[f]=['salary','prior','carry'].includes(f)?Number($('#'+f).value):$('#'+f).value;
  for(const f of lists){
    config[f]=$('#'+f).value.split(/[,\s]+/).filter(Boolean);
    for(const date of config[f]){
      if(!/^\d{4}-\d\d-\d\d$/.test(date) || !Number.isFinite(Date.parse(date)) || new Date(date).toISOString().slice(0,10)!==date){
        notice('Invalid date in '+f+'. Use YYYY-MM-DD.');
        window.scrollTo(0,0);
        return;
      }
    }
  }
  for(const {i,check,time} of weekdays){
    if(check.checked) config.days.push(i);
    if(time.value) config.overrides[i]=time.value;
  }
  if(!config.days.length || !seconds(config.target)) return notice('Choose workdays and a nonzero target.');
  config.openingYear=yearStart(clock(data?.zone).month);
  refresh({config,key:$('#key').value.trim()});
};
$('#settings').onclick=()=>edit();
$('#editPay').onclick=()=>edit(true);
$('#cancel').onclick=()=>{notice();show();};
$('#clear').onclick=()=>{if(confirm('Remove the saved key, time history and settings?')) refresh({clear:true});};
$('#refresh').onclick=()=>{if($('form').hidden) refresh();};
$('#history').onclick=()=>refresh({month:selected,history:true});
$('#expand').onclick=()=>chrome.tabs.create({url:chrome.runtime.getURL('popup.html')});
function navigate(month){
  if(!historyMonths(month,c).every(m=>hasMonth(data,m))) return refresh({month});
  selected=month;
  follow=month===clock(data.zone).month;
  render();
}
$('#prev').onclick=()=>navigate(shift(selected,-1));
$('#next').onclick=()=>navigate(shift(selected,1));
function reveal(on){visible=on;render();}
$('#reveal').onpointerdown=()=>reveal(true);
$('#reveal').onkeydown=e=>{if([' ','Enter'].includes(e.key)) reveal(true);};
for(const event of ['pointerup','pointercancel','blur','keyup']) window.addEventListener(event,()=>reveal(false));
chrome.storage.onChanged.addListener((changes,area)=>{
  if(area!=='local' || busy) return;
  if(changes.config) c={...defaults,...changes.config.newValue};
  if(changes.data){
    data=changes.data.newValue;
    if(!data) show();else render();
  }
});
// Hidden tabs rely on the background alarm. Never interrupt an open settings form.
let polling=false,lastAttempt=0;
async function poll(){
  if(document.hidden || busy || polling || !data || !$('form').hidden) return;
  if(Date.now()-Math.max(lastAttempt,data.requestedAt ?? data.at)<visibleInterval-100) return;
  polling=true;
  lastAttempt=Date.now();
  try { await chrome.runtime.sendMessage({automatic:true}); }
  catch { /* A disconnected worker leaves the last cached snapshot visible. */ }
  finally { polling=false; }
}
await read();
show();
poll();
document.addEventListener('visibilitychange',()=>{if(!document.hidden){render();poll();}});
setInterval(()=>{if(!document.hidden){render();poll();}},1000);
