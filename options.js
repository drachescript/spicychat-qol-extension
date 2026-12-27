// Final Options event wiring and startup. Shared config/state load immediately before this script.
// Fail clearly if a partial update left a Settings module missing.
const missingOptionsControllerModules = [
  ["settings/options-runtime-state.js", typeof OPTIONS_PERFORMANCE !== "undefined" && typeof loadedSettingsSnapshot !== "undefined"],
  ["settings/options-feature-presets.js", typeof PRESET_VALUES !== "undefined" && typeof OPTIONAL_FEATURE_KEYS !== "undefined"],
  ["settings/options-bot-metadata.js", typeof BOT_ID_RE !== "undefined" && typeof BOT_SNAPSHOT_FIELDS !== "undefined"],
  ["settings/options-saved-managers-state.js", typeof BOT_STATUS_ARCHIVE_EXPORT_SCHEMA !== "undefined" && typeof savedBotsHubUiState !== "undefined"],
  ["settings/options-chat-bubble-config.js", typeof CHAT_BUBBLE_TEXT_DEFAULTS !== "undefined" && typeof CHAT_BUBBLE_PRESETS !== "undefined"],
  ["settings/options-backup-schema.js", typeof BACKUP_STORAGE_KEYS !== "undefined" && typeof SETTINGS_BACKUP_GROUPS !== "undefined"],
  ["settings/options-ui-config.js", typeof STORAGE_DATASET_DEFS !== "undefined" && typeof CHAT_BUBBLE_FIELD_IDS !== "undefined"],
  ["settings/options-preference-tools.js", typeof setupSettingsPreferenceTools === "function" && typeof recordSettingsPreferenceChanges === "function"]
].filter(([, ready]) => !ready).map(([name]) => name);
if (missingOptionsControllerModules.length) {
  const message = `QoL Settings is missing required file(s): ${missingOptionsControllerModules.join(", ")}. Extract the complete update and reopen Settings.`;
  const notice = document.createElement("p");
  notice.setAttribute("role", "alert");
  notice.textContent = message;
  notice.style.cssText = "color:#ffb4a9;font-weight:600;max-width:80ch";
  (document.querySelector("main > header") || document.body)?.append(notice);
  throw new Error(message);
}












// v0.2.93: Bubble controls are inserted on demand by the Appearance panel.
// Delegation preserves input, preset, and color validation without keeping
// their entire 25 KB panel builder in Settings startup.
const bubbleContrastControlIds = new Set([
  "chatBubbleAiBackground", "chatBubbleAiText", "chatBubbleUserBackground", "chatBubbleUserText"
]);
const bubbleAppearanceControlIds = new Set([
  "chatBubbleAiTextMode", "chatBubbleAiActionMode", "chatBubbleAiDialogueMode",
  "chatBubbleAiDecorationMode", "chatBubbleAiShape", "chatBubbleUserTextMode",
  "chatBubbleUserActionMode", "chatBubbleUserDialogueMode", "chatBubbleUserDecorationMode",
  "chatBubbleUserShape", "alternateDialogueCustomColors"
]);
function activateEditedAppearanceColor(event) {
  const control = event.target;
  if (control?.type !== "color" || !control.id) return;
  const match = /^chatBubble(Ai|User)(Background|Text|ActionText|DialogueText|Border|DecorationColor)$/.exec(control.id);
  if (match) {
    const [, side, field] = match;
    const mode = {Text:"TextMode",ActionText:"ActionMode",DialogueText:"DialogueMode",DecorationColor:"DecorationMode"}[field];
    if (mode && value(`chatBubble${side}${mode}`, "") !== "custom") setControlValue(`chatBubble${side}${mode}`, "custom");
    // Editing a live message color is an explicit request to use QoL colors.
    // Borders and decorations do not require changing native color ownership.
    if (["Background","Text","ActionText","DialogueText"].includes(field) && checked("chatBubblePreferNativeColors")) {
      setControlValue("chatBubblePreferNativeColors", false);
      showSettingsToast("QoL message colors selected; native Appearance color preference turned off.");
    }
    updateAppearanceColorControlStates();
  } else if (["alternateDialogueTextColor","alternateDialogueBackgroundColor","alternateDialogueBorderColor"].includes(control.id)) {
    if (!checked("alternateDialogueCustomColors")) setControlValue("alternateDialogueCustomColors", true);
    updateAppearanceColorControlStates();
  }
}
document.addEventListener("input", event => {
  activateEditedAppearanceColor(event);
  if (bubbleContrastControlIds.has(event.target?.id)) updateBubbleContrastWarnings();
});
document.addEventListener("change", event => {
  activateEditedAppearanceColor(event);
  const id = event.target?.id;
  if (bubbleContrastControlIds.has(id)) updateBubbleContrastWarnings();
  if (bubbleAppearanceControlIds.has(id)) updateAppearanceColorControlStates();
});
document.addEventListener("click", event => {
  const button = event.target?.closest?.("[data-chat-bubble-preset]");
  if (button) applyBubblePreset(button.dataset.chatBubblePreset);
});

$("botBackupToolsEnabled")?.addEventListener("change", event => {
  const parent = event.currentTarget;
  const auto = $("botArchiveOwnEditorBackups");
  if (parent?.checked && parent.dataset.dsAutoBackupDefaultUsed !== "1") {
    parent.dataset.dsAutoBackupDefaultUsed = "1";
    if (auto && !auto.checked) auto.checked = true;
    updateSettingDependencies();
  }
});
$("save")?.addEventListener("click", save);
$("chatNudgeRequestNotifications")?.addEventListener("click", requestChatNudgeNotifications);
$("contextWarningRequestNotifications")?.addEventListener("click", requestContextWarningNotifications);
$("creatorBotRequestNotifications")?.addEventListener("click", requestCreatorBotNotifications);
$("creatorBotWebhookTest")?.addEventListener("click", testCreatorBotWebhook);
$("creatorBotCheckNow")?.addEventListener("click", runCreatorBotWatchNow);
$("creatorBotStatusCenterCheckNow")?.addEventListener("click", runCreatorBotWatchNow);
$("enableCreatorBotNotifications")?.addEventListener("change", () => { renderCreatorBotWatchStatus(); if (savedListsDataLoaded) renderFollowedCreators(); });
$("chatNudgeRefresh")?.addEventListener("click", () => renderChatNudgeManager());
$("autoAfkCheckNow")?.addEventListener("click", runAutoAfkCheckNow);
document.addEventListener("click", async event => {
  const button = event.target?.closest?.("#autoAfkDiscardNow");
  if (!button || button.disabled || button.dataset.dsPlatformUnsupported === "1" || !confirm("Unload eligible inactive SpicyChat tabs now, regardless of idle time? Active, pinned, audible, protected and working tabs stay open. Tabs are not closed.")) return;
  button.disabled = true;
  try {
    if (!await flushSettingsAutosave({force:true})) throw Error("Could not save settings.");
    const result = await runtimeMessage({type:"DS_AUTO_AFK_DISCARD_NOW"});
    if (!result?.ok) throw Error(result?.error || "Discard unavailable");
    renderAutoAfkStatus(result.summary);
  } catch (error) { showSettingsToast(error.message || "Discard unavailable"); }
  finally { button.disabled = false; }
});
$("duplicateTabCheckNow")?.addEventListener("click", runDuplicateTabCheckNow);
installLazyTabCleanupPanel();


