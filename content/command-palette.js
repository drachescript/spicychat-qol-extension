if (!window.__DSQ_TAB_GATE__?.paused) {
(() => {
  "use strict";

  const DS = window.DragonScriptQoL;
  if (!DS || window.__DS_QOL_COMMAND_PALETTE__) return;
  window.__DS_QOL_COMMAND_PALETTE__ = true;

  const OVERLAY_ID = "ds-qol-command-palette";
  const STYLE_ID = "ds-qol-command-palette-style";
  const PINS_KEY = "dsCommandPalettePinsV1";
  const RECENT_KEY = "dsCommandPaletteRecentV1";
  const LINK_KEY = "chatbotLorebookLinks";
  let currentItems = [];
  let selectedIndex = 0;

  const clean = value => String(value || "").replace(/\s+/g, " ").trim();
  const unique = values => [...new Set((values || []).map(value => clean(value)).filter(Boolean))];

  function settings() { return DS.state?.settings || {}; }

  function ensureStyle() {
    if (document.getElementById(STYLE_ID)) return;
    const style = document.createElement("style");
    style.id = STYLE_ID;
    style.textContent = `
      #${OVERLAY_ID}{position:fixed;inset:0;z-index:2147483646;background:rgba(0,0,0,.58);display:flex;justify-content:center;align-items:flex-start;padding:12vh 16px 16px;box-sizing:border-box}
      #${OVERLAY_ID}[hidden]{display:none!important}
      #${OVERLAY_ID} .ds-cp-dialog{width:min(720px,96vw);max-height:72vh;background:#15171b;color:#f3f4f6;border:1px solid rgba(148,163,184,.38);border-radius:14px;box-shadow:0 24px 70px rgba(0,0,0,.5);overflow:hidden;display:flex;flex-direction:column}
      #${OVERLAY_ID} .ds-cp-head{display:flex;gap:8px;padding:12px;border-bottom:1px solid rgba(148,163,184,.2)}
      #${OVERLAY_ID} input{flex:1;min-width:0;background:#0d0f12;color:inherit;border:1px solid rgba(148,163,184,.38);border-radius:9px;padding:10px 12px;font:inherit;font-size:15px;outline:none}
      #${OVERLAY_ID} input:focus{border-color:#60a5fa;box-shadow:0 0 0 2px rgba(96,165,250,.18)}
      #${OVERLAY_ID} .ds-cp-kbd{font-size:11px;color:#9ca3af;align-self:center;white-space:nowrap}
      #${OVERLAY_ID} .ds-cp-list{overflow:auto;padding:6px}
      #${OVERLAY_ID} .ds-cp-empty{padding:18px;color:#9ca3af;text-align:center}
      #${OVERLAY_ID} .ds-cp-row{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:8px;align-items:center;border-radius:9px;padding:8px 9px;cursor:pointer}
      #${OVERLAY_ID} .ds-cp-row:hover,#${OVERLAY_ID} .ds-cp-row.is-selected{background:#252a31}
      #${OVERLAY_ID} .ds-cp-title{font-size:14px;font-weight:650;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
      #${OVERLAY_ID} .ds-cp-meta{font-size:11px;color:#a7b0bd;margin-top:2px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
      #${OVERLAY_ID} .ds-cp-actions{display:flex;align-items:center;gap:5px}
      #${OVERLAY_ID} .ds-cp-pin{border:0;background:transparent;color:#f6c453;font-size:16px;line-height:1;padding:5px;cursor:pointer;border-radius:6px}
      #${OVERLAY_ID} .ds-cp-pin:hover{background:rgba(255,255,255,.08)}
      #${OVERLAY_ID} .ds-cp-type{font-size:10px;color:#94a3b8;border:1px solid rgba(148,163,184,.28);border-radius:999px;padding:2px 6px;text-transform:uppercase;letter-spacing:.04em}
      #${OVERLAY_ID} .ds-cp-foot{padding:8px 12px;border-top:1px solid rgba(148,163,184,.18);font-size:11px;color:#9ca3af;display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap}
    `;
    document.documentElement.appendChild(style);
  }

  function normalizeStore(raw) {
    const value = raw && typeof raw === "object" ? raw : {};
    const ids = unique(value.ids || []);
    const names = unique(value.names || []);
    const meta = value.meta && typeof value.meta === "object" ? value.meta : {};
    return { ids, names, meta };
  }

  function safeReadLocal(key, fallback = []) {
    try {
      const value = JSON.parse(localStorage.getItem(key) || "null");
      return value ?? fallback;
    } catch { return fallback; }
  }

  function safeWriteLocal(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch {}
  }

  function pins() {
    const list = safeReadLocal(PINS_KEY, []);
    return Array.isArray(list) ? unique(list).slice(0, 20) : [];
  }

  function recents() {
    const list = safeReadLocal(RECENT_KEY, []);
    return Array.isArray(list) ? unique(list).slice(0, 12) : [];
  }

  function recordRecent(id) {
    const next = [id, ...recents().filter(value => value !== id)].slice(0, 12);
    safeWriteLocal(RECENT_KEY, next);
  }

  function togglePin(id) {
    const list = pins();
    safeWriteLocal(PINS_KEY, list.includes(id) ? list.filter(value => value !== id) : [...list, id]);
  }

  function openOptions(target = "general", query = "") {
    DS.openOptionsTarget?.(target, { search: query });
  }

  function activeBotId() {
    const path = String(location.pathname || "");
    return path.match(/^\/(?:chat|chatbot)\/([^/?#]+)/i)?.[1] || path.match(/^\/chatbot\/edit\/([^/?#]+)/i)?.[1] || "";
  }

  // Creator reporting exports the native rendered table only. No assumed API,
  // pagination clicks, hidden rows, native writes or background requests.
  function visibleNative(el){return !!(el?.isConnected&&el.getClientRects().length&&!el.closest('[hidden],[aria-hidden="true"],[data-ds-owned="1"],#'+OVERLAY_ID));}
  function nativeAnalyticsRoot() {
    // Scope to the actual analytics component, never a generic table or nav.
    const root = document.querySelector('[data-testid="CreatorAnalyticsPage"], [data-testid="CharacterAnalyticsPage"]');
    return root && visibleNative(root) ? root : null;
  }
  function analyticsTable(table, source) {
    const rows = [...table.querySelectorAll('tr')].filter(r => r.closest('table') === table);
    if (!rows.length || rows.length > 10001) return null;
    const cells = row => [...row.children].filter(c => c.matches('th,td'));
    const header = cells(rows[0]);
    if (!header.length || !header.every(c => c.matches('th')) || header.length > 80) return null;
    const values = rows.slice(1).map(cells);
    if (values.some(row => row.length !== header.length || row.some(c => c.colSpan !== 1 || c.rowSpan !== 1))) return null;
    const columns = header.map(c => clean(c.textContent));
    if (columns.some(x => !x) || new Set(columns).size !== columns.length) return null;
    return { source, columns, rows: values.map(row => row.map(c => clean(c.textContent))), rowCount:values.length };
  }
  function nativeAnalyticsSnapshot() {
    const root = nativeAnalyticsRoot();
    if (!root) return null;
    const range = root.querySelector('[data-testid="DateRangeFilter"]');
    const active = range?.querySelector('[role="tab"][aria-selected="true"]');
    const custom = active?.dataset.testid === 'tab-custom';
    const apply = range?.querySelector('[data-testid="DateRangeFilter-ApplyButton"]');
    if (custom && (!apply || !apply.disabled)) return null; // unsaved date edits
    const requestedRange = { preset: active?.dataset.testid || null, label: clean(active?.textContent) || null,
      from: custom ? range.querySelector('[data-testid="DateRangeFilter-FromInput"]')?.value || null : null,
      to: custom ? range.querySelector('[data-testid="DateRangeFilter-ToInput"]')?.value || null : null };
    const summaryLabels = new Set(['Total Requests','Unique Users','Conversations','Active Characters','Avg Depth','Avg Rating','Rating','Net Likes']);
    const summary = [];
    for (const label of root.querySelectorAll('p')) {
      const name = clean(label.textContent);
      if (!summaryLabels.has(name) || !label.parentElement?.classList.contains('border-l-4')) continue;
      const fields = [...label.parentElement.children].filter(x => x.matches('p')).map(x => clean(x.textContent));
      if (fields.length >= 2 && fields[0] === name) summary.push({metric:name, displayValue:fields[1], detail:fields.slice(2).join(' ') || null, precision:'native-displayed-text'});
    }
    const charts = [...root.querySelectorAll('[aria-label="A tabular representation of the data in the chart."] > table')].slice(0,20)
      .map(t => analyticsTable(t,'native-accessible-chart-table')).filter(Boolean).map(t => {
        const dates = t.columns[0] === 'Date' ? t.rows.map(r => r[0]) : [];
        return {...t, observedCoverage: dates.length ? {firstDateLabel:dates[0],lastDateLabel:dates.at(-1),observations:dates.length,complete:false} : null,
          characterIdentity:'not-exposed'};
      });
    const table = root.querySelector('[data-testid="TopCharactersTable"] table');
    const characters = table ? analyticsTable(table,'native-rendered-character-table') : null;
    // Current native table uses rounded numbers and has no stable row IDs.
    // Do not map names or rank to UUIDs or sum unique users across rows.
    if (characters) Object.assign(characters,{coverage:'current-page-only',characterIdentity:'unresolved',precision:'native-displayed-text'});
    if (!summary.length && !charts.length && !characters) return null;
    const route = DS.normalizedRoutePath?.() || location.pathname;
    return {schema:'dsq-native-creator-analytics-snapshot-v1',capturedAt:new Date().toISOString(),source:'native-mounted-analytics',scope:root.dataset.testid === 'CharacterAnalyticsPage' ? 'character' : 'account',
      characterId:root.dataset.testid === 'CharacterAnalyticsPage' ? (route.match(/^\/creator-analytics\/([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})\/?$/i)?.[1] || null) : null,
      accountIdentity:null,requestedRange,coverage:'observed-mounted-data-only',summary,charts,characters};
  }
  async function exportNativeAnalytics(){
    const snapshot = nativeAnalyticsSnapshot();
    if(!snapshot){DS.setQuickStatus?.('No supported native analytics data is loaded, or date range changes are not applied.');return;}
    if(!window.confirm('Download this private creator analytics snapshot? Includes mounted chart data and visible table records. It does not upload or include personal chat history.'))return;
    const result=await DS.downloadTextFile?.(JSON.stringify(snapshot,null,2),'creator-analytics-snapshot.json','application/json;charset=utf-8',{requestPermission:true});
    DS.setQuickStatus?.(result?.ok?'Creator analytics snapshot downloaded.':'Analytics download not confirmed.');
  }
  function performanceTable(){
    const path=DS.normalizedRoutePath?.()||location.pathname;
    if(!/^\/(?:my-creations\/chatbots|creator-analytics|creator-dashboard)(?:\/|$)/i.test(path))return null;
    const heading=[...document.querySelectorAll('h1,h2,h3,h4,[role="heading"]')].find(e=>visibleNative(e)&&/^performance metrics$/i.test(clean(e.textContent)));
    if(!heading)return null;const scope=heading.closest('dialog,[role="dialog"],section,main,[role="main"]')||heading.parentElement?.parentElement;
    const tables=[...(scope?.querySelectorAll('table,[role="table"],[role="grid"]')||[])].filter(visibleNative);
    if(tables.length!==1)return null;const table=tables[0],rows=[...table.querySelectorAll('tr,[role="row"]')].filter(visibleNative).map(row=>[...row.querySelectorAll(':scope > th,:scope > td,:scope > [role="columnheader"],:scope > [role="cell"],:scope > [role="gridcell"]')].filter(visibleNative));
    const head=rows.find(row=>row.length&&row.every(c=>c.matches('th,[role="columnheader"]')));
    if(!head||head.length<2||head.length>80||rows.length>10001)return null;
    const header=head.map(c=>clean(c.innerText||c.textContent));if(header.some(x=>!x)||new Set(header).size!==header.length)return null;
    const body=rows.filter(row=>row!==head&&row.length);if(!body.length||body.some(row=>row.length!==head.length||row.some(c=>Number(c.getAttribute('colspan')||1)!==1||Number(c.getAttribute('rowspan')||1)!==1)))return null;
    return {header,rows:body.map(row=>row.map(c=>clean(c.innerText||c.textContent))),period:[...(scope?.querySelectorAll('select')||[])].filter(visibleNative).map(s=>clean(s.selectedOptions?.[0]?.textContent)).filter(Boolean)};
  }
  function csvCell(value){const s=String(value??'');return '"'+(/^[\s]*[=+\-@\t\r]/.test(s)?"'"+s:s).replace(/"/g,'""')+'"';}
  async function exportPerformance(format){const t=performanceTable();if(!t){DS.setQuickStatus?.('No single supported Performance Metrics table is loaded. Open Creator Analytics first.');return;}if(!window.confirm(`Export ${t.rows.length} currently rendered Performance Metrics rows? Other pages are not included.`))return;
    const csv=[t.header,...t.rows].map(row=>row.map(csvCell).join(',')).join('\r\n');const value=format==='csv'?'\ufeff'+csv:JSON.stringify({schema:'dsq-creator-performance-rendered-v1',capturedAt:new Date().toISOString(),coverage:'rendered-table-only',period:t.period,columns:t.header,rows:t.rows},null,2);
    const result=await DS.downloadTextFile?.(value,'creator-performance.'+format,format==='csv'?'text/csv;charset=utf-8':'application/json;charset=utf-8',{requestPermission:true});if(!result?.ok)DS.setQuickStatus?.(result?.error||'Export could not be confirmed.');}
  // Alternative comparison is explicit and ephemeral. The user may swipe using
  // native controls, then capture again. Only exact shared predecessor evidence
  // establishes an alternative group. No text is persisted or generated.
  let comparisonScope='',comparisonRows=new Map();
  const clearComparison=()=>{comparisonRows.clear();comparisonScope="";document.getElementById("dsq-response-compare")?.remove();};
  window.addEventListener("pagehide",clearComparison);
  window.addEventListener("popstate",clearComparison);
  async function compareResponses(){
    const scope=DS.getCurrentChatScope?.();if(!scope?.persisted){DS.setQuickStatus?.('Open a saved conversation first.');return;}
    if(comparisonScope!==scope.key){comparisonRows.clear();comparisonScope=scope.key;}
    const reply=await DS.storageGet('messageGenerationMetadata');const cache=reply?.messageGenerationMetadata||{};
    if(DS.getCurrentChatScope?.()?.key!==scope.key)return;
    for(const root of (DS.getLoadedMessageRoots?.()||[]).slice(-50)){
      const id=String(root.id||'').replace(/^message-/,'');const meta=cache[id];if(meta?.role!=='bot'||meta.conversationId!==scope.conversationId||!meta.previousId||!visibleNative(root))continue;
      const text=root.querySelector('[data-testid="ChatBubble-Content"]');if(!text)continue;const value=String(text.innerText||text.textContent||'').trim();if(!value||value.length>40000)continue;
      comparisonRows.set(id,{id,parent:meta.previousId,text:value,model:meta.conflictingModel?'Conflicting model evidence':meta.actualModel?'Actual: '+meta.actualModel:meta.requestedModel?'Requested: '+meta.requestedModel:'Model not reported',elapsedMs:meta.elapsedMs,settings:meta.settings});
    }
    while(comparisonRows.size>50)comparisonRows.delete(comparisonRows.keys().next().value);
    const groups=new Map();for(const r of comparisonRows.values()){const list=groups.get(r.parent)||[];list.push(r);groups.set(r.parent,list);}
    const pairs=[...groups.values()].filter(v=>v.length>=2);
    if(!pairs.length){DS.setQuickStatus?.(`Captured ${comparisonRows.size} loaded responses with branch evidence. Swipe to another existing response and run Compare again; no automatic generation.`);return;}
    document.getElementById('dsq-response-compare')?.remove();const dialog=document.createElement('dialog');dialog.id='dsq-response-compare';dialog.setAttribute('aria-label','Compare existing responses');dialog.style.cssText='width:min(900px,94vw);max-height:90vh;overflow:auto;background:Canvas;color:CanvasText;border:1px solid #888;border-radius:12px;padding:16px;';
    const title=document.createElement('h2');title.textContent='Compare existing responses';const hint=document.createElement('p');hint.textContent='Captured in this tab only. Shared predecessor verified from local metadata; this does not establish which response was accepted. Highlighting shows paragraphs absent from the other response.';
    const group=document.createElement('select'),left=document.createElement('select'),right=document.createElement('select');group.setAttribute('aria-label','Response branch');left.setAttribute('aria-label','Left response');right.setAttribute('aria-label','Right response');pairs.forEach((list,i)=>group.append(new Option('Branch '+(i+1)+' · '+list.length+' responses',String(i))));group.value=String(pairs.length-1);
    const grid=document.createElement('div');grid.style.cssText='display:grid;grid-template-columns:repeat(auto-fit,minmax(min(280px,100%),1fr));gap:12px;';
    function render(){grid.replaceChildren();const list=pairs[Number(group.value)],a=list[Number(left.value)],b=list[Number(right.value)];if(!a||!b)return;for(const [r,other] of [[a,b],[b,a]]){const panel=document.createElement('div');panel.style.cssText='min-width:0;border:1px solid #8886;border-radius:8px;padding:10px;overflow-wrap:anywhere;';const info=document.createElement('p');info.textContent=`${r.model} · ${r.text.length} characters · ${Math.round(r.text.split(/\s+/).length)} words${Number.isFinite(r.elapsedMs)?' · '+(r.elapsedMs/1000).toFixed(1)+'s':''}`;panel.append(info);if(r.settings){const p=document.createElement('small');p.textContent=Object.entries(r.settings).filter(([,v])=>typeof v==='number'&&Number.isFinite(v)).map(([k,v])=>k+': '+v).join(' · ');panel.append(p);}const others=new Set(other.text.split(/\n\s*\n/).map(clean));for(const paragraph of r.text.split(/\n\s*\n/)){const p=document.createElement('p');p.style.whiteSpace='pre-wrap';p.textContent=paragraph;if(!others.has(clean(paragraph)))p.style.borderInlineStart='3px solid #c58b32';panel.append(p);}grid.append(panel);}}
    function choices(){const list=pairs[Number(group.value)];for(const sel of [left,right])sel.replaceChildren(...list.map((r,i)=>new Option('Response '+(i+1),String(i))));right.value='1';render();}
    group.onchange=choices;left.onchange=right.onchange=render;const close=document.createElement('button');close.type='button';close.textContent='Close';close.onclick=()=>dialog.close();dialog.addEventListener('close',()=>dialog.remove(),{once:true});dialog.append(title,hint,group,left,right,grid,close);document.body.append(dialog);choices();if(dialog.showModal)dialog.showModal();else dialog.setAttribute('open','');
  }
  // Explicit discovery bookmarks only. Native filters and paging are never
  // reconstructed by guessing; same URL + a still-mounted card is required.
  const POSITION='dsq-discovery-position-v1';
  function listingPosition(restore=false){const page=DS.getPageState?.();if(page?.routeType!=='listing'){DS.setQuickStatus?.('Open a discovery or listing page first.');return;}
    if(restore){let saved;try{saved=JSON.parse(sessionStorage.getItem(POSITION)||'null');}catch{}if(!saved||saved.href!==location.href){DS.setQuickStatus?.('Return to the exact saved listing URL and filters first.');return;}const links=[...document.querySelectorAll('a[href]')];const anchor=links.find(a=>a.href===saved.anchor&&visibleNative(a));if(!anchor){DS.setQuickStatus?.('Saved card is not loaded yet. Use the native page controls to load it.');return;}anchor.scrollIntoView({block:'center'});DS.setQuickStatus?.('Returned to the saved card.');return;}
    const anchors=[...document.querySelectorAll('a[href]')].filter(a=>{try{const u=new URL(a.href);const r=a.getBoundingClientRect();return u.origin===location.origin&&/^\/(?:[a-z]{2}\/)?chatbot\/[0-9a-f-]{36}\/?$/i.test(u.pathname)&&r.bottom>0&&r.top<innerHeight&&visibleNative(a);}catch{return false;}}).sort((a,b)=>Math.abs(a.getBoundingClientRect().top)-Math.abs(b.getBoundingClientRect().top));if(!anchors.length){DS.setQuickStatus?.('No visible listing card to bookmark.');return;}
    try{sessionStorage.setItem(POSITION,JSON.stringify({href:location.href,anchor:anchors[0].href}));DS.setQuickStatus?.('Listing position saved for this tab.');}catch{DS.setQuickStatus?.('Could not save listing position.');}}

  function actionItems() {
    const items = [
      { id: "settings", title: "Open Settings", meta: "General settings", type: "action", terms: "settings preferences options", run: () => openOptions("general") },
      { id: "control-center", title: "Open Control Center", meta: "Navigation, creator workspace, data health and support", type: "action", terms: "control center command palette health support creator", run: () => openOptions("control") },
      { id: "creator-tools", title: "Open Creator Tools", meta: "Chatbots, Lorebooks, backups and Creation Audit", type: "action", terms: "creator chatbot lorebook audit backup", run: () => openOptions("bot-tools") },
      { id: "backup-manager", title: "Open Backup Manager", meta: "Chatbot and Lorebook revisions", type: "action", terms: "backup history revision restore", run: () => openOptions("bot-tools", "backup manager") },
      { id: "wiki-import", title: "Wiki / Web Lorebook Importer", meta: "Open the importer setting", type: "action", terms: "wiki fandom mediawiki lorebook import web", run: () => openOptions("bot-tools", "wiki web lorebook import") },
      { id: "creation-audit", title: "Creation Audit", meta: "Creator QA checks", type: "action", terms: "audit qa greeting personality scenario examples", run: () => openOptions("bot-tools", "creation audit") },
      { id: "data-backup", title: "Data & Backup", meta: "Export, restore, storage and recovery", type: "action", terms: "data backup restore storage recovery health", run: () => openOptions("data") },
      { id: "support", title: "Support & Diagnostics", meta: "Copy support info and performance report", type: "action", terms: "support diagnostics performance report bug", run: () => openOptions("help", "support") },
      { id: "changelog", title: "Changelog", meta: "Recent QoL changes", type: "action", terms: "changes update release version", run: () => openOptions("changelog") }
    ];

    if(nativeAnalyticsRoot())items.unshift({id:'creator-analytics-snapshot',title:'Save native creator analytics snapshot (JSON)',meta:'Private local export of mounted summary, chart data and current page',type:'action',terms:'creator analytics performance report chart historical snapshot json',run:exportNativeAnalytics});
    else if(performanceTable())for(const format of ['csv','json'])items.unshift({id:'creator-performance-'+format,title:'Download Performance Metrics ('+format.toUpperCase()+')',meta:'Currently rendered native table only',type:'action',terms:'creator analytics performance report csv json',run:()=>exportPerformance(format)});
    if(DS.getPageState?.()?.routeType==='listing')items.unshift({id:'listing-position-save',title:'Save discovery position',meta:'Remember a visible card in this tab',type:'action',terms:'bookmark scroll position',run:()=>listingPosition(false)},{id:'listing-position-restore',title:'Restore discovery position',meta:'Return to the loaded saved card on the same URL',type:'action',terms:'restore scroll search position',run:()=>listingPosition(true)});
    if (DS.isSingleChatPage?.()) {
      items.unshift({id:'compare-responses',title:'Compare loaded alternative responses',meta:'Capture existing response branches in this tab',type:'action',terms:'swipe compare model diff alternatives',run:compareResponses},{id:'clear-response-comparison',title:'Clear captured responses',meta:'Discard temporary comparison text',type:'action',terms:'clear comparison',run:()=>{comparisonRows.clear();comparisonScope='';DS.setQuickStatus?.('Comparison cleared.');}});
      items.unshift({ id: "block-current", title: `Block ${clean(DS.getCurrentBotName?.()) || "current bot"}`, meta: "Use QoL's normal block action", type: "action", terms: "block current bot", run: async () => { await DS.blockCurrentBot?.(); } });
      if (DS.copyCurrentChatText) items.unshift({ id: "copy-chat", title: "Copy current chat", meta: "Copy chat as plain text", type: "action", terms: "copy export chat transcript", run: () => DS.copyCurrentChatText?.() });
      if (DS.exportCurrentChat) items.unshift({ id: "export-chat", title: "Export current chat", meta: "Open chat export", type: "action", terms: "export download chat transcript", run: () => DS.exportCurrentChat?.() });
    }
    return items;
  }

  async function dynamicItems() {
    if (settings().commandPaletteShowSavedItems === false) return [];
    const result = await new Promise(resolve => {
      try {
        chrome.storage.local.get(["favoriteBots", "laterBots", "personas", "savedPersonas", LINK_KEY], value => resolve(value || {}));
      } catch { resolve({}); }
    });
    const out = [];
    const seen = new Set();
    const addBotStore = (key, label) => {
      const store = normalizeStore(result[key]);
      for (const id of store.ids.slice(0, 500)) {
        const meta = store.meta?.[id] || {};
        const name = clean(meta.name || meta.title || id);
        const itemId = `bot:${id}`;
        if (seen.has(itemId)) continue;
        seen.add(itemId);
        out.push({ id: itemId, title: name, meta: `${label} · bot`, type: "bot", terms: `${name} ${label} bot`, run: () => window.open(`https://spicychat.ai/chatbot/${encodeURIComponent(id)}`, "_blank", "noopener") });
      }
    };
    addBotStore("favoriteBots", "Favorite");
    addBotStore("laterBots", "Later");

    // Keep palette startup light even for very large local archives. The relationship
    // store gives us useful Lorebook names/IDs without loading full revisioned bot or
    // Lorebook backup bodies into memory every time Ctrl/Cmd+K is pressed.
    const links = result[LINK_KEY] && typeof result[LINK_KEY] === "object" ? result[LINK_KEY] : {};
    const seenBooks = new Set();
    for (const link of Object.values(links).slice(0, 800)) {
      const id = clean(link?.lorebookId);
      if (!id || seenBooks.has(id)) continue;
      seenBooks.add(id);
      const name = clean(link?.lorebookName || id);
      out.push({ id: `lorebook:${id}`, title: name, meta: "Known attached Lorebook", type: "lorebook", terms: `${name} lorebook attached creator`, run: () => window.open(`https://spicychat.ai/lorebook/edit/${encodeURIComponent(id)}/entries`, "_blank", "noopener") });
    }

    const personas = Array.isArray(result.personas) ? result.personas : (Array.isArray(result.savedPersonas) ? result.savedPersonas : []);
    for (const persona of personas.slice(0, 200)) {
      const name = clean(persona?.name || persona?.title || persona?.id || "Persona");
      const id = clean(persona?.id || name.toLowerCase());
      out.push({ id: `persona:${id}`, title: name, meta: "Saved persona", type: "persona", terms: `${name} persona saved`, run: () => openOptions("personas-memory", name) });
    }
    return out;
  }

  function fuzzyScore(text, query) {
    const hay = String(text || "").toLowerCase();
    const needle = String(query || "").toLowerCase().trim();
    if (!needle) return 1;
    if (hay === needle) return 10000;
    if (hay.startsWith(needle)) return 6000 - hay.length;
    const direct = hay.indexOf(needle);
    if (direct >= 0) return 4500 - direct;
    const terms = needle.split(/\s+/).filter(Boolean);
    if (terms.length > 1 && terms.every(term => hay.includes(term))) return 3200 + terms.reduce((n, term) => n + (hay.startsWith(term) ? 80 : 0), 0);
    let pos = 0;
    let gaps = 0;
    for (const ch of needle.replace(/\s+/g, "")) {
      const found = hay.indexOf(ch, pos);
      if (found < 0) return 0;
      gaps += found - pos;
      pos = found + 1;
    }
    return Math.max(100, 1700 - gaps * 4 - hay.length * .2);
  }

  function ranked(items, query) {
    const pinned = new Set(pins());
    const recentRank = new Map(recents().map((id, index) => [id, index]));
    return items.map(item => {
      const score = fuzzyScore(`${item.title} ${item.meta || ""} ${item.terms || ""}`, query);
      return { item, score: score + (pinned.has(item.id) ? 900 : 0) + (recentRank.has(item.id) ? Math.max(0, 400 - recentRank.get(item.id) * 25) : 0) };
    }).filter(row => row.score > 0).sort((a, b) => b.score - a.score || a.item.title.localeCompare(b.item.title)).slice(0, 60).map(row => row.item);
  }

  function render(items, query) {
    const overlay = document.getElementById(OVERLAY_ID);
    const list = overlay?.querySelector(".ds-cp-list");
    if (!list) return;
    currentItems = ranked(items, query);
    selectedIndex = Math.min(selectedIndex, Math.max(0, currentItems.length - 1));
    const pinned = new Set(pins());
    if (!currentItems.length) {
      list.replaceChildren(Object.assign(document.createElement("div"), { className: "ds-cp-empty", textContent: "No matching QoL action or saved item." }));
      return;
    }
    list.replaceChildren(...currentItems.map((item, index) => {
      const row = document.createElement("div");
      row.className = `ds-cp-row${index === selectedIndex ? " is-selected" : ""}`;
      row.dataset.index = String(index);
      const main = document.createElement("div");
      const title = document.createElement("div"); title.className = "ds-cp-title"; title.textContent = item.title;
      const meta = document.createElement("div"); meta.className = "ds-cp-meta"; meta.textContent = item.meta || "";
      main.append(title, meta);
      const actions = document.createElement("div"); actions.className = "ds-cp-actions";
      const type = document.createElement("span"); type.className = "ds-cp-type"; type.textContent = item.type || "action";
      const pin = document.createElement("button"); pin.type = "button"; pin.className = "ds-cp-pin"; pin.textContent = pinned.has(item.id) ? "★" : "☆"; pin.title = pinned.has(item.id) ? "Unpin" : "Pin";
      pin.addEventListener("click", event => { event.preventDefault(); event.stopPropagation(); togglePin(item.id); render(items, overlay.querySelector("input")?.value || ""); });
      actions.append(type, pin);
      row.append(main, actions);
      row.addEventListener("mouseenter", () => { selectedIndex = index; render(items, overlay.querySelector("input")?.value || ""); });
      row.addEventListener("click", () => execute(item));
      return row;
    }));
  }

  function close() { document.getElementById(OVERLAY_ID)?.remove(); }

  async function execute(item) {
    if (!item) return;
    recordRecent(item.id);
    close();
    try { await item.run?.(); } catch (error) { DS.setQuickStatus?.(`Command failed: ${error?.message || error}`); }
  }

  async function open(initialQuery = "", { manual = false } = {}) {
    if (!manual && settings().enableCommandPalette === false) return;
    if(comparisonScope&&DS.getCurrentChatScope?.()?.key!==comparisonScope)clearComparison();
    close(); ensureStyle();
    const overlay = document.createElement("div"); overlay.id = OVERLAY_ID;
    const dialog = document.createElement("div"); dialog.className = "ds-cp-dialog"; dialog.setAttribute("role", "dialog"); dialog.setAttribute("aria-modal", "true"); dialog.setAttribute("aria-label", "SpicyChat QoL command palette");
    const head = document.createElement("div"); head.className = "ds-cp-head";
    const input = document.createElement("input"); input.type = "search"; input.placeholder = "Search QoL actions, bots, Lorebooks, personas…"; input.autocomplete = "off"; input.value = initialQuery;
    const key = document.createElement("span"); key.className = "ds-cp-kbd"; key.textContent = "↑↓ Enter · Esc";
    head.append(input, key);
    const list = document.createElement("div"); list.className = "ds-cp-list";
    const foot = document.createElement("div"); foot.className = "ds-cp-foot";
    const pinHint = document.createElement("span"); pinHint.textContent = "★ pin things you use a lot";
    const searchHint = document.createElement("span"); searchHint.textContent = "Search is fuzzy and includes saved local items";
    foot.append(pinHint, searchHint);
    dialog.append(head, list, foot); overlay.appendChild(dialog); document.body.appendChild(overlay);
    overlay.addEventListener("pointerdown", event => { if (event.target === overlay) close(); });
    const all = [...actionItems(), ...(await dynamicItems())];
    render(all, input.value);
    input.addEventListener("input", () => { selectedIndex = 0; render(all, input.value); });
    input.addEventListener("keydown", event => {
      if (event.key === "ArrowDown") { event.preventDefault(); selectedIndex = Math.min(currentItems.length - 1, selectedIndex + 1); render(all, input.value); }
      else if (event.key === "ArrowUp") { event.preventDefault(); selectedIndex = Math.max(0, selectedIndex - 1); render(all, input.value); }
      else if (event.key === "Enter") { event.preventDefault(); execute(currentItems[selectedIndex]); }
      else if (event.key === "Escape") { event.preventDefault(); close(); }
    });
    input.focus(); input.select();
  }

  function matchesShortcut(event) {
    if (event.defaultPrevented || event.repeat) return false;
    const target = event.target;
    if (target?.closest?.(`#${OVERLAY_ID}`)) return false;
    const shortcut = settings().commandPaletteShortcut || "ctrl-k";
    if (shortcut === "off") return false;
    const key = String(event.key || "").toLowerCase();
    if (key !== "k") return false;
    if (shortcut === "ctrl-k") return (event.ctrlKey || event.metaKey) && !event.shiftKey && !event.altKey;
    if (shortcut === "ctrl-shift-k") return (event.ctrlKey || event.metaKey) && event.shiftKey && !event.altKey;
    if (shortcut === "alt-k") return event.altKey && !event.ctrlKey && !event.metaKey;
    return false;
  }

  document.addEventListener("keydown", event => {
    const s=settings();if(!s.enabled||s.enableCommandPalette===false||window.__DSQ_TAB_GATE__?.paused)return;
    if(s.commandPalettePinnedShortcuts===true&&DS.isSingleChatPage?.()&&event.isTrusted&&!event.repeat&&!event.defaultPrevented&&event.altKey&&event.shiftKey&&!event.ctrlKey&&!event.metaKey&&!event.target?.closest?.('input,textarea,select,[contenteditable="true"],dialog,[role="dialog"]')){
      const number=/^Digit([1-9])$/.exec(event.code||'');if(number){const id=pins()[Number(number[1])-1],allowed=new Set(['copy-chat','export-chat','compare-responses','clear-response-comparison']);const item=allowed.has(id)&&actionItems().find(x=>x.id===id);if(item){event.preventDefault();event.stopPropagation();void execute(item);return;}}
    }
    if (!matchesShortcut(event)) return;
    event.preventDefault(); event.stopPropagation(); open();
  }, true);

  DS.openCommandPalette = query => open(String(query || ""), { manual: true });

  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message?.type === "DS_OPEN_COMMAND_PALETTE") {
      open(String(message.query || ""), { manual: true }).then(() => sendResponse({ ok: true })).catch(error => sendResponse({ ok: false, error: error?.message || String(error) }));
      return true;
    }
    if (message?.type === "DS_CLEAR_COMMAND_PALETTE_HISTORY") {
      try { localStorage.removeItem(PINS_KEY); localStorage.removeItem(RECENT_KEY); } catch {}
      sendResponse({ ok: true });
      return false;
    }
    return false;
  });
})();

}
