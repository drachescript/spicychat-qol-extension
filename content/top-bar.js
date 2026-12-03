if (!window.__DSQ_TAB_GATE__?.paused) {
(() => {
  "use strict";

  const DS = window.DragonScriptQoL;

  // Use the verified persistent header structure, not global text matching.
  // Rules survive React remounts; no DOM observer or polling is required.
  const headerControls = '[data-testid="NavigationHeader"][data-page-spinner-header="true"] > div:has(> a[data-testid="UserAccountLink"])';
  const nativeHeaderRules = {
    language: `${headerControls} > div:has([data-testid="LocaleSelector"])`,
    notifications: `${headerControls} > div[data-announcekit-mode]:has(> button[aria-label="notifications"])`,
    theme: `${headerControls} > button[data-testid="NavigationHeader-ThemeButton"]`
  };
  let visibilitySignature = "";
  DS.syncNativeTopBarVisibility = function () {
    const s = DS.state?.settings || {};
    const rules = [s.hideTopBarLanguage, s.hideTopBarNotifications, s.hideTopBarTheme];
    const active = !!s.enabled && !!DS.state?.persistedSettingsReady && CSS.supports?.("selector(:has(*))");
    const css = active ? Object.values(nativeHeaderRules).filter((_, i) => rules[i]).join(",\n") : "";
    const styleId = "ds-qol-native-header-visibility";
    let style = document.getElementById(styleId);
    if (css === visibilitySignature && (!css || style)) return;
    visibilitySignature = css;
    if (!css) { style?.remove(); return; }
    if (!style) { style = document.createElement("style"); style.id = styleId; (document.head || document.documentElement).appendChild(style); }
    style.textContent = `${css} {display:none!important}`;
  };

  function coveredNativeHeaderItem(reason) {
    if (!visibilitySignature) return false;
    // Only skip legacy discovery when the precise verified element exists.
    return !!document.querySelector(nativeHeaderRules[reason]);
  }

  function cleanText(value) {
    return String(value || "")
      .replace(/\s+/g, " ")
      .trim();
  }

  function isVisible(el) {
    if (!el) return false;

    const rect = el.getBoundingClientRect();
    const style = getComputedStyle(el);

    return (
      rect.width > 0 &&
      rect.height > 0 &&
      style.display !== "none" &&
      style.visibility !== "hidden"
    );
  }

  function hideTopBarElement(el, reason) {
    if (!el) return;
    DS.hideElement?.(el, reason === "notifications" ? "notifications" : `topbar:${reason}`);
  }

  function unhideNotificationVisibility() {
    const settings = DS.state?.settings || {};
    if (settings.hideNotifications || settings.hideTopBarNotifications) return;
    DS.qsa("[data-ds-reason='notifications']").forEach(el => DS.unhideElement?.(el));

    // v0.2.16 and earlier could leave the old `topbar:notifications`
    // reason behind. Clean it once, then stay on the single canonical
    // `notifications` reason so the two modules cannot ping-pong it.
    if (!DS.state.notificationReasonMigrationDone) {
      DS.qsa("[data-ds-reason='topbar:notifications']").forEach(el => DS.unhideElement?.(el));
      DS.state.notificationReasonMigrationDone = true;
    }
  }
  DS.unhideNotificationVisibility = unhideNotificationVisibility;

  function unhideTopBarReason(reason) {
    if (reason === "notifications") {
      unhideNotificationVisibility();
      return;
    }

    DS.qsa(`[data-ds-reason='topbar:${reason}']`).forEach(el => DS.unhideElement?.(el));
  }

  function findAvatarPill() {
    return (
      document.querySelector("a[aria-label='avatar'][href='/profile']") ||
      document.querySelector("a[aria-label='avatar'][href*='/profile']") ||
      DS.qsa("a[aria-label='avatar']").find(a => {
        try {
          const url = new URL(a.getAttribute("href") || "", location.origin);
          return url.pathname === "/profile";
        } catch {
          return false;
        }
      }) ||
      null
    );
  }

  function findTopBarControls() {
    const avatar = findAvatarPill();

    if (avatar) {
      let node = avatar.parentElement;

      for (let i = 0; node && i < 8; i++, node = node.parentElement) {
        if (node === document.body || node.id === "root") break;

        const hasTopBarStuff =
          node.querySelector("[data-testid='LocaleSelector']") ||
          node.querySelector("button[aria-label='notifications']") ||
          node.querySelector("button[aria-label='theme']") ||
          node.querySelector("button[aria-label='Globe-button']");

        if (hasTopBarStuff && node.children.length <= 8) return node;
      }
    }

    const locale = document.querySelector("[data-testid='LocaleSelector']");

    if (locale) {
      let node = locale.parentElement;

      for (let i = 0; node && i < 8; i++, node = node.parentElement) {
        if (node === document.body || node.id === "root") break;

        const hasAvatar = !!node.querySelector("a[aria-label='avatar']");
        const hasTheme = !!node.querySelector("button[aria-label='theme']");

        if ((hasAvatar || hasTheme) && node.children.length <= 8) return node;
      }
    }

    return null;
  }

  function directTopBarChild(el) {
    if (!el) return null;

    const controls = findTopBarControls();
    if (!controls) return el;

    let node = el;
    let child = el;

    while (node && node.parentElement && node.parentElement !== controls) {
      node = node.parentElement;
      child = node;

      if (node === document.body || node.id === "root") break;
    }

    if (node?.parentElement === controls) return node;
    if (child?.parentElement === controls) return child;

    return el;
  }

  function findLanguageItem() {
    const locale = document.querySelector("[data-testid='LocaleSelector']");
    if (locale) return directTopBarChild(locale);

    const globe = document.querySelector("button[aria-label='Globe-button']");
    return globe ? directTopBarChild(globe) : null;
  }

  function findNotificationItem() {
    const button = document.querySelector("button[aria-label='notifications']");
    if (button) return directTopBarChild(button);

    const badge = document.querySelector("[data-announcekit-mode], .announcekit-widget-badge");
    return badge ? directTopBarChild(badge) : null;
  }

  function findThemeItem() {
    const button = document.querySelector("button[aria-label='theme']");
    return button ? directTopBarChild(button) : null;
  }

  function rememberOriginalPill(pill) {
    if (!pill) return;
    const label = findPillTextElement(pill);
    if (!label) return;

    const current = cleanText(label.textContent);
    const applied = cleanText(pill.dataset.dsTopbarAppliedText || "");
    const nativeChanged = pill.dataset.dsTopbarMutated === "1" && applied && current && current !== applied;
    if (!pill.dataset.dsTopbarOriginalText || pill.dataset.dsTopbarMutated !== "1" || nativeChanged) {
      if (current) pill.dataset.dsTopbarOriginalText = current;
    }
  }

  function findPillTextElement(pill) {
    if (!pill) return null;

    const candidates = DS.qsa("p, span", pill)
      .filter(isVisible)
      .filter(el => cleanText(el.textContent))
      .sort((a, b) => {
        const ar = a.getBoundingClientRect();
        const br = b.getBoundingClientRect();

        return br.left - ar.left || cleanText(b.textContent).length - cleanText(a.textContent).length;
      });

    return candidates[0] || null;
  }

  function restoreProfilePill(pill) {
    if (!pill) return;

    if (pill.dataset.dsReason === "topbar:profile-pill") {
      DS.unhideElement?.(pill);
    }

    const label = findPillTextElement(pill);
    const original = pill.dataset.dsTopbarOriginalText;

    if (label && original && pill.dataset.dsTopbarMutated === "1" && cleanText(label.textContent) !== original) {
      label.textContent = original;
    }

    delete pill.dataset.dsTopbarMutated;
    delete pill.dataset.dsTopbarAppliedText;
  }

  function getActiveSavedPersonaName() {
    const personas = DS.cleanPersonas?.(DS.state?.savedPersonas || []) || [];

    const active =
      personas.find(persona => persona.active || persona.selected || persona.isDefault) ||
      personas[0];

    return cleanText(active?.name || active?.label || active?.id || "");
  }

  function getPersonaNameFromOpenPicker() {
    const picker = DS.findNativePersonaPicker?.();
    if (!picker) return "";
    const checked = DS.qsa("input[type='radio']:checked", picker)
      .map(input => {
        const label =
          input.closest("label") ||
          (input.id ? document.querySelector(`label[for='${CSS.escape(input.id)}']`) : null);

        if (!label) return "";

        const nativeName = cleanText(label.querySelector('[data-testid="PersonaCard-Name"]')?.textContent);
        if (nativeName) return nativeName;
        const texts = DS.qsa("p, span, h1, h2, h3", label)
          .map(el => cleanText(el.textContent))
          .filter(Boolean)
          .filter(text => text.length <= 80)
          .filter(text => !/^(default|yes|no|back|manage personas)$/i.test(text))
          .filter(text => !/don't show|dont show|chat with/i.test(text));

        return texts[0] || cleanText(label.textContent);
      })
      .find(Boolean);

    return cleanText(checked || "");
  }

  function getTopBarPersonaName() {
    return (
      DS.readNativeActivePersona?.()?.name ||
      getPersonaNameFromOpenPicker() ||
      getActiveSavedPersonaName() ||
      "Default"
    );
  }

  function setProfilePillText(pill, text) {
    if (!pill) return;
    const label = findPillTextElement(pill);
    if (!label) return;

    rememberOriginalPill(pill);
    const wanted = cleanText(text) || "Default";
    if (cleanText(label.textContent) !== wanted) label.textContent = wanted;
    if (pill.dataset.dsTopbarMutated !== "1") pill.dataset.dsTopbarMutated = "1";
    if (pill.dataset.dsTopbarAppliedText !== wanted) pill.dataset.dsTopbarAppliedText = wanted;
    if (pill.title !== wanted) pill.title = wanted;
  }

  function applyProfilePillMode() {
    const settings = DS.state?.settings || {};
    const mode = settings.topBarProfilePillMode || "normal";
    const pill = findAvatarPill();

    if (!pill) return;

    if (mode === "normal" && pill.dataset.dsTopbarMutated !== "1" && pill.dataset.dsReason !== "topbar:profile-pill") return;
    rememberOriginalPill(pill);

    if (mode === "hide") {
      hideTopBarElement(pill, "profile-pill");
      return;
    }

    if (pill.dataset.dsReason === "topbar:profile-pill") DS.unhideElement?.(pill);

    if (mode === "normal") {
      restoreProfilePill(pill);
      return;
    }

    if (mode === "custom") {
      const custom = cleanText(settings.topBarProfilePillCustomText || "");
      if (custom) setProfilePillText(pill, custom);
      else restoreProfilePill(pill);
      return;
    }

    if (mode === "persona") {
      const persona = getTopBarPersonaName();
      const text = settings.topBarProfilePillPersonaPrefix === false
        ? persona
        : `Persona: ${persona}`;
      setProfilePillText(pill, text);
    }
  }

  DS.applyTopBarCleanup = function applyTopBarCleanup() {
    const settings = DS.state?.settings || {};

    DS.syncNativeTopBarVisibility();
    if (!settings.enabled) {
      unhideTopBarReason("language");
      unhideTopBarReason("notifications");
      unhideTopBarReason("theme");
      unhideTopBarReason("profile-pill");
      restoreProfilePill(findAvatarPill());
      return;
    }

    if (settings.hideTopBarLanguage) {
      if (!coveredNativeHeaderItem("language")) hideTopBarElement(findLanguageItem(), "language");
    } else {
      unhideTopBarReason("language");
    }

    if (settings.hideTopBarNotifications) {
      if (!coveredNativeHeaderItem("notifications")) hideTopBarElement(findNotificationItem(), "notifications");
    } else {
      unhideTopBarReason("notifications");
    }

    if (settings.hideTopBarTheme) {
      if (!coveredNativeHeaderItem("theme")) hideTopBarElement(findThemeItem(), "theme");
    } else {
      unhideTopBarReason("theme");
    }

    applyProfilePillMode();
  };
})();

}
