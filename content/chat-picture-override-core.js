// Shared visual-only DOM image override helper. Does not store user settings.
if (!window.__DSQ_TAB_GATE__?.paused) {
(() => {
  "use strict";
  const DS = window.DragonScriptQoL;
  if (!DS?.customPictureKit) return;
  const roles = new Map();
  let sharedRoots = null;
  let sharedTargets = null;
  let sharing = false;
  function recentMessageRoots() {
    if (sharing && sharedRoots) return sharedRoots;
    const all = document.querySelectorAll("div[id^='message-']");
    const recent = [];
    for (let i = all.length - 1; i >= 0 && recent.length < 80; i--) {
      const root = all[i];
      if (!root.parentElement?.closest?.("div[id^='message-']")) recent.push(root);
    }
    recent.reverse();
    if (sharing) sharedRoots = recent;
    return recent;
  }
  function messageHeaders() {
    if (sharing && sharedTargets) {
      const p = DS.state.runtimePerformance ||= {};
      p.pictureHeaderScanReuses = Number(p.pictureHeaderScanReuses || 0) + 1;
      return sharedTargets;
    }
    const targets = { bot: [], user: [] };
    for (const root of recentMessageRoots()) {
      const identity = root.querySelector('[data-testid="ChatBubbleHeader-AvatarName"]');
      const header = identity || root.querySelector('[data-testid="ChatBubbleHeader"]');
      if (!header) continue;
      const bot = !!header.querySelector("a[href*='/chatbot/'], a[aria-label='chatbot-profile']");
      targets[bot ? "bot" : "user"].push(header);
    }
    if (sharing) sharedTargets = targets;
    return targets;
  }
  DS.pictureOverrideCore = Object.freeze({
    withSharedRoots(fn) {
      if (sharing) return fn();
      sharing = true;
      try { return fn(); } finally { sharing = false; sharedRoots = null; sharedTargets = null; }
    },
    create(role, isBot, includeHeader = false) {
      const originals = new WeakMap();
      const modified = new Set();
      let lastRoute = "";
      let lastSource = "";
      let lastScan = 0;
      function restore(img) {
        const original = originals.get(img);
        if (original && img.isConnected) {
          if (img.getAttribute("src") === original.applied) {
            if (original.src === null) img.removeAttribute("src"); else img.setAttribute("src", original.src);
          }
          if (!img.hasAttribute("srcset") && original.srcset !== null) img.setAttribute("srcset", original.srcset);
        }
        originals.delete(img); modified.delete(img);
      }
      function clear() {
        for (const img of [...modified]) restore(img);
        lastSource = "";
      }
      function apply(source, force = false) {
        const route = DS.customPictureKit.chatKey();
        if (!route || !source) { clear(); lastRoute = route; return; }
        const now = Date.now();
        if (!force && route === lastRoute && source === lastSource && now - lastScan < 3500) return;
        lastScan = now;
        if (lastRoute !== route) { clear(); lastRoute = route; }
        lastSource = source;
        const targets = messageHeaders()[isBot ? "bot" : "user"]
          .map(header => header.querySelector('[data-testid="Avatar-Button"] img')).filter(Boolean);
        if (includeHeader) {
          const header = document.querySelector('[data-testid="ChatPageHeaderRow"]');
          const profile = header?.querySelector("a[aria-label='chatbot-profile']");
          const img = profile?.parentElement?.parentElement?.querySelector('[data-testid="Avatar-Button"] img');
          if (img) targets.push(img);
        }
        const active = new Set(targets);
        for (const img of [...modified]) {
          if (active.has(img) && img.isConnected) continue;
          restore(img);
        }
        for (const img of targets) {
          let original = originals.get(img);
          const src = img.getAttribute("src"), srcset = img.getAttribute("srcset");
          if (!original) original = { src, srcset, applied: source };
          else {
            if (src !== original.applied) original.src = src;
            if (srcset !== null) original.srcset = srcset;
            original.applied = source;
          }
          originals.set(img, original);
          if (srcset !== null) img.removeAttribute("srcset");
          if (src !== source) img.setAttribute("src", source);
          modified.add(img);
        }
      }
      const controller = Object.freeze({ apply, clear });
      roles.set(role, controller);
      return controller;
    }
  });
})();
}
