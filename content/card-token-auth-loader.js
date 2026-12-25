// Avoid installing early API/network hooks on per-tab-disabled page loads.
if (!(() => { try {
    if (sessionStorage.getItem("ds-qol-tab-paused-v1") !== "1") return false;
    return !(/dsQol(?:BotStatusWorker|RecommendationWorker|LorebookBackupWorker|ListingRefillWorker|QuickDislikeWorker|QuickLessLikeWorker)=1/i.test(location.search) || /^(?:bot-status|lorebook-backup|recommendation|listing-refill|quick-dislike|less-like)$/.test(String(sessionStorage.getItem("dsQolBackgroundWorkerKind") || "")));
  } catch { return false; } })()) {
(() => {
  "use strict";

  const dislikeParams = new URLSearchParams(location.search || "");
  const dislikeRoute = /^\/chat\/([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})\/?$/i.exec(location.pathname);
  if (dislikeParams.get("dsQuickDislike") === "1" && dislikeRoute &&
      dislikeParams.get("dsQuickBotId")?.toLowerCase() === dislikeRoute[1].toLowerCase() &&
      !!dislikeParams.get("dsQuickJobId")) return;

  // The dedicated owner-editor backup reads native hydrated controls only.
  // Do not start unrelated bridges or settings listeners on every editor load.
  if (/^\/chatbot\/edit\/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\/?$/i.test(location.pathname) &&
      new URLSearchParams(location.search).get("dsQolBotBackupWorker") === "1") return;


  // Keep the MAIN-world auth bridge limited to features that need authenticated
  // SpicyChat API access. Chat/Lorebook editor routes get a very early one-shot
  // start so the bridge cannot miss SpicyChat's first authenticated API request.
  const LOADER_ID = "ds-card-token-main-bridge-loader";
  const CONTROL_EVENT = "ds-qol-card-token-bridge-control-v1";
  const LOREBOOK_EXPORT_WORKER_PARAM = "dsQolLorebookBackupWorker";
  let requested = false;
  let bridgeWanted = false;
  let idleScanEnabled = false;

  function sendControl(enabled) {
    try {
      window.dispatchEvent(new CustomEvent(CONTROL_EVENT, { detail: /Firefox\//i.test(navigator.userAgent||"") && document.documentElement?.getAttribute("data-ds-card-token-json-reads")==="1" ? JSON.stringify({enabled:!!enabled}) : { enabled: !!enabled } }));
    } catch {}
  }

  function inject() {
    if (requested || document.documentElement?.getAttribute("data-ds-card-token-main-bridge") === "2") {
      sendControl(bridgeWanted);
      return;
    }
    const path = "content/card-token-main.js";
    let url = globalThis.DSQBrowserApiCompat?.extensionUrl?.(path);
    // Preserve older Android/WebExtension injectors without the helper.
    if (!url) try { url = globalThis.chrome?.runtime?.getURL?.(path); } catch {}
    if (!url) try { url = globalThis.browser?.runtime?.getURL?.(path); } catch {}
    if (!url) return; // A later settings/route update can retry a missing runtime URL.
    requested = true;
    const script = document.createElement("script");
    script.id = LOADER_ID;
    script.src = url;
    script.async = false;
    script.onload = () => {
      script.remove();
      sendControl(bridgeWanted);
    };
    script.onerror = () => {
      requested = false;
      script.remove();
    };
    const append = () => {
      const root = document.documentElement || document.head || document.body;
      if (!root) return;
      try { root.appendChild(script); }
      catch { requested = false; script.remove(); }
    };
    if (document.documentElement || document.head || document.body) append();
    else document.addEventListener("readystatechange", append, { once: true });
  }

  window.DSCardTokenBridgeLoader = {
    ensure() { bridgeWanted = true; inject(); },
    disable() { bridgeWanted = false; sendControl(false); }
  };

  function isArchiveSetupRoute() {
    try {
      return /^\/lorebook\/create\/?$/i.test(location.pathname) &&
        /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
          new URLSearchParams(location.search).get('dsQolArchiveSetup') ||
          new URLSearchParams(location.search).get('dsQolLorebookClone') ||
          sessionStorage.getItem('dsQolArchiveSetupTokenV1') || '');
    } catch { return false; }
  }

  function isBotProfileRoute() {
    return /^\/(?:[a-z]{2}\/)?chatbot\/[0-9a-f-]{20,}(?:[/?#]|$)/i.test(String(location.pathname || ""));
  }

  function isPersonalListingRoute() { return /^\/(?:[a-z]{2}\/)?(?:discover|recommended-bots|recommendations)?\/?$/i.test(location.pathname); }

  function isChatRoute() {
    return /^\/(?:[a-z]{2}\/)?chat\/[0-9a-f-]{20,}(?:\/[0-9a-f-]{20,})?(?:[/?#]|$)/i.test(String(location.pathname || ""));
  }

  function isChatListRoute() {
    return /^\/(?:[a-z]{2}\/)?chats?\/?$/i.test(String(location.pathname || ""));
  }

  function isPersonaLibraryRoute() {
    return /^\/(?:[a-z]{2}(?:-[a-z0-9]{2,8})?\/)?personas(?:\/(?:create|edit\/[0-9a-f-]{36}))?\/?$/i.test(location.pathname)
      && !new URLSearchParams(location.search).has("dsPersonaRefresh");
  }

  function isFavoritesRoute() {
    return /^\/(?:[a-z]{2}\/)?favorite-bots\/?$/i.test(String(location.pathname || ""));
  }

  function isMyChatbotsRoute() {
    return /^\/(?:[a-z]{2}\/)?my-creations\/chatbots\/?$/i.test(String(location.pathname || ""));
  }

  function isMyLorebooksRoute() {
    return /^\/(?:[a-z]{2}\/)?my-creations\/lorebooks\/?$/i.test(String(location.pathname || ""));
  }

  function isMyCreationsBackupRoute() {
    return isMyChatbotsRoute() || isMyLorebooksRoute();
  }

  function isLorebookEditorRoute() {
    const path = String(location.pathname || "");
    return /^\/(?:[a-z]{2}\/)?lorebook\/edit\/[0-9a-f-]{20,}(?:\/entries)?\/?$/i.test(path) ||
      /^\/(?:[a-z]{2}\/)?lorebook\/[0-9a-f-]{20,}\/edit(?:\/entries)?\/?$/i.test(path);
  }

  function isLorebookBackupWorkerRoute() {
    try {
      return new URLSearchParams(location.search || "").get(LOREBOOK_EXPORT_WORKER_PARAM) === "1";
    } catch {
      return false;
    }
  }

  function isRecommendationWorkerRoute() {
    try { return new URLSearchParams(location.search || "").get("dsQolRecommendationWorker") === "1"; }
    catch { return false; }
  }

  function isBotStatusWorkerRoute() {
    try {
      const params = new URLSearchParams(location.search || "");
      if (params.get("dsQolBotStatusWorker") === "1") {
        try { sessionStorage.setItem("dsQolBackgroundWorkerKind", "bot-status"); } catch {}
        return true;
      }
      return String(sessionStorage.getItem("dsQolBackgroundWorkerKind") || "") === "bot-status";
    } catch {
      return false;
    }
  }

  if (isRecommendationWorkerRoute()) {
    try { document.documentElement?.setAttribute("data-ds-qol-recommendation-worker", "1"); } catch {}
  }
  if (isBotStatusWorkerRoute()) {
    try { document.documentElement?.setAttribute("data-ds-qol-bot-status-worker", "1"); } catch {}
  }
  if (isLorebookBackupWorkerRoute()) {
    try {
      document.documentElement?.setAttribute("data-ds-qol-lorebook-backup-worker", "1");
      sessionStorage.setItem("dsQolBackgroundWorkerKind", "lorebook-backup");
    } catch {}
  }

  function syncFromSettings(settings) {
    const publicArchiveNeedsProfileBridge = !!settings?.botArchiveRememberSeenPublic && isBotProfileRoute();
    // Export can also be opened from the QoL panel even when the title-bar
    // Export button is hidden, so every enabled chat route needs auth capture.
    const chatExportNeedsAuthBridge = isChatRoute();
    const chatListImportNeedsAuthBridge = isChatListRoute();
    const myCreationsBackupNeedsAuthBridge = !!settings?.enableMyCreationsBulkBackup && isMyCreationsBackupRoute();
    // Lorebook editor pages can make the current authenticated /lorebooks/<id>
    // request during React startup. Keep the document-start bridge alive there
    // so private/current Lorebook helpers reuse the exact bearer token SpicyChat
    // itself just used instead of falling back to a cookie-only request.
    const lorebookEditorNeedsAuthBridge = isLorebookEditorRoute();
    const enabled = !!(settings && settings.enabled !== false && (
      (managedNativeHealthEnabled && managedNativeHealthPlatform()) ||
      settings.showCardGreetingTokenInfo ||
      idleScanEnabled ||
      isPersonalListingRoute() ||
      (settings.personalForYouPlacement && settings.personalForYouPlacement !== "native") ||
      publicArchiveNeedsProfileBridge ||
      chatExportNeedsAuthBridge ||
      chatListImportNeedsAuthBridge ||
      (isPersonaLibraryRoute() && ((settings.enablePersonaOrganizer === true && settings.personaOrgLibrary !== false) || settings.personaFullBackupEnabled === true)) ||
      (isFavoritesRoute() && (!!settings.enableFavoritesRecovery || !!settings.enableFavoritesCollectionManager || !!settings.passiveFavoritesIdBackup)) ||
      myCreationsBackupNeedsAuthBridge ||
      lorebookEditorNeedsAuthBridge ||
      isArchiveSetupRoute() ||
      isRecommendationWorkerRoute() ||
      isBotStatusWorkerRoute() ||
      isLorebookBackupWorkerRoute()
    ));
    bridgeWanted = enabled;
    if (enabled) inject();
    else sendControl(false);
  }

  // SpicyChat performs the useful authenticated requests very early during page
  // boot. Start the lightweight MAIN-world bridge immediately on routes that can
  // later need that auth, before waiting for extension settings to hydrate.
  if (isPersonalListingRoute() || isArchiveSetupRoute() || isChatRoute() || isChatListRoute() || isPersonaLibraryRoute() || isFavoritesRoute() || isMyCreationsBackupRoute() || isLorebookEditorRoute() || isLorebookBackupWorkerRoute() || isRecommendationWorkerRoute() || isBotStatusWorkerRoute()) {
    bridgeWanted = true;
    inject();
  }

  const GRANULAR_SETTING_PREFIX = "dsSettingV1:";
  const watchedSettingNames = ["enabled", "showCardGreetingTokenInfo", "deepSleepDisabledFeatures", "botArchiveRememberSeenPublic", "enableMyCreationsBulkBackup", "enableFavoritesRecovery", "enableFavoritesCollectionManager", "passiveFavoritesIdBackup", "personalForYouPlacement", "enablePersonaOrganizer", "personaOrgLibrary", "personaFullBackupEnabled"];
  const watchedSettings = {};
  const MANAGED_HEALTH_FLAG="dsSctNativeHealthEnabledV1";let managedNativeHealthEnabled=false;
  function managedNativeHealthPlatform(){try{return !/Android|iPhone|iPad|iPod/i.test(navigator.userAgent||'')&&/^chrome-extension:\/\/[a-p]{32}\/$/.test(globalThis.chrome?.runtime?.getURL?.('')||'');}catch{return false;}}

  function settingStorageKey(name) { return `${GRANULAR_SETTING_PREFIX}${name}`; }

  function hydrateWatchedSettings(result = {}) {
    const next = { ...(result.settings || {}) };
    for (const name of watchedSettingNames) {
      const key = settingStorageKey(name);
      if (Object.prototype.hasOwnProperty.call(result, key)) next[name] = result[key];
    }
    if(Object.prototype.hasOwnProperty.call(result,MANAGED_HEALTH_FLAG))managedNativeHealthEnabled=result[MANAGED_HEALTH_FLAG]===true;
    idleScanEnabled=result.dsqIdleReadConfigV1?.enabled===true;
    Object.assign(watchedSettings, next);
    return watchedSettings;
  }

  function applyWatchedChanges(changes = {}) {
    let changed = false;
    if(changes.dsqIdleReadConfigV1){idleScanEnabled=changes.dsqIdleReadConfigV1.newValue?.enabled===true;changed=true;}
    if(changes[MANAGED_HEALTH_FLAG]){managedNativeHealthEnabled=changes[MANAGED_HEALTH_FLAG].newValue===true;changed=true;}
    if (changes.settings) { Object.assign(watchedSettings, changes.settings.newValue || {}); changed = true; }
    for (const name of watchedSettingNames) {
      const change = changes[settingStorageKey(name)];
      if (!change) continue;
      if (change.newValue === undefined) delete watchedSettings[name];
      else watchedSettings[name] = change.newValue;
      changed = true;
    }
    return changed;
  }

  const compat = globalThis.DSQBrowserApiCompat;
  void compat?.readLocal?.(["settings", "dsqIdleReadConfigV1", MANAGED_HEALTH_FLAG, ...watchedSettingNames.map(settingStorageKey)]).then(result => {
    if (result) syncFromSettings(hydrateWatchedSettings(result));
  }).catch(() => {});
  compat?.watchLocal?.((changes, area) => {
    if (area !== "local" || !applyWatchedChanges(changes)) return;
    syncFromSettings(watchedSettings);
  });
  // Only a background heartbeat for an explicitly configured managed connection
  // can ask for health. No polling, observer, storage or page navigation here.
  if(managedNativeHealthPlatform()){
    chrome.runtime.onMessage.addListener((m,s,reply)=>{
      if(m?.type!=='DS_SCT_NATIVE_HEALTH_READ'||s?.id!==chrome.runtime.id||s.tab||(s.url&&!s.url.startsWith(chrome.runtime.getURL('')))||(s.origin&&s.origin!==chrome.runtime.getURL('').replace(/\/$/,''))||location.origin!=='https://spicychat.ai'||window.top!==window||!/^[a-f0-9]{64}$/.test(m.expectedHash||''))return false;
      const result=status=>reply({status,observedAt:Date.now()});
      if(!managedNativeHealthEnabled||watchedSettings.enabled===false){result('session-verification-unavailable');return false;}
      try{if(sessionStorage.getItem('dsQolBackgroundWorkerKind')||window.__DSQ_TAB_GATE__?.worker){result('session-verification-unavailable');return false;}}catch{result('session-verification-unavailable');return false;}
      const nav=document.querySelector('[data-testid="Navigation"]');
      if(!nav){result('native-application-not-ready');return false;}
      const account=document.querySelector('[data-testid="UserAccountLink"]');
      if(!account){
        const signIn=[...nav.querySelectorAll('button,a')].some(el=>/^(sign in|log in|login)$/i.test((el.getAttribute('aria-label')||el.textContent||'').trim()));
        result(signIn?'authentication-required':'session-verification-unavailable');return false;
      }
      if(document.documentElement?.getAttribute('data-ds-card-token-main-active')!=='1'){result('session-verification-unavailable');return false;}
      const requestId=crypto.randomUUID(),path=location.pathname;
      let settled=false;
      const finish=status=>{if(settled)return;settled=true;clearTimeout(timer);window.removeEventListener('ds-qol-managed-health-result-v1',receive);result(status);};
      const receive=e=>{let d;try{d=typeof e.detail==='string'?JSON.parse(e.detail):e.detail;}catch{return;}if(d?.requestId!==requestId)return;const status=d.status;finish(location.pathname!==path||!account.isConnected||!['authenticated-operational','authentication-required','unexpected-account','native-website-unavailable','session-verification-unavailable'].includes(status)?'session-verification-unavailable':status);};
      const timer=setTimeout(()=>finish('session-verification-unavailable'),4200);
      window.addEventListener('ds-qol-managed-health-result-v1',receive);
      try{window.dispatchEvent(new CustomEvent('ds-qol-managed-health-read-v1',{detail:JSON.stringify({requestId,expectedHash:m.expectedHash})}));}catch{finish('session-verification-unavailable');}
      return true;
    });
  }
  // Without verifiable settings, retain only the already-required early
  // authenticated route bridge; do not manufacture enabled settings.
})();

}
