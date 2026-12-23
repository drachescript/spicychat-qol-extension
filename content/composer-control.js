if (!window.__DSQ_TAB_GATE__?.paused) {
(() => {
  "use strict";

  const DS = window.DragonScriptQoL;

  const state = {
    composerObserver: null,
    observedTextareas: new WeakSet(),
    listenersInstalled: false,
    guardUntil: 0,
    guardTop: 0,
    guardContainer: null,
    guardRaf: 0,
    guardTimer: 0,
    mobileObserver: null,
    mobileListenersInstalled: false,
    mobileNormalizeRaf: 0,
    editResizeRaf: 0,
    editResizeTimer: 0,
    editLayoutOriginalStyles: new WeakMap(),
    editLayoutTouchedNodes: new Set(),
    editLayoutDiagRoots: new WeakSet(),
    pendingComposerHeightRepairs: new WeakSet(),
    mobileScanEditsPending: false,
    lastMobileRoute: "",
    lastMobileViewportWidth: 0
  };

  function settings() {
    return DS.state?.settings || {};
  }

  function enabled() {
    return !!settings().enabled && DS.isSingleChatPage?.();
  }

  function shouldKeepComposerEnabled() {
    return enabled() && settings().allowTypingWhileAiResponding !== false;
  }

  function isMessageTextarea(el) {
    if (!el || el.tagName !== "TEXTAREA") return false;

    const placeholder = String(el.getAttribute("placeholder") || "").toLowerCase();
    const maxLength = String(el.getAttribute("maxlength") || "");

    return (
      placeholder.includes("message") ||
      maxLength === "10000" ||
      !!el.closest("form, [role='main'], #root")
    );
  }

  function getMessageTextareas() {
    return DS.qsa("textarea")
      .filter(isMessageTextarea)
      // SpicyChat V2's hidden sizing textarea is a measurement instrument,
      // not an editable composer. Never force-enable or observe it.
      .filter(textarea => textarea.getAttribute("data-testid") !== "MarkdownTextarea-AutosizeMeasure" &&
        textarea.getAttribute("aria-hidden") !== "true")
      // Message edit textareas are owned by SpicyChat's edit flow. Never
      // force-enable or restyle them as though they were the chat composer.
      .filter(textarea => !textarea.closest("[id^='message-'], #ds-qol-panel, #ds-chat-export-modal"));
  }

  function isPrimaryComposerTextarea(textarea) {
    return !!(
      textarea &&
      textarea.isConnected &&
      isMessageTextarea(textarea) &&
      !textarea.closest("div[id^='message-']")
    );
  }

  function composerHeightLooksCollapsed(textarea) {
    if (!isPrimaryComposerTextarea(textarea)) return false;

    // React updates inline autosize on nearly every input. A healthy explicit
    // height cannot represent the 0px-collapse bug; avoid a synchronous
    // layout read for every mobile keyboard stroke.
    const inlineHeight = Number.parseFloat(String(textarea.style.height || ""));
    if (Number.isFinite(inlineHeight) && inlineHeight > 18) return false;
    const rect = textarea.getBoundingClientRect?.();
    if (!rect || rect.width < 120) return false;

    let computed = null;
    try { computed = getComputedStyle(textarea); } catch {}
    if (computed && (computed.display === "none" || computed.visibility === "hidden")) return false;

    const rectCollapsed = rect.height > 0 && rect.height < 18;
    const inlineCollapsed = Number.isFinite(inlineHeight) && inlineHeight <= 4;
    return inlineCollapsed || rectCollapsed;
  }

  function repairCollapsedComposerHeight(textarea) {
    if (!composerHeightLooksCollapsed(textarea)) return false;

    const previousInlineHeight = Number.parseFloat(String(textarea.style.height || ""));
    const previousRectHeight = Number(textarea.getBoundingClientRect?.().height || 0);
    const scrollHeight = Math.ceil(Number(textarea.scrollHeight || 0));
    const wantedHeight = Math.max(28, Math.min(188, scrollHeight || 28));

    // SpicyChat's normal empty composer is 28px tall. A rare autosize race can
    // leave the textarea at 0px while the surrounding composer remains mounted,
    // making the whole input bar look like a thin line. Only repair clearly
    // collapsed, visible main composers; normal autosizing remains native.
    if (textarea.style.height === `${wantedHeight}px`) return false;
    textarea.style.height = `${wantedHeight}px`;

    DS.diagEvent?.("composer-control", "collapsed-height-repaired", {
      previousInlineHeight: Number.isFinite(previousInlineHeight) ? previousInlineHeight : null,
      previousRectHeight: Math.round(previousRectHeight * 10) / 10,
      wantedHeight
    });

    return true;
  }

  function scheduleComposerHeightRepair(textarea) {
    if (!isPrimaryComposerTextarea(textarea)) return;
    // Textarea autosize uses inline styles on every input. No geometry reads
    // or style writes until one coalesced animation frame checks it.
    if (state.pendingComposerHeightRepairs.has(textarea)) return;
    state.pendingComposerHeightRepairs.add(textarea);

    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        state.pendingComposerHeightRepairs.delete(textarea);
        if (!shouldKeepComposerEnabled()) return;
        repairCollapsedComposerHeight(textarea);
      });
    });
  }

  // Only known chat draft fields, not editors, modal controls, autosize mirrors or account locks.
  function lockableComposerTextarea(textarea) {
    if (!isTypingGuardComposer(textarea) || textarea.closest('[inert],[hidden],[aria-hidden="true"],fieldset:disabled,[role="dialog"],[aria-modal="true"]')) return false;
    return textarea.matches('[data-testid="ChatV2MessageBox-Textarea-Input"]') ||
      !!textarea.closest('[data-testid="ChatComposer"],[data-testid="ChatMessageBox"]');
  }
  function getLockableComposerTextareas() {
    return Array.from(document.querySelectorAll('[data-testid="ChatV2MessageBox-Textarea-Input"], [data-testid="ChatComposer"] textarea, [data-testid="ChatMessageBox"] textarea')).filter(lockableComposerTextarea);
  }
  function forceEnableTextarea(textarea) {
    if (!shouldKeepComposerEnabled() || !lockableComposerTextarea(textarea)) return;

    if (textarea.disabled) textarea.disabled = false;
    if (textarea.hasAttribute("disabled")) textarea.removeAttribute("disabled");
    if (textarea.readOnly) textarea.readOnly = false;
    if (textarea.hasAttribute("readonly")) textarea.removeAttribute("readonly");
    if (textarea.getAttribute("aria-disabled") === "true") textarea.setAttribute("aria-disabled", "false");
    if (textarea.getAttribute("aria-readonly") === "true") textarea.setAttribute("aria-readonly", "false");

    DS.setClassState?.(textarea, "ds-composer-forced-enabled", true);
    scheduleComposerHeightRepair(textarea);
  }

  function shouldKeepChatPositionWhileTyping() {
    return enabled() && settings().keepChatPositionWhileTyping === true;
  }

  function isTypingGuardComposer(el) {
    if (!el?.isConnected || el.tagName !== "TEXTAREA" ||
        el.closest('[id^="message-"], [data-testid="ChatMessageItem"], [role="dialog"], [aria-hidden="true"], #ds-qol-panel') ||
        el.matches('[data-testid="MarkdownTextarea-AutosizeMeasure"], [hidden]')) return false;
    if (el.matches('[data-testid="ChatV2MessageBox-Textarea-Input"]')) return !!el.closest('[data-testid="ChatV2MessageBox"]');
    // Legacy composer: require an actual message field, not every textarea in #root.
    return !!el.closest('[data-testid="ChatComposer"], [data-testid="ChatMessageBox"], form, [data-testid="ChatPage"]') &&
      /message/i.test(el.getAttribute("placeholder") || "");
  }

  function getChatScrollContainer(textarea) {
    const page = textarea.closest('[data-testid="ChatPage"]') || document;
    const list = page.querySelector('[data-testid="ChatMessageList"], [data-testid="ChatMessages"]') ||
      page.querySelector('[id^="message-"]');
    // V2's scrollport is an ancestor of the list, not the composer or its
    // textarea autosize mirror. Do not select an unrelated sidebar scrollport.
    for (let el = list; el && el !== document.body && el !== document.documentElement; el = el.parentElement) {
      if (el.contains(textarea)) break;
      if (el.scrollHeight > el.clientHeight + 24 && /^(auto|scroll|overlay)$/.test(getComputedStyle(el).overflowY)) return el;
    }
    return null;
  }

  function distanceFromBottom(container) {
    return Math.max(0, container.scrollHeight - container.clientHeight - container.scrollTop);
  }

  function stopTypingScrollGuard() {
    state.guardContainer?.removeEventListener("scroll", runTypingScrollGuard);
    state.guardUntil = 0;
    state.guardContainer = null;
    state.guardField = null;
    state.guardRoute = "";
    cancelAnimationFrame(state.guardRaf);
    clearTimeout(state.guardTimer);
    state.guardRaf = 0;
  }

  function guardCurrent() {
    return shouldKeepChatPositionWhileTyping() && !document.hidden && !DS.isQolPausedForTab?.() &&
      DS.canStartForegroundWork?.() !== false && state.guardRoute === location.href &&
      state.guardContainer?.isConnected && state.guardField?.isConnected && performance.now() < state.guardUntil;
  }

  function runTypingScrollGuard() {
    if (!guardCurrent()) { stopTypingScrollGuard(); return; }
    if (state.guardRaf) return;
    state.guardRaf = requestAnimationFrame(() => {
      state.guardRaf = 0;
      if (!guardCurrent()) { stopTypingScrollGuard(); return; }
      const container = state.guardContainer;
      const target = Math.max(0, Math.min(state.guardTop, container.scrollHeight - container.clientHeight));
      if (Math.abs(container.scrollTop - target) > 1) container.scrollTop = target;
    });
  }

  function armTypingScrollGuard(textarea) {
    if (!shouldKeepChatPositionWhileTyping() || !isTypingGuardComposer(textarea) || document.hidden ||
        DS.isQolPausedForTab?.() || DS.canStartForegroundWork?.() === false) return;
    const existing = guardCurrent() && state.guardField === textarea;
    if (!existing) {
      stopTypingScrollGuard();
      const container = getChatScrollContainer(textarea);
      if (!container || distanceFromBottom(container) <= 32) return;
      state.guardContainer = container;
      state.guardTop = container.scrollTop;
      state.guardField = textarea;
      state.guardRoute = location.href;
      container.addEventListener("scroll", runTypingScrollGuard, { passive: true });
    }
    // Keep the pre-focus/pre-input anchor if a native jump has already begun.
    // A short event-driven window covers delayed rendering/keyboard resizing;
    // no continuous frame loop while reading or typing.
    state.guardUntil = performance.now() + 800;
    clearTimeout(state.guardTimer);
    state.guardTimer = setTimeout(stopTypingScrollGuard, 810);
    runTypingScrollGuard();
  }

  function installTypingScrollGuard() {
    if (state.listenersInstalled) return;
    state.listenersInstalled = true;
    const focusIntent = event => {
      if (isTypingGuardComposer(event.target)) armTypingScrollGuard(event.target);
      else stopTypingScrollGuard();
    };
    // Capture before native focus/autoscroll; focusin covers keyboard and
    // accessibility activation, beforeinput covers mobile IME and paste.
    document.addEventListener("pointerdown", focusIntent, true);
    document.addEventListener("touchstart", focusIntent, { capture: true, passive: true });
    document.addEventListener("focusin", focusIntent, true);
    document.addEventListener("beforeinput", event => armTypingScrollGuard(event.target), true);
    document.addEventListener("input", event => {
      if (event.target === state.guardField) runTypingScrollGuard();
    }, true);
    document.addEventListener("keydown", event => {
      if (!isTypingGuardComposer(event.target)) { stopTypingScrollGuard(); return; }
      if (event.key === "Enter" && !event.shiftKey && !event.isComposing && event.keyCode !== 229) stopTypingScrollGuard();
      else if (event.key.length === 1 || event.isComposing || ["Backspace", "Delete"].includes(event.key)) armTypingScrollGuard(event.target);
    }, true);
    document.addEventListener("click", event => {
      if (event.target?.closest?.('button[aria-label="send-message"], button[type="submit"], [data-testid="ReplyActionRow-ContinueButton"], [data-testid="ReplyActionRow-RegenerateButton"]')) stopTypingScrollGuard();
    }, true);
    document.addEventListener("submit", stopTypingScrollGuard, true);
    document.addEventListener("focusout", stopTypingScrollGuard, true);
    document.addEventListener("wheel", stopTypingScrollGuard, { capture: true, passive: true });
    document.addEventListener("touchmove", stopTypingScrollGuard, { capture: true, passive: true });
    document.addEventListener("visibilitychange", stopTypingScrollGuard);
    window.addEventListener("pagehide", stopTypingScrollGuard);
    window.visualViewport?.addEventListener("resize", () => {
      if (state.guardContainer) runTypingScrollGuard();
    }, { passive: true });
  }

  function ensureComposerObserver() {
    if (!state.composerObserver) {
      state.composerObserver = new MutationObserver(mutations => {
        if (!shouldKeepComposerEnabled()) return;

        for (const mutation of mutations) {
          const textarea = mutation.target;
          if (!lockableComposerTextarea(textarea)) continue;
          forceEnableTextarea(textarea);
          // forceEnableTextarea already coalesces style repairs. Avoid
          // scheduling the same geometry check twice for one mutation.
        }
      });
    }

    for (const textarea of getLockableComposerTextareas()) {
      if (state.observedTextareas.has(textarea)) continue;
      state.observedTextareas.add(textarea);
      state.composerObserver.observe(textarea, {
        attributes: true,
        attributeFilter: ["disabled", "readonly", "aria-disabled", "aria-readonly", "style"]
      });
    }
  }

  function disconnectComposerObserver() {
    state.composerObserver?.disconnect();
    state.observedTextareas = new WeakSet();
  }

  function mobileLayoutActive() {
    if (!enabled() || settings().enableMobileChatLayoutFixes !== true) return false;
    try {
      return window.matchMedia?.("(max-width: 760px), (pointer: coarse)")?.matches ?? window.innerWidth <= 760;
    } catch {
      return window.innerWidth <= 760;
    }
  }

  // Firefox for Android positions its native textarea caret/selection handle
  // independently of some flex sizing changes. Keep the native composer tree
  // untouched there; the Android WebView and Chromium fixes still run.
  function firefoxAndroidComposerCaretSafe() {
    const ua = String(navigator.userAgent || "");
    return /Android/i.test(ua) && /(?:Firefox|Fennec|Focus)\//i.test(ua);
  }

  let firefoxComposerCleaned = false;
  function releaseFirefoxComposerOverrides() {
    if (firefoxComposerCleaned) return;
    firefoxComposerCleaned = true;
    clearMobileComposerOverrides();
  }
  function clearMobileComposerOverrides() {
    document.querySelectorAll('[data-ds-mobile-composer-row="1"]').forEach(node => {
      node.removeAttribute("data-ds-mobile-composer-row");
    });
    document.querySelectorAll('[data-ds-mobile-composer-field="1"]').forEach(node => {
      node.removeAttribute("data-ds-mobile-composer-field");
    });
    document.querySelectorAll('.ds-mobile-chat-send-wrapper').forEach(node => {
      node.classList.remove('ds-mobile-chat-send-wrapper');
    });
    document.querySelectorAll('.ds-mobile-chat-send-button').forEach(node => {
      node.classList.remove('ds-mobile-chat-send-button');
    });
  }

  function androidAppRuntime() {
    const env = DS.getRuntimeEnvironment?.() || DS.getAndroidEnvironment?.() || {};
    return !!(
      env.android ||
      window.__spicyChatQolAndroidWebView ||
      window.__spicyChatQolAndroidApp ||
      window.AndroidBridge ||
      window.SpicyChatQoLAndroidBridge
    );
  }

  function composerTextarea() {
    return getMessageTextareas().find(textarea => !textarea.closest("div[id^='message-']")) || null;
  }

  function normalizeMobileSendWrapper() {
    if (!mobileLayoutActive()) return;
    // No forced flex basis, width, or button wrapper on Firefox Android.
    // Native layout must remain authoritative while its IME is active.
    if (firefoxAndroidComposerCaretSafe()) {
      releaseFirefoxComposerOverrides();
      return;
    }
    const textarea = composerTextarea();
    if (!textarea) return;

    const scope = textarea.closest("form") || textarea.parentElement?.parentElement?.parentElement || textarea.parentElement;
    const buttons = [...(scope?.querySelectorAll?.("button") || [])];
    const send = buttons.find(button => {
      const label = String(button.getAttribute("aria-label") || button.title || "").toLowerCase();
      return button.type === "submit" || label.includes("send");
    });
    // SpicyChat's flex message-field branch has w-full even though the
    // composer also contains control columns. It must shrink as typing wraps;
    // otherwise the final 1-4 characters are hidden behind Send on Android.
    for (let row = textarea.parentElement; row && row !== document.body; row = row.parentElement) {
      if (!row.classList?.contains("items-end") || !row.classList?.contains("w-full")) continue;
      const branch = Array.from(row.children).find(child => child.contains(textarea));
      if (!branch || branch === row) continue;
      row.dataset.dsMobileComposerRow = "1";
      branch.dataset.dsMobileComposerField = "1";
      break;
    }
    if (!send) return;
    DS.setClassState?.(send, "ds-mobile-chat-send-button", true);
    const wrapper = send.parentElement;
    // Never stamp Send-only styles onto an attachment/OOC control column.
    // Such a column can grow vertically after several lines of typing.
    const soloWrapper = wrapper && wrapper !== scope &&
      wrapper.querySelectorAll("button").length === 1 &&
      !wrapper.querySelector("textarea, [contenteditable='true']");
    document.querySelectorAll(".ds-mobile-chat-send-wrapper").forEach(node => {
      if (node !== wrapper || !soloWrapper) node.classList.remove("ds-mobile-chat-send-wrapper");
    });
    if (soloWrapper) DS.setClassState?.(wrapper, "ds-mobile-chat-send-wrapper", true);
  }

  function buttonLabels(node) {
    return Array.from(node?.querySelectorAll?.("button") || [])
      .map(button => [
        button.getAttribute("aria-label"),
        button.getAttribute("title"),
        button.getAttribute("data-translate-key"),
        button.textContent
      ]
        .filter(Boolean)
        .join(" ")
        .trim()
        .toLowerCase())
      .filter(Boolean);
  }

  function isMessageEditTextarea(textarea) {
    if (!(textarea instanceof HTMLTextAreaElement)) return false;

    const messageRoot = textarea.closest("div[id^='message-']");
    if (!messageRoot) return false;

    let node = textarea.parentElement;
    for (let depth = 0; node && depth < 8; depth++, node = node.parentElement) {
      const labels = buttonLabels(node);
      const hasSave = labels.some(label => label === "save" || label.includes("save"));
      const hasCancel = labels.some(label => label === "cancel" || label.includes("cancel"));

      if (hasSave && hasCancel) return true;
      if (node === messageRoot) break;
    }

    // SpicyChat sometimes mounts the textarea one render before Save/Cancel.
    // A textarea inside a message card is not the normal composer, so treat it
    // as an editor during that short mount window.
    return true;
  }

  function messageEditShell(textarea) {
    const messageRoot = textarea.closest("div[id^='message-']");
    let node = textarea.parentElement;

    for (let depth = 0; node && depth < 8; depth++, node = node.parentElement) {
      if (!(node instanceof HTMLElement)) continue;

      const labels = buttonLabels(node);
      const hasSave = labels.some(label => label === "save" || label.includes("save"));
      const hasCancel = labels.some(label => label === "cancel" || label.includes("cancel"));

      if (hasSave && hasCancel) return node;
      if (messageRoot && node === messageRoot) break;
    }

    return textarea.parentElement;
  }

  function buttonDescriptor(button) {
    return [
      button?.getAttribute?.("aria-label"),
      button?.getAttribute?.("title"),
      button?.getAttribute?.("data-translate-key"),
      button?.textContent
    ]
      .filter(Boolean)
      .join(" ")
      .replace(/\s+/g, " ")
      .trim()
      .toLowerCase();
  }

  function findMessageEditControls(textarea) {
    const messageRoot = textarea.closest("div[id^='message-']");
    if (!messageRoot) {
      return { messageRoot: null, save: null, cancel: null, counter: null, group: null };
    }

    const buttons = Array.from(messageRoot.querySelectorAll("button"));
    const save = buttons.find(button => buttonDescriptor(button).includes("save")) || null;
    const cancel = buttons.find(button => buttonDescriptor(button).includes("cancel")) || null;

    const counter = Array.from(
      messageRoot.querySelectorAll("span, p, div")
    ).find(element => {
      if (!(element instanceof HTMLElement)) return false;
      if (element.contains(textarea)) return false;
      const value = String(element.textContent || "").trim();
      return /^\d+\s*\/\s*10000$/.test(value);
    }) || null;

    if (!save || !cancel) {
      return { messageRoot, save, cancel, counter, group: null };
    }

    let group = save;
    while (group && group !== messageRoot && !group.contains(cancel)) {
      group = group.parentElement;
    }

    if (!(group instanceof HTMLElement)) group = null;

    // Include the character counter only when it can be grouped with the
    // buttons without swallowing the textarea itself.
    if (group && counter) {
      let candidate = group;
      while (
        candidate &&
        candidate !== messageRoot &&
        !candidate.contains(counter)
      ) {
        candidate = candidate.parentElement;
      }

      if (
        candidate instanceof HTMLElement &&
        candidate !== messageRoot &&
        !candidate.contains(textarea)
      ) {
        group = candidate;
      }
    }

    return { messageRoot, save, cancel, counter, group };
  }
  function rememberEditLayoutStyle(node, property) {
    if (!(node instanceof HTMLElement)) return;

    let saved = state.editLayoutOriginalStyles.get(node);
    if (!saved) {
      saved = new Map();
      state.editLayoutOriginalStyles.set(node, saved);
      state.editLayoutTouchedNodes.add(node);
    }

    if (!saved.has(property)) {
      saved.set(property, {
        value: node.style.getPropertyValue(property),
        priority: node.style.getPropertyPriority(property)
      });
    }
  }

  function setEditLayoutStyle(node, property, value) {
    if (!(node instanceof HTMLElement)) return;
    rememberEditLayoutStyle(node, property);
    node.style.setProperty(property, value, "important");
  }

  function restoreEditLayoutNode(node) {
    const saved = state.editLayoutOriginalStyles.get(node);
    if (saved) {
      for (const [property, original] of saved.entries()) {
        if (original.value) {
          node.style.setProperty(
            property,
            original.value,
            original.priority || ""
          );
        } else {
          node.style.removeProperty(property);
        }
      }
    }

    node.removeAttribute?.("data-ds-mobile-message-edit-shell");
    node.removeAttribute?.("data-ds-mobile-message-edit-gap");
    state.editLayoutOriginalStyles.delete(node);
    state.editLayoutTouchedNodes.delete(node);
  }

  function cleanupStaleMessageEditLayoutFixes() {
    for (const node of [...state.editLayoutTouchedNodes]) {
      const messageRoot = node.matches?.("div[id^='message-']")
        ? node
        : node.closest?.("div[id^='message-']");

      const stillEditing = !!messageRoot && Array.from(
        messageRoot.querySelectorAll("textarea")
      ).some(isMessageEditTextarea);

      if (!node.isConnected || !stillEditing) {
        restoreEditLayoutNode(node);
      }
    }
  }

  function compactMessageEditNode(node, { allowOverflow = false } = {}) {
    if (!(node instanceof HTMLElement)) return;

    const style = getComputedStyle(node);

    setEditLayoutStyle(node, "min-height", "0px");
    setEditLayoutStyle(node, "height", "auto");
    setEditLayoutStyle(node, "max-height", "none");

    if (allowOverflow) {
      setEditLayoutStyle(node, "overflow", "visible");
      setEditLayoutStyle(node, "overflow-y", "visible");
    }

    const flexGrow = Number.parseFloat(style.flexGrow || "0");
    if (Number.isFinite(flexGrow) && flexGrow > 0) {
      setEditLayoutStyle(node, "flex-grow", "0");
      setEditLayoutStyle(node, "flex-basis", "auto");
    }

    if (style.marginTop === "auto") {
      setEditLayoutStyle(node, "margin-top", "0px");
    }

    // Only collapse justify-content spacing when it controls the vertical
    // edit flow. Row flex containers are usually the actual Save/Cancel row;
    // changing those can distort horizontal button placement.
    const verticalFlow =
      style.display.includes("grid") ||
      (style.display.includes("flex") && !/^row/.test(style.flexDirection || "row"));

    if (
      verticalFlow &&
      /space-between|space-around|space-evenly/.test(style.justifyContent)
    ) {
      setEditLayoutStyle(node, "justify-content", "flex-start");
    }

    if (
      (style.display.includes("flex") || style.display.includes("grid")) &&
      /space-between|space-around|space-evenly/.test(style.alignContent)
    ) {
      setEditLayoutStyle(node, "align-content", "flex-start");
    }
  }
  function repairMessageEditAncestors(textarea, wantedHeight) {
    const shell = messageEditShell(textarea);
    const {
      messageRoot,
      save,
      cancel,
      counter,
      group: controlsGroup
    } = findMessageEditControls(textarea);

    if (!messageRoot) return;

    const textareaRect = textarea.getBoundingClientRect();
    const saveRect = save?.getBoundingClientRect?.() || null;
    const cancelRect = cancel?.getBoundingClientRect?.() || null;
    const counterRect = counter?.getBoundingClientRect?.() || null;

    const buttonTops = [saveRect?.top, cancelRect?.top]
      .filter(value => Number.isFinite(value));
    const buttonTop = buttonTops.length ? Math.min(...buttonTops) : null;
    const buttonGap = buttonTop == null
      ? 0
      : Math.max(0, buttonTop - textareaRect.bottom);
    const counterGap = Number.isFinite(counterRect?.top)
      ? Math.max(0, counterRect.top - textareaRect.bottom)
      : 0;
    const measuredGap = Math.max(buttonGap, counterGap);

    // Keep Save/Cancel near the textarea, not at the bottom of a tall native
    // flex container. Also repair when a soft keyboard pushes either control
    // outside the visible part of the page, even if the measured gap is small.
    const viewportBottom = Number(window.visualViewport?.height || window.innerHeight || 0);
    const controlsBelowViewport = viewportBottom > 0 && [saveRect, cancelRect]
      .some(rect => rect && rect.bottom > viewportBottom - 6);
    const gapIsHuge = measuredGap > 28 || controlsBelowViewport;
    const layoutReady = textarea.dataset.dsMobileMessageEditLayoutReady === "1";

    // Once a stable edit layout has been repaired, normal typing only needs the
    // cheap geometry check above. Avoid repeatedly walking/restyling ancestors
    // on every character unless the controls drift away again.
    if (!gapIsHuge && layoutReady) return;

    let node = textarea.parentElement;
    for (let depth = 0; node && depth < 10; depth++, node = node.parentElement) {
      if (!(node instanceof HTMLElement)) continue;

      const rect = node.getBoundingClientRect();
      const style = getComputedStyle(node);
      const clips =
        style.overflow === "hidden" ||
        style.overflow === "clip" ||
        style.overflowY === "hidden" ||
        style.overflowY === "clip";
      const tooShort = rect.height > 0 && rect.height + 4 < wantedHeight;

      if (clips || tooShort || node === shell || gapIsHuge) {
        node.dataset.dsMobileMessageEditShell = "1";
        compactMessageEditNode(node, {
          allowOverflow: node !== messageRoot
        });
      }

      if (node === messageRoot) break;
    }

    if (gapIsHuge && controlsGroup) {
      let controlNode = controlsGroup;
      for (
        let depth = 0;
        controlNode && depth < 8;
        depth++, controlNode = controlNode.parentElement
      ) {
        if (!(controlNode instanceof HTMLElement)) continue;

        controlNode.dataset.dsMobileMessageEditGap = "1";
        compactMessageEditNode(controlNode);

        if (controlNode === controlsGroup) {
          setEditLayoutStyle(controlNode, "margin-top", "8px");

          const style = getComputedStyle(controlNode);
          if (style.position === "absolute" || style.position === "fixed") {
            setEditLayoutStyle(controlNode, "position", "static");
            setEditLayoutStyle(controlNode, "top", "auto");
            setEditLayoutStyle(controlNode, "bottom", "auto");
          }
        }

        if (controlNode === shell || controlNode === messageRoot) break;
      }

      // Kill any direct auto-margin that can push individual controls down even
      // when their shared wrapper has already been compacted.
      for (const control of [counter, cancel, save]) {
        if (!(control instanceof HTMLElement)) continue;
        const style = getComputedStyle(control);
        if (style.marginTop === "auto") {
          setEditLayoutStyle(control, "margin-top", control === counter ? "8px" : "0px");
        }
      }

      compactMessageEditNode(messageRoot);

      if (!state.editLayoutDiagRoots.has(messageRoot)) {
        state.editLayoutDiagRoots.add(messageRoot);
        DS.diagEvent?.("composer-control", "message-edit-gap-compacted", {
          measuredGap: Math.round(measuredGap),
          buttonGap: Math.round(buttonGap),
          counterGap: Math.round(counterGap),
          wantedHeight: Math.round(wantedHeight)
        });
      }
    }

    textarea.dataset.dsMobileMessageEditLayoutReady = "1";
  }
  function resizeAndroidMessageEdit(textarea) {
    if (!mobileLayoutActive()) return false;
    if (!isMessageEditTextarea(textarea) || !textarea.isConnected) return false;

    // New SpicyChat V2 edits use a text mirror for their caret/line layout.
    // Resizing is safe, but overriding only the textarea's padding or
    // line-height leaves the mirror unchanged and displaces the caret.
    // Let SpicyChat own text metrics, width and height; only constrain
    // overflow and gently compact the outer action row when necessary.
    const mirrorHost = textarea.closest('[data-testid="MessageEditor-Input"]');
    const nativeMirror = textarea.matches('.chatV2MarkdownTextarea-input') &&
      !!mirrorHost?.querySelector('[data-testid="MessageEditor-Input-Mirror"], .chatV2MarkdownTextarea-mirror');
    if (nativeMirror) {
      const viewportHeight = Math.max(320, Number(window.visualViewport?.height || window.innerHeight || 640));
      const maxHeight = Math.max(152, Math.min(260, viewportHeight * 0.38));
      setEditLayoutStyle(textarea, 'max-height', `${maxHeight}px`);
      setEditLayoutStyle(textarea, 'overflow-y', 'auto');
      setEditLayoutStyle(textarea, 'overscroll-behavior', 'contain');
      // Never set padding, line-height, box-sizing, or an explicit height here.
      // Those values must match V2's unmodified native mirror.
      repairMessageEditAncestors(textarea, Math.min(maxHeight, Math.ceil(textarea.getBoundingClientRect().height)));
      textarea.dataset.dsMobileMessageEditFixed = 'native-mirror';
      return true;
    }

    const viewportHeight = Math.max(
      320,
      Number(window.visualViewport?.height || window.innerHeight || 640)
    );

    const minHeight = 96;
    // Grow enough to make editing comfortable, then stop. Long edits scroll
    // inside the textarea so Save/Cancel stay reachable above the keyboard.
    const maxHeight = Math.max(152, Math.min(260, viewportHeight * 0.38));
    const previousScrollTop = Number(textarea.scrollTop || 0);
    const selectionEnd = Number(textarea.selectionEnd ?? textarea.value.length);
    const editingAtEnd = selectionEnd >= Math.max(0, textarea.value.length - 1);

    setEditLayoutStyle(textarea, "height", "auto");
    setEditLayoutStyle(textarea, "min-height", `${minHeight}px`);
    setEditLayoutStyle(textarea, "max-height", `${maxHeight}px`);
    setEditLayoutStyle(textarea, "box-sizing", "border-box");
    setEditLayoutStyle(textarea, "line-height", "1.5");
    setEditLayoutStyle(textarea, "padding-top", "6px");
    setEditLayoutStyle(textarea, "padding-bottom", "18px");
    setEditLayoutStyle(textarea, "scroll-padding-bottom", "22px");
    setEditLayoutStyle(textarea, "overscroll-behavior", "contain");

    const naturalHeight = Math.ceil(textarea.scrollHeight + 12);
    const wantedHeight = Math.max(
      minHeight,
      Math.min(maxHeight, naturalHeight)
    );
    const capped = naturalHeight > maxHeight;

    setEditLayoutStyle(textarea, "height", `${wantedHeight}px`);
    setEditLayoutStyle(textarea, 
      "overflow-y",
      capped ? "auto" : "hidden");

    textarea.dataset.dsMobileMessageEditFixed = "1";
    repairMessageEditAncestors(textarea, wantedHeight);

    const restoreEditScroll = () => {
      if (!mobileLayoutActive() || !textarea.isConnected) return;
      const maxScroll = Math.max(0, textarea.scrollHeight - textarea.clientHeight);
      if (!capped || maxScroll <= 0) {
        textarea.scrollTop = 0;
        return;
      }

      if (document.activeElement === textarea && editingAtEnd) {
        textarea.scrollTop = maxScroll;
      } else {
        textarea.scrollTop = Math.max(0, Math.min(previousScrollTop, maxScroll));
      }
    };

    restoreEditScroll();
    requestAnimationFrame(restoreEditScroll);
    return true;
  }
  function normalizeAndroidMessageEditors() {
    if (!mobileLayoutActive()) return;

    cleanupStaleMessageEditLayoutFixes();

    // Only native message editors can need the compact Save/Cancel layout.
    // Scanning every textarea also visits the composer and optional QoL dialogs.
    document.querySelectorAll("[id^='message-'] textarea").forEach(textarea => {
      if (isMessageEditTextarea(textarea)) {
        resizeAndroidMessageEdit(textarea);
      }
    });
  }

  function scheduleAndroidMessageEditResize(textarea = null, reason = "mount") {
    if (!mobileLayoutActive()) return;
    // A keyboard resize without an active editor must not scan the whole chat.
    // A newly mounted editor is discovered by the structural mutation path.
    const editor = textarea?.isConnected && isMessageEditTextarea(textarea)
      ? textarea
      : (document.activeElement instanceof HTMLTextAreaElement && isMessageEditTextarea(document.activeElement)
        ? document.activeElement : null);
    if (!editor) return;

    clearTimeout(state.editResizeTimer);
    if (reason === "typing" || reason === "viewport") {
      // Critical: do not write multiple textarea styles, read scrollHeight,
      // inspect Save/Cancel layout, or schedule rAF per keystroke/IME event.
      // Only repair after the input or soft keyboard has settled.
      cancelAnimationFrame(state.editResizeRaf);
      state.editResizeRaf = 0;
      state.editResizeTimer = setTimeout(() => {
        state.editResizeTimer = 0;
        if (editor.isConnected && isMessageEditTextarea(editor)) resizeAndroidMessageEdit(editor);
      }, reason === "typing" ? 480 : 210);
      return;
    }

    // New/focused editors still get an immediate initial repair.
    if (state.editResizeRaf) return;
    state.editResizeRaf = requestAnimationFrame(() => {
      state.editResizeRaf = 0;
      if (editor.isConnected && isMessageEditTextarea(editor)) resizeAndroidMessageEdit(editor);
    });
  }

  function scheduleMobileSendWrapperNormalize(scanEdits = false) {
    state.mobileScanEditsPending ||= scanEdits;
    if (state.mobileNormalizeRaf) return;
    state.mobileNormalizeRaf = requestAnimationFrame(() => {
      state.mobileNormalizeRaf = 0;
      normalizeMobileSendWrapper();
      if (state.mobileScanEditsPending) normalizeAndroidMessageEditors();
      state.mobileScanEditsPending = false;
    });
  }

  function installMobileChatLayoutFixes() {
    if (!mobileLayoutActive() || state.mobileListenersInstalled) return;
    state.mobileListenersInstalled = true;
    state.mobileAbort = new AbortController();
    const signal = state.mobileAbort.signal;

    const mobileMutationTouchesComposer = records => records.some(record => {
      if (record.type !== "childList") return false;
      // QoL's own edit-layout style changes are not child-list mutations; only
      // native composer/editor mounts cause a repair. No periodic full-chat scan.

      const nodes = [
        ...Array.from(record.addedNodes || []),
        ...Array.from(record.removedNodes || [])
      ];

      return nodes.some(node => {
        if (!(node instanceof Element)) return false;

        const selector = [
          "textarea",
          "[contenteditable='true']",
          "button[aria-label='generate-image']",
          "button[data-testid='ImageGenerationButton']"
        ].join(",");

        if (node.matches?.(selector)) return true;
        if (node.querySelector?.(selector)) return true;

        // Never query the parent subtree of every changed node: an ordinary
        // React re-render can give it the entire chat as parent.
        return false;
      });
    });

    state.mobileObserver = new MutationObserver(records => {
      if (!mobileMutationTouchesComposer(records)) return;
      scheduleMobileSendWrapperNormalize(true);
    });

    const mobileObserveRoot = document.body || document.documentElement;
    if (mobileObserveRoot instanceof Node) {
      state.mobileObserver.observe(mobileObserveRoot, {
        childList: true,
        subtree: true
      });
    }

    document.addEventListener("focusin", event => {
      const textarea = event.target;
      if (!isMessageEditTextarea(textarea)) return;
      scheduleAndroidMessageEditResize(textarea);
    }, { capture: true, signal });

    document.addEventListener("input", event => {
      const textarea = event.target;
      if (!isMessageEditTextarea(textarea)) return;
      scheduleAndroidMessageEditResize(textarea, "typing");
    }, { capture: true, signal });

    window.addEventListener("resize", () => {
      // Soft keyboards usually change height, not width. A keyboard opening
      // must not wake the full composer normalization path.
      const width = Math.round(window.innerWidth || 0);
      if (width !== state.lastMobileViewportWidth) {
        state.lastMobileViewportWidth = width;
        scheduleMobileSendWrapperNormalize(true);
      }
      scheduleAndroidMessageEditResize(null, "viewport");
    }, { passive: true, signal });

    window.visualViewport?.addEventListener("resize", () => {
      scheduleAndroidMessageEditResize(null, "viewport");
    }, { passive: true, signal });
  }

  DS.removeMobileChatLayoutFixes = () => {
    if (!state.mobileListenersInstalled) return;
    state.mobileAbort?.abort(); state.mobileObserver?.disconnect();
    clearTimeout(state.editResizeTimer); cancelAnimationFrame(state.editResizeRaf); cancelAnimationFrame(state.mobileNormalizeRaf);
    state.editResizeTimer = state.editResizeRaf = state.mobileNormalizeRaf = 0;
    state.mobileScanEditsPending = false;
    for (const node of [...state.editLayoutTouchedNodes]) restoreEditLayoutNode(node);
    document.querySelectorAll("[data-ds-mobile-message-edit-fixed],[data-ds-mobile-message-edit-layout-ready]").forEach(node => { delete node.dataset.dsMobileMessageEditFixed; delete node.dataset.dsMobileMessageEditLayoutReady; });
    clearMobileComposerOverrides();
    state.mobileListenersInstalled = false; state.lastMobileRoute = ""; firefoxComposerCleaned = false;
  };
  DS.applyMobileChatLayoutFixes = function applyMobileChatLayoutFixes() {
    if (!mobileLayoutActive()) { DS.removeMobileChatLayoutFixes(); return; }
    const route = String(location.pathname || "");
    const needsInitialPass = route !== state.lastMobileRoute || !state.mobileListenersInstalled;
    state.lastMobileRoute = route;
    state.lastMobileViewportWidth = Math.round(window.innerWidth || 0);
    installMobileChatLayoutFixes();
    // Runtime slow passes can fire during typing and native edits. Once the
    // observer is installed, structural changes request repairs themselves.
    if (!needsInitialPass) return;
    normalizeMobileSendWrapper();
    normalizeAndroidMessageEditors();
  };

  DS.beginFollowNewestChatMessage = () => {};
  DS.isFollowingNewestMessage = () => false;

  DS.applyComposerControl = function applyComposerControl() {
    if (shouldKeepChatPositionWhileTyping()) {
      installTypingScrollGuard();
    } else {
      stopTypingScrollGuard();
    }

    if (!shouldKeepComposerEnabled()) {
      disconnectComposerObserver();
      if (DS.state.composerControlWasActive) {
        getMessageTextareas().forEach(textarea => {
          DS.setClassState?.(textarea, "ds-composer-forced-enabled", false);
        });
      }
      DS.state.composerControlWasActive = false;
      return;
    }

    DS.state.composerControlWasActive = true;
    ensureComposerObserver();
    getLockableComposerTextareas().forEach(textarea => {
      forceEnableTextarea(textarea);
      scheduleComposerHeightRepair(textarea);
    });
  };
})();

}

