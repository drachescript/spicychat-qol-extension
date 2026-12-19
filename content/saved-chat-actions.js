if (!window.__DSQ_TAB_GATE__?.paused) {
(() => {
  "use strict";

  const DS = window.DragonScriptQoL;
  const ACTIONS = [
    { label: "Change Title", icon: "✎", className: "" },
    { label: "Clone Conversation", icon: "⧉", className: "" },
    { label: "Remove Conversation", icon: "×", className: "ds-saved-chat-remove-action" }
  ];

  // Existing literal titles keep their meaning. Unknown/unavailable template
  // tokens leave the native value alone rather than inventing a title.
  function conversationTitleTemplate(template,context,date=new Date()){
    const source=String(template||'');let missing=false;
    const values={date:date.getFullYear()+'-'+String(date.getMonth()+1).padStart(2,'0')+'-'+String(date.getDate()).padStart(2,'0'),time:String(date.getHours()).padStart(2,'0')+':'+String(date.getMinutes()).padStart(2,'0'),bot:context?.bot||'',persona:context?.persona||''};
    const result=source.replace(/\{(date|time|bot|persona)\}/gi,(_,k)=>{const value=values[k.toLowerCase()];if(!value)missing=true;return value;});
    return missing?'':result.trim().slice(0,50);
  }
  // Apply once per native modal mount; never submit or rename an existing chat.
  const initializedDialogs = new WeakSet();
  function applyConversationDefaults() {
    const settings = DS.state?.settings;
    if (!settings?.enabled || document.hidden) return;
    for (const panel of document.querySelectorAll('[data-testid="ModalPanelBody"]')) {
      if (initializedDialogs.has(panel) || !isVisible(panel.querySelector('[data-testid="ModalContent"]'))) continue;
      const labels = Array.from(panel.querySelectorAll('label'));
      const full = labels.find(el => el.textContent.trim() === 'Clone Fully');
      const partial = labels.find(el => el.textContent.trim() === 'Clone Partially');
      const cloneInput = panel.querySelector('input[placeholder="Add title to the cloned conversation"]');
      const heading = Array.from(panel.querySelectorAll('h1,h2,h3,[data-testid="ModalTitle"]')).map(el => el.textContent.trim());
      const isClone = !!(full && partial && cloneInput);
      const isNew = heading.some(t => /^(New|Create|Start New) Conversation$/i.test(t));
      if (!isClone && !isNew) continue;
      const input = isClone ? cloneInput : labels.find(el => el.textContent.trim() === 'Conversation Title')?.control;
      if (!input || input.disabled || input.readOnly) continue;
      initializedDialogs.add(panel);
      const page=DS.getPageState?.()||{};
      const context=page.isSingleChatPage?{bot:DS.getCurrentBotName?.()||'',persona:DS.readNativeActivePersona?.()?.name||''}:{};
      const title=conversationTitleTemplate(isClone?settings.conversationCloneTitle:settings.conversationDefaultTitle,context);
      if (title && !input.value) {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input,title);
        input.dispatchEvent(new Event('input',{bubbles:true}));
        input.dispatchEvent(new Event('change',{bubbles:true}));
      }
      const choice = settings.conversationCloneMode === 'full' ? full : settings.conversationCloneMode === 'partial' ? partial : null;
      if (isClone && choice?.control && !choice.control.checked && !choice.control.disabled) choice.control.click();
    }
  }
  for(const type of ['input','change'])document.addEventListener(type,event=>{
    if(event.isTrusted){const panel=event.target?.closest?.('[data-testid="ModalPanelBody"]');if(panel)initializedDialogs.add(panel);}
  },true);
  let defaultsQueued = false;
  const defaultsObserver = new MutationObserver(records => {
    if (defaultsQueued || !DS.state?.settings?.enabled || !records.some(r => Array.from(r.addedNodes).some(n => n.nodeType === 1 && (n.matches?.('[data-testid="ModalPanelBody"]') || n.querySelector?.('[data-testid="ModalPanelBody"]') || n.closest?.('[data-testid="ModalPanelBody"]'))))) return;
    defaultsQueued = true;
    requestAnimationFrame(() => { defaultsQueued = false; applyConversationDefaults(); });
  });
  defaultsObserver.observe(document.documentElement,{childList:true,subtree:true});

  function isSavedConversationPage() {
    return /^\/chats\/[^/]+\/?$/i.test(location.pathname);
  }

  function isVisible(el) {
    if (!el?.isConnected) return false;
    const style = getComputedStyle(el);
    if (style.display === "none" || style.visibility === "hidden" || style.opacity === "0") return false;
    const rect = el.getBoundingClientRect();
    return !!(rect.width || rect.height);
  }

  function waitFor(predicate, timeoutMs = 1200, intervalMs = 40) {
    return new Promise(resolve => {
      const started = Date.now();

      const tick = () => {
        let value = null;
        try { value = predicate(); } catch {}
        if (value) return resolve(value);
        if (Date.now() - started >= timeoutMs) return resolve(null);
        setTimeout(tick, intervalMs);
      };

      tick();
    });
  }

  function findCard(trigger) {
    let node = trigger?.parentElement;

    for (let i = 0; node && i < 8; i++, node = node.parentElement) {
      const chatLink = node.querySelector?.('a[href*="/chat/"]');
      const menuTriggers = node.querySelectorAll?.('button[aria-label="EllipsisVertical-button"]') || [];

      if (chatLink && menuTriggers.length === 1 && menuTriggers[0] === trigger) {
        try {
          const url = new URL(chatLink.href, location.origin);
          if (/^\/chat\/[^/]+\/[^/]+\/?$/i.test(url.pathname)) {
            return { card: node, chatLink };
          }
        } catch {}
      }
    }

    return null;
  }

  async function openNativeMenu(trigger) {
    if (!trigger) return false;

    try { trigger.click(); } catch {}

    let opened = await waitFor(() =>
      ACTIONS.some(action => DS.qsa(`button[aria-label="${action.label}"]`).some(isVisible)),
    750, 35);

    if (opened) return true;

    if (trigger.getAttribute("aria-expanded") !== "true") {
      try {
        trigger.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true, button: 0 }));
        trigger.dispatchEvent(new MouseEvent("mouseup", { bubbles: true, cancelable: true, button: 0 }));
        trigger.click();
      } catch {}

      opened = await waitFor(() =>
        ACTIONS.some(action => DS.qsa(`button[aria-label="${action.label}"]`).some(isVisible)),
      750, 35);
    }

    return !!opened;
  }

  async function invokeNativeAction(trigger, actionLabel, host) {
    if (!trigger || host?.dataset.dsBusy === "1") return;
    if (host) host.dataset.dsBusy = "1";

    try {
      const opened = await openNativeMenu(trigger);
      if (!opened) {
        DS.setQuickStatus?.(`Could not open SpicyChat's ${actionLabel} menu.`);
        return;
      }

      const target = await waitFor(() =>
        DS.qsa(`button[aria-label="${actionLabel}"]`).find(isVisible),
      900, 35);

      if (!target) {
        DS.setQuickStatus?.(`${actionLabel} was not found in SpicyChat's menu.`);
        return;
      }

      try { target.click(); } catch { DS.realClick?.(target); }
    } finally {
      setTimeout(() => {
        if (host?.isConnected) delete host.dataset.dsBusy;
      }, 300);
    }
  }

  function decorateCard(trigger) {
    const found = findCard(trigger);
    if (!found) return;

    const { card, chatLink } = found;
    const signature = chatLink.href;
    card.classList.add("ds-saved-chat-card-with-actions");

    let host = card.querySelector(":scope > .ds-saved-chat-quick-actions");
    if (host?.dataset.dsChatHref === signature) return;
    host?.remove();

    host = document.createElement("div");
    host.className = "ds-saved-chat-quick-actions";
    host.dataset.dsChatHref = signature;
    host.setAttribute("aria-label", "Saved conversation quick actions");

    for (const action of ACTIONS) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = `ds-saved-chat-quick-action ${action.className}`.trim();
      button.setAttribute("aria-label", `QoL ${action.label}`);
      button.title = action.label;
      button.textContent = action.icon;

      button.addEventListener("click", event => {
        event.preventDefault();
        event.stopPropagation();
        invokeNativeAction(trigger, action.label, host).catch(error => {
          delete host.dataset.dsBusy;
          DS.setQuickStatus?.(`${action.label} failed: ${error?.message || error}`);
        });
      }, true);

      host.appendChild(button);
    }

    card.appendChild(host);
  }

  function cleanup() {
    DS.qsa(".ds-saved-chat-quick-actions").forEach(el => el.remove());
    DS.qsa(".ds-saved-chat-card-with-actions").forEach(card => {
      card.classList.remove("ds-saved-chat-card-with-actions");
    });
  }

  DS.applySavedChatQuickActions = function applySavedChatQuickActions() {
    const settings = DS.state?.settings || {};
    applyConversationDefaults();

    if (!settings.enabled || !settings.showSavedChatQuickActions || !isSavedConversationPage()) {
      cleanup();
      return;
    }

    for (const trigger of DS.qsa('button[aria-label="EllipsisVertical-button"]')) {
      if (trigger.closest("#ds-qol-panel")) continue;
      decorateCard(trigger);
    }
  };
})();

}
