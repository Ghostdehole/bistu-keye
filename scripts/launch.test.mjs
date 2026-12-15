import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

const read = name => readFileSync(new URL("../extension/" + name, import.meta.url), "utf8");
const origin = "https://jwxt.bistu.edu.cn";
const base = "chrome-extension://mock/";
const source = { id: 4, windowId: 7, url: origin + "/", active: true };
const home = { id: "mock", frameId: 0, tab: source, url: source.url, origin };
const settings = { ...home, origin: base.slice(0, -1), url: base + "index.html#help",
  tab: { ...source, id: 5, url: base + "index.html#help" } };
const settle = () => new Promise(resolve => setImmediate(resolve));

function mock() {
  const listeners = {};
  const event = key => ({ addListener(fn) { listeners[key] = fn; } });
  const state = { allowed: false, source, tabs: [], focused: [], messages: [], registrations: [], added: 0 };
  const chrome = {
    action: { onClicked: event("click") },
    runtime: {
      id: "mock", getURL: path => base + path,
      onStartup: event("startup"), onInstalled: event("installed"), onMessage: event("message"),
      getContexts: async filter => state.tabs.filter(t => filter.windowIds.includes(t.windowId))
        .map(t => ({ tabId: t.id, documentUrl: t.url })),
      sendMessage: async message => state.messages.push(structuredClone(message))
    },
    permissions: {
      onAdded: event("added"), onRemoved: event("removed"),
      contains: async request => {
        assert.deepEqual([...request.origins], [origin + "/*"]);
        return state.allowed;
      }
    },
    scripting: {
      executeScript: async options => {
        assert.equal(options.target.tabId, source.id);
        return [{result:origin,documentId:state.doc||"doc-1"}];
      },
      getRegisteredContentScripts: async () => [...state.registrations],
      registerContentScripts: async list => { state.added++; state.registrations.push(...list); },
      unregisterContentScripts: async ({ ids }) => {
        state.registrations = state.registrations.filter(item => !ids.includes(item.id));
      },
      updateContentScripts: async list => { state.registrations = [...list]; }
    },
    tabs: {
      get: async id => id === source.id ? state.source : undefined,
      create: async input => state.tabs.push({ ...input, id: 30 + state.tabs.length }),
      update: async (id, props) => { if (props.active) state.focused.push(id); }
    }
  };
  runInNewContext(read("launch.js"), { chrome, URL });
  const send = (type, sender = home) => new Promise(resolve => {
    const pending = listeners.message({ type, tabId: 99 }, sender, result => resolve(structuredClone(result)));
    if (!pending) resolve(null);
  });
  return { listeners, send, state, chrome };
}

test("默认只有临时授权，自动模式限定单个可选来源", () => {
  const manifest = JSON.parse(read("manifest.json"));
  assert.deepEqual(manifest.optional_host_permissions, [origin + "/*"]);
  assert.deepEqual(manifest.permissions.sort(), ["activeTab", "scripting"]);
  assert.ok(!manifest.host_permissions && !manifest.content_scripts);
});

test("注册按授权串行执行，可撤销并在重启时恢复", async () => {
  const { state, listeners, send } = mock();
  listeners.installed();
  assert.deepEqual(await send("keye-reconcile", settings), { ok: true });
  assert.equal(state.registrations.length, 0);
  state.allowed = true;
  listeners.added();
  listeners.startup();
  assert.deepEqual(await send("keye-reconcile", settings), { ok: true });
  assert.equal(state.added, 1);
  const [item] = state.registrations;
  assert.deepEqual([...item.matches], [origin + "/*"]);
  assert.deepEqual([...item.js], ["autorun.js"]);
  assert.equal(item.allFrames, false);
  assert.equal(item.persistAcrossSessions, true);
  assert.equal(item.runAt, "document_idle");
  state.allowed = false;
  listeners.removed();
  await settle();
  assert.equal(state.registrations.length, 0);
  state.allowed = true;
  listeners.startup();
  await settle();
  assert.equal(state.registrations.length, 1);
});

test("注册失败向设置页返回错误，后续操作仍可重试", async () => {
  const { state, send, chrome } = mock();
  state.allowed = true;
  const register = chrome.scripting.registerContentScripts;
  chrome.scripting.registerContentScripts = async () => { throw new Error("mock"); };
  const failure = await send("keye-reconcile", settings);
  assert.equal(failure.ok, false);
  assert.match(failure.error, /权限/);
  chrome.scripting.registerContentScripts = register;
  assert.equal((await send("keye-reconcile", settings)).ok, true);
});

