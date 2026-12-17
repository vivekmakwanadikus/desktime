export const defaults = { target:'08:30', end:'18:30', days:[1,2,3,4,5], holidays:[], half:[], leave:[], overrides:{}, salary:0, prior:0, carry:0, since:'' };
export const pad = n => String(n).padStart(2,'0');
export const seconds = s => Number(s.slice(0,2))*3600 + Number(s.slice(3,5))*60;
export function clock(zone, now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-GB',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).formatToParts(now);
  const p = Object.fromEntries(parts.map(x=>[x.type,x.value]));
  const date = [p.year,p.month,p.day].join('-');
  return {date, month:date.slice(0,7), time:+p.hour*3600 + +p.minute*60 + +p.second};
}
export function shift(month,n) {
  const [y,m] = month.split('-').map(Number);
  return new Date(Date.UTC(y,m-1+n,1)).toISOString().slice(0,7);
}
// All V1 Diwali cutoffs through 2030 fall on November 1.
export const yearStart = m => (+m.slice(0,4) - (m.slice(5) < '11' ? 1 : 0))+'-11';
export const visibleInterval=5000;
export const staleAfter=60000;
// Repeated reads can return the same tracking sample. Bound interpolation even
// when DeskTime keeps reporting "online" with no further activity.
export function estimateSeconds(data,date,at=Date.now()){
  if(!data.online || data.sampleDate!==date || data.estimateAt==null || at-data.at>=staleAfter) return 0;
  return Math.floor(Math.max(0,Math.min(at-data.estimateAt,staleAfter))/1000);
}
export function historyMonths(month,config){
  const months=[month];
  for(let m=shift(month,-1);m>=yearStart(month);m=shift(m,-1)){
    if(config?.since && m<config.since.slice(0,7)) break;
    months.push(m);
  }
  return months;
}
export function hasMonth(data,month){
  // Older V2 snapshots included the full current month with every daily read.
  const current=data.monthDate ?? (data.incomplete!==undefined ? clock(data.zone,new Date(data.at)).month : '');
  return !!data.complete[month] || current.slice(0,7)===month;
}
export function calculate(month, records, config, now, extra=0) {
  const c = {...defaults,...config};
  const start = yearStart(month);
  const first = c.since || Object.keys(records).filter(k=>records[k].worked).sort()[0];
  if(c.openingYear && c.openingYear!==start) c.prior=c.carry=0;
  let pending=+c.carry + +c.prior, taken=+c.prior;
  let goal=0, due=0, done=0, days=0, future=0, worked=0, todayGoal=0;
  let absent, settled, off, unknown=0;
  for(let m=start; m<=month; m=shift(m,1)) {
    absent=off=0;
    const count = (Date.parse(shift(m,1)+'-01') - Date.parse(m+'-01'))/86400000;
    for(let i=1;i<=count;i++){
      const key=m+'-'+pad(i), row=records[key], weekday=new Date(key).getUTCDay();
      const rest=!c.days.includes(weekday) || c.holidays.includes(key);
      const half=c.half.includes(key), manual=c.leave.includes(key);
      const past=key<now.date, active=row?.worked;
      const eligible=first ? key>=first : true;
      const missed=manual || (past && eligible && row && !active);
      const value=(row?.productive || 0)+(key===now.date ? extra : 0);
      if(rest && active) off++;
      if(!rest && key<=now.date){
        if(missed) absent++;
        else if(past && active && !half) absent+=value<14400 ? 1 : value<=18000 ? .5 : 0;
        else if(past && !row && eligible) unknown++;
      }
      if(m!==month) continue;
      const weight=rest || missed || (c.since && key<c.since) ? 0 : half ? .5 : 1;
      const target=weight*seconds(c.overrides[weekday] || c.target);
      goal+=target;
      days+=weight;
      if(key<=now.date){
        due+=target;
        done+=value;
        if(active) worked++;
      } else future+=weight;
      if(key===now.date) todayGoal=target;
    }
    taken+=absent;
    settled=Math.min(pending+absent,off);
    pending+=absent-settled;
  }
  const today=(records[now.date]?.productive || 0)+extra;
  const projection=todayGoal ? Math.max(0,seconds(c.end)-now.time) : 0;
  const balance=done-due, surplus=balance+projection;
  const rate=c.salary*12/250;
  return {goal,due,done,days,future,worked,todayGoal,today,projection,balance,surplus,
    late:Math.max(0,surplus-5400),absent,settled,taken,pending,unknown,
    deduction:rate*absent,refund:rate*settled,net:c.salary-rate*(absent-settled)};
}
