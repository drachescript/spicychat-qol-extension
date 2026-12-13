/* Your Stats, local history foundation v1. No automatic initialization, listeners,
 * network requests, account detection or synchronization. Call from a trusted
 * extension context only, after verifying the native account and consent. */
(() => {
  'use strict';
  const DB='dsq-your-stats-v1', VERSION=2, STORE='conversations';
  const MAX_MESSAGES=500000, MAX_BATCH=64, MAX_DAYS=20000;
  const uuid=v=>typeof v==='string'&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(v)?v.toLowerCase():null;
  const count=v=>Number.isSafeInteger(v)&&v>=0?v:null;
  const stamp=v=>{
    const n=typeof v==='number'?v:typeof v==='string'&&/^\d{13}$/.test(v)?Number(v):typeof v==='string'&&/^\d{4}-\d\d-\d\dT/.test(v)?Date.parse(v):NaN;
    return Number.isSafeInteger(n)&&n>=946684800000&&n<=8640000000000000?n:null;
  };
  const requireValue=(condition,reason)=>{if(!condition)throw Error(reason);};
  const min=(a,b)=>a===null?b:b===null?a:Math.min(a,b);
  const max=(a,b)=>a===null?b:b===null?a:Math.max(a,b);
  const day=t=>new Date(t).toISOString().slice(0,10);
  // Unicode words are an estimate, not a tokenizer or language-specific word count.
  function words(s){let n=0;for(const _ of s.matchAll(/[\p{L}\p{N}]+(?:['’][\p{L}\p{N}]+)*/gu))n++;return n;}
  const name=v=>typeof v==='string'?v.trim().slice(0,200):'';
  const avatar=v=>{try{const u=new URL(v);return u.protocol==='https:'&&['cdn.nd-api.com','cms.cdn.nd-api.com'].includes(u.hostname)?u.href.slice(0,1000):'';}catch{return '';}};
  const fields=['records','user','ai','other','alternatives','explicitNonAlternatives','unknownAlternative','userWords','aiWords','imageReferences','audioReferences','missingText','missingTimestamp'];
  function empty(){return Object.fromEntries(fields.map(k=>[k,0]));}
  const evidenceNumbers=['elapsedMs','estimatedTokens','promptTokens','contextLimit'];
  const evidenceModels=['requestedModel','actualModel','responseEngine','serverModel'];
  const evidenceSettings=['maxTokens','temperature','topP','topK','repetitionPenalty','presencePenalty','frequencyPenalty'];
  const evidenceModel=v=>typeof v==='string'&&/^[a-z0-9][a-z0-9 ._:/+()\-]{0,159}$/i.test(v)?v:null;
  const modelFieldsPresent=v=>!!(v?.requestedModel||v?.actualModel||v?.responseEngine||v?.serverModel||v?.toolkitModel||v?.conflictingModel);
  function toolkitLabel(v){if(typeof v!=='string')return null;const parts=v.split(/\s*→\s*/);return parts.length<=2&&parts.every(x=>evidenceModel(x)&&!/^unknown(?: model)?$|^n\/a$|^null$|^undefined$/i.test(x))?parts.join(' → '):null;}
  // Toolkit exports a character -> conversation bucket -> message UUID tree.
  // Its leaves have no verified generation timestamp. Never upgrade these to
  // native model/engine evidence, or use position-based legacy keys.
  function toolkitCandidates(payload){
    let raw=payload?.messageGenerationStats??payload?.stats;if(typeof raw==='string')raw=JSON.parse(raw);
    requireValue(raw&&typeof raw==='object'&&!Array.isArray(raw),'Toolkit export has no messageGenerationStats / stats object');
    const byBot=new Map();let matchedCandidates=0,skipped=0,visited=0;
    for(const [bot,buckets] of Object.entries(raw)){if(!uuid(bot)||!buckets||typeof buckets!=='object'||Array.isArray(buckets)){skipped++;continue;}
      const byId=new Map();for(const [bucket,leaves] of Object.entries(buckets)){if((bucket!=='_default'&&!uuid(bucket))||!leaves||typeof leaves!=='object'||Array.isArray(leaves)){skipped++;continue;}
        for(const [id,leaf] of Object.entries(leaves)){requireValue(++visited<=500000,'Toolkit record limit exceeded');const label=toolkitLabel(leaf?.model);if(!uuid(id)||!label||(leaf.role!=null&&leaf.role!=='bot')){skipped++;continue;}
          const key=uuid(id),old=byId.get(key);if(old){if(old.toolkitModel!==label)old.conflictingModel=true;const scope=bucket==='_default'?null:uuid(bucket);if(old.bucket&&scope&&old.bucket!==scope)old.ambiguous=true;else if(scope)old.bucket=scope;continue;}
          byId.set(key,{toolkitModel:label,bucket:bucket==='_default'?null:uuid(bucket)});matchedCandidates++;
        }
      }byBot.set(uuid(bot),byId);
    }return {byBot,matchedCandidates,skipped};
  }
  const evidenceOrigins=new Set(['local-native','toolkit-hint','retained-legacy','imported-portable','imported-legacy','imported-research']);
  const settingsSources=new Set(['native-request','native-response','retained-legacy','unknown']);
  const modelHash=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
  function cleanEvidenceObservation(raw){
    if(!raw||typeof raw!=='object'||Array.isArray(raw))return null;
    const out={origin:evidenceOrigins.has(raw.origin)?raw.origin:'retained-legacy'};
    if(evidenceOrigins.has(raw.sourceOrigin))out.sourceOrigin=raw.sourceOrigin;
    for(const k of evidenceModels){const m=evidenceModel(raw[k]);if(m)out[k]=m;}
    const hint=toolkitLabel(raw.toolkitModel);if(hint)out.toolkitModel=hint;
    if(raw.modelResponseObserved===true)out.modelResponseObserved=true;
    if(raw.conflictingModel===true)out.conflictingModel=true;
    const settings={};for(const k of evidenceSettings)if(typeof raw.settings?.[k]==='number'&&Number.isFinite(raw.settings[k])&&Math.abs(raw.settings[k])<=1000000)settings[k]=raw.settings[k];
    if(Object.keys(settings).length){out.settings=settings;out.settingsProvenance=settingsSources.has(raw.settingsProvenance)?raw.settingsProvenance:'unknown';}
    return modelFieldsPresent(out)||out.settings||out.modelResponseObserved?out:null;
  }
  function mergeEvidenceObservations(...groups){
    const map=new Map();for(const group of groups){if(!Array.isArray(group))continue;requireValue(group.length<=64,'Too many model evidence observations; existing evidence retained');for(const row of group){const v=cleanEvidenceObservation(row);if(v)map.set(JSON.stringify(v),v);}}
    requireValue(map.size<=64,'Too many distinct model evidence observations; existing evidence retained');return [...map.values()];
  }
  function addObservationDetails(out,observations,sourceScopes){
    if(observations.length){out.observations=observations;out.evidenceOrigins=[...new Set(observations.map(v=>v.origin))].sort();
      for(const field of [...evidenceModels,'toolkitModel']){const variants=new Set([out[field],...observations.map(v=>v[field])].filter(Boolean));if(variants.size>1)out.conflictingModel=true;}
      const provenance=[...new Set(observations.map(v=>v.settingsProvenance).filter(Boolean))];if(provenance.length===1)out.settingsProvenance=provenance[0];else if(provenance.length>1)out.settingsProvenance='mixed';
    }
    const scopes=[...new Set((sourceScopes||[]).filter(modelHash))].sort();requireValue(scopes.length<=256,'Too many source scopes; existing evidence retained');if(scopes.length)out.evidenceSourceScopes=scopes;
    return out;
  }
  function cleanMessageEvidence(v,conversationId){
    if(!v||!uuid(conversationId)||!uuid(v.id)||uuid(v.conversationId)!==conversationId||!stamp(v.createdAt))return null;
    const out={id:uuid(v.id),conversationId,createdAt:stamp(v.createdAt),modelResponseObserved:v.modelResponseObserved===true};
    for(const k of evidenceModels){const m=evidenceModel(v[k]);if(m)out[k]=m;}const hint=toolkitLabel(v.toolkitModel);if(hint)out.toolkitModel=hint;const prev=uuid(v.previousId);if(prev)out.previousId=prev;
    for(const k of evidenceNumbers)if(typeof v[k]==='number'&&Number.isFinite(v[k])&&v[k]>0&&v[k]<=100000000)out[k]=v[k];
    const settings={};for(const k of evidenceSettings)if(typeof v.settings?.[k]==='number'&&Number.isFinite(v.settings[k])&&Math.abs(v.settings[k])<=1000000)settings[k]=v.settings[k];if(Object.keys(settings).length)out.settings=settings;
    if(v.conflictingModel===true)out.conflictingModel=true;
    if(modelFieldsPresent(out)||out.settings||out.modelResponseObserved||Array.isArray(v.observations)){
      const observations=Array.isArray(v.observations)&&v.observations.length?mergeEvidenceObservations(v.observations):mergeEvidenceObservations([{...out,origin:v.evidenceOrigin,settingsProvenance:v.settingsProvenance}]);
      addObservationDetails(out,observations,Array.isArray(v.evidenceSourceScopes)?v.evidenceSourceScopes:[]);
    }
    if(v.observationCoverageIncomplete===true)out.observationCoverageIncomplete=true;
    return out.modelResponseObserved||modelFieldsPresent(out)||evidenceNumbers.some(k=>out[k])||out.settings?out:null;
  }
  function importResearchModelEvidence(raw,conversationId){
    const v=cleanMessageEvidence(raw,conversationId);if(!v)return null;
    const observations=mergeEvidenceObservations((v.observations||[]).map(o=>({...o,origin:'imported-research',sourceOrigin:o.sourceOrigin||o.origin})));
    // Retain the original response-observed evidence as history, not a new
    // native event. All imported observations receive an explicit origin.
    addObservationDetails(v,observations,v.evidenceSourceScopes||[]);return v;
  }
  const evidenceKey=v=>v.id+':'+v.createdAt;
  function mergeMessageEvidence(prior,incoming,conversationId){
    const map=new Map();for(const raw of [...(Array.isArray(prior)?prior:[]),...(Array.isArray(incoming)?incoming:[])]){
      const v=cleanMessageEvidence(raw,conversationId);if(!v)continue;const k=evidenceKey(v),old=map.get(k);
      if(!old){map.set(k,v);continue;}
      const out={...old};for(const field of [...evidenceModels,"toolkitModel",...evidenceNumbers]){if(out[field]===undefined&&v[field]!==undefined)out[field]=v[field];else if((evidenceModels.includes(field)||field==="toolkitModel")&&v[field]!==undefined&&out[field]!==v[field])out.conflictingModel=true;}
      if(!out.previousId&&v.previousId)out.previousId=v.previousId;else if(out.previousId&&v.previousId&&out.previousId!==v.previousId)out.conflictingModel=true;out.modelResponseObserved ||= v.modelResponseObserved;if(v.conflictingModel)out.conflictingModel=true;
      if(v.settings)out.settings={...v.settings,...(old.settings||{})};
      if(v.observationCoverageIncomplete===true)out.observationCoverageIncomplete=true;
      addObservationDetails(out,mergeEvidenceObservations(old.observations,v.observations),[...(old.evidenceSourceScopes||[]),...(v.evidenceSourceScopes||[])]);map.set(k,out);
    }
    requireValue(map.size<=20000,'Matched message metadata limit exceeded; existing evidence retained');
    return [...map.values()].sort((a,b)=>a.createdAt-b.createdAt||a.id.localeCompare(b.id));
  }
  function messageEvidenceCandidates(cache,conversationId){
    if(!cache||typeof cache!=='object'||Array.isArray(cache))return [];
    return Object.values(cache).filter(v=>v?.role==='bot'&&uuid(v.conversationId)===conversationId).map(v=>({record:cleanMessageEvidence(v,conversationId),previousId:uuid(v.previousId)})).filter(v=>v.record);
  }
  function modelAttribution(v){
    const attribution={requestedModel:evidenceModel(v?.requestedModel),responseEngine:evidenceModel(v?.responseEngine),actualModel:evidenceModel(v?.actualModel),serverModel:evidenceModel(v?.serverModel),toolkitModel:toolkitLabel(v?.toolkitModel)};
    const type=v?.conflictingModel?'conflicting':attribution.actualModel?'actual':attribution.requestedModel?'requested':attribution.responseEngine?'engine':attribution.serverModel?'server-hint':attribution.toolkitModel?'toolkit-hint':'unknown';
    const names={requestedModel:'Requested',responseEngine:'Engine',actualModel:'Actual',serverModel:'Server hint',toolkitModel:'Toolkit hint'};
    const model=type==='conflicting'?'Conflicting model evidence':Object.entries(attribution).filter(([,v])=>v).map(([k,v])=>names[k]+': '+v).join(' | ')||'Unknown model';
    return {type,model,attribution,key:JSON.stringify([type,...Object.values(attribution)])};
  }
  function summarizeMessageEvidence(rows){
    const groups=new Map();let total=0,actual=0,requested=0,engine=0,server=0,toolkit=0,unknown=0,conflicting=0,withSettings=0,withPrompt=0,withContext=0,withTiming=0;const fieldCoverage={requestedModel:0,responseEngine:0,actualModel:0,serverModel:0,toolkitModel:0};
    for(const v of rows){total++;if(v.settings)withSettings++;if(v.promptTokens)withPrompt++;if(v.contextLimit)withContext++;if(v.elapsedMs)withTiming++;
      const {type,model,attribution,key}=modelAttribution(v);if(type!=='conflicting')for(const k of Object.keys(fieldCoverage))if(attribution[k])fieldCoverage[k]++;if(type==='actual')actual++;else if(type==='requested')requested++;else if(type==='engine')engine++;else if(type==='server-hint')server++;else if(type==='toolkit-hint')toolkit++;else if(type==='conflicting')conflicting++;else unknown++;
      const g=groups.get(key)||{type,model,attribution,records:0,elapsedMs:0,elapsedSamples:0,estimatedTokens:0,estimatedSamples:0,promptTokens:0,promptSamples:0};g.records++;if(v.elapsedMs){g.elapsedMs+=v.elapsedMs;g.elapsedSamples++;}if(v.estimatedTokens){g.estimatedTokens+=v.estimatedTokens;g.estimatedSamples++;}if(v.promptTokens){g.promptTokens+=v.promptTokens;g.promptSamples++;}groups.set(key,g);
    }
    return {total,actual,requested,engine,server,toolkit,unknown,conflicting,fieldCoverage,withSettings,withPrompt,withContext,withTiming,models:[...groups.values()].sort((a,b)=>b.records-a.records||a.model.localeCompare(b.model))};
  }
  function createHistoryAccumulator(meta,{archiveAt,attribution,messageEvidence=[],toolkitEvidence=null}={}){
    requireValue(attribution==='explicit-import'||attribution==='verified-native','Account attribution required');
    const c=meta?.conversation,h=meta?.history,r=c?.row;
    const id=uuid(c?.conversationId),bot=uuid(c?.botId);
    requireValue(id&&bot&&h&&r&&uuid(r.id)===id&&uuid(r.character_id)===bot,'Invalid conversation identity');
    const capturedAt=stamp(h.sync?.checkedAt)||stamp(archiveAt);
    requireValue(capturedAt,'Missing capture timestamp');
    const expected=count(h.expected),reported=count(h.retrieved);
    const candidates=new Map(),matched=[];for(const item of messageEvidence){const v=cleanMessageEvidence(item.record||item,id);if(v){const k=evidenceKey(v),list=candidates.get(k)||[];list.push({record:v,previousId:item.previousId||null});candidates.set(k,list);}}

    const totals=empty(),daily=new Map(),seen=new Set();const detail=(globalThis.DSQStatsDetails||(typeof require==='function'?require('./your-stats-details.js'):null))?.accumulator();let oldest=null,newest=null,finished=false,chunkCount=0,duplicates=0;
    function add(chunk){
      requireValue(!finished&&uuid(chunk?.conversationId)===id&&Array.isArray(chunk.messages),'Invalid history chunk');
      requireValue(chunk.messages.length<=MAX_MESSAGES&&seen.size+chunk.messages.length<=MAX_MESSAGES,'Conversation limit exceeded');
      chunkCount++;
      for(const m of chunk.messages){
        const mid=uuid(m?.id);requireValue(mid&&uuid(m?.conversation_id)===id,'Invalid message identity');
        if(seen.has(mid)){duplicates++;continue;}seen.add(mid);
        const t=stamp(m.createdAt),role=m.role==='user'?'user':m.role==='bot'?'ai':'other';
        if(role==='ai'&&t!==null){for(const candidate of candidates.get(mid+':'+t)||[]){if(!candidate.previousId||candidate.previousId===uuid(m.prev_id))matched.push(candidate.record);}const hint=toolkitEvidence?.get(mid);if(hint&&!hint.ambiguous&&(!hint.bucket||hint.bucket===id))matched.push({id:mid,conversationId:id,createdAt:t,toolkitModel:hint.toolkitModel,conflictingModel:hint.conflictingModel===true,evidenceOrigin:'toolkit-hint'});}

        const row=empty();row.records=1;row[role]=1;
        if(role==='ai')row[m.is_alternative===true?'alternatives':m.is_alternative===false?'explicitNonAlternatives':'unknownAlternative']=1;
        if(typeof m.content==='string'){if(role==='user'||role==='ai')row[role+'Words']=words(m.content);}else row.missingText=1;
        detail?.add(role,m.content,row[role+'Words']||0,t,m.is_alternative,mid,uuid(m.prev_id));
        if(typeof m.image_url==='string'&&m.image_url)row.imageReferences=1;
        if((typeof m.audio_url==='string'&&m.audio_url)||(typeof m.greeting_audio_url==='string'&&m.greeting_audio_url))row.audioReferences=1;
        if(t===null)row.missingTimestamp=1;
        else {oldest=min(oldest,t);newest=max(newest,t);const key=day(t);if(!daily.has(key)){requireValue(daily.size<MAX_DAYS,'Activity date limit exceeded');daily.set(key,empty());}const d=daily.get(key);for(const k of fields)d[k]+=row[k];}
        for(const k of fields)totals[k]+=row[k];
      }
    }
    function finish(nativeResult){
      requireValue(!finished&&chunkCount>0,'No history chunks');finished=true;
      // A list-count warning is not itself proof that pagination failed.
      // The source's complete claim remains separate from local count validation.
      const pagination=h.evidence?.schema==='dsq-research-history-evidence-v1'?h.evidence.pagination?.status:null;
      const sourceComplete=attribution==='verified-native'&&nativeResult?nativeResult.sourceComplete===true:h.complete===true&&(!pagination||pagination==='observed-terminal'||pagination==='retained-checkpoint-not-full-reread');
      const retrieved=attribution==='verified-native'&&nativeResult?count(nativeResult.reportedRetrieved):reported;
      const complete=sourceComplete&&!h.error&&retrieved===totals.records&&duplicates===0;
      const value={schemaVersion:1,conversationId:id,botId:bot,personaId:uuid(h.apiMetadata?.userPersona?.id)||uuid(r.user_persona_id),createdAt:stamp(r.createdAt),capturedAt,attribution,evidence:'recovered',botName:name(c.botName||r.botName),botTitle:name(c.botTitle||r.botTitle),botAvatar:avatar(c.botAvatar||r.botAvatar),personaName:name(h.apiMetadata?.userPersona?.name),complete,sourceComplete,listExpected:expected,listMessageCount:count(r.message_count),listNumMessages:count(r.num_messages),reportedRetrieved:retrieved,duplicateRecords:duplicates,oldest,newest,totals:{...totals},days:[...daily].sort((a,b)=>a[0].localeCompare(b[0]))};
      if(detail)value.details=detail.finish();if(matched.length)value.messageEvidence=mergeMessageEvidence([],matched,id);seen.clear();daily.clear();return value;
    }
    return Object.freeze({add,finish});
  }
  function cleanCounts(v){requireValue(v&&fields.every(k=>count(v[k])!==null),'Invalid statistics counts');const c=Object.fromEntries(fields.map(k=>[k,v[k]]));requireValue(c.records===c.user+c.ai+c.other&&c.ai===c.alternatives+c.explicitNonAlternatives+c.unknownAlternative&&['imageReferences','audioReferences','missingText','missingTimestamp'].every(k=>c[k]<=c.records),'Inconsistent statistics counts');return c;}
  function cleanSnapshot(s){
    requireValue(s?.schemaVersion===1&&s.evidence==='recovered'&&uuid(s.conversationId)&&uuid(s.botId)&&stamp(s.capturedAt)&&['explicit-import','verified-native'].includes(s.attribution),'Invalid history snapshot');
    const totals=cleanCounts(s.totals);requireValue(totals.records<=MAX_MESSAGES&&Array.isArray(s.days)&&s.days.length<=MAX_DAYS,'Snapshot limit exceeded');
    const sum=empty(),days=[],seen=new Set();
    for(const d of s.days){requireValue(Array.isArray(d)&&typeof d[0]==='string'&&/^\d{4}-\d\d-\d\d$/.test(d[0])&&!seen.has(d[0]),'Invalid activity day');const t=Date.parse(d[0]+'T00:00:00Z');requireValue(stamp(t)&&day(t)===d[0],'Invalid activity date');seen.add(d[0]);const c=cleanCounts(d[1]);requireValue(c.missingTimestamp===0,'Invalid dated counts');for(const k of fields)sum[k]+=c[k];days.push([d[0],c]);}
    requireValue(sum.records===totals.records-totals.missingTimestamp&&fields.every(k=>sum[k]<=totals[k]),'Inconsistent daily counts');
    days.sort((a,b)=>a[0].localeCompare(b[0]));
    const reported=count(s.reportedRetrieved),duplicates=count(s.duplicateRecords);requireValue(duplicates!==null,'Invalid duplicate count');
    const complete=s.complete===true&&s.sourceComplete===true&&reported===totals.records&&duplicates===0;
    const oldest=stamp(s.oldest),newest=stamp(s.newest);requireValue(sum.records===0?oldest===null&&newest===null:oldest!==null&&newest!==null&&oldest<=newest,'Invalid history dates');
    return {schemaVersion:1,conversationId:uuid(s.conversationId),botId:uuid(s.botId),personaId:uuid(s.personaId),createdAt:stamp(s.createdAt),capturedAt:stamp(s.capturedAt),attribution:s.attribution,evidence:'recovered',botName:name(s.botName),botTitle:name(s.botTitle),botAvatar:avatar(s.botAvatar),personaName:name(s.personaName),complete,sourceComplete:s.sourceComplete===true,listExpected:count(s.listExpected),listMessageCount:count(s.listMessageCount),listNumMessages:count(s.listNumMessages),reportedRetrieved:reported,duplicateRecords:duplicates,oldest,newest,totals,days,...(s.details?{details:(globalThis.DSQStatsDetails||(typeof require==='function'?require('./your-stats-details.js'):null)).clean(s.details)}:{}),...(typeof s.scanMarker==='string'&&s.scanMarker.length<=180?{scanMarker:s.scanMarker}:{}),...(typeof s.metadataMarker==='string'&&/^[a-f0-9]{64}$/.test(s.metadataMarker)?{metadataMarker:s.metadataMarker}:{}),...(Array.isArray(s.messageEvidence)?{messageEvidence:mergeMessageEvidence([],s.messageEvidence,uuid(s.conversationId))}:{})};
  }
  function merge(old,input){
    const {messageEvidence=[],...s}=input;
    if(old&&(old.complete?.botId||old.partial?.botId)!==s.botId)return {status:'conflict',record:old};
    const retained=mergeMessageEvidence(old?.messageEvidence,messageEvidence,s.conversationId),evidenceChanged=JSON.stringify(old?.messageEvidence||[])!==JSON.stringify(retained);
    const base={complete:old?.complete||null,partial:old?.partial||null,...(retained.length?{messageEvidence:retained}:{})};
    const enrichMetadata=(prior,incoming,{same=false}={})=>{
      if(!prior)return prior;const v={...prior};for(const field of ['botName','botTitle','botAvatar'])if(incoming[field]&&(same||!v[field]))v[field]=incoming[field];
      if(same&&!v.personaId&&incoming.personaId)v.personaId=incoming.personaId;
      if(v.personaId&&v.personaId===incoming.personaId&&incoming.personaName&&(same||!v.personaName))v.personaName=incoming.personaName;
      return v;
    };
    const result=(status,record)=>({status,record});
    const key=s.complete?'complete':'partial',prior=base[key];
    if(prior&&prior.capturedAt===s.capturedAt){
      // Only metadata and schema enrichments may change a same-capture snapshot.
      // The core evidence (counts/dates/identity/completeness) must still agree.
      const comparable=x=>{const {botName,botTitle,botAvatar,personaName,personaId,details,scanMarker,metadataMarker,attribution,...rest}=x;return rest;};
      if(JSON.stringify(comparable(prior))!==JSON.stringify(comparable(s))||(prior.personaId&&s.personaId&&prior.personaId!==s.personaId))return result('conflict',old);
      const enriched=enrichMetadata(prior,s,{same:true});
      if(s.details&&(!prior.details||s.details.version>prior.details.version))enriched.details=s.details;
      if(!enriched.scanMarker&&s.scanMarker)enriched.scanMarker=s.scanMarker;
      if(s.metadataMarker)enriched.metadataMarker=s.metadataMarker;
      base[key]=enriched;
      return evidenceChanged||JSON.stringify(prior)!==JSON.stringify(enriched)?result('enriched',base):result('duplicate',old);
    }
    if(prior&&prior.capturedAt>s.capturedAt||!s.complete&&base.complete&&base.complete.capturedAt>=s.capturedAt){
      // Older archives may fill missing identity labels and retain matched
      // message evidence, never replace newer history totals or writing metrics.
      for(const k of ['complete','partial'])base[k]=enrichMetadata(base[k],s);
      const changed=evidenceChanged||['complete','partial'].some(k=>JSON.stringify(base[k])!==JSON.stringify(old?.[k]||null));
      return changed?result('enriched',base):result('older',old);
    }
    const known=base.complete||base.partial||{};
    base[key]=enrichMetadata(s,known);
    if(s.complete&&base.partial?.capturedAt<=s.capturedAt)base.partial=null;
    return result('stored',base);
  }
  const req=r=>new Promise((resolve,reject)=>{r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error||Error('Statistics request failed'));});
  const done=tx=>new Promise((resolve,reject)=>{tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error||Error('Statistics transaction aborted'));tx.onerror=()=>reject(tx.error||Error('Statistics transaction failed'));});
  function openResult(r){return new Promise((resolve,reject)=>{let blocked=false;r.onsuccess=()=>{if(blocked)r.result.close();else resolve(r.result);};r.onerror=()=>reject(r.error);r.onblocked=()=>{blocked=true;reject(Error('Statistics database upgrade blocked; reload other QoL pages'));};});}
  function upgrade(r){const db=r.result,store=db.objectStoreNames.contains(STORE)?r.transaction.objectStore(STORE):db.createObjectStore(STORE,{keyPath:['accountKey','conversationId']});for(const kind of ['complete','partial']){const index='accountBot_'+kind;if(!store.indexNames.contains(index))store.createIndex(index,['accountKey',kind+'.botId']);}}
  function latestPersonaFromRows(rows,botId){
    let latest=null,tied=false,unknown=false;
    for(const row of rows){const entries=[row.complete,row.partial].filter(s=>s?.botId===botId).sort((a,b)=>b.capturedAt-a.capturedAt);const s=entries[0];if(!s||!entries.some(v=>v.totals?.user>0))continue;
      // Only a known recent message timestamp can order a past interaction.
      const times=entries.map(v=>stamp(v.newest)).filter(v=>v!==null);if(!times.length){unknown=true;continue;}const at=Math.max(...times);const persona=s.totals?.user>0&&stamp(s.newest)===at?uuid(s.personaId):null;
      if(!latest||at>latest.at){latest={persona,at};tied=false;}else if(at===latest.at&&persona!==latest.persona)tied=true;
    }return latest&&!tied&&!unknown&&latest.persona?latest:null;
  }
  function createPersonaUsageSummary(nativeGroup){
    const nativeRows=new Map(), totals=new Map(), seen=new Set();
    const coverage={savedChats:0,nativeOnlyChats:0,partialChats:0,unknownChats:0,conflicts:0,nativeLimited:nativeGroup?.limited===true};
    for(const row of Object.values(nativeGroup?.rows||{})){
      const id=uuid(row?.conversation);if(!id||nativeRows.has(id))continue;
      nativeRows.set(id,row);
    }
    function add(persona,at,snapshot){
      const v=totals.get(persona)||{count:0,at:0,messageChats:0,partialChats:0,records:0,user:0};
      v.count++;v.at=Math.max(v.at,stamp(at)||0);
      if(snapshot){v.messageChats++;v.records+=snapshot.totals.records;v.user+=snapshot.totals.user;if(!snapshot.complete)v.partialChats++;}
      totals.set(persona,v);
    }
    function consume(row){
      const id=uuid(row?.conversationId);if(!id||seen.has(id))return;seen.add(id);
      const n=nativeRows.get(id);nativeRows.delete(id);
      const snapshots=[row.complete,row.partial].filter(s=>s&&uuid(s.conversationId)===id&&['verified-native','explicit-import'].includes(s.attribution));
      const choices=new Set(snapshots.map(s=>uuid(s.personaId)).filter(Boolean));
      const nativePersona=uuid(n?.persona);
      if(n?.conflict||choices.size>1||(nativePersona&&choices.size&&!choices.has(nativePersona))){coverage.conflicts++;return;}
      const s=snapshots[0], persona=uuid(s?.personaId);
      // Do not attribute a whole saved transcript using only a separate native observation.
      // Newer partial snapshots can reveal changes, but never get added to older totals.
      if(persona&&s&&count(s.totals?.records)!==null&&count(s.totals?.user)!==null&&s.totals.user<=s.totals.records&&s.totals.user>0){
        coverage.savedChats++;if(!s.complete)coverage.partialChats++;
        add(persona,Math.max(stamp(s.newest)||0,stamp(n?.userAt)||0),s);return;
      }
      if(nativePersona&&stamp(n?.userAt)){coverage.nativeOnlyChats++;add(nativePersona,n.userAt,null);return;}
      coverage.unknownChats++;
    }
    function finish(){for(const n of nativeRows.values()){
      const persona=uuid(n.persona);if(n.conflict){coverage.conflicts++;continue;}
      if(!persona||!stamp(n.userAt)){coverage.unknownChats++;continue;}
      coverage.nativeOnlyChats++;add(persona,n.userAt,null);
    }nativeRows.clear();return {rows:[...totals].map(([id,v])=>({id,...v})),coverage};}
    return {consume,finish};
  }
  async function open({enabled,accountKey}={}){
    requireValue(enabled===true&&typeof accountKey==='string'&&/^[0-9a-f]{64}$/.test(accountKey),'Disabled or missing verified account scope');
    const r=indexedDB.open(DB,VERSION);
    r.onupgradeneeded=()=>upgrade(r);
    const db=await openResult(r);
    let closed=false;function close(){closed=true;db.close();}db.onversionchange=close;
    function transaction(mode){requireValue(!closed,'Statistics store closed');let tx;try{tx=mode==='readwrite'?db.transaction(STORE,mode,{durability:'strict'}):db.transaction(STORE,mode);}catch(e){if(e instanceof TypeError)tx=db.transaction(STORE,mode);else throw e;}return {tx,store:tx.objectStore(STORE),finished:done(tx)};}
    const range=after=>IDBKeyRange.bound([accountKey,after||''],[accountKey,'\uffff'],!!after,false);
    async function putBatch(input){
      requireValue(Array.isArray(input)&&input.length<=MAX_BATCH,'Statistics batch limit exceeded');const snapshots=input.map(cleanSnapshot);
      const {tx,store,finished}=transaction('readwrite');const result=[];
      try{for(const s of snapshots){const prior=await req(store.get([accountKey,s.conversationId]));const next=merge(prior,s);if(next.status==='stored'||next.status==='enriched')await req(store.put({accountKey,conversationId:s.conversationId,...next.record}));result.push({conversationId:s.conversationId,status:next.status});}await finished;return result;}catch(e){try{tx.abort();}catch{}await finished.catch(()=>{});throw e;}
    }
    async function page({after=null,limit=50}={}){
      requireValue((after===null||uuid(after)===after)&&Number.isInteger(limit)&&limit>=1&&limit<=MAX_BATCH,'Invalid statistics page');
      const {store,finished}=transaction('readonly');const rows=await req(store.getAll(range(after),limit));await finished;
      return {rows:rows.map(({accountKey:_,...record})=>record),next:rows.length===limit?rows.at(-1).conversationId:null};
    }
    async function get(id){requireValue(uuid(id)===id,'Invalid conversation ID');const {store,finished}=transaction('readonly');const row=await req(store.get([accountKey,id]));await finished;return row||null;}
    async function clear(){const {store,finished}=transaction('readwrite');await req(store.delete(range(null)));await finished;}
    async function countRows(){const {store,finished}=transaction('readonly');const n=await req(store.count(range(null)));await finished;return n;}
    async function latestPersona(botId){requireValue(uuid(botId)===botId,'Invalid bot ID');const {store,finished}=transaction('readonly');const range=IDBKeyRange.only([accountKey,botId]);const [a,b]=await Promise.all(['complete','partial'].map(kind=>req(store.index('accountBot_'+kind).getAll(range,257))));await finished;if(a.length>256||b.length>256)return null;const rows=[...new Map([...a,...b].map(row=>[row.conversationId,row])).values()];return latestPersonaFromRows(rows,botId);}
    return Object.freeze({putBatch,page,get,clear,countRows,close,latestPersona});
  }
  // Discover existing account namespaces even if the dashboard's account list was lost.
  async function accountCounts(){
    const r=indexedDB.open(DB,VERSION);r.onupgradeneeded=()=>upgrade(r);
    const db=await openResult(r);db.onversionchange=()=>db.close();try{const tx=db.transaction(STORE,'readonly'),finished=done(tx),counts={};
      await new Promise((resolve,reject)=>{const cursor=tx.objectStore(STORE).openKeyCursor();cursor.onerror=()=>reject(cursor.error);cursor.onsuccess=()=>{const c=cursor.result;if(!c){resolve();return;}const k=c.primaryKey?.[0];if(typeof k==='string'&&/^[a-f0-9]{64}$/.test(k))counts[k]=(counts[k]||0)+1;c.continue();};});await finished;return counts;
    }finally{db.close();}
  }
  // Separate durable model ledger. The display cache may be pruned; these
  // account-scoped message versions are never automatically evicted.
  async function modelDb(){const q=indexedDB.open('dsq-model-evidence-v1',1);q.onupgradeneeded=()=>q.result.createObjectStore('models',{keyPath:['scope','conversationId','id','createdAt']});const db=await openResult(q);db.onversionchange=()=>db.close();return db;}
  const modelScope=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
  async function writeModelEvidence(scope,rows){requireValue(modelScope(scope)&&Array.isArray(rows)&&rows.length<=500,'Invalid model evidence batch');const clean=rows.map(v=>cleanMessageEvidence(v,uuid(v?.conversationId))).filter(v=>v&&modelFieldsPresent(v));const db=await modelDb();try{const tx=db.transaction('models','readwrite'),finished=done(tx),store=tx.objectStore('models');let added=0,updated=0;try{for(const v of clean){const old=await req(store.get([scope,v.conversationId,v.id,v.createdAt]));const next=mergeMessageEvidence(old?[old]:[],[v],v.conversationId)[0];if(!old){await req(store.put({...next,scope}));added++;}else{const {scope:_,...prior}=old;if(JSON.stringify(prior)!==JSON.stringify(next)){await req(store.put({...next,scope}));updated++;}}}await finished;return {added,updated,retained:clean.length};}catch(e){try{tx.abort();}catch{}await finished.catch(()=>{});throw e;}}finally{db.close();}}
  // Exact indexed key lookup; never scan a whole account ledger or match by
  // message ID alone. Keep the lookup bounded to the existing export batch.
  async function lookupModelEvidence(scope,conversationId,refs){
    requireValue(modelScope(scope)&&!!uuid(conversationId)&&uuid(conversationId)===conversationId&&Array.isArray(refs)&&refs.length<=200,'Invalid model lookup');
    const unique=new Map();for(const ref of refs){const id=uuid(ref?.id),at=stamp(ref?.createdAt);if(id&&at)unique.set(id+':'+at,[scope,conversationId,id,at]);}
    if(!unique.size)return [];
    const db=await modelDb();try{
      const tx=db.transaction('models','readonly'),finished=done(tx),store=tx.objectStore('models');
      try{const result=await Promise.all([...unique.values()].map(async key=>{
        const raw=await req(store.get(key));if(!raw||raw.scope!==scope||raw.conversationId!==conversationId||raw.id!==key[2]||raw.createdAt!==key[3])return null;
        const row=cleanMessageEvidence(raw,conversationId);return row&&modelFieldsPresent(row)?row:null;
      }));await finished;return result.filter(Boolean);}catch(e){try{tx.abort();}catch{}await finished.catch(()=>{});throw e;}
    }finally{db.close();}
  }
  async function readModelEvidence(scopes,{includeScope=false}={}){requireValue(Array.isArray(scopes)&&scopes.length<=256&&scopes.every(modelScope),'Invalid model scopes');const db=await modelDb();try{const rows=[];for(const scope of new Set(scopes)){const tx=db.transaction('models'),finished=done(tx);const records=await req(tx.objectStore('models').getAll(IDBKeyRange.bound([scope],[scope,'\uffff']),200001-rows.length));await finished;for(const {scope:sourceScope,...v} of records)rows.push(includeScope?{...v,accountScope:sourceScope}:v);requireValue(rows.length<=200000,'Model evidence read limit exceeded; no data removed');}return rows;}finally{db.close();}}
  async function modelEvidencePage(scope,after=null){requireValue(modelScope(scope)&&(!after||Array.isArray(after)&&after.length===3&&uuid(after[0])===after[0]&&uuid(after[1])===after[1]&&stamp(after[2])===after[2]),'Invalid model page cursor');const db=await modelDb();try{const tx=db.transaction('models'),finished=done(tx),all=await req(tx.objectStore('models').getAll(IDBKeyRange.bound(after?[scope,...after]:[scope],[scope,'\uffff'],!!after,false),501));await finished;const rows=all.slice(0,500).map(({scope:_,...v})=>v),last=rows.at(-1);return {rows,next:all.length>500?[last.conversationId,last.id,last.createdAt]:null};}finally{db.close();}}
  function combineModelEvidence(rows){const byConversation=new Map();for(const v of rows){if(!v||!uuid(v.conversationId)||!modelFieldsPresent(v))continue;const id=uuid(v.conversationId),list=byConversation.get(id)||[];list.push(v);byConversation.set(id,list);}const out=[];for(const [id,list] of byConversation)out.push(...mergeMessageEvidence([],list,id));return out;}
  const portableModelFormat='dsq-model-evidence-backup-v2';
  const maxPortableRows=200000;
  async function portableDigest(rows){const bytes=new TextEncoder().encode(JSON.stringify(rows));requireValue(bytes.length<=128*1024*1024,'Model backup exceeds 128 MiB');return [...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(x=>x.toString(16).padStart(2,'0')).join('');}
  async function createPortableModelBackup(accountKey,accountScope,scopes,rawRows){
    requireValue(modelHash(accountKey)&&modelHash(accountScope)&&Array.isArray(scopes)&&scopes.length<=256&&scopes.every(modelHash)&&scopes.includes(accountScope),'Verified account scope required');
    requireValue(Array.isArray(rawRows)&&rawRows.length<=maxPortableRows,'Model backup exceeds 200,000 records');
    const allowed=new Set(scopes),clean=[];
    for(const raw of rawRows){requireValue(allowed.has(raw?.accountScope),'Unscoped model evidence cannot be exported');const v=cleanMessageEvidence({...raw,evidenceSourceScopes:[...(Array.isArray(raw.evidenceSourceScopes)?raw.evidenceSourceScopes:[]),raw.accountScope]},uuid(raw.conversationId));requireValue(v&&modelFieldsPresent(v),'Invalid model record');clean.push(v);}
    const rows=combineModelEvidence(clean).map(v=>({...v,accountScope}));
    return {format:portableModelFormat,schemaVersion:2,accountKey,accountScope,createdAt:new Date().toISOString(),recordCount:rows.length,rowsSha256:await portableDigest(rows),rows};
  }
  async function readPortableModelBackup(payload,accountKey,accountScope){
    requireValue(modelHash(accountKey)&&modelHash(accountScope)&&payload?.accountKey===accountKey&&Array.isArray(payload.rows)&&payload.rows.length<=maxPortableRows,'Unsupported backup or different account');
    const portable=payload.format===portableModelFormat&&payload.schemaVersion===2;
    requireValue(portable||payload.format==='dsq-model-evidence-backup-v1','Unsupported model evidence format');
    if(portable){requireValue(payload.accountScope===accountScope&&payload.recordCount===payload.rows.length&&modelHash(payload.rowsSha256)&&await portableDigest(payload.rows)===payload.rowsSha256,'Backup scope, count or checksum mismatch');}
    // The previous v1 exporter could include unscoped cache rows. A matching
    // envelope alone is insufficient to retroactively establish their scope.
    const out=[];
    for(const raw of payload.rows){requireValue(raw?.accountScope===accountScope,'Unscoped or different-account model record; no import performed');const v=cleanMessageEvidence(raw,uuid(raw.conversationId));requireValue(v&&modelFieldsPresent(v),'Invalid model record');
      const origin=portable?'imported-portable':'imported-legacy';const observations=mergeEvidenceObservations((v.observations||[]).map(o=>({...o,origin,sourceOrigin:o.sourceOrigin||o.origin})));
      addObservationDetails(v,observations,[...(v.evidenceSourceScopes||[]),accountScope]);out.push(v);
    }
    return combineModelEvidence(out);
  }
  const api=Object.freeze({createPortableModelBackup,readPortableModelBackup,importResearchModelEvidence,createPersonaUsageSummary,modelAttribution,writeModelEvidence,lookupModelEvidence,readModelEvidence,modelEvidencePage,combineModelEvidence,toolkitCandidates,modelFieldsPresent,schemaVersion:1,databaseVersion:VERSION,createHistoryAccumulator,cleanSnapshot,open,accountCounts,messageEvidenceCandidates,summarizeMessageEvidence,mergeMessageEvidence,cleanMessageEvidence,historyDetailsVersion:3});
  if(typeof module==='object'&&module.exports)module.exports=Object.freeze({...api,merge,latestPersonaFromRows});else globalThis.DSQYourStatsStorage=api;
})();
