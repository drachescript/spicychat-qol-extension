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
    // Unicode letters, numbers and combining marks are word characters. Punctuation, including underscore, separates labels.
    return new RegExp('(?:^|[^\\p{L}\\p{N}\\p{M}])'+escaped+'(?=$|[^\\p{L}\\p{N}\\p{M}])','u').test(text);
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
  const api=Object.freeze({parse,validate,isValid,resolve,match,merge,normalize,uuid,limits,officialTags,isKnownTag});
  if(typeof module==='object'&&module.exports)module.exports=api;else globalThis.DSQPersonaRules=api;
})();
