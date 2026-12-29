if (!window.__DSQ_TAB_GATE__?.paused) {
(() => {
  "use strict";

  const DS = window.DragonScriptQoL;
  const ORG_KEY = "personaOrganization";
  const DUPLICATE_DRAFT_KEY = "personaDuplicateDraft";
  const DUPLICATE_SESSION_KEY = "dsPersonaDuplicateDraft";
  const DUPLICATE_MAX_AGE = 10 * 60 * 1000;

  let org = { meta: {}, order: [], customOrder: false, folders: [], folderOrder: [] };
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
  const organizerOptions=()=>JSON.stringify(['personaOrgDisplayNames','personaOrgTitles','personaOrgNotes','personaOrgSorting','personaOrgSearch','personaOrgFavorites','personaOrgFolders','personaOrgFolderNavigator','personaOrgLibrary','personaOrgDuplicate','personaOrgProfileLinks','personaOrgChatNameMode','personaShowLocalMetaInPicker','personaFullBackupEnabled'].map(k=>DS.state?.settings?.[k]));
  DS.personaOrganizerOptionsSignature=organizerOptions;
  function visibleMetadata(id){const data=metadataFor(id);for(const key of metadataFields)if(!fieldEnabled(key))data[key]='';return data;}
  function visibleSortOptions(){return SORT_OPTIONS.filter(([mode])=>mode==='native'||(enabledOption('personaOrgSorting')&&(!mode.startsWith('alias')||fieldEnabled('alias'))&&(!mode.startsWith('title')||fieldEnabled('title'))&&(!mode.startsWith('created-')||enabledOption('personaOrgLibrary'))&&(mode!=='favorites'||enabledOption('personaOrgFavorites'))));}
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

  const SORT_OPTIONS = [["native", "SpicyChat order"], ["custom", "Custom order"], ["name", "Name A–Z"], ["name-desc", "Name Z–A"], ["alias", "QoL name A–Z"], ["alias-desc", "QoL name Z–A"], ["title", "Title A–Z"], ["title-desc", "Title Z–A"], ["favorites", "Favorites first"], ["usage-desc", "Observed chats: most"], ["usage-asc", "Observed chats: least"], ["used-recent", "Last observed chat"], ["created-recent", "Native creation: newest"], ["created-oldest", "Native creation: oldest"], ["messages-desc", "Saved messages: most"], ["messages-asc", "Saved messages: least"], ["user-desc", "Saved user messages: most"], ["user-asc", "Saved user messages: least"]];
  const USAGE_MODES = new Set(["usage-desc","usage-asc","used-recent","messages-desc","messages-asc","user-desc","user-asc"]);
  const isEvidenceSort=mode=>USAGE_MODES.has(mode)||mode==='created-recent'||mode==='created-oldest';
  const messageMode=mode=>/^(messages|user)-/.test(mode);
  let creationDates=new Map();
  let usage = new Map(), usageScope = '', usageLoading = false, usageNotice = 'Read saved usage to sort by local chat and message history.';
  function clearUsage(){usage.clear();creationDates.clear();usageScope='';usageNotice='Read saved usage to sort by local chat and message history.';}
  function creationLabel(id){const v=creationDates.get(String(id).toLowerCase());return v?'Native creation: '+new Date(v).toLocaleDateString():'Native creation date unknown';}
  function usageLabel(v){return v?`${v.count} observed chats${v.messageChats?` · ${v.records.toLocaleString()} saved messages (${v.user.toLocaleString()} user; ${v.messageChats} chats${v.partialChats?', partial histories included':''})`:' · saved message count unknown'}`:'Usage unknown';}
  function usageSort(mode,a,b,nameA,nameB) {
    const nameCmp=(x,y)=>cleanText(x).localeCompare(cleanText(y),undefined,{sensitivity:'base',numeric:true});
    const fallback=nameCmp(nameA,nameB)||String(a.id).localeCompare(String(b.id));
    if(mode==='name'||mode==='name-desc')return (mode==='name-desc'?-1:1)*nameCmp(nameA,nameB)||String(a.id).localeCompare(String(b.id));
    if(mode==='title'||mode==='title-desc')return (mode==='title-desc'?-1:1)*nameCmp(org.meta[a.id]?.title||nameA,org.meta[b.id]?.title||nameB)||fallback;
    if(mode==='alias'||mode==='alias-desc')return (mode==='alias-desc'?-1:1)*nameCmp(org.meta[a.id]?.alias||nameA,org.meta[b.id]?.alias||nameB)||fallback;
    if(mode==='created-recent'||mode==='created-oldest'){
      const av=creationDates.get(String(a.id).toLowerCase()),bv=creationDates.get(String(b.id).toLowerCase());
      return !av||!bv?(bv?1:0)-(av?1:0)||fallback:(mode==='created-recent'?bv-av:av-bv)||fallback;
    }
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
      let result=null;let verifiedCreation=new Map();
      if(!DS.isNativeAndroidStorage?.()){
        let key=null;
        if(typeof nativeId==='string'&&nativeId&&nativeId.length<=160&&!/[\s\x00-\x1f\x7f]/.test(nativeId)){
          const normalized=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(nativeId)?nativeId.toLowerCase():nativeId;
          const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode('dsq-your-stats-native-account-v1:'+normalized));
          key=Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('');
        }
        if(!await stillCurrent())throw Error('Account or page changed.');
        if(key&&enabledOption('personaOrgLibrary'))try{
          const libraryKey='dsqPersonaLibraryV1:'+key,db=(await DS.storageGet([libraryKey],{strict:true}))?.[libraryKey];
          if(db?.scope===key&&await stillCurrent())for(const row of db.rows||[]){
            const data=row.versions?.find(v=>v.id===row.head)?.data,id=String(data?.nativeId||'').toLowerCase(),v=data?.createdAt;
            const at=typeof v==='number'?v:typeof v==='string'&&/^\d{4}-\d{2}-\d{2}T/.test(v)?Date.parse(v):NaN;
            if(data?.settled===true&&row.ids?.includes(id)&&PERSONA_UUID.test(id)&&Number.isFinite(at)&&at>=946684800000&&at<=Date.now()+86400000)verifiedCreation.set(id,at);
          }
        }catch{}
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
        if(!group?.rows&&!verifiedCreation.size)throw Error('No saved Persona history. Import history in Your Stats or enable Remember last Persona per bot.');
        for(const row of Object.values(group?.rows||{})){
          if(!row?.persona||row.conflict||!row.userAt)continue;
          const id=String(row.persona).toLowerCase(),old=usage.get(id)||{count:0,at:0,messageChats:0};
          usage.set(id,{...old,count:old.count+1,at:Math.max(old.at,Number(row.userAt)||0)});
        }
        usageScope=account.scope;usageNotice=`Observed chats only (${usage.size} Personas${group?.limited?', history capped':''}); saved message counts unavailable on this device or in this session.`;
      }
      creationDates=verifiedCreation;
      usageNotice+=' Native creation date available for '+creationDates.size+' Personas from verified saved copies.';
    }catch(e){clearUsage();usageNotice=e.message||'Usage unavailable';}
    finally{usageLoading=false;DS.setQuickStatus?.(usageNotice);DS.applyPersonaOrganizer?.();}
  }
  function usageButton(){const b=document.createElement('button');b.type='button';b.className='ds-persona-usage-refresh';b.textContent='Read saved usage / dates';b.title=usageNotice+' An explicit refresh may verify your account once; no history download.';b.addEventListener('click',e=>{e.preventDefault();e.stopPropagation();void refreshObservedUsage();});return b;}
  function configuredFolders(settings) {return [...new Set(String(settings.personaFolders || "").split(/\r?\n|,/).map(cleanText).filter(Boolean))];}
  function orderedFolders(source,settings) {
    const all=[...new Set([...configuredFolders(settings),...source.folders,...Object.values(source.meta).map(v=>cleanText(v?.folder)).filter(Boolean)])], known=new Set(all);
    return [...new Set([...(source.folderOrder||[]).filter(f=>known.has(f)),...all])];
  }
  function parseFolders(settings) {return orderedFolders(org,settings);}
  function folderNavEnabled(){return enabledOption('personaOrgFolders')&&DS.state?.settings?.personaOrgFolderNavigator===true;}
  // A local folder browser; native radio options/cards are never cloned or moved here.
  function renderFolderNav(toolbar,items,folders,mode,picker=false){
    if(!toolbar)return;let nav=toolbar.querySelector('.ds-persona-folder-nav');
    if(!folderNavEnabled()){nav?.remove();return;}
    if(!nav){nav=document.createElement('div');nav.className='ds-persona-folder-nav';nav.dataset.dsOwned='1';nav.setAttribute('role','group');nav.setAttribute('aria-label','Browse Persona folders');toolbar.append(nav);}
    const unique=new Set(),counts=new Map();let favorites=0;
    for(const item of items){if(!item.id||unique.has(item.id))continue;unique.add(item.id);const f=cleanText(org.meta[item.id]?.folder);counts.set(f,(counts.get(f)||0)+1);if(org.meta[item.id]?.favorite)favorites++;}
    const rows=filterChoices(folders).map(([key,label])=>[key,label,key==='all'?unique.size:key==='favorites'?favorites:key==='unsorted'?counts.get('')||0:counts.get(key.slice(7))||0]);
    const sig=JSON.stringify([rows,mode]);if(nav.dataset.signature===sig)return;nav.dataset.signature=sig;
    const frag=document.createDocumentFragment();
    for(const [key,label,n] of rows){const b=document.createElement('button');b.type='button';b.textContent=label+' ('+n+')';b.title=label+' — '+n+' Persona(s) loaded here';b.setAttribute('aria-pressed',String(key===mode));b.onclick=e=>{e.preventDefault();e.stopPropagation();DS.state[picker?'personaPickerFilter':'personaOrgFilter']=key;if(picker)DS.applyPersonaPickerOrganization?.();else DS.applyPersonaOrganizer?.();};frag.append(b);}
    nav.replaceChildren(frag);
  }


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
      folders: normalizeOrder(next.folders).map(cleanText).filter(Boolean),
      folderOrder: normalizeOrder(next.folderOrder)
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
    const showUsage=enabledOption("personaOrgSorting")&&!!usageScope&&isEvidenceSort(DS.state.personaOrgSort);
    const observed=showUsage?usage.get(String(entry.id).toLowerCase()):null;
    const details=[data.alias?['Chat name',entry.name]:null,data.note?['Notes',notePreview(data.note)]:null,showUsage?['Evidence',String(DS.state.personaOrgSort).startsWith('created-')?creationLabel(entry.id):usageLabel(observed)]:null].filter(Boolean);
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
    if (!search) return document.querySelector("a[href$='/personas/create']")?.parentElement || document.querySelector("[data-translate-key='personas:page.title']")?.parentElement?.parentElement || null;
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
    const folderList=el('div');folderList.className='ds-persona-folder-reorder';folderList.setAttribute('aria-label','Folder order');let draggingFolder='';
    const list=el('div');list.style.cssText='max-height:38vh;overflow:auto;display:grid;gap:6px';
    const selected=new Set(), expected=new Map();let busy=false, shown=[];
    function current(){return organizerEnabled()&&isListRoute()&&location.href===route&&dialog.isConnected;}
    function rebuild(){
      const folders=parseFolders(DS.state.settings||{}), d=dest.value,t=target.value;
      folderList.replaceChildren();
      for(const f of folders){
        const row=el('div'),label=el('span',f),i=folders.indexOf(f);row.className='ds-persona-folder-reorder-item';
        const grip=el('span','↕');grip.draggable=true;grip.title='Drag to reorder folder';
        grip.ondragstart=e=>{draggingFolder=f;e.dataTransfer.setData('text/plain',f);e.dataTransfer.effectAllowed='move';};
        grip.ondragend=()=>draggingFolder='';row.ondragover=e=>{if(draggingFolder&&draggingFolder!==f)e.preventDefault();};
        row.ondrop=e=>{e.preventDefault();const from=draggingFolder;draggingFolder='';if(from&&from!==f)void reorderFolder(from,f);};
        const up=button('↑',()=>void reorderFolder(f,folders[i-1])),down=button('↓',()=>void reorderFolder(f,folders[i+1]));up.disabled=i===0;down.disabled=i===folders.length-1;up.setAttribute('aria-label','Move '+f+' up');down.setAttribute('aria-label','Move '+f+' down');
        row.append(grip,label,up,down);folderList.append(row);
      }
      fillSelect(dest,[["","Unsorted"],...folders.map(f=>[f,f])],d);
      const counts=new Map();for(const v of Object.values(org.meta)){const f=cleanText(v?.folder);if(f)counts.set(f,(counts.get(f)||0)+1);}
      fillSelect(target,[["","Choose folder"],...folders.map(f=>[f,`${f} (${counts.get(f)||0})`])],t);
      const q=cleanText(search.value).toLowerCase();shown=[...new Map(entriesOnPage().map(v=>[v.id,v])).values()].filter(v=>`${v.name} ${org.meta[v.id]?.alias||''} ${org.meta[v.id]?.folder||''} ${org.meta[v.id]?.title||''} ${org.meta[v.id]?.note||''}`.toLowerCase().includes(q));
      const frag=document.createDocumentFragment();for(const v of shown){const label=el('label');label.style.cssText='display:flex;gap:8px;align-items:center';const check=el('input');check.type='checkbox';check.checked=selected.has(v.id);check.onchange=()=>{if(check.checked){selected.add(v.id);expected.set(v.id,cleanText(org.meta[v.id]?.folder));}else{selected.delete(v.id);expected.delete(v.id);}status.textContent=`${selected.size} selected`;};label.append(check,el('span',`${v.name}${org.meta[v.id]?.alias?' · '+org.meta[v.id].alias:''} — ${org.meta[v.id]?.folder||'Unsorted'}`));frag.append(label);}list.replaceChildren(frag);
    }
    async function change(transform,onSaved){if(busy||!current())return;busy=true;try{const ok=await commitOrg(fresh=>{if(!current())throw Error('Page changed');return transform(fresh);});if(ok){onSaved?.();status.textContent='Saved';rebuild();schedulePersonaReconcile(160);}else status.textContent='Could not save; review current folders and retry.';}finally{busy=false;}}
    async function reorderFolder(from,to){if(!from||!to||from===to)return;await change(fresh=>{const order=orderedFolders(fresh,DS.state.settings||{}),i=order.indexOf(from),j=order.indexOf(to);if(i<0||j<0)throw Error('Folders changed; reopen the manager');order.splice(i,1);order.splice(j,0,from);return {...fresh,folderOrder:order};});}
    const validName=()=>{const v=cleanText(name.value);if(!v||v.length>80||/[,\r\n]/.test(name.value)){status.textContent='Enter a folder name without commas or line breaks.';return null;}return v;};
    const exists=(fresh,v)=>[...configuredFolders(DS.state.settings||{}),...fresh.folders,...Object.values(fresh.meta).map(x=>cleanText(x?.folder))].some(x=>x.toLowerCase()===v.toLowerCase());
    const selectedFolder=()=>{const f=target.value;if(!f){status.textContent='Choose a folder first.';return null;}if(configuredFolders(DS.state.settings||{}).includes(f)){status.textContent='This folder comes from Settings. Edit its name there; you can still move its Personas here.';return null;}return f;};
    function folderMembers(f,meta){return Object.keys(meta).filter(id=>cleanText(meta[id]?.folder)===f).sort();}
    function changeFolder(remove){const f=selectedFolder(),v=remove?'':validName();if(!f||(!remove&&!v))return;const before=folderMembers(f,org.meta);if(remove&&!window.confirm(`Remove folder ${f}? ${before.length} Personas become Unsorted. No Personas are deleted.`))return;
      void change(fresh=>{if(JSON.stringify(folderMembers(f,fresh.meta))!==JSON.stringify(before)||!exists(fresh,f))throw Error('Folder membership changed; review again');if(!remove&&exists(fresh,v))throw Error('Folder already exists');const meta={...fresh.meta};for(const id of before)meta[id]={...meta[id],folder:v};return {...fresh,meta,folders:[...fresh.folders.filter(x=>x!==f),...(remove?[]:[v])],folderOrder:orderedFolders(fresh,DS.state.settings||{}).flatMap(x=>x===f?(remove?[]:[v]):[x])};});}
    const create=button('Create folder',()=>{const v=validName();if(v)void change(fresh=>{if(exists(fresh,v))throw Error('Folder already exists');return {...fresh,folders:[...fresh.folders,v]};});});
    const move=button('Move selected',()=>{const ids=[...selected],folder=dest.value;if(!ids.length){status.textContent='Select Personas first.';return;}void change(fresh=>{if(folder&&!exists(fresh,folder))throw Error('Destination missing');const live=new Set(entriesOnPage().map(v=>v.id));if(ids.some(id=>!live.has(id)||cleanText(fresh.meta[id]?.folder)!==expected.get(id)))throw Error('Selected Personas changed; clear and select again');const meta={...fresh.meta};for(const id of ids)meta[id]={...meta[id],folder};return {...fresh,meta};},()=>{selected.clear();expected.clear();});});
    search.oninput=rebuild;
    const controls=(...nodes)=>{const row=el('div');row.className='ds-persona-library-actions';row.style.cssText='display:flex;flex-wrap:wrap;gap:8px;margin:8px 0;align-items:center';row.append(...nodes);return row;};
    dialog.append(el('h3','Persona folders'),status,controls(name,create),controls(target,button('Rename folder',()=>changeFolder(false)),button('Remove folder',()=>changeFolder(true))),folderList,el('hr'),controls(search,button('Select shown',()=>{for(const v of shown){if(!selected.has(v.id)){selected.add(v.id);expected.set(v.id,cleanText(org.meta[v.id]?.folder));}}rebuild();status.textContent=`${selected.size} selected`;}),button('Clear selection',()=>{selected.clear();expected.clear();rebuild();status.textContent='Selection cleared';})),list,controls(dest,move,button('Close',()=>dialog.close())));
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

    const usageControl=toolbar.querySelector(".ds-persona-usage-refresh");if(usageControl){usageControl.title=usageNotice+' An explicit refresh may verify your account once; no history download.';usageControl.textContent=usageScope?"Refresh usage / dates":"Read saved usage / dates";}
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
    const triggerId=personaId(trigger?.closest(NATIVE_CARD)?.querySelector("a[aria-label='edit-persona'][href*='/personas/edit/']"));
    if (!triggerId || triggerId !== entry.id) return;
    const controlled=trigger?.getAttribute('aria-controls');
    const menus = nativeMenus().filter(menu => {
      const rect = menu.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0 && ((controlled&&menu.id===controlled)||menuLooksLikePersonaMenu(menu));
    });

    const menu = menus.length===1?menus[0]:null;
    if (!menu) return;
    // A React portal with lost positioning can be visibly stranded at the
    // viewport origin. Only repair that proven anomaly for the matched open
    // trigger; never move a correctly positioned native menu.
    const rect=menu.getBoundingClientRect(),anchor=trigger.getBoundingClientRect();
    if(rect.left<=2&&rect.top<=2&&(anchor.left>80||anchor.top>80)){
      const x=Math.max(8,Math.min(anchor.right-rect.width,innerWidth-rect.width-8));
      const y=Math.max(8,Math.min(anchor.bottom+4,innerHeight-rect.height-8));
      if(getComputedStyle(menu).position==="fixed"){
        menu.style.setProperty("left",x+"px");menu.style.setProperty("top",y+"px");
        menu.style.setProperty("right","auto");menu.style.setProperty("bottom","auto");
      }
    }
    const existing = menu.querySelector(".ds-persona-menu-group");
    if (existing?.dataset.personaId === entry.id && existing.dataset.options===organizerOptions() && existing.dataset.backupReady===String(typeof DS.backupSinglePersona==="function")) return;
    existing?.remove();

    const pageIds = currentPageOrderedIds();
    const index = pageIds.indexOf(entry.id);
    const data = org.meta[entry.id] || {};

    const wrapper = document.createElement("li");
    wrapper.role = "presentation";
    wrapper.className = "ds-persona-menu-group";
    wrapper.dataset.personaId = entry.id;
    wrapper.dataset.options=organizerOptions();
    wrapper.dataset.backupReady=String(typeof DS.backupSinglePersona==="function");
    const group = document.createElement("ul");
    group.role = "group";

    // Keep native actions (including Make Default and Delete) in their original
    // menu and order. A tall injected menu can extend outside the native portal.
    // A single entry opens a separate, accessible QoL action dialog instead.
    const actions = [
      [enabledOption("personaOrgFavorites"), data.favorite ? "Remove Favorite" : "Favorite", data.favorite ? "★" : "☆", async () => {
        await patchPersona(entry.id,current=>({favorite:!current.favorite})); DS.applyPersonaOrganizer?.();
      }],
      [hasFields(), "QoL details (name, title, notes)…", "✎", () => openMetadataDialog(entry.id,entry.name)],
      [enabledOption("personaOrgFolders"), "Move to Folder…", "▣", () => moveToFolder(entry.id, folders)],
      [enabledOption("personaOrgLibrary"), "Save Local Copy", "⬇", () => saveLocalCopy(entry)],
      [DS.state?.settings?.personaFullBackupEnabled === true && typeof DS.backupSinglePersona === "function", "Download Persona backup", "⬇", () => DS.backupSinglePersona(entry.id)],
      [enabledOption("personaOrgDuplicate"), "Duplicate Persona", "⧉", () => startDuplicate(entry)],
      [enabledOption("personaOrgSorting"), "Move Up", "↑", () => movePersona(entry.id,-1), index <= 0],
      [enabledOption("personaOrgSorting"), "Move Down", "↓", () => movePersona(entry.id,1), index < 0 || index >= pageIds.length - 1]
    ].filter(([visible]) => visible);
    if(!actions.length)return;
    group.append(makeMenuItem("QoL Persona actions…","›",()=>{
      if (!organizerEnabled() || !isListRoute() || personaId(openPersonaMenuTrigger()?.closest(NATIVE_CARD)?.querySelector("a[aria-label='edit-persona'][href*='/personas/edit/']")) !== entry.id) return;
      closePersonaMenu(menu);
      document.getElementById("ds-persona-actions-dialog")?.remove();
      const dialog=document.createElement("dialog");
      dialog.id="ds-persona-actions-dialog";dialog.dataset.dsOwned="1";
      dialog.setAttribute("aria-label","QoL Persona actions");
      const title=document.createElement("h3");title.textContent=entry.name;
      const close=document.createElement("button");close.type="button";close.textContent="Close";
      const dismiss=()=>{try{dialog.close();}catch{}dialog.remove();};
      close.addEventListener("click",dismiss);
      const list=document.createElement("div");list.className="ds-persona-actions-list";
      for(const [,label,icon,action,disabled] of actions){
        const button=document.createElement("button");button.type="button";button.textContent=icon+" "+label;button.disabled=!!disabled;
        button.addEventListener("click",()=>{
          dismiss();
          if(!organizerEnabled()||!isListRoute()||!entriesOnPage().some(v=>v.id===entry.id))return;
          Promise.resolve().then(action).catch(error=>DS.setQuickStatus?.(String(error?.message||"Persona action failed"),true));
        });
        list.append(button);
      }
      dialog.append(title,list,close);
      dialog.addEventListener("close",()=>dialog.remove(),{once:true});
      document.body.append(dialog);
      try{dialog.showModal();}catch{dialog.setAttribute("open","");}
    }));
    wrapper.appendChild(group);
    menu.appendChild(wrapper);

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
      else {chrome.storage.onChanged.removeListener(onOrgChanged);orgRevision++;loaded=false;org={meta:{},order:[],customOrder:false,folders:[],folderOrder:[]};clearUsage();}
      orgListening=wanted;
    }
    if(!menuWanted){document.getElementById("ds-persona-folder-manager")?.remove();document.getElementById("ds-persona-actions-dialog")?.remove();clearTimeout(personaReconcileTimer);personaReconcileTimer=0;activePersonaMenuId='';activeFolderSelect=null;folderSelectGuardUntil=0;}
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

    const usageControl=toolbar.querySelector(".ds-persona-usage-refresh");if(usageControl){usageControl.title=usageNotice+' An explicit refresh may verify your account once; no history download.';usageControl.textContent=usageScope?"Refresh usage / dates":"Read saved usage / dates";}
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
    const showUsage=enabledOption("personaOrgSorting")&&!!usageScope&&isEvidenceSort(DS.state.personaPickerSort);
    const observed=showUsage?usage.get(String(id).toLowerCase()):null;
    if (!folder && !note && !title && !favorite && !alias && !showUsage) {
      existing?.remove();
      return;
    }

    const evidenceLabel=showUsage?(String(DS.state.personaPickerSort).startsWith('created-')?creationLabel(id):usageLabel(observed)):'';
    const signature = `${folder}\n${note}\n${title}\n${favorite}\n${alias}\n${evidenceLabel}`;
    if (existing?.dataset.dsPersonaPickerMetaSignature === signature) return;
    existing?.remove();

    const description = label.querySelector("[data-testid='PersonaCard-Highlights'], span.line-clamp-3, span[class*='line-clamp-3']");
    const content = description?.parentElement || label.querySelector("div.flex.flex-col") || label;
    const meta = document.createElement("div");
    meta.className = "ds-persona-picker-meta";
    meta.dataset.dsPersonaPickerMetaSignature = signature;
    if(title){const line=document.createElement('span');line.className='ds-persona-title';line.textContent=title;line.title=title;meta.append(line);}
    if(alias){const line=document.createElement('span');line.className='ds-persona-picker-note';line.textContent=label.querySelector('.ds-persona-alias')?'Chat name: '+cleanText(label.querySelector('[data-testid="PersonaCard-Name"]')?.textContent||label.querySelector('img[alt]')?.alt||''):'Display name: '+alias;meta.append(line);}

    if(showUsage){const detail=document.createElement("span");detail.className="ds-persona-picker-note";detail.textContent=evidenceLabel;detail.title=usageNotice;meta.appendChild(detail);}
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
    if(enabledOption("personaOrgSorting")&&usageScope&&isEvidenceSort(DS.state.personaPickerSort)&&(await Promise.resolve(DS.readObservedAccountScope?.()).catch(()=>null))?.scope!==usageScope){clearUsage();}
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
      const toolbar=parent.matches('[data-testid=ChoosePersona-PersonaOptions]')?parent.previousElementSibling:parent.querySelector('.ds-persona-picker-org-toolbar');
      if(toolbar?.classList.contains('ds-persona-picker-org-toolbar'))renderFolderNav(toolbar,group,folders,DS.state.personaPickerFilter,true);
    }
  };

  DS.sortPersonasByOrganization = function sortPersonasByOrganization(personas) {
    if (!enabledOption("personaOrgSorting") || !org.customOrder || !Array.isArray(personas)) return personas;
    return [...personas].sort((a, b) => rankFor(a?.id) - rankFor(b?.id));
  };

  // Private Persona Library. Native identities are evidence, never name matches.
  const wardrobe = (() => {
    const uuid = () => crypto.randomUUID(), stamp = () => Date.now();
    const libraryKey = scope => 'dsqPersonaLibraryV1:'+scope;
    const imageKey = (scope,id) => 'dsqPersonaImageV1:'+scope+':'+id;
    const hex = /^[a-f0-9]{64}$/;
    const pack = v => JSON.stringify(v,(_,x)=>x&&typeof x==='object'&&!Array.isArray(x)?Object.fromEntries(Object.keys(x).sort().map(k=>[k,x[k]])):x);
    const hash = async value => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',
      typeof value==='string'?new TextEncoder().encode(value):value)),b=>b.toString(16).padStart(2,'0')).join('');
    const current = r => r?.versions.find(v=>v.id===r.head);
    const byNative = (db,id) => db.rows.find(r=>r.ids.includes(id));
    const prefs = {mode:'Manual',keep:10,days:0,images:'URL + local copy',avatar:true,books:true,
      discover:true,modify:true,beforeDelete:true,idle:false,rules:false,assistant:true,budget:3};
    const empty = scope => ({format:'dsq-persona-library',version:1,scope,rows:[],prefs:{...prefs},queue:[],seq:0});
    let view=null, route='', timer=0, observed='', running=false, status='', epoch=0;
    const allowed = () => organizerEnabled() && enabledOption('personaOrgLibrary') && !DS.isQolPausedForTab?.() &&
      !DS.isQolWorkerTab?.() && !new URLSearchParams(location.search).has('dsPersonaRefresh');
    const assert=(ok,msg='Invalid Persona backup')=>{if(!ok)throw Error(msg);};
    const get=async key=>(await DS.storageGet([key],{strict:true}))[key];
    async function account(explicit=false){
      assert(allowed(),'Enable Persona Manager and Local Library first.');
      const id=await DS.readPersonaHistoryAccount?.({cachedOnly:!explicit});
      assert(typeof id==='string'&&id.length>0&&id.length<=160,'Verify your signed-in account on My Personas first.');
      const scope=await hash('dsq-your-stats-native-account-v1:'+(PERSONA_UUID.test(id)?id.toLowerCase():id));
      return {id,scope,route:location.href};
    }
    async function guard(a){
      assert(allowed() && a.route===location.href && DS.canStartForegroundWork?.()!==false &&
        await DS.readPersonaHistoryAccount?.({cachedOnly:true})===a.id && a.route===location.href,
        'Account, tab or page changed. Reopen the Library.');
    }
    async function load(a){
      const db=await get(libraryKey(a.scope));await guard(a);
      if(db===undefined)return empty(a.scope);
      assert(db?.version===1&&db.scope===a.scope&&Array.isArray(db.rows)&&Array.isArray(db.queue)&&db.prefs,
        'Library could not be read. Existing data was left untouched.');
      return db;
    }
    function storageMatches(copy,db){
      return JSON.stringify(copy)===JSON.stringify(db)||pack(copy)===pack(db);
    }
    async function commit(a,change){
      assert(navigator.locks?.request,'This device needs Web Locks for safe Persona writes.');
      return navigator.locks.request('dsq-persona-library:'+a.scope,async()=>{
        const db=await load(a),before=JSON.stringify(db),prior=refs(db);
        await change(db);
        const live=refs(db);
        for(const id of live)if(!prior.has(id)&&!db.allowMissingImages)assert(typeof await get(imageKey(a.scope,id))==='string','The local avatar is missing. Retry with a verified copy.');
        delete db.allowMissingImages;
        const unused=[...new Set([...(db.unused||[]),...prior])].filter(id=>!live.has(id)&&hex.test(id));
        if(unused.length||db.unused)db.unused=unused;
        if(before===JSON.stringify(db))return db;
        const key=libraryKey(a.scope);db.seq++;db.changed=stamp();
        await guard(a);
        assert(await DS.storageSet({[key]:db},{immediate:true})!==false && storageMatches(await get(key),db),
          'Storage could not confirm the save. Check free space and reopen the Library.');
        await guard(a);return db;
      });
    }
    function make(db,id=uuid(),native=null){
      assert(PERSONA_UUID.test(id)&&!db.rows.some(r=>r.local===id||r.ids.includes(id)),'Identity conflict');
      const r={local:id,ids:native?[native]:[],native,versions:[],head:null,archived:false};
      db.rows.push(r);return r;
    }
    const miniCache=new WeakMap();
    function mini(db,id){
      const engine=globalThis.DSQPersonaRules;if(!engine)return id;
      if(!miniCache.has(db)){
        const counts=new Map();
        for(const key of new Set(db.rows.flatMap(r=>[r.local,...r.ids]))){const base=engine.miniBase(key);counts.set(base,(counts.get(base)||0)+1);}
        miniCache.set(db,counts);
      }
      const base=engine.miniBase(id);return miniCache.get(db).get(base)>1?base+'-'+id.replace(/-/g,'').toUpperCase():base;
    }
    const bookKeys=['lorebook','rulebook'];
    function refs(db){
      return new Set([...db.rows.flatMap(r=>r.versions.map(v=>v.data.image)),db.pending?.avatar].filter(Boolean));
    }
    function gaps(d){
      const issues=[];
      if(!d?.name?.trim()||typeof d.highlights!=='string'||!d.highlights.trim())issues.push('name or Highlights');
      if(!d?.settled)issues.push('settled native editor');
      if(d?.avatar&&!d.image)issues.push('avatar bytes');
      if(!d?.avatar&&!d?.image)issues.push('avatar state unknown');
      if(typeof d?.default!=='boolean')issues.push('default status');
      for(const k of bookKeys)if(!d?.[k]?.confirmed)issues.push(k+' '+(d?.[k]?.status||'unknown'));
      return issues;
    }
    function prune(db,r){
      const live=r.versions.find(v=>!gaps(v.data).length&&v.nativeVerified);
      const n=db.prefs.keep,days=db.prefs.days;
      r.versions=r.versions.filter((v,i)=>v.keep||v===live||v.id===r.head||v.id===r.lastNative||v.conflict||
        db.pending?.versions?.includes(v.id)||((!n||i<n)&&(!days||stamp()-v.at<days*86400000)));
    }
    async function revise(db,r,data,why,native=false){
      const digest=await hash(pack(data)),prev=current(r);
      if(native&&r.versions.some(v=>v.id===r.lastNative&&v.hash===digest))return;
      if(prev?.hash===digest&&(!native||prev.nativeVerified))return;
      const conflict=native&&prev&&(!prev.nativeVerified||!data.settled&&prev.data.settled);
      const v={id:uuid(),at:stamp(),why,data,hash:digest,keep:false,nativeVerified:native,
        fields:Object.keys(data).filter(k=>pack(prev?.data[k])!==pack(data[k]))};
      if(conflict){v.conflict=true;prev.keep=true;}else r.head=v.id;
      if(native)r.lastNative=v.id;
      r.versions.unshift(v);prune(db,r);return v;
    }
    function urlOf(s){
      const u=new URL(s);
      assert(u.protocol==='https:'&&!u.username&&!u.password,'Use a public HTTPS image URL without sign-in details.');
      return u.href;
    }
    const maxImage=5*1024*1024;
    async function image(blob){
      assert(blob.size&&blob.size<=maxImage&&/^image\/(png|jpeg|webp)$/i.test(blob.type),'Choose a PNG, JPEG or WebP up to 5 MiB.');
      const bitmap=await createImageBitmap(blob);
      try{assert(bitmap.width*bitmap.height<=16777216,'Image exceeds 16 megapixels.');}finally{bitmap.close();}
      const id=await hash(await blob.arrayBuffer());
      const src=await new Promise((resolve,reject)=>{const f=new FileReader();f.onerror=()=>reject(Error('Image read failed'));f.onload=()=>resolve(f.result);f.readAsDataURL(blob);});
      return {id,src};
    }
    async function decode(src){
      assert(typeof src==='string'&&src.length<7100000&&/^data:image\/(jpeg|png|webp);base64,[a-z0-9+/]+=*$/i.test(src),'Invalid image data');
      return image(await (await fetch(src)).blob());
    }
    async function external(value){
      const response=await fetch(urlOf(value),{credentials:'omit',referrerPolicy:'no-referrer',redirect:'error',mode:'cors',signal:AbortSignal.timeout(16000)});
      assert(response.ok&&response.body&&Number(response.headers.get('content-length')||0)<=maxImage,'Image unavailable or too large.');
      const reader=response.body.getReader(),parts=[];let bytes=0;
      for(;;){const {value,done}=await reader.read();if(done)break;
        bytes+=value.length;if(bytes>maxImage){await reader.cancel();throw Error('Image exceeds 5 MiB.');}parts.push(value);}
      return image(new Blob(parts,{type:response.headers.get('content-type')?.split(';')[0]||''}));
    }
    async function storeImage(a,img){
      const k=imageKey(a.scope,img.id);await guard(a);
      if(await get(k)!==img.src){
        assert(await DS.storageSet({[k]:img.src},{immediate:true})!==false&&await get(k)===img.src,'Avatar storage failed.');
      }
      return img.id;
    }
    async function checked(a,v){
      assert(v&&await hash(pack(v.data))===v.hash,'Revision integrity check failed.');
      if(!v.data.image)return '';
      const src=await get(imageKey(a.scope,v.data.image));
      assert((await decode(src)).id===v.data.image,'Avatar integrity check failed.');
      return src;
    }
    function managerSnapshot(id,fresh=org){
      const m=fresh.meta[id]||{};
      return {alias:cleanText(m.alias).slice(0,metadataLimits.alias),title:cleanText(m.title).slice(0,metadataLimits.title),
        note:String(m.note||'').slice(0,metadataLimits.note),folder:cleanText(m.folder),favorite:m.favorite===true,order:fresh.order.indexOf(id),
        rules:String(DS.state.settings.autoPersonaRules||'').split('\n').filter(s=>s.split('|')[0].trim().toLowerCase()===id.toLowerCase()).join('\n')};
    }
    function captureSignature(p){return pack({native:p,manager:managerSnapshot(p.id)});}
    function evidence(entry){
      const card=entry.card,id=entry.id.toLowerCase();
      const item={id,name:entry.name,avatar:card.querySelector('img[src]')?.src||'',
        default:[...card.querySelectorAll('span,button')].some(el=>/^default$/i.test(el.textContent.trim()))?true:null,
        snippet:card.querySelector('span[class*="line-clamp-3"]')?.textContent||''};
      for(const k of bookKeys){
        const badge=card.querySelector('[data-testid$="'+(k==='lorebook'?'Lorebook':'Rulebook')+'Badge"]');
        if(badge)item[k+'ListObservation']={status:'attached',name:badge.title||''};
      }
      return item;
    }
    function attachment(p,k){
      const b=p[k+'Attachment'],l=p[k+'ListObservation'];
      const conflict=l?.status==='attached'&&(b?.status==='none'||(l.name&&b?.name&&l.name!==b.name));
      return {status:conflict?'conflict':b?.status||'unknown',name:b?.name||l?.name||'',id:b?.id||null,
        confirmed:!conflict&&b?.readiness==='settled-observation'&&(b.status==='none'||(b.status==='attached'&&PERSONA_UUID.test(b.id)))};
    }
    async function snapshot(a,db,p){
      const freshOrg=normalizeOrg((await DS.storageGet([ORG_KEY],{strict:true}))[ORG_KEY]);
      await guard(a);
      const avatar=p.avatar?.startsWith('data:')?'':p.avatar||'';
      const d={name:p.name,highlights:p.highlights??p.description??'',avatar:db.prefs.images==='Local copy'&&p.avatarDataUrl?'':avatar,
        image:null,default:p.default??p.isDefaultOnList??null,settled:p.editorObservation?.hydrated===true,
        nativeId:p.id,createdAt:p.created_at??null,updatedAt:p.updated_at??null,
        ...managerSnapshot(p.id,freshOrg)};
      for(const k of bookKeys)d[k]=db.prefs.books?attachment(p,k):{status:'disabled'};
      if(db.prefs.avatar&&db.prefs.images!=='URL only'&&p.avatarDataUrl){
        try{d.image=await storeImage(a,await decode(p.avatarDataUrl));}catch{d.avatar=avatar;d.settled=false;}
      }
      if(d.image&&db.origins?.[p.id]?.hash===d.image&&db.prefs.images!=='Local copy')d.sourceUrl=db.origins[p.id].url;
      return d;
    }
    function list(){
      const rows=entriesOnPage().filter(e=>PERSONA_UUID.test(e.id)).map(evidence);
      if(rows.filter(r=>r.default===true).length===1)for(const r of rows)r.default=!!r.default;
      return rows;
    }
    const safeIdle=()=>!document.hidden&&!DS.chatAutomationWorkObserved?.()&&!DS.nativeGenerationActivityObserved?.()&&
      !DS.state?.chatExportLock?.active&&!document.activeElement?.matches?.('input,textarea,[contenteditable=true]');
    async function capture(a,id,manual,token){
      const db=await load(a),p=list().find(x=>x.id===id)||{id};
      if(!db.queue.includes(id)&&running)throw Error('Backup queue changed.');
      const linked=byNative(db,id);
      if(!manual&&!db.initializing&&linked?.signature===captureSignature(p)&&linked.checked>stamp()-1000&&!editRouteId()){
        return commit(a,s=>{s.queue=s.queue.filter(k=>k!==id);});
      }
      if(!manual)assert(db.prefs.mode!=='Manual'&&!db.paused&&safeIdle(),'Waiting for a quiet tab.');
      const live=await DS.readCurrentPersonaForBackup({...p,skipAvatar:!db.prefs.avatar||db.prefs.images==='URL only',libraryCapture:true});
      assert(live.id===id&&token===epoch,'Read interrupted.');
      const d=await snapshot(a,db,live);await guard(a);
      if(!manual){
        const cfg=await get('dsqScannerSyncConfigV1');
        assert(!['receiver','off'].includes(cfg?.role),'Automatic scanning disabled on this device.');
      }
      return commit(a,async fresh=>{
        assert(token===epoch&&fresh.seq===db.seq,'Library changed during backup. Retry.');
        let r=byNative(fresh,id)||make(fresh,id,id);
        assert(r.native===id,'Historical identity needs review.');
        const old=r.versions.find(v=>v.id===r.lastNative);
        if(old&&await hash(pack(old.data))!==old.hash){
          old.keep=true;old.conflict=true;r.lastNative=null;
          // Do not deduplicate against a damaged version.
          if(r.head===old.id)r.head=null;
        }
        if(old&&d.default==null&&old.data.default!=null)d.lastKnownDefault=old.data.default;
        if(old&&(!d.settled||bookKeys.some(k=>old.data[k]?.confirmed&&!d[k]?.confirmed)||old.data.image&&!d.image))old.keep=true;
        await revise(fresh,r,d,manual?'Backup now':'Automatic backup',true);
        r.checked=stamp();r.signature=captureSignature(p);fresh.queue=fresh.queue.filter(x=>x!==id);
        if(!manual)fresh.lastAuto=r.checked;
      });
    }
    async function drain(a,manual=false){
      if(running)return;
      const token=epoch;running=true;
      try{
        const db=await load(a),limit=manual?db.queue.length:db.prefs.budget;
        for(const id of db.queue.slice(0,limit)){
          if(token!==epoch||!safeIdle())break;
          if(!manual&&['receiver','off'].includes((await get('dsqScannerSyncConfigV1'))?.role))break;
          const job=manual?null:await get('dsqSharedScannerJobV2');
          if(!manual&&(job?.phase||job?.state)==='running'&&(!job.key||job.key===a.scope)&&stamp()-(job.updatedAt||job.createdAt||0)<300000){
            status='Waiting for the shared scanner.';break;
          }
          if(!await DS.readPersonaHistoryAccount({cachedOnly:true}))await DS.readPersonaHistoryAccount({cachedOnly:false});
          const result=await navigator.locks.request('dsq-your-stats:'+a.scope,{ifAvailable:true},lock=>lock&&
            navigator.locks.request('dsq-research-export-v1',{mode:'shared',ifAvailable:true},l=>l&&capture(a,id,manual,token)));
          if(!result){status='Waiting for the scanner or an export. Queue retained.';break;}
          status=result.queue.length+' remaining';if(view)view.note.textContent=status;
          if(result.queue.length)await new Promise(r=>setTimeout(r,500));
        }
      }catch(e){status=e.message+' Queue retained. Resume when ready.';throw e;}
      finally{running=false;}
    }
    async function queue(a,ids,manual){
      await commit(a,db=>{db.queue=[...new Set([...db.queue,...ids])];if(manual)db.paused=false;});
      await drain(a,manual);
    }
    async function exportRows(a,rows,scheduled=false){
      await guard(a);
      if(!scheduled){
        const freshOrg=normalizeOrg((await DS.storageGet([ORG_KEY],{strict:true}))[ORG_KEY]);await guard(a);
        rows=structuredClone(rows);
        for(const r of rows){
          if(!r.native)continue;
          const previous=r.versions.find(v=>v.id===r.lastNative && v.nativeVerified);
          if(!previous)continue;
          assert(await hash(pack(previous.data))===previous.hash,'Invalid revision.');
          const data={...previous.data,...managerSnapshot(r.native,freshOrg)};
          const digest=await hash(pack(data));
          if(digest===previous.hash||r.versions.some(v=>v.hash===digest))continue;
          const v={id:uuid(),at:stamp(),why:'Latest QoL Manager metadata (portable copy)',data,hash:digest,
            fields:Object.keys(data).filter(k=>pack(previous.data[k])!==pack(data[k])),nativeVerified:false,keep:false};
          if(r.head===previous.id)r.head=v.id;else v.conflict=true;
          r.versions.unshift(v);
        }
      }
      const images={};
      for(const r of rows)for(const v of r.versions){
        const id=v.data.image;
        if(id&&images[id])assert(await hash(pack(v.data))===v.hash);
        else {assert(await hash(pack(v.data))===v.hash,'Invalid revision.');
          if(id){try{images[id]=await checked(a,v);}catch{if(scheduled)throw Error('Scheduled download skipped because an avatar is missing.');if(!confirm('Avatar unavailable for '+v.data.name+'. Export an incomplete copy with the original reference?'))return;}}}
      }
      const missing=[...new Set(rows.flatMap(r=>r.versions.map(x=>x.data.image)).filter(id=>id&&!images[id]))];
      const payload={format:'dsq-persona-library',version:1,scope:a.scope,rows,images,missing,
        externallyDependent:rows.some(r=>r.versions.some(x=>x.data.avatar&&!images[x.data.image]))};
      const file={...payload,checksum:await hash(pack(payload)),exportedAt:new Date().toISOString()};
      await guard(a);
      const blob=new Blob([pack(file)],{type:'application/json'});
      if(!scheduled&&typeof window.showSaveFilePicker==='function'&&navigator.userActivation?.isActive){
        const handle=await window.showSaveFilePicker({suggestedName:'Persona-Library-'+stamp()+'.json'});
        await guard(a);const stream=await handle.createWritable();await stream.write(blob);await stream.close();
        assert(await hash(await (await handle.getFile()).arrayBuffer())===await hash(await blob.arrayBuffer()),'File verification failed.');
        await commit(a,db=>{db.lastFile=stamp();});status='Portable file verified.';
      }else{
        if(scheduled){
          const now=await load(a);assert(now.prefs.portable&&now.prefs.mode!=='Manual'&&!now.paused&&pack(now.rows)===pack(rows),'Backup changed. Download postponed.');
        }
        const link=document.createElement('a');link.download='Persona-Library-'+stamp()+'.json';link.href=URL.createObjectURL(blob);
        link.click();setTimeout(()=>URL.revokeObjectURL(link.href),60000);status='Download requested. Check your file before clearing local data.';
      }
    }
    // The original Full Persona exporter uses stored UTF-8 entries, without descriptors.
    async function legacyZip(file){
      const bytes=new Uint8Array(await file.arrayBuffer()),dv=new DataView(bytes.buffer),files=new Map(),decoder=new TextDecoder('utf-8',{fatal:true});
      let off=0;
      while(off+30<=bytes.length&&dv.getUint32(off,true)===0x04034b50){
        const size=dv.getUint32(off+18,true),n=dv.getUint16(off+26,true),start=off+30+n+dv.getUint16(off+28,true);
        assert(dv.getUint16(off+8,true)===0&&!(dv.getUint16(off+6,true)&9)&&start+size<=bytes.length,'Expected an original Full Persona ZIP.');
        const name=decoder.decode(bytes.subarray(off+30,off+30+n));assert(!files.has(name));
        files.set(name,decoder.decode(bytes.subarray(start,start+size)));off=start+size;
      }
      const manifest=JSON.parse(files.get('manifest.json'));assert(manifest.format==='spicychat-qol-full-personas');
      const rows=[];
      for(const e of manifest.personas){
        if(e.status==='failed')continue;
        const content=files.get(e.path);assert(content&&e.sha256&&await hash(content)===e.sha256,'Legacy ZIP entry failed verification.');
        const p=JSON.parse(content);assert(p.id===e.id);rows.push(p);
      }
      return rows;
    }
    async function importRows(a,input,cloud=false){
      const db=await load(a);let rows=[],imgs=[];
      if(input.format==='dsq-persona-library'){
        const {checksum,exportedAt,...body}=input;
        assert(input.version===1&&input.scope===a.scope,'Different account or unsupported version.');
        assert(cloud||await hash(pack(body))===checksum,'Backup checksum mismatch.');
        rows=input.rows;assert(Array.isArray(rows)&&rows.length);
        for(const [id,src] of Object.entries(input.images||{})){
          const img=await decode(src);assert(img.id===id);imgs.push(img);
        }
        for(const r of rows){
          assert(PERSONA_UUID.test(r.local)&&Array.isArray(r.ids)&&r.ids.every(id=>PERSONA_UUID.test(id))&&current(r));
          for(const v of r.versions){
            const d=v.data;
            assert(PERSONA_UUID.test(v.id)&&typeof d.name==='string'&&typeof d.highlights==='string'&&Number.isSafeInteger(v.at)&&
              await hash(pack(d))===v.hash&&(!d.image||hex.test(d.image)),'Invalid revision.');
            if(d.image&&!imgs.some(i=>i.id===d.image)&&!cloud&&!input.missing?.includes(d.image))await checked(a,v);
            if(d.avatar)urlOf(d.avatar);if(d.sourceUrl)urlOf(d.sourceUrl);
          }
        }
      }else{
        assert(confirm('This older backup has no verified account binding. Import into this account for local review?'));
        const old=Array.isArray(input)?input:input.personas||input.savedPersonas||[input.persona||input];
        for(const p of old){
          assert(typeof p.name==='string'&&typeof(p.highlights??p.description??'')==='string','Unsupported Persona record.');
          const local=PERSONA_UUID.test(p.id)?p.id.toLowerCase():uuid();
          const tmp=empty(a.scope),r=make(tmp,local),d=await snapshot(a,{prefs:{...prefs,avatar:false}},{...p,id:local});
          const encoded=p.avatarDataUrl||(/^data:image\//.test(p.avatar)?p.avatar:'');
          if(encoded){const img=await decode(encoded);imgs.push(img);d.image=img.id;}
          if(d.avatar&&!/^https:\/\//i.test(d.avatar)){d.originalReference=d.avatar;d.avatar='';}
          const m=p.qolOrganization && typeof p.qolOrganization==='object'?p.qolOrganization:p;
          d.settled=false;
          d.alias=cleanText(m.alias??m.displayName??'').slice(0,metadataLimits.alias);
          d.title=cleanText(m.title??'').slice(0,metadataLimits.title);
          d.note=String(m.note??m.notes??'').slice(0,metadataLimits.note);
          d.folder=cleanText(m.folder??'').slice(0,120);
          d.favorite=m.favorite===true;
          d.order=Number.isSafeInteger(m.order)?m.order:-1;
          d.rules=typeof m.rules==='string'?m.rules.slice(0,100000):'';

          if(PERSONA_UUID.test(p.id))r.ids=[local];
          await revise(tmp,r,d,'Legacy import');rows.push(r);
        }
      }
      assert(rows.length&&confirm('Merge '+rows.length+' Persona records? New identities stay local until linked. Conflicting versions are saved for review. No automatic native changes.'));
      for(const img of imgs)await storeImage(a,img);
      let added=0,conflicts=0;
      await commit(a,async fresh=>{
        if(cloud||input.missing?.length)fresh.allowMissingImages=true;
        for(const src of rows){
          let dest=fresh.rows.find(r=>r.local===src.local);
          if(!dest){
            assert(!src.ids.some(id=>byNative(fresh,id)||fresh.rows.some(r=>r.local===id)),'Conflicting native mapping. Resolve the original record first.');
            dest=make(fresh,src.local);dest.ids=[...new Set(src.ids)];dest.archived=!!src.archived;
          }
          for(const v of [...src.versions].reverse()){
            const prior=dest.versions.find(x=>x.id===v.id);
            assert(!prior||prior.hash===v.hash,'Revision ID conflict. No changes saved.');
            if(prior||dest.versions.some(x=>x.hash===v.hash)){
              if(v.keep)(prior||dest.versions.find(x=>x.hash===v.hash)).keep=true;
              continue;
            }
            const conflict=!!dest.head&&src.head===v.id;
            dest.versions.unshift({id:v.id,at:v.at,why:cloud?'Private sync import':'Portable import',data:v.data,
              hash:v.hash,fields:Object.keys(v.data),nativeVerified:false,keep:!!v.keep,conflict});
            if(conflict)conflicts++;
            added++;
          }
          if(!dest.head)dest.head=dest.versions.find(x=>x.hash===current(src).hash).id;
          for(const id of src.ids)if(!dest.ids.includes(id)){
            assert(!byNative(fresh,id)&&!fresh.rows.some(t=>t!==dest&&t.local===id),'Historical UUID already linked elsewhere. Review both records.');
            dest.ids.push(id);
          }
        }
      });status=added+' revisions added · '+conflicts+' conflicts to review';
    }
    function el(tag,text,cls){
      const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;
    }
    function button(label,fn){
      const b=el('button',label);b.type='button';
      b.onclick=async e=>{e.preventDefault();e.stopPropagation();if(b.disabled)return;b.disabled=true;
        try{await fn();}catch(err){notice(err.message||'Operation failed.');}finally{b.disabled=false;}};return b;
    }
    function notice(s){status=s;if(view)view.note.textContent=s;else DS.setQuickStatus?.(s);}
    const when=t=>t?new Date(t).toLocaleString():'—';
    function field(host,label,value,choices){
      const l=el('label',label+' '),f=el(choices?'select':typeof value==='boolean'?'input':label==='Highlights'||label==='Notes'||label==='Assignment rules'?'textarea':'input');
      if(choices)for(const opt of choices)f.add(new Option(opt,opt));
      if(typeof value==='boolean'){f.type='checkbox';f.checked=value;}else f.value=value??'';
      l.append(f);host.append(l);return f;
    }
    function pane(label){
      view.thumbs?.disconnect();
      const host=view.body;host.replaceChildren();host.scrollTop=0;
      host.append(button('‹ Library',refresh),el('h3',label));return host;
    }
    const rowOf=(db,id)=>db.rows.find(r=>r.local===id);
    async function auditLibrary(){
      const v=view,{a,db}=v,h=pane('Backup health'),progress=el('p'),repair=new Set(),seen=new Map();
      h.append(progress);let count=0,broken=0;
      for(const r of db.rows){
        const issues=new Set(gaps(current(r).data));
        for(const rev of r.versions){
          if(view!==v||!h.contains(progress))return;
          try{
            assert(await hash(pack(rev.data))===rev.hash,'Revision checksum mismatch');
            const id=rev.data.image;
            if(id&&!seen.has(id))seen.set(id,await checked(a,rev).then(()=>true,()=>false));
            if(id&&!seen.get(id))throw Error('Avatar missing or damaged');
          }catch(e){issues.add(e.message);broken++;}
          if(++count%12===0){progress.textContent=count+' revisions checked…';await new Promise(done=>setTimeout(done,0));await guard(a);}
        }
        if(issues.size){
          const line=el('section');line.append(el('strong',current(r).data.name+' · '+mini(db,r.local)),el('p',[...issues].join(' · ')),button('Review',()=>historyPane(r)));
          if(r.native)repair.add(r.native);
          h.append(line);
        }
      }
      await guard(a);progress.textContent=count+' revisions checked · '+broken+' integrity failures · '+seen.size+' distinct saved images.';
      if(repair.size)h.append(button('Retry linked backups ('+repair.size+')',async()=>{
        const people=await roster(a),ids=people.filter(p=>repair.has(p.id)).map(p=>p.id);
        assert(ids.length,'No matching native Personas available. Restore a portable copy instead.');
        await queue(a,ids,true);await refresh();
      }));
    }
    async function refresh(){
      const v=view;if(!v)return;
      const db=await load(v.a);if(v!==view)return;v.db=db;
      v.thumbs?.disconnect();const host=v.body;host.replaceChildren();v.note.textContent=status;
      const native=list(),slots=quota(),present=new Set(native.map(x=>x.id)),rows=db.rows;
      const all=rows.flatMap(r=>r.versions),images=all.map(x=>x.data.image).filter(Boolean);
      const unknown=rows.filter(r=>gaps(current(r).data).length||!current(r).nativeVerified).length;
      host.append(el('p',native.length+' native cards seen · '+(slots?slots.free+' free of '+slots.max:'slot limit unknown')+' · '+rows.length+' local records · '+unknown+' incomplete or local · '+native.filter(p=>!byNative(db,p.id)).length+' without a linked copy'));
      const controls=el('div',undefined,'actions');host.append(controls);
      controls.append(button('New Persona',()=>edit(null)),button('Check backups',auditLibrary),button('Back up all Personas',async()=>{
        notice('Checking the current roster…');
        let all=[...native];
        try{
          const live=await roster(v.a);
          all=[...new Map([...native,...live].map(p=>[p.id,p])).values()];
        }catch{if(!native.length||!confirm('Roster unavailable. Back up the '+native.length+' visible cards only?'))return;}
        await guard(v.a);
        const eligible=all.filter(p=>(!db.pending||db.pending.before.includes(p.id))&&(!byNative(db,p.id)||byNative(db,p.id).native===p.id));
        assert(eligible.length,'No eligible native entries. Review any pending identity links.');
        await queue(v.a,eligible.map(p=>p.id),true);await refresh();
      }),button('Automation & storage',options),button('Import',()=>input.click()),
      button('Export all',async()=>{assert(rows.length,'Library is empty.');await exportRows(v.a,rows);await refresh();}));
      const input=el('input');input.type='file';input.accept='.json,.zip';input.hidden=true;host.append(input);
      input.onchange=async()=>{try{const f=input.files[0];if(!f)return;
        await importRows(v.a,/\.zip$/i.test(f.name)?await legacyZip(f):JSON.parse(await f.text()));await refresh();
      }catch(e){notice(e.message);}};
      if(DS.state.savedPersonas?.length)controls.append(button('Import existing local copies',async()=>{await importRows(v.a,DS.state.savedPersonas);await refresh();}));
      if(db.queue.length||running||db.paused){
        host.append(el('p',db.queue.length+' pending '+(db.paused?'· paused':'')));
        for(const label of ['Pause','Resume','Cancel queue'])host.append(button(label,async()=>{
          if(label==='Resume'){await queue(v.a,[],true);}
          else{epoch++;await commit(v.a,s=>{s.paused=true;if(label==='Cancel queue')s.queue=[];});}
          await refresh();
        }));
      }
      if(db.pending){
        const p=db.pending;host.append(el('h3','Unfinished activation · '+when(p.at)));
        for(const [name,id] of [['Continue',p.incoming],['Recover outgoing',p.outgoing]])if(id)host.append(button(name,()=>prepare(rowOf(db,id),true)));
        host.append(button('Link created Persona',()=>link(rowOf(db,p.incoming))),button('Clear checkpoint',async()=>{
          if(confirm('Clear this reminder? Both local backups will remain.')){await commit(v.a,s=>{delete s.pending;});await refresh();}
        }));
      }
      const q=field(host,'Search',v.query||''),filter=field(host,'Show',v.filter||'All',['All','Native seen','Local or unseen','Favorites','Archived','Needs attention']);
      const folders=[...new Set(rows.map(r=>current(r).data.folder).filter(Boolean))].sort();
      const folder=field(host,'Folder',folders.includes(v.folder)?v.folder:'All folders',['All folders',...folders]);
      const order=field(host,'Sort by',v.order||'Latest revision',['Latest revision','Name','Folder','Last backup','Favorites first']);
      const selected=new Set(),out=el('div');host.append(button('Export selected',async()=>{const chosen=rows.filter(r=>selected.has(r.local));assert(chosen.length,'Select at least one Persona.');await exportRows(v.a,chosen);await refresh();}),out);
      let count=40;
      function render(){
        v.thumbs?.disconnect();
        if(typeof IntersectionObserver==='function')v.thumbs=new IntersectionObserver(items=>{
          for(const item of items){
            const img=item.target.querySelector('.wardrobe-thumb');if(!img)continue;
            if(item.isIntersecting)img.loadLocal?.();else img.releaseLocal?.();
          }
        },{root:host,rootMargin:'80px'});
        v.query=q.value;v.filter=filter.value;out.replaceChildren();
        const found=rows.filter(r=>{
          const d=current(r).data,seen=present.has(r.native);
          if(folder.selectedIndex>0&&d.folder!==folder.value)return false;
          return [d.name,d.folder,d.note,d.title,d.alias,r.local,...r.ids,mini(db,r.local),...r.ids.map(id=>mini(db,id))].join(' ').toLowerCase().includes(q.value.toLowerCase())&&
            [true,seen,!seen,d.favorite,r.archived,gaps(d).length||r.versions.some(x=>x.conflict)][filter.selectedIndex];
        }).sort((a,b)=>{
          const x=current(a).data,y=current(b).data;
          return [0,x.name.localeCompare(y.name),String(x.folder||'').localeCompare(y.folder||''),(b.checked||0)-(a.checked||0),Number(!!y.favorite)-Number(!!x.favorite)][order.selectedIndex]||current(b).at-current(a).at;
        });
        for(const r of found.slice(0,count)){
          const x=current(r),d=x.data,card=el('section'),sel=el('input');sel.type='checkbox';sel.checked=selected.has(r.local);sel.ariaLabel='Select '+d.name;
          sel.onchange=()=>sel.checked?selected.add(r.local):selected.delete(r.local);
          if(d.image){
            const thumb=el('img');thumb.className='wardrobe-thumb';thumb.alt='';thumb.hidden=true;
            card.append(thumb);
            let serial=0;const reveal=async()=>{
              const request=++serial;
              if(!thumb.isConnected||view!==v)return;
              const src=await get(imageKey(v.a.scope,d.image));await guard(v.a);
              if(request===serial&&thumb.isConnected&&view===v&&typeof src==='string'&&/^data:image\/(png|jpeg|webp);base64,/i.test(src)){thumb.src=src;thumb.hidden=false;}
            };
            thumb.loadLocal=()=>void reveal().catch(()=>{});thumb.releaseLocal=()=>{serial++;thumb.hidden=true;thumb.removeAttribute('src');};
          }
          card.append(sel,el('strong',(d.favorite?'★ ':'')+(d.alias||d.name)),el('small',' '+mini(db,r.local)+' · '+(present.has(r.native)?'Native seen':r.native?'Native unconfirmed':'Local')+(r.archived?' · Archived':'')+(d.folder?' · '+d.folder:'')));
          if(d.alias&&d.alias!==d.name)card.append(el('p','Native name: '+d.name));
          card.append(el('p',r.versions.length+' revisions · '+when(x.at)+(r.versions.some(x=>x.conflict)?' · Review conflict':'')+(gaps(d).length?' · Missing '+gaps(d).join(', '):' · Check integrity before use')));
          card.append(button('Edit local',()=>edit(r)),button('Revisions',()=>historyPane(r)),button('Details & links',()=>details(r)));
          if(db.prefs.assistant)card.append(button('Activate',()=>prepare(r)));
          out.append(card);
          if(d.image&&v.thumbs)v.thumbs.observe(card);
        }
        if(found.length>count)out.append(button('Show more',()=>{count+=40;render();}));
        if(!found.length)out.append(el('p','No matching local Personas.'));
      }
      folder.onchange=order.onchange=q.oninput=filter.onchange=()=>{v.folder=folder.value;v.order=order.value;count=40;render();};render();
      host.append(el('small',all.length+' revisions · '+new Set(images).size+' unique avatars · '+(images.length-new Set(images).size)+' shared references · '+all.filter(x=>x.data.avatar&&!x.data.image).length+' URL-only revisions'));
    }
    async function update(r,fn){
      const {a}=view;
      await commit(a,async db=>{
        const target=rowOf(db,r.local);assert(target&&target.head===r.head,'Another tab updated this Persona. Reopen it.');
        await fn(db,target);
      });await refresh();
    }
    async function edit(r,version=current(r),duplicate=false){
      const v=view,host=pane(duplicate?'Duplicate Persona':r?'Edit local copy':'New local Persona');
      const d=structuredClone(version?.data||{name:'',highlights:'',avatar:'',image:null,settled:false});
      if(duplicate){delete d.nativeId;d.default=null;d.rules='';d.name+=' (copy)';}
      const fields={};for(const [k,l] of Object.entries({name:'Name',highlights:'Highlights',folder:'Folder',alias:'QoL display name',title:'Title',note:'Notes'}))fields[k]=field(host,l,d[k]||'');
      fields.favorite=field(host,'Favorite',!!d.favorite);
      const src=field(host,'Avatar URL',d.avatar||''),file=el('input'),preview=el('img');
      file.type='file';file.accept='image/jpeg,image/png,image/webp';preview.hidden=true;preview.alt='Avatar preview';host.append(file,preview);
      let selected=null,serial=0,loading=0;
      function show(img){selected=img;preview.hidden=!img;if(img)preview.src=img.src;else preview.removeAttribute('src');}
      async function choose(promise){const n=++serial;loading=n;notice('Checking image…');try{const img=await promise;if(serial===n){show(img);notice('Image ready.');}}catch(e){if(serial===n){show(null);notice(e.message);}}finally{if(loading===n)loading=0;}}
      file.onchange=()=>{if(file.files[0]){src.value='';void choose(image(file.files[0]));}};
      src.oninput=()=>{serial++;show(null);};
      host.append(button('Load URL',()=>choose(external(src.value))),button('Remove image',()=>{serial++;src.value='';file.value='';show(null);}));
      if(d.image)void choose(checked(v.a,version).then(decode));
      const sources=[],seenImages=new Set();
      for(const row of v.db.rows)for(const rev of row.versions){
        if(!rev.data.image||seenImages.has(rev.data.image))continue;
        seenImages.add(rev.data.image);sources.push({local:row.local,version:rev});
      }
      if(sources.length){const pick=field(host,'Reuse saved avatar','Choose…',['Choose…',...sources.map(x=>x.version.data.name+' · '+mini(v.db,x.local)+' · '+when(x.version.at))]);
        pick.onchange=()=>{const other=sources[pick.selectedIndex-1];if(other){src.value='';void choose(checked(v.a,other.version).then(decode));}};}
      const mode=field(host,'Image storage',v.db.prefs.images,['URL + local copy','Local copy','URL only','Automatic']);
      host.append(el('p','Load URL contacts the image host without cookies. A URL-only backup depends on that host.'));
      host.append(button('Save locally',async()=>{
        assert(!loading||loading!==serial,'Wait for the selected image to finish loading.');
        for(const [k,f] of Object.entries(fields))d[k]=f.type==='checkbox'?f.checked:f.value;
        assert(d.name.trim(),'Enter a name.');
        const url=src.value.trim()?urlOf(src.value.trim()):'';
        if(d.avatar!==url||selected?.id!==d.image)delete d.sourceUrl;
        if(url&&mode.value!=='URL only'&&!selected)throw Error('Load the URL first, or select URL only.');
        if(d.image&&!selected&&!confirm('Save without the previous local avatar?'))return;
        assert(!selected||url||mode.value!=='URL only','A local file needs a local storage mode.');
        d.avatar=mode.value==='Local copy'?'':url;
        d.image=selected&&mode.value!=='URL only'?await storeImage(v.a,selected):null;d.settled=false;
        if(r&&!duplicate)await update(r,(db,t)=>revise(db,t,d,'Local edit'));
        else{await commit(v.a,db=>revise(db,make(db),d,duplicate?'Local duplicate':'Created locally'));await refresh();}
      }));
    }
    async function historyPane(r){
      const {a}=view,h=pane('Revisions · '+current(r).data.name);
      for(const v of r.versions){
        const box=el('details');box.append(el('summary',when(v.at)+' · '+v.why+(v.id===r.head?' · Current':'')+(v.conflict?' · Conflict':'')+(v.keep?' · Protected':'')));
        const different=Object.keys({...current(r).data,...v.data}).filter(k=>pack(v.data[k])!==pack(current(r).data[k]));
        box.append(el('p','Captured changes · '+v.fields.join(', ')),el('pre',JSON.stringify(v.data,null,2)));
        for(const k of different){
          const line=el('details');line.append(el('summary','Compare '+k),el('pre','Current\n'+JSON.stringify(current(r).data[k],null,2)+'\nSelected\n'+JSON.stringify(v.data[k],null,2)));
          if(!['nativeId','settled','createdAt','updatedAt','default'].includes(k))line.append(button('Restore '+k,async()=>{
            await checked(a,v);const d={...current(r).data,[k]:v.data[k],settled:false};
            if(['avatar','image'].includes(k))Object.assign(d,{avatar:v.data.avatar,image:v.data.image});
            await update(r,(db,t)=>revise(db,t,d,'Restored '+k));
          }));box.append(line);
        }
        box.append(button('Verify',async()=>{const src=await checked(a,v);await guard(a);
          if(src&&!box.querySelector('img')){const img=el('img');img.src=src;box.append(img);}
          notice('Integrity passed. '+(gaps(v.data).length?'Missing or unverified · '+gaps(v.data).join(', '):v.nativeVerified?'Settled native observation.':'Local or imported copy.'));}),
          button(v.keep?'Unprotect':'Protect',()=>update(r,(_,t)=>{t.versions.find(x=>x.id===v.id).keep=!v.keep;})),
          button('Restore locally',async()=>{await checked(a,v);await update(r,async(db,t)=>{
            const x=t.versions.find(x=>x.id===v.id);x.conflict=false;x.keep=true;
            await revise(db,t,{...x.data,settled:false},'Restored revision');
          });}),button('Duplicate',()=>edit(r,v,true)),button('Export',()=>exportRows(a,[{...r,versions:[v],head:v.id}])));
        if(v.conflict)box.append(button('Keep current',()=>update(r,(_,t)=>{const x=t.versions.find(x=>x.id===v.id);x.conflict=false;x.keep=true;})));
        h.append(box);
      }
    }
    async function details(r){
      const v=view,d=current(r).data,h=pane(d.name);
      h.append(el('p','Permanent ID · '+r.local+' · '+mini(v.db,r.local)));
      for(const id of r.ids){
        h.append(el('p',(r.native===id?'Linked':'Historical / unverified')+' · '+id+' · '+mini(v.db,id)));
        if(DS.state.settings.enablePersonaChatHistory){const a=el('a','View conversations for this UUID');a.href='/chats#dsq-persona-history='+id;h.append(a);}
      }
      h.append(button('Link native Persona',()=>link(r)),button(r.archived?'Unarchive':'Archive locally',()=>update(r,(_,t)=>{t.archived=!t.archived;})),
        button('Export Persona',()=>exportRows(v.a,[r])));
      if(r.ids.length>1&&DS.state.settings.enablePersonaChatHistory){
        const link=el('a','View all linked UUIDs in Chat History');link.href='/chats#dsq-persona-history='+r.ids.join(',');h.append(link);
      }
      if(r.native){
        h.append(button('Apply local organization to Manager',async()=>{
          await guard(v.a);
          assert((await roster(v.a)).some(p=>p.id===r.native),'Linked Persona not in the verified account.');
          if(!confirm('Replace the linked Persona’s Manager alias, title, notes, folder and favorite with this version?'))return;
          const meta={alias:d.alias||'',title:d.title||'',note:d.note||'',folder:d.folder||'',favorite:!!d.favorite};
          assert(await patchPersona(r.native,()=>meta),'Manager changes unconfirmed.');
          schedulePersonaReconcile(100); notice('Manager updated. Native name is unchanged.');
        }));
      }
      if(r.native)h.append(button('Back up linked Persona',async()=>{await queue(v.a,[r.native],true);await refresh();}));
      const existing=String(DS.state.settings.autoPersonaRules||'');
      const rules=field(h,'Assignment rules',existing.split('\n').filter(s=>[r.local,...r.ids].includes(s.split('|')[0].trim().toLowerCase())).join('\n')||d.rules||'');
      const match=field(h,'Match by','tag',['tag','name-word','title-word']),term=field(h,'Tag or phrase','');
      h.append(button('Insert rule',()=>{
        const text=term.value.trim();assert(text&&!/[|\r\n]/.test(text),'Enter one tag or phrase.');
        rules.value=[rules.value.trim(),[r.local,match.value,text].join(' | ')].filter(Boolean).join('\n');term.value='';
      }));
      h.append(el('p','Use the permanent ID as the first column. Existing rules keep their order. New lines are appended.'),
        button('Add rules',async()=>{
          const lines=rules.value.split('\n').filter(s=>s.trim()&&!existing.split('\n').includes(s));
          assert(lines.length&&lines.every(s=>s.split('|')[0].trim().toLowerCase()===r.local&&s.split('|').length>=3),'Enter new rules using this permanent ID.');
          const next=[existing,...lines].filter(Boolean).join('\n');
          const engine=globalThis.DSQPersonaRules;assert(engine?.isValid(next),'Check the rule syntax.');
          await guard(v.a);assert(existing===String(DS.state.settings.autoPersonaRules||''),'Rules changed. Reopen.');
          assert(await DS.saveSettingsPatch({autoPersonaRules:next},{immediate:true})!==false,'Could not save rules.');
          await update(r,(db,t)=>revise(db,t,{...d,rules:rules.value,settled:false},'Assignment rules'));
        }),button('Assignment settings',()=>DS.openOptionsTarget?.('personas',{search:'Automatic Persona'})));
    }
    async function options(){
      const {a,db}=view,h=pane('Automation & storage'),p=db.prefs;
      const mode=field(h,'Backup mode',p.mode,['Manual','Automatic','Automatic + history','Automatic + Wardrobe','Custom']);
      const fields={};for(const [k,label] of Object.entries({discover:'New and unbacked Personas',modify:'Changed Personas',beforeDelete:'Back up before deletion in recognized native menus',avatar:'Save avatar',books:'Save book evidence',idle:'Continue pending work when idle',assistant:'Wardrobe assistant',rules:'Use linked UUIDs in automatic assignment'}))fields[k]=field(h,label,!!p[k]);
      if(!DS.isNativeAndroidStorage?.())fields.portable=field(h,'Request a private JSON download after changes (at most daily on Persona visits)',!!p.portable);
      const keep=field(h,'Revisions per Persona (0 for unlimited)',p.keep),days=field(h,'Days to retain (0 for unlimited)',p.days),budget=field(h,'Automatic reads per batch',p.budget);
      const images=field(h,'Image storage',p.images,['URL + local copy','Local copy','URL only','Automatic']);
      mode.onchange=()=>{if(mode.value==='Custom'||mode.value==='Manual')return;fields.discover.checked=fields.modify.checked=fields.beforeDelete.checked=true;fields.assistant.checked=mode.value==='Automatic + Wardrobe';keep.value=mode.value==='Automatic'?1:10;};
      h.append(el('p','Automatic backup reads native editors from My Personas and may briefly open an inactive helper tab. Keep portable files separately. Protected revisions and the last recoverable copy survive cleanup.'),
        button('Save preferences',async()=>{
          const numbers=[keep,days,budget].map(f=>Number(f.value));assert(numbers.every(n=>Number.isSafeInteger(n)&&n>=0)&&numbers[2]>=1&&numbers[2]<=25,'Use whole numbers and a batch of 1–25.');
          if(fields.portable?.checked&&!p.portable&&!confirm('Allow automatic unencrypted Persona files in Downloads, including notes and images? Your browser may ask or block downloads.'))return;
          epoch++;await commit(a,s=>{s.prefs={mode:mode.value,images:images.value,keep:numbers[0],days:numbers[1],budget:numbers[2],...Object.fromEntries(Object.entries(fields).map(([k,f])=>[k,f.checked]))};s.paused=false;
            if(mode.value!=='Manual'){s.initializing=true;s.rosterCheckedAt=0;}else delete s.initializing;
          });
          const key='dsqPersonaAutoDevicesV1';
          const flags={...await get(key),[a.scope]:mode.value!=='Manual'};
          await guard(a);assert(await DS.storageSet({[key]:flags},{immediate:true})!==false&&(await get(key))?.[a.scope]===flags[a.scope],'Automatic backup setting was not confirmed.');
          document.documentElement.toggleAttribute('data-dsq-protect-delete',fields.beforeDelete.checked);document.documentElement.toggleAttribute('data-dsq-persona-backups',flags[a.scope]);status='Preferences saved.';observed='';await refresh();schedule(true);
        }),button('Clean revisions',async()=>{if(confirm('Apply retention limits to unprotected revisions now?'))await updateAll(a);}));
      h.append(el('p','Last automatic capture · '+when(db.lastAuto)+'\nLast verified file · '+when(db.lastFile)+'\nLast scheduled download request · '+when(db.lastRequest)));
      const sizes=new Map();for(const r of db.rows)for(const x of r.versions)if(x.data.image)sizes.set(x.data.image,(sizes.get(x.data.image)||0)+1);
      let bytes=new Blob([pack(db)]).size,saved=0;
      for(const [id,n] of sizes){const size=(await get(imageKey(a.scope,id)))?.length||0;bytes+=size;saved+=size*(n-1);}
      await guard(a);h.append(el('p','Referenced storage · '+(bytes/1048576).toFixed(2)+' MiB · duplicate image bytes avoided · '+(saved/1048576).toFixed(2)+' MiB'));
      const syncKey='dsqPersonaConsentV1:'+a.scope,config=await get('dsqScannerSyncConfigV1'),opt=await get(syncKey);
      const consent=!!opt&&opt.deviceId===config?.deviceId&&opt.cloudAccount===config?.cloudAccount;
      h.append(el('h3','Private Persona sync'),el('p','Uses the encrypted scanner connection and its device direction. Shares definitions, notes, rules, image URLs, revisions and ID history. Avatar uploads require a separate choice. Review received copies before merging.'),
        button(consent===true?'Disable private Persona sync':'Enable private Persona sync',async()=>{
          if(consent!==true&&!confirm('Share private Persona records through your linked encrypted sync account?'))return;
          await guard(a);assert(consent||config?.scope===a.scope&&config.deviceId&&config.cloudAccount&&['receiver','both','producer'].includes(config.role),'Link encrypted scanner sync for this account first.');
          const value=consent?null:{deviceId:config.deviceId,cloudAccount:config.cloudAccount};
          assert(await DS.storageSet({[syncKey]:value},{immediate:true})!==false&&pack(await get(syncKey))===pack(value),'Sync preference could not be saved.');await refresh();
        }));
      if(consent)h.append(button(opt.avatars?'Stop sharing avatar files':'Include saved avatars in private sync',async()=>{
        await guard(a);
        if(!opt.avatars&&!confirm('Include saved avatar files in the encrypted Persona snapshot? Other linked devices with Persona sync can decrypt it. Larger images may require a portable backup. Turning this off does not erase previously shared files.'))return;
        assert(pack(await get(syncKey))===pack(opt),'Consent changed. Reopen settings.');
        const next={...opt,avatars:!opt.avatars};
        assert(await DS.storageSet({[syncKey]:next},{immediate:true})!==false&&pack(await get(syncKey))===pack(next),'Image preference not confirmed.');
        await refresh();
      }));
      // Explicit snapshot only: global organizer folders are not a private
      // account's property unless a verified current native Persona uses them.
      async function accountFolders(){
        const people=await roster(a),fresh=normalizeOrg((await DS.storageGet([ORG_KEY],{strict:true}))[ORG_KEY]);await guard(a);
        const owned=new Set(people.map(p=>cleanText(fresh.meta[p.id]?.folder)).filter(Boolean));
        return orderedFolders(fresh,DS.state.settings||{}).filter(f=>owned.has(f));
      }
      if(consent&&['both','producer'].includes(config.role))h.append(button('Share folder order snapshot',async()=>{
        const folders=await accountFolders();assert(folders.length&&folders.length<=200&&folders.every(f=>f.length<=120),'No eligible folders for this account, or too many folders.');
        if(!confirm('Share this order through your encrypted Persona connection?\n'+folders.join(' → ')))return;
        await guard(a);assert(pack(await get(syncKey))===pack(opt),'Consent changed.');
        await commit(a,current=>{current.folderOrder={version:1,at:Date.now(),folders};});await refresh();
      }));
      const inbox=await get('dsqPersonaInboxV1:'+a.scope);
      if(consent&&inbox?.folderOrder?.version===1&&Array.isArray(inbox.folderOrder.folders))h.append(button('Review received folder order',async()=>{
        const own=await accountFolders(),available=new Set(own),ordered=inbox.folderOrder.folders.filter(f=>available.has(f));
        assert(ordered.length,'No matching folders for this verified native account. Other folders remain unchanged.');
        if(!confirm('Apply this received order to matching folders? Other folders keep their positions.\n'+ordered.join(' → ')))return;
        await guard(a);assert(pack(await get(syncKey))===pack(opt),'Consent changed.');
        const allowed=new Set(ordered);const ok=await commitOrg(fresh=>{
          assert(location.href===a.route,'Page changed.');const order=orderedFolders(fresh,DS.state.settings||{}),present=ordered.filter(f=>order.includes(f));let i=0;
          return {...fresh,folderOrder:order.map(f=>allowed.has(f)?present[i++]:f)};
        });assert(ok,'Folder order could not be saved.');await refresh();schedulePersonaReconcile(160);
      }));

      if(inbox&&consent===true)h.append(button('Review received copies ('+inbox.rows.length+')',async()=>{await guard(a);const consentNow=await get(syncKey);
        assert(pack(consentNow)===pack(opt),'Consent changed. Reopen settings.');
        await importRows(a,opt.avatars?inbox:{...inbox,images:{}},true);await refresh();}));
    }
    async function updateAll(a){
      await commit(a,db=>{for(const r of db.rows)prune(db,r);});
      await navigator.locks.request('dsq-persona-library:'+a.scope,async()=>{
        const db=await load(a),active=refs(db);
        const ids=(db.unused||[]).filter(id=>hex.test(id)&&!active.has(id));
        if(!ids.length)return;
        await guard(a);
        await storageRemove(ids.map(id=>imageKey(a.scope,id)));
        for(const id of ids)assert((await get(imageKey(a.scope,id)))==null,'Image cleanup unconfirmed.');
        db.unused=[];db.seq++;const key=libraryKey(a.scope);
        assert(await DS.storageSet({[key]:db},{immediate:true})!==false&&pack(await get(key))===pack(db),'Storage cleanup unconfirmed.');
      });await refresh();
    }
    function quota(){
      for(const el of document.querySelectorAll('[data-testid="PersonaLimit"],[data-testid="PersonasLimit"],[data-testid="Personas-Quota"],[data-testid="PersonaCount"],[data-testid="Personas-Count"]')){
        const m=el.textContent.trim().match(/^(?:personas?\s*)?(\d+)\s*(?:\/|of)\s*(\d+)(?:\s*(?:personas?|slots?))?$/i);
        if(m&&+m[2]>0&&+m[1]<=+m[2])return {used:+m[1],max:+m[2],free:+m[2]-m[1]};
      }
      return null;
    }
    async function roster(a){
      const rows=await DS.readPersonaHistoryRoster(a.id,true);await guard(a);
      assert(Array.isArray(rows)&&rows.every(r=>PERSONA_UUID.test(r.id)),'Refresh the native Persona list.');return rows;
    }
    async function link(r){
      const {a,db}=view,h=pane('Link a verified native instance'),people=await roster(a);
      if(r.native&&people.some(p=>p.id===r.native))throw Error('This Persona is still in the native roster. Use that instance.');
      h.append(el('p','Choose the exact UUID you created. Linking affects future rule matches. Earlier conversations keep their original UUID.'));
      for(const p of people){
        const other=byNative(db,p.id);
        if(other&&other!==r&&(!db.pending||db.pending.incoming!==r.local||db.pending.before.includes(p.id)||other.local!==p.id||other.versions.some(v=>!v.nativeVerified)))continue;
        h.append(button(p.name+' · '+p.id,async()=>{
          const live=await DS.readCurrentPersonaForBackup({id:p.id});await guard(a);
          assert(live.editorObservation?.hydrated&&live.id===p.id,'Could not verify this native editor.');
          const expected=current(r).data;
          const differences=bookKeys.filter(k=>{
            const actual=attachment(live,k),prior=expected[k];
            return !actual.confirmed||!prior?.confirmed||prior.status!==actual.status||prior.id!==actual.id;
          });
          if(differences.length&&!confirm('Missing, changed or unverified attachments: '+differences.join(', ')+'. Link this UUID and review the books separately?'))return;
          assert(live.name===current(r).data.name&&live.highlights===current(r).data.highlights,'Native fields differ. Review and update the local copy first.');
          if(!confirm('Confirm this is the same Persona you recreated as '+p.id+'? Historical chat links stay unchanged.'))return;
          await update(r,async(s,t)=>{
            assert(s.seq===db.seq,'Library changed. Reopen before linking.');
            const origin=byNative(s,p.id);
            if(origin&&origin!==t){
              assert(other&&origin.local===other.local&&origin.ids.length===1);
              t.versions.push(...origin.versions);s.rows=s.rows.filter(z=>z!==origin);
            }
            t.native=p.id;t.ids=[...new Set([...t.ids,p.id])];t.archived=false;
            if([s.pending?.incoming,s.pending?.outgoing].includes(r.local))delete s.pending;
            t.signature=null;s.queue=[...new Set([...s.queue,p.id])];
          });
        }));
      }
    }
    async function prepare(r,resume=false){
      const {a,db}=view,x=current(r),d=x.data;
      assert(!db.pending||resume,'Complete or clear the existing checkpoint first.');
      const h=pane('Activate '+d.name),people=await roster(a),q=quota();
      const live=people.find(p=>r.ids.includes(p.id));
      if(live){
        h.append(el('p','Native instance available · '+live.id+' · Use the existing native picker to select it.'));
        if(r.native!==live.id)h.append(button('Review link',()=>link(r)));
        else h.append(button('Open editor',()=>location.assign('/personas/edit/'+live.id)));
        return;
      }
      assert(d.name.trim()&&d.highlights.trim(),'Fill in name and Highlights first.');
      let bytes='';
      if(resume&&db.pending?.incoming===r.local){
        assert(x.id===db.pending.versions[0],'The prepared revision changed. Review it and clear the checkpoint before starting again.');
        if(db.pending.avatar){
          bytes=await get(imageKey(a.scope,db.pending.avatar));
          assert((await decode(bytes)).id===db.pending.avatar,'Prepared image damaged. Review the local copy.');
        }
      }
      assert(await hash(pack(d))===x.hash,'Revision integrity check failed.');
      try{if(!bytes)bytes=await checked(a,x);}catch{notice('Local avatar unavailable. Load the original URL or replace it before creating.');}
      h.append(el('p',people.length+' roster entries · '+(q?q.free+' available of '+q.max:'Slot limit unknown. Native creation will check capacity.')),
        el('pre',d.highlights),el('p','Review attachments in the native form. '+bookKeys.map(k=>k+' · '+(d[k]?.name||d[k]?.status||'unknown')).join(' / ')));
      const candidates=db.rows.filter(t=>t!==r&&t.native&&people.some(p=>p.id===t.native));
      const outgoing=field(h,'When a slot must be freed','No replacement',['No replacement',...candidates.map(t=>current(t).data.name+' · '+t.native)]);
      const info=el('p');h.append(info);
      outgoing.onchange=async()=>{
        const out=candidates[outgoing.selectedIndex-1];if(!out){info.textContent='';return;}
        const ov=out.versions.find(z=>z.id===out.lastNative),inv=await get('dsqScannerInventoryV2:'+a.scope);
        const total=Object.values(inv?.personaRows||{}).filter(z=>z.persona===out.native||z.latestConfirmed?.id===out.native||z.observedPersonas?.some(y=>y.id===out.native)).length;
        info.textContent='Known scanner matches · '+total+' (partial). '+(ov?'Check '+gaps(ov.data).join(', ')+' · '+bookKeys.map(k=>ov.data[k]?.name||k+' '+ov.data[k]?.status).join(' / ')+' · rules '+(ov.data.rules||'none recorded'):'No verified outgoing backup.');
      };
      h.append(button('Prepare native creation',async()=>{
        let out=candidates[outgoing.selectedIndex-1];
        if(q&&q.free===0&&!out)throw Error('No spare slot. Select a backed-up outgoing Persona first.');
        let img=bytes;
        if(!img&&(d.sourceUrl||d.avatar)&&confirm('Fetch the saved image URL without cookies?')){
          try{
            const fetched=await external(d.sourceUrl||d.avatar);
            if(!d.image||fetched.id===d.image||confirm('The image at this URL changed. Use the new image for this draft?'))img=fetched.src;
          }catch{notice('Image unavailable. Use Edit local to replace it.');}
        }
        if(!img&&!confirm('Continue without a saved avatar? You can select one on the native form.'))return;
        if(out){
          const prev=out.versions.find(z=>z.id===out.lastNative);
          assert(prev&&prev.nativeVerified&&!gaps(prev.data).length&&!prev.data.default,'A complete non-default outgoing backup is required.');
          await checked(a,prev);
          const fresh=await DS.readCurrentPersonaForBackup(list().find(z=>z.id===out.native)||{id:out.native});
          const data=await snapshot(a,db,fresh);
          assert(await hash(pack(data))===prev.hash,'Outgoing Persona changed or could not be verified. Back it up again.');
          assert(img,'Prepare an incoming avatar before rotation.');
          if (!bookKeys.every(k=>d[k]?.confirmed)) {
            const unknown=bookKeys.filter(k=>!d[k]?.confirmed).join(' and ');
            if (!confirm('The incoming Persona has unverified '+unknown+' attachment information. You must review and attach its books in the native editor. Continue preparing this rotation?')) return;
          }
        }
        if(!confirm(out?'Protect both versions and save a rotation checkpoint? Native removal is manual and may permanently disconnect chats. Rollback cannot be guaranteed.':'Open a prefilled native draft? Review the avatar and attachments before submitting.'))return;
        const id=uuid();
        const preparedAvatar=img?await storeImage(a,await decode(img)):null;
        await commit(a,s=>{
          assert(s.seq===db.seq,'Library changed. Reopen and review.');
          s.pending={id,at:stamp(),avatar:preparedAvatar,skipAvatar:!img,incoming:r.local,outgoing:out?.local||db.pending?.outgoing||null,
            before:people.map(z=>z.id),versions:[x.id,out?.lastNative,...(db.pending?.versions||[])].filter(Boolean)};
          for(const t of s.rows)for(const z of t.versions)if(s.pending.versions.includes(z.id))z.keep=true;
        });
        if(out){notice('Backups protected. Review native removal yourself, then return to Continue.');await refresh();return;}
        await guard(a);location.assign('/personas/create?dsWardrobe='+id);
      }));
    }
    async function fill(form,id){
      const a=await account(true),db=await load(a),p=db.pending;
      assert(p?.id===id,'No matching activation checkpoint.');
      const r=rowOf(db,p.incoming),x=r.versions.find(v=>v.id===p.versions[0]),d=x.data;
      assert(await hash(pack(d))===x.hash,'Draft integrity check failed.');
      const src=p.avatar?await get(imageKey(a.scope,p.avatar)):p.skipAvatar?'':await checked(a,x);
      if(p.avatar)assert((await decode(src)).id===p.avatar);
      const name=form.querySelector('input[name="name"]'),highlights=form.querySelector('textarea[name="highlights"],textarea[data-testid="PersonaForm-HighlightsInput"]');
      await guard(a);assert(form.isConnected&&name&&highlights&&!name.value&&!highlights.value,'The form already contains a draft or is unavailable. Nothing overwritten.');
      for(const [f,s] of [[name,d.name],[highlights,d.highlights]])assert(f.maxLength<1||s.length<=f.maxLength,'Saved text exceeds the current native limit. Edit the local copy first.');
      setNativeValue(name,d.name);setNativeValue(highlights,d.highlights);
      const result=src?await tryCopyAvatar(form,{avatarDataUrl:src}):null;
      setDuplicateNotice(form,'Review before creating. '+(result?.ok?'Avatar attached.':'Select an avatar manually.')+' Check '+bookKeys.map(k=>k+' '+(d[k]?.name||d[k]?.status||'unknown')).join(', ')+'. Return to Wardrobe to confirm the new UUID.','info');
    }
    function mountImage(){
      const form=document.querySelector('[data-testid="PersonaForm-Form"]');
      if(!form||form.querySelector('[data-dsq-avatar-url]'))return;
      const host=el('div');host.dataset.dsqAvatarUrl='1';host.dataset.dsOwned='1';
      const url=field(host,'Avatar URL',''),msg=el('span');url.type='text';url.inputMode='url';url.removeAttribute('name');url.placeholder='https://…';
      url.onkeydown=e=>{if(e.key==='Enter')e.preventDefault();};
      const href=location.href;
      host.append(button('Use image URL',async()=>{
        msg.textContent='Checking image…';
        try{const img=await external(url.value);assert(allowed()&&location.href===href&&form.isConnected,'Editor changed.');
          const result=await tryCopyAvatar(form,{avatarDataUrl:img.src});msg.textContent=result.ok?'Check the native preview.':result.reason;
          if(result.ok&&editRouteId()&&location.href===href){
            const a=await account(true),db=await load(a),id=editRouteId();
            if(db.prefs.mode!=='Manual'&&db.prefs.avatar&&db.prefs.images!=='Local copy'){
              await commit(a,s=>{s.origins??={};s.origins[id]={url:urlOf(url.value),hash:img.id};});
            }
          }
        }catch(e){msg.textContent=e.message;}
      }),msg);form.append(host);
      const id=new URLSearchParams(location.search).get('dsWardrobe');
      if(PERSONA_UUID.test(id)&&!editRouteId())void fill(form,id).catch(e=>setDuplicateNotice(form,e.message,'warning'));
    }
    function close(){view?.thumbs?.disconnect();
      if(view){view.dialog.remove();view=null;}
    }
    async function open(){
      close();status='';
      const dialog=el('dialog'),note=el('p'),body=el('div');dialog.id='dsq-wardrobe';dialog.dataset.dsOwned='1';
      note.setAttribute('role','status');body.className='wardrobe-body';
      const top=el('header');top.append(el('strong','Persona Library & Wardrobe'),button('Close',close));
      dialog.append(top,note,body);document.body.append(dialog);
      const opening={dialog,note,body,a:null};view=opening;dialog.oncancel=close;
      if(typeof dialog.showModal==='function')dialog.showModal();else dialog.setAttribute('open','');
      note.textContent='Verifying the signed-in account…';
      try{
        const a=await account(true);await guard(a);
        if(view!==opening)return;
        opening.a=a;await refresh();
      }catch(e){
        if(view!==opening)return;
        body.replaceChildren(button('Retry verification',open));
        note.textContent=String(e?.message||'Library unavailable')+' Existing backups are untouched. If the native session was not captured, reload My Personas once and retry.';
      }
    }
    async function auto(force){
      if(!allowed()||!isListRoute()&&!editRouteId())return;
      if(running){schedule(force);return;}
      const enabled=await get('dsqPersonaAutoDevicesV1');
      if(!enabled||!Object.values(enabled).some(Boolean))return;
      if(!safeIdle()){
        if(document.hidden)document.addEventListener('visibilitychange',wake,{once:true});
        else if(document.activeElement?.matches?.('input,textarea,[contenteditable=true]'))document.addEventListener('focusout',wake,{once:true});
        else timer=setTimeout(()=>schedule(force),12000);
        return;
      }
      const a=await account(true);if(!enabled[a.scope]){
        document.documentElement.removeAttribute('data-dsq-persona-backups');return;
      }
      const db=await load(a),p=db.prefs;
      if(p.mode==='Manual'||db.paused)return;
      document.documentElement.setAttribute('data-dsq-persona-backups','1');
      document.documentElement.toggleAttribute('data-dsq-protect-delete',!!p.beforeDelete);
      const cfg=await get('dsqScannerSyncConfigV1');if(['receiver','off'].includes(cfg?.role))return;
      const items=editRouteId()?[{id:editRouteId()}]:list();
      let rosterChecked=false;
      // Discover additional native IDs without treating an absent card as deletion.
      // A failed roster read leaves existing records and the queue untouched.
      if(isListRoute() && p.discover && (!db.rosterCheckedAt || stamp()-db.rosterCheckedAt>86400000)){
        try {
          const rosterRows=await roster(a);
          await guard(a);
          const known=new Set(items.map(item=>item.id));
          for(const row of rosterRows)if(!known.has(row.id) && (!byNative(db,row.id)||db.initializing&&p.modify))items.push({id:row.id});
          rosterChecked=true;
        } catch { /* Try again on a later visit. */ }
      }
      if(db.pending)items.splice(0,items.length,...items.filter(x=>db.pending.before.includes(x.id)));
      const ids=items.filter(item=>{
        const r=byNative(db,item.id);
        return !r?p.discover:r.native===item.id&&p.modify&&(force||r.signature!==captureSignature(item));
      }).map(x=>x.id);
      // Commit discovery and its new work together. A restart between these
      // steps must never postpone uncaptured IDs for a day.
      if(rosterChecked||ids.length){
        await commit(a,fresh=>{
          assert(fresh.seq===db.seq,'Library changed during discovery. Reopen the list.');
          if(rosterChecked)fresh.rosterCheckedAt=stamp();
          fresh.queue=[...new Set([...fresh.queue,...ids])];
        });
      }
      if(ids.length||db.queue.length)await drain(a,false);
      const next=await load(a);
      if(next.prefs.portable&&!next.queue.length&&next.rows.length&&stamp()-(next.lastRequest||0)>86400000&&!DS.isNativeAndroidStorage?.()){
        await navigator.locks.request('dsq-wardrobe-export:'+a.scope,{ifAvailable:true},async lock=>{
          if(!lock)return;
          const latest=await load(a),digest=await hash(pack(latest.rows.map(r=>[r.local,r.archived,r.ids,r.head,r.versions.map(x=>[x.id,x.keep])])));
          if(latest.requestHash===digest||stamp()-(latest.lastRequest||0)<86400000)return;
          await exportRows(a,latest.rows,true);await commit(a,s=>{s.lastRequest=stamp();s.requestHash=digest;});
        });
      }
      if(next.queue.length&&(next.prefs.idle||next.initializing)&&!next.paused)timer=setTimeout(()=>schedule(false),4500);
      if(isListRoute()&&next.initializing&&!next.queue.length&&(!p.discover||next.rosterCheckedAt))await commit(a,s=>{if(!s.queue.length)delete s.initializing;});
    }
    function wake(){if(allowed())schedule();}
    function schedule(force=false){
      clearTimeout(timer);timer=setTimeout(()=>void auto(force).catch(e=>notice(e.message)),1200);
    }
    let deletePermit=null,protecting=false;
    function beforeDelete(e){
      if(!e.isTrusted||!allowed()||!isListRoute()||!PERSONA_UUID.test(activePersonaMenuId))return;
      const action=e.target.closest?.('[role="menuitem"],button');
      if(!action||!/^delete(?: persona)?$/i.test(action.textContent.trim()))return;
      if(!document.documentElement.hasAttribute('data-dsq-persona-backups')||!document.documentElement.hasAttribute('data-dsq-protect-delete')||!action.matches('[role="menuitem"]'))return;
      const id=personaId(openPersonaMenuTrigger()?.closest(NATIVE_CARD)?.querySelector("a[aria-label='edit-persona'][href*='/personas/edit/']"));
      if(!id||id!==activePersonaMenuId||!action.closest('[role=menu]'))return;
      if(deletePermit?.id===id&&deletePermit.epoch===epoch&&deletePermit.until>stamp()&&deletePermit.action.deref()===action){deletePermit=null;return;}
      e.preventDefault();e.stopImmediatePropagation();
      if(protecting)return;
      protecting=true;
      const token=epoch;
      void (async()=>{
        const a=await account(true),db=await load(a);
        if(db.prefs.mode!=='Manual'&&db.prefs.beforeDelete){
          assert(!running,'Wait for the current backup to finish.');
          notice('Checking the latest Persona before deletion…');
          const role=(await get('dsqScannerSyncConfigV1'))?.role;
          if(['receiver','off'].includes(role)&&!confirm('Automatic scanning is disabled on this device. Run a single manual backup before deletion?'))return;
          const result=await navigator.locks.request('dsq-your-stats:'+a.scope,{ifAvailable:true},lock=>lock&&
            navigator.locks.request('dsq-research-export-v1',{mode:'shared',ifAvailable:true},l=>l&&capture(a,id,true,token)));
          assert(result,'Scanner or export busy. Try again later.');
          const r=byNative(result,id),v=r?.versions.find(x=>x.id===r.lastNative);
          assert(v?.nativeVerified&&v.data.settled,'Native editor could not be verified.');
          await checked(a,v);
          await commit(a,s=>{
            const t=byNative(s,id);assert(t?.lastNative===v.id&&s.seq===result.seq,'Backup changed. Try again.');
            for(const x of t.versions)if([t.head,t.lastNative].includes(x.id))x.keep=true;
          });
          if(gaps(v.data).length&&!confirm('Backup protected but incomplete: '+gaps(v.data).join(', ')+'. Allow the native deletion menu anyway?'))return;
        }
        await guard(a);assert(token===epoch,'Page changed.');
        deletePermit={id,epoch,action:new WeakRef(action),until:stamp()+30000};
        notice('Select Delete again within 30 seconds to continue to native confirmation.');
      })().catch(err=>notice(err.message+' Deletion paused. Review the Library or switch to Manual.')).finally(()=>{protecting=false;});
    }
    function reconcile(toolbar,entries){
      if(route!==location.href||!allowed()){
        close();document.documentElement.removeAttribute('data-dsq-persona-backups');route=allowed()?location.href:'';epoch++;clearTimeout(timer);observed='';
        document.removeEventListener('visibilitychange',wake);document.removeEventListener('focusout',wake);document.removeEventListener('click',beforeDelete,true);window.removeEventListener('dsq-persona-mutation',changed);
        if(!allowed()){document.querySelectorAll('[data-dsq-avatar-url],#dsq-library-open').forEach(n=>n.remove());return;}
        if(isListRoute()||editRouteId()||/\/personas\/create/.test(localPath())){
          document.addEventListener('click',beforeDelete,true);window.addEventListener('dsq-persona-mutation',changed);
        }
      }
      if(editRouteId()||/\/personas\/create/.test(localPath()))mountImage();
      if(!allowed()){close();document.getElementById('dsq-library-open')?.remove();return;}
      if(toolbar&&!toolbar.querySelector('#dsq-library-open')){
        const b=button('Library & Wardrobe',open);b.id='dsq-library-open';toolbar.append(b);
        if(location.hash==='#dsq-wardrobe')void open().catch(e=>notice(e.message));
      }
      if(!toolbar&&!editRouteId())return;
      const key=editRouteId()||entries.map(e=>e.id+'|'+e.name+'|'+pack(org.meta[e.id]||{})).join('\n');
      if(observed!==key){observed=key;schedule();}
    }
    function changed(){
      if(!allowed())return;
      const id=editRouteId();
      if(id){schedule(true);return;}
      observed='';schedule(false);
    }
    async function resolve(target,people){
      if(!allowed()||!PERSONA_UUID.test(target)&&!/^P-/i.test(target))return;
      const a=await account(),db=await load(a);if(!db.prefs.rules)return;
      const ids=[...new Set([...people.map(p=>p.id),...db.rows.flatMap(r=>[r.local,...r.ids])])];
      const match=globalThis.DSQPersonaRules.resolvePersonaTarget(target,ids.map(id=>({id})),{allowNames:false});
      if(match.status!=='resolved')return;
      const r=db.rows.find(t=>t.local===match.id||t.ids.includes(match.id));if(!r)return;
      await guard(a);
      if(r.native&&people.some(p=>p.id===r.native))return r.native;
      const banner=el('div');banner.id='dsq-persona-unavailable';document.getElementById(banner.id)?.remove();
      banner.style.cssText='position:fixed;bottom:12px;left:12px;z-index:2147483646;background:#20212b;color:white;padding:12px;border-radius:12px;max-width:92vw';
      const link=el('a','Open Wardrobe');link.href='/personas#dsq-wardrobe';link.target='_blank';link.rel='noopener';
      banner.append('Assigned Persona unavailable. ',link,button('Keep current',()=>banner.remove()),button('Choose another',()=>{banner.remove();DS.openPersonaPicker?.();}));
      document.body.append(banner);setTimeout(()=>banner.remove(),30000);return false;
    }
    return {reconcile,resolve,close};
  })();

  DS.resolveLibraryPersona=wardrobe.resolve;
  function cleanup() {
    wardrobe.reconcile();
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
    if(!onListPage||!enabledOption("personaOrgLibrary"))wardrobe.reconcile();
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

    if(enabledOption("personaOrgSorting")&&usageScope&&isEvidenceSort(DS.state.personaOrgSort)&&(await Promise.resolve(DS.readObservedAccountScope?.()).catch(()=>null))?.scope!==usageScope){clearUsage();}
    if(!organizerEnabled()||location.href!==route)return;
    entries.forEach(entry => ensureCardControls(entry, folders));
    const toolbar=ensureToolbar(folders);
    renderFolderNav(toolbar,entries,folders,allowedFilter(DS.state.personaOrgFilter,folders));
    wardrobe.reconcile(toolbar,entries);
    applySort(entries);
    applyFilter(entries, folders);
    ensurePersonaMenuItems(folders);
  };

  DS.removePersonaPickerOrganization = cleanupPickerOrganization;
  DS.removePersonaOrganizer = cleanup;

  syncOrganizerResources();
})();

}
