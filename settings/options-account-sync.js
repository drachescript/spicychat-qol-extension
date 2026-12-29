// Account linking, sync direction selection, saved-list and selected-settings controls.
// Loaded before options.js; controllers execute only after Settings initialization.
function randomSyncDeviceId() {
  try {
    if (crypto?.randomUUID) return crypto.randomUUID();
    const bytes = new Uint8Array(16);
    crypto.getRandomValues(bytes);
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    const hex = [...bytes].map(value => value.toString(16).padStart(2, "0")).join("");
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  } catch {
    return `device-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  }
}

function normalizeQolSyncState(value) {
  const source = value && typeof value === "object" && !Array.isArray(value) ? value : {};
  return {
    schemaVersion: QOL_SYNC_DEVICE_SCHEMA_VERSION,
    deviceId: String(source.deviceId || "").trim(),
    deviceCreatedAt: Number(source.deviceCreatedAt || 0),
    accountId: String(source.accountId || "").trim(),
    linkedAt: Number(source.linkedAt || 0),
    automatic: source.automatic !== false,
    paused: source.paused === true,
    lastRevision: Math.max(0, Number(source.lastRevision || 0)),
    lastSyncAt: Math.max(0, Number(source.lastSyncAt || 0)),
    lastSyncAttemptAt: Math.max(0, Number(source.lastSyncAttemptAt || 0)),
    lastLocalStorageRevision: Math.max(0, Number(source.lastLocalStorageRevision || 0)),
    lastError: String(source.lastError || ""),
    lastErrorAt: Math.max(0, Number(source.lastErrorAt || 0)),
    lastStatus: String(source.lastStatus || ""),
    lastReceipt: source.lastReceipt && typeof source.lastReceipt === "object" ? source.lastReceipt : null
  };
}

async function ensureQolSyncState({ resetDevice = false } = {}) {
  const data = await storageGet([QOL_SYNC_STATE_KEY]);
  const state = normalizeQolSyncState(data[QOL_SYNC_STATE_KEY]);
  if (resetDevice || !state.deviceId) {
    state.deviceId = randomSyncDeviceId();
    state.deviceCreatedAt = Date.now();
    state.accountId = resetDevice ? "" : state.accountId;
    state.linkedAt = resetDevice ? 0 : state.linkedAt;
    state.lastRevision = resetDevice ? 0 : state.lastRevision;
    state.lastSyncAt = resetDevice ? 0 : state.lastSyncAt;
    state.lastSyncAttemptAt = resetDevice ? 0 : state.lastSyncAttemptAt;
    state.lastLocalStorageRevision = resetDevice ? 0 : state.lastLocalStorageRevision;
    state.lastError = resetDevice ? "" : state.lastError;
    state.lastErrorAt = resetDevice ? 0 : state.lastErrorAt;
    state.lastStatus = resetDevice ? "Not linked" : state.lastStatus;
    state.lastReceipt = resetDevice ? null : state.lastReceipt;
    await storageSet({ [QOL_SYNC_STATE_KEY]: state });
  }
  return state;
}

function browserLabelForSync(env) {
  const ua = String(navigator.userAgent || "");
  let browser = "Browser";
  if (/Firefox\//i.test(ua)) browser = "Firefox";
  else if (/Edg\//i.test(ua)) browser = "Edge";
  else if (/OPR\//i.test(ua)) browser = "Opera";
  else if (/Chrome\//i.test(ua)) browser = "Chrome / Chromium";
  return env.android || env.platform === "ios" ? env.label : `${browser} · Desktop`;
}

function syncDeviceMeta() {
  const env = PLATFORM_API?.detectEnvironment?.() || detectSettingsEnvironment();
  let clientVersion = "0.2.25";
  try { clientVersion = chrome.runtime.getManifest?.().version || clientVersion; } catch {}
  return {
    deviceName: browserLabelForSync(env),
    platform: env.android ? "android" : env.platform === "ios" ? "ios" : "desktop",
    clientVersion
  };
}

function formatSyncTime(value) {
  const time = Number(value || 0);
  if (!time) return "Never";
  try { return new Date(time).toLocaleString(); }
  catch { return "Unknown"; }
}

const TEXT_SYNC_SETTING_GROUPS = Object.freeze({
  writing: key => /^(?:chatTextReplacement|chatWordCensor|replyInstruction)/.test(key) || ["enableChatTextReplacements","enableChatWordCensor","enableReplyInstructions","oocTemplates"].includes(key),
  persona: key => ["enableAutoPersonaAssignment","autoPersonaRules","rememberLastPersonaPerBot","autoAcceptPersonaChange"].includes(key)
});
const ACCOUNT_SYNC_UPLOAD_DELAYS = [2,5,15,30,60,180,720];
const ACCOUNT_SYNC_LIST_NAMES = ["blockedBots", "favoriteBots", "laterBots", "notInterestedBots", "openedChats"];
let accountSyncSelectedPrefs = null;
let accountSyncUserEditing = false;
function readSyncDevicePrefsUi() {
  const previous = accountSyncSelectedPrefs || {};
  const mode = $("accountSyncSettingsMode")?.value || "off";
  const syncIntervalMinutes = Number($("accountSyncInterval")?.value ?? 720);
  const limited = !!$("accountSyncLimitSettings")?.checked;
  const checklist = $("accountSyncSettingsChecklist");
  const allowedKeys = limited
    ? checklist?.children.length
      ? [...checklist.querySelectorAll("input[data-setting-key]:checked")].map(el => el.dataset.settingKey).sort()
      : Array.isArray(previous.allowedKeys) ? [...previous.allowedKeys] : []
    : null;
  const listModes = {};
  for (const name of ACCOUNT_SYNC_LIST_NAMES) {
    listModes[name] = document.querySelector(`[data-sync-list="${name}"]`)?.value || "off";
  }
  const timing = previous.settingsUploadDelayMinutes != null ? {
    settingsUploadDelayMinutes: Number($("accountSyncSettingsUploadDelay")?.value || previous.settingsUploadDelayMinutes || 30),
    listUploadDelayMinutes: Object.fromEntries(ACCOUNT_SYNC_LIST_NAMES.map(name => [name, Number(document.querySelector(`[data-sync-delay="${name}"]`)?.value || previous.listUploadDelayMinutes?.[name] || (name === "blockedBots" ? 2 : 60))]))
  } : {};
  return { ...previous, mode, syncIntervalMinutes, allowedKeys, listModes, ...timing };
}
function setupSyncSettingsChecklist(prefs) {
  const root = $("accountSyncSettingsChecklist");
  if (!root) return;
  const index = Object.keys(DEFAULT_SETTINGS).sort();
  const previous = new Set(Array.isArray(prefs?.allowedKeys) ? prefs.allowedKeys : index);
  const fragment = document.createDocumentFragment();
  for (const key of index) {
    const label = document.createElement("label");
    label.className = "row account-sync-setting-entry";
    const input = document.createElement("input");
    input.type = "checkbox";
    input.dataset.settingKey = key;
    input.checked = previous.has(key);
    const text = document.createElement("span");
    text.textContent = key;
    label.append(input, text);
    fragment.append(label);
  }
  root.replaceChildren(fragment);
  root.onchange = () => { accountSyncUserEditing = true; };
}
function friendlyCloudSyncError(raw) {
  const code=String(raw||"");
  if(/quarantin|local removals are not journaled|conflicts with a recorded removal/i.test(code))return "Some blocked entries could not be safely reconciled. Your existing blocks are retained. Use Review retained blocked bots on a sharing device.";
  if(/cloud.list.write.unconfirmed|verify merged|readback|ledger changed|authoritative storage|ownership/i.test(code))return "The local list changed or could not be verified. Nothing is confirmed synced. Let other work finish, then press Sync now.";
  if(/conflict/i.test(code))return "Another device changed this data. Local changes are retained. Try Sync now again after that device finishes.";
  if(/429|quota|rate.limit|temporar/i.test(code))return "The cloud service is temporarily limiting requests. Your changes are kept locally; try again later.";
  if(/401|403|not.linked|unauthoriz/i.test(code))return "Cloud access could not be verified. Check that this device is still linked.";
  if(/network|timeout|fetch|offline/i.test(code))return "Could not reach the cloud. Check your connection and retry Sync now.";
  return "Sync did not complete. Local changes are not confirmed synced. Retry, then check the support details if it persists.";
}
function renderSyncDevicePrefs(prefs) {
  if (!prefs || accountSyncUserEditing) return;
  accountSyncSelectedPrefs = prefs;
  for (const mode of [$("accountSyncSettingsMode"),$("accountSyncMode")]) if (mode) mode.value = [...mode.options].some(option => option.value === prefs.mode) ? prefs.mode : "off";
  const interval = $("accountSyncInterval");
  const timingSupported = prefs.settingsUploadDelayMinutes != null && !!prefs.listUploadDelayMinutes;
  if (interval) {
    for (const opt of interval.options) if (["0","30","60"].includes(opt.value)) opt.disabled = !timingSupported;
    interval.value = String(prefs.syncIntervalMinutes != null && [0,30,60,180,360,720,1440].includes(Number(prefs.syncIntervalMinutes)) ? prefs.syncIntervalMinutes : 720);
  }
  if ($("accountSyncChangeTiming")) $("accountSyncChangeTiming").hidden = !timingSupported;
  if ($("accountSyncTimingUnavailable")) $("accountSyncTimingUnavailable").hidden = timingSupported;
  if (timingSupported) {
    const populate = (select, selected) => {
      if (!select) return;
      select.replaceChildren(...ACCOUNT_SYNC_UPLOAD_DELAYS.map(value => {
        const option = document.createElement("option"); option.value = String(value);
        option.textContent = value < 60 ? `${value} minutes` : `${value/60} hour${value===60?"":"s"}`;
        return option;
      }));
      select.value = String(selected);
    };
    populate($("accountSyncSettingsUploadDelay"), prefs.settingsUploadDelayMinutes);
    const host = $("accountSyncListUploadDelays");
    if (host) {
      host.replaceChildren(...ACCOUNT_SYNC_LIST_NAMES.map(name => {
        const label = document.createElement("label");
        label.textContent = ({blockedBots:"Blocked bots",favoriteBots:"Favorite bots",laterBots:"Later bots",notInterestedBots:"Not Interested bots",openedChats:"Opened bot IDs"})[name] + " ";
        const select = document.createElement("select"); select.dataset.syncDelay = name;
        populate(select, prefs.listUploadDelayMinutes[name]); label.append(select); return label;
      }));
    }
  }
  const limited = $("accountSyncLimitSettings");
  if (limited) limited.checked = Array.isArray(prefs.allowedKeys);
  const selection = $("accountSyncSettingSelection");
  if (selection) selection.hidden = !Array.isArray(prefs.allowedKeys);
  if (Array.isArray(prefs.allowedKeys) && prefs.mode !== "off") setupSyncSettingsChecklist(prefs);
  else $("accountSyncSettingsChecklist")?.replaceChildren();
  for (const name of ACCOUNT_SYNC_LIST_NAMES) {
    const element = document.querySelector(`[data-sync-list="${name}"]`);
    if (element) element.value = prefs.listModes?.[name] || "off";
  }
  const summary = $("accountSyncSelectionSummary");
  if (summary) summary.textContent = `${Array.isArray(prefs.allowedKeys) ? prefs.allowedKeys.length + " selected settings" : "All syncable settings"}; saved lists use separate per-device directions.`;
}

// Portable backup intentionally contains only non-secret sync choices.
// Device ID, account link, cloud revision and credentials stay local.
function portableAccountSyncRules(value) {
  const source = value && typeof value === "object" && !Array.isArray(value) ? value : {};
  const validModes = new Set(["off", "manual", "two-way", "upload-only", "download-only"]);
  const validListModes = new Set(["off", "two-way", "upload-only", "download-only"]);
  const mode = String(source.mode || "off");
  const keys = Array.isArray(source.allowedKeys)
    ? [...new Set(source.allowedKeys.filter(key => typeof key === "string" && key.length <= 120 && key in DEFAULT_SETTINGS))].sort()
    : null;
  const scopes = Array.isArray(source.scopes)
    ? [...new Set(source.scopes.filter(scope => typeof scope === "string" && scope.length <= 80 &&
        (typeof SETTINGS_BACKUP_SCOPE_IDS === "undefined" || SETTINGS_BACKUP_SCOPE_IDS.includes(scope))))]
    : [];
  const listModes = {};
  for (const name of ACCOUNT_SYNC_LIST_NAMES) {
    const chosen = String(source.listModes?.[name] || "off");
    listModes[name] = validListModes.has(chosen) ? chosen : "off";
  }
  const syncIntervalMinutes = source.syncIntervalMinutes != null && [0,30,60,180,360,720,1440].includes(Number(source.syncIntervalMinutes))
    ? Number(source.syncIntervalMinutes) : 720;
  return { schemaVersion: 2, mode: validModes.has(mode) ? mode : "off", syncIntervalMinutes, allowedKeys: keys, scopes, listModes,
    ...(source.settingsUploadDelayMinutes != null ? { settingsUploadDelayMinutes: ACCOUNT_SYNC_UPLOAD_DELAYS.includes(Number(source.settingsUploadDelayMinutes)) ? Number(source.settingsUploadDelayMinutes) : 30,
      listUploadDelayMinutes: Object.fromEntries(ACCOUNT_SYNC_LIST_NAMES.map(name => [name, ACCOUNT_SYNC_UPLOAD_DELAYS.includes(Number(source.listUploadDelayMinutes?.[name])) ? Number(source.listUploadDelayMinutes[name]) : name === "blockedBots" ? 2 : 60])) } : {}) };
}

// The optional grouped sync picker is injected separately on some builds,
// including Android. Older handlers can race: the first async response may
// re-check boxes which the user has already unchecked. Intercept those events
// before the older bubbling handlers, and serialize the latest full selection.
function setupAccountSyncCategorySelectionGuard() {
  let revision = 0;
  let savedRevision = 0;
  let saving = false;
  let pending = null;
  const groupHost = () => document.getElementById("accountSyncCategoryList");
  const categoryDetails = () => groupHost()?.closest("details");
  const statusNode = () => {
    const details = categoryDetails();
    if (!details) return null;
    let status = document.getElementById("accountSyncCategorySaveStatus");
    if (!status) {
      status = document.createElement("p");
      status.id = "accountSyncCategorySaveStatus";
      status.className = "hint";
      status.setAttribute("role", "status");
      details.append(status);
    }
    return status;
  };
  const selection = () => {
    const host = groupHost();
    if (!host) return null;
    const scopes = [...host.querySelectorAll("input[data-sync-scope]:checked")].map(el => el.dataset.syncScope);
    const keys = [...new Set(scopes.flatMap(scope => {
      if (typeof settingKeysForBackupScope !== "function") return [];
      return settingKeysForBackupScope(scope);
    }))].sort();
    return {
      mode: document.getElementById("accountSyncMode")?.value || "off",
      scopes,
      allowedKeys: keys // Even [] is intentional; null means ALL settings.
    };
  };
  const drain = async () => {
    if (saving) return;
    saving = true;
    try {
      while (pending && revision > savedRevision) {
        const attempt = revision;
        const prefs = pending;
        let result;
        try { result = await runtimeMessageWithTimeout({ type: "DS_QOL_SYNC_SET_DEVICE_PREFS", prefs }, 30000); }
        catch (error) { result = { ok: false, message: error?.message || "Sync settings could not be saved" }; }
        if (!result?.ok) {
          if (attempt === revision) {
            const status = statusNode();
            if (status) status.textContent = `Not saved: ${result?.message || "Please try again"}. Your current selections have been kept.`;
            break;
          }
          // A newer change was made while the last request failed; try it.
          savedRevision = attempt;
          continue;
        }
        savedRevision = attempt;
        if (attempt === revision) {
          accountSyncSelectedPrefs = result.prefs || { ...(accountSyncSelectedPrefs || {}), ...prefs };
          const mode = document.getElementById("accountSyncSettingsMode");
          if (mode) mode.value = prefs.mode;
          // Keep the separately-rendered detailed picker consistent; do not
          // rebuild hundreds of mobile checkboxes until they are expanded.
          const limited = document.getElementById("accountSyncLimitSettings");
          if (limited) limited.checked = true;
          const selection = document.getElementById("accountSyncSettingSelection");
          if (selection) selection.hidden = false;
          const checklist = document.getElementById("accountSyncSettingsChecklist");
          if (checklist?.children.length && typeof setupSyncSettingsChecklist === "function") {
            setupSyncSettingsChecklist(accountSyncSelectedPrefs);
          }
          const status = statusNode();
          if (status) status.textContent = `Saved ${prefs.scopes.length} selected group${prefs.scopes.length === 1 ? "" : "s"} on this device.`;
        }
      }
    } finally { saving = false; }
  };
  const change = () => {
    pending = selection();
    if (!pending) return;
    revision++;
    const status = statusNode();
    if (status) status.textContent = "Saving this device's sync selection…";
    void drain();
  };
  document.addEventListener("change", event => {
    if (!groupHost()) return;
    if (event.target?.matches?.("#accountSyncMode, #accountSyncCategoryList input[data-sync-scope]")) {
      event.stopImmediatePropagation();
      change();
    }
  }, true);
  document.addEventListener("click", event => {
    const button = event.target?.closest?.("#accountSyncSelectAll, #accountSyncSelectNone");
    if (!button || !groupHost()) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    const checked = button.id === "accountSyncSelectAll";
    for (const checkbox of groupHost().querySelectorAll("input[data-sync-scope]")) checkbox.checked = checked;
    change();
  }, true);
}

let accountSyncDevicesCache = [];
let accountSyncDevicesScope = "";
let accountSyncDevicesLoaded = false;
let accountSyncDevicesError = "";
let accountSyncUiEpoch = 0;
function accountSyncDeviceErrorText(result) {
  if (result?.__dsTimeout) return "The device list request timed out. Try Refresh devices again.";
  if ([401, 403].includes(Number(result?.httpStatus)) || /valid device token|invalid device token|unauthori[sz]ed|token.*revoked/i.test(String(result?.message || ""))) {
    return "The sync service rejected this browser's device credentials. Check the linked account on another device. If necessary, disconnect locally and link again using a new code. Local settings are kept.";
  }
  return result?.message || "Could not load linked devices. Try refreshing again.";
}
let accountSyncLastLinkCode = null;
let accountSyncBusy = false;

function setAccountSyncBusy(busy, status = "") {
  accountSyncBusy = !!busy;
  document.querySelectorAll("#accountSyncCard button, #accountSyncCard input").forEach(control => {
    if (control.id === "accountSyncLinkCode") return;
    control.disabled = accountSyncBusy;
  });
  const node = $("accountSyncActionStatus");
  if (node && status) node.textContent = status;
}

function renderAccountSyncDevices(devices = [], currentDeviceId = "") {
  const host = $("accountSyncDevices");
  if (!host) return;
  host.replaceChildren();
  if (accountSyncDevicesError) {
    host.append(makeElement("p", { className: "hint account-sync-error", text: accountSyncDevicesError }));
    if (devices.length) host.append(makeElement("p", { className: "hint", text: "Last known devices (not current). Refresh before unlinking." }));
  }
  const list = Array.isArray(devices) ? devices : [];
  if (!list.length) {
    if (!accountSyncDevicesError) host.append(makeElement("p", { className: "hint", text: accountSyncDevicesLoaded ? "No linked devices were returned." : "Use Refresh to load your linked devices when you need them." }));
    return;
  }
  for (const device of list) {
    const row = makeElement("div", { className: "account-sync-device-row" });
    const text = makeElement("div", { className: "account-sync-device-copy" });
    const title = `${device.name || device.platform || "QoL device"}${device.current || device.id === currentDeviceId ? " · This device" : ""}`;
    text.append(
      makeElement("strong", { text: title }),
      makeElement("span", { className: "hint", text: `${device.platform || "unknown"}${device.clientVersion ? ` · v${device.clientVersion}` : ""} · last seen ${formatSyncTime(device.lastSeenAt)}` })
    );
    row.append(text);
    if (!accountSyncDevicesError && !(device.current || device.id === currentDeviceId)) {
      const remove = makeElement("button", { text: "Unlink", attrs: { type: "button" } });
      remove.addEventListener("click", async () => {
        if (!confirm(`Unlink ${device.name || "this device"} from the QoL account?`)) return;
        setAccountSyncBusy(true, "Unlinking device…");
        const result = await runtimeMessageWithTimeout({ type: "DS_QOL_SYNC_REVOKE_DEVICE", deviceId: device.id }, 18000);
        setAccountSyncBusy(false);
        if (!result?.ok) {
          $("accountSyncActionStatus").textContent = result?.message || "Could not unlink that device.";
          return;
        }
        showSettingsToast("Device unlinked.");
        await refreshAccountSyncUi({ refreshDevices: true });
      });
      row.append(remove);
    }
    host.append(row);
  }
}

function parseAccountSyncLinkExpiry(response) {
  const raw = response?.expiresAt ?? response?.expires_at ?? response?.expires ?? null;
  let milliseconds = typeof raw === "string" && /[TZ:-]/i.test(raw) ? Date.parse(raw) : Number(raw);
  if (Number.isFinite(milliseconds) && milliseconds > 0 && milliseconds < 1e11) milliseconds *= 1000;
  if (!Number.isFinite(milliseconds) || milliseconds <= 0) {
    const ttl = Number(response?.expiresIn ?? response?.expires_in ?? 0);
    milliseconds = ttl > 0 ? Date.now() + ttl * 1000 : 0;
  }
  return milliseconds;
}

function renderAccountSyncLinkCode() {
  const box = $("accountSyncGeneratedCodeBox");
  const code = $("accountSyncGeneratedCode");
  const expiry = $("accountSyncGeneratedCodeExpiry");
  if (!box || !code || !expiry) return;
  const value = accountSyncLastLinkCode;
  const expiresAt = parseAccountSyncLinkExpiry(value);
  const valid = !!(value?.code && (!expiresAt || expiresAt > Date.now()));
  box.hidden = !valid;
  if (!valid) return;
  code.textContent = value.code;
  expiry.textContent = expiresAt
    ? `Expires ${formatSyncTime(expiresAt)} · one use only`
    : "One-use code · expiry not provided by server; use immediately";
}

async function refreshAccountSyncUi({ refreshDevices = false } = {}) {
  const card = $("accountSyncCard");
  if (!card || !PLATFORM_API) return;
  const epoch = ++accountSyncUiEpoch;
  const env = PLATFORM_API.detectEnvironment?.() || detectSettingsEnvironment();
  const localState = await ensureQolSyncState();
  const response = await runtimeMessageWithTimeout({ type: "DS_QOL_SYNC_STATUS" }, 8000);
  if (epoch !== accountSyncUiEpoch) return { stale: true };
  if (!response?.ok) {
    const node = $("accountSyncBackendStatus");
    if (node) node.textContent = "Sync background service did not respond. Retry before changing your connection.";
    return { deviceError: "Sync background service did not respond." };
  }
  const state = normalizeQolSyncState(response?.state || localState);
  const linked = !!response?.linked;
  const desired = { ...DEFAULT_SETTINGS, ...(loadedSettingsSnapshot || {}) };
  const effective = PLATFORM_API.applyEffectiveSettings?.(desired, DEFAULT_SETTINGS, env) || { dormant: {} };
  const dormantCount = Object.keys(effective.dormant || {}).length;
  const syncDocument = PLATFORM_API.syncableSettingsDocument?.(desired, { revision: state.lastRevision }) || { settings: desired };
  const settingCount = Object.keys(syncDocument.settings || {}).length;

  if ($("accountSyncLinkState")) $("accountSyncLinkState").textContent = linked ? "Linked" : "Not linked";
  if ($("accountSyncAutoState")) $("accountSyncAutoState").textContent = linked ? (state.paused ? "Paused" : "Automatic") : "Starts after linking";
  if ($("accountSyncSettingCount")) $("accountSyncSettingCount").textContent = `${settingCount} setting${settingCount === 1 ? "" : "s"}`;
  if ($("accountSyncDormantCount")) $("accountSyncDormantCount").textContent = `${dormantCount} inactive here`;
  if ($("accountSyncDeviceLabel")) $("accountSyncDeviceLabel").textContent = browserLabelForSync(env);
  if ($("accountSyncDeviceId")) $("accountSyncDeviceId").textContent = state.deviceId || "Preparing…";
  if ($("accountSyncRevision")) $("accountSyncRevision").textContent = String(state.lastRevision || 0);
  renderSyncDevicePrefs(response?.prefs);
  renderAccountSyncCoverage(response, state);
  if ($("accountSyncLastSync")) $("accountSyncLastSync").textContent = formatSyncTime(state.lastSyncAt);
  const syncReceipt = $("accountSyncReceipt");
  if (syncReceipt) {
    const receipt = state.lastReceipt;
    const labels = { blockedBots: "Blocked", laterBots: "Later", favoriteBots: "Favorites",
      notInterestedBots: "Not interested", openedChats: "Opened" };
    if (!receipt?.at) {
      syncReceipt.textContent = state.lastError
        ? "No completed sync receipt yet. The last attempt failed; see the error below. Local data is not confirmed synced."
        : state.lastSyncAt ? "An earlier sync was reported, but this device has no verified receipt yet. Use Sync now to check it."
        : "No completed sync receipt yet. Use Sync now to verify this device's changes.";
    } else {
      const parts = ["Last verified sync: " + formatSyncTime(receipt.at)];
      for (const [key, label] of Object.entries(labels)) {
        const added = Math.max(0, Number(receipt.downloaded?.[key]?.added || 0));
        const removed = Math.max(0, Number(receipt.downloaded?.[key]?.removed || 0));
        const uploaded = Math.max(0, Number(receipt.uploaded?.[key]?.parts || 0));
        if (added || removed || uploaded || key === "blockedBots" || key === "laterBots") {
          parts.push(`${label}: +${added} / -${removed} locally, ${Math.max(0, Number(receipt.localTotals?.[key] || 0))} total${uploaded ? `; ${uploaded} cloud parts acknowledged` : ""}`);
        }
      }
      const protection=receipt.blockProtection;
      if(protection?.retainedUnverified)parts.push(`${protection.retainedUnverified} blocked entries retained because removal was not verified`);
      if(protection?.verifiedUnblocks)parts.push(`${protection.verifiedUnblocks} verified unblock decisions`);
      parts.push("This receipt confirms only this device; other devices must complete their own sync.");
      syncReceipt.textContent = parts.join(" · ");
    }
  }
  if ($("accountSyncApiBase")) $("accountSyncApiBase").textContent = response?.apiBase || "https://syncqol.drache.uk";

  const caps = env.capabilities || {};
  const supported = [];
  if (caps.styling) supported.push("styles");
  if (caps.editing) supported.push("editing");
  if (caps.helperTabs) supported.push("helper tabs");
  if (caps.bulkOperations) supported.push("bulk");
  if ($("accountSyncCapabilitySummary")) {
    $("accountSyncCapabilitySummary").textContent = `Works here: ${supported.join(", ") || "current-page tools"}.`;
  }

  const setup = $("accountSyncSetup");
  const linkedArea = $("accountSyncLinked");
  const devicesCard = $("accountSyncDevicesCard");
  if (setup) setup.hidden = linked;
  if (linkedArea) linkedArea.hidden = !linked;
  if (devicesCard) devicesCard.hidden = !linked;

  const backendStatus = $("accountSyncBackendStatus");
  if (backendStatus) {
    backendStatus.textContent = linked
      ? `Connected to ${response?.apiBase || "https://syncqol.drache.uk"}. ${state.lastStatus || "Automatic sync is active."}`
      : response?.ok === true
        ? `Sync service available at ${response.apiBase || "https://syncqol.drache.uk"}. Create a QoL account or enter a one-use link code.`
        : "Sync background service has not answered yet. Creating or linking an account will not work until it is available.";
  }
  if (backendStatus && Number(response?.backoff?.until || 0) > Date.now()) backendStatus.textContent += ` Cloud checks are waiting until ${formatSyncTime(response.backoff.until)} (${response.backoff.reason === "daily-quota" ? "daily limit" : "temporary service limit"}). Local changes are retained.`;
  const error = $("accountSyncError");
  if (error) {
    error.hidden = !state.lastError;
    error.textContent = state.lastError ? friendlyCloudSyncError(state.lastError) : "";
    const technical=$("accountSyncTechnicalError");
    if($("accountSyncTechnicalErrorDetails"))$("accountSyncTechnicalErrorDetails").hidden=!state.lastError;
    if(technical){technical.hidden=!state.lastError;technical.textContent=state.lastError?String(state.lastError):"";}
  }
  let reviewButton = $("accountSyncReviewQuarantine");
  if (!reviewButton && error) {
    reviewButton = document.createElement("button");
    reviewButton.id = "accountSyncReviewQuarantine";
    reviewButton.type = "button";
    reviewButton.textContent = "Review retained blocked bots";
    error.after(reviewButton);
    reviewButton.addEventListener("click", async () => {
      if (accountSyncBusy) return;
      setAccountSyncBusy(true,"Reviewing retained blocked bots…");
      const output = $("accountSyncActionStatus");
      try {
        const review = await runtimeMessageWithTimeout({type:"DS_QOL_SYNC_REVIEW_BLOCKED_QUARANTINE"},120000);
        if (!review?.ok) throw Error(review?.message || "Could not review quarantined blocks");
        if (review.count < 1) { output.textContent = "No retained remote removals currently need review. Use Sync now."; return; }
        if (!review.canKeep) { output.textContent = `${review.count} local blocks are retained. Review on a device allowed to upload blocked bots; receive-only devices cannot alter the cloud.`; return; }
        if (!confirm(`Keep all ${review.count} affected local blocks? This explicitly reasserts these blocks over the reviewed cloud removals. Other saved lists are unchanged. No local blocks will be deleted.`)) return;
        const result = await runtimeMessageWithTimeout({type:"DS_QOL_SYNC_KEEP_QUARANTINED_BLOCKS",review:review.review},120000);
        if (!result?.ok) throw Error(result?.message || "Could not journal retained blocks");
        output.textContent = result.message;
      } catch (failure) { if (output) output.textContent = String(failure?.message || failure); }
      finally { setAccountSyncBusy(false); }
    });
  }
  if (reviewButton) reviewButton.hidden = !linked || !["two-way", "download-only"].includes(response?.prefs?.listModes?.blockedBots);
  const pause = $("accountSyncPause");
  if (pause) pause.textContent = state.paused ? "Resume sync" : "Pause sync";

  const scope = linked ? JSON.stringify([state.accountId, state.deviceId, state.linkedAt]) : "";
  if (scope !== accountSyncDevicesScope) {
    accountSyncDevicesScope = scope;
    accountSyncDevicesCache = [];
    accountSyncDevicesLoaded = false;
    accountSyncDevicesError = "";
  }
  if (linked && refreshDevices) {
    const host = $("accountSyncDevices");
    if (host) host.replaceChildren(makeElement("p", { className: "hint", text: "Loading linked devices…" }));
    const devices = await runtimeMessageWithTimeout({ type: "DS_QOL_SYNC_LIST_DEVICES" }, 35000);
    if (epoch !== accountSyncUiEpoch || scope !== accountSyncDevicesScope) return { stale: true };
    if (devices?.ok && Array.isArray(devices.devices)) {
      accountSyncDevicesCache = devices.devices;
      accountSyncDevicesLoaded = true;
      accountSyncDevicesError = "";
    } else {
      accountSyncDevicesError = accountSyncDeviceErrorText(devices);
      accountSyncDevicesLoaded = false;
    }
  }
  if (linked) renderAccountSyncDevices(accountSyncDevicesCache, state.deviceId);
  else {
    accountSyncLastLinkCode = null;
    renderAccountSyncLinkCode();
  }
  renderAccountSyncLinkCode();
  return { state, linked, deviceError: accountSyncDevicesError };
}

const ACCOUNT_SYNC_LIST_LABELS = Object.freeze({
  blockedBots: "Blocked", laterBots: "Later", favoriteBots: "Favorites",
  notInterestedBots: "Not Interested", openedChats: "Opened"
});
function syncDirectionDescription(value) {
  return ({ "off": "OFF", "two-way": "Upload + download", "upload-only": "Upload only",
    "download-only": "Download only", "manual": "Manual only" })[value] || "OFF";
}
function syncBytesLabel(bytes) {
  const n = Math.max(0, Number(bytes) || 0);
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KiB`;
  return `${(n / (1024 * 1024)).toFixed(2)} MiB`;
}
function renderAccountSyncCoverage(response, state) {
  const host = $("accountSyncLiveDirections");
  const note = $("accountSyncLiveReceipt");
  if (!host || !note) return;
  if (!response?.linked) {
    host.textContent = "This device isn't linked. No cloud syncing is active here.";
    note.textContent = "Connect a device to see its saved Blocked and Later sync directions.";
    return;
  }
  const modes = response.prefs?.listModes || {};
  const listSummary = ["blockedBots", "laterBots"].map(name =>
    `${ACCOUNT_SYNC_LIST_LABELS[name]}: ${syncDirectionDescription(modes[name])}`).join(" · ");
  host.textContent = `${listSummary} · Settings: ${syncDirectionDescription(response.prefs?.mode)} · ${state.paused ? "Paused" : "Active"} · Check interval: ${Number(response.prefs?.syncIntervalMinutes ?? 720) === 0 ? "manual" : Number(response.prefs?.syncIntervalMinutes ?? 720) + " min"}${accountSyncUserEditing ? " · Unsaved edits below are not applied" : ""}`;
  const receipt = state.lastReceipt;
  if (!receipt?.at) {
    const successfulAt = Number(state.lastSyncAt || 0);
    note.textContent = successfulAt
      ? `Last successful sync reported ${formatSyncTime(successfulAt)}, but this runtime has no per-device verification receipt. Sync can be working; the downloaded Blocked/Later totals cannot yet be independently confirmed here.`
      : "No verified sync receipt yet. Sync now after saving your choices to check this device.";
    return;
  }
  note.textContent = `Last successful local sync: ${formatSyncTime(receipt.at)} · Blocked: ${Number(receipt.localTotals?.blockedBots || 0).toLocaleString()} · Later: ${Number(receipt.localTotals?.laterBots || 0).toLocaleString()}. These are current-device counts at that time; another device must sync before its copy is verified.`;
}
function renderAccountSyncCloudAudit(result) {
  const node = $("accountSyncCloudAuditResults");
  if (!node) return;
  if (!result?.ok) {
    if (result?.error === "unknown_sync_action" &&
        (PLATFORM_API?.detectEnvironment?.()?.android || detectSettingsEnvironment()?.android)) {
      node.textContent = "Cloud-space inspection needs an updated Android app sync bridge. The installed app handles sync messages itself but does not yet support this read-only action. Existing successful syncs are unaffected; no data was modified. Update the Android wrapper, then reopen Settings and check again.";
      return;
    }
    node.textContent = `Cloud check failed: ${result?.message || result?.error || "unknown error"}. No data was modified.`;
    return;
  }
  const lines = [
    `Cloud snapshot (read-only, ${formatSyncTime(result.at)}): ~${syncBytesLabel(result.estimatedPayloadBytes)} of current serialized key/value data; ${Number(result.keyCount || 0).toLocaleString()} keys across ${Number(result.pages || 0)} response pages.`,
    `${Number(result.settingCount || 0).toLocaleString()} setting keys (~${syncBytesLabel(result.settingBytes)}); saved-list keys (~${syncBytesLabel(result.listPayloadBytes)}). Local sync journal cache: ~${syncBytesLabel(result.localLedgerBytes)}.`,
  ];
  for (const name of ["blockedBots", "laterBots", "favoriteBots", "notInterestedBots", "openedChats"]) {
    const row = result.lists?.[name];
    if (!row || (!row.cloudParts && row.direction === "off" && !["blockedBots", "laterBots"].includes(name))) continue;
    lines.push(`${ACCOUNT_SYNC_LIST_LABELS[name]}: ${syncDirectionDescription(row.direction)} · This device ${Number(row.local || 0).toLocaleString()} · Cloud journal ${Number(row.active || 0).toLocaleString()} active, ${Number(row.removals || 0).toLocaleString()} removal operations${row.unverifiedRemovals ? " ("+row.unverifiedRemovals+" unverified)" : ""} · ${row.cloudParts || 0} parts from ${row.devices || 0} device(s)${row.pendingParts ? ` · ${row.pendingParts} local parts pending upload` : ""}.`);
  }
  lines.push("Cloud totals combine published device journals; they do not prove the phone downloaded changes. Sizes exclude database overhead, revision history and Cloudflare billing overhead. No data was deleted.");
  node.replaceChildren(...lines.map(line => { const p = document.createElement("p"); p.textContent = line; return p; }));
}

function setupPrivateScannerSyncUi() {
  const host=$("accountSyncScannerCard"); if(!host||host.dataset.bound)return;host.dataset.bound="1";
  const labels={producer:"PC: scan + share",receiver:"Phone: receive only",both:"Scan + receive + share",local:"Scan locally only",off:"Disabled"};
  let state=null,busy=false,epoch=0,intervalDirty=false,correctionsDirty=false,causalDirty=false,pendingRole=null,serviceReady=false;
  const line=message=>{$("accountSyncScannerStatus").textContent=message;};
  function buttons(){
    for(const b of host.querySelectorAll("button"))b.disabled=busy||(!serviceReady&&b.id!=="accountSyncScannerRefresh");
    $("accountSyncScannerNow").disabled=busy||!state?.unlocked||state?.paused||!["producer","receiver","both"].includes(state?.role);
    for(const b of host.querySelectorAll("[data-scanner-role]"))b.setAttribute("aria-pressed",String(b.dataset.scannerRole===state?.role));
  }
  async function refresh(){
    if(busy)return;const i=++epoch;
    const r=await runtimeMessageWithTimeout({type:"DS_QOL_SYNC_SCANNER_STATUS"},8000).catch(()=>null);
    if(i!==epoch||busy)return;
    if(!r?.ok){serviceReady=false;state=null;$("accountSyncScannerAccount").textContent="Account verification unavailable: scanner sync service not ready.";$("accountSyncScannerMode").textContent="Device role not verified; existing settings unchanged.";line(r?.error==="unknown_sync_action"||/unknown QoL sync action/i.test(r?.message||"")?"This device does not support scanner sync yet. Update the app or extension and refresh.":r?.message||"Scanner sync service unavailable. Refresh status to retry.");buttons();return;}
    serviceReady=true;
    if(r.linked&&!host.querySelector('[data-dsq-private-feature-notice]')){
      const noticeKey="dsqPrivateFeatureNotice031V1",noticeState=await storageGet([noticeKey]);
      if(i!==epoch||busy)return;
      if(noticeState?.[noticeKey]!==true){
        const notice=document.createElement("div");notice.dataset.dsqPrivateFeatureNotice="1";notice.className="sub-card";
        const heading=document.createElement("strong");heading.textContent="New optional private sync features";
        const message=document.createElement("p");message.textContent="QoL can share compact scanner data and encrypted For You profiles, learned corrections and chatbot reviews. These are separate opt-ins, not enabled by your existing settings sync. Configure scanner device roles below; configure private recommendation sync from QoL For You → Preferences.";
        const dismiss=document.createElement("button");dismiss.type="button";dismiss.textContent="Dismiss";dismiss.onclick=async()=>{if(await storageSet({[noticeKey]:true}))notice.remove();};
        notice.append(heading,message,dismiss);host.prepend(notice);
      }
    }
    state=r;if(!causalDirty)$("accountSyncCausalScanner").checked=r.causalScanner===true;if(!correctionsDirty)$("accountSyncPersonaCorrections").checked=r.personaCorrections===true;if(!intervalDirty)$("accountSyncScannerInterval").value=String(r.interval||15);
    $("accountSyncScannerAccount").textContent=(r.scope&&r.label?"Enrolled account: "+r.label+" · ":"")+(r.receipt?.label?"Verified SpicyChat account: "+r.receipt.label:"Open SpicyChat or Your Stats to verify the account before enabling sharing.")+(r.scope&&r.receipt?.key&&r.scope!==r.receipt.key?" · Different account detected; existing sharing remains pinned to the enrolled account.":"");
    const share=["producer","receiver","both"].includes(r.role);
    $("accountSyncScannerMode").textContent="This device: "+(labels[r.role]||"Local only")+" · Native scan: "+(r.scanMode||"disabled")+(share?" · "+(r.unlocked?"Encryption key saved":"Passphrase required"):"")+(r.paused?" · QoL Sync paused":"");
    const t=r.status||{};line((t.message||"Choose a device preset to get started.")+(t.lastUploadAt?" · Last upload: "+formatSyncTime(t.lastUploadAt):"")+(t.lastDownloadAt?" · Last download: "+formatSyncTime(t.lastDownloadAt):"")+(t.lastCheckAt?" · Last check: "+formatSyncTime(t.lastCheckAt):""));
    buttons();
  }
  async function verifyNative(){
    // Same identity contract as Your Stats. No need to navigate away from the active chat.
    try{
      const tabs=(await chrome.tabs.query({url:["https://spicychat.ai/*","https://www.spicychat.ai/*"]})).filter(t=>!t.discarded&&t.status!=="loading"&&!/ds-research-export|dsQol|dsQuick/i.test(t.url||"")).sort((a,b)=>Number(b.active)-Number(a.active));
      for(const t of tabs){
        try{
          const call=(message,ms)=>new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error("Reader timeout")),ms);Promise.resolve(chrome.tabs.sendMessage(t.id,message,{frameId:0})).then(r=>{clearTimeout(timer);resolve(r);},e=>{clearTimeout(timer);reject(e);});});
          const readiness=await call({type:"DSQ_YOUR_STATS_NATIVE",action:"ready"},1800);if(!readiness?.ready)continue;
          const r=await call({type:"DSQ_YOUR_STATS_NATIVE",action:"account"},30000);
          if(!r?.ok||typeof r.id!=="string"||!r.id||r.id.length>160||/[\s\x00-\x1f\x7f]/.test(r.id))continue;
          const canonical=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(r.id)?r.id.toLowerCase():r.id;
          const key=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode("dsq-your-stats-native-account-v1:"+canonical))),b=>b.toString(16).padStart(2,"0")).join("");
          if(!await storageSet({dsqScannerVerifiedSessionV1:{key,tab:t.id,label:String(r.username||"SpicyChat account").slice(0,80),checkedAt:Date.now()}}))throw Error("Could not save verified account.");
          return key;
        }catch{}
      }
    }catch{}
    const d=await storageGet(["dsqScannerVerifiedSessionV1"]);return d.dsqScannerVerifiedSessionV1?.key||state?.scope||null;
  }
  async function apply(role){
    if(busy||!serviceReady||!labels[role])return;pendingRole=role;busy=true;epoch++;buttons();line("Saving "+labels[role]+"…");
    const input=$("accountSyncScannerPass"),passphrase=input.value;let failure=null;
    const causal=$("accountSyncCausalScanner").checked;if(causal&&!state?.causalScanner&&["producer","both"].includes(role)&&!confirm("Migrate encrypted scanner membership and enabled Persona corrections when next uploaded? Update all linked devices first; older clients cannot read these formats. Continue?")){busy=false;pendingRole=null;buttons();return;}
    try{
      if(["producer","both","local"].includes(role))try{await chrome.permissions.request({permissions:["idle"]});}catch{}
      const scope=["producer","receiver","both"].includes(role)?await verifyNative():state?.scope||state?.receipt?.key;
      if(["producer","receiver","both"].includes(role)&&!scope)throw Error("Open a signed-in SpicyChat tab or connect Your Stats first.");
      const r=await runtimeMessageWithTimeout({type:"DS_QOL_SYNC_SCANNER_CONFIGURE",role,scope,interval:Number($("accountSyncScannerInterval").value),personaCorrections:$("accountSyncPersonaCorrections").checked,causalScanner:causal,passphrase},120000);
      if(!r?.ok)throw Error(r?.message||"Scanner preset could not be saved.");
      input.value="";pendingRole=null;intervalDirty=false;correctionsDirty=false;causalDirty=false;state=r;
    }catch(e){failure=e.message;input.value="";}finally{busy=false;buttons();await refresh().catch(()=>{});if(failure)line(/sendAndroidMainTabMessage is not defined/i.test(failure)?"The installed Android bridge is missing its main-tab messaging function. Update the Android app and retry. Existing scanner data is retained.":failure);}
  }
  $("accountSyncScannerPresets").addEventListener("click",e=>{const role=e.target.closest("[data-scanner-role]")?.dataset.scannerRole;if(role)void apply(role);});
  $("accountSyncScannerInterval").addEventListener("change",()=>{intervalDirty=true;});
  $("accountSyncPersonaCorrections").addEventListener("change",()=>{correctionsDirty=true;});
  $("accountSyncCausalScanner").addEventListener("change",()=>{causalDirty=true;});
  $("accountSyncScannerSave").addEventListener("click",()=>void apply(pendingRole||state?.role||"local"));
  $("accountSyncScannerRefresh").addEventListener("click",()=>void refresh());
  $("accountSyncScannerNow").addEventListener("click",async()=>{if(busy||!serviceReady)return;busy=true;buttons();line("Checking encrypted scanner data…");let failure=null;try{const r=await runtimeMessageWithTimeout({type:"DS_QOL_SYNC_SCANNER_NOW"},120000);if(!r?.ok)throw Error(r?.message||"Scanner sync failed.");}catch(e){failure=e.message;}finally{busy=false;await refresh().catch(()=>{});buttons();if(failure)line(/sendAndroidMainTabMessage is not defined/i.test(failure)?"The installed Android bridge is missing its main-tab messaging function. Update the Android app and retry. Existing scanner data is retained.":failure);}});
  chrome.storage.onChanged.addListener((changes,area)=>{if(area==="local"&&(changes.dsqScannerSyncConfigV1||changes.dsqScannerSyncStatusV1||changes.dsqScannerVerifiedSessionV1||changes.qolSyncStateV1)&&!busy&&!document.hidden&&host.getClientRects().length)void refresh().catch(()=>{});});
  // Also refresh after switching to the Account tab; no private network request is made here.
  document.addEventListener("visibilitychange",()=>{if(!document.hidden)void refresh().catch(()=>{});});
  // The card may be mounted while hidden. Refresh its local status when it becomes visible.
  if(typeof IntersectionObserver==="function"){const observer=new IntersectionObserver(entries=>{if(entries.some(e=>e.isIntersecting))void refresh().catch(()=>{});});observer.observe(host);window.addEventListener("pagehide",()=>observer.disconnect(),{once:true});}
  buttons();void refresh().catch(()=>{});
}

