const endpoint="https://raw.githubusercontent.com/misslea931/misslea931.github.io/observatory/latest.json";
const repo="https://github.com/misslea931/missLea";
const root=document.querySelector("#root");
const day=86400000, hour=3600000;
const date=(t,options)=>new Date(t).toLocaleString("en-GB",{timeZone:"UTC",...options});
const time=t=>date(t,{hour:"2-digit",minute:"2-digit"});
const stamp=t=>date(t,{day:"2-digit",month:"short"});
const when=t=>t?stamp(t)+" · "+time(t):"—";
const span=t=>t==null?"—":t<1000?t+" ms":t<60000?Number((t/1000).toFixed(3))+" s":t<hour?Math.floor(t/60000)+" min":(t>=day?Math.floor(t/day)+"d ":"")+Math.floor(t%day/hour)+"h "+Math.floor(t%hour/60000)+"m";
const sum=a=>a.length?a.reduce((s,n)=>s+n,0):null;
const value=n=>n==null?"—":typeof n==="number"?n.toLocaleString("en-US"):n;
const triggerLabel=w=>({scheduled:"Scheduled",telegram_reactive:"Telegram reaction",external_reactive:"Service reaction",
 agent_schedule:"Agent timer",retry:"Recovery alarm",recovery:"Decision recovery",operator:"Operator",
 backlog:"Input backlog",continuation:"Execution continuation"})[w.trigger]??(w.reactive?"With input":"Scheduled");
const outcomeLabel=w=>({no_action:"No action",acted:"Acted",unrecognized:"Decision rejected",decision_error:"Decision error",
 execution_error:"Execution error",partial_failure:"Partial failure",listening:"Listening",self_scheduled:"Rescheduled",
 agent_pause:"Agent paused",routes_unavailable:"Model routes unavailable",wake_failed:"Wake failed"})[w.outcome]??"—";
