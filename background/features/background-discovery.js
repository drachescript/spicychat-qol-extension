"use strict";

// Feature-owned background helpers: discovery. Full QoL and Custom use the same source.

function normalizeRandomChatId(value) {
  const id = String(value || "").trim().toLowerCase();
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id) ? id : "";
}

function secureBackgroundRandomInt(maxExclusive) {
  const max = Math.floor(Number(maxExclusive) || 0);
  if (max <= 1) return 0;
  try {
    const limit = Math.floor(0x100000000 / max) * max;
    const values = new Uint32Array(1);
    do { crypto.getRandomValues(values); } while (values[0] >= limit);
    return values[0] % max;
  } catch {
    return Math.floor(Math.random() * max);
  }
}

function shuffleBackgroundRandom(items) {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = secureBackgroundRandomInt(i + 1);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

function randomChatDocument(doc) {
  const id = normalizeRandomChatId(doc?.character_id);
  if (!id) return null;
  return {
    id,
    name: String(doc?.name || doc?.title || "").trim().slice(0, 180),
    creator: String(doc?.creator_username || "").trim().slice(0, 180),
    tags: Array.isArray(doc?.tags) ? doc.tags.map(tag => String(tag || "").trim()).filter(Boolean).slice(0, 80) : [],
    avatarUrl: String(doc?.avatar_url || "").trim(),
    isNsfw: doc?.is_nsfw === true,
    nsfwKnown: typeof doc?.is_nsfw === "boolean",
    tagsKnown: Array.isArray(doc?.tags),
    ...(typeof doc?.definition_size_category==="string"?{definitionSizeCategory:doc.definition_size_category.slice(0,32)}:{}),
    ...(typeof doc?.greeting==="string"?{greeting:doc.greeting.slice(0,1800)}:{}),
    ...(doc?.visibility==="public"&&doc?.definition_public===true&&typeof (doc?.personality??doc?.persona)==="string"?{personality:(doc.personality??doc.persona).slice(0,2500)}:{}),
    ...(doc?.visibility==="public"&&doc?.definition_public===true&&typeof doc?.scenario==="string"?{scenario:doc.scenario.slice(0,1800)}:{}),
    ...(typeof doc?.title === "string" ? {title:doc.title.slice(0,2000)} : {}),
    ...(typeof (doc?.description ?? doc?.short_description ?? doc?.shortDescription) === "string" ? {description:(doc.description ?? doc.short_description ?? doc.shortDescription).slice(0,1800)} : {}),
    href: `https://spicychat.ai/chat/${id}`
  };
}

function randomChatHomeQueryFromUrl(rawUrl) {
  let q = "*";
  try {
    const url = new URL(String(rawUrl || "https://spicychat.ai/"));
    for (const [key, value] of url.searchParams.entries()) {
      if (/\[query\]$/i.test(key) && String(value || "").trim()) {
        q = String(value).trim().slice(0, 250);
        break;
      }
    }
  } catch {}
  return q || "*";
}

async function typesenseMultiSearch(searches, timeoutMs = 8000, apiKey = EXACT_MESSAGE_TYPESENSE_KEY, diagnosticFeature = "typesense") {
  const controller = new AbortController();
  const network = qolBackgroundNetworkStart(diagnosticFeature, "POST", EXACT_MESSAGE_TYPESENSE_URL, { searches: Array.isArray(searches) ? searches.length : 0 });
  const timeout = setTimeout(() => controller.abort(), Math.max(1000, Number(timeoutMs) || 8000));
  try {
    const response = await fetch(EXACT_MESSAGE_TYPESENSE_URL, {
      method: "POST",
      cache: "no-store",
      credentials: "omit",
      signal: controller.signal,
      headers: {
        "Accept": "application/json",
        "Content-Type": "text/plain",
        "X-TYPESENSE-API-KEY": String(apiKey || EXACT_MESSAGE_TYPESENSE_KEY)
      },
      body: JSON.stringify({ searches })
    });
    if (!response.ok) {
      qolBackgroundNetworkEnd(network, { status: response.status, ok: false, outcome: "http" });
      return { ok: false, status: response.status, error: `Typesense returned HTTP ${response.status}.` };
    }
    const data = await response.json();
    qolBackgroundNetworkEnd(network, { status: response.status, ok: true, outcome: "success" });
    return { ok: true, data };
  } catch (error) {
    qolBackgroundNetworkEnd(network, { status: 0, ok: false, outcome: error?.name === "AbortError" ? "timeout" : "network-error" });
    return { ok: false, status: error?.name === "AbortError" ? "timeout" : "network-error", error: error?.message || String(error) };
  } finally {
    clearTimeout(timeout);
  }
}

async function getLorebookTypesenseConfig({ force = false } = {}) {
  const now = Date.now();
  const cached = lorebookTypesenseConfigCache;
  if (!force && cached?.lorebookKey && cached?.entryKey && now - Number(cached.fetchedAt || 0) < LOREBOOK_TYPESENSE_CONFIG_TTL_MS) {
    return { ok: true, ...cached, cached: true };
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10000);
  const network = qolBackgroundNetworkStart("lorebook-status", "GET", SPICYCHAT_APPLICATION_CONFIG_URL, { purpose: "typesense-config" });
  try {
    const response = await fetch(SPICYCHAT_APPLICATION_CONFIG_URL, {
      method: "GET",
      cache: "no-store",
      credentials: "omit",
      signal: controller.signal,
      headers: {
        "Accept": "application/json",
        "x-app-id": "spicychat",
        "x-guest-userid": LOREBOOK_CONFIG_GUEST_ID,
        "x-country": "US",
        "x-platform": "WEB",
        "x-platform-os": "DESKTOP"
      }
    });
    if (!response.ok) {
      qolBackgroundNetworkEnd(network, { status: response.status, ok: false, outcome: "http" });
      throw new Error(`SpicyChat application config returned HTTP ${response.status}.`);
    }
    const payload = await response.json();
    qolBackgroundNetworkEnd(network, { status: response.status, ok: true, outcome: "success" });
    const config = payload?.typesenseConfig && typeof payload.typesenseConfig === "object" ? payload.typesenseConfig : {};
    const next = {
      fetchedAt: now,
      lorebookKey: String(config.apiKeyLorebook || "").trim(),
      entryKey: String(config.apiKeyLorebookEntries || "").trim(),
      lorebookCollection: String(config.collectionNameLorebook || PUBLIC_LOREBOOK_TYPESENSE_COLLECTION).trim() || PUBLIC_LOREBOOK_TYPESENSE_COLLECTION,
      entryCollection: String(config.collectionNameLorebookEntries || PUBLIC_LOREBOOK_ENTRY_TYPESENSE_COLLECTION).trim() || PUBLIC_LOREBOOK_ENTRY_TYPESENSE_COLLECTION
    };
    if (!next.lorebookKey) throw new Error("SpicyChat application config did not provide apiKeyLorebook.");
    lorebookTypesenseConfigCache = next;
    return { ok: true, ...next, cached: false };
  } catch (error) {
    if (network) qolBackgroundNetworkEnd(network, { status: 0, ok: false, outcome: error?.name === "AbortError" ? "timeout" : "error" });
    if (cached?.lorebookKey) {
      return { ok: true, ...cached, cached: true, stale: true, warning: error?.message || String(error) };
    }
    return {
      ok: false,
      status: error?.name === "AbortError" ? "timeout" : "config-error",
      error: error?.message || String(error)
    };
  } finally {
    clearTimeout(timeout);
  }
}

function normalizePublicLorebookId(value) {
  const id = String(value || "").trim().toLowerCase();
  return /^[0-9a-f]{8}-[0-9a-f-]{20,}$/i.test(id) ? id : "";
}

function cleanPublicLorebookList(value) {
  const raw = Array.isArray(value) ? value : (typeof value === "string" ? value.split(/[,;|]/g) : []);
  return [...new Set(raw.map(item => String(item || "").replace(/\s+/g, " ").trim()).filter(Boolean))];
}

function publicLorebookIndexDocument(doc) {
  if (!doc || typeof doc !== "object") return null;
  const id = normalizePublicLorebookId(doc.lorebook_id || doc.lorebookId || doc.id);
  if (!id) return null;
  return {
    id,
    name: String(doc.name || doc.title || "").replace(/\s+/g, " ").trim().slice(0, 300),
    description: String(doc.description || "").replace(/\s+/g, " ").trim().slice(0, 8000),
    creator: String(doc.creator_username || doc.creatorUsername || "").replace(/\s+/g, " ").trim().slice(0, 300),
    creatorId: String(doc.creator_user_id || doc.creatorUserId || "").trim(),
    image: String(doc.avatar_url || doc.avatarUrl || doc.image || "").trim().slice(0, 3000),
    tags: cleanPublicLorebookList(doc.tags).slice(0, 120),
    visibility: String(doc.visibility || "").trim().slice(0, 80),
    status: String(doc.status || "").trim().slice(0, 80),
    entryCount: Math.max(0, Number(doc.num_entries ?? doc.numEntries ?? doc.entries_count ?? 0) || 0),
    version: Math.max(0, Number(doc.version || 0) || 0),
    numAttachedCharacters: Math.max(0, Number(doc.numAttachedCharacters ?? doc.num_attached_characters ?? 0) || 0),
    createdAt: String(doc.createdAt || doc.created_at || "").trim(),
    updatedAt: String(doc.updatedAt || doc.updated_at || "").trim(),
    isNsfw: doc.is_nsfw === true || doc.isNsfw === true,
    avatarIsNsfw: doc.avatar_is_nsfw === true || doc.avatarIsNsfw === true,
    profileUrl: `https://spicychat.ai/lorebook/${id}`
  };
}

async function checkPublicLorebookIndexBatch(message) {
  const ids = [...new Set((Array.isArray(message?.ids) ? message.ids : [])
    .map(normalizePublicLorebookId)
    .filter(Boolean))].slice(0, 60);
  if (!ids.length) return { ok: true, results: [] };

  const config = await getLorebookTypesenseConfig();
  if (!config?.ok || !config.lorebookKey) {
    return { ok: false, status: config?.status || "config-error", error: config?.error || "Could not load the current public Lorebook search key." };
  }

  const searches = ids.map(id => ({
    collection: config.lorebookCollection || PUBLIC_LOREBOOK_TYPESENSE_COLLECTION,
    q: "*",
    query_by: PUBLIC_LOREBOOK_TYPESENSE_QUERY_BY,
    filter_by: `lorebook_id:=${id}`,
    per_page: 1
  }));
  const response = await typesenseMultiSearch(searches, 10000, config.lorebookKey, "lorebook-status");
  if (!response.ok) return response;
  const buckets = Array.isArray(response.data?.results) ? response.data.results : [];
  const results = [];
  for (let index = 0; index < ids.length; index += 1) {
    const requestedId = ids[index];
    const bucket = buckets[index];
    if (bucket?.error) {
      results.push({ id: requestedId, found: false, meta: null, error: String(bucket.error || "Typesense query failed.") });
      continue;
    }
    const doc = bucket?.hits?.[0]?.document;
    const meta = publicLorebookIndexDocument(doc);
    results.push({ id: requestedId, found: !!meta, meta: meta || null });
  }
  return {
    ok: true,
    results,
    source: `typesense:${config.lorebookCollection || PUBLIC_LOREBOOK_TYPESENSE_COLLECTION}`,
    configCached: !!config.cached
  };
}

function normalizePublicLorebookEntry(doc) {
  if (!doc || typeof doc !== "object") return null;
  const id = String(doc.id || doc.entry_id || doc.entryId || "").trim();
  const keywords = cleanPublicLorebookList(doc.keywords || doc.keys || doc.keywords_list || []);
  const secondaryKeywords = cleanPublicLorebookList(doc.secondaryKeywords || doc.secondary_keywords || doc.secondary_keys || []);
  const numberOrNull = value => {
    if (value === null || value === undefined || value === "") return null;
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  };
  return {
    id,
    name: String(doc.name || doc.title || "").replace(/\s+/g, " ").trim().slice(0, 500),
    keywords,
    secondaryKeywords,
    content: String(doc.content || doc.text || ""),
    version: doc.version ?? "",
    createdAt: String(doc.createdAt || doc.created_at || "").trim(),
    updatedAt: String(doc.updatedAt || doc.updated_at || "").trim(),
    priority: numberOrNull(doc.priority ?? doc.sortPriority ?? doc.sort_priority),
    sortPriority: numberOrNull(doc.sortPriority ?? doc.sort_priority ?? doc.priority),
    status: String(doc.status || "").trim().slice(0, 120),
    enabled: doc.enabled !== false,
    constant: doc.constant === true,
    selective: doc.selective === true,
    caseSensitive: doc.caseSensitive === true || doc.case_sensitive === true,
    probability: numberOrNull(doc.probability),
    depth: numberOrNull(doc.depth),
    role: String(doc.role || doc.position || "").trim().slice(0, 120),
    isNsfw: doc.is_nsfw === true || doc.isNsfw === true
  };
}

async function fetchPublicLorebookRecovery(message) {
  const lorebookId = normalizePublicLorebookId(message?.lorebookId);
  if (!lorebookId) return { ok: false, status: "invalid-id", error: "Missing or invalid Lorebook UUID." };
  const expectedCount = Math.max(0, Number(message?.expectedCount || 0) || 0);

  const config = await getLorebookTypesenseConfig();
  if (!config?.ok || !config.entryKey) {
    return { ok: false, status: config?.status || "config-error", error: config?.error || "Could not load the current public Lorebook-entry search key." };
  }

  const pageSize = 250;
  const maxPages = 100;
  const filterFields = ["lorebook_id", "lorebookId"];
  const queryFields = [PUBLIC_LOREBOOK_ENTRY_TYPESENSE_QUERY_BY, "name"];
  let lastError = "";
  let emptySuccess = null;

  for (const filterField of filterFields) {
    for (const queryBy of queryFields) {
      const entries = [];
      let found = null;
      let complete = false;
      let failed = false;

      for (let page = 1; page <= maxPages; page += 1) {
        const search = {
          collection: config.entryCollection || PUBLIC_LOREBOOK_ENTRY_TYPESENSE_COLLECTION,
          q: "*",
          query_by: queryBy,
          page,
          per_page: pageSize,
          filter_by: `${filterField}:=${lorebookId}`
        };
        const response = await typesenseMultiSearch([search], 12000, config.entryKey, "lorebook-recovery");
        if (!response?.ok) {
          lastError = response?.error || `Public Lorebook-entry search failed (${response?.status || "unknown"}).`;
          failed = true;
          break;
        }

        const bucket = Array.isArray(response.data?.results) ? response.data.results[0] : null;
        if (bucket?.error) {
          lastError = String(bucket.error || "Public Lorebook-entry query failed.");
          failed = true;
          break;
        }

        if (found === null && Number.isFinite(Number(bucket?.found))) found = Math.max(0, Number(bucket.found));
        const docs = Array.isArray(bucket?.hits) ? bucket.hits.map(hit => hit?.document).filter(Boolean) : [];
        for (const doc of docs) {
          const normalized = normalizePublicLorebookEntry(doc);
          if (normalized) entries.push(normalized);
        }

        if (docs.length < pageSize || (found !== null && entries.length >= found)) {
          complete = true;
          break;
        }
      }

      if (failed) continue;
      if (!complete) {
        lastError = `Public Lorebook-entry recovery exceeded ${maxPages * pageSize} entries before completing.`;
        continue;
      }

      // Typesense can respond successfully while returning only part of the
      // indexed entries or omitting their actual text. Such a result is NOT a
      // restorable Lorebook copy; leave the previous copy untouched.
      const reported = found === null ? entries.length : found;
      if (entries.length && (entries.length < reported || entries.length < expectedCount || entries.some(entry => !String(entry.content || "").trim()))) {
        lastError = `Incomplete Lorebook recovery: ${entries.length} entry records, ${reported} indexed, ${expectedCount} expected; some content may be missing. Old copy preserved.`;
        continue;
      }
      const result = {
        ok: true,
        lorebookId,
        entries,
        found: reported,
        complete: true,
        source: `typesense:${config.entryCollection || PUBLIC_LOREBOOK_ENTRY_TYPESENSE_COLLECTION}`,
        filterField,
        queryBy
      };
      if (entries.length) return result;
      if (!emptySuccess) emptySuccess = result;
    }
  }

  if (emptySuccess) {
    if (expectedCount > 0) {
      return {
        ok: false,
        status: "empty-recovery",
        error: `Public index reports ${expectedCount} entr${expectedCount === 1 ? "y" : "ies"}, but the public entry collection returned none. The previous recovery copy was kept.`,
        source: emptySuccess.source
      };
    }
    return emptySuccess;
  }

  return {
    ok: false,
    status: "entry-query-failed",
    error: lastError || "Public Lorebook-entry recovery produced no usable result."
  };
}

async function runLorebookStatusHelperCheck(message) {
  const lorebookId = normalizePublicLorebookId(message?.lorebookId);
  if (!lorebookId) return { ok: false, status: "unknown", httpStatus: 0, reason: "Missing or invalid Lorebook UUID." };

  const forceOwnHelper = !!message?.forceOwnHelper;
  const worker = await prepareBotStatusWorker({ forceOwnHelper });
  const tabId = Number(worker?.tabId || 0);
  if (!tabId) return { ok: false, status: "unknown", httpStatus: 0, reason: "Could not create or reuse the signed-in Lorebook Status helper." };

  let response = await runTrackedBotStatusRequest(() => withBackgroundJob("bot-status", {
    ownerTabId: tabId,
    detail: `lorebook:${lorebookId}`,
    maxHoldMs: 28000
  }, async () => {
    const result = await tabsSendMessageWithTimeout(tabId, { type: "DS_LOREBOOK_STATUS_API_CHECK", lorebookId }, 24000);
    if (result?.__dsTimeout) return { ok: false, status: "unknown", httpStatus: 0, reason: "Lorebook Status helper timed out during the authenticated recovery-copy request.", recoveryAttempted: true };
    return result;
  }));

  if (!message?.keepHelper) await releaseBotStatusWorker({ reason: "lorebook-status-normal-release" });
  return response || { ok: false, status: "unknown", httpStatus: 0, reason: "Lorebook Status helper returned no response." };
}

// Bounded public catalog queries. No user IDs, bot histories or private evidence.
const dsqTopicSamples=new Map();let dsqTopicFlight=null,dsqTopicLast=0;
async function dsqForYouTopicCandidates(input,batch=1){
  batch=Math.min(8,Math.max(1,Math.floor(Number(batch)||1)));
  if(!Array.isArray(input)||input.length<1||input.length>4||input.some(t=>typeof t!=='string'||t.length>80||!/^\p{L}[\p{L}\p{N} ]*$/u.test(t)))return {ok:false,status:'invalid-topic'};
  const topics=[...new Set(input)],signature=JSON.stringify([topics,batch]);
  const cached=dsqTopicSamples.get(signature);if(cached&&Date.now()-cached.at<300000)return cached.value;
  if(dsqTopicFlight?.signature===signature)return dsqTopicFlight.promise;
  if(dsqTopicFlight||Date.now()-dsqTopicLast<5000)return {ok:false,status:'cooldown'};
  dsqTopicLast=Date.now();
  const promise=(async()=>{
    const result=await typesenseMultiSearch(topics.map(q=>({collection:EXACT_MESSAGE_TYPESENSE_COLLECTION,q,query_by:EXACT_MESSAGE_TYPESENSE_QUERY_BY,filter_by:'application_ids:spicychat && tags:![Step-Family]',include_fields:'character_id,name,title,description,creator_username,tags,avatar_url,is_nsfw,visibility,definition_size_category,greeting,definition_public,scenario,personality,persona',per_page:40,page:batch})),12000,EXACT_MESSAGE_TYPESENSE_KEY,'recommendation-helpers');
    if(!result.ok)return result;
    const rows=new Map();
    for(const item of result.data?.results||[])for(const hit of item.hits||[]){const doc=hit.document;if(doc?.visibility!==undefined&&doc.visibility!=='public')continue;const r=randomChatDocument(doc);if(r)rows.set(r.id,{...r,nativeVerifiedAt:Date.now()});}
    const value={ok:true,candidates:[...rows.values()],source:'public topic catalog'};
    dsqTopicSamples.delete(signature);dsqTopicSamples.set(signature,{at:Date.now(),value});while(dsqTopicSamples.size>16)dsqTopicSamples.delete(dsqTopicSamples.keys().next().value);return value;
  })();
  dsqTopicFlight={signature,promise};try{return await promise;}finally{dsqTopicFlight=null;}
}
let dsqPublicSampleFlight=null;
// The native listing URL contains exact refinement categories. Accept only
// validated literals, never caller-provided Typesense filter expressions.
function dsqNativeListingRefinements(sourceUrl){
  let url;try{url=new URL(sourceUrl);if(url.origin!=='https://spicychat.ai')return [];}catch{return [];}
  const filters=[],sizes=[];
  const literal=v=>typeof v==='string'&&v.length>0&&v.length<=80&&!/[\x00-\x1f`\\]/.test(v)?'`'+v+'`':null;
  for(const [key,value] of url.searchParams){
    if(/\[refinementList\]\[tags\](?:\[\d+\])?$/i.test(key)){const neg=value.startsWith('-'),v=literal(neg?value.slice(1):value);if(v)filters.push('tags:'+(neg?'!=':'=')+v);}
    if(/\[refinementList\]\[definition_size_category\](?:\[\d+\])?$/i.test(key)&&/^[a-z]{1,16}$/.test(value))sizes.push(value);
  }
  if(sizes.length)filters.push('definition_size_category:=['+[...new Set(sizes)].join(',')+']');return filters.slice(0,40);
}
async function dsqForYouPublicSample(force=false,sourceUrl){
  if(dsqNativeListingRefinements(sourceUrl).length)return pickRandomChatCandidates({scope:"home",batchSize:40,includeDescription:true,publicOnly:true,sourceUrl});
  const key='dsqPublicCatalogSampleV1';
  if(!force){
    try{const saved=(await storageGet([key]))[key];if(saved?.version===1&&Date.now()-saved.at<600000&&Array.isArray(saved.rows)&&saved.rows.length<=200&&saved.rows.every(r=>normalizeRandomChatId(r?.id)===r.id)&&saved.rows.some(r=>Date.now()-r.nativeVerifiedAt<600000))return {ok:true,candidates:saved.rows.filter(r=>Date.now()-r.nativeVerifiedAt<600000),source:'cached public catalog'};}catch{}
  }
  if(dsqPublicSampleFlight)return dsqPublicSampleFlight;
  dsqPublicSampleFlight=(async()=>{
    const prev=(await storageGet([key]).catch(()=>({})))[key],recent=prev?.version===1&&Date.now()-prev.at<600000;
    const pages=recent&&Array.isArray(prev.pages)?prev.pages.filter(n=>Number.isInteger(n)&&n>0&&n<=168).slice(-24):[];
    const result=await pickRandomChatCandidates({scope:'home',batchSize:40,includeDescription:true,publicOnly:true,avoidPublicPages:pages});
    if(result.ok&&result.candidates?.length){
      const rows=new Map();
      if(prev?.version===1&&Date.now()-prev.at<600000)for(const r of prev.rows||[])if(normalizeRandomChatId(r?.id)===r.id&&Date.now()-r.nativeVerifiedAt<600000)rows.set(r.id,r);
      for(const r of result.candidates)rows.set(r.id,{...r,nativeVerifiedAt:Date.now()});
      const candidates=[...rows.values()].slice(-160);
      try{await chrome.storage.local.set({[key]:{version:1,at:Date.now(),rows:candidates,pages:[...new Set([...pages,result.page].filter(Number.isInteger))].slice(-24)}});}catch{}
      return {...result,candidates};
    }
    return result;
  })();
  try{return await dsqPublicSampleFlight;}finally{dsqPublicSampleFlight=null;}
}
async function pickRandomChatCandidates(message) {
  const scope = String(message?.scope || "home").toLowerCase() === "favorites" ? "favorites" : "home";
  const batchSize = Math.min(40, Math.max(6, Number(message?.batchSize || 24) || 24));
  const excluded = new Set((Array.isArray(message?.excludeIds) ? message.excludeIds : []).map(normalizeRandomChatId).filter(Boolean));
  const includeFields = "character_id,name,title,creator_username,tags,avatar_url,is_nsfw,definition_size_category,greeting,definition_public,scenario,personality,persona" + (message?.includeDescription===true?",description":"")+(message?.publicOnly===true?",visibility":"");

  const visibleIds = shuffleBackgroundRandom([...new Set((Array.isArray(message?.visibleIds) ? message.visibleIds : []).map(normalizeRandomChatId).filter(Boolean))])
    .filter(id => !excluded.has(id));

  // On Home / Recommended, prefer the cards SpicyChat actually put in the
  // current listing. We still validate them through the public API, so Random
  // Chat follows that page instead of silently becoming a separate discovery
  // feed. If the page has no cards yet, fall back to a direct discovery query.
  if (scope === "home" && visibleIds.length) {
    const ids = visibleIds.slice(0, Math.max(batchSize, 40));
    const searches = ids.map(id => ({
      collection: EXACT_MESSAGE_TYPESENSE_COLLECTION,
      q: "*",
      query_by: EXACT_MESSAGE_TYPESENSE_QUERY_BY,
      filter_by: `application_ids:spicychat && character_id:=${id}`,
      include_fields: includeFields,
      per_page: 1
    }));
    const result = await typesenseMultiSearch(searches, 8000, EXACT_MESSAGE_TYPESENSE_KEY, "random-chat");
    if (!result.ok) return result;
    const candidates = [];
    for (const item of Array.isArray(result.data?.results) ? result.data.results : []) {
      const normalized = randomChatDocument(item?.hits?.[0]?.document);
      if (normalized && !excluded.has(normalized.id)) candidates.push(normalized);
    }
    return { ok: true, scope, candidates: shuffleBackgroundRandom(candidates).slice(0, batchSize), found: candidates.length, source: "visible-listing-api" };
  }

  if (scope === "favorites") {
    const ids = shuffleBackgroundRandom([...new Set((Array.isArray(message?.favoriteIds) ? message.favoriteIds : []).map(normalizeRandomChatId).filter(Boolean))])
      .filter(id => !excluded.has(id))
      .slice(0, Math.max(batchSize, 30));
    if (!ids.length) return { ok: true, scope, candidates: [], found: 0 };
    const searches = ids.map(id => ({
      collection: EXACT_MESSAGE_TYPESENSE_COLLECTION,
      q: "*",
      query_by: EXACT_MESSAGE_TYPESENSE_QUERY_BY,
      filter_by: `application_ids:spicychat && character_id:=${id}`,
      include_fields: includeFields,
      per_page: 1
    }));
    const result = await typesenseMultiSearch(searches, 8000, EXACT_MESSAGE_TYPESENSE_KEY, "random-chat");
    if (!result.ok) return result;
    const candidates = [];
    for (const item of Array.isArray(result.data?.results) ? result.data.results : []) {
      const doc = item?.hits?.[0]?.document;
      const normalized = randomChatDocument(doc);
      if (normalized && !excluded.has(normalized.id)) candidates.push(normalized);
    }
    return { ok: true, scope, candidates: shuffleBackgroundRandom(candidates).slice(0, batchSize), found: candidates.length };
  }

  const q = randomChatHomeQueryFromUrl(message?.sourceUrl);
  const baseSearch = {
    collection: EXACT_MESSAGE_TYPESENSE_COLLECTION,
    q,
    query_by: EXACT_MESSAGE_TYPESENSE_QUERY_BY,
    filter_by: ["application_ids:spicychat && tags:![Step-Family]",...(message?.publicOnly===true?dsqNativeListingRefinements(message?.sourceUrl):[])].join(" && "),
    include_fields: includeFields,
    sort_by: "_text_match(buckets: 3):desc,num_messages_24h:desc",
    per_page: 1,
    page: 1
  };
  const meta = await typesenseMultiSearch([baseSearch], 8000, EXACT_MESSAGE_TYPESENSE_KEY, "random-chat");
  if (!meta.ok) return meta;
  const first = Array.isArray(meta.data?.results) ? meta.data.results[0] : null;
  const found = Math.max(0, Number(first?.found || 0) || 0);
  if (!found) return { ok: true, scope, candidates: [], found: 0, q };

  // Typesense numbered pages have a practical result window. Randomize inside
  // that window instead of opening/rendering helper pages in the browser.
  const perPage = 250;
  const pageCount = Math.max(1, Math.min(168, Math.ceil(found / perPage)));
  const visited=new Set(message?.publicOnly===true&&Array.isArray(message.avoidPublicPages)?message.avoidPublicPages:[]);
  const available=Array.from({length:pageCount},(_,i)=>i+1).filter(n=>!visited.has(n));
  const page = available.length?available[secureBackgroundRandomInt(available.length)]:secureBackgroundRandomInt(pageCount)+1;
  const pageResult = await typesenseMultiSearch([{ ...baseSearch, page, per_page: perPage }], 8000, EXACT_MESSAGE_TYPESENSE_KEY, "random-chat");
  if (!pageResult.ok) return pageResult;
  const result = Array.isArray(pageResult.data?.results) ? pageResult.data.results[0] : null;
  const candidates = shuffleBackgroundRandom((Array.isArray(result?.hits) ? result.hits : [])
    .filter(hit=>message?.publicOnly!==true||hit?.document?.visibility===undefined||hit.document.visibility==="public")
    .map(hit => randomChatDocument(hit?.document))
    .filter(Boolean)
    .filter(candidate => !excluded.has(candidate.id)))
    .slice(0, batchSize);
  return { ok: true, scope, candidates, found, page, pageCount, q };
}

function normalizeExactMessageBotId(value) {
  const id = String(value || "").trim().toLowerCase();
  return /^[0-9a-f]{8}-[0-9a-f-]{20,}$/i.test(id) ? id : "";
}

async function fetchCharacterIndexMetadata(message) {
  const rawIds = Array.isArray(message?.ids) ? message.ids : [];
  const ids = [...new Set(rawIds.map(normalizeExactMessageBotId).filter(Boolean))].slice(0, EXACT_MESSAGE_MAX_IDS);
  if (!ids.length) return { ok: true, metadata: [], missing: [] };

  const searches = ids.map(id => ({
    collection: EXACT_MESSAGE_TYPESENSE_COLLECTION,
    q: "*",
    query_by: EXACT_MESSAGE_TYPESENSE_QUERY_BY,
    filter_by: `application_ids:spicychat && character_id:=${id}`,
    include_fields: "character_id,createdAt,updatedAt",
    per_page: 1
  }));

  const result = await typesenseMultiSearch(searches, 8000, EXACT_MESSAGE_TYPESENSE_KEY, "my-creations-backup");
  if (!result?.ok) {
    return {
      ok: false,
      status: result?.status || "typesense-failed",
      error: result?.error || "SpicyChat character index metadata request failed.",
      metadata: [],
      missing: ids
    };
  }

  const metadata = [];
  const found = new Set();
  const results = Array.isArray(result.data?.results) ? result.data.results : [];
  for (let index = 0; index < results.length; index += 1) {
    const requestedId = ids[index];
    const hit = Array.isArray(results[index]?.hits) ? results[index].hits[0] : null;
    const doc = hit?.document && typeof hit.document === "object" ? hit.document : null;
    const id = normalizeExactMessageBotId(doc?.character_id || requestedId);
    if (!id || !doc) continue;
    metadata.push({
      id,
      createdAt: String(doc.createdAt || doc.created_at || "").trim() || null,
      updatedAt: String(doc.updatedAt || doc.updated_at || "").trim() || null
    });
    found.add(requestedId);
  }

  return {
    ok: true,
    metadata,
    missing: ids.filter(id => !found.has(id)),
    source: `typesense:${EXACT_MESSAGE_TYPESENSE_COLLECTION}`
  };
}

function exactRatingSearchFailed(result) {
  const code = result?.code;
  const error = result?.error;
  return (error != null && error !== false && error !== "") ||
    ((typeof code === "number" || typeof code === "string") && Number(code) >= 400);
}

// Count only aggregate evidence from the already parsed exact-lookup response.
// Missing result rows and mismatched/malformed hits are unknown, not no-match.
function exactRatingLookupSummary(ids, results, durationMs, batchFailed) {
  const summary = {
    requested: ids.length, matched: null, validScores: null, zeroScores: null,
    missingScores: null, invalidScores: null, unmatched: null, failedSearches: null,
    unknownSearches: ids.length, durationMs,
    outcome: batchFailed ? "failed" : "unknown"
  };
  if (batchFailed || !Array.isArray(results)) return summary;
  let matched = 0, validScores = 0, zeroScores = 0, missingScores = 0;
  let invalidScores = 0, unmatched = 0, failedSearches = 0, unknownSearches = 0;
  for (let index = 0; index < ids.length; index += 1) {
    const result = results[index];
    if (!result || typeof result !== "object" || Array.isArray(result)) { unknownSearches++; continue; }
    if (exactRatingSearchFailed(result)) {
      failedSearches++; continue;
    }
    if (!Array.isArray(result.hits)) { unknownSearches++; continue; }
    if (!result.hits.length) {
      if (Number(result.found) > 0) unknownSearches++;
      else unmatched++;
      continue;
    }
    const doc = result.hits[0]?.document;
    if (!doc || typeof doc !== "object" || Array.isArray(doc) || normalizeExactMessageBotId(doc.character_id) !== ids[index]) {
      unknownSearches++; continue;
    }
    matched++;
    const score = doc.rating_score;
    if (score == null) missingScores++;
    else if (typeof score === "number" && Number.isFinite(score)) {
      validScores++;
      if (score === 0) zeroScores++;
    } else invalidScores++;
  }
  // If every search is unobservable, do not imply measured zero counts.
  if (unknownSearches === ids.length) return summary;
  return {
    ...summary, matched, validScores, zeroScores, missingScores, invalidScores,
    unmatched, failedSearches, unknownSearches,
    outcome: failedSearches === ids.length ? "failed" :
      failedSearches || unknownSearches ? "partial" : "completed"
  };
}

async function fetchExactMessageCounts(message) {
  const rawIds = Array.isArray(message?.ids) ? message.ids : [];
  const ids = [...new Set(rawIds.map(normalizeExactMessageBotId).filter(Boolean))].slice(0, EXACT_MESSAGE_MAX_IDS);
  if (!ids.length) return { ok: true, counts: [], missing: [] };

  const searches = ids.map(id => ({
    collection: EXACT_MESSAGE_TYPESENSE_COLLECTION,
    q: "*",
    query_by: EXACT_MESSAGE_TYPESENSE_QUERY_BY,
    filter_by: `application_ids:spicychat && character_id:=${id}`,
    include_fields: "character_id,num_messages,createdAt,rating_score",
    per_page: 1
  }));

  const startedAt = Date.now();
  let diagnosticResults = null;
  let batchFailed = false;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);
  const network = qolBackgroundNetworkStart("exact-message-counts", "POST", EXACT_MESSAGE_TYPESENSE_URL, { botCount: ids.length });
  try {
    const response = await fetch(EXACT_MESSAGE_TYPESENSE_URL, {
      method: "POST",
      cache: "no-store",
      credentials: "omit",
      signal: controller.signal,
      headers: {
        "Accept": "application/json",
        "Content-Type": "text/plain",
        "X-TYPESENSE-API-KEY": EXACT_MESSAGE_TYPESENSE_KEY
      },
      body: JSON.stringify({ searches })
    });

    if (!response.ok) {
      batchFailed = true;
      qolBackgroundNetworkEnd(network, { status: response.status, ok: false, outcome: "http" });
      return { ok: false, status: response.status, error: `Typesense returned HTTP ${response.status}.`, counts: [] };
    }

    const data = await response.json();
    diagnosticResults = data?.results;
    batchFailed = exactRatingSearchFailed(data);
    qolBackgroundNetworkEnd(network, { status: response.status, ok: true, outcome: "success" });
    const counts = [];
    const found = new Set();
    const results = Array.isArray(data?.results) ? data.results : [];
    for (let index = 0; index < results.length; index += 1) {
      const requestedId = ids[index];
      const result = results[index];
      const hit = Array.isArray(result?.hits) ? result.hits[0] : null;
      const doc = hit?.document && typeof hit.document === "object" ? hit.document : null;
      const id = normalizeExactMessageBotId(doc?.character_id);
      if (!id || id !== requestedId) continue;
      const rawCount = doc?.num_messages;
      const count = typeof rawCount === "string" && /^\d+(?:\.\d+)?$/.test(rawCount.trim()) ? Number(rawCount) : rawCount;
      const score = doc?.rating_score;
      const row = { id, createdAt: doc?.createdAt ?? null, ratingScore: typeof score === "number" && Number.isFinite(score) ? score : null };
      if (typeof count === "number" && Number.isFinite(count) && count >= 0) row.count = Math.round(count);
      counts.push(row);
      found.add(requestedId);
    }

    return {
      ok: true,
      counts,
      missing: ids.filter(id => !found.has(id))
    };
  } catch (error) {
    batchFailed = true;
    qolBackgroundNetworkEnd(network, { status: 0, ok: false, outcome: error?.name === "AbortError" ? "timeout" : "network-error" });
    return {
      ok: false,
      status: error?.name === "AbortError" ? "timeout" : "network-error",
      error: error?.name === "AbortError" ? "Typesense lookup timed out." : (error?.message || String(error)),
      counts: []
    };
  } finally {
    clearTimeout(timeout);
    // Diagnostics must never change the lookup result or trigger another read.
    try {
      if (qolDiagnosticHasSubscribers("normal")) {
        const summary = exactRatingLookupSummary(ids, diagnosticResults, Math.max(0, Date.now() - startedAt), batchFailed);
        qolBackgroundTrace("feature-event", "exact-message-counts", { event: "rating-lookup-summary", ...summary });
      }
    } catch {}
  }
}

// Archive recommends public knowledge only. No account, favorites, review,
// or local profile fields are accepted from the caller or sent upstream.
const DSQ_ARCHIVE_RECOMMEND_BASE='https://spicychat-archive-import.dragongraf.workers.dev/api/archive/recommendations/v1';
const DSQ_ARCHIVE_CONTRACT='archive-recommendations-v1', DSQ_ARCHIVE_BATCH=20;
let dsqArchiveRecommendManifest=null,dsqArchiveRecommendFlight=false,dsqArchiveRecommendRetryAt=0,dsqArchiveRecommendLast=0,dsqArchiveRecommendBulkUntil=0;
const dsqArchiveRecommendCursors=new Map();
function dsqArchiveRecommendQuery(message){
  const kind=message.kind,pool=message.pool;
  if(!['all','tag','keyword','theme','creator'].includes(kind)||!['relevant','recent','lesser-known','recently-created','recently-published','recently-changed','recently-effective-changed'].includes(pool))return null;
  if(typeof message.key!=='string'||message.key.length>120||/[\x00-\x1f\x7f]/.test(message.key))return null;
  const key=message.key.normalize('NFKC').trim().toLowerCase();
  if(!key||key.length>120||kind==='all'&&key!=='all')return null;
  return {kind,key,pool};
}
function dsqArchiveRecommendEnvelope(data){
  return data?.schemaVersion===1&&data.contract===DSQ_ARCHIVE_CONTRACT&&data.ok===true;
}
function dsqArchiveRecommendDelay(value,now=Date.now()){
  if(value===null||value===undefined||value==='')return 60000;
  const n=Number(value);
  if(Number.isFinite(n)&&n>=0)return Math.max(1000,n*1000);
  const at=Date.parse(value);
  return Number.isFinite(at)?Math.max(1000,at-now):60000;
}
function dsqArchiveRecommendBackoff(value){
  dsqArchiveRecommendRetryAt=Math.max(dsqArchiveRecommendRetryAt,Date.now()+dsqArchiveRecommendDelay(value));
}
function dsqArchiveRecommendError(status,error){
  return Object.assign(Error(error),{status});
}
async function dsqArchiveRecommendGet(path,params={}){
  if(Date.now()<dsqArchiveRecommendRetryAt)throw dsqArchiveRecommendError(429,'Archive refresh cooling down.');
  const url=new URL(DSQ_ARCHIVE_RECOMMEND_BASE+'/'+path);
  for(const [key,value] of Object.entries(params))url.searchParams.set(key,String(value));
  const ctrl=new AbortController(),timer=setTimeout(()=>ctrl.abort(),10000);
  // Diagnostics receive an endpoint only, not a topic, a public ID or query.
  const diag=qolBackgroundNetworkStart('recommendation-helpers','GET',DSQ_ARCHIVE_RECOMMEND_BASE+'/'+path,{purpose:'archive-public-'+path});
  let status=0,ok=false;
  try{
    const resp=await fetch(url.href,{credentials:'omit',cache:'no-store',redirect:'error',referrerPolicy:'no-referrer',signal:ctrl.signal,headers:{Accept:'application/json'}});
    status=resp.status;
    if(!resp.ok){if(status===429)dsqArchiveRecommendBackoff(resp.headers.get('Retry-After'));throw dsqArchiveRecommendError(status,'Archive returned HTTP '+status+'.');}
    const cap=2*1024*1024,declared=Number(resp.headers.get('content-length'));
    if(declared>cap||!resp.body?.getReader)throw dsqArchiveRecommendError('response-size','Archive response could not be safely read.');
    const reader=resp.body.getReader(),decoder=new TextDecoder(),chunks=[];let bytes=0;
    try{for(;;){const {value,done}=await reader.read();if(done)break;bytes+=value.byteLength;if(bytes>cap){await reader.cancel();throw dsqArchiveRecommendError('response-size','Archive response exceeded the limit.');}chunks.push(decoder.decode(value,{stream:true}));}chunks.push(decoder.decode());}
    finally{reader.releaseLock();}
    const data=JSON.parse(chunks.join(''));
    if(!dsqArchiveRecommendEnvelope(data))throw dsqArchiveRecommendError('unsupported-contract','Archive recommendation contract unavailable or unsupported.');
    ok=true;return data;
  }finally{clearTimeout(timer);qolBackgroundNetworkEnd(diag,{status,ok,outcome:ok?'success':'unavailable'});}
}
function dsqArchiveRecommendPage(data,query,prior){
  if(!dsqArchiveRecommendEnvelope(data)||data.kind!==query.kind||data.key!==query.key||data.pool!==query.pool||
      typeof data.snapshot!=='string'||!data.snapshot||data.snapshot.length>160||prior&&data.snapshot!==prior.snapshot||
      !Array.isArray(data.ids)||data.ids.length>DSQ_ARCHIVE_BATCH||data.ids.some(id=>normalizeRandomChatId(id)!==id)||
      new Set(data.ids).size!==data.ids.length)throw dsqArchiveRecommendError('invalid-page','Archive candidate response did not match the public query.');
  const next=data.nextOffset;
  if(next!==null&&(!Number.isInteger(next)||next<=(prior?.offset||0)||next>149))throw dsqArchiveRecommendError('invalid-page','Invalid candidate pagination.');
  return {ids:data.ids,next:next===null?null:{snapshot:data.snapshot,offset:next},coveragePartial:data.coverage?.incremental===true,facetAvailable:data.coverage?.facetAvailable!==false};
}
async function dsqArchiveRecommendNativeVerify(ids){
  if(!ids.length)return [];
  // Exact current public_characters_alias lookup, not authenticated access to
  // a known private ID. Fail on missing result, wrong identity or private status.
  const result=await typesenseMultiSearch(ids.map(id=>({collection:EXACT_MESSAGE_TYPESENSE_COLLECTION,q:'*',query_by:EXACT_MESSAGE_TYPESENSE_QUERY_BY,filter_by:'application_ids:spicychat && character_id:='+id,include_fields:'character_id,name,title,description,creator_username,tags,avatar_url,is_nsfw,visibility,definition_size_category,greeting,definition_public,scenario,personality,persona',per_page:1})),8000,EXACT_MESSAGE_TYPESENSE_KEY,'recommendation-helpers');
  if(!result.ok||!Array.isArray(result.data?.results)||result.data.results.length!==ids.length)throw dsqArchiveRecommendError('native-unavailable',Number.isInteger(result.status)?'Native public metadata HTTP '+result.status:'Current native public index could not verify this sample.');
  const rows=[];
  for(let i=0;i<ids.length;i++){
    const item=result.data.results[i],doc=item?.hits?.[0]?.document;
    if(item?.code||normalizeRandomChatId(doc?.character_id)!==ids[i])continue;
    if(doc.visibility!==undefined&&String(doc.visibility).toLowerCase()!=='public')continue;
    const row=randomChatDocument(doc);
    if(row)rows.push({...row,nativeVerifiedAt:Date.now()});
  }
  return rows;
}
// Only candidate IDs from the public listing are requested; never account or history IDs.
const dsqCandidateTextCache=new Map();
let dsqCandidateTextFlight=null;
async function dsqForYouEnrichCandidates(input){
  if(!Array.isArray(input)||input.length>20||input.some(id=>!normalizeRandomChatId(id)))return {ok:false,status:'invalid-ids'};
  const ids=[...new Set(input.map(normalizeRandomChatId))],now=Date.now();
  for(const [id,v] of dsqCandidateTextCache)if(v.until<=now)dsqCandidateTextCache.delete(id);
  const missing=ids.filter(id=>!dsqCandidateTextCache.has(id));
  if(missing.length){
    if(dsqCandidateTextFlight)return {ok:false,status:'busy'};
    dsqCandidateTextFlight=(async()=>{
      const rows=await dsqArchiveRecommendNativeVerify(missing),byId=new Map(rows.map(r=>[r.id,r]));
      for(const id of missing){const row=byId.get(id);dsqCandidateTextCache.set(id,{row,until:Date.now()+(row&&(typeof row.title==='string'||typeof row.description==='string')?600000:300000)});}
      while(dsqCandidateTextCache.size>500)dsqCandidateTextCache.delete(dsqCandidateTextCache.keys().next().value);
    })();
    try{await dsqCandidateTextFlight;}catch{return {ok:false,status:'unavailable'};}finally{dsqCandidateTextFlight=null;}
  }
  return {ok:true,candidates:ids.map(id=>dsqCandidateTextCache.get(id)?.row).filter(Boolean)};
}
function dsqArchiveRecommendClassifications(metadata){
  const c=metadata?.classification;
  if(!c||c.rulesVersion!==1||!Array.isArray(c.categories)||typeof c.observedAt!=='string'||!Number.isFinite(Date.parse(c.observedAt)))return [];
  const seen=new Set(),out=[];
  for(const cat of c.categories.slice(0,40)){
    if(typeof cat?.id!=='string'||! /^[a-z0-9][a-z0-9_-]{0,79}$/.test(cat.id)||seen.has(cat.id)||!['explicit-tag','text-candidate'].includes(cat.confidence))continue;
    seen.add(cat.id);out.push({id:cat.id,confidence:cat.confidence,observedAt:c.observedAt});
  }
  return out;
}
// Archive timestamp projections are optional and only used when the live
// manifest advertises archive-entity-timestamps-v1. Native values are never
// overwritten by Archive observation dates.
function dsqArchiveTimestampCapability(manifest){
  const accepted=value=>value==='archive-entity-timestamps-v1';
  return accepted(manifest?.timestamps?.contract) ||
    accepted(manifest?.timestampContract) ||
    accepted(manifest?.capabilities?.entityTimestamps?.contract) ||
    (Array.isArray(manifest?.contracts) && manifest.contracts.includes('archive-entity-timestamps-v1'));
}
const DSQ_ARCHIVE_TIMESTAMP_FIELDS=[
  'nativeCreatedAt','nativePublishedAt','nativeUpdatedAt',
  'archiveFirstObservedAt','archiveLastObservedAt','archiveLastScannedAt',
  'archiveLastContentChangeAt','latestAttachedLorebookUpdateAt',
  'latestAttachedLorebookContentChangeAt','effectiveUpdatedAt',
  'effectiveUpdatedAtLowerBound','effectiveContentChangeAt',
  'effectiveContentChangeAtLowerBound'
];
function dsqArchiveTimestampProjection(result,manifest){
  if(!dsqArchiveTimestampCapability(manifest) ||
     !result || result.result!=='found')return null;
  const source=result.timestamps || result.entityTimestamps || result.metadata?.timestamps;
  if(!source || typeof source!=='object' || Array.isArray(source))return null;
  const projection={contract:'archive-entity-timestamps-v1',fields:{},coverage:null};
  for(const name of DSQ_ARCHIVE_TIMESTAMP_FIELDS){
    const raw=source[name];
    // A bare ISO value lacks provenance and must not be treated as a verified
    // creator edit, public content change, or complete effective update.
    if(!raw || typeof raw!=='object' || Array.isArray(raw))continue;
    const value=typeof raw.value==='string' ? raw.value : null;
    const observedAt=typeof raw.observedAt==='string' ? raw.observedAt : null;
    if(!value || !Number.isFinite(Date.parse(value)) ||
       !observedAt || !Number.isFinite(Date.parse(observedAt)))continue;
    if(!['observed','available','partial'].includes(raw.state))continue;
    if(typeof raw.source!=='string' || !raw.source.trim())continue;
    const lowerBound=name.endsWith('LowerBound') || raw.state==='partial';
    projection.fields[name]={
      value:new Date(value).toISOString(),
      observedAt:new Date(observedAt).toISOString(),
      source:raw.source.slice(0,100),
      state:raw.state,
      lowerBound,
      confidence:typeof raw.confidence==='string'?raw.confidence.slice(0,60):'unspecified'
    };
  }
  const cover=source.attachmentCoverage;
  if(cover && typeof cover==='object' && !Array.isArray(cover)){
    projection.coverage={
      complete:cover.complete===true,
      knownAttachments:Number.isInteger(cover.knownAttachments)&&cover.knownAttachments>=0?cover.knownAttachments:null,
      timestampedAttachments:Number.isInteger(cover.timestampedAttachments)&&cover.timestampedAttachments>=0?cover.timestampedAttachments:null
    };
  }
  // Incomplete attachment coverage prohibits an exact effective date.
  if(projection.coverage?.complete!==true){
    for(const key of ['effectiveUpdatedAt','effectiveContentChangeAt']){
      if(projection.fields[key])projection.fields[key].lowerBound=true;
    }
  }
  return Object.keys(projection.fields).length ? projection : null;
}

function dsqArchiveRecommendHistoricalMetrics(result){
  const out={};
  for(const field of ['messageCount','ratingScoreRaw','ratingCount']){
    const choices=[result.metrics?.[field],result.classification?.metrics?.[field]].filter(o=>o?.state==='observed'&&typeof o.value==='number'&&Number.isFinite(o.value)&&o.value>=0&&typeof o.observedAt==='string'&&Number.isFinite(Date.parse(o.observedAt)));
    choices.sort((a,b)=>Date.parse(b.observedAt)-Date.parse(a.observedAt));
    const o=choices[0];if(o)out[field]={value:o.value,observedAt:o.observedAt,historical:true};
  }
  // Do not normalize mixed rating scales or learn from these public metrics.
  return out;
}
function dsqArchiveRecommendJoin(rows,body,manifest){
  if(!dsqArchiveRecommendEnvelope(body)||!Array.isArray(body.results)||body.results.length!==rows.length||
      body.results.some((r,i)=>r?.id!==rows[i].id))throw dsqArchiveRecommendError('invalid-metadata','Archive metadata did not match verified public IDs.');
  const candidates=[];
  let suppressed=0,unavailable=0;const suppressedIds=[];
  for(let i=0;i<rows.length;i++){
    const result=body.results[i];
    if(result.result==='suppressed'){suppressed++;suppressedIds.push(rows[i].id);continue;}
    if(result.result==='rate-limited'){dsqArchiveRecommendBackoff(result.retryAfter);unavailable++;continue;}
    if(result.result==='found'){
      if(result.availability?.lastObservedStatus==='deleted'||result.availability?.lastObservedStatus==='not-public'){suppressed++;suppressedIds.push(rows[i].id);continue;}
      // Current native metadata remains authoritative for all blocking fields.
      // Historical classifications are provisional hints, never native tags.
      candidates.push({...rows[i],source:'Archive + current native index',archiveAssisted:true,archiveThemes:dsqArchiveRecommendClassifications(result),archiveMetrics:dsqArchiveRecommendHistoricalMetrics(result),archiveTimestamps:dsqArchiveTimestampProjection(result,manifest),archiveObservation:'found'});
    }else if(result.result==='no-public-evidence')candidates.push({...rows[i],source:'Archive candidate + current native index',archiveAssisted:true,archiveThemes:[],archiveObservation:'not available'});
    else unavailable++;
  }
  return {candidates,suppressed,suppressedIds,unavailable};
}
async function dsqArchiveRecommendAllowed(sender,requireArchive=true){
  try{
    const url=new URL(sender?.url||'');
    if(sender.id!==chrome.runtime.id||sender.frameId!==0||!Number.isInteger(sender.tab?.id)||url.protocol!=='https:'||!['spicychat.ai','www.spicychat.ai'].includes(url.hostname))return false;
    const saved=await storageGet(['settings','dsSettingV1:enabled','dsSettingV1:personalForYouArchiveEnabled','dsSettingV1:personalForYouPlacement']);
    const settings={...(saved.settings||{})};for(const k of ['enabled','personalForYouArchiveEnabled','personalForYouPlacement'])if(saved['dsSettingV1:'+k]!==undefined)settings[k]=saved['dsSettingV1:'+k];
    return settings.enabled!==false&&(!requireArchive||settings.personalForYouArchiveEnabled===true)&&['both','home','recommendations'].includes(settings.personalForYouPlacement);
  }catch{return false;}
}
async function dsqArchiveRecommendRefresh(message,sender){
  if(!await dsqArchiveRecommendAllowed(sender))return {ok:false,status:'disabled',error:'Archive assistance is disabled.'};
  // Reject extra fields (including private identifiers) rather than merely
  // promising not to forward them to Archive.
  if(Object.keys(message).some(k=>!['type','kind','key','pool'].includes(k)))return {ok:false,status:'invalid-query',error:'Only an explicit public topic and pool may be requested.'};
  const query=dsqArchiveRecommendQuery(message);
  if(!query)return {ok:false,status:'invalid-query',error:'Choose a valid public topic and pool.'};
  const now=Date.now();
  if(dsqArchiveRecommendFlight||now<dsqArchiveRecommendRetryAt||now<dsqArchiveRecommendBulkUntil||now-dsqArchiveRecommendLast<5000)return {ok:false,status:'cooldown',retryAt:Math.max(dsqArchiveRecommendRetryAt,dsqArchiveRecommendBulkUntil,dsqArchiveRecommendLast+5000),error:'A refresh is running or cooling down.'};
  dsqArchiveRecommendFlight=true;dsqArchiveRecommendLast=now;
  const cursorKey=JSON.stringify(query);
  try{
    const manifest=dsqArchiveRecommendManifest&&now-dsqArchiveRecommendManifest.at<300000?dsqArchiveRecommendManifest.data:await dsqArchiveRecommendGet('manifest');
    dsqArchiveRecommendManifest={at:dsqArchiveRecommendManifest?.data===manifest?dsqArchiveRecommendManifest.at:Date.now(),data:manifest};
    if(!['relevant','recent','lesser-known'].includes(query.pool)){
      const advertised=[manifest.candidateIndex?.pools,manifest.candidatePools,manifest.capabilities?.candidatePools].filter(Array.isArray).flat().map(v=>typeof v==='string'?v:v?.id);
      if(!advertised.includes(query.pool))throw dsqArchiveRecommendError('pool-unavailable','Archive has not advertised this pool.');
    }
    if(manifest.candidateIndex?.status!=='available' &&query.kind!=='creator')throw dsqArchiveRecommendError('index-unavailable','Archive candidate index is not published or available yet.');
    const prior=dsqArchiveRecommendCursors.get(cursorKey);
    const page=dsqArchiveRecommendPage(await dsqArchiveRecommendGet('candidates',{...query,limit:DSQ_ARCHIVE_BATCH,...(prior?{offset:prior.offset,snapshot:prior.snapshot}:{})}),query,prior);
    if(!await dsqArchiveRecommendAllowed(sender))throw dsqArchiveRecommendError('disabled','Archive assistance was disabled.');
    const rows=await dsqArchiveRecommendNativeVerify(page.ids);
    if(!await dsqArchiveRecommendAllowed(sender))throw dsqArchiveRecommendError('disabled','Archive assistance was disabled.');
    let joined={candidates:[],suppressed:0,suppressedIds:[],unavailable:0};
    if(rows.length){
      // At most one batch of 20 uncached IDs/minute per extension worker.
      // This is client pacing, not a promise about Archive's shared quota.
      dsqArchiveRecommendBulkUntil=Date.now()+60000;
      joined=dsqArchiveRecommendJoin(rows,await dsqArchiveRecommendGet('metadata',{ids:rows.map(row=>row.id).join(',')}),manifest);
    }
    if(!await dsqArchiveRecommendAllowed(sender))throw dsqArchiveRecommendError('disabled','Archive assistance was disabled.');
    // Never advance past a transient/invalid metadata page. Missing native
    // rows and explicit suppression are exclusions, not personal dislikes.
    if(!joined.unavailable){dsqArchiveRecommendCursors.delete(cursorKey);if(page.next)dsqArchiveRecommendCursors.set(cursorKey,page.next);while(dsqArchiveRecommendCursors.size>12)dsqArchiveRecommendCursors.delete(dsqArchiveRecommendCursors.keys().next().value);}
    return {ok:true,...joined,requested:page.ids.length,nativeVerified:rows.length,more:!!page.next,coveragePartial:page.coveragePartial,facetAvailable:page.facetAvailable,retryAt:dsqArchiveRecommendRetryAt||undefined,nextRefreshAt:Math.max(dsqArchiveRecommendRetryAt,dsqArchiveRecommendBulkUntil)};
  }catch(error){
    if(error?.status===409)dsqArchiveRecommendCursors.delete(cursorKey);
    if(error?.status===503)dsqArchiveRecommendRetryAt=Math.max(dsqArchiveRecommendRetryAt,Date.now()+60000);
    return {ok:false,status:error?.status||'unavailable',retryAt:dsqArchiveRecommendRetryAt||undefined,error:'Archive sample unavailable; use native discovery.'};
  }finally{dsqArchiveRecommendFlight=false;}
}
