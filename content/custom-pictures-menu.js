// Custom Pictures menu and lifecycle; feature-specific panels are registered separately.
if (!window.__DSQ_TAB_GATE__?.paused) {
(() => {
  "use strict";
  const DS = window.DragonScriptQoL;
  const kit = DS?.customPictureKit;
  if (!kit) return;
  let currentTab = "backgrounds";
  async function openMenu(requestedTab) {
    kit.close();
    if (!DS.isSingleChatPage?.()) return false;
    const route = location.pathname;
    try { await kit.loadStore(lastRestoreStatus === "storage-unavailable" || !kit.hasReadyStore()); }
    catch { DS.setQuickStatus?.("Could not load saved pictures. Try opening Custom Pictures again."); return false; }
    if (route !== location.pathname || !DS.isSingleChatPage?.()) return false;
    const tabs = kit.availableTabs();
    if (!tabs.length) return false;
    if (requestedTab && tabs.some(tab => tab.id === requestedTab)) currentTab = requestedTab;
    if (!tabs.some(tab => tab.id === currentTab)) currentTab = tabs[0].id;
    const modal = document.createElement("div"); modal.id = "ds-chat-background-dialog"; modal.className = "ds-chat-background-dialog";
    const backdrop = document.createElement("div"); backdrop.className = "ds-chat-background-backdrop";
    const panel = document.createElement("div"); panel.className = "ds-chat-background-panel";
    panel.setAttribute("role","dialog"); panel.setAttribute("aria-modal","true");
    panel.setAttribute("aria-label","Custom Pictures");
    const navigation = document.createElement("div"); navigation.className = "ds-chat-background-actions";
    navigation.style.cssText = "display:flex;flex-wrap:wrap;gap:6px;margin-bottom:12px";
    for (const tab of tabs) {
      const button = document.createElement("button"); button.type = "button"; button.textContent = tab.label;
      button.setAttribute("aria-pressed",tab.id===currentTab ? "true":"false");
      button.addEventListener("click", () => { currentTab = tab.id; void openMenu(currentTab); });
      navigation.append(button);
    }
    panel.append(navigation);
    const selected = tabs.find(tab => tab.id === currentTab);
    const body = document.createElement("section"); body.dataset.dsPictureTab = selected.id;
    selected.render(body);
    panel.append(body);
    const close = document.createElement("button"); close.type = "button"; close.textContent = "Close Custom Pictures";
    close.addEventListener("click",kit.close); panel.append(close);
    modal.append(backdrop,panel); document.documentElement.append(modal);
    backdrop.addEventListener("click",kit.close);
    return true;
  }
  DS.openCustomPicturesMenu = openMenu;
  DS.hasCustomPictures = () => kit.availableTabs().length > 0;
  const CONTROL_ID = "ds-custom-pictures-button";
  function ensurePictureControl() {
    const old = document.getElementById(CONTROL_ID);
    const active = DS.isSingleChatPage?.() && DS.hasCustomPictures();
    // The compact QoL menu already has this action. Don't add a duplicate.
    if (!active || document.getElementById("ds-android-qol-menu-button")) { old?.remove(); return; }
    const anchor = document.querySelector('[data-testid="ChatTopMenu-MoreButton"], button[aria-label="chat-dropdown"]');
    const wrapper = anchor?.closest("div.relative") || anchor?.parentElement;
    if (!wrapper?.parentElement) { old?.remove(); return; }
    const button = old || document.createElement("button");
    if (!old) {
      button.id = CONTROL_ID; button.type = "button"; button.dataset.dsOwned = "1";
      button.title = "Custom Pictures"; button.setAttribute("aria-label", "Custom Pictures");
      button.textContent = "▧";
      button.style.cssText = "display:inline-flex;align-items:center;justify-content:center;box-sizing:border-box;width:28px;height:28px;flex:0 0 28px;padding:0;border:1px solid currentColor;border-radius:50%;background:transparent;color:inherit;font:16px/1 system-ui;cursor:pointer";
      button.addEventListener("click", () => { void openMenu(); });
    }
    if (button.parentElement !== wrapper.parentElement) wrapper.parentElement.insertBefore(button, wrapper);
  }
  DS.refreshCustomPictureControl = ensurePictureControl;
  let initialApplyToken = 0;
  let initialApplyQueued = false;
  let initialApplyTimer = null;
  let lastAppliedRoute = '';
  let scheduledRefresh = null;
  let scheduledRunning = false;
  let scheduledAgain = false;
  let scheduledRoute = "";
  let lastScheduledFinish = 0;
  const metric = key => { const p = DS.state.runtimePerformance ||= {}; p[key] = Number(p[key] || 0) + 1; };
  let restoreTimer = null;
  let restoreAttempts = 0;
  let lastRestoreStatus = "";
  function cancelRestore(reset = false) {
    clearTimeout(restoreTimer); restoreTimer = null;
    if (reset) { restoreAttempts = 0; lastRestoreStatus = ""; }
  }
  function reportRestore(status) {
    if (lastRestoreStatus === status) return;
    lastRestoreStatus = status;
    if (DS.state) (DS.state.runtimePerformance ||= {}).pictureRestoreStatus = status;
    DS.diagEvent?.("chat-backgrounds", "restore-state", { status });
  }
  function retryRestore(route, token) {
    if (restoreTimer !== null || restoreAttempts >= 3 || document.hidden) return;
    restoreTimer = setTimeout(() => {
      restoreTimer = null;
      if (route !== location.pathname || token !== initialApplyToken || document.hidden || !DS.state?.settings?.enabled) return;
      restoreAttempts++;
      DS.queueChatBackgroundRefresh();
    }, [500, 1500, 3500][restoreAttempts]);
  }
  const applyPicturesNow = async (deferred = false) => {
    const settings = DS.state?.settings || {};
    if (!settings.enabled || !DS.isSingleChatPage?.() || !kit.availableTabs(settings).length) return;
    const route = String(location.pathname || '');
    const token = initialApplyToken;
    const trace = !!DS.isDiagnosticTraceActive?.("normal") || !!settings.performanceDiagnostics;
    const phase = (name, started, kind) => {
      if (!trace) return;
      const ended = performance.now();
      if (kind === "synchronous-call-wall") DS.recordMeasuredSyncWindow?.(`pictures ${name}`, started, ended);
      DS.diagPerformance?.("chat-background-phase", { phase: name, durationMs: Math.round((ended - started) * 100) / 100, timingKind: kind });
    };
    const readAt = trace ? performance.now() : 0;
    try {
      if (deferred && kit.hasReadyStore?.()) metric("pictureReadyStoreSkips");
      else await kit.loadStore();
    }
    catch {
      if (route === location.pathname && token === initialApplyToken) {
        reportRestore("storage-unavailable"); retryRestore(route, token);
      }
      return;
    } finally { phase("picture store load", readAt, "call-and-awaited-wall-not-cpu"); }
    const latest = DS.state?.settings || {};
    if (token !== initialApplyToken || DS.canStartForegroundWork?.() === false || !latest.enabled || !DS.isSingleChatPage?.() || location.pathname !== route || !kit.availableTabs(latest).length) return;
    if (deferred && Date.now() < (DS.optionalChatQuietDeadline?.() || 0)) {
      scheduledAgain = true;
      metric("pictureRefreshQuietDeferrals");
      return;
    }
    const layerAt = trace ? performance.now() : 0;
    const statusPromise = DS.applyBackgroundLayer?.(!!latest.enableChatBackgrounds && kit.isInstalled("chat-backgrounds"));
    phase("background layer initial call", layerAt, "synchronous-call-wall");
    const status = await statusPromise;
    if (status) {
      reportRestore(status);
      if (status === "avatar-unavailable" || status === "waiting-for-body") retryRestore(route, token);
      else { cancelRestore(); restoreAttempts = 0; }
    } else if (latest.enableChatBackgrounds && kit.isInstalled("chat-backgrounds")) reportRestore("module-unavailable");
    if (token !== initialApplyToken || location.pathname !== route || !DS.state?.settings?.enabled) return;
    if (deferred && Date.now() < (DS.optionalChatQuietDeadline?.() || 0)) {
      scheduledAgain = true;
      metric("pictureRefreshQuietDeferrals");
      return;
    }
    const hooksAt = trace ? performance.now() : 0;
    const hooks = () => { for (const apply of kit.applyHooks()) apply(); };
    if (DS.pictureOverrideCore?.withSharedRoots) DS.pictureOverrideCore.withSharedRoots(hooks);
    else hooks();
    phase("picture override hooks", hooksAt, "synchronous-call-wall");
    DS.state.chatBackgroundsWasActive = true;
  };
  DS.applyChatBackgrounds = async ({ deferred = false } = {}) => {
    const settings=DS.state?.settings || {};
    const active=!!(settings.enabled && DS.isSingleChatPage?.() && kit.availableTabs(settings).length);
    if (!active) { DS.removeChatBackgrounds?.(); return; }
    ensurePictureControl();
    // Make a newly visited chat interactive before loading potentially large saved pictures.
    const route = String(location.pathname || '');
    if (lastAppliedRoute !== route) {
      cancelRestore(true);
      clearTimeout(initialApplyTimer);
      initialApplyTimer = null;
      initialApplyQueued = false;
      // A previous chat's picture must not remain behind the next chat.
      DS.removeBackgroundLayer?.();
      DS.removeCharacterPictureOverride?.();
      DS.removePersonaPictureOverride?.();
      lastAppliedRoute = route;
      initialApplyQueued = true;
      const token = ++initialApplyToken;
      initialApplyTimer = setTimeout(() => {
        if (token !== initialApplyToken || location.pathname !== route) return;
        initialApplyTimer = null;
        initialApplyQueued = false;
        DS.queueChatBackgroundRefresh();
      }, 150);
      return;
    }
    if (initialApplyQueued) return;
    await applyPicturesNow(deferred);
  };
  // Critical scheduler only queues this work. User actions may still await
  // applyChatBackgrounds directly; no image work is added to message lanes.
  DS.queueChatBackgroundRefresh = () => {
    const route = location.pathname;
    if (lastAppliedRoute && lastAppliedRoute !== route) {
      // Remove previous-chat pictures immediately, even if the new chat is busy.
      DS.removeChatBackgrounds?.();
    }
    if (scheduledRefresh !== null) {
      if (scheduledRoute === route) { metric("pictureRefreshCoalesces"); return; }
      clearTimeout(scheduledRefresh); scheduledRefresh = null;
    }
    if (scheduledRunning) { scheduledAgain = true; metric("pictureRefreshCoalesces"); return; }
    scheduledRoute = route;
    const quiet = DS.optionalChatQuietDeadline?.() || 0;
    const wait = Math.max(120, quiet - Date.now() + 180,
      lastAppliedRoute === route ? lastScheduledFinish + 900 - Date.now() : 0);
    if (quiet > Date.now()) metric("pictureRefreshQuietDeferrals");
    scheduledRefresh = setTimeout(async () => {
      scheduledRefresh = null;
      if (location.pathname !== route || DS.canStartForegroundWork?.() === false || DS.isQolPausedForTab?.()) return;
      if (document.hidden && DS.state?.settings?.pauseQolInHiddenTabs) return;
      if (Date.now() < (DS.optionalChatQuietDeadline?.() || 0)) { DS.queueChatBackgroundRefresh(); return; }
      // Native editor and generation rendering remain in control; only this
      // scheduler-owned cosmetic refresh waits. Explicit picture actions do not.
      scheduledRunning = true;
      const started = performance.now();
      const token = DS.diagOperationStart?.("chat-backgrounds", "deferred-refresh", { phase: "outside-critical-scheduler" });
      let outcome = "ok", initialSyncCallMs = 0;
      try {
        const result = DS.applyChatBackgrounds({ deferred: true });
        initialSyncCallMs = performance.now() - started;
        await result;
      } catch { outcome = "error"; }
      finally {
        scheduledRunning = false;
        if (!initialApplyQueued) lastScheduledFinish = Date.now();
        DS.diagOperationEnd?.(token, { outcome, meta: { wallMs: performance.now() - started, initialSyncCallMs, timingKind: "async-wall-not-cpu" } });
        if (scheduledAgain) { scheduledAgain = false; DS.queueChatBackgroundRefresh(); }
      }
    }, wait);
  };
  DS.removeChatBackgrounds = () => {
    cancelRestore(true);
    clearTimeout(scheduledRefresh);
    scheduledRefresh = null;
    scheduledAgain = false;
    ++initialApplyToken;
    clearTimeout(initialApplyTimer);
    initialApplyTimer = null;
    initialApplyQueued = false;
    lastAppliedRoute = '';
    lastScheduledFinish = 0;
    document.getElementById(CONTROL_ID)?.remove();
    DS.removeBackgroundLayer?.();
    DS.removeCharacterPictureOverride?.();
    DS.removePersonaPictureOverride?.();
    kit.close();
    if (DS.state) DS.state.chatBackgroundsWasActive=false;
  };
  try {
    chrome.runtime?.onMessage?.addListener((message,_sender,sendResponse) => {
      if (message?.type !== "DS_GET_CHAT_BACKGROUND_MENU_STATE" && message?.type !== "DS_OPEN_CHAT_BACKGROUND_MENU") return false;
      const available=!!(DS.state?.settings?.enabled && DS.isSingleChatPage?.() && kit.availableTabs().length);
      sendResponse({ok:available});
      if (available && message.type==="DS_OPEN_CHAT_BACKGROUND_MENU") openMenu().catch(() => DS.setQuickStatus?.("Could not open Custom Pictures."));
      return false;
    });
  } catch {}
})();
}
