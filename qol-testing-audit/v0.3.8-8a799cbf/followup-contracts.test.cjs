'use strict';
const assert=require('node:assert/strict'), fs=require('node:fs'), vm=require('node:vm'), path=require('node:path');
const root=path.resolve(process.argv[2]||'.');const read=p=>fs.readFileSync(path.join(root,p),'utf8');
let count=0;const check=(a,b)=>{assert.equal(a,b);count++};const truth=x=>{assert.ok(x);count++};
const tick=()=>new Promise(r=>setImmediate(r));
const id='11111111-1111-4111-8111-111111111111',id2='22222222-2222-4222-8222-222222222222',run='33333333-3333-4333-8333-333333333333';
async function testBackup(){
 let clock=0, creates=0, sends=0, removed=[], mode='wait', source='https://spicychat.ai/my-creations/chatbots',helper=null,waiter;
 const timers=new Set();const st=(fn,ms)=>{const t={cancel:false};timers.add(t);if(ms<30000){setImmediate(()=>{if(!t.cancel){clock+=ms;fn();}});}return t;};const ct=t=>{if(t)t.cancel=true;timers.delete(t);};
 const ctx={URL,Date:{now:()=>clock},setTimeout:st,clearTimeout:ct,qolBackgroundTrace(){},tabsGet:async tabId=>tabId===1?{id:1,url:source}:tabId===2?{id:2,url:'https://spicychat.ai/my-creations/chatbots'}:helper?{...helper}:null,tabsQuery:async()=>[],tabsCreate:async({url})=>{creates++;helper={id:3,url,status:'complete',active:false,pinned:false};return{ok:true,tab:helper}},tabsUpdate:async(_,v)=>{helper={...helper,...v};return{ok:true}},tabsRemove:async i=>{removed.push(i);helper=null},tabsSendMessageWithTimeout:async(_,m)=>{sends++;if(mode==='success')return{ok:true,id:m.id,fields:{name:'fixture'}};if(mode==='takeover'){helper.active=true;return{ok:true,id:m.id,fields:{name:'fixture'}};}return new Promise(r=>waiter=r)}};
 vm.createContext(ctx);vm.runInContext(read('background/features/background-bot-export.js'),ctx);
 check(ctx.botExportSourcePath(source),true);check(ctx.botExportSourcePath('https://spicychat.ai/de/my-creations/chatbots/'),true);check(ctx.botExportSourcePath('https://other.example/my-creations/chatbots'),false);check(ctx.botExportSourcePath('https://spicychat.ai/chat/anything'),false);
 let a=ctx.queueFreshBotEditor({id,runId:run},1),b=ctx.queueFreshBotEditor({id:id2,runId:run},1);
 for(let i=0;!waiter&&i<20;i++)await tick();truth(waiter);check(sends,1);check(ctx.cancelFreshBotEditor(2,run).cancelled,0);check(ctx.cancelFreshBotEditor(1,run).cancelled,2);check((await a).cancelled,true);check((await b).cancelled,true);check(creates,1);check(sends,1);check(removed.length,1);
 mode='success';check((await ctx.queueFreshBotEditor({id,runId:run},1)).ok,true);check(creates,2);check((await ctx.queueFreshBotEditor({id:id2,runId:run},1)).ok,true);check(creates,2);check(sends,3);
 source='https://spicychat.ai/';check((await ctx.queueFreshBotEditor({id,runId:run},1)).cancelled,true);check(sends,3);
 source='https://spicychat.ai/my-creations/chatbots';mode='takeover';check((await ctx.queueFreshBotEditor({id,runId:run},1)).ok,false);check(removed.length,1);truth(helper.active);
 check((await ctx.queueFreshBotEditor({id,runId:'bad'},1)).ok,false);
}
async function testResearch(){
 const code=read('content/bulk-chat-research.js');const begin=code.indexOf('  async function readVerifiedIndexSlice('),end=code.indexOf('  async function clearResearchCheckpoints()',begin);let calls=0,transactions=0,closed=0,aborts=0,cancel=false,reads=[];
 const db={close(){closed++},transaction(){transactions++;let pending=0,aborted=false;const tx={abort(){aborted=true;aborts++;setImmediate(()=>tx.onabort())},objectStore(){return{get(key){calls++;reads.push(key);pending++;const req={};setImmediate(()=>{if(aborted)return;req.result=key==='yes'?{verified:true}:undefined;pending--;req.onsuccess();if(!pending&&!aborted)setImmediate(()=>{if(!pending&&!aborted)tx.oncomplete()})});return req}}}};return tx}};
 const ctx={performance:{now:()=>0},openDb:async()=>db,exportDb:db,ensureNotCancelled(){if(cancel)throw Error('cancelled')},verifiedIndexRow:r=>r?.verified?{backup:'local'}:null,addPhase(){},phaseAttribution(){}};vm.createContext(ctx);vm.runInContext(code.slice(begin,end),ctx);
 const result=await ctx.readVerifiedIndexSlice([{conversationId:'yes',botId:id},{conversationId:'no',botId:id2}]);check(transactions,1);check(calls,2);check(result[0][1].backup,'local');check(result[1][1].backup,'pending');check(result[1][1].botId,id2);check(closed,0);cancel=true;await assert.rejects(ctx.readVerifiedIndexSlice([{conversationId:'no',botId:id2}]),/cancelled/);count++;check(aborts,1);check(calls,2);
 // Migration commits compact slices and yields. Existing rows are untouched.
 const a=code.indexOf('  async function loadVerifiedIndex('),b=code.indexOf('  function verifiedCatalogRowMatches',a);const writes=[],slices=[];let yields=0;
 const env={EXPORT_INDEX_KEY:'index',withStore:async(method,data)=>{if(method==='get')return{version:1,rows:{existing:{backup:'local'}},auditCursor:0};writes.push(JSON.parse(JSON.stringify(data)))},ensureNotCancelled(){},readVerifiedIndexSlice:async entries=>{slices.push(entries.length);return entries.map(e=>[e.conversationId,{backup:'pending',botId:e.botId}])},update(){},sleep:async()=>{yields++}};vm.createContext(env);vm.runInContext(code.slice(a,b),env);const catalog=[{conversationId:'existing',botId:id},...Array.from({length:256},(_,i)=>({conversationId:'c'+i,botId:id}))];const index=await env.loadVerifiedIndex(catalog);check(slices.length,32);truth(slices.every(n=>n<=8));check(writes.length,1);check(yields,32);check(index.rows.existing.backup,'local');check(Object.keys(index.rows).length,257);
}
async function testCommit(){
 const code=read('content/bulk-chat-research.js');const a=code.indexOf('  async function commitVerifiedCheckpointSlice('),b=code.indexOf('  async function clearResearchCheckpoints()',a);
 const old={conversationId:'a',history:{messages:[{id:'latest'}],sync:{mode:'initial-full'}},state:'staged'};
 let dbRecords={a:old,b:{...old,conversationId:'b'}},transactions=0,fail=false,commits=0;
 const db={close(){},transaction(){transactions++;const pending={...dbRecords};let aborted=false;const tx={abort(){aborted=true;setImmediate(()=>tx.onabort())},objectStore(){return{get(id){const req={};setImmediate(()=>{if(aborted)return;req.result=pending[id];req.onsuccess();if(!req.result)setImmediate(()=>{if(!aborted&&id==='missing'){dbRecords=pending;commits++;tx.oncomplete();}})});return req},put(record){const req={};setImmediate(()=>{if(aborted)return;if(fail){tx.abort();return;}pending[record.conversationId]=record;req.onsuccess();if(record.conversationId==='b')setImmediate(()=>{if(!aborted){dbRecords=pending;commits++;tx.oncomplete();}})});return req}}}};return tx}};
 const ctx={performance:{now:()=>0},openDb:async()=>db,exportDb:db,verifiedIndexRow:r=>r.state==='verified'?{backup:'local',part:r.lastVerifiedPart}:null,addPhase(){},phaseAttribution(){},Date};vm.createContext(ctx);vm.runInContext(code.slice(a,b),ctx);
 const good={historyComplete:true,memoryComplete:true,memoryStatus:'retrieved'},bad={...good,memoryComplete:false};
 const r=await ctx.commitVerifiedCheckpointSlice([{id:'a',row:good},{id:'b',row:bad}],'archive.zip');check(transactions,1);check(commits,1);check(r.length,1);check(r[0].summary.part,'archive.zip');check(r[0].fullAudit,true);check(dbRecords.a.history.lastVerifiedMessageId,'latest');check(dbRecords.b.state,'verified-incomplete');
 fail=true;await assert.rejects(ctx.commitVerifiedCheckpointSlice([{id:'a',row:good}],'new.zip'),/aborted/);count++;check(dbRecords.a.lastVerifiedPart,'archive.zip');check(commits,1);
}
async function testRating(){
 const code=read('content/native-rating-helpers.js');const start=code.indexOf('  const HOST_ID'),end=code.indexOf('  function cleanup()',start);
 let mode='verified',opened=false,selected=false,submitted=0,opens=0,clock=0,status='',route='/chat/a/b';const el=(extra={})=>({getBoundingClientRect:()=>({width:10,height:10}),getAttribute:()=>null,disabled:false,isConnected:true,...extra});
 const target=el({querySelector:s=>s.includes('thumbs-')?{}:null,querySelectorAll:()=>[],getAttribute:k=>k==='aria-pressed'&&selected?'true':null,click(){selected=true;}});const done=el({click(){submitted++;opened=false;if(mode==='unverified')selected=false;if(mode==='route')route='/chat/c/d'}});const close=el({click(){opened=false}});const dialog=el({textContent:'Rate Chatbot',querySelectorAll:()=>[target],querySelector:s=>s.includes('Done')?done:close});const native=el({click(){opens++;opened=true}});
 const document={querySelector:()=>native,querySelectorAll:()=>opened?[dialog]:[]};const ctx={DS:{isSingleChatPage:()=>true,setQuickStatus:s=>{status=s}},document,getComputedStyle:()=>({display:'block',visibility:'visible',opacity:'1'}),location:{get pathname(){return route}},Date:{now:()=>clock},setTimeout:(fn,ms)=>{clock+=ms;queueMicrotask(fn)}};vm.createContext(ctx);vm.runInContext(code.slice(start,end),ctx);
 await ctx.rate('down');check(submitted,1);check(opens,2);truth(status.includes('verified'));check(opened,false);
 selected=true;await ctx.rate('down');check(submitted,1);truth(status.includes('already selected'));
 selected=false;mode='unverified';await ctx.rate('down');check(submitted,2);truth(status.includes('could not be verified'));check(opened,true);
 opened=false;selected=false;mode='route';const before=opens;await ctx.rate('down');check(submitted,3);check(opens,before+1);truth(status.includes('could not be verified'));
}
(async()=>{await testBackup();await testResearch();await testCommit();await testRating();console.log(`PASS: ${count} follow-up assertions`);})().catch(e=>{console.error(e);process.exitCode=1});
