// Pure local rule parsing and evaluation. No storage or network access.
(()=>{
  "use strict";
  const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
  const normalize=value=>String(value??'').normalize('NFKC').trim().toLowerCase();
  // Mini IDs are display/entry aliases only. Persist canonical native UUIDs.
  const miniPattern=/^P-[0-9A-F]{8}(?:-[0-9A-F]{32})?$/i;
  function miniBase(id){
    if(!uuid.test(String(id||'')))return '';
    const parts=id.toUpperCase().split('-');
    return 'P-'+parts.slice(0,4).map(p=>p[0]).join('')+parts[4].slice(-4);
  }
  function personaDirectory(people){
    const byId=new Map();
    for(const p of people||[])if(uuid.test(p?.id||'')){
      const id=p.id.toLowerCase();const prior=byId.get(id);
      if(!prior||p.name)byId.set(id,{id,name:String(p.name||prior?.name||'')});
    }
    return [...byId.values()];
  }
  function miniId(id,people=[]){
    const base=miniBase(id);if(!base)return '';
    const key=id.toLowerCase();
    const colliders=personaDirectory([...people,{id}]).filter(p=>miniBase(p.id)===base);
    return colliders.length>1?base+'-'+key.replace(/-/g,'').toUpperCase():base;
  }
  function resolvePersonaTarget(target,people,{allowNames=true}={}){
    const value=String(target||'').trim(),directory=personaDirectory(people);
    if(uuid.test(value)){const id=value.toLowerCase();return {status:directory.some(p=>p.id===id)?'resolved':'unavailable',id};}
    let matches=[];
    if(miniPattern.test(value)){
      const upper=value.toUpperCase(),base=upper.slice(0,10);
      matches=directory.filter(p=>miniBase(p.id)===base&&(upper.length===10||upper===base+'-'+p.id.replace(/-/g,'').toUpperCase()));
    }else if(/^P-/i.test(value)){return {status:'invalid'};}
    else if(allowNames)matches=directory.filter(p=>normalize(p.name)===normalize(value));
    else return {status:'unverified'};
    return matches.length===1?{status:'resolved',id:matches[0].id}: {status:matches.length?'ambiguous':'unavailable',matches:matches.map(p=>p.id)};
  }
  function migratePersonaTargets(text,people,{allowNames=true}={}){
    const source=String(text??''),validation=validate(source);
    if(!validation.ok)return {ok:false,text:source,changed:0,issues:[]};
    let changed=0;const issues=[];
    const output=source.split(/(\r?\n)/).map((line,index)=>{
      if(index%2||!line.trim())return line;
      const pipe=line.indexOf('|'),raw=line.slice(0,pipe),target=raw.trim();
      if(uuid.test(target))return line;
      const result=resolvePersonaTarget(target,people,{allowNames});
      if(result.status!=='resolved'){issues.push({line:Math.floor(index/2)+1,target,status:result.status});return line;}
      changed++;return raw.replace(target,result.id)+line.slice(pipe);
    }).join('');
    // Canonicalization must not create a conflicting fallback or invalid text.
    if(!validate(output).ok)return {ok:false,text:source,changed:0,issues};
    return {ok:true,text:output,changed,issues};
  }
  // Native CharacterTags menu, SpicyChat web 4.13.4, captured 2026-12-03. Advisory only.
  const officialTags=Object.freeze(["NSFW", "Male", "Female", "Trans", "Non-Binary", "LGBTQ+", "MalePOV", "FemalePOV", "AI Assistant", "Action", "Adventure", "Age Play", "Anal", "Anime", "Anthro", "Bondage", "CNC", "Cheating", "Chubby", "Comedy", "Corruption", "Crossdressing", "Dominant", "Drama", "English", "Fantasy", "Fat", "Feet", "Femboy", "Fictional Media", "Flatulence", "Friend", "Furry", "Futanari", "Game", "Gentle Dom", "Giant", "Gothic", "Hero", "Historical", "Horror", "Impregnation", "Inanimate", "Inflation", "Lactation", "Low Quality", "MILF", "MLM", "Magic", "Married Partner", "Masochistic", "Mature", "Mind Control", "Monster", "Multiple Characters", "Muscle", "Mystery", "Mythological", "NTR", "Nature", "Non-English", "Omegaverse", "Oral", "Original Character", "Partner", "Pregnant", "RPG", "Real", "Romantic", "Roommate", "Sadistic", "Scenario", "Sci-Fi", "Servant", "Simulator", "Size Difference", "Slave", "Smell", "Submissive", "Supernatural", "Switch", "Tomboy", "Transformation", "Tsundere", "Villain", "Vore", "WLW", "Watersport", "Wholesome", "Yandere"]);
  const officialTagSet=new Set(officialTags.map(normalize));
  const isKnownTag=value=>officialTagSet.has(normalize(value));
  const textFields=new Set(['name','title','description']);
  const textModes=new Set(['word','exact','contains']);
  function fieldSpec(field){
    const neg=field.startsWith('not-'),base=field.replace(/^not-/, '');
    if(['tag','id','fallback-id'].includes(base))return base==='fallback-id'&&neg?null:{base,neg,mode:'exact'};
    const [name,mode,...rest]=base.split('-');
    return textFields.has(name)&&!rest.length&&(mode===undefined||textModes.has(mode))?{base:name,neg,mode:mode||'legacy'}:null;
  }
  // Preserve longer legacy substring rules; short Latin initialisms are words, not fragments.
  function effectiveMode(mode,value){return mode==='legacy'?(/^[a-z]{1,3}$/.test(value)?'word':'contains'):mode;}
  function textHit(text,value,mode){
    if(mode==='exact')return text===value;
    if(mode==='contains')return text.includes(value);
    const escaped=value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    // Unicode letters, numbers and combining marks are word characters. Other punctuation separates labels; GL/BL also treat underscores as word characters.
    const wordChars='\\p{L}\\p{N}\\p{M}'+(/^(gl|bl)$/.test(value)?'_':'');
    return new RegExp('(?:^|[^'+wordChars+'])'+escaped+'(?=$|[^'+wordChars+'])','u').test(text);
  }
  const limits=Object.freeze({characters:256000,rules:2000});
  let cachedText=null,cachedRules=null,cachedValid=false;
  function parseLine(line){
    const parts=line.split('|').map(v=>v.trim());
    if(parts.length<3||parts.length%2!==1||parts.length>13||parts.some(v=>!v||v.length>4000))return null;
    const persona=parts[0],conditions=[];
    for(let i=1;i<parts.length;i+=2){const field=normalize(parts[i]),value=normalize(parts[i+1]),spec=fieldSpec(field);if(!spec||!value||['id','fallback-id'].includes(spec.base)&&!uuid.test(value))return null;conditions.push(Object.freeze({field,value}));}
    if(conditions.some(c=>c.field==='fallback-id')&&conditions.length!==1)return null;
    return Object.freeze({persona,field:conditions[0].field,value:conditions[0].value,conditions:Object.freeze(conditions)});
  }
  function validate(text){
    const input=String(text??'');if(input.length>limits.characters)return {ok:false,error:'Rule text exceeds '+limits.characters+' characters.'};
    const lines=input.split(/\r?\n/),rules=[],seen=new Set(),fallbacks=new Map(),warnings=[];
    for(let i=0;i<lines.length;i++){if(!lines[i].trim())continue;const r=parseLine(lines[i]);if(!r)return {ok:false,error:'Invalid rule on line '+(i+1)+'.'};
      const key=JSON.stringify([normalize(r.persona),r.conditions]);if(seen.has(key))continue;seen.add(key);
      if(r.field==='fallback-id'){const old=fallbacks.get(r.value);if(old&&old!==normalize(r.persona))return {ok:false,error:'Conflicting historical assignment on line '+(i+1)+'.'};fallbacks.set(r.value,normalize(r.persona));}
      for(const c of r.conditions)if(fieldSpec(c.field).base==='tag'&&!isKnownTag(c.value))warnings.push({line:i+1,tag:c.value,message:'Unknown native tag on line '+(i+1)+': '+c.value+'. Kept for compatibility with future tags.'});
      rules.push(r);if(rules.length>limits.rules)return {ok:false,error:'Too many rules (maximum '+limits.rules+').'};
    }return {ok:true,rules:Object.freeze(rules),warnings};
  }
  function parse(text){const input=String(text??'');if(input===cachedText)return cachedRules;const result=validate(input);cachedText=input;cachedValid=result.ok;cachedRules=result.ok?result.rules:Object.freeze([]);return cachedRules;}
  function resolve(rules,id,fields,trace=null){
    const normalizedId=normalize(id),raw=fields?.tags,tags=Array.isArray(raw)?new Set(raw.map(normalize)):typeof raw==='string'?new Set(raw.split(',').map(normalize)):null;
    const test=c=>{const spec=fieldSpec(c.field);if(!spec)return null;const {neg,base,mode}=spec;let hit;if(base==='id'||base==='fallback-id'){if(!uuid.test(normalizedId))return null;hit=c.value===normalizedId;}else if(base==='tag'){if(tags===null)return null;hit=tags.has(c.value);}else{if(typeof fields?.[base]!=='string')return null;hit=textHit(normalize(fields[base]),c.value,effectiveMode(mode,c.value));}return neg?!hit:hit;};
    const evaluate=r=>{let unknown=false;for(const c of r.conditions){const v=test(c);if(v===false)return false;if(v===null)unknown=true;}return unknown?null:true;};
    const groups=[rules.filter(r=>r.conditions.some(c=>c.field==='id')),rules.filter(r=>r.field!=='fallback-id'&&!r.conditions.some(c=>c.field==='id')),rules.filter(r=>r.field==='fallback-id')];
    // A known alternative for the same Persona is safe even when an earlier field is missing.
    // Never bypass an unresolved higher-priority rule for a different Persona.
    const evaluations=trace?new Map():null;
    if(trace)for(let i=0;i<groups.length;i++)for(const r of groups[i]){const v=evaluate(r);evaluations.set(r,v);trace.push({rule:r,priority:i+1,status:v===null?'unknown':v?'match':'no-match'});}
    const unknownPersonas=new Set();
    for(const group of groups)for(const r of group){
      const v=evaluations?evaluations.get(r):evaluate(r),persona=normalize(r.persona);
      if(v===null){unknownPersonas.add(persona);continue;}
      if(v)return unknownPersonas.size===0||(unknownPersonas.size===1&&unknownPersonas.has(persona))?{rule:r,unresolved:false}:{rule:null,unresolved:true};
    }
    return {rule:null,unresolved:unknownPersonas.size>0};
  }
  const match=(rules,id,fields)=>resolve(rules,id,fields).rule;
  function simulate(rules,id,fields){const trace=[],decision=resolve(rules,id,fields,trace),matches=trace.filter(x=>x.status==='match'),unknown=trace.filter(x=>x.status==='unknown');return {...decision,matches,unknown,conflict:new Set(matches.map(x=>normalize(x.rule.persona))).size>1};}
  const engagementDefaults=Object.freeze([0,1,5,25,50]);
  const engagementNames=Object.freeze(['Previewed','Tried','Sampled','Engaged','Established','Long-running']);
  function validEngagementThresholds(v){return Array.isArray(v)&&v.length===5&&v[0]===0&&v.every((x,i)=>Number.isSafeInteger(x)&&x>=0&&(!i||x>v[i-1]));}
  function engagementClass(n,thresholds=engagementDefaults){if(!Number.isSafeInteger(n)||n<0||!validEngagementThresholds(thresholds))return null;const i=thresholds.findIndex(x=>n<=x);return engagementNames[i<0?5:i];}
  // A partial or newer incomplete snapshot cannot prove a conversation was merely previewed.
  function engagementSnapshot(row,thresholds=engagementDefaults){const s=row?.complete,p=row?.partial;if(!s||s.complete!==true||!Number.isSafeInteger(s.capturedAt)||p&&(!Number.isSafeInteger(p.capturedAt)||p.capturedAt>=s.capturedAt))return null;return engagementClass(s.totals?.user,thresholds);}

  const isValid=text=>{parse(text);return cachedValid;};
  const serialize=r=>[r.persona,...r.conditions.flatMap(c=>[c.field,c.value])].join(' | ');
  function merge(current,incoming){const a=validate(current),b=validate(incoming);if(!a.ok)return a;if(!b.ok)return b;const combined=validate([...a.rules,...b.rules].map(serialize).join('\n'));return combined.ok?{...combined,text:combined.rules.map(serialize).join('\n'),added:combined.rules.length-a.rules.length}:combined;}
  // Archive classification v1, pinned to rules blob 43ab4d98594d81bcaa97aa384ab0ef17f5883b27.
  // Lexical candidates only; never used by resolve() or native switching.
  const classificationContract='archive-public-classification-v1';
  const classLabels={wlw:["WLW","GL","Lesbian","Yuri","Girls Love","Girls' Love","Girl's Love","Girl Love","Women Loving Women"],mlm:["MLM","BL","Gay","Yaoi","Boys Love","Boys' Love","Boy's Love","Boy Love","Men Loving Men"],
    'female-pov':['FemalePOV','Female POV','Female-POV','FemPOV','Fem POV'],'male-pov':['MalePOV','Male POV','Male-POV'], 'any-pov':['AnyPOV','Any POV','Any-POV'],
    fantasy:['Fantasy'],supernatural:['Supernatural'],mythical:['Mythical','Mythological','Mythic'],vampire:['Vampire','Vampires'],werewolf:['Werewolf','Werewolves'],dragon:['Dragon','Dragons'],demon:['Demon','Demons'],elf:['Elf','Elves'],fairy:['Fairy','Fairies','Fae'],romantic:['Romantic','Romance'],friend:['Friend','Friends'],roommate:['Roommate','Roommates'],partner:['Partner','Married Partner'],rpg:['RPG','Roleplay','Role Play'],'multi-character':['Multiple Characters','Multi Character','Multi-Character','MultiCharacter','Group Chat'],'single-character':['Single Character','Single-Character','SingleCharacter']};
  const exclusiveGroups=[['female-pov','male-pov','any-pov'],['single-character','multi-character']];
  const labelNormalize=v=>normalize(v).replace(/’/g,"'").replace(/\s+/gu,' ');
  const compiledLabels=Object.entries(classLabels).map(([category,labels])=>[category,labels.map(label=>[label,labelNormalize(label),new RegExp('(?:^|[^\\p{L}\\p{N}_])'+labelNormalize(label).replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'(?=$|[^\\p{L}\\p{N}_])','u')])]);
  function classify(fields={}){
    const categories={};
    for(const [category,labels] of compiledLabels){const evidence=[];
      for(const tag of Array.isArray(fields.tags)?fields.tags:[])if(typeof tag==='string'&&labels.some(([,n])=>labelNormalize(tag)===n))evidence.push({field:'tags',label:tag,kind:'native-tag'});
      for(const field of ['name','title'])if(typeof fields[field]==='string'){const n=labelNormalize(fields[field]);for(const [label,,pattern] of labels)if(pattern.test(n))evidence.push({field,label,kind:'explicit-text-label-candidate'});}
      if(evidence.length)categories[category]=evidence;
    }
    return {contract:classificationContract,categories,potentialConflicts:exclusiveGroups.filter(g=>g.filter(c=>categories[c]).length>1)};
  }
  const topicWords=['WLW','GL','Lesbian','Yuri','MLM','BL','Gay','Yaoi','FemalePOV','MalePOV'];
  // Native history is a conversation-level association observed at a point in
  // time. It is not a record of which Persona authored every message.
  function nativeHistoryGroups(group){
    const groups=new Map();if(!group?.rows||typeof group.rows!=='object'||Array.isArray(group.rows))return groups;
    for(const r of Object.values(group.rows)){if(!uuid.test(r?.bot||'')||!uuid.test(r.conversation||''))continue;const list=groups.get(r.bot)||[];list.push(r);groups.set(r.bot,list);}
    return groups;
  }
  function nativeHistoryChoice(group,bot){
    const rows=nativeHistoryGroups(group).get(bot)||[];if(!rows.length)return {state:'none'};
    if(group.limited||rows.some(r=>r.conflict||!uuid.test(r.persona||'')||!Number.isSafeInteger(r.lastAt)))return {state:'review'};
    const last=Math.max(...rows.map(r=>r.lastAt)),latest=rows.filter(r=>r.lastAt===last);
    if(latest.some(r=>r.persona!==latest[0].persona)||!latest.some(r=>Number.isSafeInteger(r.userAt)&&r.userAt<=r.lastAt))return {state:'review'};
    // Mixed associations may reflect deliberate switching. Do not automate them.
    if(rows.some(r=>r.persona!==latest[0].persona))return {state:'review'};
    return {state:'observed',persona:latest[0].persona,at:last};
  }
  function nativePersonaUsageRanking(group,personas){
    const known=new Map((Array.isArray(personas)?personas:[]).filter(p=>uuid.test(p?.id||'')&&typeof p.name==='string').map(p=>[normalize(p.id),{id:normalize(p.id),name:p.name,observed:0,interacted:0,lastObservedActivity:null}]));
    if(!group?.rows||typeof group.rows!=='object'||Array.isArray(group.rows))return [];
    for(const r of Object.values(group.rows)){
      const p=known.get(normalize(r?.persona));if(!p||!uuid.test(r?.bot||'')||!uuid.test(r?.conversation||'')||r.conflict)continue;
      p.observed++;
      if(Number.isSafeInteger(r.userAt)&&Number.isSafeInteger(r.lastAt)&&r.userAt>0&&r.userAt<=r.lastAt){p.interacted++;p.lastObservedActivity=Math.max(p.lastObservedActivity||0,r.lastAt);}
    }
    return [...known.values()].sort((a,b)=>a.interacted-b.interacted||(a.lastObservedActivity||0)-(b.lastObservedActivity||0)||a.name.localeCompare(b.name)||a.id.localeCompare(b.id));
  }
  function nativeHistorySuggestions(group,personas){
    const known=new Map(personas.filter(p=>uuid.test(p?.id||'')).map(p=>[normalize(p.id),p]));const result=[];
    for(const [bot,rows] of nativeHistoryGroups(group)){
      const ids=new Set(rows.map(r=>r.persona||'')),mixed=ids.size!==1||rows.some(r=>r.conflict)||!!group.limited;
      for(const id of ids){const p=known.get(id);if(!p)continue;const same=rows.filter(r=>r.persona===id);const evidence=same.find(r=>r.name||r.title);result.push({bot,personaId:id,persona:p.name,name:evidence?.name||evidence?.title||bot,conversations:same.length,interacted:same.filter(r=>Number.isSafeInteger(r.userAt)).length,mixed,rule:id+' | fallback-id | '+bot});}
    }
    return result.sort((a,b)=>Number(a.mixed)-Number(b.mixed)||b.interacted-a.interacted||a.name.localeCompare(b.name));
  }
  function suggestionCandidates(personas, rows=[], archive={}, localMetadata={}) {
    const known=new Map((Array.isArray(personas)?personas:[]).filter(p=>uuid.test(p?.id||'')&&typeof p.name==='string').map(p=>[normalize(p.id),p]));
    const candidates=new Map(), byBot=new Map();
    const add=(p,field,value,source,botId='',review=false,provenance=null)=>{
      const key=[p.id,field,normalize(value)].join('|');
      if(!candidates.has(key))candidates.set(key,{persona:p.name,personaId:normalize(p.id),field,value,rule:[normalize(p.id),field,value].join(' | '),sources:new Set(),bots:new Set(),review:false,provenance:[]});
      const c=candidates.get(key);c.sources.add(source);if(botId)c.bots.add(botId);c.review ||= review;if(provenance&&c.provenance.length<8&&!c.provenance.some(x=>JSON.stringify(x)===JSON.stringify(provenance)))c.provenance.push(provenance);
    };
    for(const p of known.values()){
      const txt=normalize(String(p.description||p.highlights||'').slice(0,8000));
      // Literal fictional-character labels, not a classification of the account owner.
      for(const topic of topicWords){if(!textHit(txt,normalize(topic),'word'))continue;
        if(isKnownTag(topic))add(p,'tag',topic,'Captured Persona text');
        if(['GL','Lesbian','Yuri','BL','Gay','Yaoi'].includes(topic)){
          for(const field of ['name-word','title-word'])add(p,field,topic,'Captured Persona text');
          add(p,'tag',['GL','Lesbian','Yuri'].includes(topic)?'WLW':'MLM','Related tag suggestion from Persona text');
        }
      }
    }
    for(const row of rows)for(const s of (row?.complete||row?.partial?[row.complete,row.partial]:[row])){
      if(!uuid.test(s?.botId||'')||!(s.totals?.user>0))continue;
      const bot=normalize(s.botId),id=uuid.test(s.personaId||'')?normalize(s.personaId):'';
      if(!byBot.has(bot))byBot.set(bot,{ids:new Set(),rows:[]});const r=byBot.get(bot);r.ids.add(id);r.rows.push(s);
    }
    for(const [bot,data] of byBot){
      // Mixed or missing Persona attribution cannot establish a bot-specific preference.
      // Retain the distinct observed assignments and mark them mixed for review.
      const mixed=data.ids.size!==1||data.ids.has('');
      for(const id of data.ids){const p=known.get(id);if(!p)continue;
        const addEvidence=(a,source,allowTags,extraConflict=false,historical=false)=>{
          const result=classify(a),review=historical||mixed||extraConflict||result.potentialConflicts.length>0;
          const suffix=(mixed?' (mixed/unknown attribution)':'')+(extraConflict||result.potentialConflicts.length?' (conflicting labels across observations)':'');
          const provenance=field=>a.provenance?.[field]?{field,...a.provenance[field]}:null;
          if(allowTags)for(const tag of a.tags||[])if(isKnownTag(tag))add(p,'tag',tag,source+' tags'+suffix,bot,review,provenance('tags'));
          for(const evidence of Object.values(result.categories).flat())if(evidence.kind==='explicit-text-label-candidate'){
            // Only propose a rule the existing runtime word matcher can actually recognize.
            if(!textHit(normalize(a[evidence.field]),normalize(evidence.label),'word'))continue;
            add(p,evidence.field+'-word',evidence.label,source+' '+evidence.field+suffix,bot,true,provenance(evidence.field));
          }
        };
        const local=localMetadata[bot],arch=archive[bot];
        // Compare distinct observations without merging native fields or treating history as current.
        const historicalObservations=(Array.isArray(arch?.history)?arch.history:[]).filter(h=>['name','title','tags'].includes(h?.field)).map(h=>({[h.field]:h.value}));
        const seenCategories=new Set([local,arch,...historicalObservations,...data.rows.map(s=>({name:s.botName,title:s.botTitle}))].filter(Boolean).flatMap(a=>Object.keys(classify(a).categories)));
        const crossConflict=exclusiveGroups.some(g=>g.filter(c=>seenCategories.has(c)).length>1);
        for(const s of data.rows.filter(s=>normalize(s.personaId)===id))addEvidence({name:s.botName,title:s.botTitle},'Recovered conversation bot',false,crossConflict);
        if(local)addEvidence(local,'Local Bot Status snapshot',true,crossConflict);
        if(arch)addEvidence(arch,'Archive historical',true,crossConflict,true);
      }
    }
    const groups=new Map();for(const c of candidates.values()){const k=c.field+'|'+normalize(c.value);if(!groups.has(k))groups.set(k,new Set());groups.get(k).add(c.personaId);}
    return [...candidates.values()].map(c=>({...c,sources:[...c.sources],bots:c.bots.size,conflict:groups.get(c.field+'|'+normalize(c.value)).size>1})).sort((a,b)=>Number(a.conflict)-Number(b.conflict)||b.bots-a.bots||a.persona.localeCompare(b.persona)||a.value.localeCompare(b.value));
  }
  function archiveSuggestionFields(body,id){
    if(body?.schemaVersion!==1||body.contract!=='archive-reference-metadata-v1'||body.result!=='found'||body.resource?.creationType!=='chatbot'||normalize(body.resource.id)!==normalize(id))return null;
    const output={provenance:{},availability:body.availability?.lastObservedStatus||'unknown',lastObservedAt:body.availability?.lastObservedAt||null};
    for(const key of ['name','title','tags','description']){const f=body.metadata?.[key];if(f?.state!=='observed'||f.historical!==true||!['archive-public-crawler','archive-public-catalog'].includes(f.source))continue;
      if(key==='tags'&&Array.isArray(f.value)&&f.value.every(v=>typeof v==='string'))output.tags=f.value.slice(0,100);
      else if(key!=='tags'&&typeof f.value==='string')output[key]=f.value.slice(0,key==='description'?8000:400);
      if(output[key]!==undefined){output[key+'ObservedAt']=typeof f.observedAt==='string'?f.observedAt:null;output.provenance[key]={source:f.source,nativeSource:f.nativeSource||null,observedAt:output[key+'ObservedAt'],historical:true};}
    }return Object.keys(output.provenance).length?output:null;
  }
  const compactContract='archive-compact-public-metadata-v1';
  const publicSources=new Set(['typesense','typesense:latest','typesense:explore','typesense:popular','typesense:trending','typesense:top-rated','character-api']);
  const dated=v=>typeof v==='string'&&/^\d{4}-\d\d-\d\dT.+(?:Z|[+-]\d\d:\d\d)$/.test(v)&&Number.isFinite(Date.parse(v));
  function shardFor(id){const text=normalize(id);if(!uuid.test(text))return null;let h=2166136261;for(const c of text)h=Math.imul(h^c.charCodeAt(0),16777619);return (h&63).toString(16).padStart(2,'0');}
  function compactFields(row){const p=Array.isArray(row)?row[6]:null;if(p?.contract!==compactContract||p.historical!==true||p.currentVerified!=='unknown')return null;
    const out={provenance:{},lastObservedPublicAt:dated(p.lastObservedPublicAt)?p.lastObservedPublicAt:null,history:[],historyTruncated:p.historyTruncated===true};
    if(!out.lastObservedPublicAt)return null;
    const checked=(key,f)=>{if(!publicSources.has(f?.nativeSource)||!dated(f.observedAt))return null;const v=f.value;if(key==='tags'?!(Array.isArray(v)&&v.length<=80&&v.every(t=>typeof t==='string'&&t.length<=120)):!(typeof v==='string'&&v.trim()&&v.length<=240))return null;return {value:v,observedAt:f.observedAt,nativeSource:f.nativeSource};};
    for(const key of ['name','title','tags']){const f=checked(key,p.fields?.[key]);if(!f)continue;out[key]=f.value;out[key+'ObservedAt']=f.observedAt;out.provenance[key]={source:compactContract,nativeSource:f.nativeSource,observedAt:f.observedAt,historical:true};}
    for(const h of Array.isArray(p.history)?p.history.slice(-4):[])if(['name','title','tags'].includes(h?.field)){const f=checked(h.field,h);if(f)out.history.push({field:h.field,...f});}
    return Object.keys(out.provenance).length?out:null;
  }
  function readCompactShard(body,bucket){if(body?.schemaVersion!==3||!body.bots||typeof body.bots!=='object'||Array.isArray(body.bots)||!/^([0-3][0-9a-f])$/.test(bucket))throw Error('Unsupported Archive shard');
    const records=Object.create(null);let total=0;for(const [id,row] of Object.entries(body.bots)){if(!uuid.test(id)||id!==normalize(id)||shardFor(id)!==bucket)continue;total++;const f=compactFields(row);if(f)records[id]=f;}return {records,total,projected:Object.keys(records).length};
  }
  // Coverage is for the selected local history only, not the whole public index.
  // An explicitly observed empty tag array is evidence; an absent field is not.
  function suggestionCoverage(ids,local={},archive={}){
    const fields=['name','title','tags'], counts={total:0,matchedArchive:0,unresolved:0,fields:{}};
    for(const k of fields)counts.fields[k]={local:0,historicalOnly:0,unknown:0};
    const known=(a,k)=>k==='tags'?Array.isArray(a?.tags)&&a.tags.every(t=>typeof t==='string'):typeof a?.[k]==='string'&&!!a[k].trim();
    for(const id of new Set((ids||[]).map(normalize).filter(id=>uuid.test(id)))){
      counts.total++;let missing=false,hasArchive=false;
      for(const k of fields){const l=known(local[id],k),h=known(archive[id],k);hasArchive ||= h;
        if(l)counts.fields[k].local++;else if(h)counts.fields[k].historicalOnly++;else {counts.fields[k].unknown++;missing=true;}}
      if(missing)counts.unresolved++;if(hasArchive)counts.matchedArchive++;
    }return counts;
  }
  const api=Object.freeze({miniBase,miniId,personaDirectory,resolvePersonaTarget,migratePersonaTargets,parse,validate,isValid,resolve,match,simulate,engagementDefaults,engagementNames,validEngagementThresholds,engagementClass,engagementSnapshot,merge,normalize,uuid,limits,officialTags,isKnownTag,nativeHistoryChoice,nativeHistorySuggestions,nativePersonaUsageRanking,suggestionCandidates,archiveSuggestionFields,classify,shardFor,compactFields,readCompactShard,suggestionCoverage});
  if(typeof module==='object'&&module.exports)module.exports=api;else globalThis.DSQPersonaRules=api;
})();

