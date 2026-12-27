if (!window.__DSQ_TAB_GATE__?.paused) {
(() => {
  "use strict";

  const DS = window.DragonScriptQoL;
  if (!DS) return;

  const ROOT_ATTR = "data-ds-chat-bubbles";
  const AI_SHAPE_ATTR = "data-ds-chat-bubble-ai-shape";
  const USER_SHAPE_ATTR = "data-ds-chat-bubble-user-shape";
  const AI_TEXT_MODE_ATTR = "data-ds-chat-bubble-ai-text-mode";
  const USER_TEXT_MODE_ATTR = "data-ds-chat-bubble-user-text-mode";
  const AI_ACTION_MODE_ATTR = "data-ds-chat-bubble-ai-action-mode";
  const USER_ACTION_MODE_ATTR = "data-ds-chat-bubble-user-action-mode";
  const AI_DIALOGUE_MODE_ATTR = "data-ds-chat-bubble-ai-dialogue-mode";
  const USER_DIALOGUE_MODE_ATTR = "data-ds-chat-bubble-user-dialogue-mode";
  const AI_CAT_LAYOUT_ATTR = "data-ds-chat-bubble-ai-cat-layout";
  const USER_CAT_LAYOUT_ATTR = "data-ds-chat-bubble-user-cat-layout";
  const VALID_SHAPES = new Set(["native", "rounded", "square", "speech", "cat", "cloud"]);
  const VALID_TEXT_MODES = new Set(["native", "custom"]);
  const VALID_SEGMENT_MODES = new Set(["native", "base", "custom"]);
  const VALID_DECORATION_MODES = new Set(["bubble", "custom"]);
  const VALID_CAT_LAYOUTS = new Set(["auto", "left", "right", "split"]);
  const VALID_BORDER_STYLES = new Set(["solid", "dashed", "dotted", "double"]);

  function clamp(value, min, max, fallback) {
    const n = Number(value);
    return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
  }

  function normalizeHex(value, fallback) {
    const text = String(value || "").trim();
    return /^#[0-9a-f]{6}$/i.test(text) ? text : fallback;
  }

  function hexToRgba(hex, opacity, minOpacity = 30) {
    const value = normalizeHex(hex, "#000000").slice(1);
    const r = parseInt(value.slice(0, 2), 16);
    const g = parseInt(value.slice(2, 4), 16);
    const b = parseInt(value.slice(4, 6), 16);
    const a = clamp(opacity, minOpacity, 100, 100) / 100;
    return `rgba(${r}, ${g}, ${b}, ${a})`;
  }

  function normalizedShape(value) {
    const shape = String(value || "native").toLowerCase();
    return VALID_SHAPES.has(shape) ? shape : "native";
  }

  function normalizedTextMode(value) {
    return VALID_TEXT_MODES.has(value) ? value : "custom";
  }

  function normalizedDecorationMode(value) {
    return VALID_DECORATION_MODES.has(value) ? value : "bubble";
  }

  function normalizedCatLayout(value) {
    return VALID_CAT_LAYOUTS.has(value) ? value : "auto";
  }

  function normalizedBorderStyle(value) {
    return VALID_BORDER_STYLES.has(value) ? value : "solid";
  }

  function fontFamily(value) {
    const map = {
      inherit: "inherit",
      system: 'system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif',
      roboto: '"Roboto",Arial,sans-serif',
      georgia: 'Georgia,"Times New Roman",serif',
      times: '"Times New Roman",Times,serif',
      trebuchet: '"Trebuchet MS",Arial,sans-serif',
      verdana: 'Verdana,Arial,sans-serif',
      monospace: 'ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,"Liberation Mono",monospace'
    };
    return map[String(value || "inherit")] || map.inherit;
  }

  function normalizedSegmentMode(value, fallback) {
    return VALID_SEGMENT_MODES.has(value) ? value : fallback;
  }

  function actionMode(settings, prefix) {
    const explicit = settings[`${prefix}ActionMode`];
    if (VALID_SEGMENT_MODES.has(explicit)) return explicit;
    // Backward compatibility with the pre-.92 all-actions toggle.
    return settings.chatBubblePreserveActionColors === false ? "base" : "native";
  }

  const nativeOpacityAttr = "data-ds-native-bubble-opacity";
  let nativeOpacitySignature = "";
  let nativeOpacityColors = null;
  let nativeOpacityScope = null;
  function applyNativeOpacity(settings, nativeScope, toolkitColors) {
    const root = document.documentElement;
    const ai = clamp(settings.chatBubbleAiOpacity, 30, 100, 100);
    const user = clamp(settings.chatBubbleUserOpacity, 30, 100, 100);
    if (!nativeScope || ((ai === 100 || toolkitColors.ai) && (user === 100 || toolkitColors.user))) {
      root.removeAttribute(nativeOpacityAttr);
      nativeOpacitySignature = ""; nativeOpacityColors = null; nativeOpacityScope = null;
      return;
    }
    const list = nativeScope.querySelector('[data-testid="ChatMessageList"]') || nativeScope;
    const sample = side => list.querySelector(`[data-testid="ChatBubble-Column"][data-chat-bubble-side="${side}"]`);
    const bot = sample("bot"), me = sample("user");
    // Scope/theme and native class/inline appearance changes invalidate the sample.
    // Do not include QoL root variables or take a style reading on every message.
    const signature = JSON.stringify([location.pathname, root.classList.contains("dark"),
      nativeScope.getAttribute("style"), nativeScope.className, toolkitColors.ai, toolkitColors.user,
      ...[bot, me].map(el => el ? [el.className, el.getAttribute("style")] : null)]);
    if (nativeOpacityScope !== nativeScope || nativeOpacitySignature !== signature || !nativeOpacityColors) {
      root.removeAttribute(nativeOpacityAttr);
      const read = el => {
        if (!el) return null;
        const color = getComputedStyle(el).backgroundColor;
        return color && color !== "transparent" && color !== "rgba(0, 0, 0, 0)" ? color : null;
      };
      const hadGlobalAlpha = root.classList.contains("ds-chat-bubble-alpha");
      if (hadGlobalAlpha) root.classList.remove("ds-chat-bubble-alpha");
      try { nativeOpacityColors = {ai: read(bot), user: read(me)}; }
      finally { if (hadGlobalAlpha) root.classList.add("ds-chat-bubble-alpha"); }
      nativeOpacitySignature = signature; nativeOpacityScope = nativeScope;
    }
    const sides = [];
    for (const [side, value] of [["ai", ai], ["user", user]]) {
      const color = nativeOpacityColors[side];
      if (!toolkitColors[side] && value < 100 && color) {
        root.style.setProperty(`--ds-native-bubble-${side}-color`, color);
        root.style.setProperty(`--ds-native-bubble-${side}-alpha`, `${value}%`);
        sides.push(side);
      }
    }
    if (sides.length) DS.setAttributeIfChanged?.(root, nativeOpacityAttr, sides.join(" "));
    else root.removeAttribute(nativeOpacityAttr);
  }

  function applyRootVariables(settings) {
    const root = document.documentElement;

    root.style.setProperty("--ds-chat-bubble-ai-bg", hexToRgba(settings.chatBubbleAiBackground || "#27282d", settings.chatBubbleAiOpacity));
    root.style.setProperty("--ds-chat-bubble-ai-text", normalizeHex(settings.chatBubbleAiText, "#f2f2f2"));
    root.style.setProperty("--ds-chat-bubble-ai-action-text", normalizeHex(settings.chatBubbleAiActionText, "#79c8f5"));
    root.style.setProperty("--ds-chat-bubble-ai-dialogue-text", normalizeHex(settings.chatBubbleAiDialogueText, "#f2f2f2"));
    root.style.setProperty("--ds-chat-bubble-ai-font", fontFamily(settings.chatBubbleAiFont));
    root.style.setProperty("--ds-chat-bubble-ai-action-font", fontFamily(settings.chatBubbleAiActionFont));
    root.style.setProperty("--ds-chat-bubble-ai-dialogue-font", fontFamily(settings.chatBubbleAiDialogueFont));
    root.style.setProperty("--ds-chat-bubble-ai-border", hexToRgba(settings.chatBubbleAiBorder || "#555861", settings.chatBubbleAiBorderOpacity, 0));
    root.style.setProperty("--ds-chat-bubble-ai-border-width", `${clamp(settings.chatBubbleAiBorderWidth, 0, 12, 0)}px`);
    root.style.setProperty("--ds-chat-bubble-ai-border-style", normalizedBorderStyle(settings.chatBubbleAiBorderStyle));
    root.style.setProperty("--ds-chat-bubble-ai-radius", `${clamp(settings.chatBubbleAiRadius, 4, 40, 20)}px`);
    const aiDecorationMode = normalizedDecorationMode(settings.chatBubbleAiDecorationMode);
    root.style.setProperty("--ds-chat-bubble-ai-decoration", aiDecorationMode === "custom"
      ? hexToRgba(settings.chatBubbleAiDecorationColor || settings.chatBubbleAiBackground || "#27282d", settings.chatBubbleAiOpacity)
      : hexToRgba(settings.chatBubbleAiBackground || "#27282d", settings.chatBubbleAiOpacity));
    root.style.setProperty("--ds-chat-bubble-ai-shadow", settings.chatBubbleAiShadow ? "0 6px 18px rgba(0,0,0,.28)" : "none");

    root.style.setProperty("--ds-chat-bubble-user-bg", hexToRgba(settings.chatBubbleUserBackground || "#253f52", settings.chatBubbleUserOpacity));
    root.style.setProperty("--ds-chat-bubble-user-text", normalizeHex(settings.chatBubbleUserText, "#f5f5f5"));
    root.style.setProperty("--ds-chat-bubble-user-action-text", normalizeHex(settings.chatBubbleUserActionText, "#79c8f5"));
    root.style.setProperty("--ds-chat-bubble-user-dialogue-text", normalizeHex(settings.chatBubbleUserDialogueText, "#f5f5f5"));
    root.style.setProperty("--ds-chat-bubble-user-font", fontFamily(settings.chatBubbleUserFont));
    root.style.setProperty("--ds-chat-bubble-user-action-font", fontFamily(settings.chatBubbleUserActionFont));
    root.style.setProperty("--ds-chat-bubble-user-dialogue-font", fontFamily(settings.chatBubbleUserDialogueFont));
    root.style.setProperty("--ds-chat-bubble-user-border", hexToRgba(settings.chatBubbleUserBorder || "#52718a", settings.chatBubbleUserBorderOpacity, 0));
    root.style.setProperty("--ds-chat-bubble-user-border-width", `${clamp(settings.chatBubbleUserBorderWidth, 0, 12, 0)}px`);
    root.style.setProperty("--ds-chat-bubble-user-border-style", normalizedBorderStyle(settings.chatBubbleUserBorderStyle));
    root.style.setProperty("--ds-chat-bubble-user-radius", `${clamp(settings.chatBubbleUserRadius, 4, 40, 20)}px`);
    const userDecorationMode = normalizedDecorationMode(settings.chatBubbleUserDecorationMode);
    root.style.setProperty("--ds-chat-bubble-user-decoration", userDecorationMode === "custom"
      ? hexToRgba(settings.chatBubbleUserDecorationColor || settings.chatBubbleUserBackground || "#253f52", settings.chatBubbleUserOpacity)
      : hexToRgba(settings.chatBubbleUserBackground || "#253f52", settings.chatBubbleUserOpacity));
    root.style.setProperty("--ds-chat-bubble-user-shadow", settings.chatBubbleUserShadow ? "0 6px 18px rgba(0,0,0,.28)" : "none");

    const nativeScope = settings.chatBubblePreferNativeColors === true && document.querySelector('[data-testid="ChatAppearanceScope"][data-chat-appearance-vars="true"]');
    const nativeColors = !!nativeScope;
    const toolkitColors = {ai: !!DS.shouldDeferToSaiToolkit?.("botMessageColors"), user: !!DS.shouldDeferToSaiToolkit?.("userMessageColors")};
    const toolkitEdges = DS.shouldDeferToSaiToolkit?.("squareMessageEdges");
    root.removeAttribute("data-ds-sai-bubble-colors");
    const owned = ["ai", "user"].filter(side => nativeColors || toolkitColors[side]);
    DS.setAttributeIfChanged?.(root, "data-ds-bubble-color-owners", owned.join(" "));
    DS.setAttributeIfChanged?.(root, ROOT_ATTR, "1");
    applyNativeOpacity(settings, nativeScope, toolkitColors);
    DS.setAttributeIfChanged?.(root, AI_SHAPE_ATTR, toolkitEdges ? "native" : normalizedShape(settings.chatBubbleAiShape));
    DS.setAttributeIfChanged?.(root, USER_SHAPE_ATTR, toolkitEdges ? "native" : normalizedShape(settings.chatBubbleUserShape));
    DS.setAttributeIfChanged?.(root, AI_TEXT_MODE_ATTR, nativeColors || toolkitColors.ai ? "native" : normalizedTextMode(settings.chatBubbleAiTextMode));
    DS.setAttributeIfChanged?.(root, USER_TEXT_MODE_ATTR, nativeColors || toolkitColors.user ? "native" : normalizedTextMode(settings.chatBubbleUserTextMode));
    DS.setAttributeIfChanged?.(root, AI_ACTION_MODE_ATTR, nativeColors || toolkitColors.ai ? "native" : actionMode(settings, "chatBubbleAi"));
    DS.setAttributeIfChanged?.(root, USER_ACTION_MODE_ATTR, nativeColors || toolkitColors.user ? "native" : actionMode(settings, "chatBubbleUser"));
    DS.setAttributeIfChanged?.(root, AI_DIALOGUE_MODE_ATTR, nativeColors || toolkitColors.ai ? "native" : normalizedSegmentMode(settings.chatBubbleAiDialogueMode, "base"));
    DS.setAttributeIfChanged?.(root, USER_DIALOGUE_MODE_ATTR, nativeColors || toolkitColors.user ? "native" : normalizedSegmentMode(settings.chatBubbleUserDialogueMode, "base"));
    DS.setAttributeIfChanged?.(root, AI_CAT_LAYOUT_ATTR, normalizedCatLayout(settings.chatBubbleAiCatEarLayout));
    DS.setAttributeIfChanged?.(root, USER_CAT_LAYOUT_ATTR, normalizedCatLayout(settings.chatBubbleUserCatEarLayout));
  }

  function cleanup() {
    const root = document.documentElement;
    [
      ROOT_ATTR, "data-ds-sai-bubble-colors", "data-ds-bubble-color-owners", AI_SHAPE_ATTR, USER_SHAPE_ATTR,
      AI_TEXT_MODE_ATTR, USER_TEXT_MODE_ATTR,
      AI_ACTION_MODE_ATTR, USER_ACTION_MODE_ATTR,
      AI_DIALOGUE_MODE_ATTR, USER_DIALOGUE_MODE_ATTR,
      AI_CAT_LAYOUT_ATTR, USER_CAT_LAYOUT_ATTR,
      "data-ds-chat-bubble-action-colors"
    ].forEach(attr => root.removeAttribute(attr));
    root.removeAttribute(nativeOpacityAttr);
    nativeOpacitySignature = ""; nativeOpacityColors = null; nativeOpacityScope = null;
    for (const side of ["ai", "user"]) for (const field of ["color", "alpha"]) root.style.removeProperty(`--ds-native-bubble-${side}-${field}`);

    [
      "--ds-chat-bubble-ai-bg", "--ds-chat-bubble-ai-text", "--ds-chat-bubble-ai-action-text", "--ds-chat-bubble-ai-dialogue-text",
      "--ds-chat-bubble-ai-font", "--ds-chat-bubble-ai-action-font", "--ds-chat-bubble-ai-dialogue-font",
      "--ds-chat-bubble-ai-border", "--ds-chat-bubble-ai-border-width", "--ds-chat-bubble-ai-border-style", "--ds-chat-bubble-ai-radius", "--ds-chat-bubble-ai-decoration", "--ds-chat-bubble-ai-shadow",
      "--ds-chat-bubble-user-bg", "--ds-chat-bubble-user-text", "--ds-chat-bubble-user-action-text", "--ds-chat-bubble-user-dialogue-text",
      "--ds-chat-bubble-user-font", "--ds-chat-bubble-user-action-font", "--ds-chat-bubble-user-dialogue-font",
      "--ds-chat-bubble-user-border", "--ds-chat-bubble-user-border-width", "--ds-chat-bubble-user-border-style", "--ds-chat-bubble-user-radius", "--ds-chat-bubble-user-decoration", "--ds-chat-bubble-user-shadow"
    ].forEach(name => root.style.removeProperty(name));

    // Remove classes left by 0.1.8.81-.83 so an upgrade takes effect immediately.
    document.querySelectorAll(".ds-chat-bubble-customized, .ds-chat-bubble-ai, .ds-chat-bubble-user, .ds-chat-bubble-content").forEach(el => {
      el.classList.remove("ds-chat-bubble-customized", "ds-chat-bubble-ai", "ds-chat-bubble-user", "ds-chat-bubble-content");
      el.removeAttribute("data-ds-bubble-shape");
    });
    DS.state.chatBubbleCustomizationWasActive = false;
  }

  function nativeAppearanceEditorOpen() {
    const panel = document.querySelector('[data-testid="ChatAppearanceEditor-Panel"]');
    if (!panel) return false;
    return !panel.closest('[inert],[hidden],[aria-hidden="true"]') &&
      !panel.classList.contains("translate-x-full") && panel.getClientRects().length > 0;
  }

  DS.applyChatBubbleCustomization = function applyChatBubbleCustomization() {
    const settings = DS.state?.settings || {};
    if (!settings.enabled || !settings.enableChatBubbleCustomization || !DS.isSingleChatPage?.() || nativeAppearanceEditorOpen()) {
      if (DS.state.chatBubbleCustomizationWasActive || document.documentElement.hasAttribute(ROOT_ATTR)) cleanup();
      return;
    }

    DS.state.chatBubbleCustomizationWasActive = true;
    applyRootVariables(settings);
  };

  DS.removeChatBubbleCustomization = cleanup;
})();

}
