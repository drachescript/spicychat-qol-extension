
function setBlockedBotNameRepairStatus(text = "") {
  const status = $("blockedBotNameRepairStatus");
  if (status) status.textContent = text;
}

async function repairBlockedBotNames() {
  await ensureBlockingDataLoaded();
  const button = $("repairBlockedBotNames");
  if (blockedBotNameRepairRunning) {
    blockedBotNameRepairStopRequested = true;
    if (button) button.textContent = "Stopping...";
    setBlockedBotNameRepairStatus("Stopping after the current profile...");
    return;
  }

  const locallyRepaired = repairBlockedNamesFromLocalMetadata();
  const targets = (blockedState.ids || []).filter(id => {
    const item = blockedState.meta?.[id] || {};
    return isPlaceholderBotName(item.name, id);
  });

  if (!targets.length) {
    if (locallyRepaired) {
      await storageSet({ [BLOCKED_BOTS_KEY]: blockedState });
      renderBotManager("blocked");
      showSettingsToast(`Repaired ${locallyRepaired} blocked bot name${locallyRepaired === 1 ? "" : "s"} from saved local metadata.`);
    } else {
      showSettingsToast("No bad blocked-bot names were found.");
    }
    setBlockedBotNameRepairStatus("");
    return;
  }

  blockedBotNameRepairRunning = true;
  blockedBotNameRepairStopRequested = false;
  if (button) {
    button.disabled = false;
    button.textContent = "Stop name repair";
  }

  let repaired = locallyRepaired;
  let checked = 0;
  let rateLimited = false;

  try {
    for (const id of targets) {
      if (blockedBotNameRepairStopRequested) break;
      checked++;
      setBlockedBotNameRepairStatus(`Checking ${checked}/${targets.length} · ${repaired} repaired`);

      const item = blockedState.meta?.[id] || {};
      const checkedBot = await checkBotAvailability({
        id,
        name: item.name || id,
        image: item.image || "",
        creator: item.creator || item.creatorName || item.creatorHandle || "",
        chatUrl: item.chatUrl || `https://spicychat.ai/chat/${id}`
      });

      if (checkedBot.httpStatus === 429) {
        rateLimited = true;
        break;
      }

      const profileName = normalizeBotSnapshot(checkedBot.snapshot || {}).fields?.name || "";
      if (checkedBot.status === "available" && !isPlaceholderBotName(profileName, id)) {
        blockedState.meta[id] = {
          ...item,
          id,
          name: profileName,
          image: item.image || checkedBot.snapshot?.fields?.image || checkedBot.image || "",
          creator: item.creator || checkedBot.snapshot?.fields?.creator || checkedBot.creator || "",
          profileUrl: item.profileUrl || `https://spicychat.ai/chatbot/${id}`,
          chatUrl: item.chatUrl || `https://spicychat.ai/chat/${id}`
        };
        repaired++;
      }

      // Save periodically so a long repair does not lose progress if Settings closes.
      if (checked % 10 === 0) {
        await storageSet({ [BLOCKED_BOTS_KEY]: blockedState });
        renderBotManager("blocked");
      }

      await new Promise(resolve => setTimeout(resolve, 220));
    }
  } finally {
    blockedBotNameRepairRunning = false;
    const stopped = blockedBotNameRepairStopRequested;
    blockedBotNameRepairStopRequested = false;
    await storageSet({ [BLOCKED_BOTS_KEY]: blockedState });
    renderBotManager("blocked");
    if (button) {
      button.disabled = false;
      button.textContent = "Repair bad names";
    }

    if (rateLimited) {
      setBlockedBotNameRepairStatus(`Stopped: SpicyChat rate-limited the repair · ${repaired} repaired`);
      showSettingsToast(`Repaired ${repaired} name${repaired === 1 ? "" : "s"}, then SpicyChat rate-limited the profile checks. You can continue later.`);
    } else if (stopped) {
      setBlockedBotNameRepairStatus(`Stopped · ${repaired} repaired`);
      showSettingsToast(`Name repair stopped. ${repaired} blocked bot name${repaired === 1 ? "" : "s"} repaired so far.`);
    } else {
      setBlockedBotNameRepairStatus(`Done · ${repaired} repaired`);
      showSettingsToast(`Repaired ${repaired} blocked bot name${repaired === 1 ? "" : "s"}.`);
    }
  }
}

function setupBotManagerControls(kind) {
  if (kind === "blocked") {
    $("repairBlockedBotNames")?.addEventListener("click", repairBlockedBotNames);
    $("bulkDislikeBlockedBots")?.addEventListener("click", () => bulkDislikeBlockedBots().catch(() => showSettingsToast("Bulk Dislike failed.")));
    $("resumeBlockedDislikeRun")?.addEventListener("click", () => runBlockedBulkDislike("resume").catch(() => showSettingsToast("Could not resume Bulk Dislike.")));
    $("retryFailedBlockedDislikes")?.addEventListener("click", () => runBlockedBulkDislike("failed").catch(() => showSettingsToast("Could not retry failed dislikes.")));
    $("clearBlockedDislikeHistory")?.addEventListener("click", () => clearBlockedDislikeHistory().catch(() => showSettingsToast("Could not clear handled dislike history.")));
    $("resetAndRedoBlockedDislikes")?.addEventListener("click", () => resetAndRedoBlockedDislikes().catch(() => showSettingsToast("Could not reset and redo blocked dislikes.")));
    $("bulkLessLikeBlockedBots")?.addEventListener("click", () => bulkLessLikeBlockedBots().catch(() => showSettingsToast("Stop recommending bulk run failed.")));
    $("resumeBlockedLessLikeRun")?.addEventListener("click", () => runBlockedBulkLessLike("resume").catch(() => showSettingsToast("Could not resume Stop recommending.")));
    $("retryFailedBlockedLessLikes")?.addEventListener("click", () => runBlockedBulkLessLike("failed").catch(() => showSettingsToast("Could not retry failed Stop recommending actions.")));
    $("clearBlockedLessLikeHistory")?.addEventListener("click", () => clearBlockedLessLikeHistory().catch(() => showSettingsToast("Could not clear Stop recommending history.")));
    $("resetAndRedoBlockedLessLikes")?.addEventListener("click", () => resetAndRedoBlockedLessLikes().catch(() => showSettingsToast("Could not reset and redo Stop recommending history.")));
    $("blockedBotDislikeFilter")?.addEventListener("change", () => {
      botManagerUiState.blocked.visible = 10;
      botManagerUiState.blocked.collapsed = true;
      renderBotManager("blocked");
    });
    $("blockedBotLessLikeFilter")?.addEventListener("change", () => {
      botManagerUiState.blocked.visible = 10;
      botManagerUiState.blocked.collapsed = true;
      renderBotManager("blocked");
    });
    $("blockedBotApplyBulk")?.addEventListener("click", () => applyBlockedBotBulkAction().catch(() => showSettingsToast("Blocked bot bulk action failed.")));
  }

  if (["blocked", "favorite", "later"].includes(kind)) {
    $(managerElementId(kind, "SelectShown"))?.addEventListener("click", () => {
      const selected = botManagerBulkSet(kind);
      botManagerShownEntries(kind).forEach(entry => entry.id && selected.add(entry.id));
      renderBotManager(kind);
    });
    $(managerElementId(kind, "SelectMatches"))?.addEventListener("click", () => {
      const selected = botManagerBulkSet(kind);
      getBotManagerEntries(kind).forEach(entry => entry.id && selected.add(entry.id));
      renderBotManager(kind);
    });
    $(managerElementId(kind, "ClearSelection"))?.addEventListener("click", () => {
      botManagerBulkSet(kind).clear();
      renderBotManager(kind);
    });
    if (["favorite", "later"].includes(kind)) {
      $(managerElementId(kind, "ApplyBulk"))?.addEventListener("click", () => {
        applyBotManagerBulkAction(kind).catch(() => showSettingsToast("Bulk action failed."));
      });
    }
  }

  const search = $(managerElementId(kind, "Search"));
  const showMore = $(managerElementId(kind, "ShowMore"));
  const showLess = $(managerElementId(kind, "ShowLess"));
  const collapse = $(managerElementId(kind, "Collapse"));
  const sort = ["blocked", "later", "favorite", "opened"].includes(kind)
    ? $(managerElementId(kind, "SortMode"))
    : null;

  sort?.addEventListener("change", () => {
    botManagerUiState[kind].visible = 10;
    botManagerUiState[kind].collapsed = true;
    renderBotManager(kind);
  });

  const relation = ["favorite", "later"].includes(kind) ? $(managerElementId(kind, "RelationFilter")) : null;
  const folder = ["favorite", "later"].includes(kind) ? $(managerElementId(kind, "FolderFilter")) : null;
  const stateFilter = ["favorite", "later"].includes(kind) ? $(managerElementId(kind, "StateFilter")) : null;
  for (const control of [relation, folder, stateFilter]) {
    control?.addEventListener("change", () => {
      botManagerUiState[kind].visible = 10;
      botManagerUiState[kind].collapsed = true;
      renderBotManager(kind);
    });
  }

  const renderSearch = debounceCallback(() => {
    botManagerUiState[kind].query = search?.value || "";
    botManagerUiState[kind].visible = 10;
    botManagerUiState[kind].collapsed = true;
    renderBotManager(kind);
  });
  search?.addEventListener("input", renderSearch);
  const creatorFilter = ["favorite", "later"].includes(kind) ? $(managerElementId(kind, "CreatorFilter")) : null;
  creatorFilter?.addEventListener("input", debounceCallback(() => {
    botManagerUiState[kind].visible = 10;
    botManagerUiState[kind].collapsed = true;
    renderBotManager(kind);
  }));

  showMore?.addEventListener("click", () => {
    botManagerUiState[kind].collapsed = true;
    botManagerUiState[kind].visible = Math.min(
      5000,
      Number(botManagerUiState[kind].visible || 10) + 10
    );
    renderBotManager(kind);
  });

  showLess?.addEventListener("click", () => {
    botManagerUiState[kind].visible = 10;
    botManagerUiState[kind].collapsed = true;
    renderBotManager(kind);
  });

  collapse?.addEventListener("click", () => {
    const entries = getBotManagerEntries(kind);
    const current = Number(botManagerUiState[kind].visible || 10);
    if (current <= 10) {
      botManagerUiState[kind].collapsed = false;
      botManagerUiState[kind].visible = Math.min(100, entries.length);
    } else {
      botManagerUiState[kind].collapsed = true;
      botManagerUiState[kind].visible = 10;
    }
    renderBotManager(kind);
  });
}

function setupFavoriteCreatorControls() {
  const showMore = $("favoriteCreatorShowMore");
  const showLess = $("favoriteCreatorShowLess");
  const collapse = $("favoriteCreatorCollapse");

  showMore?.addEventListener("click", () => {
    favoriteCreatorUiState.collapsed = true;
    favoriteCreatorUiState.visible = Math.min(
      5000,
      Number(favoriteCreatorUiState.visible || 20) + 20
    );
    renderFavoriteCreators();
  });

  showLess?.addEventListener("click", () => {
    favoriteCreatorUiState.visible = 20;
    favoriteCreatorUiState.collapsed = true;
    renderFavoriteCreators();
  });

  collapse?.addEventListener("click", () => {
    const entries = creatorEntriesFromStore(favoriteCreatorState);
    const current = Number(favoriteCreatorUiState.visible || 20);
    if (current <= 20) {
      favoriteCreatorUiState.collapsed = false;
      favoriteCreatorUiState.visible = Math.min(100, entries.length);
    } else {
      favoriteCreatorUiState.collapsed = true;
      favoriteCreatorUiState.visible = 20;
    }
    renderFavoriteCreators();
  });
}

function setupFollowedCreatorControls() {
  const search = $("followedCreatorSearch");
  const sort = $("followedCreatorSortMode");
  const showMore = $("followedCreatorShowMore");
  const showLess = $("followedCreatorShowLess");
  const collapse = $("followedCreatorCollapse");

  const renderFollowedSearch = debounceCallback(() => {
    followedCreatorUiState.query = search?.value || "";
    followedCreatorUiState.visible = 20;
    followedCreatorUiState.collapsed = true;
    renderFollowedCreators();
  });
  search?.addEventListener("input", renderFollowedSearch);

  sort?.addEventListener("change", () => {
    followedCreatorUiState.sort = sort.value || "newest";
    renderFollowedCreators();
  });

  showMore?.addEventListener("click", () => {
    followedCreatorUiState.collapsed = true;
    followedCreatorUiState.visible = Math.min(5000, Number(followedCreatorUiState.visible || 20) + 20);
    renderFollowedCreators();
  });

  showLess?.addEventListener("click", () => {
    followedCreatorUiState.visible = 20;
    followedCreatorUiState.collapsed = true;
    renderFollowedCreators();
  });

  collapse?.addEventListener("click", () => {
    const entries = creatorEntriesFromStore(followedCreatorState);
    const current = Number(followedCreatorUiState.visible || 20);
    if (current <= 20) {
      followedCreatorUiState.collapsed = false;
      followedCreatorUiState.visible = Math.min(100, entries.length);
    } else {
      followedCreatorUiState.collapsed = true;
      followedCreatorUiState.visible = 20;
    }
    renderFollowedCreators();
  });
}

function revealSettingsTarget(targetId, options = {}) {
  const target = $(targetId);
  if (!target) {
    const tab = window.dsqDeferredFeaturePanelTabForControl?.(targetId);
    if (!tab || options.deferredAttempt) return false;
    setActiveTab(tab);
    Promise.resolve(window.dsqHydrateFeaturePanelsForTab?.(tab)).then(() => {
      if (activeOptionsTab() === tab && !revealSettingsTarget(targetId, { ...options, deferredAttempt: true })) options.onMissing?.();
    }).catch(error => { console.warn("[QoL Settings] Could not open deferred control:", error); options.onMissing?.(); });
    return true;
  }
  const page = target.closest(".tab-page");
  if (!page?.dataset?.page) return false;
  if (activeOptionsTab() !== page.dataset.page) setActiveTab(page.dataset.page);
  if (settingsShowEnabledOnly) { settingsShowEnabledOnly = false; try { sessionStorage.setItem(SETTINGS_ENABLED_ONLY_KEY, "0"); } catch {} applySettingsEnabledOnlyFilter(); }
  expandSettingsCardForTarget(target);
  let details = target.closest("details");
  while (details) {
    details.open = true;
    details = details.parentElement?.closest?.("details") || null;
  }
  const focusTarget = options.exactControl ? (target.closest("label") || target) : (target.closest(".card") || target.closest("label") || target);
  requestAnimationFrame(() => requestAnimationFrame(() => {
    if (!focusTarget.isConnected || activeOptionsTab() !== page.dataset.page) return;
    if (options.exactControl && !focusTarget.getClientRects().length) { options.onMissing?.(); return; }
    focusTarget.classList.add("ds-search-target");
    if (options.exactControl && (window.matchMedia?.("(max-width: 720px)")?.matches || window.__spicyChatQolAndroidApp || window.__spicyChatQolAndroidWebView)) {
      const sticky = $("settingsSearchCard")?.getBoundingClientRect().height || 0;
      const viewport = window.visualViewport?.height || window.innerHeight;
      const margin = Math.min(Math.max(sticky + 16, 70), Math.max(85, viewport * 0.25));
      window.scrollTo({ top: Math.max(0, window.scrollY + focusTarget.getBoundingClientRect().top - margin), behavior: "instant" });
    } else focusTarget.scrollIntoView({ behavior: options.exactControl ? "instant" : "smooth", block: "center" });
    window.setTimeout(() => focusTarget.classList.remove("ds-search-target"), 2200);
  }));
  return true;
}

