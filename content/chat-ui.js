if (!window.__DSQ_TAB_GATE__?.paused) {
(() => {
  "use strict";

  const DS = window.DragonScriptQoL;

  function restoreChatUiReasons(reasons) {
    if (!reasons.length) return;
    DS.qsa(reasons.map(reason => `[data-ds-reason="${reason}"]`).join(",")).forEach(el => DS.unhideElement(el));
  }
  DS.restoreChatUiReason = reason => restoreChatUiReasons([reason]);

  const OOC_SHORTCUT_CLASS = "ds-chat-ooc-shortcut";
  const OOC_WRAPPER_CLASS = "ds-chat-ooc-shortcut-wrapper";
  let asteriskAutoPairInstalled = false;

  function isVisibleElement(element) {
    if (!element || !document.contains(element)) return false;
    const style = getComputedStyle(element);
    if (style.display === "none" || style.visibility === "hidden") return false;
    return element.getClientRects().length > 0;
  }

  function composerFieldNear(control) {
    const selectors =
      'textarea, input[type="text"], [contenteditable="true"][role="textbox"], [contenteditable="true"]';

    for (let node = control; node && node !== document.body; node = node.parentElement) {
      const fields = DS.qsa(selectors, node).filter(isVisibleElement);
      if (fields.length) return fields[fields.length - 1];
      if (node.id === "root") break;
    }

    const fields = DS.qsa(selectors)
      .filter(isVisibleElement)
      .filter(field => !field.closest("#ds-qol-panel, [id^='message-']"));

    return fields.sort((a, b) => {
      const aText = DS.normalize(
        `${a.getAttribute("placeholder") || ""} ${a.getAttribute("aria-label") || ""}`
      );
      const bText = DS.normalize(
        `${b.getAttribute("placeholder") || ""} ${b.getAttribute("aria-label") || ""}`
      );
      const aScore = aText.includes("message") ? 10 : 0;
      const bScore = bText.includes("message") ? 10 : 0;
      if (aScore !== bScore) return bScore - aScore;
      return b.getBoundingClientRect().top - a.getBoundingClientRect().top;
    })[0] || null;
  }

  function setNativeTextValue(field, nextValue, replacement, selectionStart, selectionEnd) {
    const prototype = field.tagName === "TEXTAREA"
      ? HTMLTextAreaElement.prototype
      : HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(prototype, "value")?.set;

    if (setter) setter.call(field, nextValue);
    else field.value = nextValue;

    try {
      field.dispatchEvent(new InputEvent("input", {
        bubbles: true,
        inputType: "insertReplacementText",
        data: replacement
      }));
    } catch {
      field.dispatchEvent(new Event("input", { bubbles: true }));
    }
    field.dispatchEvent(new Event("change", { bubbles: true }));

    try {
      field.focus({ preventScroll: true });
      field.setSelectionRange(selectionStart, selectionEnd);
    } catch {}
  }

  function isComposerTypingField(field) {
    if (!field || field.closest?.("#ds-qol-panel")) return false;
    const typingField = field.closest?.("textarea, input, [contenteditable='true']") || field;
    if (!(typingField.tagName === "TEXTAREA" || typingField.tagName === "INPUT" || typingField.isContentEditable)) return false;
    return composerFieldNear(document.body) === typingField;
  }

  function contentEditableCaretOffset(field, range) {
    const pre = range.cloneRange();
    pre.selectNodeContents(field);
    pre.setEnd(range.startContainer, range.startOffset);
    return pre.toString().length;
  }

  function setContentEditableSelectionByOffsets(field, start, end = start) {
    const walker = document.createTreeWalker(field, NodeFilter.SHOW_TEXT);
    let pos = 0;
    let startNode = null, endNode = null, startOffset = 0, endOffset = 0;
    let node;
    while ((node = walker.nextNode())) {
      const next = pos + String(node.nodeValue || "").length;
      if (!startNode && start <= next) { startNode = node; startOffset = Math.max(0, start - pos); }
      if (!endNode && end <= next) { endNode = node; endOffset = Math.max(0, end - pos); break; }
      pos = next;
    }
    if (!startNode) {
      startNode = field;
      startOffset = field.childNodes.length;
    }
    if (!endNode) { endNode = startNode; endOffset = startOffset; }
    const selection = window.getSelection?.();
    if (!selection) return;
    const nextRange = document.createRange();
    try {
      nextRange.setStart(startNode, Math.min(startOffset, startNode.nodeType === Node.TEXT_NODE ? startNode.nodeValue.length : startNode.childNodes.length));
      nextRange.setEnd(endNode, Math.min(endOffset, endNode.nodeType === Node.TEXT_NODE ? endNode.nodeValue.length : endNode.childNodes.length));
      selection.removeAllRanges();
      selection.addRange(nextRange);
    } catch {}
  }

  function dispatchContentEditableInput(field, data) {
    try { field.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText", data })); }
    catch { field.dispatchEvent(new Event("input", { bubbles: true })); }
  }

  function autoPairContentEditable(field) {
    const selection = window.getSelection?.();
    if (!selection?.rangeCount) return false;
    const range = selection.getRangeAt(0);
    if (!field.contains(range.commonAncestorContainer)) return false;

    const start = contentEditableCaretOffset(field, range);
    const selected = range.toString();
    const text = String(field.textContent || "");

    if (!selected && text.charAt(start) === "*") {
      setContentEditableSelectionByOffsets(field, start + 1, start + 1);
      return true;
    }

    range.deleteContents();
    const replacement = selected ? `*${selected}*` : "**";
    const textNode = document.createTextNode(replacement);
    range.insertNode(textNode);
    field.focus();
    const nextStart = start + 1;
    const nextEnd = selected ? nextStart + selected.length : nextStart;
    setContentEditableSelectionByOffsets(field, nextStart, nextEnd);
    dispatchContentEditableInput(field, replacement);
    return true;
  }

  function installAsteriskAutoPairing() {
    if (asteriskAutoPairInstalled) return;
    asteriskAutoPairInstalled = true;

    document.addEventListener("beforeinput", event => {
      const settings = DS.state?.settings || {};
      if (!settings.enabled || !settings.autoPairAsterisks || !DS.isSingleChatPage?.()) return;
      if (event.inputType !== "insertText" || event.data !== "*") return;

      const field = event.target?.closest?.("textarea, input, [contenteditable='true']") || event.target;
      if (!isComposerTypingField(field)) return;

      event.preventDefault();

      if (field.isContentEditable) {
        autoPairContentEditable(field);
        return;
      }

      const value = String(field.value || "");
      const start = Number.isFinite(field.selectionStart) ? field.selectionStart : value.length;
      const end = Number.isFinite(field.selectionEnd) ? field.selectionEnd : start;

      if (end > start) {
        const selected = value.slice(start, end);
        const replacement = `*${selected}*`;
        const nextValue = `${value.slice(0, start)}${replacement}${value.slice(end)}`;
        setNativeTextValue(field, nextValue, replacement, start + 1, end + 1);

        return;
      }

      // If the cursor is already sitting in front of the closing asterisk that
      // QoL inserted earlier, pressing * simply moves over it instead of
      // creating a third star.
      if (value.charAt(start) === "*") {
        try {
          field.setSelectionRange(start + 1, start + 1);
        } catch {}

        return;
      }

      const replacement = "**";
      const nextValue = `${value.slice(0, start)}${replacement}${value.slice(end)}`;
      setNativeTextValue(field, nextValue, replacement, start + 1, start + 1);

    }, true);
  }

  DS.setAutoPairAsterisks = async function setAutoPairAsterisks(enabled) {
    const settings = DS.state?.settings;
    if (!settings) return false;

    settings.autoPairAsterisks = !!enabled;
    if (settings.autoPairAsterisks) installAsteriskAutoPairing();

    await DS.saveSettingsPatch?.({ autoPairAsterisks: settings.autoPairAsterisks });
    DS.updateQuickPanel?.();
    return settings.autoPairAsterisks;
  };

  DS.toggleAutoPairAsterisks = function toggleAutoPairAsterisks() {
    return DS.setAutoPairAsterisks?.(!DS.state?.settings?.autoPairAsterisks);
  };

  let chatEnterBehaviorInstalled = false;
  let lastHandledEnterAt = 0;
  let lastHandledEnterField = null;
  let allowNativeLineBreakUntil = 0;
  let allowNativeLineBreakField = null;

  function composerEnterBehavior() {
    const raw = String(DS.state?.settings?.chatEnterKeyBehavior || "site-default");
    return ["site-default", "send", "newline"].includes(raw) ? raw : "site-default";
  }

  function insertComposerNewline(field) {
    if (!field) return false;
    if (field.isContentEditable) {
      field.focus?.({ preventScroll: true });
      const selection = window.getSelection?.();
      let range = selection?.rangeCount ? selection.getRangeAt(0) : null;
      if (!range || !field.contains(range.commonAncestorContainer)) {
        range = document.createRange();
        range.selectNodeContents(field);
        range.collapse(false);
        selection?.removeAllRanges();
        selection?.addRange(range);
      }
      range.deleteContents();
      const node = document.createTextNode("\n");
      range.insertNode(node);
      const next = document.createRange();
      next.setStartAfter(node);
      next.collapse(true);
      selection?.removeAllRanges();
      selection?.addRange(next);
      try {
        field.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertLineBreak", data: null }));
      } catch {
        field.dispatchEvent(new Event("input", { bubbles: true }));
      }
      return true;
    }

    if (!(field instanceof HTMLTextAreaElement) && !(field instanceof HTMLInputElement)) return false;
    const value = String(field.value || "");
    const start = Number.isFinite(field.selectionStart) ? field.selectionStart : value.length;
    const end = Number.isFinite(field.selectionEnd) ? field.selectionEnd : start;
    const nextValue = `${value.slice(0, start)}\n${value.slice(end)}`;
    setNativeTextValue(field, nextValue, "\n", start + 1, start + 1);
    return true;
  }

  function visibleSendButton(field = null) {
    const isVisibleEnabledButton = button => {
      if (!(button instanceof HTMLButtonElement) || button.disabled) return false;
      const style = getComputedStyle(button);
      return style.display !== "none" && style.visibility !== "hidden" && button.getClientRects().length > 0;
    };

    const explicit = DS.qsa(
      'button[aria-label="send-message"], button[aria-label*="send" i], button[data-testid*="send" i], button[title*="send" i]'
    ).find(isVisibleEnabledButton);
    if (explicit) return explicit;

    // SpicyChat currently swaps the right-side voice button for Send when the
    // composer has text. Keep a narrow structural fallback for markup variants
    // where that Send button has no stable aria-label/test id. Never use it for
    // an empty composer and never mistake voice/image/OOC controls for Send.
    const text = field instanceof HTMLTextAreaElement || field instanceof HTMLInputElement
      ? String(field.value || "")
      : String(field?.textContent || "");
    if (!field || !text.trim()) return null;

    let shell = field.parentElement;
    for (let depth = 0; shell && depth < 6; depth += 1, shell = shell.parentElement) {
      const buttons = DS.qsa("button", shell).filter(isVisibleEnabledButton);
      if (!buttons.length) continue;
      const fallback = [...buttons].reverse().find(button => {
        const descriptor = [
          button.getAttribute("aria-label"),
          button.getAttribute("data-testid"),
          button.getAttribute("title"),
          button.textContent
        ].filter(Boolean).join(" ").toLowerCase();
        return !/(voice|record|microphone|image|ooc|suggest|auto.?generate|plus|attach|upload)/i.test(descriptor);
      });
      if (fallback && fallback !== field) return fallback;
    }
    return null;
  }

  function sendComposerMessage(field) {
    const button = visibleSendButton(field);
    if (!button) {
      DS.setQuickStatus?.("SpicyChat's Send button is not ready yet.");
      return false;
    }
    try { field?.focus?.({ preventScroll: true }); } catch {}
    button.click();
    return true;
  }

  function handleConfiguredEnter(event, source) {
    const settings = DS.state?.settings || {};
    if (!settings.enabled || !DS.isSingleChatPage?.()) return false;
    const mode = composerEnterBehavior();
    if (mode === "site-default") return false;

    const inputType = String(event.inputType || "");
    const isBeforeInput = source === "beforeinput";
    const isLineBreak = isBeforeInput
      ? (inputType === "insertLineBreak" || inputType === "insertParagraph")
      : event.key === "Enter";
    if (!isLineBreak || event.isComposing) return false;

    const field = event.target?.closest?.("textarea, input, [contenteditable='true']") || event.target;
    if (!isComposerTypingField(field)) return false;

    const now = Date.now();
    if (isBeforeInput && allowNativeLineBreakField === field && now < allowNativeLineBreakUntil) {
      allowNativeLineBreakField = null;
      allowNativeLineBreakUntil = 0;
      return false;
    }

    if (!isBeforeInput && (event.ctrlKey || event.metaKey || event.altKey)) return false;

    if (mode === "send") {
      // Hardware Shift+Enter keeps SpicyChat's native line-break behavior. Mark
      // the following beforeinput so the mobile/IME listener does not turn that
      // same physical keypress into a send.
      if (!isBeforeInput && event.shiftKey) {
        allowNativeLineBreakField = field;
        allowNativeLineBreakUntil = now + 350;
        return false;
      }
      event.preventDefault?.();
      event.stopImmediatePropagation?.();
      if (isBeforeInput && lastHandledEnterField === field && now - lastHandledEnterAt < 180) return true;
      lastHandledEnterField = field;
      lastHandledEnterAt = now;
      sendComposerMessage(field);
      return true;
    }

    // newline mode: Return/Enter always edits the existing composer and the
    // visible Send button remains the explicit submit action. This catches both
    // desktop keydown and Android/iOS beforeinput/IME line-break events.
    event.preventDefault?.();
    event.stopImmediatePropagation?.();
    if (isBeforeInput && lastHandledEnterField === field && now - lastHandledEnterAt < 180) return true;
    lastHandledEnterField = field;
    lastHandledEnterAt = now;
    insertComposerNewline(field);
    return true;
  }

  function installChatEnterBehavior() {
    if (chatEnterBehaviorInstalled) return;
    chatEnterBehaviorInstalled = true;
    document.addEventListener("keydown", event => handleConfiguredEnter(event, "keydown"), true);
    document.addEventListener("beforeinput", event => handleConfiguredEnter(event, "beforeinput"), true);
  }

  DS.restoreSendMessageControl = function restoreSendMessageControl() {
    DS.qsa('[data-ds-reason="chat-ui:voice"]').forEach(el => {
      DS.unhideElement(el);
    });

    DS.qsa('button[aria-label="send-message"]').forEach(button => {
      let el = button;

      for (
        let i = 0;
        el && i < 8;
        i++, el = el.parentElement
      ) {
        if (
          el === document.body ||
          el.id === "root"
        ) {
          break;
        }

        const reason = String(
          el.dataset.dsReason || ""
        );

        if (reason.startsWith("chat-ui:")) {
          DS.unhideElement(el);
        }
      }
    });
  };

  DS.hideSmallControlWrapper =
    function hideSmallControlWrapper(
      button,
      reason,
      preferredSelectors = []
    ) {
      if (!button) return;

      for (const selector of preferredSelectors) {
        const wrapper = button.closest(selector);

        if (
          !wrapper ||
          wrapper === document.body ||
          wrapper.id === "root"
        ) {
          continue;
        }

        const buttons = DS.qsa(
          "button",
          wrapper
        );

        const textboxes = DS.qsa(
          "textarea, input[type='text'], [contenteditable='true'], [role='textbox']",
          wrapper
        );

        const containsSendButton =
          !!wrapper.querySelector(
            'button[aria-label="send-message"]'
          );

        const text =
          DS.normalize(wrapper.textContent);

        if (
          buttons.length === 1 &&
          textboxes.length === 0 &&
          !containsSendButton &&
          text.length < 80
        ) {
          DS.hideElement(
            wrapper,
            reason
          );

          return;
        }
      }

      DS.hideElement(
        button,
        reason
      );
    };

  let stackedComposerAlignmentRaf = 0;
  let stackedComposerResizeInstalled = false;

  function findStackedComposerLayout() {
    const textarea = document.querySelector('textarea[placeholder="Message..."], textarea[placeholder*="Message"]');
    if (!(textarea instanceof HTMLTextAreaElement)) return null;
    const bubble = textarea.closest("div.grow.border-1") || textarea.parentElement?.parentElement;
    const row = bubble?.closest("div.flex.items-end.gap-sm.w-full") || bubble?.parentElement?.parentElement;
    if (!(bubble instanceof HTMLElement) || !(row instanceof HTMLElement)) return null;
    return { textarea, bubble, row };
  }

  function clearStackedComposerAlignment() {
    cancelAnimationFrame(stackedComposerAlignmentRaf);
    stackedComposerAlignmentRaf = 0;
    document.querySelectorAll('[data-ds-stacked-composer-row="1"]').forEach(row => {
      row.removeAttribute("data-ds-stacked-composer-row");
      row.style.removeProperty("--ds-stacked-composer-shift");
    });
    document.querySelectorAll('[data-ds-stacked-composer-bubble="1"]').forEach(bubble => {
      bubble.removeAttribute("data-ds-stacked-composer-bubble");
      bubble.style.removeProperty("--ds-stacked-composer-width");
    });
  }

  function measureStackedMessageLane() {
    const rows = [...document.querySelectorAll(
      'div[id^="message-"] > div > div > div.w-full.flex.mb-lg.bg-transparent.items-center'
    )].filter(row => row.getClientRects().length);
    return rows.at(-1)?.getBoundingClientRect?.() || null;
  }

  function scheduleStackedComposerAlignment(active = true) {
    // Keep stacked *messages*, but do not resize or translate the native
    // composer on Firefox Android: that can desynchronize its caret handle.
    const ua = String(navigator.userAgent || "");
    const firefoxAndroid = /Android/i.test(ua) && /(?:Firefox|Fennec|Focus)\//i.test(ua);
    if (!active || firefoxAndroid) {
      clearStackedComposerAlignment();
      return;
    }

    const composer = findStackedComposerLayout();
    if (!composer) return;

    document.querySelectorAll('[data-ds-stacked-composer-row="1"]').forEach(row => {
      if (row !== composer.row) {
        row.removeAttribute("data-ds-stacked-composer-row");
        row.style.removeProperty("--ds-stacked-composer-shift");
      }
    });
    document.querySelectorAll('[data-ds-stacked-composer-bubble="1"]').forEach(bubble => {
      if (bubble !== composer.bubble) {
        bubble.removeAttribute("data-ds-stacked-composer-bubble");
        bubble.style.removeProperty("--ds-stacked-composer-width");
      }
    });

    composer.row.setAttribute("data-ds-stacked-composer-row", "1");
    composer.bubble.setAttribute("data-ds-stacked-composer-bubble", "1");

    if (!stackedComposerResizeInstalled) {
      stackedComposerResizeInstalled = true;
      window.addEventListener("resize", () => {
        if (document.documentElement.getAttribute("data-ds-chat-message-layout") === "stacked") {
          scheduleStackedComposerAlignment(true);
        }
      }, { passive: true });
    }

    const alignmentRoute = location.href;
    cancelAnimationFrame(stackedComposerAlignmentRaf);
    stackedComposerAlignmentRaf = requestAnimationFrame(() => {
      stackedComposerAlignmentRaf = 0;
      if (location.href !== alignmentRoute || !DS.isSingleChatPage?.()) return;
      const current = findStackedComposerLayout();
      if (!current || document.documentElement.getAttribute("data-ds-chat-message-layout") !== "stacked") return;

      const laneRect = measureStackedMessageLane();
      const viewportWidth = document.documentElement.clientWidth || window.innerWidth || 0;
      if (laneRect?.width) {
        current.bubble.style.setProperty("--ds-stacked-composer-width", `${Math.round(laneRect.width * 10) / 10}px`);
      } else {
        current.bubble.style.removeProperty("--ds-stacked-composer-width");
      }

      // Let the max-width rule settle before measuring the final bubble center.
      requestAnimationFrame(() => {
        if (location.href !== alignmentRoute || !DS.isSingleChatPage?.()) return;
        const latest = findStackedComposerLayout();
        if (!latest || document.documentElement.getAttribute("data-ds-chat-message-layout") !== "stacked") return;
        if (viewportWidth <= 760) {
          latest.row.style.setProperty("--ds-stacked-composer-shift", "0px");
          return;
        }

        const targetRect = measureStackedMessageLane();
        const bubbleRect = latest.bubble.getBoundingClientRect();
        const currentShift = Number.parseFloat(latest.row.style.getPropertyValue("--ds-stacked-composer-shift")) || 0;
        const baseBubbleCenter = bubbleRect.left + (bubbleRect.width / 2) - currentShift;
        const targetCenter = targetRect?.width
          ? targetRect.left + (targetRect.width / 2)
          : viewportWidth / 2;
        const shift = Math.max(-220, Math.min(220, targetCenter - baseBubbleCenter));
        latest.row.style.setProperty("--ds-stacked-composer-shift", `${Math.round(shift * 10) / 10}px`);
      });
    });
  }

  function applyNativeQuickFormattingVisibility(onChat, settings) {
    const root = document.documentElement;
    const hide = !!onChat && settings.hideNativeChatQuickFormatting === true;
    if (hide) {
      if (!document.getElementById("ds-native-chat-quick-format-style")) {
        const style = document.createElement("style");
        style.id = "ds-native-chat-quick-format-style";
        style.textContent = `
          html[data-ds-hide-native-chat-quick-format="1"]
            [data-testid="ChatV2MessageBox-Controls"]
            :is(button[data-testid="chat-quick-bar-folded-button"],
                .chatV2QuickBar-folded, .chatV2QuickBar-expanded) {
            display: none !important;
          }
        `;
        (document.head || document.documentElement).appendChild(style);
      }
      if (root.getAttribute("data-ds-hide-native-chat-quick-format") !== "1") {
        root.setAttribute("data-ds-hide-native-chat-quick-format", "1");
      }
    } else if (root.hasAttribute("data-ds-hide-native-chat-quick-format")) {
      root.removeAttribute("data-ds-hide-native-chat-quick-format");
    }
  }

  // The native Plus button is the advanced menu trigger. Keep its identity,
  // handlers, keyboard behavior and popup anchor; only change its icon.
  function reconcileChatPlusVisibility(compact, hidden) {
    const root = document.documentElement;
    const attr = "data-ds-compact-chat-plus";
    // Undo only hides owned by the previous implementation, including wrappers.
    DS.restoreChatUiReason("chat-ui:plus");
    const hideAttr = "data-ds-hide-chat-advanced-menu";
    if (hidden && root.getAttribute(hideAttr) !== "1") root.setAttribute(hideAttr, "1");
    else if (!hidden && root.hasAttribute(hideAttr)) root.removeAttribute(hideAttr);
    if ((!compact || hidden) && root.hasAttribute(attr)) root.removeAttribute(attr);
    if (!compact && !hidden) return;
    if (!document.getElementById("ds-chat-compact-plus-style")) {
      const style = document.createElement("style");
      style.id = "ds-chat-compact-plus-style";
      style.textContent = `
        html[data-ds-hide-chat-advanced-menu="1"] button[aria-label="Plus-button"][aria-haspopup="menu"] {
          display: none !important;
        }
        html[data-ds-compact-chat-plus="1"] button[aria-label="Plus-button"][aria-haspopup="menu"] > svg.lucide-plus {
          display: none !important;
        }
        html[data-ds-compact-chat-plus="1"] button[aria-label="Plus-button"][aria-haspopup="menu"]::after {
          content: "⋯";
          font-size: 22px;
          line-height: 1;
          font-weight: 700;
          pointer-events: none;
        }
      `;
      (document.head || root).appendChild(style);
    }
    if (compact && !hidden && root.getAttribute(attr) !== "1") root.setAttribute(attr, "1");
  }

  const IMAGE_CONTROL='button[aria-label="generate-image"],button[data-testid="ImageGenerationButton"],button[data-testid="ChatV2MessageBox-ImageGenerationButton"]';
  const IMAGE_REASONS=new Set(["chat-ui:image","chat-ui:image-tooltip"]);
  const IMAGE_MENU_MARKER="data-ds-image-menu-action";
  const isImageMenuItem=item=>{
    const test=item.getAttribute("data-testid")||"";
    const label=String(item.getAttribute("aria-label")||item.textContent||"").trim().toLowerCase().replace(/[-_]+/g," ").replace(/\s+/g," ");
    return /^(?:generate (?:an? )?image|image generation|image generator)$/.test(label)||/^(?:ChatV2MessageBox-)?ImageGeneration(?:Button|MenuItem)$/.test(test);
  };
  function composerImageButton(){
    const boxes=document.querySelectorAll('[data-testid="ChatV2MessageBox"]');
    if(boxes.length!==1)return null;
    const buttons=[...boxes[0].querySelectorAll(IMAGE_CONTROL)].filter(b=>!b.closest('[role="menu"],[role="menuitem"]'));
    return buttons.length===1?buttons[0]:null;
  }
  function invokeMenuImage(button){
    if(!button||button!==composerImageButton()||button.disabled||button.matches(':disabled,[aria-disabled="true"]')||button.closest('[hidden],[inert],[aria-hidden="true"],[aria-disabled="true"],[aria-busy="true"],[data-disabled="true"],[data-disabled="1"]')||DS.nativeGenerationActivityObserved?.())return false;
    const hidden=[];
    for(let node=button;node;node=node.parentElement){
      if(!node.classList.contains('ds-hidden')&&node.dataset.dsHidden!=='1')continue;
      if(!node.classList.contains('ds-hidden')||node.dataset.dsHidden!=='1'||!IMAGE_REASONS.has(node.dataset.dsReason))return false;
      if(node!==button&&(node.querySelectorAll('button').length!==1||node.querySelector('textarea,input,[contenteditable="true"],[role="textbox"]')))return false;
      hidden.push(node);
    }
    try{
      for(const node of hidden)node.classList.remove('ds-hidden');
      if(button!==composerImageButton()||!isVisibleElement(button)||getComputedStyle(button).pointerEvents==='none')return false;
      for(let node=button;node;node=node.parentElement){const css=getComputedStyle(node);if(css.display==='none'||css.visibility==='hidden'||css.visibility==='collapse'||Number(css.opacity)===0||css.contentVisibility==='hidden')return false;}
      button.click();return true;
    }finally{for(const node of hidden)if(node.dataset.dsHidden==='1'&&IMAGE_REASONS.has(node.dataset.dsReason))node.classList.add('ds-hidden');}
  }
  function activeComposerMenu(){
    const triggers=[...document.querySelectorAll('button[aria-label="Plus-button"][aria-haspopup="menu"][aria-expanded="true"]')].filter(t=>t.closest('[data-testid="ChatV2MessageBox"]'));
    if(triggers.length!==1)return null;
    const trigger=triggers[0],id=trigger.getAttribute('aria-controls'),linked=id&&document.getElementById(id);
    if(id)return linked?.matches('[role="menu"]')&&linked.getAttribute('data-state')!=='closed'?linked:null;
    const menus=[...document.querySelectorAll('[role="menu"]')].filter(m=>m.getAttribute('data-state')!=='closed'&&isVisibleElement(m));
    if(trigger.id){const matches=menus.filter(m=>m.getAttribute('aria-labelledby')===trigger.id);if(matches.length===1)return matches[0];}
    // Only use an unlinked menu if there is exactly one open menu and trigger.
    return menus.length===1&&[...menus[0].querySelectorAll('[role="menuitem"],button')].some(n=>/^(?:attach image|web search|command)$/i.test(String(n.getAttribute('aria-label')||n.textContent||'').trim()))?menus[0]:null;
  }
  let imageMenuEvents=null,imageMenuObserver=null,imageMenuTimer=0,imageMenuWasActive=false;
  function stopImageMenuObservation(){imageMenuObserver?.disconnect();imageMenuObserver=null;clearTimeout(imageMenuTimer);imageMenuTimer=0;}
  function watchImageMenuOpening(event){
    if(!event.target?.closest?.('button[aria-label="Plus-button"][aria-haspopup="menu"]')||event.type==='keydown'&&!['Enter',' ','ArrowDown','ArrowUp'].includes(event.key))return;
    stopImageMenuObservation();
    const apply=()=>{const settings=DS.state.settings;if(!settings.enabled||!DS.isSingleChatPage()||!settings.hideChatImageButton&&!settings.hideChatImageMenuAction){stopImageMenuObservation();return;}reconcileImageMenu(true,settings);};
    // Observe only the short portal-mount interval after a real menu interaction.
    imageMenuObserver=new MutationObserver(apply);imageMenuObserver.observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:['aria-expanded','data-state']});
    imageMenuTimer=setTimeout(()=>{apply();stopImageMenuObservation();},650);
  }
  function configureImageMenuEvents(active){
    if(active&&!imageMenuEvents){imageMenuEvents=new AbortController();for(const event of ['pointerdown','click','keydown'])document.addEventListener(event,watchImageMenuOpening,{capture:true,signal:imageMenuEvents.signal});}
    if(!active&&imageMenuEvents){imageMenuEvents.abort();imageMenuEvents=null;stopImageMenuObservation();}
  }
  function reconcileImageMenu(onChat,settings){
    const mode=!onChat?'default':settings.hideChatImageMenuAction?'disabled':settings.hideChatImageButton?'menu':'default';
    if(mode==='default'&&!imageMenuWasActive)return;
    imageMenuWasActive=mode!=='default';
    configureImageMenuEvents(mode!=='default'&&!settings.hideChatAdvancedMenu);
    const menu=mode==='default'?null:activeComposerMenu();
    const owned=[...document.querySelectorAll('['+IMAGE_MENU_MARKER+']')];
    for(const item of owned)if(mode!=='menu'||!menu?.contains(item)||settings.hideChatAdvancedMenu)item.remove();
    if(mode!=='disabled')restoreChatUiReasons(["chat-ui:image-menu"]);
    if(!menu)return;
    const native=[...new Set([...menu.querySelectorAll('[role="menuitem"],button')].filter(item=>!item.hasAttribute(IMAGE_MENU_MARKER)&&isImageMenuItem(item)).map(item=>item.closest('[role="menuitem"]')||item))];
    if(mode==='disabled'){for(const item of native)DS.hideElement(item,'chat-ui:image-menu');return;}
    if(settings.hideChatAdvancedMenu)return;
    if(native.length){for(const item of owned)if(menu.contains(item))item.remove();return;}
    if(menu.querySelector('['+IMAGE_MENU_MARKER+']'))return;
    const button=composerImageButton();if(!button)return;
    const item=document.createElement('button');item.type='button';item.setAttribute(IMAGE_MENU_MARKER,'1');item.setAttribute('role','menuitem');item.textContent='Generate image';
    item.style.cssText='display:block;width:100%;padding:8px 12px;text-align:left;color:inherit;background:transparent;border:0;cursor:pointer;font:inherit';
    item.onclick=event=>{
      event.preventDefault();event.stopPropagation();if(item.disabled||!DS.state.settings.enabled||!DS.state.settings.hideChatImageButton||DS.state.settings.hideChatImageMenuAction||DS.state.settings.hideChatAdvancedMenu)return;
      item.disabled=true;const route=location.href;
      menu.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',code:'Escape',bubbles:true,cancelable:true}));
      let tries=0;const activate=()=>{
        if(route!==location.href||!DS.isSingleChatPage()||!DS.state.settings.enabled||!DS.state.settings.hideChatImageButton||DS.state.settings.hideChatImageMenuAction||DS.state.settings.hideChatAdvancedMenu)return;
        if(activeComposerMenu()&&++tries<5){setTimeout(activate,60);return;}
        if(!activeComposerMenu()&&invokeMenuImage(composerImageButton()))return;
        if(++tries<5){setTimeout(activate,60);return;}
        if(item.isConnected)item.disabled=false;
      };setTimeout(activate,0);
    };
    item.addEventListener('keydown',event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();event.stopPropagation();item.click();}});
    // Include the added action in keyboard traversal even when the native
    // menu's internal collection does not register externally inserted items.
    const existing=()=>[...menu.querySelectorAll('[role="menuitem"]')].filter(n=>n!==item&&!n.matches('[aria-disabled="true"],[data-disabled],:disabled')&&isVisibleElement(n));
    item.addEventListener('keydown',event=>{
      if(!['ArrowUp','ArrowDown'].includes(event.key))return;
      const rows=existing(),target=event.key==='ArrowUp'?rows.at(-1):rows[0];
      if(target){event.preventDefault();event.stopPropagation();target.focus();}
    });
    // A replaced menu is garbage-collected; a reused one retains a single
    // delegate which resolves its current QoL row instead of a stale reference.
    if(!menu.dataset.dsImageKeyboard){menu.dataset.dsImageKeyboard='1';menu.addEventListener('keydown',event=>{
      const custom=menu.querySelector('['+IMAGE_MENU_MARKER+']');if(!custom||custom.disabled||!['ArrowUp','ArrowDown'].includes(event.key))return;
      const rows=[...menu.querySelectorAll('[role="menuitem"]')].filter(n=>n!==custom&&!n.matches('[aria-disabled="true"],[data-disabled],:disabled')&&isVisibleElement(n)),focused=document.activeElement;
      if(rows.length&&((event.key==='ArrowDown'&&focused===rows.at(-1))||(event.key==='ArrowUp'&&focused===rows[0]))){event.preventDefault();event.stopPropagation();custom.focus();}
    },true);}
    menu.append(item);
  }
  // React portals mount on opening the native menu; the normal QoL DOM pass
  // reconciles the row without an independent observer or polling loop.
  DS.applyChatUiCleanup =
    function applyChatUiCleanup() {
      const { settings } = DS.state;
      const onChat = !!settings.enabled && DS.isSingleChatPage();
      applyNativeQuickFormattingVisibility(onChat, settings);
      reconcileChatPlusVisibility(onChat && !!settings.hideChatPlusButton, onChat && !!settings.hideChatAdvancedMenu);
      reconcileImageMenu(onChat,settings);
      installChatEnterBehavior();
      const stackedLayout = !!onChat && !!settings.stackChatMessages;
      if (stackedLayout) DS.setAttributeIfChanged?.(document.documentElement, "data-ds-chat-message-layout", "stacked");
      else if (document.documentElement.hasAttribute("data-ds-chat-message-layout")) document.documentElement.removeAttribute("data-ds-chat-message-layout");
      scheduleStackedComposerAlignment(stackedLayout);

      const hasActiveCleanup = !!(
        settings.stackChatMessages ||
        settings.hideChatPlusButton ||
        settings.hideChatAdvancedMenu ||
        settings.hideNativeChatQuickFormatting ||
        (settings.hideChatImageButton || settings.hideChatImageMenuAction) ||
        settings.replaceChatImageWithOocButton ||
        settings.autoPairAsterisks ||
        settings.chatEnterKeyBehavior !== "site-default" ||
        settings.hideChatVoiceButton ||
        settings.hideUnlockCustomVoices
      );

      DS.setClassState?.(
        document.documentElement,
        "ds-hide-chat-voice",
        !!onChat && !!settings.hideChatVoiceButton
      );

      if (!onChat || !hasActiveCleanup) {
        if (DS.state.chatUiCleanupWasActive) {
          restoreChatUiReasons([
            "chat-ui:plus",
            "chat-ui:image",
            "chat-ui:image-tooltip",
            "chat-ui:unlock-custom-voices",
            "chat-ui:unlock-custom-voices-text",
            "chat-ui:voice"
          ]);
          DS.removeEssentialOocShortcut?.();
          DS.state.oocShortcutMode = "off";
          DS.restoreSendMessageControl();
        }

        DS.state.chatUiCleanupWasActive = false;
        return;
      }

      DS.state.chatUiCleanupWasActive = true;
      DS.restoreSendMessageControl();

      const oocShortcutMode = settings.replaceChatImageWithOocButton ? "alongside" : "off";
      if (DS.state.oocShortcutMode !== oocShortcutMode) {
        DS.removeEssentialOocShortcut?.();
        DS.state.oocShortcutMode = oocShortcutMode;
      }

      // Image visibility is independent of OOC. An enabled OOC button has
      // its own composer slot to the left of Suggest, including while typing.
      if (settings.hideChatImageButton || settings.hideChatImageMenuAction) {
        DS.qsa(IMAGE_CONTROL).filter(button=>!button.closest('[role="menu"],[role="menuitem"]')).forEach(button => {
          DS.hideSmallControlWrapper(button, "chat-ui:image", ['[data-tooltip-content="Image"]', ".inline-flex"]);
        });
        DS.qsa('[data-tooltip-content="Image"]').filter(el=>!el.closest('[role="menu"],[role="menuitem"]')).forEach(el => {
          const buttons = DS.qsa("button", el);
          const textboxes = DS.qsa("textarea, input[type='text'], [contenteditable='true'], [role='textbox']", el);
          if (buttons.length <= 1 && textboxes.length === 0) DS.hideElement(el, "chat-ui:image-tooltip");
        });
      } else {
        restoreChatUiReasons(["chat-ui:image", "chat-ui:image-tooltip"]);
      }

      if (settings.replaceChatImageWithOocButton) {
        DS.applyEssentialOocShortcut?.();
      } else if (DS.qs(`.${OOC_SHORTCUT_CLASS}, .${OOC_WRAPPER_CLASS}, [data-ds-ooc-image-wrapper='1']`)) {
        DS.removeEssentialOocShortcut?.();
      }

      if (settings.autoPairAsterisks) {
        installAsteriskAutoPairing();
      }

      if (
        settings.hideUnlockCustomVoices
      ) {
        DS.qsa(
          'button[aria-label="Unlock Custom Voices"]'
        ).forEach(button => {
          DS.hideElement(
            button,
            "chat-ui:unlock-custom-voices"
          );
        });

        DS.qsa("button").forEach(button => {
          if (
            DS.normalize(button.textContent) ===
            "unlock custom voices"
          ) {
            DS.hideElement(
              button,
              "chat-ui:unlock-custom-voices-text"
            );
          }
        });
      } else {
        restoreChatUiReasons(["chat-ui:unlock-custom-voices", "chat-ui:unlock-custom-voices-text"]);
      }

      // Only image/voice cleanup can newly hide an enclosing native control.
      // The first recovery above already covered the unchanged composer.
      if (settings.hideChatImageButton || settings.hideChatImageMenuAction || settings.hideUnlockCustomVoices) DS.restoreSendMessageControl();
    };
})();
}

