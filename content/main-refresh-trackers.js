// Main runtime support: refresh trackers.
// Factories register functions but do not start observers until the main runtime is active.
if (!window.__DSQ_TAB_GATE__?.paused) {
(() => {
  "use strict";
  const DS = window.DragonScriptQoL;
  if (!DS) return;
  DS.createMainRefreshTrackers = function createMainRefreshTrackers({
    runtimeCounters, checkRouteChange, scheduleNonChatPresentationRecovery,
    scheduleSavedOpenedLane, primeLargeChatMessageLane,
    scheduleLazyHistoryEnhancement, discardedWakeSessionActive,
    noteDiscardedWakeVisible, scheduleChatStartupQuietResume,
    longTaskOverlapNames
  }) {
      const candidate = String(document.documentElement.dataset.dsQolPageSession || "");
      const scopeDocument = /^(?:[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}|dsq-[a-z0-9]+-[a-z0-9]+)$/i.test(candidate)?candidate:performance.timeOrigin.toFixed(3);
      const scopeRoutes = [];
      let scopeHref = location.href;
      const family = () => { const path = location.pathname.replace(/^\/[a-z]{2}(?:-[a-z]{2})?(?=\/)/i, ""); const nativeSegment=path.split("/")[1]||"home"; const segment=nativeSegment==="favorite-bots"?"favorites":nativeSegment==="recommended-bots"?"recommendations":nativeSegment; return ["home","chat","chats","creator","chatbot","discover","favorites","recommendations","personas","lorebooks","rulebooks","my-chatbots","my-lorebooks","my-rulebooks","create","account"].includes(segment)?segment:"other"; };
      let scopeSequence = 0, scopeReset = 0;
      const createScope = () => ({visit: ++scopeSequence, route: family(), started: performance.now(), ended: null, count: 0, totalMs: 0, maxMs: 0, overlap: 0, syncOverlap: 0, inputCount: 0, worstInputMs: 0, steps: {}});
      let activeScope = createScope(); scopeRoutes.push(activeScope);
      const syncScope = () => { if (location.href !== scopeHref) { activeScope.ended = performance.now(); scopeHref = location.href; activeScope = createScope(); scopeRoutes.push(activeScope); if (scopeRoutes.length > 12) scopeRoutes.shift(); } return activeScope; };
      const scopeFor = start => { syncScope(); return scopeRoutes.findLast ? scopeRoutes.findLast(s => start >= s.started && (s.ended == null || start < s.ended)) : [...scopeRoutes].reverse().find(s => start >= s.started && (s.ended == null || start < s.ended)); };
      DS.getRoutePerformanceScope = () => { syncScope(); return { schema: 1, document: scopeDocument, documentAgeMs: Math.round(performance.now()), reset: scopeReset, visits: scopeRoutes.map(({started,ended,...s}) => ({...s, elapsedMs: Math.round((ended ?? performance.now()) - started)})) }; };
      DS.recordRoutePerformanceStep = (name, start, duration) => { const s = scopeFor(start); if (!s) return; const item = s.steps[name] ||= {calls:0,totalWallMs:0,maxWallMs:0}; item.calls++; item.totalWallMs += duration; item.maxWallMs = Math.max(item.maxWallMs,duration); };
      DS.resetRoutePerformanceScope = () => { scopeReset++; scopeRoutes.length=0; activeScope=createScope(); scopeRoutes.push(activeScope); scopeHref=location.href; };
      DS.recordRoutePerformanceInput = (start, delay) => { const s=scopeFor(start); if(s){s.inputCount++; s.worstInputMs=Math.max(s.worstInputMs,Math.round(delay));} };

    function installRefreshTrackers() {
      if (DS.state.refreshTrackersInstalled) return;
      DS.state.refreshTrackersInstalled = true;

      // One activation may emit both pageshow and visibilitychange. Do not run
      // two immediate full-page passes, especially with dozens of open tabs.
      // Coalesce only visible presentation work; background data/tracking lanes
      // and the explicit user-configured hidden-tab pause remain unchanged.
      let visibleWakeTimer = 0;
      const visibilityHistory=[{at:performance.now(),state:document.visibilityState||"unknown"}];
      function taskVisibility(start,end){let previous=null;for(let i=visibilityHistory.length-1;i>=0;i--)if(visibilityHistory[i].at<=start){previous=visibilityHistory[i];break;}if(!previous||visibilityHistory.some(x=>x.at>start&&x.at<end))return "Unknown";return previous.state==="visible"?"Visible":previous.state==="hidden"?"Hidden":"Unknown";}
      function scheduleSettledVisibleWake(source) {
        const perf = runtimeCounters();
        perf.tabVisibleWakeRequests = Number(perf.tabVisibleWakeRequests || 0) + 1;
        if (visibleWakeTimer) {
          perf.tabVisibleWakeCoalesced = Number(perf.tabVisibleWakeCoalesced || 0) + 1;
          clearTimeout(visibleWakeTimer);
        }
        visibleWakeTimer = window.setTimeout(() => {
          visibleWakeTimer = 0;
          if (!DS.canStartForegroundWork() || document.hidden || DS.isQolPausedForTab?.()) return;
          // A hidden tab can navigate while timers are suspended. Reconcile its
          // route before trying to repair UI belonging to the previous page.
          DS.noteAdaptiveVisibleDispatch?.();
          if (checkRouteChange()) return;
          perf.tabVisibleWakeRuns = Number(perf.tabVisibleWakeRuns || 0) + 1;
          scheduleNonChatPresentationRecovery(source);
          scheduleSavedOpenedLane(source, 40);
          const primed = primeLargeChatMessageLane(source);
          if (!primed && DS.state.messageDirtyRoots?.size) DS.scheduleMessageLane?.("visible-dirty-resume");
          DS.scheduleRun?.({ source: `${source}-settled`, dirty: ["all"] });
        }, 160);
      }

      document.addEventListener("scroll", () => {
        DS.state.userScrollingUntil = Date.now() + 220;
        scheduleLazyHistoryEnhancement();
      }, { passive: true, capture: true });

      document.addEventListener("visibilitychange", () => {
        visibilityHistory.push({at:performance.now(),state:document.visibilityState||"unknown"});if(visibilityHistory.length>32)visibilityHistory.shift();
        if (DS.androidLifecycle?.managed) return;
        DS.syncAdaptiveTabLifecycle?.("visibility");
        DS.applyPerformanceMode?.();

        if (document.hidden) {
          clearTimeout(visibleWakeTimer);
          visibleWakeTimer = 0;
          if (!discardedWakeSessionActive()) DS.maybeAutoReadNotifications?.("tab-hidden");
        } else if (discardedWakeSessionActive()) {
          clearTimeout(visibleWakeTimer);
          visibleWakeTimer = 0;
          noteDiscardedWakeVisible("visibilitychange");
          DS.scheduleRun?.({ priority: "critical", immediate: true, source: "discarded-wake-visible" });
          scheduleChatStartupQuietResume("discarded-visible");
        } else {
          scheduleSettledVisibleWake("visible");
        }
      }, true);

      window.addEventListener("pagehide", () => DS.cancelAdaptiveBoundaryOnPageHide?.(), { passive: true });
      window.addEventListener("pageshow", () => {
        if (DS.androidLifecycle?.managed) return;
        DS.syncAdaptiveTabLifecycle?.("pageshow");
        if (discardedWakeSessionActive()) {
          if (!document.hidden) noteDiscardedWakeVisible("pageshow");
          DS.scheduleRun?.({ priority: "critical", immediate: true, source: "discarded-wake-pageshow" });
          scheduleChatStartupQuietResume("discarded-pageshow");
          return;
        }
        // pageshow can fire alongside visibilitychange when returning to a
        // background tab. A single settled wake handles both events.
        if (!document.hidden) scheduleSettledVisibleWake("pageshow");
      }, true);

      window.addEventListener("popstate", () => {
        // Let the URL/history entry settle first; checkRouteChange then performs
        // the synchronous non-chat scrub before the normal rerun quiet period.
        setTimeout(() => {
          if (!checkRouteChange()) scheduleNonChatPresentationRecovery("popstate");
        }, 0);
      }, true);

      document.addEventListener("dragonscript-qol-compact", () => {
        DS.scheduleRun?.({ priority: "slow", source: "compact" });
      }, true);

      // Firefox/Android long-press selection shares the main thread with React
      // and the native selection toolbar. Never cancel pointer/touch/selection
      // events; simply keep optional QoL presentation work out of the way.
      // Short bounded windows and no timers/DOM observers are added here.
      let mobileMessageTouchActive = false;
      let mobileSelectionLastAt = 0;
      const isMobileSelectionContext = () => {
        const env = DS.getRuntimeEnvironment?.() || DS.getAndroidEnvironment?.() || {};
        return !!env.android || /Android/i.test(navigator.userAgent || "");
      };
      const messageForSelectionNode = node => {
        const el = node?.nodeType === Node.ELEMENT_NODE ? node : node?.parentElement;
        return el?.closest?.("div[id^='message-']") || null;
      };
      const quietMobileSelection = (duration, kind) => {
        const now = Date.now();
        DS.state.nativeActionQuietUntil = Math.max(Number(DS.state.nativeActionQuietUntil || 0), now + duration);
        const perf = runtimeCounters();
        if (kind === "start") perf.mobileTextSelectionStarts = Number(perf.mobileTextSelectionStarts || 0) + 1;
        if (kind === "change") perf.mobileTextSelectionChanges = Number(perf.mobileTextSelectionChanges || 0) + 1;
        perf.mobileTextSelectionLastAt = now;
      };
      document.addEventListener("pointerdown", event => {
        if (event.pointerType !== "touch" || !DS.state?.settings?.enabled ||
            !DS.isSingleChatPage?.() || !isMobileSelectionContext()) return;
        mobileMessageTouchActive = !!messageForSelectionNode(event.target);
        if (mobileMessageTouchActive) quietMobileSelection(650, "start");
      }, { capture: true, passive: true });
      document.addEventListener("pointerup", () => {
        if (!mobileMessageTouchActive) return;
        mobileMessageTouchActive = false;
        quietMobileSelection(750, "end");
      }, { capture: true, passive: true });
      document.addEventListener("pointercancel", () => { mobileMessageTouchActive = false; }, { capture: true, passive: true });
      document.addEventListener("selectionchange", () => {
        if (!DS.state?.settings?.enabled || !DS.isSingleChatPage?.() ||
            !isMobileSelectionContext()) return;
        const now = Date.now();
        if (now - mobileSelectionLastAt < 240) return;
        const selection = window.getSelection?.();
        if (!selection || selection.isCollapsed || !messageForSelectionNode(selection.anchorNode)) return;
        mobileSelectionLastAt = now;
        quietMobileSelection(1100, "change");
      }, { passive: true });

      // Protect native Regenerate/Send interactions from nonessential QoL work.
      // Never preventDefault(), synthesize a click, or inspect message text.
      document.addEventListener("pointerdown", event => {
        if (!DS.isSingleChatPage?.() || !DS.state?.settings?.enabled) return;
        const button = event.target?.closest?.("button");
        if (!button || button.matches?.("[id^='ds-'],[class*='ds-qol']") || button.closest?.("#ds-qol-panel,[data-ds-qol-owned]")) return;
        const label = String(button.getAttribute("aria-label") || button.getAttribute("title") || button.textContent || "").trim().slice(0, 90);
        const mobile = window.innerWidth <= 760 || !!(DS.getRuntimeEnvironment?.()?.android);
        const generationAction = /\b(?:regenerat(?:e|ion)?|reroll|retry|send(?: message)?)\b/i.test(label);
        const mobileEditOrRating = mobile && /\b(?:edit|save|cancel|rating|rate|dislike|like|thumbs?\s*(?:up|down))\b/i.test(label);
        if (!generationAction && !mobileEditOrRating) return;
        DS.state.nativeActionQuietUntil = Math.max(Number(DS.state.nativeActionQuietUntil || 0), Date.now() + (mobile ? 1450 : 1100));
        const counters = runtimeCounters();
        counters.nativeActionGuardStarts = Number(counters.nativeActionGuardStarts || 0) + 1;
        if (mobileEditOrRating) counters.mobileNativeActionQuietStarts = Number(counters.mobileNativeActionQuietStarts || 0) + 1;
      }, { capture: true, passive: true });

      // Event Timing is optional. Never install this browser-level observer when
      // detailed diagnostics are off; enabling diagnostics later activates it.
      DS.syncNativeInputTimingObserver = () => {
        const wantsInputTiming = !!DS.state?.settings?.performanceDiagnostics;
        if (!wantsInputTiming) {
          DS.state.nativeInputObserver?.disconnect?.();
          DS.state.nativeInputObserver = null;
          return;
        }
        if (DS.state.nativeInputObserver) return;
        try {
          if (typeof PerformanceObserver !== "function" ||
              !PerformanceObserver.supportedEntryTypes?.includes?.("event")) return;
          const inputObserver = new PerformanceObserver(list => {
            if (!DS.state?.settings?.performanceDiagnostics || document.hidden || !DS.isSingleChatPage?.()) return;
            const counters = runtimeCounters();
            for (const entry of list.getEntries()) {
              if (entry.name !== "click") continue;
              const delay = Math.max(0, Number(entry.processingStart || 0) - Number(entry.startTime || 0));
              const duration = Math.max(0, Number(entry.duration || 0));
              const target = entry.target?.closest?.("button");
              const label = String(target?.getAttribute?.("aria-label") || target?.getAttribute?.("title") || "").slice(0, 60);
              const category = /regenerat|reroll|retry/i.test(label) ? "regenerate" : /send/i.test(label) ? "send" : "other";
              DS.recordRoutePerformanceInput?.(Number(entry.startTime || 0), delay);
              counters.nativeSlowClickSamples = Number(counters.nativeSlowClickSamples || 0) + 1;
              counters.nativeWorstInputDelayMs = Math.max(Number(counters.nativeWorstInputDelayMs || 0), Math.round(delay));
              counters.nativeWorstClickMs = Math.max(Number(counters.nativeWorstClickMs || 0), Math.round(duration));
              counters.nativeLastSlowClickCategory = category;
            }
          });
          inputObserver.observe({ type: "event", durationThreshold: 64 });
          DS.state.nativeInputObserver = inputObserver;
        } catch {}
      };
      DS.syncNativeInputTimingObserver();

      // Runtime Improvements owns the shared long-task observer when installed.
      // A Custom Lite package without that module keeps the local fallback.
      // Keep only the CURRENT listing session, never a history of URLs or tasks.
      // Date-free, numeric-only summaries cost nothing while scrolling.
      const listingRoutes = { "/": "Home", "/favorite-bots": "Favorites", "/recommended-bots": "Recommendations" };
      let listingRoutePath = String(location.pathname || "/");
      let listingRouteSince = performance.now();
      const syncListingLongTaskRoute = () => {
        const path = String(location.pathname || "/");
        if (path === listingRoutePath) return;
        listingRoutePath = path;
        listingRouteSince = performance.now();
        // Reset only diagnostic counters, not saved data or the existing global
        // browser Long Task counters. No DOM queries or asynchronous work.
        delete runtimeCounters().listingLongTaskSummary;
      };
      DS.syncListingLongTaskDiagnosticRoute = syncListingLongTaskRoute;
      const recentTasks = [];
      const priorSync = DS.syncListingLongTaskDiagnosticRoute;
      DS.syncListingLongTaskDiagnosticRoute = () => { priorSync?.(); syncScope(); };
      const consumeLongTasks = entries => {
        if (!DS.state?.settings?.performanceDiagnostics && !DS.isDiagnosticTraceActive?.("normal")) return;
        syncListingLongTaskRoute();
        const counters = runtimeCounters();
        const route = listingRoutes[listingRoutePath] || "";
        // A browser may deliver a task just after an SPA transition; do not
        // assign work that began on the previous route to the new one.
        const listing = route ? (counters.listingLongTaskSummary ||
          (counters.listingLongTaskSummary = {
            route, path: listingRoutePath, count: 0, totalMs: 0, maxMs: 0,
            qolOverlapCount: 0, noQolOverlapCount: 0, sampleStartedAt: Date.now()
          })) : null;
        for (const entry of entries) {
          const ms = Number(entry.duration || 0);
          const rounded = Math.round(ms * 10) / 10;
          const start = Number(entry.startTime || 0);
          if (!Number.isFinite(ms) || ms <= 0 || !Number.isFinite(start) || start < 0) continue;
          const syncOverlaps = longTaskOverlapNames(start, start + ms, true);
          // The separately measured synchronous intervals are QoL overlap too.
          // Use the union for every counter, including older route visits.
          const overlaps = [...new Set([...longTaskOverlapNames(start, start + ms), ...syncOverlaps])];
          if (listing && Number.isFinite(ms) && ms > 0 && start >= listingRouteSince) {
            listing.count += 1;
            listing.totalMs = Math.round((listing.totalMs + ms) * 10) / 10;
            listing.maxMs = Math.max(listing.maxMs, rounded);
            if (overlaps.length) listing.qolOverlapCount += 1;
            else listing.noQolOverlapCount += 1;
          }
          const scoped = scopeFor(start);
          if (scoped) { scoped.count++; scoped.totalMs = Math.round((scoped.totalMs + ms)*10)/10; scoped.maxMs = Math.max(scoped.maxMs, rounded); if (overlaps.length) scoped.overlap++; if (syncOverlaps.length) scoped.syncOverlap++; }
          counters.longTaskTotalMs = Math.round((Number(counters.longTaskTotalMs || 0) + ms) * 10) / 10;
          recentTasks.push({ end: start + ms, ms });
          if (recentTasks.length > 640) recentTasks.shift();
          counters.longTasks = Number(counters.longTasks || 0) + 1;
          const scope=taskVisibility(start,start+ms),key="longTasks"+scope;
          counters[key]=(counters[key]||0)+1;
          counters[key+"Ms"]=Math.round(((counters[key+"Ms"]||0)+ms)*10)/10;
          if(overlaps.length)counters[key+"QolOverlap"]=(counters[key+"QolOverlap"]||0)+1;
          counters.lastLongTaskMs = rounded;
          counters.maxLongTaskMs = Math.max(Number(counters.maxLongTaskMs || 0), rounded);
          counters.lastLongTaskOverlap = overlaps.join(", ") || "none";
          // Measured synchronous intervals include selected named phases
          // outside runtime steps. Neither type establishes full task causation.
          counters.longTasksWithQolMeasuredSyncOverlap = Number(counters.longTasksWithQolMeasuredSyncOverlap || 0) + (syncOverlaps.length ? 1 : 0);
          counters.longTasksWithQolWallOnlyOverlap = Number(counters.longTasksWithQolWallOnlyOverlap || 0) + (!syncOverlaps.length && overlaps.length ? 1 : 0);
          // Overlap is correlation only: third-party and native rendering may run
          // in the same browser task. Avoid attributing the full task to QoL.
          if (overlaps.length) {
            counters.longTasksWithQolOverlap = Number(counters.longTasksWithQolOverlap || 0) + 1;
            counters.maxLongTaskWithQolOverlapMs = Math.max(Number(counters.maxLongTaskWithQolOverlapMs || 0), rounded);
          } else {
            counters.longTasksWithoutQolOverlap = Number(counters.longTasksWithoutQolOverlap || 0) + 1;
            counters.maxLongTaskWithoutQolOverlapMs = Math.max(Number(counters.maxLongTaskWithoutQolOverlapMs || 0), rounded);
          }
        }
      };
      DS.getObservedLongTaskWindow = () => {
        const now = performance.now();
        while (recentTasks.length && recentTasks[0].end < now - 30000) recentTasks.shift();
        return { count30s: recentTasks.length, totalMs30s: Math.round(recentTasks.reduce((sum, row) => sum + Math.min(row.ms, Math.max(0, row.end - (now - 30000))), 0)) };
      };
      if (typeof DS.subscribeRuntimeLongTasks === "function") {
        DS.state.longTaskSubscription = DS.subscribeRuntimeLongTasks(consumeLongTasks);
        runtimeCounters().sharedLongTaskObserverReuses = Number(runtimeCounters().sharedLongTaskObserverReuses || 0) + 1;
      } else {
        try {
          if (typeof PerformanceObserver === "function" && PerformanceObserver.supportedEntryTypes?.includes?.("longtask")) {
            const observer = new PerformanceObserver(list => {
              const entries = list.getEntries();
              if (entries.length && DS.isSingleChatPage?.()) {
                DS.state.chatStartupLastLongTaskAt = Date.now();
              }
              consumeLongTasks(entries);
            });
            observer.observe({ type: "longtask" });
            DS.state.longTaskObserver = observer;
          }
        } catch {}
      }
    }


    return installRefreshTrackers;
  };

})();
}
