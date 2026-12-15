"use strict";
const LocalData = (() => {
  const maxRows = 5000, maxColumns = 128, maxText = 12 * 1024 * 1024;
  const reserved = new Set([...Object.getOwnPropertyNames(Object.prototype), "prototype"]);
  const isObject = x => x !== null && typeof x === "object" && !Array.isArray(x);
  const validText = x => typeof x === "string" && x.trim() !== "";
  const check = (ok, msg) => { if (!ok) throw new Error(msg); };
  function cleanInput(text) {
    check(validText(text), "内容为空，请选择文件或粘贴表格。");
    check(text.length <= maxText, "内容太大，请拆分文件后再导入。");
    check(!text.includes("\0"), "发现空字符，请检查文件是否使用 UTF-8 编码。");
    return text.replace(/^\uFEFF/, "");
  }
  function checkColumns(columns) {
    check(Array.isArray(columns) && columns.length && columns.length <= maxColumns,
      "请提供表头，每张表最多 128 列。");
    check(columns.every(k => validText(k) && k === k.trim() && k.length <= 128 &&
      !/[\u0000-\u001f\u007f]/u.test(k) && !reserved.has(k)),
      "有空白、过长或不安全的列名，请修改表头。");
    check(new Set(columns).size === columns.length, "表头中有重名列，请先区分列名。");
  }
  function validate(dataset) {
    check(isObject(dataset), "数据集格式错误。");
    const { id, label, columns, capturedAt, rows, note = "" } = dataset;
    check(typeof id === "string" && /^[a-z][a-zA-Z0-9-]{0,127}$/.test(id)
      && !reserved.has(id), "数据集标识无效，请使用小写字母开头的英文、数字和短横线组合。");
    check(validText(label) && label.length <= 256, "数据集名称为空或过长。");
    check(typeof note === "string" && note.length <= 4096, "数据集说明无效或过长。");
    check(validText(capturedAt) && capturedAt.length <= 64 && Number.isFinite(Date.parse(capturedAt)),
      "采集时间缺失或无法识别。");
    checkColumns(columns);
    check(Array.isArray(rows) && rows.length <= maxRows, "请提供行数组，每个数据集最多 5000 行。");
    const records = rows.map((row, i) => {
      check(isObject(row), "第 " + (i + 1) + " 条记录格式错误。");
      const out = {};
      for (const column of columns) {
        const cell = Object.hasOwn(row, column) ? row[column] : null;
        check(cell === null || Number.isFinite(cell) || typeof cell === "boolean" ||
          (typeof cell === "string" && cell.length <= 65536 && !cell.includes("\0")),
          "第 " + (i + 1) + " 条记录有过长或无效的单元格。");
        out[column] = cell;
      }
      return out;
    });
    return { id, label, columns: [...columns], capturedAt, rows: records, note };
  }

  function parseJSON(text) {
    const input = cleanInput(text);
    let doc;
    try { doc = JSON.parse(input); }
    catch { throw new Error("JSON 格式错误，请检查文件是否完整。"); }
    check(doc?.format === "bistu-local-v1" && Array.isArray(doc.datasets),
      "请导入教务助手导出的 bistu-local-v1 文件。");
    check(doc.datasets.length <= 128, "单个文件最多 128 个数据集。");
    const ids = new Set();
    let cells = 0;
    return doc.datasets.map(item => {
      if (Array.isArray(item?.columns) && Array.isArray(item.rows)) {
        cells += item.columns.length * item.rows.length;
        check(cells <= 1000000, "数据集总计超过 100 万个单元格，请拆分文件。");
      }
      const dataset = validate(item);
      check(!ids.has(dataset.id), "文件中有重复的数据集标识，请先合并。");
      ids.add(dataset.id);
      return dataset;
    });
  }

  // 只在首条逻辑记录的引号外判定分隔符，表格复制时优先识别制表符。
  function delimiter(text) {
    let quoted = false;
    for (const ch of text) {
      if (ch === '"') quoted = !quoted;
      else if (!quoted && ch === "\t") return "\t";
      else if (!quoted && (ch === "\r" || ch === "\n")) break;
    }
    return ",";
  }
  function parseTable(text, id, label) {
    const input = cleanInput(text), sep = delimiter(input);
    let columns, fields = [], value = "", quoted = false, closed = false;
    const rows = [];
    function field() {
      check(fields.length < maxColumns, "表格超过 128 列，请拆分后导入。");
      fields.push(value);
      value = "";
      closed = false;
    }
    function record() {
      if (!fields.length && !value && !closed) return;
      field();
      if (!columns) {
        columns = fields.map(s => s.trim());
        checkColumns(columns);
      } else {
        check(fields.length === columns.length, "第 " + (rows.length + 2) + " 行有 " +
          fields.length + " 列，与表头的 " + columns.length + " 列不符。");
        check(rows.length < maxRows, "表格超过 5000 行，请分批导入。");
        rows.push(Object.fromEntries(columns.map((k, i) => [k, fields[i]])));
      }
      fields = [];
    }
    for (let i = 0; i < input.length; i++) {
      const ch = input[i];
      if (quoted) {
        if (ch !== '"') value += ch;
        else if (input[i + 1] === '"') { value += '"'; i++; }
        else { quoted = false; closed = true; }
      } else if (ch === sep) field();
      else if (ch === "\r" || ch === "\n") {
        if (ch === "\r" && input[i + 1] === "\n") i++;
        record();
      } else {
        check(!closed, "引号结束后应紧跟分隔符或换行。");
        if (ch === '"') {
          check(!value, "请将含双引号的单元格整体加引号，并将内部双引号写两次。");
          quoted = true;
        } else value += ch;
      }
      check(value.length <= 65536, "单元格内容过长，请缩短后再导入。");
    }
    check(!quoted, "单元格引号未闭合，请检查表格。");
    record();
    check(rows.length, "请在表头下至少提供一行数据。");
    return validate({ id, label, columns, rows, capturedAt: new Date().toISOString(),
      note: "从本地表格导入，时间为导入时间。" });
  }

  function toCSV(dataset) {
    const { columns, rows } = validate(dataset);
    const quote = value => {
      let text = String(value ?? "");
      // 表格软件可能忽略空格、控制字符或全角符号。表头也按文本处理。
      if (typeof value === "string" &&
          /^[\s\u0000-\u001f\u007f\u200b]*[=+@\-\t\r\n]/u.test(text.normalize("NFKC"))) {
        text = "'" + text;
      }
      return '"' + text.replace(/"/g, '""') + '"';
    };
    const lines = [columns.map(quote).join(",")];
    for (const row of rows) lines.push(columns.map(k => quote(row[k])).join(","));
    return "\uFEFF" + lines.join("\r\n") + "\r\n";
  }

  function matchWeek(text, weekNumber) {
    const week = Number(weekNumber);
    if (!Number.isSafeInteger(week) || week < 1 || text == null) return null;
    const normalized = String(text).normalize("NFKC").replace(/\s+/gu, "");
    let matched = false;
    for (const part of normalized.split(/[,、;]/u)) {
      const token = /^第?(\d{1,3})(?:[-~至–—](\d{1,3}))?周?(?:\(([单双])周?\)|([单双])周?)?$/u.exec(part);
      if (!token) return null;
      const start = Number(token[1]), end = Number(token[2] ?? token[1]);
      if (!start || end < start) return null;
      const parity = token[3] || token[4];
      if (week >= start && week <= end && (!parity || (week % 2 === 1) === (parity === "单"))) matched = true;
    }
    return matched;
  }

  function merge(previous, incoming) {
    const current = validate(incoming);
    if (previous == null) return current;
    const before = validate(previous);
    check(before.id === current.id, "只有同一类别的数据可以合并。");
    const columns = [...new Set([...before.columns, ...current.columns])];
    checkColumns(columns);
    const keys = new Set(), rows = [];
    for (const row of [...before.rows, ...current.rows]) {
      const key = JSON.stringify(columns.map(k => String(row[k] ?? "")));
      if (keys.has(key)) continue;
      keys.add(key);
      check(rows.length < maxRows, "合并后超过 5000 行，请分开保存。");
      rows.push(row);
    }
    const note = [...new Set([before.note, current.note].flatMap(s => s.split("\n")).filter(Boolean))].join("\n");
    return validate({ ...current, columns, rows, note });
  }
  return Object.freeze({ parseJSON, parseTable, toCSV, matchWeek, merge });
})();
if (typeof module !== "undefined" && module.exports) module.exports = LocalData;
