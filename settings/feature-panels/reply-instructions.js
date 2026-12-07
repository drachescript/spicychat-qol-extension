(() => {
  'use strict';
  const profile = window.__DSQ_BUILD_PROFILE__;
  if (profile?.generated && Array.isArray(profile.features) &&
      !profile.features.includes("reply-instructions")) return;
  const host = document.getElementById("ds-feature-panel-reply-instructions");
  if (!host) return;
  const make = (entry) => {
    if (typeof entry === 'string') return document.createTextNode(entry);
    const [tag, attributes, ...children] = entry;
    const node = document.createElement(tag);
    for (const [key, value] of Object.entries(attributes)) {
      if (value === null || value === undefined) continue;
      node.setAttribute(key, value);
    }
    for (const child of children) node.appendChild(make(child));
    return node;
  };
  host.replaceWith(make(["section",{"class":"card","id":"replyInstructionsCard"},"\n",["h2",{},"Reply Instructions"],"\n",["label",{"class":"row"},["input",{"id":"enableReplyInstructions","type":"checkbox"}],["span",{},"Enable persistent reply instructions"]],"\n",["label",{},"Default reply instruction\n",["textarea",{"id":"replyInstructionText","maxlength":"2000","placeholder":"Example: Keep replies around 2-4 paragraphs. Use *asterisks* for actions. Keep emojis occasional.","spellcheck":"true"}],"\n"],"\n",["label",{},"Automatic send mode\n",["select",{"id":"replyInstructionSendMode"},"\n",["option",{"value":"session"},"Once per chat session — add it to the next message after opening/reloading the chat"],"\n",["option",{"value":"every"},"Every user message — strongest persistence, but repeats the instruction"],"\n",["option",{"value":"manual"},"Manual only — use the RI chat button when needed"],"\n"],"\n"],"\n",["label",{"class":"row"},["input",{"id":"replyInstructionOocWrapper","type":"checkbox"}],["span",{},"Wrap the instruction as an OOC directive"]],"\n",["label",{"class":"row"},["input",{"id":"replyInstructionShowChatButton","type":"checkbox"}],["span",{},"Show an RI button beside the chat composer"]],"\n",["p",{"class":"hint"},"This is the closest QoL can get to a permanent reply-style instruction without SpicyChat exposing a separate system-prompt field. Automatic modes append the instruction to your outgoing message, so the instruction is visible in the sent chat text. The RI button can insert it manually or save a bot-specific override. Bot overrides are stored locally inside QoL settings. RP Format Repair is different: it only changes how existing AI replies look on your screen."],"\n"]));

  // A manual, local Negative Rules workbench. Do not use transformed chat DOM as
  // original-generation evidence; live detection remains a separate integration.
  const workbench = document.createElement('details'); workbench.className='sub-card'; workbench.id='negativeRulesWorkbench';
  const summary=document.createElement('summary');summary.textContent='Negative Rules — manual phrase review (experimental)';workbench.append(summary);
  document.getElementById('replyInstructionsCard')?.append(workbench);
  workbench.addEventListener('toggle',()=>{if(!workbench.open||workbench.dataset.loaded)return;workbench.dataset.loaded='1';mountNegativeRulesWorkbench(workbench);});
  function mountNegativeRulesWorkbench(panel) {
    const UUID=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
    const scopes=['global','persona','chatbot','conversation'];
    const MAX_RULES=100, MAX_SAMPLE=16000;
    const clean=(v,n)=>typeof v==='string'?v.trim().slice(0,n):'';
    const uuid=v=>UUID.test(v||'')?String(v).toLowerCase():'';
    const el=(tag,text='',attrs={})=>{const n=document.createElement(tag);if(text)n.textContent=text;for(const [k,v] of Object.entries(attrs))n.setAttribute(k,v);return n;};
    const button=(text,fn)=>{const n=el('button',text,{type:'button'});n.addEventListener('click',fn);return n;};
    const field=(text,control,parent)=>{const l=el('label',text);l.append(control);parent.append(l);return control;};
    const select=values=>{const n=el('select');for(const [value,label] of values){const opt=el('option',label,{value});n.append(opt);}return n;};
    const checkbox=(label,parent,checked=false)=>{const l=el('label','',{class:'row'}),n=el('input','',{type:'checkbox'});n.checked=checked;l.append(n,el('span',label));parent.append(l);return n;};
    const normalizeRule=(rule)=>{
      if(!rule||typeof rule!=='object'||!scopes.includes(rule.scope)||!['phrase','word'].includes(rule.match))throw Error('Invalid rule scope or match type.');
      const phrase=clean(rule.phrase,160),scopeId=rule.scope==='global'?'':uuid(rule.scopeId);
      if(!phrase||rule.scope!=='global'&&!scopeId)throw Error('Supply a phrase and a valid UUID for non-global scopes.');
      const exceptions=Array.isArray(rule.exceptions)?rule.exceptions:[];
      if(exceptions.length>30||exceptions.some(x=>!x||!scopes.slice(1).includes(x.scope)||!uuid(x.id)))throw Error('Invalid scope exceptions.');
      return {id:uuid(rule.id)||crypto.randomUUID(),enabled:rule.enabled!==false,phrase,match:rule.match,caseSensitive:rule.caseSensitive===true,scope:rule.scope,scopeId,exceptions:exceptions.map(x=>({scope:x.scope,id:uuid(x.id)})),category:clean(rule.category,48),severity:['low','normal','high'].includes(rule.severity)?rule.severity:'normal',alternative:clean(rule.alternative,240)};
    };
    const applies=(rule,context)=>rule.enabled&&(rule.scope==='global'||context[rule.scope]===rule.scopeId)&&!rule.exceptions.some(x=>context[x.scope]===x.id);
    // Literal-only matching: escaped patterns, Unicode word boundaries, bounded input.
    // No arbitrary regular expressions, catastrophic backtracking, or repeated history scans.
    const compile=rule=>{const escaped=rule.phrase.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');return new RegExp(rule.match==='word'?'(?:^|[^\\p{L}\\p{N}_])('+escaped+')(?=$|[^\\p{L}\\p{N}_])':escaped,rule.caseSensitive?'gu':'giu');};
    let rules=[],compiled=[],editing='';
    const info=el('p','Use literal rules to test text you explicitly supply and prepare optional guidance for Reply Instructions. This is not automatic live detection or a token ban. Choose a saved Your Stats account to load or save a private local rule collection. This selection is not a live sign-in check. Rules in the editor remain unsaved until Save collection. Samples are never stored. No cloud upload or automatic instruction insertion. Scope previews use the IDs you enter, not a verified live conversation.','');panel.append(info);
    const controls=el('div','',{class:'sub-card'});panel.append(controls);
    const phrase=field('Unwanted phrase',el('input','',{type:'text',maxlength:'160'}),controls);
    const alternative=field('Preferred wording or positive behavior',el('textarea','',{rows:'2',maxlength:'240'}),controls);
    const category=field('Category / preset label',el('input','',{type:'text',maxlength:'48'}),controls);
    const scope=field('Rule scope',select(scopes.map(s=>[s,s])),controls);
    const scopeId=field('Scope UUID (not needed for global)',el('input','',{type:'text',maxlength:'36'}),controls);
    const exceptions=field('Exceptions (one scope:UUID per line)',el('textarea','',{rows:'2',placeholder:'chatbot: UUID',maxlength:'1500'}),controls);
    const match=field('Match type',select([['phrase','Exact literal phrase (substring)'],['word','Whole phrase with Unicode word boundaries']]),controls);
    const severity=field('Importance (review label only)',select([['normal','Normal'],['high','High'],['low','Low']]),controls);
    const sensitive=checkbox('Case sensitive',controls),enabled=checkbox('Rule enabled',controls,true);
    const status=el('p','',{role:'status',class:'hint'}),list=el('div','',{class:'sub-card'});
    let invalidatePreview=()=>{};
    const rebuild=()=>{compiled=rules.map(rule=>({rule,pattern:compile(rule)}));render();invalidatePreview();};
    function resetForm(){editing='';phrase.value=alternative.value=category.value=scopeId.value=exceptions.value='';scope.value='global';match.value='phrase';severity.value='normal';sensitive.checked=false;enabled.checked=true;save.textContent='Add rule';}
    const save=button('Add rule',()=>{try{
      const parsedExceptions=exceptions.value.split(/\r?\n/).filter(x=>x.trim()).map(line=>{const [type,id,...rest]=line.split(':');if(rest.length)throw Error('Use scope:UUID for each exception.');return {scope:type.trim(),id:String(id||'').trim()};});
      const next=normalizeRule({id:editing,phrase:phrase.value,alternative:alternative.value,category:category.value,scope:scope.value,scopeId:scopeId.value,exceptions:parsedExceptions,match:match.value,severity:severity.value,caseSensitive:sensitive.checked,enabled:enabled.checked});
      if(!editing&&rules.length>=MAX_RULES)throw Error('Maximum 100 rules.');
      rules=editing?rules.map(r=>r.id===editing?next:r):[...rules,next];resetForm();rebuild();status.textContent='Rule updated in this page. Export to keep a copy.';
    }catch(e){status.textContent=e.message;}});
    controls.append(save,button('Clear editor',resetForm));panel.append(status,list);
    // Separate keys per previously verified account. Never infer the account
    // from a browser profile, an arbitrary Persona, or an imported rule file.
    const collections=el('div','',{class:'sub-card'});collections.append(el('h4','Private local rule collections'));
    const account=field('Saved Your Stats account',select([['','Choose an account…']]),collections);
    const collectionStatus=el('p','Choose and load an account before saving.',{role:'status',class:'hint'});
    let loadedKey='',loadedRaw=null,collectionBusy=false;
    const get=async(keys)=>{if(typeof storageGetChecked==='function'){const r=await storageGetChecked(keys);if(!r.ok)throw Error(r.error||'Storage read failed');return r.data;}return new Promise((resolve,reject)=>chrome.storage.local.get(keys,d=>chrome.runtime.lastError?reject(Error(chrome.runtime.lastError.message)):resolve(d||{})));};
    const put=async(obj)=>{if(typeof storageSetVerified==='function'){const r=await storageSetVerified(obj);if(r===false||r?.ok===false)throw Error(r?.error||'Storage write failed');}else await new Promise((resolve,reject)=>chrome.storage.local.set(obj,()=>chrome.runtime.lastError?reject(Error(chrome.runtime.lastError.message)):resolve()));};
    const scopeKey=()=>/^[a-f0-9]{64}$/.test(account.value)?'dsq-negative-rules-v1:'+account.value:'';
    const validateCollection=raw=>{if(raw===undefined)return [];if(raw?.format!=='dsq-negative-rules-workbench-v1'||!Array.isArray(raw.rules)||raw.rules.length>MAX_RULES||raw.rules.some(r=>!uuid(r?.id)))throw Error('Saved collection is invalid; it was not overwritten.');const next=raw.rules.map(normalizeRule);if(new Set(next.map(r=>r.id)).size!==next.length)throw Error('Duplicate rule IDs.');return next;};
    const runCollection=async fn=>{if(collectionBusy)return;collectionBusy=true;for(const b of collections.querySelectorAll('button,select'))b.disabled=true;try{await fn();}catch(e){collectionStatus.textContent=e.message;}finally{collectionBusy=false;for(const b of collections.querySelectorAll('button,select'))b.disabled=false;}};
    const refreshAccounts=()=>runCollection(async()=>{const raw=(await get(['dsq-your-stats-saved-v1']))['dsq-your-stats-saved-v1'];const selected=account.value;const map=new Map((Array.isArray(raw)?raw:[]).filter(a=>/^[a-f0-9]{64}$/.test(a?.key||'')).map(a=>[a.key,String(a.label||'Saved account').slice(0,100)]));account.replaceChildren(new Option('Choose an account…',''),...[...map].map(([k,label])=>new Option(label,k)));if(map.has(selected))account.value=selected;collectionStatus.textContent=map.size?'Select a saved account and load its collection.':'Connect an account in Your Stats first, or use the existing portable JSON workflow.';});
    account.addEventListener('change',()=>{loadedKey='';loadedRaw=null;collectionStatus.textContent='Load this account before saving. Current editor contents have not changed.';});
    collections.append(button('Refresh saved accounts',refreshAccounts),button('Load collection',()=>runCollection(async()=>{const key=scopeKey();if(!key)throw Error('Choose a saved account.');if(rules.length&&!confirm('Replace the current workbench contents with this account’s saved rules? Export unsaved rules first if needed.'))return;const raw=(await get([key]))[key];const next=validateCollection(raw);loadedKey=key;loadedRaw=JSON.stringify(raw??null);rules=next;resetForm();rebuild();collectionStatus.textContent=`Loaded ${rules.length} rules. Changes require an explicit save.`;})),button('Save collection',()=>runCollection(async()=>{const key=scopeKey();if(!key||key!==loadedKey)throw Error('Load the selected account collection first.');const next={format:'dsq-negative-rules-workbench-v1',rules:rules.map(normalizeRule)};const commit=async()=>{const raw=(await get([key]))[key];if(JSON.stringify(raw??null)!==loadedRaw)throw Error('Collection changed elsewhere. Export this draft and reload before merging.');await put({[key]:next});const check=(await get([key]))[key];if(JSON.stringify(check)!==JSON.stringify(next))throw Error('Save could not be verified.');loadedRaw=JSON.stringify(check);};if(navigator.locks?.request)await navigator.locks.request(key,commit);else await commit();collectionStatus.textContent=`Saved and verified ${next.rules.length} private local rules. Not synced.`;})),collectionStatus);
    panel.insertBefore(collections,controls);void refreshAccounts();
    function render(){list.replaceChildren(el('h4',`${rules.length} local rules`));for(const rule of rules){const row=el('div','',{class:'sub-card'});row.append(el('p',`${rule.enabled?'Enabled':'Disabled'} · ${rule.scope}${rule.scopeId?' '+rule.scopeId:''} · ${rule.category||'Uncategorized'} · ${rule.severity} · ${rule.match}: ${rule.phrase}`));if(rule.alternative)row.append(el('p','Alternative: '+rule.alternative,{class:'hint'}));row.append(button('Edit',()=>{editing=rule.id;phrase.value=rule.phrase;alternative.value=rule.alternative;category.value=rule.category;scope.value=rule.scope;scopeId.value=rule.scopeId;exceptions.value=rule.exceptions.map(x=>x.scope+':'+x.id).join('\n');match.value=rule.match;severity.value=rule.severity;sensitive.checked=rule.caseSensitive;enabled.checked=rule.enabled;save.textContent='Save rule';phrase.focus();}),button(rule.enabled?'Disable':'Enable',()=>{rule.enabled=!rule.enabled;rebuild();}),button('Remove',()=>{if(confirm('Remove this local rule?')){rules=rules.filter(r=>r.id!==rule.id);if(editing===rule.id)resetForm();rebuild();}}));list.append(row);}}
    const file=el('input','',{type:'file',accept:'.json,application/json'});
    const portable=el('div','',{class:'sub-card'});portable.append(el('p','Private rule backup / restore (explicit file, no chat content).'));portable.append(file,button('Import rules',async()=>{try{const f=file.files?.[0];if(!f||f.size>512000)throw Error('Choose a Negative Rules JSON file under 512 KB.');const data=JSON.parse(await f.text());if(data?.format!=='dsq-negative-rules-workbench-v1'||!Array.isArray(data.rules)||data.rules.length>MAX_RULES)throw Error('Unsupported rules file.');const next=data.rules.map(normalizeRule);if(new Set(next.map(x=>x.id)).size!==next.length)throw Error('Duplicate rule IDs.');if(!confirm(`Replace the ${rules.length} rules in this page with ${next.length} reviewed file rules?`))return;rules=next;resetForm();rebuild();status.textContent='Imported locally.';}catch(e){status.textContent=e.message;}}),button('Export rules',()=>{const a=el('a');const url=URL.createObjectURL(new Blob([JSON.stringify({format:'dsq-negative-rules-workbench-v1',rules},null,2)],{type:'application/json'}));a.href=url;a.download='negative-rules.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),10000);status.textContent='Private rule file prepared. No sample text included.';}));panel.append(portable);
    const test=el('div','',{class:'sub-card'});test.append(el('h4','Effective rules & manual test'));
    const contextInputs=Object.fromEntries(scopes.slice(1).map(type=>[type,field(type+' UUID (optional)',el('input','',{type:'text',maxlength:'36'}),test)]));
    const sample=field('Sample response (max 16,000 characters)',el('textarea','',{rows:'5',maxlength:String(MAX_SAMPLE)}),test);
    const strategy=field('Guidance strategy',select([['detect','Detection only'],['positive','Positive alternatives'],['negative','Explicit phrase discouragement'],['combined','Combined guidance']]),test);
    const result=el('pre','');result.style.cssText='white-space:pre-wrap;max-height:300px;overflow:auto';
    const guide=field('Review guidance before using Reply Instructions',el('textarea','',{rows:'4',readonly:'readonly'}),test);
    const run=button('Review effective rules and test',()=>{try{const context={};for(const [k,input] of Object.entries(contextInputs)){if(input.value.trim()&&!uuid(input.value.trim()))throw Error('Invalid '+k+' UUID.');context[k]=uuid(input.value.trim());}const active=compiled.filter(x=>applies(x.rule,context));const text=sample.value.slice(0,MAX_SAMPLE);let occurrences=0;const lines=[];const guidance=[];let used=0,skipped=0;
      for(const {rule,pattern} of active){pattern.lastIndex=0;const count=Array.from(text.matchAll(pattern)).length;occurrences+=count;lines.push(`${rule.scope} · ${rule.phrase}: ${count} occurrence(s)`);const parts=[];if(['positive','combined'].includes(strategy.value)&&rule.alternative)parts.push(rule.alternative);if(['negative','combined'].includes(strategy.value))parts.push(`Avoid overusing the expression ${JSON.stringify(rule.phrase)}.`);const line=parts.join(' ');if(line&&!guidance.includes(line)){if(used+line.length+1>1800)skipped++;else{guidance.push(line);used+=line.length+1;}}}
      result.textContent=`${active.length}/${rules.length} effective rules · ${occurrences} occurrences in supplied sample.\n${lines.join('\n')}`;guide.value=guidance.join('\n');status.textContent=`Guidance ${guide.value.length} characters (~${Math.ceil(guide.value.length/4)} tokens estimated). ${skipped} blocks omitted by the preview budget. Nothing inserted or sent. Copy reviewed text to Reply Instructions if desired.`;
    }catch(e){result.textContent=e.message;guide.value='';}});
    const invalidate=()=>{guide.value='';result.textContent='Review again after changing inputs or rules.';};
    invalidatePreview=invalidate;
    test.addEventListener('input',invalidate);test.addEventListener('change',invalidate);
    list.addEventListener('click',()=>{guide.value='';result.textContent='Review again after changing rules.';});
    controls.addEventListener('input',invalidate);portable.addEventListener('change',invalidate);
    test.append(run,button('Append reviewed guidance to Reply Instructions',()=>{if(!guide.value)return;const target=document.getElementById('replyInstructionText');if(!target)return;const current=target.value.trim();if(current.includes(guide.value)){status.textContent='This guidance is already present.';return;}const next=[current,guide.value].filter(Boolean).join('\n\n');if(next.length>2000){status.textContent='The combined Reply Instructions would exceed 2,000 characters. Shorten the existing text or guidance.';return;}if(!confirm('Append this reviewed guidance to the default Reply Instructions? Existing send mode and enabled state are unchanged. If automatic sending is enabled, the guidance can appear in future outgoing messages.'))return;target.value=next;target.dispatchEvent(new Event('input',{bubbles:true}));target.dispatchEvent(new Event('change',{bubbles:true}));status.textContent='Guidance added to the existing settings field; no message sent. Review its send mode.';}),button('Copy reviewed guidance',async()=>{if(!guide.value)return;try{await navigator.clipboard.writeText(guide.value);status.textContent='Copied. Review the existing Reply Instructions field and send mode before using it.';}catch{guide.focus();guide.select();status.textContent='Copy the selected guidance manually.';}}),result);panel.append(test);render();
  }

  // Only installed panels register their Settings readers and loaders.
  const readers = window.__DSQ_FEATURE_SETTINGS_READERS__ ||= Object.create(null);
  const loaders = window.__DSQ_FEATURE_SETTINGS_LOADERS__ ||= Object.create(null);
  const extra = document.createElement('div'); extra.className='sub-card';
  const heading=document.createElement('h3');heading.textContent='Conversation style and Story Dashboard';extra.append(heading);
  for(const [id,label] of [['enableConversationStyleProfiles','Show conversation-specific style profiles (optional OOC reinforcement)'],['enableStoryDashboard','Show Story Dashboard in the chat header']]){
    const row=document.createElement('label');row.className='row';const input=document.createElement('input');input.type='checkbox';input.id=id;row.append(input,document.createTextNode(label));extra.append(row);
    readers[id]=()=>checked(id);loaders[id]=s=>setChecked(id,s[id]===true);
  }
  const hint=document.createElement('p');hint.className='hint';hint.textContent='Styles are saved locally for saved conversations. Reinforcement only appends guidance to a user-initiated native Send-button click; it never sends by itself. Keyboard Enter handling is unchanged. The dashboard reads native Memories on request and displays read-only native status plus shortcuts to existing local story tools.';extra.append(hint);
  document.getElementById('replyInstructionsCard')?.append(extra);
  readers["enableReplyInstructions"] = () => (checked("enableReplyInstructions"));
  loaders["enableReplyInstructions"] = (settings) => { setChecked("enableReplyInstructions", !!settings.enableReplyInstructions); };
})();
