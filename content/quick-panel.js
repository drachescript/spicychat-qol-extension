if (!window.__DSQ_TAB_GATE__?.paused) {
(() => {
  "use strict";

  try {
    if (new URLSearchParams(location.search || "").get("dsQolRecommendationWorker") === "1") return;
  } catch {}

  if (window.__SPICYCHAT_QOL_QUICK_PANEL_V01841__) {
    window.DragonScriptQoL?.scheduleRun?.();
    return;
  }
  window.__SPICYCHAT_QOL_QUICK_PANEL_V01841__ = true;

  const DS = window.DragonScriptQoL;

  const PANEL_MARGIN = 12;
  const TAB_POSITION_KEY = "ds-qol-panel-tab-position-v1";
  const TAB_ENABLED_KEY = "ds-qol-panel-tab-enabled-v2";
  const LEGACY_TAB_ENABLED_KEY = "ds-qol-panel-tab-enabled-v1";
  const PLACEMENTS = new Set([
    "bottom-right",
    "bottom-left",
    "top-right",
    "top-left",
    "sidebar-below-blocked-creators",
    "custom"
  ]);

  const DOCKED_PLACEMENTS = new Set([
    "sidebar-below-blocked-creators"
  ]);

  // Panels have document/window listeners for dragging and composer layout.
  // Removing their DOM without aborting those listeners leaves callbacks holding
  // detached panels; a later focus/input/resize can otherwise reattach them.
  const panelListeners = new WeakMap();

  function disposePanel(panel) {
    if (!panel) return;
    const controller = panelListeners.get(panel);
    if (controller) {
      controller.abort();
      panelListeners.delete(panel);
    }
  }

  function panelMayMove(panel) {
    return !!(
      panel?.isConnected &&
      DS.state?.settings?.enabled &&
      DS.state?.settings?.showQuickPanel &&
      DS.isQuickPanelEnabledForTab?.() &&
      !window.__DSQ_TAB_GATE__?.paused
    );
  }

  function getSingleQuickPanel() {
    const panels = [...document.querySelectorAll("#ds-qol-panel")];
    if (!panels.length) return null;

    const primary =
      panels.find(panel => panel.dataset.dsPanelReady === "1") ||
      panels[0];

    panels.forEach(panel => {
      if (panel !== primary) {
        disposePanel(panel);
        panel.remove();
      }
    });

    return primary;
  }

  function removeAllQuickPanels() {
    document.querySelectorAll("#ds-qol-panel").forEach(panel => {
      disposePanel(panel);
      panel.remove();
    });
    removeEmptyDockHosts();
  }

  function openOptionsPage() {
    DS.openOptionsTarget?.("general");
  }

  function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
  }

  function panelNumber(name, fallback, min, max) {
    const raw = Number(DS.state?.settings?.[name]);
    return clamp(Number.isFinite(raw) ? raw : fallback, min, max);
  }

  function getPanelScale() {
    const panelScale = panelNumber("quickPanelUiScale", 100, 80, 125) / 100;
    const accessibilityScale = panelNumber("qolInterfaceScale", 100, 100, 150) / 100;
    return panelScale * accessibilityScale;
  }

  function applyPanelSizing(panel) {
    if (!panel) return;

    const width = panelNumber("quickPanelWidth", 280, 200, 440);
    const scale = getPanelScale();

    panel.style.setProperty("--ds-qol-panel-width", `${width}px`);
    panel.style.setProperty("--ds-qol-panel-zoom", String(scale));
  }

  function configuredPlacement() {
    const value = DS.state?.settings?.quickPanelPlacement || "bottom-right";

    // 0.1.8.25 had a chat-header dock. It ended up covering messages too easily,
    // so old saved values fall back to the safe bottom corner.
    if (value === "chat-header") return "bottom-right";

    return PLACEMENTS.has(value) ? value : "bottom-right";
  }

  function defaultTabPanelEnabled() {
    // False is the shipped default. An uninitialized setting must not briefly
    // turn the panel on while settings are loading or being imported.
    return DS.state?.settings?.quickPanelEnabledByDefaultInTab === true;
  }

  function readTabPanelEnabledOverride() {
    try {
      // Old overrides could survive updates and permanently suppress a panel that
      // is configured to be enabled by default. Discard that old one-time state.
      if (sessionStorage.getItem(LEGACY_TAB_ENABLED_KEY) !== null) {
        sessionStorage.removeItem(LEGACY_TAB_ENABLED_KEY);
      }

      const value = sessionStorage.getItem(TAB_ENABLED_KEY);
      if (value === "1") return true;
      if (value === "0") return false;
    } catch {}

    return null;
  }

  function writeTabPanelEnabledOverride(enabled) {
    try {
      // A deliberate per-tab choice must win over future global default
      // changes (including settings imports/presets) for the life of this tab.
      // This also prevents an explicit OFF from being silently forgotten just
      // because the default happened to be OFF at the time of the click.
      sessionStorage.setItem(TAB_ENABLED_KEY, enabled ? "1" : "0");
      return true;
    } catch {
      return false;
    }
  }

  DS.isQuickPanelEnabledForTab = function isQuickPanelEnabledForTab() {
    const override = readTabPanelEnabledOverride();
    if (override !== null) return override;
    return defaultTabPanelEnabled();
  };

  DS.setQuickPanelEnabledForTab = function setQuickPanelEnabledForTab(enabled) {
    if (!writeTabPanelEnabledOverride(!!enabled)) return false;

    if (!enabled) {
      removeAllQuickPanels();
    } else {
      DS.createQuickPanel?.();
      DS.updateQuickPanel?.();
    }
    return true;
  };

  function readTabPanelPosition() {
    try {
      const parsed = JSON.parse(sessionStorage.getItem(TAB_POSITION_KEY) || "null");
      if (!parsed || !Number.isFinite(Number(parsed.xPercent)) || !Number.isFinite(Number(parsed.yPercent))) {
        return null;
      }

      return {
        xPercent: clamp(Number(parsed.xPercent), 0, 100),
        yPercent: clamp(Number(parsed.yPercent), 0, 100),
        basePlacement: String(parsed.basePlacement || "")
      };
    } catch {
      return null;
    }
  }

  function writeTabPanelPosition(xPercent, yPercent, basePlacement) {
    try {
      sessionStorage.setItem(
        TAB_POSITION_KEY,
        JSON.stringify({
          xPercent: clamp(Number(xPercent) || 0, 0, 100),
          yPercent: clamp(Number(yPercent) || 0, 0, 100),
          basePlacement: String(basePlacement || configuredPlacement())
        })
      );
    } catch {}
  }

  function activeTabPanelPosition() {
    const stored = readTabPanelPosition();
    if (!stored) return null;

    return stored.basePlacement === configuredPlacement() ? stored : null;
  }

  function getPlacement() {
    return activeTabPanelPosition() ? "custom" : configuredPlacement();
  }

  function panelSize(panel) {
    const rect = panel.getBoundingClientRect();
    return {
      width: rect.width || 260,
      height: rect.height || 100
    };
  }

  function visibleComposerRect() {
    if (!DS.isSingleChatPage?.()) return null;

    const candidates = [
      ...document.querySelectorAll("textarea"),
      ...document.querySelectorAll("button[aria-label='send-message']")
    ].filter(el => {
      if (el.closest("#ds-qol-panel")) return false;

      const rect = el.getBoundingClientRect();
      const style = getComputedStyle(el);
      return (
        rect.width > 28 &&
        rect.height > 20 &&
        rect.bottom > window.innerHeight * 0.45 &&
        rect.top < window.innerHeight &&
        style.display !== "none" &&
        style.visibility !== "hidden"
      );
    });

    if (!candidates.length) return null;

    let left = window.innerWidth;
    let right = 0;
    let top = window.innerHeight;
    let bottom = 0;

    for (const el of candidates) {
      const rect = el.getBoundingClientRect();
      left = Math.min(left, rect.left);
      right = Math.max(right, rect.right);
      top = Math.min(top, rect.top);
      bottom = Math.max(bottom, rect.bottom);
    }

    return { left, right, top, bottom };
  }

  function panelHorizontalRange(panel, proposedX = null) {
    const size = panelSize(panel);
    let left = Number(proposedX);

    if (!Number.isFinite(left)) {
      const rect = panel.getBoundingClientRect();
      left = Number.isFinite(rect.left) ? rect.left : PANEL_MARGIN;
    }

    return {
      left,
      right: left + size.width
    };
  }

  function rangesOverlapHorizontally(a, b, padding = 4) {
    return !(a.right <= b.left + padding || a.left >= b.right - padding);
  }

  function composerBottomReserve(panel, proposedX = null) {
    const composer = visibleComposerRect();
    if (!composer || !panel) return PANEL_MARGIN;

    const panelRange = panelHorizontalRange(panel, proposedX);
    if (!rangesOverlapHorizontally(panelRange, composer, 6)) {
      return PANEL_MARGIN;
    }

    return Math.max(
      PANEL_MARGIN,
      Math.ceil(window.innerHeight - composer.top + PANEL_MARGIN)
    );
  }

  function floatingPanelBounds(panel, proposedX = null) {
    const size = panelSize(panel);
    const maxX = Math.max(PANEL_MARGIN, window.innerWidth - size.width - PANEL_MARGIN);
    const x = clamp(
      Number.isFinite(Number(proposedX)) ? Number(proposedX) : panel.getBoundingClientRect().left,
      PANEL_MARGIN,
      maxX
    );
    const safeBottom = composerBottomReserve(panel, x);
    const maxY = Math.max(
      PANEL_MARGIN,
      window.innerHeight - size.height - safeBottom
    );

    return { size, maxX, maxY };
  }

  function defaultCustomPercent(name, fallback) {
    return panelNumber(name, fallback, 0, 100);
  }


  function isDockedPlacement(placement) {
    return DOCKED_PLACEMENTS.has(placement);
  }

  function panelDockHost(id, className) {
    let host = document.getElementById(id);
    if (!host) {
      host = document.createElement("div");
      host.id = id;
      host.className = className;
    }
    return host;
  }

  function movePanelToDocument(panel) {
    if (!panelMayMove(panel) || panel.parentElement === document.documentElement) return;
    document.documentElement.appendChild(panel);
  }

  function removeEmptyDockHosts() {
    [
      "ds-qol-chat-header-dock",
      "ds-qol-sidebar-dock"
    ].forEach(id => {
      const host = document.getElementById(id);
      if (host && !host.contains(document.getElementById("ds-qol-panel"))) {
        host.remove();
      }
    });
  }

  function findSidebarBlockedCreatorsTarget() {
    const link =
      DS.getStablePageElement?.("quick-panel-blocked-creators-link", "a[href='/blocked-creators'],a[href$='/blocked-creators'],a[href*='/blocked-creators']") ||
      document.querySelector("a[href='/blocked-creators'],a[href$='/blocked-creators'],a[href*='/blocked-creators']");

    if (!link) return null;

    return link.closest(".w-full") || link.parentElement;
  }

  function dockPanel(panel, placement) {
    if (!panelMayMove(panel)) return false;
    if (placement === "sidebar-below-blocked-creators") {
      const target = findSidebarBlockedCreatorsTarget();
      if (!target) return false;

      const host = panelDockHost("ds-qol-sidebar-dock", "ds-qol-dock ds-qol-sidebar-dock");
      if (!host.parentElement) target.insertAdjacentElement("afterend", host);
      if (panel.parentElement !== host) host.appendChild(panel);
      removeEmptyDockHosts();
      return true;
    }

    return false;
  }

  function makePanelFixedAtCurrentSpot(panel) {
    if (!panelMayMove(panel)) return;
    const rect = panel.getBoundingClientRect();
    movePanelToDocument(panel);

    panel.style.position = "fixed";
    panel.style.left = `${rect.left}px`;
    panel.style.top = `${rect.top}px`;
    panel.style.right = "auto";
    panel.style.bottom = "auto";
    panel.dataset.dsPanelPlacement = "custom";
  }

  function getSidebarSafeLeft() {
    const nav = DS.getStablePageElement?.("quick-panel-nav", "nav") || document.querySelector("nav");
    if (!nav) return PANEL_MARGIN;

    const rect = nav.getBoundingClientRect();
    const style = getComputedStyle(nav);

    if (
      rect.width > 44 &&
      rect.height > 80 &&
      rect.left <= 4 &&
      rect.right < window.innerWidth * 0.55 &&
      style.display !== "none" &&
      style.visibility !== "hidden"
    ) {
      return Math.round(rect.right + PANEL_MARGIN);
    }

    return PANEL_MARGIN;
  }

  function getTopSafeOffset() {
    const candidates = [
      ...document.querySelectorAll("header, [class*='sticky'][class*='top-0'], .sticky.top-0")
    ];

    let bottom = 0;

    for (const el of candidates) {
      if (el.closest("#ds-qol-panel")) continue;

      const rect = el.getBoundingClientRect();
      const style = getComputedStyle(el);

      if (
        rect.width > 80 &&
        rect.height >= 32 &&
        rect.top <= 6 &&
        rect.bottom > bottom &&
        rect.bottom < 140 &&
        style.display !== "none" &&
        style.visibility !== "hidden"
      ) {
        bottom = rect.bottom;
      }
    }

    return Math.round(Math.max(PANEL_MARGIN, bottom + PANEL_MARGIN));
  }

  function setPanelFixedMaxHeight(panel, top, bottom = PANEL_MARGIN) {
    const scale = getPanelScale();
    const maxPercent = panelNumber("quickPanelMaxHeightPercent", 80, 25, 95);
    const viewportLimit = window.innerHeight * (maxPercent / 100);
    const availableVisual = Math.max(
      140,
      Math.min(viewportLimit, window.innerHeight - top - bottom)
    );

    panel.style.setProperty(
      "--ds-qol-body-max-height",
      `${Math.max(80, Math.floor((availableVisual - 52) / scale))}px`
    );
  }

  function fitPanelToVisibleContent(panel) {
    if (!panel) return;

    const body = panel.querySelector(".ds-qol-body");
    const head = panel.querySelector(".ds-qol-head");

    panel.style.setProperty("height", "auto", "important");
    panel.style.setProperty("min-height", "0", "important");
    panel.style.setProperty("max-height", "none", "important");
    panel.style.setProperty("block-size", "auto", "important");

    if (panel.classList.contains("ds-closed") || !body || !head) return;

    const scale = getPanelScale();
    const maxPercent = panelNumber("quickPanelMaxHeightPercent", 80, 25, 95);
    const topOffset = Number.parseFloat(panel.style.top || "") || PANEL_MARGIN;
    const bottomOffset = Math.max(
      Number.parseFloat(panel.style.bottom || "") || PANEL_MARGIN,
      composerBottomReserve(panel)
    );
    const viewportLimit = window.innerHeight * (maxPercent / 100);
    const availableVisual = Math.max(
      140,
      Math.min(viewportLimit, window.innerHeight - topOffset - bottomOffset)
    );

    const panelStyle = getComputedStyle(panel);
    const bodyStyle = getComputedStyle(body);
    const chromeCss =
      head.getBoundingClientRect().height / scale +
      (Number.parseFloat(panelStyle.paddingTop) || 0) +
      (Number.parseFloat(panelStyle.paddingBottom) || 0) +
      (Number.parseFloat(panelStyle.borderTopWidth) || 0) +
      (Number.parseFloat(panelStyle.borderBottomWidth) || 0) +
      (Number.parseFloat(bodyStyle.marginTop) || 0);
    const bodyLimitCss = Math.max(80, Math.floor(availableVisual / scale - chromeCss));

    body.style.setProperty("height", "auto", "important");
    body.style.setProperty("min-height", "0", "important");
    body.style.setProperty("max-height", `${bodyLimitCss}px`, "important");
    body.style.setProperty("flex", "0 0 auto", "important");
    body.style.setProperty(
      "overflow-y",
      body.scrollHeight > bodyLimitCss + 2 ? "auto" : "visible",
      "important"
    );
  }

  function panelRouteKey() {
    return `${location.pathname}${location.search}`;
  }

  function setPanelClosed(panel, closed) {
    if (!panel) return;

    panel.classList.toggle("ds-closed", !!closed);

    const toggle = panel.querySelector(".ds-qol-toggle");
    if (toggle) {
      toggle.textContent = closed ? "+" : "-";
      toggle.title = closed ? "Expand" : "Collapse";
    }
  }

  function applyDefaultPanelStateForRoute(panel, force = false) {
    const route = panelRouteKey();
    if (!force && panel.dataset.dsPanelRoute === route) return;

    panel.dataset.dsPanelRoute = route;
    delete panel.dataset.dsManualPanelOpen;
    delete panel.dataset.dsAutoCollapsedForOverlap;
    setPanelClosed(panel, !!DS.state?.settings?.quickPanelDefaultClosed);
  }

  function applyQuickPanelPosition(panel) {
    if (!panelMayMove(panel) || panel.classList.contains("ds-qol-dragging")) return;

    const settings = DS.state?.settings || {};
    const placement = getPlacement();

    panel.classList.toggle("ds-qol-draggable", !!settings.quickPanelDraggable);
    panel.dataset.dsPanelPlacement = placement;
    applyPanelSizing(panel);

    panel.style.left = "";
    panel.style.right = "";
    panel.style.top = "";
    panel.style.bottom = "";
    panel.style.position = "";
    panel.style.height = "";
    panel.style.minHeight = "";
    panel.style.maxHeight = "";
    panel.style.removeProperty("--ds-qol-body-max-height");

    if (dockPanel(panel, placement)) {
      return;
    }

    movePanelToDocument(panel);
    removeEmptyDockHosts();

    const topSafe = getTopSafeOffset();
    const leftSafe = getSidebarSafeLeft();
    const size = panelSize(panel);
    const viewportMaxX = Math.max(
      PANEL_MARGIN,
      window.innerWidth - size.width - PANEL_MARGIN
    );

    panel.style.position = "fixed";

    if (placement === "custom") {
      const tabPosition = activeTabPanelPosition();
      const xPercent = tabPosition?.xPercent ?? defaultCustomPercent("quickPanelCustomXPercent", 70);
      const yPercent = tabPosition?.yPercent ?? defaultCustomPercent("quickPanelCustomYPercent", 12);
      const x = clamp((viewportMaxX * xPercent) / 100, PANEL_MARGIN, viewportMaxX);
      const { maxY } = floatingPanelBounds(panel, x);
      const y = clamp((maxY * yPercent) / 100, PANEL_MARGIN, maxY);
      const safeBottom = composerBottomReserve(panel, x);

      panel.style.left = `${x}px`;
      panel.style.top = `${y}px`;
      setPanelFixedMaxHeight(panel, y, safeBottom);
      return;
    }

    let projectedX = PANEL_MARGIN;

    if (placement.includes("right")) {
      panel.style.right = `${PANEL_MARGIN}px`;
      projectedX = viewportMaxX;
    }

    if (placement.includes("left")) {
      panel.style.left = `${leftSafe}px`;
      projectedX = clamp(leftSafe, PANEL_MARGIN, viewportMaxX);
    }

    const safeBottom = composerBottomReserve(panel, projectedX);

    if (placement.includes("top")) {
      panel.style.top = `${topSafe}px`;
      setPanelFixedMaxHeight(panel, topSafe, safeBottom);
    }

    if (placement.includes("bottom")) {
      panel.style.bottom = `${safeBottom}px`;
      setPanelFixedMaxHeight(panel, PANEL_MARGIN, safeBottom);
    }
  }

  function rectsOverlap(a, b, padding = 4) {
    return !(
      a.right <= b.left + padding ||
      a.left >= b.right - padding ||
      a.bottom <= b.top + padding ||
      a.top >= b.bottom - padding
    );
  }

  function panelCoversChatContent(panel) {
    if (!panel || !DS.isSingleChatPage?.()) return false;
    if (panel.classList.contains("ds-closed")) return false;
    if (isDockedPlacement(getPlacement())) return false;

    const panelRect = panel.getBoundingClientRect();
    const targets = [
      ...document.querySelectorAll("[id^='message-']"),
      ...document.querySelectorAll("textarea")
    ].filter(el => {
      if (el.closest("#ds-qol-panel")) return false;
      const rect = el.getBoundingClientRect();
      const style = getComputedStyle(el);
      return (
        rect.width > 40 &&
        rect.height > 20 &&
        rect.bottom > 0 &&
        rect.top < window.innerHeight &&
        style.display !== "none" &&
        style.visibility !== "hidden"
      );
    });

    return targets.some(el => rectsOverlap(panelRect, el.getBoundingClientRect(), 6));
  }

  function panelInteractionActive(panel) {
    if (!panel) return false;
    if (panel.contains(document.activeElement)) return true;
    return Date.now() < Number(panel.dataset.dsInteractionUntil || 0);
  }

  function applyOverlapAutoCollapse(panel) {
    const settings = DS.state?.settings || {};

    if (panelInteractionActive(panel)) return false;

    if (settings.quickPanelAutoCollapseOverlap === false) return false;
    if (panel.dataset.dsManualPanelOpen === "1") return false;
    if (!panelCoversChatContent(panel)) return false;

    panel.dataset.dsAutoCollapsedForOverlap = "1";
    setPanelClosed(panel, true);
    return true;
  }

  function persistCustomPanelPosition(panel, x, y) {
    const { maxX, maxY } = floatingPanelBounds(panel, x);
    const xPercent = maxX > 0 ? (clamp(x, PANEL_MARGIN, maxX) / maxX) * 100 : 0;
    const yPercent = maxY > 0 ? (clamp(y, PANEL_MARGIN, maxY) / maxY) * 100 : 0;

    writeTabPanelPosition(xPercent, yPercent, configuredPlacement());
  }

  function installPanelDragging(panel) {
    if (!panel || panel.dataset.dsDragInstalled === "1") return;
    panel.dataset.dsDragInstalled = "1";

    const head = panel.querySelector(".ds-qol-head");
    if (!head) return;

    // Abort all document/window listeners as soon as the panel is removed.
    // This also prevents repeated panel rebuilds from accumulating handlers.
    const listenerController = new AbortController();
    panelListeners.set(panel, listenerController);
    const listenerOptions = { capture: true, signal: listenerController.signal };
    let dragging = null;

    const stopDragging = event => {
      if (!dragging) return;
      if (!panelMayMove(panel)) {
        dragging = null;
        return;
      }

      try {
        event?.preventDefault?.();
      } catch {}

      const rect = panel.getBoundingClientRect();
      dragging = null;
      panel.classList.remove("ds-qol-dragging");

      persistCustomPanelPosition(panel, rect.left, rect.top);
    };

    const moveDragging = event => {
      if (!dragging || !panelMayMove(panel)) return;

      const size = panelSize(panel);
      const maxX = Math.max(PANEL_MARGIN, window.innerWidth - size.width - PANEL_MARGIN);
      const x = clamp(event.clientX - dragging.offsetX, PANEL_MARGIN, maxX);
      const { maxY } = floatingPanelBounds(panel, x);
      const y = clamp(event.clientY - dragging.offsetY, PANEL_MARGIN, maxY);
      const safeBottom = composerBottomReserve(panel, x);

      panel.dataset.dsPanelPlacement = "custom";
      panel.style.position = "fixed";
      panel.style.left = `${x}px`;
      panel.style.top = `${y}px`;
      panel.style.right = "auto";
      panel.style.bottom = "auto";
      setPanelFixedMaxHeight(panel, y, safeBottom);

      event.preventDefault();
    };

    head.addEventListener("pointerdown", event => {
      if (!panelMayMove(panel)) return;
      const settings = DS.state?.settings || {};
      if (!settings.quickPanelDraggable) return;
      if (event.button !== 0) return;
      if (event.target?.closest?.("button, input, select, textarea, a")) return;

      makePanelFixedAtCurrentSpot(panel);

      const rect = panel.getBoundingClientRect();
      dragging = {
        offsetX: event.clientX - rect.left,
        offsetY: event.clientY - rect.top
      };

      panel.classList.add("ds-qol-dragging");

      event.preventDefault();
    });

    document.addEventListener("pointermove", moveDragging, listenerOptions);
    document.addEventListener("pointerup", stopDragging, listenerOptions);
    document.addEventListener("pointercancel", stopDragging, listenerOptions);

    const refreshForComposer = event => {
      if (!panelMayMove(panel) || DS.deferAdaptivePresentation?.()) return;
      const target = event?.target;
      if (!target || target.closest?.("#ds-qol-panel")) return;
      if (!target.matches?.("textarea, input[placeholder*='Message'], [contenteditable='true']")) return;

      requestAnimationFrame(() => {
        if (!panelMayMove(panel)) return;
        applyQuickPanelPosition(panel);
        fitPanelToVisibleContent(panel);
      });
    };

    document.addEventListener("input", refreshForComposer, listenerOptions);
    document.addEventListener("focusin", refreshForComposer, listenerOptions);

    window.addEventListener("resize", () => {
      if (!panelMayMove(panel) || DS.deferAdaptivePresentation?.()) return;
      applyQuickPanelPosition(panel);
      fitPanelToVisibleContent(panel);
    }, { signal: listenerController.signal });
  }

  DS.setQuickStatus = function setQuickStatus(text, sticky = false) {
    const el = document.getElementById("ds-qol-status");

    if (!el) return;

    el.textContent = text;

    clearTimeout(DS.state.quickPanelStatusTimer);

    if (!sticky) {
      DS.state.quickPanelStatusTimer = setTimeout(
        () => DS.updateQuickPanel?.(),
        2500
      );
    }
  };

  DS.cancelHiddenQuickPanelUpdates = function cancelHiddenQuickPanelUpdates() {
    if (!DS.deferAdaptivePresentation?.()) return;
    const perf = DS.state.runtimePerformance || (DS.state.runtimePerformance = {});
    for (const key of ["quickPanelRenderQuietTimer", "quickPanelTrailingUpdateTimer"]) {
      if (!DS.state[key]) continue;
      clearTimeout(DS.state[key]); DS.state[key] = 0;
      perf.adaptiveLifecyclePanelTimersCancelled = (perf.adaptiveLifecyclePanelTimersCancelled || 0) + 1;
    }
  };
  function deferHiddenPanel() {
    if (!DS.deferAdaptivePresentation?.()) return false;
    const perf = DS.state.runtimePerformance || (DS.state.runtimePerformance = {});
    perf.adaptiveLifecyclePanelDeferrals = (perf.adaptiveLifecyclePanelDeferrals || 0) + 1;
    DS.cancelHiddenQuickPanelUpdates();
    return true;
  }

  DS.createQuickPanel = function createQuickPanel() {
    const { settings } = DS.state;

    if (
      !settings?.enabled ||
      !settings?.showQuickPanel ||
      !DS.isQuickPanelEnabledForTab?.()
    ) {
      removeAllQuickPanels();
      return;
    }

    if (deferHiddenPanel()) return;
    const existing = getSingleQuickPanel();
    if (existing) {
      if (existing.dataset.dsPanelReady === "1") {
        applyDefaultPanelStateForRoute(existing);
        return;
      }

      disposePanel(existing);
      existing.remove();
    }

    const panel = document.createElement("div");
    panel.id = "ds-qol-panel";

    DS.setSafeMarkup(panel, `
      <div class="ds-qol-head">
        <span class="ds-qol-title">SpicyChat QoL</span>
        <button class="ds-qol-toggle" type="button" title="Collapse">-</button>
      </div>

      <div class="ds-qol-body">
        <div class="ds-qol-status" id="ds-qol-status">Loading...</div>
        <div class="ds-qol-status" id="ds-qol-loaded-message-count" title="Messages currently loaded on this chat page, not the total chat size.">Messages shown: 0</div>

        <div class="ds-qol-row" id="ds-qol-normal-row">
          <button id="ds-qol-options" type="button">Options</button>
          <button id="ds-qol-fill-listing" type="button">Fill now</button>
        </div>

        <div id="ds-qol-chat-list-tools">
          <div id="ds-qol-chat-search-wrap">
            <input
              id="ds-qol-chat-search"
              type="text"
              placeholder="Search loaded and imported chat names..."
            >
          </div>

          <div id="ds-qol-imported-chat-results" class="ds-qol-imported-chat-results" role="region" aria-label="Locally imported chat search matches" hidden></div>

          <div id="ds-qol-chat-sort-wrap">
            <select id="ds-qol-chat-sort">
              <option value="default">Last messaged / default</option>
              <option value="messages-desc">Most messages first</option>
              <option value="messages-asc">Fewest messages first</option>
              <option value="alpha-asc">Alphabetical A-Z</option>
              <option value="alpha-desc">Alphabetical Z-A</option>
            </select>
          </div>

          <div id="ds-qol-chat-filter-wrap">
            <select id="ds-qol-chat-message-filter" aria-label="Filter chats by message count">
              <option value="all">All message counts</option>
              <option value="0">0 messages</option>
              <option value="1-9">1-9 messages</option>
              <option value="10-49">10-49 messages</option>
              <option value="50-99">50-99 messages</option>
              <option value="100-499">100-499 messages</option>
              <option value="500+">500+ messages</option>
              <option value="unknown">Unknown count</option>
            </select>
            <select id="ds-qol-chat-saved-filter" aria-label="Filter chats by local saved state">
              <option value="all">All saved states</option>
              <option value="favorite">Favorite history</option>
              <option value="later">Later</option>
              <option value="both">Favorite + Later</option>
              <option value="saved">Any locally saved</option>
              <option value="neither">Neither</option>
            </select>
            <select id="ds-qol-chat-blocked-filter" aria-label="Filter chats by blocked state">
              <option value="all">All blocked states</option>
              <option value="blocked">Blocked only</option>
              <option value="unblocked">Not blocked</option>
            </select>
            <span id="ds-qol-chat-filter-summary" class="ds-qol-small-note">Showing 0/0</span>
          </div>

          <div class="ds-qol-row" id="ds-qol-chat-list-buttons">
            <button id="ds-qol-scan-visible" type="button">Scan visible</button>
            <button id="ds-qol-load-all-chats" type="button">Import via API</button>
            <button id="ds-qol-full-rescan-chats" type="button" style="display:none;">Rescan API</button>
            <select id="ds-qol-native-load-pages" aria-label="Native Load More pages per click" title="Limit native Load More clicks to prevent page slowdowns">
              <option value="1">1 native page</option>
              <option value="5">5 native pages</option>
              <option value="20">20 native pages</option>
            </select>
            <button id="ds-qol-load-native-chats" type="button" title="Manually click SpicyChat's native Load More, in bounded batches. This adds actual page cards and can slow large chat lists.">Load native cards</button>
            <button id="ds-qol-chat-message-index" type="button" title="Search previously indexed message text. Indexing starts only when requested.">Search messages</button>
          </div>
          <div id="ds-qol-load-all-status" class="ds-qol-small-note" role="status" aria-live="polite" style="display:none;"></div>
        </div>

        <div id="ds-qol-smart-filter-pins-row" class="ds-qol-smart-filter-pins" style="display:none;">
          <span class="ds-qol-small-note">Pinned filters</span>
          <div id="ds-qol-smart-filter-pins" class="ds-qol-row"></div>
        </div>

        <div id="ds-qol-current-chat-search-tools">
          <div class="ds-qol-current-chat-search-head">
            <span>Search this chat</span>
            <span id="ds-qol-current-chat-search-count">0 / 0</span>
          </div>
          <input
            id="ds-qol-current-chat-search"
            type="search"
            placeholder="Search messages..."
            autocomplete="off"
            aria-label="Search this chat"
          >
          <select id="ds-qol-current-chat-search-scope" aria-label="Search messages from">
            <option value="all">All messages</option>
            <option value="bot">Bot messages</option>
            <option value="user">Your messages</option>
          </select>
          <div class="ds-qol-row" id="ds-qol-current-chat-search-nav">
            <button id="ds-qol-current-chat-search-prev" type="button" title="Previous result">Previous</button>
            <button id="ds-qol-current-chat-search-next" type="button" title="Next result">Next</button>
          </div>
          <button id="ds-qol-current-chat-search-load-older" type="button" hidden>Load older</button>
        </div>

        <div class="ds-qol-row" id="ds-qol-focus-row">
          <button id="ds-qol-focus-mode" type="button">Focus mode</button>
        </div>

        <div class="ds-qol-row" id="ds-qol-character-profile-row">
          <button id="ds-qol-character-profile" type="button">Character profile</button>
        </div>

        <div class="ds-qol-row" id="ds-qol-saved-snippets-row">
          <button id="ds-qol-saved-snippets" type="button">Saved snippets</button>
        </div>

        <div class="ds-qol-row" id="ds-qol-custom-pictures-row">
          <button id="ds-qol-custom-pictures" type="button">Custom Pictures</button>
        </div>

        <div class="ds-qol-row" id="ds-qol-creator-trigger-row">
          <button id="ds-qol-creator-trigger" type="button">Creator trigger preview</button>
        </div>

        <div class="ds-qol-row" id="ds-qol-image-gen-row">
          <button id="ds-qol-image-gen" type="button">Image generator</button>
        </div>

        <div class="ds-qol-row" id="ds-qol-rulebook-diag-row">
          <button id="ds-qol-rulebook-diag" type="button">Rulebook diagnostics</button>
        </div>

        <div class="ds-qol-row" id="ds-qol-context-keeper-row">
          <button id="ds-qol-context-keeper" type="button">Context keeper</button>
        </div>

        <div class="ds-qol-row" id="ds-qol-story-day-row">
          <button id="ds-qol-story-day" type="button">Storydate</button>
        </div>

        <div class="ds-qol-row" id="ds-qol-rp-state-row">
          <button id="ds-qol-rp-state" type="button">RP State</button>
        </div>

        <div class="ds-qol-row" id="ds-qol-auto-voice-row">
          <button id="ds-qol-auto-voice" type="button">Auto voice: Off</button>
          <button id="ds-qol-voice-controls" type="button" title="Open voice controls without enabling automatic playback">Voice controls</button>
        </div>

        <div class="ds-qol-row" id="ds-qol-auto-asterisk-row">
          <button id="ds-qol-auto-asterisk" type="button">Auto *: Off</button>
        </div>

        <div class="ds-qol-row" id="ds-qol-translation-row">
          <button id="ds-qol-auto-translate" type="button">Auto translate: Off</button>
          <button id="ds-qol-translate-visible" type="button">Translate visible</button>
        </div>

        <div class="ds-qol-row ds-qol-soundscape-row" id="ds-qol-soundscape-row">
          <select id="ds-qol-soundscape-select" aria-label="Soundscape"></select>
          <button id="ds-qol-soundscape-toggle" type="button">Play</button>
        </div>

        <div class="ds-qol-row" id="ds-qol-opened-manual-row" style="display:none"><button id="ds-qol-mark-opened" type="button">Mark as seen permanently</button></div>
        <div class="ds-qol-row" id="ds-qol-chat-row">
          <button id="ds-qol-copy-chat" type="button">Copy chat</button>
          <button id="ds-qol-export-chat" type="button">Export chat</button>
        </div>
      </div>
    `);

    panel.dataset.dsPanelReady = "1";
    document.documentElement.appendChild(panel);
    applyDefaultPanelStateForRoute(panel, true);
    installPanelDragging(panel);

    panel.querySelector(".ds-qol-toggle")?.addEventListener("click", () => {
      const opening = panel.classList.contains("ds-closed");
      setPanelClosed(panel, !opening);

      if (opening) panel.dataset.dsManualPanelOpen = "1";
      else delete panel.dataset.dsManualPanelOpen;

      requestAnimationFrame(() => {
        if (!panelMayMove(panel)) return;
        applyQuickPanelPosition(panel);
        fitPanelToVisibleContent(panel);
      });
    });

    panel.querySelector("#ds-qol-options")?.addEventListener("click", openOptionsPage);
    panel.querySelector("#ds-qol-mark-opened")?.addEventListener("click", async event=>{
      const btn=event.currentTarget;btn.disabled=true;
      try {const ok=await DS.confirmCurrentOpened?.('manual');DS.setQuickStatus?.(ok?'Marked as seen.':'Could not mark this chat.');}catch{DS.setQuickStatus?.('Could not mark this chat.');}finally{btn.disabled=false;DS.updateQuickPanel?.({bypassThrottle:true});}
    });

    panel.querySelector("#ds-qol-fill-listing")?.addEventListener("click", async () => {
      if (DS.state.autoFillRunning) {
        DS.stopListingAutoFill?.();
        DS.updateQuickPanel?.();
        return;
      }
      await DS.manualListingAutoFill?.();
    });

    panel.querySelector("#ds-qol-scan-visible")?.addEventListener("click", async () => {
      await DS.importVisibleOpenedChats?.({ force: true });
      await DS.runAll?.();
      DS.setQuickStatus("Visible page scanned.");
    });

    panel.querySelector("#ds-qol-load-all-chats")?.addEventListener("click", async () => {
      await DS.manualLoadAllChatsAndImport?.();
    });

    panel.querySelector("#ds-qol-full-rescan-chats")?.addEventListener("click", async () => {
      await DS.manualFullRescanChatsAndImport?.();
    });
    panel.querySelector("#ds-qol-load-native-chats")?.addEventListener("click", async () => {
      await DS.manualNativeLoadChats?.();
    });
    panel.querySelector("#ds-qol-chat-message-index")?.addEventListener("click", async () => {
      await DS.openChatIndexMessages?.();
    });

    panel.querySelector("#ds-qol-auto-voice")?.addEventListener("click", () => {
      DS.toggleAutoVoice?.();
      DS.applyAutoVoice?.();
      DS.updateQuickPanel?.();
    });

    panel.querySelector("#ds-qol-voice-controls")?.addEventListener("click", () => DS.openVoiceControls?.());

    panel.querySelector("#ds-qol-auto-asterisk")?.addEventListener("click", async () => {
      await DS.toggleAutoPairAsterisks?.();
      DS.updateQuickPanel?.();
    });

    panel.querySelector("#ds-qol-auto-translate")?.addEventListener("click", async () => {
      const settings = DS.state?.settings || {};
      if (!settings.enableTranslation) return;
      await DS.saveSettingsPatch?.({ translationAutoAi: !settings.translationAutoAi });
      DS.applyTranslationTools?.();
      DS.updateQuickPanel?.();
    });

    panel.querySelector("#ds-qol-translate-visible")?.addEventListener("click", async () => {
      const button = panel.querySelector("#ds-qol-translate-visible");
      if (button) { button.disabled = true; button.textContent = "Translating..."; }
      try { await DS.translateVisibleMessages?.(); }
      finally {
        if (button) { button.disabled = false; button.textContent = "Translate visible"; }
      }
    });

    panel.querySelector("#ds-qol-soundscape-select")?.addEventListener("change", async event => {
      await DS.setActiveSoundscape?.(event.target.value);
      DS.updateQuickPanel?.();
    });

    panel.querySelector("#ds-qol-soundscape-toggle")?.addEventListener("click", async () => {
      const button = panel.querySelector("#ds-qol-soundscape-toggle");
      if (button) button.disabled = true;
      try { await DS.toggleSoundscapePlayback?.(); }
      finally { if (button) button.disabled = false; DS.updateQuickPanel?.(); }
    });

    panel.querySelector("#ds-qol-copy-chat")?.addEventListener("click", async () => {
      await DS.copyCurrentChat?.();
    });

    panel.querySelector("#ds-qol-export-chat")?.addEventListener("click", async () => {
      await DS.exportCurrentChat?.();
    });

    panel.querySelector("#ds-qol-chat-search")?.addEventListener("input", () => {
      DS.applyChatListTools?.();
      DS.scheduleImportedChatMatches?.();
    });

    panel.querySelector("#ds-qol-chat-sort")?.addEventListener("change", async event => {
      await DS.saveSettingsPatch?.({ chatListSortMode: event.target.value });
      DS.applyChatListTools?.();
    });


    panel.querySelector("#ds-qol-chat-message-filter")?.addEventListener("change", async event => {
      await DS.saveSettingsPatch?.({ chatListMessageFilter: event.target.value });
      DS.applyChatListTools?.();
    });

    panel.querySelector("#ds-qol-chat-saved-filter")?.addEventListener("change", async event => {
      await DS.saveSettingsPatch?.({ chatListSavedFilter: event.target.value });
      DS.applyChatListTools?.();
    });

    panel.querySelector("#ds-qol-chat-blocked-filter")?.addEventListener("change", async event => {
      await DS.saveSettingsPatch?.({ chatListBlockedFilter: event.target.value });
      DS.applyChatListTools?.();
    });

    DS.bindChatSearchQuickPanel?.();

    panel.querySelector("#ds-qol-focus-mode")?.addEventListener("click", () => {
      DS.toggleFocusMode?.();
    });

    panel.querySelector("#ds-qol-character-profile")?.addEventListener("click", () => {
      DS.openCharacterQolProfile?.();
    });

    panel.querySelector("#ds-qol-saved-snippets")?.addEventListener("click", () => {
      DS.openSavedSnippets?.();
    });

    panel.querySelector("#ds-qol-custom-pictures")?.addEventListener("click", () => DS.openCustomPicturesMenu?.());
    panel.querySelector("#ds-qol-creator-trigger")?.addEventListener("click", () => DS.openCreatorTriggerPreview?.());
    panel.querySelector("#ds-qol-image-gen")?.addEventListener("click", () => DS.openAutoImageSettings?.());
    panel.querySelector("#ds-qol-rulebook-diag")?.addEventListener("click", () => {
      const el = document.getElementById("ds-rulebook-diagnostics");
      if (!el) return;
      const trigger = el.querySelector("button[aria-expanded],button[aria-controls],button");
      trigger?.click();
    });

    panel.querySelector("#ds-qol-context-keeper")?.addEventListener("click", () => {
      DS.openContextKeeper?.();
    });

    panel.querySelector("#ds-qol-story-day")?.addEventListener("click", () => {
      DS.openStoryDayTracker?.();
    });

    panel.querySelector("#ds-qol-rp-state")?.addEventListener("click", () => {
      DS.openRpStateTracker?.();
    });

    const keepPanelInteractionStable = () => {
      panel.dataset.dsInteractionUntil = String(Date.now() + 1200);
    };

    panel.addEventListener("pointerdown", keepPanelInteractionStable, true);
    panel.addEventListener("focusin", keepPanelInteractionStable, true);
    panel.addEventListener("change", keepPanelInteractionStable, true);
    panel.addEventListener("focusout", () => {
      panel.dataset.dsInteractionUntil = String(Date.now() + 180);
      setTimeout(() => DS.updateQuickPanel?.(), 220);
    }, true);

    DS.updateQuickPanel({ forceLayout: true });
  };

  function moveIfPresent(body, el) {
    if (body && el && el.parentElement === body) body.appendChild(el);
  }

  function setShown(el, shown, display = "") {
    if (!el) return false;
    const next = shown ? display : "none";
    if (el.style.display === next) return false;
    el.style.display = next;
    return true;
  }

  function setText(el, value) {
    if (!el) return false;
    const next = String(value ?? "");
    if (el.textContent === next) return false;
    el.textContent = next;
    return true;
  }

  function setAttr(el, name, value) {
    if (!el) return false;
    const next = String(value ?? "");
    if (el.getAttribute(name) === next) return false;
    el.setAttribute(name, next);
    return true;
  }

  const PANEL_SIGNATURE_SETTINGS = [
    "quickPanelShowStatus", "quickPanelShowLoadedMessageCount", "quickPanelShowFeatureSummary", "quickPanelStatusShowOpened", "quickPanelStatusShowBlocked",
    "quickPanelShowOptions", "quickPanelShowFillNow", "showChatListTools", "quickPanelShowChatSearch", "quickPanelShowChatMessageSearch", "quickPanelShowChatSort",
    "quickPanelShowScanVisible", "quickPanelShowLoadAll", "showChatSearch", "chatSearchShowPanel", "enableFocusMode",
    "enableCharacterQolProfiles", "enableSavedTextSnippets", "enableContextKeeper", "enableStoryDayTracker", "storyDayTrackerShowQuickPanel", "enableRpStateTracker", "rpStateShowQuickPanel", "quickPanelShowAutoVoice", "autoPairAsterisks",
    "quickPanelShowAutoAsterisk", "enableTranslation", "quickPanelShowTranslation", "translationAutoAi", "enableSoundscapes",
    "quickPanelShowSoundscapes", "quickPanelShowContextKeeper", "quickPanelShowFocusMode", "quickPanelShowCharacterProfile", "quickPanelShowSavedSnippets", "quickPanelShowCustomPictures", "quickPanelShowCreatorPreview", "quickPanelShowImageGenerator", "quickPanelShowRulebookDiagnostics", "showChatExportButton", "showChatCopyButton", "quickPanelShowExport", "chatListSortMode", "chatListOpenedFilter",
    "chatListMessageFilter", "chatListSavedFilter", "chatListBlockedFilter", "chatPerformanceMode", "enableSmartFilterPresets",
    "quickPanelShowSmartFilterPins", "quickPanelWidth", "quickPanelUiScale", "qolInterfaceScale", "quickPanelMaxHeightPercent",
    "quickPanelPlacement", "quickPanelCustomXPercent", "quickPanelCustomYPercent", "quickPanelDraggable"
  ];

  function quickPanelStateSignature(panel, settings, onChatListPage, onSingleChatPage) {
    const page = DS.getPageState?.() || {};
    const refill = !onSingleChatPage && !onChatListPage ? (DS.getListingAutoFillStatus?.() || {}) : {};

    // Do not ask disabled panel features for snapshots on every scheduler pass.
    // Some of those helpers inspect native chat UI or normalize larger stores;
    // they used to run even when their Mini Panel rows were hidden.
    const wantsSound = !!(settings?.enableSoundscapes && settings?.quickPanelShowSoundscapes);
    const wantsStory = !!(onSingleChatPage && settings?.enableStoryDayTracker && settings?.storyDayTrackerShowQuickPanel === true);
    const wantsRpState = !!(onSingleChatPage && settings?.enableRpStateTracker && settings?.rpStateShowQuickPanel === true);
    const wantsCharacterProfile = !!(onSingleChatPage && settings?.enableCharacterQolProfiles && settings?.quickPanelShowCharacterProfile === true);
    const wantsAutoVoice = !!(onSingleChatPage && settings?.quickPanelShowAutoVoice === true);

    const sound = wantsSound ? (DS.getSoundscapePanelState?.() || {}) : {};
    const story = wantsStory ? (DS.getStoryDaySnapshot?.() || {}) : {};
    const rpState = wantsRpState ? (DS.getRpStateSnapshot?.() || {}) : {};
    const autoVoiceEnabled = wantsAutoVoice ? !!DS.isAutoVoiceEnabled?.() : false;
    const nativeVoiceAvailable = wantsAutoVoice ? !!DS.isNativeVoiceAvailable?.() : false;

    const settingsPart = PANEL_SIGNATURE_SETTINGS.map(key => `${key}:${String(settings?.[key] ?? "")}`).join("|");
    const visibleChats = onChatListPage && settings.quickPanelShowStatus === true
      ? (document.querySelectorAll("a[href*='/chat/']")?.length || 0)
      : 0;
    const loadedMessages = onSingleChatPage && settings.quickPanelShowLoadedMessageCount
      ? Math.max(0, Number(DS.getLoadedChatMessageCount?.() ?? document.querySelectorAll("[id^='message-']").length) || 0)
      : 0;
    return [
      page.href || location.href,
      panel.classList.contains("ds-closed") ? 1 : 0,
      settingsPart,
      DS.state.openedChats?.size || 0,
      (DS.state.blockedBots?.ids?.length || 0) + (DS.state.blockedBots?.names?.length || 0),
      DS.state.savedPersonas?.length || 0,
      DS.state.manualImportRunning ? 1 : 0,
      onSingleChatPage && settings?.enableFocusMode ? (DS.isFocusModeActive?.() ? 1 : 0) : 0,
      wantsCharacterProfile ? (DS.hasCurrentCharacterQolProfile?.() ? 1 : 0) : 0,
      autoVoiceEnabled ? 1 : 0,
      nativeVoiceAvailable ? 1 : 0,
      onSingleChatPage && settings.quickPanelShowImageGenerator ? (document.querySelector('[data-testid="ChatV2MessageBox"] button[data-testid="ChatV2MessageBox-ImageGenerationButton"][aria-label="generate-image"]') ? 1 : 0) : 0,
      `${sound.playing ? 1 : 0}:${sound.activeId || ""}:${(sound.scenes || []).map(scene => `${scene.id}:${scene.name}`).join(",")}`,
      `${story.code || ""}:${story.pending || 0}:${wantsStory ? DS.getMountedNativeStoryClock?.()?.label || '' : ''}`,
      `${rpState.count || 0}:${rpState.pending || 0}:${(rpState.items || []).map(item => `${item.id || item.key}:${item.updatedAt || 0}:${item.includeInContext === false ? 0 : 1}`).join(",")}`,
      `${refill.running ? 1 : 0}:${refill.stopping ? 1 : 0}:${refill.visible || 0}:${refill.hidden || 0}:${refill.pagesLoaded || 0}:${refill.lastError || ""}`,
      visibleChats,
      loadedMessages
    ].join("~");
  }

  function orderQuickPanelSections(panel, onChatListPage, onSingleChatPage) {
    const body = panel?.querySelector(".ds-qol-body");
    if (!body) return;

    const status = document.getElementById("ds-qol-status");
    const loadedMessageCount = document.getElementById("ds-qol-loaded-message-count");
    const normalRow = document.getElementById("ds-qol-normal-row");
    const chatListTools = document.getElementById("ds-qol-chat-list-tools");
    const smartFilterPinsRow = document.getElementById("ds-qol-smart-filter-pins-row");
    const currentChatSearchTools = document.getElementById("ds-qol-current-chat-search-tools");
    const focusRow = document.getElementById("ds-qol-focus-row");
    const characterProfileRow = document.getElementById("ds-qol-character-profile-row");
    const savedSnippetsRow = document.getElementById("ds-qol-saved-snippets-row");
    const contextKeeperRow = document.getElementById("ds-qol-context-keeper-row");
    const customPicturesRow = document.getElementById("ds-qol-custom-pictures-row");
    const creatorPreviewRow = document.getElementById("ds-qol-creator-trigger-row");
    const imageGeneratorRow = document.getElementById("ds-qol-image-gen-row");
    const rulebookDiagnosticsRow = document.getElementById("ds-qol-rulebook-diag-row");
    const storyDayRow = document.getElementById("ds-qol-story-day-row");
    const oocRow = document.getElementById("ds-qol-ooc-row");
    const personaRow = document.getElementById("ds-qol-persona-row");
    const autoVoiceRow = document.getElementById("ds-qol-auto-voice-row");
    const autoAsteriskRow = document.getElementById("ds-qol-auto-asterisk-row");
    const translationRow = document.getElementById("ds-qol-translation-row");
    const soundscapeRow = document.getElementById("ds-qol-soundscape-row");
    const chatRow = document.getElementById("ds-qol-chat-row");

    const desired = [status];
    if (onSingleChatPage) desired.push(loadedMessageCount);
    desired.push(normalRow);
    if (onSingleChatPage) {
      desired.push(
        currentChatSearchTools,
        focusRow,
        characterProfileRow,
        savedSnippetsRow,
        customPicturesRow,
        creatorPreviewRow,
        imageGeneratorRow,
        rulebookDiagnosticsRow,
        contextKeeperRow,
        storyDayRow,
        oocRow,
        personaRow,
        autoVoiceRow,
        autoAsteriskRow,
        translationRow,
        soundscapeRow,
        chatRow
      );
    } else if (onChatListPage) {
      desired.push(chatListTools);
    } else {
      desired.push(smartFilterPinsRow, soundscapeRow, chatRow);
    }

    const wanted = desired.filter(el => el && el.parentElement === body);
    const wantedSet = new Set(wanted);
    const current = [...body.children].filter(el => wantedSet.has(el));
    const alreadyOrdered = current.length === wanted.length && current.every((el, index) => el === wanted[index]);
    if (alreadyOrdered) return;

    const fragment = document.createDocumentFragment();
    wanted.forEach(el => fragment.appendChild(el));
    body.appendChild(fragment);
  }

  function quickPanelLayoutSignature(panel, onChatListPage, onSingleChatPage) {
    const settings = DS.state?.settings || {};
    const body = panel?.querySelector(".ds-qol-body");
    const visibleState = body
      ? [...body.children].map(el => `${el.id || el.className}:${el.style.display}:${el.hidden ? 1 : 0}`).join("|")
      : "";
    return [
      location.pathname,
      onChatListPage ? 1 : 0,
      onSingleChatPage ? 1 : 0,
      configuredPlacement(),
      panelNumber("quickPanelWidth", 280, 200, 440),
      getPanelScale(),
      panelNumber("quickPanelMaxHeightPercent", 80, 25, 95),
      Number(settings.quickPanelCustomXPercent ?? 70),
      Number(settings.quickPanelCustomYPercent ?? 12),
      settings.quickPanelDraggable ? 1 : 0,
      panel.classList.contains("ds-closed") ? 1 : 0,
      visibleState
    ].join("~");
  }

  function enabledFeatureCountForCurrentPage(settings) {
    const common = [
      "saiToolkitCompatibility",
      "hidePremium",
      "hideFloatingPremiumPopups",
      "hideAdvertBanners",
      "hideNotifications",
      "hideTabNotificationBadge"
    ];
    const chat = [
      "showChatTopBarTools",
      "chatTopBarAddLaterButton",
      "showPerCharacterChatHistory",
      "showQuickNewChatButton",
      "enableBulkMemoryManager",
      "autoPairAsterisks",
      "showFormattingToolbar",
      "showChatSearch",
      "enableFocusMode",
      "enableCharacterQolProfiles",
      "enableSavedTextSnippets",
      "enableContextKeeper",
      "enableStoryDayTracker",
      "enableRpFormatRepair",
      "stackChatMessages",
      "enableChatBubbleCustomization",
      "androidTopBarMenu",
      "allowTypingWhileAiResponding",
      "keepChatPositionWhileTyping",
      "showScrollToTopButton",
      "showScrollToBottomButton",
      "protectDraftDuringMessageRemoval",
      "failedMessageHelper",
      "chatPerformanceMode",
      "showChatExportButton",
      "showOocTools",
      "showPersonaQuickSwitch",
      "enableTranslation",
      "enableSoundscapes"
    ];
    const chatList = [
      "showChatListTools",
      "showSavedChatQuickActions",
      "showRandomChatButton",
      "trackOpenedChats",
      "importOpenedFromChatsPage",
      "hideOpenedChats"
    ];
    const listing = [
      "blockCards",
      "showCreatorFavoriteButtons",
      "trackFavoriteBots",
      "showLaterBotButtons",
      "hideHomeForYouCards",
      "expandLongCardDescriptions",
      "hideGroupChats",
      "showLorebookFilters",
      "enableSmartFilterPresets",
      "enableCreationAudit",
      "enableBotOrganizer",
      "enableRecommendationHelpers",
      "enableLanguageFilter",
      "autoFillListings",
      "hideOpenedChats"
    ];

    const keys = [
      ...common,
      ...(DS.isSingleChatPage?.() ? chat : (DS.isChatListPage?.() ? chatList : listing))
    ];
    let count = new Set(keys).size
      ? [...new Set(keys)].filter(key => settings?.[key] === true).length
      : 0;

    if (DS.isSingleChatPage?.()) {
      if(settings?.showChatCopyButton===true&&settings?.showChatExportButton!==true)count++;
      const metadataEnabled = !!(
        settings?.showGenerationMetadata ||
        settings?.showMessageTimestamps ||
        settings?.showGenerationModel ||
        settings?.showGenerationElapsed ||
        settings?.showGenerationSettings
      );
      const quickActionsEnabled = !!(
        settings?.messageQuickActionCopy ||
        settings?.messageQuickActionEdit ||
        settings?.messageQuickActionDelete ||
        settings?.messageQuickActionRemoveImage ||
        settings?.messageQuickActionResend ||
        settings?.messageQuickActionReport
      );
      if (metadataEnabled) count++;
      if (quickActionsEnabled) count++;
    }

    return count;
  }


  function renderQuickPanelSmartFilterPins(panel, settings, onChatListPage, onSingleChatPage) {
    const row = panel?.querySelector?.("#ds-qol-smart-filter-pins-row");
    const host = panel?.querySelector?.("#ds-qol-smart-filter-pins");
    if (!row || !host) return;

    const show = !!(
      !onSingleChatPage &&
      !onChatListPage &&
      settings.enableSmartFilterPresets &&
      settings.quickPanelShowSmartFilterPins
    );
    const pinned = show ? (DS.getPinnedSmartFilterPresets?.() || []) : [];
    const signature = pinned.map(item => `${item.id}:${item.name}`).join("|");

    if (host.dataset.dsPinsSignature !== signature) {
      host.dataset.dsPinsSignature = signature;
      host.replaceChildren();
      for (const preset of pinned) {
        const button = document.createElement("button");
        button.type = "button";
        button.textContent = preset.name;
        button.title = `Apply Smart Filter preset: ${preset.name}`;
        button.addEventListener("click", async () => {
          button.disabled = true;
          try {
            const applied = await DS.applySmartFilterPresetById?.(preset.id);
            if (applied) DS.setQuickStatus?.(`Applied filter preset: ${preset.name}.`);
          } finally {
            button.disabled = false;
          }
        });
        host.appendChild(button);
      }
    }

    setShown(row, show && pinned.length > 0, "block");
  }

  function shortcutAvailable(feature, enabled = true, launcher = true) {
    return !!(enabled && launcher && DS.featureBuildProfile?.isInstalled?.(feature) !== false);
  }

  DS.updateQuickPanel = function updateQuickPanel({ forceLayout = false, bypassThrottle = false } = {}) {
    // Pending/throttled updates must never resurrect or keep a panel whose
    // master setting or per-tab switch has since been turned off.
    if (!DS.state?.settings?.enabled || !DS.state?.settings?.showQuickPanel || !DS.isQuickPanelEnabledForTab?.()) {
      removeAllQuickPanels();
      return false;
    }
    if (deferHiddenPanel()) return false;
    const panel = getSingleQuickPanel();
    if (!panel) {
      // React can remove the panel with a larger native subtree on navigation.
      // Repair it at most once per second, never while the per-tab switch is
      // disabled. createQuickPanel performs the normal initial render itself.
      const now = Date.now();
      if (now - Number(DS.state.quickPanelMissingRecoverAt || 0) >= 1200) {
        DS.state.quickPanelMissingRecoverAt = now;
        DS.createQuickPanel?.();
      }
      return false;
    }
    if (panelInteractionActive(panel)) return false;

    // Never make the Mini Panel compete with SpicyChat while a chat is mounting
    // history or painting a fresh reply. One trailing refresh is enough once the
    // native render quiet window ends.
    if (!forceLayout && DS.isSingleChatPage?.()) {
      const now = Date.now();
      const quietUntil = Math.max(
        Number(DS.state?.chatStartupQuietUntil || 0),
        Number(DS.state?.chatReplyRenderQuietUntil || 0),
        Number(DS.state?.chatEnhancerQuietUntil || 0)
      );
      if (quietUntil > now) {
        const counters = DS.state.runtimePerformance || (DS.state.runtimePerformance = {});
        counters.quickPanelRenderQuietDeferrals = Number(counters.quickPanelRenderQuietDeferrals || 0) + 1;
        clearTimeout(DS.state.quickPanelRenderQuietTimer);
        DS.state.quickPanelRenderQuietTimer = setTimeout(() => {
          DS.state.quickPanelRenderQuietTimer = 0;
          DS.updateQuickPanel?.({ bypassThrottle: true });
        }, Math.min(2200, Math.max(50, quietUntil - now + 30)));
        return false;
      }
    }

    // Busy chat pages can ask the panel to refresh several times during one React
    // burst. Keep forced layout work immediate, but fold ordinary refreshes into a
    // short trailing update instead of rebuilding the same controls repeatedly.
    if (!forceLayout && !bypassThrottle) {
      const now = performance.now();
      const last = Number(DS.state.quickPanelLastUpdateAt || 0);
      const minGap = 90;
      const elapsed = now - last;
      if (last && elapsed < minGap) {
        const counters = DS.state.runtimePerformance || (DS.state.runtimePerformance = {});
        counters.quickPanelUpdateCoalesced = Number(counters.quickPanelUpdateCoalesced || 0) + 1;
        if (!DS.state.quickPanelTrailingUpdateTimer) {
          DS.state.quickPanelTrailingUpdateTimer = setTimeout(() => {
            DS.state.quickPanelTrailingUpdateTimer = 0;
            DS.updateQuickPanel?.({ bypassThrottle: true });
          }, Math.max(16, minGap - elapsed));
        }
        return false;
      }
      DS.state.quickPanelLastUpdateAt = now;
    } else {
      DS.state.quickPanelLastUpdateAt = performance.now();
    }

    applyDefaultPanelStateForRoute(panel);
    panel.querySelector(".ds-qol-head")?.removeAttribute("title");

    const {
      settings,
      openedChats,
      blockedBots,
      savedPersonas,
      manualImportRunning
    } = DS.state;

    const page = DS.getPageState?.() || {};
    const onChatListPage = !!page.isChatListPage;
    const onSingleChatPage = !!page.isSingleChatPage;
    const stateSignature = quickPanelStateSignature(panel, settings, onChatListPage, onSingleChatPage);
    if (!forceLayout && panel.dataset.dsStateSignature === stateSignature) {
      const counters = DS.state.runtimePerformance || (DS.state.runtimePerformance = {});
      counters.quickPanelStateSkips = Number(counters.quickPanelStateSkips || 0) + 1;
      return false;
    }
    panel.dataset.dsStateSignature = stateSignature;

    if (onSingleChatPage) {
      DS.ensureOocPanel?.();
      DS.ensurePersonaQuickSwitchPanel?.();
    }

    orderQuickPanelSections(panel, onChatListPage, onSingleChatPage);
    renderQuickPanelSmartFilterPins(panel, settings, onChatListPage, onSingleChatPage);

    const status = document.getElementById("ds-qol-status");
    setShown(status, settings.quickPanelShowStatus === true || !!settings.quickPanelShowFeatureSummary);

    const loadedMessageCount = document.getElementById("ds-qol-loaded-message-count");
    const showLoadedMessageCount = !!(onSingleChatPage && settings.quickPanelShowLoadedMessageCount);
    if (showLoadedMessageCount && loadedMessageCount) {
      const count = Math.max(0, Number(DS.getLoadedChatMessageCount?.() ?? document.querySelectorAll("[id^='message-']").length) || 0);
      setText(loadedMessageCount, `Messages shown: ${count.toLocaleString()}`);
    }
    setShown(loadedMessageCount, showLoadedMessageCount);

    const optionsButton = document.getElementById("ds-qol-options");
    const fillButton = document.getElementById("ds-qol-fill-listing");
    const showOptions = settings.quickPanelShowOptions !== false;
    const showFill = !!(
      settings.quickPanelShowFillNow === true &&
      settings.autoFillListings === true &&
      shortcutAvailable("list-fill", true, typeof DS.getListingAutoFillStatus === "function") &&
      !onSingleChatPage &&
      !onChatListPage
    );

    setShown(optionsButton, showOptions);
    setShown(fillButton, showFill);
    // A hidden Fill now button still exists on chat pages. Never calculate
    // listing statistics unless the listing action is actually available:
    // getListingAutoFillStatus used to collect every /chat/ link twice even
    // during a pure storage-change Mini Panel refresh.
    if (fillButton && showFill) {
      const refill = DS.getListingAutoFillStatus?.() || {};
      if (refill.running) {
        setText(fillButton, refill.stopping ? "Stopping..." : "Stop refill");
        fillButton.title = "Finish the current helper page, then stop listing refill";
      } else {
        setText(fillButton, "Fill now");
        fillButton.title = `Fill this listing toward ${Number(refill.target || settings.autoFillTargetCards || 50)} visible cards`;
      }
    }
    setShown(document.getElementById("ds-qol-normal-row"), showOptions || showFill, "flex");

    // Available independently of normal chat-list tools, but always opt-in.
    const showChatTools = !!(onChatListPage && settings.showChatListTools && shortcutAvailable("chat-list"));
    const showSearch = showChatTools && settings.quickPanelShowChatSearch === true;
    const showSort = showChatTools && settings.quickPanelShowChatSort === true;
    const showScan = showChatTools && settings.quickPanelShowScanVisible === true;
    const showLoadAll = showChatTools && settings.quickPanelShowLoadAll === true;
    const showMessages = showChatTools && settings.enableChatIndex === true
      && settings.quickPanelShowChatMessageSearch === true
      && shortcutAvailable("chat-index", true, typeof DS.openChatIndexMessages === "function");

    setShown(document.getElementById("ds-qol-chat-search-wrap"), showSearch);
    setShown(document.getElementById("ds-qol-chat-sort-wrap"), showSort);
    setShown(document.getElementById("ds-qol-scan-visible"), showScan);
    setShown(document.getElementById("ds-qol-load-all-chats"), showLoadAll);
    setShown(document.getElementById("ds-qol-full-rescan-chats"), showLoadAll && !!DS.state.chatImportBaselineReady && !DS.state.loadAllChats?.running);
    setShown(document.getElementById("ds-qol-load-native-chats"), showLoadAll && typeof DS.manualNativeLoadChats === "function");
    setShown(document.getElementById("ds-qol-native-load-pages"), showLoadAll && typeof DS.manualNativeLoadChats === "function");
    setShown(document.getElementById("ds-qol-chat-message-index"), showMessages);
    setShown(document.getElementById("ds-qol-chat-list-buttons"), showScan || showLoadAll || showMessages, "flex");
    if (!showSearch) {
      const imported = document.getElementById("ds-qol-imported-chat-results");
      if (imported) { imported.hidden = true; imported.replaceChildren(); }
    } else DS.scheduleImportedChatMatches?.();
    setShown(
      document.getElementById("ds-qol-chat-list-tools"),
      showChatTools && (showSearch || showSort || showScan || showLoadAll || showMessages),
      "block"
    );

    const showCurrentChatSearch = !!(
      onSingleChatPage &&
      settings.showChatSearch && shortcutAvailable("chat-search") &&
      settings.chatSearchShowPanel === true
    );
    setShown(
      document.getElementById("ds-qol-current-chat-search-tools"),
      showCurrentChatSearch,
      "block"
    );
    if (showCurrentChatSearch) {
      DS.bindChatSearchQuickPanel?.();
    }

    const showFocusMode = !!(onSingleChatPage && shortcutAvailable("focus-mode", settings.enableFocusMode && settings.quickPanelShowFocusMode === true, typeof DS.toggleFocusMode === "function"));
    setShown(document.getElementById("ds-qol-focus-row"), showFocusMode, "flex");
    const focusButton = document.getElementById("ds-qol-focus-mode");
    if (focusButton) {
      setText(focusButton, DS.isFocusModeActive?.() ? "Exit focus" : "Focus mode");
    }

    const showCharacterProfile = !!(onSingleChatPage && shortcutAvailable("character-qol-profiles", settings.enableCharacterQolProfiles && settings.quickPanelShowCharacterProfile === true, typeof DS.openCharacterQolProfile === "function"));
    const characterProfileButton = document.getElementById("ds-qol-character-profile");
    if (characterProfileButton) {
      const custom = !!DS.hasCurrentCharacterQolProfile?.();
      setText(characterProfileButton, custom ? "Character profile: Custom" : "Character profile: Global");
      characterProfileButton.title = custom
        ? "Edit this character's QoL overrides"
        : "Create QoL overrides for this character";
    }
    setShown(characterProfileButton, showCharacterProfile);
    setShown(document.getElementById("ds-qol-character-profile-row"), showCharacterProfile, "flex");

    const showSavedSnippets = !!(onSingleChatPage && shortcutAvailable("saved-snippets", settings.enableSavedTextSnippets && settings.quickPanelShowSavedSnippets === true, typeof DS.openSavedSnippets === "function"));
    setShown(document.getElementById("ds-qol-saved-snippets-row"), showSavedSnippets, "flex");

    const showCustomPictures = onSingleChatPage && settings.quickPanelShowCustomPictures === true &&
      (!!DS.hasCustomPictures?.() && typeof DS.openCustomPicturesMenu === "function");
    setShown(document.getElementById("ds-qol-custom-pictures-row"), showCustomPictures, "flex");
    const showCreatorPreview = onSingleChatPage && settings.quickPanelShowCreatorPreview === true &&
      shortcutAvailable("lorebook-consistency", !!settings.enableCreatorTriggerPreview, typeof DS.openCreatorTriggerPreview === "function");
    setShown(document.getElementById("ds-qol-creator-trigger-row"), showCreatorPreview, "flex");
    const showImageGen = onSingleChatPage && settings.quickPanelShowImageGenerator === true &&
      shortcutAvailable("auto-images", true, typeof DS.openAutoImageSettings === "function") &&
      !!document.querySelector('[data-testid="ChatV2MessageBox"] button[data-testid="ChatV2MessageBox-ImageGenerationButton"][aria-label="generate-image"]');
    setShown(document.getElementById("ds-qol-image-gen-row"), showImageGen, "flex");
    const showRulebook = onSingleChatPage && settings.quickPanelShowRulebookDiagnostics === true &&
      shortcutAvailable("chat-rulebook-metadata", !!settings.enableRulebookDiagnostics, typeof DS.applyRulebookDiagnostics === "function") &&
      !!document.getElementById("ds-rulebook-diagnostics");
    setShown(document.getElementById("ds-qol-rulebook-diag-row"), showRulebook, "flex");

    const showContextKeeper = !!(onSingleChatPage && settings.enableContextKeeper &&
      shortcutAvailable("context-keeper", settings.quickPanelShowContextKeeper === true, typeof DS.openContextKeeper === "function"));
    setShown(document.getElementById("ds-qol-context-keeper-row"), showContextKeeper, "flex");

    const showStoryDay = !!(onSingleChatPage && shortcutAvailable("story-day-tracker", settings.enableStoryDayTracker && settings.storyDayTrackerShowQuickPanel === true, typeof DS.openStoryDayTracker === "function"));
    const storyDayButton = document.getElementById("ds-qol-story-day");
    if (storyDayButton) {
      const snap = DS.getStoryDaySnapshot?.();
      const nativeClock = DS.getMountedNativeStoryClock?.();
      setText(storyDayButton, nativeClock ? `Native: ${nativeClock.label}` : snap ? `Storydate ${snap.code}` : "Storydate");
      storyDayButton.title = nativeClock ? "Mounted native Story Clock. Click to open the independent local tracker." : snap ? `Day ${snap.day}${snap.phase && snap.phase !== "unknown" ? ` · ${snap.phase}` : ""}${snap.pending ? ` · ${snap.pending} suggestion${snap.pending === 1 ? "" : "s"}` : ""}` : "Open Internal Day Tracker";
    }
    setShown(document.getElementById("ds-qol-story-day-row"), showStoryDay, "flex");

    const showRpState = !!(onSingleChatPage && shortcutAvailable("rp-state-tracker", settings.enableRpStateTracker && settings.rpStateShowQuickPanel === true, typeof DS.openRpStateTracker === "function"));
    const rpStateButton = document.getElementById("ds-qol-rp-state");
    if (rpStateButton) {
      const snap = DS.getRpStateSnapshot?.();
      const count = Number(snap?.count || 0);
      const pending = Number(snap?.pending || 0);
      setText(rpStateButton, count ? `RP State · ${count}` : "RP State");
      rpStateButton.title = pending
        ? `${count} current state item${count === 1 ? "" : "s"} · ${pending} suggestion${pending === 1 ? "" : "s"}`
        : `${count} current state item${count === 1 ? "" : "s"}`;
    }
    setShown(document.getElementById("ds-qol-rp-state-row"), showRpState, "flex");

    const autoVoiceEnabled = !!DS.isAutoVoiceEnabled?.();
    const nativeVoiceAvailable = !!DS.isNativeVoiceAvailable?.();
    const showAutoVoice = !!(
      onSingleChatPage &&
      settings.quickPanelShowAutoVoice === true &&
      (nativeVoiceAvailable || autoVoiceEnabled) && shortcutAvailable("auto-voice", true, typeof DS.toggleAutoVoice === "function")
    );
    const autoVoiceButton = document.getElementById("ds-qol-auto-voice");
    if (autoVoiceButton) {
      setText(autoVoiceButton, autoVoiceEnabled
        ? (nativeVoiceAvailable ? "Auto voice: On" : "Auto voice: On (waiting)")
        : "Auto voice: Off");
      setAttr(autoVoiceButton, "aria-pressed", autoVoiceEnabled ? "true" : "false");
      autoVoiceButton.title = nativeVoiceAvailable
        ? "Automatically use SpicyChat's Listen button for each new AI reply"
        : "Waiting for SpicyChat's Listen button to become available";
    }
    setShown(autoVoiceButton, showAutoVoice);
    setShown(document.getElementById("ds-qol-voice-controls"), showAutoVoice && typeof DS.openVoiceControls === "function");
    setShown(document.getElementById("ds-qol-auto-voice-row"), showAutoVoice, "flex");

    const autoAsteriskEnabled = !!settings.autoPairAsterisks;
    const showAutoAsterisk = !!(
      onSingleChatPage &&
      settings.quickPanelShowAutoAsterisk === true && shortcutAvailable("composer-control", true, typeof DS.toggleAutoPairAsterisks === "function")
    );
    const autoAsteriskButton = document.getElementById("ds-qol-auto-asterisk");
    if (autoAsteriskButton) {
      setText(autoAsteriskButton, autoAsteriskEnabled ? "Auto *: On" : "Auto *: Off");
      setAttr(autoAsteriskButton, "aria-pressed", autoAsteriskEnabled ? "true" : "false");
      autoAsteriskButton.title = "Automatically insert the matching closing asterisk while typing";
    }
    setShown(autoAsteriskButton, showAutoAsterisk);
    setShown(document.getElementById("ds-qol-auto-asterisk-row"), showAutoAsterisk, "flex");

    const showTranslation = !!(
      onSingleChatPage &&
      settings.enableTranslation &&
      settings.quickPanelShowTranslation && shortcutAvailable("translation", true, typeof DS.applyTranslation === "function" || typeof DS.translateVisible === "function")
    );
    const autoTranslateButton = document.getElementById("ds-qol-auto-translate");
    if (autoTranslateButton) {
      setText(autoTranslateButton, settings.translationAutoAi ? "Auto translate: On" : "Auto translate: Off");
      setAttr(autoTranslateButton, "aria-pressed", settings.translationAutoAi ? "true" : "false");
      autoTranslateButton.title = "Automatically translate AI replies that do not look like a language you already understand";
    }
    setShown(autoTranslateButton, showTranslation);
    setShown(document.getElementById("ds-qol-translate-visible"), showTranslation);
    setShown(document.getElementById("ds-qol-translation-row"), showTranslation, "flex");

    const soundscapeState = DS.getSoundscapePanelState?.() || { scenes: [], playing: false, activeId: "", allowedHere: false };
    const showSoundscapes = !!(
      settings.enableSoundscapes &&
      settings.quickPanelShowSoundscapes && shortcutAvailable("soundscapes", true, typeof DS.getSoundscapePanelState === "function") &&
      soundscapeState.allowedHere &&
      soundscapeState.scenes?.length
    );
    const soundscapeSelect = document.getElementById("ds-qol-soundscape-select");
    const soundscapeSignature = (soundscapeState.scenes || []).map(scene => `${scene.id}:${scene.name}`).join("|");
    if (soundscapeSelect && soundscapeSelect.dataset.dsSoundscapeSignature !== soundscapeSignature) {
      soundscapeSelect.dataset.dsSoundscapeSignature = soundscapeSignature;
      soundscapeSelect.replaceChildren();
      for (const scene of soundscapeState.scenes || []) {
        const option = document.createElement("option");
        option.value = scene.id;
        option.textContent = scene.name;
        soundscapeSelect.appendChild(option);
      }
    }
    if (soundscapeSelect && soundscapeState.activeId && soundscapeSelect.value !== soundscapeState.activeId) soundscapeSelect.value = soundscapeState.activeId;
    const soundscapeToggle = document.getElementById("ds-qol-soundscape-toggle");
    if (soundscapeToggle) {
      setText(soundscapeToggle, soundscapeState.playing ? "Pause" : "Play");
      setAttr(soundscapeToggle, "aria-pressed", soundscapeState.playing ? "true" : "false");
    }
    setShown(document.getElementById("ds-qol-soundscape-row"), showSoundscapes, "flex");

    // Mini Panel export is its own option. The floating/top-bar export
    // button is controlled separately by showChatExportButton.
    const showExport = !!(
      onSingleChatPage &&
      settings.quickPanelShowExport === true && shortcutAvailable("chat-export") &&
      typeof DS.exportCurrentChat === "function"
    );
    setShown(document.getElementById("ds-qol-copy-chat"), showExport);
    setShown(document.getElementById("ds-qol-export-chat"), showExport);
    setShown(document.getElementById("ds-qol-chat-row"), showExport, "flex");
    setShown(document.getElementById("ds-qol-opened-manual-row"), !!(onSingleChatPage&&settings.trackOpenedChats&&DS.confirmCurrentOpened&&!DS.state.openedChats.has(page.chatId)), "flex");

    const sort = document.getElementById("ds-qol-chat-sort");
    const storedSortMode = settings.chatListSortMode || "default";

    if (sort && document.activeElement !== sort && sort.value !== storedSortMode) {
      sort.value = storedSortMode;
    }

    const messageFilter = document.getElementById("ds-qol-chat-message-filter");
    const storedMessageFilter = ["all", "0", "1-9", "10-49", "50-99", "100-499", "500+", "unknown"].includes(settings.chatListMessageFilter) ? settings.chatListMessageFilter : "all";
    if (messageFilter && document.activeElement !== messageFilter && messageFilter.value !== storedMessageFilter) messageFilter.value = storedMessageFilter;

    const savedFilter = document.getElementById("ds-qol-chat-saved-filter");
    const storedSavedFilter = ["all", "favorite", "later", "both", "saved", "neither"].includes(settings.chatListSavedFilter) ? settings.chatListSavedFilter : "all";
    if (savedFilter && document.activeElement !== savedFilter && savedFilter.value !== storedSavedFilter) savedFilter.value = storedSavedFilter;

    const blockedFilter = document.getElementById("ds-qol-chat-blocked-filter");
    const storedBlockedFilter = ["all", "blocked", "unblocked"].includes(settings.chatListBlockedFilter) ? settings.chatListBlockedFilter : "all";
    if (blockedFilter && document.activeElement !== blockedFilter && blockedFilter.value !== storedBlockedFilter) blockedFilter.value = storedBlockedFilter;

    if (status && !manualImportRunning) {
      const blockedCount = blockedBots.ids.length + blockedBots.names.length;
      const parts = [];

      if (settings.quickPanelStatusShowOpened === true) {
        parts.push(`${openedChats.size} opened stored`);
      }

      if (settings.quickPanelStatusShowBlocked === true) {
        parts.push(`${blockedCount} blocked`);
      }

      if (settings.quickPanelShowFeatureSummary) {
        const featureCount = enabledFeatureCountForCurrentPage(settings);
        parts.push(`${featureCount} QoL feature${featureCount === 1 ? "" : "s"} enabled here`);
        if (DS.detectSaiToolkit?.({ persist: false })) parts.push("S.AI Toolkit detected");
      }

      if (onSingleChatPage) {
        parts.push(`${savedPersonas.length} personas saved`);
        if (settings.chatPerformanceMode) parts.push("Performance mode on");
      } else if (onChatListPage) {
        const visibleChatLinks = DS.qsa("a[href*='/chat/']").length;
        parts.push(`${visibleChatLinks} chats visible`);
      } else {
        const fillStatus = DS.getListingAutoFillStatus?.();
        if (fillStatus) {
          parts.push(`${fillStatus.visible} visible`);
          parts.push(`${fillStatus.hidden} hidden`);
          if (fillStatus.running || fillStatus.paused) {
            parts.push(`${fillStatus.pagesLoaded}/${fillStatus.maxAttempts} refill pages`);
            if (fillStatus.metadataExtracted) parts.push(`${fillStatus.metadataExtracted} card metadata captured`);
            if (fillStatus.tagsRestored) parts.push(`${fillStatus.tagsRestored} tag sets restored`);
            if (fillStatus.duplicates) parts.push(`${fillStatus.duplicates} duplicates skipped`);
            if (fillStatus.lastError) parts.push(`last refill error: ${fillStatus.lastError}`);
          }
        }
      }

      setText(status, parts.length ? `${parts.join(". ")}.` : "");
    }

    if (!panelInteractionActive(panel)) {
      const layoutSignature = quickPanelLayoutSignature(panel, onChatListPage, onSingleChatPage);
      const unchangedLayout = !forceLayout && panel.dataset.dsLayoutSignature === layoutSignature;
      if (unchangedLayout) {
        const counters = DS.state.runtimePerformance || (DS.state.runtimePerformance = {});
        counters.quickPanelLayoutSkips = Number(counters.quickPanelLayoutSkips || 0) + 1;
        return true;
      }
      panel.dataset.dsLayoutSignature = layoutSignature;

      applyQuickPanelPosition(panel);
      fitPanelToVisibleContent(panel);

      requestAnimationFrame(() => {
        if (!panelMayMove(panel) || DS.deferAdaptivePresentation?.()) return;
        if (applyOverlapAutoCollapse(panel)) {
          panel.dataset.dsLayoutSignature = "";
          applyQuickPanelPosition(panel);
          fitPanelToVisibleContent(panel);
        }
      });
    }
    return true;
  };

  DS.removeQuickPanelIfDisabled = function removeQuickPanelIfDisabled() {
    if (DS.state.settings.enabled && DS.state.settings.showQuickPanel && DS.isQuickPanelEnabledForTab?.()) {
      getSingleQuickPanel();
      return;
    }

    removeAllQuickPanels();
  };

  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message?.type === "DS_GET_QUICK_PANEL_TAB_STATE") {
      const globallyEnabled = !!DS.state?.settings?.enabled && !!DS.state?.settings?.showQuickPanel;
      const tabEnabled = !!DS.isQuickPanelEnabledForTab?.();

      sendResponse({
        ok: true,
        globallyEnabled,
        tabEnabled,
        enabled: globallyEnabled && tabEnabled,
        defaultEnabled: defaultTabPanelEnabled()
      });
      return false;
    }

    if (message?.type === "DS_SET_QUICK_PANEL_TAB_STATE") {
      const saved = DS.setQuickPanelEnabledForTab?.(!!message.enabled) === true;
      sendResponse({
        ok: saved,
        enabled: !!DS.state?.settings?.enabled && !!DS.state?.settings?.showQuickPanel && !!DS.isQuickPanelEnabledForTab?.()
      });
      return false;
    }

    return false;
  });
})();

}
