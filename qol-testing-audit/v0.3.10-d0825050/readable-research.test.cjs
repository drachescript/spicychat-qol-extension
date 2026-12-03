'use strict';
// Isolated GitHub Contents/extension storage simulation. No external network.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const {webcrypto}=require('node:crypto');
const root=process.argv[2]||'/mnt/data/qol039_plain';
const src=fs.readFileSync(path.join(root,'shared/github-backup-service.js'),'utf8');
const db={},alarms=new Map(),files=new Map(),localRecords=new Map();let writes=0,reads=0,primaryReads=0,privacy=true,failIndex=false,cancelOnNextWrite=false,listener;
const clone=x=>structuredClone(x);
const hooks={
  read:async(repo,p)=>{reads++;const v=files.get(p);return v?clone(v):null;},
  write:async(repo,p,value,sha)=>{const old=files.get(p);if((old?.sha||undefined)!==sha)throw Object.assign(Error('CAS'),{code:409});if(failIndex&&p.endsWith('readable-research/v1/index.json'))throw Object.assign(Error('simulated conflict'),{code:409});writes++;files.set(p,{value:clone(value),sha:String(writes)});if(cancelOnNextWrite&&p.includes('/readable-research/v1/records/')){cancelOnNextWrite=false;ctx.test.cancel(true);}return {ok:true};},
  api:async endpoint=>{assert.match(endpoint,/^\/repos\/owner\/private$/);return {private:privacy,permissions:{push:true}};},
  local:async key=>localRecords.get(key),
  privateValue:async key=>key==='oauth'?{accessToken:'fake'}:null
};
const chrome={runtime:{onMessage:{addListener(fn){listener=fn;}},getURL:()=> 'chrome-extension://fixture/'},alarms:{onAlarm:{addListener(){}},get:async k=>alarms.get(k),create:(k,v)=>alarms.set(k,v),clear:async k=>alarms.delete(k)},storage:{local:{get:(ks,cb)=>cb(Object.fromEntries(ks.map(k=>[k,db[k]]))),set:(v,cb)=>{Object.assign(db,clone(v));cb();}}}};
const ctx=vm.createContext({console,crypto:webcrypto,TextEncoder,TextDecoder,Uint8Array,ArrayBuffer,Date,structuredClone,btoa,atob,setTimeout,clearTimeout,chrome,hooks});
const insert=`\nfileRead=hooks.read;fileWrite=hooks.write;api=hooks.api;researchRecord=hooks.local;privateValue=hooks.privateValue;\nconst originalReadChunks=readChunks;readChunks=async(...args)=>{if(!args[1].plain)globalThis.primaryReads=(globalThis.primaryReads||0)+1;return originalReadChunks(...args);};\nglobalThis.test={normalizePrefs,readableAllowed,readableResearchBatch,readableDigest,readableRecordPath,readableSource,chunks,readChunks,putObject,readSnapshot,setPrefs,prefs,state,patchState,queueReadableResearch,queueReadableAfterBackup,runReadableAlarm,run,ensureReadableAlarm,validReadableRecord, cancel:v=>{cancelled=v;},setKeys:k=>{unlocked=k;},ROOT,READABLE_ROOT,READABLE_ALARM};\n`;
const needle='  ensureAlarm().catch(()=>{});\n  ensureResearchAlarm().catch(()=>{});\n  ensureReadableAlarm().catch(()=>{});';assert(src.includes(needle));
vm.runInContext(src.replace(needle,insert),ctx,{filename:'github-backup-service.js'});
const T=ctx.test;
let n=0;function ok(x,m){assert.ok(x,m);n++;}function eq(a,b,m){assert.equal(a,b,m);n++;}async function rejects(fn,rx){await assert.rejects(fn,rx);n++;}
(async()=>{
 const keys={repository:'owner/private',aes:await webcrypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt']),mac:await webcrypto.subtle.generateKey({name:'HMAC',hash:'SHA-256'},false,['sign','verify'])};T.setKeys(keys);
 const p=T.normalizePrefs({provider:'github',repository:'owner/private',categories:['research']});
 eq(p.readableResearchCopy,false,'safe default');eq(T.normalizePrefs({...p,plaintext:['research']}).readableResearchCopy,false,'legacy plaintext not consent');
 eq(T.readableAllowed(p),false);eq(T.readableAllowed({...p,readableResearchCopy:true,paused:true}),false);
 db.dsGithubBackupPrefsV1=p;
 await rejects(()=>T.setPrefs({readableResearchCopy:true}),/explicitly confirm/);
 await rejects(()=>T.setPrefs({readableResearchCopy:true,readableResearchConfirmed:true,readableResearchConfirmedRepository:'owner/other'}),/explicitly confirm/);
 await T.setPrefs({readableResearchCopy:true,readableResearchConfirmed:true,readableResearchConfirmedRepository:'owner/private'});
 const enabled=await T.prefs();eq(enabled.readableResearchCopy,true);eq(enabled.plaintext.length,0);eq((await T.state()).readablePending,true);ok(alarms.has(T.READABLE_ALARM));
 const make=(kind,i,text='hello')=>({schema:'dsq-research-record-v1',key:`${kind}:00000000-0000-0000-0000-${String(i).padStart(12,'0')}`,complete:true,...(kind==='conversation'?{history:{complete:true,messages:[{text}]},nativeMemories:{status:'present',memories:[]}}:{character:{name:text}})});
 const records={};for(let i=0;i<18;i++){const r=make(i===17?'character':'conversation',i,i===16?'é'.repeat(280000):`message ${i}`);const sha=await T.readableDigest(r);records[r.key]={sha,ref:await T.chunks('owner/private',r,keys,false)};if(i%2===0)localRecords.set(r.key,{sha,complete:true,record:JSON.stringify(r)});}
 const catalog={schema:'dsq-research-catalog-v1',records};
 const primaryRef=await T.chunks('owner/private',catalog,keys,false);
 const primaryManifest=await T.putObject('owner/private',JSON.stringify({schema:'dsq-github-backup-snapshot-v1',categories:{research:primaryRef}}),keys,false);
 const primaryIndex={schema:'dsq-github-backup-index-v1',snapshots:[{id:'snapshot-one',manifest:primaryManifest}],latest:'snapshot-one'};
 await hooks.write('owner/private',T.ROOT+'/index.json',primaryIndex);
 const mainBefore=JSON.stringify(files.get(T.ROOT+'/index.json'));
 const before=writes;const disabled=await T.readableResearchBatch(p);eq(disabled.disabled,true);eq(writes,before);
 privacy=false;await rejects(()=>T.readableResearchBatch(enabled),/private, writable/);eq(writes,before);privacy=true;
 const first=await T.readableResearchBatch(enabled);eq(first.completed,16);eq(first.complete,false);eq(first.total,18);eq(JSON.stringify(files.get(T.ROOT+'/index.json')),mainBefore);const mirrorIndex=T.READABLE_ROOT+'/index.json';eq(files.get(mirrorIndex).value.complete,false);
 const second=await T.readableResearchBatch(enabled);eq(second.complete,true);eq(second.completed,18);eq(JSON.stringify(files.get(T.ROOT+'/index.json')),mainBefore);
 const idx=files.get(mirrorIndex).value;eq(idx.catalogFiles.length,1);const manifest=files.get(T.READABLE_ROOT+'/'+idx.catalogFiles[0].path).value;eq(manifest.records.length,18);eq(await T.readableDigest(manifest),idx.catalogFiles[0].sha256);
 for(const row of manifest.records){const data=files.get(T.READABLE_ROOT+'/'+row.path).value;eq(row.path,T.readableRecordPath(row.key,row.sha));if(data.schema==='dsq-readable-research-chunks-v1'){eq(data.ref.plain,true);ok(data.ref.parts.every(x=>x.plain));eq(await T.readableDigest(await T.readChunks('owner/private',data.ref,keys)),row.sha);}else eq(await T.readableDigest(data),row.sha);}
 ok(files.get(T.ROOT+'/objects/'+primaryManifest.id+'.json').value.encrypted);ok(primaryRef.parts.every(r=>files.get(T.ROOT+'/objects/'+r.id+'.json').value.encrypted));
 const after=writes;eq((await T.readableResearchBatch(enabled)).complete,true);eq(writes,after,'completed source no writes');
 // New snapshot with changed record; unchanged immutable files are verified and reused.
 const changed=make('conversation',0,'updated');const sha=await T.readableDigest(changed);records[changed.key]={sha,ref:await T.chunks('owner/private',changed,keys,false)};
 const ref2=await T.chunks('owner/private',{schema:'dsq-research-catalog-v1',records},keys,false),manifest2=await T.putObject('owner/private',JSON.stringify({schema:'dsq-github-backup-snapshot-v1',categories:{research:ref2}}),keys,false);
 await hooks.write('owner/private',T.ROOT+'/index.json',{...primaryIndex,snapshots:[{id:'snapshot-two',manifest:manifest2}]},files.get(T.ROOT+'/index.json').sha);
 const oldMirror=JSON.stringify(files.get(mirrorIndex));
 failIndex=true;await rejects(()=>T.readableResearchBatch(enabled),/index changed/);eq(JSON.stringify(files.get(mirrorIndex)),oldMirror);
 failIndex=false;eq((await T.readableResearchBatch(enabled)).completed,16);eq((await T.readableResearchBatch(enabled)).complete,true);
 const oldVersion=manifest.records.find(x=>x.key===changed.key);ok(files.has(T.READABLE_ROOT+'/'+oldVersion.path));ok(files.has(T.READABLE_ROOT+'/'+T.readableRecordPath(changed.key,sha)));
 // Oversized + ordinary record files are verified; malformed source cannot be copied.
 const bad=make('conversation',99);bad.complete=false;const badSha=await T.readableDigest(bad);const badRef=await T.chunks('owner/private',bad,keys,false);
 const ref3=await T.chunks('owner/private',{schema:'dsq-research-catalog-v1',records:{[bad.key]:{sha:badSha,ref:badRef}}},keys,false),manifest3=await T.putObject('owner/private',JSON.stringify({schema:'dsq-github-backup-snapshot-v1',categories:{research:ref3}}),keys,false);
 await hooks.write('owner/private',T.ROOT+'/index.json',{...primaryIndex,snapshots:[{id:'snapshot-three',manifest:manifest3}]},files.get(T.ROOT+'/index.json').sha);
 await rejects(()=>T.readableResearchBatch(enabled),/completeness or checksum/);eq(files.has(T.READABLE_ROOT+'/'+T.readableRecordPath(bad.key,badSha)),false);
 const valid=make('conversation',100);const validSha=await T.readableDigest(valid),validRef=await T.chunks('owner/private',valid,keys,false);
 const ref4=await T.chunks('owner/private',{schema:'dsq-research-catalog-v1',records:{[valid.key]:{sha:validSha,ref:validRef}}},keys,false),manifest4=await T.putObject('owner/private',JSON.stringify({schema:'dsq-github-backup-snapshot-v1',categories:{research:ref4}}),keys,false);
 await hooks.write('owner/private',T.ROOT+'/index.json',{...primaryIndex,snapshots:[{id:'snapshot-four',manifest:manifest4}]},files.get(T.ROOT+'/index.json').sha);
 const prevIndex=JSON.stringify(files.get(mirrorIndex));cancelOnNextWrite=true;await rejects(()=>T.readableResearchBatch(enabled),/cancelled/);eq(JSON.stringify(files.get(mirrorIndex)),prevIndex);T.cancel(false);eq((await T.readableResearchBatch(enabled)).complete,true);
 await T.patchState({researchPending:true,readablePending:true});const waitWrites=writes;await T.runReadableAlarm();eq(writes,waitWrites,'primary priority');ok(alarms.has(T.READABLE_ALARM));await T.patchState({researchPending:false});await T.runReadableAlarm();eq((await T.state()).readablePending,false);
 await T.setPrefs({readableResearchCopy:false});eq((await T.prefs()).readableResearchCopy,false);eq((await T.state()).readablePending,false);eq(alarms.has(T.READABLE_ALARM),false);ok(files.has(mirrorIndex),'disable does not delete');
 let reply;eq(listener({type:'DS_GITHUB_BACKUP_READABLE_RESUME'},{url:'https://spicychat.ai/chats?ds-research-export=1',tab:{}},r=>reply=r),false);eq(reply.ok,false);
 const html=fs.readFileSync(path.join(root,'options.html'),'utf8');for(const id of ['ghBackupReadableResearch','ghBackupReadableState','ghBackupReadableResume'])eq((html.match(new RegExp('id="'+id+'"','g'))||[]).length,1);
 const content=fs.readFileSync(path.join(root,'content/bulk-chat-research.js'),'utf8');ok(content.includes('const cachedCharacter=inMemory?null:await withStore'));ok(content.includes('researchCharacterCheckpointVersions.get(character)'));ok(content.includes('rememberResearchCharacterVersion(changed,version)'));
 console.log(`${n} isolated readable Research assertions passed; no production network`);
})().catch(e=>{console.error(e);process.exitCode=1;});