// Language evidence: palette and lexical vocabulary adapted from Archive PR #110
// (3cdc667e528f3bbc18d3f933c744090fde333236, archive-language-evidence-v1 revision 1).
// QoL revision 2: preserve combining marks and distinguish Malay/Indonesian
// using exclusive lexical markers rather than competing with their shared lexicon.
(()=>{
  "use strict";
  const names=Object.freeze({"en":"English","de":"German","es":"Spanish","fr":"French","it":"Italian","pt":"Portuguese","nl":"Dutch","pl":"Polish","tr":"Turkish","vi":"Vietnamese","ja":"Japanese","ko":"Korean","zh":"Chinese","ru":"Russian","uk":"Ukrainian","bg":"Bulgarian","sr":"Serbian","be":"Belarusian","ar":"Arabic","fa":"Persian","ur":"Urdu","he":"Hebrew","th":"Thai","hi":"Hindi","mr":"Marathi","ne":"Nepali","el":"Greek","ms":"Malay","id":"Indonesian","cs":"Czech","sk":"Slovak","ro":"Romanian","hu":"Hungarian","sv":"Swedish","da":"Danish","no":"Norwegian","fi":"Finnish","fil":"Filipino / Tagalog","sw":"Swahili"}), groups=Object.freeze({"cyrl":"Cyrillic (unspecified)","hani":"Han script (unspecified)","arab":"Arabic script (unspecified)","deva":"Devanagari (unspecified)","ms-id":"Malay / Indonesian (ambiguous)"});
  const vocabulary={"en":["the","and","you","your","with","for","from","this","that","are","was","have","has","they","their","about","into","would","could","should","when","where"],"de":["der","die","das","und","ist","nicht","mit","für","ich","du","sie","wir","ein","eine","auf","aus","dem","den","aber","auch","oder","wenn"],"es":["el","la","los","las","que","de","del","con","para","por","una","uno","eres","está","esta","como","pero","cuando","donde","tiene","sus","muy","más","mas","sin","sobre","entre","ella","él","hombre","mujer","chica","chico","cuerpo","suave","pesado","pesada","obsceno","obscena","pervertido","pervertida","extremadamente","caótico","caótica","caotico","caotica","quiere","quiero","quieres","puede","puedo","puedes","tengo","tienes","dormir","contigo","conmigo","temo","miedo","oscuridad","porque","porqué","siempre","nunca","solo","sola","corrupción","corrupcion","femenina","femenino","novio","novia","ciudad","chico","chica","hacia","desde","vida","amor","este","esta","libro","tradición","tradicion","explicación","explicacion","fusiona","embriagador","embriagadora","acaba","salvar","están","estan","tejado","techo","culona","dicho","dicha","encuentra","sucede","historia","personaje"],"fr":["le","la","les","des","une","un","avec","pour","dans","est","vous","tu","elle","il","mais","comme","quand","où","sur","pas","son","et","au","toi","ce","veux","voulez","sont","cette","ces","chez","leur","leurs","nous","notre","votre","peut","être","été","fait","faire"],"it":["il","lo","la","gli","le","una","uno","con","per","che","sei","è","sono","ma","come","quando","dove","non","suo","sua","nel"],"pt":["o","a","os","as","uma","um","com","para","que","você","voce","vc","está","esta","não","nao","mas","como","quando","onde","seu","sua","versão","versao","português","portugues","feito","feita","fazem","fazer","bebida","competição","competicao","agora","quer","mãe","mae","voces","vocês","minha","meu","pra","tá","ta","coisas","estranhas","estranhos","acontece","acontecem","aconteceu","história","historia","personagem","também","tambem","vocês","enquanto","mesmo","mesma"],"nl":["de","het","een","en","met","voor","van","dat","dit","niet","jij","je","zij","hij","maar","als","waar","heeft","zijn","haar"],"pl":["jest","nie","dla","oraz","ale","jak","kiedy","gdzie","jego","jej","się","sie","ten","ta","to","który","ktory","przez","zawsze","może","moze"],"vi":["của","và","trong","người","những","được","không","một","này","bạn","với","có","cho","là","như","khi","đến","các","nếu","tại","thế","giới","nhân","vật"],"tr":["bir","ve","ile","için","icin","bu","şu","su","değil","degil","sen","siz","o","ama","gibi","zaman","nerede","onun","var","olan"],"ms-id":["yang","dan","dengan","untuk","dalam","adalah","ini","itu","tidak","bukan","akan","boleh","bisa","sudah","telah","saya","anda","kamu","mereka","dia","seorang","sebuah","kisah","gadis","lelaki","perempuan","dunia","cerita","tentang","daripada","kepada","sebagai","sangat","hingga","kerana","karena","bagaimana","hidup","tersebut","setiap","hingga"],"ms":["awak","kerana","bahawa","ianya","sahaja","mereka","sehingga","mahukan","menerusi"],"id":["karena","nggak","banget","kalian","cewek","cowok","bahwa","bikin","seperti","sedang"],"uk":["що","це","вона","його","дуже","якщо","коли","від","мене","тебе","завжди","який","яка","після"],"ru":["что","это","она","его","очень","если","когда","меня","тебя","всегда","который","которая","после","здесь"],"bg":["това","съм","беше","които","когато","защото","много","нейният","винаги","трябва"],"sr":["шта","овде","такође","његов","њена","увек","зашто","мораш","хоћеш","није"],"be":["гэта","што","калі","вельмі","яго","яна","заўсёды","пасля","таму","можаш"],"fa":["است","برای","شما","آنها","این","آن","خواهد","همیشه","باید","نیست"],"ur":["ہے","ہیں","میں","اور","آپ","سے","کو","کی","کے","یہ","تھا","ہوں"],"ar":["الذي","التي","هذا","هذه","أنت","على","لكن","عندما","هناك","مع","كان"],"hi":["है","हैं","और","आप","तुम","यह","वह","में","लिए","नहीं","करना"],"mr":["आहे","आहेत","आणि","तुम्ही","तुला","त्याला","मध्ये","नाही","होते","म्हणून"],"ne":["छ","छन्","तपाईं","तिमी","हुन्छ","भएको","गर्ने","गर्छ","लागि","होइन"],"cs":["který","která","když","není","jsou","jsem","tvoje","něco","protože","může","vždy"],"sk":["ktorý","ktorá","keď","nie","som","sú","tvoje","niečo","pretože","môže","vždy"],"ro":["este","sunt","pentru","care","când","unde","acest","această","fiind","întotdeauna","poate","tine"],"hu":["hogy","egy","nem","van","vagy","mert","amikor","ahogy","mindig","neked","veled"],"sv":["och","att","inte","är","för","med","som","jag","du","det","där","alltid"],"da":["ikke","og","med","som","jeg","dig","hvor","hvordan","altid","fordi","hendes"],"no":["ikke","og","med","som","jeg","deg","hvor","hvordan","alltid","fordi","hennes"],"fi":["että","kanssa","olet","minä","sinä","joka","mutta","aina","sinun","hänen","koska"],"fil":["ang","mga","hindi","ikaw","siya","ito","iyon","naman","para","dahil","kapag","kanya"],"sw":["kwa","yeye","wewe","lakini","hivyo","hapa","hiyo","yake","ambaye","sana","wakati"]};
  const lex=Object.entries(vocabulary).map(([code,words])=>[code,new Set(words)]);
  const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
  const norm=v=>typeof v==='string'?v.normalize('NFKC').toLowerCase().replace(/\{\{[^}]{1,80}\}\}|https?:\/\/\S+/gu,' ').replace(/\s+/gu,' ').trim().slice(0,12000):'';
  const isCode=c=>own(names,c);
  function codeOf(v){const c=norm(v).replace(/_/g,'-');if(isCode(c))return c;if(c==='tagalog'||c==='filipino'||c==='tl')return 'fil';if(/^[a-z]{2,3}(?:-[a-z0-9]{2,8})+$/u.test(c)&&isCode(c.split('-')[0]))return c.split('-')[0];return Object.keys(names).find(k=>norm(names[k])===c)||'';}
  const count=(v,re)=>(v.match(re)||[]).length;
  function detectText(text,{title=false}={}){
    const v=norm(text),letters=count(v,/\p{L}/gu),tokens=new Set((v.match(/\p{L}[\p{L}\p{M}]*/gu)||[]).filter(t=>count(t,/\p{L}/gu)>=2));
    if(letters<4)return null;
    const counts=[['ja',count(v,/[\p{Script=Hiragana}\p{Script=Katakana}]/gu)],['ko',count(v,/\p{Script=Hangul}/gu)],['el',count(v,/\p{Script=Greek}/gu)],['he',count(v,/\p{Script=Hebrew}/gu)],['th',count(v,/\p{Script=Thai}/gu)],['cyrl',count(v,/\p{Script=Cyrillic}/gu)],['hani',count(v,/\p{Script=Han}/gu)],['arab',count(v,/\p{Script=Arabic}/gu)],['deva',count(v,/\p{Script=Devanagari}/gu)]];
    if(counts[0][1]>=2){counts[0][1]+=counts[6][1];counts[6][1]=0;}
    counts.sort((a,b)=>b[1]-a[1]);const [sc,n]=counts[0],dominant=n>=4&&n>letters/2;
    if(title&&!dominant&&(tokens.size<4||letters<18||(!/[¿¡!?…,:;.]/u.test(v)&&v.length<30)))return null;
    if(dominant&&isCode(sc))return {code:sc,method:'script'};
    const family=sc==='cyrl'?['ru','uk','bg','sr','be']:sc==='arab'?['ar','fa','ur']:sc==='deva'?['hi','mr','ne']:[];
    const scores=lex.filter(([c])=>!dominant||family.includes(c)).map(([c,set])=>[c,[...tokens].filter(t=>set.has(t)).length]);
    const scoresMap=new Map(scores);
    // Shared Malay/Indonesian words are a family observation, not proof of either member.
    if(!dominant){const shared=scoresMap.get('ms-id')||0,ms=scoresMap.get('ms')||0,id=scoresMap.get('id')||0;const msDistinct=ms-(tokens.has('mereka')?1:0);const distinct=msDistinct>=2&&msDistinct>id?'ms':id>=2&&id>msDistinct?'id':'';const combined=Math.max(shared,ms,id);
      for(let i=scores.length-1;i>=0;i--)if(['ms','id','ms-id'].includes(scores[i][0]))scores.splice(i,1);scores.push([distinct||'ms-id',combined]);}
    scores.sort((a,b)=>b[1]-a[1]);const [best,score]=scores[0]||['',0],second=scores[1]?.[1]||0;
    if((score>=3&&score>second)||(score>=2&&letters>=28&&score>=second+2))return {code:best,method:own(groups,best)?'word-group':'words'};
    return dominant&&own(groups,sc)?{code:sc,method:'script-group'}:null;
  }
  function summarize(evidence){const codes=[...new Set(evidence.filter(x=>isCode(x.code)).map(x=>x.code))].sort(),ambiguous=[...new Set(evidence.filter(x=>own(groups,x.code)).map(x=>x.code))].sort();return {contract:'dsq-language-evidence-v2',revision:2,codes,ambiguous,evidence,state:codes.length>1?'mixed':codes.length?'identified':ambiguous.length?'ambiguous':'unknown'};}
  function languageEvidence(row={}){const evidence=[],add=(code,field,method)=>{if(isCode(code)||own(groups,code))evidence.push({code,field,method});};
    const native=codeOf(row.language||row.languageCode);if(native)add(native,'language','reported');
    for(const tag of Array.isArray(row.tags)?row.tags:[]){const c=codeOf(norm(tag).replace(/^language:\s*/,''));if(c)add(c,'tags','explicit-tag');}
    for(const field of ['name','title','description','greeting']){const text=row[field];if(typeof text!=='string')continue;const prefix=norm(text).match(/^\[([a-z]{2,3})\](?=\s|$|[:–—-])/);if(prefix&&isCode(prefix[1]))add(prefix[1],field,'explicit-prefix');const d=detectText(text,{title:field==='name'||field==='title'});if(d)add(d.code,field,d.method);}
    return summarize(evidence);}
  // Retain the old ms preference as the combined selector. The new precise
  // Malay selector uses ms-only in saved preferences, but evidence uses ISO ms.
  const selectionNames=Object.freeze({...names,ms:'Malay / Indonesian (legacy combined)','ms-only':'Malay'});
  function selectedCodes(values){const out=new Set();for(const raw of Array.isArray(values)?values:[]){const c=norm(raw);if(c==='ms'){out.add('ms');out.add('id');}else if(c==='ms-only')out.add('ms');else if(isCode(c))out.add(c);}return [...out];}
  function hiddenCode(result,values,mode){
    const selected=new Set(selectedCodes(values));if(!selected.size)return '';
    const precise=result.codes.find(c=>mode==='exclude'?selected.has(c):!selected.has(c));if(precise)return precise;
    // A script/family can be incompatible with every selected language even
    // when its precise language is unknown. Never label it as one member.
    // If any plausible supported member overlaps an include selection, leave
    // it visible. For exclude, only the closed Malay/Indonesian pair is safe
    // to hide as a group; scripts can include languages outside our palette.
    const families={cyrl:['ru','uk','bg','sr','be'],hani:['zh','ja','ko'],arab:['ar','fa','ur'],deva:['hi','mr','ne'],'ms-id':['ms','id']};
    return (result.ambiguous||[]).find(group=>{
      const members=families[group];if(!members)return false;
      return mode==='exclude'?group==='ms-id'&&members.every(c=>selected.has(c)):!members.some(c=>selected.has(c));
    })||'';
  }
  function historicalEvidence(fields){const evidence=[];for(const field of ['name','title','tags']){const p=fields?.provenance?.[field];if(p?.source!=='archive-compact-public-metadata-v1'||p.historical!==true||!['typesense','typesense:latest','typesense:explore','typesense:popular','typesense:trending','typesense:top-rated','character-api'].includes(p.nativeSource)||typeof p.observedAt!=='string'||!/^\d{4}-\d\d-\d\dT.+(?:Z|[+-]\d\d:\d\d)$/.test(p.observedAt)||!Number.isFinite(Date.parse(p.observedAt)))continue;const value=fields[field];if(field==='tags'?!(Array.isArray(value)&&value.length<=80&&value.every(t=>typeof t==='string'&&t.length<=120)):!(typeof value==='string'&&value.trim()&&value.length<=240))continue;const d=languageEvidence({[field]:value});for(const e of d.evidence)evidence.push({...e,source:p.source,nativeSource:p.nativeSource,observedAt:p.observedAt,historical:true,currentVerified:'unknown'});}return summarize(evidence);}
  function reviewEvidence(local,historical){const current=languageEvidence(local);return {local:current,historical:historicalEvidence(historical),preferred:current.state!=='unknown'?'local':'historical-review-only'};}
  globalThis.DSQLanguageEvidence=Object.freeze({names,groups,selectionNames,isCode,selectedCodes,detectText,languageEvidence,historicalEvidence,reviewEvidence,hiddenCode});
})();
