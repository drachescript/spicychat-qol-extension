// Restrict intrinsic popup sizing changes to Firefox; Chrome remains unchanged.
if (/Firefox\/|FxiOS\//i.test(navigator.userAgent || '')) {
  document.documentElement.classList.add('ds-firefox-popup');
}
const RELEASE_NOTICE_KEY = "dsReleaseNotice";
const STALE_RUNTIME_TABS_KEY = "dsQolStaleRuntimeTabsV1";
const LAST_SEEN_VERSION_KEY = "dsLastSeenReleaseVersion";
const FAVORITE_CREATORS_KEY = "favoriteCreators";
const FOLLOWED_CREATORS_KEY = "followedCreators";
const FAVORITE_BOTS_KEY = "favoriteBots";
const LATER_BOTS_KEY = "laterBots";
const BOT_ORGANIZER_KEY = "botOrganization";
const NOT_INTERESTED_KEY = "notInterestedBots";
const PERSONAS_KEY = "personas";
const LEGACY_PERSONAS_KEY = "savedPersonas";
const OOC_TEMPLATES_KEY = "oocTemplates";
const GENERATION_PROFILES_KEY = "generationProfiles";
const GRANULAR_SETTING_PREFIX = "dsSettingV1:";
const GRANULAR_SETTINGS_INDEX_KEY = "dsSettingsIndexV1";
const GRANULAR_SETTINGS_MIGRATION_KEY = "dsGranularSettingsV1";
let granularSettingsIndexCache = new Set();

const DEFAULT_SETTINGS = {
  enabled: true,
  globalNsfwMode: "ignore",
  hidePremium: false,
  hideFloatingPremiumPopups: false,
  hideNotifications: false,
  hideOpenedChats: false,
  showQuickPanel: false,
  quickPanelEnabledByDefaultInTab: false,
  popupShowNsfwStatus: true,
  popupShowOpenedCount: false,
  popupShowBlockedCount: false,
  popupShowStorageDetails: false,
  showBulkChatResearchExport: false
};

function settingStorageKey(name) {
  return `${GRANULAR_SETTING_PREFIX}${String(name || "").trim()}`;
}

async function storageGet(keys) {
  const requested = typeof keys === "string" ? [keys] : (Array.isArray(keys) ? keys : null);
  const wantsSettings = keys == null || requested?.includes("settings");
  const relevantNames = Object.keys(DEFAULT_SETTINGS);
  const extra = wantsSettings ? [GRANULAR_SETTINGS_INDEX_KEY, ...relevantNames.map(settingStorageKey)] : [];
  const readKeys = keys == null ? null : [...new Set([...(requested || []), ...extra])];
  const result = await new Promise(resolve => chrome.storage.local.get(readKeys, resolve));
  if (!wantsSettings) return result || {};
  const data = result || {};
  const merged = data.settings && typeof data.settings === "object" ? { ...data.settings } : {};
  for (const name of relevantNames) {
    const storageKey = settingStorageKey(name);
    if (Object.prototype.hasOwnProperty.call(data, storageKey)) merged[name] = data[storageKey];
    delete data[storageKey];
  }
  granularSettingsIndexCache = new Set(Array.isArray(data[GRANULAR_SETTINGS_INDEX_KEY]) ? data[GRANULAR_SETTINGS_INDEX_KEY] : []);
  data.settings = merged;
  delete data[GRANULAR_SETTINGS_INDEX_KEY];
  return data;
}

async function storageSet(obj) {
  const payload = obj && typeof obj === "object" ? { ...obj } : {};
  const patch = payload.settingsPatch && typeof payload.settingsPatch === "object"
    ? payload.settingsPatch
    : (payload.settings && typeof payload.settings === "object" ? payload.settings : null);
  delete payload.settingsPatch;
  delete payload.settings;
  if (patch) {
    const latest = await new Promise((resolve, reject) => chrome.storage.local.get([GRANULAR_SETTINGS_INDEX_KEY], result =>
      chrome.runtime.lastError ? reject(Error(chrome.runtime.lastError.message)) : resolve(result || {})));
    if (Object.hasOwn(latest, GRANULAR_SETTINGS_INDEX_KEY) && !Array.isArray(latest[GRANULAR_SETTINGS_INDEX_KEY])) throw Error("Invalid settings index");
    granularSettingsIndexCache = new Set([...(latest[GRANULAR_SETTINGS_INDEX_KEY] || []), ...granularSettingsIndexCache]);
    let indexChanged = false;
    for (const [name, value] of Object.entries(patch)) {
      payload[settingStorageKey(name)] = value;
      if (!granularSettingsIndexCache.has(name)) { granularSettingsIndexCache.add(name); indexChanged = true; }
    }
    if (indexChanged) payload[GRANULAR_SETTINGS_INDEX_KEY] = [...granularSettingsIndexCache].sort();
    payload[GRANULAR_SETTINGS_MIGRATION_KEY] = true;
  }
  return new Promise(resolve => chrome.storage.local.set(payload, resolve));
}


