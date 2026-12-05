if (!window.__DSQ_TAB_GATE__?.paused) {
(() => {
  "use strict";

  const DS = window.DragonScriptQoL;
  if (!DS) return;

  const SOURCE = "spicychat-qol-exact-message-counts";
  const BUFFER_KEY = "__DSQ_EXACT_MESSAGE_COUNT_BUFFER__";
  const counts = new Map();
  const createdAt = new Map();
  const ratings = new Map();
  const ratingKnown = new Set();
  const inFlight = new Set();
  const reportedRatings = new Map();
  const ratingObservations = new Map();
  let ratingObservationTimer = 0;

  function observeRating(id, score) {
    if (!featureSettings().enabled || !featureSettings().ratings || !Number.isFinite(score)) return;
    const day = Math.floor(Date.now() / 86400000);
    const previous = reportedRatings.get(id);
    if (previous?.score === score && previous?.day === day) return;
    reportedRatings.set(id, { score, day });
    ratingObservations.set(id, { id, score });
    if (!ratingObservationTimer) ratingObservationTimer = setTimeout(flushRatingObservations, 500);
  }
  async function flushRatingObservations() {
    ratingObservationTimer = 0;
    if (!featureSettings().enabled || !featureSettings().ratings) { ratingObservations.clear(); reportedRatings.clear(); return; }
    const rows = [...ratingObservations.values()].slice(0, 200);
    rows.forEach(row => ratingObservations.delete(row.id));
    if (rows.length) {
      const response = await runtimeMessage({ type: "DSQ_RATING_OBSERVATIONS", rows });
      if (!response?.ok) for (const row of rows) {
        if (reportedRatings.get(row.id)?.score === row.score && !ratingObservations.has(row.id)) reportedRatings.delete(row.id);
      }
    }
    if (ratingObservations.size && !ratingObservationTimer) ratingObservationTimer = setTimeout(flushRatingObservations, 500);
  }
  const createdAtKnown = new Set();
  const pending = new Set();
  let lookupTargets = new Map();
  let lookupRoute = "";
  const retryAfter = new Map();
  let fetchTimer = 0;

  const MISSING_RETRY_MS = 2 * 60 * 1000;
  const ERROR_RETRY_MS = 30 * 1000;
  const BATCH_SIZE = 48;

  function cleanId(value) {
    return String(value || "").trim().toLowerCase();
  }

  function formatCount(value) {
    const number = Number(value);
    if (!Number.isFinite(number)) return "";
    return Math.round(number).toLocaleString("en-US");
  }

  function normalizeCreatedAt(value) {
    if (value == null || value === "") return null;
    if (typeof value === "number" && Number.isFinite(value)) {
      return value < 10_000_000_000 ? value * 1000 : value;
    }
    const numeric = Number(value);
    if (Number.isFinite(numeric) && String(value).trim() !== "") {
      return numeric < 10_000_000_000 ? numeric * 1000 : numeric;
    }
    const parsed = Date.parse(String(value));
    return Number.isFinite(parsed) ? parsed : null;
  }

  function formatCreatedAt(value) {
    const timestamp = normalizeCreatedAt(value);
    if (!Number.isFinite(timestamp)) return "";
    const date = new Date(timestamp);
    if (!Number.isFinite(date.getTime())) return "";
    return date.toLocaleDateString(undefined, {
      year: "2-digit",
      month: "2-digit",
      day: "2-digit"
    });
  }

  function removeCreationDate(card) {
    card?.querySelectorAll?.(".ds-bot-created-date").forEach(node => node.remove());
    card?.querySelectorAll?.(".ds-card-created-date-body").forEach(node => {
      if (node.classList.contains("ds-card-created-date-body")) node.classList.remove("ds-card-created-date-body");
    });
  }

  function removeProfileCreationDate() {
    document.querySelectorAll(".ds-bot-profile-created-date").forEach(node => node.remove());
  }

  function creationDateAnchor(card) {
    const icon = card?.querySelector?.("svg.lucide-message-square-text");
    if (!icon) return null;

    // The first parent is only the message-count stat. The previous v0.2.14
    // implementation inserted the date beside that group, which made the date
    // compete with SpicyChat's right-side token/stat count for horizontal room.
    // Anchor after the *whole* bottom stats row instead so the date gets its own
    // line directly underneath and can never push the native count away.
    let current = icon.parentElement;
    for (let depth = 0; current && current !== card && depth < 6; depth += 1) {
      const className = String(current.className || "");
      if (/\bjustify-between\b/.test(className) && current.querySelector?.("svg.lucide-message-square-text")) {
        return current;
      }
      current = current.parentElement;
    }

    const messageStat = icon.parentElement;
    const messageGroup = messageStat?.parentElement;
    const fallbackRow = messageGroup?.parentElement;
    if (fallbackRow && card.contains(fallbackRow)) return fallbackRow;
    if (messageGroup && card.contains(messageGroup)) return messageGroup;
    return messageStat;
  }

  function profileBotId() {
    const match = String(location.pathname || "").match(/^\/chatbot\/([0-9a-f-]{20,})(?:\/|$)/i);
    return cleanId(match?.[1]);
  }

  function profileCreationDateAnchor() {
    const tokenLink = document.querySelector('a[aria-label="tokens-info"]');
    if (!tokenLink) return null;
    return tokenLink;
  }

  function featureSettings() {
    const settings = DS.state?.settings || {};
    return {
      enabled: !!settings.enabled,
      counts: !!settings.showExactMessageCounts,
      ratings: !!settings.showBotRatingScores,
      dates: !!settings.showBotCreationDates,
      newBadge: !!settings.showNewBotBadge
    };
  }

  function enabled() {
    const settings = featureSettings();
    return settings.enabled && (settings.counts || settings.dates || settings.newBadge || settings.ratings);
  }

  function exactCountsEnabled() {
    const settings = featureSettings();
    return settings.enabled && settings.counts;
  }

  function creationDatesEnabled() {
    const settings = featureSettings();
    return settings.enabled && settings.dates;
  }

  function creationDateLookupEnabled() {
    const settings = featureSettings();
    return settings.enabled && (settings.dates || settings.newBadge);
  }

  function applyNewBotBadge(card, id) {
    if (!(card instanceof Element)) return false;
    const existing = card.querySelector(":scope .ds-bot-new-badge");
    const created = createdAt.get(id);
    const age = Date.now() - Number(created || 0);
    const fresh = featureSettings().newBadge && Number.isFinite(created) &&
      age >= 0 && age <= 7 * 24 * 60 * 60 * 1000;
    if (!fresh) { existing?.remove(); return false; }
    if (existing) return true;
    const anchor = card.querySelector(".ds-bot-created-date") || creationDateAnchor(card);
    if (!anchor?.parentElement) return false;
    const badge = document.createElement("span");
    badge.className = "ds-bot-new-badge";
    badge.textContent = "New";
    badge.title = "Created within the last 7 days";
    badge.dataset.dsOwned = "1";
    anchor.insertAdjacentElement("afterend", badge);
    return true;
  }

  function applyCreationDate(card, id) {
    if (!(card instanceof Element)) return false;
    if (!creationDatesEnabled()) {
      removeCreationDate(card);
      card.querySelector(".ds-bot-new-badge")?.remove();
      return false;
    }

    // On a chatbot profile, collectCards() can also see the profile summary as
    // a card-like container. The profile has its own dedicated Created label
    // beside Tokens, so never add the listing-card Created line there too.
    const profileId = profileBotId();
    const profileTokenLink = profileId ? document.querySelector('a[aria-label="tokens-info"]') : null;
    if (profileId && id === profileId && profileTokenLink && card.contains(profileTokenLink)) {
      removeCreationDate(card);
      card.querySelector(".ds-bot-new-badge")?.remove();
      return false;
    }

    const value = id ? createdAt.get(id) : null;
    const formatted = formatCreatedAt(value);
    if (!formatted) {
      removeCreationDate(card);
      card.querySelector(".ds-bot-new-badge")?.remove();
      return false;
    }

    let node = card.querySelector(".ds-bot-created-date");
    const text = `Created: ${formatted}`;
    const raw = String(value);
    if (!node) {
      const anchor = creationDateAnchor(card);
      if (!anchor?.parentElement) return false;
      node = document.createElement("div");
      node.className = "ds-bot-created-date";
      node.dataset.dsOwned = "1";
      anchor.insertAdjacentElement("afterend", node);
    }

    let body = node.parentElement;
    while (body && body !== card) {
      const cls = String(body.className || "");
      if (cls.includes("h-[180px]") && cls.includes("flex-col")) break;
      body = body.parentElement;
    }

    const stable =
      node.textContent === text &&
      node.dataset.dsCreatedAt === raw &&
      node.dataset.dsBotId === id &&
      (!body || body === card || body.classList.contains("ds-card-created-date-body"));
    if (stable) {
      const counters = DS.state?.runtimePerformance || (DS.state.runtimePerformance = {});
      counters.createdDateStableSkips = Number(counters.createdDateStableSkips || 0) + 1;
      return true;
    }

    if (node.textContent !== text) node.textContent = text;
    if (node.dataset.dsCreatedAt !== raw) node.dataset.dsCreatedAt = raw;
    if (node.dataset.dsBotId !== id) node.dataset.dsBotId = id;
    if (body && body !== card && !body.classList.contains("ds-card-created-date-body")) {
      body.classList.add("ds-card-created-date-body");
    }
    return true;
  }

  function applyProfileCreationDate(id = profileBotId()) {
    if (!creationDatesEnabled() || !id) {
      removeProfileCreationDate();
      return false;
    }

    const value = createdAt.get(id);
    const formatted = formatCreatedAt(value);
    if (!formatted) {
      removeProfileCreationDate();
      return false;
    }

    const anchor = profileCreationDateAnchor();
    if (!anchor?.parentElement) return false;

    let node = document.querySelector(".ds-bot-profile-created-date");
    const text = `Created: ${formatted}`;
    if (!node) {
      node = document.createElement("div");
      node.className = "ds-bot-profile-created-date";
      node.dataset.dsOwned = "1";
      anchor.insertAdjacentElement("afterend", node);
    }
    if (node.previousElementSibling !== anchor) anchor.insertAdjacentElement("afterend", node);
    if (node.textContent !== text) node.textContent = text;
    const raw = String(value);
    if (node.dataset.dsCreatedAt !== raw) node.dataset.dsCreatedAt = raw;
    if (node.dataset.dsBotId !== id) node.dataset.dsBotId = id;
    return true;
  }

  function botIdFromCard(card, item = null) {
    const href = item?.anchor?.href || card?.querySelector?.("a[href*='/chat/'], a[href*='/chatbot/']")?.href || "";
    return cleanId(DS.botIdFromHref?.(href) || DS.chatIdFromHref?.(href));
  }

  function countNode(card) {
    const icon = card?.querySelector?.("svg.lucide-message-square-text");
    if (!icon) return null;
    const row = icon.parentElement;
    if (!row) return null;
    return [...row.querySelectorAll("p, span")].find(node => node !== icon && String(node.textContent || "").trim()) || null;
  }

  function noteStableWriteSkip() {
    if (!DS.state?.runtimeCounters) return;
    DS.state.runtimeCounters.exactMessageCountStableWriteSkips =
      Number(DS.state.runtimeCounters.exactMessageCountStableWriteSkips || 0) + 1;
  }

  function restoreNode(node) {
    if (!node?.dataset || node.dataset.dsExactMessageCountApplied !== "1") return;
    const originalText = node.dataset.dsExactMessageCountOriginal;
    const originalTitle = node.dataset.dsExactMessageCountOriginalTitle;
    if (originalText !== undefined && node.textContent !== originalText) node.textContent = originalText;
    if (originalTitle !== undefined) {
      const currentTitle = node.getAttribute("title") || "";
      if (originalTitle) {
        if (currentTitle !== originalTitle) node.setAttribute("title", originalTitle);
      } else if (currentTitle) {
        node.removeAttribute("title");
      }
    }
    delete node.dataset.dsExactMessageCountApplied;
    delete node.dataset.dsExactMessageCountValue;
  }

  // A native percentage wins per card, not per route. Only inspect native
  // rating indicators or the compact stats region, never descriptions/tags.
  const ratingPercent = /^(?:(?:rating(?: score)?|positive rating|liked)\s*:?\s*)?(?:100(?:[.,]0+)?|\d{1,2}(?:[.,]\d+)?)\s*%$/i;
  function ratingAnchor(card) {
    const stats = card.querySelector('[data-testid="CharacterCardStats"]');
    const anchor = stats || creationDateAnchor(card);
    return anchor?.parentElement && card.contains(anchor) ? anchor : null;
  }
  function visibleNativePercent(node) {
    if (node.closest('[data-ds-owned], .ds-bot-rating-score, [hidden], [aria-hidden="true"]')) return false;
    if (!ratingPercent.test(String(node.textContent || "").trim())) return false;
    // Inspect only a matching value. CSS-hidden placeholders are not ratings
    // the user can see. Avoid geometry reads on ordinary non-rating nodes.
    if (typeof node.checkVisibility === "function" && !node.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return false;
    const style = getComputedStyle(node);
    return style.visibility !== "hidden" && style.visibility !== "collapse" &&
      style.opacity !== "0" && node.getClientRects().length > 0;
  }
  function nativeRatingPresent(card, anchor) {
    if (!anchor) return false;
    for (const node of anchor.querySelectorAll('p, span, div')) {
      if (!node.childElementCount && visibleNativePercent(node)) return true;
    }
    // Some native layouts put the rating beside the stats row or use a
    // thumbs-up icon next to the value. Don't mistake a vote button or title
    // alone for a displayed score.
    const selectors = '[data-testid*="rating" i], [aria-label*="rating" i], [title*="rating" i], svg.lucide-thumbs-up';
    for (const candidate of card.querySelectorAll(selectors)) {
      const group = candidate.matches('svg') ? candidate.parentElement : candidate;
      if (!group || group.closest('[data-ds-owned]')) continue;
      if (visibleNativePercent(group)) return true;
      for (const value of group.querySelectorAll('p, span, div')) {
        if (!value.childElementCount && visibleNativePercent(value)) return true;
      }
    }
    return false;
  }
  function ratingFallbackAnchor(card, id) {
    if (!id || !featureSettings().ratings || !card?.isConnected) return null;
    const anchor = ratingAnchor(card);
    return anchor && !nativeRatingPresent(card, anchor) ? anchor : null;
  }
  function removeRating(card) {
    card.querySelectorAll(".ds-bot-rating-score").forEach(node => node.remove());
    card.querySelectorAll(".ds-card-rating-body").forEach(node => node.classList.remove("ds-card-rating-body"));
  }
  function applyRating(card, id, anchor) {
    let label = card.querySelector(".ds-bot-rating-score");
    const score = ratings.get(id);
    if (!anchor || !Number.isFinite(score)) { removeRating(card); return false; }
    observeRating(id, score);
    if (label && label.parentElement !== anchor.parentElement) { removeRating(card); label = null; }
    if (!label) {
      label = document.createElement("div");
      label.className = "ds-bot-rating-score";
      label.dataset.dsOwned = "1";
      anchor.insertAdjacentElement("afterend", label);
    }
    if (label.hasAttribute("title")) label.removeAttribute("title");
    const text = `Rating score: ${(score >= 0 && score <= 1 ? `${Number((score * 100).toFixed(2))}%` : String(score))}`;
    if (label.textContent !== text) label.textContent = text;
    if (label.dataset.dsBotId !== id) label.dataset.dsBotId = id;
    const body = label.closest('[data-testid="CharacterCardBody"]') || label.closest('[class*="h-[180px]"]');
    if (body && card.contains(body) && !body.classList.contains("ds-card-rating-body")) body.classList.add("ds-card-rating-body");
    return true;
  }

  function applyToCard(card, item = null, fallbackAnchor = null) {
    if (!(card instanceof Element)) return false;
    const node = countNode(card);

    if (!enabled()) {
      if (node) restoreNode(node);
      removeCreationDate(card);
      card.querySelector(".ds-bot-new-badge")?.remove();
      removeRating(card);
      return false;
    }

    const id = botIdFromCard(card, item);
    applyRating(card, id, fallbackAnchor);
    const dateApplied = applyCreationDate(card, id);
    const badgeApplied = applyNewBotBadge(card, id);

    // Creation dates are independent from Exact Message Counts. Turning exact
    // counts off restores SpicyChat's native rounded count while leaving the
    // optional Created line alone.
    if (!exactCountsEnabled()) {
      if (node) restoreNode(node);
      return dateApplied || badgeApplied;
    }

    if (!node) return dateApplied;
    const exact = id ? counts.get(id) : null;
    if (!Number.isFinite(exact)) return dateApplied;

    const formatted = formatCount(exact);
    const exactValue = String(exact);
    const expectedTitle = `Exact public message count: ${formatted}`;

    // Inspector showed repeated exact-count writes even when the same value was
    // already rendered. Treat the fully-correct state as a stable pass and do
    // not touch text/title/dataset again.
    if (
      node.dataset.dsExactMessageCountApplied === "1" &&
      node.dataset.dsExactMessageCountValue === exactValue &&
      String(node.textContent || "") === formatted &&
      String(node.getAttribute("title") || "") === expectedTitle
    ) {
      noteStableWriteSkip();
      return true;
    }

    if (node.dataset.dsExactMessageCountApplied !== "1") {
      node.dataset.dsExactMessageCountOriginal = String(node.textContent || "");
      node.dataset.dsExactMessageCountOriginalTitle = String(node.getAttribute("title") || "");
    }
    if (String(node.textContent || "") !== formatted) node.textContent = formatted;
    if (String(node.getAttribute("title") || "") !== expectedTitle) node.title = expectedTitle;
    if (node.dataset.dsExactMessageCountApplied !== "1") node.dataset.dsExactMessageCountApplied = "1";
    if (node.dataset.dsExactMessageCountValue !== exactValue) node.dataset.dsExactMessageCountValue = exactValue;
    return true;
  }

  function scheduleFetch() {
    if (!enabled() || fetchTimer) return;
    fetchTimer = window.setTimeout(() => {
      fetchTimer = 0;
      fetchMissingCounts();
    }, 120);
  }

  function needsLookup(id, ratingMissing, profile = false) {
    return (!profile && exactCountsEnabled() && !counts.has(id)) ||
      (creationDateLookupEnabled() && !createdAtKnown.has(id)) ||
      (ratingMissing && featureSettings().ratings && !ratingKnown.has(id));
  }

  function queueMissingId(id, item = null, fallbackAnchor = null) {
    if (!id || !needsLookup(id, !!fallbackAnchor, !item)) return;
    if ((retryAfter.get(id) || 0) > Date.now()) return;
    const targets = lookupTargets.get(id) || [];
    targets.push(item);
    lookupTargets.set(id, targets);
    if (!inFlight.has(id)) pending.add(id);
  }

  // A card may hydrate its native rating or disappear while a batch is
  // waiting. Recheck only queued cards; don't launch a new listing scan.
  function stillNeedsLookup(id) {
    if (lookupRoute !== location.href) return false;
    return (lookupTargets.get(id) || []).some(item => {
      if (!item) return profileBotId() === id && needsLookup(id, false, true);
      const card = item.card;
      if (!card?.isConnected || !item.anchor?.isConnected || botIdFromCard(card, item) !== id) return false;
      return needsLookup(id, !ratingKnown.has(id) && !!ratingFallbackAnchor(card, id));
    });
  }

  function apply() {
    // Rebuild pending demand from the existing shared card collection. This
    // also drops queued IDs from previous routes and settings changes.
    pending.clear();
    lookupTargets = new Map();
    lookupRoute = location.href;
    if (!enabled()) {
      document.querySelectorAll("[data-ds-exact-message-count-applied='1']").forEach(restoreNode);
      document.querySelectorAll(".ds-bot-created-date").forEach(node => node.remove());
      document.querySelectorAll(".ds-bot-new-badge,.ds-bot-rating-score").forEach(node => node.remove());
      document.querySelectorAll(".ds-card-rating-body").forEach(node => node.classList.remove("ds-card-rating-body"));
      removeProfileCreationDate();
      return;
    }

    const seen = new Set();

    // Bot profile pages do not have listing cards, so explicitly queue the
    // current profile ID and render its creation date after SpicyChat's Tokens
    // stat. This reuses the same cached public createdAt lookup as listing cards.
    const profileId = profileBotId();
    if (profileId && creationDateLookupEnabled()) {
      queueMissingId(profileId);
      applyProfileCreationDate(profileId);
    } else {
      removeProfileCreationDate();
    }

    const cards = [];
    // Read native rating visibility before any card layout writes.
    for (const item of DS.collectCards?.() || []) {
      if (!item?.card || seen.has(item.card)) continue;
      seen.add(item.card);
      const id = botIdFromCard(item.card, item);
      const fallbackAnchor = ratingFallbackAnchor(item.card, id);
      queueMissingId(id, item, fallbackAnchor);
      cards.push({ item, fallbackAnchor });
    }
    for (const { item, fallbackAnchor } of cards) applyToCard(item.card, item, fallbackAnchor);
    if (pending.size) scheduleFetch();
  }

  function acceptRows(rows) {
    let changed = false;
    for (const row of Array.isArray(rows) ? rows : []) {
      const id = cleanId(row?.id);
      const count = row?.count;
      if (!id) continue;
      const rounded = typeof count === "number" && Number.isFinite(count) && count >= 0 ? Math.round(count) : null;
      const hasCreatedField = Object.prototype.hasOwnProperty.call(row || {}, "createdAt");
      const created = hasCreatedField ? normalizeCreatedAt(row?.createdAt) : null;
      pending.delete(id);

      let rowChanged = false;
      if (Object.prototype.hasOwnProperty.call(row, "ratingScore")) {
        ratingKnown.add(id);
        if (typeof row.ratingScore === "number" && Number.isFinite(row.ratingScore)) {
          if (ratings.get(id) !== row.ratingScore) { ratings.set(id, row.ratingScore); rowChanged = true; }
          observeRating(id, row.ratingScore);
        } else if (ratings.delete(id)) rowChanged = true;
      }
      if (rounded !== null && counts.get(id) !== rounded) {
        counts.set(id, rounded);
        rowChanged = true;
      }

      // Native SpicyChat Typesense responses do not always include createdAt.
      // Only mark the date as resolved when the source explicitly supplied the
      // field. This lets the background query fill it once without refetching
      // forever if Typesense genuinely has no date for a bot.
      if (hasCreatedField) {
        createdAtKnown.add(id);
        if (Number.isFinite(created)) {
          if (createdAt.get(id) !== created) {
            createdAt.set(id, created);
            rowChanged = true;
          }
        } else if (createdAt.has(id)) {
          createdAt.delete(id);
          rowChanged = true;
        }
      }

      // Known fields already suppress repeat requests. Don't let a successful
      // count-only result delay a newly needed rating for ten minutes.
      retryAfter.delete(id);
      changed = changed || rowChanged;
    }
    if (changed) {
      apply();
      DS.scheduleRun?.();
    }
  }

  function runtimeMessage(message) {
    return new Promise(resolve => {
      try {
        chrome.runtime.sendMessage(message, response => {
          if (chrome.runtime.lastError) resolve(null);
          else resolve(response || null);
        });
      } catch {
        resolve(null);
      }
    });
  }

  async function fetchMissingCounts() {
    if (!enabled() || !pending.size) return;
    const ids = [];
    for (const id of pending) {
      pending.delete(id);
      if (!stillNeedsLookup(id)) continue;
      ids.push(id);
      inFlight.add(id);
      if (ids.length >= BATCH_SIZE) break;
    }
    if (!ids.length) return;

    const response = await runtimeMessage({ type: "DS_EXACT_MESSAGE_COUNTS_FETCH", ids });
    if (response?.ok) {
      acceptRows(response.counts);
      const found = new Set((response.counts || []).map(row => cleanId(row?.id)).filter(Boolean));
      const missing = Array.isArray(response.missing) ? response.missing.map(cleanId).filter(Boolean) : ids.filter(id => !found.has(id));
      const until = Date.now() + MISSING_RETRY_MS;
      missing.forEach(id => retryAfter.set(id, until));
      for (const id of missing) pending.delete(id);
      for (const id of ids) if (!retryAfter.has(id) && stillNeedsLookup(id)) retryAfter.set(id, until);
    } else {
      const until = Date.now() + ERROR_RETRY_MS;
      ids.forEach(id => retryAfter.set(id, until));
    }

    ids.forEach(id => inFlight.delete(id));
    if (pending.size) scheduleFetch();
  }

  function receive(message) {
    if (message?.source !== SOURCE || message?.type !== "DSQ_EXACT_MESSAGE_COUNTS") return;
    acceptRows(message.counts);
  }

  window.addEventListener("message", event => {
    if (event.source !== window) return;
    receive(event.data);
  });

  for (const message of window[BUFFER_KEY] || []) receive(message);

  DS.getExactBotMessageCount = id => {
    const value = counts.get(cleanId(id));
    return Number.isFinite(value) ? value : null;
  };
  DS.getBotCreatedAt = id => {
    const value = createdAt.get(cleanId(id));
    return Number.isFinite(value) ? value : null;
  };
  DS.getBotRatingScore = id => ratings.get(cleanId(id)) ?? null;
  DS.applyExactMessageCounts = apply;
})();

}
