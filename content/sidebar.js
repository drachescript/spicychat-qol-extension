if (!window.__DSQ_TAB_GATE__?.paused) {
(() => {
  "use strict";

  const DS = window.DragonScriptQoL;

  let sidebarObserver = null;
  let observedSidebarNav = null;
  let sidebarDirty = true;
  let lastSidebarSettingsSignature = "";
  let personasOriginalSlot = null;

  // SpicyChat 4.13.4 toggles the retained submenu state while expanding the
  // 54px native sidebar. Redirect the mini menu click to the ordinary native
  // sidebar toggle, which retains both submenu states. Open only the requested
  // submenu if the full-layout render confirms it is closed.
  const miniMenuSpecs = new Map([
    ["Navigation-CreateMenuButton", { fullId: "navigation-button-create", items: '[data-testid="Navigation-CreateChatbotLink"],[data-testid="nav-create-lorebook"],[data-testid="nav-create-rulebook"],[data-testid="nav-create-group"],[data-testid="Navigation-CreateVoiceLink"]' }],
    ["Navigation-MyCreationsMenuButton", { fullId: "navigation-button-creations", items: '[data-testid="Navigation-MyChatbotsLink"],[data-testid="Navigation-MyLorebooksLink"],[data-testid="nav-my-rulebooks"],[data-testid="Navigation-MyGroupChatsLink"],[data-testid="Navigation-MyVoicesLink"]' }]
  ]);
  const nativeNavSelector = 'nav[data-testid="Navigation"]';
  const miniMenuSelector = [...miniMenuSpecs.keys()].map(id => `button[data-testid="${id}"]`).join(",");
  let pendingMiniMenu = null;
  function miniMenuAllowed() {
    const s = DS.state?.settings;
    return s?.enabled === true && !s.redesignedSidebarEnabled &&
      !window.__DSQ_TAB_GATE__?.paused && !DS.isQolPausedForTab?.() &&
      !DS.isQolWorkerTab?.() && DS.canStartForegroundWork?.() !== false &&
      document.visibilityState === "visible";
  }
  function nativeMenuVisible(button) {
    return !!(button?.isConnected && !button.disabled && button.getAttribute("aria-disabled") !== "true" &&
      button.getClientRects().length && getComputedStyle(button).visibility === "visible" &&
      !button.closest('[hidden],[inert],[aria-hidden="true"],.ds-hidden,[data-ds-hidden="1"],[data-dsq-nav-replaced]'));
  }
  function nativeSidebarWidth(nav, width) {
    // Require the captured desktop layout, not a narrow mobile drawer or
    // an in-progress width transition.
    return nav?.style.width === `${width}px` && Math.abs(nav.getBoundingClientRect().width - width) <= 3;
  }
  function nativeFullMenuState(nav, button, spec) {
    // The full-layout markup is the authoritative mode evidence. Do not wait
    // for the visual width animation once React has committed the full menu.
    if (nav?.style.width !== "220px" || button?.id !== spec.fullId || !nativeMenuVisible(button)) return null;
    const up = !!button.querySelector("svg.lucide-chevron-up");
    const down = !!button.querySelector("svg.lucide-chevron-down");
    const row = button.parentElement;
    if (!row || !nav.contains(row) || up === down) return null;
    // In the native full layout, submenu links are siblings of the button.
    // Count mounted links even if the user's Sidebar cleanup hides them.
    const items = row.querySelectorAll(spec.items).length;
    const aria = button.getAttribute("aria-expanded");
    if (up && items > 0 && aria !== "false") return "open";
    if (down && items === 0 && aria !== "true") return "closed";
    return null;
  }
  function cancelMiniMenu() {
    const pending = pendingMiniMenu;
    if (!pending) return;
    pendingMiniMenu = null;
    clearTimeout(pending.timer);
    pending.observer?.disconnect();
    pending.abort.abort();
  }
  function observeMiniMenu(pending) {
    if (pendingMiniMenu !== pending) return;
    if (!miniMenuAllowed() || location.href !== pending.href ||
        Number(DS.state?.routeWorkEpoch || 0) !== pending.epoch ||
        DS.foregroundWorkCurrent?.(pending.ownership) === false ||
        performance.now() - pending.started > 1000) {
      cancelMiniMenu();
      return;
    }
    // Re-resolve after the native hamburger action replaces mini controls.
    const navs = document.querySelectorAll(nativeNavSelector);
    const nav = navs.length === 1 ? navs[0] : null;
    const buttons = nav?.querySelectorAll(`button[data-testid="${pending.id}"]`);
    const button = buttons?.length === 1 ? buttons[0] : null;
    const state = nativeFullMenuState(nav, button, pending.spec);
    if (!state) return;
    // No delay or second toggle when the retained menu is already open.
    // Disconnect before invoking the only permitted submenu click.
    cancelMiniMenu();
    if (state === "closed") button.click();
  }
  document.addEventListener("click", event => {
    // Our native control clicks are synthetic; never recursively redirect them.
    if (!event.isTrusted) return;
    cancelMiniMenu();
    if (event.defaultPrevented || event.button !== 0 ||
        event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || !miniMenuAllowed()) return;
    const button = event.target?.closest?.(miniMenuSelector);
    const nav = button?.closest(nativeNavSelector);
    if (!nativeSidebarWidth(nav, 54) || !nativeMenuVisible(button) ||
        document.querySelectorAll(nativeNavSelector).length !== 1) return;
    const id = button.getAttribute("data-testid"), spec = miniMenuSpecs.get(id);
    if (!spec || button.id === spec.fullId || button.querySelector("svg.lucide-chevron-up,svg.lucide-chevron-down")) return;
    const toggles = nav.querySelectorAll('button[data-testid="NavigationHeader-MenuToggleButton"]');
    const toggle = toggles.length === 1 ? toggles[0] : null;
    // If the known desktop hamburger is unavailable, leave native behavior alone.
    if (toggle?.id !== "navigation-button-menu-toggle-desktop" || !nativeMenuVisible(toggle) ||
        !nav.parentElement || !event.cancelable) return;
    const pending = { id, spec, href: location.href, epoch: Number(DS.state?.routeWorkEpoch || 0),
      ownership: DS.foregroundWorkToken?.(), started: performance.now(),
      abort: new AbortController(), timer: 0, observer: null };
    pendingMiniMenu = pending;
    const opts = { capture: true, signal: pending.abort.signal };
    for (const type of ["pointerdown", "keydown", "wheel", "touchstart"])
      document.addEventListener(type, cancelMiniMenu, opts);
    document.addEventListener("visibilitychange", cancelMiniMenu, opts);
    for (const type of ["popstate", "hashchange", "pagehide"])
      window.addEventListener(type, cancelMiniMenu, opts);
    window.addEventListener("blur", event => { if (event.target === window) cancelMiniMenu(); }, opts);
    window.navigation?.addEventListener("navigate", cancelMiniMenu, opts);
    // Only observe during this user action, including replacement of the nav.
    // Mutation callbacks run before painting, so no fixed correction delay.
    pending.observer = new MutationObserver(() => observeMiniMenu(pending));
    pending.observer.observe(nav.parentElement, { childList: true, subtree: true, attributes: true,
      attributeFilter: ["style", "class", "aria-expanded", "aria-hidden", "disabled", "hidden"] });
    pending.timer = setTimeout(() => cancelMiniMenu(), 1000);
    // Prevent the unwanted native mini-menu toggle before React receives it.
    event.preventDefault();
    event.stopImmediatePropagation();
    try {
      toggle.click();
      queueMicrotask(() => observeMiniMenu(pending));
    } catch (_) {
      cancelMiniMenu();
    }
  }, true);

  function nativeSidebarRow(anchor, nav) {
    if (!(anchor instanceof Element) || !nav?.contains(anchor)) return null;
    let node = anchor;
    for (let depth = 0; node && node.parentElement && node !== nav && depth < 7; depth++, node = node.parentElement) {
      // The native sidebar uses full-width row containers around each link.
      if (node !== anchor && node.classList?.contains("w-full") &&
          node.querySelectorAll?.("a[href]").length === 1) return node;
    }
    return anchor.closest("[data-tooltip-content]") || anchor;
  }

  function applyPersonasPlacement(settings) {
    const enabled = !!(settings.enabled && settings.restorePersonasSidebarPosition && !settings.redesignedSidebarEnabled);
    if (!enabled) {
      const old = personasOriginalSlot;
      if (old?.row?.isConnected && old?.parent?.isConnected) {
        if (old.next?.parentElement === old.parent) old.parent.insertBefore(old.row, old.next);
        else old.parent.appendChild(old.row);
        old.row.removeAttribute("data-ds-personas-moved");
      }
      personasOriginalSlot = null;
      return;
    }
    const nav = getNav();
    const chats = nav?.querySelector?.("a[href$='/chats'],a[href*='/chats?']");
    const personas = nav?.querySelector?.("a[href$='/personas'],a[href*='/personas?']");
    if (!chats || !personas) return;
    const chatsRow = nativeSidebarRow(chats,nav);
    const personasRow = nativeSidebarRow(personas,nav);
    if (!chatsRow || !personasRow || chatsRow === personasRow || !chatsRow.parentElement || !personasRow.parentElement) return;
    if (chatsRow.nextElementSibling === personasRow && chatsRow.parentElement === personasRow.parentElement) return;
    if (!personasOriginalSlot || personasOriginalSlot.row !== personasRow) {
      personasOriginalSlot = { row:personasRow, parent:personasRow.parentElement, next:personasRow.nextSibling };
    }
    chatsRow.parentElement.insertBefore(personasRow, chatsRow.nextSibling);
    personasRow.setAttribute("data-ds-personas-moved", "1");
  }

  DS.sidebarPersonasMoved = () => !!personasOriginalSlot?.row?.isConnected;


  function sidebarSettingsSignature(settings = {}) {
    const cleanup = Object.keys(settings)
      .filter(key => key.startsWith("hideSidebar"))
      .sort()
      .map(key => `${key}:${settings[key] ? 1 : 0}`)
      .join("|");
    return `redesign:${settings.redesignedSidebarEnabled?1:0}|${cleanup}|later:${settings.showLaterFavoritesTab === true ? 1 : 0}|personas:${settings.restorePersonasSidebarPosition ? 1 : 0}|qol:${settings.showQolSidebarButton ? 1 : 0}|qolpos:${String(settings.qolSidebarButtonPlacement || "after-sai")}|enabled:${settings.enabled ? 1 : 0}`;
  }

  // CSS persists across SpicyChat's React link replacements and avoids a
  // hide/unhide flash when a footer or social item remounts.
  const nativeSidebarLinkSpecs = [
    ["hideSidebarHome", "Navigation-HomeLink"], ["hideSidebarChats", "Navigation-ChatsLink"],
    ["hideSidebarPersonas", "Navigation-PersonasLink"], ["hideSidebarDiscover", "nav-discover"],
    ["hideSidebarDiscoverLorebooks", "nav-lorebooks"], ["hideSidebarDiscoverRulebooks", "nav-rulebooks"],
    ["hideSidebarFavorites", "Navigation-FavoritesLink"], ["hideSidebarRecommendations", "Navigation-RecommendationsLink"],
    ["hideSidebarLeaderboard", "Navigation-LeaderboardLink"], ["hideSidebarBlockedCreators", "Navigation-BlockedCreatorsLink"],
    ["hideSidebarSubscribe", "Navigation-SubscribeLink"], ["hideSidebarHelp", "Navigation-HelpLink"],
    ["hideSidebarCreateChatbot", "Navigation-CreateChatbotLink"], ["hideSidebarCreateLorebook", "nav-create-lorebook"],
    ["hideSidebarCreateRulebook", "nav-create-rulebook"], ["hideSidebarCreateGroup", "nav-create-group"],
    ["hideSidebarCreateVoice", "Navigation-CreateVoiceLink"], ["hideSidebarMyChatbots", "Navigation-MyChatbotsLink"],
    ["hideSidebarMyLorebooks", "Navigation-MyLorebooksLink"], ["hideSidebarMyRulebooks", "nav-my-rulebooks"],
    ["hideSidebarMyGroups", "Navigation-MyGroupChatsLink"], ["hideSidebarMyVoices", "Navigation-MyVoicesLink"]
  ];
  const nativeSidebarLinkKeys = new Map(nativeSidebarLinkSpecs.map(([key,id]) => [id,key]));
  let nativeLinkCssActive = false;
  let persistentFooterCss = '';
  let persistentFooterSignature = null;
  function applyPersistentFooterCss(settings, signature = sidebarSettingsSignature(settings)) {
    const styleId = 'ds-qol-sidebar-links-persistent';
    const enabled = settings.enabled !== false;
    // CSS responds to native layout changes itself. Rebuild only on setting
    // changes or actual stylesheet loss, not on every sidebar pass.
    if (persistentFooterSignature === signature && (!persistentFooterCss || document.getElementById(styleId))) return;
    persistentFooterSignature = signature;
    nativeLinkCssActive = enabled && !settings.redesignedSidebarEnabled && !!CSS.supports?.("selector(:has(*))");
    const selectors = [];
    const add = (wanted, selector) => { if (enabled && wanted) selectors.push(selector); };
    const nav = 'nav[data-testid="Navigation"]';
    const social = `${nav} [data-testid="NavigationSocialLinks"]`;
    const footer = `${nav} [data-testid="NavigationListFooter"]`;
    // Keep the native redesign's own visibility/interaction ownership intact.
    if (!settings.redesignedSidebarEnabled) {
      add(settings.hideSidebarCreateMenu, `${nav} button[data-testid="Navigation-CreateMenuButton"]`);
      add(settings.hideSidebarMyCreationsMenu, `${nav} button[data-testid="Navigation-MyCreationsMenuButton"]`);
      if (nativeLinkCssActive) {
        for (const [key, id] of nativeSidebarLinkSpecs) {
          add(settings[key], `${nav} [data-testid="NavigationScrollArea"] a:has(> button[data-testid="${id}"])`);
        }
      }
    }
    add(settings.hideSidebarSocialLinks || settings.hideSidebarSocialDiscord,
        `${social} a[aria-label="discord"]`);
    add(settings.hideSidebarSocialLinks || settings.hideSidebarSocialX,
        `${social} a[aria-label="x"], ${social} a[aria-label="twitter"], ${social} a[href*="twitter.com"], ${social} a[href*="x.com"]`);
    add(settings.hideSidebarSocialLinks || settings.hideSidebarSocialReddit,
        `${social} a[aria-label="reddit"], ${social} a[href*="reddit.com"]`);
    for (const [key, match] of [
      ['Terms','a[href*="/terms"]'], ['Privacy','a[href*="/privacy"]'],
      ['Refunds','a[href*="/refund"]'], ['Reporting','a[href*="/report"]'],
      ['Guidelines','a[href*="community-guidelines"]'], ['Support','a[href*="docs.spicychat.ai/support"]'],
      ['Affiliates','a[href*="promote.spicychat.ai"]']
    ]) {
      add(settings.hideSidebarFooterLinks || settings[`hideSidebarFooter${key}`], `${footer} ${match}`);
    }
    // The native mini layout keeps its inline width across React renders.
    // Match only that layout, not the full sidebar or other navigation.
    const mini = `${nav}:is([style*="width: 54px"],[style*="width:54px"])`;
    const compactLinks = `${mini} :is(#ds-qol-sidebar-stats > a,#ds-qol-sidebar-later,#ds-qol-sidebar-btn)`;
    const compactCss = enabled ? `
      ${nav} .ds-qol-sidebar-shortcut-icon { display:none; }
      ${mini} :is(#ds-qol-sidebar-stats,[data-ds-qol-later-sidebar],.ds-qol-sidebar-row) { width:100%; min-width:0; max-width:100%; }
      ${compactLinks} { box-sizing:border-box; width:40px!important; max-width:100%; min-width:0; height:40px; padding:0!important; gap:0!important; justify-content:center!important; overflow:hidden; }
      ${compactLinks} :is(.ds-qol-sidebar-shortcut-label,.ds-qol-sidebar-button-text) { display:none!important; }
      ${compactLinks} .ds-qol-sidebar-shortcut-icon { display:block; flex:none; width:20px; height:20px; }
      ${mini} :is(button[data-testid="nav-lorebooks"],button[data-testid="nav-rulebooks"]) { box-sizing:border-box; width:40px!important; max-width:100%; min-width:0; padding:0!important; gap:0!important; justify-content:center!important; }
      ${mini} :is(button[data-testid="nav-lorebooks"],button[data-testid="nav-rulebooks"]) > div.bg-blue-1 { display:none!important; }
    ` : '';
    const css = (selectors.length ? `${selectors.join(',\n')} {display:none!important}` : '') + compactCss;
    if (persistentFooterCss === css && (css === '' || document.getElementById(styleId))) return;
    persistentFooterCss = css;
    let style = document.getElementById(styleId);
    if (!css) { style?.remove(); return; }
    if (!style) { style = document.createElement('style'); style.id = styleId; (document.head || document.documentElement).append(style); }
    if (style.textContent !== css) style.textContent = css;
  }

  DS.syncNativeSidebarVisibility = () => {
    DS.restoreProtectedNavigationShells?.();
    return applyPersistentFooterCss(DS.state?.settings || {enabled:false});
  };

  function ensureSidebarShortcutIcon(link, label, paths) {
    if (!link || link.querySelector(".ds-qol-sidebar-shortcut-icon")) return;
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    for (const [key,value] of Object.entries({ width:"20", height:"20", viewBox:"0 0 24 24", fill:"none", stroke:"currentColor", "stroke-width":"2", "stroke-linecap":"round", "stroke-linejoin":"round", "aria-hidden":"true" })) svg.setAttribute(key,value);
    svg.classList.add("ds-qol-sidebar-shortcut-icon");
    for (const d of paths) {
      const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
      path.setAttribute("d",d); svg.append(path);
    }
    const text = document.createElement("span"); text.className="ds-qol-sidebar-shortcut-label"; text.textContent=label;
    link.title = link.getAttribute("aria-label") || label;
    link.replaceChildren(svg,text);
  }

  // Native-styled shortcut below Favorites; the destination uses the existing
  // QoL Later tab, not another saved list or remote account endpoint.
  // Your Stats is an explicit sidebar preference, independent of cleanup presets.
  let statsSidebarEnabled=false;
  function ensureStatsSidebarLink(settings){
    const nav=getNav(), existing=document.getElementById('ds-qol-sidebar-stats');
    if(!nav||settings.enabled===false||!statsSidebarEnabled){existing?.remove();return;}
    const chats=[...nav.querySelectorAll('a[href]')].find(a=>{try{return /^\/(?:[a-z]{2}\/)?chats\/?$/i.test(new URL(a.href).pathname);}catch{return false;}});
    const anchor=nativeSidebarRow(chats,nav);if(!anchor?.parentElement){existing?.remove();return;}
    let row=existing;if(!row){row=document.createElement('div');row.id='ds-qol-sidebar-stats';row.dataset.dsOwned='1';const link=document.createElement('a');link.href=chrome.runtime.getURL('your-stats.html');link.target='_blank';link.rel='noopener';link.textContent='Your Stats';link.setAttribute('aria-label','Your Stats');link.style.cssText='display:flex;align-items:center;min-height:36px;padding:0 10px 0 45px;color:inherit;text-decoration:none;border-radius:6px;font-size:14px';row.append(link);}
    ensureSidebarShortcutIcon(row.querySelector("a"), "Your Stats", ["M3 3v18h18", "M8 16v-3", "M13 16V8", "M18 16V5"]);
    if(row.parentElement!==anchor.parentElement||anchor.nextElementSibling!==row)anchor.after(row);
  }
  if(DS.state?.qolBackgroundWorker!=='bot-backup')try{chrome.storage.local.get('dsqYourStatsSidebar',r=>{statsSidebarEnabled=r?.dsqYourStatsSidebar===true;sidebarDirty=true;if(DS.state?.settings)DS.applySidebarCleanup?.();});chrome.storage.onChanged.addListener((changes,area)=>{if(area==='local'&&changes.dsqYourStatsSidebar){statsSidebarEnabled=changes.dsqYourStatsSidebar.newValue===true;sidebarDirty=true;if(DS.state?.settings)DS.applySidebarCleanup?.();}});}catch{}

  function ensureLaterSidebarLink(settings) {
    const nav = getNav();
    const existing = nav?.querySelector('#ds-qol-sidebar-later');
    if (!nav || settings.enabled === false || settings.showLaterFavoritesTab !== true || settings.hideSidebarFavorites) {
      existing?.closest('[data-ds-qol-later-sidebar]')?.remove();
      return;
    }
    const favorite = [...nav.querySelectorAll('a[href]')].find(el => {
      try { return new URL(el.href,location.origin).pathname.replace(/\/$/,'') === '/favorite-bots' && !el.id.startsWith('ds-'); }
      catch { return false; }
    });
    if (!favorite) { existing?.closest('[data-ds-qol-later-sidebar]')?.remove(); return; }
    const nativeRow = nativeSidebarRow(favorite, nav);
    if (!nativeRow?.parentElement) return;
    let link = existing;
    let row = link?.closest('[data-ds-qol-later-sidebar]');
    if (!row) {
      row = document.createElement('div');
      row.dataset.dsQolLaterSidebar = '1';
      row.className = 'w-full';
      link = document.createElement('a');
      link.id = 'ds-qol-sidebar-later';
      link.href = '/favorite-bots#later';
      link.setAttribute('aria-label','Saved for Later');
      link.style.cssText = 'display:flex;align-items:center;min-height:36px;padding:0 10px 0 45px;gap:8px;color:inherit;text-decoration:none;border-radius:6px;font-size:14px;line-height:1.3;font-weight:400;';
      link.textContent = 'Later';
      link.addEventListener('click', event => {
        if (/^\/favorite-bots\/?$/i.test(location.pathname) && typeof DS.openLaterFavoritesTab === 'function') {
          event.preventDefault(); DS.openLaterFavoritesTab();
        }
      });
      row.append(link);
    }
    ensureSidebarShortcutIcon(link, "Later", ["M6 4h12v16l-6-4-6 4z"]);
    if (nativeRow.nextElementSibling !== row || nativeRow.parentElement !== row.parentElement) nativeRow.after(row);
    const wantedBackground = /^\/favorite-bots\/?$/i.test(location.pathname) && location.hash === '#later' ? 'rgba(127,127,127,.12)' : '';
    if (link.style.backgroundColor !== wantedBackground) link.style.backgroundColor = wantedBackground;
  }

  function ensureSidebarObserver() {
    const nav = getNav();
    if (!nav) {
      sidebarObserver?.disconnect?.();
      sidebarObserver = null;
      observedSidebarNav = null;
      sidebarDirty = true;
      return;
    }
    if (sidebarObserver && observedSidebarNav === nav) return;

    sidebarObserver?.disconnect?.();
    observedSidebarNav = nav;
    sidebarDirty = true;
    sidebarObserver = new MutationObserver(mutations => {
      for (const mutation of mutations) {
        if (
          mutation.type === "attributes" &&
          ["class", "style", "hidden", "aria-hidden", "data-ds-hidden", "data-ds-reason"].includes(String(mutation.attributeName || "")) &&
          (String(mutation.target?.dataset?.dsReason || "").startsWith("sidebar:") ||
           mutation.target?.classList?.contains?.("ds-hidden"))
        ) {
          continue;
        }
        if (mutation.type === 'attributes' && mutation.target?.closest?.('[data-ds-qol-later-sidebar]')) continue;
        if (mutation.type === 'childList' && [...mutation.addedNodes, ...mutation.removedNodes].length &&
            [...mutation.addedNodes, ...mutation.removedNodes].every(node =>
              node.nodeType === 1 && (node.hasAttribute?.('data-ds-qol-later-sidebar') || node.closest?.('[data-ds-qol-later-sidebar]')))) continue;
        if (DS.mutationIsQolOnly?.(mutation)) continue;
        sidebarDirty = true;
        return;
      }
    });
    sidebarObserver.observe(nav, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["href", "aria-label", "data-tooltip-content", "id", "class", "style", "hidden", "aria-hidden", "data-ds-hidden", "data-ds-reason"]
    });
  }

  let navCache = null, navCacheRoute = "", navCacheRevision = -1;
  function getNav() {
    const route = location.pathname, revision = Number(DS.state?.domRevision || 0);
    if (navCache?.isConnected && navCacheRoute === route && (navCache.matches(nativeNavSelector) || navCacheRevision === revision)) return navCache;
    navCacheRoute = route; navCacheRevision = revision;
    return navCache = document.querySelector(nativeNavSelector) || document.querySelector("nav") || document.querySelector('[role="navigation"]');
  }

  function textOf(el) {
    if (!el) return "";
    const direct = DS.normalize(el.textContent || "");
    if (direct) return direct;

    // Chrome's installed SpicyChat web-app/compact sidebar removes the visible
    // label text and keeps it only on the tooltip wrapper. Read that fallback
    // so the same cleanup settings work in the normal tab and installed app.
    const tooltip =
      el.getAttribute?.("data-tooltip-content") ||
      el.closest?.("[data-tooltip-content]")?.getAttribute?.("data-tooltip-content") ||
      "";
    return DS.normalize(tooltip);
  }

  function ariaOf(el) {
    return DS.normalize(el?.getAttribute?.("aria-label") || "");
  }

  function hrefOf(el) {
    return String(el?.getAttribute?.("href") || el?.href || "");
  }

  function isSignInElement(el) {
    if (!el) return false;

    const text = textOf(el);
    const aria = ariaOf(el);

    return (
      text.includes("sign in") ||
      aria.includes("sign in") ||
      aria === "login"
    );
  }

  function isSignOutElement(el) {
    if (!el) return false;

    const text = textOf(el);
    const aria = ariaOf(el);

    return text.includes("sign out") || aria.includes("sign out");
  }

  function isSaiToolkitElement(el) {
    return !!el && (el.id === "sai-toolkit-sidebar-btn" || !!el.querySelector?.("#sai-toolkit-sidebar-btn") || !!el.closest?.("#sai-toolkit-sidebar-btn"));
  }

  function protectSaiToolkitSidebarButton() {
    const button = document.getElementById("sai-toolkit-sidebar-btn");
    if (!button) return;
    let el = button;
    for (let i = 0; el && i < 4; i++, el = el.parentElement) {
      if (String(el.dataset?.dsReason || "").startsWith("sidebar:")) DS.unhideElement?.(el);
      el.classList?.remove("ds-hidden", "ds-dimmed");
      if (el.dataset) {
        delete el.dataset.dsHidden;
        if (String(el.dataset.dsReason || "").startsWith("sidebar:")) delete el.dataset.dsReason;
      }
      if (el.tagName === "NAV") break;
    }
  }

  function sidebarRowFor(el) {
    if (!el) return null;
    let node = el instanceof Element ? el : null;
    for (let depth = 0; node && depth < 7; depth += 1, node = node.parentElement) {
      if (node.classList?.contains("w-full") && node.parentElement?.classList?.contains("flex-col")) return node;
    }
    return el.closest?.(".w-full") || el.closest?.("a") || el;
  }

  function makeQolSidebarButton() {
    const row = document.createElement("div");
    row.className = "w-full ds-qol-sidebar-row";
    row.dataset.dsOwned = "1";

    const button = document.createElement("button");
    button.id = "ds-qol-sidebar-btn";
    button.type = "button";
    button.className = "ds-qol-sidebar-button w-full flex items-center gap-2 px-2.5 h-10 justify-between rounded-md cursor-pointer bg-transparent text-gray-12 dark:text-gray-12 hover:bg-gray-4 dark:hover:bg-gray-4";
    button.title = "SpicyChat QoL";
    button.setAttribute("aria-label", "SpicyChat QoL settings");

    const inner = document.createElement("div");
    inner.className = "flex items-center gap-2";

    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("width", "20");
    svg.setAttribute("height", "20");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("fill", "none");
    svg.setAttribute("stroke", "currentColor");
    svg.setAttribute("stroke-width", "2");
    svg.setAttribute("stroke-linecap", "round");
    svg.setAttribute("stroke-linejoin", "round");
    svg.setAttribute("aria-hidden", "true");
    svg.classList.add("ds-qol-sidebar-icon", "flex-none");
    for (const [d] of [
      ["M4 21v-7"], ["M4 10V3"], ["M12 21v-9"], ["M12 8V3"],
      ["M20 21v-5"], ["M20 12V3"], ["M1 14h6"], ["M9 8h6"], ["M17 16h6"]
    ]) {
      const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
      path.setAttribute("d", d);
      svg.appendChild(path);
    }

    const label = document.createElement("p");
    label.className = "ds-qol-sidebar-button-text font-sans text-decoration-skip-ink-none text-underline-position-from-font text-label-lg font-regular text-left truncate";
    label.textContent = "SpicyChat QoL";

    inner.append(svg, label);
    button.appendChild(inner);
    button.addEventListener("click", event => {
      event.preventDefault();
      event.stopPropagation();
      DS.openOptionsTarget?.("general", { search: "Sidebar cleanup" });
    }, true);
    row.appendChild(button);
    return row;
  }

  function findTextButtonRow(label) {
    const nav = getNav();
    if (!nav) return null;
    const wanted = DS.normalize(label);
    const button = DS.qsa("button", nav).find(item => textOf(item) === wanted);
    return sidebarRowFor(button);
  }

  function findHrefRow(pathPart) {
    const nav = getNav();
    if (!nav) return null;
    const link = DS.qsa("a", nav).find(item => hrefOf(item).includes(pathPart));
    return sidebarRowFor(link);
  }

  function placeQolSidebarButton(settings) {
    const existing = document.getElementById("ds-qol-sidebar-btn")?.closest?.(".ds-qol-sidebar-row");
    if (!settings.enabled || !settings.showQolSidebarButton) {
      existing?.remove();
      return;
    }

    const nav = getNav();
    if (!nav) return;
    const row = existing || makeQolSidebarButton();
    const placement = String(settings.qolSidebarButtonPlacement || "after-sai");
    let anchorRow = null;
    let before = false;

    if (placement === "after-recommendations") anchorRow = findHrefRow("/recommended-bots");
    else if (placement === "after-favorites") anchorRow = findHrefRow("/favorite-bots");
    else if (placement === "before-help") {
      anchorRow = findTextButtonRow("Help");
      before = true;
    } else {
      anchorRow = sidebarRowFor(document.getElementById("sai-toolkit-sidebar-btn"));
      if (!anchorRow) anchorRow = findTextButtonRow("Help");
    }

    if (!anchorRow?.parentElement) {
      const scroll = nav.querySelector(":scope > div.flex.flex-col.flex-1") || nav.querySelector("div.flex.flex-col.flex-1");
      const lastSection = scroll ? [...scroll.children].filter(el => el instanceof Element).at(-1) : null;
      if (lastSection) {
        lastSection.appendChild(row);
        return;
      }
      return;
    }

    if (before) {
      if (row.parentElement !== anchorRow.parentElement || row.nextElementSibling !== anchorRow) {
        anchorRow.parentElement.insertBefore(row, anchorRow);
      }
    } else if (row.parentElement !== anchorRow.parentElement || anchorRow.nextElementSibling !== row) {
      anchorRow.insertAdjacentElement("afterend", row);
    }
  }

  function hideSidebarElement(el, reason) {
    if (!el || isSignInElement(el) || isSaiToolkitElement(el)) return;
    if (nativeLinkCssActive && el.matches?.('nav[data-testid="Navigation"] [data-testid="NavigationScrollArea"] a')) {
      const id = el.querySelector(':scope > button[data-testid]')?.getAttribute('data-testid');
      if (DS.state.settings[nativeSidebarLinkKeys.get(id)]) return;
    }
    DS.hideElement(el, reason);
  }

  function hideButtonById(id, reason) {
    const button = document.getElementById(id);
    if (!button) return;

    hideSidebarElement(button.closest("a") || button, reason);
  }

  function hideLinksByHrefPart(hrefPart, reason) {
    const nav = getNav();
    if (!nav) return;

    DS.qsa("a", nav).forEach(link => {
      const href = hrefOf(link);
      if (href.includes(hrefPart)) {
        hideSidebarElement(link, reason);
      }
    });
  }

  function hideLinksByExactPath(path, reason) {
    const nav = getNav();
    if (!nav) return;

    DS.qsa("a", nav).forEach(link => {
      try {
        const url = new URL(link.href || hrefOf(link), location.origin);
        if (url.pathname === path) {
          hideSidebarElement(link, reason);
        }
      } catch {}
    });
  }

  function hideButtonByExactText(textToMatch, reason) {
    const nav = getNav();
    if (!nav) return;

    const wanted = DS.normalize(textToMatch);

    DS.qsa("button", nav).forEach(button => {
      if (textOf(button) === wanted) {
        hideSidebarElement(button.closest("a") || button, reason);
      }
    });
  }

  function hideLogo() {
    const nav = getNav();
    if (!nav) return;

    DS.qsa(
      'a[aria-label="home"] img, img[alt*="Spicychat"], img[alt*="SpicyChat"]',
      nav
    ).forEach(img => hideSidebarElement(img, "sidebar:logo"));
  }

  const FOOTER_LINK_MATCHERS = {
    terms(link) {
      return ariaOf(link) === "terms" || footerPath(link) === "/terms";
    },
    privacy(link) {
      return ariaOf(link) === "privacy" || footerPath(link) === "/privacy";
    },
    refunds(link) {
      return ariaOf(link) === "refunds" || footerPath(link) === "/refund";
    },
    reporting(link) {
      return ariaOf(link) === "reporting" || footerPath(link) === "/report";
    },
    guidelines(link) {
      const href = hrefOf(link).toLowerCase();
      return ariaOf(link) === "guidelines" || href.includes("community-guidelines");
    },
    support(link) {
      const href = hrefOf(link).toLowerCase();
      return ariaOf(link) === "support" || href.includes("docs.spicychat.ai/support");
    },
    affiliates(link) {
      const href = hrefOf(link).toLowerCase();
      return ariaOf(link) === "affiliates" || href.includes("promote.spicychat.ai");
    }
  };

  function footerPath(link) {
    try {
      return new URL(link?.href || hrefOf(link), location.origin).pathname.replace(/\/+$/, "") || "/";
    } catch {
      return "";
    }
  }

  function hideFooterLink(kind) {
    const nav = getNav();
    const matcher = FOOTER_LINK_MATCHERS[kind];
    if (!nav || typeof matcher !== "function") return;

    DS.qsa('[data-testid="NavigationListFooter"] a, footer a', nav).forEach(link => {
      if (matcher(link)) hideSidebarElement(link, `sidebar:footer-${kind}`);
    });
  }

  function hideAllFooterLinks() {
    Object.keys(FOOTER_LINK_MATCHERS).forEach(hideFooterLink);
  }

  const SOCIAL_LINK_MATCHERS = {
    discord(link) {
      const aria = ariaOf(link);
      const href = hrefOf(link).toLowerCase();
      return aria === "discord" || href.includes("discord");
    },
    x(link) {
      const aria = ariaOf(link);
      const href = hrefOf(link).toLowerCase();
      return aria === "x" || aria === "twitter" || href.includes("twitter.com") || href.includes("x.com");
    },
    reddit(link) {
      const aria = ariaOf(link);
      const href = hrefOf(link).toLowerCase();
      return aria === "reddit" || href.includes("reddit.com");
    },
  };

  function isSocialLink(link) {
    return Object.values(SOCIAL_LINK_MATCHERS).some(matcher => matcher(link));
  }

  function cleanupEmptySocialWrappers() {
    const nav = getNav();
    if (!nav) return;

    DS.qsa("div", nav).forEach(div => {
      const links = DS.qsa("a", div);
      if (!links.length || links.some(isSignInElement)) return;
      if (!links.every(isSocialLink)) return;

      const anyVisible = links.some(link => !link.classList.contains("ds-hidden"));
      if (anyVisible) {
        if (div.dataset?.dsReason === "sidebar:social-links-wrapper") {
          DS.unhideElement?.(div);
        }
      } else {
        hideSidebarElement(div, "sidebar:social-links-wrapper");
      }
    });
  }

  function hideSocialLink(kind) {
    const nav = getNav();
    const matcher = SOCIAL_LINK_MATCHERS[kind];
    if (!nav || typeof matcher !== "function") return;

    DS.qsa('[data-testid="NavigationSocialLinks"] a, footer a', nav).forEach(link => {
      if (matcher(link)) hideSidebarElement(link, `sidebar:social-${kind}`);
    });

    cleanupEmptySocialWrappers();
  }

  function hideSocialLinks() {
    Object.keys(SOCIAL_LINK_MATCHERS).forEach(hideSocialLink);
  }

  function classifyAppDownloadElement(el) {
    if (!el) return "";

    // Classify the actual clickable control as a whole. SpicyChat currently uses
    // a generic /download href for its Google Play badge, so looking only at the
    // anchor makes that badge look "generic" and lets the wrong toggle hide it.
    const nodes = [el, ...DS.qsa?.("img", el) || []];
    const aria = nodes.map(node => ariaOf(node)).join(" ");
    const href = hrefOf(el).toLowerCase();
    const alt = nodes.map(node => DS.normalize(node.getAttribute?.("alt") || "")).join(" ");
    const src = nodes.map(node => String(node.getAttribute?.("src") || "").toLowerCase()).join(" ");
    const text = textOf(el);

    const googlePlay =
      aria.includes("playstore") ||
      aria.includes("google play") ||
      href.includes("play.google.com") ||
      alt.includes("playstore") ||
      alt.includes("google play") ||
      src.includes("playstore") ||
      src.includes("googleplay") ||
      src.includes("google-play");

    if (googlePlay) return "google-play";

    const appStore =
      aria.includes("app store") ||
      aria.includes("ios") ||
      href.includes("apps.apple.com") ||
      href.includes("itunes.apple.com") ||
      alt.includes("app store") ||
      alt.includes("ios") ||
      src.includes("appstore") ||
      src.includes("app-store");

    if (appStore) return "app-store";

    const generic =
      aria.includes("download") ||
      href.includes("/download") ||
      alt.includes("download") ||
      text.includes("download app") ||
      text.includes("get the app");

    return generic ? "generic" : "";
  }

  function appDownloadTarget(el) {
    return el?.closest?.("a, button") || el;
  }

  function hideAppDownload(kind = "all") {
    const nav = getNav();
    if (!nav) return;

    const controls = new Set(DS.qsa('[data-testid="NavigationListFooter"] a, [data-testid="NavigationListFooter"] button, footer a, footer button', nav));
    DS.qsa('[data-testid="NavigationListFooter"] img, footer img', nav).forEach(img => {
      if (!img.closest("a, button")) controls.add(img);
    });

    controls.forEach(el => {
      const target = appDownloadTarget(el);
      const detected = classifyAppDownloadElement(target);
      if (!detected) return;
      if (kind !== "all" && detected !== kind) return;

      hideSidebarElement(target, `sidebar:app-download-${detected}`);
    });
  }

  function hideWebVersion() {
    const nav = getNav();
    if (!nav) return;

    DS.qsa('[data-testid="NavigationListFooter"] p, [data-testid="NavigationListFooter"] span, footer p, footer span', nav).forEach(el => {
      if (textOf(el).includes("web version")) {
        hideSidebarElement(el, "sidebar:web-version");
      }
    });
  }

  // Capture only a trusted activation of the exact native sign-out control.
  document.addEventListener("click",event=>{
    const s=DS.state?.settings;if(!event.isTrusted||!s?.enabled||s.confirmSidebarSignOut!==true||window.__DSQ_TAB_GATE__?.paused)return;
    const control=event.target?.closest?.("button,a,[role=button]"),nav=getNav();if(!control||!nav?.contains(control)||control.closest("[id^=ds-]"))return;
    if(!/^(?:sign out|log out)$/i.test(textOf(control).trim())&&!/^(?:sign out|log out)$/i.test(ariaOf(control).trim()))return;
    if(!window.confirm("Sign out of SpicyChat?")){event.preventDefault();event.stopImmediatePropagation();}
  },true);

  function hideSignOut() {
    const nav = getNav();
    if (!nav) return;

    DS.qsa('[data-testid="NavigationPinnedFooter"] button, footer button, footer a, button', nav).forEach(el => {
      if (isSignOutElement(el)) {
        hideSidebarElement(el.closest("a") || el, "sidebar:sign-out");
      }
    });
  }

  function hideSidebarNewBadges() {
    const nav = getNav();
    if (!nav) return;
    // Match the little direct-child label instead of hiding its parent link.
    // Do not touch other badges such as premium, notifications, or unread counts.
    // The native Lorebooks link currently contains a direct button child "New".
    for (const button of nav.querySelectorAll("a > button, [data-testid='nav-lorebooks']")) {
      for (const child of button.children) {
        if (child.dataset?.dsReason === "sidebar:new-badge" ||
            (child.children.length === 0 && String(child.textContent || "").trim().toLowerCase() === "new")) {
          hideSidebarElement(child, "sidebar:new-badge");
        }
      }
    }
  }

  function keepSignInVisible() {
    const nav = getNav();
    if (!nav) return;

    DS.qsa("button, a", nav).forEach(el => {
      if (!isSignInElement(el)) return;

      let node = el;

      for (
        let i = 0;
        node && node !== document.body && node.id !== "root" && i < 4;
        i++, node = node.parentElement
      ) {
        if (String(node.dataset?.dsReason || "").startsWith("sidebar:")) {
          DS.unhideElement(node);
        }
      }
    });
  }

  function sidebarReasonStillWanted(reason, settings = {}) {
    const key = String(reason || "");
    if (!key.startsWith("sidebar:")) return false;
    if (!settings.enabled) return false;

    const wanted = {
      "sidebar:logo": !!settings.hideSidebarLogo,
      "sidebar:home": !!settings.hideSidebarHome,
      "sidebar:discover": !!settings.hideSidebarDiscover,
      "sidebar:discover-lorebooks": !!settings.hideSidebarDiscoverLorebooks,
      "sidebar:discover-rulebooks": !!settings.hideSidebarDiscoverRulebooks,
      "sidebar:create-rulebook": !!settings.hideSidebarCreateRulebook,
      "sidebar:create-persona": !!settings.hideSidebarCreatePersona,
      "sidebar:my-rulebooks": !!settings.hideSidebarMyRulebooks,
      "sidebar:home-text": !!settings.hideSidebarHome,
      "sidebar:chats": !!settings.hideSidebarChats,
      "sidebar:chats-text": !!settings.hideSidebarChats,
      "sidebar:personas": !!settings.hideSidebarPersonas,
      "sidebar:personas-text": !!settings.hideSidebarPersonas,
      "sidebar:new-badge": !!settings.hideSidebarNewBadges,
      "sidebar:create-menu": !!settings.hideSidebarCreateMenu,
      "sidebar:create-chatbot": !!settings.hideSidebarCreateChatbot,
      "sidebar:create-chatbot-link": !!settings.hideSidebarCreateChatbot,
      "sidebar:create-lorebook": !!settings.hideSidebarCreateLorebook,
      "sidebar:create-lorebook-link": !!settings.hideSidebarCreateLorebook,
      "sidebar:create-group": !!settings.hideSidebarCreateGroup,
      "sidebar:create-group-link": !!settings.hideSidebarCreateGroup,
      "sidebar:create-voice": !!settings.hideSidebarCreateVoice,
      "sidebar:my-creations-menu": !!settings.hideSidebarMyCreationsMenu,
      "sidebar:my-chatbots": !!settings.hideSidebarMyChatbots,
      "sidebar:my-chatbots-link": !!settings.hideSidebarMyChatbots,
      "sidebar:my-lorebooks": !!settings.hideSidebarMyLorebooks,
      "sidebar:my-lorebooks-link": !!settings.hideSidebarMyLorebooks,
      "sidebar:my-groups": !!settings.hideSidebarMyGroups,
      "sidebar:my-groups-link": !!settings.hideSidebarMyGroups,
      "sidebar:my-voices": !!settings.hideSidebarMyVoices,
      "sidebar:favorites": !!settings.hideSidebarFavorites,
      "sidebar:favorites-text": !!settings.hideSidebarFavorites,
      "sidebar:recommendations": !!settings.hideSidebarRecommendations,
      "sidebar:recommendations-text": !!settings.hideSidebarRecommendations,
      "sidebar:leaderboard": !!settings.hideSidebarLeaderboard,
      "sidebar:leaderboard-text": !!settings.hideSidebarLeaderboard,
      "sidebar:blocked-creators": !!settings.hideSidebarBlockedCreators,
      "sidebar:blocked-creators-text": !!settings.hideSidebarBlockedCreators,
      "sidebar:subscribe": !!settings.hideSidebarSubscribe,
      "sidebar:subscribe-text": !!settings.hideSidebarSubscribe,
      "sidebar:help-text": !!settings.hideSidebarHelp,
      "sidebar:social-discord": !!settings.hideSidebarSocialLinks || !!settings.hideSidebarSocialDiscord,
      "sidebar:social-x": !!settings.hideSidebarSocialLinks || !!settings.hideSidebarSocialX,
      "sidebar:social-reddit": !!settings.hideSidebarSocialLinks || !!settings.hideSidebarSocialReddit,
      // Wrapper visibility is derived from the child links after their individual
      // settings are applied. Keeping the wrapper hidden merely because *some*
      // social link is disabled makes newly re-enabled links stay invisible.
      "sidebar:social-links-wrapper": false,
      "sidebar:footer-terms": !!settings.hideSidebarFooterLinks || !!settings.hideSidebarFooterTerms,
      "sidebar:footer-privacy": !!settings.hideSidebarFooterLinks || !!settings.hideSidebarFooterPrivacy,
      "sidebar:footer-refunds": !!settings.hideSidebarFooterLinks || !!settings.hideSidebarFooterRefunds,
      "sidebar:footer-reporting": !!settings.hideSidebarFooterLinks || !!settings.hideSidebarFooterReporting,
      "sidebar:footer-guidelines": !!settings.hideSidebarFooterLinks || !!settings.hideSidebarFooterGuidelines,
      "sidebar:footer-support": !!settings.hideSidebarFooterLinks || !!settings.hideSidebarFooterSupport,
      "sidebar:footer-affiliates": !!settings.hideSidebarFooterLinks || !!settings.hideSidebarFooterAffiliates,
      "sidebar:app-download-google-play": !!settings.hideSidebarAppDownload || !!settings.hideSidebarAppDownloadGooglePlay,
      "sidebar:app-download-app-store": !!settings.hideSidebarAppDownload || !!settings.hideSidebarAppDownloadAppStore,
      "sidebar:app-download-generic": !!settings.hideSidebarAppDownload || !!settings.hideSidebarAppDownloadGeneric,
      "sidebar:web-version": !!settings.hideSidebarWebVersion,
      "sidebar:sign-out": !!settings.hideSidebarSignOut
    };

    return !!wanted[key];
  }

  function restoreNoLongerRequestedSidebarElements(settings) {
    const nav = getNav();
    if (!nav) return 0;

    let restored = 0;
    DS.qsa("[data-ds-reason]", nav).forEach(el => {
      const reason = String(el.dataset.dsReason || "");
      if (!reason.startsWith("sidebar:") || sidebarReasonStillWanted(reason, settings)) return;
      DS.unhideElement(el);
      restored += 1;
    });
    return restored;
  }

  function keepNativeNavigationToggleVisible() {
    const selectors = [
      "#navigation-button-menu-toggle-desktop",
      "#navigation-button-menu-toggle-mobile",
      'button[aria-label="navigation-button-menu-toggle-desktop"]',
      'button[aria-label="navigation-button-menu-toggle-mobile"]'
    ];
    for (const button of DS.qsa(selectors.join(","))) {
      let node = button;
      for (let depth = 0; node && node !== document.body && depth < 3; depth++, node = node.parentElement) {
        const reason = String(node.dataset?.dsReason || "");
        if (node.dataset?.dsHidden === "1" && (reason.startsWith("sidebar:") || reason.startsWith("topbar:"))) {
          DS.unhideElement(node);
        }
      }
    }
  }

  DS.applySidebarCleanup = function applySidebarCleanup() {
    // The read-only owner-editor helper has no sidebar functionality. It may
    // receive a storage callback even though the normal scheduler is disabled.
    if(DS.state?.qolBackgroundWorker==='bot-backup')return;
    const { settings } = DS.state;

    ensureSidebarObserver();
    const settingsSignature = sidebarSettingsSignature(settings);
    applyPersistentFooterCss(settings, settingsSignature);
    // A native React sidebar update can move Personas back to the lower group
    // without replacing nav itself. Check only the two relevant links when
    // this user explicitly enabled the move; avoid a broad sidebar scan.
    if (!sidebarDirty && settings.enabled && settings.restorePersonasSidebarPosition && !settings.redesignedSidebarEnabled) {
      const nav = observedSidebarNav;
      const chats = nav?.querySelector("a[href$='/chats'],a[href*='/chats?']");
      const personas = nav?.querySelector("a[href$='/personas'],a[href*='/personas?']");
      const chatsRow = nativeSidebarRow(chats, nav);
      const personaRow = nativeSidebarRow(personas, nav);
      if (chatsRow && personaRow && (chatsRow.parentElement !== personaRow.parentElement || chatsRow.nextElementSibling !== personaRow)) sidebarDirty = true;
    }
    if (!sidebarDirty && settingsSignature === lastSidebarSettingsSignature) {
      if (DS.state?.runtimeCounters) {
        DS.state.runtimeCounters.sidebarStablePassSkips = Number(DS.state.runtimeCounters.sidebarStablePassSkips || 0) + 1;
      }
      return;
    }
    sidebarDirty = false;
    lastSidebarSettingsSignature = settingsSignature;

    // Do not unhide every managed row and immediately hide it again on every
    // reconciliation pass. That old restore/reapply loop fought React and was a
    // major source of same-state sidebar mutations in active-use diagnostics.
    // Only restore controls whose corresponding preference was actually turned off.
    restoreNoLongerRequestedSidebarElements(settings);
    keepSignInVisible();
    keepNativeNavigationToggleVisible();
    placeQolSidebarButton(settings);
    ensureLaterSidebarLink(settings);
    applyPersonasPlacement(settings);
    ensureStatsSidebarLink(settings);

    if (!settings.enabled) return;

    if (settings.hideSidebarNewBadges) hideSidebarNewBadges();
    for(const [key,test,reason] of [['hideSidebarDiscover','nav-discover','discover'],['hideSidebarDiscoverLorebooks','nav-lorebooks','discover-lorebooks'],['hideSidebarDiscoverRulebooks','nav-rulebooks','discover-rulebooks']]){if(settings[key]){const el=getNav()?.querySelector(`[data-testid="${test}"]`);if(el)hideSidebarElement(el.closest('a')||el,'sidebar:'+reason);}}
    for(const [key,id,reason] of [['hideSidebarCreateRulebook','navigation-button-create-rulebook','create-rulebook'],['hideSidebarCreatePersona','navigation-button-create-persona','create-persona'],['hideSidebarMyRulebooks','navigation-button-my-rulebooks','my-rulebooks']])if(settings[key])hideButtonById(id,'sidebar:'+reason);
    if (settings.hideSidebarLogo) hideLogo();

    if (settings.hideSidebarHome) {
      hideLinksByExactPath("/", "sidebar:home");
      hideButtonByExactText("Home", "sidebar:home-text");
    }

    if (settings.hideSidebarChats) {
      hideLinksByHrefPart("/chats", "sidebar:chats");
      hideButtonByExactText("Chats", "sidebar:chats-text");
    }

    if (settings.hideSidebarPersonas) {
      hideLinksByHrefPart("/personas", "sidebar:personas");
      hideButtonByExactText("My Personas", "sidebar:personas-text");
    }

    if (settings.hideSidebarCreateMenu && (settings.redesignedSidebarEnabled || !getNav()?.querySelector('button[data-testid="Navigation-CreateMenuButton"]'))) {
      hideButtonById("navigation-button-create", "sidebar:create-menu");
    }

    if (settings.hideSidebarCreateChatbot) {
      hideButtonById("navigation-button-create-character", "sidebar:create-chatbot");
      hideLinksByHrefPart("/chatbot/create", "sidebar:create-chatbot-link");
    }

    if (settings.hideSidebarCreateLorebook) {
      hideButtonById("navigation-button-create-lorebook", "sidebar:create-lorebook");
      hideLinksByHrefPart("/lorebook/create", "sidebar:create-lorebook-link");
    }

    if (settings.hideSidebarCreateGroup) {
      hideButtonById("navigation-button-create-group", "sidebar:create-group");
      hideLinksByHrefPart("/group/create", "sidebar:create-group-link");
    }

    if (settings.hideSidebarCreateVoice) {
      hideButtonById("navigation-button-create-voice", "sidebar:create-voice");
    }

    if (settings.hideSidebarMyCreationsMenu && (settings.redesignedSidebarEnabled || !getNav()?.querySelector('button[data-testid="Navigation-MyCreationsMenuButton"]'))) {
      hideButtonById("navigation-button-creations", "sidebar:my-creations-menu");
    }

    if (settings.hideSidebarMyChatbots) {
      hideButtonById("navigation-button-my-chatbots", "sidebar:my-chatbots");
      hideLinksByHrefPart("/my-creations/chatbots", "sidebar:my-chatbots-link");
    }

    if (settings.hideSidebarMyLorebooks) {
      hideButtonById("navigation-button-my-lorebooks", "sidebar:my-lorebooks");
      hideLinksByHrefPart("/my-creations/lorebooks", "sidebar:my-lorebooks-link");
    }

    if (settings.hideSidebarMyGroups) {
      hideButtonById("navigation-button-my-groups", "sidebar:my-groups");
      hideLinksByHrefPart("/my-creations/groups", "sidebar:my-groups-link");
    }

    if (settings.hideSidebarMyVoices) {
      hideButtonById("navigation-button-my-voices", "sidebar:my-voices");
    }

    if (settings.hideSidebarFavorites) {
      hideLinksByHrefPart("/favorite-bots", "sidebar:favorites");
      hideButtonByExactText("Favorites", "sidebar:favorites-text");
    }

    if (settings.hideSidebarRecommendations) {
      hideLinksByHrefPart("/recommended-bots", "sidebar:recommendations");
      hideButtonByExactText("Recommendations", "sidebar:recommendations-text");
    }

    if (settings.hideSidebarLeaderboard) {
      hideLinksByHrefPart("/creators/leaderboard", "sidebar:leaderboard");
      hideButtonByExactText("Leaderboard", "sidebar:leaderboard-text");
    }

    if (settings.hideSidebarBlockedCreators) {
      hideLinksByHrefPart("/blocked-creators", "sidebar:blocked-creators");
      hideButtonByExactText("Blocked Creators", "sidebar:blocked-creators-text");
    }

    if (settings.hideSidebarSubscribe) {
      hideLinksByHrefPart("/subscribe", "sidebar:subscribe");
      hideButtonByExactText("Subscribe", "sidebar:subscribe-text");
    }

    if (settings.hideSidebarHelp) {
      // The sidebar Help button and footer Support link share the same URL.
      // Match the actual Help button text so the footer stays independent.
      hideButtonByExactText("Help", "sidebar:help-text");
    }

    // Backward compatibility for users who had the old all-social toggle enabled.
    if (settings.hideSidebarSocialLinks) hideSocialLinks();
    if (settings.hideSidebarSocialDiscord) hideSocialLink("discord");
    if (settings.hideSidebarSocialX) hideSocialLink("x");
    if (settings.hideSidebarSocialReddit) hideSocialLink("reddit");

    // Backward compatibility for users who had the old all-footer toggle enabled.
    if (settings.hideSidebarFooterLinks) hideAllFooterLinks();
    if (settings.hideSidebarFooterTerms) hideFooterLink("terms");
    if (settings.hideSidebarFooterPrivacy) hideFooterLink("privacy");
    if (settings.hideSidebarFooterRefunds) hideFooterLink("refunds");
    if (settings.hideSidebarFooterReporting) hideFooterLink("reporting");
    if (settings.hideSidebarFooterGuidelines) hideFooterLink("guidelines");
    if (settings.hideSidebarFooterSupport) hideFooterLink("support");
    if (settings.hideSidebarFooterAffiliates) hideFooterLink("affiliates");

    // Backward compatibility for the old all-app-download toggle.
    if (settings.hideSidebarAppDownload) hideAppDownload("all");
    if (settings.hideSidebarAppDownloadGooglePlay) hideAppDownload("google-play");
    if (settings.hideSidebarAppDownloadAppStore) hideAppDownload("app-store");
    if (settings.hideSidebarAppDownloadGeneric) hideAppDownload("generic");

    if (settings.hideSidebarWebVersion) hideWebVersion();
    if (settings.hideSidebarSignOut) hideSignOut();

    protectSaiToolkitSidebarButton();
    placeQolSidebarButton(settings);

    keepNativeNavigationToggleVisible();
    keepSignInVisible();
  };
})();

}
