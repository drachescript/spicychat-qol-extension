(() => {
  "use strict";
  // Always loads first, before the optional runtime modules. Reading sessionStorage
  // here is synchronous, so a paused reload never boots the feature modules.
  const KEY = "ds-qol-tab-paused-v1";
  const gate = {
    get paused() { try { return sessionStorage.getItem(KEY) === "1" && !this.worker; } catch { return false; } },
    get worker() {
      try {
        const p=new URLSearchParams(location.search),m=/^\/chat\/([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})\/?$/i.exec(location.pathname);
        if(p.get('dsQuickDislike')==='1'&&m&&p.get('dsQuickBotId')?.toLowerCase()===m[1].toLowerCase()&&p.get('dsQuickJobId'))return true;
        if (/^\/chatbot\/edit\/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\/?$/i.test(location.pathname) && new URLSearchParams(location.search).get("dsQolBotBackupWorker") === "1") return true;
        if (/dsQol(?:BotStatusWorker|RecommendationWorker|LorebookBackupWorker|ListingRefillWorker|QuickDislikeWorker|QuickLessLikeWorker)=1/i.test(location.search)) return true;
        return /^(?:bot-status|lorebook-backup|recommendation|listing-refill|quick-dislike|less-like)$/.test(String(sessionStorage.getItem("dsQolBackgroundWorkerKind") || ""));
      } catch { return false; }
    }
  };
  window.__DSQ_TAB_GATE__ = gate;
  if (!gate.paused) return;
  let globalEnabled = true;
  try {
    void globalThis.DSQBrowserApiCompat?.readLocal?.(["settings", "dsSettingV1:enabled"]).then(data => {
      if (!data) return;
      if (data["dsSettingV1:enabled"] !== undefined) globalEnabled = data["dsSettingV1:enabled"] !== false;
      else globalEnabled = data.settings?.enabled !== false;
    }).catch(() => {});
    const onMessage = (message, _sender, sendResponse) => {
      if (message?.type === "DS_GET_PAGE_DIAGNOSTICS_LIGHT") {
        sendResponse({ ok: true, runtimeReady: false, paused: true,
          startup: { stage: "disabled", updatedAt: Date.now(), errorType: "", missingModules: [] },
          sampleAt: Date.now(), sampleKind: "lightweight-no-dom" });
      } else if (message?.type === "DS_GET_QOL_TAB_STATE") {
        sendResponse({ ok: true, globalEnabled, paused: gate.paused, enabled: globalEnabled && !gate.paused });
      } else if (message?.type === "DS_SET_QOL_TAB_STATE") {
        const enabled = message.enabled !== false;
        try {
          if (enabled) sessionStorage.removeItem(KEY);
          else sessionStorage.setItem(KEY, "1");
        } catch {}
        sendResponse({ ok: true, globalEnabled, paused: !enabled, enabled: globalEnabled && enabled });
        if (enabled) setTimeout(() => { try { location.reload(); } catch {} }, 100);
      }
      return false;
    };
    if (!globalThis.DSQBrowserApiCompat?.listenRuntime?.(onMessage)) {
      // Preserve the original listener path for older WebView injectors.
      const event = globalThis.chrome?.runtime?.onMessage || globalThis.browser?.runtime?.onMessage;
      event?.addListener?.(onMessage);
    }
  } catch {}
})();
