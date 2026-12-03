"use strict";
(() => {
  const card = document.getElementById("protectedConversationsCard");
  if (!card) return;
  const input = document.getElementById("protectedConversationList"), save = document.getElementById("saveProtectedConversations"), reload = document.getElementById("reloadProtectedConversations"), status = document.getElementById("protectedConversationStatus");
  if (typeof dsqReadProtectedConversations !== "function" || !globalThis.SpicyChatQoLPlatform?.detectEnvironment?.().capabilities?.realBrowserTabs) { card.hidden = true; return; }
  let loaded = false, busy = false;
  const setBusy = value => { busy = value; input.disabled = value || !loaded; save.disabled = value || !loaded; reload.disabled = value; };
  async function load() {
    if (busy) return;
    setBusy(true);
    const ids = await dsqReadProtectedConversations();
    loaded = ids !== null;
    if (loaded) { input.value = [...ids].join("\n"); status.textContent = `${ids.size} protected conversation(s).`; }
    else status.textContent = "Could not read saved protection. Existing settings are unchanged.";
    setBusy(false);
  }
  reload.addEventListener("click", load);
  save.addEventListener("click", async () => {
    if (!loaded || busy) return;
    const parsed = dsqParseProtectedConversations(input.value);
    if (parsed.invalidLines.length || parsed.tooMany) { status.textContent = parsed.tooMany ? "Too many conversations (maximum 1,000). Nothing saved." : `Invalid saved chat URL or conversation UUID on line(s) ${parsed.invalidLines.join(", ")}. Nothing saved.`; return; }
    setBusy(true);
    const ok = await new Promise(resolve => {
      try { chrome.storage.local.set({ [DSQ_PROTECTED_CONVERSATIONS_KEY]: parsed.ids }, () => resolve(!chrome.runtime.lastError)); } catch { resolve(false); }
    });
    const actual = ok ? await dsqReadProtectedConversations() : null;
    if (actual && actual.size === parsed.ids.length && parsed.ids.every(id => actual.has(id))) {
      input.value = [...actual].join("\n"); status.textContent = `Saved ${actual.size} protected conversation(s).`;
    } else { loaded = false; status.textContent = "Save could not be verified. Reload the list before trying again."; }
    setBusy(false);
  });
  load();
})();
