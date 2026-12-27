if (!window.__DSQ_TAB_GATE__?.paused) {
(() => {
  "use strict";

  const DS = window.DragonScriptQoL;
  if (!DS) return;

  const BAR_ID = "ds-my-creations-backup-bar";
  const STYLE_ID = "ds-my-creations-backup-style";
  const UUID_RE = /^[0-9a-f]{8}-[0-9a-f-]{20,}$/i;
  const BOT_LINK_RE = /\/(?:chat|chatbot)\/([0-9a-f-]{20,})(?:[/?#]|$)/i;
  const LOREBOOK_LINK_RE = /\/lorebook\/(?!edit(?:\/|$))([0-9a-f-]{20,})(?:[/?#]|$)/i;
  const CONCURRENCY = 3;
  const OWNED_LIST_REQUEST_EVENT = "ds-qol-owned-chatbots-list-request-v1";
  const OWNED_LIST_RESPONSE_EVENT = "ds-qol-owned-chatbots-list-response-v1";
  const SELECT_ID = "ds-my-creations-backup-selection";
  const SELECT_CLASS = "ds-my-creations-backup-select-card";
  let selectionKind = "";
  let selectionItems = [];
  const selectedIds = new Set();
  let selectionLoading = false;
  let selectionObserver = null;
  let selectionTimer = null;

  let activeJob = null;
  let lastFailures = [];
  let lastFailureKind = "";
  let lastBackupSummary = "";
  let lastRetrySct = false;
  let lastRetryRemaining = false;
  let shortcutInstalled = false;

  function settings() {
    return DS.state?.settings || {};
  }

  function currentPath() {
    return DS.normalizedRoutePath?.() || String(location.pathname || "").replace(/^\/[a-z]{2}(?:-[a-z]{4})?(?:-(?:[a-z]{2}|[0-9]{3}))?(?=\/)/i, "").replace(/\/+$/, "") || "/";
  }

  function pageKind() {
    const path = currentPath();
    if (path === "/my-creations/chatbots") return "chatbots";
    if (path === "/my-creations/lorebooks") return "lorebooks";
    return "";
  }

  function clean(value, max = 600) {
    return String(value ?? "").replace(/\r\n?/g, "\n").trim().slice(0, max);
  }

  function safeFilename(value, fallback = "creation") {
    return (clean(value, 120) || fallback)
      .replace(/[\\/:*?"<>|]+/g, "-")
      .replace(/\s+/g, " ")
      .replace(/^\.+|\.+$/g, "")
      .trim()
      .slice(0, 90) || fallback;
  }

  function itemIdFromHref(href, kind = pageKind()) {
    const text = String(href || "");
    const match = kind === "lorebooks" ? text.match(LOREBOOK_LINK_RE) : text.match(BOT_LINK_RE);
    return match?.[1] ? match[1].toLowerCase() : "";
  }

  function collectItems(kind = pageKind()) {
    const map = new Map();
    const selector = kind === "lorebooks"
      ? "a[href*='/lorebook/']"
      : "a[href*='/chat/'],a[href*='/chatbot/']";
    for (const anchor of document.querySelectorAll(selector)) {
      if (!(anchor instanceof HTMLAnchorElement)) continue;
      if (anchor.closest(`#${BAR_ID},[data-ds-owned='1']`) && !anchor.closest(".ds-my-lorebook-edit-button")) continue;
      const id = itemIdFromHref(anchor.getAttribute("href") || anchor.href, kind);
      if (!UUID_RE.test(id)) continue;
      let name = clean(anchor.getAttribute("title") || "", 240);
      if (!name) {
        const aria = clean(anchor.getAttribute("aria-label") || "", 240);
        name = aria.replace(/^chat-with-/i, "").trim();
      }
      if (!name) name = clean(anchor.textContent, 240);
      const existing = map.get(id);
      let listedEntryCount = existing?.listedEntryCount ?? null;
      if (kind === "lorebooks") {
        const card = anchor.closest("[data-testid='CharacterCard']");
        const badge = card?.querySelector("[data-testid='CharacterCardHeader'] svg.lucide-book-open")?.parentElement;
        const count = clean(badge?.textContent, 40);
        if (/^\d[\d,]*$/.test(count)) listedEntryCount = Number(count.replace(/,/g, ""));
      }
      if (!existing || (!existing.name && name)) map.set(id, { id, name, ...(kind === "lorebooks" ? { listedEntryCount } : {}) });
      else if (kind === "lorebooks" && listedEntryCount !== null) existing.listedEntryCount = listedEntryCount;
    }
    return [...map.values()];
  }

  function normalizeName(value) {
    return clean(value, 250).toLowerCase().normalize("NFKC").replace(/\s+/g, " ").trim();
  }

  function itemCategory(value) {
    const text = clean(value, 100).toLowerCase().replace(/[\s_-]+/g, "");
    if (/review|pending|moderation|approval|inqueue/.test(text)) return "review";
    if (/^(public|published|live|approved|accepted|visible)$/.test(text)) return "public";
    if (/^(private|onlyme|onlyyou|personal)$/.test(text)) return "private";
    if (/^(hidden|unlisted|linkonly|link|notlisted)$/.test(text)) return "unlisted";
    return "unknown";
  }

  function classifyOwnedBot(raw) {
    const record = raw?.character && typeof raw.character === "object" ? { ...raw.character, ...raw } : raw;
    const flag = record?.under_review === true || record?.underReview === true ||
      record?.is_under_review === true || record?.isUnderReview === true ||
      record?.in_review === true || record?.inReview === true;
    if (flag) return "review";
    const moderationFields = [
      record?.review_status, record?.reviewStatus, record?.moderation_status,
      record?.moderationStatus, record?.approval_status, record?.approvalStatus,
      record?.publication_status, record?.publicationStatus,
      record?.moderationReport?.moderation_status,
      record?.moderationReport?.moderationStatus,
      record?.moderation_report?.moderation_status,
      record?.moderation_report?.moderationStatus,
      record?.review?.status
    ];
    if (moderationFields.some(value => itemCategory(value) === "review")) return "review";
    const visibilityFields = [
      record?.visibility, record?.privacy, record?.visibility_status,
      record?.visibilityStatus, record?.access, record?.listing,
      record?.status
    ];
    for (const value of visibilityFields) {
      const category = itemCategory(value);
      if (category !== "unknown") return category;
    }
    if (record?.is_private === true || record?.isPrivate === true) return "private";
    if (record?.is_unlisted === true || record?.isUnlisted === true) return "unlisted";
    return "unknown";
  }

  function extractOwnedRows(payload) {
    if (Array.isArray(payload)) return payload;
    const seen = new Set();
    const visit = (node, depth = 0) => {
      if (!node || typeof node !== "object" || depth > 5 || seen.has(node)) return null;
      seen.add(node);
      for (const key of ["characters", "chatbots", "items", "results", "records", "list", "docs", "bots", "data"]) {
        const child = node[key];
        if (Array.isArray(child) && (child.length === 0 || child.some(row => row && typeof row === "object"))) return child;
      }
      for (const key of ["data", "result", "payload", "page", "response"]) {
        const found = visit(node[key], depth + 1);
        if (found) return found;
      }
      return null;
    };
    return visit(payload);
  }

  function canonicalOwnedRow(raw) {
    if (!raw || typeof raw !== "object") return null;
    const c = raw.character && typeof raw.character === "object" ? raw.character : raw;
    const id = clean(c.id || c.uuid || c.character_id || c.characterId || raw.id, 100).toLowerCase();
    if (!UUID_RE.test(id)) return null;
    const name = clean(c.name || c.character_name || c.characterName || c.title || raw.name || id, 250);
    const visibility = clean(c.visibility || raw.visibility || "", 100).toLowerCase();
    const report = raw.moderationReport || raw.moderation_report || c.moderationReport || c.moderation_report;
    const reviewStatus = clean(report?.moderation_status || report?.moderationStatus || "", 100).toLowerCase();
    // Live My Creations list is an independent, owner-scoped freshness signal.
    // Keep fields only when explicitly present; an omitted property is not an empty value.
    // Description is not a title; treating it as one falsely marks fresh
    // editors stale when the owned-list endpoint omits the real title.
    const listTitle = typeof c.title === "string" ? c.title :
      (typeof c.tagline === "string" ? c.tagline : (typeof c.subtitle === "string" ? c.subtitle : ""));
    const listedUpdatedAt = c.updated_at ?? c.updatedAt ?? c.modified_at ?? c.modifiedAt ?? null;
    return {
      id, name, category: classifyOwnedBot(raw), visibility, reviewStatus,
      listedTitle: clean(listTitle, 800),
      listedUpdatedAt,
      creator: clean(c.creator_username || c.creatorUsername || c.creator?.username || raw.creator_username || "", 160),
      source: "owned-list"
    };
  }

  function requestOwnedListPage(lastKey = "", limit = 50) {
    return new Promise((resolve, reject) => {
      const requestId = `owned-backup-${Date.now()}-${Math.random().toString(36).slice(2)}`;
      let done = false;
      const finish = (value, error) => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        window.removeEventListener(OWNED_LIST_RESPONSE_EVENT, onResponse);
        if (error) reject(error); else resolve(value);
      };
      const onResponse = event => {
        const detail = event?.detail || {};
        if (detail.requestId !== requestId) return;
        if (!detail.ok) return finish(null, new Error(`Owned chatbot list ${clean(detail.status || "request failed", 120)}${detail.httpStatus ? ` (HTTP ${detail.httpStatus})` : ""}`));
        finish(detail.data);
      };
      const timer = setTimeout(() => finish(null, new Error("Owned chatbot list request timed out.")), 17000);
      window.addEventListener(OWNED_LIST_RESPONSE_EVENT, onResponse);
      try {
        window.DSCardTokenBridgeLoader?.ensure?.();
        window.dispatchEvent(new CustomEvent(OWNED_LIST_REQUEST_EVENT, { detail: { requestId, lastKey, limit } }));
      } catch (error) { finish(null, error); }
    });
  }

  async function fetchAllOwnedChatbots(job = activeJob) {
    const map = new Map();
    const visited = new Set();
    const limit = 50;
    let lastKey = "";
    for (let page = 0; page < 60; page += 1) {
      if(job?.cancelled)throw Error("Backup cancelled.");
      const payload = await requestOwnedListPage(lastKey, limit);
      if(job?.cancelled)throw Error("Backup cancelled.");
      const rows = extractOwnedRows(payload);
      if (!Array.isArray(rows)) throw new Error("Owned chatbot API changed its list format; no incomplete all-bot backup was downloaded.");
      let newRows = 0;
      for (const raw of rows) {
        const row = canonicalOwnedRow(raw);
        if (!row) continue;
        const old = map.get(row.id);
        if (!old) { map.set(row.id, row); newRows += 1; }
        else if (old.category === "unknown" && row.category !== "unknown") map.set(row.id, row);
      }
      if (rows.length < limit) return [...map.values()];
      const last = canonicalOwnedRow(rows[rows.length - 1]);
      const provided = payload?.lastKey ?? payload?.nextLastKey ?? payload?.next_key ?? payload?.pagination?.lastKey;
      const cursor = provided && typeof provided === "object"
        ? JSON.stringify(provided)
        : (typeof provided === "string" && provided ? provided : last?.id ? JSON.stringify({ id: last.id }) : "");
      if (!cursor || visited.has(cursor) || !newRows) {
        throw new Error("Owned chatbot list pagination stopped early; no incomplete all-bot backup was downloaded.");
      }
      visited.add(cursor);
      lastKey = cursor;
    }
    throw new Error("Owned chatbot list exceeded its safety page limit; no incomplete all-bot backup was downloaded.");
  }

  function ownedCardName(card) {
    const btn = card.querySelector('button[aria-label^="chat-with-"]');
    const label = btn?.getAttribute("title") || btn?.getAttribute("aria-label")?.replace(/^chat-with-/i, "");
    return clean(label || card.querySelector('button[title]')?.title || "", 250);
  }

  function ownedCards() {
    return [...document.querySelectorAll("div.relative.group.rounded-xl")]
      .filter(card => card.querySelector("svg.lucide-ellipsis-vertical") && ownedCardName(card));
  }

  function reconcileOwnedStatuses(items) {
    const byName = new Map();
    for (const item of items) {
      const name = normalizeName(item.name);
      byName.set(name, (byName.get(name) || 0) + 1);
    }
    const reviewedNames = new Set();
    for (const card of ownedCards()) {
      const name = normalizeName(ownedCardName(card));
      if (!name || byName.get(name) !== 1) continue;
      const review = /\bunder review\b/i.test(card.textContent || "") ||
        !!card.querySelector('button[aria-label="Review"]');
      if (review) reviewedNames.add(name);
    }
    return items.map(item => reviewedNames.has(normalizeName(item.name))
      ? { ...item, category: "review", reviewStatus: item.reviewStatus || "pending" }
      : item);
  }

  async function collectFullItems(kind) {
    if (kind !== "chatbots") {
      await loadRemainingNativeBatches(kind);
      return collectItems(kind).map(item => ({ ...item, category: "unknown" }));
    }
    const apiItems = reconcileOwnedStatuses(await fetchAllOwnedChatbots());
    if (!apiItems.length) throw new Error("The owned chatbot API returned no items; backup was not started.");
    // SpicyChat does not expose a chat link for Under Review cards. Verify
    // against the mounted list so an API or parsing regression cannot silently
    // turn 'Backup all' into only Public/Unlisted bots again.
    const cards = ownedCards();
    if (cards.length > apiItems.length) throw new Error(
      `Owned chatbot listing returned ${apiItems.length} bots but ${cards.length} cards are visible. Backup all was stopped to avoid missing bots.`
    );
    return apiItems;
  }

  function visible(element) {
    if (!(element instanceof Element) || !element.isConnected) return false;
    const style = getComputedStyle(element);
    if (style.display === "none" || style.visibility === "hidden") return false;
    const rect = element.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  }

  function nativeLoadMore(kind) {
    const testIds = kind === "lorebooks"
      ? ["LorebookMy-LoadMoreButton", "LorebookMy-LoadMore"]
      : ["ChatbotMy-LoadMoreButton", "ChatbotMy-LoadMore"];
    for (const id of testIds) {
      const button = document.querySelector(`button[data-testid="${id}"]`);
      if (button instanceof HTMLButtonElement && visible(button) && !button.disabled && button.getAttribute("aria-disabled") !== "true") return button;
    }
    return [...document.querySelectorAll("button")].find(button => {
      if (!(button instanceof HTMLButtonElement) || button.closest(`#${BAR_ID},[data-ds-owned='1']`)) return false;
      if (!visible(button) || button.disabled || button.getAttribute("aria-disabled") === "true") return false;
      return /^(?:load|show)\s+more$/i.test(clean(button.textContent, 80));
    }) || null;
  }

  function sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }
  function runtimeMessage(message) {
    return new Promise(resolve => {
      try {
        chrome.runtime.sendMessage(message, response => {
          try { if (chrome.runtime?.lastError) return resolve(null); } catch {}
          resolve(response || null);
        });
      } catch {
        resolve(null);
      }
    });
  }

  async function fetchIndexedBotMetadata(items, job) {
    const map = new Map();
    const ids = [...new Set((Array.isArray(items) ? items : []).map(item => clean(item?.id, 80).toLowerCase()).filter(id => UUID_RE.test(id)))];
    if (!ids.length) return map;

    // SpicyChat's current owner character response can omit public timestamp
    // metadata even when the same bot has createdAt/updatedAt in the character
    // Typesense index. Read those cheap index fields in two small batches instead
    // of adding another per-bot request to a 95+ bot backup. Private/hidden bots
    // may not be indexed, so this is deliberately a best-effort fallback only.
    const batchSize = 60;
    for (let offset = 0; offset < ids.length; offset += batchSize) {
      if (job?.cancelled) break;
      const batch = ids.slice(offset, offset + batchSize);
      try {
        const response = await runtimeMessage({ type: "DS_CHARACTER_INDEX_METADATA_FETCH", ids: batch });
        if (!response?.ok || !Array.isArray(response.metadata)) continue;
        for (const row of response.metadata) {
          const id = clean(row?.id, 80).toLowerCase();
          if (!UUID_RE.test(id)) continue;
          map.set(id, {
            createdAt: clean(row?.createdAt, 120) || null,
            updatedAt: clean(row?.updatedAt, 120) || null,
            source: clean(response.source || "typesense:public_characters_alias", 160)
          });
        }
      } catch {}
    }
    return map;
  }

  async function waitForGrowth(kind, beforeIds, timeout = 12000) {
    const start = Date.now();
    while (Date.now() - start < timeout) {
      if (activeJob?.cancelled) return false;
      const ids = new Set(collectItems(kind).map(item => item.id));
      if (ids.size > beforeIds.size || [...ids].some(id => !beforeIds.has(id))) return true;
      await sleep(180);
    }
    return false;
  }

  async function loadRemainingNativeBatches(kind) {
    const originalY = window.scrollY;
    let batches = 0;
    let stableScrolls = 0;
    setStatus("Loading the rest of My Creations…");

    try {
      for (let guard = 0; guard < 220; guard += 1) {
        if (activeJob?.cancelled) break;
        const button = nativeLoadMore(kind);
        if (button) {
          const before = new Set(collectItems(kind).map(item => item.id));
          try { button.click(); } catch { DS.realClick?.(button, { scroll: false }); }
          const grew = await waitForGrowth(kind, before, 12000);
          if (!grew) break;
          batches += 1;
          stableScrolls = 0;
          if (kind === "lorebooks") addLorebookEditButtons();
          setStatus(`Loading My Creations… ${collectItems(kind).length} found`);
          await sleep(180);
          continue;
        }

        // Current SpicyChat normally exposes a native Load More button. This
        // small scroll fallback also covers a future infinite-scroll variant.
        const before = collectItems(kind).length;
        window.scrollTo({ top: document.documentElement.scrollHeight, behavior: "auto" });
        await sleep(650);
        const after = collectItems(kind).length;
        if (after > before) {
          stableScrolls = 0;
          if (kind === "lorebooks") addLorebookEditButtons();
          continue;
        }
        stableScrolls += 1;
        if (stableScrolls >= 2) break;
      }
    } finally {
      try { window.scrollTo({ top: originalY, behavior: "auto" }); } catch {}
    }
    return batches;
  }

  function equivalentVisibleText(left, right) {
    // SpicyChat normalizes punctuation in listing cards; ignore only display
    // formatting differences, not substantive changes to creator text.
    const normalize = text => clean(text, 800).normalize("NFKC")
      .replace(/[\u2010-\u2015]/g, "-").replace(/\s+/g, " ").toLowerCase();
    return normalize(left) === normalize(right);
  }

  function parseListingDate(value) {
    if (value == null || value === "") return 0;
    if (typeof value === "number") {
      const date = value < 1e11 ? value * 1000 : value;
      return Number.isFinite(date) ? date : 0;
    }
    const parsed = Date.parse(String(value));
    return Number.isFinite(parsed) ? parsed : 0;
  }

  function verifyAgainstOwnedList(snapshot, item) {
    const reasons = [];
    if (item?.name && snapshot?.name && !equivalentVisibleText(item.name, snapshot.name)) {
      reasons.push("name differs from the live owned-bot listing");
    }
    if (item?.listedTitle && snapshot?.title && !equivalentVisibleText(item.listedTitle, snapshot.title)) {
      reasons.push("title differs from the live owned-bot listing");
    }
    const listedAt = parseListingDate(item?.listedUpdatedAt);
    const fetchedAt = parseListingDate(snapshot?.updatedAt);
    if (listedAt && fetchedAt && listedAt - fetchedAt > 60000) {
      reasons.push("character API revision is older than the owned-bot listing");
    }
    return reasons;
  }

  function cancelBackupJob(job,keepPartial=false){
    if(!job)return;
    job.keepPartial=keepPartial;
    if(job.cancelled)return;
    job.cancelled=true;
    if(job.kind==="chatbots")void runtimeMessage({type:"DS_BOT_EXPORT_HELPER",action:"cancel",runId:job.runId});
  }
  async function verifyBotViaRenderedEditor(snapshot, item, job) {
    if(job.cancelled || pageKind()!==job.kind)throw new Error("Backup cancelled.");
    const response = await runtimeMessage({ type: "DS_BOT_EXPORT_HELPER", id: item.id, runId:job.runId });
    if (!response?.ok || response.id !== item.id || !response.fields || !response.present) {
      throw new Error(`Fresh owner editor verification failed: ${clean(response?.error || "unavailable", 300)}`);
    }
    const fields = response.fields;
    if (item.name && !equivalentVisibleText(item.name, fields.name)) {
      throw new Error("Rendered owner editor name differs from live My Creations listing.");
    }
    if (!["name", "title", "greeting", "personality"].every(key => response.present[key] === true && typeof fields[key] === "string")) {
      throw new Error("Current owner editor fields could not be identified safely; backup skipped.");
    }
    if (item.listedTitle && !equivalentVisibleText(item.listedTitle, fields.title)) {
      throw new Error("Rendered owner editor title differs from live My Creations listing.");
    }
    const verified = { ...snapshot };
    for (const key of ["name", "title", "description", "greeting", "personality", "scenario", "exampleDialogues"]) {
      if (response.present[key]) verified[key] = clean(fields[key], 24000);
    }
    // API description can be the public title, not a separate creator field.
    // Only an observed native Description control can establish its value.
    if (response.present.description !== true) verified.description = "";
    verified.ownerEditorPresent = Object.fromEntries(["name", "title", "description", "greeting", "personality", "scenario", "exampleDialogues"].map(key => [key, response.present[key] === true && typeof fields[key] === "string"]));
    if (response.tagCount != null) {
      verified.tags = clean(fields.tags, 500).split(/\s*,\s*/).filter(Boolean);
    } else {
      throw new Error("Owner editor did not expose a verifiable selected-tag count.");
    }
    if (fields.visibility) verified.visibility = clean(fields.visibility, 100);
    if (fields.image) verified.image = clean(fields.image, 3000);
    if (!verified.creator && item.creator) verified.creator = item.creator;
    verified.source = snapshot?.source === "character-api-unavailable"
      ? "current-rendered-owner-editor" : "current-rendered-owner-editor+character-api";
    verified.ownerEditorVerified = true;
    verified.ownerEditorCapturedAt = new Date(response.capturedAt || Date.now()).toISOString();
    // An owner's editor reflects the latest saved editable revision, not a
    // separate unsaved draft in an already-open browser tab.
    return verified;
  }

  function botPortableJson(snapshot) {
    const tags = Array.isArray(snapshot.tags) ? snapshot.tags : [];
    return {
      spec: "chara_card_v2",
      spec_version: "2.0",
      data: {
        name: snapshot.name || snapshot.id,
        title: snapshot.title || "",
        description: snapshot.ownerEditorPresent?.description === true ? snapshot.description || "" : "",
        personality: snapshot.personality || "",
        scenario: snapshot.scenario || "",
        first_mes: snapshot.greeting || "",
        mes_example: snapshot.exampleDialogues || "",
        creator_notes: "",
        system_prompt: "",
        post_history_instructions: "",
        alternate_greetings: Array.isArray(snapshot.alternateGreetings) ? snapshot.alternateGreetings : [],
        tags,
        creator: snapshot.creator || "",
        character_version: "",
        extensions: {
          spicychat_qol: {
            export_format: "spicychat-qol-current-own-bot",
            export_version: 1,
            field_mapping_revision: 2,
            field_availability: Object.fromEntries(["name", "title", "description", "greeting", "personality", "scenario", "exampleDialogues"].map(key => [key, snapshot.ownerEditorPresent?.[key] === true ? "available" : "unverified"])),
            exported_at: new Date().toISOString(),
            current_live_fetch: true,
            owner_listing_checked: !!snapshot.ownedListingChecked,
            owner_editor_verified: !!snapshot.ownerEditorVerified,
            owner_editor_captured_at: snapshot.ownerEditorCapturedAt || null,
            latest_unpublished_revision_verified: false,
            spicychat_id: snapshot.id,
            avatar_url: snapshot.image || "",
            visibility: snapshot.visibility || "",
            owned_listing_visibility: snapshot.ownedVisibility || "",
            review_status: snapshot.reviewStatus || "",
            pending_revision_verified: snapshot.reviewStatus === "pending" ? false : null,
            created_at: snapshot.createdAt || null,
            updated_at: snapshot.updatedAt || null,
            lorebook_ids: Array.isArray(snapshot.lorebookIds) ? snapshot.lorebookIds : [],
            source: snapshot.source || "current-live",
            spicychat_fields: {
              title: snapshot.title || "",
              description: snapshot.ownerEditorPresent?.description === true ? snapshot.description || "" : "",
              greeting: snapshot.greeting || "",
              personality: snapshot.personality || "",
              scenario: snapshot.scenario || "",
              example_dialogues: snapshot.exampleDialogues || "",
              tags,
              visibility: snapshot.visibility || ""
            }
          }
        }
      }
    };
  }

  function lorebookJson(snapshot) {
    const lorebook = snapshot?.lorebook || {};
    return {
      format: "spicychat-qol-lorebook-backup",
      version: 2,
      exportedAt: new Date().toISOString(),
      currentLiveFetch: true,
      completeness: snapshot?.completeness || { details: true, entries: true },
      source: snapshot?.source || "current-live-api",
      entryOrderSource: snapshot?.entryOrderSource ?? null,
      ...(snapshot?.captureSummary?{captureSummary:snapshot.captureSummary}:{}),
      lorebook: {
        ...lorebook,
        entries: Array.isArray(snapshot?.entries) ? snapshot.entries : []
      }
    };
  }

  // Read the local durable import state only; no SpicyChat polling. A short
  // lease prevents a new persistent import from starting during this capture.
  async function acquireLorebookBackupLease(item, job, progress) {
    const runId = crypto.randomUUID();
    let waited = false, response, waitingJobId = null;
    const send = async action => {
      let timeout;
      try { return await Promise.race([runtimeMessage({type:"DS_LOREBOOK_IMPORT_JOB", action, bookId:item.id.toLowerCase(), runId, waitingJobId}), new Promise(resolve=>{timeout=setTimeout(()=>resolve(null),10000);})]); }
      finally {clearTimeout(timeout);}
    };
    const deadline = Date.now() + 60 * 60_000;
    while (!job.cancelled && pageKind() === "lorebooks" && Date.now() < deadline) {
      response = await send("backup-acquire");
      if (!response?.ok) {
        // Native WebView / custom builds without the persistent import handler
        // retain their existing verified capture path, not a fake lock.
        if (!response && (/Android/i.test(navigator.userAgent||"") || DS.featureBuildProfile?.isInstalled?.("lorebook-backup") === false)) return null;
        throw new Error(response?.error || "Lorebook import coordination unavailable. Reload QoL and retry.");
      }
      if (response.acquired) break;
      waited = true;
      if (response.importJobId && response.reason.startsWith("import-")) waitingJobId = response.importJobId;
      if (response.reason === "import-uncertain") progress("Waiting for the interrupted import to reconcile its pending save. Resume it in the editor, or cancel this backup.");
      else if (response.reason === "import-active") progress(`Waiting for active Lorebook import to finish (${response.processed ?? "?"}/${response.total ?? "?"})…`);
      else if (response.reason === "import-paused") progress("Import paused or interrupted. Waiting for you to resume or cancel it in the editor…");
      else progress("Waiting for another backup of this Lorebook…");
      await sleep(5000);
    }
    if (!response?.acquired || job.cancelled || pageKind() !== "lorebooks") {
      if(response?.acquired) await send("backup-release");
      throw new Error(job.cancelled ? "Backup cancelled." : "Lorebook backup wait ended. Retry from My Creations.");
    }
    let lost=false, busy=false, closed=false;
    const renew=async()=>{const r=await send("backup-renew");if(!r?.ok||!r.acquired)lost=true;return r;};
    const timer=setInterval(async()=>{if(busy||closed||lost)return;busy=true;try{await renew();}finally{busy=false;}},30000);
    if(waited) progress("Import or other backup finished. Reading the current Lorebook…");
    return {verifiedCount:waitingJobId && response.importJobId === waitingJobId ? response.verifiedCount : null, waited,
      async verify(){if(closed||lost||!(await renew())?.acquired||lost)throw Error("Lorebook backup coordination was interrupted; no incomplete backup was accepted. Retry.");},
      async release(){closed=true;clearInterval(timer);await send("backup-release");}
    };
  }

  async function fetchCurrent(kind, id, progress) {
    if (kind === "chatbots") {
      if (typeof DS.getCurrentOwnBotBackupData !== "function") throw new Error("Current chatbot backup reader is not ready.");
      return DS.getCurrentOwnBotBackupData(id);
    }
    if (typeof DS.getCurrentOwnLorebookBackupData !== "function") {
      await DS.optionalModuleLoader?.ensure?.("lorebook-tags");
    }
    if (typeof DS.getCurrentOwnLorebookBackupData !== "function") throw new Error("Current Lorebook backup reader is not ready.");
    return DS.getCurrentOwnLorebookBackupData(id, { progress,persistCapture:true });
  }

  async function fetchWithRetry(kind, id, job, progress) {
    let lastError = null;
    for (let attempt = 1; attempt <= 3; attempt += 1) {
      if (job.cancelled) throw new Error("Backup cancelled.");
      try { return await fetchCurrent(kind, id, progress); }
      catch (error) {
        lastError = error;
        // A failed full native capture is not a transient API failure. Do
        // not automatically repeat a potentially expensive editor crawl.
        if (kind === "lorebooks" && ["lorebook-editor-fallback-failed","lorebook-changing"].includes(error?.code)) break;
        if (attempt < 3) await sleep(attempt === 1 ? 500 : 1400);
      }
    }
    throw lastError || new Error("Current item could not be read.");
  }

  let crcTable = null;
  function crc32(bytes) {
    if (!crcTable) {
      crcTable = new Uint32Array(256);
      for (let n = 0; n < 256; n += 1) {
        let c = n;
        for (let k = 0; k < 8; k += 1) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
        crcTable[n] = c >>> 0;
      }
    }
    let crc = 0xffffffff;
    for (const byte of bytes) crc = crcTable[(crc ^ byte) & 0xff] ^ (crc >>> 8);
    return (crc ^ 0xffffffff) >>> 0;
  }

  function dosDateTime(date = new Date()) {
    const year = Math.max(1980, date.getFullYear());
    const time = ((date.getHours() & 31) << 11) | ((date.getMinutes() & 63) << 5) | ((Math.floor(date.getSeconds() / 2)) & 31);
    const day = ((year - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate();
    return { time, date: day };
  }

  function u16(view, offset, value) { view.setUint16(offset, value & 0xffff, true); }
  function u32(view, offset, value) { view.setUint32(offset, value >>> 0, true); }

  function storedZipBlob(files) {
    const encoder = new TextEncoder();
    const localParts = [];
    const centralParts = [];
    const now = dosDateTime();
    let offset = 0;

    for (const file of files) {
      const nameBytes = encoder.encode(String(file.name || "file.json").replace(/^\/+/, ""));
      const dataBytes = typeof file.data === "string" ? encoder.encode(file.data) : file.data;
      const data = dataBytes instanceof Uint8Array ? dataBytes : new Uint8Array(dataBytes || []);
      const crc = crc32(data);

      const local = new Uint8Array(30 + nameBytes.length);
      const lv = new DataView(local.buffer);
      u32(lv, 0, 0x04034b50); u16(lv, 4, 20); u16(lv, 6, 0x0800); u16(lv, 8, 0);
      u16(lv, 10, now.time); u16(lv, 12, now.date); u32(lv, 14, crc); u32(lv, 18, data.length); u32(lv, 22, data.length);
      u16(lv, 26, nameBytes.length); u16(lv, 28, 0); local.set(nameBytes, 30);
      localParts.push(local, data);

      const central = new Uint8Array(46 + nameBytes.length);
      const cv = new DataView(central.buffer);
      u32(cv, 0, 0x02014b50); u16(cv, 4, 20); u16(cv, 6, 20); u16(cv, 8, 0x0800); u16(cv, 10, 0);
      u16(cv, 12, now.time); u16(cv, 14, now.date); u32(cv, 16, crc); u32(cv, 20, data.length); u32(cv, 24, data.length);
      u16(cv, 28, nameBytes.length); u16(cv, 30, 0); u16(cv, 32, 0); u16(cv, 34, 0); u16(cv, 36, 0); u32(cv, 38, 0); u32(cv, 42, offset);
      central.set(nameBytes, 46);
      centralParts.push(central);
      offset += local.length + data.length;
    }

    const centralSize = centralParts.reduce((sum, part) => sum + part.length, 0);
    const end = new Uint8Array(22);
    const ev = new DataView(end.buffer);
    u32(ev, 0, 0x06054b50); u16(ev, 4, 0); u16(ev, 6, 0); u16(ev, 8, files.length); u16(ev, 10, files.length);
    u32(ev, 12, centralSize); u32(ev, 16, offset); u16(ev, 20, 0);
    return new Blob([...localParts, ...centralParts, end], { type: "application/zip" });
  }

  // Optional index in the existing v1 manifest. Original JSON files remain byte-for-byte
  // unchanged and older restore readers can ignore this additive manifest field.
  async function buildSctImportIndex(kind, files, manifest, items, cancelled) {
    const strictId = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    const id = value => {
      if (typeof value !== "string" || !strictId.test(value)) throw Error("Invalid native creation identity in SCT export.");
      return value.toLowerCase();
    };
    const uniqueIds = values => {
      const list = values.map(id);
      if (new Set(list).size !== list.length) throw Error("Duplicate native creation identity in SCT export.");
      return list;
    };
    if (!["chatbots", "lorebooks"].includes(kind) || files.length > 65533) throw Error("Unsupported SCT export size or creation type.");
    const requestedIds = uniqueIds(items.map(item => item.id));
    const success = new Set(uniqueIds(manifest.successfulIds));
    const failed = new Set(uniqueIds(manifest.failures.map(row => row.id)));
    const requested = new Set(requestedIds);
    if (manifest.requested !== requestedIds.length || manifest.succeeded !== success.size || manifest.failed !== failed.size || files.length !== success.size || [...success].some(x => !requested.has(x) || failed.has(x)) || [...failed].some(x => !requested.has(x))) throw Error("SCT export counts do not match the backup.");
    const remainingIds = requestedIds.filter(x => !success.has(x) && !failed.has(x));
    if (remainingIds.length && !cancelled) throw Error("SCT export has unaccounted creations.");
    const seen = new Set(), paths = new Set(), records = [];
    const encoder = new TextEncoder();
    let totalBytes = 0;
    for (const file of files) {
      const path = file.name;
      if (typeof path !== "string" || !path.startsWith(kind + "/") || path.split("/").length !== 2 || /[\\\u0000-\u001f]/.test(path) || paths.has(path)) throw Error("Invalid SCT backup path.");
      const raw = JSON.parse(file.data);
      const ext = raw.data?.extensions?.spicychat_qol;
      const bot = kind === "chatbots";
      const nativeId = id(bot ? ext?.spicychat_id : raw.lorebook?.id);
      if (!success.has(nativeId) || seen.has(nativeId) || !path.toLowerCase().endsWith(" - " + nativeId + ".json")) throw Error("SCT backup file identity mismatch.");
      if (bot ? raw.spec !== "chara_card_v2" || raw.spec_version !== "2.0" || ext.export_format !== "spicychat-qol-current-own-bot" || ext.export_version !== 1 : raw.format !== "spicychat-qol-lorebook-backup" || raw.version !== 2) throw Error("Unsupported SCT backup item format.");
      const count = bot ? null : raw.lorebook?.entries?.length;
      const entriesVerified = !bot && raw.completeness?.details === true && raw.completeness?.entries === true && raw.completeness?.entryCountVerified === true && Array.isArray(raw.lorebook.entries) && count === raw.lorebook.entryCount;
      const bytes = encoder.encode(file.data);
      totalBytes += bytes.length;
      if (totalBytes > 0xf0000000) throw Error("SCT export exceeds the ZIP32 safety limit. Select smaller batches.");
      const sha256 = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)), b => b.toString(16).padStart(2, "0")).join("");
      const references = bot && Array.isArray(ext.lorebook_ids) ? [...new Set(ext.lorebook_ids.filter(x => typeof x === "string" && strictId.test(x)).map(x => x.toLowerCase()))] : [];
      records.push({ type: bot ? "chatbot" : "lorebook", nativeId, path, bytes: bytes.length, sha256,
        definitionCoverage: bot ? (ext.owner_editor_verified === true && ext.owner_listing_checked === true ? "owner-editor-observed" : "unverified") : (entriesVerified ? "entry-count-verified" : "unverified"),
        imageCoverage: (bot ? ext.avatar_url : raw.lorebook?.image) ? "reference-only" : "unverified",
        associations: { lorebookIds: references, coverage: references.length ? "observed-references" : "unverified", nativePersistenceVerified: false },
        ...(bot ? { latestUnpublishedRevisionVerified: ext.latest_unpublished_revision_verified === true } : { entryCount: Number.isSafeInteger(count) ? count : null }) });
      seen.add(nativeId); paths.add(path);
    }
    return { schema: "spicychat-qol-sct-bulk-index", version: 1, requestedIds, remainingIds,
      cancelled: !!cancelled, complete: !cancelled && failed.size === 0 && remainingIds.length === 0,
      completenessScope: "requested-backup-items-only", records };
  }

  // Prepare a local, portable package from files exported with the EXISTING
  // owner-verified backup tool. Never reads cookies or touches the destination.
  async function readMigrationBackup(file, expectedKind) {
    if (!file || !/\.zip$/i.test(file.name) || file.size > 20 * 1024 * 1024) {
      throw new Error("Choose a My Creations backup ZIP smaller than 20 MB.");
    }
    const bytes = new Uint8Array(await file.arrayBuffer());
    const view = new DataView(bytes.buffer);
    let end = -1;
    for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i--) {
      if (view.getUint32(i, true) === 0x06054b50) { end = i; break; }
    }
    if (end < 0) throw new Error("ZIP directory not found.");
    const count = view.getUint16(end + 10, true);
    let position = view.getUint32(end + 16, true);
    if (count > 400 || position === 0xffffffff) throw new Error("Too many files or unsupported ZIP format.");
    const decoder = new TextDecoder();
    const files = [];
    let manifest = null;
    let uncompressedTotal = 0;
    const names = new Set();
    for (let i = 0; i < count; i++) {
      if (position + 46 > bytes.length || view.getUint32(position, true) !== 0x02014b50) throw new Error("Damaged ZIP directory.");
      const flags = view.getUint16(position + 8, true), method = view.getUint16(position + 10, true);
      const crc = view.getUint32(position + 16, true);
      const size = view.getUint32(position + 20, true), plain = view.getUint32(position + 24, true);
      const len = view.getUint16(position + 28, true), ext = view.getUint16(position + 30, true), comment = view.getUint16(position + 32, true);
      const offset = view.getUint32(position + 42, true);
      if (position + 46 + len + ext + comment > bytes.length) throw new Error("Incomplete ZIP directory.");
      const name = decoder.decode(bytes.subarray(position + 46, position + 46 + len));
      position += 46 + len + ext + comment;
      if (flags & 1 || method !== 0 || size !== plain || size > 3 * 1024 * 1024) throw new Error("Unsupported or oversized backup file.");
      if (offset + 30 > bytes.length || view.getUint32(offset, true) !== 0x04034b50) throw new Error("Incomplete backup entry.");
      const start = offset + 30 + view.getUint16(offset + 26, true) + view.getUint16(offset + 28, true);
      if (start + size > bytes.length) throw new Error("Truncated backup entry.");
      const data = bytes.subarray(start, start + size);
      if (crc32(data) !== crc) throw new Error("Corrupted backup entry detected.");
      if (name === "manifest.json") {
        try { manifest = JSON.parse(decoder.decode(data)); } catch { throw new Error("Backup manifest is invalid."); }
        continue;
      }
      if (name === "README.txt") continue;
      if (!name.startsWith(`${expectedKind}/`) || !/\.json$/i.test(name) ||
          name.split("/").length !== 2 || name.includes("..") || /[\\\u0000-\u001f]/.test(name) || names.has(name)) {
        throw new Error("Unexpected file path or repeated file in backup.");
      }
      names.add(name);
      uncompressedTotal += size;
      if (uncompressedTotal > 16 * 1024 * 1024) throw new Error("The export is too large to combine safely.");
      // Verify structure; never import or publish these files at this step.
      let parsed;
      try { parsed = JSON.parse(decoder.decode(data)); } catch { throw new Error("A saved creation contains invalid JSON."); }
      if (expectedKind === "chatbots" && (parsed?.spec !== "chara_card_v2" || !parsed?.data?.name)) {
        throw new Error("A chatbot backup is not a valid Character Card v2 file.");
      }
      if (expectedKind === "lorebooks" &&
          (parsed?.format !== "spicychat-qol-lorebook-backup" || !parsed?.lorebook || !Array.isArray(parsed?.lorebook?.entries))) {
        throw new Error("A Lorebook backup has an unexpected format.");
      }
      files.push({ name, data });
    }
    if (manifest?.format !== "spicychat-qol-my-creations-backup" || manifest.kind !== expectedKind || !files.length) {
      throw new Error(`Choose a verified ${expectedKind} ZIP from QoL My Creations.`);
    }
    if (files.length !== Number(manifest.succeeded)) throw new Error("Saved item count doesn't match the backup manifest.");
    return { files, manifest };
  }

  function showMigrationAssistant() {
    const ID = "ds-account-migration-modal";
    document.getElementById(ID)?.remove();
    const overlay = document.createElement("div"); overlay.id = ID; overlay.className = "ds-tool-modal-overlay";
    const dialog = document.createElement("section"); dialog.className = "ds-chat-bookmarks-modal";
    dialog.style.cssText = "max-height:85vh;overflow:auto;max-width:650px;padding:18px;";
    const heading = document.createElement("h2"); heading.textContent = "Account Migration Assistant";
    const instructions = document.createElement("p");
    instructions.textContent = "Step 1: Use Backup all chatbots and Backup all Lorebooks on their respective My Creations pages. Step 2: Select those two ZIPs here. Step 3: Download one combined migration package. On the new account, use QoL Import bot on Create Bot and the Lorebook importer for each Lorebook. Review everything before saving.";
    const makeField = (labelText) => {
      const label = document.createElement("label"); label.textContent = labelText;
      const input = document.createElement("input"); input.type = "file"; input.accept = ".zip,application/zip";
      input.style.cssText = "display:block;max-width:100%;margin:6px 0 12px";
      label.append(input); dialog.append(label); return input;
    };
    const warning = document.createElement("p");
    warning.textContent = "This creates private copies, not an ownership transfer. Keep the ZIP somewhere safe. Chats, memories, followers, published IDs, and images stored only as URLs won't move automatically. Lorebooks must be reattached manually.";
    dialog.append(heading, instructions, warning);
    const bots = makeField("Bot backup ZIP (optional)");
    const lorebooks = makeField("Lorebook backup ZIP (optional)");
    const status = document.createElement("p"); status.setAttribute("role", "status");
    const create = document.createElement("button"); create.type = "button"; create.textContent = "Create migration ZIP";
    create.addEventListener("click", async () => {
      create.disabled = true; status.textContent = "Checking selected backups locally…";
      try {
        if (!bots.files?.length && !lorebooks.files?.length) throw new Error("Choose at least one backup ZIP first.");
        const chosen = [];
        if (bots.files?.length) chosen.push(await readMigrationBackup(bots.files[0], "chatbots"));
        if (lorebooks.files?.length) chosen.push(await readMigrationBackup(lorebooks.files[0], "lorebooks"));
        const failures = chosen.flatMap(group => group.manifest.failures || []);
        const incompleteCount = chosen.reduce((sum, group) => sum + Math.max(0, Number(group.manifest.requested) - Number(group.manifest.succeeded) || 0), 0);
        if ((incompleteCount || failures.length || chosen.some(group => group.manifest.cancelled === true)) && !confirm(`${Math.max(incompleteCount, failures.length)} source items were not backed up, or a source export was interrupted. Continue with only the successfully verified files?`)) {
          status.textContent = "Cancelled; no package was downloaded."; return;
        }
        const payload = chosen.flatMap(group => group.files);
        if (payload.length + 2 > 350) throw new Error("This package would have too many files for the bot importer. Import smaller batches from the original ZIPs instead.");
        const exportedAt = new Date().toISOString();
        const manifest = {
          format: "spicychat-qol-account-migration", version: 1, exportedAt,
          counts: { chatbots: payload.filter(entry => entry.name.startsWith("chatbots/")).length,
            lorebooks: payload.filter(entry => entry.name.startsWith("lorebooks/")).length },
          missingCategories: ["chatbots", "lorebooks"].filter(kind => !chosen.some(group => group.manifest.kind === kind)),
          failedSourceItems: failures.length,
          incompleteSourceItems: Math.max(incompleteCount, failures.length),
          note: "Files are portable copies from owner-verified QoL bulk backups, not a transfer of ownership or conversation history."
        };
        const readme = `QoL Account Migration — reviewed local exports\n\n1. Sign in to your NEW SpicyChat account.\n2. Enable QoL bot import, open /chatbot/create, and choose Import bot. Select this ZIP and choose one bot. Review fields and save normally. Repeat per bot.\n3. Extract this ZIP and import each lorebooks/*.json using QoL's private Lorebook importer. Reattach Lorebooks manually after import.\n4. Restore pictures manually if their original URLs do not load.\n5. Compare counts and check any failures in the original backup ZIPs. Do not delete the old account until you have verified everything.\n\nThis package does NOT transfer conversations, memories, bot IDs, followers, or ownership. It does not save or publish anything.\n`;
        const files = [
          { name: "migration-manifest.json", data: JSON.stringify(manifest, null, 2) },
          { name: "README-MIGRATION.txt", data: readme },
          ...payload
        ];
        const blob = storedZipBlob(files);
        if (blob.size > 16 * 1024 * 1024) throw new Error("Combined ZIP exceeds the native 16 MB import limit. Import the two backups separately.");
        downloadBlob(blob, `spicychat-account-migration-${exportedAt.replace(/[:.]/g, "-")}.zip`);
        status.textContent = `Migration ZIP prepared: ${manifest.counts.chatbots} bots and ${manifest.counts.lorebooks} Lorebooks. No account data changed.`;
      } catch(error) { status.textContent = `Could not prepare migration ZIP: ${clean(error?.message || error, 300)}`; }
      finally { create.disabled = false; }
    });
    const close = document.createElement("button"); close.type = "button"; close.textContent = "Close";
    close.addEventListener("click", () => overlay.remove());
    dialog.append(status, create, document.createTextNode(" "), close);
    overlay.append(dialog); document.body.append(overlay);
    overlay.addEventListener("click", event => { if (event.target === overlay) overlay.remove(); });
  }

  function downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = filename;
    anchor.rel = "noopener";
    anchor.style.display = "none";
    (document.body || document.documentElement).appendChild(anchor);
    try { anchor.click(); } finally {
      anchor.remove();
      setTimeout(() => URL.revokeObjectURL(url), 120000);
    }
  }

  async function runPool(items, worker, job) {
    let next = 0;
    const runners = Array.from({ length: Math.min(CONCURRENCY, Math.max(1, items.length)) }, async () => {
      while (!job.cancelled) {
        const index = next++;
        if (index >= items.length) return;
        await worker(items[index], index);
        if(!job.cancelled)await sleep(0);
      }
    });
    await Promise.all(runners);
  }

  async function runBackup(kind, requestedItems = null, scope = "", forceSct = false) {
    if (activeJob) return;
    const button = document.querySelector(`#${BAR_ID} [data-role='backup']`);
    const select = document.querySelector(`#${BAR_ID} [data-role='select']`);
    const filter = document.querySelector(`#${BAR_ID} [data-role='filter']`);
    const cancel = document.querySelector(`#${BAR_ID} [data-role='cancel']`);
    const retry = document.querySelector(`#${BAR_ID} [data-role='retry']`);
    const sctOption = document.querySelector(`#${BAR_ID} [data-role='sct-index']`);
    const sct = forceSct || sctOption?.checked === true;
    if (sct && !globalThis.crypto?.subtle) { setStatus("SCT index requires secure browser hashing. Turn off the option for a normal backup."); return; }
    const job = { kind, scope, runId:crypto.randomUUID(), cancelled: false, completed: 0, failures: [], success: [], sct };
    if (sctOption) sctOption.disabled = true;
    activeJob = job;
    const leave=()=>cancelBackupJob(job);
    window.addEventListener("pagehide",leave,{once:true});
    DS.state.myCreationsBulkBackupRunning = true;
    if (button) button.disabled = true;
    if (select) select.disabled = true;
    if (filter) filter.hidden = true;
    if (cancel) cancel.hidden = false;
    if (retry) retry.hidden = true;
    const oldDetails = document.querySelector(`#${BAR_ID} [data-role="failure-details"]`);
    if (oldDetails) oldDetails.hidden = true;

    try {
      try { await DS.requestDownloadPermission?.(); } catch {}
      let items = requestedItems;
      if (!items) {
        setStatus(`Finding all owned ${kind === "chatbots" ? "chatbots" : "Lorebooks"}…`);
        items = await collectFullItems(kind);
      }
      if (!items?.length) throw new Error(`No owned ${kind === "chatbots" ? "chatbots" : "Lorebooks"} were found on this page.`);

      const exportedAt = new Date().toISOString();
      const files = [];
      let indexedBotMetadata = new Map();
      if (kind === "chatbots") {
        setStatus(`Reading chatbot dates from SpicyChat's index…`);
        if(job.cancelled)return;
        indexedBotMetadata = await fetchIndexedBotMetadata(items, job);
      }
      setStatus(`Fetching current owner ${kind === "chatbots" ? "chatbots" : "Lorebooks"}… 0 / ${items.length}`);

      await runPool(items, async item => {
        if (job.cancelled) return;
        let lease;
        const progress = message => { if (!job.cancelled) setStatus(`${item.name || item.id}: ${message}`); };
        try {
          if (kind === "lorebooks") lease = await acquireLorebookBackupLease(item, job, progress);
          let snapshot;
          try {
            snapshot = await fetchWithRetry(kind, item.id, job, message => {
              if (!job.cancelled && kind === "lorebooks") setStatus(`${item.name || item.id}: ${message}`);
            });
          } catch (error) {
            if (kind !== "chatbots") throw error;
            // Unlisted/reviewed bot APIs can redact creator-only fields.
            // Do not give up if the fresh hydrated owner editor can supply
            // them; never use local historical copies as a fallback.
            snapshot = { id: item.id, name: item.name || item.id, title: item.listedTitle || "",
              creator: item.creator || "", source: "character-api-unavailable" };
          }
          if (job.cancelled) return;
          // The listing may predate the import. A completed job's independently
          // verified count plus a fresh full capture can supersede that stale badge.
          // Never accept a mismatch on the basis of a partial or running job.
          let listingCount = item.listedEntryCount;
          if (kind === "lorebooks" && lease && Number.isSafeInteger(lease.verifiedCount) &&
              snapshot?.completeness?.entryCountVerified === true && snapshot.entries?.length === lease.verifiedCount &&
              listingCount !== lease.verifiedCount) {
            listingCount = lease.verifiedCount;
            progress(`Current verified entry count: ${listingCount} (listing was stale).`);
          }
          const nameMismatch = kind === "lorebooks" && item.name && snapshot?.lorebook?.name && !equivalentVisibleText(item.name, snapshot.lorebook.name);
          const countMismatch = kind === "lorebooks" && Number.isSafeInteger(listingCount) && listingCount !== snapshot?.entries?.length;
          if (nameMismatch || countMismatch) {
            // The owned-Lorebooks page disagrees with the API, which may be
            // serving an older revision. Try an actual editor capture rather
            // than labeling that API result a successful current backup.
            if (typeof DS.getCurrentOwnLorebookBackupDataFromEditor !== "function") {
              await DS.optionalModuleLoader?.ensure?.("lorebook-backup");
            }
            if (typeof DS.getCurrentOwnLorebookBackupDataFromEditor !== "function") {
              throw new Error("Lorebook details disagree with the live listing, and the editor verifier is unavailable.");
            }
            if (snapshot?.source?.includes("editor")) throw new Error("The current Lorebook editor disagrees with the listing. Refresh My Creations and retry.");
            snapshot = await DS.getCurrentOwnLorebookBackupDataFromEditor(item.id, { progress: message => {
              if (!job.cancelled) setStatus(`${item.name || item.id}: ${message}`);
            } });
            if ((item.name && (!snapshot?.lorebook?.name || !equivalentVisibleText(item.name, snapshot.lorebook.name))) ||
                (Number.isSafeInteger(listingCount) && listingCount !== snapshot?.entries?.length)) {
              throw new Error("Lorebook editor does not match the live owned-Lorebook listing; no stale copy was exported.");
            }
          }
          if (kind === "chatbots") {
            // A successful API request can still reflect an older published
            // revision. Compare it against the owner-scoped live listing and
            // retry once before rejecting an inconsistent export.
            let discrepancies = verifyAgainstOwnedList(snapshot, item);
            if (discrepancies.length) {
              // The API may contain an older published copy while the owner
              // editor has the current revision. Continue to editor capture,
              // which must independently agree with the owned listing.
              snapshot.apiDiscrepancies = discrepancies;
            }
          }
          if (kind === "chatbots") {
            setStatus(`Verifying current owner editor: ${job.completed + 1} / ${items.length}`);
            snapshot = await verifyBotViaRenderedEditor(snapshot, item, job);
            if(job.cancelled)return;
            const indexed = indexedBotMetadata.get(String(item.id || "").toLowerCase()) || null;
            snapshot.ownedVisibility = item.visibility || "";
            snapshot.ownedListingChecked = true;
            // The rendered owner editor is the actual source of truth for
            // creator-editable fields, not an SSR shell or public API alone.
            snapshot.ownerEditorVerified = !!snapshot.ownerEditorVerified;
            try{await DS.recordVerifiedOwnerAuditFields?.({...snapshot,id:item.id});}catch{/* Audit caching must not invalidate a verified backup. */}
            snapshot.reviewStatus = item.reviewStatus || (item.category === "review" ? "pending" : "");
            let usedIndexedMetadata = false;
            if (!snapshot.createdAt && indexed?.createdAt) {
              snapshot.createdAt = indexed.createdAt;
              usedIndexedMetadata = true;
            }
            if (!snapshot.updatedAt && indexed?.updatedAt) {
              snapshot.updatedAt = indexed.updatedAt;
              usedIndexedMetadata = true;
            }
            if (usedIndexedMetadata) {
              const source = clean(snapshot.source || "current-live", 220);
              if (!/typesense-metadata/i.test(source)) snapshot.source = `${source}+typesense-metadata`;
            }

            const substantialFields = [snapshot?.greeting, snapshot?.personality, snapshot?.scenario, snapshot?.exampleDialogues]
              .filter(value => !!clean(value, 24000));
            if (!substantialFields.length) {
              throw new Error("Current chatbot definition was empty/redacted; backup was not accepted as successful.");
            }
            if ((!snapshot.name || snapshot.name === item.id) && item.name) snapshot.name = item.name;
            const payload = botPortableJson(snapshot);
            const name = safeFilename(snapshot.name || item.name || item.id, "chatbot");
            files.push({ name: `chatbots/${name} - ${item.id}.json`, data: JSON.stringify(payload, null, 2) });
          } else {
            if (snapshot?.lorebook && (!snapshot.lorebook.name || snapshot.lorebook.name === item.id) && item.name) snapshot.lorebook.name = item.name;
            if (!Array.isArray(snapshot?.entries) || snapshot?.completeness?.details !== true ||
                snapshot?.completeness?.entries !== true || snapshot?.completeness?.entryCountVerified !== true ||
                Number(snapshot?.lorebook?.entryCount) !== snapshot.entries.length ||
                String(snapshot?.lorebook?.id || "").toLowerCase() !== item.id.toLowerCase()) {
              throw new Error("Live Lorebook backup did not confirm a complete matching entry list.");
            }
            await lease?.verify();
            if (job.cancelled) return;
            const payload = lorebookJson(snapshot);
            const name = safeFilename(snapshot?.lorebook?.name || item.name || item.id, "lorebook");
            files.push({ name: `lorebooks/${name} - ${item.id}.json`, data: JSON.stringify(payload, null, 2) });
          }
          job.success.push(item.id);
        } catch (error) {
          if (!job.cancelled) job.failures.push({ id: item.id, name: item.name || "", ...(kind === "lorebooks" ? { listedEntryCount: item.listedEntryCount ?? null } : {}), error: clean(error?.message || error, 500) || "Unknown error; see support diagnostics." });
        } finally {
          await lease?.release();
          job.completed += 1;
          if (!job.cancelled) setStatus(`Fetching current owner ${kind === "chatbots" ? "chatbots" : "Lorebooks"}… ${job.completed} / ${items.length}${job.failures.length ? ` · ${job.failures.length} failed. Latest: ${failureText(job.failures[job.failures.length - 1])}` : ""}`);
        }
      }, job);

      if (job.cancelled && (!sct || !job.keepPartial)) {
        setStatus("Bulk backup cancelled. Nothing was downloaded.");
        return;
      }

      const manifest = {
        format: "spicychat-qol-my-creations-backup",
        version: 1,
        qolVersion: chrome.runtime?.getManifest?.().version || "0.2.37",
        exportedAt,
        source: "fresh-live-spicychat",
        historyIncluded: false,
        kind,
        selection: job.scope || (requestedItems ? "selected-or-retry" : "all"),
        freshnessNote: kind === "chatbots"
          ? "Each successful bot has a fresh owner-scoped list, character API request and read-only capture of the hydrated owner editor. Failed editor verification does not produce a bot file. Unsaved changes in another browser tab are not included."
          : "Entries came from fresh live Lorebook API responses or a new owner-editor capture; saved local history is not used as export data.",
        reviewDataNote: kind === "chatbots" && items.some(item => item.category === "review")
          ? "Under Review bots were fetched from the current owner API. Whether a pending edit or the last approved revision is returned is not independently verified."
          : null,
        categories: kind === "chatbots" ? items.reduce((counts, item) => {
          const key = item.category || "unknown";
          counts[key] = (counts[key] || 0) + 1;
          return counts;
        }, {}) : {},
        requested: items.length,
        succeeded: job.success.length,
        failed: job.failures.length,
        successfulIds: job.success,
        failures: job.failures
      };
      if (sct) {
        if (cancel) cancel.hidden = true;
        setStatus("Preparing SCT import index locally…");
        manifest.sctImport = await buildSctImportIndex(kind, files, manifest, items, job.cancelled);
        // The legacy manifest remains readable. Interrupted items are not errors or deletions.
        if (job.cancelled && !job.keepPartial) return;
        manifest.cancelled = manifest.sctImport.cancelled;
        manifest.remaining = manifest.sctImport.remainingIds.length;
      }
      files.unshift({ name: "manifest.json", data: JSON.stringify(manifest, null, 2) });
      files.push({
        name: "README.txt",
        data: "SpicyChat QoL My Creations backup\n\nFor each successful chatbot, the export reads the live owner listing and character API, then opens an authenticated, read-only editor helper to capture current saved creator fields and tags. Failed helper verification is reported rather than replaced by cached history. This does not capture unsaved edits in other open tabs. Lorebooks use fresh paged API entries with an editor fallback when the API fails or disagrees with the listing. See manifest.json for per-file source and errors.\n"
      });

      const stamp = exportedAt.replace(/[:.]/g, "-");
      const label = kind === "chatbots" ? "chatbots" : "lorebooks";
      downloadBlob(storedZipBlob(files), `spicychat-my-creations-${label}-${stamp}.zip`);
      lastFailures = job.failures.map(row => ({ ...row }));
      lastFailureKind = kind;
      lastRetrySct = sct;
      lastRetryRemaining = !!manifest.sctImport?.remainingIds.length;
      if (lastRetryRemaining) {
        const remaining = new Set(manifest.sctImport.remainingIds);
        lastFailures.push(...items.filter(item => remaining.has(String(item.id).toLowerCase())).map(item => ({ ...item, error: "Not completed before cancellation" })));
      }
      lastBackupSummary = sct ? `SCT-indexed backup ZIP prepared: ${job.success.length} ${label} · ${job.failures.length} failed · ${manifest.remaining} remaining${manifest.sctImport.cancelled ? " · interrupted" : ""}. Import the original files in SCT when supported.${lastFailures.length ? " Retry remaining/failed items without repeating successful items." : ""}` : backupSummary(label, job.success.length, lastFailures);
      setStatus(lastBackupSummary);
      const liveBar = document.getElementById(BAR_ID);
      if (liveBar?.dataset.kind === kind) renderBackupFailures(liveBar, kind);
      DS.diagUserAction?.("my-creations-backup", "download", { kind, succeeded: job.success.length, failed: job.failures.length });
    } catch (error) {
      setStatus(job.cancelled ? "Bulk backup cancelled." : `Backup failed: ${error?.message || String(error)}`);
    } finally {
      window.removeEventListener("pagehide",leave);
      activeJob = null;
      DS.state.myCreationsBulkBackupRunning = false;
      updateSelectionCounts();
      if (sctOption) sctOption.disabled = false;
      if (button) button.disabled = false;
      if (select) select.disabled = false;
      if (filter) filter.hidden = false;
      if (cancel) cancel.hidden = true;
      const liveBar = document.getElementById(BAR_ID);
      if (liveBar?.dataset.kind === kind) {
        const liveRetry = liveBar.querySelector('[data-role="retry"]');
        if (liveRetry?.hidden && lastFailureKind === kind && lastFailures.length) renderBackupFailures(liveBar, kind);
      }
    }
  }

  function failureText(row) {
    return `${row.name || row.id}: ${row.error || "Unknown error; see support diagnostics."}`;
  }

  function backupSummary(label, succeeded, failures) {
    if (!failures.length) return `Backup ZIP prepared: ${succeeded} current ${label}.`;
    const prefix = succeeded ? `Backup ZIP prepared: ${succeeded} current ${label}` : `No ${label} backed up; failure report ZIP prepared`;
    return `${prefix} · ${failures.length} failed. ${failures.length === 1 ? failureText(failures[0]) : `Latest: ${failureText(failures[failures.length - 1])}`} Retry failed is available.`;
  }

  function renderBackupFailures(bar, kind) {
    const rows = lastFailureKind === kind ? lastFailures : [];
    const retry = bar.querySelector('[data-role="retry"]');
    if (retry) { retry.hidden = !rows.length; retry.textContent = `${lastRetryRemaining ? "Retry remaining / failed" : "Retry failed"} (${rows.length})`; }
    const details = bar.querySelector('[data-role="failure-details"]');
    if (!details) return;
    details.hidden = rows.length < 2;
    details.open = false;
    details.querySelector('summary').textContent = `View remaining / failed items (${rows.length})`;
    const list = details.querySelector('ul');
    list.replaceChildren();
    // Render potentially long lists only when requested. Use textContent for
    // untrusted creator names and errors; never interpret them as HTML.
    details.ontoggle = () => {
      if (!details.open || details.hidden || list.childElementCount) return;
      const fragment = document.createDocumentFragment();
      for (const row of rows) {
        const li = document.createElement('li');
        li.textContent = failureText(row);
        fragment.append(li);
      }
      list.append(fragment);
    };
  }

  function setStatus(message) {
    const node = document.querySelector(`#${BAR_ID} [data-role='status']`);
    if (node) node.textContent = String(message || "");
  }

  function selectionStatus(message) {
    const node = document.querySelector(`#${SELECT_ID} [data-role="selection-status"]`);
    if (node) node.textContent = message;
  }

  function selectionLabel(category) {
    return ({ public: "Public", private: "Private", unlisted: "Unlisted", review: "Under Review" })[category] || "Unknown";
  }

  function updateSelectionCounts() {
    const panel = document.getElementById(SELECT_ID);
    if (!panel) return;
    const count = panel.querySelector('[data-role="selected-count"]');
    if (count) count.textContent = `${selectedIds.size} selected / ${selectionItems.length} found`;
    const run = panel.querySelector('[data-role="backup-selected"]');
    if (run) { run.disabled = !selectedIds.size || !!activeJob; run.textContent = `Backup selected (${selectedIds.size})`; }
    for (const button of document.querySelectorAll(`.${SELECT_CLASS}`)) {
      const selected = selectedIds.has(button.dataset.id);
      button.setAttribute("aria-pressed", selected ? "true" : "false");
      button.textContent = selected ? "✓" : "+";
    }
    for (const checkbox of panel.querySelectorAll('input[data-ds-backup-select-id]')) {
      checkbox.checked = selectedIds.has(checkbox.dataset.dsBackupSelectId);
    }
  }

  function toggleSelected(id) {
    if (!selectionItems.some(row => row.id === id)) return;
    if (selectedIds.has(id)) selectedIds.delete(id); else selectedIds.add(id);
    updateSelectionCounts();
  }

  function cardsWithIds() {
    const byName = new Map();
    for (const item of selectionItems) {
      const name = normalizeName(item.name);
      if (!byName.has(name)) byName.set(name, []);
      byName.get(name).push(item);
    }
    const used = new Set();
    const cards = selectionKind === "chatbots" ? ownedCards() :
      [...document.querySelectorAll("a[href*='/lorebook/']")].map(node => lorebookCardForAnchor(node)).filter(Boolean);
    for (const card of new Set(cards)) {
      if (!(card instanceof Element)) continue;
      let id = "";
      const anchor = card.querySelector(selectionKind === "chatbots" ? "a[href*='/chat/'],a[href*='/chatbot/']" : "a[href*='/lorebook/']");
      if (anchor) id = itemIdFromHref(anchor.getAttribute("href") || anchor.href, selectionKind);
      if (!id && selectionKind === "chatbots") {
        const name = normalizeName(ownedCardName(card));
        const candidates = byName.get(name) || [];
        const review = /\bunder review\b/i.test(card.textContent || "");
        id = (candidates.find(row => !used.has(row.id) && (review ? row.category === "review" : row.category !== "review")) ||
          candidates.find(row => !used.has(row.id)))?.id || "";
      }
      if (id && !used.has(id)) { used.add(id); yieldCard(card, id); }
    }
  }

  function yieldCard(card, id) {
    let button = card.querySelector(`.${SELECT_CLASS}`);
    if (!button) {
      button = document.createElement("button");
      button.type = "button";
      button.className = SELECT_CLASS;
      button.dataset.dsOwned = "1";
      button.dataset.dsOwner = "qol";
      button.title = "Toggle this item for backup";
      button.addEventListener("click", event => {
        event.preventDefault(); event.stopPropagation();
        toggleSelected(button.dataset.id);
      });
      card.appendChild(button);
    }
    button.dataset.id = id;
    const active = selectedIds.has(id);
    button.textContent = active ? "✓" : "+";
    button.setAttribute("aria-pressed", active ? "true" : "false");
  }

  function refreshSelectionCards() {
    if (!selectionKind || !document.getElementById(SELECT_ID)) return;
    cardsWithIds();
    updateSelectionCounts();
  }

  function watchSelectionCards() {
    selectionObserver?.disconnect();
    if (!document.body) return;
    selectionObserver = new MutationObserver(mutations => {
      if (!mutations.some(m => [...m.addedNodes].some(node => node instanceof Element && !node.closest?.('[data-ds-owned="1"]')))) return;
      clearTimeout(selectionTimer);
      selectionTimer = setTimeout(refreshSelectionCards, 120);
    });
    selectionObserver.observe(document.body, { subtree: true, childList: true });
  }

  function closeSelection() {
    selectionKind = "";
    selectionItems = [];
    selectedIds.clear();
    selectionObserver?.disconnect();
    selectionObserver = null;
    clearTimeout(selectionTimer);
    document.querySelectorAll(`.${SELECT_CLASS}`).forEach(node => node.remove());
    document.getElementById(SELECT_ID)?.remove();
  }

  function renderSelectionList() {
    const panel = document.getElementById(SELECT_ID);
    if (!panel) return;
    const list = panel.querySelector('[data-role="selection-list"]');
    const search = normalizeName(panel.querySelector('[data-role="selection-search"]')?.value || "");
    const fragment = document.createDocumentFragment();
    let visibleCount = 0;
    for (const item of selectionItems) {
      if (search && !normalizeName(item.name).includes(search) && !selectionLabel(item.category).toLowerCase().includes(search)) continue;
      visibleCount += 1;
      const label = document.createElement("label");
      label.className = "ds-backup-choice";
      const checkbox = document.createElement("input");
      checkbox.type = "checkbox";
      checkbox.dataset.dsBackupSelectId = item.id;
      checkbox.checked = selectedIds.has(item.id);
      checkbox.addEventListener("change", () => toggleSelected(item.id));
      const name = document.createElement("span");
      name.textContent = item.name || item.id;
      const category = document.createElement("small");
      category.textContent = selectionKind === "chatbots" ? selectionLabel(item.category) : "Lorebook";
      label.append(checkbox, name, category);
      fragment.append(label);
    }
    list.replaceChildren(fragment);
    if (!visibleCount) list.textContent = "No matching items.";
    updateSelectionCounts();
  }

  function buildSelectionPanel(kind) {
    const panel = document.createElement("div");
    panel.id = SELECT_ID;
    panel.dataset.dsOwned = "1";
    panel.dataset.dsOwner = "qol";
    panel.dataset.dsFeature = "my-creations-backup-select";
    const header = document.createElement("div");
    header.className = "ds-backup-select-header";
    const title = document.createElement("strong");
    title.textContent = kind === "chatbots" ? "Select chatbots to backup" : "Select Lorebooks to backup";
    const count = document.createElement("span");
    count.dataset.role = "selected-count";
    const close = document.createElement("button");
    close.type = "button"; close.textContent = "Done"; close.addEventListener("click", closeSelection);
    header.append(title, count, close);
    const controls = document.createElement("div"); controls.className = "ds-backup-select-controls";
    const search = document.createElement("input");
    search.dataset.role = "selection-search";
    search.placeholder = "Search your creations…";
    search.setAttribute("aria-label", "Search backup selection");
    search.addEventListener("input", renderSelectionList);
    controls.appendChild(search);
    const choose = (label, category, fromFiltered = false) => {
      const button = document.createElement("button"); button.type = "button"; button.textContent = label;
      button.addEventListener("click", () => {
        if (category === "clear") selectedIds.clear();
        else {
          const query = normalizeName(search.value);
          for (const item of selectionItems) {
            if (category !== "all" && category !== item.category) continue;
            if (fromFiltered && query && !normalizeName(item.name).includes(query) && !selectionLabel(item.category).toLowerCase().includes(query)) continue;
            selectedIds.add(item.id);
          }
        }
        updateSelectionCounts();
      });
      controls.appendChild(button);
    };
    choose("Select all", "all");
    choose("Select shown", "all", true);
    choose("Clear", "clear");
    if (kind === "chatbots") {
      for (const category of ["public", "private", "unlisted", "review"]) choose(selectionLabel(category), category);
    }
    const list = document.createElement("div"); list.className = "ds-backup-choice-list"; list.dataset.role = "selection-list";
    const footer = document.createElement("div"); footer.className = "ds-backup-select-footer";
    const status = document.createElement("span"); status.dataset.role = "selection-status";
    const run = document.createElement("button"); run.type = "button"; run.dataset.role = "backup-selected";
    run.addEventListener("click", () => {
      if (!selectedIds.size || activeJob) return;
      const items = selectionItems.filter(item => selectedIds.has(item.id));
      runBackup(kind, items, "selected");
    });
    footer.append(status, run);
    panel.append(header, controls, list, footer);
    return panel;
  }

  async function openSelection(kind) {
    if (selectionLoading || activeJob) return;
    if (selectionKind === kind && document.getElementById(SELECT_ID)) { closeSelection(); return; }
    selectionLoading = true;
    const opener = document.querySelector(`#${BAR_ID} [data-role="select"]`);
    if (opener) opener.disabled = true;
    closeSelection();
    setStatus(`Loading ${kind === "chatbots" ? "chatbot" : "Lorebook"} selection…`);
    try {
      const items = await collectFullItems(kind);
      if (!items.length) throw new Error("No creations were found for selection.");
      if (pageKind() !== kind) return;
      selectionKind = kind;
      selectionItems = items;
      selectedIds.clear();
      const panel = buildSelectionPanel(kind);
      const bar = document.getElementById(BAR_ID);
      if (!bar) return;
      bar.insertAdjacentElement("afterend", panel);
      renderSelectionList();
      refreshSelectionCards();
      watchSelectionCards();
      setStatus(`${items.length} ${kind === "chatbots" ? "chatbots" : "Lorebooks"} available for selection.`);
    } catch (error) {
      setStatus(`Selection failed: ${clean(error?.message || error, 300)}`);
      closeSelection();
    } finally {
      selectionLoading = false;
      if (opener) opener.disabled = false;
    }
  }

  async function backupByCategory(kind, category) {
    if (activeJob) return;
    setStatus(`Finding ${selectionLabel(category).toLowerCase()} chatbots…`);
    try {
      const all = await collectFullItems(kind);
      const chosen = all.filter(item => item.category === category);
      if (!chosen.length) { setStatus(`No ${selectionLabel(category).toLowerCase()} chatbots found.`); return; }
      await runBackup(kind, chosen, category);
    } catch (error) { setStatus(`Status backup failed: ${clean(error?.message || error, 300)}`); }
  }

  function ensureStyle() {
    if (document.getElementById(STYLE_ID)) return;
    const style = document.createElement("style");
    style.id = STYLE_ID;
    style.dataset.dsOwned = "1";
    style.textContent = `
      #${BAR_ID}{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin:10px 0 4px;padding:8px 10px;border:1px solid rgba(148,163,184,.26);border-radius:10px;background:rgba(31,41,55,.12);font:12px/1.35 system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif}
      #${BAR_ID} strong{font-size:12px;white-space:nowrap}
      #${BAR_ID} [data-role="status"]{opacity:.75;flex:1 1 260px;min-width:0;overflow-wrap:anywhere}
      #${BAR_ID} [data-role="failure-details"]{flex:1 1 100%;min-width:0;overflow-wrap:anywhere}
      #${BAR_ID} [data-role="failure-details"] ul{max-height:220px;overflow:auto;margin:6px 0;padding-inline-start:20px}
      #${BAR_ID} [data-role="failure-details"] li{margin:4px 0}
      #${BAR_ID} button{appearance:none;border:1px solid rgba(148,163,184,.34);border-radius:7px;background:rgba(55,65,81,.64);color:inherit;padding:5px 8px;cursor:pointer;font:600 11px/1.15 inherit;white-space:nowrap}
      #${BAR_ID} button:hover:not(:disabled){background:rgba(75,85,99,.88)}
      #${BAR_ID} button:disabled{opacity:.55;cursor:default}
      #${BAR_ID} details{position:relative}
      #${BAR_ID} summary{cursor:pointer;border:1px solid rgba(148,163,184,.34);border-radius:7px;padding:5px 8px;background:rgba(55,65,81,.64);font-size:11px;font-weight:600}
      #${BAR_ID} details[open] .ds-backup-filter-menu{position:absolute;top:100%;left:0;z-index:500;min-width:155px;display:flex;flex-direction:column;gap:5px;padding:7px;border:1px solid rgba(148,163,184,.35);border-radius:8px;background:rgba(17,24,39,.98)}
      #${SELECT_ID}{position:relative;z-index:20;margin:8px 0 12px;padding:10px;border:1px solid rgba(168,85,247,.5);border-radius:10px;background:rgba(31,41,55,.52);font:12px/1.4 system-ui,sans-serif}
      #${SELECT_ID} button{appearance:none;border:1px solid rgba(148,163,184,.4);border-radius:7px;padding:6px 9px;background:rgba(55,65,81,.78);color:inherit;cursor:pointer;font:600 11px/1.2 system-ui,sans-serif}
      #${SELECT_ID} button:hover:not(:disabled){background:rgba(88,28,135,.83)}
      #${SELECT_ID} button:disabled{opacity:.55;cursor:default}
      #${SELECT_ID} .ds-backup-select-header,#${SELECT_ID} .ds-backup-select-controls,#${SELECT_ID} .ds-backup-select-footer{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:9px}
      #${SELECT_ID} .ds-backup-select-header span{margin-right:auto;opacity:.75}
      #${SELECT_ID} .ds-backup-select-controls input{min-width:175px;flex:1 1 220px;background:rgba(17,24,39,.6);color:inherit;border:1px solid rgba(148,163,184,.4);border-radius:7px;padding:6px}
      #${SELECT_ID} .ds-backup-choice-list{max-height:330px;overflow-y:auto;display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:4px 12px;margin:8px 0}
      #${SELECT_ID} .ds-backup-choice{display:flex;align-items:center;gap:7px;min-width:0;padding:5px;cursor:pointer;border-bottom:1px solid rgba(148,163,184,.11)}
      #${SELECT_ID} .ds-backup-choice span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;flex:1}
      #${SELECT_ID} .ds-backup-choice small{opacity:.65;font-size:10px;white-space:nowrap}
      #${SELECT_ID} .ds-backup-select-footer span{flex:1 1 220px;opacity:.8}
      #${SELECT_ID} [data-role="backup-selected"]{background:rgba(126,34,206,.9);border-color:rgba(168,85,247,.65)}
      .${SELECT_CLASS}{position:absolute!important;z-index:85!important;left:6px!important;top:6px!important;width:28px!important;height:28px!important;border:1px solid rgba(216,180,254,.9)!important;border-radius:8px!important;background:rgba(88,28,135,.92)!important;color:white!important;cursor:pointer!important;font:bold 17px/1 system-ui!important}
      .${SELECT_CLASS}[aria-pressed="true"]{background:rgba(126,34,206,.98)!important}
      .ds-my-lorebook-edit-button{display:inline-flex;align-items:center;justify-content:center;width:28px;height:28px;flex:0 0 28px;border-radius:7px;color:inherit;text-decoration:none;background:transparent}
      .ds-my-lorebook-edit-button:hover{background:rgba(148,163,184,.16)}
      .ds-my-lorebook-edit-button svg{width:18px;height:18px;stroke:currentColor;fill:none;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
    `;
    (document.head || document.documentElement).appendChild(style);
  }

  function placeBar(kind, bar) {
    if (!(bar instanceof Element)) return false;
    const tab = document.querySelector(`a[data-testid="creation-tab-${kind}"]`);
    const menu = tab?.closest?.("menu");
    if (!menu?.parentElement) return false;

    // Keep the backup controls inside the My Creations content column: directly
    // below Chatbots / Lorebooks / Groups / Voices and above the card grid.
    if (bar.previousElementSibling !== menu || bar.parentElement !== menu.parentElement) {
      menu.insertAdjacentElement("afterend", bar);
    }
    return true;
  }

  function buildBar(kind) {
    ensureStyle();
    const bar = document.createElement("div");
    bar.id = BAR_ID;
    bar.dataset.dsOwned = "1";
    bar.dataset.dsOwner = "qol";
    bar.dataset.dsFeature = "my-creations-backup";

    const title = document.createElement("strong");
    title.textContent = "QoL My Creations backup";
    const status = document.createElement("span");
    status.dataset.role = "status";
    status.textContent = kind === "chatbots"
      ? "Downloads every owned chatbot, including bots Under Review, as one ZIP."
      : "Downloads every current Lorebook and its current entries as one ZIP.";

    const backup = document.createElement("button");
    backup.type = "button";
    backup.dataset.role = "backup";
    backup.textContent = kind === "chatbots" ? "Backup all chatbots" : "Backup all Lorebooks";
    backup.title = "Loads the rest of this My Creations list, then fetches each current live item. Local version history is not exported.";
    backup.addEventListener("click", () => runBackup(kind));

    const select = document.createElement("button");
    select.type = "button";
    select.dataset.role = "select";
    select.textContent = kind === "chatbots" ? "Select bots to backup" : "Select Lorebooks to backup";
    select.addEventListener("click", () => openSelection(kind));

    let filter = null;
    if (kind === "chatbots") {
      filter = document.createElement("details");
      filter.dataset.role = "filter";
      const summary = document.createElement("summary");
      summary.textContent = "Backup by status";
      const menu = document.createElement("div");
      menu.className = "ds-backup-filter-menu";
      for (const category of ["public", "private", "unlisted", "review"]) {
        const option = document.createElement("button");
        option.type = "button";
        option.textContent = selectionLabel(category);
        option.addEventListener("click", () => { filter.open = false; backupByCategory(kind, category); });
        menu.appendChild(option);
      }
      filter.append(summary, menu);
    }

    const cancel = document.createElement("button");
    cancel.type = "button";
    cancel.dataset.role = "cancel";
    cancel.textContent = "Cancel";
    cancel.hidden = true;
    cancel.addEventListener("click", () => {
      if (!activeJob) return;
      cancelBackupJob(activeJob,activeJob.sct===true);
      cancel.disabled = true;
      setStatus(activeJob.sct ? "Stopping capture; preparing completed items for local SCT export…" : "Cancelling after the current requests finish…");
      setTimeout(() => { cancel.disabled = false; }, 1000);
    });

    const retry = document.createElement("button");
    retry.type = "button";
    retry.dataset.role = "retry";
    retry.textContent = "Retry failed";
    retry.hidden = !(lastFailureKind === kind && lastFailures.length);
    if (!retry.hidden) retry.textContent = `${lastRetryRemaining ? "Retry remaining / failed" : "Retry failed"} (${lastFailures.length})`;
    retry.addEventListener("click", () => {
      if (!lastFailures.length || lastFailureKind !== kind) return;
      runBackup(kind, lastFailures.map(row => ({ ...row })), "selected-or-retry", lastRetrySct);
    });

    const sctLabel = document.createElement("label");
    const sctIndex = document.createElement("input");
    sctIndex.type = "checkbox"; sctIndex.dataset.role = "sct-index";
    sctLabel.append(sctIndex, document.createTextNode(" Include SCT import index"));
    sctLabel.title = "Optional local package index with native IDs and hashes. Cancel saves completed items; retry remaining items in this tab. SCT bulk import support is required. No upload or publishing.";
    bar.append(title, status, backup, select, sctLabel);
    if (settings().enableAccountMigrationAssistant === true) {
      const migrate = document.createElement("button");
      migrate.type = "button"; migrate.dataset.role = "migration";
      migrate.textContent = "Move to another account";
      migrate.addEventListener("click", showMigrationAssistant);
      bar.append(migrate);
    }
    if (filter) bar.appendChild(filter);
    const failureDetails = document.createElement("details");
    failureDetails.dataset.role = "failure-details";
    failureDetails.hidden = true;
    failureDetails.append(document.createElement("summary"), document.createElement("ul"));
    bar.append(cancel, retry, failureDetails);
    if (!activeJob && lastFailureKind === kind) {
      status.textContent = lastBackupSummary;
      renderBackupFailures(bar, kind);
    }

    // Do not fall back to #root while React is still mounting. That placed the
    // bar above SpicyChat's entire shell/logo. If the tab row is not ready yet,
    // leave the bar unmounted; the next normal QoL pass will place it correctly.
    return placeBar(kind, bar) ? bar : null;
  }

  function lorebookCardForAnchor(anchor) {
    let node = anchor;
    for (let depth = 0; node && depth < 9; depth += 1, node = node.parentElement) {
      if (!(node instanceof Element)) continue;
      const cls = String(node.className || "");
      if (/\bgroup\b/.test(cls) && /rounded-xl/.test(cls) && node.querySelector("svg.lucide-ellipsis-vertical")) return node;
    }
    return null;
  }

  function pencilLink(id) {
    const link = document.createElement("a");
    link.className = "ds-my-lorebook-edit-button";
    link.dataset.dsOwned = "1";
    link.dataset.dsOwner = "qol";
    link.dataset.dsFeature = "my-creations-backup";
    link.href = `/lorebook/edit/${encodeURIComponent(id)}`;
    link.title = "Edit Lorebook";
    link.setAttribute("aria-label", "Edit Lorebook");
    link.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z"></path><path d="m15 5 4 4"></path></svg>';
    return link;
  }

  function addLorebookEditButtons() {
    if (pageKind() !== "lorebooks") return;
    for (const anchor of document.querySelectorAll("a[href*='/lorebook/']")) {
      if (!(anchor instanceof HTMLAnchorElement) || anchor.classList.contains("ds-my-lorebook-edit-button")) continue;
      const id = itemIdFromHref(anchor.getAttribute("href") || anchor.href, "lorebooks");
      if (!UUID_RE.test(id)) continue;
      const card = lorebookCardForAnchor(anchor);
      if (!card || card.querySelector(`.ds-my-lorebook-edit-button[data-ds-lorebook-id="${CSS.escape(id)}"]`)) continue;
      const ellipsis = card.querySelector("svg.lucide-ellipsis-vertical");
      const menuRoot = ellipsis?.closest?.("div.relative");
      const parent = menuRoot?.parentElement;
      if (!parent) continue;
      const link = pencilLink(id);
      link.dataset.dsLorebookId = id;
      parent.insertBefore(link, menuRoot);
    }
  }

  function ctrlOpenEditor(event) {
    if (pageKind() !== "lorebooks" || !(event.ctrlKey || event.metaKey)) return;
    const target = event.target instanceof Element ? event.target : null;
    const ellipsis = target?.closest?.("svg.lucide-ellipsis-vertical");
    if (!ellipsis) return;
    const card = lorebookCardForAnchor(ellipsis);
    if (!card) return;
    const anchor = [...card.querySelectorAll("a[href*='/lorebook/']")].find(node => !node.classList.contains("ds-my-lorebook-edit-button"));
    const id = itemIdFromHref(anchor?.getAttribute("href") || anchor?.href, "lorebooks");
    if (!UUID_RE.test(id)) return;
    event.preventDefault();
    event.stopPropagation();
    event.stopImmediatePropagation?.();
    window.open(`/lorebook/edit/${encodeURIComponent(id)}`, "_blank", "noopener");
  }

  function installShortcut() {
    if (shortcutInstalled) return;
    shortcutInstalled = true;
    document.addEventListener("click", ctrlOpenEditor, true);
  }

  function removeShortcut() {
    if (!shortcutInstalled) return;
    shortcutInstalled = false;
    document.removeEventListener("click", ctrlOpenEditor, true);
  }

  DS.applyMyCreationsBackupTools = function applyMyCreationsBackupTools() {
    const kind = pageKind();
    const cfg = settings();
    const enabled = cfg.enabled !== false;
    const bulkEnabled = cfg.enableMyCreationsBulkBackup === true;
    const editEnabled = kind === "lorebooks" && cfg.showMyLorebookEditButtons === true;
    if(activeJob && (!bulkEnabled || !enabled || activeJob.kind!==kind))cancelBackupJob(activeJob);
    if (!kind || !enabled || (!bulkEnabled && !editEnabled)) {
      DS.removeMyCreationsBackupTools?.();
      return;
    }
    DS.state.myCreationsBackupWasActive = true;
    ensureStyle();

    const existing = document.getElementById(BAR_ID);
    if (selectionKind && (!bulkEnabled || selectionKind !== kind)) closeSelection();
    if (bulkEnabled) {
      if (!existing || existing.dataset.kind !== kind) {
        existing?.remove();
        const bar = buildBar(kind);
        if (bar) bar.dataset.kind = kind;
      } else {
        // Repair old/mis-mounted bars after SPA navigation or an early page
        // startup pass without rebuilding the controls or losing job status.
        placeBar(kind, existing);
        const currentButton = existing.querySelector('[data-role="migration"]');
        const needed = settings().enableAccountMigrationAssistant === true;
        if (needed && !currentButton) {
          const migrate = document.createElement("button"); migrate.type = "button";
          migrate.dataset.role = "migration"; migrate.textContent = "Move to another account";
          migrate.addEventListener("click", showMigrationAssistant); existing.append(migrate);
        } else if (!needed) currentButton?.remove();
      }
    } else {
      existing?.remove();
    }

    if (editEnabled) {
      addLorebookEditButtons();
      installShortcut();
    } else {
      document.querySelectorAll(".ds-my-lorebook-edit-button").forEach(node => node.remove());
      removeShortcut();
    }
  };

  DS.removeMyCreationsBackupTools = function removeMyCreationsBackupTools() {
    document.getElementById("ds-account-migration-modal")?.remove();
    closeSelection();
    if (activeJob) cancelBackupJob(activeJob);
    document.getElementById(BAR_ID)?.remove();
    document.querySelectorAll(".ds-my-lorebook-edit-button").forEach(node => node.remove());
    document.getElementById(STYLE_ID)?.remove();
    removeShortcut();
    DS.state.myCreationsBackupWasActive = false;
  };
})();

}
