// Persona counter Settings. No runtime work if personas are excluded from Custom Lite.
(() => {
  'use strict';
  const profile = window.__DSQ_BUILD_PROFILE__;
  if (profile?.generated && Array.isArray(profile.features) &&
      !profile.features.includes('personas')) return;
  const host = document.getElementById('ds-feature-panel-personas');
  if (!host) return;
  const label = document.createElement('label');
  label.className = 'row';
  const checkbox = document.createElement('input');
  checkbox.type = 'checkbox';
  checkbox.id = 'showPersonaLimitIndicator';
  const text = document.createElement('span');
  text.textContent = 'Show Persona count and plan limit on My Personas';
  label.append(checkbox, text);
  const hint = document.createElement('p');
  hint.className = 'hint';
  hint.textContent = 'Detects your account limit when SpicyChat provides it. Otherwise, a plan dropdown appears on My Personas while this feature is enabled.';
  const rulesCard = document.createElement('section');
  rulesCard.className = 'sub-card';
  const heading = document.createElement('h3');
  heading.textContent = 'Automatic Persona assignment';
  const enableLabel = document.createElement('label');
  enableLabel.className = 'row';
  const enable = document.createElement('input');
  enable.id = 'enableAutoPersonaAssignment'; enable.type = 'checkbox';
  const enableText = document.createElement('span');
  enableText.textContent = 'Automatically choose a Persona when starting a new chat (experimental)';
  enableLabel.append(enable, enableText);
  const rulesLabel = document.createElement('label');
  rulesLabel.textContent = 'Automatic Persona rules (one per line)';
  const rules = document.createElement('textarea');
  rules.id = 'autoPersonaRules'; rules.rows = 5; rules.maxLength = globalThis.DSQPersonaRules?.limits.characters || 256000; rules.spellcheck = false;
  rules.placeholder = 'Persona name | tag | WLW\nPersona name | title-word | GL';
  rulesLabel.append(rules);
  const ruleHint = document.createElement('p'); ruleHint.className = 'hint';
  ruleHint.textContent = 'Format: Persona name or UUID | tag, name, title, description or id | value. Exact bot ID rules win; otherwise the first matching rule wins. Tags and IDs match exactly. For text, use name-word, title-word or description-word for whole words; -exact for the entire field; -contains for substrings. Old text rules with 1–3 Latin letters now match whole words; longer old rules still match substrings. Use the exact Persona name or ID. QoL reads the native character response (or uses a direct metadata read), without waiting for chat tags to display. It opens the native three-dot menu on an unsaved greeting, chooses Change Persona, and confirms the matched Persona once. Loaded inactive desktop tabs can complete this flow without being selected. On an active tab the native picker may briefly be visible; Android runs this workflow while the tab is active, and can resume an interrupted metadata read on return. The APK does not currently support the optional Your Stats last-used-Persona history fallback. Explicit rules remain available. A native new-chat picker can also be completed directly. Manual interaction cancels a pending assignment. Existing saved chats are never changed. No match leaves the native selection alone.';
  ruleHint.textContent += ' Add more field/value pairs on the same line to require all conditions. Prefix any condition with not- for exclusions (except fallback-id). fallback-id rules apply only after ordinary rules. Unknown metadata never satisfies an exclusion.';
  const builder=document.createElement('div');builder.className='sub-card';
  const el=(tag,text)=>{const x=document.createElement(tag);if(text)x.textContent=text;return x;};
  const persona=el('input');persona.placeholder='Persona name or ID';persona.setAttribute('aria-label','Persona name or ID');persona.setAttribute('list','ds-auto-persona-names');
  const names=el('datalist');names.id='ds-auto-persona-names';
  try{chrome.storage.local.get(['personas','savedPersonas'],data=>{const seen=new Set();for(const p of [...(Array.isArray(data?.personas)?data.personas:[]),...(Array.isArray(data?.savedPersonas)?data.savedPersonas:[])]){if(typeof p?.name!=='string'||seen.has(p.name))continue;seen.add(p.name);const option=el('option');option.value=p.name;names.append(option);}});}catch{}
  const engine=globalThis.DSQPersonaRules;
  const ruleWarnings=el('p');ruleWarnings.className='hint';ruleWarnings.setAttribute('role','status');
  function warningText(validation){
    if(!validation?.ok)return validation?.error||'Rule validation unavailable.';
    const warnings=validation.warnings||[];
    return warnings.slice(0,5).map(w=>w.message).join(' ') + (warnings.length>5?' '+(warnings.length-5)+' more tag warnings.':'');
  }
  const refreshRuleWarnings=()=>{ruleWarnings.textContent=warningText(engine?.validate(rules.value));};
  rules.addEventListener('change',refreshRuleWarnings);
  const conditions=el('div'),conditionReaders=new WeakMap();
  const addCondition=()=>{
    if(conditions.children.length>=6)return;
    const row=el('div');row.className='row';row.style.flexWrap='wrap';
    const field=el('select');field.setAttribute('aria-label','Rule condition');
    for(const f of ['tag','name','title','description','id','not-tag','not-name','not-title','not-description','not-id','fallback-id']){const o=el('option',f);o.value=f;field.append(o);}
    const mode=el('select');mode.setAttribute('aria-label','Text matching mode');
    for(const [v,label] of [['word','Whole word / phrase'],['exact','Exact field'],['contains','Contains text']]){const o=el('option',label);o.value=v;mode.append(o);}
    const tag=el('select');tag.setAttribute('aria-label','Official chatbot tag');
    const value=el('input');value.placeholder='Match value';value.setAttribute('aria-label','Match value');
    const tagHint=el('small');tagHint.className='hint';tagHint.style.flexBasis='100%';tagHint.setAttribute('role','status');
    const isTag=()=>['tag','not-tag'].includes(field.value);
    const isText=()=>['name','title','description','not-name','not-title','not-description'].includes(field.value);
    function populateTags(){if(tag.options.length)return;const first=el('option','Choose a tag…');first.value='';tag.append(first);for(const t of engine?.officialTags||[]){const o=el('option',t);o.value=t;tag.append(o);}const custom=el('option','Other / future tag…');custom.value='__custom__';tag.append(custom);}
    function sync(){
      if(isTag())populateTags();
      tag.hidden=!isTag();mode.hidden=!isText();value.hidden=isTag()&&tag.value!=='__custom__';
      value.placeholder=isTag()?'Enter a tag not in the list':isText()?'Match text':'Bot UUID';
      tagHint.textContent=isTag()&&tag.value==='__custom__'&&value.value.trim()&&!engine?.isKnownTag(value.value)?'Unrecognized tag; allowed for future compatibility.':'';tagHint.hidden=!tagHint.textContent;
    }
    field.onchange=()=>{value.value='';sync();};tag.onchange=()=>{value.value='';sync();};value.addEventListener('input',sync);
    const remove=el('button','Remove');remove.type='button';remove.onclick=()=>{if(conditions.children.length>1)row.remove();};
    conditionReaders.set(row,()=>[field.value+(isText()?'-'+mode.value:''),isTag()&&tag.value!=='__custom__'?tag.value:value.value.trim()]);
    row.append(field,mode,tag,value,remove,tagHint);conditions.append(row);sync();
  };addCondition();
  const more=el('button','Add condition');more.type='button';more.onclick=addCondition;
  const add=el('button','Add rule');add.type='button';const status=el('p');status.setAttribute('role','status');
  add.onclick=()=>{const parts=[persona.value.trim()];for(const row of conditions.children)parts.push(...conditionReaders.get(row)());const line=parts.join(' | ');const engine=globalThis.DSQPersonaRules;if(parts.some(v=>!v||/[|\r\n]/.test(v))||engine?.parse(line).length!==1){status.textContent='Enter a valid Persona and all match values.';return;}const next=engine.merge(rules.value,line);if(!next.ok){status.textContent=next.error;return;}rules.value=next.text;rules.dispatchEvent(new Event('input',{bubbles:true}));rules.dispatchEvent(new Event('change',{bubbles:true}));status.textContent=next.added?'Rule added. Save your settings to apply it.':'Rule already exists.';};
  const preview=el('details');preview.append(el('summary','Preview rule matching (no requests)'));const fields={};for(const f of ['id','tags','name','title','description']){const x=el('input');x.placeholder=f==='tags'?'Tags, comma-separated':f;x.setAttribute('aria-label','Preview '+f);fields[f]=x;preview.append(x);}const test=el('button','Test rules');test.type='button';const result=el('p');result.setAttribute('role','status');test.onclick=()=>{const e=globalThis.DSQPersonaRules;const v=Object.fromEntries(Object.entries(fields).map(([k,x])=>[k,x.value]));const metadata=Object.fromEntries(Object.entries(v).filter(([k,value])=>k!=='id'&&value!==''));const matched=e?.match(e.parse(rules.value),v.id,metadata);result.textContent=matched?matched.persona+' — '+matched.conditions.map(c=>c.field+' = '+c.value).join(' AND '):'No confirmed match with these fields.';};preview.append(test,result);
  builder.append(el('h4','Build a rule'),persona,names,conditions,more,add,status,preview);
  const rememberLabel=el('label');rememberLabel.className='row';const remember=el('input');remember.type='checkbox';remember.id='rememberLastPersonaPerBot';rememberLabel.append(remember,el('span','Remember the last known Persona per bot (Your Stats history)'));
  const rememberHint=el('p','Optional fallback, after all explicit and imported rules. Uses the connected account’s recovered user-message history, not greeting-only chats. Personas with explicit non-fallback rules are reserved for those rules. Requires a verified account; one account check may be needed. No history fetch is started.');rememberHint.className='hint';
  const importBox=el('details');importBox.append(el('summary','Import reviewed Persona rules'));const file=el('input');file.type='file';file.accept='.txt,text/plain';file.setAttribute('aria-label','Persona rule suggestions text file');const incoming=el('textarea');incoming.rows=5;incoming.placeholder='Paste reviewed rules, one per line';incoming.maxLength=rules.maxLength;incoming.setAttribute('aria-label','Rules to import');const importStatus=el('p');importStatus.setAttribute('role','status');const mergeButton=el('button','Preview and merge rules');mergeButton.type='button';
  file.onchange=async()=>{const selected=file.files?.[0];if(!selected)return;if(selected.size>1024000){importStatus.textContent='File too large.';return;}try{const value=await selected.text();if(value.length>rules.maxLength)throw Error('Rule text too large');incoming.value=value;importStatus.textContent='File loaded. Review before merging.';}catch(e){importStatus.textContent=e.message||'Could not read file.';}};
  mergeButton.onclick=()=>{const m=globalThis.DSQPersonaRules.merge(rules.value,incoming.value);if(!m.ok){importStatus.textContent=m.error+' Existing rules unchanged.';return;}if(!m.added){importStatus.textContent='No new rules to add.';return;}if(!confirm('Merge '+m.added+' new rules ('+m.rules.length+' total)? Existing rule priority is preserved. '+warningText(m)))return;rules.value=m.text;rules.dispatchEvent(new Event('input',{bubbles:true}));rules.dispatchEvent(new Event('change',{bubbles:true}));importStatus.textContent=m.added+' rules merged. Save Settings to apply.';};
  importBox.append(el('p','Up to 2,000 distinct rules / 256,000 characters. Duplicate rules are ignored; conflicting historical assignments reject the import.'),file,incoming,mergeButton,importStatus);
  const explain=el('details');explain.open=true;explain.append(el('summary','How assignment and rule priority work'));
  for(const line of ['1. Use a saved Persona name or UUID. Exact bot ID rules take priority over ordinary rules.','2. One line is one alternative (OR). Multiple condition pairs on the same line must all match (AND).','3. Use tag for actual native tags (WLW, FemalePOV). Use name-word or title-word for text labels such as GL, Yuri or Lesbian. GL will not match glowing or single.','4. Example: Persona name | tag | FemalePOV | not-tag | MalePOV. This means FemalePOV without MalePOV; add other exclusions if needed.','5. Historical bot-ID fallbacks and remembered assignments run last. Unknown fields are not negative matches. Saved conversations, drafts and manual changes are protected.','6. Native confirmation can create a saved conversation. On an active tab the native picker may briefly appear.'])explain.append(el('p',line));
  const suggestions=el('details');suggestions.append(el('summary','Review suggested Persona rules (local evidence + optional Archive)'));
  suggestions.append(el('p','Find literal labels in captured fictional Persona descriptions and in names/titles and locally available metadata of bots actually used with them. No private chat text is scanned. Suggestions are not classifications of you, and nothing is enabled automatically. Review conflicts, old metadata and one-bot examples carefully.'));
  const scan=el('button','Read saved Personas & choose history account');scan.type='button';
  const account=el('select');account.setAttribute('aria-label','Saved history account');account.append(new Option('Persona text only',''));
  const historyButton=el('button','Read selected local history');historyButton.type='button';historyButton.disabled=true;
  const archiveSelect=el('select');archiveSelect.setAttribute('aria-label','History chatbot for Archive lookup');archiveSelect.disabled=true;archiveSelect.append(new Option('Select a previously used public chatbot',''));
  const archiveButton=el('button','Look up selected public bot in Archive');archiveButton.type='button';archiveButton.disabled=true;
  const suggestionStatus=el('p');suggestionStatus.setAttribute('role','status');const resultRows=el('div');const archiveStatus=el('p');archiveStatus.className='hint';
  let localPersonas=[],historyRows=[],archiveFields=Object.create(null),localBotFields=Object.create(null),suggestionEpoch=0,statsLoading;
  const bulkBox=el('div');bulkBox.className='sub-card';
  const bulkRun=el('button','Measure / enrich next Archive shard');bulkRun.type='button';bulkRun.disabled=true;
  const bulkRefresh=el('button','Refresh last sampled shard');bulkRefresh.type='button';bulkRefresh.disabled=true;
  const bulkCancel=el('button','Cancel download');bulkCancel.type='button';bulkCancel.disabled=true;
  const bulkStatus=el('p');bulkStatus.className='hint';bulkStatus.setAttribute('role','status');
  bulkBox.append(el('h4','Experimental multi-bot Archive enrichment'),el('p','Optional measurement mode: one public UUID shard per click; no background polling or automatic downloads. Prefer individual lookup for a few bots. Only public shard URLs are requested, never your UUID list or Persona data. Missing projections remain unknown. Up to four cached public projections can be reused after reopening Settings when browser cache storage is available; otherwise the cache lasts for this session. Historical results are suggestions only.'),bulkRun,bulkRefresh,bulkCancel,bulkStatus);
  const shardBase='https://data.spicychatarchive.drache.uk/indexes/text-search/';
  const cacheName='dsq-persona-public-shards-v1',memoryCache=new Map(),completedShards=new Set();
  const byteLimit=(document.documentElement.dataset.dsPlatform==='android'?4:8)*1024*1024;
  let bulkController=null,lastShard=null,historyIds=[],archiveBackoffUntil=0;
  const individualCache=new Map();
  function backoff(response){if(![429,503].includes(response.status))return;const value=response.headers.get('Retry-After');const seconds=value&&/^\d+$/.test(value)?Number(value)*1000:value?Date.parse(value)-Date.now():0;archiveBackoffUntil=Date.now()+Math.max(60000,Number.isFinite(seconds)?seconds:0);}
  const cacheKey=bucket=>shardBase+bucket+'.json';
  async function publicCache(){try{return await globalThis.caches?.open(cacheName);}catch{return null;}}
  async function readShardCache(bucket){if(memoryCache.has(bucket))return memoryCache.get(bucket);try{const cache=await publicCache();const r=await cache?.match(cacheKey(bucket));if(!r)return null;const v=await r.json();if(v?.version!==1||v.bucket!==bucket||!v.data?.records||!Number.isFinite(v.decodedBytes))return null;return v;}catch{return null;}}
  async function writeShardCache(bucket,entry){memoryCache.delete(bucket);memoryCache.set(bucket,entry);while(memoryCache.size>4)memoryCache.delete(memoryCache.keys().next().value);
    try{const cache=await publicCache();if(!cache)return false;const json=JSON.stringify(entry);if(new Blob([json]).size>byteLimit)return false;await cache.put(cacheKey(bucket),new Response(json,{headers:{'Content-Type':'application/json'}}));const keys=await cache.keys();while(keys.length>4){const index=keys.findIndex(k=>k.url!==cacheKey(bucket));if(index<0)break;await cache.delete(keys.splice(index,1)[0]);}return true;}catch{return false;}}
  function missingFields(id){const a=localBotFields[id]||{},b=archiveFields[id]||{};return ['name','title','tags'].some(k=>a[k]===undefined&&b[k]===undefined);}
  function plannedShards(){const groups=new Map();for(const id of historyIds){if(!missingFields(id))continue;const bucket=engine.shardFor(id);if(!bucket||completedShards.has(bucket))continue;groups.set(bucket,(groups.get(bucket)||0)+1);}return [...groups].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0]));}
  function updateBulkButtons(){bulkRun.disabled=!!bulkController||!plannedShards().length;bulkRefresh.disabled=!!bulkController||!lastShard;bulkCancel.disabled=!bulkController;}
  function applyShard(bucket,entry){let matched=0;for(const id of historyIds){if(engine.shardFor(id)!==bucket)continue;const f=entry.data.records[id];if(!f)continue;matched++;const old=archiveFields[id];if(!old)archiveFields[id]=f;else{const merged={...old,...f,provenance:{...old.provenance,...f.provenance}};for(const field of ['name','title','tags','description'])if(old.provenance?.[field]&&old.provenance[field].source!=='archive-compact-public-metadata-v1'){merged[field]=old[field];merged[field+'ObservedAt']=old[field+'ObservedAt'];merged.provenance[field]=old.provenance[field];}archiveFields[id]=merged;}}
    completedShards.add(bucket);lastShard=bucket;return matched;}
  async function reuseCachedShards(epoch){const buckets=new Set(historyIds.map(engine.shardFor).filter(Boolean));let reused=0;for(const bucket of buckets){const entry=await readShardCache(bucket);if(epoch!==suggestionEpoch)return;if(entry){applyShard(bucket,entry);reused++;}}if(reused)bulkStatus.textContent='Reused '+reused+' cached public shards; '+plannedShards().length+' shards still contain unresolved local fields. No network requests.';else bulkStatus.textContent=plannedShards().length+' shards with unresolved local fields. Measure one before larger downloads.';updateBulkButtons();}
  async function downloadShard(bucket,cached,signal){const headers={};if(cached?.etag)headers['If-None-Match']=cached.etag;if(cached?.lastModified)headers['If-Modified-Since']=cached.lastModified;
    const response=await fetch(cacheKey(bucket),{headers,credentials:'omit',referrerPolicy:'no-referrer',redirect:'error',cache:'no-store',signal});
    if(response.status===304&&cached)return {...cached,checkedAt:Date.now(),notModified:true};
    if(!response.ok){backoff(response);await response.body?.cancel();throw Error('Archive HTTP '+response.status+'; stopped, no automatic retry.');}
    const rawLength=response.headers.get('Content-Length'),reportedBytes=rawLength!==null&&/^\d+$/.test(rawLength)?Number(rawLength):null;
    if(reportedBytes!==null&&reportedBytes>byteLimit){await response.body?.cancel();throw Error('Reported response size exceeds the measurement limit.');}
    const reader=response.body?.getReader();if(!reader)throw Error('Streaming unavailable; cannot safely enforce byte limit.');
    let decodedBytes=0;const chunks=[];try{while(true){const {done,value}=await reader.read();if(done)break;decodedBytes+=value.byteLength;if(decodedBytes>byteLimit){await reader.cancel();throw Error('Decoded byte limit reached; download stopped.');}chunks.push(value);}}finally{reader.releaseLock();}
    const bytes=new Uint8Array(decodedBytes);let offset=0;for(const c of chunks){bytes.set(c,offset);offset+=c.byteLength;}const body=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));
    return {version:1,bucket,checkedAt:Date.now(),etag:response.headers.get('ETag'),lastModified:response.headers.get('Last-Modified'),decodedBytes,reportedBytes,data:engine.readCompactShard(body,bucket)};}
  async function runBulk(refresh=false){if(bulkController)return;if(Date.now()<archiveBackoffUntil){bulkStatus.textContent='Archive requested a cooldown; try again after '+new Date(archiveBackoffUntil).toLocaleTimeString()+'.';return;}const plan=plannedShards(),bucket=refresh?lastShard:plan[0]?.[0];if(!bucket)return;
    if(!confirm('Read one public Archive shard ('+bucket+'). At most one request, up to '+(byteLimit/1048576)+' MiB decoded. No chatbot UUID list or private data is sent. Continue?'))return;
    const epoch=suggestionEpoch,controller=new AbortController();bulkController=controller;updateBulkButtons();bulkStatus.textContent='Reading shard '+bucket+'…';
    const timer=setTimeout(()=>controller.abort(),30000);try{const cached=await readShardCache(bucket);if(controller.signal.aborted||epoch!==suggestionEpoch)return;
      const entry=cached&&!refresh?cached:await downloadShard(bucket,cached,controller.signal);if(epoch!==suggestionEpoch||controller.signal.aborted)return;
      const durable=await writeShardCache(bucket,entry);if(epoch!==suggestionEpoch||controller.signal.aborted)return;
      const matched=applyShard(bucket,entry);renderSuggestions();bulkStatus.textContent='Shard '+bucket+': '+entry.decodedBytes.toLocaleString()+' decoded bytes'+(entry.reportedBytes!==null&&entry.reportedBytes!==undefined?' · '+entry.reportedBytes.toLocaleString()+' reported Content-Length bytes':' · transfer size unknown')+' · '+entry.data.projected.toLocaleString()+'/'+entry.data.total.toLocaleString()+' rows with trusted projection · '+matched+' local history bots matched · '+plannedShards().length+' shards remaining. '+(durable?'Public projection cached locally.':'Session cache only.')+(entry.notModified?' Not modified.':'');
    }catch(e){if(epoch===suggestionEpoch)bulkStatus.textContent=controller.signal.aborted?'Download cancelled or timed out; previous results kept.':String(e.message||e)+' Previous results kept.';}
    finally{clearTimeout(timer);if(bulkController===controller){bulkController=null;updateBulkButtons();}}}
  bulkRun.onclick=()=>runBulk();bulkRefresh.onclick=()=>runBulk(true);bulkCancel.onclick=()=>bulkController?.abort();

  async function readSuggestionStorage(keys){if(typeof storageGetChecked==='function'){const r=await storageGetChecked(keys);if(!r.ok)throw Error(r.error||'Saved local data unavailable');return r.data;}return chrome.storage.local.get(keys);}
  function statsApi(){if(globalThis.DSQYourStatsStorage)return Promise.resolve(globalThis.DSQYourStatsStorage);if(!statsLoading)statsLoading=new Promise((resolve,reject)=>{const script=el('script');script.src=chrome.runtime.getURL('shared/your-stats-storage.js');script.onload=()=>globalThis.DSQYourStatsStorage?resolve(globalThis.DSQYourStatsStorage):reject(Error('Local history unavailable in this build'));script.onerror=()=>reject(Error('Local history unavailable in this build'));document.head.append(script);}).catch(e=>{statsLoading=null;throw e;});return statsLoading;}
  function renderSuggestions(){resultRows.replaceChildren();const proposed=engine.suggestionCandidates(localPersonas,historyRows,archiveFields,localBotFields);const current=engine.validate(rules.value);if(!current.ok){suggestionStatus.textContent='Fix existing rules before adding suggestions.';return;}
    const existing=new Set(current.rules.map(r=>[engine.normalize(r.persona),...r.conditions.flatMap(c=>[c.field,c.value])].join('|')));
    const list=proposed.filter(c=>!existing.has([c.personaId,c.field,engine.normalize(c.value)].join('|'))&&!existing.has([engine.normalize(c.persona),c.field,engine.normalize(c.value)].join('|'))).slice(0,100);
    suggestionStatus.textContent=`${localPersonas.length} captured Personas · ${historyRows.length} local history records · ${list.length} draft suggestions shown${proposed.length>100?' (limited to 100)':''}.`;
    for(const c of list){const line=el('div');line.className='sub-card';line.append(el('strong',c.persona+' → '+c.field+' = '+c.value),el('p',c.sources.join(' · ')+' · '+c.bots+' distinct history bots'+(c.conflict?' · Conflict: more than one Persona has this evidence.':'')+(c.review?' · Review lexical context, ambiguity and conflicting labels.':'')+(c.provenance?.length?' · '+c.provenance.map(p=>[p.field,p.nativeSource||p.source,p.observedAt||'date unknown'].join(' / ')).join('; '):'')+(c.bots===1?' · Single-bot evidence; do not assume a general preference.':'')));const button=el('button','Add reviewed rule');button.type='button';button.onclick=()=>{if(!confirm('Add this draft rule for '+c.persona+'? Existing rule priority is preserved.'))return;const next=engine.merge(rules.value,c.rule);if(!next.ok){suggestionStatus.textContent=next.error;return;}rules.value=next.text;rules.dispatchEvent(new Event('input',{bubbles:true}));rules.dispatchEvent(new Event('change',{bubbles:true}));renderSuggestions();};line.append(button);resultRows.append(line);}
  }
  function resetHistory(){suggestionEpoch++;bulkController?.abort();bulkController=null;historyIds=[];completedShards.clear();lastShard=null;bulkStatus.textContent='';updateBulkButtons();historyRows=[];archiveFields=Object.create(null);localBotFields=Object.create(null);archiveSelect.replaceChildren(new Option('Select a previously used public chatbot',''));archiveSelect.disabled=true;archiveButton.disabled=true;archiveStatus.textContent='';renderSuggestions();}
  scan.onclick=async()=>{resetHistory();const epoch=suggestionEpoch;scan.disabled=true;try{const saved=await readSuggestionStorage(['personas','savedPersonas','dsq-your-stats-saved-v1']);if(epoch!==suggestionEpoch)return;const map=new Map();for(const p of [...(Array.isArray(saved.personas)?saved.personas:[]),...(Array.isArray(saved.savedPersonas)?saved.savedPersonas:[])])if(engine.uuid.test(p?.id||'')&&p.name&&!map.has(p.id.toLowerCase()))map.set(p.id.toLowerCase(),p);localPersonas=[...map.values()];renderSuggestions();account.replaceChildren(new Option('Persona text only',''));const store=await statsApi();const counts=await store.accountCounts();if(epoch!==suggestionEpoch)return;const labels=new Map((Array.isArray(saved['dsq-your-stats-saved-v1'])?saved['dsq-your-stats-saved-v1']:[]).map(a=>[a.key,a.label]));for(const [key,n] of Object.entries(counts))if(/^[a-f0-9]{64}$/.test(key))account.append(new Option((labels.get(key)||'Saved account '+key.slice(0,8))+' · '+n+' chats',key));}catch(e){suggestionStatus.textContent+=' '+String(e.message||e);}finally{scan.disabled=false;historyButton.disabled=!account.value;}};
  account.onchange=()=>{resetHistory();historyButton.disabled=!account.value;};
  historyButton.onclick=async()=>{resetHistory();const epoch=suggestionEpoch,key=account.value;if(!/^[a-f0-9]{64}$/.test(key))return;historyButton.disabled=true;let store;try{store=await (await statsApi()).open({enabled:true,accountKey:key});let after=null;const rows=[];do{const page=await store.page({after,limit:64});if(epoch!==suggestionEpoch)return;for(const row of page.rows){const project=s=>s?{botId:s.botId,personaId:s.personaId,botName:s.botName,botTitle:s.botTitle,totals:{user:s.totals?.user}}:null;rows.push({complete:project(row.complete),partial:project(row.partial)});} after=page.next;}while(after&&rows.length<10000);historyRows=rows;const bots=new Map();for(const row of rows)for(const s of [row.complete,row.partial]){if(s?.totals?.user>0&&engine.uuid.test(s.botId||''))bots.set(engine.normalize(s.botId),s.botName||s.botTitle||s.botId);}for(const [id,name] of [...bots].sort((a,b)=>a[1].localeCompare(b[1])).slice(0,5000))archiveSelect.append(new Option(name+' · '+id.slice(0,8),id));archiveSelect.disabled=!bots.size;historyIds=[...bots.keys()];
      // Only keep the relevant public-facing fields of existing local copies, not definitions or messages.
      try{const cached=await readSuggestionStorage(['botAvailability']);if(epoch!==suggestionEpoch)return;for(const id of bots.keys()){const r=cached.botAvailability?.meta?.[id];const fields=r?.snapshot?.fields;if(!fields)continue;const a={};for(const key of ['name','title'])if(typeof fields[key]==='string'&&fields[key])a[key]=fields[key].slice(0,400);const tags=Array.isArray(fields.tags)?fields.tags:typeof fields.tags==='string'?fields.tags.split(','):null;if(tags)a.tags=tags.filter(t=>typeof t==='string').map(t=>t.trim()).filter(Boolean).slice(0,100);if(Object.keys(a).length)localBotFields[id]=a;}}catch{}await reuseCachedShards(epoch);if(epoch!==suggestionEpoch)return;renderSuggestions();if(after)suggestionStatus.textContent+=' History capped at 10,000 records.';}catch(e){if(epoch===suggestionEpoch)suggestionStatus.textContent=String(e.message||e);}finally{store?.close();historyButton.disabled=!account.value;}};
  archiveSelect.onchange=()=>{archiveButton.disabled=!archiveSelect.value;};
  archiveButton.onclick=async()=>{const id=archiveSelect.value,epoch=suggestionEpoch;if(Date.now()<archiveBackoffUntil){archiveStatus.textContent='Archive cooldown active; try again after '+new Date(archiveBackoffUntil).toLocaleTimeString()+'.';return;}if(!engine.uuid.test(id)||!confirm('Confirm this chatbot is public. Send only its UUID to Archive for historical metadata? Do not look up private or unlisted bots. No Persona, account or chat content is sent.'))return;archiveButton.disabled=true;archiveStatus.textContent='Reading historical public metadata…';try{const cached=individualCache.get(id);if(cached&&Date.now()-cached.at<21600000){archiveFields[id]=cached.data;archiveStatus.textContent='Reused cached historical public metadata.';renderSuggestions();updateBulkButtons();return;}const response=await fetch('https://spicychat-archive-import.dragongraf.workers.dev/api/archive/reference/chatbot/'+id,{credentials:'omit',referrerPolicy:'no-referrer',cache:'no-store',signal:AbortSignal.timeout(12000)});if(epoch!==suggestionEpoch)return;if(!response.ok){backoff(response);archiveStatus.textContent='Archive lookup unavailable ('+response.status+'). No deletion or current tag status inferred.';return;}const a=engine.archiveSuggestionFields(await response.json(),id);if(epoch!==suggestionEpoch)return;if(!a){archiveStatus.textContent='No usable public historical evidence.';return;}archiveFields[id]=a;individualCache.set(id,{at:Date.now(),data:a});if(individualCache.size>100)individualCache.delete(individualCache.keys().next().value);archiveStatus.textContent='Historical evidence only. '+Object.keys(a).filter(k=>k.endsWith('ObservedAt')).map(k=>k.replace('ObservedAt','')+': '+(a[k]||'date unknown')).join(' · ');renderSuggestions();updateBulkButtons();}catch(e){if(epoch===suggestionEpoch)archiveStatus.textContent='Archive lookup failed; local evidence unchanged.';}finally{archiveButton.disabled=!archiveSelect.value;}};
  suggestions.append(scan,account,historyButton,el('p','Optional Archive bridge: select a chatbot from the chosen local history. Only that UUID is requested; historical evidence never becomes a live negative/exclusion match.'),archiveSelect,archiveButton,archiveStatus,bulkBox,suggestionStatus,resultRows);
  rulesCard.append(heading, enableLabel,explain,rulesLabel, ruleHint,ruleWarnings,rememberLabel,rememberHint,builder,suggestions,importBox);
  host.replaceWith(label, hint, rulesCard);
  const readers = (window.__DSQ_FEATURE_SETTINGS_READERS__ ||= Object.create(null));
  const loaders = (window.__DSQ_FEATURE_SETTINGS_LOADERS__ ||= Object.create(null));
  readers.enableAutoPersonaAssignment = () => enable.checked;
  readers.autoPersonaRules = () => rules.value;
  readers.rememberLastPersonaPerBot = () => remember.checked;
  loaders.rememberLastPersonaPerBot = settings => { remember.checked = settings.rememberLastPersonaPerBot === true; };
  loaders.enableAutoPersonaAssignment = settings => { enable.checked = settings.enableAutoPersonaAssignment === true; };
  loaders.autoPersonaRules = settings => { rules.value = typeof settings.autoPersonaRules === 'string' ? settings.autoPersonaRules : ''; refreshRuleWarnings(); };
  (window.__DSQ_FEATURE_SETTINGS_READERS__ ||= Object.create(null)).showPersonaLimitIndicator =
    () => checkbox.checked;
  (window.__DSQ_FEATURE_SETTINGS_LOADERS__ ||= Object.create(null)).showPersonaLimitIndicator =
    settings => { checkbox.checked = settings.showPersonaLimitIndicator === true; };
})();