// Catalogue links must resolve to a real Settings control, not merely a storage key.
function featureCatalogueTarget(entry, onlyTab = "") {
  const ids = [...new Set([entry.target, entry.setting, ...(entry.settings || []), ...(entry.searchSettings || [])].filter(Boolean))]
    .filter(id => !isSettingOwnedByExcludedFeature(id));
  for (const id of ids) {
    const node = $(id);
    const page = node?.closest(".tab-page");
    if (page?.dataset.page && page.dataset.page !== "features" && (!onlyTab || onlyTab === page.dataset.page) && !node.matches("[data-dsq-feature-panel]")) return { id, tab: page.dataset.page, ready: true };
  }
  for (const id of ids) {
    const tab = window.dsqDeferredFeaturePanelTabForControl?.(id);
    if (tab && tab !== "features" && (!onlyTab || onlyTab === tab) && window.dsqHasPendingFeaturePanelsForTab?.(tab) !== false && document.querySelector(`.tab-page[data-page="${CSS.escape(tab)}"]`)) return { id, tab, ready: false };
  }
  return null;
}

async function openFeatureCatalogueTarget(entry, target) {
  if (!target) return;
  if (activeOptionsTab() !== target.tab) setActiveTab(target.tab);
  // Wait for the requested panel, not the entire catalogue. A destination may
  // become obsolete while the user navigates elsewhere.
  try { if (!target.ready) await window.dsqHydrateFeaturePanelsForTab?.(target.tab); } catch {}
  if (activeOptionsTab() !== target.tab) return;
  const resolved = featureCatalogueTarget(entry, target.tab);
  if (resolved?.ready && resolved.tab === target.tab && revealSettingsTarget(resolved.id, { fromFeatures: true, exactControl: !entry.target || resolved.id !== entry.target || !!$(resolved.id)?.matches("input, select, textarea" ) })) return;
  showSettingsToast("Could not load this feature's settings. Use the retry control in its section if available.");
}

function featureRegistryState(entry) {
  if (entry?.planned) return { key: "planned", label: "Planned" };
  if (entry?.builtIn) return { key: "built-in", label: "Built in" };
  const keys = Array.isArray(entry?.statusControls) ? entry.statusControls : (Array.isArray(entry?.settings) ? entry.settings : (entry?.setting ? [entry.setting] : []));
  const controls = keys.map(key => ({ key, control: $(key) })).filter(item => item.control);
  if (!controls.length) {
    const saved=typeof loadedSettingsSnapshot!=="undefined"&&loadedSettingsSnapshot||{};
    const values=keys.filter(k=>Object.prototype.hasOwnProperty.call(saved,k)).map(k=>{const value=saved[k];const dep=dependencyParentFor(k);return (typeof value==='boolean'?value:!!String(value??'').trim())&&(!dep||saved[dep.parent]!==false);});
    if(!values.length)return {key:'built-in',label:'Available'};
    const on=entry.statusMode==='all'?values.every(Boolean):values.some(Boolean);return {key:on?'on':'off',label:on?'On':'Off'};
  }
  const states = controls.map(({ key, control }) => {
    const raw = control.type === "checkbox" ? !!control.checked : !!String(control.value || "").trim();
    if (!raw) return false;
    const dependency = dependencyParentFor(key);
    const parent = dependency ? $(dependency.parent) : null;
    if (parent && parent.type === "checkbox" && !parent.checked) return false;
    return true;
  });
  const on = entry.statusMode === "all" ? states.every(Boolean) : states.some(Boolean);
  return { key: on ? "on" : "off", label: on ? "On" : "Off" };
}

function featureChronologyParts(entry) {
  const raw = String(entry?.updated || entry?.added || "").trim();
  if (!raw) return [0, 0, 0, 0, 0];
  const parts = raw.split(".").map(value => Number(value) || 0);
  const major = parts[0] || 0;
  const minor = parts[1] || 0;
  const patch = parts[2] || 0;
  let release = parts[3] || 0;
  let subrelease = 0;

  // Historical pre-v0.2 build numbers briefly used 641/642-style manifest
  // numbers. Treat those as 64.1/64.2 for catalogue chronology, while the
  // current 700+ manifest sequence maps to the human 70/71/... releases.
  if (major === 0 && minor === 1 && patch === 9) {
    if (release >= 700) release -= 630;
    else if (release >= 100) {
      subrelease = release % 10;
      release = Math.floor(release / 10);
    }
  }
  return [major, minor, patch, release, subrelease];
}

function compareFeatureChronology(left, right) {
  const a = featureChronologyParts(left);
  const b = featureChronologyParts(right);
  for (let i = 0; i < Math.max(a.length, b.length); i += 1) {
    const diff = (a[i] || 0) - (b[i] || 0);
    if (diff) return diff;
  }
  return 0;
}

function featureIndexGroupId(groupName) {
  const name = String(groupName || "").trim();
  return FEATURE_INDEX_GROUP_IDS[name] || name.toLowerCase().replace(/&/g, "and").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}

function normalizeFeatureIndexCollapsedCategories(value) {
  return [...new Set((Array.isArray(value) ? value : []).map(item => String(item || "").trim()).filter(Boolean))].sort();
}

function loadFeatureIndexGroupState() {
  const collapsed = new Set(normalizeFeatureIndexCollapsedCategories(loadedSettingsSnapshot.featureIndexCollapsedCategories));
  const state = {};
  for (const [name, id] of Object.entries(FEATURE_INDEX_GROUP_IDS)) state[name] = !collapsed.has(id);
  return state;
}

function saveFeatureIndexGroupState(state) {
  const collapsed = Object.entries(state || {})
    .filter(([, open]) => open === false)
    .map(([groupName]) => featureIndexGroupId(groupName))
    .filter(Boolean)
    .sort();
  queueSettingsAutosaveValue("featureIndexCollapsedCategories", collapsed, { delay: 0 });
}

async function migrateLegacyFeatureIndexGroupState(groupOpenState) {
  // An explicitly stored empty array means the user chose to leave every group
  // open. Do not resurrect an older pre-v0.2.24 localStorage value over it.
  if (granularSettingsIndexCache.has("featureIndexCollapsedCategories")) return false;
  if (normalizeFeatureIndexCollapsedCategories(loadedSettingsSnapshot.featureIndexCollapsedCategories).length) return false;
  let legacy = {};
  try {
    const local = JSON.parse(localStorage.getItem(FEATURE_INDEX_LEGACY_GROUP_STATE_KEY) || "{}");
    if (local && typeof local === "object" && !Array.isArray(local)) legacy = { ...legacy, ...local };
  } catch {}
  try {
    const stored = await storageGet([FEATURE_INDEX_LEGACY_GROUP_STATE_KEY]);
    const value = stored?.[FEATURE_INDEX_LEGACY_GROUP_STATE_KEY];
    if (value && typeof value === "object" && !Array.isArray(value)) legacy = { ...legacy, ...value };
  } catch {}
  let changed = false;
  for (const [name, open] of Object.entries(legacy)) {
    if (typeof open !== "boolean") continue;
    groupOpenState[name] = open;
    changed = true;
  }
  if (!changed) return false;
  saveFeatureIndexGroupState(groupOpenState);
  try { localStorage.removeItem(FEATURE_INDEX_LEGACY_GROUP_STATE_KEY); } catch {}
  storageRemove(FEATURE_INDEX_LEGACY_GROUP_STATE_KEY).catch?.(() => {});
  return true;
}