function storageRemove(keys) {
  return new Promise(resolve => chrome.storage.local.remove(keys, resolve));
}

function storageBytesInUse() {
  return new Promise(resolve => {
    try {
      if (typeof chrome.storage.local.getBytesInUse !== "function") {
        resolve(null);
        return;
      }
      chrome.storage.local.getBytesInUse(null, bytes => {
        if (chrome.runtime.lastError) resolve(null);
        else resolve(Number(bytes) || 0);
      });
    } catch {
      resolve(null);
    }
  });
}

function uniqueCount(values) {
  return new Set((Array.isArray(values) ? values : []).map(value => String(value || "").trim()).filter(Boolean)).size;
}

function botStoreCount(store) {
  return uniqueCount([...(store?.ids || []), ...(store?.names || [])]);
}

async function markCurrentReleaseSeen() {
  const version = chrome.runtime.getManifest?.().version || "";
  if (version) await storageSet({ [LAST_SEEN_VERSION_KEY]: version });
  await storageRemove(RELEASE_NOTICE_KEY);
}

function getActiveTab() {
  return new Promise(resolve => {
    chrome.tabs.query(
      {
        active: true,
        currentWindow: true
      },
      tabs => resolve(tabs[0] || null)
    );
  });
}

function sendToActiveTab(message) {
  return new Promise(async resolve => {
    const tab = await getActiveTab();

    if (!tab?.id) {
      resolve(null);
      return;
    }

    chrome.tabs.sendMessage(
      tab.id,
      message,
      response => {
        if (chrome.runtime.lastError) {
          resolve(null);
          return;
        }

        resolve(response || null);
      }
    );
  });
}


async function openOptionsTarget(target, query = "") {
  const tab = await getActiveTab();
  const safeTarget = String(target || "general").replace(/[^a-z0-9-]/gi, "") || "general";
  const safeQuery = String(query || "").trim().slice(0, 180);
  const directUrl = chrome.runtime.getURL(`options.html${safeQuery ? `?search=${encodeURIComponent(safeQuery)}` : ""}#${safeTarget}`);

  return new Promise(resolve => {
    let settled = false;
    let directStarted = false;
    let timer = 0;
    const finish = value => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(!!value);
    };
    const directFallback = () => {
      if (directStarted || settled) return;
      directStarted = true;
      try {
        chrome.tabs.create({ url: directUrl }, created => {
          let failed = false;
          try { failed = !!chrome.runtime.lastError; } catch {}
          if (created && !failed) {
            finish(true);
            return;
          }
          try {
            chrome.runtime.openOptionsPage(() => finish(!chrome.runtime.lastError));
          } catch {
            finish(false);
          }
        });
      } catch {
        try { chrome.runtime.openOptionsPage(() => finish(!chrome.runtime.lastError)); }
        catch { finish(false); }
      }
    };

    try {
      chrome.runtime.sendMessage(
        { type: "DS_OPEN_OPTIONS_TARGET", target: safeTarget, query: safeQuery, tabId: tab?.id || null },
        response => {
          let failed = false;
          try { failed = !!chrome.runtime.lastError; } catch {}
          if (!failed && response?.ok) finish(true);
          else directFallback();
        }
      );
    } catch {
      directFallback();
    }
    timer = setTimeout(directFallback, 800);
  });
}

function contextButton(label, handler) {
  const button = document.createElement("button");
  button.type = "button";
  button.textContent = label;
  button.addEventListener("click", handler);
  return button;
}

