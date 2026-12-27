if (!window.__DSQ_TAB_GATE__?.paused) {
(() => {
  "use strict";
  const DS = window.DragonScriptQoL;
  if (!DS || DS.state?.qolBackgroundWorker==="bot-backup") return;
  const KEY = "lastSeenQolVersion";
  const LEGACY_VERSION_KEY = "dsLastSeenReleaseVersion";
  const ID = "ds-update-toast";
  // Community reminder usage evidence: only a trusted foreground interaction,
  // at most one accepted signal per UTC day in this document. No event details.
  let feedbackActivityDay = -1, feedbackActivityPending = false;
  function noteFeedbackActivity(event) {
    const day = Math.floor(Date.now()/86400000);
    if (!event.isTrusted || document.hidden || !document.hasFocus() ||
        feedbackActivityDay === day || feedbackActivityPending ||
        DS.state?.settings?.enabled !== true || window.__DSQ_TAB_GATE__?.paused ||
        globalThis.DSQAndroidLifecycle?.managed || /dsQol|ds-research-export|dsQuick/i.test(location.search)) return;
    feedbackActivityPending = true;
    const finish = () => { feedbackActivityDay=day; feedbackActivityPending=false; };
    try {
      const pending=chrome.runtime.sendMessage({type:"DSQ_COMMUNITY_FEEDBACK",action:"activity"},()=>{void chrome.runtime.lastError;finish();});
      if(pending?.then)pending.then(finish,finish);
    }catch{finish();}
  }
  document.addEventListener("pointerup",noteFeedbackActivity,{passive:true,capture:true});
  document.addEventListener("keydown",noteFeedbackActivity,{passive:true,capture:true});

  let updateToastWaiting=false;
  DS.maybeShowUpdateToast = async function maybeShowUpdateToast() {
    if(document.hidden&&!DS.androidLifecycle?.managed){
      if(!updateToastWaiting){
        updateToastWaiting=true;
        const visible=()=>{if(document.hidden)return;updateToastWaiting=false;document.removeEventListener("visibilitychange",visible);if(DS.state?.settings?.enabled!==false&&!DS.isQolPausedForTab?.())void DS.maybeShowUpdateToast().catch(()=>{});};
        document.addEventListener("visibilitychange",visible);
      }
      return;
    }
    const version = chrome.runtime?.getManifest?.().version || "";
    if (!version) return;
    const result = await DS.storageGet?.([KEY, LEGACY_VERSION_KEY]);
    if(document.hidden&&!DS.androidLifecycle?.managed){return DS.maybeShowUpdateToast();}
    const previous = String(result?.[KEY] || result?.[LEGACY_VERSION_KEY] || "");
    if (!previous) {
      await DS.storageSet?.({ [KEY]: version });
      return;
    }
    if (previous === version) return;
    await DS.storageSet?.({ [KEY]: version });
    if (DS.state?.settings?.enabled === false || DS.state?.settings?.showUpdateNotifications === false) return;

    document.getElementById(ID)?.remove();
    const toast = document.createElement("div");
    toast.id = ID;

    const message = document.createElement("div");
    const title = document.createElement("strong");
    title.textContent = `SpicyChat QoL updated to v${version}`;
    const summary = document.createElement("span");
    summary.textContent = "New features, fixes and performance improvements are ready.";
    message.append(title, summary);
    toast.appendChild(message);

    const actions = document.createElement("div");
    actions.className = "ds-update-toast-actions";
    const whatsNew = document.createElement("button"); whatsNew.type = "button"; whatsNew.textContent = "What's new";
    const dismiss = document.createElement("button"); dismiss.type = "button"; dismiss.textContent = "Dismiss";
    whatsNew.addEventListener("click", () => {
      DS.openOptionsTarget?.("changelog");
      toast.remove();
    });
    dismiss.addEventListener("click", () => toast.remove());
    actions.append(whatsNew, dismiss); toast.appendChild(actions); document.documentElement.appendChild(toast);
  };
})();

}