if (!window.__DSQ_TAB_GATE__?.paused) (()=>{
  'use strict';
  const DS=window.DragonScriptQoL;if(!DS||DS.state?.chatKeyboardListenerInstalled)return;
  DS.state.chatKeyboardListenerInstalled=true;
  const listSelector='[data-testid="ChatMessageList"]';
  const stopSelector='button[aria-label*="stop generating" i],button[aria-label*="cancel generation" i],button[aria-label="Stop generation"]';
  const selectors={previous:'button[data-testid="VersionSwitch-PreviousVersionButton"]',next:'button[data-testid="VersionSwitch-NextVersionButton"]',regenerate:'button[data-testid="ReplyActionRow-RegenerateButton"]',continue:'button[data-testid="ReplyActionRow-ContinueButton"]',image:'button[data-testid="ChatV2MessageBox-ImageGenerationButton"]',edit:'button[aria-label="Edit message"],button[data-testid="ChatMessageItem-EditButton"]',copy:'button[aria-label="Copy message"],button[data-testid="ChatMessageItem-CopyButton"]',top:'#ds-scroll-to-top',bottom:'#ds-scroll-to-bottom',ooc:'#ds-qol-insert-ooc'};
  const visible=b=>!!(b?.isConnected&&b.getClientRects().length&&!b.closest('[hidden],[inert],[aria-hidden="true"]')&&getComputedStyle(b).visibility!=='hidden'&&getComputedStyle(b).display!=='none'&&getComputedStyle(b).pointerEvents!=='none');
  const usable=b=>visible(b)&&!b.disabled&&!b.matches(':disabled,[aria-disabled="true"]')&&!b.closest('[aria-busy="true"]');
  const one=(scope,selector,check=usable)=>{const found=[...scope.querySelectorAll(selector)].filter(check);return found.length===1?found[0]:null;};
  let lastActionAt=0,lastRoute='',cachedRaw=null,bindings={};
  document.addEventListener('keydown',e=>{
    const s=DS.state?.settings;
    if(!s?.enabled||s.enableChatKeyboardShortcuts!==true||!DS.isSingleChatPage?.()||DS.isQolPausedForTab?.()||DS.isQolWorkerTab?.()||document.hidden||e.defaultPrevented||!e.isTrusted||e.repeat||e.isComposing||e.keyCode===229)return;
    const excluded='input,textarea,select,button,a,[contenteditable]:not([contenteditable="false"]),[role="textbox"],[role="menu"],[role="listbox"],[role="combobox"],[role="dialog"]';
    if(e.composedPath().some(n=>n instanceof Element&&n.matches(excluded))||document.activeElement?.closest(excluded)||DS.hasActiveMessageEditor?.()||window.getSelection()?.isCollapsed===false)return;
    if([...document.querySelectorAll('[role="dialog"],[aria-modal="true"],[role="menu"],[role="listbox"],dialog[open]')].some(visible))return;
    if(cachedRaw!==s.chatKeyboardShortcuts){cachedRaw=s.chatKeyboardShortcuts;try{const b=JSON.parse(cachedRaw||'{"previous":"ArrowLeft","next":"ArrowRight"}');bindings=b&&typeof b==='object'&&!Array.isArray(b)?b:{};}catch{bindings={};}}
    const key=e.key.length===1?e.key.toUpperCase():e.key;
    const chord=`${e.ctrlKey?'Ctrl+':''}${e.altKey?'Alt+':''}${e.shiftKey?'Shift+':''}${e.metaKey?'Meta+':''}${key}`;
    if(/^[A-Z0-9]$/.test(chord))return;
    const actions=Object.keys(selectors).concat('stop').filter(a=>bindings[a]===chord);if(actions.length!==1)return;const action=actions[0];if(action==='image'&&DS.state.settings.hideChatImageMenuAction===true)return;
    const route=location.pathname;if(route!==lastRoute){lastRoute=route;lastActionAt=0;}
    if(Date.now()-lastActionAt<1200)return;
    const lists=document.querySelectorAll(listSelector);if(lists.length!==1)return;
    const item=lists[0].lastElementChild;if(!item?.matches('[data-testid="ChatMessageItem"]'))return;
    const stop=one(document,stopSelector,visible);
    if(action!=='stop'&&(stop||window.__DSQ_DESKTOP_GENERATION_OBSERVED__?.()||DS.isContinueQueueRunning?.()||DS.isAutoImageJobRunning?.()||DS.state.bulkChatHistoryLoadActive||document.querySelector('[data-testid="ChatV2MessageBox"][aria-busy="true"]')||item.querySelector('[aria-busy="true"],textarea,[contenteditable="true"]')))return;
    let button=null;
    if(action==='stop')button=stop&&usable(stop)?stop:null;
    else if(['image','top','bottom','ooc'].includes(action))button=one(document,selectors[action]);
    else {
      if(['previous','next','regenerate','continue','copy'].includes(action)&&!item.querySelector('[data-chat-side="bot"],[data-chat-bubble-side="bot"],[data-testid="ReplyActionRow"]'))return;
      button=one(item,selectors[action]);
      if(action==='next'&&!button){
        // Only an explicitly disabled native Next button proves the final
        // version. Missing/hidden controls never imply generation is allowed.
        const next=one(item,selectors.next,visible);
        const count=item.querySelector('[data-testid="VersionSwitch-VersionCount"]')?.textContent?.trim().match(/^(\d+)\s*\/\s*(\d+)$/);
        if(next&&count&&Number(count[1])>0&&Number(count[1])===Number(count[2])&&(next.disabled||next.matches('[aria-disabled="true"]')))button=one(item,selectors.regenerate);
      }
    }
    if(!button||!usable(button)||route!==location.pathname)return;
    e.preventDefault();e.stopPropagation();lastActionAt=Date.now();
    DS.state.nativeActionQuietUntil=Math.max(Number(DS.state.nativeActionQuietUntil||0),Date.now()+1450);button.click();
  },false);
})();