function setupFeaturesIndex() {
  const host = $("featureIndexList");
  const search = $("featureIndexSearch");
  const category = $("featureIndexCategory");
  const status = $("featureIndexStatus");
  const platformFilter = $("featureIndexPlatform");
  const sortMode = $("featureIndexSort");
  const summary = $("featureIndexSummary");
  if (!host || !search || !category || !summary) return;

  const clean = value => String(value || "").replace(/\s+/g, " ").trim();
  const build = window.__DSQ_BUILD_PROFILE__;
  const installedFeatures = build?.generated && Array.isArray(build.features) ? new Set(build.features) : null;
  const settingOwners = window.__DSQ_FEATURE_SETTING_OWNERS__ || {};
  // Build a reverse index ONCE rather than scanning every feature owner for
  // each catalogue entry. Selected Lite builds still filter only proven owners.
  const ownersForSetting = new Map();
  for (const [owner, keys] of Object.entries(settingOwners)) {
    if (!Array.isArray(keys)) continue;
    for (const key of keys) {
      if (!ownersForSetting.has(key)) ownersForSetting.set(key, new Set());
      ownersForSetting.get(key).add(owner);
    }
  }
  // An omitted feature should not appear as a broken Settings result. Only
  // filter entries with a confirmed owner: older catalogue entries sometimes
  // use aliases and should not be hidden based on their display name.
  const hasInstalledOwner = entry => {
    if (!installedFeatures || entry.builtIn || entry.planned) return true;
    const keys = [entry.setting, ...(Array.isArray(entry.settings) ? entry.settings : [])].filter(Boolean);
    if (!keys.length) return true;
    const owners = new Set();
    for (const key of keys) for (const owner of ownersForSetting.get(key) || []) owners.add(owner);
    return !owners.size || [...owners].some(owner => installedFeatures.has(owner));
  };
  const registry = Array.isArray(window.SpicyChatQoLFeatureRegistry)
    ? window.SpicyChatQoLFeatureRegistry.filter(entry => entry && entry.id && entry.name && entry.category && !entry.planned && !entry.catalogueHidden && hasInstalledOwner(entry)).map(entry => ({ ...entry }))
    : [];
  if (!registry.some(entry => entry.id === "account-sync" || entry.id === "account-sync-foundation")) {
    registry.push({
      id: "account-sync-foundation",
      name: "QoL Account & Sync",
      category: "Data & Backup",
      description: "Links this device to the QoL Cloudflare sync service, syncs logical settings automatically, supports one-use device link codes, and keeps unsupported Android preferences preserved instead of switching them off.",
      builtIn: true,
      target: "accountSyncCard",
      added: "0.2.25",
      aliases: ["account", "sync", "cloudflare", "devices", "automatic sync", "discord link"]
    });
  }

  const registryOrder = new Map(registry.map((entry, index) => [entry.id, index]));
  const categories = [...new Set(registry.map(entry => entry.category))];
  const groupOpenState = loadFeatureIndexGroupState();
  let legacyFeatureGroupMigrationStarted = false;

  function syncFeatureGroupStateFromSettings() {
    const collapsed = new Set(normalizeFeatureIndexCollapsedCategories(loadedSettingsSnapshot.featureIndexCollapsedCategories));
    for (const groupName of categories) groupOpenState[groupName] = !collapsed.has(featureIndexGroupId(groupName));
  }

  function maybeMigrateLegacyFeatureGroupState() {
    if (!settingsAutosaveReady || legacyFeatureGroupMigrationStarted) return;
    legacyFeatureGroupMigrationStarted = true;
    migrateLegacyFeatureIndexGroupState(groupOpenState)
      .then(migrated => { if (migrated) render(); })
      .catch(() => {});
  }

  function rememberRenderedFeatureGroups({ persist = false } = {}) {
    host.querySelectorAll("details.feature-index-group[data-feature-group]").forEach(section => {
      const groupName = String(section.dataset.featureGroup || "").trim();
      if (groupName) groupOpenState[groupName] = !!section.open;
    });
    if (persist) saveFeatureIndexGroupState(groupOpenState);
  }

  category.replaceChildren(
    makeElement("option", { text: "All categories", attrs: { value: "all" } }),
    ...categories.map(name => makeElement("option", { text: name, attrs: { value: name } }))
  );

  function featureSearchText(entry) {
    return clean([entry.name, entry.description, ...(entry.aliases || []), entry.category].join(" ")).toLowerCase();
  }

  // Filled for each visible render; no stale setting status after autosave.
  let renderStates = new Map();
  let renderCompatibility = new Map();
  function renderFeature(entry) {
    const state = renderStates.get(entry.id) || featureRegistryState(entry);
    const compatibility = renderCompatibility.get(entry.id) || { supported: true, fullySupported: true, partial: false, label: entry.platform || "" };
    const card = makeElement("article", {
      className: `feature-index-item feature-catalog-item${compatibility.fullySupported === false && !compatibility.partial ? " is-platform-unavailable" : ""}`,
      dataset: { featureId: entry.id }
    });
    const main = makeElement("div", { className: "feature-index-main" }, [
      makeElement("div", { className: "feature-index-title", text: displayNormalizedSavedText(entry.name) }),
      makeElement("div", { className: "feature-index-description", text: entry.description || "" })
    ]);
    const badges = makeElement("div", { className: "feature-index-badges" });
    const stateLabel = state.key === "on" && compatibility.fullySupported === false && !compatibility.partial
      ? "On · inactive here"
      : state.label;
    badges.appendChild(makeElement("span", { className: `feature-index-state is-${state.key}`, text: stateLabel }));
    if (entry.maturity) badges.appendChild(makeElement("span", { className: "feature-badge feature-badge-muted", text: entry.maturity }));
    if (compatibility.label && compatibility.kind !== "all") {
      const platformBadge = makeElement("span", { className: "feature-badge feature-badge-muted is-platform", text: compatibility.label });
      if (compatibility.reason) platformBadge.title = compatibility.reason;
      badges.appendChild(platformBadge);
    } else if (entry.platform && compatibility.kind === "all") badges.appendChild(makeElement("span", { className: "feature-badge feature-badge-muted", text: entry.platform }));
    if (entry.updated) badges.appendChild(makeElement("span", { className: "feature-badge", text: `Updated ${displayReleaseVersion(entry.updated)}` }));
    else if (entry.added) badges.appendChild(makeElement("span", { className: "feature-badge", text: `Added ${displayReleaseVersion(entry.added)}` }));

    const target = featureCatalogueTarget(entry);
    if(target){const pageLabel=document.querySelector(`.tab-button[data-tab="${CSS.escape(target.tab)}"]`)?.textContent?.trim()||target.tab;main.appendChild(makeElement('div',{className:'feature-index-path',text:`Settings: ${pageLabel}`}));}
    const usage = {"model-quick-access":"Chat header model selector", "memory-manager":"Native Memory Manager in chat", "persona-organizer":"My Personas and the chat Persona picker", "context-keeper":"Chat context tools and message actions", "favorites-recovery":"Favorites page and Favorites & Collections", "ooc":"Chat composer", "chat-keyboard-shortcuts":"Focused chat, outside text fields"}[entry.id];
    if(usage)main.appendChild(makeElement('div',{className:'feature-index-path',text:`Appears in: ${usage}`}));
    const dependencies=[...new Set([entry.setting,...(entry.settings||[])].filter(Boolean).map(key=>dependencyParentFor(key)?.parent).filter(Boolean))];
    if(dependencies.length){const label=dependencies.map(key=>document.getElementById(key)?.closest('label')?.textContent?.trim()||key.replace(/([a-z0-9])([A-Z])/g,'$1 $2'));main.appendChild(makeElement('div',{className:'feature-index-path',text:`Requires: ${label.join(', ')}`}));}
    card.append(main, badges);
    if (entry.catalogueUrl) {
      const button = makeElement("button", { text: entry.catalogueLabel || "Open website", attrs: { type: "button" } });
      button.addEventListener("click", () => window.open(entry.catalogueUrl, "_blank", "noopener,noreferrer"));
      card.append(button);
    } else if (target) {
      const button = makeElement("button", { text: entry.catalogueLabel || "Open settings", attrs: { type: "button" } });
      button.addEventListener("click", () => openFeatureCatalogueTarget(entry, target));
      card.append(button);
    } else {
      card.classList.add("feature-index-no-action");
      const location = entry.catalogueLocation || "Settings unavailable in this build";
      main.appendChild(makeElement("div", { className: "feature-index-path", text: location }));
    }
    return card;
  }

  function render() {
    // Preserve the actual on-screen state before replacing filtered/sorted
    // <details> nodes, then reconcile with the backed-up settings preference.
    rememberRenderedFeatureGroups();
    syncFeatureGroupStateFromSettings();
    maybeMigrateLegacyFeatureGroupState();
    const query = clean(search.value).toLowerCase();
    const wantedCategory = category.value || "all";
    const wantedStatus = status?.value || "all";
    const wantedPlatform = platformFilter?.value || "all";
    const platformEnvironment = PLATFORM_API?.detectEnvironment?.();
    // One feature-state and platform decision per entry per render, reused for
    // filtering, counts and individual cards. No extra storage reads.
    renderStates = new Map(registry.map(entry => [entry.id, featureRegistryState(entry)]));
    renderCompatibility = new Map(registry.map(entry => [entry.id,
      PLATFORM_API?.featureCompatibility?.(entry, platformEnvironment) ||
      { fullySupported: true, partial: false, kind: "all", androidSupported: true }]));
    const filtered = registry.filter(entry => {
      if (wantedCategory !== "all" && entry.category !== wantedCategory) return false;
      const state = renderStates.get(entry.id);
      if (wantedStatus !== "all" && state.key !== wantedStatus) return false;
      const compatibility = renderCompatibility.get(entry.id);
      if (wantedPlatform === "here" && compatibility.fullySupported === false && !compatibility.partial) return false;
      if (wantedPlatform === "desktop-only" && compatibility.kind !== "desktop-only") return false;
      if (wantedPlatform === "android" && compatibility.androidSupported !== true) return false;
      if (wantedPlatform === "unavailable" && (compatibility.fullySupported !== false || compatibility.partial)) return false;
      if (query && !featureSearchText(entry).includes(query)) return false;
      return true;
    });

    const ordered = [...filtered].sort((left, right) => {
      const mode = sortMode?.value || "oldest";
      if (mode === "name") return String(left.name || "").localeCompare(String(right.name || ""), undefined, { sensitivity: "base" });
      const chronology = compareFeatureChronology(left, right);
      if (chronology) return mode === "newest" ? -chronology : chronology;
      return (registryOrder.get(left.id) || 0) - (registryOrder.get(right.id) || 0);
    });

    const optional = registry.filter(entry => !entry.planned && !entry.builtIn && (entry.setting || entry.settings));
    const enabled = optional.filter(entry => renderStates.get(entry.id)?.key === "on").length;
    const unavailableHere = PLATFORM_API
      ? registry.filter(entry => {
          const compatibility = renderCompatibility.get(entry.id) || {};
          return compatibility.fullySupported === false && !compatibility.partial;
        }).length
      : 0;
    summary.textContent = `${filtered.length} shown · ${enabled}/${optional.length} optional features on · ${unavailableHere} unavailable here`;

    if (!filtered.length) {
      host.replaceChildren(makeElement("div", { className: "feature-index-empty", text: "No features match this filter." }));
      return;
    }

    const groups = [];
    const mode = sortMode?.value || "oldest";
    const groupedCategories = [...categories];
    if (mode === "newest" || mode === "oldest") {
      const firstPosition = new Map();
      ordered.forEach((entry, index) => {
        if (!firstPosition.has(entry.category)) firstPosition.set(entry.category, index);
      });
      groupedCategories.sort((left, right) => (firstPosition.get(left) ?? Number.MAX_SAFE_INTEGER) - (firstPosition.get(right) ?? Number.MAX_SAFE_INTEGER));
    } else if (mode === "name") {
      groupedCategories.sort((left, right) => String(left).localeCompare(String(right), undefined, { sensitivity: "base" }));
    }
    for (const groupName of groupedCategories) {
      const groupEntries = ordered.filter(entry => entry.category === groupName);
      if (!groupEntries.length) continue;
      const rememberedOpen = groupOpenState[groupName];
      const section = makeElement("details", {
        className: "feature-index-group",
        attrs: {
          ...(rememberedOpen === false ? {} : { open: "" }),
          "data-feature-group": groupName
        }
      });
      const groupDescriptions = {
        "Setup & Compatibility": "Setup, compatibility, update and diagnostic helpers.",
        "Saved Lists & Bot Discovery": "Local lists, organization, archives and rediscovery tools.",
        "Card & Listing Tools": "Filters and helpers used while browsing bot listings.",
        "Chat Tools": "Tools used in open chats and the chat list.",
        "Creator Tools": "Chatbot and Lorebook creation, review and workflow helpers.",
        "Interface Cleanup": "Appearance, layout, navigation and browser-tab cleanup.",
        "Data & Backup": "Backup, storage, cleanup and configuration health tools.",
        "Mobile / Android": "Compact controls shared with supported mobile/WebView environments.",
        "Advanced": "Performance and specialized per-character behavior.",
      };
      const summaryRow = makeElement("summary", { className: "feature-index-group-head" }, [
        makeElement("span", { className: "feature-index-group-title", text: groupName }),
        makeElement("span", { className: "hint", text: `${groupEntries.length} feature${groupEntries.length === 1 ? "" : "s"}` })
      ]);
      section.appendChild(summaryRow);
      // Save on click as well as toggle. <details> toggle is queued by the
      // browser, so relying on it alone can lose the last click if the Options
      // page is closed immediately afterwards.
      summaryRow.addEventListener("click", () => {
        groupOpenState[groupName] = !section.open;
        saveFeatureIndexGroupState(groupOpenState);
      });
      section.addEventListener("toggle", () => {
        groupOpenState[groupName] = !!section.open;
        saveFeatureIndexGroupState(groupOpenState);
      });
      const description = groupDescriptions[groupName];
      if (description) section.appendChild(makeElement("p", { className: "feature-index-group-description hint", text: description }));
      const list = makeElement("div", { className: "feature-index-group-list" });
      groupEntries.forEach(entry => list.appendChild(renderFeature(entry)));
      section.appendChild(list);
      groups.push(section);
    }
    host.replaceChildren(...groups);
  }

  // The catalogue is a separate Settings tab. Building every feature card at
  // startup (or after a switch changes on another tab) delays unrelated work.
  // setActiveTab("features") requests a fresh render, including deep links and
  // Settings search results that jump to a feature.
  const featurePage = host.closest(".tab-page");
  const isVisible = () => !!featurePage?.classList.contains("active");
  const renderIfVisible = () => {
    if (isVisible()) render();
  };
  const renderFeatureIndexDebounced = debounceCallback(() => {
    if (!isVisible()) return;
    OPTIONS_PERFORMANCE.featureRenders += 1;
    render();
  }, 120);
  search.addEventListener("input", renderFeatureIndexDebounced);
  category.addEventListener("change", renderIfVisible);
  status?.addEventListener("change", renderIfVisible);
  platformFilter?.addEventListener("change", renderIfVisible);
  sortMode?.addEventListener("change", renderIfVisible);
  document.addEventListener("change", event => {
    if (!isVisible() || event.target?.closest?.(".feature-index-toolbar")) return;
    if (event.target?.matches?.("input[type='checkbox'], input[type='radio'], select")) render();
  });

  window.addEventListener("pagehide", () => {
    if (isVisible()) rememberRenderedFeatureGroups({ persist: true });
  }, { once: true });

  DS_FEATURE_INDEX_REFRESH = renderIfVisible;
  renderIfVisible();
}

async function refreshPersonalUsageSummary() {
  const out = $("personalUsageSummary");
  if (!out) return;
  if (!checked("enablePersonalUsageSummary")) { out.textContent = "Turn the option on, then refresh."; return; }
  out.textContent = "Loading local summary…";
  try {
    const keys = ["openedChats","favoriteBots","laterBots","blockedBots","notInterestedBots","botOrganization","botArchive","lorebookBackups","personas"];
    const data = await storageGet(keys);
    const countIds = value => Array.isArray(value?.ids) ? value.ids.length : (value && typeof value === "object" ? Object.keys(value.meta || value).length : 0);
    const lines = [
      "Local QoL usage summary",
      `Opened/known bots: ${countIds(data.openedChats)}`,
      `Favorite history: ${countIds(data.favoriteBots)}`,
      `Later: ${countIds(data.laterBots)}`,
      `Blocked: ${countIds(data.blockedBots)}`,
      `Not Interested: ${countIds(data.notInterestedBots)}`,
      `Bots with local organization: ${countIds(data.botOrganization)}`,
      `Saved bot copies: ${countIds(data.botArchive)}`,
      `Lorebook backups: ${countIds(data.lorebookBackups)}`,
      `Personas saved: ${countIds(data.personas)}`,
      "",
      "This view uses existing local QoL records only; it does not read chat text or start new activity tracking."
    ];
    out.textContent = lines.join("\n");
  } catch (error) { out.textContent = `Could not build summary: ${String(error?.message || error)}`; }
}

function dependencyParentFor(childId) {
  return SETTING_DEPENDENCY_GROUPS.find(group => group.children.includes(childId)) || null;
}

function updateSettingDependencies() {
  for (const group of SETTING_DEPENDENCY_GROUPS) {
    const parent = $(group.parent);
    if (!parent) continue;
    const active = parent.type === "checkbox" ? !!parent.checked : !!String(parent.value || "").trim();
    for (const childId of group.children) {
      const child = $(childId);
      if (!child) continue;
      const label = child.closest("label");
      if (!label) continue;
      label.classList.toggle("setting-dependent-inactive", !active);
      let note = label.querySelector(":scope > .setting-dependency-note");
      if (!note) {
        note = makeElement("small", { className: "setting-dependency-note" });
        label.appendChild(note);
      }
      if (note.dataset.dsDependencyActive === String(active)) continue;
      note.dataset.dsDependencyActive = String(active);
      note.replaceChildren();
      note.hidden = active;
      if (!active) {
        note.appendChild(document.createTextNode(`Takes effect when ${group.name} is enabled. `));
        const enable = makeElement("button", { className: "setting-dependency-action", text: "Enable parent", attrs: { type: "button" } });
        enable.addEventListener("click", event => {
          event.preventDefault();
          event.stopPropagation();
          if (parent.type === "checkbox") parent.checked = true;
          parent.dispatchEvent(new Event("change", { bubbles: true }));
          updateSettingDependencies();
          DS_FEATURE_INDEX_REFRESH?.();
          showSettingsToast(`${group.name} enabled on this page. The change saves automatically.`);
        });
        const open = makeElement("button", { className: "setting-dependency-action", text: "Open parent", attrs: { type: "button" } });
        open.addEventListener("click", event => {
          event.preventDefault();
          event.stopPropagation();
          revealSettingsTarget(group.parent);
        });
        note.append(enable, open);
      }
    }
  }
}

function setupSettingDependencies() {
  const parents = new Set(SETTING_DEPENDENCY_GROUPS.map(group => group.parent));
  document.addEventListener("change", event => {
    if (event.target?.id && parents.has(event.target.id)) updateSettingDependencies();
  });
  updateSettingDependencies();
}

function healthResultItem(kind, title, detail, targetId = "", action = null) {
  const item = makeElement("div", { className: `settings-health-item is-${kind}` });
  const body = makeElement("div", { className: "settings-health-item-body" }, [
    makeElement("strong", { text: title }),
    makeElement("span", { className: "hint", text: detail })
  ]);
  item.appendChild(body);
  const actions = makeElement("div", { className: "settings-health-actions" });
  if (targetId && $(targetId)) {
    const button = makeElement("button", { text: "Open setting", attrs: { type: "button" } });
    button.addEventListener("click", () => revealSettingsTarget(targetId));
    actions.appendChild(button);
  }
  if (action?.label && typeof action.run === "function") {
    const button = makeElement("button", { text: action.label, attrs: { type: "button" } });
    button.addEventListener("click", async () => {
      button.disabled = true;
      try { await action.run(); } finally { button.disabled = false; }
    });
    actions.appendChild(button);
  }
  if (actions.childNodes.length) item.appendChild(actions);
  return item;
}

