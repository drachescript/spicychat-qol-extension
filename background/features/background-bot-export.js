"use strict";
// Fresh owner-editor verification for My Creations batch backups.
// Reuses one tab to avoid creating hundreds of concurrent editor windows.
let botExportHelperTabId = 0;
let botExportHelperQueue = Promise.resolve();
let botExportHelperIdleTimer = null;
const BOT_EXPORT_PARAM = "dsQolBotBackupWorker";
const BOT_EXPORT_TAB_IDLE_MS = 15000;
const BOT_EXPORT_ID_RE = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
let botExportCloseGeneration = 0;
let botExportVerifiedSinceRecycle = 0;
const BOT_EXPORT_RECYCLE_COUNT = 8;
const BOT_EXPORT_HEAP_LIMIT = 320 * 1024 * 1024;
const botExportPending = new Set();
function botExportSourcePath(url) {
  try {
    const u=new URL(String(url||""));
    return u.protocol==="https:" && /^(?:www\.)?spicychat\.ai$/i.test(u.hostname) &&
      /^\/(?:[a-z]{2}\/)?my-creations\/chatbots\/?$/i.test(u.pathname);
  } catch {return false;}
}
function cancelFreshBotEditor(tabId,runId) {
  let count=0;
  for(const job of botExportPending){
    if(job.sourceTabId===tabId && job.runId===runId){job.cancel();count++;}
  }
  return {ok:true,cancelled:count};
}
async function botExportSourceValid(job) {
  if(job.cancelled)return false;
  const tab=await tabsGet(job.sourceTabId);
  return !job.cancelled && botExportSourcePath(tab?.url) && (!tab?.pendingUrl || botExportSourcePath(tab.pendingUrl));
}
function botExportCancelledResult(){return {ok:false,cancelled:true,error:"Owner editor backup cancelled or source page left."};}

