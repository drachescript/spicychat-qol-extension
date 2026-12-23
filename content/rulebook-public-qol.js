// Optional public Rulebook card blocking. Uses local QoL rules; never changes SpicyChat Rulebooks.
if (!window.__DSQ_TAB_GATE__?.paused) {
(() => {
  'use strict';
  const DS = window.DragonScriptQoL;
  if (!DS || window.__DSQ_RULEBOOK_CARD_BLOCKING__) return;
  window.__DSQ_RULEBOOK_CARD_BLOCKING__ = true;

  const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const MY_RULEBOOK_CARDS = '[data-testid="RulebookDraftsList"] article[data-rulebook-id]';
  const TAB_LINK = '[data-ds-rulebook-tab-link="1"]';
  const OPEN_REQUEST = 'dsQolOpenRulebook';
  let handledOpenRequest = '';
  const rulebookMenuStyles = new Map();
  DS.removeMyRulebookCardLinks = () => {
    document.querySelectorAll(TAB_LINK).forEach(link => link.remove());
    for (const [menu, value] of rulebookMenuStyles) if (menu.style.zIndex === '2') menu.style.zIndex = value;
    rulebookMenuStyles.clear();
  };

  // Use SpicyChat's own Open button after the new tab loads. This avoids
  // guessing the private editor URL, which may change between site releases.
  DS.syncMyRulebookCardLinks = function syncMyRulebookCardLinks() {
    if (!DS.state?.settings?.enabled || DS.state.settings.rulebookCardNewTabLinks !== true || !/^\/my-creations\/rulebooks\/?$/i.test(location.pathname)) { DS.removeMyRulebookCardLinks(); return; }
    for (const menu of rulebookMenuStyles.keys()) if (!menu.isConnected) rulebookMenuStyles.delete(menu);
    const cards = document.querySelectorAll(MY_RULEBOOK_CARDS);
    for (const card of cards) {
      const id = String(card.getAttribute('data-rulebook-id') || '').toLowerCase();
      if (!UUID.test(id)) continue;
      const nativeOpen = card.querySelector('[data-testid$="-OpenButton"]');
      if (!nativeOpen) continue;
      const url = new URL('/my-creations/rulebooks', location.origin);
      url.searchParams.set(OPEN_REQUEST, id);
      let link = card.querySelector(TAB_LINK);
      if (!link) {
        link = document.createElement('a');
        link.dataset.dsRulebookTabLink = '1';
        link.dataset.dsOwned = '1';
        link.tabIndex = -1; // The native Open button already handles keyboard access.
        link.setAttribute('aria-label', 'Open Rulebook in another tab');
        Object.assign(link.style, {
          position: 'absolute', inset: '0', zIndex: '1',
          borderRadius: 'inherit', cursor: 'pointer',
          background: 'transparent'
        });
        // Ordinary clicks still go through SpicyChat. Modified clicks,
        // middle-clicks and the context menu use the real anchor link.
        link.addEventListener('click', event => {
          event.stopPropagation();
          if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
          event.preventDefault();
          const button = card.querySelector('[data-testid$="-OpenButton"]');
          if (button) button.click();
          else location.assign(link.href);
        });
        link.addEventListener('auxclick', event => event.stopPropagation());
        link.addEventListener('contextmenu', event => event.stopPropagation());
        card.appendChild(link);
      }
      if (link.href !== url.href) link.href = url.href;
      const menu = card.querySelector('[data-testid="RulebookListCard-Menu"]');
      if (menu && menu.style.zIndex !== '2') {
        // Keep the three-dot menu above the transparent link.
        if (!rulebookMenuStyles.has(menu)) rulebookMenuStyles.set(menu, menu.style.zIndex);
        menu.style.zIndex = '2';
      }
    }
    const requestedId = new URLSearchParams(location.search).get(OPEN_REQUEST);
    if (!requestedId || !UUID.test(requestedId)) return;
    const requestKey = location.pathname + '?' + requestedId;
    if (handledOpenRequest === requestKey) return;
    const target = Array.from(cards).find(card =>
      card.getAttribute('data-rulebook-id')?.toLowerCase() === requestedId.toLowerCase());
    const openButton = target?.querySelector('[data-testid$="-OpenButton"]');
    if (!openButton) return; // The list may not have loaded yet.
    handledOpenRequest = requestKey;
    openButton.click();
  };

  const EXPLORE_CARD = '[data-testid="RulebookListCard"][data-rulebook-id], article[data-rulebook-id]:has([data-testid="RulebookListCard-OpenButton"])';
  const PICKER_CARD = '[data-testid^="RulebookDiscoverTab-Card-"][data-rulebook-id]';
  const PICKER = '[data-testid="ConversationRulebookPicker-Modal"] [data-testid="RulebookDiscoverTab"]';
  const BUTTON = '.ds-rulebook-block-button';
  // User-managed bookmarks, separate from native Rulebooks and blocking data.
  const SAVED_KEY = 'qolSavedRulebooksV1';
  const SAVE_BUTTON = '.ds-rulebook-save-button';
  const SAVE_OPEN = 'ds-saved-rulebooks-open', SAVE_DIALOG = 'ds-saved-rulebooks-dialog';
  let savedRecords = null, savedIds = new Set(), savedLoad = null, savedWrite = Promise.resolve(), savedRevision = 0;
  const capText = (v, n) => text(v).slice(0,n);
  function cleanSaved(input) {
    const map = new Map();
    for(const item of (Array.isArray(input) ? input : [])) {
      const id = text(item?.id).toLowerCase(); if(!UUID.test(id)) continue;
      map.set(id,{id,name:capText(item.name,200)||id,description:capText(item.description,1000),creator:capText(item.creator,160),savedAt:Number.isFinite(item.savedAt)?item.savedAt:Date.now()});
    }
    return [...map.values()];
  }
  function refreshSavedUI() {
    savedIds = new Set((savedRecords || []).map(item=>item.id));
    savedRevision++; fullExploreRefresh=true;
    const open=document.getElementById(SAVE_OPEN); if(open) open.textContent=`Saved Rulebooks (${savedRecords?.length || 0})`;
    for(const b of document.querySelectorAll(SAVE_BUTTON)) {
      const checked=savedIds.has(b.dataset.rulebookId);
      paintSavedButton(b,checked);
      b.disabled=savedRecords===null || b.dataset.dsSavePending==='1';
    }
    const dialog=document.getElementById(SAVE_DIALOG); if(dialog) renderSavedList(dialog);
  }
  function strictLocal(method, arg) {
    return new Promise((resolve,reject)=>{
      const api=globalThis.chrome?.storage?.local;
      if(!api?.[method]) { reject(Error('Saved Rulebook storage unavailable')); return; }
      try {
        const result=api[method](arg, value=>{
          const failure=globalThis.chrome?.runtime?.lastError;
          if(failure) reject(Error(failure.message || 'Saved Rulebook storage failed')); else resolve(value);
        });
        if(result?.then) result.then(resolve,reject);
      } catch(e) { reject(e); }
    });
  }
  function validateSaved(input) {
    if(input === undefined) return [];
    if(!Array.isArray(input) || input.length>5000) throw Error('Invalid saved Rulebook storage');
    const rows=cleanSaved(input);
    if(rows.length!==input.length) throw Error('Invalid or duplicate saved Rulebook IDs');
    return rows;
  }
  async function readSaved(){const result=await strictLocal('get',[SAVED_KEY]); if(!result || typeof result!=='object')throw Error('Could not read saved Rulebooks'); return validateSaved(result[SAVED_KEY]);}
  async function ensureSaved() {
    if(savedRecords!==null) return savedRecords;
    if(!savedLoad) savedLoad=(async()=>{savedRecords=await readSaved();refreshSavedUI();return savedRecords;})().finally(()=>savedLoad=null);
    return savedLoad;
  }
  function updateSaved(transform) {
    const work=async()=>{
      const next=cleanSaved(transform(await readSaved()));
      if(next.length>5000)throw Error('Saved Rulebook limit reached (5,000). Remove records before adding more.');
      await strictLocal('set',{[SAVED_KEY]:next});
      savedRecords=next;refreshSavedUI();return next;
    };
    const queued=savedWrite.catch(()=>{}).then(()=>navigator.locks?.request?navigator.locks.request('dsq-saved-rulebooks-v1',work):work());
    savedWrite=queued;return queued;
  }
  function paintSavedButton(button,checked) {
    const pressed=String(checked),label=checked?'Remove Rulebook from Later':'Save Rulebook for later';
    if(button.getAttribute('aria-pressed')!==pressed)button.setAttribute('aria-pressed',pressed);
    if(button.dataset.dsSaved!==(checked?'1':'0'))button.dataset.dsSaved=checked?'1':'0';
    const display=button.classList.contains('ds-rulebook-save-profile')?(checked?'◷ Saved':'◷ Later'):'◷';if(button.textContent!==display)button.textContent=display;
    if(button.title!==label)button.title=label;
    if(button.getAttribute('aria-label')!==label)button.setAttribute('aria-label',label);
  }
  function saveButtonFor(card,meta,profile=false) {
    let button=card.querySelector(SAVE_BUTTON);
    if(button && button.dataset.rulebookId!==meta.id){button.remove();button=null;}
    if(!button){
      button=document.createElement('button');button.type='button';button.className=SAVE_BUTTON.slice(1);button.dataset.dsOwned='1';button.dataset.rulebookId=meta.id;
      button.addEventListener('click',async event=>{
        event.preventDefault();event.stopPropagation();event.stopImmediatePropagation();
        if(button.dataset.dsSavePending==='1'||!(isExplore()||profileMeta()?.id===meta.id)||DS.state?.settings?.enabled!==true||DS.state?.settings?.saveRulebooksEnabled!==true)return;
        button.dataset.dsSavePending='1';button.disabled=true;
        try{
          // Read current stored membership inside the serialized update, not a stale card state.
          let wanted=false;
          await updateSaved(records=>{wanted=!records.some(x=>x.id===meta.id);return wanted?[...records,{id:meta.id,name:meta.name,description:meta.description,creator:meta.creators?.[0],savedAt:Date.now()}]:records.filter(x=>x.id!==meta.id);});
          DS.setQuickStatus?.(wanted?'Rulebook saved for later':'Rulebook removed from saved list');
        }catch(e){DS.setQuickStatus?.(String(e.message||e));}
        finally{delete button.dataset.dsSavePending;button.disabled=savedRecords===null;}
      },true);
    }
    // The observed native cover is a dedicated non-interactive image wrapper.
    // Keep the clock off the native title, Open control and three-dot menu.
    const cover=card.querySelector('[data-testid="RulebookListCard-Cover"]');
    const host=profile?(card.querySelector('[data-testid="RulebookProfile-Actions"]')||card):card;
    button.classList.toggle('ds-rulebook-save-profile',profile);
    if(!profile && getComputedStyle(card).position==='static')card.style.position='relative';
    if(button.parentElement!==host)host.append(button);
    paintSavedButton(button,savedIds.has(meta.id));
    button.disabled=savedRecords===null || button.dataset.dsSavePending==='1';
  }
  function savedNode(tag,label,click){const el=document.createElement(tag);if(label!=null)el.textContent=label;if(tag==='button'){el.type='button';el.style.cssText='padding:6px 10px;border:1px solid #64748b;border-radius:7px;background:transparent;color:inherit;cursor:pointer';if(click)el.addEventListener('click',click);}return el;}
  function exportSaved(){const blob=new Blob([JSON.stringify({format:'spicychat-qol-saved-rulebooks',version:1,records:savedRecords||[]},null,2)],{type:'application/json'});const url=URL.createObjectURL(blob);const link=document.createElement('a');link.href=url;link.download='spicychat-saved-rulebooks.json';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
  function renderSavedList(dialog){
    const host=dialog.querySelector('[data-saved-rulebook-list]'), query=dialog.querySelector('input[type=search]')?.value.toLowerCase()||'', status=dialog.querySelector('[data-saved-rulebook-status]'); if(!host)return;
    const records=(savedRecords||[]).filter(x=>`${x.name} ${x.creator} ${x.description} ${x.id}`.toLowerCase().includes(query)).sort((a,b)=>b.savedAt-a.savedAt);
    host.replaceChildren();if(!records.length)host.append(savedNode('p',savedRecords===null?'Loading…':'No matching saved Rulebooks.'));
    for(const record of records.slice(0,200)){
      const row=savedNode('div');row.style.cssText='padding:10px 0;border-bottom:1px solid #64748b;display:grid;gap:6px';
      row.append(savedNode('strong',record.name),savedNode('small',record.creator),savedNode('p',record.description));
      const actions=savedNode('div');actions.style.cssText='display:flex;gap:8px;flex-wrap:wrap';
      actions.append(savedNode('button','Open / find',()=>{
        const native=[...document.querySelectorAll(EXPLORE_CARD)].find(c=>c.getAttribute('data-rulebook-id')?.toLowerCase()===record.id && !c.closest('[data-ds-hidden="1"]'));
        const open=native?.querySelector('[data-testid="RulebookListCard-OpenButton"]');
        if(open){dialog.close();open.click();return;}
        if(UUID.test(record.id)){location.assign('/rulebook/'+record.id);return;}
        const input=document.querySelector('[data-testid="SearchClientCharacterListingToolbar"] input:not([type=checkbox])');
        if(input){dialog.close();const setter=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value')?.set;setter?.call(input,record.name);input.dispatchEvent(new Event('input',{bubbles:true}));input.focus();DS.setQuickStatus?.('Searching for saved Rulebook: '+record.name);}
        else status.textContent='Native search is not available. Search for '+record.name+' manually.';
      }),savedNode('button','Copy UUID',()=>navigator.clipboard?.writeText(record.id).then(()=>status.textContent='UUID copied').catch(()=>status.textContent=record.id)),savedNode('button','Remove',()=>updateSaved(rows=>rows.filter(x=>x.id!==record.id)).catch(e=>status.textContent=e.message)));
      row.append(actions);host.append(row);
    }
    if(records.length>200)host.append(savedNode('p','Showing first 200 matches. Narrow the search to see more.'));
  }
  function openSaved(){
    if(!isExplore() || DS.state?.settings?.enabled!==true || DS.state?.settings?.saveRulebooksEnabled!==true)return;
    document.getElementById(SAVE_DIALOG)?.remove();const dialog=savedNode('dialog');dialog.id=SAVE_DIALOG;dialog.dataset.dsOwned='1';dialog.style.cssText='width:min(740px,92vw);max-height:86vh;overflow:auto;background:Canvas;color:CanvasText;border:1px solid #64748b;border-radius:12px;padding:16px';
    const close=savedNode('button','Close',()=>dialog.close()),status=savedNode('p');status.dataset.savedRulebookStatus='1';status.setAttribute('role','status');
    const search=savedNode('input');search.type='search';search.placeholder='Search saved Rulebooks';search.setAttribute('aria-label','Search saved Rulebooks');search.style.cssText='width:100%;padding:8px;margin:8px 0;border:1px solid #64748b';search.addEventListener('input',()=>renderSavedList(dialog));
    const importFile=savedNode('input');importFile.type='file';importFile.accept='.json,application/json';importFile.hidden=true;importFile.addEventListener('change',async()=>{try{const file=importFile.files?.[0];if(!file)return;if(file.size>8*1024*1024)throw Error('Backup exceeds 8 MiB');const data=JSON.parse(await file.text());if(data.format!=='spicychat-qol-saved-rulebooks'||data.version!==1||!Array.isArray(data.records)||data.records.length>5000)throw Error('Invalid saved Rulebook backup');const incoming=cleanSaved(data.records);if(incoming.length!==data.records.length)throw Error('Backup has invalid or duplicate UUIDs');await updateSaved(rows=>[...incoming,...rows]);status.textContent=`Merged ${incoming.length} saved records (existing records preserved).`;}catch(e){status.textContent=e.message;}finally{importFile.value='';}});
    const host=savedNode('div');host.dataset.savedRulebookList='1';dialog.append(savedNode('h2','Saved Rulebooks'),close,savedNode('button','Export JSON',exportSaved),savedNode('button','Import JSON',()=>importFile.click()),importFile,search,status,host);document.body.append(dialog);dialog.addEventListener('close',()=>dialog.remove(),{once:true});dialog.showModal();renderSavedList(dialog);
  }
  function cleanupSavedUI(){document.querySelectorAll(SAVE_BUTTON).forEach(b=>b.remove());document.getElementById(SAVE_OPEN)?.remove();document.getElementById(SAVE_DIALOG)?.remove();}
  function reconcileSavedToolbar(enabled){
    if(!enabled){cleanupSavedUI();return;}
    // Loading must not depend on the native toolbar existing or mounting first.
    if(savedRecords===null&&!savedLoad)ensureSaved().then(()=>{
      if(isExplore()&&DS.state?.settings?.enabled===true&&DS.state?.settings?.saveRulebooksEnabled===true){
        DS.scheduleRun?.({priority:'slow',source:'saved-rulebooks-loaded'});
      }
    }).catch(e=>DS.setQuickStatus?.(String(e.message||e)));
    const toolbar=document.querySelector('[data-testid="SearchClientCharacterListingToolbar"]');
    let button=document.getElementById(SAVE_OPEN);
    if(!button){button=savedNode('button',`Saved Rulebooks (${savedRecords?.length || 0})`,openSaved);button.id=SAVE_OPEN;button.dataset.dsOwned='1';}
    if(toolbar){if(button.parentElement!==toolbar)toolbar.append(button);return;}
    // The native results surface can mount without the search toolbar.
    const results=document.querySelector('[data-testid="CharacterListingResults-Hits"]') || document.querySelector('[data-testid="CharacterListingResults"]');
    if(results){if(button.parentElement!==results.parentElement||button.nextElementSibling!==results)results.before(button);}
  }
  // Reuse the extension storage event, no page observer or polling.
  try{chrome.storage.onChanged.addListener(changes=>{if(!changes[SAVED_KEY])return;try{savedRecords=validateSaved(changes[SAVED_KEY].newValue);}catch(e){savedRecords=null;savedIds.clear();for(const b of document.querySelectorAll(SAVE_BUTTON))b.disabled=true;DS.setQuickStatus?.(e.message);return;}if((isExplore()||profileMeta())&&DS.state?.settings?.saveRulebooksEnabled===true)refreshSavedUI();});}catch{}

  const STATUS_KEY='rulebookStatus';
  let observationWork=Promise.resolve();
  const observationCache=new Map();
  function statusRequest(message){return new Promise((resolve,reject)=>{try{chrome.runtime.sendMessage(message,response=>{if(chrome.runtime.lastError||!response?.ok)reject(Error('Rulebook history storage unavailable'));else resolve(response);});}catch(e){reject(e);}});}
  function observeRulebooks(items,source){
    if(DS.isNativeAndroidStorage?.()||/Android/i.test(navigator.userAgent||''))return;
    const now=Date.now(),rows=[];
    for(const m of items){if(!UUID.test(m.id)||!m.name)continue;const row={id:m.id,name:capText(m.name,200),creator:capText(m.creators?.[0],160),description:capText(m.description,1000),source};const sig=JSON.stringify(row);const old=observationCache.get(m.id);if(old?.sig===sig&&now-old.at<300000)continue;rows.push({row,sig});}
    if(!rows.length)return;
    // Reserve before enqueue to avoid duplicates on native rerenders.
    for(const {row,sig} of rows)observationCache.set(row.id,{sig,at:now});
    if(observationCache.size>3000)for(const id of [...observationCache.keys()].slice(0,observationCache.size-3000))observationCache.delete(id);
    const work=async()=>{
      if(DS.state?.settings?.enabled!==true||DS.state?.settings?.rulebookTrackHistory!==true)return;
      for(let offset=0;offset<rows.length;offset+=100){
        const batch=rows.slice(offset,offset+100);
        const run=async()=>{
          const result=await statusRequest({type:'DS_LARGE_STORAGE_GET_RECORDS',key:STATUS_KEY,ids:batch.map(x=>x.row.id)});
          const entries={};
          for(const {row} of batch){const prev=result.records?.[row.id]||{};const snapshot={...row};if(prev.source==='profile'&&row.source==='listing'){snapshot.source=prev.source;if(prev.description)snapshot.description=prev.description;}const history=Array.isArray(prev.history)?prev.history.slice(-49):[];const changes=[];
            for(const field of ['name','creator','description']){if(!snapshot[field]&&prev[field])snapshot[field]=prev[field];if(prev[field]&&snapshot[field]&&prev[field]!==snapshot[field])changes.push({field,before:prev[field],after:snapshot[field]});}
            if(changes.length)history.push({at:now,changes});
            entries[row.id]={...prev,...snapshot,firstSeen:prev.firstSeen||now,lastSeen:Math.max(prev.lastSeen||0,now),lastProfileSeen:source==='profile'?Math.max(prev.lastProfileSeen||0,now):prev.lastProfileSeen||0,lastListingSeen:source==='listing'?Math.max(prev.lastListingSeen||0,now):prev.lastListingSeen||0,availabilityStatus:'observed',history,profileUrl:'https://spicychat.ai/rulebook/'+row.id};
          }
          await statusRequest({type:'DS_LARGE_STORAGE_MERGE',key:STATUS_KEY,entries});
        };
        if(navigator.locks?.request)await navigator.locks.request('dsq-rulebook-status-v1',run);else await run();
      }
    };
    observationWork=observationWork.catch(()=>{}).then(work).catch(()=>{for(const {row,sig} of rows){if(observationCache.get(row.id)?.sig===sig)observationCache.set(row.id,{sig,at:Date.now()});}DS.setQuickStatus?.('Rulebook history could not be saved');});
  }
  try{chrome.storage.onChanged.addListener((changes,area)=>{if(area!=='local'||!DS.hasSettingStorageChanges?.(changes))return;if(isExplore()||/^\/rulebook\/[0-9a-f-]+/i.test(location.pathname)){fullExploreRefresh=true;DS.scheduleRun?.({priority:'slow',source:'rulebook-settings'});}});}catch{}
  const REASON = 'rulebook:block:';
  const LANGUAGE_REASON = 'rulebook:language:';
  // Reuse the existing page observer. No extra MutationObserver or polling.
  // A runtime pass needs to inspect only cards that native React changed.
  const changedExploreCards = new Set();
  let fullExploreRefresh = true;
  let pickerDirty = true;
  let lastConfigSignature = "";
  let lastRoute = '';
  let lastMode = '';
  let activeLastTime = false;
  let lastSlowDiagnosticAt = 0;
  let lastFullRefreshAt = 0;
  // Native React may touch the same card repeatedly without changing its
  // searchable fields. Keep only cheap per-element snapshots, not metadata
  // lists or a second observer.
  let cardResults = new WeakMap();
  const text = v => String(v == null ? '' : v).replace(/\s+/g, ' ').trim();
  const list = v => [...new Set((Array.isArray(v) ? v : []).map(text).filter(Boolean))];
  const norm = v => DS.searchableTextForMatching?.(v) || text(v).toLowerCase();
  const compact = v => norm(String(v || '').replace(/([a-z0-9])([A-Z])/g, '$1 $2')).replace(/[^\p{L}\p{N}]/gu, '');
  function compileMatcher(value) {
    return { value, normalized: norm(value), compact: compact(value) };
  }
  function firstMatch(values, rules) {
    if (!rules?.length || !values?.length) return '';
    const prepared = values.map(value => ({ normalized: norm(value), compact: compact(value) }));
    for (const rule of rules) {
      if (DS.isTaskForce141Rule?.(rule.value)) { if (values.some(value => DS.matchesTaskForce141Alias(value,rule.value))) return rule.value; continue; }
      if (prepared.some(value => value.normalized.includes(rule.normalized) ||
          (rule.compact.length >= 3 && value.compact.includes(rule.compact)))) return rule.value;
    }
    return '';
  }
  function profileMeta(){
    const id=String(location.pathname.match(/^\/rulebook\/([0-9a-f-]+)\/?$/i)?.[1]||'').toLowerCase();
    if(!UUID.test(id))return null;
    const body=document.querySelector('[data-testid="RulebookProfile-Body"]');
    const name=text(body?.querySelector('h1')?.textContent);
    if(!body||!name)return null;
    return {id,name,description:text(body.querySelector('[data-testid="RulebookProfileHeader-Description"]')?.textContent),creators:[text(body.querySelector('[data-testid="RulebookProfileHeader-CreatorLink"]')?.textContent)].filter(Boolean),tags:[],body};
  }
  function isExplore() {
    return /^\/rulebooks\/explore(?:\/|$)/i.test(DS.normalizedRoutePath?.() || String(location.pathname || ''));
  }
  function metaFor(card) {
    const id = text(card?.getAttribute('data-rulebook-id')).toLowerCase();
    const creatorNode = card?.querySelector('[data-testid="RulebookListCard-CreatorLink"], [data-testid$="-Creator"]');
    const creatorHref = creatorNode?.getAttribute('href') || '';
    const creatorHandle = decodeURIComponent(creatorHref.split('/creator/')[1]?.split(/[?#/]/)[0] || '');
    const descNode = card?.querySelector('[data-testid="RulebookListCard-Description"]');
    const tags = [];
    // Rulebook meter chips (Trust, Health etc.) are NOT tags. Match actual tagged
    // metadata only if the site supplies it; otherwise word/creator/ID rules work.
    card?.querySelectorAll('[data-tag-name], [data-tag-names], [data-tags]').forEach(el => {
      const n = el.getAttribute('data-tag-name');
      if (n) tags.push(n);
      const multi = el.getAttribute('data-tags') || el.getAttribute('data-tag-names');
      if (multi) tags.push(...multi.split(/[,;|]/));
    });
    return {
      id,
      name: text(card?.querySelector('[data-testid="RulebookListCard-Name"]')?.textContent || card?.querySelector('[data-testid="RulebookListCard-OpenButton"]')?.getAttribute('title')),
      description: text(descNode?.getAttribute('title') || descNode?.textContent),
      creators: [text(creatorNode?.textContent), creatorHandle, creatorHandle ? '@' + creatorHandle : ''].filter(Boolean),
      tags: list(tags)
    };
  }
  function compiledRules(settings) {
    return {
      ids: new Set(list(settings.rulebookBlockedIds).map(id => id.toLowerCase())),
      words: list(settings.blockedWords).map(compileMatcher).filter(rule => rule.normalized),
      creators: list(settings.blockedCreators).map(compileMatcher).filter(rule => rule.normalized),
      tags: list(settings.blockedTags).map(compileMatcher).filter(rule => rule.normalized)
    };
  }
  function reasonFor(meta, settings, rules = compiledRules(settings)) {
    if (meta.id && rules.ids.has(meta.id)) return `id:${meta.id}`;
    if (settings.applyBotBlockingToRulebooks === true) { const preset = DS.getArchiveBlockingPresetTitleMatch?.(meta.name, settings); if (preset?.hide) return `preset:${preset.reason}`; }
    if (!(settings.applyBotBlockingToRulebooks === true && settings.blockCards === true)) return '';
    const word = firstMatch([meta.name, meta.description], rules.words);
    if (word) return `word:${word}`;
    const creator = firstMatch(meta.creators, rules.creators);
    if (creator) return `creator:${creator}`;
    const tag = firstMatch(meta.tags, rules.tags);
    if (tag) return `tag:${tag}`;
    return '';
  }
  function targetFor(card) {
    // Discover cards share a single flex results column. Never hide their
    // parent: that would remove every choice from the native picker.
    if (card?.matches?.(PICKER_CARD)) return card;
    // Explore can wrap each card in a plain div AND a Hits-HitCard
    // display:contents wrapper. Hide the whole single-card grid slot, not
    // the inner article (which leaves the plain div occupying a grid cell).
    // Only climb a bounded chain of sole-child wrappers to a known grid.
    let slot = card;
    for (let depth = 0; slot && depth < 4; depth++) {
      const parent = slot.parentElement;
      if (!parent || parent.id === 'root' || parent.tagName !== 'DIV') break;
      if (parent.classList.contains('grid')) return slot;
      if (parent.children.length !== 1 || parent.firstElementChild !== slot) break;
      slot = parent;
    }
    return card;
  }
  function isRulebookHide(reason) {
    return String(reason || '').startsWith(REASON) || String(reason || '').startsWith(LANGUAGE_REASON);
  }
  function clearInnerRulebookHides(card, target) {
    // Repair old article/inner-wrapper hides after the grid slot changes.
    // Never clear another feature's reason, or hide/unhide neighboring cards.
    if (!target || target === card) return false;
    let changed = false;
    for (let node = card; node && node !== target; node = node.parentElement) {
      if (isRulebookHide(node.dataset?.dsReason)) {
        DS.unhideElement?.(node);
        changed = true;
      }
    }
    return changed;
  }
  function restore() {
    cleanupSavedUI();
    if (activeLastTime) {
      document.querySelectorAll(`[data-ds-reason^="${REASON}"], [data-ds-reason^="${LANGUAGE_REASON}"]`).forEach(el => DS.unhideElement?.(el));
      document.querySelectorAll(BUTTON).forEach(el => el.remove());
    }
    activeLastTime = false;
    lastConfigSignature = "";
    lastMode = '';
    fullExploreRefresh = true;
    pickerDirty = true;
    changedExploreCards.clear();
    cardResults = new WeakMap();
  }
  async function block(meta, card, button) {
    if (!UUID.test(meta.id)) return;
    button.disabled = true;
    const old = list(DS.state?.settings?.rulebookBlockedIds).map(v => v.toLowerCase());
    if (!old.includes(meta.id)) old.push(meta.id);
    try {
      const saved = await DS.saveSettingsPatch?.({ rulebookBlockedIds: old });
      if (saved === false) throw new Error('Rulebook block not saved');
      // A native search result can be reused while the settings save awaits.
      if (card.isConnected && metaFor(card).id === meta.id) {
        const target = targetFor(card);
        if ((!target.dataset.dsReason && target.dataset.dsHidden !== '1') || isRulebookHide(target.dataset.dsReason)) {
          DS.hideElement?.(target, REASON + 'id:' + meta.id);
        }
        clearInnerRulebookHides(card, target);
      }
      fullExploreRefresh = true;
      pickerDirty = true;
      DS.setQuickStatus?.(`Blocked Rulebook: ${meta.name || meta.id}`);
    } catch {
      button.disabled = false;
      DS.setQuickStatus?.('Could not save Rulebook block.');
    }
  }
  function buttonFor(card, meta, settings) {
    const old = card.querySelector(BUTTON);
    if (!(settings.rulebookBlockingEnabled === true && settings.showRulebookBlockButtons === true && UUID.test(meta.id))) {
      old?.remove(); return;
    }
    if (old) return;
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'ds-rulebook-block-button';
    button.dataset.dsOwned = '1';
    button.setAttribute('aria-label', 'Block this Rulebook');
    button.title = 'Block this Rulebook in QoL';
    button.textContent = '×';
    // Standalone cards have a native More button; picker cards do not.
    const inPicker = card.matches(PICKER_CARD);
    Object.assign(button.style, {
      position: 'absolute', top: '8px', right: inPicker ? '8px' : '44px', zIndex: '12',
      width: '28px', height: '28px', borderRadius: '999px', border: '0',
      background: 'rgba(0,0,0,.7)', color: '#fff', fontSize: '21px',
      lineHeight: '24px', cursor: 'pointer', padding: '0'
    });
    button.addEventListener('click', event => {
      event.preventDefault(); event.stopPropagation(); event.stopImmediatePropagation();
      void block(meta, card, button);
    }, true);
    card.appendChild(button);
  }
  // The global QoL page observer already sees native React mutations. Use
  // those existing batches to mark changed Explore cards; do not observe the
  // whole page a second time or rebuild unchanged card metadata on scroll.
  DS.rulebookExploreMutationsRelevant = function rulebookExploreMutationsRelevant(mutations) {
    if (!isExplore() || !Array.isArray(mutations) || !mutations.length) return false;
    let relevant = false;
    const mark = card => {
      if (!card || !card.isConnected) return;
      changedExploreCards.add(card);
      relevant = true;
    };
    for (const mutation of mutations) {
      const target = mutation.target?.nodeType === 1 ? mutation.target : mutation.target?.parentElement;
      // Button/badge animation inside our own card controls cannot alter
      // native Rulebook metadata and must not trigger another processing pass.
      if (target?.closest?.(`${BUTTON},${SAVE_BUTTON},#${SAVE_DIALOG},#${SAVE_OPEN}`)) continue;
      mark(target?.closest?.(EXPLORE_CARD));
      for (const node of mutation.addedNodes || []) {
        if (node?.nodeType !== 1 || node.matches?.(`${BUTTON},${SAVE_BUTTON},#${SAVE_DIALOG},#${SAVE_OPEN}`)) continue;
        if (node.matches?.(EXPLORE_CARD)) mark(node);
        else if (node.childElementCount > 0) {
          // Only inspect the actual newly added subtree, never the page/root.
          node.querySelectorAll?.(EXPLORE_CARD).forEach(mark);
        }
      }
    }
    return relevant;
  };
  // Only native Discover mount/search/sort mutations invalidate the chat
  // slow lane. Streaming replies and unrelated chat UI changes cannot do so.
  DS.rulebookDiscoverMutationsRelevant = function rulebookDiscoverMutationsRelevant(mutations) {
    if (!Array.isArray(mutations) || !mutations.length) return false;
    for (const mutation of mutations) {
      const target = mutation.target?.nodeType === 1 ? mutation.target : mutation.target?.parentElement;
      if (target?.closest?.(PICKER)) { pickerDirty = true; return true; }
      for (const node of [...(mutation.addedNodes || []), ...(mutation.removedNodes || [])]) {
        if (node?.nodeType !== 1) continue;
        if (node.matches?.(PICKER_CARD) || node.matches?.('[data-testid="ConversationRulebookPicker-Modal"], [data-testid="RulebookDiscoverTab"]') || node.querySelector?.('[data-testid="RulebookDiscoverTab"]')) {
          pickerDirty = true;
          return true;
        }
      }
    }
    return false;
  };
  DS.removePublicRulebookQoL = restore;
  DS.getPublicRulebookCardMeta = metaFor;
  DS.getPublicRulebookBlockReason = meta => {
    const settings = DS.state?.settings || {};
    return settings.rulebookBlockingEnabled === true ? reasonFor(meta || {}, settings) : '';
  };
  DS.applyPublicRulebookQoL = function applyPublicRulebookQoL() {
    const settings = DS.state?.settings || {};
    const explore = isExplore();
    const profile = !explore ? profileMeta() : null;
    if(profile){
      if(activeLastTime)restore();
      if(settings.enabled===true&&settings.saveRulebooksEnabled===true){
        saveButtonFor(profile.body,profile,true);
        if(savedRecords===null&&!savedLoad)ensureSaved().catch(e=>DS.setQuickStatus?.(e.message));
      }else cleanupSavedUI();
      if(settings.enabled===true&&settings.rulebookTrackHistory===true)observeRulebooks([profile],'profile');
      return;
    }
    const picker = explore ? null : document.querySelector(PICKER);
    const languageActive = settings.enableLanguageFilter === true && settings.languageFilterRulebooks === true;
    const saveActive = explore && settings.saveRulebooksEnabled === true && settings.enabled === true;
    if ((!explore && !picker) || settings.enabled !== true || (settings.rulebookBlockingEnabled !== true && !languageActive && !saveActive && !(explore&&settings.rulebookTrackHistory===true))) {
      if (activeLastTime || document.getElementById(SAVE_OPEN) || document.querySelector(SAVE_BUTTON)) restore();
      return;
    }
    reconcileSavedToolbar(saveActive);
    const mode = explore ? 'explore' : 'picker';
    const route = String(location.pathname || '');
    // Settings may be patched in place, so reference equality alone is not
    // sufficient. The small relevant-rule signature prevents stale filtering.
    const configSignature = JSON.stringify([
      settings.enabled, settings.rulebookBlockingEnabled, settings.rulebookTrackHistory, saveActive, savedRevision,
      settings.applyBotBlockingToRulebooks, settings.blockCards,
      settings.showRulebookBlockButtons, settings.rulebookBlockedIds,
      settings.blockedWords, settings.blockedCreators, settings.blockedTags, settings.archiveBlockingPresetsEnabled, settings.archiveBlockingPresetsSelection, DS.state.archiveBlockingRevision,
      settings.enableLanguageFilter, settings.languageFilterRulebooks,
      settings.allowedLanguages, settings.languageSelectionMode
    ]);
    if (lastConfigSignature !== configSignature || lastRoute !== route || lastMode !== mode) {
      fullExploreRefresh = true;
      pickerDirty = true;
    }
    lastConfigSignature = configSignature;
    lastRoute = route;
    lastMode = mode;
    activeLastTime = true;
    // Rare reconciliation for native attribute-only changes that the shared
    // observer deliberately does not watch. No new timer or polling is added.
    if (explore && Date.now() - lastFullRefreshAt > 60000) fullExploreRefresh = true;
    if (explore && !fullExploreRefresh && changedExploreCards.size === 0) {
      const perf = DS.state.runtimePerformance || (DS.state.runtimePerformance = {});
      perf.rulebookExploreUnchangedPassesSkipped = Number(perf.rulebookExploreUnchangedPassesSkipped || 0) + 1;
      return;
    }
    if (!explore && !pickerDirty) return;
    const startedAt = performance.now();
    const isFullExplorePass = explore && fullExploreRefresh;
    if (isFullExplorePass) lastFullRefreshAt = Date.now();
    const cards = explore
      ? (fullExploreRefresh ? document.querySelectorAll(EXPLORE_CARD) : [...changedExploreCards])
      : picker.querySelectorAll(PICKER_CARD);
    fullExploreRefresh = false;
    pickerDirty = false;
    changedExploreCards.clear();
    const rules = compiledRules(settings);
    const observations=[];
    let checked = 0;
    let unchanged = 0;
    for (const card of cards) {
      if (!card.isConnected) continue;
      const meta = metaFor(card);
      if (!UUID.test(meta.id)) continue;
      const target = targetFor(card);
      const repairedInnerHide = clearInnerRulebookHides(card, target);
      if(explore&&settings.rulebookTrackHistory===true)observations.push(meta);
      if (saveActive) saveButtonFor(card,meta);
      const signature = JSON.stringify(meta);
      const currentReason = String(target?.dataset?.dsReason || '');
      const wantsButton = settings.rulebookBlockingEnabled === true && settings.showRulebookBlockButtons === true;
      const buttonPresent = !!card.querySelector(BUTTON);
      const prior = cardResults.get(card);
      const priorReason = String(prior?.appliedReason || '');
      const stillApplied = priorReason
        ? (currentReason === priorReason && target?.dataset?.dsHidden === '1' && target?.classList?.contains('ds-hidden'))
        : (!currentReason || (!currentReason.startsWith(REASON) && !currentReason.startsWith(LANGUAGE_REASON)));
      if (!repairedInnerHide && prior && prior.target === target && prior.signature === signature &&
          prior.config === configSignature && buttonPresent === wantsButton && stillApplied) {
        unchanged++;
        continue;
      }
      checked += 1;
      buttonFor(card, meta, settings);
      const why = settings.rulebookBlockingEnabled === true ? reasonFor(meta, settings, rules) : '';
      const language = !why && languageActive
        ? DS.getPublicListingLanguageHideReason?.(meta, 'rulebook') || '' : '';
      let desiredReason = why ? REASON + why : language ? LANGUAGE_REASON + language : '';
      if (desiredReason && !currentReason && target?.dataset?.dsHidden === '1') {
        // Do not overwrite a separate feature's hidden state.
        desiredReason = '';
      }
      if (desiredReason) {
        if (!currentReason || currentReason.startsWith(REASON) || currentReason.startsWith(LANGUAGE_REASON)) {
          if (currentReason !== desiredReason || target?.dataset?.dsHidden !== '1' || !target?.classList?.contains('ds-hidden')) {
            DS.hideElement?.(target, desiredReason);
          }
        }
      } else if (currentReason.startsWith(REASON) || currentReason.startsWith(LANGUAGE_REASON)) DS.unhideElement?.(target);
      cardResults.set(card, { target, signature, config: configSignature, appliedReason: desiredReason });
    }
    if(observations.length)observeRulebooks(observations,'listing');
    if (explore) {
      const perf = DS.state.runtimePerformance || (DS.state.runtimePerformance = {});
      perf.rulebookExploreScans = Number(perf.rulebookExploreScans || 0) + 1;
      perf.rulebookExploreCardsChecked = Number(perf.rulebookExploreCardsChecked || 0) + checked;
      perf.rulebookExploreUnchangedCardsSkipped = Number(perf.rulebookExploreUnchangedCardsSkipped || 0) + unchanged;
      const durationMs = performance.now() - startedAt;
      perf.rulebookExploreWorstScanMs = Math.max(Number(perf.rulebookExploreWorstScanMs || 0), Math.round(durationMs * 10) / 10);
      if (durationMs >= 24 && Date.now() - lastSlowDiagnosticAt > 3000) {
        lastSlowDiagnosticAt = Date.now();
        DS.diagPerformance?.('rulebook-explore-slow-scan', { durationMs: Math.round(durationMs * 10) / 10, cards: checked });
      }
    }
  };

})();
}