async function runSettingsHealthCheck() {
  const host = $("settingsHealthResults");
  if (!host) return;
  host.replaceChildren(makeElement("span", { className: "hint", text: "Checking configuration..." }));
  // Health Check is a deliberate full audit, unlike ordinary Settings startup.
  // Load independent feature controls before claiming one wasn't shipped.
  const deferredPanelsReady = await window.dsqHydrateAllFeaturePanels?.() ?? true;

  const result = await storageGet(["settings", DEEPL_API_KEY, PERSONAS_KEY, LEGACY_PERSONAS_KEY, CHAT_BACKGROUNDS_KEY, QUICK_DISLIKE_BULK_STATE_KEY, QUICK_LESS_LIKE_BULK_STATE_KEY, BLOCKED_BOTS_KEY, NOT_INTERESTED_KEY, OPENED_KEY]);
  const savedSettings = result.settings && typeof result.settings === "object" ? result.settings : {};
  const current = { ...DEFAULT_SETTINGS, ...savedSettings, ...readSettingsFromPage() };
  const warnings = [];
  const notices = [];
  if(current.enabled===false) notices.push({title:"QoL master switch is off",detail:"Saved features are retained but cannot run until QoL is enabled.",target:"enabled"});
  if(current.enableAutoPersonaAssignment && !String(current.autoPersonaRules||"").trim()) warnings.push({title:"Automatic Persona assignment has no rules",detail:"Add or review Persona rules before expecting a new chat to switch Personas.",target:"autoPersonaRules"});
  if(current.enableChatSmartFolders && !current.enableChatOrganizer) warnings.push({title:"Smart Folders require conversation folders",detail:"Enable conversation folders and bulk organizing to access scans and their results.",target:"enableChatOrganizer"});
  if(current.enableChatSmartFolders && !String(current.smartChatFolderRules||"").trim()) warnings.push({title:"Smart Folders have no matching rules",detail:"Manual folder assignment still works. Add Persona or tag rules for automatic matches.",target:"smartChatFolderRules"});
  if(current.enableChatSmartFolders && !current.smartChatFolderFetchBotTags && /^\s*tag\s*:/im.test(String(current.smartChatFolderRules||""))) notices.push({title:"Smart Folder tag coverage may be incomplete",detail:"Only tags already available in native conversation metadata are used. Optional bounded tag lookups are off; missing tags remain unknown.",target:"smartChatFolderFetchBotTags"});
  if(current.enableReplyInstructions && current.replyInstructionSendMode!=="manual" && !String(current.replyInstructionText||"").trim() && !Object.keys(current.replyInstructionBotOverrides||{}).length) notices.push({title:"Reply Instructions are enabled without text",detail:"Save default or bot-specific guidance. Nothing is sent while it is empty.",target:"replyInstructionText"});
  if (!deferredPanelsReady) notices.push({
    title: "Some optional Settings panels could not load",
    detail: "Retry the affected panel from its own section before treating those controls as missing."
  });

  const missingControls = Object.keys(DEFAULT_SETTINGS).filter(key =>
    !SETTINGS_NO_DIRECT_CONTROL_KEYS.has(key) &&
    !isSettingOwnedByExcludedFeature(key) &&
    !document.getElementById(key) &&
    (deferredPanelsReady || !window.dsqDeferredFeaturePanelTabForControl?.(key)));
  const requiredMissing = [...SETTINGS_RUNTIME_REQUIRED_KEYS].filter(key =>
    !(key in DEFAULT_SETTINGS) || (!document.getElementById(key) &&
    (deferredPanelsReady || !window.dsqDeferredFeaturePanelTabForControl?.(key))));
  const missing = uniqueClean([...missingControls, ...requiredMissing]);
  if (missing.length) {
    warnings.push({
      title: `${missing.length} registered setting${missing.length === 1 ? " is" : "s are"} missing a Settings control`,
      detail: `Developer self-check: ${missing.slice(0, 18).join(", ")}${missing.length > 18 ? ` +${missing.length - 18} more` : ""}. This usually means a feature was wired in code but its Settings UI was not shipped.`
    });
  }
  if (current.enableTranslation && (current.translationProvider || "deepl") === "deepl" &&
      (current.translationShowMessageButtons || current.translationAutoAi || current.translationAutoUser || current.translationPerChatControls) &&
      !String(result[DEEPL_API_KEY] || "").trim()) {
    warnings.push({ title: "DeepL translation is enabled without an API key", detail: "Translation cannot run until a DeepL API key is saved and tested.", target: "deeplApiKey" });
  }


  document.querySelectorAll('input[type="number"][id]').forEach(input => {
    const n = Number(input.value);
    const min = input.min === "" ? -Infinity : Number(input.min);
    const max = input.max === "" ? Infinity : Number(input.max);
    if (Number.isFinite(n) && ((Number.isFinite(min) && n < min) || (Number.isFinite(max) && n > max))) {
      const fixed = Math.min(Number.isFinite(max) ? max : n, Math.max(Number.isFinite(min) ? min : n, n));
      const fix = async () => {
        input.value = String(fixed);
        await save();
        await runSettingsHealthCheck();
      };
      warnings.push({ title: `${input.id} is outside its supported range`, detail: `Current value: ${input.value}. Supported range: ${input.min || "no minimum"} to ${input.max || "no maximum"}.`, target: input.id, action: { label: `Use ${fixed}`, run: fix } });
    }
  });

  const rawBackgroundStore = result[CHAT_BACKGROUNDS_KEY] && typeof result[CHAT_BACKGROUNDS_KEY] === "object" ? result[CHAT_BACKGROUNDS_KEY] : {};
  const backgroundStore = normalizeChatBackgroundMediaStore(rawBackgroundStore);
  const rawBackgroundCount = (rawBackgroundStore.global ? 1 : 0) + Object.keys(rawBackgroundStore.chats || {}).length;
  const normalizedBackgroundCount = (backgroundStore.global ? 1 : 0) + Object.keys(backgroundStore.chats || {}).length;
  if (rawBackgroundCount > normalizedBackgroundCount) {
    notices.push({
      title: `${rawBackgroundCount - normalizedBackgroundCount} invalid chat-background record${rawBackgroundCount - normalizedBackgroundCount === 1 ? "" : "s"} found`,
      detail: "QoL can remove malformed/missing image records without changing valid backgrounds.",
      target: "chatBackgroundsCard",
      action: { label: "Clean background records", run: async () => { await saveChatBackgroundMediaStore(backgroundStore); await runSettingsHealthCheck(); } }
    });
  }
  if (current.enableChatBackgrounds && !backgroundStore.global && !Object.keys(backgroundStore.chats || {}).length) {
    notices.push({ title: "Custom chat backgrounds are enabled without an image", detail: "Choose a global image under Custom Pictures or set a per-chat override from the Custom Pictures popup shortcut.", target: "chatBackgroundsCard" });
  }

  const bulkState = normalizeQuickDislikeBulkState(result[QUICK_DISLIKE_BULK_STATE_KEY]);
  const rawBlocked = result[BLOCKED_BOTS_KEY] && typeof result[BLOCKED_BOTS_KEY] === "object" ? result[BLOCKED_BOTS_KEY] : {};
  const normalizedBlockedForBulk = normalizeBotStore(rawBlocked);
  const blockedIdSetForBulk = new Set(normalizedBlockedForBulk.ids);
  const unfinishedBulkIds = uniqueClean([bulkState.currentId, ...(bulkState.pendingIds || [])]).filter(id => blockedIdSetForBulk.has(id));
  const failedBulkIds = uniqueClean(bulkState.failedIds || []).filter(id => blockedIdSetForBulk.has(id));
  const staleRunning = bulkState.status === "running" && bulkState.updatedAt && Date.now() - bulkState.updatedAt > 15000;
  if ((staleRunning || bulkState.status === "paused") && unfinishedBulkIds.length) {
    notices.push({
      title: "Blocked Bot Bulk Dislike has an unfinished run",
      detail: `${unfinishedBulkIds.length} bot${unfinishedBulkIds.length === 1 ? "" : "s"} are still queued. Open Blocked Bots to resume or start a fresh remaining-bots pass.`,
      target: "bulkDislikeBlockedBots"
    });
  }
  if (failedBulkIds.length) {
    notices.push({
      title: `${failedBulkIds.length} blocked-bot dislike${failedBulkIds.length === 1 ? "" : "s"} failed on the last run`,
      detail: "Failures are not marked handled. The Blocked Bots manager can retry only those failures without reprocessing successful bots.",
      target: "retryFailedBlockedDislikes"
    });
  }

  const lessLikeBulkState = normalizeQuickLessLikeBulkState(result[QUICK_LESS_LIKE_BULK_STATE_KEY]);
  const unfinishedLessLikeIds = uniqueClean([lessLikeBulkState.currentId, ...(lessLikeBulkState.pendingIds || [])]).filter(id => blockedIdSetForBulk.has(id));
  const failedLessLikeIds = uniqueClean(lessLikeBulkState.failedIds || []).filter(id => blockedIdSetForBulk.has(id));
  const staleLessLikeRunning = lessLikeBulkState.status === "running" && lessLikeBulkState.updatedAt && Date.now() - lessLikeBulkState.updatedAt > 15000;
  if ((staleLessLikeRunning || lessLikeBulkState.status === "paused") && unfinishedLessLikeIds.length) {
    notices.push({
      title: "Blocked Bot Stop recommending has an unfinished run",
      detail: `${unfinishedLessLikeIds.length} bot${unfinishedLessLikeIds.length === 1 ? "" : "s"} are still queued. Open Blocked Bots to resume or start a fresh remaining-bots pass.`,
      target: "bulkLessLikeBlockedBots"
    });
  }
  if (failedLessLikeIds.length) {
    notices.push({
      title: `${failedLessLikeIds.length} Stop recommending action${failedLessLikeIds.length === 1 ? "" : "s"} failed on the last run`,
      detail: "Failures stay eligible. The Blocked Bots manager can retry only those failures without repeating successful Less Like feedback.",
      target: "retryFailedBlockedLessLikes"
    });
  }

  const rawBlockedIds = Array.isArray(rawBlocked.ids) ? rawBlocked.ids : [];
  const normalizedBlocked = normalizedBlockedForBulk;
  const rawNotInterested = result[NOT_INTERESTED_KEY] && typeof result[NOT_INTERESTED_KEY] === "object" ? result[NOT_INTERESTED_KEY] : {};
  const normalizedNotInterested = normalizeBotStore(rawNotInterested);
  const openedRaw = Array.isArray(result[OPENED_KEY]) ? result[OPENED_KEY] : [];
  const listNeedsCleanup = rawBlockedIds.length !== normalizedBlocked.ids.length
    || (Array.isArray(rawNotInterested.ids) && rawNotInterested.ids.length !== normalizedNotInterested.ids.length)
    || openedRaw.length !== uniqueClean(openedRaw).length;
  if (listNeedsCleanup) {
    notices.push({ title: "Some saved bot lists contain duplicate or malformed entries", detail: "The existing Local data cleanup tool can normalize supported saved-list records without touching chat content.", target: "cleanLocalData" });
  }

  const personas = Array.isArray(result[PERSONAS_KEY]) ? result[PERSONAS_KEY] : (Array.isArray(result[LEGACY_PERSONAS_KEY]) ? result[LEGACY_PERSONAS_KEY] : []);
  if (current.savePersonasFromPages && personas.length) {
    const withText = personas.filter(p => String(p?.description || p?.highlights || "").trim()).length;
    const withAvatarData = personas.filter(p => String(p?.avatarDataUrl || "").startsWith("data:image/")).length;
    if (withText < personas.length || withAvatarData < personas.length) {
      notices.push({
        title: "Some saved Persona copies are incomplete",
        detail: `${withText}/${personas.length} include saved Persona text and ${withAvatarData}/${personas.length} include a local avatar copy. Open those Persona edit pages again if you want the local copies refreshed.`,
        target: "savePersonasFromPages"
      });
    }
  }

  const bytes = await storageBytesInUse(null);
  if (Number.isFinite(bytes) && bytes > 50 * 1024 * 1024) {
    notices.push({ title: `QoL storage is ${(bytes / 1024 / 1024).toFixed(1)} MB`, detail: "Large local archives, Persona images or other saved data can make backups/Settings heavier. Review Local storage if you want to clean anything up.", target: "storageCard" });
  }

  const good = warnings.length === 0;
  const summary = healthResultItem(good ? "good" : "warning", good ? "No problems found" : `${warnings.length} setting problem${warnings.length === 1 ? "" : "s"} found`, good ? (notices.length ? "No enabled feature appears to be misconfigured. A few useful follow-ups are shown below." : "Nothing here currently needs attention.") : "Review the items below. QoL will not change anything unless you use one of the shown actions.");
  const nodes = [summary];
  warnings.forEach(item => nodes.push(healthResultItem("warning", item.title, item.detail, item.target, item.action)));
  notices.forEach(item => nodes.push(healthResultItem("notice", item.title, item.detail, item.target, item.action)));
  host.replaceChildren(...nodes);
}

function setControlValue(id, next) {
  const el = $(id);
  if (!el) return;
  if (el.type === "checkbox") el.checked = !!next;
  else el.value = String(next);
  if (settingsAutosaveReady) queueSettingsAutosaveForControl(el, "change");
}

function resetBubbleField(id) {
  if (!(id in CHAT_BUBBLE_DEFAULTS)) return;
  setControlValue(id, CHAT_BUBBLE_DEFAULTS[id]);
  updateAppearanceColorControlStates();
  showSettingsToast(`Reset ${id.replace(/^chatBubble/, "bubble ")} to default. Changes save automatically.`);
}

function setupBubbleResetControls() {
  document.querySelectorAll("[data-chat-bubble-reset-group]").forEach(button => {
    button.addEventListener("click", () => {
      const group = button.dataset.chatBubbleResetGroup;
      CHAT_BUBBLE_FIELD_IDS.filter(id => group === "ai" ? id.startsWith("chatBubbleAi") : id.startsWith("chatBubbleUser"))
        .forEach(id => setControlValue(id, CHAT_BUBBLE_DEFAULTS[id]));
      updateAppearanceColorControlStates();
      showSettingsToast(`Reset ${group === "ai" ? "AI" : "User"} bubble settings. Changes save automatically.`);
    });
  });

  CHAT_BUBBLE_FIELD_IDS.forEach(id => {
    const el = $(id);
    if (!el || el.dataset.dsResetReady === "1") return;
    el.dataset.dsResetReady = "1";
    const button = makeElement("button", { text: "↺", attrs: { type: "button", title: "Reset this setting to default", "aria-label": "Reset this setting to default" } });
    button.className = "setting-inline-reset";
    button.addEventListener("click", event => {
      event.preventDefault();
      event.stopPropagation();
      resetBubbleField(id);
    });
    el.insertAdjacentElement("afterend", button);
  });
}

function updateMessageQuickActionControlStates() {
  const confirmRemove = $("messageQuickActionConfirmRemoveImage");
  if (confirmRemove) confirmRemove.disabled = !checked("messageQuickActionRemoveImage");

  const group = $("showMessageQuickActions");
  if (group) {
    const states = ["messageQuickActionCopy", "messageQuickActionEdit", "messageQuickActionReport"].map(id => checked(id));
    group.checked = states.every(Boolean);
    group.indeterminate = states.some(Boolean) && !states.every(Boolean);
    group.title = group.indeterminate
      ? "Some of Copy, Edit and Report are enabled"
      : (group.checked ? "Copy, Edit and Report are all enabled" : "Copy, Edit and Report are all disabled");
  }
}

function setupMessageQuickActionGroupToggle() {
  const group = $("showMessageQuickActions");
  if (!group) return;

  group.addEventListener("change", () => {
    const next = !!group.checked;
    ["messageQuickActionCopy", "messageQuickActionEdit", "messageQuickActionReport"].forEach(id => setControlValue(id, next));
    group.indeterminate = false;
    updateMessageQuickActionControlStates();
  });

  ["messageQuickActionCopy", "messageQuickActionEdit", "messageQuickActionReport"].forEach(id => {
    $(id)?.addEventListener("change", updateMessageQuickActionControlStates);
  });

  updateMessageQuickActionControlStates();
}

function updateAppearanceColorControlStates() {
  ["Ai", "User"].forEach(kind => {
    const normal = $(`chatBubble${kind}Text`);
    const action = $(`chatBubble${kind}ActionText`);
    const dialogue = $(`chatBubble${kind}DialogueText`);
    const decoration = $(`chatBubble${kind}DecorationColor`);
    const ears = $(`chatBubble${kind}CatEarLayout`);
    for (const picker of [normal, action, dialogue, decoration]) if (picker) picker.disabled = false;
    if (ears) ears.disabled = value(`chatBubble${kind}Shape`, "native") !== "cat";
  });

  ["alternateDialogueTextColor", "alternateDialogueBackgroundColor", "alternateDialogueBorderColor"].forEach(id => {
    const el = $(id);
    if (el) el.disabled = false;
  });
  updateBubbleContrastWarnings();
}

