// Local report-link collector. No automatic reports, uploads or network calls.
if (!window.__DSQ_TAB_GATE__?.paused) (() => {
  "use strict";
  const DS = window.DragonScriptQoL;
  if (!DS) return;
  const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
  const BUTTON = ".ds-report-link-button";
  const REPORT_LISTING = /^\/(?:[a-z]{2}(?:-[a-z]{2})?(?:\/|$))?(?:(?:recommended-bots|discover|search-chatbot)\/?|creator(?:\/[^/]+)?\/?)?$/i;
  let saved = null;
  let readPromise = null;
  let listenerInstalled = false;
  let storageListenerInstalled = false;
  let collectorActive = false;
  let displayedRoute = "";
  let lastCards = null;
  let lastRevision = -1;
  let cardControls = new WeakMap();
  let lastFullAuditAt = 0;
  const LINK_KEY = "dsReportBotLinksV1";
  // Only the actual APK uses the local fallback. Browser extensions retain
  // the serialized background handler and its sender validation.
  const nativeAndroid = () => chrome.runtime?.id === "spicychat-qol-android" || !!(DS.androidLifecycle?.managed || window.__spicyChatQolAndroidApp || window.__spicyChatQolAndroidWebView);
  let localQueue = Promise.resolve();
  function normalizeReportLinks(value) {
    if (value === undefined) return [];
    if (!Array.isArray(value)) throw Error("Invalid collector storage; saved list unchanged");
    const links = new Set();
    for (const item of value) {
      let url;
      try { url = new URL(String(item).trim()); } catch { throw Error("Unrecognized saved report link; list unchanged"); }
      const match = /^\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?(?:chatbot|chat)\/([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})\/?$/i.exec(url.pathname);
      if (url.protocol !== "https:" || !/^(?:www\.)?spicychat\.ai$/i.test(url.hostname) || url.port || url.username || url.password || !match) throw Error("Unrecognized saved report link; list unchanged");
      links.add("https://spicychat.ai/chatbot/" + match[1].toLowerCase());
    }
    return [...links];
  }
  function androidMessage(message) {
    const operation = async () => {
      if (DS.canStartForegroundWork?.() === false || DS.isQolPausedForTab?.()) throw new Error("Open this tab in the foreground to collect links");
      const token = DS.foregroundWorkToken?.();
      const read = async () => normalizeReportLinks((await DS.storageGet([LINK_KEY], {strict:true}))[LINK_KEY]);
      const links = await read();
      if (DS.foregroundWorkCurrent?.(token) === false) throw new Error("Tab changed; reopen the collector");
      if (message.type === "DS_REPORT_LINK_GET") return {ok:true,links,count:links.length};
      if (message.type !== "DS_REPORT_LINK_ADD" || !UUID.test(message.id || "")) throw new Error("Invalid collector action");
      const link = `https://spicychat.ai/chatbot/${message.id.toLowerCase()}`;
      if (links.includes(link)) return {ok:true,added:false,link,count:links.length,links};
      if (links.length >= 20000) throw new Error("Collector full; copy and clear your links first");
      if (DS.foregroundWorkCurrent?.(token) === false || !await DS.storageSet({[LINK_KEY]:[...links,link]}, {immediate:true})) throw new Error("Collector storage write not confirmed");
      const actual = await read();
      const confirmed = new Set(actual);
      if (![...links, link].every(value => confirmed.has(value))) throw new Error("Collector write could not be verified");
      return {ok:true,added:true,link,count:actual.length,links:actual};
    };
    const task = localQueue.then(() => navigator.locks?.request ? navigator.locks.request("dsq-android-report-links-v1", operation) : (message.type === "DS_REPORT_LINK_GET" ? operation() : Promise.reject(Error("Collector write requires shared storage locking"))));
    localQueue = task.catch(() => {});
    return task;
  }

  function botIdFromLink(link) {
    if (!link?.href) return "";
    const id = String(DS.botIdFromHref?.(link.href) || "").toLowerCase();
    if (!UUID.test(id)) return "";
    try {
      const url = new URL(link.href, location.href);
      if (!/^(?:www\.)?spicychat\.ai$/i.test(url.hostname) || url.protocol !== "https:") return "";
      if (!/^\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?(?:chat|chatbot)\/[0-9a-f-]{36}\/?$/i.test(url.pathname)) return "";
    } catch { return ""; }
    return id;
  }
  function cardLink(card, preferred) {
    if (botIdFromLink(preferred)) return preferred;
    return card?.querySelector?.("a[aria-label^='chat-with-'][href*='/chat/'], a[href*='/chatbot/'], a[href*='/chat/']") || null;
  }
  function pictureHost(card, anchor) {
    const id = botIdFromLink(anchor);
    // Discovery uses an overlay link next to its separate image wrapper.
    const art = id && card.querySelector?.(`[data-testid="DiscoverChatbotCardView-${id}-Art"]`);
    if (art && art.querySelector('img')) return art;
    // Never overlay chat-message, navigation or generated QoL thumbnail images.
    const image = card?.querySelector?.("a[href*='/chat/'] img, a[href*='/chatbot/'] img") ||
      card?.querySelector?.("img[src*='cdn.nd-api.com'], img[src*='avatars']");
    if (!image) return null;
    const imageLink = image.closest?.("a[href]");
    // Buttons are siblings of the native image link, never nested inside it.
    const host = imageLink?.parentElement && card.contains(imageLink) ? imageLink.parentElement : image.parentElement;
    if (!host || host === card || !card.contains(host) || host.closest?.("nav, header, [role='navigation']")) return null;
    // A large unrelated container can position the icon over the description.
    // Require the host to be in the image part of this card.
    if (host.querySelector?.("textarea, [data-testid='ChatMessageItem']")) return null;
    return host;
  }
  function updateButton(button, id) {
    if (button.dataset.dsReportId !== id) button.dataset.dsReportId = id;
    const wasSaved = !!saved?.has(`https://spicychat.ai/chatbot/${id}`);
    if (button.classList.contains("ds-report-link-saved") !== wasSaved) button.classList.toggle("ds-report-link-saved", wasSaved);
    const text = wasSaved ? "✓" : "+";
    // Keep the in-flight indicator and avoid unnecessary child-list mutations.
    if (!button.disabled && button.textContent !== text) button.textContent = text;
    const label = wasSaved ? "Already in report link list" : "Add this bot to report link list";
    if (button.getAttribute("aria-label") !== label) button.setAttribute("aria-label", label);
    if (button.title !== label) button.title = label;
  }
  function send(message) {
    if (nativeAndroid()) return androidMessage(message);
    return new Promise((resolve, reject) => {
      let settled = false;
      let timeout = 0;
      const finish = (response, error) => {
        if (settled) return;
        settled = true;
        clearTimeout(timeout);
        if (error) reject(error instanceof Error ? error : new Error(String(error)));
        else resolve(response || null);
      };
      timeout = setTimeout(() => finish(null, new Error("Collector request timed out")), 10000);
      try {
        let pending;
        try { pending = chrome.runtime.sendMessage(message, response => finish(response, chrome.runtime?.lastError?.message || "")); }
        catch (_) { pending = chrome.runtime.sendMessage(message); }
        if (pending && typeof pending.then === "function") pending.then(finish, error => finish(null, error));
      } catch (error) { finish(null, error); }
    });
  }
  async function readOnce() {
    if (saved) return saved;
    if (!readPromise) {
      readPromise = send({ type: "DS_REPORT_LINK_GET" }).then(response => {
        if (!response?.ok || !Array.isArray(response.links)) throw new Error("Collector storage unavailable");
        saved = new Set(response.links);
        return saved;
      }).catch(() => null).finally(() => { readPromise = null; });
    }
    return readPromise;
  }
  function onClick(event) {
    const target = event.target;
    const button = target?.closest?.(BUTTON);
    if (!button || !document.contains(button)) return;
    // SPA navigation can change the route before the next normal render pass.
    if (!REPORT_LISTING.test(DS.normalizedRoutePath?.() || location.pathname)) { cleanup(); return; }
    event.preventDefault();
    event.stopPropagation();
    event.stopImmediatePropagation?.();
    if (!DS.state?.settings?.enabled || DS.canStartForegroundWork?.() === false || button.disabled) return;
    const card = button.closest("[data-ds-report-card='1']");
    const id = botIdFromLink(cardLink(card));
    if (!id || !card || !card.contains(button)) return;

    if(saved?.has("https://spicychat.ai/chatbot/"+id)){
      DS.setQuickStatus?.("Bot link already saved");
      return;
    }
    button.disabled = true;
    button.textContent = "…";
    send({ type: "DS_REPORT_LINK_ADD", id }).then(response => {
      if (!response?.ok) throw new Error(response?.error || "Could not save link");
      if (Array.isArray(response.links)) saved = new Set(response.links);
      else { saved ||= new Set(); saved.add(response.link); }
      for (const other of document.querySelectorAll(BUTTON)) {
        if (other.dataset.dsReportId === id) updateButton(other, id);
      }
      DS.setQuickStatus?.(response.added ? `Bot link saved (${response.count})` : "Bot link already saved");
    }).catch(error => {
      DS.setQuickStatus?.(`Report collector: ${error?.message || "storage failed"}`);
      button.textContent = "!";
    }).finally(() => { button.disabled = false; if (button.isConnected && id === botIdFromLink(cardLink(card))) updateButton(button, id); });
  }
  function onStorageChange(changes, area) {
    if (area !== "local" || !changes?.dsReportBotLinksV1 || !collectorActive) return;
    const next = changes.dsReportBotLinksV1.newValue;
    try { saved = new Set(normalizeReportLinks(next)); } catch { saved = null; }
    for (const button of document.querySelectorAll(BUTTON)) {
      const id = button.dataset.dsReportId || "";
      if (UUID.test(id)) updateButton(button, id);
    }
  }
  function cleanup() {
    if (!collectorActive) return;
    collectorActive = false;
    if (listenerInstalled) { document.removeEventListener("click", onClick, true); listenerInstalled = false; }
    if (storageListenerInstalled) { chrome.storage?.onChanged?.removeListener?.(onStorageChange); storageListenerInstalled = false; }
    saved = null;
    document.querySelectorAll(BUTTON).forEach(button => button.remove());
    document.querySelectorAll("[data-ds-report-card='1']").forEach(card => delete card.dataset.dsReportCard);
    document.querySelectorAll(".ds-report-link-image-host").forEach(host => host.classList.remove("ds-report-link-image-host"));
    displayedRoute = "";
    lastCards = null;
    lastRevision = -1;
    cardControls = new WeakMap();
    lastFullAuditAt = 0;
  }
  DS.androidLifecycle?.subscribe((next, previous) => {
    if (!nativeAndroid() || DS.canStartForegroundWork?.() === false || !collectorActive) return;
    // Options and retained WebViews share storage; refresh after returning.
    if (!previous || !previous.foreground || !previous.appVisible || previous.handoff) {
      saved = null; lastRevision = -1;
    }
  });
  DS.removeReportLinkCollector = cleanup;
  DS.applyReportLinkCollector = function applyReportLinkCollector() {
    if (DS.canStartForegroundWork?.() === false) return;
    if (!REPORT_LISTING.test(DS.normalizedRoutePath?.() || location.pathname) || !DS.state?.settings?.enabled || DS.state.settings.enableReportLinkCollector !== true || DS.isQolPausedForTab?.()) { cleanup(); return; }
    const cards = DS.collectCards?.() || [];
    const route = location.href;
    const revision = Number(DS.state?.domRevision || 0);
    // The collector follows the existing changed-card pipeline. Identical
    // collections do not rescan picture subtrees on every scheduled pass.
    const fullAudit = route !== displayedRoute || Date.now() - lastFullAuditAt >= 12000;
    if (!fullAudit && route === displayedRoute && cards === lastCards && revision === lastRevision) return;
    if (route !== displayedRoute) cardControls = new WeakMap();
    if (fullAudit) lastFullAuditAt = Date.now();
    displayedRoute = route;
    lastCards = cards;
    lastRevision = revision;
    collectorActive = true;
    if (!listenerInstalled) { document.addEventListener("click", onClick, true); listenerInstalled = true; }
    if (!storageListenerInstalled && chrome.storage?.onChanged?.addListener) {
      chrome.storage.onChanged.addListener(onStorageChange);
      storageListenerInstalled = true;
    }
    if (!saved) readOnce().then(links => {
      if (!links) return;
      for (const button of document.querySelectorAll(BUTTON)) {
        if (UUID.test(button.dataset.dsReportId || "")) updateButton(button, button.dataset.dsReportId);
      }
    });
    let reused = 0, inspected = 0;
    for (const {card, anchor} of cards) {
      const prior = card && cardControls.get(card);
      if (!fullAudit && prior && !DS.state.listingDirtyCards?.has(card) && card.isConnected && anchor === prior.anchor && anchor?.isConnected &&
          anchor.href === prior.href && card.contains(prior.host) && prior.host.contains(prior.image) &&
          (!prior.imageLink || (prior.host.contains(prior.imageLink) && prior.imageLink.href === prior.imageHref)) &&
          prior.button.parentElement === prior.host && prior.button.dataset.dsReportId === prior.id &&
          prior.host.classList.contains("ds-report-link-image-host") && card.dataset.dsReportCard === "1") {
        reused++;
        continue;
      }
      inspected++;
      // collectCards already excludes chat-message and navigation links.
      // Accept the differing native image wrappers on Home, Recommendations and public creator listings.
      if (!card?.isConnected || card.closest?.("nav, [role='navigation'], [data-testid='ChatMessageItem']")) continue;
      const link = cardLink(card, anchor);
      const id = botIdFromLink(link);
      if (!id) continue;
      const host = pictureHost(card, link);
      if (!host) continue;
      const imageLink = host.querySelector?.("a[href*='/chat/'], a[href*='/chatbot/']");
      if (imageLink && botIdFromLink(imageLink) && botIdFromLink(imageLink) !== id) continue;
      if (card.dataset.dsReportCard !== "1") card.dataset.dsReportCard = "1";
      // A recycled card may have moved its image. Remove old detached-from-
      // picture controls rather than keeping an icon over another bot.
      for (const old of card.querySelectorAll?.(BUTTON) || []) if (old.parentElement !== host) old.remove();
      let button = host.querySelector(":scope > .ds-report-link-button");
      if (!button) {
        button = document.createElement("button");
        button.type = "button";
        button.className = "ds-report-link-button";
        DS.markQolOwned?.(button, "report-collector");
        host.classList.add("ds-report-link-image-host");
        host.appendChild(button);
      }
      updateButton(button, id);
      const image = host.querySelector('img');
      if (image && anchor && link === anchor) cardControls.set(card,{anchor,href:anchor.href,host,image,button,id,imageLink,imageHref:imageLink?.href});
      else cardControls.delete(card);
    }
    const perf = DS.state.runtimePerformance ||= {};
    perf.reportLinkCardReuses = Number(perf.reportLinkCardReuses || 0) + reused;
    perf.reportLinkCardInspections = Number(perf.reportLinkCardInspections || 0) + inspected;
  };
  // A single listener stays installed while QoL is active, without retaining
  // card references. Page teardown releases every DOM card automatically.
})();
