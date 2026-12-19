if (!window.__DSQ_TAB_GATE__?.paused) {
(() => {
  "use strict";

  const DS = window.DragonScriptQoL;
  if (!DS) return;

  const BUTTON_ID = "ds-android-qol-menu-button";
  const MENU_ID = "ds-android-qol-menu";

  function displayMode() {
    try {
      if (window.matchMedia?.("(display-mode: window-controls-overlay)")?.matches) return "window-controls-overlay";
      if (window.matchMedia?.("(display-mode: standalone)")?.matches) return "standalone";
      if (window.matchMedia?.("(display-mode: minimal-ui)")?.matches) return "minimal-ui";
      if (window.matchMedia?.("(display-mode: fullscreen)")?.matches) return "fullscreen";
    } catch {}
    return "browser";
  }

  function environment() {
    const ua = String(navigator.userAgent || "");
    const android = /Android/i.test(ua);
    const webview = android && (
      /;\s*wv\)/i.test(ua) ||
      /Version\/4\.0.*Chrome\/\d+.*Mobile Safari/i.test(ua) ||
      /\bwv\b/i.test(ua)
    );
    const mode = displayMode();
    const installedApp = mode !== "browser" || navigator.standalone === true;
    const firefox = /Firefox\/|FxiOS\//i.test(ua);
    const waterfox = /Waterfox/i.test(ua);
    const opera = /\bOPR\//i.test(ua);
    const chromium = /Chrome\//i.test(ua) && !firefox && !waterfox;
    return { android, webview, installedApp, displayMode: mode, firefox, waterfox, opera, chromium, ua };
  }

  function modeActive(settings) {
    const env = environment();
    switch (String(settings.androidAppControlsMode || "auto")) {
      case "always": return true;
      case "android": return env.android;
      case "off": return false;
      default: return env.webview;
    }
  }

  function controlsActive(settings) {
    // The compact menu checkbox is an explicit user choice. Older builds still
    // let Auto/WebView detection veto that choice on desktop Firefox/Chrome or
    // normal Firefox Android, which made the button appear to be broken. Keep
    // Never as the one hard-off mode; otherwise an explicitly enabled compact
    // menu is allowed in any supported SpicyChat browser environment.
    if (String(settings.androidAppControlsMode || "auto") === "off") return false;
    if (settings.androidTopBarMenu) return true;
    return modeActive(settings);
  }

  function closeMenu() {
    document.getElementById(MENU_ID)?.remove();
    document.getElementById(BUTTON_ID)?.setAttribute("aria-expanded", "false");
  }

  function actionButton(label, title, handler) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "ds-android-qol-menu-item";
    button.textContent = label;
    button.title = title || label;
    button.addEventListener("click", event => {
      event.preventDefault();
      event.stopPropagation();
      closeMenu();
      try { handler(); } catch (error) { DS.setQuickStatus?.(`Could not run ${label}.`); }
    });
    return button;
  }

  function shortOocLabel(template, index) {
    const name = String(template?.name || "").replace(/\s+/g, " ").trim();
    if (name) return name.length > 34 ? `${name.slice(0, 31)}…` : name;
    return `OOC ${index + 1}`;
  }

  function appendOocActions(menu, templates = DS.getOocTemplates?.() || []) {

    // One preset should be one tap on mobile/compact controls. A chooser only
    // adds friction when there is nothing to choose from.
    if (templates.length <= 1) {
      menu.appendChild(actionButton(
        "OOC",
        templates[0]?.name ? `Insert ${templates[0].name}` : "Insert OOC template",
        () => DS.insertOocTemplate?.(0)
      ));
      return;
    }

    const group = document.createElement("div");
    group.className = "ds-android-qol-ooc-group";

    const title = document.createElement("div");
    title.className = "ds-android-qol-menu-label";
    title.textContent = `OOC · ${templates.length} presets`;
    group.appendChild(title);

    templates.forEach((template, index) => {
      group.appendChild(actionButton(
        shortOocLabel(template, index),
        `Insert ${template?.name || `OOC ${index + 1}`}`,
        () => {
          // Match the displayed preset, not a stale index if sync reordered it.
          const current = DS.getOocTemplates?.() || [];
          const match = current.findIndex(item => item.id === template.id && item.text === template.text);
          if (match < 0) { DS.setQuickStatus?.("OOC presets changed. Reopen the menu."); return; }
          DS.insertOocTemplate?.(match);
        }
      ));
    });

    menu.appendChild(group);
  }

  function formattingGroup(menu) {
    const group = document.createElement("div");
    group.className = "ds-android-qol-format-group";
    const title = document.createElement("div");
    title.className = "ds-android-qol-menu-label";
    title.textContent = "Formatting";
    group.appendChild(title);

    const row = document.createElement("div");
    row.className = "ds-android-qol-format-row";
    const formats = [
      ["*", "*", "*"],
      ["**", "**", "**"],
      ['"', '"', '"'],
      ["( )", "(", ")"],
      ["`", "`", "`"]
    ];
    formats.forEach(([label, before, after]) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "ds-android-qol-format-button";
      button.textContent = label;
      button.addEventListener("click", event => {
        event.preventDefault();
        event.stopPropagation();
        closeMenu();
        DS.wrapComposerText?.(before, after);
      });
      row.appendChild(button);
    });
    group.appendChild(row);
    menu.appendChild(group);
  }

  async function openPersona() {
    if (typeof DS.openPersonaPicker === "function") {
      await DS.openPersonaPicker();
      return;
    }
    const dropdown = document.querySelector('button[aria-label="chat-dropdown"]');
    DS.realClick?.(dropdown);
  }

  function openModelPicker() {
    const header = document.querySelector('button[aria-label="chat-dropdown"]')?.closest("div.flex")?.parentElement || document;
    const model = header.querySelector?.('button[aria-label="Sparkles-button"]') || document.querySelector('button[aria-label="Sparkles-button"]');
    if (model) DS.realClick?.(model) || model.click();
    else DS.setQuickStatus?.("Could not find the model picker.");
  }

  function positionMenu(menu, button) {
    const rect = button.getBoundingClientRect();
    const viewport = window.visualViewport;
    const top = viewport?.offsetTop || 0, leftEdge = viewport?.offsetLeft || 0;
    const width = viewport?.width || window.innerWidth, height = viewport?.height || window.innerHeight;
    const below = Math.max(0, top + height - rect.bottom - 14);
    const above = Math.max(0, rect.top - top - 14);
    const useAbove = below < 180 && above > below;
    menu.style.maxHeight = `${Math.max(64, Math.min(520, useAbove ? above : below))}px`;
    menu.style.width = `${Math.max(120, Math.min(280, width - 16))}px`;
    const menuRect = menu.getBoundingClientRect();
    menu.style.left = `${Math.max(leftEdge+8, Math.min(leftEdge+width-menuRect.width-8, rect.right-menuRect.width))}px`;
    menu.style.top = `${Math.max(top+8, useAbove ? rect.top-menuRect.height-6 : rect.bottom+6)}px`;
  }

  async function refreshMenuOoc(menu, button, slot) {
    const route = location.pathname;
    const before = DS.state?.settings?.oocTemplates;
    try {
      const key = DS.settingStorageKey("oocTemplates");
      const saved = await DS.storageGet([key, DS.OOC_TEMPLATES_KEY]);
      if (!menu.isConnected || route !== location.pathname || DS.state?.settings?.oocTemplates !== before) return;
      const value = Array.isArray(saved[key]) ? saved[key] : saved[DS.OOC_TEMPLATES_KEY];
      if (Array.isArray(value)) {
        const templates = DS.normalizeOocTemplates(value);
        DS.state.settings.oocTemplates = templates;
        if (DS.state.persistedSettings) DS.state.persistedSettings.oocTemplates = templates;
        slot.replaceChildren(); appendOocActions(slot, templates);
        positionMenu(menu, button);
      }
    } catch { /* Keep the already loaded presets if storage is unavailable. */ }
  }

  function buildMenu(button) {
    closeMenu();
    const s = DS.state?.settings || {};
    const menu = document.createElement("div");
    menu.id = MENU_ID;
    menu.className = "ds-android-qol-menu";

    let oocSlot = null;
    if (s.androidTopBarOoc !== false) {
      oocSlot = document.createElement("div");
      oocSlot.className = "ds-android-qol-ooc-slot";
      appendOocActions(oocSlot);
      menu.append(oocSlot);
    }
    if (s.androidTopBarAsterisk !== false) {
      menu.appendChild(actionButton("* Action", "Wrap the composer selection in asterisks", () => DS.wrapComposerText?.("*", "*")));
    }
    if (s.androidTopBarFormatting !== false) formattingGroup(menu);
    if (s.androidTopBarTranslation && s.enableTranslation) {
      menu.appendChild(actionButton("Translate", "Translate visible messages", () => DS.translateVisibleMessages?.()));
    }
    if (s.androidTopBarScroll !== false) {
      menu.appendChild(actionButton("↑ Top", "Scroll chat to top", () => DS.scrollChatToTop?.()));
      menu.appendChild(actionButton("↓ Bottom", "Scroll chat to bottom", () => DS.scrollChatToBottom?.()));
    }
    const longChat = DS.createChatWindowMenu?.(closeMenu);
    if (longChat) {
      menu.appendChild(longChat);
      longChat.addEventListener("toggle", () => {
        if (!menu.isConnected || !button.isConnected) return;
        positionMenu(menu, button);
        if (longChat.open) longChat.scrollIntoView({ block: "nearest" });
      });
    }
    if (s.androidTopBarPersona !== false) {
      menu.appendChild(actionButton("Persona", "Open Change Persona", () => { openPersona(); }));
    }
    if ((s.enableConversationStyleProfiles || s.enableStoryDashboard) && typeof DS.openStoryStyleChooser === "function") {
      if (s.enableConversationStyleProfiles) menu.appendChild(actionButton("Conversation style", "Open conversation-specific style settings", () => DS.openConversationStyle?.()));
      if (s.enableStoryDashboard) menu.appendChild(actionButton("Story Dashboard", "Open conversation story tools", () => DS.openStoryDashboard?.()));
    }
    if (DS.hasCustomPictures?.() && typeof DS.openCustomPicturesMenu === "function") {
      menu.appendChild(actionButton("Custom Pictures", "Open enabled custom picture tools", () => {
        Promise.resolve(DS.openCustomPicturesMenu()).catch(() => DS.setQuickStatus?.("Could not open Custom Pictures."));
      }));
    }
    if (s.androidTopBarModel !== false) {
      menu.appendChild(actionButton("Model", "Open model picker", openModelPicker));
    }

    document.body.appendChild(menu);
    positionMenu(menu, button);
    button.setAttribute("aria-expanded", "true");
    if (oocSlot) void refreshMenuOoc(menu, button, oocSlot);
  }

  // The mobile compact control must live in the same chat-header action row
  // as the native Like/Rating button, immediately to its left. We only move
  // it during the normal chat UI pass (route/settings/React header remount),
  // not in a repeating layout or geometry-measuring timer.
  function compactMenuAnchor() {
    const rating = document.querySelector('button[aria-label="ThumbsUp-button"]');
    if (rating?.parentElement) {
      return { host: rating.parentElement, before: rating, anchor: "rating" };
    }

    const dropdown = document.querySelector('button[aria-label="chat-dropdown"]');
    const wrapper = dropdown?.closest?.("div.relative") || dropdown?.parentElement || null;
    if (wrapper?.parentElement) {
      return { host: wrapper.parentElement, before: wrapper, anchor: "dropdown" };
    }
    return null;
  }

  function ensureButton() {
    const placement = compactMenuAnchor();
    if (!placement) return;

    let button = document.getElementById(BUTTON_ID);
    if (!button) {
      button = document.createElement("button");
      button.id = BUTTON_ID;
      button.type = "button";
      button.className = "ds-android-qol-menu-button";
      button.textContent = "QoL";
      button.title = "SpicyChat QoL compact controls";
      button.setAttribute("aria-label", "SpicyChat QoL compact menu");
      button.setAttribute("aria-haspopup", "menu");
      button.setAttribute("aria-expanded", "false");
      button.dataset.dsOwned = "1";
      button.addEventListener("click", event => {
        event.preventDefault();
        event.stopPropagation();
        if (document.getElementById(MENU_ID)) closeMenu();
        else buildMenu(button);
      });
    }

    // Repair an existing compact control as well as newly created controls.
    if (button.textContent !== "QoL") button.textContent = "QoL";

    // Preserve the same button and its click handler on React remounts; do not
    // leave an orphaned button in the old action row or create duplicates.
    if (button.parentElement !== placement.host || button.nextElementSibling !== placement.before) {
      placement.host.insertBefore(button, placement.before);
    }
    button.dataset.dsMenuAnchor = placement.anchor;
    DS.refreshCustomPictureControl?.();
  }

  function cleanup() {
    closeMenu();
    document.getElementById(BUTTON_ID)?.remove();
    document.documentElement.classList.remove("ds-android-app-controls-active", "ds-android-hide-composer-shortcuts");
    DS.state.androidAppControlsWasActive = false;
  }

  DS.getRuntimeEnvironment = environment;
  DS.getAndroidEnvironment = environment;
  DS.isAndroidAppControlsActive = function isAndroidAppControlsActive() {
    const s = DS.state?.settings || {};
    return !!s.enabled && controlsActive(s);
  };

  DS.applyAndroidAppControls = function applyAndroidAppControls() {
    const s = DS.state?.settings || {};
    const active = !!s.enabled && !!DS.isSingleChatPage?.() && controlsActive(s);
    if (!active) {
      if (DS.state.androidAppControlsWasActive) cleanup();
      return;
    }

    DS.state.androidAppControlsWasActive = true;
    DS.setClassState?.(document.documentElement, "ds-android-app-controls-active", true);
    DS.setClassState?.(document.documentElement, "ds-android-hide-composer-shortcuts", !!s.androidTopBarMenu && s.androidHideComposerShortcuts !== false);

    if (s.androidTopBarMenu) ensureButton();
    else {
      closeMenu();
      document.getElementById(BUTTON_ID)?.remove();
    }
  };

  DS.removeAndroidAppControls = cleanup;

  document.addEventListener("pointerdown", event => {
    if (!document.getElementById(MENU_ID)) return;
    if (event.target?.closest?.(`#${MENU_ID}, #${BUTTON_ID}`)) return;
    closeMenu();
  }, true);

  document.addEventListener("keydown", event => {
    if (event.key === "Escape") closeMenu();
  }, true);
})();

}