// Custom Pictures controls are constructed when their Settings panel opens.
// A single delegated handler survives deferred hydration and DOM replacement.
document.addEventListener("change", event => {
  const target = event.target;
  if (target?.id === "chatBackgroundGlobalUpload") {
    Promise.resolve(importGlobalChatBackground(target.files)).catch(() => {}).finally(() => { target.value = ""; });
  } else if (target?.id === "chatBackgroundFit" || target?.id === "chatBackgroundPosition") {
    renderChatBackgroundOptions();
  }
});
document.addEventListener("click", event => {
  const id = event.target?.closest?.("button")?.id;
  if (id === "useGlobalChatBackgroundUrl") importGlobalChatBackgroundUrl().catch(() => {});
  if (id === "refreshGlobalChatBackgroundUrl") importGlobalChatBackgroundUrl({ refresh: true }).catch(() => {});
  if (id === "clearGlobalChatBackground") clearGlobalChatBackground();
  if (id === "clearPerChatBackgrounds") clearPerChatBackgrounds();
});

$("clearOpened")?.addEventListener("click", clearOpened);
$("exportSettings")?.addEventListener("click", exportSettings);
$("selectActiveUsedExportScopes")?.addEventListener("click", () => selectActiveUsedExportScopes());
$("selectAllExportScopes")?.addEventListener("click", () => document.querySelectorAll("[data-export-scope]").forEach(input => { input.checked = true; }));
$("clearExportScopes")?.addEventListener("click", () => document.querySelectorAll("[data-export-scope]").forEach(input => { input.checked = false; }));
$("backupQuickPresets")?.addEventListener("click", event => {
  const preset = event.target?.closest?.("[data-backup-preset]")?.dataset?.backupPreset;
  const presets = {
    settings: SETTINGS_BACKUP_SCOPE_IDS,
    lists: ["blocked", "notInterested", "favoriteBots", "laterBots", "opened", "favoriteCreators", "followedCreators", "botOrganization", "chatOrganization"],
    creator: ["lorebookBackups", "lorebookStatus", "chatbotLorebookLinks", "botEditorDraftHistory", "botArchive", "characterQolProfiles", "personas", "personaOrganization"],
    pictures: ["localMedia"]
  };
  if (!Object.prototype.hasOwnProperty.call(presets, preset)) return;
  const wanted = new Set(presets[preset]);
  document.querySelectorAll("[data-export-scope]").forEach(input => { input.checked = wanted.has(input.dataset.exportScope); });
});
$("validateImport")?.addEventListener("click", validateImportBackup);
$("previewImport")?.addEventListener("click", previewImportSettings);
document.querySelectorAll("input[name='importMode']").forEach(input => input.addEventListener("change", refreshImportPreviewImpact));
$("selectAllImportScopes")?.addEventListener("click", () => { document.querySelectorAll("[data-import-scope]").forEach(input => { input.checked = true; }); refreshImportPreviewImpact(); });
$("clearImportScopes")?.addEventListener("click", () => { document.querySelectorAll("[data-import-scope]").forEach(input => { input.checked = false; }); refreshImportPreviewImpact(); });
$("importSettings")?.addEventListener("click", importSettings);
$("cancelImportPreview")?.addEventListener("click", cancelImportPreview);
$("activateRestoredSync")?.addEventListener("change", refreshImportPreviewImpact);
$("retryImportAfterRecoveryFailure")?.addEventListener("click", () => importSettings());
$("downloadImportSafetyCopy")?.addEventListener("click", () => {
  if (!pendingImportSafetyDownload) {
    showSettingsToast("No safety-copy data is ready to download yet.");
    return;
  }
  downloadJsonFile(pendingImportSafetyDownload, backupFilename("json").replace("spicychat-qol-backup", "spicychat-qol-pre-import-safety-copy"));
});
$("dismissImportRecoveryActions")?.addEventListener("click", hideImportRecoveryActions);
let optimizeStoredDataStopRequested = false;
let optimizeStoredDataRunning = false;



$("optimizeStoredData")?.addEventListener("click", optimizeStoredData);
$("stopOptimizeStoredData")?.addEventListener("click", () => { optimizeStoredDataStopRequested = true; });
$("refreshStorageUsage")?.addEventListener("click", refreshStorageUsage);
$("checkLocalStorageSizes")?.addEventListener("click", checkLocalStorageSizes);
$("checkOrphanedLocalData")?.addEventListener("click", () => checkOrphanedLocalData().catch(() => showSettingsToast("Local-data check failed.")));
$("createRecoverySnapshot")?.addEventListener("click", createManualRecoverySnapshot);
$("loadRecoverySnapshot")?.addEventListener("click", loadRecoverySnapshotIntoImport);
$("clearRecoverySnapshot")?.addEventListener("click", clearRecoverySnapshot);
$("refreshLocalChangeHistory")?.addEventListener("click", renderLocalChangeHistory);
$("undoLastLocalChange")?.addEventListener("click", undoLatestLocalChange);
$("clearLocalChangeHistory")?.addEventListener("click", clearLocalChangeHistoryFromOptions);
$("cleanLocalData")?.addEventListener("click", cleanLocalData);
$("copyAllSupportInfo")?.addEventListener("click", () => runOptionsDiagnosticsAction("copyAllSupportInfo"));