async function saveLibreInstance({ testing = false } = {}) {
  const status = $("libreTranslateStatus");
  const raw = value("libreTranslateUrl", "").trim();
  let origin = "";
  try {
    const url = new URL(raw);
    if (url.username || url.password || url.search || url.hash || (url.protocol !== "https:" && !(url.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)))) throw new Error("Use HTTPS (or HTTP on localhost) without credentials or query parameters.");
    origin = url.origin;
  } catch (error) {
    if (status) status.textContent = `Invalid instance URL: ${error.message || "enter a server URL"}`;
    return;
  }
  let granted = false;
  try { granted = !!(await chrome.permissions.request({ origins: [origin + "/*"] })); } catch {}
  if (!granted) { if (status) status.textContent = "Instance host permission not granted. No messages sent."; return; }
  const endpoint = new URL("translate", new URL(raw).href.replace(/\/?$/, "/")).href;
  const previous = await storageGetChecked(["dsLibreTranslateApprovedEndpointV1", LIBRE_TRANSLATE_KEY]);
  if (!previous.ok) { if (status) status.textContent = "Could not verify previous endpoint approval."; return; }
  if (previous.data.dsLibreTranslateApprovedEndpointV1 !== endpoint) {
    if (!confirm(`Approve this exact translation destination for chat text and the entered key?\n\n${endpoint}`)) return;
    if (previous.data[LIBRE_TRANSLATE_KEY] && previous.data[LIBRE_TRANSLATE_KEY] === value("libreTranslateApiKey", "").trim() &&
        !confirm("The entered key matches the previously saved key. Explicitly authorize using it at this destination?")) return;
  }
  if (!await storageSetVerified({ [LIBRE_TRANSLATE_KEY]: value("libreTranslateApiKey", "").trim(), dsLibreTranslateApprovedEndpointV1: endpoint })) {
    if (status) status.textContent = "Endpoint approval could not be saved."; return;
  }
  // The site URL is a normal non-secret setting; use the settings Save pathway.
  await save();
  if (status) status.textContent = "Instance and key saved locally. Chat text is sent only when LibreTranslate is selected (or Test is clicked).";
  if (testing) {
    if (status) status.textContent = "Testing instance...";
    const response = await runtimeMessage({ type: "DS_QOL_TRANSLATE", provider: "libre", text: "Hello", targetLang: "DE", settings: { libreTranslateUrl: raw } });
    if (status) status.textContent = response?.ok ? `Instance connected: ${response.text}` : `Instance test failed: ${response?.error || "unknown error"}`;
  }
}

async function optimizeStoredData() {
  if (optimizeStoredDataRunning) return;
  optimizeStoredDataRunning = true;
  optimizeStoredDataStopRequested = false;
  const run = $("optimizeStoredData");
  const stop = $("stopOptimizeStoredData");
  const status = $("optimizeStoredDataStatus");
  if (run) run.disabled = true;
  if (stop) stop.disabled = false;
  let scanned = 0, converted = 0, already = 0, skipped = 0;
  try {
    for (const key of [BOT_AVAILABILITY_KEY, BOT_ARCHIVE_KEY, LOREBOOK_STATUS_KEY]) {
      let afterId = "";
      while (!optimizeStoredDataStopRequested) {
        if (status) status.textContent = `Optimizing ${key}… ${scanned.toLocaleString()} checked, ${converted.toLocaleString()} compressed. No records are deleted.`;
        const response = await runtimeMessageWithTimeout({ type: "DS_LARGE_STORAGE_OPTIMIZE_PAGE", key, afterId, limit: 30 }, 60000);
        if (!response?.ok) throw new Error(response?.error || `Could not optimize ${key}.`);
        scanned += Number(response.scanned || 0);
        converted += Number(response.converted || 0);
        already += Number(response.alreadyCompressed || 0);
        skipped += Number(response.tooSmall || 0) + Number(response.concurrentChanges || 0);
        if (response.done) break;
        const next = String(response.nextAfterId || "");
        if (!next || next === afterId) throw new Error("Storage scan did not advance.");
        afterId = next;
        // Yield between batches so Settings remains responsive and Stop works.
        await new Promise(resolve => setTimeout(resolve, 0));
      }
      if (optimizeStoredDataStopRequested) break;
    }
    if (status) status.textContent = `${optimizeStoredDataStopRequested ? "Stopped" : "Finished"}: ${scanned.toLocaleString()} records checked, ${converted.toLocaleString()} compressed, ${already.toLocaleString()} already compressed, ${skipped.toLocaleString()} skipped (small or changed). All records preserved.`;
    refreshStorageUsage().catch(() => {});
  } catch (error) {
    if (status) status.textContent = `Stopped after ${scanned.toLocaleString()} checked: ${error?.message || error}. Existing data remains readable and unchanged where not optimized.`;
  } finally {
    optimizeStoredDataRunning = false;
    if (run) run.disabled = false;
    if (stop) stop.disabled = true;
  }
}

function applyOptionsLayoutPreferences(settings = null) {
  const source = settings || {
    settingsNavigationStyle: value("settingsNavigationStyle", "classic"),
    settingsContentLayout: value("settingsContentLayout", "single"),
    settingsPageWidth: value("settingsPageWidth", "comfortable")
  };
  const nav = ["classic", "sidebar", "ribbon", "picker", "underline", "pills"].includes(source.settingsNavigationStyle) ? source.settingsNavigationStyle : "classic";
  const layout = ["single", "adaptive"].includes(source.settingsContentLayout) ? source.settingsContentLayout : "single";
  const width = ["comfortable", "wide"].includes(source.settingsPageWidth) ? source.settingsPageWidth : "comfortable";
  document.body.classList.remove("ds-options-nav-grouped", "ds-options-nav-grid", "ds-options-nav-rows", "ds-options-nav-directory");
  document.body.classList.toggle("ds-options-nav-sidebar", nav === "sidebar");
  for (const variant of ["ribbon", "picker", "underline", "pills"]) {
    document.body.classList.toggle(`ds-options-nav-${variant}`, nav === variant);
  }
  const previewToggle = $("settingsLayoutPreviewToggle");
  if (previewToggle) previewToggle.hidden = false;
  // The existing compact Sections menu handles picker mode on desktop too.
  // Close an open menu when the selected navigation mode changes.
  const navElement = $("optionsTabsNav");
  if (navElement && navElement.dataset.dsLayoutMode !== nav) {
    navElement.dataset.dsLayoutMode = nav;
    navElement.classList.remove("is-mobile-open");
    $("mobileSectionsToggle")?.setAttribute("aria-expanded", "false");
  }
  document.body.classList.toggle("ds-options-layout-adaptive", layout === "adaptive");
  document.body.classList.toggle("ds-options-width-wide", width === "wide");
  keepActiveOptionsTabVisible();
}

function reorderOptionsUi() {
  const tabOrder = [
    "general", "control", "blocking", "chat-ui", "saved", "chat-list", "writing",
    "personas-memory", "bot-tools", "appearance", "custom-pictures", "browser", "data", "account",
    "features", "advanced", "android", "changelog", "help"
  ];
  const tabs = document.querySelector("nav.tabs");
  if (tabs && !tabs.querySelector(".tab-group")) {
    tabOrder.forEach(name => {
      const button = tabs.querySelector(`.tab-button[data-tab="${name}"]`);
      if (button) tabs.appendChild(button);
    });
  }

  const cardOrders = {
    general: ["Extension", "Quick setup", "Settings layout", "SpicyChat beta / experimental access", "Extension compatibility", "Android app settings", "SpicyChat NSFW switch"],
    control: ["Command Palette", "Data health & storage", "Creator Workspace", "Performance & support"],
    blocking: ["Card filters", "Bot Blocking & Dislikes", "Blocked bots manager", "Tag defaults", "Smart filter presets", "Recommendation helpers", "Language filter", "Text normalization", "Card / discovery workflow", "Listing refill", "Not interested", "Favorite protection", "Local tag aliases / emoji", "Random Chat"],
    saved: ["Saved Bots Hub", "Bot Organizer", "Favorite bots", "Favorite creators", "Followed creators", "Later bots", "Bot Status Center", "Lorebook Status & History", "Rulebook Status & History"],
    writing: ["Composer and draft helpers", "OOC presets", "Reply Instructions", "Saved Text / Snippets", "Model quick menu", "Generation profiles", "Timestamps and generation details", "Translation (DeepL)"],
    "personas-memory": ["Persona helpers", "Native Memory Manager tools", "Global Memory / Baseline Notes", "Context Keeper", "Chat Lorebook Manager", "Local Lorebook Recall", "Private Lorebook Bridge", "Internal Day Tracker", "RP State Tracker", "Chat Nudges"],
    "chat-ui": ["Chat top bar", "Character shortcuts", "Message options", "Search inside current chat", "Message bookmarks / multiple local pins", "Scroll navigation", "Chat export", "Native rating helpers", "Chat text replacements", "Focus / Immersive Mode"],
    "bot-tools": ["Creation helpers", "Creator wording review", "Bot editor snippets", "My Creations filters", "My Creations backup & shortcuts", "Creator Writing Assistant", "Creation audit", "Bot & Lorebook backups", "Backup manager", "Bot / profile export", "Bot tags in chats"],
    "custom-pictures": ["Custom Pictures", "Custom Pictures → Backgrounds"],
    appearance: ["Accessibility & text size", "Mini panel", "Panel size", "Panel items", "Layout preview", "Top bar cleanup", "Avatar name", "Sidebar cleanup", "Premium & promo cleanup", "Chat bubble customization", "RP Format Repair", "Alternate dialogue styling", "Soundscapes / Ambience", "Animated bot images"],
    browser: ["Extension popup", "Notifications", "Inactive tab cleanup (Auto-AFK)", "Duplicate SpicyChat tab guard", "Tab cleanup & session analysis"],
    data: ["Backup and restore", "Local storage & recovery", "Recently changed / Undo", "Personal usage & context", "What's New notification", "Settings check", "Debug"]
  };

  for (const [pageName, headings] of Object.entries(cardOrders)) {
    const page = document.querySelector(`.tab-page[data-page="${pageName}"]`);
    if (!page) continue;
    const cards = [...page.querySelectorAll(":scope > section.card")];
    const byHeading = new Map(cards.map(card => [String(card.querySelector("h2")?.textContent || "").trim(), card]));
    headings.forEach(heading => {
      const card = byHeading.get(heading);
      if (card) page.appendChild(card);
    });
  }
}

function scheduleSavedManagersRefresh(kinds = []) {
  // Storage changes invalidate Saved Bots Hub filter-only snapshots even
  // before the deferred Settings render is scheduled.
  if (typeof savedBotsHubFilterRows !== "undefined") savedBotsHubFilterRows = null;
  for (const kind of kinds) pendingSavedManagerRefreshKinds.add(kind);
  if (!pendingSavedManagerRefreshKinds.size) return;
  clearTimeout(savedManagerRefreshTimer);
  savedManagerRefreshTimer = setTimeout(() => {
    savedManagerRefreshTimer = 0;
    const queued = [...pendingSavedManagerRefreshKinds];
    pendingSavedManagerRefreshKinds.clear();
    OPTIONS_PERFORMANCE.savedManagerRefreshBatches += 1;
    OPTIONS_PERFORMANCE.savedManagerRefreshKinds += queued.length;
    refreshSavedManagersFromStorageChange(queued);
  }, document.hidden ? 280 : 90);
}

function scheduleBlockedManagerRefresh() {
  clearTimeout(blockedManagerRefreshTimer);
  blockedManagerRefreshTimer = setTimeout(() => {
    blockedManagerRefreshTimer = 0;
    if (!blockingDataLoaded || blockedBulkDislikeRunning || blockedBulkLessLikeRunning) return;
    OPTIONS_PERFORMANCE.blockedManagerRefreshBatches += 1;
    // Do not build the heavy blocked manager while another Settings tab is open.
    // Its state is already current in memory and the manager will render lazily
    // when Discovery & Filters is visited.
    if (activeOptionsTab() !== "blocking") {
      invalidateHeavyTab("blocking");
      return;
    }
    renderBotManager("blocked");
    updateBlockedDislikeStatus();
  }, document.hidden ? 300 : 100);
}

function refreshSavedManagersFromStorageChange(kinds = []) {
  if (!savedListsDataLoaded) return;

  invalidateDuplicateCache();
  renderedHeavyTabs.delete("saved");
  renderedHeavyTabs.delete("content-status");
  if ($("openedCount")) $("openedCount").textContent = `${currentOpened.length} stored`;

  // If the user is looking at another settings page, just invalidate the lazy
  // Saved-tab render. It will rebuild from the fresh in-memory stores on entry.
  if (!["saved","content-status"].includes(activeOptionsTab())) return;
  const activePage = activeOptionsTab();
  const changed = new Set(kinds);
  const refresh = (hostId, render) => {
    const host = $(hostId), card = host?.closest("section.card");
    if (card?.classList.contains("ds-settings-card-collapsed")) {
      if (host.dataset.dsManagerDeferred !== "1") {
        host.dataset.dsManagerDeferred = "1";
        card.addEventListener("ds-settings-card-opened", () => {
          delete host.dataset.dsManagerDeferred;
          if (activeOptionsTab() !== activePage) { invalidateHeavyTab(activePage); return; }
          const start = performance.now();
          render();
          optionsPhaseSample(`manager:${hostId}:render`, performance.now() - start);
        }, { once: true });
      }
      return;
    }
    const start = performance.now();
    render();
    optionsPhaseSample(`manager:${hostId}:render`, performance.now() - start);
  };
  if(activePage === "saved") {
  if (changed.has("hub")) refresh("savedBotsHubManager", renderSavedBotsHub);
  if (changed.has("favorite")) refresh("favoriteBotManager", () => renderBotManager("favorite"));
  if (changed.has("later")) refresh("laterBotManager", () => renderBotManager("later"));
  if (changed.has("favoriteCreators")) refresh("favoriteCreatorManager", renderFavoriteCreators);
  if (changed.has("followedCreators")) refresh("followedCreatorManager", renderFollowedCreators);
  if (changed.has("followedCreators") || changed.has("creatorWatch")) refresh("creatorBotRecentList", renderCreatorBotWatchStatus);
  }
  if(activePage === "content-status") {
  if (changed.has("opened")) refresh("openedBotManager", () => renderBotManager("opened"));
  if (changed.has("availability")) renderBotAvailability();
  if (changed.has("heldEligibility") && !botAvailabilityScanRunning &&
      savedRecoveryDataLoaded && savedRecoveryActivated.has("status") && savedRecoveryHostVisible("status")) {
    loadAndRenderSavedRecoveryManagers("membership-changed", "status").catch(() => {});
  }

  }
  // The tab is already fully mounted; mark it current again after the targeted
  // refresh so a later click does not unnecessarily rebuild every manager.
  renderedHeavyTabs.add(activePage);
}

