// Main runtime support: presentation helpers.
// Loaded before main.js; no observers or page work start during module loading.
if (!window.__DSQ_TAB_GATE__?.paused) {
(() => {
  "use strict";
  const DS = window.DragonScriptQoL;
  if (!DS) return;
  const modes=new Set(["normal","adaptive","aggressive","maximum"]);
  const uuid="[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}";
  const scopePattern=new RegExp("^(bot|chat)\\s+("+uuid+")\\s+(normal|adaptive|aggressive|maximum)$","i");
  const routePattern=new RegExp("^/chat/("+uuid+")(?:/("+uuid+"))?$","i");
  let cachedRulesText=null, cachedRules=new Map();
  function resolvePerformanceProfile(settings=DS.state?.settings||{}, path=location.pathname){
    const global=modes.has(settings.runtimePerformanceMode)?settings.runtimePerformanceMode:"adaptive";
    const raw=typeof settings.performanceConversationProfiles==="string"?settings.performanceConversationProfiles.slice(0,24000):"";
    if(raw!==cachedRulesText){cachedRulesText=raw;cachedRules=new Map();for(const line of raw.split(/\r?\n/).slice(0,300)){const m=scopePattern.exec(line.trim());if(m)cachedRules.set(m[1].toLowerCase()+":"+m[2].toLowerCase(),m[3].toLowerCase());}}
    const route=routePattern.exec(DS.normalizedRoutePath?.(path)||path);
    const override=route&&(cachedRules.get("chat:"+String(route[2]||"").toLowerCase())||cachedRules.get("bot:"+route[1].toLowerCase()));
    const pressure=document.documentElement?.dataset?.dsQolAutoPerformanceTier==="maximum";
    return {mode:pressure&&override?"maximum":override||global,source:pressure&&override?"pressure":override?"explicit":"global"};
  }
  DS.resolvePerformanceProfile=resolvePerformanceProfile;
  function applyRuntimePerformancePresentation() {
    const settings=DS.state?.settings||{};
    const enabled = !!settings.enabled && !!settings.reduceQolAnimations;
    // Appearance-only opt-in, not a network blocker. Native icon/media
    // elements, requested audio and application scripts are not touched.
    const fonts=settings.enabled!==false&&settings.resourceSavingSystemFonts===true;
    if(document.documentElement.classList.contains("ds-qol-system-fonts")!==fonts)document.documentElement.classList.toggle("ds-qol-system-fonts",fonts);
    const profile=resolvePerformanceProfile(settings);
    const perf=DS.state.runtimePerformance||(DS.state.runtimePerformance={});
    perf.performanceExplicitOverride=profile.source==="explicit"?1:0;
    perf.resourceSystemFontActive=fonts?1:0;
    let style = document.getElementById("ds-qol-performance-style");
    if (document.documentElement.classList.contains("ds-qol-reduced-motion") !== enabled) {
      document.documentElement.classList.toggle("ds-qol-reduced-motion", enabled);
    }
    if (enabled && !style) {
      style = document.createElement("style");
      style.id = "ds-qol-performance-style";
      style.dataset.dsOwned = "1";
      style.textContent = `.ds-qol-reduced-motion [class*="ds-"], .ds-qol-reduced-motion [id^="ds-"] { animation-duration: 0.001ms !important; animation-iteration-count: 1 !important; transition-duration: 0.001ms !important; }`;
      (document.head || document.documentElement).appendChild(style);
    } else if (!enabled) {
      style?.remove();
    }
  }

  // Shared deadline only: no independent polling or input payload capture.
  DS.optionalChatQuietDeadline = () => {
    if (!DS.isSingleChatPage?.()) return 0;
    const s = DS.state || {};
    return Math.max(Number(s.userTypingUntil || 0), Number(s.nativeActionQuietUntil || 0),
      Number(s.chatEnhancerQuietUntil || 0), Number(s.chatReplyRenderQuietUntil || 0),
      Number(s.userScrollingUntil || 0), Number(s.chatHistoryBatchUntil || 0));
  };

  function installTypingPerformanceTracker() {
    if (DS.state.typingPerformanceTrackerInstalled) return;
    DS.state.typingPerformanceTrackerInstalled = true;
    const markTyping = event => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      if (!target.matches("textarea, [contenteditable='true']")) return;
      if (!DS.isSingleChatPage?.()) return;
      DS.state.userTypingUntil = Date.now() + 900;
    };
    document.addEventListener("input", markTyping, true);
    document.addEventListener("keydown", markTyping, true);
  }

  DS.mainPresentationHelpers = Object.freeze({
    applyRuntimePerformancePresentation, installTypingPerformanceTracker
  });

})();
}
