if (!window.__DSQ_TAB_GATE__?.paused) {
(() => {
  "use strict";

  const DS = window.DragonScriptQoL;
  if (!DS) return;

  let bulkMode = false;
  let selectedKeys = new Set();
  let folderFilter = "all";
  let folderDialog = null;
  let folderSaving = false;

  function clean(value) {
    return String(value || "").replace(/\s+/g, " ").trim();
  }

  function unique(values) {
    return [...new Set((values || []).map(clean).filter(Boolean))];
  }

  function normalizeConversationKey(href) {
    try {
      const url = new URL(href, location.origin);
      const path = DS.normalizedRoutePath?.(url.pathname) || url.pathname.replace(/^\/[a-z]{2}(?=\/chat\/)/i, "").replace(/\/+$/, "");
      if (url.origin !== location.origin || !/^\/chat\/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(path)) return "";
      return path.toLowerCase();
    } catch {
      return "";
    }
  }

  function normalizeStore(value) {
    const source = value && typeof value === "object" ? value : {};
    const meta = source.meta && typeof source.meta === "object" ? source.meta : {};
    const output = {};

    for (const [rawKey, raw] of Object.entries(meta)) {
      const key = normalizeConversationKey(rawKey) || clean(rawKey);
      if (!key || !raw || typeof raw !== "object") continue;
      const collections = unique([...(output[key]?.collections || []), ...(Array.isArray(raw.collections)?raw.collections:[])]);
      const smartExcluded = unique([...(output[key]?.smartExcluded || []), ...(Array.isArray(raw.smartExcluded)?raw.smartExcluded:[])]).filter(name=>!collections.includes(name));
      if (!collections.length && !smartExcluded.length) continue;
      output[key] = {
        key,
        title: clean(raw.title),
        url: clean(raw.url),
        botId: clean(raw.botId),
        collections, smartExcluded,
        updatedAt: Math.max(Number(raw.updatedAt)||0,Number(output[key]?.updatedAt)||0)
      };
    }

    return { meta: output };
  }

  // Cache only the normalized read-only snapshot; callers that edit use a copy.
  let cachedSource, cachedStore;
  function store() {
    const source=DS.state.chatOrganization;
    if(source!==cachedSource || !cachedStore){cachedSource=source;cachedStore=normalizeStore(source);}
    return cachedStore;
  }
  function strictFolderStore(raw, baseline) {
    if(raw===undefined && !Object.keys(baseline.meta).length) return {meta:{}};
    if(!raw || typeof raw!=="object" || Array.isArray(raw) || !raw.meta || typeof raw.meta!=="object" || Array.isArray(raw.meta)) throw Error('Folder storage unavailable or invalid; existing assignments retained.');
    for(const row of Object.values(raw.meta)) if(!row || typeof row!=="object" || !Array.isArray(row.collections) || (row.smartExcluded!==undefined&&!Array.isArray(row.smartExcluded))) throw Error('Invalid folder membership; no changes saved.');
    return normalizeStore(raw);
  }

  async function saveStore(next = store(), configuration=null) {
    const original = store(), wanted = normalizeStore(next);
    const key = DS.CHAT_ORGANIZER_KEY || "chatOrganization";
    const changed = [...new Set([...Object.keys(original.meta), ...Object.keys(wanted.meta)])].filter(k => JSON.stringify(original.meta[k]||null)!==JSON.stringify(wanted.meta[k]||null));
    if (!changed.length&&!configuration) return;
    const ownership=DS.foregroundWorkToken?.(), expectedFolders=String(DS.state.settings?.chatCollections||"");
    const commit=async()=>{
      if(DS.foregroundWorkCurrent?.(ownership)===false || !DS.isChatListPage?.()) throw Error('Conversation list changed; reopen the folder controls.');
      const fresh=await DS.storageGet([key,"settings"],{strict:true});
      if(!fresh?.settings||String(fresh.settings.chatCollections||"")!==expectedFolders||fresh.settings.enableChatOrganizer!==true)throw Error("Folder settings changed; reopen the folder controls.");
      const current=strictFolderStore(fresh[key],original);
      if(configuration && (!fresh.settings || String(fresh.settings.chatCollections||"")!==configuration.expected))throw Error("Folder configuration changed; no changes saved.");
      if(configuration?.removedFolder){const related=row=>(row?.collections||[]).includes(configuration.removedFolder);const currentIds=Object.keys(current.meta).filter(id=>related(current.meta[id]));if(currentIds.some(id=>!related(original.meta[id])))throw Error("Another tab added a conversation to this folder. Reopen and retry.");}
      for(const id of changed) if(JSON.stringify(current.meta[id]||null)!==JSON.stringify(original.meta[id]||null)) throw Error('A selected conversation folder changed in another tab. Reopen the folder controls and retry.');
      for(const id of changed){if(wanted.meta[id]) current.meta[id]=wanted.meta[id];else delete current.meta[id];}
      if(DS.foregroundWorkCurrent?.(ownership)===false || !DS.isChatListPage?.() || !DS.state.settings?.enableChatOrganizer || String(DS.state.settings.chatCollections||"")!==expectedFolders) throw Error('Conversation list or folder settings changed; nothing saved.');
      if(configuration){
        if(await DS.storageSet({[key]:current,settingsPatch:{chatCollections:configuration.next}},{immediate:true})!==true)throw Error('Combined folder save was not confirmed.');
        return;
      }
      if(typeof DS.saveChatOrganization==='function') {if(await DS.saveChatOrganization(current)!==true)throw Error('Folder save was not confirmed.');}
      else if(await DS.storageSet?.({[key]:current})!==true)throw Error('Folder save was not confirmed.');
    };
    // Origin-local Web Locks coordinate QoL's chat tabs. Android and external
    // backup/sync writers may not share the lock: retain optimistic checks.
    if(navigator.locks?.request) await navigator.locks.request('dsq-chat-organization-v1',commit);else await commit();
  }

  function manualFolders() {return unique(String(DS.state.settings?.chatCollections || '').split(/[\n,]+/g));}
  function configuredFolders() {
    return unique([...manualFolders(), ...(DS.chatSmartFolders?.folderNames?.() || [])]);
  }

  async function saveConfiguredFolders(folders) {
    const next = unique(folders);
    const previous=String(DS.state.settings?.chatCollections||'');
    const current=await DS.storageGet(['settings'],{strict:true});
    if(!current?.settings || String(current.settings.chatCollections||'')!==previous) throw Error('Folder configuration changed or unavailable. Refresh and retry.');
    if(typeof DS.saveSettingsPatch!=='function'||await DS.saveSettingsPatch({chatCollections:next.join('\n')},{immediate:true})!==true){
      if(DS.state.settings?.chatCollections===next.join('\n'))DS.state.settings.chatCollections=previous;
      throw Error('Folder configuration save not confirmed.');
    }
    return next;
  }

  function findOrganizerHost(rows) {
    if (!rows.length) return null;
    const parents = [...new Set(rows.map(item => item.row?.parentElement).filter(Boolean))];
    if (parents.length === 1) return parents[0];

    let node = rows[0].row?.parentElement;
    while (node && node !== document.body && node.id !== "root") {
      if (rows.every(item => node.contains(item.row))) return node;
      node = node.parentElement;
    }
    return parents[0] || null;
  }

  function collectEntries(sharedRows) {
    const seen = new Set();
    const entries = [];
    for (const item of sharedRows || DS.collectChatRows?.() || []) {
      const href = item.anchor?.href || item.anchor?.getAttribute?.("href") || "";
      const key = normalizeConversationKey(href);
      if (!key || seen.has(key)) continue;
      seen.add(key);
      entries.push({
        ...item,
        key,
        href,
        title: clean(DS.getChatRowTitle?.(item.row) || ""),
        botId: clean(DS.chatIdFromHref?.(href) || "")
      });
    }
    return entries;
  }

  function assignedFolders(entry, snapshot = store(), configured = new Set(configuredFolders())) {
    const saved=snapshot.meta?.[entry.key]||{}; const excluded=new Set(saved.smartExcluded||[]);
    return unique([...(saved.collections || []), ...(DS.chatSmartFolders?.foldersFor?.(entry.key) || []).filter(name=>!excluded.has(name))]).filter(name => configured.has(name));
  }

  function matchesFolder(entry, snapshot, configured) {
    if (folderFilter === "all") return true;
    const folders = assignedFolders(entry, snapshot, configured);
    if (folderFilter === "__unfoldered__") return folders.length === 0;
    return folders.includes(folderFilter);
  }

  function isRowVisible(row) {
    if (!row?.isConnected) return false;
    return !row.classList.contains("ds-chat-row-hidden-by-search") &&
      !row.classList.contains("ds-chat-row-hidden-by-filter") &&
      !row.classList.contains("ds-chat-row-hidden-by-folder");
  }

  function updateSummary(entries) {
    const summary = document.getElementById("ds-qol-chat-filter-summary");
    if (!summary) return;
    const visible = entries.filter(item => isRowVisible(item.row)).length;
    const text=`Showing ${visible}/${entries.length}`;
    if(summary.textContent!==text)summary.textContent=text;
  }

  function cleanupRowSelection(entries = collectEntries()) {
    for (const entry of entries) {
      entry.row.classList.remove("ds-chat-org-selected");
      entry.row.querySelector(":scope > .ds-chat-org-select")?.remove();
    }
  }

  function ensureSelectionButton(entry) {
    let button = entry.row.querySelector(":scope > .ds-chat-org-select");
    if (!bulkMode) {
      button?.remove();
      entry.row.classList.remove("ds-chat-org-selected");
      return;
    }

    if (button && button.dataset.dsConversationKey !== entry.key) {button.remove();button=null;}
    if (!button) {
      button = document.createElement("button");
      button.type = "button";
      button.className = "ds-chat-org-select";
      button.dataset.dsConversationKey=entry.key;
      button.title = "Select this conversation";
      button.setAttribute("aria-label", `Select ${entry.title || "conversation"}`);
      button.addEventListener("click", event => {
        event.preventDefault();
        event.stopPropagation();
        const live = collectEntries().find(item=>item.row===entry.row);
        if (!live || live.key!==entry.key) {DS.scheduleRun?.({priority:'slow',source:'chat-folder-row-recycled'});return;}
        if (selectedKeys.has(entry.key)) selectedKeys.delete(entry.key);
        else selectedKeys.add(entry.key);
        applySelectionState(collectEntries());
      }, true);
      entry.row.appendChild(button);
    }

    const selected = selectedKeys.has(entry.key);
    DS.setTextIfChanged?.(button, selected ? "✓" : "");
    DS.setAttributeIfChanged?.(button, "aria-pressed", selected ? "true" : "false");
    DS.setClassState?.(entry.row, "ds-chat-org-selected", selected);
  }

  function applySelectionState(entries) {
    const liveKeys = new Set(entries.map(item => item.key));
    selectedKeys = new Set([...selectedKeys].filter(key => liveKeys.has(key)));
    entries.forEach(ensureSelectionButton);
    const count = document.querySelector("#ds-chat-organizer-toolbar [data-ds-chat-selected-count]");
    if (count) count.textContent = `${selectedKeys.size} selected`;
  }

  async function createFolder() {
    const current = configuredFolders();
    const raw = window.prompt("New chat folder name:", "");
    const name = clean(raw);
    if (!name) return;
    if (current.some(item => item.toLowerCase() === name.toLowerCase())) {
      window.alert("That chat folder already exists.");
      return;
    }
    await saveConfiguredFolders([...manualFolders(), name]);
    folderFilter = "all";
    DS.setQuickStatus?.(`Created ${name}. Use Add to folder on a chat or Select chats for bulk assignment.`);
    DS.scheduleRun?.({ priority: "slow", source: "chat-folder-create" });
  }

  async function chooseFolder(promptText, folders = configuredFolders()) {
    if (!folders.length) return "";
    if (folders.length === 1) return folders[0];
    const dialog = document.createElement('dialog');
    if (typeof dialog.showModal === 'function') {
      dialog.className = 'ds-chat-folder-dialog'; dialog.dataset.dsOwned='1';
      const heading=document.createElement('h2');heading.textContent=promptText;
      const list=document.createElement('select'); list.setAttribute('aria-label','Choose folder');
      for (const name of folders) {const option=document.createElement('option');option.value=option.textContent=name;list.append(option);}
      const actions=document.createElement('div');actions.className='ds-chat-folder-dialog-actions';
      const value=await new Promise(resolve=>{
        let done=false; const finish=result=>{if(done)return;done=true;dialog.remove();resolve(result);};
        actions.append(actionButton('Cancel',()=>finish('')),actionButton('Confirm',()=>finish(list.value),'ds-chat-org-primary'));
        dialog.addEventListener('cancel',e=>{e.preventDefault();finish('');});dialog.addEventListener('close',()=>finish(''));
        dialog.append(heading,list,actions);document.body.append(dialog);
        try {dialog.showModal();} catch {finish('');}
      });
      return DS.isChatListPage?.() && configuredFolders().includes(value) ? value : '';
    }
    const raw = window.prompt(`${promptText}\n\n${folders.join("\n")}`, folders[0]);
    const wanted = clean(raw);
    if (!wanted) return "";
    return folders.find(item => item.toLowerCase() === wanted.toLowerCase()) || "";
  }

  async function addSelectedToFolder(entries) {
    if (!selectedKeys.size) return;
    const guard=DS.makeRouteWorkGuard?.(), selection=[...selectedKeys];
    let folders = configuredFolders();
    if (!folders.length) {
      const raw = window.prompt("Create a chat folder first:", "");
      const name = clean(raw);
      if (!name) return;
      folders = await saveConfiguredFolders([name]);
    }
    const folder = await chooseFolder("Add selected chats to which folder?", folders);
    if (!folder || !configuredFolders().includes(folder) || selection.length!==selectedKeys.size || selection.some(key=>!selectedKeys.has(key)) || guard?.active()===false || !bulkMode || !DS.isChatListPage?.() || document.hidden || !DS.state.settings.enableChatOrganizer) return;

    const byKey = new Map(collectEntries().map(item => [item.key, item]));
    const next = normalizeStore(store());
    let assigned=0;
    for (const key of selection) {
      const entry = byKey.get(key);
      if(!entry || exactFolderKey(entry.href)!==key)continue;
      const previous = next.meta[key] || {};
      next.meta[key] = {
        key,
        title: entry?.title || previous.title || "",
        url: entry?.href || previous.url || "",
        botId: entry?.botId || previous.botId || "",
        collections: unique([...(previous.collections || []), folder]),
        smartExcluded: (previous.smartExcluded||[]).filter(name=>name!==folder),
        updatedAt: Date.now()
      };
      assigned++;
    }
    await saveStore(next);
    DS.setQuickStatus?.(`Assigned ${assigned} loaded chat${assigned === 1 ? "" : "s"} to ${folder}. Unloaded selections were skipped.`);
    DS.scheduleRun?.({ priority: "slow", source: "chat-folder-add-selected" });
  }

  async function removeSelectedFromFolder(entries) {
    if (!selectedKeys.size) return;
    const guard=DS.makeRouteWorkGuard?.(), selection=[...selectedKeys];
    const folders = configuredFolders();
    const folder = folderFilter !== "all" && folderFilter !== "__unfoldered__"
      ? folderFilter
      : await chooseFolder("Remove selected chats from which folder?", folders);
    if (!folder || !configuredFolders().includes(folder) || selection.length!==selectedKeys.size || selection.some(key=>!selectedKeys.has(key)) || guard?.active()===false || !bulkMode || !DS.isChatListPage?.() || document.hidden || !DS.state.settings.enableChatOrganizer) return;

    const next = normalizeStore(store());
    const byKey=new Map(collectEntries().map(item=>[item.key,item]));
    let changed = 0;
    for (const key of selection) {
      const entry=byKey.get(key); if(!entry || exactFolderKey(entry.href)!==key)continue;
      if (!assignedFolders(entry,next).includes(folder)) continue;
      folderChanges(next,entry,new Map([[folder,false]]),new Set(configuredFolders()));
      changed += 1;
    }
    if (!changed) {
      DS.setQuickStatus?.(`None of the selected chats are in ${folder}.`);
      return;
    }
    await saveStore(next);
    DS.setQuickStatus?.(`Removed ${changed} chat${changed === 1 ? "" : "s"} from ${folder}.`);
    DS.scheduleRun?.({ priority: "slow", source: "chat-folder-remove-selected" });
  }

  async function renameCurrentFolder() {
    if (!folderFilter || folderFilter === "all" || folderFilter === "__unfoldered__") return;
    const folders = configuredFolders();
    const oldName = folderFilter;
    if(!manualFolders().includes(oldName)||DS.chatSmartFolders?.folderNames?.().includes(oldName))throw Error("Rename Smart Folder names in their rules; manual and automatic memberships are separate.");
    const raw = window.prompt("Rename chat folder:", oldName);
    const nextName = clean(raw);
    if (!nextName || nextName === oldName) return;
    if (folders.some(name => name !== oldName && name.toLowerCase() === nextName.toLowerCase())) {
      window.alert("That chat folder already exists.");
      return;
    }
    const next = normalizeStore(store());
    for (const item of Object.values(next.meta)) {
      if (!(item.collections || []).includes(oldName)) continue;
      item.collections = unique(item.collections.map(name => name === oldName ? nextName : name));
      item.smartExcluded=(item.smartExcluded||[]).filter(name=>!item.collections.includes(name));
      item.updatedAt = Date.now();
    }
    await saveStore(next,{expected:String(DS.state.settings?.chatCollections||""),next:unique(manualFolders().map(name=>name===oldName?nextName:name)).join("\n"),removedFolder:oldName});
    folderFilter = nextName;
    DS.scheduleRun?.({ priority: "slow", source: "chat-folder-rename" });
  }

  async function deleteCurrentFolder() {
    if (!folderFilter || folderFilter === "all" || folderFilter === "__unfoldered__") return;
    const folder = folderFilter;
    if(!manualFolders().includes(folder)||DS.chatSmartFolders?.folderNames?.().includes(folder))throw Error("Remove Smart Folder rules in Settings; manual and automatic memberships are separate.");
    const configBefore = String(DS.state.settings?.chatCollections || "");
    if (!await DS.confirmLocalAction?.(`Delete local chat folder "${folder}"?\n\nThe conversations themselves will not be deleted.`, () => folderFilter === folder && DS.isChatListPage?.() && DS.state.settings?.enableChatOrganizer === true && DS.canStartForegroundWork?.() !== false && String(DS.state.settings?.chatCollections || "") === configBefore && manualFolders().includes(folder) && !DS.chatSmartFolders?.folderNames?.().includes(folder))) return;
    const next = normalizeStore(store());
    for (const [key, item] of Object.entries(next.meta)) {
      item.collections = unique((item.collections || []).filter(name => name !== folder));
      // Smart rule names are independent; don't discard their explicit exclusions.
      if (!item.collections.length && !item.smartExcluded?.length) delete next.meta[key];
    }
    await saveStore(next,{expected:String(DS.state.settings?.chatCollections||""),next:manualFolders().filter(name=>name!==folder).join("\n"),removedFolder:folder});
    folderFilter = "all";
    DS.scheduleRun?.({ priority: "slow", source: "chat-folder-delete" });
  }

  // A direct per-conversation action shares the manual folder store and does
  // not change native chat state, smart rules, or other chats of the same bot.
  function folderActionAllowed() {
    const settings = DS.state?.settings || {};
    return !!settings.enabled && !!settings.enableChatOrganizer && !!DS.isChatListPage?.() &&
      !bulkMode && !document.hidden && !DS.isQolPausedForTab?.() && DS.canStartForegroundWork?.() !== false;
  }

  function exactFolderKey(href) {
    try {
      const url = new URL(href, location.origin);
      if (url.origin !== location.origin) return "";
      return normalizeConversationKey(url.href);
    } catch { return ""; }
  }

  function currentFolderEntry(row, key) {
    if (!folderActionAllowed() || !row?.isConnected || !key) return null;
    return collectEntries().find(entry => entry.row === row && entry.key === key && exactFolderKey(entry.href) === key) || null;
  }

  function closeFolderDialog() {
    const current = folderDialog;
    folderDialog = null;
    if (current) {
      if (current.node.open) current.node.close();
      current.node.remove();
    }
  }

  function folderChanges(next, entry, changes, allowed) {
    if ([...changes.keys()].some(name => !allowed.has(name))) throw new Error("The folder list changed. Close and reopen this dialog.");
    const previous = next.meta[entry.key] || {};
    const membership = new Set(previous.collections || []), excluded=new Set(previous.smartExcluded||[]);
    const auto=new Set(DS.chatSmartFolders?.foldersFor?.(entry.key)||[]);
    for (const [name, add] of changes) {
      if (add) {membership.add(name);excluded.delete(name);}
      else {membership.delete(name);if(auto.has(name))excluded.add(name);}
    }
    if (!membership.size && !excluded.size) delete next.meta[entry.key];
    else next.meta[entry.key] = {
      key: entry.key, title: entry.title || previous.title || "", url: entry.href || previous.url || "",
      botId: entry.botId || previous.botId || "", collections: [...membership], smartExcluded:[...excluded], updatedAt: Date.now()
    };
    return next;
  }

  function openFolderDialog(row, key) {
    if (folderSaving) return;
    const entry = currentFolderEntry(row, key);
    if (!entry) return;
    closeFolderDialog();
    const ownership = DS.foregroundWorkToken?.();
    const node = document.createElement("dialog");
    if (typeof node.showModal !== "function") {
      DS.setQuickStatus?.("Use Select chats to organize conversations in this browser.");
      return;
    }
    node.id = "ds-chat-folder-dialog";
    node.className = "ds-chat-folder-dialog";
    node.dataset.dsOwned = "1";
    node.setAttribute("aria-labelledby", "ds-chat-folder-dialog-title");
    const heading = document.createElement("h2");
    heading.id = "ds-chat-folder-dialog-title";
    heading.textContent = "Conversation folders";
    const title = document.createElement("p");
    title.textContent = entry.title || "This conversation";
    const note = document.createElement("p");
    note.textContent = "Choose the local folders for this conversation. Unchecking a Smart Folder excludes this conversation from that folder even after a rescan. Rechecking it adds it manually. Other conversations stay unchanged.";
    const list = document.createElement("div");
    list.className = "ds-chat-folder-dialog-list";
    const initial = new Set(assignedFolders(entry));
    const smart = new Set(DS.chatSmartFolders?.foldersFor?.(key) || []);
    const folders = configuredFolders();
    const inputs = new Map();
    for (const name of folders) {
      const label = document.createElement("label");
      const input = document.createElement("input");
      input.type = "checkbox";
      input.checked = initial.has(name);
      const text = document.createElement("span");
      text.textContent = smart.has(name) ? `${name} (Smart Folder match${initial.has(name)?'':', excluded manually'})` : name;
      label.append(input, text);
      list.appendChild(label);
      inputs.set(name, input);
    }
    if (!folders.length) note.textContent = "No folders yet. Use + Folder above the chat list to create one first.";
    const status = document.createElement("p");
    status.className = "ds-chat-folder-dialog-status";
    status.setAttribute("role", "status");
    const actions = document.createElement("div");
    actions.className = "ds-chat-folder-dialog-actions";
    const cancel = actionButton("Cancel", closeFolderDialog);
    const save = actionButton("Save folders", async () => {
      if (folderSaving || folderDialog?.node !== node || !currentFolderEntry(row, key) || DS.foregroundWorkCurrent?.(ownership) === false) {
        closeFolderDialog(); return;
      }
      const changes = new Map([...inputs].filter(([name, input]) => input.checked !== initial.has(name)).map(([name, input]) => [name, input.checked]));
      if (!changes.size) { closeFolderDialog(); return; }
      folderSaving = true;
      save.disabled = cancel.disabled = true;
      for (const input of inputs.values()) input.disabled = true;
      status.textContent = "Saving…";
      try {
        // Apply only the user's changed memberships to the latest local state.
        // Do not overwrite unrelated assignments changed while the dialog was open.
        const live = currentFolderEntry(row, key);
        if (!live || DS.foregroundWorkCurrent?.(ownership) === false) throw new Error("Conversation is no longer available.");
        const next = folderChanges(normalizeStore(store()), live, changes, new Set(configuredFolders()));
        await saveStore(next);
        if (folderDialog?.node === node) closeFolderDialog();
        if (DS.foregroundWorkCurrent?.(ownership) === false || !folderActionAllowed()) return;
        DS.setQuickStatus?.("Conversation folders saved.");
        DS.scheduleRun?.({ priority: "slow", source: "chat-folder-card-save" });
      } catch (error) {
        status.textContent = error?.message || "Could not save conversation folders.";
      } finally {
        folderSaving = false;
        save.disabled = cancel.disabled = false;
        for (const input of inputs.values()) input.disabled = false;
      }
    }, "ds-chat-org-primary");
    save.disabled = !folders.length;
    actions.append(cancel, save);
    node.append(heading, title, note, list, status, actions);
    node.addEventListener("cancel", event => { event.preventDefault(); if (!folderSaving) closeFolderDialog(); });
    node.addEventListener("close", () => { if (folderDialog?.node === node) folderDialog = null; node.remove(); });
    folderDialog = { node, row, key, ownership };
    document.body.appendChild(node);
    try { node.showModal(); } catch { closeFolderDialog(); DS.setQuickStatus?.("Could not open conversation folders."); }
  }

  function ensureFolderButton(entry, snapshot, configured) {
    let bar = entry.row.querySelector(":scope > .ds-chat-folder-card-action");
    const key = exactFolderKey(entry.href);
    if (bulkMode || !key || key !== entry.key) { bar?.remove(); return; }
    if (bar && bar.dataset.dsFolderKey !== key) { bar.remove(); bar = null; }
    if (!bar) {
      bar = document.createElement("div");
      bar.className = "ds-chat-folder-card-action";
      bar.dataset.dsOwned = "1";
      bar.dataset.dsFolderKey = key;
      const button = document.createElement("button");
      button.type = "button";
      button.addEventListener("click", event => {
        event.preventDefault(); event.stopPropagation(); event.stopImmediatePropagation();
        openFolderDialog(entry.row, key);
      }, true);
      bar.appendChild(button);
      // A sibling of the native link and menu, never a nested button.
      entry.row.appendChild(bar);
    }
    const button = bar.firstElementChild;
    const count = assignedFolders(entry, snapshot, configured).length;
    const label = count ? `Folders (${count})` : "Add to folder";
    if (button.dataset.label !== label) {
      button.dataset.label = label;
      button.title = label;
    }
    const accessibleLabel = `${label}: ${entry.title || "conversation"}`;
    if (button.getAttribute("aria-label") !== accessibleLabel) button.setAttribute("aria-label", accessibleLabel);
  }

  function actionButton(label, handler, className = "") {
    const button = document.createElement("button");
    button.type = "button";
    button.className = className;
    button.textContent = label;
    button.addEventListener("click", event => {
      event.preventDefault();
      event.stopPropagation();
      Promise.resolve(handler()).catch(error => DS.setQuickStatus?.(`Chat organizer: ${error?.message || error}`));
    });
    return button;
  }

  function buildToolbar(entries) {
    const host = findOrganizerHost(entries);
    if (!host?.parentElement) return null;

    let toolbar = document.getElementById("ds-chat-organizer-toolbar");
    if (!toolbar) {
      toolbar = document.createElement("div");
      toolbar.id = "ds-chat-organizer-toolbar";
      toolbar.className = "ds-chat-organizer-toolbar";
    }

    if (!toolbar.isConnected || toolbar.nextElementSibling !== host) {
      host.parentElement.insertBefore(toolbar, host);
    }

    const folders = configuredFolders();
    if (folderFilter !== "all" && folderFilter !== "__unfoldered__" && !folders.includes(folderFilter)) folderFilter = "all";

    // Keep the injected toolbar stable across SpicyChat/MutationObserver passes.
    // Rebuilding a native <select> while it is open makes mobile browsers close it.
    const signature = `${folders.join("\u001f")}|${folderFilter}|${bulkMode ? "bulk" : "normal"}`;
    if (toolbar.dataset.dsSignature === signature && toolbar.childElementCount) {
      const count = toolbar.querySelector("[data-ds-chat-selected-count]");
      if (count) count.textContent = `${selectedKeys.size} selected`;
      return toolbar;
    }
    toolbar.dataset.dsSignature = signature;
    toolbar.replaceChildren();

    const select = document.createElement("select");
    select.setAttribute("aria-label", "Filter conversations by local chat folder");
    const options = [["all", "All chat folders"], ["__unfoldered__", "Unfoldered"], ...folders.map(name => [name, name])];
    for (const [value, label] of options) {
      const option = document.createElement("option");
      option.value = value;
      option.textContent = label;
      select.appendChild(option);
    }
    select.value = folderFilter;
    select.addEventListener("change", () => {
      folderFilter = select.value;
      DS.scheduleRun?.({ priority: "slow", source: "chat-folder-filter" });
    });
    toolbar.appendChild(select);

    toolbar.appendChild(actionButton("+ Folder", createFolder));

    const mode = actionButton(bulkMode ? "Done" : "Select chats", () => {
      bulkMode = !bulkMode;
      if (!bulkMode) selectedKeys.clear();
      DS.scheduleRun?.({ priority: "slow", source: "chat-organizer-bulk-toggle" });
    }, bulkMode ? "ds-chat-org-primary" : "");
    toolbar.appendChild(mode);

    if (folderFilter !== "all" && folderFilter !== "__unfoldered__" && manualFolders().includes(folderFilter) && !DS.chatSmartFolders?.folderNames?.().includes(folderFilter)) {
      toolbar.appendChild(actionButton("Rename folder", renameCurrentFolder));
      toolbar.appendChild(actionButton("Delete folder", deleteCurrentFolder, "ds-chat-org-danger"));
    }

    if (bulkMode) {
      const count = document.createElement("span");
      count.dataset.dsChatSelectedCount = "1";
      count.className = "ds-chat-org-count";
      count.textContent = `${selectedKeys.size} selected`;
      toolbar.appendChild(count);
      toolbar.appendChild(actionButton("Select visible", () => {
        for (const entry of collectEntries()) if (isRowVisible(entry.row)) selectedKeys.add(entry.key);
        applySelectionState(collectEntries());
      }));
      toolbar.appendChild(actionButton("Clear", () => {
        selectedKeys.clear();
        applySelectionState(collectEntries());
      }));
      toolbar.appendChild(actionButton("Folder…", () => addSelectedToFolder(collectEntries()), "ds-chat-org-primary"));
      toolbar.appendChild(actionButton("Remove folder…", () => removeSelectedFromFolder(collectEntries())));
    }

    return toolbar;
  }

  function removeOrganizer() {
    document.getElementById("ds-chat-organizer-toolbar")?.remove();
    document.getElementById("ds-chat-smart-folders-tools")?.remove();
    for (const row of DS.qsa?.(".ds-chat-row-hidden-by-folder,.ds-chat-org-selected") || []) {
      row.classList.remove("ds-chat-row-hidden-by-folder", "ds-chat-org-selected");
    }
    for (const button of DS.qsa?.(".ds-chat-org-select,.ds-chat-folder-card-action") || []) button.remove();
    closeFolderDialog();
    selectedKeys.clear();
    bulkMode = false;
    if (!DS.isChatListPage?.()) DS.resetFilteredChatFill?.();
  }

  DS.chatFolderViewState = function chatFolderViewState() {
    const assignedKeys = folderFilter !== "all" && folderFilter !== "__unfoldered__" && !DS.state.settings?.enableChatSmartFolders
      ? Object.entries(store().meta).filter(([,item]) => item.collections.includes(folderFilter)).map(([key]) => key.toLowerCase().replace(/^\/[a-z]{2}\/chat\//i, "/chat/").replace(/\/+$/, "")) : null;
    return {filter:folderFilter, bulk:bulkMode, assignedKeys};
  };

  DS.applyChatOrganizer = function applyChatOrganizer(sharedRows) {
    const settings = DS.state?.settings || {};
    if (!settings.enabled || !settings.enableChatOrganizer || !DS.isChatListPage?.()) {
      removeOrganizer();
      return;
    }

    const entries = collectEntries(sharedRows);
    const liveRows = new Set(entries.map(entry => entry.row));
    for (const bar of DS.qsa?.(".ds-chat-folder-card-action") || []) {
      if (!liveRows.has(bar.parentElement)) bar.remove();
    }
    if (folderDialog && (!folderActionAllowed() || DS.foregroundWorkCurrent?.(folderDialog.ownership) === false || !entries.some(entry => entry.row === folderDialog.row && entry.key === folderDialog.key))) closeFolderDialog();
    if (!entries.length) {
      document.getElementById("ds-chat-organizer-toolbar")?.remove();
      return;
    }

    const toolbar = buildToolbar(entries);
    DS.chatSmartFolders?.mount?.(toolbar);
    const snapshot = store(), configured = new Set(configuredFolders());
    for (const entry of entries) {
      entry.row.classList.toggle("ds-chat-row-hidden-by-folder", !matchesFolder(entry, snapshot, configured));
      ensureFolderButton(entry, snapshot, configured);
    }
    applySelectionState(entries);
    updateSummary(entries);
  };

  DS.removeChatOrganizer = removeOrganizer;
})();

}
