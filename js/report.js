// Health report (Phase 7): overall health score, heart & blood tests, plan. Runs on this device only.
// Personal details (checkups, family history, medicine, food, goals) are NOT in this file: they come from
// S.hp, a private profile imported in Insights → Heart, saved with your data and encrypted backups.
(function(){
let PLAN=[];
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const TZ=Intl.DateTimeFormat().resolvedOptions().timeZone||'Australia/Sydney';
const dk=k=>{const[y,m,d]=k.split('-').map(Number);return Date.UTC(y,m-1,d)};
const kd=t=>new Date(t).toISOString().slice(0,10);
const add=(k,n)=>kd(dk(k)+n*864e5);
const gap=(a,b)=>Math.round((dk(b)-dk(a))/864e5);
const MON=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
const WD=['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
const dl=k=>{const p=String(k).split('-');return p.length==3?(+p[2])+' '+MON[p[1]-1]:String(k)};
const wd=k=>new Date(dk(k)).getUTCDay();
const hf=new Intl.DateTimeFormat('en-GB',{timeZone:TZ,hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
const df=new Intl.DateTimeFormat('en-CA',{timeZone:TZ});
const lhour=iso=>{const[h,m]=hf.format(new Date(iso)).split(':').map(Number);return h+m/60};
const ldate=iso=>df.format(new Date(iso));
const clock=h=>{h=((h%24)+24)%24;let H=Math.floor(h),M=Math.round((h-H)*60);if(M==60){H=(H+1)%24;M=0}return (H%12||12)+(M?':'+String(M).padStart(2,'0'):'')+(H<12?'am':'pm')};
const ok=v=>v!=null&&isFinite(v);
const avg=a=>{a=a.filter(ok);return a.length?a.reduce((s,v)=>s+v,0)/a.length:null};
const sum=a=>a.reduce((s,v)=>s+(ok(v)?+v:0),0);
const sdv=a=>{a=a.filter(ok);const m=avg(a);return a.length>1?Math.sqrt(sum(a.map(v=>(v-m)**2))/(a.length-1)):null};
const f=(v,n=0)=>ok(v)?(+v).toLocaleString('en-AU',{minimumFractionDigits:n,maximumFractionDigits:n}):'–';
const pc=(a,b)=>ok(a)&&ok(b)&&b?(a-b)/b*100:null;
const roll=(a,w)=>a.map((_,i)=>{const s=a.slice(Math.max(0,i-w+1),i+1).filter(ok);return s.length>=Math.min(3,w)?avg(s):null});
const pear=(xs,ys)=>{const p=xs.map((x,i)=>[x,ys[i]]).filter(([x,y])=>ok(x)&&ok(y));const n=p.length;if(n<8)return{r:null,n};const mx=avg(p.map(q=>q[0])),my=avg(p.map(q=>q[1]));let a=0,b=0,c=0;for(const[x,y]of p){a+=(x-mx)*(y-my);b+=(x-mx)**2;c+=(y-my)**2}return{r:b&&c?a/Math.sqrt(b*c):null,n}};
const sign=v=>ok(v)?(v>0?'+':v<0?'−':'')+f(Math.abs(v),0):'–';
const DAYN={ua:'Upper A',la:'Lower A',ub:'Upper B',lb:'Lower B',chest:'Chest',back:'Back',shoulders:'Shoulders',legs:'Legs'};
const GROUPS=['Chest','Back','Shoulders','Arms','Quads','Hams & glutes','Calves','Core'];
const MUS={'Barbell bench press':'Chest','Incline dumbbell press':'Chest','Cable fly (high to low)':'Chest','Chest dips':'Chest','Push-ups':'Chest',
'Chest-supported row':'Back','Wide lat pulldown':'Back','Seated cable row':'Back','Single-arm dumbbell row':'Back','Back extensions':'Back',
'Machine shoulder press':'Shoulders','Seated dumbbell press':'Shoulders','Dumbbell lateral raise':'Shoulders','Face pulls':'Shoulders','Rear delt fly':'Shoulders',
'EZ-bar curl':'Arms','Hammer curl':'Arms','Barbell curl':'Arms','Alternating dumbbell curl':'Arms','Overhead cable extension':'Arms','Overhead dumbbell extension':'Arms','Rope pushdown':'Arms',
'Leg press':'Quads','Hack squat':'Quads','Leg extension':'Quads','Walking lunges':'Quads',
'Trap bar deadlift':'Hams & glutes','Romanian deadlift':'Hams & glutes','Seated leg curl':'Hams & glutes','Lying leg curl':'Hams & glutes','Hip thrust':'Hams & glutes','Hip adduction machine':'Hams & glutes','Hip abduction machine':'Hams & glutes',
'Standing calf raise':'Calves','Seated calf raise':'Calves',
'Cable crunch':'Core','Pallof press':'Core','Hanging leg raise':'Core','Plank':'Core','Russian twists':'Core','Dead bug':'Core'};
const EXN={WALKING:'Walking',STRENGTH_TRAINING:'Strength',WEIGHTLIFTING:'Strength',WEIGHTS:'Strength',WORKOUT:'Workout',SWIMMING:'Swimming',TREADMILL:'Treadmill',RACKET_SPORTS:'Racquet sports',AEROBIC_WORKOUT:'Aerobic',SOCCER:'Soccer',BIKING:'Cycling',RUNNING:'Running'};
const STR=new Set(['STRENGTH_TRAINING','WEIGHTLIFTING','WEIGHTS']);
/* ---------- analysis engine ---------- */
const cl=v=>ok(v)?Math.max(0,Math.min(100,v)):null;
function model(raw){
 const D=raw.data||{},H=raw.health||{},hd=H.days||{};
 const sl={};
 for(const s of H.sleep||[]){if(!s||s.nap||!s.end)continue;const o=sl[s.end]||(sl[s.end]={min:0,awake:0,deep:0,light:0,rem:0,staged:0,len:0});
  o.min+=s.asleep||0;o.awake+=s.awake||0;const st=s.stages||{};if(st.DEEP!=null){o.deep+=st.DEEP||0;o.light+=st.LIGHT||0;o.rem+=st.REM||0;o.staged+=s.asleep||0}
  if((s.asleep||0)>o.len){o.len=s.asleep;o.start=s.start;o.stop=s.stop;o.tl=s.tl||o.tl}}
 const all=[...new Set([...Object.keys(hd),...Object.keys(sl)])].filter(k=>/^\d{4}-\d\d-\d\d$/.test(k)).sort();
 if(!all.length)throw new Error('no Fitbit days in this backup');
 const first=all[0],end=all[all.length-1];
 const days=[];
 for(let k=first;k<=end;k=add(k,1)){const h=hd[k]||{},s=sl[k];const sh=s&&s.start?lhour(s.start):null;
  days.push({k,...h,sleepH:s?s.min/60:null,s,sh,dayS:s&&sh!=null?(sh>=5&&sh<15):null,
   deepP:s&&s.staged?s.deep/s.staged*100:null,remP:s&&s.staged?s.rem/s.staged*100:null,lightP:s&&s.staged?s.light/s.staged*100:null})}
 const idx={};days.forEach((d,i)=>idx[d.k]=i);
 const ex=(H.ex||[]).filter(e=>e&&e.start&&e.dur>=120&&e.dur<=4*3600).map(e=>({...e,k:ldate(e.start),nm:EXN[e.type]||String(e.type||'Other').toLowerCase().replace(/_/g,' ').replace(/^./,c=>c.toUpperCase())}));
 const seen=new Set();
 const ses=(D.sessions||[]).filter(s=>s&&s.done>0&&s.d&&!seen.has(s.id)&&seen.add(s.id)).sort((a,b)=>a.d<b.d?-1:a.d>b.d?1:0)
  .map(s=>({...s,name:DAYN[s.k]||s.k,min:s.mins>=5&&s.mins<=180?s.mins:null}));
 const lifts={};
 for(const s of ses){const names=[...new Set([...Object.keys(s.w||{}),...Object.keys(s.r||{})])];let vol=0,sets=0;s.mus={};
  const touched=names.length?names:(D.plans?.[s.k]||[]);s.groups=[...new Set(touched.map(n=>MUS[n]||'Other'))];
  for(const n of names){const w=+(s.w||{})[n]||null;const reps=((s.r||{})[n]||[]).filter(v=>v>0);const ns=reps.length||+(s.s||{})[n]||0;
   const v=w?w*sum(reps):0;vol+=v;sets+=ns;const g=MUS[n]||'Other';s.mus[g]=(s.mus[g]||0)+ns;
   const L=lifts[n]||(lifts[n]={name:n,g,pts:[]});const top=reps.length?Math.max(...reps):null;
   L.pts.push({d:s.d,w,reps,top,e1:w&&top?w*(1+top/30):null,vol:v,x:+(s.x||{})[n]||null})}
  s.vol=vol;s.sets=sets}
 const L=Object.values(lifts).map(l=>{const wp=l.pts.filter(p=>p.w);const a=wp[0],b=wp[wp.length-1];
  const last3=wp.slice(-3);const stall=wp.length>=3&&last3.every(p=>p.w===b.w);
  return{...l,n:wp.length,w0:a?.w,w1:b?.w,ch:a&&b?pc(b.w,a.w):null,stall,lastTop:b?.top,lastReps:b?.reps||[],xAvg:avg(l.pts.map(p=>p.x))}}).filter(l=>l.n>=1);
 const S28=add(end,-27);const rec=ses.filter(s=>s.d>=S28);
 const gSets={};GROUPS.forEach(g=>gSets[g]=0);rec.forEach(s=>{for(const g in s.mus)if(g in gSets)gSets[g]+=s.mus[g]});
 const gLast={};ses.forEach(s=>s.groups.forEach(g=>gLast[g]=s.d));
 const byType={};ses.forEach(s=>{const t=byType[s.name]||(byType[s.name]={n:0,c:[],min:[]});t.n++;t.c.push(s.total?s.done/s.total:null);t.min.push(s.min)});
 const base=days.slice(-31,-1);const last=days[days.length-1];
 const hb=avg(base.map(d=>d.hrv)),hs=sdv(base.map(d=>d.hrv)),rb=avg(base.map(d=>d.rhr)),rs=sdv(base.map(d=>d.rhr));
 const today=[...days].reverse().find(d=>ok(d.hrv))||last;
 const lastSleep=[...days].reverse().find(d=>ok(d.sleepH));
 const cH=ok(today.hrv)&&hs?cl(50+25*(today.hrv-hb)/hs):null,cR=ok(today.rhr)&&rs?cl(50-25*(today.rhr-rb)/rs):null,cS=lastSleep?cl(lastSleep.sleepH/7.5*100):null;
 const parts=[[cH,.4],[cR,.3],[cS,.3]].filter(p=>ok(p[0]));const score=parts.length?Math.round(sum(parts.map(p=>p[0]*p[1]))/sum(parts.map(p=>p[1]))):null;
 const az=days.map(d=>d.azm||0);const acute=sum(az.slice(-7)),chronic=sum(az.slice(-28))/4,acwr=chronic?acute/chronic:null;
 const gymDays=new Set(ses.map(s=>s.d));ex.forEach(e=>STR.has(e.type)&&gymDays.add(e.k));
 const nextH=(cond)=>avg(days.map((d,i)=>i+1<days.length&&cond(d)?days[i+1].hrv:null));
 const hrvAfterGym=nextH(d=>gymDays.has(d.k)),hrvAfterRest=nextH(d=>!gymDays.has(d.k));
 const C=[
  {a:'Sleep length',b:'HRV the same morning',...pear(days.map(d=>d.sleepH),days.map(d=>d.hrv))},
  {a:'Deep sleep %',b:'HRV the same morning',...pear(days.map(d=>d.deepP),days.map(d=>d.hrv))},
  {a:'Zone minutes',b:'HRV next morning',...pear(days.map(d=>d.azm),days.map((d,i)=>days[i+1]?.hrv))},
  {a:'Steps',b:'sleep that night',...pear(days.map(d=>d.steps),days.map((d,i)=>days[i+1]?.sleepH))},
  {a:'Sleep length',b:'resting heart rate',...pear(days.map(d=>d.sleepH),days.map(d=>d.rhr))},
  {a:'Sedentary time',b:'sleep that night',...pear(days.map(d=>d.sed),days.map((d,i)=>days[i+1]?.sleepH))}];
 const BT=bloodSum();
 const bH=avg(days.map(d=>d.hrv)),sH=sdv(days.map(d=>d.hrv)),bR=avg(days.map(d=>d.rhr)),sR=sdv(days.map(d=>d.rhr));
 const HS=days.map((d,i)=>{if(i<6)return null;const w=days.slice(i-6,i+1),wa=i==days.length-1?days.slice(i-7,i):w;
  const sleep=cl(avg(w.map(x=>x.sleepH))/7.5*100);
  const h=avg(w.map(x=>x.hrv)),r=avg(w.map(x=>x.rhr));const rc=[ok(h)&&sH?50+25*(h-bH)/sH:null,ok(r)&&sR?50-25*(r-bR)/sR:null].filter(ok);const recov=rc.length?cl(avg(rc)):null;
  const train=cl(w.filter(x=>gymDays.has(x.k)).length/4*100);
  const act=cl((Math.min(100,avg(wa.map(x=>x.steps))/100)+Math.min(100,sum(wa.map(x=>x.azm))/1.5))/2);
  const st=w.filter(x=>x.s&&x.s.start).map(x=>x.sh<15?x.sh+24:x.sh);const reg=st.length>=3?cl(100-sdv(st)*30):null;
  const sed=avg(wa.map(x=>x.sed));const sedS=ok(sed)?cl(100-(sed-420)/3):null;const shift=cl(100-w.filter(x=>x.dayS===true).length*15);
  const p={Training:train,Sleep:sleep,Recovery:recov,Activity:act,Balance:cl(avg([reg,sedS,shift]))};if(BT)p['Blood tests']=BT.score;const fd=typeof fdScore==='function'?fdScore(w.map(x=>x.k)):null;if(ok(fd))p.Food=fd;return{k:d.k,all:avg(Object.values(p)),...p,reg,sedS,shift}});
 return{BT,HS,D,H,days,idx,first,end,ex,ses,L,gSets,gLast,byType,hb,hs,rb,rs,today,lastSleep,score,cH,cR,cS,acute,chronic,acwr,gymDays,hrvAfterGym,hrvAfterRest,C,last};
}

/* ---------- charts ---------- */
const CH=[];
const niceStep=x=>{const p=10**Math.floor(Math.log10(x));const r=x/p;return(r<=1?1:r<=2?2:r<=2.5?2.5:r<=5?5:10)*p};
const fN=v=>Math.abs(v)>=1000?(+(v/1000).toFixed(1))+'k':String(+(+v).toFixed(2));
function bp(x,y0,y1,w){const h=Math.abs(y0-y1);if(h<.5)return'';const r=Math.min(3,w/2,h);if(y1<y0)return`M${x},${y0}V${y1+r}Q${x},${y1} ${x+r},${y1}H${x+w-r}Q${x+w},${y1} ${x+w},${y1+r}V${y0}Z`;return`M${x},${y0}V${y1-r}Q${x},${y1} ${x+r},${y1}H${x+w-r}Q${x+w},${y1} ${x+w},${y1-r}V${y0}Z`}
function draw(el,c){
 const W=el.clientWidth;if(!W)return;const H=c.h||170,L=c.l||38,R=10,T=12,B=22,iw=W-L-R,ih=H-T-B,n=c.x.length;if(!n){el.innerHTML='<p class="rsm rmute">No data yet.</p>';return}
 let vals=[];c.s.forEach(s=>s.v.forEach(v=>ok(v)&&vals.push(+v)));
 if(c.type=='stack')c.x.forEach((_,i)=>vals.push(sum(c.s.map(s=>s.v[i]))));
 if(ok(c.ref))vals.push(c.ref);if(c.band)vals.push(...c.band.filter(ok));if(!vals.length)vals=[0,1];
 let lo=ok(c.min)?c.min:Math.min(...vals),hi=ok(c.max)?c.max:Math.max(...vals);
 if(c.type=='bar'||c.type=='stack')lo=Math.min(0,lo);else if(!ok(c.min)){const p=(hi-lo)*.12||1;const m0=Math.min(...vals);lo-=p;hi+=p;if(m0>=0)lo=Math.max(0,lo)}
 if(hi<=lo)hi=lo+1;const st=niceStep((hi-lo)/3);lo=Math.floor(lo/st+1e-9)*st;hi=Math.ceil(hi/st-1e-9)*st;
 const ticks=[];for(let t=lo;t<=hi+st/2;t+=st)ticks.push(+t.toFixed(6));
 const bw=iw/n,X=i=>L+bw*(i+.5),Y=v=>T+ih-(v-lo)/(hi-lo)*ih;let g='';
 if(c.band&&ok(c.band[0])&&ok(c.band[1]))g+=`<rect x="${L}" width="${iw}" y="${Y(c.band[1])}" height="${Math.max(0,Y(c.band[0])-Y(c.band[1]))}" fill="rgba(255,255,255,.07)" rx="4"/>`;
 for(const t of ticks)g+=`<line x1="${L}" x2="${W-R}" y1="${Y(t)}" y2="${Y(t)}" stroke="var(--line)" stroke-width="${t==0?1:.6}"/><text x="${L-6}" y="${Y(t)+4}" text-anchor="end" font-size="11" fill="var(--mute)">${esc(c.yf?c.yf(t):fN(t))}</text>`;
 const xl=n<3?[...Array(n).keys()]:[0,Math.floor((n-1)/2),n-1];
 for(const i of xl){const a=n==1?'middle':i==0?'start':i==n-1?'end':'middle';const x=n==1?X(i):i==0?L:i==n-1?W-R:X(i);g+=`<text x="${x}" y="${H-5}" text-anchor="${a}" font-size="11" fill="var(--mute)">${esc(c.xl?c.xl(c.x[i]):dl(c.x[i]))}</text>`}
 const w=Math.max(2,Math.min(22,bw*(c.type=='stack'?.7:.62))),y0=Y(Math.max(lo,0));
 if(c.type=='bar'){const s=c.s[0];s.v.forEach((v,i)=>{if(!ok(v))return;const col=c.col?c.col(v,i):s.c;g+=`<path d="${bp(X(i)-w/2,y0,Y(v),w)}" fill="${col}"/>`})}
 else if(c.type=='stack'){c.x.forEach((_,i)=>{let acc=0;c.s.forEach((s,j)=>{const v=+s.v[i]||0;if(v<=0)return;const ya=Y(acc),yb=Y(acc+v);const top=c.s.slice(j+1).every(q=>!(+q.v[i]>0));
  g+=top?`<path d="${bp(X(i)-w/2,ya,yb+(acc>0?0:0),w)}" fill="${s.c}"/>`:`<rect x="${X(i)-w/2}" y="${yb}" width="${w}" height="${Math.max(0,ya-yb-1.5)}" fill="${s.c}"/>`;acc+=v})})}
 else{for(const s of c.s){let d='',pen=false;s.v.forEach((v,i)=>{if(!ok(v)){pen=false;return}d+=(pen?'L':'M')+X(i).toFixed(1)+','+Y(v).toFixed(1);pen=true});
  if(c.type!='dot'&&!s.dotsOnly)g+=`<path d="${d}" fill="none" stroke="${s.c}" stroke-width="${s.wd||2}" stroke-linejoin="round" stroke-linecap="round" ${s.dash?'stroke-dasharray="4 4"':''}/>`;
  if(c.type=='dot'||s.dots)s.v.forEach((v,i)=>{if(ok(v))g+=`<circle cx="${X(i)}" cy="${Y(v)}" r="${c.type=='dot'?4.5:3}" fill="${c.col&&(c.type=='dot'||s.n=='LDL')?c.col(v,i):s.c}" stroke="var(--card)" stroke-width="2"/>`})}}
 if(ok(c.ref))g+=`<line x1="${L}" x2="${W-R}" y1="${Y(c.ref)}" y2="${Y(c.ref)}" stroke="#fff" stroke-opacity=".55" stroke-dasharray="3 4"/><text x="${W-R}" y="${Y(c.ref)-5}" text-anchor="end" font-size="11" fill="#d1d1d6">${esc(c.refl||fN(c.ref))}</text>`;
 el.innerHTML=`<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(c.label||'chart')}">${g}<line class="rvl" y1="${T}" y2="${T+ih}" stroke="#fff" stroke-opacity=".35" opacity="0"/></svg><div class="rtip"></div>`;
 el._c={c,X,bw,L,n,T,W};
 if(!el._b){el._b=1;el.addEventListener('pointermove',hov);el.addEventListener('pointerdown',hov);el.addEventListener('pointerleave',e=>{const t=e.currentTarget;t.querySelector('.rtip').style.opacity=0;t.querySelector('.rvl')?.setAttribute('opacity',0)})}
}
function hov(e){const t=e.currentTarget,o=t._c;if(!o)return;const{c,X,bw,L,n,T,W}=o;const x=e.clientX-t.getBoundingClientRect().left;const i=Math.max(0,Math.min(n-1,Math.floor((x-L)/bw)));
 const vf=c.vf||(v=>fN(v));let h=`<b>${esc(c.xf?c.xf(c.x[i],i):c.xl?c.xl(c.x[i]):dl(c.x[i]))}</b>`;
 for(const s of c.s){if(s.hide)continue;const v=s.v[i];h+=`<br><i style="background:${s.c}"></i>${esc(s.n)}: ${ok(v)?esc(vf(v,s)):'–'}`}
 if(c.type=='stack')h+=`<br>Total: ${esc(vf(sum(c.s.map(s=>s.v[i]))))}`;
 const tip=t.querySelector('.rtip');tip.innerHTML=h;tip.style.left=Math.max(70,Math.min(W-70,X(i)))+'px';tip.style.top=T+'px';tip.style.opacity=1;
 const vl=t.querySelector('.rvl');vl.setAttribute('x1',X(i));vl.setAttribute('x2',X(i));vl.setAttribute('opacity',1)}
const chart=(id,c)=>{CH.push([id,c]);return`<div class="rch" id="${id}"></div>`+(c.leg?`<div class="rlg">${c.s.filter(s=>!s.hide).map(s=>`<span><i style="background:${s.c}"></i>${esc(s.n)}</span>`).join('')}</div>`:'')};
function drawAll(){for(const[id,c]of CH){const el=$(id);if(el)draw(el,c)}}

/* ---------- small pieces ---------- */
const kpi=(l,v,u,ch,good)=>`<div class="rcard"><div class="rkl">${l}</div><div class="rbig">${v}<span class="rsm rmute" style="font-weight:600"> ${u||''}</span></div>${ch?`<div class="rchg ${good==null?'':good?'rup':'rdn'}">${ch}</div>`:''}</div>`;
const card=(t,s,body)=>`<div class="rcard"><div class="rct">${t}</div>${s?`<div class="rcs">${s}</div>`:''}${body}</div>`;
const hbar=(l,v,max,txt,mark,range)=>`<div class="rhb"><div class="rrow rsm"><span>${esc(l)}</span><span class="rmute">${txt}</span></div><div class="rbar">${range?`<u style="left:${range[0]/max*100}%;width:${(range[1]-range[0])/max*100}%"></u>`:''}<b style="width:${Math.max(0,Math.min(100,v/max*100))}%"></b>${ok(mark)?`<s style="left:${Math.min(100,mark/max*100)}%"></s>`:''}</div></div>`;
const ACC='#ff453a',GREY='#6e6e73';

function bloodSum(){if(!CK)return null;const V=[...VIS()].sort((a,b)=>a.d<b.d?-1:1),lp=V.filter(v=>ok(v.v.ldl));if(!lp.length)return null;
 const n=lp.length,raw=lp.map((_,i)=>.2**(n-1-i)),tot=sum(raw),w=raw.map(x=>x/tot);lp.forEach((v,i)=>v.w=w[i]);
 const ws=fn=>sum(lp.map((v,i)=>fn(v)?w[i]:0))*100,wv=id=>sum(lp.map((v,i)=>v.v[id]*w[i]));
 const Lt=ckLatest(),last=V[V.length-1];const lt=CK.tests.filter(t=>Lt[t.id]&&Lt[t.id].d==last.d);const inR=lt.filter(t=>cst(t,Lt[t.id].v)=='n').length;
 const sc=avg([ws(v=>v.v.ldl<130),ws(v=>v.v.hdl>=40),ws(v=>v.v.tg<150),ws(v=>v.v.ratio<=5),lt.length?inR/lt.length*100:null]);
 const wL=wv('ldl'),lv=lp[n-1].med&&lp[n-1].v.ldl<130?['Controlled on medicine','rt-watch','Keep taking it','controlled on medicine']:wL>=190?['High-risk cholesterol profile','rt-bad','Top priority','very high']:wL>=130?['Borderline cholesterol, improving','rt-watch','Watch','borderline and improving']:['Cholesterol in a healthy range','rt-good','Keep it up','in a healthy range'];
 return{score:Math.round(sc),lp,V,last,nV:lp.filter(v=>v.v.ldl>=190).length,inR,nT:lt.length,maxL:Math.max(...lp.map(v=>v.v.ldl)),lastL:lp[n-1],prevL:lp[n-2],a1:[...V].reverse().find(v=>ok(v.v.hba1c)),
  offL:avg(lp.filter(v=>!v.med).map(v=>v.v.ldl)),wL,wH:wv('hdl'),wT:wv('tg'),wR:wv('ratio'),lv,high:wL>=190,wLast:Math.round(w[n-1]*100),wPrev:n>1?Math.round(w[n-2]*100):0}}
const WNOTE=B=>`Your latest test counts ${B.wLast}%, the one before ${B.wPrev}%, and all older tests together ${100-B.wLast-B.wPrev}%, so improvements show up straight away.`;
function bloodCard(M){const B=M.BT;if(!B)return'';const l=B.lastL,hd=B.lp.map(v=>v.v.hdl),tg=B.lp.map(v=>v.v.tg);
 const nx=add(B.last.d,183);
 return card('Heart and blood tests',`${B.V.length} checkups from ${my(B.V[0].d)} to ${my(B.last.d)}${[...new Set(B.V.map(v=>v.src).filter(Boolean))].length?' · '+esc([...new Set(B.V.map(v=>v.src).filter(Boolean))].join(' and ')):''}`,`<div class="rrow" style="margin-top:8px;align-items:center"><div class="rbig" style="font-size:26px">${B.lv[0]}</div><span class="rtag ${B.lv[1]}" style="font-size:14px">${B.lv[2]}</span></div>
 <div class="rgrid rg4" style="margin-top:10px">${[['Latest LDL',`${f(l.v.ldl)} mg/dL · ${my(l.d)}`],['Weighted LDL',`${f(B.wL)} mg/dL`],['Latest HDL',`${f(l.v.hdl)} mg/dL`],['Latest triglycerides',`${f(l.v.tg)} mg/dL`],['HbA1c',B.a1?B.a1.v.hba1c+'%':'–'],['Latest tests in range',`${B.inR} of ${B.nT}`]].map(([a,b])=>`<div><div class="rkl">${a}</div><div class="rbig" style="font-size:20px">${b}</div></div>`).join('')}</div>
 <p class="rsm" style="margin-top:10px;line-height:1.55">${B.lastL.med?`Your LDL is ${f(l.v.ldl)} on ${MED()}, against about ${f(B.offL)} without it, so the medicine is doing the work. Take it daily; food, training and weight loss may let your doctor lower the dose.`:B.high?'Very high LDL with normal triglycerides and a strong family history points to inherited high cholesterol. Take all reports to your GP and ask about treatment and a repeat fasting test with ApoB and Lp(a).':`Your latest LDL of ${f(l.v.ldl)} is far better than the ${f(B.prevL.v.ldl)} before it${CK.med?', mostly thanks to '+CK.med.name:''}. Confirm it with a fasting test at the same lab as your earlier results.`} <span class="rmute">${WNOTE(B)}</span></p>
 <div class="rrow rsm" style="margin-top:8px"><span class="rmute">Next checkup: within 1–3 months, then every 6 months (around ${my(nx)} if you count from the last test)</span><a href="#" data-rpseg="heart" style="color:var(--acc);font-weight:700;min-height:32px">Open Heart</a></div>`)}
const HC0=['Training','Food','Sleep','Recovery','Activity','Balance','Blood tests'];let HC=HC0,HCFG=null;
function healthCard(M){
 const hs=M.HS.filter(x=>x&&ok(x.all));if(hs.length<2)return'';const now=hs[hs.length-1],then=hs[Math.max(0,hs.length-29)];
 HC=HC0.filter(k=>ok(now[k]));const both=HC.filter(k=>ok(then[k])),fnew=ok(now.Food)&&!ok(then.Food); // a new part (Food) must not look like a rise or fall
 const d=avg(both.map(k=>now[k]))-avg(both.map(k=>then[k]));const best=[...both].sort((a,b)=>(now[b]-then[b])-(now[a]-then[a]))[0],low=[...HC].sort((a,b)=>now[a]-now[b])[0];
 HCFG={type:'line',h:210,min:0,max:100,x:hs.map(x=>x.k),s:[{n:'Overall',c:ACC,v:hs.map(x=>x.all),wd:3},{n:'Training',c:'#2fa8d8',v:hs.map(x=>x.Training),wd:1.5,dash:1}],vf:v=>f(v),leg:1,label:'Overall health score'};
 return card('Overall health',`Rolling 7-day score out of 100 · ${dl(hs[0].k)} – ${dl(now.k)}`,`<div class="rrow" style="align-items:flex-end;margin-top:6px"><div class="rbig" style="font-size:48px">${f(now.all)}</div><div class="rchg ${d>=0?'rup':'rdn'}" style="font-size:15px;text-align:right">${sign(d)} since ${dl(then.k)}<br><span class="rmute">Most improved: ${best} · Weakest: ${low}</span></div></div>
 ${chart('hs',HCFG)}
 <div class="rchips" role="group" aria-label="Compare a part of the score">${HC.map((k,i)=>`<button class="rchip rhc" data-hc="${k}" aria-pressed="${i==0}"><b>${k}</b>${f(now[k])} <span class="rsm ${!ok(then[k])?'rmute':now[k]-then[k]>=0?'rup':'rdn'}">${ok(then[k])?sign(now[k]-then[k]):'new'}</span></button>`).join('')}</div>
 <p class="rsm rmute" style="margin-top:8px">Tap a part to lay it over the overall line.${fnew?' Food has just joined the score, so the change since '+dl(then.k)+' leaves it out.':''}</p>
 <details><summary>How the score works</summary><p class="rsm rmute" style="margin-top:6px">Each part except Blood tests is scored 0–100 over the 7 days up to that date, and the overall score is their average. <b>Training</b>: gym days out of the 4 your split plans (MyFit workouts plus strength sessions your Fitbit picked up). <b>Sleep</b>: average sleep against 7.5 h. <b>Recovery</b>: 7-day HRV and resting heart rate against your own averages. <b>Activity</b>: steps against 10,000 a day and zone minutes against 150 a week. <b>Food</b>: calories, saturated fat, salt and fibre against your targets, on days with 3 or more meals saved; it needs 2 such days in the week, otherwise it is left out. <b>Blood tests</b>: your latest checkup counts about 80%, the one before 16% and older ones the rest: share of tests with LDL under 130, HDL 40+, triglycerides under 150 and cholesterol/HDL 5 or less, plus the share of your latest results in range; it only changes when a new test is added. <b>Balance</b>: how regular your bedtime is, how much you sit, and how many daytime sleeps after night shifts (right now: regularity ${f(now.reg)}, sitting ${f(now.sedS)}, shift ${f(now.shift)}). This is this page's own scoring for spotting trends, not a medical measure.</p></details>`);
}
function insights(M){
 const out=[],{ses,days,L,end}=M;const lastS=ses[ses.length-1];
 if(lastS){let mx=0,ma='',mb='';for(let i=1;i<ses.length;i++){const g=gap(ses[i-1].d,ses[i].d);if(g>mx){mx=g;ma=ses[i-1].d;mb=ses[i].d}}
  const per=ses.filter(s=>s.d>=add(end,-27)).length/4;const fbIn=[...M.gymDays].filter(k=>k>ma&&k<mb&&!ses.some(s=>s.d==k)).sort();
  out.push({t:per>=3?'good':'watch',h:`${f(per,1)} gym sessions a week over the last 4 weeks`,b:` Your split is built for 4. The longest break was ${mx} days (${dl(ma)} to ${dl(mb)}); last session was ${lastS.name} on ${dl(lastS.d)}.${fbIn.length?` Your Fitbit logged strength-type activity on ${fbIn.map(dl).join(', ')} in that gap; if any were gym days, log them in MyFit.`:''}`});}
 const up=L.filter(l=>l.n>=2&&l.ch>0).sort((a,b)=>b.ch-a.ch).slice(0,3);
 if(up.length)out.push({t:'good',h:`Strength is climbing: ${up[0].name} up ${f(up[0].ch)}%`,b:' '+up.map(l=>`${l.name} ${f(l.w0,1)}→${f(l.w1,1)} kg`).join(' · ')+'.'});
 const st=L.filter(l=>l.stall&&l.lastTop>=8);
 if(st.length)out.push({t:'watch',h:`Ready to add weight: ${st.map(l=>l.name).join(', ')}`,b:` Same weight for the last 3 sessions, and your top set reached ${st[0].lastTop} reps last time. Try the next step up (about 2.5 kg).`});
 const comp=Object.entries(M.byType).map(([k,v])=>[k,avg(v.c)*100]).filter(x=>ok(x[1])).sort((a,b)=>a[1]-b[1]);
 if(comp.length>1&&comp[comp.length-1][1]-comp[0][1]>=10)out.push({t:'watch',h:`${comp[0][0]} gets cut short most`,b:` You finish about ${f(comp[0][1])}% of it, against ${f(comp[comp.length-1][1])}% of ${comp[comp.length-1][0]}. Leg days are where most skipped items are.`});
 const low=Object.entries(M.gSets).filter(([g,v])=>v/4<6).map(([g])=>g);
 if(low.length>=6)out.push({t:'watch',h:'Every muscle group is under 6 sets a week',b:' Logged hard sets over the last 4 weeks. That mostly comes from training 2–3 times a week instead of 4; many lifters aim for about 10 sets a week per muscle.'});else if(low.length)out.push({t:'watch',h:`Light weekly volume: ${low.join(', ')}`,b:' Under 6 logged hard sets a week each in the last 4 weeks. Many lifters aim for about 10 a week per muscle.'});
 const sl14=avg(days.slice(-14).map(d=>d.sleepH));
 if(ok(sl14)){const debt=sum(days.slice(-14).map(d=>ok(d.sleepH)?Math.max(0,7-d.sleepH):0));out.push({t:sl14>=7?'good':'watch',h:`Averaging ${f(sl14,1)} h of sleep`,b:` About ${f(debt,0)} h short of 7 h a night across the last 14 nights.`})}
 const ds=days.filter(d=>d.dayS===true),ns=days.filter(d=>d.dayS===false);
 if(ds.length>=3&&ns.length>=3){const a=avg(ds.map(d=>d.sleepH)),b=avg(ns.map(d=>d.sleepH));out.push({t:'info',h:`Daytime sleep is ${f(Math.abs(a-b)*60)} min ${a<b?'shorter':'longer'}`,b:` After night shifts you average ${f(a,1)} h when you sleep in the day, against ${f(b,1)} h at night (${ds.length} and ${ns.length} sleeps).`})}
 if(ok(M.hrvAfterGym)&&ok(M.hrvAfterRest))out.push({t:'info',h:`HRV the morning after training: ${f(M.hrvAfterGym,0)} ms vs ${f(M.hrvAfterRest,0)} ms after rest days`,b:M.hrvAfterGym<M.hrvAfterRest?' A small dip after training is normal; it shows your body is recovering.':' Training is not pulling your HRV down.'});
 const st7=avg(days.slice(-7).map(d=>d.steps)),az7=sum(days.slice(-7).map(d=>d.azm));
 out.push({t:az7>=150?'good':'watch',h:`${f(az7)} zone minutes this week`,b:` The weekly target is 150. Steps are averaging ${f(st7)} a day.`});
 if(M.BT){const B=M.BT;out.splice(1,0,B.lastL.med?{t:'watch',h:'Cholesterol is controlled only on medicine',b:` LDL ${f(B.lastL.v.ldl)} on ${MED()}, around ${f(B.offL)} without it. Take it daily; see Heart.`}:B.high?{t:'watch',h:'Cholesterol is your top health priority',b:` Weighted LDL ${f(B.wL)} mg/dL. See Heart.`}:{t:'good',h:`Latest LDL ${f(B.lastL.v.ldl)}, down from ${f(B.prevL.v.ldl)}`,b:` Weighted across your tests it is ${f(B.wL)} mg/dL, ${B.lv[3]}. Confirm it with a fasting test.`})}
 const bc=M.C.filter(c=>ok(c.r)&&Math.abs(c.r)>=.4).sort((a,b)=>Math.abs(b.r)-Math.abs(a.r))[0];
 if(bc)out.push({t:'info',h:`Strongest link: ${bc.a.toLowerCase()} and ${bc.b}`,b:` ${bc.r>0?'They rise together':'When one rises the other falls'} (r ${f(bc.r,2)}, ${bc.n} days). See Recovery.`});
 return out;
}

// Newest review written by the health team in Claude (S.rev, sent with the connector tool myfit_review)
function teamCard(){
 const N={doctor:'Personal doctor',nutritionist:'Personal nutritionist',trainer:'Personal fitness trainer',manager:'Personal health manager'};
 return Object.keys(N).map(k=>S.rev?.[k]).filter(Boolean).map(v=>{const old=gap(v.d,today());
  return card(N[v.by],`From Claude · data to ${dl(v.d)}${old>10?` · ${old} days old, ask for a new one`:''}`,`<p class="rtm">${esc(v.main)}</p>${(v.points||[]).map(p=>`<div class="rins"><span class="rtag rt-${p.s=='good'?'good':p.s=='watch'?'watch':'info'}">${p.s=='good'?'Good':p.s=='watch'?'Watch':'Note'}</span><div><b>${esc(p.h)}</b><span class="rsm rmute">${esc(p.b)}</span></div></div>`).join('')}${v.ask?.length?`<div class="rfx"><div class="rct">Ask your GP</div>${v.ask.map(q=>`<p class="rsm">${esc(q)}</p>`).join('')}</div>`:''}<p class="rsm rmute" style="margin-top:10px">${v.sure?esc(v.sure)+' ':''}AI health guide, not a doctor's diagnosis.</p>`)}).join('');
}

// One card for the week: food, training, intensity, consistency, sleep, heart, blood tests, and what to change next
function weekCard(M){
 const {days,ses,end}=M,T=S.foodT||{},w7=days.slice(-7),w28=days.slice(-28),D=typeof fdDays==='function'?fdDays():[],R=[],fx=[];
 const row=(t,n,v,s)=>R.push(`<div class="rins"><span class="rtag rt-${t}">${t=='good'?'Good':t=='watch'?'Watch':'Note'}</span><div><b>${n}: ${v}</b><span class="rsm rmute">${s}</span></div></div>`);
 if(D.length&&T.kHi){const m=D.flatMap(x=>x.L),n=D.length,k=fdSum(m,'kcal')/n,sf=fdSum(m,'sf')/n,bd=D.map(x=>M.idx[x.d]!=null?days[M.idx[x.d]].kcal:null),bn=bd.every(ok)?avg(bd):null,top=[...m].sort((a,b)=>(b.sf||0)-(a.sf||0))[0];
  row(k>T.kHi||T.sf&&sf>T.sf?'watch':'good','Food',`${f(k)} kcal a day`,`Target ${f(T.kLo)}–${f(T.kHi)}.${T.sf?` Saturated fat ${f(sf)} g, limit ${T.sf} g.`:''}${n<5?` From only ${n} full days.`:''}`);
  if(bn)row('info','Weight goal',`${f(Math.abs(bn-k))} kcal a day ${k<bn?'under':'over'} what you burn`,`Eaten ${f(k)}, burned ${f(bn)} by Fitbit's estimate.${k<bn&&bn-k<250?' A small gap, so weight comes off slowly.':''}`);
  if(T.sf&&sf>T.sf&&top)fx.push([`Cut saturated fat first`,`It is ${f(sf/T.sf,1)} times your limit. The biggest source was ${esc(top.name)}, ${f(top.sf)} g.`]);}
 else row('info','Food','not enough meals yet','Tell Claude what you eat. A day counts once 3 meals are saved.');
 const g7=w7.filter(x=>M.gymDays.has(x.k)).length,mf=ses.filter(s=>gap(s.d,end)<7).length;
 row(g7>=4?'good':g7>=3?'info':'watch','Training',`${g7} of 4 days`,`${mf} logged in MyFit; the rest are strength sessions Fitbit picked up.`);
 row(M.acute>=150?'good':'watch','Intensity',`${f(M.acute)} of 150 zone minutes`,ok(M.acwr)&&M.chronic>=20?`${f(Math.abs(M.acwr-1)*100)}% ${M.acwr<1?'less':'more'} than your usual week.`:'Time with a raised heart rate, from Fitbit.');
 const g28=w28.filter(x=>M.gymDays.has(x.k)).length,wk=[0,1,2,3].filter(i=>w28.slice(i*7,i*7+7).filter(x=>M.gymDays.has(x.k)).length>=4).length,lg=ses.length?gap(ses[ses.length-1].d,end):null;
 const off=w28.filter(x=>!M.gymDays.has(x.k)),rd=off.filter(x=>x.sleepH>=6&&(typeof anRec!=='function'||(anRec(x.k)??0)>=60)).length,sh=off.filter(x=>ok(x.sleepH)&&x.sleepH<6).length;
 row(g28>=14?'good':'watch','Consistency',`${g28} of 16 planned days in 4 weeks`,`${wk} of 4 weeks reached 4 days.${lg>4?` Last workout logged in MyFit was ${lg} days before this report.`:''}`);
 row('info','Days off',`${rd} of ${off.length} looked ready to train`,`On those you had slept 6 h or more and recovered well. ${sh} came after a short night. Your plan has about 12 days off in 4 weeks.`);
 const s7=avg(w7.map(x=>x.sleepH));if(ok(s7)){row(s7>=7?'good':'watch','Sleep',`${f(s7,1)} h a night`,`Goal 7 h.`);if(s7<6.5)fx.push(['Sleep a little longer',`Go to bed 30 minutes earlier. You average ${f(s7,1)} h, and short sleep holds back recovery and appetite control.`])}
 const h7=avg(w7.map(x=>x.hrv)),r7=avg(w7.map(x=>x.rhr));if(ok(h7)&&ok(r7))row(ok(M.hb)&&h7<M.hb*.9?'watch':'good','Heart',`resting ${f(r7)} bpm, HRV ${f(h7)} ms`,`Your monthly averages are ${f(M.rb)} bpm and ${f(M.hb)} ms.`);
 if(M.BT)row(M.BT.lastL.med||M.BT.high?'watch':'good','Blood tests',`LDL ${f(M.BT.lastL.v.ldl)} mg/dL`,`${dl(M.BT.lastL.d)} ${String(M.BT.lastL.d).slice(0,4)}${M.BT.lastL.med?`, on ${esc(MED())}`:''}. Food and training show their effect at your next test.`);
 if(g7<4&&fx.length<2)fx.push(['Get your 4 gym days in',`You reached ${g7} this week.`]);
 return card('This week, all together',`7 days to ${dl(end)} · food, training, Fitbit and blood tests`,`<div style="margin-top:4px">${R.join('')}</div>${fx.length?`<div class="rfx"><div class="rct">Change this week</div>${fx.slice(0,2).map((x,i)=>`<p><b>${i+1}. ${x[0]}</b><span class="rsm rmute">${x[1]}</span></p>`).join('')}</div>`:''}<button class="btn2" data-foodgo="1" style="width:100%;margin-top:12px">See Food Habits</button>`);
}

/* ---------- checkups ---------- */

const STL={n:['Normal','rt-good'],e:['Near limit','rt-watch'],b:['Borderline','rt-watch'],h:['High','rt-bad'],l:['Low','rt-bad']};
function cst(t,v){if(!ok(v))return null;if(t.good=='low'&&ok(t.lo)&&v<t.lo)return'n';if(t.good=='high'&&ok(t.hi)&&v>t.hi)return'n';
 if(t.b&&v>=t.b[0]&&v<t.b[1])return'b';if(ok(t.hi)&&v>t.hi)return'h';if(ok(t.lo)&&v<t.lo)return'l';
 const span=(ok(t.hi)?t.hi:0)-(ok(t.lo)?t.lo:0);if(t.good!='high'&&ok(t.hi)&&v>=t.hi-span*.08)return'e';if(t.good!='low'&&ok(t.lo)&&t.lo>0&&v<=t.lo+span*.08)return'e';return'n'}
const my=k=>{const p=k.split('-');return MON[p[1]-1]+' '+p[0].slice(2)};
const rng=t=>ok(t.lo)&&ok(t.hi)?`${t.lo}–${t.hi}`:ok(t.hi)?`under ${t.hi}`:`over ${t.lo}`;
const fv=v=>Math.abs(v)>=1000?f(v):String(+(+v).toFixed(2));
function rbar(t,v){const lo=ok(t.lo)?t.lo:0,hi=ok(t.hi)?t.hi:lo*2||1;const pad=(hi-lo)*.35;let a=Math.max(0,lo-pad),b=hi+pad;b=Math.max(b,v*1.06);a=Math.min(a,v*.94);
 const P=x=>(x-a)/(b-a)*100;return`<div class="rrb"><u style="left:${P(lo)}%;width:${P(hi)-P(lo)}%"></u><i style="left:${P(v)}%"></i></div>`}
function ckLatest(){const L={};for(const vi of VIS())for(const id in vi.v)L[id]={v:vi.v[id],d:vi.d,prev:L[id]?.v,pd:L[id]?.d};return L}

function verdict(M,V,maxL){
 const B=bloodSum(),off=B.lp.filter(v=>!v.med),on=B.lp.filter(v=>v.med),offL=avg(off.map(v=>v.v.ldl)),onL=avg(on.map(v=>v.v.ldl)),X=CK.verdict||{};
 const tv={offL:f(offL),offLm:f(offL/38.67,1),offN:off.length,onL:f(onL),drop:f((1-onL/offL)*100),hdl:f(B.lastL.v.hdl),med:MED(),sleep:f(avg(M.days.slice(-28).map(d=>d.sleepH)),1),rhr:f(avg(M.days.map(d=>d.rhr))),dlcn:dlcnPts(B)};
 const li=(a,c)=>(a||[]).map(t=>`<div class="rrow rsm" style="padding:6px 0;border-top:1px solid var(--line);justify-content:flex-start;gap:10px"><i style="flex:none;width:8px;height:8px;border-radius:50%;background:${c};margin-top:6px"></i><span>${esc(T(t,tv))}</span></div>`).join('');
 return card('Your heart risk',`Combined view from ${V.length} blood tests, family history and your Fitbit`,`<div class="rrow" style="margin-top:8px;align-items:center"><div class="rbig" style="font-size:28px">${esc(X.title||'Heart risk')}</div>${X.tag?`<span class="rtag rt-bad" style="font-size:14px">${esc(X.tag)}</span>`:''}</div>
 <p class="rsm" style="margin-top:8px;line-height:1.55">${esc(T(X.text||'',tv))}</p>
 <div class="rgrid rg2" style="margin-top:6px"><div><div class="rkl" style="margin-top:8px">Pushing risk up</div>${li(X.drv,'var(--acc)')}</div><div><div class="rkl" style="margin-top:8px">Working for you</div>${li(X.pro,'var(--good)')}<div class="rkl" style="margin-top:12px">Still unclear</div>${li(X.unk,'var(--warn)')}</div></div>
 <p class="rsm rmute" style="margin-top:10px">Why there is no percentage: the WHO risk charts start at age 40 and Australia's calculator at 45, and both need a blood pressure reading. A made-up number would be less useful than these factors.</p>`);
}
function lipidVerdict(V){
 const lp=V.filter(v=>ok(v.v.ldl));
 const cL=v=>v>=190?['Very high','rt-bad']:v>=160?['High','rt-bad']:v>=130?['Borderline','rt-watch']:v>=100?['Near optimal','rt-watch']:['Optimal','rt-good'];
 const cH=v=>v<40?['Low','rt-bad']:v<60?['OK','rt-watch']:['Protective','rt-good'];
 const cT=v=>v>=200?['High','rt-bad']:v>=150?['Borderline','rt-watch']:['Normal','rt-good'];
 const cR=v=>v>5?['High','rt-bad']:v>3.5?['OK','rt-watch']:['Ideal','rt-good'];
 const B=bloodSum();lp.forEach(v=>{const x=B.lp.find(q=>q.d==v.d);v.w=x?x.w:0});
 const nV=lp.filter(v=>v.v.ldl>=190).length,nLow=lp.filter(v=>v.v.hdl<40).length,nTg=lp.filter(v=>v.v.tg<150).length,nR=lp.filter(v=>v.v.ratio>5).length;
 const tg=(a)=>`<span class="rtag ${a[1]}">${a[0]}</span>`;
 return card('Cholesterol verdict','Every marker in every test, using the standard adult bands',`<div class="rrow" style="margin-top:8px;align-items:center"><div class="rbig" style="font-size:28px">${B.lv[0]}</div><span class="rtag ${B.lv[1]}" style="font-size:14px">${B.lv[2]}</span></div><p class="rsm rmute" style="margin-top:6px">${WNOTE(B)}</p>
 <div class="rgrid rg4" style="margin-top:10px">${[['Weighted LDL',`${f(B.wL)} mg/dL`],['Weighted HDL',`${f(B.wH)} mg/dL`],['Weighted triglycerides',`${f(B.wT)} mg/dL`],['Weighted chol/HDL',f(B.wR,1)]].map(([a,b])=>`<div><div class="rkl">${a}</div><div class="rbig" style="font-size:22px">${b}</div></div>`).join('')}</div>
 <div class="rscroll" style="margin-top:10px"><table><thead><tr><th>Test</th><th>LDL</th><th>HDL</th><th>Trig.</th><th>Ratio</th><th class="rnum">Counts</th></tr></thead><tbody>${lp.map(v=>`<tr><td>${my(v.d)}<br><span class="rsm" style="color:${v.med?'var(--good)':'var(--acc)'}">${v.med?'On '+esc(MED().split(' ')[0]):'No medicine'}</span></td><td>${f(v.v.ldl)} ${tg(cL(v.v.ldl))}</td><td>${f(v.v.hdl)} ${tg(cH(v.v.hdl))}</td><td>${f(v.v.tg)} ${tg(cT(v.v.tg))}</td><td>${f(v.v.ratio,1)} ${tg(cR(v.v.ratio))}</td><td class="rnum">${f(v.w*100,v.w<.01?1:0)}%</td></tr>`).join('')}</tbody></table></div>
 ${CK.lipid?`<p class="rsm" style="margin-top:10px;line-height:1.55"><b>What your tests show.</b> ${esc(T(CK.lipid.what,{med:MED()}))}</p><p class="rsm" style="margin-top:8px;line-height:1.55"><b>Decision.</b> ${esc(T(CK.lipid.decision,{med:MED()}))}</p>`:''}
 <p class="rsm rmute" style="margin-top:6px">Bands in mg/dL: LDL under 100 optimal, 130–159 borderline, 160–189 high, 190+ very high; HDL under 40 low; triglycerides under 150 normal.</p>`);
}
function whoRows(M,V,x){const lastOf=id=>{for(let i=V.length-1;i>=0;i--)if(ok(V[i].v[id]))return V[i].v[id];return null};
 const ch=lastOf('chol'),chA=Math.max(0,...V.filter(v=>!v.med&&ok(v.v.chol)).map(v=>v.v.chol)),fb=lastOf('fbs'),a1=lastOf('hba1c');
 const bp=lastBP(),Y={bp:bp?[`${bp.sys}/${bp.dia??'?'} (${my(bp.d)})`,bp.sys<140&&(bp.dia??0)<90?'good':'bad']:['Not on file','unknown'],chol:[`${f(ch/38.67,1)} mmol/L latest · ${chA>0?f(chA/38.67,1)+' without medicine':''}`,(chA>0?chA:ch)/38.67>=5?'bad':'good'],fbs:[`${f(fb/18.02,1)} mmol/L (${f(fb)} mg/dL)`,fb<110?'good':'bad'],hba1c:[a1?a1+'%':'–',a1<6.5?'good':'bad'],
  bmi:[x.bmi?f(x.bmi,1):'–',x.bmi<23?'good':x.bmi<25?'watch':'watch'],act:[`About ${f(x.azw)} zone min a week (Fitbit counts hard minutes double)`,x.azw>=150?'good':'watch'],salt:['Not tracked','unknown'],smoke:['Never','good'],sleep:[`${f(x.sl,1)} h`,x.sl>=7?'good':'watch']};
 const TG={good:['Meets it','rt-good'],watch:['Watch','rt-watch'],bad:['Outside','rt-bad'],unknown:['Not on file','rt-info']};
 return card('WHO targets and you','The standard set points, against your latest results',`<table class="rstack"><thead><tr><th>Measure</th><th>Target</th><th>You</th><th></th></tr></thead><tbody>${(CK.who||[]).map(([n,t,src,k])=>{const y=Y[k]||['–','unknown'];return`<tr><td><b>${esc(n)}</b></td><td>${esc(t)} <span class="rsm rmute">· ${esc(src)}</span></td><td>${esc(y[0])}</td><td><span class="rtag ${TG[y[1]][1]}">${TG[y[1]][0]}</span></td></tr>`}).join('')}</tbody></table>`)}
function planCard(){const P=CK.plan;if(!P)return'';const L=(a)=>a.map(([t,w])=>`<div class="rtr"><b style="font-size:15px">${esc(t)}</b><div class="rsm rmute" style="margin-top:2px">${esc(w)}</div></div>`).join('');
 return`<h2 class="rh">Checkup plan</h2><div class="rgrid rg2">${card('Next checkup',esc(P.next),L(P.nextTests))}<div class="rgrid" style="align-content:start">${card('Every 6 months','Your full-body panel',L(P.six)+`<p class="rsm rmute" style="margin-top:8px">${esc(P.note)}</p>`)}${card('Once',"",L(P.once))}${card('At home','Fills the gaps between blood tests',L(P.home))}</div></div>`}
function heartRisk(M,V){
 const all=id=>V.map(v=>v.v[id]).filter(ok),lastOf=id=>{for(let i=V.length-1;i>=0;i--)if(ok(V[i].v[id]))return{v:V[i].v[id],d:V[i].d};return null};
 const L=all('ldl'),maxL=Math.max(...L),mm=maxL/38.67,lL=lastOf('ldl');
 const nh=V.filter(v=>ok(v.v.chol)&&ok(v.v.hdl)).map(v=>v.v.chol-v.v.hdl);const hdl=all('hdl');
 const a1=lastOf('hba1c'),acr=lastOf('acr'),apob=lastOf('apob'),tg=lastOf('tg');
 const days=M.days,wks=Math.max(1,days.length/7),azw=sum(days.slice(0,-1).map(d=>d.azm))/((days.length-1)/7),sl=avg(days.map(d=>d.sleepH)),rhr=avg(days.map(d=>d.rhr));
 const wt=(M.H.weight||[]).slice(-1)[0],ht=M.H.heightCm,bmi=wt&&ht?wt[1]/((ht/100)**2):null,gw=M.ses.length/Math.max(1,(gap(M.ses[0]?.d||M.end,M.end)+1)/7);
 const F=[
  ['LDL cholesterol',`Highest ${f(maxL)} mg/dL (${f(mm,1)} mmol/L) · latest ${f(lL.v)} in ${my(lL.d)}`,maxL>=190?'bad':maxL>=130?'watch':'good'],
  ['Non-HDL cholesterol',`${f(Math.min(...nh))}–${f(Math.max(...nh))} mg/dL across tests · aim under 130 for most adults`,Math.max(...nh)>=190?'bad':'watch'],
  ['ApoB',apob?`${f(apob.v)} mg/dL in ${my(apob.d)} · inside the lab range`:'Not tested',apob?(apob.v<=135?'good':'bad'):'unknown'],
  ['HDL cholesterol',`${f(Math.min(...hdl))}–${f(Math.max(...hdl))} mg/dL · under 40 counts as low for men`,Math.min(...hdl)<40?'watch':'good'],
  ['Triglycerides',tg?`${f(tg.v)} mg/dL in ${my(tg.d)}`:'–','good'],
  ['Blood sugar',a1?`HbA1c ${a1.v}% (${my(a1.d)}) and fasting sugar normal · some groups treat 5.5–6.0% as higher risk${CK.diabetesFamily?', and diabetes runs in your family':''}`:'Fasting sugar normal',a1&&a1.v>=5.5?'watch':'good'],
  ['Kidneys',acr?`Filtering normal (eGFR over 90) · urine albumin ratio ${acr.v} in ${my(acr.d)}, limit 2.5, needs a repeat`:'Filtering normal',acr&&acr.v>2.5?'watch':'good'],
  ['Cholesterol medicine',CK.med?`${CK.med.name} (${CK.med.what}): ${CK.med.how}`:'None on file',CK.med?'watch':'unknown'],
  ['Blood pressure','Not in your reports. It is a core input to every heart-risk calculator.','unknown'],
  ['Smoking and alcohol','Never smoked, no alcohol','good'],
  ...(CK.extraRisk||[]),
  (()=>{const w=lastBody('waist'),t=CK.waistTarget||94;return['Waist',w?`${w.v} cm (${my(w.d)}) · target under ${t} cm`:`Not measured yet · target under ${t} cm`,w?(w.v<t?'good':'watch'):'unknown']})(),
  ['Family history',CK.family?CK.family.map(x=>x[0]+': '+x[1].toLowerCase()).join(' · '):'Not on file',CK.family?'bad':'unknown'],
  ['Weight',bmi?`BMI ${f(bmi,1)} from ${f(wt[1],1)} kg (${my(wt[0])}) · healthy range 18.5–25`:'No weigh-in',bmi?(bmi<25?'good':'watch'):'unknown'],
  ['Activity',`${f(azw)} zone minutes a week on average · target 150`,azw>=150?'good':'watch'],
  ['Sleep',`${f(sl,1)} h a night on average · 7+ h is linked with lower heart risk`,sl>=7?'good':'watch'],
  ['Resting heart rate',`${f(rhr)} bpm on average`,rhr<60?'good':rhr<70?'watch':'bad'],
  ['Strength training',`${f(gw,1)} gym sessions a week`,gw>=2?'good':'watch']];
 const TG={good:['Good','rt-good'],watch:['Watch','rt-watch'],bad:['High risk','rt-bad'],unknown:['Not on file','rt-info']};
 const pL=mm>=8.5?8:mm>=6.5?5:mm>=5?3:mm>=4?1:0,ex=CK.dlcnExtra||[],pts=pL+sum(ex.map(x=>x[1])),band=pts>8?'definite':pts>=6?'probable':pts>=3?'possible':'unlikely';
 const other=[['A parent, brother or sister with early heart disease or LDL over 4.9 mmol/L',1],['A child under 18 with LDL over 4 mmol/L',2],['Your own early heart or blood-vessel disease',2],['Fatty lumps on tendons (xanthomas), found on exam',6],['A grey ring in the eye before 45 (arcus), found on exam',4]];
 const cnt=k=>F.filter(x=>x[2]==k).length;
 const W=whoRows(M,V,{bmi,azw,sl});
 return`${verdict(M,V,maxL)}${lipidVerdict(V)}${W}<h2 class="rh">Risk factors</h2><p class="rsm rmute" style="margin:0 2px">Built from your blood tests and Fitbit data. It shows where you stand on each risk factor; it is not a diagnosis.</p>
 <div class="rgrid rg2">
 ${card('Risk factors',`${cnt('bad')} high · ${cnt('watch')} to watch · ${cnt('good')} good · ${cnt('unknown')} not on file`,F.map(([n,t,k])=>`<div class="rtr"><div class="rrow"><b style="font-size:15px">${esc(n)}</b><span class="rtag ${TG[k][1]}">${TG[k][0]}</span></div><div class="rsm rmute" style="margin-top:3px">${esc(t)}</div></div>`).join(''))}
 <div class="rgrid" style="align-content:start">
 ${card('Inherited high cholesterol check','Dutch Lipid Clinic score from your results and family history',`<div class="rrow" style="margin-top:8px;align-items:flex-end"><div><div class="rbig" style="font-size:44px">${pts}<span class="rsm rmute"> points</span></div></div><span class="rtag ${pts>=6?'rt-bad':pts>=3?'rt-watch':'rt-good'}" style="font-size:14px">${band[0].toUpperCase()+band.slice(1)}</span></div>
 ${hbar('Score',pts,12,'unlikely 0–2 · possible 3–5 · probable 6–8 · definite 9+',null,[3,6])}
 <p class="rsm" style="margin-top:10px">Untreated LDL of ${f(mm,1)} mmol/L: +${pL}</p>${ex.map(x=>`<p class="rsm">${esc(x[0])}: +${x[1]}</p>`).join('')}<p class="rsm rmute" style="margin-top:6px">Doctors can add the rest after an exam. Score so far ${pts}. Doctors fill in the rest, and each item below adds points:</p>
 ${other.map(([t,p])=>`<div class="rrow rsm" style="padding:6px 0;border-top:1px solid var(--line)"><span>${esc(t)}</span><span class="rmute">+${p}</span></div>`).join('')}
 <p class="rsm rmute" style="margin-top:8px">The score is meant for an untreated LDL, which is why it uses your highest result. Your Aug 2026 LDL of ${f(lL.v)} mg/dL was on medicine, so it doesn't count here.</p>`)}
 ${card('How Australia assesses heart risk','2023 Australian guideline',`<p class="rsm" style="margin-top:8px;line-height:1.55">The 5-year risk calculator is used from age 45, so at ${AGE()} it does not give you a number. People with chronic kidney disease or familial hypercholesterolaemia skip the calculator and are treated as high risk straight away. So the questions to settle with your GP are whether high LDL runs in your family, and whether any kidney result repeats.</p><p class="rsm" style="margin-top:8px"><a href="https://www.cvdcheck.org.au" style="color:var(--acc)">cvdcheck.org.au</a> <span class="rmute">· the guideline and calculator</span></p>`)}
 ${card('What you control','Your Fitbit numbers against the usual targets',hbar('Zone minutes a week',Math.min(azw,200),200,`${f(azw)} of 150`,150)+hbar('Sleep a night',Math.min(sl,9),9,`${f(sl,1)} of 7 h`,7)+hbar('Gym sessions a week',Math.min(gw,5),5,`${f(gw,1)} of 4`,4)+`<p class="rsm rmute" style="margin-top:8px">Regular cardio and strength work tend to lift HDL and lower triglycerides. For LDL as high as your Australian readings, exercise alone usually is not enough, which is a point for your GP.</p>`)}
 </div></div>`;
}
function vCheckups(M){
 if(!CK)return'<div class="rcard rmute">No checkup results loaded.</div>';
 const T=CK.tests,V=[...VIS()].sort((a,b)=>a.d<b.d?-1:1),last=V[V.length-1],Lt=ckLatest();
 const latestT=T.filter(t=>Lt[t.id]&&Lt[t.id].d==last.d);const sts=latestT.map(t=>cst(t,Lt[t.id].v));const nIn=sts.filter(x=>x=='n').length,nW=sts.length-nIn;
 const lip=V.filter(v=>ok(v.v.ldl));const g=id=>lip.map(v=>v.v[id]??null);
 const nh=lip.map(v=>ok(v.v.chol)&&ok(v.v.hdl)?v.v.chol-v.v.hdl:null),th=lip.map(v=>ok(v.v.tg)&&ok(v.v.hdl)?v.v.tg/v.v.hdl:null);
 const cr=last.v.creat,egfr=ok(cr)?142*Math.min(cr/.9,1)**-.302*Math.max(cr/.9,1)**-1.2*.9938**AGE():null;
 const nid=new Set((CK.notes||[]).map(n=>n.t));const flags=latestT.filter(t=>cst(t,Lt[t.id].v)!='n'&&!nid.has(t.id)).map(t=>{const x=Lt[t.id];const ch=ok(x.prev)?` It was ${fv(x.prev)} in ${my(x.pd)}.`:'';
  return{h:`${t.n} ${fv(x.v)} ${t.u}: ${STL[cst(t,x.v)][0].toLowerCase()}`,b:`The lab range is ${rng(t)}.${ch}`}});
 const all=[...(CK.notes||[]).map(n=>({h:n.h,b:n.b})),...flags];
 const groups=[...new Set(T.map(t=>t.g))];
 const days=M.days;const gw=M.ses.length/Math.max(1,(gap(M.ses[0]?.d||M.end,M.end)+1)/7);
 const first=lip[0],lastL=lip[lip.length-1];
 return`<div class="rgrid rg4">
 ${kpi('Checkups',V.length,'since '+my(V[0].d),`Latest ${dl(last.d)} ${last.d.slice(0,4)}`)}
 ${kpi('In range',nIn,'of '+sts.length+' latest tests',nW?nW+' to watch':'all clear',!nW)}
 ${kpi('LDL cholesterol',fv(lastL.v.ldl),'mg/dL · '+my(lastL.d),`Ranged ${f(Math.min(...g('ldl').filter(ok)))}–${f(Math.max(...g('ldl').filter(ok)))} across ${lip.length} tests`,false)}
 ${kpi('Kidney filtering (eGFR)',f(egfr),'mL/min',egfr>=90?'90+ is normal':'below 90',egfr>=90)}
 </div>
 ${heartRisk(M,V)}
 ${planCard()}
 ${card('Cholesterol over time',`${lip.length} lipid tests · dashed line is the LDL limit of 130`,chart('ck1',{type:'line',h:200,x:lip.map(v=>v.d),xl:my,xf:(k,i)=>my(k)+' · '+(lip[i].med?'on '+MED().split(' ')[0]:'no medicine'),ref:130,refl:'LDL limit',col:(v,i)=>lip[i].med?'#30d158':ACC,s:[{n:'Total',c:'#d1d1d6',v:g('chol'),dots:1},{n:'LDL',c:ACC,v:g('ldl'),dots:1,wd:2.5},{n:'HDL',c:'#30d158',v:g('hdl'),dots:1},{n:'Triglycerides',c:'#2fa8d8',v:g('tg'),dots:1,wd:1.5,dash:1}],vf:v=>f(v)+' mg/dL',leg:1,label:'Cholesterol over time'})+`<p class="rsm rmute" style="margin-top:8px">${esc(CK.chartNote||'')}</p>`)}
 <div class="rgrid rg2">
 ${card('Heart-risk ratios','Lower is better · dashed lines are common limits',chart('ck2',{type:'bar',h:160,x:lip.map(v=>v.d),xl:my,xf:my,ref:5,refl:'limit 5',s:[{n:'Cholesterol / HDL',c:ACC,v:g('ratio')}],col:v=>v>5?ACC:'#30d158',vf:v=>f(v,1)})+chart('ck3',{type:'bar',h:140,x:lip.map(v=>v.d),xl:my,xf:my,ref:2,refl:'about 2',s:[{n:'Triglycerides / HDL',c:ACC,v:th}],col:v=>v>2?ACC:'#30d158',vf:v=>f(v,1)})+`<p class="rsm rmute" style="margin-top:6px">Top: cholesterol ÷ HDL (lab limit 5). Bottom: triglycerides ÷ HDL, often used as a rough sign of how well the body handles sugar; under about 2 is usually seen as good. Non-HDL cholesterol was ${f(nh[nh.length-1])} mg/dL in ${my(lip[lip.length-1].d)}, against ${f(Math.max(...nh.filter(ok)))} at its highest.</p>`)}
 ${card('Worth asking your doctor','From all your results, most important first',all.map(i=>`<div class="rins" style="grid-template-columns:1fr"><div><b>${esc(i.h)}</b><span class="rsm rmute">${esc(i.b)}</span></div></div>`).join('')+`<p class="rsm rmute" style="margin-top:8px">ALT can rise for a few days after hard weight training, so mention your training when you book the retest.</p>`)}
 </div>
 <h2 class="rh">Latest results</h2><p class="rsm rmute" style="margin:0 2px">Green band is the lab's normal range; the white dot is your result.</p>
 <div class="rgrid rg2">${groups.map(gr=>card(gr,'',T.filter(t=>t.g==gr&&Lt[t.id]).map(t=>{const x=Lt[t.id],st=cst(t,x.v),d=ok(x.prev)?x.v-x.prev:null;
  return`<div class="rtr"><div class="rrow"><span>${esc(t.n)}</span><span><b>${fv(x.v)}</b> <span class="rsm rmute">${esc(t.u)}</span> <span class="rtag ${STL[st][1]}">${STL[st][0]}</span></span></div>${rbar(t,x.v)}<div class="rrow rsm rmute" style="margin-top:4px"><span>Range ${rng(t)}${t.refNote?' · '+esc(t.refNote):''}</span><span>${ok(d)?(d>0?'▲ ':d<0?'▼ ':'')+fv(Math.abs(d))+' since '+my(x.pd):x.d!=last.d?'tested '+my(x.d):'first test'}</span></div></div>`}).join(''))).join('')}</div>
 ${card('Every result','All checkups side by side · red is outside the range, orange is near the limit',`<div class="rscroll"><table class="rtw"><thead><tr><th>Test</th>${V.map(v=>`<th class="rnum">${my(v.d)}<br><span class="rsm">${esc(v.src||'')}</span></th>`).join('')}</tr></thead><tbody>${T.filter(t=>V.some(v=>ok(v.v[t.id]))).map(t=>`<tr><td>${esc(t.n)}</td>${V.map(v=>{const x=v.v[t.id],st=cst(t,x);return`<td class="rnum ${st=='h'||st=='l'?'o':st=='e'||st=='b'?'e':''}">${ok(x)?fv(x):''}</td>`}).join('')}</tr>`).join('')}</tbody></table></div>`+V.filter(v=>v.q).map(v=>`<p class="rsm" style="color:var(--warn);margin-top:8px">${esc(v.q)}</p>`).join(''))}
 ${card('Your fitness baseline for the next checkup',`Averages from ${dl(M.first)} to ${dl(M.end)}, to compare against your next blood test`,`<div class="rgrid rg4" style="margin-top:10px">${[['Steps a day',f(avg(days.map(d=>d.steps)))],['Sleep',f(avg(days.map(d=>d.sleepH)),1)+' h'],['Resting HR',f(avg(days.map(d=>d.rhr)))+' bpm'],['HRV',f(avg(days.map(d=>d.hrv)))+' ms'],['Gym sessions',f(gw,1)+' a week'],['Weight',M.H.weight?.length?f(M.H.weight.slice(-1)[0][1],1)+' kg':'–']].map(([a,b])=>`<div><div class="rkl">${a}</div><div class="rbig" style="font-size:22px">${b}</div></div>`).join('')}</div><p class="rsm rmute" style="margin-top:8px">If your next lipid test is better or worse, this shows what your training, sleep and activity looked like beforehand.</p>`)}`;
}


function planItems(M){
 const L=n=>M.L.find(l=>l.name==n),b=L('Barbell bench press'),days=M.days,sl=avg(days.slice(-28).map(d=>d.sleepH));
 const per=M.ses.filter(s=>s.d>=add(M.end,-27)).length/4,la=M.byType['Lower A'],laC=la?avg(la.c)*100:null,ua=M.byType['Upper A'],uaC=ua?avg(ua.c)*100:null;
 const azw=sum(days.slice(-29,-1).map(d=>d.azm))/4,st=avg(days.slice(-28,-1).map(d=>d.steps));
 const ds=avg(days.filter(d=>d.dayS===true).map(d=>d.sleepH)),ns=avg(days.filter(d=>d.dayS===false).map(d=>d.sleepH));
 const wt=(M.H.weight||[]).slice(-1)[0],ht=M.H.heightCm,bmi=wt&&ht?wt[1]/((ht/100)**2):null,t23=ht?23*(ht/100)**2:null;const B=M.BT;
 const low=Object.entries(M.gSets).filter(([g,v])=>v/4<6).length;
 return[
 {id:'week-plan',a:'Workout plan',t:'A weekly schedule around your shifts',w:'Your training is irregular around night shifts.',c:'The home page shows this week: 4 lifting days, a cardio day and 2 mobility days, and moves the next workout when you miss a day.'},
 {id:'protein',a:'Lifestyle',t:'Daily protein target',w:'Lifting progress needs enough protein, and your app already has a protein tracker that is empty.',c:'A daily protein goal of about 1.6 g per kg on the Workout page, filled in from the food log.'},
 {id:'mobility',a:'Workout plan',t:'A mobility routine',w:'You want mobility as well as strength, and your plan has no mobility work yet.',c:'A 10-minute mobility warm-up before each workout (hips, upper back, shoulders, ankles) and a 15-minute routine for rest days, each move with its own video.'},
 {id:'med-log',a:'Lifestyle',t:'Medicine reminder and log',w:CK?.med?`You are on ${CK.med.name} but have been taking it on ${CK.med.how}.`:'Track any medicine.',c:'A daily reminder and a tick for each dose, with your monthly adherence shown next to your cholesterol, so your doctor can see whether a lower dose is working.'},
 {id:'bench-up',a:'Workout plan',t:`Move bench press to ${b?f(b.w1+2.5,1):'+2.5'} kg`,w:b?`Same ${f(b.w1,1)} kg for the last 3 sessions, and your top set reached ${b.lastTop} reps.`:'Bench has stalled.',c:'Upper A starts bench at the new weight, and the app suggests +2.5 kg on any lift once every set reaches 10 reps.'},
 {id:'four-day',a:'Workout plan',t:'4 fixed gym days a week',w:`You average ${f(per,1)} sessions a week and plan at least 4 now you are on regular shifts.`,c:'Weekly goal of 4 on fixed days (Mon, Tue, Thu, Fri by default, editable). The home page shows this week\'s progress and moves a missed workout to the next free day.'},
 {id:'lowerA-short',a:'Workout plan',t:'A shorter Lower A',w:laC!=null?`You finish about ${f(laC)}% of Lower A, against ${f(uaC)}% of Upper A.`:'Leg days get cut short.',c:'Lower A keeps 5 must-do exercises; hip abduction and cable crunch become optional extras.'},
 {id:'cardio',a:'Workout plan',t:'20 minutes of easy cardio after lifting',w:`You get about ${f(azw)} zone minutes a week against a target of 150. Regular cardio is one of the few things that lifts HDL (${B?f(B.lastL.v.hdl):'–'}) and it helps triglycerides.`,c:'Each workout ends with a 20-minute incline walk or swim block at a talking pace, and it counts toward your zone minutes.'},
 {id:'sets',a:'Workout plan',t:'One more set on the main lifts',w:`${low} of 8 muscle groups get under 6 hard sets a week.`,c:'Bench press, rows, leg press and Romanian deadlift go from 3 to 4 sets.'},
 {id:'light-day',a:'Workout plan',t:'A light version for tired days',w:ok(ds)&&ok(ns)?`Day sleeps after night shift are about ${f((ns-ds)*60)} minutes shorter than night sleeps.`:'Night shifts cut sleep.',c:'When readiness is under 60 or you slept in the day, the app offers 2 sets per exercise at the same weights.'},
 {id:'sleep-goal',a:'Lifestyle',t:'Sleep goal of 7 hours',w:`You average ${f(sl,1)} h a night over the last 4 weeks.`,c:'A 7 h sleep ring on the Health page and a wind-down reminder 30 minutes before your usual bedtime.'},
 {id:'walks',a:'Lifestyle',t:'A 10-minute walk after main meals',w:`You average ${f(st)} steps a day. Walking after meals helps blood sugar and triglycerides${CK?.diabetesFamily?', and diabetes runs in your family':''}.`,c:'An 8,000 step goal and a quick after-meal walk check-off.'},
 {id:'food-log',a:'Lifestyle',t:'A food log built for cholesterol',w:CK?.foodLogWhy||'Tracking food shows its effect on your next test.',c:'A quick daily log of saturated-fat foods (ghee, coconut oil, fried snacks, red meat), fibre (oats, dal, beans), nuts and fish, with a weekly summary next to your cholesterol.'},
 {id:'body-log',a:'Lifestyle',t:'Log blood pressure, weight and waist',w:`No blood pressure in any report. BMI is ${f(bmi,1)}; WHO's action point for Asian adults is 23, about ${f(t23,1)} kg at your height.`,c:'A Body section to log blood pressure, weight and waist weekly, with charts.'},
 {id:'checkups',a:'Lifestyle',t:'Checkup reminders',w:'Your next fasting test is due within 1–3 months, then every 6 months.',c:'A Checkups section with the next due date, the test list, and a reminder 2 days before to skip heavy training.'}];
}
function planMore(M){
 const days=M.days,sl=avg(days.slice(-28).map(d=>d.sleepH)),azw=sum(days.slice(-29,-1).map(d=>d.azm))/4,st=avg(days.slice(-28,-1).map(d=>d.steps));
 const wb=lastBody('kg'),wt=(M.H.weight||[]).slice(-1)[0],kg=wb?wb.v:wt?wt[1]:null,b=M.L.find(l=>l.name=='Barbell bench press'),P=CK||{};
 const tv={kg:f(kg,1),'kg-4':f(kg-4,0),'kg-3':f(kg-3,0),sleep:f(sl,1),bench:b?f(b.w1,1):'–',protein:f(kg*1.6),med:MED()};
 const L2=a=>(a||[]).map(([t,w])=>`<div class="rtr"><b style="font-size:15px">${esc(T(t,tv))}</b><div class="rsm rmute" style="margin-top:2px">${esc(T(w,tv))}</div></div>`).join('');
 const TG=P.targets||{};
 const tg=[['Gym sessions',`${f(M.ses.filter(s=>s.d>=add(M.end,-27)).length/4,1)} a week`,TG.gym||'4 a week'],['Zone minutes',`${f(azw)} a week`,'150 a week'],['Sleep',`${f(sl,1)} h`,'7 h'],['Steps',f(st)+' a day','8,000 a day'],['Bench press',b?f(b.w1,1)+' kg':'–',TG.bench||'+5 kg'],['Weight',kg?f(kg,1)+' kg':'–',kg?`${f(kg-4,0)}–${f(kg-3,0)} kg`:'–'],['Cholesterol',...(TG.chol||['Retest','Target set with your GP'])]];
 if(!P.goals)return'';
 return`<div class="rgrid rg2">
 ${card('Your goals',esc(P.goalsSub||''),L2(P.goals))}
 ${card('Your week',esc(P.weekSub||''),(P.week||[]).map(([d,k,t])=>`<div class="rrow rtr" style="justify-content:flex-start;gap:12px"><b style="width:38px;flex:none">${esc(d)}</b><span class="rtag ${k=='Lift'?'rt-bad':k=='Cardio'?'rt-good':'rt-info'}" style="width:58px;text-align:center">${esc(k)}</span><span class="rsm">${esc(t)}</span></div>`).join('')+(P.weekNotes||[]).map(n=>`<p class="rsm rmute" style="margin-top:8px">${esc(n)}</p>`).join(''))}
 ${P.food?card('Food for your cholesterol','Based on what you told Claude you eat',P.food.map(([k,t,w])=>`<div class="rtr"><div class="rrow"><b style="font-size:15px">${esc(t)}</b><span class="rtag ${k=='Keep'||k=='Add'?'rt-good':k=='Swap'?'rt-bad':'rt-watch'}">${esc(k)}</span></div><div class="rsm rmute" style="margin-top:2px">${esc(w)}</div></div>`).join('')):''}
 ${P.day?card('A sample day','Your usual foods, adjusted for cholesterol and your weight goal',L2(P.day)):''}
 ${P.sleepPlan?card('Sleep plan',`Now ${f(sl,1)} h a night; goal 7 h`,L2(P.sleepPlan)):''}
 </div>
 ${card('12-week targets',`Where you are now and where to aim${TG.by?' by '+esc(TG.by):''}`,`<table><thead><tr><th>Measure</th><th>Now</th><th>Target</th></tr></thead><tbody>${tg.map(r=>`<tr><td>${esc(r[0])}</td><td>${esc(r[1])}</td><td><b>${esc(r[2])}</b></td></tr>`).join('')}</tbody></table>`)}`;
}

let CK=null,RAW=null;
const T=(t,v)=>String(t??'').replace(/\{([\w-]+)\}/g,(m,k)=>v&&v[k]!=null?v[k]:m);
const MED=()=>CK?.med?.name||'your medicine';
const AGE=()=>{const a=+(S.profile&&S.profile.age);return a>0?a:35};
const lastBody=k=>{const b=(S.body||[]).filter(x=>x[k]!=null).sort((a,b)=>a.d<b.d?-1:1).pop();return b?{v:+b[k],d:b.d}:null};
const lastBP=()=>{const c=(S.checkups||[]).filter(x=>x.sys!=null).sort((a,b)=>a.d<b.d?-1:1).pop();return c?{sys:c.sys,dia:c.dia,d:c.d}:null};
function VIS(){const base=(CK?.visits||[]).map(v=>({...v,v:{...v.v}})),have=new Set(base.map(v=>v.d));
 for(const c of S.checkups||[]){if(have.has(c.d))continue;const v={};const m=(k,x,fac)=>{if(c[k]!=null&&c[k]!=='')v[x]=Math.round(+c[k]*fac*10)/10};
  m('tc','chol',38.67);m('ldl','ldl',38.67);m('hdl','hdl',38.67);m('tg','tg',88.57);m('glu','fbs',18.02);m('a1c','hba1c',1);
  if(v.chol&&v.hdl)v.ratio=Math.round(v.chol/v.hdl*10)/10;if(Object.keys(v).length)base.push({d:c.d,src:'',lab:'Added in MyFit',med:CK?.med?.current!==false&&!!CK?.med,v})}
 return base.sort((a,b)=>a.d<b.d?-1:1)}
function dlcnPts(B){const off=B.lp.filter(v=>!v.med),mm=(off.length?Math.max(...off.map(v=>v.v.ldl)):B.maxL)/38.67;
 return(mm>=8.5?8:mm>=6.5?5:mm>=5?3:mm>=4?1:0)+sum((CK.dlcnExtra||[]).map(x=>x[1]))}

/* ---------- shell ---------- */
const SEGS=[['report','Report'],['heart','Heart'],['plan','Plan'],['analysis','Analysis']];
let M=null;
function build(){CK=S.hp||null;RAW={data:S,health:typeof HD!=='undefined'?HD:{}};try{M=model(RAW)}catch(e){M=null}return M}
function segUI(){const cur=S.rpSeg||'report';return`<div class="seg rpseg">${SEGS.map(([k,n])=>`<button class="${cur===k?'on':''}" data-rpseg="${k}">${n}</button>`).join('')}</div>`}
function importUI(has){return`<div class="rcard"><div class="rct">${has?'Health profile':'Add your health profile'}</div><div class="rcs">${has?`Saved ${esc(CK.saved||'')}. Replace it with a newer file from Claude, or remove it.`:'Pick the MyFit health profile file Claude made for you. It holds your blood tests, family history, medicine and plan, and stays on this device and in your encrypted backups.'}</div>
 <div class="btns" style="margin-top:10px"><label class="big" style="display:flex;align-items:center;justify-content:center" for="rpFile">${has?'Replace Profile':'Choose File'}</label>${has?'<button class="btn2" id="rpRemove">Remove</button>':''}</div><input type="file" id="rpFile" accept=".json,application/json" hidden></div>`}
window.rpUI=function(){
 const cur=S.rpSeg||'report';if(cur==='analysis')return null;
 CH.length=0;build();
 if(!M)return segUI()+`<div class="rp">${importUI(!!S.hp)}<p class="gf">Sync your Fitbit to see the report.</p></div>`;
 PLAN=planItems(M);let h='';
 if(cur==='report'){const B=M.BT,ins=insights(M),up=M.L.filter(l=>l.n>=2&&l.ch>0).sort((a,b)=>b.ch-a.ch)[0];
  const head=B&&B.lastL.med?`Your lifts are climbing${up?' ('+up.name.toLowerCase()+' up '+f(up.ch)+'%)':''}, and your cholesterol is controlled on ${MED()}: LDL ${f(B.lastL.v.ldl)}, against about ${f(B.offL)} without it. Take it daily, and keep working on sleep: ${f(avg(M.days.slice(-14).map(d=>d.sleepH)),1)} h a night.`:up?`Your ${up.name.toLowerCase()} is up ${f(up.ch)}% since you started logging. Sleep: ${f(avg(M.days.slice(-14).map(d=>d.sleepH)),1)} h a night.`:'';
  h=`${head?`<p class="rhead">${esc(head)}</p>`:''}${healthCard(M)}${weekCard(M)}${teamCard()}${B?bloodCard(M):importUI(false)}
  <div class="rcard"><div class="rct">What your data says</div><div class="rcs">Ranked by what matters most right now</div>${ins.map(i=>`<div class="rins"><span class="rtag rt-${i.t}">${i.t=='good'?'Good':i.t=='watch'?'Watch':'Note'}</span><div><b>${esc(i.h)}</b><span class="rsm rmute">${esc(i.b)}</span></div></div>`).join('')}</div>`;}
 else if(cur==='heart'){h=(CK?vCheckups(M):'')+importUI(!!S.hp);}
 else if(cur==='plan'){h=CK?planMore(M):importUI(false);
  h+=`<div class="rcard"><div class="rct">Suggested changes</div><div class="rcs">From your data; ask Claude to add any of them to MyFit</div>${PLAN.map(x=>`<div class="rtr"><b style="font-size:15px">${esc(x.t)}</b><div class="rsm rmute" style="margin-top:4px"><b>Why:</b> ${esc(x.w)}</div><div class="rsm" style="margin-top:4px"><b>Change:</b> ${esc(x.c)}</div></div>`).join('')}</div>`;}
 return segUI()+`<div class="rp">${h}<p class="gf">Worked out on this phone from your workouts, Fitbit data and health profile. Not medical advice.</p></div>`;
};
window.rpDraw=function(){requestAnimationFrame(()=>{drawAll();document.querySelectorAll('.rp .rstack td:not([data-l])').forEach(c=>{let i=0,p=c;while(p=p.previousElementSibling)i+=p.colSpan;c.dataset.l=c.closest('table').rows[0].cells[i]?.textContent||''})})};
let raf=0;new ResizeObserver(()=>{cancelAnimationFrame(raf);raf=requestAnimationFrame(drawAll)}).observe(document.body);
document.addEventListener('click',e=>{
 if(e.target.closest('[data-foodgo]')){S.tab='health';S.hseg='diet';save();renderAll();const t=document.getElementById('fdHab')||document.getElementById('fdTop');if(t)window.scrollTo(0,t.getBoundingClientRect().top+scrollY-60);return}
 const sb=e.target.closest('[data-rpseg]');if(sb){e.preventDefault();S.rpSeg=sb.dataset.rpseg;save();renderAll();window.scrollTo(0,0);return}
 const hb=e.target.closest('[data-hc]');if(hb&&HCFG&&M){const k=hb.dataset.hc,hs=M.HS.filter(x=>x&&ok(x.all));HCFG.s[1]={n:k,c:'#64d2ff',v:hs.map(x=>x[k]),wd:1.5,dash:1};document.querySelectorAll('[data-hc]').forEach(x=>x.setAttribute('aria-pressed',x==hb));const el=document.getElementById('hs');if(el){draw(el,HCFG);const lg=el.nextElementSibling;if(lg)lg.innerHTML=HCFG.s.map(s=>`<span><i style="background:${s.c}"></i>${esc(s.n)}</span>`).join('')}return}
 if(e.target.id==='rpRemove'){if(confirm('Remove your health profile from this device?')){delete S.hp;save();renderAll();toast('Health profile removed')}}
});
document.addEventListener('change',async e=>{if(e.target.id!=='rpFile')return;const fl=e.target.files[0];if(!fl)return;
 try{const j=JSON.parse(await fl.text());if(j.app!=='myfit-health-profile'||!Array.isArray(j.visits))throw new Error('not a MyFit health profile');S.hp=j;save();renderAll();toast('Health profile saved')}
 catch(err){toast('Could not read that file: '+err.message)}e.target.value=''});
})();