test("点击图标可手动启动，其他站点只开帮助，同源标签重复点击会复用", async () => {
  const { listeners, state } = mock();
  listeners.click({ ...source, url: origin + ".invalid/" });
  listeners.click(source);
  listeners.click(source);
  await settle();
  assert.deepEqual(state.tabs.map(t => t.url), [base + "index.html#help", base + "index.html#auto-4/doc-1"]);
  listeners.click(source);
  await settle();
  assert.deepEqual(state.focused, [31]);
  assert.deepEqual(state.messages, [{ type: "keye-rerun", tabId: 4, sourceDoc:"doc-1" }]);
  assert.equal(state.tabs.length, 2);
});

test("自动启动核实授权和实际来源，不使用消息中的标签编号", async () => {
  const { send, state } = mock();
  assert.equal((await send("keye-home")).ok, false);
  state.allowed = true;
  for (const change of [{ id: "untrusted" }, { frameId: 2 }, { tab: undefined }, { tab: { ...source, active: false } },
    { tab: { ...source, url: "https://example.invalid/" } }, { origin: "null" },
    { url: origin + ".invalid/" }, { documentLifecycle: "cached" }]) {
    assert.equal((await send("keye-home", { ...home, ...change })).ok, false);
  }
  assert.equal((await send("keye-reconcile", home)).ok, false);
  assert.equal((await send("keye-home", settings)).ok, false);
  state.source = { ...source, url: "https://example.invalid/" };
  assert.equal((await send("keye-home")).ok, false);
  assert.equal(state.tabs.length, 0);
  state.source = source;
  await Promise.all([send("keye-home"), send("keye-home")]);
  assert.deepEqual(state.tabs.map(t => t.url), [base + "index.html#auto-4/doc-1"]);
  assert.equal((await send("keye-home")).ok, true);
  assert.deepEqual(state.messages, [{ type: "keye-rerun", tabId: 4, sourceDoc:"doc-1" }]);
});

test("同一标签重新登录到新文档时绝不复用旧结果",async()=>{
  const {send,state}=mock();
  state.allowed=true;
  assert.equal((await send("keye-home")).ok,true);
  state.doc="doc-2";
  assert.equal((await send("keye-home")).ok,true);
  assert.deepEqual(state.tabs.map(t=>t.url),[base+"index.html#auto-4/doc-1",base+"index.html#auto-4/doc-2"]);
  assert.deepEqual(state.messages,[]);
});

function mockPage() {
  const messages = [], timers = new Map(), events = {};
  const state = { role: "\uE001学生组", frame: false, disconnected: false, visible: true };
  const node = innerText => ({ innerText, getClientRects: () => [1], closest: () => null });
  const window = { addEventListener: (name, fn) => { events[name] = fn; }, removeEventListener() {} };
  window.top = window;
  const document = {
    ...window, documentElement: {}, body: { get innerText() { return state.role; } },
    get visibilityState() { return state.visible ? "visible" : "hidden"; },
    querySelectorAll: selector => selector === "iframe" ? state.frame ? [node("")] : [] :
      ["首页", "考试与成绩", "选课与评价"].map(node)
  };
  runInNewContext(read("autorun.js"), {
    location: { origin }, document, window,
    getComputedStyle: () => ({ visibility: "visible", opacity: "1" }),
    MutationObserver: class {
      constructor(fn) { events.changed = fn; }
      observe() {}
      disconnect() { state.disconnected = true; }
    },
    setTimeout: (fn, ms) => { timers.set(ms, fn); return ms; },
    clearTimeout: id => { timers.delete(id); },
    chrome: { runtime: { id: "mock", sendMessage: async msg => messages.push(structuredClone(msg)) } }
  });
  const step = (ms = 350) => { const fn = timers.get(ms); timers.delete(ms); fn?.(); };
  return { state, messages, step, events };
}

test("只在可见学生首页发一次无数据通知，退出、超时和进入其他模块均停止", () => {
  const page = mockPage();
  page.state.visible = false;
  page.step();
  page.state.visible = true;
  page.state.role = "教师组";
  page.events.visibilitychange();
  page.step();
  assert.deepEqual(page.messages, []);
  page.state.role = "学生组";
  page.events.changed();
  page.step();
  page.events.changed();
  page.step();
  assert.deepEqual(page.messages, [{ type: "keye-home" }]);
  assert.ok(page.state.disconnected);
  for (const reason of ["pagehide", "timeout", "frame"]) {
    const next = mockPage();
    if (reason === "frame") next.state.frame = true;
    if (reason === "pagehide") next.events.pagehide();
    if (reason === "timeout") next.step(90000);
    next.step();
    assert.deepEqual(next.messages, []);
    assert.ok(next.state.disconnected);
  }
});
