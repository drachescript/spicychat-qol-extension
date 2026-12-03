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
  ruleHint.textContent = 'Format: Persona name or UUID | tag, name, title, description or id | value. Exact bot ID rules win; otherwise the first matching rule wins. Tags and IDs match exactly. For text, use name-word, title-word or description-word for whole words; -exact for the entire field; -contains for substrings. Old text rules with 1–3 Latin letters now match whole words; longer old rules still match substrings. Use the exact Persona name or ID. QoL selects only in the native new-chat picker; you can still change it before starting. Existing saved chats are never changed. No match leaves the native selection alone.';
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
  rulesCard.append(heading, enableLabel, rulesLabel, ruleHint,ruleWarnings,rememberLabel,rememberHint,builder,importBox);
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
