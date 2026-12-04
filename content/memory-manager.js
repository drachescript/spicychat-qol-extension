if (!window.__DSQ_TAB_GATE__?.paused) {
(() => {
  "use strict";

  const DS = window.DragonScriptQoL;

  let selectedMemories = new Set();
  let deleting = false;
  let checkingPins = false;
  let pinningSelected = false;
  let loadingMoreMemories = false;
  let scanningPinnedOrder = false;
  let applyingPinnedOrder = false;
  let importingMemories = false;
  let importPreviewDispose = null;
  let importPreviewRoute = null;
  let vaultBusy = false;
  const MEMORY_VAULT_KEY = "dsMemoryVaultV1";
  const MEMORY_LAYOUT_STORAGE_KEY = "dsMemoryCompactLayoutV1";
  const MEMORY_TOOLS_COLLAPSED_KEY = "dsMemoryToolsCollapsedV1";
  // Keep the narrow-screen default compact without altering the user's feature settings.
  let memoryToolsCollapsed = null;
  let memoryToolsChoiceChanged = false;
  function defaultMemoryToolsCollapsed() {
    return document.documentElement?.dataset.dsPlatform === "mobile" ||
      !!window.matchMedia?.("(max-width: 760px)").matches;
  }
  function applyMemoryToolsCollapse(toolbar) {
    if (!toolbar) return;
    const collapsed = memoryToolsCollapsed ?? defaultMemoryToolsCollapsed();
    toolbar.classList.toggle("ds-memory-tools-collapsed", collapsed);
    const button = toolbar.querySelector(".ds-memory-tools-toggle");
    if (button) {
      const label = collapsed ? "Show QoL tools" : "Hide QoL tools";
      if (button.textContent !== label) button.textContent = label;
      button.setAttribute("aria-expanded", String(!collapsed));
    }
  }
  // One privacy-safe, last-seen UI observation. No account, chat, memory IDs or text.
  const MEMORY_MANAGER_UI_OBSERVATION_KEY = "dsMemoryManagerUiObservationV1";
  let lastMemoryUiObservation = "";
  let lastMemoryUiObservationAt = 0;
  let memoryCompactView = false;
  try {
    chrome.storage.local.get({ [MEMORY_LAYOUT_STORAGE_KEY]: false, [MEMORY_TOOLS_COLLAPSED_KEY]: null }, saved => {
      memoryCompactView = !!saved?.[MEMORY_LAYOUT_STORAGE_KEY];
      const manager = getManager();
      if (!memoryToolsChoiceChanged && typeof saved?.[MEMORY_TOOLS_COLLAPSED_KEY] === "boolean") {
        memoryToolsCollapsed = saved[MEMORY_TOOLS_COLLAPSED_KEY];
      }
      if (manager) {
        applyMemoryLayout(manager);
        applyMemoryToolsCollapse(manager.querySelector("#ds-memory-bulk-toolbar"));
      }
    });
  } catch {}

  function applyMemoryLayout(manager) {
    if (!manager?.isConnected) return;
    if (!document.getElementById("ds-qol-memory-layout-style")) {
      const sheet = document.createElement("style");
      sheet.id = "ds-qol-memory-layout-style";
      sheet.dataset.dsOwned = "1";
      sheet.textContent = `
        [data-testid="ChatMemoryManagerCapabilityGate"] .ds-memory-layout-toggle {
          position: static; flex: 0 0 auto; margin: 2px 4px 2px 0;
          border: 1px solid rgba(148,163,184,.35); border-radius: 7px;
          background: rgba(65,65,75,.25); color: inherit;
          padding: 4px 6px; font: 500 11px/1.3 system-ui,sans-serif;
          cursor: pointer; white-space: nowrap;
        }
        [data-testid="ChatMemoryManagerCapabilityGate"].ds-memory-qol-compact {
          gap: .55rem !important;
          max-height: min(730px, 94vh) !important;
        }
        [data-testid="ChatMemoryManagerCapabilityGate"].ds-memory-qol-compact > [class*="px-lg"] {
          padding-left: .8rem !important; padding-right: .8rem !important;
        }
        [data-testid="ChatMemoryManagerCapabilityGate"].ds-memory-qol-compact > .overflow-y-auto {
          gap: .5rem !important;
          padding-left: .8rem !important; padding-right: .8rem !important;
        }
        [data-testid="ChatMemoryManagerCapabilityGate"].ds-memory-qol-compact > .overflow-y-auto > div:not(#ds-memory-bulk-toolbar) {
          gap: .3rem !important;
        }
        [data-testid="ChatMemoryManagerCapabilityGate"].ds-memory-qol-compact .ds-memory-bulk-toolbar {
          padding: 6px !important; gap: 5px !important;
        }
        [data-testid="ChatMemoryManagerCapabilityGate"].ds-memory-qol-compact .ds-memory-bulk-actions {
          gap: 4px !important;
        }
        [data-testid="ChatMemoryManagerCapabilityGate"].ds-memory-qol-compact .ds-memory-bulk-actions button {
          padding: 4px 6px !important;
        }
      `;
      document.head?.appendChild(sheet);
    }
    manager.classList.toggle("ds-memory-qol-compact", memoryCompactView);
    let button = manager.querySelector(".ds-memory-layout-toggle");
    if (!button && manager.matches('[data-testid="ChatMemoryManagerCapabilityGate"]')) {
      button = document.createElement("button");
      button.type = "button";
      button.className = "ds-memory-layout-toggle";
      button.dataset.dsOwned = "1";
      button.title = "Switch between SpicyChat's default layout and a tighter QoL layout";
      button.addEventListener("click", () => {
        memoryCompactView = !memoryCompactView;
        applyMemoryLayout(manager);
        try { chrome.storage.local.set({ [MEMORY_LAYOUT_STORAGE_KEY]: memoryCompactView }); } catch {}
      });
      manager.appendChild(button);
    }
    if (button) {
      // The native header now has multiple overlapping controls. Keep ours in
      // the scrollable toolbar instead of absolutely positioning over Close.
      const host = manager.querySelector("#ds-memory-bulk-toolbar .ds-memory-bulk-actions") ||
        manager.querySelector('[data-testid="MemoryManagerV2-Toolbar"]') ||
        manager.querySelector(".overflow-y-auto, div[class*='overflow-y-auto']");
      if (host && button.parentElement !== host) host.prepend(button);
      button.textContent = memoryCompactView ? "Default view" : "Compact view";
      button.setAttribute("aria-pressed", String(memoryCompactView));
    }
  }
  let pinnedOrderDraft = [];
  const autoLoadedManagers = new WeakSet();
  let lastManager = null;
  let lastMemoryMenuTrigger = null;

  function cleanText(value) {
    return String(value || "")
      .replace(/\s+/g, " ")
      .trim();
  }

  function isVisible(el) {
    if (!el || !el.isConnected) return false;
    const style = getComputedStyle(el);
    if (style.display === "none" || style.visibility === "hidden" || style.opacity === "0") return false;
    const rect = el.getBoundingClientRect();
    return !!(rect.width || rect.height);
  }

  function getManager() {
    const exactMatches = [...document.querySelectorAll('[data-testid="ChatMemoryManagerCapabilityGate"]')];
    const exact = exactMatches.find(isVisible) || null;
    if (exact) return exact;

    // Compatibility fallback: SpicyChat has changed the Memories wrapper more
    // than once. Prefer their translation keys / native memory controls over
    // layout or generated class names so the helper can survive those changes.
    const roots = [...document.querySelectorAll('[role="dialog"], [data-slot="dialog"], [aria-modal="true"]')].reverse();
    for (const root of roots) {
      if (!isVisible(root)) continue;
      if (root.querySelector('[data-translate-key^="chat:modal.memories."]')) return root;
      const hasMemoryField = [...root.querySelectorAll('textarea, input[type="text"], [contenteditable="true"]')].some(field => {
        const placeholder = cleanText(field.getAttribute?.("placeholder")).toLowerCase();
        return /add (?:a )?new memory|memory/.test(placeholder);
      });
      const text = cleanText(root.textContent).toLowerCase();
      if (hasMemoryField && /(?:^|\s)memories(?:\s|$)/.test(text)) return root;
    }
    return null;
  }

  function memoryRowFromTrigger(trigger, manager) {
    let node = trigger?.parentElement;

    while (node && node !== manager) {
      const textNode = node.querySelector?.("div[class*='overflow-wrap'] span");
      const triggers = node.querySelectorAll?.("button[data-slot='trigger'][aria-haspopup='true']") || [];

      if (textNode && triggers.length === 1 && triggers[0] === trigger) {
        return {
          row: node,
          trigger,
          textNode,
          rawText: String(textNode.textContent || "").trim(),
          text: cleanText(textNode.textContent)
        };
      }

      node = node.parentElement;
    }

    return null;
  }

  function getLegacyMemoryRows(manager = getManager()) {
    if (!manager) return [];

    const seen = new Set();
    const rows = [];

    for (const trigger of manager.querySelectorAll("button[data-slot='trigger'][aria-haspopup='true']")) {
      const found = memoryRowFromTrigger(trigger, manager);
      if (!found?.text || seen.has(found.row)) continue;
      seen.add(found.row);
      rows.push(found);
    }

    return rows;
  }

  // Read-only compatibility for the redesigned native Memory Manager.  Older
  // versions expose the memory text inside an overflow-wrap span; new cards
  // may place it in a paragraph or a text-testid instead.  Do not reuse these
  // inferred rows for editing, pinning or deleting native memories.
  function nativeMemoryMenuCandidate(button) {
    if (!button?.matches?.("button") || button.closest("[id^='ds-memory-'], .ds-memory-bulk-toolbar")) return false;
    const slot = String(button.getAttribute("data-slot") || "");
    const popup = String(button.getAttribute("aria-haspopup") || "").toLowerCase();
    const testId = String(button.getAttribute("data-testid") || "");
    const name = `${button.getAttribute("aria-label") || ""} ${button.getAttribute("title") || ""}`.trim();
    return (slot === "trigger" && (popup === "true" || popup === "menu")) ||
      (popup === "menu" && /^(?:memory|more|options|actions|menu)/i.test(name)) ||
      /memory.*(?:menu|options|actions|more)/i.test(testId) ||
      /^(?:memory options|memory actions|more options|more actions)$/i.test(name);
  }

  function nativeMemoryText(container) {
    if (!container) return "";
    const candidates = [];
    const selector = '[data-testid*="memory" i], [class*="overflow-wrap"], [class*="break-words"], [class*="whitespace-pre-wrap"], p, blockquote, span';
    for (const el of container.querySelectorAll(selector)) {
      if (el.matches("button, input, textarea, [role='button']") ||
          el.closest("button, [role='button'], [id^='ds-memory-'], .ds-memory-bulk-toolbar") ||
          el.querySelector("button, [role='button'], textarea, input")) continue;
      const value = String(el.textContent || "").trim();
      // Native memories are limited to 250 characters.  Reject combined
      // containers (including the whole modal) and tiny control labels.
      if (value.length < 2 || [...value].length > 250) continue;
      if (/^(?:pinned|unpin|pin|edit|delete|more|options|memory|created|updated|auto-generated|manual|yesterday|today)$/i.test(value)) continue;
      const testId = String(el.getAttribute("data-testid") || "");
      const cls = String(el.className && typeof el.className === "string" ? el.className : "");
      const explicit = /memory.*(?:content|text|body)/i.test(testId);
      const paragraph = el.matches("p, blockquote") || /overflow-wrap|break-words|whitespace-pre-wrap/.test(cls);
      // A label wrapping several child elements is not a memory-text element.
      if (!explicit && !paragraph && [...el.children].some(child => String(child.textContent || "").trim() === value)) continue;
      candidates.push({ value, score: (explicit ? 1000 : 0) + (paragraph ? 500 : 0) + Math.min(value.length, 250) });
    }
    candidates.sort((a, b) => b.score - a.score);
    return candidates[0]?.value || "";
  }

  // Memory Manager V2: card IDs, controls and their list are native test IDs.
  // Use the whole opaque card ID for selection so identical text is never
  // conflated with a second memory. Never include it in exported JSON/logs.
  function getNewMemoryCardRows(manager = getManager()) {
    const list = manager?.querySelector('[data-testid="MemoryManagerV2-List"]');
    if (!list) return [];
    const results = [];
    const candidates = list.querySelectorAll('[data-testid^="MemoryManagerCard-"][role="group"]');
    for (const card of [...candidates].slice(0, 10000)) {
      const id = card.getAttribute?.('data-testid') || '';
      if (!id.startsWith('MemoryManagerCard-')) continue;
      // Only read from a native, uniquely identified V2 card. SpicyChat has
      // shipped variants without the original p.break-words class or action
      // buttons. Those are still real memory rows, not failed native saves.
      // A native edit card may only contain a character counter. Never
      // mistake that counter for a saved memory. Existing automatic memories
      // can exceed the new editor's 250-character input limit.
      if (card.querySelector('textarea, [contenteditable="true"]')) continue;
      const textNode = card.querySelector('[data-testid^="MemoryManagerCard-Text"], [data-testid^="MemoryManagerCard-Content"], [data-testid^="MemoryManagerCard-Body"]') ||
        card.querySelector('p.text-paragraph-sm.break-words') ||
        [...card.querySelectorAll('p, blockquote')].find(node =>
          !node.closest('button, [role="button"], [data-testid^="MemoryManagerCard-Actions"]') &&
          cleanText(node.textContent).length >= 2 && [...cleanText(node.textContent)].length <= 250);
      const rawText = String(textNode?.textContent || nativeMemoryText(card) || '').trim();
      if (!rawText) continue;
      const pinButton = card.querySelector('button[data-testid^="MemoryManagerCard-Pin-"]');
      const editButton = card.querySelector('button[data-testid^="MemoryManagerCard-Edit-"]');
      const deleteButton = card.querySelector('button[data-testid^="MemoryManagerCard-Delete-"]');
      results.push({ row: card, trigger: null, textNode, rawText,
        text: cleanText(rawText), nativeCard: true, nativeId: id,
        pinButton, editButton, deleteButton });
    }
    return results;
  }

  // The rollout is per account/chat, not tied to the QoL version. Never
  // classify an unrecognized/partially mounted editor as Legacy by default.
  function detectMemoryManagerVersion(manager = getManager()) {
    if (!manager) return "unknown";
    if (manager.querySelector('[data-testid="MemoryManagerV2-List"], [data-testid="MemoryManagerV2-Toolbar"], [data-testid="MemoryManagerV2-AddButton"]')) return "v2";
    if (manager.querySelector('[data-testid="ModalConversationMemories-LoadMoreButton"], [data-translate-key="chat:modal.memories.dropdown.addNew"]')) return "legacy";
    if (getLegacyMemoryRows(manager).length) return "legacy";
    return "unknown";
  }

  // Native V2 selection changes each card from role=group to role=checkbox.
  // Do not run QoL selection/destructive actions over that separate mode.
  function nativeMemorySelectionActive(manager = getManager()) {
    return !!manager?.querySelector('[data-testid="MemoryManagerV2-SelectBar"], [data-testid="MemoryManagerV2-SelectCancel"], [data-testid="MemoryManagerV2-DeleteSelected"], [data-testid^="MemoryManagerCard-Checkbox-"]');
  }

  function nativeMemoryEditActive(manager = getManager()) {
    return !!manager?.querySelector('[data-testid^="MemoryManagerCard-"][role="group"] textarea, [data-testid^="MemoryManagerCard-"][role="group"] [contenteditable="true"]');
  }

  function getMemoryManagerCompatibility() {
    const manager = getManager();
    const version = detectMemoryManagerVersion(manager);
    return {
      version,
      open: !!manager,
      // The count is deliberately metadata only; not a memory-text export.
      visibleRows: manager && version === "v2" ? getNewMemoryCardRows(manager).length
        : manager && version === "legacy" ? getLegacyMemoryRows(manager).length : 0,
      canImport: !!manager && version !== "unknown" && !nativeMemorySelectionActive(manager) && !nativeMemoryEditActive(manager) && (version !== "v2" || !!manager.querySelector('[data-testid="MemoryManagerV2-List"]'))
    };
  }
  DS.getMemoryManagerCompatibility = getMemoryManagerCompatibility;

  function rememberObservedMemoryManager(manager) {
    const version = detectMemoryManagerVersion(manager);
    if (version === "unknown") return;
    const now = Date.now();
    // Called on DOM refreshes too: never write for every React card mutation.
    if (lastMemoryUiObservation === version && now - lastMemoryUiObservationAt < 15 * 60 * 1000) return;
    lastMemoryUiObservation = version;
    lastMemoryUiObservationAt = now;
    try {
      chrome.storage.local.set({ [MEMORY_MANAGER_UI_OBSERVATION_KEY]: { schema: 1, version, observedAt: now } });
    } catch {}
  }

  function getMemoryRows(manager = getManager()) {
    if (!manager) return [];
    const version = detectMemoryManagerVersion(manager);
    if (version === "v2") return getNewMemoryCardRows(manager);
    if (version === "legacy") return getLegacyMemoryRows(manager);
    return [];
  }

  function memoryKey(item) {
    return item?.nativeCard ? String(item.nativeId || '') : String(item?.text || '');
  }

  function findMemoryRowByKey(key, manager = getManager()) {
    return getMemoryRows(manager).find(item => memoryKey(item) === key) || null;
  }

  function selectedMemoryRows(manager = getManager()) {
    return getMemoryRows(manager).filter(item => selectedMemories.has(memoryKey(item)));
  }

  function usesNativeMemoryCards(manager = getManager()) {
    return detectMemoryManagerVersion(manager) === "v2";
  }

  function nativeCardPinnedState(item) {
    if (!item?.nativeCard) return null;
    const button = item.row.querySelector('button[data-testid^="MemoryManagerCard-Pin-"]');
    const label = cleanText(button?.getAttribute('aria-label')).toLowerCase();
    if (label === 'unpin memory') return true;
    if (label === 'pin memory') return false;
    return null;
  }

  function getExportMemoryRows(manager = getManager()) {
    if (!manager) return [];
    const standard = getMemoryRows(manager);
    if (standard.length || usesNativeMemoryCards(manager)) return standard;
    const results = [];
    const seen = new Set();
    const controls = manager.querySelectorAll('button[aria-haspopup], button[aria-label], button[title], button[data-testid]');
    for (const button of [...controls].slice(0, 700)) {
      if (!nativeMemoryMenuCandidate(button)) continue;
      let parent = button.parentElement;
      for (let depth = 0; parent && parent !== manager && depth < 7; depth++, parent = parent.parentElement) {
        if (parent.querySelector('#ds-memory-bulk-toolbar')) break;
        const menus = [...parent.querySelectorAll("button")].filter(nativeMemoryMenuCandidate);
        if (menus.length !== 1 || menus[0] !== button) break;
        const rawText = nativeMemoryText(parent);
        if (!rawText) continue;
        if (!seen.has(parent) && ![...seen].some(row => row.contains(parent) || parent.contains(row))) {
          seen.add(parent);
          results.push({ row: parent, trigger: button, textNode: null, rawText, text: cleanText(rawText), nativeReadOnly: true });
        }
        break;
      }
    }
    // Some newer cards identify themselves without an action-menu button.
    // Only read explicitly named memory cards; never infer a memory from the
    // modal's whole text or arbitrary user-visible strings.
    if (!results.length) {
      const cards = manager.querySelectorAll('[data-testid]');
      for (const card of [...cards].slice(0, 1000)) {
        if (card.closest("[id^='ds-memory-'], .ds-memory-bulk-toolbar")) continue;
        const id = card.getAttribute("data-testid") || "";
        const isMemoryCardId = value => /memor(?:y|ies).*(?:row|card|item)(?:$|[-_])|memor(?:y|ies)[-_]?entry(?:$|[-_])/i.test(value);
        if (!isMemoryCardId(id)) continue;
        if ([...card.querySelectorAll('[data-testid]')].some(child => isMemoryCardId(child.getAttribute("data-testid") || ""))) continue;
        const rawText = nativeMemoryText(card);
        if (!rawText) continue;
        results.push({ row: card, trigger: null, textNode: null, rawText, text: cleanText(rawText), nativeReadOnly: true });
      }
    }
    return results;
  }

  // Structural-only report for still-unrecognized layouts.  Never include
  // textContent, innerHTML, inputs, chat identifiers, URLs or memory contents.
  function sanitizedMemoryUiReport(manager = getManager()) {
    const describe = node => ({
      tag: node.tagName.toLowerCase(),
      slot: /^[a-z-]{1,40}$/i.test(node.getAttribute("data-slot") || "") ? node.getAttribute("data-slot") : "",
      testid: (() => {
        const value = String(node.getAttribute("data-testid") || "");
        if (!/^[a-z0-9_-]{1,80}$/i.test(value)) return "";
        if (/^MemoryManagerCard-/i.test(value)) {
          const match = /^MemoryManagerCard-(Pin|Edit|Delete)-/i.exec(value);
          return match ? `MemoryManagerCard-${match[1]}-[id]` : "MemoryManagerCard-[id]";
        }
        return value.replace(/[0-9a-f]{8}-[0-9a-f-]{27,}/gi, "[id]");
      })(),
      classes: String(typeof node.className === "string" ? node.className : "").split(/\s+/).filter(value => /^[a-z0-9_:-]{1,65}$/i.test(value)).slice(0, 5)
    });
    const nodes = manager ? [...manager.querySelectorAll("[data-testid], button[aria-haspopup], button[data-slot], p")].slice(0, 120) : [];
    return JSON.stringify({
      format: "spicychat-qol-memory-layout-report", version: 1,
      knownNativeRows: getMemoryRows(manager).length,
      readOnlyRows: getExportMemoryRows(manager).length,
      memoryMenuCandidates: nodes.filter(nativeMemoryMenuCandidate).length,
      elements: nodes.map(describe)
    }, null, 2);
  }

  function updateToolbar(manager = getManager()) {
    const toolbar = manager?.querySelector("#ds-memory-bulk-toolbar");
    if (!toolbar) return;

    applyMemoryToolsCollapse(toolbar);
    const rows = getMemoryRows(manager);
    const reportButton = toolbar.querySelector(".ds-memory-layout-report");
    // A missing row match must never hide the report needed to diagnose it.
    // This report contains only structural selectors, never Memory text.
    if (reportButton) { reportButton.hidden = false; reportButton.title = "Copy a privacy-safe report of the Memory window layout"; }
    const available = new Set(rows.map(memoryKey));
    selectedMemories = new Set([...selectedMemories].filter(key => available.has(key)));

    for (const item of rows) {
      const selected = selectedMemories.has(memoryKey(item));
      const box = item.row.querySelector("input.ds-memory-select-box");
      if (box && box.checked !== selected) box.checked = selected;
      if (item.row.classList.contains("ds-memory-selected") !== selected)
        item.row.classList.toggle("ds-memory-selected", selected);
    }

    const count = selectedMemories.size;
    const countEl = toolbar.querySelector(".ds-memory-selected-count");
    const deleteButton = toolbar.querySelector(".ds-memory-delete-selected");
    const archiveButton = toolbar.querySelector(".ds-memory-vault-archive");
    if (archiveButton) archiveButton.disabled = vaultBusy || deleting || importingMemories || !selectedMemories.size;
    const pinButton = toolbar.querySelector(".ds-memory-pin-selected");
    const busy = deleting || checkingPins || pinningSelected || loadingMoreMemories || scanningPinnedOrder || applyingPinnedOrder || importingMemories;

    const managerVersion = detectMemoryManagerVersion(manager);
    const nativeV2 = managerVersion === "v2";
    const versionLabel = toolbar.querySelector(".ds-memory-manager-version");
    if (versionLabel) {
      const label = `Memory UI: ${nativeV2 ? "New V2" : managerVersion === "legacy" ? "Legacy" : "Unknown"}`;
      if (versionLabel.textContent !== label) versionLabel.textContent = label;
      versionLabel.title = managerVersion === "unknown"
        ? "QoL cannot identify this memory interface yet. Import and destructive actions are unavailable to avoid using the wrong layout."
        : "Detected from SpicyChat's visible native memory controls, not from the QoL version.";
    }
    if (countEl) {
      const label = nativeV2 ? `${count} selected · ${rows.length} shown (SpicyChat Memories)` : `${count} selected`;
      if (countEl.textContent !== label) countEl.textContent = label;
    }
    if (deleteButton) {
      const label = count ? `Delete selected (${count})` : "Delete selected";
      if (deleteButton.textContent !== label) deleteButton.textContent = label;
      deleteButton.disabled = busy || count === 0;
    }
    if (pinButton) {
      const label = count ? `Pin selected (${count})` : "Pin selected";
      if (pinButton.textContent !== label) pinButton.textContent = label;
      pinButton.disabled = busy || count === 0;
    }

    const keepButton = toolbar.querySelector(".ds-memory-keep-selected");
    if (keepButton) {
      keepButton.textContent = count ? `Keep selected (${count})` : "Keep selected";
      keepButton.disabled = busy || count === 0 || !DS.state?.settings?.enableContextKeeper;
      keepButton.hidden = !DS.state?.settings?.enableContextKeeper;
    }

    const loadAllButton = toolbar.querySelector(".ds-memory-load-all");
    if (loadAllButton) {
      loadAllButton.textContent = loadingMoreMemories ? "Loading memories…" : "Load all memories";
      loadAllButton.disabled = busy || !findLoadMoreMemoriesButton(manager);
    }

    const exportSelectedButton = toolbar.querySelector(".ds-memory-export-selected");
    if (exportSelectedButton) exportSelectedButton.disabled = busy || count === 0;

    for (const button of toolbar.querySelectorAll("button")) {
      if (!button.classList.contains("ds-memory-delete-selected") &&
          !button.classList.contains("ds-memory-pin-selected") &&
          !button.classList.contains("ds-memory-keep-selected") &&
          !button.classList.contains("ds-memory-load-all") &&
          !button.classList.contains("ds-memory-export-selected") &&
          !button.classList.contains("ds-memory-layout-report") &&
          !button.classList.contains("ds-memory-tools-toggle")) {
        button.disabled = busy;
      }
    }
    for (const selector of ['.ds-memory-select-all', '.ds-memory-select-unpinned', '.ds-memory-invert', '.ds-memory-clear']) {
      const action = toolbar.querySelector(selector);
      if (action) action.disabled = busy;
    }
    // V2 can reorder automatically managed memories on its own; re-pinning
    // does not establish a stable user-defined order, so disable the legacy
    // re-pin algorithm instead of silently changing native memory priorities.
    const consolidate = toolbar.querySelector('.ds-memory-consolidate');
    const draftUnavailable = !nativeV2 || !manager.querySelector('[data-testid="MemoryManagerV2-List"]') || nativeMemoryEditActive(manager);
    if (consolidate) consolidate.disabled = busy || count < 2 || draftUnavailable;
    const messageDrafts = toolbar.querySelector('.ds-memory-message-drafts');
    if (messageDrafts) messageDrafts.disabled = busy || draftUnavailable || !DS.isSingleChatPage?.();
    const reorder = toolbar.querySelector('.ds-memory-reorder-pinned');
    if (reorder) {
      reorder.disabled = busy || nativeV2;
      reorder.title = nativeV2 ? 'Pinned ordering is managed by SpicyChat in the new Memory Manager.' : '';
    }
    const help = toolbar.querySelector('.ds-memory-native-lifecycle');
    if (help) help.hidden = !nativeV2;
    const exportAllButton = toolbar.querySelector('.ds-memory-export-all');
    if (exportAllButton) {
      exportAllButton.textContent = nativeV2 ? 'Export shown' : 'Export all';
      exportAllButton.title = nativeV2 ? 'Exports native memory cards currently shown. Clear SpicyChat filters first to include every memory.' : '';
    }
    // Unknown layouts must not accidentally run the legacy mutation flow.
    if (managerVersion === "unknown" || (nativeV2 && !manager.querySelector('[data-testid="MemoryManagerV2-List"]'))) {
      for (const selector of [".ds-memory-pin-selected", ".ds-memory-delete-selected", ".ds-memory-import-json", ".ds-memory-packs", ".ds-memory-vault-archive", ".ds-memory-reorder-pinned"]) {
        const action = toolbar.querySelector(selector);
        if (action) { action.disabled = true; action.title = "Memory Manager layout not recognized or still loading; no changes were made."; }
      }
    }
  }

  function decorateMemoryRow(item) {
    const { row, trigger, text } = item;
    const key = memoryKey(item);
    if (!row || !text || !key || (!trigger && !item.nativeCard)) return;

    row.classList.add("ds-memory-row");
    // Do not write native memory content into a DOM data attribute.
    if (!item.nativeCard) row.dataset.dsMemoryText = text;

    let checkbox = row.querySelector("input.ds-memory-select-box");
    if (!checkbox) {
      const controlsRow = item.nativeCard ? row : trigger.parentElement?.parentElement;
      if (!controlsRow) return;

      const label = document.createElement("label");
      label.className = "ds-memory-select-control";
      label.title = "Select this memory";

      checkbox = document.createElement("input");
      checkbox.type = "checkbox";
      checkbox.className = "ds-memory-select-box";
      checkbox.setAttribute("aria-label", "Select memory");

      checkbox.addEventListener("click", event => event.stopPropagation(), true);
      label.addEventListener("click", event => event.stopPropagation(), true);

      checkbox.addEventListener("change", () => {
        if (checkbox.checked) selectedMemories.add(key);
        else selectedMemories.delete(key);
        updateToolbar();
      });

      label.appendChild(checkbox);
      controlsRow.insertBefore(label, controlsRow.firstChild);
    }

    checkbox.checked = selectedMemories.has(key);
    row.classList.toggle("ds-memory-selected", selectedMemories.has(key));
  }

  function setStatus(message, tone = "") {
    const status = getManager()?.querySelector(".ds-memory-bulk-status");
    if (status) {
      status.textContent = message || "";
      status.dataset.tone = tone;
    }
    if (importingMemories) setImportPreviewStatus(message, tone);
  }

  function waitFor(predicate, timeoutMs = 1600, intervalMs = 50) {
    return new Promise(resolve => {
      const started = Date.now();

      const check = () => {
        let value = null;
        try {
          value = predicate();
        } catch {}

        if (value) {
          resolve(value);
          return;
        }

        if (Date.now() - started >= timeoutMs) {
          resolve(null);
          return;
        }

        setTimeout(check, intervalMs);
      };

      check();
    });
  }

  function getVisibleMemoryActionMenus() {
    const selectors = [
      '[aria-label="memory options"]',
      '[role="menu"]'
    ];

    const menus = [];
    const seen = new Set();

    for (const selector of selectors) {
      for (const menu of document.querySelectorAll(selector)) {
        if (seen.has(menu) || !isVisible(menu)) continue;
        seen.add(menu);

        const text = DS.normalize?.(cleanText(menu.textContent)) || cleanText(menu.textContent).toLowerCase();
        if (text.includes("delete memory") || text.includes("edit memory") || text.includes("pin memory")) {
          menus.push(menu);
        }
      }
    }

    return menus;
  }

  function findVisibleDeleteMenuItem(menu = null) {
    const root = menu || document;
    const translated = [
      ...root.querySelectorAll?.('[data-translate-key="chat:modal.memories.dropdown.delete"]') || []
    ];

    for (const candidate of translated) {
      const item = candidate.closest?.("[role='menuitem']") || candidate;
      if (isVisible(item)) return item;
    }

    for (const candidate of root.querySelectorAll?.("[role='menuitem']") || []) {
      if (!isVisible(candidate)) continue;
      const text = DS.normalize?.(cleanText(candidate.textContent)) || cleanText(candidate.textContent).toLowerCase();
      if (text === "delete memory" || text.includes("delete memory")) return candidate;
    }

    return null;
  }

  async function openMemoryActionMenu(trigger) {
    if (!trigger) return null;

    try {
      trigger.scrollIntoView({ block: "nearest", inline: "nearest" });
    } catch {}

    try { trigger.focus({ preventScroll: true }); } catch {}

    // These dropdowns use React Aria's press handling. A synthetic full
    // pointer/mouse sequence can toggle the trigger twice on some builds,
    // so start with one native DOM click instead of DS.realClick().
    try { trigger.click(); } catch {}

    let menu = await waitFor(() => {
      const menus = getVisibleMemoryActionMenus();
      return menus.length ? menus[menus.length - 1] : null;
    }, 1200, 40);

    if (menu) return menu;

    // If SpicyChat ignored the first click, retry only when the trigger
    // still reports itself as closed.
    if (trigger.getAttribute("aria-expanded") !== "true") {
      try {
        trigger.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true, button: 0 }));
        trigger.dispatchEvent(new MouseEvent("mouseup", { bubbles: true, cancelable: true, button: 0 }));
        trigger.click();
      } catch {}

      menu = await waitFor(() => {
        const menus = getVisibleMemoryActionMenus();
        return menus.length ? menus[menus.length - 1] : null;
      }, 1200, 40);
    }

    return menu;
  }

  async function closeMemoryActionMenu(trigger, menu) {
    if (!menu) return;

    if (trigger?.getAttribute("aria-expanded") === "true") {
      try { trigger.click(); } catch {}
      const closed = await waitFor(() => !isVisible(menu) ? true : null, 260, 35);
      if (closed) return;
    }

    try {
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", code: "Escape", bubbles: true }));
    } catch {}

    await waitFor(() => !isVisible(menu) ? true : null, 500, 35);
  }

  function pinStateFromMenu(menu) {
    if (!menu) return null;

    const items = [...menu.querySelectorAll?.("[role='menuitem'], button") || []].filter(isVisible);
    for (const item of items) {
      const translateKey = item.querySelector?.("[data-translate-key]")?.getAttribute("data-translate-key") ||
        item.getAttribute?.("data-translate-key") || "";
      const text = DS.normalize?.(cleanText(item.textContent)) || cleanText(item.textContent).toLowerCase();

      if (/memories\.dropdown\.unpin$/i.test(translateKey) || text.includes("unpin memory")) return true;
      if (/memories\.dropdown\.pin$/i.test(translateKey) || text === "pin memory" || text.includes("pin memory")) return false;
    }

    return null;
  }


  function findVisiblePinMenuItem(menu, wantPinned = true) {
    if (!menu) return null;

    const items = [...menu.querySelectorAll?.("[role='menuitem'], button") || []].filter(isVisible);
    for (const item of items) {
      const translated = item.querySelector?.("[data-translate-key]") || item;
      const translateKey = translated?.getAttribute?.("data-translate-key") || "";
      const text = DS.normalize?.(cleanText(item.textContent)) || cleanText(item.textContent).toLowerCase();

      if (wantPinned) {
        if (/memories\.dropdown\.pin$/i.test(translateKey)) return item;
        if (text === "pin memory") return item;
      } else {
        if (/memories\.dropdown\.unpin$/i.test(translateKey)) return item;
        if (text === "unpin memory") return item;
      }
    }

    return null;
  }

  async function getMemoryPinnedState(item) {
    if (!item?.row) return null;
    if (item.nativeCard) return nativeCardPinnedState(item);
    if (!item.trigger) return null;

    // Prefer an explicit pinned indicator if SpicyChat exposes one on the row.
    const pinnedIndicator = item.row.querySelector(
      '[aria-label="Pinned" i], [title="Pinned" i], [data-testid*="pinned" i], svg.lucide-pin:not(.lucide-pin-off)'
    );
    if (pinnedIndicator && !item.trigger.contains(pinnedIndicator)) return true;

    const menu = await openMemoryActionMenu(item.trigger);
    if (!menu) return null;

    const state = pinStateFromMenu(menu);
    await closeMemoryActionMenu(item.trigger, menu);
    return state;
  }

  async function setMemoryPinned(key, wantPinned = true) {
    const item = findMemoryRowByKey(key) || findMemoryRowByText(key);
    if (!item) return { ok: false, reason: "Memory is no longer visible or has duplicate text." };

    if (item.nativeCard) {
      const currentState = nativeCardPinnedState(item);
      if (currentState === wantPinned) return { ok: true, changed: false };
      if (currentState === null) return { ok: false, reason: "SpicyChat did not expose a readable Pin Memory button." };
      const button = item.row.querySelector('button[data-testid^="MemoryManagerCard-Pin-"]');
      if (!button || button.disabled) return { ok: false, reason: "The native Pin Memory control is unavailable." };
      const scrollState = captureMemoryScrollState();
      try { button.click(); } catch { restoreMemoryScrollState(scrollState); return { ok: false, reason: "Pin Memory could not be clicked." }; }
      const confirmed = await waitFor(() => {
        const current = findMemoryRowByKey(item.nativeId);
        return current && nativeCardPinnedState(current) === wantPinned ? true : null;
      }, 4100, 100);
      restoreMemoryScrollState(scrollState);
      return confirmed ? { ok: true, changed: true } :
        { ok: false, reason: "SpicyChat did not confirm the new pin state. Check the memory before retrying." };
    }

    const menu = await openMemoryActionMenu(item.trigger);
    if (!menu) {
      return { ok: false, reason: "The memory three-dot menu did not open." };
    }

    const currentState = pinStateFromMenu(menu);
    if (currentState === wantPinned) {
      await closeMemoryActionMenu(item.trigger, menu);
      return { ok: true, changed: false };
    }

    if (currentState === null) {
      await closeMemoryActionMenu(item.trigger, menu);
      return { ok: false, reason: "SpicyChat's Pin Memory state could not be read." };
    }

    const action = findVisiblePinMenuItem(menu, wantPinned);
    if (!action) {
      await closeMemoryActionMenu(item.trigger, menu);
      return { ok: false, reason: wantPinned ? "Pin Memory was not found." : "Unpin Memory was not found." };
    }

    const scrollState = captureMemoryScrollState();
    try { action.click(); } catch { DS.realClick?.(action); }

    await waitFor(() => !isVisible(menu) ? true : null, 1200, 40);

    // SpicyChat can re-render the memory row a little after the menu closes.
    // Give that native update time to settle instead of treating the first
    // stale menu state as a hard failure.
    const started = Date.now();
    let verified = null;
    let sawRow = false;
    while (Date.now() - started < 3800) {
      await DS.sleep?.(180);
      const current = findMemoryRowByText(text);
      if (!current) continue;
      sawRow = true;
      verified = await getMemoryPinnedState(current);
      // Opening the native three-dot menu can make React scroll the manager to
      // the checked row. Put the user back where they were after every probe,
      // not only after the whole verification loop finishes.
      restoreMemoryScrollState(scrollState);
      if (verified === wantPinned) {
        return { ok: true, changed: true };
      }
      await DS.sleep?.(120);
    }

    restoreMemoryScrollState(scrollState);
    if (!sawRow) return { ok: false, reason: "Memory disappeared while changing its pin state." };
    return {
      ok: false,
      reason: verified === null
        ? "SpicyChat did not expose the new pin state after clicking Pin Memory."
        : "SpicyChat did not apply the requested pin state."
    };
  }

  async function pinSelectedMemories() {
    if (deleting || checkingPins || pinningSelected || !selectedMemories.size) return;

    const targets = [...selectedMemories];
    pinningSelected = true;
    updateToolbar();

    let pinned = 0;
    let alreadyPinned = 0;

    try {
      for (let index = 0; index < targets.length; index++) {
        const key = targets[index];
        setStatus(`Pinning ${index + 1} of ${targets.length}...`);

        const result = await setMemoryPinned(key, true);
        if (!result.ok) {
          setStatus(`Stopped after ${pinned} pinned: ${result.reason}`, "error");
          return;
        }

        if (result.changed) pinned++;
        else alreadyPinned++;

        await DS.sleep?.(90);
      }

      if (pinned && alreadyPinned) {
        setStatus(`Pinned ${pinned}. ${alreadyPinned} ${alreadyPinned === 1 ? "was" : "were"} already pinned.`, "ok");
      } else if (pinned) {
        setStatus(`Pinned ${pinned} selected ${pinned === 1 ? "memory" : "memories"}.`, "ok");
      } else {
        setStatus(`All ${alreadyPinned} selected ${alreadyPinned === 1 ? "memory was" : "memories were"} already pinned.`, "ok");
      }
    } finally {
      pinningSelected = false;
      updateToolbar();
    }
  }

  async function selectOnlyUnpinnedMemories() {
    if (deleting || checkingPins) return;

    const manager = getManager();
    const rows = getMemoryRows(manager);
    if (!manager || !rows.length) return;

    checkingPins = true;
    selectedMemories.clear();
    updateToolbar(manager);

    let unpinned = 0;
    let unknown = 0;

    try {
      for (let index = 0; index < rows.length; index++) {
        const key = memoryKey(rows[index]);
        const current = findMemoryRowByKey(key);
        if (!current) continue;

        setStatus(`Checking pins ${index + 1} of ${rows.length}...`);
        const pinned = await getMemoryPinnedState(current);

        if (pinned === false) {
          selectedMemories.add(key);
          unpinned++;
        } else if (pinned === null) {
          unknown++;
        }

        updateToolbar(manager);
        await DS.sleep?.(55);
      }

      setStatus(
        unknown
          ? `Selected ${unpinned} unpinned. ${unknown} could not be checked.`
          : `Selected ${unpinned} unpinned ${unpinned === 1 ? "memory" : "memories"}.`,
        unknown ? "" : "ok"
      );
    } finally {
      checkingPins = false;
      updateToolbar(manager);
    }
  }

  function findMemoryRowByText(text) {
    const matches = getMemoryRows().filter(item => item.text === text);
    // Text-based lookup is only safe when the text identifies one native card.
    return matches.length === 1 ? matches[0] : null;
  }

  function findDeleteConfirmation(manager) {
    const dialogs = [...document.querySelectorAll("[role='dialog'], [role='alertdialog'], [aria-modal='true'], div.fixed")]
      .filter(dialog => dialog !== manager && !dialog.contains(manager) && isVisible(dialog));

    for (const dialog of dialogs.reverse()) {
      const text = DS.normalize?.(cleanText(dialog.textContent)) || cleanText(dialog.textContent).toLowerCase();
      if (!text.includes("delete") || (!text.includes("memory") && !text.includes("sure"))) continue;

      const buttons = [...dialog.querySelectorAll("button")].filter(isVisible);
      for (const button of buttons) {
        const label = DS.normalize?.(cleanText(button.textContent || button.getAttribute("aria-label"))) ||
          cleanText(button.textContent || button.getAttribute("aria-label")).toLowerCase();

        if (["delete", "delete memory", "yes delete", "yes, delete", "confirm"].includes(label)) {
          return button;
        }
      }
    }

    return null;
  }

  async function deleteOneMemory(key) {
    const manager = getManager();
    const item = findMemoryRowByKey(key) || findMemoryRowByText(key);
    if (!manager || !item) return { ok: false, reason: "Memory is no longer visible or has duplicate text." };

    if (item.nativeCard) {
      const button = item.row.querySelector('button[data-testid^="MemoryManagerCard-Delete-"]');
      if (!button || button.disabled) return { ok: false, reason: "The native Delete Memory button is unavailable." };
      const scrollState = captureMemoryScrollState();
      try { button.click(); } catch { return { ok: false, reason: "Native Delete Memory could not be clicked." }; }
      const confirmation = await waitFor(() => findDeleteConfirmation(manager), 1250, 50);
      if (confirmation) {
        try { confirmation.click(); } catch { return { ok: false, reason: "Could not confirm the native deletion." }; }
      }
      const gone = await waitFor(() => !findMemoryRowByKey(item.nativeId), 4300, 90);
      restoreMemoryScrollState(scrollState);
      return gone ? { ok: true } :
        { ok: false, reason: "SpicyChat did not confirm removal of this memory. No further memories were touched." };
    }

    const menu = await openMemoryActionMenu(item.trigger);
    if (!menu) {
      return {
        ok: false,
        reason: "The memory three-dot menu did not open."
      };
    }

    const deleteItem = findVisibleDeleteMenuItem(menu);
    if (!deleteItem) {
      return {
        ok: false,
        reason: "The three-dot menu opened, but Delete Memory was not found."
      };
    }

    // Use one normal click for the React Aria menu item as well.
    try { deleteItem.click(); } catch { DS.realClick?.(deleteItem); }

    const confirmation = await waitFor(() => findDeleteConfirmation(manager), 900);
    if (confirmation) {
      DS.realClick?.(confirmation);
    }

    const gone = await waitFor(() => !findMemoryRowByText(text), 2600, 80);
    if (!gone) {
      return {
        ok: false,
        reason: confirmation
          ? "SpicyChat did not remove the memory after confirmation."
          : "SpicyChat may be showing a delete confirmation I don't recognize yet."
      };
    }

    return { ok: true };
  }

  // Memory Vault is opt-in. Its local records are persisted and verified
  // before invoking any native SpicyChat deletion action.
  async function readMemoryVault() {
    const value = (await DS.storageGet([MEMORY_VAULT_KEY]))?.[MEMORY_VAULT_KEY];
    if (value == null) return { version: 1, entries: [] };
    if (value.version !== 1 || !Array.isArray(value.entries)) throw new Error("Memory Vault data is not in a recognized format. Export a backup before proceeding.");
    return value;
  }

  async function saveVerifiedMemoryVault(value, entryId) {
    const ok = await DS.storageSet({ [MEMORY_VAULT_KEY]: value });
    if (ok === false) throw new Error("Browser storage rejected the Memory Vault update.");
    const verify = await readMemoryVault();
    const wanted = value.entries.find(row => row.id === entryId);
    const saved = verify.entries.find(row => row.id === entryId);
    if (!wanted || !saved || JSON.stringify(saved) !== JSON.stringify(wanted)) throw new Error("The Memory Vault write did not pass read-back verification. Native memory was not deleted.");
  }

  function vaultChatId() {
    const route = memoryRouteMeta();
    // Current SpicyChat routes may use /chat/{conversationId} without the
    // older /chat/{botId}/{conversationId} pair. The entire route is the
    // persistent per-chat key; guard uncreated greeting-only chats below.
    if (!route.botId || (looksLikeBrandNewChat() && !route.conversationId)) return "";
    return route.conversationId ? `${route.botId}/${route.conversationId}` : route.botId;
  }

  async function archiveSelectedMemories() {
    if (vaultBusy || deleting || importingMemories || !selectedMemories.size) return;
    const chatId = vaultChatId();
    if (!chatId) { setStatus("Open an established conversation before archiving memories; this chat has no stable conversation ID yet.", "error"); return; }
    const manager = getManager();
    if (findLoadMoreMemoriesButton(manager)) await loadAllMemories(manager);
    const rows = getMemoryRows();
    const targets = rows.filter(row => selectedMemories.has(memoryKey(row)));
    const duplicates = targets.some(row => rows.filter(other => other.text === row.text).length !== 1);
    if (duplicates || targets.length !== selectedMemories.size) {
      setStatus("Cannot archive ambiguously identified or unloaded memories. Exact duplicates must be handled manually.", "error"); return;
    }
    if (!window.confirm(`Archive ${targets.length} selected memor${targets.length === 1 ? "y" : "ies"} from SpicyChat?\n\nQoL saves and verifies local copies first, then uses SpicyChat's Delete action. Restore later from Memory Vault. This is a real native deletion, not just hiding the UI.`)) return;
    vaultBusy = true;
    updateToolbar();
    let moved = 0;
    try {
      for (const target of targets) {
        const current = findMemoryRowByKey(memoryKey(target));
        if (!current || getMemoryRows().filter(item => item.text === target.text).length !== 1) throw new Error("Memory changed or became ambiguous during archive.");
        const pinned = await getMemoryPinnedState(current);
        const state = await readMemoryVault();
        const previous = state.entries.find(item => item.chatId === chatId && item.text === target.rawText && item.status !== "restored");
        const id = previous?.id || (typeof crypto?.randomUUID === "function" ? crypto.randomUUID() : `${Date.now()}-${state.entries.length}`);
        const entry = {
          id, chatId, botId: memoryRouteMeta().botId, text: target.rawText || target.text,
          pinned: typeof pinned === "boolean" ? pinned : null,
          status: "saved-pending-delete", storedAt: previous?.storedAt || Date.now(), updatedAt: Date.now()
        };
        const next = { version: 1, entries: [...state.entries.filter(item => item.id !== id), entry] };
        await saveVerifiedMemoryVault(next, id);
        setStatus(`Saved and verified ${moved + 1} of ${targets.length}; requesting SpicyChat removal...`);
        const result = await deleteOneMemory(memoryKey(target));
        if (!result.ok) throw new Error(`Copy is safely stored, but native removal was not confirmed: ${result.reason}`);
        entry.status = "stored";
        entry.updatedAt = Date.now();
        await saveVerifiedMemoryVault(next, id);
        selectedMemories.delete(memoryKey(target));
        moved += 1;
      }
      setStatus(`Archived ${moved} memor${moved === 1 ? "y" : "ies"} to the local Vault.`, "ok");
    } catch (error) {
      setStatus(`Stopped after ${moved} archived: ${error?.message || error}. Check Vault before retrying.`, "error");
    } finally {
      vaultBusy = false; updateToolbar();
      refreshMemoryVaultPanel().catch(() => {});
    }
  }

  async function restoreVaultMemory(entryId) {
    if (vaultBusy || importingMemories || deleting) return;
    const chatId = vaultChatId();
    if (!chatId) return;
    vaultBusy = true;
    try {
      let state = await readMemoryVault();
      const entry = state.entries.find(item => item.id === entryId && item.chatId === chatId);
      if (!entry || entry.status === "restored") throw new Error("This record is not stored for this conversation.");
      const pending = entry.status === "saved-pending-delete";
      if (!window.confirm(pending
        ? "SpicyChat did not confirm the earlier removal. QoL will check whether this memory is still active before attempting to restore it. The local copy will be kept. Continue?"
        : "Restore this memory to SpicyChat? The local Vault copy will be retained.")) return;
      const manager = getManager();
      if (findLoadMoreMemoriesButton(manager)) await loadAllMemories(manager);
      const existing = countMemoryRowsByText(entry.text);
      if (existing > 1) throw new Error("More than one identical native memory already exists; cannot verify restoration.");
      if (!existing) {
        const result = await createNativeMemory(entry.text);
        if (!result.ok) throw new Error(result.reason);
      }
      if (countMemoryRowsByText(entry.text) !== 1) throw new Error("SpicyChat did not confirm exactly one restored memory. Local copy was retained.");
      if (entry.pinned === true) {
        const pin = await setMemoryPinned(cleanText(entry.text), true);
        if (!pin.ok) setStatus(`Memory restored, but pin status couldn't be confirmed: ${pin.reason}`, "error");
      }
      state = await readMemoryVault();
      const current = state.entries.find(item => item.id === entryId);
      if (!current) throw new Error("Vault entry changed during restoration; native memory exists but local status needs review.");
      current.status = "restored"; current.restoredAt = Date.now(); current.updatedAt = Date.now();
      await saveVerifiedMemoryVault(state, entryId);
      setStatus("Memory restored to SpicyChat. The local recovery copy was retained.", "ok");
    } catch (error) { setStatus(`Restore stopped: ${error?.message || error}`, "error"); }
    finally { vaultBusy = false; refreshMemoryVaultPanel().catch(() => {}); updateToolbar(); }
  }

  async function refreshMemoryVaultPanel() {
    const panel = getManager()?.querySelector("#ds-memory-vault-panel");
    if (!panel || !DS.state.settings?.enableMemoryVault) return;
    const chatId = vaultChatId();
    panel.replaceChildren();
    const heading = document.createElement("strong"); heading.textContent = "Stored memories (local Vault)";
    panel.append(heading);
    if (!chatId) { const note = document.createElement("small"); note.textContent = "Archive requires an established conversation ID."; panel.append(note); return; }
    const state = await readMemoryVault();
    const items = state.entries.filter(item => item.chatId === chatId && item.status !== "restored");
    if (!items.length) { const note = document.createElement("small"); note.textContent = "No archived memories for this conversation."; panel.append(note); }
    for (const item of items) {
      const row = document.createElement("div"); row.className = "ds-memory-vault-row";
      const label = document.createElement("span"); label.textContent = item.text;
      if (item.status === "saved-pending-delete") {
        label.title = "Native removal wasn't confirmed. QoL kept this copy for safety.";
        const warning = document.createElement("small");
        warning.textContent = "Removal not confirmed — check before restoring";
        label.append(document.createElement("br"), warning);
      } else label.title = item.text;
      const button = document.createElement("button"); button.type = "button";
      button.textContent = item.status === "saved-pending-delete" ? "Check / Restore" : "Restore";
      button.disabled = vaultBusy;
      button.addEventListener("click", () => restoreVaultMemory(item.id));
      row.append(label, button); panel.append(row);
    }
    const exportButton = document.createElement("button"); exportButton.type = "button";
    exportButton.textContent = "Export Vault JSON";
    exportButton.addEventListener("click", async () => {
      const records = (await readMemoryVault()).entries.filter(item => item.chatId === chatId);
      saveJsonFile({ format: "spicychat-qol-memory-vault", version: 1, chatId, entries: records }, `spicychat-memory-vault-${Date.now()}.json`);
    });
    panel.append(exportButton);
  }

  async function deleteSelectedMemories() {
    if (deleting || !selectedMemories.size) return;

    const targets = [...selectedMemories];
    const confirmed = window.confirm(
      `Delete ${targets.length} selected ${targets.length === 1 ? "memory" : "memories"}?\n\n` +
      "QoL will use SpicyChat's own Delete Memory action one at a time. This cannot be undone."
    );

    if (!confirmed) return;

    deleting = true;
    updateToolbar();

    let deleted = 0;

    for (const key of targets) {
      setStatus(`Deleting ${deleted + 1} of ${targets.length}...`);
      const result = await deleteOneMemory(key);

      if (!result.ok) {
        setStatus(`Stopped after ${deleted} deleted: ${result.reason}`, "error");
        deleting = false;
        updateToolbar();
        return;
      }

      deleted++;
      selectedMemories.delete(key);
      await DS.sleep?.(180);
    }

    deleting = false;
    setStatus(`Deleted ${deleted} ${deleted === 1 ? "memory" : "memories"}.`, "ok");
    updateToolbar();
  }


  function findLoadMoreMemoriesButton(manager = getManager()) {
    if (!manager) return null;
    return [...manager.querySelectorAll("button")].find(button => {
      if (button.disabled || button.closest("#ds-memory-bulk-toolbar")) return false;
      const translated = button.querySelector("[data-translate-key='chat:modal.memories.cta.loadMore']");
      const text = cleanText(button.textContent).toLowerCase();
      return !!translated || text === "load more memories" || text.includes("load more memories");
    }) || null;
  }

  async function waitForMemoryLoadProgress(manager, beforeCount, oldButton) {
    for (let i = 0; i < 35; i++) {
      await DS.sleep?.(100);
      const currentManager = getManager() || manager;
      const count = getExportMemoryRows(currentManager).length;
      if (count > beforeCount) return true;
      const next = findLoadMoreMemoriesButton(currentManager);
      if (!next) return true;
      if (next !== oldButton && !next.disabled) return true;
    }
    return false;
  }

  async function loadAllMemories(manager = getManager(), stillCurrent = () => true) {
    if (!manager || loadingMoreMemories) return 0;
    loadingMoreMemories = true;
    updateToolbar(manager);
    let batches = 0;
    let activeManager = manager;
    try {
      for (let i = 0; i < 100; i++) {
        if (!stillCurrent()) break;
        activeManager = getManager() || activeManager;
        const button = findLoadMoreMemoriesButton(activeManager);
        if (!button) break;
        const before = getExportMemoryRows(activeManager).length;
        setStatus(`Loading more memories… ${before || "unrecognized"} shown`);
        try { button.click(); } catch { DS.realClick?.(button); }
        batches++;
        const progressed = await waitForMemoryLoadProgress(activeManager, before, button);
        if (!stillCurrent()) break;
        activeManager = getManager() || activeManager;
        for (const item of getMemoryRows(activeManager)) decorateMemoryRow(item);
        updateToolbar(activeManager);
        if (!progressed) break;
      }
      activeManager = getManager() || activeManager;
      const total = getExportMemoryRows(activeManager).length;
      setStatus(total
        ? (batches ? `Loaded all available memories (${total} shown).` : `${total} memories shown.`)
        : "SpicyChat loaded the list, but QoL cannot recognize the memory rows. Use Copy layout report.", total ? "ok" : "error");
      return batches;
    } finally {
      loadingMoreMemories = false;
      updateToolbar(getManager() || activeManager);
    }
  }

  function captureMemoryScrollState(manager = getManager()) {
    const positions = [];
    const seen = new Set();
    let node = manager;
    for (let depth = 0; node && node !== document.documentElement && depth < 8; depth += 1, node = node.parentElement) {
      if (!(node instanceof HTMLElement) || seen.has(node)) continue;
      seen.add(node);
      if (node.scrollHeight > node.clientHeight + 2 || node.scrollWidth > node.clientWidth + 2) {
        positions.push({ node, top: node.scrollTop, left: node.scrollLeft });
      }
    }
    return {
      positions,
      windowX: window.scrollX,
      windowY: window.scrollY
    };
  }

  function restoreMemoryScrollState(state) {
    if (!state) return;
    for (const item of state.positions || []) {
      if (!item.node?.isConnected) continue;
      item.node.scrollTop = item.top;
      item.node.scrollLeft = item.left;
    }
    try {
      if (window.scrollX !== state.windowX || window.scrollY !== state.windowY) {
        window.scrollTo(state.windowX, state.windowY);
      }
    } catch {}
  }

  async function waitForVisibleMemoryOrder(target, timeoutMs = 3600) {
    const wanted = [...target];
    const started = Date.now();
    let last = [];
    while (Date.now() - started < timeoutMs) {
      last = visibleMemoryOrder(wanted);
      if (last.length === wanted.length && last.every((text, index) => text === wanted[index])) return last;
      await DS.sleep?.(180);
    }
    return last;
  }

  function visibleMemoryOrder(texts) {
    const wanted = new Set(texts || []);
    return getMemoryRows().map(item => item.text).filter(text => wanted.has(text));
  }

  function renderPinnedOrderEditor(manager = getManager()) {
    const panel = manager?.querySelector(".ds-memory-pinned-order");
    if (!panel) return;

    const previousListScroll = panel.querySelector(".ds-memory-pinned-order-list")?.scrollTop || 0;
    const scrollState = captureMemoryScrollState(manager);
    panel.replaceChildren();
    panel.hidden = false;

    const heading = document.createElement("div");
    heading.className = "ds-memory-pinned-order-head";
    heading.textContent = "Pinned memory order";
    panel.appendChild(heading);

    const note = document.createElement("div");
    note.className = "ds-memory-pinned-order-note";
    note.textContent = "Drag memories into place or use the arrows, then Apply order. QoL uses SpicyChat's own Unpin/Pin actions so the change is saved by SpicyChat rather than being display-only.";
    panel.appendChild(note);

    if (!pinnedOrderDraft.length) {
      const empty = document.createElement("div");
      empty.className = "ds-memory-pinned-order-note";
      empty.textContent = "No pinned memories were found.";
      panel.appendChild(empty);
    } else {
      const list = document.createElement("div");
      list.className = "ds-memory-pinned-order-list";

      let draggingIndex = -1;
      pinnedOrderDraft.forEach((text, index) => {
        const row = document.createElement("div");
        row.className = "ds-memory-pinned-order-row";
        row.draggable = !applyingPinnedOrder;
        row.dataset.dsPinnedOrderIndex = String(index);

        const drag = document.createElement("span");
        drag.className = "ds-memory-pinned-order-drag";
        drag.textContent = "⋮⋮";
        drag.title = "Drag to reorder";
        drag.setAttribute("aria-hidden", "true");

        const label = document.createElement("span");
        label.className = "ds-memory-pinned-order-label";
        label.textContent = text;
        label.title = text;

        row.addEventListener("dragstart", event => {
          if (applyingPinnedOrder) {
            event.preventDefault();
            return;
          }
          draggingIndex = index;
          row.classList.add("is-dragging");
          try {
            event.dataTransfer.effectAllowed = "move";
            event.dataTransfer.setData("text/plain", String(index));
          } catch {}
        });
        row.addEventListener("dragover", event => {
          if (draggingIndex < 0 || applyingPinnedOrder) return;
          event.preventDefault();
          row.classList.add("is-drag-over");
          try { event.dataTransfer.dropEffect = "move"; } catch {}
        });
        row.addEventListener("dragleave", () => row.classList.remove("is-drag-over"));
        row.addEventListener("drop", event => {
          event.preventDefault();
          row.classList.remove("is-drag-over");
          let from = draggingIndex;
          try {
            const transferred = Number(event.dataTransfer.getData("text/plain"));
            if (Number.isInteger(transferred)) from = transferred;
          } catch {}
          const to = index;
          draggingIndex = -1;
          if (!Number.isInteger(from) || from < 0 || from >= pinnedOrderDraft.length || from === to) return;
          const [moved] = pinnedOrderDraft.splice(from, 1);
          pinnedOrderDraft.splice(to, 0, moved);
          renderPinnedOrderEditor(manager);
        });
        row.addEventListener("dragend", () => {
          draggingIndex = -1;
          list.querySelectorAll(".is-dragging,.is-drag-over").forEach(node => node.classList.remove("is-dragging", "is-drag-over"));
        });

        const controls = document.createElement("span");
        controls.className = "ds-memory-pinned-order-buttons";

        const up = document.createElement("button");
        up.type = "button";
        up.textContent = "↑";
        up.title = "Move up";
        up.disabled = index === 0 || applyingPinnedOrder;
        up.addEventListener("click", () => {
          [pinnedOrderDraft[index - 1], pinnedOrderDraft[index]] = [pinnedOrderDraft[index], pinnedOrderDraft[index - 1]];
          renderPinnedOrderEditor(manager);
        });

        const down = document.createElement("button");
        down.type = "button";
        down.textContent = "↓";
        down.title = "Move down";
        down.disabled = index === pinnedOrderDraft.length - 1 || applyingPinnedOrder;
        down.addEventListener("click", () => {
          [pinnedOrderDraft[index], pinnedOrderDraft[index + 1]] = [pinnedOrderDraft[index + 1], pinnedOrderDraft[index]];
          renderPinnedOrderEditor(manager);
        });

        controls.append(up, down);
        row.append(drag, label, controls);
        list.appendChild(row);
      });
      panel.appendChild(list);
    }

    const actions = document.createElement("div");
    actions.className = "ds-memory-pinned-order-actions";

    const refresh = document.createElement("button");
    refresh.type = "button";
    refresh.textContent = "Rescan pinned";
    refresh.disabled = scanningPinnedOrder || applyingPinnedOrder;
    refresh.addEventListener("click", () => scanPinnedOrder(manager).catch(error => {
      scanningPinnedOrder = false;
      setStatus(`Pinned-memory scan failed: ${error?.message || error}`, "error");
      updateToolbar(manager);
    }));

    const apply = document.createElement("button");
    apply.type = "button";
    apply.textContent = applyingPinnedOrder ? "Applying…" : "Apply order";
    apply.disabled = pinnedOrderDraft.length < 2 || scanningPinnedOrder || applyingPinnedOrder;
    apply.addEventListener("click", () => applyPinnedOrder(manager).catch(error => {
      applyingPinnedOrder = false;
      setStatus(`Pinned-memory reorder failed: ${error?.message || error}`, "error");
      updateToolbar(manager);
      renderPinnedOrderEditor(manager);
    }));

    const close = document.createElement("button");
    close.type = "button";
    close.textContent = "Close";
    close.disabled = applyingPinnedOrder;
    close.addEventListener("click", () => {
      panel.hidden = true;
      panel.replaceChildren();
      pinnedOrderDraft = [];
      setStatus("");
    });

    actions.append(refresh, apply, close);
    panel.appendChild(actions);

    const nextList = panel.querySelector(".ds-memory-pinned-order-list");
    if (nextList) nextList.scrollTop = previousListScroll;
    restoreMemoryScrollState(scrollState);
  }

  async function scanPinnedOrder(manager = getManager()) {
    if (!manager || scanningPinnedOrder || applyingPinnedOrder) return;
    scanningPinnedOrder = true;
    pinnedOrderDraft = [];
    updateToolbar(manager);
    setStatus("Finding pinned memories…");

    try {
      if (findLoadMoreMemoriesButton(manager)) await loadAllMemories(manager);
      const rows = getMemoryRows(manager);
      const seen = new Set();
      const duplicates = new Set();
      const pinned = [];

      for (let index = 0; index < rows.length; index++) {
        const text = rows[index].text;
        if (seen.has(text)) duplicates.add(text);
        seen.add(text);
        setStatus(`Checking pinned memories ${index + 1} of ${rows.length}…`);
        const current = findMemoryRowByText(text);
        if (!current) continue;
        const state = await getMemoryPinnedState(current);
        if (state === true) pinned.push(text);
        await DS.sleep?.(45);
      }

      if (duplicates.size && pinned.some(text => duplicates.has(text))) {
        pinnedOrderDraft = [];
        setStatus("Pinned order cannot be changed safely while two visible memories have the same text.", "error");
      } else {
        pinnedOrderDraft = pinned;
        setStatus(pinned.length ? `Found ${pinned.length} pinned ${pinned.length === 1 ? "memory" : "memories"}.` : "No pinned memories found.", pinned.length ? "ok" : "");
      }
    } finally {
      scanningPinnedOrder = false;
      updateToolbar(manager);
      renderPinnedOrderEditor(manager);
    }
  }

  async function applyPinnedOrder(manager = getManager()) {
    if (!manager || applyingPinnedOrder || scanningPinnedOrder || pinnedOrderDraft.length < 2) return;
    const target = [...pinnedOrderDraft];
    const confirmed = window.confirm(
      `Reorder ${target.length} pinned memories?\n\n` +
      "QoL will temporarily unpin and re-pin them using SpicyChat's own memory menu, then verify the visible order."
    );
    if (!confirmed) return;

    applyingPinnedOrder = true;
    updateToolbar(manager);
    renderPinnedOrderEditor(manager);

    const repinAll = async sequence => {
      for (let i = 0; i < sequence.length; i++) {
        setStatus(`Re-pinning ${i + 1} of ${sequence.length}…`);
        const result = await setMemoryPinned(sequence[i], true);
        if (!result.ok) throw new Error(result.reason || "SpicyChat did not pin the memory.");
        await DS.sleep?.(90);
      }
    };

    try {
      for (let i = 0; i < target.length; i++) {
        setStatus(`Preparing pinned order ${i + 1} of ${target.length}…`);
        const result = await setMemoryPinned(target[i], false);
        if (!result.ok) throw new Error(result.reason || "SpicyChat did not unpin the memory.");
        await DS.sleep?.(90);
      }

      // Detect whether SpicyChat places newly pinned memories at the top or bottom.
      await repinAll(target.slice(0, 2));
      const probe = await waitForVisibleMemoryOrder(target.slice(0, 2), 3200);

      if (probe[0] === target[0] && probe[1] === target[1]) {
        await repinAll(target.slice(2));
      } else if (probe[0] === target[1] && probe[1] === target[0]) {
        // New pins are inserted above older pins. Start again in reverse order.
        for (const text of target.slice(0, 2)) {
          const result = await setMemoryPinned(text, false);
          if (!result.ok) throw new Error(result.reason || "SpicyChat did not reset the pin-order probe.");
          await DS.sleep?.(80);
        }
        await repinAll([...target].reverse());
      } else {
        // Could not infer ordering, but leave every memory pinned before reporting it.
        await repinAll(target.slice(2));
        throw new Error("SpicyChat kept its own pinned display order, so QoL could not verify a different order.");
      }

      const finalOrder = await waitForVisibleMemoryOrder(target, 4200);
      const exact = finalOrder.length === target.length && finalOrder.every((text, index) => text === target[index]);
      pinnedOrderDraft = exact ? finalOrder : target;
      setStatus(
        exact
          ? `Pinned memory order updated (${target.length}).`
          : "All memories were re-pinned, but SpicyChat did not expose the requested order in the list.",
        exact ? "ok" : "error"
      );
    } catch (error) {
      // Never leave a reorder attempt with previously pinned memories accidentally unpinned.
      setStatus("Reorder hit a problem; restoring pinned memories…");
      for (const text of target) {
        try {
          const current = findMemoryRowByText(text);
          const state = current ? await getMemoryPinnedState(current) : null;
          if (state === false) await setMemoryPinned(text, true);
        } catch {}
      }
      throw error;
    } finally {
      applyingPinnedOrder = false;
      updateToolbar(manager);
      renderPinnedOrderEditor(manager);
    }
  }

  async function openPinnedOrderEditor(manager = getManager()) {
    const panel = manager?.querySelector(".ds-memory-pinned-order");
    if (!panel) return;
    if (usesNativeMemoryCards(manager)) {
      setStatus('Pinned order is managed by SpicyChat in the new Memory Manager; QoL will not re-pin memories to force an order.', 'error');
      return;
    }
    if (!panel.hidden) {
      panel.hidden = true;
      panel.replaceChildren();
      pinnedOrderDraft = [];
      setStatus("");
      return;
    }
    await scanPinnedOrder(manager);
  }

  async function keepSelectedInContextKeeper() {
    if (!selectedMemories.size || !DS.state?.settings?.enableContextKeeper) return;
    if (typeof DS.addContextKeeperDetails !== "function") {
      setStatus("Context Keeper is not ready yet.", "error");
      return;
    }
    const expectedChatId = DS.getCurrentChatScope?.()?.key || "";
    if (!/^conversation:[0-9a-f-]{36}$/i.test(expectedChatId)) {
      setStatus("Open a saved conversation before keeping Memories.", "error");
      return;
    }
    const details = selectedMemoryRows().map(item => ({
      text: item.rawText || item.text,
      pinned: rowPinnedHint(item) === true
    }));
    if (!details.length) return;
    const result = await DS.addContextKeeperDetails(details, { source: "memory", expectedChatId });
    const added = Number(result?.added || 0);
    const skipped = Number(result?.skipped || 0);
    setStatus(`Kept ${added} ${added === 1 ? "memory" : "memories"}${skipped ? `; ${skipped} already saved` : ""}.`, "ok");
  }

  function memoryRouteMeta() {
    const path = String(location.pathname || "");
    const match = path.match(/^\/chat\/([^/?#]+)(?:\/([^/?#]+))?/i);
    return {
      path,
      botId: match?.[1] || "",
      conversationId: match?.[2] || ""
    };
  }

  function looksLikeBrandNewChat() {
    const route = memoryRouteMeta();
    if (!route.botId) return false;
    const roots = [...document.querySelectorAll("div[id^='message-']")]
      .filter(root => !root.parentElement?.closest?.("div[id^='message-']"));
    // Fresh chats normally contain only the greeting. Keep this intentionally
    // conservative so an old/loaded chat never gets new-chat instructions.
    return !route.conversationId || roots.length <= 1;
  }

  function newChatMemoryImportHelp() {
    return "This looks like a brand-new chat. SpicyChat may not create the conversation record until the greeting has been saved once. Edit the greeting, press Save without changing it, then reopen Memories and retry the import.";
  }

  function rowPinnedHint(item) {
    if (!item?.row) return null;
    if (item.nativeCard) return nativeCardPinnedState(item);
    const explicit = item.row.querySelector(
      '[aria-label="Pinned" i], [title="Pinned" i], [data-testid*="pinned" i], svg.lucide-pin:not(.lucide-pin-off)'
    );
    return explicit && !item.trigger?.contains(explicit) ? true : null;
  }

  function saveJsonFile(payload, filename) {
    const text = JSON.stringify(payload, null, 2);
    if (typeof DS.downloadTextFile === "function") {
      return DS.downloadTextFile(text, filename, "application/json;charset=utf-8", { requestPermission: true });
    }
  }

  async function exportMemories({ selectedOnly = false } = {}) {
    let manager = getManager();
    if (!manager) return;
    if (!selectedOnly && findLoadMoreMemoriesButton(manager)) {
      setStatus("Loading all memories before export…");
      await loadAllMemories(manager);
      manager = getManager() || manager;
    }

    const rows = selectedOnly ? getMemoryRows(manager) : getExportMemoryRows(manager);
    const wanted = selectedOnly
      ? rows.filter(item => selectedMemories.has(memoryKey(item)))
      : rows;
    if (!wanted.length) {
      setStatus(selectedOnly ? "Select memories first." :
        (usesNativeMemoryCards(manager)
          ? "No memories are shown. Clear SpicyChat's native filters if you want to export all memories."
          : "QoL cannot recognize these memory rows. Use Copy layout report without changing saved memories."), "error");
      return;
    }

    const route = memoryRouteMeta();
    const memories = wanted.map((item, index) => ({
      text: item.rawText || item.text,
      order: index,
      pinned: rowPinnedHint(item)
    }));
    const payload = {
      format: "spicychat-qol-memories",
      version: 1,
      exportedAt: new Date().toISOString(),
      source: route,
      count: memories.length,
      memories
    };
    const result = await saveJsonFile(payload, `spicychat-memories-${route.conversationId || route.botId || "chat"}-${Date.now()}.json`);
    if (!result?.ok) {
      setStatus(`Memory export failed: ${result?.error || "The file save was not confirmed."}`, "error");
      return;
    }
    setStatus(`Exported ${memories.length} ${memories.length === 1 ? "memory" : "memories"}.`, "ok");
  }

  function normalizeImportPayload(raw) {
    let rows = [];
    if (Array.isArray(raw)) rows = raw;
    else if (Array.isArray(raw?.memories)) rows = raw.memories;
    else if (Array.isArray(raw?.entries)) rows = raw.entries;
    else throw new Error("This JSON file does not contain a memories list.");

    const seen = new Set();
    const memories = [];
    for (let index = 0; index < rows.length; index += 1) {
      const row = rows[index];
      const text = cleanText(typeof row === "string" ? row : (row?.text ?? row?.content ?? row?.memory));
      if (!text) continue;
      const key = text.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      memories.push({
        text,
        order: Number.isFinite(Number(row?.order)) ? Number(row.order) : index,
        pinned: row?.pinned === true
      });
      if (memories.length >= 1000) break;
    }
    if (!memories.length) throw new Error("No usable memories were found in this file.");
    return memories;
  }

  function nodeTranslationKey(node) {
    if (!node) return "";
    return String(
      node.getAttribute?.("data-translate-key") ||
      node.querySelector?.("[data-translate-key]")?.getAttribute?.("data-translate-key") ||
      ""
    );
  }

  function isMemoryImportOwnedNode(node) {
    return !!node?.closest?.("#ds-memory-bulk-toolbar, #ds-memory-import-preview");
  }

  function memoryCreateFields(root) {
    if (!root) return [];
    return [...root.querySelectorAll('textarea, input[type="text"], [contenteditable="true"]')]
      .filter(field => isVisible(field) && !isMemoryImportOwnedNode(field));
  }

  function hasNativeNewMemoryCaption(manager, field) {
    // A native inline form can leave the textarea unlabelled while putting
    // "New memory" in a sibling element.  Avoid assuming the caption is a
    // direct child or that React preserves a particular number of wrappers.
    const hasCaption = root => [...root.querySelectorAll('label, h2, h3, h4, h5, span, p, div')]
      .some(node => !isMemoryImportOwnedNode(node) && node.children.length === 0 &&
        /^(?:new|add) memory$/i.test(cleanText(node.textContent)));
    for (let parent = field.parentElement, depth = 0;
         parent && parent !== manager && depth < 9;
         parent = parent.parentElement, depth++) {
      if (parent.querySelectorAll('textarea, input[type="text"], [contenteditable="true"]').length > 1) break;
      if (hasCaption(parent)) return true;
    }
    // Newer MemoryManagerV2 renders the heading and composer as siblings,
    // sometimes more than nine React wrappers apart. The single-form guard
    // below prevents matching the Memories search box or a QoL import editor.
    return !!manager?.querySelector('[data-testid="MemoryManagerV2-List"]') &&
      hasCaption(manager);
  }

  function isNativeMemoryCreateField(field) {
    if (!field) return false;
    const key = nodeTranslationKey(field).toLowerCase();
    const placeholder = cleanText(field.getAttribute?.("placeholder")).toLowerCase();
    const aria = cleanText(field.getAttribute?.("aria-label")).toLowerCase();
    if (key.includes("chat:modal.memories.addmemoryinput") ||
        /add (?:a )?new memory/.test(placeholder) ||
        /add (?:a )?new memory/.test(aria)) return true;

    // Only accept an unlabelled field if it is the SINGLE visible native
    // create field (the search box is a different input, not a textarea) and
    // the actual native "New memory" caption is present. Never choose a
    // field just because the surrounding modal says "Memories".
    if (!field.matches?.('textarea, [contenteditable="true"]')) return false;
    const manager = getManager();
    if (!manager?.contains(field)) return false;
    const eligible = memoryCreateFields(manager).filter(node =>
      node.matches?.('textarea, [contenteditable="true"]'));
    return eligible.length === 1 && eligible[0] === field &&
      hasNativeNewMemoryCaption(manager, field);
  }

  function isMemoryCreateLauncher(button) {
    if (!button) return true;
    const testId = cleanText(button.getAttribute?.('data-testid')).toLowerCase();
    const aria = cleanText(button.getAttribute?.('aria-label')).toLowerCase();
    const text = cleanText(button.textContent).toLowerCase();
    // This V2 button opens the editor. It must never be used as the submit
    // action, even if its text changes to "Add" in a responsive layout.
    if (testId === 'memorymanagerv2-addbutton') return true;
    if (button.getAttribute?.('aria-haspopup') || button.getAttribute?.('aria-expanded') === 'true') return true;
    return /^(?:new memory|add new memory|create new memory)$/.test(text) &&
      !/^(?:save|submit|confirm)/.test(aria);
  }

  function isMemorySubmitButton(button) {
    if (!button || !isVisible(button) || isMemoryImportOwnedNode(button) || isMemoryCreateLauncher(button)) return false;
    if (button.closest?.('[data-testid^="MemoryManagerCard-"][role="group"]')) return false;
    const key = nodeTranslationKey(button).toLowerCase();
    const label = cleanText(button.textContent).toLowerCase();
    const aria = cleanText(button.getAttribute?.('aria-label')).toLowerCase();
    const testId = cleanText(button.getAttribute?.('data-testid')).toLowerCase();
    return key === 'chat:modal.memories.cta.add' ||
      /^(?:add|save|create|confirm|submit)(?: memory)?$/.test(label) ||
      /^(?:add|save|create|confirm|submit)(?: memory)?$/.test(aria) ||
      (/memory/.test(testId) && /(?:submit|save|confirm|create)/.test(testId));
  }

  function findNativeMemorySubmitButton(field, manager = getManager()) {
    if (!field) return null;
    let node = field.closest?.('form') || field.parentElement;
    let depth = 0;
    while (node && node !== document.body && depth < 12) {
      const buttons = [...node.querySelectorAll?.('button') || []].filter(isMemorySubmitButton);
      // Prefer a button in the editor's own form/section. Never choose a
      // manager-wide generic Add button over an editor-local save.
      if (buttons.length === 1 && (node !== manager || node.matches?.('form'))) return buttons[0];
      const keyed = buttons.filter(button =>
        nodeTranslationKey(button).toLowerCase() === 'chat:modal.memories.cta.add' ||
        /(?:submit|save|confirm)/.test(cleanText(button.getAttribute('data-testid')).toLowerCase()));
      if (keyed.length === 1 && (node !== manager || buttons.length === 1)) return keyed[0];
      if (node === manager) break;
      node = node.parentElement;
      depth++;
    }
    // A portal can place the actual submit button outside the editor subtree.
    // Accept this only when exactly one explicit native save action exists;
    // never fall back to the V2 AddButton launcher or an unrelated "Add".
    const explicit = [...manager?.querySelectorAll?.('button') || []].filter(button =>
      isMemorySubmitButton(button) &&
      (nodeTranslationKey(button).toLowerCase() === 'chat:modal.memories.cta.add' ||
        /(?:submit|save|confirm)/.test(cleanText(button.getAttribute('data-testid')).toLowerCase())));
    return explicit.length === 1 ? explicit[0] : null;
  }

  function inlineMemoryCreateEditor(manager = getManager()) {
    if (!manager) return null;
    const fields = memoryCreateFields(manager);
    // Prefer the actual V2 Add panel observed in the native editor captures.
    const exact = manager.querySelector('[data-testid="MemoryManagerV2-AddPanel"]');
    const exactField = exact?.querySelector('textarea[data-testid="MemoryManagerV2-AddInput"]');
    const exactSave = exact?.querySelector('button[data-testid="MemoryManagerV2-AddConfirm"]');
    if (isVisible(exactField) && isVisible(exactSave)) return { root: exact, field: exactField, save: exactSave, inline: true };
    const field = fields.find(isNativeMemoryCreateField);
    if (!field) return null;
    const save = findNativeMemorySubmitButton(field, manager);
    return save ? { root: manager, field, save, inline: true } : null;
  }

  function visibleMemoryCreateEditor() {
    const manager = getManager();
    const inline = inlineMemoryCreateEditor(manager);
    if (inline) return inline;

    const roots = [...document.querySelectorAll('[role="dialog"], [data-slot="dialog"], [aria-modal="true"], form')].filter(isVisible);
    for (const root of roots.reverse()) {
      if (root.closest?.("#ds-memory-import-preview")) continue;
      const field = memoryCreateFields(root).find(node => {
        if (isNativeMemoryCreateField(node)) return true;
        const placeholder = cleanText(node.getAttribute?.("placeholder")).toLowerCase();
        const text = cleanText(root.textContent).toLowerCase();
        return placeholder.includes("memory") || text.includes("memory");
      });
      if (!field) continue;
      const buttons = [...root.querySelectorAll("button")].filter(button => isVisible(button) && !isMemoryImportOwnedNode(button));
      const save = buttons.find(isMemorySubmitButton);
      if (save) return { root, field, save, inline: false };
    }
    return null;
  }

  function findAddMemoryButton(manager = getManager()) {
    if (!manager) return null;
    const buttons = [...manager.querySelectorAll("button")].filter(button => isVisible(button) && !button.disabled && !isMemoryImportOwnedNode(button));
    const exact = buttons.find(button => {
      const translated = nodeTranslationKey(button);
      const text = cleanText(button.textContent).toLowerCase();
      const aria = cleanText(button.getAttribute("aria-label")).toLowerCase();
      const testId = cleanText(button.getAttribute("data-testid")).toLowerCase();
      return translated === "chat:modal.memories.dropdown.addNew" ||
        /memories?.*(?:add|create|new)|(?:add|create|new).*memories?/i.test(translated) ||
        /memories?\.(?:cta\.)?(?:add|create|new)/i.test(translated) ||
        /^(?:add|create|new)(?: new)? memory$/.test(text) ||
        text === "add new memory" ||
        /(?:add|create|new).*memory|memory.*(?:add|create|new)/.test(aria) ||
        (testId.includes("memory") && /add|create|new/.test(testId));
    });
    if (exact) return exact;

    // Last-resort UI fallback for builds that render the Add Memory control as
    // an icon-only + button inside the Memories manager. Restrict this to a
    // single visible plus button so QoL never guesses between several actions.
    const plusButtons = buttons.filter(button => !!button.querySelector("svg.lucide-plus, svg[class*='lucide-plus']"));
    return plusButtons.length === 1 ? plusButtons[0] : null;
  }

  function findVisibleAddNewMemoryMenuItem() {
    const translated = [...document.querySelectorAll('[data-translate-key="chat:modal.memories.dropdown.addNew"]')]
      .map(node => node.closest?.("[role='menuitem']") || node.closest?.("button") || node)
      .find(isVisible);
    if (translated) return translated;

    return [...document.querySelectorAll("[role='menuitem'], [role='option'], [data-slot='menu-item'], button")]
      .filter(node => isVisible(node) && !isMemoryImportOwnedNode(node))
      .find(node => {
        const text = cleanText(node.textContent).toLowerCase();
        const aria = cleanText(node.getAttribute?.("aria-label")).toLowerCase();
        return text === "add new memory" || aria === "add new memory";
      }) || null;
  }

  function findMemoryManagerMenuTrigger(manager = getManager()) {
    if (!manager) return null;
    const candidates = [...manager.querySelectorAll("button[data-slot='trigger'][aria-haspopup='true'], button[aria-haspopup='menu']")]
      .filter(trigger => isVisible(trigger) && !trigger.disabled && !isMemoryImportOwnedNode(trigger) && !memoryRowFromTrigger(trigger, manager));
    if (!candidates.length) return null;
    if (candidates.length === 1) return candidates[0];

    const scored = candidates.map(trigger => {
      const aria = cleanText(trigger.getAttribute("aria-label")).toLowerCase();
      const testId = cleanText(trigger.getAttribute("data-testid")).toLowerCase();
      const parentText = cleanText(trigger.parentElement?.parentElement?.textContent).toLowerCase();
      let score = 0;
      if (/memory|option|more/.test(aria)) score += 5;
      if (/memory|option|more/.test(testId)) score += 4;
      if (parentText.includes("memories")) score += 3;
      if (trigger.querySelector("svg.lucide-ellipsis-vertical, svg[class*='ellipsis']")) score += 2;
      return { trigger, score };
    }).sort((a, b) => b.score - a.score);

    return scored[0]?.score > 0 ? scored[0].trigger : null;
  }

  async function openMemoryCreateEditor(manager = getManager(), stillCurrent = () => true) {
    if (!manager || !stillCurrent()) return null;

    let editor = visibleMemoryCreateEditor();
    if (editor) return editor;

    const directButton = findAddMemoryButton(manager);
    if (directButton) {
      try { directButton.click(); } catch { DS.realClick?.(directButton); }
      editor = await waitFor(visibleMemoryCreateEditor, 2600, 45);
      if (editor) return editor;
    }

    if (!stillCurrent()) return null;
    let menuItem = findVisibleAddNewMemoryMenuItem();
    if (!menuItem) {
      const trigger = findMemoryManagerMenuTrigger(manager);
      if (trigger) {
        try { trigger.click(); } catch { DS.realClick?.(trigger); }
        menuItem = await waitFor(findVisibleAddNewMemoryMenuItem, 1800, 45);
      }
    }

    if (menuItem && stillCurrent()) {
      try { menuItem.click(); } catch { DS.realClick?.(menuItem); }
      editor = await waitFor(visibleMemoryCreateEditor, 2800, 45);
      if (editor) return editor;
    }

    return null;
  }

  function setMemoryEditorValue(field, value) {
    if (!field) return;
    if (field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement) {
      const proto = field instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
      const setter = Object.getOwnPropertyDescriptor(proto, "value")?.set;
      if (setter) setter.call(field, value); else field.value = value;
      try { field.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText", data: value })); }
      catch { field.dispatchEvent(new Event("input", { bubbles: true })); }
      field.dispatchEvent(new Event("change", { bubbles: true }));
    } else {
      field.textContent = value;
      try { field.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText", data: value })); }
      catch { field.dispatchEvent(new Event("input", { bubbles: true })); }
    }
  }

  const MEMORY_IMPORT_RESULT_KEY = 'dsMemoryImportLastResultV1';
  function recordMemoryImportResult(stage, outcome, manager = getManager(), counts = {}) {
    // Never store source JSON, memory text, chat IDs, browser paths, native
    // error messages, or DOM element IDs in a support record.
    const safeStages = ['editor-missing', 'save-unavailable', 'editor-value-rejected', 'unconfirmed', 'confirmed', 'preview-opened', 'started', 'not-started', 'duplicates-only', 'stopped'];
    if (!safeStages.includes(stage)) return;
    try {
      const list = manager?.querySelector('[data-testid="MemoryManagerV2-List"]');
      chrome.storage.local.set({ [MEMORY_IMPORT_RESULT_KEY]: {
        schema: 1, at: Date.now(), outcome: ['ok', 'pending'].includes(outcome) ? outcome : 'failed',
        stage, ui: detectMemoryManagerVersion(manager),
        nativeCards: Math.min(10000, list?.querySelectorAll('[data-testid^="MemoryManagerCard-"][role="group"]').length || 0),
        recognizedRows: Math.min(10000, getMemoryRows(manager).length),
        ...Object.fromEntries(["selected", "imported", "skipped", "pinFailures"].filter(key => Number.isInteger(counts[key])).map(key => [key, Math.max(0, Math.min(10000, counts[key]))]))
      } });
    } catch {}
  }

  function countMemoryRowsByText(text, manager = getManager()) {
    const wanted = cleanText(text);
    if (!wanted || !manager) return 0;
    return getMemoryRows(manager).filter(item => item.text === wanted).length;
  }

  async function createNativeMemory(text, stillCurrent = () => true) {
    const wanted = cleanText(text);
    const manager = getManager();
    if (!manager) return { ok: false, reason: "The SpicyChat Memories manager is not open." };
    const compatibility = getMemoryManagerCompatibility();
    if (!compatibility.canImport) return { ok: false, reason: "Memory Manager is still loading or its layout is unrecognized. Reopen it and copy the Memory UI status in Support Info. No memory was added." };
    if (!wanted) return { ok: false, reason: "The memory is empty." };

    if (!stillCurrent()) return { ok: false, reason: "The chat or Memories manager changed. Import stopped." };
    const beforeCount = countMemoryRowsByText(wanted, manager);
    const editor = await openMemoryCreateEditor(manager, stillCurrent);
    if (!editor) {
      return {
        ok: false, stage: "editor-missing",
        reason: looksLikeBrandNewChat()
          ? newChatMemoryImportHelp()
          : "QoL could not identify SpicyChat's native New memory editor and Save control. No memory was submitted."
      };
    }

    if (!stillCurrent()) return { ok: false, reason: "The chat or Memories manager changed. No memory was submitted." };
    // Never overwrite an existing native draft or silently truncate a memory.
    const originalValue = editor.field?.matches?.('[contenteditable="true"]') ? editor.field.textContent : editor.field?.value;
    if (cleanText(originalValue)) return { ok: false, stage: "editor-not-empty", reason: "A native memory draft is already open. Save or cancel it first; QoL did not overwrite it." };
    const maxLength = editor.field?.maxLength;
    if (Number.isInteger(maxLength) && maxLength > 0 && wanted.length > maxLength) return { ok: false, stage: "memory-too-long", reason: `This memory exceeds SpicyChat's ${maxLength}-character limit. Shorten it before importing.` };
    setMemoryEditorValue(editor.field, wanted);
    // A React controlled input can reject an externally dispatched value.
    // Confirm the live field still contains the value before submitting.
    await DS.sleep?.(60);
    const liveField = editor.field?.isConnected ? editor.field : visibleMemoryCreateEditor()?.field;
    const liveValue = liveField?.matches?.('[contenteditable="true"]')
      ? cleanText(liveField.textContent) : cleanText(liveField?.value);
    if (liveValue !== wanted) {
      return { ok: false, stage: "editor-value-rejected", reason: "SpicyChat's New memory editor did not retain the text. No memory was submitted." };
    }
    const save = await waitFor(() => {
      const candidate = editor.save?.isConnected ? editor.save : findNativeMemorySubmitButton(editor.field, getManager());
      return candidate && isVisible(candidate) && !candidate.disabled ? candidate : null;
    }, 1800, 45);
    if (!save) {
      return {
        ok: false, stage: "save-unavailable",
        reason: looksLikeBrandNewChat() ? newChatMemoryImportHelp() :
          "SpicyChat's New memory Save button did not become available. No memory was submitted."
      };
    }

    await DS.sleep?.(50);
    if (!stillCurrent()) return { ok: false, reason: "The chat or Memories manager changed. No memory was submitted." };
    try { save.click(); } catch { DS.realClick?.(save); }

    const created = await waitFor(() => {
      const currentManager = getManager();
      if (!currentManager || !stillCurrent()) return null;
      const count = countMemoryRowsByText(wanted, currentManager);
      if (count > beforeCount) return true;
      return null;
    }, 6500, 75);

    if (!created) {
      // One final scan handles a late React render without ever clicking Add a
      // second time, which could create a duplicate if the first request won.
      await DS.sleep?.(250);
      if (!stillCurrent() || countMemoryRowsByText(wanted, getManager()) <= beforeCount) {
        return {
          ok: false, stage: "unconfirmed",
          saveUnconfirmed: true,
          // Never click Save again automatically: the first request might have
          // succeeded on the server while React failed to render a new card.
          reason: looksLikeBrandNewChat() ? newChatMemoryImportHelp() :
            "SpicyChat did not show the saved memory after submission. QoL did not submit it twice."
        };
      }
    }

    await DS.sleep?.(140);
    return { ok: true };
  }

  function setImportPreviewStatus(message, tone = "") {
    const status = document.querySelector("#ds-memory-import-preview .ds-memory-import-status");
    if (status) {
      status.textContent = message || "";
      status.dataset.tone = tone;
    }
  }

  function closeMemoryImportPreview() {
    importPreviewDispose?.();
    importPreviewDispose = null;
    importPreviewRoute = null;
    document.getElementById("ds-memory-import-preview")?.remove();
  }

  function fitMemoryImportPreview(overlay) {
    const viewport = window.visualViewport;
    const resize = () => {
      if (!overlay.isConnected) return;
      if (viewport && viewport.width > 0 && viewport.height > 0) {
        overlay.style.setProperty("--ds-memory-preview-width", `${viewport.width}px`);
        overlay.style.setProperty("--ds-memory-preview-height", `${viewport.height}px`);
        overlay.style.setProperty("--ds-memory-preview-top", `${viewport.offsetTop}px`);
        overlay.style.setProperty("--ds-memory-preview-left", `${viewport.offsetLeft}px`);
      }
    };
    resize();
    viewport?.addEventListener("resize", resize);
    viewport?.addEventListener("scroll", resize);
    window.addEventListener("resize", resize);
    return () => {
      viewport?.removeEventListener("resize", resize);
      viewport?.removeEventListener("scroll", resize);
      window.removeEventListener("resize", resize);
    };
  }

  async function importMemoryRows(rows, { allowDuplicates = false, stillCurrent = () => true } = {}) {
    let manager = getManager();
    const counts = { selected: rows.length, imported: 0, skipped: 0, pinFailures: 0 };
    if (importingMemories || deleting || checkingPins || pinningSelected || scanningPinnedOrder || applyingPinnedOrder || vaultBusy) {
      recordMemoryImportResult('not-started', 'failed', manager, counts);
      return { ok: false, message: "Another Memories operation is running. Wait for it to finish and retry.", retry: true };
    }
    if (!manager || !stillCurrent() || !getMemoryManagerCompatibility().canImport) {
      recordMemoryImportResult('not-started', 'failed', manager, counts);
      return { ok: false, message: "Memory Manager is closed, loading or its layout is unknown. Reopen Memories and retry.", retry: false };
    }
    if (detectMemoryManagerVersion(manager) === "v2" && rows.some(row => cleanText(row.text).length > 250)) {
      return { ok: false, message: "One or more memories exceed the new Memory Manager's 250-character limit. Shorten or split them before importing. No memory was submitted.", retry: false };
    }
    importingMemories = true;
    recordMemoryImportResult('started', 'pending', manager, counts);
    let failedStage = 'stopped';
    try {
      updateToolbar(manager);
      setStatus(`Preparing ${rows.length} selected memories…`);
      // Do not race the automatic native list expansion or start a second one.
      if (loadingMoreMemories && !await waitFor(() => !loadingMoreMemories || !stillCurrent(), 30000, 250)) {
        throw new Error("Memory list is still loading. Try again when it finishes.");
      }
      if (!stillCurrent()) throw new Error("The chat or Memories manager changed. Import stopped.");
      if (findLoadMoreMemoriesButton(manager)) {
        await loadAllMemories(manager, stillCurrent);
        manager = getManager() || manager;
      }
      if (!stillCurrent()) throw new Error("The chat or Memories manager changed. Import stopped.");
      const existing = new Set(getMemoryRows(manager).map(item => item.text.toLowerCase()));
      const ordered = [...rows].sort((a, b) => Number(b.order || 0) - Number(a.order || 0));
      for (let index = 0; index < ordered.length; index += 1) {
        if (!stillCurrent()) throw new Error("The chat or Memories manager changed. Import stopped.");
        const row = ordered[index];
        const key = cleanText(row.text).toLowerCase();
        if (!key || (!allowDuplicates && existing.has(key))) { counts.skipped += 1; continue; }
        setStatus(`Importing memory ${index + 1} of ${ordered.length}… (${counts.imported} confirmed)`);
        const result = await createNativeMemory(row.text, stillCurrent);
        if (!result.ok) {
          const error = new Error(result.reason || "Memory import failed.");
          error.saveUnconfirmed = result.saveUnconfirmed === true;
          failedStage = result.stage || (error.saveUnconfirmed ? 'unconfirmed' : 'stopped');
          throw error;
        }
        existing.add(key);
        counts.imported += 1;
        if (row.pinned && stillCurrent()) {
          const pin = await setMemoryPinned(cleanText(row.text), true);
          if (!pin.ok) counts.pinFailures += 1;
        }
        await DS.sleep?.(100);
      }
      recordMemoryImportResult(counts.imported ? 'confirmed' : 'duplicates-only', 'ok', getManager(), counts);
      const message = `Imported ${counts.imported} ${counts.imported === 1 ? "memory" : "memories"}${counts.skipped ? `; skipped ${counts.skipped} duplicates` : ""}.${counts.pinFailures ? ` ${counts.pinFailures} pin states could not be restored.` : ""}`;
      setStatus(message, counts.pinFailures ? "error" : "ok");
      return { ok: true, message, warning: !!counts.pinFailures };
    } catch (error) {
      const retryNote = error?.saveUnconfirmed
        ? "A save was attempted but not confirmed. Check SpicyChat's memories before retrying to avoid duplicates."
        : "Recognized memories already added are skipped by default.";
      const message = `Import stopped after ${counts.imported}: ${error?.message || error} ${retryNote}`;
      recordMemoryImportResult(failedStage, 'failed', getManager(), counts);
      setStatus(message, "error");
      // Close and reopen before retrying any partially completed operation.
      return { ok: false, message, retry: false };
    } finally {
      importingMemories = false;
      updateToolbar(getManager() || manager);
    }
  }

  function memoryDraftRows(text) {
    const seen = new Set();
    const rows = [];
    for (const line of String(text || "").split(/\r?\n/)) {
      const value = cleanText(line);
      if (!value) continue;
      if (value.length > 250) throw new Error("Each draft must be 250 characters or fewer. Split longer drafts into separate lines.");
      if (seen.has(value.toLowerCase())) continue;
      seen.add(value.toLowerCase());
      rows.push({ text: value, order: rows.length, pinned: false });
      if (rows.length > 50) throw new Error("Review at most 50 draft memories at a time.");
    }
    if (!rows.length) throw new Error("Write at least one memory draft first.");
    return rows;
  }

  function openMemoryDraftReview(kind) {
    const manager = getManager();
    if (importingMemories || deleting || checkingPins || pinningSelected || loadingMoreMemories || scanningPinnedOrder || applyingPinnedOrder || vaultBusy || !getMemoryManagerCompatibility().canImport) return;
    const fromMessages = kind === "messages";
    let sources;
    if (fromMessages) {
      // Read loaded messages only, on demand. Do not fetch chat history or start a model request.
      if (!DS.isSingleChatPage?.() || typeof DS.getCachedMessageText !== "function") return setStatus("Open a supported chat first.", "error");
      const roots = [...document.querySelectorAll('div[id^="message-"]')].filter(root => !root.parentElement?.closest('div[id^="message-"]'));
      sources = roots.slice(-100).map((root, index) => ({ label: `Message ${Math.max(0, roots.length - 100) + index + 1}`, text: String(DS.getCachedMessageText(root) || "").trim() })).filter(row => row.text);
    } else {
      sources = selectedMemoryRows(manager).map((item, index) => ({ label: `Memory ${index + 1}`, text: item.rawText || item.text }));
      if (sources.length < 2) return setStatus("Select at least two memories using the QoL checkboxes first.", "error");
      if (sources.length > 50) return setStatus("Review at most 50 memories at a time.", "error");
    }
    if (!sources.length) return setStatus("No loaded source messages were recognized.", "error");
    closeMemoryImportPreview();
    const route = location.pathname;
    importPreviewRoute = route;
    const overlay = document.createElement("div");
    overlay.id = "ds-memory-import-preview";
    overlay.className = "ds-memory-import-preview";
    overlay.dataset.dsOwned = "1";
    const panel = document.createElement("div");
    panel.className = "ds-memory-import-panel";
    panel.setAttribute("role", "dialog");
    panel.setAttribute("aria-label", fromMessages ? "Prepare memories from messages" : "Consolidate memories");
    const make = (tag, text, className) => { const node = document.createElement(tag); if (text) node.textContent = text; if (className) node.className = className; if (tag === "button") node.type = "button"; return node; };
    const head = make("div", "", "ds-memory-import-head");
    const close = make("button", "Close");
    close.addEventListener("click", closeMemoryImportPreview);
    head.append(make("strong", fromMessages ? "Prepare memories from messages" : "Consolidate memories"), close);
    const note = make("p", fromMessages ? "Select messages from up to the last 100 loaded messages, then write one or more memory drafts. QoL does not generate AI summaries or send these messages anywhere." : "Review the selected memories and write a shorter version without losing details. Originals are never edited or deleted by this tool.");
    const list = make("div", "", "ds-memory-import-list ds-memory-draft-sources");
    sources.forEach((source, index) => {
      const label = make("label", "", "ds-memory-import-row");
      const check = make("input"); check.type = "checkbox"; check.checked = !fromMessages; check.dataset.index = String(index);
      label.append(check, make("span", source.text), make("small", source.label)); list.append(label);
    });
    const chosen = () => [...list.querySelectorAll("input:checked")].map(box => sources[Number(box.dataset.index)]).filter(Boolean);
    const draftLabel = make("label", "Write or edit draft memories (one per line, maximum 250 characters each)");
    const draft = make("textarea", "", "ds-memory-draft-input"); draft.rows = 5; draft.setAttribute("aria-label", "Memory drafts, one per line");
    const status = make("div", "", "ds-memory-import-status"); status.setAttribute("role", "status");
    const actions = make("div", "", "ds-memory-import-actions");
    const copy = make("button", "Copy selected sources");
    const review = make("button", "Review drafts for saving", "ds-memory-import-apply");
    const refresh = () => {
      const selected = chosen().length;
      const lines = draft.value.split(/\r?\n/).map(cleanText).filter(Boolean);
      const over = lines.filter(line => line.length > 250).length;
      status.textContent = `${selected} sources selected · ${lines.length} drafts${over ? ` · ${over} over 250 characters` : ""}`;
      status.dataset.tone = over ? "error" : "";
      copy.disabled = !selected;
      review.disabled = !selected || !lines.length || !!over || lines.length > 50;
    };
    if (!fromMessages) draft.value = sources.map(row => cleanText(row.text)).filter((value, index, all) => all.indexOf(value) === index).join("\n");
    list.addEventListener("change", refresh); draft.addEventListener("input", refresh);
    copy.addEventListener("click", async () => {
      const text = chosen().map(row => `${row.label}: ${row.text}`).join("\n\n");
      if (text && await copyTextToClipboard(text)) status.textContent = "Selected sources copied.";
      else status.textContent = "Could not copy selected sources.";
    });
    review.addEventListener("click", () => {
      if (!overlay.isConnected || location.pathname !== route || getManager() !== manager || !getMemoryManagerCompatibility().canImport || !chosen().length) return closeMemoryImportPreview();
      try { const rows = memoryDraftRows(draft.value); showMemoryImportPreview(rows, fromMessages ? "message drafts" : "consolidated drafts — originals kept"); }
      catch (error) { status.textContent = error.message; status.dataset.tone = "error"; }
    });
    actions.append(copy, review);
    panel.append(head, note, list, draftLabel, draft, status, actions);
    overlay.append(panel); document.body.append(overlay); importPreviewDispose = fitMemoryImportPreview(overlay); refresh();
  }

  function showMemoryImportPreview(memories, filename = "") {
    if (importingMemories) return;
    closeMemoryImportPreview();
    const manager = getManager();
    if (!manager) return;
    const existing = new Set(getMemoryRows(manager).map(item => item.text.toLowerCase()));

    const overlay = document.createElement("div");
    overlay.id = "ds-memory-import-preview";
    overlay.className = "ds-memory-import-preview";
    overlay.dataset.dsOwned = "1";
    const route = location.pathname;
    importPreviewRoute = route;
    const stillCurrent = () => overlay.isConnected && location.pathname === route && !!getManager() && DS.state?.settings?.enabled !== false && DS.state?.settings?.enableBulkMemoryManager !== false;
    const panel = document.createElement("div");
    panel.className = "ds-memory-import-panel";
    const head = document.createElement("div");
    head.className = "ds-memory-import-head";
    const title = document.createElement("strong");
    title.textContent = `Import memories${filename ? ` — ${filename}` : ""}`;
    const close = document.createElement("button");
    close.type = "button";
    close.textContent = "Close";
    close.addEventListener("click", closeMemoryImportPreview);
    head.append(title, close);

    const note = document.createElement("p");
    note.textContent = looksLikeBrandNewChat()
      ? "Choose which memories to add. Exact duplicates are unchecked by default. If this brand-new chat has not been created by SpicyChat yet, QoL will tell you exactly what to do instead of failing with a generic Add Memory error."
      : "Choose which memories to add to this chat. Exact duplicates are unchecked by default. Source chat IDs are never reused.";
    note.textContent += " Imported memories become manually added SpicyChat memories, even if they were Auto memories in the source chat.";
    const v2 = detectMemoryManagerVersion(manager) === "v2";
    if (v2) {
      note.textContent += " Clear any native memory search and filters before starting, so QoL can see and confirm the new memories.";
      const over = memories.filter(memory => cleanText(memory.text).length > 250).length;
      if (over) note.textContent += ` ${over} memories exceed the 250-character limit and cannot be selected. Their original text is preserved below and in your file; shorten or split them in a separate copy before importing.`;
    }
    const list = document.createElement("div");
    list.className = "ds-memory-import-list";
    memories.forEach((memory, index) => {
      const duplicate = existing.has(memory.text.toLowerCase());
      const label = document.createElement("label");
      label.className = "ds-memory-import-row";
      label.dataset.duplicate = duplicate ? "1" : "0";
      const box = document.createElement("input");
      box.type = "checkbox";
      const oversized = v2 && cleanText(memory.text).length > 250;
      label.dataset.oversized = oversized ? "1" : "0";
      box.checked = !duplicate && !oversized;
      box.disabled = oversized;
      box.dataset.index = String(index);
      const text = document.createElement("span");
      text.textContent = memory.text;
      const meta = document.createElement("small");
      meta.textContent = oversized ? `Too long for native import (${cleanText(memory.text).length}/250 characters)` : duplicate ? "Duplicate — skipped by default" : (memory.pinned ? "Pinned in source" : "Ready to import");
      label.append(box, text, meta);
      list.appendChild(label);
    });

    const actions = document.createElement("div");
    actions.className = "ds-memory-import-actions";
    const selectNew = document.createElement("button");
    selectNew.type = "button";
    selectNew.textContent = "Select non-duplicates";
    selectNew.addEventListener("click", () => list.querySelectorAll(".ds-memory-import-row").forEach(row => { row.querySelector("input").checked = row.dataset.duplicate !== "1" && row.dataset.oversized !== "1"; }));
    const selectAll = document.createElement("button");
    selectAll.type = "button";
    selectAll.textContent = "Select all";
    selectAll.addEventListener("click", () => list.querySelectorAll("input[type='checkbox']:not(:disabled)").forEach(box => { box.checked = true; }));
    const duplicateLabel = document.createElement("label");
    duplicateLabel.className = "ds-memory-import-duplicates";
    const duplicateToggle = document.createElement("input");
    duplicateToggle.type = "checkbox";
    const duplicateText = document.createElement("span");
    duplicateText.textContent = "Import exact duplicates too";
    duplicateLabel.append(duplicateToggle, duplicateText);
    const status = document.createElement("div");
    status.className = "ds-memory-import-status";
    status.setAttribute("role", "status");
    status.setAttribute("aria-live", "polite");
    const apply = document.createElement("button");
    apply.type = "button";
    apply.className = "ds-memory-import-apply";
    apply.textContent = "Import selected";
    let started = false;
    let settled = false;
    apply.addEventListener("click", async () => {
      if (settled) return closeMemoryImportPreview();
      if (started) return;
      const chosen = [...list.querySelectorAll("input[type='checkbox']:checked:not(:disabled)")]
        .map(box => memories[Number(box.dataset.index)])
        .filter(Boolean);
      if (!chosen.length) {
        recordMemoryImportResult('not-started', 'failed', getManager(), { selected: 0 });
        return setImportPreviewStatus("Select at least one memory to import.", "error");
      }
      started = true;
      const controls = [...panel.querySelectorAll("button, input")];
      controls.forEach(control => { control.disabled = true; });
      apply.textContent = "Importing…";
      panel.setAttribute("aria-busy", "true");
      setImportPreviewStatus(`Starting import of ${chosen.length} memories…`);
      let result;
      try { result = await importMemoryRows(chosen, { allowDuplicates: duplicateToggle.checked, stillCurrent }); }
      catch { result = { ok: false, message: "Import interrupted. Check native Memories before retrying.", retry: false }; }
      if (!overlay.isConnected) return;
      panel.removeAttribute("aria-busy");
      setImportPreviewStatus(result.message, result.ok && !result.warning ? "ok" : "error");
      close.disabled = false;
      close.textContent = result.ok ? "Done" : "Close";
      if (result.retry) {
        started = false;
        controls.forEach(control => { control.disabled = control.closest?.("[data-oversized='1']") != null; });
        apply.textContent = "Import selected";
      } else {
        settled = true;
        apply.disabled = false;
        apply.textContent = result.ok ? "Done" : "Close";
      }
    });
    actions.append(selectNew, selectAll, duplicateLabel, apply);
    panel.append(head, note, list, status, actions);
    overlay.appendChild(panel);
    document.body.appendChild(overlay);
    importPreviewDispose = fitMemoryImportPreview(overlay);
    recordMemoryImportResult('preview-opened', 'pending', manager, { selected: list.querySelectorAll("input:checked").length });
  }

  function chooseMemoryImportFile() {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = ".json,application/json";
    input.hidden = true;
    input.addEventListener("change", async () => {
      const file = input.files?.[0];
      input.remove();
      if (!file) return;
      try {
        const parsed = JSON.parse(await file.text());
        const memories = normalizeImportPayload(parsed);
        showMemoryImportPreview(memories, file.name);
      } catch (error) {
        setStatus(`Could not read memory JSON: ${error?.message || error}`, "error");
      }
    }, { once: true });
    document.body.appendChild(input);
    input.click();
  }

  // Read-only selected source rows and native import preview for local packs.
  DS.getMemoryPackSourceRows = () => selectedMemoryRows().map(item => ({text: item.rawText || item.text, pinned: rowPinnedHint(item) === true}));
  DS.openMemoryPackImportPreview = (rows, name) => { if (getMemoryManagerCompatibility().canImport) showMemoryImportPreview(rows, `${name} (memory pack)`); };
  DS.hasNativeMemoryManagerForPacks = () => getMemoryManagerCompatibility().canImport;

  // Review-only quality hints, evaluated from currently visible native cards.
  // No background requests, native writes, auto-selection, or inferred deletions.
  function reviewLoadedMemoryQuality(manager, panel) {
    const rows = getExportMemoryRows(manager);
    panel.replaceChildren();
    const heading = document.createElement("strong");
    heading.textContent = `Memory quality review · ${rows.length} loaded`;
    panel.appendChild(heading);
    const note = document.createElement("p");
    note.textContent = "Read-only suggestions, not confirmed errors. Nothing is edited, selected, pinned or deleted." +
      (findLoadMoreMemoriesButton(manager) ? " Load all memories first to review older pages too." : "");
    panel.appendChild(note);
    if (!rows.length) {
      const empty = document.createElement("p");
      empty.textContent = "No readable Memory cards are loaded; use Copy layout report if the native layout changed.";
      panel.appendChild(empty);
      return;
    }
    const normalized = text => cleanText(text).toLocaleLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
    const tokens = text => new Set(normalized(text).split(/\s+/).filter(token => token.length >= 4 &&
      !/^(?:that|this|their|there|they|them|with|from|have|has|been|were|when|what|where|would|could|about|because|into|your|hers|his|theirs)$/.test(token)));
    const transientCue = /\b(?:blush(?:ed|es|ing)?|smirk(?:ed|s|ing)?|trembl(?:ed|es|ing)?|breath(?:es|ing)?|gasp(?:ed|s|ing)?|heart(?:beat)?|gaze|eyes?|hands?|fingers?|lips?|leans?|nods?|whispers?|sighs?|kisses?|thighs?)\b/i;
    const persistentCue = /\b(?:promis(?:es|ed)|agre(?:ed|es)|married|dating|partner|relationship|trust|friend|family|brother|sister|mother|father|identity|job|work|secret|knows?|dislikes?|likes?|prefers?|boundary|never|always|forgav[en]|forgave|learned|rescued|betrayed|pregnant|died|dead|alive|no longer|previously)\b/i;
    const opposites = [
      [/\b(?:trusts?|trusted)\b/i, /\b(?:distrusts?|distrusted|does not trust|no longer trusts?)\b/i],
      [/\b(?:likes?|enjoys?)\b/i, /\b(?:dislikes?|hates?|does not like)\b/i],
      [/\b(?:alive|survived)\b/i, /\b(?:dead|died|killed)\b/i],
      [/\b(?:married|spouse)\b/i, /\b(?:divorced|separated)\b/i]
    ];
    function rating(row) {
      if (!row.nativeCard) return null;
      const selected = [...row.row.querySelectorAll('button[data-testid^="MemoryManagerCard-Rating-"][aria-pressed="true"]')];
      if (selected.length !== 1) return null;
      const label = cleanText(selected[0].getAttribute('aria-label')).toLowerCase();
      return label === 'accurate' ? 'accurate' : label === 'not right' ? 'not-right' : null;
    }
    const values = rows.map(row => ({ text: cleanText(row.rawText || row.text), key: normalized(row.rawText || row.text), rating: rating(row), pinned: rowPinnedHint(row) === true }));
    const groups = [
      { label: "Possible overlaps (review before merging)", records: [] },
      { label: "Possible changed facts (may be chronology, not a conflict)", records: [] },
      { label: "Scene-like details (may still matter)", records: [] },
      { label: "Native Not right ratings (review only)", records: [] }
    ];
    const seen = new Map();
    values.forEach((item, index) => {
      if (seen.has(item.key)) groups[0].records.push([seen.get(item.key), index]);
      else seen.set(item.key, index);
      if (!item.pinned && item.rating !== 'accurate' && transientCue.test(item.text) && !persistentCue.test(item.text)) groups[2].records.push([index]);
      if (item.rating === 'not-right') groups[3].records.push([index]);
    });
    // Human-triggered and limited comparisons only; avoid heavy work on a
    // large or virtualized native list, and never combine merely similar text.
    const inspected = values.slice(0, 500).map(value => ({ ...value, words: tokens(value.text) }));
    for (let i = 0; i < inspected.length; i++) {
      if (groups[0].records.length >= 12 && groups[1].records.length >= 12) break;
      const a = inspected[i].words;
      if (a.size < 3) continue;
      for (let j = i + 1; j < inspected.length; j++) {
        if (groups[0].records.length >= 12 && groups[1].records.length >= 12) break;
        if (inspected[i].key === inspected[j].key) continue;
        const b = inspected[j].words;
        if (b.size < 3) continue;
        let common = 0;
        for (const token of a) if (b.has(token)) common++;
        const smaller = common / Math.min(a.size, b.size);
        const jaccard = common / (a.size + b.size - common);
        if (common >= 5 && jaccard >= 0.78 && smaller >= 0.85 && groups[0].records.length < 12) {
          groups[0].records.push([i, j]);
        }
        if (common < 2 || groups[1].records.length >= 12) continue;
        const opposing = opposites.some(([yes, no]) =>
          (yes.test(inspected[i].text) && !no.test(inspected[i].text) && no.test(inspected[j].text) && !yes.test(inspected[j].text)) ||
          (no.test(inspected[i].text) && !yes.test(inspected[i].text) && yes.test(inspected[j].text) && !no.test(inspected[j].text)));
        if (opposing) groups[1].records.push([i, j]);
      }
    }
    for (const group of groups) {
      const section = document.createElement("section");
      const title = document.createElement("h4");
      title.textContent = `${group.label}: ${group.records.length}${group.records.length > 12 ? " (first 12 shown)" : ""}`;
      section.appendChild(title);
      for (const indices of group.records.slice(0, 12)) {
        const line = document.createElement("p");
        line.textContent = indices.map(i => (values[i].pinned ? '[Pinned] ' : '') + (values[i].rating === 'accurate' ? '[Accurate] ' : '') + values[i].text).join("  ⇄  ");
        section.appendChild(line);
      }
      panel.appendChild(section);
    }
    if (values.length > inspected.length) {
      const limit = document.createElement("p");
      limit.textContent = "Pair comparisons are limited to the first 500 loaded Memories for responsiveness.";
      panel.appendChild(limit);
    }
  }

  function openNativeMemoryFolders(manager, panel) {
    const scope=DS.getCurrentChatScope?.();
    const id=scope?.persisted&&String(scope.key||"").match(/^conversation:([0-9a-f-]{36})$/i)?.[1];
    panel.hidden=false;panel.replaceChildren();
    const note=document.createElement("p");note.textContent="Local folders for loaded V2 Memories. Organizing does not change native Memory activation, pins or retrieval.";panel.append(note);
    if(!id||detectMemoryManagerVersion(manager)!=="v2"){note.textContent="Open a saved chat with the new Memory Manager to organize verified Memory cards.";return;}
    const current=()=>manager.isConnected&&panel.isConnected&&DS.getCurrentChatScope?.()?.key===scope.key;
    const call=(action,extra={})=>new Promise(resolve=>{try{chrome.runtime.sendMessage({type:"DSQ_NATIVE_MEMORY_FOLDERS",conversationId:id,action,...extra},r=>{if(chrome.runtime.lastError)resolve(null);else resolve(r);});}catch{resolve(null);}});
    const search=document.createElement("input");search.type="search";search.placeholder="Search loaded Memories";search.setAttribute("aria-label","Search Memories");
    const filter=document.createElement("select");filter.setAttribute("aria-label","Memory folder");
    const assign=document.createElement("button");assign.type="button";assign.textContent="Move selected to folder…";
    const select=document.createElement("button");select.type="button";select.textContent="Select matching";
    const list=document.createElement("div"),status=document.createElement("p");status.setAttribute("role","status");panel.append(search,filter,select,assign,status,list);
    let folders={},ready=false,folderSaving=false;const rows=()=>getNewMemoryCardRows(manager).filter(r=>/^MemoryManagerCard-[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}(?:\.[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})?$/i.test(r.nativeId));
    const blocked=()=>!ready||folderSaving||!current()||deleting||checkingPins||pinningSelected||loadingMoreMemories||scanningPinnedOrder||applyingPinnedOrder||importingMemories;
    list.style.cssText="max-height:240px;overflow:auto;overflow-wrap:anywhere";
    const matches=()=>rows().filter(r=>(!search.value.trim()||r.rawText.toLowerCase().includes(search.value.trim().toLowerCase()))&&(filter.value==="all"||filter.value==="none"&&!folders[r.nativeId]||filter.value==="folder:"+folders[r.nativeId]));
    function render(){if(!current())return;const old=filter.value;filter.replaceChildren(new Option("All folders","all"),new Option("Uncategorized","none"),...[...new Set(Object.values(folders))].filter(v=>typeof v==="string"&&v).sort().map(v=>new Option(v,"folder:"+v)));if([...filter.options].some(o=>o.value===old))filter.value=old;const found=matches();list.replaceChildren();for(const r of found.slice(0,50)){const p=document.createElement("p");p.textContent=(folders[r.nativeId]||"Uncategorized")+" — "+r.rawText;list.append(p);}status.textContent=found.length+" matching loaded Memories"+(found.length>50?" · first 50 previewed":"");}
    search.oninput=render;filter.onchange=render;select.onclick=()=>{if(blocked())return;selectedMemories=new Set(matches().map(memoryKey));updateToolbar(manager);};
    assign.onclick=async()=>{if(blocked())return;const ids=rows().filter(r=>selectedMemories.has(memoryKey(r))).map(r=>r.nativeId);if(!ids.length){status.textContent="Select verified Memory cards first.";return;}const name=window.prompt("Folder name (empty removes the folder)","");if(name===null||!current())return;assign.disabled=true;folderSaving=true;const reply=await call("assign",{ids,folder:name});folderSaving=false;if(!current())return;assign.disabled=false;if(!reply?.ok){status.textContent=reply?.error||"Could not confirm folder save.";return;}folders=reply.folders||{};render();};
    assign.disabled=true;select.disabled=true;void call("read").then(reply=>{if(!current())return;if(!reply?.ok){status.textContent="Local folder storage unavailable.";return;}folders=reply.folders||{};ready=true;assign.disabled=false;select.disabled=false;render();});
  }

  function makeToolbar(manager) {
    const toolbar = document.createElement("div");
    toolbar.id = "ds-memory-bulk-toolbar";
    toolbar.className = "ds-memory-bulk-toolbar";
    DS.setSafeMarkup(toolbar, `
      <div class="ds-memory-bulk-meta">
        <button type="button" class="ds-memory-tools-toggle" aria-expanded="true" aria-controls="ds-memory-bulk-actions">Hide QoL tools</button>
        <span class="ds-memory-selected-count">0 selected</span>
        <span class="ds-memory-manager-version" title="Detected from the native controls">Memory UI: detecting…</span>
        <span class="ds-memory-bulk-status" aria-live="polite"></span>
      </div>
      <div class="ds-memory-bulk-actions" id="ds-memory-bulk-actions">
        <button type="button" class="ds-memory-select-all">Select all</button>
        <button type="button" class="ds-memory-select-unpinned">Select unpinned</button>
        <button type="button" class="ds-memory-invert">Invert</button>
        <button type="button" class="ds-memory-clear">Clear</button>
        <button type="button" class="ds-memory-pin-selected" disabled>Pin selected</button>
        <button type="button" class="ds-memory-keep-selected" disabled>Keep selected</button>
        <button type="button" class="ds-memory-load-all">Load all memories</button>
        <button type="button" class="ds-memory-export-all">Export all</button>
        <button type="button" class="ds-memory-folders">Folders & search</button>
        <button type="button" class="ds-memory-quality-review" aria-expanded="false">Review quality</button>
        <button type="button" class="ds-memory-message-drafts">Memories from messages</button>
        <button type="button" class="ds-memory-consolidate" disabled>Consolidate selected</button>
        <button type="button" class="ds-memory-layout-report">Copy layout report</button>
        <button type="button" class="ds-memory-export-selected" disabled>Export selected</button>
        <button type="button" class="ds-memory-import-json">Import JSON</button>
        <button type="button" class="ds-memory-packs">Memory packs</button>
        <button type="button" class="ds-memory-reorder-pinned">Reorder pinned</button>
        <button type="button" class="ds-memory-delete-selected" disabled>Delete selected</button>
        ${DS.state.settings?.enableMemoryVault ? `<button type="button" class="ds-memory-vault-archive" disabled>Archive selected</button>` : ""}
      </div>
      <small class="ds-memory-native-lifecycle" hidden>SpicyChat starts automatic memories when a chat outgrows its context, then reviews them about every 15 exchanges. Pinned and manually added memories are kept.</small>
      <div class="ds-memory-folder-panel" hidden></div>
      <div class="ds-memory-quality-panel" hidden aria-live="polite"></div>
      <div class="ds-memory-pinned-order" hidden></div>
      ${DS.state.settings?.enableMemoryVault ? `<div id="ds-memory-vault-panel" class="ds-memory-vault-panel"></div>` : ""}
    `);

    toolbar.querySelector(".ds-memory-folders")?.addEventListener("click",()=>{const panel=toolbar.querySelector(".ds-memory-folder-panel");if(!panel.hidden){panel.hidden=true;return;}openNativeMemoryFolders(getManager()||manager,panel);});
    toolbar.querySelector(".ds-memory-tools-toggle")?.addEventListener("click", () => {
      memoryToolsCollapsed = !(memoryToolsCollapsed ?? defaultMemoryToolsCollapsed());
      memoryToolsChoiceChanged = true;
      applyMemoryToolsCollapse(toolbar);
      try { chrome.storage.local.set({ [MEMORY_TOOLS_COLLAPSED_KEY]: memoryToolsCollapsed }); } catch {}
    });
    applyMemoryToolsCollapse(toolbar);

    toolbar.querySelector(".ds-memory-select-all")?.addEventListener("click", () => {
      // Read the current native cards when clicked, not a stale React root.
      const current = getManager() || manager;
      const rows = getMemoryRows(current);
      selectedMemories = new Set(rows.map(memoryKey));
      updateToolbar(current);
      if (!rows.length) setStatus("No selectable memories are loaded. Clear any filters or load more memories first.");
    });

    toolbar.querySelector(".ds-memory-select-unpinned")?.addEventListener("click", () => {
      selectOnlyUnpinnedMemories().catch(error => {
        checkingPins = false;
        setStatus(`Pin check failed: ${error?.message || error}`, "error");
        updateToolbar(manager);
      });
    });

    toolbar.querySelector(".ds-memory-invert")?.addEventListener("click", () => {
      const next = new Set();
      for (const item of getMemoryRows(manager)) {
        const key = memoryKey(item);
        if (!selectedMemories.has(key)) next.add(key);
      }
      selectedMemories = next;
      updateToolbar(manager);
    });

    toolbar.querySelector(".ds-memory-clear")?.addEventListener("click", () => {
      selectedMemories.clear();
      setStatus("");
      updateToolbar(manager);
    });

    toolbar.querySelector(".ds-memory-pin-selected")?.addEventListener("click", () => {
      pinSelectedMemories().catch(error => {
        pinningSelected = false;
        setStatus(`Pinning failed: ${error?.message || error}`, "error");
        updateToolbar(manager);
      });
    });

    toolbar.querySelector(".ds-memory-keep-selected")?.addEventListener("click", () => {
      keepSelectedInContextKeeper().catch(error => {
        setStatus(`Context Keeper failed: ${error?.message || error}`, "error");
        updateToolbar(manager);
      });
    });

    toolbar.querySelector(".ds-memory-load-all")?.addEventListener("click", () => {
      loadAllMemories(manager).catch(error => {
        loadingMoreMemories = false;
        setStatus(`Memory loading failed: ${error?.message || error}`, "error");
        updateToolbar(manager);
      });
    });

    toolbar.querySelector(".ds-memory-export-all")?.addEventListener("click", () => {
      exportMemories({ selectedOnly: false }).catch(error => setStatus(`Export failed: ${error?.message || error}`, "error"));
    });

    toolbar.querySelector(".ds-memory-quality-review")?.addEventListener("click", event => {
      const panel = toolbar.querySelector(".ds-memory-quality-panel");
      if (!panel) return;
      panel.hidden = !panel.hidden;
      event.currentTarget.setAttribute("aria-expanded", String(!panel.hidden));
      if (!panel.hidden) reviewLoadedMemoryQuality(getManager() || manager, panel);
    });

    toolbar.querySelector(".ds-memory-message-drafts")?.addEventListener("click", () => openMemoryDraftReview("messages"));
    toolbar.querySelector(".ds-memory-consolidate")?.addEventListener("click", () => openMemoryDraftReview("memories"));

    toolbar.querySelector(".ds-memory-layout-report")?.addEventListener("click", () => {
      copyTextToClipboard(sanitizedMemoryUiReport(manager)).then(ok => setStatus(ok
        ? "Copied a layout report without memory text or chat data."
        : "Could not copy the layout report.", ok ? "ok" : "error"));
    });

    toolbar.querySelector(".ds-memory-export-selected")?.addEventListener("click", () => {
      exportMemories({ selectedOnly: true }).catch(error => setStatus(`Export failed: ${error?.message || error}`, "error"));
    });

    toolbar.querySelector(".ds-memory-import-json")?.addEventListener("click", chooseMemoryImportFile);
    toolbar.querySelector(".ds-memory-packs")?.addEventListener("click", () => DS.openMemoryPacksPanel?.());

    toolbar.querySelector(".ds-memory-reorder-pinned")?.addEventListener("click", () => {
      openPinnedOrderEditor(manager).catch(error => {
        scanningPinnedOrder = false;
        applyingPinnedOrder = false;
        setStatus(`Pinned-memory order failed: ${error?.message || error}`, "error");
        updateToolbar(manager);
      });
    });

    toolbar.querySelector(".ds-memory-vault-archive")?.addEventListener("click", () => archiveSelectedMemories().catch(error => { vaultBusy = false; setStatus(`Archive failed: ${error?.message || error}`, "error"); updateToolbar(manager); }));
    refreshMemoryVaultPanel().catch(error => setStatus(`Vault read failed: ${error?.message || error}`, "error"));

    toolbar.querySelector(".ds-memory-delete-selected")?.addEventListener("click", () => {
      deleteSelectedMemories().catch(error => {
        deleting = false;
        setStatus(`Delete failed: ${error?.message || error}`, "error");
        updateToolbar(manager);
      });
    });

    const nativeList = manager.querySelector('[data-testid="MemoryManagerV2-List"]');
    if (nativeList) {
      // Keep QoL controls out of the virtualized native list; React can
      // replace list children after refresh or saving a suggestion.
      nativeList.insertAdjacentElement('beforebegin', toolbar);
      applyMemoryLayout(manager);
      return toolbar;
    }
    const scrollArea = manager.querySelector(".overflow-y-auto") || manager.querySelector("div[class*='overflow-y-auto']");
    if (!scrollArea) return null;

    const nativeToolbar = scrollArea.firstElementChild;
    // The redesigned list starts directly with memory cards. Inserting after
    // its first child was putting QoL below the first memory.
    if (nativeToolbar?.matches?.('div.group[data-testid][role]')) scrollArea.prepend(toolbar);
    else if (nativeToolbar) nativeToolbar.insertAdjacentElement("afterend", toolbar);
    else scrollArea.prepend(toolbar);
    applyMemoryLayout(manager);

    return toolbar;
  }


  async function copyTextToClipboard(text) {
    const value = String(text || "").trim();
    if (!value) return false;

    try {
      await navigator.clipboard.writeText(value);
      return true;
    } catch {}

    try {
      const area = document.createElement("textarea");
      area.value = value;
      area.setAttribute("readonly", "");
      area.style.position = "fixed";
      area.style.opacity = "0";
      area.style.pointerEvents = "none";
      document.body.appendChild(area);
      area.select();
      const ok = document.execCommand("copy");
      area.remove();
      return !!ok;
    } catch {
      return false;
    }
  }

  function expandedMemoryItem(manager = getManager()) {
    if (!manager) return null;

    const rows = getMemoryRows(manager);
    return rows.find(item => item.trigger?.getAttribute("aria-expanded") === "true") ||
      rows.find(item => item.trigger === lastMemoryMenuTrigger) ||
      null;
  }

  function stripClonedIds(root) {
    if (!root) return;
    root.removeAttribute?.("id");
    root.removeAttribute?.("aria-labelledby");
    root.removeAttribute?.("data-key");
    root.removeAttribute?.("data-collection");
    root.removeAttribute?.("data-react-aria-pressable");
    for (const el of root.querySelectorAll?.("[id], [aria-labelledby], [data-key], [data-collection]") || []) {
      el.removeAttribute("id");
      el.removeAttribute("aria-labelledby");
      el.removeAttribute("data-key");
      el.removeAttribute("data-collection");
      el.removeAttribute("data-react-aria-pressable");
    }
  }

  function decorateCopyMemoryAction() {
    const settings = DS.state?.settings || {};
    const manager = getManager();

    document.querySelectorAll(".ds-memory-copy-menuitem").forEach(item => {
      if (!settings.enabled || !settings.showCopyMemoryAction || !manager || !isVisible(item.closest("[role='menu'], [aria-label='memory options']"))) {
        item.remove();
      }
    });

    if (!settings.enabled || !settings.showCopyMemoryAction || !manager) {
      document.querySelectorAll('.ds-memory-copy-action').forEach(button => button.remove());
      return;
    }

    if (usesNativeMemoryCards(manager)) {
      for (const item of getNewMemoryCardRows(manager)) {
        const host = item.row.querySelector('[data-testid^="MemoryManagerCard-Actions-"]');
        if (!host || host.querySelector('.ds-memory-copy-action')) continue;
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'ds-memory-copy-action';
        button.dataset.dsOwned = '1';
        button.setAttribute('aria-label', 'Copy Memory');
        button.title = 'Copy Memory';
        button.textContent = 'Copy';
        button.addEventListener('click', async event => {
          event.stopPropagation();
          const ok = await copyTextToClipboard(String(item.textNode?.textContent || '').trim());
          setStatus(ok ? 'Memory copied.' : 'Could not copy memory.', ok ? 'ok' : 'error');
        });
        host.appendChild(button);
      }
      return;
    }

    const memory = expandedMemoryItem(manager);
    if (!memory?.rawText) return;

    const menus = getVisibleMemoryActionMenus();
    const menu = menus.length ? menus[menus.length - 1] : null;
    if (!menu) return;

    let copyItem = menu.querySelector(".ds-memory-copy-menuitem");
    if (copyItem) {
      copyItem.dataset.dsMemoryCopyText = memory.rawText;
      return;
    }

    const nativeItem = [...menu.querySelectorAll("[role='menuitem']")].find(isVisible);
    if (!nativeItem) return;

    copyItem = nativeItem.cloneNode(true);
    stripClonedIds(copyItem);
    copyItem.classList.add("ds-memory-copy-menuitem");
    copyItem.dataset.dsMemoryCopyText = memory.rawText;
    copyItem.setAttribute("role", "menuitem");
    copyItem.setAttribute("tabindex", "-1");

    const label = copyItem.querySelector("[data-translate-key]") ||
      copyItem.querySelector("span span") ||
      copyItem.querySelector("span");
    if (label) {
      label.removeAttribute?.("data-translate-key");
      label.textContent = "Copy Memory";
    } else {
      copyItem.textContent = "Copy Memory";
    }

    const svg = copyItem.querySelector("svg");
    if (svg) {
      svg.setAttribute("viewBox", "0 0 24 24");
      svg.setAttribute("width", "18");
      svg.setAttribute("height", "18");
      DS.setSafeSvgMarkup(svg, '<rect width="14" height="14" x="8" y="8" rx="2" ry="2"></rect><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"></path>');
    }

    copyItem.addEventListener("click", async event => {
      event.preventDefault();
      event.stopPropagation();

      const ok = await copyTextToClipboard(copyItem.dataset.dsMemoryCopyText || "");
      if (ok) {
        setStatus("Memory copied.", "ok");
        DS.setQuickStatus?.("Memory copied.");
      } else {
        setStatus("Could not copy memory to the clipboard.", "error");
        DS.setQuickStatus?.("Could not copy memory.");
      }

      const trigger = lastMemoryMenuTrigger;
      if (trigger?.getAttribute("aria-expanded") === "true") {
        try { trigger.click(); } catch {}
      } else {
        try {
          document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", code: "Escape", bubbles: true }));
        } catch {}
      }
    });

    nativeItem.parentElement?.appendChild(copyItem);
  }

  document.addEventListener("pointerdown", event => {
    const trigger = event.target?.closest?.("button[data-slot='trigger'][aria-haspopup='true']");
    const manager = getManager();
    if (!trigger || !manager || !manager.contains(trigger)) return;

    lastMemoryMenuTrigger = trigger;
    setTimeout(() => decorateCopyMemoryAction(), 40);
    setTimeout(() => decorateCopyMemoryAction(), 140);
  }, true);

  function cleanup() {
    document.querySelectorAll("#ds-memory-bulk-toolbar").forEach(el => el.remove());
    document.querySelectorAll(".ds-memory-select-control").forEach(el => el.remove());
    document.querySelectorAll(".ds-memory-row").forEach(row => {
      row.classList.remove("ds-memory-row", "ds-memory-selected");
      delete row.dataset.dsMemoryText;
    });
    selectedMemories.clear();
    deleting = false;
    checkingPins = false;
    pinningSelected = false;
    loadingMoreMemories = false;
    scanningPinnedOrder = false;
    applyingPinnedOrder = false;
    pinnedOrderDraft = [];
    closeMemoryImportPreview();
    lastManager = null;
    lastMemoryMenuTrigger = null;
    document.querySelectorAll(".ds-memory-copy-menuitem, .ds-memory-copy-action").forEach(el => el.remove());
  }

  DS.applyMemoryManagerTools = function applyMemoryManagerTools() {
    const settings = DS.state?.settings || {};
    const manager = getManager();
    const preview = document.getElementById("ds-memory-import-preview");
    if (preview && (!manager || nativeMemorySelectionActive(manager) || !settings.enabled || !settings.enableBulkMemoryManager || importPreviewRoute !== location.pathname)) closeMemoryImportPreview();
    // Nothing to clean up until the manager has actually been opened.
    if (!manager && !lastManager &&
        !document.querySelector("#ds-memory-bulk-toolbar,.ds-memory-select-control,.ds-memory-row,.ds-memory-copy-action,.ds-memory-copy-menuitem")) return;
    if (manager && settings.enabled) {
      rememberObservedMemoryManager(manager);
      applyMemoryLayout(manager);
    }
    const nativeSelecting = nativeMemorySelectionActive(manager);
    const bulkEnabled = !!(settings.enabled && settings.enableBulkMemoryManager && manager && !nativeSelecting);
    if (manager?.querySelector("#ds-memory-bulk-toolbar") && !!manager.querySelector("#ds-memory-vault-panel") !== !!settings.enableMemoryVault) manager.querySelector("#ds-memory-bulk-toolbar")?.remove();
    const copyEnabled = !!(settings.enabled && settings.showCopyMemoryAction && manager);
    const autoLoadEnabled = !!(settings.enabled && settings.memoryAutoLoadAll && manager && !nativeSelecting);

    if (!bulkEnabled) {
      document.querySelectorAll("#ds-memory-bulk-toolbar").forEach(el => el.remove());
      document.querySelectorAll(".ds-memory-select-control").forEach(el => el.remove());
      document.querySelectorAll(".ds-memory-row").forEach(row => {
        row.classList.remove("ds-memory-row", "ds-memory-selected");
        delete row.dataset.dsMemoryText;
      });
      selectedMemories.clear();
      deleting = false;
      checkingPins = false;
      pinningSelected = false;
      if (!autoLoadEnabled) loadingMoreMemories = false;
    }

    if (!copyEnabled) {
      document.querySelectorAll(".ds-memory-copy-menuitem, .ds-memory-copy-action").forEach(el => el.remove());
      lastMemoryMenuTrigger = null;
    }

    if (!bulkEnabled && !copyEnabled && !autoLoadEnabled) {
      lastManager = null;
      return;
    }

    if (lastManager && lastManager !== manager) {
      selectedMemories.clear();
    }
    lastManager = manager;

    if (bulkEnabled) {
      if (!manager.querySelector("#ds-memory-bulk-toolbar")) {
        makeToolbar(manager);
      }

      for (const item of getMemoryRows(manager)) {
        decorateMemoryRow(item);
      }

      updateToolbar(manager);
    }

    if (autoLoadEnabled && !autoLoadedManagers.has(manager)) {
      autoLoadedManagers.add(manager);
      setTimeout(() => {
        if (importingMemories || manager !== getManager()) { autoLoadedManagers.delete(manager); return; }
        const route = location.pathname;
        loadAllMemories(manager, () => location.pathname === route && !!getManager()).catch(error => {
          loadingMoreMemories = false;
          setStatus(`Memory auto-load failed: ${error?.message || error}`, "error");
          updateToolbar(manager);
        });
      }, 80);
    }

    if (copyEnabled) decorateCopyMemoryAction();
  };

  // The general chat observer sometimes classifies the new Memories portal as
  // chat-local work. Attach its QoL controls directly on modal mount instead of
  // waiting for another chat refresh or navigation.
  let memoryUiWakeScheduled = false;
  function wakeMemoryManagerUi() {
    if (memoryUiWakeScheduled) return;
    memoryUiWakeScheduled = true;
    requestAnimationFrame(() => {
      memoryUiWakeScheduled = false;
      if (window.__DSQ_TAB_GATE__?.paused || DS.isQolPausedForTab?.()) return;
      if (!DS.state?.settings?.enabled) return;
      try { DS.applyMemoryManagerTools?.(); }
      catch (error) { console.warn("[SpicyChat QoL] Memory Manager UI refresh failed", error); }
    });
  }

  function relevantMemoryMutation(mutations) {
    const gateSelector = '[data-testid="ChatMemoryManagerCapabilityGate"]';
    const rowsSelector = 'button[data-slot="trigger"][aria-haspopup="true"], [data-testid="ModalConversationMemories-LoadMoreButton"], [data-testid^="MemoryManagerCard-"], [data-testid="MemoryManagerV2-List"], [data-testid="MemoryManagerV2-SelectBar"]';
    for (const mutation of mutations) {
      if (mutation.type !== "childList") continue;
      const target = mutation.target instanceof Element ? mutation.target : null;
      const inGate = target?.closest?.(gateSelector);
      for (const node of mutation.addedNodes) {
        if (!(node instanceof Element)) continue;
        if (node.id === "ds-memory-bulk-toolbar" || node.closest?.("#ds-memory-bulk-toolbar")) continue;
        // Ignore the chat-message subtree entirely. A message mount can be huge,
        // and the Memories portal is a separate node outside those messages.
        if (node.matches?.('div[id^="message-"]') || node.closest?.('div[id^="message-"]')) continue;
        if (node.matches(gateSelector) ||
            (!inGate && node.childElementCount <= 24 && node.querySelector?.(gateSelector))) return true;
        if (inGate &&
            (node.matches(rowsSelector) || node.querySelector?.(rowsSelector))) return true;
      }
      for (const node of mutation.removedNodes) {
        if (!(node instanceof Element)) continue;
        if (node.matches?.('#ds-memory-bulk-toolbar, .ds-memory-layout-toggle, [data-testid="ChatMemoryManagerCapabilityGate"], [data-testid^="MemoryManagerCard-"], [data-testid="MemoryManagerV2-SelectBar"]') ||
            (!inGate && node.childElementCount <= 24 && node.querySelector?.(gateSelector))) return true;
      }
    }
    return false;
  }

  // Reuse the runtime's existing page observer. A second document-wide
  // MutationObserver doubles record delivery even when Memories is closed.
  // The main observer calls this predicate only for native DOM changes.
  DS.memoryManagerMutationsRelevant = relevantMemoryMutation;
  DS.wakeMemoryManagerUi = wakeMemoryManagerUi;
})();

}