$("downloadAllSupportInfo")?.addEventListener("click", () => runOptionsDiagnosticsAction("downloadAllSupportInfo"));
$("dsSupportHistoryRefresh")?.addEventListener("click", () => runOptionsDiagnosticsAction("refreshSavedSupportStatus"));
$("dsSupportHistoryClear")?.addEventListener("click", () => runOptionsDiagnosticsAction("clearSavedSupportHistory"));
$("copyDiagnostics")?.addEventListener("click", () => runOptionsDiagnosticsAction("copyDiagnostics"));
$("downloadDiagnostics")?.addEventListener("click", () => runOptionsDiagnosticsAction("downloadDiagnostics"));
$("copyPerformanceReport")?.addEventListener("click", () => runOptionsDiagnosticsAction("copyPerformanceReport"));
$("refreshPerformanceTroubleshooter")?.addEventListener("click", () => runOptionsDiagnosticsAction("refreshPerformanceTroubleshooter"));
$("downloadPerformanceReport")?.addEventListener("click", () => runOptionsDiagnosticsAction("downloadPerformanceReport"));
$("runPerformanceSelfCheck")?.addEventListener("click", () => runOptionsDiagnosticsAction("runPerformanceSelfCheck"));
$("recheckRefreshedSpicyChatTab")?.addEventListener("click", () => runOptionsDiagnosticsAction("recheckRefreshedSpicyChatTab"));
$("downloadPerformanceSelfCheck")?.addEventListener("click", () => runOptionsDiagnosticsAction("downloadPerformanceSelfCheck"));
$("resetPerformanceCounters")?.addEventListener("click", () => runOptionsDiagnosticsAction("resetPerformanceCounters"));
$("releaseOptionsTemporaryMemory")?.addEventListener("click", releaseTemporaryOptionsMemory);
$("refreshLorebookCenter")?.addEventListener("click", () => refreshLorebookCenter().catch(() => showSettingsToast("Could not load Lorebook history.")));
$("scanLorebookAvailability")?.addEventListener("click", () => runLorebookStatusScan({ mode: "all" }).catch(() => showSettingsToast("Lorebook Status scan failed.")));
$("scanUncheckedLorebookAvailability")?.addEventListener("click", () => runLorebookStatusScan({ mode: "unchecked" }).catch(() => showSettingsToast("Lorebook Status scan failed.")));
$("scanStaleLorebookAvailability")?.addEventListener("click", () => runLorebookStatusScan({ mode: "stale" }).catch(() => showSettingsToast("Lorebook Status scan failed.")));
$("stopLorebookAvailabilityScan")?.addEventListener("click", () => {
  lorebookStatusStopRequested = true;
  const status = $("lorebookCenterScanStatus");
  if (status) status.textContent = "Stopping after the current Lorebook check…";
});
$("lorebookStatusScanSpeed")?.addEventListener("change", () => save().catch(() => {}));
$("lorebookStatusStaleDays")?.addEventListener("change", () => { save().catch(() => {}); renderLorebookCenter(); });
$("exportLorebookHistory")?.addEventListener("click", () => exportLorebookHistory().catch(() => showSettingsToast("Could not export Lorebook history.")));
$("exportLorebookArchiveData")?.addEventListener("click", () => exportLorebookArchiveData().catch(() => showSettingsToast("Could not export Lorebook archive data.")));
$("clearLorebookHistory")?.addEventListener("click", () => clearLorebookHistory().catch(() => showSettingsToast("Could not clear Lorebook history.")));
$("lorebookCenterSearch")?.addEventListener("input", () => { lorebookCenterVisibleCount = 20; renderLorebookCenter(); });
$("lorebookCenterStatusFilter")?.addEventListener("change", () => { lorebookCenterVisibleCount = 20; renderLorebookCenter(); });
$("lorebookCenterSortMode")?.addEventListener("change", () => { lorebookCenterVisibleCount = 20; renderLorebookCenter(); });
$("lorebookCenterShowMore")?.addEventListener("click", () => { lorebookCenterVisibleCount += 20; renderLorebookCenter(); });
$("lorebookCenterShowLess")?.addEventListener("click", () => { lorebookCenterVisibleCount = 20; renderLorebookCenter(); });
$("lorebookCenterCollapse")?.addEventListener("click", () => {
  lorebookCenterVisibleCount = lorebookCenterVisibleCount >= 100 ? 20 : 100;
  renderLorebookCenter();
});
$("reduceOptionsAnimations")?.addEventListener("change", () => applyOptionsPerformancePreferences({ reduceOptionsAnimations: checked("reduceOptionsAnimations") }));
$("settingsLayoutPreviewToggle")?.addEventListener("click", () => {
  // Use the same complete appearance-only reset as the Settings layout card.
  $("settingsLayoutLabClassic")?.click();
});
["settingsNavigationStyle", "settingsContentLayout", "settingsPageWidth"].forEach(id => {
  $(id)?.addEventListener("change", () => applyOptionsLayoutPreferences());
});
// Browser-local appearance experiments: no feature autosave, heavy data reads,
// observers, or DOM recreation. One small set of root attributes, on demand.
(function setupSettingsLayoutLab() {
  const host = $("settingsLayoutLab");
  if (!host) return;
  const storageKey = "spicychatQolSettingsLayoutLabV1";
  const defaults = { surface: "default", accent: "default", sticky: false };
  const choices = { surface: ["default", "outline"], accent: ["default", "blue"] };
  const controls = [...host.querySelectorAll("[data-layout-experiment]")];
  const status = $("settingsLayoutLabStatus");
  let state = { ...defaults };
  try {
    const raw = JSON.parse(localStorage.getItem(storageKey) || "null");
    if (raw && typeof raw === "object") {
      for (const [key, allowed] of Object.entries(choices)) if (allowed.includes(raw[key])) state[key] = raw[key];
      state.sticky = raw.sticky === true;
    }
  } catch {}
  function apply() {
    delete document.body.dataset.dsLabDensity;
    for (const control of controls) {
      const key = control.dataset.layoutExperiment;
      if (key === "sticky") control.checked = state.sticky;
      else control.value = state[key];
    }
    for (const key of Object.keys(choices)) {
      if (state[key] === "default") delete document.body.dataset[`dsLab${key[0].toUpperCase()}${key.slice(1)}`];
      else document.body.dataset[`dsLab${key[0].toUpperCase()}${key.slice(1)}`] = state[key];
    }
    document.body.classList.toggle("ds-lab-sticky-ribbon", state.sticky);
  }
  function persist(message) {
    apply();
    try {
      localStorage.setItem(storageKey, JSON.stringify(state));
      if (status) status.textContent = message;
    } catch {
      if (status) status.textContent = "Applied for this session; browser storage unavailable.";
    }
  }
  // Keep local experiments out of the ordinary feature-setting autosave path.
  host.addEventListener("input", event => {
    if (event.target?.dataset?.layoutExperiment) event.stopPropagation();
  });
  host.addEventListener("change", event => {
    const control = event.target;
    const key = control?.dataset?.layoutExperiment;
    if (!key) return;
    event.stopPropagation();
    if (key === "sticky") state.sticky = control.checked;
    else if (choices[key]?.includes(control.value)) state[key] = control.value;
    else return;
    persist("Appearance updated.");
  });
  $("settingsLayoutLabReset")?.addEventListener("click", event => {
    event.stopPropagation(); state = { ...defaults }; persist("Appearance preferences reset.");
  });
  $("settingsLayoutLabClassic")?.addEventListener("click", event => {
    event.stopPropagation();
    state = { ...defaults }; persist("Classic layout restored. Features unchanged.");
    for (const [id, initial] of [["settingsNavigationStyle", "classic"], ["settingsContentLayout", "single"], ["settingsPageWidth", "comfortable"]]) {
      const control = $(id);
      if (!control || control.value === initial) continue;
      control.value = initial;
      control.dispatchEvent(new Event("change", { bubbles: true }));
    }
  });
  const layoutFields = { settingsNavigationStyle: ["classic", "sidebar", "ribbon", "picker", "underline", "pills"], settingsContentLayout: ["single", "adaptive"], settingsPageWidth: ["comfortable", "wide"] };
  $("settingsAppearanceExport")?.addEventListener("click", async () => {
    if (!settingsAutosaveReady) return;
    const text = JSON.stringify({ schema: "dsq-settings-appearance-v1", appearance: { ...state }, layout: Object.fromEntries(Object.keys(layoutFields).map(id => [id, $(id).value])) }, null, 2);
    try { await navigator.clipboard.writeText(text); if (status) status.textContent = "Appearance preset copied. No feature settings included."; }
    catch { if (status) status.textContent = "Clipboard unavailable. Copy the JSON from the text box below."; $("settingsAppearanceJson").value = text; $("settingsAppearanceJson").hidden = false; }
  });
  $("settingsAppearanceImport")?.addEventListener("click", () => {
    if (!settingsAutosaveReady) return;
    const raw = prompt("Paste a QoL Settings appearance preset (JSON). Only appearance will change.");
    if (!raw) return;
    try {
      if (raw.length > 4000) throw new Error("Preset too large.");
      const data = JSON.parse(raw);
      if (data?.schema !== "dsq-settings-appearance-v1" || !data.appearance || !data.layout) throw new Error("Unrecognized appearance preset.");
      if (!choices.surface.includes(data.appearance.surface) || !choices.accent.includes(data.appearance.accent) || typeof data.appearance.sticky !== "boolean" || !Object.entries(layoutFields).every(([id, allowed]) => allowed.includes(data.layout[id]))) throw new Error("Unsupported appearance option.");
      state = { surface: data.appearance.surface, accent: data.appearance.accent, sticky: data.appearance.sticky };
      persist("Appearance applied. Feature settings unchanged.");
      for (const id of Object.keys(layoutFields)) {
        const el = $(id); if (!el || el.value === data.layout[id]) continue;
        el.value = data.layout[id]; el.dispatchEvent(new Event("change", { bubbles: true }));
      }
    } catch (error) { if (status) status.textContent = String(error?.message || error); }
  });
  $("settingsAppearancePreview")?.addEventListener("toggle", event => {
    const list = $("settingsAppearancePreviewList");
    if (!event.currentTarget.open || !list || list.childElementCount) return;
    for (const option of $("settingsNavigationStyle").options) {
      const button = document.createElement("button"); button.type = "button"; button.className = "ds-layout-preview-tile"; button.dataset.previewMode = option.value;
      const image = document.createElement("span"); image.className = "ds-layout-preview-art"; image.setAttribute("aria-hidden", "true");
      const nav = document.createElement("span"); nav.className = "ds-preview-nav";
      for (let i = 0; i < 4; i++) nav.appendChild(document.createElement("i"));
      const content = document.createElement("span"); content.className = "ds-preview-content"; content.append(document.createElement("i"), document.createElement("i"));
      image.append(nav, content); button.append(image, document.createTextNode(option.textContent));
      button.addEventListener("click", () => { if (!settingsAutosaveReady) return; const el = $("settingsNavigationStyle"); el.value = option.value; el.dispatchEvent(new Event("change", { bubbles: true })); }); list.appendChild(button);
    }
  });
  $("settingsLayoutLabOpen")?.addEventListener("click", () => navigateToSettingsCard($("settingsLayoutCard")));
  apply();
})();
for (const id of ["qolInterfaceScale", "settingsReadingFont", "settingsReadingSize", "settingsReadingLineSpacing", "settingsReadingLetterSpacing", "settingsReadingContrast", "settingsReadingLargerControls"]) {
  $(id)?.addEventListener("change", () => applyOptionsAccessibilityPreview(settingsReadingValuesFromControls()));
}
const SETTINGS_READING_PRESETS = {
  default: { settingsReadingFont: "native", settingsReadingSize: 100, settingsReadingLineSpacing: "native", settingsReadingLetterSpacing: "native", settingsReadingContrast: false, settingsReadingLargerControls: false },
  comfort: { settingsReadingFont: "verdana", settingsReadingSize: 110, settingsReadingLineSpacing: "comfortable", settingsReadingLetterSpacing: "slight", settingsReadingContrast: false, settingsReadingLargerControls: false },
  vision: { settingsReadingFont: "arial", settingsReadingSize: 125, settingsReadingLineSpacing: "comfortable", settingsReadingLetterSpacing: "native", settingsReadingContrast: true, settingsReadingLargerControls: true }
};
document.querySelectorAll("[data-settings-reading-preset]").forEach(button => button.addEventListener("click", () => {
  const preset = SETTINGS_READING_PRESETS[button.dataset.settingsReadingPreset];
  if (!preset) return;
  for (const [key, selected] of Object.entries(preset)) {
    if (typeof selected === "boolean") setChecked(key, selected);
    else setValue(key, selected);
  }
  applyOptionsAccessibilityPreview(settingsReadingValuesFromControls());
  const card = $("accessibilityCard");
  if (card) queueSettingsDiffForContainer(card, { delay: 70 });
}));
$("collapseAllSettingsSections")?.addEventListener("click", () => {
  setAllSettingsSectionsCollapsed(true);
  persistAllSettingsSectionStates();
});
$("expandAllSettingsSections")?.addEventListener("click", () => {
  setAllSettingsSectionsCollapsed(false);
  persistAllSettingsSectionStates();
});
$("runSettingsHealthCheck")?.addEventListener("click", () => runSettingsHealthCheck().catch(() => showSettingsToast("Settings health check failed.")));
$("openSaiCompatibilitySetting")?.addEventListener("click", () => revealSettingsTarget("saiToolkitCompatibility"));
$("markUpdatesSeen")?.addEventListener("click", markUpdatesSeen);
$("startFirstRunSetup")?.addEventListener("click", () => {
  setActiveTab("general");
  $("quickSetupCard")?.scrollIntoView({ behavior: "smooth", block: "start" });
});
$("dismissFirstRunNotice")?.addEventListener("click", dismissFirstRunNotice);
$("addOocTemplate")?.addEventListener("click", addOocTemplate);
$("addDefaultOocTemplates")?.addEventListener("click", addDefaultOocTemplates);
$("addBotEditorSnippet")?.addEventListener("click", addBotEditorSnippet);
$("exportBlockedBotsJson")?.addEventListener("click", exportBlockedBotsForAnalysis);
$("addBlockedBot")?.addEventListener("click", () => addManagedBot("blocked"));
$("addNotInterestedBot")?.addEventListener("click", () => addManagedBot("notInterested"));
$("addFavoriteCreator")?.addEventListener("click", addFavoriteCreator);
$("addFollowedCreator")?.addEventListener("click", addFollowedCreator);
[
  "textNormalizationEnabled",
  "normalizeFancyUnicode",
  "normalizePunctuation",
  "normalizeInvisibleCharacters",
  "normalizeDecorativeSymbols",
  "normalizeEmojis",
  "textNormalizationPreviewInput"
].forEach(id => $(id)?.addEventListener("input", updateTextNormalizationPreview));
[
  "textNormalizationEnabled",
  "normalizeFancyUnicode",
  "normalizePunctuation",
  "normalizeInvisibleCharacters",
  "normalizeDecorativeSymbols",
  "normalizeEmojis"
].forEach(id => $(id)?.addEventListener("change", updateTextNormalizationPreview));


