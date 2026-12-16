if (!window.__DSQ_TAB_GATE__?.paused) {
(() => {
  "use strict";

  const DS = window.DragonScriptQoL;
  // Reuse the existing listing MutationObserver (main-page-observer.js). Never
  // enumerate every card, probe layout, or write attributes on every slow pass.
  const laterWork = {
    route: '', active: false, cleanedRoute: '', needsFullScan: true,
    dirty: new Set(), byCard: new WeakMap(), rendered: new Set(),
    savedSet: null, savedStateDirty: false, running: false, scheduled: false,
    generation: 0
  };
  const LATER_CARD_SELECTOR = "div.relative.group.rounded-xl, div[class*='rounded-xl'][class*='group'], .ds-card-density-target, [data-testid^='DiscoverChatbotCardView-'][role='button']";
  const waitForNextTask = () => new Promise(resolve => setTimeout(resolve, 0));
  function laterEnabled() {
    const settings = DS.state?.settings || {};
    return !!(settings.enabled && settings.showLaterBotButtons &&
      !/^\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?my-creations(?:\/|$)/i.test(DS.normalizedRoutePath?.() || location.pathname) &&
      !DS.isSingleChatPage?.() && !DS.isChatListPage?.() && !DS.isBotProfilePage?.() &&
      !DS.isLaterFavoritesTabActive?.());
  }
  function noteLaterDirtyCard(card) {
    if (!card?.isConnected || !DS.isRecommendationCardRoot?.(card)) return;
    laterWork.dirty.add(card);
    if (laterWork.dirty.size > 160) {
      laterWork.dirty.clear();
      laterWork.needsFullScan = true;
    }
  }
  function prepareLaterRoute() {
    if (laterWork.route === location.href) return;
    laterWork.route = location.href;
    laterWork.generation++;
    laterWork.needsFullScan = true;
    laterWork.dirty.clear();
    laterWork.byCard = new WeakMap();
    laterWork.rendered.clear();
    laterWork.savedStateDirty = false;
    laterWork.savedSet = null;
  }
  function scheduleLaterWork() {
    if (laterWork.scheduled || laterWork.running || !laterEnabled()) return;
    laterWork.scheduled = true;
    setTimeout(() => {
      laterWork.scheduled = false;
      if (laterEnabled()) void drainLaterWork();
    }, 0);
  }

  // Reuse the existing Later store for every recovery/import surface. No native writes.
  let migrationTail = Promise.resolve();
  const validMigrationId = id => /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(String(id||''));
  function withMigrationLock(work) {
    const run = () => navigator.locks?.request ? navigator.locks.request('dsq-favorites-later-migration-v1', work) : work();
    const task = migrationTail.then(run, run);
    migrationTail = task.catch(() => {});
    return task;
  }
  async function readMigrationStore(key) {
    const result = await DS.storageGet?.([key],{strict:true});
    if (!result || typeof result !== 'object') throw Error('Could not read '+key+'; no data overwritten.');
    return result[key];
  }
  async function writeMigrationStore(key, next) {
    if (await DS.storageSet?.({[key]:next},{immediate:true}) !== true) throw Error('Could not save '+key);
    return readMigrationStore(key);
  }
  // Both direct removal and verified transfer cleanup use the authoritative
  // saved list, never a whole-record equality check against the UI projection.
  // The migration lock also serializes copies/imports using this same store.
  function sameLaterRecord(a,b) {
    if(a===b)return true;
    if(a==null||b==null||typeof a!==typeof b||typeof a!=='object'||Array.isArray(a)!==Array.isArray(b))return false;
    if(Array.isArray(a))return a.length===b.length&&a.every((v,i)=>sameLaterRecord(v,b[i]));
    const keys=Object.keys(a);return keys.length===Object.keys(b).length&&keys.every(k=>Object.hasOwn(b,k)&&sameLaterRecord(a[k],b[k]));
  }
  DS.removeSavedLaterBots = (rawIds, {guard}={}) => withMigrationLock(async()=>{
    const requested=new Set((rawIds||[]).filter(validMigrationId).map(id=>id.toLowerCase()));
    if(!requested.size)throw Error('No valid Later chatbot IDs selected.');
    if(document.hidden||DS.state?.settings?.enabled===false||DS.canStartForegroundWork?.()===false)throw Error('Later removal requires the active page.');
    if(guard)await guard();
    const key=DS.LATER_BOTS_KEY||'laterBots',old=await readMigrationStore(key);
    if(!old||typeof old!=='object'||Array.isArray(old)||!Array.isArray(old.ids)||!old.meta||typeof old.meta!=='object'||Array.isArray(old.meta)||old.ids.some(id=>typeof id!=='string'))throw Error('Saved Later list unavailable or invalid. Nothing removed.');
    const matches=id=>requested.has(String(id).trim().toLowerCase());
    const removed=new Set(old.ids.filter(matches).map(id=>id.trim().toLowerCase()));
    const next={...old,ids:old.ids.filter(id=>!matches(id)),meta:{...old.meta}};
    // Only delete metadata for IDs actually present in the saved Later list.
    for(const id of Object.keys(next.meta))if(removed.has(id.trim().toLowerCase()))delete next.meta[id];
    // Detect a concurrent persisted mutation while preparing the local change.
    // Other legacy writers do not all share this lock, so it is not a global CAS.
    if(!sameLaterRecord(await readMigrationStore(key),old))throw Error('Saved Later list changed during cleanup. Retry; nothing removed by this operation.');
    if(document.hidden||DS.state?.settings?.enabled===false||DS.canStartForegroundWork?.()===false)throw Error('Page changed. Nothing removed.');
    const saved=removed.size?await writeMigrationStore(key,next):old;
    if(!sameLaterRecord(saved,next))throw Error('Later removal readback differs. Reopen Later to check the saved list before retrying.');
    // Mirror core hydration rather than comparing raw storage with the projection.
    DS.state.laterBots={ids:DS.uniqueClean(saved.ids),meta:saved.meta};
    DS.refreshFastLookupCaches?.();DS.markLaterButtonsSavedStateDirty?.();DS.updateLaterBotButtons?.();
    for(const id of [...ui.selected])if(matches(id))ui.selected.delete(id);
    ui.lastStore=null;if(ui.active)render();
    return {removed:removed.size,alreadyAbsent:requested.size-removed.size};
  });
  function migrationFolderName(value) {
    const name=String(value||'').trim();
    if (!name || name.length>80 || /[\r\n,]/.test(name) || ['all','__none__','__unfoldered__','__proto__','prototype','constructor'].includes(name.toLowerCase())) throw Error('Choose a non-reserved folder name (1–80 characters, no commas or line breaks).');
    return name;
  }
  DS.promptLaterMigrationFolder = (preferredName = "") => {
    const org=DS.state?.botOrganization||{};
    const names=[...new Set([...(org.collections||[]),...String(DS.state?.settings?.botCollections||'').split(/[\n,]+/)].map(x=>String(x).trim()).filter(Boolean))]
      .filter(name=>org.folderScopes?.[name]!=='chatbots');
    const answer=window.prompt('Copy to a private QoL folder (existing or new). This does not create a native SpicyChat collection.\n'+names.slice(0,30).join(', '),String(preferredName||'').slice(0,80));
    return answer===null ? null : migrationFolderName(answer);
  };
  async function assignMigrationFolder(ids, name) {
    const key=DS.BOT_ORGANIZER_KEY||'botOrganization', old=await readMigrationStore(key);
    if (old==null && DS.state?.botOrganization?.collections?.length) throw Error('Folder storage unavailable; retry without overwriting existing folders.');
    if (old!=null && (typeof old!=='object'||Array.isArray(old)||!old.meta||typeof old.meta!=='object')) throw Error('Existing folder store format is not recognized.');
    const base=old||{collections:[],meta:{},folderScopes:{}};
    const names=[...new Set([...(base.collections||[]),...String(DS.state?.settings?.botCollections||'').split(/[\n,]+/)].map(x=>String(x).trim()).filter(Boolean))];
    const existing=names.find(n=>n.toLowerCase()===name.toLowerCase());
    const folder=existing||name;
    if (base.folderScopes?.[folder]==='chatbots') throw Error('That folder belongs to My Creations; choose a Favorites or shared folder.');
    const next={...base,collections:[...new Set([...(base.collections||[]),folder])],folderScopes:{...(base.folderScopes||{})},meta:{...(base.meta||{})}};
    if (!existing) next.folderScopes[folder]='favorites';
    for (const id of ids) {
      const prior=next.meta[id]||{};
      if ((prior.collections||[]).includes(folder)) continue;
      next.meta[id]={...prior,id,collections:[...new Set([...(prior.collections||[]),folder])],updatedAt:Date.now()};
    }
    const saved=JSON.stringify(base)===JSON.stringify(next)?base:await writeMigrationStore(key,next);
    if (!saved?.collections?.includes(folder)||ids.some(id=>!saved.meta?.[id]?.collections?.includes(folder))) throw Error('Folder assignment could not be verified. Later copies remain saved.');
    DS.state.botOrganization=saved;
    return folder;
  }
  DS.copyFavoritesToLater = (entries, options={}) => withMigrationLock(async()=>{
    const name=options.folder==null ? null : migrationFolderName(options.folder);
    const source=new Map();
    for (const entry of entries||[]) if(validMigrationId(entry?.id)) source.set(entry.id.toLowerCase(),entry);
    const ids=[...source.keys()];
    if(!ids.length) throw Error('No verified chatbot IDs selected.');
    const key=DS.LATER_BOTS_KEY||'laterBots', old=await readMigrationStore(key);
    if(old==null && DS.state?.laterBots?.ids?.length) throw Error('Later storage unavailable; retry without overwriting saved bots.');
    if(old!=null && (!Array.isArray(old.ids)||!old.meta||typeof old.meta!=='object')) throw Error('Existing Later store format is not recognized.');
    const base=old||{ids:[],meta:{}}, priorIds=new Set(base.ids), next={...base,ids:[...new Set([...base.ids,...ids])],meta:{...base.meta}};
    const now=Date.now();let added=0,changed=false;
    for(const id of ids){
      const prior=next.meta[id]||{}, incoming=source.get(id)||{};
      // Keep existing personal fields and dates; fill only missing metadata. No DOM objects in storage.
      const meta={...prior,id};
      for(const field of ['name','title','creator','description','image','chatUrl','profileUrl','visibility','createdAt','numMessages','isNSFW','nsfw']){
        const v=incoming[field];if((meta[field]==null||meta[field]===''||(field==='name'&&meta[field]===id))&&(typeof v==='string'||typeof v==='number'||typeof v==='boolean')&&v!=='')meta[field]=v;
      }
      if((!Array.isArray(meta.tags)||!meta.tags.length)&&Array.isArray(incoming.tags))meta.tags=[...new Set(incoming.tags.filter(x=>typeof x==='string'&&x.trim()))].slice(0,80);
      meta.name=meta.name||id;meta.savedAt=meta.savedAt||now;
      if(!priorIds.has(id)){added++;changed=true;}
      if(JSON.stringify(meta)!==JSON.stringify(prior))changed=true;
      next.meta[id]=meta;
    }
    const saved=changed?await writeMigrationStore(key,next):base;
    const savedIds=new Set(saved?.ids||[]);
    if(ids.some(id=>!savedIds.has(id)||!saved.meta?.[id])||base.ids.some(id=>!savedIds.has(id))) throw Error('Later verification failed. No native favorites were changed.');
    DS.state.laterBots=saved;DS.refreshFastLookupCaches?.();DS.markLaterButtonsSavedStateDirty?.();DS.updateLaterBotButtons?.();
    let folder=null;
    if(name) try{folder=await assignMigrationFolder(ids,name);}catch(error){return {count:ids.length,added,folder:null,folderError:String(error?.message||error)};}
    return {count:ids.length,added,folder};
  });
  DS.describeLaterMigration = result => `${result.count.toLocaleString()} verified in Later (${result.added.toLocaleString()} new)${result.folder?' · QoL folder: '+result.folder:''}${result.folderError?' · Folder not verified: '+result.folderError:''}. Native Favorites unchanged.`;

  function cleanText(value) {
    return String(value || "")
      .replace(/\s+/g, " ")
      .trim();
  }

  function getStore() {
    const store = DS.state.laterBots || { ids: [], meta: {} };
    store.ids = Array.isArray(store.ids) ? store.ids : [];
    store.meta = store.meta && typeof store.meta === "object" ? store.meta : {};
    DS.state.laterBots = store;
    return store;
  }


  function getCardCreator(card) {
    const anchor = card?.querySelector?.("a[href*='/creator/']");
    const text = cleanText(anchor?.textContent || "");

    if (text) return text.startsWith("@") ? text : `@${text}`;

    const href = anchor?.getAttribute?.("href") || "";
    const match = href.match(/\/creator\/([^/?#]+)/i);
    return match?.[1] ? `@${decodeURIComponent(match[1])}` : "";
  }

  function getCardDescription(card) {
    const direct = DS.getCardDescriptionText?.(card);
    if (cleanText(direct)) return cleanText(direct);

    const title = cleanText(DS.getCardTitle?.(card));
    const pieces = DS.qsa("p, span", card)
      .map(el => cleanText(el.textContent))
      .filter(Boolean)
      .filter(text => text !== title)
      .filter(text => !/^@/.test(text))
      .filter(text => !/^\d+$/.test(text))
      .filter(text => text.toLowerCase() !== "for you")
      .sort((a, b) => b.length - a.length);

    return pieces.find(text => text.length > 35) || "";
  }

  function makeLaterMeta(card, anchor, id) {
    const base = DS.makeBotMeta?.({ id, card, anchor }) || {};

    return {
      ...base,
      id,
      name: base.name || DS.getCardTitle?.(card) || id,
      image: base.image || DS.getCardImageUrl?.(card) || "",
      creator: base.creator || getCardCreator(card),
      description: getCardDescription(card),
      // Preserve native card tags at the moment the bot enters Later.
      // Existing records are hydrated from the local archive below.
      tags: [...new Set([
        ...(Array.isArray(base.tags) ? base.tags : []),
        ...(DS.getCardTags?.(card) || []),
        ...[...(card?.querySelectorAll?.('[data-testid="CharacterCardTagRow"] button[aria-label]') || [])]
          .map(node => node.getAttribute('aria-label'))
      ].map(value => cleanText(typeof value === 'string' ? value : value?.name || value?.label || ''))
        .filter(value => value && value.length <= 70 && !/^(chat|profile|favorite|save for later|remove later|opened|image-gen)$/i.test(value)))],
      chatUrl: base.chatUrl || (id ? `${location.origin}/chat/${id}` : anchor?.href || ""),
      profileUrl: base.profileUrl || (id ? `${location.origin}/chatbot/${id}` : ""),
      savedAt: Date.now()
    };
  }

  function isSaved(id) {
    if (!id) return false;
    return DS.state.laterBotIdSet?.has(id) || false;
  }

  DS.cardIsSavedForLater = function cardIsSavedForLater(card, anchor) {
    const id = DS.botIdFromHref?.(anchor?.href || card?.querySelector?.("a[href*='/chat/'], a[href*='/chatbot/']")?.href || "") || "";
    return isSaved(id);
  };

  async function toggleLater(card, anchor, button) {
    const id = DS.botIdFromHref?.(anchor?.href || "") || DS.chatIdFromHref(anchor?.href || "");
    if (!id) return;

    const store = getStore();
    const beforeStore = JSON.parse(JSON.stringify(store));

    if (DS.state.laterBotIdSet?.has(id)) {
      store.ids = store.ids.filter(item => item !== id);
      DS.state.laterBotIdSet?.delete(id);
      delete store.meta[id];
      button.dataset.dsSaved = "0";
      button.title = "Save for later";
      button.setAttribute("aria-label", "Save for later");
      DS.setQuickStatus?.("Removed from Later.");
    } else {
      store.ids.push(id);
      DS.state.laterBotIdSet?.add(id);
      store.meta[id] = {
        ...(store.meta[id] || {}),
        ...makeLaterMeta(card, anchor, id)
      };
      button.dataset.dsSaved = "1";
      button.title = "Saved for later";
      button.setAttribute("aria-label", "Saved for later");
      DS.setQuickStatus?.(`Saved for later: ${store.meta[id].name || "bot"}`);

      if (DS.state.settings?.hideLaterBotsFromListings && !DS.isChatListPage?.()) {
        DS.hideCard?.(card, "card:saved for later");
        DS.applyListingAutoFill?.();
      }
    }

    await DS.saveLaterBots?.(store);
    await DS.recordLocalChange?.(`Changed Later list: ${store.meta?.[id]?.name || id}`, { [DS.LATER_BOTS_KEY]: beforeStore }, { [DS.LATER_BOTS_KEY]: JSON.parse(JSON.stringify(DS.state.laterBots || store)) });
    DS.markLaterButtonsSavedStateDirty?.();
    DS.updateLaterBotButtons?.();
    DS.applyCardHiding?.();
  }

  function textLower(value) {
    return cleanText(value).toLowerCase();
  }

  function classIncludes(el, needle) {
    return String(el?.className || "").includes(needle);
  }

  function findFavoriteButton(card) {
    const candidates = [];

    const controls = DS.qsa("button, a, [role='button']", card);
    for (const control of controls) {
      if (control.classList?.contains("ds-later-bot-button")) continue;
      if (control.classList?.contains("ds-card-block-button")) continue;
      if (control.classList?.contains("ds-creator-fav-button")) continue;
      if (control.closest?.("#ds-qol-panel")) continue;

      const aria = textLower(control.getAttribute("aria-label"));
      const title = textLower(control.getAttribute("title"));
      const tooltip = textLower(control.getAttribute("data-tooltip-content"));
      const tooltipWrap = control.closest?.("[data-tooltip-content]");
      const tooltipText = textLower(tooltipWrap?.getAttribute?.("data-tooltip-content"));
      const testId = textLower(control.getAttribute("data-testid"));
      const hasHeart = !!control.querySelector?.(
        "svg.lucide-heart, svg[class*='lucide-heart'], svg[class*='heart'], [data-icon*='heart']"
      );

      if (
        hasHeart ||
        aria.includes("favorite") ||
        aria === "like" ||
        title.includes("favorite") ||
        tooltip.includes("favorite") ||
        tooltip.includes("like") ||
        tooltipText.includes("favorite") ||
        tooltipText.includes("like") ||
        testId.includes("favorite")
      ) {
        candidates.push(control);
      }
    }

    // Some SpicyChat card revisions put the heart SVG inside a generic
    // clickable wrapper with no useful aria-label. Pick up that shape too.
    for (const heart of DS.qsa(
      "svg.lucide-heart, svg[class*='lucide-heart'], svg[class*='heart'], [data-icon*='heart']",
      card
    )) {
      const control = heart.closest?.("button, a, [role='button']");
      if (
        control &&
        !control.classList?.contains("ds-creator-fav-button") &&
        !control.classList?.contains("ds-later-bot-button") &&
        !candidates.includes(control)
      ) {
        candidates.push(control);
      }
    }

    return candidates.sort((a, b) => {
      const ar = a.getBoundingClientRect();
      const br = b.getBoundingClientRect();
      return ar.top - br.top || ar.left - br.left;
    })[0] || null;
  }

  function findTopLeftCardActionsHost(card, favorite) {
    let node = favorite;
    const cardRect = card?.getBoundingClientRect?.();

    for (let i = 0; node && i < 8; i++, node = node.parentElement) {
      if (node === document.body || node.id === "root") break;

      const cls = String(node.className || "");
      const rect = node.getBoundingClientRect?.();
      const isAbsolute = cls.includes("absolute");
      const isTopLeftByClass = cls.includes("left") && (cls.includes("top") || cls.includes("[6px]") || cls.includes("[8px]"));
      const isTopLeftByPosition = cardRect && rect
        ? rect.top <= cardRect.top + 28 && rect.left <= cardRect.left + 50
        : false;
      const hasFavorite = node === favorite || !!node.contains?.(favorite);
      const compactActionHost = !!rect && rect.width <= 180 && rect.height <= 72;

      if (hasFavorite && (isAbsolute || compactActionHost) && (isTopLeftByClass || isTopLeftByPosition)) {
        return node;
      }
    }

    return null;
  }

  function findFavoriteActionItem(host, favorite) {
    if (!host || !favorite) return favorite;

    let node = favorite;
    let child = favorite;

    while (node && node.parentElement && node.parentElement !== host) {
      child = node.parentElement;
      node = node.parentElement;

      if (node === document.body || node.id === "root") break;
    }

    if (child?.parentElement === host) return child;
    if (favorite.parentElement === host) return favorite;

    return favorite.closest?.("[data-tooltip-content]") || favorite.parentElement || favorite;
  }


  function createFallbackActionHost(card) {
    let host = card.querySelector?.(":scope > .ds-card-fallback-actions");
    if (host) return host;

    host = document.createElement("div");
    host.className = "ds-card-fallback-actions ds-card-top-left-actions";
    host.dataset.dsActionHost = "later";

    if (getComputedStyle(card).position === "static") {
      card.style.position = "relative";
    }

    card.insertAdjacentElement("afterbegin", host);
    return host;
  }

  function findButtonHost(card) {
    const favorite = findFavoriteButton(card);

    if (favorite) {
      const host = findTopLeftCardActionsHost(card, favorite);

      if (host) {
        const after = findFavoriteActionItem(host, favorite);
        host.classList.add("ds-card-top-left-actions");
        return { host, after };
      }

      // If SpicyChat uses a compact native favorite wrapper without the old
      // absolute-position classes, keep Later beside that native heart instead
      // of falling back to the opposite side of the card.
      const favoriteItem = favorite.closest?.("[data-tooltip-content]") || favorite;
      const nativeHost = favoriteItem?.parentElement;
      if (nativeHost) {
        const rect = nativeHost.getBoundingClientRect?.();
        const containsTitle = !!nativeHost.querySelector?.("a[aria-label^='chat-with-'][title]");
        const containsCreator = !!nativeHost.querySelector?.("a[href*='/creator/']");
        const compact = !!rect && rect.width <= 220 && rect.height <= 90;

        if (compact && !containsTitle && !containsCreator) {
          nativeHost.classList.add("ds-card-top-left-actions", "ds-card-native-favorite-actions");
          return { host: nativeHost, after: favoriteItem };
        }
      }

      // Do not blindly reuse the favorite button's parent chain here. On
      // SpicyChat's My Creations cards that chain can be the whole
      // title/creator column. Applying ds-card-top-left-actions to that
      // column turns it into an inline flex action row and can visually
      // cover/truncate the character name. If there is no real top-left
      // action host, fall through to the profile action or our dedicated
      // overlay host below.
    }

    const profile = DS.findCardProfileButton?.(card);
    if (profile?.parentElement) {
      profile.parentElement.classList.add("ds-card-top-right-actions");
      return { host: profile.parentElement, after: profile };
    }

    return { host: createFallbackActionHost(card), after: null };
  }

  function makeButton(card, anchor, id) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "ds-later-bot-button";
    button.dataset.dsBotId = id;
    button.dataset.dsSaved = isSaved(id) ? "1" : "0";
    button.title = button.dataset.dsSaved === "1" ? "Saved for later" : "Save for later";
    button.setAttribute("aria-label", button.title);
    button.textContent = "◷";

    button.addEventListener("click", event => {
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation();
      if (laterEnabled()) toggleLater(card, anchor, button);
    }, true);

    return button;
  }

  function syncLaterButton(button, id) {
    const saved = isSaved(id) ? "1" : "0";
    const label = saved === "1" ? "Saved for later" : "Save for later";
    // DOM writes here used to trigger React/MutationObserver work for every
    // unchanged card; attribute writes must be conditional.
    if (button.dataset.dsSaved !== saved) button.dataset.dsSaved = saved;
    if (button.title !== label) button.title = label;
    if (button.getAttribute('aria-label') !== label) button.setAttribute('aria-label', label);
  }

  function updateOneLaterCard(card, anchor) {
    if (!card?.isConnected || !DS.isRecommendationCardRoot?.(card)) return;
    const cached = laterWork.byCard.get(card);
    if (!anchor?.isConnected) anchor = cached?.anchor?.isConnected ? cached.anchor :
      card.querySelector("a[href*='/chat/'], a[href*='/chatbot/']");
    if (!anchor) return;
    const href = anchor.getAttribute('href') || '';
    if (cached?.anchor === anchor && cached.href === href && cached.button?.isConnected &&
        card.contains(cached.button)) {
      syncLaterButton(cached.button, cached.id);
      return;
    }
    const id = DS.botIdFromHref?.(anchor.href || href) || DS.chatIdFromHref(anchor.href || href);
    if (!id) return;
    let button = cached?.button?.isConnected && card.contains(cached.button)
      ? cached.button : card.querySelector('.ds-later-bot-button');
    if (button && button.dataset.dsBotId !== id) {
      laterWork.rendered.delete(button);
      button.remove();
      button = null;
    }
    if (!button) {
      const { host, after } = findButtonHost(card);
      if (!host) return;
      button = makeButton(card, anchor, id);
      if (after?.parentElement === host) after.insertAdjacentElement('afterend', button);
      else host.appendChild(button);
    }
    syncLaterButton(button, id);
    laterWork.byCard.set(card, { anchor, href, id, button });
    laterWork.rendered.add(button);
  }

  // Attribute changes on the Later button itself are deliberately ignored,
  // avoiding self-triggered reconciliation. The parent observer already gates
  // this hook to native card-related mutation batches.
  DS.markLaterButtonDirtyCards = function markLaterButtonDirtyCards(mutations) {
    if (!laterEnabled()) return;
    prepareLaterRoute();
    for (const mutation of mutations || []) {
      if (mutation.type === 'attributes') {
        if (mutation.target?.closest?.('.ds-later-bot-button')) continue;
        if (mutation.attributeName !== 'href' && mutation.attributeName !== 'class') continue;
      }
      const target = mutation.target instanceof Element ? mutation.target : mutation.target?.parentElement;
      const near = target?.closest?.(LATER_CARD_SELECTOR);
      if (near) noteLaterDirtyCard(near);
      if (mutation.type !== 'childList') continue;
      for (const node of [...mutation.addedNodes, ...mutation.removedNodes]) {
        if (!(node instanceof Element)) continue;
        // Our newly inserted button is already in the card cache.
        if (node.matches?.('.ds-later-bot-button')) continue;
        if (!node.isConnected) continue;
        const root = node.closest?.(LATER_CARD_SELECTOR);
        if (root) noteLaterDirtyCard(root);
        else if (node.matches?.(LATER_CARD_SELECTOR)) noteLaterDirtyCard(node);
        else if (node.querySelector?.(LATER_CARD_SELECTOR)) {
          // A new React fragment can contain many listing cards. Queue only
          // the cards in that fragment, not every chat link on the page.
          for (const card of node.querySelectorAll(LATER_CARD_SELECTOR)) noteLaterDirtyCard(card);
        }
      }
    }
  };

  DS.markLaterButtonsSavedStateDirty = function markLaterButtonsSavedStateDirty() {
    if (!laterEnabled()) return;
    laterWork.savedStateDirty = true;
    scheduleLaterWork();
  };

  async function drainLaterWork() {
    if (laterWork.running || !laterEnabled()) return;
    laterWork.running = true;
    const route = location.href, generation = laterWork.generation;
    const perf = DS.state.runtimePerformance || (DS.state.runtimePerformance = {});
    const initialFullScan = laterWork.needsFullScan;
    const trace = DS.isDiagnosticTraceActive?.('normal') ? DS.diagOperationStart?.('later-buttons', 'reconcile-listing', {
      trigger: initialFullScan ? 'route-or-initial-pass' : laterWork.savedStateDirty ? 'storage-change' : 'dom-mutation',
      reason: initialFullScan ? 'initial-listing-cards' : laterWork.savedStateDirty ? 'saved-state-invalidated' : 'changed-listing-cards',
      phase: 'bounded-card-updates',
      parentOperationId: String(DS.state.diagSlowOperationId || '')
    }) : null;
    let processed = 0, skipped = 0, slices = 0, activeMs = 0;
    let activeSliceStart = performance.now(), largestActiveSlice = 0, outcome = 'completed';
    const yieldLaterSlice = async () => {
      const elapsed = Math.max(0, performance.now() - activeSliceStart);
      activeMs += elapsed; largestActiveSlice = Math.max(largestActiveSlice,elapsed);
      slices++;
      await waitForNextTask();
      activeSliceStart = performance.now();
    };
    try {
      // Bounded finite follow-up batches, never a permanent poll or observer.
      // A mounted card or changed save set queues work through existing hooks.
      for (let pass = 0; pass < 6; pass++) {
        if (generation !== laterWork.generation || route !== location.href || !laterEnabled()) return;
        const full = laterWork.needsFullScan;
        const entries = full ? (() => {
          // A listing typically has multiple native links per card. Select
          // actual card roots once, rather than finding each link's card in
          // the hot path. Preserve the legacy fallback for unfamiliar layouts.
          if (DS.isDiscoveryListing?.()) return (DS.collectCards?.() || []).filter(e=>e.card.matches('[data-testid^="DiscoverChatbotCardView-"][role="button"]'));
          const cards = [...document.querySelectorAll(LATER_CARD_SELECTOR)]
            .filter(card => DS.isRecommendationCardRoot?.(card));
          return cards.length ? cards.map(card => ({
            card, anchor: card.querySelector("a[href*='/chat/'], a[href*='/chatbot/']")
          })) : [...document.querySelectorAll("a[href*='/chat/'], a[href*='/chatbot/']")]
            .map(anchor => ({ card: null, anchor }));
        })() : [...laterWork.dirty].filter(card => card?.isConnected).map(card => ({
          card, anchor: DS.getDiscoveryCardEntry?.(card)?.anchor || (laterWork.byCard.get(card)?.anchor?.isConnected ? laterWork.byCard.get(card).anchor :
            card.querySelector("a[href*='/chat/'], a[href*='/chatbot/']"))
        }));
        laterWork.needsFullScan = false;
        laterWork.dirty.clear();
        // A storage sync changes the in-memory Set even when no card mutates.
        const updateAllSaved = laterWork.savedStateDirty;
        laterWork.savedStateDirty = false;
        if (updateAllSaved) {
          const buttons = [...laterWork.rendered];
          let sliceStart = performance.now(), sliceCount = 0;
          for (const button of buttons) {
            if (generation !== laterWork.generation || !laterEnabled()) return;
            if (!button.isConnected) laterWork.rendered.delete(button);
            else syncLaterButton(button, button.dataset.dsBotId || '');
            if (++sliceCount >= 8 || performance.now() - sliceStart >= 4) {
              await yieldLaterSlice(); sliceCount = 0; sliceStart = performance.now();
            }
          }
        }
        let sliceStart = performance.now(), sliceCount = 0;
        const visited = new Set();
        for (const item of entries) {
          if (generation !== laterWork.generation || route !== location.href || !laterEnabled()) return;
          if (full && item.anchor?.closest?.('#ds-favorites-later-panel')) continue;
          const card = item.card || DS.getCardFromChatLink?.(item.anchor);
          if (!card?.isConnected || visited.has(card)) {skipped++; continue;}
          visited.add(card);
          updateOneLaterCard(card,item.anchor);
          processed++;
          if (++sliceCount >= 6 || performance.now() - sliceStart >= 4) {
            await yieldLaterSlice(); sliceCount = 0; sliceStart = performance.now();
          }
        }
        if (!laterWork.needsFullScan && !laterWork.dirty.size && !laterWork.savedStateDirty) break;
      }
      // Removed infinite-scroll cards must not stay strongly referenced by
      // the rendered-button Set for the rest of a long browsing session.
      if (initialFullScan || laterWork.rendered.size > 320) {
        for (const button of laterWork.rendered) {
          if (!button.isConnected) laterWork.rendered.delete(button);
        }
      }
    } catch (error) {
      outcome = 'failed';
      // A card can be unmounted between slices. Never break the native site.
      perf.laterButtonReconcileErrors = (perf.laterButtonReconcileErrors || 0) + 1;
      console.warn('[DragonScript QoL] Later button reconciliation skipped:', error);
    } finally {
      const elapsed = Math.max(0, performance.now() - activeSliceStart);
      activeMs += elapsed; largestActiveSlice = Math.max(largestActiveSlice, elapsed);
      laterWork.running = false;
      perf.laterButtonCardsProcessed = (perf.laterButtonCardsProcessed || 0) + processed;
      perf.laterButtonCardsSkipped = (perf.laterButtonCardsSkipped || 0) + skipped;
      perf.laterButtonYieldSlices = (perf.laterButtonYieldSlices || 0) + slices;
      perf.laterButtonActiveMs = (perf.laterButtonActiveMs || 0) + activeMs;
      perf.laterButtonMaxActiveSliceMs = Math.max(Number(perf.laterButtonMaxActiveSliceMs || 0), largestActiveSlice);
      if (trace) DS.diagOperationEnd?.(trace, {
        outcome, counts: {scanned:processed + skipped,changed:processed,skipped,errors:outcome==='failed' ? 1 : 0},
        meta: {activeMs:Math.round(activeMs),maxActiveSliceMs:Math.round(largestActiveSlice),yieldSlices:slices,
          scanMode:initialFullScan ? 'initial' : 'dirty'}
      });
      if (laterEnabled() && (laterWork.needsFullScan || laterWork.dirty.size || laterWork.savedStateDirty)) scheduleLaterWork();
    }
  }

  DS.removeLaterBotButtons = function removeLaterBotButtons() {
    // Cleanup once per disabled route, not on each slow scheduler pass.
    if (!laterWork.active && laterWork.cleanedRoute === location.href) return;
    laterWork.generation++;
    laterWork.active = false;
    laterWork.cleanedRoute = location.href;
    laterWork.dirty.clear();
    laterWork.rendered.clear();
    laterWork.byCard = new WeakMap();
    laterWork.savedSet = null;
    laterWork.savedStateDirty = false;
    laterWork.needsFullScan = true;
    DS.qsa('.ds-later-bot-button').forEach(button => button.remove());
    DS.qsa('.ds-card-top-left-actions').forEach(host => {
      const containsTitle = !!host.querySelector?.("a[aria-label^='chat-with-'][title]");
      const containsCreator = !!host.querySelector?.("a[href*='/creator/']");
      if (!host.classList?.contains('ds-card-fallback-actions') && containsTitle && containsCreator)
        host.classList.remove('ds-card-top-left-actions');
    });
  };

  DS.updateLaterBotButtons = function updateLaterBotButtons() {
    if (!laterEnabled()) {
      DS.removeLaterBotButtons();
      return;
    }
    prepareLaterRoute();
    laterWork.active = true;
    if (laterWork.savedSet !== DS.state.laterBotIdSet) {
      laterWork.savedSet = DS.state.laterBotIdSet;
      laterWork.savedStateDirty = true;
    }
    // Only changed cards or the initial route scan need work.
    if (laterWork.needsFullScan || laterWork.dirty.size || laterWork.savedStateDirty)
      scheduleLaterWork();
  };
})();

}
// The Later collection is a QoL-owned view. Never run native listing operations
// against its cards or interpret their absence as an unfavorite action.
if (!window.__DSQ_TAB_GATE__?.paused) {
(() => {
  'use strict';
  const DS = window.DragonScriptQoL;
  if (!DS || DS.__favoritesLaterTabLoaded) return;
  DS.__favoritesLaterTabLoaded = true;
  const PANEL_ID = 'ds-favorites-later-panel';
  const STYLE_ID = 'ds-favorites-later-style';
  const PAGE_SIZE = 48;
  const ui = {active: location.hash === '#later', page: 1, search: '', sort: 'newest', folder: 'all',
    tags: '', excludeTags: '', opened: 'all', safety: 'all', selected: new Set(), changing: false,
    lastStore: null, lastRevision: '', applying: false, searchTimer: null, panel: null,
    archiveTags: new Map(), archiveRequested: new Set(), tagAttempted: new Set(), fetchingTags: false, tagStatus: ''};
  const enabled = () => /^\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?favorite-bots\/?$/i.test(DS.normalizedRoutePath?.() || location.pathname) &&
    DS.state?.settings?.enabled !== false && DS.state?.settings?.showLaterFavoritesTab === true;
  DS.isLaterFavoritesTabActive = () => ui.active && enabled() && !!ui.panel?.isConnected && !!ui.panel.childElementCount;
  const text = value => String(value ?? '').replace(/\s+/g,' ').trim();
  const tokens = value => [...new Set(String(value||'').split(/[,\n]/).map(t=>t.trim().toLowerCase()).filter(Boolean))];
  function normalizeTags(raw) {
    if (typeof raw === 'string') return [...new Set(raw.split(/[,\n]/).map(text).filter(Boolean))];
    if (Array.isArray(raw)) return [...new Set(raw.flatMap(t => normalizeTags(typeof t === 'string' ? t : t?.name || t?.label || t?.tag || t?.title || '')).filter(Boolean))];
    return [];
  }
  function archiveTagList(record) {
    return normalizeTags(record?.fields?.tags || record?.tags || record?.current?.fields?.tags || record?.latest?.fields?.tags || []);
  }
  async function hydrateCachedTags(onPage) {
    const ids=onPage.filter(item=>!item.tags.length&&!ui.archiveRequested.has(item.id)).map(item=>item.id);
    if(!ids.length||typeof DS.largeStorageGetRecords!=='function')return;
    ids.forEach(id=>ui.archiveRequested.add(id));
    try {
      const records=await DS.largeStorageGetRecords(DS.BOT_ARCHIVE_KEY || 'botArchive',ids);
      let changed=false;
      for(const id of ids){const tags=archiveTagList(records?.[id]);ui.archiveTags.set(id,tags);if(tags.length)changed=true;}
      if(changed&&ui.active&&enabled())render();
    }catch { /* Cache unavailable: never block the Later page. */ }
  }
  async function fetchMissingTags(onPage) {
    if(ui.fetchingTags||typeof DS.fetchCharacterArchiveData!=='function')return;
    const missing=onPage.filter(item=>!item.tags.length&&!ui.tagAttempted.has(item.id)).slice(0,12);
    if(!missing.length)return;
    ui.fetchingTags=true;ui.tagStatus=`Loading tags: 0/${missing.length}`;
    let index=0,found=0;const updates={};
    const worker=async()=>{
      while(index<missing.length){
        const item=missing[index++];ui.tagAttempted.add(item.id);
        try{
          const detail=await DS.fetchCharacterArchiveData(item.id);
          const tags=normalizeTags(detail?.tags);
          if(tags.length){updates[item.id]=tags;ui.archiveTags.set(item.id,tags);found++;}
        }catch { /* Unavailable/private bots remain unchanged. */ }
        ui.tagStatus=`Loading tags: ${Math.min(index,missing.length)}/${missing.length}`;
        const progress=document.querySelector(`#${PANEL_ID} [data-later-tag-status]`);
        if(progress)progress.textContent=ui.tagStatus;
      }
    };
    try{
      await Promise.all([worker(),worker()]);
      if(Object.keys(updates).length&&typeof DS.saveLaterBots==='function'){
        const store=DS.state.laterBots||{ids:[],meta:{}};
        const currentIds=new Set(store.ids||[]);
        const next={ids:[...(store.ids||[])],meta:{...(store.meta||{})}};
        for(const [id,tags] of Object.entries(updates))if(currentIds.has(id))next.meta[id]={...(next.meta[id]||{}),tags};
        await DS.saveLaterBots(next);
      }
      ui.tagStatus=found?`Found tags for ${found} bot(s).`:'No new tags available for this batch.';
    }finally{ui.fetchingTags=false;if(ui.active&&enabled())render();}
  }
  function safeUrl(raw, fallback='') {
    try {const url=new URL(String(raw||fallback),location.origin); return /^(https?):$/i.test(url.protocol) ? url.href : fallback;}
    catch {return fallback;}
  }
  function entries() {
    const store = DS.state?.laterBots || {ids:[],meta:{}};
    const fav = DS.state?.favoriteBots?.meta || {};
    const org = DS.state?.botOrganization?.meta || {};
    return [...new Set(store.ids||[])].map((id,index)=>{
      const saved=store.meta?.[id]||{}, backup=fav[id]||{}, organized=org[id]||{};
      const folders=normalizeTags(organized.collections||saved.collections||saved.folders).filter(name=>DS.state?.botOrganization?.folderScopes?.[name]!=='chatbots');
      const tags=[...new Set([
        ...normalizeTags(saved.tags),...normalizeTags(saved.tagNames),
        ...normalizeTags(backup.tags),...normalizeTags(ui.archiveTags.get(id)),
        ...normalizeTags(organized.tags)
      ])];
      const isNSFW=typeof saved.nsfw==='boolean'?saved.nsfw:typeof saved.isNSFW==='boolean'?saved.isNSFW:
        typeof backup.nsfw==='boolean'?backup.nsfw:null;
      return {id,index,name:text(saved.name||backup.name||organized.name||id),
        creator:text(saved.creator||backup.creator||organized.creator||''),
        description:text(saved.description||backup.description||organized.description||''),
        image:safeUrl(saved.image||backup.image||organized.image||''),
        chatUrl:safeUrl(saved.chatUrl||backup.chatUrl,`${location.origin}/chat/${encodeURIComponent(id)}`),
        profileUrl:safeUrl(saved.profileUrl||backup.profileUrl,`${location.origin}/chatbot/${encodeURIComponent(id)}`),
        savedAt:Number(saved.savedAt||0),folders,tags,note:text(saved.note||organized.note),isNSFW,
        opened:!!DS.state?.openedChats?.has?.(id),blocked:!!DS.state?.blockedBotIdSet?.has?.(id),
        favorited:!DS.favoritesCollectionLayout?.()&&backup.favoriteMembership==='current'&&!!backup.lastConfirmedFavoriteAt,
        messages:Number(saved.numMessages||saved.num_messages||backup.numMessages||0),
        createdAt:saved.createdAt||backup.createdAt||null};
    });
  }
  function ensureCss() {
    if(document.getElementById(STYLE_ID))return;
    const e=document.createElement('style');e.id=STYLE_ID;e.textContent=`
      /* Preserve native tabs so a Later/Recovered switch cannot strand the page.
         Only hide native controls/cards while our replacement panel exists. */
      html[data-ds-later-active="1"]:has(#${PANEL_ID}) [data-ds-favorites-native-controls="1"],
      html[data-ds-later-active="1"]:has(#${PANEL_ID}) [data-ds-favorites-native-results="1"]{display:none!important}
      html[data-ds-later-active="1"]:has(#${PANEL_ID}) .ds-later-native-pagination{display:none!important}
      :is([data-testid="SearchClientCharacterListing"],[data-testid="SearchClientCharacterListingBody"]) [role="tablist"]:has(#ds-favorites-later-tab){margin-inline-end:12px;}
      :is([data-testid="SearchClientCharacterListing"],[data-testid="SearchClientCharacterListingBody"]) [role="tablist"]:has(#ds-favorites-later-tab)>#ds-favorites-later-tab{padding-inline:10px;white-space:nowrap;}
      [data-testid="SearchClientCharacterListing"] div:has(> [role="tablist"] > #ds-favorites-later-tab) {column-gap:16px!important;flex-wrap:wrap!important;}
      :is([data-testid="SearchClientCharacterListing"],[data-testid="SearchClientCharacterListingBody"]) [role="tablist"]:has(#ds-favorites-later-tab) + [data-testid="AppliedFiltersBarView"]{min-width:160px;}
      @media(max-width:860px){:is([data-testid="SearchClientCharacterListing"],[data-testid="SearchClientCharacterListingBody"]) [role="tablist"]:has(#ds-favorites-later-tab){margin-inline-end:0;}
        :is([data-testid="SearchClientCharacterListing"],[data-testid="SearchClientCharacterListingBody"]) [role="tablist"]:has(#ds-favorites-later-tab){overflow-x:auto;max-width:100%;}
        :is([data-testid="SearchClientCharacterListing"],[data-testid="SearchClientCharacterListingBody"]) [role="tablist"]:has(#ds-favorites-later-tab) + [data-testid="AppliedFiltersBarView"]{flex-basis:100%;min-width:0;margin-left:0;}}

      #${PANEL_ID}{width:100%;min-width:0;box-sizing:border-box;display:block;padding:18px 0 36px;color:inherit}
      #${PANEL_ID}[hidden]{display:none!important}
      #${PANEL_ID} *{box-sizing:border-box}
      #${PANEL_ID} .ds-later-heading{display:flex;align-items:center;gap:14px;flex-wrap:wrap;justify-content:space-between;margin-bottom:18px}
      #${PANEL_ID} h1{font-size:24px;line-height:1.25;font-weight:700;margin:0}
      #${PANEL_ID} .ds-later-intro,#${PANEL_ID} .ds-later-summary{font-size:13px;color:var(--gray-11,#a5a5a5);margin:6px 0 12px}
      #${PANEL_ID} button,#${PANEL_ID} select,#${PANEL_ID} input{font:inherit;color:inherit}
      #${PANEL_ID} button.ds-later-action{background:var(--gray-3,#1c1c1c);border:1px solid var(--gray-6,#484848);border-radius:8px;padding:7px 11px;cursor:pointer}
      #${PANEL_ID} button.ds-later-action:disabled{opacity:.45;cursor:default}
      #${PANEL_ID} .ds-later-tools{display:flex;align-items:center;gap:9px;flex-wrap:wrap;margin:0 0 13px}
      #${PANEL_ID} .ds-later-tools input,#${PANEL_ID} .ds-later-tools select{background:var(--gray-2,#111);border:1px solid var(--gray-6,#444);border-radius:8px;padding:8px;min-height:38px;max-width:100%}
      #${PANEL_ID} .ds-later-search{min-width:210px;flex:2 1 260px}
      #${PANEL_ID} .ds-later-tags{flex:1 1 170px}
      #${PANEL_ID} .ds-later-switch{display:flex;align-items:center;gap:6px;font-size:13px;cursor:pointer}
      #${PANEL_ID} .ds-later-switch input{accent-color:#4195f4}
      #${PANEL_ID} .ds-later-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(174px,1fr));gap:14px}
      #${PANEL_ID} .ds-later-card{min-width:0;position:relative;display:flex;flex-direction:column;border:1px solid var(--gray-5,#363636);border-radius:12px;overflow:hidden;background:var(--gray-2,#151515);content-visibility:auto;contain-intrinsic-size:340px}
      #${PANEL_ID} .ds-later-card[data-selected="1"]{outline:2px solid #a855f7}
      #${PANEL_ID} .ds-later-picture{aspect-ratio:1/1;position:relative;display:block;background:var(--gray-3,#222);overflow:hidden}
      #${PANEL_ID} .ds-later-picture a{display:block;width:100%;height:100%}
      #${PANEL_ID} .ds-later-picture img{display:block;width:100%;height:100%;object-fit:cover;object-position:center}
      #${PANEL_ID} .ds-later-placeholder{display:flex;align-items:center;justify-content:center;width:100%;height:100%;font-size:12px;opacity:.7}
      #${PANEL_ID} .ds-later-select{position:absolute;top:9px;left:9px;width:21px;height:21px;accent-color:#a855f7;z-index:2}
      #${PANEL_ID} .ds-later-card-body{padding:10px;display:flex;flex-direction:column;gap:6px;flex:1;min-width:0}
      #${PANEL_ID} .ds-later-title{font-size:15px;font-weight:650;line-height:1.4;color:inherit;text-decoration:none;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
      #${PANEL_ID} .ds-later-creator{font-size:12px;color:var(--blue-10,#82baff);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
      #${PANEL_ID} .ds-later-desc{font-size:13px;line-height:1.45;opacity:.87;white-space:normal;word-break:break-word;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:3;overflow:hidden}
      #${PANEL_ID}[data-long-descriptions="1"] .ds-later-desc{-webkit-line-clamp:unset;display:block;max-height:none}
      #${PANEL_ID} .ds-later-badges{display:flex;gap:4px;flex-wrap:wrap}
      #${PANEL_ID} .ds-later-badge{font-size:11px;border:1px solid var(--gray-6,#555);border-radius:5px;padding:2px 5px;color:var(--gray-11,#bbb)}
      #${PANEL_ID} .ds-later-card-actions{margin-top:auto;padding-top:8px;display:flex;align-items:center;flex-wrap:wrap;gap:6px}
      #${PANEL_ID} .ds-later-card-actions .ds-later-opened{display:inline-flex;align-items:center;justify-content:center;font-size:11px;border:1px solid var(--gray-6,#555);border-radius:6px;padding:5px 7px;color:var(--gray-11,#bbb);line-height:1.25}
      #${PANEL_ID} .ds-later-card-actions a,#${PANEL_ID} .ds-later-card-actions button{font-size:12px;padding:5px 7px;border:1px solid var(--gray-6,#555);background:transparent;color:inherit;border-radius:6px;text-decoration:none;cursor:pointer}
      #${PANEL_ID} .ds-later-card-actions a:hover,#${PANEL_ID} .ds-later-card-actions button:hover{background:var(--gray-4,#323232)}
      #${PANEL_ID} .ds-later-pager{display:flex;flex-wrap:wrap;align-items:center;justify-content:center;gap:6px;padding:24px 0 10px}
      #${PANEL_ID} .ds-later-pager button[data-current="1"]{background:var(--blue-9,#0066cb);color:#fff;border-color:var(--blue-9,#0066cb)}
      #${PANEL_ID} .ds-later-empty{padding:40px 15px;text-align:center;opacity:.77}
      @media(max-width:640px){#${PANEL_ID} .ds-later-grid{grid-template-columns:repeat(auto-fill,minmax(140px,1fr));gap:9px}}
    `;document.head?.appendChild(e);
  }
  const LISTING_SELECTOR = '[data-testid="SearchClientCharacterListingBody"],[data-testid="SearchClientCharacterListing"]';
  function host() {
    const scope=document.querySelector('[data-testid="FavoritesListingBoundary"]') || document;
    const native=scope.querySelector(LISTING_SELECTOR);
    return native?.parentElement ? {native,parent:native.parentElement} : null;
  }
  // Shared by Later and Recovered. The V2 header owns the native tabs;
  // mark toolbar, filter row and results individually rather than the header.
  function markNativeSections(native) {
    const mark=(node,key)=>{if(node && node.dataset[key]!=='1')node.dataset[key]='1';};
    if(native.closest('[data-testid="FavoriteCollectionsListing"]')) {
      mark(native.querySelector('[data-testid="FilterWrapper"]'),'dsFavoritesNativeControls');
      mark(native.querySelector('[data-testid="FavoritesSelectBar-ResultsRow"]'),'dsFavoritesNativeControls');
      mark(native.querySelector('[data-testid="FavoriteCollectionsChips"]'),'dsFavoritesNativeControls');
      mark(native.querySelector('[data-testid="SearchClientCharacterListingToolbar"]'),'dsFavoritesNativeControls');
      mark(native.querySelector('[data-testid="CharacterListingResults"]'),'dsFavoritesNativeResults');
      const listing=native.closest('[data-testid="FavoriteCollectionsListing"]');
      mark(listing?.querySelector('[data-testid="FavoritesOverCapBanner"]'),'dsFavoritesNativeControls');
      mark(listing?.querySelector('[data-testid="FavoritesSelectBar-FloatingBar"]'),'dsFavoritesNativeControls');
      listing?.querySelector('[data-testid="ListingPagination"]')?.classList.add('ds-later-native-pagination');
      return;
    }
    if(native.matches('[data-testid="SearchClientCharacterListingBody"]')) {
      mark(native.querySelector('[data-testid="SearchClientCharacterListingToolbar"]'),'dsFavoritesNativeControls');
      const filters=native.querySelector('[data-testid="AppliedFiltersBarView"]');
      const row=filters?.parentElement;
      mark(row && !row.querySelector('[role="tablist"]') && !row.matches('[data-testid="ListingHeader"]') ? row : filters,'dsFavoritesNativeControls');
      mark(native.querySelector('[data-testid="CharacterListingResults"]'),'dsFavoritesNativeResults');
      mark(native.querySelector('[data-testid="ListingSpinnerTarget"]'),'dsFavoritesNativeResults');
    } else {
      const rows=native.firstElementChild;
      if(rows?.children?.length>=3){
        const controls=rows.children[0],results=rows.children[rows.children.length-1];
        if(!controls.querySelector('[role="tablist"]'))mark(controls,'dsFavoritesNativeControls');
        if(!results.querySelector('[role="tablist"]'))mark(results,'dsFavoritesNativeResults');
      }
    }
    const pager=native.parentElement?.querySelector(':scope > [data-testid="ListingPagination"]');
    if(pager && !pager.classList.contains('ds-later-native-pagination'))pager.classList.add('ds-later-native-pagination');
  }
  // This navigation is shared by Later, Recovered and the independent collection
  // manager. Each feature removes only its own launcher. Prune the container
  // only when the native-return shortcut is its sole remaining child.
  DS.pruneFavoritesQoLNavigation = () => {
    const nav=document.getElementById('ds-favorites-qol-navigation');
    if(nav&&[...nav.children].every(child=>child.dataset.dsFavoritesNativeBack==='1'))nav.remove();
  };
  // Native collection chips are a separate tab system, not an extension tab bar.
  DS.getFavoritesQoLNavigation = native => {
    if(!native?.closest('[data-testid="FavoriteCollectionsListing"]')) return native?.querySelector('[role="tablist"]')||null;
    const header=native.querySelector('[data-testid="ListingHeader"]');if(!header)return null;
    let nav=header.querySelector('#ds-favorites-qol-navigation');
    if(!nav){nav=document.createElement('nav');nav.id='ds-favorites-qol-navigation';nav.dataset.dsOwned='1';nav.setAttribute('aria-label','QoL Favorites views');nav.style.cssText='display:flex;align-items:center;flex-wrap:wrap;gap:8px;min-width:0;';
      const back=document.createElement('button');back.type='button';back.dataset.dsFavoritesNativeBack='1';back.textContent='Native Favorites / collections';back.style.cssText='padding:7px 10px;border:1px solid currentColor;border-radius:6px;';
      back.addEventListener('click',()=>{DS.closeFullFavorites?.();DS.closeLaterFavoritesTab?.();});nav.append(back);header.prepend(nav);}
    return nav;
  };
  DS.getFavoritesCollectionHost = host;
  DS.markFavoritesCollectionNativeSections = markNativeSections;
  function setActive(value,reset=true,navigate=true) {
    ui.active=!!value&&enabled();if(ui.active&&reset)ui.page=1;
    if(navigate&&enabled()){
      const next=ui.active?'#later':(location.hash==='#later'?'':location.hash);
      if(location.hash!==next)history.pushState(history.state,'',location.pathname+location.search+next);
    }
    if(ui.active)DS.closeFullFavorites?.(); // Closing Recovered must not clear #later.
    if(!ui.active)ui.selected.clear();mount(true);
  }
  const button=(label,action,click)=>{const b=document.createElement('button');b.type='button';b.className='ds-later-action';b.textContent=label;b.dataset.action=action;b.addEventListener('click',click);return b;};
  async function removeSaved(ids) {
    if(!ids.length||ui.changing)return;
    ui.changing=true;
    try{const result=await DS.removeSavedLaterBots(ids);ui.tagStatus=`Removed ${result.removed} from Later. Native Favorites unchanged.`;}
    catch(e){ui.tagStatus=String(e?.message||e);}
    finally{ui.changing=false;if(ui.active)render();}
  }
  function filtered() {
    const all=entries();const search=ui.search.toLowerCase().trim();
    const withTags=tokens(ui.tags),withoutTags=tokens(ui.excludeTags);
    const opts=DS.state?.settings||{};
    const result=all.filter(x=>{
      if((opts.laterPageHideOpenedBots || ui.opened==='unopened')&&x.opened)return false;
      if(ui.opened==='opened'&&!x.opened)return false;
      if(opts.laterPageHideBlockedBots&&x.blocked)return false;
      if(ui.safety==='sfw'&&x.isNSFW===true)return false;
      if(ui.safety==='nsfw'&&x.isNSFW!==true)return false;
      if(ui.folder!=='all'&&(ui.folder==='__none__'?x.folders.length:!x.folders.includes(ui.folder)))return false;
      if(search&&![x.name,x.creator,x.description,x.note,...x.tags,...x.folders].join(' ').toLowerCase().includes(search))return false;
      if(withTags.length&&!withTags.every(t=>x.tags.some(tag=>tag.toLowerCase()===t)))return false;
      if(withoutTags.some(t=>x.tags.some(tag=>tag.toLowerCase()===t)))return false;
      return true;
    });
    const collator=new Intl.Collator(undefined,{sensitivity:'base'});
    if(ui.sort==='name')result.sort((a,b)=>collator.compare(a.name,b.name));
    else if(ui.sort==='creator')result.sort((a,b)=>collator.compare(a.creator,b.creator)||collator.compare(a.name,b.name));
    else if(ui.sort==='oldest')result.sort((a,b)=>(a.savedAt||Number.MAX_SAFE_INTEGER)-(b.savedAt||Number.MAX_SAFE_INTEGER)||a.index-b.index);
    else result.sort((a,b)=>(b.savedAt||0)-(a.savedAt||0)||a.index-b.index);
    return {all,result};
  }
  function addField(parent,kind,label,value,onChange,options=[]) {
    const field=document.createElement(kind);field.setAttribute('aria-label',label);field.value=value;
    if(kind==='input'){field.type='search';field.placeholder=label;field.className=label==='Search Later bots'?'ds-later-search':'ds-later-tags';}
    else for(const [v,title] of options){const o=document.createElement('option');o.value=v;o.textContent=title;field.append(o);}
    field.value=value;
    field.addEventListener(kind==='input'?'input':'change',()=>onChange(field.value,field));
    parent.append(field);return field;
  }
  function render() {
    if(!ui.active||!enabled())return;
    const panel=document.getElementById(PANEL_ID);if(!panel)return;
    const {all,result}=filtered();const count=Math.max(1,Math.ceil(result.length/PAGE_SIZE));
    ui.page=Math.min(Math.max(1,ui.page),count);
    const onPage=result.slice((ui.page-1)*PAGE_SIZE,ui.page*PAGE_SIZE);
    const settings=DS.state?.settings||{};
    panel.dataset.longDescriptions=settings.expandLongCardDescriptions?'1':'0';
    const fragment=document.createDocumentFragment();
    const heading=document.createElement('div');heading.className='ds-later-heading';
    const h=document.createElement('div');const title=document.createElement('h1');title.textContent='Saved for Later';
    const intro=document.createElement('p');intro.className='ds-later-intro';intro.textContent='Your QoL Later collection · independent of SpicyChat Favorites';h.append(title,intro);
    heading.append(h,button('Back to Favorites','back',()=>setActive(false)));fragment.append(heading);
    const tools=document.createElement('div');tools.className='ds-later-tools';
    const quick=(field,property)=>{ui[property]=field;ui.page=1;render();};
    addField(tools,'input','Search Later bots',ui.search,value=>{ui.search=value;ui.page=1;
      clearTimeout(ui.searchTimer);ui.searchTimer=setTimeout(()=>{if(!ui.active)return;const old=document.activeElement;const pos=old?.selectionStart;render();
        const input=document.querySelector(`#${PANEL_ID} .ds-later-search`);input?.focus();if(pos!=null)input?.setSelectionRange(pos,pos);},220);});
    addField(tools,'select','Sort Later bots',ui.sort,value=>quick(value,'sort'),[
      ['newest','Recently added to Later'],['oldest','Oldest added to Later'],['name','Name A-Z'],['creator','Creator A-Z']]);
    const folderOptions=[...new Set([...(DS.state?.botOrganization?.collections||[]).filter(n=>DS.state?.botOrganization?.folderScopes?.[n]!=='chatbots'),...all.flatMap(x=>x.folders)])].sort();
    if(ui.folder!=='all'&&ui.folder!=='__none__'&&!folderOptions.includes(ui.folder))ui.folder='all';
    addField(tools,'select','Folder',ui.folder,value=>quick(value,'folder'),[['all','All folders'],['__none__','No folder'],...folderOptions.map(x=>[x,x])]);
    addField(tools,'select','Opened',ui.opened,value=>quick(value,'opened'),[['all','All opened states'],['unopened','Not opened'],['opened','Already opened']]);
    addField(tools,'select','Content',ui.safety,value=>quick(value,'safety'),[['all','SFW + NSFW'],['sfw','SFW + unknown'],['nsfw','Known NSFW']]);
    fragment.append(tools);
    const tagsRow=document.createElement('div');tagsRow.className='ds-later-tools';
    const textField=(name,key)=>addField(tagsRow,'input',name,ui[key],value=>{ui[key]=value;ui.page=1;clearTimeout(ui.searchTimer);
      ui.searchTimer=setTimeout(()=>{if(!ui.active)return;const pos=document.activeElement?.selectionStart;render();const input=[...panel.querySelectorAll('input')].find(x=>x.getAttribute('aria-label')===name);input?.focus();if(pos!=null)input?.setSelectionRange(pos,pos);},260);});
    textField('Include tags (comma separated)','tags');textField('Exclude tags (comma separated)','excludeTags');
    const enabledOpened=document.createElement('label');enabledOpened.className='ds-later-switch';
    const checkbox=document.createElement('input');checkbox.type='checkbox';checkbox.checked=!!settings.laterPageHideOpenedBots;
    checkbox.addEventListener('change',async()=>{const value=checkbox.checked;settings.laterPageHideOpenedBots=value;
      try {await DS.saveSettingsPatch?.({laterPageHideOpenedBots:value});}catch{} render();});
    enabledOpened.append(checkbox,document.createTextNode('Hide opened on Later only'));tagsRow.append(enabledOpened);fragment.append(tagsRow);
    const actions=document.createElement('div');actions.className='ds-later-tools';
    actions.append(button('Select page','select-page',()=>{for(const x of onPage)ui.selected.add(x.id);render();}),
      button('Select filtered results','select-filtered',()=>{if(confirm(`Select all ${result.length.toLocaleString()} matching Later bots?`)){ui.selected=new Set(result.map(x=>x.id));render();}}),
      button('Clear selection','clear',()=>{ui.selected.clear();render();}));
    const folderAction=button('Add selected to QoL folder…','add-folder',async()=>{
      if(ui.changing||!ui.selected.size)return;
      let folder;try{folder=DS.promptLaterMigrationFolder();}catch(e){ui.tagStatus=e.message;render();return;}
      if(!folder)return;
      const ids=new Set(ui.selected), items=entries().filter(x=>ids.has(x.id));
      if(items.length!==ids.size||!confirm(`Assign ${items.length.toLocaleString()} saved bots to the private QoL folder “${folder}”?`))return;
      ui.changing=true;try{ui.tagStatus=DS.describeLaterMigration(await DS.copyFavoritesToLater(items,{folder}));ui.selected.clear();}catch(e){ui.tagStatus=e.message;}finally{ui.changing=false;if(ui.active)render();}
    });folderAction.disabled=!ui.selected.size||ui.changing;actions.append(folderAction);
    if(DS.state?.settings?.enableFavoritesRecovery===true){
      const transfer=button('Add selected to Favorites…','transfer-favorites',()=>void DS.prepareLaterFavoritesTransfer?.([...ui.selected]).catch(e=>{ui.tagStatus=e.message;render();}));
      transfer.disabled=!ui.selected.size||ui.changing||typeof DS.prepareLaterFavoritesTransfer!=='function';actions.append(transfer);
      const resume=button('Resume Favorites transfer','resume-favorites',()=>void DS.openLaterFavoritesTransfer?.().catch(e=>{ui.tagStatus=e.message;render();}));resume.disabled=ui.changing||typeof DS.openLaterFavoritesTransfer!=='function';actions.append(resume);
      actions.append(button('Recover / migrate Favorites','recover-favorites',()=>DS.openFullFavorites?.()));
    }
    const remove=button(`Remove selected (${ui.selected.size})`,'remove-selected',()=>{
      const ids=[...ui.selected];if(ids.length&&confirm(`Remove ${ids.length} bot(s) from your QoL Later list?\nYour SpicyChat Favorites will not change.`))void removeSaved(ids);
    });remove.disabled=!ui.selected.size||ui.changing;actions.append(remove);
    const missingTags=onPage.filter(item=>!item.tags.length);
    if(missingTags.length&&typeof DS.fetchCharacterArchiveData==='function'){
      const pending=missingTags.filter(item=>!ui.tagAttempted.has(item.id));
      const load=pending.length
        ?button(ui.fetchingTags?'Loading tags…':`Load missing tags (${Math.min(12,pending.length)})`,
          'fetch-tags',()=>void fetchMissingTags(onPage))
        :button('Retry missing tags','retry-tags',()=>{for(const item of missingTags)ui.tagAttempted.delete(item.id);ui.tagStatus='';render();});
      load.disabled=ui.fetchingTags;actions.append(load);
    }
    if(ui.tagStatus){const status=document.createElement('span');status.dataset.laterTagStatus='1';status.className='ds-later-summary';status.textContent=ui.tagStatus;actions.append(status);}
    fragment.append(actions);
    const summary=document.createElement('p');summary.className='ds-later-summary';
    summary.textContent=`${result.length} of ${all.length} Later bots · Page ${ui.page} of ${count} · ${ui.selected.size} selected`;
    fragment.append(summary);
    if(!onPage.length){const empty=document.createElement('div');empty.className='ds-later-empty';empty.textContent=all.length?'No Later bots match your filters.':'No bots saved for Later yet.';fragment.append(empty);}
    const grid=document.createElement('div');grid.className='ds-later-grid';
    for(const [index,item] of onPage.entries()) {
      const card=document.createElement('article');card.className='ds-later-card';card.dataset.selected=ui.selected.has(item.id)?'1':'0';
      card.dataset.dsQolLaterCard='1';
      const picture=document.createElement('div');picture.className='ds-later-picture';
      const mediaLink=document.createElement('a');mediaLink.href=item.chatUrl;mediaLink.title=`Chat with ${item.name}`;
      if(item.image){const img=document.createElement('img');img.src=item.image;img.alt=item.name;
        // First visible row starts immediately; subsequent images can wait for the viewport.
        img.loading=index<8?'eager':'lazy';img.decoding='async';
        if(index<4)img.setAttribute('fetchpriority','high');
        img.addEventListener('error',()=>{img.replaceWith(placeholder());},{once:true});
        mediaLink.append(img);}else mediaLink.append(placeholder());
      function placeholder(){const span=document.createElement('span');span.className='ds-later-placeholder';span.textContent='Image unavailable';return span;}
      picture.append(mediaLink);card.append(picture);
      const check=document.createElement('input');check.type='checkbox';check.className='ds-later-select';check.checked=ui.selected.has(item.id);
      check.setAttribute('aria-label',`Select ${item.name}`);check.addEventListener('change',()=>{
        if(check.checked)ui.selected.add(item.id);else ui.selected.delete(item.id);
        card.dataset.selected=check.checked?'1':'0';
        const removeButton=panel.querySelector('[data-action="remove-selected"]');
        if(removeButton){removeButton.textContent=`Remove selected (${ui.selected.size})`;removeButton.disabled=!ui.selected.size;}
        const line=panel.querySelector('.ds-later-summary');if(line)line.textContent=line.textContent.replace(/\d+ selected/,`${ui.selected.size} selected`);
      });card.append(check);
      const body=document.createElement('div');body.className='ds-later-card-body';
      const a=document.createElement('a');a.className='ds-later-title';a.href=item.chatUrl;a.title=item.name;a.textContent=item.name;body.append(a);
      if(item.creator){const c=document.createElement('span');c.className='ds-later-creator';c.textContent=item.creator;body.append(c);}
      if(item.description||item.note){const d=document.createElement('div');d.className='ds-later-desc';d.textContent=item.description||item.note;d.title=item.description||item.note;body.append(d);}
      const badges=document.createElement('div');badges.className='ds-later-badges';
      const badgesText=[...item.tags.slice(0,15)];if(item.favorited)badgesText.push('Favorite');
      if(item.blocked)badgesText.push('Blocked');if(item.isNSFW===true)badgesText.push('NSFW');
      if(item.messages>0&&settings.showExactMessageCounts)badgesText.push(`${item.messages.toLocaleString()} messages`);
      if(item.createdAt&&settings.showBotCreationDates){const dt=new Date(item.createdAt);if(!Number.isNaN(dt.getTime()))badgesText.push(dt.toLocaleDateString());}
      for(const value of badgesText){const b=document.createElement('span');b.className='ds-later-badge';b.textContent=value;badges.append(b);}
      if(badges.childNodes.length)body.append(badges);
      if(item.folders.length){const fld=document.createElement('div');fld.className='ds-later-summary';fld.textContent=`Folders: ${item.folders.join(', ')}`;body.append(fld);}
      const acts=document.createElement('div');acts.className='ds-later-card-actions';
      const chat=document.createElement('a');chat.href=item.chatUrl;chat.textContent='Chat';
      const profile=document.createElement('a');profile.href=item.profileUrl;profile.textContent='Profile';
      const rm=document.createElement('button');rm.type='button';rm.textContent='Remove Later';
      rm.addEventListener('click',()=>void removeSaved([item.id]));acts.append(chat,profile,rm);
      if(item.opened){const opened=document.createElement('span');opened.className='ds-later-opened';opened.textContent='Opened';acts.append(opened);}
      body.append(acts);card.append(body);grid.append(card);
    }
    fragment.append(grid);
    if(count>1){const nav=document.createElement('nav');nav.className='ds-later-pager';nav.setAttribute('aria-label','Later pages');
      const go=n=>{ui.page=n;render();panel.scrollIntoView({block:'start',behavior:'instant'});};
      const prev=button('‹','prev',()=>go(Math.max(1,ui.page-1)));prev.disabled=ui.page===1;nav.append(prev);
      const buttons=new Set([1,count,ui.page]);for(let offset=-3;offset<=3;offset++)if(ui.page+offset>1&&ui.page+offset<count)buttons.add(ui.page+offset);
      let last=0;for(const p of [...buttons].sort((a,b)=>a-b)){
        if(last&&p-last>1){const ell=document.createElement('span');ell.textContent='…';nav.append(ell);}
        const b=button(String(p),`page-${p}`,()=>go(p));b.dataset.current=p===ui.page?'1':'0';b.setAttribute('aria-current',p===ui.page?'page':'false');nav.append(b);last=p;
      }
      const next=button('›','next',()=>go(Math.min(count,ui.page+1)));next.disabled=ui.page===count;nav.append(next);fragment.append(nav);
    }
    panel.replaceChildren(fragment);
    void hydrateCachedTags(onPage);
    ui.lastStore=DS.state.laterBots;
    ui.lastRevision=`${all.length}|${settings.expandLongCardDescriptions?1:0}|${settings.laterPageHideOpenedBots?1:0}|${settings.laterPageHideBlockedBots?1:0}`;
  }
  function markNativePagination(where) {
    // SpicyChat mounts Favorites pagination NEXT TO the listing, not inside it.
    // Mark only that sibling; the CSS hides it solely while the Later tab is open.
    for(const sibling of [...where.parent.children]){
      if(sibling===where.native||sibling.id===PANEL_ID||sibling.dataset?.dsLaterNativePager==='1')continue;
      const nativeNumbers=sibling.querySelector?.('.ds-pagination-qol-layout');
      const likelyPager=nativeNumbers || (sibling.tagName==='DIV' &&
        sibling.classList.contains('justify-center') &&
        sibling.querySelectorAll('button').length>=2 &&
        !sibling.querySelector('[data-testid="SearchClientCharacterListing"]'));
      if(likelyPager){sibling.classList.add('ds-later-native-pagination');sibling.dataset.dsLaterNativePager='1';}
    }
  }
  function mount(force=false) {
    if(ui.applying)return;
    ui.applying=true;
    try{
      const where=host();
      if(!where||!enabled()){
        document.documentElement.removeAttribute('data-ds-later-active');
        document.getElementById(PANEL_ID)?.remove();ui.panel=null;
        document.getElementById('ds-favorites-later-tab')?.remove();
        DS.pruneFavoritesQoLNavigation();
        ui.active=false;return;
      }
      ensureCss();
      ui.active=location.hash==='#later';
      markNativePagination(where);
      markNativeSections(where.native);
      const tabs=DS.getFavoritesQoLNavigation(where.native);
      let launcher=document.getElementById('ds-favorites-later-tab');
      if(!launcher){
        launcher=document.createElement('a');launcher.id='ds-favorites-later-tab';
        launcher.href=location.pathname+'#later';launcher.setAttribute('role','tab');launcher.className='relative cursor-pointer bg-transparent gap-sm flex flex-shrink-0 items-center justify-center transition-colors duration-200 min-w-10 text-gray-11 no-underline';
        launcher.style.cssText='padding-inline:10px;min-height:36px;white-space:nowrap;';
        launcher.addEventListener('click',e=>{if(e.button!==0||e.ctrlKey||e.metaKey||e.shiftKey||e.altKey)return;e.preventDefault();setActive(true);});
      }
      if(tabs){if(launcher.parentElement!==tabs)tabs.append(launcher);}
      else if(launcher.parentElement!==where.parent)where.native.insertAdjacentElement('beforebegin',launcher);
      if(launcher){
        const label=`Later (${new Set(DS.state?.laterBots?.ids||[]).size})`;
        if(launcher.textContent!==label)launcher.textContent=label;
        const selected=ui.active?'true':'false';
        if(launcher.getAttribute('aria-selected')!==selected)launcher.setAttribute('aria-selected',selected);
      }
      if(!ui.active){document.documentElement.removeAttribute('data-ds-later-active');
        document.getElementById(PANEL_ID)?.remove();ui.panel=null;return;}
      let panel=document.getElementById(PANEL_ID);
      if(!panel||panel.parentElement!==where.parent){panel?.remove();panel=document.createElement('section');panel.id=PANEL_ID;panel.setAttribute('aria-label','Saved for Later');panel.dataset.dsOwned='1';where.native.insertAdjacentElement('afterend',panel);force=true;}
      ui.panel=panel;
      if(force||!panel.childElementCount||ui.lastStore!==DS.state.laterBots||ui.lastRevision!==`${new Set(DS.state?.laterBots?.ids||[]).size}|${DS.state?.settings?.expandLongCardDescriptions?1:0}|${DS.state?.settings?.laterPageHideOpenedBots?1:0}|${DS.state?.settings?.laterPageHideBlockedBots?1:0}`)render();
      if(panel.childElementCount && document.documentElement.dataset.dsLaterActive!=='1')document.documentElement.dataset.dsLaterActive='1';
    }catch(error){
      document.documentElement.removeAttribute('data-ds-later-active');
      document.getElementById(PANEL_ID)?.remove();ui.panel=null;
      console.warn('[SpicyChat QoL] Later view could not mount',error);
    }finally{ui.applying=false;}
  }
  DS.openLaterFavoritesTab=()=>setActive(true);
  DS.closeLaterFavoritesTab=()=>setActive(false);
  DS.refreshFavoritesLaterTab=mount;
  const onRoute=()=>{if(enabled())setActive(location.hash==='#later',false,false);else if(ui.active||document.getElementById(PANEL_ID))mount();};
  window.addEventListener('hashchange',onRoute);
  window.addEventListener('popstate',onRoute);
  document.addEventListener('click',e=>{
    if(!ui.active)return;
    const tab=e.target?.closest?.(':is([data-testid="SearchClientCharacterListing"],[data-testid="SearchClientCharacterListingBody"]) [role="tablist"] [role="tab"]');
    if((tab&&tab.id!=='ds-favorites-later-tab'&&tab.id!=='ds-favorites-full-open')||e.target?.closest?.('[data-testid="FavoriteCollectionsPanelSection-AllFavorites-Button"],[data-testid="FavoriteCollectionsPanelSection-Collection-Button"]'))setActive(false,true,true);
  },true);
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',()=>mount(),{once:true});else mount();
})();
}
