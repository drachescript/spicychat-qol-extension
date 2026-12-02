/* Native QoL Research Export v2 reader. Local ZIP32 only; never extracts to disk. */
(() => {
  'use strict';
  const MAX_ZIP=300000000, MAX_ENTRY=32*1024*1024, MAX_DIRECTORY=32*1024*1024;
  const decoder=new TextDecoder('utf-8',{fatal:true});
  const fail=(ok,message)=>{if(!ok)throw Error(message);};
  const validAccountId=v=>typeof v==='string'&&v.length>0&&v.length<=160&&!/[\s\x00-\x1f\x7f]/.test(v);
  const uuid='[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}';
  const pathPattern=new RegExp(`^conversations/(${uuid})/(conversation\\.json|messages-(\\d{4,})\\.json)$`,'i');
  const table=Uint32Array.from({length:256},(_,n)=>{for(let k=0;k<8;k++)n=n&1?0xedb88320^(n>>>1):n>>>1;return n>>>0;});
  function crc32(bytes){let crc=0xffffffff;for(const b of bytes)crc=table[(crc^b)&255]^(crc>>>8);return (crc^0xffffffff)>>>0;}
  const view=b=>new DataView(b.buffer,b.byteOffset,b.byteLength);
  async function read(blob,start,length){fail(Number.isSafeInteger(start)&&Number.isSafeInteger(length)&&start>=0&&length>=0&&start+length<=blob.size,'ZIP bounds invalid');return new Uint8Array(await blob.slice(start,start+length).arrayBuffer());}
  async function inflate(bytes,size){
    fail(typeof DecompressionStream==='function','This browser cannot decompress Research Export ZIPs');
    let stream;try{stream=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));}catch{throw Error('This browser does not support raw ZIP deflate');}
    const reader=stream.getReader(),out=new Uint8Array(size);let offset=0;
    try{for(;;){const {done,value}=await reader.read();if(done)break;fail(offset+value.length<=size,'ZIP entry expanded beyond declared size');out.set(value,offset);offset+=value.length;}}finally{await reader.cancel().catch(()=>{});reader.releaseLock();}
    fail(offset===size,'ZIP entry size mismatch');return out;
  }
  async function openResearchZip(blob){
    fail(blob instanceof Blob&&blob.size>=22&&blob.size<=MAX_ZIP,'Research Export part must be a ZIP of at most 300 MB');
    const tail=await read(blob,Math.max(0,blob.size-65557),Math.min(blob.size,65557)),tv=view(tail);
    let e=-1;for(let i=tail.length-22;i>=0;i--)if(tv.getUint32(i,true)===0x06054b50&&i+22+tv.getUint16(i+20,true)===tail.length){e=i;break;}
    fail(e>=0,'ZIP end record not found');
    const u16=(o)=>tv.getUint16(e+o,true),u32=(o)=>tv.getUint32(e+o,true);
    const count=u16(10),length=u32(12),offset=u32(16),end=blob.size-tail.length+e;
    fail(u16(4)===0&&u16(6)===0&&u16(8)===count&&count>0&&count<65535&&length<=MAX_DIRECTORY&&offset+length===end,'Unsupported ZIP directory (ZIP64 or split ZIP)');
    const directory=await read(blob,offset,length),dv=view(directory),entries=new Map();let p=0;
    for(let i=0;i<count;i++){
      fail(p+46<=length&&dv.getUint32(p,true)===0x02014b50,'Invalid ZIP directory entry');
      const f=o=>dv.getUint16(p+o,true),g=o=>dv.getUint32(p+o,true);
      const flags=f(8),method=f(10),crc=g(16),compressed=g(20),size=g(24),n=f(28),extra=f(30),comment=f(32),local=g(42),next=p+46+n+extra+comment;
      fail(next<=length&&n>0&&n<=1024&&f(34)===0&&(flags&~0x800)===0&&(method===0||method===8)&&size<=MAX_ENTRY&&compressed<=MAX_ENTRY&&local+30<=offset,'Unsupported or oversized ZIP entry');
      const name=decoder.decode(directory.subarray(p+46,p+46+n));
      fail(!entries.has(name)&&!name.includes('\\')&&!name.includes('\0')&&!name.startsWith('/')&&!name.split('/').some(x=>x==='..'||x==='.'),'Duplicate or unsafe ZIP path');
      fail(method!==0||size===compressed,'Invalid stored ZIP entry');
      entries.set(name,{name,flags,method,crc,compressed,size,local});p=next;
    }
    fail(p===length,'ZIP directory length mismatch');
    async function json(name){
      const entry=entries.get(name);fail(entry,'Missing ZIP entry: '+name);
      const {local,flags,method,crc,compressed,size}=entry;
      const header=await read(blob,local,30),h=view(header),n=h.getUint16(26,true),extra=h.getUint16(28,true);
      const start=local+30+n+extra;
      fail(h.getUint32(0,true)===0x04034b50&&h.getUint16(6,true)===flags&&h.getUint16(8,true)===method&&h.getUint32(14,true)===crc&&h.getUint32(18,true)===compressed&&h.getUint32(22,true)===size&&n<=1024&&start+compressed<=offset,'ZIP local header mismatch');
      fail(decoder.decode(await read(blob,local+30,n))===name,'ZIP filename mismatch');
      const raw=await read(blob,start,compressed),bytes=method===0?raw:await inflate(raw,size);
      fail(bytes.length===size&&crc32(bytes)===crc,'ZIP CRC mismatch: '+name);
      try{return JSON.parse(decoder.decode(bytes));}catch{throw Error('Invalid JSON: '+name);}
    }
    const manifest=await json('manifest.json');
    fail(manifest?.format==='ds-chat-memory-character-research-v2'&&Number.isSafeInteger(manifest.part)&&manifest.part>0&&typeof manifest.generatedAt==='string'&&Number.isFinite(Date.parse(manifest.generatedAt))&&Array.isArray(manifest.files)&&manifest.files.length===entries.size-1,'Not a supported Research Export v2 part');
    const declared=new Set(),groups=new Map(),characterFiles=new Map();
    for(const item of manifest.files){
      const entry=entries.get(item?.path);
      fail(entry&&entry.name!=='manifest.json'&&!declared.has(entry.name)&&item.bytes===entry.size&&item.compressedBytes===entry.compressed&&item.crc32===entry.crc,'Research Export manifest does not match ZIP directory');
      declared.add(entry.name);const character=/^characters\/([0-9a-f-]{36})\.json$/i.exec(entry.name);if(character)characterFiles.set(character[1].toLowerCase(),entry.name);const match=pathPattern.exec(entry.name);if(!match)continue;
      const id=match[1].toLowerCase(),group=groups.get(id)||{id,meta:null,chunks:new Map()};groups.set(id,group);
      if(match[2].toLowerCase()==='conversation.json'){fail(!group.meta,'Duplicate conversation metadata');group.meta=entry.name;}
      else{const index=Number(match[3]);fail(Number.isSafeInteger(index)&&index>=1&&!group.chunks.has(index),'Invalid or duplicate message chunk index');group.chunks.set(index,entry.name);}
    }
    async function characterMetadata(check=()=>{}){const result=new Map();for(const [id,path] of characterFiles){check();try{const c=await json(path);if(c?.schema!=='ds-research-character-v1'||c.botId?.toLowerCase()!==id)continue;const raw=c.exposedCharacterData?.character||c.exposedCharacterData?.data?.character||c.exposedCharacterData||{},seed=c.exposedConversationCharacterData||{};const name=c.fields?.name?.value||raw.name||seed.name;const avatar=raw.avatar_url||seed.avatar_url;const title=c.fields?.title?.value||raw.title||seed.title;result.set(id,{title:typeof title==='string'?title.slice(0,200):'',name:typeof name==='string'?name.slice(0,200):'',avatar:typeof avatar==='string'?avatar.slice(0,1000):''});}catch{/* History import must not fail on an independent metadata file. */}}return result;}
    const owner=manifest.account?.nativeId??null;fail(owner===null||validAccountId(owner),'Invalid export account metadata');
    const scope=manifest.account?.resumeScope??null;fail(scope===null||(typeof scope==='string'&&/^[a-f0-9]{64}$/.test(scope)),'Invalid export account scope');
    const run=manifest.runId??null;fail(run===null||(typeof run==='string'&&/^[a-f0-9]{32}$/.test(run)),'Invalid export run identity');
    // Old exports identify their run only in the original download filename.
    // Never join unrelated anonymous files by conversation ID alone.
    const filename=typeof blob.name==='string'?blob.name:'';
    const legacy=/^spicychat-research-(?:speed-)?([a-f0-9]{32})-part-(\d+)(?: \(\d+\))?\.zip$/i.exec(filename);
    return {owner,scope,run:run||(legacy&&Number(legacy[2])===manifest.part?legacy[1].toLowerCase():null),part:manifest.part,generatedAt:manifest.generatedAt,filename,groups:[...groups.values()],json,characterMetadata};
  }
  async function planArchives(archives,check=()=>{},pause=async()=>{}){
    const runs=new Map();
    for(const [i,archive] of archives.entries()){
      check();const key=archive.run?'run:'+archive.run:'file:'+i;
      if(!runs.has(key))runs.set(key,[]);runs.get(key).push(archive);
    }
    const result=[];
    for(const parts of runs.values()){
      parts.sort((a,b)=>a.part-b.part);const seenParts=new Set(),groups=new Map(),metadata=new Map();
      for(const archive of parts){
        check();fail(!seenParts.has(archive.part),'Duplicate part number in the same export run; select only one copy of each part');seenParts.add(archive.part);
        for(const [id,m] of await archive.characterMetadata(check))metadata.set(id,m);
        for(const group of archive.groups){
          if(!groups.has(group.id))groups.set(group.id,{id:group.id,meta:null,chunks:new Map(),problem:null,filename:archive.filename});
          const target=groups.get(group.id);
          if(group.meta){if(target.meta)target.problem='Duplicate conversation metadata within export run';else target.meta={archive,path:group.meta};}
          for(const [index,path] of group.chunks){if(target.chunks.has(index))target.problem='Duplicate message chunk within export run';else target.chunks.set(index,{archive,path});}
        }
        await pause();
      }
      result.push({groups:[...groups.values()],metadata});
    }
    return result;
  }
  async function snapshot(group,storage,check=()=>{},metadata=new Map(),pause=async()=>{}){
    check();fail(!group.problem,group.problem);fail(group.meta&&group.chunks.size,'Missing conversation metadata or message chunks; select all parts from the original export run');
    for(let i=1;i<=group.chunks.size;i++)fail(group.chunks.has(i),'Missing message chunk; select all parts from the original export run');
    const {archive,path}=group.meta,meta=await archive.json(path);
    fail(meta?.conversation?.conversationId?.toLowerCase()===group.id,'Conversation path does not match metadata');
    const details=metadata.get(meta.conversation.botId?.toLowerCase());if(details){meta.conversation.botName=details.name||meta.conversation.botName;meta.conversation.botAvatar=details.avatar;meta.conversation.botTitle=details.title;}
    const acc=storage.createHistoryAccumulator(meta,{archiveAt:archive.generatedAt,attribution:'explicit-import'});
    let records=0;
    for(let i=1;i<=group.chunks.size;i++){
      check();const ref=group.chunks.get(i),chunk=await ref.archive.json(ref.path);fail(chunk?.order==='oldest-first'&&Array.isArray(chunk.messages),'Invalid message chunk order or records');
      records+=chunk.messages.length;acc.add(chunk);await pause();
    }
    // The metadata's retrieved count detects a missing trailing chunk, even
    // when all selected chunk indices are consecutive. Source-partial histories
    // are still allowed when all the records actually exported are present.
    fail(Number.isSafeInteger(meta.history?.retrieved)&&meta.history.retrieved===records,'Exported message count does not match selected chunks; select all parts from the original export run');
    check();return acc.finish();
  }
  async function resumeScope(nativeId){fail(validAccountId(nativeId),'Invalid verified native account ID');const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode('dsq-research-resume-v1:'+nativeId));return Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('');}
  async function accountKey(nativeId){fail(validAccountId(nativeId),'Invalid verified native account ID');const id=new RegExp('^'+uuid+'$','i').test(nativeId)?nativeId.toLowerCase():nativeId;const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode('dsq-your-stats-native-account-v1:'+id));return Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('');}
  const api={openResearchZip,planArchives,snapshot,accountKey,resumeScope,crc32};if(typeof module==='object'&&module.exports)module.exports=api;else globalThis.DSQYourStatsResearch=Object.freeze(api);
})();