// Keep the displayed version available even when a required Settings module is missing.
setVersionText();
const missingSettingsModules = [
  ["settings/options-settings-defaults.js", typeof DEFAULT_SETTINGS !== "undefined"],
  ["settings/options-reading-accessibility.js", typeof applyOptionsAccessibilityPreview === "function"],
  ["settings/options-section-navigation.js", typeof setupCollapsibleSettingsCards === "function" && typeof setupSettingsSectionNavigation === "function"],
  // Tab Cleanup panel code is intentionally deferred; only its loader and
  // shared backup-normalization schema must exist at startup.
  ["settings/options-tab-cleanup-core.js", typeof normalizeTabCleanupSessions === "function" && typeof normalizeTabCleanupTopics === "function"],
  ["settings/options-lazy-tab-cleanup.js", typeof ensureTabCleanupPanelLoaded === "function" && typeof installLazyTabCleanupPanel === "function"],
  ["settings/options-soundscapes.js", typeof normalizeSoundscapeScenes === "function"]
].filter(([, ready]) => !ready).map(([filename]) => filename);
if (missingSettingsModules.length) {
  const message = `QoL Settings could not finish loading. Missing required file(s): ${missingSettingsModules.join(", ")}. Reinstall the complete replacement files for this update and reload Settings.`;
  const notice = document.createElement("p");
  notice.setAttribute("role", "alert");
  notice.style.cssText = "color:#ffb4a9;font-weight:600;max-width:80ch";
  notice.textContent = message;
  document.querySelector("main > header")?.append(notice);
  throw new Error(message);
}

