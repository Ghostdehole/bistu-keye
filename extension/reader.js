"use strict";
// Injected only by a toolbar action followed by an explicit read in the helper.
// Everything stays inside this function so scripting.executeScript can serialize it.
function readBistuView() {
  if (location.origin !== "https://jwxt.bistu.edu.cn") return { error: "请在学校教务系统打开扩展。" };
  const list = (root, selector) => Array.from(root.querySelectorAll(selector));
  const shown = el => {
    if (!el || !el.getClientRects().length) return false;
    const rect = el.getBoundingClientRect();
    const style = el.ownerDocument.defaultView.getComputedStyle(el);
    return rect.width > 0 && rect.height > 0 && style.visibility === "visible" && style.opacity !== "0";
  };
  const visible = (root, selector) => list(root,selector).filter(shown);
  const clean = text => String(text ?? "").replace(/\s+/gu, " ").trim();
  const txt = el => clean(el?.innerText);
  const first = (root, selector) => visible(root,selector)[0];
  const error = message => ({error:message});
  const allowed = new Map([
    ["我的课表","schedule"],["我的成绩","grades"],["我的考试","exams"],
    ["课程查询","courses"],["主修专业学业情况","progress"],
    ["主修专业培养方案","plan"],["全校方案查询","plans"],["全校课表查询","campus"]
  ]);
  const active = visible(document,'[class*="sideMenuRoot"] [class*="menuSelected"] [class*="menuName"]');
  if (active.length !== 1 || !allowed.has(txt(active[0]))) {
    return error("请展开教务系统左侧菜单，点选支持的查询页，等内容加载后再读取。");
  }
  const label = txt(active[0]), id = allowed.get(label);
  const frames = visible(document,"iframe");
  if (frames.length !== 1) return error("没有找到唯一的可见查询页。请关闭遮挡页面的窗口，或等待加载完成。");
  const doc = frames[0].contentDocument;
  if (!doc?.body || doc.location.origin !== location.origin || doc.readyState === "loading") {
    return error("页面尚未就绪或不在教务系统同一来源下，请在学校页面查看。");
  }
  const result = (rows, note = "") => {
    if (!rows.length) return error("当前页没有可读取的记录。请确认筛选条件、显示模式和加载状态。");
    if (rows.length > 3000) return error("请先在教务页面缩小筛选范围。");
    const columns = [...new Set(rows.flatMap(row=>Object.keys(row)))];
    return {id, label, capturedAt:new Date().toISOString(), columns, rows, note};
  };

  if (id === "schedule" || id === "campus") {
    const root = first(doc, ".vertical-timetable-container-wrapper");
    if (!root) return error(id === "campus" ? "请先手动选择课表类型和查询条件。仅支持与个人课表同布局的七列网格。" : "请切换到学期课表的纵向网格。");
    const type = txt(first(doc,".kbappSwitchTypeItemCurrent"));
    if (type && type !== "学期课表") return error("请切换到「学期课表」，读取后可按周筛选。");
    const days = visible(root,".timetable-header").map(txt);
    const cells = list(root,".timetable-row-item");
    if (days.length !== 7 || !days.every((d,i)=>d==="星期"+"一二三四五六日"[i]) ||
        cells.length%7 || cells.length>7*30) return error("星期或节次排列无法确认，未推测课程位置。");
    const term = txt(first(doc,".kbappTimeXQText"));
    const scheduled = new Map();
    let unknown=0;
    for (const [i,cell] of cells.entries()) {
      if (!shown(cell)) continue;
      for (const block of visible(cell,".timetable-course-item")) {
        const [name,...lines] = visible(block,".timetable-course-item-info-text").map(txt).filter(Boolean);
        if (!name) continue;
        const [,title,code] = name.match(/^(.*?)\s*[\[【]([^\]】]+)[\]】]$/u) || [null,name,""];
        const day = days[i%7], slot = Math.floor(i/7)+1;
        for (const line of lines.length ? lines : [""]) {
          const parsed = line.match(/^((?:\d+(?:[-~至–]\d+)?周(?:[（(][单双]周?[）)])?(?:[，,、]\s*)?)+)\s*(.*?)\s*第(\d+)节(?:\s*[-~至–]\s*第(\d+)节)?\s*(.*)$/u);
          const ok = parsed && slot>=Number(parsed[3]) && slot<=Number(parsed[4]||parsed[3]);
          const key=JSON.stringify([day,name,line,ok ? 0 : slot]);
          if (scheduled.has(key)) continue;
          if (!ok) unknown++;
          const start = ok ? +parsed[3] : slot, end = ok ? +(parsed[4]||parsed[3]) : slot;
          scheduled.set(key, {星期:day, 开始节:start, 结束节:end, 课程名:title, 课程号:code,
            周次:ok ? parsed[1] : "", 教室:ok ? parsed[5] : "", 教师:ok ? parsed[2] : "",
            学期:term, ...(ok ? {} : {待核对原文:line || name})});
        }
      }
    }
    const rows=[...scheduled.values()].sort((a,b)=>days.indexOf(a.星期)-days.indexOf(b.星期) || a.开始节-b.开始节);
    return result(rows,unknown ? unknown+" 条未识别安排保留了原文和所在格，需人工核对。" : "相同安排已合并，分周上课或教室不同的记录分别保留。");
  }
  if (id === "grades" || id === "courses" || id === "plans") {
    if (id === "plans") {
      const cards = visible(doc,".sc-panel-thingNoImg-1-description");
      const rows=[];
      for (const card of cards) {
        const name=txt(first(card,".sc-panel-thingNoImg-1-title"));
        if (!name) continue;
        const row={培养方案名称:name};
        for (const part of visible(card,".sc-panel-thingNoImg-1-subject")) {
          const key=txt(first(part,".sc-panel-thingNoImg-1-subjectKey")).replace(/[：:]$/,"");
          if (["最低修读学分","修读类型"].includes(key)) row[key]=txt(first(part,".sc-panel-thingNoImg-1-subjectValue"));
        }
        rows.push(row);
      }
      if (rows.length) return result(rows,"只包含当前页显示的方案卡片。");
    }
    const wanted = {
      grades:"课程名 课程号 学分 总成绩 绩点 重修重考 获得学年学期 课程类别 课程性质 通识选修课类别 考试类型 替代课程名 替代课程号 成绩认定方式",
      courses:"课程名 课程号 学分 学时 开课单位 课程类别 考试类型 负责人 是否集中实践环节 教研室 先修课代码 先修课名称 集中实践周 师资队伍 英文课程名 中文内容简介 课程层次 教学方式 课程拼音 课程说明 授课语种 中文参考教材 适用范围 英文内容简介 教学目的 课程级别 课程状态 标签名称 课程水平 课程版本 课程学分类别 实验学时 在线自主学习学时 讲授学时 讲授周学时 实验周学时 在线自主学习周学时 是否校公选课 校公选课类别 所属专业类",
      plans:"培养方案名称 最低修读学分 修读类型 年级 院系 专业"
    }[id].split(" ");
    for (const grid of visible(doc,".jqx-grid")) {
      // Preserve original column indices, without taking text from hidden cells.
      const heads=list(grid,".jqx-grid-column-header").map(h=>shown(h)?txt(h):"");
      const keys=wanted.filter(k=>heads.includes(k));
      if (!keys.includes(id==="plans" ? "培养方案名称":"课程名")) continue;
      if (id==="grades" && !keys.includes("总成绩")) continue;
      if (id==="courses" && heads.includes("总成绩")) continue;
      const parts=visible(grid,"table.jqx-grid-table").map(t=>visible(t,"tr"));
      if (!parts.length || !parts.every(p=>p.length===parts[0].length)) continue;
      const rows=[];
      for (let i=0;i<parts[0].length;i++) {
        const row={};
        for (const key of keys) {
          const j=heads.indexOf(key);
          const values=parts.map(p=>p[i].cells[j]).filter(shown).map(txt).filter(Boolean);
          if (new Set(values).size>1) return error("固定列与正文不一致，请等待刷新后重试。");
          row[key]=values[0]??"";
        }
        if (row.课程名 || row.培养方案名称) rows.push(row);
      }
      if (rows.length) return result(rows,"仅含当前已显示的记录，未自动翻页。");
    }
    return error("未发现匹配的查询结果，尝试切换到列表视图并等候加载。");
  }
  if (id==="exams") {
    const rows=[];
    for (const card of visible(doc,".wapksContentWrapper .el-card__body")) {
      const [course,...info]=visible(card,".wapksContentLabel").map(txt);
      if (!course) continue;
      const [,name,code]=course.match(/^(.*?)[（(]([^()（）]+)[）)]$/u)||[null,course,""];
      const teacher=info.find(t=>/^上课教师[：:]/.test(t))?.replace(/^上课教师[：:]\s*/,"")||"";
      rows.push({课程名:name,课程号:code,上课教师:teacher,安排状态:"未安排考试"});
    }
    return rows.length ? result(rows,"仅包括「未安排考试」卡片。已安排考试的时间、地点及变更请回原页确认。") :
      error("此版本只识别「未安排考试」卡片。具体考试安排请查看学校原页。");
  }
  if (id==="plan") {
    const nodes=visible(doc,"jmnode .jsmind_node_title_span");
    if (!nodes.length) return error("请先点击「主修专业培养方案」的「详情」，展开需要的节点。");
    return result(nodes.map(node=>{
      const text=txt(node.parentElement);
      return {方案节点:txt(node),要求学分:text.match(/要求学分\s*[:：]\s*([\d.]+)/)?.[1]??"",说明:text};
    }),"仅显示已展开的方案节点，父级与子级学分不可相加。");
  }
  if (id==="progress") {
    const rows=[];
    for (const el of visible(doc,".grxyjcbg-xyzhbx-item-title, .kclb-item-title")) {
      const t=txt(el), target=t.match(/要求学分\s*[:：]\s*(\d+(?:\.\d+)?)/);
      if (!target) continue;
      const earned=t.match(/已修学分\s*[:：]\s*(\d+(?:\.\d+)?)/);
      rows.push({类别:t.slice(0,target.index).replace(/[\s（(【]+$/u,""),要求学分:target[1],
        已修学分:earned?.[1]??"",必修课平均学分绩点:t.match(/必修课平均学分绩点\s*[:：]\s*([\d.]+)/)?.[1]??"",
        加权平均分:t.match(/加权平均分\s*[:：]\s*([\d.]+)/)?.[1]??""});
    }
    return result(rows,"按页面列出汇总和分类，类别可能嵌套，不能直接相加。");
  }
  return error("暂不支持此页面。");
}
