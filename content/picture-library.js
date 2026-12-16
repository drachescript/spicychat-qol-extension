// Independently opt-in Picture Library; shares only the storage helper.
if (!window.__DSQ_TAB_GATE__?.paused) {
(() => {
  "use strict";
  const DS = window.DragonScriptQoL;
  const kit = DS?.customPictureKit;
  if (!kit) return;
  const MAX_GALLERY_DATA_CHARS = 24 * 1024 * 1024;
  async function saveToLibrary(item) {
    await mutateLibrary(existing=>{
      if(existing.length>=30)throw Error("Picture Library is full (30 images). Remove one first.");
      const chars=existing.reduce((total,entry)=>total+(entry.dataUrl?.length||0),0);
      if(chars+(item.dataUrl?.length||0)>MAX_GALLERY_DATA_CHARS)throw Error("Picture Library reached its 24 MB local budget.");
      return [...existing,{...item,id:`${Date.now()}-${Math.random().toString(36).slice(2,8)}`}];
    });
  }
  DS.saveToPictureLibrary = saveToLibrary;
  function currentCharacterId(){const scope=DS.getCurrentChatScope?.();const id=String(scope?.botId||'').toLowerCase();return /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(id)?id:'';}
  let libraryWrites=Promise.resolve();
  function mutateLibrary(transform){
    const task=libraryWrites.catch(()=>{}).then(()=>{
      const run=async()=>{const data=await kit.loadStore(true);const next=transform(data.pictureLibrary||[]);await kit.saveStore({...data,pictureLibrary:next},data);};
      return navigator.locks?.request?navigator.locks.request('dsq-picture-library-edit-v1',run):run();
    });libraryWrites=task;return task;
  }
  function verifyEntry(items,entry){const live=items.find(x=>x.id===entry.id);if(!live||JSON.stringify(live)!==JSON.stringify(entry))throw Error('Picture changed or was removed. Reopen Picture Library.');}
  async function updateMetadata(entry,expected,transform){
    if(!expected||currentCharacterId()!==expected)throw Error('Character changed. Reopen Picture Library.');
    await mutateLibrary(items=>{if(currentCharacterId()!==expected)throw Error('Character changed.');verifyEntry(items,entry);return transform(items);});
    await kit.reopen('library');
  }
  let galleryOnly=false,galleryPage=0,galleryCharacter="";
  function buildLibrary(section) {
    const heading = document.createElement("h3"); heading.textContent = "Picture Library";
    const hint = document.createElement("p"); hint.textContent = "Reusable local pictures (up to 30). Existing background scene galleries remain separate.";
    section.append(heading,hint);
    kit.appendButton(section,"Add picture to library",async () => {
      const item = await kit.choosePictureFile(); if (item) { await saveToLibrary(item); await kit.reopen("library"); }
    });
    const characterId=currentCharacterId();if(galleryCharacter!==characterId){galleryCharacter=characterId;galleryPage=0;}const entries=kit.getStore().pictureLibrary||[];
    if(characterId){const label=document.createElement('label');const filter=document.createElement('input');filter.type='checkbox';filter.checked=galleryOnly;label.append(filter,document.createTextNode(' Show only images assigned to this character'));section.append(label);filter.addEventListener('change',()=>{galleryOnly=filter.checked;galleryPage=0;void kit.reopen('library');});}
    const summary=document.createElement('p');summary.textContent=`${entries.length}/30 local pictures · ${entries.filter(x=>x.characterId===characterId&&characterId).length} assigned to current character. Expression labels are manual; default is a gallery preference, not a native image-generation reference.`;section.append(summary);
    const grid = document.createElement("div"); grid.className = "ds-chat-scene-grid";
    const ordered=[...entries].sort((a,b)=>Number(b.characterId===characterId&&b.defaultForCharacter)-Number(a.characterId===characterId&&a.defaultForCharacter));
    const filtered=ordered.filter(x=>!galleryOnly||!characterId||x.characterId===characterId),pageSize=8;
    galleryPage=Math.min(galleryPage,Math.max(0,Math.ceil(filtered.length/pageSize)-1));
    const pageStart=galleryPage*pageSize;
    if(filtered.length>pageSize){const nav=document.createElement('div');nav.textContent=`Showing ${pageStart+1}–${Math.min(filtered.length,pageStart+pageSize)} of ${filtered.length} · `;
      if(galleryPage>0)kit.appendButton(nav,'Previous',async()=>{galleryPage--;await kit.reopen('library');});
      if(pageStart+pageSize<filtered.length)kit.appendButton(nav,'Next',async()=>{galleryPage++;await kit.reopen('library');});section.append(nav);}
    for (const entry of filtered.slice(pageStart,pageStart+pageSize)) {
      const row = document.createElement("div"); row.className = "ds-chat-scene-item";
      const image = document.createElement("img"); image.src = kit.pictureUrl(entry); image.alt = entry.name; image.loading = "lazy"; image.decoding="async";
      row.append(image);
      const label=document.createElement('p');label.textContent=[entry.name,entry.characterId===characterId&&entry.defaultForCharacter?'Default expression':'',entry.expression||''].filter(Boolean).join(' · ');row.append(label);
      if(characterId){
        kit.appendButton(row,entry.characterId===characterId?'Edit expression':'Assign to current character',async()=>{
          const value=window.prompt('Expression label (e.g. Neutral, Happy, Angry)',entry.expression||'Neutral');if(value===null)return;
          if(entry.characterId&&entry.characterId!==characterId&&!await DS.confirmLocalAction?.('Move this picture from its previous character gallery?',()=>currentCharacterId()===characterId&&section.isConnected))return;
          await updateMetadata(entry,characterId,items=>items.map(x=>x.id===entry.id?{...x,characterId,expression:value.trim().slice(0,60)||'Neutral',defaultForCharacter:x.characterId===characterId&&x.defaultForCharacter===true}:x));
        });
        if(entry.characterId===characterId){
          kit.appendButton(row,'Set as gallery default',()=>updateMetadata(entry,characterId,items=>items.map(x=>x.characterId===characterId?{...x,defaultForCharacter:x.id===entry.id}:x)));
          kit.appendButton(row,'Remove assignment',()=>updateMetadata(entry,characterId,items=>items.map(x=>x.id===entry.id?{...x,characterId:'',expression:'',defaultForCharacter:false}:x)));
        }
      }
      for (const [role, label] of [["character","Use for character"],["persona","Use for persona"],["backgrounds","Use as background"]]) {
        if (!kit.availableTabs().some(tab => tab.id === role)) continue;
        kit.appendButton(row,label,async () => {
          if (role === "backgrounds") {
            const data = await kit.loadStore(); const key = kit.chatKey();
            if (!key) throw new Error("Open a conversation first.");
            const suppressedChats = { ...data.suppressedChats }; delete suppressedChats[key];
            await kit.saveStore({ ...data, chats:{ ...data.chats, [key]:entry }, suppressedChats },data);
            await DS.applyChatBackgrounds?.();
          } else {
            if (typeof DS.pictureEditorCore?.storePicture !== "function") throw new Error("Picture editing not installed.");
            await DS.pictureEditorCore.storePicture(role,entry);
          }
          await kit.reopen(role);
        });
      }
      kit.appendButton(row,"Rename", async () => {
        const name=window.prompt("Picture name",entry.name);
        if (name===null || !name.trim()) return;
        await mutateLibrary(items=>{verifyEntry(items,entry);return items.map(item=>item.id===entry.id?{...item,name:name.trim().slice(0,180)}:item);});await kit.reopen("library");
      });
      kit.appendButton(row,"Remove", async () => {
        if(!await DS.confirmLocalAction?.('Remove this local picture from Picture Library? Copies already applied elsewhere are unchanged.',()=>section.isConnected))return;
        await mutateLibrary(items=>{if(!section.isConnected)throw Error('Picture Library closed.');verifyEntry(items,entry);return items.filter(item=>item.id!==entry.id);});
        await kit.reopen("library");
      });
      grid.append(row);
    }
    section.append(grid);
  }
  kit.registerTab("library","Picture library","picture-library","enableCustomPictureLibrary",buildLibrary);
})();
}
