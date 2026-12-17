(function(){

const A=()=>window.App,V=()=>window.Views,E=s=>V().esc(s),today=()=>A().todayKey(),$=s=>document.querySelector(s);
const modes={simple:"极简",train:"训练",full:"全面"};
const mode=()=>Object.hasOwn(modes,A().S.settings.focusMode)?A().S.settings.focusMode:"full";
const btn=(act,label,on=false)=>`<button class="fd-btn ${on?"picked":""}" data-action="${E(act)}">${E(label)}</button>`;
const row=s=>`<div class="fd-row">${s}</div>`;
const sheet=(title,s)=>A().showSheet(`<div class="grab"></div><section class="fd"><div class="editor-heading"><h3>${E(title)}</h3><button class="editor-close" data-action="closeSheet" aria-label="关闭">×</button></div>${s}</section>`);
function valid(d){return /^\d{4}-\d\d-\d\d$/.test(d)&&Number.isFinite(Date.parse(d))&&new Date(d).toISOString().slice(0,10)===d&&d<=today()}
const log=d=>A().S.logs[d]||{},work=d=>log(d).workouts||[];
const dates=()=>Object.keys(A().S.logs).filter(d=>valid(d)&&V().hasDailyRecord(log(d))).sort();
function change(obj,k,v,save){
 const old=obj[k];obj[k]=v;
 if(save())return true;
 if(old===undefined)delete obj[k];else obj[k]=old;
 A().toast("保存失败，原记录已保留，请检查可用空间");return false;
}
const opts={original:"按原计划",light:"有点累",15:"15 分钟",20:"20 分钟",home:"在家练",rest:"今天休息"};
function variant(k,base){
 if(k==="rest")return {type:"rest",wd:base.wd,title:"今天休息"};
 if(!["light","15","20","home"].includes(k))return base;
 const home=k==="home"||base.type!=="strength";
 const from=home?["squat","kneel_pushup","glute_bridge","dead_bug"].map(ex=>({ex,sets:2,reps:8,rest:45})):base.exercises;
 let budget=["15","20"].includes(k)?Number(k)*60-300:Infinity;
 const exercises=[];
 for(const b of from){
   const sec=45+(b.rest??60);
   const sets=Math.min(Math.floor(budget/sec),k==="light"?Math.ceil(b.sets/2):Math.min(2,b.sets));
   if(sets>0){exercises.push({...b,sets});budget-=sets*sec}
 }
 if(!exercises.length)return base;
 return {wd:base.wd,type:"strength",focus:home?"full":base.focus,custom:true,title:opts[k]+" · "+(home?"徒手全身":base.title),exercises,time:base.time};
}
const current=()=>variant(log(today()).choice,A().dayPlan(A().weekdayIdx()));
function plan(){
 const base=A().dayPlan(A().weekdayIdx()), kind=log(today()).choice||"original";
 sheet("今天怎么练",`<p>只调整今天，保留每周课表。精简和居家方案请另留 5 分钟热身放松。</p>`+
 Object.entries(opts).map(([k,label])=>{
 const d=variant(k,base),est=V().dayEst(d,A().S.profile.weight);
 if(d===base&&k!=="original")return "";
 return row(btn("fdPlan|"+k,(k==="original"?label+" · ":"")+d.title+(est?`（约${est.min}分）`:""),k===kind));
 }).join("")+`<p>先看动作，再决定是否开始。休息不会生成运动记录。</p>`);
}
function preview(day){
 if(!day.exercises?.length)return "";
 return `<details class="fd"><summary>看看动作和上次重量</summary>${day.exercises.map(b=>{
 const key=b.ex||"custom:"+b.name.trim().normalize("NFKC").toLowerCase(),last=A().lastStrengthMove(key);
 const detail=last?.sets.map(s=>V().strengthSetText(s)).filter(Boolean).join("、");
 return `<div class="fd-line"><b>${E(b.name||window.findEx(b.ex)?.name||key)}</b> · ${b.sets} 组 × ${E(b.reps)}<p>${last?last.date+" · "+(detail||last.sets.length+" 组"):"暂无历史记录"}</p></div>`;
 }).join("")}<p>可参考上次记录，按今天的状态调整重量。</p></details>`;
}
function history(){
 const map=new Map();
 for(const date of dates())for(const w of work(date)){
 const session=new Map();
 for(const m of w.moves||[]){
 if(!m.sets?.length)continue;
 if(!map.has(m.key))map.set(m.key,{name:m.name,key:m.key,list:[]});
 if(!session.has(m.key))session.set(m.key,[]);
 session.get(m.key).push(...m.sets);
 }
 for(const [key,sets] of session){
 const kg=sets.map(s=>s.weight).filter(Number.isFinite);
 map.get(key).list.push({date,sets,top:kg.length?Math.max(...kg):null});
 }
 }
 return [...map.values()].sort((a,b)=>b.list.at(-1).date.localeCompare(a.list.at(-1).date));
}
function newBest(moves){
 const previous=history();
 for(const m of moves){
 const old=previous.find(x=>x.key===m.key)?.list.map(r=>r.top).filter(Number.isFinite);
 const kg=m.sets.map(s=>s.weight).filter(Number.isFinite);
 if(old?.length&&kg.length&&Math.max(...kg)>Math.max(...old))return " · "+m.name+" 新纪录 "+Math.max(...kg)+" kg";
 }
 return "";
}
function archive(index){
 const all=history(),entry=all[index];
 if(!entry)return sheet("动作档案",`<p>按最近训练排序。每次只取已完成组的最大重量，快记运动不会生成组数。</p>`+
 (all.length?all.map(({name,list},i)=>{
 const kg=list.map(s=>s.top).filter(Number.isFinite);
 return row(btn("fdMove|"+i,`${name} · ${list.length} 次${kg.length?" · 最高 "+Math.max(...kg)+" kg":""} ›`));
 }).join(""):"<p>下次在训练里勾选完成组，保存后就能在这里看到历史。</p>"));
 const list=entry.list,kg=list.map(s=>s.top).filter(Number.isFinite);
 const points=kg.slice(-30),max=Math.max(1,...points);
 const coords=points.map((v,i)=>[8+284*i/Math.max(1,points.length-1),82-v/max*70]);
 const fmt=n=>Number.isFinite(n)?n+" kg":"未填";
 sheet(entry.name,row(btn("fdMove","‹ 全部动作"))+`<h3>共 ${list.length} 次 · ${list.reduce((n,r)=>n+r.sets.length,0)} 组</h3>
 <p>首次 ${fmt(list[0].top)}　最近 ${fmt(list.at(-1).top)}　最高 ${fmt(kg.length?Math.max(...kg):null)}</p>
 ${points.length>1?`<svg viewBox="0 0 300 94" role="img" aria-label="每次最大重量变化，单位千克"><polyline points="${coords.join(" ")}" fill="none" stroke="var(--orange)" stroke-width="3"/>${coords.map(([x,y])=>`<circle cx="${x}" cy="${y}" r="3" fill="var(--orange)"/>`).join("")}</svg><p>最近 ${points.length} 次有重量的训练 · 从左到右</p>`:"<p>记下两次重量即可查看曲线。</p>"}
 ${list.slice().reverse().map(r=>`<div class="fd-line"><b>${r.date}</b> · ${r.sets.length} 组<p>${r.sets.map(s=>V().strengthSetText(s)||"已完成").join("　/　")}</p></div>`).join("")}`);
}


const choices={activity:["练了","散步","休息"],meal:["很满意","还可以","不太满意"],mood:["😊 精神好","🙂 平常","😴 有点累","🌧 低落"]};
function journal(date){
 const j=log(date).journal||{};
 sheet(date+" · 随手记",`<p>${E(work(date).map(w=>w.name+" "+w.min+"分钟").join("、")||"只选想记的，不估算时长或热量。")}</p>`+
 Object.entries(choices).map(([k,opts],i)=>`<fieldset><legend>${["活动","吃得怎么样","身体和心情"][i]}</legend>${opts.map(v=>`<label><input type="checkbox" name="fd-${k}" value="${v}" ${j[k]===v?"checked":""} onchange="Growth.pick(this)"><span>${v}</span></label>`).join("")}</fieldset>`).join("")+
 `<textarea id="fd-note" rows="3" maxlength="600" placeholder="今天想留下什么？">${E(j.note)}</textarea>
 <p>仅保存在本机浏览器，备份包含日记和照片。照片按日期关联，同时显示在身材相册。</p>`+
 row(btn("fdSave|"+date,"保存日记",true)+btn("fdWithPhoto|"+date,"保存并加照片"))+
 (log(date).journal?row(btn("fdRemove|"+date,"删除这篇日记")):""));
}
function pick(el){for(const other of document.querySelectorAll(`input[name="${el.name}"]`))if(other!==el)other.checked=false}
function digest(date){
 const j=log(date).journal;
 return j?`<div class="fd-line"><b>${E([j.activity,j.meal,j.mood].filter(Boolean).join(" · "))}</b><div style="white-space:pre-wrap;overflow-wrap:anywhere">${E(j.note)}</div></div>`:"";
}
function month(key=today().slice(0,7)){
 const ds=dates().filter(d=>d.startsWith(key)),sessions=ds.flatMap(work);
 const groups=new Map();
 for(const w of sessions)for(const m of w.moves||[]){
 const group=window.findEx(m.key)?.group||"其他";
 groups.set(group,(groups.get(group)||0)+m.sets.length);
 }
 const shift=n=>{const d=new Date(key+"-01T00:00Z");d.setUTCMonth(d.getUTCMonth()+n);return d.toISOString().slice(0,7)};
 sheet("成长月报",row(btn("fdMonth|"+shift(-1),"‹ 上月")+`<b>${key}</b>`+(key<today().slice(0,7)?btn("fdMonth|"+shift(1),"下月 ›"):""))+
 `<div class="fd-banner"><b>${sessions.length} 次运动　${Math.round(sessions.reduce((s,w)=>s+w.min,0))} 分钟</b><p>${ds.length} 天留下记录 · ${ds.filter(d=>log(d).journal).length} 篇日记</p></div>`+
 [...groups].sort((a,b)=>b[1]-a[1]).map(([g,n])=>`<div class="fd-line">${E(g)} · ${n} 组<progress value="${n}" max="${Math.max(...groups.values())}"></progress></div>`).join("")+
 row(btn("fdMove","动作档案")+btn("fdDiary|"+today(),"写日记",true))+
 (ds.length?ds.slice().reverse().map(d=>`<article class="fd-line"><b>${d}</b> ${E(work(d).map(w=>w.name+" "+w.min+"分").join("、"))}${digest(d)}
 ${row(btn("fdDiary|"+d,log(d).journal?"编辑":"补日记")+btn("fdDetail|"+d,"详情")+(log(d).photos?btn("fdPics|"+d,"查看照片 "+log(d).photos):""))}</article>`).join(""):"<p>这个月还没有记录。</p>"));
}
const gear=["🌱 初见","🏀 运动场","🏋️ 健身房","🎽 训练服","🎉 派对","👑 冠军"],unlock=[0,1,3,7,14,30];
function pet(expanded=false){
 const ds=dates().filter(d=>work(d).length||log(d).journal||log(d).choice==="rest"),n=ds.length;
 const idx=Number(A().S.settings.gear)||0,which=n>=unlock[idx]?idx:0;
 const msg=work(today()).length?"今天的努力，收好啦":log(today()).choice==="rest"?"好好休息，明天再见":n?"又见面啦，今天想怎么过？":"从一次小小的记录开始";
 const face=`<div class="fd-face g${which}">${V().mascotSVG("sponge",expanded?"closet":"mini")}<i>${gear[which].split(" ")[0]}</i></div>`;
 const card=`<div class="fd-buddy">${face}<div><b>${msg}</b><p>黄小方 · 陪伴 ${n} 天　${expanded?"":"换装 ›"}</p></div></div>`;
 if(!expanded)return `<button class="fd-pet" data-action="fdPet">${card}</button>`;
 sheet("黄小方的小屋",card+`<p>运动、日记或选择休息，每天累计一次。中断不会清零，删除记录会重新计算。</p>`+row(gear.map((g,i)=>n>=unlock[i]?btn("fdGear|"+i,g,i===which):`<span>${g} · ${unlock[i]} 天</span>`).join(""))+row(btn("fdAwards","成就墙")));
}
function home(){
 const simple=mode()==="simple";
 return `<div class="fd">${row(btn("fdDiary",log(today()).journal?"已记 · 编辑":"随手记",true)+btn("fdMonth","成长月报")+(simple?"":btn("fdMove","动作档案")))}
 ${simple?"":pet()}</div>`;
}
function favorites(){
 const list=A().S.combos||[];
 return list.length?`<div class="card fd"><b>我的常吃组合</b>${list.map((x,i)=>row(btn("fdCombo|"+i,x.meal+" · "+x.items.map(it=>it.name).join("＋"))+btn("fdDrop|"+i,"移除"))).join("")}</div>`:"";
}


// Only daily totals and per-source step counts survive the preview.
function parseHealth(chunk,data){
 for(const [s] of chunk.matchAll(/<(?:Record|ActivitySummary)\s[^>]*>/g)){
 const attr=k=>s.match(new RegExp("\\s"+k+'="([^"]*)"'))?.[1];
 if(s.startsWith("<ActivitySummary")){
 const d=attr("dateComponents");
 if(!valid(d))continue;
 const mins=Number(attr("appleExerciseTime")),kcal=Number(attr("activeEnergyBurned"));
 const entry=data.rings[d]={};
 if(Number.isFinite(mins)&&mins>=0)entry.min=Math.round(mins);
 if(attr("activeEnergyBurnedUnit")==="kcal"&&Number.isFinite(kcal)&&kcal>=0)entry.kcal=Math.round(kcal);
 if(!Object.keys(entry).length)delete data.rings[d];
 }else if(s.includes('type="HKQuantityTypeIdentifierStepCount"')){
 const d=attr("startDate")?.slice(0,10),n=Number(attr("value")),src=attr("sourceName")||"未注明来源";
 if(!valid(d)||!Number.isFinite(n)||n<0)continue;
 if(!data.steps.has(src))data.steps.set(src,{});
 const days=data.steps.get(src);days[d]=(days[d]||0)+Math.round(n);
 }
 }
}
let pending;
async function readHealth(input){
 const file=input.files[0];if(!file)return;
 const status=$("#fd-status");pending=null;
 try{
 const reader=file.stream().pipeThrough(new TextDecoderStream()).getReader();
 let tail="",bytes=0;const data={rings:{},steps:new Map()};
 while(true){
 const {done,value}=await reader.read();if(done)break;
 if(status!==$("#fd-status")||$("#sheetwrap").classList.contains("hidden")){await reader.cancel();return}
 bytes+=value.length;status.textContent=`正在本机读取 · ${Math.ceil(bytes/1048576)} MB`;
 const str=tail+value,cut=str.lastIndexOf(">")+1;
 parseHealth(str.slice(0,cut),data);tail=str.slice(cut);
 if(tail.length>1048576)throw Error();
 }
 const sources=[...data.steps.keys()];
 if(!sources.length&&!Object.keys(data.rings).length)throw Error();
 pending=data;
 sheet("确认导入",`<p>${Object.keys(data.rings).length} 天活动摘要。步数只选一个来源，避免手机和手表相加。原始记录合计可能与健康 App 不同。</p>`+
 sources.map((src,i)=>row(btn("fdImport|"+i,src+" · "+Object.keys(data.steps.get(src)).length+" 天步数＋摘要"))).join("")+
 (Object.keys(data.rings).length?row(btn("fdImport|-1","仅导入活动摘要")):"")+`<p>将替换之前导入的数据，不影响手动记录。关闭即取消。</p>`);
 }catch{status.textContent="未读取到有效数据，请用支持流式读取的浏览器，选择解压后的健康导出 XML。"}
 input.value="";
}
function health(){
 pending=null;
 const h=A().S.appleDays||{};
 sheet("苹果健康 · 手动导入",`<p>在 iPhone「健康」中点头像，导出所有健康数据。在「文件」中解压，选择主 XML 文件。</p>
 <p>只在本机读取。步数按来源汇总，锻炼分钟和活动千卡取自活动摘要。导入结果会进入本机备份，单独展示，不叠加训练。</p>
 <input type="file" accept=".xml,text/xml,application/xml" onchange="Growth.readHealth(this)"><p id="fd-status" role="status"></p>`+
 (Object.keys(h).length?row(btn("fdClear","清除导入数据")):"")+
 Object.keys(h).filter(valid).sort().reverse().map(d=>`<div class="fd-line">${d} · ${E([h[d].steps!=null?h[d].steps+" 步":"",h[d].min!=null?h[d].min+" 分钟":"",h[d].kcal!=null?h[d].kcal+" kcal":""].filter(Boolean).join(" · "))}</div>`).join(""));
}
function handle(act,arg,save,dispatch){
 const a=A(),s=a.S,d=arg||today(),list=s.combos||[];
 const done=()=>{a.closeSheet();a.render()};
 const setLog=patch=>valid(d)&&change(s.logs,d,{...log(d),...patch},save);
 switch(act){
 case "fdMode":return sheet("我的首页",["只记运动和日记","看动作、重量和计划","同时查看饮食、饮水和身体数据"].map((line,i)=>{
 const k=Object.keys(modes)[i];return row(btn("fdSelect|"+k,modes[k]+" · "+line,mode()===k))}).join("")+"<p>极简和训练模式隐藏饮食标签、饮食与饮水提醒。切换模式不删除数据。</p>");
 case "fdSelect":if(Object.hasOwn(modes,arg)&&change(s.settings,"focusMode",arg,save))done();break;
 case "fdAdjust":return plan();
 case "fdPlan":if(Object.hasOwn(opts,arg)&&change(s.logs,today(),{...log(today()),choice:arg},save))done();break;
 case "fdStart":if(arg!==today())return done();a.startPlanDay(a.weekdayIdx(),current());break;
 case "fdExercise":{
 const i=history().findIndex(x=>x.key===arg);
 if(i<0)return sheet(window.findEx(arg)?.name||"动作档案","<p>还没有这个动作的完成组。训练时记下重量和次数，保存后就能回看。</p>"+row(btn("fdMove","其他动作")));
 return archive(i);
 }
 case "fdMove":return archive(arg);
 case "fdMonth":return month(arg);
 case "fdDetail":return dispatch("calDay",{dataset:{date:d}});
 case "fdPics":return sheet(d+" · 照片",(a.photoCache||[]).filter(p=>p.date===d&&/^data:image\/(jpeg|png|webp);base64,/.test(p.data)).map(p=>`<img loading="lazy" style="width:100%;border-radius:16px" src="${E(p.data)}" alt="当日照片">`).join("")||"<p>本机未找到照片，请稍后重新打开。</p>");
 case "fdDiary":if(valid(d))journal(d);break;
 case "fdRemove":if(confirm("删除这篇日记？照片和运动记录将保留。")&&setLog({journal:null}))done();break;
 case "fdSave":case "fdWithPhoto":{
 const j={note:$("#fd-note").value.trim()};
 for(const key in choices)j[key]=$(`input[name="fd-${key}"]:checked`)?.value||"";
 if(Object.values(j).some(Boolean)){if(!setLog({journal:j}))return;done();a.toast("日记已保存")}
 else if(act==="fdSave")return a.toast("选一项或写一句就好");
 if(act==="fdWithPhoto"){a.showSheet(V().sheetPhotoTake());$("#ph-date").value=d}
 break;
 }
 case "fdAwards":a.closeSheet();a.navigate("achievements");break;
 case "fdPet":return pet(true);
 case "fdGear":{
 const n=dates().filter(x=>work(x).length||log(x).journal||log(x).choice==="rest").length;
 if(n>=unlock[arg]&&change(s.settings,"gear",+arg,save)){a.render();pet(true)}break;
 }
 case "fdStar":{
 const items=(log(today()).diet||[]).filter(x=>x.meal===arg);
 if(!items.length)return;
 const hash=xs=>JSON.stringify(xs.map(x=>[x.name,x.g]));
 if(list.some(x=>x.meal===arg&&hash(x.items)===hash(items)))return a.toast("已经收藏过了");
 if(change(s,"combos",[...list,{meal:arg,items}],save)){done();a.toast("已收藏到常吃组合")}break;
 }
 case "fdDrop":if(change(s,"combos",list.filter((_,i)=>i!==+arg),save))done();break;
 case "fdCombo":if(list[arg])dispatch("foodReuseMeal",{dataset:{meal:list[arg].meal,combo:arg}});break;
 case "fdHealth":return health();
 case "fdClear":if(confirm("仅清除导入的苹果健康数据？")&&change(s,"appleDays",{},save))health();break;
 case "fdImport":{
 if(!pending)return;
 const days=JSON.parse(JSON.stringify(pending.rings));
 const src=[...pending.steps.values()][arg]||{};
 for(const [date,steps] of Object.entries(src))days[date]={...days[date],steps};
 if(change(s,"appleDays",days,save))health();break;
 }
 }
}
window.Growth={newBest,mode,modes,home,current,preview,handle,pick,digest,history,variant,favorites,parseHealth,readHealth,clear:()=>{pending=null}};

})();
