// Opt-in Chat Index, launched from chat-list tools in its own readable window.
if (!window.__DSQ_TAB_GATE__?.paused) {
(() => {
  "use strict";
  const DS = window.DragonScriptQoL;
  if (!DS) return;

  const INDEX_KEY = "dsQolChatIndexV1";
  const FAVORITES_KEY = "dsQolFavoriteConversationsV1";
  const TEXT_KEY = "dsQolChatTextIndexV1";
  const TEXT_ROW_PREFIX = "dsQolChatTextV1:";
  let textSearchHits = new Map();
  let textSearchSequence = 0;
  let textSearchTimer = null;
  let textSearchRunning = false;
  const TEXT_MESSAGES_PER_CHAT = 300;
  const TEXT_MAX_CHATS = 2000;
  // Indexing conversation messages is manual and local-only: no background requests.
  let textIndex = null;
  let textIndexPromise = null;
  let textSearchEnabled = false;
  let textScanActive = false;
  let textScanCancel = false;
  let textScanBatch = 5;
  let textScanMessage = "";
  const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const PAGE_SIZE = 48;
  const CHECKPOINT_PAGES = 10;
  let snapshot = null;
  let indexActive = false;
  let indexDirty = false;
  let pendingPages = 0;
  let importRank = 0;
  let importRunAt = 0;
  let lastLoadPromise = null;
  let flushChain = Promise.resolve();
  let chatFavorites = null;
  let availability = null;
  let filter = "all";
  let indexSort = "recent";
  let multiChatOnly = false;
  let searchMode = "conversations";
  let expandedSampleId = "";
  let expandedSampleLimit = 12;
  let sampleReadSerial = 0;
  const sampleCache = new Map();
  let searchText = "";
  let limit = PAGE_SIZE;
  let viewOpen = false;
  let viewEpoch=0;
  let viewMode = "standalone";
  let host = null;
  let pendingRenderTimer = null;
  let renderDueAt = 0;
  let routeCheckQueued = false;
  let nativePanel = null;
  let nativeSearchTimer = null;
  let nativeListObserver = null;
  let nativeListObserverHost = null;
  let nativeSearchSerial = 0;
  let nativeSearchLimit = 24;
  let nativeLastQuery = "";
  const NATIVE_PAGE_SIZE = 24;

  const clean = value => String(value ?? "").replace(/\s+/g, " ").trim();
  const normalizeId = value => clean(value).toLowerCase();
  const goodId = value => UUID.test(value);
  const asImage = value => {
    const image = clean(value);
    if (/^https:\/\/(?:cdn\.nd-api\.com|cms\.cdn\.nd-api\.com|spicychat\.ai|www\.spicychat\.ai)\//i.test(image)) return image;
    if (/^\/?avatars\//i.test(image)) return `https://cdn.nd-api.com/${image.replace(/^\/+/, "")}`;
    return "";
  };
  // Account-bound Persona view of the existing Chat Index. The ordinary
  // legacy index is intentionally never treated as verified Persona evidence.
  const PERSONA_HISTORY_KEY='dsqNativePersonaHistoryV1';
  const PERSONA_OVERRIDE_PREFIX='dsqPersonaHistoryCorrectionsV1:';
  const PERSONA_IMPORTED_PREFIX='dsqPersonaHistoryCorrectionsImportedV1:';
  let personaMode=false,personaAccount=null,personaEntries=[],personaPeople=[],personaLabels=new Map(),personaQuery='',personaGroup='none',personaPrevious=DS.state?.settings?.personaHistoryIncludePrevious===true,personaReadSerial=0,personaHint='',personaEntryMap=new Map(),personaRoster=[],personaLinkHandled='';
  const personaEnabled=()=>DS.state?.settings?.enabled===true&&DS.state.settings.enablePersonaChatHistory===true&&!DS.isQolPausedForTab?.();
  function canonical(v){return goodId(v)?String(v).toLowerCase():null;}
  function dateValue(v){const n=typeof v==='number'||typeof v==='string'&&/^\d{12,13}$/.test(v)?Number(v):Date.parse(v);return Number.isFinite(n)&&n>0?n:0;}
  const causalCorrection=r=>!!canonical(r?.rev)&&Array.isArray(r.parents)&&r.parents.length<=256&&r.parents.every(canonical)&&new Set(r.parents).size===r.parents.length&&!r.parents.includes(r.rev);
  function mergedCorrections(local,remote){
    const rows={...(local?.rows||{})};
    const order=v=>v.reset===true?"~":v.personaId||"";
    for(const [id,r] of Object.entries(remote?.rows||{})){
      if(!canonical(id)||!canonical(r?.botId)||!Number.isSafeInteger(r.at)||r.at<=0||!(r.reset===true||r.personaId===null||canonical(r.personaId)))continue;
      const old=rows[id];if(old&&old.botId!==r.botId)continue;
      if(old&&causalCorrection(r)){
        // No clock-based overwrite of a conflicting explicit local decision.
        if(causalCorrection(old)&&r.parents.includes(old.rev)&&old.parents.every(p=>r.parents.includes(p)))rows[id]=r;
        else if(old.rev===r.rev&&old.at===r.at&&old.reset===r.reset&&old.personaId===r.personaId)rows[id]=r;
        else if(old.at===r.at&&old.reset===r.reset&&old.personaId===r.personaId)rows[id]=r;
        continue;
      }
      if(!old||r.at>old.at||r.at===old.at&&order(r)>order(old))rows[id]=r;
    }
    return rows;
  }
  function historyRows(inventory,nativeRows,overrides){
    const rows=new Map(),conflicts=new Set();
    const add=(r,source)=>{
      const id=canonical(r?.conversation),bot=canonical(r?.bot);if(!id||!bot||conflicts.has(id))return;
      const old=rows.get(id);if(old&&old.botId!==bot){rows.delete(id);conflicts.add(id);return;}
      const o=old||{conversationId:id,botId:bot,name:'',messageCount:null,observations:new Map(),lastActivity:0,indexRunAt:0};
      o.name=String(r.name||o.name||'').slice(0,200);o.lastActivity=Math.max(o.lastActivity,dateValue(r.lastAt));o.indexRunAt=Math.max(o.indexRunAt,dateValue(r.at)); 
      if(source==='scanner'&&Number.isSafeInteger(r.messageCount)&&r.messageCount>=0)o.messageCount=r.messageCount;
      for(const v of [...(Array.isArray(r.observedPersonas)?r.observedPersonas:[]),...(r.latestConfirmed?[r.latestConfirmed]:[]),...(r.persona?[{id:r.persona,at:r.at}]:[])]){
        const pid=canonical(v?.id),at=dateValue(v?.at);if(pid&&at)o.observations.set(pid,Math.max(o.observations.get(pid)||0,at));
      }
      rows.set(id,o);
    };
    for(const [conversation,bot] of Object.entries(inventory?.conversations||{})){const r=inventory?.bots?.[bot];add({conversation,bot,name:r?.name},'identity');}
    for(const r of Object.values(inventory?.personaRows||{})){const bot=inventory?.bots?.[r.bot];add({...r,name:r.name||bot?.name},'scanner');}
    for(const r of Object.values(nativeRows||{}))add(r,'native');
    for(const [conversation,fix] of Object.entries(overrides||{}))if(!fix?.reset&&!rows.has(conversation)&&canonical(conversation)&&canonical(fix?.botId))add({conversation,bot:fix.botId},'identity');
    for(const row of rows.values()){
      const observed=[...row.observations].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0]));
      row.nativePersona=observed[0]&&observed[0][1]!==observed[1]?.[1]?observed[0][0]:null;
      row.previousPersonas=observed.map(v=>v[0]);row.personaId=row.nativePersona;row.manual=false;
      const fix=overrides?.[row.conversationId];if(!fix?.reset&&fix?.botId===row.botId&&(fix.personaId===null||canonical(fix.personaId))){row.personaId=canonical(fix.personaId);row.manual=true;}
      row.nativeConflict=!!observed.length&&!row.nativePersona;delete row.observations;row.name||=row.botId;
    }
    return [...rows.values()];
  }
  function directoryFor(rows,roster,aliases={}){
    const ids=new Set(rows.flatMap(r=>[r.personaId,...r.previousPersonas].filter(Boolean)));
    const names=new Map((roster||[]).filter(p=>canonical(p?.id)).map(p=>[canonical(p.id),String(p.name||'').slice(0,100)]));
    for(const id of names.keys())ids.add(id);return [...ids].sort().map(id=>{const name=names.get(id)||'',alias=names.has(id)&&typeof aliases[id]?.alias==='string'?aliases[id].alias.trim().slice(0,120):'';return {id,name,...(alias&&alias!==name?{displayName:alias}:{})};});
  }
  function personaTargets(query,people){
    if(!query.trim())return {ids:null,error:''};
    const ids=new Set();for(const part of query.split(/[,;\n]/).map(v=>v.trim()).filter(Boolean)){
      if(/^(unknown|unassigned)$/i.test(part)){ids.add('unknown');continue;}
      const id=canonical(part);if(id){ids.add(id);continue;}
      const variants=people.filter(p=>p.displayName&&p.displayName.toLowerCase()===part.toLowerCase());const found=globalThis.DSQPersonaRules?.resolvePersonaTarget(part,people);
      if(variants.length){if(variants.length!==1||found?.status==='ambiguous'||found?.status==='resolved'&&found.id!==variants[0].id)return {ids:new Set(),error:'Ambiguous Persona; use its full UUID: '+part};ids.add(variants[0].id);continue;}
      if(found?.status!=='resolved')return {ids:new Set(),error:found?.status==='ambiguous'?'Ambiguous Persona; use its full UUID or extended Mini ID: '+part:'Unknown Persona reference: '+part};
      ids.add(found.id);
    }return {ids,error:''};
  }
  function personaMatches(row,ids,previous){if(!ids)return true;if(ids.has(row.personaId||'unknown'))return true;return previous&&row.previousPersonas.some(id=>ids.has(id));}
  function buildPersonaLabels(people){const engine=globalThis.DSQPersonaRules,bases=new Map();for(const p of people){const base=engine?.miniBase(p.id)||p.id;bases.set(base,(bases.get(base)||0)+1);}
    return new Map(people.map(p=>{const base=engine?.miniBase(p.id)||p.id,mini=bases.get(base)>1?base+'-'+p.id.replace(/-/g,'').toUpperCase():base;return [p.id,(p.displayName||p.name||'Unavailable Persona')+' · '+mini];}));}
  function personaLabel(id){return id?personaLabels.get(id)||('Unavailable Persona · '+id):'Unknown / Unassigned';}
  function historyStats(rows){return {conversations:rows.length,bots:new Set(rows.map(r=>r.botId)).size,lastActivity:rows.reduce((max,r)=>Math.max(max,r.lastActivity||0),0)};}
  // Testable pure functions; no network or saved data modified here.
  DS.personaChatHistoryEngine=Object.freeze({historyRows,directoryFor,personaTargets,personaMatches,historyStats,mergedCorrections});
  function resetPersonaView(){personaReadSerial++;personaAccount=null;personaEntries=[];personaPeople=[];personaEntryMap.clear();personaLabels.clear();personaRoster=[];personaHint='';}
  async function verifyPersonaAccount(explicit){
    const id=await DS.readPersonaHistoryAccount?.({cachedOnly:!explicit});if(typeof id!=='string'||!id||id.length>160||/[\s\x00-\x1f]/.test(id))throw Error('Verify the current native account to view private Persona history.');
    const scope=(await DS.readObservedAccountScope?.())?.scope;
    if(!/^[a-f0-9]{64}$/.test(scope||''))throw Error('Verified native account scope unavailable.');
    const key=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode('dsq-your-stats-native-account-v1:'+(canonical(id)||id)))),b=>b.toString(16).padStart(2,'0')).join('');
    return {id,scope,key};
  }
  function personaStateCurrent(serial,epoch){return personaEnabled()&&personaMode&&viewOpen&&viewEpoch===epoch&&personaReadSerial===serial&&isRoute();}
  async function readPersonaView(explicit=false){
    const serial=++personaReadSerial,epoch=viewEpoch,expected=personaAccount;personaHint='Checking saved Persona history…';if(explicit){personaEntries=[];personaPeople=[];personaEntryMap.clear();}scheduleRender(0);
    try{
      const a=await verifyPersonaAccount(explicit);if(!personaStateCurrent(serial,epoch))return;
      if(expected&&expected.key!==a.key){resetPersonaView();personaHint='Account changed. Reopen Persona history.';scheduleRender(0);return;}
      let roster=personaRoster;if(explicit){try{roster=await DS.readPersonaHistoryRoster?.(a.id)||[];}catch{roster=[];}}
      if(!personaStateCurrent(serial,epoch))return;
      const inventoryKey='dsqScannerInventoryV2:'+a.key,fixKey=PERSONA_OVERRIDE_PREFIX+a.key,importedKey=PERSONA_IMPORTED_PREFIX+a.key;
      const aliasesEnabled=DS.state.settings.enablePersonaOrganizer===true&&DS.state.settings.personaOrgDisplayNames!==false;
      const data=await DS.storageGet([inventoryKey,fixKey,importedKey,PERSONA_HISTORY_KEY,...(aliasesEnabled?["personaOrganization"]:[])],{strict:true});
      if(!personaStateCurrent(serial,epoch))return; if((await DS.readObservedAccountScope?.())?.scope!==a.scope)throw Error("Account changed during read.");if(!personaStateCurrent(serial,epoch))return;
      const group=data[PERSONA_HISTORY_KEY]?.accounts?.[a.scope],inv=data[inventoryKey];
      personaEntries=historyRows(inv,group?.rows,mergedCorrections(data[fixKey],data[importedKey]?.account===a.key?data[importedKey]:null));personaEntryMap=new Map(personaEntries.map(r=>[r.conversationId,r]));
      personaRoster=roster;personaPeople=directoryFor(personaEntries,personaRoster,aliasesEnabled?data.personaOrganization?.meta:undefined);personaLabels=buildPersonaLabels(personaPeople);personaAccount=a;
      personaHint=personaEntries.length+' account-verified saved conversation identities · '+(inv?.finished?'scanner inventory completed at '+new Date(inv.checkedAt).toLocaleString():'partial inventory')+(group?.limited?' · native observation limit reached':'')+(personaRoster.length?'':' · Persona roster unavailable (IDs only)')+'. Last observed associations only; original Persona and message-level authorship unknown.';
      populatePersonaPicker();scheduleRender(0);
    }catch(e){if(personaStateCurrent(serial,epoch)){resetPersonaView();personaHint=e.message||'Persona history unavailable.';scheduleRender(0);}}
  }
  function populatePersonaPicker(){
    const select=uiRoot()?.querySelector('#ds-qol-ci-persona-picker');if(!select)return;select.replaceChildren();
    const add=(value,label)=>{const o=el('option','',label);o.value=value;select.append(o);};add('','Add Persona to filter…');add('unknown','Unknown / Unassigned');
    for(const p of personaPeople.slice(0,500))add(p.id,personaLabel(p.id));if(personaPeople.length>500)add("","More Personas: type a name or ID");
  }
  async function correctPersona(entry){
    const a=personaAccount,epoch=viewEpoch;if(!a||!personaEnabled()||!personaMode||!navigator.locks?.request)return;
    const raw=prompt('Persona history correction (shared only if private correction sync is enabled). Enter a full native Persona UUID, a unique Mini ID, "unknown", or "reset" to restore native evidence. This does not change SpicyChat, automatic assignment or For You.',entry.personaId||'unknown');if(raw===null)return;
    const value=raw.trim(),reset=/^reset$/i.test(value);let id=null;
    if(!reset&&!/^(unknown|unassigned)$/i.test(value)){id=canonical(value);if(!id){const found=globalThis.DSQPersonaRules?.resolvePersonaTarget(value,personaPeople,{allowNames:false});if(found?.status!=='resolved'){alert('Enter an unambiguous native or QoL Persona ID.');return;}id=found.id;}}
    const key=PERSONA_OVERRIDE_PREFIX+a.key,still=()=>viewOpen&&viewEpoch===epoch&&personaMode&&personaEnabled()&&personaAccount===a&&personaEntryMap.get(entry.conversationId)?.botId===entry.botId;
    try{
      await navigator.locks.request(key,async()=>{
        if(!still()||(await verifyPersonaAccount(true)).key!==a.key||!still())throw Error('Account or view changed.');
        const importedKey=PERSONA_IMPORTED_PREFIX+a.key,data=await DS.storageGet([key,importedKey],{strict:true}),old=data[key];if(old!==undefined&&(old?.version!==1||!old.rows||typeof old.rows!=='object'||Array.isArray(old.rows)))throw Error('Correction storage unavailable; no changes made.');
        const rows={...(old?.rows||{})},last=mergedCorrections(old,data[importedKey]?.account===a.key?data[importedKey]:null)[entry.conversationId];
        const nativeRemote=data[importedKey]?.account===a.key?data[importedKey]?.rows?.[entry.conversationId]:null,previous=rows[entry.conversationId];
        const parents=[...new Set([previous,nativeRemote].filter(r=>r?.botId===entry.botId&&causalCorrection(r)).flatMap(r=>[r.rev,...r.parents]))].sort();
        if(parents.length>256)throw Error("Persona correction history limit reached; existing copies retained.");
        rows[entry.conversationId]={botId:entry.botId,at:Math.max(Date.now(),(last?.at||0)+1,(nativeRemote?.at||0)+1),rev:crypto.randomUUID(),parents,...(reset?{reset:true}:{personaId:id})};
        if(Object.keys(rows).length>50000)throw Error('Correction limit reached.');
        if(!still()||(await DS.readObservedAccountScope?.())?.scope!==a.scope||!still())throw Error('Account or view changed.');
        if(await DS.storageSet({[key]:{version:1,rows}},{immediate:true})!==true)throw Error('Could not confirm correction storage.');
      });await readPersonaView(false);
    }catch(e){if(still()){personaHint=e.message;scheduleRender(0);}}
  }

  const newIndex = () => ({ version: 1, entries: {}, lastFullScanAt: 0, lastRefreshAt: 0, lastScanOutcome: "never", updatedAt: 0 });

  function normalizeIndex(value) {
    if (!value || typeof value !== "object" || value.version !== 1 || !value.entries || typeof value.entries !== "object" || Array.isArray(value.entries)) return newIndex();
    return {
      version: 1,
      entries: value.entries,
      lastFullScanAt: Math.max(0, Number(value.lastFullScanAt) || 0),
      lastRefreshAt: Math.max(0, Number(value.lastRefreshAt) || 0),
      lastScanOutcome: clean(value.lastScanOutcome || "unknown"),
      updatedAt: Math.max(0, Number(value.updatedAt) || 0)
    };
  }

  async function loadIndex() {
    if (snapshot) return snapshot;
    if (lastLoadPromise) return lastLoadPromise;
    lastLoadPromise = DS.storageGet([INDEX_KEY]).then(data => {
      // Import capture and opening the panel may run concurrently. Do not
      // replace an in-memory index that has already begun receiving rows.
      if (!snapshot) snapshot = normalizeIndex(data?.[INDEX_KEY]);
      return snapshot;
    }).finally(() => { lastLoadPromise = null; });
    return lastLoadPromise;
  }

  async function loadTextIndex() {
    if (textIndex) return textIndex;
    if (textIndexPromise) return textIndexPromise;
    textIndexPromise = DS.storageGet([TEXT_KEY],{strict:true}).then(result => {
      const data = result?.[TEXT_KEY];
      if(data!==undefined&&(!data||data.version!==1||!data.entries||typeof data.entries!=="object"||Array.isArray(data.entries)))throw Error("Invalid saved message index");
      if (!textIndex) textIndex = data?.version === 1 && data?.entries && typeof data.entries === "object"
        ? data : { version: 1, entries: {}, updatedAt: 0 };
      return textIndex;
    }).finally(() => { textIndexPromise = null; });
    return textIndexPromise;
  }
  async function saveTextIndex() {
    const data = textIndex;
    if (!data) return;
    data.updatedAt = Date.now();
    const ok = await DS.storageSet({ [TEXT_KEY]: JSON.parse(JSON.stringify(data)) }, { immediate: true });
    if (ok === false) throw Error("Could not save local message index");
  }
  const summaryForSearch = row => {
    const raw = row?.content || row?.text || row?.message;
    return (typeof raw === "string" ? raw : "").replace(/\s+/g, " ").trim().slice(0, 450);
  };
  function textMatches(entry, needle) {
    if (!needle || !textSearchEnabled) return null;
    return textSearchHits.get(entry.conversationId) || null;
  }
  function scheduleTextSearch(delay = 300) {
    clearTimeout(textSearchTimer);
    const serial = ++textSearchSequence;
    // Matches belong to a specific query. Never display the previous query's
    // results while an asynchronous storage search is still running.
    if (textSearchHits.size) {
      textSearchHits = new Map();
      if (viewOpen) scheduleRender(0);
    }
    if (!textSearchEnabled || !searchText.trim()) {
      textSearchHits = new Map(); textSearchRunning = false;
      scheduleRender(0); return;
    }
    textSearchTimer = setTimeout(() => void searchStoredText(serial), delay);
  }
  async function searchStoredText(serial) {
    if (serial !== textSearchSequence || !textSearchEnabled) return;
    textSearchRunning = true;
    try {
      await loadTextIndex();
      const query = String(searchText || "").toLocaleLowerCase().trim();
      const matches = new Map();
      const ids = Object.keys(textIndex.entries);
      for (let i = 0; i < ids.length; i += 25) {
        if (serial !== textSearchSequence || !textSearchEnabled || !viewOpen) return;
        const batch = ids.slice(i, i + 25);
        const keys = batch.map(id => `${TEXT_ROW_PREFIX}${id}`);
        const data = await DS.storageGet(keys);
        for (const id of batch) {
          const rows = data?.[`${TEXT_ROW_PREFIX}${id}`]?.messages || [];
          let count = 0, first = "";
          for (const row of rows) if (String(row.text || "").toLocaleLowerCase().includes(query)) {
            count++; if (!first) first = String(row.text || "").slice(0, 240);
          }
          if (count) matches.set(id, { count, first });
        }
        // Explicit cooperative yield between batches; searches are not a startup task.
        await new Promise(resolve => setTimeout(resolve, 0));
      }
      if (serial !== textSearchSequence || !textSearchEnabled) return;
      textSearchHits = matches;
      textScanMessage = `Found message matches in ${matches.size} indexed chats. Partial chats may have older matches missing.`;
    } catch (error) {
      textScanMessage = `Local text search stopped: ${error?.message || error}`;
    } finally {
      if (serial === textSearchSequence) { textSearchRunning = false; scheduleRender(0); }
    }
  }
  async function indexNextChats(recheck = false) {
    if (textScanActive || !viewOpen || !isEnabled() || !textSearchEnabled) return;
    textScanActive = true; textScanCancel = false;
    const op = DS.diagOperationStart?.("chat-index", "manual-message-index", { batch: textScanBatch });
    let succeeded = 0, requests = 0, errors = 0;
    try {
      await Promise.all([loadIndex(), loadTextIndex()]);
      if (typeof (DS.fetchChatHistoryPageShared || DS.fetchChatHistoryPage) !== "function") throw Error("Authenticated chat-history reader unavailable");
      const entries = Object.values(snapshot.entries)
        .filter(row => goodId(row?.botId) && goodId(row?.conversationId)
          && (recheck ? !!textIndex.entries[row.conversationId] : !textIndex.entries[row.conversationId]));
      if (recheck) {
        // Oldest locally sampled chats go first; never auto-refresh while browsing.
        entries.sort((a,b) => Number(textIndex.entries[a.conversationId]?.at || 0)-Number(textIndex.entries[b.conversationId]?.at || 0));
      } else {
        entries.sort((a,b) => Number(b.indexRunAt || 0)-Number(a.indexRunAt || 0) || Number(a.indexRank || 0)-Number(b.indexRank || 0));
      }
      const availableSlots = recheck ? textScanBatch : Math.max(0, TEXT_MAX_CHATS - Object.keys(textIndex.entries).length);
      const batch = entries.slice(0, Math.min(textScanBatch, availableSlots));
      if (!batch.length) {
        textScanMessage = recheck ? "No stored message samples to refresh." : (availableSlots ? "All indexed chats have message samples." : "Local message index reached its 2,000-chat safety limit.");
        return;
      }
      for (const entry of batch) {
        if (textScanCancel || !viewOpen || !isEnabled() || !textSearchEnabled) break;
        const seen = new Set(); const rows = []; let lastId = ""; let partial = true;
        let pageSize = 100;
        try {
          for (let page = 0; page < 6 && rows.length < TEXT_MESSAGES_PER_CHAT && !textScanCancel; page++) {
            let response;
            try { response = await (DS.fetchChatHistoryPageShared || DS.fetchChatHistoryPage)(entry.botId, entry.conversationId, { limit: pageSize, lastId, forceRefresh: recheck }); requests++; }
            catch (error) {
              if (page === 0 && [400, 413, 422].includes(Number(error?.httpStatus || 0))) {
                pageSize = 50; response = await (DS.fetchChatHistoryPageShared || DS.fetchChatHistoryPage)(entry.botId, entry.conversationId, { limit: pageSize, lastId, forceRefresh: recheck }); requests++;
              } else throw error;
            }
            const incoming = response?.data?.messages;
            if (!Array.isArray(incoming)) throw Error("History API returned no messages");
            for (const msg of incoming) {
              const id = clean(msg?.id); const value = summaryForSearch(msg);
              if (!id || seen.has(id) || !value) continue;
              seen.add(id); rows.push({ id, text: value });
              if (rows.length >= TEXT_MESSAGES_PER_CHAT) break;
            }
            const oldest = incoming[incoming.length - 1] || null;
            if (!incoming.length || (oldest && Object.prototype.hasOwnProperty.call(oldest,"prev_id") && !oldest.prev_id) || incoming.length < pageSize) { partial = false; break; }
            const next = clean(oldest?.id);
            if (!next || next === lastId) break;
            lastId = next;
            await new Promise(resolve => setTimeout(resolve, 40));
          }
          if (textScanCancel) break;
          const rowKey = `${TEXT_ROW_PREFIX}${entry.conversationId}`;
          if (await DS.storageSet({ [rowKey]: { messages: rows } }, { immediate: true }) === false) throw Error("Could not checkpoint indexed messages");
          sampleCache.delete(entry.conversationId);
          textIndex.entries[entry.conversationId] = { at: Date.now(), partial, count: rows.length, messageCountAtIndex: Math.max(0, Number(entry.messageCount) || 0) };
          await saveTextIndex(); succeeded++;
          textScanMessage = `Indexed ${succeeded}/${batch.length} chats · ${requests} API requests. Partial chats are labeled.`;
          scheduleRender(200);
        } catch (error) {
          errors++;
          textScanMessage = `Stopped after ${succeeded} chats: ${error?.message || error}. Completed indexes are saved.`;
          // A failed authorization/connection must not be retried across hundreds of chats.
          break;
        }
      }
      if (!errors && !textScanCancel) textScanMessage = `${recheck ? "Refreshed" : "Indexed"} ${succeeded} chats (${requests} requests). ${recheck ? "Older stored samples remain until refreshed." : "Use Index next for more."}`;
      if (succeeded && textSearchEnabled && searchText.trim()) scheduleTextSearch(0);
    } catch (error) {
      textScanMessage = `Message scan stopped: ${error?.message || error}`;
    } finally {
      textScanActive = false;
      if(!viewOpen&&!textIndexPromise)textIndex=null;
      DS.diagOperationEnd?.(op, { scanned: succeeded, errors, outcome: textScanCancel ? "cancelled" : (errors ? "partial" : "done"), meta: { requests } });
      scheduleRender(0);
    }
  }

  async function loadFavorites() {
    if (chatFavorites) return chatFavorites;
    const stored = await DS.storageGet([FAVORITES_KEY]);
    const ids = Array.isArray(stored?.[FAVORITES_KEY]) ? stored[FAVORITES_KEY] : [];
    chatFavorites = new Set(ids.map(normalizeId).filter(goodId));
    return chatFavorites;
  }

  async function flushIndex() {
    if (!indexDirty || !snapshot) return flushChain;
    indexDirty = false;
    pendingPages = 0;
    snapshot.updatedAt = Date.now();
    // Serialize writes and take an immutable snapshot before yielding. A later
    // checkpoint must not be overwritten by an older asynchronous write.
    const data = JSON.parse(JSON.stringify(snapshot));
    flushChain = flushChain.catch(() => {}).then(async () => {
      const ok = await DS.storageSet({ [INDEX_KEY]: data });
      if (ok === false) { indexDirty = true; throw new Error("Could not save the chat index"); }
    });
    return flushChain;
  }

  // The common chat importer checkpoints its cursor every 4 pages. Flush the
  // optional index first so that resuming at the saved cursor cannot skip rows.
  DS.chatIndexCheckpoint = async function chatIndexCheckpoint() {
    if (indexActive && indexDirty) await flushIndex();
  };

  async function notifyUpdate() {
    if (!viewOpen) return;
    scheduleRender(1500);
  }

  // These hooks attach to the existing Load all chats API importer. They NEVER
  // issue duplicate conversation API requests and never mount native chat cards.
  DS.chatIndexImportStart = async function chatIndexImportStart() {
    if (DS.state?.settings?.enabled !== true || (DS.state?.settings?.enableChatIndex !== true && !(DS.state?.settings?.showChatListTools === true && DS.state.settings.chatIndexEnhanceNativeSearch === true))) return;
    await loadIndex();
    indexActive = true;
    pendingPages = 0;
    importRank = 0;
    importRunAt = Math.max(Date.now(), Number(snapshot.updatedAt || 0) + 1);
    snapshot.lastScanOutcome = "running";
    indexDirty = true;
    notifyUpdate();
  };

  DS.chatIndexCaptureRows = async function chatIndexCaptureRows(rows) {
    if (!indexActive) return;
    if (DS.state?.settings?.enabled !== true || (DS.state?.settings?.enableChatIndex !== true && !(DS.state?.settings?.showChatListTools === true && DS.state.settings.chatIndexEnhanceNativeSearch === true))) {
      // Preserve buffered pages, then stop if both optional list features
      // are turned off while the manual API import continues.
      await DS.chatIndexImportFinish?.({ complete: false, full: false });
      return;
    }
    await loadIndex();
    const now = Date.now();
    for (const row of Array.isArray(rows) ? rows : []) {
      const character = row?.character && typeof row.character === "object" ? row.character : {};
      const botId = normalizeId(row?.character_id || character.id || "");
      const conversationId = normalizeId(row?.id || "");
      if (!goodId(botId) || !goodId(conversationId)) continue;
      // An existing conversation remains searchable even when its bot is on
      // the separate blocked list. Only the Opened-bot discovery source is
      // excluded from automatic re-adding blocked bots.
      const prior = snapshot.entries[conversationId] || {};
      const rowRank = importRank++;
      const originalRank = Number(prior.indexRunAt || 0) === importRunAt
        ? Number(prior.indexRank || 0) : rowRank;
      const count = Number(row?.num_messages ?? row?.message_count);
      const image = asImage(character.avatar_url || character.avatar || character.image || "");
      snapshot.entries[conversationId] = {
        botId,
        conversationId,
        name: clean(character.name || row?.character_name || row?.chatbot?.name || row?.title || "").slice(0, 180)
          || clean(DS.state?.openedChatMeta?.[botId]?.name || "").slice(0, 180)
          || prior.name || botId,
        image: image || prior.image || "",
        messageCount: Number.isFinite(count) && count >= 0 ? Math.max(Math.floor(count), Number(prior.messageCount || 0)) : Number(prior.messageCount || 0),
        firstIndexedAt: Number(prior.firstIndexedAt || now),
        lastIndexedAt: now,
        indexRunAt: importRunAt,
        indexRank: originalRank
      };
    }
    indexDirty = true;
    pendingPages++;
    if (pendingPages >= CHECKPOINT_PAGES) await flushIndex();
    notifyUpdate();
    if (nativePanel) scheduleNativeResults(180, false);
  };

  DS.chatIndexImportFinish = async function chatIndexImportFinish({ complete = false, full = false } = {}) {
    if (!indexActive) return;
    indexActive = false;
    if (!snapshot) return;
    snapshot.lastScanOutcome = complete ? "complete" : "incomplete";
    if (complete) {
      if (full) snapshot.lastFullScanAt = Date.now();
      snapshot.lastRefreshAt = Date.now();
    }
    indexDirty = true;
    try { await flushIndex(); }
    catch (error) {
      snapshot.lastScanOutcome = "save-failed";
      console.warn("[SpicyChat QoL] Chat index checkpoint failed", error);
    }
    notifyUpdate();
  };

  async function loadAvailability() {
    const epoch=viewEpoch;
    try {
      // This large Bot Status dataset is read only when the index is opened or
      // the user requests a refresh, never during ordinary DOM updates.
      const stored = await DS.storageGet([DS.BOT_AVAILABILITY_KEY || "botAvailability"]);
      if(viewOpen&&viewEpoch===epoch)availability = stored?.[DS.BOT_AVAILABILITY_KEY || "botAvailability"]?.meta || {};
    } catch { if(viewOpen&&viewEpoch===epoch)availability = {}; }
    return availability;
  }

  function statusFor(entry) {
    const record = availability?.[entry.botId];
    if (record?.status === "unavailable") return "unavailable";
    if (record?.status === "restricted") return "restricted";
    if (record?.status === "available") return "available";
    return "unknown";
  }

  function isRoute() {
    return /^\/(?:[a-z]{2}\/)?chats?\/?$/i.test(String(location.pathname || ""));
  }
  function isEnabled() {
    return DS.state?.settings?.enabled === true
      && (DS.state?.settings?.enableChatIndex === true || personaEnabled())
      && !DS.isQolPausedForTab?.();
  }
  function uiRoot() { return host; }
  const el = (tag, cls, content) => {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (content != null) node.textContent = String(content);
    return node;
  };
  const button = (text, fn, title) => {
    const node = el("button", "ds-qol-ci-button", text);
    node.type = "button";
    if (title) node.title = title;
    node.addEventListener("click", fn);
    return node;
  };

  // A lightweight read-only supplement under the NATIVE search, never a
  // replacement for SpicyChat's React-managed result cards. It searches only
  // existing local Chat Index metadata; no API calls or message indexing.
  function nativeSearchInput() {
    const input = document.querySelector('[data-testid="Input-Container"] input[placeholder="Search conversations, names"]');
    return input instanceof HTMLInputElement ? input : null;
  }
  function nativeSearchAllowed() {
    return isRoute() && DS.state?.settings?.enabled === true
      && !DS.isQolPausedForTab?.()
      && (DS.state.settings.enableChatIndex === true || DS.state.settings.showChatListTools === true)
      && DS.state.settings.chatIndexEnhanceNativeSearch === true;
  }
  function clearNativeResults() {
    nativeListObserver?.disconnect();
    nativeListObserver = null;
    nativeListObserverHost = null;
    nativeSearchSerial++;
    clearTimeout(nativeSearchTimer);
    nativeSearchTimer = null;
    nativePanel?.remove();
    nativePanel = null;
    nativeLastQuery = "";
    nativeSearchLimit = NATIVE_PAGE_SIZE;
  }
  function nativeSearchTerm() {
    return clean(nativeSearchInput()?.value || "").normalize("NFKC").toLocaleLowerCase();
  }
  function nativeChatIds() {
    // Distinguish conversations with the same bot (the second URL segment).
    const result = new Set();
    const toolbar = toolbarHost();
    const region = toolbar?.parentElement;
    if (!region) return result;
    for (const link of region.querySelectorAll('a[href*="/chat/"]')) {
      if (link.closest('[data-ds-qol-owned="1"]')) continue;
      try {
        const url = new URL(link.href, location.origin);
        const match = url.pathname.match(/^\/chat\/([0-9a-f-]{36})\/([0-9a-f-]{36})(?:\/|$)/i);
        if (match) result.add(match[2].toLowerCase());
      } catch {}
    }
    return result;
  }
  function ensureNativePanel() {
    const toolbar = toolbarHost();
    if (!toolbar?.parentElement || !nativeSearchInput()) return null;
    if (nativePanel?.isConnected && nativePanel.previousElementSibling === toolbar) return nativePanel;
    nativePanel?.remove();
    nativePanel = el('section', 'ds-qol-native-index-results');
    nativePanel.id = 'ds-qol-native-index-results';
    nativePanel.dataset.dsQolOwned = '1';
    nativePanel.setAttribute('aria-label', 'Additional locally indexed chat matches');
    toolbar.after(nativePanel);
    return nativePanel;
  }
  function watchNativeResults() {
    const region = toolbarHost()?.parentElement;
    if (!region || typeof MutationObserver === 'undefined') return;
    if (nativeListObserver && nativeListObserverHost === region) return;
    nativeListObserver?.disconnect();
    nativeListObserverHost = region;
    nativeListObserver = new MutationObserver(changes => {
      if (!nativePanel || !nativeSearchAllowed()) return;
      // Ignore our own incremental result updates, to avoid a feedback loop.
      const nativeChanged = changes.some(change => !change.target.closest?.('#ds-qol-native-index-results')
        && !change.target.closest?.('#ds-qol-chat-index'));
      if (nativeChanged) scheduleNativeResults(160, false);
    });
    nativeListObserver.observe(region, { childList: true, subtree: true });
  }
  async function showNativeMatches(serial) {
    if (serial !== nativeSearchSerial || !nativeSearchAllowed()) return;
    const term = nativeSearchTerm();
    if (!term) { clearNativeResults(); return; }
    try { await loadIndex(); }
    catch { if (serial === nativeSearchSerial) clearNativeResults(); return; }
    if (serial !== nativeSearchSerial || !nativeSearchAllowed() || term !== nativeSearchTerm()) return;
    const panel = ensureNativePanel();
    if (!panel) return;
    watchNativeResults();
    const present = nativeChatIds();
    const matches = Object.values(snapshot?.entries || {})
      .filter(entry => goodId(entry?.conversationId) && goodId(entry?.botId)
        && !present.has(entry.conversationId.toLowerCase())
        && `${entry.name || ''} ${DS.state?.openedChatMeta?.[entry.botId]?.name || ''} ${entry.botId} ${entry.conversationId}`.normalize("NFKC").toLocaleLowerCase().includes(term));
    matches.sort((a,b) => Number(b.indexRunAt || 0)-Number(a.indexRunAt || 0)
      || Number(a.indexRank ?? 9999999)-Number(b.indexRank ?? 9999999));
    const heading = el('div', 'ds-qol-native-index-heading');
    heading.append(el('strong', '', 'More matches from QoL Chat Index'));
    heading.append(el('span', '', `${matches.length.toLocaleString()} additional · ${Object.keys(snapshot.entries).length.toLocaleString()} locally indexed`));
    const hint = el('p', 'ds-qol-native-index-hint', 'Saved chat names and IDs only. Native results above stay unchanged; incomplete indexes may miss chats.');
    const results = el('div', 'ds-qol-native-index-list');
    for (const entry of matches.slice(0, nativeSearchLimit)) {
      const link = el('a', 'ds-qol-native-index-row');
      link.href = `${location.origin}/chat/${entry.botId}/${entry.conversationId}`;
      link.append(el('span', 'ds-qol-native-index-name', entry.name || entry.botId));
      link.append(el('span', 'ds-qol-native-index-count', `${Math.max(0, Number(entry.messageCount) || 0).toLocaleString()} messages`));
      results.append(link);
    }
    if (matches.length > nativeSearchLimit) {
      const more = button(`Show next ${Math.min(NATIVE_PAGE_SIZE, matches.length-nativeSearchLimit)} matches`, () => {
        nativeSearchLimit += NATIVE_PAGE_SIZE;
        scheduleNativeResults(0, false);
      });
      more.classList.add('ds-qol-native-index-more');
      results.append(more);
    }
    if (!matches.length) {
      results.append(el('p', 'ds-qol-native-index-hint', Object.keys(snapshot.entries).length
        ? 'No additional indexed matches. Native search may still show matching conversations.'
        : 'Chat Index is empty. Use its Refresh index button to import chats manually.'));
    }
    const footer = button('Open Chat Index', () => setOpen(true, 'standalone'), 'Manage and refresh the local chat index');
    footer.classList.add('ds-qol-native-index-open');
    panel.replaceChildren(heading, hint, results, footer);
  }
  function scheduleNativeResults(delay = 180, resetPage = true) {
    if (!nativeSearchAllowed()) { if (nativePanel || nativeSearchTimer) clearNativeResults(); return; }
    const term = nativeSearchTerm();
    if (!term) { if (nativePanel || nativeSearchTimer) clearNativeResults(); return; }
    if (resetPage && term !== nativeLastQuery) nativeSearchLimit = NATIVE_PAGE_SIZE;
    nativeLastQuery = term;
    clearTimeout(nativeSearchTimer);
    const serial = ++nativeSearchSerial;
    nativeSearchTimer = setTimeout(() => {
      nativeSearchTimer = null;
      void showNativeMatches(serial);
    }, delay);
  }
  document.addEventListener('input', event => {
    if (event.target === nativeSearchInput()) scheduleNativeResults();
  });
  document.addEventListener('click', event => {
    if (event.target?.closest?.('button[aria-label="Search-button"]')) scheduleNativeResults(40);
  });

  function toolbarHost() {
    return document.querySelector('[data-testid="ChatsListToolbar"]')
      || document.querySelector('[data-testid="ChatsSortDropdown"]')?.parentElement
      || null;
  }

  function createHost(toolbar) {
    host = el("div", "ds-qol-ci");
    host.id = "ds-qol-chat-index";
    host.dataset.dsQolOwned = "1";
    const launch = button(DS.state.settings.enableChatIndex?"Chat index":"Persona chat history", () => {if(!viewOpen&&personaEnabled()&&!DS.state.settings.enableChatIndex){personaMode=true;searchMode="conversations";}void setOpen(!viewOpen, "standalone");}, "Open the saved Chat Index");
    launch.classList.add("ds-qol-ci-launch");
    launch.setAttribute("aria-controls", "ds-qol-ci-panel");
    host.append(launch);
    toolbar.append(host);
    return host;
  }

  function ensureHost() {
    if (!document.body) return;
    const toolbar = isRoute() && isEnabled() ? toolbarHost() : null;
    if (!toolbar) {
      if (viewOpen) void setOpen(false);
      host?.remove(); host = null;
      return;
    }
    if (!host?.isConnected || host.parentElement !== toolbar) {
      if (viewOpen) void setOpen(false);
      host?.remove(); host = null;
      createHost(toolbar);
    }
    const deep=location.hash.match(/^#dsq-persona-history=([a-f0-9-]{36}(?:,[a-f0-9-]{36})*)$/i);if(personaEnabled()&&deep&&deep[1].split(',').every(id=>goodId(id))&&personaLinkHandled!==location.href){personaLinkHandled=location.href;personaMode=true;searchMode="conversations";searchText="";filter="all";multiChatOnly=false;personaQuery=deep[1].toLowerCase();void setOpen(true,"standalone");}
  }

  function scheduleHostCheck() {
    if (routeCheckQueued) return;
    routeCheckQueued = true;
    queueMicrotask(() => { routeCheckQueued = false; ensureHost(); });
  }

  async function setOpen(next, mode = viewMode) {
    const previousRoot = uiRoot();
    previousRoot?.querySelector("#ds-qol-ci-panel")?.remove();
    previousRoot?.querySelector(".ds-qol-ci-backdrop")?.remove();
    viewOpen = !!next; viewEpoch++;
    if(next)personaPrevious=DS.state?.settings?.personaHistoryIncludePrevious===true;
    if (!viewOpen) {
      resetPersonaView();personaMode=false;
      textScanCancel = true;
      textSearchSequence++; clearTimeout(textSearchTimer); textSearchRunning = false;
      sampleReadSerial++; sampleCache.clear(); expandedSampleId = "";
      const perf=DS.state.runtimePerformance||(DS.state.runtimePerformance={});
      if(availability)perf.chatIndexAvailabilityReferencesReleased=(perf.chatIndexAvailabilityReferencesReleased||0)+Object.keys(availability).length;
      availability=null; textSearchHits.clear();
      // A manual text scan owns its index until it finishes. Never clear it
      // while an import/write may still be using the same object.
      if(!textScanActive&&!textIndexPromise)textIndex=null;
      host?.querySelector(".ds-qol-ci-launch")?.setAttribute("aria-expanded", "false");
      return;
    }
    viewMode = mode;
    const root = uiRoot();
    const target = root;
    if (!target?.isConnected || !isEnabled() || !isRoute()) { viewOpen = false; return; }
    root.querySelector(".ds-qol-ci-launch")?.setAttribute("aria-expanded", "true");
    const backdrop = el("div", "ds-qol-ci-backdrop");
    backdrop.addEventListener("click", () => setOpen(false));
    target.append(backdrop);
    const panel = el("section", "ds-qol-ci-panel");
    panel.id = "ds-qol-ci-panel";
    panel.setAttribute("role", "dialog");
    panel.setAttribute("aria-label", "Chat index");
    const heading = el("div", "ds-qol-ci-heading");
    heading.append(el("strong", "", "Chat index"), button("Close ×", () => setOpen(false), "Close chat index"));
    panel.append(heading, el("p", "ds-qol-ci-hint", "Saved chats · local favorites don't change SpicyChat favorites."));
    const modes = el("div", "ds-qol-ci-modes");
    const conversationMode = button("Conversations", () => chooseSearchMode("conversations"));
    const messageMode = button("Messages / text", () => chooseSearchMode("messages"));
    conversationMode.dataset.dsCiMode = "conversations";
    messageMode.dataset.dsCiMode = "messages";
    modes.append(conversationMode, messageMode);
    if(personaEnabled()){const personMode=button("Persona history",()=>{personaMode=true;searchMode="conversations";limit=PAGE_SIZE;void readPersonaView(true);});personMode.dataset.dsCiMode="personas";modes.append(personMode);}
    if(!DS.state.settings.enableChatIndex){conversationMode.hidden=true;messageMode.hidden=true;personaMode=personaEnabled();}

    panel.append(modes);
    const actions = el("div", "ds-qol-ci-actions");
    actions.append(
      button("Refresh index", async () => { await runScan(false); }, "Refresh recent chats or make the first complete index"),
      button("Full rescan", async () => { await runScan(true); }, "Reread available history; old index entries are retained"),
      button("Stop", () => DS.stopLoadAllChats?.(), "Stop the current API import")
    );
    actions.id="ds-qol-ci-index-actions";panel.append(actions);
    const status = el("p", "ds-qol-ci-status", "Loading saved index…"); status.id = "ds-qol-ci-status";
    panel.append(status);
    const controls = el("div", "ds-qol-ci-filters");
    const search = el("input"); search.type = "search"; search.placeholder = searchMode === "messages" ? "Search saved message text" : "Search bot or ID";
    search.value = searchText; search.setAttribute("aria-label", "Search imported chats");
    search.addEventListener("input", () => { searchText = search.value.normalize("NFKC").toLocaleLowerCase().trim(); limit = PAGE_SIZE; if(!personaMode)scheduleTextSearch(); scheduleRender(); });
    const select = el("select"); select.setAttribute("aria-label", "Filter chats");
    for (const [value, label] of [["all", "All chats"], ["favorite", "Favorite chats"], ["blocked", "Blocked bot chats"], ["unavailable", "Confirmed unavailable"], ["restricted", "Private / restricted"], ["unknown", "Not checked"], ["available", "Available"]]) {
      const option = el("option", "", label); option.value = value; select.append(option);
    }
    select.value = filter;
    select.addEventListener("change", () => { filter = select.value; limit = PAGE_SIZE; scheduleRender(); });
    const sorting = el("select"); sorting.setAttribute("aria-label", "Sort indexed conversations");
    for (const [value, label] of [["recent", "Recent import order"], ["messages-desc", "Most messages"],
      ["messages-asc", "Fewest messages"], ["alpha-asc", "Name A-Z"], ["alpha-desc", "Name Z-A"]]) {
      const option = el("option", "", label); option.value = value; sorting.append(option);
    }
    sorting.value = indexSort;
    sorting.addEventListener("change", () => { indexSort = sorting.value; limit = PAGE_SIZE; scheduleRender(); });
    const duplicates = el("label", "ds-qol-ci-hint");
    const duplicateToggle = el("input"); duplicateToggle.type = "checkbox"; duplicateToggle.checked = multiChatOnly;
    duplicateToggle.addEventListener("change", () => { multiChatOnly = duplicateToggle.checked; limit = PAGE_SIZE; scheduleRender(); });
    duplicates.append(duplicateToggle, document.createTextNode(" Multiple chats per bot only"));
    controls.append(search, select, sorting, duplicates);
    panel.append(controls);
    if(personaEnabled()){
      const pc=el('div','ds-qol-ci-filters');pc.id='ds-qol-ci-persona-controls';pc.hidden=!personaMode;
      const picker=el('select');picker.id='ds-qol-ci-persona-picker';picker.setAttribute('aria-label','Add Persona to filter');picker.onchange=()=>{if(!picker.value)return;const parts=personaQuery.split(/[,;\n]/).map(v=>v.trim()).filter(Boolean);if(!parts.includes(picker.value))parts.push(picker.value);personaQuery=parts.join(', ');query.value=personaQuery;picker.value='';limit=PAGE_SIZE;scheduleRender(0);};
      const query=el('input');query.type='search';query.value=personaQuery;query.placeholder='Persona UUID, Mini ID or name (comma-separated)';query.setAttribute('aria-label','Filter by Personas');query.oninput=()=>{personaQuery=query.value;limit=PAGE_SIZE;scheduleRender();};
      const prev=el('label','ds-qol-ci-hint');const cb=el('input');cb.type='checkbox';cb.checked=personaPrevious;cb.onchange=()=>{personaPrevious=cb.checked;limit=PAGE_SIZE;scheduleRender(0);};prev.append(cb,document.createTextNode(' Include previously observed Personas'));
      const grouping=el('select');grouping.setAttribute('aria-label','Group Persona chat history');for(const [v,t] of [['none','No grouping'],['persona','Group by Persona'],['bot','Group by chatbot']]){const opt=el('option','',t);opt.value=v;grouping.append(opt);}grouping.value=personaGroup;grouping.onchange=()=>{personaGroup=grouping.value;limit=PAGE_SIZE;scheduleRender(0);};
      pc.append(picker,query,prev,grouping,button('Refresh saved Persona evidence',()=>void readPersonaView(true)),button('Shared scanner settings',()=>DS.openOptionsTarget?.('for-you',{search:'Shared QoL Scanner'})),el('p','ds-qol-ci-hint','Uses existing native observations and shared scanner inventory, not message downloads. Corrections are local to this view. Unknown is not a guessed Persona.'));panel.append(pc);
    }

    const textTools = el("div", "ds-qol-ci-actions");
    const textToggle = el("label", "ds-qol-ci-hint");
    const textCheckbox = el("input"); textCheckbox.type = "checkbox"; textCheckbox.checked = textSearchEnabled;
    textCheckbox.addEventListener("change", async () => {
      textSearchEnabled = textCheckbox.checked;
      nextButton.disabled = !textSearchEnabled;
      refreshButton.disabled = !textSearchEnabled;
      if (!textSearchEnabled) { textScanCancel = true; if (searchMode === "messages") searchMode = "conversations"; }
      await loadTextIndex(); scheduleTextSearch(0); scheduleRender();
    });
    textToggle.append(textCheckbox, document.createTextNode(" Search saved chat message text (local, optional)"));
    const batchSelect = el("select"); batchSelect.setAttribute("aria-label", "Conversations per manual text scan");
    for (const n of [5, 20, 50]) { const option = el("option", "", `${n} chats per scan`); option.value = String(n); batchSelect.append(option); }
    batchSelect.value = String(textScanBatch);
    batchSelect.addEventListener("change", () => { textScanBatch = Number(batchSelect.value) || 5; });
    const nextButton = button("Index next chats", () => void indexNextChats(), "Manually fetch newest 300 messages per chat; requests stop on errors or cancellation");
    const refreshButton = button("Refresh oldest samples", () => void indexNextChats(true), "Re-fetch existing samples starting with the oldest; replaces local text only after a successful fetch");
    nextButton.disabled = !textSearchEnabled;
    refreshButton.disabled = !textSearchEnabled;
    const stopButton = button("Stop text scan", () => { textScanCancel = true; textScanMessage = "Stopping after the current request…"; scheduleRender(); });
    const clearButton = button("Clear saved message text…", async () => {
      if (textScanActive||!await DS.confirmLocalAction?.("Delete all message text stored by QoL Chat Index on this device? Your native chats and chat list are unaffected.",()=>viewOpen&&panel.isConnected&&isEnabled()&&!textScanActive)) return;
      textScanCancel = true; textSearchSequence++; clearTimeout(textSearchTimer);
      try {
        textIndex=null;await loadTextIndex();
        if(!viewOpen||!panel.isConnected||textScanActive)return;
        const ids = Object.keys(textIndex.entries);
        for (let i = 0; i < ids.length; i += 100) {
          const keys = ids.slice(i, i + 100).map(id => `${TEXT_ROW_PREFIX}${id}`);
          if (chrome.storage?.local?.remove) await chrome.storage.local.remove(keys);
          else if (await DS.storageSet(Object.fromEntries(keys.map(key => [key, null])), { immediate: true }) === false) throw Error("Could not erase saved chat samples");
        }
        textIndex = { version: 1, entries: {}, updatedAt: Date.now() };
        sampleCache.clear(); expandedSampleId = "";
        textSearchHits = new Map();
        await saveTextIndex(); textScanMessage = "Local message samples cleared.";
      } catch (error) { textScanMessage = `Clear stopped: ${error?.message || error}. Retry to finish removing samples.`; }
      scheduleRender();
    });
    const help = el("p", "ds-qol-ci-hint", "Message search starts when you choose to index. Index or refresh up to 300 recent messages per conversation (not full history). Each locally saved message excerpt is limited to 450 characters. Open the conversation for its complete messages. No background requests. Avoid indexing private chats on shared devices.");
    textTools.append(textToggle, batchSelect, nextButton, refreshButton, stopButton, clearButton);
    textTools.id="ds-qol-ci-text-tools";help.id="ds-qol-ci-text-help";panel.append(textTools, help);
    const results = el("div", "ds-qol-ci-results"); results.id = "ds-qol-ci-results"; panel.append(results);
    const footer = el("div", "ds-qol-ci-footer");
    footer.append(button("Refresh bot statuses", async () => { await loadAvailability(); scheduleRender(); }, "Reread existing Bot Status results"),
      button("Open Bot Status", () => DS.openOptionsTarget?.("saved", { search: "Bot Status Center" }), "Run a separate, manual unknown-bot check in Settings > Saved > Bot Status"));
    panel.append(footer, el("p", "ds-qol-ci-hint", "Unknown = not checked or inconclusive. Missing conversations are not treated as deleted."));
    target.querySelector("#ds-qol-ci-panel")?.remove();
    target.append(panel);
    await Promise.all([loadIndex(), loadFavorites(), loadAvailability(), ...(personaMode?[]:[loadTextIndex()])]);
    if (viewOpen&&personaMode) {populatePersonaPicker();void readPersonaView(true);}
    if (viewOpen) scheduleRender();
  }

  function chooseSearchMode(mode) {
    if(!DS.state.settings.enableChatIndex)return;personaMode=false;resetPersonaView();
    searchMode = mode === "messages" ? "messages" : "conversations";
    if (searchMode === "messages") textSearchEnabled = true; // Explicit user action, not a default.
    const panel = uiRoot()?.querySelector("#ds-qol-ci-panel");
    const box = panel?.querySelector('.ds-qol-ci-actions input[type="checkbox"]');
    if (box) box.checked = textSearchEnabled;
    for (const action of panel?.querySelectorAll(".ds-qol-ci-actions button") || []) {
      if (action.textContent === "Index next chats" || action.textContent === "Refresh oldest samples") action.disabled = !textSearchEnabled;
    }
    const input = panel?.querySelector('.ds-qol-ci-filters input[type="search"]');
    if (input) { input.placeholder = searchMode === "messages" ? "Search saved message text" : "Search bot or ID"; if (searchMode === "messages") input.focus(); }
    scheduleTextSearch(0); scheduleRender(0);
  }
  // Launch a dedicated local message-search view only after its installed and
  // enabled Chat Index parent and an explicit user action. Never auto-fetch.
  DS.openChatIndexMessages = async function openChatIndexMessages() {
    if (!isRoute() || !isEnabled() || DS.state.settings.enableChatIndex!==true) return false;
    ensureHost();
    if (!host?.isConnected) return false;
    if (!viewOpen) await setOpen(true, "standalone");
    if (!viewOpen) return false;
    chooseSearchMode("messages");
    return true;
  };

  // The launcher lives beside the native /chats toolbar, independent of Mini Panel.
  DS.toggleChatIndexPanel = async function toggleChatIndexPanel() {
    if (!isRoute() || !isEnabled() || !host?.isConnected) return false;
    await setOpen(!viewOpen, "standalone");
    return true;
  };

  async function runScan(full) {
    if (DS.state?.loadAllChats?.running) return;
    const data = await loadIndex();
    const forceFullRescan = !!full || !data.lastFullScanAt;
    await DS.startLoadAllChats?.(true, { forceFullRescan });
    scheduleRender();
  }

  async function toggleChatFavorite(conversationId) {
    const saved = await loadFavorites();
    if (saved.has(conversationId)) saved.delete(conversationId);
    else saved.add(conversationId);
    const ok = await DS.storageSet({ [FAVORITES_KEY]: [...saved] });
    if (ok === false) {
      // Reload the confirmed saved set before showing a success state.
      chatFavorites = null;
      await loadFavorites();
    }
    scheduleRender();
  }

  async function toggleBotFavorite(entry) {
    const source = DS.state.favoriteBots || { ids: [], meta: {} };
    const ids = Array.isArray(source.ids) ? [...source.ids] : [];
    const meta = source.meta && typeof source.meta === "object" ? { ...source.meta } : {};
    const favorite = ids.includes(entry.botId);
    if (favorite) {
      const index = ids.indexOf(entry.botId);
      if (index >= 0) ids.splice(index, 1);
      delete meta[entry.botId];
    } else {
      ids.push(entry.botId);
      meta[entry.botId] = {
        ...(meta[entry.botId] || {}), id: entry.botId,
        name: entry.name, image: entry.image,
        chatUrl: `https://spicychat.ai/chat/${entry.botId}/${entry.conversationId}`,
        profileUrl: `https://spicychat.ai/chatbot/${entry.botId}`,
        savedAt: Date.now()
      };
    }
    await DS.saveFavoriteBots?.({ ids, meta });
    scheduleRender();
  }

  async function fillMessageExcerpts(conversationId, hostNode) {
    const serial = ++sampleReadSerial;
    if (!sampleCache.has(conversationId)) {
      try {
        const saved = await DS.storageGet([`${TEXT_ROW_PREFIX}${conversationId}`],{strict:true});
        if(serial!==sampleReadSerial||!viewOpen||expandedSampleId!==conversationId||!hostNode.isConnected)return;
        const rows = saved?.[`${TEXT_ROW_PREFIX}${conversationId}`]?.messages;
        if(sampleCache.size>=8)sampleCache.delete(sampleCache.keys().next().value);
        sampleCache.set(conversationId, Array.isArray(rows) ? rows.slice(0, TEXT_MESSAGES_PER_CHAT) : []);
      } catch {
        if (hostNode.isConnected) hostNode.textContent = "Could not read locally stored excerpts.";
        return;
      }
    }
    if (serial !== sampleReadSerial || expandedSampleId !== conversationId || !hostNode.isConnected) return;
    const rows = sampleCache.get(conversationId) || [];
    hostNode.replaceChildren();
    if (!rows.length) { hostNode.append(el("p", "ds-qol-ci-hint", "No saved message text for this conversation.")); return; }
    hostNode.append(el("p", "ds-qol-ci-hint", `${rows.length} locally saved excerpts · first 450 characters per message, not full chat history`));
    const needle = searchMode === "messages" ? clean(searchText).toLocaleLowerCase() : "";
    const matching = needle ? rows.filter(row => String(row.text || "").toLocaleLowerCase().includes(needle)) : rows;
    if (!matching.length) { hostNode.append(el("p", "ds-qol-ci-hint", "No message excerpts match this search.")); return; }
    for (const row of matching.slice(0, expandedSampleLimit)) {
      hostNode.append(el("p", "ds-qol-ci-excerpt", String(row.text || "")));
    }
    if (matching.length > expandedSampleLimit) {
      hostNode.append(button(`Show ${Math.min(12, matching.length - expandedSampleLimit)} more excerpts`, () => {
        expandedSampleLimit += 12;
        scheduleRender(0);
      }));
    }
  }

  function render() {
    const rootNode = uiRoot();
    if (!viewOpen || !rootNode?.isConnected || !snapshot || !isEnabled()) return;
    const state = DS.state?.loadAllChats;
    const count = Object.keys(snapshot.entries).length;
    const status = rootNode.querySelector("#ds-qol-ci-status");
    if (status) {
      const scanning = !!state?.running && state.mode === "api";
      const last = snapshot.lastFullScanAt ? new Date(snapshot.lastFullScanAt).toLocaleString() : "not completed";
      status.textContent = `${count.toLocaleString()} indexed chats · full scan: ${last}${scanning ? ` · scanning page ${Number(state.apiPages || 0) + 1}` : ""}${!scanning && snapshot.lastScanOutcome === "incomplete" ? " · last scan incomplete" : ""}${snapshot.lastScanOutcome === "save-failed" ? " · save failed" : ""}${textSearchEnabled ? ` · ${Object.keys(textIndex?.entries || {}).length} chats have saved message samples${textScanActive ? " (indexing)" : ""}${textSearchRunning ? " (searching locally)" : ""}. ${textScanMessage}` : ""}`;
    }
    const root = rootNode.querySelector("#ds-qol-ci-results");
    if (!root) return;
    for (const tab of rootNode.querySelectorAll("[data-ds-ci-mode]")) {
      const selected = tab.dataset.dsCiMode === (personaMode?"personas":searchMode);
      tab.setAttribute("aria-pressed", String(selected));
      tab.classList.toggle("is-active", selected);
    }
    if(!personaMode&&!DS.state.settings.enableChatIndex&&personaEnabled()){personaMode=true;searchMode="conversations";}
    if(personaMode&&!personaEnabled()){personaMode=false;resetPersonaView();if(!DS.state.settings.enableChatIndex){void setOpen(false);return;}}
    for(const id of ['ds-qol-ci-index-actions','ds-qol-ci-text-tools','ds-qol-ci-text-help']){const el=rootNode.querySelector('#'+id);if(el){el.hidden=personaMode;el.style.display=personaMode?"none":"";}}
    const pc=rootNode.querySelector('#ds-qol-ci-persona-controls');if(pc){pc.hidden=!personaMode;pc.style.display=personaMode?"":"none";}
    if(personaMode&&status)status.textContent=personaHint||"Choose Refresh saved Persona evidence to verify this account.";
    const targets=personaMode?personaTargets(personaQuery,personaPeople):{ids:null,error:''};
    const allEntries = personaMode?personaEntries:Object.values(snapshot.entries);
    const perBotCounts = new Map();
    for (const item of allEntries) {
      if (!goodId(item?.botId) || !goodId(item?.conversationId)) continue;
      perBotCounts.set(item.botId, (perBotCounts.get(item.botId) || 0) + 1);
    }
    const entries = allEntries.filter(entry => {
      if (!goodId(entry?.conversationId) || !goodId(entry?.botId)) return false;
      if(personaMode&&!personaMatches(entry,targets.ids,personaPrevious))return false;
      if (multiChatOnly && Number(perBotCounts.get(entry.botId) || 0) <= 1) return false;
      if (filter === "blocked" && !DS.state?.blockedBotIdSet?.has?.(entry.botId)) return false;
      if (filter === "favorite" && !chatFavorites?.has(entry.conversationId)) return false;
      if (!["all", "favorite", "blocked"].includes(filter) && statusFor(entry) !== filter) return false;
      if (searchMode === "messages") {
        // Metadata-only imports never imply actual message text is available.
        if (!textIndex?.entries?.[entry.conversationId]) return false;
        if (searchText && !textMatches(entry, searchText)?.count) return false;
      } else if (searchText) {
        const nameMatch = `${entry.name} ${personaMode?personaLabel(entry.personaId)+' '+(entry.personaId||''):DS.state?.openedChatMeta?.[entry.botId]?.name||''} ${entry.botId} ${entry.conversationId}`.normalize("NFKC").toLocaleLowerCase().includes(searchText);
        if (!nameMatch && !(!personaMode&&textSearchEnabled && textMatches(entry, searchText)?.count)) return false;
      }
      return true;
    });
    // Conversation API returns latest first: retain its rank across pages.
    // Old rows remain visible after incomplete/limited scans, but sort last.
    entries.sort((a, b) => {
      if (indexSort === "messages-desc" || indexSort === "messages-asc") {
        if(personaMode&&(a.messageCount==null||b.messageCount==null)&&a.messageCount!==b.messageCount)return a.messageCount==null?1:-1;
        const diff = (Number(b.messageCount || 0) - Number(a.messageCount || 0)) * (indexSort === "messages-desc" ? 1 : -1);
        if (diff) return diff;
      } else if (indexSort === "alpha-asc" || indexSort === "alpha-desc") {
        const diff = String(a.name || "").localeCompare(String(b.name || "")) * (indexSort === "alpha-asc" ? 1 : -1);
        if (diff) return diff;
      }
      return Number(b.indexRunAt || 0) - Number(a.indexRunAt || 0) ||
        Number(a.indexRank ?? 9999999) - Number(b.indexRank ?? 9999999) ||
        String(a.name || "").localeCompare(String(b.name || ""));
    });
    const groupLabel=entry=>personaGroup==='persona'?personaLabel(entry.personaId):entry.name+' · '+entry.botId;
    if(personaMode&&personaGroup!=='none')entries.sort((a,b)=>groupLabel(a).localeCompare(groupLabel(b)));
    root.replaceChildren();
    if(personaMode&&targets.error)root.append(el('p','ds-qol-ci-hint',targets.error));
    if(personaMode){const stats=historyStats(entries);root.append(el('p','ds-qol-ci-count',stats.conversations+' matching conversations · '+stats.bots+' unique chatbots'+(stats.lastActivity?' · last known activity '+new Date(stats.lastActivity).toLocaleString():'')));}
    let lastGroup=null;
    const multiBotCount = [...perBotCounts.values()].filter(n => n > 1).length;
    const line = el("p", "ds-qol-ci-count", `Showing ${Math.min(limit, entries.length).toLocaleString()} of ${entries.length.toLocaleString()} matches · ${perBotCounts.size.toLocaleString()} unique bots · ${multiBotCount.toLocaleString()} with multiple conversations`);
    root.append(line);
    for (const entry of entries.slice(0, limit)) {
      if(personaMode&&personaGroup!=='none'){const group=groupLabel(entry);if(group!==lastGroup){lastGroup=group;root.append(el('h4','ds-qol-ci-count',group));}}
      const row = el("article", "ds-qol-ci-entry");
      if (entry.image) {
        const img = el("img"); img.src = entry.image; img.alt = ""; img.loading = "lazy"; row.append(img);
      }
      const body = el("div", "ds-qol-ci-body");
      const title = el("a", "ds-qol-ci-title", entry.name || entry.botId);
      title.href = `${location.origin}/chat/${entry.botId}/${entry.conversationId}`;
      title.title = "Open this conversation";
      if(personaMode)title.addEventListener('click',async e=>{e.preventDefault();const a=personaAccount;if(!a||!personaMode||!personaEnabled())return;const current=(await DS.readObservedAccountScope?.())?.scope;if(current===a.scope&&personaAccount===a&&personaMode&&viewOpen&&personaEnabled())location.assign(title.href);else{resetPersonaView();personaHint='Account changed or unavailable. Refresh saved Persona evidence.';scheduleRender(0);}});
      const stateName = statusFor(entry);
      const details = el("span", "ds-qol-ci-meta", `${personaMode?(entry.messageCount==null?"Message count unknown":entry.messageCount.toLocaleString()+" reported messages"):Number(entry.messageCount||0).toLocaleString()+" messages"} · ${stateName === "unavailable" ? "confirmed unavailable" : stateName === "unknown" ? "not checked" : stateName}`);
      const act = el("div", "ds-qol-ci-entry-actions");
      if(!personaMode)act.append(
        button(chatFavorites?.has(entry.conversationId) ? "★ Chat" : "☆ Chat", () => toggleChatFavorite(entry.conversationId), "Save this exact chat locally in QoL"),
        button(DS.state.favoriteBotIdSet?.has(entry.botId) ? "♥ Bot" : "♡ Bot", () => toggleBotFavorite(entry), "Add or remove bot from local QoL Favorites")
      );
      if(personaMode){const detail=el('span','ds-qol-ci-meta',personaLabel(entry.personaId)+(entry.manual?' · manual correction':entry.personaId?' · last confirmed':'')+(entry.nativeConflict?' · conflicting evidence':''));
        if(entry.previousPersonas.some(id=>id!==entry.personaId)){const prior=el('small','ds-qol-ci-hint','Previously observed: '+entry.previousPersonas.filter(id=>id!==entry.personaId).map(personaLabel).join('; '));body.append(prior);}
        body.append(detail);act.append(button('Correct Persona',()=>void correctPersona(entry)));
      }
      if (!personaMode&&textSearchEnabled && searchText) {
        const matches = textMatches(entry, searchText);
        if (matches?.count) {
          const snippet = el("p", "ds-qol-ci-hint", `${matches.count} indexed message match${matches.count === 1 ? "" : "es"}: ${matches.first}`);
          body.append(snippet);
        }
      }
      if (!personaMode&&textSearchEnabled && textIndex?.entries?.[entry.conversationId]?.partial) body.append(el("span", "ds-qol-ci-hint", "Partial: recent messages only"));
      const sample = textIndex?.entries?.[entry.conversationId];
      if (!personaMode&&textSearchEnabled && sample && Number(sample.messageCountAtIndex || 0) > 0
        && Number(entry.messageCount || 0) > Number(sample.messageCountAtIndex)) {
        body.append(el("span", "ds-qol-ci-hint", "Conversation has newer messages than this saved sample — refresh manually"));
      }
      if (!personaMode&&sample && (textSearchEnabled || searchMode === "messages")) {
        const expanded = expandedSampleId === entry.conversationId;
        act.append(button(expanded ? "Hide excerpts" : "View saved excerpts", () => {
          expandedSampleId = expanded ? "" : entry.conversationId;
          expandedSampleLimit = 12;
          scheduleRender(0);
        }, "Read locally saved message excerpts; open the chat for complete history"));
        if (expanded) {
          const snippetHost = el("div", "ds-qol-ci-excerpts", "Loading saved excerpts…");
          body.append(snippetHost);
          void fillMessageExcerpts(entry.conversationId, snippetHost);
        }
      }
      body.append(title, details, act); row.append(body); root.append(row);
    }
    if (entries.length > limit) {
      const more = button("Show more", () => { limit += PAGE_SIZE; scheduleRender(); });
      more.classList.add("ds-qol-ci-more"); root.append(more);
    }
    if (!entries.length) root.append(el("p", "ds-qol-ci-empty", searchMode === "messages"
      ? (Object.keys(textIndex?.entries || {}).length
        ? (textSearchRunning ? "Searching saved messages…" : "No indexed message matches. Try a different phrase or refresh samples manually.")
        : "No message excerpts saved yet. Choose a batch size, then press Index next chats. API conversation imports only save names and counts.")
      : (count ? "No matches for this filter." : "No chats indexed yet. Press Refresh index for an initial full scan.")));
  }

  function scheduleRender(delay = 120) {
    const due = Date.now() + delay;
    if (pendingRenderTimer && renderDueAt <= due) return;
    if (pendingRenderTimer) clearTimeout(pendingRenderTimer);
    renderDueAt = due;
    pendingRenderTimer = setTimeout(() => {
      pendingRenderTimer = null;
      renderDueAt = 0;
      render();
    }, delay);
  }

  // Use the existing SPA route cleanup hook to remove the launcher on navigation.
  const previousRouteReset = DS.resetChatListLoaderForRoute;
  DS.resetChatListLoaderForRoute = function resetChatIndexForRoute(...args) {
    const result = previousRouteReset?.apply(this, args);
    if (indexActive) void DS.chatIndexImportFinish?.({ complete: false, full: false });
    if (viewOpen) void setOpen(false);
    expandedSampleId = ""; sampleCache.clear();
    clearNativeResults();
    personaLinkHandled="";
    scheduleHostCheck();
    return result;
  };

  try {
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area !== "local") return;
      if(personaMode&&viewOpen&&personaAccount&&(changes[PERSONA_HISTORY_KEY]||changes["dsqScannerInventoryV2:"+personaAccount.key]||changes[PERSONA_OVERRIDE_PREFIX+personaAccount.key]||changes[PERSONA_IMPORTED_PREFIX+personaAccount.key])){if(!personaHint.includes("newer saved evidence"))personaHint+=" · newer saved evidence available; refresh to load";scheduleRender(0);}
      if (changes[INDEX_KEY] && !indexActive && changes[INDEX_KEY].newValue && nativePanel) {
        snapshot = normalizeIndex(changes[INDEX_KEY].newValue);
        scheduleNativeResults(80, false);
      }
      for(const key of Object.keys(changes))if(key.startsWith(TEXT_ROW_PREFIX)){const id=key.slice(TEXT_ROW_PREFIX.length);sampleCache.delete(id);if(expandedSampleId===id){sampleReadSerial++;if(viewOpen)scheduleRender();}}
      if(changes[TEXT_KEY]&&!viewOpen&&!textScanActive&&!textIndexPromise)textIndex=null;
      if (!viewOpen) return;
      if (changes[FAVORITES_KEY] && !indexActive) {
        chatFavorites = null;
        void loadFavorites().then(() => scheduleRender());
      }
      if (changes[INDEX_KEY] && !indexActive && changes[INDEX_KEY].newValue) {
        snapshot = normalizeIndex(changes[INDEX_KEY].newValue);
        scheduleRender();
      }
    });
  } catch {}

  // Reuse existing page updates, with no chat-card observers or polling.
  const previousUpdateQuickPanel = DS.updateQuickPanel;
  DS.updateQuickPanel = function updateQuickPanelWithChatIndex(...args) {
    const result = previousUpdateQuickPanel?.apply(this, args);

    scheduleHostCheck();
    if (nativePanel && !nativeSearchAllowed()) clearNativeResults();
    return result;
  };
  const originalApplyChatListTools = DS.applyChatListTools;
  DS.applyChatListTools = function applyChatIndexToolbar(...args) {
    const result = originalApplyChatListTools?.apply(this, args);
    scheduleHostCheck();
    return result;
  };
  async function checkPersonaViewScope(){if(!viewOpen||!personaMode||!personaAccount)return;const a=personaAccount,epoch=viewEpoch;const scope=(await DS.readObservedAccountScope?.())?.scope;if(viewOpen&&personaMode&&viewEpoch===epoch&&personaAccount===a&&scope!==a.scope){resetPersonaView();personaHint='Native account changed or unavailable. Refresh saved Persona evidence.';scheduleRender(0);}}
  window.addEventListener('focus',()=>{if(personaMode&&viewOpen)void checkPersonaViewScope();});
  document.addEventListener('visibilitychange',()=>{if(!document.hidden&&personaMode&&viewOpen)void checkPersonaViewScope();});
  window.addEventListener("popstate", () => { clearNativeResults(); scheduleHostCheck(); });
  window.addEventListener("hashchange", () => { clearNativeResults(); scheduleHostCheck(); });
  document.addEventListener("DOMContentLoaded", scheduleHostCheck, { once: true });
  scheduleHostCheck();
})();
}