function botExportUrl(id) {
  return `https://spicychat.ai/chatbot/edit/${encodeURIComponent(id)}?${BOT_EXPORT_PARAM}=1`;
}
function isBotExportWorkerUrl(rawUrl) {
  try {
    const u = new URL(String(rawUrl || ""));
    return u.protocol === "https:" && u.hostname.replace(/^www\./, "") === "spicychat.ai" &&
      /^\/chatbot\/edit\/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\/?$/i.test(u.pathname) &&
      u.searchParams.get(BOT_EXPORT_PARAM) === "1";
  } catch { return false; }
}
function reusableBotExportTab(tab) {
  if (!tab?.id || tab.active || tab.pinned || tab.discarded) return false;
  // A pending navigation to an ordinary page transfers ownership back to the user.
  return isBotExportWorkerUrl(tab.url || tab.pendingUrl) && (!tab.pendingUrl || isBotExportWorkerUrl(tab.pendingUrl));
}
function validBotExportTab(tab, id) {
  try {
    const target = new URL(botExportUrl(id));
    const current = new URL(String(tab?.url || ""));
    const pending = tab?.pendingUrl ? new URL(String(tab.pendingUrl)) : null;
    const matches = url => isBotExportWorkerUrl(url.href) &&
      url.pathname.replace(/\/+$/, "") === target.pathname && url.searchParams.get(BOT_EXPORT_PARAM) === "1";
    return matches(current) && (!pending || matches(pending));
  } catch { return false; }
}
async function closeBotExportTab(generation = botExportCloseGeneration) {
  if (generation !== botExportCloseGeneration) return;
  if (botExportHelperIdleTimer) clearTimeout(botExportHelperIdleTimer);
  botExportHelperIdleTimer = null;
  const id = botExportHelperTabId;
  const tab = id ? await tabsGet(id) : null;
  if (generation !== botExportCloseGeneration || botExportHelperTabId !== id) return;
  botExportHelperTabId = 0;
  botExportVerifiedSinceRecycle = 0;
  if (reusableBotExportTab(tab)) await tabsRemove(id);
}
function scheduleBotExportClose() {
  if (botExportHelperIdleTimer) clearTimeout(botExportHelperIdleTimer);
  const generation = ++botExportCloseGeneration;
  botExportHelperIdleTimer = setTimeout(() => { closeBotExportTab(generation).catch(() => {}); }, BOT_EXPORT_TAB_IDLE_MS);
}
async function requestFreshBotEditor(message, job) {
  if(!await botExportSourceValid(job))return botExportCancelledResult();
  const id = String(message?.id || "").trim().toLowerCase();
  if (!BOT_EXPORT_ID_RE.test(id)) return { ok: false, error: "Invalid owned chatbot ID." };
  job.started=true;
  if (botExportHelperIdleTimer) clearTimeout(botExportHelperIdleTimer);
  botExportHelperIdleTimer = null;
  ++botExportCloseGeneration;
  const url = botExportUrl(id);
  let tab = botExportHelperTabId ? await tabsGet(botExportHelperTabId) : null;
  if (!reusableBotExportTab(tab)) {
    // An MV3 worker can restart between records. Recover an inactive marked editor only.
    const existing = (await tabsQuery({url:["https://spicychat.ai/chatbot/edit/*","https://www.spicychat.ai/chatbot/edit/*"]})).find(reusableBotExportTab);
    tab = existing || null;
    botExportHelperTabId = tab?.id || 0;
  }
  if(!await botExportSourceValid(job))return botExportCancelledResult();
  if (!tab) {
    qolBackgroundTrace?.("worker", "bot-backup", { action: "helper-created", source: "editor", routeType: "bot-editor" });
    const created = await tabsCreate({ url, active: false });
    if (!created.ok || !created.tab?.id) return { ok: false, error: created.error || "Could not open owner editor helper." };
    tab = created.tab;
    botExportHelperTabId = tab.id;
  } else if (!validBotExportTab(tab, id)) {
    qolBackgroundTrace?.("worker", "bot-backup", { action: "helper-navigation", source: "editor", routeType: "bot-editor" });
    const moved = await tabsUpdate(tab.id, { url, active: false });
    if (!moved.ok) return { ok: false, error: moved.error || "Could not navigate owner editor helper." };
  }
  const tabId = botExportHelperTabId;
  const jobStartedAt = Date.now();
  const deadline = Date.now() + 75000;
  let readyAt = 0;
  while (Date.now() < deadline) {
    if(!await botExportSourceValid(job))return botExportCancelledResult();
    tab = await tabsGet(tabId);
    if (!tab) throw new Error("Owner editor helper tab closed before verification.");
    if (tab.active || tab.pinned || (tab.pendingUrl && !isBotExportWorkerUrl(tab.pendingUrl)) ||
        (tab.status === "complete" && !tab.pendingUrl && !isBotExportWorkerUrl(tab.url))) {
      botExportHelperTabId = 0;
      return { ok: false, error: "Owner editor helper was opened or navigated by the user; retry the backup." };
    }
    if (!validBotExportTab(tab, id) || tab.status !== "complete") {
      readyAt = 0;
      await new Promise(resolve => setTimeout(resolve, 250));
      continue;
    }
    if (!readyAt) readyAt = Date.now();
    if (Date.now() - readyAt < 350) {
      await new Promise(resolve => setTimeout(resolve, 150));
      continue;
    }
    // Explicit cancel wakes this wait immediately. A disappearing source page
    // is checked while the native editor responds; no new capture is issued.
    let sourceWatch;
    const leftSource=new Promise(resolve=>{
      const check=async()=>{
        const valid=await botExportSourceValid(job).catch(()=>false);
        if(sourceWatch===null)return;
        if(!valid){job.cancel();resolve(null);return;}
        sourceWatch=setTimeout(check,500);
      };
      sourceWatch=setTimeout(check,500);
    });
    let response;
    try {response=await Promise.race([tabsSendMessageWithTimeout(tabId,{type:"DS_BOT_EXPORT_RUN",id},33000),job.stop,leftSource]);}
    finally{clearTimeout(sourceWatch);sourceWatch=null;}
    if(!await botExportSourceValid(job) || response===null && job.cancelled)return botExportCancelledResult();
    if (response?.ok && response.id === id && response.fields) {
      if(!await botExportSourceValid(job))return botExportCancelledResult();
      const confirmed = await tabsGet(tabId);
      if(job.cancelled)return botExportCancelledResult();
      if (!reusableBotExportTab(confirmed) || !validBotExportTab(confirmed, id)) {
        botExportHelperTabId = 0;
        return { ok: false, error: "Owner editor helper changed during verification; retry the backup." };
      }
      qolBackgroundTrace?.("worker", "bot-backup", { action: "verified-editor-fields", durationMs: Date.now() - jobStartedAt, status: "verified" });
      botExportVerifiedSinceRecycle++;
      const heap = Number(response.workerHeapBytes);
      delete response.workerHeapBytes;
      if (botExportVerifiedSinceRecycle >= BOT_EXPORT_RECYCLE_COUNT || heap >= BOT_EXPORT_HEAP_LIMIT) {
        qolBackgroundTrace("worker", "bot-backup", {action:"helper-recycle", reason:heap >= BOT_EXPORT_HEAP_LIMIT ? "heap-budget" : "reuse-budget", verifiedCount:botExportVerifiedSinceRecycle});
        await closeBotExportTab();
      }
      return response;
    }
    if (response && response.retryable === false) return response;
    if (response?.error && !response.retryable) return response;
    readyAt = 0;
    await new Promise(resolve => setTimeout(resolve, 400));
  }
  qolBackgroundTrace?.("worker", "bot-backup", { action: "editor-verification-timeout", durationMs: Date.now() - jobStartedAt, status: "timeout" });
  return { ok: false, error: "Owner editor helper could not verify current fields before timeout." };
}
function queueFreshBotEditor(message, sourceTabId) {
  const runId=String(message?.runId||"");
  if(!Number.isInteger(sourceTabId)||sourceTabId<=0||!BOT_EXPORT_ID_RE.test(runId))return Promise.resolve({ok:false,error:"Missing backup run identity."});
  let stop;
  const job={sourceTabId,runId,cancelled:false,stop:new Promise(resolve=>{stop=resolve;}),cancel(){this.cancelled=true;stop(null);}};
  botExportPending.add(job);
  const task = async () => {
    let result;
    try {result=await requestFreshBotEditor(message,job);return result;}
    catch(error){result={ok:false,error:error?.message||String(error)};return result;}
    finally{
      botExportPending.delete(job);
      // Failed/aborted verification must not retain a potentially bloated
      // renderer or overlapping capture poll for the next job. User-owned
      // (active, pinned or navigated away) tabs still cannot be closed.
      if(job.started && (job.cancelled || result?.ok!==true)){
        qolBackgroundTrace?.("worker","bot-backup",{action:"helper-recycle",reason:job.cancelled||result?.cancelled?"cancelled":"verification-failed"});
        await closeBotExportTab().catch(()=>{});
      }else if(job.started && botExportHelperTabId)scheduleBotExportClose();
    }
  };
  const next=botExportHelperQueue.then(task,task);
  botExportHelperQueue=next.catch(()=>{});
  return next;
}
