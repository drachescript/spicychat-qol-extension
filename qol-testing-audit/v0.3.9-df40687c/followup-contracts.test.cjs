'use strict';
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const root=process.argv[2]||'.', read=f=>fs.readFileSync(path.join(root,f),'utf8');
const quota=read('background/features/background-storage.js'),research=read('content/bulk-chat-research.js'),ui=read('content/daily-message-limit.js');let n=0;
function eq(a,b,m){assert.equal(a,b,m);n++} function ok(a,m){assert.ok(a,m);n++}
(async()=>{
 const source=quota.slice(quota.indexOf('async function dsqQuotaSummaryRead('),quota.indexOf('async function dsqQuotaBind('));
 const c=vm.createContext({});vm.runInContext(`let calls=0,closed=0,failures=[];let dsqQuotaLane=Promise.resolve(),dsqQuotaDbPromise=Promise.resolve({close(){closed++}});async function dsqQuotaMessageInner(m){calls++;if(failures.length){const name=failures.shift();if(name)throw Object.assign(new Error(name),{name});}return {ok:true,action:m.action};}${source};this.send=dsqQuotaMessage;this.fail=v=>failures=v;this.count=()=>calls;this.closed=()=>closed;`,c);
 c.fail(['AbortError']);eq((await c.send({action:'summary'},{})).ok,true);eq(c.count(),2,'one retry');
 c.fail(['InvalidStateError']);await c.send({action:'summary'},{});eq(c.count(),4);eq(c.closed(),1,'stale DB closed');
 c.fail(['QuotaExceededError']);await assert.rejects(c.send({action:'summary'},{}),/QuotaExceededError/);n++;eq(c.count(),5,'no persistent-error retry');
 c.fail(['AbortError']);await assert.rejects(c.send({action:'record'},{}),/AbortError/);n++;eq(c.count(),6,'record never retried');
 c.fail(['AbortError','AbortError']);await assert.rejects(c.send({action:'summary'},{}),/AbortError/);n++;eq(c.count(),8,'at most one retry');
 c.fail([]);eq((await c.send({action:'summary'},{})).ok,true,'lane survives errors');
 ok(research.includes('const freshExclusive=fresh&&exclusive===true'),'actual exclusive lock required');ok(research.includes('await job(true);'),'locked call explicit');ok(research.includes('else await job();'),'fallback not exclusive');ok(research.includes('await clearResearchCheckpoints();'),'clear awaited');ok(research.includes('let checkpoint=freshExclusive?undefined:await withStore'),'resume reads');ok(research.includes('await measure(\'incrementalIndexRead\',()=>loadVerifiedIndex(catalog))'),'nonexclusive and resume index read');ok(research.includes('await saveIndex();'),'durable index commit');ok(research.includes('await paceDelay(350);'),'request pacing');ok(ui.includes('Math.ceil(cap*0.9)'),'threshold');ok(ui.includes('dailyMessageLimitShowDetailed'),'opt-in display');
 console.log(`${n} follow-up contract assertions passed (mock local storage errors and static guards).`);
})().catch(e=>{console.error(e);process.exitCode=1});