function setupAccountSyncFoundation() {
  setupAccountSyncCategorySelectionGuard();
  setupPrivateScannerSyncUi();
  $("accountSyncInspectCloud")?.addEventListener("click", async () => {
    const node = $("accountSyncCloudAuditResults");
    setAccountSyncBusy(true, "Reading current cloud data without changing it…");
    if (node) node.textContent = "Reading saved cloud keys and list journals…";
    try {
      const result = await runtimeMessageWithTimeout({ type: "DS_QOL_SYNC_INSPECT_CLOUD" }, 120000);
      renderAccountSyncCloudAudit(result);
    } catch (error) {
      renderAccountSyncCloudAudit({ ok: false, message: error?.message || String(error) });
    } finally { setAccountSyncBusy(false); }
  });
  const describeSyncPlan = () => {
    const prefs = readSyncDevicePrefsUi();
    const labels = { off: "off", "two-way": "upload + download", "upload-only": "upload only", "download-only": "download only", manual: "manual only" };
    const settingsLabel = labels[prefs.mode] || "off";
    const settingCount = prefs.mode === "off" ? 0 : Array.isArray(prefs.allowedKeys) ? prefs.allowedKeys.length : "all supported";
    const listNames = { blockedBots: "Blocked", favoriteBots: "Favorites", laterBots: "Later", notInterestedBots: "Not Interested", openedChats: "Opened" };
    const lists = ACCOUNT_SYNC_LIST_NAMES.filter(name => prefs.listModes?.[name] !== "off")
      .map(name => `${listNames[name]}: ${labels[prefs.listModes[name]] || "off"}`);
    const uploadCount = ACCOUNT_SYNC_LIST_NAMES.filter(name => ["two-way", "upload-only"].includes(prefs.listModes?.[name])).length + (["two-way", "upload-only"].includes(prefs.mode) ? 1 : 0);
    const el = $("accountSyncDirectionPreview");
    if (el) el.textContent = `Unsaved preview · Settings: ${settingsLabel} (${settingCount} keys). Lists: ${lists.join("; ") || "none"}. ${uploadCount ? "This selection allows uploading data from this device." : "No automatic upload directions selected."} Pictures, memories, drafts and chat text are not uploaded by this sync service.`;
  };
  $("accountSyncPreviewChoices")?.addEventListener("click", describeSyncPlan);
  // One-click *device-local* list presets. No other scopes/settings are synced.
  // List removals are handled by the existing per-device tombstone journal.
  const phoneListPresets = [
    ["accountSyncAndroidBlockedReceive", "download-only", false],
    ["accountSyncAndroidBlockedUpload", "upload-only", false],
    ["accountSyncAndroidBlockedTwoWay", "two-way", false],
    ["accountSyncAndroidBlockedLaterReceive", "download-only", true],
    ["accountSyncAndroidBlockedLaterUpload", "upload-only", true],
    ["accountSyncAndroidBlockedLaterTwoWay", "two-way", true]
  ];
  // Presets affect only saved lists on this device, not preferences or chats.
  const savePhoneListsPreset = async (direction, includeLater) => {
    if (!["download-only", "upload-only", "two-way"].includes(direction)) return;
    const map = { "download-only": "Receive", "upload-only": "Upload", "two-way": "Two-way" };
    const label = includeLater ? "Blocked + Later" : "Blocked";
    const status = $("accountSyncActionStatus");
    const buttons = phoneListPresets.map(([id]) => $(id)).filter(Boolean);
    for (const btn of buttons) btn.disabled = true;
    if (status) status.textContent = `Saving ${map[direction].toLowerCase()} ${label} sync on this device…`;
    const listModes = Object.fromEntries(ACCOUNT_SYNC_LIST_NAMES.map(name =>
      [name, name === "blockedBots" || (includeLater && name === "laterBots") ? direction : "off"]));
    const prefs = { mode: "off", allowedKeys: [], scopes: [], listModes };
    try {
      const result = await runtimeMessageWithTimeout({ type: "DS_QOL_SYNC_SET_DEVICE_PREFS", prefs }, 30000);
      if (!result?.ok) {
        if (status) status.textContent = `Could not save ${label} sync: ${result?.message || result?.error || "unknown error"}`;
        return;
      }
      accountSyncUserEditing = false;
      accountSyncSelectedPrefs = result.prefs;
      await refreshAccountSyncUi({ refreshDevices: false });
      if (status) status.textContent = `${map[direction]} ${label} bot IDs${includeLater ? "" : "/names"} only. Other lists, settings and chat text stay excluded. Link if necessary, then Sync now. Periodic checks use your device's selected interval, plus checks after edits settle.`;
    } catch (error) {
      if (status) status.textContent = `Could not save ${label} sync: ${error?.message || String(error)}`;
    } finally { for (const btn of buttons) btn.disabled = false; }
  };
  for (const [id, direction, includeLater] of phoneListPresets) {
    $(id)?.addEventListener("click", () => void savePhoneListsPreset(direction, includeLater));
  }

  // One-click setup uses the existing cloud sync/merge service, with no new
  // background polling. Each device must be explicitly linked by the user.
  async function simpleBlockedLaterSetup(direction) {
    const status = $("accountSyncActionStatus");
    const link = await runtimeMessageWithTimeout({ type: "DS_QOL_SYNC_STATUS" }, 8000).catch(() => null);
    if (!link?.linked) {
      if (status) status.textContent = "Link this device to your QoL account first, then choose how Blocked + Later should sync.";
      return;
    }
    const prefs = { mode: "off", allowedKeys: [], scopes: [], listModes: {
      blockedBots: direction, laterBots: direction,
      favoriteBots: "off", notInterestedBots: "off", openedChats: "off"
    }};
    setAccountSyncBusy(true, "Saving Blocked + Later sync choices…");
    try {
      const saved = await runtimeMessageWithTimeout({ type: "DS_QOL_SYNC_SET_DEVICE_PREFS", prefs }, 30000);
      if (!saved?.ok) {
        if (status) status.textContent = `Couldn't save the list sync setup: ${saved?.message || saved?.error || "unknown error"}`;
        return;
      }
      accountSyncUserEditing = false;
      accountSyncSelectedPrefs = saved.prefs;
      const remote = await runtimeMessageWithTimeout({ type: "DS_QOL_SYNC_STATUS" }, 8000);
      const state = normalizeQolSyncState(remote?.state);
      if (!remote?.linked) {
        if (status) status.textContent = "List sync choices saved. Link this device to your QoL account to start syncing.";
      } else if (state.paused) {
        if (status) status.textContent = "List sync choices saved. Sync is paused on this device; resume it to apply changes.";
      } else {
        if (status) status.textContent = "Syncing Blocked + Later with linked devices…";
        const result = await runtimeMessageWithTimeout({ type: "DS_QOL_SYNC_NOW" }, 120000);
        if (status) status.textContent = result?.ok
          ? (result.receipt?.at ? "Blocked + Later sync verified on this device. Changes will also sync automatically." : "Sync returned without a verified receipt. Check device directions and runtime compatibility.")
          : `List sync choices saved, but the first sync needs a retry: ${result?.message || result?.error || "unknown error"}`;
      }
    } catch (error) {
      if (status) status.textContent = `Blocked + Later sync setup: ${error?.message || String(error)}`;
    } finally {
      setAccountSyncBusy(false);
      await refreshAccountSyncUi({ refreshDevices: false }).catch(() => {});
    }
  }
  $("accountSyncSimpleTwoWay")?.addEventListener("click", () => void simpleBlockedLaterSetup("two-way"));
  $("accountSyncSimpleReceive")?.addEventListener("click", () => void simpleBlockedLaterSetup("download-only"));

  // Read-only, on-demand status breakdown. "Unavailable" is a historical
  // verified state, not proof that a bot was deleted; unknown stays unknown.
  $("accountSyncCheckBlockedStatus")?.addEventListener("click", async () => {
    const host = $("accountSyncBlockedStatus");
    if (!host) return;
    const button = $("accountSyncCheckBlockedStatus");
    if (button) button.disabled = true;
    host.textContent = "Checking this device's saved lists…";
    try {
      const data = await storageGet(["blockedBots", "laterBots", "botAvailability", "botUnavailableRecovery"]);
      // Availability may live in the existing large-data IndexedDB store.
      // Read it on demand; don't run saved-manager cleanup just for a preview.
      if (typeof readLargeStorageForRequest === "function") {
        try {
          const large = await readLargeStorageForRequest([BOT_AVAILABILITY_KEY]);
          if (large?.[BOT_AVAILABILITY_KEY]?.meta) data.botAvailability = large[BOT_AVAILABILITY_KEY];
        } catch {} // Keep available legacy data; unknown remains unknown.
      }
      const blocked = [...new Set((data.blockedBots?.ids || []).map(id => String(id || "").toLowerCase()).filter(Boolean))];
      const later = [...new Set((data.laterBots?.ids || []).map(id => String(id || "").toLowerCase()).filter(Boolean))];
      const checks = data.botAvailability?.meta || {};
      const recovery = data.botUnavailableRecovery?.meta || {};
      const totals = { available: 0, unavailable: 0, unknown: 0 };
      const unavailable = [];
      let recoveryCount = 0;
      for (const id of blocked) {
        const entry = checks[id];
        if (entry?.status === "available") totals.available++;
        else if (entry?.status === "unavailable") { totals.unavailable++; unavailable.push({ id, entry }); }
        else totals.unknown++;
        if (recovery[id]) recoveryCount++;
      }
      host.replaceChildren();
      const summary = document.createElement("p");
      summary.textContent = `${blocked.length} blocked bots · ${later.length} Later bots on this device. Blocked availability: ${totals.available} last checked available; ${totals.unavailable} last marked unavailable; ${totals.unknown} not confirmed (unchecked or unknown). ${recoveryCount} blocked bots have saved unavailable-bot recovery records.`;
      host.append(summary);
      const note = document.createElement("p");
      note.textContent = "Unavailable does not necessarily mean deleted or permanently removed. Checking doesn't delete or unblock bots, and metadata stored only on your PC isn't lost when the IDs sync to your phone.";
      host.append(note);
      if (unavailable.length) {
        const details = document.createElement("details");
        const title = document.createElement("summary");
        title.textContent = `Review ${unavailable.length} previously unavailable blocked bot${unavailable.length === 1 ? "" : "s"}`;
        details.append(title);
        for (const { id, entry } of unavailable.slice(0, 100)) {
          const p = document.createElement("p");
          const link = document.createElement("a");
          link.textContent = String(entry?.name || data.blockedBots?.meta?.[id]?.name || "Open bot profile").slice(0, 100);
          if (/^[0-9a-f-]{20,80}$/.test(id)) {
            link.href = `https://spicychat.ai/chatbot/${encodeURIComponent(id)}`;
            link.target = "_blank"; link.rel = "noopener noreferrer";
          }
          p.append(link, document.createTextNode(` · last status unavailable${Number(entry?.checkedAt) ? ` (${new Date(Number(entry.checkedAt)).toLocaleDateString()})` : ""}; recheck before treating as deleted`));
          details.append(p);
        }
        if (unavailable.length > 100) details.append(document.createTextNode(`${unavailable.length - 100} more not displayed.`));
        host.append(details);
      }
    } catch (error) {
      host.textContent = `Couldn't read saved lists: ${error?.message || String(error)}`;
    } finally { if (button) button.disabled = false; }
  });
  $("accountSyncQuickModes")?.addEventListener("click", event => {
    const preset = event.target?.closest?.("[data-sync-preset]")?.dataset?.syncPreset;
    if (!["all-off", "blocked-only", "desktop-upload", "all-two-way"].includes(preset)) return;
    const mode = $("accountSyncSettingsMode");
    if (mode) mode.value = preset === "desktop-upload" ? "upload-only" : preset === "all-two-way" ? "two-way" : "off";
    const limit = $("accountSyncLimitSettings");
    if (limit) {
      limit.checked = false;
      if ($("accountSyncSettingSelection")) $("accountSyncSettingSelection").hidden = true;
    }
    for (const name of ACCOUNT_SYNC_LIST_NAMES) {
      const select = document.querySelector(`[data-sync-list="${name}"]`);
      if (select) select.value = preset === "all-two-way" ? "two-way" : preset === "blocked-only" && name === "blockedBots" ? "two-way" : "off";
    }
    accountSyncUserEditing = true;
    describeSyncPlan();
  });
  refreshAccountSyncUi({ refreshDevices: false }).catch(() => {});
  $("accountSyncDevicePreferences")?.addEventListener("change", event => {
    if (event.target?.id === "accountSyncLimitSettings") {
      $("accountSyncSettingSelection").hidden = !event.target.checked;
      if (event.target.checked && !$("accountSyncSettingsChecklist")?.children.length) {
        setupSyncSettingsChecklist(accountSyncSelectedPrefs || {});
      }
    }
    accountSyncUserEditing = true;
  });
  $("accountSyncTextGroups")?.addEventListener("click", event => {
    const name = event.target?.closest?.("button[data-sync-text-group]")?.dataset.syncTextGroup;
    const matches = TEXT_SYNC_SETTING_GROUPS[name];
    if (!matches) return;
    const limited = $("accountSyncLimitSettings"), checklist = $("accountSyncSettingsChecklist");
    const details = $("accountSyncSettingChoices"), selection = $("accountSyncSettingSelection");
    if (!limited || !checklist || !details || !selection) return;
    // All-settings already includes these keys. Do not convert it into a
    // narrow selection or silently change upload/download directions.
    if (!limited.checked && $("accountSyncSettingsMode")?.value !== "off") {
      $("accountSyncTextGroupStatus").textContent = "All-settings mode already includes these preferences. Enable selected-settings mode to choose a smaller subset.";
      return;
    }
    if (!limited.checked || !checklist.children.length) {
      setupSyncSettingsChecklist({allowedKeys: limited.checked ? (accountSyncSelectedPrefs?.allowedKeys || []) : []});
    }
    limited.checked = true; selection.hidden = false; details.open = true;
    for (const input of checklist.querySelectorAll("input[data-setting-key]")) if (matches(input.dataset.settingKey)) input.checked = true;
    const search = $("accountSyncSearchSetting"); if(search){search.value="";search.dispatchEvent(new Event("input",{bubbles:true}));}
    accountSyncUserEditing = true;
    $("accountSyncTextGroupStatus").textContent = "Added to the selection. Review the checked settings and save device sync choices. Choose a sync direction if settings sync is off.";
  });
  $("accountSyncSearchSetting")?.addEventListener("input", event => {
    const term = String(event.target.value || "").toLowerCase();
    document.querySelectorAll("#accountSyncSettingsChecklist .account-sync-setting-entry").forEach(row => {
      row.hidden = !!term && !row.textContent.toLowerCase().includes(term);
    });
  });
  $("accountSyncSavePreferences")?.addEventListener("click", async () => {
    const prefs = readSyncDevicePrefsUi();
    setAccountSyncBusy(true, "Saving device sync choices…");
    const result = await runtimeMessageWithTimeout({ type: "DS_QOL_SYNC_SET_DEVICE_PREFS", prefs }, 20000);
    setAccountSyncBusy(false);
    if (result?.ok) {
      accountSyncUserEditing = false;
      accountSyncSelectedPrefs = result.prefs;
      $("accountSyncActionStatus").textContent = "Device sync choices saved. Use Sync now to apply changes.";
      await refreshAccountSyncUi({ refreshDevices: false });
    } else $("accountSyncActionStatus").textContent = result?.message || "Could not save sync choices.";
  });

  $("copyAccountSyncDeviceId")?.addEventListener("click", async () => {
    const state = await ensureQolSyncState();
    try {
      await navigator.clipboard.writeText(state.deviceId);
      showSettingsToast("Sync device ID copied.");
    } catch {
      showSettingsToast("Could not copy the device ID.");
    }
  });

  $("accountSyncCreate")?.addEventListener("click", async () => {
    const feedback = $("accountSyncCreateFeedback");
    const report = message => {
      if (feedback) feedback.textContent = message;
      const status = $("accountSyncActionStatus");
      if (status) status.textContent = message;
    };
    setAccountSyncBusy(true, "Checking Firefox/Chrome sync service…");
    report("Checking the extension's background sync service…");
    try {
      const ready = await runtimeMessageWithTimeout({ type: "DS_QOL_SYNC_STATUS" }, 6500);
      if (ready?.ok !== true) {
        report(ready?.message
          ? `Sync background service unavailable: ${ready.message}. Reload the extension and reopen QoL Settings; no account was created.`
          : "Sync background service is not responding. Reload the extension and reopen QoL Settings. If it persists, export a support report; no account was created.");
        return;
      }
      if (ready.linked) {
        report("This device is already linked. Use Sync now or view its linked devices instead.");
        return;
      }
      report("Creating QoL account…");
      const result = await runtimeMessageWithTimeout({ type: "DS_QOL_SYNC_CREATE_ACCOUNT", meta: syncDeviceMeta() }, 120000);
      if (!result?.ok) {
        report(result?.__dsTimeout ? "Account request timed out. Check whether an account was linked before retrying; the service may have finished after this page stopped waiting."
          : result?.message || "Account request failed or the background service stopped responding. Check the sync status and support report before retrying.");
        return;
      }
      if (result.initialSyncOk === false || result.sync?.ok === false) {
        const detail = result.sync?.message ? ` ${result.sync.message}` : "";
        report(`Account created, but the first settings sync failed.${detail} Use Sync now to retry.`);
        showSettingsToast("QoL account created; first sync needs a retry.");
      } else {
        report("Account created. Your current settings were uploaded and automatic sync is on.");
        showSettingsToast("QoL sync account created.");
      }
      await refreshAccountSyncUi({ refreshDevices: true });
    } catch (error) {
      report(`Account setup couldn't finish: ${error?.message || String(error)}`);
    } finally {
      setAccountSyncBusy(false);
    }
  });

  $("accountSyncLink")?.addEventListener("click", async () => {
    const code = String($("accountSyncLinkCode")?.value || "").trim();
    if (!code) {
      $("accountSyncActionStatus").textContent = "Enter the one-use code from a linked device first.";
      return;
    }
    const initialChoice = $("accountSyncLinkChoice")?.value || "choose";
    const initialOptions = initialChoice === "blocked" ? { mode: "off", blockedOnly: true,
      blockedListMode: (PLATFORM_API?.detectEnvironment?.()?.android || detectSettingsEnvironment()?.android) ? "download-only" : "two-way" } :
      initialChoice === "settings" ? { mode: "download-only" } : { mode: "off" };
    setAccountSyncBusy(true, "Linking this device with the selected sync options…");
    const result = await runtimeMessageWithTimeout({ type: "DS_QOL_SYNC_LINK_ACCOUNT", code, meta: syncDeviceMeta(), initialOptions }, 120000);
    setAccountSyncBusy(false);
    if (!result?.ok) {
      $("accountSyncActionStatus").textContent = result?.message || "Could not link this device.";
      return;
    }
    if ($("accountSyncLinkCode")) $("accountSyncLinkCode").value = "";
    if (result.initialSyncOk === false || result.sync?.ok === false) {
      const detail = result.sync?.message ? ` ${result.sync.message}` : "";
      $("accountSyncActionStatus").textContent = `Device linked, but the first settings download failed.${detail} Use Sync now to retry.`;
      showSettingsToast("Device linked; first sync needs a retry.");
    } else {
      $("accountSyncActionStatus").textContent = initialChoice === "choose"
        ? "Linked. Local settings were not changed. Choose which settings and lists to sync below."
        : initialChoice === "blocked" ? "Linked. Blocked bots were merged. Other settings were left alone."
        : "Linked. Account settings downloaded; other saved lists remain local.";
      showSettingsToast("Device linked to QoL sync.");
    }
    await refreshAccountSyncUi({ refreshDevices: true });
  });

  $("accountSyncNow")?.addEventListener("click", async () => {
    setAccountSyncBusy(true, "Syncing now…");
    try {
      const result = await runtimeMessageWithTimeout({ type: "DS_QOL_SYNC_NOW" }, 120000);
      $("accountSyncActionStatus").textContent = result?.ok
        ? (result.receipt?.at ? "Sync verified on this device; see the receipt below." :
          result.skipped ? "No new cloud operation was needed or allowed. Check the selected sync directions." :
          "Sync returned without a verified receipt; check the installed runtime and device directions.")
        : friendlyCloudSyncError(result?.message || result?.error);
      if (result?.receipt?.at && result?.ok) showSettingsToast("QoL sync verified on this device.");
    } catch (error) {
      $("accountSyncActionStatus").textContent = friendlyCloudSyncError(error?.message);
    } finally {
      setAccountSyncBusy(false);
      await refreshAccountSyncUi({ refreshDevices: false });
    }
  });

  $("accountSyncPause")?.addEventListener("click", async () => {
    const current = await runtimeMessageWithTimeout({ type: "DS_QOL_SYNC_STATUS" }, 8000);
    const state = normalizeQolSyncState(current?.state);
    setAccountSyncBusy(true, state.paused ? "Resuming sync…" : "Pausing sync…");
    const result = await runtimeMessageWithTimeout({ type: "DS_QOL_SYNC_SET_PAUSED", paused: !state.paused }, 30000);
    setAccountSyncBusy(false);
    $("accountSyncActionStatus").textContent = result?.ok ? (!state.paused ? "Automatic sync paused on this device." : "Automatic sync resumed.") : (result?.message || "Could not change sync state.");
    await refreshAccountSyncUi({ refreshDevices: false });
  });

  // Both controls share one request and one error path. The previous link
  // code was displayed below a long preferences form, making a successful
  // click look like a no-op. Keep feedback next to the clicked button.
  const requestDeviceLinkCode = async source => {
    if (accountSyncBusy) return;
    const shortStatus = $(source === "top" ? "accountSyncAddDeviceStatus" : "accountSyncLinkCodeStatus");
    const report = message => {
      if (shortStatus) shortStatus.textContent = message;
      const main = $("accountSyncActionStatus");
      if (main) main.textContent = message;
    };
    report("Checking QoL Cloud account link…");
    try {
      const status = await runtimeMessageWithTimeout({ type: "DS_QOL_SYNC_STATUS" }, 8000);
      if (!status?.ok || !status.linked) {
        report(status?.message || "This browser is not linked to QoL Cloud. Create an account or enter an existing device's link code first.");
        $("accountSyncSetup")?.scrollIntoView?.({ behavior: "smooth", block: "start" });
        return;
      }
      setAccountSyncBusy(true, "Creating one-use link code…");
      report("Creating one-use link code…");
      const result = await runtimeMessageWithTimeout({ type: "DS_QOL_SYNC_CREATE_LINK_CODE" }, 16000);
      if (!result?.ok) {
        report(result?.message || result?.error || "Could not create a link code. Try again after checking the connection.");
        return;
      }
      accountSyncLastLinkCode = {
        ...result,
        code: String(result.code || result.linkCode || result.link_code || "").trim()
      };
      renderAccountSyncLinkCode();
      if ($("accountSyncGeneratedCodeBox")?.hidden) {
        report("QoL Cloud returned no valid link code or expiry. No device was linked. Please download support info.");
        return;
      }
      report("Link code ready. Enter it under Link existing account on the other device before it expires.");
      $("accountSyncGeneratedCodeBox")?.scrollIntoView?.({ behavior: "smooth", block: "center" });
    } catch (error) {
      report(`Unable to generate link code: ${error?.message || String(error)}`);
    } finally {
      setAccountSyncBusy(false);
    }
  };
  $("accountSyncAddDevice")?.addEventListener("click", () => { void requestDeviceLinkCode("top"); });
  $("accountSyncCreateLinkCode")?.addEventListener("click", () => { void requestDeviceLinkCode("linked"); });

  $("accountSyncCopyLinkCode")?.addEventListener("click", async () => {
    if (!accountSyncLastLinkCode?.code) return;
    try {
      await navigator.clipboard.writeText(accountSyncLastLinkCode.code);
      showSettingsToast("Link code copied.");
    } catch {
      showSettingsToast("Could not copy the link code.");
    }
  });

  $("accountSyncRefreshDevices")?.addEventListener("click", async () => {
    setAccountSyncBusy(true, "Refreshing linked devices…");
    try {
      const result = await refreshAccountSyncUi({ refreshDevices: true });
      if (!result?.stale) $("accountSyncActionStatus").textContent = result?.deviceError || "Device list refreshed.";
    } catch {
      $("accountSyncActionStatus").textContent = "Could not refresh linked devices.";
    } finally { setAccountSyncBusy(false); }
  });

  $("accountSyncDisconnectLocal")?.addEventListener("click", async () => {
    if (!confirm("Disconnect this browser from the QoL account locally? This does not delete your QoL settings. If you want to revoke the device from the account, use another linked device's Unlink button first.")) return;
    ++accountSyncUiEpoch;
    setAccountSyncBusy(true, "Disconnecting this browser…");
    const result = await runtimeMessageWithTimeout({ type: "DS_QOL_SYNC_DISCONNECT_LOCAL" }, 12000);
    setAccountSyncBusy(false);
    if (!result?.ok) {
      $("accountSyncActionStatus").textContent = result?.message || "Could not disconnect this browser.";
      return;
    }
    accountSyncDevicesCache = [];
    accountSyncLastLinkCode = null;
    $("accountSyncActionStatus").textContent = "This browser is no longer linked. Local settings were kept.";
    showSettingsToast("QoL account disconnected on this browser.");
    await refreshAccountSyncUi({ refreshDevices: false });
  });

  $("resetAccountSyncDeviceId")?.addEventListener("click", async () => {
    const status = await runtimeMessageWithTimeout({ type: "DS_QOL_SYNC_STATUS" }, 8000);
    if (status?.linked) {
      showSettingsToast("Disconnect this device from Account & Sync before resetting its local identity.");
      return;
    }
    if (!confirm("Reset this device's local QoL sync identity? No settings are deleted.")) return;
    await ensureQolSyncState({ resetDevice: true });
    await refreshAccountSyncUi();
    showSettingsToast("Local sync device identity reset. Your settings were not changed.");
  });
}

