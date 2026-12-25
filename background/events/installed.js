"use strict";
// Feature/event-owned registration; invoked in original order by background-events.js.
function registerQolBackgroundInstalled() {
chrome.runtime.onInstalled.addListener(details => {
  DSQCommunityFeedback.installed(details);
  dsqSctWake();
  dsqSctManagedWake(details?.reason==='update'?'update':'install');
  rememberReleaseNotice(details)
    .catch(() => {})
    .finally(() => {
      if (details?.reason === "install") {
        try {
          chrome.storage.local.set({ dsFirstRunSetupPendingV1: true, dsFirstRunSetupCompletedV1: false, dsFirstRunOptInDefaultsAppliedV1: false }, () => {
            chrome.runtime.openOptionsPage(() => void chrome.runtime.lastError);
          });
        } catch {
          chrome.runtime.openOptionsPage(() => void chrome.runtime.lastError);
        }
      }
    });
  if (details?.reason === "update") {
    // Mark stale, verify, then recover the focused tab after a grace period.
    markOpenSpicyTabsStaleAfterUpdate(
      chrome.runtime.getManifest?.().version || "", details?.previousVersion || ""
    ).then(() => verifyOpenSpicyTabRuntimes()).then(() => autoReloadFocusedStaleTab()).catch(() => {});
  }
  dsqObserveBackgroundTask("installed-auto-afk", syncAutoAfkTabs().finally(() => configureAutoAfkAlarm(false)));
  getDuplicateTabSettings().then(settings => {
    if (settings.enabled !== false && settings.duplicateTabGuardEnabled) return queueDuplicateTabScan({ focusExisting: false });
  }).catch(error => dsqBackgroundTaskFailed("installed-duplicate", error));
  if (dsqBackgroundHasFeature("chat-nudges") && typeof configureChatNudgeAlarm === "function") configureChatNudgeAlarm(true);
  if (dsqBackgroundHasFeature("creator-workspace") && typeof configureCreatorBotWatchAlarm === "function") dsqObserveBackgroundTask("installed-creator-watch", configureCreatorBotWatchAlarm(true));
  initializeHelperLifecycleRecovery();
});
}
