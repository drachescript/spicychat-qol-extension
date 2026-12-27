if (!window.__DSQ_TAB_GATE__?.paused) {
(() => {
  "use strict";

  const DS = window.DragonScriptQoL;
  if (!DS) return;

  const DRAFT_KEY = "lorebookEntryDrafts";
  const LINK_KEY = "chatbotLorebookLinks";
  const STYLE_ID = "ds-lorebook-workflow-style";
  const TOOLBAR_ID = "ds-lorebook-manager-toolbar";
  const MULTI_WORKSPACE_ID = "ds-lorebook-multi-workspace";
  const TRANSFER_ID = "ds-lb-entry-transfer";
  const SORT_PREF_KEY = "ds-qol-lorebook-sort-preference";
  const DETAILS_SUPPRESS_PREFIX = "ds-qol-lorebook-details-manual:";
  const MAX_DRAFTS = 40;
  const analyzedEntries = new Map();
  let analyzedLorebookId = "";

  let draftTimer = null;
  let lastDraftModal = null;
  let suppressDraftGuard = false;
  let listenersInstalled = false;
  let historyGuardInstalled = false;
  let lastSortSeen = "";
  let bulkBusy = false;
  let autoEntriesVisitId = "";
  let autoEntriesConsumed = false;
  let multiWorkspaceEntries = [];
  let multiWorkspaceSaving = false;
  let multiWorkspaceLorebookId = "";

  const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
  const clean = (value, max = 24000) => String(value ?? "")
    .replace(/\u00a0/g, " ")
    .replace(/\r\n?/g, "\n")
    .replace(/[ \t]+$/gm, "")
    .replace(/\n{4,}/g, "\n\n\n")
    .trim()
    .slice(0, max);
  const textOf = (node, max = 1000) => clean(node?.textContent || "", max);
  const unique = (values, max = 50) => [...new Set((values || []).map(v => clean(v, 120)).filter(Boolean))].slice(0, max);

  function settings() {
    return DS.state?.settings || {};
  }

  function normalizedPath() {
    if (typeof DS.normalizedRoutePath === "function") return DS.normalizedRoutePath();
    return String(location.pathname || "").replace(/^\/[a-z]{2}(?=\/)/i, "").replace(/\/+$/, "") || "/";
  }

  function lorebookRoute() {
    const path = normalizedPath();
    let match = path.match(/^\/lorebook\/edit\/([^/]+)(?:\/(entries))?$/i) || path.match(/^\/lorebook\/([^/]+)\/edit(?:\/(entries))?$/i);
    if (!match) return null;
    return { id: clean(decodeURIComponent(match[1]), 200), page: match[2] ? "entries" : "details" };
  }

  function chatbotEditId() {
    const path = normalizedPath();
    const match = path.match(/^\/chatbot\/edit\/([^/]+)/i) || path.match(/^\/chatbot\/([^/]+)\/edit/i);
    return match ? clean(decodeURIComponent(match[1]), 200) : "";
  }

  function ensureStyle() {
    if (document.getElementById(STYLE_ID)) return;
    const style = document.createElement("style");
    style.id = STYLE_ID;
    style.textContent = `
      #ds-lorebook-entry-organizer{margin:6px 0;font:13px/1.4 system-ui;min-width:0}
      #ds-lorebook-entry-organizer button,#ds-lorebook-entry-organizer input,#ds-lorebook-entry-organizer select{color:inherit;background:transparent;border:1px solid rgba(127,127,127,.45);border-radius:6px;padding:7px;max-width:100%;min-width:0}
      #ds-lorebook-entry-organizer select option{color:CanvasText;background:Canvas}
      #ds-lorebook-entry-organizer button:disabled{opacity:.5}
      #ds-lorebook-entry-organizer .ds-lb-org-panel{display:grid;gap:6px;padding:8px;border:1px solid rgba(127,127,127,.4);border-radius:8px;min-width:0}
      #ds-lorebook-entry-organizer .ds-lb-org-controls{display:flex;gap:6px;flex-wrap:wrap;align-items:center}
      #ds-lorebook-entry-organizer .ds-lb-org-controls input[type=search]{flex:1 1 180px}
      #ds-lorebook-entry-organizer .ds-lb-org-list{max-height:55vh;overflow:auto;overscroll-behavior:contain}
      #ds-lorebook-entry-organizer .ds-lb-org-folder{padding:4px 0;border-bottom:1px solid rgba(127,127,127,.25)}
      #ds-lorebook-entry-organizer .ds-lb-org-folder>button{width:100%;text-align:left;overflow-wrap:anywhere}
      #ds-lorebook-entry-organizer .ds-lb-org-entry{display:flex;align-items:center;gap:8px;flex-wrap:wrap;padding:6px 3px}
      #ds-lorebook-entry-organizer .ds-lb-org-entry span{flex:1 1 100px;overflow-wrap:anywhere}
      #ds-lorebook-entry-organizer .ds-lb-org-entry input{width:18px;height:18px;flex:none}
      #${TOOLBAR_ID}{display:flex;gap:5px;align-items:center;flex-wrap:wrap;padding:4px 0;margin:2px 0 7px}
      #${TOOLBAR_ID} button{font:600 11px/1.15 system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;border:1px solid rgba(127,127,127,.32);border-radius:6px;padding:4px 7px;background:transparent;color:inherit;cursor:pointer}
      #${TOOLBAR_ID} button:disabled{opacity:.5;cursor:not-allowed}
      #${TOOLBAR_ID} .ds-lb-toolbar-actions{display:flex;gap:4px;align-items:center;flex-wrap:wrap;flex:1 1 100%}
      #${TOOLBAR_ID} .ds-lb-toolbar-actions[hidden]{display:none!important}
      #${TOOLBAR_ID} .ds-lb-manager-status{font-size:11px;opacity:.7;flex:1 1 180px;min-width:0}
      #${TOOLBAR_ID} .ds-lb-toolbar-toggle{white-space:nowrap}
      #${TRANSFER_ID}{flex:1 1 100%;display:grid;gap:6px;padding:8px;border:1px solid rgba(127,127,127,.4);border-radius:8px;font:12px/1.4 system-ui;min-width:0}
      #${TRANSFER_ID} textarea{box-sizing:border-box;width:100%;min-height:110px;resize:vertical;background:transparent;color:inherit;border:1px solid rgba(127,127,127,.5);border-radius:6px;padding:6px;font:12px/1.4 monospace}
      #${TRANSFER_ID} .ds-lb-transfer-actions{display:flex;flex-wrap:wrap;gap:5px}
      .ds-lb-row-tools{display:flex;gap:5px;align-items:center;padding:2px 10px 5px;font-size:11px;opacity:.82;min-height:20px;flex-wrap:wrap}
      .ds-lb-row-tools button{border:0;background:transparent;color:inherit;text-decoration:underline;cursor:pointer;padding:1px 2px;font:inherit}
      .ds-lb-row-tools [data-ds-lb-info]{font-size:11px}
      .ds-lb-row-tools .ds-lb-entry-warn{color:#f59e0b;font-weight:600}
      .ds-lb-row-tools .ds-lb-entry-bad{color:#ef4444;font-weight:600}
      .ds-lb-draft-banner{margin:0 18px 8px;padding:8px 10px;border:1px solid rgba(96,165,250,.45);border-radius:8px;background:rgba(59,130,246,.08);font-size:12px;display:flex;gap:8px;align-items:center;flex-wrap:wrap}
      .ds-lb-draft-banner button{border:1px solid rgba(127,127,127,.35);border-radius:6px;background:transparent;color:inherit;padding:4px 7px;cursor:pointer}
      .ds-lb-draft-status{font-size:12px;opacity:.72;margin-left:auto}
      .ds-lb-shortcut{margin-left:7px!important;white-space:nowrap}
      .ds-lb-duplicate-keyword{outline:1px solid rgba(245,158,11,.55);outline-offset:2px}
      #${MULTI_WORKSPACE_ID}{margin:8px 0 12px;padding:10px;border:1px solid rgba(96,165,250,.35);border-radius:10px;background:rgba(30,41,59,.18)}
      #${MULTI_WORKSPACE_ID}[hidden]{display:none!important}
      #${MULTI_WORKSPACE_ID} .ds-lb-multi-head{display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-bottom:8px}
      #${MULTI_WORKSPACE_ID} .ds-lb-multi-head strong{margin-right:auto}
      #${MULTI_WORKSPACE_ID} button{font:600 11px/1.15 system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;border:1px solid rgba(127,127,127,.32);border-radius:6px;padding:5px 8px;background:transparent;color:inherit;cursor:pointer}
      #${MULTI_WORKSPACE_ID} button:disabled{opacity:.5;cursor:not-allowed}
      #${MULTI_WORKSPACE_ID} .ds-lb-multi-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(310px,1fr));gap:8px}
      #${MULTI_WORKSPACE_ID} .ds-lb-multi-card{border:1px solid rgba(127,127,127,.24);border-radius:8px;padding:8px;display:grid;gap:6px;background:rgba(0,0,0,.12)}
      #${MULTI_WORKSPACE_ID} .ds-lb-multi-card[data-dirty="1"]{border-color:rgba(245,158,11,.55)}
      #${MULTI_WORKSPACE_ID} label{display:grid;gap:3px;font-size:11px;opacity:.9}
      #${MULTI_WORKSPACE_ID} input,#${MULTI_WORKSPACE_ID} textarea{width:100%;box-sizing:border-box;border:1px solid rgba(127,127,127,.32);border-radius:6px;background:rgba(0,0,0,.16);color:inherit;padding:6px 7px;font:12px/1.35 system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif}
      #${MULTI_WORKSPACE_ID} textarea{min-height:150px;resize:vertical}
      #${MULTI_WORKSPACE_ID} .ds-lb-multi-actions{display:flex;gap:5px;align-items:center;flex-wrap:wrap}
      #${MULTI_WORKSPACE_ID} .ds-lb-multi-state{font-size:11px;opacity:.72;margin-left:auto}
    `;
    document.documentElement.appendChild(style);
  }

  function ensureAnalysisForCurrentLorebook() {
    const id = lorebookRoute()?.id || "";
    if (id !== analyzedLorebookId) {
      analyzedEntries.clear();
      analyzedLorebookId = id;
    }
  }

  function setManagerStatus(message) {
    const node = document.querySelector(`#${TOOLBAR_ID} .ds-lb-manager-status`);
    const next = message || "";
    if (node && node.textContent !== next) node.textContent = next;
  }

  function saveSettingsPatch(patch) {
    return DS.saveSettingsPatch?.(patch) ?? Promise.resolve(false);
  }

  function installTabIntentListener() {
    if (listenersInstalled) return;
    listenersInstalled = true;
    document.addEventListener("click", event => {
      // An editor save can change keywords/content without changing the row name.
      // Invalidate the local analysis; don't perform a full refresh here.
      const editor = event.target?.closest?.("button");
      if (editor && lorebookRoute()?.page === "entries" &&
          /^(update|save|create|add)$/i.test(clean(editor.getAttribute("aria-label") || editor.textContent, 32)) &&
          entryModalParts()) analyzedEntries.clear();
      const details = event.target?.closest?.("[data-testid='tab-lorebook']");
      const route = lorebookRoute();
      if (details && route?.id) {
        try { sessionStorage.setItem(`${DETAILS_SUPPRESS_PREFIX}${route.id}`, String(Date.now())); } catch {}
      }

      const menuItem = event.target?.closest?.("[data-ds-edit-lorebook-menu]");
      if (menuItem) {
        event.preventDefault();
        event.stopPropagation();
        openLorebookForChat(menuItem.dataset.dsChatbotId || "");
      }
    }, true);

    document.addEventListener("pointerdown", protectDraftOutsideClick, true);
    document.addEventListener("keydown", event => {
      if (event.key !== "Escape") return;
      const parts = entryModalParts();
      if (!parts || suppressDraftGuard || !isDraftDirty(parts)) return;
      event.preventDefault();
      event.stopPropagation();
      flashDraftStatus("Unsaved draft kept — use Cancel or Update when you are ready.");
    }, true);
  }

  function installHistoryGuard() {
    if (historyGuardInstalled) return;
    historyGuardInstalled = true;

    const suppressDetailsRedirect = () => {
      const route = lorebookRoute();
      if (!route?.id || route.page !== "details") return;
      try { sessionStorage.setItem(`${DETAILS_SUPPRESS_PREFIX}${route.id}`, String(Date.now())); } catch {}
    };

    // Browser Back/Forward from /entries to the Lorebook details page must not
    // immediately trigger the default-to-Entries redirect again. That produced
    // an apparent "starting to navigate" loop on Android/Firefox.
    window.addEventListener("popstate", () => {
      suppressDetailsRedirect();
      setTimeout(suppressDetailsRedirect, 0);
    }, true);

    try {
      const nav = performance.getEntriesByType?.("navigation")?.[0];
      if (nav?.type === "back_forward") suppressDetailsRedirect();
    } catch {}
  }

  function resetAutoEntriesVisit() {
    autoEntriesVisitId = "";
    autoEntriesConsumed = false;
  }

  function noteLorebookVisit(route = lorebookRoute()) {
    if (!route) {
      resetAutoEntriesVisit();
      return null;
    }
    if (autoEntriesVisitId !== route.id) {
      autoEntriesVisitId = route.id;
      autoEntriesConsumed = false;
    }
    if (route.page === "entries") autoEntriesConsumed = true;
    return route;
  }

  function maybeDefaultToEntries() {
    const route = noteLorebookVisit();
    if (!route || route.page !== "details" || !settings().lorebookDefaultEntriesTab) return;

    // This setting is a starting-tab preference, not a tab lock. Once QoL has
    // opened Entries for this Lorebook visit, the user must be free to switch
    // back to Details without being redirected again on every rerun.
    if (autoEntriesConsumed) return;

    let manualAt = 0;
    try { manualAt = Number(sessionStorage.getItem(`${DETAILS_SUPPRESS_PREFIX}${route.id}`)) || 0; } catch {}
    if (Date.now() - manualAt < 15000) {
      autoEntriesConsumed = true;
      return;
    }

    autoEntriesConsumed = true;
    const next = `${location.origin}/lorebook/edit/${encodeURIComponent(route.id)}/entries`;
    if (location.href !== next) location.replace(next);
  }

  async function applyPreferredSort() {
    const route = lorebookRoute();
    if (!route || route.page !== "entries" || !settings().lorebookRememberEntrySort) return;
    const host = document.querySelector("[data-testid='EntriesList-SortDropdown']");
    const btn = host?.querySelector("button");
    if (!btn) return;
    const current = clean(btn.getAttribute("aria-label") || btn.textContent, 80);
    if (current && current !== lastSortSeen) {
      if (lastSortSeen) {
        try { localStorage.setItem(SORT_PREF_KEY, current); } catch {}
      }
      lastSortSeen = current;
    }
    let wanted = "Name";
    try { wanted = clean(localStorage.getItem(SORT_PREF_KEY), 80) || "Name"; } catch {}
    if (/name|alphabet/i.test(current) && /name|alphabet/i.test(wanted)) return;
    if (current.toLowerCase() === wanted.toLowerCase()) return;
    if (btn.dataset.dsLorebookSortApplying === "1") return;
    btn.dataset.dsLorebookSortApplying = "1";
    try {
      btn.click();
      await sleep(60);
      const candidates = [...document.querySelectorAll("[role='option'],[role='menuitem'],button,li")].filter(node => node.offsetParent !== null && !node.closest(`#${TOOLBAR_ID}`));
      let target = candidates.find(node => textOf(node, 80).toLowerCase() === wanted.toLowerCase());
      if (!target && /name|alphabet/i.test(wanted)) target = candidates.find(node => /^(name|name a.?z|alphabetical|a.?z)$/i.test(textOf(node, 80)));
      if (target && target !== btn) {
        target.click();
        lastSortSeen = clean(target.textContent, 80) || wanted;
        try { localStorage.setItem(SORT_PREF_KEY, lastSortSeen); } catch {}
      } else {
        document.body.click();
      }
    } finally {
      setTimeout(() => { delete btn.dataset.dsLorebookSortApplying; }, 350);
    }
  }

  function nativeEntriesRoot() {
    const header = document.querySelector("[data-testid='EntriesListServer-Header']");
    return header?.closest("[data-testid='EntriesListServer']") || header?.parentElement || null;
  }
  function findEntryRows() {
    const root = nativeEntriesRoot();
    if (!root) return [];
    const native = [...root.querySelectorAll("[data-testid='EntryListItem']")];
    const candidates = native.length ? native : [...root.querySelectorAll("button[type='button'].w-full.items-start.justify-between:not([data-testid])")].filter(row => !!row.querySelector("[data-tooltip-content] > p.text-label-md, p.text-label-md.line-clamp-1"));
    return candidates.filter(row => row.isConnected && row.offsetParent !== null &&
      !row.closest(`#${TOOLBAR_ID},.ds-lb-row-tools,.ds-lorebook-entry-toggle-wrap`));
  }

  function nativeEntryRowName(row) {
    return clean(row?.querySelector("[data-tooltip-content] > p.text-label-md, p.text-label-md.line-clamp-1")?.textContent, 50);
  }
  function assertUnfilteredNativeEntries() {
    if (document.querySelector("[data-testid='EntriesListServer-SearchInput']")?.value?.trim()) throw Error("Clear the native Lorebook entry search before collecting a full backup. Previous backup kept.");
  }

  function rowInfo(row) {
    if (!row) return null;
    const ps = [...row.querySelectorAll("p")];
    const nameNode = row.querySelector("[data-tooltip-content] > p.text-label-md, p.text-label-md.line-clamp-1") || ps[0];
    const name = clean(nameNode?.textContent, 50);

    const tooltipValues = [...row.querySelectorAll("[data-tooltip-content]")]
      .map(node => clean(node.getAttribute("data-tooltip-content"), 12000))
      .filter(Boolean);
    const content = tooltipValues
      .filter(value => value !== name)
      .sort((a, b) => b.length - a.length)[0] || "";

    const keywordLine = ps.find(p =>
      p !== nameNode &&
      /line-clamp-1/.test(String(p.className || "")) &&
      /,/.test(clean(p.textContent, 500))
    );
    const keywords = unique(String(keywordLine?.textContent || "").split(/\s*,\s*/g), 12);
    const hidden = Number(ps.find(p => /^\+\d+$/.test(clean(p.textContent, 20)))?.textContent?.replace("+", "")) || 0;
    return { name, content, keywords, hiddenKeywordCount: hidden, tokens: approxTokens(content) };
  }

  function approxTokens(content) {
    const text = clean(content, 24000);
    if (!text) return 0;
    return Math.max(1, Math.ceil(text.length / 4));
  }

  function selectedRows() {
    return [...document.querySelectorAll(".ds-lb-row-tools input[data-ds-lb-select]:checked")].map(input => input._dsRow).filter(Boolean);
  }

  function ensureRowTools(row) {
    const cfg = settings();
    const selectionOn = cfg.lorebookEntrySelectionCheckbox !== false;
    const metricsOn = cfg.lorebookEntryShowTokenCount !== false ||
      cfg.lorebookEntryShowHiddenKeywordCount !== false ||
      cfg.lorebookEntryShowNoKeywordsWarning !== false ||
      cfg.lorebookEntryShowCharacterCount !== false;
    const actionsOn = cfg.lorebookEntryRenameButton !== false ||
      cfg.lorebookEntryCopyButton !== false ||
      cfg.lorebookEntryDuplicateButton !== false || !!cfg.lorebookEntryQuickToggle;

    let tools = row.nextElementSibling?.classList?.contains("ds-lb-row-tools") ? row.nextElementSibling : null;
    const toggleWrap = row.nextElementSibling?.classList?.contains("ds-lorebook-entry-toggle-wrap") ? row.nextElementSibling : null;
    if (!tools && toggleWrap?.nextElementSibling?.classList?.contains("ds-lb-row-tools")) tools = toggleWrap.nextElementSibling;

    if (!selectionOn && !metricsOn && !actionsOn) {
      tools?.remove();
      return null;
    }

    if (tools && tools._dsRow === row && row.nextElementSibling !== tools) {
      // Keep one stable sibling order shared with lorebook-entries.js:
      // native row -> manager tools -> expand/collapse control.
      row.insertAdjacentElement("afterend", tools);
    }

    if (!tools || tools._dsRow !== row) {
      tools = document.createElement("div");
      tools.className = "ds-lb-row-tools";
      tools._dsRow = row;
      const check = document.createElement("input");
      check.type = "checkbox";
      check.dataset.dsLbSelect = "1";
      check._dsRow = row;
      const label = document.createElement("span");
      label.dataset.dsLbInfo = "1";
      const rename = document.createElement("button"); rename.type = "button"; rename.textContent = "Rename"; rename.dataset.dsLbAction = "rename";
      const copy = document.createElement("button"); copy.type = "button"; copy.textContent = "Copy"; copy.dataset.dsLbAction = "copy";
      const transfer = document.createElement("button"); transfer.type = "button"; transfer.textContent = "Copy to Lorebook"; transfer.dataset.dsLbAction = "transfer";
      transfer.title = "Copy the full entry name, keywords and content as transferable JSON";
      transfer.addEventListener("click", () => copyTransferRows([row]));
      const duplicate = document.createElement("button"); duplicate.type = "button"; duplicate.textContent = "Duplicate"; duplicate.dataset.dsLbAction = "duplicate";
      const quickToggle = document.createElement("button"); quickToggle.type = "button"; quickToggle.textContent = "Enable / Disable"; quickToggle.dataset.dsLbAction = "quick-toggle";
      quickToggle.title = "Changes the shared Lorebook entry in SpicyChat — may affect multiple chats";
      quickToggle.addEventListener("click", () => toggleOneEntry(row));
      rename.addEventListener("click", () => quickRename(row));
      copy.addEventListener("click", () => copyRows([row]));
      duplicate.addEventListener("click", () => duplicateRows([row]));
      tools.append(check, label, rename, copy, transfer, duplicate, quickToggle);
      row.insertAdjacentElement("afterend", tools);
    }

    const check = tools.querySelector("input[data-ds-lb-select]");
    if (check) {
      check.hidden = !selectionOn;
      if (!selectionOn) check.checked = false;
    }
    const rename = tools.querySelector("[data-ds-lb-action='rename']");
    const copy = tools.querySelector("[data-ds-lb-action='copy']");
    const duplicate = tools.querySelector("[data-ds-lb-action='duplicate']");
    const quickToggle = tools.querySelector("[data-ds-lb-action='quick-toggle']");
    if (rename) rename.hidden = cfg.lorebookEntryRenameButton === false;
    if (copy) copy.hidden = cfg.lorebookEntryCopyButton === false;
    const transfer = tools.querySelector("[data-ds-lb-action='transfer']");
    if (transfer) transfer.hidden = cfg.lorebookEntryCopyButton === false;
    if (duplicate) duplicate.hidden = cfg.lorebookEntryDuplicateButton === false;
    if (quickToggle) quickToggle.hidden = !cfg.lorebookEntryQuickToggle;

    const info = analyzedEntries.get(rowInfo(row)?.name) || rowInfo(row);
    const label = tools.querySelector("[data-ds-lb-info]");
    if (label && info) {
      const bits = [];
      const keys = info.keywords || [];
      const hiddenKeywordCount = Math.max(0, Number(info.hiddenKeywordCount) || 0);
      const contentLength = clean(info.content, 24000).length;
      if (cfg.lorebookEntryShowTokenCount !== false) bits.push(`≈${Number(info.tokens || approxTokens(info.content)).toLocaleString()} tokens`);
      if (cfg.lorebookEntryShowHiddenKeywordCount !== false && hiddenKeywordCount) bits.push(`+${hiddenKeywordCount} hidden keywords`);
      if (cfg.lorebookEntryShowNoKeywordsWarning !== false && !keys.length && !hiddenKeywordCount) bits.push("no keywords");
      if (cfg.lorebookEntryShowCharacterCount !== false && contentLength >= 1800) bits.push(`${contentLength.toLocaleString()}/2,000 chars`);
      const nextText = bits.join(" · ");
      if (label.textContent !== nextText) label.textContent = nextText;
      const nextHidden = !bits.length;
      if (label.hidden !== nextHidden) label.hidden = nextHidden;
      const bad = cfg.lorebookEntryShowCharacterCount !== false && contentLength > 2000;
      const warn = (cfg.lorebookEntryShowNoKeywordsWarning !== false && !keys.length && !hiddenKeywordCount) ||
        (cfg.lorebookEntryShowCharacterCount !== false && contentLength >= 1800);
      const nextClass = bad ? "ds-lb-entry-bad" : (warn ? "ds-lb-entry-warn" : "");
      if (label.className !== nextClass) label.className = nextClass;
    } else if (label) {
      if (!label.hidden) label.hidden = true;
      if (label.textContent) label.textContent = "";
      if (label.className) label.className = "";
    }
    return tools;
  }

  function ensureManagerToolbar() {
    const route = lorebookRoute();
    const cfg = settings();
    if (!route || route.page !== "entries" || !cfg.lorebookEntryManager) {
      document.getElementById(TOOLBAR_ID)?.remove();
      document.getElementById(MULTI_WORKSPACE_ID)?.remove();
      document.querySelectorAll(".ds-lb-row-tools").forEach(node => node.remove());
      multiWorkspaceEntries = [];
      multiWorkspaceLorebookId = "";
      return;
    }
    if (multiWorkspaceLorebookId && multiWorkspaceLorebookId !== route.id) {
      multiWorkspaceEntries = [];
      document.getElementById(MULTI_WORKSPACE_ID)?.remove();
    }
    multiWorkspaceLorebookId = route.id;
    if (!cfg.lorebookMultiEntryWorkspace) {
      document.getElementById(MULTI_WORKSPACE_ID)?.remove();
      multiWorkspaceEntries = [];
    }
    // While a native entry is being edited, preserve the existing manager
    // toolbar and row helpers instead of rescanning every entry on React
    // text-input updates. The next non-editing pass will refresh them.
    const focused = document.activeElement;
    if (document.getElementById(TOOLBAR_ID) && focused instanceof Element &&
        focused.matches("textarea[name='content'],input[name='name'],[data-field-name='keywords'] input") &&
        focused.closest("form")?.querySelector("textarea[name='content']")) return;
    const header = document.querySelector("[data-testid='EntriesListServer-Header']");
    if (!header) return;

    const selectionOn = cfg.lorebookEntrySelectionCheckbox !== false;
    const actionDefs = [
      ["lorebookBulkSelectAll", "Select all", () => document.querySelectorAll(".ds-lb-row-tools input[data-ds-lb-select]").forEach(i => i.checked = true), true],
      ["lorebookBulkClear", "Clear", () => document.querySelectorAll(".ds-lb-row-tools input[data-ds-lb-select]").forEach(i => i.checked = false), true],
      ["lorebookBulkAnalyze", "Analyze entries", analyzeLoadedEntries, false],
      ["lorebookBulkAnalyze", "Review loaded keyword overlaps", reviewLoadedKeywordOverlaps, false],
      ["lorebookBulkAnalyze", "Search / sort loaded entries", showLoadedEntryOrganizer, false],
      ["lorebookMultiEntryWorkspace", "Open selected", () => openRowsInWorkspace(selectedRows()), true],
      ["lorebookBulkExportSelected", "Export selected", () => exportRows(selectedRows()), true],
      ["lorebookBulkCopySelected", "Copy selected", () => copyRows(selectedRows()), true],
      ["lorebookBulkCopySelected", "Copy selected to another Lorebook", () => copyTransferRows(selectedRows()), true],
      ["lorebookBulkDuplicateSelected", "Duplicate selected", () => duplicateRows(selectedRows()), true],
      ["lorebookBulkAddKeyword", "Add keyword", () => bulkKeyword(true), true],
      ["lorebookBulkRemoveKeyword", "Remove keyword", () => bulkKeyword(false), true],
      ["lorebookBulkToggleEnabled", "Enable/disable", bulkToggleEnabled, true],
      ["lorebookBulkDeleteSelected", "Delete selected", bulkDelete, true],
      ["lorebookBulkFindKeyword", "Find keyword", findKeyword, false]
    ].filter(([key, , , needsSelection]) => cfg[key] !== false && (!needsSelection || selectionOn));

    const pasteEnabled = cfg.lorebookEntryCopyButton !== false || cfg.lorebookBulkCopySelected !== false;
    const signature = JSON.stringify([pasteEnabled, ...actionDefs.map(item => item[0])]);
    let toolbar = document.getElementById(TOOLBAR_ID);
    const previousExpanded = toolbar?.dataset.dsExpanded === "1";
    const previousStatus = toolbar?.querySelector(".ds-lb-manager-status")?.textContent || "";
    if (!toolbar || toolbar.dataset.dsConfigSignature !== signature) {
      toolbar?.remove();
      toolbar = document.createElement("div");
      toolbar.id = TOOLBAR_ID;
      toolbar.dataset.dsConfigSignature = signature;
      toolbar.dataset.dsExpanded = previousExpanded ? "1" : "0";

      if (actionDefs.length) {
        const toggle = document.createElement("button");
        toggle.type = "button";
        toggle.className = "ds-lb-toolbar-toggle";
        toggle.setAttribute("aria-expanded", previousExpanded ? "true" : "false");
        toggle.textContent = `Bulk actions (${actionDefs.length}) ${previousExpanded ? "▴" : "▾"}`;
        const actions = document.createElement("div");
        actions.className = "ds-lb-toolbar-actions";
        actions.hidden = !previousExpanded;
        for (const [, text, fn] of actionDefs) {
          const button = document.createElement("button");
          button.type = "button";
          button.textContent = text;
          button.addEventListener("click", fn);
          actions.appendChild(button);
        }
        toggle.addEventListener("click", () => {
          const expanded = toolbar.dataset.dsExpanded !== "1";
          toolbar.dataset.dsExpanded = expanded ? "1" : "0";
          toggle.setAttribute("aria-expanded", expanded ? "true" : "false");
          toggle.textContent = `Bulk actions (${actionDefs.length}) ${expanded ? "▴" : "▾"}`;
          actions.hidden = !expanded;
        });
        toolbar.append(toggle, actions);
      }

      const status = document.createElement("span");
      status.className = "ds-lb-manager-status";
      status.textContent = previousStatus || (selectionOn ? "Select entries for bulk actions." : "Entry tools enabled.");
      if (pasteEnabled) {
        const paste = document.createElement("button");
        paste.type = "button"; paste.textContent = "Paste entries";
        paste.title = "Transfer entries into this Lorebook; existing entries are never overwritten";
        paste.addEventListener("click", () => showTransferPanel());
        toolbar.append(paste);
      }
      toolbar.append(status);
      header.insertAdjacentElement("afterend", toolbar);
    }

    const active = new Set();
    for (const row of findEntryRows()) {
      const tools = ensureRowTools(row);
      if (tools) active.add(tools);
    }
    document.querySelectorAll(".ds-lb-row-tools").forEach(node => { if (!active.has(node)) node.remove(); });
    if (cfg.lorebookMultiEntryWorkspace && multiWorkspaceEntries.length) renderMultiWorkspace();
  }

  function visibleEntryModal() {
    const content = [...document.querySelectorAll("textarea[name='content']")].find(node => node.offsetParent !== null);
    if (!content) return null;
    const form = content.closest("form") || content.parentElement;
    const name = [...document.querySelectorAll("input[name='name']")].find(node => node.offsetParent !== null && (form?.contains(node) || node.closest("form") === form));
    if (!name) return null;
    let root = form;
    for (let i = 0; root && i < 7; i += 1, root = root.parentElement) {
      if (root.querySelector("button[aria-label='Cancel'],button[aria-label='Update'],button[aria-label='Delete']")) break;
    }
    const keyword = [...form.querySelectorAll("input")].find(input => input !== name && /keyword|tag|maximum\s*12/i.test(String(input.placeholder || ""))) || [...form.querySelectorAll("input")].find(input => input !== name);
    return { root: root || form, form, name, keyword, content };
  }
  const entryModalParts = visibleEntryModal;

  function modalKeywords(parts) {
    if (!parts?.form) return [];
    return unique([...parts.form.querySelectorAll("button")].filter(button => button !== parts.root?.querySelector("button[aria-label='Clear all tags']"))
      .filter(button => button.querySelector("svg.lucide-x,svg[class*='lucide-x']"))
      .map(button => textOf(button, 100)), 12);
  }

  function modalData(parts) {
    return {
      name: clean(parts?.name?.value, 50),
      content: clean(parts?.content?.value, 24000),
      keywords: modalKeywords(parts)
    };
  }

  function signature(data) {
    return JSON.stringify([clean(data?.name, 50), clean(data?.content, 24000), unique(data?.keywords, 12)]);
  }

  const EMPTY_DRAFT_SIGNATURE = signature({ name: "", content: "", keywords: [] });

  function shortDraftHash(value) {
    const text = String(value || "");
    let h1 = 0x811c9dc5;
    let h2 = 0x9e3779b9;
    for (let i = 0; i < text.length; i += 1) {
      const code = text.charCodeAt(i);
      h1 ^= code;
      h1 = Math.imul(h1, 0x01000193);
      h2 ^= code + i;
      h2 = Math.imul(h2, 0x85ebca6b);
    }
    return `${(h1 >>> 0).toString(36)}-${(h2 >>> 0).toString(36)}`;
  }

  function draftBaseline(parts) {
    return String(parts?.root?.dataset?.dsDraftBaseline || "");
  }

  function draftKind(parts) {
    return draftBaseline(parts) === EMPTY_DRAFT_SIGNATURE ? "new" : "existing";
  }

  function newDraftInstance(parts) {
    if (!parts?.root) return "";
    if (!parts.root.dataset.dsDraftInstance) {
      const token = globalThis.crypto?.randomUUID?.() || `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
      parts.root.dataset.dsDraftInstance = clean(token, 100);
    }
    return parts.root.dataset.dsDraftInstance;
  }

  function draftIdentity(parts) {
    const route = lorebookRoute();
    if (!route?.id || !parts) return "";
    if (!parts.root.dataset.dsDraftOriginalName) parts.root.dataset.dsDraftOriginalName = clean(parts.name.value, 50) || "__new__";
    const baseline = draftBaseline(parts) || signature(modalData(parts));
    if (baseline === EMPTY_DRAFT_SIGNATURE) return `${route.id}::new::${newDraftInstance(parts)}`;
    return `${route.id}::entry::${shortDraftHash(baseline)}`;
  }

  function legacyDraftIdentity(parts) {
    const route = lorebookRoute();
    if (!route?.id || !parts) return "";
    const originalName = parts.root.dataset.dsDraftOriginalName || clean(parts.name.value, 50) || "__new__";
    return `${route.id}::${originalName}`;
  }

  function isDraftDirty(parts) {
    if (!parts) return false;
    const current = signature(modalData(parts));
    const baseline = parts.root.dataset.dsDraftBaseline || current;
    return current !== baseline;
  }

  async function readDraftStore() {
    const result = await DS.storageGet?.([DRAFT_KEY]) || {};
    const raw = result[DRAFT_KEY];
    if (!raw || typeof raw !== "object") return { version: 2, drafts: {} };
    return { ...raw, version: Math.max(1, Number(raw.version) || 1), drafts: raw.drafts && typeof raw.drafts === "object" ? raw.drafts : {} };
  }

  function draftMeta(parts, id) {
    const route = lorebookRoute();
    return {
      id,
      lorebookId: route?.id || "",
      kind: draftKind(parts),
      baseline: draftBaseline(parts),
      originalName: parts?.root?.dataset?.dsDraftOriginalName || ""
    };
  }

  async function saveDraft(parts) {
    if (!parts || !settings().lorebookProtectEntryDrafts || suppressDraftGuard) return;
    const id = draftIdentity(parts);
    if (!id || !isDraftDirty(parts)) return;
    const store = await readDraftStore();
    const data = modalData(parts);
    store.version = 2;
    store.drafts[id] = { ...data, ...draftMeta(parts, id), savedAt: Date.now() };
    const rows = Object.values(store.drafts).sort((a,b) => Number(b.savedAt)-Number(a.savedAt)).slice(0, MAX_DRAFTS);
    store.drafts = Object.fromEntries(rows.map(row => [row.id, row]));
    await DS.storageSet?.({ [DRAFT_KEY]: store });
    flashDraftStatus(`Draft saved ${new Date().toLocaleTimeString([], {hour:'2-digit',minute:'2-digit',second:'2-digit'})}`);
  }

  async function clearDraft(id) {
    if (!id) return;
    const store = await readDraftStore();
    if (!store.drafts?.[id]) return;
    delete store.drafts[id];
    store.version = 2;
    await DS.storageSet?.({ [DRAFT_KEY]: store });
  }

  async function matchingDraft(store, parts, id) {
    if (!store?.drafts || !parts || !id) return null;
    if (store.drafts[id]) return { key: id, draft: store.drafts[id] };

    if (draftKind(parts) !== "existing") return null;
    const legacyId = legacyDraftIdentity(parts);
    const legacy = store.drafts[legacyId];
    if (!legacy || String(legacy.baseline || "") !== draftBaseline(parts)) return null;

    // Migrate the old name-only key so entries with the same name no longer share a draft.
    const migrated = { ...legacy, ...draftMeta(parts, id), id };
    delete store.drafts[legacyId];
    store.drafts[id] = migrated;
    store.version = 2;
    await DS.storageSet?.({ [DRAFT_KEY]: store });
    return { key: id, draft: migrated };
  }

  function draftMatchesLoadedEntry(draft) {
    const wantedName = clean(draft?.name, 50);
    const wantedContent = clean(draft?.content, 12000);
    if (!wantedName || !wantedContent) return false;
    return findEntryRows().some(row => {
      const info = rowInfo(row);
      return info && clean(info.name, 50) === wantedName && clean(info.content, 12000) === wantedContent;
    });
  }

  function recoverableNewDrafts(store, parts, currentId) {
    const route = lorebookRoute();
    if (!route?.id || draftKind(parts) !== "new") return [];
    const legacyNewId = `${route.id}::__new__`;
    return Object.entries(store?.drafts || {})
      .filter(([key, draft]) => key !== currentId && (
        (draft?.kind === "new" && draft?.lorebookId === route.id) ||
        key === legacyNewId
      ))
      .filter(([, draft]) => !draftMatchesLoadedEntry(draft))
      .map(([key, draft]) => ({ key, draft }))
      .sort((a, b) => Number(b.draft?.savedAt || 0) - Number(a.draft?.savedAt || 0));
  }

  async function adoptDraft(parts, currentId, fromKey, draft) {
    if (!parts || !currentId || !fromKey || !draft) return draft;
    if (fromKey === currentId) return draft;
    const store = await readDraftStore();
    const source = store.drafts?.[fromKey] || draft;
    if (!source) return draft;
    const migrated = { ...source, ...draftMeta(parts, currentId), id: currentId };
    delete store.drafts[fromKey];
    store.drafts[currentId] = migrated;
    store.version = 2;
    await DS.storageSet?.({ [DRAFT_KEY]: store });
    return migrated;
  }

  function scheduleDraftSave(parts) {
    clearTimeout(draftTimer);
    draftTimer = setTimeout(() => saveDraft(parts).catch(() => {}), 450);
  }

  function flashDraftStatus(message) {
    const node = lastDraftModal?.root?.querySelector?.(".ds-lb-draft-status");
    const next = message || "";
    if (!node) return;
    if (typeof DS.setTextIfChanged === "function") DS.setTextIfChanged(node, next);
    else if (node.textContent !== next) node.textContent = next;
  }

  async function restoreDraft(parts, draft) {
    if (!parts || !draft) return;
    suppressDraftGuard = true;
    try {
      nativeSetValue(parts.name, draft.name || "");
      nativeSetValue(parts.content, draft.content || "");
      await setKeywords(parts, draft.keywords || []);
      flashDraftStatus("Local draft restored. Review it, then Update to save to SpicyChat.");
    } finally {
      suppressDraftGuard = false;
    }
  }

  async function ensureDraftProtection() {
    const parts = entryModalParts();
    if (!parts || !settings().lorebookProtectEntryDrafts) {
      lastDraftModal = null;
      return;
    }
    if (lastDraftModal?.root === parts.root && lastDraftModal?.form === parts.form && lastDraftModal?.name === parts.name && lastDraftModal?.content === parts.content) return;
    lastDraftModal = parts;
    parts.root.dataset.dsDraftBaseline = signature(modalData(parts));
    const id = draftIdentity(parts);

    const banner = document.createElement("div");
    banner.className = "ds-lb-draft-banner";
    const msg = document.createElement("span"); msg.textContent = "Lorebook draft protection is on.";
    const status = document.createElement("span"); status.className = "ds-lb-draft-status"; status.textContent = "Saved to SpicyChat";
    banner.append(msg, status);
    parts.form.insertAdjacentElement("beforebegin", banner);

    const store = await readDraftStore();
    const matched = await matchingDraft(store, parts, id);
    let previousNew = null;
    let previousNewPromptActive = false;

    const resetBanner = (statusText = "Saved to SpicyChat") => {
      banner.querySelectorAll("button").forEach(button => button.remove());
      msg.textContent = "Lorebook draft protection is on.";
      status.textContent = statusText;
      previousNewPromptActive = false;
    };

    if (matched?.draft && signature(matched.draft) !== signature(modalData(parts))) {
      const draft = matched.draft;
      msg.textContent = `A newer local draft for this entry from ${new Date(Number(draft.savedAt)||Date.now()).toLocaleString()} is available.`;
      const restore = document.createElement("button"); restore.type = "button"; restore.textContent = "Restore draft";
      const discard = document.createElement("button"); discard.type = "button"; discard.textContent = "Discard local draft";
      restore.addEventListener("click", () => restoreDraft(parts, draft));
      discard.addEventListener("click", async () => { await clearDraft(matched.key); resetBanner(); });
      banner.insertBefore(restore, status); banner.insertBefore(discard, status);
    } else if (draftKind(parts) === "new" && !isDraftDirty(parts)) {
      previousNew = recoverableNewDrafts(store, parts, id)[0] || null;
      if (previousNew?.draft) {
        const draft = previousNew.draft;
        const label = clean(draft.name, 50);
        msg.textContent = `Previous unsaved new-entry draft${label ? ` “${label}”` : ""} from ${new Date(Number(draft.savedAt)||Date.now()).toLocaleString()} is available.`;
        const restore = document.createElement("button"); restore.type = "button"; restore.textContent = "Restore previous draft";
        const separate = document.createElement("button"); separate.type = "button"; separate.textContent = "Start separate entry";
        const discard = document.createElement("button"); discard.type = "button"; discard.textContent = "Discard previous draft";
        restore.addEventListener("click", async () => {
          const adopted = await adoptDraft(parts, id, previousNew.key, draft);
          previousNew = null;
          resetBanner("Local draft restored — review it, then save to SpicyChat.");
          await restoreDraft(parts, adopted);
        });
        separate.addEventListener("click", () => { previousNew = null; resetBanner("Separate new-entry draft started."); });
        discard.addEventListener("click", async () => { await clearDraft(previousNew.key); previousNew = null; resetBanner(); });
        banner.insertBefore(restore, status); banner.insertBefore(separate, status); banner.insertBefore(discard, status);
        previousNewPromptActive = true;
      }
    }

    const onInput = () => {
      if (previousNewPromptActive) {
        previousNew = null;
        resetBanner("Unsaved changes");
      } else {
        flashDraftStatus("Unsaved changes");
      }
      scheduleDraftSave(parts);
    };
    parts.name.addEventListener("input", onInput);
    parts.content.addEventListener("input", onInput);
    parts.keyword?.addEventListener("input", onInput);
    parts.form.addEventListener("click", event => {
      if (event.target?.closest?.("button") && !event.target.closest("button[aria-label='Update'],button[aria-label='Create'],button[aria-label='Save']")) scheduleDraftSave(parts);
    });

    const submit = [...parts.root.querySelectorAll("button")].find(button => /^(update|create|save|add)$/i.test(textOf(button, 40)) || /^(update|create|save|add)$/i.test(String(button.getAttribute("aria-label") || "")));
    if (submit) submit.addEventListener("click", () => {
      const draftId = id;
      const oldRoot = parts.root;
      setTimeout(async () => {
        for (let i=0;i<30;i+=1) {
          if (!document.contains(oldRoot) || oldRoot.offsetParent === null) { await clearDraft(draftId); return; }
          await sleep(100);
        }
      }, 0);
    }, { once: true });
    const del = parts.root.querySelector("button[aria-label='Delete']");
    if (del) del.addEventListener("click", () => setTimeout(() => clearDraft(id), 800), { once: true });
  }

  function protectDraftOutsideClick(event) {
    if (!settings().lorebookProtectEntryDrafts || suppressDraftGuard) return;
    const parts = entryModalParts();
    if (!parts || !isDraftDirty(parts)) return;
    if (parts.root.contains(event.target)) return;
    event.preventDefault();
    event.stopPropagation();
    event.stopImmediatePropagation?.();
    scheduleDraftSave(parts);
    flashDraftStatus("Unsaved draft kept — click Cancel or Update instead of outside the editor.");
  }

  function nativeSetValue(input, value) {
    if (!input) return;
    const proto = input instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(proto, "value")?.set;
    if (setter) setter.call(input, value); else input.value = value;
    input.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText", data: String(value ?? "") }));
    input.dispatchEvent(new Event("change", { bubbles: true }));
  }

  async function setKeywords(parts, keywords) {
    if (!parts?.keyword) return;
    const clear = parts.form.querySelector("button[aria-label='Clear all tags']") || parts.root.querySelector("button[aria-label='Clear all tags']");
    if (clear && modalKeywords(parts).length) { clear.click(); await sleep(70); }
    for (const keyword of unique(keywords, 12)) {
      nativeSetValue(parts.keyword, keyword);
      parts.keyword.focus();
      parts.keyword.dispatchEvent(new KeyboardEvent("keydown", { bubbles:true, cancelable:true, key:"Enter", code:"Enter", keyCode:13, which:13 }));
      parts.keyword.dispatchEvent(new KeyboardEvent("keyup", { bubbles:true, cancelable:true, key:"Enter", code:"Enter", keyCode:13, which:13 }));
      await sleep(55);
    }
  }

  // React updates are observable without repeatedly waking a throttled helper
  // tab. One observer + one absolute deadline replaces 60/150ms polling loops.
  // This is only attached during an explicit editor/export operation.
  function awaitNativeCondition(check, { timeout = 5000, root = document.body, route = null, coalesceMs = 0 } = {}) {
    return new Promise((resolve, reject) => {
      let finished = false;
      let checking = false;
      let observer;
      let timer;
      let pendingCheck = null;
      const finish = (value, error) => {
        if (finished) return;
        finished = true;
        try { observer?.disconnect(); } catch {}
        clearTimeout(timer);
        clearTimeout(pendingCheck);
        if (error) reject(error);
        else resolve(value);
      };
      const inspect = () => {
        if (finished || checking) return;
        checking = true;
        try {
          if (route) {
            const current = lorebookRoute();
            if (!current || current.id !== route.id || current.page !== route.page) {
              finish(null, new Error("Lorebook page changed while collecting entries. No backup was replaced."));
              return;
            }
          }
          const value = check();
          if (value !== null && value !== undefined && value !== false) finish(value);
        } catch (error) { finish(null, error); }
        finally { checking = false; }
      };
      timer = setTimeout(() => finish(null, new Error("SpicyChat did not finish loading the Lorebook editor before the deadline.")), timeout);
      const target = root || document.body || document.documentElement;
      if (target) {
        observer = new MutationObserver(() => {
          if (!coalesceMs) return inspect();
          if (finished || pendingCheck !== null) return;
          pendingCheck = setTimeout(() => { pendingCheck = null; inspect(); }, coalesceMs);
        });
        observer.observe(target, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ["class", "style", "hidden", "data-testid", "data-translate-key"] });
      }
      inspect();
    });
  }

  async function waitFor(check, timeout = 5000) {
    return awaitNativeCondition(check, { timeout });
  }

  async function openRow(row) {
    if (!row) throw new Error("Entry row is missing.");
    suppressDraftGuard = true;
    try { row.click(); } finally { suppressDraftGuard = false; }
    return waitFor(entryModalParts, 5000);
  }

  async function closeModal(parts) {
    const cancel = parts?.root?.querySelector("button[aria-label='Cancel']") || [...(parts?.root?.querySelectorAll("button")||[])].find(b => /^cancel$/i.test(textOf(b,30)));
    if (cancel) {
      suppressDraftGuard = true;
      try { cancel.click(); } finally { suppressDraftGuard = false; }
      // Visibility changes no longer turn a 100ms delay into a multi-second wait.
      await awaitNativeCondition(() => !entryModalParts(), { timeout: 4000 }).catch(() => {});
    }
  }

  async function captureRow(row) {
    ensureAnalysisForCurrentLorebook();
    const quick = rowInfo(row);
    // Explicit capture must read the selected row, never reuse another entry solely by name.
    const parts = await openRow(row);
    const data = modalData(parts);
    data.tokens = approxTokens(data.content);
    analyzedEntries.set(data.name, data);
    await closeModal(parts);
    return data;
  }

  // Local organization only: no native writes, inferred IDs or native row reordering.
  const ENTRY_ORG_KEY = 'dsLorebookEntryOrganizationV1';
  const ENTRY_ORG_ID = 'ds-lorebook-entry-organizer';
  const entryOrgUUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
  const entryOrgEmpty = () => ({folders:[],assignments:{},collapsed:[]});
  // ENTRY_ORG_VALIDATOR_START
  function validateLorebookEntryOrganization(value) {
    if (value === undefined) return {};
    const obj = v => !!v && typeof v === 'object' && !Array.isArray(v);
    const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
    const scope = /^[0-9a-f]{64}:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
    if (!obj(value) || Object.keys(value).length > 500 || JSON.stringify(value).length > 3000000) throw Error('Invalid or oversized Lorebook organization data.');
    for (const [key, b] of Object.entries(value)) {
      if (!scope.test(key) || !obj(b) || Object.keys(b).some(k=>!['folders','assignments','collapsed'].includes(k)) || !Array.isArray(b.folders) || b.folders.length > 100 || !obj(b.assignments) || Object.keys(b.assignments).length > 5000 || !Array.isArray(b.collapsed)) throw Error('Invalid Lorebook organization record.');
      const ids=new Set(), names=new Set();
      for (const f of b.folders) {
        if (!obj(f) || Object.keys(f).some(k=>!['id','name','color'].includes(k)) || !uuid.test(f.id) || ids.has(f.id) || typeof f.name!=='string' || !f.name.trim() || f.name!==f.name.trim() || f.name.length>80 || names.has(f.name.normalize('NFKC').toLowerCase()) || typeof f.color!=='string' || !/^(?:|#[0-9a-f]{6})$/.test(f.color)) throw Error('Invalid Lorebook folder.');
        ids.add(f.id); names.add(f.name.normalize('NFKC').toLowerCase());
      }
      if (Object.entries(b.assignments).some(([id,folder])=>!uuid.test(id)||!ids.has(folder)) || b.collapsed.length>101 || new Set(b.collapsed).size!==b.collapsed.length || b.collapsed.some(id=>id!==''&&!ids.has(id))) throw Error('Invalid Lorebook folder assignment.');
    }
    return value;
  }
  // ENTRY_ORG_VALIDATOR_END
  function verifiedOrganizerEntries(raw, bookId) {
    if (raw?.source!=='current-live-api' || raw?.lorebook?.id!==bookId || raw.lorebook.nativeEvidence?.lorebookId!==bookId || !raw.lorebook.creatorId || raw.completeness?.entries!==true || raw.completeness?.entryCountVerified!==true || !Array.isArray(raw.entries) || raw.entries.length!==raw.lorebook.entryCount || raw.entries.length>5000) throw Error('A complete, verified Lorebook is required.');
    const seen=new Set();
    for (const e of raw.entries) {
      if (!entryOrgUUID.test(e.id) || seen.has(e.id) || e.nativeEvidence?.entryId!==e.id || e.nativeEvidence?.lorebookId!==bookId) throw Error('Stable entry identities are unavailable. No folders changed.');
      seen.add(e.id);
    }
    return raw.entries;
  }
  function entryOrgCurrent(route, root) {
    const r=lorebookRoute();
    return !!root?.isConnected && r?.id===route.id && r.page==='entries' && settings().enabled!==false && settings().lorebookEntryOrganizer===true && !DS.state?.lorebookNativeCaptureActive && !DS.state?.lorebookImportActive && !DS.activeLorebookEntryImport && !window.__DSQ_TAB_GATE__?.paused;
  }
  async function entryOrgAccount() {
    const a=(await DS.readSubscriptionSnapshot?.({force:true}))?.accountKey;
    if (!/^[a-f0-9]{64}$/.test(a||'')) throw Error('Could not verify the signed-in account.');
    return a;
  }
  function entryOrgNode(tag, text='') {const n=document.createElement(tag);n.textContent=text;return n;}
  function entryOrgButton(text,fn){const n=entryOrgNode('button',text);n.type='button';n.addEventListener('click',fn);return n;}
  function entryOrgMatch(row, entries) {
    const d=readCompleteNativeListRow(row); if(!d)return null;
    const matches=entries.filter(e=>clean(e.name,50)===d.name && clean(e.content,24000)===d.content && JSON.stringify(unique(e.keywords,12))===JSON.stringify(d.keywords));
    return matches.length===1?matches[0]:null;
  }
  function ensureEntryOrganizer() {
    const route=lorebookRoute(), old=document.getElementById(ENTRY_ORG_ID);
    if (!route || route.page!=='entries' || !entryOrgUUID.test(route.id) || settings().enabled===false || settings().lorebookEntryOrganizer!==true) {old?.remove();return;}
    const header=document.querySelector("[data-testid='EntriesListServer-Header']");
    if(!header){old?.remove();return;}
    if(old?.dataset.bookId===route.id && old.parentElement===header.parentElement) return;
    old?.remove();
    const root=entryOrgNode('section');root.id=ENTRY_ORG_ID;root.dataset.bookId=route.id;
    const launch=entryOrgButton('Organize entries',()=>openEntryOrganizer(route,root));root.append(launch);header.insertAdjacentElement('afterend',root);
  }
  async function openEntryOrganizer(route,root) {
    if (!entryOrgCurrent(route,root) || root.dataset.open==='1') return;
    root.dataset.open='1';
    let entries=[], account='', scope='', state=entryOrgEmpty(), busy=true, page=0, selection=new Set();
    const current=()=>entryOrgCurrent(route,root)&&root.dataset.open==='1'&&root.contains(panel);
    const status=entryOrgNode('p','Reading verified Lorebook entries…');status.setAttribute('role','status');
    const panel=entryOrgNode('div');panel.className='ds-lb-org-panel';
    const close=entryOrgButton('Close',()=>{root.dataset.open='0';panel.remove();entries=[];selection.clear();launch.hidden=false;});
    const launch=root.querySelector('button');launch.hidden=true;root.append(panel);panel.append(close,status);
    const query=entryOrgNode('input');query.type='search';query.placeholder='Search names, keywords or content';query.setAttribute('aria-label','Search all Lorebook folders');
    const folder=entryOrgNode('select');folder.setAttribute('aria-label','Destination folder');
    const list=entryOrgNode('div');list.className='ds-lb-org-list';
    const summary=entryOrgNode('p');
    const controls=entryOrgNode('div');controls.className='ds-lb-org-controls';
    const name=entryOrgNode('input');name.placeholder='Folder name';name.maxLength=80;name.setAttribute('aria-label','Folder name');
    const color=entryOrgNode('select');color.setAttribute('aria-label','Folder color');
    for(const [v,label] of [['','No color'],['#60a5fa','Blue'],['#22c55e','Green'],['#a78bfa','Purple'],['#ec4899','Pink'],['#eab308','Yellow'],['#f97316','Orange'],['#94a3b8','Gray']])color.append(new Option(label,v));
    const checkAccount=async()=>{if(!current()||await entryOrgAccount()!==account||!current())throw Error('Account or Lorebook changed. Close and reopen the organizer.');};
    const store=async()=>validateLorebookEntryOrganization((await DS.storageGet([ENTRY_ORG_KEY],{strict:true}))[ENTRY_ORG_KEY]);
    const matching=()=>{const q=query.value.normalize('NFKC').toLowerCase().trim();return entries.filter(e=>!q||[e.name,e.content,...(e.keywords||[])].some(t=>String(t).normalize('NFKC').toLowerCase().includes(q)));};
    const selectedFolder=()=>state.folders.find(f=>f.id===folder.value);
    function render() {
      if(!current())return;
      const prior=folder.value;folder.replaceChildren(new Option('Uncategorized',''),...state.folders.map(f=>new Option(f.name,f.id)));folder.value=state.folders.some(f=>f.id===prior)?prior:'';
      const rows=matching(), names=new Map(), liveIds=new Set(entries.map(e=>e.id));for(const e of entries)names.set(e.name,(names.get(e.name)||0)+1);const grouped=new Map([['',[]],...state.folders.map(f=>[f.id,[]])]);
      for(const e of rows) (grouped.get(state.assignments[e.id])||grouped.get('')).push(e);
      const flattened=[];for(const f of [...state.folders,{id:'',name:'Uncategorized',color:''}]){const group=grouped.get(f.id);if(!state.collapsed.includes(f.id))for(const e of group)flattened.push(e);}
      page=Math.max(0,Math.min(page,Math.ceil(flattened.length/50)-1));const shown=new Set(flattened.slice(page*50,page*50+50).map(e=>e.id));
      list.replaceChildren();
      for(const f of [...state.folders,{id:'',name:'Uncategorized',color:''}]){
        const group=grouped.get(f.id), collapsed=state.collapsed.includes(f.id), section=entryOrgNode('section');section.className='ds-lb-org-folder';
        const toggle=entryOrgButton(`${collapsed?'▸':'▾'} ${f.name} (${group.length})`,()=>mutate(b=>{if(b.collapsed.includes(f.id))b.collapsed=b.collapsed.filter(id=>id!==f.id);else b.collapsed.push(f.id);}));toggle.setAttribute('aria-expanded',String(!collapsed));if(f.color)toggle.style.borderInlineStart=`5px solid ${f.color}`;section.append(toggle);
        if(!collapsed)for(const e of group){if(!shown.has(e.id))continue;const line=entryOrgNode('div');line.className='ds-lb-org-entry';const check=entryOrgNode('input');check.type='checkbox';check.checked=selection.has(e.id);check.setAttribute('aria-label',`Select ${e.name||'unnamed entry'} (${e.id.slice(-8)})`);check.addEventListener('change',()=>{if(check.checked)selection.add(e.id);else selection.delete(e.id);summary.textContent=`${rows.length}/${entries.length} matching · ${selection.size} selected · Page ${page+1}/${Math.max(1,Math.ceil(flattened.length/50))}`;});const label=entryOrgNode('span',`${e.name||'Unnamed entry'}${names.get(e.name)>1?' · '+e.id.slice(-8):''}`);label.title=(e.keywords||[]).join(', ');const locate=entryOrgButton('Find native entry',()=>{if(!current())return;const matches=findEntryRows().filter(row=>entryOrgMatch(row,entries)?.id===e.id);if(matches.length===1){matches[0].scrollIntoView({block:'center'});status.textContent='Native row located. Use its usual editing controls.';}else status.textContent='Entry is not uniquely identifiable in the loaded native rows. Search or load it in SpicyChat, then Refresh.';});line.append(check,label,locate);section.append(line);}
        list.append(section);
      }
      summary.textContent=`${rows.length}/${entries.length} matching · ${selection.size} selected · Page ${page+1}/${Math.max(1,Math.ceil(flattened.length/50))}`;
      prev.disabled=busy||page===0;next.disabled=busy||(page+1)*50>=flattened.length;
      for(const b of controls.querySelectorAll('button'))if(b!==prev&&b!==next)b.disabled=busy;
      const orphan=Object.keys(state.assignments).filter(id=>!liveIds.has(id)).length;
      if(orphan)summary.textContent+=` · ${orphan} saved assignments not in this snapshot (retained)`;
    }
    async function mutate(change) {
      if(busy||!current())return;busy=true;status.textContent='Saving local organization…';render();
      try {
        if(!navigator.locks?.request)throw Error('Safe shared storage locking is unavailable in this browser.');
        await navigator.locks.request(ENTRY_ORG_KEY,{ifAvailable:true},async lock=>{
          if(!lock)throw Error('Another organizer is saving. Try again.');await checkAccount();
          const all=await store();if(!current())throw Error('Organizer closed. Nothing changed.');
          const b=JSON.parse(JSON.stringify(all[scope]||entryOrgEmpty()));change(b);all[scope]=b;validateLorebookEntryOrganization(all);
          if(!current()||await DS.storageSet({[ENTRY_ORG_KEY]:all},{immediate:true})!==true)throw Error('Organization save was not confirmed. Refresh before retrying.');
          const saved=await store();if(JSON.stringify(saved[scope])!==JSON.stringify(b))throw Error('Organization readback differs. Refresh before retrying.');state=saved[scope];
        });if(current())status.textContent='Saved locally. Native Lorebook unchanged.';
      }catch(e){if(current())status.textContent=String(e?.message||e);}
      finally{busy=false;if(current())render();}
    }
    function editFolder(b,id){const n=name.value.trim();if(!n)throw Error('Enter a folder name.');const f={id:id||crypto.randomUUID(),name:n,color:color.value};if(id){const i=b.folders.findIndex(x=>x.id===id);if(i<0)throw Error('Folder changed. Refresh.');b.folders[i]=f;}else b.folders.push(f);}
    const prev=entryOrgButton('Previous 50',()=>{page--;render();}),next=entryOrgButton('Next 50',()=>{page++;render();});
    controls.append(query,entryOrgButton('Select matching',()=>{for(const e of matching())selection.add(e.id);render();}),entryOrgButton('Clear selection',()=>{selection.clear();render();}),entryOrgButton('Use native selection',()=>{const nativeRows=new Set(findEntryRows());const rows=selectedRows().filter(row=>nativeRows.has(row));let n=0;for(const row of rows){const e=entryOrgMatch(row,entries);if(e){selection.add(e.id);n++;}}status.textContent=`Matched ${n}/${rows.length} selected native rows. Unverified rows skipped.`;render();}),folder,entryOrgButton('Move selected',()=>{const id=folder.value,ids=[...selection];if(!ids.length){status.textContent='Select entries first.';return;}void mutate(b=>{if(id&&!b.folders.some(f=>f.id===id))throw Error('Folder changed. Refresh.');const valid=new Set(entries.map(e=>e.id));for(const e of ids){if(!valid.has(e))continue;if(id)b.assignments[e]=id;else delete b.assignments[e];}});}),name,color,entryOrgButton('Create folder',()=>mutate(b=>editFolder(b,''))),entryOrgButton('Rename / recolor folder',()=>{const f=selectedFolder();if(!f){status.textContent='Choose a folder first.';return;}void mutate(b=>editFolder(b,f.id));}),entryOrgButton('Delete folder',()=>{const f=selectedFolder();if(!f||!confirm(`Remove folder “${f.name}”? Entries will become Uncategorized; no Lorebook entries are deleted.`))return;void mutate(b=>{b.folders=b.folders.filter(x=>x.id!==f.id);for(const [id,d] of Object.entries(b.assignments))if(d===f.id)delete b.assignments[id];b.collapsed=b.collapsed.filter(id=>id!==f.id);});}),prev,next);
    folder.addEventListener('change',()=>{const f=selectedFolder();name.value=f?.name||'';color.value=f?.color||'';});query.addEventListener('input',()=>{page=0;render();});
    async function refresh(){if(!current())return;busy=true;status.textContent='Reading verified Lorebook entries…';try{
      if(!DS.getCurrentOwnLorebookBackupDataApiOnly)await DS.optionalModuleLoader?.ensure?.('lorebook-tags');
      const a=await entryOrgAccount();if(!current())return;
      if(typeof DS.getCurrentOwnLorebookBackupDataApiOnly!=='function')throw Error('Verified Lorebook reader unavailable.');
      const raw=await DS.getCurrentOwnLorebookBackupDataApiOnly(route.id,{persistCapture:false,progress:s=>{if(current())status.textContent=String(s);}});
      const rows=verifiedOrganizerEntries(raw,route.id);const owner=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode('dsq-quota-account-v1:'+raw.lorebook.creatorId))),x=>x.toString(16).padStart(2,'0')).join('');
      if(a!==owner||await entryOrgAccount()!==a||!current())throw Error('Lorebook owner or active account could not be verified.');
      const all=await store();if(!current())return;account=a;scope=`${a}:${route.id}`;state=all[scope]||entryOrgEmpty();entries=rows;selection.clear();page=0;
      if(!controls.isConnected)panel.append(controls,summary,list);status.textContent='Local folders only. Refresh after native edits. No native entry priority or AI context changes.';
    }catch(e){entries=[];selection.clear();controls.remove();summary.remove();list.remove();if(current())status.textContent=String(e?.message||e);}finally{busy=false;if(current()&&controls.isConnected)render();}}
    const reload=entryOrgButton('Refresh entries',()=>{if(!busy)void refresh();});panel.insertBefore(reload,status);await refresh();
  }

  function showLoadedEntryOrganizer() {
    const toolbar=document.getElementById(TOOLBAR_ID), route=lorebookRoute();if(!toolbar||!route?.id)return;
    toolbar.querySelector('[data-ds-lb-organizer-review]')?.remove();
    const rows=findEntryRows(), entries=rows.map((row,index)=>({row,index,data:readCompleteNativeListRow(row)})).filter(x=>x.data);
    const panel=document.createElement('details');panel.dataset.dsLbOrganizerReview='1';panel.open=true;
    const summary=document.createElement('summary');summary.textContent='Search and sort loaded entries (read-only)';
    const note=document.createElement('p');note.textContent=`${entries.length}/${rows.length} complete loaded entries. Search and sorting affect only this review, never native entry priority. Clipped/incomplete entries are excluded.`;
    const input=document.createElement('input');input.type='search';input.placeholder='Name, keyword or content';input.setAttribute('aria-label','Search loaded Lorebook entries');
    const order=document.createElement('select');order.setAttribute('aria-label','Review sort');for(const [v,n] of [['native','Native order'],['name','Name A–Z'],['cost','Estimated tokens, highest first'],['keywords','Most keywords']])order.append(new Option(n,v));
    const count=document.createElement('p'), list=document.createElement('div');list.style.cssText='max-height:360px;overflow:auto';
    const makeButton=(label,fn)=>{const button=document.createElement('button');button.type='button';button.textContent=label;button.addEventListener('click',fn);return button;};
    const more=makeButton('Show 50 more',()=>{limit+=50;render();});let limit=50;
    function render(){if(!transferRouteIsCurrent(route)){list.replaceChildren();count.textContent='Lorebook changed. Reopen the review.';more.hidden=true;return;}const query=input.value.normalize('NFKC').toLowerCase().trim();const matching=entries.filter(x=>x.row.isConnected&&(!query||[x.data.name,x.data.content,...x.data.keywords].some(v=>String(v).normalize('NFKC').toLowerCase().includes(query))));if(order.value==='name')matching.sort((a,b)=>a.data.name.localeCompare(b.data.name));if(order.value==='cost')matching.sort((a,b)=>approxTokens(b.data.content)-approxTokens(a.data.content));if(order.value==='keywords')matching.sort((a,b)=>b.data.keywords.length-a.data.keywords.length);list.replaceChildren();count.textContent=`${matching.length} matching entries · showing ${Math.min(limit,matching.length)}`;for(const x of matching.slice(0,limit)){const detail=document.createElement('details'),s=document.createElement('summary'),p=document.createElement('p'),content=document.createElement('p');s.textContent=`${x.data.name} (#${x.index+1}) · ~${approxTokens(x.data.content)} tokens`;p.textContent=x.data.keywords.join(', ');content.textContent=x.data.content;detail.append(s,p,content,makeButton('Find native row',()=>{if(transferRouteIsCurrent(route)&&x.row.isConnected&&JSON.stringify(readCompleteNativeListRow(x.row))===JSON.stringify(x.data))x.row.scrollIntoView({block:'center'});else count.textContent='Entry changed; reopen review.';}));list.append(detail);}more.hidden=matching.length<=limit;}
    input.addEventListener('input',()=>{limit=50;render();});order.addEventListener('change',()=>{limit=50;render();});panel.append(summary,note,input,order,count,list,more);toolbar.append(panel);render();
  }

  function reviewLoadedKeywordOverlaps() {
    const rows=findEntryRows(); const entries=rows.map(readCompleteNativeListRow).filter(Boolean);
    const owners=new Map(), identical=new Map(), broad=new Set();
    for(const [i,entry] of entries.entries()) {
      const keys=[...new Set(entry.keywords.map(k=>k.normalize('NFKC').toLowerCase().trim()))];
      for(const key of keys){if(!key)continue;const list=owners.get(key)||[];list.push(i);owners.set(key,list);if(key.length<=2||key==='*')broad.add(key);}
      const signature=JSON.stringify([keys.slice().sort(),entry.content]);const group=identical.get(signature)||[];group.push(i);identical.set(signature,group);
    }
    const overlaps=[...owners].filter(([,ids])=>ids.length>1).sort((a,b)=>b[1].length-a[1].length);
    const duplicates=[...identical.values()].filter(ids=>ids.length>1);
    const names=ids=>ids.slice(0,8).map(i=>entries[i].name+' (#'+(i+1)+')').join(', ')+(ids.length>8?' …':'');
    const lines=[`Complete accessible rows: ${entries.length}/${rows.length}. Incomplete/clipped rows excluded.`,`${overlaps.length} reused keywords; ${duplicates.length} identical keyword/content groups; ${broad.size} short/broad keyword candidates.`,`Estimated total payload (characters ÷ 4): ${entries.reduce((sum,e)=>sum+approxTokens(e.content),0)} tokens. Not native activation or allocation.`,`Shared keywords may be intentional. Nothing is modified.`,...overlaps.slice(0,30).map(([key,ids])=>`${key}: ${names(ids)} · ~${ids.reduce((sum,i)=>sum+approxTokens(entries[i].content),0)} tokens if all included`),...duplicates.slice(0,15).map(ids=>'Identical payload: '+names(ids)),...Array.from(broad).slice(0,30).map(k=>'Review short/broad keyword: '+k)];
    const toolbar=document.getElementById(TOOLBAR_ID);if(!toolbar)return;
    toolbar.querySelector('[data-ds-lb-overlap-review]')?.remove();const panel=document.createElement('details');panel.dataset.dsLbOverlapReview='1';panel.open=true;const summary=document.createElement('summary');summary.textContent='Loaded-entry review (local estimates)';const pre=document.createElement('pre');pre.style.cssText='white-space:pre-wrap;overflow:auto;max-height:360px';pre.textContent=lines.join('\n');panel.append(summary,pre);toolbar.append(panel);
  }

  async function analyzeLoadedEntries() {
    ensureAnalysisForCurrentLorebook();
    if (bulkBusy) return;
    const rows = findEntryRows();
    if (!rows.length) return setManagerStatus("No entries are loaded.");
    bulkBusy = true;
    try {
      for (let i=0;i<rows.length;i+=1) {
        setManagerStatus(`Analyzing ${i+1}/${rows.length}…`);
        await captureRow(rows[i]);
      }
      const keywordOwners = new Map();
      for (const data of analyzedEntries.values()) for (const keyword of data.keywords || []) {
        const key = keyword.toLowerCase();
        const list = keywordOwners.get(key) || []; list.push(data.name); keywordOwners.set(key, list);
      }
      const duplicateKeys = new Set([...keywordOwners.entries()].filter(([,list]) => list.length > 1).map(([key]) => key));
      const duplicateCount = duplicateKeys.size;
      ensureManagerToolbar();
    ensureEntryOrganizer();
      for (const row of rows) {
        const data = analyzedEntries.get(rowInfo(row)?.name);
        const tools = row.nextElementSibling?.classList?.contains("ds-lb-row-tools") ? row.nextElementSibling : null;
        if (!tools || !data) continue;
        const hasDuplicate = (data.keywords || []).some(keyword => duplicateKeys.has(keyword.toLowerCase()));
        tools.classList.toggle("ds-lb-duplicate-keyword", hasDuplicate);
        const label = tools.querySelector("[data-ds-lb-info]");
        if (hasDuplicate && label && !/duplicate keyword/i.test(label.textContent)) label.textContent += " · duplicate keyword";
      }
      setManagerStatus(`Analyzed ${rows.length} entries · ${duplicateCount} keyword${duplicateCount===1?'':'s'} reused across entries.`);
    } catch (error) {
      setManagerStatus(error?.message || String(error));
    } finally { bulkBusy = false; }
  }

  function workspaceRowByName(name) {
    const wanted = clean(name, 50).toLowerCase();
    if (!wanted) return null;
    return findEntryRows().find(row => clean(rowInfo(row)?.name, 50).toLowerCase() === wanted) || null;
  }

  function workspaceKeywords(value) {
    return unique(String(value || "").split(/[\n,;]+/g), 12);
  }

  function removeWorkspaceEntry(entry) {
    multiWorkspaceEntries = multiWorkspaceEntries.filter(item => item !== entry);
    renderMultiWorkspace();
  }

  function workspaceDirtyCount() {
    return multiWorkspaceEntries.filter(item => item.dirty).length;
  }

  function renderMultiWorkspace() {
    const toolbar = document.getElementById(TOOLBAR_ID);
    if (!toolbar || !settings().lorebookMultiEntryWorkspace || !multiWorkspaceEntries.length) {
      document.getElementById(MULTI_WORKSPACE_ID)?.remove();
      return;
    }

    let panel = document.getElementById(MULTI_WORKSPACE_ID);
    if (!panel) {
      panel = document.createElement("section");
      panel.id = MULTI_WORKSPACE_ID;
      toolbar.insertAdjacentElement("afterend", panel);
    }
    panel.replaceChildren();

    const head = document.createElement("div");
    head.className = "ds-lb-multi-head";
    const title = document.createElement("strong");
    title.textContent = `Multi-entry workspace (${multiWorkspaceEntries.length})`;
    const saveAll = document.createElement("button");
    saveAll.type = "button";
    saveAll.textContent = workspaceDirtyCount() ? `Save changed (${workspaceDirtyCount()})` : "Save changed";
    saveAll.disabled = multiWorkspaceSaving || !workspaceDirtyCount();
    saveAll.addEventListener("click", () => saveAllWorkspaceEntries());
    const closeAll = document.createElement("button");
    closeAll.type = "button";
    closeAll.textContent = "Close all";
    closeAll.disabled = multiWorkspaceSaving;
    closeAll.addEventListener("click", () => {
      if (workspaceDirtyCount() && !confirm("Close the multi-entry workspace and discard unsaved workspace changes?")) return;
      multiWorkspaceEntries = [];
      renderMultiWorkspace();
    });
    head.append(title, saveAll, closeAll);

    const grid = document.createElement("div");
    grid.className = "ds-lb-multi-grid";
    for (const entry of multiWorkspaceEntries) {
      const card = document.createElement("article");
      card.className = "ds-lb-multi-card";
      card.dataset.dirty = entry.dirty ? "1" : "0";

      const nameLabel = document.createElement("label");
      nameLabel.textContent = "Entry name";
      const name = document.createElement("input");
      name.type = "text";
      name.maxLength = 50;
      name.value = entry.name || "";
      name.addEventListener("input", () => { entry.name = clean(name.value, 50); entry.dirty = true; card.dataset.dirty = "1"; save.disabled = false; saveAll.disabled = false; saveAll.textContent = `Save changed (${workspaceDirtyCount()})`; });
      nameLabel.appendChild(name);

      const keywordsLabel = document.createElement("label");
      keywordsLabel.textContent = "Keywords (comma separated)";
      const keywords = document.createElement("input");
      keywords.type = "text";
      keywords.value = (entry.keywords || []).join(", ");
      keywords.addEventListener("input", () => { entry.keywords = workspaceKeywords(keywords.value); entry.dirty = true; card.dataset.dirty = "1"; save.disabled = false; saveAll.disabled = false; saveAll.textContent = `Save changed (${workspaceDirtyCount()})`; });
      keywordsLabel.appendChild(keywords);

      const contentLabel = document.createElement("label");
      contentLabel.textContent = "Content";
      const content = document.createElement("textarea");
      content.maxLength = 2000;
      content.value = entry.content || "";
      content.addEventListener("input", () => { entry.content = content.value.slice(0, 2000); entry.dirty = true; card.dataset.dirty = "1"; save.disabled = false; saveAll.disabled = false; saveAll.textContent = `Save changed (${workspaceDirtyCount()})`; state.textContent = `${entry.content.length.toLocaleString()}/2,000 chars`; });
      contentLabel.appendChild(content);

      const actions = document.createElement("div");
      actions.className = "ds-lb-multi-actions";
      const save = document.createElement("button");
      save.type = "button";
      save.textContent = "Save entry";
      save.disabled = multiWorkspaceSaving || !entry.dirty;
      save.addEventListener("click", () => saveWorkspaceEntry(entry));
      const close = document.createElement("button");
      close.type = "button";
      close.textContent = "Close";
      close.disabled = multiWorkspaceSaving;
      close.addEventListener("click", () => {
        if (entry.dirty && !confirm(`Close “${entry.name || entry.originalName}” and discard its unsaved workspace changes?`)) return;
        removeWorkspaceEntry(entry);
      });
      const state = document.createElement("span");
      state.className = "ds-lb-multi-state";
      state.textContent = `${String(entry.content || "").length.toLocaleString()}/2,000 chars`;
      actions.append(save, close, state);
      card.append(nameLabel, keywordsLabel, contentLabel, actions);
      grid.appendChild(card);
    }
    panel.append(head, grid);
  }

  async function openRowsInWorkspace(rows) {
    if (bulkBusy || multiWorkspaceSaving || DS.activeLorebookEntryImport || entryModalParts()) return;
    if (!settings().lorebookMultiEntryWorkspace) return setManagerStatus("Enable multi-entry editing in Creator Helpers first.");
    if (!rows?.length) return setManagerStatus("Select at least one entry first.");
    bulkBusy = true;
    try {
      for (let index = 0; index < rows.length; index += 1) {
        setManagerStatus(`Opening ${index + 1}/${rows.length} in multi-entry workspace…`);
        const data = await captureRow(rows[index]);
        const key = clean(data?.name, 50).toLowerCase();
        if (!key) continue;
        const existing = multiWorkspaceEntries.find(item => clean(item.originalName, 50).toLowerCase() === key);
        if (existing) continue;
        multiWorkspaceEntries.push({
          originalName: clean(data.name, 50),
          name: clean(data.name, 50),
          content: clean(data.content, 2000),
          keywords: unique(data.keywords || [], 12),
          dirty: false
        });
      }
      renderMultiWorkspace();
      setManagerStatus(`Opened ${multiWorkspaceEntries.length} entr${multiWorkspaceEntries.length === 1 ? "y" : "ies"} in the workspace.`);
    } catch (error) {
      setManagerStatus(error?.message || String(error));
    } finally {
      bulkBusy = false;
    }
  }

  async function saveWorkspaceEntry(entry, { rerender = true } = {}) {
    if (bulkBusy || DS.activeLorebookEntryImport || entryModalParts()) return false;
    if (!entry || !entry.dirty || multiWorkspaceSaving) return true;
    multiWorkspaceSaving = true;
    const traceToken = rerender && DS.isDiagnosticTraceActive?.("normal")
      ? DS.diagOperationStart?.("lorebook-workspace", "save-entry", {}) : null;
    let traceOutcome = "failed";
    let openMs = 0;
    let nativeSaveMs = 0;
    if (rerender) renderMultiWorkspace();
    try {
      const row = workspaceRowByName(entry.originalName) || workspaceRowByName(entry.name);
      if (!row) throw new Error(`Could not find “${entry.originalName || entry.name}” in the loaded Lorebook entries.`);
      const openStartedAt = Date.now();
      const parts = await openRow(row);
      openMs = Date.now() - openStartedAt;
      nativeSetValue(parts.name, clean(entry.name, 50));
      nativeSetValue(parts.content, clean(entry.content, 2000));
      const saveStartedAt = Date.now();
      try {
        await setKeywords(parts, entry.keywords || []);
        await submitModal(parts);
      } finally { nativeSaveMs = Date.now() - saveStartedAt; }
      analyzedEntries.delete(entry.originalName);
      analyzedEntries.set(clean(entry.name, 50), {
        name: clean(entry.name, 50),
        content: clean(entry.content, 2000),
        keywords: unique(entry.keywords || [], 12),
        tokens: approxTokens(entry.content)
      });
      entry.originalName = clean(entry.name, 50);
      entry.dirty = false;
      setManagerStatus(`Saved “${entry.name}”.`);
      await sleep(120);
      traceOutcome = "saved";
      return true;
    } catch (error) {
      setManagerStatus(`Could not save “${entry.name || entry.originalName}”: ${error?.message || error}`);
      return false;
    } finally {
      if (traceToken) DS.diagOperationEnd?.(traceToken, {
        outcome: traceOutcome, meta: { openMs, nativeSaveMs }
      });
      multiWorkspaceSaving = false;
      if (rerender) renderMultiWorkspace();
    }
  }

  async function saveAllWorkspaceEntries() {
    if (multiWorkspaceSaving) return;
    const dirty = multiWorkspaceEntries.filter(entry => entry.dirty);
    if (!dirty.length) return;
    let saved = 0;
    const traceToken = DS.isDiagnosticTraceActive?.("normal")
      ? DS.diagOperationStart?.("lorebook-workspace", "save-changed-batch", { entryCount: dirty.length }) : null;
    try {
      for (const entry of dirty) {
        const ok = await saveWorkspaceEntry(entry, { rerender: false });
        if (!ok) break;
        saved += 1;
      }
    } finally {
      if (traceToken) DS.diagOperationEnd?.(traceToken, {
        outcome: saved === dirty.length ? "complete" : "partial",
        counts: { scanned: saved, changed: saved, errors: saved < dirty.length ? 1 : 0 },
        meta: { requested: dirty.length }
      });
    }
    renderMultiWorkspace();
    if (saved) setManagerStatus(`Saved ${saved} workspace entr${saved === 1 ? "y" : "ies"}.`);
  }

  async function quickRename(row) {
    if (bulkBusy || DS.activeLorebookEntryImport || entryModalParts()) return setManagerStatus("Finish the current entry operation first.");
    const data = await captureRow(row).catch(() => rowInfo(row));
    const next = prompt("Rename Lorebook entry", data?.name || "");
    if (!next || clean(next,50) === data?.name) return;
    const parts = await openRow(row);
    nativeSetValue(parts.name, clean(next,50));
    await submitModal(parts);
    analyzedEntries.delete(data?.name);
    setManagerStatus(`Renamed “${data?.name || 'entry'}”.`);
  }

  async function submitModal(parts) {
    const button = [...(parts?.root?.querySelectorAll("button")||[])].find(b => !b.disabled && /^(update|create|save|add)$/i.test(textOf(b,40))) || parts?.root?.querySelector("button[aria-label='Update']");
    if (!button) throw new Error("Could not find SpicyChat's Update/Create button.");
    const old = parts.root;
    suppressDraftGuard = true; button.click(); suppressDraftGuard = false;
    await waitFor(() => !document.contains(old) || old.offsetParent === null, 6000);
    await sleep(90);
  }

  async function createNativeEntry(data) {
    const add = document.querySelector("[data-testid='EntriesCreateHeader-AddEntryButton']");
    if (!add) throw new Error("Could not find Add Entry.");
    suppressDraftGuard = true; add.click(); suppressDraftGuard = false;
    const parts = await waitFor(entryModalParts, 5000);
    nativeSetValue(parts.name, clean(data.name,50));
    nativeSetValue(parts.content, clean(data.content,2000));
    await setKeywords(parts, data.keywords || []);
    await submitModal(parts);
  }

  // Clipboard transfer is explicit, limited to the native owned-editor route,
  // and carries no IDs, account credentials, book metadata or hidden fields.
  const TRANSFER_FORMAT = "spicychat-qol-lorebook-selected";
  const TRANSFER_MAX_BYTES = 2_000_000;
  function transferNameKey(name) {
    return String(name || "").replace(/\s+/g, " ").trim().toLowerCase();
  }
  function rawTransferKeywords(parts) {
    const clear = parts.root?.querySelector("button[aria-label='Clear all tags']");
    return [...(parts.form?.querySelectorAll("button") || [])]
      .filter(button => button !== clear && !/clear all/i.test(button.getAttribute("aria-label") || ""))
      .filter(button => button.querySelector("svg.lucide-x,svg[class*='lucide-x']"))
      .map(button => String(button.textContent || "").trim()).filter(Boolean);
  }
  function validateTransferEntries(entries) {
    if (!Array.isArray(entries) || !entries.length || entries.length > 500) {
      throw new Error("Transfer 1–500 entries at a time. Use Lorebook JSON backup for larger collections.");
    }
    const names = new Set();
    return entries.map((entry, index) => {
      const n = index + 1;
      if (!entry || typeof entry.name !== "string" || !entry.name.trim() || entry.name.length > 50 ||
          typeof entry.content !== "string" || !entry.content.trim() || entry.content.length > 2000 ||
          !Array.isArray(entry.keywords) || !entry.keywords.length || entry.keywords.length > 12 ||
          entry.keywords.some(key => typeof key !== "string" || !key.trim() || key.length > 80 || key !== key.trim())) {
        throw new Error(`Entry ${n} is missing a required field or exceeds the native entry limits. Nothing was submitted.`);
      }
      const key = transferNameKey(entry.name);
      if (names.has(key)) throw new Error(`Duplicate entry name in transfer (entry ${n}). Rename it before importing.`);
      names.add(key);
      if (new Set(entry.keywords.map(k => k.toLowerCase())).size !== entry.keywords.length) throw new Error(`Entry ${n} has duplicate keywords.`);
      return { name: entry.name, keywords: [...entry.keywords], content: entry.content };
    });
  }

  function parseTransferText(value) {
    const text = String(value || "");
    if (!text || text.length > TRANSFER_MAX_BYTES) throw new Error("Paste a QoL entry transfer JSON (up to 2 million characters).");
    const payload = JSON.parse(text);
    if (payload?.format !== TRANSFER_FORMAT || payload.version !== 1) throw new Error("Use Copy for paste, Copy selected for paste, or Export selected to get the entry JSON.");
    return validateTransferEntries(payload.entries);
  }

  function transferRouteIsCurrent(route) {
    const current = lorebookRoute();
    return !!route && current?.id === route.id && current.page === "entries" &&
      settings().enabled !== false && !!settings().lorebookEntryManager;
  }

  async function copyTransferRows(rows) {
    if (bulkBusy || multiWorkspaceSaving || DS.activeLorebookEntryImport || entryModalParts()) return setManagerStatus("Finish the open entry or import first.");
    if (!rows?.length || rows.length > 500) return setManagerStatus("Select 1–500 loaded entries to copy.");
    const route = lorebookRoute();
    if (!transferRouteIsCurrent(route)) return;
    const entries = [];
    bulkBusy = true;
    try {
      for (const row of rows) {
        if (!transferRouteIsCurrent(route) || !row.isConnected || entryModalParts()) throw new Error("Lorebook or editor changed. Copy stopped.");
        const expectedName = rowInfo(row)?.name;
        const parts = await openRow(row);
        if (!transferRouteIsCurrent(route)) throw new Error("Lorebook changed. Copy stopped.");
        try {
          if (clean(parts.name.value, 50) !== expectedName) throw new Error("The opened entry does not match the selected row.");
          entries.push({ name: parts.name.value, keywords: rawTransferKeywords(parts), content: parts.content.value });
        } finally {
          // Never close an unrelated modal or a changed destination.
          if (transferRouteIsCurrent(route) && entryModalParts()?.content === parts.content) await closeModal(parts);
        }
        setManagerStatus(`Reading entries for transfer: ${entries.length}/${rows.length}…`);
      }
      const value = JSON.stringify({ format: TRANSFER_FORMAT, version: 1, entries: validateTransferEntries(entries) }, null, 2);
      if (value.length > TRANSFER_MAX_BYTES) throw new Error("Transfer is too large. Copy fewer entries at a time.");
      if (!transferRouteIsCurrent(route)) throw new Error("Lorebook changed. Copy stopped.");
      try {
        await navigator.clipboard.writeText(value);
        setManagerStatus(`Copied ${entries.length} entr${entries.length === 1 ? "y" : "ies"}. Open your destination Lorebook’s Entries tab → Paste entries → Read clipboard → Review entries. Source remains unchanged.`);
      } catch {
        showTransferPanel(value);
        setManagerStatus("Clipboard access was denied. Select and copy the JSON in the transfer box manually.");
      }
    } catch (error) { setManagerStatus(error?.message || String(error)); }
    finally { bulkBusy = false; }
  }

  function showTransferPanel(copiedText = "") {
    const route = lorebookRoute();
    const toolbar = document.getElementById(TOOLBAR_ID);
    if (!toolbar || !transferRouteIsCurrent(route)) return;
    const old = document.getElementById(TRANSFER_ID);
    if (old && old.dataset.bookId !== route.id) old.remove();
    else if (old) {
      if (!copiedText) { old.querySelector("textarea")?.focus(); return; }
      if (old.dataset.busy === "1") return;
      old.remove();
    }
    const panel = document.createElement("section"); panel.id = TRANSFER_ID; panel.dataset.bookId = route.id;
    const label = document.createElement("label"); label.textContent = "Lorebook entry transfer (JSON)";
    const input = document.createElement("textarea"); input.rows = 6; input.spellcheck = false;
    input.setAttribute("aria-label", "Lorebook entry transfer JSON"); input.value = copiedText;
    input.placeholder = "Paste JSON from Copy for paste / Copy selected for paste…";
    const note = document.createElement("p"); note.textContent = copiedText ? "Copy this JSON, then paste it into your destination Lorebook. It stays local unless you explicitly import entries." : "Review the pasted entries. Import only adds new names; matching existing entries are skipped. No Lorebook tags, visibility or details are changed.";
    note.setAttribute("role", "status");
    const preview = document.createElement("div");
    const actions = document.createElement("div"); actions.className = "ds-lb-transfer-actions";
    const makeButton = (text, handler) => {
      const b = document.createElement("button"); b.type = "button"; b.textContent = text; b.addEventListener("click", handler); actions.append(b); return b;
    };
    let reviewedText = null;
    let reviewed = [];
    const invalidate = () => { reviewedText = null; reviewed = []; preview.textContent = ""; submit.disabled = true; };
    input.addEventListener("input", invalidate);
    const read = makeButton("Read clipboard", async () => {
      try {
        const text = await navigator.clipboard.readText();
        if (!panel.isConnected || !transferRouteIsCurrent(route) || panel.dataset.busy === "1") return;
        input.value = text; invalidate(); note.textContent = "Clipboard read. Select Review entries before importing.";
      } catch { note.textContent = "Clipboard access unavailable. Paste into the box manually."; input.focus(); }
    });
    const review = makeButton("Review entries", () => {
      invalidate();
      try {
        reviewed = parseTransferText(input.value); reviewedText = input.value;
        const title = document.createElement("strong"); title.textContent = `${reviewed.length} entr${reviewed.length === 1 ? "y" : "ies"} ready for this Lorebook`;
        preview.append(title);
        const list = document.createElement("ul");
        for (const entry of reviewed.slice(0, 50)) {
          const li = document.createElement("li"); li.textContent = `${entry.name} · ${entry.keywords.length} keywords · ${entry.content.length} characters`; list.append(li);
        }
        preview.append(list);
        if (reviewed.length > 50) { const more = document.createElement("p"); more.textContent = `${reviewed.length - 50} more (all fields are in the JSON above).`; preview.append(more); }
        note.textContent = "Review complete. Import adds entries with new names only; existing matches remain untouched.";
        submit.disabled = false;
      } catch (error) { note.textContent = `Review failed: ${error?.message || error}`; }
    });
    const submit = makeButton("Import reviewed entries (skip existing)", async () => {
      if (!reviewedText || reviewedText !== input.value || !transferRouteIsCurrent(route)) return;
      if (bulkBusy || multiWorkspaceSaving || DS.activeLorebookEntryImport || entryModalParts()) { note.textContent = "Finish the open entry or other import first."; return; }
      if (document.querySelector("[data-testid='EntriesListServer-SearchInput']")?.value?.trim()) { note.textContent = "Clear the native Lorebook entry search before importing, so existing names can be checked."; return; }
      if (!confirm(`Add ${reviewed.length} reviewed entr${reviewed.length === 1 ? "y" : "ies"} to this Lorebook? Matching names are skipped. Existing entries will not be changed.`)) return;
      const entries = reviewed;
      const signal = new AbortController();
      panel.dataset.busy = "1"; bulkBusy = true;
      for (const control of [input, read, review, submit, close]) control.disabled = true;
      stop.hidden = false;
      let ownImport = false;
      stop.onclick = () => { signal.abort(); if (ownImport) DS.cancelLorebookEntryImport?.(); stop.disabled = true; note.textContent = "Stopping before the next entry; check any submitted save."; };
      try {
        // Reuse the explicit native importer and the existing live readback.
        // No web crawler, background scan, or new data store is enabled.
        for (const [module, available] of [["wiki-lorebook-importer", () => typeof DS.importLorebookEntryBatch === "function"], ["lorebook-tags", () => typeof DS.getCurrentOwnLorebookBackupData === "function"]]) {
          if (!available()) await DS.optionalModuleLoader?.ensure?.(module);
          if (!available()) throw new Error("Native importer or live verification is unavailable. No entries submitted.");
          if (!transferRouteIsCurrent(route) || signal.signal.aborted) throw new Error("Transfer cancelled before import.");
        }
        if (!panel.isConnected || !transferRouteIsCurrent(route) || signal.signal.aborted || entryModalParts()) throw new Error("The Lorebook or editor changed. No entries submitted.");
        if (typeof DS.fetchLorebookArchiveData !== "function") throw new Error("Live Lorebook reader unavailable. No entries submitted.");
        let created = 0;
        const createdNames = new Set();
        ownImport = true;
        const result = await DS.importLorebookEntryBatch(entries, {
          duplicatePolicy: "skip", preserveTransferText: true, signal: signal.signal,
          transferAllowed: () => panel.isConnected && transferRouteIsCurrent(route),
          onProgress(progress) {
            if (progress.created > created && progress.current) createdNames.add(progress.current);
            created = Math.max(created, Number(progress.created || 0));
            if (panel.isConnected) note.textContent = progress.loadingExisting ? `Checking existing names ${progress.current}/${progress.totalExisting}…` : `Submitted ${progress.completed || 0}/${entries.length} · ${created} new · ${progress.skipped || 0} skipped`;
          }
        });
        ownImport = false;
        if (result.paused || result.cancelled || result.failed || result.completed !== entries.length) throw new Error(result.stopReason || `Only ${result.completed}/${entries.length} entries finished. Review before retrying.`);
        if (!transferRouteIsCurrent(route)) throw new Error("Destination changed after submission. Verify the saved entries before retrying.");
        note.textContent = "Checking saved entries against the live Lorebook…";
        let verifyTimer;
        let saved;
        try {
          saved = await Promise.race([DS.getCurrentOwnLorebookBackupData(route.id), new Promise((_, reject) => {
            verifyTimer = setTimeout(() => reject(new Error("Live verification timed out. Check saved entries before retrying.")), 20000);
          })]);
        } finally { clearTimeout(verifyTimer); }
        if (!transferRouteIsCurrent(route) || saved?.lorebook?.id?.toLowerCase() !== route.id.toLowerCase() || saved?.completeness?.entries !== true || saved?.completeness?.entryCountVerified !== true) throw new Error("Submitted entries could not be verified. Check the destination before retrying.");
        const byName = new Map((saved.entries || []).map(entry => [transferNameKey(entry.name), entry]));
        if (createdNames.size !== result.created || entries.some(entry => !byName.has(transferNameKey(entry.name))) || entries.some(entry => {
          if (!createdNames.has(entry.name)) return false;
          const actual = byName.get(transferNameKey(entry.name));
          const keywords = [...(actual.keywords || [])].sort();
          return actual.name !== entry.name || actual.content !== entry.content || JSON.stringify(keywords) !== JSON.stringify([...entry.keywords].sort());
        })) throw new Error("Some saved fields could not be verified exactly. Check the destination before retrying; existing matches will be skipped.");
        note.textContent = `Verified ${result.created} new entr${result.created === 1 ? "y" : "ies"}; ${result.skipped} matching names skipped. No existing entries overwritten.`;
        setManagerStatus(note.textContent);
      } catch (error) { note.textContent = `${error?.message || error} Your pasted JSON remains available for review.`; }
      finally {
        bulkBusy = false; panel.dataset.busy = "0";
        for (const control of [input, read, review, close]) control.disabled = false;
        submit.disabled = true; reviewedText = null; stop.hidden = true; stop.disabled = false;
      }
    });
    submit.disabled = true;
    const stop = makeButton("Stop after current entry", () => {}); stop.hidden = true;
    const close = makeButton("Close", () => panel.remove());
    label.append(input); panel.append(label, actions, preview, note); toolbar.append(panel);
    input.focus(); if (copiedText) input.select();
  }

  async function copyRows(rows) {
    if (bulkBusy || DS.activeLorebookEntryImport || entryModalParts()) return setManagerStatus("Finish the current entry operation first.");
    if (!rows?.length) return setManagerStatus("Select at least one entry first.");
    const out = [];
    for (let i=0;i<rows.length;i+=1) {
      const data = await captureRow(rows[i]);
      out.push(`${data.name}\nKeywords: ${(data.keywords||[]).join(', ')}\n\n${data.content}`);
    }
    try { await navigator.clipboard.writeText(out.join("\n\n---\n\n")); setManagerStatus(`Copied ${rows.length} entr${rows.length===1?'y':'ies'}.`); }
    catch { setManagerStatus("Clipboard access failed."); }
  }

  async function exportRows(rows) {
    if (bulkBusy || DS.activeLorebookEntryImport || entryModalParts()) return setManagerStatus("Finish the current entry operation first.");
    if (!rows?.length) return setManagerStatus("Select at least one entry first.");
    try { await DS.requestDownloadPermission?.(); } catch {}
    const payload = [];
    for (const row of rows) payload.push(await captureRow(row));
    const text = JSON.stringify({format:"spicychat-qol-lorebook-selected",version:1,exportedAt:new Date().toISOString(),entries:payload}, null, 2);
    const result = await DS.downloadTextFile?.(
      text,
      `lorebook-selected-${Date.now()}.json`,
      "application/json;charset=utf-8",
      { requestPermission: false }
    );
    if (result && !result.ok) return setManagerStatus(`Export failed: ${result.error || "browser download failed"}`);
    setManagerStatus(`Exported ${payload.length} selected entr${payload.length===1?'y':'ies'}.`);
  }

  async function duplicateRows(rows) {
    if (bulkBusy) return;
    if (!rows?.length) return setManagerStatus("Select at least one entry first.");
    bulkBusy = true;
    try {
      for (let i=0;i<rows.length;i+=1) {
        setManagerStatus(`Duplicating ${i+1}/${rows.length}…`);
        const data = await captureRow(rows[i]);
        const suffix = " copy";
        const name = `${data.name.slice(0, 50-suffix.length)}${suffix}`;
        await createNativeEntry({...data,name});
      }
      setManagerStatus(`Duplicated ${rows.length} entr${rows.length===1?'y':'ies'}.`);
    } catch(error) { setManagerStatus(error?.message || String(error)); }
    finally { bulkBusy=false; }
  }

  async function bulkKeyword(add) {
    if (bulkBusy || DS.activeLorebookEntryImport || entryModalParts()) return setManagerStatus("Finish the current entry operation first.");
    const rows = selectedRows(); if (!rows.length) return setManagerStatus("Select at least one entry first.");
    const keyword = clean(prompt(`${add?'Add':'Remove'} which keyword?`, ""),80); if (!keyword) return;
    bulkBusy=true;
    try {
      for (let i=0;i<rows.length;i+=1) {
        setManagerStatus(`${add?'Adding':'Removing'} keyword ${i+1}/${rows.length}…`);
        const parts=await openRow(rows[i]); const data=modalData(parts); let keys=unique(data.keywords,12);
        if (add) keys=unique([...keys,keyword],12); else keys=keys.filter(k=>k.toLowerCase()!==keyword.toLowerCase());
        await setKeywords(parts,keys); await submitModal(parts); analyzedEntries.delete(data.name);
      }
      setManagerStatus(`${add?'Added':'Removed'} “${keyword}” for ${rows.length} entr${rows.length===1?'y':'ies'}.`);
    } catch(error){setManagerStatus(error?.message||String(error));} finally{bulkBusy=false;}
  }

  async function toggleOneEntry(row) {
    if (bulkBusy || !row) return;
    const answer = clean(prompt("Set this SHARED Lorebook entry to enable or disable? This may affect every chat using this Lorebook.", "enable"), 20).toLowerCase();
    if (!answer) return;
    if (!["enable", "disable"].includes(answer)) { setManagerStatus("Type enable or disable."); return; }
    bulkBusy = true;
    try {
      const parts = await openRow(row);
      const control = [...parts.root.querySelectorAll("label")].find(label => /enabled|active/i.test(textOf(label, 100)))
        ?.querySelector("input[type='checkbox'],button[role='switch']");
      if (!control) { await closeModal(parts); throw new Error("Native entry enable/disable control not found; no changes saved."); }
      const checked = control.matches("input") ? control.checked : control.getAttribute("aria-checked") === "true";
      if (checked !== (answer === "enable")) control.click();
      await submitModal(parts);
      setManagerStatus(`Entry ${answer === "enable" ? "enabled" : "disabled"} in SpicyChat's shared Lorebook.`);
    } catch(error) { setManagerStatus(error?.message || String(error)); }
    finally { bulkBusy = false; }
  }

  async function bulkToggleEnabled() {
    if (bulkBusy || DS.activeLorebookEntryImport || entryModalParts()) return setManagerStatus("Finish the current entry operation first.");
    const rows=selectedRows(); if(!rows.length)return setManagerStatus("Select at least one entry first.");
    const answer = clean(prompt("Type enable or disable for the selected entries", "enable"), 20).toLowerCase();
    if (!answer) return;
    if (!["enable","enabled","disable","disabled"].includes(answer)) return setManagerStatus("Type enable or disable.");
    const mode = answer.startsWith("enable");
    bulkBusy=true; let changed=0;
    try{
      for(let i=0;i<rows.length;i+=1){
        const parts=await openRow(rows[i]);
        const labels=[...parts.root.querySelectorAll("label")];
        let control=null;
        for(const label of labels){ if(/enabled|active/i.test(textOf(label,100))){ control=label.querySelector("input[type='checkbox'],button[role='switch']"); if(control)break; } }
        if(!control){ await closeModal(parts); if(i===0) return setManagerStatus("This SpicyChat entry editor does not expose an enable/disable control, so QoL cannot change it safely."); continue; }
        const current=control.matches("input")?control.checked:control.getAttribute("aria-checked")==="true";
        if(current!==mode) control.click();
        await submitModal(parts); changed+=1;
      }
      setManagerStatus(`${mode?'Enabled':'Disabled'} ${changed} entr${changed===1?'y':'ies'}.`);
    }catch(error){setManagerStatus(error?.message||String(error));}finally{bulkBusy=false;}
  }

  async function bulkDelete() {
    if (bulkBusy || DS.activeLorebookEntryImport || entryModalParts()) return setManagerStatus("Finish the current entry operation first.");
    const rows=selectedRows(); if(!rows.length)return setManagerStatus("Select at least one entry first.");
    if(!confirm(`Delete ${rows.length} selected Lorebook entr${rows.length===1?'y':'ies'}? This uses SpicyChat's normal Delete action and cannot be undone by QoL.`))return;
    bulkBusy=true; let deleted=0;
    try{
      for(let i=0;i<rows.length;i+=1){
        setManagerStatus(`Deleting ${i+1}/${rows.length}…`);
        const row=rows[i], before=findEntryRows();
        const expectedName=rowInfo(row)?.name;
        if(!row.isConnected||!expectedName||before.filter(r=>rowInfo(r)?.name===expectedName).length!==1)throw Error("Entry no longer uniquely identifiable. No further deletions attempted.");
        const parts=await openRow(row); const name=clean(parts.name.value,50);
        if(name!==expectedName)throw Error("Editor does not match the selected entry. No deletion attempted.");
        const del=parts.root.querySelector("button[aria-label='Delete']")||[...parts.root.querySelectorAll("button")].find(b=>/^delete$/i.test(textOf(b,30)));
        if(!del)throw new Error(`Could not find Delete for “${name}”.`);
        const route=location.href;
        suppressDraftGuard=true; try{del.click();}finally{suppressDraftGuard=false;}
        setManagerStatus(`Confirm the native deletion for “${name}” if shown. No other confirmation will be clicked by QoL.`);
        await waitFor(()=>location.href===route && !entryModalParts() &&
          findEntryRows().length===before.length-1 && !findEntryRows().some(r=>rowInfo(r)?.name===name),30000);
        analyzedEntries.delete(name); deleted+=1;
      }
      setManagerStatus(`Deleted ${deleted} entr${deleted===1?'y':'ies'}.`);
    }catch(error){setManagerStatus(error?.message||String(error));}finally{bulkBusy=false;}
  }

  function findKeyword() {
    if (bulkBusy || DS.activeLorebookEntryImport || entryModalParts()) return setManagerStatus("Finish the current entry operation first.");
    const keyword=clean(prompt("Find Lorebook entries triggered by keyword", ""),80); if(!keyword)return;
    const input=document.querySelector("[data-testid='EntriesListServer-SearchInput']");
    if(input){nativeSetValue(input,keyword);input.focus();setManagerStatus(`Searching for “${keyword}”.`);} else setManagerStatus("Could not find SpicyChat's entry search box.");
  }

  async function localLorebookBackups() {
    const result=await DS.storageGet?.([DS.LOREBOOK_BACKUPS_KEY||"lorebookBackups"])||{};
    const store=result[DS.LOREBOOK_BACKUPS_KEY||"lorebookBackups"];
    return store?.meta && typeof store.meta==="object" ? store.meta : {};
  }

  async function resolveLorebookFromCard(card) {
    if(!card)return null;
    const direct=[...card.querySelectorAll("a[href*='/lorebook/']")][0];
    if(direct){const m=direct.href.match(/\/lorebook\/(?:edit\/)?([^/?#]+)/i);if(m)return{id:m[1],name:textOf(card.querySelector("p"),100)};}
    for(const node of [card,...card.querySelectorAll("*")]){
      for(const attr of [...(node.attributes||[])]){
        if(!/lorebook.*id|id.*lorebook/i.test(attr.name))continue;
        const m=String(attr.value).match(/[0-9a-f-]{20,}/i);if(m)return{id:m[0],name:textOf(card.querySelector("p"),100)};
      }
    }
    const ps=[...card.querySelectorAll("p")].map(p=>textOf(p,120)).filter(Boolean);
    const name=ps.find(v=>!/^(replace lorebook|\d+|@)/i.test(v))||"";
    const backups=await localLorebookBackups();
    const match=Object.values(backups).find(item=>clean(item?.name,120).toLowerCase()===name.toLowerCase());
    return match?{id:match.id,name:match.name}:{id:"",name};
  }

  async function rememberChatbotLorebookLink() {
    const chatbotId=chatbotEditId(); const card=document.querySelector("[data-testid='lorebook-card']");
    if(!chatbotId||!card)return;
    const lore=await resolveLorebookFromCard(card); if(!lore?.name&&!lore?.id)return;
    const result=await DS.storageGet?.([LINK_KEY])||{}; const store=result[LINK_KEY]&&typeof result[LINK_KEY]==="object"?result[LINK_KEY]:{};
    store[chatbotId]={chatbotId,lorebookId:lore.id||"",lorebookName:lore.name||"",updatedAt:Date.now()};
    await DS.storageSet?.({[LINK_KEY]:store});
  }

  async function ensureEditPageShortcut() {
    if(!settings().lorebookEditShortcuts)return document.querySelectorAll(".ds-lb-edit-page-shortcut").forEach(n=>n.remove());
    const card=document.querySelector("[data-testid='lorebook-card']"); if(!card)return;
    await rememberChatbotLorebookLink();
    if(card.parentElement?.querySelector(".ds-lb-edit-page-shortcut"))return;
    const lore=await resolveLorebookFromCard(card);
    const b=document.createElement("button");b.type="button";b.className="ds-lb-edit-page-shortcut ds-lb-shortcut";b.textContent="Edit Lorebook";
    b.addEventListener("click",()=>{if(lore?.id)location.href=`/lorebook/edit/${encodeURIComponent(lore.id)}/entries`;else location.href=`/my-creations/lorebooks${lore?.name?`?search=${encodeURIComponent(lore.name)}`:''}`;});
    const actions = [...(card.parentElement?.querySelectorAll("div") || [])].find(div => div !== card && /(?:^|\s)flex-row(?:\s|$)/.test(String(div.className || "")) && String(div.className || "").includes("gap-[7px]")) || card.nextElementSibling || card.parentElement;
    actions?.appendChild(b);  }

  function currentChatbotId() {
    const path=normalizedPath(); const m=path.match(/^\/chat\/([^/]+)/i); return m?clean(m[1],200):"";
  }

  async function openLorebookForChat(chatbotId) {
    const id=chatbotId||currentChatbotId();
    const result=await DS.storageGet?.([LINK_KEY])||{}; const row=result[LINK_KEY]?.[id];
    if(row?.lorebookId) return window.open(`/lorebook/edit/${encodeURIComponent(row.lorebookId)}/entries`,"_blank","noopener");
    if(row?.lorebookName) return window.open(`/my-creations/lorebooks?search=${encodeURIComponent(row.lorebookName)}`,"_blank","noopener");
    DS.setQuickStatus?.("Open this bot's Edit Chatbot page once so QoL can learn which Lorebook is attached.");
  }

  async function ensureChatMenuShortcut() {
    if(!settings().lorebookEditShortcuts)return document.querySelectorAll("[data-ds-edit-lorebook-menu]").forEach(n=>n.remove());
    if(!/^\/(?:[a-z]{2}\/)?chat\//i.test(location.pathname))return;
    const chatbotId=currentChatbotId(); if(!chatbotId)return;
    // Scan candidate controls once, never the descendants of every DIV on the page.
    const candidates=document.querySelectorAll("[role='menu'] button,[role='menu'] a,[data-radix-menu-content] button,[data-radix-menu-content] a,button[aria-label],a[href*='/chatbot/'],button");
    for(const edit of candidates){
      if(edit.closest('[data-ds-owned], [data-ds-edit-lorebook-menu]')||!/edit chatbot/i.test(textOf(edit,80)+' '+(edit.getAttribute('aria-label')||''))||!edit.getClientRects().length)continue;
      const menu=edit.closest("[role='menu'],[data-radix-menu-content]")||edit.parentElement;
      if(!menu||menu.querySelector("[data-ds-edit-lorebook-menu]"))continue;
      const clone=document.createElement(edit.tagName.toLowerCase()==="a"?"button":"button"); clone.type="button"; clone.className=edit.className; clone.textContent="Edit Lorebook"; clone.dataset.dsEditLorebookMenu="1"; clone.dataset.dsChatbotId=chatbotId;
      edit.insertAdjacentElement("afterend",clone);
    }
  }

  DS.handleLorebookWorkflowRouteChange = function handleLorebookWorkflowRouteChange(){
    ensureAnalysisForCurrentLorebook();
    const route = lorebookRoute();
    const org = document.getElementById(ENTRY_ORG_ID);
    if (org && (route?.id !== org.dataset.bookId || route?.page !== "entries")) org.remove();
    const transfer = document.getElementById(TRANSFER_ID);
    if (transfer && (route?.id !== transfer.dataset.bookId || route.page !== "entries")) transfer.remove();
    if (!route) {
      resetAutoEntriesVisit();
      return;
    }
    if (autoEntriesVisitId && autoEntriesVisitId !== route.id) resetAutoEntriesVisit();
  };

  DS.removeLorebookWorkflowTools = function removeLorebookWorkflowTools(){
    document.getElementById(ENTRY_ORG_ID)?.remove();
    document.getElementById(TOOLBAR_ID)?.remove();
    document.querySelectorAll(".ds-lb-row-tools,.ds-lb-edit-page-shortcut,[data-ds-edit-lorebook-menu],.ds-lb-draft-banner").forEach(n=>n.remove());
  };

  function nativeEntryCountFromCounter() {
    const header = document.querySelector("[data-testid='EntriesListServer-Header']");
    if (!header) return null;
    // Never scan the whole header's text: its "up to 5,000 entries" hint
    // can appear before the actual count and cause a false 5000-entry total.
    const root = header.closest("[data-testid='EntriesListServer']") || header.parentElement;
    const preferred = root?.querySelector('[data-translate-key="lorebook:entries.count"]') ||
      header.querySelector('[data-translate-key="lorebook:entries.count"]');
    const candidates = preferred ? [preferred] : [...header.querySelectorAll("p,span")];
    // Recent React builds put the count beside the header rather than in it.
    // Look only in the editor's shallow heading area: a full recursive scan
    // would revisit hundreds of entry cards during ordinary page updates.
    if (!preferred && root && root !== header) candidates.push(...root.querySelectorAll(
      ":scope > p, :scope > span, :scope > div > p, :scope > div > span"));
    // Match whole text so the capacity hint "up to 5,000 entries" cannot
    // accidentally authorize a partial backup.
    for (const node of candidates) {
      if (!node || node.closest?.("[id^='ds-']")) continue;
      const text = String(node.textContent || "").replace(/\u00a0/g, " ").trim();
      const fraction = /^([\d,.]+)\s*\/\s*([\d,.]+)(?:\s+entr(?:y|ies))?\s*$/i.exec(text);
      const simple = !fraction && /^(?:([\d,.]+)\s+entr(?:y|ies)|entr(?:y|ies)\s*\(\s*([\d,.]+)\s*\))$/i.exec(text);
      if (fraction && Number(fraction[1].replace(/[,.]/g, "")) > Number(fraction[2].replace(/[,.]/g, ""))) continue;
      const raw = fraction?.[1] || simple?.[1] || simple?.[2] || "";
      const count = raw ? Number(raw.replace(/[,.]/g, "")) : null;
      if (Number.isSafeInteger(count) && count >= 0 && count <= 5000) return count;
    }
    return null;
  }

  // The native Entries editor mounts a limited first batch. Older builds used
  // Load More, while newer builds use an IntersectionObserver sentinel to append
  // additional entries as the user scrolls. Only explicit full export invokes
  // this crawler; ordinary page and settings passes remain unchanged.
  function nativeLoadMoreEntriesButton() {
    const root = nativeEntriesRoot();
    return [...(root?.querySelectorAll("button[type='button']") || [])].find(button =>
      button.offsetParent !== null &&
      !button.closest(`#${TOOLBAR_ID},.ds-lb-row-tools`) &&
      /^load more(?: entries)?$/i.test(textOf(button, 80))
    ) || null;
  }

  async function waitForNativeEntryIncrease(previousCount, route, timeout = 20000) {
    const root = document.body;
    try {
      return await awaitNativeCondition(() => {
        assertUnfilteredNativeEntries();
        const mounted = findEntryRows();
        return mounted.length > previousCount && mounted.every(nativeEntryRowName) ? mounted : null;
      }, { timeout, route, root, coalesceMs: 120 });
    } catch (error) {
      if (/deadline/i.test(String(error?.message || ""))) {
        throw new Error(`SpicyChat did not load any more entries after ${previousCount}. No partial backup was accepted.`);
      }
      throw error;
    }
  }

  function nativeEntryScrollTarget() {
    // SpicyChat 4.11.4 uses this exact one-pixel native sentinel instead of
    // a Load More button. Do not select an arbitrary page footer or button.
    const root = nativeEntriesRoot();
    const sentinel = root?.querySelector("[data-testid='EntriesListServer-Sentinel']");
    return sentinel?.isConnected && sentinel.closest("[data-testid='EntriesListServer']") === root
      ? sentinel : null;
  }

  function rememberNativeScrollPosition(sentinel) {
    // Only during a user-requested full export. Capture scroll positions before
    // advancing native infinite scroll, then restore them after the last batch.
    const nodes = [];
    for (let element = sentinel?.parentElement; element; element = element.parentElement) {
      try {
        const css = getComputedStyle(element);
        if (/(?:auto|scroll|overlay)/i.test(css.overflowY) && element.scrollHeight > element.clientHeight + 2) {
          nodes.push({ element, top: element.scrollTop });
        }
      } catch { /* Detached/hidden nodes are not reliable scroll containers. */ }
    }
    const root = document.scrollingElement;
    if (root && !nodes.some(item => item.element === root)) nodes.push({ element: root, top: root.scrollTop });
    return nodes;
  }

  function advanceNativeEntryScroll(sentinel) {
    // Hidden background-helper tabs may not fire the site's intersection
    // callback on the first scrollIntoView. Advance the real native scrolling
    // element as well, without synthetic events, private API calls or polling.
    sentinel.scrollIntoView({ behavior: "auto", block: "end", inline: "nearest" });
    for (let el = sentinel.parentElement; el; el = el.parentElement) {
      try {
        const style = getComputedStyle(el);
        if (/(?:auto|scroll|overlay)/i.test(style.overflowY) && el.scrollHeight > el.clientHeight + 2) {
          el.scrollTop = el.scrollHeight;
        }
      } catch { /* Cross-realm or detached container. */ }
    }
  }

  function restoreNativeScrollPosition(positions, route) {
    const active = lorebookRoute();
    if (!active || active.id !== route.id || active.page !== route.page) return;
    for (const item of positions || []) {
      try { if (item.element?.isConnected) item.element.scrollTop = item.top; } catch {}
    }
  }

  async function loadAllNativeEntries(route, statedTotal, progress) {
    // Each native batch may add 50, 100 or another amount. Bounds prevent
    // infinite retries if a site update breaks both native loading strategies.
    const maxLoads = Math.min(502, Math.ceil(statedTotal / 10) + 2);
    let rows = findEntryRows();
    let restorePositions = null;
    try {
      for (let step = 0; rows.length < statedTotal && step < maxLoads; step += 1) {
        assertUnfilteredNativeEntries();
        const liveRoute = lorebookRoute();
        if (!liveRoute || liveRoute.id !== route.id || liveRoute.page !== route.page) {
          throw new Error("Lorebook page changed during entry collection. No backup was replaced.");
        }
        if (rows.length > 5000) throw new Error("Lorebook editor returned over 5,000 entries; refusing the export.");
        const before = rows.length;
        progress?.({ current: before, total: statedTotal, message: `Loading Lorebook entries ${before}/${statedTotal}…` });
        const more = nativeLoadMoreEntriesButton();
        if (more) {
          if (!more.disabled) more.click();
        } else {
          const sentinel = nativeEntryScrollTarget();
          if (!sentinel) {
            throw new Error(`Only ${before}/${statedTotal} Lorebook entries are loaded. Native Load More and scrolling sentinel are unavailable; previous backup kept.`);
          }
          if (!restorePositions) restorePositions = rememberNativeScrollPosition(sentinel);
          // Trigger SpicyChat's own IntersectionObserver, never click another
          // control, dispatch synthetic scroll events or scrape private APIs.
          advanceNativeEntryScroll(sentinel);
        }
        try {
          rows = await waitForNativeEntryIncrease(before, route, 15000);
        } catch (error) {
          if (more || !/did not load any more entries/i.test(String(error?.message || ""))) throw error;
          // One bounded second attempt for browsers that defer a hidden tab's
          // native IntersectionObserver. Never fabricate an entry count.
          const retrySentinel = nativeEntryScrollTarget();
          if (!retrySentinel) throw new Error(`Only ${before}/${statedTotal} Lorebook entries loaded. Open the Entries editor in a foreground tab and retry; previous backup kept.`);
          advanceNativeEntryScroll(retrySentinel);
          try { rows = await waitForNativeEntryIncrease(before, route, 10000); }
          catch { throw new Error(`Only ${before}/${statedTotal} Lorebook entries loaded after two native scroll attempts. Open the Entries editor in a foreground tab and retry; previous backup kept.`); }
        }
        // The native list appends rows rather than virtualizing older ones in
        // the tested 100 -> 200 layout. A shrinking list cannot be certified.
        if (rows.length > statedTotal) {
          throw new Error(`Lorebook list grew beyond its reported ${statedTotal} entries. Previous backup kept.`);
        }
        progress?.({ current: rows.length, total: statedTotal, message: `Loaded ${rows.length}/${statedTotal} Lorebook entries.` });
        // Give React and the browser a chance to settle each appended batch.
        await sleep(180);
      }
      if (rows.length !== statedTotal) {
        throw new Error(`Only ${rows.length}/${statedTotal} Lorebook entries loaded. No partial backup was accepted.`);
      }
      return rows;
    } finally {
      restoreNativeScrollPosition(restorePositions, route);
    }
  }

  // SpicyChat renders full entry content in the list's text node even when
  // CSS visually clamps it to two lines. Only the keyword list is sometimes
  // reduced to a visible subset with a +N marker. Avoid opening a native
  // React modal for every ordinary entry during a manual full backup.
  function readCompleteNativeListRow(row) {
    if (!row) return null;
    const nameElement = row.querySelector("[data-tooltip-content] > p.text-label-md, p.text-label-md.line-clamp-1");
    const name = clean(nameElement?.textContent, 50);
    const fullName = clean(nameElement?.parentElement?.getAttribute("data-tooltip-content"), 50);
    if (!name || (fullName && fullName !== name)) return null;

    const keywordWrap = [...row.querySelectorAll("div.flex.items-center")].find(node =>
      node.classList.contains("gap-1") && node.querySelector("p.text-label-sm")
    );
    const keywordNodes = keywordWrap ? [...keywordWrap.querySelectorAll("p.text-label-sm")] : [];
    if (!keywordNodes.length) return null;
    // A +N chip means the list omits keywords. The native editor is required.
    if (keywordNodes.some(p => /^\+\d+$/.test(clean(p.textContent, 20)))) return null;
    const keywordsText = clean(keywordNodes[0]?.textContent, 2400);
    if (!keywordsText || /\+\d+\s*$/.test(keywordsText)) return null;
    const keywords = unique(keywordsText.split(/\s*,\s*/g), 12);
    if (!keywords.length) return null;

    const contentNodes = row.querySelectorAll("div.w-full.text-left > p");
    if (contentNodes.length !== 1) return null;
    const contentNode = contentNodes[0];
    // Only trust the expected CSS-clamped full-text element, not a synopsis
    // or another future native card component with shortened plain text.
    const inlineStyle = String(contentNode.getAttribute("style") || "");
    if (!inlineStyle.includes("-webkit-line-clamp") || !inlineStyle.includes("overflow")) return null;
    const content = clean(contentNode.textContent, 24000);
    if (!content || /(?:\.\.\.|…)\s*$/.test(content)) return null;
    return { name, keywords, content };
  }

  let nativeCaptureFlight = null;
  DS.captureLorebookEntriesFully = function(options = {}) {
    const route = lorebookRoute();
    if (!route?.id || route.page !== "entries") return Promise.reject(Error("Open the Lorebook Entries page first."));
    if (nativeCaptureFlight) {
      if (nativeCaptureFlight.id !== route.id) return Promise.reject(Error("Another Lorebook capture is still finishing; retry after it stops."));
      if (options.progress) nativeCaptureFlight.listeners.add(options.progress);
      return nativeCaptureFlight.promise;
    }
    if (DS.activeLorebookEntryImport || [...document.querySelectorAll("textarea[name='content']")].some(node=>node.offsetParent!==null)) return Promise.reject(Error("Finish the active entry import or close the open entry form before collecting Lorebook entries."));
    const flight = {id:route.id, listeners:new Set(options.progress ? [options.progress] : [])};
    DS.state.lorebookNativeCaptureActive = true;
    nativeCaptureFlight = flight;
    flight.promise = Promise.resolve().then(() => captureLorebookEntriesFully({...options, progress:state => {
      for (const fn of flight.listeners) { try { fn(state); } catch {} }
    }})).finally(() => {
      if (nativeCaptureFlight === flight) { nativeCaptureFlight = null; DS.state.lorebookNativeCaptureActive = false; }
    });
    return flight.promise;
  };

  async function captureLorebookEntriesFully({ progress, expectedCount = null } = {}) {
    const route = lorebookRoute();
    if (!route?.id || route.page !== "entries") throw new Error("Open the Lorebook Entries page to collect full entry data.");
    // Explicit captures can start before React mounts the header, counter or
    // rows. Observe the editor readiness for a bounded period, including root
    // replacement. A zero counter is valid only when there are no rows.
    const readinessStarted=performance.now();
    const ready=()=>{assertUnfilteredNativeEntries();const total=nativeEntryCountFromCounter(), current=findEntryRows();return total!==null&&(expectedCount===null||total===expectedCount)&&(total===0?current.length===0:current.length>0&&current.every(nativeEntryRowName))?{total,rows:current}:null;};
    let mounted=ready();
    if(!mounted){
      progress?.({current:0,total:null,message:"Waiting for the native Lorebook entry list and count…"});
      try{mounted=await awaitNativeCondition(ready,{timeout:30000,root:document.body,route,coalesceMs:100});}
      catch(error){DS.diagEvent?.("lorebook-backup","editor-readiness",{outcome:"not-ready",durationMs:Math.round(performance.now()-readinessStarted),hasHeader:!!document.querySelector("[data-testid='EntriesListServer-Header']"),hasCount:nativeEntryCountFromCounter()!==null,rows:findEntryRows().length});throw error;}
    }
    let rows=mounted.rows, statedTotal=mounted.total;
    DS.diagEvent?.("lorebook-backup","editor-readiness",{outcome:"ready",durationMs:Math.round(performance.now()-readinessStarted),rows:rows.length,total:statedTotal});
    if (rows.length > statedTotal) {
      throw new Error(`SpicyChat shows ${statedTotal} entries but ${rows.length} are loaded; the page changed during export.`);
    }
    if (rows.length !== statedTotal) rows = await loadAllNativeEntries(route, statedTotal, progress);
    const entries = [];
    const wasBusy = bulkBusy;
    bulkBusy = true;
    try {
      const expectedNames = [];
      const quickRows = [];
      for (let i = 0; i < rows.length; i += 1) {
        const row = rows[i];
        expectedNames.push(clean(row.querySelector("[data-tooltip-content] > p.text-label-md, p.text-label-md.line-clamp-1")?.textContent, 50));
        quickRows.push(readCompleteNativeListRow(row));
        if ((i + 1) % 40 === 0) await sleep(0);
      }
      if (expectedNames.some(name => !name)) throw new Error("Lorebook contains an unreadable entry name. No backup was replaced.");
      const quickIndices = quickRows.map((item, index) => item ? index : -1).filter(index => index !== -1);
      let trustNativeList = quickIndices.length > 0;

      async function readEditorRow(index) {
        assertUnfilteredNativeEntries();
        if (lorebookRoute()?.id !== route.id || lorebookRoute()?.page !== route.page) throw Error("Lorebook page changed during collection. No backup was replaced.");
        // The native list is append-only; reuse its verified row reference
        // when still attached. Re-query only after a React remount.
        const row = rows[index]?.isConnected ? rows[index] : findEntryRows()[index];
        if (!row || nativeEntryCountFromCounter() !== statedTotal || clean(row.querySelector("[data-tooltip-content] > p.text-label-md, p.text-label-md.line-clamp-1")?.textContent, 50) !== expectedNames[index]) {
          throw new Error("Lorebook entry list changed while exporting. No incomplete backup was accepted.");
        }
        const modal = await openRow(row);
        let data;
        try { data = modalData(modal); }
        finally { await closeModal(modal); }
        if (clean(data?.name, 50) !== expectedNames[index]) {
          throw new Error("Lorebook entry editor changed during collection. No partial export was accepted.");
        }
        return data;
      }

      if (trustNativeList) {
        // Spot-check the native full-text list before using it as a fast read.
        // If SpicyChat changes how it renders summaries, fall back to reading
        // all the entry editors rather than silently losing any content.
        const sample = [...new Set([
          quickIndices[0],
          quickIndices[Math.floor(quickIndices.length / 2)],
          quickIndices[quickIndices.length - 1],
          quickIndices.reduce((best, idx) => quickRows[idx].content.length > quickRows[best].content.length ? idx : best, quickIndices[0])
        ])];
        progress?.({ current: 0, total: rows.length, message: `Checking ${sample.length} Lorebook entries against the editor…` });
        for (const index of sample) {
          const actual = await readEditorRow(index);
          const summary = quickRows[index];
          const normalized = unique(actual?.keywords || [], 12);
          if (clean(actual?.content, 24000) !== summary.content ||
              normalized.length !== summary.keywords.length ||
              normalized.some((keyword, i) => keyword !== summary.keywords[i])) {
            trustNativeList = false;
            break;
          }
        }
      }

      if (!trustNativeList) {
        progress?.({ current: 0, total: rows.length, message: "Native list needs full editor verification; reading entries individually…" });
      } else {
        progress?.({ current: 0, total: rows.length, message: `Using verified list data for ${quickIndices.length}/${rows.length} Lorebook entries…` });
      }

      for (let index = 0; index < rows.length; index += 1) {
        // The editor is only needed where native cards omit keywords/content,
        // or where the spot-check found that summaries aren't complete.
        const summary = trustNativeList ? quickRows[index] : null;
        const data = summary || await readEditorRow(index);
        const name = clean(data?.name, 50);
        if (!name || name !== expectedNames[index]) {
          throw new Error("Lorebook entry editor changed during collection. No partial export was accepted.");
        }
        if (!summary || index % 25 === 0 || index === rows.length - 1) {
          progress?.({ current: index + 1, total: rows.length, message: `Reading entry ${index + 1}/${rows.length}…` });
        }
        if ((index + 1) % 40 === 0) await sleep(0);
        analyzedEntries.set(name, data);
        entries.push({
          key: name.toLowerCase(),
          name,
          keywords: unique(data?.keywords || [], 12),
          keywordsComplete: true,
          hiddenKeywordCount: 0,
          content: clean(data?.content, 24000),
          capturedAt: Date.now()
        });
      }
      // A total that is still correct does not rule out cards changing order.
      // Compare row identities once more before marking the capture complete.
      assertUnfilteredNativeEntries();
      if (lorebookRoute()?.id !== route.id || lorebookRoute()?.page !== route.page) throw Error("Lorebook page changed during collection. No backup was replaced.");
      const closingRows = findEntryRows();
      if (closingRows.length !== expectedNames.length || closingRows.some((row, index) =>
        clean(row.querySelector("[data-tooltip-content] > p.text-label-md, p.text-label-md.line-clamp-1")?.textContent, 50) !== expectedNames[index])) {
        throw new Error("Lorebook entry list changed during collection. No backup was replaced.");
      }
      if (entries.length !== rows.length) {
        throw new Error(`Only ${entries.length} of ${rows.length} Lorebook editor entries were captured; refusing an incomplete export.`);
      }
      // The entry count can change while each native entry editor is opened.
      // Revalidate the header before allowing a replacement backup.
      const finalCount = nativeEntryCountFromCounter();
      if (finalCount !== statedTotal || findEntryRows().length !== statedTotal) {
        throw new Error("Lorebook entry list changed during export. No partial backup was accepted.");
      }
      progress?.({ current: rows.length, total: rows.length, message: `Read ${entries.length} entr${entries.length === 1 ? "y" : "ies"} with complete keywords.` });
      return { id: route.id, entries, complete: true };
    } finally {
      bulkBusy = wasBusy;
    }
  };

  DS.applyLorebookWorkflowTools = async function applyLorebookWorkflowTools(){
    if (DS.state?.lorebookNativeCaptureActive || DS.state?.lorebookImportActive) return;
    ensureAnalysisForCurrentLorebook();
    if (document.documentElement.dataset.dsLorebookExportHelper === "1") {
      DS.removeLorebookWorkflowTools?.();
      return;
    }
    ensureStyle(); installTabIntentListener(); installHistoryGuard(); maybeDefaultToEntries();
    await applyPreferredSort().catch(()=>{});
    ensureManagerToolbar();
    await ensureDraftProtection().catch(()=>{});
    await ensureEditPageShortcut().catch(()=>{});
    await ensureChatMenuShortcut().catch(()=>{});
  };
})();

}