function renderContextActions(pageInfo) {
  const host = document.getElementById("contextActions");
  const title = document.getElementById("contextActionsTitle");
  const buttons = document.getElementById("contextActionButtons");
  if (!host || !title || !buttons || !pageInfo?.ok) {
    if (host) host.hidden = true;
    return;
  }

  const actions = [];
  const add = (label, target, query = "") => actions.push(contextButton(label, async () => {
    await openOptionsTarget(target, query);
    window.close();
  }));

  if (pageInfo.isSingleChatPage) {
    title.textContent = "Current chat";
    actions.push(contextButton("Command palette", async () => {
      await sendToActiveTab({ type: "DS_OPEN_COMMAND_PALETTE" });
      window.close();
    }));
    add("Chat tools", "chat-ui");
    add("Control Center", "control");
  } else if (pageInfo.isChatbotEditor) {
    title.textContent = "Chatbot editor";
    add("Creator tools", "bot-tools");
    add("Backup manager", "bot-tools", "backup manager");
    add("Creation Audit", "bot-tools", "creation audit");
  } else if (pageInfo.isLorebookEditor || pageInfo.isLorebookEntriesPage) {
    title.textContent = "Lorebook";
    add("Creator tools", "bot-tools");
    add("Wiki importer", "bot-tools", "wiki web lorebook import");
    add("Control Center", "control");
  } else if (pageInfo.isChatListPage) {
    title.textContent = "Chats";
    add("Chat List tools", "chat-list");
    add("Control Center", "control");
  } else {
    title.textContent = "This SpicyChat page";
    actions.push(contextButton("Command palette", async () => {
      await sendToActiveTab({ type: "DS_OPEN_COMMAND_PALETTE" });
      window.close();
    }));
    add("Discovery & Filters", "blocking");
    add("Control Center", "control");
  }

  buttons.replaceChildren(...actions);
  host.hidden = !actions.length;
}

function setVersionLabel() {
  const versionEl =
    document.getElementById("version");

  if (!versionEl) return;

  const version =
    chrome.runtime.getManifest?.().version || "";

  versionEl.textContent =
    version ? `v${version}` : "";
}

function renderResearchExportShortcut(settings) {
  const button = document.getElementById("openResearchExport");
  if (!button) return;
  const profile = window.__DSQ_BUILD_PROFILE__;
  const installed = !profile?.generated || (Array.isArray(profile.features)
    ? profile.features.includes("bulk-chat-research")
    : !Array.isArray(profile.bundles) || profile.bundles.includes("chatList"));
  button.hidden = !installed || settings.enabled !== true || settings.showBulkChatResearchExport !== true;
}

