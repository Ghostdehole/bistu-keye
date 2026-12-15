"use strict";
(()=>{
const $=s=>document.querySelector(s);
const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const icons={
 calendar:"M7 3v4m10-4v4M3 10h18M5 5h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2ZM8 14h1m3 0h1m3 0h1m-9 3h1m3 0h1",
 grades:"M3 20h18M6 16V9m6 7V4m6 12v-5",
 exams:"M9 5H5v16h14V5h-4M9 3h6v4H9ZM8 12h8m-8 4h5",
 plan:"M3 4q4-1 9 2 5-3 9-2v15q-5-1-9 2-4-3-9-2ZM12 6v15",
 progress:"M12 3a9 9 0 1 0 9 9h-9ZM16 3.8A9 9 0 0 1 20.2 8H16Z",
 courses:"m2 6 10-4 10 4-10 4ZM2 12l10 4 10-4M2 18l10 4 10-4",
 campus:"M3 21h18M5 21V6l7-3 7 3v15m-9 0v-5h4v5M9 9h1m4 0h1m-6 3h1m4 0h1",
 plans:"M3 6h6l2 2h10v12H3Zm1 0V4h7l2 2h7v2",
 grid:"M3 3h7v7H3Zm11 0h7v7h-7ZM3 14h7v7H3Zm11 0h7v7h-7Z",
 list:"M8 5h13M8 12h13M8 19h13M3 5h.5M3 12h.5M3 19h.5",
 search:"M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 1 1 15 0ZM16 16l5 5",
 up:"M4 15v5h16v-5M12 3v13M7 8l5-5 5 5",down:"M4 15v5h16v-5M12 3v12M7 10l5 5 5-5",
 left:"m15 6-6 6 6 6",right:"m9 6 6 6-6 6",close:"M6 6l12 12M6 18 18 6",
 pin:"M20 10q0 5-8 12-8-7-8-12a8 8 0 1 1 16 0ZM15 10a3 3 0 1 1-6 0 3 3 0 1 1 6 0Z",
 help:"M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0ZM9 9a3 3 0 1 1 4 3c-1 .4-1 1-1 2m0 3h.01",
 shield:"m12 2 8 3v6q0 7-8 11-8-4-8-11V5Zm-4 9 3 3 5-5",
 link:"M13 4h7v7m0-7L10 14M9 5H4v15h15v-5",menu:"M3 5h18M3 12h18M3 19h18",
 box:"m3 7 9-4 9 4v11l-9 4-9-4Zm0 0 9 4 9-4m-9 4v11",clock:"M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0ZM12 6v6l4 2"
};
const icon=k=>`<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${icons[k]}"/></svg>`;
const samples=exampleDatasets(), ref=new Map(samples.map(x=>[x.id,x]));
const defs=[
 ["schedule","我的课表","calendar","选课与评价 › 我的课表 · 选择学期课表的纵向布局"],
 ["grades","我的成绩","grades","考试与成绩 › 我的成绩 · 先选学期，再读取当前列表"],
 ["exams","我的考试","exams","考试与成绩 › 我的考试 · 扩展仅识别未安排考试卡片。已排场次可用表格导入"],
 ["progress","学业进度","progress","学业完成 › 主修专业学业情况 · 显示汇总与分类学分，不能直接相加"],
 ["plan","培养方案","plan","培养方案 › 主修专业培养方案 › 详情 · 展开需要的方案节点"],
 ["courses","课程查询","courses","选课与评价 › 课程查询 · 切换到列表视图"],
 ["campus","全校课表","campus","选课与评价 › 全校课表查询 · 手动选择条件，仅适配与个人课表相同的七列网格"],
 ["plans","全校方案","plans","意向专业 › 全校方案查询 · 采用卡片或列表视图"],
 ["directory","教务目录","grid",""]
];
const def=id=>defs.find(d=>d[0]===id);
const labels={schedule:"我的课表",grades:"我的成绩",exams:"我的考试",progress:"主修专业学业情况",plan:"主修专业培养方案",courses:"课程查询",campus:"全校课表查询",plans:"全校方案查询"};
const ext=location.protocol==="chrome-extension:"&&!!globalThis.chrome?.scripting;
const binding=ext && location.hash.match(/^#(?:auto|tab)-(\d+)(?:\/([a-z0-9-]+))?$/i);
const tabId=Number(binding?.[1]||0),sourceDoc=binding?.[2]||"";
const sourceTarget=()=>sourceDoc?{tabId,documentIds:[sourceDoc]}:{tabId};
const cache="ke-ye.offline.v1";
let demo=!ext, sets=new Map(demo?ref:[]), remembered=false, filter="", week=15, term="", order="", asc=true, view="week", page=0, current="schedule", rows=[], timer, pending=[], blankStart=false;
const pack=(data=sets)=>JSON.stringify({format:"bistu-local-v1",datasets:[...data.values()]});
const known=ds=>{if(!ds.length||ds.some(d=>!ref.has(d.id)))throw Error("请使用包含助手支持的八类数据的 JSON 文件。");return ds};
try{
 const backup=!tabId&&localStorage.getItem(cache);
 if(backup){sets=new Map(known(LocalData.parseJSON(backup)).map(d=>[d.id,d]));remembered=true;demo=false;current=sets.keys().next().value}
}catch{blankStart=true}
const get=()=>sets.get(current);
const schedule=()=>["schedule","campus"].includes(current);
const fmt=t=>new Date(t).toLocaleString("zh-CN",{month:"numeric",day:"numeric",hour:"2-digit",minute:"2-digit",hour12:false});
const fold=t=>String(t??"").toLowerCase().normalize("NFKC");
const normDay=t=>{
 const day=String(t??"").trim().replace(/^(星期|周|礼拜)/,"").replace("天","日");
 return /^[1-7]$/.test(day)?Number(day)-1:day.length===1?"一二三四五六日".indexOf(day):-1;
};
const selected=(v,x)=>v===x?"selected":"";
const option=(v,t,x)=>`<option value="${esc(v)}" ${selected(v,x)}>${esc(t)}</option>`;
function toast(t){clearTimeout(timer);$("#toast").textContent=t;timer=setTimeout(()=>$("#toast").textContent="",4200)}
function alertUser(e){if($("#dialog").open)$("#notice").textContent=e.message||String(e);else toast(e.message||String(e))}
function modal(title,html){
 $("#notice").textContent="";$("#dialog-title").textContent=title;$("#modal").innerHTML=html;
 if(!$("#dialog").open)$("#dialog").showModal();
 $("#dialog").scrollTop=0;
}
const close=()=>$("#dialog").close();
function writeCache(){
 if(!remembered)return;
 try{localStorage.setItem(cache,pack())}
 catch{remembered=false;try{localStorage.removeItem(cache)}catch{}toast("浏览器无法保存，请立即导出 JSON 备份。")}
}
function openView(id){
 current=id;filter="";$("#q").value="";order="";asc=true;page=0;term="";
 const ds=get();
 view=schedule()&&ds&&["星期","开始节","课程名"].every(c=>ds.columns.includes(c))?"week":"list";
 week=demo?15:0;
 if(schedule()&&ds&&ds.columns.includes("学期")) term=String(ds.rows.find(r=>r.学期)?.学期??"");
 document.body.classList.remove("open");render();window.scrollTo(0,0);
}
function nav(){
 $("#nav").innerHTML=defs.map(([id,label,s],i)=>`${{0:"<h3>我的学习</h3>",5:"<h3>课程与方案</h3>",8:"<h3>工具</h3>"}[i]||""}<button class="${id===current?"active":""}" data-act="nav" data-id="${id}" ${id===current?'aria-current="page"':""}>${icon(s)}${label}</button>`).join("");
 $("#sidefoot").innerHTML=`<a href="https://jwxt.bistu.edu.cn/" target="_blank" rel="noreferrer noopener">${icon("campus")}学校教务系统${icon("link")}</a><button data-act="manage">${icon("box")}数据管理</button><button data-act="help">${icon("help")}使用说明</button>`;
 $("#state").textContent=demo?"示例数据":remembered?"已保存在本机":"仅本次使用";
 $("#state").className=demo?"demo":"";
 $("#read").hidden=!tabId;
 if(tabId)$("#sidefoot").querySelector("a").outerHTML='<button data-act="return">'+icon("link")+'返回原教务页</button>';
 $("#import").className=tabId?"":"primary";
 $("#export").disabled=!sets.size;
}
const dayNames=[..."一二三四五六日"];
const noResults=(title,description,act="reset",label="清除筛选")=>`<div class="panel empty">${icon("search")}<h3>${esc(title)}</h3><p>${esc(description)}</p><button data-act="${act}">${label}</button></div>`;
function render(){
 const ds=get(),grid=schedule(), catalog=current==="directory";
 nav();
 $("#heading").textContent=def(current)[1];document.title=def(current)[1]+" · 课页";
 $("#q").placeholder=catalog?"搜索 31 个教务入口":grid?"搜索课程、教师或教室":"搜索当前表中的所有列";
 $("#filters").innerHTML="";
 $("#footer").innerHTML=`<span class="pair">${icon("shield")}${demo?"当前为虚构示例，导入后自动移除":remembered?"已启用本机保存，建议定期备份":"关闭或刷新前请导出 JSON 备份"}</span>${ds&&!demo?`<span class="pair">${icon("clock")}记录于 ${fmt(ds.capturedAt)}</span>`:""}`;
 const area=$("#results"),meta=$("#meta");
 if(catalog){
  meta.textContent="学生组 · 9 个一级菜单，31 个二级入口";
  const groups=schoolMenus.map(([top,subs])=>{
    const items=subs.filter(s=>fold(top+s).includes(filter));
    if(!items.length)return "";
    return `<article class="panel"><h3>${top}</h3>${items.map(s=>{
      const id=Object.keys(labels).find(id=>labels[id]===s);
      return `<div class="line"><span>${s}</span>${id?`<button data-act="nav" data-id="${id}">本地查看 ${icon("right")}</button>`:"<small>原站办理</small>"}</div>`
    }).join("")}</article>`
  }).join("");
  area.innerHTML=groups?`<div class="catalog">${groups}</div><p class="note">本地查看仅使用已导入的数据。其他功能请从左下角进入学校教务系统，在对应菜单办理。</p>`:noResults("未找到入口","可搜索「考试」「成绩」或「培养方案」。");
  return;
 }
 if(!ds){
  meta.textContent="还没有导入此类数据";
  area.innerHTML=syncing?'<div class="panel empty"><h3>正在整理个人查询页</h3><p>完成后会自动显示结果，无需逐页导入。</p></div>':noResults("添加"+def(current)[1],def(current)[3],tabId?"read":"import",tabId?"读取当前页":"导入数据");return;
 }
 const termKey=["学期","获得学年学期","学年学期","选课学年学期"].find(k=>ds.columns.includes(k));
 const terms=termKey?[...new Set(ds.rows.map(r=>String(r[termKey]??"")).filter(Boolean))]:[];
 const termFilter=terms.length>1?`<select id="term" aria-label="筛选学期">${option("","全部学期",term)}${terms.map(t=>option(t,t,term)).join("")}</select>`:"";
 const canWeek=grid&&["星期","开始节","课程名"].every(k=>ds.columns.includes(k));
 const maxWeek=Math.min(53,Math.max(22,...ds.rows.map(r=>Math.max(0,...(String(r.周次??"").match(/\d{1,3}/g)||[]).slice(0,100).map(Number)))));
 if(week>maxWeek)week=0;
 $("#filters").innerHTML=termFilter+(canWeek?`<div class="step"><button data-act="prevWeek" aria-label="上一周" ${week===0?"disabled":""}>${icon("left")}</button><select id="week" aria-label="选择周次">${option(0,"全部周次",week)}${Array.from({length:maxWeek},(_,i)=>option(i+1,"第 "+(i+1)+" 周",week)).join("")}</select><button data-act="nextWeek" aria-label="下一周" ${week===maxWeek?"disabled":""}>${icon("right")}</button></div><div class="seg"><button data-act="week" class="${view==="week"?"active":""}">${icon("grid")}周视图</button><button data-act="list" class="${view==="list"?"active":""}">${icon("list")}列表</button></div>`:"");
 rows=ds.rows.filter(row=>(!term||String(row[termKey])===term)&&(!canWeek||!week||LocalData.matchWeek(row.周次,week)!==false)&&(!filter||ds.columns.some(c=>fold(row[c]).includes(filter))));
 if(order){
   const comp=new Intl.Collator("zh-CN",{numeric:true});
   rows.sort((a,b)=>{
     const x=String(a[order]??"").trim(),y=String(b[order]??"").trim();
     if(!x||!y)return Number(!x)-Number(!y);
     return (asc?1:-1)*(Number.isFinite(+x)&&Number.isFinite(+y)?+x-+y:comp.compare(x,y));
   });
 }
 const currentTerm=term||(terms.length===1?terms[0]:"");
 const count=grid?`<b>${rows.length}</b> 条安排 · <b>${new Set(rows.map(r=>r.课程号||r.课程名).filter(Boolean)).size}</b> 门课`:`共 <b>${rows.length}</b> 条记录`;
 meta.innerHTML=(currentTerm?esc(currentTerm)+"　·　":"")+count+(filter?"　·　已筛选":"");
 if(!rows.length){area.innerHTML=noResults("没有匹配的记录","换一个关键词、学期或周次试试。");return}
 area.innerHTML=canWeek&&view==="week"?weekGrid(ds):table(ds);
 if(ds.note&&(!demo||current==="exams")) area.insertAdjacentHTML("beforeend",`<div class="note">${esc(ds.note)}</div>`);
 if(grid&&week&&rows.some(r=>LocalData.matchWeek(r.周次,week)===null))area.insertAdjacentHTML("beforeend",'<div class="note hot">部分记录的周次不明确，已保留并标记，请对照原页核实。</div>');
}
function weekGrid(ds){
 const slots=new Map(), colors=new Map();let missing=0;
 for(const r of ds.rows){const k=r.课程号||r.课程名;if(!colors.has(k))colors.set(k,colors.size%6)}
 rows.forEach((r,i)=>{
  const index=normDay(r.星期),start=Number(r.开始节);
  if(index<0||index>6||!Number.isInteger(start)||start<1||start>30){missing++;return}
  if(!slots.has(start))slots.set(start,Array.from({length:7},()=>[]));
  slots.get(start)[index].push(i);
 });
 if(!slots.size||rows.length>120)return '<p class="note hot">本组数据不适合周视图，已按列表显示。可以缩小筛选范围后再查看。</p>'+table(ds);
 let html='<div class="panel scroller"><div class="week"><div class="day">节次</div>'+dayNames.map((n,i)=>`<div class="day ${i>4?"weekend":""}">周${n}<small>${["MON","TUE","WED","THU","FRI","SAT","SUN"][i]}</small></div>`).join("");
 for(const [start,cells] of [...slots.entries()].sort((a,b)=>a[0]-b[0])){
  const ends=new Set(cells.flat().map(i=>Number(rows[i].结束节)||start));
  const end=[...ends][0];
  const range=ends.size===1&&end>start?start+"–"+end:String(start);
  html+=`<div class="period">${range}<small>${ends.size>1?"开始节":"节"}</small></div>`;
  html+=cells.map((indexes,n)=>`<div class="cell ${n>4?"weekend":""}">${indexes.map(i=>{
    const r=rows[i],unknown=LocalData.matchWeek(r.周次,week||1)===null;
    return `<button class="lesson c${colors.get(r.课程号||r.课程名)}" data-act="detail" data-index="${i}"><span class="bar"></span><b>${esc(r.课程名||"未命名课程")}</b>${r.教室?`<span class="pair">${icon("pin")}${esc(r.教室)}</span>`:""}<small>${esc(r.教师)}</small>${!week||unknown||ends.size>1?`<small class="sub">${ends.size>1?start+"–"+esc(r.结束节)+" 节 · ":""}${unknown?"周次待核实":esc(r.周次)}</small>`:""}</button>`
   }).join("")}</div>`).join("");
 }
 return html+"</div></div>"+(missing?`<p class="note hot">另有 ${missing} 条记录缺少有效星期或节次，请切换到列表查看。</p>`:"");
}
function table(ds){
 const cols=[...ds.columns];
 const pct=current==="progress"&&cols.includes("要求学分")&&cols.includes("已修学分");
 const limit=50;
 const maxPage=Math.max(0,Math.ceil(rows.length/limit)-1);
 page=Math.min(page,maxPage);
 const values=rows.slice(page*limit,page*limit+limit);
 const head=cols.map((key,j)=>`<th><button data-act="sort" data-index="${j}">${esc(key)} ${key===order?(asc?"↑":"↓"):"↕"}</button></th>`).join("");
 const body=values.map((row,i)=>{
   const ratio=Number(row.要求学分)>0&&row.已修学分!=null&&String(row.已修学分).trim()!==""?Math.round(Number(row.已修学分)*100/Number(row.要求学分)):NaN;
   return `<tr tabindex="0" data-act="detail" data-index="${page*limit+i}">${cols.map(c=>`<td class="${c==="总成绩"?"score":""}">${row[c]==null||row[c]===""?"—":esc(row[c])}</td>`).join("")}${pct?`<td>${Number.isFinite(ratio)?`<progress max="100" value="${Math.max(0,Math.min(100,ratio))}"></progress>${ratio}%`:"—"}</td>`:""}</tr>`
 }).join("");
 return `<div class="panel"><div class="scroller"><table><thead><tr>${head}${pct?"<th>完成比例</th>":""}</tr></thead><tbody>${body}</tbody></table></div>${maxPage?`<div class="pager"><button data-act="back" ${page?"":"disabled"}>上一页</button>${page+1} / ${maxPage+1}<button data-act="more" ${page>=maxPage?"disabled":""}>下一页</button></div>`:""}</div>`;
}

function details(i){
 const row=rows[i],ds=get();if(!row||!ds)return;
 modal(String(row.课程名||row.方案节点||row.类别||ds.label).slice(0,70),`<dl>${ds.columns.map(k=>`<div><dt>${esc(k)}</dt><dd>${row[k]===null||row[k]===""?"—":esc(row[k])}</dd></div>`).join("")}</dl>${ds.note?`<div class="note">${esc(ds.note)}</div>`:""}`);
}
function templateData(id){
 const ds=ref.get(id);
 if(id!=="exams")return ds;
 return {...ds,columns:[...ds.columns,"考试日期","考试时间","考试地点","座位号"]};
}
function template(){
 const id=$("#kind").value,ds=templateData(id);
 $("#format").textContent=ds.columns.join("　");
 $("#paste").placeholder=ds.columns.join("\t")+"\n"+ds.columns.map(k=>ds.rows[0][k]).join("\t");
}
function importDialog(){
 modal("导入数据",`<p>选择本地文件，或从 Excel 复制含表头的表格。文件只在浏览器内处理。</p>
 <label for="kind">表格类别（JSON 文件自动识别）</label><select id="kind">${defs.slice(0,8).map(([id,n])=>option(id,n,current)).join("")}</select>
 <label for="file">选择文件 · UTF-8 格式</label><input type="file" id="file" accept=".json,.csv,.tsv,.txt">
 <label for="paste">或粘贴表格 / JSON</label><textarea id="paste" rows="4" spellcheck="false"></textarea>
 <details><summary>查看建议表头</summary><div class="box" id="format"></div><p class="note">课表按每条上课安排一行填写。周视图需有「星期」「开始节」「课程名」，星期示例为星期一。含逗号的 CSV 单元格应加双引号。</p></details>
 <div class="tray"><button data-act="template">下载 CSV 模板</button><button data-act="preview" class="primary">预览导入</button></div>`);
 template();
}
async function parseInput(){
 const file=$("#file").files[0],kind=$("#kind").value, pasted=$("#paste").value;
 if(file&&pasted.trim())throw Error("请选择一种导入方式。");
 if(file&&file.size>36*1024*1024)throw Error("文件过大，请拆分后再导入。");
 let input=pasted;
 if(file){
  try{input=new TextDecoder("utf-8",{fatal:true}).decode(await file.arrayBuffer())}
  catch{throw Error("无法读取文本，请另存为 UTF-8 CSV。")}
 }
 if(!$("#dialog").open||!$("#file"))return;
 if(file?.name.toLowerCase().endsWith(".json")||input.trimStart().startsWith("{")){
   preview(known(LocalData.parseJSON(input)));return;
 }
 preview([LocalData.parseTable(input,kind,labels[kind])]);
}
function preview(ds){
 if(ds.some(d=>d.note?.startsWith("虚构示例"))){
   if(!demo&&sets.size)throw Error("此文件含虚构示例，不能与个人数据合并。请更换文件。");
   if(!ds.every(d=>d.note?.startsWith("虚构示例")))throw Error("请移除文件内的虚构示例后重试。");
   sets=new Map(ds.map(d=>[d.id,d]));demo=true;close();openView(ds[0].id);toast("已载入虚构示例");return;
 }
 pending=ds;
 const conflict=!demo&&ds.some(d=>sets.has(d.id));
 const first=ds[0],example=first.rows[0];
 const detail=example?first.columns.slice(0,6).map(k=>esc(k)+"　"+esc(String(example[k]??"").slice(0,100))).join("<br>"):"空表";
 modal("核对导入内容",`<p>${ds.map(d=>esc(labels[d.id])+" · "+d.rows.length+" 条").join("<br>")}</p><div class="box">${detail}</div>
 ${demo?"<p>导入后会移除全部虚构示例。</p>":""}
 ${conflict?'<p>替换会更新同类数据，其他类别不受影响。合并适合追加另一页，只有完全相同的行会去重。</p>':""}
 ${remembered?'<p>已开启本机保存，本次导入也会保存。</p>':""}
 <div class="tray"><button data-act="close">取消</button>${conflict?'<button data-act="merge">合并去重</button>':""}<button class="primary" data-act="apply">${conflict?"替换同类数据":"确认导入"}</button></div>`);
}
function commit(merge){
 if(!pending.length)return;
 const next=new Map(demo?[]:sets);
 for(const d of pending)next.set(d.id,merge?LocalData.merge(next.get(d.id),d):d);
 const validated=known(LocalData.parseJSON(pack(next)));
 const target=pending[0].id;
 sets=new Map(validated.map(d=>[d.id,d]));demo=false;pending=[];
 close();openView(target);toast("导入完成，"+labels[target]+"共 "+get().rows.length+" 条");writeCache();
}
const schoolAccess={origins:["https://jwxt.bistu.edu.cn/*"]};
let syncing=null, automatic=false, previous=null;
function showSync(items){
 $("#syncList").innerHTML=items.map(t=>`<div class="phase ${esc(t.state)}"><b>${esc(def(t.id)[1])}</b><small>${esc(t.message)}</small></div>`).join("");
 if(syncing)$("#syncSummary").textContent="正在同步 · "+items.filter(t=>!["working","waiting"].includes(t.state)).length+" / "+items.length;
}
function syncCaption(title,text){
 $("#syncSummary").textContent=title;
 $("#syncCaption").textContent=text;
}
async function showPref(){
 automatic=await chrome.permissions.contains(schoolAccess);
 $("#autoPref").textContent=automatic?"首页自动同步 · 已开启":"设置首页自动同步";
}
async function settings(){
 await showPref();
 modal("首页自动同步",`<p>允许后，当你在前台打开教务系统并进入学生首页，课页会自动打开并依次查看课表、成绩、考试、学业进度和培养方案。</p>
 <div class="box">只对 https://jwxt.bistu.edu.cn 生效。登录和验证仍由你在学校页面完成。同步会切换教务菜单，不会提交表单。关闭后仍可点击扩展图标同步。</div>
 <p>同步结果默认仅保留在当前窗口。导出 JSON 可保存本次完整结果。请勿在共用电脑上开启。</p>
 <div class="tray"><button data-act="close">取消</button><button class="primary" data-act="permission">${automatic?"关闭并撤销授权":"授权并开启"}</button></div>`);
}
async function toggleHome(){
 if(automatic){
   if(syncing)syncing.abort();
   await chrome.permissions.remove(schoolAccess);
 }else if(!await chrome.permissions.request(schoolAccess)){
   throw Error("未获得网站授权，仍可点击扩展图标启动。");
 }
 const result=await chrome.runtime.sendMessage({type:"keye-reconcile"});
 await showPref();
 if(!result?.ok)throw Error(result?.error||"设置未生效，请重新尝试。");
 close();toast(automatic?"已开启。下次进入学生首页会自动同步。":"已关闭首页自动同步。");
}
function switchSnapshot(){
 if(syncing||!previous)return;
 const old=previous;
 previous=sets.size?{sets,remembered}:null;
 sets=old.sets;remembered=old.remembered;demo=false;
 close();openView(sets.keys().next().value);$("#syncList").replaceChildren();
 syncCaption("已切换数据","当前查看的是独立副本。重新同步可获取最新页面结果。");
}
async function synchronize(){
 if(!tabId||syncing||$("#dialog").open)return;
 const controller=new AbortController();
 syncing=controller;
 render();
 const button=$("#syncNow");
 button.textContent="停止同步";
 $("#import").disabled=$("#read").disabled=true;
 syncCaption("正在开始同步","请保持原教务标签页打开。同步期间请勿切换教务菜单。");
 $("#syncList").replaceChildren();
 try{
   const result=await KeyeSync.run({
     execute:async(func,args)=>{
       const [frame]=await chrome.scripting.executeScript({target:sourceTarget(),func,args});
       return frame?.result;
     },
     signal:controller.signal,read:readBistuView,merge:LocalData.merge,onChange:showSync
   });
   if(result.stopped||controller.signal.aborted){
     syncCaption("同步已停止", (result.stopped||"你已取消同步。")+" 本次未替换任何数据。");return;
   }
   if(!result.datasets.size){
     syncCaption("未获取到有效数据","当前数据保持不变。请确认原页面已登录，或尝试手动读取。");return;
   }
   const validated=known(LocalData.parseJSON(pack(result.datasets)));
   if(sets.size&&!demo)previous={sets,remembered};
   sets=new Map(validated.map(d=>[d.id,d]));
   remembered=false;demo=false;pending=[];
   openView(sets.has(current)?current:sets.keys().next().value);
   syncCaption("本次已获取 "+sets.size+" / "+result.items.length+" 类 · "+fmt(new Date()),
    "仅显示本次实际读到的数据。"+(previous?"上一份可在数据管理中切换。":"")+" 已排考试请回学校页面核实。");
 }catch{
   syncCaption("未能完成同步","请在教务标签页核对登录状态和当前页面，或使用表格导入。");
 }finally{
   syncing=null;button.textContent="重新同步";
   $("#import").disabled=$("#read").disabled=false;
   render();
 }
}
function initSync(){
 if(!ext)return;
 $("#autoTray").hidden=false;
 $("#syncNow").hidden=!tabId;
 if(!tabId)syncCaption("配置首页自动同步","也可以在学校学生首页点击扩展图标，直接启动本次同步。");
 showPref().catch(()=>{});
 chrome.permissions.onRemoved.addListener(change=>{
   if(change.origins?.some(origin=>schoolAccess.origins.includes(origin))){
     syncing?.abort();showPref().catch(()=>{});
   }
 });
 chrome.runtime.onMessage.addListener((msg,sender)=>{
   if(sender.id===chrome.runtime.id&&!sender.tab&&msg?.type==="keye-rerun"&&msg.tabId===tabId&&tabId&&msg.sourceDoc===sourceDoc){
     synchronize().catch(alertUser);
   }
 });
 if(tabId&&location.hash.startsWith("#auto-"))synchronize().catch(alertUser);
}
async function readPage(){
 if(!tabId||!ext)return;
 const btn=$("#read");btn.disabled=true;
 try{
   const [output]=await chrome.scripting.executeScript({target:sourceTarget(),func:readBistuView});
   const d=output?.result;
   if(!d||d.error){modal("尚未读取到数据",`<p>${esc(d?.error||"教务页暂不可用，请回原标签页确认登录状态。")}</p><div class="box">${esc(def(current)[3]||"请打开支持的查询页。")}</div><div class="tray"><button data-act="help">查看说明</button><button class="primary" data-act="return">回教务页</button></div>`);return}
   preview(known(LocalData.parseJSON(JSON.stringify({format:"bistu-local-v1",datasets:[d]}))));
 }catch{modal("教务页不可用","<p>请确认原标签页已登录，选择对应查询，再从该标签页点击扩展图标。如果页面布局不兼容，可改用表格导入。</p>")}
 finally{btn.disabled=false}
}
function download(text,file,mime){
 const link=document.createElement("a");
 const url=URL.createObjectURL(new Blob([text],{type:mime+";charset=utf-8"}));
 link.href=url;link.download=file;document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);
}
function exportDialog(){
 const ds=get();
 modal("导出数据",`<p>${demo?"当前为虚构示例。":""}导出文件包含明文数据，请妥善保管。</p>
 <button class="block" data-act="json">${icon("box")}<span>全部数据 · JSON<small>${sets.size} 个类别，保留原始列和值，可重新导入或供本机 API 使用。</small></span></button>
 ${ds&&rows.length?`<button class="block" data-act="csv">${icon("list")}<span>当前筛选结果 · CSV<small>${esc(labels[current])}，共 ${rows.length} 条，适合用 Excel 打开。</small></span></button>`:""}`);
}
function manage(){
 const n=[...sets.values()].reduce((acc,d)=>acc+d.rows.length,0);
 let onDisk=false;
 try{onDisk=!!localStorage.getItem(cache)}catch{}
 modal("数据管理",`<p>${demo?"正在浏览虚构示例。导入你自己的数据后，示例会自动移除。":remembered?"已保存在此浏览器中，关闭后仍可查看。":"数据只保留到本页刷新或关闭。你可以导出 JSON，或在个人电脑上启用本机保存。"}</p>
 <div class="box">${sets.size} 个类别 · ${n} 条记录<br>${[...sets.values()].map(d=>esc(labels[d.id])+" "+d.rows.length).join("　")}</div>
 ${previous?'<button class="block" data-act="previous">切换到上一次数据（本页内）</button>':""}
 ${onDisk&&!remembered?'<p class="note">此浏览器另存有一份本机数据。开启保存将替换它，清空数据将移除它。可在非教务标签页点击扩展查看已保存的数据。</p>':""}
 ${!demo&&sets.size?`<button class="block" data-act="remember">${icon("shield")}<span>${remembered?"关闭本机保存":"开启本机保存"}<small>${remembered?"移除浏览器内的副本，当前页仍保留数据。":"浏览器保存未加密，适用于个人电脑。建议另存备份。"}</small></span></button>`:""}
 <div class="tray">${!onDisk&&(!sets.size||demo)?"":'<button data-act="clear" class="danger">清空数据</button>'}${demo?'<button data-act="blank">退出示例</button>':!sets.size?'<button data-act="example">查看示例</button>':""}${sets.size?'<button data-act="export">导出</button>':""}<button class="primary" data-act="import">导入数据</button></div>`);
}
function help(){
 modal("使用课页",`<p>课页是非官方的本地工具。示例用于体验，成绩、考试时间和毕业结论请以学校最新通知为准。</p>
 <h3>如何获取自己的数据</h3>
 <ol><li>离线版可直接导入 CSV、TSV 或 JSON，也可粘贴含表头的表格。输入框内的文字仅为格式提示。</li>
 <li>在 Edge 或 Chrome 加载已解压的 extension 文件夹。登录教务系统，在学生首页点击扩展图标，即可依次同步五类个人数据。同步时保留原页面，避免切换菜单。</li>
 <li>扩展内可开启「首页自动同步」，下次进入学生首页时自动开始。全校和课程目录等需要指定条件的查询，先在原页选好条件，再回助手点「读取当前页」。</li></ol>
 <details open><summary>支持的页面</summary><div class="box">${defs.slice(0,8).map(d=>esc(d[3])).join("<br><br>")}</div></details>
 <p>本机保存默认关闭。离线文件和扩展不共享存储，可用 JSON 转移。浏览器清理、移动文件或更换浏览器可能使本机副本不可用。</p>
 <div class="tray"><button data-act="close">关闭</button><button class="primary" data-act="import">导入数据</button></div>`)
}
function manageRemember(){
 if(remembered){localStorage.removeItem(cache);remembered=false}
 else{try{localStorage.setItem(cache,pack());remembered=true}catch{throw Error("浏览器无法保存，建议改用 JSON 备份。")}}
 if(previous)previous.remembered=false;
 nav();render();manage();
}
async function act(button){
 const action=button.dataset.act,idx=Number(button.dataset.index);
 if($("#dialog").open)$("#notice").textContent="";
 if(syncing && ["read","import","manage","example","remember","previous","clear","blank","apply","merge"].includes(action)){
   throw Error("请等待同步结束，或先点击停止同步。");
 }
 switch(action){
  case "sync":if(syncing){syncing.abort();return}return synchronize();
  case "autoPref":return settings();
  case "permission":return toggleHome();
  case "previous":return switchSnapshot();
  case "nav":return openView(button.dataset.id);
  case "toggleNav":document.body.classList.toggle("open");return;
  case "close":return close();
  case "read":return readPage();
  case "return":try{await chrome.tabs.update(tabId,{active:true});close()}catch{throw Error("请重新在学校教务页点击扩展图标。")}return;
  case "help":return help();
  case "detail":return details(idx);
  case "export":return exportDialog();
  case "manage":return manage();
  case "remember":return manageRemember();
  case "clear":return modal("清空个人数据",'<p>将清空当前助手中的全部类别、上次结果和已保存的本机副本。已导出的文件与学校原始数据不受影响。请同时关闭其他打开的助手标签页。此操作无法撤销。</p><div class="tray"><button data-act="close">取消</button><button data-act="erase" class="danger">确认清空</button></div>');
  case "erase":
    localStorage.removeItem(cache);
    // Fall through to clear in-memory data as well.
  case "blank":
    previous=null;$("#syncList").replaceChildren();syncCaption("个人教务同步","当前数据已清空。");
    remembered=false;sets.clear();pending=[];demo=false;close();return openView("schedule");
  case "example":if(!sets.size){sets=new Map(ref);demo=true;close();openView("schedule")}return;
  case "import":return importDialog();
  case "preview":return parseInput();
  case "merge":case "apply":return commit(action==="merge");
  case "template":{
   const d=templateData($("#kind").value);
   return download(LocalData.toCSV({...d,rows:[]}),labels[d.id]+"-模板.csv","text/csv");
  }
  case "json":download(pack(),(demo?"课页-示例-":"课页-备份-")+new Date().toISOString().slice(0,10)+".json","application/json");close();return;
  case "csv":download(LocalData.toCSV({...get(),rows}),labels[current]+(demo?"-示例":"")+".csv","text/csv");close();return;
  case "reset":filter="";$("#q").value="";week=0;term="";break;
  case "nextWeek":week++;break;
  case "prevWeek":week=Math.max(0,week-1);break;
  case "week":case "list":view=action;break;
  case "sort":{const key=get().columns[idx];asc=order!==key||!asc;order=key;break}
  case "back":page--;render();return;
  case "more":page++;render();return;
  default:return;
 }
 page=0;render();
}
document.querySelectorAll("[data-ico]").forEach(b=>b.innerHTML=icon(b.dataset.ico));
document.addEventListener("click",e=>{const button=e.target.closest("[data-act]");if(button&&!button.disabled)act(button).catch(alertUser)});
document.addEventListener("change",e=>{
 if(e.target.id==="kind")return template();
 if(e.target.id==="week")week=Number(e.target.value);
 else if(e.target.id==="term")term=e.target.value;
 else return;
 page=0;render();
});
$("#q").addEventListener("input",e=>{filter=fold(e.target.value.trim());page=0;render()});
$("#dialog").addEventListener("close",()=>{pending=[];$("#modal").replaceChildren();$("#notice").textContent=""});
document.addEventListener("keydown",e=>{
 if($("#dialog").open)return;
 if(e.key==="Escape")document.body.classList.remove("open");
 if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==="k"){e.preventDefault();$("#q").focus();$("#q").select()}
 if(e.key==="Enter"&&e.target.matches('tr[data-act]'))e.target.click();
});
openView(current);
if(blankStart)toast("未能读取本机存储，请导入备份文件。");
initSync();
})();
