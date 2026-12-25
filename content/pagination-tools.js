if (!window.__DSQ_TAB_GATE__?.paused) {
(() => {
  "use strict";

  const DS = window.DragonScriptQoL;
  if (!DS) return;

  const FALLBACK_PAGE_KEY = "public_characters_alias/sort/_text_match(buckets: 3):desc,num_messages_24h:desc[page]";
  const ABSOLUTE_MAX_PAGE = 20000;
  const NATIVE_PAGE_SIZE = 48;
  const WINDOW_RADIUS = 4;
  const EDGE_WINDOW = 10;

  function pageLimit(settings = DS.state?.settings || {}) {
    return Math.max(100, Math.min(ABSOLUTE_MAX_PAGE, Number(settings.paginationMaxPage) || ABSOLUTE_MAX_PAGE));
  }

  function pageKeyForUrl(url) {
    for (const key of url.searchParams.keys()) {
      if (/\[page\]$/i.test(key) || /^(page|pagenumber)$/i.test(key)) return key;
    }

    for (const key of url.searchParams.keys()) {
      if (!key.toLowerCase().includes("public_characters_alias")) continue;
      const bracket = key.indexOf("[");
      if (bracket > 0) return `${key.slice(0, bracket)}[page]`;
    }

    return DS.isFavoriteBotsPage?.() ? null : FALLBACK_PAGE_KEY;
  }

  function currentPageFromUrl() {
    try {
      const url = new URL(location.href);
      for (const [key, raw] of url.searchParams.entries()) {
        if (!/\[page\]$/i.test(key) && !/^(page|pagenumber)$/i.test(key)) continue;
        const value = Number(raw);
        if (Number.isFinite(value) && value >= 1) return Math.floor(value);
      }
    } catch {}
    return 0;
  }

  function nativePageButtons(parent = document) {
    // Never treat QoL's cloned number buttons as native paginator state.
    // The old selector also matched our own clones because they intentionally
    // carry aria-label="page-N". On a later runtime pass that caused the
    // signature fast-path to add ds-pagination-native-hidden to *both* the
    // native numbers and the QoL numbers, leaving only < and > visible.
    return [...parent.querySelectorAll("button[aria-label^='page-']:not([data-ds-pagination-qol='1'])")];
  }

  function qolPageButtons(parent = document) {
    return [...parent.querySelectorAll("button[data-ds-pagination-qol='1'][aria-label^='page-']")];
  }

  function currentPageFromButtons() {
    const buttons = nativePageButtons();
    const active = buttons.find(button => {
      const label = String(button.getAttribute("aria-label") || "");
      if (!/^page-\d+$/.test(label)) return false;
      const cls = String(button.className || "");
      return cls.includes("bg-blue-10") || button.getAttribute("aria-current") === "page";
    });
    if (!active) return 0;
    return Number(String(active.getAttribute("aria-label") || "").replace(/^page-/, "")) || 0;
  }

  function currentPage() {
    return currentPageFromButtons() || currentPageFromUrl() || 1;
  }

  let nativeJump=null;
  function stopNativeJump(message=""){if(nativeJump?.timer)clearTimeout(nativeJump.timer);nativeJump=null;if(message)DS.setQuickStatus?.(message);}
  function stepNativeJump(job){
    if(nativeJump!==job)return;
    if(document.hidden||location.pathname!==job.path||DS.state?.settings?.enabled!==true){stopNativeJump();return;}
    const current=currentPageFromButtons();
    if(current===job.target){stopNativeJump(`Page ${current}`);return;}
    if(!current||job.hops>=60||Date.now()-job.started>90000){stopNativeJump("Could not reach that page through the native paginator.");return;}
    if(job.waiting===current){if(Date.now()-job.clickedAt>12000){stopNativeJump('Native paginator did not advance. Retry when the page has loaded.');return;}job.timer=setTimeout(()=>stepNativeJump(job),350);return;}
    const direction=Math.sign(job.target-current);
    const candidates=nativePageButtons().map(node=>({node,page:Number(node.getAttribute("aria-label")?.replace(/^page-/,""))}))
      .filter(x=>Number.isSafeInteger(x.page)&&!x.node.disabled&&x.node.getAttribute("aria-disabled")!=="true"&&Math.sign(x.page-current)===direction&&Math.sign(job.target-x.page)!==-direction)
      .sort((a,b)=>Math.abs(a.page-job.target)-Math.abs(b.page-job.target));
    const next=candidates[0]?.node||paginatorParent()?.querySelector(`button[aria-label="${direction>0?"next":"previous"}-page"]`);
    if(!next||next.disabled||next.getAttribute("aria-disabled")==="true"){stopNativeJump("That page is not available in this listing.");return;}
    job.waiting=current;job.clickedAt=Date.now();job.hops++;next.click();job.timer=setTimeout(()=>stepNativeJump(job),350);
  }
  function navigateToPage(page, settings = DS.state?.settings || {}, allowHops=false, beforeUrlNavigation=null) {
    const max = Math.min(ABSOLUTE_MAX_PAGE, pageLimit(settings));
    let target = Math.min(ABSOLUTE_MAX_PAGE, Math.max(1, Math.floor(Number(page) || 1)));
    if (settings.paginationHardCap !== false) target = Math.min(target, max);

    if (target === currentPage()) return true;
    const native = nativePageButtons().find(b=>b.getAttribute("aria-label")===`page-${target}`&&!b.disabled&&b.getAttribute("aria-disabled")!=="true");
    if (native) { native.click(); return true; }
    try {
      const url = new URL(location.href);
      const key = pageKeyForUrl(url);
      if (!key) {
        if(allowHops&&currentPageFromButtons()){
          stopNativeJump();nativeJump={path:location.pathname,target,started:Date.now(),hops:0,waiting:0,timer:0};stepNativeJump(nativeJump);return true;
        }
        DS.setQuickStatus?.("This Favorites view does not expose direct navigation to that page. Use the available native page buttons."); return false;
      }
      url.searchParams.set(key, String(target));
      beforeUrlNavigation?.();
      location.assign(url.href); return true;
    } catch {}
    return false;
  }

  function resultCount() {
    const text = document.querySelector("[data-testid='search-stats'] .ais-Stats-text, .ais-Stats-text")?.textContent || "";
    const match = text.replace(/,/g, "").match(/(\d+)\s+results?\b/i);
    return match ? Number(match[1]) : 0;
  }

  function estimatedPageCount() {
    const count = resultCount();
    if (!count) return 0;
    return Math.min(ABSOLUTE_MAX_PAGE, Math.max(1, Math.ceil(count / NATIVE_PAGE_SIZE)));
  }

  function highestNativePage(parent) {
    return nativePageButtons(parent)
      .map(button => String(button.getAttribute("aria-label") || "").match(/^page-(\d+)$/)?.[1])
      .filter(Boolean)
      .reduce((max, raw) => Math.max(max, Number(raw) || 0), 0);
  }

  function paginatorParent() {
    const next = document.querySelector("button[aria-label='next-page']");
    const previous = document.querySelector("button[aria-label='previous-page']");
    if (!next?.parentElement || next.parentElement !== previous?.parentElement) return null;
    return next.parentElement;
  }

  function nativeNumericTemplate(parent, active = false) {
    const current = currentPage();
    const buttons = nativePageButtons(parent).filter(button => /^page-\d+$/.test(button.getAttribute("aria-label") || ""));
    if (!buttons.length) return null;
    if (active) {
      return buttons.find(button => Number(String(button.getAttribute("aria-label") || "").replace(/^page-/, "")) === current)
        || buttons.find(button => String(button.className || "").includes("bg-blue-10"))
        || buttons[0];
    }
    return buttons.find(button => !String(button.className || "").includes("bg-blue-10") && button.getAttribute("aria-current") !== "page") || buttons[0];
  }

  function setPageButtonText(button, page) {
    const label = String(page);
    button.setAttribute("aria-label", `page-${page}`);
    const textHost = button.querySelector("p, span");
    if (textHost) textHost.textContent = label;
    else button.textContent = label;
  }

  function makePageButton(parent, page, current, settings) {
    const template = nativeNumericTemplate(parent, page === current) || nativeNumericTemplate(parent, false);
    if (!template) return null;
    const button = template.cloneNode(true);
    button.removeAttribute("id");
    button.removeAttribute("disabled");
    button.removeAttribute("data-ds-pagination-owner");
    button.removeAttribute("data-ds-pagination-capped");
    button.classList.remove("ds-pagination-native-hidden", "ds-pagination-over-cap");
    button.dataset.dsPaginationQol = "1";
    setPageButtonText(button, page);

    if (page === current) {
      button.setAttribute("aria-current", "page");
      button.classList.add("ds-pagination-qol-current");
      button.addEventListener("click", event => {
        event.preventDefault();
        event.stopPropagation();
      }, true);
      return button;
    }

    button.removeAttribute("aria-current");
    button.classList.remove("ds-pagination-qol-current");
    button.addEventListener("click", event => {
      event.preventDefault();
      event.stopPropagation();
      navigateToPage(page, settings);
    }, true);
    return button;
  }

  function makeJumpInput(settings, title = "Type a page from 1 to 20,000 and press Enter") {
    const form = document.createElement("form");
    form.className = "ds-pagination-jump-form";
    form.dataset.dsPaginationQol = "1";
    form.title = title;

    const input = document.createElement("input");
    input.className = "ds-pagination-jump-input";
    input.type = "number";
    input.min = "1";
    input.max = String(ABSOLUTE_MAX_PAGE);
    input.step = "1";
    input.inputMode = "numeric";
    input.placeholder = "…";
    input.autocomplete = "off";
    input.setAttribute("aria-label", "Jump to page 1 through 20,000");

    form.appendChild(input);
    form.addEventListener("submit", event => {
      event.preventDefault();
      event.stopPropagation();
      const requested = Math.floor(Number(input.value));
      if (!Number.isFinite(requested) || requested < 1 || requested > ABSOLUTE_MAX_PAGE) {
        input.setCustomValidity("Enter a page number from 1 to 20,000.");
        input.reportValidity();
        return;
      }
      input.setCustomValidity("");
      if(!navigateToPage(requested, settings, true)){input.setCustomValidity("Direct navigation is unavailable for that page in this view.");input.reportValidity();}
    });
    input.addEventListener("input", () => input.setCustomValidity(""));
    input.addEventListener("keydown", event => {
      if (event.key === "Escape") input.blur();
    });
    return form;
  }

  function usefulJumpPages(total, current) {
    const max = Math.min(ABSOLUTE_MAX_PAGE, Math.max(total || 0, current || 1, 1));
    const values = new Set([1, 10, 25, 50, 100, 250, 500, 1000, 2500, 5000, 10000]);
    if (total > 1) {
      values.add(Math.max(1, Math.round(total * 0.25)));
      values.add(Math.max(1, Math.round(total * 0.5)));
      values.add(Math.max(1, Math.round(total * 0.75)));
      values.add(total);
    }
    if (current > 1) values.add(current);
    return [...values].filter(page => page >= 1 && page <= max).sort((a, b) => a - b);
  }

  function makeQuickJumpMenu(total, current, settings) {
    const select = document.createElement("select");
    select.className = "ds-pagination-quick-menu";
    select.dataset.dsPaginationQol = "1";
    select.setAttribute("aria-label", "Quick page jump");
    select.title = "Jump to a useful page or choose a random page";

    const placeholder = document.createElement("option");
    placeholder.value = "";
    placeholder.textContent = "Jump…";
    select.appendChild(placeholder);

    const random = document.createElement("option");
    random.value = "random";
    random.textContent = "Random page";
    select.appendChild(random);

    usefulJumpPages(total, current).forEach(page => {
      const option = document.createElement("option");
      option.value = String(page);
      option.textContent = `Page ${page.toLocaleString()}`;
      select.appendChild(option);
    });

    select.addEventListener("change", () => {
      const value = select.value;
      if (!value) return;
      let target;
      if (value === "random") {
        const upper = Math.min(ABSOLUTE_MAX_PAGE, Math.max(1, total || pageLimit(settings)));
        target = 1 + Math.floor(Math.random() * upper);
      } else {
        target = Number(value);
      }
      select.value = "";
      navigateToPage(target, { ...settings, paginationMaxPage: ABSOLUTE_MAX_PAGE });
    });
    return select;
  }

  // A wide paginator fits on desktop but can overflow narrow listing columns.
  // Budget against the actual listing container, not just the viewport width
  // (the expanded desktop sidebar consumes horizontal space too).
  function paginationLayout(parent, settings) {
    const viewport = Math.max(1, window.innerWidth || document.documentElement.clientWidth || 0);
    const availableParent = parent.parentElement?.getBoundingClientRect().width || viewport;
    const available = Math.max(1, Math.min(viewport - 24, availableParent - 8));
    const usable = available - (settings.paginationQuickJumpMenu ? 110 : 0);
    if (usable < 360) return "tiny";
    if (usable < 600) return "compact";
    if (usable < 940) return "medium";
    return "wide";
  }

  function responsivePageTokens(current, total, layout) {
    if (total <= 1) return [1];
    if (layout === "tiny") {
      // Keep direct first/last navigation and the active page on very narrow
      // layouts, without adding gap inputs that would force horizontal overflow.
      // Native Previous/Next remain alongside these three page buttons.
      return [...new Set([1, current, total])];
    }
    const wanted = new Set([1, current, total]);
    if (layout === "medium") {
      // A short window around the current page, with an edge-friendly variant.
      const begin = current <= 2 ? 1 : current >= total - 1 ? Math.max(1, total - 3) : current - 1;
      const end = current <= 2 ? Math.min(total, 4) : current >= total - 1 ? total : current + 1;
      for (let page = begin; page <= end; page += 1) wanted.add(page);
    }
    const pages = [...wanted].sort((a, b) => a - b);
    const tokens = [];
    for (let i = 0; i < pages.length; i += 1) {
      if (i > 0 && pages[i] > pages[i - 1] + 1) tokens.push("gap");
      tokens.push(pages[i]);
    }
    return tokens;
  }

  function pageTokens(current, total, layout = "wide") {
    if (layout !== "wide") return responsivePageTokens(current, total, layout);
    if (total <= 1) return [1];
    if (total <= EDGE_WINDOW + 2) return Array.from({ length: total }, (_, index) => index + 1);

    let start = Math.max(2, current - WINDOW_RADIUS);
    let end = Math.min(total - 1, current + WINDOW_RADIUS);

    // Near either edge, keep a wider contiguous block instead of collapsing to
    // just 3-5 useful numbers like SpicyChat's current paginator does.
    if (current <= WINDOW_RADIUS + 2) {
      start = 2;
      end = Math.min(total - 1, EDGE_WINDOW + 1);
    } else if (current >= total - WINDOW_RADIUS - 1) {
      end = total - 1;
      start = Math.max(2, total - EDGE_WINDOW);
    }

    const tokens = [1];
    if (start > 2) tokens.push("gap");
    for (let page = start; page <= end; page += 1) tokens.push(page);
    if (end < total - 1) tokens.push("gap");
    tokens.push(total);
    return tokens;
  }

  function restoreNativePagination(parent = paginatorParent()) {
    if (!parent) return;
    parent.querySelectorAll("[data-ds-pagination-qol='1']").forEach(node => node.remove());
    nativePageButtons(parent).forEach(button => button.classList.remove("ds-pagination-native-hidden"));
    delete parent.dataset.dsPaginationSignature;
    parent.classList.remove("ds-pagination-qol-layout");
  }

  function syncExpandedPagination(settings) {
    const parent = paginatorParent();
    if (!parent) return false;

    const current = currentPage();
    const estimated = estimatedPageCount();
    const nativeMax = highestNativePage(parent);
    const total = Math.min(
      ABSOLUTE_MAX_PAGE,
      Math.max(current, estimated || 0, nativeMax || 0, 1)
    );
    const layout = paginationLayout(parent, settings);
    const signature = `${current}|${total}|${layout}|${settings.paginationQuickJumpMenu ? 1 : 0}`;

    // If SpicyChat has not remounted the paginator and nothing material changed,
    // keep the existing nodes instead of rebuilding on every QoL runtime pass.
    if (
      parent.dataset.dsPaginationSignature === signature &&
      qolPageButtons(parent).length > 0
    ) {
      // Only the original SpicyChat number buttons are hidden. QoL's cloned
      // numbers must remain visible across repeated runtime passes.
      nativePageButtons(parent).forEach(button => button.classList.add("ds-pagination-native-hidden"));
      qolPageButtons(parent).forEach(button => button.classList.remove("ds-pagination-native-hidden"));
      return true;
    }

    restoreNativePagination(parent);
    const next = parent.querySelector("button[aria-label='next-page']");
    if (!next) return false;

    nativePageButtons(parent).forEach(button => button.classList.add("ds-pagination-native-hidden"));

    const tokens = pageTokens(current, total, layout);
    for (const token of tokens) {
      let node;
      if (token === "gap") node = makeJumpInput(settings);
      else node = makePageButton(parent, token, current, settings);
      if (node) parent.insertBefore(node, next);
    }

    if (settings.paginationQuickJumpMenu) {
      parent.insertBefore(makeQuickJumpMenu(total, current, settings), next);
    }

    // Fail safe: never leave SpicyChat's native numbers hidden if cloning did
    // not produce any usable numeric buttons (for example after a site markup
    // change). Falling back to the native paginator is better than arrows-only.
    if (!qolPageButtons(parent).length) {
      restoreNativePagination(parent);
      return false;
    }

    parent.classList.add("ds-pagination-qol-layout");
    parent.dataset.dsPaginationSignature = signature;
    return true;
  }

  function removeTopJumpBox() {
    document.getElementById("ds-pagination-top-jump")?.remove();
  }

  function listingStatsHost() {
    const stats = document.querySelector("[data-testid='search-stats'], .ais-Stats");
    return stats?.parentElement || stats || (DS.isFavoriteBotsPage?.()?document.querySelector("main h1, main h2")?.parentElement:null) || null;
  }

  function ensureTopJumpBox(settings) {
    if (!settings.paginationTopJumpBox) {
      removeTopJumpBox();
      return;
    }

    const host = listingStatsHost();
    if (!host) {
      removeTopJumpBox();
      return;
    }

    let box = document.getElementById("ds-pagination-top-jump");
    if (!box) {
      box = document.createElement("form");
      box.id = "ds-pagination-top-jump";
      box.className = "ds-pagination-top-jump";

      const label = document.createElement("span");
      label.textContent = "Page";

      const input = document.createElement("input");
      input.type = "number";
      input.min = "1";
      input.max = String(ABSOLUTE_MAX_PAGE);
      input.step = "1";
      input.inputMode = "numeric";
      input.setAttribute("aria-label", "Go to chatbot page");

      const go = document.createElement("button");
      go.type = "submit";
      go.textContent = "Go";

      box.append(label, input, go);
      box.addEventListener("submit", event => {
        event.preventDefault();
        const requested = Math.floor(Number(input.value));
        if (!Number.isFinite(requested) || requested < 1 || requested > ABSOLUTE_MAX_PAGE) {
          input.setCustomValidity("Enter a page number from 1 to 20,000.");
          input.reportValidity();
          return;
        }
        input.setCustomValidity("");
        if(!navigateToPage(requested,DS.state?.settings,true)){input.setCustomValidity("Direct navigation is unavailable for that page in this view.");input.reportValidity();}
      });
      input.addEventListener("input", () => input.setCustomValidity(""));
    }

    const input = box.querySelector("input");
    if (input && document.activeElement !== input) input.placeholder = String(currentPage());
    if (box.parentElement !== host) host.appendChild(box);
  }

  function restoreNextButton(button) {
    if (!button?.dataset?.dsPaginationCapped) return;
    button.disabled = button.dataset.dsPaginationOriginalDisabled === "1";
    if (button.dataset.dsPaginationOriginalAriaDisabled) {
      button.setAttribute("aria-disabled", button.dataset.dsPaginationOriginalAriaDisabled);
    } else {
      button.removeAttribute("aria-disabled");
    }
    button.removeAttribute("title");
    delete button.dataset.dsPaginationCapped;
    delete button.dataset.dsPaginationOriginalDisabled;
    delete button.dataset.dsPaginationOriginalAriaDisabled;
  }

  function capNextButton(button) {
    if (!button) return;
    if (!button.dataset.dsPaginationCapped) {
      button.dataset.dsPaginationOriginalDisabled = button.disabled ? "1" : "0";
      button.dataset.dsPaginationOriginalAriaDisabled = button.getAttribute("aria-disabled") || "";
    }
    button.dataset.dsPaginationCapped = "1";
    button.disabled = true;
    button.setAttribute("aria-disabled", "true");
    button.title = "QoL pagination maximum reached";
  }

  function capCurrentUrlIfNeeded(settings) {
    if (settings.paginationHardCap === false) return false;
    const max = pageLimit(settings);
    const page = currentPageFromUrl() || currentPageFromButtons();
    if (!page || page <= max) return false;
    navigateToPage(max, settings);
    return true;
  }

  function applyHardCap(settings) {
    const max = pageLimit(settings);
    const activePage = currentPage();
    const next = document.querySelector("button[aria-label='next-page']");
    if (settings.paginationHardCap !== false && activePage >= max) capNextButton(next);
    else restoreNextButton(next);
  }

  let resizeScheduled = 0;
  let listeningForResize = false;

  function handleResize() {
    if (resizeScheduled) return;
    resizeScheduled = requestAnimationFrame(() => {
      resizeScheduled = 0;
      const settings = DS.state?.settings || {};
      if (!settings.enabled || !paginatorParent()) {
        stopResizeHandling();
        return;
      }
      syncExpandedPagination(settings);
    });
  }

  function startResizeHandling() {
    if (listeningForResize) return;
    window.addEventListener("resize", handleResize, { passive: true });
    listeningForResize = true;
  }

  function stopResizeHandling() {
    if (listeningForResize) window.removeEventListener("resize", handleResize);
    listeningForResize = false;
    if (resizeScheduled) cancelAnimationFrame(resizeScheduled);
    resizeScheduled = 0;
  }

  function ensureBottomJump(settings) {
    const old=document.getElementById("ds-pagination-bottom-jump");
    const parent=paginatorParent();
    if(!settings.paginationBottomJumpBox||!parent){old?.remove();return;}
    if(old?.previousElementSibling===parent)return;
    old?.remove();
    const form=makeJumpInput(settings,"Jump directly to a page");
    // Separate row so the native number buttons do not overflow small screens.
    form.id="ds-pagination-bottom-jump";form.removeAttribute("data-ds-pagination-qol");
    form.style.cssText="display:flex;justify-content:center;gap:8px;margin:8px auto";
    const input=form.querySelector("input");input.placeholder=String(currentPage());input.style.width="6em";
    const go=document.createElement("button");go.type="submit";go.textContent="Go";form.append(go);parent.after(form);
  }

  const BROWSE_KEY="dsQolListingReturnV1";
  const filterLabels=new Set(["all","all chatbots","chatted","chatted yet","not chatted yet","not chatted","already chatted"]);
  const filterText=value=>String(value||"").trim().toLowerCase();
  function nativeFilter(){
    for(const select of document.querySelectorAll("select:not([data-ds-pagination-qol])")){
      const option=select.selectedOptions?.[0],label=filterText(option?.textContent);
      if(filterLabels.has(label)&&[...select.options].some(o=>filterText(o.textContent).startsWith("not chatted")))return {kind:"select",label};
    }
    for(const button of document.querySelectorAll('button[aria-pressed="true"],button[aria-selected="true"],[role="tab"][aria-selected="true"]')){
      const label=filterText(button.textContent);
      if(filterLabels.has(label)&&[...button.parentElement?.querySelectorAll("button,[role=tab]")||[]].some(b=>filterText(b.textContent).startsWith("not chatted")))return {kind:"button",label};
    }
    return null;
  }
  let returnAttempt=null,listingPath=location.pathname;
  function captureReturn(event){
    if(!event.isTrusted||!DS.state?.settings?.paginationRememberBrowsing||!paginatorParent())return;
    const a=event.target?.closest?.("a[href]");if(!a)return;
    let target;try{target=new URL(a.href,location.href);}catch{return;}
    if(target.origin!==location.origin||!/^\/(?:[a-z]{2}\/)?(?:chat|chatbot)\//i.test(target.pathname))return;
    const scroll=document.scrollingElement;
    const inner=[...document.querySelectorAll("main,[role=main]")].find(e=>e.scrollHeight>e.clientHeight+20&&e.scrollTop>0);
    try{sessionStorage.setItem(BROWSE_KEY,JSON.stringify({path:location.pathname,url:location.href,target:target.pathname,page:currentPage(),filter:nativeFilter(),scroll:scroll?.scrollTop||0,innerScroll:inner?.scrollTop||0,at:Date.now()}));}catch{}
  }
  function beginReturn(previous){
    if(!DS.state?.settings?.paginationRememberBrowsing||returnAttempt)return;
    let saved;try{saved=JSON.parse(sessionStorage.getItem(BROWSE_KEY)||"null");}catch{return;}
    if(!saved||saved.path!==location.pathname||Date.now()-saved.at>1800000)return;
    const nav=performance.getEntriesByType?.("navigation")?.[0];
    const back=previous&&/^\/(?:[a-z]{2}\/)?(?:chat|chatbot)\//i.test(previous)||previous==="back"||saved.restoring===true||nav?.type==="back_forward";
    if(!back)return;
    returnAttempt={saved,started:Date.now(),pageTried:false,filterTried:false};
    try{sessionStorage.removeItem(BROWSE_KEY);}catch{}
  }
  function restoreReturn(){
    const previous=listingPath;listingPath=location.pathname;
    if(previous!==listingPath||!returnAttempt)beginReturn(previous);
    const r=returnAttempt;if(!r)return;
    const {saved}=r;
    if(saved.path!==location.pathname||Date.now()-r.started>(r.pageTried?100000:15000)){returnAttempt=null;return;}
    if(!paginatorParent())return;
    if(!r.urlChecked){
      r.urlChecked=true;
      try{
        const old=new URL(saved.url),now=new URL(location.href);
        if(old.origin===now.origin&&old.pathname===now.pathname&&old.search&&old.search!==now.search){
          // Only restore a real captured native listing URL, never fabricate filter parameters.
          const hasNativeState=[...old.searchParams.keys()].some(k=>/\[page\]$|\[query\]$|\[refinementList\]|\[sortBy\]|^(page|filter|sort)$/i.test(k));
          if(hasNativeState&&!saved.restoring){sessionStorage.setItem(BROWSE_KEY,JSON.stringify({...saved,restoring:true}));location.replace(old.href);return;}
        }
      }catch{}
    }
    if(saved.filter&&nativeFilter()?.label!==saved.filter.label){
      if(r.filterTried)return;
      if(saved.filter.kind==="select"){
        for(const select of document.querySelectorAll("select:not([data-ds-pagination-qol])")){
          const option=[...select.options].find(o=>filterText(o.textContent)===saved.filter.label);
          if(option&&[...select.options].some(o=>filterText(o.textContent).startsWith("not chatted"))){r.filterTried=true;const setter=Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,"value")?.set;setter?.call(select,option.value);select.dispatchEvent(new Event("change",{bubbles:true}));return;}
        }
      }else{
        for(const b of document.querySelectorAll("button[aria-pressed],button[aria-selected],[role=tab][aria-selected]")){
          if(filterText(b.textContent)===saved.filter.label&&[...b.parentElement?.querySelectorAll("button,[role=tab]")||[]].some(e=>filterText(e.textContent).startsWith("not chatted"))){r.filterTried=true;b.click();return;}
        }
      }
      return;
    }
    if(currentPage()!==saved.page){
      if(!r.pageTried){r.pageTried=true;navigateToPage(saved.page,DS.state?.settings||{},true,()=>{try{sessionStorage.setItem(BROWSE_KEY,JSON.stringify({...saved,restoring:true}));}catch{}});}
      return;
    }
    returnAttempt=null;
    requestAnimationFrame(()=>{if(location.pathname!==saved.path)return;window.scrollTo(0,saved.scroll);if(saved.innerScroll){const inner=[...document.querySelectorAll("main,[role=main]")].find(e=>e.scrollHeight>e.clientHeight+20);if(inner)inner.scrollTop=saved.innerScroll;}});
  }
  document.addEventListener("click",event=>{if(event.isTrusted){returnAttempt=null;stopNativeJump();}captureReturn(event);},true);
  DS.handleListingPaginationRouteChange=previous=>{try{const path=new URL(previous,location.href).pathname;listingPath=location.pathname;beginReturn(path);}catch{}};
  window.addEventListener("popstate",()=>{const old=listingPath;listingPath=location.pathname;beginReturn(old);});
  window.addEventListener("pageshow",event=>{if(event.persisted)beginReturn("back");});
  function cleanup() {
    stopResizeHandling();
    stopNativeJump();
    restoreNativePagination();
    removeTopJumpBox();
    document.getElementById("ds-pagination-bottom-jump")?.remove();returnAttempt=null;
    document.querySelectorAll("button[data-ds-pagination-capped='1']").forEach(restoreNextButton);
  }

  DS.applyPaginationTools = function applyPaginationTools() {
    const settings = DS.state?.settings || {};
    if (!settings.enabled) {
      cleanup();
      return;
    }

    ensureTopJumpBox(settings);
    ensureBottomJump(settings);
    if(settings.paginationRememberBrowsing)restoreReturn();else{listingPath=location.pathname;returnAttempt=null;}

    const paginationButtons = document.querySelectorAll("button[aria-label='previous-page'], button[aria-label='next-page'], button[aria-label^='page-']");
    if (!paginationButtons.length) {
      stopResizeHandling();
      restoreNativePagination();
      document.querySelectorAll("button[data-ds-pagination-capped='1']").forEach(restoreNextButton);
      return;
    }

    if (capCurrentUrlIfNeeded(settings)) return;
    applyHardCap(settings);
    if (syncExpandedPagination(settings)) startResizeHandling();
    else stopResizeHandling();
  };

  DS.removePaginationTools = cleanup;
})();

}
