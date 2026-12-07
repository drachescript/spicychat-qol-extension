// Automatic conversation images are an independent Lite feature.
// This module does not require Auto Voice to be installed.
if (!window.__DSQ_TAB_GATE__?.paused) {
(() => {
  "use strict";
  const DS = window.DragonScriptQoL;
  if (!DS) return;

  // Auto Conversation Images. Independent of Auto Voice and the composer.
  // Intentionally reuses the native image button; never edits or sends chat text.
  const IMAGE_PREF_PREFIX = "dsQolAutoImageV1:";
  const IMAGE_WRAPPER_CLASS = "ds-qol-auto-image-wrap";
  const IMAGE_PANEL_ID = "ds-qol-auto-image-panel";
  const IMAGE_MIN_GAP_MS = 120000, EVERY_REPLY_MIN_GAP_MS = 3000;
  const imageState = { route: "", ready: false, enabled: false, every: 5, seen: "", count: 0,
    lastNode: null, lastClick: 0, running: false, pending: null, token: 0, override: null, globalDefault: false, candidate: null };

  function imageRoute() { return String(location.pathname || "").replace(/\/+$/, ""); }
  function imagePrefKey(route = imageRoute()) { return `${IMAGE_PREF_PREFIX}${encodeURIComponent(route)}`; }
  function imageChatAvailable() { return !!(DS.state?.settings?.enabled && DS.isSingleChatPage?.()); }
  function globalImagesEnabled(){return DS.state?.settings?.autoImageEveryReply===true;}
  function effectiveImagePrefs(){
    imageState.globalDefault=globalImagesEnabled();
    imageState.enabled=imageState.override?imageState.override.enabled:imageState.globalDefault;
    imageState.every=imageState.override?imageState.override.every:(imageState.globalDefault?1:5);
  }
  function clearImageCandidate(){clearTimeout(imageState.pending);imageState.pending=null;imageState.candidate=null;}
  function nativeVisible(button){
    if(!button?.isConnected||!button.getClientRects().length||button.closest('[hidden],[aria-hidden="true"],[inert]')||button.disabled||button.matches('[aria-disabled="true"],:disabled')||button.closest('[aria-busy="true"]'))return false;
    const css=getComputedStyle(button);return css.visibility!=='hidden'&&css.display!=='none'&&css.pointerEvents!=='none'&&css.opacity!=='0';
  }
  function completedImageReply(root){
    const item=root?.closest('[data-testid="ChatMessageItem"]');
    const list=item?.closest('[data-testid="ChatMessageList"]');
    const action=item?.querySelector('button[data-testid="ReplyActionRow-ContinueButton"][aria-label="Continue"]');
    return !!(list&&list.lastElementChild===item&&nativeVisible(action)&&!item.querySelector('textarea,[contenteditable="true"],[aria-busy="true"],[data-testid="ChatBubbleRequestErrorAlert"]'));
  }
  const NATIVE_IMAGE_BUTTON='button[data-testid="ChatV2MessageBox-ImageGenerationButton"][aria-label="generate-image"],button[data-testid="ImageGenerationButton"][aria-label="generate-image"]';
  function nativeImageButton() { return document.querySelector(NATIVE_IMAGE_BUTTON); }
  function imageButtonReady(button){
    if(nativeVisible(button))return true;
    // Honor the separately enabled automatic mode when the user intentionally
    // hides the native image control via QoL. Do not bypass native hidden/disabled states.
    if(!DS.state.settings.hideChatImageButton||!button?.isConnected||button.disabled||button.matches('[aria-disabled="true"],:disabled')||button.closest('[hidden],[aria-hidden="true"],[inert],[aria-busy="true"]'))return false;
    const hidden=button.closest('[data-ds-hidden="1"][data-ds-reason="chat-ui:image"],[data-ds-hidden="1"][data-ds-reason="chat-ui:image-tooltip"]');
    if(!hidden?.classList.contains('ds-hidden'))return false;
    for(let el=button;el;el=el.parentElement){const css=getComputedStyle(el);if(el!==hidden&&(css.display==='none'||css.visibility==='hidden'||css.opacity==='0'||css.pointerEvents==='none'))return false;}
    return true;
  }
  function lastAiImageMessage(latestOnly=false) {
    const list=document.querySelector('[data-testid="ChatMessageList"]');
    if(list){
      const asBot=item=>{
        if(!item?.matches('[data-testid="ChatMessageItem"]'))return null;
        const root=item.matches('[id^="message-"]')?item:item.querySelector('[id^="message-"]');
        return root?.isConnected&&/^message-[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(root.id)&&item.querySelector('[data-chat-side="bot"],[data-chat-bubble-side="bot"]')?root:null;
      };
      if(latestOnly)return asBot(list.lastElementChild);
      for(let item=list.lastElementChild;item;item=item.previousElementSibling){const root=asBot(item);if(root)return root;}
      return null;
    }
    const buttons = document.querySelectorAll('[id^="message-"] button[data-testid="ChatBar-ListenButton"]');
    const button = buttons[buttons.length - 1];
    const root = button?.closest?.('[id^="message-"]') || null;
    return root && root.isConnected ? root : null;
  }
  function seedImages() {
    clearImageCandidate();
    const root = lastAiImageMessage(); imageState.lastNode = root; imageState.seen = root?.id || "";
  }
  async function restoreImagePrefs(route, token) {
    try {
      const response = await DS.storageGet?.([imagePrefKey(route)]);
      if (imageState.route !== route || imageState.token !== token) return;
      const stored = response?.[imagePrefKey(route)] || {};
      imageState.override = typeof stored.enabled==='boolean'?{enabled:stored.enabled,every:[1,3,5,10,20].includes(Number(stored.every))?Number(stored.every):5}:null;
      effectiveImagePrefs();
    } catch { imageState.override={enabled:false,every:5};effectiveImagePrefs(); }
    if (imageState.route === route && imageState.token === token) {
      imageState.ready = true; seedImages(); updateImageButton();
    }
  }
  function resetImageRoute() {
    clearTimeout(imageState.pending); imageState.pending = null;
    document.getElementById(IMAGE_PANEL_ID)?.remove();
    document.querySelectorAll(`.${IMAGE_WRAPPER_CLASS}`).forEach(el => el.remove());
    imageState.route = imageRoute(); imageState.token++;
    imageState.ready = false; imageState.enabled = false; imageState.every = 5;
    imageState.count = 0; imageState.lastClick = 0; imageState.running = false; imageState.override=null;imageState.candidate=null;
    seedImages();
    void restoreImagePrefs(imageState.route, imageState.token);
  }
  async function saveImagePrefs() {
    if (!imageState.ready) return;
    const route = imageState.route;
    const data = imageState.override || {};
    try {
      await DS.storageSet?.({ [imagePrefKey(route)]: data });
      if (route === imageState.route) updateImageButton();
    } catch { DS.setQuickStatus?.("Auto image settings could not be saved."); }
  }
  function updateImageButton() {
    const button = document.querySelector(`.${IMAGE_WRAPPER_CLASS} button`);
    if (!button) return;
    button.textContent = imageState.ready ? (imageState.enabled ? `Img ${imageState.every}` : "Img") : "Img…";
    button.title = imageState.ready ? (imageState.enabled ? `Auto images on · every ${imageState.every} new replies` : "Auto images off") : "Loading auto image settings";
    button.setAttribute("aria-pressed", imageState.enabled ? "true" : "false");
  }
  function closeImagePanel() { document.getElementById(IMAGE_PANEL_ID)?.remove(); }
  function runNativeImage({ manual = false } = {}) {
    if (!DS.canStartForegroundWork()) return false;
    const button = nativeImageButton();
    if (!imageChatAvailable() || !imageButtonReady(button)) return false;
    if (!manual && (!imageState.enabled || !imageState.ready || (typeof document.hasFocus === "function" && !document.hasFocus()))) return false;
    if (document.querySelector('[role="dialog"][aria-modal="true"], [data-state="open"][role="dialog"]')) return false;
    const now = Date.now();
    if (imageState.running || now - imageState.lastClick < (!manual&&imageState.every===1?EVERY_REPLY_MIN_GAP_MS:IMAGE_MIN_GAP_MS)) return false;
    imageState.running = true;
    imageState.lastClick = now;
    // HTMLElement.click() dispatches the button action but does not type, focus,
    // or submit the composer. No synthetic keyboard/mouse events are sent.
    try {
      button.click();
      DS.setQuickStatus?.("Requested a conversation image through SpicyChat's image button.");
      return true;
    } catch (error) {
      imageState.lastClick = 0;
      DS.runtimeLog?.("warn", "auto-image", "Native image button failed", error);
      return false;
    } finally {
      imageState.running = false;
    }
  }
  function scheduleNativeImage(root) {
    if (!DS.canStartForegroundWork() || imageState.pending || !imageState.enabled || !completedImageReply(root)) return;
    const ownership = DS.foregroundWorkToken();
    const route = imageState.route, id=root.id;
    imageState.candidate=null; // one attempt per qualifying reply; no backlog or retry.
    imageState.pending = setTimeout(() => {
      imageState.pending = null;
      if (!DS.foregroundWorkCurrent(ownership) || !imageChatAvailable() || (imageState.globalDefault!==globalImagesEnabled()&&!imageState.override) || route !== imageState.route || route!==imageRoute() || !imageState.enabled || document.hidden || imageState.seen!==id || !completedImageReply(root)) return;
      runNativeImage();
    }, 850);
  }
  function openImagePanel(anchorButton) {
    closeImagePanel();
    if (!imageState.ready) return;
    const panel = document.createElement("div"); panel.id = IMAGE_PANEL_ID;
    Object.assign(panel.style, { position: "fixed", zIndex: "2147483000", width: "min(310px,calc(100vw - 24px))",
      background: "#1c1d20", color: "#fff", border: "1px solid #51535b", borderRadius: "12px", padding: "12px",
      boxShadow: "0 8px 28px #0008", fontSize: "13px", display: "grid", gap: "9px" });
    const heading = document.createElement("strong"); heading.textContent = "Automatic conversation images";
    const label = document.createElement("label"); label.style.display = "flex"; label.style.gap = "8px";
    const checkbox = document.createElement("input"); checkbox.type = "checkbox"; checkbox.checked = imageState.enabled;
    label.append(checkbox, document.createTextNode("Generate images automatically in this chat"));
    const selectLabel = document.createElement("label"); selectLabel.textContent = "After new AI replies: ";
    const select = document.createElement("select");
    for (const n of [1, 3, 5, 10, 20]) { const opt = document.createElement("option"); opt.value = String(n); opt.textContent = String(n); select.append(opt); }
    select.value = String(imageState.every); selectLabel.append(select);
    const note = document.createElement("small");
    note.textContent = "Current chat override · 1 = every new AI reply; other intervals retain the two-minute cooldown. Only completed replies, native availability and normal limits. Busy/unavailable requests are skipped, never retried.";
    const actions = document.createElement("div"); actions.style.display = "flex"; actions.style.gap = "8px";
    const manual = document.createElement("button"); manual.type = "button"; manual.textContent = "Generate now";
    const close = document.createElement("button"); close.type = "button"; close.textContent = "Close";
    for (const btn of [manual, close]) Object.assign(btn.style, { border: "1px solid #666", color: "inherit", padding: "5px 9px", borderRadius: "6px", background: "#37383d" });
    const setOverride=()=>{imageState.override={enabled:checkbox.checked,every:Number(select.value)||5};effectiveImagePrefs();imageState.count=0;seedImages();updateImageButton();void saveImagePrefs();};
    checkbox.addEventListener("change",setOverride);
    select.addEventListener("change",setOverride);
    const inherit=document.createElement("button");inherit.type="button";inherit.textContent="Use global default";
    inherit.addEventListener("click",()=>{imageState.override=null;effectiveImagePrefs();imageState.count=0;seedImages();updateImageButton();checkbox.checked=imageState.enabled;select.value=String(imageState.every);void saveImagePrefs();});
    manual.addEventListener("click", () => { if (!runNativeImage({ manual: true })) DS.setQuickStatus?.("Image generation unavailable, busy, or cooling down."); });
    close.addEventListener("click", closeImagePanel);
    actions.style.flexWrap="wrap";actions.append(manual, inherit, close); panel.append(heading, label, selectLabel, note, actions);
    document.body.append(panel);
    const rect = anchorButton.getBoundingClientRect();
    const width = Math.min(310, window.innerWidth-24);
    panel.style.left = `${Math.max(12, Math.min(window.innerWidth-width-12, rect.left))}px`;
    panel.style.top = `${Math.max(12, Math.min(window.innerHeight-panel.offsetHeight-12, rect.top-panel.offsetHeight-8))}px`;
  }
  function ensureImageButton() {
    if (DS.state?.settings?.showAutoImageInlineButton !== true || DS.featureBuildProfile?.isInstalled?.("auto-images") === false) {
      document.querySelectorAll(`.${IMAGE_WRAPPER_CLASS}`).forEach(el => el.remove());
      return;
    }
    const native = nativeImageButton();
    if (!native) return;
    if (document.querySelector(`.${IMAGE_WRAPPER_CLASS}`)?.isConnected) return;
    const container = native.closest(".inline-flex.max-w-full") || native.parentElement;
    if (!container?.parentElement) return;
    const wrapper = document.createElement("div"); wrapper.className = IMAGE_WRAPPER_CLASS;
    const btn = document.createElement("button"); btn.type = "button";
    btn.setAttribute("aria-label", "Automatic image generation settings");
    Object.assign(btn.style, { minWidth: "38px", height: "32px", borderRadius: "9px", border: "1px solid #6668", background: "transparent", color: "inherit", fontSize: "11px", cursor: "pointer" });
    btn.addEventListener("click", event => { event.preventDefault(); event.stopPropagation(); openImagePanel(btn); });
    wrapper.append(btn); container.insertAdjacentElement("afterend", wrapper); updateImageButton();
  }
  DS.openAutoImageSettings = function openAutoImageSettings() {
    if (!imageChatAvailable() || !imageState.ready) return false;
    // Settings can be opened from Custom Pictures or an optional Mini Panel
    // shortcut without showing the extra inline IMG button.
    const anchor = document.querySelector(`.${IMAGE_WRAPPER_CLASS} button`) || nativeImageButton();
    if (!anchor) return false;
    openImagePanel(anchor);
    return true;
  };

  DS.customPictureKit?.registerTab("generation", "Image generation", "auto-images", "showAutoImageInlineButton", section => {
    const heading=document.createElement("h3"); heading.textContent="Native image generation";
    const note=document.createElement("p"); note.textContent="Automatic images use SpicyChat's native generator. Local picture overrides do not change the server reference.";
    section.append(heading,note);
    const button=document.createElement("button"); button.type="button"; button.textContent="Open image settings";
    button.addEventListener("click",() => { if (!DS.openAutoImageSettings?.()) DS.setQuickStatus?.("Image controls are not ready on this chat."); });
    section.append(button);
  });

  // One lifecycle listener; no hidden-tab backlog or automatic retry.
  document.addEventListener('visibilitychange',()=>{if(imageState.ready&&imageState.enabled){imageState.count=0;seedImages();}});
  DS.androidLifecycle?.subscribe?.((next,previous)=>{if(imageState.ready&&imageState.enabled&&(!DS.canStartForegroundWork()||!previous?.foreground||!previous?.appVisible)){imageState.count=0;seedImages();}});
  document.addEventListener('click',event=>{if(imageState.enabled&&event.target?.closest?.(NATIVE_IMAGE_BUTTON)){imageState.lastClick=Date.now();clearImageCandidate();}},true);
  DS.applyAutoImage = function applyAutoImage() {
    if (!imageChatAvailable()) {
      if (imageState.route) { imageState.route = ""; imageState.token++; clearImageCandidate(); }
      closeImagePanel(); document.querySelectorAll(`.${IMAGE_WRAPPER_CLASS}`).forEach(el => el.remove());
      return;
    }
    if (imageState.route !== imageRoute()) resetImageRoute();
    ensureImageButton();
    // Disabled state is intentionally idle: no message queries or recurring scans.
    if (!imageState.ready) return;
    if(imageState.globalDefault!==globalImagesEnabled()) {effectiveImagePrefs();imageState.count=0;seedImages();updateImageButton();}
    if (!imageState.enabled) return;
    if(document.hidden||!DS.canStartForegroundWork()){clearImageCandidate();seedImages();return;}
    const newest = lastAiImageMessage(true);
    if (!newest) return;
    if (!imageState.seen) { imageState.lastNode = newest; imageState.seen = newest.id; return; }
    if (newest.id === imageState.seen) {
      // A mounted reply can still be streaming. Wait for the native completion control.
      if(imageState.candidate===newest.id)scheduleNativeImage(newest);
      return;
    }
    const older = imageState.lastNode;
    // A full React rerender or loading earlier messages must not generate an image.
    const trulyAppended = older?.isConnected && !!(older.compareDocumentPosition(newest) & Node.DOCUMENT_POSITION_FOLLOWING);
    clearImageCandidate();imageState.seen = newest.id; imageState.lastNode = newest;
    if (!trulyAppended) return;
    imageState.count += 1;
    if (imageState.count >= imageState.every) { imageState.count = 0;imageState.candidate=newest.id;scheduleNativeImage(newest); }
  };

})();
}
