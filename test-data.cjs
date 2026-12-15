const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const data = require("./extension/data.js");
const input = require("./local-api/example.json");
const [example] = input.datasets;
const snapshot = (...datasets) => JSON.stringify({ format: "bistu-local-v1", datasets });
const table = text => data.parseTable(text, "grades", "我的成绩");

test("浏览器脚本和 CommonJS 导出一致", () => {
  const env = vm.createContext({});
  vm.runInContext(fs.readFileSync(require.resolve("./extension/data.js"), "utf8"), env);
  assert.deepEqual(Object.keys(vm.runInContext("LocalData", env)), Object.keys(data));
});
test("读取原始快照并保留说明，仅返回声明的列", () => {
  const [d] = data.parseJSON("\uFEFF" + snapshot({ ...example, note: "示例",
    rows: [{ 星期: "星期一", 课程名: "线代", secret: "隐藏" }] }));
  assert.equal(d.note, "示例");
  assert.deepEqual(d.rows, [{ 星期: "星期一", 课程名: "线代", 教室: null }]);
});
test("拒绝错误格式、重复标识、嵌套值、非法字段、超大数据集", () => {
  for (const input of ["", "?", "{}", snapshot(example, example)]) assert.throws(() => data.parseJSON(input), /[\u4e00-\u9fff]/);
  for (const change of [{ id: "X" }, { id: "__proto__" }, { note: 1 }, { capturedAt: "?" }, { rows: [null] },
    { columns: ["a", "a"] }, { columns: ["__proto__"] }, { columns: ["prototype"] }, { columns: ["constructor"] },
    { rows: [{ 星期: [] }] }, { rows: Array(5001).fill({}) }, { columns: ["a".repeat(129)] },
    { rows: [{ 星期: "a".repeat(65537) }] }]) {
    assert.throws(() => data.parseJSON(snapshot({ ...example, ...change })), /[\u4e00-\u9fff]/);
  }
});
test("解析 TSV、CSV、BOM、嵌套引号、跨行值、尾部空列", () => {
  const tsv = table('\uFEFF课程名\t成绩\t备注\r\n电路,一\t099\t"第一行\r\n第二行"\r\n数学\t80\t\r\n');
  assert.deepEqual(tsv.rows, [{ 课程名: "电路,一", 成绩: "099", 备注: "第一行\r\n第二行" },
    { 课程名: "数学", 成绩: "80", 备注: "" }]);
  const csv = table('"课,程",成绩\n"A,""B""",88\n\n"换\n行",99');
  assert.deepEqual(csv.rows, [{ "课,程": 'A,"B"', 成绩: "88" }, { "课,程": "换\n行", 成绩: "99" }]);
  assert.deepEqual(table(data.toCSV(csv)).rows, csv.rows);
  assert.ok(Number.isFinite(Date.parse(csv.capturedAt)));
});
test("表格导入说明错误原因，接受恰好 5000 行", () => {
  for (const value of ['a,b\nx', 'a,b\nx,y,z']) assert.throws(() => table(value), /第 2 行.*列/);
  for (const value of ['a,a\n1,2', 'a,\n1,2', 'constructor\nx', 'a', 'a\n"未闭合', 'a\n"x"y', 'a\nx"']) {
    assert.throws(() => table(value), /[\u4e00-\u9fff]/);
  }
  assert.equal(table("列\n" + "x\n".repeat(5000)).rows.length, 5000);
  assert.throws(() => table("列\n" + "x\n".repeat(5001)), /5000/);
});
test("CSV 带 BOM、转义和公式防护，不修改原始内容", () => {
  const values = ["=1", " +2", "-3", "@SUM", "\tA", "\rA", "\nA", "＋2", "\u200b=1"];
  const obj = { ...example, columns: ["=头"], rows: values.map(x => ({ "=头": x })) };
  const csv = data.toCSV(obj);
  assert.ok(csv.startsWith("\uFEFF\"'=头\"\r\n"));
  assert.deepEqual(table(csv).rows.map(r => r["'=头"]), values.map(v => "'" + v));
  assert.equal(obj.rows[0]["=头"], "=1");
});
test("周次、范围、单双周和混合格式，不推测异常值", () => {
  for (const [s, weeks] of [["1-9周,12周", [1,2,3,4,5,6,7,8,9,12]],
    ["1-16周(单)", [1,3,5,7,9,11,13,15]], ["1-16周（双周）", [2,4,6,8,10,12,14,16]],
    ["1,3,5-8", [1,3,5,6,7,8]], ["第１至３周、5~9周（双）", [1,2,3,6,8]]]) {
    for (let w = 1; w <= 20; w++) assert.equal(data.matchWeek(s, w), weeks.includes(w), s + " @" + w);
  }
  for (const bad of [null, "", "未知", "1-16周,?", "5-3", "0", "1,,3"]) assert.equal(data.matchWeek(bad, 1), null);
});
test("合并所有可见字段、补齐列，保留不同成绩，不破坏输入", () => {
  const left = table("课程名\t成绩\n电路\t88\n线代\t70");
  const right = table("成绩\t课程名\t备注\n88\t电路\t\n92\t电路\t重修\n92\t电路\t重修");
  const merged = data.merge(left, right);
  assert.deepEqual(merged.columns, ["课程名", "成绩", "备注"]);
  assert.deepEqual(merged.rows.map(r => r.成绩), ["88", "70", "92"]);
  assert.equal(merged.rows[0].备注, null);
  assert.equal(merged.rows[2].备注, "重修");
  assert.deepEqual(left.columns, ["课程名", "成绩"]);
  assert.deepEqual(data.merge(merged, right), merged);
  assert.throws(() => data.merge(left, example), /同一/);
});
test("与本机 API 的快照格式兼容", async () => {
  const { parseSnapshot } = await import("./local-api/api.mjs");
  const json = snapshot(table("课程名\t成绩\n电路\t88"), example);
  const sets = parseSnapshot(snapshot(...data.parseJSON(json)));
  assert.equal(sets.get("grades").records[0].成绩, "88");
  assert.equal(sets.get("schedule").records.length, 3);
});
