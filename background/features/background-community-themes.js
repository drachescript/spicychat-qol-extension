"use strict";
// Public Archive Community Themes only. No personal data leaves the browser:
// requests send bot UUIDs; never titles, chats, definitions, filters or accounts.
(() => {
  const TYPE = 'DS_ARCHIVE_COMMUNITY_LOOKUP';
  const CAT = 'DS_ARCHIVE_COMMUNITY_CATALOG';
  const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
  const MANIFEST = 'https://data.spicychatarchive.drache.uk/indexes/community-tags/manifest.json';
  const TAXONOMY = 'https://spicychatarchive.drache.uk/data/community-tags/taxonomy.json';
  const ALIASES = 'https://spicychatarchive.drache.uk/data/community-tags/aliases.json';
  const LOOKUP = 'https://spicychat-archive-import.dragongraf.workers.dev/api/community-tags/lookup';
  const TTL = 6 * 60 * 60 * 1000;
  const LIMIT = 1800;
  let currentVersion = '';
  let lastManifestAt = 0;
  let manifestPromise = null;
  let catalog = null;
  let catalogAt = 0;
  let catalogPromise = null;
  let lookupChain = Promise.resolve();
  const records = new Map();
  const permitted = sender => {
    const url = String(sender?.url || sender?.tab?.url || '');
    try {const u=new URL(url);return u.protocol === 'https:' && /^(?:www\.)?spicychat\.ai$/i.test(u.hostname);} catch{return false;}
  };
  async function json(url,opts={}) {
    const controller = new AbortController();
    const handle = setTimeout(() => controller.abort(), 9000);
    try {
      const response = await fetch(url, {method:opts.body?'POST':'GET',
        cache:'no-store',credentials:'omit',signal:controller.signal,
        headers: {Accept:'application/json',...(opts.body?{'Content-Type':'application/json'}:{})},
        ...(opts.body?{body:JSON.stringify(opts.body)}:{})});
      if (!response.ok) throw Error(`Archive HTTP ${response.status}`);
      const text = await response.text();
      if (text.length > (opts.body ? 850000 : 150000)) throw Error('Archive payload exceeded limit');
      return JSON.parse(text);
    } finally {clearTimeout(handle);}
  }
  async function snapshot() {
    if (currentVersion && Date.now()-lastManifestAt<TTL) return currentVersion;
    if (!manifestPromise) manifestPromise = (async()=>{
      const raw = await json(MANIFEST);
      if (!raw || typeof raw!=='object') throw Error('Archive manifest invalid');
      const bytes = new TextEncoder().encode(JSON.stringify(raw));
      const digest = await crypto.subtle.digest('SHA-256',bytes);
      const fingerprint = [...new Uint8Array(digest)].map(b=>b.toString(16).padStart(2,'0')).join('').slice(0,32);
      if(currentVersion!==fingerprint) records.clear();
      currentVersion = fingerprint;
      lastManifestAt = Date.now();
      return fingerprint;
    })().finally(()=>{manifestPromise=null;});
    return manifestPromise;
  }
  function scrubSignals(entry) {
    return {status:String(entry?.status||'unknown').slice(0,60),
      signals:(Array.isArray(entry?.signals)?entry.signals:[]).filter(s=>{
        const accepted={reviewed:'verified','rule-candidate':'candidate','historical-tag':'historical-only'};
        return s && typeof s.tagId==='string' && accepted[s.kind]===s.confidence && /^[a-z0-9][a-z0-9-]{0,99}$/.test(s.tagId);
      }).slice(0,45).map(s=>({tagId:s.tagId,kind:s.kind,confidence:s.confidence,
        reason:typeof s.reason==='string'?s.reason.slice(0,160):'',
        ruleId:typeof s.ruleId==='string'?s.ruleId.slice(0,100):'',
        reviewedAt:typeof s.reviewedAt==='string'?s.reviewedAt.slice(0,50):''}))};
  }
  async function lookup(ids) {
    const version=await snapshot();
    const now=Date.now(),matches={},missing=[];
    for(const id of ids) {
      const old=records.get(id);
      if(old?.version===version && old.until>now)matches[id]=old.entry;
      else missing.push(id);
    }
    if(missing.length) {
      const res=await json(LOOKUP,{body:{ids:missing}});
      if(res?.ok!==true || res?.schemaVersion!==1 || !res.matches || typeof res.matches!=='object')
        throw Error('Archive lookup response invalid');
      const complete=res.complete!==false;
      for(const id of missing) {
        const entry=Object.prototype.hasOwnProperty.call(res.matches,id)
          ? scrubSignals(res.matches[id]) : {status:'unknown',signals:[]};
        // Incomplete responses are NEVER taken as proof of absence.
        if(!complete && !res.matches[id])continue;
        matches[id]=entry;
        records.delete(id);
        records.set(id,{entry,version,until:now+(entry.signals.length?25:4)*60*1000});
        if(records.size>LIMIT)records.delete(records.keys().next().value);
      }
    }
    return {ok:true,schemaVersion:1,version,matches,complete:missing.every(id=>!!matches[id])};
  }
  async function getCatalog() {
    if(catalog && Date.now()-catalogAt<TTL)return catalog;
    if(!catalogPromise)catalogPromise=(async()=>{
      const [tax,alias]=await Promise.all([json(TAXONOMY),json(ALIASES)]);
      if(tax?.schemaVersion!==1 || !Array.isArray(tax.tags) || alias?.schemaVersion!==1)
        throw Error('Invalid taxonomy version');
      const tags=tax.tags.slice(0,1200).filter(x=>x && typeof x.id==='string' && typeof x.label==='string')
        .map(x=>({id:x.id.slice(0,100),label:x.label.slice(0,120)}));
      const aliases={};
      for(const [key,values] of Object.entries(alias.byTagId||{}))
        if(Array.isArray(values)) aliases[key.slice(0,100)]=values.slice(0,30).filter(x=>typeof x==='string').map(x=>x.slice(0,100));
      catalog={ok:true,tags,aliases}; catalogAt=Date.now(); return catalog;
    })().finally(()=>{catalogPromise=null;});
    return catalogPromise;
  }
  dsqRegisterBackgroundMessageHandler(TYPE,'archive-community-themes',(msg,sender,respond)=>{
    const ids=Array.isArray(msg?.ids)?[...new Set(msg.ids.map(x=>String(x||'').toLowerCase()))]:[];
    if(!permitted(sender)||ids.length<1||ids.length>80||ids.some(id=>!UUID.test(id))) {
      respond({ok:false,error:'Invalid public Archive lookup batch.'});return false;
    }
    // Serialize enabled batches across tabs, so the next tab can reuse the
    // first tab's cached IDs rather than sending duplicate HTTP requests.
    const pending=lookupChain.catch(()=>{}).then(()=>lookup(ids));
    lookupChain=pending.catch(()=>{});
    pending.then(respond).catch(e=>respond({ok:false,error:String(e?.message||e).slice(0,150)}));
    return true;
  });
  dsqRegisterBackgroundMessageHandler(CAT,'archive-community-themes',(msg,sender,respond)=>{
    if(!permitted(sender)) {respond({ok:false,error:'Unavailable on this page.'});return false;}
    getCatalog().then(respond).catch(e=>respond({ok:false,error:String(e?.message||e).slice(0,150)}));
    return true;
  });
  // Publication gate only: fetch and validate the real public files on an
  // explicit request. Do not return or enable the catalogue until the first
  // production receipt and takedown invalidation contract have been reviewed.
  const COLLECTION_URL='https://data.spicychatarchive.drache.uk/indexes/collection-recommendations.json';
  const DIRECTORY_URL='https://spicychatarchive.drache.uk/data/statistics-directory.json';
  const COLLECTION_LIMIT=512*1024;
  async function boundedPublication(url,raw=false){
    const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),12000);
    try{
      const response=await fetch(url,{method:'GET',credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',cache:'no-cache',headers:{Accept:'application/json'},signal:controller.signal});
      if(!response.ok)throw Error('Publication HTTP '+response.status);
      const reader=response.body?.getReader();if(!reader)throw Error('Streaming response unavailable');
      let size=0;const chunks=[];try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>COLLECTION_LIMIT){void reader.cancel();throw Error('Decoded publication exceeds 512 KiB');}chunks.push(value);}}finally{try{reader.releaseLock();}catch{}}
      const bytes=new Uint8Array(size);let at=0;for(const chunk of chunks){bytes.set(chunk,at);at+=chunk.byteLength;}
      const decoded=new TextDecoder('utf-8',{fatal:true}).decode(bytes);
      const json=raw?decoded:JSON.parse(decoded);
      const sha256=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),v=>v.toString(16).padStart(2,'0')).join('');
      return {json,size,sha256};
    }finally{clearTimeout(timer);}
  }
  const count=v=>Number.isSafeInteger(v)&&v>=0;
  const label=v=>typeof v==='string'&&v.length>0&&v.length<=120&&!/[\x00-\x1f\x7f]/.test(v);
  const norm=v=>String(v).normalize('NFKC').trim().replace(/\s+/g,' ').toLowerCase();
  const term=v=>label(v)&&v===norm(v)&&v.split(' ').length<=3&&v.split(' ').every(w=>w.length<=32&&/^\p{L}+$/u.test(w)&&!/[\u3040-\u30ff\u3400-\u9fff\u0e00-\u0e7f\uac00-\ud7af]/u.test(w));
  const metric=v=>typeof v==='number'&&Number.isFinite(v)&&v>=0;
  function validateCollectionPublication(data){
    const c=data?.coverage,at=Date.parse(data?.generatedAt||'');
    if(data?.schemaVersion!==1||data.contract!=='archive-collection-recommendations-v1'||data.analysisVersion!==1||!Number.isFinite(at)||at<=0||at>Date.now()+300000)throw Error('Unsupported publication identity or timestamp');
    if(!c||!['indexedBots','textEvidenceBots','taggedBots','taggedTextBots'].every(k=>count(c[k]))||c.textEvidenceBots>c.indexedBots||c.taggedBots>c.indexedBots||c.taggedTextBots>Math.min(c.textEvidenceBots,c.taggedBots)||typeof c.source!=='string'||!c.source.includes('suppressed IDs excluded'))throw Error('Invalid coverage');
    const tags=data.officialTags,rows=data.recommendations,pairs=data.tagPairs;
    if(!Array.isArray(tags)||!tags.length||tags.length>256||!Array.isArray(rows)||rows.length>240||!Array.isArray(pairs)||pairs.length>60)throw Error('Invalid catalogue row bounds');
    const ids=new Set(),official=new Set();
    for(const t of tags){if(!t||t.kind!=='official-tag'||!label(t.label)||t.id!=='tag:'+norm(t.label)||ids.has(t.id)||!Array.isArray(t.officialTags)||t.officialTags.length!==1||t.officialTags[0]!==t.label||!count(t.globalCount)||t.globalCount>c.taggedBots||typeof t.historicalOnly!=='boolean')throw Error('Invalid official tag row');ids.add(t.id);official.add(t.label);}
    const counts=(r,max)=>['globalCount','nameCount','titleCount'].every(k=>count(r[k])&&r[k]<=max)&&r.nameCount<=r.globalCount&&r.titleCount<=r.globalCount&&r.globalCount<=r.nameCount+r.titleCount;
    for(const row of rows){
      if(!row||row.kind!=='text'||!term(row.term)||!label(row.label)||row.id!=='text:'+row.term||ids.has(row.id)||!counts(row,c.textEvidenceBots)||!count(row.exactNameCount)||row.exactNameCount>row.nameCount||!count(row.taggedCount)||row.taggedCount>row.globalCount||!['supported-association','recurring-phrase'].includes(row.confidence))throw Error('Invalid text row');ids.add(row.id);
      const aliases=row.aliases;if(!Array.isArray(aliases)||aliases.length>4||new Set(aliases.map(a=>a?.term)).size!==aliases.length||aliases.some(a=>!a||!term(a.term)||a.term===row.term||!counts(a,c.textEvidenceBots)||a.term.normalize('NFKD').replace(/\p{M}/gu,'')!==row.term.normalize('NFKD').replace(/\p{M}/gu,'')))throw Error('Invalid observed aliases');
      if(!Array.isArray(row.relatedTerms)||row.relatedTerms.length>6||!row.relatedTerms.every(term)||!Array.isArray(row.relatedKeywords)||row.relatedKeywords.length>4||row.relatedKeywords.some(k=>!k||!term(k.term)||!count(k.jointCount)||k.jointCount>row.globalCount||!metric(k.lift)||!metric(k.jaccard)||k.jaccard>1))throw Error('Invalid advisory terms');
      if(!Array.isArray(row.relatedTags)||row.relatedTags.length>4||row.relatedTags.some(t=>!t||!official.has(t.tag)||!['jointCount','termTaggedCount','tagBaselineCount','baselineBots'].every(k=>count(t[k]))||t.jointCount>Math.min(t.termTaggedCount,t.tagBaselineCount)||t.baselineBots!==c.taggedTextBots||!metric(t.conditionalShare)||t.conditionalShare>1||!metric(t.lift)))throw Error('Invalid advisory tag association');
      if(!row.languageEvidence||typeof row.languageEvidence!=='object'||Array.isArray(row.languageEvidence)||Object.keys(row.languageEvidence).length>6||Object.values(row.languageEvidence).some(v=>!count(v)||v>row.globalCount))throw Error('Invalid language evidence');
    }
    const pairKeys=new Set();for(const p of pairs){if(!p||!Array.isArray(p.tags)||p.tags.length!==2||p.tags[0]===p.tags[1]||!p.tags.every(t=>official.has(t))||!count(p.globalCount)||p.globalCount>c.taggedBots||p.taggedBaselineBots!==c.taggedBots||!metric(p.lift))throw Error('Invalid tag pair');const key=p.tags.slice().sort().join('\0');if(pairKeys.has(key))throw Error('Duplicate tag pair');pairKeys.add(key);}
    return {generatedAt:data.generatedAt,schemaVersion:1,analysisVersion:1,contract:data.contract,coverage:{indexedBots:c.indexedBots,textEvidenceBots:c.textEvidenceBots,taggedBots:c.taggedBots,taggedTextBots:c.taggedTextBots},officialTags:tags.length,textRows:rows.length,tagPairs:pairs.length};
  }
  const TAKEDOWN_URL='https://spicychatarchive.drache.uk/assets/takedowns.js';
  async function readTakedowns(){
    const raw=await boundedPublication(TAKEDOWN_URL,true);
    const match=/const TAKEDOWN_HASHES = new Set\((\[[^\]]*\])\);/.exec(raw.json);
    if(!match)throw Error('Takedown registry unavailable');
    const hashes=JSON.parse(match[1]);
    if(!Array.isArray(hashes)||hashes.length>5000||hashes.some(h=>typeof h!=='string'||!/^[a-f0-9]{64}$/.test(h))||new Set(hashes).size!==hashes.length)throw Error('Invalid takedown registry');
    return hashes.sort();
  }
  let cataloguePromise=null;
  dsqRegisterBackgroundMessageHandler('DS_ARCHIVE_COLLECTION_PREVIEW','archive-community-themes',(msg,sender,respond)=>{
    if(!permitted(sender)||Object.keys(msg||{}).some(k=>k!=='type')){respond({ok:false,error:'Invalid catalogue request'});return false;}
    if(!cataloguePromise)cataloguePromise=(async()=>{
      const before=await readTakedowns();
      const publication=await boundedPublication(COLLECTION_URL),receipt=validateCollectionPublication(publication.json);
      const after=await readTakedowns();
      if(JSON.stringify(before)!==JSON.stringify(after))throw Error('Takedown registry changed; retry after publication');
      const d=publication.json;
      return {ok:true,receipt:{...receipt,bytes:publication.size,sha256:publication.sha256},hashes:after,definitions:{officialTags:d.officialTags.filter(t=>!t.historicalOnly).map(t=>({label:t.label,globalCount:t.globalCount})),text:d.recommendations.map(r=>({label:r.label,term:r.term,aliases:r.aliases.map(a=>a.term),globalCount:r.globalCount,relatedTerms:r.relatedTerms,relatedKeywords:r.relatedKeywords.map(k=>k.term)})),pairs:d.tagPairs.map(r=>({tags:r.tags,globalCount:r.globalCount}))}};
    })().finally(()=>{cataloguePromise=null;});
    cataloguePromise.then(respond).catch(e=>respond({ok:false,error:String(e?.message||e).slice(0,150)}));return true;
  });
  let publicationPromise=null;
  dsqRegisterBackgroundMessageHandler('DS_ARCHIVE_COLLECTION_VERIFY','archive-community-themes',(msg,sender,respond)=>{
    if(!permitted(sender)||Object.keys(msg||{}).some(k=>k!=='type')){respond({ok:false,error:'Invalid publication verification request'});return false;}
    if(!publicationPromise)publicationPromise=(async()=>{
      const directory=await boundedPublication(DIRECTORY_URL),d=directory.json;
      if(d?.schemaVersion!==1||d.contract!=='archive-statistics-directory-v1'||!Array.isArray(d.datasets)||d.datasets.length>256||d.datasets.filter(x=>x?.id==='collection-recommendations'&&x.url===COLLECTION_URL&&x.timestampField==='generatedAt').length!==1)throw Error('Collection catalogue not verified in production directory');
      const publication=await boundedPublication(COLLECTION_URL),receipt=validateCollectionPublication(publication.json);
      return {ok:true,...receipt,bytes:publication.size,sha256:publication.sha256,checkedAt:new Date().toISOString(),directorySha256:directory.sha256};
    })().finally(()=>{publicationPromise=null;});
    publicationPromise.then(respond).catch(e=>respond({ok:false,error:String(e?.message||e).slice(0,150)}));return true;
  });
})();
