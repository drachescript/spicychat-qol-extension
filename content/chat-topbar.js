if (!window.__DSQ_TAB_GATE__?.paused) {
(() => {
  "use strict";

  const DS = window.DragonScriptQoL;

  function cleanText(value) {
    return String(value || "")
      .replace(/\s+/g, " ")
      .trim();
  }

  let pendingRestores = null;
  let topBarPass = null;
  function passQuery(key, selector) {
    if (!topBarPass) return document.querySelector(selector);
    if (!Object.hasOwn(topBarPass, key)) topBarPass[key] = document.querySelector(selector);
    return topBarPass[key];
  }
  function unhideReason(reason) {
    if (pendingRestores) { pendingRestores.add(reason); return; }
    DS.qsa(`[data-ds-reason='chat-topbar:${reason}']`).forEach(el => DS.unhideElement?.(el));
  }

  function flushHeaderRestores(reasons) {
    if (!reasons.size) return;
    const selector = [...reasons].map(reason => `[data-ds-reason='chat-topbar:${reason}']`).join(",");
    DS.qsa(selector).forEach(el => DS.unhideElement?.(el));
  }

  function hideElement(el, reason) {
    if (el) DS.hideElement?.(el, `chat-topbar:${reason}`);
  }

  function getBotProfileAnchor() {
    return passQuery("botProfile", "a[aria-label='chatbot-profile'][href*='/chatbot/']");
  }

  function getChatProfileAnchor() {
    return getBotProfileAnchor() || passQuery("groupProfile", "a[aria-label='chatbot-profile'][href*='/group/']");
  }

  function getCreatorAnchor() {
    return passQuery("creator", "a[aria-label='creator-profile'][href*='/creator/']");
  }

  function getChatDropdownButton() {
    return passQuery("dropdown", "button[aria-label='chat-dropdown'], button[data-testid='ChatTopMenu-MoreButton']");
  }

  // SpicyChat renders the owner-only "Edit Chatbot" menu entry as a button.
  // Preserve that React-owned button and expose a normal link in its place so
  // Ctrl/Cmd-click, middle-click and the native browser context menu all work.
  // Do NOT add an edit action if SpicyChat did not actually render one.
  function linkNativeEditChatbotAction() {
    if (!DS.state?.settings?.enabled || !DS.isSingleChatPage?.()) return false;

    const native = document.querySelector('button[data-testid="chat-edit-character-menu-item"]');
    const profile = getBotProfileAnchor();
    if (!native || !profile || native.disabled || native.getAttribute("aria-disabled") === "true" || !isVisible(native)) return false;

    let profileUrl;
    try { profileUrl = new URL(profile.href, location.href); }
    catch { return false; }
    if (profileUrl.origin !== location.origin) return false;
    const match = profileUrl.pathname.match(/^\/chatbot\/([a-z0-9-]{8,})\/?$/i);
    if (!match) return false;

    const editUrl = `${location.origin}/chatbot/edit/${encodeURIComponent(match[1])}`;
    let link = native.nextElementSibling;
    if (link?.matches?.('a[data-ds-chat-edit-native-link="1"]')) {
      if (link.href !== editUrl) link.href = editUrl;
      return true;
    }

    link = document.createElement('a');
    link.href = editUrl;
    link.className = native.className;
    // Preserve the native icon and label without parsing an HTML string.
    // Firefox Add-on validation disallows copying dynamic innerHTML.
    for (const child of native.childNodes) {
      link.appendChild(child.cloneNode(true));
    }
    link.setAttribute('aria-label', 'Edit Chatbot');
    link.setAttribute('title', 'Edit Chatbot');
    link.dataset.dsChatEditNativeLink = '1';
    link.style.textDecoration = 'none';
    // Keep the normal browser anchor default action; just prevent menu-level
    // synthetic click/auxclick listeners from also firing.
    link.addEventListener('click', event => event.stopPropagation());
    link.addEventListener('auxclick', event => event.stopPropagation());

    native.insertAdjacentElement('afterend', link);
    native.style.display = 'none';
    native.setAttribute('aria-hidden', 'true');
    native.tabIndex = -1;
    return true;
  }

  // Short-lived checks are cheaper than watching all message DOM mutations.
  // The menu item can mount a frame or two after the native dropdown click.
  document.addEventListener('click', event => {
    if (!event.target?.closest?.('button[aria-label="chat-dropdown"]')) return;
    const delays = [0, 30, 100, 250, 600, 1200];
    let index = 0;
    const check = () => {
      if (linkNativeEditChatbotAction() || ++index >= delays.length) return;
      setTimeout(check, delays[index] - delays[index - 1]);
    };
    setTimeout(check, delays[0]);
  }, true);

  function isVisible(el) {
    if (!el) return false;
    const rect = el.getBoundingClientRect?.();
    if (rect && (!rect.width || !rect.height)) return false;

    try {
      const style = getComputedStyle(el);
      if (style.display === "none" || style.visibility === "hidden" || style.opacity === "0") {
        return false;
      }
    } catch {}

    return true;
  }

  function getTitleActionsContainer(host, profile) {
    if (!host) return null;

    if(topBarPass?.actionsHost===host&&topBarPass.actions?.parentElement===host&&topBarPass.actions.isConnected)return topBarPass.actions;
    let actions = host.querySelector(":scope > .ds-chat-title-buttons");
    if (!actions) {
      actions = document.createElement("span");
      actions.className = "ds-chat-title-buttons";
      if (profile?.isConnected) profile.insertAdjacentElement("afterend", actions);
      else host.appendChild(actions);
    }

    if(topBarPass){topBarPass.actionsHost=host;topBarPass.actions=actions;}
    return actions;
  }

  function cleanupEmptyTitleActions() {
    DS.qsa(".ds-chat-title-buttons").forEach(actions => {
      if (!actions.children.length) actions.remove();
    });

    DS.qsa(".ds-chat-title-actions-host").forEach(host => {
      const hasActions = !!host.querySelector(":scope > .ds-chat-title-buttons");
      if (!hasActions) host.classList.remove("ds-chat-title-actions-host");
    });
  }

  async function clickNativeChatMenuAction(label) {
    const normalizedWanted = DS.normalize ? DS.normalize(label) : String(label || "").toLowerCase();

    const findAction = () => DS.qsa("button")
      .find(button => {
        if (!isVisible(button)) return false;
        const raw = button.getAttribute("aria-label") || button.textContent || "";
        const normalized = DS.normalize ? DS.normalize(raw) : String(raw).toLowerCase().trim();
        return normalized === normalizedWanted;
      });

    let action = findAction();

    if (!action) {
      const dropdown = getChatDropdownButton();
      if (!dropdown || !isVisible(dropdown)) {
        DS.setQuickStatus?.("Chat menu is not available yet.");
        return false;
      }

      DS.realClick?.(dropdown);

      for (let i = 0; i < 16 && !action; i++) {
        await DS.sleep?.(70);
        action = findAction();
      }
    }

    if (!action) {
      DS.setQuickStatus?.(`Could not find ${label}.`);
      return false;
    }

    DS.realClick?.(action);
    return true;
  }

  // A user-initiated shortcut only. Prefer the native image settings menu
  // action; if the site groups it beneath Generation Settings, open that
  // dialog and choose its image settings tab. Never click a generation or
  // model-selection action and never change a setting on the user's behalf.
  let imageSettingsOpening=false;
  async function openNativeImageSettings() {
    if(imageSettingsOpening)return;
    imageSettingsOpening=true;
    const route=location.href,active=()=>route===location.href&&DS.isSingleChatPage?.()&&DS.state?.settings?.enabled&&DS.state.settings.chatImageSettingsShortcut&&!DS.isQolPausedForTab?.();
    const norm=v=>cleanText(v).toLowerCase();
    const directLabels=new Set(['image generation settings','image settings','photo settings','photo model settings','image model settings']);
    const labelOf=el=>norm(el.getAttribute('aria-label')||el.textContent);
    const usable=el=>isVisible(el)&&!el.disabled&&el.getAttribute('aria-disabled')!=='true'&&!el.closest('.ds-chat-title-buttons');
    const nativeActions=()=>Array.from(document.querySelectorAll('button,[role="menuitem"]')).filter(usable);
    const selectImageTab=()=> {
      for(const dialog of document.querySelectorAll('[role="dialog"],[aria-modal="true"],[data-testid*="GenerationSettings"]')){
        if(!isVisible(dialog))continue;
        const tab=[...dialog.querySelectorAll('[role="tab"],button,[role="menuitem"]')].find(el=>usable(el)&&(directLabels.has(labelOf(el))||['image generation','photo model','image model','image','images','photo'].includes(labelOf(el))&&el.getAttribute('role')==='tab'));
        if(tab){if(tab.getAttribute('aria-selected')!=='true')DS.realClick?.(tab);return true;}
        if([...dialog.querySelectorAll('h1,h2,h3,[role="heading"]')].some(el=>isVisible(el)&&directLabels.has(norm(el.textContent))))return true;
      }
      return false;
    };
    try{
      if(!active()||selectImageTab())return;
      let direct=nativeActions().find(el=>directLabels.has(labelOf(el)));
      let general=nativeActions().find(el=>labelOf(el)==='generation settings');
      if(!direct&&!general){
        const menu=getChatDropdownButton();
        if(!menu||!usable(menu)){DS.setQuickStatus?.('Chat menu is not available yet.');return;}
        if(menu.getAttribute('aria-expanded')!=='true')DS.realClick?.(menu);
        for(let i=0;i<16&&active()&&!direct&&!general;i++){
          await DS.sleep(70);
          direct=nativeActions().find(el=>directLabels.has(labelOf(el)));
          general=nativeActions().find(el=>labelOf(el)==='generation settings');
        }
      }
      if(!active())return;
      if(direct){DS.realClick?.(direct);return;}
      if(!general){DS.setQuickStatus?.('Image settings are unavailable in this chat.');return;}
      DS.realClick?.(general);
      for(let i=0;i<20&&active();i++){await DS.sleep(70);if(active()&&selectImageTab())return;}
      if(active())DS.setQuickStatus?.('Generation Settings opened. Choose its image settings section if available.');
    }finally{imageSettingsOpening=false;}
  }

  function findChatHeaderRoot() {
    const profile = getBotProfileAnchor();
    const dropdown = getChatDropdownButton();
    const start = profile || dropdown;

    if (!start) return null;

    let node = start;
    for (let i = 0; node && i < 12; i++, node = node.parentElement) {
      if (node === document.body || node.id === "root") break;

      const hasProfile = !!node.querySelector?.("a[aria-label='chatbot-profile']");
      const hasDropdown = !!node.querySelector?.("button[aria-label='chat-dropdown']");
      const hasControls = !!node.querySelector?.("button[aria-label='ThumbsUp-button'], [data-testid='ChatModelTierCapabilityGate']");

      if (hasProfile && hasDropdown && hasControls) return node;
    }

    return null;
  }

  function getCurrentBotId() {
    return DS.chatIdFromHref?.(location.href || "") || "";
  }

  function getCurrentBotName() {
    const profile = getBotProfileAnchor();
    const text = cleanText(profile?.querySelector?.("h1")?.textContent || profile?.textContent);

    return text || DS.getCurrentBotName?.() || "";
  }

  function getCurrentBotImage() {
    const header = findChatHeaderRoot();
    const img = header?.querySelector?.("img");

    return img?.currentSrc || img?.src || "";
  }

  function normalizeLaterStore() {
    const store = DS.state.laterBots || { ids: [], meta: {} };
    store.ids = Array.isArray(store.ids) ? store.ids : [];
    store.meta = store.meta && typeof store.meta === "object" ? store.meta : {};
    DS.state.laterBots = store;
    return store;
  }

  function isLaterSaved(id) {
    return !!id && !!DS.state.laterBotIdSet?.has(id);
  }

  function updateLaterButton(button, id) {
    const saved = isLaterSaved(id);
    const selected = saved ? "1" : "0";
    const text = saved ? "Later ✓" : "Later";
    const title = saved ? "Remove from Later" : "Save for later";

    DS.setDatasetIfChanged?.(button, "dsSaved", selected);
    DS.setTextIfChanged?.(button, text);
    if (button.title !== title) button.title = title;
    DS.setAttributeIfChanged?.(button, "aria-label", title);
  }

  function requestCurrentTabClose() {
    try {
      chrome.runtime.sendMessage({ type: "DS_CLOSE_CURRENT_TAB" }, response => {
        const error = chrome.runtime.lastError;
        if (!error && response?.protected) DS.setQuickStatus?.("Saved for later. Protected conversation tab kept open.");
      });
    } catch {}
  }

  async function toggleCurrentBotLater(button) {
    const id = button.dataset.dsBotId || getCurrentBotId();
    if (!id) return;

    const store = normalizeLaterStore();
    const wasSaved = !!DS.state.laterBotIdSet?.has(id);

    if (wasSaved) {
      store.ids = store.ids.filter(item => item !== id);
      DS.state.laterBotIdSet?.delete(id);
      delete store.meta[id];
      DS.setQuickStatus?.("Removed from Later.");
    } else {
      store.ids.push(id);
      DS.state.laterBotIdSet?.add(id);
      store.meta[id] = {
        ...(store.meta[id] || {}),
        id,
        name: getCurrentBotName() || id,
        image: getCurrentBotImage(),
        chatUrl: `${location.origin}/chat/${id}`,
        profileUrl: `${location.origin}/chatbot/${id}`,
        savedAt: Date.now()
      };
      DS.setQuickStatus?.(`Saved for later: ${store.meta[id].name || "bot"}`);
    }

    await DS.saveLaterBots?.(store);
    updateLaterButton(button, id);
    DS.updateLaterBotButtons?.();
    DS.updateQuickPanel?.();

    if (!wasSaved && DS.state.settings?.closeChatTabAfterSavingLater) {
      setTimeout(requestCurrentTabClose, 120);
    }
  }

  function cleanupLaterButton() {
    DS.qsa(".ds-chat-topbar-later-button").forEach(button => button.remove());
  }

  function cleanupChatHistoryButtons() {
    document.querySelectorAll(".ds-chat-rp-assistant-dialog").forEach(d=>d.remove());
    DS.qsa(".ds-chat-history-button, .ds-chat-new-chat-button, .ds-chat-profile-button, .ds-chat-jump-start-button, .ds-chat-open-window-button, .ds-chat-generation-settings-button, .ds-chat-image-settings-button, .ds-chat-rp-review-button, .ds-chat-rp-assistant").forEach(button => button.remove());
  }

  function cleanupChatExportButtons() {
    DS.qsa(".ds-chat-copy-button, .ds-chat-export-button, .ds-chat-summary-button").forEach(button => button.remove());
  }

  let lorebookShortcut=null;
  function cleanupPublicLorebookButton(){
    lorebookShortcut?.closeMenu?.();
    document.querySelectorAll('.ds-chat-public-lorebook').forEach(n=>n.remove());
    lorebookShortcut=null;
  }
  // The live endpoint may expose owner-only books too. Never display a
  // preview unless the returned book itself confirms both ID and visibility.
  function publicLorebookPreview(response,id){
    const raw=response?.data,outer=raw?.data||raw,book=outer?.lorebook||outer;
    if(!book||String(book.id||book.uuid||book.lorebook_id||book.lorebookId||'').toLowerCase()!==id||
      String(book.visibility||'').toLowerCase()!=='public')return null;
    const entries=book.entries??book.lorebookEntries??book.lorebook_entries??outer.entries??outer.lorebookEntries??outer.lorebook_entries??book.items??raw.entries;
    const rows=Array.isArray(entries)?entries:[];
    const text=(v,n)=>typeof v==='string'?v.slice(0,n):'';
    return {description:text(book.description,4000),entries:rows.filter(v=>v&&v.is_private!==true&&v.isPrivate!==true&&v.hidden!==true&&v.is_hidden!==true&&v.isHidden!==true&&(!v.visibility||v.visibility==='public')&&(!v.privacy||v.privacy==='public')&&(!v.lorebookId||String(v.lorebookId).toLowerCase()===id)&&(!v.lorebook_id||String(v.lorebook_id).toLowerCase()===id)).slice(0,20).map(v=>({
      name:text(v.name||v.title||v.label||v.comment||v.key,160)||'Entry',content:text(v.content??v.text??v.value??v.body,4000)
    })),total:Number(book.num_entries??book.numEntries??book.entries_count??book.entriesCount)||rows.length};
  }
  function applyPublicLorebookButton(){
    const profile=getBotProfileAnchor(),host=profile?.parentElement,id=getCurrentBotId();
    if(DS.state.settings.chatTopBarPublicLorebook!==true||!host||!id){cleanupPublicLorebookButton();return;}
    const route=location.pathname;
    const active=entry=>lorebookShortcut===entry&&host.isConnected&&location.pathname===route&&getCurrentBotId()===id&&DS.state.settings?.enabled&&DS.state.settings.chatTopBarPublicLorebook===true&&!DS.isQolPausedForTab?.();
    const render=entry=>{
      if(!active(entry)||!entry.books?.length)return;
      const actions=getTitleActionsContainer(host,profile);if(!actions||actions.querySelector('.ds-chat-public-lorebook'))return;
      DS.setClassState?.(host,'ds-chat-title-actions-host',true);
      const menu=document.createElement('details');menu.className='ds-chat-public-lorebook';menu.style.cssText='position:relative;display:inline-block';
      const summary=document.createElement('summary');summary.className='ds-chat-title-mini-button';summary.textContent='Lorebook';summary.title='Preview public attached Lorebooks without leaving the chat';
      const panel=document.createElement('div');panel.style.cssText='position:fixed;z-index:2147483000;width:min(560px,calc(100vw - 24px));max-height:min(420px,65vh);overflow:auto;padding:10px;background:Canvas;color:CanvasText;border:1px solid #777;border-radius:8px;box-sizing:border-box;text-align:left';
      const list=document.createElement('div');list.style.cssText='display:flex;flex-wrap:wrap;gap:6px;margin-bottom:8px';
      const preview=document.createElement('div');preview.style.cssText='white-space:pre-wrap;overflow-wrap:anywhere;font-size:0.9em';
      let selected=null,hoverTimer,loading=false,pending=null;
      const draw=(b,data)=>{
        if(!active(entry)||!menu.isConnected||!menu.open||selected!==b.id)return;
        preview.replaceChildren();
        const title=document.createElement('strong');title.textContent=b.name;preview.append(title);
        const link=document.createElement('a');link.href=location.origin+'/lorebook/'+b.id;link.target='_blank';link.rel='noopener noreferrer';link.textContent='Open Lorebook';link.style.cssText='display:block;text-decoration:underline;margin:6px 0';preview.append(link);
        if(!data){const p=document.createElement('p');p.textContent='Public preview unavailable. Open the Lorebook or select it again to retry.';preview.append(p);return;}
        if(data.description){const p=document.createElement('p');p.textContent=data.description;preview.append(p);}
        for(const v of data.entries){const d=document.createElement('details'),h=document.createElement('summary'),body=document.createElement('div');h.textContent=v.name;body.textContent=v.content||'No public text available.';d.append(h,body);preview.append(d);}
        if(data.total>data.entries.length){const p=document.createElement('p');p.textContent='Showing available entries from the first page. Open the Lorebook for the complete list.';preview.append(p);}
      };
      const choose=async b=>{
        if(!active(entry)||!menu.open)return;
        selected=b.id;for(const btn of list.children)btn.setAttribute('aria-pressed',String(btn.dataset.book===b.id));
        if(entry.previews.has(b.id)){draw(b,entry.previews.get(b.id));return;}
        preview.textContent='Loading public preview…';
        if(loading){pending=b;return;}
        loading=true;
        try{const data=publicLorebookPreview(await DS.fetchLorebookArchiveData(b.id),b.id);
          if(active(entry)&&menu.open&&data){if(entry.previews.size>=8)entry.previews.delete(entry.previews.keys().next().value);entry.previews.set(b.id,data);}draw(b,data);
        }catch{draw(b,null);}
        finally{loading=false;const next=pending;pending=null;if(next&&next.id!==b.id&&selected===next.id&&menu.open&&active(entry))void choose(next);}
      };
      for(const b of entry.books){
        const button=document.createElement('button');button.type='button';button.textContent=b.name;button.dataset.book=b.id;button.className='ds-chat-title-mini-button';button.setAttribute('aria-pressed','false');
        button.onclick=()=>{clearTimeout(hoverTimer);void choose(b);};
        button.onpointerenter=e=>{if(e.pointerType==='mouse'){clearTimeout(hoverTimer);hoverTimer=setTimeout(()=>void choose(b),180);}};
        button.onpointerleave=()=>clearTimeout(hoverTimer);
        button.onfocus=()=>{clearTimeout(hoverTimer);hoverTimer=setTimeout(()=>void choose(b),180);};
        button.onblur=()=>clearTimeout(hoverTimer);list.append(button);
      }
      const dismiss=e=>{if(!menu.contains(e.target))menu.open=false;};
      entry.closeMenu=()=>{clearTimeout(hoverTimer);document.removeEventListener('pointerdown',dismiss,true);};
      menu.addEventListener('toggle',()=>{
        clearTimeout(hoverTimer);
        if(!menu.open){entry.closeMenu();selected=null;pending=null;preview.replaceChildren();entry.previews.clear();return;}
        document.addEventListener('pointerdown',dismiss,true);
        const r=summary.getBoundingClientRect();panel.style.left=Math.max(12,Math.min(r.left,innerWidth-panel.offsetWidth-12))+'px';
        if(innerHeight-r.bottom<Math.min(300,innerHeight*.35)&&r.top>innerHeight-r.bottom){panel.style.top='auto';panel.style.bottom=Math.max(8,innerHeight-r.top)+'px';}else{panel.style.bottom='auto';panel.style.top=r.bottom+4+'px';}
        preview.textContent='Choose a Lorebook to preview it.';
        if(entry.books.length===1)void choose(entry.books[0]);
      });
      menu.addEventListener('keydown',e=>{if(e.key==='Escape'){e.stopPropagation();menu.open=false;summary.focus();}});
      if(innerWidth>=640){panel.style.display='grid';panel.style.gridTemplateColumns='minmax(125px, 35%) minmax(0, 1fr)';panel.style.gap='10px';list.style.flexDirection='column';list.style.alignItems='stretch';list.style.alignContent='start';}
      panel.append(list,preview);menu.append(summary,panel);actions.append(menu);
    };
    if(lorebookShortcut?.id===id&&lorebookShortcut.route===route&&lorebookShortcut.host===host){render(lorebookShortcut);return;}
    cleanupPublicLorebookButton();const entry={id,route,host,books:null,previews:new Map()};lorebookShortcut=entry;
    if(typeof DS.fetchPublicCharacterFieldsDetailed!=='function'){lorebookShortcut=null;return;}
    void DS.fetchPublicCharacterFieldsDetailed(id).then(r=>{
      if(!active(entry))return;
      entry.books=r?.ok&&r.fields?.characterId?.toLowerCase()===id.toLowerCase()?(r.fields.publicLorebooks||[]).filter(b=>/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(b.id)):[];
      render(entry);
    }).catch(()=>{});
  }

  function applyHeaderLaterButton() {
    const settings = DS.state.settings || {};
    if (!settings.chatTopBarAddLaterButton) {
      cleanupLaterButton();
      return;
    }
    const profile = getBotProfileAnchor();
    const host = profile?.parentElement;
    const id = getCurrentBotId();

    if (!host || !profile || !id) {
      cleanupLaterButton();
      return;
    }

    DS.qsa(".ds-chat-title-actions-host").forEach(otherHost => {
      if (otherHost !== host && !otherHost.querySelector(":scope > .ds-chat-title-buttons")) {
        otherHost.classList.remove("ds-chat-title-actions-host");
      }
    });
    DS.setClassState?.(host, "ds-chat-title-actions-host", true);

    const actions = getTitleActionsContainer(host, profile);
    if (!actions) return;

    let button = document.querySelector(".ds-chat-topbar-later-button");
    if (!button) {
      button = document.createElement("button");
      button.type = "button";
      button.className = "ds-chat-topbar-later-button";
      button.addEventListener("click", event => {
        event.preventDefault();
        event.stopPropagation();
        event.stopImmediatePropagation();
        toggleCurrentBotLater(button);
      }, true);
    }

    if (button.parentElement !== actions) {
      actions.appendChild(button);
    }

    if (button.dataset.dsBotId !== id) button.dataset.dsBotId = id;
    updateLaterButton(button, id);
  }

  function applyPerCharacterChatHistoryButtons() {
    const settings = DS.state.settings || {};
    const profile = getChatProfileAnchor();
    const isGroup = !!profile && /\/group\//.test(profile.pathname);
    const host = profile?.parentElement || (settings.chatAlwaysShowProfileLink ? getChatDropdownButton()?.parentElement : null);

    if (!host || (!profile && !settings.chatAlwaysShowProfileLink)) {
      cleanupChatHistoryButtons();
      return;
    }

    const wantsHistory = !isGroup && !!settings.showPerCharacterChatHistory;
    const wantsNewChat = !isGroup && !!settings.showQuickNewChatButton;
    // Explicit preference wins even when the title is truncated on mobile.
    const wantsProfile = settings.chatAlwaysShowProfileLink === true;
    if (!wantsProfile) DS.qsa(".ds-chat-profile-button").forEach(button => button.remove());
    const wantsStart = settings.chatJumpToStartShortcut === true;
    const wantsWindow = settings.chatOpenWindowShortcut === true;
    const wantsGeneration = settings.chatGenerationSettingsShortcut === true;
    const wantsImageSettings = settings.chatImageSettingsShortcut === true;
    const rpRoute=location.pathname.match(/^\/(?:[a-z]{2}\/)?chat\/([a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})\/([a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})\/?$/i);
    const wantsRp = settings.chatRpReviewShortcut === true && !isGroup && !!rpRoute && typeof chrome?.runtime?.getURL==='function';

    const wantsRpAssistant=settings.chatRpInlineAssistant===true&&!isGroup&&!!rpRoute;
    if (!wantsHistory && !wantsNewChat && !wantsProfile && !wantsStart && !wantsWindow && !wantsGeneration && !wantsImageSettings && !wantsRp && !wantsRpAssistant) {
      cleanupChatHistoryButtons();
      return;
    }

    DS.setClassState?.(host, "ds-chat-title-actions-host", true);
    const actions = getTitleActionsContainer(host, profile);
    if (!actions) return;

    let rpButton=actions.querySelector('.ds-chat-rp-review-button');
    if(wantsRp){
      if(!rpButton){rpButton=document.createElement('a');rpButton.className='ds-chat-title-mini-button ds-chat-rp-review-button';rpButton.textContent='RP review';rpButton.title='Open local RP Intelligence review for this conversation';rpButton.target='_blank';rpButton.rel='noopener';rpButton.addEventListener('click',e=>e.stopPropagation());actions.append(rpButton);}
      const href=chrome.runtime.getURL('your-stats.html')+'#rpChat='+rpRoute[1].toLowerCase()+'/'+rpRoute[2].toLowerCase();if(rpButton.href!==href)rpButton.href=href;
    }else rpButton?.remove();
    let assistant=actions.querySelector('.ds-chat-rp-assistant');
    if(wantsRpAssistant){
      if(!assistant){
        assistant=document.createElement('button');assistant.type='button';assistant.className='ds-chat-title-mini-button ds-chat-rp-assistant';assistant.textContent='RP help';assistant.title='Review a local instruction draft; never changes or sends chat text';
        assistant.addEventListener('click',async e=>{
          e.preventDefault();e.stopPropagation();const route=location.pathname;
          try{
            const id=await DS.readPersonaHistoryAccount?.({cachedOnly:true});if(!id)throw Error('Open Your Stats and verify this account first.');
            const scope=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode('dsq-your-stats-native-account-v1:'+(/^[a-f0-9-]{36}$/i.test(id)?id.toLowerCase():id)))),x=>x.toString(16).padStart(2,'0')).join('');
            const ck='dsqRpConfigV1:'+scope,dk='dsqRpEvidenceV1:'+scope,raw=await DS.storageGet([ck,dk],{strict:true}),c=raw[ck];
            if(route!==location.pathname||await DS.readPersonaHistoryAccount?.({cachedOnly:true})!==id||DS.state.settings.chatRpInlineAssistant!==true)return;
            if(!c?.enabled||!c.suggestions||!c.user||!c.context)throw Error('Enable RP Intelligence, user contextual analysis and instruction suggestions in Your Stats first.');
            const m=route.match(/([a-f0-9-]{36})\/([a-f0-9-]{36})\/?$/i),r=m&&raw[dk]?.records?.[m[2].toLowerCase()];
            if(!r||r.botId!==m[1].toLowerCase()||(c.excluded||[]).some(x=>x===r.botId||x===m[2].toLowerCase()))throw Error('No reviewed observations for this conversation. Use RP review to analyse it.');
            const lines={agency:'Leave my character’s decisions, actions and dialogue to me.',perspective:'Keep the agreed narrative perspective consistent.',length:'Follow the response length I explicitly request.',pacing:'Ask before major time skips.',repetition:'Avoid unnecessary repetition.',formatting:'Follow my explicitly requested formatting.',knowledge:'Limit character knowledge to established in-story information.',consistency:'Preserve established facts and character consistency.',boundaries:'Respect explicitly stated boundaries and avoid forced outcomes.',assumptions:'Avoid inventing unestablished facts or my character’s actions.'};
            const categories=Object.keys(lines).filter(k=>Number(r.roles?.user?.corrections?.[k])>=2);const text=categories.map(k=>lines[k]).join('\n');if(!text)throw Error('No repeated explicit correction markers in this conversation.');
            document.querySelectorAll('.ds-chat-rp-assistant-dialog').forEach(d=>d.remove());const dialog=document.createElement('dialog');dialog.className='ds-chat-rp-assistant-dialog';dialog.dataset.route=route;dialog.style.cssText='max-width:min(92vw,530px);width:92vw;padding:16px;background:#202124;color:#eee;border:1px solid #666;border-radius:12px';
            const title=document.createElement('h3');title.textContent='Review local RP instructions';const evidence=document.createElement('p');evidence.textContent=categories.map(k=>k+': '+r.roles.user.corrections[k]+' explicit corrections'+(r.roles.user.repairs?.[k]?' ('+r.roles.user.repairs[k]+' explicit repair markers also observed)':'')).join(' · ')+' — '+(r.chainCoverage==='terminal-linked'?'Linked native sample.':r.chainCoverage==='linked-prefix'?'Bounded linked sample.':'Active chain not fully verified.')+' Review the draft before using it.';const input=document.createElement('textarea');input.value=text;input.rows=8;input.style.cssText='width:100%;box-sizing:border-box';const copy=document.createElement('button');copy.type='button';copy.textContent='Copy draft';const close=document.createElement('button');close.type='button';close.textContent='Close';
            copy.onclick=async()=>{const current=(await DS.storageGet([ck],{strict:true}))[ck];if(route!==location.pathname||await DS.readPersonaHistoryAccount?.({cachedOnly:true})!==id||current?.revision!==c.revision||!current.enabled||!current.user||!current.context||!current.suggestions||!DS.state.settings.chatRpInlineAssistant){dialog.close();return;}try{await navigator.clipboard.writeText(input.value);copy.textContent='Copied';}catch{input.select();}};close.onclick=()=>dialog.close();dialog.addEventListener('close',()=>dialog.remove(),{once:true});dialog.append(title,evidence,input,copy,close);document.body.append(dialog);dialog.showModal();
          }catch(err){DS.setQuickStatus?.(String(err.message||err));}
        });actions.append(assistant);
      }
    }else{assistant?.remove();document.querySelectorAll('.ds-chat-rp-assistant-dialog').forEach(x=>x.remove());}
    let profileButton = actions.querySelector(".ds-chat-profile-button");
    if (wantsProfile) {
      if (!profileButton) {
        profileButton = document.createElement("button");
        profileButton.type = "button";
        profileButton.className = "ds-chat-title-mini-button ds-chat-profile-button";
        profileButton.textContent = "Profile";
        profileButton.title = "Open this character's profile";
        profileButton.setAttribute("aria-label", profileButton.title);
        profileButton.addEventListener("click", event => {
          event.preventDefault();
          event.stopPropagation();
          event.stopImmediatePropagation();
          const botId = getCurrentBotId();
          const href = getChatProfileAnchor()?.href || (botId ? `${location.origin}/chatbot/${botId}` : "");
          if (href) location.assign(href);
          else DS.setQuickStatus?.("No profile link is available for this bot.");
        }, true);
        actions.appendChild(profileButton);
      }
    } else {
      profileButton?.remove();
    }

    let historyButton = actions.querySelector(".ds-chat-history-button");
    if (wantsHistory) {
      if (!historyButton) {
        historyButton = document.createElement("button");
        historyButton.type = "button";
        historyButton.className = "ds-chat-title-mini-button ds-chat-history-button";
        historyButton.textContent = "Chats";
        historyButton.title = "View saved chats for this character";
        historyButton.setAttribute("aria-label", historyButton.title);
        historyButton.addEventListener("click", event => {
          event.preventDefault();
          event.stopPropagation();
          event.stopImmediatePropagation();
          clickNativeChatMenuAction("View Saved Chats");
        }, true);
        actions.appendChild(historyButton);
      }
    } else {
      historyButton?.remove();
    }

    let newChatButton = actions.querySelector(".ds-chat-new-chat-button");
    if (wantsNewChat) {
      if (!newChatButton) {
        newChatButton = document.createElement("button");
        newChatButton.type = "button";
        newChatButton.className = "ds-chat-title-mini-button ds-chat-new-chat-button";
        newChatButton.textContent = "+";
        newChatButton.title = "Start another chat with this character";
        newChatButton.setAttribute("aria-label", newChatButton.title);
        newChatButton.addEventListener("click", event => {
          event.preventDefault();
          event.stopPropagation();
          event.stopImmediatePropagation();
          clickNativeChatMenuAction("Start New Chat");
        }, true);
        actions.appendChild(newChatButton);
      }
    } else {
      newChatButton?.remove();
    }

    let startButton = actions.querySelector(".ds-chat-jump-start-button");
    if (wantsStart && !startButton) {
      startButton = document.createElement("button");
      startButton.type = "button";
      startButton.className = "ds-chat-title-mini-button ds-chat-jump-start-button";
      startButton.textContent = "Start";
      startButton.title = "Jump toward the first message using the normal chat scroll controls";
      startButton.setAttribute("aria-label", startButton.title);
      startButton.addEventListener("click", event => {
        event.preventDefault(); event.stopPropagation();
        // Keep native Load Previous behavior and the user's scroll-loading setting.
        if (typeof DS.scrollChatToTop === "function") void DS.scrollChatToTop();
        else document.querySelector("[id^='message-']")?.scrollIntoView?.({ block: "start" });
      });
      actions.appendChild(startButton);
    } else if (!wantsStart) startButton?.remove();

    let windowButton = actions.querySelector(".ds-chat-open-window-button");
    if (wantsWindow && !windowButton) {
      windowButton = document.createElement("button");
      windowButton.type = "button";
      windowButton.className = "ds-chat-title-mini-button ds-chat-open-window-button";
      windowButton.textContent = "Window";
      windowButton.title = "Open this conversation in a separate browser window";
      windowButton.setAttribute("aria-label", windowButton.title);
      windowButton.addEventListener("click", event => {
        event.preventDefault(); event.stopPropagation();
        if (DS.isSingleChatPage?.()) window.open(location.href, "_blank", "noopener,noreferrer,width=1100,height=780");
      });
      actions.appendChild(windowButton);
    } else if (!wantsWindow) windowButton?.remove();

    let generationButton = actions.querySelector(".ds-chat-generation-settings-button");
    if (wantsGeneration && !generationButton) {
      generationButton = document.createElement("button");
      generationButton.type = "button";
      generationButton.className = "ds-chat-title-mini-button ds-chat-generation-settings-button";
      generationButton.textContent = "Settings";
      generationButton.title = "Open SpicyChat Generation Settings";
      generationButton.setAttribute("aria-label", generationButton.title);
      generationButton.addEventListener("click", event => {
        event.preventDefault(); event.stopPropagation();
        void clickNativeChatMenuAction("Generation Settings");
      });
      actions.appendChild(generationButton);
    } else if (!wantsGeneration) generationButton?.remove();

    let imageSettingsButton = actions.querySelector(".ds-chat-image-settings-button");
    if (wantsImageSettings && !imageSettingsButton) {
      imageSettingsButton=document.createElement("button");
      imageSettingsButton.type="button";
      imageSettingsButton.className="ds-chat-title-mini-button ds-chat-image-settings-button";
      imageSettingsButton.textContent="Image settings";
      imageSettingsButton.title="Open SpicyChat Image Generation Settings";
      imageSettingsButton.setAttribute("aria-label",imageSettingsButton.title);
      imageSettingsButton.addEventListener("click",event=>{event.preventDefault();event.stopPropagation();void openNativeImageSettings();});
      actions.appendChild(imageSettingsButton);
    }else if(!wantsImageSettings)imageSettingsButton?.remove();
  }

  function applyChatExportButtons() {
    const settings = DS.state.settings || {};
    const showCopy=settings.showChatCopyButton ?? !!settings.showChatExportButton;
    const showExport=!!settings.showChatExportButton;
    const showSummary=settings.showChatSummaryButton===true;
    if (!showCopy && !showExport && !showSummary) {
      cleanupChatExportButtons();
      return;
    }
    const profile = getChatProfileAnchor();
    const host = profile?.parentElement;

    if (!profile || !host) {
      cleanupChatExportButtons();
      return;
    }

    DS.setClassState?.(host, "ds-chat-title-actions-host", true);
    const actions = getTitleActionsContainer(host, profile);
    if (!actions) return;

    let copy = actions.querySelector(".ds-chat-copy-button");
    if(!showCopy)copy?.remove();
    else if (!copy) {
      copy = document.createElement("button");
      copy.type = "button";
      copy.className = "ds-chat-title-mini-button ds-chat-copy-button";
      copy.textContent = "Copy";
      copy.title = "Copy this chat";
      copy.setAttribute("aria-label", copy.title);
      copy.addEventListener("click", event => {
        event.preventDefault();
        event.stopPropagation();
        DS.copyCurrentChat?.();
      }, true);
      actions.appendChild(copy);
    }

    let exp = actions.querySelector(".ds-chat-export-button");
    if(!showExport)exp?.remove();
    else if (!exp) {
      exp = document.createElement("button");
      exp.type = "button";
      exp.className = "ds-chat-title-mini-button ds-chat-export-button";
      exp.textContent = "Export";
      exp.title = "Export this chat";
      exp.setAttribute("aria-label", exp.title);
      exp.addEventListener("click", event => {
        event.preventDefault();
        event.stopPropagation();
        DS.exportCurrentChat?.();
      }, true);
      actions.appendChild(exp);
    }
    let summary=actions.querySelector(".ds-chat-summary-button");
    if(!showSummary)summary?.remove();
    else if(!summary){summary=document.createElement("button");summary.type="button";summary.className="ds-chat-title-mini-button ds-chat-summary-button";summary.textContent="Summarize";summary.title="Summarize this chat locally (no AI)";summary.setAttribute("aria-label",summary.title);summary.addEventListener("click",event=>{event.preventDefault();event.stopPropagation();DS.summarizeCurrentChat?.();},true);actions.appendChild(summary);}
  }

  // React can reconstruct the creator header frequently. Reapply only when
  // its host or the requested mode changes, never on every routine chat pass.
  let lastCreatorHost = null;
  function applyInlineCreator() {
    const settings = DS.state.settings || {};
    const host = settings.chatTopBarInlineCreator ? getCreatorAnchor()?.parentElement : null;
    if (lastCreatorHost === host && (!host || host.classList?.contains("ds-chat-topbar-creator-line"))) return;
    if (lastCreatorHost && lastCreatorHost !== host && lastCreatorHost.classList?.contains("ds-chat-topbar-creator-line")) {
      lastCreatorHost.classList.remove("ds-chat-topbar-creator-line");
    }
    if (host && !host.classList.contains("ds-chat-topbar-creator-line")) host.classList.add("ds-chat-topbar-creator-line");
    lastCreatorHost = host || null;
  }

  function hideHeaderControls() {
    const settings = DS.state.settings || {};
    const header = (settings.hideChatTopBarContextDot || settings.hideChatTopBarRatingButton ||
      settings.hideChatTopBarModelButton) ? findChatHeaderRoot() : null;

    if (settings.hideChatTopBarContextDot) {
      hideElement(header?.querySelector?.("[data-testid='ContextCapIndicator']"), "context-dot");
    } else {
      unhideReason("context-dot");
    }

    if (settings.hideChatTopBarRatingButton) {
      hideElement(header?.querySelector?.("button[aria-label='ThumbsUp-button']"), "rating-button");
    } else {
      unhideReason("rating-button");
    }

    if (settings.hideChatTopBarModelButton) {
      hideElement(header?.querySelector?.("[data-testid='ChatModelTierCapabilityGate']"), "model-button");
    } else {
      unhideReason("model-button");
    }
  }

  function applyMenuCleanup() {
    const settings = DS.state.settings || {};
    // Most users leave menu cleanup switches OFF. Do not inspect every page
    // button on each header refresh when there is no menu work to do.
    if (!settings.hideChatDropdownVoiceUpsell && !settings.hideUnlockCustomVoices && !settings.hideChatDropdownMemoryItem) {
      unhideReason("menu-voice-upsell");
      unhideReason("menu-memory");
      return;
    }

    DS.qsa("button").forEach(button => {
      const text = cleanText(button.getAttribute("aria-label") || button.textContent);
      const normalized = DS.normalize ? DS.normalize(text) : text.toLowerCase();

      if (
        (settings.hideChatDropdownVoiceUpsell || settings.hideUnlockCustomVoices) &&
        normalized === "unlock custom voices"
      ) {
        hideElement(button, "menu-voice-upsell");
        return;
      }

      if (
        settings.hideChatDropdownMemoryItem &&
        (normalized === "disable memory" || normalized === "enable memory")
      ) {
        hideElement(button, "menu-memory");
      }
    });

    if (!settings.hideChatDropdownVoiceUpsell && !settings.hideUnlockCustomVoices) {
      unhideReason("menu-voice-upsell");
    }

    if (!settings.hideChatDropdownMemoryItem) {
      unhideReason("menu-memory");
    }
  }

  function cleanupTopBarTools() {
    if (lastCreatorHost?.classList?.contains("ds-chat-topbar-creator-line")) {
      lastCreatorHost.classList.remove("ds-chat-topbar-creator-line");
    }
    lastCreatorHost = null;
    unhideReason("context-dot");
    unhideReason("rating-button");
    unhideReason("model-button");
    unhideReason("menu-voice-upsell");
    unhideReason("menu-memory");
  }

  function applyNativeChatHeaderVisibility(onChat, settings) {
    const root = document.documentElement;
    const enabled = !!onChat && settings.keepChatHeaderVisibleWhileTyping === true;
    if (enabled) {
      if (!document.getElementById("ds-native-chat-header-visibility-style")) {
        const style = document.createElement("style");
        style.id = "ds-native-chat-header-visibility-style";
        // The native slot uses `contents` when visible and `hidden` while composing.
        // Do not move the header or write to its React-owned class or inline style.
        style.textContent = `
          html[data-ds-keep-native-chat-header="1"]
            :is([data-testid="ChatTopBarSlot"], [data-chat-chrome="header"]):is(.hidden, [hidden]) {
            display: contents !important;
            visibility: visible !important;
          }
          @media (max-width: 900px) and (pointer: coarse) {
            /* SpicyChat's V2 composer-focus mode does not add .hidden to the
               latest AI reply action row: the DOM still contains its native
               Regenerate/Continue buttons. Restore only that LAST message's
               existing controls, not unrelated messages or menus. The focus
               marker and these data-testid values were verified against both
               Android HTML captures from the Counter Test Bot. */
            html[data-ds-keep-native-chat-header="1"]
              [data-chat-composer-focus="true"]
              [data-testid="ChatMessageList"] > [data-testid="ChatMessageItem"]:last-child:has(button[data-testid="ReplyActionRow-RegenerateButton"])
              :is([data-testid="ReplyActionRow"], [data-testid="ReplyActionRow-Controls"], [data-testid="ReplyActionRow-Actions"]) {
              display: flex !important;
              visibility: visible !important;
              opacity: 1 !important;
              max-height: none !important;
              overflow: visible !important;
              pointer-events: auto !important;
            }
            /* Keep native list padding and viewport handling intact. A fixed
               focus-only spacer caused the last reply to jump upwards even
               with an unchanged viewport and fully visible action row. */
            /* SpicyChat may hide its AI reply action strip when the composer
               receives focus. Preserve the native buttons and click handlers;
               never fabricate regenerate/continue actions or unhide menus. */
            html[data-ds-keep-native-chat-header="1"] div[id^="message-"]
              :is(div.hidden, div[hidden]):has(> :is(
                button[aria-label*="regenerat" i],button[aria-label*="continu" i],
                button[title*="regenerat" i],button[title*="continu" i],
                button[data-testid*="regenerat" i],button[data-testid*="continu" i]
              )) {
              display: flex !important;
              visibility: visible !important;
              opacity: 1 !important;
            }
            html[data-ds-keep-native-chat-header="1"] div[id^="message-"]
              :is(div.opacity-0,div.invisible):has(> :is(
                button[aria-label*="regenerat" i],button[aria-label*="continu" i],
                button[title*="regenerat" i],button[title*="continu" i],
                button[data-testid*="regenerat" i],button[data-testid*="continu" i]
              )) {
              visibility: visible !important;
              opacity: 1 !important;
            }
          }
        `;
        (document.head || document.documentElement).appendChild(style);
      }
      if (root.getAttribute("data-ds-keep-native-chat-header") !== "1") {
        root.setAttribute("data-ds-keep-native-chat-header", "1");
      }
    } else if (root.hasAttribute("data-ds-keep-native-chat-header")) {
      root.removeAttribute("data-ds-keep-native-chat-header");
    }
  }

  // CSS-only presentation: leave the native button, text and React handlers
  // intact so Persona detection and explicit QoL switching still work. The
  // exact native test ID also covers pill replacements without new observers.
  function applyNativePersonaPillVisibility(onChat, settings) {
    const root = document.documentElement;
    const enabled = !!onChat && settings.hideChatPlayingAsPersona === true;
    const attr = "data-ds-hide-chat-persona-pill";
    if (enabled) {
      if (!document.getElementById("ds-native-chat-persona-pill-style")) {
        const style = document.createElement("style");
        style.id = "ds-native-chat-persona-pill-style";
        style.textContent = `html[${attr}="1"] [data-testid="ChatHeroPersonaPill-Button"] { display: none !important; }`;
        (document.head || root).appendChild(style);
      }
      if (root.getAttribute(attr) !== "1") root.setAttribute(attr, "1");
    } else if (root.hasAttribute(attr)) {
      root.removeAttribute(attr);
    }
  }

  // The reply rating star is separate from the chatbot header rating button.
  // CSS handles existing and newly mounted replies without walking history.
  function applyReplyRatingVisibility(onChat, settings) {
    const root = document.documentElement;
    const attr = "data-ds-hide-reply-rating";
    const enabled = !!onChat && settings.hideChatReplyRatingButton === true;
    if (enabled) {
      if (!document.getElementById("ds-native-reply-rating-style")) {
        const style = document.createElement("style");
        style.id = "ds-native-reply-rating-style";
        style.textContent = `
          html[${attr}="1"] [data-testid="ChatMessageList"] [data-testid="ReplyActionRow"] button[data-testid="ReplyActionRow-RateButton"],
          html[${attr}="1"] [data-testid="ChatMessageList"] [data-testid="ReplyActionRow-Actions"] > [data-testid="ActionGlow"]:has(> button[data-testid="ReplyActionRow-RateButton"]):not(:has(> button:not([data-testid="ReplyActionRow-RateButton"]))) {
            display: none !important;
          }
        `;
        (document.head || root).appendChild(style);
      }
      if (root.getAttribute(attr) !== "1") root.setAttribute(attr, "1");
    } else if (root.hasAttribute(attr)) {
      root.removeAttribute(attr);
    }
  }

  // Native reply TTS only; never hide composer microphone or other voice controls.
  function applyReplyVoiceVisibility(onChat, settings) {
    const root = document.documentElement;
    const attr = "data-ds-hide-reply-voice";
    if (onChat && settings.hideChatReplyVoiceButton === true) {
      if (!document.getElementById("ds-native-reply-voice-style")) {
        const style = document.createElement("style");
        style.id = "ds-native-reply-voice-style";
        style.textContent = `html[${attr}="1"] button[data-testid="ReplyActionRow-VoiceButton"] { display: none !important; }
          html[${attr}="1"] [data-testid="ActionGlow"]:has(> button[data-testid="ReplyActionRow-VoiceButton"]):not(:has(> :not(button[data-testid="ReplyActionRow-VoiceButton"]))) { display: none !important; }`;
        (document.head || root).appendChild(style);
      }
      if (root.getAttribute(attr) !== "1") root.setAttribute(attr, "1");
    } else if (root.hasAttribute(attr)) root.removeAttribute(attr);
  }

  DS.applyChatTopBarTools = function applyChatTopBarTools() {
    const settings = DS.state.settings || {};
    const onChat = !!settings.enabled && DS.isSingleChatPage?.();
    if(!onChat||settings.chatTopBarPublicLorebook!==true)cleanupPublicLorebookButton();
    if(!onChat||settings.showChatSummaryButton!==true)DS.closeChatSummary?.();
    applyNativeChatHeaderVisibility(onChat, settings);
    applyNativePersonaPillVisibility(onChat, settings);
    applyReplyRatingVisibility(onChat, settings);
    applyReplyVoiceVisibility(onChat, settings);
    const hasTools = !!(
      settings.chatTopBarAddLaterButton || settings.chatTopBarPublicLorebook ||
      settings.showPerCharacterChatHistory ||
      settings.showQuickNewChatButton ||
      settings.chatAlwaysShowProfileLink ||
      settings.chatJumpToStartShortcut ||
      settings.chatOpenWindowShortcut ||
      settings.chatGenerationSettingsShortcut || settings.chatImageSettingsShortcut || settings.chatRpReviewShortcut || settings.chatRpInlineAssistant ||
      settings.showChatExportButton || settings.showChatCopyButton === true || settings.showChatSummaryButton === true ||
      settings.showChatTopBarTools
    );

    const hadActions = DS.state.chatTopBarActionsWereActive;
    const reasons = new Set();
    pendingRestores = reasons;
    topBarPass = {};
    try {
      DS.state.chatTopBarWasActive = !!(onChat && (hasTools || settings.keepChatHeaderVisibleWhileTyping === true || settings.hideChatPlayingAsPersona === true || settings.hideChatReplyRatingButton === true || settings.hideChatReplyVoiceButton === true));
      DS.state.chatTopBarActionsWereActive = !!(onChat && hasTools);
      if (!onChat || !hasTools) {
        if (hadActions) {
          cleanupLaterButton();
          cleanupPublicLorebookButton();
          cleanupChatHistoryButtons();
          cleanupChatExportButtons();
          cleanupTopBarTools();
        }
        return;
      }

      // These bot actions are independent from the optional chat-header cleanup group.
      applyHeaderLaterButton();
      applyPublicLorebookButton();
      applyPerCharacterChatHistoryButtons();
      applyChatExportButtons();

      if (!settings.showChatTopBarTools) {
        cleanupTopBarTools();
        return;
      }

      applyInlineCreator();
      hideHeaderControls();
      applyMenuCleanup();
    } finally {
      pendingRestores = null;
      topBarPass = null;
      flushHeaderRestores(reasons);
      if (hadActions || (onChat && hasTools)) cleanupEmptyTitleActions();
    }
  };
})();

}
