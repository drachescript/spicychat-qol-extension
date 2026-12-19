if (!window.__DSQ_TAB_GATE__?.paused) {
(() => {
  "use strict";

  const DS = window.DragonScriptQoL;
  const ORG_KEY = "personaOrganization";
  const DUPLICATE_DRAFT_KEY = "personaDuplicateDraft";
  const DUPLICATE_SESSION_KEY = "dsPersonaDuplicateDraft";
  const DUPLICATE_MAX_AGE = 10 * 60 * 1000;

  let org = { meta: {}, order: [], customOrder: false, folders: [] };
  let loaded = false;
  let activePersonaMenuId = "";
  let dragPersonaId = "";
  let menuListenerBound = false;
  let activeFolderSelect = null;
  let folderSelectGuardUntil = 0;
  let personaReconcileTimer = 0;
  const PERSONA_UUID = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
  const MENU_TRIGGER = "button[data-testid='MyPersonasCard-MenuButton'], button[data-slot='trigger'][aria-haspopup='true']";
  const NATIVE_CARD = "[data-testid='MyPersonasCard'], div[tabindex='-1'][class*='rounded-large'], div[tabindex='-1']";
  const localPath = () => location.pathname.replace(/^\/[a-z]{2}(?:-[a-z0-9]{2,8})?(?=\/personas(?:\/|$))/i, '');
  function nativeMenus() { return [...document.querySelectorAll('[role="menu"]')].filter(menu => !menu.closest('.ds-persona-menu-group')); }
  const metadataFields = ['alias','title','note'];
  const metadataLimits = Object.freeze({alias:120,title:160,note:10000});
  const notePreviewLimit = 500;
  const fieldSettings={alias:'personaOrgDisplayNames',title:'personaOrgTitles',note:'personaOrgNotes'};
  const enabledOption=(key)=>DS.state?.settings?.[key]!==false;
  const fieldEnabled=key=>enabledOption(fieldSettings[key]);
  const hasFields=()=>metadataFields.some(fieldEnabled);
  const organizerOptions=()=>JSON.stringify(['personaOrgDisplayNames','personaOrgTitles','personaOrgNotes','personaOrgSorting','personaOrgSearch','personaOrgFavorites','personaOrgFolders','personaOrgLibrary','personaOrgDuplicate','personaOrgProfileLinks','personaOrgChatNameMode','personaShowLocalMetaInPicker'].map(k=>DS.state?.settings?.[k]));
  DS.personaOrganizerOptionsSignature=organizerOptions;
  function visibleMetadata(id){const data=metadataFor(id);for(const key of metadataFields)if(!fieldEnabled(key))data[key]='';return data;}
  function visibleSortOptions(){return SORT_OPTIONS.filter(([mode])=>mode==='native'||(enabledOption('personaOrgSorting')&&(!mode.startsWith('alias')||fieldEnabled('alias'))&&(!mode.startsWith('title')||fieldEnabled('title'))&&(mode!=='favorites'||enabledOption('personaOrgFavorites'))));}
  function allowedSort(mode){return visibleSortOptions().some(([key])=>key===mode)?mode:'native';}
  function filterChoices(folders){return [['all','All personas'],...(enabledOption('personaOrgFavorites')?[['favorites','Favorites']]:[]),...(enabledOption('personaOrgFolders')?[['unsorted','Unsorted'],...folders.map(folder=>['folder:'+folder,folder])]:[])];}
  function allowedFilter(mode,folders){return filterChoices(folders).some(([key])=>key===mode)?mode:'all';}
  function hasPickerToolbar(){return enabledOption('personaOrgFavorites')||enabledOption('personaOrgFolders')||enabledOption('personaOrgSorting')||enabledOption('personaOrgSearch');}
  DS.personaPickerToolbarWanted=hasPickerToolbar;
  function showControl(el,show){if(el){if(el.hidden===show)el.hidden=!show;el.classList.toggle('ds-persona-option-hidden',!show);}}

  function metadataFor(id, source=org) {
    const row=source.meta[id]||{};
    return {alias:cleanText(row.alias).slice(0,metadataLimits.alias),title:cleanText(row.title).slice(0,metadataLimits.title),note:String(row.note||'').trim()};
  }

  function cleanText(value) {
    return String(value || "").replace(/\s+/g, " ").trim();
  }

  // Keep long notes fully searchable and editable without duplicating them in every card.
  function notePreview(value) {
    const text=String(value||'');
    return text.length>notePreviewLimit?text.slice(0,notePreviewLimit)+'…':text;
  }

  function folderSelectInteractionActive() {
    if (activeFolderSelect?.isConnected && document.activeElement === activeFolderSelect) return true;
    return Date.now() < folderSelectGuardUntil;
  }

  function holdFolderSelect(select, ms = 900) {
    activeFolderSelect = select || activeFolderSelect;
    folderSelectGuardUntil = Math.max(folderSelectGuardUntil, Date.now() + ms);
  }

  function releaseFolderSelect(select, delay = 80, force = false) {
    setTimeout(() => {
      if (select && activeFolderSelect !== select) return;
      if (!force && document.activeElement === select) return;
      if (activeFolderSelect === select) activeFolderSelect = null;
      folderSelectGuardUntil = force ? Date.now() + 40 : Math.max(folderSelectGuardUntil, Date.now() + 40);
      DS.applyPersonaOrganizer?.();
    }, delay);
  }

  function openPersonaMenuTrigger() {
    return [...document.querySelectorAll(MENU_TRIGGER)]
      .find(trigger => trigger.getAttribute('aria-expanded')==='true' && !!trigger.closest(NATIVE_CARD)
        ?.querySelector("a[aria-label='edit-persona'][href*='/personas/edit/']")) || null;
  }

  function personaNativeMenuOpen() {
    if (openPersonaMenuTrigger()) return true;
    return nativeMenus().some(menu => {
      const rect = menu.getBoundingClientRect?.();
      return !!rect && rect.width > 0 && rect.height > 0 && menuLooksLikePersonaMenu(menu);
    });
  }

  function schedulePersonaReconcile(delay = 140) {
    clearTimeout(personaReconcileTimer);
    personaReconcileTimer = window.setTimeout(() => {
      personaReconcileTimer = 0;
      if (!organizerEnabled() || !isListRoute()) return;
      if (personaNativeMenuOpen() || folderSelectInteractionActive()) {
        if(loaded&&personaNativeMenuOpen())ensurePersonaMenuItems(parseFolders(DS.state.settings||{}));
        schedulePersonaReconcile(420);
        return;
      }
      DS.applyPersonaOrganizer?.();
    }, delay);
  }

  const SORT_OPTIONS = [["native", "SpicyChat order"], ["custom", "Custom order"], ["name", "Name A–Z"], ["name-desc", "Name Z–A"], ["alias", "QoL name A–Z"], ["alias-desc", "QoL name Z–A"], ["title", "Title A–Z"], ["title-desc", "Title Z–A"], ["favorites", "Favorites first"], ["usage-desc", "Observed chats: most"], ["usage-asc", "Observed chats: least"], ["used-recent", "Last observed chat"], ["messages-desc", "Saved messages: most"], ["messages-asc", "Saved messages: least"], ["user-desc", "Saved user messages: most"], ["user-asc", "Saved user messages: least"]];
  const USAGE_MODES = new Set(["usage-desc","usage-asc","used-recent","messages-desc","messages-asc","user-desc","user-asc"]);
  const messageMode=mode=>/^(messages|user)-/.test(mode);
  let usage = new Map(), usageScope = '', usageLoading = false, usageNotice = 'Read saved usage to sort by local chat and message history.';
  function clearUsage(){usage.clear();usageScope='';usageNotice='Read saved usage to sort by local chat and message history.';}
  function usageLabel(v){return v?`${v.count} observed chats${v.messageChats?` · ${v.records.toLocaleString()} saved messages (${v.user.toLocaleString()} user; ${v.messageChats} chats${v.partialChats?', partial histories included':''})`:' · saved message count unknown'}`:'Usage unknown';}
  function usageSort(mode,a,b,nameA,nameB) {
    const nameCmp=(x,y)=>cleanText(x).localeCompare(cleanText(y),undefined,{sensitivity:'base',numeric:true});
    const fallback=nameCmp(nameA,nameB)||String(a.id).localeCompare(String(b.id));
    if(mode==='name'||mode==='name-desc')return (mode==='name-desc'?-1:1)*nameCmp(nameA,nameB)||String(a.id).localeCompare(String(b.id));
    if(mode==='title'||mode==='title-desc')return (mode==='title-desc'?-1:1)*nameCmp(org.meta[a.id]?.title||nameA,org.meta[b.id]?.title||nameB)||fallback;
    if(mode==='alias'||mode==='alias-desc')return (mode==='alias-desc'?-1:1)*nameCmp(org.meta[a.id]?.alias||nameA,org.meta[b.id]?.alias||nameB)||fallback;
    if(!USAGE_MODES.has(mode))return null;
    let av=usage.get(String(a.id).toLowerCase()),bv=usage.get(String(b.id).toLowerCase());
    if(messageMode(mode)){if(!av?.messageChats)av=null;if(!bv?.messageChats)bv=null;}
    if(!av||!bv)return (bv?1:0)-(av?1:0)||fallback;
    const field=mode.startsWith('messages-')?'records':mode.startsWith('user-')?'user':mode==='used-recent'?'at':'count';
    return (mode.endsWith('-asc')?av[field]-bv[field]:bv[field]-av[field])||fallback;
  }
  async function refreshObservedUsage() {
    if(usageLoading||!enabledOption('personaOrgSorting'))return;usageLoading=true;clearUsage();
    const route=location.href;
    try {
      let nativeId=null;
      if(!DS.isNativeAndroidStorage?.()&&DS.readPersonaHistoryAccount){
        nativeId=await DS.readPersonaHistoryAccount({cachedOnly:true});
        // This explicit user action may verify the account once, using the existing reader.
        if(!nativeId&&organizerEnabled()&&location.href===route){try{nativeId=await DS.readPersonaHistoryAccount({cachedOnly:false});}catch{}}
      }
      const account=await DS.readObservedAccountScope?.();
      if(!account?.scope)throw Error('No verified account scope in this tab. Open a chat and try again.');
      const stillCurrent=async()=>organizerEnabled()&&location.href===route&&(await DS.readObservedAccountScope?.())?.scope===account.scope&&(!nativeId||await DS.readPersonaHistoryAccount?.({cachedOnly:true})===nativeId)&&organizerEnabled()&&location.href===route;
      let result=null;
      if(!DS.isNativeAndroidStorage?.()){
        let key=null;
        if(typeof nativeId==='string'&&nativeId&&nativeId.length<=160&&!/[\s\x00-\x1f\x7f]/.test(nativeId)){
          const normalized=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(nativeId)?nativeId.toLowerCase():nativeId;
          const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode('dsq-your-stats-native-account-v1:'+normalized));
          key=Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('');
        }
        if(!await stillCurrent())throw Error('Account or page changed.');
        try{result=await chrome.runtime.sendMessage({type:'DSQ_PERSONA_USAGE',observedScope:account.scope,accountKey:key});}catch{}
      }
      if(result?.ok&&Array.isArray(result.rows)){
        if(!await stillCurrent())throw Error('Account or page changed.');
        usage=new Map(result.rows.map(v=>[v.id,v]));usageScope=account.scope;
        const c=result.coverage||{};
        usageNotice=`${c.savedChats||0} saved chats with message counts · ${c.nativeOnlyChats||0} observation-only chats · ${c.partialChats||0} partial · ${c.conflicts||0} conflicting associations excluded · ${c.unknownChats||0} unknown${c.nativeLimited?' · native observations capped':''}. ${result.savedHistoryRead?'':'Your Stats history not available. '}Saved chat totals, not per-message Persona attribution or lifetime usage.`;
      }else{
        const data=await DS.storageGet?.(['dsqNativePersonaHistoryV1'],{strict:true});
        if(!await stillCurrent())throw Error('Account or page changed.');
        const group=data?.dsqNativePersonaHistoryV1?.accounts?.[account.scope];
        if(!group?.rows)throw Error('No saved Persona history. Import history in Your Stats or enable Remember last Persona per bot.');
        for(const row of Object.values(group.rows)){
          if(!row?.persona||row.conflict||!row.userAt)continue;
          const id=String(row.persona).toLowerCase(),old=usage.get(id)||{count:0,at:0,messageChats:0};
          usage.set(id,{...old,count:old.count+1,at:Math.max(old.at,Number(row.userAt)||0)});
        }
        usageScope=account.scope;usageNotice=`Observed chats only (${usage.size} Personas${group.limited?', history capped':''}); saved message counts unavailable on this device or in this session.`;
      }
    }catch(e){clearUsage();usageNotice=e.message||'Usage unavailable';}
    finally{usageLoading=false;DS.setQuickStatus?.(usageNotice);DS.applyPersonaOrganizer?.();}
  }
  function usageButton(){const b=document.createElement('button');b.type='button';b.className='ds-persona-usage-refresh';b.textContent='Read saved usage';b.title=usageNotice+' An explicit refresh may verify your account once; no history download.';b.addEventListener('click',e=>{e.preventDefault();e.stopPropagation();void refreshObservedUsage();});return b;}
  function configuredFolders(settings) {return [...new Set(String(settings.personaFolders || "").split(/\r?\n|,/).map(cleanText).filter(Boolean))];}
  function parseFolders(settings) {return [...new Set([...configuredFolders(settings),...org.folders,...Object.values(org.meta).map(v=>cleanText(v?.folder)).filter(Boolean)])];}


  function normalizeOrder(value) {
    const seen = new Set();
    const out = [];
    for (const item of Array.isArray(value) ? value : []) {
      const id = cleanText(item);
      if (!id || seen.has(id)) continue;
      seen.add(id);
      out.push(id);
    }
    return out;
  }

  function normalizeOrg(raw) {
    const next = raw && typeof raw === "object" ? raw : {};
    return {
      meta: next.meta && typeof next.meta === "object" ? next.meta : {},
      order: normalizeOrder(next.order),
      customOrder: !!next.customOrder,
      folders: normalizeOrder(next.folders).map(cleanText).filter(Boolean)
    };
  }

  async function ensureLoaded() {
    if (loaded) return;
    const revision = orgRevision;
    const result = await DS.storageGet?.([ORG_KEY],{strict:true});
    if(revision!==orgRevision||!organizerEnabled())return;
    if(!result||typeof result!=="object"||Array.isArray(result))throw Error("Persona organization unavailable");
    org = normalizeOrg(result?.[ORG_KEY]);
    loaded = true;
  }

  function sameSavedValue(a,b){
    if(a===b)return true;
    if(!a||!b||typeof a!=="object"||typeof b!=="object"||Array.isArray(a)!==Array.isArray(b))return false;
    const keys=Object.keys(a);
    return keys.length===Object.keys(b).length&&keys.every(key=>Object.hasOwn(b,key)&&sameSavedValue(a[key],b[key]));
  }
  let orgWrites=Promise.resolve();
  function commitOrg(transform,onError){
    const task=orgWrites.catch(()=>{}).then(()=>{
      const run=async()=>{
        if(!organizerEnabled())throw Error('Persona Organizer disabled');
        const fresh=await DS.storageGet?.([ORG_KEY],{strict:true});
        if(!fresh||typeof fresh!=='object'||Array.isArray(fresh))throw Error('Persona organization unavailable');
        if(fresh[ORG_KEY]!==undefined&&(!fresh[ORG_KEY]||typeof fresh[ORG_KEY]!=='object'||Array.isArray(fresh[ORG_KEY])))throw Error('Invalid Persona organization');
        const next=normalizeOrg(transform(normalizeOrg(fresh[ORG_KEY])));
        if(await DS.storageSet?.({[ORG_KEY]:next},{immediate:true})!==true)throw Error('Persona organization not saved');
        const check=await DS.storageGet?.([ORG_KEY],{strict:true});
        if(!sameSavedValue(check?.[ORG_KEY],next))throw Error('Persona organization changed during save; retry');
        org=next;loaded=true;orgRevision++;return true;
      };
      return navigator.locks?.request?navigator.locks.request('dsq-persona-organizer-write-v1',run):run();
    });orgWrites=task;return task.catch(e=>{const message=e.message||'Could not save Persona organization';onError?.(message);DS.setQuickStatus?.(message);return false;});
  }
  function patchPersona(id,transform){return commitOrg(current=>({...current,meta:{...current.meta,[id]:{...(current.meta[id]||{}),...transform(current.meta[id]||{})}}}));}

  function storageRemove(keys) {
    return new Promise(resolve => {
      try {
        chrome.storage.local.remove(keys, () => resolve());
      } catch {
        resolve();
      }
    });
  }

  function personaId(link) {
    const id=String(link?.href || "").match(/\/personas\/edit\/([^/?#]+)/i)?.[1] || "";
    return PERSONA_UUID.test(id)?id.toLowerCase():"";
  }

  function findCard(link) {
    return link?.closest?.("[data-testid='MyPersonasCard']") || link?.closest?.("div[tabindex='-1'][class*='rounded-large']") ||
      link?.closest?.("div[tabindex='-1']") ||
      link?.closest?.("div[class*='rounded-large']") ||
      null;
  }

  function entryFor(link, index) {
    const id = personaId(link);
    const card = findCard(link);
    if (!id || !card) return null;
    const name = cleanText(card.querySelector("[data-testid='PersonaName'] > span:first-child:not(.ds-persona-alias)")?.textContent || card.querySelector("img[alt]")?.alt || card.querySelector("span.font-bold")?.textContent || id);
    if (!card.dataset.dsPersonaOriginalIndex) card.dataset.dsPersonaOriginalIndex = String(index);
    return { id, name, card, target: card, parent: card.parentElement };
  }

  function entriesOnPage() {
    return [...document.querySelectorAll("a[aria-label='edit-persona'][href*='/personas/edit/']")]
      .map((link, index) => entryFor(link, index))
      .filter(Boolean);
  }

  function fillSelect(select, options, selected) {
    if(select.options.length===options.length&&options.every(([value,label],i)=>select.options[i].value===value&&select.options[i].textContent===label)){
      const value=options.some(([v])=>v===selected)?selected:options[0]?.[0]||"";if(select.value!==value)select.value=value;return;
    }
    select.replaceChildren();
    for (const [value, label] of options) {
      const option = document.createElement("option");
      option.value = value;
      option.textContent = label;
      select.appendChild(option);
    }
    select.value = options.some(([value]) => value === selected) ? selected : options[0]?.[0] || "";
  }

  let orderUpdating=false;
  async function ensureOrder(entries) {
    if(orderUpdating)return;
    const ids=entries.map(entry=>entry.id),known=new Set(org.order);
    if(ids.some(id=>!known.has(id))){orderUpdating=true;try{await commitOrg(current=>({...current,order:normalizeOrder([...current.order,...ids])}));}finally{orderUpdating=false;}}
  }

  let rankSource=null,rankSize=-1,rankMap=new Map();
  function rankFor(id) {
    if(rankSource!==org.order||rankSize!==org.order.length){rankSource=org.order;rankSize=org.order.length;rankMap=new Map(org.order.map((value,index)=>[String(value),index]));}
    return rankMap.get(String(id||""))??Number.MAX_SAFE_INTEGER;
  }

  function currentPageOrderedIds(entries = entriesOnPage()) {
    return [...entries]
      .sort((a, b) => rankFor(a.id) - rankFor(b.id) || Number(a.card.dataset.dsPersonaOriginalIndex || 0) - Number(b.card.dataset.dsPersonaOriginalIndex || 0))
      .map(entry => entry.id);
  }

  async function setCustomOrder(pageIds) {
    const pageSet = new Set(pageIds);
    DS.state.personaOrgSort = "custom";
    await commitOrg(current=>({...current,order:[...pageIds,...current.order.filter(id=>!pageSet.has(id))],customOrder:true}));
    DS.applyPersonaOrganizer?.();
  }

  async function movePersona(id, delta) {
    const entries = entriesOnPage();
    const ids = currentPageOrderedIds(entries);
    const index = ids.indexOf(id);
    if (index < 0) return;
    const target = Math.max(0, Math.min(ids.length - 1, index + delta));
    if (target === index) return;
    ids.splice(index, 1);
    ids.splice(target, 0, id);
    await setCustomOrder(ids);
  }

  async function placePersonaAround(sourceId, targetId, after) {
    if (!sourceId || !targetId || sourceId === targetId) return;
    const ids = currentPageOrderedIds();
    const sourceIndex = ids.indexOf(sourceId);
    const targetIndex = ids.indexOf(targetId);
    if (sourceIndex < 0 || targetIndex < 0) return;

    ids.splice(sourceIndex, 1);
    let insertAt = ids.indexOf(targetId);
    if (insertAt < 0) return;
    if (after) insertAt += 1;
    ids.splice(insertAt, 0, sourceId);
    await setCustomOrder(ids);
  }

  function personaDescription(persona) {
    return String(
      persona?.description ||
      persona?.highlights ||
      persona?.highlight ||
      persona?.backstory ||
      persona?.background ||
      ""
    ).trim();
  }

  function sourcePersonaForEntry(entry) {
    const saved = (DS.state.savedPersonas || []).find(persona => String(persona?.id || "") === entry.id);
    const description = String(
      personaDescription(saved) ||
      DS.getPersonaDescriptionFromCard?.(entry.card) ||
      entry.card.querySelector("span.line-clamp-3, span[class*='line-clamp-3']")?.textContent ||
      ""
    ).trim();
    const avatar = String(
      saved?.avatar ||
      entry.card.querySelector("a[aria-label='edit-persona'] img[src]")?.src ||
      entry.card.querySelector("img[alt][src]")?.src ||
      ""
    );
    return {
      id: entry.id,
      name: cleanText(saved?.name || entry.name),
      description,
      avatar,
      avatarDataUrl: String(saved?.avatarDataUrl || ""),
      pinnedLocalCopy: !!saved?.pinnedLocalCopy
    };
  }

  // The lazy loader guarantees this shared reader before the organizer.
  const captureAvatarDataUrl = (...args) => DS.personaReader.captureAvatarDataUrl(...args);
  const enrichPersonaFromEditPage = (...args) => DS.personaReader.enrichPersonaFromEditPage(...args);

  async function refreshIncompletePersonaCopies(button = null) {
    const current = DS.cleanPersonas?.(DS.state.savedPersonas || []) || [];
    const incomplete = current.filter(persona => {
      const text = personaDescription(persona);
      const avatarLocal = String(persona?.avatarDataUrl || "").startsWith("data:image/");
      return !!String(persona?.id || "").trim() && (!text || !avatarLocal);
    });
    if (!incomplete.length) {
      DS.setQuickStatus?.("All saved Persona copies already contain local text and avatar data where available.");
      return 0;
    }

    let updated = [...current];
    let improved = 0;
    for (let i = 0; i < incomplete.length; i += 1) {
      const persona = incomplete[i];
      if (button) button.textContent = `Refreshing ${i + 1}/${incomplete.length}...`;
      const enriched = await enrichPersonaFromEditPage(persona);
      const beforeText = personaDescription(persona);
      const beforeAvatar = String(persona?.avatarDataUrl || "");
      const afterText = enriched.source === "/personas/edit" ? String(enriched.highlights ?? "") : beforeText;
      const afterAvatar = String(enriched?.avatarDataUrl || "");
      if ((!beforeText && afterText) || (!beforeAvatar && afterAvatar)) improved += 1;
      updated = updated.map(item => String(item?.id || "") === String(persona.id || "")
        ? {
            ...item,
            ...enriched,
            description: afterText,
            highlights: afterText,
            avatarDataUrl: enriched.source === "/personas/edit" ? afterAvatar : beforeAvatar,
            pinnedLocalCopy: item.pinnedLocalCopy !== false,
            localSavedAt: Number(item.localSavedAt) || Date.now(),
            localCopyVersion: Math.max(5, Number(item.localCopyVersion) || 0),
            updatedAt: Date.now()
          }
        : item);
    }
    await DS.savePersonas?.(DS.cleanPersonas?.(updated) || updated);
    DS.setQuickStatus?.(`Persona refresh finished: ${improved} of ${incomplete.length} incomplete cop${incomplete.length === 1 ? "y" : "ies"} gained missing local data. Rendered helper pages are used when SpicyChat does not expose the edit form in raw HTML.`);
    return improved;
  }

  async function saveLocalCopy(entry) {
    if(!enabledOption("personaOrgLibrary"))return;
    let source = sourcePersonaForEntry(entry);
    source = await enrichPersonaFromEditPage(source);
    const existing = (DS.state.savedPersonas || []).find(persona => String(persona?.id || "") === entry.id) || {};
    let avatarDataUrl = String(source.source === "/personas/edit" ? source.avatarDataUrl || "" : source.avatarDataUrl || existing.avatarDataUrl || "");
    if (!avatarDataUrl && source.avatar) avatarDataUrl = await captureAvatarDataUrl(source.avatar);

    const next = DS.cleanPersonas?.([
      ...(DS.state.savedPersonas || []).filter(persona => String(persona?.id || "") !== entry.id),
      {
        ...existing,
        ...source,
        description: String(source.highlights ?? source.description ?? personaDescription(source)),
        highlights: String(source.highlights ?? source.description ?? personaDescription(source)),
        avatarDataUrl,
        pinnedLocalCopy: true,
        localSavedAt: Date.now(),
        localCopyVersion: 5,
        capturedFields: {
          name: !!source.name,
          text: !!personaDescription(source),
          avatarLocal: !!avatarDataUrl,
          avatarUrl: !!source.avatar
        },
        updatedAt: Date.now()
      }
    ]) || [];
    await DS.savePersonas?.(next);
    DS.setQuickStatus?.(avatarDataUrl
      ? `Saved local copy of ${source.name}, including its profile picture.`
      : (source.avatar
          ? `Saved local copy of ${source.name}. The avatar is stored as its current URL only.`
          : `Saved local copy of ${source.name}. No avatar image was available to store.`));
    DS.applyPersonaOrganizer?.();
  }

  function copyName(name) {
    const base = cleanText(name) || "Persona";
    const suffix = " Copy";
    const max = 20;
    if ((base + suffix).length <= max) return base + suffix;
    return `${base.slice(0, Math.max(1, max - suffix.length)).trim()}${suffix}`.slice(0, max);
  }

  async function startDuplicate(entry) {
    if(!enabledOption("personaOrgDuplicate"))return;
    let source = sourcePersonaForEntry(entry);
    source = await enrichPersonaFromEditPage(source);
    // Cache the image before navigating when CORS/storage allows it. The older
    // duplicate flow fetched only after the create page opened, so an expiring
    // CDN URL or a page transition could make picture copying unnecessarily
    // flaky even though the source card still had the image loaded.
    let avatarDataUrl = source.avatarDataUrl || "";
    if (!avatarDataUrl && source.avatar) {
      avatarDataUrl = await captureAvatarDataUrl(source.avatar);
    }

    const draft = {
      sourceId: source.id,
      sourceName: source.name,
      name: copyName(source.name),
      highlights: String(source.highlights ?? source.description ?? ""),
      avatar: source.avatar,
      avatarDataUrl,
      lorebookAttachment: source.lorebookAttachment,
      rulebookAttachment: source.rulebookAttachment,
      mode: "duplicate",
      createdAt: Date.now()
    };

    await DS.storageSet?.({ [DUPLICATE_DRAFT_KEY]: draft });
    location.assign(`/personas/create?dsDuplicate=${encodeURIComponent(source.id)}`);
  }

  async function startRestore(persona) {
    if (!persona) return;
    persona = await enrichPersonaFromEditPage(persona);
    const draft = {
      sourceId: String(persona.id || "local"),
      sourceName: cleanText(persona.name || "Persona"),
      name: cleanText(persona.name || "Persona").slice(0, 20),
      highlights: String(persona.highlights ?? persona.description ?? personaDescription(persona)),
      avatar: String(persona.avatar || ""),
      avatarDataUrl: String(persona.avatarDataUrl || ""),
      lorebookAttachment: persona.lorebookAttachment,
      rulebookAttachment: persona.rulebookAttachment,
      mode: "restore",
      createdAt: Date.now()
    };
    try { sessionStorage.setItem(DUPLICATE_SESSION_KEY, JSON.stringify(draft)); } catch {}
    await DS.storageSet?.({ [DUPLICATE_DRAFT_KEY]: draft });
    location.assign(`/personas/create?dsDuplicate=${encodeURIComponent(draft.sourceId)}&dsRestore=1`);
  }

  function setNativeValue(field, value) {
    if (!field) return;
    const proto = field instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(proto, "value")?.set;
    try {
      setter?.call(field, String(value ?? ""));
    } catch {
      field.value = String(value ?? "");
    }
    field.dispatchEvent(new Event("input", { bubbles: true }));
    field.dispatchEvent(new Event("change", { bubbles: true }));
    field.dispatchEvent(new Event("blur", { bubbles: true }));
  }

  function duplicateNoticeHost(form) {
    return form?.querySelector("[data-testid='personaImageUploadFormField']") || form?.firstElementChild || form;
  }

  function setDuplicateNotice(form, text, state = "info") {
    if (!form) return null;
    let notice = document.getElementById("ds-persona-duplicate-notice");
    if (!notice) {
      notice = document.createElement("div");
      notice.id = "ds-persona-duplicate-notice";
      notice.className = "ds-persona-duplicate-notice";
      duplicateNoticeHost(form)?.before(notice);
    }
    notice.dataset.state = state;
    notice.textContent = text;
    return notice;
  }

  async function tryCopyAvatar(form, draft) {
    const sources = [draft?.avatarDataUrl, draft?.avatar].map(value => String(value || "").trim()).filter(Boolean);
    if (!sources.length) return { ok: false, reason: "No saved avatar was available." };

    const input = form?.querySelector("input[type='file'][data-testid='AvatarCreateUploadInput'], input#image-picker[type='file'], input[type='file'][accept*='image']");
    if (!input) return { ok: false, reason: "Avatar upload control was not found." };

    const previewRoot = input.closest?.("[data-testid='personaImageUploadFormField']") || input.parentElement || form;
    const previewBefore = [...previewRoot.querySelectorAll("img[src]")].map(img => img.currentSrc || img.src).join("|");
    const hadPreviewImage = !!previewBefore;
    let lastError = "avatar fetch failed";

    for (const src of sources) {
      try {
        // Older local copies may contain only SpicyChat's CDN URL. Reuse the
        // background-assisted capture path so restore is not dependent on the
        // page's CORS access to that old image URL.
        const restorableSrc = src.startsWith("data:") ? src : (await captureAvatarDataUrl(src) || src);
        const response = await fetch(restorableSrc, { credentials: "omit", cache: "no-store", mode: restorableSrc.startsWith("data:") ? "same-origin" : "cors" });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const blob = await response.blob();
        if (!blob.size) throw new Error("empty image");

        const ext = blob.type.includes("png") ? "png" : blob.type.includes("webp") ? "webp" : "jpg";
        const file = new File([blob], `persona-restore.${ext}`, { type: blob.type || "image/jpeg" });
        const transfer = new DataTransfer();
        transfer.items.add(file);
        input.files = transfer.files;
        input.dispatchEvent(new Event("input", { bubbles: true }));
        input.dispatchEvent(new Event("change", { bubbles: true }));

        const verified = await new Promise(resolve => {
          const started = Date.now();
          const expectedSize = file.size;
          const check = () => {
            const selectedFile = input.files?.[0] || null;
            const hasExpectedFile = !!selectedFile && (!expectedSize || selectedFile.size === expectedSize);
            const previewNow = [...previewRoot.querySelectorAll("img[src]")].map(img => img.currentSrc || img.src).join("|");
            const previewChanged = !!previewNow && previewNow !== previewBefore;
            // React can take a moment to swap the preview. Keeping the exact File in
            // the live upload input is also a valid handoff even if the old preview
            // remains visible briefly. Require it to survive for a short grace period
            // rather than immediately claiming success after assigning input.files.
            if (previewChanged) return resolve(true);
            if (hasExpectedFile && Date.now() - started >= 350) return resolve(true);
            if (!hadPreviewImage && hasExpectedFile) return resolve(true);
            if (Date.now() - started >= 2200) return resolve(false);
            setTimeout(check, 80);
          };
          check();
        });
        if (verified) return { ok: true, source: restorableSrc.startsWith("data:") ? "local" : "url" };
        lastError = "SpicyChat did not keep the selected avatar file.";
      } catch (error) {
        lastError = error?.message || "avatar fetch failed";
      }
    }

    return { ok: false, reason: lastError };
  }

  async function applyDuplicateDraft() {
    if (location.pathname !== "/personas/create") return;
    if (DS.state.personaDuplicateApplying) return;

    const params = new URLSearchParams(location.search);
    if (!params.has("dsDuplicate")) return;

    DS.state.personaDuplicateApplying = true;
    try {
      const result = await DS.storageGet?.([DUPLICATE_DRAFT_KEY]);
      let sessionDraft = null;
      try { sessionDraft = JSON.parse(sessionStorage.getItem(DUPLICATE_SESSION_KEY) || "null"); } catch {}
      const draft = result?.[DUPLICATE_DRAFT_KEY] || sessionDraft;
      if (!draft || Date.now() - Number(draft.createdAt || 0) > DUPLICATE_MAX_AGE) {
        setDuplicateNotice(document.querySelector('[data-testid="PersonaForm-Form"]') || document.querySelector("form"), "QoL duplicate data expired. Open the source persona and choose Duplicate again.", "warning");
        await storageRemove([DUPLICATE_DRAFT_KEY]);
        try { sessionStorage.removeItem(DUPLICATE_SESSION_KEY); } catch {}
        return;
      }

      const form = document.querySelector('[data-testid="PersonaForm-Form"]') || document.querySelector("form");
      const name = form?.querySelector("input[name='name']");
      const highlights = form?.querySelector("textarea[data-testid='PersonaForm-HighlightsInput'],textarea[name='highlights']");
      if (!form || !name || !highlights) return;
      if (form.dataset.dsPersonaDuplicateApplied === "1") return;

      const draftText = String(draft.highlights ?? "");
      const nativeLimit = highlights.maxLength > 0 ? highlights.maxLength : 2000;
      if (draftText.length > nativeLimit) {
        setDuplicateNotice(form, `Saved Highlights exceed the current editor limit (${nativeLimit}). The original copy is preserved; no text was truncated or filled.`, "warning");
        return;
      }
      form.dataset.dsPersonaDuplicateApplied = "1";
      setNativeValue(name, String(draft.name || "").slice(0, 20));
      setNativeValue(highlights, draftText);
      const actionWord = draft.mode === "restore" ? "Restoring" : "Duplicating";
      setDuplicateNotice(form, `${actionWord} ${draft.sourceName || "persona"} — review the copy before pressing Create Persona.`, "info");

      const avatarResult = await tryCopyAvatar(form, draft);
      const attachmentReminder = ["lorebook", "rulebook"].map(kind => draft[`${kind}Attachment`]?.status === "attached" ? ` Reattach the Persona ${kind} manually: ${draft[`${kind}Attachment`].name || "saved attachment"}.` : "").join("");
      if (avatarResult.ok) {
        setDuplicateNotice(form, `${actionWord} ${draft.sourceName || "persona"}. Saved text was filled and the avatar file was attached; review everything before creating it.${attachmentReminder}`, "success");
      } else {
        const avatarDetail = draft.avatarDataUrl ? "A local avatar copy exists, but SpicyChat did not accept it automatically." : (draft.avatar ? "Only the old avatar URL was available and it could not be restored." : "No saved avatar was available.");
        setDuplicateNotice(form, `${actionWord} ${draft.sourceName || "persona"}. Saved text was filled. ${avatarDetail} Upload the picture manually if needed.${attachmentReminder}`, "warning");
      }

      await storageRemove([DUPLICATE_DRAFT_KEY]);
      try { sessionStorage.removeItem(DUPLICATE_SESSION_KEY); } catch {}
      try {
        const cleanUrl = new URL(location.href);
        cleanUrl.searchParams.delete("dsDuplicate");
        history.replaceState(history.state, "", cleanUrl.pathname + cleanUrl.search + cleanUrl.hash);
      } catch {}
    } finally {
      DS.state.personaDuplicateApplying = false;
    }
  }

  // Native name and highlights remain in the DOM for identity/backup readers.
  // The alias is presentation only; title replaces the collapsed preview.
  function paintIdentity(root, id, picker=false) {
    const data=visibleMetadata(id);
    const nativeName=picker?root.querySelector('[data-testid="PersonaCard-Name"]'):root.querySelector('[data-testid="PersonaName"] > span:first-child:not(.ds-persona-alias)');
    const description=root.querySelector('[data-testid="PersonaCard-Highlights"], span.line-clamp-3, span[class*="line-clamp-3"]');
    let alias=root.querySelector('.ds-persona-alias');
    if(nativeName&&data.alias){
      if(!alias){alias=document.createElement('span');alias.className='ds-persona-alias';alias.dataset.dsOwned='1';}
      if(alias.textContent!==data.alias)alias.textContent=data.alias;
      alias.title='Chat name: '+cleanText(nativeName.textContent);
      if(alias.previousElementSibling!==nativeName)nativeName.after(alias);
      nativeName.classList.add('ds-persona-native-name-hidden');
    }else{alias?.remove();root.querySelectorAll('.ds-persona-native-name-hidden').forEach(el=>el.classList.remove('ds-persona-native-name-hidden'));}
    if(description)description.classList.remove('ds-persona-title-preview');
    return {data,nativeName,description};
  }
  function clearIdentity(root=document){
    root.querySelectorAll('.ds-persona-alias').forEach(el=>el.remove());
    root.querySelectorAll('.ds-persona-native-name-hidden,.ds-persona-title-preview').forEach(el=>el.classList.remove('ds-persona-native-name-hidden','ds-persona-title-preview'));
  }
  function updateLocalNote(entry) {
    const footer=entry.card.querySelector('[data-testid="CardFooter"]') || [...entry.card.children].reverse().find(el=>!el.classList.contains('ds-persona-org-actions'));
    const host=footer?.querySelector(':scope > div')||footer||entry.card;
    const {data,nativeName,description}=paintIdentity(entry.card,entry.id);
    let el=entry.card.querySelector('.ds-persona-local-note');
    if(!el){el=document.createElement('div');el.className='ds-persona-local-note ds-persona-details';el.dataset.dsOwned='1';}
    if(el.parentElement!==host)host.append(el);
    let title=entry.card.querySelector('.ds-persona-title');
    if(data.title){if(!title){title=document.createElement('span');title.className='ds-persona-title';title.dataset.dsOwned='1';}if(title.textContent!==data.title)title.textContent=data.title;title.title=data.title;if(description?.parentElement===host){if(title.nextElementSibling!==description)host.insertBefore(title,description);}else if(title.parentElement!==host)host.append(title);}
    else title?.remove();
    const showUsage=enabledOption("personaOrgSorting")&&!!usageScope&&USAGE_MODES.has(DS.state.personaOrgSort);
    const observed=showUsage?usage.get(String(entry.id).toLowerCase()):null;
    const details=[data.alias?['Chat name',entry.name]:null,data.note?['Notes',notePreview(data.note)]:null,showUsage?['Usage',usageLabel(observed)]:null].filter(Boolean);
    const signature=JSON.stringify(details);
    if(el.dataset.signature!==signature){el.replaceChildren();for(const [key,val] of details){const line=document.createElement('div');line.className='ds-persona-detail-line';line.textContent=key+': '+val;line.title=val;el.append(line);}el.dataset.signature=signature;}
    let edit=entry.card.querySelector('.ds-persona-metadata-edit');
    if(!edit){edit=document.createElement('button');edit.type='button';edit.className='ds-persona-metadata-edit';edit.dataset.dsOwned='1';edit.textContent='QoL details';edit.addEventListener('click',event=>{event.preventDefault();event.stopPropagation();const current=entriesOnPage().find(v=>v.card===entry.card);if(current)openMetadataDialog(current.id,current.name);});}
    if(edit.parentElement!==host)host.append(edit);
    showControl(edit,hasFields());
    let view=entry.card.querySelector('.ds-persona-history-link');
    if(DS.state.settings.enablePersonaChatHistory===true&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(entry.id)){
      if(!view){view=document.createElement('a');view.className='ds-persona-history-link';view.dataset.dsOwned='1';view.textContent='View conversations';view.addEventListener('click',event=>event.stopPropagation());}
      const url='/chats#dsq-persona-history='+entry.id.toLowerCase();if(view.getAttribute('href')!==url)view.href=url;
      if(view.parentElement!==host)host.append(view);
    }else view?.remove();
    el.hidden=!details.length;
  }

  function bindDragTarget(entry) {
    if (entry.card.dataset.dsPersonaDropBound === "1") return;
    entry.card.dataset.dsPersonaDropBound = "1";

    entry.card.addEventListener("dragover", event => {
      if (!enabledOption("personaOrgSorting") || !dragPersonaId || dragPersonaId === entry.id) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = "move";
      entry.card.classList.add("ds-persona-drop-target");
    });

    entry.card.addEventListener("dragleave", () => entry.card.classList.remove("ds-persona-drop-target"));

    entry.card.addEventListener("drop", async event => {
      if (!enabledOption("personaOrgSorting") || !dragPersonaId || dragPersonaId === entry.id) return;
      event.preventDefault();
      entry.card.classList.remove("ds-persona-drop-target");
      const rect = entry.card.getBoundingClientRect();
      const after = event.clientY > rect.top + rect.height / 2 || event.clientX > rect.left + rect.width / 2;
      const sourceId = dragPersonaId;
      dragPersonaId = "";
      await placePersonaAround(sourceId, entry.id, after);
    });
  }

  function ensureCardControls(entry, folders) {
    let bar = entry.card.querySelector(":scope > .ds-persona-org-actions");
    if (!bar) {
      bar = document.createElement("div");
      bar.className = "ds-persona-org-actions";

      const star = document.createElement("button");
      star.type = "button";
      star.className = "ds-persona-favorite";
      star.setAttribute("aria-label", "Favorite persona");
      star.dataset.personaId = entry.id;
      star.addEventListener("click", async event => {
        event.preventDefault();
        event.stopPropagation();
        const id = event.currentTarget.dataset.personaId;
        await patchPersona(id,current=>({favorite:!current.favorite}));
        DS.applyPersonaOrganizer?.();
      });

      const select = document.createElement("select");
      select.className = "ds-persona-folder";
      select.setAttribute("aria-label", "Persona folder");
      select.dataset.personaId = entry.id;
      select.dataset.dsOwned = "1";
      const holdSelect = event => {
        event?.stopPropagation?.();
        holdFolderSelect(select);
      };
      select.addEventListener("pointerdown", holdSelect);
      select.addEventListener("mousedown", holdSelect);
      select.addEventListener("focus", () => holdFolderSelect(select, 1200));
      select.addEventListener("click", holdSelect);
      select.addEventListener("blur", () => releaseFolderSelect(select, 90));
      select.addEventListener("change", async event => {
        event.stopPropagation();
        holdFolderSelect(select, 220);
        const id = event.currentTarget.dataset.personaId;
        const folder=cleanText(event.currentTarget.value);
        await patchPersona(id,()=>({folder}));
        // Native select popups can collapse if their card is moved/reconciled
        // during the same interaction. Let the browser finish closing it first.
        releaseFolderSelect(select, 140, true);
      });

      const handle = document.createElement("button");
      handle.type = "button";
      handle.className = "ds-persona-drag-handle";
      handle.textContent = "↕";
      handle.title = "Drag to set custom persona order";
      handle.setAttribute("aria-label", "Drag persona to reorder");
      handle.draggable = true;
      handle.dataset.personaId = entry.id;
      handle.addEventListener("click", event => {
        event.preventDefault();
        event.stopPropagation();
      });
      handle.addEventListener("dragstart", event => {
        dragPersonaId = event.currentTarget.dataset.personaId || "";
        DS.state.personaOrgSort = "custom";
        event.dataTransfer.effectAllowed = "move";
        event.dataTransfer.setData("text/plain", dragPersonaId);
        entry.card.classList.add("ds-persona-dragging");
      });
      handle.addEventListener("dragend", () => {
        dragPersonaId = "";
        entry.card.classList.remove("ds-persona-dragging");
        document.querySelectorAll(".ds-persona-drop-target").forEach(el => el.classList.remove("ds-persona-drop-target"));
      });

      bar.append(star, select, handle);
      entry.card.appendChild(bar);
    }

    const favorite = !!org.meta[entry.id]?.favorite;
    const star = bar.querySelector(".ds-persona-favorite");
    if (star) {
      star.dataset.personaId = entry.id;
      star.textContent = favorite ? "★" : "☆";
      star.classList.toggle("is-favorite", favorite);
      star.title = favorite ? "Remove persona favorite" : "Favorite persona";
    }

    const select = bar.querySelector(".ds-persona-folder");
    if (select) {
      select.dataset.personaId = entry.id;
      const wanted = cleanText(org.meta[entry.id]?.folder || "");
      const options = [["", "Unsorted"], ...folders.map(folder => [folder, folder])];
      const signature = JSON.stringify(options);
      const interacting = select === activeFolderSelect || document.activeElement === select;
      if (!interacting && select.dataset.dsFolderSignature !== signature) {
        select.dataset.dsFolderSignature = signature;
        fillSelect(select, options, wanted);
      } else if (!interacting) {
        const nextValue = options.some(([value]) => value === wanted) ? wanted : "";
        if (select.value !== nextValue) select.value = nextValue;
      }
    }

    const handle = bar.querySelector(".ds-persona-drag-handle");
    if (handle) {
      handle.dataset.personaId = entry.id;
      handle.classList.toggle("is-active", (DS.state.personaOrgSort || "") === "custom");
    }

    showControl(star,enabledOption('personaOrgFavorites'));
    showControl(select,enabledOption('personaOrgFolders'));
    showControl(handle,enabledOption('personaOrgSorting'));
    showControl(bar,enabledOption('personaOrgFavorites')||enabledOption('personaOrgFolders')||enabledOption('personaOrgSorting'));
    if(enabledOption('personaOrgSorting'))bindDragTarget(entry);
    updateLocalNote(entry);
  }

  async function forgetLocalCopy(persona, liveIds) {
    const id = String(persona?.id || "");
    const isLive = liveIds.has(id);
    const next = (DS.state.savedPersonas || []).flatMap(item => {
      if (String(item?.id || "") !== id) return [item];
      if (!isLive) return [];
      return [{ ...item, pinnedLocalCopy: false, avatarDataUrl: "" }];
    });
    await DS.savePersonas?.(next);
  }

  function personaCopyText(persona) {
    const name = cleanText(persona?.name || "Persona");
    const description = personaDescription(persona);
    const parts = [`Name: ${name}`];
    if (description) parts.push(`Highlight / persona text:
${description}`);
    return parts.join("\n\n");
  }

  async function copyToClipboard(text) {
    try {
      await navigator.clipboard.writeText(String(text || ""));
      return true;
    } catch {}
    try {
      const area = document.createElement("textarea");
      area.value = String(text || "");
      area.readOnly = true;
      area.style.position = "fixed";
      area.style.left = "-9999px";
      document.body.appendChild(area);
      area.select();
      const ok = document.execCommand("copy");
      area.remove();
      return !!ok;
    } catch {
      return false;
    }
  }

  function personaSavedState(persona) {
    const text = personaDescription(persona);
    const avatarLocal = !!String(persona?.avatarDataUrl || "").trim();
    const avatarUrl = !!String(persona?.avatar || "").trim();
    const quality = text && avatarLocal
      ? "Complete"
      : text && avatarUrl
        ? "Older copy · avatar URL only"
        : text
          ? "Text only · avatar missing"
          : avatarLocal
            ? "Avatar only · text missing"
            : "Incomplete older copy";
    return {
      text,
      avatarLocal,
      avatarUrl,
      quality,
      labels: [
        quality,
        text ? "Text saved" : "Text missing",
        avatarLocal ? "Avatar saved locally" : (avatarUrl ? "Avatar URL only" : "Avatar missing")
      ]
    };
  }

  function showSavedPersonaCopy(persona) {
    const state = personaSavedState(persona);
    const dialog = document.createElement("dialog");
    dialog.className = "ds-persona-saved-copy-dialog";
    const title = document.createElement("h3");
    title.textContent = `Saved copy: ${cleanText(persona?.name || "Persona")}`;
    const status = document.createElement("p");
    status.className = "ds-persona-library-status";
    status.textContent = state.labels.join(" · ");
    const area = document.createElement("textarea");
    area.readOnly = true;
    area.rows = 10;
    area.value = personaCopyText(persona);
    const actions = document.createElement("div");
    actions.className = "ds-persona-library-actions";
    const copy = document.createElement("button");
    copy.type = "button";
    copy.textContent = "Copy persona text";
    copy.addEventListener("click", async () => {
      copy.textContent = await copyToClipboard(personaCopyText(persona)) ? "Copied" : "Copy failed";
      setTimeout(() => { if (copy.isConnected) copy.textContent = "Copy persona text"; }, 1200);
    });
    const close = document.createElement("button");
    close.type = "button";
    close.textContent = "Close";
    close.addEventListener("click", () => dialog.close());
    actions.append(copy, close);
    dialog.append(title, status, area, actions);
    document.body.appendChild(dialog);
    dialog.addEventListener("close", () => dialog.remove(), { once: true });
    try { dialog.showModal(); } catch { dialog.setAttribute("open", ""); }
  }

  async function refreshOnePersonaCopy(persona) {
    const id = String(persona?.id || "").trim();
    if (!id) return { ok: false, improved: false };
    const enriched = await enrichPersonaFromEditPage(persona);
    const beforeText = personaDescription(persona);
    const beforeAvatar = String(persona?.avatarDataUrl || "");
    const afterText = enriched.source === "/personas/edit" ? String(enriched.highlights ?? "") : beforeText;
    const afterAvatar = enriched.source === "/personas/edit" ? String(enriched.avatarDataUrl || "") : beforeAvatar;
    const changed = JSON.stringify([persona?.name || "", beforeText, persona?.avatar || "", beforeAvatar]) !==
      JSON.stringify([enriched?.name || persona?.name || "", afterText, enriched?.avatar || persona?.avatar || "", afterAvatar]);
    const next = (DS.state.savedPersonas || []).map(item => String(item?.id || "") === id ? {
      ...item,
      ...enriched,
      description: afterText,
      highlights: afterText,
      avatarDataUrl: afterAvatar,
      pinnedLocalCopy: item.pinnedLocalCopy !== false,
      localSavedAt: Number(item.localSavedAt) || Date.now(),
      localCopyVersion: Math.max(5, Number(item.localCopyVersion) || 0),
      updatedAt: changed ? Date.now() : Number(item.updatedAt || Date.now())
    } : item);
    await DS.savePersonas?.(DS.cleanPersonas?.(next) || next);
    return { ok: true, improved: (!beforeText && !!afterText) || (!beforeAvatar && !!afterAvatar), changed };
  }

  function showLocalPersonaLibrary() {
    if(!organizerEnabled()||!enabledOption("personaOrgLibrary"))return;
    document.getElementById("ds-persona-local-library-modal")?.remove();

    const modal = document.createElement("div");
    modal.id = "ds-persona-local-library-modal";
    modal.className = "ds-persona-local-library-modal";

    const backdrop = document.createElement("div");
    backdrop.className = "ds-persona-library-backdrop";
    const dialog = document.createElement("div");
    dialog.className = "ds-persona-library-dialog";
    dialog.setAttribute("role", "dialog");
    dialog.setAttribute("aria-modal", "true");
    dialog.setAttribute("aria-label", "Local Persona Library");

    const head = document.createElement("div");
    head.className = "ds-persona-library-head";
    const titleWrap = document.createElement("div");
    const title = document.createElement("h2");
    title.textContent = "Local Persona Library";
    const hint = document.createElement("p");
    hint.textContent = "Local copies can be restored into SpicyChat when you have a free persona slot. This does not increase or bypass SpicyChat's persona limit.";
    titleWrap.append(title, hint);
    const headActions = document.createElement("div");
    headActions.className = "ds-persona-library-head-actions";
    const refreshIncomplete = document.createElement("button");
    refreshIncomplete.type = "button";
    refreshIncomplete.textContent = "Refresh incomplete copies";
    refreshIncomplete.title = "Try to fill missing Persona text/avatar data from the current SpicyChat Persona edit pages";
    refreshIncomplete.addEventListener("click", async () => {
      refreshIncomplete.disabled = true;
      try {
        await refreshIncompletePersonaCopies(refreshIncomplete);
        modal.remove();
        showLocalPersonaLibrary();
      } catch {
        refreshIncomplete.textContent = "Refresh failed";
        refreshIncomplete.disabled = false;
      }
    });
    const close = document.createElement("button");
    close.type = "button";
    close.className = "ds-persona-library-close";
    close.textContent = "×";
    close.setAttribute("aria-label", "Close");
    headActions.append(refreshIncomplete, close);
    head.append(titleWrap, headActions);

    const list = document.createElement("div");
    list.className = "ds-persona-library-list";
    dialog.append(head, list);
    modal.append(backdrop, dialog);
    document.documentElement.appendChild(modal);

    const liveIds = new Set(entriesOnPage().map(entry => entry.id));
    const personas = DS.cleanPersonas?.(DS.state.savedPersonas || []) || [];
    const incompleteCount = personas.filter(persona => !!String(persona?.id || "").trim() && (!personaDescription(persona) || !String(persona?.avatarDataUrl || "").startsWith("data:image/"))).length;
    refreshIncomplete.disabled = incompleteCount === 0;
    refreshIncomplete.textContent = incompleteCount ? `Refresh incomplete copies (${incompleteCount})` : "All copies complete";

    if (!personas.length) {
      const empty = document.createElement("div");
      empty.className = "ds-persona-library-empty";
      empty.textContent = "No personas have been saved locally yet. Open My Personas with persona saving enabled, or use Save Local Copy from a persona's menu.";
      list.appendChild(empty);
    }

    for (const persona of personas) {
      const row = document.createElement("div");
      row.className = "ds-persona-library-card";
      const imageSrc = String(persona.avatarDataUrl || persona.avatar || "");
      if (imageSrc) {
        const img = document.createElement("img");
        img.src = imageSrc;
        img.alt = "";
        img.loading = "lazy";
        row.appendChild(img);
      } else {
        const placeholder = document.createElement("div");
        placeholder.className = "ds-persona-library-avatar-placeholder";
        placeholder.textContent = "?";
        row.appendChild(placeholder);
      }

      const main = document.createElement("div");
      main.className = "ds-persona-library-main";
      const name = document.createElement("strong");
      name.textContent = cleanText(persona.name || "Persona");
      const status = document.createElement("span");
      status.className = "ds-persona-library-status";
      const live = liveIds.has(String(persona.id || ""));
      status.textContent = live
        ? (persona.pinnedLocalCopy ? "On SpicyChat · local copy pinned" : "On SpicyChat")
        : "Local only / not currently visible on My Personas";
      main.append(name, status);

      const savedState = personaSavedState(persona);
      const savedMeta = document.createElement("div");
      savedMeta.className = "ds-persona-library-saved-meta";
      for (const labelText of savedState.labels) {
        const chip = document.createElement("span");
        chip.textContent = labelText;
        chip.dataset.state = /missing|url only/i.test(labelText) ? "warning" : "saved";
        savedMeta.appendChild(chip);
      }
      main.appendChild(savedMeta);

      if (savedState.text) {
        const desc = document.createElement("p");
        desc.textContent = savedState.text;
        main.appendChild(desc);
      }

      const actions = document.createElement("div");
      actions.className = "ds-persona-library-actions";

      const restore = document.createElement("button");
      restore.type = "button";
      restore.textContent = "Restore as new";
      restore.title = savedState.text
        ? "Fill a new SpicyChat persona with the saved local text and avatar when available"
        : "This older local copy does not contain saved persona text; only available fields can be restored";
      restore.addEventListener("click", () => startRestore(persona));
      actions.appendChild(restore);

      const view = document.createElement("button");
      view.type = "button";
      view.textContent = "View saved copy";
      view.addEventListener("click", () => showSavedPersonaCopy(persona));
      actions.appendChild(view);

      const copy = document.createElement("button");
      copy.type = "button";
      copy.textContent = "Copy persona text";
      copy.addEventListener("click", async () => {
        copy.disabled = true;
        copy.textContent = "Loading full text...";
        const source = savedState.text ? persona : await enrichPersonaFromEditPage(persona);
        const ok = await copyToClipboard(personaCopyText(source));
        copy.textContent = ok ? "Copied" : "Copy failed";
        setTimeout(() => {
          if (!copy.isConnected) return;
          copy.disabled = false;
          copy.textContent = "Copy persona text";
        }, 1200);
      });
      actions.appendChild(copy);

      if (String(persona.id || "").trim()) {
        const refresh = document.createElement("button");
        refresh.type = "button";
        refresh.textContent = "Refresh from SpicyChat";
        refresh.title = "Refresh saved text/avatar from the live Persona editor. QoL can use a temporary inactive helper tab when needed.";
        refresh.addEventListener("click", async () => {
          refresh.disabled = true;
          refresh.textContent = "Refreshing...";
          const result = await refreshOnePersonaCopy(persona);
          if (!result.ok) {
            refresh.textContent = "Refresh unavailable";
            refresh.disabled = false;
            return;
          }
          modal.remove();
          showLocalPersonaLibrary();
        });
        actions.appendChild(refresh);
      }

      if (!persona.avatarDataUrl && persona.avatar) {
        const saveImage = document.createElement("button");
        saveImage.type = "button";
        saveImage.textContent = "Save picture locally";
        saveImage.addEventListener("click", async () => {
          saveImage.disabled = true;
          saveImage.textContent = "Saving...";
          const data = await captureAvatarDataUrl(persona.avatar);
          if (data) {
            const next = (DS.state.savedPersonas || []).map(item => String(item?.id || "") === String(persona.id || "")
              ? { ...item, avatarDataUrl: data, pinnedLocalCopy: true, localSavedAt: Date.now() }
              : item);
            await DS.savePersonas?.(next);
            modal.remove();
            showLocalPersonaLibrary();
          } else {
            saveImage.textContent = "Could not save picture";
            saveImage.disabled = false;
          }
        });
        actions.appendChild(saveImage);
      }

      const forget = document.createElement("button");
      forget.type = "button";
      forget.textContent = live ? "Remove local pin" : "Forget local copy";
      forget.addEventListener("click", async () => {
        const message = live
          ? `Remove the pinned local copy of ${persona.name || "this persona"}? The live SpicyChat persona will not be deleted.`
          : `Forget the local copy of ${persona.name || "this persona"}? This cannot delete or restore anything on SpicyChat.`;
        if (!window.confirm(message)) return;
        await forgetLocalCopy(persona, liveIds);
        modal.remove();
        showLocalPersonaLibrary();
      });
      actions.appendChild(forget);

      main.appendChild(actions);
      row.appendChild(main);
      list.appendChild(row);
    }

    const dismiss = () => modal.remove();
    backdrop.addEventListener("click", dismiss);
    close.addEventListener("click", dismiss);
  }

  function findToolbarHost() {
    const search = document.querySelector("input[aria-label='Search...'], input[placeholder='Search...']");
    if (!search) return null;
    let node = search.parentElement;
    for (let i = 0; node && i < 8; i++, node = node.parentElement) {
      const cls = String(node.className || "");
      if (cls.includes("justify-between") && cls.includes("flex")) return node;
    }
    return search.closest("div.flex")?.parentElement || search.parentElement?.parentElement || null;
  }

  function showFolderManager(){
    if(!organizerEnabled()||!enabledOption('personaOrgFolders')||!isListRoute()||!loaded)return;
    document.getElementById('ds-persona-folder-manager')?.remove();
    const route=location.href, dialog=document.createElement('dialog');dialog.id='ds-persona-folder-manager';dialog.className='ds-persona-saved-copy-dialog';
    dialog.style.cssText='width:min(620px,92vw);max-height:85vh;overflow:auto;';
    const el=(tag,text)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;return n;};
    const button=(text,fn)=>{const b=el('button',text);b.type='button';b.onclick=fn;return b;};
    const status=el('p','Select Personas to move in bulk. Only QoL folders change.');status.setAttribute('role','status');
    const search=el('input');search.type='search';search.placeholder='Search Personas';search.setAttribute('aria-label','Search Personas');
    const dest=el('select');dest.setAttribute('aria-label','Destination folder');const target=el('select');target.setAttribute('aria-label','Manage folder');
    const name=el('input');name.placeholder='New folder name';name.maxLength=80;name.setAttribute('aria-label','Folder name');
    const list=el('div');list.style.cssText='max-height:38vh;overflow:auto;display:grid;gap:6px';
    const selected=new Set(), expected=new Map();let busy=false, shown=[];
    function current(){return organizerEnabled()&&isListRoute()&&location.href===route&&dialog.isConnected;}
    function rebuild(){
      const folders=parseFolders(DS.state.settings||{}), d=dest.value,t=target.value;
      fillSelect(dest,[["","Unsorted"],...folders.map(f=>[f,f])],d);
      const counts=new Map();for(const v of Object.values(org.meta)){const f=cleanText(v?.folder);if(f)counts.set(f,(counts.get(f)||0)+1);}
      fillSelect(target,[["","Choose folder"],...folders.map(f=>[f,`${f} (${counts.get(f)||0})`])],t);
      const q=cleanText(search.value).toLowerCase();shown=[...new Map(entriesOnPage().map(v=>[v.id,v])).values()].filter(v=>`${v.name} ${org.meta[v.id]?.alias||''} ${org.meta[v.id]?.folder||''} ${org.meta[v.id]?.title||''} ${org.meta[v.id]?.note||''}`.toLowerCase().includes(q));
      const frag=document.createDocumentFragment();for(const v of shown){const label=el('label');label.style.cssText='display:flex;gap:8px;align-items:center';const check=el('input');check.type='checkbox';check.checked=selected.has(v.id);check.onchange=()=>{if(check.checked){selected.add(v.id);expected.set(v.id,cleanText(org.meta[v.id]?.folder));}else{selected.delete(v.id);expected.delete(v.id);}status.textContent=`${selected.size} selected`;};label.append(check,el('span',`${v.name}${org.meta[v.id]?.alias?' · '+org.meta[v.id].alias:''} — ${org.meta[v.id]?.folder||'Unsorted'}`));frag.append(label);}list.replaceChildren(frag);
    }
    async function change(transform,onSaved){if(busy||!current())return;busy=true;try{const ok=await commitOrg(fresh=>{if(!current())throw Error('Page changed');return transform(fresh);});if(ok){onSaved?.();status.textContent='Saved';rebuild();schedulePersonaReconcile(160);}else status.textContent='Could not save; review current folders and retry.';}finally{busy=false;}}
    const validName=()=>{const v=cleanText(name.value);if(!v||v.length>80||/[,\r\n]/.test(name.value)){status.textContent='Enter a folder name without commas or line breaks.';return null;}return v;};
    const exists=(fresh,v)=>[...configuredFolders(DS.state.settings||{}),...fresh.folders,...Object.values(fresh.meta).map(x=>cleanText(x?.folder))].some(x=>x.toLowerCase()===v.toLowerCase());
    const selectedFolder=()=>{const f=target.value;if(!f){status.textContent='Choose a folder first.';return null;}if(configuredFolders(DS.state.settings||{}).includes(f)){status.textContent='This folder comes from Settings. Edit its name there; you can still move its Personas here.';return null;}return f;};
    function folderMembers(f,meta){return Object.keys(meta).filter(id=>cleanText(meta[id]?.folder)===f).sort();}
    function changeFolder(remove){const f=selectedFolder(),v=remove?'':validName();if(!f||(!remove&&!v))return;const before=folderMembers(f,org.meta);if(remove&&!window.confirm(`Remove folder ${f}? ${before.length} Personas become Unsorted. No Personas are deleted.`))return;
      void change(fresh=>{if(JSON.stringify(folderMembers(f,fresh.meta))!==JSON.stringify(before)||!exists(fresh,f))throw Error('Folder membership changed; review again');if(!remove&&exists(fresh,v))throw Error('Folder already exists');const meta={...fresh.meta};for(const id of before)meta[id]={...meta[id],folder:v};return {...fresh,meta,folders:[...fresh.folders.filter(x=>x!==f),...(remove?[]:[v])]};});}
    const create=button('Create folder',()=>{const v=validName();if(v)void change(fresh=>{if(exists(fresh,v))throw Error('Folder already exists');return {...fresh,folders:[...fresh.folders,v]};});});
    const move=button('Move selected',()=>{const ids=[...selected],folder=dest.value;if(!ids.length){status.textContent='Select Personas first.';return;}void change(fresh=>{if(folder&&!exists(fresh,folder))throw Error('Destination missing');const live=new Set(entriesOnPage().map(v=>v.id));if(ids.some(id=>!live.has(id)||cleanText(fresh.meta[id]?.folder)!==expected.get(id)))throw Error('Selected Personas changed; clear and select again');const meta={...fresh.meta};for(const id of ids)meta[id]={...meta[id],folder};return {...fresh,meta};},()=>{selected.clear();expected.clear();});});
    search.oninput=rebuild;
    const controls=(...nodes)=>{const row=el('div');row.className='ds-persona-library-actions';row.style.cssText='display:flex;flex-wrap:wrap;gap:8px;margin:8px 0;align-items:center';row.append(...nodes);return row;};
    dialog.append(el('h3','Persona folders'),status,controls(name,create),controls(target,button('Rename folder',()=>changeFolder(false)),button('Remove folder',()=>changeFolder(true))),el('hr'),controls(search,button('Select shown',()=>{for(const v of shown){if(!selected.has(v.id)){selected.add(v.id);expected.set(v.id,cleanText(org.meta[v.id]?.folder));}}rebuild();status.textContent=`${selected.size} selected`;}),button('Clear selection',()=>{selected.clear();expected.clear();rebuild();status.textContent='Selection cleared';})),list,controls(dest,move,button('Close',()=>dialog.close())));
    document.body.appendChild(dialog);dialog.addEventListener('close',()=>dialog.remove(),{once:true});rebuild();try{dialog.showModal();}catch{dialog.setAttribute('open','');}
  }
  function ensureToolbar(folders) {
    const host = findToolbarHost();
    if (!host) return null;

    let toolbar = document.getElementById("ds-persona-organizer-toolbar");
    if (!toolbar) {
      toolbar = document.createElement("div");
      toolbar.id = "ds-persona-organizer-toolbar";
      toolbar.className = "ds-persona-organizer-toolbar";
      toolbar.dataset.dsPersonaOrganizer="1";

      const showLabel = document.createElement("label");
      showLabel.append("Show ");
      const filter = document.createElement("select");
      filter.id = "ds-persona-org-filter";
      filter.addEventListener("change", event => {
        DS.state.personaOrgFilter = event.target.value || "all";
        DS.applyPersonaOrganizer?.();
      });
      showLabel.appendChild(filter);

      const sortLabel = document.createElement("label");
      sortLabel.append("Sort ");
      const sort = document.createElement("select");
      sort.id = "ds-persona-org-sort";
      fillSelect(sort, SORT_OPTIONS, org.customOrder ? "custom" : "native");
      sort.addEventListener("change", event => {
        DS.state.personaOrgSort = event.target.value || "native";
        DS.applyPersonaOrganizer?.();
      });
      sortLabel.appendChild(sort);

      const localSearch = document.createElement("input");
      localSearch.id = "ds-persona-org-local-search";
      localSearch.type = "search";
      localSearch.placeholder = "Search names, titles, notes...";
      localSearch.setAttribute("aria-label", "Search persona names, QoL names, titles, notes and folders");
      localSearch.addEventListener("input", event => {
        DS.state.personaOrgLocalSearch = event.target.value || "";
        DS.applyPersonaOrganizer?.();
      });

      const library = document.createElement("button");
      library.id = "ds-persona-local-library-open";
      library.type = "button";
      library.addEventListener("click", showLocalPersonaLibrary);

      const manage=document.createElement("button");manage.type="button";manage.textContent="Manage folders";manage.className="ds-persona-manage-folders";manage.addEventListener("click",showFolderManager);
      toolbar.append(showLabel, sortLabel, localSearch, usageButton(), manage, library);
      host.appendChild(toolbar);
    }

    const filter = toolbar.querySelector("#ds-persona-org-filter");
    const filterOptions = filterChoices(folders);
    const signature = JSON.stringify(filterOptions);
    if (filter && filter.dataset.dsSignature !== signature) {
      filter.dataset.dsSignature = signature;
      fillSelect(filter, filterOptions, DS.state.personaOrgFilter || "all");
    } else if (filter) {
      filter.value = filterOptions.some(([value]) => value === DS.state.personaOrgFilter) ? DS.state.personaOrgFilter : "all";
    }

    const sort = toolbar.querySelector("#ds-persona-org-sort");
    const sorts=visibleSortOptions();const sortSignature=JSON.stringify(sorts);
    if(sort&&sort.dataset.dsSignature!==sortSignature){sort.dataset.dsSignature=sortSignature;fillSelect(sort,sorts,allowedSort(DS.state.personaOrgSort));}
    if(sort)sort.value=allowedSort(DS.state.personaOrgSort);

    const usageControl=toolbar.querySelector(".ds-persona-usage-refresh");if(usageControl){usageControl.title=usageNotice+' An explicit refresh may verify your account once; no history download.';usageControl.textContent=usageScope?"Refresh observed usage":"Read saved usage";}
    const localSearch = toolbar.querySelector("#ds-persona-org-local-search");
    if (localSearch && localSearch.value !== (DS.state.personaOrgLocalSearch || "")) localSearch.value = DS.state.personaOrgLocalSearch || "";
    const library = toolbar.querySelector("#ds-persona-local-library-open");
    if (library) {
      const savedCount = (DS.state.savedPersonas || []).length;
      library.textContent = `Local copies (${savedCount})`;
      library.title = "Open the local Persona Library";
    }
    showControl(filter?.parentElement,enabledOption('personaOrgFavorites')||enabledOption('personaOrgFolders'));
    showControl(sort?.parentElement,enabledOption('personaOrgSorting'));
    showControl(usageControl,enabledOption('personaOrgSorting'));
    showControl(localSearch,enabledOption('personaOrgSearch'));
    showControl(toolbar.querySelector('.ds-persona-manage-folders'),enabledOption('personaOrgFolders'));
    showControl(library,enabledOption('personaOrgLibrary'));
    showControl(toolbar,hasPickerToolbar()||enabledOption('personaOrgLibrary'));
    return toolbar;
  }

  function applyFilter(entries, folders) {
    const mode = DS.state.personaOrgFilter=allowedFilter(DS.state.personaOrgFilter || "all",folders);
    const query = enabledOption("personaOrgSearch")?cleanText(DS.state.personaOrgLocalSearch || "").toLowerCase():"";
    // Build the local lookup only when searching; ordinary Persona page
    // reconciliation should never read highlight data unnecessarily.
    const savedHighlights = query ? new Map((DS.state.savedPersonas || [])
      .map(persona => [String(persona?.id || ""), personaDescription(persona)])) : null;
    const configuredFolders = new Set(folders.map(cleanText));
    for (const entry of entries) {
      const data = org.meta[entry.id] || {};
      const folder = cleanText(data.folder);
      const note = cleanText(data.note);
      let show = true;
      if (mode === "favorites") show = !!data.favorite;
      else if (mode === "unsorted") show = !folder || !configuredFolders.has(folder);
      else if (mode.startsWith("folder:")) show = folder === mode.slice(7);

      if (show && query) {
        // Include native highlight text when available on the card, or a
        // previously saved local Persona copy. No profile fetches or imports.
        const highlights = savedHighlights?.get(entry.id) ||
          DS.getPersonaDescriptionFromCard?.(entry.card) ||
          entry.card.querySelector("span.line-clamp-3, span[class*='line-clamp-3']")?.textContent || "";
        const haystack = `${entry.name} ${fieldEnabled("alias")?cleanText(data.alias):""} ${fieldEnabled("title")?cleanText(data.title):""} ${enabledOption("personaOrgFolders")?folder:""} ${fieldEnabled("note")?note:""} ${highlights}`.toLowerCase();
        show = haystack.includes(query);
      }
      entry.target.classList.toggle("ds-persona-org-hidden", !show);
    }
  }

  function applySort(entries) {
    if (folderSelectInteractionActive()) return;
    const mode = DS.state.personaOrgSort=allowedSort(DS.state.personaOrgSort || (org.customOrder ? "custom" : "native"));
    const byParent = new Map();
    for (const entry of entries) {
      if (!entry.parent) continue;
      if (!byParent.has(entry.parent)) byParent.set(entry.parent, []);
      byParent.get(entry.parent).push(entry);
    }

    for (const [parent, group] of byParent) {
      group.sort((a, b) => {
        if (mode === "custom") return rankFor(a.id) - rankFor(b.id) || Number(a.target.dataset.dsPersonaOriginalIndex || 0) - Number(b.target.dataset.dsPersonaOriginalIndex || 0);
        const ranked=usageSort(mode,a,b,a.name,b.name);if(ranked!==null)return ranked;
        if (mode === "favorites") {
          const af = !!org.meta[a.id]?.favorite;
          const bf = !!org.meta[b.id]?.favorite;
          if (af !== bf) return af ? -1 : 1;
          return a.name.localeCompare(b.name, undefined, { sensitivity: "base" });
        }
        return Number(a.target.dataset.dsPersonaOriginalIndex || 0) - Number(b.target.dataset.dsPersonaOriginalIndex || 0);
      });
      // Keep existing non-card siblings and avoid moving an already sorted grid.
      const wanted=group.map(entry=>entry.target), members=new Set(wanted);
      const actual=[...parent.children].filter(node=>members.has(node));
      if(actual.length===wanted.length&&actual.every((node,i)=>node===wanted[i]))continue;
      group.forEach(entry => parent.appendChild(entry.target));
    }
  }

  function makeMetadataEditor(id,name,container,stillCurrent,onSaved) {
    const baseline=metadataFor(id);let expected={...baseline};let busy=false;
    const fields={},counters={};const el=(tag,text)=>{const x=document.createElement(tag);if(text)x.textContent=text;return x;};
    function updateCounter(key){
      const count=fields[key].value.length,limit=metadataLimits[key];
      counters[key].textContent=count.toLocaleString()+' / '+limit.toLocaleString()+' characters';
      counters[key].classList.toggle('ds-persona-meta-over-limit',count>limit);
    }
    function setFieldValue(key,value){fields[key].value=value;updateCounter(key);}
    for(const [key,label,help] of [
      ['alias','Display name','Optional name for your lists and Persona picker. Can also be shown in chat; the AI still sees the native Persona name.'],
      ['title','Title','A separate label for organizing Personas. Can also be shown in chat without changing the native name.'],
      ['note','Notes','Private QoL notes for you, not the AI. Stored separately from native Highlights and included in Persona organization backups.']]){
      const row=el('label');row.dataset.dsPersonaFieldRow=key;
      const heading=el('span',label);heading.className='ds-persona-meta-field-label';
      const counter=el('span');counter.className='ds-persona-meta-count';counter.id=container.id+'-'+key+'-count';
      heading.append(counter);
      const input=el(key==='note'?'textarea':'input');if(key!=='note')input.type='text';else input.rows=5;
      const description=el('small',help);description.id=container.id+'-'+key+'-help';
      input.maxLength=metadataLimits[key];input.dataset.dsPersonaMetaField=key;input.setAttribute('aria-label',label);
      input.setAttribute('aria-describedby',description.id+' '+counter.id);
      row.append(heading,input,description);container.append(row);fields[key]=input;counters[key]=counter;
      input.addEventListener('input',()=>updateCounter(key));setFieldValue(key,baseline[key]);
    }
    const status=el('p');status.setAttribute('role','status');const save=el('button','Save QoL details');save.type='button';const reload=el('button','Reload saved details');reload.type='button';
    reload.onclick=async()=>{if(busy||!stillCurrent())return;clearTimeout(autosaveTimer);pending=false;try{const fresh=await DS.storageGet([ORG_KEY],{strict:true});if(!stillCurrent())return;expected=metadataFor(id,normalizeOrg(fresh[ORG_KEY]));for(const key of metadataFields)setFieldValue(key,expected[key]);status.textContent='Saved details loaded.';}catch{status.textContent='Could not read saved details.';}};
    const readDraft=()=>({alias:cleanText(fields.alias.value).slice(0,metadataLimits.alias),title:cleanText(fields.title.value).slice(0,metadataLimits.title),note:fields.note.value.trim()});
    // Update untouched fields when another tab saves. Never replace a local draft.
    container._dsRefreshMetadata=()=>{if(busy||!stillCurrent())return;const latest=metadataFor(id);const draft=readDraft();for(const key of metadataFields){if(draft[key]===expected[key]&&latest[key]!==expected[key]){expected[key]=latest[key];setFieldValue(key,latest[key]);}}};
    let autosaveTimer,pending=false;
    const scheduleSave=()=>{clearTimeout(autosaveTimer);pending=true;status.textContent='Unsaved changes…';autosaveTimer=setTimeout(()=>{if(!busy&&stillCurrent())void save.onclick();},650);};
    for(const input of Object.values(fields)){input.addEventListener('input',scheduleSave);input.addEventListener('blur',()=>{if(pending&&!busy&&stillCurrent())void save.onclick();});}
    save.onclick=async()=>{if(busy||!stillCurrent())return;clearTimeout(autosaveTimer);pending=false;status.textContent='Saving…';busy=true;save.disabled=true;const next=readDraft();let failure='Could not verify saved details.';
      try{const keys=metadataFields.filter(k=>fieldEnabled(k)&&next[k]!==expected[k]);if(!keys.length){status.textContent='No changes.';return;}if(keys.includes('note')&&fields.note.value.length>metadataLimits.note){status.textContent='Notes exceed the '+metadataLimits.note.toLocaleString()+' character limit. Shorten them before saving; the saved notes are unchanged.';return;}const ok=await commitOrg(current=>{if(!stillCurrent()||keys.some(k=>!fieldEnabled(k)))throw Error('Persona page or enabled fields changed');const saved=metadataFor(id,current);if(keys.some(k=>saved[k]!==expected[k]&&saved[k]!==next[k]))throw Error('Details changed on another page. Reload and review.');return {...current,meta:{...current.meta,[id]:{...(current.meta[id]||{}),...Object.fromEntries(keys.map(k=>[k,next[k]]))}}};},message=>{failure=message;});if(!stillCurrent())return;if(ok){expected=metadataFor(id);for(const key of metadataFields)if(readDraft()[key]===next[key])setFieldValue(key,expected[key]);status.textContent='QoL details saved.';onSaved?.();}else status.textContent='Not saved: '+failure;}finally{busy=false;save.disabled=false;if(pending&&stillCurrent())scheduleSave();}
    };container.append(save,reload,status);
    container._dsApplyFieldVisibility=()=>{for(const row of container.querySelectorAll('[data-ds-persona-field-row]'))showControl(row,fieldEnabled(row.dataset.dsPersonaFieldRow));};
    container._dsApplyFieldVisibility();
  }
  function openMetadataDialog(id,name){
    if(!organizerEnabled()||!hasFields()||!PERSONA_UUID.test(id))return;
    document.getElementById('ds-persona-details-dialog')?.remove();const route=location.href;
    const dialog=document.createElement('dialog');dialog.id='ds-persona-details-dialog';dialog.className='ds-persona-metadata-panel';dialog.dataset.dsOwned='1';const title=document.createElement('h3');title.textContent='QoL details — '+name;dialog.append(title);
    makeMetadataEditor(id,name,dialog,()=>dialog.isConnected&&location.href===route&&organizerEnabled(),()=>schedulePersonaReconcile(100));
    const close=document.createElement('button');close.type='button';close.textContent='Close';close.onclick=()=>dialog.close();dialog.append(close);document.body.append(dialog);dialog.addEventListener('close',()=>dialog.remove(),{once:true});dialog.showModal();
  }
  function editRouteId(){const id=localPath().match(/^\/personas\/edit\/([^/]+)\/?$/i)?.[1]||'';return PERSONA_UUID.test(id)?id.toLowerCase():'';}
  function applyEditorDetails(id){
    if(!hasFields()){document.getElementById('ds-persona-editor-details')?.remove();return;}
    const form=document.querySelector('[data-testid="PersonaForm-Form"]');const name=form?.querySelector('[data-testid="PersonaForm-NameInput"], input[name="name"]');
    const highlights=form?.querySelector('[data-testid="PersonaForm-HighlightsInput"]');
    // Current native form places Name and Highlights in adjacent field wrappers.
    // Walk from the actual input to the common parent; do not insert above Avatar.
    let nameField=name, highlightField=highlights;
    while(nameField?.parentElement&&nameField.parentElement!==form&&!nameField.parentElement.contains(highlights))nameField=nameField.parentElement;
    const host=nameField?.parentElement;
    while(highlightField?.parentElement&&highlightField.parentElement!==host&&highlightField!==host)highlightField=highlightField.parentElement;
    const valid=!!(form&&name?.value&&highlights&&host&&host!==form&&highlightField?.parentElement===host&&nameField!==highlightField&&(nameField.compareDocumentPosition(highlightField)&Node.DOCUMENT_POSITION_FOLLOWING));
    const old=document.getElementById('ds-persona-editor-details');if(old&&(!valid||old.dataset.personaId!==id||old.parentElement!==host||old.nextElementSibling!==highlightField))old.remove();
    if(!valid||!id)return;
    const existing=document.getElementById('ds-persona-editor-details');if(existing){existing._dsApplyFieldVisibility?.();existing._dsRefreshMetadata?.();return;}
    const panel=document.createElement('section');panel.id='ds-persona-editor-details';panel.className='ds-persona-metadata-panel';panel.dataset.dsOwned='1';panel.dataset.personaId=id;panel.dataset.dsPersonaOrganizer='1';const heading=document.createElement('h3');heading.textContent='QoL Persona details';panel.append(heading);
    makeMetadataEditor(id,name.value,panel,()=>panel.isConnected&&form.isConnected&&name.isConnected&&highlights.isConnected&&editRouteId()===id&&organizerEnabled());
    // Local-only controls have no name, so native FormData never includes them.
    // Enter in a QoL text input must not implicitly submit the native form.
    panel.addEventListener('keydown',event=>{if(event.target?.matches('input,textarea')&&event.key==='Enter'){event.stopPropagation();if(event.target.matches('input'))event.preventDefault();}});
    for(const type of ['input','change'])panel.addEventListener(type,event=>event.stopPropagation());
    host.insertBefore(panel,highlightField);
  }
  // Open only a uniquely matched displayed native identity; a message label is
  // not proof of the Persona that authored that historical message.
  function avatarIdentity(value){try{const u=new URL(value,location.href);if(u.protocol!=='https:'||!(u.hostname==='cdn.nd-api.com'||u.hostname==='spicychat.ai'))return '';return u.origin+u.pathname;}catch{return '';}}
  function personaTarget(name,avatar){const key=avatarIdentity(avatar);if(!name||!key)return null;const matches=new Set();for(const p of DS.state.savedPersonas||[]){if(PERSONA_UUID.test(p?.id||'')&&cleanText(p.name)===name&&avatarIdentity(p.avatar)===key)matches.add(p.id.toLowerCase());}return matches.size===1?[...matches][0]:null;}
  function imageSource(img){return img?.currentSrc||img?.src||'';}
  function activePersonaTarget(pill){return personaTarget(cleanText(pill.querySelector('[data-chat-hero-text="true"]')?.textContent),imageSource(pill.querySelector('img')));}
  function personaHref(id){const prefix=location.pathname.match(/^\/[a-z]{2}(?:-[a-z0-9]{2,8})?(?=\/chat(?:\/|$))/i)?.[0]||'';return prefix+'/personas'+(id?'/edit/'+id:'');}
  function chatName(id,native){
    const mode=DS.state?.settings?.personaOrgChatNameMode;
    return id&&['alias','title'].includes(mode)&&fieldEnabled(mode)?metadataFor(id)[mode]||native:native;
  }
  function clearChatPersonaLink(){
    document.getElementById('ds-persona-chat-profile')?.remove();
    document.querySelectorAll('[data-ds-persona-pill-name]').forEach(el=>el.removeAttribute('data-ds-persona-pill-name'));
  }
  function applyChatPersonaLink(){
    const pill=document.querySelector('[data-testid="ChatHeroPersonaPill-Button"]');let old=document.getElementById('ds-persona-chat-profile');
    if(!organizerEnabled()||!pill||!DS.isSingleChatPage?.()||DS.state.settings.hideChatPlayingAsPersona===true||document.documentElement.getAttribute('data-ds-hide-chat-persona-pill')==='1'){clearChatPersonaLink();return;}
    const nativeName=pill.querySelector('[data-chat-hero-text="true"]');const name=cleanText(nativeName?.textContent);if(!name){clearChatPersonaLink();return;}
    const id=activePersonaTarget(pill),shown=chatName(id,name),links=enabledOption('personaOrgProfileLinks');
    if(!links&&shown===name){clearChatPersonaLink();return;}
    if(old&&old.tagName!==(links?'A':'SPAN')){old.remove();old=null;}
    const link=old||document.createElement(links?'a':'span');link.id='ds-persona-chat-profile';link.className=links?'ds-persona-chat-profile':'ds-persona-chat-visible-name';link.dataset.dsOwned='1';link.dataset.dsPersonaOrganizer='1';
    if(link.textContent!==shown)link.textContent=shown;
    if(links){const href=personaHref(id),title=id?'Open Persona profile: '+name:'Open My Personas (exact Persona identity unavailable)';if(link.getAttribute('href')!==href)link.setAttribute('href',href);if(link.title!==title)link.title=title;if(link.target!=='_blank')link.target='_blank';if(link.rel!=='noopener')link.rel='noopener';if(!old)link.addEventListener('click',event=>{const current=document.querySelector('[data-testid="ChatHeroPersonaPill-Button"]');if(!organizerEnabled()||!enabledOption('personaOrgProfileLinks')||!DS.isSingleChatPage?.()||!current){event.preventDefault();return;}link.setAttribute('href',personaHref(activePersonaTarget(current)));});if(link.previousElementSibling!==pill)pill.after(link);}
    else{const title='Native Persona name: '+name;if(link.title!==title)link.title=title;if(link.previousElementSibling!==nativeName)nativeName.after(link);}
    if(!nativeName.hasAttribute('data-ds-persona-pill-name'))nativeName.setAttribute('data-ds-persona-pill-name','1');
  }
  const userNameSelector='[data-testid="ChatBubbleHeader-AvatarName"] [data-testid="LinkWrapper"] > p.chatHeaderName';
  function messagePersonaName(el){const alias=el?.closest?.('.ds-persona-chat-name-alias');return alias?.previousElementSibling?.matches(userNameSelector)?alias.previousElementSibling:el?.closest?.(userNameSelector)||null;}
  function messagePersonaId(name){const header=name.closest('[data-testid="ChatBubbleHeader-AvatarName"]');return personaTarget(cleanText(name.textContent),imageSource(header?.querySelector('img')));}
  function messagePersonaHref(name){return personaHref(messagePersonaId(name));}
  function onChatPersonaName(event){if(!organizerEnabled()||!enabledOption('personaOrgProfileLinks')||!DS.isSingleChatPage?.()||event.defaultPrevented)return;const name=messagePersonaName(event.target);if(!name||event.type==='keydown'&&event.key!=='Enter'||event.type==='click'&&event.button!==0||event.type==='auxclick'&&event.button!==1)return;event.preventDefault();event.stopPropagation();window.open(messagePersonaHref(name),'_blank','noopener');}
  function removeLinkRole(name){if(name.hasAttribute('data-ds-persona-name-link')){name.removeAttribute('data-ds-persona-name-link');name.removeAttribute('role');name.removeAttribute('tabindex');}}
  function addLinkRole(name){if(!name.hasAttribute('role')&&!name.hasAttribute('tabindex')){name.dataset.dsPersonaNameLink='1';name.setAttribute('role','link');name.tabIndex=0;}}
  function paintMessageName(name){
    const native=cleanText(name.textContent),shown=chatName(messagePersonaId(name),native),links=enabledOption('personaOrgProfileLinks');
    let alias=name.nextElementSibling?.classList.contains('ds-persona-chat-name-alias')?name.nextElementSibling:null;
    if(shown!==native){if(!alias){alias=document.createElement('span');alias.className='ds-persona-chat-name-alias '+[...name.classList].filter(c=>c!=='ds-persona-chat-native-hidden'&&c!=='chatHeaderName').join(' ');alias.dataset.dsOwned='1';name.after(alias);}if(alias.textContent!==shown)alias.textContent=shown;name.classList.add('ds-persona-chat-native-hidden');removeLinkRole(name);if(links)addLinkRole(alias);else removeLinkRole(alias);}
    else{alias?.remove();name.classList.remove('ds-persona-chat-native-hidden');if(links)addLinkRole(name);else removeLinkRole(name);}
  }
  function clearMessageNames(){document.querySelectorAll('.ds-persona-chat-name-alias').forEach(el=>el.remove());document.querySelectorAll('.ds-persona-chat-native-hidden').forEach(el=>el.classList.remove('ds-persona-chat-native-hidden'));document.querySelectorAll('[data-ds-persona-name-link]').forEach(removeLinkRole);}
  DS.applyPersonaMessageLinks=function(roots){if(!organizerEnabled()||!DS.isSingleChatPage?.())return;for(const root of roots||[]){if(!root?.isConnected)continue;for(const name of root.querySelectorAll(userNameSelector))paintMessageName(name);}};
  let chatNamesBound=false,chatPresentationSignature='',chatPersonaCache=null;
  function syncChatPersonaNames(wanted){
    const active=wanted&&!!DS.isSingleChatPage?.(),links=active&&enabledOption('personaOrgProfileLinks');
    if(links!==chatNamesBound){for(const type of ['click','auxclick','keydown'])document[links?'addEventListener':'removeEventListener'](type,onChatPersonaName,true);chatNamesBound=links;document.documentElement.toggleAttribute('data-ds-persona-chat-links',links);}
    if(!active){if(chatPresentationSignature){clearChatPersonaLink();clearMessageNames();chatPresentationSignature='';chatPersonaCache=null;}return;}
    applyChatPersonaLink();
    const sig=location.pathname+'|'+organizerOptions()+'|'+orgRevision+'|'+loaded;
    if(sig!==chatPresentationSignature||chatPersonaCache!==DS.state.savedPersonas){chatPresentationSignature=sig;chatPersonaCache=DS.state.savedPersonas;for(const name of document.querySelectorAll(userNameSelector))paintMessageName(name);}
  }

  async function moveToFolder(id, folders) {
    const current = cleanText(org.meta[id]?.folder || "");
    const available = folders.length ? folders.join(", ") : "none configured";
    const next = window.prompt(`Move persona to folder. Configured folders: ${available}. Leave blank for Unsorted.`, current);
    if (next === null) return;
    const cleaned = cleanText(next);
    if (cleaned && !folders.includes(cleaned)) {
      window.alert("That folder is not configured yet. Add it under Settings → Personas & Memory or Manage folders first.");
      return;
    }
    await patchPersona(id,()=>({folder:cleaned}));
    DS.applyPersonaOrganizer?.();
  }

  function closePersonaMenu(menu) {
    try {
      menu.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", code: "Escape", bubbles: true }));
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", code: "Escape", bubbles: true }));
    } catch {}
  }

  function makeMenuItem(label, icon, onClick, disabled = false) {
    const item = document.createElement("li");
    item.role = "menuitem";
    item.tabIndex = disabled ? -1 : 0;
    item.className = "ds-persona-menu-item";
    item.dataset.disabled = disabled ? "1" : "0";
    const labelEl = document.createElement("span");
    labelEl.textContent = label;
    const iconEl = document.createElement("span");
    iconEl.className = "ds-persona-menu-icon";
    iconEl.setAttribute("aria-hidden", "true");
    iconEl.textContent = icon;
    item.append(labelEl, iconEl);
    if (!disabled) {
      item.addEventListener("click", event => {
        event.preventDefault();
        event.stopPropagation();
        onClick();
      });
      item.addEventListener("keydown", event => {
        if (event.key !== "Enter" && event.key !== " ") return;
        event.preventDefault();
        onClick();
      });
    }
    return item;
  }

  function menuLooksLikePersonaMenu(menu) {
    return !!menu.querySelector("[data-translate-key^='personas:personaCard.dropdown.'], [data-testid^='MyPersonasCard-Menu'], [data-testid^='MyPersonasCard-Dropdown']");
  }

  function ensurePersonaMenuItems(folders) {
    if (!activePersonaMenuId) return;
    const entry = entriesOnPage().find(item => item.id === activePersonaMenuId);
    if (!entry) return;

    const trigger=openPersonaMenuTrigger();
    const controlled=trigger?.getAttribute('aria-controls');
    const menus = nativeMenus().filter(menu => {
      const rect = menu.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0 && ((controlled&&menu.id===controlled)||menuLooksLikePersonaMenu(menu));
    });

    const menu = menus.length===1?menus[0]:null;
    if (!menu) return;
    const existing = menu.querySelector(".ds-persona-menu-group");
    if (existing?.dataset.personaId === entry.id && existing.dataset.options===organizerOptions()) return;
    existing?.remove();

    const pageIds = currentPageOrderedIds();
    const index = pageIds.indexOf(entry.id);
    const data = org.meta[entry.id] || {};

    const wrapper = document.createElement("li");
    wrapper.role = "presentation";
    wrapper.className = "ds-persona-menu-group";
    wrapper.dataset.personaId = entry.id;
    wrapper.dataset.options=organizerOptions();
    const group = document.createElement("ul");
    group.role = "group";

    group.append(
      makeMenuItem(data.favorite ? "Remove Favorite" : "Favorite", data.favorite ? "★" : "☆", async () => {
        await patchPersona(entry.id,current=>({favorite:!current.favorite}));
        closePersonaMenu(menu);
        DS.applyPersonaOrganizer?.();
      }),
      makeMenuItem("QoL details (name, title, notes)…", "✎", () => { closePersonaMenu(menu); openMetadataDialog(entry.id,entry.name); }),
      makeMenuItem("Move to Folder…", "▣", async () => {
        closePersonaMenu(menu);
        await moveToFolder(entry.id, folders);
      }),
      makeMenuItem("Save Local Copy", "⬇", async () => {
        closePersonaMenu(menu);
        await saveLocalCopy(entry);
      }),
      makeMenuItem("Duplicate Persona", "⧉", async () => {
        closePersonaMenu(menu);
        await startDuplicate(entry);
      }),
      makeMenuItem("Move Up", "↑", async () => {
        closePersonaMenu(menu);
        await movePersona(entry.id, -1);
      }, index <= 0),
      makeMenuItem("Move Down", "↓", async () => {
        closePersonaMenu(menu);
        await movePersona(entry.id, 1);
      }, index < 0 || index >= pageIds.length - 1)
    );

    const menuFlags=['personaOrgFavorites',null,'personaOrgFolders','personaOrgLibrary','personaOrgDuplicate','personaOrgSorting','personaOrgSorting'];
    [...group.children].forEach((item,index)=>{if(index===1?!hasFields():!enabledOption(menuFlags[index]))item.remove();});
    if(!group.children.length)return;
    wrapper.appendChild(group);
    const deleteGroup = [...menu.children].find(child => cleanText(child.textContent).toLowerCase() === "delete");
    if (deleteGroup) menu.insertBefore(wrapper, deleteGroup);
    else menu.appendChild(wrapper);
  }

  function onPersonaMenuClick(event) {
    if (!organizerEnabled() || !isListRoute()) return;
    const trigger = event.target?.closest?.(MENU_TRIGGER);
    if (!trigger) return;
    const card = trigger.closest(NATIVE_CARD);
    const id = personaId(card?.querySelector("a[aria-label='edit-persona'][href*='/personas/edit/']"));
    if (!id) return;
    activePersonaMenuId = id;
    schedulePersonaReconcile(60);
  }
  const organizerEnabled=()=>!!DS.state?.settings?.enabled&&!!DS.state?.settings?.enablePersonaOrganizer;
  const isListRoute=()=>/^\/personas\/?$/.test(localPath());
  let orgListening=false, orgRevision=0;
  function onOrgChanged(changes,area){
    if(area!=='local'||!organizerEnabled()||!changes[ORG_KEY])return;
    orgRevision++;org=normalizeOrg(changes[ORG_KEY].newValue);loaded=true;
    document.getElementById("ds-persona-editor-details")?._dsRefreshMetadata?.();document.getElementById("ds-persona-details-dialog")?._dsRefreshMetadata?.();
    DS.applyPersonaOrganizer?.();DS.applyPersonaPickerOrganization?.();
  }
  function syncOrganizerResources(){
    const wanted=organizerEnabled(), menuWanted=wanted&&isListRoute();
    syncChatPersonaNames(wanted);
    if(menuWanted!==menuListenerBound){document[menuWanted?'addEventListener':'removeEventListener']('click',onPersonaMenuClick,true);menuListenerBound=menuWanted;}
    if(wanted!==orgListening){
      if(wanted)chrome.storage.onChanged.addListener(onOrgChanged);
      else {chrome.storage.onChanged.removeListener(onOrgChanged);orgRevision++;loaded=false;org={meta:{},order:[],customOrder:false,folders:[]};clearUsage();}
      orgListening=wanted;
    }
    if(!menuWanted){document.getElementById("ds-persona-folder-manager")?.remove();clearTimeout(personaReconcileTimer);personaReconcileTimer=0;activePersonaMenuId='';activeFolderSelect=null;folderSelectGuardUntil=0;}
  }
  DS.syncPersonaOrganizerResources=syncOrganizerResources;
  DS.getPersonaOrganizerRuntimeStatus=()=>({storageListener:orgListening,menuListener:menuListenerBound,loaded});

  function pickerLabels() {
    const root = DS.findNativePersonaPicker?.();
    if (!root) return [];
    return [...root.querySelectorAll("label")]
      .map(label => ({ label, input: label.querySelector("input[type='radio'][value]") }))
      .filter(item => item.input && cleanText(item.input.value))
      .map(item=>({...item,persona:typeof DS.extractPersonaFromModalLabel==='function'?DS.extractPersonaFromModalLabel(item.label):null}))
      .filter(item => typeof DS.extractPersonaFromModalLabel !== "function" || !!item.persona);
  }

  function cleanupPickerOrganization() {
    document.querySelectorAll(".ds-persona-picker-meta, .ds-persona-picker-org-toolbar").forEach(el => el.remove());
    document.querySelectorAll('label[data-ds-persona-picker-original-index]').forEach(clearIdentity);
    document.querySelectorAll('[data-ds-persona-picker-original-index]').forEach(label => {
      label.classList.remove('ds-persona-picker-group-hidden');
      label.style.removeProperty('--ds-persona-picker-order');
      delete label.dataset.dsPersonaPickerOriginalIndex;
    });
  }

  function pickerFolderOptions(items, settings) {
    const configured = parseFolders(settings);
    const seen = new Set(configured);
    for (const id of new Set([...items.map(item => item.id), ...Object.keys(org.meta)])) {
      const folder = cleanText(org.meta[id]?.folder || "");
      if (folder && !seen.has(folder)) {
        configured.push(folder);
        seen.add(folder);
      }
    }
    return configured;
  }

  function ensurePickerToolbar(parent, items, settings) {
    if (!parent) return null;
    const nativeGrid = parent.matches('[data-testid="ChoosePersona-PersonaOptions"]');
    let toolbar = nativeGrid && parent.previousElementSibling?.classList.contains('ds-persona-picker-org-toolbar')
      ? parent.previousElementSibling
      : [...parent.children].find(child => child.classList?.contains("ds-persona-picker-org-toolbar"));
    if (!toolbar) {
      toolbar = document.createElement("div");
      toolbar.className = "ds-persona-picker-org-toolbar";
      toolbar.dataset.dsOwned = "1";

      const showLabel = document.createElement("label");
      showLabel.append("Show ");
      const filter = document.createElement("select");
      filter.className = "ds-persona-picker-filter";
      filter.setAttribute("aria-label", "Filter personas by QoL group");
      filter.addEventListener("change", event => {
        DS.state.personaPickerFilter = event.target.value || "all";
        DS.applyPersonaPickerOrganization?.();
      });
      showLabel.appendChild(filter);

      const sortLabel = document.createElement("label");
      sortLabel.append("Sort ");
      const sort = document.createElement("select");
      sort.className = "ds-persona-picker-sort";
      sort.setAttribute("aria-label", "Sort personas in the picker");
      sort.addEventListener("change", event => {
        DS.state.personaPickerSort = event.target.value || "native";
        DS.applyPersonaPickerOrganization?.();
      });
      sortLabel.appendChild(sort);

      const search=document.createElement('input');search.type='search';search.className='ds-persona-picker-search';search.placeholder='Search names / titles / notes';search.setAttribute('aria-label','Search Personas');search.value=DS.state.personaPickerSearch||'';
      search.addEventListener('input',()=>{DS.state.personaPickerSearch=search.value;DS.applyPersonaPickerOrganization?.();});
      toolbar.append(showLabel, sortLabel,search,usageButton());
      if (nativeGrid) parent.before(toolbar);
      else parent.insertBefore(toolbar, parent.firstChild);
    }

    const folders = pickerFolderOptions(items, settings);
    const filterOptions = filterChoices(folders);
    const filter = toolbar.querySelector(".ds-persona-picker-filter");
    const filterSignature = JSON.stringify(filterOptions);
    if (filter && filter.dataset.dsSignature !== filterSignature) {
      filter.dataset.dsSignature = filterSignature;
      fillSelect(filter, filterOptions, DS.state.personaPickerFilter || "all");
    } else if (filter) {
      const wanted = DS.state.personaPickerFilter || "all";
      filter.value = filterOptions.some(([value]) => value === wanted) ? wanted : "all";
    }

    const sortOptions = visibleSortOptions();
    const sort = toolbar.querySelector(".ds-persona-picker-sort");
    const sortSignature = JSON.stringify(sortOptions);
    if (sort && sort.dataset.dsSignature !== sortSignature) {
      sort.dataset.dsSignature = sortSignature;
      fillSelect(sort, sortOptions, DS.state.personaPickerSort || (org.customOrder ? "custom" : "native"));
    } else if (sort) {
      const wanted = DS.state.personaPickerSort || (org.customOrder ? "custom" : "native");
      sort.value = sortOptions.some(([value]) => value === wanted) ? wanted : "native";
    }

    const usageControl=toolbar.querySelector(".ds-persona-usage-refresh");if(usageControl){usageControl.title=usageNotice+' An explicit refresh may verify your account once; no history download.';usageControl.textContent=usageScope?"Refresh observed usage":"Read saved usage";}
    showControl(filter?.parentElement,enabledOption('personaOrgFavorites')||enabledOption('personaOrgFolders'));
    showControl(sort?.parentElement,enabledOption('personaOrgSorting'));
    showControl(usageControl,enabledOption('personaOrgSorting'));
    showControl(toolbar.querySelector('.ds-persona-picker-search'),enabledOption('personaOrgSearch'));
    showControl(toolbar,hasPickerToolbar());
    return { toolbar, folders };
  }

  function applyPickerFilterAndSort(parent, items, folders) {
    let filterMode = DS.state.personaPickerFilter=allowedFilter(DS.state.personaPickerFilter || "all",folders);
    if (filterMode.startsWith('folder:') && !folders.includes(filterMode.slice(7))) {
      filterMode = DS.state.personaPickerFilter = 'all';
    }
    const sortMode = DS.state.personaPickerSort=allowedSort(DS.state.personaPickerSort || (org.customOrder ? "custom" : "native"));
    const configuredFolders = new Set((folders || []).map(cleanText));

    const sorted = [...items].sort((a, b) => {
      if (sortMode === "custom") {
        return rankFor(a.id) - rankFor(b.id) || Number(a.label.dataset.dsPersonaPickerOriginalIndex || 0) - Number(b.label.dataset.dsPersonaPickerOriginalIndex || 0);
      }
      const ranked=usageSort(sortMode,a,b,a.persona?.name||a.label.textContent,b.persona?.name||b.label.textContent);if(ranked!==null)return ranked;
      if (sortMode === "favorites") {
        const af = !!org.meta[a.id]?.favorite;
        const bf = !!org.meta[b.id]?.favorite;
        if (af !== bf) return af ? -1 : 1;
        return cleanText(a.persona?.name || a.label.textContent).localeCompare(cleanText(b.persona?.name || b.label.textContent), undefined, { sensitivity: "base" });
      }
      return Number(a.label.dataset.dsPersonaPickerOriginalIndex || 0) - Number(b.label.dataset.dsPersonaPickerOriginalIndex || 0);
    });

    // Visual order only: preserve React's ownership of its radio children.
    // Native tab/radio navigation stays in the site's DOM order.
    sorted.forEach((item, index) => {
      const value = sortMode === 'native' ? '' : String(index);
      if (item.label.style.getPropertyValue('--ds-persona-picker-order') !== value) {
        if (value) item.label.style.setProperty('--ds-persona-picker-order', value);
        else item.label.style.removeProperty('--ds-persona-picker-order');
      }
    });

    for (const item of sorted) {
      const data = org.meta[item.id] || {};
      const folder = cleanText(data.folder || "");
      let show = true;
      if (filterMode === "favorites") show = !!data.favorite;
      else if (filterMode === "unsorted") show = !folder || !configuredFolders.has(folder);
      else if (filterMode.startsWith("folder:")) show = folder === filterMode.slice(7);
      const query=enabledOption("personaOrgSearch")?cleanText(DS.state.personaPickerSearch).toLowerCase():"";
      if(query&&show)show=`${item.persona?.name||item.label.textContent} ${fieldEnabled("alias")?data.alias||"":""} ${fieldEnabled("title")?data.title||"":""} ${fieldEnabled("note")?data.note||"":""} ${enabledOption("personaOrgFolders")?folder:""}`.toLowerCase().includes(query);
      const hidden = !show;
      if (item.label.classList.contains("ds-persona-picker-group-hidden") !== hidden) {
        item.label.classList.toggle("ds-persona-picker-group-hidden", hidden);
      }
    }
  }

  function addPickerMeta(label, id, settings) {
    const existing = label.querySelector(".ds-persona-picker-meta");
    if (!settings.personaShowLocalMetaInPicker) {
      existing?.remove();clearIdentity(label);
      return;
    }

    paintIdentity(label,id,true);
    const data = visibleMetadata(id);
    const folder = enabledOption('personaOrgFolders')?cleanText(org.meta[id]?.folder):'';
    const note = notePreview(cleanText(data.note));
    const title = cleanText(data.title);
    const favorite = enabledOption('personaOrgFavorites')&&!!org.meta[id]?.favorite;
    const alias=cleanText(data.alias);
    const showUsage=enabledOption("personaOrgSorting")&&!!usageScope&&USAGE_MODES.has(DS.state.personaPickerSort);
    const observed=showUsage?usage.get(String(id).toLowerCase()):null;
    if (!folder && !note && !title && !favorite && !alias && !showUsage) {
      existing?.remove();
      return;
    }

    const signature = `${folder}\n${note}\n${title}\n${favorite}\n${alias}\n${showUsage?usageLabel(observed):""}`;
    if (existing?.dataset.dsPersonaPickerMetaSignature === signature) return;
    existing?.remove();

    const description = label.querySelector("[data-testid='PersonaCard-Highlights'], span.line-clamp-3, span[class*='line-clamp-3']");
    const content = description?.parentElement || label.querySelector("div.flex.flex-col") || label;
    const meta = document.createElement("div");
    meta.className = "ds-persona-picker-meta";
    meta.dataset.dsPersonaPickerMetaSignature = signature;
    if(title){const line=document.createElement('span');line.className='ds-persona-title';line.textContent=title;line.title=title;meta.append(line);}
    if(alias){const line=document.createElement('span');line.className='ds-persona-picker-note';line.textContent=label.querySelector('.ds-persona-alias')?'Chat name: '+cleanText(label.querySelector('[data-testid="PersonaCard-Name"]')?.textContent||label.querySelector('img[alt]')?.alt||''):'Display name: '+alias;meta.append(line);}

    if(showUsage){const detail=document.createElement("span");detail.className="ds-persona-picker-note";detail.textContent=usageLabel(observed);detail.title=usageNotice;meta.appendChild(detail);}
    if (favorite) {
      const star = document.createElement("span");
      star.className = "ds-persona-picker-folder";
      star.textContent = "★ Favorite";
      meta.appendChild(star);
    }
    if (folder) {
      const folderChip = document.createElement("span");
      folderChip.className = "ds-persona-picker-folder";
      folderChip.textContent = folder;
      meta.appendChild(folderChip);
    }
    if (note) {
      const noteEl = document.createElement("span");
      noteEl.className = "ds-persona-picker-note";
      noteEl.textContent = "Notes: " + note;
      noteEl.title = note;
      meta.appendChild(noteEl);
    }
    if (description && description.parentElement === content) content.insertBefore(meta, description);
    else content.appendChild(meta);
  }

  DS.applyPersonaPickerOrganization = async function applyPersonaPickerOrganization() {
    const settings = DS.state?.settings || {};
    syncOrganizerResources();
    if (!settings.enabled || !settings.enablePersonaOrganizer) {
      cleanupPickerOrganization();
      return;
    }

    const route=location.href, picker=DS.findNativePersonaPicker?.();
    if(!picker)return;
    try { await ensureLoaded(); } catch { return; }
    if (!loaded) return;
    if (!DS.state?.settings?.enabled || !DS.state?.settings?.enablePersonaOrganizer) { cleanupPickerOrganization(); return; }
    if(location.href!==route||DS.findNativePersonaPicker?.()!==picker)return;
    if(enabledOption("personaOrgSorting")&&usageScope&&USAGE_MODES.has(DS.state.personaPickerSort)&&(await Promise.resolve(DS.readObservedAccountScope?.()).catch(()=>null))?.scope!==usageScope){clearUsage();}
    if(location.href!==route||DS.findNativePersonaPicker?.()!==picker)return;
    const rawItems = pickerLabels();
    if (!rawItems.length) return;
    DS.state.personaOrganizerWasActive = true;

    if(!enabledOption("personaOrgSearch"))DS.state.personaPickerSearch="";
    DS.state.personaPickerFilter ||= "all";
    DS.state.personaPickerSort ||= org.customOrder ? "custom" : "native";

    const byParent = new Map();
    for (const item of rawItems) {
      const id = cleanText(item.input.value);
      const persona = item.persona;
      if (!byParent.has(item.label.parentElement)) byParent.set(item.label.parentElement, []);
      const group = byParent.get(item.label.parentElement);
      if (item.label.parentElement.matches('[data-testid="ChoosePersona-PersonaOptions"]') || !item.label.dataset.dsPersonaPickerOriginalIndex) {
        if(item.label.dataset.dsPersonaPickerOriginalIndex!==String(group.length))item.label.dataset.dsPersonaPickerOriginalIndex = String(group.length);
      }
      group.push({ ...item, id, persona });
      addPickerMeta(item.label, id, settings);
    }

    for (const [parent, group] of byParent) {
      if (!parent) continue;
      const { folders } = ensurePickerToolbar(parent, group, settings) || { folders: [] };
      applyPickerFilterAndSort(parent, group, folders);
    }
  };

  DS.sortPersonasByOrganization = function sortPersonasByOrganization(personas) {
    if (!enabledOption("personaOrgSorting") || !org.customOrder || !Array.isArray(personas)) return personas;
    return [...personas].sort((a, b) => rankFor(a?.id) - rankFor(b?.id));
  };

  function cleanup() {
    syncOrganizerResources();
    clearTimeout(personaReconcileTimer);
    personaReconcileTimer = 0;
    document.getElementById("ds-persona-organizer-toolbar")?.remove();
    document.getElementById("ds-persona-folder-manager")?.remove();
    document.getElementById("ds-persona-local-library-modal")?.remove();
    document.querySelectorAll(".ds-persona-org-actions, .ds-persona-local-note, .ds-persona-menu-group, #ds-persona-duplicate-notice, .ds-persona-history-link,.ds-persona-metadata-edit, .ds-persona-title, #ds-persona-editor-details, #ds-persona-details-dialog, #ds-persona-chat-profile").forEach(el => el.remove());
    clearIdentity();
    document.querySelectorAll(".ds-persona-org-hidden, .ds-persona-drop-target, .ds-persona-dragging").forEach(el => {
      el.classList.remove("ds-persona-org-hidden", "ds-persona-drop-target", "ds-persona-dragging");
    });

    const byParent = new Map();
    document.querySelectorAll("[data-ds-persona-original-index]").forEach(card => {
      const parent = card.parentElement;
      if (!parent) return;
      if (!byParent.has(parent)) byParent.set(parent, []);
      byParent.get(parent).push(card);
    });
    for (const [parent, cards] of byParent) {
      cards
        .sort((a, b) => Number(a.dataset.dsPersonaOriginalIndex || 0) - Number(b.dataset.dsPersonaOriginalIndex || 0))
        .forEach(card => parent.appendChild(card));
    }

    cleanupPickerOrganization();
    DS.state.personaOrganizerWasActive = false;
  }

  DS.applyPersonaOrganizer = async function applyPersonaOrganizer() {
    const settings = DS.state?.settings || {};
    const onListPage = isListRoute();
    const onCreatePage = /^\/personas\/create\/?$/.test(localPath());
    const editorId=editRouteId();
    if(!editorId)document.getElementById('ds-persona-editor-details')?.remove();
    if(!onListPage||!hasFields())document.getElementById('ds-persona-details-dialog')?.remove();
    document.getElementById("ds-persona-details-dialog")?._dsApplyFieldVisibility?.();
    if(!enabledOption("personaOrgFolders"))document.getElementById("ds-persona-folder-manager")?.remove();
    if(!enabledOption("personaOrgLibrary"))document.getElementById("ds-persona-local-library-modal")?.remove();
    if(!DS.isSingleChatPage?.())clearChatPersonaLink();
    const route = location.href;
    syncOrganizerResources();

    if (!settings.enabled || !settings.enablePersonaOrganizer) {
      if (DS.state.personaOrganizerWasActive) cleanup();
      return;
    }

    // SpicyChat can be interacted with before QoL has finished initializing.
    // If its native Persona menu is already open, leave the card DOM completely
    // alone until that menu closes. Mounting controls/reordering at this point
    // can attach QoL into a transient React layout and shift the whole card UI.
    if (onListPage && personaNativeMenuOpen()) {
      const trigger = openPersonaMenuTrigger();
      const link = trigger?.closest(NATIVE_CARD)
        ?.querySelector("a[aria-label='edit-persona'][href*='/personas/edit/']");
      const id = personaId(link);
      if (id) activePersonaMenuId = id;
      DS.state.personaOrganizerWasActive = true;
      if(loaded)ensurePersonaMenuItems(parseFolders(settings));
      schedulePersonaReconcile(160);
      return;
    }

    // Re-appending a Persona card or rewriting its native <select> while the
    // folder picker is open closes the browser popup in Chromium and Firefox.
    // Hold organizer reconciliation until that interaction has finished.
    if (onListPage && folderSelectInteractionActive()) {
      DS.state.personaOrganizerWasActive = true;
      return;
    }

    try { await ensureLoaded(); } catch { return; }

    if (!loaded || !organizerEnabled() || location.href!==route) return;
    if (onCreatePage) {
      DS.state.personaOrganizerWasActive = true;
      await applyDuplicateDraft();
      return;
    }

    if (!onListPage) {
      DS.state.personaOrganizerWasActive=true;
      if(editorId){applyEditorDetails(editorId);return;}
      syncChatPersonaNames(true);
      await DS.applyPersonaPickerOrganization?.();
      return;
    }

    DS.state.personaOrganizerWasActive = true;
    DS.state.personaOrgFilter ||= "all";
    DS.state.personaOrgSort ||= org.customOrder ? "custom" : "native";

    const folders = parseFolders(settings);
    const entries = entriesOnPage();
    if(enabledOption("personaOrgSorting"))await ensureOrder(entries);
    if(!enabledOption("personaOrgSearch"))DS.state.personaOrgLocalSearch="";
    if (!organizerEnabled() || location.href!==route) return;

    if(enabledOption("personaOrgSorting")&&usageScope&&USAGE_MODES.has(DS.state.personaOrgSort)&&(await Promise.resolve(DS.readObservedAccountScope?.()).catch(()=>null))?.scope!==usageScope){clearUsage();}
    if(!organizerEnabled()||location.href!==route)return;
    entries.forEach(entry => ensureCardControls(entry, folders));
    ensureToolbar(folders);
    applySort(entries);
    applyFilter(entries, folders);
    ensurePersonaMenuItems(folders);
  };

  DS.removePersonaPickerOrganization = cleanupPickerOrganization;
  DS.removePersonaOrganizer = cleanup;

  syncOrganizerResources();
})();

}