// Stable page IDs retain legacy links. Move existing elements before any
// listeners or deferred panel ownership indexes are installed.
function setupOptionsOrganization() {
  const page = key => document.querySelector(`.tab-page[data-page="${CSS.escape(key)}"]`);
  const aliases = {control:"general",advanced:"help"};
  window.dsqCanonicalOptionsTab = key => aliases[key] || key;
  for (const card of document.querySelectorAll('.tab-page > section.card')) card.dataset.dsqOriginalPage = card.closest('.tab-page').dataset.page;
  const moved = new Map();
  const move = (id, target) => {
    const node = $(id), to = page(target);
    if (!node || !to) return;
    moved.set(id, target); to.append(node);
  };
  const moveHeading = (from, heading, to) => {
    const node = [...(page(from)?.querySelectorAll(':scope > section.card') || [])].find(c => c.querySelector(':scope > h2')?.textContent.trim() === heading);
    if (node && page(to)) page(to).append(node);
  };
  for (const key of ['control','advanced']) {
    const old = page(key); if (!old) continue;
    const tab = document.querySelector(`.tab-button[data-tab="${key}"]`);
    if (tab) { tab.hidden = true; tab.dataset.dsqLegacyTab = '1'; }
  }
  move('settingsLayoutCard','options-layout');
  for (const node of [...(page('control')?.children || [])]) if (!node.matches('.page-intro')) page('general')?.append(node);
  moved.set('ds-feature-panel-command-palette','general');
  for (const id of ['botAvailabilityCard','lorebookStatusHistoryCard','savedRulebooksCard']) move(id,'content-status');
  for (const node of [...(page('personas-memory')?.children || [])]) {
    if (node.matches('.page-intro,#ds-feature-panel-personas') || node.querySelector(':scope > h2')?.textContent.trim() === 'Persona helpers') continue;
    if (['ds-feature-panel-chat-nudges','chatNudgesCard'].includes(node.id)) move(node.id,'chat-list');
    else if (node.id) move(node.id,'memory-context'); else page('memory-context')?.append(node);
  }
  for (const [id,target] of Object.entries({
    'ds-feature-panel-chat-scene-notes':'memory-context','ds-feature-panel-rulebook-diagnostics':'memory-context',
    'ds-feature-panel-soundscapes':'custom-pictures','ds-feature-panel-bulk-chat-research':'data',
    'ds-feature-panel-character-qol-profiles':'chat-ui','reportLinkCollectorSettingsCard':'blocking',
    'chatExportCompatibilityCard':'chat-ui','lowMemoryProtectionCard':'performance',
    'ds-feature-panel-translation':'chat-ui','ds-feature-panel-rp-format-repair':'appearance',
    'ds-feature-panel-story-reading-layout':'appearance','ds-feature-panel-chat-list':'chat-list'
  })) move(id,target);
  moveHeading('advanced','Performance','performance'); moveHeading('advanced','Debug','help');
  move('controlSupportCard','performance');
  const tab = document.querySelector('.tab-button[data-tab="help"]');
  const changelog = document.querySelector('.tab-button[data-tab="changelog"]'); if(tab&&changelog)tab.before(changelog),changelog.before(tab);
  // Existing layout settings remain authoritative; profile metadata is additional.
  const pageNotes={general:'Core controls, setup, extension compatibility and shortcuts.',saved:'Native Favorites, Collections and local QoL lists are separate. Recovered records are not proof of current native membership.', 'personas-memory':'Private aliases, folders, Persona usage and automatic assignment.', 'memory-context':'Saved Memories, recalled context and estimated model context are different measures.', performance:'Performance modes and local diagnostics. Awaited durations are not CPU attribution.'};
  for(const [k,v] of Object.entries(pageNotes)){const intro=page(k)?.querySelector('.page-intro');if(intro)intro.textContent=v;}
  moveHeading('browser','Extension popup','appearance'); moveHeading('blocking','Favorite protection','saved');
  // Loadouts were not present in this source snapshot. Honor the location if
  // a static loadout section is present in a compatible source build.
  for (const card of document.querySelectorAll('.tab-page > section.card')) if (/\bloadouts?\b/i.test(card.querySelector(':scope > h2')?.textContent || '')) page('general')?.append(card);
  // Keep the four quick support actions, but preserve every advanced action.
  const featureSearch = $('featureIndexSearch');
  if(featureSearch){const guide=document.createElement('button');guide.type='button';guide.textContent='Open Feature Guide';guide.onclick=()=>{setActiveTab('help');const card=$('simpleFeatureGuideCard');if(card)navigateToSettingsCard(card);};featureSearch.parentElement.append(guide);}
  const quick = $('diagnosticsCard');
  if (quick && page('performance')) {
    const advanced = document.createElement('section'); advanced.className='card'; advanced.id='advancedDiagnosticsCard';
    const h=document.createElement('h2'); h.textContent='Advanced diagnostics'; advanced.append(h);
    const details=$('settingsPerformanceCenter'); if(details) advanced.append(details);
    const row=document.createElement('div'); row.className='button-row';
    for(const id of ['copyAllSupportInfo','copyDiagnostics','downloadDiagnostics','copyPerformanceReport','downloadPerformanceReport','runPerformanceSelfCheck','downloadPerformanceSelfCheck','resetPerformanceCounters','releaseOptionsTemporaryMemory','dsSupportHistoryRefresh']) { const b=$(id); if(b)row.append(b); }
    advanced.append(row); page('performance').append(advanced);
    for(const p of quick.querySelectorAll(':scope > p.hint')) if (/^Use Copy all/.test(p.textContent))p.textContent='Download all support info for a complete report. Individual tools are under Performance & Resource Saving.';
  }
  // Deferred IDs use the shared registry's feature ownership and actual host
  // locations, not the obsolete tab names. No eager feature panel hydration.
  const movedFeature = Object.fromEntries([...moved].filter(([id])=>id.startsWith('ds-feature-panel-')).map(([id,to])=>[id.slice('ds-feature-panel-'.length),to]));
  window.dsqResolveDeferredOptionsTab=(id,old)=>{
    if(moved.has(id))return moved.get(id);
    for(const [feature,keys] of Object.entries(window.__DSQ_FEATURE_SETTING_OWNERS__ || {})) if(movedFeature[feature] && keys.includes(id))return movedFeature[feature];
    const registry=window.SpicyChatQoLFeatureRegistry || [];
    for(const entry of registry) if([entry.target,entry.setting,...(entry.settings||[]),...(entry.searchSettings||[])].includes(id) && movedFeature[entry.id])return movedFeature[entry.id];
    if (/^(?:contextWarning|contextMeter|enableContextWindowWarning|contextMeterSettingsCard)/.test(id)) return 'memory-context';
    if(/^(?:chatNudge|enableChatNudges)/i.test(id))return 'chat-list';
    if(old==='personas-memory' && !/persona/i.test(id))return 'memory-context';
    return aliases[old] || old;
  };
  // Persist the legacy section key even after a static card moves.
  window.dsqOptionsOriginalPages = moved;
}

const CHAT_KEYBOARD_DEFAULTS = '{"previous":"ArrowLeft","next":"ArrowRight"}';
const CHAT_KEYBOARD_ACTIONS = {previous:'Previous reply',next:'Next reply / generate alternative',regenerate:'Regenerate',continue:'Continue',stop:'Stop generation',image:'Generate image',edit:'Edit latest message',copy:'Copy latest reply',top:'Scroll to top',bottom:'Scroll to bottom',ooc:'Insert selected OOC preset'};
function normalizeChatKeyboardBindings(raw) {
  try { const input=JSON.parse(raw); const result={}; const used=new Set();
    if (!input || typeof input!=='object' || Array.isArray(input)) return CHAT_KEYBOARD_DEFAULTS;
    for(const key of Object.keys(CHAT_KEYBOARD_ACTIONS)) {
      const chord=String(input[key]||'');
      if(!/^(?:Ctrl\+)?(?:Alt\+)?(?:Shift\+)?(?:Meta\+)?(?:ArrowLeft|ArrowRight|ArrowUp|ArrowDown|Escape|Home|End|PageUp|PageDown|F(?:[1-9]|1[0-2])|[A-Z0-9])$/.test(chord) || used.has(chord))continue;
      // Unmodified letters and digits interfere with ordinary keyboard input.
      if(/^[A-Z0-9]$/.test(chord))continue;
      used.add(chord);result[key]=chord;
    }
    return JSON.stringify(result);
  } catch { return CHAT_KEYBOARD_DEFAULTS; }
}
function setupChatKeyboardBindings() {
  const host=$('chatKeyboardBindings'), field=$('chatKeyboardShortcuts'), status=$('chatKeyboardStatus');
  if(!host||!field)return;
  let capture=null;
  function paint(){
    const bindings=JSON.parse(normalizeChatKeyboardBindings(field.value||CHAT_KEYBOARD_DEFAULTS));
    host.replaceChildren();
    for(const [action,label] of Object.entries(CHAT_KEYBOARD_ACTIONS)){
      const row=document.createElement('div');row.className='dsq-keybind-row';
      const name=document.createElement('span');name.textContent=label;
      const button=document.createElement('button');button.type='button';button.textContent=bindings[action]||'Unassigned';button.setAttribute('aria-label',`Change ${label} shortcut`);
      button.addEventListener('click',()=>{capture=action;button.textContent='Press key…';button.focus();status.textContent='Press a key combination, or Escape to cancel capture.';});
      button.addEventListener('keydown',e=>{
        if(capture!==action)return;e.preventDefault();e.stopPropagation();if(e.repeat||e.isComposing)return;
        if(e.key==='Escape'&&!e.ctrlKey&&!e.altKey&&!e.shiftKey&&!e.metaKey){capture=null;paint();status.textContent='Capture cancelled.';return;}
        const key=e.key.length===1?e.key.toUpperCase():e.key;
        const chord=`${e.ctrlKey?'Ctrl+':''}${e.altKey?'Alt+':''}${e.shiftKey?'Shift+':''}${e.metaKey?'Meta+':''}${key}`;
        if(Object.entries(bindings).some(([a,k])=>a!==action&&k===chord)){status.textContent='That shortcut is already assigned.';return;}
        const next=normalizeChatKeyboardBindings(JSON.stringify({...bindings,[action]:chord}));
        if(JSON.parse(next)[action]!==chord){status.textContent='Choose an arrow, navigation or function key, or use a modifier with a letter or number.';return;}
        capture=null;save(next);status.textContent='Shortcut updated.';
      });
      button.addEventListener('blur',()=>{if(capture===action){capture=null;button.textContent=bindings[action]||'Unassigned';}});
      const clear=document.createElement('button');clear.type='button';clear.textContent='Clear';clear.setAttribute('aria-label',`Clear ${label} shortcut`);clear.onclick=()=>{delete bindings[action];save(JSON.stringify(bindings));};
      row.append(name,button,clear);host.append(row);
    }
  }
  function save(raw){field.value=normalizeChatKeyboardBindings(raw);field.dispatchEvent(new Event('change',{bubbles:true}));paint();}
  $('chatKeyboardReset')?.addEventListener('click',()=>save(CHAT_KEYBOARD_DEFAULTS));
  $('chatKeyboardClear')?.addEventListener('click',()=>save('{}'));
  window.dsqRenderChatKeyboardBindings=paint;paint();
}

