"use strict";
// Feature/event-owned registration; invoked in original order by background-events.js.
function registerQolBackgroundStartup() {
chrome.runtime.onStartup.addListener(() => {
  dsqSctWake();
  dsqSctManagedWake('startup');
  syncAutoAfkTabs().finally(() => configureAutoAfkAlarm(false));
  // Restored/pinned tabs can occasionally survive browser startup without the
  // current content runtime. Detect that case passively and show a reload badge
  // instead of pretending QoL is active or forcing a page reload.
  setTimeout(() => verifyOpenSpicyTabRuntimes().catch(() => {}), 4500);
  getDuplicateTabSettings().then(settings => {
    if (settings.enabled !== false && settings.duplicateTabGuardEnabled) queueDuplicateTabScan({ focusExisting: false });
  });
  if (dsqBackgroundHasFeature("chat-nudges") && typeof configureChatNudgeAlarm === "function") configureChatNudgeAlarm(true);
  if (dsqBackgroundHasFeature("creator-workspace") && typeof configureCreatorBotWatchAlarm === "function") configureCreatorBotWatchAlarm(false).finally(() => queueCreatorBotScan({ force: false, reason: "startup" }));
  initializeHelperLifecycleRecovery();
});
}
