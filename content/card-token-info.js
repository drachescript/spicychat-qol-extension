if (!window.__DSQ_TAB_GATE__?.paused) {
(() => {
  "use strict";

  const DS = window.DragonScriptQoL;
  if (!DS) return;

  const CACHE_KEY = "cardGreetingTokenCache";
  const CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
  const RETRY_AFTER_MS = 45 * 1000;
  const MAX_CACHE_ENTRIES = 700;
  const MAX_PROFILE_BYTES = 2_500_000;
  const MAX_CONCURRENT = 2;
  const MAIN_REQUEST_EVENT = "ds-qol-card-token-request-v2";
  const MAIN_RESPONSE_EVENT = "ds-qol-card-token-response-v2";
  const HISTORY_REQUEST_EVENT = "ds-qol-chat-history-request-v1";
  const HISTORY_RESPONSE_EVENT = "ds-qol-chat-history-response-v1";
  const CONVERSATION_LIST_REQUEST_EVENT = "ds-qol-conversation-list-request-v1";
  const CONVERSATION_LIST_RESPONSE_EVENT = "ds-qol-conversation-list-response-v1";
  const LOREBOOK_REQUEST_EVENT = "ds-qol-lorebook-request-v1";
  const LOREBOOK_RESPONSE_EVENT = "ds-qol-lorebook-response-v1";
  const MAIN_BRIDGE_TIMEOUT_MS = 8200;
  const LOREBOOK_BRIDGE_TIMEOUT_MS = 16500;
  const MAIN_BRIDGE_FAILURE_LIMIT = 2;
  const MAIN_BRIDGE_COOLDOWN_MS = 5 * 60 * 1000;
  const BOT_LINK_RE = /\/(?:chat|chatbot)\/([0-9a-f-]{20,})(?:[/?#]|$)/i;
  const CARD_SELECTOR = "div.relative.group.rounded-xl,article,[data-testid*='ChatbotCard'],[data-testid*='CharacterCard']";

  const state = {
    cacheLoaded: false,
    cacheLoadPromise: null,
    cache: {},
    cacheWriteTimer: null,
    inFlight: new Map(),
    failedAt: new Map(),
    failureReason: new Map(),
    queue: [],
    queued: new Set(),
    active: 0,
    observer: null,
    auth: null,
    authCheckedAt: 0,
    mainBridgeFailures: 0,
    mainBridgeDisabledUntil: 0,
    mainBridgeRoute: "",
    characterAuthRejectedUntil: 0
  };

  function settings() {
    return DS.state?.settings || DS.DEFAULT_SETTINGS || {};
  }

  function enabled() {
    const cfg = settings();
    return !!cfg.enabled && !!cfg.showCardGreetingTokenInfo;
  }

  function cleanText(value) {
    return String(value || "")
      .replace(/\u00a0/g, " ")
      .replace(/[ \t]+/g, " ")
      .replace(/\n{3,}/g, "\n\n")
      .trim();
  }

  function estimateTokens(text) {
    const source = cleanText(text);
    if (!source) return null;
    // This is only an estimate. Mixing word pieces with character length is a bit
    // closer than a plain characters/4 guess for short, punctuation-heavy RP.
    const words = source.match(/[\p{L}\p{N}_]+|[^\s\p{L}\p{N}_]/gu) || [];
    const charEstimate = source.length / 4;
    const pieceEstimate = words.reduce((sum, part) => {
      if (/^[\p{L}\p{N}_]+$/u.test(part)) return sum + Math.max(1, part.length / 4.2);
      return sum + 0.55;
    }, 0);
    return Math.max(1, Math.round((charEstimate + pieceEstimate) / 2));
  }

  function chromeGet(keys) {
    return new Promise(resolve => {
      let settled = false;
      const done = result => { if (settled) return; settled = true; resolve(result || {}); };
      try {
        const pending = chrome.storage.local.get(keys, result => {
          try { if (chrome.runtime?.lastError) return done({}); } catch {}
          done(result);
        });
        if (pending && typeof pending.then === "function") pending.then(done, () => done({}));
      } catch { done({}); }
    });
  }

  function chromeSet(payload) {
    return new Promise(resolve => {
      let settled = false;
      const done = () => { if (settled) return; settled = true; resolve(); };
      try {
        const pending = chrome.storage.local.set(payload, done);
        if (pending && typeof pending.then === "function") pending.then(done, done);
      } catch { done(); }
    });
  }

  function runtimeMessage(message) {
    return new Promise(resolve => {
      let settled = false;
      const done = reply => { if (settled) return; settled = true; resolve(reply ?? null); };
      try {
        const pending = chrome.runtime.sendMessage(message, response => {
          try { if (chrome.runtime?.lastError) return done(null); } catch {}
          done(response);
        });
        if (pending && typeof pending.then === "function") pending.then(done, () => done(null));
      } catch { done(null); }
    });
  }

  function resetMainBridgeCircuitIfNeeded() {
    const route = String(location.pathname || "");
    if (state.mainBridgeRoute === route) return;
    state.mainBridgeRoute = route;
    state.mainBridgeFailures = 0;
    state.mainBridgeDisabledUntil = 0;
  }

  function mainBridgeCircuitOpen() {
    resetMainBridgeCircuitIfNeeded();
    return Date.now() < Number(state.mainBridgeDisabledUntil || 0);
  }

  function mainBridgeHasCapturedAuth() {
    return document.documentElement?.getAttribute("data-ds-card-token-main-auth") === "1";
  }

  function noteCharacterAuthRejected() {
    state.auth = null;
    state.authCheckedAt = Date.now();
    state.characterAuthRejectedUntil = Date.now() + 60 * 1000;
    const perf = DS.state.runtimePerformance || (DS.state.runtimePerformance = {});
    perf.cardTokenAuthCircuitTrips = Number(perf.cardTokenAuthCircuitTrips || 0) + 1;
  }

  function characterAuthCircuitOpen() {
    if (mainBridgeHasCapturedAuth()) {
      state.characterAuthRejectedUntil = 0;
      return false;
    }
    return Date.now() < Number(state.characterAuthRejectedUntil || 0);
  }

  function skipCharacterApi(reason) {
    const perf = DS.state.runtimePerformance || (DS.state.runtimePerformance = {});
    perf.cardTokenAuthSkips = Number(perf.cardTokenAuthSkips || 0) + 1;
    throw new Error(reason);
  }

  function noteMainBridgeResult(status) {
    resetMainBridgeCircuitIfNeeded();
    const value = String(status || "");
    if (value === "success") {
      state.mainBridgeFailures = 0;
      state.mainBridgeDisabledUntil = 0;
      return;
    }
    if (!["bridge-timeout", "bridge-unavailable", "bridge-dispatch-failure"].includes(value)) return;
    state.mainBridgeFailures += 1;
    if (state.mainBridgeFailures >= MAIN_BRIDGE_FAILURE_LIMIT) {
      state.mainBridgeDisabledUntil = Date.now() + MAIN_BRIDGE_COOLDOWN_MS;
      const perf = DS.state.runtimePerformance || (DS.state.runtimePerformance = {});
      perf.cardTokenMainCircuitTrips = Number(perf.cardTokenMainCircuitTrips || 0) + 1;
      perf.cardTokenMainCircuitUntil = state.mainBridgeDisabledUntil;
    }
  }

  // Firefox cannot read object-valued CustomEvent detail created in the page:
  // awaiting such a reply throws "Permission denied to access property 'then'".
  // The page bridge in this package always accepts JSON requests and answers
  // "-json" requests with JSON, so Firefox uses JSON even before the bridge's
  // json-reads marker is visible. Other browsers keep object replies.
  function useJsonReads() {
    return /Firefox\//i.test(navigator.userAgent||'') || typeof globalThis.browser?.runtime?.getBrowserInfo === 'function';
  }
  function readId(id) { return useJsonReads()?id+'-json':id; }
  function bridgePayload(detail) { return String(detail?.requestId||'').endsWith('-json')?JSON.stringify(detail):detail; }
  function bridgeResponse(event) {
    try { const value=event?.detail; return (typeof value==='string'?JSON.parse(value):value)||null; } catch { return null; }
  }
  function waitForMainBridge(timeoutMs = 1400) {
    if (document.documentElement?.getAttribute("data-ds-card-token-main-bridge") === "2") return Promise.resolve(true);
    return new Promise(resolve => {
      let done = false;
      const finish = value => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        window.removeEventListener("ds-qol-card-token-bridge-ready-v2", onReady);
        resolve(!!value);
      };
      const onReady = () => finish(true);
      const timer = setTimeout(() => finish(document.documentElement?.getAttribute("data-ds-card-token-main-bridge") === "2"), timeoutMs);
      window.addEventListener("ds-qol-card-token-bridge-ready-v2", onReady, { once: true });
    });
  }

  async function mainWorldCharacterRequest(botId, auth) {
    if (mainBridgeCircuitOpen()) {
      const perf = DS.state.runtimePerformance || (DS.state.runtimePerformance = {});
      perf.cardTokenMainCircuitSkips = Number(perf.cardTokenMainCircuitSkips || 0) + 1;
      throw new Error("main-world character bridge circuit open");
    }
    const ready = await waitForMainBridge();
    if (!ready) {
      noteMainBridgeResult("bridge-unavailable");
      throw new Error("main-world character bridge unavailable");
    }
    const requestId = readId(`dsct-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`);
    const response = await new Promise(resolve => {
      let settled = false;
      const finish = value => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        window.removeEventListener(MAIN_RESPONSE_EVENT, onResponse);
        resolve(value || null);
      };
      const onResponse = event => {
        const detail=bridgeResponse(event);
        if (String(detail?.requestId || "") !== requestId) return;
        finish(detail);
      };
      const timer = setTimeout(() => finish({ ok: false, status: "bridge-timeout", elapsedMs: MAIN_BRIDGE_TIMEOUT_MS }), MAIN_BRIDGE_TIMEOUT_MS + 500);
      window.addEventListener(MAIN_RESPONSE_EVENT, onResponse);
      try {
        window.dispatchEvent(new CustomEvent(MAIN_REQUEST_EVENT, {
          detail: bridgePayload({
            requestId,
            botId,
            authToken: auth?.token || "",
            guestUserId: auth?.guest || "",
            authSource: auth?.source || "none"
          })
        }));
      } catch {
        finish({ ok: false, status: "bridge-dispatch-failure" });
      }
    });
    noteMainBridgeResult(response?.ok ? "success" : String(response?.status || "failed"));
    runtimeMessage({
      type: "DS_CARD_TOKEN_BRIDGE_DIAG",
      status: response?.ok ? "success" : String(response?.status || "failed"),
      httpStatus: Number(response?.httpStatus || 0),
      elapsedMs: Number(response?.elapsedMs || 0),
      authProvided: !!response?.authProvided,
      authSource: String(response?.authSource || "none")
    });
    if (!response) throw new Error("main-world character bridge did not respond");
    if (!response.ok) {
      const suffix = response.httpStatus ? ` HTTP ${response.httpStatus}` : "";
      const error = new Error(`main-world character API ${response.status || "failed"}${suffix}`);
      error.httpStatus = Number(response.httpStatus || 0);
      error.authProvided = !!response.authProvided;
      error.authSource = String(response.authSource || "none");
      error.bridgeStatus = String(response.status || "failed");
      throw error;
    }
    state.characterAuthRejectedUntil = 0;
    return response.data;
  }

  async function mainWorldLorebookRequest(lorebookId, auth, lastSortPriority = 0, lastEntryId = "") {
    try { window.DSCardTokenBridgeLoader?.ensure?.(); } catch {}
    const ready = await waitForMainBridge(2200);
    if (!ready) throw new Error("main-world Lorebook bridge unavailable");

    const requestId = readId(`dslb-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`);
    const response = await new Promise(resolve => {
      let settled = false;
      const finish = value => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        window.removeEventListener(LOREBOOK_RESPONSE_EVENT, onResponse);
        resolve(value || null);
      };
      const onResponse = event => {
        const detail=bridgeResponse(event);
        if (String(detail?.requestId || "") !== requestId) return;
        finish(detail);
      };
      const timer = setTimeout(() => finish({ ok: false, status: "bridge-timeout", elapsedMs: LOREBOOK_BRIDGE_TIMEOUT_MS }), LOREBOOK_BRIDGE_TIMEOUT_MS + 700);
      window.addEventListener(LOREBOOK_RESPONSE_EVENT, onResponse);
      try {
        window.dispatchEvent(new CustomEvent(LOREBOOK_REQUEST_EVENT, {
          detail: bridgePayload({
            requestId,
            lorebookId,
            lastSortPriority: Number.isFinite(Number(lastSortPriority)) ? Number(lastSortPriority) : 0,
            lastEntryId,
            authToken: auth?.token || "",
            guestUserId: auth?.guest || "",
            authSource: auth?.source || "none"
          })
        }));
      } catch {
        finish({ ok: false, status: "bridge-dispatch-failure" });
      }
    });

    if (!response) throw new Error("main-world Lorebook bridge did not respond");
    if (!response.ok) {
      const suffix = response.httpStatus ? ` HTTP ${response.httpStatus}` : "";
      const error = new Error(`main-world Lorebook API ${response.status || "failed"}${suffix}`);
      error.httpStatus = Number(response.httpStatus || 0);
      error.authProvided = !!response.authProvided;
      error.authSource = String(response.authSource || "none");
      error.bridgeStatus = String(response.status || "failed");
      error.authRefreshes = Number(response.authRefreshes || 0);
      throw error;
    }
    return response;
  }

  async function ensureCache() {
    if (state.cacheLoaded) return;
    if (state.cacheLoadPromise) return state.cacheLoadPromise;

    // Do not mark the cache as loaded until the storage read has actually
    // finished. Several listing refreshes can run very close together on
    // SpicyChat. The old code let later runs continue against an empty cache
    // while the first storage read was still pending; a freshly fetched token
    // result could then be overwritten by that late storage read and the card
    // would visibly fall back to "Token info: loading…".
    state.cacheLoadPromise = (async () => {
      const result = await chromeGet([CACHE_KEY]);
      const raw = result?.[CACHE_KEY];
      const stored = raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};

      // If anything managed to populate the in-memory cache while storage was
      // loading, keep the newer in-memory values.
      state.cache = { ...stored, ...(state.cache || {}) };
      state.cacheLoaded = true;
    })().finally(() => {
      state.cacheLoadPromise = null;
    });

    return state.cacheLoadPromise;
  }

  function normalizedCacheEntry(raw) {
    if (typeof raw === "number" && Number.isFinite(raw)) {
      return { greetingTokens: Math.max(0, Math.round(raw)), updatedAt: 0, legacy: true };
    }
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
    const fields = raw.fields && typeof raw.fields === "object" ? raw.fields : {};
    const n = value => Number.isFinite(Number(value)) ? Math.max(0, Math.round(Number(value))) : null;
    return {
      greetingTokens: n(raw.greetingTokens ?? raw.greeting ?? raw.tokens ?? fields.greetingTokens),
      descriptionTokens: n(raw.descriptionTokens ?? fields.descriptionTokens),
      personalityTokens: n(raw.personalityTokens ?? raw.definitionTokens ?? fields.personalityTokens),
      scenarioTokens: n(raw.scenarioTokens ?? fields.scenarioTokens),
      examplesTokens: n(raw.examplesTokens ?? raw.exampleDialogueTokens ?? fields.examplesTokens),
      combinedTokens: n(raw.combinedTokens ?? raw.totalTokens ?? fields.combinedTokens),
      updatedAt: Number(raw.updatedAt || raw.savedAt || raw.fetchedAt || 0) || 0,
      source: String(raw.source || "cache")
    };
  }

  function scheduleCacheWrite() {
    clearTimeout(state.cacheWriteTimer);
    state.cacheWriteTimer = setTimeout(async () => {
      state.cacheWriteTimer = null;
      const entries = Object.entries(state.cache || {});
      if (entries.length > MAX_CACHE_ENTRIES) {
        entries.sort((a, b) => Number(normalizedCacheEntry(b[1])?.updatedAt || 0) - Number(normalizedCacheEntry(a[1])?.updatedAt || 0));
        state.cache = Object.fromEntries(entries.slice(0, MAX_CACHE_ENTRIES));
      }
      await chromeSet({ [CACHE_KEY]: state.cache });
    }, 650);
  }

  function botIdFromHref(href) {
    return (String(href || "").match(BOT_LINK_RE)?.[1] || "").toLowerCase();
  }

  function cardBotId(card) {
    if (!(card instanceof Element)) return "";
    for (const anchor of card.querySelectorAll("a[href*='/chat/'],a[href*='/chatbot/']")) {
      const id = botIdFromHref(anchor.getAttribute("href") || anchor.href);
      if (id) return id;
    }
    return "";
  }

  function cardFromAnchor(anchor) {
    if (!(anchor instanceof Element)) return null;
    const id = botIdFromHref(anchor.getAttribute("href") || anchor.href);
    if (!id) return null;
    let card = anchor.closest(CARD_SELECTOR);
    if (card && cardBotId(card) === id) return card;
    let node = anchor.parentElement;
    for (let depth = 0; node && depth < 8; depth += 1, node = node.parentElement) {
      if (cardBotId(node) !== id) continue;
      if (node.querySelector("img") && node.querySelector("a[aria-label^='chat-with-'],a[href*='/chatbot/']")) card = node;
    }
    return card;
  }

  function listingCards() {
    const out = new Map();
    document.querySelectorAll("a[href*='/chat/'],a[href*='/chatbot/']").forEach(anchor => {
      const id = botIdFromHref(anchor.getAttribute("href") || anchor.href);
      if (!id || out.has(id)) return;
      const card = cardFromAnchor(anchor);
      if (card) out.set(id, card);
    });
    return [...out.values()];
  }

  function descriptionFromCard(card) {
    if (!(card instanceof Element)) return "";
    const known = card.querySelector("[data-ds-description-signature]")?.getAttribute("data-ds-description-signature");
    if (known) return cleanText(known);
    const title = card.querySelector("a[aria-label^='chat-with-'][title]")?.getAttribute("title") || "";
    const candidates = [...card.querySelectorAll("p")]
      .map(node => cleanText(node.textContent))
      .filter(text => text && text !== title && !/^@/.test(text) && !/^\d+(?:\.\d+)?[kmb]?$/i.test(text));
    return candidates.find(text => text.length >= 8) || "";
  }

  function archiveMetaFromCard(card, botId) {
    if (!(card instanceof Element)) return { profileUrl: `https://spicychat.ai/chatbot/${botId}` };
    const chat = card.querySelector("a[aria-label^='chat-with-'],a[href*='/chat/']");
    const profile = card.querySelector("a[aria-label='character-info'],a[href*='/chatbot/']");
    const name = cleanText(chat?.getAttribute("title") || chat?.getAttribute("aria-label")?.replace(/^chat-with-/i, "") || "");
    const image = String(card.querySelector("img")?.getAttribute("src") || "").trim();
    const creator = [...card.querySelectorAll("p,span,a")].map(node => cleanText(node.textContent)).find(text => /^@[^\s]+/.test(text)) || "";
    return {
      name, creator, image,
      profileUrl: String(profile?.getAttribute("href") || `https://spicychat.ai/chatbot/${botId}`),
      source: "Card token data"
    };
  }

  function desiredFields() {
    const cfg = settings();
    return {
      greeting: cfg.cardTokenShowGreeting !== false,
      personality: !!cfg.cardTokenShowPersonality,
      scenario: !!cfg.cardTokenShowScenario,
      examples: !!cfg.cardTokenShowExamples
    };
  }

  function cacheHasDesired(entry, wanted) {
    if (!entry) return false;
    if (wanted.greeting && entry.greetingTokens == null) return false;
    if (wanted.personality && entry.personalityTokens == null) return false;
    if (wanted.scenario && entry.scenarioTokens == null) return false;
    if (wanted.examples && entry.examplesTokens == null) return false;
    if (entry.legacy && (wanted.personality || wanted.scenario || wanted.examples)) return false;
    return true;
  }

  function freshEnough(entry) {
    if (!entry) return false;
    if (entry.legacy) return true;
    return entry.updatedAt > 0 && Date.now() - entry.updatedAt < CACHE_TTL_MS;
  }

  function decodeJsonString(raw) {
    try { return JSON.parse(`"${raw}"`); } catch { return String(raw || "").replace(/\\n/g, "\n").replace(/\\"/g, '"').replace(/\\\\/g, "\\"); }
  }

  function rawJsonField(html, keys) {
    for (const key of keys) {
      const safe = key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const re = new RegExp(`"${safe}"\\s*:\\s*"((?:\\\\.|[^"\\\\])*)"`, "i");
      const match = html.match(re);
      if (match?.[1]) {
        const value = cleanText(decodeJsonString(match[1]));
        if (value) return value;
      }
    }
    return "";
  }

  function deepFindCharacterFields(root, botId) {
    const seen = new Set();
    const stack = [root];
    let best = null;
    let bestScore = -1;
    const get = (obj, keys) => {
      for (const key of keys) {
        const value = obj?.[key];
        if (typeof value === "string" && cleanText(value)) return cleanText(value);
      }
      return "";
    };
    while (stack.length) {
      const value = stack.pop();
      if (!value || typeof value !== "object" || seen.has(value)) continue;
      seen.add(value);
      if (Array.isArray(value)) {
        for (const child of value) if (child && typeof child === "object") stack.push(child);
        continue;
      }
      const id = String(value.id || value.uuid || value.character_id || value.characterId || value.chatbot_id || value.chatbotId || "").toLowerCase();
      const fields = {
        greeting: get(value, ["greeting", "first_message", "firstMessage", "initial_message", "initialMessage"]),
        description: get(value, ["description", "title", "short_description", "shortDescription"]),
        personality: get(value, ["personality", "definition", "persona", "background", "system_prompt", "systemPrompt"]),
        scenario: get(value, ["scenario", "context"]),
        examples: get(value, ["example_dialogue", "exampleDialogue", "example_dialogues", "exampleDialogues", "mes_example"])
      };
      const score = Object.values(fields).filter(Boolean).length * 2 + (id && id === botId ? 20 : 0) + (fields.greeting ? 4 : 0);
      if (score > bestScore) {
        bestScore = score;
        best = fields;
      }
      for (const child of Object.values(value)) if (child && typeof child === "object") stack.push(child);
    }
    return bestScore >= 4 ? best : null;
  }

  function extractFromScripts(doc, botId) {
    let best = null;
    for (const script of doc.querySelectorAll("script")) {
      const text = script.textContent || "";
      if (!text || text.length > MAX_PROFILE_BYTES) continue;
      if (!/(greeting|first_message|firstMessage|personality|scenario)/i.test(text)) continue;
      try {
        const parsed = JSON.parse(text);
        const fields = deepFindCharacterFields(parsed, botId);
        if (fields?.greeting) return fields;
        if (fields) best = fields;
      } catch {}
    }
    return best;
  }

  function sectionText(doc, labels) {
    const normalizedLabels = labels.map(x => x.toLowerCase());
    const nodes = [...doc.querySelectorAll("h1,h2,h3,h4,h5,h6,label,p,span,div")];
    for (const label of nodes) {
      const own = cleanText(label.textContent).toLowerCase();
      if (!normalizedLabels.includes(own)) continue;
      const candidates = [];
      if (label.nextElementSibling) candidates.push(label.nextElementSibling);
      let parent = label.parentElement;
      for (let depth = 0; parent && depth < 3; depth += 1, parent = parent.parentElement) {
        for (const child of parent.children || []) if (child !== label && !child.contains(label)) candidates.push(child);
      }
      for (const node of candidates) {
        const text = cleanText(node.textContent);
        if (!text || normalizedLabels.includes(text.toLowerCase())) continue;
        if (/^(show more|show less|copy|edit|suggest tag)$/i.test(text)) continue;
        if (text.length >= 2 && text.length <= 120000) return text;
      }
    }
    return "";
  }

  function looksLikeJwt(value) {
    return typeof value === "string" && /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(value.trim());
  }

  function jwtExpiryMs(token) {
    try {
      const body = String(token || "").split(".")[1] || "";
      const padded = body.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((body.length + 3) % 4);
      const payload = JSON.parse(atob(padded));
      return Number(payload?.exp || 0) * 1000;
    } catch {
      return 0;
    }
  }

  function findFirstJwtInObject(value, depth = 0) {
    if (depth > 7 || value == null) return "";
    if (typeof value === "string") return looksLikeJwt(value) ? value.trim() : "";
    if (Array.isArray(value)) {
      for (const item of value) {
        const hit = findFirstJwtInObject(item, depth + 1);
        if (hit) return hit;
      }
      return "";
    }
    if (typeof value === "object") {
      for (const item of Object.values(value)) {
        const hit = findFirstJwtInObject(item, depth + 1);
        if (hit) return hit;
      }
    }
    return "";
  }

  function scanStorageForJwt(store) {
    const hits = [];
    try {
      for (let i = 0; i < store.length; i += 1) {
        const key = store.key(i);
        if (!key) continue;
        let raw = "";
        try { raw = store.getItem(key) || ""; } catch { continue; }
        if (!raw) continue;
        if (looksLikeJwt(raw)) hits.push(raw.trim());
        if ((raw.startsWith("{") && raw.endsWith("}")) || (raw.startsWith("[") && raw.endsWith("]"))) {
          try {
            const hit = findFirstJwtInObject(JSON.parse(raw));
            if (hit) hits.push(hit);
          } catch {}
        }
      }
    } catch {}
    return hits;
  }

  async function discoverFirebaseIndexedDbToken() {
    if (!globalThis.indexedDB) return "";
    const openDb = name => new Promise(resolve => {
      let settled = false;
      try {
        const req = indexedDB.open(name);
        const finish = value => { if (!settled) { settled = true; resolve(value || null); } };
        const timer = setTimeout(() => finish(null), 1400);
        req.onsuccess = () => { clearTimeout(timer); finish(req.result || null); };
        req.onerror = () => { clearTimeout(timer); finish(null); };
        req.onblocked = () => { clearTimeout(timer); finish(null); };
      } catch { resolve(null); }
    });
    const db = await openDb("firebaseLocalStorageDb");
    if (!db) return "";
    try {
      const storeName = db.objectStoreNames.contains("firebaseLocalStorage")
        ? "firebaseLocalStorage"
        : [...db.objectStoreNames].find(name => /firebase/i.test(name));
      if (!storeName) return "";
      const values = await new Promise(resolve => {
        try {
          const tx = db.transaction(storeName, "readonly");
          const store = tx.objectStore(storeName);
          if (typeof store.getAll === "function") {
            const req = store.getAll();
            req.onsuccess = () => resolve(Array.isArray(req.result) ? req.result : []);
            req.onerror = () => resolve([]);
          } else {
            const out = [];
            const req = store.openCursor();
            req.onsuccess = () => {
              const cursor = req.result;
              if (!cursor) return resolve(out);
              out.push(cursor.value);
              cursor.continue();
            };
            req.onerror = () => resolve(out);
          }
        } catch { resolve([]); }
      });
      const tokens = values.map(value => findFirstJwtInObject(value)).filter(Boolean).filter(token => {
        const expiry = jwtExpiryMs(token);
        return !expiry || expiry > Date.now() + 5000;
      });
      return tokens.sort((a, b) => b.length - a.length)[0] || "";
    } finally {
      try { db.close(); } catch {}
    }
  }

  function discoverGuestUserId() {
    const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    const keys = ["guest_userid", "guestUserId", "x-guest-userid", "nd_guest_userid", "spicychat_guest_userid"];
    for (const key of keys) {
      for (const store of [localStorage, sessionStorage]) {
        try {
          const value = String(store.getItem(key) || "").trim();
          if (uuid.test(value)) return value;
        } catch {}
      }
    }
    return "";
  }

  async function discoverSpicychatAuth(force = false) {
    if (!force && state.auth && Date.now() - state.authCheckedAt < 30000) return state.auth;
    state.authCheckedAt = Date.now();
    const storageTokens = [...scanStorageForJwt(localStorage), ...scanStorageForJwt(sessionStorage)]
      .filter(Boolean)
      .filter((token, index, all) => all.indexOf(token) === index)
      .filter(token => {
        const expiry = jwtExpiryMs(token);
        return !expiry || expiry > Date.now() + 5000;
      })
      .sort((a, b) => b.length - a.length);
    let token = storageTokens[0] || "";
    let source = token ? "storage" : "none";
    if (!token) {
      token = await discoverFirebaseIndexedDbToken();
      if (token) source = "indexeddb";
    }
    state.auth = { token, guest: discoverGuestUserId(), source };
    return state.auth;
  }

  DS.fetchLorebookArchiveData = async function fetchLorebookArchiveData(lorebookId, forceAuth = false, options = {}) {
    const id = cleanText(lorebookId).toLowerCase();
    if (!/^[0-9a-f]{8}-[0-9a-f-]{20,}$/i.test(id)) {
      const error = new Error("Invalid Lorebook UUID.");
      error.httpStatus = 0;
      throw error;
    }

    try { window.DSCardTokenBridgeLoader?.ensure?.(); } catch {}
    let auth = await discoverSpicychatAuth(forceAuth);

    // Give the document-start MAIN bridge time to observe SpicyChat's own
    // working Authorization header. Never send a direct Lorebook request
    // anonymously: current SpicyChat returns 403 for view=live without it.
    if (!auth?.token && !mainBridgeHasCapturedAuth()) {
      try { options?.onAuthWait?.(); } catch {}
      await waitForMainBridgeCapturedAuth(Math.min(20000, Math.max(6500, Number(options?.authWaitMs)||0)));
      if (!mainBridgeHasCapturedAuth() && !auth?.token) auth = await discoverSpicychatAuth(true);
    }
    if (!auth?.token && !mainBridgeHasCapturedAuth()) {
      const error = new Error("Lorebook API auth unavailable; waiting for authenticated SpicyChat traffic.");
      error.status = "auth-unavailable";
      error.bridgeStatus = "auth-unavailable";
      error.httpStatus = 0;
      error.authProvided = false;
      error.authSource = String(auth?.source || "none");
      throw error;
    }

    const lastSortPriority = Number.isFinite(Number(options?.lastSortPriority)) ? Number(options.lastSortPriority) : 0;
    const lastEntryId = String(options?.lastEntryId || "").trim();
    if (lastEntryId && !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(lastEntryId)) throw Error("Invalid Lorebook entry cursor");
    const cursorQuery = lastEntryId ? `&lastEntryId=${encodeURIComponent(lastEntryId)}` : "";
    const net = DS.diagNetworkStart?.(
      "lorebook-status",
      "GET",
      `https://prod.nd-api.com/lorebooks/${id}?sortBy=priority&lastSortPriority=${encodeURIComponent(lastSortPriority)}${cursorQuery}&view=live`,
      { transport: "main-world-auth" }
    );
    try {
      const response = await mainWorldLorebookRequest(id, auth, lastSortPriority, lastEntryId);
      DS.diagNetworkEnd?.(net, {
        status: Number(response?.httpStatus || 200),
        ok: true,
        outcome: "recovery-copy-success",
        authSource: String(response?.authSource || "none")
      });
      return response;
    } catch (error) {
      DS.diagNetworkEnd?.(net, {
        status: Number(error?.httpStatus || 0),
        ok: false,
        outcome: error?.bridgeStatus || (error?.name === "AbortError" ? "timeout" : "recovery-copy-failed"),
        authSource: String(error?.authSource || auth?.source || "none")
      });
      throw error;
    }
  };

  function definitionVisibleFromCard(card) {
    if (!(card instanceof Element)) return false;
    const profile = card.querySelector("a[aria-label='character-info'],a[href*='/chatbot/']");
    if (!profile) return false;
    const tooltip = profile.closest?.("[data-tooltip-content]")?.getAttribute?.("data-tooltip-content") || "";
    if (/definition visible/i.test(tooltip)) return true;
    const marker = profile.querySelector?.("[class*='bg-purple']");
    return !!marker;
  }

  function desiredFieldsForCard(card) {
    const wanted = desiredFields();
    // SpicyChat marks cards whose full definition is publicly visible. If that
    // marker is absent, Greeting is the only field we should expect to resolve.
    // This avoids showing fake/unavailable Personality/Scenario/Examples chips
    // and stops repeatedly retrying fields the listing does not expose.
    if (!definitionVisibleFromCard(card)) {
      return {
        greeting: wanted.greeting,
        personality: false,
        scenario: false,
        examples: false
      };
    }
    return wanted;
  }

  function fieldsFromApiCharacter(sc, allowDefinition = false) {
    const value = sc && typeof sc === "object" ? sc : {};
    return {
      greeting: cleanText(value.greeting || value.first_message || value.firstMessage || ""),
      description: cleanText(value.title || value.description || value.short_description || value.shortDescription || ""),
      // Personality/scenario/examples are intentionally ignored unless the
      // listing itself shows SpicyChat's purple expanded-profile indicator.
      // This keeps the token helper from surfacing definition fields the
      // creator chose not to expose publicly.
      personality: allowDefinition ? cleanText(value.persona || value.personality || value.definition || "") : "",
      scenario: allowDefinition ? cleanText(value.scenario || "") : "",
      examples: allowDefinition ? cleanText(value.dialogue || value.example_dialogue || value.exampleDialogue || value.example_dialogues || value.exampleDialogues || "") : ""
    };
  }

  function publicMetadataFromApiCharacter(sc) {
    const value = sc && typeof sc === "object" ? sc : {};
    const creatorValue = value.creator_username || value.creatorUsername || value.creator_name || value.creatorName || value.author || value.creator || "";
    const creator = typeof creatorValue === "string"
      ? creatorValue
      : (creatorValue?.username || creatorValue?.name || creatorValue?.handle || "");
    const tagsValue = value.tags || value.tag_names || value.tagNames || value.categories || [];
    const tags = Array.isArray(tagsValue)
      ? [...new Set(tagsValue.map(tag => cleanText(typeof tag === "string" ? tag : tag?.name || tag?.label || tag?.title || "")).filter(Boolean))].join(", ")
      : cleanText(tagsValue);
    return {
      publicLorebooks: [...new Map([value.lorebook,...(Array.isArray(value.lorebooks)?value.lorebooks:[])].filter(b=>b&&typeof b==="object"&&String(b.visibility||"").toLowerCase()==="public").map(b=>({id:String(b.id||b.lorebook_id||b.lorebookId||"").toLowerCase(),name:cleanText(b.name||b.title||"Public Lorebook")})).filter(b=>/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(b.id)).map(b=>[b.id,b])).values()].slice(0,20),
      characterId: cleanText(value.id || value.uuid || value.character_id || value.characterId || value.chatbot_id || value.chatbotId || ""),
      name: cleanText(value.name || value.character_name || value.characterName || value.chatbot_name || value.chatbotName || ""),
      title: cleanText(value.title || value.subtitle || value.headline || ""),
      description: cleanText(value.description || value.short_description || value.shortDescription || value.title || ""),
      creator: cleanText(creator),
      image: cleanText(value.avatar || value.avatar_url || value.avatarUrl || value.image || value.image_url || value.imageUrl || value.thumbnail || ""),
      tags,
      visibility: cleanText(value.visibility || value.privacy || value.publish_status || value.publishStatus || "")
    };
  }

  function characterPayload(data) {
    if (!data || typeof data !== "object") return null;
    const direct = data?.data && typeof data.data === "object" ? data.data : data;

    // Keep wrapper-level metadata when SpicyChat nests the character itself
    // under `data`/`character`. Some current responses put owner definition
    // fields on the nested object while timestamps and other public metadata
    // remain on an outer wrapper. Returning only the nested object silently
    // dropped that metadata from fresh My Creations backups.
    const withWrapperMetadata = value => {
      if (!value || typeof value !== "object" || value === data) return value;
      const merged = { ...data };
      if (direct && typeof direct === "object" && direct !== data && direct !== value) Object.assign(merged, direct);
      Object.assign(merged, value);
      return merged;
    };

    if (direct?.greeting || direct?.persona || direct?.name || direct?.id) return withWrapperMetadata(direct);
    // Be defensive about wrapper changes (for example { data: { character: ... } }).
    const seen = new Set();
    const stack = [direct];
    while (stack.length) {
      const value = stack.pop();
      if (!value || typeof value !== "object" || seen.has(value)) continue;
      seen.add(value);
      if (!Array.isArray(value) && (value.greeting || value.first_message || value.firstMessage) && (value.id || value.name || value.persona || value.title)) return withWrapperMetadata(value);
      for (const child of Object.values(value)) if (child && typeof child === "object") stack.push(child);
    }
    return withWrapperMetadata(direct);
  }

  function previewFieldsFromApiCharacter(sc, botId, card) {
    const meta = publicMetadataFromApiCharacter(sc);
    if (String(meta.characterId).toLowerCase() !== botId) throw new Error("Character identity could not be verified");
    const visibility = String(meta.visibility).toLowerCase();
    if (!["public", "published"].includes(visibility)) throw new Error("Public visibility could not be verified");
    // Definition access must be positively indicated by the native card. An
    // owner-only or hidden-definition field in a response is not permission.
    const profile = card?.querySelector?.("a[aria-label='character-info'],a[href*='/chatbot/']");
    const marker = profile?.closest?.("[data-tooltip-content]")?.getAttribute("data-tooltip-content") || "";
    const explicitlyPublic = /^(?:character )?definition visible(?: publicly)?$/i.test(marker.trim());
    const explicitPrivate = [sc?.definition_visible, sc?.definitionVisible, sc?.show_definition, sc?.showDefinition].some(v => v === false);
    const definitionAllowed = visibility === "public" && !explicitPrivate && explicitlyPublic;
    const plain = value => typeof value === "string" ? value : "";
    const alternatives = sc?.alternative_greetings ?? sc?.alternativeGreetings ?? sc?.alternate_greetings;
    const greeting = plain(sc?.greeting ?? sc?.first_message ?? sc?.firstMessage);
    const fields = fieldsFromApiCharacter(sc, definitionAllowed);
    // Keep newlines/formatting, do not interpret returned text as HTML.
    const publicAttachment = value => {
      if (!value || typeof value !== "object" || String(value.visibility || "").toLowerCase() !== "public") return "";
      return plain(value.name || value.title);
    };
    return { ...meta, greeting, alternatives: Array.isArray(alternatives) ? alternatives.slice(0, 30).map(v => plain(typeof v === "string" ? v : v?.greeting ?? v?.text)).filter(Boolean) : [],
      personality: definitionAllowed ? plain(sc.persona ?? sc.personality ?? sc.definition) : "",
      scenario: definitionAllowed ? plain(sc.scenario) : "",
      examples: definitionAllowed ? plain(sc.dialogue ?? sc.example_dialogue ?? sc.exampleDialogue ?? sc.example_dialogues ?? sc.exampleDialogues) : "",
      definitionAllowed, lorebook: publicAttachment(sc.lorebook), rulebook: publicAttachment(sc.rulebook),
      description: meta.description || fields.description };
  }

  function strictPersonaRuleFields(sc) {
    const fields = {characterId:publicMetadataFromApiCharacter(sc).characterId};
    const textFields={name:sc?.name ?? sc?.character_name ?? sc?.characterName, title:sc?.title ?? sc?.subtitle ?? sc?.headline, description:sc?.description ?? sc?.short_description ?? sc?.shortDescription ?? sc?.title};
    for (const [key,text] of Object.entries(textFields)) if (typeof text === 'string') fields[key] = text;
    const tags=sc?.tags ?? sc?.tag_names ?? sc?.tagNames ?? sc?.categories;
    if (typeof tags==='string') fields.tags=tags;
    else if (Array.isArray(tags) && tags.every(tag=>typeof tag==='string'||typeof(tag?.name??tag?.label??tag?.title)==='string')) fields.tags=tags.map(tag=>typeof tag==='string'?tag:tag.name??tag.label??tag.title);
    return fields;
  }
  async function fetchProfileApi(botId, card, forceAuth = false, includePublicMeta = false, requireGreeting = true, preview = false, ruleMetadataOnly = false) {
    const auth = await discoverSpicychatAuth(forceAuth);
    let mainError = null;

    // A character request without either a discovered token or auth already
    // captured from SpicyChat's own MAIN-world traffic predictably returns 401
    // on current SpicyChat. Go straight to the profile-HTML fallback instead of
    // generating a failed API request for every visible card.
    if (characterAuthCircuitOpen()) {
      skipCharacterApi("character API auth cooldown active; using profile fallback");
    }
    if (!auth?.token && !mainBridgeHasCapturedAuth()) {
      skipCharacterApi("character API auth unavailable; using profile fallback");
    }

    const mainNet = DS.diagNetworkStart?.("card-token-info", "GET", `https://prod.nd-api.com/v2/characters/${botId}`, { transport: "main-world" });
    try {
      const data = await mainWorldCharacterRequest(botId, auth);
      const sc = characterPayload(data);
      if (!sc || typeof sc !== "object") throw new Error("main-world character API returned no character data");
      const fields = fieldsFromApiCharacter(sc, definitionVisibleFromCard(card));
      if (requireGreeting && !fields.greeting) throw new Error("main-world character API returned no greeting");
      DS.diagNetworkEnd?.(mainNet, { status: 200, ok: true, outcome: "main-world-success" });
      if (preview) {
        try { return previewFieldsFromApiCharacter(sc, botId, card); }
        catch { return null; }
      }
      if (ruleMetadataOnly) return strictPersonaRuleFields(sc);
      return includePublicMeta ? { ...fields, ...publicMetadataFromApiCharacter(sc) } : fields;
    } catch (error) {
      DS.diagNetworkEnd?.(mainNet, { status: Number(error?.httpStatus || 0), ok: false, outcome: error?.name === "AbortError" ? "timeout" : "main-world-failed" });
      mainError = error;
      if (Number(error?.httpStatus || 0) === 401) {
        noteCharacterAuthRejected();
        throw error;
      }
    }

    if (preview) throw mainError || new Error("Public preview unavailable");

    // The background worker cannot reuse a MAIN-world-only captured token. If
    // no explicit token was found, another fetch would just repeat the failure.
    if (!auth?.token) {
      const perf = DS.state.runtimePerformance || (DS.state.runtimePerformance = {});
      perf.cardTokenBackgroundAuthSkips = Number(perf.cardTokenBackgroundAuthSkips || 0) + 1;
      throw new Error(`${String(mainError?.message || mainError || "main-world API unavailable")}; background fallback skipped because no reusable auth was available`);
    }

    const backgroundNet = DS.diagNetworkStart?.("card-token-info", "GET", `https://prod.nd-api.com/v2/characters/${botId}`, { transport: "background" });
    const response = await runtimeMessage({
      type: "DS_CARD_TOKEN_FETCH",
      botId,
      authToken: auth.token,
      guestUserId: auth?.guest || "",
      authSource: auth?.source || "none"
    });
    DS.diagNetworkEnd?.(backgroundNet, { status: Number(response?.httpStatus || 0), ok: response?.ok === true, outcome: String(response?.status || (response?.ok ? "success" : "no-response")) });
    if (!response) throw new Error(`${String(mainError?.message || mainError || "main-world API unavailable")}; background worker did not respond`);
    if (!response.ok) {
      if (Number(response.httpStatus || 0) === 401) noteCharacterAuthRejected();
      const suffix = response.httpStatus ? ` HTTP ${response.httpStatus}` : "";
      const error = new Error(`${String(mainError?.message || mainError || "main-world API unavailable")}; background character API ${response.status || "failed"}${suffix}`);
      error.httpStatus = Number(response.httpStatus || mainError?.httpStatus || 0);
      error.bridgeStatus = String(response.status || "failed");
      throw error;
    }
    state.characterAuthRejectedUntil = 0;
    const sc = characterPayload(response.data);
    if (!sc || typeof sc !== "object") throw new Error("character API returned no character data");
    const fields = fieldsFromApiCharacter(sc, definitionVisibleFromCard(card));
    if (requireGreeting && !fields.greeting) throw new Error("character API returned no greeting");
    if (preview) { try { return previewFieldsFromApiCharacter(sc, botId, card); } catch { return null; } }
    if (ruleMetadataOnly) return strictPersonaRuleFields(sc);
    return includePublicMeta ? { ...fields, ...publicMetadataFromApiCharacter(sc) } : fields;
  }

  DS.fetchQuickBotPreview = async function(botId, card, anchor) {
    const id = String(botId || "").toLowerCase();
    if (!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(id) ||
        !DS.state?.settings?.enabled || !DS.state.settings.showQuickBotPreview ||
        DS.canStartForegroundWork?.() === false || DS.isChatListPage?.() ||
        (DS.isMyCreationsPage?.() && !card?.querySelector?.('button[aria-label="Public" i]')) ||
        !card?.isConnected || !anchor?.isConnected || !card.contains(anchor) ||
        DS.botIdFromHref?.(anchor.href)?.toLowerCase() !== id) return null;
    const route = location.href, owner = DS.foregroundWorkToken?.();
    try { window.DSCardTokenBridgeLoader?.ensure?.(); } catch {}
    const result = await fetchProfileApi(id, card, false, true, false, true);
    if (location.href !== route || !DS.state.settings?.enabled || !DS.state.settings.showQuickBotPreview ||
        DS.foregroundWorkCurrent?.(owner) === false ||
        (DS.isMyCreationsPage?.() && !card.querySelector('button[aria-label="Public" i]')) || !card.isConnected || !anchor.isConnected || !card.contains(anchor) ||
        DS.botIdFromHref?.(anchor.href)?.toLowerCase() !== id) return null;
    return result;
  };

  // Shared public-data helper for Local Bot Archive. This deliberately uses
  // the same already-working character request path as token estimates, but
  // with no card definition marker so only universally accessible fields
  // (notably Greeting + public description/title) are returned.
  DS.fetchPublicCharacterFields = async function fetchPublicCharacterFields(botId) {
    const id = String(botId || "").trim().toLowerCase();
    if (!id) return null;
    // Public bot backups may need the Greeting even when token chips are off.
    // Only start the page bridge when this request actually needs it.
    try { window.DSCardTokenBridgeLoader?.ensure?.(); } catch {}
    return fetchProfileApi(id, null);
  };

  DS.fetchPublicCharacterFieldsDetailed = async function fetchPublicCharacterFieldsDetailed(botId, {ruleMetadataOnly=false} = {}) {
    const id = String(botId || "").trim().toLowerCase();
    if (!id) return { ok: false, status: "invalid-id", httpStatus: 0, fields: null };
    try { window.DSCardTokenBridgeLoader?.ensure?.(); } catch {}

    const attempt = async forceAuth => {
      try {
        const fields = await fetchProfileApi(id, null, forceAuth, true, false, false, ruleMetadataOnly);
        const returnedId = String(fields?.characterId || "").trim().toLowerCase();
        if (returnedId && returnedId !== id) {
          return { ok: false, status: "id-mismatch", httpStatus: 200, fields: null, reason: "Character API returned a different character ID." };
        }
        const signalKeys = ["name", "title", "description", "greeting", "creator", "image", "tags", "visibility"];
        const hasCharacterSignal = signalKeys.some(key => {
          const value = fields?.[key];
          return Array.isArray(value) ? value.length > 0 : !!String(value || "").trim();
        });
        if (!hasCharacterSignal && !(ruleMetadataOnly && returnedId === id && Object.keys(fields || {}).length > 1)) {
          return { ok: false, status: "api-empty", httpStatus: 200, fields: {}, reason: "Character API returned HTTP 200 with an empty character object." };
        }
        if (!returnedId) return { ok: false, status: "identity-unverified", httpStatus: 200, fields: null, reason: "Character API returned fields but no verifiable character ID." };
        return { ok: true, status: "available", httpStatus: 200, fields: fields || {}, reason: "Character API returned live bot data." };
      } catch (error) {
        const message = String(error?.message || error || "");
        const match = message.match(/HTTP\s+(\d{3})/i);
        const httpStatus = Number(error?.httpStatus || match?.[1] || 0);
        return { ok: false, status: "failed", httpStatus, fields: null, reason: message.slice(0, 300) };
      }
    };

    let result = await attempt(false);
    if (!result.ok && result.httpStatus === 401) result = await attempt(true);
    if (result.ok || ["id-mismatch", "identity-unverified", "api-empty"].includes(result.status)) return result;
    if ([404, 410].includes(result.httpStatus)) return { ...result, status: "unavailable" };
    if (result.httpStatus === 403) return { ...result, status: "restricted" };
    if (result.httpStatus === 429) return { ...result, status: "rate-limited" };
    const reason = String(result.reason || "");
    if (result.httpStatus === 401 || /auth(?:entication)?[^.;]{0,30}(?:unavailable|not ready)|no reusable auth/i.test(reason)) {
      return { ...result, status: "auth-unavailable" };
    }
    if (/bridge[^.;]{0,30}(?:unavailable|timeout|not ready)/i.test(reason)) {
      return { ...result, status: "api-bridge-not-ready" };
    }
    return { ...result, status: "unknown" };
  };


  async function mainWorldChatHistoryRequest(characterId, conversationId, { limit = 50, lastId = "" } = {}) {
    try { window.DSCardTokenBridgeLoader?.ensure?.(); } catch {}
    const ready = await waitForMainBridge(/Firefox\//i.test(navigator.userAgent||"") ? 6000 : 2200);
    if (!ready) throw Object.assign(new Error("main-world chat history bridge unavailable"),{status:"bridge-unavailable"});

    const requestOnce = async (forceAuth, previousIsolatedToken = null) => {
      const auth = await discoverSpicychatAuth(forceAuth);
      const isolatedToken = String(auth?.token || "");

      // Do not fire the exact same unauthenticated/stale request twice. The
      // first v0.2.17 stress capture showed two identical 401s because a forced
      // auth lookup found nothing newer. A newly captured MAIN-world token still
      // gets a retry because the bridge can use it without exposing it here.
      if (forceAuth && previousIsolatedToken !== null && !mainBridgeHasCapturedAuth() && isolatedToken === previousIsolatedToken) {
        return {
          ok: false,
          status: isolatedToken ? "auth-unchanged" : "auth-unavailable",
          httpStatus: 401,
          elapsedMs: 0,
          authProvided: !!isolatedToken,
          authSource: auth?.source || "none",
          authRefreshes: 0,
          authRetrySkipped: true,
          __isolatedToken: isolatedToken
        };
      }

      const requestId = readId(`dsch-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`);
      const response = await new Promise(resolve => {
        let settled = false, acknowledged = false;
        const ackEvent = 'ds-qol-chat-history-ack-v1';
        const onAck = event => { if (bridgeResponse(event)?.requestId === requestId) acknowledged = true; };
        const finish = value => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          window.removeEventListener(HISTORY_RESPONSE_EVENT, onResponse);
          window.removeEventListener(ackEvent, onAck);
          resolve(value || null);
        };
        const onResponse = event => {
          const detail=bridgeResponse(event);
          if (String(detail?.requestId || "") !== requestId) return;
          finish(detail);
        };
        const timer = setTimeout(
          () => finish({ ok: false, status: document.documentElement?.getAttribute('data-ds-chat-history-ack') === '1' ? (acknowledged ? 'bridge-response-timeout' : 'bridge-request-not-acknowledged') : 'bridge-timeout', elapsedMs: 45000 }),
          45000
        );
        window.addEventListener(HISTORY_RESPONSE_EVENT, onResponse);
        window.addEventListener(ackEvent, onAck);
        try {
          window.dispatchEvent(new CustomEvent(HISTORY_REQUEST_EVENT, {
            detail: bridgePayload({
              requestId,
              characterId,
              conversationId: conversationId || "",
              lastId: lastId || "",
              limit,
              authToken: isolatedToken,
              guestUserId: auth?.guest || "",
              authSource: auth?.source || "none"
            })
          }));
        } catch {
          finish({ ok: false, status: "bridge-dispatch-failure" });
        }
      });
      return { ...(response || {}), __isolatedToken: isolatedToken };
    };

    let response = await requestOnce(false);
    const firstIsolatedToken = String(response?.__isolatedToken || "");
    let authRefreshes = Number(response?.authRefreshes || 0);

    // Force one fresh auth lookup on 401, but only send another network request
    // when that lookup actually produced different auth or the MAIN-world bridge
    // captured SpicyChat's live Authorization header in the meantime.
    if (!response?.ok && Number(response?.httpStatus || 0) === 401) {
      state.auth = null;
      state.authCheckedAt = 0;
      const retried = await requestOnce(true, firstIsolatedToken);
      authRefreshes += 1 + Number(retried?.authRefreshes || 0);
      response = retried;
    }

    if (response && Object.prototype.hasOwnProperty.call(response, "__isolatedToken")) {
      response = { ...response };
      delete response.__isolatedToken;
    }

    const perf = DS.state.runtimePerformance || (DS.state.runtimePerformance = {});
    perf.chatHistoryApiRequests = Number(perf.chatHistoryApiRequests || 0) + 1;
    perf.chatHistoryApiLastMs = Number(response?.elapsedMs || 0);
    perf.chatHistoryApiLastStatus = String(response?.status || "no-response");
    perf.chatHistoryApiAuthRefreshes = Number(perf.chatHistoryApiAuthRefreshes || 0) + authRefreshes;

    if (!response?.ok) {
      const suffix = response?.httpStatus ? ` HTTP ${response.httpStatus}` : "";
      const error = new Error(`chat history API ${response?.status || "failed"}${suffix}`);
      error.status = response?.status || "failed";
      error.httpStatus = Number(response?.httpStatus || 0);
      error.retryAfterMs = Number(response?.retryAfterMs || 0);
      error.authRefreshes = authRefreshes;
      throw error;
    }
    return { ...response, authRefreshes };
  }

  DS.fetchChatHistoryPage = async function fetchChatHistoryPage(characterId, conversationId, options = {}) {
    const character = String(characterId || "").trim().toLowerCase();
    const conversation = String(conversationId || "").trim().toLowerCase();
    if (!character) throw new Error("character id missing");
    return mainWorldChatHistoryRequest(character, conversation, options);
  };

  // Shared manual history reader: coalesce identical overlapping calls and
  // briefly cache pages in memory. Nothing is persisted; never cache failures.
  // Very short freshness for page one so regenerated replies aren't hidden.
  const historyPageCache = new Map();
  const historyPagePending = new Map();
  let historyExpiryTimer;
  function sweepHistoryPages(){
    clearTimeout(historyExpiryTimer);
    const now=Date.now();let next=Infinity;
    for(const [k,page] of historyPageCache){
      if(page.expiresAt<=now)historyPageCache.delete(k);
      else next=Math.min(next,page.expiresAt);
    }
    if(Number.isFinite(next))historyExpiryTimer=setTimeout(sweepHistoryPages,Math.max(1,next-now));
  }
  window.addEventListener("pagehide",()=>{clearTimeout(historyExpiryTimer);historyPageCache.clear();});
  DS.fetchChatHistoryPageShared = async function fetchChatHistoryPageShared(characterId, conversationId, options = {}) {
    const character = String(characterId || "").trim().toLowerCase();
    const conversation = String(conversationId || "").trim().toLowerCase();
    const cursor = String(options?.lastId || "").trim();
    const limit = Math.max(1, Math.min(200, Number(options?.limit) || 100));
    const key = `${character}|${conversation}|${limit}|${cursor}`;
    const fresh = options?.forceRefresh === true;
    const cached = historyPageCache.get(key);
    if (!fresh && cached && cached.expiresAt > Date.now()) return cached.response;
    if (historyPagePending.has(key)) return historyPagePending.get(key);
    const { forceRefresh: _fresh, ...requestOptions } = options || {};
    const promise = DS.fetchChatHistoryPage(character, conversation, { ...requestOptions, limit, lastId: cursor })
      .then(response => {
        if (response?.ok === false) return response;
        historyPageCache.delete(key);
        historyPageCache.set(key, { response, expiresAt: Date.now() + (cursor ? 90_000 : 10_000) });
        while (historyPageCache.size > 4) historyPageCache.delete(historyPageCache.keys().next().value);
        sweepHistoryPages();
        return response;
      }).finally(() => { historyPagePending.delete(key); });
    historyPagePending.set(key, promise);
    return promise;
  };

  async function waitForMainBridgeCapturedAuth(timeoutMs = 5000) {
    if (mainBridgeHasCapturedAuth()) return true;
    return new Promise(resolve => {
      let done = false;
      const finish = value => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        window.removeEventListener("ds-qol-card-token-auth-captured-v1", onCaptured);
        resolve(!!value);
      };
      const onCaptured = () => {
        if (mainBridgeHasCapturedAuth()) finish(true);
      };
      const timer = setTimeout(() => finish(mainBridgeHasCapturedAuth()), Math.max(0, Number(timeoutMs) || 0));
      window.addEventListener("ds-qol-card-token-auth-captured-v1", onCaptured);
    });
  }

  async function mainWorldConversationListRequest({ limit = 25, lastId = "", botId = "", expectedAccountId = "" } = {}) {
    const scopedBot = String(botId || "").trim().toLowerCase();
    if (scopedBot && (!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(scopedBot) ||
        location.pathname !== '/chats' ||
        new URLSearchParams(location.search).get('ds-research-export') !== '1')) {
      throw new Error('Per-bot conversation discovery is only available in Research Export');
    }
    try { window.DSCardTokenBridgeLoader?.ensure?.(); } catch {}
    const ready = await waitForMainBridge(3000);
    if (!ready) throw new Error("main-world conversation list bridge unavailable");

    // The Chats page makes its own authenticated conversation request during
    // startup. Give the document-start MAIN bridge a short chance to capture
    // that exact working bearer token before QoL creates its first API page.
    // This avoids falling back to DOM Load More just because isolated-world
    // storage cannot see SpicyChat's in-memory auth token.
    // A usable isolated session already suffices. Do not add a five-second
    // captured-auth wait to every page when the site's native request was missed.
    if (!mainBridgeHasCapturedAuth()) {
      const fallback=await discoverSpicychatAuth(false);
      if (!fallback?.token && !fallback?.guest) await waitForMainBridgeCapturedAuth(5000);
    }

    const requestOnce = async (forceAuth, previousIsolatedToken = null) => {
      const auth = await discoverSpicychatAuth(forceAuth);
      const isolatedToken = String(auth?.token || "");

      if (forceAuth && previousIsolatedToken !== null && !mainBridgeHasCapturedAuth() && isolatedToken === previousIsolatedToken) {
        return {
          ok: false,
          status: isolatedToken ? "auth-unchanged" : "auth-unavailable",
          httpStatus: 401,
          elapsedMs: 0,
          authProvided: !!isolatedToken,
          authSource: auth?.source || "none",
          __isolatedToken: isolatedToken
        };
      }

      const requestId = readId(`dscl-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`);
      const response = await new Promise(resolve => {
        let settled = false, acknowledged=false;
        const ackEvent="ds-qol-conversation-list-ack-v1";
        const onAck=event=>{if(bridgeResponse(event)?.requestId===requestId)acknowledged=true;};
        const finish = value => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          window.removeEventListener(CONVERSATION_LIST_RESPONSE_EVENT, onResponse);
          window.removeEventListener(ackEvent,onAck);
          resolve(value || null);
        };
        const onResponse = event => {
          const detail=bridgeResponse(event);
          if (String(detail?.requestId || "") !== requestId) return;
          finish(detail);
        };
        const timer = setTimeout(
          () => finish({ ok: false, status: document.documentElement?.getAttribute("data-ds-card-token-json-reads")==="1"?(acknowledged?"bridge-response-timeout":"bridge-request-not-acknowledged"):"bridge-timeout", elapsedMs: 26000 }),
          26500
        );
        window.addEventListener(CONVERSATION_LIST_RESPONSE_EVENT, onResponse);
        window.addEventListener(ackEvent,onAck);
        try {
          window.dispatchEvent(new CustomEvent(CONVERSATION_LIST_REQUEST_EVENT, {
            detail: bridgePayload({
              requestId,
              lastId: String(lastId || "").trim().toLowerCase(),
              botId: scopedBot,
              expectedAccountId: String(expectedAccountId || ""),
              limit: Math.max(1, Math.min(100, Number(limit) || 25)),
              authToken: isolatedToken,
              guestUserId: auth?.guest || "",
              authSource: auth?.source || "none"
            })
          }));
        } catch {
          finish({ ok: false, status: "bridge-dispatch-failure" });
        }
      });
      return { ...(response || {}), __isolatedToken: isolatedToken };
    };

    let response = await requestOnce(false);
    const firstIsolatedToken = String(response?.__isolatedToken || "");
    if (!expectedAccountId && !response?.ok && Number(response?.httpStatus || 0) === 401) {
      state.auth = null;
      state.authCheckedAt = 0;
      response = await requestOnce(true, firstIsolatedToken);
    }

    if (response && Object.prototype.hasOwnProperty.call(response, "__isolatedToken")) {
      response = { ...response };
      delete response.__isolatedToken;
    }

    const perf = DS.state.runtimePerformance || (DS.state.runtimePerformance = {});
    perf.chatListApiRequests = Number(perf.chatListApiRequests || 0) + 1;
    perf.chatListApiLastMs = Number(response?.elapsedMs || 0);
    perf.chatListApiLastStatus = String(response?.status || "no-response");

    if (!response?.ok) {
      const suffix = response?.httpStatus ? ` HTTP ${response.httpStatus}` : "";
      const error = new Error(`conversation list API ${response?.status || "failed"}${suffix}`);
      error.status = response?.status || "failed";
      error.httpStatus = Number(response?.httpStatus || 0);
      throw error;
    }
    return response;
  }

  DS.fetchConversationListPage = async function fetchConversationListPage(options = {}) {
    return mainWorldConversationListRequest(options);
  };

  // Explicit Research or current-chat export Memory reader. Uses the captured MAIN-world session
  // already serving Chat Export, without weakening the statistics-only probe.
  DS.researchReadConversationMemories = async (conversationId, runId, lastId = '', scope = 'research') => {
    const id = String(conversationId || '').toLowerCase();
    const cursor = String(lastId || '').trim().toLowerCase();
    const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
    if (cursor && (!cursor.startsWith(id + '.') || !uuid.test(cursor.slice(id.length + 1))))
      return {ok:false,status:'invalid-memory-cursor'};
    if (!uuid.test(id)) return {ok:false,status:'invalid-conversation-id'};
    const path = location.pathname;
    const routeAllowed = () => {
      if (scope === 'chat-export') { const parts=location.pathname.split('/').filter(Boolean); return location.pathname===path && parts.at(-3)==='chat' && uuid.test(parts.at(-2)||'') && parts.at(-1)?.toLowerCase()===id; }
      return scope === 'research' && location.pathname === '/chats' && new URLSearchParams(location.search).get('ds-research-export') === '1';
    };
    if (!routeAllowed()) return {ok:false,status:'export-route-changed'};
    try {window.DSCardTokenBridgeLoader?.ensure?.();} catch {}
    if (!await waitForMainBridge(3000)) return {ok:false,status:'bridge-unavailable'};
    if (!mainBridgeHasCapturedAuth()) await waitForMainBridgeCapturedAuth(4500);
    if (!mainBridgeHasCapturedAuth()) return {ok:false,status:'auth-unavailable'};
    if (!routeAllowed()) return {ok:false,status:'export-route-changed'};
    const requestId = readId(`dsrm-${Date.now().toString(36)}-${Math.random().toString(36).slice(2,12)}`);
    const requestEvent = 'ds-qol-research-memory-request-v1';
    const responseEvent = 'ds-qol-research-memory-response-v1';
    return await new Promise(resolve => {
      let settled = false;
      const finish = value => {
        if (settled) return;
        settled=true;clearTimeout(timer);window.removeEventListener(responseEvent,onResponse);
        resolve(value || {ok:false,status:'no-response'});
      };
      const onResponse = event => {
        const detail=bridgeResponse(event);
        if (detail?.requestId !== requestId || detail?.conversationId !== id) return;
        const {requestId:_requestId, ...result} = detail;finish(routeAllowed()?result:{ok:false,status:'export-route-changed'});
      };
      const timer=setTimeout(()=>finish({ok:false,status:'timeout'}),22500);
      window.addEventListener(responseEvent,onResponse);
      try {window.dispatchEvent(new CustomEvent(requestEvent,{detail:bridgePayload({requestId,conversationId:id,runId,lastId:cursor,scope})}));}
      catch {finish({ok:false,status:'bridge-dispatch-failure'});}
    });
  };

  // Manual Research Export: the same authenticated character endpoint used by
  // Creation Audit, without opening profile/editor pages or exposing auth data.
  // Return the API object AS EXPOSED to the signed-in/current user; the export
  // layer applies a recursive credential scrub before writing any archive.
  DS.fetchResearchCharacterMetadata = async function fetchResearchCharacterMetadata(botId) {
    const id = String(botId || '').trim().toLowerCase();
    if (!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(id))
      return {ok:false,status:'fetch_failed',reason:'invalid-character-id',httpStatus:0};
    try {
      window.DSCardTokenBridgeLoader?.ensure?.();
      const record = await fetchAuditCharacter(id, false, "research-character");
      const returned = String(record?.id || record?.uuid || record?.character_id || record?.characterId || '').toLowerCase();
      if (returned && returned !== id)
        return {ok:false,status:'fetch_failed',reason:'character-id-mismatch',httpStatus:200};
      if (!record || typeof record !== 'object' || Array.isArray(record))
        return {ok:false,status:'fetch_failed',reason:'invalid-character-payload',httpStatus:200};
      const meaningful = ['id','uuid','character_id','name','character_name','description','greeting',
        'persona','personality','scenario','title','tags','creator_username','visibility'];
      const nested = record.character && typeof record.character === 'object' ? record.character : null;
      if (!meaningful.some(key => record[key] !== undefined || nested?.[key] !== undefined))
        return {ok:false,status:'fetch_failed',reason:'character-api-empty-record',httpStatus:200};
      return {ok:true,status:'present',source:'spicychat-character-api-v2',fetchedAt:new Date().toISOString(),record};
    } catch (error) {
      const reason = String(error?.message || error || 'character-api-error').slice(0,260);
      const httpStatus = Number(error?.httpStatus || reason.match(/HTTP\s+(\d{3})/i)?.[1] || 0);
      return {ok:false,status:[401,403].includes(httpStatus)?'restricted':'fetch_failed',
        reason,httpStatus,retryAfterMs:Number(error?.retryAfterMs || 0)};
    }
  };

  // Profile-only classification; never infer from tags or avatar flags.
  let nsfwVisit = null;
  DS.applyActualNsfwBadge = function () {
    const id = location.pathname.match(/^\/chatbot\/([0-9a-f-]{36})\/?$/i)?.[1]?.toLowerCase();
    const enabled = DS.state?.settings?.enabled && DS.state.settings.showActualNsfwBadge;
    const remove = () => document.querySelectorAll('.ds-actual-nsfw-badge').forEach(n => n.remove());
    if (!enabled || !id) { nsfwVisit = null; remove(); return; }
    if (nsfwVisit?.id !== id) { remove(); nsfwVisit = {id, next:0, pending:false, value:null}; }
    const visit = nsfwVisit;
    const render = () => {
      if (nsfwVisit !== visit || !DS.state?.settings?.enabled || !DS.state.settings.showActualNsfwBadge || !location.pathname.match(/^\/chatbot\/([0-9a-f-]{36})\/?$/i) || !location.pathname.toLowerCase().includes(id)) return;
      if (visit.value !== true) { remove(); return; }
      const headings = [...document.querySelectorAll('main h1, h1')];
      const heading = headings.find(h => h.textContent.trim() === visit.name) || (headings.length === 1 ? headings[0] : null);
      if (!heading) return;
      if (heading.querySelector('.ds-actual-nsfw-badge')) return;
      remove();
      const badge = document.createElement('span');
      badge.className = 'ds-actual-nsfw-badge'; badge.dataset.dsOwned = '1';
      badge.textContent = 'NSFW'; badge.title = 'SpicyChat API classification (independent of public tags)';
      heading.append(badge);
    };
    render();
    if (visit.pending || Date.now() < visit.next) return;
    visit.pending = true;
    void DS.fetchResearchCharacterMetadata(id).then(result => {
      if (nsfwVisit !== visit) return;
      const row = result?.record;
      visit.value = result?.ok && typeof row?.is_nsfw === 'boolean' ? row.is_nsfw : null;
      visit.name = String(row?.name || row?.character_name || '').trim();
      visit.next = Date.now() + (visit.value === null ? 60000 : 300000);
      render();
    }).catch(() => { visit.next = Date.now() + 60000; visit.value = null; if (nsfwVisit === visit) remove(); }).finally(() => { visit.pending = false; });
  };

  DS.fetchCharacterArchiveData = async function fetchCharacterArchiveData(botId) {
    const id = String(botId || "").trim().toLowerCase();
    if (!id) return null;
    try { window.DSCardTokenBridgeLoader?.ensure?.(); } catch {}

    let sc = null;
    let fields = null;
    let profile = null;
    const sources = [];

    try {
      sc = await fetchAuditCharacter(id, false);
      const direct = fieldsFromApiCharacter(sc, true);
      const nested = deepFindCharacterFields(sc, id) || null;
      fields = mergeAuditFields(direct, nested);
      apiFields = fields;
      sources.push("character-api");
    } catch {}

    const apiTags = characterTags(sc);
    if (auditFieldsNeedFallback(fields, true, apiTags)) {
      try {
        profile = await fetchProfileHtml(id);
        fields = mergeAuditFields(fields, profile);
        sources.push("profile-html");
      } catch {}
    }

    const text = key => cleanText(fields?.[key] || "");
    const list = value => {
      const raw = Array.isArray(value) ? value : [];
      return [...new Set(raw.map(item => cleanText(typeof item === "string" ? item : item?.greeting || item?.text || item?.message || "")).filter(Boolean))];
    };
    const alternateGreetings = list(
      sc?.alternate_greetings ||
      sc?.alternateGreetings ||
      sc?.greetings ||
      sc?.alternate_messages ||
      sc?.alternateMessages
    );

    const tags = apiTags.length ? apiTags : (Array.isArray(profile?.tags) ? profile.tags : []);
    const creator = cleanText(
      sc?.creator_username ||
      sc?.creatorUsername ||
      sc?.creator?.username ||
      sc?.creator?.name ||
      ""
    );
    const avatar = cleanText(
      sc?.avatar_url ||
      sc?.avatarUrl ||
      sc?.avatar ||
      sc?.image_url ||
      sc?.imageUrl ||
      ""
    );
    const visibility = cleanText(sc?.visibility || sc?.status || sc?.privacy || "");

    return {
      id,
      name: cleanText(sc?.name || sc?.character_name || sc?.characterName || ""),
      creator,
      avatar,
      visibility,
      createdAt: sc?.createdAt ?? sc?.created_at ?? sc?.created ?? null,
      greeting: text("greeting"),
      alternateGreetings,
      description: text("description"),
      personality: text("personality"),
      scenario: text("scenario"),
      examples: text("examples"),
      tags: [...new Set((tags || []).map(cleanText).filter(Boolean))],
      source: sources.join("+") || "unavailable"
    };
  };

  async function fetchAuditCharacter(botId, forceAuth = false, diagnosticOwner = "creation-audit") {
    const auth = await discoverSpicychatAuth(forceAuth);
    let mainError = null;
    if (characterAuthCircuitOpen()) skipCharacterApi("character API auth cooldown active");
    if (!auth?.token && !mainBridgeHasCapturedAuth()) skipCharacterApi("character API auth unavailable");
    const mainNet = DS.diagNetworkStart?.(diagnosticOwner, "GET", `https://prod.nd-api.com/v2/characters/${botId}`, { transport: "main-world" });
    try {
      const data = await mainWorldCharacterRequest(botId, auth);
      const sc = characterPayload(data);
      if (sc && typeof sc === "object") {
        DS.diagNetworkEnd?.(mainNet, { status: 200, ok: true, outcome: "main-world-success" });
        return sc;
      }
      throw new Error("character data unavailable");
    } catch (error) {
      DS.diagNetworkEnd?.(mainNet, { status: Number(error?.httpStatus || 0), ok: false, outcome: error?.name === "AbortError" ? "timeout" : "main-world-failed" });
      mainError = error;
      if (Number(error?.httpStatus || 0) === 401) {
        noteCharacterAuthRejected();
        throw error;
      }
    }

    if (!auth?.token) throw new Error(String(mainError?.message || mainError || "character data unavailable"));
    const backgroundNet = DS.diagNetworkStart?.(diagnosticOwner, "GET", `https://prod.nd-api.com/v2/characters/${botId}`, { transport: "background" });
    const response = await runtimeMessage({
      type: "DS_CARD_TOKEN_FETCH",
      botId,
      authToken: auth.token,
      guestUserId: auth?.guest || "",
      authSource: auth?.source || "none"
    });
    DS.diagNetworkEnd?.(backgroundNet, { status: Number(response?.httpStatus || 0), ok: response?.ok === true, outcome: String(response?.status || (response?.ok ? "success" : "no-response")) });
    if (!response?.ok) {
      if (Number(response?.httpStatus || 0) === 401) noteCharacterAuthRejected();
      const error = new Error(String(mainError?.message || mainError || response?.status || "character data unavailable"));
      error.httpStatus = Number(response?.httpStatus || mainError?.httpStatus || 0);
      throw error;
    }
    state.characterAuthRejectedUntil = 0;
    const sc = characterPayload(response.data);
    if (!sc || typeof sc !== "object") throw new Error("character data unavailable");
    return sc;
  }

  function auditApiLorebookState(sc, id) {
    const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    const returned = cleanText(sc?.id || sc?.uuid || sc?.character_id || sc?.characterId || "").toLowerCase();
    if (!uuid.test(id) || returned !== id.toLowerCase()) return "unknown";
    const values = [sc?.lorebook_id, sc?.lorebookId, sc?.lorebook,
      ...(Array.isArray(sc?.lorebook_ids) ? sc.lorebook_ids : []),
      ...(Array.isArray(sc?.lorebookIds) ? sc.lorebookIds : []),
      ...(Array.isArray(sc?.lorebooks) ? sc.lorebooks : [])];
    return values.some(v => uuid.test(typeof v === "string" ? v : String(v?.id || v?.uuid || ""))) ? "has" : "unknown";
  }

  function auditEditorLorebookState(doc, id, populated) {
    if (!populated || !id) return "unknown";
    const canonical = doc.querySelector('link[rel="canonical"]')?.getAttribute('href') || "";
    let match;
    try { match = new URL(canonical).pathname.match(/^\/(?:[a-z]{2}\/)?chatbot\/edit\/([0-9a-f-]{36})\/?$/i); } catch { return "unknown"; }
    if (match?.[1]?.toLowerCase() !== id.toLowerCase()) return "unknown";
    const section = doc.querySelector('[data-testid="LorebookSection"]');
    if (!section) return "unknown";
    const has = !!section.querySelector('[data-testid="lorebook-card"]');
    const none = !!section.querySelector('[data-translate-key="chatbot:form.section.lorebook.emptyDescription"]');
    return has === none ? "unknown" : has ? "has" : "none";
  }

  function reconcileAuditLorebookState(api, editor) {
    if (api === "has" && editor === "none") return "unknown";
    return editor === "has" || editor === "none" ? editor : api === "has" ? "has" : "unknown";
  }

  DS.getCardProfileFieldInfo = async function getCardProfileFieldInfo(botId, options = {}) {
    const id = String(botId || "").trim().toLowerCase();
    if (!id) return null;

    try { window.DSCardTokenBridgeLoader?.ensure?.(); } catch {}

    let sc = null;
    let fields = null;
    let apiError = null;
    let htmlFields = null;
    let htmlError = null;
    let ownerFields = null;
    let ownerError = null;
    let localOwnerFields = null;
    let apiFields = null;

    try {
      sc = await fetchAuditCharacter(id, !!options.force);
      const direct = fieldsFromApiCharacter(sc, true);
      // SpicyChat has changed the character-response wrapper before. Reuse the
      // defensive deep extractor as a cheap second chance before doing another
      // network request. Non-empty direct fields always win.
      const nested = deepFindCharacterFields(sc, id) || null;
      fields = mergeAuditFields(direct, nested);
      apiFields = fields;
    } catch (error) {
      apiError = error;
    }

    // My Creations can have stronger local creator data than the public API.
    // Use only non-empty locally captured/editor-backed fields as positive evidence;
    // an empty/stale local field is never treated as proof that something is missing.
    if (options.ownerEditor && !options.force && typeof DS.getCachedOwnerAuditFields === "function") {
      try {
        localOwnerFields = await DS.getCachedOwnerAuditFields(id);
        fields = mergeAuditFields(fields, localOwnerFields);
        if(!options.force)for(const key of ["greeting","description","personality","scenario","examples"])if(localOwnerFields?.verified?.[key]===true)fields[key]=cleanText(localOwnerFields[key]||"");
      } catch {}
    }

    const apiTags = characterTags(sc);
    const needsHtml = auditFieldsNeedFallback(fields, !!options.requireTags, apiTags, localOwnerFields?.verified);
    if (needsHtml) {
      try {
        htmlFields = await fetchProfileHtml(id);
        fields = mergeAuditFields(fields, htmlFields);
      } catch (error) {
        htmlError = error;
      }
    }

    // Creation Audit runs on the user's own My Creations cards. The public
    // character endpoint can legitimately omit/redact creator-only fields (and
    // sometimes leaves the corresponding keys present but empty). When asked,
    // use the normal signed-in editor page as the strongest source of truth.
    // Its SSR markup contains the actual form controls without publishing or
    // changing anything. If access is denied we simply fall back to "unknown".
    if(localOwnerFields?.verified)for(const key of ["greeting","description","personality","scenario","examples"])if(localOwnerFields.verified[key]===true)fields[key]=cleanText(localOwnerFields[key]||"");
    const afterPublicTags = apiTags.length ? apiTags : (Array.isArray(htmlFields?.tags) && htmlFields.tags.length ? htmlFields.tags : []);
    const needsOwner = !!options.ownerEditor && (auditFieldsNeedFallback(fields, !!options.requireTags, afterPublicTags, options.force?null:localOwnerFields?.verified) ||
      (options.requireLorebookEvidence === true && auditApiLorebookState(sc, id) === "unknown"));
    if (needsOwner) {
      try {
        ownerFields = await fetchOwnerEditorHtml(id);
        fields = mergeAuditFields(fields, ownerFields);
        for(const key of ["greeting","description","personality","scenario","examples"])if(ownerFields?.verified?.[key]===true)fields[key]=cleanText(ownerFields[key]||"");
      } catch (error) {
        ownerError = error;
      }
    }

    if (!fields) {
      const message = [apiError?.message, htmlError?.message, ownerError?.message].filter(Boolean).join("; ");
      throw new Error(message || "profile check failed");
    }

    const profileTagsList = Array.isArray(htmlFields?.tags) ? htmlFields.tags : [];
    const ownerTags = Array.isArray(ownerFields?.tags) ? ownerFields.tags : [];
    const localTags = Array.isArray(localOwnerFields?.tags) ? localOwnerFields.tags : [];
    let tags = null;
    if (ownerFields?.verified?.tags) tags = ownerTags;
    else if (apiTags.length) tags = apiTags;
    else if (profileTagsList.length) tags = profileTagsList;
    else if (localTags.length) tags = localTags;

    const verifiedFields = {};
    for (const key of ["greeting", "description", "personality", "scenario", "examples"]) {
      // A non-empty value proves availability. An empty value is only called
      // missing when the owner editor actually rendered that field, because
      // public/API responses may redact creator-only data while retaining an
      // empty property. This prevents false "Missing core" results.
      verifiedFields[key] = !!cleanText(fields?.[key] || "") || ownerFields?.verified?.[key] === true || !options.force&&localOwnerFields?.verified?.[key]===true; // Cached empty fields are not current missing-field evidence.
    }
    const incomplete = Object.values(verifiedFields).some(value => !value) || (options.requireTags && !Array.isArray(tags));
    const sources = [];
    if (sc) sources.push("character-api");
    if (htmlFields) sources.push("profile-html");
    if (ownerFields) sources.push("owner-editor-html");
    if (localOwnerFields) sources.push("owner-local-cache");
    return {
      fields: Object.fromEntries(Object.entries(auditFieldInfo(fields, verifiedFields)).map(([key,item]) => [key,{...item,
        source: ownerFields?.verified?.[key]===true ? "Owner editor" :
          !options.force&&localOwnerFields?.verified?.[key]===true ? "Rendered owner backup (recent)" :
          cleanText(apiFields?.[key] || "") ? "Character API" :
          cleanText(localOwnerFields?.[key] || "") ? "Local editor observation (cached)" :
          cleanText(htmlFields?.[key] || "") ? "Public profile" :
          cleanText(ownerFields?.[key] || "") ? "Owner editor" : "Unverified"} ])),
      tags,
      incomplete,
      auditHints: fieldAuditHints(fields, sc),
      lorebookState: reconcileAuditLorebookState(auditApiLorebookState(sc, id), ownerFields?.lorebookState),
      source: sources.join("+") || "unknown"
    };
  };

  DS.getCurrentOwnBotBackupData = async function getCurrentOwnBotBackupData(botId) {
    const id = cleanText(botId).toLowerCase();
    if (!/^[0-9a-f]{8}-[0-9a-f-]{20,}$/i.test(id)) throw new Error("Invalid chatbot UUID.");

    // Bulk My Creations backups deliberately bypass local backup/history data.
    // Both sources below are fetched fresh so the export represents the bot as
    // it exists on SpicyChat when the user presses Backup all.
    const [apiResult, ownerResult] = await Promise.allSettled([
      fetchAuditCharacter(id, true),
      fetchOwnerEditorHtml(id)
    ]);

    const sc = apiResult.status === "fulfilled" ? apiResult.value : null;
    const ownerFields = ownerResult.status === "fulfilled" ? ownerResult.value : null;
    const ownerHasCurrentData = !!(ownerFields && (
      ["greeting", "description", "personality", "scenario", "examples"].some(key => !!cleanText(ownerFields[key] || "")) ||
      (Array.isArray(ownerFields.tags) && ownerFields.tags.length > 0) ||
      Object.values(ownerFields.verified || {}).some(Boolean)
    ));
    if (!sc && !ownerHasCurrentData) {
      const reasons = [apiResult.reason?.message, ownerResult.reason?.message].filter(Boolean).join("; ");
      throw new Error(reasons || "Current chatbot data could not be read. The owner editor page returned only an app shell, so QoL refused to save an empty backup.");
    }

    // A populated response for another ID must never become the requested
    // bot's backup (even if the server returns HTTP 200).
    const returnedId = cleanText(sc?.id || sc?.uuid || sc?.character_id || sc?.characterId || "").toLowerCase();
    if (returnedId && returnedId !== id) {
      throw new Error("SpicyChat returned a different chatbot ID; current backup rejected.");
    }

    const apiFields = fieldsFromApiCharacter(sc, true);
    // Owner-editor data is strongest for creator-only definition fields; API
    // data fills anything the SSR editor did not expose.
    const fields = mergeAuditFields(ownerFields, apiFields);
    const meta = publicMetadataFromApiCharacter(sc || {});
    const tags = ownerFields?.verified?.tags && Array.isArray(ownerFields.tags) && ownerFields.tags.length
      ? ownerFields.tags
      : characterTags(sc || {});

    const listText = value => {
      const input = Array.isArray(value) ? value : [];
      return [...new Set(input.map(item => cleanText(
        typeof item === "string" ? item : (item?.greeting || item?.text || item?.message || item?.content || "")
      )).filter(Boolean))];
    };
    const alternateGreetings = listText(
      sc?.alternate_greetings || sc?.alternateGreetings || sc?.greetings || sc?.alternate_messages || sc?.alternateMessages || []
    );
    const lorebookValues = [
      sc?.lorebook_id, sc?.lorebookId,
      ...(Array.isArray(sc?.lorebook_ids) ? sc.lorebook_ids : []),
      ...(Array.isArray(sc?.lorebookIds) ? sc.lorebookIds : []),
      ...(Array.isArray(sc?.lorebooks) ? sc.lorebooks.map(item => typeof item === "string" ? item : item?.id || item?.uuid || "") : [])
    ];
    const lorebookIds = [...new Set(lorebookValues.map(value => cleanText(value)).filter(Boolean))];

    const snapshot = {
      schema: "spicychat-qol-current-own-bot",
      version: 1,
      fetchedAt: new Date().toISOString(),
      source: [sc ? "character-api" : "", ownerHasCurrentData ? "owner-editor-html" : ""].filter(Boolean).join("+") || "unknown",
      id,
      name: meta.name || cleanText(sc?.name || sc?.character_name || sc?.characterName || id),
      title: meta.title || cleanText(sc?.tagline || sc?.subtitle || ""),
      description: cleanText(fields.description || meta.description || ""),
      greeting: cleanText(fields.greeting || ""),
      personality: cleanText(fields.personality || ""),
      scenario: cleanText(fields.scenario || ""),
      exampleDialogues: cleanText(fields.examples || ""),
      alternateGreetings,
      tags: [...new Set((tags || []).map(cleanText).filter(Boolean))],
      image: meta.image || cleanText(sc?.avatar_url || sc?.avatarUrl || sc?.avatar || sc?.image_url || sc?.imageUrl || ""),
      visibility: meta.visibility || cleanText(sc?.status || sc?.privacy || ""),
      creator: meta.creator || cleanText(sc?.creator_username || sc?.creatorUsername || ""),
      lorebookIds,
      createdAt: sc?.createdAt ?? sc?.created_at ?? sc?.created ?? sc?.meta?.createdAt ?? sc?.meta?.created_at ?? sc?.metadata?.createdAt ?? sc?.metadata?.created_at ?? null,
      updatedAt: sc?.updatedAt ?? sc?.updated_at ?? sc?.modifiedAt ?? sc?.modified_at ?? sc?.meta?.updatedAt ?? sc?.meta?.updated_at ?? sc?.metadata?.updatedAt ?? sc?.metadata?.updated_at ?? null
    };

    const coreDefinitionFields = [snapshot.greeting, snapshot.personality, snapshot.scenario, snapshot.exampleDialogues]
      .filter(value => !!cleanText(value));
    if (!snapshot.name || snapshot.name === id || !coreDefinitionFields.length) {
      throw new Error("SpicyChat did not return enough current creator data for a trustworthy chatbot backup. QoL refused to mark an empty/redacted file as successful.");
    }
    return snapshot;
  };

  function tagNames(value) {
    const out = [];
    const add = item => {
      if (typeof item === "string") {
        const text = cleanText(item);
        if (text && text.length <= 80 && !/^[0-9a-f-]{20,}$/i.test(text)) out.push(text);
        return;
      }
      if (!item || typeof item !== "object") return;
      add(item.name || item.title || item.label || item.tag || "");
    };
    if (Array.isArray(value)) value.forEach(add);
    else if (typeof value === "string") value.split(/[,|]/).forEach(add);
    return [...new Set(out.map(text => text.trim()).filter(Boolean))];
  }

  function characterTags(sc) {
    if (!sc || typeof sc !== "object") return [];
    const candidates = [
      sc.tags,
      sc.tag_list,
      sc.tagList,
      sc.character_tags,
      sc.characterTags,
      sc.categories
    ];
    for (const value of candidates) {
      const tags = tagNames(value);
      if (tags.length) return tags;
    }
    return [];
  }

  function profileTags(doc) {
    return [...new Set([...doc.querySelectorAll('[data-testid^="TagSuggestionItem-"], a[aria-label^="tag-"]')]
      .map(node => cleanText(node.textContent || ""))
      .filter(Boolean))];
  }

  function fieldAuditHints(fields, sc) {
    const hints = [];
    const fieldTexts = {
      greeting: cleanText(fields?.greeting || ""),
      description: cleanText(fields?.description || ""),
      personality: cleanText(fields?.personality || ""),
      scenario: cleanText(fields?.scenario || ""),
      examples: cleanText(fields?.examples || "")
    };
    const text = Object.values(fieldTexts).filter(Boolean).join("\n");
    const withoutGoodPlaceholders = text.replace(/\{\{\s*(?:char|user)\s*\}\}/gi, "");
    if (/\{\s*(?:char|user)\s*\}/i.test(withoutGoodPlaceholders)) {
      hints.push("Found {char} or {user}; SpicyChat placeholders normally use {{char}} and {{user}}");
    }

    const greeting = fieldTexts.greeting;
    const personality = fieldTexts.personality;
    const scenario = fieldTexts.scenario;
    const examples = fieldTexts.examples;
    const description = fieldTexts.description;

    if (greeting) {
      const userActionPatterns = [
        /\{\{\s*user\s*\}\}\s+(?:sit|sits|sat|stand|stands|stood|walk|walks|walked|enter|enters|entered|look|looks|looked|nod|nods|nodded|smile|smiles|smiled|move|moves|moved|take|takes|took|feel|feels|felt|think|thinks|thought|decide|decides|decided)\b/gi,
        /\byou\s+(?:sit|stand|walk|enter|nod|smile|move|take a seat|feel|think|decide)\b/gi
      ];
      const assumedActions = userActionPatterns.reduce((n, re) => n + (greeting.match(re)?.length || 0), 0);
      if (assumedActions) hints.push(`Greeting appears to pre-write ${assumedActions} user action${assumedActions === 1 ? "" : "s"}; leave the user's actions open where possible`);

      const common = new Set(["The","This","That","There","When","While","After","Before","Your","You","Come","Now","Then","With","From","Into","About","Most","Some","None","What","Who","Why","How","One","Two","Three","Iron","Gold","Bronze","Rank"]);
      const proper = [...new Set((greeting.match(/\b[A-Z][a-z]{2,}\b/g) || []).filter(word => !common.has(word)))];
      const scenarioOnly = proper.filter(word => new RegExp(`\\b${word}\\b`).test(scenario) && !new RegExp(`\\b${word}\\b`).test(`${description}\n${personality}`));
      if (scenarioOnly.length >= 2) hints.push(`Greeting uses named context mainly explained in Scenario (${scenarioOnly.slice(0, 4).join(", ")})`);
    }

    if (examples) {
      if (/\b(?:core\s+personality\s+rules?|personality\s+rules?|behavior\s+rules?|character\s+rules?|formula|scenario\s*:|worldbuilding|world\s+lore|history\s*:)/i.test(examples)) {
        hints.push("Example Dialogue appears to contain rules or worldbuilding; consider moving static instructions/lore to Personality, Scenario, or a Lorebook");
      }
      if ((examples.match(/\b(?:must|never|always|should)\b/gi)?.length || 0) >= 5) {
        hints.push("Example Dialogue contains many rule-like instructions; examples work best when they mainly demonstrate voice and interaction style");
      }
    }

    if (/\b(?:intelligent|brilliant|genius)\b/i.test(personality) && !/\b(?:research|strateg|tactic|academic|scholar|engineer|medical|medicine|scient|magic|investigat|analysis|analytical|technical|program|law|combat|planning|teacher|mentor)\w*/i.test(personality)) {
      hints.push("Intelligence is described broadly without a concrete domain or behavior; defining what the character is good at can reduce generic know-it-all behavior");
    }

    const compareFields = Object.entries(fieldTexts).filter(([, value]) => value.length >= 120);
    const normalizedWords = value => value.toLowerCase().replace(/[^a-z0-9{}]+/g, " ").trim().split(/\s+/).filter(Boolean);
    let duplicateFieldPair = "";
    outer: for (let i = 0; i < compareFields.length; i++) {
      const [nameA, valueA] = compareFields[i];
      const a = normalizedWords(valueA);
      if (a.length < 12) continue;
      const shingles = new Set();
      for (let x = 0; x <= a.length - 12; x++) shingles.add(a.slice(x, x + 12).join(" "));
      for (let j = i + 1; j < compareFields.length; j++) {
        const [nameB, valueB] = compareFields[j];
        const b = normalizedWords(valueB);
        for (let y = 0; y <= b.length - 12; y++) {
          if (shingles.has(b.slice(y, y + 12).join(" "))) {
            duplicateFieldPair = `${nameA} and ${nameB}`;
            break outer;
          }
        }
      }
    }
    if (duplicateFieldPair) hints.push(`Repeated long text detected across ${duplicateFieldPair}; duplicate static lore can waste context`);

    const entries = sc?.lorebook?.entries || sc?.lorebook_entries || sc?.lorebookEntries;
    if (Array.isArray(entries)) {
      for (const entry of entries) {
        const name = cleanText(entry?.name || entry?.title || "Lorebook entry");
        const rawKeywords = entry?.keywords ?? entry?.keys ?? entry?.key;
        const keywords = Array.isArray(rawKeywords)
          ? rawKeywords.map(value => cleanText(typeof value === "string" ? value : value?.name || value?.keyword || "")).filter(Boolean)
          : (typeof rawKeywords === "string" ? rawKeywords.split(",").map(cleanText).filter(Boolean) : []);
        if (!keywords.length) continue;
        const folded = keywords.map(value => value.toLowerCase());
        if (new Set(folded).size !== folded.length) hints.push(`${name}: duplicate Lorebook keywords`);
        if (keywords.length > 12) hints.push(`${name}: ${keywords.length} Lorebook keywords`);
        if (keywords.some(value => value.length < 2)) hints.push(`${name}: very short Lorebook keyword`);
      }
    }
    return [...new Set(hints)];
  }

  function auditFieldInfo(fields, verified = {}) {
    const result = {};
    for (const key of ["greeting", "description", "personality", "scenario", "examples"]) {
      const text = cleanText(fields?.[key] || "");
      result[key] = {
        available: !!text,
        verified: !!text || verified?.[key] === true,
        chars: text.length,
        tokens: estimateTokens(text) || 0
      };
    }
    return result;
  }

  function parseOwnerEditor(html, botId = "") {
    const parser = new DOMParser();
    const doc = parser.parseFromString(html, "text/html");
    const pageText = cleanText(doc.body?.textContent || "").toLowerCase();
    const scripted = extractFromScripts(
      doc,
      String(botId || "").trim().toLowerCase()
    ) || {};
    if (/not allowed to access this page|do not have permission|access denied/.test(pageText)) {
      throw new Error("owner editor access denied");
    }

    const holder = names => {
      for (const name of names) {
        const node = doc.querySelector(`[data-field-name="${name}"]`);
        if (node) return node;
      }
      return null;
    };
    const tagsHolder = holder(["tags"]);
    // Use the same exact identity resolver as live bot backups. If the module
    // is unavailable, keep SSR controls unknown and use the existing API /
    // embedded-data evidence instead of guessing from an arbitrary textarea.
    const resolved = DS.resolveOwnBotTextFields?.(doc);
    const read = key => cleanText(resolved?.fields.get(key)?.value || "");
    const controlFields = {
      greeting: read("greeting"),
      description: read("title") || read("description"),
      personality: read("personality"),
      scenario: read("scenario"),
      examples: read("exampleDialogues")
    };

    // The owner editor can return blank SSR controls before React hydrates
    // their real values. Embedded page state is useful positive evidence.
    const fields = {
      greeting: cleanText(controlFields.greeting || scripted.greeting || ""),
      description: cleanText(controlFields.description || scripted.description || ""),
      personality: cleanText(controlFields.personality || scripted.personality || ""),
      scenario: cleanText(controlFields.scenario || scripted.scenario || ""),
      examples: cleanText(controlFields.examples || scripted.examples || "")
    };

    const tags = [];
    if (tagsHolder) {
      for (const node of tagsHolder.querySelectorAll("button span, [role='button'] span")) {
        const text = cleanText(node.textContent || "");
        if (!text || text.length > 80 || /^(tags?|add|remove|search)$/i.test(text)) continue;
        tags.push(text);
      }
    }

    return {
      ...fields,
      lorebookState: auditEditorLorebookState(doc, botId, !!(controlFields.greeting && controlFields.personality && read("name"))),
      tags: [...new Set(tags)],
      verified: {
        // Non-empty data is positive evidence. A blank SSR control is unknown,
        // not Missing. Explicit creator-cleared blanks come from trusted cache.
        greeting: !!fields.greeting,
        description: !!fields.description,
        personality: !!fields.personality,
        scenario: !!fields.scenario,
        examples: !!fields.examples,
        tags: tags.length > 0
      }
    };
  }

  async function fetchOwnerEditorHtml(botId) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 7000);
    const network = DS.diagNetworkStart?.("creation-audit", "GET", `/chatbot/edit/${encodeURIComponent(botId)}`, { transport: "page-html" });
    let networkEnded = false;
    try {
      const response = await fetch(`/chatbot/edit/${encodeURIComponent(botId)}`, {
        credentials: "include",
        cache: "no-store",
        headers: { Accept: "text/html,application/xhtml+xml" },
        signal: controller.signal
      });
      DS.diagNetworkEnd?.(network, { status: response.status, ok: response.ok, outcome: response.ok ? "success" : "http" });
      networkEnded = true;
      if (!response.ok) throw new Error(`owner editor HTTP ${response.status}`);
      const html = await response.text();
      if (!html || html.length > MAX_PROFILE_BYTES) throw new Error("owner editor HTML unavailable or too large");
      return parseOwnerEditor(html, botId);
    } catch (error) {
      if (!networkEnded) DS.diagNetworkEnd?.(network, { status: 0, ok: false, outcome: error?.name === "AbortError" ? "timeout" : "network-failed" });
      if (error?.name === "AbortError") throw new Error("owner editor HTML timeout");
      throw error;
    } finally {
      clearTimeout(timer);
    }
  }

  function mergeAuditFields(primary, fallback) {
    const a = primary && typeof primary === "object" ? primary : {};
    const b = fallback && typeof fallback === "object" ? fallback : {};
    const out = {};
    for (const key of ["greeting", "description", "personality", "scenario", "examples"]) {
      out[key] = cleanText(a[key] || b[key] || "");
    }
    if (Array.isArray(a.tags) && a.tags.length) out.tags = a.tags;
    else if (Array.isArray(b.tags)) out.tags = b.tags;
    return out;
  }

  function auditFieldsNeedFallback(fields, requireTags = false, tags = [], verified = null) {
    if (!fields || typeof fields !== "object") return true;
    const missingField = ["greeting", "description", "personality", "scenario", "examples"]
      .some(key => !cleanText(fields[key] || "") && verified?.[key]!==true);
    return missingField || (requireTags && !(Array.isArray(tags) && tags.length));
  }

  function parseProfile(html, botId) {
    const parser = new DOMParser();
    const doc = parser.parseFromString(html, "text/html");
    const scripted = extractFromScripts(doc, botId) || {};
    const raw = keyList => rawJsonField(html, keyList);
    const fields = {
      greeting: scripted.greeting || raw(["greeting", "first_message", "firstMessage", "initial_message", "initialMessage"]) || sectionText(doc, ["Greeting"]),
      description: scripted.description || raw(["description", "short_description", "shortDescription"]) || sectionText(doc, ["Description"]),
      personality: scripted.personality || raw(["personality", "definition", "background", "system_prompt", "systemPrompt"]) || sectionText(doc, ["Personality", "Personality / definition", "Background/Personality"]),
      scenario: scripted.scenario || raw(["scenario", "context"]) || sectionText(doc, ["Scenario"]),
      examples: scripted.examples || raw(["example_dialogue", "exampleDialogue", "example_dialogues", "exampleDialogues", "mes_example"]) || sectionText(doc, ["Example Dialogue", "Example dialogue", "Examples"]),
      tags: profileTags(doc)
    };
    for (const key of ["greeting", "description", "personality", "scenario", "examples"]) fields[key] = cleanText(fields[key]);
    return fields;
  }

  async function fetchProfileHtml(botId) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 6000);
    const network = DS.diagNetworkStart?.("card-token-info", "GET", `/chatbot/${encodeURIComponent(botId)}`, { transport: "profile-html" });
    let networkEnded = false;
    try {
      const response = await fetch(`/chatbot/${encodeURIComponent(botId)}`, {
        credentials: "include",
        cache: "no-store",
        headers: { Accept: "text/html,application/xhtml+xml" },
        signal: controller.signal
      });
      DS.diagNetworkEnd?.(network, { status: response.status, ok: response.ok, outcome: response.ok ? "success" : "http" });
      networkEnded = true;
      if (!response.ok) throw new Error(`profile HTTP ${response.status}`);
      const html = await response.text();
      if (!html || html.length > MAX_PROFILE_BYTES) throw new Error("profile HTML unavailable or too large");
      return parseProfile(html, botId);
    } catch (error) {
      if (!networkEnded) DS.diagNetworkEnd?.(network, { status: 0, ok: false, outcome: error?.name === "AbortError" ? "timeout" : "network-failed" });
      if (error?.name === "AbortError") throw new Error("profile HTML timeout");
      throw error;
    } finally {
      clearTimeout(timer);
    }
  }

  async function fetchProfile(botId, card) {
    const allowDefinition = definitionVisibleFromCard(card);
    const limitToVisibleFields = fields => {
      if (!fields || allowDefinition) return fields;
      return { ...fields, personality: "", scenario: "", examples: "" };
    };
    let apiError = null;
    try {
      return limitToVisibleFields(await fetchProfileApi(botId, card));
    } catch (error) {
      apiError = error;
    }
    try {
      return limitToVisibleFields(await fetchProfileHtml(botId));
    } catch (htmlError) {
      const a = String(apiError?.message || apiError || "API unavailable");
      const h = String(htmlError?.message || htmlError || "profile HTML unavailable");
      throw new Error(`${a}; ${h}`);
    }
  }

  function buildEntry(fields) {
    return {
      greetingTokens: estimateTokens(fields.greeting),
      personalityTokens: estimateTokens(fields.personality),
      scenarioTokens: estimateTokens(fields.scenario),
      examplesTokens: estimateTokens(fields.examples),
      updatedAt: Date.now(),
      source: "character-api-v2"
    };
  }

  function chip(label, value) {
    const span = document.createElement("span");
    span.className = "ds-card-token-chip";
    span.textContent = `${label}: ${value == null ? "unavailable" : `~${Number(value).toLocaleString()}`}`;
    return span;
  }

  function render(card, entry, loading = false) {
    if (!(card instanceof HTMLElement)) return;
    let box = card.querySelector(":scope > .ds-card-token-info");
    if (!box) {
      box = document.createElement("div");
      box.className = "ds-card-token-info";
      DS.markQolOwned?.(box, "card-token-info");
      card.appendChild(box);
    }
    DS.markQolOwned?.(box, "card-token-info");
    const botId = cardBotId(card);

    // Never replace a resolved token result with a temporary loading label for
    // the same bot. SpicyChat can trigger another listing pass while a refresh
    // or cache check is happening, but the already-known values are still more
    // useful than a loading spinner. Tag the box with the bot id so recycled
    // card DOM cannot accidentally keep another bot's values.
    if (loading && box.dataset.dsTokenBotId === botId) {
      const text = cleanText(box.textContent || "");
      const hasResolvedValue = /(?:Greeting|Personality|Scenario|Examples):\s*~[0-9]/i.test(text);
      if (hasResolvedValue) return;
    }

    box.textContent = "";
    box.removeAttribute("title");
    if (botId) box.dataset.dsTokenBotId = botId;
    else delete box.dataset.dsTokenBotId;
    if (loading) {
      const wanted = desiredFieldsForCard(card);
      const node = chip("Greeting", null);
      node.textContent = wanted.personality || wanted.scenario || wanted.examples
        ? "Token info: loading…"
        : "Greeting: loading…";
      box.appendChild(node);
      return;
    }
    if (!entry && botId && state.failureReason.has(botId)) {
      box.title = `Token info retry pending: ${state.failureReason.get(botId)}`;
    }
    const wanted = desiredFieldsForCard(card);
    if (wanted.greeting) box.appendChild(chip("Greeting", entry?.greetingTokens));
    // Only show definition-field chips when the card exposes them and a value
    // was actually found. Greeting remains the universal fallback.
    if (wanted.personality && entry?.personalityTokens != null) box.appendChild(chip("Personality", entry.personalityTokens));
    if (wanted.scenario && entry?.scenarioTokens != null) box.appendChild(chip("Scenario", entry.scenarioTokens));
    if (wanted.examples && entry?.examplesTokens != null) box.appendChild(chip("Examples", entry.examplesTokens));
  }

  async function loadEntry(botId, card) {
    await ensureCache();
    const wanted = desiredFieldsForCard(card);
    const cached = normalizedCacheEntry(state.cache[botId]);
    if (cached && cacheHasDesired(cached, wanted) && freshEnough(cached)) return cached;
    if (state.inFlight.has(botId)) return state.inFlight.get(botId);
    const failedAt = state.failedAt.get(botId) || 0;
    if (Date.now() - failedAt < RETRY_AFTER_MS && cached) return cached;

    const task = (async () => {
      try {
        const fields = await fetchProfile(botId, card);
        // Reuse data QoL already fetched instead of making the archive perform
        // another network request. This is local-only and can be disabled in
        // Local Bot Archive settings.
        try {
          DS.rememberSeenBotData?.(botId, {
            greeting: fields.greeting || "",
            description: fields.description || descriptionFromCard(card) || "",
            personality: fields.personality || "",
            scenario: fields.scenario || "",
            exampleDialogues: fields.examples || ""
          }, archiveMetaFromCard(card, botId));
        } catch {}
        const entry = buildEntry(fields);
        // A response that gave us none of the requested remote fields should
        // not poison the cache as a permanent "unavailable" result. Let it be
        // retried after the short cooldown instead.
        const remoteNeeded = wanted.greeting || wanted.personality || wanted.scenario || wanted.examples;
        const usefulRemote = entry.greetingTokens != null || entry.personalityTokens != null || entry.scenarioTokens != null || entry.examplesTokens != null;
        if (remoteNeeded && !usefulRemote) throw new Error("profile fields not found in current SpicyChat markup");
        state.cache[botId] = entry;
        state.failedAt.delete(botId);
        state.failureReason.delete(botId);
        scheduleCacheWrite();
        return entry;
      } catch (error) {
        state.failedAt.set(botId, Date.now());
        state.failureReason.set(botId, String(error?.message || error || "unknown failure").slice(0, 360));
        DS.runtimeLog?.("warn", "card-token-info", "Could not read token fields from chatbot profile; will retry", {
          botId,
          error: String(error?.message || error)
        });
        return cached || null;
      } finally {
        state.inFlight.delete(botId);
      }
    })();
    state.inFlight.set(botId, task);
    return task;
  }

  function nearViewport(card) {
    try {
      const rect = card.getBoundingClientRect();
      return rect.bottom >= -500 && rect.top <= innerHeight + 900;
    } catch {
      return true;
    }
  }

  function hiddenQueuePauseActive() {
    const cfg = settings();
    return !!document.hidden && cfg.pauseQolInHiddenTabs !== false;
  }

  function enqueue(card) {
    if (!(card instanceof HTMLElement)) return;
    const id = cardBotId(card);
    if (!id || state.queued.has(id)) return;
    state.queued.add(id);
    state.queue.push({ id, card });
    pumpQueue();
  }

  async function pumpQueue() {
    if (hiddenQueuePauseActive()) {
      const perf = DS.state.runtimePerformance || (DS.state.runtimePerformance = {});
      perf.cardTokenHiddenQueuePauses = Number(perf.cardTokenHiddenQueuePauses || 0) + 1;
      return;
    }
    while (state.active < MAX_CONCURRENT && state.queue.length) {
      const item = state.queue.shift();
      if (!item) break;
      state.active += 1;
      (async () => {
        try {
          if (!item.card.isConnected || !enabled()) return;
          await ensureCache();
          const cached = normalizedCacheEntry(state.cache[item.id]);
          if (cached && cacheHasDesired(cached, desiredFieldsForCard(item.card)) && freshEnough(cached)) {
            render(item.card, cached);
            return;
          }
          render(item.card, cached, !cached);
          const entry = await loadEntry(item.id, item.card);
          if (item.card.isConnected && enabled()) {
            if (entry) render(item.card, entry);
            else render(item.card, null);
          }
        } finally {
          state.queued.delete(item.id);
          state.active -= 1;
          pumpQueue();
        }
      })();
    }
  }

  function ensureObserver() {
    if (state.observer || !("IntersectionObserver" in window)) return;
    state.observer = new IntersectionObserver(entries => {
      for (const entry of entries) if (entry.isIntersecting) enqueue(entry.target);
    }, { rootMargin: "700px 0px" });
  }

  document.addEventListener("visibilitychange", () => {
    if (!document.hidden && enabled()) pumpQueue();
  }, true);

  DS.removeCardGreetingTokenInfo = function removeCardGreetingTokenInfo() {
    document.querySelectorAll(".ds-card-token-info").forEach(node => node.remove());
    document.querySelectorAll("[data-ds-token-observed]").forEach(node => node.removeAttribute("data-ds-token-observed"));
    state.observer?.disconnect();
    state.observer = null;
    state.queue.length = 0;
    state.queued.clear();
  };

  DS.applyCardGreetingTokenInfo = async function applyCardGreetingTokenInfo() {
    // My Creations pages should stay quiet unless the user explicitly starts
    // a creator tool. Creation Audit can still call getCardProfileFieldInfo()
    // directly after its Scan loaded button is pressed.
    if (DS.isMyCreationsPage?.()) return DS.removeCardGreetingTokenInfo();
    if (!enabled()) return DS.removeCardGreetingTokenInfo();
    await ensureCache();
    ensureObserver();
    // The old greeting-only implementation could stamp unrelated navigation
    // elements (for example /chatbot/create) with a token-observed marker. The
    // current implementation does not use that marker at all, so clean it
    // globally before decorating real UUID-backed bot cards.
    document.querySelectorAll("[data-ds-token-observed]").forEach(node => node.removeAttribute("data-ds-token-observed"));

    const cards = listingCards();
    for (const card of cards) {
      const id = cardBotId(card);
      if (!id) continue;
      const wanted = desiredFieldsForCard(card);
      const cached = normalizedCacheEntry(state.cache[id]);
      if (cached && cacheHasDesired(cached, wanted) && freshEnough(cached)) render(card, cached);
      else render(card, cached, true);
      // Every loaded card now gets a visible token-info state immediately,
      // while actual profile/API work remains viewport-lazy to avoid firing
      // hundreds of requests at once on auto-filled listings.
      if (state.observer) state.observer.observe(card);
      else if (nearViewport(card)) enqueue(card);
    }
  };
})();

}
