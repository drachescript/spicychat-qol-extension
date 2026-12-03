"use strict";
// Local user preference only. Never use this as execution authority.
const DSQ_PROTECTED_CONVERSATIONS_KEY = "dsqProtectedConversationsV1";
const DSQ_PROTECTED_CONVERSATIONS_MAX = 1000;
const DSQ_CONVERSATION_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function dsqProtectedConversationFromUrl(value) {
  try {
    const u = new URL(String(value || ""));
    if (u.protocol !== "https:" || !["spicychat.ai", "www.spicychat.ai"].includes(u.hostname) || u.username || u.password || u.port) return "";
    const m = u.pathname.match(/^\/(?:[a-z]{2}(?:-[a-z0-9]{2,8})?\/)?chat\/([^/]+)\/([^/]+)\/?$/i);
    if (!m || !DSQ_CONVERSATION_UUID.test(m[1]) || !DSQ_CONVERSATION_UUID.test(m[2])) return "";
    return m[2].toLowerCase();
  } catch { return ""; }
}
function dsqParseProtectedConversations(text) {
  const ids = new Set(), invalidLines = [];
  for (const [index, line] of String(text || "").split(/\r?\n/).entries()) {
    const value = line.trim();
    if (!value) continue;
    const id = DSQ_CONVERSATION_UUID.test(value) ? value.toLowerCase() : dsqProtectedConversationFromUrl(value);
    if (!id) invalidLines.push(index + 1);
    else ids.add(id);
  }
  return { ids: [...ids], invalidLines, tooMany: ids.size > DSQ_PROTECTED_CONVERSATIONS_MAX };
}
function dsqProtectedConversationMatches(tab, ids) {
  if (!(ids instanceof Set)) return true; // Failed preference read: do not perform destructive work.
  return [tab?.url, tab?.pendingUrl].some(url => ids.has(dsqProtectedConversationFromUrl(url)));
}
function dsqReadProtectedConversations() {
  return new Promise(resolve => {
    try {
      chrome.storage.local.get([DSQ_PROTECTED_CONVERSATIONS_KEY], result => {
        if (chrome.runtime.lastError || !result || typeof result !== "object" || Array.isArray(result)) return resolve(null);
        if (!Object.hasOwn(result, DSQ_PROTECTED_CONVERSATIONS_KEY)) return resolve(new Set());
        const raw = result[DSQ_PROTECTED_CONVERSATIONS_KEY];
        if (!Array.isArray(raw) || raw.length > DSQ_PROTECTED_CONVERSATIONS_MAX || raw.some(id => typeof id !== "string" || !DSQ_CONVERSATION_UUID.test(id))) return resolve(null);
        resolve(new Set(raw.map(id => id.toLowerCase())));
      });
    } catch { resolve(null); }
  });
}