setupOptionsOrganization();
reorderOptionsUi();
setupChatKeyboardBindings();
setupCollapsibleSettingsCards();
setupOptionsPresentationProfiles();
setupCollapsibleSettingsCards();
setupSettingsSectionNavigation();
setupActiveOptionsPanel();

setupBotManagerControls("blocked");
setupBotManagerControls("notInterested");
setupBotManagerControls("later");
setupBotManagerControls("favorite");
setupBotManagerControls("opened");
setupSavedBotsHubControls();
setupFavoriteCreatorControls();
setupFollowedCreatorControls();
setupBotAvailabilityControls();
setupMiniPanelPreview();
setupSettingsToast();
setupSettingDependencies();
setupPlatformCompatibility();
setupAccountSyncFoundation();
setupGithubBackupFoundation();
setupFeaturesIndex();
setupMessageQuickActionGroupToggle();
setupPageIntros();
setupSettingsSearch();
setupPresets();
setupSettingsPreferenceTools();
setupBubbleResetControls();
setupAndroidSettings();
setupBackupFileIo();
setupModerationTermManager();
setupBlockerTester();
setupCreatorBackupManager();
setupControlCenterControls();

const pendingSavedManagerRefreshKinds = new Set();
let savedManagerRefreshTimer = 0;
let blockedManagerRefreshTimer = 0;
let archiveQueueSafetyRefreshTimer = 0;
let externalFeatureIndexRefreshTimer = 0;
function queueExternalFeatureIndexRefresh() {
  if (activeOptionsTab() !== "features") return;
  clearTimeout(externalFeatureIndexRefreshTimer);
  externalFeatureIndexRefreshTimer = setTimeout(() => {
    externalFeatureIndexRefreshTimer = 0;
    if (activeOptionsTab() === "features") DS_FEATURE_INDEX_REFRESH?.();
  }, 120);
}







// Only membership differences for IDs that actually have pending or held work
// need to invalidate eligibility. Metadata-only writes (e.g. recent-seen
// timestamps) must not repeatedly rebuild the Bot Status index.
function botStatusQueueMembershipChanged(changes, targets) {
  if (!targets.size) return false;
  const listKeys = [BLOCKED_BOTS_KEY, NOT_INTERESTED_KEY, FAVORITE_BOTS_KEY, LATER_BOTS_KEY,
    OPENED_KEY, BOT_STATUS_IGNORED_KEY, RECENTLY_SEEN_BOTS_KEY, CREATOR_BOT_WATCH_KEY];
  const relevantIds = (key, raw) => {
    const rows = key === OPENED_KEY || key === BOT_STATUS_IGNORED_KEY ? raw
      : key === RECENTLY_SEEN_BOTS_KEY ? raw?.entries
      : key === CREATOR_BOT_WATCH_KEY ? raw?.recent : raw?.ids;
    const result = new Set();
    for (const row of Array.isArray(rows) ? rows : []) {
      const id = String(row?.id || row || "").trim().toLowerCase();
      if (targets.has(id)) result.add(id);
    }
    return result;
  };
  for (const key of listKeys) {
    const change = changes[key];
    if (!change) continue;
    const oldIds = relevantIds(key, change.oldValue), newIds = relevantIds(key, change.newValue);
    if (oldIds.size !== newIds.size || [...oldIds].some(id => !newIds.has(id))) return true;
  }
  for (const key of [BOT_ORGANIZER_KEY, "botDiscoveryIndexV1", BOT_ARCHIVE_KEY, BOT_UNAVAILABLE_RECOVERY_KEY]) {
    const change = changes[key];
    if (!change) continue;
    const before = change.oldValue?.meta || change.oldValue || {}, after = change.newValue?.meta || change.newValue || {};
    for (const id of targets) {
      const active = entry => !!entry && (key !== BOT_UNAVAILABLE_RECOVERY_KEY || !(Number(entry.recoveredAt) > 0));
      if (active(before[id]) !== active(after[id])) return true;
    }
  }
  return false;
}

chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName !== "local") return;

  // Reuse the existing storage listener to disable Archive send controls when
  // another Settings tab starts/resumes a scan. This is a cheap queue-only UI
  // update while scanning; full snapshot hashing stays deferred.
  if (optionsDataLoaded &&
      (changes[BOT_STATUS_PAUSED_QUEUE_KEY] || changes["botStatusPausedStaleQueueV1"])) {
    savedRecoveryDirty.add("archive-transfer");
    if (!botAvailabilityScanRunning && savedRecoveryActivated.has("status")) savedRecoveryDirty.add("status");
    clearTimeout(archiveQueueSafetyRefreshTimer);
    const runningCheckpoint = [changes[BOT_STATUS_PAUSED_QUEUE_KEY]?.newValue, changes["botStatusPausedStaleQueueV1"]?.newValue]
      .some(queue => queue?.phase === "running" && Array.isArray(queue.ids) && queue.ids.length > 0);
    if (runningCheckpoint) {
      archiveQueueSafetyRefreshTimer = 0;
      for (const id of ["sendBotStatusArchiveChanged", "sendBotStatusArchiveAll", "submitBotStatusArchiveChanged", "submitBotStatusArchiveAll"]) if ($(id)) $(id).disabled = true;
    } else archiveQueueSafetyRefreshTimer = setTimeout(() => {
      archiveQueueSafetyRefreshTimer = 0;
      if (savedRecoveryActivated.has("archive-transfer") && savedRecoveryHostVisible("archive-transfer")) loadAndRenderSavedRecoveryManagers("queue-changed", "archive-transfer").catch(() => {});
      else {
        savedRecoveryDirty.add("archive-transfer");
        for (const id of ["sendBotStatusArchiveChanged", "sendBotStatusArchiveAll", "submitBotStatusArchiveChanged", "submitBotStatusArchiveAll"]) if ($(id)) $(id).disabled = true;
      }
    }, 120);
  }

  const granularSettingChanges = Object.entries(changes || {})
    .map(([key, change]) => [granularSettingName(key), change])
    .filter(([name]) => !!name);
  const settingsChanged = !!changes.settings || granularSettingChanges.length > 0;
  if (changes.settings?.newValue) {
    const next = { ...DEFAULT_SETTINGS, ...(changes.settings.newValue || {}) };
    for (const name of granularSettingsIndexCache) {
      if (Object.hasOwn(loadedSettingsSnapshot, name)) next[name] = loadedSettingsSnapshot[name];
    }
    loadedSettingsSnapshot = next;
  }
  if (granularSettingChanges.length) {
    const next = { ...loadedSettingsSnapshot };
    for (const [name, change] of granularSettingChanges) {
      if (change?.newValue === undefined) { next[name] = DEFAULT_SETTINGS[name]; granularSettingsIndexCache.delete(name); }
      else { next[name] = change.newValue; granularSettingsIndexCache.add(name); }
      // Never turn an incoming echo into an outgoing change. Pending user
      // edits take precedence over a storage event for an older value.
      if (settingsAutosavePending.has(name)) next[name] = settingsAutosavePending.get(name);
    }
    loadedSettingsSnapshot = next;
  }
  if (settingsChanged && optionsDataLoaded) {
    // Synchronize safe, mounted scalar controls to external storage changes.
    // Complex or focused controls may not be safe to replace while editing;
    // guard them against card-wide autosaves until explicitly edited/reloaded.
    const externalNames = new Set(granularSettingChanges.map(([name]) => name));
    if (changes.settings?.newValue) for (const name of Object.keys(changes.settings.newValue)) if (!granularSettingsIndexCache.has(name)) externalNames.add(name);
    for (const name of externalNames) {
      if (settingsAutosavePending.has(name)) continue;
      const control = $(name), nextValue = loadedSettingsSnapshot[name];
      if (control && !settingsAutosaveFlushPromise && document.activeElement !== control &&
          (typeof nextValue === "boolean" && control.type === "checkbox" ||
           (typeof nextValue === "string" || typeof nextValue === "number") &&
           control.matches("select,input:not([type=checkbox]):not([type=radio]),textarea"))) {
        setPageSetting(name, nextValue);
      }
      try {
        if (!control || !storageValueMatches(readSingleSettingFromPage(name), nextValue)) settingsExternallyChangedKeys.add(name);
        else settingsExternallyChangedKeys.delete(name);
      } catch { settingsExternallyChangedKeys.add(name); }
    }
    refreshPlatformCompatibilityUi(loadedSettingsSnapshot);
    queueExternalFeatureIndexRefresh();
    if (activeOptionsTab() === "account") refreshAccountSyncUi().catch(() => {});
  }
  if (changes[QOL_SYNC_STATE_KEY] && optionsDataLoaded && activeOptionsTab() === "account") {
    refreshAccountSyncUi().catch(() => {});
  }

  // Reconsider retained holds when list membership changes. Do not scan or
  // wake uninitialized recovery managers. The existing deferred render lane
  // reconciles queues when the Status controls are visible again.
  if (changes[BOT_STATUS_IGNORED_KEY] && savedListsDataLoaded) {
    setBotStatusIgnoredIds(changes[BOT_STATUS_IGNORED_KEY].newValue);
  }
  if (savedRecoveryDataLoaded && savedRecoveryActivated.has("status") &&
      (botStatusHeldReviewRecordCount || botStatusPendingReviewIds.size) &&
      botStatusQueueMembershipChanged(changes, new Set([...botStatusHeldReviewIds, ...botStatusPendingReviewIds]))) {
    savedRecoveryDirty.add("status");
    if (!botAvailabilityScanRunning && savedRecoverySectionOpen() && savedRecoveryHostVisible("status")) {
      scheduleSavedManagersRefresh(["heldEligibility"]);
    }
  }

  // Bot Status / unavailable-cleanup writes originate from this Options page,
  // whose in-memory stores are already current. Re-normalizing every large
  // changed value and immediately rebuilding all Saved managers was causing a
  // second wave of short UI hangs after the actual storage commit.
  if (Date.now() < Number(botStatusStorageSelfWriteUntil || 0)) {
    const selfWriteKeys = new Set([
      "settings",
      BLOCKED_BOTS_KEY, NOT_INTERESTED_KEY, FAVORITE_BOTS_KEY, LATER_BOTS_KEY,
      OPENED_KEY, OPENED_META_KEY, RECENTLY_SEEN_BOTS_KEY, BOT_ORGANIZER_KEY,
      CREATOR_BOT_WATCH_KEY, QUICK_DISLIKE_BULK_STATE_KEY, QUICK_LESS_LIKE_BULK_STATE_KEY,
      BOT_AVAILABILITY_KEY, BOT_ARCHIVE_KEY, BOT_UNAVAILABLE_RECOVERY_KEY
    ]);
    const keys = Object.keys(changes || {});
    if (keys.length && keys.every(key => selfWriteKeys.has(key) || key.startsWith(GRANULAR_SETTING_PREFIX) || [GRANULAR_SETTINGS_INDEX_KEY, GRANULAR_SETTINGS_MIGRATION_KEY, GRANULAR_SETTINGS_REVISION_KEY, GRANULAR_SETTINGS_LAST_BATCH_KEY].includes(key))) {
      if (changes[BOT_ARCHIVE_KEY]) creatorBackupManagerLoaded = false;
      return;
    }
  }

  if (changes[PENDING_OPTIONS_NAV_KEY]?.newValue && optionsDataLoaded) {
    applyPendingOptionsNavigation(changes[PENDING_OPTIONS_NAV_KEY].newValue).catch(() => {});
  }
  let refreshBlocked = false;
  const savedRefreshKinds = new Set();

  if (changes[QUICK_DISLIKE_HISTORY_KEY]) {
    quickDislikeHistoryState = normalizeQuickDislikeHistory(changes[QUICK_DISLIKE_HISTORY_KEY].newValue);
    // The owner loop updates its status incrementally and renders once at end.
    // Journal + confirmation writes must not rebuild the blocked grid twice.
    if (!blockedBulkDislikeRunning) refreshBlocked = true;
  }

  if (changes[QUICK_DISLIKE_BULK_STATE_KEY]) {
    quickDislikeBulkState = normalizeQuickDislikeBulkState(changes[QUICK_DISLIKE_BULK_STATE_KEY].newValue);
    if (activeOptionsTab() === "blocking") updateBlockedBulkResumeControls();
  }

  if (changes[QUICK_LESS_LIKE_HISTORY_KEY]) {
    quickLessLikeHistoryState = normalizeQuickLessLikeHistory(changes[QUICK_LESS_LIKE_HISTORY_KEY].newValue);
    refreshBlocked = true;
  }

  if (changes[QUICK_LESS_LIKE_BULK_STATE_KEY]) {
    quickLessLikeBulkState = normalizeQuickLessLikeBulkState(changes[QUICK_LESS_LIKE_BULK_STATE_KEY].newValue);
    if (activeOptionsTab() === "blocking") updateBlockedLessLikeResumeControls();
  }

  if (changes[BLOCKED_BOTS_KEY] && blockingDataLoaded) {
    blockedState = normalizeBotStore(changes[BLOCKED_BOTS_KEY].newValue);
    renderAutoBlockMatchCounters();
    refreshBlocked = true;
    if (savedListsDataLoaded) {
      savedRefreshKinds.add("hub");
      savedRefreshKinds.add("opened");
      const cleaned = enforceBlockedPriorityOverOpenedState({ markDirty: false });
      if (cleaned.removed) {
        currentOpened = cleaned.ids;
        openedChatMetaState = cleaned.meta;
        storageSet({
          [OPENED_KEY]: cleaned.ids,
          [OPENED_META_KEY]: cleaned.meta
        }).catch(() => {});
      }
    }
  }

  if (changes[NOT_INTERESTED_KEY] && blockingDataLoaded) {
    notInterestedState = normalizeBotStore(changes[NOT_INTERESTED_KEY].newValue);
    if (savedListsDataLoaded) savedRefreshKinds.add("hub");
  }

  if (changes[OPENED_KEY] && savedListsDataLoaded) {
    currentOpened = Array.isArray(changes[OPENED_KEY].newValue) ? uniqueClean(changes[OPENED_KEY].newValue) : [];
    savedRefreshKinds.add("opened");
    savedRefreshKinds.add("favorite");
    savedRefreshKinds.add("later");
    savedRefreshKinds.add("hub");
    const cleaned = enforceBlockedPriorityOverOpenedState({ markDirty: false });
    if (cleaned.removed) {
      currentOpened = cleaned.ids;
      openedChatMetaState = cleaned.meta;
      storageSet({
        [OPENED_KEY]: cleaned.ids,
        [OPENED_META_KEY]: cleaned.meta
      }).catch(() => {});
    }
  }

  if (changes[OPENED_META_KEY] && savedListsDataLoaded) {
    openedChatMetaState = normalizeMetaStore(changes[OPENED_META_KEY].newValue);
    savedRefreshKinds.add("opened");
    savedRefreshKinds.add("hub");
    const cleaned = enforceBlockedPriorityOverOpenedState({ markDirty: false });
    if (cleaned.removed) {
      currentOpened = cleaned.ids;
      openedChatMetaState = cleaned.meta;
      storageSet({
        [OPENED_KEY]: cleaned.ids,
        [OPENED_META_KEY]: cleaned.meta
      }).catch(() => {});
    }
  }

  if (changes[FAVORITE_BOTS_KEY] && savedListsDataLoaded) {
    favoriteBotState = normalizeBotStore(changes[FAVORITE_BOTS_KEY].newValue);
    savedRefreshKinds.add("favorite");
    savedRefreshKinds.add("later");
    savedRefreshKinds.add("hub");
  }

  if (changes[LATER_BOTS_KEY] && savedListsDataLoaded) {
    laterBotState = normalizeBotStore(changes[LATER_BOTS_KEY].newValue);
    savedRefreshKinds.add("favorite");
    savedRefreshKinds.add("later");
    savedRefreshKinds.add("hub");
  }

  if (changes[FAVORITE_CREATORS_KEY] && savedListsDataLoaded) {
    favoriteCreatorState = normalizeCreatorStore(changes[FAVORITE_CREATORS_KEY].newValue);
    savedRefreshKinds.add("favoriteCreators");
  }

  if (changes[FOLLOWED_CREATORS_KEY] && savedListsDataLoaded) {
    followedCreatorState = normalizeCreatorStore(changes[FOLLOWED_CREATORS_KEY].newValue);
    savedRefreshKinds.add("followedCreators");
  }

  if (changes[CREATOR_BOT_WATCH_KEY]) {
    creatorBotWatchState = normalizeCreatorBotWatchState(changes[CREATOR_BOT_WATCH_KEY].newValue);
    if (savedListsDataLoaded) {
      savedRefreshKinds.add("creatorWatch");
      savedRefreshKinds.add("followedCreators");
      savedRefreshKinds.add("hub");
    } else {
      renderCreatorBotWatchStatus();
    }
  }

  if (changes[CREATOR_BOT_WEBHOOK_KEY]) {
    creatorBotWebhookState = normalizeCreatorBotWebhookConfig(changes[CREATOR_BOT_WEBHOOK_KEY].newValue);
  }

  if (changes[RECENTLY_SEEN_BOTS_KEY] && savedListsDataLoaded) {
    recentlySeenBotState = normalizeRecentlySeenStore(changes[RECENTLY_SEEN_BOTS_KEY].newValue);
    savedRefreshKinds.add("hub");
  }

  if (changes[BOT_ORGANIZER_KEY] && savedListsDataLoaded) {
    botOrganizationState = normalizeBotOrganization(changes[BOT_ORGANIZER_KEY].newValue);
    savedRefreshKinds.add("favorite");
    savedRefreshKinds.add("later");
    savedRefreshKinds.add("hub");
  }

  if (savedRecoveryDataLoadPromise && !savedRecoveryDataLoaded && (changes[BOT_AVAILABILITY_KEY] || changes[BOT_ARCHIVE_KEY] || changes[BOT_UNAVAILABLE_RECOVERY_KEY])) savedRecoveryReadRevision++;

  // IndexedDB recovery stores are lazily loaded. Do not normalize a very
  // large changed payload until the corresponding recovery UI is in use.
  if (changes[BOT_AVAILABILITY_KEY] && savedRecoveryDataLoaded) {
    botAvailabilityState = normalizeBotAvailability(changes[BOT_AVAILABILITY_KEY].newValue);
    savedRefreshKinds.add("availability");
  }

  if (changes[BOT_UNAVAILABLE_RECOVERY_KEY] && savedRecoveryDataLoaded) {
    botUnavailableRecoveryState = normalizeBotUnavailableRecovery(changes[BOT_UNAVAILABLE_RECOVERY_KEY].newValue);
    savedRefreshKinds.add("availability");
  }

  const backupSettings = ["botArchiveOnProfileVisit", "botBackupToolsEnabled", "botArchiveOwnEditorBackups", "lorebookBackupToolsEnabled", "lorebookBackupsEnabled"];
  const backupSettingsChanged = granularSettingChanges.some(([name]) => backupSettings.includes(name)) ||
    (!!changes.settings && backupSettings.some(name => changes.settings.oldValue?.[name] !== changes.settings.newValue?.[name]));
  if (changes[BOT_ARCHIVE_KEY] || changes[LOREBOOK_BACKUPS_KEY]) {
    creatorBackupManagerLoaded = false;
    if (activeOptionsTab() === "bot-tools") loadCreatorBackupManager({ force: true }).catch(() => {});
  } else if (backupSettingsChanged && creatorBackupManagerLoaded) {
    // Changes to the five backup switches update the existing snapshot; an
    // unrelated setting must not re-read thousands of saved bot copies.
    creatorBackupManagerState.settings = { ...DEFAULT_SETTINGS, ...(loadedSettingsSnapshot || {}) };
    if (activeOptionsTab() === "bot-tools") renderCreatorBackupManager();
  }

  if (changes[BOT_ARCHIVE_KEY] && savedRecoveryDataLoaded) {
    botArchiveState = normalizeBotArchive(changes[BOT_ARCHIVE_KEY].newValue);
    // Archive metadata feeds name/image recovery helpers used by saved managers.
    savedRefreshKinds.add("availability");
    savedRefreshKinds.add("opened");
    savedRefreshKinds.add("favorite");
    savedRefreshKinds.add("later");
    savedRefreshKinds.add("hub");
  }

  if (savedRefreshKinds.size) scheduleSavedManagersRefresh([...savedRefreshKinds]);

  if (refreshBlocked && blockingDataLoaded && !blockedBulkDislikeRunning && !blockedBulkLessLikeRunning) {
    scheduleBlockedManagerRefresh();
  }
});

