if (!window.__DSQ_TAB_GATE__?.paused) {
(() => {
  "use strict";

  const DS = window.DragonScriptQoL;
  if (!DS) return;

  const WRAPPER_CLASS = "ds-chat-reply-instructions-wrapper";
  const BUTTON_CLASS = "ds-chat-reply-instructions-button";
  const POPOVER_CLASS = "ds-reply-instructions-popover";
  const SESSION_PREFIX = "ds-qol-reply-instruction-sent-v1:";
  const MAX_INSTRUCTION_LENGTH = 2000;
  const MAX_GLOBAL_MEMORY_LENGTH = 4000;
  const GLOBAL_WRAPPER_CLASS = "ds-chat-global-memory-wrapper";
  const GLOBAL_BUTTON_CLASS = "ds-chat-global-memory-button";
  const GLOBAL_POPOVER_CLASS = "ds-global-memory-popover";
  const GLOBAL_SESSION_PREFIX = "ds-qol-global-memory-sent-v1:";

  let listenersInstalled = false;
  let syntheticSendPending = false;

  function settings() {
    return DS.state?.settings || {};
  }

  function normalizeText(value) {
    return String(value || "").replace(/\r\n/g, "\n").trim().slice(0, MAX_INSTRUCTION_LENGTH);
  }

  function normalizeGlobalText(value) {
    return String(value || "").replace(/\r\n/g, "\n").trim().slice(0, MAX_GLOBAL_MEMORY_LENGTH);
  }

  function normalizeOverrides(value) {
    const source = value && typeof value === "object" && !Array.isArray(value) ? value : {};
    const entries = [];
    for (const [key, raw] of Object.entries(source)) {
      const id = String(key || "").trim().slice(0, 160);
      const text = normalizeText(raw && typeof raw === "object" ? raw.text : raw);
      if (!id || !text) continue;
      entries.push([id, {
        text,
        updatedAt: Math.max(0, Number(raw?.updatedAt || 0) || 0)
      }]);
    }
    entries.sort((a, b) => Number(b[1].updatedAt || 0) - Number(a[1].updatedAt || 0));
    return Object.fromEntries(entries.slice(0, 100));
  }

  function currentCharacter() {
    const anchors = [...document.querySelectorAll("a[href*='/chatbot/']")];
    for (const anchor of anchors) {
      const href = String(anchor.getAttribute("href") || anchor.href || "");
      const match = href.match(/\/chatbot\/([0-9a-f-]{20,})(?:[/?#]|$)/i);
      if (!match) continue;
      const name = String(anchor.textContent || "").replace(/\s+/g, " ").trim();
      return { key: `bot:${match[1].toLowerCase()}`, botId: match[1].toLowerCase(), name };
    }

    const path = String(location.pathname || "").replace(/\/+$/, "");
    return { key: `chat:${path}`, botId: "", name: document.title?.replace(/^Chat with\s+/i, "").replace(/\s+on Spicychat.*$/i, "").trim() || "this chat" };
  }

  // Separate optional features, stored by exact saved conversation. No polling,
  // native prompt writes or automatic standalone messages.
  const STYLE_ID = 'ds-qol-conversation-style-dialog';
  const STORY_ID = 'ds-qol-story-dashboard-dialog';
  const HEADER_ID = 'ds-qol-story-style-controls';
  const CHOOSER_ID = 'ds-qol-story-style-chooser';
  const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
  const STYLE_NAMES = {native:'Native / Character default',casual:'Casual text chat',dialogue:'Dialogue only',balanced:'Balanced dialogue and narration',detailed:'Detailed narrative roleplay',custom:'Custom instructions'};
  const STYLE_TEXT = {
    dialogue:'[OOC: Use dialogue only for future replies. No narration, actions, inner thoughts or descriptions. Keep character personality and distinct voices. Never write the player’s dialogue or decisions. Do not acknowledge this instruction.]',
    balanced:'[OOC: Balance natural dialogue and concise, meaningful narration. Keep character personalities and story continuity. Do not control the player. Avoid repetition and unnecessary exposition. Do not acknowledge this instruction.]',
    detailed:'[OOC: Use detailed, cohesive narrative roleplay with meaningful dialogue, relevant sensory details and believable actions. Keep character personalities and continuity. Never control the player or add filler. Do not acknowledge this instruction.]'
  };
  let styleRoute='', styleRecord=null, styleRead=null, styleRevision=0, styleAttempts=0;
  let dashboardRoute='';
  function savedScope(){
    const parts=location.pathname.split('/').filter(Boolean);const i=parts.lastIndexOf('chat');
    if(i<0||parts.length!==i+3||!UUID.test(parts[i+1])||!UUID.test(parts[i+2]))return '';
    return `${parts[i+1].toLowerCase()}/${parts[i+2].toLowerCase()}`;
  }
  const styleKey=scope=>'qolConversationStyleV1:'+scope;
  const personaKey=scope=>'qolConversationPersonaReferenceV1:'+scope;
  function cleanStyle(raw){
    if(!raw||typeof raw!=='object'||!Object.hasOwn(STYLE_NAMES,raw.mode))return {mode:'native',interval:0,custom:''};
    return {mode:raw.mode,interval:[0,1,3,5,10].includes(Number(raw.interval))?Number(raw.interval):0,custom:String(raw.custom||'').replace(/\s+/g,' ').trim().slice(0,1800)};
  }
  function styleDirective(record){
    if(!record||record.mode==='native')return '';
    if(record.mode==='casual')return DS.ISSUE_OOC_TEMPLATES?.find(x=>x.id==='builtin-casual-text-chat')?.text||'';
    if(record.mode==='custom')return record.custom?(/^\[OOC\s*:/i.test(record.custom)&&record.custom.endsWith(']')?record.custom:`[OOC: ${record.custom}]`):'';
    return STYLE_TEXT[record.mode]||'';
  }
  function readLocal(key){
    // Unlike the older desktop convenience wrapper, a failed storage read is
    // not silently converted to an empty record.
    return new Promise((resolve,reject)=>{let settled=false;const timer=setTimeout(()=>fail(Error('Storage read timed out.')),12000);
      function fail(e){if(settled)return;settled=true;clearTimeout(timer);reject(e instanceof Error?e:Error(String(e)));}
      function done(v){if(settled)return;if(!v||typeof v!=='object'||Array.isArray(v)||v.ok===false)return fail(Error('Storage unavailable.'));settled=true;clearTimeout(timer);resolve(v[key]);}
      try{const pending=chrome.storage.local.get([key],v=>{if(chrome.runtime?.lastError)return fail(Error(chrome.runtime.lastError.message));done(v);});pending?.then?.(done,fail);}catch(e){fail(e);}
    });
  }
  function loadStyle(scope,force=false){
    if(!scope||!settings().enableConversationStyleProfiles)return Promise.resolve(null);
    if(scope===styleRoute&&styleRead)return styleRead;
    if(!force&&scope===styleRoute&&styleRecord)return Promise.resolve(styleRecord);
    const previous=scope===styleRoute?styleRecord:null;if(scope!==styleRoute)styleAttempts=0;styleRoute=scope;styleRecord=null;const rev=++styleRevision;
    styleRead=readLocal(styleKey(scope)).then(raw=>{if(rev!==styleRevision||scope!==savedScope())return null;const next=cleanStyle(raw);if(previous&&JSON.stringify(previous)!==JSON.stringify(next))styleAttempts=0;return styleRecord=next;}).catch(()=>null).finally(()=>{if(rev===styleRevision)styleRead=null;});
    return styleRead;
  }
  function conversationStyleCandidate(){
    const scope=savedScope();if(!settings().enableConversationStyleProfiles||!scope||scope!==styleRoute||!styleRecord?.interval)return null;
    const directive=styleDirective(styleRecord);if(!directive||styleAttempts%styleRecord.interval!==0)return null;
    return {kind:'conversation-style',directive};
  }
  function noteStyleSendAttempt(skipped=false){if(!skipped&&settings().enableConversationStyleProfiles&&styleRoute===savedScope()&&styleRecord?.interval)styleAttempts++;}
  function node(tag,text,attrs={}){const el=document.createElement(tag);if(text!==undefined)el.textContent=text;for(const [k,v] of Object.entries(attrs))el.setAttribute(k,v);return el;}
  function action(label,fn){const b=node('button',label,{type:'button'});b.style.cssText='padding:6px 10px;border:1px solid #71717a;border-radius:7px;background:transparent;color:inherit;cursor:pointer;';b.addEventListener('click',async()=>{try{await fn();}catch(e){showToast(String(e?.message||e));}});return b;}
  function modal(id,title,nonmodal=false){const old=document.getElementById(id);if(old){if(old.open)old.close();old.remove();}const d=node('dialog',undefined,{id,'aria-label':title,'data-ds-owned':'1'});d.style.cssText='position:fixed;inset:0;margin:auto;width:min(920px,calc(100vw - 24px));max-height:calc(100dvh - 30px);overflow:auto;padding:16px;background:#18191d;color:#f4f4f5;border:1px solid #52525b;border-radius:12px;z-index:2147483000;box-sizing:border-box;';const head=node('div');head.style.cssText='display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:12px';head.append(node('strong',title),action('Close',()=>d.close()));d.append(head);d.addEventListener('close',()=>d.remove(),{once:true});document.body.append(d);if(nonmodal)d.show();else d.showModal();return d;}
  const current=(d,scope)=>d.isConnected&&d.open&&savedScope()===scope&&settings().enabled&&DS.canStartForegroundWork?.()!==false;
  function box(title){const b=node('section');b.style.cssText='border:1px solid #52525b;border-radius:8px;padding:10px;min-width:0;overflow-wrap:anywhere';b.append(node('strong',title));return b;}
  function line(parent,text){const p=node('p',String(text||''));p.style.cssText='margin:7px 0;white-space:pre-wrap;overflow-wrap:anywhere';parent.append(p);return p;}
  function addToDraft(text){const field=findComposer();if(!field||field.disabled||field.readOnly||!text)return false;const old=String(field.value||'');if(old.includes(text))return true;const next=[old,text].filter(Boolean).join('\n\n');const max=Number(field.getAttribute('maxlength'))||10000;if(next.length>max)return false;return setTextareaValue(field,next);}
  async function openStyle(){
    if(!settings().enabled||!settings().enableConversationStyleProfiles)return;
    const scope=savedScope();if(!scope)return showToast('Open a saved conversation first.');
    const d=modal(STYLE_ID,'Conversation style');d.style.width='min(500px, calc(100vw - 24px))';
    const status=line(d,'Loading saved style…');const raw=await loadStyle(scope,true);if(!current(d,scope))return;
    if(!raw){status.textContent='Saved style unavailable. Close and try again.';return;}
    status.textContent='Local to this saved conversation. Does not alter the character’s definition or your global Persona.';
    const choice=node('select');choice.style.cssText='display:block;width:100%;margin:8px 0;padding:6px;background:#27272a;color:inherit';for(const [value,label] of Object.entries(STYLE_NAMES))choice.append(new Option(label,value));choice.value=raw.mode;
    const interval=node('select');interval.style.cssText=choice.style.cssText;for(const [value,label] of [[0,'Manual only (no automatic reinforcement)'],[1,'Every user send'],[3,'Every 3 user sends'],[5,'Every 5 user sends'],[10,'Every 10 user sends']])interval.append(new Option(label,String(value)));interval.value=String(raw.interval);
    const custom=node('textarea',undefined,{maxlength:'1800',rows:'4','aria-label':'Custom style instructions'});custom.value=raw.custom;custom.style.cssText='width:100%;background:#27272a;color:inherit;padding:7px;box-sizing:border-box';
    const preview=node('pre');preview.style.cssText='white-space:pre-wrap;overflow-wrap:anywhere;font-size:12px;max-height:190px;overflow:auto';
    const record=()=>cleanStyle({mode:choice.value,interval:Number(interval.value),custom:custom.value});
    const refresh=()=>{custom.hidden=choice.value!=='custom';interval.disabled=choice.value==='native';preview.textContent=styleDirective(record())||'No additional style instruction.';};
    choice.addEventListener('change',refresh);custom.addEventListener('input',refresh);refresh();
    d.append(choice,interval,custom,preview);line(d,'Automatic guidance is visible in your outgoing text and uses its character budget. Reinforcement applies to native Send button clicks and counts attempts in this page session, not AI replies. Other enabled guidance may conflict. Selecting Native stops future reinforcement but does not erase instructions already sent.');
    let busy=false;d.append(action('Save style',async()=>{if(busy||!current(d,scope))return;busy=true;try{const next=record();if(next.mode==='custom'&&!next.custom)throw Error('Enter custom instructions first.');if(!await DS.storageSet({[styleKey(scope)]:next}))throw Error('Style save was not confirmed.');if(!current(d,scope))return;styleRevision++;styleRead=null;styleRecord=next;styleRoute=scope;styleAttempts=0;status.textContent='Saved for this conversation. No message sent.';}finally{busy=false;}}),action('Insert selected OOC into draft',()=>{if(!current(d,scope))return;const text=styleDirective(record());if(!text||!addToDraft(text))throw Error('No instruction inserted: composer unavailable or message limit reached.');d.close();findComposer()?.focus();}));
  }
  function visiblePersona(){
    const native=DS.readNativeActivePersona?.();const pill=document.querySelector('[data-testid="ChatHeroPersonaPill-Button"]');
    const name=String(native?.name||pill?.querySelector('[data-chat-hero-text="true"]')?.textContent||'').trim();if(!name)return null;
    const matches=(DS.state?.savedPersonas||[]).filter(x=>String(x?.name||'').trim()===name);const match=matches.length===1?matches[0]:null;
    return {name,id:String(match?.id||''),description:String(match?.description||match?.highlights||'').slice(0,4000),capturedAt:Date.now()};
  }
  let dashboardWidths={left:320,right:320};
  function dashboardDockBounds(){
    if(window.innerWidth<1260||document.hidden)return null;
    const composer=document.querySelector('[data-testid="ChatV2MessageBox"]');
    const page=composer?.closest('[data-testid^="Chatbot-"]');
    if(!composer||!page)return null;
    const outer=page.getBoundingClientRect(), center=composer.getBoundingClientRect();
    if(!center.width||!outer.width)return null;
    // Reserve the entire native composer and mounted bubble envelope. Never
    // narrow the native chat or cover its controls to make the panels fit.
    let left=center.left,right=center.right;
    for(const el of page.querySelectorAll('[data-testid="ChatBubble-Column"]')){const r=el.getBoundingClientRect();if(r.width){left=Math.min(left,r.left);right=Math.max(right,r.right);}}
    const edgeL=Math.max(8,outer.left+8),edgeR=Math.min(innerWidth-8,outer.right-8);
    const leftMax=Math.floor(Math.min(480,left-edgeL-12)),rightMax=Math.floor(Math.min(480,edgeR-right-12));
    const lw=Math.min(dashboardWidths.left,leftMax),rw=Math.min(dashboardWidths.right,rightMax);
    if(lw<200||rw<200)return null;
    return {left:Math.round(left-12-lw),right:Math.round(right+12),lw:Math.floor(lw),rw:Math.floor(rw),leftMax,rightMax,top:Math.max(65,outer.top+8),bottom:Math.max(12,innerHeight-outer.bottom+12),composer,page};
  }
  function dockDashboard(d,player,character,memory,bounds,scope){
    const left=node('aside',undefined,{'aria-label':'Player story panel'}),right=node('aside',undefined,{'aria-label':'Character story panel'});
    const common='position:fixed;pointer-events:auto;overflow:auto;overscroll-behavior:contain;background:#18191d;color:#f4f4f5;border:1px solid #52525b;border-radius:10px;box-sizing:border-box;padding:8px;';
    const tools=node('div');tools.style.cssText='display:flex;gap:5px;flex-wrap:wrap;margin-bottom:8px';tools.append(action('Dialog',()=>openStory(false)),action('Close',()=>d.close()));left.append(tools,player);right.append(character,memory);
    d.replaceChildren(left,right);d.style.cssText='position:fixed;inset:0;width:100vw;height:100dvh;max-width:none;max-height:none;margin:0;padding:0;border:0;overflow:visible;background:transparent;pointer-events:none;z-index:2147482999;';
    const widthControls={};
    for(const [key,host] of [['left',left],['right',right]]){
      const label=node('label',key==='left'?'Player panel width':'Character panel width');label.style.cssText='display:block;margin:4px 0;font-size:12px';
      const slider=node('input',undefined,{type:'range',min:'200',max:'480',step:'1','aria-label':label.textContent});slider.style.cssText='display:block;width:100%';label.append(slider);host.prepend(label);widthControls[key]=slider;
      slider.addEventListener('input',()=>{if(!current(d,scope))return;dashboardWidths[key]=Math.max(200,Math.min(480,Number(slider.value)||320));const next=dashboardDockBounds();if(next)place(next);});
    }
    function place(b){
      const l=common+`left:${b.left}px;width:${b.lw}px;top:${b.top}px;bottom:${b.bottom}px`,r=common+`left:${b.right}px;width:${b.rw}px;top:${b.top}px;bottom:${b.bottom}px`;
      if(left.dataset.layout!==l){left.style.cssText=l;left.dataset.layout=l;}if(right.dataset.layout!==r){right.style.cssText=r;right.dataset.layout=r;}
      for(const [key,max,value] of [['left',b.leftMax,b.lw],['right',b.rightMax,b.rw]]){const slider=widthControls[key];if(slider.max!==String(max))slider.max=String(max);if(slider.value!==String(value))slider.value=String(value);}
    }
    place(bounds);
    let frame=0;const refresh=()=>{if(frame)return;frame=requestAnimationFrame(()=>{frame=0;if(document.hidden)return;if(!current(d,scope)){d.close();return;}const b=dashboardDockBounds();if(!b){d.close();showToast('Not enough space for side panels. Open Story Dashboard for the dialog.');return;}place(b);});};
    window.addEventListener('resize',refresh);document.addEventListener('visibilitychange',refresh);const resize=typeof ResizeObserver==='function'?new ResizeObserver(refresh):null;resize?.observe(bounds.composer);resize?.observe(bounds.page);
    d.addEventListener('close',()=>{window.removeEventListener('resize',refresh);document.removeEventListener('visibilitychange',refresh);resize?.disconnect();if(frame)cancelAnimationFrame(frame);},{once:true});
  }
  function cleanPersonaReference(raw){
    if(!raw||typeof raw!=='object'||typeof raw.name!=='string'||!raw.name.trim())return null;
    return {name:raw.name.trim().slice(0,160),id:UUID.test(raw.id||'')?raw.id.toLowerCase():'',description:String(raw.description||'').slice(0,4000),capturedAt:Number.isFinite(raw.capturedAt)?raw.capturedAt:Date.now(),locked:raw.locked===true};
  }
  function addConversationBackup(parent,d,scope){
    parent.append(action('Export conversation preferences',async()=>{
      if(!current(d,scope))return;
      const [style,persona]=await Promise.all([readLocal(styleKey(scope)),readLocal(personaKey(scope))]);if(!current(d,scope))return;
      const payload={format:'SpicyChat QoL conversation preferences',schema:1,scope,...(style!==undefined?{style:cleanStyle(style)}:{}),...(cleanPersonaReference(persona)?{persona:cleanPersonaReference(persona)}:{})};
      if(!payload.style&&!payload.persona)throw Error('No saved conversation preferences.');
      if(!await DS.confirmLocalAction?.('Export private conversation style and Persona reference to a local JSON file? No native messages or Memories are included.',()=>current(d,scope)))return;
      const result=await DS.downloadTextFile?.(JSON.stringify(payload,null,2),'conversation-preferences.json','application/json');if(!result?.ok)throw Error(result?.error||'Download unavailable.');
    }));
    const input=node('input',undefined,{type:'file',accept:'.json,application/json','aria-label':'Import conversation preferences'});input.hidden=true;parent.append(input,action('Import conversation preferences',()=>{if(current(d,scope))input.click();}));
    input.addEventListener('change',async()=>{try{const file=input.files?.[0];if(!file||!current(d,scope))return;if(file.size>65536)throw Error('Preference file too large.');const data=JSON.parse(await file.text());if(!current(d,scope)||data?.format!=='SpicyChat QoL conversation preferences'||data.schema!==1||data.scope!==scope)throw Error('This preference backup belongs to another conversation or format.');const payload={};if(data.style!==undefined){if(!data.style||!Object.hasOwn(STYLE_NAMES,data.style.mode))throw Error('Invalid style record.');payload[styleKey(scope)]=cleanStyle(data.style);}if(data.persona!==undefined){const ref=cleanPersonaReference(data.persona);if(!ref)throw Error('Invalid Persona reference.');payload[personaKey(scope)]=ref;}if(!Object.keys(payload).length)throw Error('No preferences to import.');const keys=Object.keys(payload);const before=await Promise.all(keys.map(readLocal));if(!current(d,scope))return;if(!await DS.confirmLocalAction?.('Replace only the included local preferences for this exact conversation?',()=>current(d,scope)))return;const latest=await Promise.all(keys.map(readLocal));if(!current(d,scope)||latest.some((v,i)=>JSON.stringify(v)!==JSON.stringify(before[i])))throw Error('Preferences changed while awaiting confirmation. Reopen and review the latest state.');if(await DS.storageSet(payload,{immediate:true})!==true)throw Error('Preference restore not confirmed.');if(current(d,scope))await openStory(false);}catch(e){showToast(String(e?.message||e));}finally{input.value='';}});
  }
  async function openStory(docked=false){
    if(!settings().enabled||!settings().enableStoryDashboard)return;
    const scope=savedScope();if(!scope)return showToast('Open a saved conversation first.');
    const bounds=docked===true?dashboardDockBounds():null;
    const d=modal(STORY_ID,'Story Dashboard',!!bounds);dashboardRoute=scope;
    if(!bounds)d.append(action('Open desktop side panels',()=>openStory(true)));
    if(docked===true&&!bounds)line(d,'Not enough free space; using the responsive dialog.');
    line(d,'Snapshot of this conversation only. Native character data is read-only. Local notes and Persona references do not establish creator permission or alter the AI prompt.');
    const layout=node('div');layout.style.cssText='display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,260px),1fr));gap:12px;align-items:start';d.append(layout);
    const player=box('Player / Persona');const character=box('Character status & story journal');layout.append(player,character);
    const persona=visiblePersona();line(player,persona?`Native Persona: ${persona.name}`:'Native Persona not visible.');
    const ref=line(player,'Loading local Persona reference…');let refBusy=false;const guard=node('label');const toggle=node('input',undefined,{type:'checkbox'});toggle.disabled=true;guard.append(toggle,document.createTextNode(' Guard QoL-initiated Persona switches (not a native lock)'));player.append(guard);
    const paintRef=saved=>{toggle.checked=saved?.locked===true;toggle.disabled=!saved?.name;if(!saved?.name){ref.textContent='No saved Persona reference.';return;}ref.textContent=`Saved reference: ${saved.name}${saved.description?'\n'+saved.description:''}\n${persona&& (saved.name!==persona.name||(saved.id&&persona.id&&saved.id!==persona.id)||(saved.description&&persona.description&&saved.description!==persona.description))?'Different from the current Persona or its cached description. Start a new conversation if you want to keep roleplay separate.':'Reference only; native prompt is not verified.'}`;};
    readLocal(personaKey(scope)).then(v=>{if(current(d,scope))paintRef(v);}).catch(()=>{if(current(d,scope))ref.textContent='Persona reference storage unavailable.';});
    async function changeRef(transform){if(refBusy||!current(d,scope))return;refBusy=true;toggle.disabled=true;try{const old=await readLocal(personaKey(scope));if(!current(d,scope))return;const next=transform(old);if(!next?.name)throw Error('Save a Persona reference first.');if(!await DS.storageSet({[personaKey(scope)]:next},{immediate:true}))throw Error('Persona reference save not confirmed.');if(current(d,scope))paintRef(next);}finally{refBusy=false;if(current(d,scope)){try{const latest=await readLocal(personaKey(scope));if(current(d,scope))paintRef(latest);}catch{toggle.disabled=true;}}}}
    toggle.addEventListener('change',async()=>{const locked=toggle.checked;try{await changeRef(old=>old?.name?{...old,locked}:null);}catch(e){showToast(String(e?.message||e));}});
    player.append(action('Save current Persona reference',async()=>{if(!current(d,scope))return;const now=visiblePersona();if(!now)throw Error('Native Persona not visible.');if(!await DS.confirmLocalAction?.('Save this local Persona reference? This does not lock or change the native Persona.',()=>current(d,scope)&&visiblePersona()?.name===now.name))return;await changeRef(old=>({...now,locked:old?.locked===true}));}));
    const alternatives=(DS.state?.savedPersonas||[]).filter(x=>x?.name&&x.name!==persona?.name).slice(0,20);if(alternatives.length)line(player,`Other locally saved Personas (manual review, not ranked): ${alternatives.map(x=>x.name).join(', ')}`);
    addConversationBackup(player,d,scope);
    const snap=DS.getRpStateSnapshot?.();line(player,'Local RP State Tracker (ownership not inferred):');if(snap?.items?.length){for(const item of snap.items.slice(0,40))line(player,`${item.key}: ${item.value}`);if(snap.items.length>40)line(player,'More entries in RP State Tracker.');}else line(player,'No loaded local state.');
    function shortcut(parent,label,flag,fn){if(settings()[flag]&&typeof fn==='function')parent.append(action(label,()=>{if(!current(d,scope))return;d.close();return fn();}));else line(parent,`${label}: enable its feature in QoL Settings.`);}
    shortcut(player,'Open RP State Tracker','enableRpStateTracker',DS.openRpStateTracker);
    shortcut(character,'Open Context Keeper','enableContextKeeper',DS.openContextKeeper);
    if(settings().enableContextKeeper&&typeof DS.readContextKeeperDashboardSnapshot==='function'){
      const journal=box('Local story journal');character.append(journal);const js=line(journal,'Loading reviewed Context Keeper facts…');
      DS.readContextKeeperDashboardSnapshot().then(facts=>{if(!current(d,scope))return;js.textContent=`${facts.length} saved facts (up to 40 displayed; review state shown)`;for(const f of facts)line(journal,`${f.category} · ${f.source}${f.needsReview?' · needs review':''}${f.enabled?'':' · disabled'}: ${f.text}`);}).catch(()=>{if(current(d,scope))js.textContent='Local journal unavailable.';});
    }
    const native=DS.snapshotVisibleRulebook?.();line(character,native?.name?`Rulebook: ${native.name}`:'Native Rulebook name not exposed.');
    if(native?.storyClock?.label)line(character,native.storyClock.label);
    if(native?.status)line(character,native.status);
    if(native?.meters?.length){line(character,'Mounted native meters — character ownership not inferred:');for(const m of native.meters.slice(0,50))line(character,`${m.label}: ${m.value??'value not exposed'} (${m.id})`);}else line(character,'No mounted native meters. Open the native Rulebook HUD, then refresh this dashboard.');
    for(const j of (native?.journals||[]).slice(0,10)){line(character,`${j.label||j.meterId||'Journal'} — mounted entries only`);for(const e of (j.entries||[]).slice(-10))line(character,[e.when,e.label].filter(Boolean).join(' · '));}
    character.append(action('Refresh dashboard snapshot',()=>{if(current(d,scope))return openStory(!!bounds);}));
    if(DS.hasCustomPictures?.()&&typeof DS.openCustomPicturesMenu==='function')character.append(action('Open existing picture tools',()=>{if(current(d,scope)){d.close();DS.openCustomPicturesMenu('library');}}));else line(character,'Picture tools: enable the existing Picture Library / Character Pictures in Settings.');
    if(settings().enableCustomPictureLibrary)character.append(action('Show preferred gallery picture',async()=>{if(!current(d,scope))return;const kit=DS.customPictureKit;if(!kit)throw Error('Open Picture Library to load its feature first.');const store=await kit.loadStore();if(!current(d,scope))return;const items=store.pictureLibrary.filter(x=>x.characterId===scope.split('/')[0]&&x.defaultForCharacter);if(items.length!==1)throw Error('Set one preferred image in Picture Library.');let img=character.querySelector('[data-ds-story-gallery]');if(!img){img=node('img',undefined,{'data-ds-story-gallery':'1',alt:'Preferred character picture'});img.style.cssText='width:100%;max-height:260px;object-fit:contain;border-radius:6px';character.append(img);}img.src=kit.pictureUrl(items[0]);}));
    const memory=box('Native Memories (private)');d.append(memory);const ms=line(memory,'Not requested. Reading is manual; no Memory data is saved by this viewer.');const list=node('div');let result=null,offset=0,working=false;
    function renderMemories(){list.replaceChildren();for(const m of (result?.items||[]).slice(offset,offset+25)){const item=node('pre');item.style.cssText='white-space:pre-wrap;overflow-wrap:anywhere;margin:7px 0;padding:6px;border:1px solid #52525b;border-radius:5px;font-size:12px';item.textContent=JSON.stringify(m,null,2);list.append(item);}if(result?.items?.length){line(list,`Showing ${offset+1}–${Math.min(offset+25,result.items.length)} of ${result.items.length}`);if(offset>0)list.append(action('Previous 25',()=>{offset=Math.max(0,offset-25);renderMemories();}));if(offset+25<result.items.length)list.append(action('Next 25',()=>{offset+=25;renderMemories();}));}}
    memory.append(action('Read native Memories',async()=>{if(working||!current(d,scope))return;working=true;try{ms.textContent='Preparing Memory reader…';if(typeof DS.readCurrentChatNativeMemories!=='function')await DS.optionalModuleLoader?.ensure('chat-export');if(!current(d,scope))return;if(typeof DS.readCurrentChatNativeMemories!=='function')throw Error('Native Memory reader not available in this build.');result=await DS.readCurrentChatNativeMemories({active:()=>current(d,scope),progress:t=>{if(current(d,scope))ms.textContent=t;}});if(!current(d,scope))return;offset=0;ms.textContent=`${result.items.length} retrieved · ${result.paginationComplete?'pagination complete':'partial or unavailable'}${result.reason?' · '+result.reason:''}`;renderMemories();}finally{working=false;}}),list);
    if(bounds)dockDashboard(d,player,character,memory,bounds,scope);
  }
  function openStoryStyleChooser(){
    const s=settings();if(!s.enabled)return;if(!savedScope())return showToast('Open a saved conversation first.');
    if(s.enableConversationStyleProfiles&&!s.enableStoryDashboard)return openStyle();
    if(s.enableStoryDashboard&&!s.enableConversationStyleProfiles)return openStory();
    if(!s.enableStoryDashboard&&!s.enableConversationStyleProfiles)return;
    dashboardRoute=savedScope();const d=modal(CHOOSER_ID,'Conversation tools');d.style.width='min(380px,calc(100vw - 24px))';
    d.append(action('Conversation style',()=>{d.close();return openStyle();}),action('Story Dashboard',()=>{d.close();return openStory();}));
  }
  DS.openConversationStyle = openStyle;
  DS.openStoryDashboard = openStory;
  DS.openStoryStyleChooser = openStoryStyleChooser;
  function removeStoryStyleControls(){document.getElementById(HEADER_ID)?.remove();document.getElementById(STYLE_ID)?.close();document.getElementById(STORY_ID)?.close();document.getElementById(CHOOSER_ID)?.close();styleRevision++;styleRoute='';styleRead=null;styleRecord=null;styleAttempts=0;dashboardRoute='';}
  function applyStoryStyleControls(){
    const s=settings(),scope=savedScope();if(!scope||(!s.enableConversationStyleProfiles&&!s.enableStoryDashboard)){if(document.getElementById(HEADER_ID)||styleRoute||dashboardRoute)removeStoryStyleControls();return;}
    if(styleRoute&&styleRoute!==scope||dashboardRoute&&dashboardRoute!==scope)removeStoryStyleControls();
    if(s.enableConversationStyleProfiles&&scope!==styleRoute)void loadStyle(scope);
    if(!s.enableConversationStyleProfiles){styleRevision++;styleRoute='';styleRead=null;styleRecord=null;document.getElementById(STYLE_ID)?.close();}
    if(!s.enableStoryDashboard)document.getElementById(STORY_ID)?.close();
    const native=document.querySelector('[data-testid="ChatTopMenu-MoreButton"],button[aria-label="chat-dropdown"]');const anchor=native?.closest('div.relative')||native?.parentElement;if(!anchor?.parentElement)return;
    let host=document.getElementById(HEADER_ID);const signature=`${s.enableConversationStyleProfiles===true}:${s.enableStoryDashboard===true}`;
    if(document.getElementById('ds-android-qol-menu-button')){host?.remove();return;}
    if(host?.parentElement===anchor.parentElement&&host.dataset.signature===signature)return;host?.remove();
    host=action('▤',openStoryStyleChooser);host.id=HEADER_ID;host.dataset.dsOwned='1';host.dataset.signature=signature;host.title='Conversation style / Story Dashboard';host.setAttribute('aria-label',host.title);host.style.cssText='display:inline-flex;align-items:center;justify-content:center;box-sizing:border-box;width:28px;height:28px;flex:0 0 28px;padding:0;border:1px solid currentColor;border-radius:50%;background:transparent;color:inherit;font:16px/1 system-ui;cursor:pointer';
    anchor.parentElement.insertBefore(host,anchor);
  }
  // Watch only the current exact record, no polling. External edits reset the
  // optional reinforcement cadence and never mutate a native Persona.
  let styleListening=false;
  function styleStorageChanged(changes,area){if(area!=='local'||!styleRoute||!settings().enableConversationStyleProfiles)return;const change=changes[styleKey(styleRoute)];if(change&&styleRoute===savedScope()){styleRevision++;styleRead=null;styleRecord=cleanStyle(change.newValue);styleAttempts=0;}}


  function effectiveInstruction() {
    const s = settings();
    const overrides = normalizeOverrides(s.replyInstructionBotOverrides);
    const character = currentCharacter();
    const override = normalizeText(overrides[character.key]?.text);
    const global = normalizeText(s.replyInstructionText);
    return {
      character,
      text: override || global,
      source: override ? "bot" : "global",
      hasOverride: !!override
    };
  }

  function buildDirective(text) {
    const clean = normalizeText(text);
    if (!clean) return "";
    if (settings().replyInstructionOocWrapper === false) return clean;
    if (/^\s*\[\s*OOC\s*[:\]]/i.test(clean)) return clean;
    return `[OOC: Reply instructions: ${clean}]`;
  }

  function buildGlobalDirective(text) {
    const clean = normalizeGlobalText(text);
    if (!clean) return "";
    if (settings().globalMemoryOocWrapper === false) return clean;
    if (/^\s*\[\s*OOC\s*[:\]]/i.test(clean)) return clean;
    return `[OOC: Global baseline notes for this chat: ${clean}]`;
  }

  function directiveHash(text) {
    let hash = 2166136261;
    const value = String(text || "");
    for (let i = 0; i < value.length; i++) {
      hash ^= value.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    return (hash >>> 0).toString(36);
  }

  function sessionKey(characterKey, directive, prefix = SESSION_PREFIX) {
    const chatPath = String(location.pathname || "").replace(/\/+$/, "") || "/chat";
    return `${prefix}${encodeURIComponent(String(characterKey || "chat"))}:${encodeURIComponent(chatPath)}:${directiveHash(directive)}`;
  }

  function sessionAlreadySent(characterKey, directive) {
    try { return sessionStorage.getItem(sessionKey(characterKey, directive)) === "1"; }
    catch { return false; }
  }

  function markSessionSent(characterKey, directive) {
    try { sessionStorage.setItem(sessionKey(characterKey, directive), "1"); } catch {}
  }

  function globalSessionAlreadySent(characterKey, directive) {
    try { return sessionStorage.getItem(sessionKey(characterKey, directive, GLOBAL_SESSION_PREFIX)) === "1"; } catch { return false; }
  }

  function markGlobalSessionSent(characterKey, directive) {
    try { sessionStorage.setItem(sessionKey(characterKey, directive, GLOBAL_SESSION_PREFIX), "1"); } catch {}
  }

  function findComposer() {
    const direct = document.querySelector("textarea[placeholder='Message...']");
    if (direct) return direct;
    return [...document.querySelectorAll("textarea")].find(el => {
      if (el.closest?.("[id^='message-']")) return false;
      const placeholder = String(el.getAttribute("placeholder") || "").toLowerCase();
      return placeholder.includes("message") || Number(el.getAttribute("maxlength") || 0) >= 5000;
    }) || null;
  }

  function findSendButton() {
    return document.querySelector("button[aria-label='send-message']") || null;
  }

  function setTextareaValue(textarea, nextValue) {
    if (!textarea) return false;
    const oldValue = String(textarea.value || "");
    try {
      const descriptor = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value");
      if (descriptor?.set) descriptor.set.call(textarea, nextValue);
      else textarea.value = nextValue;
      if (textarea._valueTracker?.setValue) textarea._valueTracker.setValue(oldValue);
      textarea.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText", data: null }));
      return true;
    } catch {
      try {
        textarea.value = nextValue;
        textarea.dispatchEvent(new Event("input", { bubbles: true }));
        return true;
      } catch {
        return false;
      }
    }
  }

  function showToast(message) {
    document.querySelectorAll(".ds-reply-instructions-toast").forEach(node => node.remove());
    const toast = document.createElement("div");
    toast.className = "ds-reply-instructions-toast";
    toast.textContent = String(message || "");
    Object.assign(toast.style, {
      position: "fixed", left: "50%", bottom: "82px", transform: "translateX(-50%)",
      zIndex: "2147483000", maxWidth: "min(90vw, 520px)", padding: "9px 12px",
      borderRadius: "9px", background: "rgba(24,24,28,.96)", color: "#fff",
      border: "1px solid rgba(255,255,255,.18)", fontSize: "13px", boxShadow: "0 6px 24px rgba(0,0,0,.35)"
    });
    document.body.appendChild(toast);
    setTimeout(() => toast.remove(), 2400);
  }

  function appendDirectiveToComposer({ manual = false } = {}) {
    const s = settings();
    if (!manual && !s.enableReplyInstructions) return { changed: false, reason: "disabled" };

    const info = effectiveInstruction();
    const directive = buildDirective(info.text);
    if (!directive) return { changed: false, reason: "empty" };

    const mode = ["every", "session", "manual"].includes(s.replyInstructionSendMode) ? s.replyInstructionSendMode : "session";
    if (!manual) {
      if (mode === "manual") return { changed: false, reason: "manual" };
      if (mode === "session" && sessionAlreadySent(info.character.key, directive)) return { changed: false, reason: "already-sent" };
    }

    const textarea = findComposer();
    if (!textarea || textarea.disabled) return { changed: false, reason: "composer" };
    const current = String(textarea.value || "");
    if (!current.trim()) return { changed: false, reason: "empty-message" };
    if (current.includes(directive)) return { changed: false, reason: "already-present", directive, info };

    const separator = current.endsWith("\n") ? "\n" : "\n\n";
    const next = `${current}${separator}${directive}`;
    const maxLength = Number(textarea.getAttribute("maxlength") || 0) || 10000;
    if (next.length > maxLength) {
      showToast(`Reply instruction was not added: message would exceed SpicyChat's ${maxLength.toLocaleString()} character limit.`);
      return { changed: false, reason: "maxlength" };
    }

    if (!setTextareaValue(textarea, next)) return { changed: false, reason: "set-failed" };
    textarea.selectionStart = textarea.selectionEnd = next.length;
    return { changed: true, directive, info };
  }

  function appendGlobalMemoryToComposer({ manual = false } = {}) {
    const s = settings();
    if (!manual && !s.enableGlobalMemory) return { changed: false, reason: "disabled" };
    const directive = buildGlobalDirective(s.globalMemoryText);
    if (!directive) return { changed: false, reason: "empty" };
    const textarea = findComposer();
    if (!textarea || textarea.disabled) return { changed: false, reason: "composer" };
    const current = String(textarea.value || "");
    if (!current.trim()) return { changed: false, reason: "empty-message" };
    if (current.includes(directive)) return { changed: false, reason: "already-present", directive };
    const separator = current.endsWith("\n") ? "\n" : "\n\n";
    const next = `${current}${separator}${directive}`;
    const maxLength = Number(textarea.getAttribute("maxlength") || 0) || 10000;
    if (next.length > maxLength) { showToast(`Global Memory was not added: message would exceed SpicyChat's ${maxLength.toLocaleString()} character limit.`); return { changed: false, reason: "maxlength" }; }
    if (!setTextareaValue(textarea, next)) return { changed: false, reason: "set-failed" };
    textarea.selectionStart = textarea.selectionEnd = next.length;
    return { changed: true, directive };
  }

  function maybePrepareAutomaticSend(event) {
    if (!DS.canStartForegroundWork()) return false;
    if (syntheticSendPending) return false;
    const s = settings();
    if (!s.enabled || !DS.isSingleChatPage?.()) return false;
    const textarea = findComposer();
    if (!textarea || textarea.disabled) return false;
    let current = String(textarea.value || "");
    if (!current.trim()) return false;
    const maxLength = Number(textarea.getAttribute("maxlength") || 0) || 10000;
    const character = currentCharacter();
    const candidates = [];
    const userInitiated=event?.isTrusted===true && event.type==='click';
    const styleCandidate = userInitiated ? conversationStyleCandidate() : null;
    if (styleCandidate) candidates.push(styleCandidate);
    const scene = s.enableChatSceneNotes && s.chatSceneNotesAutoInclude ? DS.getChatSceneSendCandidate?.() : null;
    if (scene?.text) candidates.push({ kind: "scene", directive: scene.text, scene });

    const countKey = `ds-qol-context-sends:${encodeURIComponent(location.pathname)}`;
    let sentCount = 0;
    try { sentCount = Math.max(0, Number(sessionStorage.getItem(countKey)) || 0); } catch {}
    const interval = [1,3,5,10].includes(Number(s.contextKeeperRecallEverySends)) ? Number(s.contextKeeperRecallEverySends) : 5;
    if (s.enableContextKeeper && s.contextKeeperAutoRecall && sentCount % interval === 0) {
      const recall = DS.getContextKeeperSendCandidate?.(current);
      if (recall?.directive) candidates.push({ kind: "context-recall", directive: recall.directive });
    }
    if(s.enableLocalLorebookRecall){
      const local = DS.getLocalLorebookSendCandidate?.(current);
      if(local?.directive){
        // An identical OOC block must not be appended twice; avoid recursion
        // and repeated lorebook context from a user's existing draft.
        if(!current.includes(local.directive))candidates.push({kind:'local-lorebook',directive:local.directive});
      }
    }
    const queue = s.enableLorebookConsistency ? DS.getLorebookConsistencyQueue?.() : null;
    if (queue?.text) candidates.push({ kind: "lorebook", directive: String(queue.text), queueId: queue.id || "" });

    const rpState = s.enableRpStateTracker ? DS.getRpStateInjectionCandidate?.() : null;
    if (rpState?.text) candidates.push({ kind: "rp-state", directive: String(rpState.text), stateHash: String(rpState.hash || "") });

    if (s.enableGlobalMemory) {
      const directive = buildGlobalDirective(s.globalMemoryText);
      const mode = ["every", "session", "manual"].includes(s.globalMemorySendMode) ? s.globalMemorySendMode : "session";
      if (directive && mode !== "manual" && !(mode === "session" && globalSessionAlreadySent(character.key, directive))) {
        candidates.push({ kind: "global", directive, mode });
      }
    }

    if (s.enableReplyInstructions) {
      const info = effectiveInstruction();
      const directive = buildDirective(info.text);
      const mode = ["every", "session", "manual"].includes(s.replyInstructionSendMode) ? s.replyInstructionSendMode : "session";
      if (directive && mode !== "manual" && !(mode === "session" && sessionAlreadySent(info.character.key, directive))) {
        candidates.push({ kind: "reply", directive, mode, info });
      }
    }

    // Count user-triggered sends without intercepting them if no directives apply.
    // This does not send on its own, and it never changes the user's draft until preflight.
    try { if (s.enableContextKeeper && s.contextKeeperAutoRecall) sessionStorage.setItem(countKey, String(sentCount + 1)); } catch {}
    if (!candidates.length) { if(userInitiated)noteStyleSendAttempt(); return false; }
    const added = [];
    const alreadyPresent = [];
    const skipped = [];
    // A common bounded budget protects the user's outgoing message when this
    // new optional recall engine is enabled alongside other QoL OOC helpers.
    // One consistent cap for Scene Notes, Context Keeper, Lorebook Recall,
    // reply instructions, global Memory and RP-state directives. Optional for
    // existing users; recall continues to carry its conservative default cap.
    const sharedActive = s.enableSharedOocBudget === true || s.enableLocalLorebookRecall === true;
    const budget = sharedActive ? Math.max(600,Math.min(5000,Number(s.sharedOocBudgetChars)||2800)) : Infinity;
    let guidanceCharacters = 0;
    for (const candidate of candidates) {
      if (current.includes(candidate.directive)) { alreadyPresent.push(candidate); continue; }
      const separator = current.endsWith("\n") ? "\n" : "\n\n";
      const next = `${current}${separator}${candidate.directive}`;
      if (next.length > maxLength || guidanceCharacters + candidate.directive.length > budget) { skipped.push(candidate); continue; }
      current = next; guidanceCharacters += candidate.directive.length; added.push(candidate);
    }

    for (const candidate of alreadyPresent) {
      if (candidate.kind === "global" && candidate.mode === "session") markGlobalSessionSent(character.key, candidate.directive);
      if (candidate.kind === "reply" && candidate.mode === "session") markSessionSent(candidate.info.character.key, candidate.directive);
      if (candidate.kind === "rp-state") DS.markRpStateInjected?.(candidate.stateHash);
      if (candidate.kind === "scene") DS.markChatSceneSent?.(candidate.scene);
    }
    if (!added.length) {
      if(userInitiated)noteStyleSendAttempt(skipped.some(x=>x.kind==='conversation-style'));
      if (skipped.length) showToast("QoL guidance was skipped because the message or shared guidance budget is full.");
      return false;
    }
    if (!setTextareaValue(textarea, current)) return false;
    textarea.selectionStart = textarea.selectionEnd = current.length;
    if (added.some(candidate => candidate.kind === "context-recall")) {
      showToast("Context Keeper added a story reminder. Turn off Automatic Recall in Settings to stop this.");
    }
    if (skipped.length) showToast(`${skipped.length} QoL guidance block${skipped.length === 1 ? " was" : "s were"} skipped because the message or shared guidance budget is full.`);

    event?.preventDefault?.(); event?.stopPropagation?.(); event?.stopImmediatePropagation?.();
    // A preflight modifies the draft, then briefly defers the native click so
    // React sees the new text. Navigation or a second edit in that gap must
    // NEVER turn a prepared send into a send in a different conversation.
    const preparedOwnership = DS.foregroundWorkToken();
    const preparedRoute = location.pathname;
    const preparedComposer = textarea;
    const preparedText = current;
    syntheticSendPending = true;
    window.setTimeout(() => {
      try {
        if (!DS.foregroundWorkCurrent(preparedOwnership) || DS.isQolPausedForTab?.() || !settings().enabled ||
            !DS.isSingleChatPage?.() || location.pathname !== preparedRoute ||
            !preparedComposer.isConnected || preparedComposer.disabled ||
            findComposer() !== preparedComposer || preparedComposer.value !== preparedText) {
          return; // Keep the user's draft; do not click Send or mark notes sent.
        }
        const button = findSendButton();
        if (button && !button.disabled && button.isConnected) {
          for (const candidate of added) {
            if (candidate.kind === "global" && candidate.mode === "session") markGlobalSessionSent(character.key, candidate.directive);
            if (candidate.kind === "reply" && candidate.mode === "session") markSessionSent(candidate.info.character.key, candidate.directive);
            if (candidate.kind === "lorebook") DS.markLorebookConsistencyQueueSent?.(candidate.queueId);
            if (candidate.kind === "rp-state") DS.markRpStateInjected?.(candidate.stateHash);
            if (candidate.kind === "scene") DS.markChatSceneSent?.(candidate.scene);
          }
          if(userInitiated)noteStyleSendAttempt(skipped.some(x=>x.kind==='conversation-style'));
          button.click();
        }
      } finally { window.setTimeout(() => { syntheticSendPending = false; }, 80); }
    }, 24);
    return true;
  }

  function onSendClick(event) {
    const button = event.target?.closest?.("button[aria-label='send-message']");
    if (!button || button.disabled || syntheticSendPending) return;
    maybePrepareAutomaticSend(event);
  }
  function onSendKey(event) {
    if (event.key !== "Enter" || event.shiftKey || event.ctrlKey || event.altKey || event.metaKey || event.isComposing) return;
    const textarea = event.target?.matches?.("textarea[placeholder='Message...']") ? event.target : null;
    if (!textarea || syntheticSendPending) return;
    maybePrepareAutomaticSend(event);
  }
  function syncSendListeners() {
    const s=settings(), chat=!!s.enabled&&!!DS.isSingleChatPage?.()&&DS.canStartForegroundWork();
    const wanted=chat&&!!(s.enableReplyInstructions||s.enableGlobalMemory||s.enableRpStateTracker||s.enableLocalLorebookRecall||s.enableLorebookConsistency||s.enableConversationStyleProfiles||(s.enableContextKeeper&&s.contextKeeperAutoRecall)||(s.enableChatSceneNotes&&s.chatSceneNotesAutoInclude));
    if(wanted!==listenersInstalled){
      const action=wanted?'addEventListener':'removeEventListener';
      document[action]('click',onSendClick,true);document[action]('keydown',onSendKey,true);listenersInstalled=wanted;
    }
    const watchStyle=chat&&s.enableConversationStyleProfiles===true;
    if(watchStyle!==styleListening){
      if(watchStyle)chrome.storage.onChanged.addListener(styleStorageChanged);
      else chrome.storage.onChanged.removeListener(styleStorageChanged);
      styleListening=watchStyle;
      if(!watchStyle){styleRevision++;styleRoute='';styleRead=null;styleRecord=null;styleAttempts=0;}
    }
  }
  DS.syncReplyInstructionRuntime=syncSendListeners;
  DS.getReplyInstructionRuntimeStatus=()=>({sendListeners:listenersInstalled,styleListener:styleListening});

  async function saveBotOverride(text) {
    const current = { ...settings() };
    const overrides = normalizeOverrides(current.replyInstructionBotOverrides);
    const character = currentCharacter();
    const clean = normalizeText(text);
    if (clean) overrides[character.key] = { text: clean, updatedAt: Date.now() };
    else delete overrides[character.key];
    current.replyInstructionBotOverrides = normalizeOverrides(overrides);
    const ok = await DS.saveSettingsPatch?.({ replyInstructionBotOverrides: current.replyInstructionBotOverrides });
    if (ok) DS.state.settings = { ...DS.DEFAULT_SETTINGS, ...current };
    return !!ok;
  }

  function closePopover() {
    document.querySelectorAll(`.${POPOVER_CLASS}`).forEach(node => node.remove());
  }

  function makePopover(button) {
    closePopover();
    const info = effectiveInstruction();
    const pop = document.createElement("div");
    pop.className = POPOVER_CLASS;
    Object.assign(pop.style, {
      position: "fixed", zIndex: "2147483000", width: "min(330px, calc(100vw - 24px))",
      padding: "10px", borderRadius: "10px", background: "#18191d", color: "#fff",
      border: "1px solid rgba(255,255,255,.16)", boxShadow: "0 10px 30px rgba(0,0,0,.45)",
      fontSize: "13px"
    });

    const title = document.createElement("strong");
    title.textContent = "Reply Instructions";
    const status = document.createElement("div");
    status.style.margin = "5px 0 9px";
    status.style.opacity = ".75";
    status.textContent = info.text
      ? `${info.hasOverride ? "Bot override" : "Global instruction"} · ${info.character.name || "current bot"}`
      : "No instruction set yet.";

    const actions = document.createElement("div");
    Object.assign(actions.style, { display: "flex", gap: "6px", flexWrap: "wrap" });
    const addButton = (label, fn, disabled = false) => {
      const el = document.createElement("button");
      el.type = "button";
      el.textContent = label;
      el.disabled = disabled;
      Object.assign(el.style, {
        padding: "6px 8px", borderRadius: "7px", border: "1px solid rgba(255,255,255,.18)",
        background: "rgba(255,255,255,.08)", color: "inherit", cursor: disabled ? "default" : "pointer",
        opacity: disabled ? ".5" : "1"
      });
      el.addEventListener("click", fn);
      actions.appendChild(el);
    };

    addButton("Insert now", () => {
      const result = appendDirectiveToComposer({ manual: true });
      showToast(result.changed ? "Reply instruction added to your draft." : "Nothing was inserted.");
      closePopover();
    }, !info.text);

    addButton("Edit for this bot", async () => {
      const overrides = normalizeOverrides(settings().replyInstructionBotOverrides);
      const currentOverride = normalizeText(overrides[info.character.key]?.text);
      const next = window.prompt(
        `Reply instruction for ${info.character.name || "this bot"}.\n\nLeave it empty to use your global instruction instead.`,
        currentOverride
      );
      if (next == null) return;
      const ok = await saveBotOverride(next);
      showToast(ok ? (normalizeText(next) ? "Bot-specific reply instruction saved." : "Bot override cleared; using the global instruction.") : "Could not save the reply instruction.");
      closePopover();
      DS.scheduleRun?.({ priority: "critical", source: "reply-instruction-override" });
    });

    if (info.hasOverride) {
      addButton("Use global", async () => {
        const ok = await saveBotOverride("");
        showToast(ok ? "Bot override cleared; using the global instruction." : "Could not update the reply instruction.");
        closePopover();
      });
    }

    const povRoute=location.href;
    const pov=document.createElement("select");pov.setAttribute("aria-label","Narrative perspective preset");pov.style.cssText="width:100%;margin-top:8px;color:inherit;background:#18191d;";
    const presets={"Narrator — third person":"Narrate in third person from an external narrator perspective. Keep the player’s thoughts, speech and choices under the player’s control.","Character — first person":"Write from the responding character’s first-person perspective. Only describe what that character can reasonably know or perceive.","Character — third person":"Use third-person limited narration centered on the responding character. Do not invent the player’s thoughts or decisions.","Player-centered narrator":"Describe the scene through what the player can observe, without narrating their unchosen actions, thoughts or speech."};
    pov.append(new Option("Narrative POV preset…",""),...Object.keys(presets).map(k=>new Option(k,k)));
    pov.addEventListener("change",()=>{const text=presets[pov.value];if(!text||location.href!==povRoute)return;const composer=findComposer();if(!composer||composer.disabled)return;const draft=String(composer.value||""),directive=buildDirective(text),next=draft+(draft.trim()?"\n\n":"")+directive;if(next.length>(Number(composer.getAttribute("maxlength"))||10000)){showToast("Perspective instruction would exceed the message limit.");return;}if(!draft.includes(directive)&&setTextareaValue(composer,next)){showToast("Perspective instruction added to draft; review before sending.");closePopover();}pov.value="";});
    const note = document.createElement("div");
    note.style.marginTop = "9px";
    note.style.opacity = ".68";
    note.style.lineHeight = "1.35";
    note.textContent = "QoL sends this as normal message text/OOC guidance. SpicyChat does not currently expose a permanent hidden system-instruction slot to QoL.";

    pop.append(title, status, actions, pov, note);
    document.body.appendChild(pop);

    const rect = button.getBoundingClientRect();
    const width = Math.min(330, window.innerWidth - 24);
    let left = Math.max(12, Math.min(window.innerWidth - width - 12, rect.left));
    let top = rect.top - pop.offsetHeight - 8;
    if (top < 12) top = Math.min(window.innerHeight - pop.offsetHeight - 12, rect.bottom + 8);
    pop.style.left = `${left}px`;
    pop.style.top = `${Math.max(12, top)}px`;
  }

  function makeGlobalMemoryPopover(button) {
    document.querySelectorAll(`.${GLOBAL_POPOVER_CLASS}`).forEach(node => node.remove());
    const pop = document.createElement("div"); pop.className = GLOBAL_POPOVER_CLASS;
    Object.assign(pop.style, { position: "fixed", zIndex: "2147483000", width: "min(340px, calc(100vw - 24px))", padding: "10px", borderRadius: "10px", background: "#18191d", color: "#fff", border: "1px solid rgba(255,255,255,.16)", boxShadow: "0 10px 30px rgba(0,0,0,.45)", fontSize: "13px" });
    const title = document.createElement("strong"); title.textContent = "Global Memory";
    const note = document.createElement("div"); note.style.cssText = "margin:5px 0 9px;opacity:.72;line-height:1.35";
    note.textContent = normalizeGlobalText(settings().globalMemoryText) ? "Baseline notes shared across chats. They are sent as visible message/OOC text when used." : "No baseline notes are set yet.";
    const actions = document.createElement("div"); actions.style.cssText = "display:flex;gap:7px;flex-wrap:wrap";
    const insert = document.createElement("button"); insert.type = "button"; insert.textContent = "Insert now"; insert.disabled = !normalizeGlobalText(settings().globalMemoryText);
    insert.addEventListener("click", () => { const result = appendGlobalMemoryToComposer({ manual: true }); showToast(result.changed ? "Global Memory added to your draft." : "Nothing was inserted."); pop.remove(); });
    const edit = document.createElement("button"); edit.type = "button"; edit.textContent = "Open Settings"; edit.addEventListener("click", () => DS.openOptionsTarget?.("personas-memory"));
    for (const buttonEl of [insert, edit]) Object.assign(buttonEl.style, { padding: "6px 8px", borderRadius: "7px", border: "1px solid rgba(255,255,255,.18)", background: "rgba(255,255,255,.08)", color: "inherit", cursor: "pointer" });
    actions.append(insert, edit); pop.append(title, note, actions); document.body.appendChild(pop);
    const rect = button.getBoundingClientRect(); const width = Math.min(340, window.innerWidth - 24); pop.style.left = `${Math.max(12, Math.min(window.innerWidth - width - 12, rect.left))}px`;
    let top = rect.top - pop.offsetHeight - 8; if (top < 12) top = Math.min(window.innerHeight - pop.offsetHeight - 12, rect.bottom + 8); pop.style.top = `${Math.max(12, top)}px`;
  }

  function removeButton() {
    removeStoryStyleControls();
    document.querySelectorAll(`.${WRAPPER_CLASS},.${GLOBAL_WRAPPER_CLASS}`).forEach(node => node.remove());
    closePopover();
    document.querySelectorAll(`.${GLOBAL_POPOVER_CLASS}`).forEach(node => node.remove());
    DS.state.replyInstructionsWasActive = false;
  }

  function placeComposerButton({ wrapperClass, buttonClass, label, title, onClick }) {
    const textarea = findComposer(); if (!textarea) return false;
    if (document.querySelector(`.${buttonClass}`)?.isConnected) return true;
    const inputWrap = textarea.closest("div.w-full.flex") || textarea.parentElement?.parentElement?.parentElement;
    const row = inputWrap?.parentElement; if (!row) return false;
    const wrapper = document.createElement("div"); wrapper.className = `inline-flex max-w-full ${wrapperClass}`;
    const button = document.createElement("button"); button.type = "button";
    button.className = `inline-flex items-center justify-center transition-all duration-200 rounded-full bg-transparent text-black dark:text-white w-9 h-9 cursor-pointer ${buttonClass}`;
    button.setAttribute("aria-label", title); button.title = title; button.textContent = label;
    button.addEventListener("click", event => { event.preventDefault(); event.stopPropagation(); onClick(button); });
    wrapper.appendChild(button); row.insertBefore(wrapper, inputWrap); return true;
  }

  function applyButton() {
    const s = settings();
    const onChat = !!s.enabled && !!DS.isSingleChatPage?.();
    if (!onChat) { removeButton(); return; }
    if (s.enableReplyInstructions && s.replyInstructionShowChatButton !== false) {
      placeComposerButton({ wrapperClass: WRAPPER_CLASS, buttonClass: BUTTON_CLASS, label: "RI", title: "Reply Instructions", onClick: makePopover });
    } else document.querySelectorAll(`.${WRAPPER_CLASS}`).forEach(node => node.remove());
    if (s.enableGlobalMemory && s.globalMemoryShowChatButton !== false) {
      placeComposerButton({ wrapperClass: GLOBAL_WRAPPER_CLASS, buttonClass: GLOBAL_BUTTON_CLASS, label: "GM", title: "Global Memory", onClick: makeGlobalMemoryPopover });
    } else document.querySelectorAll(`.${GLOBAL_WRAPPER_CLASS}`).forEach(node => node.remove());
    applyStoryStyleControls();
    DS.state.replyInstructionsWasActive = !!(s.enableReplyInstructions || s.enableGlobalMemory || s.enableConversationStyleProfiles || s.enableStoryDashboard);
  }

  DS.applyReplyInstructions = function applyReplyInstructions() {
    syncSendListeners();
    applyButton();
  };

  DS.removeReplyInstructions = removeButton;

  syncSendListeners();
})();

}
