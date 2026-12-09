if (!window.__DSQ_TAB_GATE__?.paused) {
(() => {
  "use strict";

  const DS = window.DragonScriptQoL;
  if (!DS) return;

  const ACTIONS_CLASS = "ds-card-workflow-actions";
  const TOOLBAR_ID = "ds-card-workflow-toolbar";
  const RECENT_MODAL_ID = "ds-recently-seen-modal";
  const COMPARE_MODAL_ID = "ds-bot-compare-modal";
  const selectedCompare = new Map();
  const positivelyRatedThisTab = new Set();
  let lastTrackedRoute = "";
  const actionRenderState = new WeakMap();
  const toolbarRenderState = new WeakMap();
  const PREVIEW_MODAL_ID = "ds-quick-bot-preview";
  const actionSettings = ["enablePrivateReviews", "showQuickBotPreview", "showCopyBotInfoButtons", "enableBotComparison", "showQuickNotInterestedButtons",
    "showQuickLessLikeButtons", "showQuickMoreLikeButtons", "showQuickDislikeButtons", "showQuickUnblockButtons"];
  function childrenIntact(host, previous) {
    return !!previous && host.children.length === previous.length && previous.every((node, i) => host.children[i] === node);
  }
  function countWork(key) {
    const perf = DS.state.runtimePerformance || (DS.state.runtimePerformance = {});
    perf[key] = Number(perf[key] || 0) + 1;
  }

  const clean = value => String(value || "").replace(/\s+/g, " ").trim();
  const displayText = value => {
    const raw = clean(value);
    return typeof DS.normalizeTextForDisplay === "function" ? DS.normalizeTextForDisplay(raw) : raw;
  };

  function normalizeRecentStore(value) {
    const source = value && typeof value === "object" ? value : {};
    const items = Array.isArray(source.entries) ? source.entries : [];
    const out = [];
    const seen = new Set();

    for (const raw of items) {
      if (!raw || typeof raw !== "object") continue;
      const id = clean(raw.id);
      if (!id || seen.has(id)) continue;
      seen.add(id);
      out.push({
        id,
        name: clean(raw.name || id).slice(0, 140),
        creator: clean(raw.creator).slice(0, 140),
        image: clean(raw.image),
        chatUrl: clean(raw.chatUrl || `${location.origin}/chat/${id}`),
        profileUrl: clean(raw.profileUrl || `${location.origin}/chatbot/${id}`),
        lastSeenAt: Number(raw.lastSeenAt) || 0,
        seenCount: Math.max(1, Number(raw.seenCount) || 1)
      });
    }

    out.sort((a, b) => b.lastSeenAt - a.lastSeenAt);
    return { entries: out };
  }

  function recentStore() {
    DS.state.recentlySeenBots = normalizeRecentStore(DS.state.recentlySeenBots);
    return DS.state.recentlySeenBots;
  }

  async function saveRecentStore(next = recentStore()) {
    DS.state.recentlySeenBots = normalizeRecentStore(next);
    const limit = Math.max(10, Math.min(250, Number(DS.state.settings?.recentlySeenLimit || 100)));
    DS.state.recentlySeenBots.entries = DS.state.recentlySeenBots.entries.slice(0, limit);
    if (typeof DS.saveRecentlySeenBots === "function") {
      await DS.saveRecentlySeenBots(DS.state.recentlySeenBots);
    } else {
      await DS.storageSet?.({ [DS.RECENTLY_SEEN_BOTS_KEY || "recentlySeenBots"]: DS.state.recentlySeenBots });
    }
  }

  function botIdFromHref(href) {
    if (!href) return "";
    const chatId = DS.chatIdFromHref?.(href);
    if (chatId) return chatId;
    try {
      return new URL(href, location.origin).pathname.match(/^\/chatbot\/([^/?#]+)/i)?.[1] || "";
    } catch {
      return "";
    }
  }

  function creatorFrom(card) {
    const anchor = card?.querySelector?.("a[href*='/creator/']");
    if (!anchor) return "";
    const text = clean(anchor.textContent);
    if (text) return text.startsWith("@") ? text : `@${text}`;
    try {
      const handle = new URL(anchor.href, location.origin).pathname.match(/^\/creator\/([^/?#]+)/i)?.[1] || "";
      return handle ? `@${decodeURIComponent(handle)}` : "";
    } catch {
      return "";
    }
  }

  function visibleCardSummary(card) {
    if (!card) return "";
    const clone = card.cloneNode(true);
    clone.querySelectorAll(
      `.${ACTIONS_CLASS}, .ds-bot-organizer-button, .ds-bot-local-meta, .ds-card-token-info, .sc-ext-overlay, .ds-sct-quick-access, .ds-sct-resource-review, button, svg, img`
    ).forEach(el => el.remove());
    return clean(clone.textContent).slice(0, 900);
  }

  function snapshotFrom(card, anchor) {
    const id = botIdFromHref(anchor?.href || "");
    if (!id) return null;
    const base = DS.makeBotMeta?.({ id, card, anchor }) || {};
    const org = DS.state.botOrganization?.meta?.[id] || {};
    return {
      id,
      name: clean(base.name || DS.getCardTitle?.(card) || id),
      creator: clean(base.creator || creatorFrom(card)),
      image: clean(base.image || DS.getCardImageUrl?.(card) || ""),
      chatUrl: clean(base.chatUrl || anchor?.href || `${location.origin}/chat/${id}`),
      profileUrl: clean(base.profileUrl || `${location.origin}/chatbot/${id}`),
      summary: visibleCardSummary(card),
      tokenInfo: clean(card?.querySelector?.(".ds-card-token-info")?.textContent || ""),
      note: clean(org.note || ""),
      tags: Array.isArray(org.tags) ? org.tags.map(clean).filter(Boolean) : [],
      collections: Array.isArray(org.collections) ? org.collections.map(clean).filter(Boolean) : [],
      status: clean(org.status || ""),
      favorite: !!DS.state.favoriteBotIdSet?.has(id),
      later: !!DS.state.laterBotIdSet?.has(id),
      opened: !!DS.state.openedChats?.has(id),
      blocked: !!DS.state.blockedBotIdSet?.has(id),
      notInterested: !!DS.state.notInterestedBotIdSet?.has(id)
    };
  }

  function snapshotFromCurrentPage() {
    let id = "";
    const chat = location.pathname.match(/^\/chat\/([^/?#]+)/i);
    const profile = location.pathname.match(/^\/chatbot\/([^/?#]+)/i);
    id = chat?.[1] || profile?.[1] || "";
    if (!id) return null;

    const name = clean(DS.getCurrentBotName?.() || document.querySelector("h1")?.textContent || id);
    const creatorLink = document.querySelector("a[aria-label='creator-profile'], a[href*='/creator/']");
    const creator = clean(creatorLink?.textContent || "");
    const img = document.querySelector("a[aria-label='chatbot-profile'] img, img[alt][class*='object-cover']");
    const org = DS.state.botOrganization?.meta?.[id] || {};
    return {
      id,
      name,
      creator,
      image: img?.currentSrc || img?.src || "",
      chatUrl: `${location.origin}/chat/${id}`,
      profileUrl: `${location.origin}/chatbot/${id}`,
      summary: "",
      tokenInfo: "",
      note: clean(org.note || ""),
      tags: Array.isArray(org.tags) ? org.tags.map(clean).filter(Boolean) : [],
      collections: Array.isArray(org.collections) ? org.collections.map(clean).filter(Boolean) : [],
      status: clean(org.status || ""),
      favorite: !!DS.state.favoriteBotIdSet?.has(id),
      later: !!DS.state.laterBotIdSet?.has(id),
      opened: !!DS.state.openedChats?.has(id),
      blocked: !!DS.state.blockedBotIdSet?.has(id),
      notInterested: !!DS.state.notInterestedBotIdSet?.has(id)
    };
  }

  async function recordSeen(snapshot) {
    const settings = DS.state.settings || {};
    if (!settings.enabled || !settings.trackRecentlySeenBots || !snapshot?.id) return;

    const store = recentStore();
    const existing = store.entries.find(item => item.id === snapshot.id);
    const now = Date.now();
    const entry = {
      id: snapshot.id,
      name: clean(snapshot.name || existing?.name || snapshot.id),
      creator: clean(snapshot.creator || existing?.creator || ""),
      image: clean(snapshot.image || existing?.image || ""),
      chatUrl: clean(snapshot.chatUrl || existing?.chatUrl || `${location.origin}/chat/${snapshot.id}`),
      profileUrl: clean(snapshot.profileUrl || existing?.profileUrl || `${location.origin}/chatbot/${snapshot.id}`),
      lastSeenAt: now,
      seenCount: existing && now - Number(existing.lastSeenAt || 0) < 10000
        ? Math.max(1, Number(existing.seenCount || 1))
        : Math.max(1, Number(existing?.seenCount || 0) + 1)
    };
    store.entries = [entry, ...store.entries.filter(item => item.id !== snapshot.id)];
    await saveRecentStore(store);
  }

  async function copyText(text) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {}
    try {
      const box = document.createElement("textarea");
      box.value = text;
      box.style.position = "fixed";
      box.style.left = "-9999px";
      document.body.appendChild(box);
      box.select();
      const ok = document.execCommand("copy");
      box.remove();
      return !!ok;
    } catch {
      return false;
    }
  }

  function copyPayload(snapshot) {
    const lines = [
      snapshot.name || snapshot.id,
      snapshot.creator ? `Creator: ${snapshot.creator}` : "",
      snapshot.chatUrl ? `Chat: ${snapshot.chatUrl}` : "",
      snapshot.profileUrl ? `Profile: ${snapshot.profileUrl}` : "",
      snapshot.collections?.length ? `QoL folders: ${snapshot.collections.join(", ")}` : "",
      snapshot.tags?.length ? `Personal tags: ${snapshot.tags.join(", ")}` : "",
      snapshot.note ? `Private note: ${snapshot.note}` : "",
      snapshot.tokenInfo ? `Token info: ${snapshot.tokenInfo}` : "",
      snapshot.summary ? `Visible card info: ${snapshot.summary}` : ""
    ].filter(Boolean);
    return lines.join("\n");
  }

  async function copyBotInfo(snapshot) {
    const ok = await copyText(copyPayload(snapshot));
    DS.setQuickStatus?.(ok ? `Copied bot info: ${snapshot.name || snapshot.id}` : "Could not copy bot info.");
  }

  async function quickUnblock(snapshot) {
    if (!snapshot?.id || !DS.state.blockedBotIdSet?.has(snapshot.id)) return;
    const before = JSON.parse(JSON.stringify(DS.state.blockedBots || { ids: [], names: [], meta: {} }));
    const store = DS.state.blockedBots || { ids: [], names: [], meta: {} };
    await DS.rememberAutoBlockWordException?.(snapshot.id);
    DS.forgetPendingBotBlock?.(snapshot.id);
    store.ids = (store.ids || []).filter(id => id !== snapshot.id);
    if (store.meta) delete store.meta[snapshot.id];

    const settings = DS.state.settings || {};
    if (Array.isArray(settings.blockedBotIds) && settings.blockedBotIds.includes(snapshot.id)) {
      settings.blockedBotIds = settings.blockedBotIds.filter(id => id !== snapshot.id);
      await DS.storageSet?.({ settings });
    }

    await DS.saveBlockedBots?.();
    await DS.recordLocalChange?.(
      `Unblocked bot: ${snapshot.name || snapshot.id}`,
      { [DS.BLOCKED_BOTS_KEY]: before },
      { [DS.BLOCKED_BOTS_KEY]: JSON.parse(JSON.stringify(DS.state.blockedBots || store)) }
    );
    DS.scheduleRun?.({ priority: "both", immediate: true, source: "quick-unblock" });
  }

  function makeActionButton(label, title, onClick, extraClass = "") {
    const button = document.createElement("button");
    button.type = "button";
    button.className = `ds-card-workflow-action${extraClass ? ` ${extraClass}` : ""}`;
    button.textContent = label;
    button.title = title;
    button.setAttribute("aria-label", title);
    button.addEventListener("click", event => {
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation();
      onClick?.(event);
    });
    return button;
  }

  async function directLessLikeCard(card, snapshot) {
    if (!snapshot?.id) return false;
    const diagToken = DS.diagOperationStart?.("card-workflow", "direct-less-like-this", { botId: snapshot.id });
    const finishDiag = (outcome, errors = 0) => DS.diagOperationEnd?.(diagToken, {
      outcome,
      counts: { scanned: 1, changed: outcome === "ok" ? 1 : 0, skipped: outcome === "ok" ? 0 : 1, errors },
      extra: { botId: snapshot.id, trigger: "qol", executor: "direct-recombee-api" }
    });
    DS.setQuickStatus?.(`Updating recommendations for ${snapshot.name || snapshot.id}…`, true);
    let response = null;
    try {
      response = await chrome.runtime.sendMessage({
        type: "DS_QUICK_LESS_LIKE_BOT",
        botId: snapshot.id,
        botName: snapshot.name || ""
      });
    } catch (error) {
      DS.setQuickStatus?.(`Less Like This failed: ${clean(error?.message || error)}`);
      finishDiag("worker-error", 1);
      return false;
    }
    const status = clean(response?.rememberedStatus || response?.status || "failed");
    if (response?.ok) {
      DS.setQuickStatus?.(response.crossHandledBy === "native-dislike"
        ? `Native Dislike already confirmed for ${snapshot.name || snapshot.id}; no extra rating sent.`
        : response.status === "already-handled"
          ? `Recommendations were already updated for ${snapshot.name || snapshot.id}.`
          : `Updated SpicyChat recommendations for ${snapshot.name || snapshot.id}.`);
      finishDiag(response.status === "already-handled" ? "already-handled" : "ok", 0);
      const selector = "a[href*='/chat/'], a[href*='/chatbot/']";
      const currentAnchor = card?.matches?.(selector) ? card : card?.querySelector?.(selector);
      if (card?.isConnected && botIdFromHref(currentAnchor?.href || "") === snapshot.id) {
        card.style.display = "none";
        card.dataset.dsLessLiked = "1";
      }
      return true;
    }
    DS.setQuickStatus?.(status === "spicychat-tab-required"
      ? "Open a SpicyChat tab first, then try Stop recommending again."
      : `Less Like This failed for ${snapshot.name || snapshot.id}: ${status}.`);
    finishDiag(status || "failed", 1);
    return false;
  }

  async function directMoreLikeCard(button, snapshot) {
    if (!snapshot?.id || button.disabled) return false;
    button.disabled = true;
    const diag = DS.diagOperationStart?.("card-workflow", "direct-more-like-this", { botId: snapshot.id });
    DS.setQuickStatus?.(`Sending positive recommendation feedback for ${snapshot.name || snapshot.id}…`, true);
    try {
      const result = await chrome.runtime.sendMessage({
        type: "DS_QUICK_MORE_LIKE_BOT", botId: snapshot.id, botName: snapshot.name || ""
      });
      const status = clean(result?.status || "unknown");
      if (result?.ok && ["more-liked", "already-handled"].includes(status)) {
        positivelyRatedThisTab.add(snapshot.id);
        button.title = `Positive recommendation preference recorded for ${snapshot.name || snapshot.id}`;
        button.textContent = "✓";
        DS.setQuickStatus?.(status === "already-handled"
          ? `More Like This was already confirmed for ${snapshot.name || snapshot.id}.`
          : `Positive recommendation feedback accepted for ${snapshot.name || snapshot.id}. This doesn't guarantee similar recommendations.`);
        DS.diagOperationEnd?.(diag, { outcome: "ok", counts: { scanned: 1, changed: 1, skipped: 0, errors: 0 }, extra: { botId: snapshot.id, httpStatus: Number(result?.httpStatus || 0) } });
        return true;
      }
      DS.setQuickStatus?.(`More Like This was not confirmed for ${snapshot.name || snapshot.id}: ${status}.`);
      DS.diagOperationEnd?.(diag, { outcome: status, counts: { scanned: 1, changed: 0, skipped: 1, errors: 1 } });
      return false;
    } catch(error) {
      DS.setQuickStatus?.(`More Like This could not be verified: ${clean(error?.message || error)}`);
      DS.diagOperationEnd?.(diag, { outcome: "unknown", counts: { scanned: 1, changed: 0, skipped: 1, errors: 1 } });
      return false;
    } finally { button.disabled = false; }
  }

  async function quickDislikeCard(snapshot) {
    if (!snapshot?.id) return false;
    const diagToken = DS.diagOperationStart?.("card-workflow", "quick-dislike", { botId: snapshot.id });
    const finishDiag = (outcome, errors = 0) => DS.diagOperationEnd?.(diagToken, {
      outcome,
      counts: { scanned: 1, changed: outcome === "ok" ? 1 : 0, skipped: outcome === "ok" ? 0 : 1, errors },
      extra: { botId: snapshot.id, trigger: "qol", executor: "qol-quick-dislike-worker" }
    });
    DS.setQuickStatus?.(`Disliking ${snapshot.name || snapshot.id}…`, true);
    let response = null;
    try {
      response = await chrome.runtime.sendMessage({
        type: "DS_QUICK_DISLIKE_BOT",
        botId: snapshot.id,
        botName: snapshot.name || "",
        chatUrl: snapshot.chatUrl || `${location.origin}/chat/${snapshot.id}`
      });
    } catch (error) {
      DS.setQuickStatus?.(`Dislike failed: ${clean(error?.message || error)}`);
      finishDiag("worker-error", 1);
      return false;
    }
    const status = clean(response?.rememberedStatus || response?.status || "failed");
    if (response?.ok) {
      DS.setQuickStatus?.(status === "already-handled" ? `Verified native Dislike was already handled for ${snapshot.name || snapshot.id}.` : `Native Dislike verified for ${snapshot.name || snapshot.id}.`);
      finishDiag("ok", 0);
      return true;
    }
    if (response?.skipped === true && status === "rating-unavailable" && response?.requestSent === false) {
      DS.setQuickStatus?.(`Rating unavailable for ${snapshot.name || snapshot.id}. No rating sent.`);
      finishDiag(status, 0);
      return false;
    }
    DS.setQuickStatus?.(`Dislike not confirmed for ${snapshot.name || snapshot.id}: ${status}. Open its chat and rate manually if needed.`);
    finishDiag(status || "failed", 1);
    return false;
  }

  function clearCardActions(card) {
    card?.querySelector?.(`.${ACTIONS_CLASS}`)?.remove();
    card?.classList?.remove("ds-card-density-target");
    card?.querySelector?.(".ds-card-density-image")?.classList?.remove("ds-card-density-image");
  }

  function ensureCardActions(card, anchor) {
    const settings = DS.state.settings || {};
    let host = card.querySelector(`.${ACTIONS_CLASS}`);
    const id = botIdFromHref(anchor?.href || "");
    const blocked = !!DS.state.blockedBotIdSet?.has(id);
    const notInterested = !!DS.state.notInterestedBotIdSet?.has(id);
    const reviewAllowed = DS.isPrivateReviewBotCard?.(card,anchor,id)===true;
    const previewAllowed = !DS.isChatListPage?.() && (!DS.isMyCreationsPage?.() || !!card.querySelector('button[aria-label="Public" i]'));
    const needsAny = id && (actionSettings.slice(0, -1).some(key => settings[key] && (key !== "showQuickBotPreview" || previewAllowed) && (key !== "enablePrivateReviews" || reviewAllowed)) ||
      (settings.showQuickUnblockButtons && blocked && settings.hiddenCardMode === "dim"));
    if (!needsAny) {
      host?.remove();
      return;
    }

    // Only identity and button state are needed for presentation. Full metadata,
    // including the cloned native card summary, is collected on explicit use.
    const base = DS.makeBotMeta?.({ id, card, anchor }) || {};
    const name = clean(base.name || DS.getCardTitle?.(card) || id);
    const key = JSON.stringify([id, name, anchor.href, ...actionSettings.map(k => !!settings[k]),
      settings.hiddenCardMode, blocked, notInterested, previewAllowed, reviewAllowed, selectedCompare.has(id), positivelyRatedThisTab.has(id)]);
    const route = location.href;
    const previous = host && actionRenderState.get(host);
    if (previous?.key === key && previous.anchor === anchor && previous.route === route && childrenIntact(host, previous.children)) {
      countWork("cardWorkflowStableActionSkips");
      return;
    }
    if (!host) {
      if (getComputedStyle(card).position === "static") card.style.position = "relative";
      host = document.createElement("div");
      host.className = ACTIONS_CLASS;
      card.appendChild(host);
    }
    host.textContent = "";
    const originalHref = anchor.href;
    const makeCurrentAction = (label, title, setting, callback, extraClass = "") =>
      makeActionButton(label, title, event => {
        if (!DS.state.settings?.enabled || !DS.state.settings?.[setting] || location.href !== route ||
            !event.currentTarget?.isConnected || !host.contains(event.currentTarget) ||
            !host.isConnected || !card.contains(host) || !anchor.isConnected || !card.contains(anchor) ||
            anchor.href !== originalHref || botIdFromHref(anchor.href) !== id) return;
        const snapshot = snapshotFrom(card, anchor);
        if (snapshot?.id === id) callback(snapshot, event);
      }, extraClass);
    if (settings.enablePrivateReviews && reviewAllowed) {
      host.appendChild(makeCurrentAction("☆", `Private review: ${name}`, "enablePrivateReviews", snapshot => DS.openPrivateReview?.({kind:"chatbot", id:snapshot.id, name:snapshot.name, creator:snapshot.creator,tags:DS.getPrivateReviewPublicTags?.(card)||[],publicScore:DS.getBotRatingScore?.(id)}, () => card.isConnected && anchor.isConnected && card.contains(anchor) && anchor.href===originalHref && botIdFromHref(anchor.href)===id)));
    }
    if (settings.showQuickBotPreview && previewAllowed) {
      host.appendChild(makeCurrentAction("◉", `Quick Preview: ${name}`, "showQuickBotPreview", snapshot => openQuickBotPreview(snapshot, card, anchor)));
    }
    if (settings.showCopyBotInfoButtons) {
      host.appendChild(makeCurrentAction("⧉", `Copy bot info: ${name}`, "showCopyBotInfoButtons", snapshot => copyBotInfo(snapshot)));
    }

    if (settings.enableBotComparison) {
      const selected = selectedCompare.has(id);
      const button = makeCurrentAction("⇄", selected ? `Remove ${name} from comparison` : `Compare ${name}`, "enableBotComparison", snapshot => {
        if (selectedCompare.has(id)) selectedCompare.delete(id);
        else {
          if (selectedCompare.size >= 2) selectedCompare.delete(selectedCompare.keys().next().value);
          selectedCompare.set(id, snapshot);
        }
        refreshAllCardActions();
        updateToolbar();
        if (selectedCompare.size === 2) openComparisonModal();
      }, selected ? "ds-card-compare-selected" : "");
      host.appendChild(button);
    }

    if (settings.showQuickNotInterestedButtons && !notInterested) {
      host.appendChild(makeCurrentAction("⊘", `Not Interested: ${name}`, "showQuickNotInterestedButtons", async snapshot => {
        if (snapshot.notInterested) return;
        const before = JSON.parse(JSON.stringify(DS.state.notInterestedBots || { ids: [], meta: {} }));
        await DS.markBotNotInterestedFromCard?.(card, anchor);
        await DS.recordLocalChange?.(
          `Marked Not Interested: ${name || id}`,
          { [DS.NOT_INTERESTED_KEY]: before },
          { [DS.NOT_INTERESTED_KEY]: JSON.parse(JSON.stringify(DS.state.notInterestedBots || {})) }
        );
      }));
    }

    if (settings.showQuickLessLikeButtons) {
      host.appendChild(makeCurrentAction("↓", `Stop recommending me this: ${name}`, "showQuickLessLikeButtons", snapshot => {
        directLessLikeCard(card, snapshot).catch(() => DS.setQuickStatus?.("Could not update SpicyChat recommendations."));
      }));
    }

    if (settings.showQuickMoreLikeButtons) {
      const button = makeCurrentAction(positivelyRatedThisTab.has(id) ? "✓" : "↑", `More Like This: ${name} (positive recommendation preference; no public rating)`, "showQuickMoreLikeButtons", snapshot => {
        directMoreLikeCard(button, snapshot).catch(() => DS.setQuickStatus?.("Could not verify More Like This."));
      });
      host.appendChild(button);
    }

    if (settings.showQuickDislikeButtons) {
      host.appendChild(makeCurrentAction("👎", `Dislike: ${name}`, "showQuickDislikeButtons", snapshot => {
        quickDislikeCard(snapshot).catch(() => DS.setQuickStatus?.("Could not run Dislike."));
      }));
    }

    if (settings.showQuickUnblockButtons && blocked && DS.state.settings?.hiddenCardMode === "dim") {
      host.appendChild(makeCurrentAction("↩", `Unblock ${name}`, "showQuickUnblockButtons", snapshot => {
        if (DS.state.settings?.hiddenCardMode === "dim") quickUnblock(snapshot);
      }));
    }
    actionRenderState.set(host, { key, route, anchor, children: [...host.children] });
    countWork("cardWorkflowActionRenders");
  }

  function refreshAllCardActions(cards = DS.collectCards?.() || []) {
    for (const { card, anchor } of cards) ensureCardActions(card, anchor);
  }

  function applyDensity(cards = DS.collectCards?.() || []) {
    const mode = ["normal", "compact", "dense"].includes(DS.state.settings?.cardDensityMode)
      ? DS.state.settings.cardDensityMode
      : "normal";
    if (document.documentElement.dataset.dsCardDensity !== mode) document.documentElement.dataset.dsCardDensity = mode;
    for (const { card } of cards) {
      if (!card.classList.contains("ds-card-density-target")) card.classList.add("ds-card-density-target");
      if (mode === "normal") continue;
      const image = card.querySelector("img");
      if (image && !image.classList.contains("ds-card-density-image")) image.classList.add("ds-card-density-image");
    }
  }

  function closeModal(id) {
    document.getElementById(id)?.remove();
  }

  function modalShell(id, title, subtitle = "") {
    closeModal(id);
    const overlay = document.createElement("div");
    overlay.id = id;
    overlay.className = "ds-card-workflow-modal-overlay";

    const backdrop = document.createElement("button");
    backdrop.type = "button";
    backdrop.className = "ds-card-workflow-modal-backdrop";
    backdrop.setAttribute("aria-label", "Close");
    backdrop.addEventListener("click", () => closeModal(id));

    const dialog = document.createElement("div");
    dialog.className = "ds-card-workflow-modal";
    dialog.setAttribute("role", "dialog");
    dialog.setAttribute("aria-modal", "true");

    const head = document.createElement("div");
    head.className = "ds-card-workflow-modal-head";
    const text = document.createElement("div");
    const h2 = document.createElement("h2");
    h2.textContent = title;
    text.appendChild(h2);
    if (subtitle) {
      const p = document.createElement("p");
      p.textContent = subtitle;
      text.appendChild(p);
    }
    const close = document.createElement("button");
    close.type = "button";
    close.textContent = "×";
    close.setAttribute("aria-label", "Close");
    close.addEventListener("click", () => closeModal(id));
    head.append(text, close);
    dialog.appendChild(head);
    overlay.append(backdrop, dialog);
    document.body.appendChild(overlay);
    return { overlay, dialog };
  }

  // One explicit preview, with no persistent content cache or prefetch.
  // Re-check card identity and the originating route before any action.
  let previewSession = null;
  function closeQuickBotPreview() {
    previewSession?.close?.();
    closeModal(PREVIEW_MODAL_ID);
  }
  async function openQuickBotPreview(snapshot, card, anchor) {
    closeQuickBotPreview();
    const route = location.href, id = snapshot.id, originalHref = anchor.href;
    if (!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id) || DS.isChatListPage?.() ||
      (DS.isMyCreationsPage?.() && !card.querySelector('button[aria-label="Public" i]'))) return;
    const owner = DS.foregroundWorkToken?.();
    const session = { close: null };
    const { overlay, dialog } = modalShell(PREVIEW_MODAL_ID, snapshot.name || "Quick Bot Preview", "Public details · No conversation started");
    previewSession = session;
    overlay.dataset.dsOwned = "1";
    const current = () => previewSession === session && overlay.isConnected && location.href === route &&
      DS.state.settings?.enabled && DS.state.settings?.showQuickBotPreview && !window.__DSQ_TAB_GATE__?.paused &&
      DS.foregroundWorkCurrent?.(owner) !== false && DS.canStartForegroundWork?.() !== false &&
      card.isConnected && anchor.isConnected && card.contains(anchor) && anchor.href === originalHref && botIdFromHref(anchor.href) === id &&
      (!DS.isMyCreationsPage?.() || !!card.querySelector('button[aria-label="Public" i]'));
    const close = () => {
      document.removeEventListener("keydown", escape);
      if (previewSession === session) previewSession = null;
      overlay.remove();
    };
    const escape = event => { if (event.key === "Escape") { event.preventDefault(); close(); } };
    session.close = close; session.current = current;
    overlay.querySelectorAll(".ds-card-workflow-modal-backdrop,.ds-card-workflow-modal-head > button").forEach(button => button.addEventListener("click", close, {once:true}));
    document.addEventListener("keydown", escape);
    const content = document.createElement("div");
    const status = document.createElement("p");
    status.setAttribute("role", "status");
    const actions = document.createElement("div");
    actions.className = "ds-card-workflow-modal-actions";
    const profile = document.createElement("a");
    profile.textContent = "Open profile";
    profile.href = `${location.origin}/chatbot/${id}`;
    const chat = document.createElement("a");
    chat.textContent = "Open chat";
    chat.href = `${location.origin}/chat/${id}`;
    const guardLink = event => { if (!current()) { event.preventDefault(); close(); } };
    profile.addEventListener("click", guardLink); chat.addEventListener("click", guardLink);
    actions.append(profile, chat);
    let publicLines = [];
    const addAction = (label, fn) => {
      const b = document.createElement("button"); b.type = "button"; b.textContent = label;
      b.addEventListener("click", async () => {
        if (!current() || b.disabled) return;
        b.disabled = true;
        try { await fn(); } catch { if (current()) status.textContent = "Action could not be completed."; }
        finally { if (b.isConnected) b.disabled = false; }
      });
      actions.append(b); return b;
    };
    if (DS.state.settings.enablePrivateReviews && DS.isPrivateReviewBotCard?.(card,anchor,id)) addAction("Private review", () => DS.openPrivateReview?.({kind:"chatbot",id,name:snapshot.name,creator:snapshot.creator,tags:DS.getPrivateReviewPublicTags?.(card)||[],publicScore:DS.getBotRatingScore?.(id)}, current));
    addAction("Copy public details", async () => { status.textContent = await copyText(publicLines.join("\n\n")) ? "Copied public details." : "Could not copy details."; });
    // Reuse existing visible, enabled controls. Never fabricate a favorite or
    // trigger a native vote, generation, or hidden control from this dialog.
    const organizer = card.querySelector(".ds-bot-organizer-button");
    if (DS.state.settings.enableBotOrganizer && organizer) addAction("Personal notes & folders", () => { if (current() && DS.state.settings.enableBotOrganizer && organizer.isConnected && card.contains(organizer)) { close(); organizer.click(); } });
    // Only an unambiguous, native Favorite control (never a Like/rating button).
    const nativeFavorites = [...card.querySelectorAll('button:is([aria-label="Add to favorites" i],[aria-label="Remove from favorites" i],[aria-label="Favorite" i],[aria-label="Unfavorite" i])')]
      .filter(b => !b.closest('.sc-ext-overlay,[data-ds-owned="1"]') && !b.className.includes('ds-') && b.getClientRects().length && !b.disabled);
    if (nativeFavorites.length === 1) {
      const favorite = nativeFavorites[0], label = favorite.getAttribute("aria-label");
      addAction(label, () => { if (current() && favorite.isConnected && card.contains(favorite) && !favorite.disabled && favorite.getAttribute("aria-label") === label) { close(); favorite.click(); } });
    }
    const later = card.querySelector(".ds-later-bot-button");
    if (later && DS.state.settings.showLaterBotButtons) addAction(snapshot.later ? "Remove from Later" : "Save for Later", () => { if (current() && DS.state.settings.showLaterBotButtons && later.isConnected && card.contains(later) && !later.disabled) { close(); later.click(); } });
    if (DS.state.settings.showQuickNotInterestedButtons && !snapshot.notInterested && DS.markBotNotInterestedFromCard) addAction("Not Interested", async () => { if (!DS.state.settings.showQuickNotInterestedButtons) return; await DS.markBotNotInterestedFromCard(card, anchor); close(); });
    // Blocking may trigger the user's existing quick-dislike configuration;
    // use the already-present block button, not a new silent mutation path.
    const block = card.querySelector(".ds-card-block-button");
    if (!snapshot.blocked && block) addAction("Block…", () => { if (current() && block.isConnected && card.contains(block) && !block.disabled && window.confirm("Use your existing QoL block action for this bot? Your configured block settings apply.")) { close(); block.click(); } });
    const section = (title, value, isPrivate = false) => {
      if (value === null || value === undefined || value === "") return;
      const row = document.createElement("section"); row.className = "ds-preview-section";
      if (isPrivate) row.classList.add("ds-preview-private");
      const h = document.createElement("h3"); h.textContent = title;
      const p = document.createElement("p"); p.className = "ds-preview-content"; p.textContent = String(value);
      row.append(h,p); content.append(row);
      if (!isPrivate) publicLines.push(`${title}: ${value}`);
    };
    function render(data) {
      content.replaceChildren(); publicLines = [];
      section("Name", data?.name || snapshot.name);
      section("Title / description", data?.title || data?.description || "");
      section("Creator", data?.creator || snapshot.creator);
      section("Public tags", data?.tags);
      section("Token information (as shown on card)", snapshot.tokenInfo);
      const count = DS.getExactBotMessageCount?.(id), score = DS.getBotRatingScore?.(id), date = DS.getBotCreatedAt?.(id);
      section("Exact message count", Number.isFinite(count) ? count.toLocaleString() : "Unavailable");
      section("Public rating score", Number.isFinite(score) ? (score >= 0 && score <= 1 ? `${Number((score * 100).toFixed(2))}%` : String(score)) : "Unavailable");
      section("Creation date", Number.isFinite(date) && date > 0 ? fmtDate(date) : "Unavailable");
      section("Greeting", data?.greeting || (data ? "Not available" : "Not loaded"));
      (data?.alternatives || []).forEach((value,i) => section(`Alternative greeting ${i+1}`, value));
      if (data?.definitionAllowed) {
        section("Public personality", data.personality); section("Public scenario", data.scenario); section("Public example dialogue", data.examples);
      }
      section("Public Lorebook", data?.lorebook); section("Public Rulebook", data?.rulebook);
      if (DS.state.settings.enableBotOrganizer) {
        section("Private QoL note", DS.state.botOrganization?.meta?.[id]?.note, true);
        section("Personal tags", snapshot.tags?.join(", "), true);
      }
      section("Local interaction", snapshot.opened ? "Opened previously (not proof of a sent message)" : "No opened record", true);
    }
    dialog.append(actions, status, content);
    render(null); status.textContent = "Loading available public details…";
    dialog.querySelector(".ds-card-workflow-modal-head > button")?.focus();
    try {
      const result = await DS.fetchQuickBotPreview?.(id,card,anchor);
      if (!current()) { close(); return; }
      if (result) { render(result); status.textContent = result.definitionAllowed ? "Available public details loaded." : "Public details loaded. Hidden definitions are not shown."; }
      else status.textContent = "Additional public details unavailable. Showing existing card information.";
    } catch {
      if (!current()) { close(); return; }
      status.textContent = "Additional public details unavailable. Showing existing card information.";
    }
  }

  DS.closeQuickBotPreview = closeQuickBotPreview;
  function fmtDate(ts) {
    if (!ts) return "Unknown";
    try { return new Date(ts).toLocaleString(); } catch { return "Unknown"; }
  }

  function openRecentlySeenModal() {
    const entries = recentStore().entries;
    const { dialog } = modalShell(
      RECENT_MODAL_ID,
      "Recently seen bots",
      `${entries.length} locally remembered bot${entries.length === 1 ? "" : "s"}`
    );

    const controls = document.createElement("div");
    controls.className = "ds-card-workflow-modal-controls";
    const search = document.createElement("input");
    search.type = "search";
    search.placeholder = "Search recently seen...";
    const clear = document.createElement("button");
    clear.type = "button";
    clear.textContent = "Clear history";
    controls.append(search, clear);
    dialog.appendChild(controls);

    const list = document.createElement("div");
    list.className = "ds-recently-seen-list";
    dialog.appendChild(list);

    const render = () => {
      const q = clean(search.value).toLowerCase();
      list.textContent = "";
      const rows = recentStore().entries.filter(item => !q || `${item.name} ${item.creator}`.toLowerCase().includes(q));
      if (!rows.length) {
        const empty = document.createElement("p");
        empty.className = "ds-card-workflow-empty";
        empty.textContent = q ? "No matching recently seen bots." : "No recently seen bots saved yet.";
        list.appendChild(empty);
        return;
      }
      for (const item of rows) {
        const row = document.createElement("div");
        row.className = "ds-recently-seen-item";
        if (item.image) {
          const img = document.createElement("img");
          img.src = item.image;
          img.alt = "";
          row.appendChild(img);
        }
        const main = document.createElement("div");
        main.className = "ds-recently-seen-main";
        const name = document.createElement("strong");
        name.textContent = displayText(item.name || item.id);
        const meta = document.createElement("span");
        meta.textContent = [item.creator, `Seen ${item.seenCount}×`, fmtDate(item.lastSeenAt)].filter(Boolean).join(" • ");
        const actions = document.createElement("div");
        actions.className = "ds-recently-seen-actions";
        const chat = document.createElement("a");
        chat.href = item.chatUrl || `${location.origin}/chat/${item.id}`;
        chat.textContent = "Chat";
        const profile = document.createElement("a");
        profile.href = item.profileUrl || `${location.origin}/chatbot/${item.id}`;
        profile.textContent = "Profile";
        const remove = document.createElement("button");
        remove.type = "button";
        remove.textContent = "Remove";
        remove.addEventListener("click", async () => {
          const store = recentStore();
          store.entries = store.entries.filter(entry => entry.id !== item.id);
          await saveRecentStore(store);
          render();
          updateToolbar();
        });
        actions.append(chat, profile, remove);
        main.append(name, meta, actions);
        row.appendChild(main);
        list.appendChild(row);
      }
    };

    search.addEventListener("input", render);
    clear.addEventListener("click", async () => {
      if (!confirm("Clear the local Recently Seen history?")) return;
      await saveRecentStore({ entries: [] });
      render();
      updateToolbar();
    });
    render();
  }

  function compareRow(table, label, a, b) {
    const row = document.createElement("div");
    row.className = "ds-bot-compare-row";
    const l = document.createElement("strong");
    l.textContent = label;
    const av = document.createElement("div");
    av.textContent = a || "—";
    const bv = document.createElement("div");
    bv.textContent = b || "—";
    row.append(l, av, bv);
    table.appendChild(row);
  }

  function openComparisonModal() {
    const items = [...selectedCompare.values()].slice(0, 2);
    if (items.length < 2) {
      DS.setQuickStatus?.("Select two bot cards to compare.");
      return;
    }
    const [a, b] = items;
    const { dialog } = modalShell(COMPARE_MODAL_ID, "Compare bots", "Local comparison using data already visible or saved by QoL.");

    const table = document.createElement("div");
    table.className = "ds-bot-compare-table";
    const head = document.createElement("div");
    head.className = "ds-bot-compare-row ds-bot-compare-header";
    const blank = document.createElement("span");
    const ah = document.createElement("strong");
    ah.textContent = displayText(a.name || a.id);
    const bh = document.createElement("strong");
    bh.textContent = displayText(b.name || b.id);
    head.append(blank, ah, bh);
    table.appendChild(head);
    compareRow(table, "Creator", a.creator, b.creator);
    compareRow(table, "Opened", a.opened ? "Yes" : "No", b.opened ? "Yes" : "No");
    compareRow(table, "Favorite", a.favorite ? "Yes" : "No", b.favorite ? "Yes" : "No");
    compareRow(table, "Later", a.later ? "Yes" : "No", b.later ? "Yes" : "No");
    compareRow(table, "Status", a.status, b.status);
    compareRow(table, "Folders", a.collections?.join(", "), b.collections?.join(", "));
    compareRow(table, "Personal tags", a.tags?.join(", "), b.tags?.join(", "));
    compareRow(table, "Private note", a.note, b.note);
    compareRow(table, "Token info", a.tokenInfo, b.tokenInfo);
    compareRow(table, "Visible card info", a.summary, b.summary);
    dialog.appendChild(table);

    const actions = document.createElement("div");
    actions.className = "ds-card-workflow-modal-actions";
    const openA = document.createElement("a");
    openA.href = a.profileUrl;
    openA.textContent = `Open ${displayText(a.name || "A")}`;
    const openB = document.createElement("a");
    openB.href = b.profileUrl;
    openB.textContent = `Open ${displayText(b.name || "B")}`;
    const copy = document.createElement("button");
    copy.type = "button";
    copy.textContent = "Copy comparison";
    copy.addEventListener("click", async () => {
      const text = [
        `${a.name || a.id} vs ${b.name || b.id}`,
        "",
        `Creator: ${a.creator || "—"} | ${b.creator || "—"}`,
        `Opened: ${a.opened ? "Yes" : "No"} | ${b.opened ? "Yes" : "No"}`,
        `Favorite: ${a.favorite ? "Yes" : "No"} | ${b.favorite ? "Yes" : "No"}`,
        `Later: ${a.later ? "Yes" : "No"} | ${b.later ? "Yes" : "No"}`,
        `Folders: ${a.collections?.join(", ") || "—"} | ${b.collections?.join(", ") || "—"}`,
        `Personal tags: ${a.tags?.join(", ") || "—"} | ${b.tags?.join(", ") || "—"}`,
        `Private note: ${a.note || "—"} | ${b.note || "—"}`,
        `Token info: ${a.tokenInfo || "—"} | ${b.tokenInfo || "—"}`,
        "",
        `${a.name || a.id}: ${a.summary || "No visible summary"}`,
        `${b.name || b.id}: ${b.summary || "No visible summary"}`
      ].join("\n");
      const ok = await copyText(text);
      DS.setQuickStatus?.(ok ? "Copied bot comparison." : "Could not copy comparison.");
    });
    const clear = document.createElement("button");
    clear.type = "button";
    clear.textContent = "Clear selection";
    clear.addEventListener("click", () => {
      selectedCompare.clear();
      refreshAllCardActions();
      updateToolbar();
      closeModal(COMPARE_MODAL_ID);
    });
    actions.append(openA, openB, copy, clear);
    dialog.appendChild(actions);
  }

  function toolbarHost(cards) {
    const first = cards[0];
    if (!first) return null;
    const target = DS.getBestHideTarget?.(first.card) || first.card;
    const grid = target?.parentElement;
    return grid?.parentElement ? { parent: grid.parentElement, before: grid } : null;
  }

  function updateToolbar(cards = DS.collectCards?.() || []) {
    const settings = DS.state.settings || {};
    const shouldShow = !!(settings.showRecentlySeenButton || settings.enableBotComparison);
    if (!shouldShow || !cards.length) {
      document.getElementById(TOOLBAR_ID)?.remove();
      return;
    }

    let bar = document.getElementById(TOOLBAR_ID);
    if (!bar) {
      const host = toolbarHost(cards);
      if (!host) return;
      bar = document.createElement("div");
      bar.id = TOOLBAR_ID;
      bar.className = "ds-card-workflow-toolbar";
      host.parent.insertBefore(bar, host.before);
    }
    const recentCount = settings.showRecentlySeenButton ? recentStore().entries.length : 0;
    const key = JSON.stringify([!!settings.showRecentlySeenButton, recentCount, !!settings.enableBotComparison, selectedCompare.size]);
    const previous = toolbarRenderState.get(bar);
    if (previous?.key === key && childrenIntact(bar, previous.children)) return;
    bar.textContent = "";

    if (settings.showRecentlySeenButton) {
      const recent = document.createElement("button");
      recent.type = "button";
      recent.textContent = `🕘 Recently seen (${recentCount})`;
      recent.addEventListener("click", openRecentlySeenModal);
      bar.appendChild(recent);
    }

    if (settings.enableBotComparison) {
      const compare = document.createElement("button");
      compare.type = "button";
      compare.textContent = `⇄ Compare (${selectedCompare.size}/2)`;
      compare.disabled = selectedCompare.size < 2;
      compare.addEventListener("click", openComparisonModal);
      bar.appendChild(compare);

      if (selectedCompare.size) {
        const clear = document.createElement("button");
        clear.type = "button";
        clear.textContent = "Clear compare";
        clear.addEventListener("click", () => {
          selectedCompare.clear();
          refreshAllCardActions();
          updateToolbar();
        });
        bar.appendChild(clear);
      }
    }
    toolbarRenderState.set(bar, { key, children: [...bar.children] });
  }

  async function trackCurrentRouteOnce() {
    const settings = DS.state.settings || {};
    if (!settings.trackRecentlySeenBots) return;
    const route = `${location.pathname}${location.search}`;
    if (route === lastTrackedRoute) return;
    const snapshot = snapshotFromCurrentPage();
    if (!snapshot) return;
    lastTrackedRoute = route;
    await recordSeen(snapshot);
  }

  function cardEntryForTarget(target) {
    if (!(target instanceof Element)) return null;
    for (const entry of DS.collectCards?.() || []) {
      if (entry?.card?.contains?.(target)) return entry;
    }
    return null;
  }

  function isExplicitCardControl(target, card) {
    if (!(target instanceof Element) || !card) return true;
    if (DS.state.settings?.scCreatorsCompatibility !== false && target.closest(".sc-ext-overlay,.sc-ext-modal-backdrop,.sc-ext-list-picker,.sc-lb-plus-btn")) return true;
    if (target.closest("button, input, select, textarea, [role='button'], [contenteditable='true'], .ds-card-workflow-actions, .ds-bot-organizer-button, .ds-bot-local-meta")) return true;

    const link = target.closest("a[href]");
    if (!link || !card.contains(link)) return false;
    let path = "";
    try { path = new URL(link.href, location.origin).pathname; } catch {}
    if (/^\/creator\//i.test(path) || /^\/chatbot\//i.test(path)) return true;
    if (!/^\/chat\//i.test(path)) return true;

    const label = clean(`${link.getAttribute("aria-label") || ""} ${link.getAttribute("title") || ""} ${link.textContent || ""}`).toLowerCase();
    if (/^(chat|start chat|continue chat|open chat|chat now|new chat)$/.test(label)) return true;
    return false;
  }

  document.addEventListener("click", event => {
    const settings = DS.state?.settings || {};
    if (!settings.enabled || settings.cardClickBehavior !== "profile") return;
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    if (DS.isSingleChatPage?.() || DS.isBotProfilePage?.() || DS.isChatListPage?.() || DS.isMyCreationsChatbotsPage?.()) return;

    const target = event.target instanceof Element ? event.target : event.target?.parentElement;
    const entry = cardEntryForTarget(target);
    if (!entry?.card || isExplicitCardControl(target, entry.card)) return;

    const snapshot = snapshotFrom(entry.card, entry.anchor);
    if (!snapshot?.profileUrl) return;

    event.preventDefault();
    event.stopPropagation();
    location.assign(snapshot.profileUrl);
  }, true);

  document.addEventListener("click", event => {
    const settings = DS.state?.settings || {};
    if (!settings.enabled || !settings.trackRecentlySeenBots) return;
    if (event.target?.closest?.(".ds-card-workflow-actions,#ds-quick-bot-preview,.sc-ext-overlay,.sc-ext-modal-backdrop,.sc-ext-list-picker,.sc-lb-plus-btn")) return;
    const anchor = event.target?.closest?.("a[href*='/chat/'], a[href*='/chatbot/']");
    if (!anchor) return;
    const id = botIdFromHref(anchor.href || "");
    if (!id) return;
    const card = DS.getCardFromChatLink?.(anchor) || anchor.closest?.(".ds-card-density-target");
    const snapshot = card ? snapshotFrom(card, anchor) : {
      id,
      name: clean(anchor.textContent || id),
      creator: "",
      image: "",
      chatUrl: `${location.origin}/chat/${id}`,
      profileUrl: `${location.origin}/chatbot/${id}`
    };
    recordSeen(snapshot);
  }, true);

  DS.applyCardWorkflow = async function applyCardWorkflow() {
    const settings = DS.state.settings || {};
    if (!settings.enabled) {
      DS.removeCardWorkflow?.();
      return;
    }

    if (document.documentElement.getAttribute("data-ds-sc-creators-compat") !== (settings.scCreatorsCompatibility !== false ? "1" : "0")) document.documentElement.setAttribute("data-ds-sc-creators-compat", settings.scCreatorsCompatibility !== false ? "1" : "0");
    if (!settings.showQuickBotPreview || (previewSession && !previewSession.current?.())) closeQuickBotPreview();
    await trackCurrentRouteOnce();

    const density = ["normal", "compact", "dense"].includes(settings.cardDensityMode) ? settings.cardDensityMode : "normal";
    const listingFeatures = !!(
      density !== "normal" ||
      settings.enablePrivateReviews ||
      settings.showQuickBotPreview ||
      settings.showCopyBotInfoButtons ||
      settings.showRecentlySeenButton ||
      settings.enableBotComparison ||
      settings.showQuickNotInterestedButtons ||
      settings.showQuickLessLikeButtons ||
      settings.showQuickMoreLikeButtons ||
      settings.showQuickDislikeButtons ||
      settings.showQuickUnblockButtons
    );

    const cards = listingFeatures && !DS.isSingleChatPage?.() && !DS.isBotProfilePage?.() ? (DS.collectCards?.() || []) : [];
    const listing = cards.length > 0;
    if (!listing || !listingFeatures) {
      if (DS.state.cardWorkflowWasActive) DS.removeCardWorkflow?.();
      DS.state.cardWorkflowWasActive = false;
      return;
    }

    DS.state.cardWorkflowWasActive = true;
    applyDensity(cards);
    refreshAllCardActions(cards);
    updateToolbar(cards);
  };

  DS.removeCardWorkflow = function removeCardWorkflow() {
    document.getElementById(TOOLBAR_ID)?.remove();
    closeModal(RECENT_MODAL_ID);
    closeModal(COMPARE_MODAL_ID);
    closeQuickBotPreview();
    document.documentElement.removeAttribute("data-ds-sc-creators-compat");
    document.documentElement.removeAttribute("data-ds-card-density");
    for (const card of document.querySelectorAll(".ds-card-density-target")) clearCardActions(card);
    for (const host of document.querySelectorAll(`.${ACTIONS_CLASS}`)) host.remove();
    DS.state.cardWorkflowWasActive = false;
  };

  DS.openRecentlySeenBots = openRecentlySeenModal;
  DS.openBotComparison = openComparisonModal;
})();
}
