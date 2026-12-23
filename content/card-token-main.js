// Avoid installing early API/network hooks on per-tab-disabled page loads.
if (!(() => { try {
    if (sessionStorage.getItem("ds-qol-tab-paused-v1") !== "1") return false;
    return !(/dsQol(?:BotStatusWorker|RecommendationWorker|LorebookBackupWorker|ListingRefillWorker|QuickDislikeWorker|QuickLessLikeWorker)=1/i.test(location.search) || /^(?:bot-status|lorebook-backup|recommendation|listing-refill|quick-dislike|less-like)$/.test(String(sessionStorage.getItem("dsQolBackgroundWorkerKind") || "")));
  } catch { return false; } })()) {
(() => {
  "use strict";

  if (window.__dsCardTokenMainBridgeV1) return;
  window.__dsCardTokenMainBridgeV1 = true;

  function setRootAttribute(name, value) {
    const root = document.documentElement;
    if (!root) return false;
    const next = String(value);
    if (root.getAttribute(name) === next) return false;
    root.setAttribute(name, next);
    return true;
  }

  // Numeric, document-local ownership evidence only. No URL, account or response contents.
  const ownedAccountCounts={health:0,privateRead:0,stats:0};
  function noteOwnedAccountRead(kind){
    if(!Object.hasOwn(ownedAccountCounts,kind))return;
    try{setRootAttribute('data-dsq-owned-account-'+kind.toLowerCase(),++ownedAccountCounts[kind]);}catch{}
  }

  // Chrome/Brave loads this file directly in MAIN world at document_start.
  // Expose readiness immediately so the isolated-world loader does not race the
  // site's first authenticated history request or inject a redundant copy.
  // Advertise JSON transport together with readiness, so a caller never sees
  // a ready bridge without it (a later failure in setup would otherwise leave
  // Firefox callers on unreadable object replies).
  try { setRootAttribute("data-ds-card-token-json-reads", "1"); setRootAttribute("data-ds-card-token-main-bridge", "2"); } catch {}

  // Firefox page/content compartments cannot reliably share object-valued CustomEvent detail.
  // Only clients that request the JSON transport get JSON responses; legacy callers keep objects.
  function bridgeDetail(event) {
    try { const value=event?.detail; return (typeof value==='string'?JSON.parse(value):value)||{}; }
    catch { return {}; }
  }
  function readResponseDetail(detail) {
    return String(detail?.requestId||'').endsWith('-json') ? JSON.stringify(detail) : detail;
  }
  const REQUEST_EVENT = "ds-qol-card-token-request-v2";
  const RESPONSE_EVENT = "ds-qol-card-token-response-v2";
  const HISTORY_REQUEST_EVENT = "ds-qol-chat-history-request-v1";
  const HISTORY_RESPONSE_EVENT = "ds-qol-chat-history-response-v1";
  const HISTORY_NATIVE_REQUEST_EVENT = "ds-qol-chat-history-native-request-v1";
  const HISTORY_NATIVE_RESPONSE_EVENT = "ds-qol-chat-history-native-response-v1";
  const CONVERSATION_LIST_REQUEST_EVENT = "ds-qol-conversation-list-request-v1";
  const CONVERSATION_LIST_RESPONSE_EVENT = "ds-qol-conversation-list-response-v1";
  const LOREBOOK_REQUEST_EVENT = "ds-qol-lorebook-request-v1";
  const LOREBOOK_RESPONSE_EVENT = "ds-qol-lorebook-response-v1";
  const PRIVATE_READ_REQUEST = "ds-qol-private-lorebook-read-request-v1";
  const PRIVATE_READ_RESPONSE = "ds-qol-private-lorebook-read-response-v1";
  const PRIVATE_ARCHIVE_WRITE_REQUEST = "ds-qol-private-archive-write-request-v1";
  const PRIVATE_ARCHIVE_WRITE_RESPONSE = "ds-qol-private-archive-write-response-v1";
  // One-time handoff of the already captured native session for the user-approved
  // private Archive setup. Never place the token in DOM attributes or storage.
  // Only active on the dedicated Lorebook create route, with a setup UUID.
  const PRIVATE_ARCHIVE_AUTH_REQUEST = "ds-qol-private-archive-auth-request-v1";
  const PRIVATE_ARCHIVE_AUTH_RESPONSE = "ds-qol-private-archive-auth-response-v1";
  const PRIVATE_ENTRY_AUTH_REQUEST = "ds-qol-private-entry-auth-request-v1";
  const PRIVATE_ENTRY_AUTH_RESPONSE = "ds-qol-private-entry-auth-response-v1";
  const NATIVE_MEMORY_AUTH_REQUEST = "ds-qol-native-memory-auth-request-v1";
  const NATIVE_MEMORY_AUTH_RESPONSE = "ds-qol-native-memory-auth-response-v1";
  // Explicit user-started, read-only bulk research export. This is independent
  // of the existing active-chat Memory Probe and never exports auth tokens.
  const RESEARCH_MEMORY_REQUEST = "ds-qol-research-memory-request-v1";
  const RESEARCH_MEMORY_RESPONSE = "ds-qol-research-memory-response-v1";
  const OWNED_LIST_REQUEST_EVENT = "ds-qol-owned-chatbots-list-request-v1";
  const OWNED_LIST_RESPONSE_EVENT = "ds-qol-owned-chatbots-list-response-v1";
  const CONTROL_EVENT = "ds-qol-card-token-bridge-control-v1";
  const FEEDBACK_REQUEST_EVENT = "ds-qol-character-feedback-request-v1";
  const FEEDBACK_RESPONSE_EVENT = "ds-qol-character-feedback-response-v1";
  const FAVORITES_ACCOUNT_REQUEST = "ds-qol-favorites-account-request-v1";
  const FAVORITES_ACCOUNT_RESPONSE = "ds-qol-favorites-account-response-v1";
  const FAVORITES_NATIVE_OBSERVED = "ds-qol-favorites-native-observed-v1";
  const RECOMMENDATION_WORKER_PROBE_REQUEST_EVENT = "ds-qol-recommendation-worker-probe-request-v1";
  const RECOMMENDATION_WORKER_PROBE_RESPONSE_EVENT = "ds-qol-recommendation-worker-probe-response-v1";
  const API_BASE = "https://prod.nd-api.com/v2/characters/";
  const MESSAGE_API_BASE = "https://prod.nd-api.com/characters/";
  const LOREBOOK_API_BASE = "https://prod.nd-api.com/lorebooks/";
  const API_HOST = "prod.nd-api.com";
  const MAX_TOKEN = 12000;
  const TIMEOUT_MS = 7000;

  let capturedToken = "";
  let personalSessionToken = "", personalSessionIdentity = null;
  let capturedGuest = "";
  let capturedCountry = "";
  let capturedAppVersion = "";
  let capturedAt = 0;
  let recombeePublicToken = "";
  let recombeePublicTokenValidated = false;
  let recombeeTokenCandidatesPromise = null;
  let recombeeTokenCandidatesCache = [];
  let recombeeTokenCandidatesCachedAt = 0;
  let recombeeTokenCandidatesExhaustive = false;
  const RECOMBEE_TOKEN_CACHE_MS = 10 * 60 * 1000;
  const RECOMBEE_TOKEN_EMPTY_CACHE_MS = 5 * 1000;
  const RECOMBEE_BROAD_CANDIDATE_LIMIT = 20000;
  const RECOMBEE_HMAC_BATCH_SIZE = 64;
  const recombeeFeedbackInFlight = new Map();
  const recombeeSignedRequestSamples = [];
  const RECOMBEE_SIGNED_SAMPLE_LIMIT = 24;
  const recommendationWorkerBootAt = Date.now();
  const RECOMBEE_DISCOVERY_FALLBACK_MS = 7000;
  let nativeHistoryRequestSeq = 0;
  let nativeHistoryResponseSeq = 0;
  let nativeHistorySuccesses = 0;
  let nativeHistoryAuth401s = 0;

  const clean = value => String(value || "").trim();

  // 0.2.23 UI maintenance that must be available on /chat and /chats even
  // before the normal isolated-world runtime finishes booting.
  //
  // - Stacked chat mode now means one shared centered message lane: user and AI
  //   cards use the same width instead of only sharing an approximate left edge.
  // - An otherwise-empty Quick Panel shell is hidden after its route-specific
  //   controls have all been disabled.
  function installV023ChatLayoutFixes() {
    const styleId = "ds-qol-v023-chat-layout-fixes";
    if (document.getElementById(styleId)) return true;

    const host = document.head || document.documentElement;
    if (!host) return false;

    const style = document.createElement("style");
    style.id = styleId;
    style.textContent = `
      html[data-ds-chat-message-layout="stacked"]
        div[id^="message-"] > div > div > div.w-full.flex.mb-lg.bg-transparent.items-center {
          justify-content: center !important;
          margin-left: auto !important;
          margin-right: auto !important;
        }

      html[data-ds-chat-message-layout="stacked"]
        div[id^="message-"] > div > div > div.w-full.flex.mb-lg.bg-transparent.items-center > div:first-child:empty {
          display: none !important;
          flex: 0 0 0 !important;
          width: 0 !important;
          min-width: 0 !important;
          margin: 0 !important;
        }

      html[data-ds-chat-message-layout="stacked"]
        div[id^="message-"] > div > div > div.w-full.flex.mb-lg.bg-transparent.items-center > div:nth-child(2) {
          box-sizing: border-box !important;
          width: calc(100% - 20px) !important;
          min-width: 0 !important;
          max-width: calc(100% - 20px) !important;
          flex: 0 1 calc(100% - 20px) !important;
          margin-left: 10px !important;
          margin-right: 10px !important;
        }

      #ds-qol-panel[data-ds-qol-empty="1"] {
        display: none !important;
      }
    `;
    host.appendChild(style);
    return true;
  }

  let quickPanelVisibilityObserved = null;
  let quickPanelVisibilityObserver = null;
  let quickPanelVisibilityRaf = 0;

  function refreshQuickPanelEmptyState() {
    quickPanelVisibilityRaf = 0;
    const panel = document.getElementById("ds-qol-panel");

    if (panel !== quickPanelVisibilityObserved) {
      try { quickPanelVisibilityObserver?.disconnect(); } catch {}
      quickPanelVisibilityObserved = panel || null;

      if (panel) {
        quickPanelVisibilityObserver = new MutationObserver(() => scheduleQuickPanelEmptyRefresh());
        try {
          quickPanelVisibilityObserver.observe(panel, {
            subtree: true,
            childList: true,
            attributes: true,
            attributeFilter: ["style", "hidden", "class"]
          });
        } catch {}
      }
    }

    if (!panel) return;
    const body = panel.querySelector(".ds-qol-body");
    if (!body) {
      panel.setAttribute("data-ds-qol-empty", "1");
      return;
    }

    const hasUsableContent = [...body.children].some(child => {
      if (child.hidden) return false;
      try { return getComputedStyle(child).display !== "none"; }
      catch { return child.style?.display !== "none"; }
    });

    const next = hasUsableContent ? "0" : "1";
    if (panel.getAttribute("data-ds-qol-empty") !== next) {
      panel.setAttribute("data-ds-qol-empty", next);
    }
  }

  function scheduleQuickPanelEmptyRefresh() {
    if (quickPanelVisibilityRaf) return;
    quickPanelVisibilityRaf = requestAnimationFrame(refreshQuickPanelEmptyState);
  }

  function installQuickPanelEmptyWatcher() {
    scheduleQuickPanelEmptyRefresh();
    const root = document.documentElement;
    if (!root) return false;

    // Only watch for the panel itself being mounted/replaced. Once it exists,
    // a small observer is attached directly to that panel instead of observing
    // all page attribute churn.
    const mountObserver = new MutationObserver(() => scheduleQuickPanelEmptyRefresh());
    try { mountObserver.observe(root, { childList: true }); }
    catch { return false; }
    return true;
  }

  if (!installV023ChatLayoutFixes()) {
    document.addEventListener("DOMContentLoaded", installV023ChatLayoutFixes, { once: true });
  }
  if (!installQuickPanelEmptyWatcher()) {
    document.addEventListener("DOMContentLoaded", installQuickPanelEmptyWatcher, { once: true });
  }

  function responseRetryAfterMs(response) {
    let raw = "";
    try { raw = clean(response?.headers?.get?.("retry-after")); } catch {}
    if (!raw) return 0;
    const seconds = Number(raw);
    if (Number.isFinite(seconds) && seconds >= 0) return Math.min(30000, Math.round(seconds * 1000));
    const at = Date.parse(raw);
    return Number.isFinite(at) ? Math.min(30000, Math.max(0, at - Date.now())) : 0;
  }

  const isJwt = value => /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(clean(value));
  const isGuest = value => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(clean(value));

  // The guest/user identity is stored by SpicyChat itself and is available
  // before the React app finishes booting. Using it here lets a cached Less
  // Like signing token make the lightweight /chats worker ready without
  // waiting for a full Home listing render.
  try {
    const storedGuest = clean(localStorage.getItem("guest_user_id"));
    if (isGuest(storedGuest)) {
      capturedGuest = storedGuest;
      capturedAt = Date.now();
    }
  } catch {}

  function exposeCapturedAuthState() {
    try {
      if(personalSessionToken!==capturedToken){
        const previous=personalSessionIdentity,next=quotaBearerIdentity(capturedToken);
        const changed=!!personalSessionToken&&(!previous||!next||previous!==next);
        personalSessionToken=capturedToken;personalSessionIdentity=next;
        if(changed)window.dispatchEvent(new CustomEvent("ds-qol-private-session-changed-v1"));
      }

      setRootAttribute("data-ds-card-token-main-auth", isJwt(capturedToken) ? "1" : "0");
      setRootAttribute("data-ds-card-token-main-guest", isGuest(capturedGuest) ? "1" : "0");
      setRootAttribute("data-ds-card-token-main-auth-at", String(Math.max(0, Number(capturedAt || 0))));
    } catch {}
  }

  function announceCapturedAuth() {
    exposeCapturedAuthState();
    try {
      window.dispatchEvent(new CustomEvent("ds-qol-card-token-auth-captured-v1", {
        detail: { hasAuth: isJwt(capturedToken), hasGuest: isGuest(capturedGuest), capturedAt }
      }));
    } catch {}
  }

  function parseApiUrl(input) {
    try {
      return new URL(typeof input === "string" ? input : input?.url || "", location.href);
    } catch {
      return null;
    }
  }

  function urlIsApi(input) {
    const url = parseApiUrl(input);
    return !!url && url.hostname === API_HOST;
  }

  function recombeeSignedSample(input) {
    const url = parseApiUrl(input);
    if (!url || url.hostname !== "client-rapi-ca-east.recombee.com" || !url.pathname.startsWith("/spicychat-prod/")) return null;
    const signature = clean(url.searchParams.get("frontend_sign")).toLowerCase();
    if (!/^[0-9a-f]{40}$/i.test(signature)) return null;

    const unsigned = new URL(url.href);
    unsigned.searchParams.delete("frontend_sign");
    return {
      message: `${unsigned.pathname}${unsigned.search}`,
      signature,
      at: Date.now()
    };
  }

  function rememberRecombeeSignedRequest(input) {
    const sample = recombeeSignedSample(input);
    if (!sample) return;
    if (recombeeSignedRequestSamples.some(item => item.message === sample.message && item.signature === sample.signature)) return;
    recombeeSignedRequestSamples.unshift(sample);
    if (recombeeSignedRequestSamples.length > RECOMBEE_SIGNED_SAMPLE_LIMIT) {
      recombeeSignedRequestSamples.length = RECOMBEE_SIGNED_SAMPLE_LIMIT;
    }
  }

  function collectPerformanceRecombeeSamples() {
    try {
      const entries = performance.getEntriesByType("resource") || [];
      for (const entry of entries.slice(-250)) rememberRecombeeSignedRequest(entry?.name || "");
    } catch {}
  }

  function urlIsNativeHistoryApi(input) {
    const url = parseApiUrl(input);
    if (!url || url.hostname !== API_HOST) return false;
    return /^\/characters\/[0-9a-f-]{20,}\/messages(?:\/[0-9a-f-]{20,})?\/?$/i.test(url.pathname);
  }

  function noteNativeHistoryRequest(input, transport) {
    if (!urlIsNativeHistoryApi(input)) return 0;
    nativeHistoryRequestSeq += 1;
    const at = Date.now();
    try {
      setRootAttribute("data-ds-chat-history-main-seq", String(nativeHistoryRequestSeq));
      setRootAttribute("data-ds-chat-history-main-at", String(at));
      window.dispatchEvent(new CustomEvent(HISTORY_NATIVE_REQUEST_EVENT, {
        detail: { seq: nativeHistoryRequestSeq, at, transport: String(transport || "unknown") }
      }));
    } catch {}
    return nativeHistoryRequestSeq;
  }

  function noteNativeHistoryResponse(requestSeq, status, input, transport, startedAt = 0) {
    if (!requestSeq || !urlIsNativeHistoryApi(input)) return;
    nativeHistoryResponseSeq += 1;
    const at = Date.now();
    const httpStatus = Math.max(0, Number(status || 0) || 0);
    const elapsedMs = startedAt ? Math.max(0, at - Number(startedAt || at)) : 0;
    if (httpStatus >= 200 && httpStatus < 400) nativeHistorySuccesses += 1;
    if (httpStatus === 401) {
      nativeHistoryAuth401s += 1;
      // A native 401 means the token SpicyChat just used is stale too. Clear our
      // captured copy so Native export can wait for the site's refreshed auth
      // instead of immediately retrying the same expired bearer token.
      capturedToken = "";
      capturedAt = 0;
      exposeCapturedAuthState();
    }
    try {
      setRootAttribute("data-ds-chat-history-main-response-seq", String(nativeHistoryResponseSeq));
      setRootAttribute("data-ds-chat-history-main-response-request-seq", String(requestSeq));
      setRootAttribute("data-ds-chat-history-main-response-status", String(httpStatus));
      setRootAttribute("data-ds-chat-history-main-response-at", String(at));
      setRootAttribute("data-ds-chat-history-main-response-ms", String(elapsedMs));
      setRootAttribute("data-ds-chat-history-main-successes", String(nativeHistorySuccesses));
      setRootAttribute("data-ds-chat-history-main-auth-401s", String(nativeHistoryAuth401s));
      window.dispatchEvent(new CustomEvent(HISTORY_NATIVE_RESPONSE_EVENT, {
        detail: {
          seq: nativeHistoryResponseSeq, requestSeq, at, elapsedMs, status: httpStatus,
          ok: httpStatus >= 200 && httpStatus < 400, transport: String(transport || "unknown")
        }
      }));
    } catch {}
  }

  function rememberHeader(name, value) {
    const key = clean(name).toLowerCase();
    const raw = clean(value);
    if (key === "authorization") {
      const token = raw.replace(/^bearer\s+/i, "").trim();
      if (token && token.length < MAX_TOKEN && isJwt(token)) {
        if(quotaProfile&&token!==capturedToken&&quotaBearerIdentity(token)!==quotaProfile.bearer)invalidateQuotaProfile();
        capturedToken = token;
        capturedAt = Date.now();
        if(quotaProfileWanted!==false&&quotaProfileRoute())rememberQuotaScope(token);
        announceCapturedAuth();
      }
    } else if (key === "x-guest-userid" && isGuest(raw)) {
      capturedGuest = raw;
      announceCapturedAuth();
    } else if (key === "x-country" && /^[A-Z]{2}$/i.test(raw)) {
      capturedCountry = raw.toUpperCase();
    } else if (key === "x-app-version" && raw && raw.length < 80) {
      capturedAppVersion = raw;
    }
  }

  function scanHeaders(headers) {
    if (!headers) return;
    try {
      if (headers instanceof Headers) {
        headers.forEach((value, name) => rememberHeader(name, value));
        return;
      }
    } catch {}
    if (Array.isArray(headers)) {
      for (const pair of headers) if (Array.isArray(pair) && pair.length >= 2) rememberHeader(pair[0], pair[1]);
      return;
    }
    if (typeof headers === "object") {
      for (const [name, value] of Object.entries(headers)) rememberHeader(name, value);
    }
  }

  // Observe SpicyChat's own API calls only while token info is enabled. The
  // loader can put this bridge back to sleep without reloading the page.
  const nativeFetchRaw = typeof window.fetch === "function" ? window.fetch : null;
  const nativeFetch = nativeFetchRaw ? nativeFetchRaw.bind(window) : null;
  const XHR = window.XMLHttpRequest;
  const nativeOpen = XHR?.prototype?.open || null;
  const nativeSetRequestHeader = XHR?.prototype?.setRequestHeader || null;
  const nativeSend = XHR?.prototype?.send || null;
  let active = true;
  let hooksInstalled = false;

  // Cache only the pseudonymous identity from an already occurring successful
  // native account response. This early hook runs before the optional metadata
  // bridge loads; hidden tabs need not perform another account lookup.
  let quotaProfileWanted=null, quotaProfile=null, quotaProfileInvalidatedAt=0;
  const quotaProfileRoute=()=>/^\/(?:[a-z]{2}\/)?(?:chat|story)\//i.test(location.pathname);
  function quotaBearerIdentity(token){
    if(!isJwt(token))return null;
    try{const raw=token.split('.')[1].replace(/-/g,'+').replace(/_/g,'/');const v=JSON.parse(atob(raw.padEnd(Math.ceil(raw.length/4)*4,'=')));
      if(typeof v.sub==='string'&&v.sub&&typeof v.iss==='string'&&v.iss)return JSON.stringify([v.iss,v.sub]);}catch{}
    // An unrecognized identity cannot safely be matched across requests.
    return null;
  }
  let quotaScopeIdentity=null,quotaScopeKey=null;
  function rememberQuotaScope(token){
    const identity=quotaBearerIdentity(token);if(identity===quotaScopeIdentity)return;
    quotaScopeIdentity=identity;quotaScopeKey=null;if(!identity)return;
    void crypto.subtle.digest('SHA-256',new TextEncoder().encode('dsq-quota-bearer-v1:'+identity)).then(bytes=>{if(quotaScopeIdentity===identity)quotaScopeKey=Array.from(new Uint8Array(bytes),x=>x.toString(16).padStart(2,'0')).join('');}).catch(()=>{});
  }
  function quotaProfileRequest(input,method){
    if(!active||quotaProfileWanted===false||!quotaProfileRoute()||String(method||'GET').toUpperCase()!=='GET')return false;
    const u=parseApiUrl(input);return u?.origin==='https://prod.nd-api.com'&&u.pathname==='/v2/users';
  }
  async function captureQuotaProfile(data,bearer,at){
    if(!active||quotaProfileWanted===false||!bearer||bearer!==quotaBearerIdentity(capturedToken))return;
    const u=data?.user||data?.data?.user||data?.data||data;
    if(typeof u?.id!=='string'||!u.id||u.id.length>160)return;
    const roles=[u.subscription?.role,u.subscription?.subscription_role,u.role,u.subscription_role,u.subscriptionRole];
    const tier=roles.map(v=>String(v||'').toLowerCase()).find(v=>['free','paid_minimal','paid_basic','paid_premium'].includes(v))||null;
    try{const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode('dsq-quota-account-v1:'+u.id));
      if(!active||quotaProfileWanted===false||bearer!==quotaBearerIdentity(capturedToken)||quotaProfile?.verifiedAt>at)return;
      const scopeBytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode('dsq-quota-bearer-v1:'+bearer));
      if(!active||quotaProfileWanted===false||bearer!==quotaBearerIdentity(capturedToken)||quotaProfile?.verifiedAt>at)return;
      quotaProfile={accountKey:Array.from(new Uint8Array(bytes),x=>x.toString(16).padStart(2,'0')).join(''),scopeKey:Array.from(new Uint8Array(scopeBytes),x=>x.toString(16).padStart(2,'0')).join(''),tier,verifiedAt:at,bearer};quotaProfileInvalidatedAt=0;
      if(quotaProfileWanted===true)window.dispatchEvent(new CustomEvent('ds-qol-quota-scoped-v1',{detail:JSON.stringify({type:'bind',key:quotaProfile.scopeKey,accountKey:quotaProfile.accountKey,tier})}));
    }catch{}
  }
  function invalidateQuotaProfile(){if(quotaProfile)quotaProfileInvalidatedAt=Date.now();quotaProfile=null;}
  window.addEventListener('message',event=>{
    if(event.source!==window||event.data?.source!=='spicychat-qol-generation-metadata-control'||event.data?.type!=='DSQ_GENERATION_METADATA_ENABLED')return;
    quotaProfileWanted=event.data.quotaEnabled===true;if(!quotaProfileWanted)invalidateQuotaProfile();
  });
  window.addEventListener('ds-qol-quota-profile-read-v1',event=>{
    const requestId=bridgeDetail(event).requestId;if(typeof requestId!=='string'||requestId.length>80||!active||quotaProfileWanted===false||!quotaProfileRoute())return;
    if(quotaProfile&&quotaProfile.bearer!==quotaBearerIdentity(capturedToken))invalidateQuotaProfile();
    rememberQuotaScope(capturedToken);
    const q=quotaProfile;
    const detail=q?{requestId,accountKey:q.accountKey,scopeKey:q.scopeKey,scopeAt:capturedAt,tier:q.tier,verifiedAt:q.verifiedAt}:{requestId,scopeKey:quotaScopeIdentity===quotaBearerIdentity(capturedToken)?quotaScopeKey:null,scopeAt:capturedAt,invalidatedAt:quotaProfileInvalidatedAt};
    window.dispatchEvent(new CustomEvent('ds-qol-quota-profile-response-v1',{detail:typeof event.detail==='string'?JSON.stringify(detail):detail}));
  });

  // Read-only local identity for Persona history and exact model recovery.
  // Never expose a bearer token or make a native account request here.
  window.addEventListener('ds-qol-observed-scope-read-v1', async event=>{
    const requestId=event.detail;
    if(typeof requestId!=='string'||! /^[a-f0-9-]{36}$/i.test(requestId)||!active)return;
    const token=capturedToken, identity=quotaBearerIdentity(token);
    if(!identity)return;
    const hash=async value=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value))),x=>x.toString(16).padStart(2,'0')).join('');
    try{
      const scope=await hash('dsq-quota-bearer-v1:'+identity);
      const verified=statsIdentity?.token===token&&Date.now()-statsIdentity.at<=60000?statsIdentity.id:null;
      const importedScope=verified?await hash('dsq-quota-account-v1:'+verified):quotaProfile?.bearer===identity?quotaProfile.accountKey:null;
      if(!active||token!==capturedToken||identity!==quotaBearerIdentity(capturedToken))return;
      window.dispatchEvent(new CustomEvent('ds-qol-observed-scope-result-v1',{detail:JSON.stringify({requestId,scope,importedScope})}));
    }catch{}
  });

  // Favorited IDs are taken ONLY from a successful native authenticated
  // settings response. This does not guess endpoints, scrape profile pages or
  // issue any extra account requests. Never expose the settings response itself.
  let nativeFavoriteIds = null;
  let nativeFavoriteObservedAt = 0;
  let nativeFavoriteIdentity = null;
  const favoriteIdPattern = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
  function isNativeFavoritesSettingsRead(input, method) {
    if (String(method || 'GET').toUpperCase() !== 'GET') return false;
    try {
      const url = new URL(input instanceof Request ? input.url : String(input || ''), location.href);
      return url.origin === 'https://prod.nd-api.com' && /^\/(?:v2\/)?users\/settings\/?$/i.test(url.pathname);
    } catch { return false; }
  }
  function captureNativeFavoritesSettings(data, token) {
    const identity=quotaBearerIdentity(token);
    if(!identity||token!==capturedToken)return;
    const root = data && typeof data === 'object' ? data : null;
    if (!root) return;
    const containers = [root, root.data, root.settings, root.data?.settings, root.user?.settings];
    const keys = ['favorite_characters', 'favorite_character_ids', 'favorite_characters_ids',
      'favoriteCharacters', 'favoriteCharacterIds', 'favoriteCharactersIds'];
    let candidate = null;
    for (const obj of containers) {
      if (!obj || typeof obj !== 'object') continue;
      for (const key of keys) {
        if (Array.isArray(obj[key])) { candidate = obj[key]; break; }
      }
      if (candidate) break;
    }
    if (!candidate) return; // Unknown response schema is not zero favorites.
    const ids = [];
    for (const item of candidate) {
      const raw = typeof item === 'string' ? item : item && typeof item === 'object'
        ? (item.character_id || item.characterId || item.id) : '';
      const id = String(raw || '').toLowerCase();
      if (!favoriteIdPattern.test(id)) return; // Partial/unknown = unavailable.
      ids.push(id);
    }
    nativeFavoriteIds = [...new Set(ids)];
    nativeFavoriteIdentity=identity;
    nativeFavoriteObservedAt = Date.now();
    try { window.dispatchEvent(new CustomEvent(FAVORITES_NATIVE_OBSERVED)); } catch {}
  }
  // Native Favorites collections (4.14.1). Keep cursor evidence in this page
  // only; never expose authorization or raw account profile responses.
  let favoritesCursorEvidence = null, favoritesCursorMode = '', favoritesReadBusy = false, favoritesWriteBusy = false, favoritesWriteStop = false, favoritesReadStop = false;
  const collectionReadRoute = () => /^\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?favorite-bots\/?$/i.test(location.pathname);
  function favoriteListUrl(input, method) {
    if (String(method||'GET').toUpperCase() !== 'GET') return null;
    const url = parseApiUrl(input);
    return url?.origin === 'https://prod.nd-api.com' && url.pathname === '/users/favorites/characters' ? url : null;
  }
  function cursorJSON(value) {
    if (!value || typeof value !== 'object') return JSON.stringify(value);
    if (Array.isArray(value)) return '['+value.map(cursorJSON).join(',')+']';
    return '{'+Object.keys(value).sort().map(k=>JSON.stringify(k)+':'+cursorJSON(value[k])).join(',')+'}';
  }
  function cursorEncoding(value, sent) {
    if (typeof value === 'string' && value === sent) return 'string';
    if (value && typeof value === 'object') {
      try { if (cursorJSON(JSON.parse(sent)) === cursorJSON(value)) return 'json'; } catch {}
    }
    return '';
  }
  function observeFavoritesPage(url, data, token) {
    if (!url || !token || token !== capturedToken || !Array.isArray(data?.data)) return;
    const identity = quotaBearerIdentity(token), sent = url.searchParams.get('lastKey');
    if (!identity) return;
    if(favoritesCursorEvidence?.identity!==identity){favoritesCursorEvidence={identity,pages:[],sent:[]};favoritesCursorMode='';}
    const evidence=favoritesCursorEvidence;
    if(sent&&!evidence.sent.includes(sent))evidence.sent.push(sent);
    if(data.lastKey!=null)evidence.pages.push(data.lastKey);
    if(evidence.sent.length>24)evidence.sent.shift();
    if(evidence.pages.length>24)evidence.pages.shift();
    // A later page can finish before the earlier response's clone is parsed.
    if(!favoritesCursorMode)for(const cursor of evidence.pages){for(const next of evidence.sent){const mode=cursorEncoding(cursor,next);if(mode){favoritesCursorMode=mode;break;}}if(favoritesCursorMode)break;}
  }
  function strictFavoriteIds(rows) {
    if (!Array.isArray(rows) || rows.length > 150000) throw Error('Invalid native favorite IDs');
    const ids=rows.map(row=>typeof row==='string'?row:row?.characterId||row?.character_id||row?.id).map(id=>String(id||'').toLowerCase());
    if (ids.some(id=>!favoriteIdPattern.test(id)) || new Set(ids).size!==ids.length) throw Error('Invalid or duplicate native favorite IDs');
    return ids;
  }
  // Official collection limits announced 2026-12-14. Read older/larger evidence
  // without truncation; only guard new writes. Server remains authoritative.
  const NATIVE_COLLECTION_LIMIT=60, NATIVE_COLLECTION_ITEM_LIMIT=2000;
  async function readCollectionSnapshot(requestId, plan) {
    const send = result => window.dispatchEvent(new CustomEvent(FAVORITES_ACCOUNT_RESPONSE,{detail:readResponseDetail({requestId,...result})}));
    if (!active || !collectionReadRoute() || favoritesReadBusy || favoritesWriteBusy || !isJwt(capturedToken)) {send({ok:false,status:'collection-read-unavailable'});return;}
    const token=capturedToken, identity=quotaBearerIdentity(token);
    const allowBackground=/^[a-f0-9]{64}$/.test(plan?.backgroundAccountKey||'');
    if (!identity) {send({ok:false,status:'account-unverified'});return;}
    favoritesReadBusy=true;favoritesReadStop=false;
    const ctl=new AbortController(), timer=setTimeout(()=>ctl.abort(),90000);
    let ids=[], collections=[], collectionIds=[], listComplete=false, membershipComplete=false, status='success';
    const check=()=>{if(favoritesReadStop)throw Error('scan stopped');if(!active||!collectionReadRoute()||(allowBackground?quotaBearerIdentity(capturedToken)!==identity:token!==capturedToken)||(!allowBackground&&document.hidden)||ctl.signal.aborted)throw Error('session or page changed');};
    const read=async path=>{
      check();
      const headers={Accept:'application/json',Authorization:'Bearer '+(allowBackground?capturedToken:token),'x-app-id':'spicychat','x-platform':'WEB','x-platform-os':'DESKTOP'};
      const version=clean(capturedAppVersion||document.querySelector('meta[name="app-version"]')?.content||'');
      if(version&&version.length<80)headers['x-app-version']=version;
      if(capturedCountry)headers['x-country']=capturedCountry;
      if(isGuest(capturedGuest))headers['x-guest-userid']=capturedGuest;
      const r=await nativeFetch('https://prod.nd-api.com'+path,{method:'GET',credentials:'include',cache:'no-store',redirect:'error',headers,signal:ctl.signal});
      check();if(!r.ok)throw Error('HTTP '+r.status);
      const raw=await r.text();if(raw.length>16*1024*1024)throw Error('response too large');
      const value=JSON.parse(raw);check();return value;
    };
    // The native Favorites listing and collection membership are independent
    // observations. An unavailable collection endpoint must not hide a valid
    // listing, and a pagination failure must not invalidate verified collections.
    // A session, rate-limit, cancellation, or server failure stops all work.
    const message=e=>String(e?.message||e).slice(0,120);
    const fatal=e=>{try{check();}catch{return true;}return /^HTTP (401|403|429|5\d\d)\b/.test(String(e?.message||e));};
    let accountKey='', collectionStatus='not read', listStatus='not read', collectionListVerified=false;
    const result=()=>({schemaVersion:1,ok:status==='success'&&membershipComplete&&listComplete,status,accountKey,
      ids:[...new Set([...ids,...collectionIds])],listIds:ids,collections,listComplete,membershipComplete,
      collectionStatus,listStatus,collectionListVerified,observedAt:Date.now()});
    try {
      accountKey=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode('dsq-favorites-native-v1:'+identity))),x=>x.toString(16).padStart(2,'0')).join('');
      check();
      if(allowBackground&&accountKey!==plan.backgroundAccountKey){send({ok:false,status:'account-changed'});return;}
      try {
        const rows=await read('/users/favorite-collections');
        if(!Array.isArray(rows)||rows.length>10000)throw Error('invalid collection list');
        const validated=rows.map(c=>({id:String(c?.id||'').toLowerCase(),name:String(c?.name||'').slice(0,200),
          itemCount:typeof c?.itemCount==='number'||typeof c?.itemCount==='string'&&/^\d+$/.test(c.itemCount)?Number(c.itemCount):NaN}));
        if(validated.some(c=>!favoriteIdPattern.test(c.id)||!Number.isSafeInteger(c.itemCount)||c.itemCount<0)||new Set(validated.map(c=>c.id)).size!==validated.length)throw Error('invalid collection list');
        collections=validated;collectionListVerified=true;
        const members=new Map(), known=new Set(collections.map(c=>c.id)), ambiguous=new Set();
        let memberRows=[];
        if(collections.length){
          try{memberRows=await read('/users/favorite-collections/characters');}
          catch(e){if(fatal(e)||!/^HTTP (404|405)$/.test(String(e?.message||e)))throw e;memberRows=[];}
        }
        if(Array.isArray(memberRows))for(const row of memberRows){const id=String(row?.collectionId||'').toLowerCase();if(!known.has(id))continue;if(members.has(id)||ambiguous.has(id)){members.delete(id);ambiguous.add(id);continue;}try{members.set(id,strictFavoriteIds(row.characterIds));}catch{ambiguous.add(id);}}
        let fallbackReads=0;
        for(const c of collections){
          check();let group=members.get(c.id);
          if(!group||group.length!==c.itemCount){
            // Allow one explicit fallback read per announced collection slot. No automatic retries or new
            // background traffic. Do not label unread memberships as empty.
            if(fallbackReads>=NATIVE_COLLECTION_LIMIT){c.membershipStatus='not-verified';continue;}
            fallbackReads++;
            try{group=strictFavoriteIds((await read('/users/favorite-collections/'+c.id+'/characters'))?.characterIds);}catch(e){if(fatal(e))throw e;group=null;}
            await new Promise(resolve=>setTimeout(resolve,150));
          }
          if(!group||group.length!==c.itemCount){c.membershipStatus='count-mismatch';continue;}
          c.ids=group;c.membershipStatus='verified';collectionIds.push(...group);
        }
        membershipComplete=collections.every(c=>c.membershipStatus==='verified');
        collectionStatus=membershipComplete?'success':`${collections.filter(c=>c.membershipStatus==='verified').length}/${collections.length} verified`;
      }catch(e){collectionStatus=message(e);if(fatal(e))throw e;}
      check();
      try{
        const seen=new Set(), cursors=new Set();let cursor=null;
        for(let page=0;page<300;page++){
          const params=new URLSearchParams({limit:'500'});
          if(cursor!==null){
            const serialized=typeof cursor==='string'?cursor:(favoritesCursorEvidence?.identity===identity&&favoritesCursorMode==='json'?JSON.stringify(cursor):null);
            if(!serialized)throw Error('native lastKey encoding not observed; reload Favorites and retry');
            if(cursors.has(serialized))throw Error('repeated native cursor');cursors.add(serialized);params.set('lastKey',serialized);
          }
          const data=await read('/users/favorites/characters?'+params);
          const pageIds=strictFavoriteIds(data?.data);
          if(pageIds.length>500||pageIds.some(id=>seen.has(id)))throw Error('repeated or invalid native page');
          for(const id of pageIds){seen.add(id);ids.push(id);}
          cursor=data.lastKey??null;
          if(cursor===null||cursor===''){listComplete=true;break;}
          if(!pageIds.length)throw Error('empty page with cursor');
          await new Promise(resolve=>setTimeout(resolve,150));
        }
        if(!listComplete)throw Error('native page limit reached');
        listStatus='success';
      }catch(e){listStatus=message(e);if(fatal(e))throw e;}
      check();
      status=membershipComplete&&listComplete?'success':`Collections: ${collectionStatus}; Favorites: ${listStatus}`.slice(0,160);
      send(result());
    }catch(e){
      status=message(e);
      // Never dispatch account evidence after an account/route change. The
      // caller can retain its previous snapshot and explicitly retry later.
      if(!accountKey||!active||(allowBackground?quotaBearerIdentity(capturedToken)!==identity:token!==capturedToken)||!collectionReadRoute()||(!allowBackground&&document.hidden)){send({ok:false,status:'session-changed'});}
      else{send({...result(),ok:false});}
    }finally{clearTimeout(timer);favoritesReadBusy=false;favoritesReadStop=false;}
  }
  // Native favorite checks are repeated before writes; saved/history IDs are not enough.
  // A single explicit native confirmation authorizes only the reviewed IDs and
  // destinations in this tab. Never persist approval, and never accept an
  // arbitrary per-batch "skip confirmation" flag from the event bridge.
  let favoriteRunPermit=null, favoriteRunEpoch=0;
  function revokeFavoriteRun(){favoriteRunPermit=null;favoriteRunEpoch++;}
  function nativeRetryAfter(response){
    const raw=response.headers?.get?.('Retry-After');if(!raw)return 15000;
    const seconds=Number(raw),ms=Number.isFinite(seconds)?seconds*1000:Date.parse(raw)-Date.now();
    return Number.isFinite(ms)?Math.max(1000,Math.ceil(ms)):15000;
  }
  async function authorizeFavoriteRun(requestId,plan){
    const send=value=>window.dispatchEvent(new CustomEvent(FAVORITES_ACCOUNT_RESPONSE,{detail:readResponseDetail({requestId,...value})}));
    const token=capturedToken,identity=quotaBearerIdentity(token);
    if(favoriteRunPermit&&(favoriteRunPermit.token!==token||Date.now()>favoriteRunPermit.expires))revokeFavoriteRun();
    const epoch=favoriteRunEpoch;
    try{
      if(!active||!collectionReadRoute()||document.hidden||!identity||!isJwt(token)||favoritesReadBusy||favoritesWriteBusy||favoriteRunPermit)throw Error('Native writer unavailable or another run active');
      if(!favoriteIdPattern.test(plan?.runId||'')||!['later','collections'].includes(plan.kind))throw Error('Invalid run plan');
      const hash=async prefix=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(prefix+identity))),x=>x.toString(16).padStart(2,'0')).join('');
      const [accountKey,scopeKey]=await Promise.all([hash('dsq-favorites-native-v1:'),hash('dsq-quota-bearer-v1:')]);
      if(accountKey!==plan.accountKey||plan.kind==='later'&&scopeKey!==plan.scopeKey)throw Error('Account changed');
      const current=()=>active&&collectionReadRoute()&&!document.hidden&&token===capturedToken&&epoch===favoriteRunEpoch&&!favoritesReadBusy&&!favoritesWriteBusy&&!favoriteRunPermit;
      if(!current())throw Error('Account or page changed');
      const rows=plan.kind==='later'?[{name:'',collectionId:'',maxItems:0,ids:plan.ids}]:plan.targets;
      if(!Array.isArray(rows)||!rows.length||rows.length>60)throw Error('Invalid run targets');
      const targets=new Map(),all=new Set();
      for(const row of rows){
        const ids=strictFavoriteIds(row?.ids),name=row?.name,collectionId=String(row?.collectionId||'').toLowerCase(),maxItems=row?.maxItems;
        if(!ids.length||!row.ids.every(id=>typeof id==='string')||ids.length>(plan.kind==='later'?10000:2000)||typeof name!=='string'||targets.has(name)||collectionId&&!favoriteIdPattern.test(collectionId)||plan.kind==='collections'&&(!name.trim()||name!==name.trim()||name.length>100||/[\x00-\x1f\x7f]/.test(name)||!Number.isSafeInteger(maxItems)||maxItems<1||maxItems>2000)||ids.some(id=>all.has(id)))throw Error('Invalid or overlapping run targets');
        ids.forEach(id=>all.add(id));targets.set(name,{collectionId,maxItems,ids:new Set(ids)});
      }
      if(!current())throw Error('Account or page changed');
      const message=plan.kind==='later'?`Add up to ${all.size} selected Later bots to main native Favorites? Existing Favorites are skipped. Later and collections stay unchanged.`:`Run all ${all.size} assignments across ${targets.size} native collection(s)?\n${[...targets].map(([name,target])=>name+": "+target.ids.size+(target.collectionId?"":" (may create)")).join("\n")}\nMain-list behavior may change. No unfavoriting or removal from other collections.`;
      if(!window.confirm(message+' Progress is saved in batches. Stop at any time. Continue?'))return send({ok:false,status:'cancelled'});
      if(!current())throw Error('Account or page changed');
      favoriteRunPermit={runId:plan.runId,kind:plan.kind,token,accountKey,scopeKey,targets,expires:Date.now()+180000};
      send({ok:true,runId:plan.runId,accountKey,scopeKey});
    }catch(e){send({ok:false,status:String(e?.message||e).slice(0,160)});}
  }
  function approvedFavoriteBatch(kind,plan,ids,token){
    const permit=favoriteRunPermit,target=permit?.targets.get(kind==='later'?'':plan.name);
    if(!permit||permit.runId!==plan.runId||permit.kind!==kind||permit.token!==token||permit.accountKey!==plan.accountKey||kind==='later'&&permit.scopeKey!==plan.scopeKey||!active||!collectionReadRoute()||(kind!=='collections'&&document.hidden)||Date.now()>permit.expires||!target||kind==='collections'&&(target.collectionId!==String(plan.collectionId||'').toLowerCase()||target.maxItems!==plan.maxItems)||ids.some(id=>!target.ids.has(id)))throw Error('Run approval expired or batch differs from reviewed plan; resume explicitly');
    permit.expires=Date.now()+180000;return {permit,target};
  }
  function finishFavoriteBatch(approval,ids,collectionId){
    if(!approval||favoriteRunPermit!==approval.permit)return;
    if(collectionId)approval.target.collectionId=collectionId;
    for(const id of ids)approval.target.ids.delete(id);
    approval.permit.expires=Date.now()+180000;
  }
  document.addEventListener('visibilitychange',()=>{if(document.hidden&&favoriteRunPermit&&favoriteRunPermit.kind!=='collections'){revokeFavoriteRun();favoritesWriteStop=true;}});
  async function runNativeCollectionBatch(requestId, plan) {
    const transactionId=plan?.transactionId;
    const send=result=>window.dispatchEvent(new CustomEvent(FAVORITES_ACCOUNT_RESPONSE,{detail:readResponseDetail({requestId,...(transactionId?{transactionVersion:1,transactionId}:{}),...result})}));
    if(plan?.transactionVersion!==1||!favoriteIdPattern.test(transactionId||'')){send({ok:false,status:'invalid collection transaction'});return;}
    if(!active||!collectionReadRoute()||favoritesReadBusy||favoritesWriteBusy||!isJwt(capturedToken)){send({ok:false,status:'native collection writer unavailable'});return;}
    const token=capturedToken, identity=quotaBearerIdentity(token);
    const name=typeof plan?.name==='string'?plan.name.trim():'';
    const target=String(plan?.collectionId||'').toLowerCase();let ids;
    const maxItems=plan?.maxItems===undefined?NATIVE_COLLECTION_ITEM_LIMIT:plan.maxItems;
    if(!Number.isSafeInteger(maxItems)||maxItems<1||maxItems>NATIVE_COLLECTION_ITEM_LIMIT){send({ok:false,status:'invalid collection planning size (1–2000)'});return;}
    try{ids=strictFavoriteIds(plan?.ids);}catch{send({ok:false,status:'invalid selection'});return;}
    if(!identity||!/^[a-f0-9]{64}$/.test(plan?.accountKey||'')||!name||name.length>100||/[\x00-\x1f\x7f]/.test(name)||target&&!favoriteIdPattern.test(target)||!ids.length||ids.length>500){send({ok:false,status:'invalid migration plan'});return;}
    // No unattended native writes from CustomEvent or persisted state alone.
    let approval=null;
    if(plan.runId){try{approval=approvedFavoriteBatch('collections',plan,ids,token);}catch(e){send({ok:false,status:e.message});return;}}
    else if(!window.confirm(`Add up to ${ids.length} checked favorite bots to native collection “${name}”?${target?'':' A new collection may be created.'} Main-list behavior may change. QoL will not request unfavoriting or removal from other collections. Continue?`)){send({ok:false,status:'cancelled'});return;}
    favoritesWriteBusy=true;favoritesWriteStop=false;
    const ctl=new AbortController(),timer=setTimeout(()=>ctl.abort(),90000);
    const verified=[],notCurrent=[];let collectionId=target,status='success',verifiedAccountKey=null,retryAfterMs=null;
    const check=()=>{if(!active||!collectionReadRoute()||token!==capturedToken||(!approval&&document.hidden)||ctl.signal.aborted)throw Error('account or page changed');};
    const request=async(path,body)=>{
      check();const headers={Accept:'application/json',Authorization:'Bearer '+token,'x-app-id':'spicychat','x-platform':'WEB','x-platform-os':'DESKTOP'};
      const version=clean(capturedAppVersion||document.querySelector('meta[name="app-version"]')?.content||'');
      if(version&&version.length<80)headers['x-app-version']=version;
      if(capturedCountry)headers['x-country']=capturedCountry;if(isGuest(capturedGuest))headers['x-guest-userid']=capturedGuest;
      const method=body===undefined?'GET':'POST';if(body!==undefined)headers['Content-Type']='application/json';
      const r=await nativeFetch('https://prod.nd-api.com'+path,{method,headers,credentials:'include',cache:'no-store',redirect:'error',signal:ctl.signal,...(body===undefined?{}:{body:JSON.stringify(body)})});
      check();if(!r.ok){
        // Preserve a bounded machine-readable rejection code when the native
        // service supplies one. A generic 4xx is not proof of a capacity limit.
        let code='';if([400,409,422].includes(r.status)){try{const raw=await r.text();if(raw.length<=16384){const data=JSON.parse(raw),candidate=data?.code??data?.errorCode??data?.error?.code;if(typeof candidate==='string'&&/^[A-Za-z0-9_.-]{1,80}$/.test(candidate))code=candidate;}}catch{}}
        if(r.status===429)retryAfterMs=nativeRetryAfter(r);
        throw Error('HTTP '+r.status+(code?' · '+code:''));
      }const raw=await r.text();if(raw.length>16*1024*1024)throw Error('response too large');const value=JSON.parse(raw);check();return value;
    };
    try{
      const accountKey=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode('dsq-favorites-native-v1:'+identity))),x=>x.toString(16).padStart(2,'0')).join('');
      check();if(accountKey!==plan.accountKey)throw Error('different account; saved queue not run');verifiedAccountKey=accountKey;
      const readCollections=async()=>{const rows=await request('/users/favorite-collections');if(!Array.isArray(rows)||rows.length>10000||rows.some(c=>!favoriteIdPattern.test(String(c?.id||''))||typeof c.name!=='string')||new Set(rows.map(c=>c.id.toLowerCase())).size!==rows.length)throw Error('invalid native collection list');return rows;};
      let rows=await readCollections();
      if(collectionId){if(!rows.some(c=>c.id.toLowerCase()===collectionId&&c.name===name))throw Error('target collection changed or missing');}
      else {
        // A prior creation may have succeeded without a reply. Do not create a
        // duplicate when resuming. An exact, unique name can be reused only
        // after the current explicit confirmation.
        const existing=rows.filter(c=>c.name===name);
        if(existing.length>1)throw Error('multiple collections have this name; select an existing target');
        if(existing.length===1)collectionId=existing[0].id.toLowerCase();
        else{
          if(favoritesWriteStop)throw Error('stopped');
          if(rows.length>=NATIVE_COLLECTION_LIMIT)throw Error('native collection count limit reached (60; local guard)');
          const created=await request('/users/favorite-collections',{name});
          collectionId=String(created?.collection?.id||'').toLowerCase();
          if(!favoriteIdPattern.test(collectionId))throw Error('collection creation not verified; check native list before retry');
          rows=await readCollections();if(!rows.some(c=>c.id.toLowerCase()===collectionId&&c.name===name))throw Error('created collection not verified');
        }
      }
      const path='/users/favorite-collections/'+collectionId+'/characters';
      const existing=new Set(strictFavoriteIds((await request(path))?.characterIds));
      {const row=rows.find(c=>String(c.id).toLowerCase()===collectionId);if(row?.itemCount==null||!Number.isSafeInteger(Number(row.itemCount))||Number(row.itemCount)!==existing.size)throw Error('collection count unavailable or changed; rescan');}
      let currentCount=existing.size;
      // A previous interrupted batch may already have succeeded.
      for(const id of ids)if(existing.has(id))verified.push(id);
      const pending=ids.filter(id=>!existing.has(id));
      for(let i=0;i<pending.length;i+=20){
        check();if(favoritesWriteStop){status='stopped';break;}
        const group=pending.slice(i,i+20);
        const liked=new Set(strictFavoriteIds((await request('/users/favorites/characters/check',{ids:group}))?.likedIds));
        if([...liked].some(id=>!group.includes(id)))throw Error('favorite check returned unexpected IDs');
        const eligible=group.filter(id=>liked.has(id));notCurrent.push(...group.filter(id=>!liked.has(id)));
        const current=eligible.slice(0,Math.max(0,maxItems-currentCount));
        if(favoritesWriteStop){status='stopped';break;}
        if(current.length){
          const result=await request(path,{characterIds:current});
          if(!result||typeof result!=='object'||!Object.hasOwn(result,'added'))throw Error('native add result ambiguous; resume to verify');
          const membership=await request('/users/favorite-collections/membership',{characterIds:current});
          if(!membership||Number(membership[collectionId])!==current.length){const actual=new Set(strictFavoriteIds((await request(path))?.characterIds));if(!current.every(id=>actual.has(id)))throw Error('collection add not fully verified; resume to recheck');}
          verified.push(...current);currentCount+=current.length;
        }
        if(current.length<eligible.length){status='collection capacity reached ('+maxItems+'; local guard); remaining IDs retained';break;}
        if(i+20<pending.length)await new Promise(r=>setTimeout(r,300));
      }
    }catch(e){status=String(e?.message||e).slice(0,160);}
    finally{clearTimeout(timer);favoritesWriteBusy=false;favoritesWriteStop=false;}
    // If the session changed, the saved plan will be reconciled on a later
    // explicit resume rather than accepting results across accounts.
    if(token!==capturedToken||!collectionReadRoute()||(!approval&&document.hidden)){send({ok:false,status:'session changed; resume to verify'});return;}
    if(verifiedAccountKey)finishFavoriteBatch(approval,[...verified,...notCurrent],collectionId);
    send({ok:status==='success',status,collectionId,verified,notCurrent,retryAfterMs,...(transactionId&&verifiedAccountKey?{accountKey:verifiedAccountKey}: {})});
  }
  // Account-bound organizer readback. Only the already observed check contract
  // is used; no guessed favorite creation or collection-removal endpoint.
  async function organizerRead(requestId, action, plan) {
    const send=value=>window.dispatchEvent(new CustomEvent(FAVORITES_ACCOUNT_RESPONSE,{detail:readResponseDetail({requestId,...value})}));
    const token=capturedToken,identity=quotaBearerIdentity(token);
    const readScanIdentity=action==='organizer-account'&&plan?.readScanIdentity===true;
    if(!active||!collectionReadRoute()||(!readScanIdentity&&document.hidden)||!identity)return send({ok:false,status:'account-unverified'});
    const hash=async prefix=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(prefix+identity))),x=>x.toString(16).padStart(2,'0')).join('');
    const check=()=>{if(!active||!collectionReadRoute()||(!readScanIdentity&&document.hidden)||(readScanIdentity?quotaBearerIdentity(capturedToken)!==identity:token!==capturedToken))throw Error('account or page changed');};
    let ownsRead=false, timer=null,retryAfterMs=null;
    try{
      const [accountKey,scopeKey]=await Promise.all([hash('dsq-favorites-native-v1:'),hash('dsq-quota-bearer-v1:')]);check();
      if(action==='organizer-account')return send({ok:true,accountKey,scopeKey});
      if(plan?.accountKey!==accountKey||favoritesReadBusy||favoritesWriteBusy)throw Error('account changed or native work in progress');
      const ids=strictFavoriteIds(plan.ids);if(!ids.length||ids.length>500)throw Error('invalid check batch');
      const collectionId=String(plan.collectionId||'').toLowerCase();if(collectionId&&!favoriteIdPattern.test(collectionId))throw Error('invalid target collection');
      favoritesReadBusy=true;favoritesReadStop=false;ownsRead=true;
      const ctl=new AbortController();timer=setTimeout(()=>ctl.abort(),90000);
      const likedIds=[];
      for(let i=0;i<ids.length;i+=20){
        check();if(favoritesReadStop||ctl.signal.aborted)throw Error('check stopped');
        const group=ids.slice(i,i+20),headers={Accept:'application/json',Authorization:'Bearer '+token,'Content-Type':'application/json','x-app-id':'spicychat','x-platform':'WEB','x-platform-os':'DESKTOP'};
        const version=clean(capturedAppVersion||document.querySelector('meta[name="app-version"]')?.content||'');if(version&&version.length<80)headers['x-app-version']=version;
        if(capturedCountry)headers['x-country']=capturedCountry;if(isGuest(capturedGuest))headers['x-guest-userid']=capturedGuest;
        const response=await nativeFetch('https://prod.nd-api.com/users/favorites/characters/check',{method:'POST',headers,credentials:'include',cache:'no-store',redirect:'error',signal:ctl.signal,body:JSON.stringify({ids:group})});
        check();if(!response.ok){if(response.status===429)retryAfterMs=nativeRetryAfter(response);throw Error('HTTP '+response.status);}
        const raw=await response.text();if(raw.length>65536)throw Error('check response too large');
        const liked=strictFavoriteIds(JSON.parse(raw)?.likedIds);if(liked.some(id=>!group.includes(id)))throw Error('unexpected check IDs');
        likedIds.push(...liked);if(i+20<ids.length)await new Promise(r=>setTimeout(r,300));
      }
      let memberIds=null;
      if(collectionId){
        check();if(favoritesReadStop)throw Error('check stopped');
        const headers={Accept:'application/json',Authorization:'Bearer '+token,'x-app-id':'spicychat','x-platform':'WEB','x-platform-os':'DESKTOP'};
        const version=clean(capturedAppVersion||document.querySelector('meta[name="app-version"]')?.content||'');if(version&&version.length<80)headers['x-app-version']=version;
        if(capturedCountry)headers['x-country']=capturedCountry;if(isGuest(capturedGuest))headers['x-guest-userid']=capturedGuest;
        const response=await nativeFetch('https://prod.nd-api.com/users/favorite-collections/'+collectionId+'/characters',{method:'GET',headers,credentials:'include',cache:'no-store',redirect:'error',signal:ctl.signal});
        check();if(!response.ok){if(response.status===429)retryAfterMs=nativeRetryAfter(response);throw Error('HTTP '+response.status);}
        const raw=await response.text();if(raw.length>16*1024*1024)throw Error('collection response too large');
        const members=new Set(strictFavoriteIds(JSON.parse(raw)?.characterIds));memberIds=likedIds.filter(id=>members.has(id));
      }
      check();if(favoritesReadStop)throw Error('check stopped');send({ok:true,accountKey,scopeKey,likedIds,...(collectionId?{collectionId,memberIds}:{})});
    }catch(e){send({ok:false,status:String(e?.message||e).slice(0,160),retryAfterMs});}
    finally{if(timer)clearTimeout(timer);if(ownsRead){favoritesReadBusy=false;favoritesReadStop=false;}}
  }
  // Native contract observed in the Dec 15 HAR: PATCH /v2/users/settings
  // {likedBot: UUID}, success 200 with empty object. Never send likedBots,
  // unlikedBot, or a replacement settings record. Independent check readback.
  async function organizerAddFavorites(requestId, plan) {
    const send=value=>window.dispatchEvent(new CustomEvent(FAVORITES_ACCOUNT_RESPONSE,{detail:readResponseDetail({requestId,...value})}));
    const token=capturedToken,identity=quotaBearerIdentity(token);
    let owns=false,timer=null,accountKey='',scopeKey='',checkedIds=[],likedIds=[],attempted=0,status='complete',approval=null,retryAfterMs=null;
    try {
      if(!active||!collectionReadRoute()||document.hidden||!identity||!isJwt(token)||favoritesReadBusy||favoritesWriteBusy)throw Error('Native Favorites writer unavailable');
      const ids=strictFavoriteIds(plan?.ids);
      if(!ids.length||ids.length>50||!plan.ids.every(id=>typeof id==='string'))throw Error('Invalid Favorites batch (1–50)');
      const hash=async prefix=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(prefix+identity))),x=>x.toString(16).padStart(2,'0')).join('');
      const [a,b]=await Promise.all([hash('dsq-favorites-native-v1:'),hash('dsq-quota-bearer-v1:')]);accountKey=a;scopeKey=b;
      if(plan.accountKey!==a||plan.scopeKey!==b||!active||!collectionReadRoute()||document.hidden||token!==capturedToken||favoritesReadBusy||favoritesWriteBusy)throw Error('Account changed or native work in progress');
      if(plan.runId)approval=approvedFavoriteBatch('later',plan,ids,token);
      else if(!window.confirm(`Add up to ${ids.length} selected Later bots to main native Favorites? Existing Favorites are skipped. No collections or Later entries will be changed. Stop on the first failed request. Continue?`))return send({ok:false,status:'cancelled'});
      favoritesWriteBusy=true;favoritesWriteStop=false;owns=true;
      const ctl=new AbortController();timer=setTimeout(()=>ctl.abort(),90000);
      const guard=()=>{if(!active||!collectionReadRoute()||document.hidden||token!==capturedToken||ctl.signal.aborted)throw Error('Account, page or request deadline changed');};
      const running=()=>{guard();if(favoritesWriteStop)throw Error('Stopped; recheck before resuming');};
      const headers={Accept:'application/json',Authorization:'Bearer '+token,'Content-Type':'application/json','x-app-id':'spicychat','x-platform':'WEB','x-platform-os':'DESKTOP'};
      const version=clean(capturedAppVersion||document.querySelector('meta[name="app-version"]')?.content||'');if(version&&version.length<80)headers['x-app-version']=version;
      if(capturedCountry)headers['x-country']=capturedCountry;if(isGuest(capturedGuest))headers['x-guest-userid']=capturedGuest;
      const request=async(path,method,body)=>{running();const r=await nativeFetch('https://prod.nd-api.com'+path,{method,headers,credentials:'include',cache:'no-store',redirect:'error',signal:ctl.signal,body:JSON.stringify(body)});guard();if(!r.ok){if(r.status===429)retryAfterMs=nativeRetryAfter(r);throw Error('HTTP '+r.status+'; stopped, recheck before resuming');}return r;};
      const checkGroup=async group=>{const r=await request('/users/favorites/characters/check','POST',{ids:group}),raw=await r.text();guard();if(raw.length>65536)throw Error('Favorite verification response too large');const ids=strictFavoriteIds(JSON.parse(raw)?.likedIds);if(ids.some(id=>!group.includes(id)))throw Error('Unexpected Favorite verification IDs');return ids;};
      for(let i=0;i<ids.length;i+=10){
        running();const group=ids.slice(i,i+10),before=await checkGroup(group),existing=new Set(before),missing=group.filter(id=>!existing.has(id));
        // Already-favorited IDs have independent current evidence, even if a
        // later PATCH is rejected or its result is uncertain.
        checkedIds.push(...before);likedIds.push(...before);
        for(const id of missing){running();attempted++;await request('/v2/users/settings','PATCH',{likedBot:id});await new Promise(r=>setTimeout(r,300));}
        if(missing.length){const after=await checkGroup(group),afterSet=new Set(after);checkedIds.push(...missing);likedIds=likedIds.filter(id=>!group.includes(id));likedIds.push(...after);
          if(missing.some(id=>!afterSet.has(id))||before.some(id=>!afterSet.has(id)))throw Error('Native readback did not confirm every Favorite; stopped');
        }
        if(i+10<ids.length)await new Promise(r=>setTimeout(r,300));
      }
      guard();
    }catch(e){status=String(e?.message||'Native Favorites operation stopped').slice(0,160);}
    finally{if(timer)clearTimeout(timer);if(owns){favoritesWriteBusy=false;favoritesWriteStop=false;}}
    // No results may cross a session boundary. An uncertain write is never
    // automatically retried; the next explicit operation checks first.
    if(!owns||!active||!collectionReadRoute()||document.hidden||token!==capturedToken)return send({ok:false,status:owns?'Account or page changed; recheck on resume':status});
    finishFavoriteBatch(approval,likedIds);
    send({ok:true,accountKey,scopeKey,checkedIds:[...new Set(checkedIds)],likedIds:[...new Set(likedIds)],attempted,status,retryAfterMs});
  }
  // One explicit Home recommendation Favorite, using the same observed native
  // PATCH/check contract as the organizer. Explicit single-ID removal is separate from all collection operations.
  async function recommendationFavorite(requestId,plan){
    const send=value=>window.dispatchEvent(new CustomEvent(FAVORITES_ACCOUNT_RESPONSE,{detail:readResponseDetail({requestId,...value})}));
    const token=capturedToken,identity=quotaBearerIdentity(token),id=String(plan?.id||'').toLowerCase(),route=location.href;
    const readOnly=Array.isArray(plan?.ids);const ids=readOnly?[...new Set(plan.ids.map(v=>String(v||'').toLowerCase()))]:[id];
    const home=/^\/(?:discover|recommended-bots|recommendations)?\/?$/i.test(location.pathname);
    const guard=()=>active&&home&&location.href===route&&!document.hidden&&token===capturedToken;
    if(!guard()||!identity||!isJwt(token)||(!ids.length||ids.length>20||ids.some(v=>!favoriteIdPattern.test(v)))||favoritesReadBusy||favoritesWriteBusy)return send({ok:false,status:'Native Favorites busy or unavailable'});
    const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode('dsq-favorites-native-v1:'+identity))),x=>x.toString(16).padStart(2,'0')).join('');
    if(hash!==plan.accountKey||!guard()||favoritesReadBusy||favoritesWriteBusy)return send({ok:false,status:'Account changed or native work in progress'});
    if(!readOnly&&typeof plan?.favorite!=='boolean')return send({ok:false,status:'Invalid Favorite action'});
    const desired=plan.favorite;
    if(!readOnly&&!window.confirm(desired?'Add this chatbot to your native Favorites?':'Remove this chatbot from your native Favorites?'))return send({ok:false,status:'cancelled'});
    if(readOnly){favoritesReadBusy=true;favoritesReadStop=false;}else{favoritesWriteBusy=true;favoritesWriteStop=false;}const ctl=new AbortController(),timer=setTimeout(()=>ctl.abort(),20000);
    try{
      const headers={Accept:'application/json',Authorization:'Bearer '+token,'Content-Type':'application/json','x-app-id':'spicychat','x-platform':'WEB','x-platform-os':'DESKTOP'};
      const version=clean(capturedAppVersion||'');if(version)headers['x-app-version']=version;
      if(capturedCountry)headers['x-country']=capturedCountry;if(isGuest(capturedGuest))headers['x-guest-userid']=capturedGuest;
      const request=async(path,method,body)=>{if(!guard()||(readOnly?favoritesReadStop:favoritesWriteStop))throw Error('Account, page or operation changed');const r=await nativeFetch('https://prod.nd-api.com'+path,{method,headers,credentials:'include',cache:'no-store',redirect:'error',signal:ctl.signal,body:JSON.stringify(body)});if(!r.ok||!guard())throw Error('Favorite not verified (HTTP '+r.status+')');return r;};
      const checkIds=async()=>{const r=await request('/users/favorites/characters/check','POST',{ids});const data=await r.json();if(!Array.isArray(data?.likedIds)||data.likedIds.some(v=>!ids.includes(v)))throw Error('Unexpected native Favorite readback');return data.likedIds;};
      if(readOnly){const likedIds=await checkIds();if(!guard())throw Error('Account or page changed');return send({ok:true,accountKey:hash,likedIds});}
      const check=async()=>(await checkIds()).includes(id);
      const before=await check();
      if(before!==desired){
        await request('/v2/users/settings','PATCH',desired?{likedBot:id}:{unlikedBot:id});
        if(await check()!==desired)throw Error('Native Favorite readback did not confirm the requested change. No automatic retry.');
      }
      if(!guard())throw Error('Account or page changed');send({ok:true,id,accountKey:hash,favorite:desired});
    }catch(e){send({ok:false,status:String(e.message||e).slice(0,160)});}finally{clearTimeout(timer);if(readOnly){favoritesReadBusy=false;favoritesReadStop=false;}else{favoritesWriteBusy=false;favoritesWriteStop=false;}}
  }
  window.addEventListener(FAVORITES_ACCOUNT_REQUEST, event => {
    const detail=bridgeDetail(event),requestId=clean(detail.requestId);
    if(!/^[a-z0-9-]{12,90}$/i.test(requestId))return;
    if(detail.action==='end-favorite-run'){if(favoriteRunPermit?.runId===detail.plan?.runId){revokeFavoriteRun();if(favoritesWriteBusy)favoritesWriteStop=true;}return;}
    if(detail.action==='stop-collection-write'){favoritesWriteStop=true;revokeFavoriteRun();return;}
    if(detail.action==='stop-collection-read'){favoritesReadStop=true;return;}
    if(detail.action==='recommendation-favorite'){void recommendationFavorite(requestId,detail.plan);return;}
    if (!active || !collectionReadRoute()) return;
    if(['organizer-account','organizer-check'].includes(detail.action)){void organizerRead(requestId,detail.action,detail.plan);return;}
    if(detail.action==='authorize-favorite-run'){void authorizeFavoriteRun(requestId,detail.plan);return;}
    if(detail.action==='organizer-add-favorites'){void organizerAddFavorites(requestId,detail.plan);return;}
    if(detail.action==='read-collections'){void readCollectionSnapshot(requestId,detail.plan);return;}
    if(detail.action==='collection-write'){void runNativeCollectionBatch(requestId,detail.plan);return;}
    if (!['read', 'read-fresh'].includes(String(detail.action || ''))) return;
    if (detail.action === 'read-fresh') {
      // The last observed native settings GET is not a fresh verification.
      // Never claim it proves a just-submitted unfavorite persisted.
      try { window.dispatchEvent(new CustomEvent(FAVORITES_ACCOUNT_RESPONSE, {
        detail: { requestId, ok: false, status: 'fresh-account-verification-unavailable' }
      })); } catch {}
      return;
    }
    const valid = nativeFavoriteIdentity && nativeFavoriteIdentity===quotaBearerIdentity(capturedToken) && Array.isArray(nativeFavoriteIds) && nativeFavoriteObservedAt &&
      Date.now() - nativeFavoriteObservedAt < 10 * 60 * 1000;
    try {
      window.dispatchEvent(new CustomEvent(FAVORITES_ACCOUNT_RESPONSE, {
        detail: valid
          ? { requestId, ok: true, ids: [...nativeFavoriteIds], observedAt: nativeFavoriteObservedAt,
              status: 'authenticated-native-observation' }
          : { requestId, ok: false, status: 'native-observation-needed' }
      }));
    } catch {}
  });

  // Only observe the one native write explicitly armed by the JSON import.
  // No request content, keywords, tokens or response bodies leave this bridge.
  function lorebookImportAttempt(input, method) {
    const arm = active && document.documentElement?.getAttribute('data-ds-lorebook-import-attempt');
    if (!arm) return null;
    const url = parseApiUrl(input);
    const match = url?.hostname === API_HOST && url.pathname.match(/^\/lorebooks\/([0-9a-f-]{36})\/entries(?:\/([0-9a-f-]{36}))?\/?$/i);
    const [attemptId, bookId, kind] = String(arm || '').split(':');
    if (!active || !match || match[1].toLowerCase() !== bookId || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(attemptId)) return null;
    const verb = String(method || 'GET').toUpperCase();
    if (kind === 'create' ? verb !== 'POST' || !!match[2] : !['PUT','PATCH','POST'].includes(verb) || !match[2]) return null;
    // Each armed attempt belongs to one native request, not any later save.
    document.documentElement.removeAttribute('data-ds-lorebook-import-attempt');
    return {attemptId, bookId, targetId:match[2] || '', kind};
  }
  function lorebookImportResponse(attempt, status, data) {
    if (!attempt) return;
    const value = data?.entry || data?.data?.entry || data?.data || data;
    const id = String(value?.id || value?.entryId || value?.entry_id || attempt.targetId || '');
    const returnedBook = String(value?.lorebookId || value?.lorebook_id || attempt.bookId).toLowerCase();
    try { window.dispatchEvent(new CustomEvent('ds-qol-lorebook-import-response-v1', {detail:{attemptId:attempt.attemptId, bookId:attempt.bookId, status:Number(status)||0, entryId:returnedBook===attempt.bookId && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)?id:''}})); } catch {}
  }
  // Only reuse the character response the native chat already requested. Keep
  // one route-local projection in memory, never the greeting or definition.
  let nativePersonaRuleMetadata = null;
  function nativePersonaRuleBot(input, method) {
    if (!active || String(method || 'GET').toUpperCase() !== 'GET') return '';
    const route = location.pathname.match(/^\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?chat\/([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})\/?$/i);
    const url = parseApiUrl(input);
    const match = url?.origin === 'https://prod.nd-api.com' && url.pathname.match(/^\/v2\/characters\/([0-9a-f-]{36})\/?$/i);
    return route && match && route[1].toLowerCase() === match[1].toLowerCase() ? match[1].toLowerCase() : '';
  }
  function captureNativePersonaRuleMetadata(id, route, data, token, guest) {
    if (!active || route !== location.pathname || token !== capturedToken || guest !== capturedGuest) return;
    const value = data?.data?.character || data?.character || data?.data || data;
    const returned = String(value?.id || value?.character_id || value?.characterId || value?.uuid || '').toLowerCase();
    if (returned !== id) return;
    const fields = {characterId:id};
    const textFields={name:value.name ?? value.character_name ?? value.characterName, title:value.title ?? value.subtitle ?? value.headline, description:value.description ?? value.short_description ?? value.shortDescription ?? value.title};
    for (const [key,text] of Object.entries(textFields)) if (typeof text === 'string' && text.length <= 16000) fields[key] = text;
    const tags = value.tags ?? value.tag_names ?? value.tagNames ?? value.categories;
    if (typeof tags === 'string' && tags.length <= 16000) fields.tags = tags;
    else if (Array.isArray(tags) && tags.length <= 200 && tags.every(tag => typeof tag === 'string' || typeof (tag?.name ?? tag?.label ?? tag?.title) === 'string')) fields.tags = tags.map(tag => typeof tag === 'string' ? tag : tag.name ?? tag.label ?? tag.title);
    if (Object.keys(fields).length === 1) return;
    nativePersonaRuleMetadata = {route, token, guest, fields, capturedAt:Date.now()};
    window.dispatchEvent(new CustomEvent('ds-qol-native-persona-rule-ready-v1', {detail: id}));
  }
  window.addEventListener('ds-qol-native-persona-rule-read-v1', event => {
    const cached = nativePersonaRuleMetadata;
    if (!active || !cached || Date.now()-cached.capturedAt > 300000 || cached.route !== location.pathname || cached.token !== capturedToken || cached.guest !== capturedGuest || cached.fields.characterId !== String(event.detail || '').toLowerCase()) return;
    window.dispatchEvent(new CustomEvent('ds-qol-native-persona-rule-result-v1', {detail:JSON.stringify(cached.fields)}));
  });
  // A deliberately narrow clone receipt observer. Unknown endpoint/payload
  // shapes are ignored; similar message content is never ancestry evidence.
  const cloneUUID=v=>typeof v==='string'&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(v);
  function nativeCloneAttempt(input,init){
    if(!active)return null;
    const url=parseApiUrl(input),method=String(init?.method||(input instanceof Request?input.method:'GET')).toUpperCase();
    if(method!=='POST'||url?.origin!=='https://'+API_HOST||!/\/clone\/?$/i.test(url.pathname)||!url.pathname.includes('/conversations/'))return null;
    const token=String(new Headers(init?.headers??(input instanceof Request?input.headers:undefined)).get('authorization')||'').replace(/^bearer\s+/i,'');
    const identity=statsIdentity;
    if(!token||identity?.token!==token||capturedToken!==token||Date.now()-identity.at>300000)return null;
    const match=url.pathname.match(/\/conversations\/([0-9a-f-]{36})\/clone\/?$/i);
    if(!cloneUUID(match?.[1]))return null;
    return {token,account:identity.id,source:match[1].toLowerCase()};
  }
  async function nativeCloneReceipt(attempt,response){
    if(!response?.ok||!active||capturedToken!==attempt.token||statsIdentity?.id!==attempt.account)return;
    const reader=response.clone().body?.getReader();if(!reader)return;
    let size=0,raw='';const decode=new TextDecoder();
    try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>65536){void reader.cancel().catch(()=>{});return;}raw+=decode.decode(value,{stream:true});}raw+=decode.decode();}finally{reader.releaseLock();}
    const result=JSON.parse(raw),row=result?.conversation??result?.data?.conversation??result?.data??result;
    const source=row?.source_conversation_id??result?.source_conversation_id,dest=row?.id??row?.conversation_id,bot=row?.character_id??row?.bot_id;
    // Require explicit echoed source and distinct destination, not just a new ID.
    if(!cloneUUID(source)||source.toLowerCase()!==attempt.source||!cloneUUID(dest)||dest.toLowerCase()===attempt.source||!cloneUUID(bot))return;
    const message=row.source_message_id??result.source_message_id,mode=row.clone_type??result.clone_type;
    if(!active||capturedToken!==attempt.token||statsIdentity?.id!==attempt.account)return;
    const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode('dsq-your-stats-native-account-v1:'+(cloneUUID(attempt.account)?attempt.account.toLowerCase():attempt.account)));
    if(!active||capturedToken!==attempt.token||statsIdentity?.id!==attempt.account)return;
    const scope=Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('');
    window.dispatchEvent(new CustomEvent('ds-qol-native-clone-evidence-v1',{detail:JSON.stringify({scope,source:attempt.source,destination:dest.toLowerCase(),bot:bot.toLowerCase(),sourceMessageId:cloneUUID(message)?message.toLowerCase():null,mode:['full','partial'].includes(mode)?mode:null,observedAt:Date.now()})}));
  }
  // Mutation receipts invalidate a saved capture; they never increment counts.
  // Only the known exact native history resource on the matching chat route qualifies.
  function historyMutationAttempt(input,method,token){
    if(!active||!['POST','PUT','PATCH','DELETE'].includes(String(method||'').toUpperCase()))return null;
    const url=parseApiUrl(input),match=url?.pathname.match(/^\/characters\/([0-9a-f-]{36})\/messages\/([0-9a-f-]{36})\/?$/i);
    const route=location.pathname.toLowerCase().match(/^\/(?:[a-z]{2}\/)?chat\/([0-9a-f-]{36})\/([0-9a-f-]{36})\/?$/i);
    if(url?.origin!=='https://'+API_HOST||!route||!cloneUUID(route[1])||!cloneUUID(route[2])||!token||capturedToken!==token||statsIdentity?.token!==token||Date.now()-statsIdentity.at>300000)return null;
    const bot=route[1],conversation=route[2],verb=String(method).toUpperCase();
    const clear=verb==='DELETE'&&url.pathname.toLowerCase().replace(/\/$/,'')==='/conversations/'+conversation+'/messages';
    const update=verb==='PATCH'&&url.pathname.toLowerCase().replace(/\/$/,'')==='/conversation/'+conversation;
    if(!clear&&!update&&(!match||match[1].toLowerCase()!==bot||match[2].toLowerCase()!==conversation))return null;
    return {bot,conversation,token,account:statsIdentity.id,kind:clear?'clear':'mutation'};
  }
  async function historyMutationReceipt(attempt,status){
    if(!attempt||!Number.isInteger(status)||status<200||status>=300||!active||capturedToken!==attempt.token||statsIdentity?.id!==attempt.account)return;
    const scope=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode('dsq-your-stats-native-account-v1:'+(cloneUUID(attempt.account)?attempt.account.toLowerCase():attempt.account)))),b=>b.toString(16).padStart(2,'0')).join('');
    if(active&&capturedToken===attempt.token&&statsIdentity?.id===attempt.account)window.dispatchEvent(new CustomEvent('ds-qol-native-history-invalidated-v1',{detail:JSON.stringify({scope,bot:attempt.bot,conversation:attempt.conversation,kind:attempt.kind,at:Date.now()})}));
  }
  function creationAttempt(input,method,token){
    if(!active||String(method).toUpperCase()!=='POST'||!token||token!==capturedToken||statsIdentity?.token!==token||Date.now()-statsIdentity.at>300000)return null;
    const url=parseApiUrl(input),m=url?.pathname.match(/^\/characters\/([0-9a-f-]{36})\/conversations\/?$/i),route=location.pathname.toLowerCase().match(/^\/(?:[a-z]{2}\/)?chat\/([0-9a-f-]{36})(?:\/([0-9a-f-]{36}))?\/?$/i);
    if(url?.origin!=='https://'+API_HOST||!m||!route||!cloneUUID(m[1])||m[1].toLowerCase()!==route[1])return null;
    return {token,account:statsIdentity.id,bot:route[1],oldConversation:route[2]||null,kind:'creation'};
  }
  async function creationReceipt(attempt,result,status){
    if(!result||result.error||result.success===false)return;
    const row=result.conversation??result.data?.conversation??result.data??result,id=row?.conversation_id??row?.id??result.conversation_id,bot=row?.character_id??row?.bot_id;
    if(!cloneUUID(id)||id.toLowerCase()===attempt.oldConversation||bot!=null&&(!cloneUUID(bot)||bot.toLowerCase()!==attempt.bot))return;
    await historyMutationReceipt({...attempt,conversation:id.toLowerCase()},status);
  }
  function memoryObservationAttempt(input,method,token){
    if(!active||document.documentElement?.getAttribute('data-dsq-passive-memory-evidence')!=='1'||String(method||'GET').toUpperCase()!=='GET')return null;
    const url=parseApiUrl(input),m=url?.pathname.match(/^\/conversations\/([0-9a-f-]{36})\/memories\/?$/i),route=location.pathname.toLowerCase().match(/^\/(?:[a-z]{2}\/)?chat\/([0-9a-f-]{36})\/([0-9a-f-]{36})\/?$/i);
    if(url?.origin!=='https://'+API_HOST||!m||!route||!cloneUUID(route[1])||m[1].toLowerCase()!==route[2]||['last_id','cursor','offset','page','lastKey'].some(k=>url.searchParams.has(k))||!token||token!==capturedToken||statsIdentity?.token!==token||Date.now()-statsIdentity.at>300000)return null;
    return {token,account:statsIdentity.id,bot:route[1],conversation:route[2],path:location.pathname,at:Date.now()};
  }
  async function memoryObservationReceipt(attempt,data){
    const current=()=>active&&attempt.token===capturedToken&&statsIdentity?.id===attempt.account&&location.pathname===attempt.path;
    if(!current())return;
    const rows=Array.isArray(data)?data:Array.isArray(data?.memories)?data.memories:Array.isArray(data?.data?.memories)?data.data.memories:Array.isArray(data?.data)?data.data:null;
    if(!rows||rows.length>5000||rows.some(r=>!r||typeof r!=='object'||Array.isArray(r)))return;
    const ids=rows.map(r=>String(r.id||'').toLowerCase());
    // Native memory keys may be composite conversation/message IDs.
    const valid=id=>cloneUUID(id)||id.startsWith(attempt.conversation+'.')&&cloneUUID(id.slice(37));
    if(ids.some(id=>!valid(id))||new Set(ids).size!==ids.length)return;
    const count={observed:rows.length,auto:rows.filter(r=>r.memory_type==='auto').length,user:rows.filter(r=>r.memory_type==='user').length,pinned:rows.filter(r=>r.is_pinned===true).length};
    const scope=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode('dsq-your-stats-native-account-v1:'+(cloneUUID(attempt.account)?attempt.account.toLowerCase():attempt.account)))),b=>b.toString(16).padStart(2,'0')).join('');
    if(current())window.dispatchEvent(new CustomEvent('ds-qol-native-memory-evidence-v1',{detail:JSON.stringify({scope,bot:attempt.bot,conversation:attempt.conversation,at:attempt.at,...count})}));
  }
  async function boundedObservedResponse(response,limit){
    if(!response?.ok||Number(response.headers?.get('content-length')||0)>limit)return null;
    const reader=response.clone().body?.getReader();if(!reader)return;
    let bytes=0;const chunks=[];
    try{while(true){const {done,value}=await reader.read();if(done)break;bytes+=value.byteLength;if(bytes>limit){void reader.cancel().catch(()=>{});return null;}chunks.push(value);}}finally{reader.releaseLock();}
    const all=new Uint8Array(bytes);let offset=0;for(const c of chunks){all.set(c,offset);offset+=c.length;}
    return JSON.parse(new TextDecoder().decode(all));
  }
  async function observeMemoryResponse(attempt,response){const data=await boundedObservedResponse(response,1048576);if(data)await memoryObservationReceipt(attempt,data);}
  function observedFetch(input, init) {
    let historySeq = 0;
    let historyStartedAt = 0;
    try {
      if (active) rememberRecombeeSignedRequest(input instanceof Request ? input.url : input);
      if (active && urlIsApi(input)) {
        scanHeaders(input instanceof Request ? input.headers : null);
        scanHeaders(init?.headers);
        if (urlIsNativeHistoryApi(input)) {
          historyStartedAt = Date.now();
          historySeq = noteNativeHistoryRequest(input, "fetch");
        }
      }
    } catch {}

    const quotaRead=quotaProfileRequest(input,init?.method||(input instanceof Request?input.method:'GET'));
    let quotaBearer=null;
    if(quotaRead)try{
      const headers=new Headers(init?.headers??(input instanceof Request?input.headers:undefined));
      quotaBearer=quotaBearerIdentity(String(headers.get('authorization')||'').replace(/^bearer\s+/i,''));
    }catch{}
    const favoritesSettings = active && isNativeFavoritesSettingsRead(input, init?.method || (input instanceof Request ? input.method : 'GET'));
    const favoritePage = active && favoriteListUrl(input,init?.method||(input instanceof Request?input.method:'GET'));
    const favoritePageToken=capturedToken;
    const importAttempt = lorebookImportAttempt(input, init?.method || (input instanceof Request ? input.method : "GET"));
    const personaBot = nativePersonaRuleBot(input, init?.method || (input instanceof Request ? input.method : 'GET'));
    const personaRoute = location.pathname, personaToken = capturedToken, personaGuest = capturedGuest;
    let cloneAttempt=null,mutationAttempt=null,memoryAttempt=null,createAttempt=null;try{cloneAttempt=nativeCloneAttempt(input,init);mutationAttempt=historyMutationAttempt(input,init?.method||(input instanceof Request?input.method:'GET'),String(new Headers(init?.headers??(input instanceof Request?input.headers:undefined)).get('authorization')||'').replace(/^bearer\s+/i,''));}catch{}
    try{const method=init?.method||(input instanceof Request?input.method:'GET'),token=String(new Headers(init?.headers??(input instanceof Request?input.headers:undefined)).get('authorization')||'').replace(/^bearer\s+/i,'');memoryAttempt=memoryObservationAttempt(input,method,token);createAttempt=creationAttempt(input,method,token);}catch{}
    let personaWrite=false;
    if(active&&document.documentElement?.hasAttribute('data-dsq-persona-backups'))try{
      const method=init?.method||(input instanceof Request?input.method:'GET');
      const u=new URL(input instanceof Request?input.url:input,location.href);
      personaWrite=/^(POST|PUT|PATCH|DELETE)$/i.test(method)&&u.origin==='https://prod.nd-api.com'&&/^\/(?:v2\/)?personas(?:\/|$)/.test(u.pathname);
    }catch{}
    const pending = nativeFetch(input, init);
    if (!personaWrite && !historySeq && !favoritesSettings && !favoritePage && !importAttempt && !quotaRead && !personaBot && !cloneAttempt && !mutationAttempt && !memoryAttempt && !createAttempt) return pending;
    return pending.then(
      response => {
        if(personaWrite&&response.ok&&personaToken===capturedToken)window.dispatchEvent(new Event('dsq-persona-mutation'));
        if(createAttempt)void boundedObservedResponse(response,65536).then(data=>creationReceipt(createAttempt,data,response.status)).catch(()=>{});
        if(memoryAttempt)void observeMemoryResponse(memoryAttempt,response).catch(()=>{});
        if(mutationAttempt)void historyMutationReceipt(mutationAttempt,response?.status).catch(()=>{});
        if(cloneAttempt)void nativeCloneReceipt(cloneAttempt,response).catch(()=>{});
        if (personaBot && response?.ok) try {
          const size = Number(response.headers?.get('content-length') || 0);
          if (size <= 2500000) void response.clone().json().then(data => captureNativePersonaRuleMetadata(personaBot, personaRoute, data, personaToken, personaGuest)).catch(()=>{});
        } catch {}
        if (historySeq) try { noteNativeHistoryResponse(historySeq, response?.status, input, "fetch", historyStartedAt); } catch {}
        if(quotaRead){
          if(response?.ok&&quotaBearer){try{const length=Number(response.headers?.get('content-length')||0),at=Date.now();if(length<=524288)void response.clone().json().then(data=>captureQuotaProfile(data,quotaBearer,at)).catch(()=>{});}catch{}}
          else if(response?.status===401&&quotaBearer===quotaBearerIdentity(capturedToken))invalidateQuotaProfile();
        }
        if(favoritePage&&response?.ok)try{void response.clone().json().then(data=>observeFavoritesPage(favoritePage,data,favoritePageToken)).catch(()=>{});}catch{}
        if (favoritesSettings && response?.ok) {
          // Clone asynchronously; never delay or consume the page's Response.
          try { void response.clone().json().then(data=>captureNativeFavoritesSettings(data,favoritePageToken)).catch(() => {}); } catch {}
        }
        if (importAttempt) {
          if (response?.ok) {try {void response.clone().json().then(data=>lorebookImportResponse(importAttempt,response.status,data),()=>lorebookImportResponse(importAttempt,response.status,null));} catch {lorebookImportResponse(importAttempt,response.status,null);}}
          else lorebookImportResponse(importAttempt,response?.status,null);
        }
        return response;
      },
      error => {
        if (importAttempt) lorebookImportResponse(importAttempt,0,null);
        if (historySeq) try { noteNativeHistoryResponse(historySeq, 0, input, "fetch", historyStartedAt); } catch {}
        throw error;
      }
    );
  }

  function observedOpen(method, url, ...rest) {
    this.__dsHistoryMutationToken=null;
    try {
      if (active) rememberRecombeeSignedRequest(url);
      this.__dsCardTokenImportMethod = method;
      this.__dsCardTokenApi = active && urlIsApi(url);
      this.__dsCardTokenUrl = this.__dsCardTokenApi ? String(url || "") : "";
      this.__dsCardTokenHistoryApi = this.__dsCardTokenApi && urlIsNativeHistoryApi(url);
      this.__dsCardTokenFavoritesSettings = active && isNativeFavoritesSettingsRead(url, method);
      this.__dsFavoriteListPage = active && favoriteListUrl(url,method);
      this.__dsCardTokenQuotaProfile=quotaProfileRequest(url,method);
      this.__dsCardTokenQuotaBearer=null;
      this.__dsCardTokenPersonaBot=nativePersonaRuleBot(url,method);
    } catch {
      this.__dsCardTokenApi = false;
      this.__dsCardTokenUrl = "";
      this.__dsCardTokenHistoryApi = false;
      this.__dsCardTokenFavoritesSettings = false;
      this.__dsFavoriteListPage = null;
      this.__dsCardTokenQuotaProfile=false;
      this.__dsCardTokenPersonaBot="";
    }
    return nativeOpen.call(this, method, url, ...rest);
  }

  function observedSetRequestHeader(name, value) {
    try { if (active && this.__dsCardTokenApi) rememberHeader(name, value);
      if(this.__dsCardTokenApi&&String(name).toLowerCase()==='authorization')this.__dsHistoryMutationToken=String(value||'').replace(/^bearer\s+/i,'');
      if(this.__dsCardTokenQuotaProfile&&String(name).toLowerCase()==='authorization')this.__dsCardTokenQuotaBearer=quotaBearerIdentity(String(value||'').replace(/^bearer\s+/i,''));
    } catch {}
    return nativeSetRequestHeader.call(this, name, value);
  }

  function observedSend(...args) {
    try {
      const personaBot = this.__dsCardTokenPersonaBot;
      const creation=creationAttempt(this.__dsCardTokenUrl,this.__dsCardTokenImportMethod,this.__dsHistoryMutationToken);if(creation)this.addEventListener('loadend',()=>{if(this.status<200||this.status>=300)return;try{if(this.responseType==='json'){void creationReceipt(creation,this.response,this.status).catch(()=>{});return;}const raw=this.responseText;if(raw.length<=65536)void creationReceipt(creation,JSON.parse(raw),this.status).catch(()=>{});}catch{}},{once:true});
      const memory=memoryObservationAttempt(this.__dsCardTokenUrl,this.__dsCardTokenImportMethod,this.__dsHistoryMutationToken);
      if(memory)this.addEventListener('loadend',()=>{if(this.status<200||this.status>=300)return;try{const raw=this.responseType==='json'?null:this.responseText;if(raw===null){if(Number(this.getResponseHeader('content-length')||0)<=1048576)void memoryObservationReceipt(memory,this.response).catch(()=>{});return;}if(raw.length<=1048576)void memoryObservationReceipt(memory,JSON.parse(raw)).catch(()=>{});}catch{}},{once:true});
      const mutation=historyMutationAttempt(this.__dsCardTokenUrl,this.__dsCardTokenImportMethod,this.__dsHistoryMutationToken);this.__dsHistoryMutationToken=null;if(mutation)this.addEventListener('loadend',()=>{void historyMutationReceipt(mutation,this.status).catch(()=>{});},{once:true});
      if (active && personaBot && typeof this.addEventListener === 'function') {
        const route = location.pathname, token = capturedToken, guest = capturedGuest;
        this.addEventListener('loadend', () => {
          if (this.status < 200 || this.status >= 300) return;
          try {
            const raw = this.responseType === 'json' ? null : this.responseText;
            if (raw && raw.length > 2500000) return;
            captureNativePersonaRuleMetadata(personaBot,route,this.responseType === 'json' ? this.response : JSON.parse(raw),token,guest);
          } catch {}
        }, {once:true});
      }
      const importAttempt = lorebookImportAttempt(this.__dsCardTokenUrl, this.__dsCardTokenImportMethod);
      if (importAttempt) this.addEventListener('loadend',()=>{
        let data=null;try {data=this.responseType==='json'?this.response:JSON.parse(this.responseText);}catch{}
        lorebookImportResponse(importAttempt,this.status,data);
      },{once:true});
      if(active&&this.__dsCardTokenQuotaProfile&&typeof this.addEventListener==='function'){
        const bearer=this.__dsCardTokenQuotaBearer;
        this.__dsCardTokenQuotaBearer=null;
        this.addEventListener('loadend',()=>{
          if(this.status===401&&bearer===quotaBearerIdentity(capturedToken)){invalidateQuotaProfile();return;}
          if(this.status<200||this.status>=300||!bearer)return;
          try{const at=Date.now();const raw=this.responseType==='json'?null:this.responseText;if(raw&&raw.length>524288)return;void captureQuotaProfile(this.responseType==='json'?this.response:JSON.parse(raw),bearer,at);}catch{}
        },{once:true});
      }
      if(active&&this.__dsFavoriteListPage){const url=this.__dsFavoriteListPage,token=capturedToken;this.addEventListener('loadend',()=>{if(this.status>=200&&this.status<300)try{observeFavoritesPage(url,this.responseType==='json'?this.response:JSON.parse(this.responseText),token);}catch{}},{once:true});}
      if (active && this.__dsCardTokenFavoritesSettings && typeof this.addEventListener === 'function') {
        const token=capturedToken;
        this.addEventListener('loadend', () => {
          if (this.status < 200 || this.status >= 300) return;
          try {
            const data = this.responseType === 'json' ? this.response : JSON.parse(this.responseText);
            captureNativeFavoritesSettings(data,token);
          } catch {}
        }, { once: true });
      }
      if (active && this.__dsCardTokenHistoryApi) {
        const historyStartedAt = Date.now();
        const historySeq = noteNativeHistoryRequest(this.__dsCardTokenUrl, "xhr");
        const historyUrl = this.__dsCardTokenUrl;
        if (historySeq && typeof this.addEventListener === "function") {
          this.addEventListener("loadend", () => {
            try { noteNativeHistoryResponse(historySeq, this.status, historyUrl, "xhr", historyStartedAt); } catch {}
          }, { once: true });
        }
      }
    } catch {}
    return nativeSend.apply(this, args);
  }

  function installHooks() {
    if (hooksInstalled || !active) return;
    if (nativeFetch && window.fetch === nativeFetchRaw) window.fetch = observedFetch;
    if (XHR?.prototype && nativeOpen && nativeSetRequestHeader && nativeSend) {
      if (XHR.prototype.open === nativeOpen) XHR.prototype.open = observedOpen;
      if (XHR.prototype.setRequestHeader === nativeSetRequestHeader) XHR.prototype.setRequestHeader = observedSetRequestHeader;
      if (XHR.prototype.send === nativeSend) XHR.prototype.send = observedSend;
    }
    hooksInstalled = true;
  }

  function uninstallHooks() {
    if (!hooksInstalled) return;
    if (window.fetch === observedFetch && nativeFetchRaw) window.fetch = nativeFetchRaw;
    if (XHR?.prototype) {
      if (XHR.prototype.open === observedOpen && nativeOpen) XHR.prototype.open = nativeOpen;
      if (XHR.prototype.setRequestHeader === observedSetRequestHeader && nativeSetRequestHeader) XHR.prototype.setRequestHeader = nativeSetRequestHeader;
      if (XHR.prototype.send === observedSend && nativeSend) XHR.prototype.send = nativeSend;
    }
    hooksInstalled = false;
  }

  function setActive(next) {
    active = !!next;
    if (active) installHooks();
    else {if(favoriteRunPermit){revokeFavoriteRun();favoritesWriteStop=true;}nativePersonaRuleMetadata=null;invalidateQuotaProfile();uninstallHooks();}
    try { setRootAttribute("data-ds-card-token-main-active", active ? "1" : "0"); } catch {}
  }

  window.addEventListener(CONTROL_EVENT, event => { const d=bridgeDetail(event); if(typeof d.enabled==="boolean")setActive(d.enabled); });
  installHooks();

  function send(detail) {
    try { window.dispatchEvent(new CustomEvent(RESPONSE_EVENT, { detail: readResponseDetail(detail) })); } catch {}
  }

  window.addEventListener(REQUEST_EVENT, async event => {
    const detail = bridgeDetail(event);
    if (!active) return;
    const requestId = clean(detail.requestId);
    const botId = clean(detail.botId).toLowerCase();
    if (!requestId || !/^[0-9a-f]{8}-[0-9a-f-]{20,}$/i.test(botId)) return;

    let token = clean(detail.authToken);
    let guest = clean(detail.guestUserId);
    let authSource = clean(detail.authSource) || "none";
    if (isJwt(capturedToken)) {
      token = capturedToken;
      authSource = "captured-main-world";
    }
    if (!isGuest(guest) && isGuest(capturedGuest)) guest = capturedGuest;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
    const started = Date.now();
    try {
      const headers = { Accept: "application/json", "x-app-id": "spicychat" };
      if (isJwt(token) && token.length < MAX_TOKEN) headers.Authorization = `Bearer ${token}`;
      if (isGuest(guest)) headers["x-guest-userid"] = guest;

      const response = await nativeFetch(`${API_BASE}${encodeURIComponent(botId)}`, {
        method: "GET",
        credentials: "include",
        cache: "no-store",
        headers,
        signal: controller.signal
      });
      const text = await response.text().catch(() => "");
      const elapsedMs = Date.now() - started;
      if (!response.ok) {
        if (response.status === 401 && authSource === "captured-main-world") {
          capturedToken = "";
          capturedAt = 0;
          exposeCapturedAuthState();
        }
        send({ requestId, ok: false, status: "http", httpStatus: response.status, elapsedMs, authSource, authProvided: !!headers.Authorization });
        return;
      }
      let data = null;
      try { data = JSON.parse(text); } catch {}
      if (!data || typeof data !== "object") {
        send({ requestId, ok: false, status: "parse-failure", httpStatus: response.status, elapsedMs, authSource, authProvided: !!headers.Authorization });
        return;
      }
      send({ requestId, ok: true, status: "success", httpStatus: response.status, elapsedMs, authSource, authProvided: !!headers.Authorization, data });
    } catch (error) {
      const elapsedMs = Date.now() - started;
      send({
        requestId,
        ok: false,
        status: error?.name === "AbortError" ? "timeout" : "network-failure",
        elapsedMs,
        authSource,
        authProvided: isJwt(token),
        error: clean(error?.message || error)
      });
    } finally {
      clearTimeout(timer);
    }
  });


  function resolveAuth(detail = {}) {
    let token = clean(detail.authToken);
    let guest = clean(detail.guestUserId);
    let authSource = clean(detail.authSource) || "none";
    if (isJwt(capturedToken)) {
      token = capturedToken;
      authSource = "captured-main-world";
    }
    if (!isGuest(guest) && isGuest(capturedGuest)) guest = capturedGuest;
    return { token, guest, authSource };
  }

  // Called only after a deliberate owned-bot backup/selection action.
  // This route is also SpicyChat's native My Creations listing source, including
  // review-only bots that do not expose chat links in the rendered cards.
  window.addEventListener(OWNED_LIST_REQUEST_EVENT, async event => {
    const d = event?.detail || {};
    if (!active) return;
    const requestId = clean(d.requestId);
    const lastKey = clean(d.lastKey);
    if (!requestId || requestId.length > 150 || lastKey.length > 700) return;
    const reply = detail => {
      try { window.dispatchEvent(new CustomEvent(OWNED_LIST_RESPONSE_EVENT, { detail: { requestId, ...detail } })); } catch {}
    };
    const token = isJwt(capturedToken) ? capturedToken : "";
    if (!token) return reply({ ok: false, status: "auth-unavailable" });
    const limit = Math.max(1, Math.min(50, Math.round(Number(d.limit) || 50)));
    const params = new URLSearchParams({ switch: "T1", type: "STANDARD", limit: String(limit) });
    if (lastKey) { params.set("lastKey", lastKey); params.set("sort", "latest"); }
    const headers = {
      Accept: "application/json, text/plain, */*",
      "x-app-id": "spicychat",
      "x-platform": "WEB",
      "x-platform-os": "DESKTOP",
      Authorization: `Bearer ${token}`
    };
    const appVersion = clean(capturedAppVersion || document.querySelector('meta[name="app-version"]')?.content || "");
    if (appVersion) headers["x-app-version"] = appVersion;
    if (capturedCountry) headers["x-country"] = capturedCountry;
    if (isGuest(capturedGuest)) headers["x-guest-userid"] = capturedGuest;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 13500);
    try {
      if (!nativeFetch) throw new Error("fetch-unavailable");
      const response = await nativeFetch(`https://prod.nd-api.com/v2/users/characters?${params}`, {
        method: "GET", credentials: "include", cache: "no-store", headers, signal: controller.signal
      });
      if (response.status === 401) {
        capturedToken = ""; capturedAt = 0; exposeCapturedAuthState();
      }
      if (!response.ok) return reply({ ok: false, status: "http", httpStatus: response.status });
      const data = await response.json();
      reply({ ok: true, data });
    } catch (error) {
      reply({ ok: false, status: error?.name === "AbortError" ? "timeout" : "network-error" });
    } finally { clearTimeout(timer); }
  });

  // Managed health: one bounded, read-only profile observation, on demand.
  // This is not an authorization proof and never returns a token, account name or ID.
  let managedHealthLastAt=0, managedHealthBusy=false;
  window.addEventListener('ds-qol-managed-health-read-v1', async event => {
    const {requestId,expectedHash}=bridgeDetail(event);
    if(!/^[a-f0-9-]{36}$/i.test(requestId||'')||!/^[a-f0-9]{64}$/.test(expectedHash||''))return;
    const send=status=>window.dispatchEvent(new CustomEvent('ds-qol-managed-health-result-v1',{detail:typeof event.detail==='string'?JSON.stringify({requestId,status}):{requestId,status}}));
    if(!active||!nativeFetch||managedHealthBusy||Date.now()-managedHealthLastAt<60000){send('session-verification-unavailable');return;}
    if(!isJwt(capturedToken)){send('session-verification-unavailable');return;}
    const token=capturedToken;
    managedHealthBusy=true;managedHealthLastAt=Date.now();
    const ctl=new AbortController(), timer=setTimeout(()=>ctl.abort(),3500);
    try{
      const headers={Accept:'application/json',Authorization:'Bearer '+token,'x-app-id':'spicychat','x-platform':'WEB','x-platform-os':'DESKTOP'};
      const version=clean(capturedAppVersion||document.querySelector('meta[name="app-version"]')?.content||'');
      if(version&&version.length<80)headers['x-app-version']=version;
      if(capturedCountry)headers['x-country']=capturedCountry;
      if(isGuest(capturedGuest))headers['x-guest-userid']=capturedGuest;
      noteOwnedAccountRead('health');
      const response=await nativeFetch('https://prod.nd-api.com/v2/users',{method:'GET',credentials:'include',cache:'no-store',redirect:'error',headers,signal:ctl.signal});
      if(token!==capturedToken){send('session-verification-unavailable');return;}
      if(response.status===401){send('authentication-required');return;}
      if(response.status>=500){send('native-website-unavailable');return;}
      if(!response.ok){send('session-verification-unavailable');return;}
      const reader=response.body?.getReader();if(!reader){send('session-verification-unavailable');return;}
      let size=0,parts=[];try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>262144){void reader.cancel().catch(()=>{});send('session-verification-unavailable');return;}parts.push(value);}}finally{reader.releaseLock();}
      const bytes=new Uint8Array(size);let offset=0;for(const part of parts){bytes.set(part,offset);offset+=part.length;}
      const data=JSON.parse(new TextDecoder().decode(bytes));
      const user=data?.user||data?.data?.user||data?.data||data;
      const handle=typeof user?.username==='string'?user.username.trim().replace(/^@/,'').toLowerCase():'';
      if(typeof user?.id!=='string'||!user.id||!/^[a-z0-9_.-]{1,64}$/.test(handle)){send('session-verification-unavailable');return;}
      const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode('dsq-sct-expected-account-v1:'+handle))),x=>x.toString(16).padStart(2,'0')).join('');
      send(token!==capturedToken?'session-verification-unavailable':digest===expectedHash?'authenticated-operational':'unexpected-account');
    }catch(e){send(e?.name==='AbortError'?'session-verification-unavailable':e instanceof SyntaxError?'session-verification-unavailable':'native-website-unavailable');}
    finally{clearTimeout(timer);managedHealthBusy=false;}
  });

  // Read-only, allowlisted native-auth bridge. It does not expose the Bearer
  // token or support writes; the isolated-world bridge still verifies ownership.
  window.addEventListener(PRIVATE_READ_REQUEST, async event => {
    const detail = event?.detail || {};
    if (!active || !nativeFetch) return;
    const requestId = clean(detail.requestId);
    const path = clean(detail.path);
    const allowed = path === '/v2/users' || path === '/lorebooks' ||
      /^\/lorebooks\/[0-9a-f]{8}-[0-9a-f-]{27}\?sortBy=priority&lastSortPriority=0$/i.test(path) ||
      /^\/v2\/characters\/[0-9a-f]{8}-[0-9a-f-]{27}\?include=rulebook$/i.test(path);
    if (!/^[a-z0-9-]{12,90}$/i.test(requestId) || !allowed) return;
    const sendRead = result => {
      try { window.dispatchEvent(new CustomEvent(PRIVATE_READ_RESPONSE, {
        detail: {requestId, ...result}
      })); } catch {}
    };
    if (!isJwt(capturedToken)) {
      sendRead({ok:false,status:'auth-not-ready'});
      return;
    }
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 14000);
    try {
      const headers = {
        Accept:'application/json, text/plain, */*',
        Authorization:'Bearer '+capturedToken,
        'x-app-id':'spicychat', 'x-platform':'WEB', 'x-platform-os':'DESKTOP'
      };
      const version = clean(capturedAppVersion || document.querySelector('meta[name="app-version"]')?.content || '');
      if (version && version.length < 80) headers['x-app-version'] = version;
      if (capturedCountry) headers['x-country'] = capturedCountry;
      if (isGuest(capturedGuest)) headers['x-guest-userid'] = capturedGuest;
      if(path==='/v2/users')noteOwnedAccountRead('privateRead');
      const response = await nativeFetch('https://prod.nd-api.com'+path, {
        method:'GET', credentials:'include', cache:'no-store', headers, signal:ctl.signal
      });
      if (response.status === 401) {
        capturedToken = ''; capturedAt = 0; exposeCapturedAuthState();
      }
      if (!response.ok) {sendRead({ok:false,status:'http',httpStatus:response.status});return;}
      const data = await response.json().catch(() => null);
      if (!data || typeof data !== 'object') {sendRead({ok:false,status:'invalid-response'});return;}
      sendRead({ok:true,status:'success',data});
    } catch (error) {
      sendRead({ok:false,status:error?.name==='AbortError'?'timeout':'network-failure'});
    } finally {clearTimeout(timer);}
  });

  // The MAIN-world interceptor sees SpicyChat's Authorization header during
  // normal page load. The isolated world cannot read this closed-over token or
  // the site's transient auth state, so browser-storage lookup alone fails.
  // Gate this narrow handoff to the explicit, time-limited setup tab. No export
  // happens during normal browsing, and the bearer is never persisted/logged.
  const privateArchiveAuthServed = new Set();
  window.addEventListener(PRIVATE_ARCHIVE_AUTH_REQUEST, event => {
    const detail = event?.detail || {};
    const requestId = clean(detail.requestId);
    const requestToken = clean(detail.setupToken);
    const path = clean(detail.path);
    let scopeOk = false;
    if (location.pathname === '/lorebook/create') {
      scopeOk = requestToken === (new URLSearchParams(location.search).get('dsQolArchiveSetup') ||
        new URLSearchParams(location.search).get('dsQolLorebookClone')) &&
        ['/save-image', '/lorebooks'].includes(path);
    } else {
      // The new-copy creation has already been approved. Restrict subsequent
      // entry requests to its exact newly-created private Lorebook route.
      const m=/^\/lorebook\/edit\/([0-9a-f-]{36})\/entries$/i.exec(location.pathname);
      try {
        const rec=JSON.parse(sessionStorage.getItem('dsQolPendingPrivateLorebookCloneV1')||'null');
        scopeOk=!!m && rec?.targetId?.toLowerCase()===m[1].toLowerCase() &&
          rec.token===requestToken && !!rec.submittedAt && Date.now()-Number(rec.submittedAt)<7*24*60*60*1000 &&
          path===`/lorebooks/${m[1]}/entries`;
      } catch {}
    }
    if (!active || !scopeOk ||
        !/^[a-z0-9-]{12,90}$/i.test(requestId) ||
        !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(requestToken) ||
        privateArchiveAuthServed.has(requestId) ||
        privateArchiveAuthServed.size >= (location.pathname === '/lorebook/create' ? 4 : 64) || !isJwt(capturedToken)) return;
    privateArchiveAuthServed.add(requestId);
    try {window.dispatchEvent(new CustomEvent(PRIVATE_ARCHIVE_AUTH_RESPONSE, {
      detail: {requestId, token:capturedToken, capturedAt}
    }));} catch {}
  });

  // One-time, narrowly gated entry authorization for a signed-in CHAT tab.
  // The authorized background handler independently rechecks ownership,
  // attachment and destination; this event cannot write anything by itself.
  const privateEntryAuthorizations = new Map();
  window.addEventListener(PRIVATE_ENTRY_AUTH_REQUEST,event=>{
    const detail=event?.detail||{};
    const requestId=clean(detail.requestId);
    const botId=clean(detail.botId).toLowerCase();
    const conversationId=clean(detail.conversationId).toLowerCase();
    const match=/^\/chat\/([0-9a-f-]{36})\/([0-9a-f-]{36})\/?$/i.exec(location.pathname);
    for(const [id,at] of privateEntryAuthorizations)if(Date.now()-at>60000)privateEntryAuthorizations.delete(id);
    if(!active||!match||match[1].toLowerCase()!==botId||match[2].toLowerCase()!==conversationId||
      !/^[a-z0-9-]{12,90}$/i.test(requestId)||!isJwt(capturedToken)||
      privateEntryAuthorizations.has(requestId)||privateEntryAuthorizations.size>=6)return;
    privateEntryAuthorizations.set(requestId,Date.now());
    try{window.dispatchEvent(new CustomEvent(PRIVATE_ENTRY_AUTH_RESPONSE,{detail:{
      requestId,botId,conversationId,token:capturedToken
    }}));}catch{}
  });

  // Read-only Memory probe: reuse SpicyChat's already captured session instead
  // of guessing which browser storage location holds the current token.
  // No Memory text is accessed here; the existing background probe performs
  // the GET and returns only aggregate counts.
  const memoryAuthRequests = new Map();
  window.addEventListener(NATIVE_MEMORY_AUTH_REQUEST, event => {
    const detail = event?.detail || {};
    const requestId = clean(detail.requestId);
    const conversationId = clean(detail.conversationId).toLowerCase();
    const route = /^\/chat\/([0-9a-f-]{36})\/([0-9a-f-]{36})\/?$/i.exec(location.pathname);
    const now = Date.now();
    for (const [id, at] of memoryAuthRequests) if (now - at > 60000) memoryAuthRequests.delete(id);
    if (!active || !route || route[2].toLowerCase() !== conversationId ||
        !/^[a-z0-9-]{16,90}$/i.test(requestId) || !isJwt(capturedToken) ||
        memoryAuthRequests.has(requestId) || memoryAuthRequests.size >= 6) return;
    memoryAuthRequests.set(requestId, now);
    try { window.dispatchEvent(new CustomEvent(NATIVE_MEMORY_AUTH_RESPONSE, {detail: {
      requestId, conversationId, token: capturedToken
    }})); } catch {}
  });

  // On the dedicated /chats research helper only, fetch a specified
  // conversation's native Memories using the same captured session as the
  // existing conversation-list/history bridges. Nothing runs on ordinary chats.
  // No bearer token is sent back to the isolated-world script or saved.
  const researchMemoryRequests = new Map();
  let researchMemoryBusy = false, lastResearchMemoryAt = 0, researchMemoryRun = "";
  function sendResearchMemory(detail) {
    try { window.dispatchEvent(new CustomEvent(RESEARCH_MEMORY_RESPONSE, { detail: readResponseDetail(detail) })); } catch {}
  }
  window.addEventListener(RESEARCH_MEMORY_REQUEST, async event => {
    const detail = bridgeDetail(event);
    const requestId = clean(detail.requestId);
    const conversationId = clean(detail.conversationId).toLowerCase();
    const runId = clean(detail.runId);
    const lastId = clean(detail.lastId).trim().toLowerCase();
    const memoryUuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
    if (lastId && (!lastId.startsWith(conversationId + '.') ||
        !memoryUuid.test(lastId.slice(conversationId.length + 1)))) return;
    const scope=detail.scope || 'research';
    const path=location.pathname;
    const routeAllowed=()=>{
      if(scope==='chat-export'){const parts=location.pathname.split('/').filter(Boolean);return location.pathname===path && parts.at(-3)==='chat' && memoryUuid.test(parts.at(-2)||'') && parts.at(-1)?.toLowerCase()===conversationId;}
      return scope==='research' && location.pathname==='/chats' && new URLSearchParams(location.search).get('ds-research-export')==='1';
    };
    if (!active || !nativeFetch || !routeAllowed() ||
        !/^[a-z0-9-]{12,90}$/i.test(requestId) ||
        !/^[a-zA-Z0-9_-]{12,90}$/.test(runId) ||
        !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(conversationId)) return;
    if (researchMemoryRun !== runId) {
      researchMemoryRun = runId;researchMemoryRequests.clear();
    }
    if (researchMemoryBusy) return sendResearchMemory({requestId,conversationId,ok:false,status:'already-reading'});
    // Each cursor is its own page. Keep three attempts per PAGE, rather than
    // wrongly treating a conversation with >100 Memories as too many retries.
    const retryKey = `${conversationId}|${lastId}`;
    if ((researchMemoryRequests.get(retryKey)||0) >= 3)
      return sendResearchMemory({requestId,conversationId,ok:false,status:'memory-retry-limit'});
    // Keep the one-request-at-a-time guard and minimum pacing interval.
    if (Date.now() - lastResearchMemoryAt < 300)
      return sendResearchMemory({requestId,conversationId,ok:false,status:'rate-paced'});
    researchMemoryBusy = true;researchMemoryRequests.set(retryKey, (researchMemoryRequests.get(retryKey)||0) + 1);
    lastResearchMemoryAt = Date.now();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 20000);
    try {
      // The native app's captured Authorization is in MAIN world, not always in
      // localStorage/IndexedDB. The older research handler only checked storage
      // and returned auth-unavailable without making an HTTP request.
      const token = isJwt(capturedToken) ? capturedToken : '';
      if (!token) return sendResearchMemory({requestId,conversationId,ok:false,status:'auth-unavailable'});
      const headers = {
        Accept:'application/json','x-app-id':'spicychat',
        'x-platform':'WEB','x-platform-os':'DESKTOP',Authorization:`Bearer ${token}`
      };
      const appVersion = clean(capturedAppVersion || document.querySelector('meta[name="app-version"]')?.content || '');
      if (appVersion) headers['x-app-version'] = appVersion;
      if (capturedCountry) headers['x-country'] = capturedCountry;
      if (isGuest(capturedGuest)) headers['x-guest-userid'] = capturedGuest;
      const memoryParams = new URLSearchParams({include_import_status:'true'});
      if (lastId) memoryParams.set('last_id',lastId);
      const response = await nativeFetch(`https://prod.nd-api.com/conversations/${conversationId}/memories?${memoryParams}`, {
        method:'GET',headers,credentials:'include',cache:'no-store',signal:controller.signal
      });
      if (response.status === 401) {capturedToken='';capturedAt=0;exposeCapturedAuthState();}
      if (!response.ok) return sendResearchMemory({requestId,conversationId,ok:false,
        status:response.status === 401 ? 'auth-rejected' : response.status === 403 ? 'access-denied' :
          response.status === 429 ? 'rate-limited' : 'http-failed',httpStatus:response.status,
        retryAfterMs:responseRetryAfterMs(response)});
      if (Number(response.headers?.get?.('Content-Length')||0)>16*1024*1024)
        return sendResearchMemory({requestId,conversationId,ok:false,status:'memory-response-too-large'});
      const rawText = await response.text();
      if (rawText.length>16*1024*1024)
        return sendResearchMemory({requestId,conversationId,ok:false,status:'memory-response-too-large'});
      let payload;
      try { payload=JSON.parse(rawText); }
      catch { return sendResearchMemory({requestId,conversationId,ok:false,status:'invalid-json'}); }
      const items = Array.isArray(payload) ? payload : Array.isArray(payload?.memories) ? payload.memories :
        Array.isArray(payload?.data?.memories) ? payload.data.memories :
        Array.isArray(payload?.data) ? payload.data : null;
      if (!items || items.length>5000)
        return sendResearchMemory({requestId,conversationId,ok:false,status:'unexpected-memory-format'});
      if (!routeAllowed()) return sendResearchMemory({requestId,conversationId,ok:false,status:'export-route-changed'});
      sendResearchMemory({requestId,conversationId,ok:true,status:items.length?'ok':'empty',
        httpStatus:response.status,memories:items});
    } catch (error) {
      sendResearchMemory({requestId,conversationId,ok:false,
        status:error?.name==='AbortError'?'timeout':'network-error'});
    } finally {clearTimeout(timer);researchMemoryBusy=false;}
  });

  // Explicit Archive-setup-only writes using the captured signed-in session.
  // Never expose the token; never retry a POST after an ambiguous result.
  let privateArchiveWriteBusy = false;
  window.addEventListener(PRIVATE_ARCHIVE_WRITE_REQUEST, async event => {
    const detail = event?.detail || {};
    const requestId = clean(detail.requestId);
    const path = clean(detail.path);
    const payload = detail.payload;
    const params = new URLSearchParams(location.search || '');
    const setupToken = params.get('dsQolArchiveSetup') || '';
    const allowedRoute = location.pathname === '/lorebook/create' &&
      /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(setupToken);
    const send = result => {
      try { window.dispatchEvent(new CustomEvent(PRIVATE_ARCHIVE_WRITE_RESPONSE, {
        detail: {requestId, ...result}
      })); } catch {}
    };
    if (!allowedRoute || !/^[a-z0-9-]{12,90}$/i.test(requestId) ||
        !active || !nativeFetch || privateArchiveWriteBusy) return;
    let valid = false;
    if (path === '/save-image') {
      valid = payload && Object.keys(payload).length === 2 &&
        payload.image_type === 'image/png' &&
        payload.hash === '1cb2bc293cab0f4bc7bf203e3829aee7';
    } else if (path === '/lorebooks') {
      valid = payload && Object.keys(payload).length === 5 &&
        payload.name === 'SpicyChat QoL Archive' &&
        typeof payload.description === 'string' && payload.description.length <= 100 &&
        payload.visibility === 'private' && Array.isArray(payload.tags) &&
        payload.tags.length === 0 && typeof payload.avatar_url === 'string' &&
        /^avatars\/[A-Za-z0-9._/-]{1,250}\.(?:png|jpg|jpeg|webp)$/i.test(payload.avatar_url) &&
        !payload.avatar_url.includes('..');
    }
    if (!valid) { send({ok:false,status:'blocked'}); return; }
    if (!isJwt(capturedToken)) { send({ok:false,status:'auth-not-ready'}); return; }
    // SpicyChat's verified native /save-image flow uses XMLHttpRequest.
    // Use the same browser transport instead of a fetch POST, which can fail
    // before receiving an HTTP status in certain site/browser configurations.
    // Exactly ONE request is sent. There is no automatic retry for writes.
    privateArchiveWriteBusy = true;
    try {
      if (!XHR || !nativeOpen || !nativeSetRequestHeader || !nativeSend) {
        send({ok:false,status:'xhr-unavailable'});
        return;
      }
      const headers = {
        Accept:'application/json, text/plain, */*',
        'Content-Type':'application/json',
        authorization:'Bearer '+capturedToken,
        'x-app-id':'spicychat', 'x-platform':'WEB', 'x-platform-os':'DESKTOP'
      };
      const version = clean(capturedAppVersion || document.querySelector('meta[name="app-version"]')?.content || '');
      if (version && version.length < 80) headers['x-app-version'] = version;
      if (capturedCountry) headers['x-country'] = capturedCountry;
      if (isGuest(capturedGuest)) headers['x-guest-userid'] = capturedGuest;
      await new Promise(resolve => {
        let finished = false;
        const xhr = new XHR();
        const finish = result => {
          if (finished) return;
          finished = true;
          send(result);
          resolve();
        };
        xhr.timeout = 16000;
        xhr.withCredentials = true;
        xhr.onload = () => {
          const code = Number(xhr.status) || 0;
          if (code === 401) {
            capturedToken = ''; capturedAt = 0; exposeCapturedAuthState();
          }
          if (code < 200 || code >= 300) {
            finish({ok:false,status:'http',httpStatus:code});
            return;
          }
          try {
            const data = JSON.parse(xhr.responseText);
            if (!data || typeof data !== 'object') throw Error('invalid');
            finish({ok:true,status:'success',httpStatus:code,data});
          } catch {
            finish({ok:false,status:'invalid-response',httpStatus:code});
          }
        };
        xhr.onerror = () => finish({ok:false,status:'xhr-network-error',httpStatus:Number(xhr.status)||0});
        xhr.ontimeout = () => finish({ok:false,status:'xhr-timeout',httpStatus:Number(xhr.status)||0});
        xhr.onabort = () => finish({ok:false,status:'xhr-aborted',httpStatus:Number(xhr.status)||0});
        try {
          xhr.open('POST','https://prod.nd-api.com'+path,true);
          for (const [name,value] of Object.entries(headers)) xhr.setRequestHeader(name,value);
          xhr.send(JSON.stringify(payload));
        } catch(error) {
          // Do not log request headers or payload. Only the exception type.
          finish({ok:false,status:'xhr-dispatch-error',errorType:clean(error?.name).slice(0,32)});
        }
      });
    } finally {privateArchiveWriteBusy=false;}
  });

  function lorebookSend(detail) {
    try { window.dispatchEvent(new CustomEvent(LOREBOOK_RESPONSE_EVENT, { detail: readResponseDetail(detail) })); } catch {}
  }

  window.addEventListener(LOREBOOK_REQUEST_EVENT, async event => {
    const detail = bridgeDetail(event);
    if (!active) return;
    const requestId = clean(detail.requestId);
    const lorebookId = clean(detail.lorebookId).toLowerCase();
    const lastSortPriority = Number.isFinite(Number(detail.lastSortPriority)) ? Number(detail.lastSortPriority) : 0;
    const lastEntryId = clean(detail.lastEntryId || "");
    if (lastEntryId && !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(lastEntryId)) return;
    const cursorQuery = lastEntryId ? `&lastEntryId=${encodeURIComponent(lastEntryId)}` : "";
    if (!requestId || !/^[0-9a-f]{8}-[0-9a-f-]{20,}$/i.test(lorebookId)) return;

    const initial = resolveAuth(detail);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), Math.max(TIMEOUT_MS, 15000));
    const started = Date.now();

    const runRequest = async ({ token, guest, authSource }) => {
      const headers = {
        Accept: "application/json, text/plain, */*",
        "x-app-id": "spicychat",
        "x-platform": "WEB",
        "x-platform-os": "DESKTOP"
      };
      const appVersion = clean(capturedAppVersion || document.querySelector('meta[name="app-version"]')?.content || "");
      if (appVersion) headers["x-app-version"] = appVersion;
      if (capturedCountry) headers["x-country"] = capturedCountry;
      if (isJwt(token) && token.length < MAX_TOKEN) headers.Authorization = `Bearer ${token}`;
      if (isGuest(guest)) headers["x-guest-userid"] = guest;

      const url = `${LOREBOOK_API_BASE}${encodeURIComponent(lorebookId)}?sortBy=priority&lastSortPriority=${encodeURIComponent(lastSortPriority)}${cursorQuery}&view=live`;
      const response = await nativeFetch(url, {
        method: "GET",
        credentials: "include",
        cache: "no-store",
        headers,
        signal: controller.signal
      });
      const text = await response.text().catch(() => "");
      return { response, text, headers, authSource, token, guest };
    };

    try {
      let attempt = await runRequest(initial);
      let authRefreshes = 0;

      if (attempt.response.status === 401 && attempt.authSource === "captured-main-world") {
        capturedToken = "";
        capturedAt = 0;
        exposeCapturedAuthState();

        const fallbackToken = clean(detail.authToken);
        const fallbackGuest = isGuest(clean(detail.guestUserId)) ? clean(detail.guestUserId) : attempt.guest;
        const fallbackSource = clean(detail.authSource) || "refreshed-isolated-world";
        if (isJwt(fallbackToken) && fallbackToken !== attempt.token) {
          authRefreshes += 1;
          attempt = await runRequest({ token: fallbackToken, guest: fallbackGuest, authSource: fallbackSource });
        }
      }

      const { response, text, headers, authSource } = attempt;
      const elapsedMs = Date.now() - started;
      if (!response.ok) {
        lorebookSend({
          requestId, ok: false, status: "http", httpStatus: response.status,
          elapsedMs, authSource, authProvided: !!headers.Authorization, authRefreshes
        });
        return;
      }

      let data = null;
      try { data = JSON.parse(text); } catch {}
      if (!data || typeof data !== "object") {
        lorebookSend({
          requestId, ok: false, status: "parse-failure", httpStatus: response.status,
          elapsedMs, authSource, authProvided: !!headers.Authorization, authRefreshes
        });
        return;
      }

      lorebookSend({
        requestId, ok: true, status: "success", httpStatus: response.status,
        elapsedMs, authSource, authProvided: !!headers.Authorization, authRefreshes, data
      });
    } catch (error) {
      lorebookSend({
        requestId,
        ok: false,
        status: error?.name === "AbortError" ? "timeout" : "network-failure",
        elapsedMs: Date.now() - started,
        authSource: initial.authSource,
        authProvided: isJwt(initial.token),
        authRefreshes: 0,
        error: clean(error?.message || error)
      });
    } finally {
      clearTimeout(timer);
    }
  });

  function historySend(detail) {
    try { window.dispatchEvent(new CustomEvent(HISTORY_RESPONSE_EVENT, { detail: readResponseDetail(detail) })); } catch {}
  }

  window.addEventListener(HISTORY_REQUEST_EVENT, async event => {
    const detail = bridgeDetail(event);
    if (!active) return;

    const requestId = clean(detail.requestId);
    const characterId = clean(detail.characterId).toLowerCase();
    const conversationId = clean(detail.conversationId).toLowerCase();
    const lastId = clean(detail.lastId).toLowerCase();
    const requestedLimit = Math.floor(Number(detail.limit || 50));
    const limit = Math.max(1, Math.min(200, Number.isFinite(requestedLimit) ? requestedLimit : 50));

    if (!requestId || !/^[0-9a-f]{8}-[0-9a-f-]{20,}$/i.test(characterId)) return;
    if (conversationId && !/^[0-9a-f]{8}-[0-9a-f-]{20,}$/i.test(conversationId)) return;
    if (lastId && !/^[0-9a-f]{8}-[0-9a-f-]{20,}$/i.test(lastId)) return;
    try { window.dispatchEvent(new CustomEvent('ds-qol-chat-history-ack-v1', {detail:readResponseDetail({requestId})})); } catch {}

    const resolved = resolveAuth(detail);
    const initialIdentity=quotaBearerIdentity(resolved.token);
    const startingCaptured=capturedToken;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 40000);
    const started = Date.now();

    const path = conversationId
      ? `${MESSAGE_API_BASE}${encodeURIComponent(characterId)}/messages/${encodeURIComponent(conversationId)}`
      : `${MESSAGE_API_BASE}${encodeURIComponent(characterId)}/messages`;
    const params = new URLSearchParams();
    params.set("limit", String(limit));
    if (lastId) params.set("last_id", lastId);
    const url = `${path}?${params.toString()}&`;

    const runRequest = async ({ token, guest, authSource }) => {
      const headers = {
        Accept: "application/json",
        "x-app-id": "spicychat",
        "x-platform": "WEB",
        "x-platform-os": "DESKTOP"
      };
      const appVersion = clean(document.querySelector('meta[name="app-version"]')?.content || "");
      if (appVersion) headers["x-app-version"] = appVersion;
      if (isJwt(token) && token.length < MAX_TOKEN) headers.Authorization = `Bearer ${token}`;
      if (isGuest(guest)) headers["x-guest-userid"] = guest;

      const response = await nativeFetch(url, {
        // Local RequestInit marker only; fetch does not transmit unknown keys.
        // Metadata collectors can skip replaying bulk export pages.
        [Symbol.for("dsq.ownedHistoryRead")]: true,
        method: "GET",
        credentials: "include",
        cache: "no-store",
        headers,
        signal: controller.signal
      });
      const text = await response.text().catch(() => "");
      return { response, text, headers, authSource, token, guest };
    };

    try {
      let attempt = await runRequest(resolved);
      let authRefreshes = 0;

      // Captured MAIN-world auth can go stale between normal SpicyChat API
      // calls. If that exact captured token gets a 401, discard it and retry
      // the same history page once with the fresh token supplied by the
      // isolated-world auth discovery path before surfacing a failure.
      if (attempt.response.status === 401 && attempt.authSource === "captured-main-world") {
        capturedToken = "";
        capturedAt = 0;
        exposeCapturedAuthState();

        const fallbackToken = clean(detail.authToken);
        const fallbackGuest = isGuest(clean(detail.guestUserId)) ? clean(detail.guestUserId) : attempt.guest;
        const fallbackSource = clean(detail.authSource) || "refreshed-isolated-world";
        if (isJwt(fallbackToken) && fallbackToken !== attempt.token) {
          authRefreshes++;
          attempt = await runRequest({ token: fallbackToken, guest: fallbackGuest, authSource: fallbackSource });
        }
      }

      const { response, text, headers, authSource } = attempt;
      const elapsedMs = Date.now() - started;
      if (!response.ok) {
        historySend({
          requestId, ok: false, status: "http", httpStatus: response.status,
          retryAfterMs: response.status===429 ? nativeRetryAfter(response) : 0,
          elapsedMs, authSource, authProvided: !!headers.Authorization, limit, authRefreshes
        });
        return;
      }

      let data = null;
      try { data = JSON.parse(text); } catch {}
      if (!data || typeof data !== "object") {
        historySend({
          requestId, ok: false, status: "parse-failure", httpStatus: response.status,
          elapsedMs, authSource, authProvided: !!headers.Authorization, limit, authRefreshes
        });
        return;
      }

      // The Firefox script bridge may miss initial native requests. Only
      // adopt a bearer after a successful history HTTP response, and never
      // replace another account's concurrently observed session.
      const actualIdentity=quotaBearerIdentity(attempt.token);
      const liveIdentity=quotaBearerIdentity(capturedToken);
      if((initialIdentity&&actualIdentity!==initialIdentity)||(liveIdentity&&actualIdentity!==liveIdentity)){
        historySend({requestId,ok:false,status:'account-changed',httpStatus:response.status,elapsedMs,limit,authRefreshes});
        return;
      }
      if(actualIdentity&&(!capturedToken||capturedToken===startingCaptured)&&capturedToken!==attempt.token)
        rememberHeader('authorization','Bearer '+attempt.token);

      historySend({
        requestId, ok: true, status: "success", httpStatus: response.status,
        elapsedMs, authSource, authProvided: !!headers.Authorization, limit, authRefreshes, data
      });
    } catch (error) {
      historySend({
        requestId,
        ok: false,
        status: error?.name === "AbortError" ? "timeout" : "network-failure",
        elapsedMs: Date.now() - started,
        authSource: resolved.authSource,
        authProvided: isJwt(resolved.token),
        limit,
        authRefreshes: 0,
        error: clean(error?.message || error)
      });
    } finally {
      clearTimeout(timer);
    }
  });



  // Your Stats uses the exact captured native session. No bearer leaves MAIN,
  // no fallback identity is substituted, and no scan runs without a page request.
  let statsIdentity = null, statsBusy = false;
  const statsUuid = v => typeof v === 'string' && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(v);
  // Only structured native evidence; never send rulebook text, journal contents
  // or guessed per-message Persona associations to the statistics accumulator.
  function statsMessageFeatures(m){
    const object=v=>v&&typeof v==='object'&&!Array.isArray(v);
    const state=object(m?.rulebook)?m.rulebook:null,meters=object(state?.meters)?state.meters:{};
    const story=Object.entries(meters).some(([id,v])=>object(v)&&(id==='story-moments'||(/story[ -]?moments?/i.test(id)&&v.journal===true)));
    const persona=m?.role==='user'&&statsUuid(m.user_persona_id)?m.user_persona_id.toLowerCase():null;
    const model=m?.role==='bot'&&typeof (m.model_id??m.model)==='string'?(m.model_id??m.model).trim().slice(0,160):null;
    return {rulebook:!!state,story,persona,model:model||null};
  }
  function statsHistoryHeaderFeatures(data){
    const object=v=>v&&typeof v==='object'&&!Array.isArray(v),hud=object(data?.rulebook_hud)?data.rulebook_hud:null,definition=object(hud?.rulebook)?hud.rulebook:object(data?.rulebook)?data.rulebook:null;
    const initial=object(hud?.initial_state)?hud.initial_state:object(data?.rulebook?.initial_state)?data.rulebook.initial_state:null;
    const meters=Array.isArray(definition?.meters)?definition.meters:[],story=meters.some(m=>m?.id==='story-moments'||m?.journal===true&&/story[ -]?moments?/i.test(String(m?.label||'')))||object(initial?.meters?.['story-moments']);
    return {definitionSeen:!!definition,initialStateSeen:!!initial,storyDefinitionSeen:!!story};
  }
  function statsReadError(code, message, httpStatus=0, observedStructure='unknown', observedRows=null) {
    return Object.assign(Error(message),{code,httpStatus,observedStructure,observedRows});
  }
  const statsAccountId = v => typeof v === 'string' && v.length > 0 && v.length <= 160 && !/[\s\x00-\x1f\x7f]/.test(v);
  window.addEventListener('ds-qol-your-stats-request-v1', async event => {
    const d=bridgeDetail(event), requestId=d.requestId;
    const speed=d.researchSpeed===true, organizer=d.organizerRead===true;
    // Explicit Favorites Read-evidence scan, sharing the Speed native endpoints.
    // The bridge returns only compact identities and positive role evidence.
    if(organizer&&(speed||!collectionReadRoute()||!['list','history'].includes(d.action)||! /^[a-f0-9]{64}$/.test(d.scopeKey||'')))return;
    if(speed && (location.pathname!=='/chats'||new URLSearchParams(location.search).get('ds-research-export')!=='1'||!['account','list','history'].includes(d.action)))return;
    if(!active||!statsUuid(requestId)||!['account','list','history','favorites','botMetadata','personaMetadata','cachedAccount','favoritePage','collections','collectionMembers'].includes(d.action))return;
    const now=()=>typeof performance!=='undefined'?performance.now():Date.now(),handlerAt=now();
    const timing={version:1,nativeRequests:0,accountRequests:0,fetchBodyMs:0,decodeMs:0},scannerAttempts=[];
    const send=(data)=>{
      let detail={requestId,...data,...(d.idleRead===true?{scannerAttempts}: {})};
      if(speed){
        const serializeAt=now(),payload=JSON.stringify(detail);
        // Measure serialization of the original envelope once. Append a
        // compact numeric timing object without reserializing message rows.
        const serializeMs=Math.max(0,now()-serializeAt);
        detail=payload.slice(0,-1)+',"timing":'+JSON.stringify({...timing,serializeMs,handlerMs:Math.max(0,now()-handlerAt)})+'}';
      }else if(typeof event.detail==='string')detail=JSON.stringify(detail);
      window.dispatchEvent(new CustomEvent('ds-qol-your-stats-response-v1',{detail}));
    };
    if(!speed&&d.action==='cachedAccount'){const identity=statsIdentity;send(identity&&isJwt(capturedToken)&&identity.token===capturedToken&&Date.now()-identity.at<=300000?{ok:true,id:identity.id}:{ok:false,error:'No current verified account'});return;}
    if(statsBusy){send({ok:false,error:'A native statistics read is already running.',...(speed?{code:'reader-busy'}:{})});return;}
    const token=capturedToken;
    if(!isJwt(token)||!quotaBearerIdentity(token)){send({ok:false,error:'Native session not captured. Open or reload My Chats.',...(speed?{code:'authentication'}:{})});return;}
    if(!organizer&&d.action!=='account'&&(!statsAccountId(d.accountId)||(d.idleRead!==true&&!['botMetadata','personaMetadata'].includes(d.action)&&!/^\/(?:[a-z]{2}\/)?chats\/?$/i.test(location.pathname)))){send({ok:false,error:'Scanning requires a verified account; manual scans require My Chats.'});return;}
    if(['favoritePage','collections','collectionMembers'].includes(d.action)&&d.idleRead!==true){send({ok:false,error:'Shared scanner action required.'});return;}
    if(d.action==='history'&&(!statsUuid(d.botId)||!statsUuid(d.conversationId))||d.botId&&!statsUuid(d.botId)||d.cursor&&d.action!=='favoritePage'&&!statsUuid(d.cursor)){send({ok:false,error:'Invalid native read identifiers.'});return;}
    statsBusy=true;let lastReadStatus=0;const ctl=new AbortController(),timer=setTimeout(()=>ctl.abort(),speed&&d.action==='history'?45000:25000);
    const initialBearer=organizer?quotaBearerIdentity(token):null;
    const check=()=>{if(!active)throw statsReadError('bridge-inactive','Native reader is no longer active. Reopen Favorites and resume.');if(organizer){if(!collectionReadRoute())throw statsReadError('route-changed','Favorites page changed. Reopen and resume.');if(!initialBearer||quotaBearerIdentity(capturedToken)!==initialBearer)throw statsReadError('account-changed','Native account changed or disconnected. Reconnect and resume.');}else if(token!==capturedToken)throw statsReadError('session-changed','Native session changed. Reconnect and resume.');};
    const read=async(path)=>{
      check();lastReadStatus=0;const headers={Accept:'application/json',Authorization:'Bearer '+token,'x-app-id':'spicychat','x-platform':'WEB','x-platform-os':'DESKTOP'};
      const version=clean(capturedAppVersion||document.querySelector('meta[name="app-version"]')?.content||'');if(version&&version.length<80)headers['x-app-version']=version;
      if(capturedCountry)headers['x-country']=capturedCountry;
      if(isGuest(capturedGuest))headers['x-guest-userid']=capturedGuest;
      const fetchAt=now();let r,size=0,chunks=[];
      let fetched=false;const scannerAttempt=d.idleRead===true?{endpointClass:path==='/v2/users'?'account':d.action==='history'?'history':d.action==='favoritePage'||d.action==='favorites'?'favorites':['collections','collectionMembers'].includes(d.action)?'collections':d.action==='list'?'inventory':'other'}:null;
      if(speed){timing.nativeRequests++;if(path==='/v2/users')timing.accountRequests++;}
      if(path==='/v2/users')noteOwnedAccountRead('stats');
      try { r=await nativeFetch('https://prod.nd-api.com'+path,{[Symbol.for('dsq.ownedHistoryRead')]:true,method:'GET',credentials:'include',cache:'no-store',redirect:'error',headers,signal:ctl.signal});
      lastReadStatus=r.status;check();if(!r.ok){if(r.status===401)statsIdentity=null;throw statsReadError('http','Native request HTTP '+r.status+(speed?'.':'; scan stopped without automatic retry.'),r.status);}
      const reader=r.body?.getReader();if(!reader)throw statsReadError('response-unavailable','Native response unavailable.',r.status);
      try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>16*1024*1024){await reader.cancel();throw statsReadError('response-too-large','Native response exceeded 16 MB.',r.status);}chunks.push(value);}}finally{reader.releaseLock();}
      fetched=true;
      }finally{if(speed)timing.fetchBodyMs+=Math.max(0,now()-fetchAt);if(scannerAttempt)scannerAttempts.push({...scannerAttempt,status:r?.status||0,outcome:fetched?'ok':r?.status===429?'retry':'failed',requestMs:Math.round(now()-fetchAt),bytes:size});}
      const decodeAt=now();
      try{const bytes=new Uint8Array(size);let offset=0;for(const c of chunks){bytes.set(c,offset);offset+=c.length;}let json;try{json=JSON.parse(new TextDecoder().decode(bytes));}catch{throw statsReadError('malformed-json','Native response was not valid JSON.',r.status,'invalid-json');}check();return json;}finally{if(speed)timing.decodeMs+=Math.max(0,now()-decodeAt);}
    };
    try{
      if(organizer){
        const bearer=quotaBearerIdentity(token);
        const scope=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode('dsq-quota-bearer-v1:'+bearer))),x=>x.toString(16).padStart(2,'0')).join('');
        check();if(scope!==d.scopeKey)throw statsReadError('account-changed','Native account changed.');
        const params=new URLSearchParams({limit:d.action==='history'?'50':d.botId?'25':'100'});if(d.cursor)params.set('last_id',d.cursor);
        if(d.action==='list'){
          params.set('sort','latest');const rows=await read((d.botId?'/v2/characters/'+d.botId+'/conversations':'/v2/conversations')+'?'+params);
          if(!Array.isArray(rows)||rows.length>100)throw statsReadError('unexpected-structure','Unexpected conversation list.');
          const compact=rows.map(r=>{
            const id=String(r?.id||r?.conversation_id||'').toLowerCase(),botId=String(r?.character_id||r?.character?.id||d.botId||'').toLowerCase();
            if(!statsUuid(id)||!statsUuid(botId)||(d.botId&&botId!==d.botId.toLowerCase()))throw statsReadError('invalid-identity','Invalid conversation identity.');
            const n=r.num_user_messages??r.user_message_count??r.user_messages_count;
            const count=(typeof n==='number'||(typeof n==='string'&&/^\d+$/.test(n)))&&Number.isSafeInteger(Number(n))&&Number(n)>0;
            const last=r.last_text_message||r.last_message;
            return {id,botId,confirmed:!!(count||(last?.role==='user'&&statsUuid(last.id)))};
          });
          check();send({ok:true,organizerRead:true,scopeKey:scope,rows:compact});return;
        }
        const data=await read('/characters/'+d.botId+'/messages/'+d.conversationId+'?'+params+'&');
        const rows=data?.messages;
        if(!Array.isArray(rows)||rows.length>10000||rows.some(m=>!statsUuid(m?.id)||(m.conversation_id!=null&&String(m.conversation_id).toLowerCase()!==d.conversationId.toLowerCase())))throw statsReadError('invalid-history','Unexpected history identity or structure.');
        const oldest=rows.at(-1);check();send({ok:true,organizerRead:true,scopeKey:scope,confirmed:rows.some(m=>m.role==='user'),next:oldest?.id?.toLowerCase()||'',terminal:!rows.length||(Object.hasOwn(oldest,'prev_id')&&!oldest.prev_id)});return;
      }
      // Fresh on account selection; bounded reuse during a scan of the SAME bearer.
      if(d.action==='account'||!statsIdentity||statsIdentity.token!==token||Date.now()-statsIdentity.at>60000){
        const data=await read('/v2/users'),u=data?.user||data?.data?.user||data?.data||data;
        if(!statsAccountId(u?.id))throw Error('Native profile returned no supported account ID.');
        statsIdentity={token,id:u.id,username:String(u.username||'').slice(0,80),at:Date.now()};
      }
      const identity=statsIdentity;
      if(d.action==='account'){send({ok:true,id:identity.id,username:identity.username,scopeKey:quotaScopeIdentity===quotaBearerIdentity(token)?quotaScopeKey:null});return;}
      if(identity.id!==d.accountId)throw statsReadError('account-changed','Native account changed. Reconnect before continuing.');
      if(d.action==='botMetadata'){
        if(!statsUuid(d.botId))throw Error('Invalid bot identity');
        const data=await read('/v2/characters/'+d.botId),b=data?.character||data?.data?.character||data?.data||data;
        if(String(b?.id||'').toLowerCase()!==d.botId.toLowerCase())throw Error('Character identity unavailable');
        send({ok:true,name:String(b.name||'').slice(0,200),title:String(b.title||'').slice(0,200),avatar:String(b.avatar_url||'').slice(0,1000)});return;
      }
      if(d.action==='personaMetadata'){
        const data=await read('/personas'),rows=Array.isArray(data)?data:data?.personas||data?.data?.personas||data?.data;
        if(!Array.isArray(rows)||rows.length>5000)throw Error('Persona list unavailable');
        send({ok:true,rows:rows.filter(p=>statsUuid(p?.id)).map(p=>({id:p.id.toLowerCase(),name:String(p.name||'').slice(0,200)}))});return;
      }
      if(d.action==='favoritePage'){
        const params=new URLSearchParams({limit:'2000'});
        if(d.cursor){if(typeof d.cursor!=='string'||d.cursor.length>4096)throw Error('Invalid Favorites cursor');params.set('lastKey',d.cursor);}
        const data=await read('/users/favorites/characters?'+params),ids=strictFavoriteIds(data?.data);
        if(ids.length>2000)throw Error('Unexpected Favorites page size');
        const next=data.lastKey??null;
        if(!Object.hasOwn(data,'lastKey')&&ids.length===2000){send({ok:true,ids,cursor:null,terminal:false,cursorAvailable:false});return;}
        // The native Favorites list returns a Dynamo-style lastKey object; send it as JSON (read-only).
        // Confirm exact page identity and no overlaps in the scanner before publishing a snapshot.
        const structured=next&&typeof next==='object'&&!Array.isArray(next)&&Object.keys(next).length>0&&Object.keys(next).length<=12&&Object.values(next).every(v=>typeof v==='string'&&v.length<=512||typeof v==='number'&&Number.isFinite(v));
        const cursor=next===null||next===''?null:typeof next==='string'&&next.length<=4096?next:structured?JSON.stringify(next):undefined;
        send({ok:true,ids,cursor:cursor??null,terminal:next===null||next==='',cursorAvailable:cursor!==undefined});return;
      }
      if(d.action==='collections'){
        const data=await read('/users/favorite-collections');
        if(!Array.isArray(data)||data.length>10000)throw Error('Invalid native collection list');
        const rows=data.map(c=>({id:String(c?.id||'').toLowerCase(),name:String(c?.name||'').slice(0,200),itemCount:typeof c?.itemCount==='number'||typeof c?.itemCount==='string'&&/^\d+$/.test(c.itemCount)?Number(c.itemCount):NaN}));
        if(rows.some(c=>!statsUuid(c.id)||!Number.isSafeInteger(c.itemCount)||c.itemCount<0)||new Set(rows.map(c=>c.id)).size!==rows.length)throw Error('Invalid collection identities');
        send({ok:true,rows});return;
      }
      if(d.action==='collectionMembers'){
        if(!statsUuid(d.collectionId))throw Error('Invalid collection ID');
        const data=await read('/users/favorite-collections/'+d.collectionId+'/characters');
        send({ok:true,ids:strictFavoriteIds(data?.characterIds)});return;
      }
      if(d.action==='favorites'){
        const data=await read('/users/settings');
        const keys=['favorite_characters','favorite_character_ids','favorite_characters_ids','favoriteCharacters','favoriteCharacterIds','favoriteCharactersIds'];
        let list;for(const obj of [data,data?.data,data?.settings,data?.data?.settings,data?.user?.settings]){for(const k of keys){if(Array.isArray(obj?.[k])){list=obj[k];break;}}if(list)break;}
        if(!list||list.length>50000)throw Error('Native favorites membership unavailable; prior backup retained.');
        const ids=list.map(x=>typeof x==='string'?x:x?.character_id||x?.characterId||x?.id);if(ids.some(x=>!statsUuid(x)))throw Error('Incomplete favorites membership; prior backup retained.');
        send({ok:true,ids:[...new Set(ids.map(x=>x.toLowerCase()))]});return;
      }
      const params=new URLSearchParams({limit:speed&&d.action==='history'&&d.limit===200?'200':speed&&d.limit===50?'50':'100'});if(d.cursor)params.set('last_id',d.cursor);
      if(d.action==='list'){
        params.set('sort','latest');const rows=await read((d.botId?'/v2/characters/'+d.botId+'/conversations':'/v2/conversations')+'?'+params);
        if(!Array.isArray(rows)||rows.length>100)throw Error('Unexpected native conversation list.');
        const result=rows.map(r=>({userMessageCount:(()=>{const n=r.num_user_messages??r.user_message_count??r.user_messages_count;return (typeof n==='number'||typeof n==='string'&&/^\d+$/.test(n))&&Number.isSafeInteger(Number(n))&&Number(n)>=0?Number(n):null;})(),hasConfirmedUserMessage:(r.last_text_message||r.last_message)?.role==='user',id:r.id||r.conversation_id,character_id:r.character_id||r.character?.id||d.botId,createdAt:r.createdAt,user_persona_id:r.user_persona_id,num_messages:r.num_messages,message_count:r.message_count,updatedAt:r.updatedAt||r.last_message_at||r.last_activity_at||r.updated_at,last_message_id:r.last_message_id||r.last_message?.id,botName:typeof r.character?.name==='string'?r.character.name.slice(0,200):typeof r.character_name==='string'?r.character_name.slice(0,200):null,botTitle:typeof r.character?.title==='string'?r.character.title.slice(0,200):null,botAvatar:typeof r.character?.avatar_url==='string'?r.character.avatar_url.slice(0,1000):null}));
        send({ok:true,rows:speed?result.map(r=>({id:r.id,character_id:r.character_id,character_name:r.botName,num_messages:r.num_messages,message_count:r.message_count,createdAt:r.createdAt,user_persona_id:r.user_persona_id})):result});
      }else{
        const data=await read('/characters/'+d.botId+'/messages/'+d.conversationId+'?'+params+'&');
        // The native history API may return more rows than requested (for
        // example, a page with additional message records). Speed must retain
        // all rows, not truncate them at the requested pagination hint.
        // Keep the existing 16 MiB response bound and a separate row safety cap.
        const historyRowCap=10000;
        if(!Array.isArray(data?.messages)||data.messages.length>historyRowCap){
          const structure=Array.isArray(data)?'top-level-array':Array.isArray(data?.data?.messages)?'nested-messages-array':Array.isArray(data?.messages)?'messages-array':data==null?'null':typeof data!=='object'?'non-object':!Object.hasOwn(data,'messages')?'messages-missing':data.messages===null?'messages-null':'messages-not-array';
          throw statsReadError(Array.isArray(data?.messages)?'page-too-large':'unexpected-structure','Unexpected native history page.',lastReadStatus,structure,Array.isArray(data?.messages)?data.messages.length:null);
        }
        if(speed){send({ok:true,httpStatus:lastReadStatus,rows:data.messages,expected:data.num_messages,personaId:data.userPersona?.id,personaName:typeof data.userPersona?.name==='string'?data.userPersona.name.slice(0,200):null});return;}
        const rows=data.messages.map(m=>({nativeFeatures:statsMessageFeatures(m),id:m.id,conversation_id:m.conversation_id,createdAt:m.createdAt,role:m.role,content:m.content,is_alternative:m.is_alternative,image_url:typeof m.image_url==='string'&&m.image_url?'present':null,audio_url:(typeof m.audio_url==='string'&&m.audio_url||typeof m.greeting_audio_url==='string'&&m.greeting_audio_url)?'present':null,prev_id:m.prev_id}));
        send({ok:true,rows,nativeHeaderFeatures:statsHistoryHeaderFeatures(data),expected:data.num_messages,personaId:data.userPersona?.id,personaName:typeof data.userPersona?.name==='string'?data.userPersona.name.slice(0,200):null});
      }
    }catch(e){
      if(speed){
        const structured=typeof e.code==='string';
        const code=structured?e.code:(e.name==='AbortError'?'timeout':e instanceof TypeError?'network-error':'native-read-failure');
        // Only categorical, bounded metadata crosses the diagnostic boundary.
        send({ok:false,error:structured?e.message:'Native read failed ('+code+').',code,httpStatus:e.httpStatus||lastReadStatus||0,observedStructure:e.observedStructure||'unknown',observedRows:Number.isSafeInteger(e.observedRows)?e.observedRows:null});
      }else if(organizer){const code=e.code||(e.name==='AbortError'?'timeout':e instanceof TypeError?'network-error':'native-read-failure');send({ok:false,organizerRead:true,code,error:e.code?String(e.message||e).slice(0,160):'Native Read request failed ('+code+').',httpStatus:e.httpStatus||lastReadStatus||0});}
      else send({ok:false,error:String(e.message||e).slice(0,200)});
    }finally{clearTimeout(timer);statsBusy=false;}
  });

  if(!setRootAttribute("data-dsq-shared-scanner-bridge","2"))document.addEventListener("DOMContentLoaded",()=>setRootAttribute("data-dsq-shared-scanner-bridge","2"),{once:true});
  // The stats request handler is registered; distinguish updated scripts from stale tabs.
  if(!setRootAttribute("data-dsq-your-stats-bridge", "1"))document.addEventListener("DOMContentLoaded",()=>setRootAttribute("data-dsq-your-stats-bridge", "1"),{once:true});

  function conversationListSend(detail) {
    try { window.dispatchEvent(new CustomEvent(CONVERSATION_LIST_RESPONSE_EVENT, { detail: readResponseDetail(detail) })); } catch {}
  }

  window.addEventListener(CONVERSATION_LIST_REQUEST_EVENT, async event => {
    const detail = bridgeDetail(event);
    if (!active) return;

    const requestId = clean(detail.requestId);
    const lastId = clean(detail.lastId).toLowerCase();
    const botId = clean(detail.botId).toLowerCase();
    const requestedLimit = Math.floor(Number(detail.limit || 25));
    const limit = Math.max(1, Math.min(100, Number.isFinite(requestedLimit) ? requestedLimit : 25));
    const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
    if (!requestId) return;
    if (lastId && !uuid.test(lastId)) return;
    // Per-character listings are only used by the user-started research helper.
    if (botId && (!uuid.test(botId) || location.pathname !== '/chats' ||
        new URLSearchParams(location.search).get('ds-research-export') !== '1')) return;

    try { window.dispatchEvent(new CustomEvent('ds-qol-conversation-list-ack-v1', {detail: JSON.stringify({requestId})})); } catch {}
    const resolved = resolveAuth(detail);
    const expectedAccountId=detail.expectedAccountId||'';
    // A manual Smart Folder checkpoint can only use a bearer independently
    // verified by the existing account reader. Never fall back to an unknown
    // token or accept a response after the native session changed.
    const scopedAccountMatches=token=>!expectedAccountId||(statsAccountId(expectedAccountId)&&statsIdentity?.id===expectedAccountId&&statsIdentity.token===token&&capturedToken===token&&isJwt(token));
    if(!scopedAccountMatches(resolved.token)) {conversationListSend({requestId,ok:false,status:'account-unverified',httpStatus:0});return;}
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 25000);
    const started = Date.now();

    const runRequest = async ({ token, guest, authSource }) => {
      const params = new URLSearchParams();
      params.set("limit", String(limit));
      params.set("sort", "latest");
      if (lastId) params.set("last_id", lastId);

      const headers = {
        Accept: "application/json, text/plain, */*",
        "x-app-id": "spicychat",
        "x-platform": "WEB",
        "x-platform-os": "DESKTOP"
      };
      const appVersion = clean(document.querySelector('meta[name="app-version"]')?.content || "");
      if (appVersion) headers["x-app-version"] = appVersion;
      if (isJwt(token) && token.length < MAX_TOKEN) headers.Authorization = `Bearer ${token}`;
      if (isGuest(guest)) headers["x-guest-userid"] = guest;

      const listUrl = botId
        ? `https://prod.nd-api.com/v2/characters/${botId}/conversations?${params.toString()}`
        : `https://prod.nd-api.com/v2/conversations?${params.toString()}`;
      const response = await nativeFetch(listUrl, {
        method: "GET",
        credentials: "include",
        cache: "no-store",
        headers,
        signal: controller.signal
      });
      const text = await response.text().catch(() => "");
      return { response, text, headers, authSource, token, guest };
    };

    try {
      let attempt = await runRequest(resolved);
      let authRefreshes = 0;

      if (!expectedAccountId && attempt.response.status === 401 && attempt.authSource === "captured-main-world") {
        capturedToken = "";
        capturedAt = 0;
        exposeCapturedAuthState();

        const fallbackToken = clean(detail.authToken);
        const fallbackGuest = isGuest(clean(detail.guestUserId)) ? clean(detail.guestUserId) : attempt.guest;
        const fallbackSource = clean(detail.authSource) || "refreshed-isolated-world";
        if (isJwt(fallbackToken) && fallbackToken !== attempt.token) {
          authRefreshes++;
          attempt = await runRequest({ token: fallbackToken, guest: fallbackGuest, authSource: fallbackSource });
        }
      }

      if(!scopedAccountMatches(attempt.token)) {conversationListSend({requestId,ok:false,status:"account-changed",httpStatus:0});return;}
      const { response, text, headers, authSource } = attempt;
      const elapsedMs = Date.now() - started;
      if (!response.ok) {
        conversationListSend({
          requestId, ok: false, status: "http", httpStatus: response.status,
          elapsedMs, authSource, authProvided: !!headers.Authorization, limit, authRefreshes
        });
        return;
      }

      let rows = null;
      try { rows = JSON.parse(text); } catch {}
      if (!Array.isArray(rows)) {
        conversationListSend({
          requestId, ok: false, status: "parse-failure", httpStatus: response.status,
          elapsedMs, authSource, authProvided: !!headers.Authorization, limit, authRefreshes
        });
        return;
      }

      conversationListSend({
        requestId, ok: true, status: "success", httpStatus: response.status,
        elapsedMs, authSource, authProvided: !!headers.Authorization,
        limit, authRefreshes, accountVerified:!!expectedAccountId, data: rows
      });
    } catch (error) {
      conversationListSend({
        requestId,
        ok: false,
        status: error?.name === "AbortError" ? "timeout" : "network-failure",
        httpStatus: 0,
        elapsedMs: Date.now() - started,
        authSource: resolved.authSource,
        authProvided: isJwt(resolved.token),
        limit,
        authRefreshes: 0,
        error: clean(error?.message || error)
      });
    } finally {
      clearTimeout(timer);
    }
  });

  function feedbackSend(detail) {
    try { window.dispatchEvent(new CustomEvent(FEEDBACK_RESPONSE_EVENT, { detail })); } catch {}
  }

  function currentRecombeeUserId() {
    const candidates = [];
    try {
      for (let index = 0; index < localStorage.length; index++) {
        const key = clean(localStorage.key(index));
        if (!key) continue;
        const kp = key.match(/(?:^|_)(kp:[0-9a-f]{24,64})$/i);
        if (kp?.[1]) candidates.push(kp[1]);
      }
    } catch {}
    const preferred = candidates.find(value => /^kp:[0-9a-f]{32}$/i.test(value));
    if (preferred) return preferred;
    if (candidates[0]) return candidates[0];
    try {
      const guest = clean(localStorage.getItem("guest_user_id"));
      if (isGuest(guest)) return guest;
    } catch {}
    return isGuest(capturedGuest) ? capturedGuest : "";
  }

  function plausibleRecombeeToken(value) {
    const token = clean(value);
    if (token.length < 16 || token.length > 180) return "";
    if (!/^[A-Za-z0-9_-]+$/.test(token)) return "";
    if (/^(spicychat|homepage|navigate|ca-east|ratings|recommend)/i.test(token)) return "";
    return token;
  }

  function collectRecombeeTokensFromText(text, scored = new Map()) {
    const source = String(text || "");
    if (!source.includes("spicychat-prod")) return scored;
    const add = (raw, score) => {
      const token = plausibleRecombeeToken(raw);
      if (!token) return;
      scored.set(token, Math.max(Number(scored.get(token) || 0), Number(score || 0)));
    };

    // Common SDK construction / config forms with a literal public token.
    const literalPatterns = [
      [/['"]spicychat-prod['"]\s*,\s*['"]([A-Za-z0-9_-]{16,180})['"]/g, 120],
      [/databaseId\s*:\s*['"]spicychat-prod['"][\s\S]{0,500}?publicToken\s*:\s*['"]([A-Za-z0-9_-]{16,180})['"]/g, 115],
      [/publicToken\s*:\s*['"]([A-Za-z0-9_-]{16,180})['"][\s\S]{0,500}?databaseId\s*:\s*['"]spicychat-prod['"]/g, 115]
    ];
    for (const [pattern, score] of literalPatterns) {
      let match;
      while ((match = pattern.exec(source))) add(match[1], score);
    }

    // Minified bundles often pass an identifier as the SDK's second ctor arg:
    // new X("spicychat-prod",tokenVar,{region:"ca-east"}). Resolve a nearby
    // string assignment for that identifier without treating unrelated strings
    // as high-confidence candidates.
    const ctorIdentifier = /['"]spicychat-prod['"]\s*,\s*([A-Za-z_$][\w$]*)\s*,/g;
    let ctorMatch;
    while ((ctorMatch = ctorIdentifier.exec(source))) {
      const name = ctorMatch[1].replace(/[$]/g, "\\$");
      const assign = new RegExp(`(?:const|let|var)?\\s*${name}\\s*=\\s*['\"]([A-Za-z0-9_-]{16,180})['\"]`, "g");
      let assignment;
      while ((assignment = assign.exec(source))) add(assignment[1], 105);
    }

    // Low-confidence fallback: only inspect quoted strings very close to the
    // database id and only when the same slice also mentions Recombee/region.
    let pos = source.indexOf("spicychat-prod");
    let windows = 0;
    while (pos >= 0 && windows < 24) {
      const start = Math.max(0, pos - 500);
      const end = Math.min(source.length, pos + 900);
      const windowText = source.slice(start, end);
      if (/ca-east|recombee|client-rapi/i.test(windowText)) {
        const quote = /['"]([A-Za-z0-9_-]{20,140})['"]/g;
        let match;
        while ((match = quote.exec(windowText))) add(match[1], 20);
      }
      windows++;
      pos = source.indexOf("spicychat-prod", pos + 1);
    }
    return scored;
  }

  function collectRecombeeTokensFromGlobals(scored = new Map()) {
    const seen = new WeakSet();
    const visit = (value, depth = 0, hint = "") => {
      if (!value || typeof value !== "object" || depth > 2 || seen.has(value)) return;
      seen.add(value);
      let databaseId = "";
      let publicToken = "";
      try {
        databaseId = clean(value.databaseId || value.databaseID || value.dbId);
        publicToken = clean(value.publicToken || value.public_token || value.token);
      } catch {}
      if (databaseId === "spicychat-prod") {
        const token = plausibleRecombeeToken(publicToken);
        if (token) scored.set(token, Math.max(140, Number(scored.get(token) || 0)));
      }
      if (depth >= 2) return;
      let entries = [];
      try { entries = Object.entries(value).slice(0, 80); } catch { return; }
      for (const [key, child] of entries) {
        if (!/recombee|recommend|rapi|client|spicy/i.test(`${hint} ${key}`)) continue;
        visit(child, depth + 1, key);
      }
    };
    try {
      for (const key of Object.getOwnPropertyNames(window).filter(key => /recombee|recommend|rapi/i.test(key)).slice(0, 80)) {
        let value;
        try { value = window[key]; } catch { continue; }
        visit(value, 0, key);
      }
    } catch {}
    return scored;
  }

  function collectBroadRecombeeTokensFromText(text, scored = new Map(), limit = RECOMBEE_BROAD_CANDIDATE_LIMIT) {
    const source = String(text || "");
    if (!source) return scored;
    const max = Math.max(100, Number(limit || RECOMBEE_BROAD_CANDIDATE_LIMIT));
    const add = (raw, score) => {
      if (scored.size >= max) return false;
      const token = plausibleRecombeeToken(raw);
      if (!token) return false;
      // Random-looking public tokens almost always contain both letters and
      // digits. Keep plain identifiers/English strings out of the exhaustive
      // set so HMAC validation stays cheap even on the multi-megabyte vendor
      // bundle. Contextual token/key assignments below are kept regardless.
      scored.set(token, Math.max(Number(scored.get(token) || 0), Number(score || 0)));
      return true;
    };

    // Current SpicyChat builds can keep the public token in a different module
    // from the literal `spicychat-prod` database id. Look for token-ish
    // assignments anywhere in a loaded bundle instead of requiring both to be
    // adjacent in minified output.
    const contextual = [
      /(?:recombee\w*(?:token|key)|publicToken|public_token|frontendToken|clientToken)\s*[:=]\s*["'`]([A-Za-z0-9_-]{16,180})["'`]/gi,
      /["'`](?:recombee\w*(?:token|key)|publicToken|public_token|frontendToken|clientToken)["'`]\s*:\s*["'`]([A-Za-z0-9_-]{16,180})["'`]/gi
    ];
    for (const pattern of contextual) {
      let match;
      while (scored.size < max && (match = pattern.exec(source))) add(match[1], 90);
    }

    // Last-resort offline candidate set. Nothing from this set is ever sent to
    // Recombee merely because it looks token-like: when a native signed request
    // exists, every candidate must reproduce that exact HMAC-SHA1 signature
    // before QoL is allowed to issue a ratings POST.
    const quoted = /["'`]([A-Za-z0-9_-]{16,180})["'`]/g;
    let match;
    while (scored.size < max && (match = quoted.exec(source))) {
      const raw = match[1];
      if (!/[A-Za-z]/.test(raw) || !/\d/.test(raw)) continue;
      let score = 2;
      if (raw.length >= 20 && raw.length <= 96) score += 2;
      if (/[A-Z]/.test(raw) && /[a-z]/.test(raw)) score += 1;
      if (/[_-]/.test(raw)) score += 1;
      add(raw, score);
    }
    return scored;
  }

  function rankedRecombeeTokens(scored, limit = 20) {
    return [...(scored || new Map()).entries()]
      .sort((a, b) => b[1] - a[1])
      .map(([token]) => token)
      .slice(0, Math.max(1, Number(limit || 20)));
  }

  async function discoverRecombeeTokenCandidates(options = {}) {
    const exhaustive = !!options?.exhaustive;
    const force = !!options?.force;
    collectPerformanceRecombeeSamples();
    const hasSignedSample = recombeeSignedRequestSamples.length > 0;

    if (recombeePublicToken && (recombeePublicTokenValidated || !exhaustive)) return [recombeePublicToken];
    const cacheAge = Date.now() - Number(recombeeTokenCandidatesCachedAt || 0);
    const cacheTtl = recombeeTokenCandidatesCache.length ? RECOMBEE_TOKEN_CACHE_MS : RECOMBEE_TOKEN_EMPTY_CACHE_MS;
    const cacheCoversRequest = !exhaustive || recombeeTokenCandidatesExhaustive;
    if (!force && cacheCoversRequest && recombeeTokenCandidatesCachedAt && cacheAge >= 0 && cacheAge < cacheTtl) {
      return [...recombeeTokenCandidatesCache];
    }
    if (recombeeTokenCandidatesPromise && !force) return recombeeTokenCandidatesPromise;

    recombeeTokenCandidatesPromise = (async () => {
      const scored = collectRecombeeTokensFromGlobals(new Map());
      try {
        Array.from(document.scripts || []).forEach(script => {
          if (script.src) return;
          const text = String(script.textContent || "");
          if (text.includes("spicychat-prod")) collectRecombeeTokensFromText(text, scored);
          if (exhaustive && hasSignedSample) collectBroadRecombeeTokensFromText(text, scored);
        });
      } catch {}

      if (hasSignedSample) {
        const immediate = rankedRecombeeTokens(scored, exhaustive ? RECOMBEE_BROAD_CANDIDATE_LIMIT : 250);
        const matched = await identifyRecombeeTokenFromSignedRequests(immediate);
        if (matched) {
          recombeeTokenCandidatesCache = [matched];
          recombeeTokenCandidatesCachedAt = Date.now();
          recombeeTokenCandidatesExhaustive = true;
          return [matched];
        }
      } else if (!exhaustive && [...scored.values()].some(score => score >= 100)) {
        const found = rankedRecombeeTokens(scored, 20);
        recombeeTokenCandidatesCache = found;
        recombeeTokenCandidatesCachedAt = Date.now();
        recombeeTokenCandidatesExhaustive = false;
        return [...found];
      }

      const urls = [];
      const addUrl = raw => {
        try {
          const url = new URL(raw, location.href);
          if (url.origin !== location.origin || !/\.js(?:$|\?)/i.test(url.href)) return;
          if (!urls.includes(url.href)) urls.push(url.href);
        } catch {}
      };
      try { Array.from(document.scripts || []).forEach(script => addUrl(script.src)); } catch {}
      try {
        // Vite/modulepreload dependencies are reported as initiatorType "other"
        // in current SpicyChat builds. Restricting this to "script" silently
        // skipped the common/vendor bundles that can contain the Recombee
        // client configuration.
        performance.getEntriesByType("resource").forEach(entry => addUrl(entry?.name));
      } catch {}

      const bundlePriority = raw => {
        const value = String(raw || "");
        if (/\/assets\/index-[^/]+\.js(?:$|\?)/i.test(value)) return 0;
        if (/\/assets\/common-[^/]+\.js(?:$|\?)/i.test(value)) return 1;
        if (/\/assets\/vendor-[^/]+\.js(?:$|\?)/i.test(value)) return 2;
        if (/\/assets\//i.test(value)) return 3;
        return 4;
      };
      const prioritized = urls.sort((a, b) => bundlePriority(a) - bundlePriority(b)).slice(0, 36);
      const batchSize = 6;
      for (let offset = 0; offset < prioritized.length; offset += batchSize) {
        const batch = prioritized.slice(offset, offset + batchSize);
        const texts = await Promise.all(batch.map(async url => {
          try {
            const response = await nativeFetch(url, { credentials: "same-origin", cache: "force-cache" });
            if (!response.ok) return "";
            return await response.text();
          } catch {
            return "";
          }
        }));

        for (const text of texts) {
          if (!text) continue;
          if (text.includes("spicychat-prod")) collectRecombeeTokensFromText(text, scored);
          if (exhaustive && hasSignedSample) collectBroadRecombeeTokensFromText(text, scored);
        }

        if (hasSignedSample) {
          const candidates = rankedRecombeeTokens(scored, exhaustive ? RECOMBEE_BROAD_CANDIDATE_LIMIT : 500);
          const matched = await identifyRecombeeTokenFromSignedRequests(candidates);
          if (matched) {
            recombeeTokenCandidatesCache = [matched];
            recombeeTokenCandidatesCachedAt = Date.now();
            recombeeTokenCandidatesExhaustive = true;
            return [matched];
          }
        } else if (!exhaustive && [...scored.values()].some(score => score >= 100)) {
          break;
        }
      }

      const found = rankedRecombeeTokens(scored, exhaustive ? RECOMBEE_BROAD_CANDIDATE_LIMIT : 20);
      recombeeTokenCandidatesCache = found;
      recombeeTokenCandidatesCachedAt = Date.now();
      recombeeTokenCandidatesExhaustive = exhaustive;
      return [...found];
    })().finally(() => { recombeeTokenCandidatesPromise = null; });
    return recombeeTokenCandidatesPromise;
  }

  async function hmacSha1Hex(keyText, message) {
    const encoder = new TextEncoder();
    const key = await crypto.subtle.importKey(
      "raw",
      encoder.encode(keyText),
      { name: "HMAC", hash: "SHA-1" },
      false,
      ["sign"]
    );
    const signature = await crypto.subtle.sign("HMAC", key, encoder.encode(message));
    return [...new Uint8Array(signature)].map(byte => byte.toString(16).padStart(2, "0")).join("");
  }

  async function identifyRecombeeTokenFromSignedRequests(candidates) {
    const tokens = [...new Set((candidates || []).map(plausibleRecombeeToken).filter(Boolean))];
    if (!tokens.length) return "";
    collectPerformanceRecombeeSamples();
    // One authentic request/signature pair is already a sufficient exact
    // offline oracle. Keep a couple of samples as a fallback, but validate
    // candidates in parallel chunks instead of performing thousands of serial
    // WebCrypto imports/signs on a minified bundle candidate set.
    const samples = recombeeSignedRequestSamples.slice(0, 3);
    if (!samples.length) return "";

    for (const sample of samples) {
      for (let offset = 0; offset < tokens.length; offset += RECOMBEE_HMAC_BATCH_SIZE) {
        const batch = tokens.slice(offset, offset + RECOMBEE_HMAC_BATCH_SIZE);
        const signatures = await Promise.all(batch.map(async token => {
          try { return (await hmacSha1Hex(token, sample.message)).toLowerCase(); }
          catch { return ""; }
        }));
        const matchedIndex = signatures.findIndex(signature => signature === sample.signature);
        if (matchedIndex >= 0) {
          const token = batch[matchedIndex];
          recombeePublicToken = token;
          recombeePublicTokenValidated = true;
          recombeeTokenCandidatesCache = [token, ...recombeeTokenCandidatesCache.filter(value => value !== token)];
          recombeeTokenCandidatesCachedAt = Date.now();
          recombeeTokenCandidatesExhaustive = true;
          return token;
        }
      }
    }
    return "";
  }

  async function waitForCharacterAuth(timeoutMs = 5000) {
    const started = Date.now();
    while (Date.now() - started < timeoutMs) {
      if (isJwt(capturedToken) || isGuest(capturedGuest)) return true;
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    return isJwt(capturedToken) || isGuest(capturedGuest);
  }

  async function checkCharacterAccessible(botId) {
    const hasAuth = await waitForCharacterAuth(5000);
    if (!hasAuth) {
      return {
        ok: false,
        status: "character-auth-not-ready",
        stage: "availability-preflight",
        reason: "This SpicyChat page has not exposed usable character API auth yet.",
        httpStatus: 0,
        availabilityNetworkAttempts: 0,
        availabilityConfirmed: false
      };
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
    try {
      const headers = { Accept: "application/json", "x-app-id": "spicychat" };
      if (isJwt(capturedToken) && capturedToken.length < MAX_TOKEN) headers.Authorization = `Bearer ${capturedToken}`;
      if (isGuest(capturedGuest)) headers["x-guest-userid"] = capturedGuest;
      const response = await nativeFetch(`${API_BASE}${encodeURIComponent(botId)}`, {
        method: "GET",
        credentials: "include",
        cache: "no-store",
        headers,
        signal: controller.signal
      });
      const httpStatus = Number(response?.status || 0);
      const retryAfterMs = responseRetryAfterMs(response);

      if (httpStatus === 404 || httpStatus === 410) {
        return {
          ok: false,
          status: "bot-not-found",
          stage: "availability-preflight",
          reason: `SpicyChat character API returned HTTP ${httpStatus}.`,
          httpStatus,
          availabilityNetworkAttempts: 1,
          availabilityConfirmed: true
        };
      }
      if (httpStatus === 401) {
        if (headers.Authorization) {
          capturedToken = "";
          capturedAt = 0;
          exposeCapturedAuthState();
        }
        return {
          ok: false,
          status: "character-auth-rejected",
          stage: "availability-preflight",
          reason: "SpicyChat rejected this page's current character API authentication (HTTP 401).",
          httpStatus,
          availabilityNetworkAttempts: 1,
          availabilityConfirmed: false
        };
      }
      if (httpStatus === 403) {
        return {
          ok: false,
          status: "character-restricted",
          stage: "availability-preflight",
          reason: "SpicyChat says this character is not accessible to the current account (HTTP 403).",
          httpStatus,
          availabilityNetworkAttempts: 1,
          availabilityConfirmed: false
        };
      }
      if (httpStatus === 429) {
        return {
          ok: false,
          status: "character-rate-limited",
          stage: "availability-preflight",
          reason: "SpicyChat rate-limited the character availability check.",
          httpStatus,
          availabilityNetworkAttempts: 1,
          availabilityConfirmed: false,
          retryable: true,
          retryAfterMs,
          throttleSignal: "429"
        };
      }
      if (!response?.ok) {
        const retryable = httpStatus >= 500 && httpStatus <= 599;
        return {
          ok: false,
          status: "character-api-failed",
          stage: "availability-preflight",
          reason: `SpicyChat character API returned HTTP ${httpStatus || "unknown"}.`,
          httpStatus,
          availabilityNetworkAttempts: 1,
          availabilityConfirmed: false,
          retryable,
          retryAfterMs,
          throttleSignal: retryable ? "5xx" : ""
        };
      }

      let data = null;
      try { data = await response.json(); } catch {}
      if (!data || typeof data !== "object") {
        return {
          ok: false,
          status: "character-api-invalid-response",
          stage: "availability-preflight",
          reason: "SpicyChat character API returned no readable character data.",
          httpStatus,
          availabilityNetworkAttempts: 1,
          availabilityConfirmed: false
        };
      }

      // HTTP 200 alone isn't always a live character. Some APIs return a
      // tombstone/removed object with 200; Recombee's cascadeCreate rating API
      // can independently accept an ID that no longer has a usable profile.
      // Never treat private/unlisted/unpublished flags as deletion: those are
      // different visibility states and may be accessible to their owners.
      const record = (data.character && typeof data.character === "object") ? data.character
        : (data.data?.character && typeof data.data.character === "object") ? data.data.character
        : (data.data && typeof data.data === "object") ? data.data : data;
      const terminalStatus = String(record.status || record.state || "").trim().toLowerCase();
      const errorCode = typeof data.error === "string" ? data.error
        : String(data.error?.code || data.code || "");
      const terminal = record.deleted === true || record.isDeleted === true ||
        record.is_deleted === true || !!record.deletedAt || !!record.deleted_at ||
        ["deleted", "removed", "not_found", "not-found"].includes(terminalStatus) ||
        /^(?:character[_-]?)?(?:not[_-]?found|deleted|removed)$/i.test(errorCode);
      if (terminal) return {
        ok: false,
        status: "bot-not-found",
        stage: "availability-preflight",
        reason: "SpicyChat character API returned an explicit deleted/removed record (HTTP 200).",
        httpStatus,
        availabilityNetworkAttempts: 1,
        availabilityConfirmed: true
      };

      return {
        ok: true,
        status: "available",
        stage: "availability-preflight",
        reason: "SpicyChat character API confirmed the bot is still accessible.",
        httpStatus,
        availabilityNetworkAttempts: 1,
        availabilityConfirmed: true
      };
    } catch (error) {
      return {
        ok: false,
        status: error?.name === "AbortError" ? "character-api-timeout" : "character-api-network-failure",
        stage: "availability-preflight",
        reason: clean(error?.message || error || "Character availability request failed."),
        httpStatus: 0,
        availabilityNetworkAttempts: 1,
        availabilityConfirmed: false,
        retryable: true,
        retryAfterMs: 0,
        throttleSignal: error?.name === "AbortError" ? "timeout" : "network"
      };
    } finally {
      clearTimeout(timer);
    }
  }

  async function recommendationWorkerReadiness(preferredToken = "") {
    collectPerformanceRecombeeSamples();
    const authReady = isJwt(capturedToken) || isGuest(capturedGuest);
    const userId = currentRecombeeUserId();
    const preferred = plausibleRecombeeToken(preferredToken);
    const signedSamples = recombeeSignedRequestSamples.length;
    const bootAgeMs = Math.max(0, Date.now() - recommendationWorkerBootAt);

    // The isolated-world cache only stores tokens after a successful Less Like.
    // Keep that fast path, but do not mark it as matching the *current* native
    // signature until we have actually checked it; SpicyChat can rotate the
    // public token between deployments.
    if (!recombeePublicToken && preferred) recombeePublicToken = preferred;

    let candidates = [...new Set([
      recombeePublicToken,
      preferred,
      ...recombeeTokenCandidatesCache
    ].map(plausibleRecombeeToken).filter(Boolean))];

    const waitingForNativeSample = !signedSamples && !preferred && !recombeePublicToken && bootAgeMs < RECOMBEE_DISCOVERY_FALLBACK_MS;

    // Once Home has emitted a genuine signed Recombee request the worker is
    // alive enough to accept a Less Like job. Do NOT spend another 12-18 seconds
    // making the prepare step rediscover the signing token. The actual feedback
    // path below performs exact offline signature validation before any ratings
    // POST is allowed to leave the page.
    if (!signedSamples && !waitingForNativeSample && !candidates.length) {
      try {
        const discovered = await discoverRecombeeTokenCandidates();
        candidates = [...new Set([...candidates, ...discovered].map(plausibleRecombeeToken).filter(Boolean))];
      } catch {}
    }

    // A cached token can be checked cheaply if a native signature is already
    // present. Failure here is harmless: the first feedback job will run the
    // exhaustive loaded-bundle scan rather than pausing the entire queue.
    if (signedSamples && candidates.length && !recombeePublicTokenValidated) {
      try { await identifyRecombeeTokenFromSignedRequests(candidates); } catch {}
    }

    const currentToken = plausibleRecombeeToken(recombeePublicToken);
    const cachedSuccessReady = !!preferred && currentToken === preferred;
    const validatedTokenReady = !!currentToken && recombeePublicTokenValidated;
    const candidateTokens = [...new Set(candidates.filter(plausibleRecombeeToken))];
    const nativeSignatureReady = signedSamples > 0;
    const fallbackCandidateReady = !signedSamples && !waitingForNativeSample && candidateTokens.length > 0;
    const recombeeReady = validatedTokenReady || cachedSuccessReady || nativeSignatureReady || fallbackCandidateReady;
    const ready = authReady && !!userId && recombeeReady;

    return {
      ok: ready,
      ready,
      status: ready
        ? "recommendation-worker-ready"
        : (waitingForNativeSample ? "recommendation-worker-waiting-native-signature" : "recommendation-worker-waiting"),
      bridgeReady: true,
      authReady,
      userReady: !!userId,
      recombeeReady,
      recombeeValidated: validatedTokenReady,
      candidateTokenCount: candidateTokens.length,
      nativeSignedSamples: signedSamples,
      workerBootAgeMs: bootAgeMs,
      tokenSource: validatedTokenReady
        ? "native-signed-request"
        : (cachedSuccessReady ? "cached-success-token" : (nativeSignatureReady ? "native-signature-observed" : (candidateTokens.length ? "bundle-candidates" : ""))),
      publicToken: (validatedTokenReady || cachedSuccessReady) ? currentToken : ""
    };
  }

  async function postRecombeeFeedback(botId, userId, mode, preferredToken = "") {
    // Only explicit recommendation preferences may reach this write endpoint.
    if (mode !== "more-like" && mode !== "less-like" && mode !== "dislike") return { ok: false, status: "invalid-feedback-mode", requestSent: false };
    const ratingValue = mode === "more-like" ? 1 : -1;
    const preferred = plausibleRecombeeToken(preferredToken);
    collectPerformanceRecombeeSamples();
    const hasNativeSignature = recombeeSignedRequestSamples.length > 0;
    let discovered = [];
    let discoveredFallbackLoaded = false;
    let initial = [...new Set([
      recombeePublicToken,
      preferred,
      ...recombeeTokenCandidatesCache
    ].map(plausibleRecombeeToken).filter(Boolean))];

    let observedToken = "";

    if (hasNativeSignature) {
      // Never fall back to network-probing alternate candidates after a native
      // signature exists. Either we identify its exact key offline or we send
      // nothing.
      discoveredFallbackLoaded = true;
      // Current SpicyChat Home has already proved exactly how its Recombee
      // requests are signed. First check anything we already know, then scan
      // *all loaded same-origin JS bundles* (including modulepreload resources
      // reported as initiatorType "other") and validate token-looking literals
      // against that native signature. No unverified candidate is ever probed
      // against /ratings/ in this mode.
      if (initial.length) observedToken = await identifyRecombeeTokenFromSignedRequests(initial);
      if (!observedToken) {
        discovered = await discoverRecombeeTokenCandidates({
          exhaustive: true,
          force: !recombeeTokenCandidatesExhaustive
        });
        discoveredFallbackLoaded = true;
        observedToken = await identifyRecombeeTokenFromSignedRequests(discovered);
      }

      if (!observedToken) {
        return {
          ok: false,
          status: "recombee-token-not-validated",
          stage: "token-discovery",
          reason: "SpicyChat made a signed Recombee request, but no loaded-bundle token reproduced its signature. No ratings request was sent.",
          characterId: botId,
          httpStatus: 0,
          attempts: 0,
          networkAttempts: 0,
          requestSent: false,
          nativeSignedSamples: recombeeSignedRequestSamples.length,
          candidateTokenCount: recombeeTokenCandidatesCache.length
        };
      }
    } else {
      // Legacy/fallback path for a page that never emits a native recommendation
      // request. A previously successful token is tried first; otherwise retain
      // the old bounded candidate behavior.
      if (!initial.length) {
        discovered = await discoverRecombeeTokenCandidates();
        discoveredFallbackLoaded = true;
        initial = [...new Set(discovered.map(plausibleRecombeeToken).filter(Boolean))];
      }
      if (!initial.length) {
        return {
          ok: false,
          status: "recombee-token-not-found",
          stage: "token-discovery",
          reason: "No SpicyChat Recombee public-token candidate was found.",
          characterId: botId,
          httpStatus: 0,
          attempts: 0,
          networkAttempts: 0,
          requestSent: false
        };
      }
    }

    let ordered = hasNativeSignature
      ? [observedToken]
      : [...new Set([recombeePublicToken, preferred, ...initial].filter(Boolean))];
    let lastStatus = 0;
    let lastReason = "";
    let attempts = 0;
    let networkAttempts = 0;
    let index = 0;

    while (index < ordered.length || !discoveredFallbackLoaded) {
      if (index >= ordered.length && !discoveredFallbackLoaded) {
        discovered = await discoverRecombeeTokenCandidates();
        discoveredFallbackLoaded = true;
        if (!observedToken) observedToken = await identifyRecombeeTokenFromSignedRequests(discovered);
        ordered = [...new Set([...ordered, observedToken, ...discovered].filter(Boolean))].slice(0, 12);
        if (index >= ordered.length) break;
      }

      const token = ordered[index++];
      if (!token || attempts >= 12) break;
      attempts++;
      const timestamp = Math.floor(Date.now() / 1000);
      const signedPath = `/spicychat-prod/ratings/?frontend_timestamp=${timestamp}`;
      let signature = "";
      try {
        signature = await hmacSha1Hex(token, signedPath);
      } catch {
        return {
          ok: false,
          status: "recombee-signing-unavailable",
          stage: "signing",
          reason: "Browser HMAC-SHA1 signing was unavailable.",
          characterId: botId,
          httpStatus: 0,
          attempts,
          networkAttempts,
          requestSent: networkAttempts > 0
        };
      }

      const url = `https://client-rapi-ca-east.recombee.com${signedPath}&frontend_sign=${signature}`;
      try {
        networkAttempts++;
        const response = await nativeFetch(url, {
          method: "POST",
          headers: { Accept: "application/json", "Content-Type": "application/json" },
          body: JSON.stringify({ userId, itemId: botId, rating: ratingValue, cascadeCreate: true })
        });
        lastStatus = Number(response.status || 0);

        if (response.ok) {
          recombeePublicToken = token;
          recombeePublicTokenValidated = true;
          recombeeTokenCandidatesCache = [token, ...recombeeTokenCandidatesCache.filter(value => value !== token)];
          recombeeTokenCandidatesCachedAt = Date.now();
          return {
            ok: true,
            status: mode === "more-like" ? "more-liked" : "less-liked",
            stage: "response",
            reason: "Matching Recombee rating request returned 2xx.",
            characterId: botId,
            httpStatus: lastStatus,
            attempts,
            networkAttempts,
            requestSent: true,
            publicToken: token,
            tokenSource: token === observedToken ? "observed-native-signature" : (token === preferred ? "cached-extension-token" : "bundle-candidate")
          };
        }

        let responseText = "";
        try { responseText = String(await response.text()); } catch {}
        lastReason = responseText.slice(0, 300);
        const retryAfterMs = responseRetryAfterMs(response);

        // A 401/403 is an authentication or signed-context failure, not a
        // signal to try more guessed public tokens against the same account.
        // A failed preflight may not reach the POST; either way, stop this job
        // and require a fresh worker/session check before any next attempt.
        if (lastStatus === 401 || lastStatus === 403) {
          if (token === recombeePublicToken) {
            recombeePublicTokenValidated = false;
          }
          return {
            ok: false,
            status: "recombee-auth-rejected",
            stage: "rating-auth",
            reason: `The recommendation rating was rejected by the current signed context (HTTP ${lastStatus}). No other token was tried.`,
            characterId: botId,
            httpStatus: lastStatus,
            attempts,
            networkAttempts,
            requestSent: true,
            ratingConfirmed: false,
            retryable: false,
            authRejected: true
          };
        }

        if (lastStatus === 429) {
          return {
            ok: false,
            status: "recombee-rate-limited",
            stage: "response",
            reason: lastReason || "Recombee rate-limited the rating request.",
            characterId: botId,
            httpStatus: lastStatus,
            attempts,
            networkAttempts,
            requestSent: true,
            retryable: true,
            retryAfterMs,
            throttleSignal: "429"
          };
        }

        if (lastStatus >= 500 && lastStatus <= 599) {
          return {
            ok: false,
            status: "recombee-server-error",
            stage: "response",
            reason: lastReason || `Recombee returned HTTP ${lastStatus}.`,
            characterId: botId,
            httpStatus: lastStatus,
            attempts,
            networkAttempts,
            requestSent: true,
            retryable: true,
            retryAfterMs,
            throttleSignal: "5xx"
          };
        }

        const unavailable =
          [404, 410].includes(lastStatus) ||
          /(?:item|character).{0,40}(?:not found|does not exist|unknown)|not found.{0,40}(?:item|character)/i.test(responseText);

        if (unavailable) {
          return {
            ok: false,
            status: "bot-not-found",
            stage: "response",
            reason: lastReason || `Recombee returned HTTP ${lastStatus} for this character ID.`,
            characterId: botId,
            httpStatus: lastStatus,
            attempts,
            networkAttempts,
            requestSent: true
          };
        }

        if (token === recombeePublicToken) {
          recombeePublicToken = "";
          recombeePublicTokenValidated = false;
        }
      } catch (error) {
        lastReason = String(error?.message || error || "").slice(0, 300);
        // A transport failure says nothing about token validity. Keep the
        // already-validated token cached for a later explicit/manual retry.
        // Once a ratings POST may have left the browser, a fetch exception is
        // ambiguous: retrying with another token could create duplicate -1
        // ratings. Record the failure and let the user explicitly retry it.
        return {
          ok: false,
          status: "recombee-network-error",
          stage: "request",
          reason: lastReason || "The Recombee rating request failed after it may have been sent.",
          characterId: botId,
          httpStatus: 0,
          attempts,
          networkAttempts,
          requestSent: true,
          retryable: false,
          retryAfterMs: 0,
          throttleSignal: "network",
          networkAmbiguous: true
        };
      }
    }

    return {
      ok: false,
      status: "recombee-request-failed",
      stage: "request",
      reason: lastReason || "No signed negative-rating request completed successfully.",
      characterId: botId,
      httpStatus: lastStatus,
      attempts,
      networkAttempts,
      requestSent: networkAttempts > 0
    };
  }

  window.addEventListener(RECOMMENDATION_WORKER_PROBE_REQUEST_EVENT, event => {
    const detail = event?.detail || {};
    const requestId = clean(detail.requestId);
    recommendationWorkerReadiness(detail.preferredRecombeeToken).then(result => {
      try {
        window.dispatchEvent(new CustomEvent(RECOMMENDATION_WORKER_PROBE_RESPONSE_EVENT, {
          detail: { requestId, ...result }
        }));
      } catch {}
    }).catch(error => {
      try {
        window.dispatchEvent(new CustomEvent(RECOMMENDATION_WORKER_PROBE_RESPONSE_EVENT, {
          detail: {
            requestId, ok: false, ready: false, status: "recommendation-worker-probe-error",
            reason: clean(error?.message || error)
          }
        }));
      } catch {}
    });
  });

  // Native one-star chat rating emits a second event that Less Like does NOT.
  // Sending only the recommendation rating and changing its result label is not Dislike.
  async function postNativeCharacterRatingEvent(botId) {
    const headers = {
      Accept: "application/json", "Content-Type": "application/json",
      "x-app-id": "spicychat", "x-platform": "WEB", "x-platform-os": "DESKTOP"
    };
    const appVersion = clean(capturedAppVersion || document.querySelector('meta[name="app-version"]')?.content);
    if (appVersion) headers["x-app-version"] = appVersion;
    if (capturedCountry) headers["x-country"] = capturedCountry;
    if (isGuest(capturedGuest)) headers["x-guest-userid"] = capturedGuest;
    // The captured native characterRating event uses site/app identity headers;
    // avoid adding an Authorization header not observed on that request.
    try {
      const response = await nativeFetch("https://prod.nd-api.com/event", {
        method: "POST", credentials: "include", cache: "no-store", headers,
        // A background rating has no known conversation length. Never invent one.
        body: JSON.stringify({ event_name: "characterRating", character_id: botId, rating: 1, conversation_length: 0 })
      });
      return { ok: response.ok, httpStatus: Number(response.status || 0),
        status: response.ok ? "disliked" : "dislike-event-failed" };
    } catch {
      return { ok: false, httpStatus: 0, status: "dislike-event-unconfirmed" };
    }
  }

  window.addEventListener(FEEDBACK_REQUEST_EVENT, async event => {
    const detail = event?.detail || {};
    if (!active) return;
    const requestId = clean(detail.requestId);
    const botId = clean(detail.botId).toLowerCase();
    const mode = clean(detail.mode).toLowerCase();
    if (!requestId || !/^[0-9a-f]{8}-[0-9a-f-]{20,}$/i.test(botId) || !["less-like", "dislike", "more-like"].includes(mode)) return;

    const started = Date.now();
    let coalesced = false;
    const flightKey = `${mode}:${botId}`;
    let work = recombeeFeedbackInFlight.get(flightKey) || null;
    if (work) {
      coalesced = true;
    } else {
      work = (async () => {
        const availabilityStartedAt = Date.now();
        const availability = await checkCharacterAccessible(botId);
        const availabilityMs = Math.max(0, Date.now() - availabilityStartedAt);
        if (!availability?.ok) {
          return {
            ...availability,
            characterId: botId,
            attempts: 0,
            networkAttempts: 0,
            requestSent: false,
            availabilityMs,
            availabilityHttpStatus: Number(availability?.httpStatus || 0),
            userLookupMs: 0,
            ratingMs: 0,
            ratingHttpStatus: 0
          };
        }

        const eventOnly = mode === "dislike" && detail.eventOnly === true;
        const userLookupStartedAt = Date.now();
        const userId = eventOnly ? "" : currentRecombeeUserId();
        const userLookupMs = Math.max(0, Date.now() - userLookupStartedAt);
        if (!eventOnly && !userId) {
          return {
            ok: false, status: "recombee-user-not-found", stage: "user-discovery",
            reason: "No SpicyChat/Recombee user ID was available in this page context.",
            httpStatus: availability.httpStatus || 0, attempts: 0, networkAttempts: 0,
            availabilityNetworkAttempts: Number(availability.availabilityNetworkAttempts || 0),
            availabilityConfirmed: true, requestSent: false, characterId: botId,
            availabilityMs, availabilityHttpStatus: Number(availability?.httpStatus || 0),
            userLookupMs, ratingMs: 0, ratingHttpStatus: 0
          };
        }
        const ratingStartedAt = Date.now();
        let result = eventOnly ? { ok: true, status: "less-liked", requestSent: false, networkAttempts: 0, httpStatus: 0 }
          : await postRecombeeFeedback(botId, userId, mode, detail.preferredRecombeeToken);
        const ratingHttpStatus = Number(result?.httpStatus || 0);
        if (mode === "dislike" && result?.ok && result?.status === "less-liked") {
          const eventResult = await postNativeCharacterRatingEvent(botId);
          result = eventResult.ok
            ? { ...result, ok: true, status: "disliked", nativeEventConfirmed: true,
                eventHttpStatus: eventResult.httpStatus, ratingHttpStatus,
                reason: "Negative rating and native characterRating event both succeeded." }
            : { ...result, ok: false, status: "dislike-event-pending", nativeEventConfirmed: false,
                eventHttpStatus: eventResult.httpStatus, ratingHttpStatus,
                ratingSubmitted: true, stage: "character-rating-event",
                reason: "Recommendation rating succeeded, but the native Dislike event was not confirmed. Retry will send only the missing event." };
        }
        const ratingMs = Math.max(0, Date.now() - ratingStartedAt);
        return {
          ...result,
          availabilityNetworkAttempts: Number(availability.availabilityNetworkAttempts || 0),
          availabilityConfirmed: true,
          availabilityMs,
          availabilityHttpStatus: Number(availability?.httpStatus || 0),
          userLookupMs,
          ratingMs,
          ratingHttpStatus: Number(result?.ratingHttpStatus ?? result?.httpStatus ?? 0),
          nativeEventConfirmed: result?.nativeEventConfirmed === true,
          eventHttpStatus: Number(result?.eventHttpStatus || 0),
          ratingSubmitted: result?.ratingSubmitted === true
        };
      })();
      recombeeFeedbackInFlight.set(flightKey, work);
    }

    let result;
    try {
      result = await work;
    } finally {
      if (!coalesced && recombeeFeedbackInFlight.get(flightKey) === work) recombeeFeedbackInFlight.delete(flightKey);
    }

    feedbackSend({
      requestId,
      ok: !!result?.ok,
      status: result?.status || "recombee-request-failed",
      mode,
      botId,
      httpStatus: Number(result?.httpStatus || 0),
      tokenAttempts: Number(result?.attempts || 0),
      networkAttempts: Number(result?.networkAttempts || 0),
      requestSent: !!result?.requestSent,
      availabilityNetworkAttempts: Number(result?.availabilityNetworkAttempts || 0),
      availabilityConfirmed: !!result?.availabilityConfirmed,
      stage: clean(result?.stage || ""),
      reason: clean(result?.reason || ""),
      characterId: clean(result?.characterId || botId),
      publicToken: plausibleRecombeeToken(result?.publicToken || ""),
      tokenSource: clean(result?.tokenSource || ""),
      availabilityMs: Number(result?.availabilityMs || 0),
      availabilityHttpStatus: Number(result?.availabilityHttpStatus || 0),
      userLookupMs: Number(result?.userLookupMs || 0),
      ratingMs: Number(result?.ratingMs || 0),
      ratingHttpStatus: Number(result?.ratingHttpStatus || 0),
      nativeEventConfirmed: result?.nativeEventConfirmed === true,
      eventHttpStatus: Number(result?.eventHttpStatus || 0),
      ratingSubmitted: result?.ratingSubmitted === true,
      retryable: !!result?.retryable,
      retryAfterMs: Math.max(0, Number(result?.retryAfterMs || 0) || 0),
      throttleSignal: clean(result?.throttleSignal || ""),
      networkAmbiguous: !!result?.networkAmbiguous,
      elapsedMs: Date.now() - started,
      coalesced,
      executor: "direct-recombee-api"
    });
  });

  try {
    exposeCapturedAuthState();
    setRootAttribute("data-ds-chat-history-main-seq", String(nativeHistoryRequestSeq));
    setRootAttribute("data-ds-chat-history-main-response-seq", String(nativeHistoryResponseSeq));
    setRootAttribute("data-ds-chat-history-main-response-request-seq", "0");
    setRootAttribute("data-ds-chat-history-main-response-status", "0");
    setRootAttribute("data-ds-chat-history-main-response-at", "0");
    setRootAttribute("data-ds-chat-history-main-response-ms", "0");
    setRootAttribute("data-ds-chat-history-main-successes", String(nativeHistorySuccesses));
    setRootAttribute("data-ds-chat-history-main-auth-401s", String(nativeHistoryAuth401s));
    setRootAttribute("data-ds-card-token-json-reads", "1");
    setRootAttribute("data-ds-chat-history-ack", "1");
    setRootAttribute("data-ds-card-token-main-bridge", "2");
    window.dispatchEvent(new CustomEvent("ds-qol-card-token-bridge-ready-v2", {
      detail: { capturedAuth: !!capturedToken, capturedAt }
    }));
  } catch {}
})();

}