async function load() {
  setVersionLabel();

  const result =
    await storageGet([
      "settings",
      "openedChats",
      "blockedBots",
      NOT_INTERESTED_KEY,
      FAVORITE_CREATORS_KEY,
      FOLLOWED_CREATORS_KEY,
      FAVORITE_BOTS_KEY,
      LATER_BOTS_KEY,
      BOT_ORGANIZER_KEY,
      PERSONAS_KEY,
      LEGACY_PERSONAS_KEY,
      OOC_TEMPLATES_KEY,
      GENERATION_PROFILES_KEY,
      RELEASE_NOTICE_KEY,
      STALE_RUNTIME_TABS_KEY
    ]);

  const settings = {
    ...DEFAULT_SETTINGS,
    ...(result.settings || {})
  };

  renderResearchExportShortcut(settings);

  const opened =
    Array.isArray(result.openedChats)
      ? result.openedChats
      : [];

  const blocked =
    result.blockedBots || {
      ids: [],
      names: []
    };

  const blockedCount = botStoreCount(blocked);

  document.getElementById("enabled").checked =
    !!settings.enabled;

  const summaryParts = [];

  if (settings.popupShowOpenedCount) {
    summaryParts.push(`${opened.length} opened chats stored`);
  }

  if (settings.popupShowBlockedCount) {
    summaryParts.push(`${blockedCount} blocked bots`);
  }

  if (settings.popupShowNsfwStatus !== false) {
    summaryParts.push(`NSFW toggle: ${settings.globalNsfwMode}`);
  }
  const summary = document.getElementById("summary");
  summary.textContent = summaryParts.length ? `${summaryParts.join(". ")}.` : "";
  summary.hidden = summaryParts.length === 0;


  const notice = result[RELEASE_NOTICE_KEY];
  const noticeHost = document.getElementById("releaseNotice");
  if (noticeHost && notice?.version) {
    noticeHost.hidden = false;
    const isInstall = notice.reason === "install";
    document.getElementById("releaseNoticeTitle").textContent = isInstall
      ? `SpicyChat QoL v${notice.version} installed`
      : `Updated to v${notice.version}`;
    document.getElementById("releaseNoticeText").textContent = isInstall
      ? "Optional features start off until you enable them. Open Settings when you are ready to pick what you want."
      : `There are new or changed features since v${notice.previousVersion || "your last build"}. New settings stay marked until you dismiss this notice.`;
  } else if (noticeHost) {
    noticeHost.hidden = true;
  }


  const activeTab = await getActiveTab();
  const staleRuntimeTabs = result[STALE_RUNTIME_TABS_KEY] && typeof result[STALE_RUNTIME_TABS_KEY] === "object"
    ? result[STALE_RUNTIME_TABS_KEY]
    : {};
  const runtimeReloadNotice = document.getElementById("runtimeReloadNotice");
  if (runtimeReloadNotice) {
    runtimeReloadNotice.hidden = !(activeTab?.id && staleRuntimeTabs[String(activeTab.id)]);
  }

  const storageDetails = document.getElementById("storageDetails");
  if (storageDetails) {
    if (settings.popupShowStorageDetails) {
      const bytes = await storageBytesInUse();
      const personas = Array.isArray(result[PERSONAS_KEY]) ? result[PERSONAS_KEY] : result[LEGACY_PERSONAS_KEY];
      const rows = [
        ["Later", botStoreCount(result[LATER_BOTS_KEY])],
        ["Favorite bots", botStoreCount(result[FAVORITE_BOTS_KEY])],
        ["Bot organization", Object.keys(result[BOT_ORGANIZER_KEY]?.meta || {}).length],
        ["Not interested", botStoreCount(result[NOT_INTERESTED_KEY])],
        ["Favorite creators", uniqueCount(result[FAVORITE_CREATORS_KEY]?.handles || [])],
        ["Followed creators", uniqueCount(result[FOLLOWED_CREATORS_KEY]?.handles || [])],
        ["Personas", Array.isArray(personas) ? personas.length : 0],
        ["OOC presets", Array.isArray(result[OOC_TEMPLATES_KEY]) ? result[OOC_TEMPLATES_KEY].length : 0],
        ["Gen profiles", result[GENERATION_PROFILES_KEY] && typeof result[GENERATION_PROFILES_KEY] === "object" ? Object.keys(result[GENERATION_PROFILES_KEY]).length : 0],
        ["Storage", Number.isFinite(bytes) ? `${(bytes / 1024).toFixed(bytes >= 10240 ? 0 : 1)} KB` : "n/a"]
      ];
      storageDetails.replaceChildren(...rows.map(([name, count]) => {
        const span = document.createElement("span");
        span.textContent = `${name}: ${count}`;
        return span;
      }));
      storageDetails.hidden = false;
    } else {
      storageDetails.hidden = true;
      storageDetails.replaceChildren();
    }
  }

  const tabQolState = await sendToActiveTab({
    type: "DS_GET_QOL_TAB_STATE"
  });
  const tabQolCheckbox = document.getElementById("tabQolEnabled");
  const tabQolHint = document.getElementById("tabQolHint");
  const tabQolRow = document.getElementById("tabQolRow");
  if (tabQolState?.ok) {
    tabQolCheckbox.disabled = !tabQolState.globalEnabled;
    tabQolCheckbox.checked = !!tabQolState.enabled;
    tabQolRow?.classList.toggle("paused", !!tabQolState.paused);
    tabQolHint.textContent = !tabQolState.globalEnabled
      ? "QoL is disabled globally."
      : (tabQolState.paused
          ? "Paused only in this SpicyChat tab. Reloads/navigation in this tab stay paused until you turn it back on or close the tab."
          : "Only changes this SpicyChat tab. Other tabs keep their own state.");
  } else {
    tabQolCheckbox.disabled = true;
    tabQolCheckbox.checked = false;
    tabQolRow?.classList.remove("paused");
    tabQolHint.textContent = "Open a SpicyChat tab to use the per-tab QoL switch.";
  }

  const panelState = await sendToActiveTab({
    type: "DS_GET_QUICK_PANEL_TAB_STATE"
  });

  const panelCheckbox = document.getElementById("miniPanelThisTab");
  const panelHint = document.getElementById("miniPanelHint");

  if (panelState?.ok) {
    const tabQolAvailable = tabQolState?.ok && tabQolState.enabled;
    panelCheckbox.disabled = !panelState.globallyEnabled || !tabQolAvailable;
    panelCheckbox.checked = !!panelState.enabled && !!tabQolAvailable;
    panelHint.textContent = !tabQolAvailable
      ? "Turn QoL back on in this tab to use the mini panel."
      : (panelState.globallyEnabled
          ? (panelState.defaultEnabled
              ? "Enabled by default; this only changes the current SpicyChat tab."
              : "Disabled by default; this only changes the current SpicyChat tab.")
          : "Enable the mini panel in Settings first.");
  } else {
    panelCheckbox.disabled = true;
    panelCheckbox.checked = false;
    panelHint.textContent = "Open a SpicyChat tab to control its mini panel.";
  }

  const pageInfo =
    await sendToActiveTab({
      type: "DS_GET_PAGE_INFO"
    });

  const blockButton =
    document.getElementById("blockCurrentBot");

  if (pageInfo?.isSingleChatPage || pageInfo?.isBotProfilePage) {
    blockButton.style.display = "block";
    blockButton.textContent = pageInfo.botName
      ? `Block ${pageInfo.botName}`
      : "Block this bot";
  } else {
    blockButton.style.display = "none";
  }

  const backgroundButton = document.getElementById("openChatBackground");
  if (backgroundButton) {
    const backgroundState = pageInfo?.isSingleChatPage && tabQolState?.enabled
      ? await sendToActiveTab({ type: "DS_GET_CHAT_BACKGROUND_MENU_STATE" })
      : null;
    backgroundButton.hidden = !backgroundState?.ok;
  }

  renderContextActions(pageInfo);
}