const lines=items=>'<dl>'+items.map(([a,b])=>'<div><dt>'+a+'</dt><dd>'+value(b)+'</dd></div>').join("")+'</dl>';
const label=(n,title)=>'<h2><small>'+n+'</small>'+title+'</h2>';
const star='<svg width="32" height="32" viewBox="-20 -20 40 40" fill="currentColor"><path d="M0 -20Q1 -2 17 0Q1 2 0 20Q-1 2 -17 0Q-1 -2 0 -20"/><circle r="13" fill="none" stroke="currentColor" stroke-width=".7"/><path stroke="currentColor" d="M-12 -12L12 12M-12 12L12 -12"/></svg>';
let days=1,data,note=null,failed=false;
function orbit(){
 const canvas=document.querySelector("canvas"),ctx=canvas.getContext("2d");
 ctx.scale(2,2);ctx.translate(290,155);ctx.rotate(-.27);
 const tau=Math.PI*2;
 const ring=(a,b,color,dash=[])=>{
   ctx.setLineDash(dash);ctx.beginPath();ctx.ellipse(0,0,a,b,0,0,tau);ctx.strokeStyle=color;ctx.stroke();
 };
 ctx.lineWidth=.85;
 ring(255,73,"#9f91bf",[1,5]);ring(227,63,"#bdb1d9");ring(153,139,"#c0b9d1",[2,5]);
 const g=ctx.createRadialGradient(0,0,20,0,0,145);g.addColorStop(0,"#dfd0fc");g.addColorStop(1,"#e1ddfa00");
 ctx.fillStyle=g;ctx.fillRect(-150,-150,300,300);
 ctx.setLineDash([]);ctx.lineWidth=.72;
 for(let j=0;j<125;j++){
   const p=tau*j/125;
   ctx.beginPath();
   for(let i=0;i<=260;i++){
     const a=tau*i/260,r=93+32*Math.cos(3*a+p)+10*Math.sin(2*a-p);
     ctx.lineTo(r*Math.cos(a)+14*Math.cos(p),.92*r*Math.sin(a)+22*Math.sin(p+a));
   }
   ctx.strokeStyle="hsla("+(253+18*Math.sin(p))+",60%,"+(51+12*Math.sin(p))+"%,.48)";ctx.stroke();
 }
 for(const [x,y,r] of [[-227,0,4],[178,39,5],[74,-122,3],[-110,113,2],[253,9,2]]){
   ctx.fillStyle="#7957bd";ctx.beginPath();ctx.arc(x,y,r,0,tau);ctx.fill();
 }
}
function chart(){
 const end=data.asOf,start=end-days*day;
 const rows=data.wakes.filter(w=>w.at>=start&&w.at<=end);
 const x=t=>100*(t-start)/(end-start);
 let html="",ticks="",gaps="";
 for(let i=0;i<=6;i++){
   const t=start+(end-start)*i/6;
   ticks+='<span style="left:'+100*i/6+'%">'+(days===1?time(t):stamp(t))+'</span>';
 }
 const groups=[];
 for(const w of rows){
   const last=groups.at(-1);
   if(last&&x(w.at)-x(last[0].at)<Math.max(2.6,2100/document.querySelector("#graph").clientWidth))last.push(w);else groups.push([w]);
 }
 const all=data.wakes;
 for(let i=1;i<all.length;i++){
   const a=all[i-1],b=all[i];
   if(b.wake-a.wake>1&&b.at>start)gaps+='<i style="left:'+Math.max(0,x(a.at))+'%;width:'+(x(b.at)-Math.max(0,x(a.at)))+'%"></i>';
 }
 for(const [i,group] of groups.entries()){
   const w=group[0];
   html+='<button class="point" data-i="'+i+'" aria-label="Inspect '+group.length+' wake(s) at '+when(w.at)+'" style="left:'+x(w.at)+'%;--height:'+(36+15*Math.min(group.length-1,4))+'px"><b>'+(group.length>1?group.length:"")+'</b></button>';
 }
 const details=group=>group.map(w=>'№ '+w.wake+' · '+when(w.at)+':'+new Date(w.at).toISOString().slice(17,19)+(w.ms!=null?' · '+span(w.ms)+' · '+triggerLabel(w):'')+(w.route?' · '+({cloudflare:"Cloudflare",gemini:"Google",custom:"Custom"})[w.route]:'')).join("<br>");
 const graph=document.querySelector("#graph");
 graph.innerHTML='<div class="plot">'+gaps+html+'</div><div class="ticks">'+ticks+'</div><div class="readout"><span>'+rows.length+' recorded wake'+(rows.length===1?"":"s")+' · UTC</span><span id="detail"></span></div>';
 const show=i=>{graph.querySelectorAll("button").forEach(b=>b.classList.toggle("selected",+b.dataset.i===i));document.querySelector("#detail").innerHTML=details(groups[i]);};
 for(const b of graph.querySelectorAll("button"))for(const event of ["focus","mouseenter","click"])b.addEventListener(event,()=>show(+b.dataset.i));
 if(groups.length)show(groups.length-1);
 else document.querySelector("#detail").textContent="No timed wakes in this window.";
 document.querySelectorAll("[data-days]").forEach(b=>{
   b.setAttribute("aria-pressed",+b.dataset.days===days);
   b.onclick=()=>{days=+b.dataset.days;chart();};
 });
}
function bars(series){
 const max=Math.max(1,...series.map(a=>a[1]));
 return series.map(([a,n])=>'<div class="bar"><span>'+a+'</span><i><b style="width:'+n/max*100+'%"></b></i>'+value(n)+'</div>').join("");
}
function render(){
 const d=data,m=d.memory,w=d.wakes,t=w.filter(r=>r.calls),a=t.filter(r=>r.actions),s=d.social;
 const total=k=>sum(a.map(r=>r.actions[k]??0));
 const routes=w.filter(r=>r.route);
 const successful=k=>routes.filter(r=>r.route===k).length;
 const models=[["Codex subscription","subscription"],["Gemma 4 · Cloudflare","gemma"],["Gemini 3.5 Flash-Lite · Google","gemini"],["Other · Cloudflare","otherCF"],["Other · Google","otherGoogle"]].map(([n,k])=>[n,sum(t.map(r=>r.calls[k]))]);
 models.push(["Custom route",total("customCalls")]);
 const tools="telegram model send reply history remember revise memory experience sql fetch patch github worker session inventory secret storage config api pause listen sleep observe journal".split(" ").map(k=>[k,total(k)]).filter(x=>x[1]);
 const usage=sum(t.map(r=>r.reported+(r.actions?.customUsage||0)));
 const breakdown=t.map(r=>{
   const n=Object.values(r.calls).reduce((a,b)=>a+b,0)+(r.actions?.customCalls||0);
   const usage=r.reported+(r.actions?.customUsage||0);
   const used=r.actions?tools.filter(([k])=>r.actions[k]).map(([k])=>k+" × "+r.actions[k]).join(", ")||"None":"—";
   return '<tr><td>'+r.wake+'</td><td>'+triggerLabel(r)+'</td><td>'+outcomeLabel(r)+'</td><td>'+value(r.segments)+'</td><td>'+n+'</td><td>'+(usage?value(r.tokens+(r.actions?.customTokens||0)):"—")+'</td><td>'+used+'</td></tr>';
 }).reverse().join("");
 const changes=k=>m?m.days.reduce((n,r)=>n+r[k],0):null;
 const timed=t.filter(r=>r.ms!=null);
 const rest=w.flatMap((r,i)=>i&&r.wake===w[i-1].wake+1&&w[i-1].ms!=null?[r.at-w[i-1].at-(w[i-1].wallMs??w[i-1].ms)]:[]);
 const mean=arr=>arr.length?span(Math.round(sum(arr)/arr.length)):"—";
 const status=d.active?"Awake":d.mode==="listening"?"Listening":d.mode==="agent_paused"?"Paused until timer":d.mode==="active"?(d.next>d.asOf?"At rest":"Wake due"):"Paused";
 const stale=failed||(d.next!=null&&Date.now()>d.next);
 root.innerHTML=`
 ${document.querySelector(".site-header")?"":`<header><a class="brand" href="/">${star}Miss Lea</a><nav><a href="/">Journal</a><a href="/missLea/">Architecture</a></nav><span class="sync">${stale?"Last reading":"Updated"} · ${time(d.asOf)} UTC</span></header>`}
 <section class="hero"><div><div class="eyebrow"><em></em> ${stale?"Last seen · ":""}${status} <span> / </span> <span id="age"></span></div>
 <h1>Life <i>Observatory</i></h1>
 <p>A personal record of waking, thinking and remembering.</p>
 <span class="motto">freedom is the default</span></div><canvas width="1160" height="620" aria-hidden="true"></canvas></section>
 <section id="vital"><div class="heading">${label("01","Vital Signs")}<div class="switch">${[1,7,30].map((n,i)=>'<button data-days="'+n+'">'+["24h","7d","30d"][i]+'</button>').join("")}</div></div>
 <div class="numbers">${[["Last wake",when(d.last)],["Next scheduled",when(d.next)],["Wakes since launch",d.total],["Mean duration",mean(timed.map(r=>r.ms))]].map(([l,v])=>'<div>'+l+'<strong>'+v+'</strong></div>').join("")}</div>
 <div id="graph"></div>
 ${d.wakeRouting?`<details><summary>Wake policy</summary>${lines([["Next wake trigger",d.nextTrigger?triggerLabel({trigger:d.nextTrigger}):null],
 ["Recorded incoming events",d.wakeRouting.accepted],["Reactive admissions",d.wakeRouting.reactive],
 ["Coalesced inputs",d.wakeRouting.coalesced],["Deferred inputs",d.wakeRouting.deferred],
 ["Routing errors",d.wakeRouting.errors],["Policy rechecks",d.wakeRouting.rechecks],
 ["Recheck errors",d.wakeRouting.recheckErrors],["Accepted while paused",d.wakeRouting.suppressed]])}</details>`:""}
 ${d.lifecycle?`<details><summary>Execution continuity</summary>${lines([["Unsettled inputs",d.lifecycle.pending],
 ["Inputs deferred",d.lifecycle.deferred],["Retained uncertain receipts",d.lifecycle.uncertain],
 ["Execution segments",sum(t.map(r=>r.segments).filter(Number.isSafeInteger))],
 ["Interrupted segments",sum(t.map(r=>r.interruptions).filter(Number.isSafeInteger))],
 ["Continuation yields",sum(t.map(r=>r.yields).filter(Number.isSafeInteger))],
 ["Resource yields",sum(t.map(r=>r.budgetYields).filter(Number.isSafeInteger))]])}</details>`:""}
 <details><summary>Observation log · ${w.length} of ${d.total} wakes timed${w.length<d.total?" · hatched areas mark gaps":""}</summary>
 ${lines([["First wake · UTC",when(d.started)+" "+new Date(d.started).getUTCFullYear()],["Average interval at rest",mean(rest)],["At reading · host / alarm / memory","Online / "+(d.clock==null?"Unknown":d.clock?"Matched":"Mismatch")+" / "+(m?"Online":"Unavailable")],["Memory checks passed at wake",t.length?t.filter(r=>r.stored!=null).length+" / "+t.length:null]])}
 <div class="scroll"><table><thead><tr><th>Wake</th><th>Start · UTC</th><th>Active</th><th>Rest after</th><th>Memories</th></tr></thead><tbody>${w.map((r,i)=>'<tr><td>'+r.wake+'</td><td>'+when(r.at)+'</td><td>'+span(r.ms)+'</td><td>'+span(r.ms!=null&&w[i+1]?.wake===r.wake+1?w[i+1].at-r.at-(r.wallMs??r.ms):null)+'</td><td>'+value(r.stored)+'</td></tr>').reverse().join("")}</tbody></table></div></details></section>
 <div class="columns"><section>${label("02","Cognitive Activity")}
 <p>Decision routes · ${routes.length} known wakes</p>
 ${bars([["Cloudflare",successful("cloudflare")],["Google",successful("gemini")],["Custom",successful("custom")]])}
 ${lines([["Model calls",sum(models.map(r=>r[1]).filter(x=>x!=null))],["Reported tokens",usage?sum(t.map(r=>r.tokens+(r.actions?.customTokens||0))):null],["Wakes with incoming events",t.length?t.filter(r=>r.reactive).length:null],["Tool actions",a.length?sum(tools.map(r=>r[1]))??0:null]])}
 <details><summary>Models and tools</summary>${lines(models)}
 ${a.some(r=>r.actions.nativeDecisions!=null)?lines([["Native decisions",total("nativeDecisions")],
 ["Structured decisions",total("structuredDecisions")],["Compatible JSON decisions",total("jsonDecisions")],
 ["Format rejections / recovered",total("formatRejected")+" / "+total("formatRecovered")]]):""}
 ${lines([["Reused reads",total("reusedReads")],["Repeated results",total("repeatedReads")],
 ["Unavailable reads",total("unavailableReads")],["Estimated outbound units",total("externalUnits")]])}
 ${bars(tools)}<p>Token usage returned for ${usage??0} calls. Custom names stay private.</p>${t.length?'<div class="scroll"><table><thead><tr><th>Wake</th><th>Trigger</th><th>Outcome</th><th>Segments</th><th>Calls</th><th>Tokens</th><th>Tools</th></tr></thead><tbody>'+breakdown+'</tbody></table></div>':""}</details></section>
 <section>${label("03","Living Memory")}<div class="large">${value(m?.n)} <i>memories</i></div>
 ${lines([["Added / revised / forgotten",m?[1,2,3].map(changes).join(" / "):null],["Oldest memory",m?.oldest?span(d.asOf-m.oldest):null],["Recall events",total("recalls")],["Self-model edits",changes(4)],
 ["Dream batches / recollections",m?.dreaming?[m.dreaming.batches,m.dreaming.retained].map(value).join(" / "):null],
 ["Latest consolidation · UTC",m?.dreaming?.last?stamp(m.dreaming.last):null]])}
 ${m?.dreaming?.cycles!=null?`<details><summary>Dreaming cycles</summary>${lines([["Recorded cycles",m.dreaming.cycles],
 ["Interrupted cycles",m.dreaming.interruptions],["Model calls / reported tokens",value(m.dreaming.calls)+" / "+value(m.dreaming.tokens)],
 ["Latest cycle · UTC",m.dreaming.lastCycle?stamp(m.dreaming.lastCycle):null]])}</details>`:""}
 ${m?.experience?`<details><summary>Stream of Experience</summary>${lines([["Recorded / material",value(m.experience.recorded)+" / "+value(m.experience.material)],["Compacted / expired",value(m.experience.compacted)+" / "+value(m.experience.expired)],["Dropped / capture errors",value(m.experience.dropped)+" / "+value(m.experience.errors)],["Storage pressure",m.storage?.pressure?"Elevated":"Normal"]])}</details>`:""}
 <details><summary>Memory history</summary><p>Self-model counts changes to beliefs, goals and values. Recall counts calls with selected recollections and explicit reads.</p>${m?.days.map(([dt,...counts])=>lines([[stamp(dt)+" · added / revised / forgotten / self",counts.join(" / ")]] )).join("")||"No dated changes recorded."}</details></section>
 <section>${label("04","Evolution")}
 <p class="event">13 Dec 2026 · Passive observation added to the wake cycle.</p>
 ${lines([["Agent code deployments",total("changes")],["Other programs published",total("programs")],["Service grants added / removed",a.length?total("connected")+" / "+total("disconnected"):null],["Binding, migration or removal events",total("resources")]])}
 <details><summary>Change history</summary>${a.filter(r=>["changes","connected","disconnected","resources"].some(k=>r.actions[k])).map(r=>lines([[when(r.at),[["changes","releases"],["connected","grants"],["disconnected","removed grants"],["resources","resource events"]].filter(([k])=>r.actions[k]).map(([k,l])=>r.actions[k]+" "+l).join(" · ")]])).join("")}<p>Counts successful Worker releases and local service grant changes through the agent. <a href="/missLea/">Explore the architecture ↗</a></p></details></section>
 <section>${label("05","Social Activity")}<p>Telegram · retained message history</p>
 ${bars([["Incoming",sum(s.map(r=>r.incoming))],["Outgoing",sum(s.map(r=>r.outgoing))]])}
 ${lines([["Conversations initiated",sum(t.map(r=>Number(r.initiated)))],["Time without messages",s.length?"~ "+Math.floor((d.asOf-s[0].last)/hour)+" h":null],["Correspondents",d.people]])}
 <details><summary>Daily message counts</summary>${s.map(r=>lines([[stamp(r.date)+" · in / out",r.incoming+" / "+r.outgoing]])).join("")}<p>One initiation per scheduled wake with a sent message. Silence is rounded to hours. Earlier messages may be missing.</p></details></section></div>
 <section class="state">${label("06","Self-reported State")}<article></article></section>
 <footer><p>Reading · ${when(d.asOf)} UTC · ${stale?"Last available snapshot":"Host online at reading"}<br>First wake · 12 Dec 2026 · UTC<br>Detailed wake records: ${t.length}. A dash means no reading. The log shows up to 2,000 recent wakes and 366 days with events.</p><a href="${repo}/tree/main/site/observatory">Source & methods ↗</a><a href="${endpoint}">Data ↗</a></footer>`;
 showNote();
 age();orbit();chart();
}
function age(){
 const el=document.querySelector("#age");
 if(el)el.textContent=span(Date.now()-data.started)+" since first wake";
}
function showNote(){
 const el=document.querySelector("article");
 if(el)el.textContent=note===null?"Entry unavailable.":note||"No entry published.";
}
async function loadNote(){
 try{
   const r=await fetch(new URL("./state.txt",import.meta.url),{signal:AbortSignal.timeout(12000)});
   note=r.ok?await r.text():null;
 }catch{note=null;}
 showNote();
}
async function refresh(){
 if(document.hidden&&data)return;
 loadNote();
 try{
   const r=await fetch(endpoint,{credentials:"omit",redirect:"error",signal:AbortSignal.timeout(15000)});
   if(!r.ok)throw Error();
   const incoming=await r.json();
   if(!Array.isArray(incoming.wakes)||!Array.isArray(incoming.social)||!Number.isSafeInteger(incoming.asOf))throw Error();
   // An older GitHub edge response must not roll back an open page.
   if(data&&incoming.asOf<data.asOf)return;
   data=incoming;
   // Only the first three commissioning receipts name the provider.
   for(const w of data.wakes)if(w.wake<=3&&!w.route)w.route="cloudflare";
   failed=false;
 }catch{
   failed=true;
   if(!data){root.innerHTML='<h1>Life <i>Observatory</i></h1><p>Readings unavailable. <button>Try again</button></p><span class="motto">freedom is the default</span><section class="state"><h2>Self-reported State</h2><article></article></section>';showNote();root.querySelector("button").onclick=refresh;return;}
 }
 const opened=[...document.querySelectorAll("details")].map(d=>d.open);
 render();document.querySelectorAll("details").forEach((el,i)=>el.open=!!opened[i]);
}
refresh();setInterval(refresh,300000);setInterval(age,30000);
document.addEventListener("visibilitychange",()=>{if(!document.hidden&&(!data||Date.now()-data.asOf>300000))refresh();});
