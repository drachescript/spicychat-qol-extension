/* Read-only two-level native conversation scan. No network or storage until called. */
(()=>{'use strict';
const uuid=v=>typeof v==='string'&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(v)?v.toLowerCase():null;
const need=(v,m)=>{if(!v)throw Error(m);};
const initial=()=>({version:1,outer:'',seeds:null,seedIndex:0,inner:'',rows:null,rowIndex:0,seedFound:false,visited:0,stored:0,enriched:0,skipped:0,bots:0,outerSeen:[],innerSeen:[],finished:false});
function marker(r){return r.last_message_id&&uuid(r.last_message_id)&&r.updatedAt?JSON.stringify([r.last_message_id,String(r.updatedAt).slice(0,80),r.num_messages??r.message_count??null]):null;}
function normalize(r,bot){const id=uuid(r?.id), b=uuid(r?.character_id)||bot;need(id&&b&&(!bot||b===bot),'Invalid conversation or bot identity');return {...r,id,character_id:b};}

const rpThemes=Object.freeze({fantasy:/\b(?:fantasy|magic|wizard|sorcerer|spellcasting)\b/i,dragons:/\bdragons?\b/i,mystery:/\b(?:mystery|detective|investigation|suspect)\b/i,adventure:/\b(?:adventure|quest|expedition)\b/i,scienceFiction:/\b(?:sci[- ]?fi|spaceship|starship|cyberpunk)\b/i,medieval:/\b(?:medieval|kingdom|knight|castle)\b/i,horror:/\b(?:horror|haunted|ghost story)\b/i,supernatural:/\b(?:supernatural|vampires?|werewol(?:f|ves)|ghosts?)\b/i,sliceOfLife:/\b(?:slice of life|coffee shop|roommates?|daily life)\b/i,romance:/\b(?:romance|romantic|love story)\b/i,space:/\b(?:space station|starship|space travel|planetary)\b/i,crimeDrama:/\b(?:mafia|crime syndicate|organized crime|crime family)\b/i,politicalIntrigue:/\b(?:political intrigue|court intrigue|diplomacy|political alliance)\b/i,friendship:/\b(?:friendship|platonic|found family|close friends)\b/i,slowBurn:/\b(?:slow[- ]burn|gradual romance|slow romance|gradual relationship)\b/i});
const rpDirectives=Object.freeze({agency:/\b(?:agency|control my character|speak for me|write for me|my actions|(?:decide|act|react|answer|think|feel|choose) for me|my (?:dialogue|thoughts|decisions)|do not narrate (?:me|my character)|put words in my mouth|(?:wrote|write|described|describe) what i (?:said|did|felt|thought)|(?:make|made) me (?:say|do|feel|think|agree)|(?:leave|let) me (?:choose|decide|respond))\b/i,perspective:/\b(?:first person|third person|point of view|pov)\b/i,length:/\b(?:response length|shorter|longer|paragraphs|concise)\b/i,pacing:/\b(?:pacing|slow down|time skip|rush)\b/i,repetition:/\b(?:repeat|repetition|repeating)\b/i,formatting:/\b(?:formatting|asterisks|quotation marks|dialogue format)\b/i,knowledge:/\b(?:omniscien\w*|mind[- ]reading|character knowledge|cannot know|does not know|could not know|narrator knowledge|not (?:know|aware) of|never (?:told|met|seen)|knowledge (?:separate|boundaries)|how (?:did|could) (?:you|the character) know|only (?:the )?narrator knows|(?:heard|saw) something (?:you|they) (?:could not|couldn't))\b/i,consistency:/\b(?:consisten\w*|contradict\w*|established facts|stay in character|out of character|already established|(?:violates|breaks) continuity|(?:changed|rewrote) (?:the )?(?:established|previous) (?:facts|events|history)|forgot (?:that|what)|remember (?:that|what))\b/i,boundaries:/\b(?:boundar(?:y|ies)|consent|forced outcome|force my character)\b/i,assumptions:/\b(?:assum\w*|invent\w*|unsupported|made up|never (?:said|happened))\b/i});
const rpValidKey=k=>typeof k==='string'&&/^[0-9a-f]{64}$/.test(k);
const rpKeys=k=>({config:'dsqRpConfigV1:'+k,data:'dsqRpEvidenceV1:'+k,stage:'dsqRpStageV1:'+k});
function rpAllowed(c,mode){return c?.version===1&&c.enabled===true&&c.history===true&&(mode!=='idle'||c.idle===true)&&(c.user===true||c.bot===true)&&(c.style===true||c.format===true||c.themes===true||c.ooc===true||c.context===true||c.patterns===true||c.variants===true&&c.bot===true);}
// Finite, local-only observation vocabulary. Never infer preferences from roleplay text.
const rpThemeIds=Object.freeze(Object.keys(rpThemes));
const rpDirectiveIds=Object.freeze(Object.keys(rpDirectives));
// Bounded narrative cues, not inferred preferences, sentiment or consent determinations.
const rpPatterns=Object.freeze({agency:/\b(?:own choice|your choice|my choice|decide for (?:myself|yourself)|free to leave)\b/i,boundaries:/\b(?:boundar(?:y|ies)|respect (?:my|your) (?:space|decision)|asked permission)\b/i,repair:/\b(?:apolog(?:y|ize|ise|ized|ised)|make amends|forgive|work things out)\b/i,conflict:/\b(?:argument|disagree(?:ment)?|confront(?:ation)?|misunderstanding)\b/i,comfort:/\b(?:reassur(?:e|ed|ance)|comfort(?:ed|ing)?|quiet companionship|safe space)\b/i,continuity:/\b(?:as (?:we|you|I) (?:agreed|discussed)|remember(?:ed)? when|earlier that (?:day|night)|last time)\b/i,relationshipDevelopment:/\b(?:getting to know|earned (?:my|your|their) trust|growing closer|opened up|become friends|started dating)\b/i,sceneTransition:/\b(?:the next (?:morning|day|evening)|hours later|after a while|days passed|time skip)\b/i,pacing:/\b(?:take (?:our|your|my) time|in no rush|slow down|rushing things|one step at a time)\b/i,characterConsistency:/\b(?:out of character|would never (?:say|do)|unlike (?:him|her|them)|consistent with|contradicts what)\b/i,agencyAssertion:/\b(?:i (?:refuse|decline|decide|choose|will not|won't)|my decision|not your decision|my choice|i can leave)\b/i,trustDevelopment:/\b(?:trust (?:you|me|each other)|earned (?:my|your) trust|trust takes time|let (?:you|me) in)\b/i,knowledgeBoundary:/\b(?:you (?:could not|couldn't|cannot|can't) know|never told you|how (?:did|would) you know|keep (?:their|my) secrets?)\b/i,unresolvedConflict:/\b(?:still (?:angry|upset|unresolved|arguing)|not (?:resolved|forgiven|over)|refus(?:e|ed) to apologize)\b/i});
const rpPatternIds=Object.freeze(Object.keys(rpPatterns));
const rpStyleNums=['words','paragraphs','sentences','dialogue','actions','firstPerson','thirdPerson','lowercaseStart','questions','exclamations'];
const rpStamp=v=>{if(v===null||v===undefined||v==='')return null;const n=typeof v==='number'?v:Date.parse(v);return Number.isFinite(n)&&n>=946684800000&&n<=Date.now()+86400000?n:null;};
// Conservative clause-level interpretation. Only explicit user instructions enter
// this path. Quoted examples, conditional requests and questions are not preferences.
function rpExplicitText(text){
 const marker=/^\s*(?:[[(]?\s*ooc\s*[:\-]|\/cmd\b|\(\(\s*ooc\b)/i;
 const lines=text.split(/\r?\n/).slice(0,120),out=[];
 for(let i=0;i<lines.length;i++){
  const line=lines[i];if(!marker.test(line))continue;
  const open=/^\s*\(\(\s*ooc\b/i.test(line)?"))":/^\s*\[\s*ooc\s*[:\-]/i.test(line)?"]":/^\s*\(\s*ooc\s*[:\-]/i.test(line)?")":null;
  if(open){
   const block=[line];let j=i;
   while(!block.join("\n").includes(open)&&j+1<lines.length&&block.length<12)block.push(lines[++j]);
   const joined=block.join("\n"),end=joined.indexOf(open);
   if(end>=0){out.push(joined.slice(0,end));i=j;continue;}
  }
  if(!open)out.push(line);
 }
 return out.join("\n");
}
function rpContextClauses(explicit){
 const out=[];
 const positive=/\b(?:i (?:really |usually |generally )?(?:like|love|enjoy|prefer|want)|please (?:keep|continue|use|include)|more of)\b/i;
 const negative=/\b(?:do not|don't|dont|never|stop|avoid|please no|no more|not want|hate|dislike|unwanted|less of)\b/i;
 for(let line of explicit.split(/\r?\n/).slice(0,60)){
  line=line.replace(/^\s*(?:[[(]?\s*ooc\s*[:\-]|\/cmd\b|\(\(\s*ooc\b)\s*/i,'').replace(/[“"][^”"\n]*[”"]/g,' ').replace(/[’‘]/g,"'");
  for(const sentence of line.match(/[^.!?;]+[.!?;]?/g)||[]){
   const correctionQuestion=/^\s*(?:why (?:did|do|are|have) you|how (?:did|could) (?:you|the character))\b/i.test(sentence)&&/\b(?:write|wrote|decid|decide|control|make|made|know|repeat|rush|forget|forgot|assum|invent|ignor|put words)/i.test(sentence);
   if(/\?\s*$/.test(sentence)&&!correctionQuestion||/\b(?:what if|suppose|hypothetically|for example|if (?:i|you|we|the))\b/i.test(sentence))continue;
   const clauses=sentence.replace(/\b(?:instead of|rather than|without)\b/gi,", not ").replace(/\s+(not|no)\s+(?=[\p{L}])/giu, (match,word,offset,source)=>/\b(?:like|love|enjoy|prefer|want)\b/i.test(source.slice(0,offset))&&!/\b(?:do|does|did|is|are|was|were|can|should|must)\s*$/i.test(source.slice(0,offset))?", "+word+" ":match).split(/\b(?:but|however|whereas|although|except(?: that)?)\b|,\s*(?=(?:not|no|avoid|stop|i |please )\b)|\b(?:and|or)\s+(?=(?:i (?:do not|don't|want|prefer|like|hate|dislike|love)|not(?! only\b)|no|avoid|stop|please|hate|dislike|love|prefer|enjoy|want|like)\b)/i);
   for(let text of clauses){
    if(out.length>=60)return out;
    text=text.trim().replace(/\bnot only\b/gi,'').replace(/\balso\b/gi,'');
    if(!text)continue;
    const doubleNegative=/\b(?:don't|do not|never)\s+(?:dislike|hate|avoid|stop)\b|\b(?:don't|do not)\s+(?:want|like|need)\s+no\b|\bnot\s+(?:unwanted|bad)\b/i.test(text);
    const reported=/\b(?:you|the (?:bot|character)|they|he|she|my (?:character|persona)) (?:said|says?|likes?|loves?|wants?|hates?|dislikes?|prefers?|asked|told)\b/i.test(text)||/\b(?:you think|you assume|according to|in the story|as my character)\b/i.test(text);
    const preserve=/\b(?:don't|do not|never)\s+(?:change|remove|forget|stop)\b/i.test(text);
    const comparative=/\b(?:prefer|rather|better|more|less)\b.+\b(?:than|over|compared to)\b/i.test(text);
    const impliedBehavior=/\b(?:you|the (?:bot|character)|your (?:reply|response))\s+(?:ignored|forgot|invented|assumed|forced|wrote|made|controlled|repeated|rushed|skipped|contradicted)\b/i.test(text);
    const neg=negative.test(text)||/^\s*(?:not(?! only\b)|no)\s+/i.test(text);
    const pos=positive.test(text)||/\bi (?:like|love|enjoy|prefer|want|hate|dislike|don't|do not)\b/i.test(sentence)&&/^(?:like|love|enjoy|prefer|want)\b/i.test(text);
    const limited=/\b(?:in this (?:scene|reply|chapter|chat)|for (?:this|now|the moment)|right now|this time|in the next reply)\b/i.test(sentence);
    const explicitThemePreference=/\b(?:i (?:really |generally |usually )?(?:like|love|enjoy|prefer|want|hate|dislike)|i (?:do not|don't|dont) (?:like|want|enjoy)|more of|less of)\b/i.test(sentence);
    const sceneInstruction=/\b(?:make|write|describe|introduce|add|remove|include|change|continue|keep)\b/i.test(text)&&!explicitThemePreference;
    const behaviorComplaint=/\b(?:when|how) (?:you|the (?:bot|character))\b|\b(?:you|the (?:bot|character)) (?:keep|keeps|always|still|just)\b/i.test(text);
    const repair=/\b(?:that (?:fixed|solved|corrected)|you (?:fixed|corrected|resolved)|now (?:you|the (?:bot|character)) (?:respect|follow|remember)|(?:good|great|correct) (?:pacing|formatting|perspective)|thanks for (?:fixing|correcting|respecting))\b/i.test(text);
    const ambiguous=doubleNegative||reported||limited||comparative||/\b(?:maybe|might|not sure|unsure|depends|generally speaking|sometimes|unless|only if|as long as|in character|the story requires)\b/i.test(text);
    const request=!reported&&/\b(?:please|keep|use|make|should|prefer|want|stop|don't|do not|avoid|never)\b/i.test(text);
    const correction=!preserve&&!reported&&/\b(?:stop|again|already told|instead|correct|wrong|not what|you (?:keep|still|just)|i (?:asked|told) you|you (?:ignored|forgot|misunderstood)|that (?:is|was) not what)\b/i.test(text);
    // Strip positive words embedded in an explicit negation, e.g. "I don't
    // want" (not a positive preference), without treating double negation as praise.
    out.push({text,positive:pos&&!neg,negative:neg&&!preserve,ambiguous:ambiguous||preserve,behaviorAmbiguous:doubleNegative||reported||preserve||/\b(?:hypothetically|maybe|might|not sure|unless|only if)\b/i.test(text),themeAmbiguous:sceneInstruction||behaviorComplaint||impliedBehavior||correctionQuestion,request,correction:correction||!reported&&(impliedBehavior||correctionQuestion),repair:repair&&!neg&&!ambiguous});
   }
  }
 }
 return out;
}
function rpMeasure(row,c){
 if(!row||row.is_alternative===true||typeof row.content!=='string'||!['user','bot'].includes(row.role)||!c[row.role])return null;
 if(!c.style&&!c.format&&!c.themes&&!c.patterns&&!((c.ooc||c.context)&&row.role==='user'))return null;
 const text=row.content.slice(0,12000),r={role:row.role};
 if(c.style){
  const words=(text.match(/[\p{L}\p{N}]+/gu)||[]).length,first=text.match(/\p{L}/u)?.[0];
  r.words=words;r.paragraphs=text.trim()?text.trim().split(/\n\s*\n/).length:0;
  r.sentences=text.trim()?Math.max(1,(text.match(/[.!?]+(?=\s|$|["”])/g)||[]).length):0;
  r.dialogue=/["“][^"”\n]+["”]/.test(text)?1:0;r.actions=/\*[^*\n]+\*|_[^_\n]+_/.test(text)?1:0;
  r.firstPerson=/\b(?:I|me|my|mine|myself)\b/i.test(text)?1:0;r.thirdPerson=/\b(?:he|she|they|his|her|their)\b/i.test(text)?1:0;
  r.lowercaseStart=first&&first.toLowerCase()===first&&first.toUpperCase()!==first?1:0;r.questions=(text.match(/\?/g)||[]).length;r.exclamations=(text.match(/!/g)||[]).length;
 }
 if(c.format)r.formatted=/\*[^*\n]+\*|_[^_\n]+_/.test(text)?1:0;
 if(c.themes)r.themes=rpThemeIds.filter(k=>rpThemes[k].test(text));
 if(c.patterns)r.patterns=rpPatternIds.filter(k=>rpPatterns[k].test(text));
 if((c.ooc||c.context)&&row.role==='user'){
  const explicit=rpExplicitText(text);
  if(c.ooc){r.ooc=explicit?1:0;r.directives=explicit?rpDirectiveIds.filter(k=>rpDirectives[k].test(explicit)):[];}
  if(c.context){
   r.context=explicit?1:0;r.contextV3Samples=1;r.contextV4Samples=1;r.behavior=[];r.requests=[];r.corrections=[];r.repairs=[];r.praise=[];r.accept=[];r.reject=[];r.conflict=[];
   // Restrict direction to explicit marked clauses; never interpret fictional
   // dialogue, continuation, deletion or regeneration as satisfaction.
   for(const clause of rpContextClauses(explicit)){
    const {text,positive,negative,ambiguous,behaviorAmbiguous,themeAmbiguous,request,correction,repair}=clause;
    for(const k of rpDirectiveIds)if(rpDirectives[k].test(text)){if(request&&!behaviorAmbiguous)r.requests.push(k);if(correction&&!behaviorAmbiguous){r.corrections.push(k);r.behavior.push(k);}if(repair)r.repairs.push(k);}
    for(const k of rpThemeIds)if(rpThemes[k].test(text)){if(ambiguous||themeAmbiguous||positive&&negative)r.conflict.push(k);else if(negative)r.reject.push(k);else if(positive)r.accept.push(k);}
    if(!negative&&!ambiguous&&/\b(?:great response|good response|love this response|perfect response|well written|good job|that (?:fixed|solved) (?:it|the problem)|that is what i meant)\b/i.test(text))r.praise.push('response');
   }
   for(const k of ['requests','corrections','repairs','praise','accept','reject','conflict','behavior'])r[k]=[...new Set(r[k])];
   for(const k of r.accept.filter(k=>r.reject.includes(k))){r.conflict.push(k);r.accept=r.accept.filter(v=>v!==k);r.reject=r.reject.filter(v=>v!==k);}r.conflict=[...new Set(r.conflict)];
  }
 }
 return r;
}
function rpAdd(stage,r){
 // Only v4 linked traversal is newest-first. Keep finite categories and ordinal
 // distance, never a quote/response or fabricated causal attribution.
 if(stage.analysisVersion===4&&r.role==="user"&&Object.hasOwn(r,"context")){
  const seq=stage.contextSequence||={userOrdinal:0,pending:{},matched:{},recurringAfterRepair:{},recentCorrections:{},pendingRecurrence:{}};
  seq.userOrdinal++;
  for(const k of r.corrections||[]){
   const pending=seq.pending[k];
   if(Number.isSafeInteger(pending)&&seq.userOrdinal-pending<=12){
    seq.matched[k]=(seq.matched[k]||0)+1;if(seq.pendingRecurrence[k])seq.recurringAfterRepair[k]=(seq.recurringAfterRepair[k]||0)+1;delete seq.pending[k];delete seq.pendingRecurrence[k];
   }else if(Number.isSafeInteger(pending)){delete seq.pending[k];delete seq.pendingRecurrence[k];}
   seq.recentCorrections[k]=seq.userOrdinal;
  }
  for(const k of r.repairs||[]){seq.pending[k]=seq.userOrdinal;seq.pendingRecurrence[k]=Number.isSafeInteger(seq.recentCorrections[k])&&seq.userOrdinal-seq.recentCorrections[k]>0&&seq.userOrdinal-seq.recentCorrections[k]<=12;}
 }
 const role=stage.roles[r.role]||{sample:0,words:0,paragraphs:0,formatted:0,ooc:0,themes:{},directives:{}};
 role.sample++;for(const [field,coverage] of [["words","styleSamples"],["sentences","extendedStyleSamples"],["formatted","formatSamples"],["themes","themeSamples"],["ooc","oocSamples"],["context","contextSamples"],["patterns","patternSamples"]])if(Object.hasOwn(r,field))role[coverage]=(role[coverage]||0)+1;
 for(const k of [...rpStyleNums,'formatted','ooc','context','contextV3Samples','contextV4Samples'])if(Object.hasOwn(r,k))role[k]=(role[k]||0)+r[k];
 if(Object.hasOwn(r,'words')){const bins=role.lengthBins||(role.lengthBins=[0,0,0,0,0,0,0]);const bin=[10,25,50,100,250,500].findIndex(v=>r.words<=v);bins[bin<0?6:bin]++;}
 for(const k of ['themes','directives','requests','corrections','repairs','praise','accept','reject','conflict','patterns','behavior'])for(const v of r[k]||[]){const out=role[k]||(role[k]={});out[v]=(out[v]||0)+1;}
 stage.roles[r.role]=role;
}
// Stats are bounded by conversations rather than letting long chats dominate.
function rpSummary(records,{scope='all',days=0,now=Date.now()}={}){
 const totals={user:{},bot:{}},cohorts={recent:{chats:0,themes:{}},previous:{chats:0,themes:{}}},signals={},problems={},patterns={},bots=new Set();let chats=0,unknownDate=0,unknownPersona=0,alternativeRows=0,variantChats=0;
 const number=v=>Number.isSafeInteger(v)&&v>=0?v:0,window=Number(days)>0?Math.min(3650,Number(days))*86400000:0;
 for(const r of Object.values(records||{})){
  if(!r||typeof r!=='object')continue;
  if(scope==='unknown'?!!uuid(r.personaId):scope!=='all'&&scope!==uuid(r.personaId))continue;
  const at=rpStamp(r.activityAt),u=r.roles?.user||{};
  if(at&&at>=now-60*86400000&&number(u.themeSamples)>0){const c=at>=now-30*86400000?cohorts.recent:cohorts.previous;c.chats++;for(const k of rpThemeIds)if(number(u.themes?.[k]))c.themes[k]=(c.themes[k]||0)+1;}
  if(window&&(!at||at<now-window))continue;
  chats++;if(r.variants?.coverage===true){variantChats++;alternativeRows+=number(r.variants.alternativeRows);}if(!at)unknownDate++;if(!uuid(r.personaId))unknownPersona++;if(uuid(r.botId))bots.add(r.botId);
  for(const role of ['user','bot']){
   const x=r.roles?.[role];if(!x)continue;const t=totals[role];
   for(const k of ['sample',...rpStyleNums,'formatted','ooc','context','styleSamples','extendedStyleSamples','formatSamples','themeSamples','oocSamples','contextSamples','contextV3Samples','contextV4Samples','patternSamples'])t[k]=(t[k]||0)+number(x[k]);
   if(Array.isArray(x.lengthBins)&&x.lengthBins.length===7){const bins=t.lengthBins||(t.lengthBins=[0,0,0,0,0,0,0]);for(let i=0;i<7;i++)bins[i]+=number(x.lengthBins[i]);}
   for(const field of ['themes','directives','requests','corrections','repairs','praise','accept','reject','conflict','behavior'])for(const k of (field==='praise'?['response']:['themes','accept','reject','conflict'].includes(field)?rpThemeIds:rpDirectiveIds)){const n=number(x[field]?.[k]);if(n){const out=t[field]||(t[field]={});out[k]=(out[k]||0)+n;}}
  }
  for(const role of ['user','bot'])for(const k of rpPatternIds){const n=number(r.roles?.[role]?.patterns?.[k]);if(n){const v=patterns[k]||(patterns[k]={user:0,bot:0,userMessages:0,botMessages:0});v[role]++;v[role+'Messages']+=n;}}
  for(const k of rpThemeIds){
   const v=signals[k]||(signals[k]={user:0,bot:0,accept:0,reject:0,conflict:0});
   if(number(u.themes?.[k]))v.user++;if(number(r.roles?.bot?.themes?.[k]))v.bot++;
   if(number(u.conflict?.[k])||number(u.accept?.[k])&&number(u.reject?.[k]))v.conflict++;else{if(number(u.accept?.[k]))v.accept++;if(number(u.reject?.[k]))v.reject++;}
  }
  for(const k of rpDirectiveIds)if(number(u.corrections?.[k])){const v=problems[k]||(problems[k]={chats:0,messages:0,repeatedChats:0,repairChats:0});v.chats++;v.messages+=number(u.corrections[k]);if(u.corrections[k]>=2)v.repeatedChats++;if(number(u.repairs?.[k]))v.repairChats++;if(number(r.contextSequence?.matched?.[k])){v.linkedRepairChats=(v.linkedRepairChats||0)+1;v.linkedRepairs=(v.linkedRepairs||0)+number(r.contextSequence.matched[k]);if(number(r.contextSequence.recurringAfterRepair?.[k]))v.recurringAfterRepair=(v.recurringAfterRepair||0)+number(r.contextSequence.recurringAfterRepair[k]);}}

 }
 return {chats,bots:bots.size,unknownDate,unknownPersona,totals,signals,problems,cohorts,patterns,alternativeRows,variantChats};
}
// Revoking individual collection permissions removes derived evidence for those dimensions.
function rpPrune(records,c){
 const out={};
 for(const [id,r] of Object.entries(records||{})){
  if((c.excluded||[]).includes(id)||(c.excluded||[]).includes(r.botId))continue;
  const roles={};
  for(const name of ['user','bot']){
   if(!c[name]||!r.roles?.[name])continue;
   const x={...r.roles[name]};
   for(const [enabled,fields] of [[c.style,[...rpStyleNums,'lengthBins','styleSamples','extendedStyleSamples']],[c.format,['formatted','formatSamples']],[c.themes,['themes','themeSamples']],[c.ooc,['directives','ooc','oocSamples']],[c.patterns,['patterns','patternSamples']],[c.context&&name==='user',['context','contextSamples','contextV3Samples','contextV4Samples','behavior','requests','corrections','repairs','praise','accept','reject','conflict']]])if(!enabled)for(const field of fields)delete x[field];
   if(['styleSamples','formatSamples','themeSamples','oocSamples','contextSamples','patternSamples'].some(k=>x[k]>0))roles[name]=x;
  }
  if(!Object.keys(roles).length&&!(c.variants&&c.bot&&r.variants?.coverage))continue;
  const row={...r,roles,sample:Object.values(roles).reduce((n,x)=>n+(x.sample||0),0)};
  if(!c.variants||!c.bot)delete row.variants;
  if(!c.context||!c.user)delete row.contextSequence;
  if(!c.personas){delete row.personaId;delete row.personaAttribution;}
  out[id]=row;
 }
 return out;
}
function rpRetention(c){
 const count=Number(c?.retainCount),days=Number(c?.retainDays);
 return {count:Number.isSafeInteger(count)&&count>=25&&count<=1000?count:500,days:Number.isSafeInteger(days)&&days>=0&&days<=3650?days:0};
}
function rpRetain(records,c,now=Date.now()){
 const {count,days}=rpRetention(c),cutoff=now-days*86400000;
 return Object.fromEntries(Object.entries(records||{}).filter(([id,r])=>r&&(!days||!rpStamp(r.observedAt)||r.observedAt>=cutoff)).sort((a,b)=>(Number(b[1].observedAt)||0)-(Number(a[1].observedAt)||0)||a[0].localeCompare(b[0])).slice(0,count));
}
async function rpReader(account,mode,cloneIdentities,lane,diagnostic){
 if(!rpValidKey(account)||typeof chrome==='undefined'||!chrome.storage?.local||!globalThis.navigator?.locks?.request)return null;
 const k=rpKeys(account);if(lane==='rp-target')k.stage+=':target';const read=async key=>(await chrome.storage.local.get(key))[key];
 let initial;try{initial=await read(k.config);}catch{return null;}
 if(!rpAllowed(initial,mode))return null;
 const active=async()=>{const c=await read(k.config);return rpAllowed(c,mode)&&c.revision===initial.revision?c:null;};
 let stage=null,analysisMs=0,checkpointMs=0,processedPages=0,reusedPages=0,cancelledPages=0;const emit=meta=>{try{diagnostic(meta);}catch{}};
 const allowed=(c,row)=>!(/\b(?:counter bot|test driver|automated test)\b/i.test(row.botName||""))&&!cloneIdentities.has(row.id)&&!(c.excluded||[]).includes(row.id)&&!(c.excluded||[]).includes(row.character_id);
 return {
  interrupted(error){
   if(!stage&&!processedPages&&!reusedPages&&!cancelledPages)return;
   emit({ok:false,cancelled:/pause|cancel|interrupt|stop/i.test(String(error?.message||'')),processedPages,reusedPages,cancelledPages,checkpointMs,durationMs:analysisMs,analysisMs:Math.max(0,analysisMs-checkpointMs)});
  },
  async page(row,identity,head,ordinal,rows){
   if(stage?.identity===identity&&stage.head===head&&stage.sample>=600&&(!initial.variants||!initial.bot||stage.alternativeIds?.length>=600)){reusedPages++;return;}
   const started=performance.now();
   try{
    const c=await active();if(!c||!allowed(c,row)){stage=null;cancelledPages++;return;}
    if(!stage||stage.identity!==identity||stage.head!==head){
     stage=await read(k.stage);
     if(stage?.schema!==2||stage?.analysisVersion!==4||stage?.identity!==identity||stage.head!==head||stage.revision!==c.revision){stage=ordinal===1?{schema:2,analysisVersion:4,revision:c.revision,identity,head,ordinal:0,ids:[],roles:{},sample:0,chainNext:uuid(row.last_message_id),chainVisited:[],chainTerminal:false}:null;}
    }
    if(!stage||stage.ordinal>=ordinal||stage.ordinal!==ordinal-1){reusedPages++;return;}
    // The first 600 distinct eligible records per verified history are a
    // bounded sample. No text, quotes or model prompts are retained.
    if(stage.sample>=600&&(!c.variants||!c.bot||stage.alternativeIds?.length>=600))return;
    const ids=new Set(stage.ids),alternativeIds=new Set(stage.alternativeIds||[]);
    let observations=rows;
    if(stage.analysisVersion===4){
     if(c.variants&&c.bot)for(const candidate of rows){const id=uuid(candidate.id);if(id&&candidate.is_alternative===true&&candidate.role==='bot'&&alternativeIds.size<600)alternativeIds.add(id);}
     // Native list head + explicit parent edges; never sample disconnected branches.
     const page=new Map(rows.map(m=>[uuid(m.id),m])),visited=new Set(stage.chainVisited||[]);observations=[];
     while(stage.chainNext&&page.has(stage.chainNext)&&visited.size<1200&&stage.sample+observations.length<600){
      const candidate=page.get(stage.chainNext),id=stage.chainNext;
      if(visited.has(id)||!Object.hasOwn(candidate,'prev_id')||candidate.prev_id!==null&&!uuid(candidate.prev_id)){stage.chainNext=null;break;}
      visited.add(id);stage.chainNext=uuid(candidate.prev_id);stage.chainTerminal=candidate.prev_id===null;
      if(candidate.is_alternative!==true&&c[candidate.role]&&typeof candidate.content==='string')observations.push(candidate);
     }
     stage.chainVisited=[...visited];
    }
    for(const row of observations){const id=uuid(row.id);if(!id)continue;
     if(row.is_alternative===true){if(c.variants&&c.bot&&row.role==='bot'&&alternativeIds.size<600)alternativeIds.add(id);continue;}
     if(stage.sample>=600||ids.has(id))continue;const r=rpMeasure(row,c);if(!r)continue;ids.add(id);rpAdd(stage,r);stage.sample++;}
    if(c.variants&&c.bot)stage.alternativeIds=[...alternativeIds];
    stage.ids=[...ids];stage.ordinal=ordinal;
    const checkpointStarted=performance.now();
    await navigator.locks.request('dsq-rp:'+account,async()=>{if(await active())await chrome.storage.local.set({[k.stage]:stage});else{stage=null;cancelledPages++;}});
    checkpointMs+=performance.now()-checkpointStarted;processedPages++;
   }catch{stage=null;}finally{analysisMs+=performance.now()-started;}
  },
  async complete(row,identity,snapshot,pages){
   try{
    const c=await active();if(!c||!allowed(c,row)||!snapshot.complete||snapshot.attribution!=='verified-native'){emit({ok:false,cancelled:true,processedPages,reusedPages,cancelledPages,checkpointMs,durationMs:analysisMs});return;}
    await navigator.locks.request('dsq-rp:'+account,async()=>{
     if(!await active())return;
     const s=stage?.identity===identity?stage:await read(k.stage);
     if(!s||s.schema!==2||s.analysisVersion!==4||s.identity!==identity||s.revision!==c.revision||s.ordinal!==pages&&(s.sample<600||c.variants&&c.bot&&(s.alternativeIds?.length||0)<600)){emit({ok:false,processed:0,durationMs:analysisMs,analysisMs:Math.max(0,analysisMs-checkpointMs),checkpointMs,processedPages,reusedPages,cancelledPages});return;}
     const old=await read(k.data),records=old?.version===1&&old.records&&typeof old.records==='object'?old.records:{};
     if(s.analysisVersion===4&&!s.chainTerminal&&s.sample<600&&records[row.id]){
      // Missing chain evidence must not erase a previously verified sample.
      await chrome.storage.local.remove(k.stage);stage=null;emit({ok:false,processed:0,processedPages,reusedPages,cancelledPages,checkpointMs,durationMs:analysisMs});return;
     }
     if(s.sample||c.variants&&c.bot)records[row.id]={schema:2,analysisVersion:s.analysisVersion,...(s.analysisVersion===4?{chainCoverage:s.chainTerminal?"terminal-linked":s.sample?"linked-prefix":"unavailable"}:{}),...(c.variants&&c.bot?{variants:{coverage:true,alternativeRows:s.alternativeIds?.length||0}}:{}),botId:row.character_id,observedAt:Date.now(),activityAt:rpStamp(snapshot.newest),...(c.personas===true&&uuid(snapshot.personaId)?{personaId:uuid(snapshot.personaId),personaAttribution:"conversation-association"}:{}),sample:s.sample,roles:s.roles,...(c.context&&c.user&&s.contextSequence?{contextSequence:{matched:s.contextSequence.matched,recurringAfterRepair:s.contextSequence.recurringAfterRepair}}:{}),revision:c.revision};else delete records[row.id];
     // Retain bounded, newest completed observations only; no additional reads.
     const bounded=rpRetain(records,c);
     await chrome.storage.local.set({[k.data]:{version:1,records:bounded}});await chrome.storage.local.remove(k.stage);stage=null;emit({ok:true,processed:s.sample,stored:Object.keys(bounded).length,durationMs:analysisMs,analysisMs:Math.max(0,analysisMs-checkpointMs),checkpointMs,processedPages,reusedPages,cancelledPages});
    });
   }catch{emit({ok:false,processed:0,durationMs:analysisMs,analysisMs:Math.max(0,analysisMs-checkpointMs),checkpointMs,processedPages,reusedPages,cancelledPages});}finally{analysisMs=checkpointMs=processedPages=reusedPages=cancelledPages=0;} // Optional learning never prevents native scan completion.
  }
 };
}

async function scan({state=initial(),read,store,storage,checkpoint,check=()=>{},progress=()=>{},maxBots=Infinity,force=false,resume=null,checkpointLane=null,pageProgress=()=>{},invalidations={},inventoryRows=null,completeProgress=()=>{},inventoryProgress=()=>{},cloneIdentities=new Set(),rpAccount=null,rpMode="manual",rpDiagnostic=()=>{},deferBrokenHistory=false,historyFailure=()=>{}}){
need(state.version===1,'Invalid scan checkpoint');
const rp=await rpReader(rpAccount,rpMode,cloneIdentities,checkpointLane,rpDiagnostic);
const durable=checkpointLane!==null;if(durable){need(!!store.checkpointAppend&&!!store.checkpointLoad&&!!store.checkpointClear&&!!globalThis.crypto?.subtle,'Durable history checkpoint unavailable');resume||={};}
const resetResume=()=>{if(resume)for(const key of Object.keys(resume))delete resume[key];};
async function headKey(r){
 const items=r.rows.map(x=>[x.id,x.prev_id??null,x.createdAt??null,x.role??null,x.is_alternative??null,x.content??null,x.image_url??null,x.audio_url??null,x.greeting_audio_url??null]);
 if(!durable)return JSON.stringify(items.map(x=>x.slice(0,3)));
 const data=JSON.stringify([items,r.expected??null,r.personaId??null,r.personaName??null]);
 const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(data));return Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('');
}
 const startBots=state.bots;let cache={};try{if(typeof chrome!=='undefined'){const data=await chrome.storage.local.get('messageGenerationMetadata');cache=data?.messageGenerationMetadata||{};}}catch{}
 const byConversation=new Map();for(const row of Object.values(cache)){const id=uuid(row?.conversationId);if(!id||row.role!=='bot'||!uuid(row.id))continue;const list=byConversation.get(id)||Object.create(null);list[row.id]=row;byConversation.set(id,list);}
 const candidatesFor=id=>storage.messageEvidenceCandidates?.(byConversation.get(id),id)||[];
 async function evidenceMarker(rows){if(!rows.length||!globalThis.crypto?.subtle)return null;const sorted=rows.slice().sort((a,b)=>a.record.id.localeCompare(b.record.id));const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(sorted)));return Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('');}

async function save(){await checkpoint(state);progress(state);}
async function call(action,extra={}){check();const r=await read(action,extra);check();need(r?.ok,r?.error||'Native read failed');need(Array.isArray(r.rows)&&r.rows.length<=(action==='history'?10000:100),'Invalid native page');return r;}
function nextCursor(rows,field,old,seen){const next=uuid(rows.at(-1)?.[field]);need(next&&next!==old&&!seen.includes(next),'Native pagination repeated or has no cursor');seen.push(next);need(seen.length<=10000,'Pagination limit reached');return next;}
try{while(!state.finished&&state.bots-startBots<maxBots){
 check();
 if(!state.seeds){const r=await call('list',{cursor:state.outer});state.seeds=r.rows.map(x=>normalize(x));state.seedIndex=0;if(!state.seeds.length){state.finished=true;await save();break;}await save();}
 if(state.seedIndex>=state.seeds.length){if(state.targeted||state.inventoryPlan||state.seeds.length<100){state.finished=true;await save();break;}state.outer=nextCursor(state.seeds,'character_id',state.outer,state.outerSeen);state.seeds=null;await save();continue;}
 const seed=state.seeds[state.seedIndex],bot=seed.character_id;
 if(!state.rows){const cached=inventoryRows?.get(bot);state.rowsFromInventory=!!cached&&!state.inner&&!state.targeted;const r=state.targeted?{rows:[seed]}:state.rowsFromInventory?{rows:cached}:await call('list',{botId:bot,cursor:state.inner});state.rows=r.rows.map(x=>normalize(x,bot));if(state.rowsFromInventory)inventoryProgress(state.rows.length);state.rowIndex=0;state.seedFound ||= state.rows.some(x=>x.id===seed.id);await save();}
 if(state.rowIndex>=state.rows.length){if(state.rowsFromInventory||state.rows.length<100){need(state.seedFound,'Per-bot list did not contain its known conversation; restart the scan to reconcile changes');state.seedIndex++;state.bots++;state.inner='';state.innerSeen=[];state.seedFound=false;state.rows=null;state.rowsFromInventory=false;await save();continue;}state.inner=nextCursor(state.rows,'id',state.inner,state.innerSeen);state.rows=null;await save();continue;}
 const row=state.rows[state.rowIndex],old=await store.get(row.id),nativeMarker=marker(row),dirty=invalidations[row.id]?.bot===bot?invalidations[row.id].at:0,m=dirty?(nativeMarker||'')+'|mutation:'+dirty:nativeMarker,candidates=candidatesFor(row.id),metadataMarker=await evidenceMarker(candidates),identity=JSON.stringify([bot,row.id,m,metadataMarker]);check();let completedJournal=false;
 try{
 // A clone receipt can arrive after a complete snapshot was cached. Recover
 // native identities only for bounded histories; large histories retain lower
 // bounds instead of repeatedly fetching records that cannot be retained.
 const cloneCoverageMissing=cloneIdentities.has(row.id)&&old?.complete?.totals?.records<=5000&&!Array.isArray(old.complete.nativeIdentityRows);
 if(!force&&!cloneCoverageMissing&&m&&old?.complete?.details?.version>=(storage.historyDetailsVersion||2)&&(!metadataMarker||old.complete.metadataMarker===metadataMarker)&&old.complete.scanMarker===m&&Date.now()-old.complete.capturedAt<7*86400000){const additions={};for(const field of ['botName','botTitle','botAvatar'])if(!old.complete[field]&&row[field])additions[field]=row[field];if(Object.keys(additions).length){const result=await store.putBatch([{...old.complete,...additions}]);need(result[0].status!=='conflict','History identity or capture conflict');if(result[0].status==='enriched')state.enriched=(state.enriched||0)+1;else state.skipped++;}else state.skipped++;}
 else{
  if(resume&&resume.identity!==identity)resetResume();
  let header=durable?await store.checkpointHeader(checkpointLane):null;
  if(header?.identity!==identity)header=null;
  if(header&&(!resume?.acc||resume.header?.pages!==header.pages)){
    resetResume();
    const saved=await store.checkpointLoad(checkpointLane);
    need(saved?.header?.identity===identity&&saved.header.pages===header.pages,'History checkpoint changed during restore');
    header=saved.header;
    const acc=storage.createHistoryAccumulator({conversation:{conversationId:row.id,botId:bot,row},history:{expected:header.expected,complete:false,apiMetadata:{userPersona:{id:header.personaId,name:header.personaName},nativeHeaderFeatures:header.nativeHeaderFeatures},sync:{checkedAt:header.capturedAt}}},{attribution:'verified-native',messageEvidence:candidates,collectIdentities:cloneIdentities.has(row.id)});
    const seen=new Set();let n=0;
    for(let i=0;i<saved.pages.length;i++){const page=saved.pages[i];need(!page.terminal||i===saved.pages.length-1,'Unexpected terminal checkpoint page');acc.addCompact(page.rows);n+=page.rows.length;if(!page.terminal){need(uuid(page.cursor)===page.cursor&&!seen.has(page.cursor),'Invalid checkpoint continuation');seen.add(page.cursor);}}
    need(n===header.records&&saved.pages.at(-1).cursor===header.cursor&&saved.pages.at(-1).terminal===header.terminal,'Checkpoint cursor/count mismatch');
    Object.assign(resume,{identity,header,head:header.head,cursor:header.cursor,seen,n,acc});pageProgress({pages:header.pages,records:n,restored:true});
  }
  // A durable header is authoritative, not an uncommitted in-memory page.
  if(durable&&!header)resetResume();
  let firstPage=null;
  if(resume?.cursor||header?.terminal||resume?.terminal){
    firstPage=await call('history',{botId:bot,conversationId:row.id,cursor:''});
    if(await headKey(firstPage)!==resume.head){if(durable)await store.checkpointClear(checkpointLane,identity);resetResume();header=null;}
    else firstPage=null;
  }
  let cursor=resume?.cursor||'',seen=resume?.seen||new Set(),n=resume?.n||0,acc=resume?.acc||null,complete=header?.terminal===true||resume?.terminal===true;
  if(resume){resume.identity=identity;resume.seen=seen;}
  for(let page=seen.size;!complete&&page<2000;page++){
   const r=firstPage||await call('history',{botId:bot,conversationId:row.id,cursor});firstPage=null;
   const head=cursor?(header?.head||resume?.head):await headKey(r);
   if(resume&&!cursor)resume.head=head;
   if(!acc){
     need(r.rows.length||!old?.complete?.totals.records||invalidations[row.id]?.bot===bot&&invalidations[row.id]?.kind==='clear'&&r.expected===0,'Empty response for previously recovered chat');
     const expected=Number.isSafeInteger(r.expected)?r.expected:row.num_messages??row.message_count,capturedAt=Date.now(),personaId=uuid(r.personaId),personaName=typeof r.personaName==='string'?r.personaName.slice(0,200):'';
     acc=storage.createHistoryAccumulator({conversation:{conversationId:row.id,botId:bot,row},history:{expected,complete:false,apiMetadata:{userPersona:{id:r.personaId,name:r.personaName},nativeHeaderFeatures:r.nativeHeaderFeatures},sync:{checkedAt:capturedAt}}},{attribution:'verified-native',messageEvidence:candidates,collectIdentities:cloneIdentities.has(row.id)});
     if(durable)header={version:1,identity,head,expected:expected??null,personaId,personaName,nativeHeaderFeatures:r.nativeHeaderFeatures,capturedAt,pages:0,records:0};
   }
   const tail=r.rows.at(-1),terminal=!r.rows.length||r.rows.length<100||(Object.hasOwn(tail,'prev_id')&&tail.prev_id===null);
   const next=terminal?cursor:uuid(tail.id);
   if(!terminal)need(next&&next!==cursor&&!seen.has(next)&&seen.size<1999,'History pagination repeated or page limit reached; previous snapshot retained');
   // Do not advance either cursor until the page and manifest are committed together.
   try{
     const compact=acc.add({conversationId:row.id,messages:r.rows});
     const newCount=n+r.rows.length;
     if(rp)await rp.page(row,identity,head,durable?header.pages+1:seen.size+1,r.rows);
     if(durable){const updated={...header,head,cursor:next,pages:header.pages+1,records:newCount,terminal};const at=Date.now();await store.checkpointAppend(checkpointLane,updated,compact);header=updated;pageProgress({pages:header.pages,records:newCount,checkpointMs:Date.now()-at});}
     n=newCount;if(!terminal)seen.add(next);cursor=next;complete=terminal;
     if(resume)Object.assign(resume,{identity,header,head,cursor,n,acc,seen,terminal});
   }catch(e){resetResume();throw e;}
   check();
  }
  need(complete,'History page limit reached; previous snapshot retained');check();
  // finish() consumes the accumulator. Keep the terminal journal until the
  // statistics transaction AND outer conversation cursor have both committed.
  resetResume();
  const snapshot=acc.finish({reportedRetrieved:n,sourceComplete:true});snapshot.scanMarker=m;if(metadataMarker)snapshot.metadataMarker=metadataMarker;
  const result=await store.putBatch([snapshot]);need(result[0].status!=='conflict','History identity or capture conflict');if(state.historyFailures)delete state.historyFailures[row.id];completedJournal=durable;completeProgress(snapshot);if(rp)await rp.complete(row,identity,snapshot,durable?header.pages:seen.size+1);if(!snapshot.complete)state.partial=(state.partial||0)+1;if(result[0].status==='stored')state.stored++;else if(result[0].status==='enriched')state.enriched=(state.enriched||0)+1;
 }
 }catch(error){
  const message=String(error?.message||'');
  const reason=/^History (?:pagination repeated or page limit reached|page limit reached); previous snapshot retained$/.test(message)?'pagination':/^HTTP (?:404|410)(?:\b|$)/i.test(message)?'unavailable':null;
  if(!deferBrokenHistory||!durable||!reason||error.scanPause)throw error;
  check();
  // Keep the existing complete snapshot, and retry once on the next slice.
  // Never classify storage, auth, cancellation, rate limits or transport errors as broken history.
  const failures=state.historyFailures||(state.historyFailures={});
  if(!Object.hasOwn(failures,row.id)&&Object.keys(failures).length>=512)throw error;
  const prior=failures[row.id],attempts=prior?.identity===identity?Math.min(2,prior.attempts+1):1;
  failures[row.id]={identity,reason,attempts,at:Date.now()};
  if(attempts<2){await save();throw Object.assign(Error('Conversation history could not be verified; retry scheduled.'),{scanPause:true,code:'history-retry'});}
  resetResume();state.partial=(state.partial||0)+1;state.deferredHistory=(state.deferredHistory||0)+1;
  historyFailure({reason,attempts});completedJournal=true;
 }
 if(!state.historyFailures?.[row.id]||!completedJournal||state.historyFailures[row.id].attempts<2)delete (state.historyFailures||{})[row.id];
 state.rowIndex++;state.visited++;await save();if(completedJournal)await store.checkpointClear(checkpointLane,identity);
}
if(durable&&state.finished)await store.checkpointClear(checkpointLane);
return state;
}catch(error){rp?.interrupted(error);throw error;}
}
const api={initial,scan,marker,rpMeasure,rpAdd,rpAllowed,rpSummary,rpPrune,rpRetention,rpRetain,rpThemeIds,rpDirectiveIds,rpPatternIds};if(typeof module==='object'&&module.exports)module.exports=api;else globalThis.DSQYourStatsScan=Object.freeze(api);
})();
