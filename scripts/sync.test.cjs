const {test} = require("node:test");
const assert = require("node:assert/strict");
const {run,step,ids}=require("../extension/sync.js");
const {merge} = require("../extension/data.js");
function read() {}
function batch(mode){
  const log=[], phases=[], abort=new AbortController();
  let active="",page=0;
  async function execute(fn,args){
    if (fn===read){
      const columns=["课程名","总成绩"];
      const rows=active==="grades" && page===1 && mode!=="repeat"
        ? [{"课程名":"乙","总成绩":""},{"课程名":"丙","总成绩":"优"}]
        : [{"课程名":"甲","总成绩":"0"},{"课程名":"乙","总成绩":""}];
      return {id:active,label:"虚构示例",columns,rows,capturedAt:new Date().toISOString()};
    }
    assert.equal(fn,step);
    const [id,action,stamp]=args;
    log.push(id+"/"+action);
    if(action==="start")return {kind:"ready",stamp:11};
    assert.equal(stamp,11);
    if(action==="open"){
      if(mode==="deny" && id==="grades")throw Error("origin unavailable");
      if(mode==="abort" && id==="grades")abort.abort();
      if(mode==="logout" && id==="grades")return {kind:"stop",message:"请登录"};
      if(mode==="missing" && id==="progress")return {kind:"skip",message:"找不到入口"};
      active=id;page=0;return {kind:"expanded"};
    }
    if(action==="select")return {kind:"clicked"};
    if(action==="check" && mode==="empty" && id==="exams")return {kind:"empty",message:"空"};
    if(action==="pager")return {kind:page===0?"more":"done",total:3};
    if(action==="advance"){page++;return {kind:"clicked"}}
    return {kind:"ready"};
  }
  return run({execute,read,merge,signal:abort.signal,onChange:items=>phases.push(items),pause:async()=>{}})
    .then(result=>({...result,log,phases}));
}

test("依次访问五个学生查询页，成绩翻页合并后保留零与空值",async()=>{
  const r=await batch("normal");
  assert.deepEqual([...r.datasets.keys()],["schedule","grades","exams","progress","plan"]);
  assert.deepEqual(r.datasets.get("grades").rows.map(row=>row.总成绩),["0","","优"]);
  assert.equal(r.log.filter(s=>s.endsWith("advance")).length,1);
  assert.deepEqual(r.log.filter(s=>s.endsWith("/open")),ids.map(id=>id+"/open"));
  assert.equal(r.items[2].state,"partial");
  assert.ok(!r.stopped);
  assert.equal(r.phases[0][0].state,"working");
  assert.equal(r.phases.at(-1)[4].state,"ok");
});
test("重复页面只点击一次，保留已读结果并标明缺页",async()=>{
  const r=await batch("repeat");
  assert.equal(r.log.filter(s=>s.endsWith("/advance")).length,1);
  assert.equal(r.items[1].state,"partial");
  assert.match(r.datasets.get("grades").note,/没有变化/);
});
for(const mode of ["deny","abort","logout"]){
  test(mode+" 立即中断任务，后续模块不会打开",async()=>{
    const r=await batch(mode);
    assert.ok(r.stopped);
    assert.ok(!r.log.includes("exams/open"));
    assert.equal(r.items.at(-1).state,"stopped");
  });
}
test("空状态与缺少入口均可继续后续模块，不虚构记录",async()=>{
  const a=await batch("empty"),b=await batch("missing");
  assert.equal(a.items[2].state,"empty");
  assert.equal(b.items[3].state,"skipped");
  assert.ok(!a.datasets.has("exams") && !b.datasets.has("progress"));
  assert.ok(a.datasets.has("plan")&&b.datasets.has("plan"));
});
test("页面驱动拒绝非目标站点和不在五类名单内的动作",()=>{
 const vm=require("node:vm");
 const check=(origin,id)=>{
   const self={};self.top=self;
   return vm.runInNewContext("("+step.toString()+")(id,'open',null)",{id,window:self,location:{origin}});
 };
 assert.equal(check("https://example.invalid","grades").kind,"stop");
 for(const id of ["campus","courses","plans","apply","__proto__"]){
   assert.equal(check("https://jwxt.bistu.edu.cn",id).kind,"stop");
 }
});