// Layout profiles are intentionally device-local presentation metadata, not
// functional settings or a second copy of any control. All actions are explicit.
function setupOptionsPresentationProfiles() {
  const host=$('dsqLayoutEditor'), nav=$('optionsTabsNav'); if(!host||!nav)return;
  const key='dsqOptionsLayoutProfilesV1', clone=x=>JSON.parse(JSON.stringify(x));
  const defaults=[...nav.querySelectorAll('.tab-group')].map(g=>({id:g.dataset.tabGroup,name:g.querySelector('.tab-group-label')?.textContent||g.dataset.tabGroup,pages:[...g.querySelectorAll('.tab-button:not([data-dsq-legacy-tab])')].map(b=>b.dataset.tab)}));
  const pageButtons=new Map([...nav.querySelectorAll('.tab-button:not([data-dsq-legacy-tab])')].map(b=>[b.dataset.tab,b]));
  const pageNames=new Map([...pageButtons].map(([id,b])=>[id,b.firstChild?.textContent?.trim()||b.textContent.trim()]));
  const originalGroups=new Map([...nav.querySelectorAll('.tab-group')].map(g=>[g.dataset.tabGroup,g]));
  const defaultProfile=()=>({name:'Default',groups:clone(defaults),hidden:[],names:{},pins:[],sections:{},density:'normal',font:'normal',radius:'normal',hints:true,landing:'',dashboard:[],hiddenSections:[],advancedSections:[],sectionMode:'all',customPages:[]});
  const cleanText=(v,max=80)=>String(v||'').trim().slice(0,max);
  function layoutCopyName(root,n){const suffix=n===1?' copy':` copy ${n}`;return root.slice(0,80-suffix.length)+suffix;}
  function uniqueLayoutName(name,used){
    const root=cleanText(name)||'Layout';
    if(!used.has(root))return root;
    for(let n=1;n<=21;n++){const candidate=layoutCopyName(root,n);if(!used.has(candidate))return candidate;}
    throw Error('No free layout name. Delete or rename an existing layout.');
  }
  function sameImportedLayout(existing,incoming){
    if(existing.name!==incoming.name&&!Array.from({length:21},(_,i)=>layoutCopyName(incoming.name,i+1)).includes(existing.name))return false;
    return JSON.stringify({...existing,name:incoming.name})===JSON.stringify(incoming);
  }
  function normalize(raw){
    const p=defaultProfile(); if(!raw||typeof raw!=='object')return p;
    p.name=cleanText(raw.name)||p.name;
    const seen=new Set(), groupIds=new Set();
    if (!Array.isArray(raw.groups)) for (const g of p.groups) for (const id of g.pages) seen.add(id);
    if(Array.isArray(raw.groups))p.groups=raw.groups.slice(0,30).filter(g=>g&&typeof g==='object'&&typeof g.id==='string'&&/^[a-z0-9_-]{1,64}$/i.test(g.id)&&!['__proto__','constructor','prototype'].includes(g.id)&&!groupIds.has(g.id)&&groupIds.add(g.id)).map(g=>({id:g.id,name:cleanText(g.name)||g.id,pages:(Array.isArray(g.pages)?g.pages:[]).filter(x=>typeof x==='string'&&/^[a-z0-9_-]{1,64}$/i.test(x)&&!seen.has(x)&&seen.add(x)).slice(0,80)}));
    // Append newly introduced or previously missing pages to their default groups.
    for(const g of defaults){let dst=p.groups.find(x=>x.id===g.id);if(!dst){dst={id:g.id,name:g.name,pages:[]};p.groups.push(dst);}for(const id of g.pages)if(!seen.has(id)){dst.pages.push(id);seen.add(id);}}
    const valid=x=>typeof x==='string'&&/^[a-z0-9_-]{1,64}$/i.test(x)&&!['__proto__','constructor','prototype'].includes(x);
    p.hidden=[...new Set((Array.isArray(raw.hidden)?raw.hidden:[]).filter(x=>valid(x)&&!['general','options-layout','features','help'].includes(x)))].slice(0,80);
    p.pins=[...new Set((Array.isArray(raw.pins)?raw.pins:[]).filter(valid))].slice(0,80);
    p.names=Object.fromEntries(Object.entries(raw.names||{}).filter(([k])=>valid(k)).slice(0,80).map(([k,v])=>[k,cleanText(v)]));
    p.sections=Object.fromEntries(Object.entries(raw.sections||{}).filter(([k,v])=>valid(k)&&Array.isArray(v)).slice(0,80).map(([k,v])=>[k,[...new Set(v.filter(x=>typeof x==='string'&&x.length<=220))].slice(0,150)]));
    const sectionKeys=v=>[...new Set((Array.isArray(v)?v:[]).filter(x=>typeof x==='string'&&x.length<=220&&/^(id:|tab:)/.test(x)))].slice(0,300);
    p.hiddenSections=sectionKeys(raw.hiddenSections);p.advancedSections=sectionKeys(raw.advancedSections);p.sectionMode=raw.sectionMode==='basic'?'basic':'all';
    p.dashboard=[...new Set((Array.isArray(raw.dashboard)?raw.dashboard:[]).filter(x=>typeof x==='string'&&x.length<=220))].slice(0,40);
    const customIds=new Set();
    p.customPages=(Array.isArray(raw.customPages)?raw.customPages:[]).slice(0,12).filter(page=>page&&typeof page.id==='string'&&/^layout-shortcuts-[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(page.id)&&!customIds.has(page.id)&&customIds.add(page.id)).map(page=>({id:page.id,name:cleanText(page.name)||'My shortcuts',sections:sectionKeys(page.sections).slice(0,40)}));
    p.density=['normal','compact','relaxed'].includes(raw.density)?raw.density:'normal';p.font=['small','normal','large'].includes(raw.font)?raw.font:'normal';p.radius=['square','normal','round'].includes(raw.radius)?raw.radius:'normal';p.hints=raw.hints!==false;p.landing=valid(raw.landing)&&(pageButtons.has(raw.landing)||p.customPages.some(page=>page.id===raw.landing))?raw.landing:'';return p;
  }
  let store={active:'Default',profiles:[defaultProfile()]},loadedRaw=null,storageReadable=false;
  try { loadedRaw=localStorage.getItem(key); const parsed=JSON.parse(loadedRaw||'null');storageReadable=loadedRaw===null||validBackup(parsed);if(Array.isArray(parsed?.profiles)&&parsed.profiles.length){store.profiles=parsed.profiles.slice(0,20).map(normalize);store.active=String(parsed.active||'Default');} }catch{}
  let active=store.profiles.find(p=>p.name===store.active)||store.profiles[0];
  let draft=null, importing=false, undo=[], redo=[], temporarilyRevealed=new Set();
  const sectionDefaults=new Map(), revealedSections=new Set();
  const protectedPages=new Set(['general','options-layout','features','help','data','backup','changelog']);
  const mayHideSection=info=>!!info&&!protectedPages.has(info.tabName);
  function sectionHidden(info,profile=active){return mayHideSection(info)&&!revealedSections.has(info.key)&&(profile.hiddenSections.includes(info.key)||(profile.sectionMode==='basic'&&profile.advancedSections.includes(info.key)));}
  function applySectionVisibility(){
    for(const page of document.querySelectorAll('.tab-page')){
      const cards=[...page.querySelectorAll(':scope > section.card.ds-settings-card-collapsible')];let hidden=0;
      for(const card of cards){const hide=sectionHidden(settingsCardInfo(card));card.classList.toggle('dsq-layout-section-hidden',hide);if(hide)hidden++;}
      let notice=page.querySelector(':scope > .dsq-layout-section-notice');
      if(!hidden){notice?.remove();continue;}
      if(!notice){notice=document.createElement('div');notice.className='dsq-layout-section-notice';const label=document.createElement('span');const show=document.createElement('button');show.type='button';show.textContent='Show hidden sections';show.onclick=()=>{for(const c of page.querySelectorAll(':scope > section.card.ds-settings-card-collapsible')){const info=settingsCardInfo(c);if(info)revealedSections.add(info.key);}applySectionVisibility();};notice.append(label,show);page.prepend(notice);}
      notice.firstChild.textContent=`${hidden} section${hidden===1?'':'s'} hidden by your layout.`;
    }
  }
  window.dsqRevealOptionsSection=card=>{const info=settingsCardInfo(card);if(info){revealedSections.add(info.key);applySectionVisibility();}};
  function resetLayoutReveals(){temporarilyRevealed.clear();revealedSections.clear();}

  const persist=()=>{try{if(!storageReadable||localStorage.getItem(key)!==loadedRaw)return false;const next=JSON.stringify({schema:1,active:active.name,profiles:store.profiles});localStorage.setItem(key,next);if(localStorage.getItem(key)!==next)return false;loadedRaw=next;return true;}catch{return false;}};
  function applySections(){
    for(const [tab] of pageNames){
      const page=document.querySelector(`.tab-page[data-page="${CSS.escape(tab)}"]`);if(!page)continue;
      const cards=[...page.querySelectorAll(':scope > section.card.ds-settings-card-collapsible')];const by=new Map(cards.map(c=>[settingsCardInfo(c)?.key,c]));
      const original=sectionDefaults.get(tab)||[];for(const k of by.keys())if(k&&!original.includes(k))original.push(k);sectionDefaults.set(tab,original);
      const order=[...new Set([...(active.sections[tab]||[]),...original])].map(k=>by.get(k)).filter(Boolean);
      if(order.length!==cards.length||order.every((c,i)=>c===cards[i]))continue;
      // Reorder only card slots, leaving lazy placeholder positions intact.
      const markers=cards.map(c=>{const m=document.createComment('settings-card-slot');c.before(m);return m;});
      markers.forEach((m,i)=>m.replaceWith(order[i]));
    }
  }
  window.dsqApplyCustomSectionOrder=()=>{applySections();applySectionVisibility();};
  function renderDashboard(){
    const parent=document.querySelector('.tab-page[data-page="general"]');if(!parent)return;
    let box=$('dsqPersonalOptions');if(!box){box=document.createElement('section');box.id='dsqPersonalOptions';box.className='card';const h=document.createElement('h2');h.textContent='My Options / Loadouts';box.append(h);const target=document.createElement('div');target.id='dsqPersonalOptionsLinks';box.append(target);parent.append(box);}
    const links=$('dsqPersonalOptionsLinks');links.replaceChildren();
    const summary=document.createElement('p');summary.className='hint';summary.textContent=`Active layout: ${active.name}. Presentation only.`;links.append(summary);
    const manage=document.createElement('button');manage.type='button';manage.textContent='Manage layouts & shortcuts';manage.onclick=()=>setActiveTab('options-layout');links.append(manage);
    for(const k of active.dashboard){const b=document.createElement('button');b.type='button';const c=settingsCardByKey(k);b.textContent=c?settingsCardInfo(c).heading:(k.startsWith('id:')?k.slice(3):k.split(':').pop());b.onclick=()=>{const card=settingsCardByKey(k);if(card)navigateToSettingsCard(card);else if(k.startsWith('id:'))revealSettingsTarget(k.slice(3));};links.append(b);}
  }
  function openSectionShortcut(key){
    const card=settingsCardByKey(key);if(card){navigateToSettingsCard(card);return;}
    if(key.startsWith('id:')&&revealSettingsTarget(key.slice(3)))return;
    const source=key.startsWith('tab:')?key.split(':')[1]:'';
    if(!source||!pageButtons.has(source))return;
    setActiveTab(source);Promise.resolve(window.dsqHydrateFeaturePanelsForTab?.(source)).then(()=>{const loaded=settingsCardByKey(key);if(loaded&&activeOptionsTab()===source)navigateToSettingsCard(loaded);}).catch(()=>{});
  }
  const shortcutLabel=k=>{const card=settingsCardByKey(k);return card?settingsCardInfo(card).heading:k.startsWith('id:')?k.slice(3):k.split(':').pop();};
  function renderCustomPages(){
    const current=document.querySelector('.tab-page.active')?.dataset.page;
    nav.querySelector('[data-dsq-shortcut-group]')?.remove();
    document.querySelectorAll('[data-dsq-custom-shortcut-page]').forEach(el=>el.remove());
    if(!active.customPages.length){if(current?.startsWith('layout-shortcuts-'))setActiveTab('general');return;}
    const parent=document.querySelector('.tab-page[data-page="general"]')?.parentElement;if(!parent)return;
    const group=document.createElement('div');group.className='tab-group';group.dataset.dsqShortcutGroup='1';
    const title=document.createElement('span');title.className='tab-group-label';title.textContent='My pages';const buttons=document.createElement('div');buttons.className='tab-group-buttons';group.append(title,buttons);
    for(const p of active.customPages){
      const button=document.createElement('button');button.type='button';button.className='tab-button';button.dataset.tab=p.id;button.textContent=p.name;
      button.onclick=()=>{if(activeOptionsTab()!==p.id)setActiveTab(p.id);nav.classList.remove('is-mobile-open');$('mobileSectionsToggle')?.setAttribute('aria-expanded','false');};buttons.append(button);
      const page=document.createElement('div');page.className='tab-page';page.dataset.page=p.id;page.dataset.dsqCustomShortcutPage='1';
      const panel=document.createElement('section');panel.className='card';const h=document.createElement('h2');h.textContent=p.name;const note=document.createElement('p');note.className='hint';note.textContent='Shortcuts to your selected settings sections. The real controls stay on their original pages.';const links=document.createElement('div');links.className='button-row';
      for(const key of p.sections)links.append(btn(shortcutLabel(key),()=>openSectionShortcut(key)));
      if(!p.sections.length){const empty=document.createElement('p');empty.textContent='No sections yet. Edit your layout to add shortcuts.';panel.append(empty);}
      panel.append(h,note,links,btn('Edit layouts',()=>setActiveTab('options-layout')));page.append(panel);parent.append(page);
      if(current===p.id){page.classList.add('active');button.classList.add('active');button.setAttribute('aria-current','page');}
    }
    nav.append(group);
    if(current?.startsWith('layout-shortcuts-')&&!active.customPages.some(p=>p.id===current))setActiveTab('general');
  }
  function apply(){
    for(const g of [...nav.querySelectorAll('.tab-group')]) if(g.dataset.dsqCustomGroup==='1') {for(const b of [...g.querySelectorAll('.tab-button')])nav.append(b);g.remove();}
    for(const group of active.groups){let g=originalGroups.get(group.id);if(!g){g=document.createElement('div');g.className='tab-group';g.dataset.tabGroup=group.id;g.dataset.dsqCustomGroup='1';const title=document.createElement('span');title.className='tab-group-label';const bs=document.createElement('div');bs.className='tab-group-buttons';g.append(title,bs);}g.querySelector('.tab-group-label').textContent=group.name;const wrap=g.querySelector('.tab-group-buttons');
      const ids=[...group.pages].sort((a,b)=>Number(active.pins.includes(b))-Number(active.pins.includes(a)));
      for(const id of ids){const b=pageButtons.get(id);if(!b)continue;wrap.append(b);if(b.firstChild?.nodeType===3)b.firstChild.textContent=active.names[id]||pageNames.get(id);b.classList.toggle('dsq-layout-hidden',active.hidden.includes(id)&&!temporarilyRevealed.has(id));}nav.append(g);}
    document.body.dataset.dsqOptionsDensity=active.density;document.body.dataset.dsqOptionsFont=active.font;document.body.dataset.dsqOptionsRadius=active.radius;document.body.classList.toggle('dsq-options-hide-hints',!active.hints);
    window.dsqOptionsLandingPage=active.landing;applySections();applySectionVisibility();renderDashboard();renderCustomPages();
  }
  window.dsqRevealOptionsPage=id=>{temporarilyRevealed.add(id);pageButtons.get(id)?.classList.remove('dsq-layout-hidden');};
  function btn(text,fn){const b=document.createElement('button');b.type='button';b.textContent=text;b.onclick=fn;return b;}
  function input(value,change){const e=document.createElement('input');e.type='text';e.value=value;e.maxLength=80;e.addEventListener('change',()=>change(e.value));return e;}
  function select(options,value,change){const e=document.createElement('select');for(const [v,l] of options)e.append(new Option(l,v));e.value=value;e.onchange=()=>change(e.value);return e;}
  function labelled(label,el){const l=document.createElement('label');l.append(document.createTextNode(label+' '),el);return l;}
  function mutate(fn){undo.push(clone(draft));if(undo.length>30)undo.shift();redo=[];fn();render();}
  function render(){
    host.replaceChildren();const status=document.createElement('p');status.className='hint';status.setAttribute('role','status');
    if(!draft){
      host.append(labelled('Active layout',select(store.profiles.map(p=>[p.name,p.name]),active.name,v=>{const old=active;active=store.profiles.find(p=>p.name===v)||active;if(!persist()){active=old;status.textContent='Layout storage failed or changed in another Options tab. Reopen Options before retrying.';return;}resetLayoutReveals();apply();render();})),btn(active.sectionMode==='basic'?'Show all sections':'Use Basic view',()=>{const old=active.sectionMode;active.sectionMode=old==='basic'?'all':'basic';if(!persist()){active.sectionMode=old;status.textContent='Layout storage failed or changed in another Options tab. Reopen Options before retrying.';return;}resetLayoutReveals();apply();render();}),btn('Edit layout',()=>{draft=clone(active);importing=false;undo=[];redo=[];render();}),btn('New layout',()=>{if(store.profiles.length>=20)return;const name=cleanText(prompt('Layout name','New layout'));if(!name||store.profiles.some(p=>p.name===name))return;const old=active;active=normalize({...defaultProfile(),name});store.profiles.push(active);if(!persist()){store.profiles.pop();active=old;status.textContent='Layout storage failed or changed in another Options tab. Reopen Options before retrying.';return;}resetLayoutReveals();apply();render();}),btn('Duplicate layout',()=>{if(store.profiles.length>=20)return;const name=cleanText(prompt('Name for copy',active.name+' copy'));if(!name||store.profiles.some(p=>p.name===name))return;const old=active;active=normalize({...clone(active),name});store.profiles.push(active);if(!persist()){store.profiles.pop();active=old;status.textContent='Layout storage failed or changed in another Options tab. Reopen Options before retrying.';return;}resetLayoutReveals();apply();render();}),btn('Delete layout',()=>{if(store.profiles.length<2||!confirm(`Delete layout ${active.name}? Functional settings are unaffected.`))return;const old=store.profiles,previous=active;store.profiles=old.filter(p=>p!==active);active=store.profiles[0];if(!persist()){store.profiles=old;active=previous;status.textContent='Layout storage failed or changed in another Options tab. Reopen Options before retrying.';return;}resetLayoutReveals();apply();render();}),btn('Export layout',()=>{const a=document.createElement('a');const url=URL.createObjectURL(new Blob([JSON.stringify({format:'dsq-options-layout',version:1,profile:active},null,2)],{type:'application/json'}));a.href=url;a.download='qol-options-layout.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),3000);}),btn('Import layout',()=>file.click()),btn('Back up all layouts',()=>{const a=document.createElement('a');const url=URL.createObjectURL(new Blob([JSON.stringify({format:'dsq-options-layouts',version:1,active:active.name,profiles:store.profiles},null,2)],{type:'application/json'}));a.href=url;a.download='qol-options-layouts.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),3000);}));
      const file=document.createElement('input');file.type='file';file.accept='.json,application/json';file.hidden=true;
      file.onchange=async()=>{
        try{
          const f=file.files[0];if(!f||f.size>5*1024*1024)throw Error('Invalid layout file (maximum 5 MiB).');
          const data=JSON.parse(await f.text());
          const used=new Set(store.profiles.map(x=>x.name));
          if(data?.format==='dsq-options-layout'&&data.version===1&&data.profile&&typeof data.profile==='object'&&!Array.isArray(data.profile)){
            if(store.profiles.length>=20)throw Error('Layout limit reached.');
            const p=normalize(data.profile);p.name=uniqueLayoutName(p.name,used);draft=p;importing=true;undo=[];redo=[];render();return;
          }
          if(data?.format!=='dsq-options-layouts'||data.version!==1||!Array.isArray(data.profiles)||!data.profiles.length||data.profiles.length>20||data.profiles.some(p=>!p||typeof p!=='object'||Array.isArray(p)||typeof p.name!=='string'))throw Error('Unsupported layout backup.');
          const additions=[];
          for(const raw of data.profiles){
            const p=normalize(raw);
            if(store.profiles.some(existing=>sameImportedLayout(existing,p))||additions.some(existing=>sameImportedLayout(existing,p)))continue;
            p.name=uniqueLayoutName(p.name,used);used.add(p.name);additions.push(p);
          }
          if(!additions.length){status.textContent='All layouts in this backup are already present.';return;}
          if(store.profiles.length+additions.length>20)throw Error('Not enough space for all layouts. Existing layouts are unchanged.');
          if(!confirm(`Import ${additions.length} layouts? Existing layouts and the active layout will be retained. Functional settings are unaffected.`))return;
          const old=store.profiles;store.profiles=[...old,...additions];
          if(!persist()){store.profiles=old;throw Error('Layout storage failed or changed in another Options tab. Reopen Options before retrying.');}
          render();const note=host.querySelector('[role="status"]');if(note)note.textContent=`Imported ${additions.length} layouts. Active layout unchanged.`;
        }catch(e){status.textContent=String(e?.message||e);}
        finally{file.value='';}
      };host.append(file,status);return;
    }
    const row=document.createElement('div');row.className='button-row';row.append(btn('Apply',()=>{const p=normalize(draft),old=store.profiles.indexOf(active),previous=active; if(store.profiles.some((x,i)=>x.name===p.name&&(importing||i!==old))){status.textContent='Layout name already exists.';return;}if(importing){if(store.profiles.length>=20)return;store.profiles.push(p);}else store.profiles[old]=p;active=p;if(!persist()){if(importing)store.profiles.pop();else store.profiles[old]=previous;active=previous;status.textContent='Layout storage failed or changed in another Options tab. Reopen Options before retrying.';return;}draft=null;importing=false;resetLayoutReveals();apply();render();}),btn('Cancel',()=>{draft=null;importing=false;render();}),btn('Undo',()=>{if(!undo.length)return;redo.push(clone(draft));draft=undo.pop();render();}),btn('Redo',()=>{if(!redo.length)return;undo.push(clone(draft));draft=redo.pop();render();}),btn('Restore defaults',()=>mutate(()=>{draft={...defaultProfile(),name:draft.name};})),btn('Add group',()=>{const name=cleanText(prompt('Group name'));if(name)mutate(()=>draft.groups.push({id:'custom-'+Date.now().toString(36),name,pages:[]}));}));host.append(row,status);
    host.append(labelled('Layout name',input(draft.name,v=>mutate(()=>draft.name=v))),labelled('Density',select([['normal','Normal'],['compact','Compact'],['relaxed','Relaxed']],draft.density,v=>mutate(()=>draft.density=v))),labelled('Text size',select([['small','Small'],['normal','Normal'],['large','Large']],draft.font,v=>mutate(()=>draft.font=v))),labelled('Card corners',select([['square','Square'],['normal','Normal'],['round','Round']],draft.radius,v=>mutate(()=>draft.radius=v))),labelled('Section view',select([['all','All sections'],['basic','Basic (hide sections marked advanced)']],draft.sectionMode,v=>mutate(()=>draft.sectionMode=v))),labelled('Descriptions',select([['yes','Show'],['no','Hide ordinary hints']],draft.hints?'yes':'no',v=>mutate(()=>draft.hints=v==='yes'))),labelled('Landing page',select([['','Remember last page'],...[...pageNames],...draft.customPages.map(p=>[p.id,p.name])],draft.landing,v=>mutate(()=>draft.landing=v))),labelled('Presentation preset',select([['','Choose preset'],['compact','Compact'],['beginner','Beginner'],['creator','Creator'],['roleplay','Roleplay'],['performance','Performance'],['mobile','Mobile']], '',v=>{if(v)mutate(()=>{draft.density=['compact','mobile','performance'].includes(v)?'compact':'normal';draft.landing=({creator:'bot-tools',roleplay:'writing',performance:'performance',mobile:'general',beginner:'general'})[v]||'';});})));
    const move=(arr,i,delta)=>{const j=i+delta;if(j>=0&&j<arr.length)[arr[i],arr[j]]=[arr[j],arr[i]];};
    for(const [gi,g] of draft.groups.entries()){
      const block=document.createElement('details');block.open=true;const summary=document.createElement('summary');summary.textContent=g.name;block.append(summary,labelled('Group name',input(g.name,v=>mutate(()=>g.name=v))),btn('Group up',()=>mutate(()=>move(draft.groups,gi,-1))),btn('Group down',()=>mutate(()=>move(draft.groups,gi,1))));
      for(const [pi,id] of g.pages.entries()){
        if(!pageButtons.has(id))continue;
        const p=document.createElement('div');p.className='dsq-layout-row';p.draggable=true;p.ondragstart=e=>e.dataTransfer.setData('text/plain',id);p.ondragover=e=>e.preventDefault();p.ondrop=e=>{e.preventDefault();const src=e.dataTransfer.getData('text/plain');if(src===id||!pageButtons.has(src))return;mutate(()=>{for(const gg of draft.groups)gg.pages=gg.pages.filter(x=>x!==src);g.pages.splice(g.pages.indexOf(id),0,src);});};
        p.append(labelled(pageNames.get(id),input(draft.names[id]||'',v=>mutate(()=>draft.names[id]=v))),btn('↑',()=>mutate(()=>move(g.pages,pi,-1))),btn('↓',()=>mutate(()=>move(g.pages,pi,1))),labelled('Group',select(draft.groups.map(x=>[x.id,x.name]),g.id,v=>mutate(()=>{g.pages=g.pages.filter(x=>x!==id);draft.groups.find(x=>x.id===v).pages.push(id);}))),btn(draft.pins.includes(id)?'Unpin':'Pin',()=>mutate(()=>draft.pins=draft.pins.includes(id)?draft.pins.filter(x=>x!==id):[...draft.pins,id])));
        if(!['general','options-layout','features','help'].includes(id))p.append(btn(draft.hidden.includes(id)?'Show':'Hide',()=>mutate(()=>draft.hidden=draft.hidden.includes(id)?draft.hidden.filter(x=>x!==id):[...draft.hidden,id])));block.append(p);
      }host.append(block);
    }
    const custom=document.createElement('details');custom.open=draft.customPages.length>0;const customTitle=document.createElement('summary');customTitle.textContent='My pages (section shortcuts)';custom.append(customTitle);
    const customHint=document.createElement('p');customHint.className='hint';customHint.textContent='Build your own pages from sections across Options. Shortcuts open the original controls, so lazy loading and feature-specific settings stay intact.';custom.append(customHint);
    if(draft.customPages.length<12)custom.append(btn('Add page',()=>{const name=cleanText(prompt('Page name'));if(name)mutate(()=>draft.customPages.push({id:'layout-shortcuts-'+crypto.randomUUID(),name,sections:[]}));}));
    for(const [i,p] of draft.customPages.entries()){
      const page=document.createElement('details');page.open=true;const label=document.createElement('summary');label.textContent=p.name;page.append(label,labelled('Page name',input(p.name,v=>mutate(()=>p.name=v))),btn('Page up',()=>mutate(()=>move(draft.customPages,i,-1))),btn('Page down',()=>mutate(()=>move(draft.customPages,i,1))),btn('Remove page',()=>mutate(()=>draft.customPages.splice(i,1))));
      for(const [j,k] of p.sections.entries()){const row=document.createElement('div');row.className='dsq-layout-row';const title=document.createElement('span');title.textContent=shortcutLabel(k);row.append(title,btn('↑',()=>mutate(()=>move(p.sections,j,-1))),btn('↓',()=>mutate(()=>move(p.sections,j,1))),btn('Remove',()=>mutate(()=>p.sections.splice(j,1))));page.append(row);}custom.append(page);
    }
    host.append(custom);
    const sec=document.createElement('details');const h=document.createElement('summary');h.textContent='Section order, visibility & shortcuts (loaded sections)';sec.append(h);
    const sectionHint=document.createElement('p');sectionHint.className='hint';sectionHint.textContent='Hide sections without disabling features. Basic hides sections you mark Advanced. Search and shortcuts can temporarily reveal them. Core and backup pages stay accessible.';sec.append(sectionHint);
    const loadPage=select([['','Choose a page'],...[...pageNames]],'',()=>{});sec.append(labelled('Load more sections for editing',loadPage),btn('Load sections',async()=>{if(!loadPage.value)return;try{const ok=await window.dsqHydrateFeaturePanelsForTab?.(loadPage.value);if(ok===false)throw Error('Some sections could not be loaded.');if(draft)render();}catch(e){status.textContent=String(e?.message||e);}}));
    for(const [id,name] of pageNames){const page=document.querySelector(`.tab-page[data-page="${CSS.escape(id)}"]`);const cards=[...(page?.querySelectorAll(':scope > section.card.ds-settings-card-collapsible')||[])].map(settingsCardInfo).filter(Boolean);if(!cards.length)continue;const group=document.createElement('details');const title=document.createElement('summary');title.textContent=name;group.append(title);let order=[...(draft.sections[id]||[])];for(const c of cards)if(!order.includes(c.key))order.push(c.key);for(const [i,k] of order.entries()){const card=cards.find(c=>c.key===k);if(!card)continue;const r=document.createElement('div');r.className='dsq-layout-row';const label=document.createElement('span');label.textContent=card.heading;r.append(label,btn('↑',()=>mutate(()=>{move(order,i,-1);draft.sections[id]=order;})),btn('↓',()=>mutate(()=>{move(order,i,1);draft.sections[id]=order;})),btn(draft.dashboard.includes(k)?'Remove shortcut':'Add shortcut',()=>mutate(()=>draft.dashboard=draft.dashboard.includes(k)?draft.dashboard.filter(x=>x!==k):[...draft.dashboard,k])));if(draft.customPages.length){const choices=draft.customPages.filter(p=>!p.sections.includes(k)&&p.sections.length<40);if(choices.length)r.append(labelled('Add to page',select([['','Choose page'],...choices.map(p=>[p.id,p.name])],'',v=>{if(v)mutate(()=>draft.customPages.find(p=>p.id===v).sections.push(k));})));}if(mayHideSection(card)){r.append(btn(draft.hiddenSections.includes(k)?'Show':'Hide',()=>mutate(()=>draft.hiddenSections=draft.hiddenSections.includes(k)?draft.hiddenSections.filter(x=>x!==k):[...draft.hiddenSections,k])),btn(draft.advancedSections.includes(k)?'Mark Basic':'Mark Advanced',()=>mutate(()=>draft.advancedSections=draft.advancedSections.includes(k)?draft.advancedSections.filter(x=>x!==k):[...draft.advancedSections,k])));}group.append(r);}sec.append(group);}host.append(sec);
  }
  // Layouts stay local; portable backups use a separate explicit category.
  function backupState(){
    const raw=localStorage.getItem(key);if(raw===null)return {schema:1,active:'Default',profiles:[defaultProfile()]};
    const value=JSON.parse(raw);if(!validBackup(value))throw Error('Saved Options layouts are invalid. Export the original layout file before restoring.');
    const profiles=value.profiles.map(normalize),activeName=normalize(value.profiles.find(p=>p.name===value.active)).name;const normalized={schema:1,active:activeName,profiles};if(!validBackup(normalized))throw Error('Saved Options layouts have conflicting names. Rename them before restoring.');return normalized;
  }
  function validBackup(value){return !!value&&value.schema===1&&typeof value.active==='string'&&Array.isArray(value.profiles)&&value.profiles.length>=1&&value.profiles.length<=20&&value.profiles.every(p=>p&&typeof p==='object'&&!Array.isArray(p)&&typeof p.name==='string'&&p.name.trim().length>=1&&p.name.length<=80)&&new Set(value.profiles.map(p=>p.name)).size===value.profiles.length&&value.profiles.some(p=>p.name===value.active)&&JSON.stringify(value).length<=5*1024*1024;}
  function prepareBackupRestore(value,mode){
    if(!validBackup(value))throw Error('Invalid Options layout backup.');
    const expected=localStorage.getItem(key),old=backupState(),incoming=value.profiles.map(normalize);
    if(new Set(incoming.map(p=>p.name)).size!==incoming.length)throw Error('Duplicate layout names after normalization.');
    let next;
    if(mode==='replace'){next={schema:1,active:normalize(value.profiles.find(p=>p.name===value.active)).name,profiles:incoming};}
    else{const profiles=[...old.profiles],used=new Set(profiles.map(p=>p.name));for(const p of incoming){if(profiles.some(existing=>sameImportedLayout(existing,p)))continue;p.name=uniqueLayoutName(p.name,used);used.add(p.name);profiles.push(p);}if(profiles.length>20)throw Error('Not enough space for all layouts. Existing layouts are unchanged.');next={schema:1,active:old.active,profiles};}
    if(!validBackup(next))throw Error('Layout backup exceeds the supported bounds.');
    return ()=>{if(localStorage.getItem(key)!==expected)throw Error('Options layouts changed during import. Reopen Backup and try again.');const serialized=JSON.stringify(next);localStorage.setItem(key,serialized);if(localStorage.getItem(key)!==serialized)throw Error('Layout restore could not be verified.');loadedRaw=serialized;storageReadable=true;store={active:next.active,profiles:next.profiles};active=store.profiles.find(p=>p.name===store.active);draft=null;importing=false;undo=[];redo=[];resetLayoutReveals();apply();render();};
  }
  window.dsqOptionsLayoutBackup={read:backupState,valid:validBackup,prepareRestore:prepareBackupRestore};
  apply();render();
}
