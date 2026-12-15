"use strict";
chrome.action.onClicked.addListener(async (tab) => {
  const ok = tab.url && new URL(tab.url).origin === "https://jwxt.bistu.edu.cn";
  await chrome.tabs.create({
    url: chrome.runtime.getURL("index.html") + (ok ? "#tab-" + tab.id : "#help")
  });
});
