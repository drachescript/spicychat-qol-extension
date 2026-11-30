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
function reportPopupMessage(message) {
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
  try {
    const response = await reportPopupMessage({ type: "DS_REPORT_LINK_GET" });
    if (!response?.ok || !Array.isArray(response.links)) throw new Error("Could not read saved links");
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
    advancedReportList.focus(); advancedReportList.select();
    const ok = document.execCommand?.("copy");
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
