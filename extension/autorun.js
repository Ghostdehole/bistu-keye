"use strict";

// 仅在已授权的顶层页面短暂等候首页渲染。消息不包含正文或个人数据。
(() => {
  if (window !== window.top || location.origin !== "https://jwxt.bistu.edu.cn") return;
  const menu = '[class*="sideMenuRoot"] [class*="menuName"]';
  const shown = node => {
    if (!node.getClientRects().length) return false;
    const style = getComputedStyle(node);
    return style.visibility === "visible" && style.opacity !== "0";
  };
  const label = node => node.innerText.replace(/[\s\uE000-\uF8FF]/gu, "");
  function pageState() {
    if (document.visibilityState !== "visible" || !document.body) return "waiting";
    const entries = Array.from(document.querySelectorAll(menu)).filter(shown);
    const labels = entries.map(label);
    if (!labels.includes("考试与成绩") || !labels.includes("选课与评价")) return "waiting";
    if (entries.some(node => node.closest('[class*="menuSelected"]') && label(node) !== "首页") ||
        Array.from(document.querySelectorAll("iframe")).some(shown)) return "other";
    if (!document.body.innerText.includes("学生组")) return "waiting";
    return labels.includes("首页") || document.body.innerText.includes("学习日程") ? "home" : "waiting";
  }
  let timer, stopped = false;
  const observer = new MutationObserver(check);
  const deadline = setTimeout(stop, 90000);
  function stop() {
    stopped = true;
    clearTimeout(timer);
    clearTimeout(deadline);
    observer.disconnect();
    document.removeEventListener("visibilitychange", check);
    window.removeEventListener("pagehide", stop);
  }
  function check() {
    if (stopped || timer) return;
    timer = setTimeout(() => {
      timer = null;
      const state = pageState();
      if (state === "waiting") return;
      stop();
      if (state === "home" && chrome.runtime?.id) {
        chrome.runtime.sendMessage({ type: "keye-home" }).catch(() => {});
      }
    }, 350);
  }
  window.addEventListener("pagehide", stop, { once: true });
  document.addEventListener("visibilitychange", check);
  observer.observe(document.documentElement, {
    childList: true, subtree: true, characterData: true, attributes: true,
    attributeFilter: ["class", "style", "hidden"]
  });
  check();
})();
