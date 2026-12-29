if (!window.__DSQ_TAB_GATE__?.paused) {
(() => {
  "use strict";

  const DS = window.DragonScriptQoL;

  // Group editor: account-verified snapshot browser; the actual Add action stays native.
  const groupPickerId='ds-qol-group-collections';
  const groupUuid=id=>typeof id==='string'&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id);
  const groupNode=(tag,text)=>{const node=document.createElement(tag);if(text!==undefined)node.textContent=text;return node;};
  async function groupCollectionSnapshot(){
    const native=await DS.readPersonaHistoryAccount?.({cachedOnly:false});
    if(typeof native!=='string'||!native)throw Error('Verify the current SpicyChat account first.');
    const hash=async(value)=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value))),b=>b.toString(16).padStart(2,'0')).join('');
    const scope=await hash('dsq-your-stats-native-account-v1:'+(groupUuid(native)?native.toLowerCase():native));
    const favoriteScope=await hash('dsq-favorites-native-v1:'+native);
    const ckey='dsqScannerCollectionsV2:'+scope,mkey='dsqScannerMetadataV2:'+scope,ikey='dsqScannerImportedV1:'+scope;
    const data=await DS.storageGet([ckey,mkey,ikey,'dsFavoritesCoverageV1'],{strict:true});
    if(await DS.readPersonaHistoryAccount?.({cachedOnly:true})!==native)throw Error('Account changed; no collections shown.');
    const coverage=data.dsFavoritesCoverageV1?.accountKey===favoriteScope?data.dsFavoritesCoverageV1:null;
    const scanner=data[ckey],imported=data[ikey]?.account===scope?data[ikey]:null,sources=[{at:coverage?.nativeObservedAt||coverage?.checkedAt||0,complete:coverage?.membershipScope==='native-collection-read',rows:(coverage?.nativeCollections||[]).filter(c=>c.membershipStatus==='verified'||c.membershipStatus==null&&coverage.membershipScope==='native-collection-read')},{at:scanner?.checkedAt||0,complete:scanner?.complete===true,rows:(scanner?.rows||[]).filter(c=>c.verified===true)},{at:imported?.collections?.checkedAt||0,complete:imported?.collections?.complete===true,rows:(imported?.collections?.rows||[]).filter(c=>c.verified===true)}];
    const byId=new Map();
    for(const source of sources.sort((a,b)=>a.at-b.at)){if(source.complete)byId.clear();for(const c of source.rows){
      if(!groupUuid(c.id)||typeof c.name!=='string'||!Array.isArray(c.ids)||c.ids.length>2000||c.ids.length!==c.itemCount||c.ids.some(id=>!groupUuid(id))||new Set(c.ids).size!==c.ids.length)continue;
      byId.set(c.id,{id:c.id,name:c.name,ids:c.ids,at:source.at});
    }}
    const meta={...(coverage?.meta||{}),...(imported?.metadata?.rows||{}),...(data[mkey]?.rows||{})};
    return {native,rows:[...byId.values()].sort((a,b)=>a.name.localeCompare(b.name)),meta};
  }
  function mountGroupCollectionMenu(root){
    const menuItem=[...document.querySelectorAll('[role="menuitem"]')].find(n=>n.textContent.trim()==='Discover'&&n.parentElement?.textContent.includes('Favorites')&&n.parentElement?.textContent.includes('My Chatbots'));
    if(!menuItem||menuItem.parentElement.querySelector('[data-dsq-group-menu]'))return;
    const b=groupNode('button','Favorite collections…');b.type='button';b.dataset.dsqGroupMenu='1';b.dataset.dsOwned='1';b.setAttribute('role','menuitem');b.style.cssText='display:block;text-align:left;width:100%;padding:10px 14px;border:0;background:transparent;color:inherit';
    b.addEventListener('click',e=>{e.preventDefault();e.stopPropagation();if(!root.isConnected)return;const trigger=[...document.querySelectorAll('[data-testid="Dropdown-TriggerButton"][aria-expanded="true"]')].find(n=>['Discover','My Chatbots','Favorites'].includes(n.getAttribute('aria-label')||n.textContent.trim()));trigger?.click();root.open=true;root.scrollIntoView({block:'nearest'});});
    menuItem.after(b);
  }
  DS.applyGroupCollectionPicker=function(){
    const settings=DS.state?.settings,route=location.pathname;
    let root=document.getElementById(groupPickerId);
    if(!settings?.enabled||!settings.favoriteGroupCollectionPicker||!DS.getPageState?.().isGroupEditor){root?.remove();document.querySelectorAll('[data-dsq-group-menu]').forEach(n=>n.remove());return;}
    const header=[...document.querySelectorAll('h1,h2,h3,label,[role=heading]')].find(n=>/^Group Members(?:\s*\(\d+\/\d+\))?/i.test(n.textContent.trim()));
    if(!header){root?.remove();return;}
    let panel=header.parentElement,search=null;
    for(let i=0;panel&&i<7;i++,panel=panel.parentElement){
      const candidates=[...panel.querySelectorAll('input[type="search"],input[placeholder]')].filter(n=>/search/i.test(n.placeholder||'')&&!n.closest('#'+groupPickerId));
      if(candidates.length===1){search=candidates[0];break;}
    }
    if(!search){root?.remove();return;}
    if(root?.dataset.route===route&&root.isConnected&&root.dataset.mounted==='1'&&root.parentElement?.contains(search)){mountGroupCollectionMenu(root);return;}
    root?.remove();root=groupNode('details');root.id=groupPickerId;root.dataset.route=route;root.dataset.mounted='1';root.dataset.dsOwned='1';
    root.style.cssText='padding:8px;margin:8px 0;border:1px solid #7776;border-radius:8px;max-width:100%;overflow-wrap:anywhere';
    root.append(groupNode('summary','Browse Favorite collections (QoL)'));
    const status=groupNode('p','Open to load saved, verified collections.');status.setAttribute('role','status');root.append(status);
    const controls=groupNode('div');root.append(controls);
    const select=groupNode('select');select.setAttribute('aria-label','Favorite collection');select.style.maxWidth='100%';
    const filter=groupNode('input');filter.type='search';filter.placeholder='Find a member in this collection';filter.setAttribute('aria-label','Search collection members');filter.style.maxWidth='100%';
    const list=groupNode('div');list.style.cssText='display:grid;gap:5px;max-height:330px;overflow:auto';const more=groupNode('button','Show more');more.type='button';
    let snapshot=null,limit=30,busy=false,selectedId=null;
    const addExact=groupNode('button','Add verified native result');addExact.type='button';addExact.hidden=true;
    function exactNativeAdd(id){
      if(!groupUuid(id)||!panel?.isConnected)return null;
      const matches=new Set();for(const anchor of panel.querySelectorAll('a[href]')){
        if(anchor.closest('#'+groupPickerId))continue;let url;try{url=new URL(anchor.href,location.href);}catch{continue;}
        if(url.origin!==location.origin||url.pathname.toLowerCase().replace(/\/$/,'')!=='/chatbot/'+id.toLowerCase())continue;
        let node=anchor.parentElement;for(let n=0;node&&node!==panel&&n<5;n++,node=node.parentElement){
          const buttons=[...node.querySelectorAll('button')].filter(b=>b.textContent.trim()==='Add'&&!b.disabled&&b.getAttribute('aria-disabled')!=='true'&&!b.closest('#'+groupPickerId));
          const cards=[...node.querySelectorAll('a[href]')].filter(a=>a.pathname.includes('/chatbot/'));
          if(buttons.length===1&&cards.every(a=>a.pathname.toLowerCase()===url.pathname.toLowerCase())){matches.add(buttons[0]);break;}if(buttons.length>1)break;
        }
      }return matches.size===1?[...matches][0]:null;
    }
    addExact.addEventListener('click',async e=>{if(!e.isTrusted||!current()||!selectedId)return;const id=selectedId;if(await DS.readPersonaHistoryAccount?.({cachedOnly:true})!==snapshot?.native||!current()||id!==selectedId)return;const native=exactNativeAdd(id);if(!native){status.textContent='No unique native result with a verified chatbot ID. Use the native Add button after checking the result.';return;}native.click();addExact.hidden=true;selectedId=null;status.textContent='Native Add requested. Check the member list and use Save Members.';});

    const current=()=>root.isConnected&&location.pathname===route&&DS.state?.settings?.favoriteGroupCollectionPicker===true;
    const render=()=>{
      if(!snapshot||!current())return;
      const c=snapshot.rows.find(r=>r.id===select.value),q=filter.value.trim().toLowerCase();
      list.replaceChildren();if(!c){more.hidden=true;return;}
      const matches=c.ids.filter(id=>!q||[id,snapshot.meta[id]?.name,snapshot.meta[id]?.title,snapshot.meta[id]?.creator].some(v=>String(v||'').toLowerCase().includes(q)));
      status.textContent=`${matches.length.toLocaleString()} matching saved members · snapshot ${c.at?new Date(c.at).toLocaleDateString():'date unknown'}. Search in native picker, then use its Add button.`;
      for(const id of matches.slice(0,limit)){
        const m=snapshot.meta[id]||{},row=groupNode('div');row.style.cssText='display:flex;align-items:center;justify-content:space-between;gap:8px';
        const label=groupNode('span',m.name||id);label.title=id;row.append(label);
        const button=groupNode('button',m.name?'Find':'Copy ID');button.type='button';
        button.addEventListener('click',async e=>{
          if(!e.isTrusted||!current())return;
          if(await DS.readPersonaHistoryAccount?.({cachedOnly:true})!==snapshot.native){status.textContent='Account verification expired. Reopen to refresh.';return;}
          if(!current())return;
          if(!m.name){try{await navigator.clipboard.writeText(id);status.textContent='Native ID copied.';}catch{status.textContent=id;}return;}
          if(!search.isConnected)return;
          selectedId=id;addExact.hidden=false;
          const setter=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value')?.set;
          setter?.call(search,m.name);search.dispatchEvent(new Event('input',{bubbles:true}));search.dispatchEvent(new Event('change',{bubbles:true}));search.focus();
          status.textContent='Native search filled. Use Add verified native result if the native card exposes its exact ID, or confirm the result and use its own Add button.';
        });row.append(button);list.append(row);
      }
      more.hidden=matches.length<=limit;
    };
    select.addEventListener('change',()=>{limit=30;render();});filter.addEventListener('input',()=>{limit=30;render();});more.addEventListener('click',()=>{limit+=30;render();});
    root.addEventListener('toggle',async()=>{
      if(!root.open){snapshot=null;selectedId=null;addExact.hidden=true;controls.replaceChildren();return;}
      if(busy)return;busy=true;status.textContent='Checking account and saved collections…';
      try{const result=await groupCollectionSnapshot();if(!current()||!root.open)return;snapshot=result;
        select.replaceChildren();for(const c of result.rows){const o=groupNode('option',`${c.name} (${c.ids.length})`);o.value=c.id;select.append(o);}
        if(!result.rows.length){status.textContent='No verified collection snapshot. Run the shared Collections scan or Favorites collection scan, then reopen.';return;}
        controls.replaceChildren(select,filter,list,more,addExact);limit=30;render();
      }catch(e){if(current())status.textContent=String(e.message||e).slice(0,180);}finally{busy=false;}
    });
    search.parentElement.after(root);mountGroupCollectionMenu(root);
    // React mounts the native dropdown only after its trigger click. Check
    // once after that interaction rather than observing the whole editor.
    const onSourceClick=e=>{if(!root.isConnected){document.removeEventListener('click',onSourceClick,true);return;}const b=e.target?.closest?.('[data-testid="Dropdown-TriggerButton"]');if(!b||!panel.contains(b)||!['Discover','My Chatbots','Favorites'].includes(b.getAttribute('aria-label')||b.textContent.trim()))return;requestAnimationFrame(()=>{if(root.isConnected)mountGroupCollectionMenu(root);});};
    document.addEventListener('click',onSourceClick,true);
  };
  window.addEventListener('ds-qol-private-session-changed-v1',()=>document.getElementById(groupPickerId)?.remove());

  function cleanText(value) {
    return String(value || "")
      .replace(/\s+/g, " ")
      .trim();
  }

  function displayText(value) {
    const raw = cleanText(value);
    return typeof DS.normalizeTextForDisplay === "function" ? DS.normalizeTextForDisplay(raw) : raw;
  }

  function getStore() {
    const source = DS.state.favoriteBots || { ids: [], meta: {} };
    const store = {
      ids: DS.uniqueClean(Array.isArray(source.ids) ? source.ids : []),
      meta: source.meta && typeof source.meta === "object" ? source.meta : {}
    };

    DS.state.favoriteBots = store;
    return store;
  }

  function cardCreator(card) {
    const anchor = card?.querySelector?.("a[href*='/creator/']");
    const text = cleanText(anchor?.textContent || "");
    if (text) return text.startsWith("@") ? text : `@${text}`;

    const href = anchor?.getAttribute?.("href") || "";
    const match = href.match(/\/creator\/([^/?#]+)/i);
    return match?.[1] ? `@${decodeURIComponent(match[1])}` : "";
  }

  function cardDescription(card) {
    const direct = cleanText(DS.getCardDescriptionText?.(card));
    if (direct) return direct;

    const title = cleanText(DS.getCardTitle?.(card));
    return (DS.qsa?.("p, span", card) || [])
      .map(el => cleanText(el.textContent))
      .filter(Boolean)
      .filter(text => text !== title)
      .filter(text => !text.startsWith("@"))
      .sort((a, b) => b.length - a.length)
      .find(text => text.length > 35) || "";
  }

  function makeMeta(card, anchor, id) {
    const base = DS.makeBotMeta?.({ id, card, anchor }) || {};

    return {
      ...base,
      id,
      name: base.name || DS.getCardTitle?.(card) || id,
      image: base.image || DS.getCardImageUrl?.(card) || "",
      creator: base.creator || cardCreator(card),
      description: cardDescription(card),
      tags: [...new Set([...(Array.isArray(base.tags) ? base.tags : []),
        ...[...(card?.querySelectorAll?.('[data-testid="CharacterCardTagRow"] button[aria-label]') || [])]
          .map(node => node.getAttribute('aria-label'))]
        .map(value => String(value || '').trim())
        .filter(value => value && value.length <= 70 && value.toLowerCase() !== 'image-gen'))],
      chatUrl: base.chatUrl || anchor?.href || `${location.origin}/chat/${id}`,
      profileUrl: base.profileUrl || `${location.origin}/chatbot/${id}`,
      savedAt: base.savedAt || Date.now(),
      lastSeenAt: Date.now(),
      cardMetaCaptured: true
    };
  }


  function escapeHtml(value) {
    return String(value || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#039;");
  }

  function historyEntries() {
    const store = getStore();
    return (store.ids || [])
      .map((id, index) => {
        const meta = store.meta?.[id] || {};
        return {
          id,
          name: meta.name || id,
          image: meta.image || "",
          creator: meta.creator || "",
          description: meta.description || "",
          chatUrl: meta.chatUrl || `${location.origin}/chat/${id}`,
          profileUrl: meta.profileUrl || `${location.origin}/chatbot/${id}`,
          savedAt: Number(meta.savedAt || 0) || 0,
          inLater: !!DS.state.laterBotIdSet?.has(id),
          index
        };
      })
      .sort((a, b) => b.savedAt - a.savedAt || b.index - a.index);
  }

  function historyCardElement(entry) {
    const card = document.createElement("div");
    card.className = "ds-favorite-history-card";

    if (entry.image) {
      const image = document.createElement("img");
      image.src = entry.image;
      image.alt = "";
      card.appendChild(image);
    } else {
      const placeholder = document.createElement("div");
      placeholder.className = "ds-favorite-history-placeholder";
      placeholder.textContent = "?";
      card.appendChild(placeholder);
    }

    const main = document.createElement("div");
    main.className = "ds-favorite-history-main";
    const title = document.createElement("strong");
    title.textContent = displayText(entry.name);
    main.appendChild(title);

    if (entry.creator) {
      const creator = document.createElement("span");
      creator.textContent = displayText(entry.creator);
      main.appendChild(creator);
    }
    if (entry.inLater) {
      const status = document.createElement("span");
      status.className = "ds-favorite-history-status";
      status.textContent = "Saved for Later";
      main.appendChild(status);
    }
    if (entry.description) {
      const description = document.createElement("p");
      description.textContent = displayText(entry.description);
      main.appendChild(description);
    }

    const actions = document.createElement("div");
    actions.className = "ds-favorite-history-actions";
    for (const [href, label] of [[entry.chatUrl, "Open chat"], [entry.profileUrl, "Open profile"]]) {
      const link = document.createElement("a");
      link.href = href;
      link.target = "_self";
      link.rel = "noopener noreferrer";
      link.textContent = label;
      actions.appendChild(link);
    }
    main.appendChild(actions);
    card.appendChild(main);
    return card;
  }

  function showHistoryModal() {
    document.getElementById("ds-favorite-history-modal")?.remove();

    const modal = document.createElement("div");
    modal.id = "ds-favorite-history-modal";
    DS.setSafeMarkup(modal, `
      <div class="ds-favorite-history-backdrop"></div>
      <div class="ds-favorite-history-dialog" role="dialog" aria-modal="true" aria-label="Favorite history">
        <div class="ds-favorite-history-head">
          <div>
            <h2>Favorite history</h2>
            <p>Bots QoL has previously seen on your SpicyChat Favorites page stay here even if you unfavorite them later.</p>
          </div>
          <button type="button" class="ds-favorite-history-close" aria-label="Close">×</button>
        </div>
        <div class="ds-favorite-history-controls">
          <input class="ds-favorite-history-search" type="search" placeholder="Search favorite history">
          <select class="ds-favorite-history-sort" aria-label="Sort favorite history">
            <option value="newest">Recently saved in QoL history (may be first seen)</option><option value="oldest">Oldest in QoL history (may be first seen)</option><option value="name">Name A-Z</option><option value="creator">Creator A-Z</option>
          </select>
          <select class="ds-favorite-history-later" aria-label="Filter favorite history by Later">
            <option value="all">All history</option><option value="later">Also in Later</option><option value="not-later">Not in Later</option>
          </select>
        </div>
        <div class="ds-favorite-history-summary"></div>
        <div class="ds-favorite-history-list"></div>
      </div>
    `);

    document.documentElement.appendChild(modal);

    const search = modal.querySelector(".ds-favorite-history-search");
    const sort = modal.querySelector(".ds-favorite-history-sort");
    const later = modal.querySelector(".ds-favorite-history-later");
    const list = modal.querySelector(".ds-favorite-history-list");
    const summary = modal.querySelector(".ds-favorite-history-summary");
    const all = historyEntries();

    const render = () => {
      const query = cleanText(search?.value || "").toLowerCase();
      let entries = query
        ? all.filter(entry => [entry.name, entry.creator, entry.description, entry.id].join(" ").toLowerCase().includes(query))
        : [...all];

      if (later?.value === "later") entries = entries.filter(entry => entry.inLater);
      if (later?.value === "not-later") entries = entries.filter(entry => !entry.inLater);

      const mode = sort?.value || "newest";
      if (mode === "oldest") entries.sort((a, b) => a.savedAt - b.savedAt || a.index - b.index);
      else if (mode === "name") entries.sort((a, b) => a.name.localeCompare(b.name));
      else if (mode === "creator") entries.sort((a, b) => a.creator.localeCompare(b.creator) || a.name.localeCompare(b.name));
      else entries.sort((a, b) => b.savedAt - a.savedAt || b.index - a.index);

      summary.textContent = `${entries.length} of ${all.length} remembered favorite${all.length === 1 ? "" : "s"}`;

      if (!entries.length) {
        const empty = document.createElement("div");
        empty.className = "ds-favorite-history-empty";
        empty.textContent = all.length ? "No matches." : "No favorite history saved yet.";
        list.replaceChildren(empty);
        return;
      }

      list.replaceChildren(...entries.map(historyCardElement));
    };

    search?.addEventListener("input", render);
    sort?.addEventListener("change", render);
    later?.addEventListener("change", render);
    modal.querySelector(".ds-favorite-history-backdrop")?.addEventListener("click", () => modal.remove());
    modal.querySelector(".ds-favorite-history-close")?.addEventListener("click", () => modal.remove());
    render();
    search?.focus();
  }

  let favoritePageFolderFilter = "all";
  let favoritePageSort = "native";
  let favoriteBrowseRestored=false;
  const favoriteBrowseKey='dsq:favorite-page-browse:v1';
  function rememberFavoriteBrowse(){
    if(!DS.state.settings.paginationRememberBrowsing)return;
    try{sessionStorage.setItem(favoriteBrowseKey,JSON.stringify({folder:favoritePageFolderFilter,sort:favoritePageSort}));}catch{}
  }
  function restoreFavoriteBrowse(){
    if(favoriteBrowseRestored||!DS.state.settings.paginationRememberBrowsing)return;
    favoriteBrowseRestored=true;
    try{const saved=JSON.parse(sessionStorage.getItem(favoriteBrowseKey)||'null');if(typeof saved?.folder==='string')favoritePageFolderFilter=saved.folder;
      if(['native','added-new','added-old','newest','oldest'].includes(saved?.sort))favoritePageSort=saved.sort;}catch{}
  }
  window.addEventListener('ds-qol-private-session-changed-v1',()=>{
    favoritePageFolderFilter='all';favoritePageSort='native';favoriteBrowseRestored=false;
    try{sessionStorage.removeItem(favoriteBrowseKey);}catch{}
    const root=document.getElementById('ds-favorite-qol-controls');if(root)root.dataset.signature='';
  });

  let observedAdditions = {}, additionsLoaded = false, additionsEpoch = 0;
  function loadObservedAdditions() {
    if(additionsLoaded || !DS.loadFavoriteObservedAdditions) return;
    additionsLoaded=true;const epoch=additionsEpoch;
    Promise.resolve(DS.loadFavoriteObservedAdditions()).then(at=>{
      if(epoch!==additionsEpoch)return;
      observedAdditions=at||{};
      if(favoritePageSort.startsWith('added-'))applyFavoritePageExtras();
    }).catch(()=>{if(epoch===additionsEpoch)additionsLoaded=false;});
  }
  window.addEventListener('ds-qol-private-session-changed-v1',()=>{
    additionsEpoch++;additionsLoaded=false;observedAdditions={};
  });
  window.addEventListener('ds-qol-favorites-additions-updated',()=>{
    additionsEpoch++;additionsLoaded=false;observedAdditions={};
    if(favoritePageSort.startsWith('added-'))applyFavoritePageExtras();
  });

  function favoriteFolderNames() {
    const stored = DS.state?.botOrganization || {};
    const configured = String(DS.state?.settings?.botCollections || "").split(/[\n,]+/);
    return [...new Set([...(stored.collections || []), ...configured].map(cleanText).filter(Boolean))];
  }

  function resetFavoriteCards() {
    for (const el of document.querySelectorAll("[data-ds-fav-page-managed='1']")) {
      el.classList.remove("ds-favorite-qol-filter-hidden");
      if (el.dataset.dsFavOldOrder !== undefined) {
        el.style.order = el.dataset.dsFavOldOrder;
        delete el.dataset.dsFavOldOrder;
      }
      delete el.dataset.dsFavPageManaged;
    }
  }

  async function assignFavoriteFolder(id, name) {
    const existing = DS.state.botOrganization || { meta: {}, collections: [] };
    const next = { ...existing, meta: { ...(existing.meta || {}) } };
    const current = next.meta[id] || {};
    const membership = [...new Set([...(current.collections || []), name])];
    next.meta[id] = { ...current, id, collections: membership, updatedAt: Date.now() };
    DS.state.botOrganization = next;
    await (DS.saveBotOrganization?.(next) || DS.storageSet?.({ [DS.BOT_ORGANIZER_KEY || "botOrganization"]: next }));
    applyFavoritePageExtras();
  }

  function applyFavoritePageExtras() {
    const settings = DS.state?.settings || {};
    const enabled = !!settings.enabled && !!DS.isFavoriteBotsPage?.();
    const nativeSelecting=!!document.querySelector('[data-testid="FavoritesSelectBar-FloatingBar"], [data-testid="FavoritesSelectBar-AddButton"], [data-testid="SaveToCollectionSheet-Dialog"]');
    const folders = enabled && !nativeSelecting && settings.favoritePageFoldersEnabled && !settings.botOrganizerExplorerFolders;
    const sorting = enabled && !nativeSelecting && settings.favoritePageSortEnabled;
    const existing = document.getElementById("ds-favorite-qol-controls");
    if (!folders && !sorting) {
      existing?.remove();
      document.querySelectorAll(".ds-favorite-qol-folder-action").forEach(el => el.remove());
      resetFavoriteCards();
      return;
    }
    const heading = (DS.qsa?.("h1, h2, h3") || []).find(el => /^(favorites|favorite bots|favorite chatbots)$/i.test(cleanText(el.textContent)));
    if (!heading?.parentElement) return;
    let controls = existing;
    if (!controls || controls.previousElementSibling !== heading) {
      existing?.remove();
      controls = document.createElement("div");
      controls.id = "ds-favorite-qol-controls";
      controls.className = "ds-favorite-qol-controls";
      heading.insertAdjacentElement("afterend", controls);
    }
    restoreFavoriteBrowse();
    if(sorting && favoritePageSort.startsWith("added-"))loadObservedAdditions();
    const names = favoriteFolderNames();
    const signature = JSON.stringify([folders, sorting, names]);
    if (controls.dataset.signature !== signature) {
      controls.dataset.signature = signature;
      controls.replaceChildren();
      if (folders) {
        const select = document.createElement("select");
        select.setAttribute("aria-label", "Filter Favorites by private folder");
        for (const name of ["all", "__unfoldered__", ...names]) {
          const opt = document.createElement("option"); opt.value = name;
          opt.textContent = name === "all" ? "All favorite folders" : name === "__unfoldered__" ? "Unfoldered" : name;
          select.appendChild(opt);
        }
        if (!["all", "__unfoldered__", ...names].includes(favoritePageFolderFilter)) favoritePageFolderFilter = "all";
        select.value = favoritePageFolderFilter;
        select.addEventListener("change", () => { favoritePageFolderFilter = select.value; rememberFavoriteBrowse(); applyFavoritePageExtras(); });
        controls.appendChild(select);
        const create = document.createElement("button"); create.type = "button"; create.textContent = "+ Folder";
        create.addEventListener("click", async () => {
          const name = cleanText(window.prompt("Name a private Favorites folder:"));
          if (!name || names.some(n => n.toLowerCase() === name.toLowerCase())) return;
          const combined = [...names, name];
          const org = DS.state.botOrganization || { meta: {}, collections: [] };
          DS.state.botOrganization = { ...org, collections: combined };
          DS.state.settings.botCollections = combined.join("\n");
          await Promise.all([
            DS.saveBotOrganization?.(DS.state.botOrganization) || DS.storageSet?.({ [DS.BOT_ORGANIZER_KEY || "botOrganization"]: DS.state.botOrganization }),
            DS.saveSettingsPatch?.({ botCollections: combined.join("\n") })
          ]);
          favoritePageFolderFilter = "all";rememberFavoriteBrowse();
          controls.dataset.signature = "";
          applyFavoritePageExtras();
        });
        controls.appendChild(create);
      }
      if (sorting) {
        const sortSelect = document.createElement("select");
        sortSelect.setAttribute("aria-label", "Sort loaded Favorites");
        for (const [id,label] of [["native","SpicyChat order"],["added-new","Recently Favorited (observed)"],["added-old","Date Added — oldest observed"],["newest","QoL newest first (first-seen estimate)"],["oldest","QoL oldest first (first-seen estimate)"]]) {
          const opt = document.createElement("option");opt.value=id;opt.textContent=label;sortSelect.appendChild(opt);
        }
        sortSelect.value = favoritePageSort;
        sortSelect.addEventListener("change", () => { favoritePageSort = sortSelect.value; rememberFavoriteBrowse(); applyFavoritePageExtras(); });
        controls.appendChild(sortSelect);
      }
      const help = document.createElement("small");
      help.textContent = "Discovery filters are paused while organizing Favorites. Only loaded cards. Refresh the complete native Favorites and collections scan to record additions between snapshots. Unknown dates stay last.";
      controls.appendChild(help);
    }
    const orgMeta = DS.state?.botOrganization?.meta || {};
    const favoriteMeta = DS.state?.favoriteBots?.meta || {};
    const entries = (DS.collectCards?.() || []).map((item,i) => {
      const id = DS.botIdFromHref?.(item.anchor?.href || "") || DS.chatIdFromHref?.(item.anchor?.href || "");
      const target = DS.getBestHideTarget?.(item.card) || item.card;
      return { ...item, id, target, index: i, savedAt: Number(favoriteMeta[id]?.savedAt || 0) || 0, observedAt:Number(observedAdditions[id]||0)||0 };
    }).filter(entry => !!entry.id && !!entry.target?.isConnected);
    // CSS order only: never reparent React-owned cards or change SpicyChat favorites.
    const groups = new Map();
    const currentTargets = new Set(entries.map(item => item.target));
    for (const node of document.querySelectorAll("[data-ds-fav-page-managed='1']")) {
      if (currentTargets.has(node)) continue;
      node.classList.remove("ds-favorite-qol-filter-hidden");
      if (node.dataset.dsFavOldOrder !== undefined) node.style.order = node.dataset.dsFavOldOrder;
      delete node.dataset.dsFavOldOrder;
      delete node.dataset.dsFavPageManaged;
    }
    for (const item of entries) {
      if (!groups.has(item.target.parentElement)) groups.set(item.target.parentElement, []);
      groups.get(item.target.parentElement).push(item);
      if (item.target.dataset.dsFavOldOrder === undefined) item.target.dataset.dsFavOldOrder = item.target.style.order || "";
      if (item.target.dataset.dsFavPageManaged !== "1") item.target.dataset.dsFavPageManaged = "1";
      const memberships = orgMeta[item.id]?.collections || [];
      const visible = !folders || favoritePageFolderFilter === "all" ||
        (favoritePageFolderFilter === "__unfoldered__" ? !memberships.length : memberships.includes(favoritePageFolderFilter));
      if (item.target.classList.contains("ds-favorite-qol-filter-hidden") === visible) item.target.classList.toggle("ds-favorite-qol-filter-hidden", !visible);
      let oldButton = item.card.querySelector(".ds-favorite-qol-folder-action");
      if (oldButton && oldButton.dataset.botId !== item.id) { oldButton.remove(); oldButton = null; }
      if (folders && names.length && !oldButton) {
        const btn = document.createElement("button");
        btn.className = "ds-favorite-qol-folder-action";
        btn.dataset.botId = item.id;
        btn.type = "button";
        btn.textContent = "+ Folder";
        btn.title = "Add to private QoL folder";
        btn.addEventListener("click", event => {
          event.preventDefault();event.stopPropagation();
          const chosen = cleanText(window.prompt(`Add to which folder?\n${favoriteFolderNames().join(", ")}`, favoritePageFolderFilter !== "all" && favoritePageFolderFilter !== "__unfoldered__" ? favoritePageFolderFilter : ""));
          if (!chosen || !favoriteFolderNames().includes(chosen)) return;
          assignFavoriteFolder(item.id, chosen).catch(() => DS.setQuickStatus?.("Could not save folder"));
        });
        item.card.appendChild(btn);
      } else if (!folders) oldButton?.remove();
    }
    for (const group of groups.values()) {
      if (favoritePageSort === "native" || !sorting) {
        for (const item of group) { const original = item.target.dataset.dsFavOldOrder || ""; if (item.target.style.order !== original) item.target.style.order = original; }
      } else {
        group.sort((a,b) => {
          if(favoritePageSort==='added-new'||favoritePageSort==='added-old'){
            const av=a.observedAt,bv=b.observedAt;
            if(!av||!bv)return (bv?1:0)-(av?1:0)||a.index-b.index;
            return (favoritePageSort==='added-old'?av-bv:bv-av)||a.index-b.index;
          }
          return favoritePageSort === "oldest"
            ? (a.savedAt || Number.MAX_SAFE_INTEGER) - (b.savedAt || Number.MAX_SAFE_INTEGER) || a.index-b.index
            : (b.savedAt || 0) - (a.savedAt || 0) || a.index-b.index;
        });
        group.forEach((item, i) => { const order = String(i); if (item.target.style.order !== order) item.target.style.order = order; });
      }
    }
  }

  DS.applyFavoriteHistoryButton = function applyFavoriteHistoryButton() {
    DS.applyFavoritesRecovery?.();
    DS.refreshFavoritesBulkManager?.();
    applyFavoritePageExtras();
    const settings = DS.state.settings || {};
    const existing = document.getElementById("ds-favorite-history-open");
    const existingWrap = document.getElementById("ds-favorite-history-button-wrap");

    if (
      !settings.enabled ||
      !settings.trackFavoriteBots ||
      !settings.showFavoriteHistoryButton ||
      !DS.isFavoriteBotsPage?.()
    ) {
      existing?.remove();
      existingWrap?.remove();
      document.getElementById("ds-favorite-history-modal")?.remove();
      return;
    }

    // Only mount into the real Favorites heading. On a cold SpicyChat load,
    // QoL can run before React has hydrated that heading. Older builds fell
    // back to documentElement in that moment, which could briefly become the
    // giant full-width "Favorite history" bar reported by testers and then
    // stay there because later passes saw an existing button. Waiting for the
    // real anchor is safer; the normal mutation pass will retry shortly.
    const heading = (DS.qsa?.("h1, h2, h3") || []).find(el => {
      const text = cleanText(el.textContent).toLowerCase();
      return text === "favorites" || text === "favorite bots" || text === "favorite chatbots";
    });

    if (!heading?.parentElement) {
      existing?.remove();
      existingWrap?.remove();
      return;
    }

    // If an older/stale button exists anywhere other than our dedicated
    // wrapper directly after the real heading, remove it and rebuild cleanly.
    const correctlyPlaced = !!(
      existing?.isConnected &&
      existingWrap?.isConnected &&
      existing.parentElement === existingWrap &&
      existingWrap.previousElementSibling === (document.getElementById("ds-favorite-qol-controls") || heading)
    );
    if (correctlyPlaced) return;

    existing?.remove();
    existingWrap?.remove();

    const button = document.createElement("button");
    button.id = "ds-favorite-history-open";
    button.type = "button";
    button.textContent = "Favorite history";
    button.title = "See bots previously saved from Favorites";
    button.classList.add("ds-favorite-history-inline");
    button.addEventListener("click", showHistoryModal);

    const wrap = document.createElement("div");
    wrap.id = "ds-favorite-history-button-wrap";
    wrap.className = "ds-favorite-history-button-wrap";
    wrap.appendChild(button);
    (document.getElementById("ds-favorite-qol-controls") || heading).insertAdjacentElement("afterend", wrap);
  };

  DS.removeFavoriteHistoryButton = function removeFavoriteHistoryButton() {
    document.getElementById("ds-favorites-recovery-open")?.remove();
    document.getElementById("ds-favorites-recovery-dialog")?.remove();
    document.getElementById("ds-favorite-history-open")?.remove();
    document.getElementById("ds-favorite-history-button-wrap")?.remove();
    document.getElementById("ds-favorite-history-modal")?.remove();
    document.getElementById("ds-favorite-qol-controls")?.remove();
    document.querySelectorAll(".ds-favorite-qol-folder-action").forEach(el => el.remove());
    resetFavoriteCards();
  };

  DS.importVisibleFavoriteBots = async function importVisibleFavoriteBots() {
    const settings = DS.state.settings || {};

    if (
      !settings.enabled ||
      !(settings.trackFavoriteBots || settings.enableFavoritesRecovery || settings.enableFavoritesCollectionManager) ||
      !DS.isFavoriteBotsPage?.()
    ) {
      return 0;
    }

    if (DS.state.favoriteNativeScanActive) return 0; // Scan itself checkpoints each native page.
    const revision = Number(DS.state.domRevision || 0);
    const saved = DS.state.favoriteBots;
    if (DS.state.favoriteImportRevision === revision &&
        DS.state.favoriteImportUrl === location.href &&
        DS.state.favoriteImportStore === saved) {
      return 0;
    }
    const entries = DS.collectCards?.() || [];
    const traceToken = DS.isDiagnosticTraceActive?.('normal') ? DS.diagOperationStart?.(
      'favorites', 'import-visible-favorite-cards', {
        trigger: 'favorite-listing-change', reason: 'preserve-new-or-changed-favorites',
        phase: 'compare-and-save-visible-page',
        parentOperationId: String(DS.state.diagCriticalOperationId || DS.state.diagSlowOperationId || '')
      }) : null;
    let imported = 0;
    try {
    const missing = [];
    const knownIds = DS.state.favoriteBotIdSet || new Set(saved?.ids || []);
    if (!DS.state.favoriteBotIdSet) DS.state.favoriteBotIdSet = knownIds;
    for (const { card, anchor } of entries) {
      const id = DS.botIdFromHref?.(anchor?.href || "") || DS.chatIdFromHref?.(anchor?.href || "");
      if (!id) continue;
      const old=saved?.meta?.[id];
      if (!knownIds.has(id) || !old?.cardMetaCaptured ||
          (!(old.tags?.length) && card?.querySelector?.('[data-testid="CharacterCardTagRow"] button[aria-label]'))) missing.push({ card, anchor, id });
    }
    imported = missing.length;
    if (missing.length) {
      const store = getStore();
      let changed = false;
      for (const { card, anchor, id } of missing) {
        if (!knownIds.has(id)) { store.ids.push(id); knownIds.add(id); changed = true; }
        const previous = store.meta[id] || {};
        if (!previous.cardMetaCaptured || !previous.tags?.length) {
          const nextMeta = makeMeta(card, anchor, id);
          if(previous.cardMetaCaptured&&!nextMeta.tags.length)continue;
          store.meta[id] = { ...previous, ...nextMeta, tags: nextMeta.tags.length?nextMeta.tags:(previous.tags||[]),
            tagsObservedAt:nextMeta.tags.length?Date.now():previous.tagsObservedAt, savedAt: previous.savedAt || nextMeta.savedAt };
          changed = true;
        }
      }
      if (changed && await DS.saveFavoriteBots?.(store) === false) return entries.length;
    }
    DS.state.favoriteImportRevision = revision;
    DS.state.favoriteImportUrl = location.href;
    DS.state.favoriteImportStore = DS.state.favoriteBots;
    return entries.length;
    } finally {
      if (traceToken) DS.diagOperationEnd?.(traceToken, {
        outcome: imported ? 'updated' : 'unchanged',
        counts: { scanned: entries.length, changed: imported,
          skipped: Math.max(0, entries.length - imported) },
        meta: { phase: 'compare-and-save-visible-page',
          wroteCheckpoint: imported > 0 }
      });
    }
  };
})();

}

// Favorites-page bulk tools and scan/history extensions.
// Uses the same selector markup as the existing Recommendations/Home selector.
if (!window.__DSQ_TAB_GATE__?.paused) {
(() => {
  'use strict';
  const DS = window.DragonScriptQoL;
  if (!DS || DS.__favoritesBulkManagerLoaded) return;
  DS.__favoritesBulkManagerLoaded = true;

  const LAUNCHER = 'ds-favorites-bulk-launcher';
  const BAR = 'ds-favorites-bulk-toolbar';
  const HOST = 'ds-listing-qol-controls';
  const STYLE = 'ds-favorite-bulk-style';
  const SCAN_STATE_KEY = 'dsFavoritesScanStateV1';
  const CLEANUP_KEY = 'dsFavoritesLaterCleanupV1';
  const LINK_RE = /\/(?:chat|chatbot)\/([a-f0-9-]{20,})(?:[/?#]|$)/i;
  const selected = new Map();
  const state = { active: false, busy: false, scanning: false, cancelScan: false, observer: null, refreshTimer: null, status: '', visibleSignature: '', autoSyncing: false, cleanupJob: null, cleanupLoaded: false, cleanupLoading: false, cleanupRunning: false, cleanupStop: false, cleanupStatus: '' };
  const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
  const isPage = () => /^\/favorite-bots(?:\/|$)/i.test(DS.normalizedRoutePath?.() || location.pathname) && DS.state?.settings?.enabled !== false;
  // Favorites have their own actions and must not depend on Bulk Card Blocking.
  // The collection-era settings response may cover only the unsorted list. Do not
  // use a legacy account-removal queue once native collections have been observed.
  let collectionLayoutSeen=false;
  const collectionLayout=()=>{if(document.querySelector('[data-testid="FavoriteCollectionsListing"]'))collectionLayoutSeen=true;return collectionLayoutSeen;};
  DS.favoritesCollectionLayout=collectionLayout;
  const nativeSelecting=()=>!!document.querySelector('[data-testid="FavoritesSelectBar-FloatingBar"], [data-testid="FavoritesSelectBar-AddButton"], [data-testid="SaveToCollectionSheet-Dialog"]');
  const collectionRoute=()=>{
    const url=new URL(location.href),query=url.searchParams.get("favoriteCollection");
    const prefix=query?"query:"+query:"";
    const tabs=[...document.querySelectorAll('[data-testid="FavoriteCollectionsPanelSection-List"] [role="tab"][aria-selected="true"]')];
    if(tabs.length!==1)return prefix;
    const tab=tabs[0];
    if(tab.matches('[data-testid="FavoriteCollectionsPanelSection-AllFavorites-Button"]'))return prefix+"|native:all";
    if(!tab.matches('[data-testid="FavoriteCollectionsPanelSection-Collection-Button"]'))return prefix;
    // Native tab selection can change without a URL update. This identity is
    // only for canceling stale UI work, never for assigning membership.
    return prefix+"|native:"+[tab.getAttribute("aria-controls")||"",tab.title||"",[...tab.parentElement.parentElement.children].indexOf(tab.parentElement)].join(":");
  };
  const isEnabled = () => isPage() && !nativeSelecting() && !DS.isFullFavoritesActive?.() && !DS.isLaterFavoritesTabActive?.() && setting('showFavoritesBulkSelect') !== false;
  const scanEnabled = () => isPage() && !nativeSelecting() && !DS.isFullFavoritesActive?.() && !DS.isLaterFavoritesTabActive?.() && setting('showFavoritesScanButton') !== false;
  const clean = s => String(s || '').replace(/\s+/g, ' ').trim();
  const idFrom = href => (String(href || '').match(LINK_RE)?.[1] || '').toLowerCase();
  const safeId = s => /^[0-9a-f-]{20,}$/i.test(String(s || ''));
  const unique = values => [...new Set(values.filter(Boolean))];
  const setting = k => DS.state?.settings?.[k];

  function css() {
    if (document.getElementById(STYLE)) return;
    const style = document.createElement('style');
    style.id = STYLE;
    style.textContent = `
      #${BAR}{position:fixed;left:50%;bottom:20px;transform:translateX(-50%);z-index:10020;display:flex;align-items:center;gap:7px;flex-wrap:wrap;max-width:calc(100vw - 30px);padding:7px 9px;border:1px solid rgba(148,163,184,.32);border-radius:10px;background:rgba(17,24,39,.96);color:#fff;box-shadow:0 8px 28px rgba(0,0,0,.28);backdrop-filter:blur(8px);font:500 12px/1.2 system-ui,sans-serif}
      #${BAR} button{appearance:none;border:1px solid rgba(148,163,184,.32);border-radius:7px;background:rgba(55,65,81,.88);color:inherit;padding:6px 9px;cursor:pointer;font:inherit}
      #${BAR} button[data-primary="1"]{background:rgba(126,34,206,.95);border-color:rgba(168,85,247,.7)}
      #${BAR} button:disabled{opacity:.45;cursor:default}
      #${LAUNCHER}{appearance:none;border:1px solid rgba(148,163,184,.35);border-radius:7px;background:rgba(55,65,81,.72);color:inherit;padding:8px 10px;cursor:pointer;font:600 12px/1.2 system-ui,sans-serif}
      #${LAUNCHER}[aria-pressed="true"]{background:rgba(126,34,206,.96);border-color:rgba(216,180,254,.72);color:#fff}
      .ds-favorites-bulk-select{position:absolute!important;top:7px!important;left:7px!important;z-index:80!important;width:28px!important;height:28px!important;border:1px solid rgba(216,180,254,.9)!important;border-radius:8px!important;background:rgba(126,34,206,.96)!important;color:#fff!important;display:flex!important;align-items:center!important;justify-content:center!important;pointer-events:none!important}
      .ds-favorites-bulk-selected{outline:2px solid rgba(168,85,247,.92)!important;outline-offset:2px!important;cursor:pointer!important}
      #ds-favorites-cleanup-start,#ds-favorites-cleanup-clear,#ds-favorites-cleanup-retry{appearance:none;cursor:pointer;border:1px solid rgba(148,163,184,.36);border-radius:8px;background:rgba(55,65,81,.65);color:inherit;padding:7px 11px;font:500 12px system-ui,sans-serif}
      #ds-favorites-cleanup-status{font:500 12px system-ui,sans-serif;opacity:.82}
      #ds-favorites-scan{appearance:none;cursor:pointer;border:1px solid rgba(148,163,184,.36);border-radius:8px;background:rgba(55,65,81,.65);color:inherit;padding:7px 11px;font:500 12px system-ui,sans-serif}
      #ds-favorites-scan:disabled{opacity:.5;cursor:default}
      #ds-favorites-scan-status{font:400 12px/1.35 system-ui,sans-serif;opacity:.72;max-width:min(100%,650px);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
      @media(max-width:650px){#${BAR}{bottom:7px;justify-content:center}}
    `;
    document.head?.appendChild(style);
  }

  function cards() {
    const found = new Map();
    const scope=document.querySelector('[data-testid="FavoritesListingBoundary"]')||document;
    const wrappers=scope.querySelectorAll('[data-testid="SelectableHitCard"]');
    if(wrappers.length||collectionLayout()){for(const card of wrappers){if(card.closest('[data-ds-autofill-extra="1"]'))continue;const id=cardId(card);if(id&&!found.has(id))found.set(id,card);}return found;}
    const candidates = scope.querySelectorAll('[data-testid="CharacterCard"], [data-testid="ChatbotCard"], [data-testid="BotCard"]');
    for (const card of candidates) {
      const id = cardId(card);
      if (id && !found.has(id)) found.set(id, card);
    }
    if (found.size) return found;
    for (const anchor of scope.querySelectorAll('a[href*="/chat/"],a[href*="/chatbot/"]')) {
      const id = idFrom(anchor.href);
      if (!id || found.has(id)) continue;
      const card = anchor.closest('article,[data-testid*="Card"],div.relative.group');
      if (card) found.set(id, card);
    }
    return found;
  }
  function cardId(card) {
    // Some native layouts make the card itself the chat link.
    return idFrom(card?.getAttribute?.('href') || '') ||
      idFrom(card?.querySelector?.('a[href*="/chat/"],a[href*="/chatbot/"]')?.href);
  }
  function cardMeta(card, id = cardId(card)) {
    if (!safeId(id)) return null;
    const anchor = card?.matches?.('a[href*="/chat/"],a[href*="/chatbot/"]')
      ? card : card?.querySelector?.('a[href*="/chat/"],a[href*="/chatbot/"]');
    const name = clean(card?.querySelector?.('[data-testid="CharacterCardHeader-TitleLink"],a[title][href*="/chat/"]')?.getAttribute('title') || card?.getAttribute?.('title') || card?.querySelector?.('img[alt]')?.getAttribute('alt') || id);
    const creator = clean(card?.querySelector?.('a[href*="/creator/"]')?.textContent);
    const image = card?.querySelector?.('img[alt]')?.src || '';
    const description = clean(DS.getCardDescriptionText?.(card) || card?.querySelector?.('[data-testid="CharacterCardBody"] p')?.textContent || '');
    const tags=[...new Set([...(DS.getCardTags?.(card)||[]),...Array.from(card.querySelectorAll('[data-testid="CharacterCardTagRow"] button[aria-label]'),b=>b.getAttribute('aria-label'))].map(v=>typeof v==='string'?v:v?.name||v?.label||'').filter(Boolean))];
    return { id, name, creator, image, description, tags, chatUrl: `https://spicychat.ai/chat/${id}`, profileUrl: `https://spicychat.ai/chatbot/${id}`, cardMetaCaptured: true };
  }
  function selectionCards() {
    const found = cards();
    for (const [id, card] of found) {
      const selectedNow = state.active && selected.has(id);
      const selectedValue = selectedNow ? '1' : '0';
      if (card.dataset.dsFavBulkSelected !== selectedValue) card.dataset.dsFavBulkSelected = selectedValue;
      if (card.classList.contains('ds-favorites-bulk-selected') !== selectedNow) card.classList.toggle('ds-favorites-bulk-selected', selectedNow);
      let badge = card.querySelector('.ds-favorites-bulk-select');
      if (state.active && selected.has(id)) {
        if (!badge) {
          badge = document.createElement('span');
          badge.className = 'ds-favorites-bulk-select';
          badge.textContent = '✓';
          badge.setAttribute('aria-hidden', 'true');
          card.append(badge);
        }
      } else badge?.remove();
    }
  }
  function clearSelectionUi() {
    document.querySelectorAll('[data-ds-fav-bulk-selected]').forEach(x => { x.classList.remove('ds-favorites-bulk-selected'); delete x.dataset.dsFavBulkSelected; x.querySelector('.ds-favorites-bulk-select')?.remove(); });
  }
  let selectionGuardCleanup = null;
  function setSelecting(next) {
    state.active = !!next;
    if (state.active && !selectionGuardCleanup) selectionGuardCleanup = DS.installCardSelectionGuard?.({ active: () => state.active && isEnabled() && isPage() && !state.busy, resolve: resolveSelectionCard, select: selectFavoriteCard });
    if (!state.active && selectionGuardCleanup) { selectionGuardCleanup(); selectionGuardCleanup = null; }
    if (!state.active) { selected.clear(); clearSelectionUi(); if (document.getElementById(BAR)?.dataset.dsFavBulk === '1') document.getElementById(BAR)?.remove(); }
    else { css(); renderBar(); selectionCards(); }
    renderLauncher();
  }
  function button(label, action, handler, primary = false) {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = label;
    b.dataset.action = action;
    if (primary) b.dataset.primary = '1';
    b.addEventListener('click', event => { event.preventDefault(); event.stopPropagation(); if (!state.busy) handler(); });
    return b;
  }
  function renderBar() {
    if (!state.active) return;
    let bar = document.getElementById(BAR);
    if (!bar) {
      bar = document.createElement('div');
      bar.id = BAR;
      bar.dataset.dsOwned = '1';
      bar.dataset.dsFavBulk = '1';
      const count = document.createElement('span'); count.dataset.action = 'count';
      bar.append(count,
        button('Select loaded', 'all', () => { for (const [id, card] of cards()) { const meta = cardMeta(card, id); if (meta) selected.set(id, meta); } selectionCards(); renderBar(); }),
        button('Clear', 'clear', () => { selected.clear(); selectionCards(); renderBar(); }),
        button('Unfavorite', 'unfavorite', () => runBulk('unfavorite'), true),
        button('Unfavorite + Later', 'move', () => runBulk('move')),
        button('Add to Later', 'later', () => runBulk('later')),
        button('Later + QoL folder…', 'folder', () => runBulk('folder')),
        button('Review in native collections…','native-review',()=>void DS.reviewFavoriteCollectionSelection?.([...selected.keys()]).catch(e=>DS.setQuickStatus?.(e.message,true))),
        button('Done', 'done', () => setSelecting(false)));
      document.body.appendChild(bar);
    }
    const count = selected.size;
    bar.querySelector('[data-action="count"]').textContent = `${count} selected`;
    for (const b of bar.querySelectorAll('button')) {b.hidden=(collectionLayout()&&['unfavorite','move'].includes(b.dataset.action))||(!collectionLayout()&&b.dataset.action==='native-review');b.disabled = b.hidden||state.busy || (!count && !['all','done'].includes(b.dataset.action));}
    renderLauncher();
  }

  // The existing selector anchors itself between the native search controls and NSFW.
  function headerHost() {
    // The V2 Favorites filter sidebar has its own "Search tags" input. Always
    // anchor the bulk action inside the native listing toolbar, not the
    // containing flex row: a misplaced sibling can shove every card right.
    const v2Body = document.querySelector('[data-testid="SearchClientCharacterListingBody"]');
    if(collectionLayout()){
      const row=v2Body?.querySelector('[data-testid="ListingHeader"]');if(!row)return null;
      let host=document.getElementById(HOST);if(!host){host=document.createElement('div');host.id=HOST;host.className='ds-listing-header-controls';host.dataset.dsOwned='1';}
      if(host.parentElement!==row)row.append(host);return host;
    }
    const v2Toolbar = v2Body?.querySelector('[data-testid="SearchClientCharacterListingToolbar"]');
    if (v2Body && !v2Toolbar) return null; // Wait for native toolbar to mount.
    const root = v2Toolbar || document.querySelector('[data-testid="SearchClientCharacterListing"]') || document.querySelector('main') || document.body;
    const nsfw = root.querySelector('[data-testid="NsfwToggle"]') ||
      [...root.querySelectorAll('label')].find(label => /\bNSFW\b/i.test(clean(label.textContent)) && label.querySelector('input[type="checkbox"]'));
    const search = root.querySelector('input[placeholder*="Dive into" i],input[placeholder*="start searching" i],input[placeholder*="search" i],input[type="search"]');
    let row = null;
    if (nsfw && search) {
      const ancestors = new Set();
      for (let n = search; n && n !== root; n = n.parentElement) ancestors.add(n);
      for (let n = nsfw; n && n !== root; n = n.parentElement) {
        if (ancestors.has(n)) { row = n; break; }
      }
    }
    if (!row || row === root) row = nsfw?.parentElement?.parentElement || null;
    let right = nsfw || null;
    if (!row) {
      const heading = [...document.querySelectorAll('h1,h2,h3')]
        .find(e => /^(?:favorites|favorite bots|favorite chatbots)$/i.test(clean(e.textContent)));
      row = heading?.parentElement || null;
      right = null;
    }
    if (!(row instanceof HTMLElement)) return null;
    while (right?.parentElement && right.parentElement !== row) right = right.parentElement;
    let host = document.getElementById(HOST);
    if (!(host instanceof HTMLElement)) {
      host = document.createElement('div'); host.id = HOST;
      host.className = 'ds-listing-header-controls'; host.dataset.dsOwned = '1';
    }
    if (right && right !== host) {
      if (host.parentElement !== row || host.nextElementSibling !== right) right.before(host);
    } else if (host.parentElement !== row) row.append(host);
    return host;
  }
  function renderLauncher() {
    if (!isEnabled()) {
      const old = document.getElementById(LAUNCHER);
      if (old?.dataset.dsFavBulk === '1') old.remove();
      const host = document.getElementById(HOST);
      if (host?.dataset.dsOwned === '1' && !host.childElementCount) host.remove();
      return;
    }
    const host = headerHost();
    if (!host) return;
    css();
    let b = document.getElementById(LAUNCHER);
    if (b && b.dataset.dsFavBulk !== '1') { b.remove(); b = null; }
    if (!b) {
      // The document click delegate also handles this button when SpicyChat
      // remounts/clones it without its originally attached event listener.
      b = button('Select bots', 'select', () => setSelecting(!state.active));
      b.id = LAUNCHER;
      b.dataset.dsOwned = '1';
      b.dataset.dsFavBulk = '1';
      b.className = 'ds-listing-header-action';
    }
    if (b.parentElement !== host) host.append(b);
    b.setAttribute('aria-pressed', String(state.active));
    b.textContent = state.active ? `Selecting (${selected.size})` : collectionLayout()?'Select for Later':'Select bots';
    b.disabled = state.busy;
  }

  async function getStored(key) {
    const data = await DS.storageGet?.([key],{strict:true});
    return data?.[key];
  }
  // Native Favorites cleanup is an explicitly started, resumable job. Never
  // interpret locally stored Favorite History as permission to unfavorite bots.
  function cleanupCounts(job = state.cleanupJob) {
    const ids = unique((job?.ids || []).filter(safeId));
    const done = new Set(job?.confirmed || []), pending = new Set(job?.pending || []), skipped = new Set(job?.skipped || []), notFound = new Set(job?.notFound || []);
    return { total: ids.length, confirmed: done.size, pending: pending.size, skipped: skipped.size, notFound: notFound.size,
      remaining: ids.filter(id => !done.has(id) && !pending.has(id) && !skipped.has(id) && !notFound.has(id)).length };
  }
  async function storeCleanupJob() {
    if (!state.cleanupJob) return;
    state.cleanupJob.updatedAt = Date.now();
    const job = state.cleanupJob;
    const saved = await DS.storageSet?.({ [CLEANUP_KEY]: job }, { immediate: true });
    if (saved === false) throw new Error('Cleanup progress could not be saved');
    const check = await getStored(CLEANUP_KEY);
    if (check?.updatedAt !== job.updatedAt || check?.ids?.length !== job.ids.length) throw new Error('Cleanup progress could not be verified');
  }
  async function loadCleanupJob() {
    if (state.cleanupLoaded || state.cleanupLoading || !isPage()) return;
    state.cleanupLoading = true;
    try {
      const stored = await getStored(CLEANUP_KEY);
      state.cleanupJob = stored?.version === 1 && Array.isArray(stored.ids) ? stored : null;
      state.cleanupLoaded = true;
      historyControls();
    } catch (error) {
      console.warn('[SpicyChat QoL] Could not load Favorites cleanup queue', error);
      cleanupFeedback('Could not load cleanup queue; refresh the page to retry.');
    } finally { state.cleanupLoading = false; }
  }
  function cleanupFeedback(text) {
    state.cleanupStatus = text;
    const label = document.getElementById('ds-favorites-cleanup-status');
    if (label) label.textContent = text;
  }
  async function clearCleanupJob() {
    if (state.cleanupRunning) return;
    const count = cleanupCounts();
    const finished = count.total > 0 && count.confirmed === count.total && !count.pending && !count.skipped && !count.notFound;
    if (!finished && !confirm('Clear the prepared Favorites cleanup queue? Your Favorite History and Later list will be kept.')) return;
    await DS.storageSet?.({ [CLEANUP_KEY]: null }, { immediate: true });
    state.cleanupJob = null;
    state.cleanupStatus = '';
    historyControls();
  }
  async function rewindFavorites() {
    let paginator = nativePagination();
    if (!paginator) throw new Error('Native Favorites pagination not available');
    for (let i = 0; paginator.page > 1 && i < 240; i++) {
      const page = paginator.page, signature = pageSignature();
      const back = paginator.first && !paginator.first.disabled ? paginator.first : paginator.previous;
      if (!back || back.disabled) throw new Error('Could not return to page 1');
      back.click();
      const changed = await waitForPageChange(page, signature);
      if (!changed || changed >= page) throw new Error('Could not return to page 1');
      paginator = nativePagination();
      if (!paginator) throw new Error('Native pagination disappeared');
    }
    if (paginator?.page !== 1) throw new Error('Could not verify page 1');
  }
  async function runCleanupJob() {
    const job = state.cleanupJob;
    if (!job || state.busy || state.scanning || state.cleanupRunning || !isPage()) return;
    if(collectionLayout()){cleanupFeedback('Legacy cleanup paused: native collections are present. Use the native collection controls; saved queue retained.');return;}
    // Recovered account favorites may have no native card. The same persisted
    // cleanup queue delegates these only to the account-verified action path.
    if (job.mode === 'api') {
      if (typeof DS.runFavoriteApiCleanupJob !== 'function') {
        cleanupFeedback('Enable Favorites recovery to run this verified cleanup queue.');return;
      }
      state.cleanupRunning = true;
      historyControls();
      try { await DS.runFavoriteApiCleanupJob(job); }
      finally { state.cleanupRunning = false;state.cleanupLoaded = false;await loadCleanupJob();historyControls(); }
      return;
    }
    if (document.visibilityState === 'hidden') { cleanupFeedback('Open the Favorites tab before starting native cleanup.'); return; }
    if (!unfilteredFavorites()) { cleanupFeedback('Clear native filters and turn on NSFW before starting.'); return; }
    const counts = cleanupCounts(job);
    if (!counts.remaining) {
      cleanupFeedback(counts.notFound ? `${counts.notFound} bots were not found in the native listing. They may still be account favorites; use Retry unresolved or Full Favorites for an account check.` : 'No unattempted bots left. Scan Favorites to verify pending removals.');
      return;
    }
    const later = await getStored(DS.LATER_BOTS_KEY || 'laterBots');
    const laterIds = new Set(later?.ids || []);
    const invalid = job.ids.filter(id => !laterIds.has(id));
    if (invalid.length) { cleanupFeedback(`${invalid.length} queued bots are missing from Later. No favorites were changed.`); return; }
    if (!confirm(`Unfavorite up to ${counts.remaining} bots that are already safely saved in Later? QoL will use SpicyChat's native Favorite buttons across its pages. You can stop and resume. Nothing is deleted from Favorite History.`)) return;
    state.cleanupRunning = true;
    state.cleanupStop = false;
    state.busy = true;
    if (state.active) setSelecting(false);
    historyControls();
    const done = new Set(job.confirmed || []), pending = new Set(job.pending || []), skipped = new Set(job.skipped || []), notFound = new Set(job.notFound || []);
    // Stop as soon as every requested bot has either been handled or queued
    // for verification. Otherwise the previous pass logic revisits all pages
    // even after the counter reaches 0 (the unnecessary "victory lap").
    const hasUnattempted = () => job.ids.some(id => !done.has(id) && !pending.has(id) && !skipped.has(id) && !notFound.has(id));
    let stopReason = '', operations = 0, allPagesChecked = false;
    try {
      // Deletions can shift bots between pagination pages. Multiple passes
      // from page 1 ensure that shifting doesn't silently skip targets.
      for (let pass = 0; pass < 3 && !state.cleanupStop && isPage() && hasUnattempted(); pass++) {
        if (document.visibilityState === 'hidden') { stopReason = 'tab went into background'; break; }
        await rewindFavorites();
        const visited = new Set();
        let thisPass = 0, loadingSince = 0, reachedLastPage = false;
        for (let step = 0; step < 500 && !state.cleanupStop && isPage() && hasUnattempted(); step++) {
          const pagination = nativePagination();
          if (!pagination?.page || visited.has(pagination.page)) { stopReason = 'pagination stopped or repeated'; break; }
          if (document.visibilityState === 'hidden') { state.cleanupStop = true; stopReason = 'tab went into background'; break; }
          if (loading()) {
            if (!loadingSince) loadingSince = Date.now();
            if (Date.now() - loadingSince > 12000) { stopReason = 'page did not finish loading'; break; }
            await sleep(180); step--; continue;
          }
          loadingSince = 0;
          const page = pagination.page;
          visited.add(page);
          const matches = [...cards().entries()].filter(([id]) => job.ids.includes(id) && !done.has(id) && !pending.has(id) && !skipped.has(id) && !notFound.has(id));
          // Re-check Later membership at every page, so a changed Later list
          // cannot cause an unsafe unfavorite action.
          if (matches.length) {
            const currentLater = new Set((await getStored(DS.LATER_BOTS_KEY || 'laterBots'))?.ids || []);
            for (const [id] of matches) {
              if (state.cleanupStop || !isPage() || document.visibilityState === 'hidden') { state.cleanupStop = true; break; }
              if (!currentLater.has(id)) { stopReason = `Bot ${id} was removed from Later`; state.cleanupStop = true; break; }
              if (currentPage() !== page) break;
              const result = await nativeUnfavorite(id);
              if (result.ok) {
                if (result.tentative) pending.add(id);
                else { done.add(id); await markFormer([id], 'later-cleanup'); }
                operations++; thisPass++;
              } else if (/favorite state needs checking/i.test(result.reason || '')) {
                // This is not a confirmed API failure. The card may have been
                // unfavorited already, or its control may have been rebuilt.
                notFound.add(id);
              } else {
                skipped.add(id);
              }
              job.confirmed = [...done]; job.pending = [...pending]; job.skipped = [...skipped]; job.notFound = [...notFound];
              // Persist each mutation to make even a browser shutdown safely resumable.
              await storeCleanupJob();
              const current = cleanupCounts(job);
              cleanupFeedback(`Checking page ${page}: ${current.confirmed} verified, ${current.pending} awaiting scan, ${current.notFound} not found, ${current.remaining} left`);
              if (!hasUnattempted()) break;
              await sleep(140);
            }
          }
          if (state.cleanupStop || !hasUnattempted()) break;
          const next = nativePagination();
          if (!next?.page) { stopReason = 'pagination disappeared'; break; }
          if (next.page !== page) continue; // SpicyChat changed page after removal.
          if (!next.next || next.next.disabled) { reachedLastPage = true; break; }
          const signature = pageSignature();
          next.next.click();
          if (!await waitForPageChange(page, signature)) { stopReason = `page after ${page} did not load`; break; }
        }
        // Only report an unseen bot as 'not found in the native listing'
        // after a clean, page-1-to-last-page traversal with no shifts. This
        // NEVER means the account no longer has that favorite.
        if(reachedLastPage && visited.has(1) && !state.cleanupStop && !stopReason){
          allPagesChecked = true;
          if(thisPass === 0){
            for(const id of job.ids)if(!done.has(id) && !pending.has(id) && !skipped.has(id))notFound.add(id);
          }
        }
        if (!hasUnattempted() || thisPass === 0) break;
      }
    } catch (error) {
      stopReason = error?.message || String(error);
      console.warn('[SpicyChat QoL] Later overlap cleanup stopped', error);
    } finally {
      state.cleanupRunning = false; state.busy = false;
      job.confirmed = [...done]; job.pending = [...pending]; job.skipped = [...skipped]; job.notFound = [...notFound];
      try { await storeCleanupJob(); } catch (error) { stopReason = `Could not verify final checkpoint: ${error.message}`; }
      const count = cleanupCounts(job);
      if (count.total > 0 && count.confirmed === count.total && !count.pending && !count.skipped) {
        cleanupFeedback(`Complete: ${count.confirmed}/${count.total} favorites unfavorited. All bots remain in Later and Favorite History.`);
      } else if (!count.remaining && count.pending && !count.skipped) {
        cleanupFeedback(`${count.confirmed} verified, ${count.pending} awaiting a complete Favorites scan. No further unfavorite pass needed.`);
      } else {
        cleanupFeedback(`${state.cleanupStop ? 'Stopped' : 'Paused'}: ${count.confirmed} verified, ${count.pending} awaiting scan, ${count.notFound} not found in native listing, ${count.remaining} not attempted, ${count.skipped} failed.${allPagesChecked?' Checked through the final page.':''}${stopReason ? ` ${stopReason}` : ''}`);
      }
      historyControls();
    }
  }

  function snapshot(store) {
    return { ids: unique([...(store?.ids || [])]), meta: { ...(store?.meta || {}) } };
  }
  async function saveAndVerify(key, store, ids) {
    const token=DS.diagOperationStart?.('favorites','history-save-and-verify',{phase:'storage-commit-readback',items:store.ids?.length||0});let outcome='failed',writeMs=0,readbackMs=0,validationMs=0;
    try{let started=performance.now();const result = await DS.storageSet?.({ [key]: store }, { immediate: true });
    writeMs=Math.round(performance.now()-started);
    if (result !== true) throw new Error(`${key} could not be saved`);
    started=performance.now();const saved = await getStored(key);readbackMs=Math.round(performance.now()-started);started=performance.now();
    const savedIds=new Set(saved?.ids||[]);
    if (!Array.isArray(saved?.ids) || ids.some(id => !savedIds.has(id))) throw new Error(`${key} save could not be verified`);
    validationMs=Math.round(performance.now()-started);outcome='completed';return saved;}finally{DS.diagOperationEnd?.(token,{outcome,meta:{writeMs,readbackMs,validationMs}});}
  }
  const journalUuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
  async function journalIdentity(){
    if(DS.sharedRuntimeCapability?.("favoritesScanJournal")!==true||!navigator.locks?.request||!DS.readObservedAccountScope)return null;
    try{const v=await DS.readObservedAccountScope();const key=v?.importedScope||v?.scope;return /^[a-f0-9]{64}$/.test(key||'')?key:null;}catch{return null;}
  }
  function journalRequest(scope,action,extra={}){
    return new Promise(resolve=>{let done=false;const timer=setTimeout(()=>finish(null),15000);function finish(v){if(done)return;done=true;clearTimeout(timer);resolve(v);}
      try{chrome.runtime.sendMessage({type:'DSQ_FAVORITES_SCAN_JOURNAL',scope,action,...extra},r=>finish(chrome.runtime.lastError?null:r));}catch{finish(null);}});
  }
  async function recoverScanJournal(){
    if(state.busy||state.scanning||state.cleanupRunning||!scanEnabled()||document.hidden)return;
    const scope=await journalIdentity();if(!scope){setScanStatus('Account-scoped Favorites checkpoint unavailable.',true);return;}
    await navigator.locks.request('dsq-favorite-scan-journal-v1',{ifAvailable:true},async lock=>{
      if(!lock){setScanStatus('A Favorites scan is running in another tab.',true);return;}
      state.busy=true;
      try{
        let after=null;const records=new Map(),scans=new Set();
        for(let n=0;n<201;n++){
          if(!isPage()||await journalIdentity()!==scope)throw Error('Account or route changed');
          const reply=await journalRequest(scope,'read',{after});if(!reply?.ok||!Array.isArray(reply.rows))throw Error(reply?.error||'Checkpoint read failed');
          for(const row of reply.rows){const m=row.meta;if(!journalUuid.test(row.scan||'')||!journalUuid.test(m?.id||''))throw Error('Invalid checkpoint row');scans.add(row.scan);if(!records.has(m.id)||records.get(m.id).observationAt<m.observationAt)records.set(m.id,m);}
          if(!reply.next){after=null;break;}if(JSON.stringify(reply.next)===JSON.stringify(after))throw Error('Checkpoint cursor repeated');after=reply.next;await sleep(0);
        }
        if(after)throw Error('Checkpoint read limit reached; retained');
        if(!records.size){setScanStatus('No interrupted Favorites checkpoints for this account.',true);return;}
        if(!confirm(`Recover ${records.size.toLocaleString()} saved scan observations into Favorite History? Old observations will not confirm current membership or overwrite known metadata.`))return;
        if(await journalIdentity()!==scope||!isPage())throw Error('Account or route changed');
        await navigator.locks.request('dsq-favorite-history-write-v1',async()=>{
          const key=DS.FAVORITE_BOTS_KEY||'favoriteBots',raw=await getStored(key);
          if(raw==null&&DS.state.favoriteBots?.ids?.length)throw Error('Favorite History read unavailable');
          if(raw!=null&&(!Array.isArray(raw.ids)||!raw.meta||typeof raw.meta!=='object'))throw Error('Invalid Favorite History');
          const store=snapshot(raw),known=new Set(store.ids);let changed=false;
          for(const [id,m] of records){const old=store.meta[id]||{},next={...old,id};
            for(const field of ['name','creator','description','image','chatUrl','profileUrl'])if(!next[field]&&m[field])next[field]=m[field];
            if(!next.tags?.length&&m.tags?.length){next.tags=m.tags;next.tagsObservedAt=m.observationAt;}
            if(!next.savedAt)next.savedAt=m.observationAt;
            if(!next.lastConfirmedFavoriteAt||next.lastConfirmedFavoriteAt<m.observationAt)next.lastConfirmedFavoriteAt=m.observationAt;
            if(!next.favoriteMembership)next.favoriteMembership='unknown';
            if(!known.has(id)){known.add(id);store.ids.push(id);changed=true;}
            if(JSON.stringify(old)!==JSON.stringify(next)){store.meta[id]=next;changed=true;}
          }
          if(changed){if(await journalIdentity()!==scope||!isPage())throw Error('Account or route changed');const saved=await saveAndVerify(key,store,store.ids);if([...records.keys()].some(id=>JSON.stringify(saved.meta?.[id])!==JSON.stringify(store.meta[id])))throw Error('Metadata readback mismatch; checkpoints retained');DS.state.favoriteBots=saved;DS.refreshFastLookupCaches?.();}
        });
        if(await journalIdentity()!==scope||!isPage())throw Error('Account changed; checkpoints retained');
        let retained=0;for(const scan of scans){if(!(await journalRequest(scope,'clear',{scan}))?.ok)retained++;}
        setScanStatus(`Recovered ${records.size.toLocaleString()} historical observations.${retained?' Some checkpoints retained; safe to retry.':''} No current native membership inferred.`,true);
      }catch(e){setScanStatus('Favorites checkpoint recovery stopped: '+e.message,true);}finally{state.busy=false;historyControls();}
    });
  }
  async function rememberFavorites(entries,options={}) {
    const run=()=>rememberFavoritesUnlocked(entries,options);
    return navigator.locks?.request?navigator.locks.request('dsq-favorite-history-write-v1',run):run();
  }
  async function rememberFavoritesUnlocked(entries,{verify=false}={}) {
    if (!entries?.length) return;
    const now = Date.now();
    // A scan can revisit 2,500+ already-saved favorites. Only write the full
    // history when metadata or membership actually changed. Native scan time
    // is recorded independently of the last changed per-bot record.
    const inMemory = DS.state.favoriteBots || {};
    const priorIds = new Set(inMemory.ids || []);
    const isUnchanged=(meta,old,known)=>{
      return old && known.has(meta.id) && old.favoriteMembership === 'current' &&
        old.cardMetaCaptured === true &&
        String(old.name || '') === String(meta.name || '') &&
        String(old.creator || '') === String(meta.creator || '') &&
        String(old.image || '') === String(meta.image || '') &&
        String(old.description || '') === String(meta.description || '') &&
        JSON.stringify(old.tags||[])===JSON.stringify(meta.tags?.length?meta.tags:(old.tags||[]));
    };
    const unchanged=entries.every(meta=>isUnchanged(meta,inMemory.meta?.[meta.id],priorIds));
    if (unchanged&&!verify) {
      const perf = DS.state.runtimePerformance || (DS.state.runtimePerformance = {});
      perf.favoritesUnchangedPageWritesAvoided = Number(perf.favoritesUnchangedPageWritesAvoided || 0) + 1;
      return;
    }
    const key = DS.FAVORITE_BOTS_KEY || 'favoriteBots';
    const raw=await getStored(key);
    if(raw==null&&DS.state.favoriteBots?.ids?.length)throw Error('Favorite history read unavailable; not overwriting');
    if(raw!=null&&(!Array.isArray(raw.ids)||!raw.meta||typeof raw.meta!=='object'))throw Error('Invalid Favorite history');
    const store = snapshot(raw);
    const known=new Set(store.ids);
    let changed=false;const touched=[];
    for (const meta of entries) {
      if (!meta?.id||isUnchanged(meta,store.meta[meta.id],known)|| (Number(meta.observationAt)>0&&Math.max(Number(store.meta[meta.id]?.removedAt)||0,Number(store.meta[meta.id]?.lastConfirmedFavoriteAt)||0)>Number(meta.observationAt))) continue;
      changed=true;touched.push(meta.id);
      if (!known.has(meta.id)){store.ids.push(meta.id);known.add(meta.id);}
      const previous = store.meta[meta.id] || {};
      const {observationAt,...card}=meta,at=Number(observationAt)||now;
      store.meta[meta.id] = { ...previous, ...card, tags:meta.tags?.length?meta.tags:(previous.tags||[]),
        tagsObservedAt:meta.tags?.length?at:previous.tagsObservedAt, savedAt: previous.savedAt || at,
        lastConfirmedFavoriteAt: Math.max(Number(previous.lastConfirmedFavoriteAt)||0,at), favoriteMembership: 'current', removedAt: 0, removedReason: '' };
    }
    if(!changed)return;
    const saved = await saveAndVerify(key, store, store.ids);
    if(verify&&touched.some(id=>JSON.stringify(saved.meta?.[id])!==JSON.stringify(store.meta[id])))throw Error("Favorite History metadata readback mismatch; checkpoint retained");
    DS.state.favoriteBots = saved;
    // Membership caches are updated by the storage listener only when IDs change.
    if(!DS.sameFavoriteIdMembership?.(inMemory.ids,saved.ids))DS.state.favoriteBotIdSet=new Set(saved.ids);
  }
  // API-only IDs can have no public metadata. Preserve previous fields and dates.
  async function rememberAccountIds(ids,at,listIds=ids){const run=()=>rememberAccountIdsUnlocked(ids,at,listIds);return navigator.locks?.request?navigator.locks.request('dsq-favorite-history-write-v1',run):run();}
  async function rememberAccountIdsUnlocked(ids,at,listIds){
    const key=DS.FAVORITE_BOTS_KEY||'favoriteBots';const raw=await getStored(key);
    if(raw==null&&DS.state.favoriteBots?.ids?.length)throw Error('Favorite history read unavailable');
    if(raw!=null&&(!Array.isArray(raw.ids)||!raw.meta||typeof raw.meta!=='object'))throw Error('Invalid Favorite history');
    const store=snapshot(raw),known=new Set(store.ids),nativeList=new Set(listIds);let changed=false;
    for(const id of ids){const prior=store.meta[id]||{};if(!known.has(id)){known.add(id);store.ids.push(id);store.meta[id]={...prior,id,savedAt:prior.savedAt||at,favoriteMembership:prior.favoriteMembership||'unknown'};changed=true;}
      // Membership in a collection alone is not a native Favorite check.
      if(nativeList.has(id)&&(prior.favoriteMembership!=='current'||prior.removedAt||prior.removedReason)){store.meta[id]={...prior,id,savedAt:prior.savedAt||at,lastConfirmedFavoriteAt:at,favoriteMembership:'current',removedAt:0,removedReason:''};changed=true;}}
    if(changed){const saved=await saveAndVerify(key,store,store.ids);DS.state.favoriteBots=saved;DS.state.favoriteBotIdSet=new Set(saved.ids);}
  }
  async function syncVisibleFavorites() {
    if (state.autoSyncing || state.busy || state.scanning || !isPage() || setting('trackFavoriteBots') === false) return;
    // Native hearts and IDs are enough to detect a changed page. Extracting
    // every image/description on every 300ms reconciliation is expensive.
    const visible = [...cards()].filter(([,card]) => !unfilled(heartButton(card)));
    const signature = visible.map(([id]) => id).sort().join(',');
    if (!signature) return;
    const store = DS.state.favoriteBots || { ids: [], meta: {} };
    if (signature === state.visibleSignature && state.visibleStore === store) return;
    const known = new Set(store.ids || []);
    const missing = visible.filter(([id]) => !known.has(id) || store.meta?.[id]?.favoriteMembership !== 'current' || !store.meta?.[id]?.tags?.length)
      .map(([id, card]) => cardMeta(card, id)).filter(Boolean);
    state.visibleSignature = signature;
    if (!missing.length) { state.visibleStore = store; return; }
    state.autoSyncing = true;
    try {
      await rememberFavorites(missing);
      state.visibleStore = DS.state.favoriteBots;
    } catch (error) {
      state.visibleSignature = '';
      state.visibleStore = null;
      console.warn('[SpicyChat QoL] Favorites page sync failed', error);
    } finally { state.autoSyncing = false; }
  }
  async function markFormer(ids, reason) {
    if (!ids.length) return;
    const key = DS.FAVORITE_BOTS_KEY || 'favoriteBots';
    const store = snapshot(await getStored(key) || DS.state.favoriteBots);
    for (const id of ids) {
      const old = store.meta[id] || {};
      if (!store.ids.includes(id)) store.ids.push(id);
      store.meta[id] = { ...old, id, favoriteMembership: 'former', removedAt: Date.now(), removedReason: reason, lastConfirmedFavoriteAt: old.lastConfirmedFavoriteAt || Date.now() };
    }
    const saved = await saveAndVerify(key, store, ids);
    DS.state.favoriteBots = saved;
    DS.refreshFastLookupCaches?.();
  }
  async function saveLater(entries,folder=null) {
    if (!DS.copyFavoritesToLater) throw Error('Later migration module is not ready.');
    return DS.copyFavoritesToLater(entries,{folder});
  }
  // Stage only visible, identified bots in the native selection UI. The user
  // chooses and saves a destination in SpicyChat; QoL never clicks a save row.
  DS.reviewFavoriteCollectionSelection=async rawIds=>{
    if(!collectionLayout()||!isPage()||state.busy||state.scanning||nativeSelecting())throw Error('Close any native selection or running scan first.');
    const requested=unique(rawIds||[]),route=location.pathname+location.search;
    if(!requested.length)throw Error('Select bots first.');
    if(typeof DS.chooseFavoriteCollectionAssignmentScope!=='function')throw Error('QoL collection scope is unavailable. Use SpicyChat’s native Select control manually.');
    const scoped=await DS.chooseFavoriteCollectionAssignmentScope(requested);if(!scoped)return;
    if(!collectionLayout()||!isPage()||state.busy||state.scanning||nativeSelecting()||location.pathname+location.search!==route)throw Error('Selection or route changed. Reopen the preview.');
    const ids=scoped.ids,available=cards();
    if(!ids.length||ids.some(id=>!available.get(id)?.matches('[data-testid="SelectableHitCard"]')))throw Error('Only IDs mounted on the current native page can be staged. Use Later for other recovered IDs.');
    if(!confirm(`Open native collection selection for ${ids.length} visible bots? You will choose or create a collection in SpicyChat. Nothing is saved automatically.`))return;
    state.busy=true;
    try{
      setSelecting(false);DS.closeFullFavorites?.();DS.closeLaterFavoritesTab?.();
      const validRoute=()=>isPage()&&location.pathname+location.search===route;
      const wait=async test=>{const end=Date.now()+2500;while(validRoute()&&Date.now()<end){if(test())return true;await sleep(50);}return false;};
      const start=document.querySelector('[data-testid="FavoritesSelectBar-SelectButton"]');
      if(!start?.isConnected||start.disabled)throw Error('Native Select control unavailable.');start.click();
      if(!await wait(()=>nativeSelecting()&&ids.every(id=>cards().get(id)?.getAttribute('aria-checked')==='false')))throw Error('Native selection could not be initialized. Review the page manually.');
      for(const id of ids){const card=cards().get(id);
        if(!validRoute()||card?.getAttribute('aria-checked')!=='false'||card.getAttribute('role')!=='checkbox')throw Error('Selection changed; review the native selection manually.');
        card.click();if(!await wait(()=>cards().get(id)?.getAttribute('aria-checked')==='true'))throw Error('A native checkbox was not confirmed. Review the native selection manually.');
      }
      const actual=[...cards()].filter(([,c])=>c.getAttribute('aria-checked')==='true').map(([id])=>id);
      const set=new Set(actual), count=Number(clean(document.querySelector('[data-testid="FavoritesSelectBar-ResultsRow"]')?.textContent).match(/([\d,]+)\s+selected/i)?.[1]?.replaceAll(',','')||0);
      if(!validRoute()||actual.length!==ids.length||count!==ids.length||ids.some(id=>!set.has(id)))throw Error('Native selection count did not match; nothing was saved.');
      const add=document.querySelector('[data-testid="FavoritesSelectBar-AddButton"]');if(!add?.isConnected||add.disabled)throw Error('Native Add to collection control unavailable.');
      add.click();if(!await wait(()=>!!document.querySelector('[data-testid="SaveToCollectionSheet-Dialog"]')))throw Error('Native picker did not open; use Add to collection manually.');
      DS.setQuickStatus?.('Native collection picker opened. Choose a target or + New collection, then review and save yourself.',true);
    }finally{state.busy=false;historyControls();}
  };
  async function copyNativeSelection(folderTarget=false){
    if(state.busy||!nativeSelecting())return;
    const row=document.querySelector('[data-testid="FavoritesSelectBar-ResultsRow"]');
    const count=Number(clean(row?.textContent).match(/([\d,]+)\s+selected/i)?.[1]?.replaceAll(',','')||0);
    const entries=[...cards()].filter(([,card])=>card.matches('[data-testid="SelectableHitCard"][aria-checked="true"]')).map(([id,card])=>cardMeta(card,id)).filter(Boolean);
    if(!count||entries.length!==count){DS.setQuickStatus?.('Native selection includes unmounted or unverified cards. Copy only a selection fully visible on this page.',true);return;}
    let folder=null;try{if(folderTarget){folder=DS.promptLaterMigrationFolder?.();if(!folder)return;}}catch(e){DS.setQuickStatus?.(e.message,true);return;}
    if(!confirm(`Copy ${count} selected native favorites into Later${folder?' and QoL folder “'+folder+'”':''}? Native collection membership will not change.`))return;
    state.busy=true;try{const r=await saveLater(entries,folder);let historyIssue='';try{await rememberFavorites(entries);}catch{historyIssue=' Favorite History update could not be verified.';}DS.setQuickStatus?.(DS.describeLaterMigration(r)+historyIssue,true);}catch(e){DS.setQuickStatus?.(e.message,true);}finally{state.busy=false;historyControls();}
  }
  function heartButton(card) {
    return card?.querySelector?.('[data-testid="CharacterCardOverlayActions-Favorite"] button, button[aria-label="unfavorite" i], button[aria-label="favorite" i]') || null;
  }
  function unfilled(button) {
    if (!button) return false;
    const aria = (button.getAttribute('aria-label') || '').toLowerCase();
    if (aria === 'favorite' || aria === 'like') {
      const svg = button.querySelector('svg');
      if (svg?.classList.contains('fill-transparent')) return true;
    }
    return button.getAttribute('aria-pressed') === 'false' || button.querySelector('svg.fill-transparent') != null;
  }
  async function nativeUnfavorite(id) {
    // Use native React control. Never guess an undocumented SpicyChat API endpoint.
    const card = cards().get(id);
    const heart = heartButton(card);
    if (!heart || heart.disabled || !heart.isConnected) return { ok: false, reason: 'native Favorite button not available' };
    if (unfilled(heart)) return { ok: false, reason: 'favorite state needs checking' };
    heart.click();
    for (let n = 0; n < 14; n++) {
      await sleep(180);
      const current = cards().get(id);
      const currentHeart = heartButton(current);
      if (currentHeart && unfilled(currentHeart)) return { ok: true };
      if (!current && n >= 3) {
        // Favorites pages typically remove cards immediately; this is evidence,
        // but not an API confirmation. The next complete scan will verify it.
        return { ok: true, tentative: true };
      }
    }
    return { ok: false, reason: 'native unfavorite did not visibly complete' };
  }
  async function runBulk(mode) {
    if (!selected.size || state.busy || !isPage() || nativeSelecting()) return;
    if(collectionLayout()&&['move','unfavorite'].includes(mode))return;
    let folder=null;try{if(mode==='folder'){folder=DS.promptLaterMigrationFolder?.();if(!folder)return;mode='later';}}catch(e){DS.setQuickStatus?.(e.message,true);return;}
    const entries = [...selected.values()];
    const action = mode === 'move' ? 'Add to Later and unfavorite' : mode === 'later' ? 'Add to Later'+(folder?' and QoL folder “'+folder+'”':'') : 'Unfavorite';
    if (!confirm(`${action} ${entries.length} selected bot${entries.length === 1 ? '' : 's'}?`)) return;
    state.busy = true;
    renderBar();
    let added = 0, removed = 0, pending = 0, failed = 0;
    try {
      // Preserve local history before any native mutation.
      if(mode!=='later')await rememberFavorites(entries);
      if (mode === 'later' || mode === 'move') {
        try { const result=await saveLater(entries,folder); added=entries.length;if(result.folderError){DS.setQuickStatus?.(DS.describeLaterMigration(result),true);return;} }
        catch (error) { DS.setQuickStatus?.(`Could not verify Later save: ${error.message}`, true); failed = entries.length; return; }
      }
      if (mode !== 'later') {
        const confirmed = [];
        for (const entry of entries) {
          if (!isPage()) break;
          const result = await nativeUnfavorite(entry.id);
          if (result.ok) {
            if (result.tentative) pending++;
            else { confirmed.push(entry.id); removed++; }
            selected.delete(entry.id);
          } else failed++;
          await sleep(120);
        }
        if (confirmed.length) await markFormer(confirmed, 'bulk-unfavorite');
        // Tentative removals remain Current until a complete scan confirms.
      } else {try{await rememberFavorites(entries);}catch{DS.setQuickStatus?.('Later saved; Favorite History update could not be verified.',true);}entries.forEach(entry => selected.delete(entry.id));}
      DS.setQuickStatus?.(`Later: ${added}; unfavorited: ${removed}; awaiting scan: ${pending}; failed: ${failed}.`, true);
    } catch (error) {
      console.warn('[SpicyChat QoL] Favorites bulk action failed', error);
      DS.setQuickStatus?.(`Favorites action failed: ${error.message || error}`, true);
    } finally {
      state.busy = false;
      if (!selected.size) setSelecting(false);
      else { selectionCards(); renderBar(); }
      DS.bumpDomRevision?.();
      DS.updateQuickPanel?.();
    }
  }

  function nativeCount() {
    // This is the result count for the selected native Chatbots tab, not the
    // number of cards currently mounted. Never use it to guess favorite status
    // after a filtered or incomplete scan.
    const root = document.querySelector('[data-testid="SearchClientCharacterListingBody"],[data-testid="SearchClientCharacterListing"]') || document;
    for (const el of root.querySelectorAll('[data-testid="AppliedFiltersBarView-ResultCount"], [data-testid*="ResultCount"], .ais-Stats-text')) {
      const match = clean(el.textContent).match(/([\d,]+)\s+(?:results?|favorites?|bots?)\b/i);
      if (match) return Number(match[1].replaceAll(',', ''));
    }
    return null;
  }
  function accountFavoriteCount() {
    // Account-wide count is not the same as the searchable Chatbots results.
    // SpicyChat exposes both, and private/unavailable bots can make them differ.
    const element = document.querySelector('[data-testid="FavoriteCharactersCount-Total"]');
    const text = clean(element?.textContent || '');
    const match = text.match(/([\d,]+)\s*\/\s*([\d,]+)\s*favorites?\b/i);
    if (!match) return null;
    const count = Number(match[1].replace(/,/g, ''));
    const limit = Number(match[2].replace(/,/g, ''));
    return Number.isSafeInteger(count) && Number.isSafeInteger(limit) ? { count, limit } : null;
  }
  // Use the same read-only native Favorites bridge as Full Favorites recovery.
  // A response must contain actual UUID IDs. A DOM counter alone cannot prove
  // which favorites were missed. Run only after an explicit scan, not on a timer.
  function validateNativeMembershipReceipt(data){
    const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
    const normalize=rows=>{if(!Array.isArray(rows)||rows.length>150000||rows.some(v=>typeof v!=="string"||!uuid.test(v)))return null;const ids=rows.map(v=>v.toLowerCase());return new Set(ids).size===ids.length?ids:null;};
    if(data?.schemaVersion!==1||!/^[a-f0-9]{64}$/.test(data.accountKey||'')||typeof data.listComplete!=="boolean"||typeof data.membershipComplete!=="boolean"||!Number.isSafeInteger(data.observedAt)||data.observedAt<=0||!Array.isArray(data.collections)||data.collections.length>10000)return null;
    if(data.ok===true&&(!data.listComplete||!data.membershipComplete)||data.collectionListVerified===false&&data.membershipComplete)return null;
    const ids=normalize(data.ids),listIds=normalize(data.listIds);if(!ids||!listIds)return null;
    const union=new Set(listIds),collectionIds=new Set(),verified=[];
    for(const c of data.collections){
      const id=String(c?.id||'').toLowerCase();
      if(!uuid.test(id)||collectionIds.has(id)||!Number.isSafeInteger(c.itemCount)||c.itemCount<0||typeof c.name!=="string")return null;
      collectionIds.add(id);
      if(c.membershipStatus==='verified'||c.membershipStatus==null&&data.membershipComplete){
        const members=normalize(c.ids);if(!members||members.length!==c.itemCount)return null;
        for(const member of members)union.add(member);
        verified.push({id,name:c.name.slice(0,200),itemCount:c.itemCount,ids:members,membershipStatus:'verified'});
      }else if(data.membershipComplete||c.ids!=null)return null;
    }
    if(union.size!==ids.length||ids.some(id=>!union.has(id)))return null;
    if(!ids.length&&!data.listComplete&&!data.membershipComplete&&!verified.length)return null;
    return {schemaVersion:1,accountKey:data.accountKey,observedAt:data.observedAt,ids,listIds,collections:verified,collectionsTotal:data.collectionListVerified===true||data.membershipComplete?data.collections.length:null,collectionListVerified:data.collectionListVerified===true||data.membershipComplete,listComplete:data.listComplete,membershipComplete:data.membershipComplete};
  }
  function readObservedAccountFavorites(collections = false) {
    if (!isPage() || state.cancelScan) return Promise.resolve({ ids: null, reason: 'scan interrupted' });
    if(collections&&DS.sharedRuntimeCapability?.('nativeCollectionRead')!==true)return Promise.resolve({ids:null,reason:'Native collection reads unavailable on this runtime'});
    return new Promise(resolve => {
      const requestId = 'dsfav-count-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2) + (collections ? '-json' : '');
      let settled = false;
      const finish = result => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        window.removeEventListener('ds-qol-favorites-account-response-v1', receive);
        resolve(result);
      };
      const receive = event => {
        let data;try{data=typeof event?.detail==='string'?JSON.parse(event.detail):event?.detail;}catch{return;}
        if (data?.requestId !== requestId) return;
        if(collections){
          const native=validateNativeMembershipReceipt(data);
          if(!native){finish({ids:null,reason:data.status||'invalid native collection receipt'});return;}
          finish({ids:native.ids,native,reason:native.listComplete&&native.membershipComplete?'':data.status||'partial native observation',observedAt:native.observedAt});return;
        }
        if(data.ok!==true||!Array.isArray(data.ids)){finish({ids:null,reason:data.status||'account response not available'});return;}
        const normalized = data.ids.map(id => String(id || '').toLowerCase());
        const ids = unique(normalized.filter(safeId));
        if (ids.length !== normalized.length || ids.some(id => !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(id))) {
          finish({ ids: null, reason: 'incomplete account ID response' });
        } else finish({ ids, reason: data.ok===true?'':data.status||'list incomplete', observedAt: Number(data.observedAt || 0) || null, native:collections?data:null });
      };
      const timer = setTimeout(() => finish({ ids: null, reason: 'authenticated account snapshot unavailable (timeout)' }), collections?95000:2200);
      window.addEventListener('ds-qol-favorites-account-response-v1', receive);
      window.DSCardTokenBridgeLoader?.ensure?.();
      const detail={requestId,action:collections?'read-collections':'read'};
      window.dispatchEvent(new CustomEvent('ds-qol-favorites-account-request-v1', { detail: collections?JSON.stringify(detail):detail }));
    });
  }
  async function persistNativeMembership(native, listingIds=null, listingScope=''){
    const ids=unique(native.ids||[]), previous=await getStored('dsFavoritesNativeMembershipV1'), partial=await getStored('dsFavoritesNativeMembershipPartialV1');
    const prior=[previous,partial].filter(s=>s?.accountKey===native.accountKey).sort((a,b)=>Number(b.listingObservedAt||0)-Number(a.listingObservedAt||0))[0];
    const priorListing=Array.isArray(prior?.verifiedListingIds)?prior.verifiedListingIds:[];
    const sameScope=listingIds!==null&&listingScope==='';
    const verifiedListingIds=sameScope?unique(listingIds):priorListing;
    const listingObservedAt=sameScope?Date.now():prior?.listingObservedAt||0;
    const apiSet=new Set(ids),outsideApi=verifiedListingIds.filter(id=>!apiSet.has(id)).length;
    // Do not overwrite a more useful verified list with a failed/partial read.
    const result={version:1,accountKey:native.accountKey,observedAt:native.observedAt,ids,listIds:native.listIds,collections:native.collections,
      listComplete:native.listComplete===true,membershipComplete:native.membershipComplete===true,collectionsTotal:native.collectionListVerified===true||native.membershipComplete?native.collectionsTotal??native.collections.length:null,collectionListVerified:native.collectionListVerified===true||native.membershipComplete,listingOutsideApi:outsideApi,verifiedListingIds,listingObservedAt};
    const current=new Set([...ids,...verifiedListingIds]);
    const retained=unique([previous,partial].filter(s=>s?.accountKey===native.accountKey).flatMap(s=>[...(s.ids||[]),...(s.retainedIds||[]),...(s.verifiedListingIds||[])])).filter(id=>!current.has(id));
    if(retained.length+current.size>300000)throw Error('Native observation recovery exceeds local safety bound; previous snapshots retained.');
    result.retainedIds=retained;
    const key=result.membershipComplete?'dsFavoritesNativeMembershipV1':'dsFavoritesNativeMembershipPartialV1';
    if(await DS.storageSet?.({[key]:result},{immediate:true})!==true)throw Error('Native membership snapshot could not be saved');
    // A legacy history write must not discard a successful native observation.
    try{if(ids.length)await rememberAccountIds(ids,native.observedAt,native.listIds);}catch(e){console.warn('[QoL] Native observation saved; Favorite History update deferred',e?.message);}
    return result;
  }
  async function scanAccountOnly(){
    if(state.scanning||state.cleanupRunning||!scanEnabled()||document.hidden)return;
    state.scanning=true;state.cancelScan=false;DS.state.favoriteNativeScanActive=true;
    const ownButton=document.getElementById('ds-favorites-account-scan');if(ownButton)ownButton.disabled=true;
    const scanButton=document.getElementById('ds-favorites-scan');if(scanButton)scanButton.textContent='Cancel scan';
    setScanStatus('Reading native Favorites and collections…',true);
    try{
      const result=await readObservedAccountFavorites(true);
      if(state.cancelScan||!isPage())return;
      if(!result.native)throw Error(result.reason||'Native account membership unavailable');
      const saved=await persistNativeMembership(result.native);
      setScanStatus(`Native account API: ${saved.ids.length} unique IDs · ${saved.collections.length}/${saved.collectionsTotal??'unknown'} collections verified · ${saved.listComplete?'API pagination ended':'API list incomplete: '+result.reason}${saved.listingOutsideApi?' · '+saved.listingOutsideApi+' previously verified listing IDs outside API coverage':''} · QoL saved ${DS.state.favoriteBots?.ids?.length||0}. No IDs removed.`,true);
    }catch(e){setScanStatus('Native account read stopped: '+e.message+' · saved history retained.',true);}
    finally{state.scanning=false;DS.state.favoriteNativeScanActive=false;if(scanButton)scanButton.textContent='Scan Favorites';historyControls();}
  }
  function countComparison(listing, account, accountIds, listedIds, snapshotIsCurrent = false) {
    const local = Number(DS.state.favoriteBots?.ids?.length || 0);
    let label = ` · QoL saved ${local}`;
    if (accountIds) {
      const accountSet = new Set(accountIds);
      const absent = listedIds && [...accountSet].filter(id => !listedIds.has(id)).length;
      const count = accountIds.length;
      label = ` · Account observed ${count}${account?.limit ? `/${account.limit}` : ''}${label}`;
      if (listedIds) label += snapshotIsCurrent
        ? ` · ${absent} observed account IDs absent from listing`
        : ` · ${absent} IDs absent from listing in older snapshot (not verified)`;
      if (account && account.count !== count) label += ' · native count differs; verify again';
    } else if (account) {
      label = ` · Native account counter ${account.count}/${account.limit}${label} · account IDs not verified`;
    } else {
      label += ' · account membership unavailable';
    }
    return label;
  }
  function unfilteredFavorites() {
    const root = document.querySelector('[data-testid="SearchClientCharacterListingBody"],[data-testid="SearchClientCharacterListing"]') || document;
    if(nativeSelecting())return false;
    if(root.querySelector('[data-testid^="FavoriteChatFilter-Option-"] input:checked,[data-testid^="FeaturesCapabilityGate-Option-"] input:checked,input[data-testid^="FavoriteChatFilter-Option-"]:checked,input[data-testid^="FeaturesCapabilityGate-Option-"]:checked'))return false;
    const search = root.querySelector('input[placeholder*="Dive into" i],input[placeholder*="start searching" i],input[type="search"]');
    if (search?.value?.trim()) return false;
    if (root.querySelector('[data-testid="NsfwToggle-Input"]')?.checked === false) return false;
    if (root.querySelector('[data-testid^="AppliedFilterChipItem-"]')) return false;
    if (root.querySelector('[data-testid^="TagsCapabilityGate-Option-"] input:checked,input[data-testid^="TagsCapabilityGate-Option-"]:checked')) return false;
    if (root.querySelector('[data-testid="tab-chatbots"]')?.getAttribute('aria-selected') === 'false') return false;
    return true;
  }
  function loading() {
    const root = document.querySelector('[data-testid="SearchClientCharacterListingBody"],[data-testid="SearchClientCharacterListing"]') || document;
    return !!root.querySelector('[aria-busy="true"], [data-testid*="Loading"], [data-testid*="Spinner"]:not([data-testid="ListingSpinnerTarget"])');
  }
  // QoL may add its own numbered page buttons. Use SpicyChat's native
  // pagination only, since the QoL clones can reload the whole tab.
  function nativePagination() {
    const scope=document.querySelector('[data-testid="FavoritesListingBoundary"]')||document;
    const next = scope.querySelector('button[aria-label="next-page"]');
    const parent = next?.parentElement;
    if (!parent || !parent.querySelector('button[aria-label="previous-page"]')) {const count=nativeCount();return collectionLayout()&&!loading()&&count!==null&&count<=48&&cards().size===count?{page:1,next:null,parent:null,first:null,previous:null}:null;}
    const numbered = [...parent.querySelectorAll('button[aria-label^="page-"]:not([data-ds-pagination-qol="1"])')];
    const current = numbered.find(b => /^page-\d+$/.test(b.getAttribute('aria-label') || '') &&
      (b.getAttribute('aria-current') === 'page' || b.classList.contains('bg-blue-10')));
    const page = Number(current?.getAttribute('aria-label')?.slice(5)) || 0;
    return { next, parent, page, first: numbered.find(b => b.getAttribute('aria-label') === 'page-1'), previous: parent.querySelector('button[aria-label="previous-page"]') };
  }
  function currentPage() { return nativePagination()?.page || 0; }
  function pageSignature() {
    return [...cards().keys()].sort().join(',');
  }
  async function waitForPageChange(previousPage, previousSignature) {
    // Wait until both the native paginator AND the data have changed.
    // A page-number change alone can precede the React card update.
    const deadline = Date.now() + 12000;
    let stable = 0, lastSignature = '', lastPage = 0;
    while (Date.now() < deadline && !state.cancelScan && isPage()) {
      const page = currentPage();
      // A native page still displaying its old page number cannot have completed.
      // Avoid querying and sorting every card while the paginator has not moved.
      const ready = page && page !== previousPage && !loading();
      const signature = ready ? pageSignature() : '';
      if (ready && signature && signature !== previousSignature) {
        if(signature===lastSignature&&page===lastPage)stable++;else stable=1;
        lastSignature=signature;lastPage=page;
        if (stable >= 2) return page;
      } else {stable=0;lastSignature='';lastPage=0;}
      await sleep(120);
    }
    return 0;
  }
  function scanStatusLabel(message) {
    const value = String(message || '');
    // Preserve independent native listing, account membership and local
    // history counts; a shortened summary previously hid the useful detail.
    return value;
  }
  function setScanStatus(message, announce = false) {
    state.status = message;
    const label = document.getElementById('ds-favorites-scan-status');
    if (label) { label.textContent = scanStatusLabel(message); label.title = message; }
    if (announce) DS.setQuickStatus?.(message, true);
  }
  async function scanFavorites(){
    if(navigator.locks?.request&&DS.sharedRuntimeCapability?.("favoritesScanJournal")===true)return navigator.locks.request('dsq-favorite-scan-journal-v1',{ifAvailable:true},lock=>lock?scanFavoritesUnlocked():setScanStatus('Another Favorites scan is running.',true));
    return scanFavoritesUnlocked();
  }
  async function scanFavoritesUnlocked() {
    if (state.scanning || state.cleanupRunning || !scanEnabled() || document.visibilityState === 'hidden') return;
    const initialCollection=collectionRoute(),era=collectionLayout();
    const routeMatches=()=>isPage()&&collectionRoute()===initialCollection&&!nativeSelecting()&&!DS.isLaterFavoritesTabActive?.()&&!DS.isFullFavoritesActive?.();
    state.scanning = true;
    DS.state.favoriteNativeScanActive = true;
    state.cancelScan = false;
    const button = document.getElementById('ds-favorites-scan');
    if (button) button.textContent = 'Cancel scan';
    const entries = new Map();
    const visited = new Set();
    let duplicateCards=0, unfilledCards=0, missingMetadata=0;
    const pendingMetadata = new Map();
    let lastCheckpointAt=Date.now(), checkpointPages=0;
    let journalScope=null,journalScan=null,journalUsed=false,journalFailed=false,historyCommitted=false;
    const flushMetadata=async()=>{
      if(!pendingMetadata.size)return;const batch=[...pendingMetadata.values()];
      if(journalScope&&!journalFailed){
        if(await journalIdentity()!==journalScope)throw Error('Account changed; saved checkpoints retained');
        const reply=await journalRequest(journalScope,'append',{scan:journalScan,rows:batch});
        if(reply?.ok&&reply.count===batch.length)journalUsed=true;
        else journalFailed=true;
      }
      if(!journalScope||journalFailed){
        if(journalScope&&await journalIdentity()!==journalScope)throw Error('Account changed; checkpoint retained');
        await rememberFavorites(journalUsed?[...entries.values()]:batch,{verify:!!journalScope});
        journalUsed=false;
      }
      pendingMetadata.clear();lastCheckpointAt=Date.now();checkpointPages=0;
    };
    const commitHistory=async()=>{
      if(historyCommitted)return;
      await flushMetadata();
      if(journalScope){
        if(await journalIdentity()!==journalScope)throw Error('Account changed; checkpoint retained');
        if(journalUsed||journalFailed)await rememberFavorites([...entries.values()],{verify:true});
        // Clear only after the normal history merge confirms. On any failure
        // the user can recover historical observations without re-favoriting.
        await journalRequest(journalScope,'clear',{scan:journalScan});
      }
      historyCommitted=true;
    };
    let complete = false, expected = null, stopReason = '';
    let initialResultCount = null, initialAccount = null;
    let scanStartedAt = 0;
    let accountVerified = false, scanOutcome = 'completed';
    const scanToken = DS.isDiagnosticTraceActive?.('normal') ? DS.diagOperationStart?.(
      'favorites', 'scan-native-favorites-pages', {
        trigger: 'user-click', reason: 'verify-native-listing-membership',
        phase: 'pagination-and-checkpoint', parentOperationId: ''
      }) : null;
    try {
      if (!unfilteredFavorites()) {
        throw new Error('Clear native filters and turn on NSFW before scanning all favorites.');
      }
      let paginator = nativePagination();
      if (!paginator) throw new Error('Native Favorites pagination was not found. No scan was saved.');
      // Always start from the beginning so scanning from page 2+ cannot
      // accidentally omit the first page.
      for (let rewind = 0; paginator.page > 1 && rewind < 240; rewind++) {
        const prevPage = paginator.page;
        const signature = pageSignature();
        const toFirst = paginator.first && !paginator.first.disabled ? paginator.first : paginator.previous;
        if (!toFirst || toFirst.disabled) throw new Error('Could not return to the first page.');
        toFirst.click();
        const now = await waitForPageChange(prevPage, signature);
        if (!routeMatches()||!now || now >= prevPage) throw new Error('Favorites did not switch to an earlier page, or scope changed.');
        paginator = nativePagination();
        if (!paginator) throw new Error('Native page controls disappeared.');
      }
      if (paginator.page !== 1) throw new Error('Could not confirm page 1.');
      scanStartedAt = Date.now();
      journalScope=await journalIdentity();
      if(journalScope){const ready=await journalRequest(journalScope,'ready');if(ready?.ok&&ready.count<99700)journalScan=crypto.randomUUID();else journalScope=null;}
      initialResultCount = nativeCount();
      initialAccount = accountFavoriteCount();
      // A scan can span many page switches. Never classify missing IDs as
      // former when filters, backend page caps, or interrupted loading exist.
      for (let step = 0; step < 1000 && !state.cancelScan && routeMatches(); step++) {
        if(!unfilteredFavorites()){stopReason='native filters or selection changed';break;}
        paginator = nativePagination();
        if (!paginator?.page) { stopReason = 'pagination disappeared'; break; }
        const page = paginator.page;
        if (visited.has(page)) { stopReason = `page ${page} repeated`; break; }
        if (loading()) { const until=Date.now()+12000;while(loading()&&Date.now()<until&&routeMatches()&&!state.cancelScan)await sleep(180);if(loading()||!routeMatches()||state.cancelScan){stopReason='native listing did not settle';break;} }
        const currentCards = cards();
        if (!currentCards.size && nativeCount() !== 0) { stopReason = `page ${page} had no cards`; break; }
        const newlySeen = [];
        for (const [id, card] of currentCards) {
          if (unfilled(heartButton(card))) {unfilledCards++;continue;}
          const meta = cardMeta(card, id);
          if (!meta) {missingMetadata++;continue;}
          meta.observationAt=Date.now();
          if (!entries.has(id)) newlySeen.push(meta);else duplicateCards++;
          entries.set(id, meta);
        }
        visited.add(page);
        const count = nativeCount();
        if (count !== null && (expected === null || count > expected)) expected = count;
        setScanStatus(`Scanning page ${page} · ${entries.size}${expected === null ? '' : ` / ${expected}`} listed${initialAccount ? ` · account ${initialAccount.count}` : ''}`);
        // Bound unsaved observations to six pages or 15 seconds. Flush on
        // normal completion/cancel too; an abrupt browser kill can require a rescan.
        for(const meta of newlySeen)pendingMetadata.set(meta.id,meta);
        checkpointPages++;
        if(checkpointPages>=6||Date.now()-lastCheckpointAt>=15000)await flushMetadata();
        if (expected !== null && entries.size === expected && unfilteredFavorites()) { complete = true; break; }
        if (expected !== null && entries.size > expected) { stopReason = 'more unique cards than the reported result count'; break; }
        if (state.cancelScan) break;
        if (!paginator.next || paginator.next.disabled) {
          stopReason = `native pagination ended at page ${page}`;
          break;
        }
        const signature = pageSignature();
        paginator.next.click();
        const changed = await waitForPageChange(page, signature);
        if (!changed) { stopReason = `page ${page + 1} did not finish loading`; break; }
        if (changed !== page+1) { stopReason = `pagination jumped from ${page} to ${changed}`; break; }
      }
      // Listing completeness and account completeness are separate checks.
      // A successful listing scan can contain fewer bots than the account-wide
      // counter. Do not classify the difference as removed or unavailable.
      const finalResultCount = nativeCount();
      const finalAccount = accountFavoriteCount();
      const listingStable = expected !== null && finalResultCount === expected &&
        (initialResultCount === null || initialResultCount === expected);
      const accountStable = !!initialAccount && !!finalAccount &&
        initialAccount.count === finalAccount.count && initialAccount.limit === finalAccount.limit;
      if (!listingStable) {
        complete = false;
        stopReason = 'SpicyChat listing count changed during scan';
      }
      const listingVerified = complete && !state.cancelScan && routeMatches() && unfilteredFavorites() && entries.size === expected;
      // Snapshot membership is optional: a missing native counter or bridge
      // must never turn a complete listing into an apparent failure.
      await commitHistory();
      if(era&&!state.cancelScan&&routeMatches())setScanStatus('Reading account Favorites and collections…');
      const accountSnapshot = !state.cancelScan&&routeMatches()&&(era||listingVerified)
        ? await readObservedAccountFavorites(era)
        : { ids: null, reason: 'listing incomplete or stopped' };
      const native=accountSnapshot.native;
      const accountIds = accountSnapshot.ids;
      const observedSet=new Set(accountIds||[]);
      const listingOutsideApi=era&&listingVerified&&accountIds?[...entries.keys()].filter(id=>!observedSet.has(id)).length:null;
      // A native API snapshot is independent of the current collection/list.
      // Preserve IDs even if their public cards are missing. Never prune history.
      if(era&&native&&routeMatches()&&!state.cancelScan){
        await persistNativeMembership(native,listingVerified?[...entries.keys()]:null,initialCollection);
      }
      const listedIds = listingVerified ? new Set(entries.keys()) : null;
      const currentAccountSnapshot = !!accountIds && Number(accountSnapshot.observedAt || 0) >= scanStartedAt;
      const accountMembershipMatches = !!listedIds && currentAccountSnapshot && accountIds.length === entries.size &&
        accountIds.every(id => listedIds.has(id));
      // Native count stability + exact authenticated membership are required
      // before any subsequent cleanup uses accountVerified.
      accountVerified = !era && !initialCollection && listingVerified && accountStable && accountMembershipMatches &&
        finalAccount.count === entries.size;
      // A verified searchable listing is useful for Later actions, but it is
      // NOT proof that absent account-wide favorites were removed.
      if (listingVerified && !initialCollection) {
        await DS.storageSet?.({ [SCAN_STATE_KEY]: {
          scope:era?'native-unsorted':'legacy-all',
          lastCompleteAt: Date.now(), count: entries.size, pages: visited.size,
          ids: [...entries.keys()], listingCount: expected, listingVerified: true,
          accountCount: accountIds?.length ?? finalAccount?.count ?? null,
          accountLimit: finalAccount?.limit ?? null,
          accountSource: native?'native-collections-api':accountIds ? 'authenticated-native-observation' : finalAccount ? 'native-counter' : 'unavailable',
          collectionMembershipRead:native?.membershipComplete===true,listingOutsideApi,accountKey:native?.accountKey||null,
          accountMembershipVerified: !era && currentAccountSnapshot && (!finalAccount || finalAccount.count === accountIds.length),
          accountVerified
        } }, { immediate: true });
        // Reconcile pending native unfavorites only when the full ACCOUNT is
        // verified. Missing entries in a restricted listing are ambiguous.
        if (accountVerified && state.cleanupJob?.pending?.length) {
          const stillCurrent = new Set(entries.keys());
          const confirmed = state.cleanupJob.pending.filter(id => !stillCurrent.has(id));
          if (confirmed.length) await markFormer(confirmed, 'later-cleanup-verified');
          state.cleanupJob.confirmed = unique([...(state.cleanupJob.confirmed || []), ...confirmed]);
          // Any attempted bot still present after a verified complete scan
          // remains eligible for a later native retry.
          state.cleanupJob.pending = [];
          await storeCleanupJob();
        }
      }
      const description = listingVerified ? 'Listing checked' : state.cancelScan ? 'Stopped' : 'Partial';
      const detail = listingVerified
        ? (era?(native?` · ${native.collections.length}/${native.collectionsTotal??'unknown'} native collections verified${native.listComplete?'':' · API pagination incomplete: '+accountSnapshot.reason}${listingOutsideApi?` · ${listingOutsideApi} listing IDs not returned by account API`:''} · API coverage beyond returned IDs unknown`:` · native account read incomplete (${accountSnapshot.reason||'unknown'}); historical IDs retained`):accountVerified ? ' · account membership agrees' : ` · no automatic removal${accountSnapshot.reason ? ` (${accountSnapshot.reason})` : ''}`)
        : ` · ${stopReason || 'not all pages were verified'}${expected!==null&&expected>entries.size?` · ${expected-entries.size} listing IDs not seen`:''}${duplicateCards?` · ${duplicateCards} repeated IDs`:''}${unfilledCards?` · ${unfilledCards} cards with unfilled favorite state`:''}${missingMetadata?` · ${missingMetadata} cards without metadata`:''}${accountIds?` · ${accountIds.filter(id=>!entries.has(id)).length} account IDs not seen in this partial scan`:''} · saved IDs retained`;
      setScanStatus(`${description}: ${entries.size}${expected === null ? '' : `/${expected}`} favorites across ${visited.size} page${visited.size === 1 ? '' : 's'}${countComparison(expected, finalAccount, accountIds, listedIds, currentAccountSnapshot)}${detail}.`, true);
    } catch (error) {
      scanOutcome = state.cancelScan ? 'cancelled' : 'failed';
      DS.diagError?.('favorites', 'scan-native-favorites-pages', error, { phase: 'pagination-and-checkpoint', parentOperationId: scanToken?.id || '' });
      setScanStatus(`Favorites scan stopped: ${error?.message || error}`, true);
    } finally {
      try{await commitHistory();}catch(e){scanOutcome='failed';setScanStatus('Favorites checkpoint could not be committed: '+e.message+' · recover saved scan checkpoints from Favorites.',true);}
      if (scanToken) DS.diagOperationEnd?.(scanToken, {
        outcome: scanOutcome === 'completed' && !complete ? 'partial' : scanOutcome,
        counts: { scanned: entries.size, changed: entries.size, skipped: 0 },
        meta: { pagesVisited: visited.size, duplicateCards, unfilledCards, missingMetadata, listingVerified: complete && !state.cancelScan,
          accountMembershipVerified: accountVerified,
          accountStatus: accountVerified ? 'verified' : era?'collection-era-see-scan-status':'unavailable-or-unverified' }
      });
      state.scanning = false;
      DS.state.favoriteNativeScanActive = false;
      DS.state.favoriteImportRevision = -1; // Refresh visible metadata once after scan.
      if (button) button.textContent = 'Scan Favorites';
      // Preserve the user's current scroll position; don't force scrolling.
    }
  }
  function historyControls() {
    if (!isPage()) {
      document.getElementById('ds-favorites-manager-tools')?.remove();
      return;
    }
    if (!scanEnabled() && !state.cleanupJob && !nativeSelecting()) {
      document.getElementById('ds-favorites-manager-tools')?.remove();
      return;
    }
    const heading = [...document.querySelectorAll('h1,h2,h3')]
      .find(el => /^(?:favorites|favorite bots|favorite chatbots)$/i.test(clean(el.textContent)));
    const target = heading || document.getElementById('ds-favorite-history-button-wrap');
    if (!target?.parentElement) return;
    let host = document.getElementById('ds-favorites-manager-tools');
    if (!host) {
      host = document.createElement('div'); host.id = 'ds-favorites-manager-tools'; host.dataset.dsOwned = '1';
      host.style.cssText = 'display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin:8px 0;';
    }
    let nativeCopy=document.getElementById('ds-favorites-native-copy'),nativeFolder=document.getElementById('ds-favorites-native-folder');
    if(collectionLayout()&&nativeSelecting()&&!DS.isLaterFavoritesTabActive?.()&&!DS.isFullFavoritesActive?.()){
      if(!nativeCopy){nativeCopy=button('Copy native selection to Later','native-copy',()=>void copyNativeSelection());nativeCopy.id='ds-favorites-native-copy';host.append(nativeCopy);}
      if(!nativeFolder){nativeFolder=button('Copy selection to Later + QoL folder…','native-folder',()=>void copyNativeSelection(true));nativeFolder.id='ds-favorites-native-folder';host.append(nativeFolder);}
      nativeCopy.disabled=nativeFolder.disabled=state.busy;
    }else{nativeCopy?.remove();nativeFolder?.remove();}
    let scan = document.getElementById('ds-favorites-scan');
    let scanStatus = document.getElementById('ds-favorites-scan-status');
    if (scanEnabled()) {
      if (!scan) { scan = button('Scan Favorites','scan',() => {if(state.scanning){state.cancelScan=true;window.dispatchEvent(new CustomEvent('ds-qol-favorites-account-request-v1',{detail:JSON.stringify({requestId:'dsfav-stop-'+Date.now(),action:'stop-collection-read'})}));}else void scanFavorites();}); scan.id = 'ds-favorites-scan'; host.append(scan); }
      if (!scanStatus) { scanStatus = document.createElement('span'); scanStatus.id = 'ds-favorites-scan-status'; host.append(scanStatus); }
      const label=scanStatusLabel(state.status);if(scanStatus.textContent!==label)scanStatus.textContent=label;
      if(scanStatus.title!==state.status)scanStatus.title=state.status;
    } else { scan?.remove(); scanStatus?.remove(); }
    let recoverJournal=document.getElementById('ds-favorites-recover-checkpoint');
    if(scanEnabled()&&DS.sharedRuntimeCapability?.("favoritesScanJournal")===true&&navigator.locks?.request){if(!recoverJournal){recoverJournal=button('Recover scan checkpoint','recover-scan-checkpoint',()=>void recoverScanJournal());recoverJournal.id='ds-favorites-recover-checkpoint';recoverJournal.title='Recover locally staged metadata from interrupted scans; no native requests';host.append(recoverJournal);}recoverJournal.disabled=state.scanning||state.busy||state.cleanupRunning;}else recoverJournal?.remove();
    let accountScan=document.getElementById('ds-favorites-account-scan');
    if(scanEnabled()&&collectionLayout()){if(!accountScan){accountScan=button('Scan account & collections','account-scan',()=>void scanAccountOnly());accountScan.id='ds-favorites-account-scan';host.append(accountScan);}accountScan.disabled=state.scanning||state.cleanupRunning;}else accountScan?.remove();
    let start = document.getElementById('ds-favorites-cleanup-start');
    let clear = document.getElementById('ds-favorites-cleanup-clear');
    let retry = document.getElementById('ds-favorites-cleanup-retry');
    let status = document.getElementById('ds-favorites-cleanup-status');
    if (state.cleanupJob?.ids?.length && !collectionLayout()) {
      if (!start) { start = document.createElement('button'); start.type = 'button'; start.dataset.action = 'cleanup'; start.addEventListener('click', event => { event.preventDefault(); event.stopPropagation(); if (state.cleanupRunning) { state.cleanupStop = true; DS.stopFavoriteApiCleanupJob?.(); } else void runCleanupJob(); }); start.id = 'ds-favorites-cleanup-start'; host.append(start); }
      if (!clear) { clear = button('Clear cleanup queue', 'clear-cleanup', clearCleanupJob); clear.id = 'ds-favorites-cleanup-clear'; host.append(clear); }
      if (!retry) { retry = button('Retry unresolved', 'retry-cleanup', async () => { if (state.cleanupRunning || !state.cleanupJob) return; state.cleanupJob.skipped = []; state.cleanupJob.notFound = []; await storeCleanupJob(); state.cleanupStatus = ''; historyControls(); }); retry.id = 'ds-favorites-cleanup-retry'; host.append(retry); }
      if (!status) { status = document.createElement('span'); status.id = 'ds-favorites-cleanup-status'; host.append(status); }
      const count = cleanupCounts();
      const finished = count.total > 0 && count.confirmed === count.total && !count.pending && !count.skipped && !count.notFound;
      start.textContent = state.cleanupRunning ? 'Stop after current bot' : finished ? 'Cleanup complete' : count.remaining ? `Unfavorite Later overlap (${count.remaining})` : 'Awaiting verification';
      start.disabled = !state.cleanupRunning && !count.remaining;
      clear.textContent = finished ? 'Dismiss finished queue' : 'Clear cleanup queue';
      clear.disabled = state.cleanupRunning;
      retry.textContent = `Retry unresolved (${count.skipped + count.notFound})`;
      retry.disabled = state.cleanupRunning || !(count.skipped + count.notFound);
      status.textContent = state.cleanupStatus || (finished
        ? `Complete: ${count.confirmed}/${count.total} favorites unfavorited.`
        : `${count.confirmed} verified · ${count.pending} awaiting scan · ${count.notFound} not found · ${count.remaining} to process · ${count.skipped} failed`);
    } else { start?.remove(); clear?.remove(); retry?.remove(); status?.remove(); }
    if (target.nextElementSibling !== host) target.after(host);
  }
  function handleCardClick(event) {
    if (!(event.target instanceof Element)) return;
    // Handle the launcher before cards, and at the document level: native
    // React rerenders may replace the element while leaving its ID intact.
    if (event.target.closest(`#${LAUNCHER}`)) {
      if (!isEnabled() || state.busy) return;
      event.preventDefault(); event.stopPropagation(); event.stopImmediatePropagation();
      setSelecting(!state.active);
      return;
    }
    // Card gestures are handled by the early window-capture guard.
  }
  function resolveSelectionCard(target) {
    if (!(target instanceof Element) || target.closest(`#${BAR},#ds-favorites-manager-tools,#ds-qol-panel,[data-ds-owned="1"]`)) return null;
    const card = target.closest('[data-testid="SelectableHitCard"]')||target.closest('[data-testid="CharacterCard"],[data-testid="ChatbotCard"],[data-testid="BotCard"],div.relative.group');
    if (!card || !cardId(card)) return null;
    const control = target.closest('button,input,textarea,select,[role="button"],a[href]');
    if (control && control !== card && !(control.matches('a[href]') && idFrom(control.href) && !control.closest('[data-testid*="OverlayActions"],[aria-label="character-info"],[data-testid*="InfoLink"]'))) return null;
    return { id: cardId(card), card };
  }
  function selectFavoriteCard(entry) {
    if (selected.has(entry.id)) selected.delete(entry.id);
    else { const meta = cardMeta(entry.card, entry.id); if (meta) selected.set(entry.id, meta); }
    selectionCards(); renderBar();
  }
  function cleanup() {
    setSelecting(false);
    if (document.getElementById(LAUNCHER)?.dataset.dsFavBulk === '1') document.getElementById(LAUNCHER)?.remove();
    document.getElementById('ds-favorites-manager-tools')?.remove();
    const host = document.getElementById(HOST);
    if (host && !host.childElementCount) host.remove();
    state.visibleSignature = '';
    state.cleanupStop = true;
    state.cleanupLoaded = false;
    if (!state.cleanupRunning) state.cleanupJob = null;
    state.observer?.disconnect(); state.observer = null; state.observerRoot = null;
    clearTimeout(state.refreshTimer); state.refreshTimer = null;clearTimeout(passiveRefreshTimer);passiveRefreshTimer=null;
  }
  let passiveRefreshTimer=null;
  function schedulePassiveRefresh(){
    if(passiveRefreshTimer!==null)return;
    passiveRefreshTimer=setTimeout(()=>{passiveRefreshTimer=null;if(isPage()){renderLauncher();historyControls();if(state.active)selectionCards();void syncVisibleFavorites();}},350);
  }
  function refresh() {
    if (!isPage()) { if (state.observer || state.active || document.getElementById(LAUNCHER)) cleanup(); return; }
    css();
    const route=collectionRoute();if(state.collectionRoute!==route){state.collectionRoute=route;if(state.active)setSelecting(false);if(state.scanning)state.cancelScan=true;}
    if (isEnabled()) { renderLauncher(); if (state.active) { selectionCards(); renderBar(); } }
    else { if (state.active) setSelecting(false); renderLauncher(); }
    historyControls();
    DS.refreshFavoritesLaterTab?.();
    void loadCleanupJob();
    if (!DS.isLaterFavoritesTabActive?.()) void syncVisibleFavorites();
    const root = document.querySelector('[data-testid="ChatbotFavoritePage"],[data-testid="SearchClientCharacterListingBody"],[data-testid="SearchClientCharacterListing"]') || document.body;
    if (state.observer && state.observerRoot !== root) { state.observer.disconnect(); state.observer = null; }
    if (!state.observer) {
      if (!root) return;
      state.observer = new MutationObserver(mutations => {
        // NodeLists are iterable; avoid allocating an array for every native
        // mutation batch while large Favorites listings are mounting.
        let nativeAddition = false;
        for (const mutation of mutations) {
          if(mutation.type==="attributes"&&mutation.target.matches?.('[data-testid="FavoriteCollectionsPanelSection-Collection-Button"],[data-testid="FavoriteCollectionsPanelSection-AllFavorites-Button"]')){nativeAddition=true;break;}
          for (const node of mutation.addedNodes) {
            if (node instanceof Element && !node.closest?.('[data-ds-owned="1"],#ds-favorites-collection-manager,#ds-favorites-full-panel')) {
              nativeAddition = true;
              break;
            }
          }
          if (nativeAddition) break;
        }
        if (!nativeAddition) return;
        schedulePassiveRefresh();
      });
      state.observerRoot = root;
      state.observer.observe(root, { childList: true, subtree: true, attributes:true,attributeFilter:["aria-selected"] });
    }
  }
  document.addEventListener('click', handleCardClick, true);
  window.addEventListener('popstate', () => setTimeout(refresh, 150));
  document.addEventListener('click', e => { if (isPage()&&e.target.closest?.('a[href], [data-testid="FavoriteCollectionsPanelSection-Collection-Button"], [data-testid="FavoriteCollectionsPanelSection-AllFavorites-Button"]')) schedulePassiveRefresh(); }, true);
  // Called by the existing Favorites lifecycle (no permanent polling on other pages).
  DS.refreshFavoritesBulkManager = refresh;
  DS.cancelObsoleteFavoriteSelection = () => { if (!isPage() && (state.active || state.observer)) cleanup(); };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', refresh, { once: true });
  else refresh();
})();
}
