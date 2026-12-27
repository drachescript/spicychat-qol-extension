if (!window.__DSQ_TAB_GATE__?.paused) {
(() => {
  "use strict";

  const DS = window.DragonScriptQoL;

  try {
    const params = new URLSearchParams(location.search || "");
    if (params.get("dsQuickDislike") === "1") {
      DS.state.quickDislikeWorker = true;
    }
    if (params.get("dsQuickLessLike") === "1" || params.get("dsQolRecommendationWorker") === "1") {
      DS.state.quickLessLikeWorker = true;
      DS.state.recommendationWorker = params.get("dsQolRecommendationWorker") === "1";
    }
  } catch {}

  function phoneOrAppEnvironment() {
    const env = DS.getRuntimeEnvironment?.() || DS.getAndroidEnvironment?.() || {};
    return !!env.android || window.innerWidth <= 760;
  }

  function queueQuickDislike(meta) {
    const settings = DS.state?.settings || {};
    if (phoneOrAppEnvironment()) return;
    if (!settings.quickDislikeIdleEnabled && !settings.quickDislikeOnBlock) return;
    if (!meta?.id) return;
    DS.queueQuickDislikeAfterBlock?.(meta);
  }

  function visibleElement(el) {
    if (!el) return false;
    const rect = el.getBoundingClientRect?.();
    if (!rect || rect.width <= 0 || rect.height <= 0) return false;
    const style = getComputedStyle(el);
    return style.display !== "none" && style.visibility !== "hidden" && style.opacity !== "0";
  }

  async function waitForElement(getter, timeoutMs = 16000, intervalMs = 120) {
    const started = Date.now();
    while (Date.now() - started < timeoutMs) {
      const value = getter();
      if (value) return value;
      await new Promise(resolve => setTimeout(resolve, intervalMs));
    }
    return null;
  }

  // Native helper tabs are usually hidden, so timer-only polling can wait a
  // full throttled second for controls that are already mounted. Observe
  // actual DOM changes while waiting, with the original poll as fallback.
  // Each wait releases its observer and timer on success, failure or timeout.
  function waitForNativeRatingElement(getter, timeoutMs, intervalMs = 120) {
    return new Promise(resolve => {
      const started = Date.now();
      let timer, observer, finished = false, lastCheck = -Infinity;
      const finish = value => {
        if (finished) return;
        finished = true;
        clearTimeout(timer);
        observer?.disconnect();
        resolve(value);
      };
      const check = () => {
        if (finished) return;
        lastCheck = Date.now();
        if (lastCheck - started >= timeoutMs) return finish(null);
        try { const value = getter(); if (value) finish(value); } catch { finish(null); }
      };
      const poll = () => { check(); if (!finished) timer = setTimeout(poll, intervalMs); };
      check();
      if (finished) return;
      if (typeof MutationObserver === "function" && document.documentElement) {
        observer = new MutationObserver(() => { if (Date.now() - lastCheck >= 60) check(); });
        observer.observe(document.documentElement, { childList: true, subtree: true, attributes: true,
          attributeFilter: ["aria-pressed", "aria-disabled", "data-state", "disabled", "class", "hidden", "style"] });
      }
      timer = setTimeout(poll, intervalMs);
    });
  }

  // Native rating UI can vary between SpicyChat releases. Only choose
  // controls inside the chat header or a real rating dialog; never click a
  // message's thumbs-up / thumbs-down feedback button by mistake.
  function nativeRatingOpenButton() {
    const exact = [...document.querySelectorAll(
      "button[aria-label='ThumbsUp-button'], button[aria-label*='rate chatbot' i], button[title*='rate chatbot' i], button[data-testid='ChatRatingButton'], button[data-testid*='RateChatbot']"
    )].find(button => visibleElement(button) && !button.disabled && button.getAttribute("aria-disabled") !== "true");
    if (exact) return exact;
    const header = document.querySelector("[data-testid='ChatHeader'], [data-testid='ChatTopBar'], header");
    return [...(header?.querySelectorAll("button") || [])].find(button =>
      visibleElement(button) && !button.disabled && button.getAttribute("aria-disabled") !== "true" &&
      !!button.querySelector("svg.lucide-thumbs-up, svg[class*='lucide-thumbs-up']")
    ) || null;
  }

  function nativeDislikeButton(modal) {
    return [...(modal?.querySelectorAll("button") || [])].find(button =>
      !!button.querySelector("svg.lucide-thumbs-down, svg[class*='lucide-thumbs-down']") ||
      /^(?:bad|thumbs down|dislike)$/i.test(String(button.getAttribute("aria-label") || button.getAttribute("title") || "").trim())
    ) || null;
  }

  function ratingModal() {
    // React may mount the dialog title before its rating choices. Match the
    // actual rating panel, not an unrelated fixed overlay or message reaction.
    const candidates = [...document.querySelectorAll("[role='dialog'], div.fixed")]
      .filter(el => visibleElement(el) &&
        /rate chatbot|rating chatbots helps personalize recommendations/i.test(String(el.textContent || "")) &&
        !!el.querySelector("button[aria-label='Done'], button[aria-label='Cancel']"));
    // A panel with its real thumbs-down choice is preferable to an outer
    // dialog container that has rendered only the heading.
    return candidates.find(el => nativeDislikeButton(el)) ||
      candidates.find(el => el.getAttribute("role") === "dialog") || candidates[0] || null;
  }

  function nativeRatingDoneButton(modal) {
    return [...(modal?.querySelectorAll("button") || [])].find(button =>
      !button.disabled && button.getAttribute("aria-disabled") !== "true" &&
      (/^(?:done|submit|save)$/i.test(String(button.getAttribute("aria-label") || "").trim()) ||
       /^(?:done|submit|save)$/i.test(String(button.textContent || "").replace(/\s+/g, " ").trim()))
    ) || null;
  }

  function unavailableChatStatus() {
    const text = String(document.body?.innerText || document.body?.textContent || "").replace(/\s+/g, " ").trim();
    const prerender = String(document.querySelector("meta[name='prerender-status-code']")?.getAttribute("content") || "").trim();
    if (/you have blocked the creator of this character/i.test(text)) return "unavailable-creator-blocked";
    if ((/not allowed to chat with this character/i.test(text) && /private|deleted/i.test(text)) || prerender === "404") {
      return "unavailable-private-or-deleted";
    }
    // A genuine 404 / not-found page cannot be rated. Require a page-level
    // heading or alert AND absence of the actual chatbot profile control;
    // generic words inside a roleplay message must never count as deletion.
    const chatProfile = document.querySelector("a[aria-label='chatbot-profile']");
    if (!chatProfile) {
      const pageErrors = [...document.querySelectorAll("main h1, main h2, [role='alert'], h1")]
        .map(el => String(el?.textContent || "").replace(/\s+/g, " ").trim())
        .filter(Boolean);
      if (pageErrors.some(value => /^(?:404(?:\s*[-–:]\s*(?:not found|page not found))?|(?:chatbot|character) not found|(?:this )?(?:chatbot|character) (?:has been deleted|does not exist))$/i.test(value))) {
        return "unavailable-private-or-deleted";
      }
    }
    return "";
  }

  function dislikeAlreadySelected(button) {
    if (!button) return false;
    if (button.getAttribute("aria-pressed") === "true") return true;
    const state = String(button.getAttribute("data-state") || "").toLowerCase();
    if (["active", "checked", "on", "selected"].includes(state)) return true;
    const cls = String(button.className || "");
    return /(^|\s)bg-red-9(\s|$)/.test(cls) && !/(^|\s)bg-transparent(\s|$)/.test(cls);
  }

  async function navigateQuickDislikeWorker(message) {
    if (!DS.state.quickDislikeWorker) return { ok: false, status: "not-worker" };

    let target;
    try { target = new URL(String(message?.targetUrl || ""), location.origin); }
    catch { return { ok: false, status: "invalid-url" }; }
    if (target.origin !== location.origin || !/^\/chat\/[^/]+/i.test(target.pathname)) {
      return { ok: false, status: "invalid-url" };
    }

    const botId = String(message?.botId || target.pathname.match(/^\/chat\/([^/]+)/i)?.[1] || "").trim().toLowerCase();
    try {
      history.pushState(history.state, "", target.href);
      window.dispatchEvent(new PopStateEvent("popstate", { state: history.state }));
    } catch {
      return { ok: false, status: "navigation-failed" };
    }

    const ready = await waitForElement(() => {
      // An unavailable screen may belong to the previous SPA route. Only
      // an identified target is proof of SPA navigation; otherwise reload.
      if (document.querySelector(`[data-testid="Chatbot-${CSS.escape(botId)}"]`)) return true;
      return [...document.querySelectorAll('a[aria-label="chatbot-profile"]')].some(link=>{try{return new URL(link.href,location.origin).pathname.replace(/\/$/,'').toLowerCase().endsWith('/chatbot/'+botId);}catch{return false;}}) || null;
    }, 2600, 140);

    return ready
      ? { ok: true, status: "navigated", botId }
      : { ok: false, status: "navigation-timeout", botId };
  }

  const dislikeBootstrap = new URLSearchParams(location.search || "");
  const dislikeDocumentId = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  let dislikeJob = null;

  function dislikeWorkerIdentity(message) {
    const params = new URLSearchParams(location.search || "");
    const botId = String(dislikeBootstrap.get("dsQuickBotId") || "").trim().toLowerCase();
    const jobId = String(dislikeBootstrap.get("dsQuickJobId") || "").trim();
    const routeId = String(location.pathname.match(/^\/chat\/([^/]+)(?:\/|$)/i)?.[1] || "").toLowerCase();
    if (!DS.state.quickDislikeWorker || dislikeBootstrap.get("dsQuickDislike") !== "1" || (params.has("dsQuickDislike") && (params.get("dsQuickDislike")!=="1" || params.get("dsQuickBotId")!==botId || params.get("dsQuickJobId")!==jobId)) ||
        !botId || !jobId || routeId !== botId || String(message?.botId || "").toLowerCase() !== botId ||
        String(message?.jobId || "") !== jobId ||
        (message?.documentId && message.documentId !== dislikeDocumentId)) return null;
    return { botId, jobId, documentId: dislikeDocumentId };
  }

  function dislikeTargetMounted(botId) {
    const links = [...document.querySelectorAll('a[aria-label="chatbot-profile"]')].filter(visibleElement);
    const matches = link => { try {
      return new URL(link.href, location.origin).pathname.replace(/\/$/, "").toLowerCase().endsWith("/chatbot/" + botId);
    } catch { return false; } };
    if (links.length) return links.every(matches);
    return [...document.querySelectorAll(`[data-testid="Chatbot-${CSS.escape(botId)}"]`)].some(visibleElement);
  }

  function quickDislikeReadiness(message) {
    const identity = dislikeWorkerIdentity(message);
    if (!identity) return { ok: false, status: "worker-identity-mismatch" };
    const mounted = dislikeTargetMounted(identity.botId);
    const unavailable = !mounted && unavailableChatStatus();
    return { ok: true, ...identity, ready: document.readyState !== "loading" &&
      !ratingModal() && (!!unavailable || mounted) };
  }

  async function runQuickDislikeWorker(message = {}) {
    const identity = dislikeWorkerIdentity(message);
    if (!identity || message.documentId !== dislikeDocumentId) return {ok:false,status:"worker-identity-mismatch",requestSent:false};
    const { botId, jobId } = identity;
    const hasTarget = () => !!dislikeWorkerIdentity(message) && dislikeTargetMounted(botId);
    let submissionPossible = false;
    const q=/^qd-[0-9a-f-]{12}-([a-z0-9]{6,16})-([a-z0-9]{1,12})$/i.exec(jobId);
    const n=/^native-(\d{10,16})-([a-z0-9]{1,12})$/i.exec(jobId);
    const helperJobCorrelation=q?'qd-'+q[1]+'-'+q[2]:n?'native-'+n[1]+'-'+n[2]:'';
    const token = DS.diagOperationStart?.("quick-dislike", "helper", { helperJobCorrelation });
    const stages = { controlsMs: 0, submitMs: 0, verifyMs: 0 };
    const controlsStartedAt = Date.now();
    const finish = result => {
      result = { ...result, ...identity, nativeStages: { ...stages } };
      const confirmed=result?.ok===true && result?.nativeUiConfirmed===true;
      const skipped=result?.skipped===true || result?.ok===true&&!confirmed;
      const uncertain=!confirmed&&!skipped&&(result?.requestSent===true||result?.verificationOnly===true||result?.status==="native-rating-unconfirmed");
      DS.diagOperationEnd?.(token, {
        outcome:confirmed?"completed":skipped?"skipped":uncertain?"unconfirmed":"failed",
        counts:{scanned:1,changed:result?.status==="disliked"&&confirmed?1:0,skipped:skipped?1:0,errors:!confirmed&&!skipped?1:0},
        meta:{status:result?.status||"unknown",helperJobCorrelation,requestSent:result?.requestSent===true,nativeUiConfirmed:confirmed,verificationOnly:result?.verificationOnly===true,
          controlsMs:stages.controlsMs,submitMs:stages.submitMs,verifyMs:stages.verifyMs}
      });
      return result;
    };

    try {
      if (ratingModal()) return finish({ok:false,status:"stale-rating-dialog",requestSent:false});
      const opening = await waitForNativeRatingElement(() => {
        const unavailable = dislikeWorkerIdentity(message) && !hasTarget() && unavailableChatStatus();
        if (unavailable) return { unavailable };
        const button = hasTarget() ? nativeRatingOpenButton() : null;
        return button ? { button } : null;
      }, 10000);
      if (opening?.unavailable) return finish({ ok: true, status: opening.unavailable });
      const openButton = opening?.button || null;
      if (!openButton) {
        const unavailable = dislikeWorkerIdentity(message) && !hasTarget() && unavailableChatStatus();
        if (unavailable) return finish({ ok: true, status: unavailable });
        const mounted=document.querySelector("button[aria-label='ThumbsUp-button'], button[aria-label*='rate chatbot' i], button[title*='rate chatbot' i], button[data-testid='ChatRatingButton'], button[data-testid*='RateChatbot']");
        const profile=document.querySelector("a[aria-label='chatbot-profile']");
        const evidence=mounted?(mounted.disabled||mounted.getAttribute('aria-disabled')==='true'?'disabled':'not-visible'):profile?'chat-profile-present':'chat-profile-not-observed';
        if (!mounted && profile) return finish({ ok: false, skipped: true, retryable: false,
          status: "rating-unavailable", requestSent: false,
          reason: "Native chat profile is present, but no rating control is available. No rating sent; try again later if the control returns." });
        return finish({ ok: false, status: "rating-button-not-found", requestSent: false,
          reason: `Native rating control not actionable (${evidence}). No rating sent; missing UI does not establish why the control is unavailable.` });
      }

      if (!hasTarget() || !openButton.isConnected || nativeRatingOpenButton() !== openButton) return finish({ok:false,status:"worker-identity-mismatch",requestSent:false});
      openButton.click();

      // A visible dialog title does not mean React has finished mounting its
      // choices. Wait for the thumb-down button before reporting it missing.
      const readyChoice = await waitForNativeRatingElement(() => {
        if (!hasTarget()) return null;
        const panel = ratingModal();
        const choice = nativeDislikeButton(panel);
        return panel && visibleElement(choice) && choice.isConnected ? { panel, choice } : null;
      }, 8500);
      if (!readyChoice) {
        const panel = ratingModal();
        return finish({ ok: false,
          status: panel ? "dislike-option-not-found" : "rating-modal-not-found",
          requestSent: false,
          reason: panel
            ? "The native rating dialog opened but its thumbs-down choice did not become available. No rating was sent."
            : "The native rating dialog did not appear. No rating was sent."
        });
      }
      stages.controlsMs = Date.now() - controlsStartedAt;
      const { panel: modal, choice: dislike } = readyChoice;
      if (!hasTarget() || !modal.isConnected || ratingModal() !== modal) return finish({ok:false,status:"worker-identity-mismatch",requestSent:false});
      if (dislike.disabled || dislike.getAttribute("aria-disabled") === "true") {
        return finish({ ok: false, status: "dislike-option-disabled", requestSent: false,
          reason: "SpicyChat currently disables its native Dislike choice for this chat." });
      }
      if (dislikeAlreadySelected(dislike)) {
        try { modal.querySelector("button[aria-label='Close'], button[aria-label='close'], button[aria-label='X-button'], button[aria-label='Cancel']")?.click(); } catch {}
        return finish({ ok: true, status: "already-disliked", nativeUiConfirmed: true, requestSent: false });
      }

      // A previous potentially submitted job is observation-only. Never
      // click either rating choice or Done while resolving an uncertain vote.
      if (message.verifyOnly === true) {
        try { modal.querySelector("button[aria-label='Close'], button[aria-label='close'], button[aria-label='X-button'], button[aria-label='Cancel']")?.click(); } catch {}
        return finish({ok:false,status:"native-rating-unconfirmed",requestSent:false,verificationOnly:true,retryable:false});
      }
      if (!hasTarget()) return finish({ok:false,status:"worker-identity-mismatch",requestSent:false});
      submissionPossible = true;
      dislike.click();

      const done = await waitForNativeRatingElement(() => {
        if (!hasTarget() || !modal.isConnected || ratingModal() !== modal) return null;
        const currentChoice = nativeDislikeButton(modal);
        return dislikeAlreadySelected(currentChoice) ? nativeRatingDoneButton(modal) : null;
      }, 3500);

      if (!done) return finish({ ok: false, status: "done-button-not-ready", requestSent: true });

      if (!hasTarget() || !done.isConnected || ratingModal() !== modal) return finish({ok:false,status:"worker-identity-mismatch",requestSent:true});
      const submitStartedAt = Date.now();
      done.click();
      const closed = await waitForNativeRatingElement(() => !ratingModal(), 4000).catch?.(() => null);
      stages.submitMs = Date.now() - submitStartedAt;
      if (!closed) return finish({ ok: false, status: "submit-not-confirmed", requestSent: true });
      const verifyStartedAt = Date.now();
      // Reopen the actual native control to confirm the persisted selection.
      // A closed dialog or an HTTP 200 on /event is not proof of a Dislike.
      const freshOpenButton = await waitForNativeRatingElement(() => hasTarget() ? nativeRatingOpenButton() : null, 3500);
      if (!hasTarget() || !visibleElement(freshOpenButton)) {
        return finish({ ok: false, status: "native-rating-unverified", requestSent: true });
      }
      freshOpenButton.click();
      const selected = await waitForNativeRatingElement(() => {
        if (!hasTarget()) return null;
        const checkModal = ratingModal();
        const selectedButton = nativeDislikeButton(checkModal);
        return visibleElement(selectedButton) && selectedButton.isConnected && dislikeAlreadySelected(selectedButton) ? checkModal : null;
      }, 4000);
      stages.verifyMs = Date.now() - verifyStartedAt;
      if (!selected || !hasTarget()) return finish({ ok: false, status: "native-rating-unverified", requestSent: true });
      const closeButton = selected.querySelector("button[aria-label='Close'], button[aria-label='close'], button[aria-label='X-button'], button[aria-label='Cancel']");
      try { closeButton?.click(); } catch {}
      return finish({ ok: true, status: "disliked", nativeUiConfirmed: true, requestSent: true });
    } catch {
      return finish({ok:false,status:"native-rating-helper-exception",requestSent:submissionPossible,retryable:false});
    }
  }

  function workerCardForBotId(botId) {
    const wanted = String(botId || "").trim().toLowerCase();
    if (!wanted) return null;
    const cards = DS.collectCards?.() || [];
    for (const item of cards) {
      const id = String(DS.botIdFromHref?.(item.anchor?.href || "") || DS.chatIdFromHref?.(item.anchor?.href || "") || "").trim().toLowerCase();
      if (id === wanted) return item;
    }
    return null;
  }

  function workerVisibleMenuItemByText(text) {
    const wanted = String(text || "").replace(/\s+/g, " ").trim().toLowerCase();
    return [...document.querySelectorAll("button, [role='menuitem'], [role='option'], li, div")].find(el => {
      if (!el?.isConnected || !visibleElement(el)) return false;
      const actual = String(el.textContent || "").replace(/\s+/g, " ").trim().toLowerCase();
      if (actual === wanted) return true;
      return /^(?:less like(?: this)?|show less like this|stop recommending(?: this)?|show me less like this)$/.test(actual);
    }) || null;
  }

  async function navigateQuickLessLikeWorker(message) {
    if (!DS.state.quickLessLikeWorker) return { ok: false, status: "not-worker" };
    let target;
    try { target = new URL(String(message?.targetUrl || ""), location.origin); }
    catch { return { ok: false, status: "invalid-url" }; }
    if (target.origin !== location.origin || target.pathname !== "/") return { ok: false, status: "invalid-url" };

    try {
      history.pushState(history.state, "", target.href);
      window.dispatchEvent(new PopStateEvent("popstate", { state: history.state }));
    } catch {
      return { ok: false, status: "navigation-failed" };
    }

    const botId = String(message?.botId || "").trim().toLowerCase();
    const ready = await waitForElement(() => workerCardForBotId(botId), 14000, 140);
    return ready ? { ok: true, status: "navigated", botId } : { ok: false, status: "navigation-timeout", botId };
  }

  async function runQuickLessLikeWorker() {
    if (!DS.state.quickLessLikeWorker) return { ok: false, status: "not-worker" };
    const params = new URLSearchParams(location.search || "");
    const botId = String(params.get("dsLessLikeBotId") || "").trim().toLowerCase();
    const botName = String(params.get("dsLessLikeBotName") || "").trim();
    const jobId = String(params.get("dsLessLikeJobId") || "").trim();
    const token = DS.diagOperationStart?.("quick-less-like", "helper", { botId, botName, jobId });
    const finish = result => {
      DS.diagOperationEnd?.(token, {
        scanned: 1,
        changed: result?.status === "less-liked" ? 1 : 0,
        skipped: result?.ok && result?.status !== "less-liked" ? 1 : 0,
        status: result?.status || "unknown",
        botId,
        jobId,
        executor: "spicychat-native-ui"
      });
      return result;
    };
    if (!botId) return finish({ ok: false, status: "invalid-bot" });

    const found = await waitForElement(() => workerCardForBotId(botId), 12000, 140);
    if (!found?.card) return finish({ ok: false, status: "card-not-found" });
    const card = found.card;
    // A previous QoL filter pass can have hidden this card before the helper
    // route fully settled. The helper is isolated in a hidden tab, so restore
    // only this exact target card before using SpicyChat's native menu.
    const hideTarget = DS.getBestHideTarget?.(card) || card;
    DS.unhideElement?.(hideTarget);
    const buttons = [...card.querySelectorAll("button")];
    const menuButton = buttons.find(button => {
      const aria = String(button.getAttribute("aria-label") || "").toLowerCase();
      const title = String(button.getAttribute("title") || "").toLowerCase();
      const testid = String(button.getAttribute("data-testid") || "").toLowerCase();
      return aria.includes("more") || aria.includes("action") || aria.includes("ellipsis") || aria.includes("menu") ||
        title.includes("more") || title.includes("action") || testid.includes("more") || testid.includes("menu") ||
        !!button.querySelector("svg.lucide-ellipsis, svg.lucide-ellipsis-vertical");
    });
    if (!menuButton) return finish({ ok: false, status: "menu-button-not-found" });

    try { menuButton.click(); } catch { DS.realClick?.(menuButton); }
    const item = await waitForElement(() => workerVisibleMenuItemByText("Less Like This"), 3500, 80);
    if (!item) return finish({ ok: false, status: "less-like-missing" });
    try { item.click(); } catch { DS.realClick?.(item); }

    const started = Date.now();
    while (Date.now() - started < 6000) {
      const pageText = String(document.body?.innerText || "").replace(/\s+/g, " ");
      if (/failed to update character preferences/i.test(pageText)) return finish({ ok: false, status: "submit-failed" });
      if (/character preferences updated/i.test(pageText)) return finish({ ok: true, status: "less-liked" });
      if (!card.isConnected || !workerCardForBotId(botId)) {
        // Native Less Like normally removes the card from the recommendation
        // results after the preference update succeeds.
        await new Promise(resolve => setTimeout(resolve, 350));
        const afterText = String(document.body?.innerText || "").replace(/\s+/g, " ");
        if (!/failed to update character preferences/i.test(afterText)) return finish({ ok: true, status: "less-liked" });
        return finish({ ok: false, status: "submit-failed" });
      }
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    return finish({ ok: false, status: "submit-not-confirmed" });
  }

  DS.getCurrentBotName = function getCurrentBotName() {
    const selectors = [
      "h1",
      "[data-testid*='Character'] h1",
      "[data-testid*='character'] h1",
      "main h1"
    ];

    for (const selector of selectors) {
      const el = document.querySelector(selector);
      const text = String(el?.textContent || "").trim();

      if (text && text.length <= 120) {
        return text;
      }
    }

    const title =
      String(document.title || "")
        .replace(/\s*\|\s*Spicychat\s*$/i, "")
        .replace(/\s*-\s*Spicychat\s*$/i, "")
        .trim();

    if (
      title &&
      !title.toLowerCase().includes("spicychat")
    ) {
      return title;
    }

    return "";
  };

  DS.getCardImageUrl = function getCardImageUrl(card) {
    const img = card?.querySelector?.("img");
    return img?.currentSrc || img?.src || "";
  };

  DS.getCardTitle = function getCardTitle(card) {
    if (card?.matches?.('[data-testid^="DiscoverChatbotCardView-"][role="button"]')) {
      return String(card.querySelector('[data-testid$="-Art"] p[data-testid^="Chatbot-"]')?.textContent || '').trim();
    }
    if (card?.matches?.('a[data-testid^="DiscoverChatCardView-"]')) {
      return String(card.querySelector('span.font-medium > span.truncate')?.textContent || '').trim();
    }
    const isUsableTitle = textValue => {
      const text = String(textValue || "").replace(/\s+/g, " ").trim();
      if (!text || text.length > 120 || text.includes("@") || /^\d+$/.test(text)) return false;

      // Recommendation cards can put the purple "For You" badge before the
      // actual character name in DOM order. Never save that UI badge as bot metadata.
      const normalized = DS.normalize?.(text) || text.toLowerCase();
      if (normalized === "for you") return false;

      return true;
    };

    // Native SpicyChat listing cards put the chatbot name in a chat-with
    // aria-label and image alt. Their first <p> is sometimes the description,
    // which caused the display hide-rule to find a blocked name while the
    // verified-name auto-block check received the description instead.
    const nativeCardLink = card?.querySelector?.(
      "a[aria-label^='chat-with-'][href*='/chat/'], a[aria-label^='chat-with-'][href*='/chatbot/']"
    );
    if (nativeCardLink) {
      const names = [
        String(nativeCardLink.getAttribute('aria-label') || '').replace(/^chat-with-/i, ''),
        nativeCardLink.querySelector('img[alt]')?.getAttribute('alt') || ''
      ];
      for (const candidate of names) {
        if (isUsableTitle(candidate)) return candidate.replace(/\s+/g, ' ').trim();
      }
    }

    // Prefer heading/title-ish text first, then fall back to the old broad scan.
    const prioritySelectors = [
      "h1, h2, h3",
      "[data-testid*='name'], [data-testid*='title']",
      "[class*='title'], [class*='Title']",
      "p, span"
    ];

    for (const selector of prioritySelectors) {
      const title = DS.qsa(selector, card)
        .map(el => String(el.textContent || "").replace(/\s+/g, " ").trim())
        .find(isUsableTitle);
      if (title) return title;
    }

    return "";
  };

  DS.makeBotMeta = function makeBotMeta({ id = "", name = "", card = null, anchor = null } = {}) {
    const chatUrl = id ? `${location.origin}/chat/${id}` : (anchor?.href || "");

    return {
      id,
      name: name || DS.getCardTitle?.(card) || "",
      image: DS.getCardImageUrl?.(card) || "",
      chatUrl,
      profileUrl: id ? `${location.origin}/chatbot/${id}` : "",
      savedAt: Date.now()
    };
  };

  DS.blockCurrentBot = async function blockCurrentBot() {
    const onChat = !!DS.isSingleChatPage?.();
    const onProfile = !!DS.isBotProfilePage?.();
    if (!onChat && !onProfile) {
      DS.setQuickStatus?.("Open a specific chat or chatbot profile first.");
      return {
        ok: false,
        error: "not-bot-page"
      };
    }

    const id = DS.botIdFromHref?.(location.href) || DS.chatIdFromHref?.(location.href);
    const name = DS.getCurrentBotName();
    const { blockedBots } = DS.state;
    const beforeBlocked = JSON.parse(JSON.stringify(blockedBots));

    if (!id && !name) {
      DS.setQuickStatus?.("Could not detect this bot.");
      return {
        ok: false,
        error: "not-detected"
      };
    }

    if (id && !DS.state.blockedBotIdSet?.has(id)) {
      blockedBots.ids.push(id);
      DS.state.blockedBotIdSet?.add(id);
    }

    if (name && !blockedBots.names.includes(name)) {
      blockedBots.names.push(name);
    }

    blockedBots.meta = blockedBots.meta || {};
    if (name && !beforeBlocked.names?.includes(name)) {
      blockedBots.meta["name:" + name] = { name, savedAt: Date.now(), manualBlocked: true };
    }
    if (id) {
      blockedBots.meta[id] = {
        ...(blockedBots.meta[id] || {}),
        ...DS.makeBotMeta({ id, name }),
        manualBlocked: true
      };
    }

    const pendingBlock = id ? DS.notePendingBotBlock?.(id, blockedBots.meta?.[id]) : null;
    try {
      await DS.saveBlockedBots({explicitNames:name?[name]:[]});
      if (id && !(await DS.confirmBotBlockStored(id))) throw new Error("Blocked bot was not found in saved storage");
      if (id) DS.finishPendingBotBlock?.(id, pendingBlock, true);
    } catch (error) {
      if (id) DS.finishPendingBotBlock?.(id, pendingBlock, false);
      // Only roll back this attempted block; never restore a stale copy of
      // the entire list while another bot's block may be in progress.
      if (id && !(beforeBlocked.ids || []).includes(id)) {
        DS.state.blockedBots.ids = (DS.state.blockedBots.ids || []).filter(value => value !== id);
        if (DS.state.blockedBots.meta) delete DS.state.blockedBots.meta[id];
        DS.refreshFastLookupCaches?.();
      }
      if (name && !(beforeBlocked.names || []).includes(name)) {
        DS.state.blockedBots.names = (DS.state.blockedBots.names || []).filter(value => value !== name);
        if (DS.state.blockedBots.meta) delete DS.state.blockedBots.meta["name:" + name];
      }
      DS.setQuickStatus?.("Could not save that block. Please retry.");
      return { ok: false, error: "storage-failed", id };
    }
    await DS.recordLocalChange?.(`Blocked bot: ${name || id || "bot"}`, { [DS.BLOCKED_BOTS_KEY]: beforeBlocked }, { [DS.BLOCKED_BOTS_KEY]: JSON.parse(JSON.stringify(DS.state.blockedBots || blockedBots)) });

    DS.setQuickStatus?.(
      name ? `Blocked: ${name}` : "Blocked this bot."
    );

    if (id) queueQuickDislike(DS.makeBotMeta({ id, name }));

    return {
      ok: true,
      id,
      name
    };
  };

  DS.findCardProfileButton = function findCardProfileButton(card) {
    const controls = DS.qsa("button, a", card);

    for (const control of controls) {
      const aria =
        DS.normalize(control.getAttribute("aria-label"));

      const tooltip =
        DS.normalize(control.getAttribute("data-tooltip-content"));

      const hasInfoIcon =
        !!control.querySelector(
          "svg.lucide-info, svg[class*='lucide-info']"
        );

      if (
        hasInfoIcon ||
        aria === "info" ||
        aria === "profile" ||
        aria === "view profile" ||
        tooltip === "info" ||
        tooltip === "profile"
      ) {
        return control;
      }
    }

    return null;
  };

  DS.blockBotFromCard = async function blockBotFromCard(card, anchor, options = {}) {
    if (DS.isFavoriteBotsPage?.() && DS.state.settings.protectFavoritesFromBlocking !== false) {
      DS.setQuickStatus?.("Favorites are protected from blocking.");
      return { ok: false, error: "favorite-protected" };
    }

    const id =
      DS.botIdFromHref?.(anchor?.href || "") || DS.chatIdFromHref(anchor?.href || "");

    const { blockedBots } = DS.state;
    if (!id) return { ok: false, error: "missing-id" };
    // Most block clicks do not need a multi-megabyte clone of the blocked list.
    // Retain the exact before/after snapshots when local undo history is on.
    const keepHistory = DS.state.settings?.enableLocalChangeHistory === true;
    const beforeBlocked = keepHistory ? JSON.parse(JSON.stringify(blockedBots)) : null;
    const wasBlockedBefore = !!DS.state.blockedBotIdSet?.has(id) || (blockedBots.ids || []).includes(id);

    if (!DS.state.blockedBotIdSet?.has(id)) {
      blockedBots.ids.push(id);
      DS.state.blockedBotIdSet?.add(id);
    }

    blockedBots.meta = blockedBots.meta || {};
    blockedBots.meta[id] = {
      ...(blockedBots.meta[id] || {}),
      ...DS.makeBotMeta({ id, card, anchor }),
      ...(!options.source || options.source === "manual" ? {manualBlocked: true} : {}),
      ...(["blocked-word", "blocked-tag"].includes(options?.source) ? {
        autoBlockedByWord: options.autoBlockedByWord === true || options.source === "blocked-word",
        autoBlockedByTag: options.autoBlockedByTag === true,
        autoBlockedWord: String(options.blockedWord || "").slice(0, 240),
        autoBlockedTag: String(options.blockedTag || "").slice(0, 240),
        autoBlockedWordRulesKey: String(options.blockedWordRulesKey || "").slice(0, 80),
        autoBlockedTagRulesKey: String(options.blockedTagRulesKey || "").slice(0, 80),
        autoBlockedAt: Date.now()
      } : {})
    };

    const blockedMeta = blockedBots.meta[id];
    const pendingBlock = DS.notePendingBotBlock?.(id, blockedMeta);
    const hideTarget = DS.getBestHideTarget?.(card) || card;

    // Leave the card visible while the save is pending. A 100-300ms pause is
    // preferable to making a failed block look successful.
    try {
      await DS.saveBlockedBots();
      if (!(await DS.confirmBotBlockStored(id))) throw new Error("Blocked bot was not found in saved storage");
      DS.finishPendingBotBlock?.(id, pendingBlock, true);
    } catch (error) {
      DS.finishPendingBotBlock?.(id, pendingBlock, false);
      // Never restore the entire old list: another rapid block may have
      // completed while this save was pending. Undo only this ID if it was new.
      if (!wasBlockedBefore) {
        DS.state.blockedBots.ids = (DS.state.blockedBots.ids || []).filter(value => value !== id);
        if (DS.state.blockedBots.meta) delete DS.state.blockedBots.meta[id];
        DS.refreshFastLookupCaches?.();
        if (hideTarget?.dataset?.dsHidden === "1" && String(hideTarget.dataset.dsReason || "").includes("blocked bot")) DS.unhideElement?.(hideTarget);
      }
      DS.updateQuickPanel?.();
      DS.setQuickStatus?.("Could not save that block. Please retry.");
      throw error;
    }

    // A recycled React card must never be hidden for the previously clicked bot.
    const liveAnchor = card?.querySelector?.("a[aria-label^='chat-with-'][href*='/chat/'], a[href*='/chat/'], a[href*='/chatbot/']");
    const liveId = DS.botIdFromHref?.(liveAnchor?.href || "") || DS.chatIdFromHref?.(liveAnchor?.href || "");
    if (liveId === id && card?.isConnected) DS.hideCard?.(card, `card:blocked bot id: ${id}`);
    DS.updateQuickPanel?.();
    if (keepHistory) {
      try {
        await DS.recordLocalChange?.(`Blocked bot: ${blockedBots.meta?.[id]?.name || id}`, { [DS.BLOCKED_BOTS_KEY]: beforeBlocked }, { [DS.BLOCKED_BOTS_KEY]: JSON.parse(JSON.stringify(DS.state.blockedBots || blockedBots)) });
      } catch {}
    }

    queueQuickDislike(blockedMeta);
    return { ok: true, id, meta: blockedMeta };
  };

  DS.markBotNotInterestedFromCard = async function markBotNotInterestedFromCard(card, anchor) {
    const id = DS.botIdFromHref?.(anchor?.href || "") || DS.chatIdFromHref(anchor?.href || "");
    if (!id) return;

    const list = DS.state.notInterestedBots;
    list.ids = list.ids || [];
    list.meta = list.meta || {};

    if (!DS.state.notInterestedBotIdSet?.has(id)) {
      list.ids.push(id);
      DS.state.notInterestedBotIdSet?.add(id);
    }

    list.meta[id] = {
      ...(list.meta[id] || {}),
      ...DS.makeBotMeta({ id, card, anchor })
    };

    await DS.saveNotInterestedBots?.();
    DS.hideCard?.(card, "card:not interested");
    DS.updateQuickPanel?.();
  };

  DS.restoreCardProfileButtons = function restoreCardProfileButtons() {
    DS.qsa('[data-ds-reason="card-ui:profile-button"]').forEach(el => {
      DS.unhideElement(el);
    });

    DS.qsa(".ds-card-block-button").forEach(button => {
      button.remove();
    });
  };

  DS.applyCardBlockButtons = function applyCardBlockButtons() {
    const token = DS.diagOperationStart?.("block-filter", "refresh");
    let scanned = 0;
    let changed = 0;
    let skipped = 0;
    const { settings } = DS.state;

    if (
      !settings.enabled ||
      !settings.replaceCardProfileWithBlockButton ||
      DS.isSingleChatPage() ||
      DS.isChatListPage() ||
      DS.isBotProfilePage() ||
      DS.isFavoriteBotsPage()
    ) {
      const before = DS.qsa?.(".ds-card-block-button")?.length || 0;
      DS.restoreCardProfileButtons();
      DS.diagOperationEnd?.(token, { scanned: before, changed: before, skipped: 0 });
      return;
    }

    const cards = DS.collectCards?.() || [];

    for (const { card, anchor } of cards) {
      scanned++;
      if (!DS.isRecommendationCardRoot?.(card)) {
        skipped++;
        continue;
      }

      const existingButton = card.querySelector(".ds-card-block-button");
      if (existingButton) {
        // Native React may reuse a card and keep our disabled X from the bot
        // previously occupying that slot. Do not make a different bot's X inert.
        const liveAnchor = card.querySelector("a[aria-label^='chat-with-'][href*='/chat/'], a[href*='/chat/'], a[href*='/chatbot/']");
        const liveId = DS.botIdFromHref?.(liveAnchor?.href || "") || DS.chatIdFromHref?.(liveAnchor?.href || "");
        if (liveId && existingButton.dataset.dsBlockBotId !== liveId) {
          existingButton.dataset.dsBlockBotId = liveId;
          existingButton.disabled = false;
        } else if (liveId && !DS.state.blockedBotIdSet?.has(liveId) &&
                   existingButton.disabled && existingButton.dataset.dsBlockInFlight !== "1") {
          existingButton.disabled = false;
        }
        if (liveId && DS.state.blockedBotIdSet?.has(liveId) && DS.pendingBlockedBotAdds?.get(liveId)?.state !== "pending") {
          const target = DS.getBestHideTarget?.(card);
          const visualClass = settings.hiddenCardMode === "dim" ? "ds-dimmed" : "ds-hidden";
          if (!(target?.dataset?.dsHidden === "1" && target.dataset.dsReason === `card:blocked bot id: ${liveId}` && target.classList.contains(visualClass))) {
            DS.hideCard?.(card, `card:blocked bot id: ${liveId}`);
          }
        }
        skipped++;
        continue;
      }

      const profileButton =
        DS.findCardProfileButton(card);

      const host =
        profileButton?.parentElement ||
        card;

      host.classList?.add("ds-card-top-right-actions");

      if (profileButton) {
        DS.unhideElement?.(profileButton);
        profileButton.classList.add("ds-card-profile-restored");
      }

      const blockButton =
        document.createElement("button");

      blockButton.type = "button";
      blockButton.className = "ds-card-block-button";
      DS.markQolOwned?.(blockButton, "block-filter");
      blockButton.setAttribute("aria-label", "Block this bot");
      blockButton.title = "Block this bot";
      blockButton.textContent = "×";
      blockButton.dataset.dsBlockBotId = DS.botIdFromHref?.(anchor?.href || "") || DS.chatIdFromHref?.(anchor?.href || "") || "";

      blockButton.addEventListener(
        "click",
        async event => {
          event.preventDefault();
          event.stopPropagation();
          event.stopImmediatePropagation();

          blockButton.disabled = true;
          blockButton.dataset.dsBlockInFlight = "1";
          blockButton.title = "Saving block…";
          blockButton.setAttribute("aria-label", "Saving block");
          // React can recycle an existing bot card without removing QoL's X.
          // Resolve the *current* anchor at click time, not the link captured
          // when the button was first created.
          const currentAnchor = card.querySelector?.("a[aria-label^='chat-with-'][href*='/chat/'], a[href*='/chat/'], a[href*='/chatbot/']");
          const clickedId = DS.botIdFromHref?.(currentAnchor?.href || "") || DS.chatIdFromHref?.(currentAnchor?.href || "");
          if (!clickedId) {
            blockButton.disabled = false;
            delete blockButton.dataset.dsBlockInFlight;
            DS.setQuickStatus?.("Could not detect that bot. Try again.");
            return;
          }
          try {
            const result = await DS.blockBotFromCard(card, currentAnchor);
            const newestAnchor = card.querySelector?.("a[aria-label^='chat-with-'][href*='/chat/'], a[href*='/chat/'], a[href*='/chatbot/']");
            const newestId = DS.botIdFromHref?.(newestAnchor?.href || "") || DS.chatIdFromHref?.(newestAnchor?.href || "");
            if (result?.ok && clickedId && newestId === clickedId) {
              // Persisted blocks remain authoritative after React remounts.
              DS.hideCard?.(card, `card:blocked bot id: ${clickedId}`);
            } else {
              blockButton.disabled = false;
            }
          } catch (error) {
            blockButton.disabled = false;
            DS.runtimeLog?.("warn", "card-block", String(error?.message || error));
          } finally {
            delete blockButton.dataset.dsBlockInFlight;
            blockButton.title = "Block this bot";
            blockButton.setAttribute("aria-label", "Block this bot");
          }
        },
        true
      );

      if (profileButton && profileButton.parentElement === host) {
        profileButton.insertAdjacentElement("afterend", blockButton);
      } else {
        host.appendChild(blockButton);
      }
      changed++;
    }
    DS.diagOperationEnd?.(token, { scanned, changed, skipped });
  };


  const DIRECT_FEEDBACK_REQUEST_EVENT = "ds-qol-character-feedback-request-v1";
  const DIRECT_FEEDBACK_RESPONSE_EVENT = "ds-qol-character-feedback-response-v1";
  const RECOMMENDATION_WORKER_PROBE_REQUEST_EVENT = "ds-qol-recommendation-worker-probe-request-v1";
  const RECOMMENDATION_WORKER_PROBE_RESPONSE_EVENT = "ds-qol-recommendation-worker-probe-response-v1";
  const RECOMBEE_PUBLIC_TOKEN_CACHE_KEY = "dsQolRecombeePublicTokenCache";
  const RECOMBEE_PUBLIC_TOKEN_CACHE_MS = 24 * 60 * 60 * 1000;
  const directFeedbackInFlight = new Map();
  const lessLikeRunDiagTokens = new Map();

  function plausiblePublicToken(value) {
    const token = String(value || "").trim();
    return token.length >= 16 && token.length <= 180 && /^[A-Za-z0-9_-]+$/.test(token) ? token : "";
  }

  async function cachedRecombeePublicToken() {
    try {
      const result = await new Promise(resolve => {
        chrome.storage.local.get([RECOMBEE_PUBLIC_TOKEN_CACHE_KEY], value => resolve(value || {}));
      });
      const cached = result?.[RECOMBEE_PUBLIC_TOKEN_CACHE_KEY] || {};
      const token = plausiblePublicToken(cached.token);
      const at = Number(cached.at || 0);
      if (!token || !at || Date.now() - at > RECOMBEE_PUBLIC_TOKEN_CACHE_MS) return "";
      return token;
    } catch {
      return "";
    }
  }

  async function rememberRecombeePublicToken(token, source = "") {
    const cleanToken = plausiblePublicToken(token);
    if (!cleanToken) return false;
    try {
      await new Promise(resolve => {
        chrome.storage.local.set({
          [RECOMBEE_PUBLIC_TOKEN_CACHE_KEY]: {
            token: cleanToken,
            at: Date.now(),
            source: String(source || "").slice(0, 80)
          }
        }, () => resolve());
      });
      return true;
    } catch {
      return false;
    }
  }

  async function clearRecombeePublicTokenCache() {
    try {
      await new Promise(resolve => chrome.storage.local.remove([RECOMBEE_PUBLIC_TOKEN_CACHE_KEY], () => resolve()));
    } catch {}
  }

  function settleRecommendationWorkerPresentation() {
    if (!DS.state.recommendationWorker) return;
    try {
      document.documentElement?.setAttribute("data-ds-qol-recommendation-worker-settled", "1");
      if (!document.getElementById("ds-qol-recommendation-worker-style")) {
        const style = document.createElement("style");
        style.id = "ds-qol-recommendation-worker-style";
        style.textContent = `
          html[data-ds-qol-recommendation-worker-settled="1"] body { overflow: hidden !important; }
          html[data-ds-qol-recommendation-worker-settled="1"] #root {
            content-visibility: hidden !important;
            contain: strict !important;
            pointer-events: none !important;
            user-select: none !important;
          }
        `;
        (document.head || document.documentElement).appendChild(style);
      }
    } catch {}
  }

  async function probeRecommendationWorker() {
    if (!DS.state.quickLessLikeWorker || !DS.state.recommendationWorker) {
      return { ok: false, ready: false, status: "not-recommendation-worker" };
    }
    try { window.DSCardTokenBridgeLoader?.ensure?.(); } catch {}
    const preferredRecombeeToken = await cachedRecombeePublicToken();
    const requestId = `worker-probe-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    return await new Promise(resolve => {
      let settled = false;
      const finish = value => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        window.removeEventListener(RECOMMENDATION_WORKER_PROBE_RESPONSE_EVENT, onResponse);
        if (value?.ready) settleRecommendationWorkerPresentation();
        resolve(value || { ok: false, ready: false, status: "worker-probe-empty" });
      };
      const onResponse = event => {
        const detail = event?.detail || {};
        if (String(detail.requestId || "") !== requestId) return;
        finish(detail);
      };
      window.addEventListener(RECOMMENDATION_WORKER_PROBE_RESPONSE_EVENT, onResponse);
      const timer = setTimeout(() => finish({
        ok: false, ready: false, status: "worker-probe-timeout",
        bridgeReady: document.documentElement?.getAttribute("data-ds-card-token-main-bridge") === "2"
      }), 9000);
      try {
        window.dispatchEvent(new CustomEvent(RECOMMENDATION_WORKER_PROBE_REQUEST_EVENT, {
          detail: { requestId, preferredRecombeeToken }
        }));
      } catch (error) {
        finish({ ok: false, ready: false, status: "worker-probe-unavailable", reason: String(error?.message || error || "") });
      }
    });
  }

  async function runDirectCharacterFeedback(message) {
    const botId = String(message?.botId || "").trim().toLowerCase();
    const mode = String(message?.mode || "").trim().toLowerCase();
    if (!/^[0-9a-f]{8}-[0-9a-f-]{20,}$/i.test(botId) || !["less-like", "dislike", "more-like"].includes(mode)) {
      return { ok: false, status: "invalid-feedback-request" };
    }

    const flightKey = `${mode}:${botId}`;
    const existing = directFeedbackInFlight.get(flightKey);
    if (existing) return existing;

    const diagKind = mode === "dislike" ? "quick-dislike" : "quick-less-like";
    const successStatus = mode === "dislike" ? "disliked" : mode === "more-like" ? "more-liked" : "less-liked";
    const operation = DS.diagOperationStart?.(diagKind, "direct-api", { botId, mode });
    const availabilityNetwork = DS.diagNetworkStart?.(diagKind, "GET", `https://prod.nd-api.com/v2/characters/${botId}`, { phase: "availability-preflight", botId });
    const ratingNetwork = message?.eventOnly === true ? null : DS.diagNetworkStart?.(diagKind, "POST", "https://client-rapi-ca-east.recombee.com/spicychat-prod/ratings/", { phase: "rating", botId });
    const eventNetwork = mode === "dislike" ? DS.diagNetworkStart?.(diagKind, "POST", "https://prod.nd-api.com/event", { phase: "character-rating-event", botId }) : null;
    const work = (async () => {
      try { window.DSCardTokenBridgeLoader?.ensure?.(); } catch {}
      const preferredRecombeeToken = await cachedRecombeePublicToken();
      const requestId = `feedback-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
      const result = await new Promise(resolve => {
        let settled = false;
        const finish = value => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          window.removeEventListener(DIRECT_FEEDBACK_RESPONSE_EVENT, onResponse);
          resolve(value);
        };
        const onResponse = event => {
          const detail = event?.detail || {};
          if (String(detail.requestId || "") !== requestId) return;
          finish(detail);
        };
        window.addEventListener(DIRECT_FEEDBACK_RESPONSE_EVENT, onResponse);
        // Token discovery can lazily inspect SpicyChat's own cached JS bundles.
        // Give that one direct attempt enough time to finish; the background
        // worker deliberately will not fan out to another tab after a timeout.
        const timer = setTimeout(() => finish({
          ok: false,
          status: "direct-feedback-timeout",
          stage: "isolated-bridge-timeout",
          reason: "Timed out waiting for the MAIN-world feedback result; request completion is ambiguous.",
          requestSent: true,
          networkAttempts: 1,
          retryable: false,
          networkAmbiguous: true,
          throttleSignal: "timeout"
        }), 45000);
        try {
          window.dispatchEvent(new CustomEvent(DIRECT_FEEDBACK_REQUEST_EVENT, {
            detail: { requestId, botId, mode, eventOnly: message?.eventOnly === true, preferredRecombeeToken }
          }));
        } catch (error) {
          finish({ ok: false, status: "direct-feedback-unavailable", error: String(error?.message || error || ""), requestSent: false, networkAttempts: 0 });
        }
      });
      if (result?.ok && result?.publicToken) {
        await rememberRecombeePublicToken(result.publicToken, result.tokenSource || "less-like-success");
      } else if (preferredRecombeeToken && result?.status === "recombee-request-failed") {
        await clearRecombeePublicTokenCache();
      }

      DS.diagOperationEnd?.(operation, {
        scanned: 1,
        changed: result?.ok && result?.status === successStatus ? 1 : 0,
        skipped: result?.ok && result?.status !== successStatus ? 1 : 0,
        status: result?.status || "unknown",
        botId,
        executor: result?.executor || "direct-recombee-api",
        stage: result?.stage || "",
        httpStatus: Number(result?.httpStatus || 0),
        tokenAttempts: Number(result?.tokenAttempts || 0),
        networkAttempts: Number(result?.networkAttempts || 0),
        availabilityNetworkAttempts: Number(result?.availabilityNetworkAttempts || 0),
        availabilityConfirmed: !!result?.availabilityConfirmed,
        tokenSource: String(result?.tokenSource || ""),
        requestSent: !!result?.requestSent,
        nativeEventConfirmed: result?.nativeEventConfirmed === true,
        eventHttpStatus: Number(result?.eventHttpStatus || 0),
        retryable: !!result?.retryable,
        retryAfterMs: Number(result?.retryAfterMs || 0),
        throttleSignal: String(result?.throttleSignal || ""),
        networkAmbiguous: !!result?.networkAmbiguous,
        availabilityMs: Number(result?.availabilityMs || 0),
        userLookupMs: Number(result?.userLookupMs || 0),
        ratingMs: Number(result?.ratingMs || 0),
        elapsedMs: Number(result?.elapsedMs || 0)
      });
      DS.diagNetworkEnd?.(availabilityNetwork, {
        status: Number(result?.availabilityHttpStatus || result?.httpStatus || 0),
        ok: !!result?.availabilityConfirmed,
        outcome: result?.availabilityConfirmed ? "confirmed" : String(result?.stage || result?.status || "unknown")
      });
      if (ratingNetwork) DS.diagNetworkEnd?.(ratingNetwork, {
        status: Number(result?.ratingHttpStatus || (result?.requestSent ? result?.httpStatus : 0) || 0),
        ok: Number(result?.ratingHttpStatus || 0) >= 200 && Number(result?.ratingHttpStatus || 0) < 300,
        outcome: result?.requestSent ? "rating-submitted" : "not-sent"
      });
      if (eventNetwork) DS.diagNetworkEnd?.(eventNetwork, {
        status: Number(result?.eventHttpStatus || 0),
        ok: result?.nativeEventConfirmed === true,
        outcome: result?.nativeEventConfirmed === true ? "native-dislike-confirmed" : "event-unconfirmed"
      });
      return result;
    })();

    directFeedbackInFlight.set(flightKey, work);
    try {
      return await work;
    } finally {
      if (directFeedbackInFlight.get(flightKey) === work) directFeedbackInFlight.delete(flightKey);
    }
  }

  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message?.type === "DS_GET_PAGE_INFO") {
      const path = String(location.pathname || "");
      const isSingleChatPage = !!DS.isSingleChatPage();
      const isBotProfilePage = !!DS.isBotProfilePage?.();
      const botPage = isSingleChatPage || isBotProfilePage;
      sendResponse({
        ok: true,
        path,
        isSingleChatPage,
        isBotProfilePage,
        isChatListPage: !!DS.isChatListPage?.(),
        isChatbotEditor: /^\/chatbot\/(?:edit\/[^/]+|[^/]+\/edit)(?:\/|$)/i.test(path),
        isLorebookEditor: /^\/lorebook\/(?:edit\/[^/]+|[^/]+\/edit)(?:\/|$)/i.test(path),
        isLorebookEntriesPage: /^\/lorebook\/[^/]+\/entries(?:\/|$)/i.test(path),
        botName: botPage ? DS.getCurrentBotName() : "",
        botId: botPage ? (DS.botIdFromHref?.(location.href) || DS.chatIdFromHref?.(location.href) || null) : null,
        chatId: isSingleChatPage ? DS.chatIdFromHref(location.href) : null
      });

      return false;
    }

    if (message?.type === "DS_BLOCK_CURRENT_BOT") {
      DS.blockCurrentBot().then(sendResponse);
      return true;
    }

    if (message?.type === "DS_QUICK_LESS_LIKE_WORKER_READY") {
      probeRecommendationWorker().then(sendResponse);
      return true;
    }

    if (message?.type === "DS_QUICK_LESS_LIKE_TIMING") {
      const timing = message?.timing && typeof message.timing === "object" ? message.timing : {};
      const token = DS.diagOperationStart?.("quick-less-like", "bulk-item-timing", { botId: String(message?.botId || "") });
      DS.diagOperationEnd?.(token, {
        scanned: 1,
        changed: String(timing.status || "") === "less-liked" ? 1 : 0,
        skipped: 0,
        errors: ["less-liked", "unavailable", "already-handled"].includes(String(timing.status || "")) ? 0 : 1,
        outcome: String(timing.status || "unknown"),
        configuredDelayMs: Number(timing.configuredDelayMs || 0),
        itemBeforeDelayMs: Number(timing.itemBeforeDelayMs || 0),
        workerReadyMs: Number(timing.workerReadyMs || 0),
        coordinatorWaitMs: Number(timing.coordinatorWaitMs || 0),
        feedbackMs: Number(timing.feedbackMs || 0),
        availabilityMs: Number(timing.availabilityMs || 0),
        userLookupMs: Number(timing.userLookupMs || 0),
        ratingMs: Number(timing.ratingMs || 0),
        requestElapsedMs: Number(timing.requestElapsedMs || 0),
        historyPersistMs: Number(timing.historyPersistMs || 0),
        backgroundTotalMs: Number(timing.backgroundTotalMs || timing.totalMs || 0),
        totalMs: Number(timing.totalMs || timing.itemBeforeDelayMs || 0),
        networkAttempts: Number(timing.networkAttempts || 0),
        currentIntervalMs: Number(timing.currentIntervalMs || 0),
        pacingState: String(timing.pacingState || ""),
        recentMedianRequestMs: Number(timing.recentMedianRequestMs || 0),
        retries: Number(timing.retries || 0),
        http429: Number(timing.http429 || 0),
        http5xx: Number(timing.http5xx || 0)
      });
      sendResponse({ ok: true });
      return false;
    }

    if (message?.type === "DS_QUICK_LESS_LIKE_RUN_TIMING") {
      const runId = String(message?.runId || "");
      const phase = String(message?.phase || "");
      const timing = message?.timing && typeof message.timing === "object" ? message.timing : {};
      const meta = message?.meta && typeof message.meta === "object" ? message.meta : {};
      if (phase === "start") {
        const token = DS.diagOperationStart?.("quick-less-like", "bulk-run", { runId, ...meta, ...timing });
        if (token && runId) lessLikeRunDiagTokens.set(runId, token);
      } else if (phase === "end") {
        const token = lessLikeRunDiagTokens.get(runId) || null;
        if (runId) lessLikeRunDiagTokens.delete(runId);
        DS.diagOperationEnd?.(token, {
          scanned: Number(meta.processed || 0),
          changed: Number(meta.sent || 0),
          skipped: Number(meta.unavailable || 0),
          errors: Number(meta.failed || 0),
          outcome: meta.stopped ? "stopped" : "completed",
          totalRunMs: Number(timing.totalRunMs || 0),
          currentIntervalMs: Number(timing.currentIntervalMs || 0),
          recentMedianRequestMs: Number(timing.recentMedianRequestMs || 0),
          ...meta
        });
      }
      sendResponse({ ok: true });
      return false;
    }

    if (message?.type === "DS_DIRECT_CHARACTER_FEEDBACK") {
      runDirectCharacterFeedback(message).then(sendResponse);
      return true;
    }

    if (message?.type === "DS_QUICK_DISLIKE_NAVIGATE") {
      navigateQuickDislikeWorker(message).then(sendResponse);
      return true;
    }

    if (message?.type === "DS_QUICK_DISLIKE_READY") {
      sendResponse(quickDislikeReadiness(message));
      return false;
    }
    if (message?.type === "DS_QUICK_DISLIKE_RESULT") {
      const identity = dislikeWorkerIdentity(message);
      sendResponse(identity && dislikeJob?.jobId === identity.jobId ? dislikeJob.result || null : null);
      return false;
    }
    if (message?.type === "DS_QUICK_DISLIKE_RUN") {
      const identity = dislikeWorkerIdentity(message);
      if (!identity || message.documentId !== dislikeDocumentId) {
        sendResponse({ok:false,status:"worker-identity-mismatch",requestSent:false});
        return false;
      }
      if (!dislikeJob) {
        const job = dislikeJob = {jobId:identity.jobId,result:null};
        job.promise = runQuickDislikeWorker(message).then(result => (job.result = result)).catch(() =>
          (job.result = {...identity,ok:false,status:"native-rating-helper-exception",requestSent:true}));
      }
      if (dislikeJob.jobId !== identity.jobId) {
        sendResponse({ok:false,status:"worker-identity-mismatch",requestSent:false});
        return false;
      }
      dislikeJob.promise.then(sendResponse);
      return true;
    }

    if (message?.type === "DS_QUICK_LESS_LIKE_NAVIGATE") {
      navigateQuickLessLikeWorker(message).then(sendResponse);
      return true;
    }

    if (message?.type === "DS_QUICK_LESS_LIKE_RUN") {
      runQuickLessLikeWorker().then(sendResponse);
      return true;
    }

    return false;
  });
})();
}
