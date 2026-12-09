// Pure local rule parsing and evaluation. No storage or network access.
(()=>{
  "use strict";
  const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
  const normalize=value=>String(value??'').normalize('NFKC').trim().toLowerCase();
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
  function resolve(rules,id,fields){
    const normalizedId=normalize(id),raw=fields?.tags,tags=Array.isArray(raw)?new Set(raw.map(normalize)):typeof raw==='string'?new Set(raw.split(',').map(normalize)):null;
    const test=c=>{const spec=fieldSpec(c.field);if(!spec)return null;const {neg,base,mode}=spec;let hit;if(base==='id'||base==='fallback-id'){if(!uuid.test(normalizedId))return null;hit=c.value===normalizedId;}else if(base==='tag'){if(tags===null)return null;hit=tags.has(c.value);}else{if(typeof fields?.[base]!=='string')return null;hit=textHit(normalize(fields[base]),c.value,effectiveMode(mode,c.value));}return neg?!hit:hit;};
    const evaluate=r=>{let unknown=false;for(const c of r.conditions){const v=test(c);if(v===false)return false;if(v===null)unknown=true;}return unknown?null:true;};
    const groups=[rules.filter(r=>r.conditions.some(c=>c.field==='id')),rules.filter(r=>r.field!=='fallback-id'&&!r.conditions.some(c=>c.field==='id')),rules.filter(r=>r.field==='fallback-id')];
    // A known alternative for the same Persona is safe even when an earlier field is missing.
    // Never bypass an unresolved higher-priority rule for a different Persona.
    const unknownPersonas=new Set();
    for(const group of groups)for(const r of group){
      const v=evaluate(r),persona=normalize(r.persona);
      if(v===null){unknownPersonas.add(persona);continue;}
      if(v)return unknownPersonas.size===0||(unknownPersonas.size===1&&unknownPersonas.has(persona))?{rule:r,unresolved:false}:{rule:null,unresolved:true};
    }
    return {rule:null,unresolved:unknownPersonas.size>0};
  }
  const match=(rules,id,fields)=>resolve(rules,id,fields).rule;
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
  const api=Object.freeze({parse,validate,isValid,resolve,match,merge,normalize,uuid,limits,officialTags,isKnownTag,nativeHistoryChoice,nativeHistorySuggestions,suggestionCandidates,archiveSuggestionFields,classify,shardFor,compactFields,readCompactShard,suggestionCoverage});
  if(typeof module==='object'&&module.exports)module.exports=api;else globalThis.DSQPersonaRules=api;
})();
