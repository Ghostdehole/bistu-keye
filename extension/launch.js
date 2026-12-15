"use strict";

const campus = "https://jwxt.bistu.edu.cn";
const assistant = chrome.runtime.getURL("index.html");
const registration = {
  id: "keye-student-home",
  matches: [campus + "/*"],
  js: ["autorun.js"],
  runAt: "document_idle",
  allFrames: false,
  persistAcrossSessions: true
};
function isSchool(url) {
  try { return new URL(url).origin === campus; } catch { return false; }
}
const validTab = tab => Number.isInteger(tab?.id) && tab.id > 0;
const optedIn = () => chrome.permissions.contains({ origins: registration.matches });

// 授权变更、设置页和浏览器启动可能同时触发。串行处理，每次重新核对授权。
async function reconcile() {
  const filter = { ids: [registration.id] };
  const [existing] = await chrome.scripting.getRegisteredContentScripts(filter);
  if (!await optedIn()) {
    if (existing) await chrome.scripting.unregisterContentScripts(filter);
    return;
  }
  if (!existing) {
    await chrome.scripting.registerContentScripts([registration]);
  } else if (existing.runAt !== registration.runAt || existing.allFrames ||
    existing.persistAcrossSessions === false || existing.matches?.length !== 1 ||
    existing.matches[0] !== registration.matches[0] || existing.js?.length !== 1 ||
    existing.js[0] !== registration.js[0]) {
    await chrome.scripting.updateContentScripts([registration]);
  }
}
let queue = Promise.resolve();
function scheduleReconcile() {
  queue = queue.then(reconcile, reconcile);
  return queue;
}
for (const event of [chrome.runtime.onInstalled, chrome.runtime.onStartup,
  chrome.permissions.onAdded, chrome.permissions.onRemoved]) {
  event.addListener(() => { scheduleReconcile().catch(() => {}); });
}

// 只匹配本窗口中与当前来源绑定的助手，不把另一个教务标签页的数据混进来。
async function findHelper(windowId, url) {
  if (chrome.runtime.getContexts) {
    const views = await chrome.runtime.getContexts({ contextTypes: ["TAB"], windowIds: [windowId] });
    return views.find(view => view.documentUrl === url)?.tabId;
  }
  const tabs = await chrome.tabs.query({ windowId });
  return tabs.find(t => t.url === url || t.pendingUrl === url)?.id;
}
async function openHelper(tab, auto) {
  const linked = validTab(tab) && isSchool(tab.url);
  if (auto) {
    const current = await chrome.tabs.get(tab.id);
    if (!linked || !current.active || current.windowId !== tab.windowId ||
        !isSchool(current.url) || !await optedIn()) throw new Error("inactive");
  }
  // A tab ID survives a full navigation. Bind the helper to this browser
  // document, so a new login does not activate a previous session's results.
  let sourceDoc = "";
  if (linked) {
    const [frame] = await chrome.scripting.executeScript({
      target: {tabId: tab.id}, func: () => location.origin
    });
    if (frame?.result !== campus) throw new Error("source changed");
    sourceDoc = frame.documentId || "";
  }
  const url = assistant + (linked ? "#auto-" + tab.id + (sourceDoc ? "/" + sourceDoc : "") : "#help");
  const existing = linked && !sourceDoc ? undefined : await findHelper(tab.windowId, url);
  if (Number.isInteger(existing) && existing > 0) {
    await chrome.tabs.update(existing, { active: true });
    if (linked) {
      // 页面可能还在首次初始化，届时它会自行启动同步。
      await chrome.runtime.sendMessage({ type: "keye-rerun", tabId: tab.id, sourceDoc }).catch(() => {});
    }
    return;
  }
  await chrome.tabs.create({ windowId: tab.windowId, url });
}
const opening = new Map();
function launch(tab, auto) {
  const key = isSchool(tab.url) ? tab.id : "help-" + tab.windowId;
  if (!opening.has(key)) {
    opening.set(key, openHelper(tab, auto).finally(() => opening.delete(key)));
  }
  return opening.get(key);
}
chrome.action.onClicked.addListener(tab => { launch(tab, false).catch(() => {}); });

chrome.runtime.onMessage.addListener((message, sender, respond) => {
  const type = message?.type;
  if (type !== "keye-reconcile" && type !== "keye-home") return false;
  const { tab, url, origin } = sender;
  const trusted = sender.id === chrome.runtime.id && sender.frameId === 0 && validTab(tab) &&
    (!sender.documentLifecycle || sender.documentLifecycle === "active");
  const fromHelper = url?.split("#")[0] === assistant &&
    (!tab?.url || tab.url.split("#")[0] === assistant);
  const fromHome = tab?.active && isSchool(url) && isSchool(tab.url) && (!origin || origin === campus);
  if (!trusted || !(type === "keye-reconcile" ? fromHelper : fromHome)) {
    respond({ ok: false, error: "请从本扩展或当前教务首页操作。" });
    return false;
  }
  const action = type === "keye-reconcile" ? scheduleReconcile() : launch(tab, true);
  action.then(() => respond({ ok: true }), () => respond({ ok: false,
    error: "未能启用自动启动，请检查教务网站的访问权限，或点击扩展图标启动。" }));
  return true;
});