// Favorites → Later uses only verified local writes here. Native Favorites
// are changed later, from the real SpicyChat page, never through an assumed API.
const FAVORITES_COMPLETE_SCAN_KEY = "dsFavoritesScanStateV1";
const FAVORITES_LATER_CLEANUP_KEY = "dsFavoritesLaterCleanupV1";
function laterFavoritesActionStatus(text) {
  const el = $("laterFavoriteActionStatus");
  if (el) el.textContent = text;
}
async function prepareLaterFavoritesCleanup({ moveAll = false } = {}) {
  const buttons = [$("laterMoveCurrentFavorites"), $("laterUnfavoriteOverlap")].filter(Boolean);
  buttons.forEach(button => button.disabled = true);
  try {
    const stored = await storageGet([FAVORITE_BOTS_KEY, LATER_BOTS_KEY, FAVORITES_COMPLETE_SCAN_KEY, FAVORITES_LATER_CLEANUP_KEY]);
    const scan = stored[FAVORITES_COMPLETE_SCAN_KEY];
    if (!scan?.lastCompleteAt || !scan?.count) throw Error("Run a complete Scan Favorites first.");
    const favorites = normalizeBotStore(stored[FAVORITE_BOTS_KEY]);
    const later = normalizeBotStore(stored[LATER_BOTS_KEY]);
    // New scans save the exact IDs. Older v0.2.63 complete scans had only
    // counts; retain compatibility with those already completed scans.
    const completeIds = Array.isArray(scan.ids) && scan.ids.length === scan.count
      ? scan.ids : (favorites.ids || []).filter(id => favorites.meta?.[id]?.favoriteMembership === 'current');
    if (!completeIds.length) throw Error("No confirmed current Favorites saved. Scan Favorites again.");
    if (!Array.isArray(scan.ids) && completeIds.length !== scan.count) {
      throw Error(`Favorite History has ${completeIds.length} current entries, but the complete scan reported ${scan.count}. Run Scan Favorites once more for an exact list.`);
    }
    const laterSet = new Set(later.ids || []);
    const targets = completeIds.filter(id => moveAll || laterSet.has(id));
    const missingFromLater = targets.filter(id => !laterSet.has(id));
    if (!targets.length) { laterFavoritesActionStatus("No current Favorites overlap Later."); return; }
    const intro = moveAll ? `Save ${missingFromLater.length} new bots to Later and prepare to unfavorite ${targets.length} scanned Favorites?` : `Prepare to unfavorite ${targets.length} scanned Favorites that are already in Later?`;
    const accountWarning = Number.isSafeInteger(scan.accountCount) && scan.accountCount > completeIds.length
      ? `\n\nNote: SpicyChat shows ${scan.accountCount} account Favorites, but only ${completeIds.length} were returned by the Chatbots listing. The ${scan.accountCount - completeIds.length} unlisted bots are NOT included or treated as removed.` : '';
    if (!window.confirm(`${intro}${accountWarning}\n\nNo SpicyChat favorites will be changed until you start the native cleanup on the Favorites page.`)) return;
    if (moveAll && missingFromLater.length) {
      // Don't overwrite existing Later dates, notes, or metadata.
      for (const id of missingFromLater) {
        const meta = favorites.meta?.[id] || {};
        later.ids.push(id);
        later.meta[id] = { ...meta, savedAt: Date.now() };
      }
      await storageSet({ [LATER_BOTS_KEY]: later });
      const verified = await storageGet([LATER_BOTS_KEY]);
      const savedIds = new Set(verified[LATER_BOTS_KEY]?.ids || []);
      if (targets.some(id => !savedIds.has(id))) throw Error("Could not verify every Later save. No unfavorite job was started.");
      laterBotState = normalizeBotStore(verified[LATER_BOTS_KEY]);
      renderBotManager("later");
    }
    const prior = stored[FAVORITES_LATER_CLEANUP_KEY];
    const stillActive = prior?.version === 1 && prior.ids?.length &&
      new Set([...(prior.confirmed || []), ...(prior.pending || []), ...(prior.skipped || [])]).size < prior.ids.length;
    if (stillActive && !window.confirm("Replace the existing unfinished Favorites cleanup queue? Previously confirmed removals stay in Favorite History.")) return;
    const job = { version: 1, ids: targets, confirmed: [], pending: [], skipped: [], createdAt: Date.now(), updatedAt: Date.now(), source: moveAll ? 'move-favorites-to-later' : 'later-overlap' };
    await storageSet({ [FAVORITES_LATER_CLEANUP_KEY]: job });
    const savedJob = await storageGet([FAVORITES_LATER_CLEANUP_KEY]);
    if (savedJob[FAVORITES_LATER_CLEANUP_KEY]?.ids?.length !== targets.length) throw Error("Could not verify cleanup queue. No favorites were changed.");
    laterFavoritesActionStatus(`${moveAll ? `Saved ${missingFromLater.length} new bots to Later. ` : ''}Prepared ${targets.length} native unfavorites. Open/refresh Favorites and press Unfavorite Later overlap. You can stop or resume it there.`);
  } catch (error) {
    laterFavoritesActionStatus(`Favorites → Later: ${error?.message || error}`);
  } finally { buttons.forEach(button => button.disabled = false); }
}
$("laterMoveCurrentFavorites")?.addEventListener("click", () => { void prepareLaterFavoritesCleanup({ moveAll: true }); });
$("laterUnfavoriteOverlap")?.addEventListener("click", () => { void prepareLaterFavoritesCleanup({ moveAll: false }); });

setupTabs();
setupMaximumPerformancePreset();
setupSettingsAutosave();


const aboutProjectIcon = document.querySelector('.about-project-icon');
if (aboutProjectIcon) {
  const handleAboutProjectIconError = () => {
    aboutProjectIcon.removeEventListener('error', handleAboutProjectIconError);
    aboutProjectIcon.src = 'icons/icon128.png';
  };
  aboutProjectIcon.addEventListener('error', handleAboutProjectIconError, { once: true });
}

load();

$("refreshPersonalUsage")?.addEventListener("click", refreshPersonalUsageSummary);

try { window.addEventListener("focus", () => refreshOptionsDiagnosticState(true).catch(() => {})); } catch {}
