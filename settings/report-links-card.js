(()=>{
"use strict";
if(!document.getElementById("advancedReportLinks"))return;
const reportLinkKey = "dsReportBotLinksV1";
const advancedReportCount = document.getElementById("advancedReportCount");
const advancedReportList = document.getElementById("advancedReportList");
const advancedReportStatus = document.getElementById("advancedReportStatus");
const advancedReportCopy = document.getElementById("advancedReportCopy");
const advancedReportClear = document.getElementById("advancedReportClear");
let reportLinks = [];
let refreshVersion = 0;
function normalizeReportLinks(value) {
  if (value === undefined) return [];
  if (!Array.isArray(value)) throw Error("Invalid collector storage; saved list unchanged");
  const links = new Set();
  for (const item of value) {
    let url;
    try { url = new URL(String(item).trim()); } catch { throw Error("Unrecognized saved report link; list unchanged"); }
    const match = /^\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?(?:chatbot|chat)\/([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})\/?$/i.exec(url.pathname);
    if (url.protocol !== "https:" || !/^(?:www\.)?spicychat\.ai$/i.test(url.hostname) || url.port || url.username || url.password || !match) throw Error("Unrecognized saved report link; list unchanged");
    links.add("https://spicychat.ai/chatbot/" + match[1].toLowerCase());
  }
  return [...links];
}
function reportPopupMessage(message) {
  if (typeof nativeAndroidOptionsStorage === "function" && nativeAndroidOptionsStorage()) {
    const operation = async () => {
      const result = await storageGetChecked([reportLinkKey]);
      if (!result.ok) throw new Error(result.error || "Collector storage unavailable");
      const value = result.data[reportLinkKey];
      if (value !== undefined && !Array.isArray(value)) throw new Error("Invalid saved collector list");
      const links = normalizeReportLinks(value);
      if (message.type === "DS_REPORT_LINK_GET") return {ok:true,links,count:links.length};
      if (message.type !== "DS_REPORT_LINK_CLEAR") throw new Error("Unsupported collector action");
      if (!await storageSetVerified({[reportLinkKey]:[]})) throw new Error("Clear could not be verified");
      return {ok:true,count:0};
    };
    return navigator.locks?.request ? navigator.locks.request("dsq-android-report-links-v1",operation) : (message.type === "DS_REPORT_LINK_GET" ? operation() : Promise.reject(Error("Collector clear requires shared storage locking")));
  }
  return new Promise((resolve, reject) => {
    let done = false;
    let timeout = 0;
    const finish = (value, error) => {
      if (done) return;
      done = true;
      clearTimeout(timeout);
      if (error) reject(error instanceof Error ? error : new Error(String(error)));
      else resolve(value);
    };
    timeout = setTimeout(() => finish(null, new Error("Collector request timed out")), 10000);
    try {
      let pending;
      try { pending = chrome.runtime.sendMessage(message, value => finish(value, chrome.runtime?.lastError?.message || "")); }
      catch { pending = chrome.runtime.sendMessage(message); }
      if (pending && typeof pending.then === "function") pending.then(finish, error => finish(null, error));
    } catch (error) { finish(null, error); }
  });
}
async function refreshReportLinks() {
  const version = ++refreshVersion;
  try {
    const response = await reportPopupMessage({ type: "DS_REPORT_LINK_GET" });
    if (!response?.ok || !Array.isArray(response.links)) throw new Error("Could not read saved links");
    if (version !== refreshVersion) return;
    reportLinks = response.links;
    advancedReportCount.textContent = `(${reportLinks.length})`;
    advancedReportList.value = reportLinks.join("\n");
    advancedReportCopy.disabled = advancedReportClear.disabled = reportLinks.length === 0;
  } catch (error) { advancedReportStatus.textContent = String(error?.message || error); }
}
advancedReportCopy?.addEventListener("click", async () => {
  if (!reportLinks.length) return;
  const text = reportLinks.join("\n");
  try { await navigator.clipboard.writeText(text); advancedReportStatus.textContent = `Copied ${reportLinks.length} links.`; }
  catch {
    if (typeof nativeAndroidOptionsStorage === "function" && nativeAndroidOptionsStorage() && window.flutter_inappwebview?.callHandler) {
      try {
        const result = await window.flutter_inappwebview.callHandler("copyToClipboard",text);
        if (result?.ok === true) { advancedReportStatus.textContent = `Copied ${reportLinks.length} links.`; return; }
      } catch {}
    }
    advancedReportList.focus(); advancedReportList.select();
    let ok = false; try { ok = document.execCommand?.("copy") === true; } catch {}
    advancedReportStatus.textContent = ok ? "Links copied." : "Select the list and copy it manually.";
  }
});
advancedReportClear?.addEventListener("click", async () => {
  if (!reportLinks.length || !confirm(`Clear all ${reportLinks.length} collected bot links?`)) return;
  advancedReportClear.disabled = true;
  try {
    const response = await reportPopupMessage({ type: "DS_REPORT_LINK_CLEAR" });
    if (!response?.ok) throw new Error(response?.error || "Could not clear links");
    await refreshReportLinks();
    advancedReportStatus.textContent = "List cleared.";
  } catch (error) { advancedReportStatus.textContent = String(error?.message || error); }
  finally { advancedReportClear.disabled = reportLinks.length === 0; }
});
chrome.storage?.onChanged?.addListener((changes, area) => {
  if (area === "local" && changes?.[reportLinkKey] && document.getElementById("advancedReportLinks").open) refreshReportLinks();
});
document.getElementById("advancedReportLinks").addEventListener("toggle",e=>{if(e.target.open)refreshReportLinks();});
document.getElementById("advancedReportRefresh").onclick=refreshReportLinks;
})();