// Bounded, explicitly started Continue presses. Native chat remains authoritative.
// No API calls, retries, persistent run state, or idle polling.
if (!window.__DSQ_TAB_GATE__?.paused) (() => {
  'use strict';
  const DS = window.DragonScriptQoL;
  if (!DS) return;
  const ID = 'ds-qol-continue-queue';
  const BUTTON = 'button[data-testid="ReplyActionRow-ContinueButton"][aria-label="Continue"]';
  const LIST = '[data-testid="ChatMessageList"]';
  const CONTENT = '[data-testid="ChatBubble-Content"], [data-testid="ChatMessageContentV2"]';
  const COMPOSER = '[data-testid="ChatV2MessageBox-Textarea-Input"]';
  const CONTROLS = '[data-testid="ChatV2MessageBox-Controls"]';
  const BOX = '[data-testid="ChatV2MessageBox"]';
  const ERROR = '[data-testid="ChatBubbleRequestErrorAlert"], [data-testid="ChatSendErrorBanner"]';
  const MAX = 10, TIMEOUT = 120000, INTERVAL = 250, SETTLE = 750;
  let dispatching = false;
  let run = null, panel = null, timer = 0, count = 3, status = '', scope = '', listeners = null;
  function route() {
    const p = DS.getPageState?.();
    return p?.isSingleChatPage && p.chatId && p.conversationId ? `${p.chatId}/${p.conversationId}` : '';
  }
  function wanted() {
    return DS.state?.settings?.enabled === true && DS.state.settings.enableContinueQueue === true &&
      !!route() && !DS.isQolPausedForTab?.() && !DS.isQolWorkerTab?.() && !DS.state?.qolBackgroundWorker &&
      DS.canStartForegroundWork?.() !== false;
  }
  function visible(el) {
    if (!el?.isConnected || !el.getClientRects().length || el.closest('[hidden], [aria-hidden="true"], [inert]')) return false;
    const s = getComputedStyle(el);
    return s.visibility !== 'hidden' && s.display !== 'none' && s.pointerEvents !== 'none' && s.opacity !== '0';
  }
  function snapshot() {
    const list = document.querySelector(LIST);
    // Only the latest native reply, never an earlier message or a similarly named control.
    const item = list?.lastElementChild;
    if (!item?.matches('[data-testid="ChatMessageItem"]')) return { ready:false };
    const root = item.matches('[id^="message-"]') ? item : item.querySelector('[id^="message-"]');
    const id = root?.id || '';
    const content = item.querySelector(CONTENT);
    if (!/^message-[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id) || content?.closest('[data-chat-bubble-side="user"], [data-chat-side="user"]')) return { ready:false };
    const text = content?.textContent || '';
    const b = item.querySelector(BUTTON);
    const ready = !!(id && id !== 'message-undefined' && text.trim() && b && visible(b) &&
      !b.disabled && !b.matches('[aria-disabled="true"], :disabled') &&
      !b.closest('[aria-busy="true"]') && !item.querySelector('textarea, [contenteditable="true"], [aria-busy="true"]'));
    return { ready, id, text, button:b };
  }
  function blockingReason() {
    if (document.hidden) return 'Tab hidden';
    if (!wanted() || route() !== run?.scope || location.pathname !== run?.path) return 'Chat or settings changed';
    if (DS.state?.bulkChatHistoryLoadActive) return 'History loading';
    if (DS.isAutoImageJobRunning?.()) return 'Auto IMG job active';
    if (run && !DS.foregroundWorkCurrent?.(run.owner) && DS.foregroundWorkCurrent) return 'Tab inactive';
    if (Array.from(document.querySelectorAll(ERROR)).some(visible)) return 'Native generation error';
    if (Array.from(document.querySelectorAll('[role="dialog"], [aria-modal="true"]')).some(visible)) return 'Native dialog opened';
    if (Array.from(document.querySelectorAll('[role="alert"], [data-sonner-toast]')).some(el =>
      visible(el) && !el.closest(LIST) && /rate.limit|daily limit|generation limit|try again later|quota|failed to generate|something went wrong|too many requests/i.test(el.textContent || ''))) return 'Native limit or error';
    if (document.querySelector(COMPOSER)?.value?.trim()) return 'Message draft present';
    return '';
  }
  function paint() {
    if (!panel) return;
    const active = !!run;
    const input = panel.querySelector('input');
    if(input.disabled!==active)input.disabled=active;
    const start = panel.querySelector('[data-start]');
    if(start.hidden!==active)start.hidden=active;
    const text=`▶ ×${count}`;
    if(start.textContent!==text)start.textContent=text;
    const cancel = panel.querySelector('[data-cancel]');
    if(cancel.hidden===active)cancel.hidden=!active;
    const next = active ? `${run.sent}/${run.total} · ${run.pausedAt !== null?'Paused':run.inFlight?'Waiting':'Ready'}` : status;
    const label = panel.querySelector('[role="status"]');
    if (label.textContent !== next) label.textContent = next;
    if (label.title !== next) label.title = next;
  }
  function finish(reason, complete = false) {
    if (!run) return;
    const done = run;
    run = null;
    if (timer) clearTimeout(timer);
    timer = 0;
    listeners?.abort(); listeners = null;
    status = complete ? `Done · ${done.sent}/${done.total} replies observed` :
      `${reason} · ${done.sent}/${done.total} pressed${done.inFlight?' (last reply may still finish)':''}`;
    paint();
    DS.diagEvent?.('continue-queue', complete?'complete':'stopped', { reason, requested:done.total, pressed:done.sent, confirmed:done.confirmed });
  }
  function schedule() { if (run && run.pausedAt === null && !timer) timer = setTimeout(() => {timer=0; tick();}, INTERVAL); }
  function pauseHidden() {
    if (!run || run.pausedAt !== null) return;
    run.pausedAt=Date.now(); run.candidate=null;
    if (timer) clearTimeout(timer);
    timer=0; paint();
    DS.diagEvent?.('continue-queue','paused',{reason:'tab-hidden',requested:run.total,pressed:run.sent,confirmed:run.confirmed});
  }
  function resumeVisible() {
    if (!run || run.pausedAt === null || document.hidden) return;
    // Keep the original owner and conversation. Explicit runtime suspension, navigation,
    // or a lost Android ownership token still cancels rather than dispatching a stale run.
    const reason=blockingReason();
    if (reason) return finish(reason);
    const elapsed=Date.now()-run.pausedAt;
    run.pausedAt=null; run.candidate=null;
    // Bound a paused sequence too; never start unexpectedly after a long absence.
    if (elapsed>300000 || Date.now()>run.deadline+300000) return finish('Paused too long');
    run.deadline+=elapsed;
    DS.diagEvent?.('continue-queue','resumed',{reason:'tab-visible',requested:run.total,pressed:run.sent,confirmed:run.confirmed});
    paint(); tick();
  }
  function tick() {
    if (!run) return;
    if (document.hidden) return pauseHidden();
    if (run.pausedAt !== null) return resumeVisible();
    const reason = blockingReason();
    if (reason) return finish(reason);
    if (Date.now() > run.deadline) return finish('Timed out waiting for native reply');
    mount();
    if (!run) return;
    if (DS.nativeGenerationActivityObserved?.()) {
      if (run.inFlight) run.sawBusy=true;
      run.candidate=null;
      return schedule();
    }
    const now = snapshot();
    if (!now.ready) { if (run.inFlight) run.sawBusy = true; run.candidate = null; return schedule(); }
    if (run.inFlight) {
      // Reappearance alone is insufficient: a native error or remount may expose the old button.
      // Require changed reply evidence and either a busy transition or a new native message ID.
      if ((now.id === run.before.id && now.text === run.before.text) ||
          (!run.sawBusy && now.id === run.before.id)) { run.candidate=null; return schedule(); }
    }
    const t = Date.now();
    if (!run.candidate || run.candidate.id !== now.id || run.candidate.text !== now.text || run.candidate.button !== now.button) {
      run.candidate = { id:now.id, text:now.text, button:now.button, at:t };
      return schedule();
    }
    if (t - run.candidate.at < (DS.saiToolkitReplySettleMs?.(SETTLE) ?? SETTLE)) return schedule();
    if (run.inFlight) {
      run.confirmed++; run.inFlight=false;
      if (run.sent >= run.total) return finish('Complete', true);
    }
    // Revalidate immediately before the single native click. Never enable a disabled button.
    const check = snapshot();
    if (!check.ready || check.button !== now.button || check.id !== now.id || check.text !== now.text) { run.candidate=null; return schedule(); }
    const finalReason = blockingReason();
    if (finalReason) return finish(finalReason);
    if (DS.nativeGenerationActivityObserved?.()) { run.candidate=null; return schedule(); }
    run.before = { id:check.id, text:check.text }; run.inFlight=true; run.sawBusy=false; run.candidate=null;
    run.sent++; run.deadline=Date.now()+TIMEOUT; paint();
    try { dispatching=true; check.button.click(); } catch { return finish('Native Continue click failed'); } finally { dispatching=false; }
    schedule();
  }
  function start() {
    if (run || !wanted() || document.hidden) return;
    run = { scope:route(), path:location.pathname, owner:DS.foregroundWorkToken?.(), total:count, sent:0, confirmed:0, inFlight:false, sawBusy:false, candidate:null, before:null, pausedAt:null, deadline:Date.now()+TIMEOUT };
    const reason = blockingReason();
    if (reason) return finish(reason);
    listeners = new AbortController(); const signal=listeners.signal;
    document.addEventListener('visibilitychange', () => {if(document.hidden)pauseHidden();else resumeVisible();}, {signal});
    window.addEventListener('pagehide', () => finish('Page left'), {signal});
    window.addEventListener('popstate', () => finish('Chat changed'), {signal});
    document.addEventListener('keydown', e => {if(e.isTrusted && e.key==='Escape')finish('Cancelled');else if(e.isTrusted && e.key==='Enter' && e.target?.matches?.(COMPOSER))finish('Manual action');}, {capture:true,signal});
    document.addEventListener('input', e => {if(e.isTrusted && !panel?.contains(e.target))finish('Manual input');}, {capture:true,signal});
    document.addEventListener('click', e => {
      if (dispatching || panel?.contains(e.target)) return;
      const native = e.target?.closest?.('button[data-testid="ReplyActionRow-RegenerateButton"],button[aria-label="RefreshCcw-button"],'+BUTTON+',button[aria-label="send-message"],button[data-testid="ChatV2MessageBox-ImageGenerationButton"],.sai-recover-btn');
      if (native) return finish(e.isTrusted ? 'Manual action' : 'External native action');
      if (e.isTrusted && e.target?.closest?.('button, [role="button"], a[href], [role="menuitem"]')) finish('Manual action');
    }, {capture:true,signal});
    paint(); tick();
  }
  function makePanel() {
    const el=document.createElement('div'); el.id=ID; el.dataset.dsOwned='1'; el.className='ds-continue-queue';
    const input=document.createElement('input'); input.type='number'; input.min='1'; input.max=String(MAX); input.step='1'; input.value=String(count); input.setAttribute('aria-label','Number of Continue presses (1–10)');
    input.addEventListener('change', () => {count=Math.max(1,Math.min(MAX,Math.trunc(Number(input.value)||3)));input.value=String(count);paint();});
    const go=document.createElement('button');go.type='button';go.dataset.start='1';go.title='Start a finite sequence of native Continue presses. Each uses normal generation quota.';go.setAttribute('aria-label','Start Continue queue');
    go.addEventListener('click',e=>{e.preventDefault();e.stopPropagation();if(!e.isTrusted)return;count=Math.max(1,Math.min(MAX,Math.trunc(Number(input.value)||3)));input.value=String(count);start();});
    const cancel=document.createElement('button');cancel.type='button';cancel.dataset.cancel='1';cancel.textContent='× Stop';cancel.setAttribute('aria-label','Cancel Continue queue');cancel.title='Stop future presses. The current native generation may finish.';cancel.addEventListener('click',e=>{e.preventDefault();e.stopPropagation();finish('Cancelled');});
    const label=document.createElement('span');label.setAttribute('role','status');label.setAttribute('aria-live','polite');
    el.append(input,go,cancel,label);return el;
  }
  function mount() {
    if (!wanted()) { DS.removeContinueQueue(); return; }
    const nextScope=route();
    if (scope!==nextScope) {if(run)finish('Chat changed');scope=nextScope;status='';}
    const controls=document.querySelector(CONTROLS);
    // Mount in a separate compact row above the input row, never INSIDE its
    // non-wrapping flex layout. Both 4.13.8 captures use this exact container.
    const row=controls?.parentElement;
    const host=row?.parentElement;
    if (!row || !host || !row.closest(BOX) || !row.querySelector(COMPOSER)) {
      panel?.remove();
      return;
    }
    if (!panel) panel=makePanel();
    if (panel.parentElement!==host || panel.nextElementSibling!==row) row.before(panel);
    paint();
  }
  DS.isContinueQueueRunning=()=>!!run;
  DS.hasActiveContinueWork=()=>!!run && (run.pausedAt===null || Date.now()-run.pausedAt<=300000);
  DS.applyContinueQueue=mount;
  DS.removeContinueQueue=()=>{finish('Stopped');panel?.remove();panel=null;scope='';status='';};
  DS.androidLifecycle?.subscribe?.(()=>{if(run && DS.canStartForegroundWork?.()===false)finish('Tab inactive');});
})();