async function saveEnabled() {
  const result =
    await storageGet(["settings"]);

  const settings = {
    ...DEFAULT_SETTINGS,
    ...(result.settings || {})
  };

  settings.enabled =
    document.getElementById("enabled").checked;

  await storageSet({ settingsPatch: { enabled: settings.enabled } });
  await load();
}

async function saveQolForTab() {
  const checkbox = document.getElementById("tabQolEnabled");
  const status = document.getElementById("status");
  const response = await sendToActiveTab({
    type: "DS_SET_QOL_TAB_STATE",
    enabled: checkbox.checked
  });

  if (!response?.ok) {
    checkbox.checked = !checkbox.checked;
    status.textContent = "Could not change QoL for this tab.";
  } else {
    status.textContent = checkbox.checked ? "QoL enabled in this tab." : "QoL paused in this tab.";
  }

  await load();
}

async function saveMiniPanelForTab() {
  const checkbox = document.getElementById("miniPanelThisTab");
  const response = await sendToActiveTab({
    type: "DS_SET_QUICK_PANEL_TAB_STATE",
    enabled: checkbox.checked
  });

  if (!response?.ok) {
    checkbox.checked = !checkbox.checked;
  }

  await load();
}

async function blockCurrentBot() {
  const status =
    document.getElementById("status");

  status.textContent =
    "Blocking...";

  const response =
    await sendToActiveTab({
      type: "DS_BLOCK_CURRENT_BOT"
    });

  if (response?.ok) {
    status.textContent =
      response.name
        ? `Blocked ${response.name}.`
        : "Blocked this bot.";

    await load();
    return;
  }

  status.textContent =
    "Could not block this bot.";
}

document
  .getElementById("enabled")
  .addEventListener("change", saveEnabled);

document
  .getElementById("tabQolEnabled")
  .addEventListener("change", saveQolForTab);

document
  .getElementById("miniPanelThisTab")
  .addEventListener("change", saveMiniPanelForTab);

