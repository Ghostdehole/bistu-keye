"use strict";
// Only these five student views can be selected. No URL navigation or form submission.
const KeyeSync = (() => {
  const ids = Object.freeze(["schedule", "grades", "exams", "progress", "plan"]);

  // Chrome serializes this function into the isolated world of the user's tab.
  function step(id, action, stamp) {
    const routes = {
      schedule:["选课与评价","我的课表"],
      grades:["考试与成绩","我的成绩"],
      exams:["考试与成绩","我的考试"],
      progress:["学业完成","主修专业学业情况"],
      plan:["培养方案","主修专业培养方案"]
    };
    const stop = message => ({kind:"stop",message});
    const wait = message => ({kind:"wait",message});
    const skip = message => ({kind:"skip",message});
    if (location.origin !== "https://jwxt.bistu.edu.cn" || window.top !== window ||
        !Object.hasOwn(routes,id)) return stop("不在教务系统的学生页面。");
    if (stamp && performance.timeOrigin !== stamp) return stop("原页面已刷新，请重新开始。");
    const shown = el => {
      const r=el.getBoundingClientRect(), s=el.ownerDocument.defaultView.getComputedStyle(el);
      return r.width>0 && r.height>0 && s.visibility==="visible" && s.opacity!=="0";
    };
    const find = (root,selector) => [...root.querySelectorAll(selector)].filter(shown);
    const txt = el => (el.innerText||"").trim();
    const disabled = el => el.matches(":disabled,[aria-disabled=true],.disabled,.jqx-fill-state-disabled") ||
      !!el.closest('[inert],[aria-disabled=true],.disabled');
    const click = el => {
      if (!el || disabled(el) || el.closest("form") || el.closest("[contenteditable=true]"))
        return skip("控件不可用，已跳过。");
      el.click();
      return {kind:"clicked"};
    };
    const expired = d => find(d,'input[type="password"]').length>0 ||
      /登录已失效|登录超时|请重新登录|会话已过期|登录已过期|请先登录/.test(d.body?.innerText||"");
    if (!document.body || expired(document)) return stop("请在原页面登录后重新同步。");
    const menus = find(document,'[class*="sideMenuRoot"] [class*="menuName"]');
    if (!menus.length || !document.body.innerText.includes("学生组"))
      return stop("未识别到学生组和展开的侧栏。请登录并展开菜单后重试。");
    if (action==="start") return {kind:"ready",stamp:performance.timeOrigin};
    const [parent,child]=routes[id];
    const roots=menus.filter(el=>txt(el)===parent);
    const items=menus.filter(el=>txt(el)===child && el.parentElement.matches('[class*="menuLevel2"]'));
    if (items.length>1 || roots.length!==1) return skip("找不到唯一的学生菜单，已跳过。");
    const selected = items.length===1 && items[0].parentElement.matches('[class*="menuSelected"]');
    if (action==="open" || action==="select") {
      if (selected) return {kind:"selected"};
      if (items.length===1) return click(items[0]);
      if (action==="select") return wait("未显示此菜单项。");
      const opened=click(roots[0]);
      return opened.kind==="clicked" ? {kind:"expanded"} : opened;
    }
    if (!selected) return wait("当前选中项已变化或查询页未打开。");
    const frames=find(document,"iframe");
    if (frames.length!==1) return wait("等待唯一的查询窗口。");
    const doc=frames[0].contentDocument;
    if (!doc?.body || doc.readyState==="loading" || doc.location.origin!==location.origin)
      return wait("请检查查询窗口是否加载成功。");
    if (expired(doc)) return stop("查询页登录已失效，请重新登录。");
    if (find(doc,'.el-loading-mask,[aria-busy="true"],.jqx-grid-load').length)
      return wait("页面仍在加载。");
    if (action==="prepare") {
      if (id==="plan" && !find(doc,"jmnode .jsmind_node_title_span").length) {
        const cards=find(doc,".wdpyfa-card");
        if (cards.length>1) return skip("有多个方案，请手动选择需要的详情。");
        const buttons=find(doc,'.wdpyfa-card button,.wdpyfa-card [role="button"],.wdpyfa-card .bh-btn')
          .filter(el=>txt(el)==="详情");
        if (buttons.length===1) return click(buttons[0]);
        return wait("没有发现唯一的主修方案详情。");
      }
      if(id==="schedule"){
        const active=find(doc,".kbappSwitchTypeItemCurrent");
        if(!active.length&&!find(doc,".vertical-timetable-container-wrapper").length)
          return wait("课表视图正在加载。");
        if(active.length===1 && txt(active[0])==="周课表"){
          const term=find(doc,".kbappSwitchTypeItem").filter(el=>txt(el)==="学期课表");
          if(term.length===1)return click(term[0]);
        }
      }
      return {kind:"ready"};
    }
    if (action==="check") {
      const expect={
        schedule:".vertical-timetable-container-wrapper",
        grades:".jqx-grid",
        exams:".wapksContentWrapper",
        progress:".grxyjcbg-xyzhbx-item-title,.kclb-item-title",
        plan:"jmnode .jsmind_node_title_span"
      };
      if(!find(doc,expect[id]).length)return wait(id==="exams"?"没有可识别的未安排考试卡片。":"未识别目标页面的结果区域。");
      if(id==="exams" && find(doc,".wapksContentWrapper").some(n=>/^暂无(考试安排|数据|未安排考试)$/.test(txt(n))))
        return {kind:"empty",message:"未显示待安排的考试，请在学校原页核实已排场次。"};
      return {kind:"ready"};
    }
    if(id!=="grades" || !["pager","advance"].includes(action)) return skip("不支持该操作。");
    const grids=find(doc,".jqx-grid").filter(g=>find(g,".jqx-grid-column-header").some(h=>txt(h)==="总成绩"));
    if(grids.length!==1)return skip("未识别到唯一成绩表，停止翻页。");
    const pagers=find(doc,".jqx-grid-pager,.bh-pager,.bh-pagination,.el-pagination,.jqx-pager")
      .filter(p=>!p.parentElement.closest(".jqx-grid-pager,.bh-pager,.bh-pagination,.el-pagination,.jqx-pager"));
    if(pagers.length!==1)return {kind:"done",message:"只读到当前成绩页，未确认是否还有下一页。"};
    const pager=pagers[0], total=Number(txt(pager).match(/共\s*(\d+)\s*条/)?.[1])||null;
    const buttons=find(pager,'button,[role="button"],a,.jqx-icon-arrow-right,[title],[aria-label]')
      .filter(el=>[txt(el),el.getAttribute("aria-label"),el.getAttribute("title")].some(s=>/^(下一页|下页|next( page)?)$/i.test(s||"")))
      .filter(el=>!el.closest("a[href]") || ["","#"].includes(el.closest("a[href]").getAttribute("href")));
    if(buttons.length!==1)return {kind:"done",total,message:"翻页控件不明确，请核对成绩页。"};
    if(disabled(buttons[0]))return {kind:"done",total,message:"已到当前列表末页。"};
    return action==="advance" ? click(buttons[0]) : {kind:"more",total};
  }

  // Calls are sequential. Polling observes only the rendered DOM. Only an explicit
  // open/select/prepare/advance step can click, and a delayed click is never retried.
  async function run({execute,read,merge,signal,onChange=()=>{},pause=ms=>new Promise(resolve=>setTimeout(resolve,ms)),interval=450}) {
    const items=ids.map(id=>({id,state:"waiting",message:"等待中"}));
    const datasets=new Map();
    let stamp=null,stopped="",current;
    const emit=()=>onChange(items.map(it=>({...it})));
    const checkCancel=()=>{if(signal?.aborted)throw Error("已停止同步。")};
    const call=async(func,...args)=>{
      checkCancel();
      let output;
      try{output=await execute(func,args)}catch{throw Error("无法访问原教务页，请检查登录和扩展授权。")}
      checkCancel();
      if(!output)throw Error("教务页没有响应，已停止。");
      if(output.kind==="stop")throw Error(output.message);
      return output;
    };
    const doStep=action=>call(step,current.id,action,stamp);
    async function waitStep(action,tries){
      let status;
      for(let i=0;i<tries;i++){
        status=await doStep(action);
        if(status.kind!=="wait")return status;
        await pause(interval);
      }
      return status;
    }
    async function stablePage(previous){
      let last="",message="等待页面显示有效内容。",empty=0;
      for(let attempt=0;attempt<24;attempt++){
        await pause(interval);
        const state=await doStep("check");
        if(state.kind==="skip")return {message:state.message};
        if(state.kind==="empty"){
          if(++empty>=3)return {message:state.message,empty:true};
          continue;
        }
        empty=0;
        if(state.kind!=="ready"){last="";message=state.message;continue}
        const ds=await call(read);
        if(ds.id!==current.id||!ds.rows?.length){last="";message=ds.error||"页面尚无可读记录。";continue}
        const key=JSON.stringify(ds.rows);
        if(previous.has(key)){message="下一页没有变化，已停止翻页。";last="";continue}
        if(last===key){previous.add(key);return {ds}}
        last=key;
      }
      return {message};
    }
    async function collect(){
      const id=current.id;
      let result=await doStep("open");
      if(result.kind==="expanded")result=await waitStep("select",6);
      if(!["selected","clicked"].includes(result.kind))return {message:result.message};
      await pause(interval);
      const prepared=await waitStep("prepare",16);
      if(!["clicked","ready"].includes(prepared.kind))return {message:prepared.message};
      let ds,warning="",pages=0;
      const seen=new Set();
      for(;;){
        const part=await stablePage(seen);
        if(!part.ds){
          if(!ds)return part;
          warning=part.message;break;
        }
        pages++;
        if(id!=="grades"){ds=part.ds;break}
        ds=merge(ds,part.ds);
        const next=await doStep("pager");
        if(next.kind!=="more"){
          if(next.total && ds.rows.length<next.total)warning="已获取 "+ds.rows.length+" 条，页面标有 "+next.total+" 条。请核对筛选和分页。";
          else if(!next.total||next.kind!=="done")warning=next.message;
          break;
        }
        if(next.total && ds.rows.length>=next.total)break;
        if(pages>=20){warning="达到 20 页上限，请手动核对后续页面。";break}
        current.message="已读取 "+pages+" 页，正在查看下一页…";emit();
        const advanced=await doStep("advance");
        if(advanced.kind!=="clicked"){warning="无法确定下一页，已停止翻页。";break}
      }
      if(id==="grades"){
        ds.note="已从当前筛选结果读取 "+pages+" 页，整行相同的记录已合并。"+warning;
      }
      return {ds,warning};
    }
    try{
      current=items[0];
      const start=await doStep("start");
      if(!start.stamp)throw Error("未确认学生页面，已停止。");
      stamp=start.stamp;
      for(const item of items){
        current=item;checkCancel();
        current.state="working";current.message="读取中…";emit();
        const {ds,message,warning,empty}=await collect();
        checkCancel();
        if(ds){
          datasets.set(item.id,ds);
          const partial=warning || (item.id==="exams"?"仅含未安排考试":"");
          current.state=partial?"partial":"ok";
          current.message=ds.rows.length+" 条"+(partial?" · "+partial:"");
        }else{
          current.state=empty?"empty":"skipped";current.message=message||"本次没有读到数据。";
        }
        emit();
      }
    }catch(err){
      stopped=err.message||"同步中断。";
      for(const it of items)if(["waiting","working"].includes(it.state)){
        it.state="stopped";it.message="已停止";
      }
      emit();
    }
    return {items,datasets,stopped};
  }
  return Object.freeze({ids,run,step});
})();
if(typeof module!=="undefined" && module.exports)module.exports=KeyeSync;
