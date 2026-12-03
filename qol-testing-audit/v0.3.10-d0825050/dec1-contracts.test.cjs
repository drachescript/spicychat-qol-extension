'use strict';
const assert=require('node:assert/strict'), fs=require('node:fs'), vm=require('node:vm'), path=require('node:path');
const {MessageChannel}=require('node:worker_threads');
const root=process.argv[2]||'.', read=f=>fs.readFileSync(path.join(root,f),'utf8');
const research=read('content/bulk-chat-research.js'), quota=read('background/features/background-storage.js'), ui=read('content/daily-message-limit.js'), cards=read('content/cards.js');
let n=0;function check(value,msg){assert.ok(value,msg);n++}function equal(a,b,msg){assert.equal(a,b,msg);n++}
const section=(s,a,b)=>s.slice(s.indexOf(a),s.indexOf(b,s.indexOf(a)+a.length));
(async()=>{
 const c=vm.createContext({MessageChannel,setTimeout,clearTimeout,Promise,Map});
 vm.runInContext('let timers=0;const sleep=ms=>{timers++;return Promise.resolve()};'+section(research,'  function yieldLocal()','  let exportPhase')+';this.yieldLocal=yieldLocal;this.timerCount=()=>timers;',c);
 await c.yieldLocal();equal(c.timerCount(),0,'local task yields without timer');
 c.MessageChannel=undefined;await c.yieldLocal();equal(c.timerCount(),1,'fallback remains functional');
 const q=vm.createContext({});vm.runInContext(section(quota,'function dsqQuotaErrorCategory','function dsqQuotaRange')+';this.terminal=dsqQuotaRecoveryTerminal;this.category=dsqQuotaErrorCategory;',q);
 for(const row of [{outcome:'success'},{restriction:'yes'},{status:401},{status:403},{status:429}])check(q.terminal(row),'terminal network evidence');
 for(const row of [null,{}, {status:408},{status:500},{status:200,outcome:'unconfirmed'}])check(!q.terminal(row),'no inferred completion');
 equal(q.category({name:'QuotaExceededError',message:'private'}),'QuotaExceededError');equal(q.category({name:'private account'}),'other');
 const cache=vm.createContext({Map,Array,Promise});vm.runInContext(`const linkedLorebookRunCache=new Map(),linkedLorebookInFlight=new Map(),MAX_LINKED_LOREBOOK_CACHE=16;let calls=0,release;const addPhase=()=>{};let complete=true;async function collectLinkedLorebook(id){calls++;await new Promise(r=>release=r);return {id,status:'present',paginationComplete:complete,entries:[]}};${section(research,'  async function readLinkedLorebook(id)','  function repairCachedCharacterFields')};this.read=readLinkedLorebook;this.release=()=>release();this.calls=()=>calls;this.setComplete=v=>complete=v;`,cache);
 const a=cache.read('a'),b=cache.read('a');equal(cache.calls(),1,'inflight shared');cache.release();equal((await a).id,'a');equal((await b).id,'a');await cache.read('a');equal(cache.calls(),1,'complete cached');
 cache.setComplete(false);const d=cache.read('b');cache.release();await d;const e=cache.read('b');equal(cache.calls(),3,'partial not cached');cache.release();await e;
 const old=read('manifest.json');equal(JSON.parse(old).version,'0.3.10');
 for(const stage of ['retrieval-loop-complete','worker-entry-drain-observed','archive-assembly-start','archive-assembly-complete','download-initiation','download-verification-start','download-verified','verified-checkpoints-complete','local-export-complete','terminal-completion'])check(research.includes(`boundary('${stage}'`),stage);
 const commit=section(research,'        boundary(\'verified-checkpoints-start\'','        saved++;');check(!/await (?:sleep|yieldLocal)\(/.test(commit),'no additional task yield between committed IDB slices');check(commit.includes('await commitVerifiedCheckpointSlice'),'await verified commit');
 check(research.includes('await paceDelay(350)'),'native pacing retained');check(research.includes('await sleep(1000);result=await measure'),'download polling retained');check(quota.includes('dsqQuotaRecoveryTerminal(lookup.result)'),'late pending terminal check');check(quota.includes('operation:\'network-confirmation\',resolvedPending,recovered:0'),'network resolution not recovery');check(ui.includes('requestEpoch===epoch&&account?.accountKey===key'),'account epoch guard');check(ui.includes('if(refreshAgain){refreshAgain=false;queueRefresh();}'),'refresh replay');check(cards.includes('if (passStale()) { DS.state.cardHidingLastPassKey'),'guard final layout');
 console.log(`${n} assertions passed (isolated behavior + static contracts; no live API/browser).`);
})().catch(e=>{console.error(e);process.exitCode=1});