document
  .getElementById("options")
  .addEventListener("click", async () => {
    const opened = await openOptionsTarget("general");
    if (!opened) {
      try { chrome.runtime.openOptionsPage(); } catch {}
    }
    window.close();
  });

document
  .getElementById("blockCurrentBot")
  .addEventListener("click", blockCurrentBot);

document.getElementById("openChatBackground")?.addEventListener("click", async () => {
  const response = await sendToActiveTab({ type: "DS_OPEN_CHAT_BACKGROUND_MENU" });
  if (response?.ok) window.close();
  else document.getElementById("status").textContent = "Open a chat and enable any Custom Pictures subsection to use it.";
});

document.getElementById("openResearchExport")?.addEventListener("click", event => {
  const button = event.currentTarget;
  if (button.hidden || button.disabled) return;
  button.disabled = true;
  const failed = () => {
    button.disabled = false;
    document.getElementById("status").textContent = "Could not open Research Export. Please try again.";
  };
  try {
    chrome.tabs.create({ url: "https://spicychat.ai/chats?ds-research-export=1" }, tab => {
      if (chrome.runtime.lastError || !tab) failed();
      else window.close();
    });
  } catch { failed(); }
});

document.getElementById("viewChanges")?.addEventListener("click", async () => {
  await storageRemove(RELEASE_NOTICE_KEY);
  chrome.runtime.sendMessage({ type: "DS_OPEN_OPTIONS_CHANGELOG" }, () => window.close());
});

document.getElementById("dismissReleaseNotice")?.addEventListener("click", async () => {
  await markCurrentReleaseSeen();
  await load();
});

document.getElementById("reloadStaleTab")?.addEventListener("click", async () => {
  const tab = await getActiveTab();
  if (!tab?.id) return;
  try {
    chrome.tabs.reload(tab.id, {}, () => window.close());
  } catch {}
});

load();

// Lightweight report-link collector. The popup is the only Clear control;
// actual writes are serialized by the existing background message router.
const reportLinkKey = "dsReportBotLinksV1";
const reportLinkCount = document.getElementById("reportLinkCount");
const reportLinkList = document.getElementById("reportLinkList");
const reportLinkStatus = document.getElementById("reportLinkStatus");
const reportLinkCopy = document.getElementById("reportLinkCopy");
const reportLinkClear = document.getElementById("reportLinkClear");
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
    reportLinkCount.textContent = `(${reportLinks.length})`;
    reportLinkList.value = reportLinks.join("\n");
    reportLinkCopy.disabled = reportLinkClear.disabled = reportLinks.length === 0;
  } catch (error) { reportLinkStatus.textContent = String(error?.message || error); }
}
reportLinkCopy?.addEventListener("click", async () => {
  if (!reportLinks.length) return;
  const text = reportLinks.join("\n");
  try { await navigator.clipboard.writeText(text); reportLinkStatus.textContent = `Copied ${reportLinks.length} links.`; }
  catch {
    reportLinkList.focus(); reportLinkList.select();
    const ok = document.execCommand?.("copy");
    reportLinkStatus.textContent = ok ? "Links copied." : "Select the list and copy it manually.";
  }
});
reportLinkClear?.addEventListener("click", async () => {
  if (!reportLinks.length || !confirm(`Clear all ${reportLinks.length} collected bot links?`)) return;
  reportLinkClear.disabled = true;
  try {
    const response = await reportPopupMessage({ type: "DS_REPORT_LINK_CLEAR" });
    if (!response?.ok) throw new Error(response?.error || "Could not clear links");
    await refreshReportLinks();
    reportLinkStatus.textContent = "List cleared.";
  } catch (error) { reportLinkStatus.textContent = String(error?.message || error); }
  finally { reportLinkClear.disabled = reportLinks.length === 0; }
});
chrome.storage?.onChanged?.addListener((changes, area) => {
  if (area !== "local") return;
  if (changes?.[reportLinkKey]) refreshReportLinks();
  if (changes?.settings || changes?.[settingStorageKey("enabled")] || changes?.[settingStorageKey("showBulkChatResearchExport")]) {
    void storageGet(["settings"]).then(result => renderResearchExportShortcut({ ...DEFAULT_SETTINGS, ...result.settings }));
  }
});
refreshReportLinks();
