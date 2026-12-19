if (!window.__DSQ_TAB_GATE__?.paused) {
(() => {
  "use strict";

  const DS = window.DragonScriptQoL = window.DragonScriptQoL || {};
  const KEY = DS.BOT_ARCHIVE_KEY || "botArchive";
  const FIELDS = [
    "name", "title", "description", "greeting", "personality", "scenario",
    "exampleDialogues", "tags", "visibility", "creator", "image",
    "messageCount", "rating", "tokenCount"
  ];
  const VERSION_CONTENT_FIELDS = [
    "name", "title", "greeting", "personality", "scenario",
    "exampleDialogues", "tags", "image"
  ];
  const PROFILE_REVISION_FIELDS = [
    "name", "title", "description", "greeting", "personality", "scenario",
    "exampleDialogues", "tags", "visibility", "creator", "image"
  ];

  const chatFreshnessCache = new Map();
  let inflight = false;
  let lastRouteKey = "";
  let chatRefreshTimer = 0;
  let scheduledChatRefreshRoute = "";
  let chatRefreshEpoch = 0;
  let writeChain = Promise.resolve();
  const seenPending = new Map();
  let seenFlushTimer = null;
  try { chrome.storage.onChanged.addListener((changes, area) => { if (area === "local" && (changes[KEY] || changes.dsLargeStorageRevisionV1)) chatFreshnessCache.clear(); }); } catch {}

  async function readArchiveEntries(ids = []) {
    const cleanIds = [...new Set((Array.isArray(ids) ? ids : [ids]).map(id => String(id || "").trim()).filter(Boolean))];
    if (!cleanIds.length) return {};
    if (typeof DS.largeStorageGetRecords === "function") {
      try { return await DS.largeStorageGetRecords(KEY, cleanIds); } catch (error) { if (DS.isNativeAndroidStorage?.()) throw error; }
    }
    const result = await DS.storageGet?.([KEY]) || {};
    return normalizeSelectedRecords(result[KEY], cleanIds);
  }

  async function mergeArchiveEntries(entries = {}) {
    const clean = entries && typeof entries === "object" && !Array.isArray(entries) ? entries : {};
    if (!Object.keys(clean).length) return true;
    if (typeof DS.largeStorageMerge === "function") {
      try { return !!(await DS.largeStorageMerge(KEY, clean)); } catch (error) { if (DS.isNativeAndroidStorage?.()) return false; }
    }
    const result = await DS.storageGet?.([KEY]) || {};
    const store = normalize(result[KEY]);
    for (const [id, value] of Object.entries(clean)) store.meta[id] = value;
    return !!(await DS.storageSet?.({ [KEY]: normalize(store) }));
  }

  function clean(value, max = 14000) {
    if (Array.isArray(value)) {
      return [...new Set(value.map(item => clean(item, 1000)).filter(Boolean))].join(", ").slice(0, max);
    }
    if (value && typeof value === "object") {
      return clean(value.name || value.username || value.handle || value.title || value.url || value.src || "", max);
    }
    return String(value ?? "")
      .replace(/\r\n?/g, "\n")
      .split("\n")
      .map(line => line.replace(/[ \t]+/g, " ").trim())
      .join("\n")
      .replace(/\n{3,}/g, "\n\n")
      .trim()
      .slice(0, max);
  }

  function imageUrl(value) {
    const text = clean(value, 2000);
    if (!text) return "";
    const cleanText = text.replace(/[?#].*$/, "");
    const avatarPath = cleanText
      .replace(/^https?:\/\/(?:www\.)?spicychat\.ai\/avatars\//i, "avatars/")
      .replace(/^https?:\/\/cdn\.nd-api\.com\/avatars\//i, "avatars/")
      .replace(/^\/+/, "");
    if (/^avatars\//i.test(avatarPath)) {
      return `https://cdn.nd-api.com/${avatarPath}`;
    }
    try {
      const url = new URL(text, "https://spicychat.ai");
      url.search = "";
      url.hash = "";
      return url.href;
    } catch {
      return cleanText;
    }
  }

  function sameArchiveFieldsFor(a, b, fields = FIELDS) {
    const left = a && typeof a === "object" ? a : {};
    const right = b && typeof b === "object" ? b : {};
    return fields.every(field => clean(left[field], field === "personality" || field === "exampleDialogues" ? 18000 : 12000) === clean(right[field], field === "personality" || field === "exampleDialogues" ? 18000 : 12000));
  }

  function sameArchiveFields(a, b) {
    return sameArchiveFieldsFor(a, b, FIELDS);
  }

  function sameProfileRevisionFields(a, b) {
    return sameArchiveFieldsFor(a, b, PROFILE_REVISION_FIELDS);
  }

  function normalizedVersionTags(value) {
    const values = String(value || "")
      .split(/\s*,\s*/g)
      .map(tag => clean(tag, 120))
      .filter(Boolean);
    const deduped = [...new Map(values.map(tag => [tag.toLocaleLowerCase(), tag])).values()];
    deduped.sort((a, b) => a.localeCompare(b, undefined, { sensitivity: "base" }));
    return deduped.join(", ");
  }

  function normalizeVersionContent(raw = {}) {
    const source = raw && typeof raw === "object" ? raw : {};
    const content = {};
    for (const field of VERSION_CONTENT_FIELDS) {
      if (field === "image") content[field] = imageUrl(source[field] || "");
      else if (field === "tags") content[field] = normalizedVersionTags(source[field]);
      else content[field] = clean(source[field], field === "personality" || field === "exampleDialogues" ? 18000 : 12000);
    }
    const lorebookRaw = source.lorebook && typeof source.lorebook === "object" ? source.lorebook : {};
    content.lorebook = {
      id: clean(lorebookRaw.id || source.lorebookId || "", 240),
      name: clean(lorebookRaw.name || source.lorebookName || "", 500)
    };
    return content;
  }

  function versionContentSignature(raw) {
    return JSON.stringify(normalizeVersionContent(raw));
  }

  function versionChangedFields(previousRaw, nextRaw) {
    const previous = normalizeVersionContent(previousRaw);
    const next = normalizeVersionContent(nextRaw);
    const changed = [];
    for (const field of VERSION_CONTENT_FIELDS) {
      if (String(previous[field] || "") !== String(next[field] || "")) changed.push(field);
    }
    if (String(previous.lorebook?.id || "") !== String(next.lorebook?.id || "") ||
        String(previous.lorebook?.name || "") !== String(next.lorebook?.name || "")) changed.push("lorebook");
    return changed;
  }

  function normalizeVersionState(raw = {}) {
    const source = raw && typeof raw === "object" ? raw : {};
    return {
      visibility: clean(source.visibility || "", 80),
      moderation: clean(source.moderation || "", 80),
      capturedAt: Number(source.capturedAt) || 0
    };
  }

  function normalizeBotVersion(raw) {
    if (!raw || typeof raw !== "object") return null;
    const content = normalizeVersionContent(raw.content || raw.fields || raw);
    const hasContent = VERSION_CONTENT_FIELDS.some(field => String(content[field] || "")) || content.lorebook.id || content.lorebook.name;
    if (!hasContent) return null;
    const changedFields = Array.isArray(raw.changedFields)
      ? [...new Set(raw.changedFields.map(field => clean(field, 80)).filter(Boolean))]
      : [];
    return {
      id: clean(raw.id || "", 120),
      number: Math.max(1, Number(raw.number) || 1),
      capturedAt: Number(raw.capturedAt) || Number(raw.savedAt) || 0,
      source: clean(raw.source || "", 120),
      label: clean(raw.label || "", 160),
      content,
      state: normalizeVersionState(raw.state),
      changedFields
    };
  }

  function revisionLimit() {
    return Math.max(1, Math.min(50, Number(DS.state?.settings?.botArchiveOwnRevisionLimit) || 10));
  }

  function normalizeRevision(raw) {
    if (!raw || typeof raw !== "object") return null;
    const fields = {};
    for (const field of FIELDS) {
      fields[field] = field === "image"
        ? imageUrl(raw.fields?.[field] || raw[field] || "")
        : clean(raw.fields?.[field] ?? raw[field], field === "personality" || field === "exampleDialogues" ? 18000 : 12000);
    }
    if (!FIELDS.some(field => fields[field])) return null;
    return {
      id: clean(raw.id || "", 120),
      capturedAt: Number(raw.capturedAt) || Number(raw.savedAt) || 0,
      source: clean(raw.source || "", 120),
      label: clean(raw.label || "", 160),
      kind: clean(raw.kind || "auto", 40) || "auto",
      fields,
      coverage: FIELDS.filter(field => fields[field])
    };
  }

  function normalizeManualBackup(raw) {
    const revision = normalizeRevision(raw);
    if (!revision) return null;
    return {
      ...revision,
      id: revision.id || `manual-${revision.capturedAt || Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      kind: "manual",
      label: revision.label || "Manual backup"
    };
  }

  function normalize(value) {
    const source = value && typeof value === "object" ? value : {};
    const rawMeta = source.meta && typeof source.meta === "object" ? source.meta : source;
    const meta = {};
    for (const [rawId, raw] of Object.entries(rawMeta || {})) {
      if (!raw || typeof raw !== "object") continue;
      const id = String(rawId || raw.id || "").trim();
      if (!id) continue;
      const rawFields = raw.fields && typeof raw.fields === "object" ? raw.fields : raw;
      const fields = {};
      for (const field of FIELDS) {
        fields[field] = field === "image"
          ? imageUrl(rawFields[field] || raw.image || "")
          : clean(rawFields[field], field === "personality" || field === "exampleDialogues" ? 18000 : 12000);
      }
      meta[id] = {
        id,
        name: clean(raw.name || fields.name || id, 500),
        creator: clean(raw.creator || fields.creator || "", 500),
        image: imageUrl(raw.image || fields.image || ""),
        profileUrl: String(raw.profileUrl || `https://spicychat.ai/chatbot/${id}`).trim(),
        chatUrls: [...new Set([...(Array.isArray(raw.chatUrls) ? raw.chatUrls : []), raw.chatUrl || ""]
          .map(value => String(value || "").trim()).filter(value => /^https:\/\/[^/]*spicychat\.ai\/chat\//i.test(value)))].slice(0, 50),
        firstSavedAt: Number(raw.firstSavedAt) || Number(raw.savedAt) || 0,
        lastSavedAt: Number(raw.lastSavedAt) || Number(raw.savedAt) || 0,
        lastAvailableAt: Number(raw.lastAvailableAt) || Number(raw.lastSavedAt) || 0,
        source: clean(raw.source || "", 120),
        ownBot: !!raw.ownBot,
        profileBackup: !!raw.profileBackup,
        revisions: Array.isArray(raw.revisions) ? raw.revisions.map(normalizeRevision).filter(Boolean).slice(0, revisionLimit()) : [],
        manualBackups: Array.isArray(raw.manualBackups)
          ? raw.manualBackups.map(normalizeManualBackup).filter(Boolean).sort((a, b) => b.capturedAt - a.capturedAt)
          : [],
        versions: Array.isArray(raw.versions)
          ? raw.versions.map(normalizeBotVersion).filter(Boolean).sort((a, b) => b.number - a.number || b.capturedAt - a.capturedAt).slice(0, revisionLimit())
          : [],
        versionState: normalizeVersionState(raw.versionState),
        fields,
        coverage: FIELDS.filter(field => fields[field])
      };
    }
    return { meta };
  }

  // The legacy storage API may still return a full object. Select before
  // normalization so unrelated revision arrays are never traversed on reads.
  function normalizeSelectedRecords(raw, ids) {
    const meta = raw?.meta && typeof raw.meta === "object" ? raw.meta : raw;
    const selected = Object.fromEntries(ids.filter(id => meta && Object.hasOwn(meta, id)).map(id => [id, meta[id]]));
    return normalize({ meta: selected }).meta;
  }

  function mergeEntry(previousValue, incomingValue) {
    const id = String(incomingValue?.id || previousValue?.id || "").trim();
    if (!id) return previousValue || null;
    const previous = normalize({ meta: { [id]: { ...(previousValue || {}), id } } }).meta[id] || null;
    const incoming = normalize({ meta: { [id]: { ...(incomingValue || {}), id } } }).meta[id] || null;
    if (!incoming) return previousValue || null;
    const fields = {};
    for (const field of FIELDS) fields[field] = incoming.fields?.[field] || previous?.fields?.[field] || "";
    return {
      id,
      name: incoming.name || previous?.name || fields.name || id,
      creator: incoming.creator || previous?.creator || fields.creator || "",
      image: incoming.image || previous?.image || fields.image || "",
      profileUrl: incoming.profileUrl || previous?.profileUrl || `https://spicychat.ai/chatbot/${id}`,
      chatUrls: [...new Set([...(previous?.chatUrls || []), ...(incoming.chatUrls || [])])].slice(0, 50),
      firstSavedAt: Number(previous?.firstSavedAt) || Number(incoming.firstSavedAt) || Date.now(),
      lastSavedAt: Number(incoming.lastSavedAt) || Date.now(),
      lastAvailableAt: Number(incoming.lastAvailableAt) || Date.now(),
      source: incoming.source || previous?.source || "",
      ownBot: !!(incoming.ownBot || previous?.ownBot),
      profileBackup: !!(incoming.profileBackup || previous?.profileBackup),
      revisions: Array.isArray(incoming.revisions) && incoming.revisions.length ? incoming.revisions : (previous?.revisions || []),
      manualBackups: Array.isArray(incoming.manualBackups) && incoming.manualBackups.length ? incoming.manualBackups : (previous?.manualBackups || []),
      versions: Array.isArray(incoming.versions) && incoming.versions.length ? incoming.versions : (previous?.versions || []),
      versionState: Number(incoming.versionState?.capturedAt || 0) >= Number(previous?.versionState?.capturedAt || 0)
        ? normalizeVersionState(incoming.versionState)
        : normalizeVersionState(previous?.versionState),
      fields,
      coverage: FIELDS.filter(field => fields[field])
    };
  }

  function readableNode(node) {
    if (!node) return "";
    if (node.nodeType === Node.TEXT_NODE) return node.nodeValue || "";
    if (node.nodeType !== Node.ELEMENT_NODE) return "";
    const tag = String(node.tagName || "").toLowerCase();
    if (tag === "br") return "\n";
    if (tag === "hr") return "\n---\n";
    const inner = [...node.childNodes].map(readableNode).join("");
    if (tag === "em" || tag === "i") return `*${inner.trim()}*`;
    return inner;
  }

  function profileSections(doc) {
    const labels = new Map([
      ["greeting", "greeting"], ["personality", "personality"],
      ["scenario", "scenario"], ["example dialogues", "exampleDialogues"],
      ["example dialogue", "exampleDialogues"]
    ]);
    const result = { greeting: "", personality: "", scenario: "", exampleDialogues: "" };
    let remaining = 4;
    // One document walk, with the same first nonempty match per field.
    for (const label of doc.querySelectorAll("p")) {
      const field = labels.get(clean(label.textContent || "", 200).toLowerCase());
      if (!field || result[field]) continue;
      const section = label.parentElement;
      if (!section) continue;
      const candidate = [...section.children].find(child => child !== label && child.querySelector?.("p"));
      const body = candidate?.querySelector?.("p");
      if (!body) continue;
      const text = clean([...body.childNodes].map(readableNode).join("\n"), 18000);
      if (!text) continue;
      result[field] = text;
      if (--remaining === 0) break;
    }
    return result;
  }

  // Only collect bounded aggregate phases when diagnostics are enabled.
  function profileTimingEnabled() {
    return !!(DS.state?.settings?.performanceDiagnostics || DS.state?.settings?.debug || DS.isDiagnosticTraceActive?.("normal"));
  }

  function profilePhase(name, started, scope = "profile") {
    if (started == null) return;
    const ended = performance.now();
    const ms = Math.max(0, ended - started);
    const stats = DS.state.performanceStats || (DS.state.performanceStats = {});
    const key = `archive ${scope} ${name}`;
    const entry = stats[key] || (stats[key] = { calls: 0, totalMs: 0, maxMs: 0 });
    entry.calls++;
    entry.totalMs += ms;
    entry.maxMs = Math.max(entry.maxMs, ms);
    entry.lastMs = ms;
    entry.lastAt = Date.now();
    const awaited = name.includes("awaited wall") || name.includes("queue wait");
    if (!awaited) DS.recordMeasuredSyncWindow?.(key, started, ended);
    DS.diagPerformance?.(scope === "profile" ? "archive-profile-phase" : "archive-chat-phase", { phase: name, durationMs: Math.round(ms * 100) / 100, timingKind: awaited ? "awaited-wall-not-cpu" : "synchronous-call-wall" });
  }

  // Awaited phases are caller-side wall time. The wait includes browser
  // dispatch/scheduling and any async continuation, not just storage or CPU.
  async function profileAwait(name, call, scope = "profile") {
    const started = performance.now();
    let result;
    try { result = call(); }
    finally { profilePhase(`${name} initial call`, started, scope); }
    const awaiting = performance.now();
    try { return await result; }
    finally { profilePhase(`${name} awaited wall`, awaiting, scope); }
  }

  function profileName(value) {
    return clean(value, 500)
      .replace(/\s+-\s+Explore this AI Chatbot on Spicychat.*$/i, "")
      .replace(/\s+-\s+AI(?: Sex)? Chatbot(?:\s*\|\s*Spicychat)? .*$/i, "")
      .replace(/\s*[|\-–—]\s*Spicychat.*$/i, "")
      .trim();
  }

  function metaContent(doc, selectors) {
    for (const selector of selectors) {
      const value = clean(doc.querySelector(selector)?.getAttribute("content") || "", 6000);
      if (value) return value;
    }
    return "";
  }

  function jsonLdMeta(doc, id) {
    const result = { description: "", creator: "", image: "" };
    for (const script of doc.querySelectorAll('script[type="application/ld+json"]')) {
      const raw = String(script.textContent || "").trim();
      if (!raw || raw.length > 500000) continue;
      try {
        const parsed = JSON.parse(raw);
        const items = Array.isArray(parsed?.["@graph"]) ? parsed["@graph"] : [parsed];
        for (const item of items) {
          if (!item || typeof item !== "object") continue;
          const url = String(item.url || "");
          if (id && url && !url.includes(`/chatbot/${id}`)) continue;
          if (!result.description && item.description) result.description = clean(item.description, 5000);
          const author = item.author;
          if (!result.creator) result.creator = clean(typeof author === "string" ? author : author?.name || author?.username || "", 500);
          const image = item.image;
          if (!result.image) result.image = imageUrl(typeof image === "string" ? image : image?.url || image?.contentUrl || "");
        }
      } catch {}
    }
    return result;
  }

  function visibleProfileTitle(doc) {
    const tagsHost = doc.querySelector('[data-testid="TagSuggestion"]');
    const parent = tagsHost?.parentElement;
    if (!parent) return "";
    const children = [...parent.children];
    const tagIndex = children.indexOf(tagsHost);
    for (let i = tagIndex - 1; i >= 0; i--) {
      const child = children[i];
      if (!child?.matches?.("p")) continue;
      const value = clean(child.textContent || "", 1000);
      if (value) return value;
    }
    return "";
  }

  function numericStat(doc, className) {
    for (const svg of doc.querySelectorAll(`svg.${className}`)) {
      const text = clean(svg.parentElement?.textContent || "", 100);
      if (/^[\d,.]+(?:\s*[kmb])?$/i.test(text) || /^\d+(?:\.\d+)?%$/.test(text)) return text;
    }
    return "";
  }

  function extract(doc, id, source) {
    const jsonLd = jsonLdMeta(doc, id);
    const name = profileName(doc.querySelector("h1")?.textContent || "") || profileName(doc.title || "");
    const creator = clean(doc.querySelector('a[aria-label="creator-profile"]')?.textContent || jsonLd.creator || "", 500);
    const image = imageUrl(
      doc.querySelector('img[alt="avatar image"]')?.getAttribute("src") ||
      metaContent(doc, ['meta[property="og:image"]', 'meta[name="twitter:image"]']) ||
      jsonLd.image || ""
    );
    const tags = [...new Set([...doc.querySelectorAll('[data-testid^="TagSuggestionItem-"], a[aria-label^="tag-"]')]
      .map(node => clean(node.textContent || "", 200)).filter(Boolean))].join(", ");
    const tokenCount = clean(doc.querySelector('a[aria-label="tokens-info"]')?.textContent || "", 100)
      .replace(/\btokens?\b/i, "").trim();

    let visibility = "";
    for (const candidate of doc.querySelectorAll("span, p, div")) {
      // Avoid allocating normalized copies of every large ancestor text.
      const match = /^\s*(public|unlisted|private)\s*$/i.exec(candidate.textContent || "");
      if (match) {
        const text = match[1].toLowerCase();
        visibility = text[0].toUpperCase() + text.slice(1);
        break;
      }
    }

    const title = visibleProfileTitle(doc) || jsonLd.description || "";
    const description = jsonLd.description || title;
    const fields = {
      name,
      title,
      description,
      ...profileSections(doc),
      tags,
      visibility,
      creator,
      image,
      messageCount: numericStat(doc, "lucide-message-square-text"),
      rating: numericStat(doc, "lucide-thumbs-up"),
      tokenCount
    };

    const coverage = FIELDS.filter(field => fields[field]);
    if (!coverage.length) return null;
    return {
      id,
      name: fields.name || id,
      creator: fields.creator || "",
      image: fields.image || "",
      profileUrl: `https://spicychat.ai/chatbot/${id}`,
      firstSavedAt: Date.now(),
      lastSavedAt: Date.now(),
      lastAvailableAt: Date.now(),
      source,
      fields,
      coverage
    };
  }

  function profileIdFromPath(pathname = location.pathname) {
    const match = String(pathname || "").match(/^\/(?:[a-z]{2}\/)?chatbot\/([0-9a-f-]{20,})(?:[/?#]|$)/i);
    return match?.[1] || "";
  }

  function chatBotIdFromPath(pathname = location.pathname) {
    const match = String(pathname || "").match(/^\/(?:[a-z]{2}\/)?chat\/([0-9a-f-]{20,})(?:[/?#]|$)/i);
    return match?.[1] || "";
  }

  async function saveSnapshot(snapshot, options = {}) {
    if (!snapshot?.id || !snapshot.coverage?.length) return false;
    const scope = options.kind === "chat" ? "chat" : "profile";
    const timing = (options.kind === "profile" || options.kind === "chat") && profileTimingEnabled();
    const queuedAt = timing ? performance.now() : null;
    const task = async () => {
      profilePhase("save queue wait", queuedAt, scope);
      const existing = timing
        ? await profileAwait("storage read", () => readArchiveEntries([snapshot.id]), scope)
        : await readArchiveEntries([snapshot.id]);
      const mergeAt = timing ? performance.now() : null;
      const previous = existing[snapshot.id] || null;
      const merged = mergeEntry(previous, snapshot);
      if (!merged) return false;

      const profileRevision = options.kind === "profile";
      const historyChanged = previous && (profileRevision
        ? !sameProfileRevisionFields(previous.fields, merged.fields)
        : !sameArchiveFields(previous.fields, merged.fields));

      if (options.trackRevision && historyChanged) {
        const priorRevision = normalizeRevision({
          capturedAt: Number(previous.lastSavedAt) || Date.now(),
          source: previous.source || "Previous automatic backup",
          kind: /profile/i.test(String(previous.source || "")) ? "profile" : "auto",
          fields: previous.fields
        });
        const revisions = [priorRevision, ...(previous.revisions || [])].filter(Boolean);
        // Automatic/profile history is rotating and de-duplicated. Manual checkpoints
        // live in manualBackups and are never trimmed by this limit.
        const unique = [];
        for (const revision of revisions) {
          if (unique.some(item => (profileRevision
            ? sameProfileRevisionFields(item.fields, revision.fields)
            : sameArchiveFields(item.fields, revision.fields)))) continue;
          unique.push(revision);
          if (unique.length >= revisionLimit()) break;
        }
        merged.revisions = unique;
      } else if (previous?.revisions?.length) {
        merged.revisions = previous.revisions.slice(0, revisionLimit());
      }

      const manualBackups = Array.isArray(previous?.manualBackups) ? [...previous.manualBackups] : [];
      if (options.manual) {
        const manual = normalizeManualBackup({
          id: options.manualId || `manual-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
          capturedAt: Date.now(),
          source: snapshot.source || "Manual own-bot backup",
          label: options.label || "Manual backup",
          fields: merged.fields
        });
        if (manual) manualBackups.unshift(manual);
      }
      merged.manualBackups = manualBackups;

      // Meaningful Bot Version History is separate from rotating safety
      // revisions/manual checkpoints. Only creator-controlled content and the
      // learned Lorebook association can create a new version. Visibility and
      // moderation state are recorded separately and never create a version by
      // themselves.
      if (options.versionSnapshot && snapshot.ownBot) {
        const incomingVersion = normalizeBotVersion(options.versionSnapshot);
        if (incomingVersion) {
          const state = normalizeVersionState({
            ...(incomingVersion.state || {}),
            capturedAt: incomingVersion.capturedAt || Date.now()
          });
          merged.versionState = state;

          const existing = Array.isArray(previous?.versions)
            ? previous.versions.map(normalizeBotVersion).filter(Boolean).sort((a, b) => b.number - a.number || b.capturedAt - a.capturedAt)
            : [];
          const latest = existing[0] || null;
          const changed = !latest || versionContentSignature(latest.content) !== versionContentSignature(incomingVersion.content);

          if (changed) {
            const maxNumber = existing.reduce((max, item) => Math.max(max, Number(item.number) || 0), 0);
            incomingVersion.number = maxNumber + 1;
            incomingVersion.id = incomingVersion.id || `version-${incomingVersion.number}-${(incomingVersion.capturedAt || Date.now()).toString(36)}`;
            incomingVersion.changedFields = latest
              ? versionChangedFields(latest.content, incomingVersion.content)
              : [...VERSION_CONTENT_FIELDS.filter(field => String(incomingVersion.content?.[field] || "")), ...(incomingVersion.content?.lorebook?.id || incomingVersion.content?.lorebook?.name ? ["lorebook"] : [])];

            const versions = [incomingVersion, ...existing];
            const unique = [];
            const seen = new Set();
            for (const version of versions) {
              const sig = versionContentSignature(version.content);
              if (seen.has(sig)) continue;
              seen.add(sig);
              unique.push(version);
              if (unique.length >= revisionLimit()) break;
            }
            merged.versions = unique;
          } else {
            merged.versions = existing.slice(0, revisionLimit());
          }
        }
      } else if (previous?.versions?.length) {
        merged.versions = previous.versions.map(normalizeBotVersion).filter(Boolean).slice(0, revisionLimit());
        merged.versionState = normalizeVersionState(previous.versionState);
      }

      merged.ownBot = !!(snapshot.ownBot || previous?.ownBot);
      profilePhase("merge processing", mergeAt, scope);
      const entries = { [snapshot.id]: merged };
      const ok = timing
        ? await profileAwait("storage write", () => mergeArchiveEntries(entries), scope)
        : await mergeArchiveEntries(entries);
      const counters = DS.state.runtimePerformance || (DS.state.runtimePerformance = {});
      counters.botArchiveWrites = Number(counters.botArchiveWrites || 0) + (ok ? 1 : 0);
      return ok;
    };
    writeChain = writeChain.then(task, task).catch(error => { DS.runtimeLog?.("warn", "bot-archive", "Snapshot storage unavailable; existing copies retained"); return false; });
    return writeChain;
  }

  DS.saveBotArchiveSnapshot = saveSnapshot;

  let seenFlushInFlight = null;
  function flushSeenSnapshots() {
    if (seenFlushInFlight) return seenFlushInFlight;
    seenFlushInFlight = flushSeenSnapshotsInner().finally(() => { seenFlushInFlight = null; });
    return seenFlushInFlight;
  }
  async function flushSeenSnapshotsInner() {
    if (!DS.canStartForegroundWork()) return;
    if (seenFlushTimer) clearTimeout(seenFlushTimer);
    seenFlushTimer = null;
    if (!seenPending.size) return false;
    if (DS.largeStorageRecordReady?.("read") === false || DS.largeStorageRecordReady?.("merge") === false) return false;
    // Limit automatic bridge transfers and retain failed observations in memory
    // for the next eligible discovery pass; never replace the native store.
    const snapshots = DS.isNativeAndroidStorage?.() ? [...seenPending.values()].slice(0, 48) : [...seenPending.values()];
    for (const snapshot of snapshots) seenPending.delete(snapshot.id);

    const task = async () => {
      const ids = snapshots.map(snapshot => snapshot.id).filter(Boolean);
      const existing = await readArchiveEntries(ids);
      const updates = {};
      let changed = 0;
      let unchanged = 0;
      for (const snapshot of snapshots) {
        const previous = existing[snapshot.id] || null;
        const merged = mergeEntry(previous, snapshot);
        const same = !!previous && sameArchiveFields(previous.fields, merged?.fields) &&
          clean(previous.name, 500) === clean(merged?.name, 500) &&
          clean(previous.creator, 500) === clean(merged?.creator, 500) &&
          imageUrl(previous.image) === imageUrl(merged?.image) &&
          String(previous.profileUrl || "") === String(merged?.profileUrl || "");
        if (same) { unchanged += 1; continue; }
        updates[snapshot.id] = merged;
        changed += 1;
      }
      const counters = DS.state.runtimePerformance || (DS.state.runtimePerformance = {});
      counters.botArchiveSeenBatches = Number(counters.botArchiveSeenBatches || 0) + 1;
      counters.botArchiveSeenMerged = Number(counters.botArchiveSeenMerged || 0) + changed;
      counters.botArchiveSeenUnchanged = Number(counters.botArchiveSeenUnchanged || 0) + unchanged;
      if (!changed) return true;
      const ok = await mergeArchiveEntries(updates);
      counters.botArchiveWrites = Number(counters.botArchiveWrites || 0) + (ok ? 1 : 0);
      return ok;
    };
    const pendingWrite = writeChain.then(task, task).catch(() => false);
    writeChain = pendingWrite;
    const ok = await pendingWrite;
    if (!ok) {
      for (const snapshot of snapshots) {
        const newer = seenPending.get(snapshot.id);
        seenPending.set(snapshot.id, newer ? mergeEntry(snapshot, newer) : snapshot);
      }
      DS.runtimeLog?.("warn", "bot-archive", "Public observations awaiting record storage; saved copies unchanged");
    } else if (seenPending.size && !seenFlushTimer) {
      seenFlushTimer = setTimeout(() => { flushSeenSnapshots().catch(() => {}); }, 900);
    }
    return ok;
  }

  // Browsing a public listing is itself an opt-in discovery source. Earlier
  // versions only called rememberSeenBotData from Card Token Info (or an opened
  // profile), leaving new Home/creator listing bots unknown while token info was
  // disabled. Enqueue identity-only snapshots here; Bot Status enriches them
  // during its normal scan instead of fetching every profile from the listing.
  const listingSeenIds = new Set();
  const listingPendingCards = new Map();
  let listingDiscoveryTimer = null;
  let listingDiscoveryRoute = "";
  let chatRefreshIdle = 0;
  const LISTING_DISCOVERY_BATCH = 12;

  function flushListingDiscovery() {
    if (!DS.canStartForegroundWork()) { listingDiscoveryTimer=0; return; }
    listingDiscoveryTimer = null;
    if (listingDiscoveryRoute !== location.href) { for (const id of listingPendingCards.keys()) listingSeenIds.delete(id); listingPendingCards.clear(); return; }
    if (!DS.state?.settings?.enabled || !DS.state?.settings?.botArchiveRememberSeenPublic) {
      listingPendingCards.clear();
      return;
    }
    let processed = 0;
    let queuedForArchive = 0;
    for (const [id, card] of listingPendingCards) {
      listingPendingCards.delete(id);
      processed++;
      if (!card?.isConnected) {
        // Native page navigation may replace the card before the idle slice.
        // Allow rediscovery if it reappears later in this tab.
        listingSeenIds.delete(id);
      } else {
        try {
          const name = clean(DS.getCardTitle?.(card) || "", 500);
          const image = DS.getCardImageUrl?.(card) || card.querySelector?.("img")?.getAttribute("src") || "";
          const creatorLink = card.querySelector?.("a[href*='/creator/']");
          const creator = creatorLink?.getAttribute("href")?.match(/\/creator\/([^/?#]+)/i)?.[1] || "";
          if (name || image) {
            if (DS.rememberSeenBotData?.(id, { name, image }, {
              name, image, creator: creator ? decodeURIComponent(creator) : "",
              profileUrl: `https://spicychat.ai/chatbot/${id}`,
              source: "Listing discovery"
            })) queuedForArchive++;
            else listingSeenIds.delete(id);
          } else {
            // The native card may still be a loading placeholder.
            listingSeenIds.delete(id);
          }
        } catch {
          listingSeenIds.delete(id);
        }
      }
      if (processed >= LISTING_DISCOVERY_BATCH) break;
    }
    if (queuedForArchive) {
      const stats = DS.state.runtimePerformance || (DS.state.runtimePerformance = {});
      stats.listingDiscoveredBotSnapshots = Number(stats.listingDiscoveredBotSnapshots || 0) + queuedForArchive;
      DS.diagPerformance?.("listing-discovery", { queued: queuedForArchive, pending: listingPendingCards.size });
    }
    if (listingPendingCards.size) {
      listingDiscoveryTimer = setTimeout(flushListingDiscovery, 24);
    }
  }

  DS.rememberListedBotCards = function rememberListedBotCards(cards = []) {
    if (!DS.state?.settings?.enabled || !DS.state?.settings?.botArchiveRememberSeenPublic ||
        DS.state?.qolBackgroundWorker || !Array.isArray(cards)) return 0;
    if (listingDiscoveryRoute !== location.href) DS.cancelObsoleteArchiveRouteWork?.();
    listingDiscoveryRoute = location.href;
    if (seenPending.size && !seenFlushTimer && !seenFlushInFlight && DS.largeStorageRecordReady?.("read") !== false && DS.largeStorageRecordReady?.("merge") !== false) seenFlushTimer = setTimeout(() => { flushSeenSnapshots().catch(() => {}); }, 900);
    // A bounded pending buffer prevents thousands of card DOM references from
    // being retained during rapid pagination while native storage is slow.
    let queued = 0;
    for (const pair of cards) {
      const card = pair?.card;
      const anchor = pair?.anchor;
      if (!card || !anchor) continue;
      const id = String(DS.botIdFromHref?.(anchor.href) || "").trim().toLowerCase();
      if (!/^[0-9a-f]{8}-[0-9a-f-]{27,}$/.test(id) || listingSeenIds.has(id)) continue;
      if (DS.isNativeAndroidStorage?.() && listingPendingCards.size >= 256) break;
      listingSeenIds.add(id);
      listingPendingCards.set(id, card);
      queued++;
    }
    if (queued) {
      const stats = DS.state.runtimePerformance || (DS.state.runtimePerformance = {});
      stats.listingDiscoveredBotIds = Number(stats.listingDiscoveredBotIds || 0) + queued;
    }
    if (queued && !listingDiscoveryTimer) {
      // One deferred slice per newly discovered card batch, not another
      // synchronous DOM read during the listing's first render.
      listingDiscoveryTimer = setTimeout(flushListingDiscovery, 900);
    }
    return queued;
  };

  DS.rememberSeenBotData = function rememberSeenBotData(idValue, rawFields = {}, meta = {}) {
    const settings = DS.state?.settings || {};
    if (!settings.enabled || !settings.botArchiveRememberSeenPublic) return false;
    const id = String(idValue || "").trim();
    if (!id) return false;
    const fields = {
      name: meta.name || rawFields.name || "",
      title: rawFields.title || rawFields.description || "",
      description: rawFields.description || "",
      greeting: rawFields.greeting || "",
      personality: rawFields.personality || "",
      scenario: rawFields.scenario || "",
      exampleDialogues: rawFields.exampleDialogues || rawFields.examples || "",
      tags: rawFields.tags || "",
      visibility: rawFields.visibility || "",
      creator: meta.creator || rawFields.creator || "",
      image: meta.image || rawFields.image || "",
      messageCount: rawFields.messageCount || "",
      rating: rawFields.rating || "",
      tokenCount: rawFields.tokenCount || ""
    };
    const snapshot = normalize({ meta: { [id]: {
      id,
      name: fields.name || id,
      creator: fields.creator || "",
      image: fields.image || "",
      profileUrl: meta.profileUrl || `https://spicychat.ai/chatbot/${id}`,
      firstSavedAt: Date.now(),
      lastSavedAt: Date.now(),
      lastAvailableAt: Date.now(),
      source: meta.source || "Last seen public data",
      fields
    } } }).meta[id];
    if (!snapshot?.coverage?.length) return false;
    const previousPending = seenPending.get(id);
    if (!previousPending && DS.isNativeAndroidStorage?.() && seenPending.size >= 256) {
      const perf = DS.state.runtimePerformance || (DS.state.runtimePerformance = {});
      perf.androidArchiveObservationBackpressure = (perf.androidArchiveObservationBackpressure || 0) + 1;
      return false;
    }
    seenPending.set(id, previousPending ? mergeEntry(previousPending, snapshot) : snapshot);
    const counters = DS.state.runtimePerformance || (DS.state.runtimePerformance = {});
    counters.botArchiveSeenQueued = Number(counters.botArchiveSeenQueued || 0) + 1;
    if (seenFlushTimer) clearTimeout(seenFlushTimer);
    seenFlushTimer = setTimeout(() => { flushSeenSnapshots().catch(() => {}); }, 900);
    return true;
  };


  async function captureCurrentProfile() {
    const id = profileIdFromPath();
    if (!id) return false;
    const guard = DS.makeRouteWorkGuard?.();
    const timing = profileTimingEnabled();
    const extractAt = timing ? performance.now() : null;
    const readOriginalProfile = () => extract(document, id, "Profile visit");
    let snapshot = DS.withOriginalProfileText ? DS.withOriginalProfileText(readOriginalProfile) : readOriginalProfile();
    profilePhase("DOM extraction", extractAt);

    // Greeting is public on normal bot profiles. If React has not exposed it in
    // the hydrated DOM yet, reuse the proven token-info API bridge instead of
    // inventing a separate request/auth path.
    if ((!snapshot || !snapshot.fields?.greeting) && typeof DS.fetchPublicCharacterFields === "function") {
      try {
        const api = timing
          ? await profileAwait("existing API", () => DS.fetchPublicCharacterFields(id))
          : await DS.fetchPublicCharacterFields(id);
        if (guard && !guard.active()) return false;
        if (api && typeof api === "object") {
          const fields = {
            ...(snapshot?.fields || {}),
            title: snapshot?.fields?.title || api.description || "",
            description: snapshot?.fields?.description || api.description || "",
            greeting: snapshot?.fields?.greeting || api.greeting || ""
          };
          snapshot = mergeEntry(snapshot, {
            id,
            name: snapshot?.name || fields.name || id,
            creator: snapshot?.creator || fields.creator || "",
            image: snapshot?.image || fields.image || "",
            profileUrl: `https://spicychat.ai/chatbot/${id}`,
            firstSavedAt: snapshot?.firstSavedAt || Date.now(),
            lastSavedAt: Date.now(),
            lastAvailableAt: Date.now(),
            source: "Profile visit",
            fields,
            coverage: FIELDS.filter(field => fields[field])
          });
        }
      } catch {}
    }

    if ((guard && !guard.active()) || !snapshot?.coverage?.length) return false;
    snapshot.profileBackup = !!DS.state?.settings?.botArchiveOnProfileVisit;
    return saveSnapshot(snapshot, { trackRevision: true, kind: "profile" });
  }

  async function refreshFromChat() {
    const id = chatBotIdFromPath();
    if (!id) return false;
    const guard = DS.makeRouteWorkGuard?.();
    const timing = profileTimingEnabled();
    const timed = (name, call) => timing ? profileAwait(name, call, "chat") : call();
    let current = null;
    const cached = chatFreshnessCache.get(id);
    const hours = [6, 24, 72, 168].includes(Number(DS.state?.settings?.botArchiveRefreshHours)) ? Number(DS.state.settings.botArchiveRefreshHours) : 24;
    // Only reuse positive observations briefly; do not cache archive misses.
    if (cached && Date.now() - cached.checkedAt < 30000 && Date.now() - cached.savedAt < hours * 3600000) return false;
    let directRecordRead = false;
    if (typeof DS.largeStorageGetRecord === "function") {
      try {
        current = await timed("freshness storage read", () => DS.largeStorageGetRecord(KEY, id));
        directRecordRead = true;
      } catch (error) { if (DS.isNativeAndroidStorage?.()) throw error; }
    }
    if (!directRecordRead) {
      // Compatibility only for an older/partial runtime that does not expose
      // the single-record IndexedDB bridge. A valid null result means the bot
      // simply has no previous copy and must not trigger a 4k+ record read.
      const result = await timed("fallback storage read", () => DS.storageGet?.([KEY])) || {};
      // Legacy/partial-runtime storage can return the entire archive. Only
      // normalize the requested record, not thousands of unrelated revisions.
      const normalizeAt = timing ? performance.now() : null;
      current = normalizeSelectedRecords(result[KEY], [id])[id] || null;
      profilePhase("fallback record normalization", normalizeAt, "chat");
    }
    if (guard && !guard.active()) return false;
    if (current?.lastSavedAt && Date.now() - Number(current.lastSavedAt) < hours * 3600000) {
      chatFreshnessCache.set(id, {checkedAt: Date.now(), savedAt: Number(current.lastSavedAt)});
      if (chatFreshnessCache.size > 64) chatFreshnessCache.delete(chatFreshnessCache.keys().next().value);
      return false;
    }

    // A chat route can remain usable from local conversation state after the
    // character/profile itself has disappeared. Never treat merely opening the
    // chat as proof that fresh bot data still exists. Only replace/refresh the
    // recovery copy after SpicyChat's live character data can actually be read.
    let live = null;
    if (typeof DS.fetchCharacterArchiveData === "function") {
      try { live = await timed("existing character lookup", () => DS.fetchCharacterArchiveData(id)); } catch {}
    }

    if (guard && !guard.active()) return false;
    const mergeAt = timing ? performance.now() : null;
    const liveSource = clean(live?.source || "", 120).toLowerCase();
    const liveName = clean(live?.name || "", 500);
    const liveHasSignal = !!(
      (liveName && !/^spicychat(?:\s*[|\-–—].*)?$/i.test(liveName)) ||
      clean(live?.greeting || "", 12000) ||
      clean(live?.personality || "", 18000) ||
      clean(live?.scenario || "", 12000) ||
      clean(live?.examples || "", 18000) ||
      clean(live?.avatar || "", 2000)
    );
    if (!live || !liveHasSignal || !liveSource || liveSource === "unavailable") {
      const counters = DS.state.runtimePerformance || (DS.state.runtimePerformance = {});
      counters.botArchiveChatRefreshSkippedUnavailable = Number(counters.botArchiveChatRefreshSkippedUnavailable || 0) + 1;
      return false;
    }

    const tags = Array.isArray(live.tags) ? live.tags.join(", ") : clean(live.tags || "", 12000);
    const fields = {
      name: live.name || "",
      title: live.description || "",
      description: live.description || "",
      greeting: live.greeting || "",
      personality: live.personality || "",
      scenario: live.scenario || "",
      exampleDialogues: live.examples || "",
      tags,
      visibility: live.visibility || "",
      creator: live.creator || "",
      image: live.avatar || "",
      messageCount: "",
      rating: "",
      tokenCount: ""
    };
    const snapshot = normalize({ meta: { [id]: {
      id,
      name: fields.name || current?.name || id,
      creator: fields.creator || current?.creator || "",
      image: fields.image || current?.image || "",
      profileUrl: `https://spicychat.ai/chatbot/${id}`,
      firstSavedAt: current?.firstSavedAt || Date.now(),
      lastSavedAt: Date.now(),
      lastAvailableAt: Date.now(),
      source: `Chat-open refresh (${live.source})`,
      fields
    } } }).meta[id];
    profilePhase("snapshot preparation", mergeAt, "chat");
    if (!snapshot?.coverage?.length) return false;
    return saveSnapshot(snapshot, { kind: "chat" });
  }


  async function helperCapture(botId) {
    const id = String(botId || "").trim().toLowerCase();
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) return { ok: false, ready: true, status: "invalid-bot" };
    if (profileIdFromPath() !== id) return { ok: false, ready: false, status: "wrong-profile" };

    const bodyText = clean(document.body?.textContent || "", 12000).toLowerCase();
    const unavailable = [
      "chatbot not found", "character not found",
      "this chatbot is unavailable", "this character is unavailable",
      "chatbot is unavailable", "character is unavailable",
      "this chatbot has been deleted", "this character has been deleted",
      "couldn't find this chatbot", "could not find this chatbot",
      "page does not exist", "page doesn't exist"
    ];
    if (unavailable.some(text => bodyText.includes(text))) return { ok: true, ready: true, status: "unavailable" };
    const restricted = ["this chatbot is private", "this character is private", "you do not have access", "access denied"];
    if (restricted.some(text => bodyText.includes(text))) return { ok: true, ready: true, status: "restricted" };

    const readOriginalProfile = () => extract(document, id, "Bot Status helper");
    let snapshot = DS.withOriginalProfileText ? DS.withOriginalProfileText(readOriginalProfile) : readOriginalProfile();
    if (typeof DS.fetchPublicCharacterFields === "function") {
      try {
        const api = await DS.fetchPublicCharacterFields(id);
        if (api && typeof api === "object") {
          const fields = { ...(snapshot?.fields || {}) };
          fields.name = fields.name || api.name || "";
          fields.title = fields.title || api.title || api.description || "";
          fields.description = fields.description || api.description || "";
          fields.greeting = fields.greeting || api.greeting || "";
          fields.personality = fields.personality || api.personality || api.definition || "";
          fields.scenario = fields.scenario || api.scenario || "";
          fields.exampleDialogues = fields.exampleDialogues || api.exampleDialogues || api.example_dialogues || api.mes_example || "";
          fields.tags = fields.tags || api.tags || "";
          fields.creator = fields.creator || api.creator || "";
          fields.image = fields.image || api.image || api.avatar || "";
          snapshot = mergeEntry(snapshot, {
            id,
            name: snapshot?.name || fields.name || id,
            creator: snapshot?.creator || fields.creator || "",
            image: snapshot?.image || fields.image || "",
            profileUrl: `https://spicychat.ai/chatbot/${id}`,
            firstSavedAt: snapshot?.firstSavedAt || Date.now(),
            lastSavedAt: Date.now(),
            lastAvailableAt: Date.now(),
            source: "Bot Status helper + public API",
            fields,
            coverage: FIELDS.filter(field => fields[field])
          });
        }
      } catch {}
    }
    if (!snapshot?.coverage?.length) return { ok: false, ready: document.readyState === "complete", status: "profile-not-ready" };
    return { ok: true, ready: true, status: "available", archiveSnapshot: snapshot };
  }

  async function helperApiCheck(botId) {
    const id = String(botId || "").trim().toLowerCase();
    const startedAt = Date.now();
    const finish = result => {
      try {
        DS.diagEvent?.("bot-status", "bot-status-item-result", {
          botId: id,
          status: String(result?.status || "unknown"),
          httpStatus: Number(result?.httpStatus || 0),
          elapsedMs: Date.now() - startedAt,
          emptyObject: String(result?.status || "") === "api-empty",
          reasonCode: ({"id-mismatch":"identity-mismatch","identity-unverified":"missing-character-id","api-empty":"no-public-fields","auth-unavailable":"authentication-unavailable","api-bridge-not-ready":"bridge-unavailable","worker-timeout":"worker-timeout","unknown":"unclassified-api-response"})[result?.status] || String(result?.status || "unknown").slice(0,60)
        });
      } catch {}
      return result;
    };
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
      return finish({ ok: false, ready: true, status: "invalid-bot", httpStatus: 0 });
    }
    if (typeof DS.fetchPublicCharacterFieldsDetailed !== "function") {
      return finish({ ok: false, ready: document.readyState !== "loading", status: "api-bridge-not-ready", httpStatus: 0 });
    }
    const result = await Promise.race([
      DS.fetchPublicCharacterFieldsDetailed(id),
      new Promise(resolve => setTimeout(() => resolve({
        ok: false,
        status: "worker-timeout",
        httpStatus: 0,
        fields: null,
        reason: "Character API check did not finish in time."
      }), 12000))
    ]);
    const httpStatus = Number(result?.httpStatus || 0);
    if (result?.status === "api-empty") return finish({ ok: false, ready: true, status: "api-empty", httpStatus: httpStatus || 200, emptyObject: true, reason: result.reason || "Character API returned HTTP 200 with an empty character object." });
    if (result?.status === "unavailable") return finish({ ok: true, ready: true, status: "unavailable", httpStatus, reason: result.reason || "Character API says this bot is unavailable." });
    if (result?.status === "restricted") return finish({ ok: true, ready: true, status: "restricted", httpStatus, reason: result.reason || "Character API says this bot is restricted." });
    if (!result?.ok || result?.status !== "available") {
      return finish({ ok: false, ready: true, status: result?.status || "unknown", httpStatus, reason: result?.reason || "Character API did not confirm live bot data." });
    }

    const api = result.fields && typeof result.fields === "object" ? result.fields : {};
    const fields = {
      name: clean(api.name || "", 500),
      title: clean(api.title || "", 12000),
      description: clean(api.description || api.title || "", 12000),
      greeting: clean(api.greeting || "", 12000),
      personality: "",
      scenario: "",
      exampleDialogues: "",
      tags: clean(api.tags || "", 12000),
      visibility: clean(api.visibility || "", 120),
      creator: clean(api.creator || "", 500),
      image: imageUrl(api.image || ""),
      messageCount: "",
      rating: "",
      tokenCount: ""
    };
    const coverage = FIELDS.filter(field => fields[field]);
    if (!coverage.length) {
      return finish({ ok: false, ready: true, status: "api-empty", httpStatus: httpStatus || 200, emptyObject: true, reason: "Character API returned HTTP 200 with no usable public bot fields." });
    }
    const visibility = String(fields.visibility || "").trim().toLowerCase();
    if (visibility === "private") {
      return finish({ ok: true, ready: true, status: "restricted", httpStatus: httpStatus || 200, reason: "Character API returned visibility: private." });
    }
    const now = Date.now();
    return finish({
      ok: true,
      ready: true,
      status: "available",
      httpStatus: httpStatus || 200,
      reason: visibility === "hidden" ? "Character API returned live bot data with visibility: hidden." : "Character API returned live bot data.",
      archiveSnapshot: {
        id,
        name: fields.name || id,
        creator: fields.creator || "",
        image: fields.image || "",
        profileUrl: `https://spicychat.ai/chatbot/${id}`,
        firstSavedAt: now,
        lastSavedAt: now,
        lastAvailableAt: now,
        source: "Bot Status Center character API",
        fields,
        coverage
      }
    });
  }

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message?.type === "DS_BOT_STATUS_MARK_WORKER") {
      DS.state = DS.state || {};
      DS.state.botStatusWorker = true;
      DS.state.qolBackgroundWorker = "bot-status";
      if (message?.sessionId) DS.state.qolBackgroundWorkerSessionId = String(message.sessionId);
      try {
        document.documentElement.setAttribute("data-ds-qol-background-worker", "bot-status");
        document.documentElement.setAttribute("data-ds-qol-bot-status-worker", "1");
        if (DS.state.qolBackgroundWorkerSessionId) {
          document.documentElement.setAttribute("data-ds-qol-background-worker-session", DS.state.qolBackgroundWorkerSessionId);
        }
        DS.diagEvent?.("bot-status", "bot-status-worker-marked", {
          phase: String(message.phase || "runtime"),
          sessionId: DS.state.qolBackgroundWorkerSessionId || ""
        });
      } catch {}
      sendResponse({ ok: true, marked: true, sessionId: DS.state.qolBackgroundWorkerSessionId || "" });
      return false;
    }
    if (message?.type === "DS_BOT_STATUS_DIAG_EVENT") {
      try { DS.diagEvent?.("bot-status", String(message.event || "bot-status-event"), message.detail || {}); } catch {}
      sendResponse({ ok: true });
      return false;
    }
    if (message?.type === "DS_BOT_STATUS_WORKER_READY") {
      if (message?.sessionId) {
        DS.state = DS.state || {};
        DS.state.qolBackgroundWorkerSessionId = String(message.sessionId);
      }
      sendResponse({
        ok: typeof DS.fetchPublicCharacterFieldsDetailed === "function",
        ready: document.readyState !== "loading" && typeof DS.fetchPublicCharacterFieldsDetailed === "function",
        status: typeof DS.fetchPublicCharacterFieldsDetailed === "function" ? "ready" : "api-bridge-not-ready",
        sessionId: DS.state?.qolBackgroundWorkerSessionId || ""
      });
      return false;
    }
    if (message?.type === "DS_BOT_STATUS_API_CHECK") {
      helperApiCheck(message.botId)
        .then(sendResponse)
        .catch(error => sendResponse({ ok: false, ready: true, status: "worker-error", httpStatus: 0, reason: String(error?.message || error || "") }));
      return true;
    }
    if (message?.type !== "DS_BOT_STATUS_CAPTURE") return false;
    helperCapture(message.botId)
      .then(sendResponse)
      .catch(error => sendResponse({ ok: false, ready: true, status: "worker-error", error: String(error?.message || error || "") }));
    return true;
  });

  DS.cancelObsoleteArchiveRouteWork = () => {
    clearTimeout(listingDiscoveryTimer); listingDiscoveryTimer = null;
    for (const id of listingPendingCards.keys()) listingSeenIds.delete(id);
    listingPendingCards.clear();
    while (listingSeenIds.size > 4096) listingSeenIds.delete(listingSeenIds.values().next().value);
    listingDiscoveryRoute = location.href;
    clearTimeout(chatRefreshTimer); chatRefreshTimer = 0;
    if (chatRefreshIdle) { if (typeof cancelIdleCallback === "function") cancelIdleCallback(chatRefreshIdle); else clearTimeout(chatRefreshIdle); }
    chatRefreshIdle = 0; scheduledChatRefreshRoute = ""; chatRefreshEpoch++;
    // Captured metadata is independent of route DOM; don't discard saved work.
  };
  DS.scheduleBotArchiveChatRefresh = function scheduleBotArchiveChatRefresh(options = {}) {
    if (!DS.canStartForegroundWork()) return;
    const id = chatBotIdFromPath();
    if (!id || !DS.state?.settings?.enabled || !DS.state?.settings?.botArchiveOnChatOpen) return false;
    const route = `${location.pathname}|${id}`;
    const profileEnabled = !!DS.state.settings.botArchiveOnProfileVisit || !!DS.state.settings.botArchiveRememberSeenPublic;
    const applyRouteKey = `${location.pathname}|${profileEnabled ? 1 : 0}|1`;
    if (lastRouteKey === applyRouteKey) return false;
    const delayMs = Math.max(0, Math.min(60000, Number(options.delayMs) || 0));
    const reason = clean(options.reason || "chat-open", 120) || "chat-open";

    const metric = key => { const p = DS.state.runtimePerformance ||= {}; p[key] = Number(p[key] || 0) + 1; };
    if (scheduledChatRefreshRoute === route) { metric("archiveChatRefreshCoalesces"); return true; }
    if (chatRefreshTimer) clearTimeout(chatRefreshTimer);
    if (chatRefreshIdle) { if (typeof cancelIdleCallback === "function") cancelIdleCallback(chatRefreshIdle); else clearTimeout(chatRefreshIdle); chatRefreshIdle = 0; }
    scheduledChatRefreshRoute = route;
    const epoch = ++chatRefreshEpoch;
    const current = () => epoch === chatRefreshEpoch && `${location.pathname}|${chatBotIdFromPath()}` === route &&
      DS.canStartForegroundWork() && !DS.isQolPausedForTab?.() && DS.state?.settings?.enabled && DS.state.settings.botArchiveOnChatOpen;
    const clear = () => { if (epoch === chatRefreshEpoch) scheduledChatRefreshRoute = ""; };
    const quietStarted = Date.now();
    const quietWait = () => document.hidden ? 0 : Math.max(0, Math.max(DS.optionalChatQuietDeadline?.() || 0,
      (DS.getRuntimeEnvironment?.()?.android && Date.now() - quietStarted < 15000 && Number(DS.state.runtimePerformance?.autoPressureLongTask10s || 0) > 500) ? Date.now() + 1800 : 0) - Date.now());
    const run = () => {
      chatRefreshTimer = 0;
      if (!current()) { clear(); return; }
      const remaining = quietWait();
      if (remaining) { metric("archiveChatRefreshQuietDeferrals"); chatRefreshTimer = setTimeout(run, remaining + 320); return; }
      const invoke = async () => {
        if (!current()) { clear(); return; }
        const remaining = quietWait();
        if (remaining) { metric("archiveChatRefreshQuietDeferrals"); chatRefreshTimer = setTimeout(run, remaining + 320); return; }
        const settings = DS.state.settings;
        const key = `${location.pathname}|${settings.botArchiveOnProfileVisit || settings.botArchiveRememberSeenPublic ? 1 : 0}|1`;
        if (inflight || lastRouteKey === key) { metric("archiveChatRefreshObsoleteSkips"); clear(); return; }
        const token = DS.isDiagnosticTraceActive?.("normal")
          ? DS.diagOperationStart?.("bot-archive", "chat-refresh", { reason, botId: id, deferred: true }) : null;
        try {
          await DS.applyBotArchive?.();
          if (token) DS.diagOperationEnd?.(token, { outcome: "complete", meta: { timingKind: "async-wall-not-cpu" } });
        } catch (error) {
          if (token) DS.diagOperationEnd?.(token, { outcome: "error", meta: { error: String(error?.name || "Error").slice(0, 80) } });
        } finally { clear(); }
      };
      if (typeof requestIdleCallback === "function") chatRefreshIdle = requestIdleCallback(() => { chatRefreshIdle = 0; invoke(); }, { timeout: 3000 });
      else chatRefreshIdle = setTimeout(() => { chatRefreshIdle = 0; invoke(); }, 0);
    };
    chatRefreshTimer = setTimeout(run, Math.max(delayMs, quietWait() ? quietWait() + 320 : 0));
    DS.diagScheduler?.("scheduled", { lane: "background", feature: "bot-archive", operation: "chat-refresh", delayMs, reason });
    return true;
  };

  DS.applyBotArchive = async function applyBotArchive() {
    if (!DS.canStartForegroundWork()) return;
    if (inflight || !DS.state?.settings?.enabled || DS.largeStorageRecordReady?.("read") === false || DS.largeStorageRecordReady?.("merge") === false) return;
    const profileId = profileIdFromPath();
    const chatId = chatBotIdFromPath();
    const profileEnabled = !!DS.state.settings.botArchiveOnProfileVisit || !!DS.state.settings.botArchiveRememberSeenPublic;
    const chatEnabled = !!DS.state.settings.botArchiveOnChatOpen;
    if ((!profileId || !profileEnabled) && (!chatId || !chatEnabled)) return;

    const routeKey = `${location.pathname}|${profileEnabled ? 1 : 0}|${chatEnabled ? 1 : 0}`;
    // Profile pages may still be hydrating, so a failed/empty capture may retry on a later slow pass.
    // Once a capture succeeds, or a chat refresh has been attempted, do not repeat it on every DOM rerun.
    if (routeKey === lastRouteKey) return;
    if (chatId) lastRouteKey = routeKey;

    inflight = true;
    try {
      if (profileId && profileEnabled) {
        const saved = await captureCurrentProfile();
        if (saved) lastRouteKey = routeKey;
      } else if (chatId && chatEnabled) {
        await refreshFromChat();
      }
    } finally {
      inflight = false;
    }
  };
})();

}
